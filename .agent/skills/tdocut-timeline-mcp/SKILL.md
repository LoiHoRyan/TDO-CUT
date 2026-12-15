---
name: tdocut-timeline-mcp
description: Control the TDO-CUT multi-track timeline directly through MCP tools (split, trim, add_text, add_motif, add_keyframe, add_tack, compute_timeline_diff) with human Approve/Revert governance.
---

# TDO-CUT Timeline Agent & MCP Workflow

Follow the **Probe → Edit → Diff → Approve/Revert** discipline:

1. **Probe First**: Call `probe_timeline_state` / `validate_timeline_integrity` before proposing cuts so you never split or overlap locked tracks blindly.
2. **Pin Tacks for Judgment Calls**: When flagging dead air, filler words, or pacing hooks for human review, call `add_tack` with exact `startTime`, clear `title`, and actionable `comment`.
3. **Use Motif for Frame-Accurate Graphics**: Prefer `add_motif` (`countdown`, `lower_third`, `breaking_ticker`, `progress_bar`, `audio_visualizer`, `kpi_card`) over manual static shapes so graphics stay frame-exact across Live Preview and WebCodecs MP4 Export.
4. **Always Verify Diff**: Call `compute_timeline_diff(beforeClips, afterClips)` and let the editor inspect Added (green), Modified (amber), and Removed (red) deltas to Approve or Revert.

## Launching Local Stdio MCP Server

```bash
npm run mcp
```
