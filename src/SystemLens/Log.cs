using System.Collections.Concurrent;

namespace SystemLens;

/// <summary>One line per distinct problem, so a sensor that fails every second cannot fill the disk.</summary>
internal static class Log
{
    private static readonly ConcurrentDictionary<string, byte> Seen = new();
    public static string Folder { get; } = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "SystemLens");

    public static void Once(string where, Exception e)
    {
        if (!Seen.TryAdd(where + e.GetType().Name, 0)) return;
        try
        {
            Directory.CreateDirectory(Folder);
            var file = Path.Combine(Folder, "systemlens.log");
            if (File.Exists(file) && new FileInfo(file).Length > 512 * 1024) File.Delete(file);
            File.AppendAllText(file, $"{DateTime.Now:yyyy-MM-dd HH:mm:ss} {where}: {e}\r\n");
        }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }
}
