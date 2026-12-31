import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  compareSemver,
  createDesktopReleaseManifest,
  isAllowedDesktopUpdateUrl,
  normalizeSemver,
  parseDesktopReleaseManifest,
  parseVerifiedAssetManifest,
  resolveTrustedDesktopUpdateUrl,
  sanitizeSafeInstallerFilename,
} from './desktopReleaseManifest';

test('normalizeSemver and compareSemver handle release and prerelease versions accurately', () => {
  assert.equal(normalizeSemver('v1.2.3'), '1.2.3');
  assert.equal(normalizeSemver('1.0.1-beta.2'), '1.0.1-beta.2');
  assert.equal(normalizeSemver('invalid'), null);

  assert.equal(compareSemver('1.0.1', '1.0.0'), 1);
  assert.equal(compareSemver('v1.10.0', '1.2.9'), 1);
  assert.equal(compareSemver('1.0.0', '1.0.0'), 0);
  assert.equal(compareSemver('1.0.0', '1.0.1'), -1);
  assert.equal(compareSemver('1.2.0', '1.2.0-rc.1'), 1);
  assert.equal(compareSemver('1.2.0-rc.2', '1.2.0-rc.1'), 1);
});

test('isAllowedDesktopUpdateUrl restricts downloads to HTTPS on trusted hosts', () => {
  assert.equal(
    isAllowedDesktopUpdateUrl('https://github.com/LoiHoRyan/TDO-CUT/releases/download/v1.0.1/TDOCUT_Setup.exe'),
    true
  );
  assert.equal(
    isAllowedDesktopUpdateUrl('https://objects.githubusercontent.com/github-production-release-asset/foo.exe'),
    true
  );
  assert.equal(isAllowedDesktopUpdateUrl('https://tdocut.vercel.app/downloads/TDOCUT_Setup.exe'), true);
  assert.equal(isAllowedDesktopUpdateUrl('http://github.com/LoiHoRyan/TDO-CUT/releases/latest'), false);
  assert.equal(isAllowedDesktopUpdateUrl('https://evil.example.com/TDOCUT_Setup.exe'), false);
  assert.equal(isAllowedDesktopUpdateUrl('https://user:pass@github.com/foo.exe'), false);
  assert.equal(isAllowedDesktopUpdateUrl('javascript:alert(1)'), false);
  assert.equal(
    resolveTrustedDesktopUpdateUrl('https://github.com/LoiHoRyan/TDO-CUT/releases/latest/download/latest.json'),
    'https://github.com/LoiHoRyan/TDO-CUT/releases/latest/download/latest.json'
  );
  assert.equal(
    resolveTrustedDesktopUpdateUrl('https://github.com/LoiHoRyan/TDO-CUT/../../evil/path'),
    null
  );
  assert.equal(resolveTrustedDesktopUpdateUrl('https://evil.example.com/latest.json'), null);
});

test('createDesktopReleaseManifest and parseDesktopReleaseManifest validate SHA-256 and installer filename', () => {
  const validHash = 'a'.repeat(64);
  const created = createDesktopReleaseManifest({
    version: '1.2.0',
    sha256: validHash.toUpperCase(),
    sizeBytes: 98765432,
    releaseNotesEn: 'Auto-update support',
    releaseNotesVi: 'Hỗ trợ tự động cập nhật',
  });
  assert.equal(created.version, '1.2.0');
  assert.equal(created.sha256, validHash);
  assert.equal(
    created.downloadUrl,
    'https://github.com/LoiHoRyan/TDO-CUT/releases/download/v1.2.0/TDOCUT_Setup.exe'
  );

  const parsed = parseDesktopReleaseManifest(created);
  assert.ok(parsed);
  assert.equal(parsed?.version, '1.2.0');
  assert.equal(parsed?.installerName, 'TDOCUT_Setup.exe');

  assert.equal(parseDesktopReleaseManifest({ ...created, sha256: 'short' }), null);
  assert.equal(parseDesktopReleaseManifest({ ...created, downloadUrl: 'https://bad.host/x.exe' }), null);
  assert.equal(sanitizeSafeInstallerFilename('../1.0.1'), 'TDOCUT_Setup_latest.exe');
  assert.equal(sanitizeSafeInstallerFilename('v1.0.2'), 'TDOCUT_Setup_1.0.2.exe');
});

test('parseVerifiedAssetManifest filters invalid digests, path traversals, and untrusted URLs', () => {
  const manifest = parseVerifiedAssetManifest({
    version: 1,
    assets: [
      {
        id: 'realesr-upscale',
        file: 'realesr-general-x4v3.onnx',
        bytes: 4866417,
        sha256: 'b'.repeat(64),
        license: 'BSD-3-Clause',
        downloadUrls: [
          'https://github.com/LoiHoRyan/TDO-CUT/releases/download/models-v1/realesr-general-x4v3.onnx',
          'http://insecure.example.com/bad.onnx',
        ],
      },
      {
        id: 'bad-traversal',
        file: '../evil.onnx',
        bytes: 100,
        sha256: 'c'.repeat(64),
        downloadUrls: ['https://github.com/LoiHoRyan/TDO-CUT/releases/download/models-v1/evil.onnx'],
      },
      {
        id: 'missing-hash',
        file: 'ok.onnx',
        bytes: 100,
        sha256: '',
        downloadUrls: ['https://github.com/LoiHoRyan/TDO-CUT/releases/download/models-v1/ok.onnx'],
      },
    ],
  });
  assert.ok(manifest);
  assert.equal(manifest?.assets.length, 1);
  assert.equal(manifest?.assets[0].id, 'realesr-upscale');
  assert.equal(manifest?.assets[0].downloadUrls.length, 1);
});

test('vercel.json rewrites /desktop-version.json to /api/health?desktop_manifest=1 before SPA fallback', () => {
  const vercelRaw = fs.readFileSync(path.join(process.cwd(), 'vercel.json'), 'utf8');
  const vercelCfg = JSON.parse(vercelRaw) as { rewrites?: Array<{ source: string; destination: string }> };
  const rewrites = vercelCfg.rewrites || [];
  const manifestIdx = rewrites.findIndex((r) => r.source === '/desktop-version.json');
  const spaIdx = rewrites.findIndex((r) => r.source === '/((?!api/).*)');
  assert.ok(manifestIdx >= 0, 'Expected /desktop-version.json rewrite in vercel.json');
  assert.ok(spaIdx > manifestIdx, 'Expected /desktop-version.json rewrite before SPA fallback');
  assert.equal(rewrites[manifestIdx].destination, '/api/health?desktop_manifest=1');
});

test('parseDesktopReleaseManifest parses valid enginePack and rejects untrusted enginePack URLs', () => {
  const validManifest = parseDesktopReleaseManifest({
    version: '1.0.0',
    installerName: 'TDOCUT_Setup.exe',
    downloadUrl: 'https://github.com/LoiHoRyan/TDO-CUT/releases/download/v1.0.0/TDOCUT_Setup.exe',
    sha256: 'a'.repeat(64),
    enginePack: {
      fileName: 'TDOCUT-Engine-Pack-win-x64.zip',
      downloadUrl: 'https://github.com/LoiHoRyan/TDO-CUT/releases/download/v1.0.0/TDOCUT-Engine-Pack-win-x64.zip',
      sha256: 'b'.repeat(64),
      sizeBytes: 12345678,
    },
  });
  assert.ok(validManifest?.enginePack);
  assert.equal(validManifest?.enginePack?.fileName, 'TDOCUT-Engine-Pack-win-x64.zip');
  assert.equal(validManifest?.enginePack?.sha256, 'b'.repeat(64));

  const untrustedPack = parseDesktopReleaseManifest({
    version: '1.0.0',
    installerName: 'TDOCUT_Setup.exe',
    downloadUrl: 'https://github.com/LoiHoRyan/TDO-CUT/releases/download/v1.0.0/TDOCUT_Setup.exe',
    sha256: 'a'.repeat(64),
    enginePack: {
      fileName: 'evil.zip',
      downloadUrl: 'http://evil.example.com/evil.zip',
      sha256: 'c'.repeat(64),
    },
  });
  assert.ok(untrustedPack);
  assert.equal(untrustedPack?.enginePack, undefined);
});
