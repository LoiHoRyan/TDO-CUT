# -*- coding: utf-8 -*-
"""
TDO CUT - FFmpeg EBU R128 & Two-Pass Loudnorm Analyzer / Filter Builder
=======================================================================
Parses FFmpeg `loudnorm=print_format=json` and `ebur128` stderr outputs and
builds validated single-pass / two-pass linear FFmpeg loudnorm filter strings.
"""

from __future__ import annotations

import json
import math
import re
from dataclasses import dataclass, field
from typing import Any, Dict, List, Mapping, Optional, Union


class LoudnessParseError(ValueError):
    """Raised when FFmpeg loudnorm JSON or ebur128 summary output cannot be parsed."""


class LoudnessValidationError(ValueError):
    """Raised when loudness targets or measurement values violate FFmpeg loudnorm bounds."""


LOUDNESS_PLATFORM_TARGETS: Dict[str, Dict[str, float]] = {
    "youtube": {"target_i": -14.0, "target_tp": -1.0, "target_lra": 11.0},
    "tiktok": {"target_i": -14.0, "target_tp": -1.0, "target_lra": 9.0},
    "spotify": {"target_i": -14.0, "target_tp": -1.0, "target_lra": 11.0},
    "apple_podcasts": {"target_i": -16.0, "target_tp": -1.0, "target_lra": 10.0},
    "broadcast_ebu_r128": {"target_i": -23.0, "target_tp": -1.0, "target_lra": 7.0},
}


@dataclass(frozen=True)
class LoudnessMeasurement:
    input_i: float
    input_tp: float
    input_lra: float
    input_thresh: float
    output_i: Optional[float] = None
    output_tp: Optional[float] = None
    output_lra: Optional[float] = None
    output_thresh: Optional[float] = None
    normalization_type: str = "dynamic"
    target_offset: float = 0.0
    raw: Dict[str, Any] = field(default_factory=dict)

    @property
    def is_silent(self) -> bool:
        return not (
            math.isfinite(self.input_i)
            and math.isfinite(self.input_tp)
            and math.isfinite(self.input_lra)
            and math.isfinite(self.input_thresh)
        )


@dataclass(frozen=True)
class Ebur128Summary:
    integrated_lufs: float
    threshold_lufs: float
    lra_lu: float
    lra_threshold_lufs: float
    lra_low_lufs: float
    lra_high_lufs: float
    true_peak_dbtp: Optional[float] = None
    sample_peak_dbfs: Optional[float] = None


_EBUR128_SUMMARY_FIELDS = {
    "I": re.compile(r"^\s*I:\s*([-+]?\d+(?:\.\d+)?|-?inf)\s*LUFS\b", re.IGNORECASE),
    "Threshold": re.compile(r"^\s*Threshold:\s*([-+]?\d+(?:\.\d+)?|-?inf)\s*LUFS\b", re.IGNORECASE),
    "LRA": re.compile(r"^\s*LRA:\s*([-+]?\d+(?:\.\d+)?|-?inf)\s*LU\b", re.IGNORECASE),
    "LRA_low": re.compile(r"^\s*LRA\s+low:\s*([-+]?\d+(?:\.\d+)?|-?inf)\s*LUFS\b", re.IGNORECASE),
    "LRA_high": re.compile(r"^\s*LRA\s+high:\s*([-+]?\d+(?:\.\d+)?|-?inf)\s*LUFS\b", re.IGNORECASE),
    "True_peak": re.compile(r"^\s*True\s+peak:\s*([-+]?\d+(?:\.\d+)?|-?inf)\s*dBFS\b", re.IGNORECASE),
    "Peak": re.compile(r"^\s*Peak:\s*([-+]?\d+(?:\.\d+)?|-?inf)\s*dBFS\b", re.IGNORECASE),
}


def _to_float(value: Any, field_name: str, required: bool = True) -> Optional[float]:
    if value is None:
        if required:
            raise LoudnessParseError(f"Missing loudnorm JSON field: {field_name!r}")
        return None
    if isinstance(value, bool):
        raise LoudnessParseError(f"Invalid boolean value for {field_name!r}: {value!r}")
    if isinstance(value, (int, float)):
        return float(value)
    text = str(value).strip().lower()
    if text in ("-inf", "-infinity"):
        return float("-inf")
    if text in ("inf", "+inf", "infinity"):
        return float("inf")
    try:
        return float(text)
    except ValueError as exc:
        raise LoudnessParseError(
            f"Invalid numeric value for {field_name!r}: {value!r}"
        ) from exc


def parse_ffmpeg_loudnorm_json(text: str) -> LoudnessMeasurement:
    """
    Extract and validate the FFmpeg `loudnorm` JSON statistics block from either raw JSON
    or full noisy FFmpeg stderr output.
    """
    if not text or not text.strip():
        raise LoudnessParseError("Empty FFmpeg loudnorm output.")

    decoder = json.JSONDecoder()
    candidates: List[Dict[str, Any]] = []
    idx = 0
    while idx < len(text):
        brace = text.find("{", idx)
        if brace == -1:
            break
        try:
            obj, end_idx = decoder.raw_decode(text[brace:])
            if isinstance(obj, dict) and "input_i" in obj and "input_tp" in obj:
                candidates.append(obj)
            idx = brace + max(1, end_idx)
        except json.JSONDecodeError:
            idx = brace + 1

    if not candidates:
        raise LoudnessParseError("No FFmpeg loudnorm JSON statistics block found in output.")

    payload = candidates[-1]
    input_i = _to_float(payload.get("input_i"), "input_i", required=True)
    input_tp = _to_float(payload.get("input_tp"), "input_tp", required=True)
    input_lra = _to_float(payload.get("input_lra"), "input_lra", required=True)
    input_thresh = _to_float(payload.get("input_thresh"), "input_thresh", required=True)
    assert input_i is not None and input_tp is not None and input_lra is not None and input_thresh is not None

    target_offset = _to_float(payload.get("target_offset", 0.0), "target_offset", required=False)

    return LoudnessMeasurement(
        input_i=input_i,
        input_tp=input_tp,
        input_lra=input_lra,
        input_thresh=input_thresh,
        output_i=_to_float(payload.get("output_i"), "output_i", required=False),
        output_tp=_to_float(payload.get("output_tp"), "output_tp", required=False),
        output_lra=_to_float(payload.get("output_lra"), "output_lra", required=False),
        output_thresh=_to_float(payload.get("output_thresh"), "output_thresh", required=False),
        normalization_type=str(payload.get("normalization_type") or "dynamic").strip(),
        target_offset=0.0 if target_offset is None else target_offset,
        raw=dict(payload),
    )


def parse_ffmpeg_ebur128_summary(stderr_text: str) -> Ebur128Summary:
    """Parse FFmpeg `ebur128` stderr Summary section into an Ebur128Summary."""
    if not stderr_text or not stderr_text.strip():
        raise LoudnessParseError("Empty FFmpeg ebur128 stderr output.")

    summary_idx = stderr_text.rfind("Summary:")
    section = stderr_text[summary_idx:] if summary_idx != -1 else stderr_text

    extracted: Dict[str, float] = {}
    current_group = ""
    for line in section.splitlines():
        lowered = line.strip().lower()
        if lowered.startswith("integrated loudness:"):
            current_group = "integrated"
            continue
        if lowered.startswith("loudness range:"):
            current_group = "lra"
            continue
        if lowered.startswith("true peak:"):
            current_group = "true_peak"
            continue
        if lowered.startswith("sample peak:"):
            current_group = "sample_peak"
            continue

        if (m := _EBUR128_SUMMARY_FIELDS["I"].match(line)):
            val = _to_float(m.group(1), "I", required=True)
            assert val is not None
            extracted["I"] = val
        elif (m := _EBUR128_SUMMARY_FIELDS["Threshold"].match(line)):
            val = _to_float(m.group(1), "Threshold", required=True)
            assert val is not None
            if current_group == "lra":
                extracted["LRA_threshold"] = val
            else:
                extracted["Threshold"] = val
        elif (m := _EBUR128_SUMMARY_FIELDS["LRA"].match(line)):
            val = _to_float(m.group(1), "LRA", required=True)
            assert val is not None
            extracted["LRA"] = val
        elif (m := _EBUR128_SUMMARY_FIELDS["LRA_low"].match(line)):
            val = _to_float(m.group(1), "LRA_low", required=True)
            assert val is not None
            extracted["LRA_low"] = val
        elif (m := _EBUR128_SUMMARY_FIELDS["LRA_high"].match(line)):
            val = _to_float(m.group(1), "LRA_high", required=True)
            assert val is not None
            extracted["LRA_high"] = val
        elif (m := _EBUR128_SUMMARY_FIELDS["True_peak"].match(line)):
            val = _to_float(m.group(1), "True_peak", required=True)
            assert val is not None
            extracted["True_peak"] = val
        elif (m := _EBUR128_SUMMARY_FIELDS["Peak"].match(line)):
            val = _to_float(m.group(1), "Peak", required=True)
            assert val is not None
            if current_group == "true_peak":
                extracted["True_peak"] = val
            else:
                extracted["Peak"] = val

    required_keys = ("I", "Threshold", "LRA", "LRA_threshold", "LRA_low", "LRA_high")
    missing = [k for k in required_keys if k not in extracted]
    if missing:
        raise LoudnessParseError(
            f"Incomplete ebur128 summary; missing fields: {', '.join(missing)}"
        )

    return Ebur128Summary(
        integrated_lufs=extracted["I"],
        threshold_lufs=extracted["Threshold"],
        lra_lu=extracted["LRA"],
        lra_threshold_lufs=extracted["LRA_threshold"],
        lra_low_lufs=extracted["LRA_low"],
        lra_high_lufs=extracted["LRA_high"],
        true_peak_dbtp=extracted.get("True_peak"),
        sample_peak_dbfs=extracted.get("Peak"),
    )


def validate_loudness_targets(
    target_i: float,
    target_tp: float,
    target_lra: float,
) -> Tuple[float, float, float]:
    """Validate FFmpeg `loudnorm` target bounds."""
    ti = float(target_i)
    ttp = float(target_tp)
    tlra = float(target_lra)
    if not math.isfinite(ti) or not (-70.0 <= ti <= -5.0):
        raise LoudnessValidationError(f"target_i must be in [-70.0, -5.0] LUFS, got {target_i!r}")
    if not math.isfinite(ttp) or not (-9.0 <= ttp <= 0.0):
        raise LoudnessValidationError(f"target_tp must be in [-9.0, 0.0] dBTP, got {target_tp!r}")
    if not math.isfinite(tlra) or not (1.0 <= tlra <= 50.0):
        raise LoudnessValidationError(f"target_lra must be in [1.0, 50.0] LU, got {target_lra!r}")
    return (ti, ttp, tlra)


def _coerce_measurement(
    measurement: Union[LoudnessMeasurement, Mapping[str, Any]],
) -> LoudnessMeasurement:
    if isinstance(measurement, LoudnessMeasurement):
        return measurement
    if isinstance(measurement, Mapping):
        input_i = _to_float(measurement.get("input_i"), "input_i", required=True)
        input_tp = _to_float(measurement.get("input_tp"), "input_tp", required=True)
        input_lra = _to_float(measurement.get("input_lra"), "input_lra", required=True)
        input_thresh = _to_float(measurement.get("input_thresh"), "input_thresh", required=True)
        offset = _to_float(measurement.get("target_offset", 0.0), "target_offset", required=False)
        assert input_i is not None and input_tp is not None and input_lra is not None and input_thresh is not None
        return LoudnessMeasurement(
            input_i=input_i,
            input_tp=input_tp,
            input_lra=input_lra,
            input_thresh=input_thresh,
            target_offset=0.0 if offset is None else offset,
            raw=dict(measurement),
        )
    raise LoudnessValidationError(
        f"Expected LoudnessMeasurement or dict, got {type(measurement).__name__}"
    )


def build_loudnorm_pass1_filter(
    target_i: float = -14.0,
    target_tp: float = -1.0,
    target_lra: float = 11.0,
    dual_mono: bool = False,
) -> str:
    """Build FFmpeg pass-1 loudnorm analysis filter emitting JSON stats."""
    ti, ttp, tlra = validate_loudness_targets(target_i, target_tp, target_lra)
    parts = [
        f"I={ti:.2f}",
        f"TP={ttp:.2f}",
        f"LRA={tlra:.2f}",
        f"dual_mono={'true' if dual_mono else 'false'}",
        "print_format=json",
    ]
    return "loudnorm=" + ":".join(parts)


def build_loudnorm_filter(
    measurement: Optional[Union[LoudnessMeasurement, Mapping[str, Any]]] = None,
    target_i: float = -14.0,
    target_tp: float = -1.0,
    target_lra: float = 11.0,
    dual_mono: bool = False,
    linear: bool = True,
    print_format: str = "summary",
    allow_silence_fallback: bool = True,
) -> str:
    """
    Build an FFmpeg `loudnorm` filter string:
    - When `measurement` is provided (two-pass mode), embeds measured_I/TP/LRA/thresh/offset
      with `linear=true|false`.
    - When `measurement` is None (or silent when allow_silence_fallback=True), emits
      validated single-pass dynamic normalization.
    """
    ti, ttp, tlra = validate_loudness_targets(target_i, target_tp, target_lra)
    fmt = print_format.strip().lower()
    if fmt not in ("none", "json", "summary"):
        raise LoudnessValidationError(f"Invalid print_format: {print_format!r}")

    parts = [
        f"I={ti:.2f}",
        f"TP={ttp:.2f}",
        f"LRA={tlra:.2f}",
        f"dual_mono={'true' if dual_mono else 'false'}",
    ]

    if measurement is not None:
        stats = _coerce_measurement(measurement)
        if stats.is_silent or not math.isfinite(stats.target_offset):
            if not allow_silence_fallback:
                raise LoudnessValidationError(
                    "Cannot build two-pass loudnorm filter from silent/non-finite measurement."
                )
        else:
            if not (-99.0 <= stats.input_i <= 0.0):
                raise LoudnessValidationError(f"measured_I={stats.input_i} out of FFmpeg range [-99, 0].")
            if not (-99.0 <= stats.input_tp <= 99.0):
                raise LoudnessValidationError(f"measured_TP={stats.input_tp} out of FFmpeg range [-99, 99].")
            if not (0.0 <= stats.input_lra <= 99.0):
                raise LoudnessValidationError(f"measured_LRA={stats.input_lra} out of FFmpeg range [0, 99].")
            if not (-99.0 <= stats.input_thresh <= 0.0):
                raise LoudnessValidationError(f"measured_thresh={stats.input_thresh} out of FFmpeg range [-99, 0].")
            if not (-99.0 <= stats.target_offset <= 99.0):
                raise LoudnessValidationError(f"offset={stats.target_offset} out of FFmpeg range [-99, 99].")
            parts.extend(
                [
                    f"measured_I={stats.input_i:.2f}",
                    f"measured_TP={stats.input_tp:.2f}",
                    f"measured_LRA={stats.input_lra:.2f}",
                    f"measured_thresh={stats.input_thresh:.2f}",
                    f"offset={stats.target_offset:.2f}",
                    f"linear={'true' if linear else 'false'}",
                ]
            )

    parts.append(f"print_format={fmt}")
    return "loudnorm=" + ":".join(parts)


def build_ebur128_probe_args(
    input_path: str,
    peak_mode: str = "true",
    ffmpeg_bin: str = "ffmpeg",
) -> List[str]:
    mode = peak_mode.strip().lower()
    if mode not in ("none", "sample", "true", "sample+true"):
        raise LoudnessValidationError(f"Unsupported ebur128 peak_mode: {peak_mode!r}")
    return [
        ffmpeg_bin,
        "-hide_banner",
        "-nostats",
        "-i",
        input_path,
        "-vn",
        "-af",
        f"ebur128=peak={mode}",
        "-f",
        "null",
        "-",
    ]


def build_loudnorm_pass1_args(
    input_path: str,
    target_i: float = -14.0,
    target_tp: float = -1.0,
    target_lra: float = 11.0,
    dual_mono: bool = False,
    ffmpeg_bin: str = "ffmpeg",
) -> List[str]:
    af = build_loudnorm_pass1_filter(
        target_i=target_i,
        target_tp=target_tp,
        target_lra=target_lra,
        dual_mono=dual_mono,
    )
    return [
        ffmpeg_bin,
        "-hide_banner",
        "-nostats",
        "-i",
        input_path,
        "-vn",
        "-af",
        af,
        "-f",
        "null",
        "-",
    ]


def build_loudnorm_pass2_args(
    input_path: str,
    output_path: str,
    measurement: Union[LoudnessMeasurement, Mapping[str, Any]],
    target_i: float = -14.0,
    target_tp: float = -1.0,
    target_lra: float = 11.0,
    dual_mono: bool = False,
    sample_rate: int = 48000,
    audio_codec: str = "aac",
    audio_bitrate: str = "192k",
    ffmpeg_bin: str = "ffmpeg",
) -> List[str]:
    af = build_loudnorm_filter(
        measurement=measurement,
        target_i=target_i,
        target_tp=target_tp,
        target_lra=target_lra,
        dual_mono=dual_mono,
        linear=True,
        print_format="summary",
    )
    return [
        ffmpeg_bin,
        "-y",
        "-hide_banner",
        "-i",
        input_path,
        "-c:v",
        "copy",
        "-af",
        af,
        "-ar",
        str(int(sample_rate)),
        "-c:a",
        audio_codec,
        "-b:a",
        audio_bitrate,
        output_path,
    ]
