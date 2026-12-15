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
import shutil
import subprocess
import tempfile
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple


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
    """Build chained FFmpeg atempo filters for speeds in [0.25 .. 4.0]."""
    spd = max(0.25, min(4.0, float(speed or 1.0)))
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


def _escape_ffmpeg_sub_path(path: Path) -> str:
    raw = str(path.resolve()).replace("\\", "/")
    raw = raw.replace(":", "\\:")
    raw = raw.replace("'", "\\'")
    return raw


class FFmpegRenderEngine:
    """Production FFmpeg engine for Track 0 video, Track 1 audio, and Track 2 SRT burn-in."""

    def __init__(self, ffmpeg_binary: str = "ffmpeg", ffprobe_binary: str = "ffprobe"):
        self.ffmpeg_bin = ffmpeg_binary
        self.ffprobe_bin = ffprobe_binary

    def is_ffmpeg_available(self) -> bool:
        return shutil.which(self.ffmpeg_bin) is not None

    def resolve_dimensions(self, aspect_ratio: str) -> Tuple[int, int]:
        return ASPECT_RATIO_SIZES.get(aspect_ratio, (1920, 1080))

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
                timeout=6,
                check=False,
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
    ) -> str:
        """Build per-clip FFmpeg video filtergraph matching Editor Inspector parameters."""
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

        filters.append("fps=30")
        filters.append(
            f"scale={target_w}:{target_h}:force_original_aspect_ratio=decrease,"
            f"pad={target_w}:{target_h}:(ow-iw)/2:(oh-ih)/2:black,"
            f"setsar=1,format=yuv420p"
        )
        return ",".join(filters)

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
    ) -> Path:
        """Render Track 0 video, Track 1 external audio, and Track 2 SRT subtitles to MP4."""
        if not self.is_ffmpeg_available():
            raise RuntimeError(
                "FFmpeg was not found in system PATH. Install FFmpeg to render desktop exports."
            )

        target_w, target_h = self.resolve_dimensions(aspect_ratio)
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

        if not video_clips:
            raise ValueError("Timeline has no clips on Track 0 to render.")

        output_mp4 = Path(output_mp4)
        output_mp4.parent.mkdir(parents=True, exist_ok=True)
        meta_flags = self._build_metadata_flags(spoof_iphone_meta)

        with tempfile.TemporaryDirectory(prefix="tdocut_render_") as tmpdir:
            tmp_path = Path(tmpdir)
            segment_files: List[Path] = []
            total = len(video_clips)

            # 1. Pre-render each Track 0 clip with normalized 30fps CFR + 48kHz stereo PCM/AAC
            for idx, clip in enumerate(video_clips):
                if progress_callback:
                    pct = 10 + int(((idx + 0.5) / max(1, total)) * 55)
                    progress_callback(pct, f"Rendering segment {idx + 1}/{total}: {clip.name}")

                seg_out = tmp_path / f"seg_{idx:04d}.mp4"
                src_path = Path(clip.file_path)
                vf_chain = self.build_clip_filter_chain(
                    clip, target_w=target_w, target_h=target_h, inject_micro_noise=inject_micro_noise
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
                        af_parts = [_build_atempo_chain(spd), f"volume={vol:.3f}"]
                        if eq_filter:
                            af_parts.append(eq_filter)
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
                        "yuv420p",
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
                subprocess.run(cmd, check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
                segment_files.append(seg_out)

            # 2. Concatenate Track 0 video segments
            if progress_callback:
                progress_callback(70, "Concatenating timeline video & mixing audio tracks...")

            concat_txt = tmp_path / "concat_list.txt"
            with open(concat_txt, "w", encoding="utf-8") as f:
                for seg in segment_files:
                    safe_seg = str(seg.resolve()).replace("'", "\\'")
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

            valid_ext_audio = [ac for ac in audio_clips if Path(ac.file_path).exists()]
            filter_complex_parts: List[str] = []
            cmd_final: List[str] = [self.ffmpeg_bin, "-y", "-i", str(merged_video)]
            audio_labels: List[str] = ["[0:a]"]

            for a_idx, aclip in enumerate(valid_ext_audio, start=1):
                cmd_final.extend(
                    [
                        "-ss",
                        f"{max(0.0, aclip.source_in):.3f}",
                        "-t",
                        f"{max(0.1, aclip.duration):.3f}",
                        "-i",
                        str(Path(aclip.file_path)),
                    ]
                )
                delay_ms = max(0, int(round(aclip.start_time * 1000)))
                a_vol = max(0.0, min(2.0, float(aclip.volume) / 100.0))
                a_spd = max(0.25, min(4.0, float(aclip.speed or 1.0)))
                lbl = f"[exta{a_idx}]"
                filter_complex_parts.append(
                    f"[{a_idx}:a]{_build_atempo_chain(a_spd)},volume={a_vol:.3f},"
                    f"adelay={delay_ms}|{delay_ms},aresample=48000{lbl}"
                )
                audio_labels.append(lbl)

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

            def _build_encode_tail(vcodec: str) -> List[str]:
                can_stream_copy = (vcodec == "libx264") and not final_vf_filters and not use_filter_complex and len(audio_labels) == 1
                v_flags = (
                    ["-c:v", "copy"]
                    if can_stream_copy
                    else FFmpegRenderEngine.build_cfr_video_flags(vcodec)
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
                )
            except subprocess.CalledProcessError:
                subprocess.run(
                    [*cmd_final, *_build_encode_tail("libx264")],
                    check=True,
                    stdout=subprocess.PIPE,
                    stderr=subprocess.PIPE,
                )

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
    def build_cfr_video_flags(vcodec: str = "libx264", fps: int = 30, bitrate: str = "14M") -> List[str]:
        """Build constant-frame-rate video encoder flags preventing 0.8s startup stalls."""
        safe_fps = max(1, int(fps))
        return ["-c:v", vcodec, "-r", str(safe_fps), "-vsync", "cfr", "-b:v", bitrate, "-pix_fmt", "yuv420p"]
