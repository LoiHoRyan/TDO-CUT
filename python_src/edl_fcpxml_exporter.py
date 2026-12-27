# -*- coding: utf-8 -*-
"""
TDO CUT - CMX 3600 EDL & FCPXML v1.10 Timeline Exporter
=======================================================
Converts TDO-CUT project JSON payloads into standard CMX 3600 Edit Decision Lists
(.edl) and FCPXML v1.10 (.fcpxml) interchange documents.
"""

from __future__ import annotations

import math
import re
import xml.etree.ElementTree as ET
from fractions import Fraction
from pathlib import Path
from typing import Any, Dict, List, Mapping, Optional, Tuple
from urllib.parse import quote


class TimelineExportError(ValueError):
    """Raised when a TDO-CUT project payload cannot be exported cleanly."""


ASPECT_RATIO_DIMENSIONS: Dict[str, Tuple[int, int]] = {
    "16:9": (1920, 1080),
    "9:16": (1080, 1920),
    "1:1": (1080, 1080),
    "4:3": (1440, 1080),
    "3:4": (1080, 1440),
}

_NTSC_RATIONAL_TABLE: List[Tuple[float, int, int]] = [
    (23.976, 1001, 24000),
    (29.97, 1001, 30000),
    (59.94, 1001, 60000),
]


def _pick_float(obj: Mapping[str, Any], *keys: str, default: float = 0.0) -> float:
    for k in keys:
        if k in obj and obj[k] is not None:
            try:
                val = float(obj[k])
                if math.isfinite(val):
                    return val
            except (TypeError, ValueError):
                pass
    return default


def _pick_str(obj: Mapping[str, Any], *keys: str, default: str = "") -> str:
    for k in keys:
        if k in obj and obj[k] is not None:
            text = str(obj[k]).strip()
            if text:
                return text
    return default


def _pick_bool(obj: Mapping[str, Any], *keys: str, default: bool = False) -> bool:
    for k in keys:
        if k in obj and obj[k] is not None:
            return bool(obj[k])
    return default


def _pick_int(obj: Mapping[str, Any], *keys: str, default: int = 0) -> int:
    for k in keys:
        if k in obj and obj[k] is not None:
            try:
                return int(obj[k])
            except (TypeError, ValueError):
                pass
    return default


def _resolve_frame_fraction(fps: float) -> Tuple[int, int]:
    """Return (frame_duration_num, frame_duration_den) for a given sequence frame rate."""
    if not math.isfinite(fps) or fps <= 0.0 or fps > 240.0:
        raise TimelineExportError(f"Invalid sequence fps {fps!r}; expected (0, 240].")
    for rate, num, den in _NTSC_RATIONAL_TABLE:
        if abs(fps - rate) < 0.02:
            return (num, den)
    int_fps = max(1, int(round(fps)))
    if abs(fps - int_fps) < 1e-3:
        return (1, int_fps)
    frac = Fraction(1.0 / fps).limit_denominator(10000)
    return (frac.numerator, frac.denominator)


def seconds_to_rational_time(seconds: float, fps: float = 30.0) -> str:
    """Convert timeline seconds to a frame-aligned FCPXML rational time string (e.g. '90/30s')."""
    if not math.isfinite(seconds) or seconds < 0.0:
        raise TimelineExportError(f"Time value must be finite >= 0, got {seconds!r}.")
    if seconds == 0.0:
        return "0s"
    fd_num, fd_den = _resolve_frame_fraction(fps)
    frame_rate_exact = float(fd_den) / float(fd_num)
    frames = max(0, int(round(seconds * frame_rate_exact)))
    if frames == 0:
        return "0s"
    total_frac = Fraction(frames * fd_num, fd_den)
    if total_frac.denominator == 1:
        return f"{total_frac.numerator}s"
    return f"{total_frac.numerator}/{total_frac.denominator}s"


def format_edl_timecode(seconds: float, fps: float = 30.0) -> str:
    """Format seconds as non-drop CMX 3600 SMPTE timecode HH:MM:SS:FF."""
    if not math.isfinite(seconds) or seconds < 0.0:
        raise TimelineExportError(f"Timecode seconds must be finite >= 0, got {seconds!r}.")
    if not math.isfinite(fps) or fps <= 0.0 or fps > 240.0:
        raise TimelineExportError(f"Invalid fps {fps!r} for timecode formatting.")
    nominal_fps = max(1, int(round(fps)))
    total_frames = max(0, int(round(seconds * nominal_fps)))
    ff = total_frames % nominal_fps
    total_secs = total_frames // nominal_fps
    ss = total_secs % 60
    total_mins = total_secs // 60
    mm = total_mins % 60
    hh = total_mins // 60
    return f"{hh:02d}:{mm:02d}:{ss:02d}:{ff:02d}"


def normalize_project_payload(project: Mapping[str, Any]) -> Dict[str, Any]:
    """
    Normalize a TDO-CUT project JSON dictionary (camelCase or snake_case)
    into a canonical internal structure for EDL / FCPXML export.
    """
    if not isinstance(project, Mapping):
        raise TimelineExportError("Project payload must be a JSON object/mapping.")

    name = _pick_str(project, "name", "title", default="TDO CUT SEQUENCE")
    aspect_ratio = _pick_str(project, "aspectRatio", "aspect_ratio", default="16:9")
    if aspect_ratio not in ASPECT_RATIO_DIMENSIONS:
        aspect_ratio = "16:9"
    width, height = ASPECT_RATIO_DIMENSIONS[aspect_ratio]

    fps = _pick_float(project, "fps", "frameRate", "frame_rate", default=30.0)
    if not math.isfinite(fps) or fps <= 0.0 or fps > 240.0:
        raise TimelineExportError(f"Invalid project fps {fps!r}; expected (0, 240].")

    raw_clips = project.get("clips")
    if not isinstance(raw_clips, list):
        raise TimelineExportError("Project payload must contain a 'clips' list.")

    normalized_clips: List[Dict[str, Any]] = []
    for idx, raw in enumerate(raw_clips):
        if not isinstance(raw, Mapping):
            raise TimelineExportError(f"Clip at index {idx} must be an object.")
        if _pick_bool(raw, "disabled", default=False):
            continue
        clip_id = _pick_str(raw, "id", "clip_id", default=f"clip_{idx + 1}")
        clip_name = _pick_str(raw, "name", default=clip_id)
        track_index = _pick_int(raw, "trackIndex", "track_index", default=0)
        start_time = _pick_float(raw, "startTime", "start_time", default=0.0)
        duration = _pick_float(raw, "duration", default=0.0)
        source_in = _pick_float(raw, "sourceIn", "source_in", default=0.0)
        source_duration = _pick_float(raw, "sourceDuration", "source_duration", default=0.0)
        speed = _pick_float(raw, "speed", default=1.0)
        if duration <= 0.0:
            raise TimelineExportError(f"Clip {clip_id!r} duration must be > 0, got {duration!r}.")
        if start_time < 0.0 or source_in < 0.0:
            raise TimelineExportError(f"Clip {clip_id!r} has negative startTime/sourceIn.")
        if speed <= 0.0:
            speed = 1.0

        file_path = _pick_str(raw, "filePath", "file_path", "mediaUrl", "media_url", default="")
        subtitle_text = _pick_str(raw, "subtitleText", "subtitle_text", default="")
        transition_type = _pick_str(raw, "transitionType", "transition_type", default="none")
        transition_duration = _pick_float(raw, "transitionDuration", "transition_duration", default=0.0)
        muted = _pick_bool(raw, "muted", default=False)
        media_kind = _pick_str(raw, "mediaKind", "media_kind", default="")

        normalized_clips.append(
            {
                "id": clip_id,
                "name": clip_name,
                "track_index": track_index,
                "start_time": start_time,
                "duration": duration,
                "source_in": source_in,
                "source_duration": source_duration,
                "speed": speed,
                "file_path": file_path,
                "subtitle_text": subtitle_text,
                "transition_type": transition_type,
                "transition_duration": transition_duration,
                "muted": muted,
                "media_kind": media_kind,
            }
        )

    normalized_clips.sort(key=lambda c: (c["track_index"], c["start_time"], c["id"]))
    return {
        "id": _pick_str(project, "id", default="proj_tdocut"),
        "name": name,
        "aspect_ratio": aspect_ratio,
        "width": width,
        "height": height,
        "fps": fps,
        "clips": normalized_clips,
    }


def _sanitize_reel_name(name: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9_]", "", name or "")
    return (cleaned[:8] or "AX").ljust(8)


def export_cmx3600_edl(
    project: Mapping[str, Any],
    title: Optional[str] = None,
    fps: Optional[float] = None,
    include_audio_track: bool = True,
) -> str:
    """
    Export normalized TDO-CUT project JSON to a CMX 3600 Edit Decision List (.edl).
    Includes Track 0 video/audio events and optional Track 1 audio events.
    """
    norm = normalize_project_payload(project)
    eff_fps = float(fps) if fps is not None else float(norm["fps"])
    clean_title = (title or norm["name"]).replace("\r", " ").replace("\n", " ").strip().upper()
    if not clean_title:
        clean_title = "TDO CUT SEQUENCE"

    lines: List[str] = [f"TITLE: {clean_title}", "FCM: NON-DROP FRAME", ""]

    track_filter = {0, 1} if include_audio_track else {0}
    events = [
        c
        for c in norm["clips"]
        if c["track_index"] in track_filter and not c["subtitle_text"]
    ]
    events.sort(key=lambda c: (c["start_time"], c["track_index"]))

    for idx, clip in enumerate(events, start=1):
        reel = _sanitize_reel_name(clip["name"])
        if clip["track_index"] == 1:
            channel = "A   "
        elif clip["muted"]:
            channel = "V   "
        else:
            channel = "B   "

        is_dissolve = (
            clip["transition_type"] not in ("", "none")
            and clip["transition_duration"] > 0.0
            and idx > 1
        )
        edit_type = (
            f"D    {max(1, int(round(clip['transition_duration'] * eff_fps))):03d}"
            if is_dissolve
            else "C       "
        )

        src_in = format_edl_timecode(clip["source_in"], eff_fps)
        src_out = format_edl_timecode(clip["source_in"] + clip["duration"] * clip["speed"], eff_fps)
        rec_in = format_edl_timecode(clip["start_time"], eff_fps)
        rec_out = format_edl_timecode(clip["start_time"] + clip["duration"], eff_fps)

        lines.append(f"{idx:03d}  {reel} {channel}  {edit_type} {src_in} {src_out} {rec_in} {rec_out}")
        lines.append(f"* FROM CLIP NAME: {clip['name']}")
        if abs(clip["speed"] - 1.0) > 1e-3:
            lines.append(f"* SPEED FACTOR: {clip['speed']:.3f}")
        if clip["file_path"]:
            lines.append(f"* SOURCE FILE: {clip['file_path']}")

    return "\n".join(lines) + "\n"


def _to_file_uri(raw_path: str, fallback_name: str) -> str:
    candidate = (raw_path or "").strip()
    if not candidate:
        return f"file:///media/{quote(fallback_name)}"
    if candidate.startswith(("http://", "https://", "file://")):
        return candidate
    norm_posix = candidate.replace("\\", "/")
    if norm_posix.startswith("//"):
        return "file:" + quote(norm_posix, safe="/:")
    if not norm_posix.startswith("/"):
        norm_posix = "/" + norm_posix
    return "file://" + quote(norm_posix, safe="/:")


def export_fcpxml_v1_10(
    project: Mapping[str, Any],
    fps: Optional[float] = None,
) -> str:
    """
    Export normalized TDO-CUT project JSON into FCPXML v1.10 (`fcpxml` v1.10).
    Track 0 clips populate the primary `<spine>` (with `<gap>` elements for empty intervals),
    while Track 1 (audio), Track 2 (titles/captions), and Track 3+ (overlays) attach cleanly as lanes.
    """
    norm = normalize_project_payload(project)
    eff_fps = float(fps) if fps is not None else float(norm["fps"])
    fd_num, fd_den = _resolve_frame_fraction(eff_fps)
    frame_duration_str = f"{fd_num}/{fd_den}s"

    width = norm["width"]
    height = norm["height"]
    fps_tag = int(round(eff_fps))
    fmt_name = f"FFVideoFormat{height}p{fps_tag}"

    root = ET.Element("fcpxml", {"version": "1.10"})
    resources = ET.SubElement(root, "resources")
    ET.SubElement(
        resources,
        "format",
        {
            "id": "r1",
            "name": fmt_name,
            "frameDuration": frame_duration_str,
            "width": str(width),
            "height": str(height),
            "colorSpace": "1-1-1 (Rec. 709)",
        },
    )

    clips = norm["clips"]
    asset_id_by_key: Dict[str, str] = {}
    res_counter = 2

    has_subtitles = any(c["subtitle_text"] for c in clips)
    title_effect_id: Optional[str] = None
    if has_subtitles:
        title_effect_id = f"r{res_counter}"
        res_counter += 1
        ET.SubElement(
            resources,
            "effect",
            {
                "id": title_effect_id,
                "name": "Basic Title",
                "uid": ".../Titles.localized/Bumper:Opener.localized/Basic Title.localized/Basic Title.moti",
            },
        )

    asset_max_dur_by_key: Dict[str, float] = {}
    for c in clips:
        if c["subtitle_text"] and not c["file_path"]:
            continue
        asset_key = c["file_path"] or c["name"] or c["id"]
        span_dur = max(
            c["source_duration"],
            c["source_in"] + c["duration"] * c["speed"],
            c["duration"],
        )
        asset_max_dur_by_key[asset_key] = max(asset_max_dur_by_key.get(asset_key, 0.0), span_dur)

    for c in clips:
        if c["subtitle_text"] and not c["file_path"]:
            continue
        asset_key = c["file_path"] or c["name"] or c["id"]
        if asset_key in asset_id_by_key:
            continue
        rid = f"r{res_counter}"
        res_counter += 1
        asset_id_by_key[asset_key] = rid
        is_audio_only = c["track_index"] == 1 or c["media_kind"] == "audio"
        src_dur = asset_max_dur_by_key.get(asset_key, max(c["duration"], 0.1))
        asset_key_for_audio = c["file_path"] or c["name"] or c["id"]
        any_unmuted_for_key = any(
            (x["file_path"] or x["name"] or x["id"]) == asset_key_for_audio and (not x["muted"] or x["track_index"] == 1)
            for x in clips
        )
        asset_attrs = {
            "id": rid,
            "name": c["name"],
            "start": "0s",
            "duration": seconds_to_rational_time(src_dur, eff_fps),
            "hasVideo": "0" if is_audio_only else "1",
            "hasAudio": "1" if any_unmuted_for_key or is_audio_only else "0",
        }
        if not is_audio_only:
            asset_attrs["format"] = "r1"
        asset_el = ET.SubElement(resources, "asset", asset_attrs)
        ET.SubElement(
            asset_el,
            "media-rep",
            {
                "kind": "original-media",
                "src": _to_file_uri(c["file_path"], Path(c["name"]).name or f"{c['id']}.mp4"),
            },
        )

    total_end = max((c["start_time"] + c["duration"] for c in clips), default=0.0)
    library = ET.SubElement(root, "library")
    event = ET.SubElement(library, "event", {"name": norm["name"]})
    proj_el = ET.SubElement(event, "project", {"name": norm["name"]})
    sequence = ET.SubElement(
        proj_el,
        "sequence",
        {
            "format": "r1",
            "duration": seconds_to_rational_time(total_end, eff_fps),
            "tcStart": "0s",
            "tcFormat": "NDF",
            "audioLayout": "stereo",
            "audioRate": "48k",
        },
    )
    spine = ET.SubElement(sequence, "spine")

    track0 = sorted([c for c in clips if c["track_index"] == 0], key=lambda c: c["start_time"])
    secondary = sorted([c for c in clips if c["track_index"] != 0], key=lambda c: (c["start_time"], c["track_index"]))

    spine_nodes: List[Tuple[float, float, ET.Element, float]] = []
    cursor = 0.0

    for idx, c in enumerate(track0):
        gap_dur = c["start_time"] - cursor
        if gap_dur > 0.02:
            gap_el = ET.SubElement(
                spine,
                "gap",
                {
                    "name": f"Gap {idx + 1}",
                    "offset": seconds_to_rational_time(cursor, eff_fps),
                    "duration": seconds_to_rational_time(gap_dur, eff_fps),
                    "start": "0s",
                },
            )
            spine_nodes.append((cursor, cursor + gap_dur, gap_el, 0.0))
            cursor = c["start_time"]

        asset_key = c["file_path"] or c["name"] or c["id"]
        ref_id = asset_id_by_key[asset_key]
        clip_el = ET.SubElement(
            spine,
            "asset-clip",
            {
                "ref": ref_id,
                "offset": seconds_to_rational_time(cursor, eff_fps),
                "name": c["name"],
                "start": seconds_to_rational_time(c["source_in"], eff_fps),
                "duration": seconds_to_rational_time(c["duration"], eff_fps),
                "tcFormat": "NDF",
            },
        )
        if abs(c["speed"] - 1.0) > 1e-3:
            src_in = max(0.0, float(c["source_in"]))
            src_span = c["duration"] * c["speed"]
            tmap = ET.SubElement(clip_el, "timeMap")
            ET.SubElement(
                tmap,
                "timept",
                {"time": "0s", "value": seconds_to_rational_time(src_in, eff_fps), "interp": "linear"},
            )
            ET.SubElement(
                tmap,
                "timept",
                {
                    "time": seconds_to_rational_time(c["duration"], eff_fps),
                    "value": seconds_to_rational_time(src_in + src_span, eff_fps),
                    "interp": "linear",
                },
            )

        spine_nodes.append((cursor, cursor + c["duration"], clip_el, c["source_in"]))
        cursor += c["duration"]

    sequence.set("duration", seconds_to_rational_time(max(total_end, cursor), eff_fps))

    if not spine_nodes and total_end > 0.0:
        gap_el = ET.SubElement(
            spine,
            "gap",
            {
                "name": "Base Gap",
                "offset": "0s",
                "duration": seconds_to_rational_time(total_end, eff_fps),
                "start": "0s",
            },
        )
        spine_nodes.append((0.0, total_end, gap_el, 0.0))

    # Attach connected clips (audio, captions/titles, overlays) to matching primary spine anchor
    for c in secondary:
        anchor_start, _, anchor_el, anchor_src_in = spine_nodes[-1]
        for s_start, s_end, s_el, s_src_in in spine_nodes:
            if s_start - 1e-3 <= c["start_time"] < s_end + 1e-3:
                anchor_start, anchor_el, anchor_src_in = s_start, s_el, s_src_in
                break

        rel_offset = max(0.0, c["start_time"] - anchor_start) + anchor_src_in
        if c["track_index"] == 1:
            lane = "-1"
        elif c["track_index"] == 2:
            lane = "1"
        else:
            lane = str(max(2, c["track_index"] - 1))

        if c["subtitle_text"] and title_effect_id is not None:
            title_el = ET.SubElement(
                anchor_el,
                "title",
                {
                    "ref": title_effect_id,
                    "lane": lane,
                    "offset": seconds_to_rational_time(rel_offset, eff_fps),
                    "name": c["name"],
                    "start": "0s",
                    "duration": seconds_to_rational_time(c["duration"], eff_fps),
                },
            )
            ts_id = f"ts_{c['id']}"
            text_el = ET.SubElement(title_el, "text")
            style_el = ET.SubElement(text_el, "text-style", {"ref": ts_id})
            style_el.text = c["subtitle_text"]
            def_el = ET.SubElement(title_el, "text-style-def", {"id": ts_id})
            ET.SubElement(
                def_el,
                "text-style",
                {
                    "font": "Helvetica",
                    "fontSize": "54",
                    "fontColor": "1 1 1 1",
                    "alignment": "center",
                },
            )
        else:
            asset_key = c["file_path"] or c["name"] or c["id"]
            ref_id = asset_id_by_key.get(asset_key)
            if ref_id:
                ET.SubElement(
                    anchor_el,
                    "asset-clip",
                    {
                        "ref": ref_id,
                        "lane": lane,
                        "offset": seconds_to_rational_time(rel_offset, eff_fps),
                        "name": c["name"],
                        "start": seconds_to_rational_time(c["source_in"], eff_fps),
                        "duration": seconds_to_rational_time(c["duration"], eff_fps),
                        "tcFormat": "NDF",
                    },
                )

    ET.indent(root, space="  ")
    xml_body = ET.tostring(root, encoding="unicode")
    return f'<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE fcpxml>\n{xml_body}\n'


def export_project_timeline(
    project: Mapping[str, Any],
    fmt: str = "edl",
    title: Optional[str] = None,
    fps: Optional[float] = None,
) -> str:
    """Unified exporter supporting 'edl' (CMX 3600) and 'fcpxml' (v1.10)."""
    key = str(fmt or "edl").strip().lower()
    if key in ("edl", "cmx3600"):
        return export_cmx3600_edl(project, title=title, fps=fps)
    if key in ("fcpxml", "fcpxml_1_10", "fcpxml110"):
        return export_fcpxml_v1_10(project, fps=fps)
    raise TimelineExportError(f"Unsupported timeline export format {fmt!r}; expected 'edl' or 'fcpxml'.")
