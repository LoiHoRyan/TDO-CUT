/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/** Demuxed video sample, listed in decode (DTS) order. */
export interface VideoSample {
  /** Presentation time as a player shows it, i.e. with the edit list applied. */
  timeSec: number;
  durationSec: number;
  isSync: boolean;
  data: Uint8Array;
}

interface VideoTrackEdit {
  media_time: number;
  segment_duration: number;
}

/**
 * Seconds between a sample's raw composition time and its position in playback. Encoders that use
 * B-frames normally start at a non-zero composition time and cancel it with an edit list; ignoring
 * the list shows every frame a little late compared with `<video>` and the audio track.
 */
export function getEditListOffsetSec(track: {
  edits?: VideoTrackEdit[];
  timescale?: number;
  movie_timescale?: number;
}): number {
  let leadingGapSec = 0;
  for (const edit of track.edits || []) {
    if (edit.media_time >= 0) {
      return edit.media_time / (track.timescale || 1000) - leadingGapSec;
    }
    leadingGapSec += edit.segment_duration / (track.movie_timescale || 1000);
  }
  return 0;
}

export function findNearestSampleIndex(samples: readonly VideoSample[], targetSec: number): number {
  let nearest = 0;
  let minDiff = Infinity;
  for (let i = 0; i < samples.length; i++) {
    const diff = Math.abs(samples[i].timeSec - targetSec);
    if (diff < minDiff) {
      minDiff = diff;
      nearest = i;
    }
    // Decode order is only locally shuffled, so nothing closer follows this far past the target
    if (samples[i].timeSec > targetSec + 1 && i > nearest + 12) break;
  }
  return nearest;
}

/** Last keyframe from which the sample at `index` can be decoded. */
export function findSyncSampleIndex(samples: readonly VideoSample[], index: number): number {
  for (let i = index; i > 0; i--) {
    // Leading frames of an open GOP are stored after its keyframe but need the previous GOP
    if (samples[i].isSync && samples[i].timeSec <= samples[index].timeSec) return i;
  }
  return 0;
}

const toUs = (sec: number) => Math.round(sec * 1_000_000);

/** Samples fed past the target up front, so that the decoder can emit reordered frames. Grows if it needs more. */
const FEED_AHEAD_SAMPLES = 8;
const FEED_AHEAD_STEP = 4;
const MAX_DECODE_QUEUE = 8;
/** Frames kept behind the target during reverse playback. Holding many more can stall hardware decoders. */
const REVERSE_CACHE_FRAMES = 8;
const STALL_TIMEOUT_MS = 1500;

export interface VideoFrameReaderDeps {
  createDecoder: (init: VideoDecoderInit) => VideoDecoder;
  createChunk: (init: EncodedVideoChunkInit) => EncodedVideoChunk;
}

const browserDeps: VideoFrameReaderDeps = {
  createDecoder: (init) => new VideoDecoder(init),
  createChunk: (init) => new EncodedVideoChunk(init),
};

/**
 * Returns the exact frame shown at a given time from demuxed samples.
 *
 * Decoders emit frames asynchronously and hold some back for reordering, so an empty decode queue
 * does not mean the wanted frame is out: keep feeding, across keyframes if needed, until it is.
 */
export class VideoFrameReader {
  private decoder: VideoDecoder | null = null;
  private frames: VideoFrame[] = [];
  private nextFeedIdx = 0;
  private feedAhead = FEED_AHEAD_SAMPLES;
  private hasFlushedEnd = false;
  private lastRequestedSec = -1;
  private lastOutputUs = -Infinity;
  private keepFromUs = -Infinity;
  private keepToUs = Infinity;
  private wake: (() => void) | null = null;
  private requestQueue: Promise<unknown> = Promise.resolve();

  constructor(
    private samples: readonly VideoSample[],
    private readonly config: VideoDecoderConfig,
    private readonly deps: VideoFrameReaderDeps = browserDeps
  ) {
    const decoder = deps.createDecoder({
      output: (frame) => {
        this.lastOutputUs = Math.max(this.lastOutputUs, frame.timestamp);
        if (frame.timestamp < this.keepFromUs || frame.timestamp > this.keepToUs) {
          frame.close();
        } else {
          this.frames.push(frame);
        }
        this.wake?.();
      },
      error: (e) => {
        console.warn('VideoDecoder runtime error:', e);
        this.close();
      },
    });
    decoder.ondequeue = () => this.wake?.();
    try {
      decoder.configure(config);
    } catch (err) {
      if (decoder.state !== 'closed') decoder.close();
      throw err;
    }
    this.decoder = decoder;
  }

  /** The caller owns the returned frame and must close it. Null means the frame could not be decoded. */
  getFrameAtTime(targetSec: number): Promise<VideoFrame | null> {
    const run = () => this.getFrameAtTimeSerial(targetSec);
    const next = this.requestQueue.then(run, run);
    this.requestQueue = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  private async getFrameAtTimeSerial(targetSec: number): Promise<VideoFrame | null> {
    if (!this.decoder || this.samples.length === 0) return null;

    const isReverse = this.lastRequestedSec >= 0 && targetSec < this.lastRequestedSec - 0.015;
    this.lastRequestedSec = targetSec;

    const targetIdx = findNearestSampleIndex(this.samples, targetSec);
    const target = this.samples[targetIdx];
    const targetUs = toUs(target.timeSec);
    const frameUs = Math.max(1, toUs(target.durationSec));
    this.keepFromUs = targetUs - frameUs * (isReverse ? REVERSE_CACHE_FRAMES + 0.5 : 1.5);
    this.keepToUs = isReverse ? targetUs + 1 : Infinity;
    this.dropFramesOutsideWindow();

    const findTarget = () => this.frames.find((f) => Math.abs(f.timestamp - targetUs) <= 1);

    try {
      if (!findTarget()) {
        const syncIdx = findSyncSampleIndex(this.samples, targetIdx);
        const alreadyPassed = this.nextFeedIdx > targetIdx && this.lastOutputUs >= targetUs;
        const canSkipAhead = targetIdx > this.nextFeedIdx + FEED_AHEAD_SAMPLES && syncIdx > this.nextFeedIdx;
        if (alreadyPassed || canSkipAhead) this.restartAt(syncIdx);
      }

      let lastProgressAt = Date.now();
      // A later frame coming out first means the target itself is undecodable
      while (!findTarget() && this.lastOutputUs < targetUs) {
        if (!this.decoder) return null;
        const allFed = this.nextFeedIdx >= this.samples.length;
        if (!allFed && this.nextFeedIdx <= targetIdx + this.feedAhead && this.decoder.decodeQueueSize < MAX_DECODE_QUEUE) {
          this.feedNextSample();
          continue;
        }
        if (allFed) {
          if (this.hasFlushedEnd) break;
          this.hasFlushedEnd = true;
          let flushTimer: ReturnType<typeof setTimeout> | undefined;
          await Promise.race([
            this.decoder.flush().catch(() => {}),
            new Promise<void>((resolve) => {
              flushTimer = setTimeout(resolve, STALL_TIMEOUT_MS);
            }),
          ]).finally(() => {
            if (flushTimer !== undefined) clearTimeout(flushTimer);
          });
          continue;
        }
        if (await this.waitForDecoder(this.decoder.decodeQueueSize > 0 ? 50 : 12)) {
          lastProgressAt = Date.now();
        } else if (this.decoder?.decodeQueueSize === 0) {
          this.feedAhead += FEED_AHEAD_STEP;
        } else if (Date.now() - lastProgressAt > STALL_TIMEOUT_MS) {
          break;
        }
      }

      const exact = findTarget();
      if (exact) return exact.clone();
      // Tolerate a neighbouring frame when the exact one is damaged, but never show a distant one
      const distance = (f: VideoFrame) => Math.abs(f.timestamp - targetUs);
      const nearest = this.frames.reduce<VideoFrame | null>(
        (best, f) => (!best || distance(f) < distance(best) ? f : best),
        null
      );
      return nearest && distance(nearest) <= frameUs * 2.5 ? nearest.clone() : null;
    } catch {
      return null;
    }
  }

  /** Prepares for reading from the start again. */
  reset() {
    this.lastRequestedSec = -1;
    if (!this.decoder) return;
    try {
      this.restartAt(0);
    } catch {
      this.close();
    }
  }

  close() {
    this.releaseFrames();
    const decoder = this.decoder;
    this.decoder = null;
    this.samples = []; // Release samples to free mobile RAM
    if (decoder && decoder.state !== 'closed') decoder.close();
    this.wake?.();
  }

  private feedNextSample() {
    const sample = this.samples[this.nextFeedIdx++];
    this.decoder!.decode(
      this.deps.createChunk({
        type: sample.isSync ? 'key' : 'delta',
        timestamp: toUs(sample.timeSec),
        duration: toUs(sample.durationSec),
        data: sample.data,
      })
    );
  }

  private restartAt(syncIdx: number) {
    this.releaseFrames();
    this.decoder!.reset();
    this.decoder!.configure(this.config);
    this.nextFeedIdx = syncIdx;
    this.feedAhead = FEED_AHEAD_SAMPLES;
    this.hasFlushedEnd = false;
    this.lastOutputUs = -Infinity;
  }

  /** Resolves to true when the decoder made progress, or to false after `timeoutMs`. */
  private waitForDecoder(timeoutMs: number): Promise<boolean> {
    return new Promise((resolve) => {
      const finish = (progressed: boolean) => {
        clearTimeout(timer);
        this.wake = null;
        resolve(progressed);
      };
      const timer = setTimeout(() => finish(false), timeoutMs);
      this.wake = () => finish(true);
    });
  }

  private dropFramesOutsideWindow() {
    this.frames = this.frames.filter((f) => {
      if (f.timestamp >= this.keepFromUs && f.timestamp <= this.keepToUs) return true;
      f.close();
      return false;
    });
  }

  private releaseFrames() {
    for (const f of this.frames) f.close();
    this.frames = [];
  }
}
