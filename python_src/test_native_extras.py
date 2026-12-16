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

from audio_loudness import (  # noqa: E402
    LOUDNESS_PLATFORM_TARGETS,
    LoudnessMeasurement,
    LoudnessParseError,
    LoudnessValidationError,
    build_ebur128_probe_args,
    build_loudnorm_filter,
    build_loudnorm_pass1_args,
    build_loudnorm_pass1_filter,
    build_loudnorm_pass2_args,
    parse_ffmpeg_ebur128_summary,
    parse_ffmpeg_loudnorm_json,
    validate_loudness_targets,
)
from subtitle_aligner import (  # noqa: E402
    AssStyleConfig,
    SubtitleAlignmentError,
    SubtitleCue,
    contains_cjk,
    correct_timecode_drift,
    export_ass,
    export_srt,
    export_vtt,
    fit_drift_from_anchors,
    format_ass_timestamp,
    format_srt_timestamp,
    format_vtt_timestamp,
    parse_srt,
    parse_subtitles,
    parse_timestamp,
    parse_vtt,
    wrap_clause_smart,
)


class SubtitleAlignerTests(unittest.TestCase):
    def test_parse_and_format_timestamps(self) -> None:
        self.assertAlmostEqual(parse_timestamp("00:01:23,456"), 83.456, places=4)
        self.assertAlmostEqual(parse_timestamp("01:02.500"), 62.5, places=4)
        self.assertEqual(format_srt_timestamp(83.456), "00:01:23,456")
        self.assertEqual(format_vtt_timestamp(62.5), "00:01:02.500")
        self.assertEqual(format_ass_timestamp(3661.25), "1:01:01.25")
        with self.assertRaises(SubtitleAlignmentError):
            parse_timestamp("00:65:00,000")
        with self.assertRaises(SubtitleAlignmentError):
            parse_timestamp("not-a-ts")

    def test_parse_bilingual_srt_auto_and_tags(self) -> None:
        srt = (
            "\ufeff1\r\n"
            "00:00:01,000 --> 00:00:03,500\r\n"
            "<i>Xin chào các bạn</i>\r\n"
            "今天我们来剪辑视频\r\n\r\n"
            "2\r\n"
            "00:00:04,000 --> 00:00:06,200\r\n"
            "First line English || 第一行中文\r\n"
        )
        cues = parse_srt(srt)
        self.assertEqual(len(cues), 2)
        self.assertEqual(cues[0].primary, "Xin chào các bạn")
        self.assertEqual(cues[0].secondary, "今天我们来剪辑视频")
        self.assertAlmostEqual(cues[0].start, 1.0, places=3)
        self.assertAlmostEqual(cues[0].end, 3.5, places=3)
        self.assertEqual(cues[1].primary, "First line English")
        self.assertEqual(cues[1].secondary, "第一行中文")

    def test_parse_monolingual_two_line_srt_stays_single_track(self) -> None:
        srt = (
            "1\n"
            "00:00:00,500 --> 00:00:02,800\n"
            "This is a long sentence\n"
            "wrapped across two lines.\n"
        )
        cues = parse_srt(srt, bilingual="auto")
        self.assertEqual(len(cues), 1)
        self.assertEqual(cues[0].primary, "This is a long sentence\nwrapped across two lines.")
        self.assertEqual(cues[0].secondary, "")

    def test_parse_vtt_hourless_and_speaker_cue_settings(self) -> None:
        vtt = (
            "WEBVTT\n\n"
            "NOTE comment block ignored\n\n"
            "cue-1\n"
            "00:05.250 --> 00:08.750 align:start position:10%\n"
            "<v Host>Welcome to TDO CUT\n"
            "欢迎来到 TDO CUT\n"
        )
        cues = parse_subtitles(vtt, fmt="auto", bilingual="always")
        self.assertEqual(len(cues), 1)
        self.assertEqual(cues[0].speaker, "Host")
        self.assertEqual(cues[0].primary, "Welcome to TDO CUT")
        self.assertEqual(cues[0].secondary, "欢迎来到 TDO CUT")
        self.assertAlmostEqual(cues[0].start, 5.25, places=3)
        self.assertAlmostEqual(cues[0].end, 8.75, places=3)

        with self.assertRaises(SubtitleAlignmentError):
            parse_vtt("NOT_WEBVTT\n\n00:01.000 --> 00:02.000\nhi\n")

    def test_drift_calibration_and_overlap_prevention(self) -> None:
        rate, offset = fit_drift_from_anchors((10.0, 11.0), (110.0, 112.0))
        self.assertAlmostEqual(rate, 1.01, places=5)
        self.assertAlmostEqual(offset, 0.9, places=4)

        cues = [
            SubtitleCue(index=1, start=1.0, end=4.5, primary="One"),
            SubtitleCue(index=2, start=4.0, end=6.0, primary="Two"),
        ]
        corrected = correct_timecode_drift(
            cues,
            offset_sec=-0.5,
            rate_scale=1.0,
            min_duration=0.3,
            prevent_overlap=True,
            min_gap=0.05,
        )
        self.assertEqual(corrected[0].start, 0.5)
        self.assertLessEqual(corrected[0].end, corrected[1].start - 0.05 + 1e-6)
        self.assertEqual(corrected[1].start, 3.5)

        with self.assertRaises(SubtitleAlignmentError):
            correct_timecode_drift(cues, rate_scale=0.0)

    def test_smart_clause_wrapper_cjk_and_latin(self) -> None:
        latin = "When editing multi-track timelines, keep audio transitions smooth and balanced."
        wrapped_latin = wrap_clause_smart(latin, max_latin_chars=44, max_lines=2)
        self.assertEqual(len(wrapped_latin), 2)
        self.assertTrue(all(len(line) <= 44 for line in wrapped_latin))
        self.assertTrue(wrapped_latin[0].endswith(","))

        cjk = "今天我们学习多轨道剪辑，然后导出双语字幕文件。"
        self.assertTrue(contains_cjk(cjk))
        wrapped_cjk = wrap_clause_smart(cjk, max_cjk_chars=16, max_lines=2)
        self.assertEqual(len(wrapped_cjk), 2)
        self.assertTrue(all(len(line) <= 16 for line in wrapped_cjk))
        self.assertFalse(wrapped_cjk[1][0] in "。，！？、；：")

    def test_export_ass_srt_vtt_bilingual_roundtrip(self) -> None:
        cues = [
            SubtitleCue(
                index=1,
                start=1.25,
                end=4.5,
                primary="Cut on the beat, then fade out cleanly.",
                secondary="踩点剪切，然后平滑淡出。",
                speaker="Narrator",
            )
        ]
        ass_text = export_ass(
            cues,
            title="Demo Bilingual",
            primary_style=AssStyleConfig(name="Primary", fontsize=52),
            secondary_style=AssStyleConfig(name="Secondary", fontsize=38),
        )
        self.assertIn("[Script Info]", ass_text)
        self.assertIn("Style: Primary,", ass_text)
        self.assertIn("Style: Secondary,", ass_text)
        self.assertIn("Dialogue: 0,0:00:01.25,0:00:04.50,Primary,Narrator,", ass_text)
        self.assertIn("Dialogue: 1,0:00:01.25,0:00:04.50,Secondary,Narrator,", ass_text)

        srt_out = export_srt(cues)
        vtt_out = export_vtt(cues)
        self.assertIn("00:00:01,250 --> 00:00:04,500", srt_out)
        self.assertTrue(vtt_out.startswith("WEBVTT\n\n00:00:01.250 --> 00:00:04.500"))


class AudioLoudnessTests(unittest.TestCase):
    def test_parse_ffmpeg_loudnorm_json_from_noisy_stderr(self) -> None:
        noisy_stderr = (
            "frame= 1200 fps=0.0 q=-0.0 Lsize=N/A time=00:00:40.00 bitrate=N/A speed=80.0x\n"
            "[Parsed_loudnorm_0 @ 0000021A0F3B8400] \n"
            "{\n"
            '  "input_i" : "-19.42",\n'
            '  "input_tp" : "-3.15",\n'
            '  "input_lra" : "6.80",\n'
            '  "input_thresh" : "-29.85",\n'
            '  "output_i" : "-14.01",\n'
            '  "output_tp" : "-1.00",\n'
            '  "output_lra" : "5.90",\n'
            '  "output_thresh" : "-24.20",\n'
            '  "normalization_type" : "linear",\n'
            '  "target_offset" : "0.01"\n'
            "}\n"
        )
        parsed = parse_ffmpeg_loudnorm_json(noisy_stderr)
        self.assertAlmostEqual(parsed.input_i, -19.42, places=2)
        self.assertAlmostEqual(parsed.input_tp, -3.15, places=2)
        self.assertAlmostEqual(parsed.input_lra, 6.80, places=2)
        self.assertAlmostEqual(parsed.input_thresh, -29.85, places=2)
        self.assertEqual(parsed.normalization_type, "linear")
        self.assertAlmostEqual(parsed.target_offset, 0.01, places=2)
        self.assertFalse(parsed.is_silent)

        with self.assertRaises(LoudnessParseError):
            parse_ffmpeg_loudnorm_json("no json here at all")

    def test_parse_ebur128_summary_stderr(self) -> None:
        ebur_stderr = (
            "[Parsed_ebur128_0 @ 0x7f] t: 5.0  M: -18.2 S: -17.9 I: -18.0 LUFS LRA: 4.5 LU\n"
            "[Parsed_ebur128_0 @ 0x7f] Summary:\n\n"
            "  Integrated loudness:\n"
            "    I:         -18.0 LUFS\n"
            "    Threshold: -28.4 LUFS\n\n"
            "  Loudness range:\n"
            "    LRA:         4.5 LU\n"
            "    Threshold: -38.4 LUFS\n"
            "    LRA low:   -21.2 LUFS\n"
            "    LRA high:  -16.7 LUFS\n\n"
            "  True peak:\n"
            "    Peak:       -2.3 dBFS\n"
        )
        summary = parse_ffmpeg_ebur128_summary(ebur_stderr)
        self.assertAlmostEqual(summary.integrated_lufs, -18.0, places=2)
        self.assertAlmostEqual(summary.threshold_lufs, -28.4, places=2)
        self.assertAlmostEqual(summary.lra_lu, 4.5, places=2)
        self.assertAlmostEqual(summary.lra_threshold_lufs, -38.4, places=2)
        self.assertAlmostEqual(summary.lra_low_lufs, -21.2, places=2)
        self.assertAlmostEqual(summary.lra_high_lufs, -16.7, places=2)
        self.assertAlmostEqual(summary.true_peak_dbtp or 0.0, -2.3, places=2)

    def test_build_loudnorm_filters_and_validation(self) -> None:
        p1 = build_loudnorm_pass1_filter(**LOUDNESS_PLATFORM_TARGETS["youtube"])
        self.assertEqual(p1, "loudnorm=I=-14.00:TP=-1.00:LRA=11.00:dual_mono=false:print_format=json")

        meas = LoudnessMeasurement(
            input_i=-20.5,
            input_tp=-4.2,
            input_lra=5.4,
            input_thresh=-30.9,
            target_offset=0.25,
        )
        p2 = build_loudnorm_filter(meas, target_i=-14.0, target_tp=-1.0, target_lra=11.0, linear=True)
        self.assertIn("measured_I=-20.50", p2)
        self.assertIn("measured_TP=-4.20", p2)
        self.assertIn("measured_LRA=5.40", p2)
        self.assertIn("measured_thresh=-30.90", p2)
        self.assertIn("offset=0.25", p2)
        self.assertIn("linear=true", p2)

        single_pass = build_loudnorm_filter(None, target_i=-16.0, target_tp=-1.5, target_lra=9.0)
        self.assertNotIn("measured_I=", single_pass)
        self.assertIn("I=-16.00:TP=-1.50:LRA=9.00", single_pass)

        silent = LoudnessMeasurement(
            input_i=float("-inf"),
            input_tp=float("-inf"),
            input_lra=0.0,
            input_thresh=float("-inf"),
        )
        self.assertTrue(silent.is_silent)
        fallback = build_loudnorm_filter(silent, allow_silence_fallback=True)
        self.assertNotIn("measured_I=", fallback)
        with self.assertRaises(LoudnessValidationError):
            build_loudnorm_filter(silent, allow_silence_fallback=False)
        with self.assertRaises(LoudnessValidationError):
            validate_loudness_targets(-2.0, -1.0, 11.0)

        probe_cmd = build_ebur128_probe_args("in.wav")
        pass1_cmd = build_loudnorm_pass1_args("in.wav")
        pass2_cmd = build_loudnorm_pass2_args("in.wav", "out.mp4", meas)
        self.assertIn("ebur128=peak=true", probe_cmd)
        self.assertIn("loudnorm=I=-14.00:TP=-1.00:LRA=11.00:dual_mono=false:print_format=json", pass1_cmd)
        self.assertIn("-af", pass2_cmd)

    def test_live_ffmpeg_loudnorm_pass1_and_pass2_if_available(self) -> None:
        if shutil.which("ffmpeg") is None:
            self.skipTest("ffmpeg binary not on PATH")

        with tempfile.TemporaryDirectory() as tmpdir:
            tmp = Path(tmpdir)
            wav_path = tmp / "tone.wav"
            out_path = tmp / "norm.m4a"

            sr = 48000
            dur_sec = 2.0
            n_frames = int(sr * dur_sec)
            samples = bytearray()
            for i in range(n_frames):
                val = int(round(0.18 * math.sin(2.0 * math.pi * 440.0 * i / sr) * 32767))
                samples.extend(struct.pack("<hh", val, val))
            with wave.open(str(wav_path), "wb") as wf:
                wf.setnchannels(2)
                wf.setsampwidth(2)
                wf.setframerate(sr)
                wf.writeframes(bytes(samples))

            p1_res = subprocess.run(
                build_loudnorm_pass1_args(str(wav_path), target_i=-16.0, target_tp=-1.0, target_lra=11.0),
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                timeout=15,
                check=False,
            )
            self.assertEqual(p1_res.returncode, 0, msg=p1_res.stderr)
            meas = parse_ffmpeg_loudnorm_json(p1_res.stderr)
            self.assertTrue(math.isfinite(meas.input_i))
            self.assertLess(meas.input_i, -10.0)

            p2_args = build_loudnorm_pass2_args(
                str(wav_path),
                str(out_path),
                meas,
                target_i=-16.0,
                target_tp=-1.0,
                target_lra=11.0,
            )
            # WAV input has no video stream; strip -c:v copy for audio-only test file
            p2_args = [tok for idx, tok in enumerate(p2_args) if tok not in ("-c:v", "copy")]
            p2_res = subprocess.run(
                p2_args,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                timeout=15,
                check=False,
            )
            self.assertEqual(p2_res.returncode, 0, msg=p2_res.stderr)
            self.assertTrue(out_path.exists() and out_path.stat().st_size > 0)

            ebur_res = subprocess.run(
                build_ebur128_probe_args(str(out_path), peak_mode="true"),
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                timeout=15,
                check=False,
            )
            self.assertEqual(ebur_res.returncode, 0, msg=ebur_res.stderr)
            ebur_summary = parse_ffmpeg_ebur128_summary(ebur_res.stderr)
            self.assertAlmostEqual(ebur_summary.integrated_lufs, -16.0, delta=1.5)


if __name__ == "__main__":
    unittest.main()
