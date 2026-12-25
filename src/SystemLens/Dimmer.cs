namespace SystemLens;

/// <summary>
/// Keeps the monitor this window is on as bright as <see cref="LightMemory"/> says, and moves between two values slowly.
/// A monitor that takes no orders is left alone, and the page gets darker instead. Everything here runs on the window thread,
/// apart from the talk with the monitor.
/// </summary>
internal sealed class Dimmer(Settings settings, Action<bool> changed)
{
    private IntPtr _monitor;
    private string? _id;
    private LightMemory? _memory;
    private int? _goal, _hand;
    private DateTime _handAt, _retryAt;
    private bool _hardware, _playing, _busy, _fade, _closed;
    private int _turn;

    /// <summary>What the monitor said last, or how dark the page is when the monitor does not take part.</summary>
    public int? Light { get; private set; }
    public int? Wanted => _hand ?? _goal ?? Light;

    /// <summary>What is left of the light of the page, in percent. The lowest a monitor goes is often too bright for a dark room, so the end of its range darkens the page as well.</summary>
    public int? PageLight => _memory is null || Light is not { } light ? null : !_hardware ? Math.Max(light, 15) : light < 10 ? 50 + light * 5 : null;

    private static int Minute => (int)DateTime.Now.TimeOfDay.TotalMinutes;

    /// <summary>To be called when the window may be on another monitor, or when that one may have changed by itself.</summary>
    public async void Attach(IntPtr monitor, string id, bool again)
    {
        var turn = ++_turn;
        if (_id is not null && _id != id) Release();
        _monitor = monitor;
        var known = _id == id && _memory is not null;
        if (!known) (_id, _memory, _goal) = (id, null, null);
        var value = await Task.Run(() => Brightness.Read(monitor));
        while (_busy && turn == _turn && !_closed) await Task.Delay(50);
        if (turn != _turn || _closed) return;
        if (again) _goal = null;
        if (known && _hardware && value is null) return;   // it may just be asleep
        if (known && !_hardware && value is not null) known = false;
        if (!known)
        {
            _hardware = value is not null;
            var key = _hardware ? id : id + " (page)";
            if (!settings.Lights.TryGetValue(key, out _memory) || !_memory.Valid) settings.Lights[key] = _memory = LightMemory.From(value ?? 100);
        }
        _memory!.Game = [.. _memory.Game.Select(p => p.Learned ? p : p with { Value = 0 })];   // the first version guessed higher
        if (value is not null) Light = value; else Light ??= 100;
        changed(!known);
    }

    /// <summary>Once per reading: follows the clock and the game.</summary>
    public void Update(bool playing)
    {
        if (_hand is not null && (DateTime.Now - _handAt).TotalSeconds > 1.5) Keep();
        _playing = playing;
        if (_memory is null || !settings.LightLearns || _hand is not null || DateTime.Now < _retryAt) return;
        var value = _memory.At(playing, Minute);
        if (value != _goal) Go(value, true);
    }

    /// <summary>The slider: takes effect at once, and is remembered when it comes to rest.</summary>
    public void Hand(int value)
    {
        if (_memory is null) return;
        (_hand, _handAt) = (Math.Clamp(value, 0, 100), DateTime.Now);
        Go(_hand.Value, false);
    }

    /// <summary>Starts over from the brightness of this moment.</summary>
    public void Forget()
    {
        if (_memory is null || _id is null || (_playing ? _memory.At(false, Minute) : Wanted) is not { } now) return;
        _hand = null;
        settings.Lights[_hardware ? _id : _id + " (page)"] = _memory = LightMemory.From(now);
        settings.Save();
    }

    /// <summary>Before the window goes away: a monitor dimmed for a game gets back what it has at the desk.</summary>
    public void Close()
    {
        if (_hand is not null) Keep();
        _closed = true;
        Release();
    }

    private void Keep()
    {
        if (settings.LightLearns && _hand is { } value) { _memory?.Learn(_playing, DateTime.Now, value); settings.Save(); }
        _hand = null;
    }

    private void Release()
    {
        if (_hardware && _playing && settings.LightLearns && _memory is not null) Brightness.Set(_monitor, _memory.At(false, Minute));
    }

    private async void Go(int goal, bool fade)
    {
        (_goal, _fade) = (goal, fade);
        if (!_hardware) { Light = goal; changed(false); return; }
        if (_busy) return;
        _busy = true;
        var done = true;
        int? end = null;
        while (done && !_closed && _goal is { } to && Light != to)
        {
            var from = Light ?? to;
            var length = Math.Min(4000, Math.Abs(to - from) * 160.0);
            var start = Environment.TickCount64;
            while (done && !_closed && _goal == to && Light != to)
            {
                var part = _fade && length > 320 ? Math.Min(1, (Environment.TickCount64 - start + 100) / length) : 1;
                var value = from + (int)Math.Round((to - from) * part * part * (3 - 2 * part));
                if (value == Light) { await Task.Delay(40); continue; }
                var monitor = _monitor;
                done = await Task.Run(() => Brightness.Set(monitor, value));
                if (done) { Light = value; if (!_closed) changed(false); }
            }
        }
        // The sign in the top bar shows what the monitor says, not what it was told.
        if (!_closed)
        {
            var monitor = _monitor;
            end = _goal;
            var real = await Task.Run(() => Brightness.Read(monitor));
            for (var i = 0; i < 4 && real is not null && real != Light && _goal == end && !_closed; i++)   // some answer with the old value for a moment
            {
                await Task.Delay(150);
                real = await Task.Run(() => Brightness.Read(monitor));
            }
            if (real is not null) Light = real;
            if (!done) (_goal, _retryAt) = (null, DateTime.Now.AddSeconds(20));
        }
        _busy = false;
        if (_closed) return;
        changed(false);
        if (done && _goal is { } newer && newer != end) Go(newer, _fade);   // it came while the monitor was being asked
    }
}
