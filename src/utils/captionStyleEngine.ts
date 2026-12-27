/**
 * Multi-language CJK/Latin/Vietnamese caption typography, bilingual line wrapper, and safe-box geometry for TDO-CUT.
 * Zero browser/DOM/Node-FS dependencies so it runs identically in Web Workers, Node tests, and main thread.
 */

export type CaptionDominantScript = 'latin' | 'cjk' | 'mixed' | 'rtl';
export type CaptionRole = 'primary' | 'secondary';
export type SafeBoxPlatform = 'broadcast' | 'youtube' | 'tiktok' | 'shorts' | 'reels';
export type SafeBoxAlignment = 'bottom' | 'middle' | 'top';
export type CanvasAspectCategory = 'portrait' | 'square' | 'landscape';

export interface CaptionScriptProfile {
  dominantScript: CaptionDominantScript;
  cjkCharCount: number;
  latinCharCount: number;
  rtlCharCount: number;
  hasVietnameseDiacritics: boolean;
  totalVisualUnits: number;
}

export interface CaptionTypographyOptions {
  canvasWidth?: number;
  canvasHeight?: number;
  role?: CaptionRole;
  fontScale?: number;
  bold?: boolean;
}

export interface ResolvedCaptionTypography {
  scriptProfile: CaptionScriptProfile;
  fontFamily: string;
  fontSizePx: number;
  lineHeight: number;
  letterSpacingEm: number;
  fontWeight: number;
  strokeWidthPx: number;
  shadowOffsetPx: number;
  maxVisualUnitsPerLine: number;
  writingDirection: 'ltr' | 'rtl';
}

export interface BilingualWrapOptions {
  maxVisualUnitsPerLine?: number;
  secondaryMaxVisualUnitsPerLine?: number;
  maxLinesPerLanguage?: number;
  balanceLines?: boolean;
  ellipsis?: string;
}

export interface WrappedBilingualCaption {
  primaryLines: string[];
  secondaryLines: string[];
  allLines: string[];
  formattedText: string;
  truncated: boolean;
  detectedScripts: {
    primary: CaptionScriptProfile;
    secondary: CaptionScriptProfile | null;
  };
}

export interface SafeBoxOptions {
  platform?: SafeBoxPlatform;
  alignment?: SafeBoxAlignment;
  maxBoxHeightRatio?: number;
}

export interface SubtitleSafeBox {
  x: number;
  y: number;
  width: number;
  height: number;
  centerX: number;
  anchorY: number;
  marginTopPx: number;
  marginBottomPx: number;
  marginLeftPx: number;
  marginRightPx: number;
  aspectCategory: CanvasAspectCategory;
  recommendedMaxChars: number;
  recommendedMaxVisualUnits: number;
}

const NO_LINE_START_CHARS = new Set([
  '。', '，', '、', '！', '？', '；', '：', '」', '』', '）', '】', '》', '〉', '”', '’',
  '.', ',', '!', '?', ';', ':', ')', ']', '}', '%',
]);

const NO_LINE_END_CHARS = new Set([
  '「', '『', '（', '【', '《', '〈', '“', '‘', '(', '[', '{',
]);

const VIETNAMESE_SPECIFIC_REGEX = /[ăâđêôơưĂÂĐÊÔƠƯàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/;

function isCjkCodePoint(cp: number): boolean {
  return (
    (cp >= 0x4e00 && cp <= 0x9fff) || // CJK Unified Ideographs
    (cp >= 0x3400 && cp <= 0x4dbf) || // CJK Extension A
    (cp >= 0x3040 && cp <= 0x309f) || // Hiragana
    (cp >= 0x30a0 && cp <= 0x30ff) || // Katakana
    (cp >= 0xac00 && cp <= 0xd7af) || // Hangul Syllables
    (cp >= 0x1100 && cp <= 0x11ff) || // Hangul Jamo
    (cp >= 0x3000 && cp <= 0x303f) || // CJK Symbols & Punctuation
    (cp >= 0xff00 && cp <= 0xffef)    // Fullwidth forms
  );
}

function isRtlCodePoint(cp: number): boolean {
  return (
    (cp >= 0x0590 && cp <= 0x05ff) || // Hebrew
    (cp >= 0x0600 && cp <= 0x06ff) || // Arabic
    (cp >= 0x0750 && cp <= 0x077f) ||
    (cp >= 0x08a0 && cp <= 0x08ff)
  );
}

function isEmojiCodePoint(cp: number): boolean {
  return (cp >= 0x1f300 && cp <= 0x1faff) || (cp >= 0x2600 && cp <= 0x27bf);
}

/**
 * Returns the visual width of a single Unicode character in Latin-character units (CJK/Emoji = 2.0, Latin = 1.0).
 */
export function getCharVisualWidth(ch: string): number {
  const cp = ch.codePointAt(0);
  if (cp === undefined) return 0;
  if (ch === ' ') return 0.55;
  if (isCjkCodePoint(cp) || isEmojiCodePoint(cp)) return 2.0;
  if (ch === 'i' || ch === 'l' || ch === 'I' || ch === '.' || ch === ',' || ch === '!' || ch === ':') {
    return 0.65;
  }
  if (ch === 'W' || ch === 'M' || ch === 'w' || ch === 'm') return 1.25;
  return 1.0;
}

export function measureVisualWidth(text: string): number {
  let width = 0;
  for (const ch of text) {
    width += getCharVisualWidth(ch);
  }
  return Math.round(width * 1000) / 1000;
}

export function analyzeCaptionScript(text: string): CaptionScriptProfile {
  let cjkCharCount = 0;
  let latinCharCount = 0;
  let rtlCharCount = 0;
  let totalVisualUnits = 0;

  for (const ch of text) {
    totalVisualUnits += getCharVisualWidth(ch);
    const cp = ch.codePointAt(0);
    if (cp === undefined || /\s/.test(ch)) continue;
    if (isCjkCodePoint(cp)) {
      cjkCharCount++;
    } else if (isRtlCodePoint(cp)) {
      rtlCharCount++;
    } else if ((cp >= 0x0041 && cp <= 0x024f) || (cp >= 0x1e00 && cp <= 0x1eff)) {
      latinCharCount++;
    }
  }

  let dominantScript: CaptionDominantScript = 'latin';
  if (rtlCharCount > cjkCharCount && rtlCharCount >= latinCharCount && rtlCharCount > 0) {
    dominantScript = 'rtl';
  } else if (cjkCharCount > 0 && latinCharCount > 0) {
    const ratio = cjkCharCount / (cjkCharCount + latinCharCount);
    dominantScript = ratio >= 0.7 ? 'cjk' : ratio <= 0.15 ? 'latin' : 'mixed';
  } else if (cjkCharCount > 0) {
    dominantScript = 'cjk';
  }

  return {
    dominantScript,
    cjkCharCount,
    latinCharCount,
    rtlCharCount,
    hasVietnameseDiacritics: VIETNAMESE_SPECIFIC_REGEX.test(text),
    totalVisualUnits: Math.round(totalVisualUnits * 100) / 100,
  };
}

/**
 * Resolves script-aware font stack, size, line height, spacing, and wrapping width for a caption string.
 */
export function resolveCaptionTypography(
  text: string,
  options: CaptionTypographyOptions = {}
): ResolvedCaptionTypography {
  const canvasWidth = Number.isFinite(options.canvasWidth) && options.canvasWidth! > 0 ? options.canvasWidth! : 1920;
  const canvasHeight = Number.isFinite(options.canvasHeight) && options.canvasHeight! > 0 ? options.canvasHeight! : 1080;
  const role: CaptionRole = options.role ?? 'primary';
  const fontScale = Number.isFinite(options.fontScale) ? Math.max(0.5, Math.min(2.5, options.fontScale!)) : 1.0;

  const profile = analyzeCaptionScript(text);
  const isPortrait = canvasWidth / canvasHeight < 0.85;
  const baseRef = Math.min(canvasWidth, canvasHeight);

  // Base subtitle size ~4.6% of shorter canvas edge on landscape, ~5.2% on portrait; secondary 78% of primary.
  let rawSize = baseRef * (isPortrait ? 0.052 : 0.046) * fontScale;
  if (role === 'secondary') rawSize *= 0.78;
  if (profile.dominantScript === 'cjk') rawSize *= 0.94;
  const fontSizePx = Math.max(12, Math.round(rawSize));

  let fontFamily = '"Inter", "Noto Sans", "Segoe UI", system-ui, sans-serif';
  let lineHeight = 1.24;
  let letterSpacingEm = 0;

  if (profile.dominantScript === 'cjk') {
    fontFamily = '"Noto Sans SC", "Noto Sans JP", "PingFang SC", "Microsoft YaHei", "Noto Sans", sans-serif';
    lineHeight = 1.42;
    letterSpacingEm = 0.03;
  } else if (profile.dominantScript === 'mixed') {
    fontFamily = '"Inter", "Noto Sans SC", "Noto Sans JP", "Segoe UI", sans-serif';
    lineHeight = 1.38;
    letterSpacingEm = 0.015;
  } else if (profile.dominantScript === 'rtl') {
    fontFamily = '"Noto Sans Arabic", "Segoe UI", Tahoma, sans-serif';
    lineHeight = 1.38;
  } else if (profile.hasVietnameseDiacritics) {
    fontFamily = '"Be Vietnam Pro", "Inter", "Noto Sans", "Segoe UI", sans-serif';
    lineHeight = 1.32;
  }

  const safeBox = computeSubtitleSafeBox(canvasWidth, canvasHeight);
  const avgUnitPx = fontSizePx * 0.56;
  const maxVisualUnitsPerLine = Math.max(14, Math.floor((safeBox.width * 0.92) / Math.max(6, avgUnitPx)));

  return {
    scriptProfile: profile,
    fontFamily,
    fontSizePx,
    lineHeight,
    letterSpacingEm,
    fontWeight: options.bold === false ? 500 : role === 'primary' ? 700 : 500,
    strokeWidthPx: Math.max(1.5, Math.round((fontSizePx / 16) * 10) / 10),
    shadowOffsetPx: Math.max(1, Math.round(fontSizePx * 0.05)),
    maxVisualUnitsPerLine,
    writingDirection: profile.dominantScript === 'rtl' ? 'rtl' : 'ltr',
  };
}

interface Token {
  text: string;
  width: number;
  isSpace: boolean;
  isCjk: boolean;
}

function tokenizeForWrapping(text: string): Token[] {
  const chars = Array.from(text.trim().replace(/\s+/g, ' '));
  const tokens: Token[] = [];
  let buffer = '';

  const flushLatinBuffer = () => {
    if (!buffer) return;
    tokens.push({
      text: buffer,
      width: measureVisualWidth(buffer),
      isSpace: false,
      isCjk: false,
    });
    buffer = '';
  };

  for (const ch of chars) {
    if (ch === ' ') {
      flushLatinBuffer();
      tokens.push({ text: ' ', width: getCharVisualWidth(' '), isSpace: true, isCjk: false });
      continue;
    }
    const cp = ch.codePointAt(0) ?? 0;
    if (isCjkCodePoint(cp) || isEmojiCodePoint(cp)) {
      flushLatinBuffer();
      tokens.push({ text: ch, width: getCharVisualWidth(ch), isSpace: false, isCjk: true });
    } else {
      buffer += ch;
    }
  }
  flushLatinBuffer();
  return tokens;
}

function wrapSingleLanguage(
  rawText: string,
  maxUnits: number,
  maxLines: number,
  balanceLines: boolean,
  ellipsis: string
): { lines: string[]; truncated: boolean } {
  const cleaned = rawText.replace(/\r?\n/g, ' ').trim();
  if (!cleaned) return { lines: [], truncated: false };

  const tokens = tokenizeForWrapping(cleaned);
  if (tokens.length === 0) return { lines: [], truncated: false };

  const totalWidth = tokens.reduce((acc, t) => acc + t.width, 0);
  if (totalWidth <= maxUnits) {
    return { lines: [cleaned], truncated: false };
  }

  // Try balanced 2-line split first when text fits inside 2 lines cleanly.
  if (balanceLines && maxLines >= 2 && totalWidth <= maxUnits * 1.92) {
    const targetHalf = totalWidth * 0.5;
    let bestSplitIdx = -1;
    let bestScore = Infinity;
    let accum = 0;

    for (let i = 0; i < tokens.length - 1; i++) {
      accum += tokens[i].width;
      const nextTok = tokens[i + 1];
      const curTok = tokens[i];
      // Valid break boundary: after space, or between CJK tokens, or before CJK token
      const canBreak = curTok.isSpace || nextTok.isSpace || curTok.isCjk || nextTok.isCjk;
      if (!canBreak) continue;
      if (NO_LINE_START_CHARS.has(nextTok.text) || NO_LINE_END_CHARS.has(curTok.text)) continue;

      const leftText = tokens.slice(0, i + 1).map((t) => t.text).join('').trim();
      const rightText = tokens.slice(i + 1).map((t) => t.text).join('').trim();
      if (!leftText || !rightText) continue;

      const w1 = measureVisualWidth(leftText);
      const w2 = measureVisualWidth(rightText);
      if (w1 <= maxUnits && w2 <= maxUnits) {
        const score = Math.abs(w1 - targetHalf) + Math.abs(w1 - w2) * 0.5;
        if (score < bestScore) {
          bestScore = score;
          bestSplitIdx = i;
        }
      }
    }

    if (bestSplitIdx >= 0) {
      const l1 = tokens.slice(0, bestSplitIdx + 1).map((t) => t.text).join('').trim();
      const l2 = tokens.slice(bestSplitIdx + 1).map((t) => t.text).join('').trim();
      return { lines: [l1, l2], truncated: false };
    }
  }

  // Greedy Kinsoku-aware line wrapper
  const lines: string[] = [];
  let currentTokens: Token[] = [];
  let currentWidth = 0;
  let truncated = false;

  const commitLine = () => {
    const joined = currentTokens.map((t) => t.text).join('').trim();
    if (joined) lines.push(joined);
    currentTokens = [];
    currentWidth = 0;
  };

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (currentTokens.length === 0 && tok.isSpace) continue;

    const wouldExceed = currentWidth + tok.width > maxUnits && currentTokens.length > 0;
    const violatesKinsokuStart = NO_LINE_START_CHARS.has(tok.text);

    if (wouldExceed && !violatesKinsokuStart) {
      // If the previous token is a prohibited line-end char (like opening bracket), carry it to next line
      const last = currentTokens[currentTokens.length - 1];
      if (last && NO_LINE_END_CHARS.has(last.text) && currentTokens.length > 1) {
        currentTokens.pop();
        commitLine();
        currentTokens.push(last, tok);
        currentWidth = last.width + tok.width;
      } else {
        commitLine();
        if (!tok.isSpace) {
          currentTokens.push(tok);
          currentWidth = tok.width;
        }
      }
      if (lines.length >= maxLines) {
        truncated = true;
        break;
      }
    } else {
      currentTokens.push(tok);
      currentWidth += tok.width;
    }
  }

  if (!truncated && currentTokens.length > 0) {
    if (lines.length >= maxLines) {
      truncated = true;
    } else {
      commitLine();
    }
  }

  if (truncated && lines.length > 0) {
    const lastIdx = lines.length - 1;
    const chars = Array.from(lines[lastIdx]);
    while (chars.length > 1 && measureVisualWidth(chars.join('') + ellipsis) > maxUnits) {
      chars.pop();
      while (chars.length > 1 && /\s/.test(chars[chars.length - 1])) {
        chars.pop();
      }
    }
    lines[lastIdx] = chars.join('') + ellipsis;
  }

  return { lines, truncated };
}

/**
 * Wraps primary and optional secondary (bilingual) caption lines with CJK/Latin visual-width awareness.
 */
export function wrapBilingualLines(
  primaryText: string,
  secondaryText?: string,
  options: BilingualWrapOptions = {}
): WrappedBilingualCaption {
  const maxVisualUnitsPerLine = Number.isFinite(options.maxVisualUnitsPerLine)
    ? Math.max(8, options.maxVisualUnitsPerLine!)
    : 34;
  const secondaryMaxUnits = Number.isFinite(options.secondaryMaxVisualUnitsPerLine)
    ? Math.max(8, options.secondaryMaxVisualUnitsPerLine!)
    : Math.round(maxVisualUnitsPerLine * 1.15);
  const maxLinesPerLanguage = Math.max(1, Math.floor(options.maxLinesPerLanguage ?? 2));
  const balanceLines = options.balanceLines ?? true;
  const ellipsis = options.ellipsis ?? '…';

  const primaryRes = wrapSingleLanguage(
    primaryText ?? '',
    maxVisualUnitsPerLine,
    maxLinesPerLanguage,
    balanceLines,
    ellipsis
  );

  const hasSecondary = Boolean(secondaryText && secondaryText.trim().length > 0);
  const secondaryRes = hasSecondary
    ? wrapSingleLanguage(secondaryText!, secondaryMaxUnits, maxLinesPerLanguage, balanceLines, ellipsis)
    : { lines: [], truncated: false };

  const allLines = [...primaryRes.lines, ...secondaryRes.lines];

  return {
    primaryLines: primaryRes.lines,
    secondaryLines: secondaryRes.lines,
    allLines,
    formattedText: allLines.join('\n'),
    truncated: primaryRes.truncated || secondaryRes.truncated,
    detectedScripts: {
      primary: analyzeCaptionScript(primaryText ?? ''),
      secondary: hasSecondary ? analyzeCaptionScript(secondaryText!) : null,
    },
  };
}

/**
 * Computes platform- and aspect-aware title/subtitle safe bounding box in canvas pixel coordinates.
 */
export function computeSubtitleSafeBox(
  canvasWidth: number,
  canvasHeight: number,
  options: SafeBoxOptions = {}
): SubtitleSafeBox {
  if (!Number.isFinite(canvasWidth) || canvasWidth <= 0) {
    throw new RangeError(`canvasWidth must be positive, got ${canvasWidth}`);
  }
  if (!Number.isFinite(canvasHeight) || canvasHeight <= 0) {
    throw new RangeError(`canvasHeight must be positive, got ${canvasHeight}`);
  }

  const ratio = canvasWidth / canvasHeight;
  const aspectCategory: CanvasAspectCategory =
    ratio < 0.85 ? 'portrait' : ratio <= 1.2 ? 'square' : 'landscape';

  const platform: SafeBoxPlatform = options.platform ?? (aspectCategory === 'portrait' ? 'tiktok' : 'youtube');
  const alignment: SafeBoxAlignment = options.alignment ?? 'bottom';
  const maxBoxHeightRatio = Number.isFinite(options.maxBoxHeightRatio)
    ? Math.max(0.12, Math.min(0.6, options.maxBoxHeightRatio!))
    : 0.28;

  let topPct = 0.08;
  let bottomPct = aspectCategory === 'portrait' ? 0.14 : 0.08;
  let leftPct = 0.06;
  let rightPct = 0.06;

  if (platform === 'broadcast') {
    topPct = 0.1;
    bottomPct = 0.1;
    leftPct = 0.1;
    rightPct = 0.1;
  } else if (platform === 'tiktok' || platform === 'shorts' || platform === 'reels') {
    topPct = 0.12;
    bottomPct = aspectCategory === 'portrait' ? 0.24 : 0.14;
    leftPct = 0.06;
    rightPct = aspectCategory === 'portrait' ? 0.15 : 0.08;
  }

  const marginTopPx = Math.round(canvasHeight * topPct);
  const marginBottomPx = Math.round(canvasHeight * bottomPct);
  const marginLeftPx = Math.round(canvasWidth * leftPct);
  const marginRightPx = Math.round(canvasWidth * rightPct);

  const width = Math.max(1, Math.round(canvasWidth - marginLeftPx - marginRightPx));
  const usableVertical = Math.max(1, canvasHeight - marginTopPx - marginBottomPx);
  const height = Math.max(1, Math.min(usableVertical, Math.round(canvasHeight * maxBoxHeightRatio)));

  const x = marginLeftPx;
  let y: number;
  if (alignment === 'top') {
    y = marginTopPx;
  } else if (alignment === 'middle') {
    y = Math.round(marginTopPx + (usableVertical - height) * 0.5);
  } else {
    y = Math.round(canvasHeight - marginBottomPx - height);
  }

  const recommendedMaxVisualUnits =
    aspectCategory === 'portrait' ? 22 : aspectCategory === 'square' ? 28 : 36;

  return {
    x,
    y,
    width,
    height,
    centerX: Math.round(x + width * 0.5),
    anchorY: alignment === 'top' ? y : alignment === 'middle' ? Math.round(y + height * 0.5) : y + height,
    marginTopPx,
    marginBottomPx,
    marginLeftPx,
    marginRightPx,
    aspectCategory,
    recommendedMaxChars: recommendedMaxVisualUnits,
    recommendedMaxVisualUnits,
  };
}
