import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultClip } from './timelineEngine.ts';
import { executeAgentToolPlan } from './aiAgentEngine.ts';
import { computeTimelineDiff, revertSingleDiffEntry } from './timelineDiff.ts';
import { serializeProjectBackup, parseProjectBackup, type StoredProject } from './projectDatabase.ts';
import { handleMcpJsonRpcRequest } from '../../mcp/tdocut_mcp_server.ts';

test('end-to-end director editing pipeline: Agent plan -> Diff -> Revert -> Backup -> MCP round-trip', () => {
  const baseline = [
    createDefaultClip({ id: 'base_1', name: 'IntroShot.mp4', trackIndex: 0, startTime: 0, duration: 10 }),
  ];

  // 1. Agent proposes edits across video, caption, Motif overlay & Tack review pin
  const proposal = executeAgentToolPlan(
    baseline,
    [],
    [
      { tool: 'split_clip', args: { timeSec: 5, trackIndex: 0 } },
      { tool: 'add_text', args: { text: 'Opening Hook', startTime: 0.2, duration: 2.8 } },
      { tool: 'add_motif', args: { presetId: 'kpi_card', startTime: 1, duration: 3, title: 'Views 2.4M' } },
      { tool: 'add_tack', args: { startTime: 5, title: 'Tighten seam', comment: 'Verify audio transition' } },
    ],
    'Prepared rough cut + overlays',
    'IntegrationVerifier'
  );

  assert.equal(proposal.addedTacks.length, 1);
  assert.ok(proposal.proposedClips.length >= 4);

  // 2. Inspect Timeline Diff and selectively revert only the injected Motif overlay
  const diffBeforeRevert = computeTimelineDiff(baseline, proposal.proposedClips);
  assert.ok(diffBeforeRevert.hasChanges);
  assert.ok(diffBeforeRevert.addedCount >= 3);

  const motifClip = proposal.proposedClips.find((c) => c.motifConfig?.presetId === 'kpi_card');
  assert.ok(motifClip, 'expected kpi_card Motif overlay clip');

  const afterPartialRevert = revertSingleDiffEntry(baseline, proposal.proposedClips, motifClip.id);
  assert.equal(afterPartialRevert.some((c) => c.id === motifClip.id), false);
  assert.ok(afterPartialRevert.some((c) => c.subtitleText === 'Opening Hook'));

  // 3. Serialize & parse project backup round-trip preserving tacks metadata
  const project: StoredProject = {
    id: 'proj-e2e-1',
    name: 'E2E Pipeline Project',
    createdAt: '2026-12-15T00:00:00.000Z',
    updatedAt: '2026-12-15T01:00:00.000Z',
    aspectRatio: '9:16',
    durationSec: 10,
    clips: afterPartialRevert,
    metadata: { tacks: proposal.addedTacks },
    version: 1,
  };

  const backupJson = serializeProjectBackup(project);
  const restored = parseProjectBackup(backupJson);
  assert.ok(restored);
  assert.equal(restored.clips.length, afterPartialRevert.length);
  assert.equal(restored.metadata?.tacks?.length, 1);

  // 4. Forward restored clips into MCP tools/call to verify diff & FFmpeg verification cmd
  const mcpDiffRes = handleMcpJsonRpcRequest({
    jsonrpc: '2.0',
    id: 10,
    method: 'tools/call',
    params: {
      name: 'compute_timeline_diff',
      arguments: { beforeClips: baseline, afterClips: restored.clips },
    },
  });
  assert.equal(mcpDiffRes.result?.structuredContent?.hasChanges, true);
});
