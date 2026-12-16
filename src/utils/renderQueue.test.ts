import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STANDARD_RENDER_PRESETS,
  advanceRenderQueueState,
  createRenderQueueJob,
  createRenderQueueState,
  estimateRenderJobMetrics,
  pickNextQueuedJob,
  summarizeRenderQueueProgress,
} from './renderQueue.ts';

test('estimateRenderJobMetrics computes resolution/codec-aware bitrates, size, and render ETA', () => {
  const est1080 = estimateRenderJobMetrics(STANDARD_RENDER_PRESETS.youtube_1080p, 60);
  const est4k = estimateRenderJobMetrics(STANDARD_RENDER_PRESETS.youtube_4k, 60);

  assert.equal(est1080.totalFrames, 3600);
  assert.equal(est4k.totalFrames, 1800);
  assert.ok(est4k.videoBitrateBps > est1080.videoBitrateBps);
  assert.ok(est4k.estimatedRenderSec > est1080.estimatedRenderSec);
  assert.equal(
    est1080.estimatedSizeBytes,
    Math.round(((est1080.videoBitrateBps + est1080.audioBitrateBps) * 60) / 8)
  );
});

test('advanceRenderQueueState executes sequentially by priority weight and auto-advances on completion', () => {
  const jobLow = createRenderQueueJob({
    id: 'j-low',
    projectId: 'p1',
    projectName: 'Vlog 01',
    preset: STANDARD_RENDER_PRESETS.web_720p,
    durationSec: 30,
    priority: 'low',
    createdAtMs: 100,
  });
  const jobUrgent = createRenderQueueJob({
    id: 'j-urgent',
    projectId: 'p1',
    projectName: 'Vlog 01',
    preset: STANDARD_RENDER_PRESETS.tiktok_vertical,
    durationSec: 30,
    priority: 'urgent',
    createdAtMs: 200,
  });
  const jobNormal = createRenderQueueJob({
    id: 'j-normal',
    projectId: 'p1',
    projectName: 'Vlog 01',
    preset: STANDARD_RENDER_PRESETS.youtube_1080p,
    durationSec: 30,
    priority: 'normal',
    createdAtMs: 300,
  });

  let state = createRenderQueueState([], { maxConcurrent: 1 });
  state = advanceRenderQueueState(state, { type: 'enqueue', job: jobLow });
  state = advanceRenderQueueState(state, { type: 'enqueue', job: jobUrgent });
  state = advanceRenderQueueState(state, { type: 'enqueue', job: jobNormal });

  assert.equal(pickNextQueuedJob(state)?.id, 'j-urgent');

  state = advanceRenderQueueState(state, { type: 'start_next', nowMs: 1000 });
  assert.equal(state.jobs.find((j) => j.id === 'j-urgent')?.status, 'running');
  assert.equal(state.jobs.find((j) => j.id === 'j-normal')?.status, 'queued');

  state = advanceRenderQueueState(state, { type: 'progress', jobId: 'j-urgent', progress: 0.5 });
  let summary = summarizeRenderQueueProgress(state);
  assert.equal(summary.phase, 'rendering');
  assert.equal(summary.runningCount, 1);
  assert.equal(summary.activeJobs[0].progressPct, 50);

  // Completing urgent job automatically starts normal job (next highest priority)
  state = advanceRenderQueueState(state, {
    type: 'complete',
    jobId: 'j-urgent',
    outputUrl: 'blob:urgent',
    nowMs: 2000,
  });
  assert.equal(state.jobs.find((j) => j.id === 'j-urgent')?.status, 'completed');
  assert.equal(state.jobs.find((j) => j.id === 'j-normal')?.status, 'running');

  state = advanceRenderQueueState(state, { type: 'complete', jobId: 'j-normal', nowMs: 3000 });
  state = advanceRenderQueueState(state, { type: 'complete', jobId: 'j-low', nowMs: 4000 });

  summary = summarizeRenderQueueProgress(state);
  assert.equal(summary.phase, 'completed');
  assert.equal(summary.overallProgressPct, 100);
  assert.equal(summary.remainingEtaSec, 0);
});

test('advanceRenderQueueState handles auto-retry, terminal failure, pause/resume, and cancel', () => {
  const j1 = createRenderQueueJob({
    id: 'j1',
    projectId: 'p1',
    projectName: 'Demo',
    preset: STANDARD_RENDER_PRESETS.youtube_1080p,
    durationSec: 20,
    maxRetries: 1,
    createdAtMs: 10,
  });
  const j2 = createRenderQueueJob({
    id: 'j2',
    projectId: 'p1',
    projectName: 'Demo',
    preset: STANDARD_RENDER_PRESETS.web_720p,
    durationSec: 20,
    createdAtMs: 20,
  });

  let state = createRenderQueueState([j1, j2], { maxConcurrent: 1 });
  state = advanceRenderQueueState(state, { type: 'start_next', nowMs: 100 });
  assert.equal(state.jobs[0].attemptCount, 1);

  // First failure re-queues j1 since attemptCount (1) <= maxRetries (1) and immediately retries
  state = advanceRenderQueueState(state, { type: 'fail', jobId: 'j1', error: 'Encoder reset' });
  assert.equal(state.jobs[0].status, 'running');
  assert.equal(state.jobs[0].attemptCount, 2);

  // Second failure exhausts retries -> marks failed and starts j2
  state = advanceRenderQueueState(state, { type: 'fail', jobId: 'j1', error: 'Fatal OOM' });
  assert.equal(state.jobs[0].status, 'failed');
  assert.equal(state.jobs[1].status, 'running');

  // Pause & resume
  state = advanceRenderQueueState(state, { type: 'pause_queue' });
  assert.equal(summarizeRenderQueueProgress(state).phase, 'paused');
  state = advanceRenderQueueState(state, { type: 'resume_queue' });
  assert.equal(summarizeRenderQueueProgress(state).phase, 'rendering');

  // Cancel j2 -> summary reflects completed_with_errors due to j1 failure
  state = advanceRenderQueueState(state, { type: 'cancel', jobId: 'j2' });
  const endSummary = summarizeRenderQueueProgress(state);
  assert.equal(endSummary.phase, 'completed_with_errors');
  assert.equal(endSummary.failedCount, 1);
  assert.equal(endSummary.cancelledCount, 1);

  // Retry j1 and clear finished
  state = advanceRenderQueueState(state, { type: 'retry', jobId: 'j1' });
  assert.equal(state.jobs[0].status, 'queued');
  state = advanceRenderQueueState(state, { type: 'clear_finished' });
  assert.equal(state.jobs.length, 1);
  assert.equal(state.jobs[0].id, 'j1');
});
