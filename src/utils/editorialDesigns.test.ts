import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COVER_LAYOUTS,
  COVER_PALETTES,
  renderEditorialCoverDataUrl,
  renderTemplateStoryboardSlideDataUrl,
  resolveCoverDimensions,
  resolveCoverLayout,
  resolveCoverPalette,
} from './editorialDesigns.ts';

test('COVER_LAYOUTS and COVER_PALETTES provide 6 distinct layouts and 6 curated palettes', () => {
  assert.equal(COVER_LAYOUTS.length, 6);
  assert.equal(COVER_PALETTES.length, 6);
  assert.equal(new Set(COVER_LAYOUTS.map((l) => l.id)).size, 6);
  assert.equal(new Set(COVER_PALETTES.map((p) => p.id)).size, 6);
});

test('resolveCoverDimensions maps 16:9, 9:16, and 1:1 to standard HD publishing resolutions', () => {
  assert.deepEqual(resolveCoverDimensions('16:9'), { width: 1280, height: 720 });
  assert.deepEqual(resolveCoverDimensions('9:16'), { width: 1080, height: 1920 });
  assert.deepEqual(resolveCoverDimensions('1:1'), { width: 1080, height: 1080 });
});

test('resolveCoverLayout and resolveCoverPalette fall back gracefully for unknown IDs', () => {
  assert.equal(resolveCoverLayout('film_minimal').id, 'film_minimal');
  assert.equal(resolveCoverLayout('unknown' as any).id, 'creator_bold');
  assert.equal(resolveCoverPalette('editorial_paper').id, 'editorial_paper');
  assert.equal(resolveCoverPalette('missing').id, 'sun_yellow');
});

test('renderEditorialCoverDataUrl and renderTemplateStoryboardSlideDataUrl guard safely under SSR and render under Canvas', () => {
  assert.equal(
    renderEditorialCoverDataUrl({
      layoutId: 'creator_bold',
      paletteId: 'sun_yellow',
      fontId: 'oswald',
      aspectRatio: '16:9',
      eyebrow: 'TEST',
      headline: 'HEADLINE',
      subheadline: 'SUB',
      badgeText: 'NEW',
    }),
    ''
  );
  assert.equal(
    renderTemplateStoryboardSlideDataUrl({
      sceneIndex: 0,
      totalScenes: 4,
      aspectRatio: '9:16',
      paletteId: 'crimson_news',
      layoutId: 'shorts_hook',
      sceneTitle: 'Hook 3s',
      sceneHint: 'Thay video của bạn vào đây',
      templateTag: 'SHORTS',
    }),
    ''
  );

  const prevDoc = (globalThis as any).document;
  try {
    const ops: string[] = [];
    const fakeCtx = {
      createLinearGradient: () => ({ addColorStop: () => {} }),
      createRadialGradient: () => ({ addColorStop: () => {} }),
      fillRect: () => ops.push('fillRect'),
      strokeRect: () => {},
      beginPath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      closePath: () => {},
      arc: () => {},
      fill: () => {},
      stroke: () => {},
      save: () => {},
      restore: () => {},
      translate: () => {},
      rotate: () => {},
      drawImage: () => ops.push('drawImage'),
      roundRect: () => {},
      rect: () => {},
      measureText: (txt: string) => ({ width: txt.length * 10 }),
      fillText: (txt: string) => ops.push(`text:${txt}`),
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      font: '',
      textAlign: 'left',
      textBaseline: 'top',
      shadowColor: '',
      shadowBlur: 0,
    };
    const fakeCanvas = {
      width: 0,
      height: 0,
      getContext: () => fakeCtx,
      toDataURL: (t: string) => `data:${t};base64,EDITORIAL_PNG`,
    };
    (globalThis as any).document = { createElement: () => fakeCanvas };

    for (const layout of COVER_LAYOUTS) {
      ops.length = 0;
      const out = renderEditorialCoverDataUrl(
        {
          layoutId: layout.id,
          paletteId: layout.defaultPaletteId,
          fontId: layout.defaultFontId,
          aspectRatio: layout.defaultRatio,
          eyebrow: layout.sampleEyebrow,
          headline: layout.sampleHeadline,
          subheadline: layout.sampleSubheadline,
          badgeText: layout.sampleBadge,
        },
        { element: {} as any, width: 1920, height: 1080 }
      );
      assert.equal(out, 'data:image/png;base64,EDITORIAL_PNG');
      assert.ok(ops.some((o) => o.startsWith('text:')), `expected text render for ${layout.id}`);
    }

    ops.length = 0;
    const cleanBg = renderEditorialCoverDataUrl({
      layoutId: 'creator_bold',
      paletteId: 'sun_yellow',
      fontId: 'oswald',
      aspectRatio: '16:9',
      eyebrow: 'SKIP',
      headline: 'SKIP',
      subheadline: 'SKIP',
      badgeText: 'SKIP',
      includeText: false,
    });
    assert.equal(cleanBg, 'data:image/png;base64,EDITORIAL_PNG');
    assert.ok(!ops.some((o) => o.startsWith('text:')), 'includeText=false must omit baked headline text');
  } finally {
    if (prevDoc === undefined) delete (globalThis as any).document;
    else (globalThis as any).document = prevDoc;
  }
});
