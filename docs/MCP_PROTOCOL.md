# TDO-CUT MCP Timeline Server (`tdocut-timeline-mcp`)

[mcp/tdocut_mcp_server.ts](../mcp/tdocut_mcp_server.ts) implements a JSON-RPC `2.0` Model Context Protocol (`protocolVersion: "2024-11-05"`) stdio server (`serverInfo: { name: "tdocut-timeline-mcp", version: "1.1.0" }`).

## Launch & Test

```bash
# Start stdio MCP server
npm run mcp

# Run MCP unit & schema contract tests
npx tsx --test mcp/tdocut_mcp_server.test.ts
```

## Recommended Tool Workflow

1. **Inspect**: `probe_timeline_state` or `timeline_audit`
2. **Mutate**: `split_clip`, `trim_clip`, `delete_clips`, `auto_beat_cut`, `batch_rename_tracks`, `add_text`, `add_motif`, `add_keyframe`, `set_audio`, `add_tack`
3. **Verify**: `validate_timeline_integrity` and `compute_timeline_diff`
4. **Export**: `export_edl`, `export_srt`, `export_chapters`, `build_ffmpeg_verify_cmd`

## Registered Tools (`TDO_MCP_TOOLS` — 19 Tools)

| Tool | Required Args | Description |
| --- | --- | --- |
| `probe_timeline_state` | `clips` | Inspect diagnostics and integrity issues |
| `split_clip` | `clips`, `timeSec` | Split clip(s) at an exact timestamp (optional `clipId`) |
| `trim_clip` | `clips`, `clipId` | Update `startTime`, `duration`, or `sourceIn` |
| `delete_clips` | `clips`, `clipIds` | Remove clips and optionally compact Track 0 (`closeGaps`) |
| `add_text` | `clips`, `text` | Insert a Track 2 text/subtitle clip |
| `add_motif` | `clips`, `presetId` | Insert a Code-as-Video Motif overlay (`countdown`, `lower_third`, `breaking_ticker`, `progress_bar`, `audio_visualizer`, `kpi_card`) |
| `add_keyframe` | `clips`, `clipId`, `property`, `value` | Insert/update keyframe (`scale`, `opacity`, `posX`, `posY`, `rotation`) |
| `set_audio` | `clips`, `clipId` | Update `volume`, `muted`, `normalizeLoudness` (-14 LUFS) |
| `add_tack` | `startTime`, `title`, `comment` | Pin a timeline review Tack marker |
| `compute_timeline_diff` | `beforeClips`, `afterClips` | Produce structured Add/Modify/Remove diff |
| `build_ffmpeg_verify_cmd` | `inputPath`, `outputPath` | Generate `ffprobe` input, `ffmpeg` encode, and `ffprobe` verify commands |
| `validate_timeline_integrity` | `clips` | Check overlaps, invalid durations, and stream ordering |
| `export_edl` | `clips` | Export Track 0 events as CMX 3600 `.edl` (`title`, `fps`) |
| `export_srt` | `clips` | Export Track 2 captions as `.srt` (optional `includeVtt`) |
| `export_chapters` | `clips` | Export YouTube description chapters anchored at `00:00` |
| `auto_beat_cut` | `clips` | Split target track (`0..7`) on `beatTimestampsSec`, `bpm`, or Track 1 `beatMarkers` |
| `timeline_audit` | `clips` | Audit Track 0 gaps/overlaps, bilingual caption parity (`requireBilingual`), `aspectRatio`, and `maxDurationSec` |
| `batch_rename_tracks` | `clips`, `prefix` | Sequentially rename clips across `trackIndices` with zero-padding and diff output |
| `preset_catalog` | *(none)* | Query built-in presets by `category` (`all`, `motifs`, `export`, `luts`, `ffmpeg`, `tracks`) and `query` |

## Resources (`TDO_MCP_RESOURCES`)

| URI | MIME Type | Contents |
| --- | --- | --- |
| `tdocut://schema/timeline` | `application/json` | `DEFAULT_TIMELINE_TRACKS`, required clip fields, and track notes |
| `tdocut://presets/motifs` | `application/json` | `MOTIF_PRESET_CATALOG` |
| `tdocut://presets/ffmpeg` | `application/json` | Aspect ratios, `rec709`/`hlg`/`hdr10` color specs, and `[-14, -16, -23]` LUFS targets |
| `tdocut://guides/workflow` | `text/markdown` | Standard probe -> mutate -> validate -> diff -> export sequence |

## Prompts (`TDO_MCP_PROMPTS`)

- `rough_cut_viral_short` (`hookText`*, `targetDurationSec`)
- `beat_sync_montage` (`bpm`*, `beatsPerCut`)
- `auto_caption_and_chapters` (`language`)
- `ffmpeg_hdr_master_export` (`inputPath`*, `outputPath`*)
