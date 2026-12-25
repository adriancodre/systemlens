namespace SystemLens;

/// <summary>
/// Decides when somebody is playing: a game was found, or the graphics card has been busy for a while. It waits before it
/// changes its mind, so a loading screen or a short burst does not make the monitor flicker.
/// </summary>
internal sealed class PlayWatch
{
    private double _on, _off;
    public bool Playing { get; private set; }

    public bool Update(bool game, double gpuLoad, double seconds)
    {
        seconds = Math.Clamp(seconds, 0, 10);
        if (!Playing)
        {
            _on = game ? _on + seconds * 4 : gpuLoad >= 60 ? _on + seconds : 0;   // 5 s for a game, 20 s for load alone
            if (_on >= 20) (Playing, _off) = (true, 0);
        }
        else
        {
            _off = game || gpuLoad >= 35 ? 0 : _off + seconds;
            if (_off >= 20) (Playing, _on) = (false, 0);
        }
        return Playing;
    }
}
