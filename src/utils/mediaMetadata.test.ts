import test from 'node:test';
import assert from 'node:assert/strict';
import {
  estimateMediaBitrateMbps,
  formatCodecLabel,
  formatFpsLabel,
  parseMediaFilenameMeta,
  parseMediaStreamSummary,
  validateMediaMimeType,
} from './mediaMetadata.ts';

test('parseMediaFilenameMeta extracts container, resolution, fps, codec, HDR, and take hints', () => {
  const meta = parseMediaFilenameMeta(
    'D:\\Footage\\Scene04_4K_60fps_HEVC_HDR10_Take03.mov?token=abc'
  );
  assert.equal(meta.basename, 'Scene04_4K_60fps_HEVC_HDR10_Take03.mov');
  assert.equal(meta.container, 'mov');
  assert.equal(meta.mediaKind, 'video');
  assert.equal(meta.width, 3840);
  assert.equal(meta.height, 2160);
  assert.equal(meta.resolutionLabel, '4K');
  assert.equal(meta.fps, 60);
  assert.equal(meta.codecHint, 'HEVC');
  assert.equal(meta.isHdr, true);
  assert.equal(meta.takeNumber, 3);

  const vertical = parseMediaFilenameMeta('/clips/reel_1080x1920_29.97fps_h264.mp4');
  assert.equal(vertical.width, 1080);
  assert.equal(vertical.height, 1920);
  assert.equal(vertical.resolutionLabel, '1080p');
  assert.equal(vertical.fps, 29.97);
  assert.equal(vertical.codecHint, 'H.264');

  // Must not confuse 1080p resolution token with fps
  const resOnly = parseMediaFilenameMeta('interview_1080p_aac.mp4');
  assert.equal(resOnly.width, 1920);
  assert.equal(resOnly.height, 1080);
  assert.equal(resOnly.fps, undefined);
  assert.equal(resOnly.codecHint, 'AAC');

  const alphaClip = parseMediaFilenameMeta('lower_third_prores4444_alpha.mov');
  assert.equal(alphaClip.codecHint, 'ProRes');
  assert.equal(alphaClip.hasAlphaHint, true);
});

test('validateMediaMimeType parses codecs and enforces allowed media kinds', () => {
  const ok = validateMediaMimeType('video/mp4; codecs="avc1.42E01E, mp4a.40.2"', ['video']);
  assert.equal(ok.valid, true);
  assert.equal(ok.baseMime, 'video/mp4');
  assert.equal(ok.mediaKind, 'video');
  assert.equal(ok.container, 'mp4');
  assert.deepEqual(ok.codecs, ['avc1.42E01E', 'mp4a.40.2']);

  const wrongKind = validateMediaMimeType('audio/mpeg', ['video']);
  assert.equal(wrongKind.valid, false);
  assert.equal(wrongKind.mediaKind, 'audio');

  const malformed = validateMediaMimeType('not-a-mime');
  assert.equal(malformed.valid, false);

  const unsupported = validateMediaMimeType('application/octet-stream');
  assert.equal(unsupported.valid, false);
});

test('formatCodecLabel, formatFpsLabel, and parseMediaStreamSummary format studio descriptors', () => {
  assert.equal(formatCodecLabel('avc1.640028'), 'H.264 (AVC)');
  assert.equal(formatCodecLabel('hvc1.1.6.L120.90'), 'H.265 (HEVC)');
  assert.equal(formatCodecLabel('av01.0.08M.08'), 'AV1');
  assert.equal(formatCodecLabel('vp09.00.10.08'), 'VP9');
  assert.equal(formatCodecLabel('mp4a.40.2'), 'AAC-LC');

  assert.equal(formatFpsLabel(23.976), '23.98 fps');
  assert.equal(formatFpsLabel(60), '60 fps');
  assert.equal(formatFpsLabel(-1), '0 fps');

  const summary = parseMediaStreamSummary([
    { kind: 'video', codec: 'avc1.640028', width: 1920, height: 1080, fps: 30, bitrateBps: 12_000_000, durationSec: 15.5 },
    { kind: 'audio', codec: 'mp4a.40.2', sampleRateHz: 48000, channels: 2, bitrateBps: 192_000, durationSec: 15.48 },
  ]);
  assert.equal(summary.hasVideo, true);
  assert.equal(summary.hasAudio, true);
  assert.equal(summary.totalBitrateBps, 12_192_000);
  assert.equal(summary.durationSec, 15.5);
});

test('estimateMediaBitrateMbps measures exact file bitrate and estimates codec-scaled predictive bitrates', () => {
  // 15 MB over 10 seconds = 120 Mbits / 10s = 12 Mbps
  const measured = estimateMediaBitrateMbps({
    fileSizeBytes: 15_000_000,
    durationSec: 10,
  });
  assert.equal(measured, 12);

  const h264_1080p30 = estimateMediaBitrateMbps({
    width: 1920,
    height: 1080,
    fps: 30,
    codec: 'h264',
    qualityTier: 'high',
  });
  const av1_1080p30 = estimateMediaBitrateMbps({
    width: 1920,
    height: 1080,
    fps: 30,
    codec: 'av1',
    qualityTier: 'high',
  });
  const uhd_60 = estimateMediaBitrateMbps({
    width: 3840,
    height: 2160,
    fps: 60,
    codec: 'h264',
    qualityTier: 'high',
  });

  assert.equal(h264_1080p30, 10);
  assert.equal(av1_1080p30, 6.5);
  assert.ok(uhd_60 > h264_1080p30 * 4);
});
