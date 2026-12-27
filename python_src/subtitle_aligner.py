# -*- coding: utf-8 -*-
"""
TDO CUT - Bilingual Subtitle Aligner, Drift Corrector & Smart Clause Wrapper
============================================================================
Companion Python utilities for subtitle ingestion, alignment, wrapping, and export:
- Bilingual SRT and WebVTT parser (handles BOM, CRLF, hourless VTT, inline tags)
- Linear timecode drift correction and two-anchor drift calibration
- CJK / Latin smart clause wrapper (punctuation-aware, balanced line splits)
- SubStation Alpha v4+ (.ass) bilingual exporter + SRT/VTT exporters
"""

from __future__ import annotations

import math
import re
import unicodedata
from dataclasses import dataclass, replace
from typing import Iterable, List, Optional, Sequence, Tuple


class SubtitleAlignmentError(ValueError):
    """Raised when subtitle parsing, timing, or alignment inputs are invalid."""


@dataclass(frozen=True)
class SubtitleCue:
    index: int
    start: float
    end: float
    primary: str
    secondary: str = ""
    speaker: str = ""
    style: str = "Primary"


@dataclass(frozen=True)
class AssStyleConfig:
    name: str
    fontname: str = "Arial"
    fontsize: int = 54
    primary_colour: str = "&H00FFFFFF"
    secondary_colour: str = "&H0000CAE0"
    outline_colour: str = "&H0010141C"
    back_colour: str = "&H80000000"
    bold: int = -1
    italic: int = 0
    border_style: int = 1
    outline: float = 2.4
    shadow: float = 1.0
    alignment: int = 2
    margin_l: int = 44
    margin_r: int = 44
    margin_v: int = 48


_TIMESTAMP_RE = re.compile(
    r"^(?:(\d{1,3}):)?(\d{2}):(\d{2})(?:[.,](\d{1,3}))?$"
)
_TAG_RE = re.compile(r"</?[^>]+>")
_WHITESPACE_RE = re.compile(r"[ \t]+")
_SPEAKER_VTT_RE = re.compile(r"^<v\s+([^>]+)>(.*)$", re.DOTALL)

_CJK_NO_LINE_START = set("。！？，、；：」』）】》”’.,!?;:)]}")
_CJK_NO_LINE_END = set("「『（【《“‘([{")
_CJK_CLAUSE_BREAKS = set("。！？，、；：")
_LATIN_CLAUSE_BREAKS = {",", ";", ":", ".", "!", "?", "—", "–"}


def is_cjk_char(ch: str) -> bool:
    """Return True if ch is a CJK Unified Ideograph, Kana, Hangul, or CJK punctuation."""
    cp = ord(ch)
    return (
        0x3000 <= cp <= 0x303F  # CJK symbols and punctuation
        or 0x3040 <= cp <= 0x30FF  # Hiragana + Katakana
        or 0x3400 <= cp <= 0x4DBF  # CJK Ext A
        or 0x4E00 <= cp <= 0x9FFF  # CJK Unified Ideographs
        or 0xAC00 <= cp <= 0xD7AF  # Hangul Syllables
        or 0xF900 <= cp <= 0xFAFF  # CJK Compatibility Ideographs
        or 0xFF00 <= cp <= 0xFFEF  # Fullwidth forms
    )


def contains_cjk(text: str) -> bool:
    return any(is_cjk_char(ch) for ch in text)


def parse_timestamp(raw: str) -> float:
    """Parse SRT/VTT timestamp (HH:MM:SS,mmm / HH:MM:SS.mmm / MM:SS.mmm) into seconds."""
    cleaned = raw.strip()
    match = _TIMESTAMP_RE.match(cleaned)
    if not match:
        raise SubtitleAlignmentError(f"Invalid subtitle timestamp: {raw!r}")
    hrs_s, mins_s, secs_s, ms_s = match.groups()
    hrs = int(hrs_s) if hrs_s is not None else 0
    mins = int(mins_s)
    secs = int(secs_s)
    if mins >= 60 or secs >= 60:
        raise SubtitleAlignmentError(f"Timestamp minutes/seconds out of range: {raw!r}")
    ms = int((ms_s or "0").ljust(3, "0")[:3])
    return hrs * 3600.0 + mins * 60.0 + secs + ms / 1000.0


def format_srt_timestamp(seconds: float) -> str:
    ms_total = max(0, int(round(seconds * 1000.0)))
    hrs, rem = divmod(ms_total, 3600000)
    mins, rem = divmod(rem, 60000)
    secs, ms = divmod(rem, 1000)
    return f"{hrs:02d}:{mins:02d}:{secs:02d},{ms:03d}"


def format_vtt_timestamp(seconds: float) -> str:
    ms_total = max(0, int(round(seconds * 1000.0)))
    hrs, rem = divmod(ms_total, 3600000)
    mins, rem = divmod(rem, 60000)
    secs, ms = divmod(rem, 1000)
    return f"{hrs:02d}:{mins:02d}:{secs:02d}.{ms:03d}"


def format_ass_timestamp(seconds: float) -> str:
    cs_total = max(0, int(round(seconds * 100.0)))
    hrs, rem = divmod(cs_total, 360000)
    mins, rem = divmod(rem, 6000)
    secs, cs = divmod(rem, 100)
    return f"{hrs:d}:{mins:02d}:{secs:02d}.{cs:02d}"


def _clean_line(line: str, strip_tags: bool) -> str:
    cleaned = line.strip()
    if strip_tags:
        cleaned = _TAG_RE.sub("", cleaned)
    return _WHITESPACE_RE.sub(" ", cleaned).strip()


def _script_signature(text: str) -> str:
    has_cjk = contains_cjk(text)
    has_latin = any("A" <= ch <= "Z" or "a" <= ch <= "z" or unicodedata.category(ch).startswith("L") and not is_cjk_char(ch) for ch in text)
    if has_cjk and not has_latin:
        return "cjk"
    if has_latin and not has_cjk:
        return "latin"
    if has_cjk and has_latin:
        return "mixed"
    return "other"


def split_bilingual_lines(
    raw_lines: Sequence[str],
    bilingual_mode: str = "auto",
    strip_tags: bool = True,
) -> Tuple[str, str, str]:
    """Extract (primary, secondary, speaker) from cue body lines."""
    if bilingual_mode not in ("auto", "always", "off"):
        raise SubtitleAlignmentError(f"Unsupported bilingual_mode: {bilingual_mode!r}")

    speaker = ""
    cleaned_lines: List[str] = []
    for idx, line in enumerate(raw_lines):
        candidate = line.strip()
        if idx == 0:
            v_match = _SPEAKER_VTT_RE.match(candidate)
            if v_match:
                speaker = v_match.group(1).strip()
                candidate = v_match.group(2).strip()
        clean = _clean_line(candidate, strip_tags=strip_tags)
        if clean:
            cleaned_lines.append(clean)

    if not cleaned_lines:
        return ("", "", speaker)

    if bilingual_mode != "off" and len(cleaned_lines) == 1 and " || " in cleaned_lines[0]:
        left, right = cleaned_lines[0].split(" || ", 1)
        return (left.strip(), right.strip(), speaker)

    if bilingual_mode == "off" or len(cleaned_lines) == 1:
        return ("\n".join(cleaned_lines), "", speaker)

    if bilingual_mode == "always":
        return (cleaned_lines[0], "\n".join(cleaned_lines[1:]), speaker)

    # Auto mode: split as bilingual when 2 lines have distinct scripts (e.g. CJK vs Latin/Vietnamese)
    if len(cleaned_lines) == 2:
        sig0 = _script_signature(cleaned_lines[0])
        sig1 = _script_signature(cleaned_lines[1])
        if sig0 != sig1 and sig0 in ("cjk", "latin") and sig1 in ("cjk", "latin"):
            return (cleaned_lines[0], cleaned_lines[1], speaker)

    return ("\n".join(cleaned_lines), "", speaker)


def parse_srt(
    text: str,
    bilingual: str = "auto",
    strip_tags: bool = True,
) -> List[SubtitleCue]:
    """Parse SRT subtitle text into normalized SubtitleCue records."""
    normalized = text.lstrip("\ufeff").replace("\r\n", "\n").replace("\r", "\n").strip()
    if not normalized:
        return []

    blocks = re.split(r"\n\s*\n+", normalized)
    cues: List[SubtitleCue] = []
    for block in blocks:
        lines = [ln for ln in block.split("\n") if ln.strip() != ""]
        if not lines:
            continue

        timing_idx = -1
        for i, ln in enumerate(lines[:2]):
            if "-->" in ln:
                timing_idx = i
                break
        if timing_idx == -1:
            raise SubtitleAlignmentError(f"Missing SRT timing line in block: {block!r}")

        cue_idx = len(cues) + 1
        if timing_idx == 1:
            try:
                cue_idx = int(lines[0].strip())
            except ValueError:
                cue_idx = len(cues) + 1

        timing_line = lines[timing_idx]
        start_raw, rest = timing_line.split("-->", 1)
        end_parts = rest.strip().split()
        if not end_parts:
            raise SubtitleAlignmentError(f"Subtitle cue missing end timestamp: {timing_line!r}")
        end_raw = end_parts[0]
        start = parse_timestamp(start_raw)
        end = parse_timestamp(end_raw)
        if end < start:
            raise SubtitleAlignmentError(
                f"Cue {cue_idx} end ({end:.3f}s) precedes start ({start:.3f}s)."
            )

        primary, secondary, speaker = split_bilingual_lines(
            lines[timing_idx + 1 :], bilingual_mode=bilingual, strip_tags=strip_tags
        )
        cues.append(
            SubtitleCue(
                index=cue_idx,
                start=round(start, 4),
                end=round(end, 4),
                primary=primary,
                secondary=secondary,
                speaker=speaker,
            )
        )
    return cues


def parse_vtt(
    text: str,
    bilingual: str = "auto",
    strip_tags: bool = True,
) -> List[SubtitleCue]:
    """Parse WebVTT subtitle text into normalized SubtitleCue records."""
    normalized = text.lstrip("\ufeff").replace("\r\n", "\n").replace("\r", "\n").strip()
    if not normalized:
        return []

    blocks = re.split(r"\n\s*\n+", normalized)
    if not blocks or not blocks[0].lstrip().startswith("WEBVTT"):
        raise SubtitleAlignmentError("Invalid WebVTT input: missing 'WEBVTT' header.")

    cues: List[SubtitleCue] = []
    for block in blocks[1:]:
        lines = [ln for ln in block.split("\n") if ln.strip() != ""]
        if not lines:
            continue
        header_upper = lines[0].strip().upper()
        if header_upper.startswith(("NOTE", "STYLE", "REGION")):
            continue

        timing_idx = -1
        for i, ln in enumerate(lines[:2]):
            if "-->" in ln:
                timing_idx = i
                break
        if timing_idx == -1:
            continue

        timing_line = lines[timing_idx]
        start_raw, rest = timing_line.split("-->", 1)
        end_parts = rest.strip().split()
        if not end_parts:
            raise SubtitleAlignmentError(f"Subtitle cue missing end timestamp: {timing_line!r}")
        end_raw = end_parts[0]
        start = parse_timestamp(start_raw)
        end = parse_timestamp(end_raw)
        if end < start:
            raise SubtitleAlignmentError(
                f"WebVTT cue end ({end:.3f}s) precedes start ({start:.3f}s)."
            )

        primary, secondary, speaker = split_bilingual_lines(
            lines[timing_idx + 1 :], bilingual_mode=bilingual, strip_tags=strip_tags
        )
        cues.append(
            SubtitleCue(
                index=len(cues) + 1,
                start=round(start, 4),
                end=round(end, 4),
                primary=primary,
                secondary=secondary,
                speaker=speaker,
            )
        )
    return cues


def parse_subtitles(
    text: str,
    fmt: str = "auto",
    bilingual: str = "auto",
    strip_tags: bool = True,
) -> List[SubtitleCue]:
    mode = fmt.strip().lower()
    if mode == "auto":
        stripped = text.lstrip("\ufeff \t\r\n")
        mode = "vtt" if stripped.startswith("WEBVTT") else "srt"
    if mode == "vtt":
        return parse_vtt(text, bilingual=bilingual, strip_tags=strip_tags)
    if mode == "srt":
        return parse_srt(text, bilingual=bilingual, strip_tags=strip_tags)
    raise SubtitleAlignmentError(f"Unsupported subtitle format: {fmt!r}")


def fit_drift_from_anchors(
    anchor_a: Tuple[float, float],
    anchor_b: Tuple[float, float],
) -> Tuple[float, float]:
    """
    Compute (rate_scale, offset_sec) for linear drift t_out = t_in * rate_scale + offset_sec
    from two (observed_time, reference_time) anchor pairs.
    """
    obs_a, ref_a = anchor_a
    obs_b, ref_b = anchor_b
    for v in (obs_a, ref_a, obs_b, ref_b):
        if not math.isfinite(v):
            raise SubtitleAlignmentError("Drift anchor timestamps must be finite.")
    delta_obs = obs_b - obs_a
    if abs(delta_obs) < 1e-6:
        raise SubtitleAlignmentError("Drift anchors must have distinct observed timestamps.")
    rate_scale = (ref_b - ref_a) / delta_obs
    if rate_scale <= 0.0:
        raise SubtitleAlignmentError("Computed drift rate_scale must be positive.")
    offset_sec = ref_a - obs_a * rate_scale
    return (round(rate_scale, 8), round(offset_sec, 6))


def correct_timecode_drift(
    cues: Sequence[SubtitleCue],
    offset_sec: float = 0.0,
    rate_scale: float = 1.0,
    min_duration: float = 0.2,
    prevent_overlap: bool = True,
    min_gap: float = 0.0,
) -> List[SubtitleCue]:
    """Apply linear drift correction t' = max(0, t * rate_scale + offset_sec) to cues."""
    if not math.isfinite(offset_sec) or not math.isfinite(rate_scale) or rate_scale <= 0.0:
        raise SubtitleAlignmentError("Invalid drift parameters: rate_scale must be finite and > 0.")
    if not math.isfinite(min_duration) or min_duration <= 0.0:
        raise SubtitleAlignmentError("min_duration must be finite and > 0.")
    if not math.isfinite(min_gap) or min_gap < 0.0:
        raise SubtitleAlignmentError("min_gap must be finite and >= 0.")

    ordered = sorted(cues, key=lambda c: (c.start, c.end, c.index))
    adjusted: List[SubtitleCue] = []
    for idx, cue in enumerate(ordered, start=1):
        new_start = max(0.0, cue.start * rate_scale + offset_sec)
        new_end = max(new_start + min_duration, cue.end * rate_scale + offset_sec)
        adjusted.append(
            replace(
                cue,
                index=idx,
                start=round(new_start, 3),
                end=round(new_end, 3),
            )
        )

    if prevent_overlap and len(adjusted) > 1:
        resolved: List[SubtitleCue] = []
        min_allowed_start = 0.0
        for i, cue in enumerate(adjusted):
            start = max(cue.start, min_allowed_start)
            end = max(start + min_duration, cue.end)
            if i + 1 < len(adjusted):
                next_start = max(adjusted[i + 1].start, start + min_duration + min_gap)
                max_end = next_start - min_gap
                if end > max_end:
                    if max_end >= start + min_duration:
                        end = max_end
                    elif next_start > start:
                        end = min(end, max(start + 0.001, max_end))
                    else:
                        end = start + min_duration
            min_allowed_start = end + min_gap
            resolved.append(replace(cue, start=round(start, 3), end=round(end, 3)))
        return resolved

    return adjusted


def _tokenize_mixed_units(text: str) -> List[str]:
    """
    Tokenize mixed Latin/CJK text into atomic wrapping units:
    - CJK characters become single-character units (attaching trailing no-line-start punctuation)
    - Latin/digit words stay intact as multi-character units
    """
    units: List[str] = []
    i = 0
    n = len(text)
    while i < n:
        ch = text[i]
        if ch.isspace():
            i += 1
            continue
        if is_cjk_char(ch):
            token = ch
            i += 1
            while i < n and text[i] in _CJK_NO_LINE_START:
                token += text[i]
                i += 1
            units.append(token)
        else:
            start = i
            while i < n and not text[i].isspace() and not is_cjk_char(text[i]):
                i += 1
            units.append(text[start:i])
    return units


def _join_units(units: Sequence[str]) -> str:
    if not units:
        return ""
    parts: List[str] = [units[0]]
    for prev, cur in zip(units, units[1:]):
        prev_cjk = is_cjk_char(prev[-1])
        cur_cjk = is_cjk_char(cur[0])
        if prev_cjk and cur_cjk:
            parts.append(cur)
        elif prev_cjk and cur[0] in _CJK_NO_LINE_START:
            parts.append(cur)
        elif prev[-1] in _CJK_NO_LINE_END:
            parts.append(cur)
        else:
            parts.append(" " + cur)
    return "".join(parts)


def wrap_clause_smart(
    text: str,
    max_latin_chars: int = 42,
    max_cjk_chars: int = 18,
    max_lines: int = 2,
) -> List[str]:
    """
    Wrap subtitle text at natural clause boundaries while respecting CJK/Latin width rules
    and avoiding orphan closing punctuation or unbalanced 2-line breaks.
    """
    cleaned = _WHITESPACE_RE.sub(" ", text.replace("\n", " ").strip())
    if not cleaned:
        return []

    has_cjk = contains_cjk(cleaned)
    limit = max(6, max_cjk_chars if has_cjk else max_latin_chars)
    if len(cleaned) <= limit:
        return [cleaned]

    units = _tokenize_mixed_units(cleaned)
    if len(units) <= 1:
        return [cleaned]

    # Try balanced 2-line split first when max_lines == 2 and total fits comfortably in 2 lines.
    if max_lines == 2:
        best_split: Optional[Tuple[float, str, str]] = None
        for split_idx in range(1, len(units)):
            left_units = units[:split_idx]
            right_units = units[split_idx:]
            if left_units[-1][-1] in _CJK_NO_LINE_END:
                continue
            if right_units[0][0] in _CJK_NO_LINE_START:
                continue
            left_s = _join_units(left_units)
            right_s = _join_units(right_units)
            if len(left_s) > limit or len(right_s) > limit:
                continue

            balance_penalty = abs(len(left_s) - len(right_s))
            clause_bonus = 0.0
            last_ch = left_s[-1]
            if last_ch in _CJK_CLAUSE_BREAKS or last_ch in _LATIN_CLAUSE_BREAKS:
                clause_bonus = -10.0
            orphan_penalty = 6.0 if (not has_cjk and len(right_units) == 1 and len(right_s) < 6) else 0.0
            score = balance_penalty + clause_bonus + orphan_penalty
            if best_split is None or score < best_split[0]:
                best_split = (score, left_s, right_s)

        if best_split is not None:
            return [best_split[1], best_split[2]]

    # Greedy clause-aware wrap for multi-line subtitles (> 2 lines or long text)
    lines: List[str] = []
    cur_units: List[str] = []
    for unit in units:
        candidate = _join_units(cur_units + [unit]) if cur_units else unit
        if cur_units and len(candidate) > limit:
            if cur_units[-1][-1] in _CJK_NO_LINE_END and len(cur_units) > 1:
                carried = cur_units.pop()
                lines.append(_join_units(cur_units))
                cur_units = [carried, unit]
            else:
                lines.append(_join_units(cur_units))
                cur_units = [unit]
        else:
            cur_units.append(unit)
    if cur_units:
        lines.append(_join_units(cur_units))

    if max_lines > 0 and len(lines) > max_lines:
        merged = lines[: max_lines - 1]
        merged.append(_join_units(_tokenize_mixed_units(" ".join(lines[max_lines - 1 :]))))
        return merged

    return lines


def _escape_ass_text(text: str) -> str:
    escaped = text.replace("\\", r"\\").replace("{", r"\{").replace("}", r"\}")
    return escaped.replace("\n", r"\N")


def _format_ass_style_line(cfg: AssStyleConfig) -> str:
    return (
        f"Style: {cfg.name},{cfg.fontname},{cfg.fontsize},"
        f"{cfg.primary_colour},{cfg.secondary_colour},{cfg.outline_colour},{cfg.back_colour},"
        f"{cfg.bold},{cfg.italic},0,0,100,100,0,0,{cfg.border_style},"
        f"{cfg.outline:.1f},{cfg.shadow:.1f},{cfg.alignment},"
        f"{cfg.margin_l},{cfg.margin_r},{cfg.margin_v},1"
    )


def export_ass(
    cues: Sequence[SubtitleCue],
    title: str = "TDO CUT Bilingual Subtitles",
    play_res_x: int = 1920,
    play_res_y: int = 1080,
    primary_style: Optional[AssStyleConfig] = None,
    secondary_style: Optional[AssStyleConfig] = None,
    wrap_lines: bool = True,
    max_latin_chars: int = 42,
    max_cjk_chars: int = 18,
) -> str:
    """Export cues to SubStation Alpha v4+ (.ass) with Primary + Secondary bilingual tracks."""
    p_style = primary_style or AssStyleConfig(
        name="Primary",
        fontsize=56,
        primary_colour="&H00FFFFFF",
        margin_v=52,
    )
    s_style = secondary_style or AssStyleConfig(
        name="Secondary",
        fontsize=42,
        primary_colour="&H0078E5FF",
        bold=0,
        margin_v=116,
    )

    lines: List[str] = [
        "[Script Info]",
        f"Title: {title}",
        "ScriptType: v4.00+",
        f"PlayResX: {play_res_x}",
        f"PlayResY: {play_res_y}",
        "WrapStyle: 0",
        "ScaledBorderAndShadow: yes",
        "",
        "[V4+ Styles]",
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, "
        "Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, "
        "Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
        _format_ass_style_line(p_style),
        _format_ass_style_line(s_style),
        "",
        "[Events]",
        "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ]

    for cue in cues:
        start_s = format_ass_timestamp(cue.start)
        end_s = format_ass_timestamp(cue.end)
        actor = cue.speaker.replace(",", " ").strip()

        if cue.primary.strip():
            p_text = (
                "\n".join(
                    wrap_clause_smart(
                        cue.primary,
                        max_latin_chars=max_latin_chars,
                        max_cjk_chars=max_cjk_chars,
                    )
                )
                if wrap_lines
                else cue.primary.strip()
            )
            lines.append(
                f"Dialogue: 0,{start_s},{end_s},{p_style.name},{actor},0,0,0,,{_escape_ass_text(p_text)}"
            )

        if cue.secondary.strip():
            s_text = (
                "\n".join(
                    wrap_clause_smart(
                        cue.secondary,
                        max_latin_chars=max_latin_chars,
                        max_cjk_chars=max_cjk_chars,
                    )
                )
                if wrap_lines
                else cue.secondary.strip()
            )
            lines.append(
                f"Dialogue: 1,{start_s},{end_s},{s_style.name},{actor},0,0,0,,{_escape_ass_text(s_text)}"
            )

    return "\n".join(lines) + "\n"


def export_srt(cues: Sequence[SubtitleCue], include_secondary: bool = True) -> str:
    blocks: List[str] = []
    for idx, cue in enumerate(cues, start=1):
        body = [cue.primary.strip()] if cue.primary.strip() else []
        if include_secondary and cue.secondary.strip():
            body.append(cue.secondary.strip())
        if not body:
            continue
        blocks.append(
            f"{idx}\n{format_srt_timestamp(cue.start)} --> {format_srt_timestamp(cue.end)}\n"
            + "\n".join(body)
        )
    return ("\n\n".join(blocks) + "\n") if blocks else ""


def export_vtt(cues: Sequence[SubtitleCue], include_secondary: bool = True) -> str:
    blocks: List[str] = ["WEBVTT"]
    for cue in cues:
        body = [cue.primary.strip()] if cue.primary.strip() else []
        if include_secondary and cue.secondary.strip():
            body.append(cue.secondary.strip())
        if not body:
            continue
        blocks.append(
            f"{format_vtt_timestamp(cue.start)} --> {format_vtt_timestamp(cue.end)}\n"
            + "\n".join(body)
        )
    return "\n\n".join(blocks) + "\n"
