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


if __name__ == "__main__":
    unittest.main()
