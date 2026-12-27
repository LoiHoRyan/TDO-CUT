import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultClip } from '../src/utils/timelineEngine.ts';
import {
  TDO_MCP_PROMPTS,
  TDO_MCP_RESOURCES,
  TDO_MCP_TOOLS,
  handleMcpJsonRpcRequest,
} from './tdocut_mcp_server.ts';

test('MCP initialize, ping, tools/list, resources/list, resources/read & prompts/list', () => {
  const initRes = handleMcpJsonRpcRequest({ jsonrpc: '2.0', id: 1, method: 'initialize' });
  assert.equal(initRes.result?.serverInfo?.name, 'tdocut-timeline-mcp');
  assert.ok(initRes.result?.capabilities?.tools);
  assert.ok(initRes.result?.capabilities?.resources);
  assert.ok(initRes.result?.capabilities?.prompts);

  const pingRes = handleMcpJsonRpcRequest({ jsonrpc: '2.0', id: 2, method: 'ping' });
  assert.deepEqual(pingRes.result, {});

  const listRes = handleMcpJsonRpcRequest({ jsonrpc: '2.0', id: 3, method: 'tools/list' });
  assert.equal(listRes.result?.tools?.length, TDO_MCP_TOOLS.length);
  for (const name of [
    'add_motif',
    'build_ffmpeg_verify_cmd',
    'export_edl',
    'export_srt',
    'export_chapters',
    'auto_beat_cut',
    'timeline_audit',
    'batch_rename_tracks',
    'preset_catalog',
  ]) {
    assert.ok(TDO_MCP_TOOLS.some((t) => t.name === name), `missing tool ${name}`);
  }

  const resList = handleMcpJsonRpcRequest({ jsonrpc: '2.0', id: 4, method: 'resources/list' });
  assert.equal(resList.result?.resources?.length, TDO_MCP_RESOURCES.length);

  for (const r of TDO_MCP_RESOURCES) {
    const readRes = handleMcpJsonRpcRequest({
      jsonrpc: '2.0',
      id: 5,
      method: 'resources/read',
      params: { uri: r.uri },
    });
    assert.equal(readRes.result?.contents?.[0]?.uri, r.uri);
    assert.ok(String(readRes.result?.contents?.[0]?.text || '').length > 10);
  }

  const promptsRes = handleMcpJsonRpcRequest({ jsonrpc: '2.0', id: 6, method: 'prompts/list' });
  assert.equal(promptsRes.result?.prompts?.length, TDO_MCP_PROMPTS.length);
  assert.ok(TDO_MCP_PROMPTS.some((p) => p.name === 'beat_sync_montage'));

  const promptGetRes = handleMcpJsonRpcRequest({
    jsonrpc: '2.0',
    id: 7,
    method: 'prompts/get',
    params: { name: 'beat_sync_montage', arguments: { bpm: '128' } },
  });
  assert.equal(promptGetRes.result?.messages?.[0]?.role, 'user');
});

test('MCP strict -32602 validation rejects missing/invalid params across tools, resources & prompts', () => {
  const missingClips = handleMcpJsonRpcRequest({
    jsonrpc: '2.0',
    id: 10,
    method: 'tools/call',
    params: { name: 'probe_timeline_state', arguments: {} },
  });
  assert.equal(missingClips.error?.code, -32602);

  const missingTime = handleMcpJsonRpcRequest({
    jsonrpc: '2.0',
    id: 11,
    method: 'tools/call',
    params: { name: 'split_clip', arguments: { clips: [] } },
  });
  assert.equal(missingTime.error?.code, -32602);

  const wrongType = handleMcpJsonRpcRequest({
    jsonrpc: '2.0',
    id: 12,
    method: 'tools/call',
    params: { name: 'split_clip', arguments: { clips: [], timeSec: 'four' } },
  });
  assert.equal(wrongType.error?.code, -32602);

  const emptyRequiredStr = handleMcpJsonRpcRequest({
    jsonrpc: '2.0',
    id: 13,
    method: 'tools/call',
    params: { name: 'trim_clip', arguments: { clips: [], clipId: '   ' } },
  });
  assert.equal(emptyRequiredStr.error?.code, -32602);

  const invalidBpm = handleMcpJsonRpcRequest({
    jsonrpc: '2.0',
    id: 14,
    method: 'tools/call',
    params: { name: 'auto_beat_cut', arguments: { clips: [], bpm: 5 } },
  });
  assert.equal(invalidBpm.error?.code, -32602);

  const invalidEdlFps = handleMcpJsonRpcRequest({
    jsonrpc: '2.0',
    id: 15,
    method: 'tools/call',
    params: { name: 'export_edl', arguments: { clips: [], fps: 0 } },
  });
  assert.equal(invalidEdlFps.error?.code, -32602);

  const missingUri = handleMcpJsonRpcRequest({
    jsonrpc: '2.0',
    id: 16,
    method: 'resources/read',
    params: {},
  });
  assert.equal(missingUri.error?.code, -32602);

  const unknownUri = handleMcpJsonRpcRequest({
    jsonrpc: '2.0',
    id: 17,
    method: 'resources/read',
    params: { uri: 'tdocut://does-not-exist' },
  });
  assert.equal(unknownUri.error?.code, -32602);

  const missingPromptArg = handleMcpJsonRpcRequest({
    jsonrpc: '2.0',
    id: 18,
    method: 'prompts/get',
    params: { name: 'beat_sync_montage', arguments: {} },
  });
  assert.equal(missingPromptArg.error?.code, -32602);
});

test('MCP tools/call executes export_edl, export_srt, export_chapters, and auto_beat_cut', () => {
  const timeline = [
    createDefaultClip({ id: 'v1', name: '01_Intro.mp4', trackIndex: 0, startTime: 0, duration: 4, sourceIn: 0 }),
    createDefaultClip({ id: 'v2', name: '02_Drop.mp4', trackIndex: 0, startTime: 4, duration: 4, sourceIn: 1 }),
    createDefaultClip({
      id: 's1',
      name: 'Sub 1',
      trackIndex: 2,
      startTime: 0.5,
      duration: 2.5,
      subtitleText: 'Welcome to TDO CUT',
    }),
  ];

  const edlRes = handleMcpJsonRpcRequest({
    jsonrpc: '2.0',
    id: 20,
    method: 'tools/call',
    params: { name: 'export_edl', arguments: { clips: timeline, title: 'Beat Edit', fps: 30 } },
  });
  assert.equal(edlRes.result?.structuredContent?.format, 'cmx3600');
  assert.equal(edlRes.result?.structuredContent?.eventCount, 2);
  assert.match(String(edlRes.result?.structuredContent?.edl), /TITLE: BEAT EDIT/);
  assert.match(String(edlRes.result?.structuredContent?.edl), /00:00:00:00 00:00:04:00/);

  const srtRes = handleMcpJsonRpcRequest({
    jsonrpc: '2.0',
    id: 21,
    method: 'tools/call',
    params: { name: 'export_srt', arguments: { clips: timeline, includeVtt: true } },
  });
  assert.equal(srtRes.result?.structuredContent?.subtitleCount, 1);
  assert.match(String(srtRes.result?.structuredContent?.srt), /00:00:00,500 --> 00:00:03,000/);
  assert.match(String(srtRes.result?.structuredContent?.vtt), /^WEBVTT/);

  const chapRes = handleMcpJsonRpcRequest({
    jsonrpc: '2.0',
    id: 22,
    method: 'tools/call',
    params: {
      name: 'export_chapters',
      arguments: {
        clips: timeline,
        markers: [
          { id: 'm1', timeSec: 0, label: 'Hook', color: '#00CAE0' },
          { id: 'm2', timeSec: 65, label: 'Breakdown', color: '#F59E0B' },
        ],
      },
    },
  });
  assert.equal(chapRes.result?.structuredContent?.chapterCount, 2);
  assert.equal(chapRes.result?.structuredContent?.chapters, '00:00 Hook\n01:05 Breakdown\n');

  const beatByBpmRes = handleMcpJsonRpcRequest({
    jsonrpc: '2.0',
    id: 23,
    method: 'tools/call',
    params: { name: 'auto_beat_cut', arguments: { clips: timeline, bpm: 120, beatsPerCut: 4 } },
  });
  // 120 BPM * 4 beatsPerCut = 2.0s cuts across 8s Track 0 (cuts at 2.0s, 6.0s; 4.0s is already a clip boundary)
  assert.equal(beatByBpmRes.result?.structuredContent?.cutCount, 2);
  assert.deepEqual(beatByBpmRes.result?.structuredContent?.cutTimestamps, [2, 6]);
  assert.equal(beatByBpmRes.result?.structuredContent?.diff?.hasChanges, true);

  const beatByListRes = handleMcpJsonRpcRequest({
    jsonrpc: '2.0',
    id: 24,
    method: 'tools/call',
    params: {
      name: 'auto_beat_cut',
      arguments: { clips: timeline, beatTimestampsSec: [1.25, 2.75, 5.5], beatsPerCut: 1 },
    },
  });
  assert.equal(beatByListRes.result?.structuredContent?.cutCount, 3);
  assert.deepEqual(beatByListRes.result?.structuredContent?.cutTimestamps, [1.25, 2.75, 5.5]);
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

test('MCP tools/call executes timeline_audit, batch_rename_tracks, and preset_catalog with strict validation', () => {
  const clips = [
    createDefaultClip({ id: 'v1', name: 'cam_a.mp4', trackIndex: 0, startTime: 0, duration: 4 }),
    createDefaultClip({ id: 'v2', name: 'cam_b.mp4', trackIndex: 0, startTime: 4, duration: 4 }),
    createDefaultClip({
      id: 'c1',
      name: 'Sub 1',
      trackIndex: 2,
      startTime: 0.5,
      duration: 2.5,
      subtitleText: 'Xin chào\nHello',
    }),
    createDefaultClip({
      id: 'c2',
      name: 'Sub 2',
      trackIndex: 2,
      startTime: 3.5,
      duration: 2.0,
      subtitleText: 'Single line only',
    }),
  ];

  // 1. timeline_audit catches missing bilingual line when requireBilingual=true and passes when false
  const auditRelaxed = handleMcpJsonRpcRequest({
    jsonrpc: '2.0',
    id: 30,
    method: 'tools/call',
    params: { name: 'timeline_audit', arguments: { clips, aspectRatio: '16:9', requireBilingual: false } },
  });
  assert.equal(auditRelaxed.result?.structuredContent?.exportReady, true);
  assert.equal(auditRelaxed.result?.structuredContent?.captionAudit?.bilingualCount, 1);
  assert.equal(auditRelaxed.result?.structuredContent?.captionAudit?.monolingualCount, 1);

  const auditStrict = handleMcpJsonRpcRequest({
    jsonrpc: '2.0',
    id: 31,
    method: 'tools/call',
    params: { name: 'timeline_audit', arguments: { clips, aspectRatio: '9:16', requireBilingual: true } },
  });
  assert.equal(auditStrict.result?.structuredContent?.exportReady, false);
  assert.deepEqual(auditStrict.result?.structuredContent?.captionAudit?.missingBilingualIds, ['c2']);

  const auditBadRatio = handleMcpJsonRpcRequest({
    jsonrpc: '2.0',
    id: 32,
    method: 'tools/call',
    params: { name: 'timeline_audit', arguments: { clips, aspectRatio: '21:9' } },
  });
  assert.equal(auditBadRatio.error?.code, -32602);

  // 2. batch_rename_tracks renames Track 0 clips chronologically preserving extension and produces diff
  const renameRes = handleMcpJsonRpcRequest({
    jsonrpc: '2.0',
    id: 33,
    method: 'tools/call',
    params: {
      name: 'batch_rename_tracks',
      arguments: {
        clips,
        trackIndices: [0],
        prefix: 'Scene',
        startIndex: 1,
        zeroPad: 2,
        preserveExtension: true,
        includeTrackTag: true,
      },
    },
  });
  assert.equal(renameRes.result?.structuredContent?.renamedCount, 2);
  assert.equal(renameRes.result?.structuredContent?.clips?.[0]?.name, 'Scene_T0_01.mp4');
  assert.equal(renameRes.result?.structuredContent?.clips?.[1]?.name, 'Scene_T0_02.mp4');
  assert.equal(renameRes.result?.structuredContent?.clips?.[2]?.name, 'Sub 1');
  assert.equal(renameRes.result?.structuredContent?.diff?.hasChanges, true);

  const renameEmptyPrefix = handleMcpJsonRpcRequest({
    jsonrpc: '2.0',
    id: 34,
    method: 'tools/call',
    params: { name: 'batch_rename_tracks', arguments: { clips, prefix: '   ' } },
  });
  assert.equal(renameEmptyPrefix.error?.code, -32602);

  // 3. preset_catalog queries built-in studio presets and rejects unknown categories
  const catalogAll = handleMcpJsonRpcRequest({
    jsonrpc: '2.0',
    id: 35,
    method: 'tools/call',
    params: { name: 'preset_catalog', arguments: { category: 'all' } },
  });
  assert.ok((catalogAll.result?.structuredContent?.counts?.motifs || 0) >= 6);
  assert.ok((catalogAll.result?.structuredContent?.counts?.export || 0) >= 4);
  assert.ok((catalogAll.result?.structuredContent?.counts?.luts || 0) >= 5);
  assert.ok((catalogAll.result?.structuredContent?.counts?.tracks || 0) >= 4);

  const catalogSearch = handleMcpJsonRpcRequest({
    jsonrpc: '2.0',
    id: 36,
    method: 'tools/call',
    params: { name: 'preset_catalog', arguments: { category: 'luts', query: 'kodak' } },
  });
  assert.equal(catalogSearch.result?.structuredContent?.counts?.luts, 1);
  assert.equal(catalogSearch.result?.structuredContent?.items?.luts?.[0]?.id, 'kodak_2383');

  const catalogBadCat = handleMcpJsonRpcRequest({
    jsonrpc: '2.0',
    id: 37,
    method: 'tools/call',
    params: { name: 'preset_catalog', arguments: { category: 'nonexistent' } },
  });
  assert.equal(catalogBadCat.error?.code, -32602);
});

test('MCP tools/call executes export_capcut_draft and analyze_silence_cuts with validation', () => {
  const clips = [
    createDefaultClip({ id: 'v1', name: 'Intro.mp4', trackIndex: 0, startTime: 0, duration: 4, scale: 115 }),
    createDefaultClip({ id: 't1', name: 'Sub', trackIndex: 2, startTime: 1, duration: 2, subtitleText: 'Xin chào' }),
  ];

  const capcutRes = handleMcpJsonRpcRequest({
    jsonrpc: '2.0',
    id: 40,
    method: 'tools/call',
    params: {
      name: 'export_capcut_draft',
      arguments: { clips, aspectRatio: '9:16', projectName: 'MCP Export' },
    },
  });
  const bundle = capcutRes.result?.structuredContent;
  assert.equal(bundle?.width, 1080);
  assert.equal(bundle?.height, 1920);
  assert.equal(bundle?.videoCount, 1);
  assert.equal(bundle?.textCount, 1);
  assert.ok(bundle?.draftContent && bundle?.draftMetaInfo);

  const silenceRes = handleMcpJsonRpcRequest({
    jsonrpc: '2.0',
    id: 41,
    method: 'tools/call',
    params: {
      name: 'analyze_silence_cuts',
      arguments: {
        totalDurationSec: 10,
        silenceSegments: [{ start_sec: 2, end_sec: 3.5 }, { start_sec: 7, end_sec: 8 }],
      },
    },
  });
  const sil = silenceRes.result?.structuredContent;
  assert.equal(sil?.totalSilenceSec, 2.5);
  assert.equal(sil?.keepSegments?.length, 3);
  assert.equal(sil?.suggestedCutCount, 2);

  const silenceBad = handleMcpJsonRpcRequest({
    jsonrpc: '2.0',
    id: 42,
    method: 'tools/call',
    params: { name: 'analyze_silence_cuts', arguments: { totalDurationSec: 0, silenceSegments: [] } },
  });
  assert.equal(silenceBad.error?.code, -32602);
});
