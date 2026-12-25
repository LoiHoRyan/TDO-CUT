import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findNearestSampleIndex,
  findSyncSampleIndex,
  getEditListOffsetSec,
  VideoFrameReader,
  type VideoSample,
} from './videoFrameReader.ts';

const FPS = 30;

/** I P B B … samples in decode order, with a keyframe every `gop` frames. */
function makeSamples(count: number, gop: number): VideoSample[] {
  const order: number[] = [];
  for (let start = 0; start < count; start += gop) {
    const end = Math.min(count, start + gop);
    order.push(start);
    for (let i = start + 1; i < end; i += 3) {
      const anchor = Math.min(i + 2, end - 1);
      order.push(anchor);
      for (let b = i; b < anchor; b++) order.push(b);
    }
  }
  return order.map((frame) => ({
    timeSec: frame / FPS,
    durationSec: 1 / FPS,
    isSync: frame % gop === 0,
    data: new Uint8Array(),
  }));
}

/**
 * Behaves like a hardware decoder: the queue empties at once, frames come out later in presentation
 * order, the last `hold` frames wait for more input, and decoding stalls while too many are open.
 */
class FakeDecoder {
  static opened = 0;
  static maxOpen = 0;
  static decoded = 0;
  state = 'unconfigured';
  decodeQueueSize = 0;
  ondequeue: (() => void) | null = null;
  private pending: number[] = [];
  private generation = 0;
  private needsKey = true;

  constructor(private init: VideoDecoderInit, private hold: number, private maxFrames: number) {}
  configure() {
    this.state = 'configured';
  }
  reset() {
    this.generation++;
    this.pending = [];
    this.needsKey = true;
    this.state = 'unconfigured';
  }
  close() {
    this.reset();
    this.state = 'closed';
  }
  decode(chunk: { type: string; timestamp: number }) {
    assert.ok(!this.needsKey || chunk.type === 'key', 'a delta chunk was fed without its keyframe');
    this.needsKey = false;
    FakeDecoder.decoded++;
    this.pending.push(chunk.timestamp);
    this.pending.sort((a, b) => a - b);
    this.emit(this.hold);
  }
  async flush() {
    this.emit(0);
    this.needsKey = true;
    await new Promise((r) => setTimeout(r, 3));
  }
  private emit(hold: number) {
    const generation = this.generation;
    setTimeout(() => {
      while (generation === this.generation && this.pending.length > hold && FakeDecoder.opened < this.maxFrames) {
        this.init.output(this.makeFrame(this.pending.shift()!));
      }
    }, 1);
  }
  private makeFrame(timestamp: number): VideoFrame {
    FakeDecoder.opened++;
    FakeDecoder.maxOpen = Math.max(FakeDecoder.maxOpen, FakeDecoder.opened);
    let open = true;
    return {
      timestamp,
      clone: () => this.makeFrame(timestamp),
      close: () => {
        if (open) FakeDecoder.opened--;
        open = false;
      },
    } as unknown as VideoFrame;
  }
}

function makeReader(samples: VideoSample[], { hold = 4, maxFrames = 24 } = {}) {
  FakeDecoder.opened = 0;
  FakeDecoder.maxOpen = 0;
  FakeDecoder.decoded = 0;
  return new VideoFrameReader(samples, { codec: 'fake' }, {
    createDecoder: (init) => new FakeDecoder(init, hold, maxFrames) as unknown as VideoDecoder,
    createChunk: (init) => init as unknown as EncodedVideoChunk,
  });
}

async function readFrames(reader: VideoFrameReader, wanted: number[]): Promise<Array<number | null>> {
  const got: Array<number | null> = [];
  for (const frame of wanted) {
    const vf = await reader.getFrameAtTime(frame / FPS);
    got.push(vf ? Math.round((vf.timestamp / 1_000_000) * FPS) : null);
    vf?.close();
  }
  return got;
}

const range = (from: number, to: number, step = 1) =>
  Array.from({ length: Math.ceil((to - from) / step) }, (_, i) => from + i * step);

test('returns every frame in order, across keyframes and up to the last frame', async () => {
  const reader = makeReader(makeSamples(90, 30));
  const wanted = range(0, 90);
  assert.deepEqual(await readFrames(reader, wanted), wanted);
  reader.close();
  assert.equal(FakeDecoder.opened, 0);
});

test('starts exactly on the requested frame in the middle or at the end of a GOP', async () => {
  for (const start of [57, 59, 60, 61]) {
    const reader = makeReader(makeSamples(150, 30));
    const wanted = range(start, start + 12);
    assert.deepEqual(await readFrames(reader, wanted), wanted);
    reader.close();
  }
});

test('starts deep inside a long GOP without keeping the skipped frames open', async () => {
  const reader = makeReader(makeSamples(300, 300));
  const wanted = range(219, 240);
  assert.deepEqual(await readFrames(reader, wanted), wanted);
  assert.ok(FakeDecoder.maxOpen < 24, `kept ${FakeDecoder.maxOpen} frames open`);
  reader.close();
});

test('plays backwards through long GOPs without decoding everything again for each frame', async () => {
  const reader = makeReader(makeSamples(150, 150));
  const wanted = range(0, 120).reverse();
  assert.deepEqual(await readFrames(reader, wanted), wanted);
  assert.ok(FakeDecoder.maxOpen < 24, `kept ${FakeDecoder.maxOpen} frames open`);
  assert.ok(FakeDecoder.decoded < 120 * 20, `decoded ${FakeDecoder.decoded} samples`);
  reader.close();
});

test('handles speed changes, repeated frames, jumps and reset', async () => {
  const reader = makeReader(makeSamples(300, 30));
  const wanted = [0, 0, 1, 1, ...range(4, 100, 4), 250, 251, 20, 21, 299, 299];
  assert.deepEqual(await readFrames(reader, wanted), wanted);
  reader.reset();
  assert.deepEqual(await readFrames(reader, [0, 1, 2]), [0, 1, 2]);
  reader.close();
});

test('copes with decoders that hold back many frames', async () => {
  const reader = makeReader(makeSamples(120, 30), { hold: 16 });
  const wanted = range(50, 70);
  assert.deepEqual(await readFrames(reader, wanted), wanted);
  reader.close();
});

test('gives up instead of returning a distant frame', async () => {
  const reader = makeReader(makeSamples(30, 30));
  const failing = makeReader([]);
  assert.equal(await failing.getFrameAtTime(1), null);
  reader.close();
  assert.equal(await reader.getFrameAtTime(0), null);
});

test('sample lookups work in decode order and respect open GOPs', () => {
  const samples = makeSamples(90, 30);
  assert.equal(samples[findNearestSampleIndex(samples, 41 / FPS)].timeSec, 41 / FPS);
  assert.equal(samples[findSyncSampleIndex(samples, 45)].timeSec, 1);

  // Frame 29 is stored after keyframe 30 but depends on the previous GOP
  const openGop = [0, 28, 30, 29, 31].map((frame) => ({
    timeSec: frame / FPS,
    durationSec: 1 / FPS,
    isSync: frame === 0 || frame === 30,
    data: new Uint8Array(),
  }));
  assert.equal(findSyncSampleIndex(openGop, 3), 0);
  assert.equal(findSyncSampleIndex(openGop, 4), 2);
});

test('edit list offset covers B-frame delay and leading gaps', () => {
  assert.equal(getEditListOffsetSec({}), 0);
  assert.equal(getEditListOffsetSec({ timescale: 15360, edits: [{ media_time: 1024, segment_duration: 1 }] }), 1024 / 15360);
  assert.equal(
    getEditListOffsetSec({
      timescale: 1000,
      movie_timescale: 600,
      edits: [
        { media_time: -1, segment_duration: 300 },
        { media_time: 100, segment_duration: 6000 },
      ],
    }),
    0.1 - 0.5
  );
});
