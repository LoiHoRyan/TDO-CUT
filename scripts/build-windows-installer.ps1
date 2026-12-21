param(
  [switch]$SkipFrontendBuild,
  [switch]$RequireInstallerCompiler
)

$ErrorActionPreference = 'Stop'
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location $RepoRoot

$StageDir = Join-Path $RepoRoot 'dist-desktop'
$ReleaseDir = Join-Path $RepoRoot 'release'
$IssScript = Join-Path $RepoRoot 'scripts\installer\tdocut-setup.iss'

Write-Host '=== TDOCUT Studio Windows Release Packaging ===' -ForegroundColor Cyan

# 1. Build Frontend Vite Bundle
if (-not $SkipFrontendBuild) {
  Write-Host '[1/5] Building Frontend (npm run build)...' -ForegroundColor Yellow
  npm run build
  if ($LASTEXITCODE -ne 0) { throw "Vite frontend build failed with exit code $LASTEXITCODE" }
}

# 2. Build Native C++20 Engine if CMake/Compiler available
$CmakeCmd = Get-Command cmake -ErrorAction SilentlyContinue
if ($CmakeCmd) {
  Write-Host '[2/5] Building Native C++20 Core Engine...' -ForegroundColor Yellow
  cmake -S native/cpp -B native/cpp/build -DCMAKE_BUILD_TYPE=Release
  if ($LASTEXITCODE -eq 0) {
    cmake --build native/cpp/build --config Release --parallel
  }
} else {
  Write-Host '[2/5] Skipping local C++20 build (cmake not installed on host; C# host runs managed fallback cleanly).' -ForegroundColor DarkYellow
}

# 3. Publish Native C# Host Bridge (Release)
Write-Host '[3/5] Publishing Native C# Host Bridge (Release)...' -ForegroundColor Yellow
if (Test-Path $StageDir) {
  Remove-Item -Path $StageDir -Recurse -Force
}
New-Item -ItemType Directory -Path $StageDir -Force | Out-Null

dotnet publish 'native\csharp\TdoCutHost.csproj' -c Release -o $StageDir
if ($LASTEXITCODE -ne 0) { throw "dotnet publish failed with exit code $LASTEXITCODE" }

# 4. Stage Runtime Assets, Python Engine, Legal Notices, and Launcher Wrapper
Write-Host '[4/5] Staging dist/, python_src/, legal files, and launcher...' -ForegroundColor Yellow
if (Test-Path (Join-Path $RepoRoot 'dist')) {
  Copy-Item -Path (Join-Path $RepoRoot 'dist') -Destination (Join-Path $StageDir 'dist') -Recurse -Force
}
if (Test-Path (Join-Path $RepoRoot 'python_src')) {
  Copy-Item -Path (Join-Path $RepoRoot 'python_src') -Destination (Join-Path $StageDir 'python_src') -Recurse -Force
}
foreach ($relFile in @('EULA.txt', 'THIRD_PARTY_LICENSES.txt', 'package.json', 'public\favicon.ico')) {
  $srcPath = Join-Path $RepoRoot $relFile
  if (Test-Path $srcPath) {
    Copy-Item -Path $srcPath -Destination $StageDir -Force
  }
}
$BundleOut = Join-Path $StageDir 'server.mjs'
npx esbuild server.ts --bundle --platform=node --format=esm --packages=external --outfile="$BundleOut"
if ($LASTEXITCODE -ne 0) { throw "esbuild desktop server bundle failed with exit code $LASTEXITCODE" }
if (Test-Path (Join-Path $RepoRoot 'native\cpp\build\Release\tdocut_core_engine.dll')) {
  Copy-Item -Path (Join-Path $RepoRoot 'native\cpp\build\Release\tdocut_core_engine.dll') -Destination $StageDir -Force
} elseif (Test-Path (Join-Path $RepoRoot 'native\cpp\build\tdocut_core_engine.dll')) {
  Copy-Item -Path (Join-Path $RepoRoot 'native\cpp\build\tdocut_core_engine.dll') -Destination $StageDir -Force
}

$LauncherBat = @'
@echo off
setlocal
set "TDOCUT_APP_DIR=%~dp0"
set "TDOCUT_DESKTOP_MODE=1"
if "%LOCALAPPDATA%" NEQ "" (
  set "WEBVIEW2_USER_DATA_FOLDER=%LOCALAPPDATA%\TDOCUT\UserData"
)
"%TDOCUT_APP_DIR%TdoCutHost.exe" --desktop-paths >nul 2>nul
"%TDOCUT_APP_DIR%TdoCutHost.exe" --launch %*
'@
Set-Content -Path (Join-Path $StageDir 'TDOCUT.cmd') -Value $LauncherBat -Encoding ASCII

# 5. Compile Inno Setup Installer -> release/TDOCUT-Setup.exe
New-Item -ItemType Directory -Path $ReleaseDir -Force | Out-Null
$IsccPaths = @(
  (Get-Command ISCC.exe -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -ErrorAction SilentlyContinue),
  (Get-Command iscc -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -ErrorAction SilentlyContinue),
  'C:\Program Files (x86)\Inno Setup 6\ISCC.exe',
  'C:\Program Files\Inno Setup 6\ISCC.exe',
  (Join-Path $env:LOCALAPPDATA 'Programs\Inno Setup 6\ISCC.exe')
) | Where-Object { $_ -and (Test-Path $_) }

$IsccExe = $IsccPaths | Select-Object -First 1
if (-not $IsccExe) {
  Write-Host '[5/5] MISSING TOOL: Inno Setup 6 (ISCC.exe) is not installed.' -ForegroundColor Red
  Write-Host '  -> Install with: winget install JRSoftware.InnoSetup' -ForegroundColor Yellow
  Write-Host '  -> Then run:     powershell -ExecutionPolicy Bypass -File scripts/build-windows-installer.ps1' -ForegroundColor Yellow
  Write-Host "  -> Release stage is ready at: $StageDir" -ForegroundColor Cyan
  if ($RequireInstallerCompiler) { exit 2 }
  exit 0
}

Write-Host "[5/5] Compiling Installer via $IsccExe..." -ForegroundColor Yellow
& $IsccExe $IssScript
if ($LASTEXITCODE -ne 0) { throw "ISCC failed with exit code $LASTEXITCODE" }

$ExeOutput = Join-Path $ReleaseDir 'TDOCUT-Setup.exe'
if (Test-Path $ExeOutput) {
  $Info = Get-Item $ExeOutput
  Write-Host ("SUCCESS: Built installer -> {0} ({1:N2} MB)" -f $Info.FullName, ($Info.Length / 1MB)) -ForegroundColor Green
} else {
  throw "Expected installer not found at $ExeOutput"
}
