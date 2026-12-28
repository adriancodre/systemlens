<p align="center"><img src="assets/systemlens-256.png" width="104" alt="SystemLens icon"></p>
<h1 align="center">SystemLens</h1>
<p align="center">A full-screen hardware dashboard for the monitor beside the one you work on.</p>

![SystemLens dashboard](docs/screenshots/dashboard.png)

SystemLens is a companion for the monitor beside you: a few very large figures you can read without turning your head all
the way. How busy the processor and graphics card are and how warm, how full the memory and drives are, what the network
is doing, and one line that says whether anything needs you. The motherboard is drawn from what is actually fitted in the
machine, and each part lights up with its own load.

*The screenshots show a made-up computer and a made-up song.*

## Features

- **Made for a glance.** Large figures that change calmly, slow, medium or fast as you like, and a status in plain words. A
  quiet drawing beside each figure fills from 0 to 100 %. The figures sit on the side nearest to your main monitor.
- **Three levels of detail,** on one slider. *Minimal* is figures and drawings. *Detailed* adds the load of every core and the
  temperatures and voltages of the motherboard, small charts, the busiest program and the highest recent temperature. *Everything*
  adds clocks, temperatures, power, video memory, read and write speed for every drive, download and upload, fan speeds, voltages, the
  busiest programs and the week's errors from the Windows log.
- **Click any section** for a full-size view with 15 minutes of history, lowest and highest values, and specifications.
- **Hide what you do not need.** The remaining sections rearrange themselves to fill the screen.
- **Twelve palettes,** from quiet titanium to lime, blaze orange and a light papaya, plus one you build yourself.
- **Technical backgrounds.** Signal paths, a lens, contour lines or plain soft light, drawn once across the screen, or a fine texture:
  isometric grid, circuit board, honeycomb, perforated steel or carbon fiber.
- **Made for games too.** The frame rate and its *1 % low* appear while a game runs, counted by Windows itself: nothing is
  loaded into the game. This needs administrator access.
- **Monitor brightness** from the settings, on monitors that accept it over the video cable (DDC/CI). It stays
  as you set it. On Auto it also learns: once you had about the same brightness in an hour on two days, it moves there slowly by
  itself, and back afterwards. While a game runs it goes to 0 %, or to what you last set in a game, and then back. The ring in the top bar shows where the monitor is; press it to turn Auto on or
  off, and the percentage for the slider.
- **Knows the game you play.** Its cover and frame rate appear beside the graphics figures, and a click opens a page in the colors
  of the game. Pictures come from the disk when Steam has them there; otherwise the public Steam store is asked by the name of the
  game. You can turn that off. Counting frames needs administrator access.
- **Sound meters** in the manner of nineties hi-fi: two needles behind warmly lit glass, or a fluorescent spectrum of 24 bands with
  six displays, among them dots, held peaks, twelve bands with the total level, and rain. They open by themselves when a music
  player or YouTube plays and no game runs, or from the button in the top bar, and fill the screen below a player of the same line with the song
  on its display, keys, and a knob for the volume of Windows. The keys go to the previous or next song and pause it; held down they run
  through the song, and a touch on its line goes to that place. A click anywhere else opens the page of the song, with the cover on a
  pocket player plugged into the meter, and the lyrics on a slim karaoke machine above it; the power key or `Esc` leads back. While
  music plays, the main screen shows the song with a small meter under the motherboard, and a click there opens the devices. SystemLens
  listens to the player only while a meter is on the screen and only to measure it: nothing is recorded or sent. 0 dB is a full-scale
  tone.
- **Players it knows:** Spotify, TIDAL and YouTube in Chrome are tested. Edge, Firefox, Brave, Opera and Vivaldi with YouTube, and Apple
  Music, Deezer, Amazon Music, foobar2000, MusicBee and AIMP are recognized by name but not tested yet. Windows does not say which site a
  browser plays, so YouTube is recognized by the title of the browser window, only on your computer: a video that starts in a tab behind
  another one appears once you have looked at it. Everything else in a browser is left alone. Each player has a
  switch in the settings.
- **More about the song.** With TIDAL, its quality, such as 24-bit 44.1kHz, comes from the end of TIDAL's own player log, and a sharper
  cover from the pictures TIDAL has already stored, when the right one is there. Both are only read, on your computer. **Lyrics** follow
  the song when you turn them on: then its title, artist, album and length are sent to [LRCLIB](https://lrclib.net/), a public library.
  A YouTube video is only asked about when its title or channel looks like that of a song.
  Not every song is there.
- **Wakes the touch screen.** Some touch monitors stop answering until their USB cable is pulled. SystemLens can restart just that USB
  port instead: when it feels no finger for half a minute after the screens come back on, up to three times in about four minutes, or by
  hand from the settings or the small icon next to the clock. The first is off until you turn it on, and both need administrator access.
- **Made for a second monitor.** It opens full screen where you left it, returns there after sleep, and minimizes with a
  click or `Ctrl+M`. It stays out of the taskbar: the small icon next to the clock shows and hides it.
- **Works with what it finds.** A machine without a sensor simply does not show that reading. If your board has no names
  for its fan connectors, open **Cooling** and click a name to change it.
- **Tells you about new versions.** When it opens, it asks GitHub for the latest version number and shows a link if there is
  a newer one. It never downloads anything by itself, and you can turn the check off in the settings.
- **Private.** No account and no telemetry. Apart from that check, the game pictures and the lyrics you turn on, the only network traffic is a ping to your own router.
- **English and Romanian.**

| Processor | Motherboard | Storage |
| --- | --- | --- |
| ![Processor](docs/screenshots/processor.png) | ![Motherboard](docs/screenshots/motherboard.png) | ![Storage](docs/screenshots/storage.png) |
| **Launch** | **Settings** | **Everything on one screen** |
| ![Launch screen](docs/screenshots/launch.png) | ![Settings](docs/screenshots/settings.png) | ![Everything on one screen](docs/screenshots/everything.png) |

| With music | The whole screen, spectrum | The whole screen, needles |
| --- | --- | --- |
| ![The song with its lyrics and a meter](docs/screenshots/music.png) | ![A player above a fluorescent spectrum](docs/screenshots/player.png) | ![A player above two needles](docs/screenshots/player-needles.png) |

![Palettes](docs/screenshots/palettes.png)

## Install

Download from [Releases](https://github.com/adriancodre/systemlens/releases):

- **Setup** installs to Program Files and can start with Windows with access to all sensors.
- **Portable** is a single file that needs no installation.

You need Windows 10 (1809) or 11, 64-bit, and the
[WebView2 runtime](https://developer.microsoft.com/microsoft-edge/webview2/), which Windows 11 already has. The files are
not signed, so SmartScreen may ask for confirmation the first time.

## Which readings need what

| Reading | Normal start | Administrator and PawnIO |
| --- | :---: | :---: |
| Load, clock, memory, programs, network, drive speed | ✓ | ✓ |
| Graphics card sensors (AMD, NVIDIA, Intel) | ✓ | ✓ |
| NVMe temperature, wear and lifetime writes | ✓ | ✓ |
| Processor temperature, power and voltage | | ✓ |
| Motherboard temperatures, voltages and case fans | | ✓ |
| SMART details for SATA drives, memory module temperature | | ✓ |

Windows only lets a driver read the last three. SystemLens uses [PawnIO](https://pawnio.eu/), which you install
separately. Then choose **Restart with full sensors** in the app.

Sensors come from [LibreHardwareMonitor](https://github.com/LibreHardwareMonitor/LibreHardwareMonitor), so the range of
supported boards, processors and cards is the same.

## Keyboard

| Key | Action |
| --- | --- |
| `F11` | Full screen or window |
| `Ctrl+M` | Minimize |
| `Ctrl+,` | Settings |
| `Esc` | Back to the dashboard |

## A sensor is missing or wrong

Run this in the folder that holds `SystemLens.exe`, as administrator, and attach the file to an
[issue](https://github.com/adriancodre/systemlens/issues):

```
SystemLens.exe --report sensors.json
```

The report leaves out the computer name, network details and running programs. It does contain drive letters and volume
names.

## Build

With the .NET 10 SDK:

```
dotnet run --project src/SystemLens
```

`tools/package.ps1` builds the portable copy, and the installer when Inno Setup 6 is present.

The interface is plain HTML, CSS and JavaScript in `src/SystemLens/ui`, with no build step. Serve that folder with any
static web server to work on it with made-up data; add `?demo=laptop` for a machine with few sensors. To add a language,
copy `js/lang-ro.js` and register it in `js/util.js` and `js/settings.js`.

## License

[MIT](LICENSE). Third-party components are listed in [THIRD-PARTY.md](THIRD-PARTY.md). SystemLens is not affiliated with Spotify,
TIDAL, Steam or any other company named here.
