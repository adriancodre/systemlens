using System.ComponentModel;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

namespace SystemLens.Monitoring;

internal static unsafe partial class Native
{
    [StructLayout(LayoutKind.Sequential)]
    public struct MemoryStatusEx
    {
        public uint Length, MemoryLoad;
        public ulong TotalPhys, AvailPhys, TotalPageFile, AvailPageFile, TotalVirtual, AvailVirtual, AvailExtendedVirtual;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct PerformanceInformation
    {
        public uint Size;
        public nuint CommitTotal, CommitLimit, CommitPeak, PhysicalTotal, PhysicalAvailable, SystemCache,
            KernelTotal, KernelPaged, KernelNonpaged, PageSize;
        public uint HandleCount, ProcessCount, ThreadCount;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct DiskPerformance
    {
        public long BytesRead, BytesWritten, ReadTime, WriteTime, IdleTime;
        public uint ReadCount, WriteCount, QueueDepth, SplitCount;
        public long QueryTime;
        public uint StorageDeviceNumber;
        public fixed char StorageManagerName[8];
    }

    [DllImport("kernel32.dll", SetLastError = true)]
    public static extern bool GlobalMemoryStatusEx(ref MemoryStatusEx status);

    [DllImport("psapi.dll", SetLastError = true)]
    public static extern bool GetPerformanceInfo(out PerformanceInformation info, uint size);

    [DllImport("ntdll.dll")]
    public static extern int NtQuerySystemInformation(int infoClass, void* buffer, int length, out int returned);

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern SafeFileHandle CreateFileW(string name, uint access, uint share, nint security, uint disposition, uint flags, nint template);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool DeviceIoControl(SafeFileHandle device, uint code, void* input, int inputSize, void* output, int outputSize, out int returned, nint overlapped);

    /// <summary>Opens a device with no access rights: enough for the queries below, and it needs no administrator.</summary>
    public static SafeFileHandle OpenDevice(string path) => CreateFileW(path, 0, 3, 0, 3, 0, 0);

    public static bool TryDiskPerformance(SafeFileHandle disk, out DiskPerformance performance)
    {
        fixed (DiskPerformance* p = &performance)
            return DeviceIoControl(disk, 0x70020, null, 0, p, sizeof(DiskPerformance), out _, 0);
    }

    /// <summary>Drive temperature as Windows reports it (StorageDeviceTemperatureProperty).</summary>
    public static float? DiskTemperature(SafeFileHandle disk)
    {
        var query = stackalloc uint[3] { 52, 0, 0 };
        var buffer = stackalloc byte[512];
        if (!DeviceIoControl(disk, 0x2D1400, query, 12, buffer, 512, out var size, 0) || size < 28) return null;
        if (*(ushort*)(buffer + 12) == 0) return null;
        var value = *(short*)(buffer + 26);
        return value is > 0 and < 120 ? value : null;
    }

    public sealed record NvmeHealth(float? Temp, float Used, float Spare, double Read, double Written, double Cycles, double Hours, double UnsafeShutdowns, double MediaErrors);

    /// <summary>NVMe health log through the standard Windows query, which works without administrator rights.</summary>
    public static NvmeHealth? ReadNvmeHealth(SafeFileHandle disk)
    {
        const int size = 48 + 512;
        var buffer = stackalloc byte[size];
        new Span<byte>(buffer, size).Clear();
        var q = (uint*)buffer;
        (q[0], q[2], q[3], q[4], q[6], q[7]) = (50, 3, 2, 2, 40, 512); // device protocol data, NVMe, log page, health
        if (!DeviceIoControl(disk, 0x2D1400, buffer, size, buffer, size, out var returned, 0) || returned < size) return null;
        var log = buffer + 48;
        double Big(int offset) => *(ulong*)(log + offset);
        var kelvin = *(ushort*)(log + 1);
        if (kelvin == 0) return null;
        var temp = kelvin - 273f;
        return new(temp is > 0 and < 120 ? temp : null, log[5], log[3], Big(32) * 512000, Big(48) * 512000, Big(112), Big(128), Big(144), Big(160));
    }

    /// <summary>Physical disk numbers behind a volume such as "C:".</summary>
    public static List<int> DisksOfVolume(string letter)
    {
        var result = new List<int>();
        using var volume = OpenDevice($@"\\.\{letter}");
        if (volume.IsInvalid) return result;
        var buffer = stackalloc byte[1024];
        if (!DeviceIoControl(volume, 0x560000, null, 0, buffer, 1024, out _, 0)) return result;
        var count = *(int*)buffer;
        for (var i = 0; i < count && i < 40; i++) result.Add(*(int*)(buffer + 8 + i * 24));
        return result;
    }

    // --- displays ---

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct DisplayDevice
    {
        public int Size;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string DeviceName;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string DeviceString;
        public int StateFlags;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string DeviceId;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string DeviceKey;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct DevMode
    {
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string DeviceName;
        public ushort SpecVersion, DriverVersion, Size, DriverExtra;
        public uint Fields;
        public int PositionX, PositionY;
        public uint DisplayOrientation, DisplayFixedOutput;
        public short Color, Duplex, YResolution, TTOption, Collate;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string FormName;
        public ushort LogPixels;
        public uint BitsPerPel, PelsWidth, PelsHeight, DisplayFlags, DisplayFrequency, ICMMethod, ICMIntent, MediaType,
            DitherType, Reserved1, Reserved2, PanningWidth, PanningHeight;
    }

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern bool EnumDisplayDevicesW(string? device, uint index, ref DisplayDevice info, uint flags);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern bool EnumDisplaySettingsW(string device, int mode, ref DevMode info);

    [DllImport("dwmapi.dll")]
    public static extern int DwmSetWindowAttribute(nint window, int attribute, ref int value, int size);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern uint RegisterWindowMessageW(string name);

    [DllImport("user32.dll")]
    public static extern bool PostMessageW(nint window, uint message, nint wParam, nint lParam);
    [DllImport("user32.dll")] public static extern bool SetWindowPos(nint window, nint after, int x, int y, int width, int height, uint flags);
    public delegate bool WindowVisitor(nint window, nint data);
    [DllImport("user32.dll")] public static extern bool EnumWindows(WindowVisitor visitor, nint data);

    [DllImport("user32.dll")]
    public static extern bool AllowSetForegroundWindow(int processId);

    [DllImport("user32.dll")]
    public static extern bool ChangeWindowMessageFilterEx(nint window, uint message, uint action, nint info);
}

/// <summary>Small wrapper over PDH. Counter paths are the English ones, so it works on every Windows language.</summary>
internal sealed unsafe class PdhQuery : IDisposable
{
    [DllImport("pdh.dll", CharSet = CharSet.Unicode)] private static extern uint PdhOpenQueryW(string? source, nint user, out nint query);
    [DllImport("pdh.dll", CharSet = CharSet.Unicode)] private static extern uint PdhAddEnglishCounterW(nint query, string path, nint user, out nint counter);
    [DllImport("pdh.dll")] private static extern uint PdhCollectQueryData(nint query);
    [DllImport("pdh.dll")] private static extern uint PdhGetFormattedCounterValue(nint counter, uint format, out uint type, out CounterValue value);
    [DllImport("pdh.dll", CharSet = CharSet.Unicode)] private static extern uint PdhGetFormattedCounterArrayW(nint counter, uint format, ref uint size, out uint count, void* items);
    [DllImport("pdh.dll")] private static extern uint PdhCloseQuery(nint query);

    [StructLayout(LayoutKind.Sequential)] private struct CounterValue { public uint Status; public double Value; }
    [StructLayout(LayoutKind.Sequential)] private struct CounterItem { public char* Name; public CounterValue Value; }

    private const uint FormatDouble = 0x200 | 0x8000; // no 100 % cap
    private readonly nint _query;
    private readonly Dictionary<string, nint> _counters = [];
    private byte[] _buffer = new byte[64 * 1024];

    public PdhQuery(params string[] paths)
    {
        if (PdhOpenQueryW(null, 0, out _query) != 0) return;
        foreach (var path in paths)
            if (PdhAddEnglishCounterW(_query, path, 0, out var counter) == 0) _counters[path] = counter;
        PdhCollectQueryData(_query);
    }

    public bool Collect() => _query != 0 && PdhCollectQueryData(_query) == 0;

    public double? Value(string path) =>
        _counters.TryGetValue(path, out var counter)
        && PdhGetFormattedCounterValue(counter, FormatDouble, out _, out var value) == 0 && value.Status <= 1
            ? value.Value : null;

    public List<(string Name, double Value)> Values(string path)
    {
        var result = new List<(string, double)>();
        if (!_counters.TryGetValue(path, out var counter)) return result;
        for (var attempt = 0; attempt < 3; attempt++)
        {
            var size = (uint)_buffer.Length;
            fixed (byte* p = _buffer)
            {
                var status = PdhGetFormattedCounterArrayW(counter, FormatDouble, ref size, out var count, p);
                if (status == 0x800007D2) { _buffer = new byte[size + 16 * 1024]; continue; }
                if (status != 0) return result;
                var items = (CounterItem*)p;
                for (var i = 0; i < count; i++)
                    if (items[i].Value.Status <= 1) result.Add((new string(items[i].Name), items[i].Value.Value));
                return result;
            }
        }
        return result;
    }

    public void Dispose() { if (_query != 0) PdhCloseQuery(_query); }
}
