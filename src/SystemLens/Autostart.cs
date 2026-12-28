using System.ComponentModel;
using System.Diagnostics;
using System.Security.Principal;
using Microsoft.Win32;
using SystemLens.Monitoring;

namespace SystemLens;

/// <summary>
/// Two ways to start with Windows. An installed copy uses a scheduled task that runs elevated, so fans, voltages and
/// temperatures are there without a prompt at every sign-in. A portable copy uses the ordinary Run key: a file any
/// program can overwrite must never be started with administrator rights.
/// </summary>
internal static class Autostart
{
    private const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run", Name = "SystemLens";
    private static string Exe => Environment.ProcessPath!;

    public static bool Installed { get; } = new[] { Environment.SpecialFolder.ProgramFiles, Environment.SpecialFolder.ProgramFilesX86 }
        .Any(f => Exe.StartsWith(Environment.GetFolderPath(f) + @"\", StringComparison.OrdinalIgnoreCase));

    private static bool HasRunKey { get { using var key = Registry.CurrentUser.OpenSubKey(RunKey); return key?.GetValue(Name) is not null; } }
    private static bool HasTask => Schtasks("/Query", "/TN", Name) == 0;
    public static bool Enabled => HasRunKey || HasTask;

    public static bool Set(bool on)
    {
        using (var key = Registry.CurrentUser.CreateSubKey(RunKey))
        {
            if (on && !Installed) { key.SetValue(Name, $"\"{Exe}\" --autostart"); return true; }
            if (!on) key.DeleteValue(Name, false);
        }
        if (!on && !HasTask) return true;
        var sid = WindowsIdentity.GetCurrent().User!.Value;
        if (MachineReader.IsElevated) return SetTask(on, sid);
        try
        {
            using var helper = Process.Start(new ProcessStartInfo(Exe, ["--autostart-task", on ? "on" : "off", sid]) { UseShellExecute = true, Verb = "runas" });
            helper?.WaitForExit(20000);
            return helper is { HasExited: true, ExitCode: 0 };
        }
        catch (Win32Exception) { return false; } // the prompt was declined
    }

    /// <summary>Opens the installed copy the way it starts with Windows, elevated and without a prompt. False when it did not open.</summary>
    public static bool RunTask()
    {
        if (!Installed || !HasTask || Schtasks("/Run", "/TN", Name) != 0) return false;
        for (var i = 0; i < 50; i++, Thread.Sleep(100)) if (Program.Running) return true;
        return false;
    }

    public static bool SetTask(bool on, string sid)
    {
        if (!on) return Schtasks("/Delete", "/TN", Name, "/F") == 0;
        if (!Installed) return false;
        var user = new SecurityIdentifier(sid).Value;
        var file = Path.Combine(Path.GetDirectoryName(Exe)!, "autostart-task.xml"); // only administrators can write here
        File.WriteAllText(file, $"""
            <?xml version="1.0" encoding="UTF-16"?>
            <Task version="1.4" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
              <RegistrationInfo><Description>Opens SystemLens at sign-in with access to all sensors.</Description></RegistrationInfo>
              <Triggers><LogonTrigger><Enabled>true</Enabled><UserId>{user}</UserId><Delay>PT3S</Delay></LogonTrigger></Triggers>
              <Principals><Principal id="Author"><UserId>{user}</UserId><LogonType>InteractiveToken</LogonType><RunLevel>HighestAvailable</RunLevel></Principal></Principals>
              <Settings>
                <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy><DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
                <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries><ExecutionTimeLimit>PT0S</ExecutionTimeLimit><Priority>5</Priority>
              </Settings>
              <Actions Context="Author"><Exec><Command>{System.Security.SecurityElement.Escape(Exe)}</Command><Arguments>--autostart</Arguments></Exec></Actions>
            </Task>
            """, System.Text.Encoding.Unicode);
        try { return Schtasks("/Create", "/TN", Name, "/XML", file, "/F") == 0; } finally { File.Delete(file); }
    }

    private static int Schtasks(params string[] arguments)
    {
        using var process = Process.Start(new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "schtasks.exe"), arguments) { CreateNoWindow = true, UseShellExecute = false, RedirectStandardOutput = true, RedirectStandardError = true });
        process!.StandardOutput.ReadToEnd();
        process.WaitForExit();
        return process.ExitCode;
    }
}
