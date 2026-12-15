---
name: expressive-tts-captions
description: Clause-balanced 4-7 word subtitle chunking and expressive Edge Neural TTS prosody contours.
---

# Accurate Captions & Expressive TTS

1. **Clause-Balanced Subtitles**: Pass Whisper transcripts through `balanceCaptionSegments` (targeting 4–7 words per phrase, splitting at natural punctuation & conjunctions without 1–2 word orphans, bridging `< 0.20s` micro-gaps).
2. **Expressive Neural TTS**: Pass `style` (`story`, `energetic`, `dramatic`, `calm`, `news`), `rate` (`-7%`..`+12%`), and `pitch` (`-8Hz`..`+6Hz`) to `/api/tts` (`MsEdgeTTS` ProsodyOptions) instead of raw flat defaults.
