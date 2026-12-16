import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeRelativeLuminance,
  computeWcagContrastRatio,
  evaluateWcagLegibility,
  extractDominantColors,
  parseHexColor,
  recommendSubtitleColors,
  rgbToHex,
} from './colorPaletteExtractor.ts';

function createSolidFrame(
  width: number,
  height: number,
  r: number,
  g: number,
  b: number,
  a = 255
): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < buf.length; i += 4) {
    buf[i] = r;
    buf[i + 1] = g;
    buf[i + 2] = b;
    buf[i + 3] = a;
  }
  return buf;
}

function createSplitFrame(
  width: number,
  height: number,
  topRgb: [number, number, number],
  bottomRgb: [number, number, number]
): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  const splitY = Math.floor(height / 2);
  for (let y = 0; y < height; y++) {
    const [r, g, b] = y < splitY ? topRgb : bottomRgb;
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      buf[idx] = r;
      buf[idx + 1] = g;
      buf[idx + 2] = b;
      buf[idx + 3] = 255;
    }
  }
  return buf;
}

test('WCAG 2.1 luminance and contrast ratio match standard reference values', () => {
  assert.equal(rgbToHex({ r: 255, g: 217, b: 90 }), '#FFD95A');
  assert.deepEqual(parseHexColor('#0F0'), { r: 0, g: 255, b: 0 });
  assert.equal(computeRelativeLuminance('#000000'), 0);
  assert.equal(computeRelativeLuminance('#FFFFFF'), 1);
  assert.equal(computeWcagContrastRatio('#FFFFFF', '#000000'), 21);

  const evalPass = evaluateWcagLegibility('#111827', '#F8FAFC');
  assert.equal(evalPass.passesAAA, true);
  assert.equal(evalPass.grade, 'AAA');

  const evalFail = evaluateWcagLegibility('#9CA3AF', '#D1D5DB');
  assert.equal(evalFail.passesAA, false);
  assert.equal(evalFail.grade, 'Fail');
});

test('extractDominantColors extracts accurate swatches via both median-cut and quantized-histogram', () => {
  // 20x20 frame: top half crimson (220, 30, 60), bottom half deep navy (15, 35, 90)
  const frame = createSplitFrame(20, 20, [220, 30, 60], [15, 35, 90]);

  const medianCut = extractDominantColors(frame, { maxColors: 4, method: 'median-cut', stride: 1 });
  assert.equal(medianCut.sampledPixels, 400);
  assert.equal(medianCut.colors.length, 2);
  const hexSet = new Set(medianCut.colors.map((c) => c.hex));
  assert.ok(hexSet.has('#DC1E3C'));
  assert.ok(hexSet.has('#0F235A'));

  const histogram = extractDominantColors(frame, {
    maxColors: 4,
    method: 'quantized-histogram',
    stride: 1,
  });
  assert.equal(histogram.colors.length, 2);
  assert.equal(histogram.colors[0].ratio, 0.5);
});

test('recommendSubtitleColors selects high-contrast foreground/outline and adds backdrop on mixed regions', () => {
  const darkFrame = createSolidFrame(32, 32, 16, 24, 40);
  const darkRec = recommendSubtitleColors(darkFrame, 32, 32);
  assert.equal(darkRec.foregroundHex, '#FFFFFF');
  assert.equal(darkRec.outlineHex, '#000000');
  assert.equal(darkRec.backgroundBoxHex, null);
  assert.ok(darkRec.minContrastAgainstPalette >= 12);

  const brightFrame = createSolidFrame(32, 32, 245, 245, 240);
  const brightRec = recommendSubtitleColors(brightFrame, 32, 32);
  assert.equal(brightRec.foregroundHex, '#000000');
  assert.equal(brightRec.outlineHex, '#FFFFFF');
  assert.equal(brightRec.backgroundBoxHex, null);
  assert.ok(brightRec.minContrastAgainstPalette >= 12);

  const customBrightRec = recommendSubtitleColors(brightFrame, 32, 32, {
    candidateForegrounds: ['#FFFFFF', '#111827'],
  });
  assert.equal(customBrightRec.foregroundHex, '#111827');

  // Mixed black & white split inside the bottom subtitle region forces translucent backdrop pill
  const mixedBottom = createSplitFrame(32, 32, [0, 0, 0], [255, 255, 255]);
  const mixedRec = recommendSubtitleColors(mixedBottom, 32, 32, {
    region: { x: 0, y: 0, width: 32, height: 32, frameWidth: 32, frameHeight: 32 },
  });
  assert.ok(mixedRec.backgroundBoxHex !== null);
  assert.ok(mixedRec.backgroundBoxAlpha > 0);
});
