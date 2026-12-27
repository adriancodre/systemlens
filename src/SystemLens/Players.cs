using System.Runtime.InteropServices;
using System.Text.RegularExpressions;

namespace SystemLens;

/// <param name="Program">How the name of its process begins.</param>
/// <param name="Id">What the name Windows has for it in the volume panel contains.</param>
internal sealed record Player(string Program, string Id, string Name);

/// <summary>The programs whose music is shown.</summary>
internal static class Players
{
    public const string YouTube = "YouTube";

    public static readonly Player[] Music =
    [
        new("spotify", "Spotify", "Spotify"), new("tidal", "TIDAL", "TIDAL"), new("applemusic", "AppleMusic", "Apple Music"), new("deezer", "Deezer", "Deezer"),
        new("amazon music", "AmazonMusic", "Amazon Music"), new("amazon music", "Amazon Music", "Amazon Music"), new("foobar2000", "foobar2000", "foobar2000"),
        new("musicbee", "MusicBee", "MusicBee"), new("aimp", "AIMP", "AIMP"),
    ];

    /// <summary>Browsers play anything, so they count only while it is YouTube.</summary>
    public static readonly Player[] Browsers =
    [
        new("chrome", "Chrome", YouTube), new("msedge", "MSEdge", YouTube), new("firefox", "Firefox", YouTube), new("firefox", "308046B0AF4A39CB", YouTube),
        new("brave", "Brave", YouTube), new("opera", "Opera", YouTube), new("vivaldi", "Vivaldi", YouTube),
    ];

    /// <summary>Everything there is a switch for in the settings.</summary>
    public static readonly string[] Names = [.. Music.Take(2).Select(p => p.Name), YouTube, .. Music.Skip(2).Select(p => p.Name).Distinct()];

    /// <summary>The players that were switched off: they are neither shown nor listened to.</summary>
    public static IReadOnlyCollection<string> Off { get => _off; set => _off = [.. value]; }
    private static volatile string[] _off = [];
    public static bool Wanted(string name) => !_off.Contains(name);

    public static Player? OfId(Player[] some, string id) => some.FirstOrDefault(p => id.Contains(p.Id, StringComparison.OrdinalIgnoreCase));
    public static Player? MusicOf(string program) => Music.FirstOrDefault(p => program.StartsWith(p.Program, StringComparison.OrdinalIgnoreCase));
    /// <summary>Only the browser itself: msedgewebview2, for example, belongs to other programs.</summary>
    public static Player? BrowserOf(string program) => Browsers.FirstOrDefault(p => program.Equals(p.Program, StringComparison.OrdinalIgnoreCase));
}

/// <summary>
/// Tells YouTube from everything else a browser plays. Windows is told the title and the channel but not the site, while the window of the
/// browser has both the title and the site in its caption. The captions are only compared, never kept or sent.
/// </summary>
internal sealed partial class YouTubeWatch(Func<List<string>> captions)
{
    private readonly Dictionary<string, (string Key, bool Is)> _known = [];

    /// <param name="browser">The name Windows has for the browser.</param>
    public bool Is(string browser, string title, string artist)
    {
        title = Plain(title);
        if (title.Length == 0) return false;
        var key = $"{title}\n{artist}";
        var before = _known.TryGetValue(browser, out var last) && last.Is;
        if (before && last.Key == key) return true;   // the tab may be behind another one by now
        var open = captions().Select(c => Count().Replace(Plain(c), "")).Where(c => c.StartsWith(title, StringComparison.OrdinalIgnoreCase)).Select(c => c[title.Length..]).ToList();
        // the next video of a list that plays behind another tab has no caption: it is believed after YouTube, unless it names a site instead of a channel
        var yes = open.Exists(rest => Site().IsMatch(rest)) || open.Count == 0 && before && artist.Length > 0 && !Address().IsMatch(artist);
        _known[browser] = (key, yes);
        return yes;
    }

    /// <summary>The browser plays nothing any more, so what comes next has to show again what it is.</summary>
    public void Forget(Func<string, bool> gone) { foreach (var browser in _known.Keys.Where(gone).ToList()) _known.Remove(browser); }

    private static string Plain(string text) => Spaces().Replace(text, " ").Trim();

    [GeneratedRegex(@"\s+")] private static partial Regex Spaces();
    [GeneratedRegex(@"^\(\d+\+?\) ")] private static partial Regex Count();   // unread notifications
    [GeneratedRegex(@"^ [-–—|] YouTube\b")] private static partial Regex Site();
    [GeneratedRegex(@"^\S+\.[a-z]{2,}(:\d+)?$", RegexOptions.IgnoreCase)] private static partial Regex Address();

    /// <summary>The captions of the open browser windows.</summary>
    public static unsafe List<string> OpenWindows()
    {
        var found = new List<string>();
        var name = stackalloc char[64];
        var text = stackalloc char[512];
        for (var w = FindWindowExW(0, 0, null, null); w != 0 && found.Count < 200; w = FindWindowExW(0, w, null, null))
        {
            if (!IsWindowVisible(w)) continue;
            var kind = new ReadOnlySpan<char>(name, GetClassNameW(w, name, 64));
            if (!kind.StartsWith("Chrome_WidgetWin_") && !kind.SequenceEqual("MozillaWindowClass")) continue;
            var length = GetWindowTextW(w, text, 512);
            if (length > 0) found.Add(new string(text, 0, length));
        }
        return found;
    }

    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern nint FindWindowExW(nint parent, nint after, string? kind, string? caption);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(nint window);
    [DllImport("user32.dll")] private static extern unsafe int GetClassNameW(nint window, char* name, int size);
    [DllImport("user32.dll")] private static extern unsafe int GetWindowTextW(nint window, char* text, int size);
}
