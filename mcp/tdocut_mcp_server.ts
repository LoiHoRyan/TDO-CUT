/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import readline from 'node:readline';
import {
  buildFfmpegMatrixCommand,
  computeSequenceDiagnostics,
  createDefaultClip,
  validateTimelineIntegrity,
  type TimelineClip,
  type TimelineTack,
} from '../src/utils/timelineEngine';
import { computeTimelineDiff } from '../src/utils/timelineDiff';
import { executeTimelineToolCall, type TimelineToolName } from '../src/utils/aiAgentEngine';

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, any>;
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
];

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

export function handleMcpJsonRpcRequest(req: JsonRpcRequest): JsonRpcResponse {
  const id = req.id ?? null;

  if (req.method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'tdocut-timeline-mcp', version: '1.0.0' },
      },
    };
  }

  if (req.method === 'tools/list') {
    return {
      jsonrpc: '2.0',
      id,
      result: { tools: TDO_MCP_TOOLS },
    };
  }

  if (req.method === 'tools/call') {
    const toolName = String(req.params?.name || '');
    const args = (req.params?.arguments || {}) as Record<string, any>;
    const clips: TimelineClip[] = Array.isArray(args.clips) ? args.clips : [];
    const tacks: TimelineTack[] = Array.isArray(args.tacks) ? args.tacks : [];

    if (!TDO_MCP_TOOLS.some((t) => t.name === toolName)) {
      return { jsonrpc: '2.0', id, error: { code: -32602, message: `Unknown tool: ${toolName}` } };
    }

    let payload: any;
    if (toolName === 'probe_timeline_state') {
      payload = {
        diagnostics: computeSequenceDiagnostics(clips),
        integrity: validateTimelineIntegrity(clips),
      };
    } else if (toolName === 'validate_timeline_integrity') {
      payload = validateTimelineIntegrity(clips);
    } else if (toolName === 'compute_timeline_diff') {
      const before = Array.isArray(args.beforeClips) ? args.beforeClips : [];
      const after = Array.isArray(args.afterClips) ? args.afterClips : [];
      payload = computeTimelineDiff(before, after);
    } else if (toolName === 'build_ffmpeg_verify_cmd') {
      const inputPath = String(args.inputPath || 'input.mp4');
      const outputPath = String(args.outputPath || 'output.mp4');
      const crf = typeof args.crf === 'number' ? args.crf : 18;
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
      const req = JSON.parse(trimmed) as JsonRpcRequest;
      if (req.method === 'notifications/initialized') return;
      const resp = handleMcpJsonRpcRequest(req);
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
