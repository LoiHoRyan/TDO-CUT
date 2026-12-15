import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStockArtworkSvg,
  parseHexStops,
  renderTemplateSceneDataUrl,
  resolveStockArtworkSpec,
  synthesizeStockArtworkDataUrl,
} from './templateArtwork.ts';

test('parseHexStops extracts up to 3 hex colors from gradient strings and falls back cleanly', () => {
  assert.deepEqual(parseHexStops('linear-gradient(135deg, #10B981, #3B82F6, #111827)'), [
    '#10B981',
    '#3B82F6',
    '#111827',
  ]);
  assert.deepEqual(parseHexStops('none'), ['#00CAE0', '#1E1B4B', '#0F172A']);
});

test('renderTemplateSceneDataUrl guards cleanly under Node SSR when document is undefined', () => {
  const result = renderTemplateSceneDataUrl({
    id: 'tpl-1',
    gradient: 'linear-gradient(135deg, #F43F5E, #1E293B)',
    badgeText: 'SHORTS',
    aspectRatio: '9:16',
    title: 'Template Test Scene',
    sceneIndex: 0,
    totalScenes: 3,
  });
  assert.equal(result, '');
});

test('resolveStockArtworkSpec maps categories and aspect ratios deterministically', () => {
  const gs = resolveStockArtworkSpec('stock-1', 'GreenScreen_Subscribe_Bell_4K.mp4', 'Phông xanh', '9:16');
  assert.equal(gs.width, 720);
  assert.equal(gs.height, 1280);
  assert.equal(gs.variant, 'greenscreen');
  assert.equal(gs.cleanTitle, 'GreenScreen Subscribe Bell 4K');

  const cinema = resolveStockArtworkSpec('stock-2', 'Cinema_Anamorphic_Bars_Overlay.mp4', 'Overlay', '16:9');
  assert.equal(cinema.width, 1280);
  assert.equal(cinema.height, 720);
  assert.equal(cinema.variant, 'cinema');

  const sq = resolveStockArtworkSpec('brand-0', 'TDO_Cut_Watermark_Corner.png', 'Logo Kênh', '1:1');
  assert.equal(sq.width, 960);
  assert.equal(sq.height, 960);
  assert.equal(sq.variant, 'brand');
});

test('buildStockArtworkSvg escapes XML entities and includes dimension & title markers', () => {
  const svg = buildStockArtworkSvg('stock-9', 'Cyberpunk <Grid> & "Neon"', 'Background', '16:9');
  assert.match(svg, /width="1280" height="720"/);
  assert.match(svg, /&lt;Grid&gt; &amp; &quot;Neon&quot;/);
  assert.ok(!svg.includes('<Grid>'));
});

test('synthesizeStockArtworkDataUrl produces valid crisp SVG data URL under Node SSR and PNG data URL when Canvas is available', () => {
  const ssrUrl = synthesizeStockArtworkDataUrl('stock-0', 'Intro_Countdown_321_Neon.mp4', 'Đếm ngược', '16:9');
  assert.ok(ssrUrl.startsWith('data:image/svg+xml;charset=utf-8,'));
  const decoded = decodeURIComponent(ssrUrl.replace('data:image/svg+xml;charset=utf-8,', ''));
  assert.match(decoded, /Intro Countdown 321 Neon/);
  assert.match(decoded, /ĐẾM NGƯỢC · 16:9/);

  // Simulate browser Canvas environment to verify high-res PNG render path
  const prevDocument = (globalThis as any).document;
  try {
    const fakeCtx = {
      createLinearGradient: () => ({ addColorStop: () => {} }),
      createRadialGradient: () => ({ addColorStop: () => {} }),
      fillRect: () => {},
      beginPath: () => {},
      arc: () => {},
      fill: () => {},
      moveTo: () => {},
      lineTo: () => {},
      stroke: () => {},
      save: () => {},
      restore: () => {},
      setLineDash: () => {},
      rect: () => {},
      roundRect: () => {},
      measureText: () => ({ width: 120 }),
      fillText: () => {},
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      font: '',
      textAlign: 'center',
      textBaseline: 'middle',
      shadowColor: '',
      shadowBlur: 0,
    };
    const createdCanvas = {
      width: 0,
      height: 0,
      getContext: () => fakeCtx,
      toDataURL: (type: string) => `data:${type};base64,MOCKPNG`,
    };
    (globalThis as any).document = {
      createElement: (tag: string) => {
        assert.equal(tag, 'canvas');
        return createdCanvas;
      },
    };

    const pngUrl = synthesizeStockArtworkDataUrl('cloud-3', 'Cloud_BRoll_City_Night_Drone.mp4', 'B-Roll 4K', '9:16');
    assert.equal(pngUrl, 'data:image/png;base64,MOCKPNG');
    assert.equal(createdCanvas.width, 720);
    assert.equal(createdCanvas.height, 1280);
  } finally {
    if (prevDocument === undefined) {
      delete (globalThis as any).document;
    } else {
      (globalThis as any).document = prevDocument;
    }
  }
});
