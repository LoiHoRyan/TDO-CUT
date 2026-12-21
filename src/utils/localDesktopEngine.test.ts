import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearLocalDesktopCapabilitiesCache,
  detectBeatsViaLocalPython,
  detectScenesViaLocalPython,
  detectSilenceViaLocalPython,
  probeLocalDesktopCapabilities,
  runCsharpHostAction,
  transcribeViaLocalPythonFasterWhisper,
} from './localDesktopEngine.ts';
import { probeLocalEngineCapabilities, runCsharpHostCli } from '../server/localEngine.ts';

test('probeLocalDesktopCapabilities returns null on Vercel/static deployments and resolves on self-host', async () => {
  const origFetch = globalThis.fetch;
  try {
    clearLocalDesktopCapabilitiesCache();
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ ok: true, service: 'tdo-cut-vercel-api', runtime: 'vercel-nodejs' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch;

    const cloudCaps = await probeLocalDesktopCapabilities(true);
    assert.equal(cloudCaps, null);

    clearLocalDesktopCapabilitiesCache();
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/health')) {
        return new Response(
          JSON.stringify({
            ok: true,
            selfHosted: true,
            ffmpegAvailable: true,
            pythonAvailable: true,
            csharpHostAvailable: true,
            endpoints: { localCapabilities: '/api/local/capabilities' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/api/local/capabilities')) {
        return new Response(
          JSON.stringify({
            ok: true,
            data: {
              selfHosted: true,
              ffmpegAvailable: true,
              ffprobeAvailable: true,
              pythonAvailable: true,
              pythonVersion: '3.12.10',
              pythonCommand: 'python',
              csharpHostAvailable: true,
              csharpHostMode: 'dll',
              gpu: {
                encoders: ['h264_nvenc', 'hevc_nvenc'],
                nvidiaGpu: 'Quadro P2000',
                cudaReady: true,
                preferredH264: 'h264_nvenc',
                preferredHevc: 'hevc_nvenc',
              },
              packages: {
                faster_whisper: true,
                scenedetect: false,
                edge_tts: true,
                numpy: true,
                cv2: false,
                torch: false,
                rembg: false,
                PyQt6: false,
                yt_dlp: false,
              },
              features: {
                sceneCut: true,
                beatDetect: true,
                silenceDetect: true,
                fasterWhisper: true,
                edgeTts: true,
                gpuExport: true,
                csharpAudit: true,
              },
              checkedAt: new Date().toISOString(),
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response('{}', { status: 404 });
    }) as typeof fetch;

    const localCaps = await probeLocalDesktopCapabilities(true);
    assert.ok(localCaps);
    assert.equal(localCaps?.selfHosted, true);
    assert.equal(localCaps?.gpu.preferredH264, 'h264_nvenc');
    assert.equal(localCaps?.features.silenceDetect, true);
    assert.equal(localCaps?.features.csharpAudit, true);
  } finally {
    clearLocalDesktopCapabilitiesCache();
    globalThis.fetch = origFetch;
  }
});

test('localDesktopEngine helper methods dispatch Python bridge and C# Host requests cleanly', async () => {
  const origFetch = globalThis.fetch;
  try {
    clearLocalDesktopCapabilitiesCache();
    const fakeMediaBytes = new Uint8Array(64).fill(7);
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.startsWith('blob:mock-media')) {
        return new Response(fakeMediaBytes, { status: 200, headers: { 'Content-Type': 'video/mp4' } });
      }
      if (url.includes('/api/health')) {
        return new Response(JSON.stringify({ ok: true, selfHosted: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/api/local/capabilities')) {
        return new Response(
          JSON.stringify({
            ok: true,
            data: {
              selfHosted: true,
              ffmpegAvailable: true,
              ffprobeAvailable: true,
              pythonAvailable: true,
              pythonVersion: '3.12.10',
              pythonCommand: 'python',
              csharpHostAvailable: true,
              csharpHostMode: 'dll',
              gpu: {
                encoders: ['h264_nvenc'],
                nvidiaGpu: 'Quadro P2000',
                cudaReady: true,
                preferredH264: 'h264_nvenc',
                preferredHevc: 'hevc_nvenc',
              },
              packages: {
                faster_whisper: true,
                scenedetect: false,
                edge_tts: true,
                numpy: true,
                cv2: false,
                torch: false,
                rembg: false,
                PyQt6: false,
                yt_dlp: false,
              },
              features: {
                sceneCut: true,
                beatDetect: true,
                silenceDetect: true,
                fasterWhisper: true,
                edgeTts: true,
                gpuExport: true,
                csharpAudit: true,
              },
              checkedAt: new Date().toISOString(),
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/api/local/scene-cut')) {
        return new Response(
          JSON.stringify({
            ok: true,
            data: {
              engine: 'ffmpeg-select',
              cut_timestamps_sec: [2.5, 5.1],
              scenes: [
                { index: 1, start_sec: 0, end_sec: 2.5, duration_sec: 2.5 },
                { index: 2, start_sec: 2.5, end_sec: 5.1, duration_sec: 2.6 },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/api/local/beat-detect')) {
        return new Response(
          JSON.stringify({
            ok: true,
            data: { engine: 'ffmpeg-pcm-energy-flux', estimated_bpm: 124, beat_timestamps_sec: [0.5, 1.0, 1.5] },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/api/local/silence-detect')) {
        return new Response(
          JSON.stringify({
            ok: true,
            data: {
              silence_segments: [{ start_sec: 1.0, end_sec: 2.0, duration_sec: 1.0 }],
              keep_segments: [
                { start_sec: 0, end_sec: 1.0, duration_sec: 1.0 },
                { start_sec: 2.0, end_sec: 4.0, duration_sec: 2.0 },
              ],
              total_silence_sec: 1.0,
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/api/local/transcribe')) {
        return new Response(
          JSON.stringify({
            ok: true,
            data: {
              engine: 'faster-whisper',
              device: 'cuda',
              language: 'vi',
              segments: [{ start_sec: 0.1, end_sec: 1.6, text: 'Xin chào TDOCUT' }],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/api/local/csharp-audit')) {
        return new Response(
          JSON.stringify({ ok: true, mode: 'dll', output: 'TITLE: TEST\n' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response('{}', { status: 404 });
    }) as typeof fetch;

    const sc = await detectScenesViaLocalPython('blob:mock-media');
    assert.equal(sc?.scenes.length, 2);

    const bt = await detectBeatsViaLocalPython('blob:mock-media');
    assert.equal(bt?.estimatedBpm, 124);
    assert.deepEqual(bt?.beatTimestampsSec, [0.5, 1.0, 1.5]);

    const sil = await detectSilenceViaLocalPython('blob:mock-media');
    assert.equal(sil?.totalSilenceSec, 1.0);
    assert.equal(sil?.keepSegments.length, 2);

    const fw = await transcribeViaLocalPythonFasterWhisper(new Blob([fakeMediaBytes], { type: 'audio/wav' }));
    assert.equal(fw?.segments[0].text, 'Xin chào TDOCUT');
    assert.ok(fw?.engine.includes('cuda'));

    const cs = await runCsharpHostAction('export-edl', { id: 'p1', name: 'Test', clips: [] }, 30);
    assert.equal(cs?.ok, true);
    assert.equal(cs?.mode, 'dll');
  } finally {
    clearLocalDesktopCapabilitiesCache();
    globalThis.fetch = origFetch;
  }
});

test('server-side probeLocalEngineCapabilities returns valid schema and invokes C# TdoCutHost when compiled', async () => {
  const caps = await probeLocalEngineCapabilities(true);
  assert.equal(caps.selfHosted, true);
  assert.equal(typeof caps.ffmpegAvailable, 'boolean');
  assert.equal(typeof caps.pythonAvailable, 'boolean');
  assert.equal(typeof caps.csharpHostAvailable, 'boolean');
  assert.equal(caps.features.sceneCut, caps.ffmpegAvailable && caps.pythonAvailable);
  assert.equal(caps.features.beatDetect, caps.ffmpegAvailable && caps.pythonAvailable);
  assert.equal(caps.features.silenceDetect, caps.ffmpegAvailable && caps.pythonAvailable);
  assert.equal(caps.features.csharpAudit, caps.csharpHostAvailable);
  assert.ok(!Number.isNaN(Date.parse(caps.checkedAt)));

  if (caps.csharpHostAvailable) {
    const csharpSelfTest = await runCsharpHostCli(['--self-test']);
    assert.match(csharpSelfTest.stdout, /TdoCutHost self-test OK/);
  } else {
    await assert.rejects(() => runCsharpHostCli(['--self-test']), /TdoCutHost binary not found/);
  }
});
