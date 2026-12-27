# -*- coding: utf-8 -*-
"""
TDO CUT - Headless Studio CLI Bridge
====================================
Structured JSON-stdout CLI bridge for Electron, MCP, C#, and automated workflows:
  - probe       : Inspect media streams/format via ffprobe
  - scene-cut   : Detect scene cuts (PySceneDetect if installed, else FFmpeg select='gt(scene,T)')
  - beat-detect : Detect audio beat onsets via FFmpeg PCM energy-flux analysis
  - transcribe  : Optional faster-whisper speech-to-text wrapper with JSON capability check
  - tts         : Optional edge-tts neural voice synthesis wrapper
  - render      : Headless multi-track MP4 render delegating to FFmpegRenderEngine
"""

from __future__ import annotations

import argparse
import asyncio
import base64
import importlib.util
import json
import math
import re
import shutil
import statistics
import subprocess
import sys
import tempfile
from array import array
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

_THIS_DIR = Path(__file__).resolve().parent
if str(_THIS_DIR) not in sys.path:
    sys.path.insert(0, str(_THIS_DIR))

from ffmpeg_engine import (  # noqa: E402
    ClipData,
    FFmpegRenderEngine,
    FFmpegValidationError,
    _format_srt_timestamp,
    normalize_color_space,
)


class BridgeCliError(RuntimeError):
    """Structured CLI error mapped directly to JSON error envelopes."""

    def __init__(self, code: str, message: str, details: Optional[Dict[str, Any]] = None):
        super().__init__(message)
        self.code = code
        self.message = message
        self.details = details or {}


def _ok_envelope(command: str, data: Dict[str, Any], warnings: Optional[List[str]] = None) -> Dict[str, Any]:
    return {
        "ok": True,
        "command": command,
        "data": data,
        "warnings": warnings or [],
        "error": None,
    }


def _err_envelope(
    command: str,
    code: str,
    message: str,
    details: Optional[Dict[str, Any]] = None,
    warnings: Optional[List[str]] = None,
) -> Dict[str, Any]:
    err_obj: Dict[str, Any] = {"code": code, "message": message}
    if details:
        err_obj["details"] = details
    return {
        "ok": False,
        "command": command,
        "data": None,
        "warnings": warnings or [],
        "error": err_obj,
    }


def has_python_package(module_name: str) -> bool:
    return importlib.util.find_spec(module_name) is not None


def _parse_fps_fraction(raw_rate: Optional[str]) -> Optional[float]:
    if not raw_rate or raw_rate in ("0/0", "N/A"):
        return None
    if "/" in raw_rate:
        num_s, den_s = raw_rate.split("/", 1)
        try:
            num = float(num_s)
            den = float(den_s)
            return round(num / den, 4) if den > 0 else None
        except ValueError:
            return None
    try:
        return round(float(raw_rate), 4)
    except ValueError:
        return None


def parse_ffprobe_output(raw_json: str, media_path: str) -> Dict[str, Any]:
    """Normalize ffprobe JSON output into a stable Studio schema."""
    try:
        parsed = json.loads(raw_json or "{}")
    except json.JSONDecodeError as exc:
        raise BridgeCliError("FFPROBE_PARSE_ERROR", f"Invalid ffprobe JSON output: {exc}") from exc

    fmt = parsed.get("format") or {}
    streams = parsed.get("streams") or []
    video_stream = next((s for s in streams if s.get("codec_type") == "video"), None)
    audio_stream = next((s for s in streams if s.get("codec_type") == "audio"), None)

    duration_sec = 0.0
    for cand in (
        fmt.get("duration"),
        video_stream.get("duration") if video_stream else None,
        audio_stream.get("duration") if audio_stream else None,
    ):
        if cand is not None:
            try:
                duration_sec = max(0.0, float(cand))
                break
            except (TypeError, ValueError):
                continue

    return {
        "path": str(media_path),
        "format_name": fmt.get("format_name"),
        "duration_sec": round(duration_sec, 4),
        "size_bytes": int(fmt["size"]) if str(fmt.get("size", "")).isdigit() else None,
        "bit_rate": int(fmt["bit_rate"]) if str(fmt.get("bit_rate", "")).isdigit() else None,
        "has_video": video_stream is not None,
        "has_audio": audio_stream is not None,
        "video": (
            {
                "codec": video_stream.get("codec_name"),
                "width": video_stream.get("width"),
                "height": video_stream.get("height"),
                "fps": _parse_fps_fraction(video_stream.get("r_frame_rate") or video_stream.get("avg_frame_rate")),
                "pix_fmt": video_stream.get("pix_fmt"),
                "color_space": video_stream.get("color_space"),
                "color_transfer": video_stream.get("color_transfer"),
                "color_primaries": video_stream.get("color_primaries"),
            }
            if video_stream
            else None
        ),
        "audio": (
            {
                "codec": audio_stream.get("codec_name"),
                "sample_rate": int(audio_stream["sample_rate"])
                if str(audio_stream.get("sample_rate", "")).isdigit()
                else None,
                "channels": audio_stream.get("channels"),
                "channel_layout": audio_stream.get("channel_layout"),
            }
            if audio_stream
            else None
        ),
        "stream_count": len(streams),
    }


def _probe_duration_sec(media_path: Path, ffprobe_bin: str = "ffprobe") -> Optional[float]:
    if shutil.which(ffprobe_bin) is None:
        return None
    res = subprocess.run(
        [ffprobe_bin, *FFmpegRenderEngine.build_ffprobe_args(str(media_path))],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=False,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )
    if res.returncode != 0 or not res.stdout.strip():
        return None
    try:
        info = parse_ffprobe_output(res.stdout, str(media_path))
        return float(info.get("duration_sec") or 0.0) or None
    except Exception:
        return None


_SHOWINFO_PTS_RE = re.compile(
    r"\[Parsed_showinfo[^\]]*\]\s+n:\s*\d+\b.*?\bpts_time:([0-9]+(?:\.[0-9]+)?)"
)


def build_scene_ranges(
    cut_timestamps: Sequence[float],
    total_duration_sec: Optional[float] = None,
) -> List[Dict[str, Any]]:
    """Build contiguous scene ranges [start_sec, end_sec] from sorted cut timestamps."""
    cuts = sorted({round(float(t), 4) for t in cut_timestamps if float(t) > 0.0})
    boundaries = [0.0, *cuts]
    if total_duration_sec is not None and total_duration_sec > boundaries[-1] + 1e-4:
        boundaries.append(round(float(total_duration_sec), 4))

    scenes: List[Dict[str, Any]] = []
    for idx in range(len(boundaries) - 1):
        start_t = boundaries[idx]
        end_t = boundaries[idx + 1]
        if end_t > start_t + 1e-4:
            scenes.append(
                {
                    "index": len(scenes) + 1,
                    "start_sec": round(start_t, 4),
                    "end_sec": round(end_t, 4),
                    "duration_sec": round(end_t - start_t, 4),
                }
            )
    if not scenes and total_duration_sec is not None and total_duration_sec > 0:
        scenes.append(
            {
                "index": 1,
                "start_sec": 0.0,
                "end_sec": round(float(total_duration_sec), 4),
                "duration_sec": round(float(total_duration_sec), 4),
            }
        )
    return scenes


def parse_ffmpeg_scene_showinfo(
    stderr_text: str,
    min_scene_len_sec: float = 0.5,
    total_duration_sec: Optional[float] = None,
) -> Dict[str, Any]:
    """Parse FFmpeg `select='gt(scene,T)',showinfo` stderr output into deduplicated scene cuts."""
    if min_scene_len_sec < 0 or not math.isfinite(min_scene_len_sec):
        raise BridgeCliError("INVALID_ARGUMENT", f"min_scene_len_sec must be >= 0, got {min_scene_len_sec!r}")

    raw_pts: List[float] = []
    for line in (stderr_text or "").splitlines():
        m = _SHOWINFO_PTS_RE.search(line)
        if m:
            t_sec = float(m.group(1))
            if t_sec > 0.0:
                raw_pts.append(round(t_sec, 4))

    filtered_cuts: List[float] = []
    last_t = 0.0
    for t_sec in sorted(raw_pts):
        if t_sec - last_t >= min_scene_len_sec - 1e-6:
            filtered_cuts.append(t_sec)
            last_t = t_sec

    scenes = build_scene_ranges(filtered_cuts, total_duration_sec=total_duration_sec)
    return {
        "cut_timestamps_sec": filtered_cuts,
        "scenes": scenes,
        "scene_count": len(scenes) if scenes else (len(filtered_cuts) + 1),
    }


def detect_beats_from_pcm_s16le(
    pcm_bytes: bytes,
    sample_rate: int = 22050,
    sensitivity: float = 1.35,
    min_interval_sec: float = 0.25,
    min_bpm: float = 60.0,
    max_bpm: float = 180.0,
) -> Dict[str, Any]:
    """
    Pure-Python energy-flux beat/onset detector operating on mono 16-bit signed LE PCM.
    Designed to consume FFmpeg `pipe:1` s16le output with zero external DSP dependencies.
    """
    if sample_rate <= 0:
        raise BridgeCliError("INVALID_ARGUMENT", f"sample_rate must be > 0, got {sample_rate!r}")
    if sensitivity <= 0.5 or not math.isfinite(sensitivity):
        raise BridgeCliError("INVALID_ARGUMENT", f"sensitivity must be > 0.5, got {sensitivity!r}")
    if min_interval_sec < 0.05 or not math.isfinite(min_interval_sec):
        raise BridgeCliError("INVALID_ARGUMENT", f"min_interval_sec must be >= 0.05, got {min_interval_sec!r}")
    if not math.isfinite(min_bpm) or not math.isfinite(max_bpm) or min_bpm <= 0 or max_bpm <= min_bpm:
        raise BridgeCliError("INVALID_ARGUMENT", f"Invalid BPM range [{min_bpm}, {max_bpm}].")

    even_len = len(pcm_bytes) - (len(pcm_bytes) % 2)
    if even_len == 0:
        return {
            "engine": "ffmpeg-pcm-energy-flux",
            "sample_rate": sample_rate,
            "duration_sec": 0.0,
            "estimated_bpm": 0.0,
            "beat_count": 0,
            "beats": [],
            "beat_timestamps_sec": [],
        }

    samples = array("h")
    samples.frombytes(pcm_bytes[:even_len])
    if sys.byteorder != "little":
        samples.byteswap()

    n_samples = len(samples)
    duration_sec = round(n_samples / float(sample_rate), 4)
    win_size = max(256, int(round(sample_rate * 0.046)))  # ~46ms window
    hop_size = max(128, win_size // 2)                    # ~23ms hop

    if n_samples < hop_size:
        return {
            "engine": "ffmpeg-pcm-energy-flux",
            "sample_rate": sample_rate,
            "duration_sec": duration_sec,
            "estimated_bpm": 0.0,
            "beat_count": 0,
            "beats": [],
            "beat_timestamps_sec": [],
        }

    norm_denom = 32768.0 * 32768.0
    energies: List[float] = []
    for start in range(0, max(1, n_samples - win_size + 1), hop_size):
        end = min(n_samples, start + win_size)
        acc = 0.0
        for s in samples[start:end]:
            acc += float(s) * float(s)
        mean_sq = acc / float(max(1, end - start)) / norm_denom
        energies.append(math.log1p(1000.0 * mean_sq))

    if len(energies) < 3:
        return {
            "engine": "ffmpeg-pcm-energy-flux",
            "sample_rate": sample_rate,
            "duration_sec": duration_sec,
            "estimated_bpm": 0.0,
            "beat_count": 0,
            "beats": [],
            "beat_timestamps_sec": [],
        }

    flux: List[float] = [max(0.0, energies[0])]
    for idx in range(1, len(energies)):
        flux.append(max(0.0, energies[idx] - energies[idx - 1]))

    half_win = max(4, int(round(0.28 * sample_rate / hop_size)))
    noise_floor = 0.02
    beats: List[Dict[str, float]] = []
    last_beat_t = -min_interval_sec

    for idx in range(1, len(flux) - 1):
        cur = flux[idx]
        if cur < flux[idx - 1] or cur < flux[idx + 1]:
            continue
        lo = max(0, idx - half_win)
        hi = min(len(flux), idx + half_win + 1)
        local_mean = sum(flux[lo:hi]) / float(max(1, hi - lo))
        thresh = local_mean * sensitivity + noise_floor
        if cur <= thresh:
            continue
        t_sec = round((idx * hop_size) / float(sample_rate), 3)
        if t_sec - last_beat_t < min_interval_sec - 1e-6:
            continue
        strength = round(min(10.0, cur / max(1e-6, thresh)), 3)
        beats.append({"time_sec": t_sec, "strength": strength})
        last_beat_t = t_sec

    estimated_bpm = 0.0
    if len(beats) >= 2:
        intervals = [
            beats[i]["time_sec"] - beats[i - 1]["time_sec"]
            for i in range(1, len(beats))
            if beats[i]["time_sec"] > beats[i - 1]["time_sec"]
        ]
        if intervals:
            med_ioi = statistics.median(intervals)
            if med_ioi > 0:
                bpm = 60.0 / med_ioi
                while bpm < min_bpm and bpm > 0:
                    bpm *= 2.0
                while bpm > max_bpm:
                    bpm /= 2.0
                estimated_bpm = round(bpm, 1)

    return {
        "engine": "ffmpeg-pcm-energy-flux",
        "sample_rate": sample_rate,
        "duration_sec": duration_sec,
        "estimated_bpm": estimated_bpm,
        "beat_count": len(beats),
        "beats": beats,
        "beat_timestamps_sec": [b["time_sec"] for b in beats],
    }


def _require_existing_file(path_str: str) -> Path:
    p = Path(path_str)
    if not p.exists() or not p.is_file():
        raise BridgeCliError("FILE_NOT_FOUND", f"Media file does not exist: {path_str}")
    return p


def _handle_probe(args: argparse.Namespace) -> Tuple[Dict[str, Any], List[str]]:
    media = _require_existing_file(args.media_path)
    if shutil.which(args.ffprobe_bin) is None:
        raise BridgeCliError("MISSING_FFPROBE", f"ffprobe binary not found: {args.ffprobe_bin}")

    res = subprocess.run(
        [args.ffprobe_bin, *FFmpegRenderEngine.build_ffprobe_args(str(media))],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=False,
    )
    if res.returncode != 0:
        raise BridgeCliError(
            "FFPROBE_FAILED",
            f"ffprobe exited with code {res.returncode}: {(res.stderr or '').strip()}",
        )
    return parse_ffprobe_output(res.stdout, str(media)), []


def _handle_scene_cut(args: argparse.Namespace) -> Tuple[Dict[str, Any], List[str]]:
    media = _require_existing_file(args.media_path)
    threshold = float(args.threshold)
    min_scene_len = float(args.min_scene_len)
    if not math.isfinite(threshold) or not (0.0 < threshold < 1.0):
        raise BridgeCliError("INVALID_ARGUMENT", f"threshold must be in (0, 1), got {threshold!r}")
    if not math.isfinite(min_scene_len) or min_scene_len < 0.0:
        raise BridgeCliError("INVALID_ARGUMENT", f"min_scene_len must be >= 0, got {min_scene_len!r}")

    warnings: List[str] = []
    total_dur = _probe_duration_sec(media, ffprobe_bin=args.ffprobe_bin)

    use_pyscenedetect = (not args.prefer_ffmpeg) and has_python_package("scenedetect")
    if use_pyscenedetect:
        try:
            from scenedetect import ContentDetector, SceneManager, open_video  # type: ignore

            video = open_video(str(media))
            scene_manager = SceneManager()
            fps = float(getattr(video, "frame_rate", 30.0) or 30.0)
            min_frames = max(1, int(round(min_scene_len * fps)))
            scene_manager.add_detector(
                ContentDetector(threshold=max(5.0, min(80.0, threshold * 80.0)), min_scene_len=min_frames)
            )
            scene_manager.detect_scenes(video=video, show_progress=False)
            scene_list = scene_manager.get_scene_list()
            cuts = [round(s[0].get_seconds(), 4) for s in scene_list[1:] if s[0].get_seconds() > 0]
            scenes = build_scene_ranges(cuts, total_duration_sec=total_dur)
            return (
                {
                    "engine": "pyscenedetect",
                    "path": str(media),
                    "threshold": threshold,
                    "min_scene_len_sec": min_scene_len,
                    "cut_timestamps_sec": cuts,
                    "scenes": scenes,
                    "scene_count": len(scenes) if scenes else len(cuts) + 1,
                },
                warnings,
            )
        except Exception as exc:
            warnings.append(f"PySceneDetect fallback to ffmpeg-select: {exc}")

    if shutil.which(args.ffmpeg_bin) is None:
        raise BridgeCliError("MISSING_FFMPEG", f"ffmpeg binary not found: {args.ffmpeg_bin}")

    cmd = [
        args.ffmpeg_bin,
        "-hide_banner",
        "-nostats",
        "-i",
        str(media),
        "-vf",
        f"select='gt(scene,{threshold:.4f})',showinfo",
        "-f",
        "null",
        "-",
    ]
    res = subprocess.run(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=False,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )
    if res.returncode != 0:
        raise BridgeCliError(
            "FFMPEG_SCENE_CUT_FAILED",
            f"ffmpeg scene detection failed ({res.returncode}): {(res.stderr or '').strip()[-400:]}",
        )

    parsed = parse_ffmpeg_scene_showinfo(
        res.stderr or "",
        min_scene_len_sec=min_scene_len,
        total_duration_sec=total_dur,
    )
    return (
        {
            "engine": "ffmpeg-select",
            "path": str(media),
            "threshold": threshold,
            "min_scene_len_sec": min_scene_len,
            **parsed,
        },
        warnings,
    )


def _handle_beat_detect(args: argparse.Namespace) -> Tuple[Dict[str, Any], List[str]]:
    media = _require_existing_file(args.media_path)
    if shutil.which(args.ffmpeg_bin) is None:
        raise BridgeCliError("MISSING_FFMPEG", f"ffmpeg binary not found: {args.ffmpeg_bin}")

    sample_rate = 22050
    cmd = [
        args.ffmpeg_bin,
        "-v",
        "error",
        "-i",
        str(media),
        "-vn",
        "-ac",
        "1",
        "-ar",
        str(sample_rate),
        "-f",
        "s16le",
        "pipe:1",
    ]
    res = subprocess.run(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        check=False,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )
    if res.returncode != 0:
        raise BridgeCliError(
            "FFMPEG_BEAT_DETECT_FAILED",
            f"ffmpeg audio decode failed ({res.returncode}): {res.stderr.decode('utf-8', errors='replace').strip()}",
        )

    result = detect_beats_from_pcm_s16le(
        res.stdout,
        sample_rate=sample_rate,
        sensitivity=float(args.sensitivity),
        min_interval_sec=float(args.min_interval),
        min_bpm=float(args.min_bpm),
        max_bpm=float(args.max_bpm),
    )
    result["path"] = str(media)
    return result, []


_SILENCE_START_RE = re.compile(r"silence_start:\s*([0-9]+(?:\.[0-9]+)?)")
_SILENCE_END_RE = re.compile(r"silence_end:\s*([0-9]+(?:\.[0-9]+)?)\s*\|\s*silence_duration:\s*([0-9]+(?:\.[0-9]+)?)")


def build_keep_ranges_from_silences(
    silences: List[Dict[str, float]],
    total_duration_sec: Optional[float] = None,
    min_keep_sec: float = 0.25,
) -> List[Dict[str, float]]:
    """Invert silence intervals into speech/action keep intervals."""
    dur = float(total_duration_sec or 0.0)
    if dur <= 0.0:
        for s in silences:
            dur = max(dur, float(s.get("end_sec", 0.0)))
    if dur <= 0.0:
        return []

    cursor = 0.0
    keep: List[Dict[str, float]] = []
    for seg in sorted(silences, key=lambda x: x["start_sec"]):
        s_start = max(0.0, float(seg["start_sec"]))
        s_end = min(dur, float(seg["end_sec"]))
        if s_start - cursor >= min_keep_sec:
            keep.append(
                {
                    "start_sec": round(cursor, 4),
                    "end_sec": round(s_start, 4),
                    "duration_sec": round(s_start - cursor, 4),
                }
            )
        cursor = max(cursor, s_end)

    if dur - cursor >= min_keep_sec:
        keep.append(
            {
                "start_sec": round(cursor, 4),
                "end_sec": round(dur, 4),
                "duration_sec": round(dur - cursor, 4),
            }
        )
    return keep


def parse_ffmpeg_silencedetect(
    stderr_text: str,
    total_duration_sec: Optional[float] = None,
    min_keep_sec: float = 0.25,
) -> Dict[str, Any]:
    """Parse FFmpeg silencedetect stderr lines into silence and keep segments."""
    silences: List[Dict[str, float]] = []
    open_start: Optional[float] = None

    for line in (stderr_text or "").splitlines():
        m_start = _SILENCE_START_RE.search(line)
        if m_start:
            open_start = max(0.0, float(m_start.group(1)))
            continue
        m_end = _SILENCE_END_RE.search(line)
        if m_end:
            end_sec = max(0.0, float(m_end.group(1)))
            dur_sec = max(0.0, float(m_end.group(2)))
            start_sec = open_start if open_start is not None else max(0.0, end_sec - dur_sec)
            if end_sec > start_sec + 1e-4:
                silences.append(
                    {
                        "start_sec": round(start_sec, 4),
                        "end_sec": round(end_sec, 4),
                        "duration_sec": round(end_sec - start_sec, 4),
                    }
                )
            open_start = None

    if open_start is not None and total_duration_sec is not None and total_duration_sec > open_start + 0.05:
        silences.append(
            {
                "start_sec": round(open_start, 4),
                "end_sec": round(float(total_duration_sec), 4),
                "duration_sec": round(float(total_duration_sec) - open_start, 4),
            }
        )

    keep_segments = build_keep_ranges_from_silences(
        silences,
        total_duration_sec=total_duration_sec,
        min_keep_sec=min_keep_sec,
    )
    total_silence = round(sum(s["duration_sec"] for s in silences), 4)
    return {
        "silence_segments": silences,
        "keep_segments": keep_segments,
        "silence_count": len(silences),
        "total_silence_sec": total_silence,
        "total_duration_sec": round(float(total_duration_sec or 0.0), 4),
    }


def _detect_gpu_encoders(ffmpeg_bin: str) -> Dict[str, Any]:
    known_hw = [
        "h264_nvenc",
        "hevc_nvenc",
        "av1_nvenc",
        "h264_qsv",
        "hevc_qsv",
        "av1_qsv",
        "h264_amf",
        "hevc_amf",
        "av1_amf",
    ]
    found: List[str] = []
    if shutil.which(ffmpeg_bin) is not None:
        res = subprocess.run(
            [ffmpeg_bin, "-hide_banner", "-encoders"],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            errors="replace",
            check=False,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        out = (res.stdout or "") + "\n" + (res.stderr or "")
        for enc in known_hw:
            if re.search(rf"\b{re.escape(enc)}\b", out):
                found.append(enc)

    nvidia_gpu_name = ""
    if shutil.which("nvidia-smi") is not None:
        try:
            smi = subprocess.run(
                ["nvidia-smi", "--query-gpu=name", "--format=csv,noheader"],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=3,
                check=False,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
            if smi.returncode == 0 and smi.stdout.strip():
                nvidia_gpu_name = smi.stdout.strip().splitlines()[0].strip()
        except Exception:
            nvidia_gpu_name = ""

    preferred_h264 = (
        "h264_nvenc"
        if ("h264_nvenc" in found and nvidia_gpu_name)
        else next((e for e in ("h264_nvenc", "h264_qsv", "h264_amf") if e in found), "libx264")
    )
    preferred_hevc = (
        "hevc_nvenc"
        if ("hevc_nvenc" in found and nvidia_gpu_name)
        else next((e for e in ("hevc_nvenc", "hevc_qsv", "hevc_amf") if e in found), "libx265")
    )
    return {
        "encoders": found,
        "nvidia_gpu": nvidia_gpu_name or None,
        "cuda_ready": bool(nvidia_gpu_name),
        "preferred_h264": preferred_h264,
        "preferred_hevc": preferred_hevc,
    }


def _handle_capabilities(args: argparse.Namespace) -> Tuple[Dict[str, Any], List[str]]:
    ffmpeg_ok = shutil.which(args.ffmpeg_bin) is not None
    ffprobe_ok = shutil.which(args.ffprobe_bin) is not None
    gpu = _detect_gpu_encoders(args.ffmpeg_bin) if ffmpeg_ok else {
        "encoders": [],
        "nvidia_gpu": None,
        "cuda_ready": False,
        "preferred_h264": "libx264",
        "preferred_hevc": "libx265",
    }
    packages = {
        pkg: has_python_package(pkg)
        for pkg in (
            "faster_whisper",
            "scenedetect",
            "edge_tts",
            "numpy",
            "cv2",
            "torch",
            "rembg",
            "PyQt6",
            "yt_dlp",
        )
    }
    return (
        {
            "python_version": sys.version.split()[0],
            "python_executable": sys.executable,
            "ffmpeg_available": ffmpeg_ok,
            "ffprobe_available": ffprobe_ok,
            "gpu": gpu,
            "packages": packages,
        },
        [],
    )


def _handle_silence_detect(args: argparse.Namespace) -> Tuple[Dict[str, Any], List[str]]:
    media = _require_existing_file(args.media_path)
    if shutil.which(args.ffmpeg_bin) is None:
        raise BridgeCliError("MISSING_FFMPEG", f"ffmpeg binary not found: {args.ffmpeg_bin}")

    noise_db = float(args.noise_db)
    min_silence_sec = float(args.min_silence_sec)
    min_keep_sec = float(args.min_keep_sec)
    if not math.isfinite(noise_db) or not (-90.0 <= noise_db <= -5.0):
        raise BridgeCliError("INVALID_ARGUMENT", f"noise_db must be in [-90, -5], got {noise_db!r}")
    if not math.isfinite(min_silence_sec) or min_silence_sec < 0.05:
        raise BridgeCliError("INVALID_ARGUMENT", f"min_silence_sec must be >= 0.05, got {min_silence_sec!r}")

    total_dur = _probe_duration_sec(media, ffprobe_bin=args.ffprobe_bin)
    cmd = [
        args.ffmpeg_bin,
        "-hide_banner",
        "-nostats",
        "-i",
        str(media),
        "-vn",
        "-af",
        f"silencedetect=noise={noise_db:.1f}dB:d={min_silence_sec:.2f}",
        "-f",
        "null",
        "-",
    ]
    res = subprocess.run(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=False,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )
    if res.returncode != 0:
        raise BridgeCliError(
            "FFMPEG_SILENCE_DETECT_FAILED",
            f"ffmpeg silencedetect failed ({res.returncode}): {(res.stderr or '').strip()[-400:]}",
        )
    parsed = parse_ffmpeg_silencedetect(
        res.stderr or "",
        total_duration_sec=total_dur,
        min_keep_sec=min_keep_sec,
    )
    eff_total = float(parsed.get("total_duration_sec") or 0.0)
    eff_silence = float(parsed.get("total_silence_sec") or 0.0)
    speech_ratio = round(max(0.0, min(1.0, (eff_total - eff_silence) / eff_total)), 4) if eff_total > 0 else 1.0
    keep_count = len(parsed.get("keep_segments") or [])
    return (
        {
            "engine": "ffmpeg-silencedetect",
            "path": str(media),
            "noise_db": noise_db,
            "min_silence_sec": min_silence_sec,
            "speech_ratio": speech_ratio,
            "suggested_cut_count": max(0, keep_count - 1),
            **parsed,
        },
        [],
    )


def build_contact_sheet_timestamps(
    total_duration_sec: float,
    cols: int = 4,
    rows: int = 3,
) -> List[float]:
    """Compute evenly spaced representative frame timestamps for a contact-sheet grid."""
    total_frames = max(1, int(cols) * int(rows))
    dur = max(0.0, float(total_duration_sec))
    if dur <= 0.0:
        return [0.0]
    step = dur / float(total_frames)
    return [round(min(max(0.0, dur - 0.05), (i + 0.5) * step), 3) for i in range(total_frames)]


def _handle_contact_sheet(args: argparse.Namespace) -> Tuple[Dict[str, Any], List[str]]:
    media = _require_existing_file(args.media_path)
    if shutil.which(args.ffmpeg_bin) is None:
        raise BridgeCliError("MISSING_FFMPEG", f"ffmpeg binary not found: {args.ffmpeg_bin}")

    cols = max(1, min(8, int(args.cols)))
    rows = max(1, min(8, int(args.rows)))
    tile_width = max(120, min(640, int(args.tile_width)))
    total_dur = _probe_duration_sec(media, ffprobe_bin=args.ffprobe_bin) or 10.0
    frame_count = cols * rows
    sample_fps = max(0.0005, float(frame_count) / max(0.25, total_dur))
    timestamps = build_contact_sheet_timestamps(total_dur, cols=cols, rows=rows)

    tmp_cleanup: Optional[Path] = None
    if args.output:
        out_path = Path(args.output)
        out_path.parent.mkdir(parents=True, exist_ok=True)
    else:
        tf = tempfile.NamedTemporaryFile(prefix="tdocut_sheet_", suffix=".jpg", delete=False)
        tf.close()
        out_path = Path(tf.name)
        tmp_cleanup = out_path

    try:
        vf_expr = (
            f"fps={sample_fps:.5f},"
            f"scale={tile_width}:-2:force_original_aspect_ratio=decrease,"
            f"pad={tile_width}:ceil(ih/2)*2:(ow-iw)/2:(oh-ih)/2:black,"
            f"tile={cols}x{rows}:margin=4:padding=4:color=0x111318"
        )
        cmd = [
            args.ffmpeg_bin,
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            str(media),
            "-vf",
            vf_expr,
            "-frames:v",
            "1",
            "-q:v",
            "5",
            str(out_path),
        ]
        res = subprocess.run(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        encoding="utf-8",
        errors="replace",
            check=False,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        if res.returncode != 0 or not out_path.exists() or out_path.stat().st_size == 0:
            raise BridgeCliError(
                "FFMPEG_CONTACT_SHEET_FAILED",
                f"ffmpeg contact-sheet failed ({res.returncode}): {(res.stderr or '').strip()[-400:]}",
            )

        payload: Dict[str, Any] = {
            "engine": "ffmpeg-tile-contact-sheet",
            "path": str(media),
            "cols": cols,
            "rows": rows,
            "tile_width": tile_width,
            "total_duration_sec": round(total_dur, 4),
            "frame_timestamps_sec": timestamps,
            "size_bytes": out_path.stat().st_size,
        }
        if args.embed_base64:
            raw_bytes = out_path.read_bytes()
            payload["data_url"] = "data:image/jpeg;base64," + base64.b64encode(raw_bytes).decode("ascii")
        else:
            payload["output_path"] = str(out_path.resolve())
            tmp_cleanup = None
        return payload, []
    finally:
        if tmp_cleanup is not None:
            try:
                tmp_cleanup.unlink(missing_ok=True)
            except OSError:
                pass


_CJK_CHAR_RE = re.compile(r"[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]")


def _is_cjk_text(text: str) -> bool:
    if not text:
        return False
    cjk_count = len(_CJK_CHAR_RE.findall(text))
    return cjk_count > 0 and cjk_count * 2 >= len(text.replace(" ", ""))


def split_faster_whisper_words_into_cues(
    words: Sequence[Dict[str, Any]],
    max_latin_words: int = 8,
    max_cjk_chars: int = 14,
    pause_break_sec: float = 0.42,
    max_cue_duration_sec: float = 4.2,
) -> List[Dict[str, Any]]:
    """
    Group word-level faster-whisper timestamps into crisp, readable subtitle cues
    that end tightly on the final spoken word (never dragging across trailing silence).
    """
    cleaned_words: List[Dict[str, Any]] = []
    for w in words:
        tok = str(w.get("word") or "")
        if not tok.strip():
            continue
        start = max(0.0, float(w.get("start", 0.0)))
        end = max(start + 0.04, float(w.get("end", start + 0.12)))
        cleaned_words.append({"word": tok, "start": start, "end": end})

    if not cleaned_words:
        return []

    cues: List[Dict[str, Any]] = []
    bucket: List[Dict[str, Any]] = []

    def _flush() -> None:
        if not bucket:
            return
        raw_text = "".join(
            (item["word"] if idx == 0 or item["word"].startswith((" ", "\t")) or bucket[idx - 1]["word"].endswith((" ", "\t")) else " " + item["word"])
            for idx, item in enumerate(bucket)
        )
        text = re.sub(r"\s+", " ", raw_text).strip()
        if not text:
            bucket.clear()
            return
        start_t = round(float(bucket[0]["start"]), 3)
        end_t = round(max(start_t + 0.18, float(bucket[-1]["end"])), 3)
        cues.append(
            {
                "id": len(cues) + 1,
                "start_sec": start_t,
                "end_sec": end_t,
                "text": text,
                "words": [
                    {
                        "word": item["word"].strip(),
                        "start": round(float(item["start"]), 3),
                        "end": round(float(item["end"]), 3),
                    }
                    for item in bucket
                    if item["word"].strip()
                ],
            }
        )
        bucket.clear()

    for idx, item in enumerate(cleaned_words):
        if bucket:
            prev = bucket[-1]
            gap = item["start"] - prev["end"]
            cur_text = "".join(b["word"] for b in bucket).strip()
            cur_is_cjk = _is_cjk_text(cur_text)
            cur_span = item["end"] - bucket[0]["start"]
            prev_tok = prev["word"].strip()
            ends_sentence = bool(re.search(r"[.!?。！？…]$", prev_tok))
            ends_clause = bool(re.search(r"[,;:,，；：、]$", prev_tok))
            over_unit_limit = (
                len(re.sub(r"\s+", "", cur_text)) >= max_cjk_chars
                if cur_is_cjk
                else len(cur_text.split()) >= max_latin_words
            )
            min_clause_units = (
                len(re.sub(r"\s+", "", cur_text)) >= 6
                if cur_is_cjk
                else len(cur_text.split()) >= 4
            )
            if (
                gap >= pause_break_sec
                or ends_sentence
                or (ends_clause and min_clause_units)
                or over_unit_limit
                or cur_span >= max_cue_duration_sec
            ):
                _flush()
        bucket.append(item)
        if idx == len(cleaned_words) - 1:
            _flush()

    return cues


def _handle_transcribe(args: argparse.Namespace) -> Tuple[Dict[str, Any], List[str]]:
    available = has_python_package("faster_whisper")
    req_device = (args.device or "auto").strip().lower()
    resolved_device = req_device
    if req_device == "auto":
        cuda_ok = False
        if has_python_package("torch"):
            try:
                import torch  # type: ignore

                cuda_ok = bool(torch.cuda.is_available())
            except Exception:
                cuda_ok = False
        resolved_device = "cuda" if cuda_ok else "cpu"
    resolved_compute = (args.compute_type or "auto").strip().lower()
    if resolved_compute == "auto":
        resolved_compute = "float16" if resolved_device == "cuda" else "int8"

    if args.check_only:
        return (
            {
                "available": available,
                "package": "faster-whisper",
                "engine": "faster-whisper",
                "model": args.model,
                "device": resolved_device,
                "compute_type": resolved_compute,
            },
            [],
        )

    if not available:
        raise BridgeCliError(
            "MISSING_DEPENDENCY",
            "Optional package 'faster-whisper' is not installed. Install with: pip install faster-whisper",
            details={"available": False, "package": "faster-whisper"},
        )

    media = _require_existing_file(args.media_path)
    from faster_whisper import WhisperModel  # type: ignore

    try:
        model = WhisperModel(args.model, device=resolved_device, compute_type=resolved_compute)
    except Exception:
        if resolved_device != "cpu":
            resolved_device = "cpu"
            resolved_compute = "int8"
            model = WhisperModel(args.model, device="cpu", compute_type="int8")
        else:
            raise

    lang = None if args.language == "auto" else args.language
    transcribe_kwargs: Dict[str, Any] = {
        "language": lang,
        "beam_size": 5,
        "best_of": 5,
        "temperature": (0.0, 0.2, 0.4),
        "condition_on_previous_text": False,
        "no_speech_threshold": 0.6,
        "log_prob_threshold": -1.0,
        "compression_ratio_threshold": 2.2,
        "word_timestamps": True,
        "hallucination_silence_threshold": 0.6,
        "vad_filter": True,
        "vad_parameters": {
            "threshold": 0.35,
            "min_silence_duration_ms": 400,
            "speech_pad_ms": 200,
        },
    }
    try:
        raw_segments, info = model.transcribe(str(media), **transcribe_kwargs)
    except TypeError:
        try:
            raw_segments, info = model.transcribe(
                str(media),
                language=lang,
                word_timestamps=True,
                condition_on_previous_text=False,
                vad_filter=True,
                vad_parameters={"min_silence_duration_ms": 400, "speech_pad_ms": 200},
            )
        except TypeError:
            raw_segments, info = model.transcribe(str(media), language=lang)

    segments: List[Dict[str, Any]] = []
    collected_words: List[Dict[str, Any]] = []
    fallback_segments: List[Dict[str, Any]] = []

    for seg in raw_segments:
        txt = (seg.text or "").strip()
        if not txt:
            continue
        seg_words = getattr(seg, "words", None) or []
        parsed_words: List[Dict[str, Any]] = []
        for w in seg_words:
            w_txt = getattr(w, "word", "") or ""
            if not str(w_txt).strip():
                continue
            w_start = getattr(w, "start", None)
            w_end = getattr(w, "end", None)
            if w_start is None or w_end is None:
                continue
            parsed_words.append(
                {
                    "word": str(w_txt),
                    "start": float(w_start),
                    "end": float(w_end),
                }
            )
        if parsed_words:
            collected_words.extend(parsed_words)
        fallback_segments.append(
            {
                "id": len(fallback_segments) + 1,
                "start_sec": round(float(seg.start), 3),
                "end_sec": round(float(seg.end), 3),
                "text": txt,
            }
        )

    if collected_words:
        segments = split_faster_whisper_words_into_cues(collected_words)
    else:
        segments = fallback_segments

    srt_lines: List[str] = []
    for idx, seg_obj in enumerate(segments, start=1):
        srt_lines.append(
            f"{idx}\n{_format_srt_timestamp(float(seg_obj['start_sec']))} --> {_format_srt_timestamp(float(seg_obj['end_sec']))}\n{seg_obj['text']}\n"
        )

    return (
        {
            "engine": "faster-whisper",
            "path": str(media),
            "model": args.model,
            "device": resolved_device,
            "compute_type": resolved_compute,
            "language": getattr(info, "language", lang or "auto"),
            "word_timestamps": bool(collected_words),
            "segment_count": len(segments),
            "segments": segments,
            "srt": "\n".join(srt_lines),
        },
        [],
    )


async def _synthesize_edge_tts(text: str, voice: str, rate: str, pitch: str, out_path: Path) -> None:
    import edge_tts  # type: ignore

    communicate = edge_tts.Communicate(text=text, voice=voice, rate=rate, pitch=pitch)
    await communicate.save(str(out_path))


def _handle_tts(args: argparse.Namespace) -> Tuple[Dict[str, Any], List[str]]:
    available = has_python_package("edge_tts")
    if args.check_only:
        return (
            {
                "available": available,
                "package": "edge-tts",
                "engine": "edge-tts",
                "default_voice": args.voice,
            },
            [],
        )

    if not available:
        raise BridgeCliError(
            "MISSING_DEPENDENCY",
            "Optional package 'edge-tts' is not installed. Install with: pip install edge-tts",
            details={"available": False, "package": "edge-tts"},
        )

    text = (args.text or "").strip()
    if not text:
        raise BridgeCliError("INVALID_ARGUMENT", "TTS requires non-empty --text.")
    if not args.output:
        raise BridgeCliError("INVALID_ARGUMENT", "TTS requires --output file path.")

    out_path = Path(args.output)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    try:
        asyncio.run(_synthesize_edge_tts(text, args.voice, args.rate, args.pitch, out_path))
    except Exception as exc:
        raise BridgeCliError("TTS_SYNTHESIS_FAILED", f"edge-tts failed: {exc}") from exc

    if not out_path.exists() or out_path.stat().st_size == 0:
        raise BridgeCliError("TTS_EMPTY_OUTPUT", f"edge-tts produced empty output at {out_path}")

    return (
        {
            "engine": "edge-tts",
            "output_path": str(out_path.resolve()),
            "voice": args.voice,
            "rate": args.rate,
            "pitch": args.pitch,
            "bytes": out_path.stat().st_size,
        },
        [],
    )


def _dict_to_clip(item: Dict[str, Any], idx: int) -> ClipData:
    if not isinstance(item, dict):
        raise BridgeCliError("INVALID_CLIP_SPEC", f"Clip entry #{idx} must be a JSON object.")

    def _pick(snake_k: str, camel_k: str, default_val: Any) -> Any:
        if snake_k in item and item.get(snake_k) is not None:
            return item.get(snake_k)
        if camel_k in item and item.get(camel_k) is not None:
            return item.get(camel_k)
        return default_val

    clip_id = str(_pick("clip_id", "id", f"clip_{idx}") or f"clip_{idx}")
    name = str(item.get("name") or f"Clip_{idx}")
    file_path = str(_pick("file_path", "filePath", "") or "")
    track_index = int(round(float(_pick("track_index", "trackIndex", 0))))
    start_time = float(_pick("start_time", "startTime", 0.0))
    raw_dur = item.get("duration")
    duration = float(raw_dur if raw_dur is not None else 3.0)
    source_in = float(_pick("source_in", "sourceIn", 0.0))
    raw_speed = item.get("speed")
    speed = float(raw_speed if raw_speed is not None else 1.0)
    raw_vol = item.get("volume")
    volume = int(round(float(raw_vol if raw_vol is not None else 100)))
    clip = ClipData(
        clip_id=clip_id,
        name=name,
        file_path=file_path,
        track_index=track_index,
        start_time=start_time,
        duration=duration,
        source_in=source_in,
        speed=speed,
        volume=volume,
        flip_h=bool(_pick("flip_h", "flipH", False)),
        flip_v=bool(_pick("flip_v", "flipV", False)),
        rotation=float(item.get("rotation") if item.get("rotation") is not None else 0.0),
        crop_ratio=float(_pick("crop_ratio", "cropRatio", 1.0)),
        brightness=float(item.get("brightness") if item.get("brightness") is not None else 0.0),
        contrast=float(item.get("contrast") if item.get("contrast") is not None else 0.0),
        saturation=float(item.get("saturation") if item.get("saturation") is not None else 0.0),
        muted=bool(item.get("muted") if item.get("muted") is not None else False),
        subtitle_text=str(_pick("subtitle_text", "subtitleText", "") or ""),
        color_hex=str(_pick("color_hex", "colorHex", "#1B7A6E") or "#1B7A6E"),
    )
    for snake_k, camel_k in (
        ("eq_low_db", "eqLowDb"),
        ("eq_mid_db", "eqMidDb"),
        ("eq_high_db", "eqHighDb"),
        ("fade_in", "fadeIn"),
        ("fade_out", "fadeOut"),
    ):
        if snake_k in item or camel_k in item:
            raw_v = item.get(snake_k) if item.get(snake_k) is not None else item.get(camel_k)
            if raw_v is not None:
                setattr(clip, snake_k, float(raw_v))
    if "stabilize_level" in item or "stabilizeLevel" in item:
        setattr(clip, "stabilize_level", str(item.get("stabilize_level", item.get("stabilizeLevel", "none"))))
    return clip


def _handle_render(args: argparse.Namespace) -> Tuple[Dict[str, Any], List[str]]:
    raw_spec: str
    if args.spec_json:
        raw_spec = args.spec_json
    elif args.spec:
        spec_path = _require_existing_file(args.spec)
        raw_spec = spec_path.read_text(encoding="utf-8-sig")
    else:
        raise BridgeCliError("INVALID_ARGUMENT", "render requires --spec <file.json> or --spec-json <json>.")

    try:
        spec = json.loads(raw_spec)
    except json.JSONDecodeError as exc:
        raise BridgeCliError("INVALID_JSON", f"Failed to parse render spec JSON: {exc}") from exc

    if not isinstance(spec, dict) or not isinstance(spec.get("clips"), list):
        raise BridgeCliError("INVALID_RENDER_SPEC", "Render spec JSON must be an object containing a 'clips' array.")

    clips = [_dict_to_clip(c, idx) for idx, c in enumerate(spec["clips"])]
    output_mp4 = Path(args.output or spec.get("output_mp4") or spec.get("outputMp4") or "output.mp4")
    aspect_ratio = str(args.aspect_ratio or spec.get("aspect_ratio") or spec.get("aspectRatio") or "16:9")
    gpu_encoder = str(args.gpu_encoder or spec.get("gpu_encoder") or spec.get("gpuEncoder") or "libx264")
    color_space_raw = args.color_space or spec.get("color_space") or spec.get("colorSpace")
    color_space = normalize_color_space(color_space_raw) if color_space_raw else None
    raw_spoof = spec.get("spoof_iphone_meta", spec.get("spoofIphoneMeta", True))
    raw_noise = spec.get("inject_micro_noise", spec.get("injectMicroNoise", True))
    spoof_meta = False if args.no_spoof_meta else bool(raw_spoof)
    inject_noise = False if args.no_micro_noise else bool(raw_noise)
    raw_xfade = spec.get("audio_crossfade_sec", spec.get("audioCrossfadeSec", 0.0))
    audio_crossfade_sec = float(
        args.audio_crossfade_sec if args.audio_crossfade_sec is not None else (raw_xfade if raw_xfade is not None else 0.0)
    )
    equal_power = bool(spec.get("equal_power_crossfade", spec.get("equalPowerCrossfade", True)))

    engine = FFmpegRenderEngine(ffmpeg_binary=args.ffmpeg_bin, ffprobe_binary=args.ffprobe_bin)
    try:
        rendered_path = engine.render_timeline_to_mp4(
            clips=clips,
            output_mp4=output_mp4,
            aspect_ratio=aspect_ratio,
            gpu_encoder=gpu_encoder,
            spoof_iphone_meta=spoof_meta,
            inject_micro_noise=inject_noise,
            color_space=color_space,
            audio_crossfade_sec=audio_crossfade_sec,
            equal_power_crossfade=equal_power,
        )
    except FFmpegValidationError as exc:
        raise BridgeCliError("VALIDATION_ERROR", str(exc)) from exc
    except RuntimeError as exc:
        raise BridgeCliError("RENDER_RUNTIME_ERROR", str(exc)) from exc
    except subprocess.CalledProcessError as exc:
        stderr_txt = (exc.stderr or b"").decode("utf-8", errors="replace") if isinstance(exc.stderr, bytes) else str(exc.stderr or "")
        raise BridgeCliError("FFMPEG_RENDER_FAILED", f"FFmpeg render failed: {stderr_txt[-400:]}") from exc

    verification: Optional[Dict[str, Any]] = None
    if shutil.which(args.ffprobe_bin) is not None:
        v_res = subprocess.run(
            [args.ffprobe_bin, *FFmpegRenderEngine.build_verify_output_args(str(rendered_path))],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            errors="replace",
            check=False,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        if v_res.returncode == 0 and v_res.stdout.strip():
            try:
                v_json = json.loads(v_res.stdout)
                streams = v_json.get("streams") or []
                verification = streams[0] if streams else v_json
            except json.JSONDecodeError:
                verification = None

    return (
        {
            "output_path": str(rendered_path.resolve()),
            "size_bytes": rendered_path.stat().st_size if rendered_path.exists() else 0,
            "aspect_ratio": aspect_ratio,
            "color_space": color_space or "rec709",
            "gpu_encoder": gpu_encoder,
            "clip_count": len(clips),
            "verification": verification,
        },
        [],
    )


class _JsonArgumentParser(argparse.ArgumentParser):
    def error(self, message: str) -> None:  # type: ignore[override]
        raise BridgeCliError("INVALID_CLI_ARGS", message)


def build_arg_parser() -> argparse.ArgumentParser:
    parser = _JsonArgumentParser(
        prog="studio_cli_bridge.py",
        description="TDO CUT headless JSON-stdout media & FFmpeg studio bridge.",
    )
    parser.add_argument("--pretty", action="store_true", help="Pretty-print JSON stdout.")
    parser.add_argument("--ffmpeg-bin", default="ffmpeg", help="FFmpeg executable path/name.")
    parser.add_argument("--ffprobe-bin", default="ffprobe", help="FFprobe executable path/name.")

    sub = parser.add_subparsers(dest="command", required=True)

    p_probe = sub.add_parser("probe", help="Inspect media streams and metadata via ffprobe.")
    p_probe.add_argument("media_path", help="Path to video/audio file.")

    p_scene = sub.add_parser("scene-cut", help="Detect scene cuts via PySceneDetect or FFmpeg select filter.")
    p_scene.add_argument("media_path", help="Path to video file.")
    p_scene.add_argument("--threshold", type=float, default=0.35, help="Scene change threshold in (0, 1).")
    p_scene.add_argument("--min-scene-len", type=float, default=0.5, help="Minimum seconds between cuts.")
    p_scene.add_argument("--prefer-ffmpeg", action="store_true", help="Force native FFmpeg select detector.")

    p_beat = sub.add_parser("beat-detect", help="Detect audio beat onsets via FFmpeg PCM energy-flux.")
    p_beat.add_argument("media_path", help="Path to audio or video file.")
    p_beat.add_argument("--sensitivity", type=float, default=1.35, help="Adaptive threshold multiplier (>0.5).")
    p_beat.add_argument("--min-interval", type=float, default=0.25, help="Minimum seconds between beats.")
    p_beat.add_argument("--min-bpm", type=float, default=60.0, help="Minimum BPM bound.")
    p_beat.add_argument("--max-bpm", type=float, default=180.0, help="Maximum BPM bound.")

    sub.add_parser("capabilities", help="Inspect Python AI packages, FFmpeg binary, and GPU hardware encoders.")

    p_silence = sub.add_parser("silence-detect", help="Detect dead-air silence segments via FFmpeg silencedetect.")
    p_silence.add_argument("media_path", help="Path to audio or video file.")
    p_silence.add_argument("--noise-db", type=float, default=-34.0, help="Noise floor threshold in dB (e.g. -34).")
    p_silence.add_argument("--min-silence-sec", type=float, default=0.45, help="Minimum silence duration in seconds.")
    p_silence.add_argument("--min-keep-sec", type=float, default=0.25, help="Minimum speech keep segment duration in seconds.")

    p_sheet = sub.add_parser("contact-sheet", help="Generate a tiled JPEG frame contact sheet via FFmpeg.")
    p_sheet.add_argument("media_path", help="Path to video file.")
    p_sheet.add_argument("--cols", type=int, default=4, help="Number of grid columns (1-8).")
    p_sheet.add_argument("--rows", type=int, default=3, help="Number of grid rows (1-8).")
    p_sheet.add_argument("--tile-width", type=int, default=320, help="Tile width in pixels (120-640).")
    p_sheet.add_argument("--output", default="", help="Optional output JPEG path.")
    p_sheet.add_argument("--embed-base64", action="store_true", help="Embed JPEG output as base64 data_url.")

    p_stt = sub.add_parser("transcribe", help="Optional faster-whisper transcription with capability check.")
    p_stt.add_argument("media_path", nargs="?", default="", help="Path to audio/video file.")
    p_stt.add_argument("--model", default="base", help="Whisper model size.")
    p_stt.add_argument("--language", default="auto", help="Language code or 'auto'.")
    p_stt.add_argument("--device", default="auto", help="Inference device (auto/cpu/cuda).")
    p_stt.add_argument("--compute-type", default="auto", help="CTranslate2 compute type (auto/int8/float16).")
    p_stt.add_argument("--check-only", action="store_true", help="Only report faster-whisper availability.")

    p_tts = sub.add_parser("tts", help="Optional edge-tts neural speech synthesis wrapper.")
    p_tts.add_argument("--text", default="", help="Text to synthesize.")
    p_tts.add_argument("--output", default="", help="Output MP3 file path.")
    p_tts.add_argument("--voice", default="vi-VN-HoaiMyNeural", help="Edge TTS voice name.")
    p_tts.add_argument("--rate", default="+0%", help="Speech rate adjustment.")
    p_tts.add_argument("--pitch", default="+0Hz", help="Speech pitch adjustment.")
    p_tts.add_argument("--check-only", action="store_true", help="Only report edge-tts availability.")

    p_render = sub.add_parser("render", help="Render timeline JSON spec via FFmpegRenderEngine.")
    p_render.add_argument("--spec", default="", help="Path to JSON timeline spec file.")
    p_render.add_argument("--spec-json", default="", help="Inline JSON timeline spec string.")
    p_render.add_argument("--output", default="", help="Output MP4 path.")
    p_render.add_argument("--aspect-ratio", default="", help="Aspect ratio (16:9, 9:16, 1:1, 4:3, 3:4).")
    p_render.add_argument("--gpu-encoder", default="", help="Video encoder (libx264, h264_nvenc, etc.).")
    p_render.add_argument("--color-space", default="", help="Color space metadata (rec709, hlg, hdr10).")
    p_render.add_argument("--audio-crossfade-sec", type=float, default=None, help="Audio crossfade seconds.")
    p_render.add_argument("--no-spoof-meta", action="store_true", help="Disable iPhone metadata tags.")
    p_render.add_argument("--no-micro-noise", action="store_true", help="Disable micro-noise pass.")

    return parser


def run_cli(argv: Optional[Sequence[str]] = None) -> Tuple[int, Optional[Dict[str, Any]]]:
    """Execute a CLI subcommand and return (exit_code, response_dict) without side-effect exit."""
    parser = build_arg_parser()
    try:
        args = parser.parse_args(list(argv) if argv is not None else None)
    except BridgeCliError as exc:
        return 2, _err_envelope("cli", exc.code, exc.message)
    except SystemExit as exc:
        code = int(exc.code) if isinstance(exc.code, int) else 2
        if code == 0:
            return 0, None
        return code, _err_envelope("cli", "INVALID_CLI_ARGS", "Invalid command-line arguments.")

    cmd_name = str(args.command)
    handlers = {
        "capabilities": _handle_capabilities,
        "probe": _handle_probe,
        "scene-cut": _handle_scene_cut,
        "beat-detect": _handle_beat_detect,
        "silence-detect": _handle_silence_detect,
        "contact-sheet": _handle_contact_sheet,
        "transcribe": _handle_transcribe,
        "tts": _handle_tts,
        "render": _handle_render,
    }
    handler = handlers.get(cmd_name)
    if handler is None:
        return 2, _err_envelope(cmd_name, "UNKNOWN_COMMAND", f"Unknown subcommand: {cmd_name}")

    try:
        data, warnings = handler(args)
        return 0, _ok_envelope(cmd_name, data, warnings=warnings)
    except BridgeCliError as exc:
        return 1, _err_envelope(cmd_name, exc.code, exc.message, details=exc.details)
    except FFmpegValidationError as exc:
        return 1, _err_envelope(cmd_name, "VALIDATION_ERROR", str(exc))
    except Exception as exc:
        return 1, _err_envelope(cmd_name, "INTERNAL_ERROR", str(exc))


def main(argv: Optional[Sequence[str]] = None) -> int:
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass
    exit_code, payload = run_cli(argv)
    if payload is not None:
        pretty = bool(argv and "--pretty" in argv) or ("--pretty" in sys.argv[1:])
        if pretty:
            print(json.dumps(payload, ensure_ascii=False, indent=2))
        else:
            print(json.dumps(payload, ensure_ascii=False))
    return exit_code


if __name__ == "__main__":
    raise SystemExit(main())
