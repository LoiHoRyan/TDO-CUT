import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { resolveInitialAppLanguage } from './timelineEngine';
import { resolveCloudApiUrl, setDesktopRuntimeCapabilities, TDOCUT_CLOUD_ORIGIN } from '../lib/apiBase';

const ROOT = process.cwd();

test('root EULA.txt and THIRD_PARTY_LICENSES.txt exist with required licenses', () => {
  const eulaPath = path.join(ROOT, 'EULA.txt');
  const licensesPath = path.join(ROOT, 'THIRD_PARTY_LICENSES.txt');
  assert.equal(fs.existsSync(eulaPath), true, 'Missing EULA.txt at repository root');
  assert.equal(fs.existsSync(licensesPath), true, 'Missing THIRD_PARTY_LICENSES.txt at repository root');

  const eula = fs.readFileSync(eulaPath, 'utf8');
  assert.match(eula, /END USER LICENSE AGREEMENT/i);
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
  assert.match(iss, /OutputBaseFilename=TDOCUT-Setup/);
  assert.match(iss, /DefaultDirName=\{autopf\}\\TDOCUT/);
  assert.match(iss, /LicenseFile=.*EULA\.txt/);
  assert.match(iss, /InfoAfterFile=.*THIRD_PARTY_LICENSES\.txt/);
  assert.match(iss, /Name:\s*"english"/);
  assert.match(iss, /Name:\s*"vietnamese"/);
  assert.match(iss, /Software\\Classes\\tdocut\\shell\\open\\command/);
  assert.match(iss, /\{localappdata\}\\TDOCUT\\UserData/);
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
