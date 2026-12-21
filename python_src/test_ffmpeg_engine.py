# -*- coding: utf-8 -*-
import json
import math
import shutil
import struct
import subprocess
import sys
import tempfile
import unittest
import wave
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from ffmpeg_engine import (
    ClipData,
    FFmpegRenderEngine,
    FFmpegValidationError,
    _build_atempo_chain,
    _escape_ffmpeg_sub_path,
    escape_filtergraph_value,
    normalize_color_space,
)
from studio_cli_bridge import (
    detect_beats_from_pcm_s16le,
    parse_ffmpeg_scene_showinfo,
    parse_ffmpeg_silencedetect,
    parse_ffprobe_output,
    run_cli,
)


class FFmpegEngineTests(unittest.TestCase):
    def test_resolve_dimensions_aspect_ratios(self) -> None:
        engine = FFmpegRenderEngine()
        self.assertEqual(engine.resolve_dimensions("16:9"), (1920, 1080))
        self.assertEqual(engine.resolve_dimensions("9:16"), (1080, 1920))
        self.assertEqual(engine.resolve_dimensions("1:1"), (1080, 1080))
        self.assertEqual(engine.resolve_dimensions("4:3"), (1440, 1080))
        self.assertEqual(engine.resolve_dimensions("3:4"), (1080, 1440))

    def test_build_atempo_chain_bounds(self) -> None:
        self.assertEqual(_build_atempo_chain(1.0), "anull")
        chain_fast = _build_atempo_chain(4.0)
        self.assertIn("atempo=2.0", chain_fast)
        chain_slow = _build_atempo_chain(0.25)
        self.assertIn("atempo=0.5", chain_slow)

    def test_build_clip_filter_chain_flags(self) -> None:
        engine = FFmpegRenderEngine()
        clip = ClipData(
            clip_id="c1",
            name="Scene.mp4",
            file_path="demo.mp4",
            track_index=0,
            start_time=0.0,
            duration=3.5,
            source_in=1.0,
            speed=1.5,
            flip_h=True,
            flip_v=True,
            rotation=90.0,
            brightness=10.0,
            contrast=20.0,
            saturation=15.0,
        )
        vf = engine.build_clip_filter_chain(clip, 1080, 1920, inject_micro_noise=True)
        self.assertIn("hflip", vf)
        self.assertIn("vflip", vf)
        self.assertIn("rotate=1.57080", vf)
        self.assertIn("setpts=", vf)
        self.assertIn("eq=", vf)
        self.assertIn("noise=alls=1", vf)

    def test_export_timeline_to_edl_cmx3600(self) -> None:
        clips = [
            ClipData(
                clip_id="c1",
                name="CamA_01.mp4",
                file_path="CamA_01.mp4",
                track_index=0,
                start_time=0.0,
                duration=3.0,
                source_in=1.0,
                speed=1.0,
            ),
            ClipData(
                clip_id="s1",
                name="Sub1",
                file_path="",
                track_index=2,
                start_time=0.5,
                duration=2.0,
                subtitle_text="Hello",
            ),
        ]
        edl = FFmpegRenderEngine.export_timeline_to_edl(clips, title="Spring Vlog", fps=30)
        self.assertIn("TITLE: SPRING VLOG", edl)
        self.assertIn("FCM: NON-DROP FRAME", edl)
        self.assertIn("00:00:01:00 00:00:04:00 00:00:00:00 00:00:03:00", edl)
        self.assertNotIn("Sub1", edl)

    def test_build_audio_eq_filter_bands(self) -> None:
        clip = ClipData(
            clip_id="a1",
            name="Voice.wav",
            file_path="voice.wav",
            track_index=1,
            start_time=0.0,
            duration=4.0,
        )
        setattr(clip, "eq_low_db", 5.0)
        setattr(clip, "eq_mid_db", -2.5)
        setattr(clip, "eq_high_db", 4.0)
        eq = FFmpegRenderEngine.build_audio_eq_filter(clip)
        self.assertIn("equalizer=f=120", eq)
        self.assertIn("g=5.0", eq)
        self.assertIn("equalizer=f=1000", eq)
        self.assertIn("equalizer=f=6000", eq)

    def test_build_clip_filter_chain_stabilize_crop(self) -> None:
        engine = FFmpegRenderEngine()
        clip = ClipData(
            clip_id="v_stab",
            name="Walk.mp4",
            file_path="walk.mp4",
            track_index=0,
            start_time=0.0,
            duration=2.0,
        )
        setattr(clip, "stabilize_level", "most_stable")
        vf = engine.build_clip_filter_chain(clip, 1920, 1080, inject_micro_noise=False)
        self.assertIn("crop=iw/1.120:ih/1.120", vf)

    def test_export_youtube_chapters(self) -> None:
        clips = [
            ClipData(clip_id="c1", name="01_Intro.mp4", file_path="a.mp4", track_index=0, start_time=0.0, duration=10.0),
            ClipData(clip_id="c2", name="Demo_Setup.mp4", file_path="b.mp4", track_index=0, start_time=65.0, duration=20.0),
        ]
        chapters = FFmpegRenderEngine.export_youtube_chapters(clips)
        self.assertEqual(chapters, "00:00 01_Intro\n01:05 Demo_Setup\n")

    def test_motif_frame_metrics_and_sfx_alignment(self) -> None:
        metrics = FFmpegRenderEngine.compute_motif_frame_metrics(2.5, 5.0)
        self.assertEqual(metrics["pct"], 50)
        self.assertAlmostEqual(metrics["progress"], 0.5, places=4)
        self.assertGreater(metrics["eased_progress"], 0.85)
        self.assertEqual(FFmpegRenderEngine.align_sfx_peak_to_impact(5.0, 2.35), 2.65)
        self.assertEqual(FFmpegRenderEngine.align_sfx_peak_to_impact(0.1, 1.0), 0.0)
        self.assertEqual(FFmpegRenderEngine.build_lufs_loudnorm_filter(-14), "loudnorm=I=-14:TP=-1.5:LRA=11")

    def test_compute_timeline_diff(self) -> None:
        before = [
            ClipData(clip_id="c1", name="Intro", file_path="a.mp4", track_index=0, start_time=0.0, duration=5.0),
            ClipData(clip_id="c2", name="Pause", file_path="b.mp4", track_index=0, start_time=5.0, duration=2.0),
        ]
        after = [
            ClipData(clip_id="c1", name="Intro", file_path="a.mp4", track_index=0, start_time=0.0, duration=3.0),
            ClipData(clip_id="c3", name="Title", file_path="", track_index=2, start_time=0.2, duration=2.5, subtitle_text="HOOK"),
        ]
        diff = FFmpegRenderEngine.compute_timeline_diff(before, after)
        self.assertTrue(diff["has_changes"])
        self.assertEqual(diff["added_count"], 1)
        self.assertEqual(diff["modified_count"], 1)
        self.assertEqual(diff["removed_count"], 1)

    def test_balance_caption_clauses_and_ffprobe_args(self) -> None:
        sentence = "Hôm nay chúng ta sẽ khám phá quy trình dựng phim tự động và xuất video chuẩn 4K nét."
        clauses = FFmpegRenderEngine.balance_caption_clauses(sentence, max_words=7)
        self.assertGreaterEqual(len(clauses), 2)
        for clause in clauses:
            self.assertLessEqual(len(clause.split()), 9)
        self.assertIn("-show_streams", FFmpegRenderEngine.build_ffprobe_args("demo.mp4"))
        self.assertIn("r_frame_rate", " ".join(FFmpegRenderEngine.build_verify_output_args("out.mp4")))
        cfr_flags = FFmpegRenderEngine.build_cfr_video_flags("libx264", 30, "14M")
        self.assertEqual(cfr_flags, ["-c:v", "libx264", "-r", "30", "-fps_mode", "cfr", "-b:v", "14M", "-pix_fmt", "yuv420p"])

    def test_clip_clone_motif_and_diff_metadata(self) -> None:
        clip = ClipData(
            clip_id="m1",
            name="Motif:lower_third",
            file_path="",
            track_index=2,
            start_time=1.0,
            duration=3.0,
            subtitle_text="TDO CUT",
        )
        setattr(clip, "motif_preset", "lower_third")
        setattr(clip, "diff_status", "added")
        cloned = clip.clone_with(duration=4.5)
        self.assertEqual(getattr(cloned, "motif_preset", ""), "lower_third")
        self.assertEqual(getattr(cloned, "diff_status", ""), "added")
        self.assertEqual(cloned.duration, 4.5)

    def test_strict_filtergraph_escaping_and_control_char_rejection(self) -> None:
        escaped = escape_filtergraph_value(r"C:\Users\O'Brien\sub[1],v=2;test.srt")
        self.assertIn(r"\\", escaped)
        self.assertIn(r"\:", escaped)
        self.assertIn(r"\'", escaped)
        self.assertIn(r"\,", escaped)
        self.assertIn(r"\;", escaped)
        self.assertIn(r"\[", escaped)
        self.assertIn(r"\]", escaped)
        self.assertIn(r"\=", escaped)

        sub_path = _escape_ffmpeg_sub_path(Path("dir[a]/cap's,1;2.srt"))
        self.assertIn(r"\,", sub_path)
        self.assertIn(r"\'", sub_path)
        self.assertIn(r"\[", sub_path)

        with self.assertRaises(FFmpegValidationError):
            escape_filtergraph_value("bad\nfilter=1")
        with self.assertRaises(FFmpegValidationError):
            escape_filtergraph_value("bad\x00null")

    def test_audio_crossfade_and_atempo_validation(self) -> None:
        cf_eq = FFmpegRenderEngine.build_audio_crossfade_filter(fade_sec=0.75, equal_power=True)
        self.assertEqual(cf_eq, "[0:a][1:a]acrossfade=d=0.750:c1=qsin:c2=qsin[aout]")

        cf_lin = FFmpegRenderEngine.build_audio_crossfade_filter(fade_sec=0.4, equal_power=False)
        self.assertEqual(cf_lin, "[0:a][1:a]acrossfade=d=0.400:c1=tri:c2=tri[aout]")

        seq_graph, seq_out = FFmpegRenderEngine.build_audio_crossfade_sequence(
            ["[a1]", "[a2]", "[a3]"], fade_sec=0.5, equal_power=True
        )
        self.assertEqual(seq_out, "[acfade_out]")
        self.assertIn("[a1][a2]acrossfade=d=0.500:c1=qsin:c2=qsin[acfade_1]", seq_graph)
        self.assertIn("[acfade_1][a3]acrossfade=d=0.500:c1=qsin:c2=qsin[acfade_out]", seq_graph)

        afade = FFmpegRenderEngine.build_clip_audio_fade_filter(4.0, fade_in=0.5, fade_out=0.6, equal_power=True)
        self.assertIn("afade=t=in:st=0:d=0.500:curve=qsin", afade)
        self.assertIn("afade=t=out:st=3.400:d=0.600:curve=qsin", afade)

        with self.assertRaises(FFmpegValidationError):
            _build_atempo_chain(0.0)
        with self.assertRaises(FFmpegValidationError):
            _build_atempo_chain(float("nan"))
        with self.assertRaises(FFmpegValidationError):
            FFmpegRenderEngine.build_audio_crossfade_filter(fade_sec=-1.0)
        with self.assertRaises(FFmpegValidationError):
            FFmpegRenderEngine.build_audio_crossfade_filter(fade_sec=0.5, curve="bogus_curve")

    def test_hdr_and_rec709_color_metadata_and_validation(self) -> None:
        self.assertEqual(normalize_color_space("Rec.709 SDR"), "rec709")
        self.assertEqual(normalize_color_space("HLG HDR"), "hlg")
        self.assertEqual(normalize_color_space("PQ HDR10"), "hdr10")

        rec_flags = FFmpegRenderEngine.build_color_metadata_flags("rec709")
        self.assertEqual(
            rec_flags,
            ["-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-color_range", "tv"],
        )
        hdr10_cfr = FFmpegRenderEngine.build_cfr_video_flags("libx265", 60, "20M", color_space="hdr10")
        self.assertIn("yuv420p10le", hdr10_cfr)
        self.assertIn("smpte2084", hdr10_cfr)
        self.assertIn("bt2020nc", hdr10_cfr)

        engine = FFmpegRenderEngine()
        clip = ClipData("v1", "HDRClip.mp4", "hdr.mp4", 0, 0.0, 2.0)
        vf_hdr = engine.build_clip_filter_chain(clip, 1920, 1080, inject_micro_noise=False, color_space="hlg")
        self.assertIn("format=yuv420p10le", vf_hdr)

        with self.assertRaises(FFmpegValidationError):
            normalize_color_space("unknown_colorspace")
        with self.assertRaises(FFmpegValidationError):
            engine.resolve_dimensions("21:9", strict=True)
        with self.assertRaises(FFmpegValidationError):
            engine.validate_clip_data(ClipData("bad", "Bad", "a.mp4", 0, 0.0, 0.0))
        with self.assertRaises(FFmpegValidationError):
            FFmpegRenderEngine.validate_timeline_clips([])


class StudioCliBridgeTests(unittest.TestCase):
    def test_parse_ffmpeg_scene_showinfo_and_min_scene_len(self) -> None:
        sample_stderr = "\n".join(
            [
                "[Parsed_showinfo_1 @ 0000017d] n:   0 pts:1000000 pts_time:1.000   duration:40000",
                "[Parsed_showinfo_1 @ 0000017d] n:   1 pts:1100000 pts_time:1.100   duration:40000",
                "[Parsed_showinfo_1 @ 0000017d] n:   2 pts:3250000 pts_time:3.250   duration:40000",
            ]
        )
        parsed = parse_ffmpeg_scene_showinfo(sample_stderr, min_scene_len_sec=0.5, total_duration_sec=5.0)
        self.assertEqual(parsed["cut_timestamps_sec"], [1.0, 3.25])
        self.assertEqual(parsed["scene_count"], 3)
        self.assertEqual(parsed["scenes"][0]["start_sec"], 0.0)
        self.assertEqual(parsed["scenes"][0]["end_sec"], 1.0)
        self.assertEqual(parsed["scenes"][2]["end_sec"], 5.0)

    def test_detect_beats_from_pcm_s16le_synthetic_120bpm(self) -> None:
        sr = 22050
        total_sec = 2.6
        total_samples = int(sr * total_sec)
        beat_times = [0.5, 1.0, 1.5, 2.0]
        buf = bytearray(total_samples * 2)
        for i in range(total_samples):
            t = i / float(sr)
            amp = 0.0
            for bt in beat_times:
                dt = t - bt
                if 0.0 <= dt <= 0.05:
                    env = math.exp(-dt * 45.0)
                    amp += 0.85 * env * math.sin(2.0 * math.pi * 220.0 * dt)
            sample = max(-32767, min(32767, int(round(amp * 32767.0))))
            struct.pack_into("<h", buf, i * 2, sample)

        res = detect_beats_from_pcm_s16le(bytes(buf), sample_rate=sr, sensitivity=1.35, min_interval_sec=0.25)
        self.assertEqual(res["engine"], "ffmpeg-pcm-energy-flux")
        self.assertEqual(res["beat_count"], 4)
        for expected, actual in zip(beat_times, res["beat_timestamps_sec"]):
            self.assertAlmostEqual(actual, expected, delta=0.08)
        self.assertAlmostEqual(res["estimated_bpm"], 120.0, delta=6.0)

    def test_parse_ffprobe_output_schema(self) -> None:
        raw = json.dumps(
            {
                "format": {"format_name": "mov,mp4,m4a,3gp,3g2,mj2", "duration": "4.500", "size": "123456", "bit_rate": "220000"},
                "streams": [
                    {
                        "codec_type": "video",
                        "codec_name": "h264",
                        "width": 1920,
                        "height": 1080,
                        "r_frame_rate": "30/1",
                        "pix_fmt": "yuv420p",
                        "color_space": "bt709",
                    },
                    {"codec_type": "audio", "codec_name": "aac", "sample_rate": "48000", "channels": 2},
                ],
            }
        )
        info = parse_ffprobe_output(raw, "demo.mp4")
        self.assertTrue(info["has_video"])
        self.assertTrue(info["has_audio"])
        self.assertEqual(info["video"]["width"], 1920)
        self.assertEqual(info["video"]["fps"], 30.0)
        self.assertEqual(info["audio"]["sample_rate"], 48000)

    def test_cli_json_schema_and_capability_checks(self) -> None:
        code_stt, payload_stt = run_cli(["transcribe", "--check-only"])
        self.assertEqual(code_stt, 0)
        assert payload_stt is not None
        self.assertTrue(payload_stt["ok"])
        self.assertEqual(payload_stt["command"], "transcribe")
        self.assertIn("available", payload_stt["data"])
        self.assertEqual(payload_stt["data"]["package"], "faster-whisper")

        code_tts, payload_tts = run_cli(["tts", "--check-only"])
        self.assertEqual(code_tts, 0)
        assert payload_tts is not None
        self.assertTrue(payload_tts["ok"])
        self.assertEqual(payload_tts["command"], "tts")
        self.assertIn("available", payload_tts["data"])

        code_missing, payload_missing = run_cli(["probe", "nonexistent_file_xyz_123.mp4"])
        self.assertEqual(code_missing, 1)
        assert payload_missing is not None
        self.assertFalse(payload_missing["ok"])
        self.assertEqual(payload_missing["error"]["code"], "FILE_NOT_FOUND")

        code_bad_cli, payload_bad_cli = run_cli(["scene-cut", "x.mp4", "--threshold", "2.5"])
        self.assertEqual(code_bad_cli, 1)
        assert payload_bad_cli is not None
        self.assertFalse(payload_bad_cli["ok"])

    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "FFmpeg/ffprobe required")
    def test_real_ffmpeg_probe_scene_cut_beat_detect_and_render_cli(self) -> None:
        bridge_script = Path(__file__).resolve().parent / "studio_cli_bridge.py"
        with tempfile.TemporaryDirectory(prefix="tdocut_cli_test_") as tmpdir:
            tmp = Path(tmpdir)
            scene_mp4 = tmp / "two_scenes.mp4"
            beat_wav = tmp / "beats_120bpm.wav"
            rendered_mp4 = tmp / "rendered_out.mp4"

            # 1. Generate a real 2-second 2-scene MP4 (1s black -> 1s white)
            subprocess.run(
                [
                    "ffmpeg", "-y",
                    "-f", "lavfi", "-i", "color=c=black:s=320x240:d=1:r=30",
                    "-f", "lavfi", "-i", "color=c=white:s=320x240:d=1:r=30",
                    "-filter_complex", "[0:v][1:v]concat=n=2:v=1:a=0,format=yuv420p",
                    "-c:v", "libx264", "-preset", "ultrafast",
                    str(scene_mp4),
                ],
                check=True,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
            )

            # Subprocess CLI: probe
            p_probe = subprocess.run(
                [sys.executable, str(bridge_script), "probe", str(scene_mp4)],
                capture_output=True, text=True, check=False,
            )
            self.assertEqual(p_probe.returncode, 0, p_probe.stdout + p_probe.stderr)
            j_probe = json.loads(p_probe.stdout)
            self.assertTrue(j_probe["ok"])
            self.assertEqual(j_probe["command"], "probe")
            self.assertEqual(j_probe["data"]["video"]["width"], 320)
            self.assertAlmostEqual(j_probe["data"]["duration_sec"], 2.0, delta=0.2)

            # Subprocess CLI: scene-cut (native FFmpeg select='gt(scene,T)')
            p_scene = subprocess.run(
                [sys.executable, str(bridge_script), "scene-cut", str(scene_mp4), "--threshold", "0.3", "--prefer-ffmpeg"],
                capture_output=True, text=True, check=False,
            )
            self.assertEqual(p_scene.returncode, 0, p_scene.stdout + p_scene.stderr)
            j_scene = json.loads(p_scene.stdout)
            self.assertTrue(j_scene["ok"])
            self.assertEqual(j_scene["data"]["engine"], "ffmpeg-select")
            self.assertGreaterEqual(len(j_scene["data"]["cut_timestamps_sec"]), 1)
            self.assertAlmostEqual(j_scene["data"]["cut_timestamps_sec"][0], 1.0, delta=0.1)

            # 2. Generate a real 2.6s WAV with 4 impulses at 0.5, 1.0, 1.5, 2.0s
            sr = 22050
            with wave.open(str(beat_wav), "wb") as wf:
                wf.setnchannels(1)
                wf.setsampwidth(2)
                wf.setframerate(sr)
                frames = bytearray(int(sr * 2.6) * 2)
                for i in range(int(sr * 2.6)):
                    t = i / float(sr)
                    amp = 0.0
                    for bt in (0.5, 1.0, 1.5, 2.0):
                        dt = t - bt
                        if 0.0 <= dt <= 0.05:
                            amp += 0.9 * math.exp(-dt * 45.0) * math.sin(2.0 * math.pi * 220.0 * dt)
                    struct.pack_into("<h", frames, i * 2, max(-32767, min(32767, int(amp * 32767))))
                wf.writeframes(bytes(frames))

            p_beat = subprocess.run(
                [sys.executable, str(bridge_script), "beat-detect", str(beat_wav)],
                capture_output=True, text=True, check=False,
            )
            self.assertEqual(p_beat.returncode, 0, p_beat.stdout + p_beat.stderr)
            j_beat = json.loads(p_beat.stdout)
            self.assertTrue(j_beat["ok"])
            self.assertEqual(j_beat["data"]["engine"], "ffmpeg-pcm-energy-flux")
            self.assertEqual(j_beat["data"]["beat_count"], 4)
            self.assertAlmostEqual(j_beat["data"]["estimated_bpm"], 120.0, delta=6.0)

            # 3. Subprocess CLI: render delegating to FFmpegRenderEngine
            spec_path = tmp / "render_spec.json"
            spec_path.write_text(
                json.dumps(
                    {
                        "aspect_ratio": "16:9",
                        "color_space": "rec709",
                        "spoof_iphone_meta": False,
                        "inject_micro_noise": False,
                        "clips": [
                            {
                                "clip_id": "v1",
                                "name": "SceneCut",
                                "file_path": str(scene_mp4),
                                "track_index": 0,
                                "start_time": 0.0,
                                "duration": 1.5,
                                "source_in": 0.25,
                            },
                            {
                                "clip_id": "a1",
                                "name": "Beats",
                                "file_path": str(beat_wav),
                                "track_index": 1,
                                "start_time": 0.0,
                                "duration": 1.5,
                                "volume": 80,
                            },
                        ],
                    }
                ),
                encoding="utf-8",
            )
            p_render = subprocess.run(
                [sys.executable, str(bridge_script), "render", "--spec", str(spec_path), "--output", str(rendered_mp4)],
                capture_output=True, text=True, check=False,
            )
            self.assertEqual(p_render.returncode, 0, p_render.stdout + p_render.stderr)
            j_render = json.loads(p_render.stdout)
            self.assertTrue(j_render["ok"])
            self.assertTrue(rendered_mp4.exists())
            self.assertGreater(j_render["data"]["size_bytes"], 0)
            self.assertEqual(j_render["data"]["verification"]["width"], 1920)
            self.assertEqual(j_render["data"]["verification"]["height"], 1080)

            # 4. Subprocess CLI: capabilities probe + silence-detect
            p_cap = subprocess.run(
                [sys.executable, str(bridge_script), "capabilities"],
                capture_output=True, text=True, check=False,
            )
            self.assertEqual(p_cap.returncode, 0, p_cap.stdout + p_cap.stderr)
            j_cap = json.loads(p_cap.stdout)
            self.assertTrue(j_cap["ok"])
            self.assertTrue(j_cap["data"]["ffmpeg_available"])
            self.assertIn("packages", j_cap["data"])

            parsed_sil = parse_ffmpeg_silencedetect(
                "[silencedetect @ 0x1] silence_start: 1.25\n"
                "[silencedetect @ 0x1] silence_end: 2.50 | silence_duration: 1.25\n",
                total_duration_sec=4.0,
            )
            self.assertEqual(parsed_sil["silence_count"], 1)
            self.assertEqual(len(parsed_sil["keep_segments"]), 2)
            self.assertAlmostEqual(parsed_sil["keep_segments"][0]["end_sec"], 1.25)
            self.assertAlmostEqual(parsed_sil["keep_segments"][1]["start_sec"], 2.5)

    def test_plan_equal_split_segments_and_batch_transitions(self):
        segs = FFmpegRenderEngine.plan_equal_split_segments(28.5, 10)
        self.assertEqual(len(segs), 10)
        self.assertAlmostEqual(sum(d for _, d in segs), 28.5, places=2)
        self.assertEqual(segs[0][0], 0.0)
        clip_ids = [f"seg_{i}" for i in range(len(segs))]
        trans = FFmpegRenderEngine.assign_batch_transitions(clip_ids, mode="random", duration_sec=0.5, seed=42)
        self.assertEqual(len(trans), 9)
        self.assertTrue(all(t["transition_duration"] == 0.5 for t in trans))
        self.assertNotIn("seg_0", [t["clip_id"] for t in trans])

    def test_build_vfx_overlay_filtergraph_screen_addition_and_normal(self):
        fg_screen = FFmpegRenderEngine.build_vfx_overlay_filtergraph(
            blend_mode="screen",
            opacity=0.85,
            canvas_width=1080,
            canvas_height=1920,
            start_sec=1.0,
            end_sec=4.5,
        )
        self.assertIn("blend=all_mode=screen:all_opacity=0.85", fg_screen)
        self.assertIn("enable='between(t,1.000,4.500)'", fg_screen)

        fg_add = FFmpegRenderEngine.build_vfx_overlay_filtergraph(blend_mode="lighter", opacity=1.0)
        self.assertIn("blend=all_mode=addition", fg_add)

        fg_norm = FFmpegRenderEngine.build_vfx_overlay_filtergraph(
            blend_mode="normal", opacity=0.75, scale_pct=80.0, pos_x=40, pos_y=-20
        )
        self.assertIn("colorchannelmixer=aa=0.75", fg_norm)
        self.assertIn("overlay=x=", fg_norm)


if __name__ == "__main__":
    unittest.main()
