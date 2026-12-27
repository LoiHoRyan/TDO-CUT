param(
  [switch]$SkipFrontendBuild,
  [switch]$RequireInstallerCompiler,
  [switch]$FullOffline,
  [string]$Version,
  [string]$ReleaseNotesEn = '',
  [string]$ReleaseNotesVi = ''
)

$ErrorActionPreference = 'Stop'
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location $RepoRoot

$PkgJson = Get-Content -Path (Join-Path $RepoRoot 'package.json') -Raw | ConvertFrom-Json
$AppVersion = if (-not [string]::IsNullOrWhiteSpace($Version)) {
  $Version.Trim().TrimStart('v')
} elseif ($PkgJson.version) {
  [string]$PkgJson.version
} else {
  '1.0.0'
}

$StageDir = Join-Path $RepoRoot 'dist-desktop'
$ReleaseDir = Join-Path $RepoRoot 'release'
$IssScript = Join-Path $RepoRoot 'scripts\installer\tdocut-setup.iss'

# Add freshly installed CMake & WinLibs GCC/MinGW tools into PATH for this session
$ExtraToolDirs = @('C:\Program Files\CMake\bin')
$WinLibsRoots = Get-ChildItem -Path (Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Packages') -Filter 'BrechtSanders.WinLibs*' -Directory -ErrorAction SilentlyContinue
foreach ($pkgDir in $WinLibsRoots) {
  $mingwBin = Get-ChildItem -Path $pkgDir.FullName -Filter 'g++.exe' -Recurse -File -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty DirectoryName
  if ($mingwBin) { $ExtraToolDirs += $mingwBin }
}
foreach ($d in $ExtraToolDirs) {
  if ((Test-Path $d) -and ($env:PATH -notlike "*$d*")) {
    $env:PATH = "$d;$env:PATH"
  }
}

Write-Host "=== TDOCUT Studio v$AppVersion Full Standalone Windows Release Packaging ===" -ForegroundColor Cyan

# 1. Build Frontend Vite Bundle
if (-not $SkipFrontendBuild) {
  Write-Host '[1/6] Building Frontend (npm run build)...' -ForegroundColor Yellow
  npm run build
  if ($LASTEXITCODE -ne 0) { throw "Vite frontend build failed with exit code $LASTEXITCODE" }
}

# 2. Build Native C++20 Engine DLL + CTest (stage to ASCII temp path if repo path contains non-ASCII characters)
$CmakeCmd = Get-Command cmake -ErrorAction SilentlyContinue
$GxxCmd = Get-Command g++ -ErrorAction SilentlyContinue
$ClCmd = Get-Command cl -ErrorAction SilentlyContinue
$BuiltCppDll = $null
if ($CmakeCmd -and ($GxxCmd -or $ClCmd)) {
  Write-Host '[2/6] Building Native C++20 Core Engine DLL...' -ForegroundColor Yellow
  $CppSrcTemp = Join-Path $env:TEMP 'tdocut-cpp-src'
  $CppBuildDir = Join-Path $env:TEMP 'tdocut-cpp-build'
  if (Test-Path $CppSrcTemp) { Remove-Item -Path $CppSrcTemp -Recurse -Force }
  if (Test-Path $CppBuildDir) { Remove-Item -Path $CppBuildDir -Recurse -Force }
  New-Item -ItemType Directory -Path $CppSrcTemp -Force | Out-Null
  Copy-Item -Path (Join-Path $RepoRoot 'native\cpp\*') -Destination $CppSrcTemp -Exclude 'build' -Recurse -Force

  if ($GxxCmd -and -not $ClCmd) {
    $MakeCmd = Get-Command mingw32-make -ErrorAction SilentlyContinue
    if ($MakeCmd) {
      cmake -S $CppSrcTemp -B $CppBuildDir -G "MinGW Makefiles" -DCMAKE_BUILD_TYPE=Release
    } else {
      cmake -S $CppSrcTemp -B $CppBuildDir -DCMAKE_BUILD_TYPE=Release
    }
  } else {
    cmake -S $CppSrcTemp -B $CppBuildDir -DCMAKE_BUILD_TYPE=Release
  }
  if ($LASTEXITCODE -ne 0) { throw "CMake configure failed with exit code $LASTEXITCODE" }
  cmake --build $CppBuildDir --config Release --parallel
  if ($LASTEXITCODE -ne 0) { throw "CMake build failed with exit code $LASTEXITCODE" }
  ctest --test-dir $CppBuildDir --build-config Release --output-on-failure
  if ($LASTEXITCODE -ne 0) { throw "C++20 CTest suite failed with exit code $LASTEXITCODE" }

  $FoundDll = @(
    (Join-Path $CppBuildDir 'tdocut_core_engine.dll'),
    (Join-Path $CppBuildDir 'Release\tdocut_core_engine.dll'),
    (Join-Path $CppBuildDir 'libtdocut_core_engine.dll')
  ) | Where-Object { Test-Path $_ } | Select-Object -First 1
  if (-not $FoundDll) { throw 'tdocut_core_engine.dll was not produced by CMake build.' }

  $LocalCppBuild = Join-Path $RepoRoot 'native\cpp\build'
  New-Item -ItemType Directory -Path $LocalCppBuild -Force | Out-Null
  $BuiltCppDll = Join-Path $LocalCppBuild 'tdocut_core_engine.dll'
  Copy-Item -Path $FoundDll -Destination $BuiltCppDll -Force
} else {
  Write-Host '[2/6] Skipping C++20 DLL build (cmake or C++ compiler missing).' -ForegroundColor DarkYellow
}

# 3. Publish Self-Contained Native C# Host Bridge (win-x64, zero .NET install needed for user)
Write-Host '[3/6] Publishing Self-Contained Native C# Host Bridge (win-x64)...' -ForegroundColor Yellow
if (Test-Path $StageDir) {
  Remove-Item -Path $StageDir -Recurse -Force
}
New-Item -ItemType Directory -Path $StageDir -Force | Out-Null

dotnet publish 'native\csharp\TdoCutHost.csproj' -c Release -r win-x64 --self-contained true -o $StageDir
if ($LASTEXITCODE -ne 0) { throw "dotnet publish failed with exit code $LASTEXITCODE" }

# 4. Stage Frontend, Native C++ DLL, Bundled Node Runtime + Production Server, FFmpeg, Python, and Legal Files
Write-Host '[4/6] Staging standalone runtime assets (dist, server.mjs + deps, node.exe, ffmpeg, python, C++ DLL)...' -ForegroundColor Yellow
Copy-Item -Path (Join-Path $RepoRoot 'dist') -Destination (Join-Path $StageDir 'dist') -Recurse -Force
Copy-Item -Path (Join-Path $RepoRoot 'python_src') -Destination (Join-Path $StageDir 'python_src') -Recurse -Force
foreach ($relFile in @('EULA.txt', 'THIRD_PARTY_LICENSES.txt', 'public\favicon.ico', 'native\csharp\app.ico')) {
  Copy-Item -Path (Join-Path $RepoRoot $relFile) -Destination $StageDir -Force
}

$CppDllCandidates = @(
  (Join-Path $RepoRoot 'native\cpp\build\tdocut_core_engine.dll'),
  (Join-Path $RepoRoot 'native\cpp\build\Release\tdocut_core_engine.dll'),
  (Join-Path $RepoRoot 'native\cpp\build\libtdocut_core_engine.dll')
) | Where-Object { Test-Path $_ }
if ($CppDllCandidates) {
  Copy-Item -Path ($CppDllCandidates | Select-Object -First 1) -Destination (Join-Path $StageDir 'tdocut_core_engine.dll') -Force
}

# Bundle standalone Node.js runtime + production server.mjs
$RuntimeDir = Join-Path $StageDir 'runtime'
New-Item -ItemType Directory -Path $RuntimeDir -Force | Out-Null
$NodeExe = (Get-Command node).Source
Copy-Item -Path $NodeExe -Destination (Join-Path $RuntimeDir 'node.exe') -Force

$BundleOut = Join-Path $StageDir 'server.mjs'
npx esbuild server.ts --bundle --platform=node --format=esm --packages=external --outfile="$BundleOut"
if ($LASTEXITCODE -ne 0) { throw "esbuild desktop server bundle failed with exit code $LASTEXITCODE" }

$RuntimeDepNames = @('better-auth', 'dotenv', 'express', 'express-rate-limit', 'msedge-tts', 'nodemailer', 'pg')
$RuntimeDeps = [ordered]@{}
foreach ($depName in $RuntimeDepNames) {
  $depVer = $PkgJson.dependencies.$depName
  if ($depVer) { $RuntimeDeps[$depName] = [string]$depVer }
}
$RuntimePkg = @{
  name = 'tdocut-desktop-server'
  private = $true
  version = $AppVersion
  type = 'module'
  dependencies = $RuntimeDeps
} | ConvertTo-Json -Depth 4
Set-Content -Path (Join-Path $StageDir 'package.json') -Value $RuntimePkg -Encoding UTF8

Push-Location $StageDir
try {
  npm install --omit=dev --no-audit --no-fund --prefer-offline
  if ($LASTEXITCODE -ne 0) { throw "Production runtime npm install failed with exit code $LASTEXITCODE" }
} finally {
  Pop-Location
}

# Bundle FFmpeg & FFprobe executables + standalone Python stdlib runtime
# In Slim mode (default, CapCut-style), heavy FFmpeg + Python go into release/TDOCUT-Engine-Pack-win-x64.zip
# so TDOCUT_Setup.exe stays lightweight (~65-75 MB) while auto-fetching tools in background on first launch.
$EngineStageDir = Join-Path $RepoRoot 'dist-engine-pack'
if (Test-Path $EngineStageDir) {
  Remove-Item -Path $EngineStageDir -Recurse -Force
}
New-Item -ItemType Directory -Path $EngineStageDir -Force | Out-Null

$PackBinDir = Join-Path $EngineStageDir 'bin'
New-Item -ItemType Directory -Path $PackBinDir -Force | Out-Null
$FfmpegCmd = Get-Command ffmpeg -ErrorAction SilentlyContinue
if ($FfmpegCmd) { Copy-Item -Path $FfmpegCmd.Source -Destination (Join-Path $PackBinDir 'ffmpeg.exe') -Force }
$FfprobeCmd = Get-Command ffprobe -ErrorAction SilentlyContinue
if ($FfprobeCmd) { Copy-Item -Path $FfprobeCmd.Source -Destination (Join-Path $PackBinDir 'ffprobe.exe') -Force }

$PythonCmd = Get-Command python -ErrorAction SilentlyContinue
if ($PythonCmd) {
  $PyRoot = Split-Path $PythonCmd.Source -Parent
  $PackPyDir = Join-Path $EngineStageDir 'python'
  New-Item -ItemType Directory -Path $PackPyDir -Force | Out-Null
  foreach ($pyRootFile in Get-ChildItem -Path $PyRoot -File | Where-Object { $_.Extension -in '.exe','.dll','.cat' -and $_.Name -match '^python|^vcruntime' }) {
    Copy-Item -Path $pyRootFile.FullName -Destination $PackPyDir -Force
  }
  foreach ($sub in @('DLLs', 'Lib')) {
    $srcSub = Join-Path $PyRoot $sub
    $dstSub = Join-Path $PackPyDir $sub
    if (Test-Path $srcSub) {
      $null = robocopy $srcSub $dstSub /E /XD site-packages test idlelib tkinter turtledemo __pycache__ /XF *.pyc *.pyo /NFL /NDL /NJH /NJS /nc /ns /np
      if ($LASTEXITCODE -ge 8) { throw "robocopy python/$sub failed with code $LASTEXITCODE" }
      $global:LASTEXITCODE = 0
    }
  }
}

New-Item -ItemType Directory -Path $ReleaseDir -Force | Out-Null
$EnginePackZip = Join-Path $ReleaseDir 'TDOCUT-Engine-Pack-win-x64.zip'
if (Test-Path $EnginePackZip) { Remove-Item -Path $EnginePackZip -Force }
Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::CreateFromDirectory($EngineStageDir, $EnginePackZip, [System.IO.Compression.CompressionLevel]::Optimal, $false)
$EnginePackInfo = Get-Item $EnginePackZip
$EnginePackSha = (Get-FileHash -Path $EnginePackZip -Algorithm SHA256).Hash.ToLowerInvariant()
Write-Host ("SUCCESS: Built on-demand engine pack -> {0} ({1:N2} MB)" -f $EnginePackInfo.FullName, ($EnginePackInfo.Length / 1MB)) -ForegroundColor Green

if ($FullOffline) {
  Copy-Item -Path $PackBinDir -Destination (Join-Path $StageDir 'bin') -Recurse -Force
  if (Test-Path (Join-Path $EngineStageDir 'python')) {
    Copy-Item -Path (Join-Path $EngineStageDir 'python') -Destination (Join-Path $StageDir 'python') -Recurse -Force
  }
} else {
  # Strip unused .NET localization satellite folders (keep English fallback & Vietnamese if present)
  foreach ($unusedCulture in @('cs','de','es','fr','it','ja','ko','pl','pt-BR','ru','tr','zh-Hans','zh-Hant')) {
    $cultureDir = Join-Path $StageDir $unusedCulture
    if (Test-Path $cultureDir) { Remove-Item -Path $cultureDir -Recurse -Force }
  }
}
if (Test-Path $EngineStageDir) {
  Remove-Item -Path $EngineStageDir -Recurse -Force
}

$LauncherBat = @'
@echo off
setlocal
set "TDOCUT_APP_DIR=%~dp0"
set "TDOCUT_DESKTOP_MODE=1"
"%TDOCUT_APP_DIR%TdoCutHost.exe" --desktop-paths >nul 2>nul
"%TDOCUT_APP_DIR%TdoCutHost.exe" --launch %*
'@
Set-Content -Path (Join-Path $StageDir 'TDOCUT.cmd') -Value $LauncherBat -Encoding ASCII

# 5. Locate Inno Setup 6 (ISCC.exe)
New-Item -ItemType Directory -Path $ReleaseDir -Force | Out-Null
$LocalAppDataDir = [Environment]::GetFolderPath('LocalApplicationData')
$CandidateIscc = New-Object System.Collections.Generic.List[string]
foreach ($cmdName in @('ISCC.exe', 'iscc')) {
  $cmdInfo = Get-Command $cmdName -ErrorAction SilentlyContinue
  if ($cmdInfo -and $cmdInfo.Source) { $CandidateIscc.Add($cmdInfo.Source) }
}
if ($LocalAppDataDir) { $CandidateIscc.Add((Join-Path $LocalAppDataDir 'Programs\Inno Setup 6\ISCC.exe')) }
if ($env:LOCALAPPDATA) { $CandidateIscc.Add((Join-Path $env:LOCALAPPDATA 'Programs\Inno Setup 6\ISCC.exe')) }
$CandidateIscc.Add('C:\Program Files (x86)\Inno Setup 6\ISCC.exe')
$CandidateIscc.Add('C:\Program Files\Inno Setup 6\ISCC.exe')

$IsccExe = $null
foreach ($candPath in $CandidateIscc) {
  if (-not [string]::IsNullOrWhiteSpace($candPath) -and (Test-Path -LiteralPath $candPath)) {
    $IsccExe = $candPath
    break
  }
}

if (-not $IsccExe) {
  Write-Host '[5/6] MISSING TOOL: Inno Setup 6 (ISCC.exe) is not installed.' -ForegroundColor Red
  Write-Host '  -> Install with: winget install JRSoftware.InnoSetup' -ForegroundColor Yellow
  if ($RequireInstallerCompiler) { exit 2 }
  exit 0
}

# 6. Compile release/TDOCUT_Setup.exe & generate SHA-256 latest.json manifest
Write-Host "[6/6] Compiling release\TDOCUT_Setup.exe (v$AppVersion) via $IsccExe..." -ForegroundColor Yellow
if ($FullOffline) {
  & $IsccExe "/DMyAppVersion=$AppVersion" $IssScript
} else {
  & $IsccExe "/DMyAppVersion=$AppVersion" "/DMyEnginePackSha=$EnginePackSha" $IssScript
}
if ($LASTEXITCODE -ne 0) { throw "ISCC failed with exit code $LASTEXITCODE" }

$ExeOutput = Join-Path $ReleaseDir 'TDOCUT_Setup.exe'
if (Test-Path $ExeOutput) {
  $Info = Get-Item $ExeOutput
  $Sha256Hash = (Get-FileHash -Path $ExeOutput -Algorithm SHA256).Hash.ToLowerInvariant()
  $LatestManifest = [ordered]@{
    version = $AppVersion
    installerName = 'TDOCUT_Setup.exe'
    downloadUrl = "https://github.com/LoiHoRyan/TDO-CUT/releases/download/v$AppVersion/TDOCUT_Setup.exe"
    sha256 = $Sha256Hash
    sizeBytes = $Info.Length
    publishedAt = (Get-Date).ToUniversalTime().ToString('o')
    enginePack = [ordered]@{
      fileName = 'TDOCUT-Engine-Pack-win-x64.zip'
      downloadUrl = "https://github.com/LoiHoRyan/TDO-CUT/releases/download/v$AppVersion/TDOCUT-Engine-Pack-win-x64.zip"
      sha256 = $EnginePackSha
      sizeBytes = $EnginePackInfo.Length
    }
  }
  if (-not [string]::IsNullOrWhiteSpace($ReleaseNotesEn)) {
    $LatestManifest['releaseNotesEn'] = $ReleaseNotesEn.Trim()
  }
  if (-not [string]::IsNullOrWhiteSpace($ReleaseNotesVi)) {
    $LatestManifest['releaseNotesVi'] = $ReleaseNotesVi.Trim()
  }
  $ManifestOut = Join-Path $ReleaseDir 'latest.json'
  Set-Content -Path $ManifestOut -Value ($LatestManifest | ConvertTo-Json -Depth 4) -Encoding UTF8
  Write-Host ("SUCCESS: Built standalone installer -> {0} ({1:N2} MB)" -f $Info.FullName, ($Info.Length / 1MB)) -ForegroundColor Green
  Write-Host ("SUCCESS: Generated release manifest -> {0} (sha256: {1})" -f $ManifestOut, $Sha256Hash) -ForegroundColor Green
} else {
  throw "Expected installer not found at $ExeOutput"
}
