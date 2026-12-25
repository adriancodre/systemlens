using Microsoft.Win32;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace SystemLens.Monitoring;

/// <summary>A game on this computer. <paramref name="Steam"/> is its number there, when it came from Steam; <paramref name="Store"/> is false when only its title gave it away; <paramref name="Program"/> is its main program, when a store names one.</summary>
internal sealed record InstalledGame(string Name, string Folder, string? Steam = null, bool Store = true, string? Program = null);

/// <summary>Knows a game by where its program lies: the stores keep lists of what they installed, and those are read here.</summary>
internal sealed partial class GameLibrary
{
    // Installed by Steam like games, but not games: redistributables, SteamVR, Wallpaper Engine.
    private static readonly string[] Tools = ["228980", "250820", "431960"];
    private readonly Dictionary<uint, InstalledGame?> _byProcess = [];
    private List<InstalledGame> _games = [];
    private DateTime _read;

    // Files that games bring along and other programs hardly ever do.
    private static readonly string[] Signs = ["steam_api64.dll", "steam_api.dll", "galaxy64.dll", "eossdk-win64-shipping.dll", "unityplayer.dll", "bink2w64.dll", "nvngx_dlss.dll", "libxess.dll", "dstorage.dll", "amd_ags_x64.dll", "fmod.dll", "fmodstudio.dll", "amd_fidelityfx_dx12.dll", "sl.interposer.dll"];
    private static readonly string[] NotGameFolders = ["windows", "program files", "program files (x86)", "programdata", "users", "$recycle.bin", "steamlibrary", "xboxgames"];

    public static string? SteamFolder => (Registry.GetValue(@"HKEY_CURRENT_USER\Software\Valve\Steam", "SteamPath", null) as string)?.Replace('/', '\\');

    /// <summary>The game this process belongs to. Processes are looked up once; Windows does not reuse a number quickly.</summary>
    public InstalledGame? Of(uint process)
    {
        if (_byProcess.TryGetValue(process, out var known)) return known;
        if (_byProcess.Count > 500) _byProcess.Clear();
        return _byProcess[process] = PathOf(process) is { } path ? At(path) : null;
    }

    /// <summary>For a game that no store installed: the title its maker wrote into the program. Engines leave their own name there, which says nothing.</summary>
    public static InstalledGame? ByTitle(uint process)
    {
        if (PathOf(process) is not { } path) return null;
        try { return TitleOf(path) is { } title ? new(title, Path.GetDirectoryName(path)! + '\\', null, false) : null; }
        catch (IOException) { return null; }
    }

    public InstalledGame? At(string program)
    {
        InstalledGame? Search() => _games.Where(g => program.StartsWith(g.Folder, StringComparison.OrdinalIgnoreCase)).MaxBy(g => g.Folder.Length);
        if (DateTime.UtcNow - _read > TimeSpan.FromMinutes(10)) { _games = Installed(); _read = DateTime.UtcNow; }
        return Search() is { } game ? Tools.Contains(game.Steam) ? null : game : Loose(program);
    }

    public static bool IsMain(InstalledGame game, uint process) => game.Program is { } main && main.Equals(PathOf(process), StringComparison.OrdinalIgnoreCase);

    /// <summary>
    /// A game that was put on the disk without a store: in a folder called Games, or in a folder of its own at the top of a drive.
    /// Only the place of a running program is looked at; the drives are never searched.
    /// </summary>
    private static InstalledGame? Loose(string program)
    {
        try
        {
            var parts = program.Split('\\');   // drive, folder, ..., program
            if (parts.Length < 3 || parts[0].Length != 2) return null;
            var games = parts[1].Equals("Games", StringComparison.OrdinalIgnoreCase);
            if (games && parts.Length < 4 || NotGameFolders.Contains(parts[1].ToLowerInvariant())) return null;
            var top = string.Join('\\', parts[..(games ? 3 : 2)]) + '\\';
            var beside = Path.GetDirectoryName(program)!;
            if (!Signs.Any(s => File.Exists(Path.Combine(beside, s)) || File.Exists(Path.Combine(top, s))) && !Directory.Exists(Path.Combine(top, "Engine", "Binaries"))) return null;
            return new(TitleOf(program) ?? parts[games ? 2 : 1].Replace('.', ' ').Replace('_', ' ').Trim(), top);
        }
        catch (Exception e) when (e is IOException or ArgumentException) { return null; }
    }

    private static string? TitleOf(string program) =>
        System.Diagnostics.FileVersionInfo.GetVersionInfo(program).ProductName is { } name && Clean(name) is { Length: > 2 and < 80 } title && !Engine().IsMatch(title) ? title : null;

    public static List<InstalledGame> Installed()
    {
        var all = new List<InstalledGame>();
        foreach (var source in new Func<IEnumerable<InstalledGame>>[] { Steam, Gog, Epic, Ubisoft, Xbox, Others })
        {
            try { all.AddRange(source().Where(g => g.Name.Length > 1 && g.Folder.Length > 4)); }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException or System.Security.SecurityException or JsonException or ArgumentException) { Log.Once("games", e); }
        }
        return [.. all.Select(g => g with { Name = Clean(g.Name), Folder = Path.GetFullPath(g.Folder).TrimEnd('\\') + '\\' })];
    }

    private static string Clean(string name) => name.Replace("™", "").Replace("®", "").Replace("©", "").Trim();

    private static IEnumerable<InstalledGame> Steam()
    {
        if (SteamFolder is not { } root) yield break;
        var list = Path.Combine(root, "steamapps", "libraryfolders.vdf");
        if (!File.Exists(list)) yield break;
        foreach (Match library in LibraryPath().Matches(File.ReadAllText(list)))
        {
            var apps = Path.Combine(library.Groups[1].Value.Replace(@"\\", @"\"), "steamapps");
            if (!Directory.Exists(apps)) continue;
            foreach (var file in Directory.EnumerateFiles(apps, "appmanifest_*.acf"))
            {
                var fields = Field().Matches(File.ReadAllText(file)).GroupBy(m => m.Groups[1].Value.ToLowerInvariant()).ToDictionary(g => g.Key, g => g.First().Groups[2].Value);
                if (fields.TryGetValue("appid", out var id) && fields.TryGetValue("name", out var name) && fields.TryGetValue("installdir", out var folder))
                    yield return new(name, Path.Combine(apps, "common", folder), id);
            }
        }
    }

    private static IEnumerable<RegistryKey> Keys(RegistryKey root, string path)
    {
        using var parent = root.OpenSubKey(path);
        foreach (var name in parent?.GetSubKeyNames() ?? [])
            if (parent!.OpenSubKey(name) is { } key) using (key) yield return key;
    }

    private static IEnumerable<InstalledGame> Gog()
    {
        foreach (var key in Keys(Registry.LocalMachine, @"SOFTWARE\WOW6432Node\GOG.com\Games"))
            if (key.GetValue("path") is string folder && key.GetValue("gameName") is string name && string.IsNullOrEmpty(key.GetValue("dependsOn") as string)) yield return new(name, folder, Program: key.GetValue("exe") as string);
    }

    private static IEnumerable<InstalledGame> Epic()
    {
        var folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), @"Epic\EpicGamesLauncher\Data\Manifests");
        if (!Directory.Exists(folder)) yield break;
        foreach (var file in Directory.EnumerateFiles(folder, "*.item"))
        {
            using var item = JsonDocument.Parse(File.ReadAllText(file));
            if (item.RootElement.TryGetProperty("DisplayName", out var name) && item.RootElement.TryGetProperty("InstallLocation", out var place) && place.GetString() is { Length: > 0 } path) yield return new(name.GetString() ?? "", path);
        }
    }

    private static IEnumerable<InstalledGame> Ubisoft()
    {
        foreach (var key in Keys(Registry.LocalMachine, @"SOFTWARE\WOW6432Node\Ubisoft\Launcher\Installs"))
            if (key.GetValue("InstallDir") is string { Length: > 0 } folder) yield return new(Path.GetFileName(folder.TrimEnd('/', '\\')), folder);
    }

    private static IEnumerable<InstalledGame> Xbox() =>
        DriveInfo.GetDrives().Where(d => d is { DriveType: DriveType.Fixed, IsReady: true }).Select(d => Path.Combine(d.Name, "XboxGames")).Where(Directory.Exists)
            .SelectMany(Directory.EnumerateDirectories).Where(d => Path.GetFileName(d) is not "GameSave" and not "Shaders").Select(d => new InstalledGame(Path.GetFileName(d), d));

    /// <summary>Battle.net, EA and Riot only leave their games in the list of installed programs.</summary>
    private static IEnumerable<InstalledGame> Others()
    {
        foreach (var root in new[] { @"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall", @"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall" })
            foreach (var key in Keys(Registry.LocalMachine, root).Concat(Keys(Registry.CurrentUser, root)))
                if (key.GetValue("InstallLocation") is string { Length: > 4 } folder && key.GetValue("DisplayName") is string name && key.GetValue("UninstallString") is string remove
                    && FromStore().IsMatch(remove) && !Launcher().IsMatch(name)) yield return new(name, folder.Trim('"'));
    }

    private static unsafe string? PathOf(uint process)
    {
        var handle = OpenProcess(0x1000, false, process);
        if (handle == 0) return null;
        try { var text = stackalloc char[1024]; var size = 1024u; return QueryFullProcessImageName(handle, 0, text, ref size) ? new string(text, 0, (int)size) : null; }
        finally { CloseHandle(handle); }
    }

    [GeneratedRegex("\"path\"\\s+\"([^\"]+)\"")] private static partial Regex LibraryPath();
    [GeneratedRegex("\"(appid|name|installdir)\"\\s+\"([^\"]*)\"", RegexOptions.IgnoreCase)] private static partial Regex Field();
    [GeneratedRegex(@"Battle\.net\\|EAInstaller|\\Riot Games\\", RegexOptions.IgnoreCase)] private static partial Regex FromStore();
    [GeneratedRegex("unreal|unity|bootstrap|godot|electron|^game$", RegexOptions.IgnoreCase)] private static partial Regex Engine();
    [GeneratedRegex(@"^(Battle\.net|EA app|Riot Client)", RegexOptions.IgnoreCase)] private static partial Regex Launcher();
    [DllImport("kernel32.dll")] private static extern nint OpenProcess(uint access, bool inherit, uint process);
    [DllImport("kernel32.dll")] private static extern bool CloseHandle(nint handle);
    [DllImport("kernel32.dll", EntryPoint = "QueryFullProcessImageNameW")] private static extern unsafe bool QueryFullProcessImageName(nint process, uint flags, char* path, ref uint size);
}
