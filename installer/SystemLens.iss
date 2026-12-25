; SystemLens installer (Inno Setup 6). Built by tools/package.ps1, which passes AppVersion and SourceDir.
#ifndef AppVersion
  #error Build with tools\package.ps1.
#endif

[Setup]
AppId={{0C5E3B0E-6C8C-4B0B-9C39-6F5B0E6E7A41}
AppName=SystemLens
AppVersion={#AppVersion}
AppVerName=SystemLens {#AppVersion}
AppPublisher=SystemLens contributors
AppPublisherURL=https://github.com/adriancodre/systemlens
AppCopyright=Copyright (c) 2026 SystemLens contributors
VersionInfoVersion={#AppVersion}
; Always Program Files: SystemLens can start elevated at sign-in, so only administrators may replace its files.
DefaultDirName={autopf}\SystemLens
DisableDirPage=yes
DisableProgramGroupPage=yes
PrivilegesRequired=admin
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.17763
WizardStyle=modern
SetupIconFile=..\src\SystemLens\systemlens.ico
UninstallDisplayIcon={app}\SystemLens.exe
OutputBaseFilename=SystemLens-{#AppVersion}-setup-x64
Compression=lzma2/max
SolidCompression=yes
CloseApplications=yes
RestartApplications=no

[Tasks]
Name: autostart; Description: "Start with Windows, with access to all sensors"
Name: desktopicon; Description: "Create a desktop shortcut"; Flags: unchecked

[Files]
Source: "{#SourceDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\SystemLens"; Filename: "{app}\SystemLens.exe"
Name: "{autodesktop}\SystemLens"; Filename: "{app}\SystemLens.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\SystemLens.exe"; Parameters: "--autostart-task on"; Tasks: autostart; Flags: runhidden waituntilterminated
Filename: "{app}\SystemLens.exe"; Description: "Open SystemLens"; Flags: nowait postinstall skipifsilent

[UninstallRun]
Filename: "{sys}\taskkill.exe"; Parameters: "/F /IM SystemLens.exe"; Flags: runhidden; RunOnceId: "CloseApp"
Filename: "{sys}\schtasks.exe"; Parameters: "/Delete /TN SystemLens /F"; Flags: runhidden; RunOnceId: "RemoveTask"
