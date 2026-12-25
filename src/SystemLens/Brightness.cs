using System.Runtime.InteropServices;

namespace SystemLens;

/// <summary>
/// Backlight of an external monitor over the video cable (DDC/CI). Not every monitor answers, and one that does may miss a
/// question now and then, so every call is repeated a few times. The calls take tens of milliseconds: never on the window thread.
/// </summary>
internal static class Brightness
{
    private static readonly Lock Gate = new();

    public static IntPtr MonitorOf(IntPtr window) => MonitorFromWindow(window, 2);

    /// <summary>0 to 100, or null when the monitor does not take part.</summary>
    public static int? Read(IntPtr monitor) => With(monitor, (handle, min, now, max) => (int)Math.Round((now - min) * 100.0 / (max - min)));

    public static bool Set(IntPtr monitor, int percent) => With(monitor, (handle, min, _, max) =>
    {
        var value = min + (uint)Math.Round((max - min) * Math.Clamp(percent, 0, 100) / 100.0);
        return Again(() => SetMonitorBrightness(handle, value)) ? percent : null;
    }) is not null;

    private static int? With(IntPtr monitor, Func<IntPtr, uint, uint, uint, int?> use)
    {
        lock (Gate)
        {
            if (!GetNumberOfPhysicalMonitorsFromHMONITOR(monitor, out var count) || count == 0) return null;
            var all = new Physical[count];
            if (!GetPhysicalMonitorsFromHMONITOR(monitor, count, all)) return null;
            try
            {
                uint min = 0, now = 0, max = 0;
                return Again(() => GetMonitorBrightness(all[0].Handle, out min, out now, out max) && max > min) ? use(all[0].Handle, min, now, max) : null;
            }
            finally { foreach (var one in all) DestroyPhysicalMonitor(one.Handle); }
        }
    }

    private static bool Again(Func<bool> ask)
    {
        for (var i = 0; i < 4; i++) { if (ask()) return true; Thread.Sleep(50); }
        return false;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode, Pack = 1)]
    private struct Physical { public IntPtr Handle; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string Name; }

    [DllImport("user32.dll")] private static extern IntPtr MonitorFromWindow(IntPtr window, uint flags);
    [DllImport("dxva2.dll")] private static extern bool GetNumberOfPhysicalMonitorsFromHMONITOR(IntPtr monitor, out uint count);
    [DllImport("dxva2.dll", CharSet = CharSet.Unicode)] private static extern bool GetPhysicalMonitorsFromHMONITOR(IntPtr monitor, uint count, [Out] Physical[] all);
    [DllImport("dxva2.dll")] private static extern bool GetMonitorBrightness(IntPtr handle, out uint min, out uint now, out uint max);
    [DllImport("dxva2.dll")] private static extern bool SetMonitorBrightness(IntPtr handle, uint value);
    [DllImport("dxva2.dll")] private static extern bool DestroyPhysicalMonitor(IntPtr handle);
}
