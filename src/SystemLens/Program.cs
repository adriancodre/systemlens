using System.Diagnostics;
using System.Text.Json;
using SystemLens.Monitoring;

namespace SystemLens;

internal static class Program
{
    public static readonly uint ShowMessage = Native.RegisterWindowMessageW(Log.Copy + ".Show");

    [STAThread]
    private static int Main(string[] args)
    {
        // Setup passes no user: it already runs as the person who is installing.
        if (args is ["--autostart-task", var mode, .. var rest])
            return MachineReader.IsElevated && Autostart.SetTask(mode == "on", rest is [var sid] ? sid : System.Security.Principal.WindowsIdentity.GetCurrent().User!.Value) ? 0 : 1;
        if (args is ["--report", var file]) return Report(file);

        if (args is ["--takeover", var old, ..] && int.TryParse(old, out var pid))
            try { using var previous = Process.GetProcessById(pid); previous.WaitForExit(10000); } catch (ArgumentException) { }

        var autostart = args.Contains("--autostart");
        // Opened by hand while it is set to start with Windows: the same way then, or it would miss sensors and could not restart a touch screen.
        if (args.Length == 0 && !MachineReader.IsElevated && !Running && Autostart.RunTask()) return 0;
        var settings = Settings.Load();

        Mutex? mutex = null;
        var first = false;
        try { mutex = new Mutex(true, @"Local\" + Log.Copy + ".Instance", out first); } catch (UnauthorizedAccessException) { } // held by an elevated copy
        using (mutex)
        {
            if (!first)
            {
                Native.AllowSetForegroundWindow(-1);
                Native.EnumWindows((window, _) => { Native.PostMessageW(window, ShowMessage, 0, 0); return true; }, 0); // a broadcast skips windows without a taskbar button
                return 0;
            }
            if (settings.AskForElevation && !autostart && !MachineReader.IsElevated && Elevate()) return 0;

            ApplicationConfiguration.Initialize();
            Application.SetHighDpiMode(HighDpiMode.PerMonitorV2);
            Application.ThreadException += (_, e) => Log.Once("window", e.Exception);
            AppDomain.CurrentDomain.UnhandledException += (_, e) => { if (e.ExceptionObject is Exception x) Log.Once("crash", x); };
            Application.Run(new MainForm(settings, autostart));
        }
        return 0;
    }

    /// <summary>Whether a copy is open already.</summary>
    public static bool Running
    {
        get
        {
            try { if (!Mutex.TryOpenExisting(@"Local\" + Log.Copy + ".Instance", out var other)) return false; other.Dispose(); return true; }
            catch (UnauthorizedAccessException) { return true; } // held by an elevated copy
        }
    }

    /// <summary>Starts an elevated copy that waits for this one to leave. False when the prompt is declined.</summary>
    public static bool Elevate()
    {
        try
        {
            using var _ = Process.Start(new ProcessStartInfo(Environment.ProcessPath!, ["--takeover", Environment.ProcessId.ToString()]) { UseShellExecute = true, Verb = "runas" });
            return true;
        }
        catch (System.ComponentModel.Win32Exception) { return false; }
    }

    /// <summary>Writes every sensor to a file, to attach to a bug report. Leaves out the computer name and network details.</summary>
    private static int Report(string file)
    {
        using var sampler = new Sampler { WantSensors = true };
        using var done = new ManualResetEventSlim();
        Snapshot? last = null;
        var count = 0;
        sampler.Sampled += x => { last = x; if (++count == 3) done.Set(); };
        sampler.Start();
        if (!done.Wait(60000) || last is null) return 1;
        sampler.Machine.Host = "";
        last.Nets.Clear();
        last.Activity.Top.Clear();
        last.Events = [];
        File.WriteAllText(file, JsonSerializer.Serialize(new { sampler.Machine, Sample = last }, new JsonSerializerOptions(MainForm.Json) { WriteIndented = true }));
        return 0;
    }
}
