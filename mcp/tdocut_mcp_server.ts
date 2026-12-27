/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import readline from 'node:readline';
import {
  DEFAULT_TIMELINE_TRACKS,
  buildFfmpegMatrixCommand,
  computeSequenceDiagnostics,
  createDefaultClip,
  exportMarkersToYouTubeChapters,
  exportSubtitlesToSrt,
  exportSubtitlesToVtt,
  exportTimelineToEdl,
  generateAutoBeatsForAudioClip,
  generateCapCutDraftBundle,
  splitClipAtPlayhead,
  validateTimelineIntegrity,
  type TimelineClip,
  type TimelineMarker,
  type TimelineTack,
} from '../src/utils/timelineEngine';
import { computeTimelineDiff } from '../src/utils/timelineDiff';
import { executeTimelineToolCall, type TimelineToolName } from '../src/utils/aiAgentEngine';
import { MOTIF_PRESET_CATALOG } from '../src/utils/motifRenderer';
import { EXPORT_PLATFORM_PRESETS } from '../src/utils/exportPresets';
import { FILM_LUT_PRESET_LIST } from '../src/utils/lutPresets';

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, any>;
}

export interface McpResourceDefinition {
  uri: string;
  name: string;
  description: string;
  mimeType: string;
}

export interface McpPromptArgument {
  name: string;
  description: string;
  required?: boolean;
}

export interface McpPromptDefinition {
  name: string;
  description: string;
  arguments: McpPromptArgument[];
}

export const TDO_MCP_TOOLS: McpToolDefinition[] = [
  {
    name: 'probe_timeline_state',
    description: 'Inspect timeline tracks, duration, diagnostics, and integrity issues before editing.',
    inputSchema: {
      type: 'object',
      properties: { clips: { type: 'array' } },
      required: ['clips'],
    },
  },
  {
    name: 'split_clip',
    description: 'Split clip cleanly at an exact timeline timestamp (seconds).',
    inputSchema: {
      type: 'object',
      properties: {
        clips: { type: 'array' },
        timeSec: { type: 'number' },
        clipId: { type: 'string' },
      },
      required: ['clips', 'timeSec'],
    },
  },
  {
    name: 'split_equal_parts',
    description: 'Split a clip or entire Track 0 span cleanly into N equal segments in one call.',
    inputSchema: {
      type: 'object',
      properties: {
        clips: { type: 'array' },
        parts: { type: 'number' },
        clipId: { type: 'string' },
        trackIndex: { type: 'number' },
      },
      required: ['clips', 'parts'],
    },
  },
  {
    name: 'apply_transitions_batch',
    description: 'Apply random or preset transitions across cut boundaries on a track in one call.',
    inputSchema: {
      type: 'object',
      properties: {
        clips: { type: 'array' },
        mode: { type: 'string' },
        transitionType: { type: 'string' },
        durationSec: { type: 'number' },
        trackIndex: { type: 'number' },
        clipIds: { type: 'array' },
        includeFirst: { type: 'boolean' },
      },
      required: ['clips'],
    },
  },
  {
    name: 'add_audio_batch',
    description: 'Insert N playable SFX or background audio clips onto Track 1 at cuts or evenly.',
    inputSchema: {
      type: 'object',
      properties: {
        clips: { type: 'array' },
        count: { type: 'number' },
        category: { type: 'string' },
        placement: { type: 'string' },
        queries: { type: 'array' },
        startTime: { type: 'number' },
        duration: { type: 'number' },
        volume: { type: 'number' },
      },
      required: ['clips', 'count'],
    },
  },
  {
    name: 'trim_clip',
    description: 'Trim clip startTime, duration, or sourceIn offset.',
    inputSchema: {
      type: 'object',
      properties: {
        clips: { type: 'array' },
        clipId: { type: 'string' },
        startTime: { type: 'number' },
        duration: { type: 'number' },
        sourceIn: { type: 'number' },
      },
      required: ['clips', 'clipId'],
    },
  },
  {
    name: 'delete_clips',
    description: 'Delete one or more clips and optionally compact Track 0 gaps.',
    inputSchema: {
      type: 'object',
      properties: {
        clips: { type: 'array' },
        clipIds: { type: 'array', items: { type: 'string' } },
        closeGaps: { type: 'boolean' },
      },
      required: ['clips', 'clipIds'],
    },
  },
  {
    name: 'add_text',
    description: 'Insert a styled text/subtitle clip on Track 2.',
    inputSchema: {
      type: 'object',
      properties: {
        clips: { type: 'array' },
        text: { type: 'string' },
        startTime: { type: 'number' },
        duration: { type: 'number' },
        fontSize: { type: 'number' },
        textColor: { type: 'string' },
      },
      required: ['clips', 'text'],
    },
  },
  {
    name: 'add_motif',
    description: 'Insert a deterministic Code-as-Video Motif overlay (countdown, lower_third, breaking_ticker, progress_bar, audio_visualizer, kpi_card).',
    inputSchema: {
      type: 'object',
      properties: {
        clips: { type: 'array' },
        presetId: { type: 'string' },
        startTime: { type: 'number' },
        duration: { type: 'number' },
        title: { type: 'string' },
        subtitle: { type: 'string' },
        accentColor: { type: 'string' },
      },
      required: ['clips', 'presetId'],
    },
  },
  {
    name: 'add_keyframe',
    description: 'Insert or update a keyframe (scale, opacity, posX, posY, rotation) on a clip.',
    inputSchema: {
      type: 'object',
      properties: {
        clips: { type: 'array' },
        clipId: { type: 'string' },
        relTimeSec: { type: 'number' },
        property: { type: 'string' },
        value: { type: 'number' },
      },
      required: ['clips', 'clipId', 'property', 'value'],
    },
  },
  {
    name: 'set_audio',
    description: 'Update clip volume, mute state, fadeIn/fadeOut, or -14 LUFS loudness normalization.',
    inputSchema: {
      type: 'object',
      properties: {
        clips: { type: 'array' },
        clipId: { type: 'string' },
        volume: { type: 'number' },
        muted: { type: 'boolean' },
        normalizeLoudness: { type: 'boolean' },
        fadeIn: { type: 'number' },
        fadeOut: { type: 'number' },
      },
      required: ['clips', 'clipId'],
    },
  },
  {
    name: 'add_tack',
    description: 'Pin a contextual timeline Tack marker/note for human review.',
    inputSchema: {
      type: 'object',
      properties: {
        tacks: { type: 'array' },
        startTime: { type: 'number' },
        title: { type: 'string' },
        comment: { type: 'string' },
      },
      required: ['startTime', 'title', 'comment'],
    },
  },
  {
    name: 'compute_timeline_diff',
    description: 'Compute structured Add/Modify/Remove diff between beforeClips and afterClips for Approve/Revert UI.',
    inputSchema: {
      type: 'object',
      properties: {
        beforeClips: { type: 'array' },
        afterClips: { type: 'array' },
      },
      required: ['beforeClips', 'afterClips'],
    },
  },
  {
    name: 'build_ffmpeg_verify_cmd',
    description: 'Build FFmpeg probe, CFR encode, and ffprobe verification CLI pipeline (ffmpeg-skill pattern).',
    inputSchema: {
      type: 'object',
      properties: {
        inputPath: { type: 'string' },
        outputPath: { type: 'string' },
        crf: { type: 'number' },
      },
      required: ['inputPath', 'outputPath'],
    },
  },
  {
    name: 'validate_timeline_integrity',
    description: 'Verify zero overlaps, valid durations, and safe audio/video stream ordering after edits.',
    inputSchema: {
      type: 'object',
      properties: { clips: { type: 'array' } },
      required: ['clips'],
    },
  },
  {
    name: 'export_edl',
    description: 'Export timeline Track 0 events as a CMX 3600 Edit Decision List (.edl) compatible with Premiere/DaVinci.',
    inputSchema: {
      type: 'object',
      properties: {
        clips: { type: 'array' },
        title: { type: 'string' },
        fps: { type: 'number' },
      },
      required: ['clips'],
    },
  },
  {
    name: 'export_srt',
    description: 'Export Track 2 subtitle clips as UTF-8 SubRip (.srt), optionally including WebVTT (.vtt).',
    inputSchema: {
      type: 'object',
      properties: {
        clips: { type: 'array' },
        includeVtt: { type: 'boolean' },
      },
      required: ['clips'],
    },
  },
  {
    name: 'export_chapters',
    description: 'Export YouTube-compatible chapter timestamps (anchored at 00:00) from markers or Track 0 clips.',
    inputSchema: {
      type: 'object',
      properties: {
        clips: { type: 'array' },
        markers: { type: 'array' },
      },
      required: ['clips'],
    },
  },
  {
    name: 'auto_beat_cut',
    description: 'Automatically split target track clips on musical beat timestamps (from explicit beatTimestampsSec, BPM grid, or Track 1 audio beatMarkers).',
    inputSchema: {
      type: 'object',
      properties: {
        clips: { type: 'array' },
        bpm: { type: 'number' },
        beatTimestampsSec: { type: 'array', items: { type: 'number' } },
        beatsPerCut: { type: 'number' },
        minClipDuration: { type: 'number' },
        trackIndex: { type: 'number' },
      },
      required: ['clips'],
    },
  },
  {
    name: 'timeline_audit',
    description: 'Audit clip bounds, track overlaps, Track 0 continuity gaps, bilingual caption parity, and export readiness.',
    inputSchema: {
      type: 'object',
      properties: {
        clips: { type: 'array' },
        aspectRatio: { type: 'string' },
        requireBilingual: { type: 'boolean' },
        maxDurationSec: { type: 'number' },
      },
      required: ['clips'],
    },
  },
  {
    name: 'batch_rename_tracks',
    description: 'Deterministically rename clips across selected tracks using sequential numbering and return a timeline diff.',
    inputSchema: {
      type: 'object',
      properties: {
        clips: { type: 'array' },
        trackIndices: { type: 'array', items: { type: 'number' } },
        prefix: { type: 'string' },
        startIndex: { type: 'number' },
        zeroPad: { type: 'number' },
        preserveExtension: { type: 'boolean' },
        includeTrackTag: { type: 'boolean' },
      },
      required: ['clips', 'prefix'],
    },
  },
  {
    name: 'preset_catalog',
    description: 'Query built-in studio presets across motifs, export profiles, color LUTs, FFmpeg profiles, and default tracks.',
    inputSchema: {
      type: 'object',
      properties: {
        category: { type: 'string' },
        query: { type: 'string' },
      },
    },
  },
  {
    name: 'export_capcut_draft',
    description: 'Export the active multi-track TDOCUT timeline into a CapCut Desktop draft bundle (draft_content.json + draft_meta_info.json).',
    inputSchema: {
      type: 'object',
      properties: {
        clips: { type: 'array' },
        aspectRatio: { type: 'string' },
        projectName: { type: 'string' },
      },
      required: ['clips'],
    },
  },
  {
    name: 'analyze_silence_cuts',
    description: 'Invert detected silence intervals into clean speech keep ranges and compute total dead-air savings.',
    inputSchema: {
      type: 'object',
      properties: {
        totalDurationSec: { type: 'number' },
        silenceSegments: { type: 'array' },
        minKeepSec: { type: 'number' },
      },
      required: ['totalDurationSec', 'silenceSegments'],
    },
  },
];

export const TDO_MCP_RESOURCES: McpResourceDefinition[] = [
  {
    uri: 'tdocut://schema/timeline',
    name: 'TDO CUT Timeline Schema',
    description: 'Track definitions, TimelineClip fields, and integrity invariants.',
    mimeType: 'application/json',
  },
  {
    uri: 'tdocut://presets/motifs',
    name: 'Code-as-Video Motif Presets',
    description: 'Deterministic Motif overlay catalog (countdown, lower_third, breaking_ticker, kpi_card, etc.).',
    mimeType: 'application/json',
  },
  {
    uri: 'tdocut://presets/ffmpeg',
    name: 'FFmpeg Export & Color Space Presets',
    description: 'Aspect ratios, Rec.709/HLG/HDR10 metadata profiles, and EBU R128 loudness targets.',
    mimeType: 'application/json',
  },
  {
    uri: 'tdocut://guides/workflow',
    name: 'MCP Editing Workflow Guide',
    description: 'Recommended probe -> mutate -> validate -> diff -> export sequence for AI directors.',
    mimeType: 'text/markdown',
  },
];

export const TDO_MCP_PROMPTS: McpPromptDefinition[] = [
  {
    name: 'rough_cut_viral_short',
    description: 'Create a tight 9:16 rough cut with hook caption, motif lower-third, and -14 LUFS loudness normalization.',
    arguments: [
      { name: 'hookText', description: 'Opening 3-second hook headline.', required: true },
      { name: 'targetDurationSec', description: 'Target short duration in seconds (default 30).', required: false },
    ],
  },
  {
    name: 'beat_sync_montage',
    description: 'Slice Track 0 footage cleanly to musical beats using auto_beat_cut and verify timeline integrity.',
    arguments: [
      { name: 'bpm', description: 'Track tempo in beats per minute (e.g. 128).', required: true },
      { name: 'beatsPerCut', description: 'Number of beats between cuts (default 2).', required: false },
    ],
  },
  {
    name: 'auto_caption_and_chapters',
    description: 'Generate Track 2 SRT captions and YouTube description chapters from timeline clips.',
    arguments: [
      { name: 'language', description: 'Target caption language (vi/en).', required: false },
    ],
  },
  {
    name: 'ffmpeg_hdr_master_export',
    description: 'Generate an FFmpeg probe, CFR master render, and ffprobe verification pipeline.',
    arguments: [
      { name: 'inputPath', description: 'Source media path.', required: true },
      { name: 'outputPath', description: 'Destination MP4 path.', required: true },
    ],
  },
];

export function readMcpResource(uri: string): { uri: string; mimeType: string; text: string } | null {
  if (uri === 'tdocut://schema/timeline') {
    return {
      uri,
      mimeType: 'application/json',
      text: JSON.stringify(
        {
          tracks: DEFAULT_TIMELINE_TRACKS,
          requiredClipFields: ['id', 'name', 'trackIndex', 'startTime', 'duration'],
          timeUnits: 'seconds',
          notes: 'Track 0 is magnetic main video; Track 1 is audio/BGM; Track 2 is subtitles/text; Track 3 is overlay/PIP; Track 4 is Motif/FX.',
        },
        null,
        2
      ),
    };
  }
  if (uri === 'tdocut://presets/motifs') {
    return {
      uri,
      mimeType: 'application/json',
      text: JSON.stringify(MOTIF_PRESET_CATALOG, null, 2),
    };
  }
  if (uri === 'tdocut://presets/ffmpeg') {
    return {
      uri,
      mimeType: 'application/json',
      text: JSON.stringify(
        {
          aspectRatios: {
            '16:9': [1920, 1080],
            '9:16': [1080, 1920],
            '1:1': [1080, 1080],
            '4:3': [1440, 1080],
            '3:4': [1080, 1440],
          },
          colorSpaces: {
            rec709: { primaries: 'bt709', trc: 'bt709', matrix: 'bt709', pixFmt: 'yuv420p' },
            hlg: { primaries: 'bt2020', trc: 'arib-std-b67', matrix: 'bt2020nc', pixFmt: 'yuv420p10le' },
            hdr10: { primaries: 'bt2020', trc: 'smpte2084', matrix: 'bt2020nc', pixFmt: 'yuv420p10le' },
          },
          loudnessTargetsLufs: [-14, -16, -23],
        },
        null,
        2
      ),
    };
  }
  if (uri === 'tdocut://guides/workflow') {
    return {
      uri,
      mimeType: 'text/markdown',
      text: [
        '# TDO CUT MCP Workflow',
        '1. Call `probe_timeline_state` before mutating clips.',
        '2. Apply edits (`split_clip`, `trim_clip`, `auto_beat_cut`, `add_text`, `add_motif`, `set_audio`).',
        '3. Call `validate_timeline_integrity` and `compute_timeline_diff` to verify zero overlaps.',
        '4. Export deliverables via `export_edl`, `export_srt`, `export_chapters`, or `build_ffmpeg_verify_cmd`.',
      ].join('\n'),
    };
  }
  return null;
}

export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, any>;
}

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: any;
  error?: { code: number; message: string };
}

function isPlainObject(value: unknown): value is Record<string, any> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function matchesSchemaType(value: unknown, schema: Record<string, any>): boolean {
  const expectedType = schema?.type;
  if (!expectedType) return true;
  if (expectedType === 'array') {
    if (!Array.isArray(value)) return false;
    if (schema.items && typeof schema.items === 'object') {
      return value.every((item) => matchesSchemaType(item, schema.items));
    }
    return true;
  }
  if (expectedType === 'string') return typeof value === 'string';
  if (expectedType === 'number') return typeof value === 'number' && Number.isFinite(value);
  if (expectedType === 'boolean') return typeof value === 'boolean';
  if (expectedType === 'object') return isPlainObject(value);
  return true;
}

function validateToolArguments(toolDef: McpToolDefinition, rawArgs: unknown): string | null {
  if (!isPlainObject(rawArgs)) {
    return `Tool '${toolDef.name}' requires an arguments object.`;
  }
  const props = (toolDef.inputSchema?.properties || {}) as Record<string, Record<string, any>>;
  const required = Array.isArray(toolDef.inputSchema?.required)
    ? (toolDef.inputSchema.required as string[])
    : [];

  for (const reqKey of required) {
    const val = rawArgs[reqKey];
    if (val === undefined || val === null) {
      return `Missing required argument '${reqKey}' for tool '${toolDef.name}'.`;
    }
    const propSchema = props[reqKey];
    if (propSchema && !matchesSchemaType(val, propSchema)) {
      return `Invalid type for required argument '${reqKey}' (expected ${propSchema.type}).`;
    }
    if (propSchema?.type === 'string' && String(val).trim().length === 0) {
      return `Required string argument '${reqKey}' for tool '${toolDef.name}' cannot be empty.`;
    }
  }

  for (const [key, val] of Object.entries(rawArgs)) {
    if (val === undefined || val === null) continue;
    const propSchema = props[key];
    if (propSchema && !matchesSchemaType(val, propSchema)) {
      return `Invalid type for argument '${key}' (expected ${propSchema.type}).`;
    }
  }

  if (Array.isArray(rawArgs.clips)) {
    for (let i = 0; i < rawArgs.clips.length; i++) {
      const c = rawArgs.clips[i];
      if (!isPlainObject(c) || typeof c.id !== 'string' || !c.id.trim()) {
        return `Invalid clip item at clips[${i}]: expected object with string 'id'.`;
      }
    }
  }

  return null;
}

function runAutoBeatCut(
  clips: TimelineClip[],
  args: Record<string, any>
): {
  error?: string;
  result?: {
    clips: TimelineClip[];
    cutTimestamps: number[];
    cutCount: number;
    bpmUsed: number | null;
    diff: ReturnType<typeof computeTimelineDiff>;
  };
} {
  const targetTrack = typeof args.trackIndex === 'number' ? Math.trunc(args.trackIndex) : 0;
  if (targetTrack < 0 || targetTrack > 7) {
    return { error: `Invalid trackIndex ${args.trackIndex}; expected 0..7.` };
  }
  const beatsPerCut = typeof args.beatsPerCut === 'number' ? args.beatsPerCut : 1;
  if (!Number.isInteger(beatsPerCut) || beatsPerCut < 1 || beatsPerCut > 64) {
    return { error: `Invalid beatsPerCut ${args.beatsPerCut}; expected integer in [1, 64].` };
  }
  const minClipDuration = typeof args.minClipDuration === 'number' ? args.minClipDuration : 0.35;
  if (!Number.isFinite(minClipDuration) || minClipDuration < 0.1 || minClipDuration > 30) {
    return { error: `Invalid minClipDuration ${args.minClipDuration}; expected [0.1, 30].` };
  }

  let bpmUsed: number | null = null;
  let candidateBeats: number[] = [];

  if (Array.isArray(args.beatTimestampsSec)) {
    if (args.beatTimestampsSec.some((t) => typeof t !== 'number' || !Number.isFinite(t) || t < 0)) {
      return { error: 'beatTimestampsSec must contain only non-negative finite numbers.' };
    }
    const sorted = [...args.beatTimestampsSec]
      .filter((t) => t > 0)
      .sort((a, b) => a - b);
    candidateBeats = sorted.filter((_, idx) => idx % beatsPerCut === beatsPerCut - 1);
  } else if (typeof args.bpm === 'number') {
    if (!Number.isFinite(args.bpm) || args.bpm < 30 || args.bpm > 300) {
      return { error: `Invalid bpm ${args.bpm}; expected finite number in [30, 300].` };
    }
    bpmUsed = args.bpm;
  } else {
    const audioClip = clips.find((c) => c.trackIndex === 1 && !c.muted);
    if (audioClip && Array.isArray(audioClip.beatMarkers) && audioClip.beatMarkers.length > 0) {
      const sorted = audioClip.beatMarkers
        .map((rel) => Number((audioClip.startTime + rel).toFixed(3)))
        .filter((t) => Number.isFinite(t) && t > 0)
        .sort((a, b) => a - b);
      candidateBeats = sorted.filter((_, idx) => idx % beatsPerCut === beatsPerCut - 1);
    } else if (audioClip) {
      bpmUsed = 120;
      const markers = generateAutoBeatsForAudioClip(audioClip, bpmUsed);
      const sorted = markers.map((m) => m.timeSec).sort((a, b) => a - b);
      candidateBeats = sorted.filter((_, idx) => idx % beatsPerCut === beatsPerCut - 1);
    } else {
      bpmUsed = 120;
    }
  }

  const trackClips = clips.filter((c) => c.trackIndex === targetTrack);
  const maxEnd = trackClips.reduce((acc, c) => Math.max(acc, c.startTime + c.duration), 0);

  if (candidateBeats.length === 0 && bpmUsed !== null && maxEnd > 0) {
    const step = (60 / bpmUsed) * beatsPerCut;
    for (let t = step; t < maxEnd - minClipDuration; t += step) {
      candidateBeats.push(Number(t.toFixed(3)));
    }
  }

  let workingClips = clips.map((c) => ({ ...c }));
  const appliedCuts: number[] = [];

  for (const beatTime of candidateBeats) {
    const hit = workingClips.find(
      (c) =>
        c.trackIndex === targetTrack &&
        beatTime - c.startTime >= minClipDuration - 1e-6 &&
        c.startTime + c.duration - beatTime >= minClipDuration - 1e-6
    );
    if (!hit) continue;
    const splitRes = splitClipAtPlayhead(workingClips, beatTime, hit.id);
    if (splitRes.splitCount > 0) {
      workingClips = splitRes.clips;
      appliedCuts.push(Number(beatTime.toFixed(3)));
    }
  }

  return {
    result: {
      clips: workingClips,
      cutTimestamps: appliedCuts,
      cutCount: appliedCuts.length,
      bpmUsed,
      diff: computeTimelineDiff(clips, workingClips),
    },
  };
}

const VALID_AUDIT_ASPECT_RATIOS = new Set(['16:9', '9:16', '1:1', '4:3', '3:4']);
const VALID_PRESET_CATEGORIES = new Set(['all', 'motifs', 'export', 'luts', 'ffmpeg', 'tracks']);

const FFMPEG_STUDIO_PRESETS = {
  aspectRatios: {
    '16:9': [1920, 1080],
    '9:16': [1080, 1920],
    '1:1': [1080, 1080],
    '4:3': [1440, 1080],
    '3:4': [1080, 1440],
  },
  colorSpaces: {
    rec709: { primaries: 'bt709', trc: 'bt709', matrix: 'bt709', pixFmt: 'yuv420p' },
    hlg: { primaries: 'bt2020', trc: 'arib-std-b67', matrix: 'bt2020nc', pixFmt: 'yuv420p10le' },
    hdr10: { primaries: 'bt2020', trc: 'smpte2084', matrix: 'bt2020nc', pixFmt: 'yuv420p10le' },
  },
  loudnessTargetsLufs: [-14, -16, -23],
};

function hasBilingualLines(subtitleText: string): boolean {
  const clean = subtitleText.replace(/\r\n/g, '\n').trim();
  if (!clean) return false;
  if (clean.includes('||')) {
    const parts = clean.split('||').map((p) => p.trim()).filter(Boolean);
    return parts.length >= 2;
  }
  const lines = clean.split('\n').map((ln) => ln.trim()).filter(Boolean);
  return lines.length >= 2;
}

function runTimelineAudit(
  clips: TimelineClip[],
  args: Record<string, any>
): { error?: string; result?: Record<string, any> } {
  const aspectRatio = typeof args.aspectRatio === 'string' && args.aspectRatio.trim() ? args.aspectRatio.trim() : '16:9';
  if (!VALID_AUDIT_ASPECT_RATIOS.has(aspectRatio)) {
    return { error: `Unsupported aspectRatio '${aspectRatio}'; expected 16:9, 9:16, 1:1, 4:3, or 3:4.` };
  }
  const requireBilingual = Boolean(args.requireBilingual);
  const maxDurationSec = args.maxDurationSec !== undefined ? Number(args.maxDurationSec) : null;
  if (maxDurationSec !== null && (!Number.isFinite(maxDurationSec) || maxDurationSec <= 0)) {
    return { error: `Invalid maxDurationSec ${args.maxDurationSec}; expected a finite number > 0.` };
  }

  const activeClips = clips.filter((c) => !c.disabled);
  const diagnostics = computeSequenceDiagnostics(activeClips);
  const integrity = validateTimelineIntegrity(activeClips);

  const trackCounts: Record<string, number> = {};
  const byTrack = new Map<number, TimelineClip[]>();
  for (const clip of activeClips) {
    const key = String(clip.trackIndex);
    trackCounts[key] = (trackCounts[key] || 0) + 1;
    const arr = byTrack.get(clip.trackIndex) || [];
    arr.push(clip);
    byTrack.set(clip.trackIndex, arr);
  }

  const issues: Array<{ severity: 'error' | 'warning'; code: string; message: string; clipId?: string; trackIndex?: number }> = [];
  const overlaps: Array<{ trackIndex: number; firstClipId: string; secondClipId: string; overlapSec: number }> = [];
  const gapsOnTrack0: Array<{ afterClipId: string | null; startTime: number; endTime: number; durationSec: number }> = [];

  if (diagnostics.videoTrack0Count === 0) {
    issues.push({
      severity: 'error',
      code: 'NO_TRACK0_CLIPS',
      message: 'Timeline has no active clips on primary Track 0.',
      trackIndex: 0,
    });
  }

  for (const [trackIdx, list] of byTrack.entries()) {
    if (trackIdx !== 0 && trackIdx !== 2) continue;
    const sorted = [...list].sort((a, b) => a.startTime - b.startTime);
    for (let i = 0; i < sorted.length - 1; i += 1) {
      const cur = sorted[i];
      const nxt = sorted[i + 1];
      const curEnd = cur.startTime + cur.duration;
      const overlap = curEnd - nxt.startTime;
      if (overlap > 0.02) {
        const rounded = Number(overlap.toFixed(3));
        overlaps.push({
          trackIndex: trackIdx,
          firstClipId: cur.id,
          secondClipId: nxt.id,
          overlapSec: rounded,
        });
        issues.push({
          severity: trackIdx === 0 ? 'error' : 'warning',
          code: trackIdx === 0 ? 'TRACK0_OVERLAP' : 'SUBTITLE_OVERLAP',
          message: `Track ${trackIdx} clips '${cur.id}' and '${nxt.id}' overlap by ${rounded}s.`,
          clipId: nxt.id,
          trackIndex: trackIdx,
        });
      } else if (trackIdx === 0 && nxt.startTime - curEnd > 0.05) {
        const gapSec = Number((nxt.startTime - curEnd).toFixed(3));
        gapsOnTrack0.push({
          afterClipId: cur.id,
          startTime: Number(curEnd.toFixed(3)),
          endTime: Number(nxt.startTime.toFixed(3)),
          durationSec: gapSec,
        });
        issues.push({
          severity: 'warning',
          code: 'TRACK0_GAP',
          message: `Track 0 has a ${gapSec}s gap between '${cur.id}' and '${nxt.id}'.`,
          clipId: nxt.id,
          trackIndex: 0,
        });
      }
    }
  }

  const captionClips = (byTrack.get(2) || []).filter((c) => !c.stickerEmoji);
  let bilingualCount = 0;
  let monolingualCount = 0;
  const emptyCaptionIds: string[] = [];
  const shortCaptionIds: string[] = [];
  const missingBilingualIds: string[] = [];

  for (const cap of captionClips) {
    const text = String(cap.subtitleText || '').trim();
    if (!text) {
      emptyCaptionIds.push(cap.id);
      issues.push({
        severity: 'warning',
        code: 'EMPTY_CAPTION',
        message: `Caption clip '${cap.id}' has empty subtitleText.`,
        clipId: cap.id,
        trackIndex: 2,
      });
      continue;
    }
    if (cap.duration < 0.4) {
      shortCaptionIds.push(cap.id);
      issues.push({
        severity: 'warning',
        code: 'CAPTION_TOO_SHORT',
        message: `Caption clip '${cap.id}' duration (${cap.duration.toFixed(2)}s) is under 0.40s.`,
        clipId: cap.id,
        trackIndex: 2,
      });
    }
    if (hasBilingualLines(text)) {
      bilingualCount += 1;
    } else {
      monolingualCount += 1;
      missingBilingualIds.push(cap.id);
    }
  }

  if (requireBilingual) {
    if (captionClips.length === 0) {
      issues.push({
        severity: 'error',
        code: 'BILINGUAL_CAPTIONS_MISSING',
        message: 'Bilingual captions are required, but Track 2 has no caption clips.',
        trackIndex: 2,
      });
    } else if (missingBilingualIds.length > 0) {
      for (const cid of missingBilingualIds) {
        issues.push({
          severity: 'error',
          code: 'BILINGUAL_PARITY_MISSING',
          message: `Caption '${cid}' is missing a secondary translation line.`,
          clipId: cid,
          trackIndex: 2,
        });
      }
    }
  }

  if (maxDurationSec !== null && diagnostics.totalDurationSec > maxDurationSec) {
    issues.push({
      severity: 'error',
      code: 'DURATION_LIMIT_EXCEEDED',
      message: `Sequence duration ${diagnostics.totalDurationSec}s exceeds maxDurationSec=${maxDurationSec}s.`,
    });
  }

  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;

  return {
    result: {
      exportReady: errorCount === 0 && integrity.valid,
      aspectRatio,
      errorCount,
      warningCount,
      diagnostics,
      integrity,
      trackCounts,
      overlaps,
      gapsOnTrack0,
      captionAudit: {
        total: captionClips.length,
        bilingualCount,
        monolingualCount,
        emptyCaptionIds,
        shortCaptionIds,
        missingBilingualIds,
      },
      issues,
    },
  };
}

function runBatchRenameTracks(
  clips: TimelineClip[],
  args: Record<string, any>
): { error?: string; result?: Record<string, any> } {
  const rawPrefix = String(args.prefix).trim();
  if (/[\x00\r\n]/.test(rawPrefix)) {
    return { error: 'prefix contains disallowed control characters.' };
  }

  let trackSet: Set<number> | null = null;
  if (args.trackIndices !== undefined) {
    const arr = args.trackIndices as number[];
    for (const t of arr) {
      if (!Number.isInteger(t) || t < 0 || t > 7) {
        return { error: `Invalid track index ${t} in trackIndices; expected integers in [0, 7].` };
      }
    }
    trackSet = new Set(arr);
  }

  const startIndex = args.startIndex !== undefined ? Number(args.startIndex) : 1;
  if (!Number.isInteger(startIndex) || startIndex < 0) {
    return { error: `Invalid startIndex ${args.startIndex}; expected integer >= 0.` };
  }

  const zeroPad = args.zeroPad !== undefined ? Number(args.zeroPad) : 2;
  if (!Number.isInteger(zeroPad) || zeroPad < 1 || zeroPad > 6) {
    return { error: `Invalid zeroPad ${args.zeroPad}; expected integer in [1, 6].` };
  }

  const preserveExtension = args.preserveExtension !== undefined ? Boolean(args.preserveExtension) : true;
  const includeTrackTag = Boolean(args.includeTrackTag);

  const targets = clips
    .filter((c) => trackSet === null || trackSet.has(c.trackIndex))
    .sort((a, b) => a.trackIndex - b.trackIndex || a.startTime - b.startTime || a.id.localeCompare(b.id));

  const newNamesById = new Map<string, string>();
  const renames: Array<{ clipId: string; trackIndex: number; oldName: string; newName: string }> = [];

  targets.forEach((clip, idx) => {
    const seqNum = String(startIndex + idx).padStart(zeroPad, '0');
    const extMatch = preserveExtension ? /\.([A-Za-z0-9]{1,8})$/.exec(clip.name || '') : null;
    const ext = extMatch ? `.${extMatch[1]}` : '';
    const trackTag = includeTrackTag ? `_T${clip.trackIndex}` : '';
    const nextName = `${rawPrefix}${trackTag}_${seqNum}${ext}`;
    newNamesById.set(clip.id, nextName);
    if (nextName !== clip.name) {
      renames.push({
        clipId: clip.id,
        trackIndex: clip.trackIndex,
        oldName: clip.name,
        newName: nextName,
      });
    }
  });

  const nextClips = clips.map((c) =>
    newNamesById.has(c.id) ? { ...c, name: newNamesById.get(c.id)! } : { ...c }
  );

  const totalSpan = Number(
    clips.reduce((acc, c) => Math.max(acc, (c.startTime || 0) + (c.duration || 0)), 0).toFixed(2)
  );
  const clipById = new Map(nextClips.map((c) => [c.id, c]));

  return {
    result: {
      clips: nextClips,
      matchedCount: targets.length,
      renamedCount: renames.length,
      renames,
      diff: {
        hasChanges: renames.length > 0,
        addedCount: 0,
        removedCount: 0,
        modifiedCount: renames.length,
        totalDurationBefore: totalSpan,
        totalDurationAfter: totalSpan,
        entries: renames.map((r) => {
          const updated = clipById.get(r.clipId);
          return {
            kind: 'modified',
            clipId: r.clipId,
            clipName: r.newName,
            trackIndex: r.trackIndex,
            startTime: updated?.startTime ?? 0,
            duration: updated?.duration ?? 0,
            changedFields: [{ field: 'name', before: r.oldName, after: r.newName }],
            summary: `~ ${r.oldName} -> ${r.newName}`,
          };
        }),
      },
    },
  };
}

function runPresetCatalog(args: Record<string, any>): { error?: string; result?: Record<string, any> } {
  const category =
    typeof args.category === 'string' && args.category.trim() ? args.category.trim().toLowerCase() : 'all';
  if (!VALID_PRESET_CATEGORIES.has(category)) {
    return {
      error: `Unknown preset category '${category}'; expected one of all, motifs, export, luts, ffmpeg, tracks.`,
    };
  }
  const query = typeof args.query === 'string' ? args.query.trim().toLowerCase() : '';
  const matchesQuery = (item: unknown): boolean => {
    if (!query) return true;
    return JSON.stringify(item).toLowerCase().includes(query);
  };

  const items: Record<string, any> = {};
  const counts: Record<string, number> = {};

  if (category === 'all' || category === 'motifs') {
    const filtered = MOTIF_PRESET_CATALOG.filter(matchesQuery);
    items.motifs = filtered;
    counts.motifs = filtered.length;
  }
  if (category === 'all' || category === 'export') {
    const filtered = EXPORT_PLATFORM_PRESETS.filter(matchesQuery);
    items.export = filtered;
    counts.export = filtered.length;
  }
  if (category === 'all' || category === 'luts') {
    const filtered = FILM_LUT_PRESET_LIST.filter(matchesQuery);
    items.luts = filtered;
    counts.luts = filtered.length;
  }
  if (category === 'all' || category === 'tracks') {
    const filtered = DEFAULT_TIMELINE_TRACKS.filter(matchesQuery);
    items.tracks = filtered;
    counts.tracks = filtered.length;
  }
  if (category === 'all' || category === 'ffmpeg') {
    const aspectRatios = Object.fromEntries(
      Object.entries(FFMPEG_STUDIO_PRESETS.aspectRatios).filter(([k, v]) => matchesQuery([k, v]))
    );
    const colorSpaces = Object.fromEntries(
      Object.entries(FFMPEG_STUDIO_PRESETS.colorSpaces).filter(([k, v]) => matchesQuery([k, v]))
    );
    const loudnessTargetsLufs = FFMPEG_STUDIO_PRESETS.loudnessTargetsLufs.filter((v) =>
      matchesQuery(v)
    );
    items.ffmpeg = query
      ? {
          aspectRatios,
          colorSpaces,
          ...(loudnessTargetsLufs.length > 0 ? { loudnessTargetsLufs } : {}),
        }
      : FFMPEG_STUDIO_PRESETS;
    counts.ffmpeg =
      Object.keys(aspectRatios).length + Object.keys(colorSpaces).length;
  }

  return {
    result: {
      category,
      query,
      counts,
      items,
    },
  };
}

export function handleMcpJsonRpcRequest(req: JsonRpcRequest): JsonRpcResponse {
  const id = req.id ?? null;

  if (req.method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {}, resources: {}, prompts: {} },
        serverInfo: { name: 'tdocut-timeline-mcp', version: '1.1.0' },
      },
    };
  }

  if (req.method === 'ping') {
    return {
      jsonrpc: '2.0',
      id,
      result: {},
    };
  }

  if (req.method === 'tools/list') {
    return {
      jsonrpc: '2.0',
      id,
      result: { tools: TDO_MCP_TOOLS },
    };
  }

  if (req.method === 'resources/list') {
    return {
      jsonrpc: '2.0',
      id,
      result: { resources: TDO_MCP_RESOURCES },
    };
  }

  if (req.method === 'resources/read') {
    const uri = req.params?.uri;
    if (typeof uri !== 'string' || uri.trim().length === 0) {
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32602, message: "Missing or invalid required parameter 'uri'." },
      };
    }
    const resource = readMcpResource(uri.trim());
    if (!resource) {
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32602, message: `Unknown resource URI: ${uri}` },
      };
    }
    return {
      jsonrpc: '2.0',
      id,
      result: {
        contents: [resource],
      },
    };
  }

  if (req.method === 'prompts/list') {
    return {
      jsonrpc: '2.0',
      id,
      result: { prompts: TDO_MCP_PROMPTS },
    };
  }

  if (req.method === 'prompts/get') {
    const promptName = req.params?.name;
    if (typeof promptName !== 'string' || promptName.trim().length === 0) {
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32602, message: "Missing or invalid required parameter 'name'." },
      };
    }
    const prompt = TDO_MCP_PROMPTS.find((p) => p.name === promptName);
    if (!prompt) {
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32602, message: `Unknown prompt: ${promptName}` },
      };
    }
    const promptArgs = isPlainObject(req.params?.arguments) ? req.params.arguments : {};
    for (const arg of prompt.arguments) {
      if (arg.required && (typeof promptArgs[arg.name] !== 'string' || !promptArgs[arg.name].trim())) {
        return {
          jsonrpc: '2.0',
          id,
          error: { code: -32602, message: `Missing required prompt argument '${arg.name}'.` },
        };
      }
    }
    return {
      jsonrpc: '2.0',
      id,
      result: {
        description: prompt.description,
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: `${prompt.description}\nArguments: ${JSON.stringify(promptArgs)}`,
            },
          },
        ],
      },
    };
  }

  if (req.method === 'tools/call') {
    if (!isPlainObject(req.params) || typeof req.params.name !== 'string' || !req.params.name.trim()) {
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32602, message: "Missing or invalid required parameter 'name'." },
      };
    }

    const toolName = req.params.name;
    const toolDef = TDO_MCP_TOOLS.find((t) => t.name === toolName);
    if (!toolDef) {
      return { jsonrpc: '2.0', id, error: { code: -32602, message: `Unknown tool: ${toolName}` } };
    }

    const rawArgs = req.params.arguments === undefined ? {} : req.params.arguments;
    const validationErr = validateToolArguments(toolDef, rawArgs);
    if (validationErr) {
      return { jsonrpc: '2.0', id, error: { code: -32602, message: validationErr } };
    }

    const args = rawArgs as Record<string, any>;
    const clips: TimelineClip[] = Array.isArray(args.clips) ? args.clips : [];
    const tacks: TimelineTack[] = Array.isArray(args.tacks) ? args.tacks : [];

    let payload: any;
    if (toolName === 'probe_timeline_state') {
      payload = {
        diagnostics: computeSequenceDiagnostics(clips),
        integrity: validateTimelineIntegrity(clips),
      };
    } else if (toolName === 'validate_timeline_integrity') {
      payload = validateTimelineIntegrity(clips);
    } else if (toolName === 'compute_timeline_diff') {
      const before = args.beforeClips as TimelineClip[];
      const after = args.afterClips as TimelineClip[];
      payload = computeTimelineDiff(before, after);
    } else if (toolName === 'build_ffmpeg_verify_cmd') {
      const inputPath = String(args.inputPath);
      const outputPath = String(args.outputPath);
      const unsafeShellPattern = /["'`$;\r\n|&<>%]/;
      if (unsafeShellPattern.test(inputPath) || unsafeShellPattern.test(outputPath)) {
        return {
          jsonrpc: '2.0',
          id,
          error: { code: -32602, message: 'Unsafe characters detected in inputPath or outputPath.' },
        };
      }
      const crf = typeof args.crf === 'number' ? args.crf : 18;
      if (crf < 0 || crf > 51) {
        return { jsonrpc: '2.0', id, error: { code: -32602, message: `Invalid crf ${crf}; expected [0, 51].` } };
      }
      const sampleClips =
        clips.length > 0
          ? clips
          : [createDefaultClip({ id: 'probe_clip', name: inputPath, trackIndex: 0, filePath: inputPath })];
      const encodeCmd = buildFfmpegMatrixCommand(
        sampleClips,
        {
          spoofIphoneMeta: false,
          injectMicroNoise: false,
          audioPitchShift: false,
          variantCount: 1,
          gpuEncoder: 'libx264',
          crf,
          preset: 'medium',
        },
        1,
        false,
        crf,
        'medium'
      );
      payload = {
        probeInputCmd: `ffprobe -v error -show_format -show_streams "${inputPath}"`,
        encodeCmd,
        verifyOutputCmd: `ffprobe -v error -select_streams v:0 -show_entries stream=codec_name,width,height,r_frame_rate,bit_rate -of json "${outputPath}"`,
      };
    } else if (toolName === 'export_edl') {
      const title = typeof args.title === 'string' && args.title.trim() ? args.title.trim() : 'TDO CUT SEQUENCE';
      const fps = typeof args.fps === 'number' ? args.fps : 30;
      if (fps <= 0 || fps > 240) {
        return { jsonrpc: '2.0', id, error: { code: -32602, message: `Invalid fps ${fps}; expected (0, 240].` } };
      }
      const edl = exportTimelineToEdl(clips, title, fps);
      const eventCount = clips.filter((c) => c.trackIndex === 0 || (c.trackIndex === 2 && !c.subtitleText)).length;
      payload = {
        format: 'cmx3600',
        title: title.toUpperCase(),
        fps,
        eventCount,
        edl,
      };
    } else if (toolName === 'export_srt') {
      const includeVtt = Boolean(args.includeVtt);
      const srt = exportSubtitlesToSrt(clips);
      const subtitleTracks = new Set([2, 6, 8, 9, 10, 11, 12]);
      const subtitleCount = clips.filter(
        (c) => !c.disabled && !c.stickerEmoji && (subtitleTracks.has(c.trackIndex) || Boolean(c.subtitleText?.trim()))
      ).length;
      payload = {
        format: 'srt',
        subtitleCount,
        srt,
        ...(includeVtt ? { vtt: exportSubtitlesToVtt(clips) } : {}),
      };
    } else if (toolName === 'export_chapters') {
      const markers: TimelineMarker[] = Array.isArray(args.markers) ? args.markers : [];
      const chapters = exportMarkersToYouTubeChapters(markers, clips);
      const chapterCount = chapters.trim() ? chapters.trim().split(/\r?\n/).length : 0;
      payload = {
        format: 'youtube-chapters',
        chapterCount,
        chapters,
      };
    } else if (toolName === 'auto_beat_cut') {
      const beatRes = runAutoBeatCut(clips, args);
      if (beatRes.error) {
        return { jsonrpc: '2.0', id, error: { code: -32602, message: beatRes.error } };
      }
      payload = beatRes.result;
    } else if (toolName === 'timeline_audit') {
      const auditRes = runTimelineAudit(clips, args);
      if (auditRes.error) {
        return { jsonrpc: '2.0', id, error: { code: -32602, message: auditRes.error } };
      }
      payload = auditRes.result;
    } else if (toolName === 'batch_rename_tracks') {
      const renameRes = runBatchRenameTracks(clips, args);
      if (renameRes.error) {
        return { jsonrpc: '2.0', id, error: { code: -32602, message: renameRes.error } };
      }
      payload = renameRes.result;
    } else if (toolName === 'preset_catalog') {
      const catalogRes = runPresetCatalog(args);
      if (catalogRes.error) {
        return { jsonrpc: '2.0', id, error: { code: -32602, message: catalogRes.error } };
      }
      payload = catalogRes.result;
    } else if (toolName === 'export_capcut_draft') {
      const aspectRatio =
        typeof args.aspectRatio === 'string' && args.aspectRatio.trim() ? args.aspectRatio.trim() : '16:9';
      const projectName =
        typeof args.projectName === 'string' && args.projectName.trim() ? args.projectName.trim() : 'TDOCUT_Draft';
      payload = generateCapCutDraftBundle(clips, aspectRatio, projectName);
    } else if (toolName === 'analyze_silence_cuts') {
      const totalDur = Number(args.totalDurationSec);
      if (!Number.isFinite(totalDur) || totalDur <= 0) {
        return {
          jsonrpc: '2.0',
          id,
          error: { code: -32602, message: `Invalid totalDurationSec ${String(args.totalDurationSec)}; expected > 0.` },
        };
      }
      if (!Array.isArray(args.silenceSegments)) {
        return {
          jsonrpc: '2.0',
          id,
          error: { code: -32602, message: 'silenceSegments must be an array of { start_sec, end_sec } objects.' },
        };
      }
      const minKeepSec =
        typeof args.minKeepSec === 'number' && Number.isFinite(args.minKeepSec)
          ? Math.max(0.05, args.minKeepSec)
          : 0.25;
      const silences = args.silenceSegments
        .map((seg: any) => ({
          start_sec: Math.max(0, Number(seg?.start_sec ?? seg?.startSec ?? 0)),
          end_sec: Math.min(totalDur, Number(seg?.end_sec ?? seg?.endSec ?? 0)),
        }))
        .filter((s) => Number.isFinite(s.start_sec) && Number.isFinite(s.end_sec) && s.end_sec > s.start_sec)
        .sort((a, b) => a.start_sec - b.start_sec);
      const keepSegments: Array<{ start_sec: number; end_sec: number; duration_sec: number }> = [];
      let cursor = 0;
      for (const s of silences) {
        if (s.start_sec - cursor >= minKeepSec) {
          keepSegments.push({
            start_sec: Number(cursor.toFixed(3)),
            end_sec: Number(s.start_sec.toFixed(3)),
            duration_sec: Number((s.start_sec - cursor).toFixed(3)),
          });
        }
        cursor = Math.max(cursor, s.end_sec);
      }
      if (totalDur - cursor >= minKeepSec) {
        keepSegments.push({
          start_sec: Number(cursor.toFixed(3)),
          end_sec: Number(totalDur.toFixed(3)),
          duration_sec: Number((totalDur - cursor).toFixed(3)),
        });
      }
      const mergedSilences: Array<{ start_sec: number; end_sec: number }> = [];
      for (const s of silences) {
        const last = mergedSilences[mergedSilences.length - 1];
        if (last && s.start_sec <= last.end_sec) {
          last.end_sec = Math.max(last.end_sec, s.end_sec);
        } else {
          mergedSilences.push({ start_sec: s.start_sec, end_sec: s.end_sec });
        }
      }
      const totalSilenceSec = Number(
        mergedSilences.reduce((acc, s) => acc + Math.max(0, s.end_sec - s.start_sec), 0).toFixed(3)
      );
      payload = {
        totalDurationSec: Number(totalDur.toFixed(3)),
        totalSilenceSec,
        speechRatio: Number(Math.max(0, Math.min(1, (totalDur - totalSilenceSec) / totalDur)).toFixed(4)),
        silenceCount: silences.length,
        keepSegments,
        suggestedCutCount: Math.max(0, keepSegments.length - 1),
      };
    } else {
      const mutRes = executeTimelineToolCall(clips, tacks, {
        tool: toolName as TimelineToolName,
        args,
      });
      payload = mutRes;
    }

    return {
      jsonrpc: '2.0',
      id,
      result: {
        content: [{ type: 'text', text: JSON.stringify(payload) }],
        structuredContent: payload,
      },
    };
  }

  return {
    jsonrpc: '2.0',
    id,
    error: { code: -32601, message: `Method not found: ${req.method}` },
  };
}

// Run stdio MCP loop only when launched directly as a CLI script
const isDirectCli =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv.some((a) => /tdocut_mcp_server\.(ts|js|mjs)$/i.test(a));

if (isDirectCli) {
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      const req = JSON.parse(trimmed) as unknown;
      if (!isPlainObject(req) || typeof req.method !== 'string') {
        process.stdout.write(
          JSON.stringify({
            jsonrpc: '2.0',
            id: isPlainObject(req) && req.id !== undefined ? req.id : null,
            error: { code: -32600, message: 'Invalid Request' },
          }) + '\n'
        );
        return;
      }
      if (req.id === undefined || req.method.startsWith('notifications/')) return;
      const resp = handleMcpJsonRpcRequest(req as unknown as JsonRpcRequest);
      process.stdout.write(JSON.stringify(resp) + '\n');
    } catch (err: any) {
      process.stdout.write(
        JSON.stringify({
          jsonrpc: '2.0',
          id: null,
          error: { code: -32700, message: err?.message || 'Parse error' },
        }) + '\n'
      );
    }
  });
}
