using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;

namespace SystemLens;

internal sealed class Settings
{
    /// <summary>Choices that only the interface cares about: palette, hidden sections, units.</summary>
    public JsonObject Ui { get; set; } = [];
    public int IntervalMs { get; set; } = 1000;
    public bool CloseToTray { get; set; }
    public bool AskForElevation { get; set; }
    public bool CheckForUpdates { get; set; } = true;
    /// <summary>Whether the brightness follows what was chosen before at this time of the day; what was learned, by monitor.</summary>
    public bool LightLearns { get; set; } = true;
    public Dictionary<string, LightMemory> Lights { get; set; } = [];
    /// <summary>Whether the touch screen is restarted when the screens are on again, for those that do not answer any more.</summary>
    public bool RestartTouch { get; set; }
    /// <summary>Whether pictures of games that are not on the disk may be looked up in the public Steam store.</summary>
    public bool GamePictures { get; set; } = true;
    /// <summary>The names of the music players that are not wanted.</summary>
    public List<string> PlayersOff { get; set; } = [];
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public bool? YouTube { get; set; }   // the only such switch of 0.3.0
    public bool Fullscreen { get; set; } = true;
    public string? DisplayId { get; set; }
    public int[]? Bounds { get; set; }
    public bool Maximized { get; set; }

    private static string File => Path.Combine(Log.Folder, "settings.json");
    private static readonly JsonSerializerOptions Options = new() { WriteIndented = true };

    public static Settings Load()
    {
        try { if (System.IO.File.Exists(File)) return Renew(JsonSerializer.Deserialize<Settings>(System.IO.File.ReadAllText(File)) ?? new()); }
        catch (Exception e) when (e is IOException or JsonException or UnauthorizedAccessException) { Log.Once("settings", e); }
        return new();
    }

    internal static Settings Renew(Settings old)
    {
        old.PlayersOff ??= [];
        if (old.YouTube == false && !old.PlayersOff.Contains(Players.YouTube)) old.PlayersOff.Add(Players.YouTube);
        old.YouTube = null;
        return old;
    }

    public void Save()
    {
        try
        {
            Directory.CreateDirectory(Log.Folder);
            System.IO.File.WriteAllText(File + ".new", JsonSerializer.Serialize(this, Options));
            System.IO.File.Move(File + ".new", File, true); // a power cut cannot leave half a file behind
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { Log.Once("settings", e); }
    }
}
