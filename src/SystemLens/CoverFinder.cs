using System.Runtime.InteropServices.WindowsRuntime;
using Windows.Graphics.Imaging;
using Windows.Storage.Streams;

namespace SystemLens;

/// <summary>
/// TIDAL hands Windows a cover of only 150 pixels, but keeps the ones it showed itself on the disk, up to 1280. The right one is found by
/// its looks: the small picture against every recent one, both shrunk to a few hundred dots. Nothing is asked from the network.
/// </summary>
internal sealed class CoverFinder
{
    private const int Side = 24, Dots = Side * Side * 3;
    private static readonly string Folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "TIDAL", "Cache", "Cache_Data");
    private readonly Dictionary<string, (int Width, float[]? Looks)> _known = [];
    private readonly SemaphoreSlim _one = new(1);

    /// <returns>The largest picture that looks the same and is clearly larger, or nothing.</returns>
    public async Task<byte[]?> FindAsync(byte[] small, CancellationToken stop)
    {
        await _one.WaitAsync(stop);
        try
        {
            if (!Directory.Exists(Folder) || await LookAsync(small) is not { Looks: { } wanted } one) return null;
            if (_known.Count > 6000) _known.Clear();
            string? best = null;
            var width = one.Width * 1.5;
            foreach (var file in new DirectoryInfo(Folder).EnumerateFiles("f_*").Where(f => f.Length is > 8_000 and < 6_000_000).OrderByDescending(f => f.LastWriteTimeUtc).Take(500))
            {
                stop.ThrowIfCancellationRequested();
                var id = $"{file.Name} {file.LastWriteTimeUtc.Ticks}";
                if (!_known.TryGetValue(id, out var other))
                {
                    var bytes = Read(file.FullName);
                    _known[id] = other = bytes is null ? default : await LookAsync(bytes) ?? default;
                }
                if (other.Looks is null || other.Width <= width || Likeness(wanted, other.Looks) < .985) continue;
                (best, width) = (file.FullName, other.Width);
                if (width >= 1000) break;
            }
            return best is null ? null : Read(best);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { Log.Once("cover", e); return null; }
        finally { _one.Release(); }
    }

    private static byte[]? Read(string path)
    {
        try
        {
            using var file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            Span<byte> head = stackalloc byte[3];
            if (file.ReadAtLeast(head, 3, false) < 3 || head is not [0xFF, 0xD8, 0xFF]) return null;
            var all = new byte[file.Length];
            file.Position = 0;
            file.ReadExactly(all);
            return all;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return null; }   // it was just replaced
    }

    /// <summary>The picture as a few dots, freed from its brightness and contrast. A plain surface has no looks to go by.</summary>
    private static async Task<(int Width, float[]? Looks)?> LookAsync(byte[] picture)
    {
        try
        {
            using var stream = new InMemoryRandomAccessStream();
            await stream.WriteAsync(picture.AsBuffer());
            stream.Seek(0);
            var decoder = await BitmapDecoder.CreateAsync(stream);
            if (decoder.PixelWidth != decoder.PixelHeight) return null;
            var shrink = new BitmapTransform { ScaledWidth = Side, ScaledHeight = Side, InterpolationMode = BitmapInterpolationMode.Fant };
            var data = (await decoder.GetPixelDataAsync(BitmapPixelFormat.Bgra8, BitmapAlphaMode.Ignore, shrink, ExifOrientationMode.IgnoreExifOrientation, ColorManagementMode.DoNotColorManage)).DetachPixelData();
            var looks = new float[Dots];
            for (int i = 0, n = 0; i < data.Length; i++) if (i % 4 != 3) looks[n++] = data[i];
            var mean = looks.Average();
            var size = MathF.Sqrt(looks.Sum(v => (v - mean) * (v - mean)));
            if (size < 4 * MathF.Sqrt(Dots)) return ((int)decoder.PixelWidth, null);
            for (var i = 0; i < Dots; i++) looks[i] = (looks[i] - mean) / size;
            return ((int)decoder.PixelWidth, looks);
        }
        catch (Exception e) when (e is System.Runtime.InteropServices.COMException or ArgumentException) { return null; }   // half written
    }

    private static float Likeness(float[] a, float[] b)
    {
        var sum = 0f;
        for (var i = 0; i < Dots; i++) sum += a[i] * b[i];
        return sum;
    }
}
