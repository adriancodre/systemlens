using System.Diagnostics;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Win32;
using SystemLens.Monitoring;

namespace SystemLens;

internal sealed class MainForm : Form
{
    private const string Origin = "https://systemlens.example";
    public static readonly JsonSerializerOptions Json = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase, DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
        NumberHandling = JsonNumberHandling.AllowNamedFloatingPointLiterals,
    };

    private readonly Settings _settings;
    private readonly bool _autostart;
    private readonly Sampler _sampler = new();
    private WebView2 _web = new() { Dock = DockStyle.Fill };
    private readonly NotifyIcon _tray = new();
    private readonly System.Windows.Forms.Timer _displayTimer = new() { Interval = 1500 };
    private readonly ScreenWake _wake;
    private readonly List<string> _early = [];   // messages produced before the page is listening
    private bool _pageReady, _sampling, _moving, _exiting;
    private volatile bool _awake = true;
    private CancellationTokenSource? _updateCheck;
    private Version? _newer;
    private readonly Dimmer _dimmer;
    private readonly PlayWatch _play = new();
    private readonly SoundWatch _sound;
    private readonly NowPlaying _music;
    private Song? _song;
    private int _songArt;
    private bool _wantLyrics;
    private CancellationTokenSource? _lyrics;
    private long _lastPlay;
    private Art? _art;
    private string? _artKey;
    private int _artTurn;

    public MainForm(Settings settings, bool autostart)
    {
        (_settings, _autostart) = (settings, autostart);
        _dimmer = new Dimmer(settings, all => { if (all) SendWindow(); SendLight(); });
        Players.Off = settings.PlayersOff;
        _music = new NowPlaying((song, art) => { try { if (IsHandleCreated) BeginInvoke(() => ShowSong(song, art)); } catch (InvalidOperationException) { } }, player => _sound!.Reported = player);
        _sound = new SoundWatch(player => { _music!.Player = player; Post(new { type = "music", player = player ?? "" }); }, x => Post(new { type = "vu", l = MathF.Round(x.Left, 4), r = MathF.Round(x.Right, 4), p = MathF.Round(x.Peak, 3), bands = x.Bands }), x => Post(new { type = "volume", level = x }));
        Text = "SystemLens";
        AutoScaleMode = AutoScaleMode.None;
        StartPosition = FormStartPosition.Manual;
        MinimumSize = new Size(480, 480);
        ShowInTaskbar = false; // it lives next to the clock
        BackColor = Background();
        _web.DefaultBackgroundColor = BackColor;
        using (var icon = typeof(MainForm).Assembly.GetManifestResourceStream("systemlens.ico")!) Icon = new Icon(icon);
        Controls.Add(_web);

        var menu = new ContextMenuStrip();
        menu.Items.Add("", null, (_, _) => Reveal());
        menu.Items.Add("", null, async (_, _) => await Task.Run(TouchScreen.RestartAll));   // here because the mouse still works when the touch screen does not
        menu.Items.Add("", null, (_, _) => { _exiting = true; Close(); });
        menu.Opening += (_, _) =>
        {
            var ro = (string?)_settings.Ui["lang"] == "ro";
            (menu.Items[0].Text, menu.Items[1].Text, menu.Items[2].Text) = ro ? ("Arată SystemLens", "Repornește ecranul tactil", "Ieșire") : ("Show SystemLens", "Restart the touch screen", "Exit");
            menu.Items[1].Visible = MachineReader.IsElevated && TouchScreen.Find().Count > 0;
        };
        (_tray.Icon, _tray.Text, _tray.ContextMenuStrip, _tray.Visible) = (Icon, "SystemLens", menu, true);
        _tray.MouseClick += (_, e) => { if (e.Button != MouseButtons.Left) return; if (Visible && WindowState != FormWindowState.Minimized) WindowState = FormWindowState.Minimized; else Reveal(); };

        _displayTimer.Tick += (_, _) => { _displayTimer.Stop(); Place(); SendWindow(); FindLight(true); };
        SystemEvents.DisplaySettingsChanged += DisplaysChanged;
        _wake = new ScreenWake(async () =>
        {
            if (!_settings.RestartTouch) return;
            if (MachineReader.IsElevated) await Task.Run(TouchScreen.RestartAfterWakeAsync); else Log.Note("touch screen left alone: SystemLens is open without administrator access");
        });

        _sampler.IntervalMs = Math.Clamp(settings.IntervalMs, 500, 10000);
        _sampler.Progress += (step, found) => Post(new { type = "step", step, found });
        _sampler.Ready += () => { _sampling = true; Post(new { type = "ready", machine = _sampler.Machine, history = _sampler.ReadHistory() }); };
        _sampler.Sampled += x =>
        {
            if (_awake) Post(new { type = "tick", data = x });
            try { if (IsHandleCreated) BeginInvoke(() => { if (!IsDisposed) WatchPlay(x); }); } catch (InvalidOperationException) { } // closing
        };
        Place();
    }

    protected override bool ShowWithoutActivation => _autostart;

    private Color Background()
    {
        try { return ColorTranslator.FromHtml((string?)_settings.Ui["background"] ?? "#0f1215"); } catch (Exception) { return Color.FromArgb(15, 18, 21); }
    }

    // --- window ---

    private Screen Target()
    {
        var screens = Screen.AllScreens;
        return screens.FirstOrDefault(s => _settings.DisplayId is { } id && MachineReader.StableId(s.DeviceName) == id)
            ?? screens.FirstOrDefault(s => !s.Primary) ?? Screen.PrimaryScreen ?? screens[0];
    }

    private void Place()
    {
        if (WindowState == FormWindowState.Minimized) return;
        _moving = true;
        try
        {
            var screen = Target();
            // A page exactly as large as the monitor goes to it directly, as a game does, and the graphics card then keeps its memory at full speed.
            // One row in the color of the background keeps it an ordinary window.
            Padding = _settings.Fullscreen ? new Padding(0, 0, 0, 1) : Padding.Empty;
            if (_settings.Fullscreen)
            {
                if (WindowState != FormWindowState.Normal) WindowState = FormWindowState.Normal;
                if (FormBorderStyle != FormBorderStyle.None) FormBorderStyle = FormBorderStyle.None;
                Bounds = screen.Bounds;
                if (Bounds != screen.Bounds) Bounds = screen.Bounds; // crossing to another scaling factor resizes the window once
            }
            else
            {
                FormBorderStyle = FormBorderStyle.Sizable;
                var saved = _settings.Bounds is [var x, var y, var w, var h] ? new Rectangle(x, y, w, h) : Rectangle.Empty;
                if (saved.IsEmpty || !Screen.AllScreens.Any(s => s.WorkingArea.IntersectsWith(Rectangle.Inflate(saved, -60, -60))))
                {
                    var area = screen.WorkingArea;
                    saved = new Rectangle(area.X + area.Width / 10, area.Y + area.Height / 10, area.Width * 8 / 10, area.Height * 8 / 10);
                }
                Bounds = saved;
                if (_settings.Maximized) WindowState = FormWindowState.Maximized;
            }
        }
        finally { _moving = false; }
    }

    private void Remember()
    {
        if (_moving || !Visible || WindowState == FormWindowState.Minimized) return;
        _settings.DisplayId = MachineReader.StableId(Screen.FromControl(this).DeviceName);
        if (!_settings.Fullscreen)
        {
            _settings.Maximized = WindowState == FormWindowState.Maximized;
            var b = _settings.Maximized ? RestoreBounds : Bounds;
            _settings.Bounds = [b.X, b.Y, b.Width, b.Height];
        }
        _settings.Save();
    }

    private void DisplaysChanged(object? sender, EventArgs e)
    {
        // Monitors come back one at a time after sleep; wait until the list settles before moving.
        if (IsHandleCreated) BeginInvoke(() => { _displayTimer.Stop(); _displayTimer.Start(); });
    }

    protected override void OnResizeEnd(EventArgs e) { base.OnResizeEnd(e); Remember(); FindLight(); }

    protected override void OnSizeChanged(EventArgs e)
    {
        base.OnSizeChanged(e);
        if (!IsHandleCreated) return;
        if (WindowState == FormWindowState.Minimized) Native.SetWindowPos(Handle, 0, -32000, -32000, 0, 0, 0x15); // else Windows parks a small title bar on the desktop
        SetAwake(WindowState != FormWindowState.Minimized && Visible);
        if (!_moving && !_settings.Fullscreen && WindowState != FormWindowState.Minimized && (WindowState == FormWindowState.Maximized) != _settings.Maximized) Remember();
    }

    protected override void OnVisibleChanged(EventArgs e) { base.OnVisibleChanged(e); if (IsHandleCreated) SetAwake(Visible && WindowState != FormWindowState.Minimized); }

    /// <summary>Hidden or minimized, the page is suspended and only the history keeps filling.</summary>
    private async void SetAwake(bool awake)
    {
        if (_awake == awake || _web.CoreWebView2 is not { } core) return;
        _awake = _sound.Awake = awake;
        try
        {
            if (awake)
            {
                core.Resume();
                _web.Visible = true;
                Place();
                if (_sampling) { var history = await Task.Run(_sampler.ReadHistory); Post(new { type = "history", history }); }
            }
            else { _web.Visible = false; await core.TrySuspendAsync(); }
        }
        catch (Exception e) when (e is InvalidOperationException or System.Runtime.InteropServices.COMException) { Log.Once("suspend", e); }
    }

    private void Reveal()
    {
        Show();
        if (WindowState == FormWindowState.Minimized) WindowState = _settings is { Fullscreen: false, Maximized: true } ? FormWindowState.Maximized : FormWindowState.Normal;
        Activate();
    }

    protected override void WndProc(ref Message m)
    {
        if (m.Msg == Program.ShowMessage) { Reveal(); return; }
        base.WndProc(ref m);
    }

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        var dark = 1;
        Native.DwmSetWindowAttribute(Handle, 20, ref dark, 4);
        Native.ChangeWindowMessageFilterEx(Handle, Program.ShowMessage, 1, 0); // let a normal copy wake an elevated one
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        if (_settings.CloseToTray && !_exiting && e.CloseReason == CloseReason.UserClosing) { e.Cancel = true; Hide(); return; }
        Remember();
        SystemEvents.DisplaySettingsChanged -= DisplaysChanged;
        _wake.Dispose();
        _tray.Visible = false;
        _updateCheck?.Cancel();
        _dimmer.Close();
        _sound.Dispose();
        _music.Dispose();
        _lyrics?.Cancel();
        _sampler.Dispose();
        base.OnFormClosing(e);
    }

    // --- page ---

    protected override async void OnLoad(EventArgs e)
    {
        base.OnLoad(e);
        _sampler.Start();
        CheckForUpdates();
        try
        {
            // An elevated browser process cannot share its data folder with a normal one.
            var data = Path.Combine(Log.Folder, MachineReader.IsElevated ? "WebView2-elevated" : "WebView2");
            var environment = await CoreWebView2Environment.CreateAsync(null, data);
            for (var tries = 1; ; tries++)
            {
                try { await _web.EnsureCoreWebView2Async(environment); break; }
                catch (Exception x) when (tries < 10 && !IsDisposed && x is (System.Runtime.InteropServices.COMException or InvalidOperationException) and not WebView2RuntimeNotFoundException)
                {
                    // Right after signing in, Windows is not always ready for it. A control that failed once is not used again.
                    Log.Note($"webview: try {tries} failed, {x.Message}");
                    Controls.Remove(_web);
                    _web.Dispose();
                    await Task.Delay(3000);
                    if (IsDisposed) return;
                    Controls.Add(_web = new() { Dock = DockStyle.Fill, DefaultBackgroundColor = BackColor });
                }
            }
        }
        catch (Exception x) when (x is WebView2RuntimeNotFoundException or System.Runtime.InteropServices.COMException or InvalidOperationException)
        {
            Log.Once("webview", x);
            var missing = x is WebView2RuntimeNotFoundException;
            if (MessageBox.Show(this, missing ? "SystemLens draws its window with Microsoft Edge WebView2, which is not installed on this computer.\n\nOpen the download page?" : "The window could not be created. Close other copies of SystemLens and try again.\n\n" + x.Message,
                "SystemLens", missing ? MessageBoxButtons.YesNo : MessageBoxButtons.OK) == DialogResult.Yes) OpenLink("webview");
            _exiting = true; Close(); return;
        }

        var core = _web.CoreWebView2;
        var s = core.Settings;
        s.AreDefaultContextMenusEnabled = s.IsStatusBarEnabled = s.IsZoomControlEnabled = s.AreBrowserAcceleratorKeysEnabled = s.IsPinchZoomEnabled = s.IsSwipeNavigationEnabled = false;
        s.IsPasswordAutosaveEnabled = s.IsGeneralAutofillEnabled = false;
#if !DEBUG
        s.AreDevToolsEnabled = false;
#endif
        core.AddWebResourceRequestedFilter(Origin + "/*", CoreWebView2WebResourceContext.All);
        core.WebResourceRequested += (_, r) =>
        {
            var path = new Uri(r.Request.Uri).AbsolutePath.TrimStart('/');
            var stream = Picture(path) ?? typeof(MainForm).Assembly.GetManifestResourceStream("ui/" + (path.Length == 0 ? "index.html" : path));
            var type = Path.GetExtension(path) switch { ".js" => "text/javascript", ".css" => "text/css", ".woff2" => "font/woff2", "" when path.EndsWith("/logo") => "image/png", "" when path.StartsWith("game/") || path.StartsWith("song/") => "image/jpeg", _ => "text/html" };
            r.Response = stream is null ? core.Environment.CreateWebResourceResponse(null, 404, "Not Found", "") : core.Environment.CreateWebResourceResponse(stream, 200, "OK", $"Content-Type: {type}; charset=utf-8\nCache-Control: no-store");
        };
        core.NavigationStarting += (_, n) => n.Cancel = !n.Uri.StartsWith(Origin + "/", StringComparison.Ordinal);
        core.NewWindowRequested += (_, n) => n.Handled = true;
        core.ProcessFailed += (_, f) => { Log.Once("page", new InvalidOperationException(f.ProcessFailedKind.ToString())); if (f.ProcessFailedKind is CoreWebView2ProcessFailedKind.RenderProcessExited or CoreWebView2ProcessFailedKind.RenderProcessUnresponsive) core.Reload(); };
        core.WebMessageReceived += (_, m) => { if (m.Source.StartsWith(Origin + "/", StringComparison.Ordinal)) Handle_(m.WebMessageAsJson); };
        core.Navigate(Origin + "/");
    }

    private void Post(object message)
    {
        var text = JsonSerializer.Serialize(message, Json);
        if (!IsHandleCreated || IsDisposed) return;
        try
        {
            BeginInvoke(() =>
            {
                if (IsDisposed) return;
                if (!_pageReady) { if (_early.Count < 200) _early.Add(text); return; }
                try { _web.CoreWebView2?.PostWebMessageAsJson(text); } catch (InvalidOperationException) { }
            });
        }
        catch (InvalidOperationException) { } // the window closed between the check and the call
    }

    private static string Version_ => Application.ProductVersion.Split('+', '-')[0];

    private async void CheckForUpdates()
    {
        _updateCheck?.Cancel();
        _newer = null;
        if (!_settings.CheckForUpdates) return;
        var check = _updateCheck = new CancellationTokenSource();
        var newer = await Updates.FindAsync(Version.Parse(Version_), check.Token);
        if (check.IsCancellationRequested || newer is null) return;
        _newer = newer;
        SendWindow();
    }

    /// <summary>The window may be on another monitor now, or this one may have changed by itself.</summary>
    private void FindLight(bool again = false)
    {
        if (IsHandleCreated && WindowState != FormWindowState.Minimized) _dimmer.Attach(Brightness.MonitorOf(Handle), MachineReader.StableId(Screen.FromControl(this).DeviceName), again);
    }

    private void SendLight() => Post(new { type = "light", value = _dimmer.Light, dimmed = _dimmer.PageLight });

    /// <summary>The second monitor should not shine next to a game, nor in a dark room.</summary>
    private void WatchPlay(Snapshot x)
    {
        var playing = _play.Update(x.Game is not null, x.Gpus.Max(g => g.Load) ?? 0, _lastPlay == 0 ? 1 : (x.Time - _lastPlay) / 1000.0);
        _lastPlay = x.Time;
        if (x.Game is { } game && game.Key != _artKey) FindArt(game);
        _dimmer.Update(playing);
    }

    private void ShowSong(Song? song, int art)
    {
        if (IsDisposed) return;
        var other = song?.Key != _song?.Key || song?.Duration != _song?.Duration;
        (_song, _songArt) = (song, art);
        Post(new { type = "song", song, cover = art > 0 ? $"song/{art}/cover" : null });
        if (other) FindLyrics();
    }

    private async void FindLyrics()
    {
        _lyrics?.Cancel();
        if (!_wantLyrics || _song is not { } song) return;
        var ask = _lyrics = new CancellationTokenSource();
        var asked = song.Video ? Lyrics.OfVideo(song) : song;
        var sheet = asked is null ? new LyricSheet("none", false, []) : await Task.Run(() => Lyrics.FindAsync(asked, ask.Token));
        if (!ask.IsCancellationRequested && !IsDisposed) Post(new { type = "lyrics", key = song.Key, sheet });
    }

    private async void FindArt(GameSample game)
    {
        (_artKey, _art) = (game.Key, null);
        var turn = ++_artTurn;
        if (game.Installed is not { } installed) return;
        var online = _settings.GamePictures;
        var art = await Task.Run(() => GameArt.FindAsync(installed, online, CancellationToken.None));
        if (turn != _artTurn || IsDisposed) return;
        _art = art;
        SendArt();
    }

    private void SendArt()
    {
        string? At(string? file, string name) => file is null ? null : $"game/{_artTurn}/{name}";
        if (_artKey is not null) Post(new { type = "art", key = _artKey, hero = At(_art?.Hero, "hero"), cover = At(_art?.Cover, "cover"), logo = At(_art?.Logo, "logo") });
    }

    /// <summary>The page can only ask for the pictures of the game that runs, never for a file by its path.</summary>
    private Stream? Picture(string path)
    {
        if (path == $"song/{_songArt}/cover") return _music.Cover is { } cover ? new MemoryStream(cover) : null;
        var file = path.StartsWith("game/", StringComparison.Ordinal) ? Path.GetFileName(path) switch { "hero" => _art?.Hero, "cover" => _art?.Cover, "logo" => _art?.Logo, _ => null } : null;
        try { return file is null ? null : new MemoryStream(File.ReadAllBytes(file)); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { Log.Once("picture", e); return null; }
    }

    private void SendWindow() => Post(new
    {
        type = "window", fullscreen = _settings.Fullscreen, displays = MachineReader.Displays(), display = MachineReader.StableId(Screen.FromControl(this).DeviceName),
        autostart = Autostart.Enabled, installed = Autostart.Installed, elevated = MachineReader.IsElevated, sensorDriver = MachineReader.SensorDriverInstalled(),
        interval = _settings.IntervalMs, closeToTray = _settings.CloseToTray, askForElevation = _settings.AskForElevation, version = Version_,
        checkForUpdates = _settings.CheckForUpdates, newer = _newer?.ToString(), brightness = _dimmer.Wanted, lightAuto = _settings.LightLearns, restartTouch = _settings.RestartTouch, touch = MachineReader.IsElevated && TouchScreen.Find().Count > 0, gamePictures = _settings.GamePictures, players = Players.Names.Select(name => new { name, on = Players.Wanted(name) }),
    });

    private async void Handle_(string json)
    {
        var message = JsonNode.Parse(json);
        var value = message?["value"];
        switch ((string?)message?["cmd"])
        {
            case "hello":
                var early = _early.ToList();
                _early.Clear();
                var reload = _pageReady;
                _pageReady = true;
                _sound.Watched = false;
                if (!reload) { _sound.Start(); _music.Start(); }
                _web.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(new { type = "settings", ui = _settings.Ui }, Json));
                foreach (var text in early) _web.CoreWebView2.PostWebMessageAsJson(text);
                if (reload && _sampling) Post(new { type = "ready", machine = _sampler.Machine, history = _sampler.ReadHistory() });
                SendArt();
                SendWindow();
                SendLight();
                FindLight();
                break;
            case "ui" when value is JsonObject ui: _settings.Ui = (JsonObject)ui.DeepClone(); BackColor = Background(); _settings.Save(); break;
            case "minimize": WindowState = FormWindowState.Minimized; break;
            case "close": Close(); break;
            case "fullscreen": Remember(); _settings.Fullscreen = !_settings.Fullscreen; Place(); Remember(); SendWindow(); break;
            case "display" when (string?)value is { } id: _settings.DisplayId = id; _settings.Bounds = null; Place(); _settings.Save(); SendWindow(); FindLight(); break;
            case "lightAuto": _settings.LightLearns = (bool?)value ?? true; _settings.Save(); SendWindow(); break;
            case "restartTouch": _settings.RestartTouch = (bool?)value ?? false; _settings.Save(); SendWindow(); break;
            case "touchNow":
                var touched = await Task.Run(TouchScreen.RestartAll);
                Post(new { type = "toast", text = touched > 0 ? "The touch screen was restarted" : !MachineReader.IsElevated ? "Restarting the touch screen needs administrator access" : "The touch screen could not be restarted" });
                break;
            case "vu" when value is not null: _sound.Bands = (string?)value == "bands"; _sound.Watched = (string?)value != ""; break;   // bands, level or nothing
            case "volume" when value is not null && double.TryParse(value.ToString(), System.Globalization.CultureInfo.InvariantCulture, out var turned): _sound.Volume = (int)Math.Round(turned); break;
            case "seek" when value is not null && double.TryParse(value.ToString(), System.Globalization.CultureInfo.InvariantCulture, out var place): _ = _music!.SeekAsync((long)place); break;
            case "player" when (string?)value is { } button: _ = _music!.PressAsync(button); break;
            case "lyrics" when value is not null: _wantLyrics = (bool)value; FindLyrics(); break;
            case "lightForget": _dimmer.Forget(); break;
            case "touched": TouchScreen.Touched(); break;
            case "playerOff" or "playerOn" when (string?)value is { } known && Players.Names.Contains(known):
                _settings.PlayersOff.Remove(known);
                if ((string?)message["cmd"] == "playerOff") _settings.PlayersOff.Add(known);
                Players.Off = _settings.PlayersOff;
                _settings.Save();
                SendWindow();
                break;
            case "gamePictures": _settings.GamePictures = (bool?)value ?? true; _settings.Save(); _artKey = null; SendWindow(); break;
            case "readBrightness": FindLight(); break;
            case "brightness" when value is not null: _dimmer.Hand((int)value); break;
            case "interval" when value is not null: _sampler.IntervalMs = _settings.IntervalMs = Math.Clamp((int)value, 500, 10000); _settings.Save(); break;
            case "sensors" when value is not null: _sampler.WantSensors = (bool)value; break;
            case "closeToTray" when value is not null: _settings.CloseToTray = (bool)value; _settings.Save(); break;
            case "askForElevation" when value is not null: _settings.AskForElevation = (bool)value; _settings.Save(); break;
            case "checkForUpdates" when value is not null: _settings.CheckForUpdates = (bool)value; _settings.Save(); CheckForUpdates(); SendWindow(); break;
            case "autostart" when value is not null:
                var on = (bool)value;
                var done = await Task.Run(() => Autostart.Set(on));
                if (!done) Post(new { type = "toast", text = "Windows did not allow the change, so nothing was saved." });
                SendWindow();
                break;
            case "elevate":
                if (Program.Elevate()) { _exiting = true; Close(); } else Post(new { type = "toast", text = "Administrator access was declined. SystemLens keeps running with the sensors it has." });
                break;
            case "link" when (string?)value is { } link: OpenLink(link); break;
        }
    }

    private void OpenLink(string id)
    {
        var url = id switch { "pawnio" => "https://pawnio.eu/", "github" => Updates.Repository, "update" when _newer is not null => $"{Updates.Repository}/releases/tag/v{_newer}", "webview" => "https://developer.microsoft.com/microsoft-edge/webview2/", _ => null };
        if (url is not null) Links.Open(url);
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing) { _tray.Dispose(); _displayTimer.Dispose(); }
        base.Dispose(disposing);
    }
}
