namespace SystemLens;

/// <summary>
/// Leaves the monitor this window is on as bright as it was set, apart from games and the hours <see cref="LightMemory"/> has learned:
/// there it goes to the value of the games at once, or slowly to the learned one, and afterwards back. A monitor that takes no orders is left alone, and the page gets darker instead. Everything here runs on the window thread,
/// apart from the talk with the monitor.
/// </summary>
internal sealed class Dimmer(Settings settings, Action<bool> changed, TimeProvider? clock = null)
{
    private static readonly TimeSpan Tried = TimeSpan.FromMinutes(10), Held = TimeSpan.FromHours(1), Ramp = TimeSpan.FromMinutes(30);

    private IntPtr _monitor;
    private string? _id;
    private LightMemory? _memory;
    private int? _goal, _hand;
    private DateTime _handAt, _retryAt;
    private (int From, int To, DateTime Since, bool Slow)? _move;
    private DateTime? _noted;
    private bool _hardware, _playing, _handPlaying, _fresh, _settled, _busy, _fade, _closed;
    private int _turn;

    /// <summary>What the monitor said last, or how dark the page is when the monitor does not take part.</summary>
    public int? Light { get; private set; }
    public int? Wanted => _hand ?? _goal ?? Light;

    /// <summary>What is left of the light of the page, in percent. The lowest a monitor goes is often too bright for a dark room, so the end of its range darkens the page as well.</summary>
    public int? PageLight => _memory is null || Light is not { } light ? null : !_hardware ? Math.Max(light, 15) : light < 10 ? 50 + light * 5 : null;

    /// <summary>Whether the brightness is that of the games, so that a change of it is meant for them.</summary>
    private bool InGame => _playing && settings.LightLearns;

    private DateTime Now => (clock ?? TimeProvider.System).GetLocalNow().DateTime;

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
        if (again || !known) (_goal, _move, _settled) = (null, null, false);
        if (known && _hardware && value is null) return;   // it may just be asleep
        if (known && !_hardware && value is not null) known = false;
        if (!known)
        {
            _hardware = value is not null;
            var key = _hardware ? id : id + " (page)";
            if (!settings.Lights.TryGetValue(key, out _memory) || !_memory.Valid) settings.Lights[key] = _memory = new();
        }
        if (value is not null)
        {
            Light = value;
            if (_hand is null && !_busy)   // somebody may have used the buttons of the monitor meanwhile: what it has now is what was set
            {
                if (InGame && Far(_memory!.Moved, value)) (_memory.InGames, _memory.Moved) = (value.Value, value);
                if (Far(_memory!.Moved, value)) _memory.Moved = null;
                if (_memory.Moved is null && Far(_memory.Chosen, value)) _memory.Chosen = null;
                if (Far(_goal, value)) (_goal, _move, _fresh, _handAt, _handPlaying) = (null, null, false, Now, _playing);
            }
        }
        else Light ??= _memory!.Moved ?? _memory.Chosen ?? 100;
        changed(!known);
    }

    private static bool Far(int? told, int? real) => told is { } a && real is { } b && Math.Abs(a - b) > 2;   // some monitors round

    /// <summary>Once per reading: follows the clock and the game, but only in hours that are learned.</summary>
    public void Update(bool playing)
    {
        var now = Now;
        if (_hand is not null && (now - _handAt).TotalSeconds > 1.5) Keep();
        var same = _settled && playing == _playing;   // a game that starts or ends is followed at once, the clock slowly
        _playing = playing;
        if (_memory is null || Light is not { } light || !settings.LightLearns || _hand is not null || now < _retryAt) return;
        _settled = true;
        Learn(now);
        if ((playing ? _memory.InGames : _memory.At(now.Hour)) is { } known)
        {
            if (!playing && !_handPlaying && now - _handAt < Held) return;   // what was just set stays for a while
            _memory.Chosen ??= light;
            Move(known, same, now);
            if (_memory.Moved != _goal) { _memory.Moved = _goal; if (_goal == known) settings.Save(); }
        }
        else if (_memory is { Moved: not null, Chosen: { } chosen })
        {
            Move(chosen, same, now);
            if (_goal != chosen) _memory.Moved = _goal; else { _memory.Moved = null; settings.Save(); }
        }
    }

    /// <summary>
    /// What was set by hand at the desk and still holds is noted for each hour. A value that was only tried out, and changed again within ten
    /// minutes, leaves no trace; and an hour that is learned already is only changed by the hand.
    /// </summary>
    private void Learn(DateTime now)
    {
        if (_playing) _fresh = false;
        if (_playing || _memory is not { Moved: null, Chosen: { } chosen } memory || now - _handAt < Tried) return;
        var hour = now.Date.AddHours(now.Hour);
        if (_noted == hour && !_fresh || !_fresh && memory.At(now.Hour) is not null) return;
        memory.Note(now, chosen);
        (_noted, _fresh) = (hour, false);
        settings.Save();
    }

    private void Move(int to, bool slow, DateTime now)
    {
        if (_move is not { } move || move.To != to || move.Slow && !slow) _move = move = (Light ?? to, to, now, slow);
        var part = move.Slow ? Math.Clamp((now - move.Since) / Ramp, 0, 1) : 1;
        var value = move.From + (int)Math.Round((to - move.From) * part);
        if (value != _goal) Go(value, true);
    }

    /// <summary>The slider: takes effect at once, and is remembered when it comes to rest.</summary>
    public void Hand(int value)
    {
        if (_memory is null) return;
        if (InGame) _memory.Chosen ??= Light;   // the desk gets it back
        (_hand, _handAt, _handPlaying, _move) = (Math.Clamp(value, 0, 100), Now, InGame, null);
        Go(_hand.Value, false);
    }

    /// <summary>Forgets every hour and stays at the brightness of this moment.</summary>
    public void Forget()
    {
        if (_memory is null || _id is null || Wanted is not { } now) return;
        settings.Lights[_hardware ? _id : _id + " (page)"] = _memory = InGame ? new() { Chosen = _memory.Chosen, Moved = Light } : new() { Chosen = now };
        (_hand, _move, _noted, _fresh, _settled, _handAt) = (null, null, null, false, false, Now);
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
        if (_memory is not null && _hand is { } hand)
        {
            if (_handPlaying) (_memory.InGames, _memory.Moved) = (hand, hand);
            else (_memory.Chosen, _memory.Moved, _fresh) = (hand, null, true);
        }
        _hand = null;
        settings.Save();
    }

    private void Release()
    {
        if (!_hardware || !_playing || !settings.LightLearns || _memory is not { Moved: not null }) return;
        var learned = _memory.At(Now.Hour);
        if ((learned ?? _memory.Chosen) is not { } desk) return;
        Brightness.Set(_monitor, desk);
        _memory.Moved = learned;
        settings.Save();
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
            if (!done) (_goal, _retryAt) = (null, Now.AddSeconds(20));
        }
        _busy = false;
        if (_closed) return;
        changed(false);
        if (done && _goal is { } newer && newer != end) Go(newer, _fade);   // it came while the monitor was being asked
    }
}
