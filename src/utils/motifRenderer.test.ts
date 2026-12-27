import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultClip } from './timelineEngine.ts';
import {
  MOTIF_PRESET_CATALOG,
  computeMotifFrameMetrics,
  sanitizeSvgMarkup,
  interpolateMotifTemplate,
  renderMotifToCanvas2D,
} from './motifRenderer.ts';

test('MOTIF_PRESET_CATALOG includes core animated code-as-video overlays', () => {
  const ids = MOTIF_PRESET_CATALOG.map((p) => p.id);
  assert.ok(ids.includes('countdown'));
  assert.ok(ids.includes('lower_third'));
  assert.ok(ids.includes('breaking_ticker'));
  assert.ok(ids.includes('progress_bar'));
  assert.ok(ids.includes('audio_visualizer'));
  assert.ok(ids.includes('kpi_card'));
});

test('computeMotifFrameMetrics advances monotonically with bounded easing', () => {
  const m0 = computeMotifFrameMetrics(0, 5);
  const mHalf = computeMotifFrameMetrics(2.5, 5);
  const mEnd = computeMotifFrameMetrics(5, 5);

  assert.equal(m0.progress, 0);
  assert.equal(m0.remainingSec, 5);
  assert.equal(mHalf.progress, 0.5);
  assert.ok(mHalf.easedProgress > 0.5);
  assert.equal(mEnd.progress, 1);
  assert.equal(mEnd.pct, 100);
});

test('sanitizeSvgMarkup strips scripts/event handlers and interpolateMotifTemplate evaluates tokens', () => {
  const dirty = `<svg onload="alert(1)"><script>fetch('x')</script><text>{{title}} {{pct}}% ({{rem}}s)</text></svg>`;
  const metrics = computeMotifFrameMetrics(2, 4);
  const clean = interpolateMotifTemplate(
    dirty,
    { presetId: 'custom_svg', title: 'EXPORT', accentColor: '#00CAE0' },
    metrics
  );
  assert.equal(clean.includes('<script'), false);
  assert.equal(clean.includes('onload='), false);
  assert.equal(clean.includes('EXPORT 50% (2s)'), true);
});

interface MockCanvasLog {
  saveCount: number;
  restoreCount: number;
  fillTexts: string[];
  fillRectCount: number;
  arcCount: number;
  roundRectCount: number;
  clipCount: number;
  alphas: number[];
}

function createMockCanvasContext(): { ctx: CanvasRenderingContext2D; log: MockCanvasLog } {
  const log: MockCanvasLog = {
    saveCount: 0,
    restoreCount: 0,
    fillTexts: [],
    fillRectCount: 0,
    arcCount: 0,
    roundRectCount: 0,
    clipCount: 0,
    alphas: [],
  };
  let currentAlpha = 1;
  const ctx = {
    get globalAlpha() {
      return currentAlpha;
    },
    set globalAlpha(v: number) {
      currentAlpha = v;
      log.alphas.push(v);
    },
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
    lineCap: 'butt',
    font: '16px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    save() {
      log.saveCount++;
    },
    restore() {
      log.restoreCount++;
    },
    translate() {},
    scale() {},
    beginPath() {},
    arc() {
      log.arcCount++;
    },
    rect() {},
    roundRect() {
      log.roundRectCount++;
    },
    fill() {},
    stroke() {},
    clip() {
      log.clipCount++;
    },
    fillRect() {
      log.fillRectCount++;
    },
    fillText(text: string) {
      log.fillTexts.push(String(text));
    },
    measureText(text: string) {
      return { width: String(text).length * 8 };
    },
  } as unknown as CanvasRenderingContext2D;
  return { ctx, log };
}

test('renderMotifToCanvas2D renders all 6 Motif presets across normalized t=0..1 boundaries', () => {
  const presets = [
    'countdown',
    'lower_third',
    'breaking_ticker',
    'progress_bar',
    'audio_visualizer',
    'kpi_card',
  ] as const;

  const duration = 5;
  const startTime = 2;

  for (const presetId of presets) {
    const clip = createDefaultClip({
      id: `motif_${presetId}`,
      name: `Motif ${presetId}`,
      trackIndex: 3,
      startTime,
      duration,
      opacity: 100,
      motifConfig: {
        presetId,
        title: `TITLE_${presetId}`,
        subtitle: `SUB_${presetId}`,
        accentColor: '#00CAE0',
        position: 'bottom',
        paramValue: 200,
      },
    });

    const boundaries = [0, 0.5, 1] as const;
    for (const normT of boundaries) {
      const { ctx, log } = createMockCanvasContext();
      renderMotifToCanvas2D(ctx, 1280, 720, clip, startTime + normT * duration);

      assert.equal(log.saveCount, log.restoreCount, `${presetId} t=${normT} unbalanced save/restore`);
      assert.ok(log.saveCount >= 1, `${presetId} t=${normT} should draw`);
      assert.ok(log.alphas.length >= 1);
      for (const alpha of log.alphas) {
        assert.ok(alpha >= 0 && alpha <= 1, `${presetId} t=${normT} alpha out of [0,1]: ${alpha}`);
      }

      if (presetId === 'countdown') {
        assert.ok(log.arcCount >= 2);
        const expectedSec = normT === 0 ? '5' : normT === 0.5 ? '3' : '0';
        assert.ok(log.fillTexts.includes(expectedSec));
      } else if (presetId === 'progress_bar') {
        const expectedPct = `${Math.round(normT * 100)}%`;
        assert.ok(log.fillTexts.includes(expectedPct));
        assert.ok(log.roundRectCount >= 2);
      } else if (presetId === 'kpi_card') {
        const expectedVal = normT === 0 ? '0%' : normT === 0.5 ? '175%' : '200%';
        assert.ok(log.fillTexts.includes(expectedVal));
      } else if (presetId === 'lower_third') {
        assert.ok(log.fillTexts.some((t) => t.includes('TITLE_lower_third')));
        assert.ok(log.fillTexts.some((t) => t.includes('SUB_lower_third')));
      } else if (presetId === 'breaking_ticker') {
        assert.ok(log.fillRectCount >= 2);
        assert.equal(log.clipCount, 1);
        assert.ok(log.fillTexts.some((t) => t.includes('SUB_breaking_ticker')));
      } else if (presetId === 'audio_visualizer') {
        assert.equal(log.roundRectCount, 28);
        assert.ok(log.fillTexts.includes('TITLE_audio_visualizer'));
      }
    }

    // Out-of-bounds and disabled checks perform no canvas work
    const { ctx: outCtx, log: outLog } = createMockCanvasContext();
    renderMotifToCanvas2D(outCtx, 1280, 720, clip, startTime - 0.01);
    renderMotifToCanvas2D(outCtx, 1280, 720, clip, startTime + duration + 0.01);
    renderMotifToCanvas2D(outCtx, 1280, 720, { ...clip, disabled: true }, startTime + 1);
    assert.equal(outLog.saveCount, 0);
  }
});

test('computeMotifFrameMetrics clamps out-of-range timestamps and degenerate durations', () => {
  const neg = computeMotifFrameMetrics(-3, 5);
  assert.equal(neg.localTimeSec, 0);
  assert.equal(neg.progress, 0);
  assert.equal(neg.easedProgress, 0);
  assert.equal(neg.remainingSec, 5);
  assert.equal(neg.pct, 0);

  const over = computeMotifFrameMetrics(12, 5);
  assert.equal(over.localTimeSec, 5);
  assert.equal(over.progress, 1);
  assert.equal(over.easedProgress, 1);
  assert.equal(over.remainingSec, 0);
  assert.equal(over.pct, 100);

  const nanT = computeMotifFrameMetrics(Number.NaN, 4);
  assert.equal(nanT.progress, 0);
  assert.equal(nanT.durationSec, 4);

  const zeroDur = computeMotifFrameMetrics(0.5, 0);
  assert.equal(zeroDur.durationSec, 0.1);
  assert.equal(zeroDur.progress, 1);
});

test('sanitizeSvgMarkup strips scripts, foreignObject, inline event handlers, and javascript: URIs', () => {
  const malicious = [
    '<svg xmlns="http://www.w3.org/2000/svg" ONLOAD="alert(1)">',
    '<SCRIPT type="text/javascript">window.pwned = true;\n</SCRIPT>',
    '<foreignObject width="100" height="100"><div>html</div></foreignObject>',
    '<a href="JaVaScRiPt :alert(2)" onclick=\'steal()\' onmouseover=hack()>',
    '<rect width="10" height="10" onerror="bad()" />',
    '</a></svg>',
  ].join('\n');

  const cleaned = sanitizeSvgMarkup(malicious);
  assert.equal(/<script/i.test(cleaned), false);
  assert.equal(/<foreignObject/i.test(cleaned), false);
  assert.equal(/\son[a-z]+\s*=/i.test(cleaned), false);
  assert.equal(/javascript\s*:/i.test(cleaned), false);
  assert.equal(cleaned.includes('blocked:alert(2)'), true);
  assert.equal(cleaned.includes('<rect width="10" height="10"'), true);
});

test('interpolateMotifTemplate handles token whitespace, missing accent fallback, and preserves unknown tokens', () => {
  const tpl = `<svg><script>evil()</script><rect fill="{{ accent }}" /><text x="0" y="10">{{ t }}/{{ duration }}|{{  progress  }}|{{ pct }}%|{{ rem }}s|{{title}}|{{subtitle}}|{{unknown_token}}</text></svg>`;
  const metrics = computeMotifFrameMetrics(1.25, 4);
  const rendered = interpolateMotifTemplate(
    tpl,
    {
      presetId: 'custom_svg',
      title: 'LAUNCH & GO',
      subtitle: 'Q4 <Live>',
    },
    metrics
  );

  assert.equal(rendered.includes('<script'), false);
  assert.equal(rendered.includes('fill="#00CAE0"'), true);
  assert.equal(rendered.includes('1.25/4.00|0.3125|31%|3s|LAUNCH & GO|Q4 <Live>|{{unknown_token}}'), true);
});

test('renderMotifToCanvas2D renders all 13 Motion Graphic templates with balanced save/restore and user posX/scale transforms', () => {
  assert.equal(MOTIF_PRESET_CATALOG.length, 13);
  for (const preset of MOTIF_PRESET_CATALOG) {
    for (const frac of [0.05, 0.5, 0.92]) {
      const { ctx, log } = createMockCanvasContext();
      const dur = preset.defaultDurationSec;
      const motifClip = createDefaultClip({
        id: `mg-${preset.id}`,
        name: preset.labelVi,
        trackIndex: 3,
        startTime: 1,
        duration: dur,
        posX: 80,
        posY: -40,
        scale: 115,
        motifConfig: {
          presetId: preset.id,
          title: preset.defaultTitle,
          subtitle: preset.defaultSubtitle,
          accentColor: preset.defaultAccent,
          position: preset.defaultPosition,
          paramValue: preset.defaultParamValue,
        },
      });
      renderMotifToCanvas2D(ctx, 1080, 1920, motifClip, 1 + dur * frac);
      assert.equal(log.saveCount, log.restoreCount, `Preset ${preset.id} at frac=${frac} balanced save/restore`);
      assert.ok(log.fillTexts.length >= 1, `Preset ${preset.id} drew text elements`);
    }
  }
});
