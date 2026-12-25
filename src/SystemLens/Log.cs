using System.Collections.Concurrent;

namespace SystemLens;

/// <summary>One line per distinct problem, so a sensor that fails every second cannot fill the disk.</summary>
internal static class Log
{
    private static readonly ConcurrentDictionary<string, byte> Seen = new();
#if DEBUG
    public const string Copy = "SystemLens.Debug"; // a build under development runs beside the installed copy, with its own settings
#else
    public const string Copy = "SystemLens";
#endif
    public static string Folder { get; } = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), Copy);

    public static void Once(string where, Exception e)
    {
        if (Seen.TryAdd(where + e.GetType().Name, 0)) Note($"{where}: {e}");
    }

    public static void Note(string text)
    {
        try
        {
            Directory.CreateDirectory(Folder);
            var file = Path.Combine(Folder, "systemlens.log");
            if (File.Exists(file) && new FileInfo(file).Length > 512 * 1024) File.Delete(file);
            File.AppendAllText(file, $"{DateTime.Now:yyyy-MM-dd HH:mm:ss} {text}\r\n");
        }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }
}
