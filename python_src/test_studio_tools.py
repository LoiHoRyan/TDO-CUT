# -*- coding: utf-8 -*-
import math
import shutil
import struct
import subprocess
import sys
import tempfile
import unittest
import wave
import xml.etree.ElementTree as ET
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from edl_fcpxml_exporter import (  # noqa: E402
    TimelineExportError,
    export_cmx3600_edl,
    export_fcpxml_v1_10,
    export_project_timeline,
    format_edl_timecode,
    seconds_to_rational_time,
)
from project_validator import (  # noqa: E402
    ProjectValidationError,
    repair_same_track_overlaps,
    validate_project_readiness,
)
from proxy_generator import (  # noqa: E402
    MediaProbeSpec,
    ProxyPlannerError,
    build_proxy_ffmpeg_command,
    compute_proxy_dimensions,
    evaluate_proxy_need,
    plan_proxy_batch,
    plan_proxy_job,
)
from thumbnail_strip import (  # noqa: E402
    ThumbnailStripError,
    build_contact_sheet_command,
    build_timeline_strip_commands,
    build_webvtt_sprite_cues,
    compute_sprite_geometry,
)
from video_scopes import analyze_rgba_scopes, rec709_luma_u8  # noqa: E402
from waveform_peaks import (  # noqa: E402
    WaveformExtractionError,
    build_pcm_extract_ffmpeg_command,
    downsample_waveform_peaks,
    extract_media_peaks_with_ffmpeg,
    extract_wav_peaks,
    pcm_bytes_to_floats,
)


class ProxyGeneratorTests(unittest.TestCase):
    def test_compute_proxy_dimensions_landscape_and_portrait(self) -> None:
        self.assertEqual(compute_proxy_dimensions(3840, 2160, "540p"), (960, 540))
        self.assertEqual(compute_proxy_dimensions(1920, 1080, "720p"), (1280, 720))
        self.assertEqual(compute_proxy_dimensions(1080, 1920, "540p"), (540, 960))
        # Never upscale small sources
        self.assertEqual(compute_proxy_dimensions(640, 360, "720p"), (640, 360))
        with self.assertRaises(ProxyPlannerError):
            compute_proxy_dimensions(0, 1080, "540p")
        with self.assertRaises(ProxyPlannerError):
            compute_proxy_dimensions(1920, 1080, "1080p")

    def test_evaluate_proxy_need_and_dry_run_batch(self) -> None:
        uhd = MediaProbeSpec(
            source_path="media/uhd_scene.mov",
            width=3840,
            height=2160,
            fps=59.94,
            duration_sec=20.0,
            bitrate_mbps=65.0,
            codec="hevc",
        )
        light = MediaProbeSpec(
            source_path="media/light_clip.mp4",
            width=1280,
            height=720,
            fps=30.0,
            duration_sec=10.0,
            bitrate_mbps=4.0,
            codec="h264",
        )
        need_uhd, tier_uhd, reasons_uhd = evaluate_proxy_need(uhd, policy="auto")
        self.assertTrue(need_uhd)
        self.assertEqual(tier_uhd, "540p")
        self.assertIn("4k_uhd", reasons_uhd)
        self.assertIn("heavy_codec", reasons_uhd)

        need_light, _, reasons_light = evaluate_proxy_need(light, policy="auto")
        self.assertFalse(need_light)
        self.assertEqual(reasons_light, ["below_threshold"])

        batch = plan_proxy_batch([uhd, light], output_dir="cache/proxies", codec="hevc", policy="auto")
        self.assertTrue(batch["dry_run"])
        self.assertEqual(batch["total_items"], 2)
        self.assertEqual(batch["proxy_needed_count"], 1)
        self.assertEqual(batch["skipped_count"], 1)
        self.assertGreater(batch["total_estimated_proxy_bytes"], 0)

        uhd_plan = batch["plans"][0]
        self.assertEqual(uhd_plan["ffmpeg_codec"], "libx265")
        self.assertIn("-tag:v", uhd_plan["command"])
        self.assertIn("hvc1", uhd_plan["command"])
        self.assertIn("-fps_mode", uhd_plan["command"])
        self.assertIn("cfr", uhd_plan["command"])
        self.assertNotIn("-vsync", uhd_plan["command"])

    def test_build_proxy_command_validation(self) -> None:
        cmd = build_proxy_ffmpeg_command(
            input_path="in/video.mp4",
            output_path="out/proxy.mp4",
            target_width=960,
            target_height=540,
            codec="h264",
            has_audio=False,
        )
        self.assertIn("libx264", cmd)
        self.assertIn("-an", cmd)
        self.assertIn("-fps_mode", cmd)
        self.assertNotIn("-vsync", cmd)

        with self.assertRaises(ProxyPlannerError):
            build_proxy_ffmpeg_command("in.mp4", "out.mp4", 961, 540)
        with self.assertRaises(ProxyPlannerError):
            plan_proxy_job(MediaProbeSpec("bad\npath.mp4", 1920, 1080))


class WaveformPeaksTests(unittest.TestCase):
    def test_pcm_bytes_decoding_widths_and_downsampler(self) -> None:
        # 16-bit signed stereo (left=0.5, right=-0.5 -> mono avg 0.0; max_abs -> 0.5)
        s16 = struct.pack("<hh", 16384, -16384)
        self.assertAlmostEqual(pcm_bytes_to_floats(s16, 2, 2, "mono")[0], 0.0, places=4)
        self.assertAlmostEqual(abs(pcm_bytes_to_floats(s16, 2, 2, "max_abs")[0]), 0.5, places=4)

        # 8-bit unsigned mono (0 -> -1.0, 128 -> 0.0, 255 -> ~0.992)
        u8 = bytes([0, 128, 255])
        floats8 = pcm_bytes_to_floats(u8, 1, 1)
        self.assertAlmostEqual(floats8[0], -1.0, places=3)
        self.assertAlmostEqual(floats8[1], 0.0, places=3)
        self.assertGreater(floats8[2], 0.98)

        # 24-bit signed LE mono (+0.5 and -0.5)
        pos24 = (4194304).to_bytes(3, "little", signed=True)
        neg24 = (-4194304).to_bytes(3, "little", signed=True)
        floats24 = pcm_bytes_to_floats(pos24 + neg24, 3, 1)
        self.assertAlmostEqual(floats24[0], 0.5, places=4)
        self.assertAlmostEqual(floats24[1], -0.5, places=4)

        ds = downsample_waveform_peaks([0.1, -0.2, 0.5, -0.4, 0.25, -0.25], target_buckets=3, normalize=True)
        self.assertEqual(ds["bucket_count"], 3)
        self.assertAlmostEqual(ds["max_abs_peak"], 0.5, places=4)
        self.assertEqual(max(ds["abs_peaks"]), 1.0)
        for b in ds["buckets"]:
            self.assertLessEqual(b.rms, b.abs_peak + 1e-6)

    def test_extract_wav_peaks_from_generated_sine_wav(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            wav_path = Path(tmpdir) / "tone.wav"
            sr = 8000
            dur_sec = 0.5
            n_frames = int(sr * dur_sec)
            with wave.open(str(wav_path), "wb") as wf:
                wf.setnchannels(1)
                wf.setsampwidth(2)
                wf.setframerate(sr)
                frames = bytearray()
                for i in range(n_frames):
                    amp = 0.5 if i < n_frames // 2 else 0.1
                    sample = int(amp * 32767.0 * math.sin(2.0 * math.pi * 440.0 * i / sr))
                    frames.extend(struct.pack("<h", sample))
                wf.writeframes(bytes(frames))

            res = extract_wav_peaks(wav_path, target_buckets=20, normalize=True)
            self.assertEqual(res.sample_rate, 8000)
            self.assertEqual(res.channels, 1)
            self.assertEqual(res.bucket_count, 20)
            self.assertAlmostEqual(res.duration_sec, 0.5, places=3)
            self.assertGreater(res.abs_peaks[2], res.abs_peaks[15] * 2.0)

        with self.assertRaises(WaveformExtractionError):
            downsample_waveform_peaks([0.1, 0.2], target_buckets=0)
        with self.assertRaises(WaveformExtractionError):
            build_pcm_extract_ffmpeg_command("")


class ThumbnailStripTests(unittest.TestCase):
    def test_sprite_geometry_and_webvtt_cues(self) -> None:
        layout = compute_sprite_geometry(
            duration_sec=25.0,
            interval_sec=5.0,
            tile_width=160,
            tile_height=90,
            columns=3,
            max_tiles=100,
        )
        self.assertEqual(layout.tile_count, 5)
        self.assertEqual(layout.columns, 3)
        self.assertEqual(layout.rows, 2)
        self.assertEqual(layout.sheet_width, 480)
        self.assertEqual(layout.sheet_height, 180)
        self.assertEqual((layout.tiles[3].x, layout.tiles[3].y), (0, 90))
        self.assertEqual((layout.tiles[4].x, layout.tiles[4].y), (160, 90))

        vtt = build_webvtt_sprite_cues(layout, "sprites/preview.jpg")
        self.assertTrue(vtt.startswith("WEBVTT"))
        self.assertIn("sprites/preview.jpg#xywh=160,90,160,90", vtt)

        # Max tiles clamping
        clamped = compute_sprite_geometry(duration_sec=1000.0, interval_sec=1.0, max_tiles=50)
        self.assertEqual(clamped.tile_count, 50)
        self.assertAlmostEqual(clamped.interval_sec, 20.0, places=2)

    def test_contact_sheet_and_strip_commands_ffmpeg9(self) -> None:
        cmd, layout = build_contact_sheet_command(
            input_path="media/demo.mp4",
            output_path="out/sheet.jpg",
            duration_sec=12.0,
            interval_sec=2.0,
            columns=3,
        )
        self.assertEqual(layout.tile_count, 6)
        self.assertIn("-fps_mode", cmd)
        self.assertNotIn("-vsync", cmd)
        self.assertIn("-q:v", cmd)
        self.assertTrue(any("tile=3x2" in part for part in cmd))

        strip_cmd = build_timeline_strip_commands(
            input_path="media/demo.mp4",
            output_pattern="out/thumb_%03d.jpg",
            duration_sec=10.0,
            tile_count=5,
        )
        self.assertIn("-fps_mode", strip_cmd)
        self.assertNotIn("-vsync", strip_cmd)
        self.assertIn("5", strip_cmd)

        with self.assertRaises(ThumbnailStripError):
            compute_sprite_geometry(duration_sec=-1.0)
        with self.assertRaises(ThumbnailStripError):
            compute_sprite_geometry(duration_sec=10.0, tile_width=161)


class EdlFcpxmlExporterTests(unittest.TestCase):
    def setUp(self) -> None:
        self.project = {
            "id": "proj_01",
            "name": "Studio Demo Edit",
            "aspectRatio": "16:9",
            "fps": 30,
            "clips": [
                {
                    "id": "v1",
                    "name": "01_Intro.mp4",
                    "trackIndex": 0,
                    "startTime": 0.0,
                    "duration": 4.0,
                    "sourceIn": 1.0,
                    "sourceDuration": 20.0,
                    "speed": 1.0,
                    "filePath": "media/01_Intro.mp4",
                },
                {
                    "id": "v2",
                    "name": "02_Broll.mp4",
                    "trackIndex": 0,
                    "startTime": 5.0,
                    "duration": 3.0,
                    "sourceIn": 0.0,
                    "sourceDuration": 12.0,
                    "speed": 1.5,
                    "transitionType": "cross_dissolve",
                    "transitionDuration": 0.5,
                    "filePath": "media/02_Broll.mp4",
                },
                {
                    "id": "a1",
                    "name": "BGM_Bed.wav",
                    "trackIndex": 1,
                    "startTime": 0.0,
                    "duration": 8.0,
                    "sourceIn": 0.0,
                    "filePath": "media/BGM_Bed.wav",
                },
                {
                    "id": "s1",
                    "name": "Cap_01",
                    "trackIndex": 2,
                    "startTime": 0.5,
                    "duration": 2.5,
                    "subtitleText": "Xin chào mọi người\nWelcome everyone",
                },
            ],
        }

    def test_timecode_and_rational_time_formatting(self) -> None:
        self.assertEqual(format_edl_timecode(65.5, 30.0), "00:01:05:15")
        self.assertEqual(seconds_to_rational_time(0.0, 30.0), "0s")
        self.assertEqual(seconds_to_rational_time(4.0, 30.0), "4s")
        self.assertEqual(seconds_to_rational_time(2.5, 30.0), "5/2s")
        self.assertEqual(seconds_to_rational_time(1.0 / 23.976, 23.976), "1001/24000s")
        self.assertEqual(seconds_to_rational_time(1.0, 23.976), "1001/1000s")

    def test_cmx3600_edl_and_fcpxml_v1_10_export(self) -> None:
        edl = export_cmx3600_edl(self.project)
        self.assertIn("TITLE: STUDIO DEMO EDIT", edl)
        self.assertIn("FCM: NON-DROP FRAME", edl)
        self.assertIn("00:00:01:00 00:00:05:00 00:00:00:00 00:00:04:00", edl)
        self.assertIn("* SPEED FACTOR: 1.500", edl)
        self.assertIn("* FROM CLIP NAME: BGM_Bed.wav", edl)

        xml_text = export_fcpxml_v1_10(self.project)
        self.assertTrue(xml_text.startswith('<?xml version="1.0" encoding="UTF-8"?>'))
        self.assertIn("<!DOCTYPE fcpxml>", xml_text)

        # Strip DOCTYPE to parse with ElementTree and validate XML hierarchy
        xml_no_doctype = xml_text.replace("<!DOCTYPE fcpxml>\n", "")
        root = ET.fromstring(xml_no_doctype)
        self.assertEqual(root.tag, "fcpxml")
        self.assertEqual(root.attrib.get("version"), "1.10")

        spine = root.find("./library/event/project/sequence/spine")
        self.assertIsNotNone(spine)
        spine_children = list(spine)  # type: ignore[arg-type]
        self.assertEqual([el.tag for el in spine_children], ["asset-clip", "gap", "asset-clip"])

        # Check timeMap on sped-up clip v2 and connected audio/title lanes
        self.assertIsNotNone(spine_children[2].find("timeMap"))
        first_clip = spine_children[0]
        lanes = {el.attrib.get("lane"): el.tag for el in first_clip}
        self.assertEqual(lanes.get("-1"), "asset-clip")
        self.assertEqual(lanes.get("1"), "title")

        self.assertEqual(export_project_timeline(self.project, "edl"), edl)
        with self.assertRaises(TimelineExportError):
            export_project_timeline(self.project, "invalid_fmt")


class ProjectValidatorTests(unittest.TestCase):
    def test_valid_bilingual_project_is_export_ready(self) -> None:
        proj = {
            "aspectRatio": "16:9",
            "fps": 30,
            "colorSpace": "rec709",
            "clips": [
                {
                    "id": "v1",
                    "name": "Intro",
                    "trackIndex": 0,
                    "startTime": 0.0,
                    "duration": 4.0,
                    "sourceIn": 0.0,
                    "sourceDuration": 10.0,
                    "speed": 1.0,
                    "volume": 100,
                    "filePath": "media/intro.mp4",
                },
                {
                    "id": "v2",
                    "name": "Main",
                    "trackIndex": 0,
                    "startTime": 4.0,
                    "duration": 4.0,
                    "sourceIn": 1.0,
                    "sourceDuration": 10.0,
                    "speed": 1.0,
                    "volume": 100,
                    "filePath": "media/main.mp4",
                },
                {
                    "id": "c1",
                    "name": "Sub 1",
                    "trackIndex": 2,
                    "startTime": 0.5,
                    "duration": 3.0,
                    "subtitleText": "Xin chào các bạn\nHello friends",
                },
            ],
        }
        report = validate_project_readiness(proj, require_bilingual=True, strict_media_refs=True)
        self.assertTrue(report.ready_for_export)
        self.assertEqual(report.error_count, 0)
        self.assertEqual(report.warning_count, 0)
        self.assertEqual(report.bilingual_caption_stats["bilingual"], 1)
        self.assertTrue(report.bilingual_caption_stats["parity_ok"])

    def test_catches_bounds_overlaps_and_bilingual_gaps(self) -> None:
        bad_proj = {
            "aspectRatio": "9:16",
            "fps": 30,
            "clips": [
                {
                    "id": "v1",
                    "trackIndex": 0,
                    "startTime": 0.0,
                    "duration": 5.0,
                    "sourceIn": 6.0,
                    "sourceDuration": 8.0,
                    "speed": 1.0,
                    "muted": True,
                },
                {
                    "id": "v2",
                    "trackIndex": 0,
                    "startTime": 4.0,
                    "duration": 3.0,
                    "sourceIn": 0.0,
                    "muted": True,
                },
                {
                    "id": "c1",
                    "trackIndex": 2,
                    "startTime": 0.2,
                    "duration": 2.0,
                    "subtitleText": "Only single language line",
                },
            ],
        }
        report = validate_project_readiness(bad_proj, require_bilingual=True, strict_media_refs=True)
        self.assertFalse(report.ready_for_export)
        codes = {issue.code for issue in report.issues}
        self.assertIn("SOURCE_BOUNDS_EXCEEDED", codes)
        self.assertIn("TRACK0_OVERLAP", codes)
        self.assertIn("BILINGUAL_PARITY_MISSING", codes)
        self.assertIn("MISSING_MEDIA_REF", codes)
        self.assertIn("SILENT_TIMELINE", codes)

        with self.assertRaises(ProjectValidationError):
            validate_project_readiness(bad_proj, max_caption_cps=-5)

    def test_repair_same_track_overlaps_shifts_colliding_clips_per_track(self) -> None:
        raw_clips = [
            {"id": "v1", "trackIndex": 0, "startTime": 0.0, "duration": 3.0},
            {"id": "v2", "trackIndex": 0, "startTime": 2.5, "duration": 2.0},
            {"id": "t1", "trackIndex": 2, "startTime": 1.0, "duration": 1.5},
            {"id": "t2", "trackIndex": 2, "startTime": 2.0, "duration": 1.0},
        ]
        repaired, adjusted = repair_same_track_overlaps(raw_clips, min_gap_sec=0.05)
        self.assertEqual(adjusted, 2)
        by_id = {c["id"]: c for c in repaired}
        self.assertAlmostEqual(by_id["v2"]["startTime"], 3.05, places=3)
        self.assertAlmostEqual(by_id["t2"]["startTime"], 2.55, places=3)
        # Input clips must remain untouched
        self.assertEqual(raw_clips[1]["startTime"], 2.5)


class OptionalFfmpeg9SmokeTests(unittest.TestCase):
    @unittest.skipUnless(shutil.which("ffmpeg"), "FFmpeg binary not found in PATH")
    def test_ffmpeg9_proxy_thumbnail_and_waveform_smoke(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp = Path(tmpdir)
            src = tmp / "sample_src.mp4"
            # Generate 1s synthetic 1280x720 video + 440Hz sine audio
            gen = subprocess.run(
                [
                    "ffmpeg",
                    "-hide_banner",
                    "-y",
                    "-f",
                    "lavfi",
                    "-i",
                    "testsrc2=size=1280x720:rate=30:duration=1",
                    "-f",
                    "lavfi",
                    "-i",
                    "sine=frequency=440:sample_rate=48000:duration=1",
                    "-c:v",
                    "libx264",
                    "-preset",
                    "ultrafast",
                    "-pix_fmt",
                    "yuv420p",
                    "-c:a",
                    "aac",
                    str(src),
                ],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                check=False,
            )
            self.assertEqual(gen.returncode, 0, gen.stderr.decode("utf-8", errors="replace"))

            proxy_out = tmp / "proxy_540p.mp4"
            proxy_cmd = build_proxy_ffmpeg_command(str(src), str(proxy_out), 960, 540, preset="ultrafast")
            p_res = subprocess.run(proxy_cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=False)
            self.assertEqual(p_res.returncode, 0, p_res.stderr.decode("utf-8", errors="replace"))
            self.assertTrue(proxy_out.is_file() and proxy_out.stat().st_size > 0)

            sheet_out = tmp / "sheet.jpg"
            sheet_cmd, _ = build_contact_sheet_command(str(src), str(sheet_out), duration_sec=1.0, interval_sec=0.5, columns=2)
            s_res = subprocess.run(sheet_cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=False)
            self.assertEqual(s_res.returncode, 0, s_res.stderr.decode("utf-8", errors="replace"))
            self.assertTrue(sheet_out.is_file() and sheet_out.stat().st_size > 0)

            peaks = extract_media_peaks_with_ffmpeg(src, target_buckets=16, sample_rate=8000)
            self.assertEqual(peaks.bucket_count, 16)
            self.assertGreater(peaks.max_abs_peak, 0.05)


class VideoScopesTests(unittest.TestCase):
    def test_analyze_rgba_scopes_legal_clip_crush_and_parade(self) -> None:
        pixels = bytearray()
        for _ in range(4):
            pixels.extend([128, 128, 128, 255])
        for _ in range(2):
            pixels.extend([255, 255, 255, 255])
        for _ in range(2):
            pixels.extend([4, 4, 4, 255])

        analysis = analyze_rgba_scopes(pixels, width=4, height=2, parade_columns=4)
        self.assertTrue(analysis.summary.valid)
        self.assertEqual(analysis.summary.pixel_count, 8)
        self.assertEqual(sum(analysis.luma_hist), 8)
        self.assertAlmostEqual(analysis.summary.broadcast_legal_pct, 50.0, places=3)
        self.assertAlmostEqual(analysis.summary.clipped_white_pct, 25.0, places=3)
        self.assertAlmostEqual(analysis.summary.crushed_black_pct, 25.0, places=3)
        self.assertEqual(len(analysis.parade), 4)
        self.assertEqual(analysis.red_hist[128], 4)
        self.assertEqual(analysis.luma_hist[rec709_luma_u8(128, 128, 128)], 4)


if __name__ == "__main__":
    unittest.main()
