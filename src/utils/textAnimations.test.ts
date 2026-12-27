import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TEXT_ANIM_PRESETS,
  computeTextAnimationFrame,
  drawAnimatedText,
  estimateWordTimings,
  hasTextAnimation,
  layoutTextBlock,
  needsLetterRendering,
  resolveTextAnimDurations,
  splitLineIntoWords,
  type TextUnitState,
} from './textAnimations';
import { createDefaultClip, splitClipAtPlayhead, type TimelineClip } from './timelineEngine';
import { checkServerExportEligibility } from './serverExportEligibility';

const TEXT = 'Xin chào các bạn';
const clip = (patch: Partial<TimelineClip> = {}): TimelineClip => ({
  ...createDefaultClip({ id: 't', name: 't', trackIndex: 2, startTime: 0, duration: 4 }),
  subtitleText: TEXT,
  ...patch,
});
const words = splitLineIntoWords(TEXT);
const frameAt = (patch: Partial<TimelineClip>, t: number) => computeTextAnimationFrame(clip(patch), words, t);
const isAtRest = (s: TextUnitState) =>
  s.alpha === 1 && s.dx === 0 && s.dy === 0 && s.scaleX === 1 && s.scaleY === 1 && s.rotDeg === 0 && s.blur === 0 && !s.glyph;

test('splitLineIntoWords keeps offsets, combining marks and CJK characters intact', () => {
  assert.deepEqual(words.map((w) => [w.text, w.offset]), [['Xin', 0], ['chào', 4], ['các', 9], ['bạn', 13]]);
  assert.deepEqual(splitLineIntoWords('chào'.normalize('NFD'))[0].chars, ['c', 'h', 'à', 'o']);
  assert.deepEqual(splitLineIntoWords('你好 ok').map((w) => w.text), ['你', '好', 'ok']);
  assert.deepEqual(splitLineIntoWords('👨‍👩‍👧 hi')[0].chars, ['👨‍👩‍👧']);
  assert.deepEqual(splitLineIntoWords('   '), []);
});

test('unknown or empty presets leave the static text path in charge', () => {
  assert.equal(hasTextAnimation(clip()), false);
  assert.equal(hasTextAnimation(clip({ textAnimIn: 'none', karaokeStyle: 'none' })), false);
  assert.equal(hasTextAnimation(clip({ textAnimIn: 'constructor' })), false);
  assert.equal(hasTextAnimation(clip({ karaokeStyle: 'sweep' })), true);
});

test('every entrance hides text at the start and rests afterwards; exits mirror it', () => {
  for (const { id } of TEXT_ANIM_PRESETS.in) {
    const first = frameAt({ textAnimIn: id }, 0);
    assert.ok(![...first.words, ...(first.chars ?? []).flat()].every(isAtRest), `${id} starts away`);
    const done = frameAt({ textAnimIn: id }, 2);
    assert.ok([...done.words, ...(done.chars ?? []).flat()].every(isAtRest), `${id} rests`);
    const last = frameAt({ textAnimOut: id }, 4);
    assert.ok(![...last.words, ...(last.chars ?? []).flat()].every(isAtRest), `${id} leaves`);
    for (let t = 0; t <= 4; t += 1 / 30) {
      const frame = frameAt({ textAnimIn: id, textAnimOut: id }, t);
      for (const s of [...frame.words, ...(frame.chars ?? []).flat()]) {
        assert.ok([s.alpha, s.dx, s.dy, s.scaleX, s.scaleY, s.rotDeg, s.blur].every(Number.isFinite), `${id} at ${t}`);
      }
    }
  }
});

test('typewriter reveals letters one by one with a caret, then backspaces', () => {
  const visible = (t: number) =>
    frameAt({ textAnimIn: 'typewriter', textAnimOut: 'typewriter', textAnimInDuration: 1, textAnimOutDuration: 1 }, t)
      .chars!.flat().filter((s) => s.alpha > 0).length;
  const total = words.reduce((n, w) => n + w.chars.length, 0);
  assert.ok(visible(0.25) < visible(0.5) && visible(0.5) < visible(0.9));
  assert.equal(visible(2), total);
  assert.ok(visible(3.5) < total && visible(3.5) > visible(3.8));
  assert.equal(frameAt({ textAnimIn: 'typewriter' }, 0.45).caretAfterChar, 6, '7 of 13 letters typed');
  assert.equal(frameAt({ textAnimIn: 'typewriter' }, 2).caretAfterChar, null);
});

test('joined scripts are animated word by word', () => {
  const arabic = splitLineIntoWords('مرحبا بكم');
  assert.equal(computeTextAnimationFrame(clip({ textAnimIn: 'letter_pop' }), arabic, 0.1).chars, null);
  const decode = computeTextAnimationFrame(clip({ textAnimIn: 'decode' }), arabic, 0.1);
  assert.ok(decode.words.every((s) => s.glyph === undefined));
});

test('word timings are ordered, contiguous and give longer words more time', () => {
  const timings = estimateWordTimings(['a', 'extraordinary', 'end.'], 3);
  assert.equal(timings[0].start, 0);
  assert.equal(timings[1].start, timings[0].end);
  assert.ok(timings[1].end - timings[1].start > timings[0].end - timings[0].start);
  assert.ok(timings[2].end <= 3);
  assert.deepEqual(estimateWordTimings([], 3), []);
});

test('karaoke highlights exactly one word at a time and sweep never moves backwards', () => {
  let previous = 0;
  for (let t = 0; t < 3.7; t += 0.05) {
    assert.equal(frameAt({ karaokeStyle: 'box' }, t).words.filter((s) => s.box !== undefined).length, 1, `t=${t}`);
    const swept = frameAt({ karaokeStyle: 'sweep' }, t).words.reduce((sum, s) => sum + (s.colorFill ?? 0), 0);
    assert.ok(swept >= previous);
    previous = swept;
  }
  assert.ok(Math.abs(frameAt({ karaokeStyle: 'sweep' }, 3.9).words.reduce((sum, s) => sum + (s.colorFill ?? 0), 0) - 4) < 1e-9);
});

test('entrance and exit shrink together on short captions', () => {
  const { inSec, outSec } = resolveTextAnimDurations(
    clip({ duration: 1, textAnimIn: 'letter_pop', textAnimOut: 'letter_pop', textAnimInDuration: 3, textAnimOutDuration: 1 })
  );
  assert.ok(Math.abs(inSec - 0.75) < 1e-9 && Math.abs(outSec - 0.25) < 1e-9);
});

test('splitting keeps the entrance on the left half and the exit on the right half', () => {
  const { clips } = splitClipAtPlayhead([clip({ textAnimIn: 'letter_pop', textAnimOut: 'letter_fade', textAnimLoop: 'wave' })], 2, 't');
  assert.deepEqual(clips.map((c) => [c.textAnimIn, c.textAnimOut, c.textAnimLoop]), [
    ['letter_pop', 'none', 'wave'],
    ['none', 'letter_fade', 'wave'],
  ]);
});

test('animated captions are never sent to the server as a static sprite', () => {
  const video: TimelineClip = {
    ...createDefaultClip({ id: 'v', name: 'v.mp4', trackIndex: 0, startTime: 0, duration: 4 }),
    mediaKind: 'video', mediaUrl: '/v.mp4', sourceDuration: 4,
  };
  assert.equal(checkServerExportEligibility([video, clip()]).eligible, true);
  for (const patch of [{ textAnimIn: 'letter_pop' }, { textAnimOut: 'letter_pop' }, { textAnimLoop: 'wave' }, { karaokeStyle: 'box' }]) {
    assert.equal(checkServerExportEligibility([video, clip(patch)]).reason, 'unsupported_overlay_property');
  }
  assert.equal(checkServerExportEligibility([{ ...video, visualEffect: 'gpu_oil' }]).eligible, false);
});

test('captions wrap identically at every output size', () => {
  const ctx = {
    font: '',
    letterSpacing: '0px',
    measureText(this: { font: string }, s: string) {
      return { width: s.length * Number(/([\d.]+)px/.exec(this.font)![1]) * 0.5 };
    },
  } as unknown as CanvasRenderingContext2D;
  const caption = clip({ subtitleText: 'Một câu phụ đề khá dài cần được ngắt thành nhiều dòng', fontSize: 40 });
  for (let fontSize = 30; fontSize <= 70; fontSize++) {
    const sized = { ...caption, fontSize };
    const reference = layoutTextBlock(ctx, sized, 1920, 1080, 1);
    for (const h of [360, 480, 720, 1440, 2160]) {
      const layout = layoutTextBlock(ctx, sized, (h * 16) / 9, h, h / 1080);
      assert.deepEqual(layout.lines, reference.lines, `${fontSize} at ${h}p`);
      assert.ok(Math.abs(layout.boxW / h - reference.boxW / 1080) < 1e-3);
    }
  }
});

test('drawAnimatedText balances save/restore and draws every visible letter for all presets', () => {
  let depth = 0;
  let drawn = 0;
  const ctx = new Proxy({ globalAlpha: 1, font: '', letterSpacing: '', filter: 'none' } as Record<string, unknown>, {
    get(target, key: string) {
      if (key in target) return target[key];
      if (key === 'measureText') return (s: string) => ({ width: s.length * 10 });
      if (key === 'createLinearGradient') return () => ({ addColorStop() {} });
      if (key === 'save') return () => { depth++; };
      if (key === 'restore') return () => { depth--; };
      if (key === 'fillText') return () => { drawn++; };
      return () => {};
    },
  }) as unknown as CanvasRenderingContext2D;
  const slots = { in: 'textAnimIn', out: 'textAnimOut', loop: 'textAnimLoop', karaoke: 'karaokeStyle' } as const;
  for (const [slot, key] of Object.entries(slots)) {
    for (const { id } of TEXT_ANIM_PRESETS[slot as keyof typeof slots]) {
      for (const textCurveDeg of [0, 60]) {
        drawn = 0;
        drawAnimatedText(ctx, clip({ [key]: id, textCurveDeg, textBgColor: '#000000', textUnderline: true }), {
          w: 1920, h: 1080, dpiScale: 1, elapsedSec: 2,
        });
        assert.equal(depth, 0, id);
        assert.ok(id === 'reveal' || drawn >= words.length, `${id} drew ${drawn}`);
      }
    }
  }
  drawAnimatedText(ctx, clip({ subtitleText: ' ', name: '', textAnimIn: 'typewriter' }), { w: 1920, h: 1080, dpiScale: 1, elapsedSec: 0 });
  assert.equal(depth, 0);
});

test('inline *keyword* captions route through drawAnimatedText without drawing raw asterisks and block static server sprite export', () => {
  const kwClip = clip({
    subtitleText: 'Giảm ngay *50%* chỉ còn *299K* hôm nay',
    keywordHighlightColor: '#FACC15',
    keywordBgColor: '#E11D48',
    keywordScale: 1.15,
  });
  assert.equal(needsLetterRendering(kwClip), true);

  const drawnStrings: string[] = [];
  let roundRectCalls = 0;
  const ctx = new Proxy({ globalAlpha: 1, font: '', letterSpacing: '', filter: 'none' } as Record<string, unknown>, {
    get(target, key: string) {
      if (key in target) return target[key];
      if (key === 'measureText') return (s: string) => ({ width: s.length * 10 });
      if (key === 'createLinearGradient') return () => ({ addColorStop() {} });
      if (key === 'fillText') return (txt: string) => { drawnStrings.push(String(txt)); };
      if (key === 'roundRect') return () => { roundRectCalls++; };
      return () => {};
    },
  }) as unknown as CanvasRenderingContext2D;

  const layout = drawAnimatedText(ctx, kwClip, { w: 1080, h: 1920, dpiScale: 1, elapsedSec: 1.0 });
  assert.ok(layout.lines.every((l) => !l.includes('*')), 'Layout lines strip raw asterisks');
  assert.ok(drawnStrings.every((s) => !s.includes('*')), 'Canvas fillText never paints literal * delimiters');
  assert.ok(drawnStrings.some((s) => s.includes('50%') || s === '5'), 'Highlighted keyword glyphs are painted');
  assert.ok(roundRectCalls >= 2, 'Keyword background pills are drawn behind *50%* and *299K*');

  const video: TimelineClip = {
    ...createDefaultClip({ id: 'v', name: 'v.mp4', trackIndex: 0, startTime: 0, duration: 4 }),
    mediaKind: 'video',
    mediaUrl: '/v.mp4',
    sourceDuration: 4,
  };
  const elig = checkServerExportEligibility([video, kwClip]);
  assert.equal(elig.eligible, false);
  assert.equal(elig.reason, 'unsupported_overlay_property');
});
