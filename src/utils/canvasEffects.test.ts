import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseCubeLutToAdjustment,
  findActiveAdjustmentLayerClip,
  buildClipCanvasFilterString,
  computeAnimationTransform,
  computeVisualEffectCameraTransform,
  computeTransitionFrameState,
  applyColorGradingToRgbaBuffer,
  resolveNormalizedRetouchParams,
  hasClipPixelColorGrading,
  CINEMATIC_LUT_LOOKS,
  generateCinematicCubeLut,
  computeSplitCompareClipRect,
  computeStabilizeCropScale,
  clampPipCornerRadius,
  applyPipRoundedCornerClip,
  drawPipBorderOutline,
  generateWaveformPeaksFromChannelData,
  resolveVerticalSubtitleLanes,
  renderVisualEffectOverlay,
  validateFilterPreset,
  validateTransitionPreset,
  validateVisualEffectPreset,
  resolveColorGradeSummary,
  buildClipMaskGeometryConfig,
  evaluateClipMaskSummary,
  applyMaskClipToContext,
} from './canvasEffects.ts';
import { normalizeChromaKeyColorHex, applyChromaKeyRgba, computeChromaAlphaPixel } from './chromaKeyMath.ts';
import type { GlobalAdjustmentLayer, TimelineClip } from './timelineEngine.ts';
import { FILTER_CATALOG, TRANSITION_CATALOG, VISUAL_EFFECT_CATALOG } from './visualCatalog.ts';

function makeClip(overrides: Partial<TimelineClip> = {}): TimelineClip {
  return {
    id: 'clip-1',
    name: 'TestClip.mp4',
    filePath: 'C:/Media/TestClip.mp4',
    trackIndex: 0,
    startTime: 0,
    duration: 5,
    sourceIn: 0,
    speed: 1,
    volume: 100,
    flipH: false,
    cropRatio: 1,
    scale: 100,
    colorHex: '#00CAE0',
    ...overrides,
  };
}

test('parseCubeLutToAdjustment extracts warm/cool shifts and bounds parameters', () => {
  const warmLut = `
TITLE "Kodak Warm Cinema"
LUT_3D_SIZE 2
0.00 0.00 0.00
0.95 0.15 0.05
0.15 0.85 0.05
0.98 0.90 0.25
0.05 0.15 0.70
0.98 0.20 0.75
0.20 0.90 0.75
1.00 0.96 0.82
`;
  const parsed = parseCubeLutToAdjustment(warmLut);
  assert.equal(parsed.title, 'Kodak Warm Cinema');
  assert.ok(parsed.warmth > 0, `expected positive warmth for warm LUT, got ${parsed.warmth}`);
  assert.ok(parsed.brightness >= -45 && parsed.brightness <= 45);
  assert.ok(parsed.contrast >= -35 && parsed.contrast <= 45);

  const emptyParsed = parseCubeLutToAdjustment('TITLE "Empty"\n');
  assert.equal(emptyParsed.title, 'Empty');
  assert.equal(emptyParsed.contrast, 8);
});

test('findActiveAdjustmentLayerClip locates Track 3+ adjustment clip within time bounds and respects trackHidden', () => {
  const clips: TimelineClip[] = [
    makeClip({ id: 'v0', trackIndex: 0, startTime: 0, duration: 10 }),
    makeClip({
      id: 'adj1',
      name: 'Adjustment: Warm Glow',
      trackIndex: 3,
      startTime: 2,
      duration: 4,
      brightness: 15,
    }),
  ];

  assert.equal(findActiveAdjustmentLayerClip(clips, 1.5), null);
  assert.equal(findActiveAdjustmentLayerClip(clips, 3.0)?.id, 'adj1');
  assert.equal(findActiveAdjustmentLayerClip(clips, 3.0, { 3: true }), null);
  assert.equal(findActiveAdjustmentLayerClip(clips, 6.5), null);
});

test('buildClipCanvasFilterString combines clip, global adjustment, track3 layer, and presets cleanly', () => {
  const clip = makeClip({
    brightness: 10,
    contrast: 15,
    highlight: 20,
    shadow: -10,
    filterPreset: 'bw',
    visualEffect: 'blur_dream',
  });
  const globalAdj: GlobalAdjustmentLayer = {
    enabled: true,
    brightness: 5,
    contrast: 0,
    saturation: -10,
    sharpen: 0,
    warmth: 20,
    vignette: 0,
    lutName: 'Warm.cube',
  };
  const track3Adj = makeClip({
    trackIndex: 3,
    name: 'Adjustment: Custom',
    brightness: 5,
    tint: 20,
  });

  const css = buildClipCanvasFilterString(clip, globalAdj, track3Adj);
  assert.match(css, /brightness\(/);
  assert.match(css, /contrast\(/);
  assert.match(css, /sepia\(20%\)/);
  assert.match(css, /hue-rotate\(/);
  assert.match(css, /grayscale\(/);
  assert.match(css, /blur\(/);
});

test('computeAnimationTransform applies simultaneous In, Out, and Combo animations accurately', () => {
  const clip = makeClip({
    duration: 4,
    animIn: 'spin_in',
    animationOut: 'slide_out',
    animationCombo: 'pendulum',
  });

  const startTf = computeAnimationTransform(clip, 0.35, 0.35, 1920, 1080);
  assert.ok(startTf.rotDeg !== 0);
  assert.ok(startTf.scaleMult < 1);
  assert.equal(startTf.offsetX, 0);

  const endTf = computeAnimationTransform(clip, 3.6, 3.6, 1920, 1080);
  assert.ok(endTf.offsetX < 0, 'slide_out shifts frame left near end of clip');
  assert.ok(endTf.alphaMult < 1, 'slide_out fades alpha near end of clip');
});

test('computeTransitionFrameState and computeVisualEffectCameraTransform stay finite across all catalogs', () => {
  for (const tr of TRANSITION_CATALOG) {
    for (const p of [0, 0.25, 0.5, 0.75, 1]) {
      const st = computeTransitionFrameState(tr.id, p, 1920, 1080, 1.5, true);
      for (const val of [
        st.outAlpha,
        st.outOffsetX,
        st.outOffsetY,
        st.outScale,
        st.outRotDeg,
        st.inAlpha,
        st.inOffsetX,
        st.inOffsetY,
        st.inScale,
        st.inRotDeg,
      ]) {
        assert.ok(Number.isFinite(val), `Transition ${tr.id} at p=${p} produced non-finite value`);
      }
    }
  }

  for (const fx of VISUAL_EFFECT_CATALOG) {
    const cam = computeVisualEffectCameraTransform(fx.id, 1.25, 0.8, 4, 1920, 1080);
    assert.ok(Number.isFinite(cam.offsetX) && Number.isFinite(cam.offsetY) && Number.isFinite(cam.scaleMult));
    assert.ok(cam.scaleMult > 0, `Effect ${fx.id} produced non-positive scaleMult`);
  }
});

test('applyColorGradingToRgbaBuffer selectively grades targeted hue channel and honors Luma curve', () => {
  // Pixel 0: pure Red (220, 20, 20), Pixel 1: pure Blue (20, 20, 220)
  const buf = new Uint8ClampedArray([
    220, 20, 20, 255,
    20, 20, 220, 255,
  ]);
  const clip = makeClip({
    hslChannels: { red: { hue: 0, sat: 0, bri: -60 } },
    lumaCurvePoints: [
      [0, 0],
      [0.25, 0.25],
      [0.5, 0.5],
      [0.75, 0.75],
      [1, 1],
    ],
  });
  applyColorGradingToRgbaBuffer(buf, clip);
  assert.ok(buf[0] < 210, 'Red pixel brightness decreased under red channel bri=-60');
  assert.equal(buf[6], 220, 'Blue channel stays untouched by red selective grading');
});

test('resolveNormalizedRetouchParams unifies retouch alias fields safely', () => {
  const res = resolveNormalizedRetouchParams(
    makeClip({
      smoothSkin: 140,
      retouchBrighten: 55,
      retouchWhiteTeeth: 40,
      retouchVLine: 30,
      bodySlim: 25,
    })
  );
  assert.deepEqual(res, {
    smoothSkin: 100,
    brighten: 55,
    whiteTeeth: 40,
    faceSlim: 30,
    bodySlim: 25,
  });
});

test('hasClipPixelColorGrading short-circuits cleanly and Lift/Gamma/Gain wheels shift shadows/highlights distinctly', () => {
  const neutralClip = makeClip();
  assert.equal(hasClipPixelColorGrading(neutralClip), false);

  const warmShadowsClip = makeClip({
    colorWheels: { lift: [0.85, 0.0], gain: [-0.75, 0.0] },
  });
  assert.equal(hasClipPixelColorGrading(warmShadowsClip), true);

  // Dark gray pixel (25,25,25) + Bright gray pixel (220,220,220)
  const buf = new Uint8ClampedArray([
    25, 25, 25, 255,
    220, 220, 220, 255,
  ]);
  applyColorGradingToRgbaBuffer(buf, warmShadowsClip);
  assert.ok(buf[0] > buf[2], 'Positive red Lift vector shifts shadow red higher than shadow blue');
  assert.ok(buf[6] > buf[4], 'Negative gain vector shifts highlights cooler');
});

test('computeAnimationTransform combines In + Out + Combo animation slots without interference', () => {
  const animatedClip = makeClip({
    duration: 4.0,
    animIn: 'fade_in',
    animationIn: 'fade_in',
    animationOut: 'fade_out',
    animationCombo: 'pendulum',
  });
  const startState = computeAnimationTransform(animatedClip, 0.1, 0.1, 1920, 1080);
  const midState = computeAnimationTransform(animatedClip, 2.0, 2.0, 1920, 1080);
  const endState = computeAnimationTransform(animatedClip, 3.9, 3.9, 1920, 1080);

  assert.ok(startState.alphaMult < 0.9, 'In animation fades alpha at start');
  assert.ok(endState.alphaMult < 0.9, 'Out animation fades alpha at end');
  assert.ok(Math.abs(midState.alphaMult - 1.0) < 0.05, 'Mid clip keeps full alpha');
  assert.ok(Math.abs(midState.rotDeg) > 0.1, 'Combo pendulum oscillates rotation mid-clip');
});

test('generateCinematicCubeLut builds valid 3D LUT cube parsed cleanly by parseCubeLutToAdjustment', () => {
  assert.equal(CINEMATIC_LUT_LOOKS.length, 6);
  const cubeText = generateCinematicCubeLut('teal_orange', 5);
  assert.ok(cubeText.includes('TITLE "TDOCUT - Teal & Orange"'));
  assert.ok(cubeText.includes('LUT_3D_SIZE 5'));
  const parsed = parseCubeLutToAdjustment(cubeText);
  assert.equal(parsed.title, 'TDOCUT - Teal & Orange');
  assert.ok(parsed.warmth > 0, 'Teal & Orange cube shifts warmth net positive');

  const cubeWarnCool = generateCinematicCubeLut('cyber_neon', 4);
  const parsedCool = parseCubeLutToAdjustment(cubeWarnCool);
  assert.ok(parsedCool.warmth < 0 && parsedCool.tint > 0, 'Cyber Neon cube shifts cool & magenta tint');
});

test('computeSplitCompareClipRect clamps divider between 5% and 95%', () => {
  const half = computeSplitCompareClipRect(1920, 50);
  assert.deepEqual(half, { dividerX: 960, leftWidth: 960, rightX: 960, rightWidth: 960 });

  const clampedLow = computeSplitCompareClipRect(1000, 0);
  assert.equal(clampedLow.dividerX, 50);

  const clampedHigh = computeSplitCompareClipRect(1000, 120);
  assert.equal(clampedHigh.dividerX, 950);
  assert.equal(clampedHigh.rightWidth, 50);
});

test('all CINEMATIC_LUT_LOOKS generate finite non-empty .cube RGB lattice entries', () => {
  for (const look of CINEMATIC_LUT_LOOKS) {
    const cube = generateCinematicCubeLut(look.id, 3);
    const dataLines = cube
      .trim()
      .split('\n')
      .filter((l) => /^\d\.\d+/.test(l));
    assert.equal(dataLines.length, 27, `${look.id} size=3 cube must have exactly 3^3=27 RGB triplets`);
  }
});

test('computeStabilizeCropScale & removeFlicker apply calibrated optical crop and mild luminance smoothing', () => {
  assert.equal(computeStabilizeCropScale('none'), 1.0);
  assert.equal(computeStabilizeCropScale('minimum_cut'), 1.03);
  assert.equal(computeStabilizeCropScale('recommended'), 1.06);
  assert.equal(computeStabilizeCropScale('most_stable'), 1.12);

  const flickerFixed = buildClipCanvasFilterString(makeClip({ removeFlicker: true }));
  assert.ok(flickerFixed.includes('brightness(102.0%)'));
  assert.ok(flickerFixed.includes('contrast(96.0%)'));
});

test('clampPipCornerRadius & generateWaveformPeaksFromChannelData normalize bounds safely', () => {
  assert.equal(clampPipCornerRadius(200, 100, 80), 50, 'Radius caps at half smallest dimension');
  assert.equal(clampPipCornerRadius(200, 100, -10), 0);

  const pcm = new Float32Array(400);
  for (let i = 0; i < 400; i++) {
    pcm[i] = i >= 200 ? 0.8 : 0.1;
  }
  const peaks = generateWaveformPeaksFromChannelData(pcm, 8);
  assert.equal(peaks.length, 8);
  assert.ok(peaks[6] > peaks[1], 'Higher energy tail produces larger peak bar');
  assert.equal(peaks[7], 1, 'Peak bin normalizes cleanly to 1.0');

  // Multi-channel mixing: silent ch0 + active ch1 tail should capture ch1 energy
  const ch0 = new Float32Array(400);
  const ch1 = new Float32Array(400);
  for (let i = 200; i < 400; i++) ch1[i] = 0.75;
  const stereoPeaks = generateWaveformPeaksFromChannelData(ch0, 8, [ch1]);
  assert.ok(stereoPeaks[6] > 0.7 && stereoPeaks[1] <= 0.05, 'Extra channels contribute accurately to waveform peaks');

  // Pure silence buffer gates to low baseline (0.03)
  const silence = new Float32Array(400);
  const silencePeaks = generateWaveformPeaksFromChannelData(silence, 8);
  assert.ok(silencePeaks.every((v) => v <= 0.04), 'Pure silence remains flat at baseline');
});

test('applyPipRoundedCornerClip and drawPipBorderOutline clamp border width and radius cleanly', () => {
  const calls: string[] = [];
  const mockCtx = {
    strokeStyle: '',
    lineWidth: 0,
    save: () => calls.push('save'),
    restore: () => calls.push('restore'),
    beginPath: () => calls.push('beginPath'),
    clip: () => calls.push('clip'),
    stroke: () => calls.push('stroke'),
    rect: (...args: number[]) => calls.push(`rect:${args.join(',')}`),
    roundRect: (...args: number[]) => calls.push(`roundRect:${args.join(',')}`),
  } as unknown as CanvasRenderingContext2D;

  applyPipRoundedCornerClip(mockCtx, 0, 0, 100, 60, 0);
  assert.equal(calls.length, 0, 'Radius <= 0.5 skips clip path');

  applyPipRoundedCornerClip(mockCtx, 0, 0, 100, 60, 50);
  assert.ok(calls.includes('roundRect:0,0,100,60,30'), 'Radius clamps to min(w,h)/2 = 30');
  assert.ok(calls.includes('clip'));

  calls.length = 0;
  drawPipBorderOutline(mockCtx, 10, 20, 80, 40, 0, 99, '#00CAE0');
  assert.equal(mockCtx.lineWidth, 24, 'Border width clamps at max 24px');
  assert.equal(mockCtx.strokeStyle, '#00CAE0');
  assert.ok(calls.includes('rect:10,20,80,40'));
  assert.ok(calls.includes('stroke'));
});

test('anamorphic_flare, vhs_tracking and film_gate produce distinct CSS filters and camera transforms', () => {
  const flareFilter = buildClipCanvasFilterString(makeClip({ visualEffect: 'anamorphic_flare' }));
  const vhsFilter = buildClipCanvasFilterString(makeClip({ visualEffect: 'vhs_tracking' }));
  const gateFilter = buildClipCanvasFilterString(makeClip({ visualEffect: 'film_gate' }));

  assert.match(flareFilter, /saturate\(116%\)/);
  assert.match(vhsFilter, /hue-rotate\(-6deg\)/);
  assert.match(gateFilter, /sepia\(14%\)/);

  const flareCam = computeVisualEffectCameraTransform('anamorphic_flare', 1.2, 0.5, 4.0, 1920, 1080);
  const vhsCam = computeVisualEffectCameraTransform('vhs_tracking', 1.2, 0.5, 4.0, 1920, 1080);
  const gateCam = computeVisualEffectCameraTransform('film_gate', 1.2, 0.5, 4.0, 1920, 1080);

  assert.ok(flareCam.scaleMult > 1.03);
  assert.ok(Math.abs(vhsCam.offsetX) > 0);
  assert.ok(gateCam.scaleMult > 1.04);
});

test('resolveVerticalSubtitleLanes keeps multi-line bilingual captions separated and inside viewport bottom', () => {
  const solved = resolveVerticalSubtitleLanes(
    [
      { id: 'primary', desiredCenterY: 450, halfH: 50 },
      { id: 'bilingual', desiredCenterY: 560, halfH: 90 },
    ],
    640,
    { minGap: 16, topMargin: 12, bottomMargin: 20 }
  );
  // Lower bilingual bottom must stay <= 640 - 20 = 620
  assert.ok(solved.bilingual + 90 <= 620, `bilingual bottom overflowed: ${solved.bilingual + 90}`);
  // Upper primary bottom must stay >= 16px above lower bilingual top
  const gap = (solved.bilingual - 90) - (solved.primary + 50);
  assert.ok(gap >= 15.9, `expected >= 16px separation, got ${gap}`);
});

test('validateFilterPreset, validateTransitionPreset, and validateVisualEffectPreset validate full catalogs and aliases', () => {
  for (const f of FILTER_CATALOG) {
    const res = validateFilterPreset(f.id);
    assert.equal(res.valid, true);
    assert.equal(res.normalizedId, f.id);
  }
  assert.equal(validateFilterPreset('noir').normalizedId, 'bw');
  assert.equal(validateFilterPreset('nonexistent_lut_xyz').valid, false);
  assert.equal(validateFilterPreset('nonexistent_lut_xyz').normalizedId, 'none');

  for (const tr of TRANSITION_CATALOG) {
    const res = validateTransitionPreset(tr.id);
    assert.equal(res.valid, true);
    assert.equal(res.normalizedId, tr.id);
    assert.ok(res.clampedDurationSec >= 0.15 && res.clampedDurationSec <= 3.0);
  }
  assert.equal(validateTransitionPreset('dissolve', 99).clampedDurationSec, 3.0);
  assert.equal(validateTransitionPreset('slide', 0.01).clampedDurationSec, 0.15);
  assert.equal(validateTransitionPreset('unknown_tr').valid, false);

  for (const fx of VISUAL_EFFECT_CATALOG) {
    const res = validateVisualEffectPreset(fx.id);
    assert.equal(res.valid, true);
    assert.equal(res.normalizedId, fx.id);
  }
  assert.equal(validateVisualEffectPreset('laser_body').normalizedId, 'neon_outline');
  assert.equal(validateVisualEffectPreset('anamorphic_flare').hasCameraMotion, true);
  assert.equal(validateVisualEffectPreset('unknown_fx').valid, false);
});

test('renderVisualEffectOverlay draws anamorphic_flare, vhs_tracking, and film_gate overlays cleanly', () => {
  const ops: string[] = [];
  const mockGrad = { addColorStop: () => {} };
  const mockCtx = {
    globalCompositeOperation: 'source-over',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 0,
    save: () => ops.push('save'),
    restore: () => ops.push('restore'),
    createLinearGradient: () => mockGrad,
    createRadialGradient: () => mockGrad,
    fillRect: (...args: number[]) => ops.push(`fillRect:${args.join(',')}`),
    strokeRect: (...args: number[]) => ops.push(`strokeRect:${args.join(',')}`),
  } as unknown as CanvasRenderingContext2D;
  const dummySrc = {} as HTMLCanvasElement;

  renderVisualEffectOverlay(mockCtx, dummySrc, 'anamorphic_flare', 1.0, 0.5, 1920, 1080, 1);
  assert.ok(ops.some((o) => o.startsWith('fillRect:')));

  ops.length = 0;
  renderVisualEffectOverlay(mockCtx, dummySrc, 'vhs_tracking', 1.0, 0.5, 1920, 1080, 1);
  assert.ok(ops.filter((o) => o.startsWith('fillRect:')).length >= 3);

  ops.length = 0;
  renderVisualEffectOverlay(mockCtx, dummySrc, 'film_gate', 1.0, 0.5, 1920, 1080, 1);
  assert.ok(ops.filter((o) => o.startsWith('fillRect:')).length >= 3);
  assert.equal(ops.some((o) => o.startsWith('strokeRect:')), false, 'film_gate must not draw SVG-style vector strokeRect');

  ops.length = 0;
  renderVisualEffectOverlay(mockCtx, dummySrc, 'earthquake_hit', 1.0, 0.5, 1920, 1080, 1);
  assert.equal(ops.some((o) => o.startsWith('strokeRect:')), false, 'earthquake_hit must never draw wireframe rectangle');
});

test('resolveColorGradeSummary detects CSS, pixel LUT/HSL, and vignette/tint grading accurately', () => {
  const cleanSummary = resolveColorGradeSummary(makeClip());
  assert.equal(cleanSummary.hasAnyGrade, false);
  assert.equal(cleanSummary.normalizedFilterId, 'none');

  const gradedSummary = resolveColorGradeSummary(
    makeClip({
      filterPreset: 'noir',
      vignette: 25,
      colorWheels: { lift: [0.4, 0] },
    })
  );
  assert.equal(gradedSummary.hasAnyGrade, true);
  assert.equal(gradedSummary.hasPixelGrading, true);
  assert.equal(gradedSummary.hasVignetteOrTint, true);
  assert.equal(gradedSummary.normalizedFilterId, 'bw');
  assert.match(gradedSummary.cssFilter, /grayscale/);
});

test('buildClipMaskGeometryConfig, evaluateClipMaskSummary, and applyMaskClipToContext bridge clip mask shapes and flip compensation to maskGeometry', () => {
  const circleClip = makeClip({
    maskType: 'circle',
    maskFeather: 24,
    maskWidth: 0.6,
    maskHeight: 0.6,
    maskCenterX: 0.3,
    maskCenterY: 0.4,
    maskRotation: 25,
  });

  const cfgNormal = buildClipMaskGeometryConfig('circle', false, circleClip);
  assert.equal(cfgNormal.shape, 'circle');
  assert.equal(cfgNormal.centerX, 0.3);
  assert.equal(cfgNormal.feather, 24);

  const cfgFlipped = buildClipMaskGeometryConfig('split', false, makeClip({ maskType: 'split' }), {
    flipH: true,
  });
  assert.equal(cfgFlipped.shape, 'linear');
  assert.equal(cfgFlipped.rotationDeg, 90, 'flipH mirrors -90deg left-split into +90deg pre-flip space');

  const summary = evaluateClipMaskSummary(circleClip, 1920, 1080);
  assert.ok(summary.featherPx > 0);
  assert.ok(summary.coverageRatio > 0.1 && summary.coverageRatio < 0.5);

  const drawnOps: string[] = [];
  const mockMaskCtx = {
    beginPath: () => drawnOps.push('beginPath'),
    rect: (x: number, y: number, w: number, h: number) => drawnOps.push(`rect:${x},${y},${w},${h}`),
    moveTo: () => drawnOps.push('moveTo'),
    lineTo: () => drawnOps.push('lineTo'),
    bezierCurveTo: () => drawnOps.push('bezier'),
    closePath: () => drawnOps.push('closePath'),
    clip: (rule?: string) => drawnOps.push(`clip:${rule}`),
  } as unknown as CanvasRenderingContext2D;

  applyMaskClipToContext(mockMaskCtx, 'heart', 800, 600, 1, true, makeClip({ maskType: 'heart', maskInvert: true }), -400, -300);
  assert.equal(drawnOps[0], 'beginPath');
  assert.equal(drawnOps[1], 'rect:-400,-300,800,600');
  assert.equal(drawnOps[drawnOps.length - 1], 'clip:evenodd');
});

test('normalizeChromaKeyColorHex and optimized applyChromaKeyRgba match per-pixel computeChromaAlphaPixel exactly', () => {
  assert.equal(normalizeChromaKeyColorHex('green'), '#00FF00');
  assert.equal(normalizeChromaKeyColorHex('blue'), '#0055FF');
  assert.equal(normalizeChromaKeyColorHex('#12abef'), '#12ABEF');

  const samplePixels = [
    [10, 240, 15, 255],   // green screen
    [55, 130, 50, 255],   // dark shadowed green
    [220, 170, 145, 255], // warm skin tone
    [245, 245, 245, 255], // neutral white shirt
    [20, 45, 235, 200],   // blue foreground with partial alpha
  ];
  const flat = new Uint8ClampedArray(samplePixels.flat());
  const opts = { keyColor: '#00FF00', similarity: 0.34, smoothness: 0.18, suppressSpill: false };
  const keyed = applyChromaKeyRgba(flat, opts);

  for (let idx = 0; idx < samplePixels.length; idx++) {
    const [r, g, b, origA] = samplePixels[idx];
    const single = computeChromaAlphaPixel(r, g, b, opts);
    const expectedAlpha = Math.round((origA * single.alpha) / 255);
    assert.equal(keyed[idx * 4 + 3], expectedAlpha, `Pixel ${idx} alpha parity`);
  }
});
