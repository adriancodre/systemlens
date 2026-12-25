using System.Net.Http;
using System.Text.Json;
using System.Text.RegularExpressions;
using SystemLens.Monitoring;

namespace SystemLens;

/// <summary>Pictures of a game, as files: the wide one, the cover and the title with a clear background. Each may be missing.</summary>
internal sealed record Art(string? Hero, string? Cover, string? Logo)
{
    public bool Empty => Hero is null && Cover is null;
}

/// <summary>
/// Steam keeps the pictures of its own games on the disk. For games from other stores the public Steam store is asked by name,
/// once; what it answers is kept in the settings folder. Only names of installed games are ever sent.
/// </summary>
internal static partial class GameArt
{
    private const string Images = "https://shared.steamstatic.com/store_item_assets/steam/apps/";
    private const int Largest = 8 * 1024 * 1024;
    private static string Kept => Path.Combine(Log.Folder, "Games");

    public static async Task<Art?> FindAsync(InstalledGame game, bool online, CancellationToken stop)
    {
        try
        {
            if (game.Steam is { } id && Local(id) is { Hero: not null } own) return own;
            var folder = Path.Combine(Kept, Plain(game.Name) is { Length: > 0 } plain ? plain : "game");
            if (Read(folder) is { Empty: false } kept) return kept;
            var none = Path.Combine(folder, "none");
            if (!online || File.Exists(none) && DateTime.UtcNow - File.GetLastWriteTimeUtc(none) < TimeSpan.FromDays(7)) return null;

            using var client = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false }) { Timeout = TimeSpan.FromSeconds(20), MaxResponseContentBufferSize = Largest };
            client.DefaultRequestHeaders.UserAgent.ParseAdd("SystemLens");
            Directory.CreateDirectory(folder);
            var number = game.Steam ?? await SearchAsync(client, game.Name, stop);
            if (number is not null)
            {
                var (hero, cover) = await NamesAsync(client, number, stop);
                await Task.WhenAll(SaveAsync(client, number, hero ?? "library_hero.jpg", Path.Combine(folder, "hero.jpg"), stop),
                    SaveAsync(client, number, cover ?? "library_600x900.jpg", Path.Combine(folder, "cover.jpg"), stop),
                    SaveAsync(client, number, "logo.png", Path.Combine(folder, "logo.png"), stop));
                if (Read(folder) is { Empty: false } found) return found;
            }
            await File.WriteAllTextAsync(none, "", stop);
        }
        catch (Exception e) when (e is HttpRequestException or IOException or UnauthorizedAccessException or JsonException or OperationCanceledException) { if (!stop.IsCancellationRequested) Log.Once("game pictures", e); }
        return null;
    }

    private static Art? Local(string id)
    {
        if (GameLibrary.SteamFolder is not { } steam) return null;
        var folder = Path.Combine(steam, "appcache", "librarycache", id);
        if (!Directory.Exists(folder)) return null;
        var files = new DirectoryInfo(folder).EnumerateFiles("*", SearchOption.AllDirectories).Where(f => f.Length is > 4096 and < Largest).OrderByDescending(f => f.LastWriteTimeUtc).ToList();
        string? Named(params string[] names) => names.Select(n => files.FirstOrDefault(f => f.Name.Equals(n, StringComparison.OrdinalIgnoreCase))?.FullName).FirstOrDefault(f => f is not null);
        return new(Named("library_hero.jpg"), Named("library_600x900.jpg", "library_capsule.jpg"), Named("logo.png"));
    }

    private static Art Read(string folder)
    {
        string? At(string name) => Path.Combine(folder, name) is var f && File.Exists(f) ? f : null;
        return new(At("hero.jpg"), At("cover.jpg"), At("logo.png"));
    }

    private static async Task<string?> SearchAsync(HttpClient client, string name, CancellationToken stop)
    {
        using var reply = JsonDocument.Parse(await client.GetStringAsync("https://store.steampowered.com/api/storesearch/?cc=us&l=english&term=" + Uri.EscapeDataString(name), stop));
        if (!reply.RootElement.TryGetProperty("items", out var items)) return null;
        // A near miss would put the picture of another game on the screen, so the names have to agree.
        foreach (var item in items.EnumerateArray())
            if (item.TryGetProperty("name", out var n) && Plain(n.GetString() ?? "") == Plain(name) && item.TryGetProperty("id", out var id)) return id.GetInt64().ToString();
        return null;
    }

    /// <summary>Newer games keep their pictures in folders with changing names, and the store has a public list of those.</summary>
    private static async Task<(string? Hero, string? Cover)> NamesAsync(HttpClient client, string number, CancellationToken stop)
    {
        var ask = $$$"""{"ids":[{"appid":{{{number}}}}],"context":{"language":"english","country_code":"US"},"data_request":{"include_assets":true}}""";
        using var answer = await client.GetAsync("https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=" + Uri.EscapeDataString(ask), stop);
        if (!answer.IsSuccessStatusCode) return default;
        using var reply = JsonDocument.Parse(await answer.Content.ReadAsStringAsync(stop));
        if (!reply.RootElement.TryGetProperty("response", out var response) || !response.TryGetProperty("store_items", out var items) || items.GetArrayLength() == 0 || !items[0].TryGetProperty("assets", out var assets)) return default;
        string? At(string key) => assets.TryGetProperty(key, out var v) && v.GetString() is { } name && Picture().IsMatch(name) ? name : null;
        return (At("library_hero"), At("library_capsule_2x") ?? At("library_capsule"));
    }

    private static async Task SaveAsync(HttpClient client, string number, string picture, string file, CancellationToken stop)
    {
        using var reply = await client.GetAsync(Images + number + "/" + picture, stop);
        if ((int)reply.StatusCode >= 500) throw new HttpRequestException("The picture server answered " + (int)reply.StatusCode);
        if (!reply.IsSuccessStatusCode) return;
        var bytes = await reply.Content.ReadAsByteArrayAsync(stop);
        if (bytes.Length < 1024 || !(bytes is [0xFF, 0xD8, ..] or [0x89, (byte)'P', (byte)'N', (byte)'G', ..])) return;
        await File.WriteAllBytesAsync(file + ".new", bytes, stop);
        File.Move(file + ".new", file, true);
    }

    /// <summary>Letters and digits only, without what stores add to a title, so that the same game compares equal.</summary>
    internal static string Plain(string name) => NotLetters().Replace(Edition().Replace(name.ToLowerInvariant(), ""), "");

    [GeneratedRegex(@"^([0-9a-f]+/)?\w+\.jpg$")] private static partial Regex Picture();
    [GeneratedRegex(@"[^\p{L}\p{Nd}]")] private static partial Regex NotLetters();
    [GeneratedRegex(@"\s*[-–—:(]?\s*(standard|deluxe|digital deluxe|ultimate|gold|complete|premium|game of the year|goty) edition\)?\s*$")] private static partial Regex Edition();
}
