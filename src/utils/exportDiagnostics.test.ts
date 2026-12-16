import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFrameEncodeTiming,
  computeClipAudioFadeAndCrossfadeGain,
  computeMotionTrackingOverlayOffset,
  computeMotionTrackingTargetLayout,
  probeBrowserExportCapabilities,
  resolveAudioOnlyExportSpec,
  resolveColorSpaceExportMetadata,
  resolveExportBitrateFloorBps,
  syncMatrixEndOrder,
  type AudioExportCapabilities,
} from './exportDiagnostics.ts';
import {
  calculateEstimatedExportSizeMb,
  calculateGopFrames,
  getExportPlatformPreset,
  resolvePlatformExportConfig,
} from './exportPresets.ts';
import {
  evaluateProxyRequirement,
  planProjectProxies,
  selectPlaybackMediaSource,
  type ProxyMediaDescriptor,
} from './proxyMediaPlanner.ts';
import {
  computeHighQualityExportSpec,
  computeSequenceDiagnostics,
  createDefaultClip,
} from './timelineEngine.ts';

const ALL_DISABLED_AUDIO_CAPS: AudioExportCapabilities = {
  webCodecsAudioAac: false,
  webCodecsAudioOpus: false,
  mediaRecorderWebmOpus: false,
  mediaRecorderMp4Aac: false,
  mediaRecorderMp3: false,
};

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

test('resolveAudioOnlyExportSpec honors wav, aac, opus, and honest mp3 fallback capabilities', () => {
  const wav = resolveAudioOnlyExportSpec('wav', ALL_DISABLED_AUDIO_CAPS);
  assert.equal(wav.strategy, 'wav_pcm');
  assert.equal(wav.extension, 'wav');
  assert.equal(wav.supportedDirectly, true);

  const aacWebCodecs = resolveAudioOnlyExportSpec('aac', {
    ...ALL_DISABLED_AUDIO_CAPS,
    webCodecsAudioAac: true,
  });
  assert.equal(aacWebCodecs.strategy, 'webcodecs_m4a_aac');
  assert.equal(aacWebCodecs.extension, 'm4a');
  assert.equal(aacWebCodecs.encoderCodec, 'mp4a.40.2');
  assert.equal(aacWebCodecs.muxerCodec, 'aac');
  assert.equal(aacWebCodecs.supportedDirectly, true);

  const opusWebm = resolveAudioOnlyExportSpec('opus', {
    ...ALL_DISABLED_AUDIO_CAPS,
    mediaRecorderWebmOpus: true,
  });
  assert.equal(opusWebm.strategy, 'mediarecorder_webm_opus');
  assert.equal(opusWebm.extension, 'webm');
  assert.equal(opusWebm.supportedDirectly, true);

  // When browser lacks native MP3 encoder, honestly choose M4A/AAC or WebM/Opus or WAV with reason
  const mp3Fallback = resolveAudioOnlyExportSpec('mp3', {
    ...ALL_DISABLED_AUDIO_CAPS,
    webCodecsAudioAac: true,
  });
  assert.equal(mp3Fallback.supportedDirectly, false);
  assert.equal(mp3Fallback.extension, 'm4a');
  assert.ok(mp3Fallback.fallbackReason && mp3Fallback.fallbackReason.includes('MP3'));

  const aacFallback = resolveAudioOnlyExportSpec('aac', ALL_DISABLED_AUDIO_CAPS);
  assert.equal(aacFallback.supportedDirectly, false);
  assert.equal(aacFallback.extension, 'wav');
  assert.ok(aacFallback.fallbackReason);
});

test('resolveColorSpaceExportMetadata maps Rec.709 SDR, HLG HDR, and PQ HDR10 accurately', () => {
  const sdr = resolveColorSpaceExportMetadata('Rec.709 SDR');
  assert.equal(sdr.webCodecs.primaries, 'bt709');
  assert.equal(sdr.webCodecs.transfer, 'bt709');
  assert.equal(sdr.ffmpeg.colorspace, 'bt709');

  const hlg = resolveColorSpaceExportMetadata('HLG HDR');
  assert.equal(hlg.webCodecs.primaries, 'bt2020');
  assert.equal(hlg.webCodecs.transfer, 'hlg');
  assert.equal(hlg.ffmpeg.colorTrc, 'arib-std-b67');
  assert.equal(hlg.ffmpeg.colorspace, 'bt2020nc');

  const pq = resolveColorSpaceExportMetadata('PQ HDR10');
  assert.equal(pq.webCodecs.primaries, 'bt2020');
  assert.equal(pq.webCodecs.transfer, 'pq');
  assert.equal(pq.ffmpeg.colorTrc, 'smpte2084');
});

test('syncMatrixEndOrder updates stale initial endOrder when maxClipCount grows or shrinks', () => {
  // Initial mount with 0/1 clips -> later 12 clips imported
  assert.equal(syncMatrixEndOrder(1, 1, 12), 12);
  // Tracking max when clips increase from 12 -> 18
  assert.equal(syncMatrixEndOrder(12, 12, 18), 18);
  // Preserves custom user choice when still within range
  assert.equal(syncMatrixEndOrder(6, 12, 18), 6);
  // Clamps down if clips are deleted below user choice
  assert.equal(syncMatrixEndOrder(10, 12, 5), 5);
});

test('computeClipAudioFadeAndCrossfadeGain applies equal-power sin/cos crossfade curves', () => {
  const incoming = computeClipAudioFadeAndCrossfadeGain(
    { duration: 4, transitionType: 'dissolve', transitionDuration: 1.0, equalPowerCrossfade: true },
    undefined,
    0.5
  );
  // sin(pi/4) ~ 0.707107
  assert.ok(Math.abs(incoming - Math.SQRT1_2) < 0.002, `Expected ~0.707, got ${incoming}`);

  const outgoing = computeClipAudioFadeAndCrossfadeGain(
    { duration: 4 },
    { transitionType: 'dissolve', transitionDuration: 1.0, equalPowerCrossfade: true },
    3.5
  );
  // cos(pi/4) ~ 0.707107
  assert.ok(Math.abs(outgoing - Math.SQRT1_2) < 0.002, `Expected ~0.707, got ${outgoing}`);

  // When equalPowerCrossfade is explicitly disabled, transition seam stays unity unless fadeIn/fadeOut set
  const disabled = computeClipAudioFadeAndCrossfadeGain(
    { duration: 4, transitionType: 'dissolve', transitionDuration: 1.0, equalPowerCrossfade: false },
    undefined,
    0.5
  );
  assert.equal(disabled, 1);
});

test('computeMotionTrackingTargetLayout & overlay offset match preview transform scaling', () => {
  const none = computeMotionTrackingTargetLayout({ motionTracking: false }, 1920, 1080, 1);
  assert.equal(none, null);

  const layout = computeMotionTrackingTargetLayout(
    { motionTracking: true, trackingTargetX: 120, trackingTargetY: -80 },
    1920,
    1080,
    1
  );
  assert.ok(layout);
  assert.equal(layout.centerX, 960 + 120);
  assert.equal(layout.centerY, 540 - 80);
  assert.equal(layout.boxHalf, 48);

  const ovOffset = computeMotionTrackingOverlayOffset(
    { motionTracking: true },
    { motionTracking: true, trackingTargetX: 100, trackingTargetY: 50 },
    2
  );
  assert.deepEqual(ovOffset, { offsetX: 200, offsetY: 100 });
});

test('combines sequence diagnostics, exportPresets, and HDR colorSpace / bitrate floor validation', () => {
  const clips = [
    createDefaultClip({
      id: 'v_main_1',
      name: 'A_Roll_4K.mp4',
      trackIndex: 0,
      startTime: 0,
      duration: 9,
      mediaUrl: 'blob:a-roll-4k',
    }),
    createDefaultClip({
      id: 'v_main_2',
      name: 'B_Roll_4K.mp4',
      trackIndex: 0,
      startTime: 9,
      duration: 6,
      mediaUrl: 'blob:b-roll-4k',
    }),
    createDefaultClip({
      id: 'bgm_1',
      name: 'Score.wav',
      trackIndex: 1,
      startTime: 0,
      duration: 15,
      mediaUrl: 'blob:score-wav',
    }),
    createDefaultClip({
      id: 'sub_1',
      name: 'Sub_1',
      trackIndex: 2,
      startTime: 1,
      duration: 3,
      subtitleText: 'Opening line',
    }),
  ];

  const seqDiag = computeSequenceDiagnostics(clips);
  assert.equal(seqDiag.videoTrack0Count, 2);
  assert.equal(seqDiag.audioClipCount, 1);
  assert.equal(seqDiag.captionClipCount, 1);
  assert.equal(seqDiag.missingMediaCount, 0);
  assert.equal(seqDiag.totalDurationSec, 15);
  assert.deepEqual(seqDiag.warnings, []);

  // Resolve YouTube 4K60 preset and validate against exportDiagnostics bitrate floors & GOP timing
  const yt4kPreset = getExportPlatformPreset('youtube-4k');
  assert.ok(yt4kPreset);
  const yt4kConfig = resolvePlatformExportConfig(yt4kPreset, {
    durationSec: seqDiag.totalDurationSec,
  });
  const floorLow4k = resolveExportBitrateFloorBps(
    yt4kConfig.width,
    yt4kConfig.height,
    yt4kConfig.fps,
    'low'
  );
  const floorMedium4k = resolveExportBitrateFloorBps(
    yt4kConfig.width,
    yt4kConfig.height,
    yt4kConfig.fps,
    'medium'
  );
  const floorUltra4k = resolveExportBitrateFloorBps(
    yt4kConfig.width,
    yt4kConfig.height,
    yt4kConfig.fps,
    'ultra'
  );
  assert.ok(yt4kConfig.videoBitrateBps >= floorLow4k);
  assert.ok(yt4kConfig.maxBitrateKbps * 1000 >= floorMedium4k);
  assert.ok(floorUltra4k > floorMedium4k);

  // Switching 4K60 from HEVC to H.264 scales target bitrate above the medium 4K60 floor
  const yt4kH264 = resolvePlatformExportConfig(yt4kPreset, {
    durationSec: seqDiag.totalDurationSec,
    codec: 'h264',
  });
  assert.ok(yt4kH264.videoBitrateBps >= floorMedium4k);

  const hqSpec = computeHighQualityExportSpec('4K', '16:9', '60fps', 'recommended', seqDiag.totalDurationSec);
  assert.equal(hqSpec.width, yt4kConfig.width);
  assert.equal(hqSpec.height, yt4kConfig.height);
  assert.ok(hqSpec.videoBitsPerSecond >= yt4kConfig.videoBitrateBps);

  // Keyframe IDR alignment matching preset GOP interval
  const gopFrames = calculateGopFrames(yt4kConfig.fps, yt4kConfig.gopSeconds);
  assert.equal(gopFrames, yt4kConfig.gopFrames);
  const frame0 = buildFrameEncodeTiming(0, yt4kConfig.fps, gopFrames);
  const frameGop = buildFrameEncodeTiming(gopFrames, yt4kConfig.fps, gopFrames);
  assert.equal(frame0.timestampUs, 0);
  assert.equal(frame0.keyFrame, true);
  assert.equal(frameGop.keyFrame, true);
  assert.equal(frameGop.timestampUs, yt4kConfig.gopSeconds * 1_000_000);

  // HDR10 & HLG metadata paired with monotonic bitrate floor tiers
  const hdr10 = resolveColorSpaceExportMetadata('PQ HDR10');
  const hlg = resolveColorSpaceExportMetadata('HLG HDR');
  assert.equal(hdr10.webCodecs.primaries, 'bt2020');
  assert.equal(hdr10.webCodecs.transfer, 'pq');
  assert.equal(hdr10.webCodecs.matrix, 'bt2020-ncl');
  assert.equal(hdr10.webCodecs.fullRange, false);
  assert.equal(hdr10.ffmpeg.colorTrc, 'smpte2084');
  assert.equal(hdr10.ffmpeg.colorRange, 'tv');
  assert.equal(hlg.ffmpeg.colorTrc, 'arib-std-b67');

  const tiers = (['low', 'medium', 'high', 'ultra'] as const).map((q) =>
    resolveExportBitrateFloorBps(yt4kConfig.width, yt4kConfig.height, yt4kConfig.fps, q)
  );
  for (let i = 1; i < tiers.length; i += 1) {
    assert.ok(tiers[i] > tiers[i - 1], `Expected bitrate floor tier ${i} (${tiers[i]}) > ${tiers[i - 1]}`);
  }

  // Empty timeline diagnostics & platform duration limit guard
  const emptyDiag = computeSequenceDiagnostics([]);
  assert.ok(emptyDiag.warnings.length >= 1);
  const shortsTooLong = resolvePlatformExportConfig('shorts-9-16', { durationSec: 240 });
  assert.equal(shortsTooLong.exceedsPlatformDurationLimit, true);
  assert.ok(shortsTooLong.warnings.length >= 1);
});

test('combines proxyMediaPlanner master playback selection with exportPresets and bitrate floor validation', () => {
  const media4kHdr: ProxyMediaDescriptor = {
    id: 'clip_hdr_4k',
    name: 'Cinema_HDR10.mov',
    filePath: '/footage/cinema_hdr10.mov',
    width: 3840,
    height: 2160,
    fps: 60,
    durationSec: 45,
    bitrateMbps: 95,
    codec: 'hevc',
    isOnTimeline: true,
  };
  const media1080Light: ProxyMediaDescriptor = {
    id: 'clip_1080_light',
    name: 'Cutaway_1080p.mp4',
    filePath: '/footage/cutaway_1080p.mp4',
    width: 1920,
    height: 1080,
    fps: 30,
    durationSec: 12,
    bitrateMbps: 14,
    codec: 'h264',
    isOnTimeline: true,
  };

  // 1. Proxy planner generates a 540p proxy for 4K60 HEVC and skips light 1080p30
  const proxyReq = evaluateProxyRequirement(media4kHdr);
  assert.equal(proxyReq.needsProxy, true);
  assert.equal(proxyReq.targetTier, '540p');
  assert.equal(proxyReq.targetWidth, 960);
  assert.equal(proxyReq.targetHeight, 540);

  const plan = planProjectProxies([media4kHdr, media1080Light]);
  assert.equal(plan.jobs.length, 1);
  assert.equal(plan.jobs[0].mediaId, 'clip_hdr_4k');
  assert.ok(plan.jobs[0].savings.frameBufferReductionPct > 90);

  // 2. Scrubbing uses lightweight proxy, while export_master forces original 4K master
  const scrubSource = selectPlaybackMediaSource({
    media: media4kHdr,
    originalUrl: 'blob:master-4k',
    proxyUrl: 'blob:proxy-540p',
    proxyStatus: 'ready',
    proxyWidth: proxyReq.targetWidth,
    proxyHeight: proxyReq.targetHeight,
    mode: 'prefer_proxy',
  });
  assert.equal(scrubSource.selectedKind, 'proxy');
  assert.equal(scrubSource.previewScaleCompensation, 4);

  const exportSource = selectPlaybackMediaSource({
    media: media4kHdr,
    originalUrl: 'blob:master-4k',
    proxyUrl: 'blob:proxy-540p',
    proxyStatus: 'ready',
    proxyWidth: proxyReq.targetWidth,
    proxyHeight: proxyReq.targetHeight,
    mode: 'export_master',
  });
  assert.equal(exportSource.selectedKind, 'original');
  assert.equal(exportSource.previewScaleCompensation, 1);
  assert.deepEqual(exportSource.targetDimensions, { width: 3840, height: 2160 });

  assert.throws(
    () =>
      selectPlaybackMediaSource({
        media: media4kHdr,
        originalUrl: '',
        proxyUrl: 'blob:proxy-540p',
        proxyStatus: 'ready',
        mode: 'export_master',
      }),
    /Original master URL missing/
  );

  // 3. Validate master dimensions & HDR export config against exportPresets + exportDiagnostics
  const exportConfig = resolvePlatformExportConfig('youtube-4k', {
    durationSec: media4kHdr.durationSec,
    codec: 'hevc',
  });
  assert.equal(exportConfig.width, exportSource.targetDimensions.width);
  assert.equal(exportConfig.height, exportSource.targetDimensions.height);
  assert.equal(
    exportConfig.estimatedFileSizeMb,
    calculateEstimatedExportSizeMb(
      media4kHdr.durationSec!,
      exportConfig.videoBitrateKbps,
      exportConfig.audioBitrateKbps
    )
  );

  const hdrMeta = resolveColorSpaceExportMetadata('HLG HDR');
  assert.equal(hdrMeta.ffmpeg.colorspace, 'bt2020nc');
  assert.ok(
    exportConfig.videoBitrateBps >=
      resolveExportBitrateFloorBps(exportConfig.width, exportConfig.height, exportConfig.fps, 'low')
  );
  assert.ok(
    exportConfig.maxBitrateKbps * 1000 >=
      resolveExportBitrateFloorBps(exportConfig.width, exportConfig.height, exportConfig.fps, 'medium')
  );
});
