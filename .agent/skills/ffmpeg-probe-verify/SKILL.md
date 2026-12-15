---
name: ffmpeg-probe-verify
description: Probe-Edit-Check-Verify FFmpeg media workflow (aligned with kajisho5/ffmpeg-skill & AnimationStudio sound mixing rules).
---

# FFmpeg Probe → Edit → Check → Verify Discipline

1. **Probe Source Streams**: Run `ffprobe -v error -show_format -show_streams <input>` (or `build_ffmpeg_verify_cmd` via MCP) to verify resolution, pixel format (`yuv420p`), constant frame rate (`r_frame_rate`), and audio sample rate (`48000 Hz`).
2. **CFR Export Floor**: Enforce explicit `-r 30` or `-r 60` (`Constant Frame Rate`), `-pix_fmt yuv420p`, `-movflags +faststart` (prevents 0.8s startup freeze on web players!).
3. **Acoustic Mixing Targets**:
   - Dialogue / Narration: normalized near **-14 LUFS** (`SOUND_CUE_DEFAULTS.targetMasterLufs`).
   - SFX Foley Impacts: align transient `peakOffsetSec` (`alignSfxStartToImpactTime`) with scene cuts or impact keyframes rather than dead silence onset.
   - Music Beds (`bgm_*`): auto-duck under dialogue around **-22 dB**.
4. **Post-Render Verify**: Confirm output `nb_frames > 0`, audio stream present, zero PTS/DTS gaps.
