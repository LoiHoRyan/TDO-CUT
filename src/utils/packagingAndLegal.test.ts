import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  allocateNonOverlappingTextTrackIndex,
  FACE_ICON_STICKERS,
  getEmojiAssetUrl,
  getFlagAssetUrl,
  NEON_SYMBOL_STICKERS,
  resolveInitialAppLanguage,
  TREND_EMOJI_STICKERS,
  WORLD_FLAG_STICKERS,
} from './timelineEngine';
import {
  FILTER_CATALOG,
  NEW_YORK_MORNING_IMG,
  SCENE_B_PREVIEW_IMG,
  TRANSITION_CATALOG,
  VISUAL_EFFECT_CATALOG,
} from './visualCatalog';
import { SFX_LIBRARY } from './webAudioSynthesizer';
import {
  isDesktopNativeHost,
  resolveCloudApiUrl,
  setDesktopRuntimeCapabilities,
  TDOCUT_CLOUD_ORIGIN,
} from '../lib/apiBase';
import {
  isSafeMediaUrl,
  isSampledCanvasFrameEmptyOrPitchBlack,
  probeBrowserVideoFile,
  resolvePlayableVideoImport,
  toSafeMediaUrl,
  toSafePlaybackUrl,
} from './videoCompat';
import { sanitizeSvgMarkup } from './motifRenderer';

const ROOT = process.cwd();

test('root LICENSE (MIT), EULA.txt, package.json and THIRD_PARTY_LICENSES.txt exist with required licenses', () => {
  const mitPath = path.join(ROOT, 'LICENSE');
  const pkgPath = path.join(ROOT, 'package.json');
  const eulaPath = path.join(ROOT, 'EULA.txt');
  const licensesPath = path.join(ROOT, 'THIRD_PARTY_LICENSES.txt');
  assert.equal(fs.existsSync(mitPath), true, 'Missing LICENSE at repository root');
  assert.equal(fs.existsSync(eulaPath), true, 'Missing EULA.txt at repository root');
  assert.equal(fs.existsSync(licensesPath), true, 'Missing THIRD_PARTY_LICENSES.txt at repository root');

  const mitText = fs.readFileSync(mitPath, 'utf8');
  assert.match(mitText, /MIT License/);
  assert.match(mitText, /Permission is hereby granted, free of charge/);

  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { license?: string };
  assert.equal(pkg.license, 'MIT');

  const eula = fs.readFileSync(eulaPath, 'utf8');
  assert.match(eula, /END USER LICENSE AGREEMENT/i);
  assert.match(eula, /MIT License/i);
  assert.match(eula, /%LocalAppData%\\TDOCUT\\UserData/i);
  assert.match(eula, /%UserProfile%\\Videos\\TDOCUT/i);

  const thirdParty = fs.readFileSync(licensesPath, 'utf8');
  for (const pkg of ['mp4-muxer', 'better-auth', 'FFmpeg', 'React']) {
    assert.match(thirdParty, new RegExp(pkg, 'i'), `Expected ${pkg} notice in THIRD_PARTY_LICENSES.txt`);
  }
});

test('Windows Inno Setup script and build script match TDOCUT installer requirements', () => {
  const issPath = path.join(ROOT, 'scripts', 'installer', 'tdocut-setup.iss');
  const islPath = path.join(ROOT, 'scripts', 'installer', 'Vietnamese.isl');
  const ps1Path = path.join(ROOT, 'scripts', 'build-windows-installer.ps1');

  assert.equal(fs.existsSync(issPath), true);
  assert.equal(fs.existsSync(islPath), true);
  assert.equal(fs.existsSync(ps1Path), true);

  const iss = fs.readFileSync(issPath, 'utf8');
  assert.match(iss, /OutputBaseFilename=TDOCUT_Setup/);
  assert.match(iss, /DefaultDirName=\{autopf\}\\TDOCUT/);
  assert.match(iss, /LicenseFile=.*EULA\.txt/);
  assert.match(iss, /InfoAfterFile=.*THIRD_PARTY_LICENSES\.txt/);
  assert.match(iss, /WizardImageFile=wizard-large\.bmp/);
  assert.doesNotMatch(iss, /WizardSmallImageFile=/);
  assert.match(iss, /UninstallDisplayName=TDOCUT Studio/);
  assert.match(iss, /VersionInfoProductName=TDOCUT Studio/);
  assert.match(iss, /PrivilegesRequired=lowest/);
  assert.match(iss, /Name:\s*"english"/);
  assert.match(iss, /Name:\s*"vietnamese"/);
  assert.match(iss, /Software\\Classes\\tdocut\\shell\\open\\command/);
  assert.match(iss, /\{localappdata\}\\TDOCUT\\UserData/);
  assert.match(iss, /https:\/\/tdocut\.vercel\.app|#MyAppURL/);
  assert.match(iss, /#ifndef MyAppVersion/);

  const ps1Src = fs.readFileSync(ps1Path, 'utf8');
  assert.match(ps1Src, /express-rate-limit/);
  assert.match(ps1Src, /\/DMyAppVersion=\$AppVersion/);
  assert.match(ps1Src, /latest\.json/);
  assert.match(ps1Src, /Get-FileHash\s+-Path\s+\$ExeOutput\s+-Algorithm\s+SHA256/);

  const isl = fs.readFileSync(islPath, 'utf8');
  assert.match(isl, /UninstallAppTitle=Gỡ cài đặt %1/);
  assert.match(isl, /UninstallProgram=Gỡ cài đặt %1/);

  const settingsModalSrc = fs.readFileSync(path.join(ROOT, 'src', 'components', 'HomeLauncherAndModals.tsx'), 'utf8');
  assert.match(settingsModalSrc, /https:\/\/tdocut\.vercel\.app/);

  const authViewsSrc = fs.readFileSync(path.join(ROOT, 'src', 'components', 'AuthViews.tsx'), 'utf8');
  const firstEarlyReturnIdx = authViewsSrc.indexOf('if (!isOpen) return null;');
  const escapeEffectIdx = authViewsSrc.indexOf("e.key === 'Escape'");
  assert.ok(firstEarlyReturnIdx > 0 && escapeEffectIdx > 0 && escapeEffectIdx < firstEarlyReturnIdx);

  const serverSrc2 = fs.readFileSync(path.join(ROOT, 'server.ts'), 'utf8');
  assert.match(serverSrc2, /yuvj420p/);
  assert.match(serverSrc2, /new Set\(\['h264', 'vp8', 'vp9', 'av1'\]\)/);
  assert.equal(typeof probeBrowserVideoFile, 'function');
  assert.equal(typeof resolvePlayableVideoImport, 'function');

  const exportModalSrc = fs.readFileSync(path.join(ROOT, 'src', 'components', 'ExportVideoModal.tsx'), 'utf8');
  const cancelRenderMatches = exportModalSrc.match(/onClick=\{handleCancelExport\}/g) || [];
  assert.equal(cancelRenderMatches.length, 2, 'ExportVideoModal should not have duplicate Cancel buttons in progress row + footer');

  const ciYmlSrc = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'ci.yml'), 'utf8');
  assert.match(ciYmlSrc, /permissions:\s*\r?\n\s*contents:\s*read/);
  assert.doesNotMatch(serverSrc2, /\bexecSync\(/);
  assert.match(serverSrc2, /express-rate-limit/);
  assert.match(serverSrc2, /resolveContainedFilePath/);
  const aiProxySrc = fs.readFileSync(path.join(ROOT, 'api', 'ai-proxy.ts'), 'utf8');
  assert.match(aiProxySrc, /ALLOWED_OPENAI_CHAT_BASES/);
  assert.match(aiProxySrc, /resolveAllowlistedAiChatBase/);

  assert.equal(isSafeMediaUrl('blob:https://tdocut.vercel.app/123'), true);
  assert.equal(isSafeMediaUrl('javascript:alert(1)'), false);
  assert.equal(toSafePlaybackUrl('blob:https://tdocut.vercel.app/123'), 'blob:https://tdocut.vercel.app/123');
  assert.equal(toSafePlaybackUrl('data:image/png;base64,AAA='), '');
  assert.equal(toSafeMediaUrl('blob:https://tdocut.vercel.app/123'), 'blob:https://tdocut.vercel.app/123');
  assert.equal(toSafeMediaUrl('data:image/png;base64,abc=='), 'data:image/png;base64,abc==');
  assert.equal(toSafeMediaUrl('javascript:alert(1)'), '');
  assert.equal(toSafeMediaUrl('data:text/html,<script>alert(1)</script>'), '');
  assert.equal(toSafeMediaUrl('//evil.example.com/a.mp4'), '');

  const sanitizedSvg = sanitizeSvgMarkup('<svg onclick="alert(1)"><scr<script>x</script>ipt><rect /></svg>');
  assert.equal(sanitizedSvg.toLowerCase().includes('<script'), false);
  assert.equal(sanitizedSvg.toLowerCase().includes('onclick'), false);
});

test('desktop host project configures WinExe + WebView2 on Windows and preserves Linux CI Exe', () => {
  const csproj = fs.readFileSync(path.join(ROOT, 'native', 'csharp', 'TdoCutHost.csproj'), 'utf8');
  assert.match(csproj, /<OutputType>WinExe<\/OutputType>/);
  assert.match(csproj, /<TargetFramework>net11\.0-windows<\/TargetFramework>/);
  assert.match(csproj, /Microsoft\.Web\.WebView2/);
  assert.match(csproj, /<OutputType>Exe<\/OutputType>/);
  assert.match(csproj, /<TargetFramework>net11\.0<\/TargetFramework>/);

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '1.0.0');
});

test('resolveCloudApiUrl routes cloud APIs to Vercel only when Desktop shell has no local DB', () => {
  const prevWin = (globalThis as any).window;
  try {
    (globalThis as any).window = {
      __TDOCUT_DESKTOP__: true,
      location: { origin: 'http://127.0.0.1:41234' },
    };
    setDesktopRuntimeCapabilities({ isDesktopApp: true, hasLocalDatabase: false });

    assert.equal(resolveCloudApiUrl('/api/projects'), `${TDOCUT_CLOUD_ORIGIN}/api/projects`);
    assert.equal(resolveCloudApiUrl('/api/auth/get-session'), `${TDOCUT_CLOUD_ORIGIN}/api/auth/get-session`);
    assert.equal(resolveCloudApiUrl('/api/health'), '/api/health');
    assert.equal(resolveCloudApiUrl('/api/local/scene-cut'), '/api/local/scene-cut');

    setDesktopRuntimeCapabilities({ isDesktopApp: true, hasLocalDatabase: true });
    assert.equal(resolveCloudApiUrl('/api/projects'), '/api/projects');
  } finally {
    setDesktopRuntimeCapabilities({ isDesktopApp: false, hasLocalDatabase: false });
    if (prevWin === undefined) {
      delete (globalThis as any).window;
    } else {
      (globalThis as any).window = prevWin;
    }
  }
});

test('resolveInitialAppLanguage defaults to English internationally and auto-detects Vietnamese', () => {
  const originalDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  try {
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { language: 'en-US', languages: ['en-US'] },
    });
    assert.equal(resolveInitialAppLanguage(), 'en');

    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { language: 'ja-JP', languages: ['ja-JP'] },
    });
    assert.equal(resolveInitialAppLanguage(), 'en');

    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { language: 'vi-VN', languages: ['vi-VN'] },
    });
    assert.equal(resolveInitialAppLanguage(), 'vi');
  } finally {
    if (originalDescriptor) {
      Object.defineProperty(globalThis, 'navigator', originalDescriptor);
    }
  }
});

test('isDesktopNativeHost checks real C# WebView2 host bridges and separates them from plain browser', () => {
  const prevWin = (globalThis as any).window;
  try {
    (globalThis as any).window = { location: { origin: 'http://localhost:3000' } };
    assert.equal(isDesktopNativeHost(), false);

    (globalThis as any).window = { __TDOCUT_DESKTOP__: true };
    assert.equal(isDesktopNativeHost(), true);

    (globalThis as any).window = {
      chrome: { webview: { postMessage: () => {} } },
    };
    assert.equal(isDesktopNativeHost(), true);
  } finally {
    if (prevWin === undefined) {
      delete (globalThis as any).window;
    } else {
      (globalThis as any).window = prevWin;
    }
  }
});

test('isSampledCanvasFrameEmptyOrPitchBlack distinguishes undecoded black video frames from valid video frames', () => {
  const pitchBlack = new Uint8ClampedArray(64);
  for (let i = 0; i < pitchBlack.length; i += 4) {
    pitchBlack[i] = 0;
    pitchBlack[i + 1] = 0;
    pitchBlack[i + 2] = 0;
    pitchBlack[i + 3] = 255;
  }
  assert.equal(isSampledCanvasFrameEmptyOrPitchBlack(pitchBlack), true);

  const visibleFrame = new Uint8ClampedArray(64);
  for (let i = 0; i < visibleFrame.length; i += 4) {
    visibleFrame[i] = 48;
    visibleFrame[i + 1] = 120;
    visibleFrame[i + 2] = 200;
    visibleFrame[i + 3] = 255;
  }
  assert.equal(isSampledCanvasFrameEmptyOrPitchBlack(visibleFrame), false);
});

test('Desktop shell C# host and server.ts expose native export dialog, Open Folder, local projects mirror, and HEVC compat transcode', () => {
  const serverSrc = fs.readFileSync(path.join(ROOT, 'server.ts'), 'utf8');
  assert.match(serverSrc, /\/api\/local\/transcode-compat/);
  assert.match(serverSrc, /\/api\/desktop\/projects\/save/);
  assert.match(serverSrc, /\/api\/desktop\/export-stream\/open/);
  assert.match(serverSrc, /\/api\/desktop\/export-save-file/);
  assert.match(serverSrc, /\/api\/desktop\/media\/put/);
  assert.match(serverSrc, /\/api\/desktop\/media\/get/);
  assert.match(serverSrc, /\/api\/desktop\/projects\/list/);

  const csWinSrc = fs.readFileSync(path.join(ROOT, 'native', 'csharp', 'Windows', 'DesktopShellApplication.cs'), 'utf8');
  assert.match(csWinSrc, /"pick-export-save-path"/);
  assert.match(csWinSrc, /"open-path-in-explorer"/);
  assert.match(csWinSrc, /"open-media-file"/);
  assert.match(csWinSrc, /IsPinchZoomEnabled\s*=\s*true/);
  assert.match(csWinSrc, /DownloadStarting/);
  assert.match(csWinSrc, /ZoomFactorChanged/);
  assert.match(csWinSrc, /SaveFileDialog/);

  const csBridgeSrc = fs.readFileSync(path.join(ROOT, 'native', 'csharp', 'DesktopPersistenceBridge.cs'), 'utf8');
  assert.match(csBridgeSrc, /47920/);
  assert.match(csBridgeSrc, /MinimumDesktopBridgeVersion/);

  const cssSrc = fs.readFileSync(path.join(ROOT, 'src', 'index.css'), 'utf8');
  assert.match(cssSrc, /::-ms-reveal/);

  // Ensure server.ts separates TDOCUT_DESKTOP_MODE from plain Windows browser dev
  assert.match(serverSrc, /isDesktopAppRuntime\s*=\s*process\.env\.TDOCUT_DESKTOP_MODE\s*===\s*'1'/);
  assert.match(serverSrc, /isDesktopApp:\s*desktopPaths\.isDesktopApp/);
});

test('allocateNonOverlappingTextTrackIndex pushes overlapping text clips onto fresh stacked text tracks', () => {
  const existing = [
    { id: 't1', name: 'Text 1', filePath: '', trackIndex: 2, startTime: 0, duration: 4.5, sourceIn: 0, speed: 1, volume: 100, flipH: false, cropRatio: 1, colorHex: '#A45A49' },
    { id: 't2', name: 'Text 2', filePath: '', trackIndex: 6, startTime: 1, duration: 4.0, sourceIn: 0, speed: 1, volume: 100, flipH: false, cropRatio: 1, colorHex: '#A45A49' },
  ];
  assert.equal(allocateNonOverlappingTextTrackIndex(existing, 2.0, 3.0, 2), 8);
  assert.equal(allocateNonOverlappingTextTrackIndex(existing, 6.0, 3.0, 2), 2);
});

test('UI dropdowns, Admin access guard, and backend security regressions stay hardened', () => {
  const titleBarSrc = fs.readFileSync(path.join(ROOT, 'src', 'components', 'DesktopFramelessTitleBar.tsx'), 'utf8');
  assert.match(titleBarSrc, /data-testid="desktop-frameless-titlebar"[\s\S]*overflow-visible/);

  const adminViewSrc = fs.readFileSync(path.join(ROOT, 'src', 'components', 'AdminDashboardView.tsx'), 'utf8');
  assert.doesNotMatch(adminViewSrc, /className="[^"]*\$\{subText\}[^"]*"/);
  assert.match(adminViewSrc, /isAdmin:\s*isPendingOwnerHint/);

  const dbSrc = fs.readFileSync(path.join(ROOT, 'src', 'server', 'db.ts'), 'utf8');
  assert.match(dbSrc, /metadata\s*\)\?\.mediaCards|mediaCards[\s\S]*seenKeys\.add\(cardKey\)/);

  const serverSrc = fs.readFileSync(path.join(ROOT, 'server.ts'), 'utf8');
  assert.match(serverSrc, /resolveContainedDesktopExportPath/);
  assert.match(serverSrc, /isAllowedDesktopPathWithinRoots/);
  assert.match(serverSrc, /reapStaleDesktopExportStreams/);
  assert.match(serverSrc, /\/api\/desktop\/update\/check/);
  assert.match(serverSrc, /\/api\/desktop\/update\/download/);
  assert.match(serverSrc, /\/api\/desktop\/update\/install/);

  const desktopHostCs = fs.readFileSync(
    path.join(ROOT, 'native', 'csharp', 'Windows', 'DesktopShellApplication.cs'),
    'utf8'
  );
  assert.match(desktopHostCs, /case "launch-installer-update":/);
  assert.match(desktopHostCs, /\/SILENT \/CLOSEAPPLICATIONS \/RESTARTAPPLICATIONS/);
  assert.match(serverSrc, /desktopPaths\.isDesktopPersistent\s*\|\|\s*process\.platform\s*===\s*'win32'\s*\?\s*'127\.0\.0\.1'/);
});

test('all flags, face/trend/neon emojis, stock photos, .cube LUTs, and non-BGM SFX use real bundled files on disk', () => {
  assert.equal(NEW_YORK_MORNING_IMG, '/assets/filter-preview.jpg');
  assert.equal(SCENE_B_PREVIEW_IMG, '/assets/filter-preview-b.jpg');
  assert.equal(fs.existsSync(path.join(ROOT, 'public', NEW_YORK_MORNING_IMG.replace(/^\//, ''))), true);
  assert.equal(fs.existsSync(path.join(ROOT, 'public', SCENE_B_PREVIEW_IMG.replace(/^\//, ''))), true);

  for (let i = 1; i <= 24; i++) {
    const stockPath = path.join(ROOT, 'public', 'assets', 'stock', `stock_${String(i).padStart(2, '0')}.jpg`);
    assert.equal(fs.existsSync(stockPath), true, `Missing real stock photo: ${stockPath}`);
  }

  assert.ok(WORLD_FLAG_STICKERS.length >= 250, `Expected >=250 country flags, got ${WORLD_FLAG_STICKERS.length}`);
  for (const f of WORLD_FLAG_STICKERS) {
    const rel = (f.flagAssetUrl || getFlagAssetUrl(f.isoCode || f.icon)).replace(/^\//, '');
    assert.ok(rel.endsWith('.svg'), `Expected razor-sharp SVG flag asset for ${f.label}: ${rel}`);
    const abs = path.join(ROOT, 'public', rel);
    assert.equal(fs.existsSync(abs), true, `Missing real flag SVG for ${f.label}: ${abs}`);
  }

  const allEmojis = [...FACE_ICON_STICKERS, ...TREND_EMOJI_STICKERS, ...NEON_SYMBOL_STICKERS];
  assert.ok(allEmojis.length >= 300, `Expected >=300 full-color Noto emojis/symbols, got ${allEmojis.length}`);
  const seenUids = new Set<string>();
  for (const e of allEmojis) {
    assert.equal(seenUids.has(e.uid), false, `Duplicate sticker uid detected: ${e.uid}`);
    seenUids.add(e.uid);
    const rel = (e.emojiAssetUrl || getEmojiAssetUrl(e.icon) || '').replace(/^\//, '');
    assert.ok(rel.startsWith('assets/emojis/') && rel.endsWith('.svg'), `Expected SVG emoji asset for ${e.label}`);
    const abs = path.join(ROOT, 'public', rel);
    assert.equal(fs.existsSync(abs), true, `Missing real emoji SVG for ${e.label}: ${abs}`);
  }

  const lutFilters = FILTER_CATALOG.filter((f) => Boolean(f.lutUrl));
  assert.ok(lutFilters.length >= 50, `Expected >=50 real .cube LUT filters, got ${lutFilters.length}`);
  for (const lut of lutFilters) {
    const abs = path.join(ROOT, 'public', String(lut.lutUrl).replace(/^\//, ''));
    assert.equal(fs.existsSync(abs), true, `Missing real .cube LUT file: ${abs}`);
  }
  assert.ok(TRANSITION_CATALOG.length >= 550, `Expected >=550 expanded GLSL & studio transitions, got ${TRANSITION_CATALOG.length}`);
  assert.ok(VISUAL_EFFECT_CATALOG.length >= 200, `Expected >=200 expanded optical visual effects, got ${VISUAL_EFFECT_CATALOG.length}`);
  assert.equal(
    fs.existsSync(path.join(ROOT, 'public', 'assets', 'transitions', 'gl-transitions.min.json')),
    true,
    'Missing public/assets/transitions/gl-transitions.min.json'
  );

  const nonBgm = SFX_LIBRARY.filter((s) => s.subCat !== 'bgm');
  assert.ok(nonBgm.length >= 230, `Expected >=230 real .mp3 SFX assets, got ${nonBgm.length}`);
  for (const sfx of nonBgm) {
    assert.equal(sfx.isRealAudio, true, `Expected real audio for non-BGM SFX ${sfx.id}`);
    assert.ok(sfx.assetUrl && sfx.assetUrl.endsWith('.mp3'), `Expected .mp3 assetUrl for ${sfx.id}`);
    const abs = path.join(ROOT, 'public', sfx.assetUrl.replace(/^\//, ''));
    assert.equal(fs.existsSync(abs), true, `Missing SFX MP3 file on disk: ${abs}`);
  }
});
