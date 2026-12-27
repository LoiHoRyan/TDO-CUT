export type BilingualTextMode = 'stacked' | 'primary-only' | 'translation-only';

export interface SubtitleCue {
  id?: string;
  startTime: number;
  duration?: number;
  endTime?: number;
  text: string;
  translatedText?: string;
  trackIndex?: number;
  speaker?: string;
}

export interface SubtitleTimelineClipInput {
  id?: string;
  trackIndex: number;
  startTime: number;
  duration: number;
  subtitleText?: string;
  translatedText?: string;
  stickerEmoji?: string;
  speaker?: string;
}

export type SubtitleInputItem = SubtitleCue | SubtitleTimelineClipInput;

export interface ExtractBilingualCuesOptions {
  primaryTrackIndex?: number;
  translationTrackIndex?: number;
  pairToleranceSec?: number;
  includeUnpairedTranslations?: boolean;
}

export interface SrtSerializeOptions extends ExtractBilingualCuesOptions {
  bilingualMode?: BilingualTextMode;
  bilingualSeparator?: string;
  stripFormattingTags?: boolean;
}

export interface VttSerializeOptions extends ExtractBilingualCuesOptions {
  title?: string;
  kind?: 'subtitles' | 'captions';
  language?: string;
  bilingualMode?: BilingualTextMode;
  bilingualSeparator?: string;
  includeCueIds?: boolean;
  wrapTranslationSpan?: boolean;
  cueSettings?: string;
}

export interface AssStyleConfig {
  name?: string;
  fontName?: string;
  fontSize?: number;
  primaryColorHex?: string;
  outlineColorHex?: string;
  backColorHex?: string;
  backAlpha?: number;
  bold?: boolean;
  italic?: boolean;
  outline?: number;
  shadow?: number;
  alignment?: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
  marginL?: number;
  marginR?: number;
  marginV?: number;
}

export interface AssSerializeOptions extends ExtractBilingualCuesOptions {
  title?: string;
  playResX?: number;
  playResY?: number;
  primaryStyle?: AssStyleConfig;
  translationStyle?: AssStyleConfig;
  includePrimaryTrack?: boolean;
  includeTranslationTrack?: boolean;
}

export interface SbvSerializeOptions extends ExtractBilingualCuesOptions {
  bilingualMode?: BilingualTextMode;
  bilingualSeparator?: string;
}

export interface TranscriptSerializeOptions extends ExtractBilingualCuesOptions {
  includeTimestamps?: boolean;
  includeSpeakers?: boolean;
  bilingualLayout?: 'inline' | 'stacked' | 'primary-only' | 'translation-only';
  translationPrefix?: string;
  entrySeparator?: string;
}

function isCueObject(item: SubtitleInputItem): item is SubtitleCue {
  return 'text' in item && typeof item.text === 'string';
}

function normalizeLineBreaks(text: string): string {
  return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function pad3(n: number): string {
  return String(n).padStart(3, '0');
}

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

export function formatSbvTimestamp(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const totalMs = Math.round(safe * 1000);
  const ms = totalMs % 1000;
  const totalSec = Math.floor(totalMs / 1000);
  const ss = totalSec % 60;
  const mm = Math.floor((totalSec % 3600) / 60);
  const hh = Math.floor(totalSec / 3600);
  return `${hh}:${pad2(mm)}:${pad2(ss)}.${pad3(ms)}`;
}

export function formatAssTimestamp(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const totalCs = Math.round(safe * 100);
  const cs = totalCs % 100;
  const totalSec = Math.floor(totalCs / 100);
  const ss = totalSec % 60;
  const mm = Math.floor((totalSec % 3600) / 60);
  const hh = Math.floor(totalSec / 3600);
  return `${hh}:${pad2(mm)}:${pad2(ss)}.${pad2(cs)}`;
}

export function cssHexToAssColor(hexColor: string, alpha01 = 0): string {
  const cleaned = hexColor.trim().replace(/^#/, '');
  const expanded =
    cleaned.length === 3
      ? cleaned
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : cleaned;
  const validHex = /^[0-9a-fA-F]{6}$/.test(expanded) ? expanded.toUpperCase() : 'FFFFFF';
  const r = validHex.slice(0, 2);
  const g = validHex.slice(2, 4);
  const b = validHex.slice(4, 6);
  const clampedAlpha = Math.max(0, Math.min(1, Number.isFinite(alpha01) ? alpha01 : 0));
  const aa = Math.round(clampedAlpha * 255)
    .toString(16)
    .toUpperCase()
    .padStart(2, '0');
  return `&H${aa}${b}${g}${r}`;
}

export function extractBilingualSubtitleCues(
  items: readonly SubtitleInputItem[],
  options: ExtractBilingualCuesOptions = {}
): SubtitleCue[] {
  const primaryTrackIndex = options.primaryTrackIndex ?? 2;
  const translationTrackIndex = options.translationTrackIndex ?? 6;
  const pairToleranceSec = options.pairToleranceSec ?? 0.35;
  const includeUnpairedTranslations = options.includeUnpairedTranslations ?? true;

  const primaryCues: SubtitleCue[] = [];
  const translationCues: Array<SubtitleCue & { paired?: boolean }> = [];

  const STACKED_TEXT_TRACKS = new Set([primaryTrackIndex, 8, 9, 10, 11, 12]);

  for (const item of items) {
    if (!Number.isFinite(item.startTime)) continue;
    if ((item as { disabled?: boolean }).disabled) continue;
    const startTime = Math.max(0, item.startTime);

    if (isCueObject(item)) {
      const rawEnd =
        typeof item.endTime === 'number' && Number.isFinite(item.endTime)
          ? item.endTime
          : startTime + (typeof item.duration === 'number' && Number.isFinite(item.duration) ? item.duration : 0);
      const endTime = Math.max(startTime + 0.01, rawEnd);
      const text = normalizeLineBreaks(item.text);
      const translatedText = item.translatedText
        ? normalizeLineBreaks(item.translatedText)
        : undefined;
      if (!text && !translatedText) continue;

      if (item.trackIndex === translationTrackIndex && !translatedText) {
        translationCues.push({
          id: item.id,
          startTime,
          endTime,
          duration: endTime - startTime,
          text,
          trackIndex: translationTrackIndex,
          speaker: item.speaker,
        });
      } else {
        primaryCues.push({
          id: item.id,
          startTime,
          endTime,
          duration: endTime - startTime,
          text,
          translatedText,
          trackIndex: item.trackIndex ?? primaryTrackIndex,
          speaker: item.speaker,
        });
      }
      continue;
    }

    // TimelineClip-compatible input
    if (item.stickerEmoji) continue;
    const text = normalizeLineBreaks(item.subtitleText ?? '');
    const translated = item.translatedText ? normalizeLineBreaks(item.translatedText) : undefined;
    if (!text && !translated) continue;

    const duration = Number.isFinite(item.duration) && item.duration > 0 ? item.duration : 0.01;
    const endTime = startTime + duration;

    if (item.trackIndex === translationTrackIndex) {
      translationCues.push({
        id: item.id,
        startTime,
        endTime,
        duration,
        text,
        trackIndex: translationTrackIndex,
        speaker: item.speaker,
      });
    } else if (STACKED_TEXT_TRACKS.has(item.trackIndex)) {
      primaryCues.push({
        id: item.id,
        startTime,
        endTime,
        duration,
        text,
        translatedText: translated,
        trackIndex: item.trackIndex,
        speaker: item.speaker,
      });
    }
  }

  primaryCues.sort((a, b) => a.startTime - b.startTime);
  translationCues.sort((a, b) => a.startTime - b.startTime);

  // Pair Track 6 translation cues onto matching Track 2 primary cues
  for (const pCue of primaryCues) {
    if (pCue.translatedText) continue;
    const pEnd = pCue.endTime ?? pCue.startTime + (pCue.duration ?? 0);

    let bestMatch: (SubtitleCue & { paired?: boolean }) | null = null;
    let bestScore = -Infinity;

    for (const tCue of translationCues) {
      if (tCue.paired) continue;
      const tEnd = tCue.endTime ?? tCue.startTime + (tCue.duration ?? 0);
      const overlap = Math.min(pEnd, tEnd) - Math.max(pCue.startTime, tCue.startTime);
      const startDiff = Math.abs(pCue.startTime - tCue.startTime);

      if (overlap > 0 || startDiff <= pairToleranceSec) {
        const score = overlap * 10 - startDiff;
        if (score > bestScore) {
          bestScore = score;
          bestMatch = tCue;
        }
      }
    }

    if (bestMatch) {
      bestMatch.paired = true;
      pCue.translatedText = bestMatch.text;
    }
  }

  if (includeUnpairedTranslations) {
    for (const tCue of translationCues) {
      if (tCue.paired) continue;
      primaryCues.push({
        id: tCue.id,
        startTime: tCue.startTime,
        endTime: tCue.endTime,
        duration: tCue.duration,
        text: '',
        translatedText: tCue.text,
        trackIndex: translationTrackIndex,
        speaker: tCue.speaker,
      });
    }
    primaryCues.sort((a, b) => a.startTime - b.startTime);
  }

  return primaryCues;
}

function resolveCueText(
  cue: SubtitleCue,
  mode: BilingualTextMode,
  separator: string
): string {
  const primary = cue.text.trim();
  const translation = (cue.translatedText ?? '').trim();

  switch (mode) {
    case 'primary-only':
      return primary;
    case 'translation-only':
      return translation || primary;
    case 'stacked':
    default:
      if (primary && translation) {
        return `${primary}${separator}${translation}`;
      }
      return primary || translation;
  }
}

function resolveEndTime(cue: SubtitleCue): number {
  if (typeof cue.endTime === 'number' && Number.isFinite(cue.endTime)) {
    return Math.max(cue.startTime + 0.01, cue.endTime);
  }
  const dur = typeof cue.duration === 'number' && Number.isFinite(cue.duration) ? cue.duration : 0.01;
  return Math.max(cue.startTime + 0.01, cue.startTime + dur);
}

function stripHtmlTagsSafely(input: string): string {
  let out = input;
  let prev: string;
  do {
    prev = out;
    out = out.replace(/<\/?[a-zA-Z!][^>]*>/g, '');
  } while (out !== prev);
  return out;
}

export function serializeSubtitlesToSrt(
  items: readonly SubtitleInputItem[],
  options: SrtSerializeOptions = {}
): string {
  const mode = options.bilingualMode ?? 'stacked';
  const separator = options.bilingualSeparator ?? '\n';
  const cues = extractBilingualSubtitleCues(items, options);

  const blocks: string[] = [];
  let index = 1;

  for (const cue of cues) {
    let body = resolveCueText(cue, mode, separator);
    if (options.stripFormattingTags) {
      body = stripHtmlTagsSafely(body);
    }
    if (!body) continue;

    const start = formatSrtTimestamp(cue.startTime);
    const end = formatSrtTimestamp(resolveEndTime(cue));
    blocks.push(`${index}\n${start} --> ${end}\n${body}`);
    index++;
  }

  return blocks.length > 0 ? `${blocks.join('\n\n')}\n` : '';
}

export function serializeSubtitlesToVtt(
  items: readonly SubtitleInputItem[],
  options: VttSerializeOptions = {}
): string {
  const mode = options.bilingualMode ?? 'stacked';
  const separator = options.bilingualSeparator ?? '\n';
  const cues = extractBilingualSubtitleCues(items, options);

  const headerLines = ['WEBVTT'];
  if (options.title) headerLines.push(`Title: ${options.title}`);
  if (options.kind) headerLines.push(`Kind: ${options.kind}`);
  if (options.language) headerLines.push(`Language: ${options.language}`);

  const blocks: string[] = [headerLines.join('\n')];
  let idx = 1;

  for (const cue of cues) {
    let textBody: string;
    if (
      mode === 'stacked' &&
      options.wrapTranslationSpan &&
      cue.text.trim() &&
      cue.translatedText?.trim()
    ) {
      textBody = `${cue.text.trim()}${separator}<c.translation>${cue.translatedText.trim()}</c>`;
    } else {
      textBody = resolveCueText(cue, mode, separator);
    }

    if (!textBody) continue;

    const start = formatVttTimestamp(cue.startTime);
    const end = formatVttTimestamp(resolveEndTime(cue));
    const timingLine = options.cueSettings
      ? `${start} --> ${end} ${options.cueSettings.trim()}`
      : `${start} --> ${end}`;

    const lines: string[] = [];
    if (options.includeCueIds) {
      lines.push(cue.id ? String(cue.id) : String(idx));
    }
    lines.push(timingLine);
    lines.push(textBody);
    blocks.push(lines.join('\n'));
    idx++;
  }

  return `${blocks.join('\n\n')}\n`;
}

function formatAssStyleLine(style: Required<AssStyleConfig>): string {
  const primary = cssHexToAssColor(style.primaryColorHex, 0);
  const secondary = primary;
  const outline = cssHexToAssColor(style.outlineColorHex, 0);
  const back = cssHexToAssColor(style.backColorHex, style.backAlpha);
  const boldFlag = style.bold ? -1 : 0;
  const italicFlag = style.italic ? -1 : 0;

  return (
    `Style: ${style.name},${style.fontName},${style.fontSize},` +
    `${primary},${secondary},${outline},${back},` +
    `${boldFlag},${italicFlag},0,0,100,100,0,0,1,${style.outline},${style.shadow},` +
    `${style.alignment},${style.marginL},${style.marginR},${style.marginV},1`
  );
}

function escapeAssText(text: string): string {
  return normalizeLineBreaks(text)
    .replace(/\\/g, '\\\\')
    .replace(/\{/g, '\\{')
    .replace(/\}/g, '\\}')
    .replace(/\n/g, '\\N');
}

export function serializeBilingualAss(
  items: readonly SubtitleInputItem[],
  options: AssSerializeOptions = {}
): string {
  const title = options.title ?? 'TDO-CUT Bilingual Subtitles';
  const playResX = options.playResX ?? 1920;
  const playResY = options.playResY ?? 1080;
  const includePrimaryTrack = options.includePrimaryTrack ?? true;
  const includeTranslationTrack = options.includeTranslationTrack ?? true;

  const primaryStyle: Required<AssStyleConfig> = {
    name: options.primaryStyle?.name ?? 'Track2_Primary',
    fontName: options.primaryStyle?.fontName ?? 'Inter',
    fontSize: options.primaryStyle?.fontSize ?? 54,
    primaryColorHex: options.primaryStyle?.primaryColorHex ?? '#FFFFFF',
    outlineColorHex: options.primaryStyle?.outlineColorHex ?? '#000000',
    backColorHex: options.primaryStyle?.backColorHex ?? '#000000',
    backAlpha: options.primaryStyle?.backAlpha ?? 0.45,
    bold: options.primaryStyle?.bold ?? true,
    italic: options.primaryStyle?.italic ?? false,
    outline: options.primaryStyle?.outline ?? 2.5,
    shadow: options.primaryStyle?.shadow ?? 1.5,
    alignment: options.primaryStyle?.alignment ?? 2,
    marginL: options.primaryStyle?.marginL ?? 48,
    marginR: options.primaryStyle?.marginR ?? 48,
    marginV: options.primaryStyle?.marginV ?? 96,
  };

  const translationStyle: Required<AssStyleConfig> = {
    name: options.translationStyle?.name ?? 'Track6_Translation',
    fontName: options.translationStyle?.fontName ?? 'Inter',
    fontSize: options.translationStyle?.fontSize ?? 42,
    primaryColorHex: options.translationStyle?.primaryColorHex ?? '#FFD95A',
    outlineColorHex: options.translationStyle?.outlineColorHex ?? '#000000',
    backColorHex: options.translationStyle?.backColorHex ?? '#000000',
    backAlpha: options.translationStyle?.backAlpha ?? 0.5,
    bold: options.translationStyle?.bold ?? false,
    italic: options.translationStyle?.italic ?? true,
    outline: options.translationStyle?.outline ?? 2,
    shadow: options.translationStyle?.shadow ?? 1,
    alignment: options.translationStyle?.alignment ?? 2,
    marginL: options.translationStyle?.marginL ?? 48,
    marginR: options.translationStyle?.marginR ?? 48,
    marginV: options.translationStyle?.marginV ?? 36,
  };

  const cues = extractBilingualSubtitleCues(items, options);
  const events: string[] = [];

  for (const cue of cues) {
    const start = formatAssTimestamp(cue.startTime);
    const end = formatAssTimestamp(resolveEndTime(cue));
    const speaker = (cue.speaker ?? '').replace(/,/g, ' ').trim();

    if (includePrimaryTrack && cue.text.trim()) {
      events.push(
        `Dialogue: 0,${start},${end},${primaryStyle.name},${speaker},0,0,0,,${escapeAssText(
          cue.text
        )}`
      );
    }

    if (includeTranslationTrack && cue.translatedText?.trim()) {
      events.push(
        `Dialogue: 1,${start},${end},${translationStyle.name},${speaker},0,0,0,,${escapeAssText(
          cue.translatedText
        )}`
      );
    }
  }

  const lines = [
    '[Script Info]',
    `Title: ${title}`,
    'ScriptType: v4.00+',
    'WrapStyle: 0',
    'ScaledBorderAndShadow: yes',
    'YCbCr Matrix: TV.709',
    `PlayResX: ${playResX}`,
    `PlayResY: ${playResY}`,
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    formatAssStyleLine(primaryStyle),
    formatAssStyleLine(translationStyle),
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    ...events,
  ];

  return `${lines.join('\n')}\n`;
}

export function serializeSubtitlesToSbv(
  items: readonly SubtitleInputItem[],
  options: SbvSerializeOptions = {}
): string {
  const mode = options.bilingualMode ?? 'stacked';
  const separator = options.bilingualSeparator ?? '\n';
  const cues = extractBilingualSubtitleCues(items, options);

  const blocks: string[] = [];
  for (const cue of cues) {
    const body = resolveCueText(cue, mode, separator);
    if (!body) continue;

    const start = formatSbvTimestamp(cue.startTime);
    const end = formatSbvTimestamp(resolveEndTime(cue));
    blocks.push(`${start},${end}\n${body}`);
  }

  return blocks.length > 0 ? `${blocks.join('\n\n')}\n` : '';
}

function formatTranscriptTimestamp(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const hh = Math.floor(safe / 3600);
  const mm = Math.floor((safe % 3600) / 60);
  const ss = safe % 60;
  return hh > 0 ? `${pad2(hh)}:${pad2(mm)}:${pad2(ss)}` : `${pad2(mm)}:${pad2(ss)}`;
}

function collapseTranscriptWhitespace(text: string): string {
  return stripHtmlTagsSafely(text).replace(/\s+/g, ' ').trim();
}

export function serializeBilingualTranscript(
  items: readonly SubtitleInputItem[],
  options: TranscriptSerializeOptions = {}
): string {
  const includeTimestamps = options.includeTimestamps ?? true;
  const includeSpeakers = options.includeSpeakers ?? true;
  const layout = options.bilingualLayout ?? 'stacked';
  const translationPrefix = options.translationPrefix ?? '→ ';
  const entrySeparator = options.entrySeparator ?? '\n\n';

  const cues = extractBilingualSubtitleCues(items, options);
  const entries: string[] = [];

  for (const cue of cues) {
    const primary = collapseTranscriptWhitespace(cue.text);
    const translation = collapseTranscriptWhitespace(cue.translatedText ?? '');

    if (!primary && !translation) continue;

    const prefixParts: string[] = [];
    if (includeTimestamps) {
      prefixParts.push(`[${formatTranscriptTimestamp(cue.startTime)}]`);
    }
    if (includeSpeakers && cue.speaker?.trim()) {
      prefixParts.push(`${cue.speaker.trim()}:`);
    }
    const prefix = prefixParts.length > 0 ? `${prefixParts.join(' ')} ` : '';

    if (layout === 'primary-only') {
      if (primary) entries.push(`${prefix}${primary}`);
    } else if (layout === 'translation-only') {
      const chosen = translation || primary;
      if (chosen) entries.push(`${prefix}${chosen}`);
    } else if (layout === 'inline') {
      if (primary && translation) {
        entries.push(`${prefix}${primary} (${translation})`);
      } else {
        entries.push(`${prefix}${primary || translation}`);
      }
    } else {
      if (primary && translation) {
        entries.push(`${prefix}${primary}\n${translationPrefix}${translation}`);
      } else {
        entries.push(`${prefix}${primary || translation}`);
      }
    }
  }

  return entries.length > 0 ? `${entries.join(entrySeparator)}\n` : '';
}
