using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace SystemLens;

/// <summary>
/// The format of the song TIDAL plays. Windows does not know it, but TIDAL's player writes it to its own log with every song it opens.
/// Only the end of that file is read, and of it only the size, the number of frames and the format.
/// </summary>
internal static partial class SongQuality
{
    private static readonly string TidalLog = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "TIDAL", "Logs", "player.log");

    public static string? OfTidal(long duration)
    {
        try
        {
            using var file = new FileStream(TidalLog, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            file.Seek(-Math.Min(file.Length, 1_000_000), SeekOrigin.End);
            using var reader = new StreamReader(file, Encoding.Latin1);
            return Find(reader.ReadToEnd(), duration);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            if (e is not (FileNotFoundException or DirectoryNotFoundException)) Log.Once("song quality", e);
            return null;
        }
    }

    /// <summary>The next song is opened before the current one ends, so the length decides which one is meant.</summary>
    internal static string? Find(string log, long duration)
    {
        string? found = null;
        long size = 0;
        foreach (Match m in Opened().Matches(log))
        {
            if (m.Groups["size"].Success) { size = long.Parse(m.Groups["size"].Value, CultureInfo.InvariantCulture); continue; }
            var rate = double.Parse(m.Groups["rate"].Value, CultureInfo.InvariantCulture);
            var length = rate > 0 ? long.Parse(m.Groups["frames"].Value, CultureInfo.InvariantCulture) / rate : 0;
            if (length > 0 && Math.Abs(length * 1000 - duration) < 300) found = Name(m.Groups["bits"].Value, rate, size * 8 / length / 1000);
            size = 0;
        }
        return found;
    }

    /// <summary>A compressed song is unpacked to 16 bits too. Its size gives it away, and then the bits would promise too much.</summary>
    private static string Name(string bits, double rate, double kilobits) =>
        kilobits is > 0 and < 340 ? string.Create(CultureInfo.InvariantCulture, $"{kilobits:0} kbps") : string.Create(CultureInfo.InvariantCulture, $"{bits}-bit {rate / 1000:0.0}kHz");

    [GeneratedRegex(@"setSize: +(?<size>\d{1,15})\b|Decoder got +(?<frames>\d{1,15}) +total frames for +AudioMetadata \[ channels: \d+ bitsPerSample: (?<bits>\d{1,3}) sampleRate: (?<rate>\d{1,7}) \]")] private static partial Regex Opened();
}
