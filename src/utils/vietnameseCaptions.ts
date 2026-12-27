/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Vietnamese Semantic Phrase Line-Breaker & Inline `*keyword*` Highlighter for TDO-CUT.
 * Zero DOM/Node-FS dependencies so it runs identically in Web Workers, Node tests, Preview, and Export.
 */

import { measureVisualWidth } from './captionStyleEngine';

const INLINE_KEYWORD_REGEX = /\*([^\s*][^*]*?)\*/g;

/** Common 2-syllable Vietnamese compound words kept together on the same subtitle line. */
const VIETNAMESE_COMPOUND_PAIRS = new Set<string>([
  'âm thanh',
  'ánh sáng',
  'ấn tượng',
  'bản quyền',
  'bật mí',
  'bí quyết',
  'biên tập',
  'bối cảnh',
  'chất lượng',
  'chi tiết',
  'chính xác',
  'chỉnh sửa',
  'chốt đơn',
  'chủ đề',
  'chuyển cảnh',
  'chuyển tiếp',
  'chuyên nghiệp',
  'công cụ',
  'công nghệ',
  'cực đỉnh',
  'đặc biệt',
  'đăng ký',
  'điện ảnh',
  'điện thoại',
  'độc quyền',
  'đối tượng',
  'đường cong',
  'giảm giá',
  'giọng đọc',
  'giọng nói',
  'hệ thống',
  'hiện đại',
  'hiệu ứng',
  'hình ảnh',
  'hoàn chỉnh',
  'hoàn toàn',
  'hướng dẫn',
  'khách hàng',
  'khung hình',
  'khuyến mãi',
  'kiến trúc',
  'kỹ thuật',
  'lưu ý',
  'màn hình',
  'màu sắc',
  'mặt nạ',
  'máy tính',
  'miễn phí',
  'ngay lập',
  'nghệ thuật',
  'ngôn ngữ',
  'người dùng',
  'nhân tạo',
  'nhân vật',
  'nhanh chóng',
  'nhịp điệu',
  'nổi bật',
  'nội dung',
  'phần mềm',
  'phông nền',
  'phông xanh',
  'phụ đề',
  'quan trọng',
  'quy trình',
  'sai lầm',
  'sản phẩm',
  'sáng tạo',
  'siêu mượt',
  'tài khoản',
  'thành công',
  'thành phần',
  'thành phố',
  'thế giới',
  'theo dõi',
  'thiết bị',
  'thiết kế',
  'thời gian',
  'thời lượng',
  'thông minh',
  'thông tin',
  'thương hiệu',
  'tiêu đề',
  'tính năng',
  'tốc độ',
  'tối ưu',
  'trải nghiệm',
  'trí tuệ',
  'trực tiếp',
  'tự động',
  'tương tự',
  'ứng dụng',
  'ưu đãi',
  'văn bản',
  'xu hướng',
  'xuất bản',
]);

/** Natural Vietnamese clause/phrase break conjunctions & prepositions (prefer breaking BEFORE these). */
const VIETNAMESE_CLAUSE_STARTERS = new Set<string>([
  'nhưng',
  'hoặc',
  'hay',
  'vì',
  'nên',
  'để',
  'khi',
  'nếu',
  'mà',
  'và',
  'cùng',
  'với',
  'tại',
  'trên',
  'trong',
  'cho',
  'từ',
  'qua',
  'theo',
  'nhờ',
  'bằng',
]);

/** High-impact Vietnamese editorial & commerce keyword phrases (longest first). */
const VIETNAMESE_POWER_PHRASES: readonly string[] = [
  'ngay hôm nay',
  'hoàn toàn miễn phí',
  'cực kỳ quan trọng',
  'không thể bỏ qua',
  'miễn phí',
  'giảm giá',
  'khuyến mãi',
  'ưu đãi',
  'quan trọng',
  'bí quyết',
  'bật mí',
  'lưu ý',
  'sai lầm',
  'độc quyền',
  'cực đỉnh',
  'siêu mượt',
  'chốt đơn',
  'mua ngay',
  'đăng ký',
  'theo dõi',
  'thành công',
  'đặc biệt',
  'tốt nhất',
  'nhanh nhất',
  'chính xác',
  'chuyên nghiệp',
  'hoàn toàn',
  'tự động',
];

/**
 * Returns true if `text` contains at least one valid `*keyword*` inline emphasis span.
 */
export function hasInlineKeywordMarkup(text?: string | null): boolean {
  if (!text) return false;
  INLINE_KEYWORD_REGEX.lastIndex = 0;
  return INLINE_KEYWORD_REGEX.test(text);
}

/**
 * Removes `*...*` inline keyword delimiters while keeping all inner words intact.
 */
export function stripInlineKeywordMarkers(text?: string | null): string {
  if (!text) return '';
  return text.replace(/\*([^\s*][^*]*?)\*/g, '$1');
}

export interface ParsedInlineKeywordLine {
  cleanLine: string;
  /** Half-open `[start, end)` character offsets in `cleanLine` belonging to `*...*` spans. */
  keywordRanges: Array<[number, number]>;
}

/**
 * Parses a single subtitle line containing optional `*emphasized words*` into a clean display line
 * (without asterisks) and exact UTF-16 character ranges for keyword highlighting.
 */
export function parseInlineKeywordSegments(rawLine: string): ParsedInlineKeywordLine {
  const normalized = (rawLine || '').normalize('NFC');
  if (!hasInlineKeywordMarkup(normalized)) {
    return { cleanLine: normalized, keywordRanges: [] };
  }

  let cleanLine = '';
  const keywordRanges: Array<[number, number]> = [];
  let lastIndex = 0;
  const rx = /\*([^\s*][^*]*?)\*/g;
  let match: RegExpExecArray | null;

  while ((match = rx.exec(normalized)) !== null) {
    if (match.index > lastIndex) {
      cleanLine += normalized.slice(lastIndex, match.index);
    }
    const inner = match[1];
    const start = cleanLine.length;
    cleanLine += inner;
    keywordRanges.push([start, cleanLine.length]);
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < normalized.length) {
    cleanLine += normalized.slice(lastIndex);
  }

  return { cleanLine, keywordRanges };
}

/**
 * Checks whether a word spanning `[wordStart, wordEnd)` in `cleanLine` overlaps an emphasized `*...*` range.
 */
export function isWordInKeywordRanges(
  wordStart: number,
  wordEnd: number,
  ranges: ReadonlyArray<readonly [number, number]>
): boolean {
  for (const [rStart, rEnd] of ranges) {
    if (wordStart < rEnd && wordEnd > rStart) {
      return true;
    }
  }
  return false;
}

function cleanWordForLookup(token: string): string {
  return stripInlineKeywordMarkers(token)
    .toLowerCase()
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
}

/**
 * Tokenizes Vietnamese text into atomic phrase units so `*highlighted spans*` and 2-syllable compound
 * words stay glued together when wrapping lines, unless an atomic unit itself exceeds `maxUnits`.
 */
function tokenizeVietnameseSemanticUnits(text: string, maxUnits: number): string[] {
  const flat = text.replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim();
  if (!flat) return [];

  // Step 1: Extract raw whitespace tokens while keeping `*multi word*` spans intact as one token
  const rawTokens: string[] = [];
  let i = 0;
  while (i < flat.length) {
    while (i < flat.length && flat[i] === ' ') i++;
    if (i >= flat.length) break;

    if (flat[i] === '*') {
      const closeIdx = flat.indexOf('*', i + 1);
      if (closeIdx > i + 1 && flat[i + 1] !== ' ') {
        let end = closeIdx + 1;
        while (end < flat.length && flat[end] !== ' ') end++;
        rawTokens.push(flat.slice(i, end));
        i = end;
        continue;
      }
    }

    let end = i;
    while (end < flat.length && flat[end] !== ' ') end++;
    rawTokens.push(flat.slice(i, end));
    i = end;
  }

  // Step 2: Merge adjacent 2-syllable Vietnamese compound pairs when neither carries trailing punctuation
  const units: string[] = [];
  let idx = 0;
  while (idx < rawTokens.length) {
    const cur = rawTokens[idx];
    const next = idx + 1 < rawTokens.length ? rawTokens[idx + 1] : null;

    const hasTrailingBreakPunct = /[,.;:!?…/—\-)]$/.test(stripInlineKeywordMarkers(cur));
    if (next && !hasTrailingBreakPunct && !cur.includes('*') && !next.includes('*')) {
      const pairKey = `${cleanWordForLookup(cur)} ${cleanWordForLookup(next)}`;
      const combined = `${cur} ${next}`;
      if (
        VIETNAMESE_COMPOUND_PAIRS.has(pairKey) &&
        measureVisualWidth(stripInlineKeywordMarkers(combined)) <= maxUnits * 0.72
      ) {
        units.push(combined);
        idx += 2;
        continue;
      }
    }

    units.push(cur);
    idx += 1;
  }

  return units;
}

export interface VietnamesePhraseWrapOptions {
  /** Maximum visual character units per line (default 26 for portrait 9:16, 36 for 16:9). */
  maxVisualUnitsPerLine?: number;
  /** Target maximum lines per caption block (default 2). */
  maxLines?: number;
}

/**
 * Wraps Vietnamese subtitle text along semantic phrase boundaries, compound words, and clause starters.
 */
export function segmentVietnamesePhraseLines(
  rawText: string,
  options: VietnamesePhraseWrapOptions = {}
): string {
  const maxUnits = Math.max(12, options.maxVisualUnitsPerLine ?? 30);
  const maxLines = Math.max(1, options.maxLines ?? 2);
  const cleaned = (rawText || '').replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';

  const totalCleanWidth = measureVisualWidth(stripInlineKeywordMarkers(cleaned));
  if (totalCleanWidth <= maxUnits || maxLines === 1) {
    return cleaned;
  }

  const units = tokenizeVietnameseSemanticUnits(cleaned, maxUnits);
  if (units.length <= 1) return cleaned;

  // Balanced 2-line semantic split when caption comfortably fits in 2 lines
  if (maxLines >= 2 && totalCleanWidth <= maxUnits * 2.05) {
    const targetHalf = totalCleanWidth * 0.5;
    let bestIdx = -1;
    let bestPenalty = Infinity;

    for (let splitAfter = 0; splitAfter < units.length - 1; splitAfter++) {
      const leftStr = units.slice(0, splitAfter + 1).join(' ');
      const rightStr = units.slice(splitAfter + 1).join(' ');
      const wLeft = measureVisualWidth(stripInlineKeywordMarkers(leftStr));
      const wRight = measureVisualWidth(stripInlineKeywordMarkers(rightStr));
      if (wLeft > maxUnits * 1.06 || wRight > maxUnits * 1.06) continue;

      let penalty = Math.abs(wLeft - targetHalf) + Math.abs(wLeft - wRight) * 0.45;
      const leftTail = stripInlineKeywordMarkers(units[splitAfter]);
      const rightHeadFirstWord = cleanWordForLookup(units[splitAfter + 1].split(' ')[0] || '');

      // Reward breaking right after punctuation or right before a Vietnamese clause starter
      if (/[,.;:!?…/—\-]$/.test(leftTail)) {
        penalty -= 5.5;
      } else if (VIETNAMESE_CLAUSE_STARTERS.has(rightHeadFirstWord)) {
        penalty -= 3.2;
      }
      if (wLeft > maxUnits || wRight > maxUnits) {
        penalty += 12;
      }

      if (penalty < bestPenalty) {
        bestPenalty = penalty;
        bestIdx = splitAfter;
      }
    }

    if (bestIdx >= 0) {
      return `${units.slice(0, bestIdx + 1).join(' ')}\n${units.slice(bestIdx + 1).join(' ')}`;
    }
  }

  // Greedy multi-line fallback respecting semantic units
  const lines: string[] = [];
  let currentLine = '';

  for (const unit of units) {
    const candidate = currentLine ? `${currentLine} ${unit}` : unit;
    const candWidth = measureVisualWidth(stripInlineKeywordMarkers(candidate));
    if (currentLine && candWidth > maxUnits && lines.length < maxLines - 1) {
      lines.push(currentLine);
      currentLine = unit;
    } else {
      currentLine = candidate;
    }
  }
  if (currentLine) {
    lines.push(currentLine);
  }

  return lines.join('\n');
}

export interface AutoHighlightKeywordsOptions {
  /** Maximum highlighted keyword spans per subtitle cue so captions look editorial, not noisy (default 2). */
  maxHighlightsPerCue?: number;
  /** Optional explicit user keywords to prioritize. */
  customKeywords?: readonly string[];
}

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Automatically identifies and wraps focal Vietnamese keywords, numbers, prices, discounts,
 * and power phrases in `*...*` inline emphasis markers.
 */
export function autoHighlightVietnameseKeywords(
  rawText: string,
  options: AutoHighlightKeywordsOptions = {}
): string {
  const maxHighlights = Math.max(1, options.maxHighlightsPerCue ?? 2);
  const plain = stripInlineKeywordMarkers(rawText);
  if (!plain.trim()) return plain;

  interface CandidateSpan {
    start: number;
    end: number;
    score: number;
  }

  const candidates: CandidateSpan[] = [];
  const addRegexMatches = (rx: RegExp, baseScore: number) => {
    let m: RegExpExecArray | null;
    while ((m = rx.exec(plain)) !== null) {
      const full = m[0];
      const start = m.index;
      const end = start + full.length;
      if (full.trim().length === 0) continue;
      candidates.push({ start, end, score: baseScore + Math.min(2, full.length * 0.05) });
    }
  };

  // 1. Explicit user custom keywords (highest priority)
  if (options.customKeywords && options.customKeywords.length > 0) {
    for (const rawKw of options.customKeywords) {
      const kw = rawKw.trim();
      if (kw.length < 2) continue;
      const rx = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(kw)}(?![\\p{L}\\p{N}])`, 'giu');
      addRegexMatches(rx, 100);
    }
  }

  // 2. Prices, percentages, metrics, resolutions & discounts (e.g. -35%, 299K, 199.000đ, 4K, 60FPS, 100%)
  addRegexMatches(
    /(?<![\p{L}\p{N}])(?:[+-]?\d+(?:[.,]\d+)*\s*(?:%|k|K|đ|Đ|vnđ|VNĐ|tr|triệu|tỷ|fps|FPS|Hz|GB|MB|s|giây|phút|giờ|ngày)|4K|8K|2K|1080p|60FPS|24\/7|#[1-9]\d*|[xX]\d+)(?![\p{L}\p{N}])/gu,
    85
  );

  // 3. Standalone numbers (>= 2 digits or meaningful single digits)
  addRegexMatches(/(?<![\p{L}\p{N}.])\d{2,}(?:[.,]\d+)*(?![\p{L}\p{N}])/gu, 65);

  // 4. Vietnamese editorial/CTA power phrases
  for (const phrase of VIETNAMESE_POWER_PHRASES) {
    const rx = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(phrase)}(?![\\p{L}\\p{N}])`, 'giu');
    addRegexMatches(rx, 74);
  }

  // 5. Multi-letter ALL-CAPS emphasis words (e.g. AI, VIP, PRO, HOT, SALE)
  addRegexMatches(/(?<![\p{L}\p{N}])[A-ZĐ]{2,12}(?![\p{L}\p{N}])/gu, 60);

  if (candidates.length === 0) {
    return plain;
  }

  // Sort by highest score, then earliest occurrence, and select non-overlapping spans
  candidates.sort((a, b) => (b.score !== a.score ? b.score - a.score : a.start - b.start));
  const chosen: CandidateSpan[] = [];
  for (const cand of candidates) {
    if (chosen.length >= maxHighlights) break;
    // Never span across a newline
    if (plain.slice(cand.start, cand.end).includes('\n')) continue;
    const overlaps = chosen.some((c) => cand.start < c.end + 1 && cand.end > c.start - 1);
    if (!overlaps) {
      chosen.push(cand);
    }
  }

  if (chosen.length === 0) return plain;
  chosen.sort((a, b) => a.start - b.start);

  let out = '';
  let cursor = 0;
  for (const span of chosen) {
    out += plain.slice(cursor, span.start);
    out += `*${plain.slice(span.start, span.end)}*`;
    cursor = span.end;
  }
  out += plain.slice(cursor);
  return out;
}
