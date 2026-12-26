using System.Security.Cryptography;
using Windows.Media.Control;
using Windows.Storage.Streams;

namespace SystemLens;

/// <param name="Sure">Whether the position is known, so that lyrics can follow it.</param>
/// <param name="Back">Whether the player can go to the previous song now.</param>
/// <param name="Ahead">The same for the next one.</param>
/// <param name="Seek">Whether the player lets others move the position.</param>
internal sealed record Song(string Key, string Title, string Artist, string Album, bool Playing, long Position, long Duration, bool Sure, bool Back = false, bool Ahead = false, string? Quality = null, bool Seek = false, bool Video = false);

/// <summary>Tells a short gap from the end: something that is missing counts as gone only after a while.</summary>
public sealed class Gap(long longest)
{
    private long? _since;

    public bool Open => _since is not null;

    /// <summary>Whether it is missing now, but not for long enough to believe it.</summary>
    public bool Bridges(bool missing, long now)
    {
        if (!missing) { _since = null; return false; }
        if (now - (_since ??= now) < longest) return true;
        _since = null;
        return false;
    }
}

/// <summary>The song a music player tells Windows about, as in the volume panel of the taskbar.</summary>
internal sealed class NowPlaying(Action<Song?, int> changed, Action<Player?> playing) : IDisposable
{
    private readonly CancellationTokenSource _stop = new();
    private volatile string? _player;
    private volatile byte[]? _cover;
    private GlobalSystemMediaTransportControlsSessionManager? _manager;
    private volatile GlobalSystemMediaTransportControlsSession? _session;
    private readonly SemaphoreSlim _soon = new(0);
    private string? _followed, _quality;
    private readonly YouTubeWatch _tube = new(YouTubeWatch.OpenWindows);
    private long _heard;
    private readonly Gap _gap = new(5000);
    private Song? _song;
    private int _turn;                    // goes up with every new picture
    private long _seen, _told, _reported = -1, _reportedAt;
    private byte[]? _hash;
    private readonly CoverFinder _finder = new();
    private volatile bool _better;
    private sealed record Jump(string Key, long Position, long At, DateTimeOffset Asked, bool Playing);
    private volatile Jump? _jump;         // the position asked for last, until the player tells one itself

    /// <summary>The player that is heard, or nothing.</summary>
    public string? Player { set => _player = value; }
    public byte[]? Cover => _cover;
    /// <summary>Whether YouTube in a browser counts as a player.</summary>
    public bool YouTube { get => _youTube; set => _youTube = value; }
    private volatile bool _youTube = true;

    public void Start() => _ = Task.Run(RunAsync);
    public void Dispose() => _stop.Cancel();

    /// <summary>Presses a button of the player: toggle, next or previous.</summary>
    public async Task PressAsync(string button)
    {
        if (_session is not { } session) return;
        try
        {
            _ = button switch
            {
                "toggle" => await session.TryTogglePlayPauseAsync(),
                "next" => await session.TrySkipNextAsync(),
                "previous" => await session.TrySkipPreviousAsync(),
                _ => false,
            };
            foreach (var wait in (int[])[150, 450]) { await Task.Delay(wait); _soon.Release(); }   // show what came of it without waiting for the next turn
        }
        catch (Exception e) { Log.Once("player button", e); }   // the player closed meanwhile
    }

    /// <summary>Goes to another position of the song, in milliseconds.</summary>
    public async Task SeekAsync(long position)
    {
        if (_session is not { } session || _song is not { Seek: true } song) return;
        try
        {
            position = Math.Clamp(position, 0, Math.Max(0, song.Duration - 1000));
            _jump = new(song.Key, position, Environment.TickCount64, DateTimeOffset.UtcNow, song.Playing);
            if (!await session.TryChangePlaybackPositionAsync(session.GetTimelineProperties().StartTime.Ticks + position * TimeSpan.TicksPerMillisecond)) _jump = null;
            foreach (var wait in (int[])[500, 1200]) { await Task.Delay(wait); _soon.Release(); }
        }
        catch (Exception e) { Log.Once("player position", e); }
    }

    private async Task RunAsync()
    {
        try
        {
            while (true)
            {
                await _soon.WaitAsync(_gap.Open ? 250 : 1000, _stop.Token);
                try { await LookAsync(_player); }
                catch (Exception e) when (e is not OperationCanceledException) { Log.Once("song", e); }   // the player closed meanwhile, or Windows has no such service
            }
        }
        catch (OperationCanceledException) { }
    }

    private async Task LookAsync(string? player)
    {
        _manager ??= await GlobalSystemMediaTransportControlsSessionManager.RequestAsync();
        var all = await KnownAsync(_manager.GetSessions());
        playing(all.Where(s => Plays(s.Session)).Select(s => s.Player).FirstOrDefault());
        var time = Environment.TickCount64;
        if (player is not null) (_followed, _heard) = (player, time);
        var session = _followed is null ? null : all.Where(s => s.Player.Name == _followed).Select(s => s.Session).OrderByDescending(Plays).FirstOrDefault();
        var over = player is null && time - _heard > 600_000;   // a paused song stays for ten minutes, so that it can be started again
        if (over || player is null && session is not null && session.GetPlaybackInfo().PlaybackStatus != GlobalSystemMediaTransportControlsSessionPlaybackStatus.Paused && !Plays(session)) session = null;
        var about = session is null ? null : await session.TryGetMediaPropertiesAsync();
        var missing = session is null || string.IsNullOrWhiteSpace(about?.Title);
        if (_gap.Bridges(missing && _song is not null && !over, time)) return;   // between two songs a player may have none for a moment: the last one stays
        _session = session;
        if (session is null && player is null) _followed = null;
        if (missing || session is null || about is null)
        {
            if (_song is null) return;
            (_song, _cover, _hash, _quality) = (null, null, null, null);
            changed(null, _turn);
            return;
        }

        var now = Environment.TickCount64;
        var key = $"{about.Title}\n{about.Artist}\n{about.AlbumTitle}";
        var fresh = key != _song?.Key;
        if (_jump is { } asked && (now - asked.At > 5000 || asked.Key != key)) _jump = null;
        var jump = _jump;
        var plays = Plays(session) || jump is { Playing: true } && now - jump.At < 1500;   // it pauses for an instant while it looks for the place
        var line = session.GetTimelineProperties();
        var (position, duration, sure) = Where(line, plays, fresh, now);
        if (jump is not null && line.LastUpdatedTime < jump.Asked) position = Math.Min(jump.Position + (plays ? now - jump.At : 0), duration);
        var picture = false;
        if (fresh) (_seen, _quality) = (now, null);
        if (_quality is null && now - _seen < 20000 && duration > 0 && _followed == "TIDAL") _quality = SongQuality.OfTidal(duration);   // written about when the song starts
        var can = session.GetPlaybackInfo().Controls;
        if (now - _seen < 8000) picture = await PictureAsync(about.Thumbnail, fresh);   // the picture often comes a little after the title

        var expected = _song is null ? 0 : _song.Position + (_song.Playing ? now - _told : 0);
        var song = new Song(key, about.Title.Trim(), about.Artist.Trim(), about.AlbumTitle.Trim(), plays, position, duration, sure, can.IsPreviousEnabled, can.IsNextEnabled, _quality, can.IsPlaybackPositionEnabled && duration > 0, _followed == Players.YouTube);
        if (_better) (picture, _better) = (true, false);
        if (!fresh && !picture && _song is { } old && old.Playing == plays && old.Sure == sure && old.Duration == duration && old.Quality == song.Quality && old.Back == song.Back && old.Ahead == song.Ahead && old.Seek == song.Seek && Math.Abs(position - expected) < 600) return;
        (_song, _told) = (song, now);
        changed(song, _cover is null ? 0 : _turn);
    }

    /// <summary>What the known players have open, music programs before browsers.</summary>
    private async Task<List<(Player Player, GlobalSystemMediaTransportControlsSession Session)>> KnownAsync(IReadOnlyList<GlobalSystemMediaTransportControlsSession> sessions)
    {
        var all = sessions.Select(s => (Id: s.SourceAppUserModelId, Session: s)).ToList();
        var known = Players.Music.SelectMany(p => all.Where(s => Players.OfId(Players.Music, s.Id) == p).Select(s => (p, s.Session))).ToList();
        _tube.Forget(id => !_youTube || !_gap.Open && all.TrueForAll(s => s.Id != id));
        if (!_youTube) return known;
        foreach (var (id, session) in all)
        {
            if (Players.OfId(Players.Music, id) is not null || Players.OfId(Players.Browsers, id) is not { } browser) continue;
            try { if (await session.TryGetMediaPropertiesAsync() is { } about && _tube.Is(id, about.Title ?? "", about.Artist ?? "")) known.Add((browser, session)); }
            catch (Exception e) when (e is not OperationCanceledException) { Log.Once("browser", e); }   // it closed meanwhile
        }
        return known;
    }

    private static bool Plays(GlobalSystemMediaTransportControlsSession s) => s.GetPlaybackInfo().PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing;

    /// <summary>Some players tell the position now and then, some never. In between, and without it, the clock goes on from the last known moment.</summary>
    private (long Position, long Duration, bool Sure) Where(GlobalSystemMediaTransportControlsSessionTimelineProperties line, bool playing, bool fresh, long now)
    {
        var length = (long)(line.EndTime - line.StartTime).TotalMilliseconds;
        if (length > 0)
        {
            var said = (long)line.Position.TotalMilliseconds;
            var age = (DateTimeOffset.UtcNow - line.LastUpdatedTime).TotalMilliseconds;
            if (age is < 0 or > 3_600_000) { if (said != _reported) (_reported, _reportedAt) = (said, now); age = now - _reportedAt; }
            return (Math.Clamp(said + (playing ? (long)age : 0), 0, length), length, true);
        }
        if (fresh) return (0, 0, _song is not null);   // a song that was already playing when it was first seen could be anywhere
        return (_song!.Position + (_song.Playing ? now - _told : 0), 0, _song.Sure);
    }

    private async Task<bool> PictureAsync(IRandomAccessStreamReference? thumbnail, bool fresh)
    {
        byte[]? picture = null;
        if (thumbnail is not null)
        {
            using var stream = await thumbnail.OpenReadAsync();
            if (stream.Size is > 0 and < 12_000_000)
            {
                using var reader = new DataReader(stream);
                await reader.LoadAsync((uint)stream.Size);
                picture = new byte[reader.UnconsumedBufferLength];
                reader.ReadBytes(picture);
            }
        }
        if (picture is null) { if (!fresh) return false; (_cover, _hash) = (null, null); return true; }
        var hash = SHA256.HashData(picture);
        if (_hash is not null && hash.AsSpan().SequenceEqual(_hash)) return false;
        (_cover, _hash) = (picture, hash);
        _turn++;
        if (_followed == "TIDAL") _ = Task.Run(() => ImproveAsync(picture, hash));
        return true;
    }

    /// <summary>Puts the larger cover in place of the small one, if it turns up while the song plays.</summary>
    private async Task ImproveAsync(byte[] small, byte[] hash)
    {
        try
        {
            foreach (var wait in (int[])[0, 3000, 9000])
            {
                await Task.Delay(wait, _stop.Token);
                var large = _hash == hash ? await _finder.FindAsync(small, _stop.Token) : null;
                if (_hash != hash) return;
                if (large is null) continue;
                _cover = large;
                Interlocked.Increment(ref _turn);
                _better = true;
                _soon.Release();
                return;
            }
        }
        catch (OperationCanceledException) { }
    }
}
