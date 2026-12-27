namespace SystemLens;

/// <summary>The brightness somebody had chosen in one hour of one day.</summary>
public sealed record LightDay(DateOnly Day, int Value);

/// <summary>
/// What somebody likes the brightness of one monitor to be: in each hour at the desk, and in games. An hour is learned when about the same
/// was chosen there on two days. Before that there is no value for it, not even a guess, and the monitor is left as it is. In games the
/// monitor beside the game goes dark, until another value is set in one.
/// </summary>
public sealed class LightMemory
{
    private const int Same = 10;

    /// <summary>For each hour what was chosen on the last two days it was used.</summary>
    public Dictionary<int, List<LightDay>> DeskHours { get; set; } = [];
    /// <summary>The brightness in games, at any hour: as low as it goes, or what was last set by hand in one.</summary>
    public int InGames { get; set; }   // "Game" was something else in old settings

    /// <summary>The brightness that was set by hand at the desk, which holds outside the learned hours. None as long as nobody set it.</summary>
    public int? Chosen { get; set; }
    /// <summary>Where a learned hour or a game has moved the monitor to, or none while it is as it was set by hand.</summary>
    public int? Moved { get; set; }

    /// <summary>The learned brightness of an hour at the desk, or none.</summary>
    public int? At(int hour) =>
        DeskHours.GetValueOrDefault(hour) is [var before, var last] && Math.Abs(before.Value - last.Value) <= Same ? last.Value : null;

    /// <summary>Notes what was chosen in this hour. The last value of a day counts, and one that is far from the day before makes the hour unknown again.</summary>
    public void Note(DateTime time, int value)
    {
        var day = DateOnly.FromDateTime(time);
        var days = DeskHours.TryGetValue(time.Hour, out var known) ? known : DeskHours[time.Hour] = [];
        days.RemoveAll(d => d.Day == day);
        days.Add(new(day, Math.Clamp(value, 0, 100)));
        if (days.Count > 2) days.RemoveRange(0, days.Count - 2);
    }

    /// <summary>Whether a settings file somebody edited still makes sense.</summary>
    [System.Text.Json.Serialization.JsonIgnore]
    public bool Valid => DeskHours is not null && InGames is >= 0 and <= 100 && Chosen is null or >= 0 and <= 100 && Moved is null or >= 0 and <= 100
        && DeskHours.All(h => h is { Key: >= 0 and < 24, Value: not null } && h.Value.All(d => d is { Value: >= 0 and <= 100 }));
}
