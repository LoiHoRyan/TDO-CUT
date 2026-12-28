import type { TimelineClip } from './timelineEngine';
import {
  formatCanvasFontDeclaration,
  needsCanvasFauxItalic,
  resolveColorWithAlpha,
} from './textStylePresets';
import {
  hasInlineKeywordMarkup,
  isWordInKeywordRanges,
  parseInlineKeywordSegments,
  stripInlineKeywordMarkers,
} from './vietnameseCaptions';

/**
 * Per-letter and per-word text animation, plus karaoke captions.
 *
 * Preview and export both draw animated text through `drawAnimatedText`, so a frame depends only on
 * the clip, the canvas size and the time inside the clip. Randomness is hashed, never `Math.random`.
 */

export type TextAnimSlot = 'in' | 'out' | 'loop' | 'karaoke';

export interface TextAnimPreset {
  id: string;
  label: string;
  labelEn: string;
}

export const DEFAULT_TEXT_ANIM_SEC = 0.8;
export const MIN_TEXT_ANIM_SEC = 0.2;
export const MAX_TEXT_ANIM_SEC = 3;
export const DEFAULT_KARAOKE_COLOR = '#FACC15';

/** Captions usually linger briefly after the last spoken word. */
const KARAOKE_SPEECH_SHARE = 0.94;

/** How one letter or word is drawn. Offsets are in font-size units, so they scale with the canvas. */
export interface TextUnitState {
  alpha: number;
  dx: number;
  dy: number;
  scaleX: number;
  scaleY: number;
  rotDeg: number;
  /** Blur radius in font-size units; only applied to whole words */
  blur: number;
  color?: string;
  /** 0..1 part of the unit already painted with `color`, left to right */
  colorFill?: number;
  /** Replaces the drawn character, e.g. while decoding */
  glyph?: string;
  /** 0..1 opacity of the highlight box behind a word */
  box?: number;
  /** 0..1 width of the underline below a word */
  underline?: number;
  boxColor?: string;
}

const REST_STATE: Readonly<TextUnitState> = {
  alpha: 1,
  dx: 0,
  dy: 0,
  scaleX: 1,
  scaleY: 1,
  rotDeg: 0,
  blur: 0,
};

type UnitEffect = (hidden: number, index: number, timeSec: number, char: string) => Partial<TextUnitState>;

interface EnterExitDefinition extends TextAnimPreset {
  unit: 'char' | 'word';
  /** Share of the duration spent staggering the units; the rest is each unit's own movement */
  stagger: number;
  ease: (t: number) => number;
  /** `hidden` is 1 when the unit is fully away and 0 at rest */
  effect: UnitEffect;
  caret?: boolean;
}

const linear = (t: number) => t;
const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;
const easeOutBack = (t: number) => 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2;
const easeOutBounce = (t: number): number => {
  if (t < 1 / 2.75) return 7.5625 * t * t;
  if (t < 2 / 2.75) return 7.5625 * (t - 1.5 / 2.75) ** 2 + 0.75;
  if (t < 2.5 / 2.75) return 7.5625 * (t - 2.25 / 2.75) ** 2 + 0.9375;
  return 7.5625 * (t - 2.625 / 2.75) ** 2 + 0.984375;
};
const clamp01 = (v: number) => (v <= 0 || !Number.isFinite(v) ? 0 : v >= 1 ? 1 : v);

/** Deterministic pseudo-random value in 0..1. */
function hash01(a: number, b = 0): number {
  const s = Math.sin(a * 127.1 + b * 311.7 + 17.3) * 43758.5453;
  return s - Math.floor(s);
}

const SCRAMBLE_GLYPHS = Array.from('ABCDEFGHKLMNPQRSTUVXYZ0123456789#%&@$');

const fadeQuick = (hidden: number) => clamp01((1 - hidden) * 1.8);

const ENTER_EXIT: Record<string, EnterExitDefinition> = {
  typewriter: {
    id: 'typewriter', label: 'Gõ máy chữ', labelEn: 'Typewriter', unit: 'char', stagger: 0.999, ease: linear, caret: true,
    effect: (hidden) => ({ alpha: hidden > 0 ? 0 : 1 }),
  },
  letter_fade: {
    id: 'letter_fade', label: 'Hiện từng chữ', labelEn: 'Letter fade', unit: 'char', stagger: 0.65, ease: linear,
    effect: (hidden) => ({ alpha: 1 - hidden }),
  },
  letter_rise: {
    id: 'letter_rise', label: 'Trồi lên', labelEn: 'Rise', unit: 'char', stagger: 0.6, ease: easeOutCubic,
    effect: (hidden) => ({ alpha: fadeQuick(hidden), dy: hidden * 0.9 }),
  },
  letter_drop: {
    id: 'letter_drop', label: 'Rơi nảy', labelEn: 'Drop bounce', unit: 'char', stagger: 0.55, ease: easeOutBounce,
    effect: (hidden) => ({ alpha: clamp01((1 - hidden) * 6), dy: hidden * -1.6 }),
  },
  letter_pop: {
    id: 'letter_pop', label: 'Bật nảy', labelEn: 'Pop', unit: 'char', stagger: 0.6, ease: easeOutBack,
    effect: (hidden) => ({ alpha: clamp01((1 - hidden) * 3), scaleX: 1 - hidden, scaleY: 1 - hidden }),
  },
  letter_spin: {
    id: 'letter_spin', label: 'Xoay vào', labelEn: 'Spin', unit: 'char', stagger: 0.55, ease: easeOutCubic,
    effect: (hidden) => ({
      alpha: fadeQuick(hidden), rotDeg: hidden * -220, scaleX: 1 - hidden * 0.7, scaleY: 1 - hidden * 0.7,
    }),
  },
  letter_flip: {
    id: 'letter_flip', label: 'Lật thẻ', labelEn: 'Flip', unit: 'char', stagger: 0.6, ease: easeOutBack,
    effect: (hidden) => ({ alpha: clamp01((1 - hidden) * 3), scaleX: Math.cos(clamp01(hidden) * Math.PI * 0.5) }),
  },
  letter_scatter: {
    id: 'letter_scatter', label: 'Tụ mảnh vỡ', labelEn: 'Scatter', unit: 'char', stagger: 0.35, ease: easeOutCubic,
    effect: (hidden, index) => ({
      alpha: fadeQuick(hidden),
      dx: hidden * (hash01(index, 1) - 0.5) * 9,
      dy: hidden * (hash01(index, 2) - 0.5) * 6,
      rotDeg: hidden * (hash01(index, 3) - 0.5) * 360,
    }),
  },
  letter_wave: {
    id: 'letter_wave', label: 'Sóng cuộn', labelEn: 'Wave', unit: 'char', stagger: 0.6, ease: linear,
    effect: (hidden) => ({
      alpha: fadeQuick(hidden), dy: Math.sin(hidden * Math.PI * 2) * 0.55 * hidden + hidden * 0.35, rotDeg: hidden * 18,
    }),
  },
  decode: {
    id: 'decode', label: 'Giải mã', labelEn: 'Decode', unit: 'char', stagger: 0.75, ease: linear,
    effect: (hidden, index, timeSec, char) =>
      hidden > 0 && char.trim()
        ? {
            alpha: hidden >= 1 ? 0.35 : 0.9,
            glyph: SCRAMBLE_GLYPHS[Math.floor(hash01(index, Math.floor(timeSec * 18)) * SCRAMBLE_GLYPHS.length)],
          }
        : {},
  },
  neon_flicker: {
    id: 'neon_flicker', label: 'Đèn neon chập chờn', labelEn: 'Neon flicker', unit: 'char', stagger: 0.4, ease: linear,
    effect: (hidden, index, timeSec) => ({
      alpha: hidden <= 0 ? 1 : hash01(index, Math.floor(timeSec * 24)) > 0.25 + hidden * 0.7 ? 1 : 0.08,
    }),
  },
  word_zoom: {
    id: 'word_zoom', label: 'Đập từng từ', labelEn: 'Word punch', unit: 'word', stagger: 0.65, ease: easeOutCubic,
    effect: (hidden) => ({ alpha: fadeQuick(hidden), scaleX: 1 + hidden * 1.6, scaleY: 1 + hidden * 1.6 }),
  },
  word_slide: {
    id: 'word_slide', label: 'Trượt từng từ', labelEn: 'Word slide', unit: 'word', stagger: 0.6, ease: easeOutCubic,
    effect: (hidden) => ({ alpha: fadeQuick(hidden), dx: hidden * -1.8 }),
  },
  word_blur: {
    id: 'word_blur', label: 'Rõ nét dần', labelEn: 'Word focus', unit: 'word', stagger: 0.55, ease: easeOutCubic,
    effect: (hidden) => ({ alpha: 1 - hidden, blur: hidden * 0.35, scaleX: 1 + hidden * 0.12, scaleY: 1 + hidden * 0.12 }),
  },
  word_stretch: {
    id: 'word_stretch', label: 'Kéo giãn', labelEn: 'Stretch', unit: 'word', stagger: 0.55, ease: easeOutBack,
    effect: (hidden) => ({ alpha: fadeQuick(hidden), scaleX: 1 + hidden * 0.9, scaleY: Math.max(0.05, 1 - hidden) }),
  },
};

interface LoopDefinition extends TextAnimPreset {
  unit: 'char' | 'word';
  effect: (timeSec: number, index: number, count: number) => Partial<TextUnitState>;
}

const LOOPS: Record<string, LoopDefinition> = {
  wave: {
    id: 'wave', label: 'Gợn sóng', labelEn: 'Wave', unit: 'char',
    effect: (t, i) => ({ dy: Math.sin(t * 5 - i * 0.55) * 0.16 }),
  },
  bounce: {
    id: 'bounce', label: 'Nhún nhảy', labelEn: 'Bounce', unit: 'char',
    effect: (t, i) => ({ dy: -Math.max(0, Math.sin(t * 6 - i * 0.5)) * 0.32 }),
  },
  jiggle: {
    id: 'jiggle', label: 'Rung lắc', labelEn: 'Jiggle', unit: 'char',
    effect: (t, i) => {
      const step = Math.floor(t * 12);
      return {
        dx: (hash01(i, step) - 0.5) * 0.09, dy: (hash01(i, step + 99) - 0.5) * 0.09, rotDeg: (hash01(i, step + 7) - 0.5) * 9,
      };
    },
  },
  swing: {
    id: 'swing', label: 'Đung đưa', labelEn: 'Swing', unit: 'char',
    effect: (t, i) => ({ rotDeg: Math.sin(t * 4 - i * 0.4) * 11 }),
  },
  rainbow: {
    id: 'rainbow', label: 'Cầu vồng', labelEn: 'Rainbow', unit: 'char',
    effect: (t, i) => ({ color: `hsl(${Math.round((((t * 140 - i * 22) % 360) + 360) % 360)}, 95%, 62%)` }),
  },
  shimmer: {
    id: 'shimmer', label: 'Lướt sáng', labelEn: 'Shimmer', unit: 'char',
    effect: (t, i, count) => {
      const head = ((t * 0.7) % 1) * (count + 8) - 4;
      const glow = clamp01(1 - Math.abs(i - head) / 3);
      return { alpha: 0.62 + 0.38 * glow, scaleX: 1 + glow * 0.1, scaleY: 1 + glow * 0.1 };
    },
  },
  heartbeat: {
    id: 'heartbeat', label: 'Nhịp tim', labelEn: 'Heartbeat', unit: 'word',
    effect: (t) => {
      const beat = (t * 1.25) % 1;
      const pulse = Math.exp(-(((beat - 0.12) / 0.06) ** 2)) + 0.6 * Math.exp(-(((beat - 0.34) / 0.07) ** 2));
      return { scaleX: 1 + pulse * 0.16, scaleY: 1 + pulse * 0.16 };
    },
  },
  float: {
    id: 'float', label: 'Bồng bềnh', labelEn: 'Float', unit: 'word',
    effect: (t, i) => ({ dy: Math.sin(t * 2 + i * 1.3) * 0.12, rotDeg: Math.sin(t * 1.6 + i) * 2.4 }),
  },
};

export type KaraokeStyle = 'color' | 'sweep' | 'pop' | 'box' | 'capcut_pill' | 'underline' | 'reveal';

const KARAOKE_PRESETS: Array<TextAnimPreset & { id: KaraokeStyle }> = [
  { id: 'capcut_pill', label: 'Hộp sáng từng từ (CapCut Pill)', labelEn: 'CapCut word pill' },
  { id: 'sweep', label: 'Quét màu karaoke', labelEn: 'Karaoke sweep' },
  { id: 'color', label: 'Đổi màu từng từ', labelEn: 'Word color' },
  { id: 'pop', label: 'Phóng to từ đang nói', labelEn: 'Word pop' },
  { id: 'box', label: 'Khung nền từ đang nói', labelEn: 'Word box' },
  { id: 'underline', label: 'Gạch chân từ đang nói', labelEn: 'Word underline' },
  { id: 'reveal', label: 'Nói đến đâu hiện đến đó', labelEn: 'Reveal as spoken' },
];

const toPreset = ({ id, label, labelEn }: TextAnimPreset): TextAnimPreset => ({ id, label, labelEn });

export const TEXT_ANIM_PRESETS: Record<TextAnimSlot, TextAnimPreset[]> = {
  in: Object.values(ENTER_EXIT).map(toPreset),
  out: Object.values(ENTER_EXIT).map(toPreset),
  loop: Object.values(LOOPS).map(toPreset),
  karaoke: KARAOKE_PRESETS.map(toPreset),
};

const isKaraokeStyle = (id: string | undefined): id is KaraokeStyle =>
  KARAOKE_PRESETS.some((preset) => preset.id === id);

function lookup<T>(table: Record<string, T>, id: string | undefined): T | undefined {
  return id && Object.prototype.hasOwnProperty.call(table, id) ? table[id] : undefined;
}

function resolveClipAnimations(clip: TimelineClip) {
  return {
    enter: lookup(ENTER_EXIT, clip.textAnimIn),
    exit: lookup(ENTER_EXIT, clip.textAnimOut),
    loop: lookup(LOOPS, clip.textAnimLoop),
    karaoke: isKaraokeStyle(clip.karaokeStyle) ? clip.karaokeStyle : undefined,
  };
}

/** True when any letter, word or karaoke animation is active on the clip. */
export function hasTextAnimation(clip: TimelineClip): boolean {
  const { enter, exit, loop, karaoke } = resolveClipAnimations(clip);
  return Boolean(enter || exit || loop || karaoke);
}

/** Below this bend, text is drawn as a straight line. */
const MIN_CURVE_DEG = 3;

/** True when a caption must be drawn letter by letter / word by word with `drawAnimatedText`. */
export function needsLetterRendering(clip: TimelineClip): boolean {
  return (
    hasTextAnimation(clip) ||
    Math.abs(clip.textCurveDeg || 0) >= MIN_CURVE_DEG ||
    hasInlineKeywordMarkup(clip.subtitleText)
  );
}

/** Entrance and exit lengths, shortened so they never overlap inside a short clip. */
export function resolveTextAnimDurations(clip: TimelineClip): { inSec: number; outSec: number } {
  const { enter, exit } = resolveClipAnimations(clip);
  const read = (value: number | undefined) =>
    Math.max(MIN_TEXT_ANIM_SEC, Math.min(MAX_TEXT_ANIM_SEC, value || DEFAULT_TEXT_ANIM_SEC));
  const inSec = enter ? read(clip.textAnimInDuration) : 0;
  const outSec = exit ? read(clip.textAnimOutDuration) : 0;
  const fit = Math.min(1, Math.max(0, clip.duration) / Math.max(0.001, inSec + outSec));
  return { inSec: inSec * fit, outSec: outSec * fit };
}

/** 1 while unit `index` is still away, 0 once it has arrived. */
function staggeredHidden(def: EnterExitDefinition, elapsedSec: number, totalSec: number, index: number, count: number): number {
  if (totalSec <= 0) return 0;
  const delay = count > 1 ? (index / (count - 1)) * def.stagger * totalSec : 0;
  const t = clamp01((elapsedSec - delay) / Math.max(0.0001, (1 - def.stagger) * totalSec));
  return t >= 1 ? 0 : 1 - def.ease(t);
}

function mergeState(target: TextUnitState, patch: Partial<TextUnitState>): void {
  if (patch.alpha !== undefined) target.alpha *= patch.alpha;
  target.dx += patch.dx ?? 0;
  target.dy += patch.dy ?? 0;
  target.scaleX *= patch.scaleX ?? 1;
  target.scaleY *= patch.scaleY ?? 1;
  target.rotDeg += patch.rotDeg ?? 0;
  target.blur += patch.blur ?? 0;
  if (patch.color !== undefined) target.color = patch.color;
  if (patch.colorFill !== undefined) target.colorFill = patch.colorFill;
  if (patch.glyph !== undefined) target.glyph = patch.glyph;
  if (patch.box !== undefined) target.box = patch.box;
  if (patch.boxColor !== undefined) target.boxColor = patch.boxColor;
  if (patch.underline !== undefined) target.underline = patch.underline;
}

function splitGraphemes(text: string): string[] {
  const normalized = text.normalize('NFC');
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    return Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(normalized), (s) => s.segment);
  }
  return Array.from(normalized);
}

const CJK_CHAR = /[\u3040-\u30ff\u3400-\u9fff]/;
/** Letters of these scripts join or reorder, so they cannot be drawn one at a time. */
const JOINED_SCRIPT = /[\u0590-\u08ff\u0900-\u0dff\u0e00-\u0eff\u0f00-\u109f\u1780-\u17ff\ufb1d-\ufdff\ufe70-\ufeff]/;

export interface TextWord {
  text: string;
  chars: string[];
  /** Position of the first character within the line, in UTF-16 units */
  offset: number;
  /** True when the word was wrapped in `*keyword*` inline emphasis markup */
  isKeyword?: boolean;
}

/** Splits a line into animatable words. Chinese and Japanese characters each count as one word. */
export function splitLineIntoWords(
  line: string,
  keywordRanges?: ReadonlyArray<readonly [number, number]>
): TextWord[] {
  const words: TextWord[] = [];
  let current: TextWord | null = null;
  let offset = 0;
  for (const char of splitGraphemes(line)) {
    if (!char.trim()) {
      current = null;
    } else if (CJK_CHAR.test(char)) {
      const isKw = keywordRanges ? isWordInKeywordRanges(offset, offset + char.length, keywordRanges) : false;
      words.push({ text: char, chars: [char], offset, ...(isKw ? { isKeyword: true } : {}) });
      current = null;
    } else {
      if (!current) {
        current = { text: '', chars: [], offset };
        words.push(current);
      }
      current.text += char;
      current.chars.push(char);
      if (keywordRanges && isWordInKeywordRanges(current.offset, offset + char.length, keywordRanges)) {
        current.isKeyword = true;
      }
    }
    offset += char.length;
  }
  return words;
}

/**
 * Estimates when each word is spoken. Captions carry no per-word timestamps, so time is shared out by
 * word length, with a constant part because short words still take time to say.
 */
export function estimateWordTimings(words: string[], durationSec: number): Array<{ start: number; end: number }> {
  const weights = words.map((word) => 1.6 + Array.from(word.replace(/[^\p{L}\p{N}]/gu, '')).length + (/[,.;:!?…]$/.test(word) ? 1.5 : 0));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const spokenSec = Math.max(0, Number.isFinite(durationSec) ? durationSec : 0) * KARAOKE_SPEECH_SHARE;
  let cursor = 0;
  return weights.map((weight) => {
    const start = cursor;
    cursor += (weight / total) * spokenSec;
    return { start, end: cursor };
  });
}

function karaokeWordState(
  style: KaraokeStyle,
  timing: { start: number; end: number },
  elapsedSec: number,
  color: string
): Partial<TextUnitState> {
  const started = elapsedSec >= timing.start;
  const active = started && elapsedSec < timing.end;
  const progress = clamp01((elapsedSec - timing.start) / Math.max(0.001, timing.end - timing.start));
  // Highlights ease in quickly so fast speech does not look like flicker
  const attack = active ? easeOutCubic(clamp01((elapsedSec - timing.start) / 0.12)) : 0;
  switch (style) {
    case 'color':
      return started ? { color } : {};
    case 'sweep':
      return { color, colorFill: progress };
    case 'pop':
      return active ? { color, scaleX: 1 + attack * 0.2, scaleY: 1 + attack * 0.2 } : {};
    case 'box':
      return active ? { box: attack, boxColor: color } : {};
    case 'capcut_pill': {
      const pillTextContrast =
        /^#(facc15|fde047|fef08a|00cae0|22d3ee|38bdf8|4ade80|34d399|a3e635|ffffff)$/i.test(color.trim())
          ? '#090D12'
          : '#FFFFFF';
      return active
        ? {
            box: Math.max(0.85, attack),
            boxColor: color,
            color: pillTextContrast,
            scaleX: 1 + attack * 0.14,
            scaleY: 1 + attack * 0.14,
          }
        : {};
    }
    case 'underline':
      return started ? { underline: progress, color: active ? color : undefined, boxColor: color, alpha: 1 } : {};
    case 'reveal': {
      const shown = easeOutCubic(clamp01((elapsedSec - timing.start) / 0.18));
      return { alpha: shown, dy: (1 - shown) * 0.35, ...(active ? { color } : {}) };
    }
  }
}

export interface TextAnimationFrame {
  /** One state per word, in reading order */
  words: TextUnitState[];
  /** One state per character of each word, or null when whole words can be drawn */
  chars: TextUnitState[][] | null;
  /** Index of the character the typing caret follows (-1 before the first), or null without a caret */
  caretAfterChar: number | null;
}

/** Computes how every word and letter looks at `elapsedSec` inside the clip. */
export function computeTextAnimationFrame(clip: TimelineClip, words: TextWord[], elapsedSec: number): TextAnimationFrame {
  const { enter, exit, loop, karaoke } = resolveClipAnimations(clip);
  const { inSec, outSec } = resolveTextAnimDurations(clip);
  const remainingSec = Math.max(0, clip.duration - elapsedSec);
  const joined = words.some((word) => JOINED_SCRIPT.test(word.text));
  const perChar = !joined && (enter?.unit === 'char' || exit?.unit === 'char' || loop?.unit === 'char');
  const charCount = words.reduce((sum, word) => sum + word.chars.length, 0);

  const applyTimed = (state: TextUnitState, unit: 'char' | 'word', index: number, count: number, char: string) => {
    if (enter && (perChar ? enter.unit : 'word') === unit) {
      mergeState(state, enter.effect(staggeredHidden(enter, elapsedSec, inSec, index, count), index, elapsedSec, char));
    }
    if (exit && (perChar ? exit.unit : 'word') === unit) {
      // The exit is the entrance played backwards, starting from the last unit
      mergeState(state, exit.effect(staggeredHidden(exit, remainingSec, outSec, index, count), index, elapsedSec, char));
    }
    if (loop && (perChar ? loop.unit : 'word') === unit) {
      mergeState(state, loop.effect(elapsedSec, index, count));
    }
  };

  const timings = karaoke
    ? clip.wordTimings && clip.wordTimings.length === words.length
      ? clip.wordTimings.map((wt) => ({ start: wt.start, end: wt.end }))
      : estimateWordTimings(words.map((w) => w.text), clip.duration)
    : null;
  const baseTextColUpper = (clip.textColor || '#FFFFFF').trim().toUpperCase();
  const defaultKwColor = baseTextColUpper === '#FACC15' ? '#00CAE0' : '#FACC15';
  const resolvedKwColor = clip.keywordHighlightColor || defaultKwColor;
  const resolvedKwScale = Number.isFinite(clip.keywordScale) ? Math.max(0.9, Math.min(1.5, clip.keywordScale!)) : 1.08;
  const hasKwBg = Boolean(clip.keywordBgColor && clip.keywordBgColor !== 'transparent');

  const wordStates = words.map((word, index) => {
    const state: TextUnitState = { ...REST_STATE };
    if (word.isKeyword) {
      state.color = resolvedKwColor;
      state.scaleX *= resolvedKwScale;
      state.scaleY *= resolvedKwScale;
      if (hasKwBg) {
        state.box = 0.92;
        state.boxColor = clip.keywordBgColor;
      }
    }
    // A whole joined-script word cannot be scrambled into a single glyph
    applyTimed(state, 'word', index, words.length, '');
    if (karaoke && timings) {
      mergeState(state, karaokeWordState(karaoke, timings[index], elapsedSec, clip.karaokeColor || DEFAULT_KARAOKE_COLOR));
    }
    return state;
  });

  let charStates: TextUnitState[][] | null = null;
  if (perChar) {
    let charIndex = 0;
    charStates = words.map((word) =>
      word.chars.map((char) => {
        const state: TextUnitState = { ...REST_STATE };
        applyTimed(state, 'char', charIndex, charCount, char);
        charIndex++;
        return state;
      })
    );
  }

  let caretAfterChar: number | null = null;
  if (perChar && charStates && charCount > 0) {
    const typingIn = enter?.caret && elapsedSec < inSec;
    const typingOut = exit?.caret && remainingSec < outSec;
    if (typingIn || typingOut) {
      caretAfterChar = charStates.flat().filter((state) => state.alpha > 0).length - 1;
    }
  }

  return { words: wordStates, chars: charStates, caretAfterChar };
}

export interface TextBlockLayout {
  lines: string[];
  /** Raw lines prior to stripping `*keyword*` delimiters so `drawAnimatedText` preserves keyword spans */
  rawMarkupLines?: string[];
  fontSize: number;
  lineHeight: number;
  maxLineW: number;
  boxW: number;
  boxH: number;
  /** Baseline of the first line, relative to the block center */
  firstBaselineY: number;
}

/** Wraps and measures text exactly like the static preview, and leaves the font set on `ctx`. */
/** Lines are broken at this frame height, so every preview size and export resolution wraps alike. */
const LAYOUT_HEIGHT = 1080;

export function layoutTextBlock(
  ctx: CanvasRenderingContext2D,
  clip: TimelineClip,
  w: number,
  h: number,
  dpiScale: number
): TextBlockLayout {
  const text = (clip.subtitleText || clip.stickerText || clip.name || '').normalize('NFC');
  const setFont = (sizePx: number) => {
    ctx.font = formatCanvasFontDeclaration({
      fontFamily: clip.fontFamily,
      fontSizePx: sizePx,
      bold: clip.textBold,
      italic: clip.textItalic,
    });
  };
  const setLetterSpacing = (scale: number) => {
    if (!('letterSpacing' in ctx)) return;
    const spacing = (clip.letterSpacing ?? 0) * scale;
    (ctx as unknown as { letterSpacing: string }).letterSpacing = Math.abs(spacing) > 0.05 ? `${spacing.toFixed(2)}px` : '0px';
  };
  const toLayout = LAYOUT_HEIGHT / Math.max(1, h);
  let fontSize = Math.max(14, ((clip.fontSize || 28) / 450) * LAYOUT_HEIGHT);
  setFont(fontSize);
  setLetterSpacing(1);

  const maxW = Math.max(120, w * toLayout * 0.82);
  const widthOf = (value: string) => ctx.measureText(stripInlineKeywordMarkers(value)).width;
  const rawMarkupLines: string[] = [];
  const wrap = (parts: string[], joiner: string) => {
    let current = parts[0];
    for (const part of parts.slice(1)) {
      const candidate = current + joiner + part;
      if (widthOf(candidate) <= maxW) {
        current = candidate;
      } else {
        rawMarkupLines.push(current);
        current = part;
      }
    }
    rawMarkupLines.push(current);
  };
  for (const paragraph of text.split('\n')) {
    // Keep `*multi word*` spans glued as one wrapping token so asterisks never orphan across lines
    const parts = paragraph.match(/\*[^\s*][^*]*?\*|\S+/g) || [];
    if (parts.length > 1) wrap(parts, ' ');
    else if (/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(paragraph) && widthOf(paragraph) > maxW) {
      wrap(Array.from(stripInlineKeywordMarkers(paragraph)), '');
    } else rawMarkupLines.push(paragraph);
  }
  const lines = rawMarkupLines.map((raw) => stripInlineKeywordMarkers(raw));

  const measureMax = () => Math.max(0, ...lines.map(widthOf));
  const layoutLineW = measureMax();
  if (layoutLineW > maxW) fontSize = Math.max(12, fontSize * (maxW / layoutLineW));

  // From here on everything is in real pixels, and the canvas font is ready for drawing
  fontSize /= toLayout;
  setFont(fontSize);
  setLetterSpacing(1 / toLayout);
  const maxLineW = measureMax();

  const lineHeight = fontSize * Math.max(0.8, Math.min(2.5, clip.lineHeight ?? 1.25));
  const padY = 8 * dpiScale;
  const boxH = lines.length * lineHeight + padY * 2;
  return {
    lines,
    rawMarkupLines,
    fontSize,
    lineHeight,
    maxLineW,
    boxW: maxLineW + 28 * dpiScale,
    boxH,
    firstBaselineY: -boxH / 2 + padY + fontSize * 0.85,
  };
}

/** Vertical center of a text clip before overlapping captions are moved apart; same rule as the preview. */
export function resolveTextAnchorY(posY: number | undefined, h: number): number {
  return h - Math.max(26, h * 0.1) + ((posY || 0) / 1080) * h;
}

/** Signed scale factors of a text clip, plus the vertical scale used to keep captions apart. */
export function resolveTextScale(
  clip: TimelineClip,
  scalePct: number
): { scaleX: number; scaleY: number; laneScale: number } {
  const free = clip.uniformScale === false;
  const scaleX = (free ? clip.scaleX ?? scalePct : scalePct) / 100;
  const scaleY = (free ? clip.scaleY ?? scalePct : scalePct) / 100;
  return { scaleX: scaleX * (clip.flipH ? -1 : 1), scaleY: scaleY * (clip.flipV ? -1 : 1), laneScale: scaleY };
}

interface PlacedWord {
  word: TextWord;
  /** Left edge and baseline relative to the block center */
  x: number;
  y: number;
  width: number;
  charX: number[];
  charW: number[];
  /** Rotation of each character along curved text */
  arcRad?: number[];
}

/** Browsers still paint faint traces of shadows and thin strokes below one 8-bit step. */
const MIN_VISIBLE_ALPHA = 1 / 255;

/** Letters turn and scale around their visual middle instead of the baseline. */
const MIDDLE_ABOVE_BASELINE = 0.34;

/**
 * Draws an animated text clip centered on the current origin of `ctx`.
 * The caller applies position, rotation, scale, opacity and blend mode first.
 */
export function drawAnimatedText(
  ctx: CanvasRenderingContext2D,
  clip: TimelineClip,
  options: { w: number; h: number; dpiScale: number; elapsedSec: number }
): TextBlockLayout {
  const { w, h, dpiScale, elapsedSec } = options;
  ctx.save();
  const layout = layoutTextBlock(ctx, clip, w, h, dpiScale);
  const { fontSize, maxLineW, boxW, boxH } = layout;
  const sourceMarkupLines = layout.rawMarkupLines && layout.rawMarkupLines.length === layout.lines.length
    ? layout.rawMarkupLines
    : layout.lines;
  const lines = sourceMarkupLines.map((rawLine) => {
    const parsed = parseInlineKeywordSegments(rawLine);
    return {
      line: parsed.cleanLine,
      words: splitLineIntoWords(parsed.cleanLine, parsed.keywordRanges),
    };
  });
  const allWords = lines.flatMap(({ words }) => words);
  const frame = computeTextAnimationFrame(clip, allWords, elapsedSec);
  const baseAlpha = ctx.globalAlpha;
  const align = clip.textAlign || 'center';

  const background = resolveColorWithAlpha(clip.textBgColor, clip.textBgOpacity);
  if (background !== 'transparent') {
    // The box follows the text, so it does not sit empty before the first word appears
    const states = frame.chars ? frame.chars.flat() : frame.words;
    const visible = states.length ? Math.max(...states.map((state) => state.alpha)) : 1;
    ctx.globalAlpha = baseAlpha * clamp01(visible);
    ctx.fillStyle = background;
    ctx.beginPath();
    ctx.roundRect(-boxW / 2, -boxH / 2, boxW, boxH, 6 * dpiScale);
    ctx.fill();
    ctx.globalAlpha = baseAlpha;
  }

  if (clip.textItalic && needsCanvasFauxItalic(clip.fontFamily)) ctx.transform(1, 0, -0.2, 1, 0, 0);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;

  const strokeWidth =
    clip.textStrokeWidth === undefined
      ? Math.max(2.5, Math.round(fontSize * 0.16))
      : clip.textStrokeWidth === 0
      ? 0
      : Math.max(0.5, clip.textStrokeWidth * dpiScale);
  const hasStroke = strokeWidth > 0 && clip.textStrokeColor !== 'transparent';
  ctx.lineWidth = strokeWidth;
  ctx.strokeStyle = clip.textStrokeColor || 'rgba(0,0,0,0.95)';
  const baseColor = clip.textColor || '#FFFFFF';

  // Curved text wraps each line's baseline around a circular arc centered on its vertical line row
  const curveRad = ((clip.textCurveDeg || 0) * Math.PI) / 180;
  const isCurved = Math.abs(clip.textCurveDeg || 0) >= MIN_CURVE_DEG && maxLineW > 0;
  const arcRadius = isCurved ? maxLineW / curveRad : 0; // negative when the text bends the other way
  const arcBaselineOffset = isCurved
    ? (arcRadius * (1 - Math.cos(Math.min(Math.PI, Math.abs(curveRad) / 2)))) / 2
    : 0;

  const placed: Array<PlacedWord & { arcBaseY?: number }> = [];
  lines.forEach(({ line, words }, lineIndex) => {
    const lineW = ctx.measureText(line).width;
    const lineX = align === 'left' ? -maxLineW / 2 : align === 'right' ? maxLineW / 2 - lineW : -lineW / 2;
    const y = layout.firstBaselineY + lineIndex * layout.lineHeight;
    const lineArcBaseY = y - arcBaselineOffset;
    for (const word of words) {
      const xAt = (offset: number) => (offset > 0 ? ctx.measureText(line.slice(0, offset)).width : 0);
      const start = xAt(word.offset);
      const charX: number[] = [];
      const charW: number[] = [];
      const arcRad: number[] = [];
      if (frame.chars || isCurved) {
        let offset = word.offset;
        for (const char of word.chars) {
          charX.push(xAt(offset) - start);
          charW.push(ctx.measureText(char).width);
          if (isCurved) {
            arcRad.push((xAt(offset) + ctx.measureText(char).width / 2 - lineW / 2) / arcRadius);
          }
          offset += char.length;
        }
      }
      placed.push({
        word, x: lineX + start, y, width: xAt(word.offset + word.text.length) - start, charX, charW,
        ...(isCurved ? { arcRad, arcBaseY: lineArcBaseY } : {}),
      });
    }
  });

  const middle = fontSize * MIDDLE_ABOVE_BASELINE;
  const applyState = (state: TextUnitState, cx: number, cy: number) => {
    ctx.globalAlpha *= clamp01(state.alpha);
    ctx.translate(cx + state.dx * fontSize, cy + state.dy * fontSize);
    if (state.rotDeg) ctx.rotate((state.rotDeg * Math.PI) / 180);
    if (state.scaleX !== 1 || state.scaleY !== 1) ctx.scale(state.scaleX || 0.001, state.scaleY || 0.001);
    ctx.translate(-cx, -cy);
  };

  /** Fill style of a glyph spanning x..x+width inside a word that is `wordWidth` wide. */
  const resolveFill = (state: TextUnitState, own: TextUnitState | null, x: number, width: number, wordX: number, wordWidth: number) => {
    const color = state.color ?? own?.color;
    if (!color) return baseColor;
    if (state.colorFill === undefined) return color;
    const edge = wordX + wordWidth * state.colorFill;
    if (edge <= x) return own?.color ?? baseColor;
    if (edge >= x + width) return color;
    const gradient = ctx.createLinearGradient(x, 0, x + width, 0);
    const stop = clamp01((edge - x) / Math.max(0.001, width));
    gradient.addColorStop(stop, color);
    gradient.addColorStop(stop, own?.color ?? baseColor);
    return gradient;
  };

  const setShadow = (enabled: boolean) => {
    if (enabled) {
      ctx.shadowColor = clip.textShadowColor || 'rgba(0,0,0,0.9)';
      ctx.shadowBlur = Math.max(2, Math.round((clip.textShadowBlur ?? 7) * dpiScale));
      ctx.shadowOffsetY = Math.max(1.5, Math.round(2.5 * dpiScale));
    } else {
      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
    }
  };

  /**
   * Draws one glyph run. Blurred text is painted as its own shadow, with the source text moved off the canvas:
   * `ctx.filter` would blur the whole frame for every word, which takes about a second per frame.
   */
  const paint = (mode: 'stroke' | 'fill', text: string, x: number, y: number, fill: string | CanvasGradient, blur: number) => {
    const draw = () => (mode === 'stroke' ? ctx.strokeText(text, x, y) : ctx.fillText(text, x, y));
    ctx.fillStyle = fill;
    if (blur <= 0.005) {
      draw();
      return;
    }
    const blurPx = blur * fontSize * 2; // shadowBlur is twice the blur radius
    const away = ctx.canvas.width * 2 + 2000;
    const moved = ctx.getTransform();
    moved.e -= away;
    const { shadowBlur } = ctx;
    ctx.save();
    ctx.setTransform(moved);
    ctx.fillStyle = '#000';
    ctx.strokeStyle = '#000';
    ctx.shadowOffsetX = away;
    if (shadowBlur > 0) {
      ctx.shadowBlur = Math.hypot(shadowBlur, blurPx);
      draw();
    }
    ctx.shadowColor = mode === 'stroke' ? clip.textStrokeColor || 'rgba(0,0,0,0.95)' : typeof fill === 'string' ? fill : baseColor;
    ctx.shadowBlur = blurPx;
    ctx.shadowOffsetY = 0;
    draw();
    ctx.restore();
  };

  const drawPass = (mode: 'stroke' | 'fill') => {
    placed.forEach((item, index) => {
      const wordState = frame.words[index];
      const charStates = frame.chars?.[index] ?? null;
      if (wordState.alpha < MIN_VISIBLE_ALPHA) return;
      ctx.save();
      if (!isCurved) applyState(wordState, item.x + item.width / 2, item.y - middle);
      if (!charStates && !isCurved) {
        const fill = resolveFill(wordState, null, item.x, item.width, item.x, item.width);
        paint(mode, item.word.text, item.x, item.y, fill, wordState.blur);
      } else {
        item.word.chars.forEach((char, charIndex) => {
          const charState = charStates?.[charIndex] ?? null;
          if (charState && charState.alpha < MIN_VISIBLE_ALPHA) return;
          const width = item.charW[charIndex];
          const glyph = charState?.glyph ?? char;
          const glyphW = glyph === char ? width : ctx.measureText(glyph).width;
          ctx.save();
          let x = item.x + item.charX[charIndex];
          let y = item.y;
          const fillX = x;
          if (isCurved && item.arcRad) {
            ctx.translate(0, (item.arcBaseY ?? item.y) + arcRadius);
            ctx.rotate(item.arcRad[charIndex]);
            ctx.translate(0, -arcRadius);
            x = -width / 2;
            y = 0;
            applyState(wordState, 0, -middle);
          }
          if (charState) applyState(charState, x + width / 2, y - middle);
          const drawX = x + (width - glyphW) / 2;
          const fill = resolveFill(wordState, charState, fillX, width, item.x, item.width);
          // On a curve the glyph no longer sits at its line position, so a partial sweep becomes all or nothing
          const curvedFill = isCurved && typeof fill !== 'string' ? wordState.color || baseColor : fill;
          paint(mode, glyph, drawX, y, curvedFill, wordState.blur + (charState?.blur ?? 0));
          ctx.restore();
        });
      }
      ctx.restore();
    });
  };

  // Highlight boxes and underlines sit behind every letter and follow the word's active transform
  placed.forEach((item, index) => {
    const state = frame.words[index];
    if (isCurved || (!state.box && !state.underline)) return;
    ctx.save();
    applyState(state, item.x + item.width / 2, item.y - middle);
    ctx.fillStyle = state.boxColor || DEFAULT_KARAOKE_COLOR;
    if (state.box) {
      const padX = fontSize * 0.16;
      const boxHeight = fontSize * 1.18;
      ctx.globalAlpha *= state.box;
      ctx.beginPath();
      ctx.roundRect(item.x - padX, item.y - middle - boxHeight / 2, item.width + padX * 2, boxHeight, fontSize * 0.18);
      ctx.fill();
    } else if (state.underline) {
      ctx.fillRect(item.x, item.y + fontSize * 0.16, item.width * state.underline, Math.max(2, fontSize * 0.1));
    }
    ctx.restore();
  });

  // Separate passes keep one letter's outline and shadow from covering the letter before it
  const hasShadow = clip.textShadow !== false;
  setShadow(hasShadow);
  if (hasStroke) drawPass('stroke');
  else if (hasShadow) drawPass('fill');
  setShadow(false);
  drawPass('fill');

  if (clip.textUnderline && !isCurved) {
    placed.forEach((item, index) => {
      const wordState = frame.words[index];
      if (wordState.alpha < MIN_VISIBLE_ALPHA) return;
      ctx.save();
      applyState(wordState, item.x + item.width / 2, item.y - middle);
      const charStates = frame.chars?.[index];
      ctx.globalAlpha *= charStates ? Math.min(...charStates.map((s) => s.alpha)) : 1;
      ctx.fillStyle = wordState.color || baseColor;
      ctx.fillRect(item.x, item.y + Math.max(2, fontSize * 0.12), item.width, Math.max(1.5, fontSize * 0.08));
      ctx.restore();
    });
  }

  if (frame.caretAfterChar !== null && !isCurved && placed.length > 0) {
    let remaining = frame.caretAfterChar;
    let caretX = placed[0].x;
    let caretY = placed[0].y;
    for (const item of placed) {
      if (remaining < 0) break;
      const charIndex = Math.min(remaining, item.word.chars.length - 1);
      caretX = item.x + item.charX[charIndex] + item.charW[charIndex];
      caretY = item.y;
      remaining -= item.word.chars.length;
    }
    ctx.fillStyle = baseColor;
    ctx.fillRect(caretX + fontSize * 0.06, caretY - fontSize * 0.78, Math.max(2, fontSize * 0.07), fontSize * 0.95);
  }

  ctx.restore();
  return layout;
}
