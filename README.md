<p align="center"><img src="assets/systemlens-256.png" width="104" alt="SystemLens icon"></p>
<h1 align="center">SystemLens</h1>
<p align="center">A full-screen hardware dashboard for the monitor beside the one you work on.</p>

![SystemLens dashboard](docs/screenshots/dashboard.png)

SystemLens shows what a Windows PC is doing: processor, graphics, memory, drives, network, fans, voltages, programs and
system errors on one screen. The motherboard in the middle is drawn from what is actually fitted in the machine, and
each part lights up with its own load.

*The screenshots show a made-up computer.*

## Features

- **Everything on one screen.** Load per core, clocks, temperatures, power, video memory, read and write speed for every
  drive, download and upload, fan speeds, the busiest programs and the week's errors from the Windows log.
- **Click any section** for a full-size view with 15 minutes of history, lowest and highest values, and specifications.
- **Hide what you do not need.** The remaining sections rearrange themselves to fill the screen.
- **Twelve palettes,** from quiet titanium to lime, blaze orange and a light papaya, plus one you build yourself.
- **Made for a second monitor.** It opens full screen where you left it, returns there after sleep, and minimizes with a
  click or `Ctrl+M`.
- **Works with what it finds.** A machine without a sensor simply does not show that reading. If your board has no names
  for its fan connectors, open **Cooling** and click a name to change it.
- **Private.** No account and no telemetry. The only network traffic is a ping to your own router.
- **English and Romanian.**

| Processor | Motherboard | Storage |
| --- | --- | --- |
| ![Processor](docs/screenshots/processor.png) | ![Motherboard](docs/screenshots/motherboard.png) | ![Storage](docs/screenshots/storage.png) |
| **Launch** | **Settings** | **Fewer sections** |
| ![Launch screen](docs/screenshots/launch.png) | ![Settings](docs/screenshots/settings.png) | ![Fewer sections](docs/screenshots/fewer-sections.png) |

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

[MIT](LICENSE). Third-party components are listed in [THIRD-PARTY.md](THIRD-PARTY.md).
