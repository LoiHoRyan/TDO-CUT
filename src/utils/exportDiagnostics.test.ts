import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFrameEncodeTiming,
  probeBrowserExportCapabilities,
  resolveExportBitrateFloorBps,
} from './exportDiagnostics.ts';

test('resolveExportBitrateFloorBps enforces crisp bitrates for 1080p, 2K, and 4K presets', () => {
  const hd1080 = resolveExportBitrateFloorBps(1920, 1080, 30, 'high');
  const qhd2k = resolveExportBitrateFloorBps(2560, 1440, 30, 'high');
  const uhd4k = resolveExportBitrateFloorBps(3840, 2160, 60, 'ultra');

  assert.ok(hd1080 >= 11_000_000 && hd1080 <= 16_000_000);
  assert.ok(qhd2k >= 20_000_000);
  assert.ok(uhd4k >= 45_000_000);
});

test('buildFrameEncodeTiming forces IDR keyframe at frame 0 timestamp 0us', () => {
  const f0 = buildFrameEncodeTiming(0, 30, 30);
  const f1 = buildFrameEncodeTiming(1, 30, 30);
  const f30 = buildFrameEncodeTiming(30, 30, 30);

  assert.equal(f0.timestampUs, 0);
  assert.equal(f0.keyFrame, true);
  assert.equal(f1.keyFrame, false);
  assert.equal(f30.keyFrame, true);
  assert.equal(f30.timestampUs, 1_000_000);

  const report = probeBrowserExportCapabilities();
  assert.ok(['webcodecs_mp4', 'mediarecorder_fallback'].includes(report.recommendedPipeline));
});
