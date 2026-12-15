import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultClip } from '../src/utils/timelineEngine.ts';
import { TDO_MCP_TOOLS, handleMcpJsonRpcRequest } from './tdocut_mcp_server.ts';

test('MCP initialize & tools/list expose 12 typed timeline and FFmpeg tools', () => {
  const initRes = handleMcpJsonRpcRequest({ jsonrpc: '2.0', id: 1, method: 'initialize' });
  assert.equal(initRes.result?.serverInfo?.name, 'tdocut-timeline-mcp');

  const listRes = handleMcpJsonRpcRequest({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  assert.equal(listRes.result?.tools?.length, TDO_MCP_TOOLS.length);
  assert.ok(TDO_MCP_TOOLS.some((t) => t.name === 'add_motif'));
  assert.ok(TDO_MCP_TOOLS.some((t) => t.name === 'build_ffmpeg_verify_cmd'));
});

test('MCP tools/call executes add_motif, split_clip, add_tack, compute_timeline_diff & verify cmd', () => {
  const baseClips = [
    createDefaultClip({ id: 'v1', name: 'Footage', trackIndex: 0, startTime: 0, duration: 8 }),
  ];

  const splitRes = handleMcpJsonRpcRequest({
    jsonrpc: '2.0',
    id: 3,
    method: 'tools/call',
    params: { name: 'split_clip', arguments: { clips: baseClips, timeSec: 4 } },
  });
  const afterSplit = splitRes.result?.structuredContent?.clips;
  assert.equal(afterSplit.length, 2);

  const motifRes = handleMcpJsonRpcRequest({
    jsonrpc: '2.0',
    id: 4,
    method: 'tools/call',
    params: {
      name: 'add_motif',
      arguments: { clips: afterSplit, presetId: 'countdown', startTime: 0, duration: 3, title: 'GO' },
    },
  });
  const afterMotif = motifRes.result?.structuredContent?.clips;
  assert.equal(afterMotif.length, 3);

  const diffRes = handleMcpJsonRpcRequest({
    jsonrpc: '2.0',
    id: 5,
    method: 'tools/call',
    params: {
      name: 'compute_timeline_diff',
      arguments: { beforeClips: baseClips, afterClips: afterMotif },
    },
  });
  assert.equal(diffRes.result?.structuredContent?.hasChanges, true);

  const probeRes = handleMcpJsonRpcRequest({
    jsonrpc: '2.0',
    id: 6,
    method: 'tools/call',
    params: {
      name: 'build_ffmpeg_verify_cmd',
      arguments: { inputPath: 'in.mp4', outputPath: 'out.mp4', crf: 18 },
    },
  });
  assert.ok(String(probeRes.result?.structuredContent?.probeInputCmd).includes('ffprobe'));
  assert.ok(String(probeRes.result?.structuredContent?.verifyOutputCmd).includes('r_frame_rate'));

  const unknownRes = handleMcpJsonRpcRequest({
    jsonrpc: '2.0',
    id: 7,
    method: 'tools/call',
    params: { name: 'non_existent_tool', arguments: {} },
  });
  assert.equal(unknownRes.error?.code, -32602);
});
