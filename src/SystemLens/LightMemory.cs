namespace SystemLens;

/// <summary>A brightness that is right from this minute of the day on. The ones nobody chose yet are guesses.</summary>
public sealed record LightPoint(int Minute, int Value, bool Learned = true);

/// <summary>
/// What somebody likes the brightness of one monitor to be over the day, at the desk and in games. Every value chosen by hand
/// is kept with its time. It holds until an hour before the next one and then moves there slowly.
/// </summary>
public sealed class LightMemory
{
    private const int Day = 1440, Ramp = 60, Morning = 7 * 60, Evening = 22 * 60;

    public List<LightPoint> Desk { get; set; } = [];
    public List<LightPoint> Game { get; set; } = [];

    /// <summary>Starts from the brightness the monitor has: a quarter of it at night and as dark as it gets in games, until told better.</summary>
    public static LightMemory From(int usual) => new()
    {
        Desk = [new(Morning, usual, false), new(Evening, Share(usual, .25), false)],
        Game = [new(Morning, 0, false), new(Evening, 0, false)],
    };

    private static int Share(int value, double part) => (int)Math.Round(value * part, MidpointRounding.AwayFromZero);
    private static int Ahead(int from, int to) => ((to - from) % Day + Day) % Day;

    public int At(bool playing, int minute)
    {
        var points = playing ? Game : Desk;
        var now = points.MinBy(p => Ahead(p.Minute, minute))!;
        if (points.Count == 1) return now.Value;
        var next = points.Where(p => p != now).MinBy(p => Ahead(minute, p.Minute))!;
        var ramp = Math.Min(Ramp, Ahead(now.Minute, next.Minute));
        var left = Ahead(minute, next.Minute);
        return left >= ramp ? now.Value : now.Value + Share(next.Value - now.Value, (ramp - left) / (double)ramp);
    }

    private (List<LightPoint> Desk, List<LightPoint> Game, bool Playing, DateTime Time)? _before;

    /// <summary>Learns, unless the last value was only tried out: one that is changed again within ten minutes leaves no trace.</summary>
    public void Learn(bool playing, DateTime time, int value)
    {
        if (_before is { } last && last.Playing == playing && (time - last.Time).Duration() < TimeSpan.FromMinutes(10)) (Desk, Game) = ([.. last.Desk], [.. last.Game]);
        else _before = ([.. Desk], [.. Game], playing, time);
        _before = _before.Value with { Time = time };
        Learn(playing, (int)time.TimeOfDay.TotalMinutes, value);
    }

    public void Learn(bool playing, int minute, int value)
    {
        value = Math.Clamp(value, 0, 100);
        var points = playing ? Game : Desk;
        var now = points.MinBy(p => Ahead(p.Minute, minute))!;
        if (!now.Learned)   // a guess gives way for its whole part of the day
        {
            points[points.IndexOf(now)] = now with { Value = value, Learned = true };
        }
        points.RemoveAll(p => Ahead(p.Minute, minute) <= Ramp);
        // What comes within the hour would move the light away again at once: it has to wait, unless something follows it closely.
        foreach (var soon in points.Where(p => Ahead(minute, p.Minute) <= Ramp).ToList())
        {
            points.Remove(soon);
            var later = (minute + 2 * Ramp) % Day;
            if (points.All(p => Ahead(minute, p.Minute) > 3 * Ramp)) points.Add(soon with { Minute = later });
        }
        points.Add(new(minute, value));
    }

    /// <summary>Whether a settings file somebody edited still makes sense.</summary>
    public bool Valid => Desk is { Count: > 0 } && Game is { Count: > 0 } && Desk.Concat(Game).All(p => p is { Minute: >= 0 and < Day, Value: >= 0 and <= 100 });
}
