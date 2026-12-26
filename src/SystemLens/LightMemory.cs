namespace SystemLens;

/// <summary>The brightness somebody had chosen in one hour of one day.</summary>
public sealed record LightDay(DateOnly Day, int Value);

/// <summary>
/// What somebody likes the brightness of one monitor to be in each hour, at the desk and in games. An hour is learned when about the same
/// was chosen there on two days. Before that there is no value for it, not even a guess, and the monitor is left as it is.
/// </summary>
public sealed class LightMemory
{
    private const int Same = 10;

    /// <summary>For each hour what was chosen on the last two days it was used.</summary>
    public Dictionary<int, List<LightDay>> DeskHours { get; set; } = [];
    public Dictionary<int, List<LightDay>> GameHours { get; set; } = [];

    /// <summary>The brightness that was set by hand, which holds outside the learned hours. None as long as nobody set it.</summary>
    public int? Chosen { get; set; }
    /// <summary>Where a learned hour has moved the monitor to, or none while it is as it was set by hand.</summary>
    public int? Moved { get; set; }

    /// <summary>The learned brightness of an hour, or none.</summary>
    public int? At(bool playing, int hour) =>
        (playing ? GameHours : DeskHours).GetValueOrDefault(hour) is [var before, var last] && Math.Abs(before.Value - last.Value) <= Same ? last.Value : null;

    /// <summary>Notes what was chosen in this hour. The last value of a day counts, and one that is far from the day before makes the hour unknown again.</summary>
    public void Note(bool playing, DateTime time, int value)
    {
        var hours = playing ? GameHours : DeskHours;
        var day = DateOnly.FromDateTime(time);
        var days = hours.TryGetValue(time.Hour, out var known) ? known : hours[time.Hour] = [];
        days.RemoveAll(d => d.Day == day);
        days.Add(new(day, Math.Clamp(value, 0, 100)));
        if (days.Count > 2) days.RemoveRange(0, days.Count - 2);
    }

    /// <summary>Whether a settings file somebody edited still makes sense.</summary>
    [System.Text.Json.Serialization.JsonIgnore]
    public bool Valid => DeskHours is not null && GameHours is not null && Chosen is null or >= 0 and <= 100 && Moved is null or >= 0 and <= 100
        && DeskHours.Concat(GameHours).All(h => h is { Key: >= 0 and < 24, Value: not null } && h.Value.All(d => d is { Value: >= 0 and <= 100 }));
}
