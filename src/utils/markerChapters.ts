/**
 * Zero-dependency Chapter Marker validator, YouTube chapter formatter/parser,
 * and Markdown / CSV / FFmpeg FFMETADATA1 serializer & parser.
 */

export interface ChapterMarkerInput {
  id?: string;
  timeSec: number;
  label: string;
  color?: string;
  note?: string;
}

export interface NormalizedChapterMarker {
  id: string;
  index: number;
  timeSec: number;
  endTimeSec?: number;
  durationSec?: number;
  timestamp: string;
  label: string;
  color?: string;
  note?: string;
}

export interface ChapterValidationIssue {
  code:
    | 'INVALID_TIME'
    | 'EMPTY_LABEL'
    | 'MISSING_ZERO_ANCHOR'
    | 'DUPLICATE_TIMESTAMP'
    | 'TOO_FEW_CHAPTERS'
    | 'CHAPTER_TOO_SHORT'
    | 'OUT_OF_DURATION'
    | 'TITLE_TOO_LONG';
  severity: 'error' | 'warning';
  message: string;
  markerIndex?: number;
  timeSec?: number;
}

export interface ChapterValidateOptions {
  totalDurationSec?: number;
  requireZeroAnchor?: boolean;
  /** Minimum chapters expected by YouTube (default: 3). */
  minChapters?: number;
  /** Minimum chapter length in seconds expected by YouTube (default: 10). */
  minChapterDurationSec?: number;
  /** Snap a marker within this distance of 0s to 00:00 (default: 0.5). */
  snapZeroToleranceSec?: number;
  /** Fallback label when auto-inserting 00:00 anchor if autoFixZeroAnchor is true. */
  defaultAnchorLabel?: string;
  /** Automatically insert or snap 00:00 anchor in normalized output (default: true). */
  autoFixZeroAnchor?: boolean;
  maxTitleLength?: number;
}

export interface ChapterValidationResult {
  valid: boolean;
  errors: ChapterValidationIssue[];
  warnings: ChapterValidationIssue[];
  normalized: NormalizedChapterMarker[];
}

export interface YouTubeFormatOptions {
  separator?: string;
  defaultAnchorLabel?: string;
  snapZeroToleranceSec?: number;
  padHours?: boolean;
  forceHours?: boolean;
  totalDurationSec?: number;
}

export interface MarkdownExportOptions {
  title?: string;
  format?: 'table' | 'list';
  totalDurationSec?: number;
  ensureZeroAnchor?: boolean;
  includeNotes?: boolean;
}

export interface CsvExportOptions {
  totalDurationSec?: number;
  ensureZeroAnchor?: boolean;
  includeHeader?: boolean;
}

export interface FfmpegMetadataOptions {
  title?: string;
  artist?: string;
  comment?: string;
  totalDurationSec?: number;
  ensureZeroAnchor?: boolean;
  defaultAnchorLabel?: string;
  /** Fallback duration (sec) for the final chapter if totalDurationSec is omitted (default: 10). */
  fallbackLastChapterDurationSec?: number;
}

function roundMs(sec: number): number {
  return Math.max(0, Math.round(sec * 1000));
}

function pad2(n: number): string {
  return String(Math.floor(n)).padStart(2, '0');
}

/**
 * Formats seconds as `MM:SS` or `H:MM:SS` / `HH:MM:SS` for YouTube chapters.
 */
export function formatYouTubeTimestamp(
  seconds: number,
  options: { forceHours?: boolean; padHours?: boolean } = {}
): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds + 1e-6) : 0;
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;

  if (hrs > 0 || options.forceHours) {
    const hStr = options.padHours ? pad2(hrs) : String(hrs);
    return `${hStr}:${pad2(mins)}:${pad2(secs)}`;
  }
  return `${pad2(mins)}:${pad2(secs)}`;
}

/**
 * Parses `MM:SS`, `M:SS`, `H:MM:SS`, or `HH:MM:SS` (with optional `.ms`) into seconds.
 */
export function parseTimestampToSeconds(raw: string): number | null {
  const trimmed = raw.trim();
  const match = /^(\d{1,3}):([0-5]\d)(?::([0-5]\d))?(?:[.,](\d{1,3}))?$/.exec(trimmed);
  if (!match) return null;

  const first = Number(match[1]);
  const second = Number(match[2]);
  const third = match[3] !== undefined ? Number(match[3]) : null;
  const frac = match[4] ? Number(`0.${match[4]}`) : 0;

  if (third !== null) {
    return first * 3600 + second * 60 + third + frac;
  }
  return first * 60 + second + frac;
}

/**
 * Guarantees a chapter starting at `00:00` (either snapping an existing marker near 0
 * or prepending an anchor chapter) and returns chronologically sorted chapters.
 */
export function ensureZeroAnchorChapter(
  markers: ChapterMarkerInput[],
  defaultAnchorLabel = 'Intro',
  snapZeroToleranceSec = 0.5
): ChapterMarkerInput[] {
  const validSorted = markers
    .filter((m) => Number.isFinite(m.timeSec) && m.timeSec >= 0)
    .map((m) => ({
      ...m,
      timeSec: Number(m.timeSec.toFixed(3)),
      label: m.label.trim(),
    }))
    .sort((a, b) => a.timeSec - b.timeSec);

  if (validSorted.length === 0) {
    return [{ id: 'anchor-0', timeSec: 0, label: defaultAnchorLabel.trim() || 'Intro' }];
  }

  if (validSorted[0].timeSec <= Math.max(0, snapZeroToleranceSec)) {
    validSorted[0] = {
      ...validSorted[0],
      timeSec: 0,
      label: validSorted[0].label || defaultAnchorLabel.trim() || 'Intro',
    };
    return validSorted;
  }

  return [
    {
      id: 'anchor-0',
      timeSec: 0,
      label: defaultAnchorLabel.trim() || 'Intro',
    },
    ...validSorted,
  ];
}

function buildNormalizedChapters(
  markers: ChapterMarkerInput[],
  totalDurationSec?: number,
  forceHours = false,
  padHours = false
): NormalizedChapterMarker[] {
  const sorted = [...markers].sort((a, b) => a.timeSec - b.timeSec);
  const maxTime = sorted.length > 0 ? sorted[sorted.length - 1].timeSec : 0;
  const useHours = forceHours || maxTime >= 3600;

  return sorted.map((m, idx) => {
    const nextStart = idx + 1 < sorted.length ? sorted[idx + 1].timeSec : totalDurationSec;
    const endTimeSec =
      typeof nextStart === 'number' && Number.isFinite(nextStart) && nextStart >= m.timeSec
        ? Number(nextStart.toFixed(3))
        : undefined;
    const durationSec =
      endTimeSec !== undefined ? Number(Math.max(0, endTimeSec - m.timeSec).toFixed(3)) : undefined;

    return {
      id: m.id ?? `chapter-${idx + 1}`,
      index: idx,
      timeSec: Number(m.timeSec.toFixed(3)),
      endTimeSec,
      durationSec,
      timestamp: formatYouTubeTimestamp(m.timeSec, { forceHours: useHours, padHours }),
      label: m.label.trim(),
      ...(m.color ? { color: m.color } : {}),
      ...(m.note ? { note: m.note } : {}),
    };
  });
}

/**
 * Validates chapter markers against structural and YouTube chapter rules.
 */
export function validateChapterMarkers(
  markers: ChapterMarkerInput[],
  options: ChapterValidateOptions = {}
): ChapterValidationResult {
  const {
    totalDurationSec,
    requireZeroAnchor = true,
    minChapters = 3,
    minChapterDurationSec = 10,
    snapZeroToleranceSec = 0.5,
    defaultAnchorLabel = 'Intro',
    autoFixZeroAnchor = true,
    maxTitleLength = 100,
  } = options;

  const errors: ChapterValidationIssue[] = [];
  const warnings: ChapterValidationIssue[] = [];
  const cleanInputs: ChapterMarkerInput[] = [];

  markers.forEach((m, idx) => {
    if (!Number.isFinite(m.timeSec) || m.timeSec < 0) {
      errors.push({
        code: 'INVALID_TIME',
        severity: 'error',
        message: `Marker #${idx + 1} has invalid negative or non-finite time (${m.timeSec}).`,
        markerIndex: idx,
        timeSec: m.timeSec,
      });
      return;
    }

    const trimmedLabel = (m.label ?? '').trim();
    if (!trimmedLabel) {
      errors.push({
        code: 'EMPTY_LABEL',
        severity: 'error',
        message: `Marker at ${formatYouTubeTimestamp(m.timeSec)} has an empty chapter title.`,
        markerIndex: idx,
        timeSec: m.timeSec,
      });
    } else if (trimmedLabel.length > maxTitleLength) {
      warnings.push({
        code: 'TITLE_TOO_LONG',
        severity: 'warning',
        message: `Chapter "${trimmedLabel.slice(0, 24)}..." exceeds ${maxTitleLength} chars.`,
        markerIndex: idx,
        timeSec: m.timeSec,
      });
    }

    if (
      typeof totalDurationSec === 'number' &&
      Number.isFinite(totalDurationSec) &&
      m.timeSec > totalDurationSec + 0.001
    ) {
      errors.push({
        code: 'OUT_OF_DURATION',
        severity: 'error',
        message: `Marker "${trimmedLabel || idx + 1}" at ${m.timeSec}s exceeds total duration (${totalDurationSec}s).`,
        markerIndex: idx,
        timeSec: m.timeSec,
      });
    }

    cleanInputs.push({
      ...m,
      timeSec: Number(m.timeSec.toFixed(3)),
      label: trimmedLabel || `Chapter ${idx + 1}`,
    });
  });

  const sorted = [...cleanInputs].sort((a, b) => a.timeSec - b.timeSec);

  // Check duplicate timestamps (at whole-second or millisecond precision)
  for (let i = 1; i < sorted.length; i++) {
    if (Math.abs(sorted[i].timeSec - sorted[i - 1].timeSec) < 0.001) {
      errors.push({
        code: 'DUPLICATE_TIMESTAMP',
        severity: 'error',
        message: `Duplicate chapter timestamp at ${formatYouTubeTimestamp(sorted[i].timeSec)}.`,
        markerIndex: i,
        timeSec: sorted[i].timeSec,
      });
    }
  }

  const hasZeroAnchor = sorted.length > 0 && sorted[0].timeSec <= snapZeroToleranceSec;
  if (requireZeroAnchor && !hasZeroAnchor) {
    const issue: ChapterValidationIssue = {
      code: 'MISSING_ZERO_ANCHOR',
      severity: autoFixZeroAnchor ? 'warning' : 'error',
      message: 'First chapter should start at 00:00 for YouTube chapters.',
      timeSec: 0,
    };
    if (autoFixZeroAnchor) warnings.push(issue);
    else errors.push(issue);
  }

  const finalInputs =
    requireZeroAnchor && autoFixZeroAnchor
      ? ensureZeroAnchorChapter(sorted, defaultAnchorLabel, snapZeroToleranceSec)
      : sorted;

  if (finalInputs.length < minChapters) {
    warnings.push({
      code: 'TOO_FEW_CHAPTERS',
      severity: 'warning',
      message: `YouTube recommends at least ${minChapters} chapters (found ${finalInputs.length}).`,
    });
  }

  const normalized = buildNormalizedChapters(finalInputs, totalDurationSec);
  for (const ch of normalized) {
    if (ch.durationSec !== undefined && ch.durationSec < minChapterDurationSec) {
      warnings.push({
        code: 'CHAPTER_TOO_SHORT',
        severity: 'warning',
        message: `Chapter "${ch.label}" (${ch.timestamp}) is ${ch.durationSec}s (< ${minChapterDurationSec}s YouTube minimum).`,
        markerIndex: ch.index,
        timeSec: ch.timeSec,
      });
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    normalized,
  };
}

/**
 * Formats markers into YouTube description chapter lines, guaranteeing a `00:00` anchor.
 */
export function formatMarkersToYouTubeChapters(
  markers: ChapterMarkerInput[],
  options: YouTubeFormatOptions = {}
): string {
  const {
    separator = ' ',
    defaultAnchorLabel = 'Intro',
    snapZeroToleranceSec = 0.5,
    padHours = false,
    forceHours = false,
    totalDurationSec,
  } = options;

  const anchored = ensureZeroAnchorChapter(markers, defaultAnchorLabel, snapZeroToleranceSec);
  const normalized = buildNormalizedChapters(anchored, totalDurationSec, forceHours, padHours);
  return normalized.map((ch) => `${ch.timestamp}${separator}${ch.label}`).join('\n');
}

/**
 * Parses YouTube chapter text lines such as:
 * - `00:00 Intro`
 * - `01:23 - Topic Name`
 * - `[01:02:03] Deep Dive`
 */
export function parseYouTubeChaptersText(text: string): ChapterMarkerInput[] {
  const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const parsed: ChapterMarkerInput[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // Match optional list bullet / bracketed timestamp at start of line
    const match =
      /^(?:[-*•]\s*)?[\[(]?(\d{1,3}:[0-5]\d(?::[0-5]\d)?(?:[.,]\d{1,3})?)[\])]?\s*(?:[-–—|:]\s*)?(.*)$/.exec(
        line
      );
    if (!match) continue;

    const sec = parseTimestampToSeconds(match[1]);
    if (sec === null) continue;

    const label = match[2].trim();
    if (!label) continue;

    parsed.push({
      id: `yt-${parsed.length + 1}`,
      timeSec: Number(sec.toFixed(3)),
      label,
    });
  }

  return parsed.sort((a, b) => a.timeSec - b.timeSec);
}

function escapeMdCell(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

export function exportMarkersToMarkdown(
  markers: ChapterMarkerInput[],
  options: MarkdownExportOptions = {}
): string {
  const {
    title = 'Chapters',
    format = 'table',
    totalDurationSec,
    ensureZeroAnchor = true,
    includeNotes = true,
  } = options;

  const base = ensureZeroAnchor ? ensureZeroAnchorChapter(markers) : [...markers].sort((a, b) => a.timeSec - b.timeSec);
  const normalized = buildNormalizedChapters(base, totalDurationSec);

  if (format === 'list') {
    const lines = [`# ${title}`, ''];
    for (const ch of normalized) {
      const dur = ch.durationSec !== undefined ? ` (${ch.durationSec.toFixed(1)}s)` : '';
      const note = includeNotes && ch.note ? ` — ${ch.note}` : '';
      lines.push(`- **${ch.timestamp}** ${ch.label}${dur}${note}`);
    }
    return lines.join('\n');
  }

  const lines = [
    `# ${title}`,
    '',
    includeNotes
      ? '| # | Timestamp | Duration | Chapter | Note |'
      : '| # | Timestamp | Duration | Chapter |',
    includeNotes
      ? '| --- | --- | --- | --- | --- |'
      : '| --- | --- | --- | --- |',
  ];

  for (const ch of normalized) {
    const dur = ch.durationSec !== undefined ? `${ch.durationSec.toFixed(1)}s` : '-';
    if (includeNotes) {
      lines.push(
        `| ${ch.index + 1} | \`${ch.timestamp}\` | ${dur} | ${escapeMdCell(ch.label)} | ${escapeMdCell(ch.note ?? '')} |`
      );
    } else {
      lines.push(`| ${ch.index + 1} | \`${ch.timestamp}\` | ${dur} | ${escapeMdCell(ch.label)} |`);
    }
  }

  return lines.join('\n');
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function exportMarkersToCsv(
  markers: ChapterMarkerInput[],
  options: CsvExportOptions = {}
): string {
  const { totalDurationSec, ensureZeroAnchor = true, includeHeader = true } = options;
  const base = ensureZeroAnchor ? ensureZeroAnchorChapter(markers) : [...markers].sort((a, b) => a.timeSec - b.timeSec);
  const normalized = buildNormalizedChapters(base, totalDurationSec);

  const rows: string[] = [];
  if (includeHeader) {
    rows.push('index,timestamp,timeSec,durationSec,label,color,note');
  }
  for (const ch of normalized) {
    rows.push(
      [
        String(ch.index + 1),
        escapeCsvCell(ch.timestamp),
        String(ch.timeSec),
        ch.durationSec !== undefined ? String(ch.durationSec) : '',
        escapeCsvCell(ch.label),
        escapeCsvCell(ch.color ?? ''),
        escapeCsvCell(ch.note ?? ''),
      ].join(',')
    );
  }
  return rows.join('\n');
}

function parseCsvRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  const input = csvText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

export function parseMarkersFromCsv(csvText: string): ChapterMarkerInput[] {
  const rows = parseCsvRows(csvText).filter((r) => r.some((cell) => cell.trim() !== ''));
  if (rows.length === 0) return [];

  let startIdx = 0;
  let timeCol = 2;
  let tsCol = 1;
  let labelCol = 4;
  let colorCol = 5;
  let noteCol = 6;

  const headerLower = rows[0].map((c) => c.trim().toLowerCase());
  if (headerLower.includes('label') || headerLower.includes('timesec') || headerLower.includes('timestamp')) {
    startIdx = 1;
    const foundTime = headerLower.indexOf('timesec');
    const foundTs = headerLower.indexOf('timestamp');
    const foundLabel = headerLower.indexOf('label');
    const foundColor = headerLower.indexOf('color');
    const foundNote = headerLower.indexOf('note');
    timeCol = foundTime;
    tsCol = foundTs;
    labelCol = foundLabel >= 0 ? foundLabel : 0;
    colorCol = foundColor;
    noteCol = foundNote;
  }

  const out: ChapterMarkerInput[] = [];
  for (let i = startIdx; i < rows.length; i++) {
    const r = rows[i];
    let timeSec: number | null = null;
    if (timeCol >= 0 && r[timeCol] !== undefined && r[timeCol].trim() !== '') {
      const n = Number(r[timeCol]);
      if (Number.isFinite(n) && n >= 0) timeSec = n;
    }
    if (timeSec === null && tsCol >= 0 && r[tsCol] !== undefined) {
      timeSec = parseTimestampToSeconds(r[tsCol]);
    }
    if (timeSec === null) continue;

    const label = (r[labelCol] ?? '').trim();
    if (!label) continue;

    out.push({
      id: `csv-${out.length + 1}`,
      timeSec: Number(timeSec.toFixed(3)),
      label,
      ...(colorCol >= 0 && r[colorCol]?.trim() ? { color: r[colorCol].trim() } : {}),
      ...(noteCol >= 0 && r[noteCol]?.trim() ? { note: r[noteCol].trim() } : {}),
    });
  }
  return out.sort((a, b) => a.timeSec - b.timeSec);
}

function escapeFfmpegMetaValue(val: string): string {
  return val
    .replace(/\\/g, '\\\\')
    .replace(/=/g, '\\=')
    .replace(/;/g, '\\;')
    .replace(/#/g, '\\#')
    .replace(/\r?\n/g, '\\\n');
}

function unescapeFfmpegMetaValue(val: string): string {
  let out = '';
  for (let i = 0; i < val.length; i++) {
    if (val[i] === '\\' && i + 1 < val.length) {
      out += val[i + 1];
      i++;
    } else {
      out += val[i];
    }
  }
  return out;
}

/**
 * Serializes chapter markers into FFmpeg `;FFMETADATA1` format (`TIMEBASE=1/1000`).
 */
export function exportMarkersToFfmpegMetadata(
  markers: ChapterMarkerInput[],
  options: FfmpegMetadataOptions = {}
): string {
  const {
    title,
    artist,
    comment,
    totalDurationSec,
    ensureZeroAnchor = true,
    defaultAnchorLabel = 'Intro',
    fallbackLastChapterDurationSec = 10,
  } = options;

  const base = ensureZeroAnchor
    ? ensureZeroAnchorChapter(markers, defaultAnchorLabel)
    : [...markers].filter((m) => Number.isFinite(m.timeSec) && m.timeSec >= 0).sort((a, b) => a.timeSec - b.timeSec);

  const lines: string[] = [';FFMETADATA1'];
  if (title) lines.push(`title=${escapeFfmpegMetaValue(title)}`);
  if (artist) lines.push(`artist=${escapeFfmpegMetaValue(artist)}`);
  if (comment) lines.push(`comment=${escapeFfmpegMetaValue(comment)}`);

  for (let i = 0; i < base.length; i++) {
    const startMs = roundMs(base[i].timeSec);
    let endSec: number;
    if (i + 1 < base.length) {
      endSec = Math.max(base[i].timeSec, base[i + 1].timeSec);
    } else if (typeof totalDurationSec === 'number' && Number.isFinite(totalDurationSec) && totalDurationSec > base[i].timeSec) {
      endSec = totalDurationSec;
    } else {
      endSec = base[i].timeSec + Math.max(0.1, fallbackLastChapterDurationSec);
    }
    const endMs = Math.max(startMs + 1, roundMs(endSec));

    lines.push('');
    lines.push('[CHAPTER]');
    lines.push('TIMEBASE=1/1000');
    lines.push(`START=${startMs}`);
    lines.push(`END=${endMs}`);
    lines.push(`title=${escapeFfmpegMetaValue(base[i].label.trim() || `Chapter ${i + 1}`)}`);
  }

  return lines.join('\n') + '\n';
}

/**
 * Parses an FFmpeg `;FFMETADATA1` string back into chapter markers.
 */
export function parseFfmpegMetadataChapters(metadataText: string): {
  globalTags: Record<string, string>;
  chapters: Array<ChapterMarkerInput & { endTimeSec: number }>;
} {
  const normalized = metadataText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rawLines = normalized.split('\n');

  // Rejoin FFmpeg backslash-escaped line continuations
  const lines: string[] = [];
  for (let i = 0; i < rawLines.length; i++) {
    let line = rawLines[i];
    const hasOddTrailingBackslashes = (s: string) => {
      let count = 0;
      for (let k = s.length - 1; k >= 0 && s[k] === '\\'; k--) count += 1;
      return count % 2 === 1;
    };
    while (hasOddTrailingBackslashes(line) && i + 1 < rawLines.length) {
      line = line + '\n' + rawLines[++i];
    }
    lines.push(line);
  }

  const globalTags: Record<string, string> = {};
  const chapters: Array<ChapterMarkerInput & { endTimeSec: number }> = [];

  let section: 'global' | 'chapter' | 'other' = 'global';
  let current: { timebaseNum: number; timebaseDen: number; start?: number; end?: number; title?: string } = {
    timebaseNum: 1,
    timebaseDen: 1000,
  };

  const flushChapter = () => {
    if (section !== 'chapter') return;
    if (current.start === undefined) return;
    const scale = current.timebaseNum / current.timebaseDen;
    const startSec = Number((current.start * scale).toFixed(3));
    const endSec =
      current.end !== undefined ? Number((current.end * scale).toFixed(3)) : startSec;
    chapters.push({
      id: `ff-${chapters.length + 1}`,
      timeSec: startSec,
      endTimeSec: endSec,
      label: current.title ?? `Chapter ${chapters.length + 1}`,
    });
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith(';') || trimmed.startsWith('#')) {
      continue;
    }
    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
      flushChapter();
      const name = trimmed.slice(1, -1).toUpperCase();
      if (name === 'CHAPTER') {
        section = 'chapter';
        current = { timebaseNum: 1, timebaseDen: 1000 };
      } else {
        section = 'other';
      }
      continue;
    }

    // Split on first unescaped '='
    let eqIdx = -1;
    for (let i = 0; i < line.length; i++) {
      if (line[i] === '\\') {
        i++;
        continue;
      }
      if (line[i] === '=') {
        eqIdx = i;
        break;
      }
    }
    if (eqIdx === -1) continue;

    const key = line.slice(0, eqIdx).trim();
    const val = unescapeFfmpegMetaValue(line.slice(eqIdx + 1));

    if (section === 'global') {
      globalTags[key] = val;
    } else if (section === 'chapter') {
      const upperKey = key.toUpperCase();
      if (upperKey === 'TIMEBASE') {
        const parts = val.split('/');
        const num = Number(parts[0]);
        const den = parts[1] !== undefined ? Number(parts[1]) : 1;
        if (Number.isFinite(num) && Number.isFinite(den) && den > 0) {
          current.timebaseNum = num;
          current.timebaseDen = den;
        }
      } else if (upperKey === 'START') {
        const n = Number(val);
        if (Number.isFinite(n)) current.start = n;
      } else if (upperKey === 'END') {
        const n = Number(val);
        if (Number.isFinite(n)) current.end = n;
      } else if (key.toLowerCase() === 'title') {
        current.title = val;
      }
    }
  }

  flushChapter();
  return {
    globalTags,
    chapters: chapters.sort((a, b) => a.timeSec - b.timeSec),
  };
}
