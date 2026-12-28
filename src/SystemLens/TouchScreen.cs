using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.Win32.SafeHandles;

namespace SystemLens;

/// <summary>
/// Some touch screens stop answering after sleep while Windows still finds them in order. Restarting the USB port they are on
/// does what pulling the cable does. Only that one port is touched, and only after making sure that the touch screen is on it.
/// </summary>
internal static partial class TouchScreen
{
    internal sealed record Place(string Hub, int Port, int Vendor, int Product, DateTime Connected);

    /// <summary>The touch screens on USB. Those built into laptops are usually connected in another way and are left out.</summary>
    public static List<Place> Find()
    {
        var found = new List<Place>();
        uint count = 0;
        var size = (uint)Marshal.SizeOf<RawDevice>();
        if (GetRawInputDeviceList(null, ref count, size) != 0 || count == 0) return found;
        var all = new RawDevice[count];
        var got = GetRawInputDeviceList(all, ref count, size);
        if (got == uint.MaxValue) return found;
        foreach (var device in all.Take((int)got))
        {
            var info = new uint[8];   // size, kind, then for this kind: vendor, product, version, usage page and usage
            info[0] = 32;
            uint length = 32;
            if (device.Kind != 2 || GetRawInputDeviceInfo(device.Handle, 0x2000000b, info, ref length) is 0 or uint.MaxValue) continue;
            if (info[5] != 0x0004000D) continue;   // digitizer, touch screen
            length = 512;
            var name = new char[length];
            if (GetRawInputDeviceInfo(device.Handle, 0x20000007, name, ref length) is 0 or uint.MaxValue) continue;
            if (PlaceOf(new string(name).TrimEnd('\0')) is { } place && !found.Contains(place)) found.Add(place);
        }
        return found;
    }

    private static Place? PlaceOf(string path)
    {
        var parts = path.Split('#');   // \\?\HID, device, instance, class
        if (parts.Length < 3 || CM_Locate_DevNode(out var node, $@"HID\{parts[1]}\{parts[2]}", 0) != 0) return null;
        for (var i = 0; i < 6 && CM_Get_Parent(out var parent, node, 0) == 0; i++, node = parent)
        {
            if (HubPath(IdOf(parent)) is not { } hub) continue;
            uint port = 0, size = 4;
            var id = Ids().Match(IdOf(node));
            if (!id.Success || CM_Get_DevNode_Registry_Property(node, 0x1D, out _, ref port, ref size, 0) != 0 || port == 0) return null;
            return new(hub, (int)port, Convert.ToInt32(id.Groups[1].Value, 16), Convert.ToInt32(id.Groups[2].Value, 16), Connected(node));
        }
        return null;
    }

    private static DateTime Connected(uint node)
    {
        var key = new PropertyKey { Set = new("83da6326-97a6-4088-9453-a1923f573b29"), Id = 102 };   // when the device was last connected
        uint size = 8;
        return CM_Get_DevNode_Property(node, ref key, out _, out var at, ref size, 0) == 0 ? DateTime.FromFileTimeUtc(at) : default;
    }

    private static string IdOf(uint node)
    {
        var text = new StringBuilder(400);
        return CM_Get_Device_ID(node, text, text.Capacity, 0) == 0 ? text.ToString() : "";
    }

    private static string? HubPath(string id)
    {
        var kind = new Guid("f18a0e88-c30c-11d0-8815-00a0c906bed8");
        if (id.Length == 0 || CM_Get_Device_Interface_List_Size(out var length, ref kind, id, 0) != 0 || length < 2) return null;
        var list = new char[length];
        return CM_Get_Device_Interface_List(ref kind, id, list, length, 0) == 0 ? new string(list).Split('\0')[0] is { Length: > 0 } path ? path : null : null;
    }

    /// <summary>As if the cable was pulled and put back. Needs administrator access.</summary>
    public static void Restart(Place place)
    {
        using var hub = CreateFile(place.Hub, 0x40000000, 3, 0, 3, 0, 0);
        if (hub.IsInvalid) throw new Win32Exception();
        var about = new byte[512];
        BitConverter.GetBytes(place.Port).CopyTo(about, 0);
        if (!DeviceIoControl(hub, 0x220448, about, about.Length, about, about.Length, out _, 0)) throw new Win32Exception();
        if (BitConverter.ToUInt16(about, 12) != place.Vendor || BitConverter.ToUInt16(about, 14) != place.Product) throw new InvalidOperationException("Another device is on this port.");
        var port = new byte[8];
        BitConverter.GetBytes(place.Port).CopyTo(port, 0);
        if (!DeviceIoControl(hub, 0x220444, port, port.Length, port, port.Length, out _, 0)) throw new Win32Exception();
        if (BitConverter.ToUInt32(port, 4) is not 0 and var status) throw new InvalidOperationException($"The hub answered {status:X8}.");
    }

    /// <summary>A finger was felt, so the touch screen answers.</summary>
    public static void Touched()
    {
        var now = DateTime.UtcNow;
        if (_wokeAt is { } woke) { _wokeAt = null; Log.Note($"touch screen answers, {(now - woke).TotalSeconds:0} s after the screens came on"); }
        Volatile.Write(ref _touched, now.Ticks);
    }
    private static long _touched;
    private static DateTime? _wokeAt;
    private static CancellationTokenSource? _round;

    /// <summary>
    /// Restarts the touch screens that stay silent. When the screens come on again, a touch screen connects anew by itself some 10 to 15
    /// seconds later. Often it works then, and a restart would only disturb it; one too early does not always help either. So it is left
    /// alone for half a minute after its last connection, and restarted up to three times unless a finger was felt since then.
    /// </summary>
    public static async Task RestartAfterWakeAsync()
    {
        var round = new CancellationTokenSource();
        Interlocked.Exchange(ref _round, round)?.Cancel();   // the screens went off and on again meanwhile
        _wokeAt = DateTime.UtcNow;
        try { await RoundAsync(() => Find().Select(p => p.Connected).DefaultIfEmpty().Max(), () => new(Volatile.Read(ref _touched), DateTimeKind.Utc), () => RestartAll(), TimeSpan.FromSeconds(1), round.Token); }
        catch (OperationCanceledException) { }
    }

    /// <param name="second">How long a second is; shorter in a test.</param>
    internal static async Task RoundAsync(Func<DateTime> connected, Func<DateTime> touched, Action restart, TimeSpan second, CancellationToken stop)
    {
        var began = DateTime.UtcNow;
        await UntilBack(began - 5 * second, 60 * second, connected, second, stop);
        foreach (var at in (int[])[0, 100, 200])
        {
            if (began + at * second - DateTime.UtcNow is { Ticks: > 0 } left) await Task.Delay(left, stop);
            stop.ThrowIfCancellationRequested();
            if (touched() > connected()) return;
            restart();
        }
    }

    /// <summary>Waits until half a minute after the last connection since then, or as long as told when there is none.</summary>
    internal static async Task UntilBack(DateTime since, TimeSpan most, Func<DateTime> connected, TimeSpan second, CancellationToken stop)
    {
        for (var until = DateTime.UtcNow + most; DateTime.UtcNow < until; await Task.Delay(second / 2, stop))
            if (connected() is var at && at > since && DateTime.UtcNow - at > 30 * second) return;
    }

    /// <summary>Restarts every touch screen on USB and returns how many that were.</summary>
    public static int RestartAll()
    {
        var done = 0;
        foreach (var place in Find())
        {
            try { Restart(place); done++; Log.Note($"touch screen {place.Vendor:X4}:{place.Product:X4} on port {place.Port} restarted"); }
            catch (Exception e) when (e is Win32Exception or InvalidOperationException) { Log.Once("touch screen", e); }
        }
        return done;
    }

    [GeneratedRegex(@"VID_([0-9A-F]{4})&PID_([0-9A-F]{4})", RegexOptions.IgnoreCase)] private static partial Regex Ids();

    [StructLayout(LayoutKind.Sequential)] private struct RawDevice { public IntPtr Handle; public uint Kind; }
    [StructLayout(LayoutKind.Sequential)] private struct PropertyKey { public Guid Set; public uint Id; }
    [DllImport("user32.dll")] private static extern uint GetRawInputDeviceList([Out] RawDevice[]? list, ref uint count, uint size);
    [DllImport("user32.dll", EntryPoint = "GetRawInputDeviceInfoW")] private static extern uint GetRawInputDeviceInfo(IntPtr device, uint what, [In, Out] uint[] data, ref uint size);
    [DllImport("user32.dll", EntryPoint = "GetRawInputDeviceInfoW", CharSet = CharSet.Unicode)] private static extern uint GetRawInputDeviceInfo(IntPtr device, uint what, [In, Out] char[] data, ref uint size);
    [DllImport("cfgmgr32.dll", EntryPoint = "CM_Locate_DevNodeW", CharSet = CharSet.Unicode)] private static extern int CM_Locate_DevNode(out uint node, string id, uint flags);
    [DllImport("cfgmgr32.dll")] private static extern int CM_Get_Parent(out uint parent, uint node, uint flags);
    [DllImport("cfgmgr32.dll", EntryPoint = "CM_Get_Device_IDW", CharSet = CharSet.Unicode)] private static extern int CM_Get_Device_ID(uint node, StringBuilder text, int length, uint flags);
    [DllImport("cfgmgr32.dll", EntryPoint = "CM_Get_DevNode_Registry_PropertyW")] private static extern int CM_Get_DevNode_Registry_Property(uint node, uint property, out uint kind, ref uint value, ref uint size, uint flags);
    [DllImport("cfgmgr32.dll", EntryPoint = "CM_Get_DevNode_PropertyW")] private static extern int CM_Get_DevNode_Property(uint node, ref PropertyKey key, out uint kind, out long value, ref uint size, uint flags);
    [DllImport("cfgmgr32.dll", EntryPoint = "CM_Get_Device_Interface_List_SizeW", CharSet = CharSet.Unicode)] private static extern int CM_Get_Device_Interface_List_Size(out uint length, ref Guid kind, string id, uint flags);
    [DllImport("cfgmgr32.dll", EntryPoint = "CM_Get_Device_Interface_ListW", CharSet = CharSet.Unicode)] private static extern int CM_Get_Device_Interface_List(ref Guid kind, string id, [Out] char[] list, uint length, uint flags);
    [DllImport("kernel32.dll", EntryPoint = "CreateFileW", CharSet = CharSet.Unicode, SetLastError = true)] private static extern SafeFileHandle CreateFile(string name, uint access, uint share, IntPtr security, uint how, uint flags, IntPtr template);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern bool DeviceIoControl(SafeFileHandle device, uint code, byte[] input, int inputLength, byte[] output, int outputLength, out int returned, IntPtr overlapped);
}
