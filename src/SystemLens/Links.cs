using System.ComponentModel;
using System.Diagnostics;
using Microsoft.CSharp.RuntimeBinder;
using System.Runtime.InteropServices;

namespace SystemLens;

internal static class Links
{
    /// <summary>
    /// Opens a page the way the desktop does. SystemLens often runs as administrator, and a browser started directly from it
    /// would inherit those rights; the desktop always runs with ordinary ones.
    /// </summary>
    public static void Open(string address)
    {
        try
        {
            dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("Shell.Application")!)!;
            var window = 0;
            dynamic desktop = shell.Windows().FindWindowSW(0, null, 8, ref window, 1); // 8: the desktop, 1: with its object model
            desktop.Document.Application.ShellExecute(address);
        }
        catch (Exception e) when (e is COMException or RuntimeBinderException or InvalidCastException or ArgumentException or NullReferenceException)
        {
            Log.Once("link", e);
            if (Monitoring.MachineReader.IsElevated) return; // better no page than a browser with administrator rights
            try { using var _ = Process.Start(new ProcessStartInfo(address) { UseShellExecute = true }); } catch (Win32Exception x) { Log.Once("link", x); }
        }
    }
}
