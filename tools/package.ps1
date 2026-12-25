# Builds the installer and the portable copy into artifacts\. Needs the .NET 10 SDK; Inno Setup 6 for the installer.
param([string]$Dotnet = 'dotnet')
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot; $project = "$root\src\SystemLens\SystemLens.csproj"; $out = "$root\artifacts"
$version = ([xml](Get-Content $project)).SelectSingleNode('//Version').InnerText
if (Test-Path $out) { Remove-Item $out -Recurse -Force }

& $Dotnet publish $project -c Release --self-contained -p:PublishReadyToRun=true -o "$out\app" --nologo -v q
if ($LASTEXITCODE) { throw 'publish failed' }
& $Dotnet publish $project -c Release --self-contained -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true -p:EnableCompressionInSingleFile=true -o "$out\portable" --nologo -v q
if ($LASTEXITCODE) { throw 'portable publish failed' }
Compress-Archive "$out\portable\SystemLens.exe", "$root\LICENSE", "$root\THIRD-PARTY.md" "$out\SystemLens-$version-portable-x64.zip"

$iscc = @("$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe", "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if ($iscc) { & $iscc /Qp "/DAppVersion=$version" "/DSourceDir=$out\app" "/O$out" "$root\installer\SystemLens.iss"; if ($LASTEXITCODE) { throw 'installer failed' } }
else { Write-Warning 'Inno Setup 6 was not found, so only the portable copy was built.' }
Get-ChildItem $out -File | ForEach-Object { '{0}  {1}  {2:n1} MB' -f (Get-FileHash $_.FullName).Hash.ToLower(), $_.Name, ($_.Length / 1MB) }
