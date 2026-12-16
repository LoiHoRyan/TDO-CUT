import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampBorderRadius,
  computePipPresetRect,
  computeRoundedBorderGeometry,
  solveMultiPipGrid,
} from './pipLayoutEngine.ts';

test('computePipPresetRect positions corner presets with safe margins and aspect ratio clamping', () => {
  const br = computePipPresetRect(
    'bottom-right',
    { width: 1920, height: 1080 },
    { scale: 0.25, safeMarginRatio: 0.05, sourceAspectRatio: 16 / 9, borderRadiusPx: 16 }
  );

  // margin = round(1080 * 0.05) = 54; width = 1920 * 0.25 = 480; height = 270
  assert.equal(br.width, 480);
  assert.equal(br.height, 270);
  assert.equal(br.x, 1920 - 54 - 480);
  assert.equal(br.y, 1080 - 54 - 270);
  assert.equal(br.borderRadius, 16);

  const tl = computePipPresetRect(
    'top-left',
    { width: 1080, height: 1920 },
    { scale: 0.4, marginPx: 40, sourceAspectRatio: 9 / 16 }
  );
  assert.equal(tl.x, 40);
  assert.equal(tl.y, 40);
  assert.equal(tl.width, 432);
  assert.equal(tl.height, 768);

  const center = computePipPresetRect(
    'center',
    { width: 1000, height: 1000 },
    { scale: 0.5 }
  );
  assert.equal(center.x, 250);
  assert.equal(center.y, 250);
  assert.equal(center.centerX, 500);
  assert.equal(center.centerY, 500);
});

test('computePipPresetRect handles split-screen and full presets accurately', () => {
  const left = computePipPresetRect('split-left', { width: 1920, height: 1080 }, { marginPx: 20 });
  const right = computePipPresetRect('split-right', { width: 1920, height: 1080 }, { marginPx: 20 });

  assert.equal(left.x, 20);
  assert.equal(left.y, 20);
  assert.equal(left.width, 930);
  assert.equal(left.height, 1040);
  assert.equal(right.x, 970);
  assert.equal(right.width, 930);
  assert.equal(right.x - (left.x + left.width), 20);

  const top = computePipPresetRect('split-top', { width: 1080, height: 1920 });
  const bottom = computePipPresetRect('split-bottom', { width: 1080, height: 1920 });
  assert.equal(top.y, 0);
  assert.equal(top.height, 960);
  assert.equal(bottom.y, 960);
  assert.equal(bottom.height, 960);

  const full = computePipPresetRect('full', { width: 1280, height: 720 });
  assert.deepEqual(
    { x: full.x, y: full.y, width: full.width, height: full.height },
    { x: 0, y: 0, width: 1280, height: 720 }
  );
});

test('solveMultiPipGrid adapts grid dimensions to landscape/portrait and supports contain-cell & centering', () => {
  const landscape2 = solveMultiPipGrid(
    [{ id: 'a' }, { id: 'b' }],
    { width: 1920, height: 1080 },
    { gapPx: 20, paddingPx: 40, borderRadiusPx: 12 }
  );
  assert.equal(landscape2.columns, 2);
  assert.equal(landscape2.rows, 1);
  assert.equal(landscape2.slots.length, 2);
  assert.equal(landscape2.slots[0].x, 40);
  assert.equal(landscape2.slots[0].width, 910);
  assert.equal(landscape2.slots[1].x, 970);

  const portrait2 = solveMultiPipGrid(
    [{ id: 'a' }, { id: 'b' }],
    { width: 1080, height: 1920 },
    { gapPx: 20, paddingPx: 40 }
  );
  assert.equal(portrait2.columns, 1);
  assert.equal(portrait2.rows, 2);

  // 3 items in a 2x2 grid with centered last row and contain-cell 16:9 aspect
  const centered3 = solveMultiPipGrid(
    [
      { id: 'c1', sourceAspectRatio: 16 / 9 },
      { id: 'c2', sourceAspectRatio: 16 / 9 },
      { id: 'c3', sourceAspectRatio: 16 / 9 },
    ],
    { width: 1000, height: 1000 },
    { columns: 2, gapPx: 20, paddingPx: 40, fitMode: 'contain-cell', centerLastRow: true }
  );
  assert.equal(centered3.columns, 2);
  assert.equal(centered3.rows, 2);
  const third = centered3.slots[2];
  assert.equal(third.row, 1);
  // Centered on 1000px canvas
  assert.equal(third.centerX, 500);
  assert.ok(Math.abs(third.aspectRatio - 16 / 9) < 0.01);

  const empty = solveMultiPipGrid([], { width: 1920, height: 1080 });
  assert.equal(empty.columns, 0);
  assert.equal(empty.slots.length, 0);
});

test('clampBorderRadius and computeRoundedBorderGeometry prevent corner overlap and compute inner rect', () => {
  assert.equal(clampBorderRadius(100, 60, 50), 30);
  assert.equal(clampBorderRadius(100, 60, -10), 0);

  const geom = computeRoundedBorderGeometry(
    { x: 10, y: 20, width: 200, height: 100 },
    80,
    6
  );
  assert.equal(geom.topLeft, 50);
  assert.equal(geom.bottomRight, 50);
  assert.equal(geom.strokeInset, 3);
  assert.deepEqual(geom.innerRect, {
    x: 16,
    y: 26,
    width: 188,
    height: 88,
    radius: 44,
  });
});
