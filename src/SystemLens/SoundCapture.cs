using System.Runtime.InteropServices;

namespace SystemLens;

/// <summary>
/// Listens to what one program plays, or to everything on an output, only to measure it. The samples stay in memory for a tenth of a
/// second and are never written or sent anywhere.
/// </summary>
internal sealed unsafe class SoundCapture : IDisposable
{
    private const int Rate = SoundMeter.Rate;

    private readonly IAudioClient _client;
    private readonly IAudioCaptureClient _packets;
    private readonly AutoResetEvent _more = new(false);
    private readonly SoundMeter _meter = new();
    private long _fed;

    private SoundCapture(IAudioClient client)
    {
        _client = client;
        var format = new WaveFormat { Tag = 3, Channels = 2, Rate = Rate, BytesPerSecond = Rate * 8, Block = 8, Bits = 32 };
        // a loop back of what is played, converted to one known format whatever the output uses
        Marshal.ThrowExceptionForHR(client.Initialize(0, 0x00020000 | 0x00040000 | 0x80000000 | 0x08000000, 2_000_000, 0, &format, null));
        Marshal.ThrowExceptionForHR(client.SetEventHandle(_more.SafeWaitHandle.DangerousGetHandle()));
        var what = typeof(IAudioCaptureClient).GUID;
        Marshal.ThrowExceptionForHR(client.GetService(ref what, out var service));
        _packets = (IAudioCaptureClient)service;
        Marshal.ThrowExceptionForHR(client.Start());
    }

    /// <summary>Only this program and what it started; needs Windows 10 2004.</summary>
    public static SoundCapture OfProgram(int id)
    {
        var ask = stackalloc int[3] { 1, id, 0 };
        var variant = stackalloc byte[24];
        new Span<byte>(variant, 24).Clear();
        *(ushort*)variant = 65;   // a block of bytes
        *(int*)(variant + 8) = 12;
        *(int**)(variant + 16) = ask;
        var done = new Done();
        Marshal.ThrowExceptionForHR(ActivateAudioInterfaceAsync(@"VAD\Process_Loopback", typeof(IAudioClient).GUID, variant, done, out var operation));
        if (!done.Ready.Wait(3000)) throw new COMException("Windows did not answer.");
        Marshal.ThrowExceptionForHR(operation.GetActivateResult(out var result, out var client));
        Marshal.ThrowExceptionForHR(result);
        return new((IAudioClient)client!);
    }

    public static SoundCapture OfOutput(object client) => new((IAudioClient)client);

    public void Dispose()
    {
        _client.Stop();
        Marshal.ReleaseComObject(_packets);
        Marshal.ReleaseComObject(_client);
        _more.Dispose();
    }

    /// <summary>Until Windows has more sound, every hundredth of a second, or until the time is up when it is silent.</summary>
    public void Wait(int milliseconds) => _more.WaitOne(milliseconds);

    /// <summary>Takes in what was played since the last call. Nothing arrives while it is silent.</summary>
    public void Read()
    {
        while (true)
        {
            Marshal.ThrowExceptionForHR(_packets.GetNextPacketSize(out var next));
            if (next == 0) return;
            Marshal.ThrowExceptionForHR(_packets.GetBuffer(out var data, out var frames, out var flags, out _, out _));
            _meter.Feed((flags & 2) != 0 ? null : data, (int)frames);
            _packets.ReleaseBuffer(frames);
            _fed = Environment.TickCount64;
        }
    }

    /// <summary>Whether a thirtieth of a second has come together, or nothing comes at all.</summary>
    public bool Ready => _meter.Waiting is 0 or >= Rate / 36;

    public SoundLook Look(bool bands)
    {
        if (_meter.Waiting == 0 && Environment.TickCount64 - _fed > 120) _meter.Clear();   // it has stopped
        return _meter.Look(bands);
    }

    private sealed class Done : IActivateAudioInterfaceCompletionHandler
    {
        public ManualResetEventSlim Ready { get; } = new();
        public int ActivateCompleted(IActivateAudioInterfaceAsyncOperation operation) { Ready.Set(); return 0; }
    }

    [StructLayout(LayoutKind.Sequential, Pack = 2)]
    private struct WaveFormat { public ushort Tag, Channels; public int Rate, BytesPerSecond; public ushort Block, Bits, Extra; }

    [DllImport("mmdevapi.dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
    private static extern int ActivateAudioInterfaceAsync(string path, [MarshalAs(UnmanagedType.LPStruct)] Guid what, byte* options, IActivateAudioInterfaceCompletionHandler done, out IActivateAudioInterfaceAsyncOperation operation);

    [ComImport, Guid("41D949AB-9862-444A-80F6-C261334DA5EB"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IActivateAudioInterfaceCompletionHandler { [PreserveSig] int ActivateCompleted(IActivateAudioInterfaceAsyncOperation operation); }

    [ComImport, Guid("72A22D78-CDE4-431D-B8CC-843A71199B6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IActivateAudioInterfaceAsyncOperation { [PreserveSig] int GetActivateResult(out int result, [MarshalAs(UnmanagedType.IUnknown)] out object? client); }

    [ComImport, Guid("1CB9AD4C-DBFA-4C32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IAudioClient
    {
        [PreserveSig] int Initialize(int mode, uint flags, long buffer, long period, void* format, Guid* session);
        void Unused1(); void Unused2(); void Unused3(); void Unused4(); void Unused5(); void Unused6();
        [PreserveSig] int Start();
        [PreserveSig] int Stop();
        void Unused7();
        [PreserveSig] int SetEventHandle(IntPtr more);
        [PreserveSig] int GetService(ref Guid what, [MarshalAs(UnmanagedType.IUnknown)] out object service);
    }

    [ComImport, Guid("C8ADBD64-E71E-48A0-A4DE-185C395CD317"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IAudioCaptureClient
    {
        [PreserveSig] int GetBuffer(out float* data, out uint frames, out uint flags, out long position, out long time);
        [PreserveSig] int ReleaseBuffer(uint frames);
        [PreserveSig] int GetNextPacketSize(out uint frames);
    }
}
