using System.Diagnostics;
using System.Runtime.InteropServices;

namespace SystemLens;

/// <summary>
/// Notices when a music player is heard, from the levels Windows keeps for every program. While the page with the meters is open it
/// also listens to that player, or to everything when the page was opened without one, and tells how loud it is.
/// </summary>
internal sealed class SoundWatch(Action<string?> player, Action<SoundLook> level, Action<int> volume) : IDisposable
{
    private const float Heard = .0005f;

    private readonly ManualResetEventSlim _wake = new();
    private volatile bool _watched, _awake = true, _stop;
    private readonly List<(Player Player, bool Browser, int Id, IAudioMeterInformation Meter, IAudioSessionControl2 Session)> _players = [];
    private IAudioMeterInformation? _all;
    private string? _now;
    private SoundCapture? _capture;
    private int _source = -1, _heardId;   // the program that is listened to, 0 for the whole output
    private long _tried = -60000;
    private long _since, _last;

    /// <summary>Whether the page wants the levels.</summary>
    public bool Watched { get => _watched; set { _watched = value; _told = -1; _wake.Set(); } }
    /// <summary>Whether the window can be seen.</summary>
    public bool Awake { get => _awake; set { _awake = value; _wake.Set(); } }

    /// <summary>The player that tells Windows it is playing. In exclusive mode that is the only sign of it.</summary>
    public Player? Reported { private get => _reported; set => _reported = value; }
    private volatile Player? _reported;

    /// <summary>Whether the bands are looked at too.</summary>
    public bool Bands { private get => _bands; set => _bands = value; }
    private volatile bool _bands;

    /// <summary>Sets the volume of the usual output, 0 to 100.</summary>
    public int Volume { set => _wanted = Math.Clamp(value, 0, 100); }
    private volatile int _wanted = -1, _told = -1;   // what the page asks for, and what it was told last
    private IAudioEndpointVolume? _volume;

    public void Start() => new Thread(Run) { IsBackground = true, Name = "sound" }.Start();   // such a thread is in the multithreaded apartment

    public void Dispose() { _stop = true; _wake.Set(); }

    private void Run()
    {
        long looked = -10000;
        long told = 0;
        long asked = 0;
        long turned = 0;
        var still = 0;
        while (!_stop)
        {
            var fast = _watched && _awake;
            if (fast && _capture is { } listening) listening.Wait(30);
            else if (fast) Thread.Sleep(15);
            else { Close(); _wake.Wait(_awake ? 700 : 5000); _wake.Reset(); }
            if (_stop || !_awake) continue;
            try
            {
                var now = Environment.TickCount64;
                if (now - looked >= (_now is null ? 2000 : 5000)) { looked = now; Find(); }
                float l = 0, r = 0;
                if (_capture is null || now - asked >= 400)   // while it is listened to, who plays need not be asked every time
                {
                    asked = now;
                    string? heard = null;
                    foreach (var (known, browser, id, meter, session) in _players)
                    {
                        if (!Players.Wanted(known.Name) || browser && Reported?.Program != known.Program) continue;   // a browser is heard for many reasons
                        var name = known.Name;
                        if (session.GetState(out var state) != 0 || state != 1) continue;
                        var (a, b) = Read(meter);
                        if (Math.Max(a, b) > Heard && heard is null) (heard, _heardId) = (name, id);
                        (l, r) = (Math.Max(l, a), Math.Max(r, b));
                    }
                    if (heard is null && Reported is { } said && Players.Wanted(said.Name)) (heard, _heardId) = (said.Name, _players.Where(p => p.Player.Program == said.Program).Select(p => p.Id).FirstOrDefault());
                    Decide(heard);
                }
                if (!fast) continue;
                if (_wanted >= 0 || now - turned >= 200) { turned = now; Turn(); }
                Listen(_now is null ? 0 : _heardId);
                if (_capture is { } capture)
                {
                    capture.Read();
                    if (!capture.Ready) continue;
                    var look = capture.Look(Bands);
                    still = look.Peak > 0 ? 0 : still + 1;
                    if (still < 250) level(look);   // enough for the needles to come to rest
                    continue;
                }
                if (now - told < 28) continue;
                told = now;
                if (_now is null && _all is not null) (l, r) = Read(_all);   // it cannot be listened to, for example when a player has the output for itself
                level(new(l, r, Math.Max(l, r), []));
            }
            catch (Exception e) when (e is COMException or InvalidCastException) { Log.Once("sound", e); Close(); Forget(); Thread.Sleep(500); }
        }
        Close();
        Forget();
    }

    /// <summary>The knob of the page and the volume of Windows follow each other. Muted counts as 0, so turning it up from there begins quietly.</summary>
    private void Turn()
    {
        if (_volume is null) return;
        var nobody = Guid.Empty;
        _volume.GetMute(out var muted);
        if (Interlocked.Exchange(ref _wanted, -1) is >= 0 and var wanted)
        {
            _volume.SetMasterVolumeLevelScalar(wanted / 100f, ref nobody);
            if (muted && wanted > 0) { _volume.SetMute(false, ref nobody); muted = false; }
        }
        if (_volume.GetMasterVolumeLevelScalar(out var part) != 0) return;
        var level100 = muted ? 0 : (int)MathF.Round(part * 100);
        if (level100 == _told) return;
        _told = level100;
        volume(level100);
    }

    private void Listen(int source)
    {
        var now = Environment.TickCount64;
        if (source == _source && (_capture is not null || now - _tried < 5000)) return;
        Close();
        (_source, _tried) = (source, now);
        try { _capture = source > 0 ? SoundCapture.OfProgram(source) : SoundCapture.OfOutput(UsualOutput()); }
        catch (Exception e) when (e is COMException or InvalidCastException or ArgumentException or EntryPointNotFoundException or NotImplementedException) { Log.Once("listen", e); }
    }

    private void Close()
    {
        _capture?.Dispose();
        (_capture, _source) = (null, -1);
    }

    /// <summary>What opens the usual output for listening.</summary>
    private static object UsualOutput()
    {
        var outputs = (IMMDeviceEnumerator)new MMDeviceEnumerator();
        try
        {
            Marshal.ThrowExceptionForHR(outputs.GetDefaultAudioEndpoint(0, 1, out var device));
            try { return Activate(device, typeof(SoundCapture.IAudioClient).GUID) ?? throw new COMException("The output cannot be opened."); } finally { Free(device); }
        }
        finally { Free(outputs); }
    }

    /// <summary>A notification is not music, and a pause between two songs is not the end of it.</summary>
    private void Decide(string? heard)
    {
        var now = Environment.TickCount64;
        if (_now is not null && !Players.Wanted(_now)) _last = now - 15000;   // it was just switched off
        if (heard is not null)
        {
            if (now - _last > 3000) _since = now;
            _last = now;
        }
        var next = heard is not null && now - _since >= 2000 ? heard : _now is not null && now - _last < 15000 ? _now : null;
        if (next == _now) return;
        _now = next;
        player(next);
    }

    private static (float, float) Read(IAudioMeterInformation meter)
    {
        if (meter.GetMeteringChannelCount(out var count) != 0 || count == 0) return (0, 0);
        var peaks = new float[count];
        if (meter.GetChannelsPeakValues(count, peaks) != 0) return (0, 0);
        return (peaks[0], peaks[count > 1 ? 1 : 0]);
    }

    /// <summary>A player can use another output than the usual one, so all of them are looked at.</summary>
    private void Find()
    {
        Forget();
        var outputs = (IMMDeviceEnumerator)new MMDeviceEnumerator();
        try
        {
            if (outputs.GetDefaultAudioEndpoint(0, 1, out var usual) == 0) { _all = (IAudioMeterInformation?)Activate(usual, typeof(IAudioMeterInformation).GUID); _volume = (IAudioEndpointVolume?)Activate(usual, typeof(IAudioEndpointVolume).GUID); Free(usual); }
            if (outputs.EnumAudioEndpoints(0, 1, out var devices) != 0) return;
            devices.GetCount(out var count);
            for (uint i = 0; i < count; i++)
            {
                if (devices.Item(i, out var device) != 0) continue;
                if (Activate(device, typeof(IAudioSessionManager2).GUID) is IAudioSessionManager2 manager) { FindPlayers(manager); Free(manager); }
                Free(device);
            }
            Free(devices);
        }
        finally { Free(outputs); }
    }

    private void FindPlayers(IAudioSessionManager2 manager)
    {
        if (manager.GetSessionEnumerator(out var sessions) != 0) return;
        sessions.GetCount(out var count);
        for (var i = 0; i < count; i++)
        {
            if (sessions.GetSession(i, out var session) != 0) continue;
            if (session.GetProcessId(out var id) >= 0 && KnownAs((int)id) is { } known) _players.Add((known.Player, known.Browser, (int)id, (IAudioMeterInformation)session, session));
            else Free(session);
        }
        Free(sessions);
    }

    private static (Player Player, bool Browser)? KnownAs(int id)
    {
        if (id == 0) return null;
        try { using var p = Process.GetProcessById(id); return Players.MusicOf(p.ProcessName) is { } music ? (music, false) : Players.BrowserOf(p.ProcessName) is { } browser ? (browser, true) : null; }
        catch (Exception e) when (e is ArgumentException or InvalidOperationException) { return null; }   // it has just closed
    }

    private static object? Activate(IMMDevice device, Guid what) => device.Activate(ref what, 23, 0, out var o) == 0 ? o : null;
    private static void Free(object? o) { if (o is not null) Marshal.ReleaseComObject(o); }

    private void Forget()
    {
        foreach (var (_, _, _, _, session) in _players) Free(session);
        _players.Clear();
        Free(_all);
        Free(_volume);
        (_all, _volume) = (null, null);
    }

    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] private class MMDeviceEnumerator;

    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IMMDeviceEnumerator
    {
        [PreserveSig] int EnumAudioEndpoints(int flow, int states, out IMMDeviceCollection devices);
        [PreserveSig] int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice device);
    }

    [ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IMMDeviceCollection { [PreserveSig] int GetCount(out uint count); [PreserveSig] int Item(uint index, out IMMDevice device); }

    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IMMDevice { [PreserveSig] int Activate(ref Guid what, int context, IntPtr options, [MarshalAs(UnmanagedType.IUnknown)] out object? result); }

    [ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IAudioSessionManager2 { void Unused1(); void Unused2(); [PreserveSig] int GetSessionEnumerator(out IAudioSessionEnumerator sessions); }

    [ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IAudioSessionEnumerator { [PreserveSig] int GetCount(out int count); [PreserveSig] int GetSession(int index, out IAudioSessionControl2 session); }

    [ComImport, Guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IAudioSessionControl2
    {
        [PreserveSig] int GetState(out int state);
        void Unused1(); void Unused2(); void Unused3(); void Unused4(); void Unused5(); void Unused6(); void Unused7(); void Unused8(); void Unused9(); void Unused10();
        [PreserveSig] int GetProcessId(out uint id);
    }

    [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IAudioEndpointVolume
    {
        void Unused1(); void Unused2(); void Unused3(); void Unused4();
        [PreserveSig] int SetMasterVolumeLevelScalar(float level, ref Guid by);
        void Unused5();
        [PreserveSig] int GetMasterVolumeLevelScalar(out float level);
        void Unused6(); void Unused7(); void Unused8(); void Unused9();
        [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, ref Guid by);
        [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
    }

    [ComImport, Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IAudioMeterInformation
    {
        void Unused1();
        [PreserveSig] int GetMeteringChannelCount(out uint count);
        [PreserveSig] int GetChannelsPeakValues(uint count, [Out, MarshalAs(UnmanagedType.LPArray, SizeParamIndex = 0)] float[] peaks);
    }
}
