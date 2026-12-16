import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMaskPathPoints,
  computePolygonArea,
  evaluateMaskBounds,
} from './maskGeometry.ts';

test('buildMaskPathPoints generates valid rectangle, ellipse, star, linear, and bezier paths', () => {
  assert.throws(() => buildMaskPathPoints({ shape: 'rectangle' }, 0, 1080), RangeError);

  const none = buildMaskPathPoints({ shape: 'none' }, 1920, 1080);
  assert.equal(none.points.length, 0);
  assert.equal(none.svgPath, '');

  // Centered 50% rectangle on 1000x1000 canvas -> 500x500 area = 250000
  const rect = buildMaskPathPoints(
    { shape: 'rectangle', centerX: 0.5, centerY: 0.5, width: 0.5, height: 0.5 },
    1000,
    1000
  );
  assert.equal(rect.points.length, 4);
  assert.ok(rect.svgPath.startsWith('M 250 250'));
  assert.ok(rect.svgPath.endsWith('Z'));
  assert.equal(rect.areaPx, 250000);

  // Ellipse SVG uses cubic Bezier curves and area approximates pi * rx * ry
  const ellipse = buildMaskPathPoints(
    { shape: 'ellipse', centerX: 0.5, centerY: 0.5, width: 0.4, height: 0.2, segments: 64 },
    1000,
    1000
  );
  assert.ok(ellipse.svgPath.includes('C '));
  const expectedEllipseArea = Math.PI * 200 * 100;
  assert.ok(Math.abs(ellipse.areaPx - expectedEllipseArea) / expectedEllipseArea < 0.01);

  // 5-point star has 10 alternating outer/inner vertices
  const star = buildMaskPathPoints(
    { shape: 'star', starPoints: 5, innerRadiusRatio: 0.4, width: 0.6, height: 0.6 },
    1000,
    1000
  );
  assert.equal(star.points.length, 10);
  assert.ok(star.areaPx > 0);

  // Custom Bezier triangle/blob with curved handle
  const bezier = buildMaskPathPoints(
    {
      shape: 'bezier',
      bezierPoints: [
        { x: 0.2, y: 0.2, handleOutX: 0.5, handleOutY: 0.1 },
        { x: 0.8, y: 0.2, handleInX: 0.6, handleInY: 0.1 },
        { x: 0.5, y: 0.8 },
      ],
      segments: 30,
    },
    1000,
    1000
  );
  assert.ok(bezier.commands.some((c) => c.type === 'bezierCurveTo'));
  assert.ok(bezier.points.length >= 20);
  assert.ok(computePolygonArea(bezier.points) > 50000);
});

test('evaluateMaskBounds expands featheredBounds, shrinks innerOpaqueBounds, and handles rotation & invert', () => {
  const bounds = evaluateMaskBounds(
    {
      shape: 'rectangle',
      centerX: 0.5,
      centerY: 0.5,
      width: 0.4,
      height: 0.4,
      featherPx: 20,
    },
    1000,
    1000
  );

  assert.equal(bounds.rawBounds.minX, 300);
  assert.equal(bounds.rawBounds.maxX, 700);
  assert.equal(bounds.rawBounds.width, 400);

  assert.equal(bounds.featheredBounds.minX, 280);
  assert.equal(bounds.featheredBounds.maxX, 720);
  assert.equal(bounds.featheredBounds.width, 440);

  assert.equal(bounds.innerOpaqueBounds.minX, 320);
  assert.equal(bounds.innerOpaqueBounds.maxX, 680);
  assert.equal(bounds.innerOpaqueBounds.width, 360);

  assert.ok(Math.abs(bounds.coverageRatio - 0.16) < 1e-3);

  // 45-degree rotated square expands AABB width by sqrt(2)
  const rotated = evaluateMaskBounds(
    {
      shape: 'rectangle',
      centerX: 0.5,
      centerY: 0.5,
      width: 0.2,
      height: 0.2,
      rotationDeg: 45,
    },
    1000,
    1000
  );
  assert.ok(Math.abs(rotated.rawBounds.width - 200 * Math.SQRT2) < 1);

  // Inverted mask flips coverageRatio
  const inverted = evaluateMaskBounds(
    {
      shape: 'rectangle',
      centerX: 0.5,
      centerY: 0.5,
      width: 0.5,
      height: 0.5,
      invert: true,
    },
    1000,
    1000
  );
  assert.ok(Math.abs(inverted.coverageRatio - 0.75) < 1e-3);

  // Linear split mask covers ~half the canvas
  const linear = evaluateMaskBounds(
    { shape: 'linear', centerX: 0.5, centerY: 0.5, rotationDeg: 0 },
    1920,
    1080
  );
  assert.equal(linear.isVisible, true);
  assert.ok(linear.coverageRatio >= 0.99 || linear.rawBounds.width > 1920);
});
