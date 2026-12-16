# -*- coding: utf-8 -*-
"""
TDO CUT - Waveform Peak Extraction & Normalized Array Downsampler
=================================================================
Pure-stdlib PCM/WAV min-max/RMS peak extractor and normalized downsampler,
plus FFmpeg PCM pipe command builder for non-WAV media streams.
"""

from __future__ import annotations

import math
import struct
import subprocess
import wave
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List, Sequence, Union


class WaveformExtractionError(ValueError):
    """Raised when WAV/PCM input or downsampling parameters are invalid."""


@dataclass(frozen=True)
class WaveformBucket:
    index: int
    start_sample: int
    end_sample: int
    min_val: float
    max_val: float
    abs_peak: float
    rms: float


@dataclass(frozen=True)
class WaveformPeaksResult:
    sample_rate: int
    channels: int
    total_frames: int
    duration_sec: float
    bucket_count: int
    max_abs_peak: float
    global_rms: float
    min_peaks: List[float]
    max_peaks: List[float]
    abs_peaks: List[float]
    rms_peaks: List[float]
    buckets: List[WaveformBucket]

    def to_dict(self) -> Dict[str, Any]:
        return {
            "sample_rate": self.sample_rate,
            "channels": self.channels,
            "total_frames": self.total_frames,
            "duration_sec": self.duration_sec,
            "bucket_count": self.bucket_count,
            "max_abs_peak": self.max_abs_peak,
            "global_rms": self.global_rms,
            "min_peaks": list(self.min_peaks),
            "max_peaks": list(self.max_peaks),
            "abs_peaks": list(self.abs_peaks),
            "rms_peaks": list(self.rms_peaks),
        }


def pcm_bytes_to_floats(
    raw_bytes: bytes,
    sample_width: int = 2,
    channels: int = 1,
    mixdown: str = "mono",
) -> List[float]:
    """
    Decode little-endian linear PCM bytes (8/16/24/32-bit) into normalized floats in [-1.0, 1.0].
    """
    if sample_width not in (1, 2, 3, 4):
        raise WaveformExtractionError(f"Unsupported PCM sample_width={sample_width}; expected 1, 2, 3, or 4.")
    if channels < 1 or channels > 16:
        raise WaveformExtractionError(f"Invalid channel count {channels}; expected 1..16.")
    if mixdown not in ("mono", "max_abs", "left"):
        raise WaveformExtractionError(f"Unsupported mixdown mode {mixdown!r}.")

    frame_bytes = sample_width * channels
    if len(raw_bytes) == 0:
        return []
    usable_len = (len(raw_bytes) // frame_bytes) * frame_bytes
    if usable_len == 0:
        return []

    total_samples = usable_len // sample_width
    if sample_width == 1:
        # 8-bit WAV PCM is unsigned [0..255] with center at 128
        raw_vals = [((b - 128) / 128.0) for b in raw_bytes[:usable_len]]
    elif sample_width == 2:
        unpacked = struct.unpack(f"<{total_samples}h", raw_bytes[:usable_len])
        raw_vals = [s / 32768.0 for s in unpacked]
    elif sample_width == 3:
        raw_vals = []
        mv = memoryview(raw_bytes)
        for off in range(0, usable_len, 3):
            b0, b1, b2 = mv[off], mv[off + 1], mv[off + 2]
            val = b0 | (b1 << 8) | (b2 << 16)
            if val & 0x800000:
                val -= 0x1000000
            raw_vals.append(val / 8388608.0)
    else:
        unpacked = struct.unpack(f"<{total_samples}i", raw_bytes[:usable_len])
        raw_vals = [s / 2147483648.0 for s in unpacked]

    if channels == 1:
        return [max(-1.0, min(1.0, v)) for v in raw_vals]

    out: List[float] = []
    for i in range(0, len(raw_vals), channels):
        frame = raw_vals[i : i + channels]
        if mixdown == "left":
            val = frame[0]
        elif mixdown == "max_abs":
            val = max(frame, key=abs)
        else:
            val = sum(frame) / float(channels)
        out.append(max(-1.0, min(1.0, val)))
    return out


def downsample_waveform_peaks(
    samples: Sequence[float],
    target_buckets: int = 200,
    normalize: bool = True,
    clamp_unit: bool = True,
) -> Dict[str, Any]:
    """
    Downsample float audio samples into min/max/abs_peak/RMS buckets, optionally peak-normalized.
    """
    if not isinstance(target_buckets, int) or target_buckets <= 0:
        raise WaveformExtractionError(f"target_buckets must be a positive integer, got {target_buckets!r}.")

    n = len(samples)
    if n == 0:
        return {
            "sample_count": 0,
            "bucket_count": 0,
            "max_abs_peak": 0.0,
            "global_rms": 0.0,
            "min_peaks": [],
            "max_peaks": [],
            "abs_peaks": [],
            "rms_peaks": [],
            "buckets": [],
        }

    bucket_count = min(target_buckets, n)
    raw_buckets: List[WaveformBucket] = []
    global_max_abs = 0.0
    total_sq = 0.0

    for idx in range(bucket_count):
        start = int((idx * n) / bucket_count)
        end = int(((idx + 1) * n) / bucket_count)
        if end <= start:
            end = min(n, start + 1)

        seg = samples[start:end]
        b_min = float("inf")
        b_max = float("-inf")
        b_sq = 0.0
        for val in seg:
            fval = float(val)
            if not math.isfinite(fval):
                raise WaveformExtractionError("Audio samples contain non-finite value.")
            if fval < b_min:
                b_min = fval
            if fval > b_max:
                b_max = fval
            b_sq += fval * fval

        b_abs = max(abs(b_min), abs(b_max))
        b_rms = math.sqrt(b_sq / float(end - start))
        global_max_abs = max(global_max_abs, b_abs)
        total_sq += b_sq
        raw_buckets.append(
            WaveformBucket(
                index=idx,
                start_sample=start,
                end_sample=end,
                min_val=b_min,
                max_val=b_max,
                abs_peak=b_abs,
                rms=b_rms,
            )
        )

    global_rms = math.sqrt(total_sq / float(n))
    scale = (1.0 / global_max_abs) if (normalize and global_max_abs > 1e-9) else 1.0

    def _finish(v: float, low: float, high: float) -> float:
        scaled = v * scale
        if clamp_unit:
            scaled = max(low, min(high, scaled))
        return round(scaled, 6)

    final_buckets: List[WaveformBucket] = []
    min_peaks: List[float] = []
    max_peaks: List[float] = []
    abs_peaks: List[float] = []
    rms_peaks: List[float] = []

    for b in raw_buckets:
        mn = _finish(b.min_val, -1.0, 1.0)
        mx = _finish(b.max_val, -1.0, 1.0)
        ab = _finish(b.abs_peak, 0.0, 1.0)
        rm = _finish(b.rms, 0.0, 1.0)
        min_peaks.append(mn)
        max_peaks.append(mx)
        abs_peaks.append(ab)
        rms_peaks.append(rm)
        final_buckets.append(
            WaveformBucket(
                index=b.index,
                start_sample=b.start_sample,
                end_sample=b.end_sample,
                min_val=mn,
                max_val=mx,
                abs_peak=ab,
                rms=rm,
            )
        )

    return {
        "sample_count": n,
        "bucket_count": bucket_count,
        "max_abs_peak": round(global_max_abs, 6),
        "global_rms": round(global_rms, 6),
        "min_peaks": min_peaks,
        "max_peaks": max_peaks,
        "abs_peaks": abs_peaks,
        "rms_peaks": rms_peaks,
        "buckets": final_buckets,
    }


def extract_wav_peaks(
    wav_path: Union[str, Path],
    target_buckets: int = 200,
    normalize: bool = True,
    mixdown: str = "mono",
) -> WaveformPeaksResult:
    """Read an uncompressed PCM WAV file and extract downsampled min/max/RMS waveform peaks."""
    path = Path(wav_path)
    if not path.is_file():
        raise WaveformExtractionError(f"WAV file does not exist: {path}")

    try:
        with wave.open(str(path), "rb") as wf:
            channels = wf.getnchannels()
            sample_width = wf.getsampwidth()
            sample_rate = wf.getframerate()
            total_frames = wf.getnframes()
            comptype = wf.getcomptype()
            if comptype != "NONE":
                raise WaveformExtractionError(f"Unsupported compressed WAV codec {comptype!r}; expected PCM.")
            raw_frames = wf.readframes(total_frames)
    except wave.Error as exc:
        raise WaveformExtractionError(f"Failed to parse WAV file {path.name}: {exc}") from exc

    if sample_rate <= 0:
        raise WaveformExtractionError(f"Invalid WAV sample_rate={sample_rate}.")

    samples = pcm_bytes_to_floats(raw_frames, sample_width=sample_width, channels=channels, mixdown=mixdown)
    ds = downsample_waveform_peaks(samples, target_buckets=target_buckets, normalize=normalize)
    duration_sec = round(total_frames / float(sample_rate), 4)

    return WaveformPeaksResult(
        sample_rate=sample_rate,
        channels=channels,
        total_frames=total_frames,
        duration_sec=duration_sec,
        bucket_count=ds["bucket_count"],
        max_abs_peak=ds["max_abs_peak"],
        global_rms=ds["global_rms"],
        min_peaks=ds["min_peaks"],
        max_peaks=ds["max_peaks"],
        abs_peaks=ds["abs_peaks"],
        rms_peaks=ds["rms_peaks"],
        buckets=ds["buckets"],
    )


def build_pcm_extract_ffmpeg_command(
    input_path: str,
    sample_rate: int = 16000,
    channels: int = 1,
    ffmpeg_bin: str = "ffmpeg",
) -> List[str]:
    """Build an FFmpeg 9+ command to stream 16-bit little-endian PCM to stdout."""
    clean_in = str(input_path or "").strip()
    if not clean_in or "\x00" in clean_in or "\n" in clean_in or "\r" in clean_in:
        raise WaveformExtractionError("Invalid input_path for FFmpeg PCM extraction.")
    if sample_rate <= 0 or channels not in (1, 2):
        raise WaveformExtractionError(f"Invalid sample_rate={sample_rate} or channels={channels}.")
    return [
        ffmpeg_bin,
        "-hide_banner",
        "-v",
        "error",
        "-i",
        clean_in,
        "-vn",
        "-ac",
        str(channels),
        "-ar",
        str(sample_rate),
        "-f",
        "s16le",
        "pipe:1",
    ]


def extract_media_peaks_with_ffmpeg(
    media_path: Union[str, Path],
    target_buckets: int = 200,
    sample_rate: int = 16000,
    normalize: bool = True,
    ffmpeg_bin: str = "ffmpeg",
) -> WaveformPeaksResult:
    """Decode any audio/video file via FFmpeg PCM stdout pipe and extract waveform peaks."""
    path = Path(media_path)
    if not path.is_file():
        raise WaveformExtractionError(f"Media file does not exist: {path}")
    cmd = build_pcm_extract_ffmpeg_command(str(path), sample_rate=sample_rate, channels=1, ffmpeg_bin=ffmpeg_bin)
    proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=False)
    if proc.returncode != 0:
        err = proc.stderr.decode("utf-8", errors="replace").strip()
        raise WaveformExtractionError(f"FFmpeg PCM extraction failed: {err or proc.returncode}")

    samples = pcm_bytes_to_floats(proc.stdout, sample_width=2, channels=1, mixdown="mono")
    ds = downsample_waveform_peaks(samples, target_buckets=target_buckets, normalize=normalize)
    total_frames = len(samples)
    duration_sec = round(total_frames / float(sample_rate), 4)

    return WaveformPeaksResult(
        sample_rate=sample_rate,
        channels=1,
        total_frames=total_frames,
        duration_sec=duration_sec,
        bucket_count=ds["bucket_count"],
        max_abs_peak=ds["max_abs_peak"],
        global_rms=ds["global_rms"],
        min_peaks=ds["min_peaks"],
        max_peaks=ds["max_peaks"],
        abs_peaks=ds["abs_peaks"],
        rms_peaks=ds["rms_peaks"],
        buckets=ds["buckets"],
    )
