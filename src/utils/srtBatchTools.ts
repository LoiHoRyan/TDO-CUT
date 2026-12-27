/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Pure zero-dependency subtitle cue batch operations for TDO-CUT.
 * Provides ripple time-shifting with zero clamping, CPS/line reading-speed analysis,
 * bilingual line splitting and merging, overlapping cue resolution, and SRT/VTT round-trip parsing & serialization.
 */

export interface BatchSubtitleCue {
  id?: string;
  index?: number;
  startTime: number;
  endTime: number;
  text: string;
  translatedText?: string;
  speaker?: string;
  settings?: string;
}

export interface RippleShiftCuesOptions {
  /** Only shift cues whose `startTime >= fromTimeSec` (default -Infinity = shift all cues). */
  fromTimeSec?: number;
  /** Minimum allowed start timestamp in seconds (default 0). */
  minStartTimeSec?: number;
  /** Minimum preserved cue duration when clamping forces compression (default 0.1). */
  minDurationSec?: number;
  /** Whether to shift `endTime` by the clamped delta to preserve cue duration (default true). */
  preserveDuration?: boolean;
}

export interface RippleShiftCuesResult {
  cues: BatchSubtitleCue[];
  shiftedCount: number;
  clampedCount: number;
}

export type ReadingSpeedIssueCode =
  | 'EMPTY_TEXT'
  | 'CPS_HIGH'
  | 'CPS_CRITICAL'
  | 'LINE_TOO_LONG'
  | 'TOO_MANY_LINES'
  | 'DURATION_TOO_SHORT'
  | 'DURATION_TOO_LONG';

export interface ReadingSpeedOptions {
  /** Warning threshold in characters per second (default 20). */
  maxCps?: number;
  /** Critical/error threshold in characters per second (default 25). */
  criticalCps?: number;
  /** Maximum recommended characters per line (default 42). */
  maxCharsPerLine?: number;
  /** Maximum recommended visible lines per cue (default 2). */
  maxLines?: number;
  /** Minimum recommended cue duration in seconds (default 0.7). */
  minDurationSec?: number;
  /** Maximum recommended cue duration in seconds (default 7.0). */
  maxDurationSec?: number;
  /** Ignore spaces when counting characters for CPS (default false). */
  ignoreWhitespaceInCps?: boolean;
  /** Analyze primary text, translation, or combined text (default 'primary'). */
  textTarget?: 'primary' | 'translation' | 'combined';
}

export interface CueReadingSpeedReport {
  cueIndex: number;
  cueId?: string;
  durationSec: number;
  charCount: number;
  cps: number;
  lineCount: number;
  maxLineLength: number;
  recommendedMinDurationSec: number;
  status: 'ok' | 'warning' | 'error';
  issues: ReadingSpeedIssueCode[];
}

export interface ReadingSpeedBatchSummary {
  totalCues: number;
  okCount: number;
  warningCount: number;
  errorCount: number;
  maxCpsObserved: number;
  averageCps: number;
  reports: CueReadingSpeedReport[];
}

export interface SplitBilingualOptions {
  /** Explicit inline separator (e.g. ' || ') checked before falling back to line-break splitting. */
  separator?: string | RegExp;
  /** Whether the first segment/line is the primary text (default true). */
  primaryFirst?: boolean;
}

export interface SplitBilingualLineResult {
  primary: string;
  secondary: string;
  isBilingual: boolean;
}

export interface MergeBilingualOptions {
  /** Join separator when flattening into `text` (default '\n'). */
  separator?: string;
  /** Maximum start-time difference in seconds to pair cues without overlap (default 0.25). */
  toleranceSec?: number;
  /** Whether to also populate stacked `text` with both languages or keep `text` + `translatedText` separate (default false). */
  flattenIntoText?: boolean;
}

export interface ResolveOverlapsOptions {
  /** Minimum gap enforced between consecutive cues in seconds (default 0). */
  minGapSec?: number;
  /** Minimum cue duration preserved when trimming (default 0.2). */
  minDurationSec?: number;
  /** Overlap resolution strategy: 'trim-previous', 'push-next', or 'midpoint' (default 'trim-previous'). */
  strategy?: 'trim-previous' | 'push-next' | 'midpoint';
  /** Sort cues chronologically by startTime before resolving overlaps (default true). */
  sortFirst?: boolean;
}

export interface ResolveOverlapsResult {
  cues: BatchSubtitleCue[];
  resolvedCount: number;
  overlapsFound: number;
}

export interface SubtitleSerializeBatchOptions {
  bilingualMode?: 'stacked' | 'primary-only' | 'translation-only';
  separator?: string;
  title?: string;
  includeCueIds?: boolean;
}

export interface ParsedVttDocument {
  headerTitle?: string;
  cues: BatchSubtitleCue[];
}

function roundMs(seconds: number): number {
  return Math.round(seconds * 1000) / 1000;
}

function normalizeNewlines(value: string): string {
  return value.replace(/\uFEFF/g, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

function stripInlineTags(text: string): string {
  let out = text;
  let prev: string;
  do {
    prev = out;
    let rebuilt = '';
    let i = 0;
    while (i < out.length) {
      const ch = out[i];
      if (ch === '<' && /[a-zA-Z/!]/.test(out[i + 1] || '')) {
        const closeIdx = out.indexOf('>', i + 1);
        if (closeIdx > i + 1) {
          i = closeIdx + 1;
          continue;
        }
      } else if (ch === '{' && out[i + 1] === '\\') {
        const closeBrace = out.indexOf('}', i + 2);
        if (closeBrace > i + 1) {
          i = closeBrace + 1;
          continue;
        }
      }
      rebuilt += ch;
      i += 1;
    }
    out = rebuilt;
  } while (out !== prev);
  return out;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function pad3(n: number): string {
  return String(n).padStart(3, '0');
}

/**
 * Formats seconds into an SRT timestamp (`HH:MM:SS,mmm`), clamping negative values to `00:00:00,000`.
 */
export function formatSrtTimestamp(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const totalMs = Math.round(safe * 1000);
  const ms = totalMs % 1000;
  const totalSec = Math.floor(totalMs / 1000);
  const ss = totalSec % 60;
  const mm = Math.floor((totalSec % 3600) / 60);
  const hh = Math.floor(totalSec / 3600);
  return `${pad2(hh)}:${pad2(mm)}:${pad2(ss)},${pad3(ms)}`;
}

/**
 * Formats seconds into a WebVTT timestamp (`HH:MM:SS.mmm`), clamping negative values to `00:00:00.000`.
 */
export function formatVttTimestamp(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const totalMs = Math.round(safe * 1000);
  const ms = totalMs % 1000;
  const totalSec = Math.floor(totalMs / 1000);
  const ss = totalSec % 60;
  const mm = Math.floor((totalSec % 3600) / 60);
  const hh = Math.floor(totalSec / 3600);
  return `${pad2(hh)}:${pad2(mm)}:${pad2(ss)}.${pad3(ms)}`;
}

/**
 * Parses an SRT timestamp (`HH:MM:SS,mmm` or `HH:MM:SS.mmm`) into seconds.
 * Throws if the timestamp format is invalid.
 */
export function parseSrtTimestamp(timestamp: string): number {
  const trimmed = timestamp.trim();
  const match = /^(\d{1,3}):([0-5]\d):([0-5]\d)[,.](\d{1,3})$/.exec(trimmed);
  if (!match) {
    throw new Error(`Invalid SRT timestamp: "${timestamp}"`);
  }
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  const ss = Number(match[3]);
  const ms = Number(match[4].padEnd(3, '0'));
  return roundMs(hh * 3600 + mm * 60 + ss + ms / 1000);
}

/**
 * Parses a WebVTT timestamp (`HH:MM:SS.mmm` or `MM:SS.mmm`) into seconds.
 * Throws if the timestamp format is invalid.
 */
export function parseVttTimestamp(timestamp: string): number {
  const trimmed = timestamp.trim();
  const longMatch = /^(\d{1,3}):([0-5]\d):([0-5]\d)\.(\d{1,3})$/.exec(trimmed);
  if (longMatch) {
    const hh = Number(longMatch[1]);
    const mm = Number(longMatch[2]);
    const ss = Number(longMatch[3]);
    const ms = Number(longMatch[4].padEnd(3, '0'));
    return roundMs(hh * 3600 + mm * 60 + ss + ms / 1000);
  }
  const shortMatch = /^([0-5]?\d):([0-5]\d)\.(\d{1,3})$/.exec(trimmed);
  if (shortMatch) {
    const mm = Number(shortMatch[1]);
    const ss = Number(shortMatch[2]);
    const ms = Number(shortMatch[3].padEnd(3, '0'));
    return roundMs(mm * 60 + ss + ms / 1000);
  }
  throw new Error(`Invalid VTT timestamp: "${timestamp}"`);
}

/**
 * Shifts subtitle cues by `deltaSec` (ripple time-shift), clamping timestamps at `minStartTimeSec` (default 0).
 */
export function rippleShiftSubtitleCues(
  cues: readonly BatchSubtitleCue[],
  deltaSec: number,
  options: RippleShiftCuesOptions = {}
): RippleShiftCuesResult {
  const safeDelta = Number.isFinite(deltaSec) ? deltaSec : 0;
  const fromTimeSec =
    typeof options.fromTimeSec === 'number' && Number.isFinite(options.fromTimeSec)
      ? options.fromTimeSec
      : -Infinity;
  const minStart =
    typeof options.minStartTimeSec === 'number' && Number.isFinite(options.minStartTimeSec) && options.minStartTimeSec >= 0
      ? options.minStartTimeSec
      : 0;
  const minDuration =
    typeof options.minDurationSec === 'number' && Number.isFinite(options.minDurationSec) && options.minDurationSec > 0
      ? options.minDurationSec
      : 0.1;
  const preserveDuration = options.preserveDuration ?? true;

  let shiftedCount = 0;
  let clampedCount = 0;

  const nextCues: BatchSubtitleCue[] = cues.map((cue) => {
    const rawStart = Number.isFinite(cue.startTime) ? cue.startTime : 0;
    const rawEnd = Number.isFinite(cue.endTime) ? Math.max(rawStart, cue.endTime) : rawStart + minDuration;
    if (rawStart < fromTimeSec) {
      return { ...cue, startTime: rawStart, endTime: rawEnd };
    }

    const duration = Math.max(minDuration, rawEnd - rawStart);
    const tentativeStart = rawStart + safeDelta;
    let nextStart = roundMs(Math.max(minStart, tentativeStart));
    let nextEnd: number;

    if (tentativeStart < minStart) {
      clampedCount++;
      nextStart = roundMs(minStart);
      if (preserveDuration) {
        nextEnd = roundMs(nextStart + duration);
      } else {
        const compressedEnd = Math.max(nextStart + minDuration, rawEnd + safeDelta);
        nextEnd = roundMs(compressedEnd);
      }
    } else {
      nextEnd = roundMs(Math.max(nextStart + minDuration, rawEnd + safeDelta));
    }

    if (safeDelta !== 0 || nextStart !== rawStart || nextEnd !== rawEnd) {
      shiftedCount++;
    }

    return {
      ...cue,
      startTime: nextStart,
      endTime: nextEnd,
    };
  });

  return {
    cues: nextCues,
    shiftedCount,
    clampedCount,
  };
}

/**
 * Analyzes reading speed (characters per second), line count, line length, and duration
 * across a batch of subtitle cues.
 */
export function analyzeSubtitleReadingSpeed(
  cues: readonly BatchSubtitleCue[],
  options: ReadingSpeedOptions = {}
): ReadingSpeedBatchSummary {
  const maxCps = typeof options.maxCps === 'number' && options.maxCps > 0 ? options.maxCps : 20;
  const criticalCps =
    typeof options.criticalCps === 'number' && options.criticalCps >= maxCps
      ? options.criticalCps
      : Math.max(maxCps, 25);
  const maxCharsPerLine =
    typeof options.maxCharsPerLine === 'number' && options.maxCharsPerLine > 0
      ? options.maxCharsPerLine
      : 42;
  const maxLines =
    typeof options.maxLines === 'number' && options.maxLines > 0 ? options.maxLines : 2;
  const minDurationSec =
    typeof options.minDurationSec === 'number' && options.minDurationSec > 0
      ? options.minDurationSec
      : 0.7;
  const maxDurationSec =
    typeof options.maxDurationSec === 'number' && options.maxDurationSec >= minDurationSec
      ? options.maxDurationSec
      : 7.0;
  const ignoreWhitespace = Boolean(options.ignoreWhitespaceInCps);
  const target = options.textTarget ?? 'primary';

  const reports: CueReadingSpeedReport[] = [];
  let okCount = 0;
  let warningCount = 0;
  let errorCount = 0;
  let maxCpsObserved = 0;
  let totalCps = 0;

  for (let i = 0; i < cues.length; i++) {
    const cue = cues[i];
    const durationSec = Math.max(0, roundMs(cue.endTime - cue.startTime));
    let rawText = cue.text || '';
    if (target === 'translation') {
      rawText = cue.translatedText || '';
    } else if (target === 'combined' && cue.translatedText) {
      rawText = `${cue.text}\n${cue.translatedText}`;
    }

    const cleanText = stripInlineTags(normalizeNewlines(rawText)).trim();
    const lines = cleanText.length > 0 ? cleanText.split('\n').map((l) => l.trim()) : [];
    const lineCount = lines.length;
    const maxLineLength = lines.reduce((acc, ln) => Math.max(acc, ln.length), 0);
    const charSource = lines.join(ignoreWhitespace ? '' : ' ');
    const charCount = ignoreWhitespace ? charSource.replace(/\s+/g, '').length : charSource.length;
    const cps =
      durationSec > 0 ? Math.round((charCount / durationSec) * 100) / 100 : charCount > 0 ? Infinity : 0;

    const issues: ReadingSpeedIssueCode[] = [];
    if (charCount === 0) {
      issues.push('EMPTY_TEXT');
    } else {
      if (cps > criticalCps) {
        issues.push('CPS_CRITICAL');
      } else if (cps > maxCps) {
        issues.push('CPS_HIGH');
      }
      if (maxLineLength > maxCharsPerLine) {
        issues.push('LINE_TOO_LONG');
      }
      if (lineCount > maxLines) {
        issues.push('TOO_MANY_LINES');
      }
    }

    if (durationSec < minDurationSec) {
      issues.push('DURATION_TOO_SHORT');
    } else if (durationSec > maxDurationSec) {
      issues.push('DURATION_TOO_LONG');
    }

    const hasError =
      issues.includes('CPS_CRITICAL') ||
      issues.includes('EMPTY_TEXT') ||
      durationSec <= 0;
    const status: CueReadingSpeedReport['status'] = hasError
      ? 'error'
      : issues.length > 0
        ? 'warning'
        : 'ok';

    if (status === 'ok') okCount++;
    else if (status === 'warning') warningCount++;
    else errorCount++;

    if (Number.isFinite(cps)) {
      maxCpsObserved = Math.max(maxCpsObserved, cps);
      totalCps += cps;
    }

    const recommendedMinDurationSec =
      charCount > 0 ? Math.max(minDurationSec, roundMs(charCount / maxCps)) : minDurationSec;

    reports.push({
      cueIndex: i,
      cueId: cue.id,
      durationSec,
      charCount,
      cps,
      lineCount,
      maxLineLength,
      recommendedMinDurationSec,
      status,
      issues,
    });
  }

  return {
    totalCues: cues.length,
    okCount,
    warningCount,
    errorCount,
    maxCpsObserved,
    averageCps: cues.length > 0 ? Math.round((totalCps / cues.length) * 100) / 100 : 0,
    reports,
  };
}

/**
 * Splits a single cue's text into primary and secondary language strings using an explicit
 * separator (such as ` || `) or multi-line split.
 */
export function splitBilingualCueText(
  cueText: string,
  options: SplitBilingualOptions = {}
): SplitBilingualLineResult {
  const clean = normalizeNewlines(cueText).trim();
  if (!clean) {
    return { primary: '', secondary: '', isBilingual: false };
  }

  const primaryFirst = options.primaryFirst ?? true;
  let first = '';
  let second = '';
  let isBilingual = false;

  if (options.separator !== undefined) {
    const parts = clean.split(options.separator).map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 2) {
      first = parts[0];
      second = parts.slice(1).join('\n');
      isBilingual = true;
    }
  }

  if (!isBilingual) {
    if (clean.includes('||')) {
      const parts = clean.split('||').map((p) => p.trim()).filter(Boolean);
      if (parts.length >= 2) {
        first = parts[0];
        second = parts.slice(1).join('\n');
        isBilingual = true;
      }
    }
  }

  if (!isBilingual) {
    const lines = clean.split('\n').map((ln) => ln.trim()).filter(Boolean);
    if (lines.length >= 2) {
      const mid = Math.ceil(lines.length / 2);
      first = lines.slice(0, mid).join('\n');
      second = lines.slice(mid).join('\n');
      isBilingual = true;
    } else {
      first = lines[0] ?? '';
    }
  }

  return !isBilingual || primaryFirst
    ? { primary: first, secondary: second, isBilingual }
    : { primary: second, secondary: first, isBilingual };
}

/**
 * Splits bilingual text inside each cue into `text` (primary) and `translatedText` (secondary).
 */
export function splitBilingualCues(
  cues: readonly BatchSubtitleCue[],
  options: SplitBilingualOptions = {}
): BatchSubtitleCue[] {
  return cues.map((cue) => {
    if (cue.translatedText && cue.translatedText.trim()) {
      return { ...cue };
    }
    const split = splitBilingualCueText(cue.text, options);
    if (!split.isBilingual) {
      return { ...cue, text: split.primary };
    }
    return {
      ...cue,
      text: split.primary,
      translatedText: split.secondary,
    };
  });
}

/**
 * Merges a primary cue list and a secondary/translation cue list by time overlap or start proximity.
 */
export function mergeBilingualCues(
  primaryCues: readonly BatchSubtitleCue[],
  secondaryCues: readonly BatchSubtitleCue[],
  options: MergeBilingualOptions = {}
): BatchSubtitleCue[] {
  const separator = options.separator ?? '\n';
  const toleranceSec =
    typeof options.toleranceSec === 'number' && options.toleranceSec >= 0
      ? options.toleranceSec
      : 0.25;
  const flatten = Boolean(options.flattenIntoText);

  const usedSecondary = new Set<number>();
  const merged: BatchSubtitleCue[] = [];

  for (const primary of primaryCues) {
    let bestIdx = -1;
    let bestScore = -Infinity;

    for (let j = 0; j < secondaryCues.length; j++) {
      if (usedSecondary.has(j)) continue;
      const sec = secondaryCues[j];
      const overlap = Math.min(primary.endTime, sec.endTime) - Math.max(primary.startTime, sec.startTime);
      const startDiff = Math.abs(primary.startTime - sec.startTime);
      if (overlap > 0 || startDiff <= toleranceSec) {
        const score = overlap > 0 ? 100 + overlap - startDiff * 0.1 : -startDiff;
        if (score > bestScore) {
          bestScore = score;
          bestIdx = j;
        }
      }
    }

    if (bestIdx >= 0) {
      usedSecondary.add(bestIdx);
      const secText = secondaryCues[bestIdx].text.trim();
      const primText = primary.text.trim();
      merged.push({
        ...primary,
        text: flatten && secText ? `${primText}${separator}${secText}` : primText,
        translatedText: secText || primary.translatedText,
      });
    } else {
      merged.push({ ...primary });
    }
  }

  return merged;
}

/**
 * Resolves overlapping subtitle cues using `'trim-previous'`, `'push-next'`, or `'midpoint'`.
 */
export function resolveOverlappingCues(
  cues: readonly BatchSubtitleCue[],
  options: ResolveOverlapsOptions = {}
): ResolveOverlapsResult {
  const minGapSec =
    typeof options.minGapSec === 'number' && options.minGapSec >= 0 ? options.minGapSec : 0;
  const minDurationSec =
    typeof options.minDurationSec === 'number' && options.minDurationSec > 0
      ? options.minDurationSec
      : 0.2;
  const strategy = options.strategy ?? 'trim-previous';
  const sortFirst = options.sortFirst ?? true;

  const working: BatchSubtitleCue[] = cues.map((c) => {
    const start = Math.max(0, Number.isFinite(c.startTime) ? c.startTime : 0);
    const end = Math.max(start + minDurationSec, Number.isFinite(c.endTime) ? c.endTime : start + minDurationSec);
    return { ...c, startTime: roundMs(start), endTime: roundMs(end) };
  });

  if (sortFirst) {
    working.sort((a, b) => a.startTime - b.startTime || a.endTime - b.endTime);
  }

  let overlapsFound = 0;
  let resolvedCount = 0;

  for (let i = 1; i < working.length; i++) {
    const prev = working[i - 1];
    const curr = working[i];
    const requiredNextStart = roundMs(prev.endTime + minGapSec);

    if (curr.startTime < requiredNextStart - 1e-6) {
      overlapsFound++;

      if (strategy === 'push-next') {
        const dur = Math.max(minDurationSec, curr.endTime - curr.startTime);
        curr.startTime = requiredNextStart;
        curr.endTime = roundMs(curr.startTime + dur);
        resolvedCount++;
      } else if (strategy === 'midpoint') {
        const midpoint = roundMs((prev.endTime + curr.startTime) * 0.5);
        const halfGap = minGapSec * 0.5;
        const nextPrevEnd = Math.max(roundMs(prev.startTime + minDurationSec), roundMs(midpoint - halfGap));
        prev.endTime = nextPrevEnd;
        const minCurrStart = roundMs(nextPrevEnd + minGapSec);
        if (curr.startTime < minCurrStart) {
          curr.startTime = minCurrStart;
          curr.endTime = Math.max(curr.endTime, roundMs(curr.startTime + minDurationSec));
        }
        resolvedCount++;
      } else {
        // 'trim-previous'
        const targetPrevEnd = roundMs(curr.startTime - minGapSec);
        const minPrevEnd = roundMs(prev.startTime + minDurationSec);
        if (targetPrevEnd >= minPrevEnd) {
          prev.endTime = targetPrevEnd;
        } else {
          prev.endTime = minPrevEnd;
          const dur = Math.max(minDurationSec, curr.endTime - curr.startTime);
          curr.startTime = roundMs(prev.endTime + minGapSec);
          curr.endTime = Math.max(curr.endTime, roundMs(curr.startTime + dur));
        }
        resolvedCount++;
      }
    }
  }

  return {
    cues: working,
    resolvedCount,
    overlapsFound,
  };
}

function resolveCueTextForSerialization(
  cue: BatchSubtitleCue,
  options: SubtitleSerializeBatchOptions
): string {
  const mode = options.bilingualMode ?? 'stacked';
  const separator = options.separator ?? '\n';
  const primary = normalizeNewlines(cue.text || '').trim();
  const secondary = normalizeNewlines(cue.translatedText || '').trim();

  if (mode === 'primary-only') return primary;
  if (mode === 'translation-only') return secondary || primary;
  if (primary && secondary) return `${primary}${separator}${secondary}`;
  return primary || secondary;
}

/**
 * Parses an SRT document string into normalized `BatchSubtitleCue[]`.
 */
export function parseSrt(srtContent: string): BatchSubtitleCue[] {
  const normalized = normalizeNewlines(srtContent).trim();
  if (!normalized) return [];

  const blocks = normalized.split(/\n{2,}/);
  const cues: BatchSubtitleCue[] = [];

  for (const block of blocks) {
    const lines = block.split('\n');
    if (lines.length === 0) continue;

    let timingLineIdx = lines.findIndex((ln) => ln.includes('-->'));
    if (timingLineIdx === -1) continue;

    const timingLine = lines[timingLineIdx];
    const parts = timingLine.split('-->');
    if (parts.length !== 2) continue;

    let startTime: number;
    let endTime: number;
    try {
      startTime = parseSrtTimestamp(parts[0]);
      endTime = parseSrtTimestamp(parts[1].trim().split(/\s+/)[0]);
    } catch {
      continue;
    }

    let index: number | undefined;
    if (timingLineIdx > 0) {
      const maybeNum = Number(lines[timingLineIdx - 1].trim());
      if (Number.isInteger(maybeNum) && maybeNum > 0) {
        index = maybeNum;
      }
    }

    const text = lines.slice(timingLineIdx + 1).join('\n').trim();
    cues.push({
      index: index ?? cues.length + 1,
      startTime,
      endTime: Math.max(startTime, endTime),
      text,
    });
  }

  return cues;
}

/**
 * Serializes `BatchSubtitleCue[]` into standard SRT format.
 */
export function serializeSrt(
  cues: readonly BatchSubtitleCue[],
  options: SubtitleSerializeBatchOptions = {}
): string {
  const ordered = cues.slice().sort((a, b) => a.startTime - b.startTime);
  const blocks: string[] = [];

  for (let i = 0; i < ordered.length; i++) {
    const cue = ordered[i];
    const body = resolveCueTextForSerialization(cue, options);
    if (!body) continue;
    const start = formatSrtTimestamp(cue.startTime);
    const end = formatSrtTimestamp(Math.max(cue.startTime, cue.endTime));
    blocks.push(`${blocks.length + 1}\n${start} --> ${end}\n${body}`);
  }

  return blocks.join('\n\n') + (blocks.length > 0 ? '\n' : '');
}

/**
 * Parses a WebVTT document string into header metadata and `BatchSubtitleCue[]`.
 */
export function parseVtt(vttContent: string): ParsedVttDocument {
  const normalized = normalizeNewlines(vttContent).trim();
  if (!normalized) return { cues: [] };

  const blocks = normalized.split(/\n{2,}/);
  let headerTitle: string | undefined;
  const cues: BatchSubtitleCue[] = [];

  for (let b = 0; b < blocks.length; b++) {
    const block = blocks[b].trim();
    if (!block) continue;
    const lines = block.split('\n');

    if (b === 0 && lines[0].startsWith('WEBVTT')) {
      const rest = lines[0].slice('WEBVTT'.length).replace(/^[\s-]+/, '').trim();
      if (rest) headerTitle = rest;
      continue;
    }

    if (lines[0].startsWith('NOTE') || lines[0].startsWith('STYLE') || lines[0].startsWith('REGION')) {
      continue;
    }

    const timingLineIdx = lines.findIndex((ln) => ln.includes('-->'));
    if (timingLineIdx === -1) continue;

    const timingLine = lines[timingLineIdx];
    const arrowParts = timingLine.split('-->');
    if (arrowParts.length !== 2) continue;

    const rightTokens = arrowParts[1].trim().split(/\s+/);
    const endToken = rightTokens[0];
    const settings = rightTokens.slice(1).join(' ').trim() || undefined;

    let startTime: number;
    let endTime: number;
    try {
      startTime = parseVttTimestamp(arrowParts[0]);
      endTime = parseVttTimestamp(endToken);
    } catch {
      continue;
    }

    const id = timingLineIdx > 0 ? lines[timingLineIdx - 1].trim() || undefined : undefined;
    const text = lines.slice(timingLineIdx + 1).join('\n').trim();

    cues.push({
      id,
      startTime,
      endTime: Math.max(startTime, endTime),
      text,
      settings,
    });
  }

  return { headerTitle, cues };
}

/**
 * Serializes `BatchSubtitleCue[]` into WebVTT format.
 */
export function serializeVtt(
  cues: readonly BatchSubtitleCue[],
  options: SubtitleSerializeBatchOptions = {}
): string {
  const ordered = cues.slice().sort((a, b) => a.startTime - b.startTime);
  const header = options.title ? `WEBVTT - ${options.title}` : 'WEBVTT';
  const blocks: string[] = [header];

  for (let i = 0; i < ordered.length; i++) {
    const cue = ordered[i];
    const body = resolveCueTextForSerialization(cue, options);
    if (!body) continue;
    const start = formatVttTimestamp(cue.startTime);
    const end = formatVttTimestamp(Math.max(cue.startTime, cue.endTime));
    const timing = cue.settings ? `${start} --> ${end} ${cue.settings}` : `${start} --> ${end}`;
    const cueId = options.includeCueIds ? cue.id || `cue-${i + 1}` : undefined;
    blocks.push(cueId ? `${cueId}\n${timing}\n${body}` : `${timing}\n${body}`);
  }

  return blocks.join('\n\n') + '\n';
}

/**
 * Converts an SRT string to WebVTT format.
 */
export function srtToVtt(srtContent: string, options: SubtitleSerializeBatchOptions = {}): string {
  return serializeVtt(parseSrt(srtContent), options);
}

/**
 * Converts a WebVTT string to SRT format.
 */
export function vttToSrt(vttContent: string, options: SubtitleSerializeBatchOptions = {}): string {
  return serializeSrt(parseVtt(vttContent).cues, options);
}
