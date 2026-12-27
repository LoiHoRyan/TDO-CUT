# -*- coding: utf-8 -*-
"""
TDO CUT - Project & Timeline Export Readiness Validator
=======================================================
Validates clip bounds, track parity, bilingual caption completeness,
and export readiness across TDO-CUT project JSON payloads.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Any, Dict, List, Mapping, Optional, Tuple


class ProjectValidationError(ValueError):
    """Raised when a project validation configuration is invalid."""


VALID_ASPECT_RATIOS = {"16:9", "9:16", "1:1", "4:3", "3:4"}
VALID_COLOR_SPACES = {"rec709", "hlg", "hdr10", "rec.709", "rec709 sdr", "hlg hdr", "pq hdr10"}


@dataclass(frozen=True)
class ValidationIssue:
    severity: str  # "error" | "warning" | "info"
    code: str
    message: str
    clip_id: Optional[str] = None
    track_index: Optional[int] = None

    def to_dict(self) -> Dict[str, Any]:
        return {
            "severity": self.severity,
            "code": self.code,
            "message": self.message,
            "clip_id": self.clip_id,
            "track_index": self.track_index,
        }


@dataclass(frozen=True)
class ValidationReport:
    ready_for_export: bool
    error_count: int
    warning_count: int
    info_count: int
    total_clips: int
    active_clips: int
    total_duration_sec: float
    track_summary: Dict[int, int]
    bilingual_caption_stats: Dict[str, Any]
    issues: List[ValidationIssue] = field(default_factory=list)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "ready_for_export": self.ready_for_export,
            "error_count": self.error_count,
            "warning_count": self.warning_count,
            "info_count": self.info_count,
            "total_clips": self.total_clips,
            "active_clips": self.active_clips,
            "total_duration_sec": self.total_duration_sec,
            "track_summary": dict(self.track_summary),
            "bilingual_caption_stats": dict(self.bilingual_caption_stats),
            "issues": [i.to_dict() for i in self.issues],
        }


def _get_val(obj: Mapping[str, Any], *keys: str, default: Any = None) -> Any:
    for k in keys:
        if k in obj and obj[k] is not None:
            return obj[k]
    return default


def _split_bilingual_caption(text: str) -> Tuple[str, str]:
    clean = (text or "").replace("\r\n", "\n").strip()
    if not clean:
        return ("", "")
    if "||" in clean:
        parts = [p.strip() for p in clean.split("||", 1)]
        return (parts[0], parts[1] if len(parts) > 1 else "")
    lines = [ln.strip() for ln in clean.split("\n") if ln.strip()]
    if len(lines) >= 2:
        return (lines[0], "\n".join(lines[1:]))
    return (lines[0] if lines else "", "")


def validate_project_readiness(
    project: Mapping[str, Any],
    *,
    require_bilingual: bool = False,
    strict_media_refs: bool = False,
    max_caption_cps: float = 25.0,
    max_caption_chars_per_line: Optional[int] = None,
) -> ValidationReport:
    """
    Validate clip numeric bounds, track parity (overlaps/gaps/audio-video balance),
    bilingual caption quality & parity, and overall export readiness.
    """
    if not isinstance(project, Mapping):
        raise ProjectValidationError("project must be a mapping.")
    if not math.isfinite(max_caption_cps) or max_caption_cps <= 0.0:
        raise ProjectValidationError(f"max_caption_cps must be finite > 0, got {max_caption_cps!r}.")

    issues: List[ValidationIssue] = []

    aspect_ratio = str(_get_val(project, "aspectRatio", "aspect_ratio", default="16:9")).strip()
    if aspect_ratio not in VALID_ASPECT_RATIOS:
        issues.append(
            ValidationIssue(
                severity="error",
                code="INVALID_ASPECT_RATIO",
                message=f"Unsupported aspectRatio {aspect_ratio!r}; expected one of {sorted(VALID_ASPECT_RATIOS)}.",
            )
        )

    raw_fps = _get_val(project, "fps", "frameRate", "frame_rate", default=30)
    try:
        fps = float(raw_fps)
        if not math.isfinite(fps) or fps <= 0.0 or fps > 240.0:
            raise ValueError("out of range")
    except (TypeError, ValueError):
        issues.append(
            ValidationIssue(
                severity="error",
                code="INVALID_FPS",
                message=f"Invalid sequence fps {raw_fps!r}; expected finite value in (0, 240].",
            )
        )
        fps = 30.0

    raw_cs = _get_val(project, "colorSpace", "color_space", default=None)
    if raw_cs is not None and str(raw_cs).strip().lower() not in VALID_COLOR_SPACES:
        issues.append(
            ValidationIssue(
                severity="error",
                code="INVALID_COLOR_SPACE",
                message=f"Unsupported colorSpace {raw_cs!r}; expected rec709, hlg, or hdr10.",
            )
        )

    raw_clips = project.get("clips")
    if not isinstance(raw_clips, list):
        issues.append(
            ValidationIssue(
                severity="error",
                code="INVALID_CLIPS_CONTAINER",
                message="Project 'clips' field must be a list.",
            )
        )
        return _finalize_report(issues, 0, 0, 0.0, {}, {"total": 0, "bilingual": 0, "monolingual": 0})

    line_limit = max_caption_chars_per_line
    if line_limit is None:
        line_limit = 24 if aspect_ratio in ("9:16", "3:4") else (30 if aspect_ratio in ("1:1", "4:3") else 42)

    seen_ids: set[str] = set()
    track_summary: Dict[int, int] = {}
    active_clips_list: List[Dict[str, Any]] = []
    total_duration_sec = 0.0

    for idx, raw in enumerate(raw_clips):
        if not isinstance(raw, Mapping):
            issues.append(
                ValidationIssue(
                    severity="error",
                    code="INVALID_CLIP_OBJECT",
                    message=f"Clip at index {idx} is not an object.",
                )
            )
            continue

        clip_id = str(_get_val(raw, "id", "clip_id", default=f"index_{idx}")).strip()
        if not clip_id:
            issues.append(
                ValidationIssue(
                    severity="error",
                    code="EMPTY_CLIP_ID",
                    message=f"Clip at index {idx} has an empty id.",
                )
            )
            clip_id = f"index_{idx}"
        elif clip_id in seen_ids:
            issues.append(
                ValidationIssue(
                    severity="error",
                    code="DUPLICATE_CLIP_ID",
                    message=f"Duplicate clip id {clip_id!r}.",
                    clip_id=clip_id,
                )
            )
        seen_ids.add(clip_id)

        raw_disabled = _get_val(raw, "disabled", default=False)
        is_disabled = (
            raw_disabled.strip().lower() in ("1", "true", "yes", "on")
            if isinstance(raw_disabled, str)
            else bool(raw_disabled)
        )
        if is_disabled:
            continue

        raw_track = _get_val(raw, "trackIndex", "track_index", default=0)
        if isinstance(raw_track, bool) or not isinstance(raw_track, int) or raw_track < 0:
            issues.append(
                ValidationIssue(
                    severity="error",
                    code="INVALID_TRACK_INDEX",
                    message=f"Clip {clip_id!r} has invalid trackIndex {raw_track!r}.",
                    clip_id=clip_id,
                )
            )
            continue

        track_idx = int(raw_track)
        track_summary[track_idx] = track_summary.get(track_idx, 0) + 1

        # Numeric clip bounds
        def _check_num(field_names: Tuple[str, ...], default_val: float) -> Optional[float]:
            val = _get_val(raw, *field_names, default=default_val)
            try:
                num = float(val)
            except (TypeError, ValueError):
                issues.append(
                    ValidationIssue(
                        severity="error",
                        code="NON_NUMERIC_FIELD",
                        message=f"Clip {clip_id!r} field {field_names[0]} must be numeric, got {val!r}.",
                        clip_id=clip_id,
                        track_index=track_idx,
                    )
                )
                return None
            if not math.isfinite(num):
                issues.append(
                    ValidationIssue(
                        severity="error",
                        code="NON_FINITE_FIELD",
                        message=f"Clip {clip_id!r} field {field_names[0]} must be finite, got {val!r}.",
                        clip_id=clip_id,
                        track_index=track_idx,
                    )
                )
                return None
            return num

        start_time = _check_num(("startTime", "start_time"), 0.0)
        duration = _check_num(("duration",), 0.0)
        source_in = _check_num(("sourceIn", "source_in"), 0.0)
        speed = _check_num(("speed",), 1.0)
        volume = _check_num(("volume",), 100.0)
        source_dur_raw = _get_val(raw, "sourceDuration", "source_duration", default=None)
        source_dur: Optional[float] = None
        if source_dur_raw is not None:
            source_dur = _check_num(("sourceDuration", "source_duration"), 0.0)

        if start_time is not None and start_time < 0.0:
            issues.append(
                ValidationIssue(
                    severity="error",
                    code="NEGATIVE_START_TIME",
                    message=f"Clip {clip_id!r} startTime must be >= 0, got {start_time}.",
                    clip_id=clip_id,
                    track_index=track_idx,
                )
            )
        if duration is not None:
            if duration <= 0.0:
                issues.append(
                    ValidationIssue(
                        severity="error",
                        code="INVALID_DURATION",
                        message=f"Clip {clip_id!r} duration must be > 0, got {duration}.",
                        clip_id=clip_id,
                        track_index=track_idx,
                    )
                )
            elif duration < 0.05:
                issues.append(
                    ValidationIssue(
                        severity="warning",
                        code="SUBFRAME_CLIP_DURATION",
                        message=f"Clip {clip_id!r} duration {duration:.3f}s is shorter than 0.05s.",
                        clip_id=clip_id,
                        track_index=track_idx,
                    )
                )
        if source_in is not None and source_in < 0.0:
            issues.append(
                ValidationIssue(
                    severity="error",
                    code="NEGATIVE_SOURCE_IN",
                    message=f"Clip {clip_id!r} sourceIn must be >= 0, got {source_in}.",
                    clip_id=clip_id,
                    track_index=track_idx,
                )
            )
        if speed is not None and (speed < 0.05 or speed > 100.0):
            issues.append(
                ValidationIssue(
                    severity="error",
                    code="SPEED_OUT_OF_BOUNDS",
                    message=f"Clip {clip_id!r} speed {speed} is outside [0.05, 100.0].",
                    clip_id=clip_id,
                    track_index=track_idx,
                )
            )
        if volume is not None and (volume < 0.0 or volume > 200.0):
            issues.append(
                ValidationIssue(
                    severity="error",
                    code="VOLUME_OUT_OF_BOUNDS",
                    message=f"Clip {clip_id!r} volume {volume} is outside [0, 200].",
                    clip_id=clip_id,
                    track_index=track_idx,
                )
            )

        if (
            source_dur is not None
            and source_dur > 0.0
            and source_in is not None
            and duration is not None
            and speed is not None
        ):
            consumed_source = source_in + duration * speed
            if consumed_source > source_dur + 0.05:
                issues.append(
                    ValidationIssue(
                        severity="error",
                        code="SOURCE_BOUNDS_EXCEEDED",
                        message=(
                            f"Clip {clip_id!r} reads up to {consumed_source:.2f}s of source media "
                            f"exceeding sourceDuration={source_dur:.2f}s."
                        ),
                        clip_id=clip_id,
                        track_index=track_idx,
                    )
                )

        file_path = str(_get_val(raw, "filePath", "file_path", default=""))
        media_url = str(_get_val(raw, "mediaUrl", "media_url", default=""))
        for pval in (file_path, media_url):
            if "\x00" in pval or "\n" in pval or "\r" in pval:
                issues.append(
                    ValidationIssue(
                        severity="error",
                        code="UNSAFE_MEDIA_PATH",
                        message=f"Clip {clip_id!r} contains control characters in media path.",
                        clip_id=clip_id,
                        track_index=track_idx,
                    )
                )

        subtitle_text = str(_get_val(raw, "subtitleText", "subtitle_text", default=""))
        sticker_emoji = str(_get_val(raw, "stickerEmoji", "sticker_emoji", default=""))
        if track_idx in (0, 1) and not file_path.strip() and not media_url.strip():
            sev = "error" if strict_media_refs else "warning"
            issues.append(
                ValidationIssue(
                    severity=sev,
                    code="MISSING_MEDIA_REF",
                    message=f"Clip {clip_id!r} on Track {track_idx} has no filePath or mediaUrl.",
                    clip_id=clip_id,
                    track_index=track_idx,
                )
            )

        if start_time is not None and duration is not None and duration > 0:
            total_duration_sec = max(total_duration_sec, start_time + duration)
            active_clips_list.append(
                {
                    "id": clip_id,
                    "name": str(_get_val(raw, "name", default=clip_id)),
                    "track_index": track_idx,
                    "start_time": start_time,
                    "duration": duration,
                    "muted": bool(_get_val(raw, "muted", default=False)),
                    "subtitle_text": subtitle_text,
                    "secondary_text": str(_get_val(raw, "secondaryText", "secondary_text", default="")),
                    "sticker_emoji": sticker_emoji,
                }
            )

    # Track parity & overlap/gap checks
    track0 = sorted([c for c in active_clips_list if c["track_index"] == 0], key=lambda c: c["start_time"])
    track1 = sorted([c for c in active_clips_list if c["track_index"] == 1], key=lambda c: c["start_time"])
    track2 = sorted([c for c in active_clips_list if c["track_index"] == 2], key=lambda c: c["start_time"])

    if not track0:
        issues.append(
            ValidationIssue(
                severity="error",
                code="NO_TRACK0_CLIPS",
                message="Timeline has no active video clips on primary Track 0.",
                track_index=0,
            )
        )
    else:
        if track0[0]["start_time"] > 0.05:
            issues.append(
                ValidationIssue(
                    severity="warning",
                    code="TRACK0_LEADING_GAP",
                    message=f"Primary Track 0 starts at {track0[0]['start_time']:.2f}s instead of 0.00s.",
                    clip_id=track0[0]["id"],
                    track_index=0,
                )
            )
        for i in range(len(track0) - 1):
            cur = track0[i]
            nxt = track0[i + 1]
            cur_end = cur["start_time"] + cur["duration"]
            delta = nxt["start_time"] - cur_end
            if delta < -0.02:
                issues.append(
                    ValidationIssue(
                        severity="error",
                        code="TRACK0_OVERLAP",
                        message=(
                            f"Track 0 clips {cur['id']!r} (ends {cur_end:.2f}s) and "
                            f"{nxt['id']!r} (starts {nxt['start_time']:.2f}s) overlap by {-delta:.2f}s."
                        ),
                        clip_id=nxt["id"],
                        track_index=0,
                    )
                )
            elif delta > 0.05:
                issues.append(
                    ValidationIssue(
                        severity="warning",
                        code="TRACK0_GAP",
                        message=(
                            f"Track 0 has a {delta:.2f}s gap between {cur['id']!r} and {nxt['id']!r}."
                        ),
                        clip_id=nxt["id"],
                        track_index=0,
                    )
                )

        track0_end = max(c["start_time"] + c["duration"] for c in track0)
        unmuted_t0 = any(not c["muted"] for c in track0)
        unmuted_t1 = [c for c in track1 if not c["muted"]]
        if not unmuted_t0 and not unmuted_t1:
            issues.append(
                ValidationIssue(
                    severity="warning",
                    code="SILENT_TIMELINE",
                    message="All Track 0 clips are muted and Track 1 has no active unmuted audio.",
                    track_index=1,
                )
            )
        for ac in unmuted_t1:
            ac_end = ac["start_time"] + ac["duration"]
            if ac_end > track0_end + 0.5:
                issues.append(
                    ValidationIssue(
                        severity="warning",
                        code="AUDIO_TRAILING_BEYOND_VIDEO",
                        message=(
                            f"Audio clip {ac['id']!r} ends at {ac_end:.2f}s, "
                            f"{ac_end - track0_end:.2f}s past Track 0 end ({track0_end:.2f}s)."
                        ),
                        clip_id=ac["id"],
                        track_index=1,
                    )
                )

    # Bilingual caption parity & readability checks on Track 2
    caption_clips = [c for c in track2 if not c["sticker_emoji"].strip()]
    bilingual_count = 0
    monolingual_count = 0
    monolingual_ids: List[str] = []

    for i, cap in enumerate(caption_clips):
        txt = cap["subtitle_text"].strip()
        if not txt:
            issues.append(
                ValidationIssue(
                    severity="warning",
                    code="EMPTY_CAPTION",
                    message=f"Subtitle clip {cap['id']!r} on Track 2 has empty text.",
                    clip_id=cap["id"],
                    track_index=2,
                )
            )
            continue

        if i + 1 < len(caption_clips):
            nxt = caption_clips[i + 1]
            cur_end = cap["start_time"] + cap["duration"]
            if cur_end > nxt["start_time"] + 0.02:
                issues.append(
                    ValidationIssue(
                        severity="warning",
                        code="SUBTITLE_OVERLAP",
                        message=(
                            f"Caption {cap['id']!r} (ends {cur_end:.2f}s) overlaps "
                            f"{nxt['id']!r} (starts {nxt['start_time']:.2f}s)."
                        ),
                        clip_id=nxt["id"],
                        track_index=2,
                    )
                )

        if cap["duration"] < 0.4:
            issues.append(
                ValidationIssue(
                    severity="warning",
                    code="CAPTION_TOO_SHORT",
                    message=f"Caption {cap['id']!r} duration ({cap['duration']:.2f}s) is below 0.40s.",
                    clip_id=cap["id"],
                    track_index=2,
                )
            )
        elif cap["duration"] > 10.0:
            issues.append(
                ValidationIssue(
                    severity="warning",
                    code="CAPTION_TOO_LONG",
                    message=f"Caption {cap['id']!r} duration ({cap['duration']:.2f}s) exceeds 10.0s.",
                    clip_id=cap["id"],
                    track_index=2,
                )
            )

        explicit_secondary = cap["secondary_text"].strip()
        primary, parsed_secondary = _split_bilingual_caption(txt)
        secondary = explicit_secondary or parsed_secondary

        char_count = len(primary) + len(secondary)
        cps = char_count / max(0.1, cap["duration"])
        if cps > max_caption_cps:
            issues.append(
                ValidationIssue(
                    severity="warning",
                    code="CAPTION_CPS_HIGH",
                    message=f"Caption {cap['id']!r} reading speed {cps:.1f} cps exceeds {max_caption_cps:.1f} cps.",
                    clip_id=cap["id"],
                    track_index=2,
                )
            )

        for ln in [primary, secondary]:
            for subline in ln.splitlines():
                if len(subline) > line_limit:
                    issues.append(
                        ValidationIssue(
                            severity="warning",
                            code="CAPTION_LINE_TOO_LONG",
                            message=(
                                f"Caption {cap['id']!r} line length {len(subline)} exceeds "
                                f"recommended {line_limit} chars for {aspect_ratio}."
                            ),
                            clip_id=cap["id"],
                            track_index=2,
                        )
                    )
                    break

        if secondary:
            bilingual_count += 1
        else:
            monolingual_count += 1
            monolingual_ids.append(cap["id"])

    if require_bilingual:
        if not caption_clips:
            issues.append(
                ValidationIssue(
                    severity="error",
                    code="BILINGUAL_CAPTIONS_MISSING",
                    message="Bilingual captions required, but Track 2 has no caption clips.",
                    track_index=2,
                )
            )
        elif monolingual_count > 0:
            for cid in monolingual_ids:
                issues.append(
                    ValidationIssue(
                        severity="error",
                        code="BILINGUAL_PARITY_MISSING",
                        message=f"Caption {cid!r} is missing its secondary bilingual translation line.",
                        clip_id=cid,
                        track_index=2,
                    )
                )
    elif bilingual_count > 0 and monolingual_count > 0:
        for cid in monolingual_ids:
            issues.append(
                ValidationIssue(
                    severity="warning",
                    code="MIXED_BILINGUAL_COVERAGE",
                    message=(
                        f"Caption {cid!r} is monolingual while {bilingual_count} other Track 2 "
                        "captions are bilingual."
                    ),
                    clip_id=cid,
                    track_index=2,
                )
            )

    bilingual_stats = {
        "total": len(caption_clips),
        "bilingual": bilingual_count,
        "monolingual": monolingual_count,
        "parity_ok": (monolingual_count == 0) if (require_bilingual or bilingual_count > 0) else True,
    }
    return _finalize_report(
        issues=issues,
        total_clips=len(raw_clips),
        active_clips=len(active_clips_list),
        total_duration_sec=round(total_duration_sec, 3),
        track_summary=track_summary,
        bilingual_stats=bilingual_stats,
    )


def _finalize_report(
    issues: List[ValidationIssue],
    total_clips: int,
    active_clips: int,
    total_duration_sec: float,
    track_summary: Dict[int, int],
    bilingual_stats: Dict[str, Any],
) -> ValidationReport:
    errors = sum(1 for i in issues if i.severity == "error")
    warnings = sum(1 for i in issues if i.severity == "warning")
    infos = sum(1 for i in issues if i.severity == "info")
    return ValidationReport(
        ready_for_export=(errors == 0),
        error_count=errors,
        warning_count=warnings,
        info_count=infos,
        total_clips=total_clips,
        active_clips=active_clips,
        total_duration_sec=total_duration_sec,
        track_summary=track_summary,
        bilingual_caption_stats=bilingual_stats,
        issues=issues,
    )


def repair_same_track_overlaps(
    clips: List[Dict[str, Any]],
    *,
    min_gap_sec: float = 0.0,
) -> Tuple[List[Dict[str, Any]], int]:
    """
    Non-destructively shift overlapping clips forward within each track
    so sequential timelines never collide on the same track.
    Returns `(repaired_clips, adjusted_count)`.
    """
    if not clips:
        return ([], 0)

    safe_gap = max(0.0, float(min_gap_sec))
    indexed = [
        (
            int(_get_val(c, "trackIndex", "track_index", default=0) or 0),
            float(_get_val(c, "startTime", "start_time", default=0.0) or 0.0),
            idx,
            dict(c),
        )
        for idx, c in enumerate(clips)
    ]
    indexed.sort(key=lambda item: (item[0], item[1], item[2]))

    repaired: List[Dict[str, Any]] = []
    adjusted = 0
    current_track: Optional[int] = None
    cursor = 0.0

    for track_idx, raw_start, _, copy_clip in indexed:
        start = max(0.0, raw_start)
        if raw_start < 0.0:
            adjusted += 1
            if "startTime" in copy_clip or "start_time" not in copy_clip:
                copy_clip["startTime"] = 0.0
            if "start_time" in copy_clip:
                copy_clip["start_time"] = 0.0
        dur = max(0.01, float(_get_val(copy_clip, "duration", "durationSec", default=0.1) or 0.1))
        if current_track != track_idx:
            current_track = track_idx
            cursor = start + dur
            repaired.append(copy_clip)
            continue

        min_start = cursor + safe_gap
        if start + 1e-6 < min_start:
            start = math.ceil(min_start * 1000.0) / 1000.0
            adjusted += 1
            if "startTime" in copy_clip or "start_time" not in copy_clip:
                copy_clip["startTime"] = start
            if "start_time" in copy_clip:
                copy_clip["start_time"] = start

        cursor = start + dur
        repaired.append(copy_clip)

    return (repaired, adjusted)
