# -*- coding: utf-8 -*-
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from ffmpeg_engine import ClipData, FFmpegRenderEngine, _build_atempo_chain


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
        self.assertEqual(cfr_flags, ["-c:v", "libx264", "-r", "30", "-vsync", "cfr", "-b:v", "14M", "-pix_fmt", "yuv420p"])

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


if __name__ == "__main__":
    unittest.main()
