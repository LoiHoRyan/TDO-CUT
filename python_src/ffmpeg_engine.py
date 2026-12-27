# -*- coding: utf-8 -*-
"""
TDO CUT - Python FFmpeg Multi-Track Render Engine
===============================================
Cross-platform FFmpeg command builder and renderer for desktop companion exports:
- Supports 16:9, 9:16, 1:1, 4:3, 3:4 aspect ratios
- Applies speed (setpts / atempo), crop/zoom, flip_h/flip_v, rotation, and EQ grading
- Mixes Track 0 video audio + Track 1 external audio tracks (no unconditional -an)
- Burns Track 2 UTF-8 SRT subtitles into output MP4
- Preserves spoof_iphone_meta metadata tags across GPU and libx264 fallback passes
"""

import math
import os
import random
import shutil
import subprocess
import tempfile
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Sequence, Tuple


class FFmpegValidationError(ValueError):
    """Raised when timeline clip parameters, paths, or render settings fail validation."""


COLOR_SPACE_PROFILES: Dict[str, Dict[str, str]] = {
    "rec709": {
        "canonical": "rec709",
        "color_primaries": "bt709",
        "color_trc": "bt709",
        "colorspace": "bt709",
        "color_range": "tv",
        "pix_fmt": "yuv420p",
    },
    "hlg": {
        "canonical": "hlg",
        "color_primaries": "bt2020",
        "color_trc": "arib-std-b67",
        "colorspace": "bt2020nc",
        "color_range": "tv",
        "pix_fmt": "yuv420p10le",
    },
    "hdr10": {
        "canonical": "hdr10",
        "color_primaries": "bt2020",
        "color_trc": "smpte2084",
        "colorspace": "bt2020nc",
        "color_range": "tv",
        "pix_fmt": "yuv420p10le",
    },
}

_COLOR_SPACE_ALIASES: Dict[str, str] = {
    "rec709": "rec709",
    "rec.709": "rec709",
    "rec 709": "rec709",
    "rec709 sdr": "rec709",
    "rec.709 sdr": "rec709",
    "sdr": "rec709",
    "bt709": "rec709",
    "hlg": "hlg",
    "hlg hdr": "hlg",
    "arib-std-b67": "hlg",
    "bt2020_hlg": "hlg",
    "hdr10": "hdr10",
    "pq": "hdr10",
    "pq hdr10": "hdr10",
    "smpte2084": "hdr10",
    "bt2020_pq": "hdr10",
}

_VALID_CROSSFADE_CURVES = {
    "tri", "qsin", "esin", "hsin", "log", "ipar", "qua", "cub",
    "squ", "cbr", "par", "exp", "iqsin", "ihsin", "dese", "desi", "losi", "nofade",
}


@dataclass
class MotifConfig:
    preset_id: str = "lower_third"
    title: str = ""
    subtitle: str = ""
    accent_color: str = "#00CAE0"
    position: str = "bottom"


@dataclass
class TimelineTack:
    tack_id: str
    start_time: float
    title: str
    comment: str
    status: str = "pending"
    author: str = "assistant"

try:
    from timeline_widget import ClipData
except ImportError:
    @dataclass
    class ClipData:  # type: ignore[no-redef]
        clip_id: str
        name: str
        file_path: str
        track_index: int
        start_time: float
        duration: float
        source_in: float = 0.0
        speed: float = 1.0
        volume: int = 100
        flip_h: bool = False
        flip_v: bool = False
        rotation: float = 0.0
        crop_ratio: float = 1.0
        brightness: float = 0.0
        contrast: float = 0.0
        saturation: float = 0.0
        muted: bool = False
        subtitle_text: str = ""
        color_hex: str = "#1B7A6E"
        eq_low_db: float = 0.0
        eq_mid_db: float = 0.0
        eq_high_db: float = 0.0
        stabilize_level: str = "none"
        motif_preset: str = ""
        diff_status: str = ""
        fade_in: float = 0.0
        fade_out: float = 0.0

        def clone_with(self, **kwargs) -> "ClipData":
            from dataclasses import asdict
            import uuid as _uuid
            data = asdict(self)
            data["clip_id"] = _uuid.uuid4().hex[:8]
            data.update(kwargs)
            return ClipData(**data)


ASPECT_RATIO_SIZES = {
    "16:9": (1920, 1080),
    "9:16": (1080, 1920),
    "1:1": (1080, 1080),
    "4:3": (1440, 1080),
    "3:4": (1080, 1440),
}


def _format_srt_timestamp(seconds: float) -> str:
    ms_total = max(0, int(round(seconds * 1000)))
    hrs, rem = divmod(ms_total, 3600000)
    mins, rem = divmod(rem, 60000)
    secs, ms = divmod(rem, 1000)
    return f"{hrs:02d}:{mins:02d}:{secs:02d},{ms:03d}"


def _build_atempo_chain(speed: float) -> str:
    """Build chained FFmpeg atempo filters with each stage strictly in [0.5 .. 2.0]."""
    try:
        spd_raw = float(1.0 if speed is None else speed)
    except (TypeError, ValueError) as exc:
        raise FFmpegValidationError(f"Invalid audio speed value: {speed!r}") from exc
    if not math.isfinite(spd_raw) or spd_raw <= 0.0:
        raise FFmpegValidationError(f"Audio speed must be a finite positive number, got {speed!r}")

    spd = max(0.25, min(4.0, spd_raw))
    parts: List[str] = []
    remaining = spd
    while remaining > 2.0 + 1e-6:
        parts.append("atempo=2.0")
        remaining /= 2.0
    while remaining < 0.5 - 1e-6:
        parts.append("atempo=0.5")
        remaining /= 0.5
    if abs(remaining - 1.0) > 1e-3:
        parts.append(f"atempo={remaining:.4f}")
    return ",".join(parts) if parts else "anull"


def escape_filtergraph_value(value: Any) -> str:
    """Strictly escape text/path values embedded in FFmpeg filtergraph arguments."""
    raw = str(value)
    if "\x00" in raw or "\n" in raw or "\r" in raw:
        raise FFmpegValidationError("Filtergraph value contains disallowed control characters (NUL/CR/LF).")
    # Escape backslash first, then FFmpeg filtergraph metacharacters.
    for ch in ("\\", ":", "'", ",", ";", "[", "]", "="):
        raw = raw.replace(ch, "\\" + ch)
    return raw


def _escape_ffmpeg_sub_path(path: Path) -> str:
    raw = str(path.resolve()).replace("\\", "/")
    if "\x00" in raw or "\n" in raw or "\r" in raw:
        raise FFmpegValidationError("Subtitle path contains disallowed control characters (NUL/CR/LF).")
    # Inside FFmpeg single-quoted filtergraph tokens, apostrophes must use '\'' rather than \'
    for ch in ("\\", ":", ",", ";", "[", "]", "="):
        raw = raw.replace(ch, "\\" + ch)
    return raw.replace("'", "'\\''")


def normalize_color_space(color_space: Optional[str]) -> str:
    """Normalize user/UI color space names to canonical 'rec709', 'hlg', or 'hdr10'."""
    key = str(color_space or "rec709").strip().lower()
    canonical = _COLOR_SPACE_ALIASES.get(key)
    if not canonical:
        raise FFmpegValidationError(
            f"Unsupported color_space {color_space!r}. Expected one of: rec709, hlg, hdr10."
        )
    return canonical


class FFmpegRenderEngine:
    """Production FFmpeg engine for Track 0 video, Track 1 audio, and Track 2 SRT burn-in."""

    def __init__(self, ffmpeg_binary: str = "ffmpeg", ffprobe_binary: str = "ffprobe"):
        self.ffmpeg_bin = ffmpeg_binary
        self.ffprobe_bin = ffprobe_binary
        self._cached_fps_mode_flag: Optional[str] = None

    def is_ffmpeg_available(self) -> bool:
        return shutil.which(self.ffmpeg_bin) is not None

    def _resolve_fps_mode_flag(self) -> str:
        """Use -fps_mode on FFmpeg 5.1+/9.x where -vsync was removed, falling back to -vsync on older builds."""
        if self._cached_fps_mode_flag is not None:
            return self._cached_fps_mode_flag
        flag = "-vsync"
        if self.is_ffmpeg_available():
            try:
                res = subprocess.run(
                    [self.ffmpeg_bin, "-hide_banner", "-h", "long"],
                    stdout=subprocess.PIPE,
                    stderr=subprocess.PIPE,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                    timeout=5,
                    check=False,
                    creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                )
                combined = (res.stdout or "") + (res.stderr or "")
                if "-fps_mode" in combined and res.returncode == 0:
                    flag = "-fps_mode"
            except Exception:
                flag = "-fps_mode"
        self._cached_fps_mode_flag = flag
        return flag

    def resolve_dimensions(self, aspect_ratio: str, strict: bool = False) -> Tuple[int, int]:
        if aspect_ratio in ASPECT_RATIO_SIZES:
            return ASPECT_RATIO_SIZES[aspect_ratio]
        if strict:
            raise FFmpegValidationError(
                f"Unsupported aspect_ratio {aspect_ratio!r}. Expected one of {sorted(ASPECT_RATIO_SIZES)}."
            )
        return (1920, 1080)

    @staticmethod
    def validate_clip_data(clip: ClipData) -> None:
        """Validate numeric ranges and path safety on a single ClipData item."""
        if not isinstance(clip.track_index, int) or clip.track_index < 0:
            raise FFmpegValidationError(f"Clip {clip.clip_id!r} has invalid track_index {clip.track_index!r}.")
        for field_name in ("start_time", "duration", "source_in", "speed", "volume"):
            val = getattr(clip, field_name, 0.0)
            try:
                num = float(val)
            except (TypeError, ValueError) as exc:
                raise FFmpegValidationError(
                    f"Clip {clip.clip_id!r} field '{field_name}' must be numeric, got {val!r}."
                ) from exc
            if not math.isfinite(num):
                raise FFmpegValidationError(
                    f"Clip {clip.clip_id!r} field '{field_name}' must be finite, got {val!r}."
                )
        if float(clip.duration) <= 0.0:
            raise FFmpegValidationError(f"Clip {clip.clip_id!r} duration must be > 0, got {clip.duration!r}.")
        if float(clip.start_time) < 0.0:
            raise FFmpegValidationError(f"Clip {clip.clip_id!r} start_time must be >= 0, got {clip.start_time!r}.")
        if float(clip.source_in) < 0.0:
            raise FFmpegValidationError(f"Clip {clip.clip_id!r} source_in must be >= 0, got {clip.source_in!r}.")
        if float(clip.speed) <= 0.0:
            raise FFmpegValidationError(f"Clip {clip.clip_id!r} speed must be > 0, got {clip.speed!r}.")
        if float(clip.volume) < 0.0:
            raise FFmpegValidationError(f"Clip {clip.clip_id!r} volume must be >= 0, got {clip.volume!r}.")
        if "\x00" in str(clip.file_path) or "\n" in str(clip.file_path) or "\r" in str(clip.file_path):
            raise FFmpegValidationError(f"Clip {clip.clip_id!r} file_path contains invalid control characters.")

    @classmethod
    def validate_timeline_clips(cls, clips: List[ClipData]) -> None:
        """Validate timeline clips list before invoking FFmpeg."""
        if not clips:
            raise FFmpegValidationError("Timeline clips list is empty.")
        for clip in clips:
            cls.validate_clip_data(clip)
        if not any(c.track_index == 0 for c in clips):
            raise FFmpegValidationError("Timeline has no clips on Track 0 to render.")

    def _has_audio_stream(self, media_path: Path) -> bool:
        if not media_path.exists() or shutil.which(self.ffprobe_bin) is None:
            return False
        try:
            res = subprocess.run(
                [
                    self.ffprobe_bin,
                    "-v",
                    "error",
                    "-select_streams",
                    "a:0",
                    "-show_entries",
                    "stream=codec_type",
                    "-of",
                    "csv=p=0",
                    str(media_path),
                ],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=6,
                check=False,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
            return "audio" in (res.stdout or "")
        except Exception:
            return False

    def build_clip_filter_chain(
        self,
        clip: ClipData,
        target_w: int = 1920,
        target_h: int = 1080,
        inject_micro_noise: bool = True,
        color_space: Optional[str] = None,
    ) -> str:
        """Build per-clip FFmpeg video filtergraph matching Editor Inspector parameters."""
        self.validate_clip_data(clip)
        if int(target_w) <= 0 or int(target_h) <= 0:
            raise FFmpegValidationError(f"Invalid target dimensions: {target_w}x{target_h}")

        filters: List[str] = []

        spd = max(0.25, min(4.0, float(clip.speed or 1.0)))
        if abs(spd - 1.0) > 0.01:
            pts_factor = 1.0 / spd
            filters.append(f"setpts={pts_factor:.4f}*PTS")

        if clip.flip_h:
            filters.append("hflip")
        if clip.flip_v:
            filters.append("vflip")

        rot_deg = float(getattr(clip, "rotation", 0.0) or 0.0)
        if not math.isfinite(rot_deg):
            raise FFmpegValidationError(f"Clip {clip.clip_id!r} rotation must be finite.")
        if abs(rot_deg % 360.0) > 0.1:
            rad = math.radians(rot_deg)
            filters.append(f"rotate={rad:.5f}:fillcolor=black@1")

        crop_r = max(1.0, min(3.0, float(clip.crop_ratio or 1.0)))
        stab_map = {"minimum_cut": 1.03, "recommended": 1.06, "most_stable": 1.12}
        stab_zoom = stab_map.get(str(getattr(clip, "stabilize_level", "none") or "none"), 1.0)
        eff_crop = crop_r * stab_zoom
        if eff_crop > 1.01:
            filters.append(
                f"crop=iw/{eff_crop:.3f}:ih/{eff_crop:.3f}:(iw-ow)/2:(ih-oh)/2"
            )

        bri = max(-100.0, min(100.0, float(getattr(clip, "brightness", 0.0) or 0.0))) / 250.0
        con = 1.0 + max(-100.0, min(100.0, float(getattr(clip, "contrast", 0.0) or 0.0))) / 140.0
        sat = 1.0 + max(-100.0, min(100.0, float(getattr(clip, "saturation", 0.0) or 0.0))) / 100.0
        if abs(bri) > 0.005 or abs(con - 1.0) > 0.005 or abs(sat - 1.0) > 0.005:
            filters.append(
                f"eq=brightness={bri:.3f}:contrast={con:.3f}:saturation={sat:.3f}"
            )

        if inject_micro_noise:
            filters.append("noise=alls=1:allf=t")

        pix_fmt = "yuv420p"
        if color_space is not None:
            cs_key = normalize_color_space(color_space)
            pix_fmt = COLOR_SPACE_PROFILES[cs_key]["pix_fmt"]

        filters.append("fps=30")
        filters.append(
            f"scale={int(target_w)}:{int(target_h)}:force_original_aspect_ratio=decrease,"
            f"pad={int(target_w)}:{int(target_h)}:(ow-iw)/2:(oh-ih)/2:black,"
            f"setsar=1,format={pix_fmt}"
        )
        return ",".join(filters)

    @staticmethod
    def build_color_metadata_flags(color_space: str = "rec709") -> List[str]:
        """Build FFmpeg bitstream color primaries, transfer, matrix, and range flags for Rec.709/HLG/HDR10."""
        canonical = normalize_color_space(color_space)
        profile = COLOR_SPACE_PROFILES[canonical]
        return [
            "-color_primaries",
            profile["color_primaries"],
            "-color_trc",
            profile["color_trc"],
            "-colorspace",
            profile["colorspace"],
            "-color_range",
            profile["color_range"],
        ]

    @staticmethod
    def build_audio_crossfade_filter(
        fade_sec: float = 0.5,
        curve: Optional[str] = None,
        equal_power: bool = True,
        input_a: str = "[0:a]",
        input_b: str = "[1:a]",
        output_label: str = "[aout]",
    ) -> str:
        """Build an FFmpeg acrossfade filter expression between two audio streams."""
        try:
            dur = float(fade_sec)
        except (TypeError, ValueError) as exc:
            raise FFmpegValidationError(f"Invalid crossfade duration: {fade_sec!r}") from exc
        if not math.isfinite(dur) or dur <= 0.0 or dur > 30.0:
            raise FFmpegValidationError(f"Crossfade duration must be in (0, 30], got {fade_sec!r}")

        chosen_curve = (curve or ("qsin" if equal_power else "tri")).strip().lower()
        if chosen_curve not in _VALID_CROSSFADE_CURVES:
            raise FFmpegValidationError(f"Unsupported acrossfade curve: {chosen_curve!r}")

        return f"{input_a}{input_b}acrossfade=d={dur:.3f}:c1={chosen_curve}:c2={chosen_curve}{output_label}"

    @classmethod
    def build_audio_crossfade_sequence(
        cls,
        stream_labels: List[str],
        fade_sec: float = 0.5,
        equal_power: bool = True,
    ) -> Tuple[str, str]:
        """Chain N audio stream labels through acrossfade stages, returning (filtergraph, output_label)."""
        if not stream_labels:
            raise FFmpegValidationError("stream_labels cannot be empty.")
        if len(stream_labels) == 1:
            return ("", stream_labels[0])

        stages: List[str] = []
        current = stream_labels[0]
        for idx, nxt in enumerate(stream_labels[1:], start=1):
            out_lbl = "[acfade_out]" if idx == len(stream_labels) - 1 else f"[acfade_{idx}]"
            stages.append(
                cls.build_audio_crossfade_filter(
                    fade_sec=fade_sec,
                    equal_power=equal_power,
                    input_a=current,
                    input_b=nxt,
                    output_label=out_lbl,
                )
            )
            current = out_lbl
        return (";".join(stages), current)

    @staticmethod
    def build_clip_audio_fade_filter(
        duration: float,
        fade_in: float = 0.0,
        fade_out: float = 0.0,
        equal_power: bool = True,
    ) -> str:
        """Build per-clip afade in/out filter chain."""
        dur = max(0.1, float(duration))
        curve = "qsin" if equal_power else "tri"
        parts: List[str] = []
        fi = max(0.0, float(fade_in or 0.0))
        fo = max(0.0, float(fade_out or 0.0))
        if fi > 0.01:
            safe_fi = min(fi, dur * 0.49)
            parts.append(f"afade=t=in:st=0:d={safe_fi:.3f}:curve={curve}")
        if fo > 0.01:
            safe_fo = min(fo, dur * 0.49)
            st_out = max(0.0, dur - safe_fo)
            parts.append(f"afade=t=out:st={st_out:.3f}:d={safe_fo:.3f}:curve={curve}")
        return ",".join(parts)

    def _build_metadata_flags(self, spoof_iphone_meta: bool) -> List[str]:
        if not spoof_iphone_meta:
            return []
        return [
            "-metadata",
            "make=Apple",
            "-metadata",
            "model=iPhone 15 Pro Max",
            "-metadata",
            "software=17.4.1",
            "-metadata",
            "encoder=TDO CUT Desktop Studio",
        ]

    def render_timeline_to_mp4(
        self,
        clips: List[ClipData],
        output_mp4: Path,
        aspect_ratio: str = "16:9",
        gpu_encoder: str = "libx264",
        spoof_iphone_meta: bool = True,
        inject_micro_noise: bool = True,
        progress_callback: Optional[Callable[[int, str], None]] = None,
        color_space: Optional[str] = None,
        audio_crossfade_sec: float = 0.0,
        equal_power_crossfade: bool = True,
    ) -> Path:
        """Render Track 0 video, Track 1 external audio, and Track 2 SRT subtitles to MP4."""
        self.validate_timeline_clips(clips)
        target_w, target_h = self.resolve_dimensions(aspect_ratio, strict=True)
        canonical_cs = normalize_color_space(color_space) if color_space is not None else None
        if not math.isfinite(float(audio_crossfade_sec)) or float(audio_crossfade_sec) < 0.0:
            raise FFmpegValidationError(f"audio_crossfade_sec must be >= 0, got {audio_crossfade_sec!r}")

        if not self.is_ffmpeg_available():
            raise RuntimeError(
                "FFmpeg was not found in system PATH. Install FFmpeg to render desktop exports."
            )

        video_clips = sorted(
            [c for c in clips if c.track_index == 0], key=lambda c: c.start_time
        )
        audio_clips = sorted(
            [c for c in clips if c.track_index == 1 and not getattr(c, "muted", False)],
            key=lambda c: c.start_time,
        )
        sub_clips = sorted(
            [c for c in clips if c.track_index == 2 and (c.subtitle_text or "").strip()],
            key=lambda c: c.start_time,
        )

        output_mp4 = Path(output_mp4)
        output_mp4.parent.mkdir(parents=True, exist_ok=True)
        meta_flags = self._build_metadata_flags(spoof_iphone_meta)
        seg_pix_fmt = COLOR_SPACE_PROFILES[canonical_cs]["pix_fmt"] if canonical_cs else "yuv420p"

        with tempfile.TemporaryDirectory(prefix="tdocut_render_") as tmpdir:
            tmp_path = Path(tmpdir)
            segment_files: List[Path] = []
            total = len(video_clips)
            timeline_cursor = 0.0

            # 1. Pre-render each Track 0 clip with normalized 30fps CFR + 48kHz stereo PCM/AAC
            for idx, clip in enumerate(video_clips):
                gap_sec = round(max(0.0, float(clip.start_time) - timeline_cursor), 3)
                if gap_sec >= 0.02:
                    gap_out = tmp_path / f"seg_gap_{idx:04d}.mp4"
                    gap_cmd = [
                        self.ffmpeg_bin,
                        "-y",
                        "-f",
                        "lavfi",
                        "-i",
                        f"color=c=black:s={target_w}x{target_h}:r=30:d={gap_sec:.3f}",
                        "-f",
                        "lavfi",
                        "-i",
                        f"anullsrc=channel_layout=stereo:sample_rate=48000:d={gap_sec:.3f}",
                        "-shortest",
                        "-c:v",
                        "libx264",
                        "-preset",
                        "veryfast",
                        "-crf",
                        "16",
                        "-pix_fmt",
                        seg_pix_fmt,
                        "-c:a",
                        "aac",
                        "-ar",
                        "48000",
                        "-ac",
                        "2",
                        "-b:a",
                        "192k",
                        str(gap_out),
                    ]
                    subprocess.run(
                        gap_cmd,
                        check=True,
                        stdout=subprocess.PIPE,
                        stderr=subprocess.PIPE,
                        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                    )
                    segment_files.append(gap_out)
                    timeline_cursor += gap_sec
                timeline_cursor = max(timeline_cursor, float(clip.start_time) + float(clip.duration))
                if progress_callback:
                    pct = 10 + int(((idx + 0.5) / max(1, total)) * 55)
                    progress_callback(pct, f"Rendering segment {idx + 1}/{total}: {clip.name}")

                seg_out = tmp_path / f"seg_{idx:04d}.mp4"
                src_path = Path(clip.file_path)
                vf_chain = self.build_clip_filter_chain(
                    clip,
                    target_w=target_w,
                    target_h=target_h,
                    inject_micro_noise=inject_micro_noise,
                    color_space=canonical_cs,
                )
                spd = max(0.25, min(4.0, float(clip.speed or 1.0)))
                vol = max(0.0, min(2.0, float(clip.volume) / 100.0)) if not getattr(clip, "muted", False) else 0.0
                safe_dur = max(0.1, float(clip.duration))

                cmd = [self.ffmpeg_bin, "-y"]
                if src_path.exists():
                    has_audio = self._has_audio_stream(src_path)
                    cmd.extend(["-ss", f"{max(0.0, clip.source_in):.3f}", "-i", str(src_path)])
                    if not has_audio or vol <= 0.001:
                        cmd.extend(
                            [
                                "-f",
                                "lavfi",
                                "-i",
                                "anullsrc=channel_layout=stereo:sample_rate=48000",
                                "-map",
                                "0:v:0",
                                "-map",
                                "1:a:0",
                                "-af",
                                "anull",
                            ]
                        )
                    else:
                        eq_filter = self.build_audio_eq_filter(clip)
                        fi = float(getattr(clip, "fade_in", 0.0) or 0.0)
                        fo = float(getattr(clip, "fade_out", 0.0) or 0.0)
                        if audio_crossfade_sec > 0.01 and total > 1:
                            half_cf = min(audio_crossfade_sec * 0.5, safe_dur * 0.25)
                            if idx > 0:
                                fi = max(fi, half_cf)
                            if idx < total - 1:
                                fo = max(fo, half_cf)
                        fade_filter = self.build_clip_audio_fade_filter(
                            safe_dur, fade_in=fi, fade_out=fo, equal_power=equal_power_crossfade
                        )
                        af_parts = [_build_atempo_chain(spd), f"volume={vol:.3f}"]
                        if eq_filter:
                            af_parts.append(eq_filter)
                        if fade_filter:
                            af_parts.append(fade_filter)
                        af_parts.append("aresample=48000")
                        af_chain = ",".join(af_parts)
                        cmd.extend(["-map", "0:v:0", "-map", "0:a:0", "-af", af_chain])
                else:
                    # Demo fallback synthetic clip + silent stereo track
                    cmd.extend(
                        [
                            "-f",
                            "lavfi",
                            "-i",
                            f"testsrc2=size={target_w}x{target_h}:rate=30",
                            "-f",
                            "lavfi",
                            "-i",
                            "anullsrc=channel_layout=stereo:sample_rate=48000",
                            "-map",
                            "0:v:0",
                            "-map",
                            "1:a:0",
                        ]
                    )

                # IMPORTANT: place -t as an OUTPUT option so setpts speed scaling maps cleanly to timeline duration
                cmd.extend(
                    [
                        "-t",
                        f"{safe_dur:.3f}",
                        "-vf",
                        vf_chain,
                        "-c:v",
                        "libx264",
                        "-preset",
                        "veryfast",
                        "-crf",
                        "16",
                        "-pix_fmt",
                        seg_pix_fmt,
                        "-c:a",
                        "aac",
                        "-ar",
                        "48000",
                        "-ac",
                        "2",
                        "-b:a",
                        "192k",
                        str(seg_out),
                    ]
                )
                subprocess.run(
                    cmd,
                    check=True,
                    stdout=subprocess.PIPE,
                    stderr=subprocess.PIPE,
                    creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                )
                segment_files.append(seg_out)

            # 2. Concatenate Track 0 video segments
            if progress_callback:
                progress_callback(70, "Concatenating timeline video & mixing audio tracks...")

            concat_txt = tmp_path / "concat_list.txt"
            with open(concat_txt, "w", encoding="utf-8") as f:
                for seg in segment_files:
                    safe_seg = str(seg.resolve()).replace("\\", "/").replace("'", "'\\''")
                    f.write(f"file '{safe_seg}'\n")

            merged_video = tmp_path / "merged_v0.mp4"
            subprocess.run(
                [
                    self.ffmpeg_bin,
                    "-y",
                    "-f",
                    "concat",
                    "-safe",
                    "0",
                    "-i",
                    str(concat_txt),
                    "-c",
                    "copy",
                    str(merged_video),
                ],
                check=True,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )

            # 3. Prepare optional SRT subtitle file & external Track 1 audio inputs
            final_vf_filters: List[str] = []
            if sub_clips:
                srt_path = tmp_path / "captions.srt"
                with open(srt_path, "w", encoding="utf-8") as sf:
                    for idx_s, sc in enumerate(sub_clips, start=1):
                        start_str = _format_srt_timestamp(sc.start_time)
                        end_str = _format_srt_timestamp(sc.start_time + max(0.2, sc.duration))
                        text = (sc.subtitle_text or "").strip().replace("\r\n", "\n")
                        sf.write(f"{idx_s}\n{start_str} --> {end_str}\n{text}\n\n")
                final_vf_filters.append(f"subtitles='{_escape_ffmpeg_sub_path(srt_path)}'")

            valid_ext_audio = [
                ac for ac in audio_clips
                if Path(ac.file_path).exists() and self._has_audio_stream(Path(ac.file_path))
            ]
            filter_complex_parts: List[str] = []
            cmd_final: List[str] = [self.ffmpeg_bin, "-y", "-i", str(merged_video)]
            ext_audio_labels: List[str] = []

            use_xfade = len(valid_ext_audio) > 1 and audio_crossfade_sec > 0.01
            for a_idx, aclip in enumerate(valid_ext_audio, start=1):
                a_spd = max(0.25, min(4.0, float(aclip.speed or 1.0)))
                a_dur = max(0.1, float(aclip.duration))
                cmd_final.extend(
                    [
                        "-ss",
                        f"{max(0.0, aclip.source_in):.3f}",
                        "-t",
                        f"{max(0.1, a_dur * a_spd):.3f}",
                        "-i",
                        str(Path(aclip.file_path)),
                    ]
                )
                delay_ms = 0 if (use_xfade and a_idx > 1) else max(0, int(round(aclip.start_time * 1000)))
                a_vol = max(0.0, min(2.0, float(aclip.volume) / 100.0))
                eq_filter = self.build_audio_eq_filter(aclip)
                fade_filter = self.build_clip_audio_fade_filter(
                    a_dur,
                    fade_in=float(getattr(aclip, "fade_in", 0.0) or 0.0),
                    fade_out=float(getattr(aclip, "fade_out", 0.0) or 0.0),
                    equal_power=equal_power_crossfade,
                )
                ext_parts = [_build_atempo_chain(a_spd), f"atrim=0:{a_dur:.3f}", "asetpts=PTS-STARTPTS", f"volume={a_vol:.3f}"]
                if eq_filter:
                    ext_parts.append(eq_filter)
                if fade_filter:
                    ext_parts.append(fade_filter)
                if delay_ms > 0:
                    ext_parts.append(f"adelay={delay_ms}:all=1")
                ext_parts.append("aresample=48000")
                lbl = f"[exta{a_idx}]"
                filter_complex_parts.append(f"[{a_idx}:a]{','.join(ext_parts)}{lbl}")
                ext_audio_labels.append(lbl)

            audio_labels: List[str] = ["[0:a]"]
            if len(ext_audio_labels) > 1 and audio_crossfade_sec > 0.01:
                cf_graph, cf_out = self.build_audio_crossfade_sequence(
                    ext_audio_labels,
                    fade_sec=audio_crossfade_sec,
                    equal_power=equal_power_crossfade,
                )
                if cf_graph:
                    filter_complex_parts.append(cf_graph)
                audio_labels.append(cf_out)
            else:
                audio_labels.extend(ext_audio_labels)

            if len(audio_labels) > 1:
                mix_inputs = "".join(audio_labels)
                filter_complex_parts.append(
                    f"{mix_inputs}amix=inputs={len(audio_labels)}:duration=first:dropout_transition=0:normalize=0[aout]"
                )
                audio_map_flag = "[aout]"
            else:
                audio_map_flag = "0:a:0"

            use_filter_complex = False
            if final_vf_filters or filter_complex_parts:
                if final_vf_filters and filter_complex_parts:
                    filter_complex_parts.insert(0, f"[0:v]{','.join(final_vf_filters)}[vout]")
                    cmd_final.extend(["-filter_complex", ";".join(filter_complex_parts), "-map", "[vout]", "-map", audio_map_flag])
                    use_filter_complex = True
                elif filter_complex_parts:
                    cmd_final.extend(["-filter_complex", ";".join(filter_complex_parts), "-map", "0:v:0", "-map", audio_map_flag])
                    use_filter_complex = True
                elif final_vf_filters:
                    cmd_final.extend(["-vf", ",".join(final_vf_filters), "-map", "0:v:0", "-map", "0:a:0"])
            else:
                cmd_final.extend(["-map", "0:v:0", "-map", "0:a:0"])

            fps_mode_flag = self._resolve_fps_mode_flag()

            def _build_encode_tail(vcodec: str) -> List[str]:
                can_stream_copy = (
                    (vcodec == "libx264")
                    and not final_vf_filters
                    and not use_filter_complex
                    and len(audio_labels) == 1
                    and canonical_cs is None
                )
                v_flags = (
                    ["-c:v", "copy"]
                    if can_stream_copy
                    else FFmpegRenderEngine.build_cfr_video_flags(
                        vcodec,
                        color_space=canonical_cs,
                        fps_mode_flag=fps_mode_flag,
                    )
                )
                a_flags = (
                    ["-c:a", "copy"]
                    if len(audio_labels) == 1 and not filter_complex_parts
                    else ["-c:a", "aac", "-ar", "48000", "-ac", "2", "-b:a", "192k"]
                )
                return [*v_flags, *a_flags, *meta_flags, "-movflags", "+faststart", str(output_mp4)]

            if progress_callback:
                progress_callback(88, f"Finalizing MP4 ({gpu_encoder})...")

            try:
                subprocess.run(
                    [*cmd_final, *_build_encode_tail(gpu_encoder)],
                    check=True,
                    stdout=subprocess.PIPE,
                    stderr=subprocess.PIPE,
                    creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                )
            except subprocess.CalledProcessError:
                try:
                    subprocess.run(
                        [*cmd_final, *_build_encode_tail("libx264")],
                        check=True,
                        stdout=subprocess.PIPE,
                        stderr=subprocess.PIPE,
                        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                    )
                except subprocess.CalledProcessError as fallback_exc:
                    err_msg = (fallback_exc.stderr or b"").decode("utf-8", errors="replace").strip()[-400:]
                    raise RuntimeError(f"FFmpeg MP4 finalize failed: {err_msg}") from fallback_exc

            if progress_callback:
                progress_callback(100, f"Exported MP4: {output_mp4.name}")

        return output_mp4

    @staticmethod
    def export_timeline_to_edl(
        clips: List[ClipData],
        title: str = "TDO CUT SEQUENCE",
        fps: int = 30,
    ) -> str:
        """Export Track 0 clips to CMX 3600 Edit Decision List (.edl) text."""
        safe_fps = max(1, int(fps))

        def _fmt_tc(sec: float) -> str:
            total_frames = max(0, int(round(max(0.0, sec) * safe_fps)))
            ff = total_frames % safe_fps
            total_secs = total_frames // safe_fps
            ss = total_secs % 60
            total_mins = total_secs // 60
            mm = total_mins % 60
            hh = total_mins // 60
            return f"{hh:02d}:{mm:02d}:{ss:02d}:{ff:02d}"

        clean_title = (title or "TDO CUT SEQUENCE").replace("\n", " ").strip().upper()
        lines = [f"TITLE: {clean_title}", "FCM: NON-DROP FRAME", ""]
        track0 = sorted([c for c in clips if c.track_index == 0], key=lambda c: c.start_time)
        for idx, clip in enumerate(track0, start=1):
            reel = "".join(ch for ch in clip.name if ch.isalnum() or ch == "_")[:8] or "AX"
            src_in = _fmt_tc(clip.source_in)
            src_out = _fmt_tc(clip.source_in + clip.duration * (clip.speed or 1.0))
            rec_in = _fmt_tc(clip.start_time)
            rec_out = _fmt_tc(clip.start_time + clip.duration)
            lines.append(
                f"{idx:03d}  {reel:<8} B     C        {src_in} {src_out} {rec_in} {rec_out}"
            )
            lines.append(f"* FROM CLIP NAME: {clip.name}")
        return "\n".join(lines) + "\n"

    @staticmethod
    def build_audio_eq_filter(clip: ClipData) -> str:
        """Build FFmpeg 3-band equalizer filter string matching Web Audio BiquadFilterNode."""
        bands: List[str] = []
        low = max(-12.0, min(12.0, float(getattr(clip, "eq_low_db", 0.0) or 0.0)))
        mid = max(-12.0, min(12.0, float(getattr(clip, "eq_mid_db", 0.0) or 0.0)))
        high = max(-12.0, min(12.0, float(getattr(clip, "eq_high_db", 0.0) or 0.0)))
        if abs(low) >= 0.25:
            bands.append(f"equalizer=f=120:width_type=q:width=0.7:g={low:.1f}")
        if abs(mid) >= 0.25:
            bands.append(f"equalizer=f=1000:width_type=q:width=1.0:g={mid:.1f}")
        if abs(high) >= 0.25:
            bands.append(f"equalizer=f=6000:width_type=q:width=0.7:g={high:.1f}")
        return ",".join(bands)

    @staticmethod
    def export_youtube_chapters(clips: List[ClipData]) -> str:
        """Export YouTube description chapters (MM:SS Title) from Track 0 clips."""
        track0 = sorted([c for c in clips if c.track_index == 0], key=lambda c: c.start_time)
        if not track0:
            return "00:00 Intro\n"
        out: List[str] = []
        for idx, clip in enumerate(track0):
            sec = max(0, int(clip.start_time))
            hh, rem = divmod(sec, 3600)
            mm, ss = divmod(rem, 60)
            ts = f"{hh}:{mm:02d}:{ss:02d}" if hh > 0 else f"{mm:02d}:{ss:02d}"
            stem = os.path.splitext(clip.name or f"Scene {idx + 1}")[0] or f"Scene {idx + 1}"
            out.append(f"{ts} {stem}")
        return "\n".join(out) + "\n"

    @staticmethod
    def compute_motif_frame_metrics(local_time_sec: float, duration_sec: float) -> Dict[str, Any]:
        """Deterministic cubic ease-out frame progress matching WebCodecs Canvas renderer."""
        safe_dur = max(0.1, float(duration_sec or 4.0))
        safe_t = max(0.0, min(safe_dur, float(local_time_sec or 0.0)))
        progress = max(0.0, min(1.0, safe_t / safe_dur))
        eased = 1.0 - ((1.0 - progress) ** 3)
        return {
            "progress": round(progress, 6),
            "eased_progress": round(eased, 6),
            "remaining_sec": round(max(0.0, safe_dur - safe_t), 3),
            "pct": int(round(progress * 100)),
        }

    @staticmethod
    def align_sfx_peak_to_impact(impact_time_sec: float, peak_offset_sec: float) -> float:
        """Align SFX clip startTime so transient peak lands directly on impact timestamp."""
        return round(max(0.0, float(impact_time_sec) - max(0.0, float(peak_offset_sec))), 3)

    @staticmethod
    def build_lufs_loudnorm_filter(target_lufs: int = -14) -> str:
        """Build EBU R128 loudness normalization filter matching -14/-16/-23 LUFS targets."""
        safe_target = target_lufs if target_lufs in (-14, -16, -23) else -14
        return f"loudnorm=I={safe_target}:TP=-1.5:LRA=11"

    @staticmethod
    def build_ffprobe_args(media_path: str) -> List[str]:
        return [
            "-v", "error",
            "-show_format",
            "-show_streams",
            "-of", "json",
            media_path,
        ]

    @staticmethod
    def build_verify_output_args(output_mp4: str) -> List[str]:
        return [
            "-v", "error",
            "-select_streams", "v:0",
            "-show_entries", "stream=codec_name,width,height,r_frame_rate,bit_rate",
            "-of", "json",
            output_mp4,
        ]

    @staticmethod
    def compute_timeline_diff(
        before_clips: List[ClipData],
        after_clips: List[ClipData],
    ) -> Dict[str, Any]:
        """Compute Added / Modified / Removed clip diffs matching frontend TimelineDiffSummary."""
        before_map = {c.clip_id: c for c in before_clips}
        after_map = {c.clip_id: c for c in after_clips}
        entries: List[Dict[str, Any]] = []
        added = 0
        removed = 0
        modified = 0

        for cur in after_clips:
            prev = before_map.get(cur.clip_id)
            if prev is None:
                added += 1
                entries.append({
                    "kind": "added",
                    "clip_id": cur.clip_id,
                    "summary": f"+ {cur.name} (T{cur.track_index} @ {cur.start_time:.2f}s)",
                })
                continue
            changed: List[str] = []
            for attr in ("track_index", "start_time", "duration", "source_in", "speed", "volume", "subtitle_text"):
                v1 = getattr(prev, attr, None)
                v2 = getattr(cur, attr, None)
                if isinstance(v1, float) and isinstance(v2, float):
                    if abs(v1 - v2) > 1e-4:
                        changed.append(attr)
                elif v1 != v2:
                    changed.append(attr)
            if changed:
                modified += 1
                entries.append({
                    "kind": "modified",
                    "clip_id": cur.clip_id,
                    "changed_fields": changed,
                    "summary": f"~ {cur.name}: {', '.join(changed)}",
                })

        for prev in before_clips:
            if prev.clip_id not in after_map:
                removed += 1
                entries.append({
                    "kind": "removed",
                    "clip_id": prev.clip_id,
                    "summary": f"- {prev.name}",
                })

        return {
            "has_changes": len(entries) > 0,
            "added_count": added,
            "removed_count": removed,
            "modified_count": modified,
            "entries": entries,
        }

    @staticmethod
    def balance_caption_clauses(
        text: str,
        max_words: int = 7,
        min_words: int = 3,
    ) -> List[str]:
        """Balanced clause chunking without 1-2 word orphan fragments."""
        words = [w for w in (text or "").strip().split() if w]
        if not words:
            return []
        if len(words) <= max_words:
            return [" ".join(words)]
        conjunctions = {"và", "nhưng", "vì", "nên", "and", "but", "so", "because", "when", "if", "or"}
        chunks: List[List[str]] = []
        buf: List[str] = []
        for idx, w in enumerate(words):
            buf.append(w)
            rem = len(words) - 1 - idx
            punct = w[-1] in ",.;:!?…"
            next_conj = idx + 1 < len(words) and words[idx + 1].lower().strip(",.!?") in conjunctions
            if (len(buf) >= max_words and rem >= min_words) or (
                len(buf) >= min_words and rem >= min_words and (punct or next_conj)
            ):
                chunks.append(buf)
                buf = []
        if buf:
            if chunks and len(buf) < 3 and len(chunks[-1]) + len(buf) <= max_words + 2:
                chunks[-1].extend(buf)
            else:
                chunks.append(buf)
        return [" ".join(c) for c in chunks]

    @staticmethod
    def build_cfr_video_flags(
        vcodec: str = "libx264",
        fps: int = 30,
        bitrate: str = "14M",
        color_space: Optional[str] = None,
        fps_mode_flag: str = "-fps_mode",
    ) -> List[str]:
        """Build constant-frame-rate video encoder flags with optional Rec.709/HLG/HDR10 metadata."""
        if int(fps) <= 0:
            raise FFmpegValidationError(f"fps must be > 0, got {fps!r}")
        if not str(vcodec or "").strip():
            raise FFmpegValidationError("vcodec cannot be empty.")
        if fps_mode_flag not in ("-vsync", "-fps_mode"):
            raise FFmpegValidationError(f"Invalid fps_mode_flag: {fps_mode_flag!r}")
        safe_fps = int(fps)
        pix_fmt = "yuv420p"
        extra_flags: List[str] = []
        if color_space is not None:
            cs_key = normalize_color_space(color_space)
            pix_fmt = COLOR_SPACE_PROFILES[cs_key]["pix_fmt"]
            extra_flags = FFmpegRenderEngine.build_color_metadata_flags(cs_key)
        return [
            "-c:v", vcodec,
            "-r", str(safe_fps),
            fps_mode_flag, "cfr",
            "-b:v", bitrate,
            "-pix_fmt", pix_fmt,
            *extra_flags,
        ]

    @staticmethod
    def plan_equal_split_segments(
        total_duration_sec: float,
        parts: int,
        start_sec: float = 0.0,
        min_segment_sec: float = 0.08,
    ) -> List[Tuple[float, float]]:
        """Divide a clip or continuous track span cleanly into N equal (start, duration) segments."""
        dur = float(total_duration_sec)
        if dur <= 0:
            raise FFmpegValidationError(f"total_duration_sec must be > 0, got {total_duration_sec!r}")
        req_parts = max(2, min(50, int(parts)))
        min_seg = max(0.02, float(min_segment_sec))
        feasible = max(2, min(req_parts, int(dur / min_seg))) if dur >= min_seg * 2 else 1
        base = float(start_sec)
        segments: List[Tuple[float, float]] = []
        prev_edge = base
        for idx in range(1, feasible + 1):
            next_edge = round(base + (dur * idx) / feasible, 2) if idx < feasible else round(base + dur, 2)
            seg_dur = round(max(0.01, next_edge - prev_edge), 2)
            segments.append((round(prev_edge, 2), seg_dur))
            prev_edge = next_edge
        return segments

    @staticmethod
    def assign_batch_transitions(
        clip_ids: Sequence[str],
        mode: str = "random",
        preset: str = "cross_dissolve",
        duration_sec: float = 0.5,
        include_first: bool = False,
        seed: Optional[int] = None,
    ) -> List[Dict[str, Any]]:
        """Assign varied non-repeating transitions across adjacent cut boundaries in a sequence."""
        pool = [
            "cross_dissolve",
            "light_flash",
            "glitch_transition",
            "zoom_in",
            "slide_left",
            "spin",
            "whip_pan",
            "roll_shutter",
            "pull_out",
            "wipe_split",
            "clock_sweep",
            "push_up",
            "film_burn",
            "rgb_split",
        ]
        safe_dur = round(max(0.1, min(3.0, float(duration_sec))), 2)
        items = list(clip_ids)
        if not items:
            return []
        rng = random.Random(seed)
        shuffled = list(pool)
        rng.shuffle(shuffled)
        is_random = str(mode or "random").strip().lower() == "random"
        out: List[Dict[str, Any]] = []
        pick_idx = 0
        for idx, cid in enumerate(items):
            if idx == 0 and len(items) > 1 and not include_first:
                continue
            chosen = shuffled[pick_idx % len(shuffled)] if is_random else (str(preset or "cross_dissolve").strip())
            pick_idx += 1
            out.append({
                "clip_id": cid,
                "transition_type": chosen,
                "transition_duration": safe_dur,
            })
        return out

    @staticmethod
    def build_vfx_overlay_filtergraph(
        blend_mode: str = "screen",
        opacity: float = 1.0,
        canvas_width: int = 1920,
        canvas_height: int = 1080,
        scale_pct: float = 100.0,
        pos_x: float = 0.0,
        pos_y: float = 0.0,
        start_sec: float = 0.0,
        end_sec: Optional[float] = None,
    ) -> str:
        """Build an FFmpeg filtergraph that composites a 3D/transparent VFX layer cleanly."""
        w = max(64, int(canvas_width))
        h = max(64, int(canvas_height))
        op = round(max(0.0, min(1.0, float(opacity))), 3)
        scale_factor = max(0.15, min(4.0, float(scale_pct) / 100.0))
        scaled_w = max(2, int(round(w * scale_factor)) & ~1)
        scaled_h = max(2, int(round(h * scale_factor)) & ~1)
        ox = int(round((w - scaled_w) / 2.0 + float(pos_x)))
        oy = int(round((h - scaled_h) / 2.0 + float(pos_y)))

        mode_raw = str(blend_mode or "screen").strip().lower()
        enable_expr = ""
        if end_sec is not None and float(end_sec) > float(start_sec):
            enable_expr = f":enable='between(t,{float(start_sec):.3f},{float(end_sec):.3f})'"

        if mode_raw in ("screen", "lighter", "addition", "add"):
            ff_mode = "addition" if mode_raw in ("lighter", "addition", "add") else "screen"
            if scaled_w != w or scaled_h != h or ox != 0 or oy != 0:
                return (
                    f"[1:v]scale={scaled_w}:{scaled_h},format=rgba[vfx_raw];"
                    f"color=c=black:s={w}x{h}:d=1,format=rgba[vfx_bg];"
                    f"[vfx_bg][vfx_raw]overlay=x={ox}:y={oy}:shortest=0[vfx];"
                    f"[0:v][vfx]blend=all_mode={ff_mode}:all_opacity={op}:shortest=1{enable_expr}[vout]"
                )
            return (
                f"[1:v]scale={w}:{h},format=rgba[vfx];"
                f"[0:v][vfx]blend=all_mode={ff_mode}:all_opacity={op}:shortest=1{enable_expr}[vout]"
            )
        return (
            f"[1:v]scale={scaled_w}:{scaled_h},format=rgba,colorchannelmixer=aa={op}[vfx];"
            f"[0:v][vfx]overlay=x={ox}:y={oy}:shortest=1{enable_expr}[vout]"
        )
