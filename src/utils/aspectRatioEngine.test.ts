import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ASPECT_RATIO_LIST,
  ASPECT_RATIO_PRESETS,
  computeAspectFitFillRect,
  computeSafeZoneRects,
  resolveExportDimensionsForRatio,
  type AspectRatioId,
} from './aspectRatioEngine.ts';

test('ASPECT_RATIO_PRESETS exposes all 6 standard NLE aspect ratios with accurate geometry', () => {
  const expected: AspectRatioId[] = ['9:16', '16:9', '1:1', '4:3', '4:5', '21:9'];
  assert.equal(ASPECT_RATIO_LIST.length, 6);
  for (const id of expected) {
    const preset = ASPECT_RATIO_PRESETS[id];
    assert.ok(preset, `Missing preset ${id}`);
    assert.ok(
      Math.abs(preset.ratio - preset.widthRatio / preset.heightRatio) < 1e-6,
    );
    assert.ok(preset.defaultResolution.width > 0);
    assert.ok(preset.defaultResolution.height > 0);
  }
});

test('computeAspectFitFillRect computes exact letterbox bars in fit mode and cropped rects in fill mode', () => {
  // 16:9 source (1920x1080) placed into 9:16 frame (1080x1920) in fit mode -> top/bottom bars
  const fitPortrait = computeAspectFitFillRect(1920, 1080, 1080, 1920, 'fit');
  assert.equal(fitPortrait.mode, 'fit');
  assert.equal(fitPortrait.drawRect.width, 1080);
  assert.equal(fitPortrait.drawRect.height, 607.5);
  assert.equal(fitPortrait.drawRect.x, 0);
  assert.equal(fitPortrait.drawRect.y, 656.25);
  assert.equal(fitPortrait.letterboxBars.length, 2);
  assert.equal(fitPortrait.letterboxBars[0].height, 656.25);
  assert.equal(fitPortrait.letterboxBars[1].height, 656.25);

  // 9:16 source (1080x1920) placed into 16:9 frame (1920x1080) in fit mode -> left/right bars
  const fitPillarbox = computeAspectFitFillRect(1080, 1920, 1920, 1080, 'contain');
  assert.equal(fitPillarbox.mode, 'fit');
  assert.equal(fitPillarbox.drawRect.height, 1080);
  assert.equal(fitPillarbox.drawRect.width, 607.5);
  assert.equal(fitPillarbox.letterboxBars.length, 2);
  assert.equal(fitPillarbox.letterboxBars[0].width, 656.25);

  // 16:9 source (1920x1080) in 1:1 square (1080x1080) in fill/cover mode -> center crop
  const fillSquare = computeAspectFitFillRect(1920, 1080, 1080, 1080, 'cover');
  assert.equal(fillSquare.mode, 'fill');
  assert.equal(fillSquare.drawRect.width, 1920);
  assert.equal(fillSquare.drawRect.height, 1080);
  assert.equal(fillSquare.drawRect.x, -420);
  assert.equal(fillSquare.sourceCropRect.x, 420);
  assert.equal(fillSquare.sourceCropRect.width, 1080);
  assert.equal(fillSquare.letterboxBars.length, 0);

  // Anchor bias (anchorX = 0 keeps left edge aligned)
  const fillLeftAnchored = computeAspectFitFillRect(1920, 1080, 1080, 1080, 'fill', {
    anchorX: 0,
  });
  assert.equal(fillLeftAnchored.drawRect.x, 0);
  assert.equal(fillLeftAnchored.sourceCropRect.x, 0);

  // Stretch mode fills exact target without preserving aspect
  const stretched = computeAspectFitFillRect(1920, 1080, 1080, 1080, 'stretch');
  assert.equal(stretched.drawRect.width, 1080);
  assert.equal(stretched.drawRect.height, 1080);
  assert.notEqual(stretched.scaleX, stretched.scaleY);

  assert.throws(() => computeAspectFitFillRect(0, 1080, 1080, 1080, 'fit'));
});

test('computeSafeZoneRects returns nested action/title safe boxes and platform-aware subtitle safe bounds', () => {
  const landscapeZones = computeSafeZoneRects(1920, 1080, '16:9');
  assert.ok(landscapeZones.titleSafe.x > landscapeZones.actionSafe.x);
  assert.ok(landscapeZones.titleSafe.width < landscapeZones.actionSafe.width);
  assert.ok(landscapeZones.subtitleSafe.y >= landscapeZones.canvas.height * 0.7);
  assert.equal(landscapeZones.uiObstructions.length, 0);

  const tiktokZones = computeSafeZoneRects(1080, 1920, '9:16', {
    platformOverlay: 'tiktok',
  });
  assert.equal(tiktokZones.uiObstructions.length, 3);
  // Subtitle safe area must stay clear of right-side action rail and bottom caption overlay
  const bottomObstruction = tiktokZones.uiObstructions[1];
  const rightRailObstruction = tiktokZones.uiObstructions[2];
  assert.ok(
    tiktokZones.subtitleSafe.y + tiktokZones.subtitleSafe.height <= bottomObstruction.y,
  );
  assert.ok(
    tiktokZones.subtitleSafe.x + tiktokZones.subtitleSafe.width <= rightRailObstruction.x,
  );
});

test('resolveExportDimensionsForRatio scales presets and custom ratios with even-pixel alignment', () => {
  assert.deepEqual(
    resolveExportDimensionsForRatio('16:9', '1080p'),
    {
      width: 1920,
      height: 1080,
      aspectRatio: 1.7778,
      shortEdge: 1080,
      longEdge: 1920,
      orientation: 'landscape',
    },
  );

  assert.deepEqual(
    resolveExportDimensionsForRatio('9:16', '720p'),
    {
      width: 720,
      height: 1280,
      aspectRatio: 0.5625,
      shortEdge: 720,
      longEdge: 1280,
      orientation: 'portrait',
    },
  );

  const cinema4k = resolveExportDimensionsForRatio('21:9', '4k', { alignment: 16 });
  assert.equal(cinema4k.height % 16, 0);
  assert.equal(cinema4k.width % 16, 0);
  assert.equal(cinema4k.height, 2160);
  assert.equal(cinema4k.width, 5040);

  const rotated = resolveExportDimensionsForRatio('4:3', '1080p', {
    orientationOverride: 'portrait',
  });
  assert.equal(rotated.width, 1080);
  assert.equal(rotated.height, 1440);
  assert.equal(rotated.orientation, 'portrait');
});
