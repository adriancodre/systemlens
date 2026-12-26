using System.Runtime.InteropServices;

namespace SystemLens;

/// <summary>Tells when the screens are on again, after sleep or only after they were switched off to save power.</summary>
internal sealed class ScreenWake : NativeWindow, IDisposable
{
    private static Guid _displayState = new("6fe69556-704a-47a0-8f24-c28d936fda47");
    private readonly System.Windows.Forms.Timer _settle = new() { Interval = 2000 };   // sleep tells it twice
    private readonly nint _registration;
    private bool _dark;

    public ScreenWake(Action woke)
    {
        _settle.Tick += (_, _) => { _settle.Stop(); woke(); };
        CreateHandle(new CreateParams());
        _registration = RegisterPowerSettingNotification(Handle, ref _displayState, 0);
    }

    protected override void WndProc(ref Message m)
    {
        if (m.Msg == 0x218)   // WM_POWERBROADCAST
        {
            if (m.WParam is 7 or 0x12) Restart();   // back from sleep
            else if (m.WParam == 0x8013 && Marshal.PtrToStructure<Guid>(m.LParam) == _displayState)
            {
                var off = Marshal.ReadInt32(m.LParam, 20) == 0;   // 0 off, 1 on, 2 dimmed; the first one only tells how it is now
                if (_dark && !off) Restart();
                _dark = off;
            }
        }
        base.WndProc(ref m);
    }

    private void Restart() { _settle.Stop(); _settle.Start(); }

    public void Dispose()
    {
        _settle.Dispose();
        if (_registration != 0) UnregisterPowerSettingNotification(_registration);
        DestroyHandle();
    }

    [DllImport("user32.dll", SetLastError = true)] private static extern nint RegisterPowerSettingNotification(nint window, ref Guid setting, uint flags);
    [DllImport("user32.dll")] private static extern bool UnregisterPowerSettingNotification(nint registration);
}
