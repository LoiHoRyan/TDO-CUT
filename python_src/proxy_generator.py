# -*- coding: utf-8 -*-
"""
TDO CUT - Adaptive Proxy Media Command Builder & Dry-Run Planner
=================================================================
Builds FFmpeg 9+ compatible 540p / 720p H.264 & HEVC proxy transcoding commands
and dry-run batch plans without hardcoded local paths.
"""

from __future__ import annotations

import hashlib
import math
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple


class ProxyPlannerError(ValueError):
    """Raised when proxy planning parameters or media specs fail validation."""


PROXY_TIERS: Dict[str, int] = {
    "540p": 540,
    "720p": 720,
}

PROXY_CODEC_MAP: Dict[str, Dict[str, Any]] = {
    "h264": {
        "canonical": "h264",
        "ffmpeg_codec": "libx264",
        "default_crf": 23,
        "bitrate_540p_mbps": 2.5,
        "bitrate_720p_mbps": 4.5,
        "extra_flags": ["-profile:v", "main", "-level:v", "4.0"],
    },
    "hevc": {
        "canonical": "hevc",
        "ffmpeg_codec": "libx265",
        "default_crf": 25,
        "bitrate_540p_mbps": 1.6,
        "bitrate_720p_mbps": 2.8,
        "extra_flags": ["-tag:v", "hvc1"],
    },
}

_HEAVY_CODECS = {"hevc", "h265", "av1", "prores", "dnxhd", "dnxhr", "vp9", "rawvideo"}
_VALID_POLICIES = {"auto", "always_540p", "always_720p", "disabled"}
_VALID_PRESETS = {
    "ultrafast",
    "superfast",
    "veryfast",
    "faster",
    "fast",
    "medium",
    "slow",
}


@dataclass(frozen=True)
class MediaProbeSpec:
    source_path: str
    width: int
    height: int
    fps: float = 30.0
    duration_sec: float = 0.0
    bitrate_mbps: float = 0.0
    codec: str = "h264"
    file_size_bytes: int = 0
    has_audio: bool = True


@dataclass(frozen=True)
class ProxyPlan:
    source_path: str
    output_path: str
    needs_proxy: bool
    reasons: List[str]
    tier: str
    codec: str
    ffmpeg_codec: str
    target_width: int
    target_height: int
    fps: float
    crf: int
    preset: str
    estimated_proxy_bytes: int
    estimated_savings_pct: float
    cache_key: str
    command: List[str] = field(default_factory=list)
    dry_run: bool = True

    def to_dict(self) -> Dict[str, Any]:
        return {
            "source_path": self.source_path,
            "output_path": self.output_path,
            "needs_proxy": self.needs_proxy,
            "reasons": list(self.reasons),
            "tier": self.tier,
            "codec": self.codec,
            "ffmpeg_codec": self.ffmpeg_codec,
            "target_width": self.target_width,
            "target_height": self.target_height,
            "fps": self.fps,
            "crf": self.crf,
            "preset": self.preset,
            "estimated_proxy_bytes": self.estimated_proxy_bytes,
            "estimated_savings_pct": self.estimated_savings_pct,
            "cache_key": self.cache_key,
            "command": list(self.command),
            "dry_run": self.dry_run,
        }


def _validate_safe_path_str(raw: str, label: str) -> str:
    text = str(raw or "").strip()
    if not text:
        raise ProxyPlannerError(f"{label} cannot be empty.")
    if "\x00" in text or "\n" in text or "\r" in text:
        raise ProxyPlannerError(f"{label} contains disallowed control characters.")
    return text


def _normalize_codec(codec: str) -> str:
    key = str(codec or "h264").strip().lower()
    if key in ("h.264", "avc", "libx264"):
        key = "h264"
    elif key in ("h.265", "h265", "libx265"):
        key = "hevc"
    if key not in PROXY_CODEC_MAP:
        raise ProxyPlannerError(f"Unsupported proxy codec {codec!r}; expected 'h264' or 'hevc'.")
    return key


def _even_floor(val: float) -> int:
    return max(2, int(math.floor(val / 2.0)) * 2)


def compute_proxy_dimensions(width: int, height: int, tier: str = "540p") -> Tuple[int, int]:
    """Scale source dimensions proportionally to 540p or 720p (short-edge), never upscaling."""
    if not isinstance(width, int) or width <= 0 or not isinstance(height, int) or height <= 0:
        raise ProxyPlannerError(f"Invalid source dimensions: {width}x{height}")
    if tier not in PROXY_TIERS:
        raise ProxyPlannerError(f"Unsupported proxy tier {tier!r}; expected '540p' or '720p'.")

    target_short = min(PROXY_TIERS[tier], min(width, height))
    if width >= height:
        out_h = _even_floor(target_short)
        out_w = _even_floor(width * (out_h / float(height)))
    else:
        out_w = _even_floor(target_short)
        out_h = _even_floor(height * (out_w / float(width)))
    return (out_w, out_h)


def evaluate_proxy_need(
    spec: MediaProbeSpec,
    policy: str = "auto",
    high_bitrate_mbps: float = 25.0,
    high_fps: float = 50.0,
) -> Tuple[bool, str, List[str]]:
    """Determine whether proxy generation is recommended and select 540p vs 720p tier."""
    if policy not in _VALID_POLICIES:
        raise ProxyPlannerError(f"Unsupported proxy policy {policy!r}; expected one of {sorted(_VALID_POLICIES)}.")
    _validate_safe_path_str(spec.source_path, "source_path")
    if spec.width <= 0 or spec.height <= 0:
        raise ProxyPlannerError(f"Media dimensions must be positive, got {spec.width}x{spec.height}.")
    if not math.isfinite(spec.fps) or spec.fps <= 0:
        raise ProxyPlannerError(f"fps must be finite and > 0, got {spec.fps!r}.")

    if policy == "disabled":
        return (False, "720p", ["policy_disabled"])
    if policy == "always_540p":
        return (True, "540p", ["forced_policy"])
    if policy == "always_720p":
        return (True, "720p", ["forced_policy"])

    reasons: List[str] = []
    long_edge = max(spec.width, spec.height)
    short_edge = min(spec.width, spec.height)

    if long_edge >= 3840 or short_edge >= 2160:
        reasons.append("4k_uhd")
    elif long_edge >= 2560 or short_edge >= 1440:
        reasons.append("2k_qhd")

    if spec.bitrate_mbps >= high_bitrate_mbps:
        reasons.append("high_bitrate")
    if str(spec.codec or "").strip().lower() in _HEAVY_CODECS:
        reasons.append("heavy_codec")
    if spec.fps >= high_fps:
        reasons.append("high_fps")

    if not reasons:
        return (False, "720p", ["below_threshold"])

    tier = "540p" if "4k_uhd" in reasons else "720p"
    return (True, tier, reasons)


def build_proxy_cache_key(
    source_path: str,
    tier: str,
    codec: str,
    target_width: int,
    target_height: int,
) -> str:
    """Create a deterministic cache key independent of user machine mount prefixes."""
    norm_name = Path(_validate_safe_path_str(source_path, "source_path")).name
    payload = f"{norm_name}|{tier}|{codec}|{target_width}x{target_height}"
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()[:16]


def build_proxy_ffmpeg_command(
    input_path: str,
    output_path: str,
    target_width: int,
    target_height: int,
    codec: str = "h264",
    fps: Optional[float] = 30.0,
    crf: Optional[int] = None,
    preset: str = "veryfast",
    audio_bitrate: str = "128k",
    has_audio: bool = True,
    ffmpeg_bin: str = "ffmpeg",
    overwrite: bool = True,
) -> List[str]:
    """
    Build an FFmpeg 9+ compatible proxy transcode command.
    Uses `-fps_mode cfr` for FFmpeg 9 compatibility and faststart MP4 layout for smooth scrubbing.
    """
    src = _validate_safe_path_str(input_path, "input_path")
    dst = _validate_safe_path_str(output_path, "output_path")
    canon_codec = _normalize_codec(codec)
    codec_info = PROXY_CODEC_MAP[canon_codec]

    if int(target_width) < 2 or int(target_height) < 2 or int(target_width) % 2 != 0 or int(target_height) % 2 != 0:
        raise ProxyPlannerError(f"Target proxy dimensions must be even >= 2, got {target_width}x{target_height}.")
    if preset not in _VALID_PRESETS:
        raise ProxyPlannerError(f"Unsupported preset {preset!r}.")

    eff_crf = codec_info["default_crf"] if crf is None else int(crf)
    if eff_crf < 0 or eff_crf > 51:
        raise ProxyPlannerError(f"CRF must be in [0, 51], got {eff_crf}.")

    vf_parts = [
        f"scale={int(target_width)}:{int(target_height)}:flags=bicubic",
        "setsar=1",
        "format=yuv420p",
    ]

    cmd: List[str] = [ffmpeg_bin, "-hide_banner", "-y" if overwrite else "-n", "-i", src]
    cmd.extend(["-vf", ",".join(vf_parts)])
    cmd.extend(["-c:v", codec_info["ffmpeg_codec"], "-preset", preset, "-crf", str(eff_crf)])
    cmd.extend(codec_info["extra_flags"])

    if fps is not None:
        if not math.isfinite(float(fps)) or float(fps) <= 0:
            raise ProxyPlannerError(f"fps must be positive finite, got {fps!r}.")
        safe_fps = min(60.0, float(fps))
        gop = max(12, int(round(safe_fps)))
        cmd.extend(["-r", f"{safe_fps:g}", "-fps_mode", "cfr", "-g", str(gop), "-keyint_min", str(gop)])
    else:
        cmd.extend(["-fps_mode", "cfr", "-g", "30", "-keyint_min", "30"])

    if has_audio:
        cmd.extend(["-c:a", "aac", "-ar", "48000", "-ac", "2", "-b:a", audio_bitrate])
    else:
        cmd.append("-an")

    cmd.extend(["-movflags", "+faststart", dst])
    return cmd


def plan_proxy_job(
    spec: MediaProbeSpec,
    output_dir: str = "proxies",
    codec: str = "h264",
    policy: str = "auto",
    preset: str = "veryfast",
    crf: Optional[int] = None,
    ffmpeg_bin: str = "ffmpeg",
) -> ProxyPlan:
    """Create a complete dry-run proxy plan including FFmpeg 9 command and byte savings estimate."""
    canon_codec = _normalize_codec(codec)
    out_dir_clean = _validate_safe_path_str(output_dir, "output_dir")
    needs_proxy, tier, reasons = evaluate_proxy_need(spec, policy=policy)
    out_w, out_h = compute_proxy_dimensions(spec.width, spec.height, tier=tier)
    cache_key = build_proxy_cache_key(spec.source_path, tier, canon_codec, out_w, out_h)

    stem = Path(spec.source_path).stem or "media"
    out_file = str(Path(out_dir_clean) / f"{stem}.{tier}.{canon_codec}.{cache_key}.mp4")
    codec_info = PROXY_CODEC_MAP[canon_codec]
    eff_crf = codec_info["default_crf"] if crf is None else int(crf)

    target_fps = min(60.0, spec.fps if spec.fps > 0 else 30.0)
    target_mbps = float(codec_info[f"bitrate_{tier}_mbps"])
    raw_dur = float(spec.duration_sec)
    duration = max(0.0, raw_dur) if math.isfinite(raw_dur) else 0.0
    estimated_proxy_bytes = int(round((target_mbps * 1_000_000.0 / 8.0) * duration)) if duration > 0 else 0

    src_bytes = spec.file_size_bytes
    raw_src_mbps = float(spec.bitrate_mbps)
    if src_bytes <= 0 and math.isfinite(raw_src_mbps) and raw_src_mbps > 0 and duration > 0:
        src_bytes = int(round((raw_src_mbps * 1_000_000.0 / 8.0) * duration))

    savings_pct = 0.0
    if src_bytes > 0 and estimated_proxy_bytes > 0:
        savings_pct = round(max(0.0, (1.0 - estimated_proxy_bytes / float(src_bytes)) * 100.0), 2)

    command = (
        build_proxy_ffmpeg_command(
            input_path=spec.source_path,
            output_path=out_file,
            target_width=out_w,
            target_height=out_h,
            codec=canon_codec,
            fps=target_fps,
            crf=eff_crf,
            preset=preset,
            has_audio=spec.has_audio,
            ffmpeg_bin=ffmpeg_bin,
        )
        if needs_proxy
        else []
    )

    return ProxyPlan(
        source_path=spec.source_path,
        output_path=out_file,
        needs_proxy=needs_proxy,
        reasons=reasons,
        tier=tier,
        codec=canon_codec,
        ffmpeg_codec=codec_info["ffmpeg_codec"],
        target_width=out_w,
        target_height=out_h,
        fps=target_fps,
        crf=eff_crf,
        preset=preset,
        estimated_proxy_bytes=estimated_proxy_bytes,
        estimated_savings_pct=savings_pct,
        cache_key=cache_key,
        command=command,
        dry_run=True,
    )


def plan_proxy_batch(
    specs: Sequence[MediaProbeSpec],
    output_dir: str = "proxies",
    codec: str = "h264",
    policy: str = "auto",
    preset: str = "veryfast",
    ffmpeg_bin: str = "ffmpeg",
) -> Dict[str, Any]:
    """Build a dry-run proxy generation plan for a list of media assets."""
    plans = [
        plan_proxy_job(
            spec,
            output_dir=output_dir,
            codec=codec,
            policy=policy,
            preset=preset,
            ffmpeg_bin=ffmpeg_bin,
        )
        for spec in specs
    ]
    needed = [p for p in plans if p.needs_proxy]
    total_est_bytes = sum(p.estimated_proxy_bytes for p in needed)
    return {
        "dry_run": True,
        "policy": policy,
        "codec": _normalize_codec(codec),
        "total_items": len(plans),
        "proxy_needed_count": len(needed),
        "skipped_count": len(plans) - len(needed),
        "total_estimated_proxy_bytes": total_est_bytes,
        "plans": [p.to_dict() for p in plans],
    }
