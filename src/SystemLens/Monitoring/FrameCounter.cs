using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text.Json.Serialization;

namespace SystemLens.Monitoring;

/// <summary>The frame rate is missing without administrator rights, and while a game loads.</summary>
public sealed record GameSample(string Name, string Key, int? Fps, int? Low)
{
    [JsonIgnore] internal InstalledGame? Installed { get; init; }
}

/// <summary>
/// Counts the frames programs hand to Windows, from the events Windows itself publishes (ETW). Nothing is loaded into the
/// game and nothing is drawn over it. Listening needs administrator rights; without them there is simply no frame rate.
/// </summary>
internal sealed unsafe class FrameCounter : IDisposable
{
    private const string Session = "SystemLens-Frames";
    private const long Second = 10_000_000, Kept = 30 * Second;
    private static readonly Guid Dxgi = new("CA11C036-0102-4A2D-A6AD-F03CFED5D3C9"), D3D9 = new("783ACA0A-790E-4D7F-8451-AA850511C6B9"), Kernel = new("802EC45A-1E99-4B83-9920-87C98277BA9D");
    private static readonly string[] NotGames = ["dwm", "explorer", "systemlens", "msedgewebview2", "chrome", "msedge", "firefox", "brave", "opera", "vivaldi", "applicationframehost", "searchhost", "vlc", "obs64"];

    private readonly Dictionary<uint, (List<long> Runtime, List<long> Driver)> _frames = [];
    private readonly Callback _callback;   // kept here so that it is not collected while Windows calls it
    private ulong _session, _trace;
    private uint _candidate, _game;
    private int _seen, _missed;
    private string _name = "";
    private InstalledGame? _installed;
    private readonly GameLibrary _library = new();

    public bool Running { get; private set; }

    public FrameCounter() => _callback = OnEvent;

    public bool Start()
    {
        var size = 120 + 256;
        var p = stackalloc byte[size];
        Prepare(p, size);
        ControlTrace(0, Session, p, 1);   // a copy that was ended by force leaves its session behind
        Prepare(p, size);
        if (StartTrace(out _session, Session, p) != 0) return false;
        Listen(Dxgi, 0, 42, 55);
        Listen(D3D9, 0, 1);
        Listen(Kernel, 0x8000000, 184);   // Vulkan and OpenGL only show up here

        var log = stackalloc byte[448];
        new Span<byte>(log, 448).Clear();
        fixed (char* name = Session)
        {
            *(char**)(log + 8) = name;
            *(uint*)(log + 28) = 0x100 | 0x10000000;   // live, with event records
            *(nint*)(log + 424) = Marshal.GetFunctionPointerForDelegate(_callback);
            _trace = OpenTrace(log);
        }
        if (_trace == ulong.MaxValue) { Stop(); return false; }
        new Thread(() => { var t = _trace; ProcessTrace(&t, 1, 0, 0); Running = false; }) { IsBackground = true, Name = "Frames" }.Start();
        return Running = true;
    }

    private static void Prepare(byte* p, int size)
    {
        new Span<byte>(p, size).Clear();
        *(uint*)p = (uint)size;
        *(uint*)(p + 40) = 1;         // precise clock
        *(uint*)(p + 44) = 0x20000;
        *(uint*)(p + 48) = 64;        // KB in a buffer
        *(uint*)(p + 52) = 8;
        *(uint*)(p + 56) = 32;
        *(uint*)(p + 64) = 0x100;     // live, no file
        *(uint*)(p + 68) = 1;         // delivered every second
        *(uint*)(p + 116) = 120;
    }

    private void Listen(Guid provider, ulong keyword, params ReadOnlySpan<ushort> ids)
    {
        var list = stackalloc byte[4 + ids.Length * 2];
        list[0] = 1; list[1] = 0;
        *(ushort*)(list + 2) = (ushort)ids.Length;
        for (var i = 0; i < ids.Length; i++) *(ushort*)(list + 4 + i * 2) = ids[i];
        var filter = new Filter { Data = (ulong)list, Size = (uint)(4 + ids.Length * 2), Type = 0x80000200 };
        var options = new Options { Version = 2, Filters = &filter, Count = 1 };
        EnableTraceEx2(_session, &provider, 1, 5, keyword, 0, 0, &options);
    }

    private void OnEvent(byte* e)
    {
        var provider = *(Guid*)(e + 24);
        var driver = provider == Kernel;
        if (!driver && provider != Dxgi && provider != D3D9) return;   // the header of the session itself
        if (provider == Dxgi && *(ushort*)(e + 86) >= 12 && (*(uint*)(*(byte**)(e + 96) + 8) & 1) != 0) return;   // only asks whether the window is visible
        var pid = *(uint*)(e + 12);
        var time = *(long*)(e + 16);
        lock (_frames)
        {
            if (!_frames.TryGetValue(pid, out var f)) _frames[pid] = f = ([], []);
            (driver ? f.Driver : f.Runtime).Add(time);
        }
    }

    /// <summary>Frames per second now, and in the worst hundredth of the last half minute.</summary>
    public (double Fps, double? Low) Rate(uint pid)
    {
        long[] t;
        lock (_frames)
        {
            if (!_frames.TryGetValue(pid, out var f)) return (0, null);
            t = [.. f.Runtime.Count > 0 ? f.Runtime : f.Driver];
        }
        Array.Sort(t);
        if (t.Length < 2 || DateTime.UtcNow.ToFileTimeUtc() - t[^1] > 3 * Second) return (0, null);
        var from = Array.FindIndex(t, q => q >= t[^1] - 2 * Second);
        var fps = t.Length - 1 > from ? (t.Length - 1 - from) * (double)Second / Math.Max(1, t[^1] - t[from]) : 0;
        var gaps = new List<long>(t.Length);
        for (var i = 1; i < t.Length; i++) if (t[i] - t[i - 1] < Second) gaps.Add(t[i] - t[i - 1]);   // longer is a pause, not a stutter
        if (gaps.Count < 300) return (fps, null);
        gaps.Sort();
        return (fps, Second / gaps.TakeLast(gaps.Count / 100).Average());
    }

    /// <summary>
    /// Any program a game store installed, or that lies where games are kept, counts as a game once it draws. Another one does when it is in front, keeps drawing and
    /// keeps the graphics card busy. It stays the game while it draws, also from behind.
    /// </summary>
    public GameSample? Read(float gpuLoad, IReadOnlyDictionary<int, float> gpuByProcess)
    {
        if (!Running) return WithoutFrames();
        var old = DateTime.UtcNow.ToFileTimeUtc() - Kept;
        lock (_frames)
            foreach (var (pid, f) in _frames.ToArray())
            {
                f.Runtime.RemoveAll(q => q < old); f.Driver.RemoveAll(q => q < old);
                if (f.Runtime.Count + f.Driver.Count == 0) _frames.Remove(pid);
            }

        var window = GetForegroundWindow();
        GetWindowThreadProcessId(window, out var front);
        uint[] drawing;
        lock (_frames) drawing = [.. _frames.Keys];
        float Busy(uint pid) => gpuByProcess.GetValueOrDefault((int)pid);
        // a launcher inside the folder of the game draws as well, but leaves the card alone
        var known = drawing.Where(pid => _library.Of(pid) is not null && (Busy(pid) >= 5 || pid == front && gpuLoad >= 20) && Rate(pid).Fps >= 10).OrderByDescending(pid => pid == front).ThenByDescending(pid => GameLibrary.IsMain(_library.Of(pid)!, pid)).ThenByDescending(Busy).FirstOrDefault();
        if (known != 0 && (_installed is not { Store: true } || _missed > 0 || known == front))
        {
            if (known != _game)
            {
                _seen = known == _candidate ? _seen + 1 : 1;
                _candidate = known;
                if (_seen >= 3) (_game, _installed, _name, _missed) = (known, _library.Of(known), _library.Of(known)!.Name, 0);
            }
        }
        else if (_installed is not { Store: true } && front != 0 && front != _game && Rate(front).Fps >= 15 && (Busy(front) >= 30 || gpuLoad >= 20 && Covers(window)))
        {
            _seen = front == _candidate ? _seen + 1 : 1;
            _candidate = front;
            if (_seen >= 3 && NameOf(front, window) is { } name) { _installed = GameLibrary.ByTitle(front); (_game, _name, _missed) = (front, _installed?.Name ?? name, 0); }
        }
        else _seen = 0;

        if (_game == 0) return null;
        var (fps, low) = Rate(_game);
        if (fps < 5)
        {
            if (++_missed > (_installed is null ? 4 : 30) || !Alive(_game)) { (_game, _installed) = (0, null); return null; }   // a long loading screen is not the end
            return Sample(null, null);
        }
        _missed = 0;
        return Sample((int)Math.Round(fps), low is { } l ? (int)Math.Round(Math.Min(l, fps)) : null);
    }

    private GameSample Sample(int? fps, int? low) => new(_name, _installed?.Folder ?? _name, fps, low) { Installed = _installed };

    /// <summary>Without the right to count frames only games from a store are recognized, while they are in front.</summary>
    private GameSample? WithoutFrames()
    {
        GetWindowThreadProcessId(GetForegroundWindow(), out var front);
        if (front != 0 && _library.Of(front) is { } game) (_game, _installed, _name) = (front, game, game.Name);
        else if (_game != 0 && !Alive(_game)) (_game, _installed) = (0, null);
        return _game == 0 ? null : Sample(null, null);
    }

    private static bool Alive(uint pid)
    {
        try { using var p = Process.GetProcessById((int)pid); return true; }
        catch (ArgumentException) { return false; }
    }

    private static bool Covers(nint window)
    {
        if (!GetWindowRect(window, out var r)) return false;
        var s = Screen.FromHandle(window).Bounds;
        return r.Left <= s.Left && r.Top <= s.Top && r.Right >= s.Right && r.Bottom >= s.Bottom;
    }

    private static string? NameOf(uint pid, nint window)
    {
        string process;
        try { using var p = Process.GetProcessById((int)pid); process = p.ProcessName; }
        catch (Exception e) when (e is ArgumentException or InvalidOperationException) { return null; }
        if (NotGames.Contains(process.ToLowerInvariant())) return null;
        var text = stackalloc char[128];
        var title = new string(text, 0, GetWindowText(window, text, 128)).Trim();
        return title.Length is > 0 and <= 40 ? title : process;
    }

    private void Stop()
    {
        var p = stackalloc byte[376];
        Prepare(p, 376);
        ControlTrace(_session, null, p, 1);
        Running = false;
    }

    public void Dispose() { if (Running) { CloseTrace(_trace); Stop(); } }

    [UnmanagedFunctionPointer(CallingConvention.StdCall)] private delegate void Callback(byte* record);
    private struct Filter { public ulong Data; public uint Size, Type; }
    private struct Options { public uint Version, Property, Flags; public Guid Source; public Filter* Filters; public uint Count; }
    private struct Rect { public int Left, Top, Right, Bottom; }
    [DllImport("advapi32.dll", EntryPoint = "StartTraceW", CharSet = CharSet.Unicode)] private static extern uint StartTrace(out ulong session, string name, byte* properties);
    [DllImport("advapi32.dll", EntryPoint = "ControlTraceW", CharSet = CharSet.Unicode)] private static extern uint ControlTrace(ulong session, string? name, byte* properties, uint code);
    [DllImport("advapi32.dll")] private static extern uint EnableTraceEx2(ulong session, Guid* provider, uint code, byte level, ulong any, ulong all, uint timeout, Options* options);
    [DllImport("advapi32.dll", EntryPoint = "OpenTraceW")] private static extern ulong OpenTrace(byte* log);
    [DllImport("advapi32.dll")] private static extern uint ProcessTrace(ulong* traces, uint count, nint start, nint end);
    [DllImport("advapi32.dll")] private static extern uint CloseTrace(ulong trace);
    [DllImport("user32.dll")] private static extern nint GetForegroundWindow();
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(nint window, out uint pid);
    [DllImport("user32.dll")] private static extern bool GetWindowRect(nint window, out Rect rect);
    [DllImport("user32.dll", EntryPoint = "GetWindowTextW")] private static extern int GetWindowText(nint window, char* text, int size);
}
