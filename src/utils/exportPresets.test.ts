import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EXPORT_PLATFORM_PRESETS,
  calculateEstimatedExportSizeMb,
  calculateGopFrames,
  getExportPlatformPreset,
  resolvePlatformExportConfig,
} from './exportPresets.ts';

test('EXPORT_PLATFORM_PRESETS exposes all 5 studio platform presets with accurate geometry', () => {
  assert.equal(EXPORT_PLATFORM_PRESETS.length, 5);
  const names = EXPORT_PLATFORM_PRESETS.map((p) => p.name);
  assert.deepEqual(names, [
    'TikTok 1080p 60fps',
    'YouTube 4K',
    'Shorts 9:16',
    'Instagram 4:5',
    'Web Compact',
  ]);

  const ig = getExportPlatformPreset('Instagram 4:5');
  assert.ok(ig);
  assert.equal(ig.width, 1080);
  assert.equal(ig.height, 1350);
  assert.equal(ig.aspectRatio, '4:5');

  const yt4k = getExportPlatformPreset('youtube-4k');
  assert.ok(yt4k);
  assert.equal(yt4k.width, 3840);
  assert.equal(yt4k.height, 2160);
});

test('resolvePlatformExportConfig computes bitrate, GOP frames, audio config, and codec scaling', () => {
  const tiktok = resolvePlatformExportConfig('tiktok-1080p-60', { durationSec: 30 });
  assert.equal(tiktok.width, 1080);
  assert.equal(tiktok.height, 1920);
  assert.equal(tiktok.fps, 60);
  assert.equal(tiktok.gopFrames, 120);
  assert.equal(tiktok.videoBitrateBps, tiktok.videoBitrateKbps * 1000);
  assert.equal(tiktok.audioCodec, 'aac');
  assert.equal(tiktok.audioBitrateBps, 192_000);
  assert.equal(tiktok.exceedsPlatformDurationLimit, false);
  assert.equal(tiktok.exceedsPlatformFileLimit, false);
  assert.ok(tiktok.estimatedFileSizeMb !== null && tiktok.estimatedFileSizeMb > 0);

  // Switching TikTok H.264 -> AV1 lowers target bitrate while preserving perceptual quality
  const tiktokAv1 = resolvePlatformExportConfig('tiktok-1080p-60', { codec: 'av1', fps: 30 });
  assert.equal(tiktokAv1.videoCodec, 'av1');
  assert.equal(tiktokAv1.gopFrames, 60);
  assert.ok(tiktokAv1.videoBitrateKbps < tiktok.videoBitrateKbps);

  // Muting audio sets audio bitrate to 0
  const muted = resolvePlatformExportConfig('Web Compact', { muteAudio: true });
  assert.equal(muted.audioCodec, 'opus');
  assert.equal(muted.audioBitrateKbps, 0);
  assert.equal(muted.audioBitrateBps, 0);
});

test('resolvePlatformExportConfig flags platform duration and file size limit warnings', () => {
  const overShorts = resolvePlatformExportConfig('Shorts 9:16', { durationSec: 210 });
  assert.equal(overShorts.exceedsPlatformDurationLimit, true);
  assert.ok(overShorts.warnings.some((w) => w.includes('180s')));

  const overTiktokSize = resolvePlatformExportConfig('tiktok-1080p-60', {
    durationSec: 200,
    qualityScale: 1.5,
  });
  assert.equal(overTiktokSize.exceedsPlatformFileLimit, true);
  assert.ok(overTiktokSize.warnings.some((w) => w.includes('287.6 MB')));

  assert.throws(() => resolvePlatformExportConfig('non-existent-preset'), /Unknown export platform preset/);
});

test('calculateGopFrames and calculateEstimatedExportSizeMb handle boundary inputs cleanly', () => {
  assert.equal(calculateGopFrames(60, 2), 120);
  assert.equal(calculateGopFrames(24, 2.5), 60);
  assert.equal(calculateEstimatedExportSizeMb(0, 10_000, 192), 0);
  // 8000 kbps for 10s = 10 MB
  assert.equal(calculateEstimatedExportSizeMb(10, 7_808, 192), 10);
});
