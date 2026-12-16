import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeProxyTargetDimensions,
  estimateProxyMemorySavings,
  evaluateProxyRequirement,
  planProjectProxies,
  resolveProxyCacheKey,
  selectPlaybackMediaSource,
  type ProxyMediaDescriptor,
} from './proxyMediaPlanner.ts';

const clip4K: ProxyMediaDescriptor = {
  id: 'm-4k',
  name: 'A_Roll_Cam1.mov',
  filePath: 'D:\\Footage\\Day1\\A_Roll_Cam1.mov',
  width: 3840,
  height: 2160,
  fps: 60,
  durationSec: 120,
  bitrateMbps: 110,
  codec: 'hevc',
  fileSizeBytes: 1_650_000_000,
  lastModifiedMs: 1700000000000,
  isOnTimeline: true,
};

const clipVertical2K: ProxyMediaDescriptor = {
  id: 'm-2k-vert',
  name: 'Reel_Vertical.mp4',
  filePath: '/clips/reel.mp4',
  width: 1440,
  height: 2560,
  fps: 30,
  durationSec: 45,
  bitrateMbps: 32,
  codec: 'h264',
  isOnTimeline: false,
};

const clip720pLight: ProxyMediaDescriptor = {
  id: 'm-720',
  name: 'Screen_Clip.mp4',
  filePath: '/clips/screen.mp4',
  width: 1280,
  height: 720,
  fps: 30,
  durationSec: 20,
  bitrateMbps: 6,
  codec: 'h264',
};

test('evaluateProxyRequirement detects 4K/2K/high-bitrate media and computes even aspect dimensions', () => {
  const d4k = evaluateProxyRequirement(clip4K);
  assert.equal(d4k.needsProxy, true);
  assert.equal(d4k.targetTier, '540p');
  assert.equal(d4k.targetWidth, 960);
  assert.equal(d4k.targetHeight, 540);
  assert.ok(d4k.reasons.includes('4k_uhd'));
  assert.ok(d4k.reasons.includes('high_bitrate'));
  assert.ok(d4k.reasons.includes('heavy_codec'));

  const d2k = evaluateProxyRequirement(clipVertical2K);
  assert.equal(d2k.needsProxy, true);
  assert.equal(d2k.targetTier, '720p');
  assert.equal(d2k.targetWidth, 720);
  assert.equal(d2k.targetHeight, 1280);
  assert.ok(d2k.reasons.includes('2k_qhd'));

  const d720 = evaluateProxyRequirement(clip720pLight);
  assert.equal(d720.needsProxy, false);
  assert.equal(d720.targetTier, null);

  // Never upscale smaller media
  const noUpscale = computeProxyTargetDimensions(640, 360, '720p');
  assert.equal(noUpscale.width, 640);
  assert.equal(noUpscale.height, 360);
  assert.equal(noUpscale.scaleFactor, 1);
});

test('estimateProxyMemorySavings accurately computes RGBA frame & decode pool reductions', () => {
  const savings = estimateProxyMemorySavings(clip4K, 960, 540, { decodeBufferFrameCount: 10 });
  // 3840*2160*4 = 33,177,600 bytes; 960*540*4 = 2,073,600 bytes -> 93.75% savings
  assert.equal(savings.originalDecodedFrameBytes, 3840 * 2160 * 4);
  assert.equal(savings.proxyDecodedFrameBytes, 960 * 540 * 4);
  assert.equal(savings.frameBufferReductionPct, 93.75);
  assert.equal(
    savings.estimatedDecodePoolSavingsBytes,
    (3840 * 2160 * 4 - 960 * 540 * 4) * 10
  );
  assert.ok(savings.bandwidthReductionPct > 95);
});

test('resolveProxyCacheKey is deterministic across path separators and sensitive to dimensions/mtime', () => {
  const k1 = resolveProxyCacheKey(clip4K, '540p');
  const k2 = resolveProxyCacheKey(
    { ...clip4K, filePath: 'd:/footage/day1/a_roll_cam1.mov' },
    '540p'
  );
  assert.equal(k1.cacheKey, k2.cacheKey);
  assert.ok(k1.virtualFilename.endsWith('.mp4'));

  const k3 = resolveProxyCacheKey(clip4K, '720p');
  assert.notEqual(k1.cacheKey, k3.cacheKey);

  const k4 = resolveProxyCacheKey({ ...clip4K, lastModifiedMs: 1700000000999 }, '540p');
  assert.notEqual(k1.cacheKey, k4.cacheKey);
});

test('selectPlaybackMediaSource enforces master export and safe proxy fallback', () => {
  // Ready proxy in prefer_proxy mode -> proxy with scale compensation 4x
  const previewProxy = selectPlaybackMediaSource({
    media: clip4K,
    originalUrl: 'blob:orig',
    proxyUrl: 'blob:proxy',
    proxyStatus: 'ready',
    proxyWidth: 960,
    proxyHeight: 540,
    mode: 'prefer_proxy',
  });
  assert.equal(previewProxy.selectedKind, 'proxy');
  assert.equal(previewProxy.selectedUrl, 'blob:proxy');
  assert.equal(previewProxy.previewScaleCompensation, 4);
  assert.equal(previewProxy.fallbackUsed, false);

  // Generating proxy falls back to original
  const fallbackOrig = selectPlaybackMediaSource({
    media: clip4K,
    originalUrl: 'blob:orig',
    proxyStatus: 'generating',
    mode: 'prefer_proxy',
  });
  assert.equal(fallbackOrig.selectedKind, 'original');
  assert.equal(fallbackOrig.fallbackUsed, true);

  // Export mode MUST choose original even when proxy is ready
  const exportSel = selectPlaybackMediaSource({
    media: clip4K,
    originalUrl: 'blob:orig',
    proxyUrl: 'blob:proxy',
    proxyStatus: 'ready',
    proxyWidth: 960,
    proxyHeight: 540,
    mode: 'export_master',
  });
  assert.equal(exportSel.selectedKind, 'original');
  assert.equal(exportSel.selectedUrl, 'blob:orig');
  assert.equal(exportSel.previewScaleCompensation, 1);

  assert.throws(
    () =>
      selectPlaybackMediaSource({
        media: clip4K,
        originalUrl: '',
        proxyUrl: 'blob:proxy',
        proxyStatus: 'ready',
        mode: 'export_master',
      }),
    /Original master URL missing/i
  );
});

test('planProjectProxies prioritizes timeline clips and excludes already-ready items from pending ETA', () => {
  const k2k = resolveProxyCacheKey(clipVertical2K, '720p').cacheKey;
  const plan = planProjectProxies([clipVertical2K, clip720pLight, clip4K], {
    [k2k]: 'ready',
  });

  assert.equal(plan.jobs.length, 2);
  assert.equal(plan.jobs[0].mediaId, 'm-4k'); // on timeline + 4K => highest priority
  assert.equal(plan.pendingCount, 1);
  assert.equal(plan.readyCount, 1);
  assert.ok(plan.totalFramePoolSavingsBytes > 0);
  assert.equal(plan.totalEstimatedTranscodeSec, 30); // 120s * 0.25
});
