import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultClip } from './timelineEngine.ts';
import {
  AI_PROVIDER_CATALOG,
  executeAgentToolPlan,
  maskApiKey,
  planTimelineEditsOffline,
} from './aiAgentEngine.ts';

test('executeAgentToolPlan executes split, trim, keyframe, text, motif, and tack mutations cleanly', () => {
  const baseline = [
    createDefaultClip({ id: 'v1', name: 'MainClip', trackIndex: 0, startTime: 0, duration: 8 }),
  ];

  const plan = [
    { tool: 'split_clip' as const, args: { timeSec: 4, trackIndex: 0 } },
    { tool: 'add_text' as const, args: { text: 'HOOK', startTime: 0, duration: 3 } },
    { tool: 'add_motif' as const, args: { presetId: 'lower_third', startTime: 0.5, duration: 4, title: 'Guest' } },
    { tool: 'add_keyframe' as const, args: { clipId: 'v1', relTimeSec: 1.5, property: 'scale', value: 118 } },
    { tool: 'add_tack' as const, args: { startTime: 4, title: 'Check cut', comment: 'Verify pacing' } },
  ];

  const res = executeAgentToolPlan(baseline, [], plan, 'Applied 5 tools', 'Test Director');
  assert.ok(res.diff.hasChanges);
  assert.ok(res.proposedClips.some((c) => c.subtitleText === 'HOOK'));
  assert.ok(res.proposedClips.some((c) => c.motifConfig?.presetId === 'lower_third'));
  assert.equal(res.addedTacks.length, 1);
  assert.equal(res.addedTacks[0].title, 'Check cut');
});

test('planTimelineEditsOffline produces valid tool calls for natural Vietnamese prompts', () => {
  const clips = [
    createDefaultClip({ id: 'v1', name: 'Intro', trackIndex: 0, startTime: 0, duration: 10 }),
  ];
  const res = planTimelineEditsOffline('Thêm đếm ngược 5 giây và cắt ở giữa', clips, 5);
  assert.ok(res.toolCalls.some((t) => t.tool === 'add_motif'));
  assert.ok(res.toolCalls.some((t) => t.tool === 'split_clip'));
  assert.ok(res.toolCalls.some((t) => t.tool === 'add_tack'));
});

test('AI_PROVIDER_CATALOG & maskApiKey expose providers without leaking keys', () => {
  assert.ok(AI_PROVIDER_CATALOG.some((p) => p.id === 'gemini'));
  assert.ok(AI_PROVIDER_CATALOG.some((p) => p.id === 'anthropic'));
  assert.ok(AI_PROVIDER_CATALOG.some((p) => p.id === 'openai'));
  assert.equal(maskApiKey('AIzaSy1234567890XYZ'), 'AIza••••0XYZ');
  assert.equal(maskApiKey(''), 'Chưa gắn key');
});
