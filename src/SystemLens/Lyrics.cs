using System.Globalization;
using System.Net;
using System.Net.Http;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace SystemLens;

internal sealed record LyricLine(long At, string Text);
/// <param name="State">found, instrumental, none or failed.</param>
internal sealed record LyricSheet(string State, bool Timed, IReadOnlyList<LyricLine> Lines);

/// <summary>Lyrics from the public LRCLIB library, asked by title and artist, and only while they are switched on. They are kept in memory, never on the disk.</summary>
internal static partial class Lyrics
{
    private const string Library = "https://lrclib.net/api/";
    private static readonly Dictionary<string, LyricSheet> Known = [];

    /// <summary>The song a video is of, or nothing when it does not look like one: then nobody is asked about it.</summary>
    internal static Song? OfVideo(Song video)
    {
        if (video.Duration is < 60_000 or > 900_000) return null;
        var title = Video().Replace(video.Title, "").Trim();
        if (video.Artist.EndsWith(" - Topic", StringComparison.Ordinal)) return video with { Title = title, Artist = video.Artist[..^8] };   // YouTube's own pages of songs
        if (title.Split([" - ", " – ", " — "], 2, StringSplitOptions.TrimEntries) is [{ Length: > 0 } artist, { Length: > 0 } name]) return video with { Title = name, Artist = artist };
        return video.Artist.EndsWith("VEVO", StringComparison.Ordinal) ? video with { Title = title, Artist = Words().Replace(video.Artist[..^4], " ") } : null;
    }

    public static async Task<LyricSheet> FindAsync(Song song, CancellationToken stop)
    {
        lock (Known) if (Known.TryGetValue(song.Key, out var known)) return known;
        try
        {
            using var client = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false }) { Timeout = TimeSpan.FromSeconds(15), MaxResponseContentBufferSize = 4_000_000 };
            client.DefaultRequestHeaders.UserAgent.ParseAdd("lyrics-display/1.0");
            var sheet = await AskAsync(client, song, stop);
            lock (Known) { if (Known.Count > 50) Known.Clear(); Known[song.Key] = sheet; }
            return sheet;
        }
        catch (Exception e) when (e is HttpRequestException or JsonException or OperationCanceledException or InvalidOperationException) { if (!stop.IsCancellationRequested) Log.Once("lyrics", e); return new("failed", false, []); }
    }

    private static async Task<LyricSheet> AskAsync(HttpClient client, Song song, CancellationToken stop)
    {
        var seconds = song.Duration / 1000.0;
        if (song is { Duration: > 0, Album.Length: > 0 })
        {
            using var exact = await client.GetAsync($"{Library}get?track_name={Uri.EscapeDataString(song.Title)}&artist_name={Uri.EscapeDataString(song.Artist)}&album_name={Uri.EscapeDataString(song.Album)}&duration={Math.Round(seconds)}", stop);
            if (exact.IsSuccessStatusCode)
            {
                using var one = JsonDocument.Parse(await exact.Content.ReadAsStringAsync(stop));
                if (Read(one.RootElement) is { State: not "none" } sheet) return sheet;
            }
            else if (exact.StatusCode != HttpStatusCode.NotFound) exact.EnsureSuccessStatusCode();
        }
        var title = Extra().Replace(song.Title, "").Trim();
        var artist = song.Artist.Split([", ", " & ", "; ", " feat. "], StringSplitOptions.None)[0];
        using var many = JsonDocument.Parse(await client.GetStringAsync($"{Library}search?track_name={Uri.EscapeDataString(title.Length > 0 ? title : song.Title)}&artist_name={Uri.EscapeDataString(artist)}", stop));
        var found = many.RootElement.EnumerateArray().Select(e => (Sheet: Read(e), Off: seconds > 0 ? Math.Abs(e.GetProperty("duration").GetDouble() - seconds) : 0)).Where(q => q.Sheet.State != "none").ToList();
        // the times only fit a recording of the same length
        return found.Where(q => q.Off <= 3 && q.Sheet.Timed).OrderBy(q => q.Off).Select(q => q.Sheet).FirstOrDefault()
            ?? found.OrderBy(q => q.Off).Select(q => q.Off <= 3 ? q.Sheet : q.Sheet with { Timed = false }).FirstOrDefault()
            ?? new("none", false, []);
    }

    private static LyricSheet Read(JsonElement e)
    {
        string? Text(string name) => e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;
        if (e.TryGetProperty("instrumental", out var only) && only.ValueKind == JsonValueKind.True) return new("instrumental", false, []);
        if (Text("syncedLyrics") is { } timed && Parse(timed) is { Count: > 0 } lines) return new("found", true, lines);
        if (Text("plainLyrics") is { Length: > 0 } plain) return new("found", false, [.. plain.Split('\n').Select(l => new LyricLine(0, l.Trim()))]);
        return new("none", false, []);
    }

    /// <summary>Lines such as "[01:02.50] words"; a repeated line can carry several times.</summary>
    internal static List<LyricLine> Parse(string text)
    {
        var lines = new List<LyricLine>();
        foreach (var line in text.Split('\n'))
        {
            var words = Times().Replace(line, "").Trim();
            foreach (Match m in Times().Matches(line))
                lines.Add(new((long)((int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture) * 60 + double.Parse(m.Groups[2].Value, CultureInfo.InvariantCulture)) * 1000), words));
        }
        return [.. lines.OrderBy(l => l.At)];
    }

    [GeneratedRegex(@"\s*[\(\[][^\)\]]*(official|video|audio|lyric|visuali[sz]er|\bHD\b|\bHQ\b|\b4K\b)[^\)\]]*[\)\]]", RegexOptions.IgnoreCase)] private static partial Regex Video();
    [GeneratedRegex("(?<=[a-z])(?=[A-Z])")] private static partial Regex Words();
    [GeneratedRegex(@"\[(\d{1,3}):(\d{1,2}(?:\.\d{1,3})?)\]")] private static partial Regex Times();
    [GeneratedRegex(@"\s*[\(\[][^\)\]]*(remaster|version|edit|mix|feat\.|live|deluxe)[^\)\]]*[\)\]]|\s+-\s+.*(remaster|version|edit|mix|live).*$", RegexOptions.IgnoreCase)] private static partial Regex Extra();
}
