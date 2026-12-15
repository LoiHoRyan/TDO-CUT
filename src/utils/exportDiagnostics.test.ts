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
