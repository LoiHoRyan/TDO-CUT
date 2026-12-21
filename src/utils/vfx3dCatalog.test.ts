import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  VFX3D_CATALOG_ITEMS,
  VFX3D_FEATURED_IDS,
  VFX3D_CATEGORY_TABS,
  createDefaultVfx3dConfig,
  filterVfx3dCatalog,
  getDefaultVfx3dTimelineScale,
  getVfx3dCatalogItem,
} from './vfx3dCatalog';
import { VFX3D_MODULE_LOADERS } from './vfx3dLoaderMap';
import { computeVfx3dCameraFraming, computeVfx3dCanvasLayout } from './vfx3dEngine';
import { inspectMissingProjectMedia } from './projectDatabase';
import { createDefaultClip, parseTimelineDragPayloadFromTransfer } from './timelineEngine';

test('VFX3D catalog includes all 100 effects with matching lazy loaders and thumbnails', () => {
  assert.equal(VFX3D_CATALOG_ITEMS.length, 100);
  const thumbDir = path.resolve(process.cwd(), 'public', 'assets', 'vfx-thumbs');

  for (const item of VFX3D_CATALOG_ITEMS) {
    assert.equal(typeof VFX3D_MODULE_LOADERS[item.id], 'function', `Missing lazy loader for ${item.id}`);
    const thumbFile = path.join(thumbDir, `${item.id}.webp`);
    assert.ok(fs.existsSync(thumbFile), `Missing thumbnail file for ${item.id}`);
  }
});

test('filterVfx3dCatalog filters featured, categories, search queries, and GPU load accurately', () => {
  const featured = filterVfx3dCatalog('featured');
  assert.equal(featured.length, VFX3D_FEATURED_IDS.size);
  assert.ok(featured.every((x) => x.isFeatured));

  const all = filterVfx3dCatalog('all');
  assert.equal(all.length, 100);
  // Featured items are sorted first in 'all'
  assert.ok(all[0].isFeatured);

  const screenFx = filterVfx3dCatalog('screen');
  assert.equal(screenFx.length, 2);

  const lowOnly = filterVfx3dCatalog('all', 'lightning', 'low');
  assert.ok(lowOnly.length >= 1);
  assert.ok(lowOnly.every((x) => x.loadLevel === 'low'));

  assert.equal(VFX3D_CATEGORY_TABS.length, 12);
});

test('createDefaultVfx3dConfig selects appropriate blendMode and inspectMissingProjectMedia skips 3D VFX clips', () => {
  const explosionCfg = createDefaultVfx3dConfig('fire-explosion');
  assert.equal(explosionCfg.blendMode, 'screen');
  assert.equal(explosionCfg.loop, true);
  assert.ok(getVfx3dCatalogItem('fire-explosion'));

  const smokeCfg = createDefaultVfx3dConfig('smoke-column');
  assert.equal(smokeCfg.blendMode, 'normal');

  const vfxClip = createDefaultClip({
    id: 'vfx-clip-1',
    name: '3D: White-Hot Fireburst',
    trackIndex: 4,
    startTime: 1.0,
    duration: 4.0,
    vfx3dConfig: explosionCfg,
  });
  const missing = inspectMissingProjectMedia([vfxClip]);
  assert.equal(missing.length, 0);
});

test('getDefaultVfx3dTimelineScale and computeVfx3dCanvasLayout frame portrait/landscape VFX without square cropping', () => {
  assert.equal(getDefaultVfx3dTimelineScale('burst'), 100);
  assert.equal(getDefaultVfx3dTimelineScale('screen'), 100);

  const cfg = createDefaultVfx3dConfig('fire-explosion');
  const vfxClip = createDefaultClip({
    id: 'vfx-portrait-1',
    name: '3D: White-Hot Fireburst',
    trackIndex: 4,
    startTime: 0,
    duration: 4.0,
    scale: getDefaultVfx3dTimelineScale('burst'),
    vfx3dConfig: cfg,
  });

  // On 9:16 portrait canvas (1080x1920), draw surface fills the canvas proportionally while selection handle box stays centered
  const layout = computeVfx3dCanvasLayout(1080, 1920, vfxClip, cfg);
  assert.equal(Math.round(layout.drawW), 1080);
  assert.equal(Math.round(layout.drawH), 1920);
  assert.ok(layout.wNorm > 0.45 && layout.wNorm < 0.7);
  assert.ok(layout.xNorm > 0.15 && layout.xNorm < 0.3);

  // Full-screen impact flash keeps full canvas bounds when scale is 100
  const screenCfg = createDefaultVfx3dConfig('impact-frame-2');
  const screenClip = createDefaultClip({
    id: 'vfx-screen-1',
    name: '3D: Impact Frame 2',
    trackIndex: 4,
    startTime: 0,
    duration: 1.5,
    scale: getDefaultVfx3dTimelineScale('screen'),
    vfx3dConfig: screenCfg,
  });
  const screenLayout = computeVfx3dCanvasLayout(1080, 1920, screenClip, screenCfg);
  assert.equal(Math.round(screenLayout.drawW), 1080);
  assert.equal(Math.round(screenLayout.drawH), 1920);
});

test('parseTimelineDragPayloadFromTransfer accepts vfx3d payloads across drag MIME channels', () => {
  const cfg = createDefaultVfx3dConfig('charged-beam');
  const raw = JSON.stringify({
    kind: 'vfx3d',
    name: '3D: Charged Light Cannon',
    duration: 4.0,
    scale: 100,
    vfx3dConfig: cfg,
  });
  const parsed = parseTimelineDragPayloadFromTransfer((mime) =>
    mime === 'application/x-tdocut-drag' ? raw : ''
  );
  assert.ok(parsed);
  assert.equal(parsed?.kind, 'vfx3d');
  assert.equal(parsed?.vfx3dConfig?.effectId, 'charged-beam');
});

test('computeVfx3dCameraFraming widens FOV and pulls camera back on portrait 9:16 ratios', () => {
  const landscape = computeVfx3dCameraFraming(16 / 9, 12);
  assert.equal(landscape.fovDeg, 45);
  assert.equal(landscape.distance, 12);

  const portrait = computeVfx3dCameraFraming(9 / 16, 12);
  assert.ok(portrait.fovDeg > 50 && portrait.fovDeg <= 70);
  assert.ok(portrait.distance > 14);
});
