namespace SystemLens;

/// <summary>How loud it was since the last look: the power of each channel and the peak, against full scale, and the level of every band in dB.</summary>
internal sealed record SoundLook(float Left, float Right, float Peak, int[] Bands);

/// <summary>
/// Measures sound. The low bands need a long stretch of it to be told apart; the others are taken from the last fiftieth of a second,
/// and both windows lean towards the newest samples, so that the picture does not run behind the music.
/// </summary>
internal sealed unsafe class SoundMeter
{
    internal const int Rate = 48000;
    private const int Long = 4096, Short = 1024;
    /// <summary>The middle of the 24 bands.</summary>
    internal static readonly double[] Middles = [31.5, 40, 50, 63, 80, 100, 125, 160, 220, 315, 450, 630, 800, 1000, 1250, 1600, 2240, 3150, 4500, 6300, 8000, 10000, 12500, 16000];
    private static readonly int First = Array.FindIndex(Middles, m => m >= 450);   // the first band that the short stretch can tell apart

    private readonly float[] _ring = new float[Long];
    private readonly Spectrum _slow = new(Long, .75), _fast = new(Short, .6);
    private int _at;
    private double _left, _right;
    private float _peak;

    /// <summary>Samples since the last look.</summary>
    public int Waiting { get; private set; }

    /// <param name="data">Pairs of samples, or nothing for silence.</param>
    public void Feed(float* data, int frames)
    {
        double left = 0, right = 0;
        var peak = _peak;
        for (var i = 0; i < frames; i++)
        {
            float l = 0, r = 0;
            if (data is not null) { l = data[i * 2]; r = data[i * 2 + 1]; }
            left += l * l;
            right += r * r;
            peak = MathF.Max(peak, MathF.Max(MathF.Abs(l), MathF.Abs(r)));
            _ring[_at] = (l + r) * .5f;
            _at = (_at + 1) & (Long - 1);
        }
        (_left, _right, _peak) = (_left + left, _right + right, peak);
        Waiting += frames;
    }

    public void Clear() => Array.Clear(_ring);

    /// <param name="bands">Whether anyone looks at the bands; the rest is far less work.</param>
    public SoundLook Look(bool bands)
    {
        var each = bands ? Bands() : [];
        if (Waiting == 0) return new(0, 0, 0, each);
        // twice the mean power, so that a full tone reads 0 dB
        var look = new SoundLook((float)Math.Sqrt(2 * _left / Waiting), (float)Math.Sqrt(2 * _right / Waiting), _peak, each);
        (_left, _right, _peak, Waiting) = (0, 0, 0, 0);
        return look;
    }

    private int[] Bands()
    {
        _slow.Take(_ring, _at);
        _fast.Take(_ring, _at);
        var bands = new int[Middles.Length];
        for (var b = 0; b < bands.Length; b++) bands[b] = Level(b < First ? _slow : _fast, b);
        return bands;
    }

    private static int Level(Spectrum s, int b)
    {
        var low = (b == 0 ? 28 : Math.Sqrt(Middles[b - 1] * Middles[b])) / s.Step;
        var high = (b == Middles.Length - 1 ? 18500 : Math.Sqrt(Middles[b] * Middles[b + 1])) / s.Step;
        double power = 0;
        for (var i = (int)Math.Floor(low - .5) + 1; i - .5 < high; i++) power += s.Power[i] * Math.Clamp(Math.Min(high, i + .5) - Math.Max(low, i - .5), 0, 1);
        return (int)Math.Round(Math.Max(-100, 10 * Math.Log10(power + 1e-12)));
    }

    /// <summary>The power at each frequency of the last samples, by a Fourier transform of half the size: real samples go in as pairs.</summary>
    private sealed class Spectrum
    {
        private readonly int _size, _half;
        private readonly float[] _window, _re, _im, _cos, _sin;
        private readonly int[] _swap;
        private readonly float _whole;

        public float[] Power { get; }
        public double Step { get; }

        /// <param name="rise">The part of the window that goes up; the rest comes down at the newest samples.</param>
        public Spectrum(int size, double rise)
        {
            (_size, _half, Step) = (size, size / 2, (double)Rate / size);
            (_re, _im, _cos, _sin, _swap, Power) = (new float[_half], new float[_half], new float[_half], new float[_half], new int[_half], new float[_half]);
            var up = size * rise;
            _window = [.. Enumerable.Range(0, size).Select(i => (float)(.5 - .5 * Math.Cos(Math.PI * (i < up ? i / up : (size - i) / (size - up)))))];
            _whole = (float)(4 / (size * _window.Sum(w => (double)w * w)));   // so that a full tone reads 0 dB
            for (var i = 0; i < _half; i++)
            {
                (_sin[i], _cos[i]) = ((float)Math.Sin(-2 * Math.PI * i / size), (float)Math.Cos(2 * Math.PI * i / size));
                for (int bit = 1, turned = _half >> 1; bit < _half; bit <<= 1, turned >>= 1) if ((i & bit) != 0) _swap[i] |= turned;
            }
        }

        public void Take(float[] ring, int end)
        {
            var mask = ring.Length - 1;
            for (var i = 0; i < _half; i++)
            {
                var from = end - _size + 2 * i;
                var to = _swap[i];
                _re[to] = ring[from & mask] * _window[2 * i];
                _im[to] = ring[(from + 1) & mask] * _window[2 * i + 1];
            }
            for (var half = 1; half < _half; half <<= 1)
            {
                var skip = _half / half;
                for (var start = 0; start < _half; start += 2 * half)
                    for (int k = 0, t = 0; k < half; k++, t += skip)
                    {
                        int a = start + k, b = a + half;
                        float c = _cos[t], s = _sin[t], x = _re[b] * c - _im[b] * s, y = _re[b] * s + _im[b] * c;
                        (_re[b], _im[b]) = (_re[a] - x, _im[a] - y);
                        (_re[a], _im[a]) = (_re[a] + x, _im[a] + y);
                    }
            }
            for (var k = 0; k < _half; k++)
            {
                var m = (_half - k) & (_half - 1);
                float er = (_re[k] + _re[m]) / 2, ei = (_im[k] - _im[m]) / 2, or = (_im[k] + _im[m]) / 2, oi = (_re[m] - _re[k]) / 2;
                float x = er + or * _cos[k] - oi * _sin[k], y = ei + or * _sin[k] + oi * _cos[k];
                Power[k] = (x * x + y * y) * _whole;
            }
        }
    }
}
