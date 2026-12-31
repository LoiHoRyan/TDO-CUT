import React, { useEffect, useMemo, useRef, useState } from 'react';
import { getCutoutFrameAsync } from '../utils/backgroundCutout';
import { timeStretchChannelKeepPitch } from '../utils/audioMastering';
import { toSafePlaybackUrl } from '../utils/videoCompat';
import { createSecureClientRandomToken } from '../utils/storageSafety';
import { renderMotifToCanvas2D } from '../utils/motifRenderer';
import {
  disposeVfx3dInstancesForSurface,
  preloadVfx3dClips,
  renderVfx3dClipToCanvas2D,
} from '../utils/vfx3dEngine';
import {
  ensureStudioFontsLoaded,
  formatCanvasFontDeclaration,
  needsCanvasFauxItalic,
  resolveColorWithAlpha,
} from '../utils/textStylePresets';
import { isStaticBrowserDeployment } from '../utils/projectDatabase';
import { checkServerExportEligibility } from '../utils/serverExportEligibility';
import { getEditListOffsetSec, VideoFrameReader } from '../utils/videoFrameReader';
import {
  buildFrameEncodeTiming,
  computeClipAudioFadeAndCrossfadeGain,
  computeMotionTrackingOverlayOffset,
  computeMotionTrackingTargetLayout,
  probeAudioOnlyCapabilities,
  resolveAudioOnlyExportSpec,
  resolveColorSpaceExportMetadata,
  syncMatrixEndOrder,
  type AudioExportCapabilities,
  type AudioOnlyExportSpec,
  type AudioOnlyFormatOption,
  type ColorSpaceExportMetadata,
} from '../utils/exportDiagnostics';
import {
  X,
  Download,
  Film,
  CheckCircle2,
  Loader2,
  Sparkles,
  Scissors,
  Layers,
  Image as ImageIcon,
  FileText,
  Music,
  Ban,
  AlertTriangle,
  FolderOpen,
  ExternalLink,
} from 'lucide-react';
import {
  isDesktopAppShell,
  isDesktopNativeHost,
  isLocalDesktopServerOrigin,
  sendDesktopHostCommand,
} from '../lib/apiBase';
import {
  AntiDetectConfig,
  GpuEncoderOption,
  TimelineClip,
  TimelineMarker,
  GlobalAdjustmentLayer,
  buildFfmpegMatrixCommand,
  exportSubtitlesToSrt,
  exportSubtitlesToVtt,
  exportTimelineToXml,
  exportTimelineToEdl,
  exportMarkersToYouTubeChapters,
  computeHighQualityExportSpec,
  computeRealisticExportEstimate,
  resolveDefaultProjectTitle,
  patchMediaRecorderBlobDuration,
  canUseDirectStreamCopyForExport,
  extractFlagIsoCode,
  getFlagGraphicDataUrl,
  getFlagAssetUrl,
  getEmojiAssetUrl,
  findGraphicBadgeByIconOrText,
  resolveEffectiveClipAspectRatio,
  collectSequentialExportVideoClips,
  interpolateClipAtPlayhead,
  computeObjectFitContainRect,
  sampleSourceTimeWithSpeedCurve,
  computeTransitionPreRollSampleOffset,
  resolveTimelineClipsForPlayback,
  computeAutoDuckingGainAtTime,
  filterAutoDuckingGuideClips,
  computeActiveTimelineDurationSec,
  isAudioTimelineClip,
  isImageMediaClip,
  shuffleVideoClipsInRange,
  AppLanguage,
} from '../utils/timelineEngine';
import { runTimelineQualityControl } from '../utils/timelineQc';
import {
  webAudioEngine,
  connectAudioDspChain,
  encodeAudioBufferToWavBlob,
} from '../utils/webAudioSynthesizer';
import { encodeRgbaFramesToGifBlob, GifFrameInput } from '../utils/gifEncoder';
import {
  drawAnimatedText,
  layoutTextBlock,
  needsLetterRendering,
  resolveTextAnchorY,
  resolveTextScale,
} from '../utils/textAnimations';
import {
  findActiveAdjustmentLayerClip,
  buildClipCanvasFilterString,
  applyMaskClipToContext,
  applyFeatheredMaskToOffscreenCanvas,
  renderColorAndVignetteOverlays,
  computeAnimationTransform,
  computeVisualEffectCameraTransform,
  computeTransitionFrameState,
  applyTransitionClipPath,
  renderTransitionOverlayAccent,
  renderVisualEffectOverlay,
  applyChromaKeyToOffscreenCanvas,
  applySelectiveColorGradingToOffscreenCanvas,
  applyBeautyRetouchToOffscreenCanvas,
  drawFilmGrainOverlay,
  computeStabilizeCropScale,
  applyPipRoundedCornerClip,
  drawPipBorderOutline,
  resolveVerticalSubtitleLanes,
} from '../utils/canvasEffects';
import {
  ensureGlTransitionsLoaded,
  renderGlTransitionTo2dCanvas,
  resolveGlTransitionShaderName,
} from '../utils/glTransitionRenderer';
import { AspectRatioOption } from './VideoPreviewCanvas';
import {
  Muxer,
  ArrayBufferTarget,
  FileSystemWritableFileStreamTarget,
  StreamTarget,
} from 'mp4-muxer';
import { createFile, DataStream } from 'mp4box';

/**
 * Helper to extract pixel dimensions from any CanvasImageSource
 * (HTMLVideoElement, VideoFrame, ImageBitmap, HTMLImageElement).
 * Checks naturalWidth and videoWidth before width to avoid reading 1px/2px DOM container sizes.
 */
function getDrawableDimensions(
  drawable: CanvasImageSource,
  extraRotation: number = 0
): { w: number; h: number } {
  let rawW = 1920;
  let rawH = 1080;
  if (
    'naturalWidth' in drawable &&
    typeof (drawable as HTMLImageElement).naturalWidth === 'number' &&
    (drawable as HTMLImageElement).naturalWidth > 0 &&
    (drawable as HTMLImageElement).naturalHeight > 0
  ) {
    rawW = (drawable as HTMLImageElement).naturalWidth;
    rawH = (drawable as HTMLImageElement).naturalHeight;
  } else if (
    'videoWidth' in drawable &&
    typeof (drawable as HTMLVideoElement).videoWidth === 'number' &&
    (drawable as HTMLVideoElement).videoWidth > 0 &&
    (drawable as HTMLVideoElement).videoHeight > 0
  ) {
    rawW = (drawable as HTMLVideoElement).videoWidth;
    rawH = (drawable as HTMLVideoElement).videoHeight;
  } else if (
    'displayWidth' in drawable &&
    typeof (drawable as VideoFrame).displayWidth === 'number' &&
    (drawable as VideoFrame).displayWidth > 0 &&
    (drawable as VideoFrame).displayHeight > 0
  ) {
    rawW = (drawable as VideoFrame).displayWidth;
    rawH = (drawable as VideoFrame).displayHeight;
  } else if (
    'width' in drawable &&
    typeof (drawable as ImageBitmap).width === 'number' &&
    (drawable as ImageBitmap).width > 0 &&
    (drawable as ImageBitmap).height > 0
  ) {
    rawW = (drawable as ImageBitmap).width;
    rawH = (drawable as ImageBitmap).height;
  }

  if (extraRotation === 90 || extraRotation === 270) {
    return { w: rawH, h: rawW };
  }
  return { w: rawW, h: rawH };
}

/**
 * Seeks <video> element to targetTime and extracts a fresh decoded ImageBitmap.
 * Avoids requestVideoFrameCallback which stalls on paused mobile videos.
 * Awaits 'seeked' event with a 600ms safety timeout (cleared on early seeked),
 * then calls createImageBitmap(vid) to force the mobile GPU compositor to decode
 * and commit the newly-seeked frame.
 */
async function seekVideoToTime(
  vid: HTMLVideoElement,
  targetTime: number
): Promise<ImageBitmap | null> {
  if (vid.readyState < 2) {
    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        vid.removeEventListener('loadeddata', done);
        vid.removeEventListener('canplay', done);
        vid.removeEventListener('error', done);
        resolve();
      };
      vid.addEventListener('loadeddata', done, { once: true });
      vid.addEventListener('canplay', done, { once: true });
      vid.addEventListener('error', done, { once: true });
      setTimeout(done, 1200);
    });
  }

  const safeTarget =
    vid.duration && !isNaN(vid.duration) && vid.duration > 0.02
      ? Math.max(0, Math.min(vid.duration - 0.005, targetTime))
      : Math.max(0, targetTime);

  const needsSeek = vid.seeking || Math.abs(vid.currentTime - safeTarget) > 0.001;

  if (needsSeek) {
    await new Promise<void>((resolve) => {
      let finished = false;
      let timer: any = null;
      const finish = () => {
        if (finished) return;
        finished = true;
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
        vid.removeEventListener('seeked', finish);
        vid.removeEventListener('error', finish);
        resolve();
      };

      vid.addEventListener('seeked', finish, { once: true });
      vid.addEventListener('error', finish, { once: true });
      // Safety guard: max 600ms in case seek stalls or browser drops the event
      timer = setTimeout(finish, 600);

      try {
        vid.currentTime = safeTarget;
      } catch {
        finish();
      }
    });
  }

  // Force GPU pipeline to decode and produce the newly seeked frame
  try {
    if (typeof createImageBitmap === 'function' && vid.readyState >= 2 && vid.videoWidth > 0) {
      return await createImageBitmap(vid);
    }
  } catch {
    // Return null to allow fallback to vid directly
  }
  return null;
}

/**
 * Parses rotation angle (0, 90, 180, 270) from ISOBMFF tkhd transformation matrix.
 */
function parseTrackRotation(matrix?: unknown): number {
  const isSeq =
    Boolean(matrix) &&
    (Array.isArray(matrix) || (ArrayBuffer.isView(matrix) && !(matrix instanceof DataView)));
  if (!isSeq) return 0;
  const mat = matrix as ArrayLike<number>;
  if (mat.length < 5) return 0;
  const a = mat[0];
  const b = mat[1];
  const c = mat[3];
  const d = mat[4];

  if (a === 0 && b > 0 && c < 0 && d === 0) return 90;
  if (a < 0 && d < 0) return 180;
  if (a === 0 && b < 0 && c > 0 && d === 0) return 270;

  if (b !== 0 || a !== 0) {
    const angleRad = Math.atan2(b, a);
    let deg = Math.round((angleRad * 180) / Math.PI);
    if (deg < 0) deg += 360;
    if (deg >= 45 && deg < 135) return 90;
    if (deg >= 135 && deg < 225) return 180;
    if (deg >= 225 && deg < 315) return 270;
  }
  return 0;
}

/**
 * High-performance WebCodecs VideoDecoder wrapper backed by mp4box demuxer.
 * Decodes frames directly on GPU without depending on DOM <video> element on mobile.
 */
class Mp4DemuxVideoDecoder {
  public readonly width: number;
  public readonly height: number;
  public readonly durationSec: number;
  public readonly rotationDeg: number;

  private constructor(
    private readonly reader: VideoFrameReader,
    width: number,
    height: number,
    durationSec: number,
    rotationDeg: number
  ) {
    this.width = width;
    this.height = height;
    this.durationSec = durationSec;
    this.rotationDeg = rotationDeg;
  }

  static async create(mediaUrl: string): Promise<Mp4DemuxVideoDecoder | null> {
    if (typeof VideoDecoder === 'undefined' || typeof VideoFrame === 'undefined') {
      return null;
    }
    if (mediaUrl.startsWith('data:image') || mediaUrl.endsWith('.webm')) {
      return null;
    }

    try {
      const response = await fetch(mediaUrl);
      if (!response.ok) return null;
      const arrayBuffer = await response.arrayBuffer();
      // Guard against huge files on mobile RAM (> 150MB)
      if (arrayBuffer.byteLength > 150 * 1024 * 1024) {
        return null;
      }

      const mp4boxfile = createFile();

      const demuxPromise = new Promise<{
        videoTrack: any;
        samples: any[];
        description?: ArrayBuffer;
        rotationDeg: number;
      } | null>((resolve) => {
        let resolved = false;
        let timeoutId: any = null;
        const done = (val: any) => {
          if (resolved) return;
          resolved = true;
          if (timeoutId) {
            clearTimeout(timeoutId);
            timeoutId = null;
          }
          resolve(val);
        };
        timeoutId = setTimeout(() => done(null), 4000);

        mp4boxfile.onError = () => done(null);
        mp4boxfile.onReady = (info: any) => {
          const videoTrack = info.videoTracks && info.videoTracks[0];
          if (!videoTrack) {
            done(null);
            return;
          }

          let description: ArrayBuffer | undefined;
          try {
            const trak = mp4boxfile.getTrackById(videoTrack.id);
            if (trak?.mdia?.minf?.stbl?.stsd?.entries) {
              for (const rawEntry of trak.mdia.minf.stbl.stsd.entries) {
                const entry = rawEntry as any;
                const box = entry.avcC || entry.hvcC || entry.vpcC || entry.av1C;
                if (box) {
                  const stream = new DataStream(undefined, 0, (DataStream as any).BIG_ENDIAN ?? 1);
                  box.write(stream);
                  // FullBox (e.g. vpcC, av1C, or flags defined) has 12-byte header; standard Box (avcC, hvcC) has 8-byte header
                  const offset =
                    box.flags !== undefined || box.type === 'vpcC' || (box as any).hdr_size === 12
                      ? 12
                      : 8;
                  description = stream.buffer.slice(offset);
                  break;
                }
              }
            }
          } catch {
            // Ignore description error
          }

          const rotationDeg = parseTrackRotation(videoTrack.matrix);
          const totalExpectedSamples = videoTrack.nb_samples || 0;
          const extractedSamples: any[] = [];

          mp4boxfile.onSamples = (_id: number, _user: any, samples: any[]) => {
            extractedSamples.push(...samples);
            if (totalExpectedSamples > 0 && extractedSamples.length >= totalExpectedSamples) {
              done({ videoTrack, samples: extractedSamples, description, rotationDeg });
            }
          };

          mp4boxfile.setExtractionOptions(videoTrack.id, null, { nbSamples: 450000 });
          mp4boxfile.start();
          return { videoTrack, extractedSamples, description, rotationDeg };
        };

        let onReadyState: {
          videoTrack: any;
          extractedSamples: any[];
          description: ArrayBuffer | undefined;
          rotationDeg: number;
        } | null = null;

        const prevOnReady = mp4boxfile.onReady;
        mp4boxfile.onReady = (info: any) => {
          onReadyState = (prevOnReady as any)(info) || null;
        };

        const buf = arrayBuffer as any;
        buf.fileStart = 0;
        try {
          mp4boxfile.appendBuffer(buf);
          mp4boxfile.flush();
          // Resolve immediately after synchronous flush if all available samples arrived (e.g. fMP4 or mismatched nb_samples)
          if (onReadyState && (onReadyState as any).extractedSamples.length > 0) {
            const st = onReadyState as {
              videoTrack: any;
              extractedSamples: any[];
              description: ArrayBuffer | undefined;
              rotationDeg: number;
            };
            done({
              videoTrack: st.videoTrack,
              samples: st.extractedSamples,
              description: st.description,
              rotationDeg: st.rotationDeg,
            });
          }
        } catch {
          done(null);
        }
      });

      const demuxResult = await demuxPromise;
      if (!demuxResult || !demuxResult.videoTrack || demuxResult.samples.length === 0) {
        return null;
      }

      const { videoTrack, samples, description, rotationDeg } = demuxResult;
      const width = videoTrack.video?.width || videoTrack.track_width || 1280;
      const height = videoTrack.video?.height || videoTrack.track_height || 720;
      const timescale = videoTrack.timescale || 1000;
      const durationSec = (videoTrack.duration || 0) / timescale;

      const decoderConfig: VideoDecoderConfig = {
        codec: videoTrack.codec,
        codedWidth: width,
        codedHeight: height,
        description,
        hardwareAcceleration: 'prefer-hardware',
      };

      const support = await VideoDecoder.isConfigSupported(decoderConfig);
      if (!support || !support.supported) {
        decoderConfig.hardwareAcceleration = 'no-preference';
        const sup2 = await VideoDecoder.isConfigSupported(decoderConfig);
        if (!sup2 || !sup2.supported) {
          return null;
        }
      }

      // Samples stay strictly in DTS decode order (DO NOT SORT BY CTS)
      const editOffsetSec = getEditListOffsetSec(videoTrack);
      const reader = new VideoFrameReader(
        samples.map((s) => {
          const sampleTimescale = s.timescale || timescale;
          return {
            timeSec: s.cts / sampleTimescale - editOffsetSec,
            durationSec: s.duration / sampleTimescale,
            isSync: Boolean(s.is_sync),
            data: s.data,
          };
        }),
        decoderConfig
      );
      return new Mp4DemuxVideoDecoder(reader, width, height, durationSec, rotationDeg);
    } catch {
      return null;
    }
  }

  getFrameAtTime(targetSec: number): Promise<VideoFrame | null> {
    return this.reader.getFrameAtTime(targetSec);
  }

  reset() {
    this.reader.reset();
  }

  close() {
    this.reader.close();
  }
}

/**
 * Select the best supported VideoEncoder configuration from standard H.264 profiles.
 * Validates bitrate > 0, tests bitrateMode: 'constant' with fallback 'variable',
 * and prioritizes H.264 level based on target resolution and FPS.
 */
type VideoEncoderConfigWithColorSpace = VideoEncoderConfig & {
  colorSpace?: ColorSpaceExportMetadata['webCodecs'];
};

async function selectSupportedVideoEncoderConfig(
  width: number,
  height: number,
  fps: number,
  bitrate: number,
  preferSoftware: boolean = false,
  preferredCodec: 'h264' | 'hevc' | 'av1' | 'prores4444' = 'h264',
  colorSpaceMeta?: ColorSpaceExportMetadata
): Promise<VideoEncoderConfigWithColorSpace | null> {
  if (typeof VideoEncoder === 'undefined') return null;

  // Video encoders strictly require even dimensions (multiples of 2)
  const safeW = Math.max(2, Math.round(width / 2) * 2);
  const safeH = Math.max(2, Math.round(height / 2) * 2);
  const safeBitrate = Math.max(1_000_000, bitrate > 0 ? bitrate : 12_000_000);

  const maxDim = Math.max(safeW, safeH);
  const pixelCount = safeW * safeH;

  // Select candidate H.264 codecs tailored to resolution and FPS (High -> Main -> Baseline)
  let candidateCodecs: string[];
  if (maxDim >= 3840 || pixelCount >= 3840 * 2160 * 0.85) {
    // 4K
    candidateCodecs =
      fps > 30
        ? ['avc1.640034', 'avc1.640033', 'avc1.4d4033', 'avc1.64002a', 'avc1.4d402a']
        : ['avc1.640033', 'avc1.640032', 'avc1.4d4033', 'avc1.64002a', 'avc1.4d402a'];
  } else if (maxDim >= 2560 || pixelCount >= 2560 * 1440 * 0.85) {
    // 2K / 1440p
    candidateCodecs = ['avc1.640032', 'avc1.4d4032', 'avc1.64002a', 'avc1.4d402a', 'avc1.640029'];
  } else if (maxDim >= 1920 || pixelCount >= 1920 * 1080 * 0.85) {
    // 1080p
    candidateCodecs =
      fps > 30
        ? ['avc1.64002a', 'avc1.4d402a', 'avc1.640029', 'avc1.4d4029', 'avc1.42e02a']
        : ['avc1.640029', 'avc1.4d4029', 'avc1.640028', 'avc1.4d4028', 'avc1.42e01f'];
  } else {
    // 720p / 480p
    candidateCodecs = [
      'avc1.4d401f',
      'avc1.64001f',
      'avc1.42e01f',
      'avc1.640020',
      'avc1.640028',
    ];
  }

  const extraCodecPrefixes: string[] =
    preferredCodec === 'hevc'
      ? [
          ...(maxDim >= 3840 || fps > 30
            ? ['hvc1.1.6.L153.90', 'hvc1.1.6.L150.90', 'hev1.1.6.L150.90']
            : []),
          'hvc1.1.6.L120.90',
          'hev1.1.6.L120.90',
          'hvc1.1.6.L93.90',
        ]
      : preferredCodec === 'av1'
      ? [
          ...(maxDim >= 3840 || fps > 30 ? ['av01.0.12M.08', 'av01.0.09M.08'] : []),
          'av01.0.08M.08',
          'av01.0.04M.08',
        ]
      : [];
  const fullCodecCandidates = [...extraCodecPrefixes, ...candidateCodecs];

  // Variable bitrate is far more reliable than constant across Android/iOS hardware encoders
  const bitrateModes: VideoEncoderBitrateMode[] = ['variable', 'constant'];
  const hwOrder: Array<HardwareAcceleration | undefined> = preferSoftware
    ? ['prefer-software', undefined]
    : ['prefer-hardware', undefined, 'prefer-software'];

  const colorSpaceCandidates: Array<ColorSpaceExportMetadata['webCodecs'] | undefined> =
    colorSpaceMeta ? [colorSpaceMeta.webCodecs, undefined] : [undefined];

  for (const csConfig of colorSpaceCandidates) {
    for (const hw of hwOrder) {
      for (const bMode of bitrateModes) {
        for (const codec of fullCodecCandidates) {
          const isAvc = codec.startsWith('avc1');
          const config: VideoEncoderConfigWithColorSpace = {
            codec,
            width: safeW,
            height: safeH,
            bitrate: safeBitrate,
            framerate: fps,
            bitrateMode: bMode,
            ...(hw ? { hardwareAcceleration: hw } : {}),
            ...(isAvc ? { avc: { format: 'avc' } } : {}),
            ...(csConfig ? { colorSpace: csConfig } : {}),
          };
          try {
            const res = await VideoEncoder.isConfigSupported(config);
            if (res && res.supported && res.config) {
              return res.config as VideoEncoderConfigWithColorSpace;
            }
          } catch {
            // continue
          }
        }
      }
    }
  }

  return null;
}

/**
 * Mix all active video audio and external audio tracks into a single stereo AudioBuffer
 * using an OfflineAudioContext.
 */
async function mixProjectAudioOffline(
  audioClips: TimelineClip[],
  totalDurationSec: number,
  abortSignal: React.MutableRefObject<boolean>,
  sampleRate: number = 48000,
  speechActiveClips: TimelineClip[] = []
): Promise<AudioBuffer | null> {
  const AudioCtxClass =
    typeof window !== 'undefined'
      ? window.OfflineAudioContext ||
        (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
          .webkitOfflineAudioContext
      : null;
  if (!AudioCtxClass) return null;

  const numChannels = 2;
  const totalFrames = Math.max(1, Math.ceil(totalDurationSec * sampleRate));

  let offlineCtx: OfflineAudioContext;
  try {
    offlineCtx = new AudioCtxClass(numChannels, totalFrames, sampleRate);
  } catch {
    return null;
  }

  const audioBufferCache = new Map<string, AudioBuffer | null>();

  // Group clips by trackIndex sorted by startTime so adjacent equalPowerCrossfade seams match preview parity
  const nextSameTrackClipMap = new Map<string, TimelineClip>();
  const clipsByTrack = new Map<number, TimelineClip[]>();
  for (const c of audioClips) {
    const list = clipsByTrack.get(c.trackIndex) || [];
    list.push(c);
    clipsByTrack.set(c.trackIndex, list);
  }
  for (const trackList of clipsByTrack.values()) {
    trackList.sort((a, b) => a.startTime - b.startTime);
    for (let i = 0; i < trackList.length - 1; i++) {
      const cur = trackList[i];
      const nxt = trackList[i + 1];
      if (nxt.startTime <= cur.startTime + cur.duration + 0.15) {
        nextSameTrackClipMap.set(cur.id, nxt);
      }
    }
  }

  for (const clip of audioClips) {
    if (abortSignal.current) return null;
    if (clip.muted || clip.isFrozenFrame || (clip.volume ?? 100) <= 0 || !clip.mediaUrl) continue;

    let buf: AudioBuffer | null = null;
    if (audioBufferCache.has(clip.mediaUrl)) {
      buf = audioBufferCache.get(clip.mediaUrl) || null;
    } else {
      try {
          const res = await fetch(clip.mediaUrl);
          if (res.ok) {
            const arrayBuffer = await res.arrayBuffer();
            try {
              const decoded = await offlineCtx.decodeAudioData(arrayBuffer);
              buf = decoded || null;
            } catch {
              buf = null;
            }
          }
      } catch {
        buf = null;
      }
      audioBufferCache.set(clip.mediaUrl, buf);
    }

    if (!buf || buf.duration <= 0) continue;

    try {
      const spd = Math.max(0.25, Math.min(4.0, clip.speed || 1.0));
      const hasSpeedRamp = Boolean(
        (clip.speedCurve && clip.speedCurve !== 'none') ||
          (clip.speedCurvePreset && clip.speedCurvePreset !== 'none') ||
          (clip.speedRampPoints && clip.speedRampPoints.length >= 2)
      );
      const hasVolumeKeyframes = Boolean(
        clip.keyframes &&
          clip.keyframes.some(
            (kf) =>
              typeof kf.volume === 'number' &&
              Math.abs(kf.volume - (clip.volume ?? 100)) > 0.01
          )
      );
      let vol = Math.max(0, Math.min(2, (clip.volume ?? 100) / 100));
      if (clip.vocalIsolation === 'remove_vocal') {
        vol *= 0.45;
      }
      const sourceIn = Math.max(0, clip.sourceIn || 0);
      const clipStart = Math.max(0, clip.startTime);
      const speedCurveSpan = hasSpeedRamp
        ? Math.max(
            0.02,
            Math.abs(sampleSourceTimeWithSpeedCurve(clip, clip.duration).targetMediaTime - sourceIn)
          )
        : clip.duration * spd;
      const sourcePlayDur = Math.min(
        Math.max(0, buf.duration - sourceIn),
        speedCurveSpan
      );

      if (sourcePlayDur <= 0 || clipStart >= totalDurationSec) continue;

      const sourceNode = offlineCtx.createBufferSource();
      const useKeepPitchStretch =
        !hasSpeedRamp &&
        Math.abs(spd - 1.0) > 0.03 &&
        clip.keepPitch !== false &&
        (clip.voiceEffect || clip.voiceChanger || 'none') === 'none';

      let usedPreStretchedBuffer = false;
      const actualPlayDur = hasSpeedRamp
        ? Math.max(0.02, clip.duration * (sourcePlayDur / Math.max(0.02, speedCurveSpan)))
        : Math.min(clip.duration, sourcePlayDur / spd);

      if (useKeepPitchStretch) {
        const startFrame = Math.max(0, Math.floor(sourceIn * buf.sampleRate));
        const sliceFrames = Math.max(
          1,
          Math.min(buf.length - startFrame, Math.floor(sourcePlayDur * buf.sampleRate))
        );
        const stretchedChannels: Float32Array[] = [];
        let maxLen = 1;
        for (let ch = 0; ch < buf.numberOfChannels; ch++) {
          const srcCh = buf.getChannelData(ch);
          const slice = new Float32Array(sliceFrames);
          if (clip.reversed) {
            for (let i = 0; i < sliceFrames; i++) {
              slice[i] = srcCh[startFrame + sliceFrames - 1 - i] ?? 0;
            }
          } else {
            slice.set(srcCh.subarray(startFrame, startFrame + sliceFrames));
          }
          const stretched = timeStretchChannelKeepPitch(slice, buf.sampleRate, spd);
          stretchedChannels.push(stretched);
          if (stretched.length > maxLen) maxLen = stretched.length;
        }
        const stretchedBuf = offlineCtx.createBuffer(buf.numberOfChannels, maxLen, buf.sampleRate);
        for (let ch = 0; ch < buf.numberOfChannels; ch++) {
          stretchedBuf.getChannelData(ch).set(stretchedChannels[ch]);
        }
        sourceNode.buffer = stretchedBuf;
        sourceNode.playbackRate.value = 1.0;
        usedPreStretchedBuffer = true;
      } else if (clip.reversed) {
        const startFrame = Math.max(0, Math.floor(sourceIn * buf.sampleRate));
        const sliceFrames = Math.max(1, Math.min(buf.length - startFrame, Math.floor(sourcePlayDur * buf.sampleRate)));
        const revBuf = offlineCtx.createBuffer(buf.numberOfChannels, sliceFrames, buf.sampleRate);
        for (let ch = 0; ch < buf.numberOfChannels; ch++) {
          const srcCh = buf.getChannelData(ch);
          const dstCh = revBuf.getChannelData(ch);
          for (let i = 0; i < sliceFrames; i++) {
            dstCh[i] = srcCh[startFrame + sliceFrames - 1 - i];
          }
        }
        sourceNode.buffer = revBuf;
        sourceNode.playbackRate.value = spd;
      } else {
        sourceNode.buffer = buf;
        if (hasSpeedRamp) {
          const rampSteps = Math.max(2, Math.min(200, Math.ceil(actualPlayDur / 0.05)));
          for (let rIdx = 0; rIdx <= rampSteps; rIdx++) {
            const relT = (rIdx / rampSteps) * actualPlayDur;
            const instRate = Math.max(
              0.25,
              Math.min(4.0, sampleSourceTimeWithSpeedCurve(clip, relT).instantaneousRate || spd)
            );
            const atTime = clipStart + relT;
            if (rIdx === 0) {
              sourceNode.playbackRate.setValueAtTime(instRate, atTime);
            } else {
              sourceNode.playbackRate.linearRampToValueAtTime(instRate, atTime);
            }
          }
        } else {
          sourceNode.playbackRate.value = spd;
        }
      }

      const gainNode = offlineCtx.createGain();

      // Proportional fade in / fade out + equalPowerCrossfade seam curve + audio ducking automation
      const nextSameTrackClip = nextSameTrackClipMap.get(clip.id);
      const hasInCrossfade = Boolean(
        clip.transitionType && clip.transitionType !== 'none' && clip.equalPowerCrossfade !== false
      );
      const hasOutCrossfade = Boolean(
        nextSameTrackClip?.transitionType &&
          nextSameTrackClip.transitionType !== 'none' &&
          nextSameTrackClip.equalPowerCrossfade !== false
      );
      const needsEnvelopeSampling =
        actualPlayDur > 0 &&
        (hasVolumeKeyframes ||
          (clip.audioDucking && speechActiveClips.length > 0) ||
          hasInCrossfade ||
          hasOutCrossfade);

      if (needsEnvelopeSampling) {
        const stepSec = hasInCrossfade || hasOutCrossfade || hasVolumeKeyframes ? 0.04 : 0.1;
        const sampleCount = Math.max(2, Math.ceil(actualPlayDur / stepSec));
        for (let sIdx = 0; sIdx <= sampleCount; sIdx++) {
          const relT = Math.min(actualPlayDur, sIdx * stepSec);
          const absT = clipStart + relT;
          const interpVolRatio = hasVolumeKeyframes
            ? Math.max(0, Math.min(2, (interpolateClipAtPlayhead(clip, absT).volume ?? clip.volume ?? 100) / 100)) *
              (clip.vocalIsolation === 'remove_vocal' ? 0.45 : 1)
            : vol;
          const fadeAndCrossfadeMult = computeClipAudioFadeAndCrossfadeGain(
            { ...clip, duration: actualPlayDur },
            nextSameTrackClip,
            relT
          );
          const duckGain =
            clip.audioDucking && speechActiveClips.length > 0
              ? computeAutoDuckingGainAtTime(clip, absT, speechActiveClips)
              : 1;
          const gVal = Math.max(0, interpVolRatio * fadeAndCrossfadeMult * duckGain);
          if (sIdx === 0) {
            gainNode.gain.setValueAtTime(gVal, absT);
          } else {
            gainNode.gain.linearRampToValueAtTime(gVal, absT);
          }
        }
      } else {
        let effectiveFadeIn = Math.max(0, clip.fadeIn || 0);
        let effectiveFadeOut = Math.max(0, clip.fadeOut || 0);
        if (effectiveFadeIn + effectiveFadeOut > actualPlayDur && actualPlayDur > 0) {
          const factor = actualPlayDur / (effectiveFadeIn + effectiveFadeOut);
          effectiveFadeIn *= factor;
          effectiveFadeOut *= factor;
        }
        if (effectiveFadeIn > 0) {
          gainNode.gain.setValueAtTime(0, clipStart);
          gainNode.gain.linearRampToValueAtTime(vol, clipStart + effectiveFadeIn);
        } else {
          gainNode.gain.setValueAtTime(vol, clipStart);
        }
        if (effectiveFadeOut > 0) {
          const fadeOutStart = Math.max(
            clipStart + effectiveFadeIn,
            clipStart + actualPlayDur - effectiveFadeOut
          );
          gainNode.gain.setValueAtTime(vol, fadeOutStart);
          gainNode.gain.linearRampToValueAtTime(0, clipStart + actualPlayDur);
        }
      }

      connectAudioDspChain(offlineCtx, sourceNode, gainNode, {
        noiseReduction: clip.noiseReduction,
        enhanceVoice: clip.enhanceVoice,
        loudnessNormalize: clip.loudnessNormalize || clip.normalizeLoudness,
        loudnessTargetLufs: clip.loudnessTargetLufs,
        eqLowDb: clip.eqLowDb,
        eqMidDb: clip.eqMidDb,
        eqHighDb: clip.eqHighDb,
        vocalIsolation: clip.vocalIsolation,
        voiceEffect: clip.voiceEffect,
        voiceChanger: clip.voiceChanger,
      });
      gainNode.connect(offlineCtx.destination);

      if (usedPreStretchedBuffer) {
        sourceNode.start(clipStart, 0, Math.min(actualPlayDur, (sourceNode.buffer?.duration ?? actualPlayDur)));
      } else {
        // start()'s duration counts seconds of source content, not output time, so it must not be divided by speed
        sourceNode.start(clipStart, clip.reversed ? 0 : sourceIn, sourcePlayDur);
        sourceNode.stop(clipStart + actualPlayDur);
      }
    } catch (e) {
      console.warn('[mixProjectAudioOffline] Failed to schedule clip:', clip.id, e);
    }
  }

  try {
    return await offlineCtx.startRendering();
  } catch (err) {
    console.error('[mixProjectAudioOffline] startRendering failed:', err);
    return null;
  } finally {
    audioBufferCache.clear();
  }
}

interface SupportedAudioEncoderConfig {
  encoderCodec: string; // 'mp4a.40.2' or 'opus'
  muxerCodec: 'aac' | 'opus';
  sampleRate: number; // 48000 or 44100
  bitrate: number; // 192000
}

/**
 * Detects whether AudioEncoder is supported with AAC (mp4a.40.2) or Opus.
 * Tests mp4a.40.2 at 48000Hz, then 44100Hz (muxer codec: 'aac').
 * If neither is supported, tests opus at 48000Hz (muxer codec: 'opus')
 * to ensure 100% WebCodecs support on Android Chrome.
 */
async function detectSupportedAudioEncoderConfig(): Promise<SupportedAudioEncoderConfig | null> {
  if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') {
    return null;
  }

  // 1. Try AAC (mp4a.40.2) at 48000Hz, then 44100Hz
  for (const sRate of [48000, 44100]) {
    try {
      const res = await AudioEncoder.isConfigSupported({
        codec: 'mp4a.40.2',
        numberOfChannels: 2,
        sampleRate: sRate,
        bitrate: 192_000,
      });
      if (res && res.supported) {
        return {
          encoderCodec: 'mp4a.40.2',
          muxerCodec: 'aac',
          sampleRate: sRate,
          bitrate: 192_000,
        };
      }
    } catch {
      // Ignore
    }
  }

  // 2. Fallback to Opus (opus) at 48000Hz (Universal on Android Chrome)
  try {
    const res = await AudioEncoder.isConfigSupported({
      codec: 'opus',
      numberOfChannels: 2,
      sampleRate: 48000,
      bitrate: 192_000,
    });
    if (res && res.supported) {
      return {
        encoderCodec: 'opus',
        muxerCodec: 'opus',
        sampleRate: 48000,
        bitrate: 192_000,
      };
    }
  } catch {
    // Ignore
  }

  return null;
}

/**
 * Encode an AudioBuffer into AAC or Opus AudioData chunks and add them to mp4-muxer.
 * Guarantees audioEncoder.close() runs in try/finally to avoid orphaned encoders.
 */
async function encodeAudioBufferToMuxer(
  audioBuffer: AudioBuffer,
  muxer: Muxer<any>,
  abortSignal: React.MutableRefObject<boolean>,
  activeAudioEncoderRef?: React.MutableRefObject<AudioEncoder | null>,
  supportedConfig?: SupportedAudioEncoderConfig | null
): Promise<boolean> {
  if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') {
    return false;
  }

  const sampleRate = supportedConfig?.sampleRate ?? audioBuffer.sampleRate;
  const codec = supportedConfig?.encoderCodec ?? 'mp4a.40.2';
  const bitrate = supportedConfig?.bitrate ?? 192_000;

  const audioConfig: AudioEncoderConfig = {
    codec,
    numberOfChannels: 2,
    sampleRate,
    bitrate,
  };

  try {
    const support = await AudioEncoder.isConfigSupported(audioConfig);
    if (!support || !support.supported) {
      return false;
    }
  } catch {
    return false;
  }

  let encoderError: Error | null = null;
  const audioEncoder = new AudioEncoder({
    output: (chunk, meta) => {
      try {
        muxer.addAudioChunk(chunk, meta);
      } catch (e) {
        console.error('[AudioEncoder] muxer.addAudioChunk error:', e);
      }
    },
    error: (err) => {
      console.error('[AudioEncoder] error:', err);
      encoderError = err;
    },
  });

  if (activeAudioEncoderRef) {
    activeAudioEncoderRef.current = audioEncoder;
  }

  try {
    let encodeBuf = audioBuffer;
    if (encodeBuf.numberOfChannels === 0 || encodeBuf.length === 0) {
      return true;
    }
    if (encodeBuf.sampleRate !== sampleRate && typeof OfflineAudioContext !== 'undefined') {
      try {
        const resampleFrames = Math.max(1, Math.ceil(encodeBuf.duration * sampleRate));
        const resampleCtx = new OfflineAudioContext(2, resampleFrames, sampleRate);
        const src = resampleCtx.createBufferSource();
        src.buffer = encodeBuf;
        src.connect(resampleCtx.destination);
        src.start(0);
        encodeBuf = await resampleCtx.startRendering();
      } catch {
        // Proceed with source buffer if browser rejects secondary OfflineAudioContext
      }
    }

    audioEncoder.configure(audioConfig);

    // AAC standard packet size is 1024 frames; Opus standard 20ms packet size at 48kHz is 960 frames
    const CHUNK_SIZE = codec === 'opus' ? 960 : 1024;
    const totalSamples = encodeBuf.length;
    const left = encodeBuf.getChannelData(0);
    const right = encodeBuf.numberOfChannels > 1 ? encodeBuf.getChannelData(1) : left;

    for (let offset = 0; offset < totalSamples; offset += CHUNK_SIZE) {
      if (abortSignal.current || encoderError) break;

      const availableFrames = Math.min(CHUNK_SIZE, totalSamples - offset);
      // Pad to exact packet boundary (1024 for AAC, 960 for Opus)
      const planar = new Float32Array(CHUNK_SIZE * 2);
      planar.set(left.subarray(offset, offset + availableFrames), 0);
      planar.set(right.subarray(offset, offset + availableFrames), CHUNK_SIZE);

      const timestampUs = Math.round((offset / sampleRate) * 1_000_000);

      const audioData = new AudioData({
        format: 'f32-planar',
        numberOfChannels: 2,
        numberOfFrames: CHUNK_SIZE,
        sampleRate,
        timestamp: timestampUs,
        data: planar,
      });

      try {
        audioEncoder.encode(audioData);
      } finally {
        audioData.close();
      }

      if (audioEncoder.encodeQueueSize > 12) {
        await new Promise<void>((r) => setTimeout(r, 6));
      }
    }

    if (!abortSignal.current && !encoderError) {
      await audioEncoder.flush();
    }
    return !encoderError && !abortSignal.current;
  } catch (err) {
    console.warn('[AudioEncoder] encode failed:', err);
    return false;
  } finally {
    try {
      if (audioEncoder.state !== 'closed') {
        audioEncoder.close();
      }
    } catch {
      // Ignore
    }
    if (activeAudioEncoderRef) {
      activeAudioEncoderRef.current = null;
    }
  }
}

async function encodeAudioBufferWithMediaRecorder(
  audioBuffer: AudioBuffer,
  mimeType: string,
  abortSignal: React.MutableRefObject<boolean>
): Promise<Blob | null> {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') return null;
  const AudioCtxClass =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtxClass) return null;

  const ctx = new AudioCtxClass({ sampleRate: audioBuffer.sampleRate });
  try {
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }
    const dest = ctx.createMediaStreamDestination();
    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(dest);

    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(dest.stream, { mimeType, audioBitsPerSecond: 192_000 });
    } catch {
      recorder = new MediaRecorder(dest.stream);
    }

    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    const donePromise = new Promise<Blob | null>((resolve) => {
      let settled = false;
      const finish = (blob: Blob | null) => {
        if (settled) return;
        settled = true;
        resolve(blob);
      };
      recorder.onstop = () => {
        const outType = recorder.mimeType || mimeType || 'audio/webm';
        finish(chunks.length > 0 ? new Blob(chunks, { type: outType }) : null);
      };
      recorder.onerror = () => finish(null);
      source.onended = () => {
        if (recorder.state !== 'inactive') {
          try {
            recorder.stop();
          } catch {
            finish(null);
          }
        }
      };
      const maxWaitMs = Math.max(1500, Math.ceil((audioBuffer.duration + 1.5) * 1000));
      window.setTimeout(() => {
        if (recorder.state !== 'inactive') {
          try {
            recorder.stop();
          } catch {
            finish(null);
          }
        }
      }, maxWaitMs);
    });

    const abortInterval = window.setInterval(() => {
      if (abortSignal.current && recorder.state !== 'inactive') {
        try {
          source.stop();
        } catch {}
        try {
          recorder.stop();
        } catch {}
      }
    }, 100);

    try {
      recorder.start(250);
      source.start(0);
      const blob = await donePromise;
      return abortSignal.current ? null : blob;
    } finally {
      window.clearInterval(abortInterval);
    }
  } catch {
    return null;
  } finally {
    if (ctx.state !== 'closed') {
      await ctx.close().catch(() => {});
    }
  }
}

async function encodeStandaloneAudioBlob(
  audioBuffer: AudioBuffer,
  spec: AudioOnlyExportSpec,
  abortSignal: React.MutableRefObject<boolean>,
  activeAudioEncoderRef?: React.MutableRefObject<AudioEncoder | null>
): Promise<{
  blob: Blob;
  extension: 'wav' | 'm4a' | 'webm' | 'mp3';
  note?: string;
}> {
  if (
    (spec.strategy === 'webcodecs_m4a_aac' || spec.strategy === 'webcodecs_m4a_opus') &&
    spec.encoderCodec &&
    spec.muxerCodec &&
    typeof AudioEncoder !== 'undefined' &&
    typeof AudioData !== 'undefined'
  ) {
    const candidateRates =
      spec.encoderCodec === 'opus'
        ? [48000]
        : Array.from(new Set([audioBuffer.sampleRate, 48000, 44100]));

    for (const sampleRate of candidateRates) {
      try {
        const support = await AudioEncoder.isConfigSupported({
          codec: spec.encoderCodec,
          numberOfChannels: 2,
          sampleRate,
          bitrate: 192_000,
        });
        if (!support?.supported) continue;

        const muxerTarget = new ArrayBufferTarget();
        const audioMuxer = new Muxer({
          target: muxerTarget,
          audio: {
            codec: spec.muxerCodec,
            numberOfChannels: 2,
            sampleRate,
          },
          fastStart: 'in-memory',
          firstTimestampBehavior: 'offset',
        });

        const ok = await encodeAudioBufferToMuxer(
          audioBuffer,
          audioMuxer,
          abortSignal,
          activeAudioEncoderRef,
          {
            encoderCodec: spec.encoderCodec,
            muxerCodec: spec.muxerCodec,
            sampleRate,
            bitrate: 192_000,
          }
        );

        if (ok && !abortSignal.current) {
          audioMuxer.finalize();
          const m4aBlob = new Blob([muxerTarget.buffer], { type: spec.mimeType });
          if (m4aBlob.size > 0) {
            return {
              blob: m4aBlob,
              extension: spec.extension,
              note: spec.fallbackReason,
            };
          }
        }
      } catch {
        // Try next sample rate or fall back below
      }
    }
  }

  if (
    spec.strategy === 'mediarecorder_webm_opus' ||
    spec.strategy === 'mediarecorder_m4a' ||
    spec.strategy === 'mediarecorder_mp3'
  ) {
    const recordedBlob = await encodeAudioBufferWithMediaRecorder(
      audioBuffer,
      spec.mimeType,
      abortSignal
    );
    if (abortSignal.current) {
      throw new DOMException('Aborted', 'AbortError');
    }
    if (recordedBlob && recordedBlob.size > 0) {
      return {
        blob: recordedBlob,
        extension: spec.extension,
        note: spec.fallbackReason,
      };
    }
  }

  if (abortSignal.current) {
    throw new DOMException('Aborted', 'AbortError');
  }
  const wavBlob = encodeAudioBufferToWavBlob(audioBuffer);
  return {
    blob: wavBlob,
    extension: 'wav',
    note:
      spec.fallbackReason ||
      (spec.requestedFormat !== 'wav'
        ? `${spec.requestedFormat.toUpperCase()} encoder unavailable in browser; exported lossless WAV PCM.`
        : undefined),
  };
}

interface RenderedOverlaySprite {
  pngBase64: string;
  x: number;
  y: number;
  frameWidth: number;
  frameHeight: number;
  frameCount: number;
}

function resolveExportActiveClipAtTime(
  seqClips: TimelineClip[],
  t: number
): { activeIdx: number; activeClip: TimelineClip | null; prevClip?: TimelineClip } {
  const idx = seqClips.findIndex(
    (c) => t >= c.startTime && t < c.startTime + c.duration
  );
  const lastClip = seqClips[seqClips.length - 1];
  const activeClip =
    idx >= 0
      ? seqClips[idx]
      : lastClip && t >= lastClip.startTime && t <= lastClip.startTime + lastClip.duration + 0.05
      ? lastClip
      : null;
  const resolvedIdx = idx >= 0 ? idx : activeClip ? seqClips.length - 1 : -1;
  const prevClip = resolvedIdx > 0 ? seqClips[resolvedIdx - 1] : undefined;
  return { activeIdx: resolvedIdx, activeClip, prevClip };
}

async function renderOverlayClipToSpriteData(
  itemClip: TimelineClip,
  w: number,
  h: number,
  bakeOpacity: boolean = true,
  autoOffsetIdx: number = 0
): Promise<RenderedOverlaySprite | null> {
  if (typeof document === 'undefined') return null;

  const dpiScale = Math.max(0.5, Math.max(w, h) / 1920);
  const isStickerOnly = Boolean(itemClip.stickerEmoji && !itemClip.subtitleText);
  const itemPosX = itemClip.posX ?? 0;
  const itemPosY = itemClip.posY ?? 0;
  const autoOffsetX =
    isStickerOnly && itemPosX === 0 && itemPosY === 0 && autoOffsetIdx > 0
      ? (autoOffsetIdx % 2 === 1 ? 1 : -1) * Math.ceil(autoOffsetIdx / 2) * 95 * dpiScale
      : 0;
  const autoOffsetY =
    isStickerOnly && itemPosX === 0 && itemPosY === 0 && autoOffsetIdx > 0
      ? Math.floor(autoOffsetIdx / 3) * 75 * dpiScale
      : 0;
  const tx = w / 2 + (itemPosX / 1920) * w + autoOffsetX;
  const ty =
    (isStickerOnly ? h * 0.42 : h - Math.max(26, h * 0.1)) +
    (itemPosY / 1080) * h +
    autoOffsetY;

  const rawScalePct = itemClip.scale ?? 100;
  const scaleXFactor =
    ((itemClip.uniformScale === false ? itemClip.scaleX ?? rawScalePct : rawScalePct) / 100) *
    (itemClip.flipH ? -1 : 1);
  const scaleYFactor =
    ((itemClip.uniformScale === false ? itemClip.scaleY ?? rawScalePct : rawScalePct) / 100) *
    (itemClip.flipV ? -1 : 1);
  const absScaleX = Math.max(0.15, Math.abs(scaleXFactor));
  const absScaleY = Math.max(0.15, Math.abs(scaleYFactor));
  const rotDeg = itemClip.rotation ?? 0;
  const itemAlpha = bakeOpacity ? Math.max(0, Math.min(1, (itemClip.opacity ?? 100) / 100)) : 1;

  if (isStickerOnly && itemClip.stickerEmoji) {
    const emojiSize = Math.max(38, Math.round(((itemClip.fontSize || 64) / 450) * h));
    const flagIso =
      extractFlagIsoCode(itemClip.stickerEmoji) ||
      (itemClip.stickerType === 'world_flag' ? extractFlagIsoCode(itemClip.name) || 'VN' : null);
    const badgeDef = !flagIso
      ? findGraphicBadgeByIconOrText(itemClip.stickerEmoji) ||
        findGraphicBadgeByIconOrText(itemClip.name)
      : null;

    // Preload PNG flag image (fallback to SVG) or OpenMoji transparent PNG sticker
    let loadedFlagImg: HTMLImageElement | null = null;
    if (flagIso) {
      const flagUrl = getFlagAssetUrl(flagIso);
      loadedFlagImg = await new Promise<HTMLImageElement | null>((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => resolve(img);
        img.onerror = () => {
          const fallbackUrl = getFlagGraphicDataUrl(flagIso);
          if (img.src !== fallbackUrl && fallbackUrl) {
            img.onerror = () => resolve(null);
            img.src = fallbackUrl;
          } else {
            resolve(null);
          }
        };
        img.src = flagUrl;
      });
    }
    let loadedEmojiImg: HTMLImageElement | null = null;
    if (!flagIso && !badgeDef && itemClip.stickerEmoji) {
      const emojiUrl = getEmojiAssetUrl(itemClip.stickerEmoji);
      if (emojiUrl) {
        loadedEmojiImg = await new Promise<HTMLImageElement | null>((resolve) => {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => resolve(img);
          img.onerror = () => resolve(null);
          img.src = emojiUrl;
        });
      }
    }

    // Calculate tight even frame bounding box around the animated sticker/flag
    const measureCanvas = document.createElement('canvas');
    const mCtx = measureCanvas.getContext('2d');
    let baseLocalW = emojiSize * 1.8;
    let baseLocalH = emojiSize * 1.6;

    if (flagIso) {
      const flagW = Math.round(emojiSize * 1.55);
      const flagH = Math.round(emojiSize * 1.04);
      const customFlagText = (itemClip.stickerText || '').trim();
      baseLocalW = flagW * 1.35;
      baseLocalH = customFlagText ? flagH * 2.1 : flagH * 1.45;
      if (customFlagText && mCtx) {
        const capFontPx = Math.max(13, Math.round(emojiSize * 0.32));
        mCtx.font = formatCanvasFontDeclaration({
          fontFamily: itemClip.fontFamily,
          fontSizePx: capFontPx,
          weightOverride: '800',
        });
        const capW = mCtx.measureText(customFlagText).width + capFontPx * 1.5;
        baseLocalW = Math.max(baseLocalW, capW * 1.2);
      }
    } else if (badgeDef && mCtx) {
      const mainTextToDraw =
        itemClip.stickerText !== undefined
          ? itemClip.stickerText
          : badgeDef.badgeText || badgeDef.icon;
      const subTextToDraw =
        itemClip.stickerSubText !== undefined
          ? itemClip.stickerSubText
          : badgeDef.badgeSubText || '';
      const mainFontPx = Math.max(16, Math.round(emojiSize * 0.42));
      const subFontPx = Math.max(11, Math.round(emojiSize * 0.24));
      mCtx.font = formatCanvasFontDeclaration({
        fontFamily: itemClip.fontFamily,
        fontSizePx: mainFontPx,
        weightOverride: '900',
      });
      const mainW = mCtx.measureText(mainTextToDraw || ' ').width;
      const subW = subTextToDraw ? subFontPx * subTextToDraw.length * 0.62 : 0;
      const pillW = Math.max(mainW, subW) + mainFontPx * 2.2;
      const pillH = subTextToDraw ? mainFontPx * 2.15 : mainFontPx * 1.65;
      baseLocalW = pillW * 1.35;
      baseLocalH = pillH * 1.45;
    } else if ((itemClip.stickerText || '').trim()) {
      const customEmojiText = (itemClip.stickerText || '').trim();
      const capFontPx = Math.max(14, Math.round(emojiSize * 0.34));
      if (mCtx) {
        mCtx.font = formatCanvasFontDeclaration({
          fontFamily: itemClip.fontFamily,
          fontSizePx: capFontPx,
          weightOverride: '800',
        });
      }
      const capW = (mCtx ? mCtx.measureText(customEmojiText).width : customEmojiText.length * capFontPx * 0.62) + capFontPx * 1.25;
      const capH = capFontPx * 1.5;
      baseLocalW = Math.max(baseLocalW, capW * 1.15);
      baseLocalH = Math.max(baseLocalH, emojiSize * 1.5 + capH + capFontPx * 0.8);
    }

    const diagPad = rotDeg ? Math.max(baseLocalW, baseLocalH) * 1.25 : 0;
    const rawFrameW = Math.max(baseLocalW, diagPad) * absScaleX + 36 * dpiScale;
    const rawFrameH = Math.max(baseLocalH, diagPad) * absScaleY + 36 * dpiScale;
    // frameCount === 1 (static sticker), so cap safely at 1280px instead of 640px to prevent clipping large 1080p/4K stickers
    const maxSafeFrameW = Math.min(w, 1280);
    const maxSafeFrameH = Math.min(h, 1280);
    const frameWidth = Math.min(maxSafeFrameW, Math.max(48, Math.ceil(rawFrameW / 2) * 2));
    const frameHeight = Math.min(maxSafeFrameH, Math.max(48, Math.ceil(rawFrameH / 2) * 2));
    const boxX = Math.max(0, Math.min(w - frameWidth, Math.round(tx - frameWidth / 2)));
    const boxY = Math.max(0, Math.min(h - frameHeight, Math.round(ty - frameHeight / 2)));
    const localCenterX = tx - boxX;
    const localCenterY = ty - boxY;

    const frameCount = 1; // Stickers, badges, and flags are rendered clean & static (đứng yên) for maximum export performance and zero lag/freeze
    const spriteCanvas = document.createElement('canvas');
    spriteCanvas.width = frameWidth * frameCount;
    spriteCanvas.height = frameHeight;
    const ctx = spriteCanvas.getContext('2d');
    if (!ctx) return null;

    for (let f = 0; f < frameCount; f++) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(f * frameWidth, 0, frameWidth, frameHeight);
      ctx.clip();

      ctx.globalAlpha = itemAlpha;
      ctx.translate(f * frameWidth + localCenterX, localCenterY);
      if (rotDeg) {
        ctx.rotate((rotDeg * Math.PI) / 180);
      }
      ctx.scale(scaleXFactor, scaleYFactor);

      if (flagIso) {
        const flagW = Math.round(emojiSize * 1.55);
        const flagH = Math.round(emojiSize * 1.04);
        ctx.shadowColor = 'rgba(0, 0, 0, 0.52)';
        ctx.shadowBlur = Math.max(4, Math.round(8 * dpiScale));
        if (loadedFlagImg && loadedFlagImg.naturalWidth > 0) {
          // Render flag cleanly as a single static high-resolution SVG graphic without broken waving slices
          ctx.drawImage(loadedFlagImg, -flagW / 2, -flagH / 2, flagW, flagH);
        } else {
          ctx.fillStyle = '#DA251D';
          ctx.beginPath();
          ctx.roundRect(-flagW / 2, -flagH / 2, flagW, flagH, 8 * dpiScale);
          ctx.fill();
          ctx.fillStyle = '#FFCD00';
          ctx.beginPath();
          ctx.arc(0, 0, Math.min(flagW, flagH) * 0.22, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.shadowBlur = 0;

        const customFlagText = (itemClip.stickerText || '').trim();
        if (customFlagText) {
          const capFontPx = Math.max(13, Math.round(emojiSize * 0.32));
          ctx.font = formatCanvasFontDeclaration({
            fontFamily: itemClip.fontFamily,
            fontSizePx: capFontPx,
            weightOverride: '800',
          });
          const capW = ctx.measureText(customFlagText).width + capFontPx * 1.2;
          const capH = capFontPx * 1.45;
          const capY = flagH / 2 + capH * 0.62;
          ctx.fillStyle =
            itemClip.textBgColor && itemClip.textBgColor !== 'transparent'
              ? itemClip.textBgColor
              : 'rgba(15, 23, 42, 0.88)';
          ctx.beginPath();
          ctx.roundRect(-capW / 2, capY - capH / 2, capW, capH, 6 * dpiScale);
          ctx.fill();
          ctx.fillStyle = itemClip.textColor || '#FFFFFF';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(customFlagText, 0, capY);
        }
      } else if (badgeDef) {
        const mainTextToDraw =
          itemClip.stickerText !== undefined
            ? itemClip.stickerText
            : badgeDef.badgeText || badgeDef.icon;
        const subTextToDraw =
          itemClip.stickerSubText !== undefined
            ? itemClip.stickerSubText
            : badgeDef.badgeSubText || '';
        const mainFontPx = Math.max(16, Math.round(emojiSize * 0.42));
        const subFontPx = Math.max(11, Math.round(emojiSize * 0.24));
        ctx.font = formatCanvasFontDeclaration({
          fontFamily: itemClip.fontFamily,
          fontSizePx: mainFontPx,
          weightOverride: '900',
        });
        const mainW = ctx.measureText(mainTextToDraw || ' ').width;
        const subW = subTextToDraw ? subFontPx * subTextToDraw.length * 0.62 : 0;
        const pillW = Math.max(mainW, subW) + mainFontPx * 2.2;
        const pillH = subTextToDraw ? mainFontPx * 2.15 : mainFontPx * 1.65;

        ctx.fillStyle =
          itemClip.textBgColor && itemClip.textBgColor !== 'transparent'
            ? itemClip.textBgColor
            : badgeDef.badgeBg || '#E11D48';
        ctx.beginPath();
        ctx.roundRect(-pillW / 2, -pillH / 2, pillW, pillH, Math.min(pillH / 2, 14 * dpiScale));
        ctx.fill();

        ctx.strokeStyle = itemClip.textStrokeColor || badgeDef.badgeAccent || '#FFFFFF';
        ctx.lineWidth = Math.max(2, 3 * dpiScale);
        ctx.beginPath();
        ctx.roundRect(-pillW / 2, -pillH / 2, pillW, pillH, Math.min(pillH / 2, 14 * dpiScale));
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = itemClip.textColor || '#FFFFFF';
        ctx.font = formatCanvasFontDeclaration({
          fontFamily: itemClip.fontFamily,
          fontSizePx: mainFontPx,
          weightOverride: '900',
        });
        ctx.fillText(mainTextToDraw, 0, subTextToDraw ? -pillH * 0.16 : 0);

        if (subTextToDraw) {
          ctx.fillStyle = badgeDef.badgeAccent || '#FDE047';
          ctx.font = formatCanvasFontDeclaration({
            fontFamily: itemClip.fontFamily,
            fontSizePx: subFontPx,
            weightOverride: '800',
          });
          ctx.fillText(subTextToDraw, 0, pillH * 0.24);
        }
      } else if (loadedEmojiImg && loadedEmojiImg.naturalWidth > 0) {
        ctx.drawImage(loadedEmojiImg, -emojiSize / 2, -emojiSize / 2, emojiSize, emojiSize);
      } else {
        ctx.font = `${emojiSize}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(itemClip.stickerEmoji, 0, 0);
      }

      if (!flagIso && !badgeDef) {
        const customEmojiText = (itemClip.stickerText || '').trim();
        if (customEmojiText) {
          ctx.shadowBlur = 0;
          const capFontPx = Math.max(14, Math.round(emojiSize * 0.34));
          ctx.font = formatCanvasFontDeclaration({
            fontFamily: itemClip.fontFamily,
            fontSizePx: capFontPx,
            weightOverride: '800',
          });
          const capW = ctx.measureText(customEmojiText).width + capFontPx * 1.25;
          const capH = capFontPx * 1.5;
          const capY = emojiSize * 0.64;
          ctx.fillStyle =
            itemClip.textBgColor && itemClip.textBgColor !== 'transparent'
              ? itemClip.textBgColor
              : 'rgba(15, 23, 42, 0.9)';
          ctx.beginPath();
          ctx.roundRect(-capW / 2, capY - capH / 2, capW, capH, 7 * dpiScale);
          ctx.fill();
          ctx.strokeStyle = itemClip.textStrokeColor || '#00CAE0';
          ctx.lineWidth = Math.max(1.5, 2 * dpiScale);
          ctx.stroke();
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = itemClip.textColor || '#FFFFFF';
          ctx.fillText(customEmojiText, 0, capY);
        }
      }

      ctx.restore();
    }

    const pngBase64 = spriteCanvas.toDataURL('image/png');
    if (!pngBase64 || !pngBase64.startsWith('data:image/png;base64,')) return null;

    return {
      pngBase64,
      x: boxX,
      y: boxY,
      frameWidth,
      frameHeight,
      frameCount,
    };
  }

  // Cropped multi-line adaptive Subtitle / Text overlay bounded by active aspect ratio
  const text = itemClip.subtitleText || itemClip.name;
  const fontSize = Math.max(14, Math.round(((itemClip.fontSize ?? 28) / 450) * h));
  const maxSafeTextW = Math.max(160, Math.round(w * 0.82));

  // Multi-line auto-wrap helper for text overlays
  const rawParas = text.split('\n');
  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  const letterSpacingPx = (itemClip.letterSpacing ?? 0) * dpiScale;
  if (mCtx) {
    mCtx.font = formatCanvasFontDeclaration({
      fontFamily: itemClip.fontFamily,
      fontSizePx: fontSize,
      bold: itemClip.textBold,
      italic: itemClip.textItalic,
    });
    if (letterSpacingPx !== 0 && 'letterSpacing' in mCtx) {
      (mCtx as unknown as { letterSpacing: string }).letterSpacing = `${letterSpacingPx}px`;
    }
  }

  const lines: string[] = [];
  for (const para of rawParas) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length <= 1) {
      const rawW = mCtx ? mCtx.measureText(para).width : para.length * fontSize * 0.65;
      if (/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(para) && rawW > maxSafeTextW) {
        let cLine = '';
        for (const ch of Array.from(para)) {
          const cand = cLine + ch;
          const cw = mCtx ? mCtx.measureText(cand).width : cand.length * fontSize * 0.85;
          if (cLine && cw > maxSafeTextW) {
            lines.push(cLine);
            cLine = ch;
          } else {
            cLine = cand;
          }
        }
        if (cLine) lines.push(cLine);
      } else {
        lines.push(para);
      }
      continue;
    }
    let cur = words[0];
    for (let i = 1; i < words.length; i++) {
      const word = words[i];
      const test = cur + ' ' + word;
      const testW = mCtx ? mCtx.measureText(test).width : test.length * fontSize * 0.65;
      if (testW <= maxSafeTextW) {
        cur = test;
      } else {
        lines.push(cur);
        cur = word;
      }
    }
    lines.push(cur);
  }
  const activeLines = lines.length > 0 ? lines : [text];
  let maxLineW = 0;
  activeLines.forEach((l) => {
    const lw = mCtx ? mCtx.measureText(l).width : l.length * fontSize * 0.65;
    if (lw > maxLineW) maxLineW = lw;
  });

  let effectiveFontSize = fontSize;
  if (maxLineW > maxSafeTextW && maxLineW > 0) {
    effectiveFontSize = Math.max(13, Math.round(fontSize * (maxSafeTextW / maxLineW)));
    if (mCtx) {
      mCtx.font = formatCanvasFontDeclaration({
        fontFamily: itemClip.fontFamily,
        fontSizePx: effectiveFontSize,
        bold: itemClip.textBold,
        italic: itemClip.textItalic,
      });
    }
    maxLineW = 0;
    activeLines.forEach((l) => {
      const lw = mCtx ? mCtx.measureText(l).width : l.length * effectiveFontSize * 0.65;
      if (lw > maxLineW) maxLineW = lw;
    });
  }

  const lineHeightMult = Math.max(0.85, Math.min(2.6, itemClip.lineHeight ?? 1.25));
  const lineHeight = Math.round(effectiveFontSize * lineHeightMult);
  const totalTextH = activeLines.length * lineHeight;
  const padX = effectiveFontSize * 0.8;
  const padY = effectiveFontSize * 0.5;
  const rawBoxW = (maxLineW + padX * 2) * absScaleX + 28 * dpiScale;
  const rawBoxH = (totalTextH + padY * 2) * absScaleY + 28 * dpiScale;
  const rotDiagPad = rotDeg ? Math.hypot(rawBoxW, rawBoxH) : 0;
  const frameWidth = Math.min(w, Math.max(64, Math.ceil(Math.max(rawBoxW, rotDiagPad) / 2) * 2));
  const frameHeight = Math.min(h, Math.max(40, Math.ceil(Math.max(rawBoxH, rotDiagPad) / 2) * 2));
  const boxX = Math.max(0, Math.min(w - frameWidth, Math.round(tx - frameWidth / 2)));
  const boxY = Math.max(0, Math.min(h - frameHeight, Math.round(ty - frameHeight / 2)));

  const c = document.createElement('canvas');
  c.width = frameWidth;
  c.height = frameHeight;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  ctx.save();
  ctx.globalAlpha = itemAlpha;
  ctx.translate(tx - boxX, ty - boxY);
  if (rotDeg) {
    ctx.rotate((rotDeg * Math.PI) / 180);
  }
  ctx.scale(scaleXFactor, scaleYFactor);

  ctx.font = formatCanvasFontDeclaration({
    fontFamily: itemClip.fontFamily,
    fontSizePx: effectiveFontSize,
    bold: itemClip.textBold,
    italic: itemClip.textItalic,
  });
  if (letterSpacingPx !== 0 && 'letterSpacing' in ctx) {
    (ctx as unknown as { letterSpacing: string }).letterSpacing = `${letterSpacingPx}px`;
  }
  const resolvedAlign: 'left' | 'center' | 'right' = itemClip.textAlign || 'center';
  ctx.textAlign = resolvedAlign;
  ctx.textBaseline = 'middle';

  const resolvedTextBg = resolveColorWithAlpha(itemClip.textBgColor, itemClip.textBgOpacity);
  if (resolvedTextBg !== 'transparent') {
    const bgPadX = Math.round(14 * dpiScale);
    const bgPadY = Math.round(8 * dpiScale);
    const bgW = maxLineW + bgPadX * 2;
    const bgH = totalTextH + bgPadY * 2;
    ctx.fillStyle = resolvedTextBg;
    ctx.beginPath();
    ctx.roundRect(
      -bgW / 2,
      -bgH / 2,
      bgW,
      bgH,
      6 * dpiScale
    );
    ctx.fill();
  }

  const rawStrokeW = itemClip.textStrokeWidth;
  const strokeWidthPx =
    rawStrokeW !== undefined
      ? rawStrokeW === 0
        ? 0
        : Math.max(0.5, rawStrokeW * dpiScale)
      : Math.max(2.5, Math.round(effectiveFontSize * 0.16));
  const hasStroke = strokeWidthPx > 0 && itemClip.textStrokeColor !== 'transparent';
  ctx.lineWidth = strokeWidthPx;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = itemClip.textStrokeColor || 'rgba(0,0,0,0.95)';
  ctx.fillStyle = itemClip.textColor || '#FFFFFF';

  if (itemClip.textShadow !== false) {
    ctx.shadowColor = itemClip.textShadowColor || 'rgba(0, 0, 0, 0.85)';
    ctx.shadowBlur = Math.max(
      2,
      itemClip.textShadowBlur !== undefined ? itemClip.textShadowBlur * dpiScale : 7 * dpiScale
    );
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = Math.max(1.5, 2 * dpiScale);
  }

  if (itemClip.textItalic && needsCanvasFauxItalic(itemClip.fontFamily)) {
    ctx.transform(1, 0, -0.2, 1, 0, 0);
  }

  const startY = -totalTextH / 2 + lineHeight * 0.5;
  const drawX =
    resolvedAlign === 'left'
      ? -maxLineW / 2
      : resolvedAlign === 'right'
      ? maxLineW / 2
      : 0;
  activeLines.forEach((l, idx) => {
    const lineY = startY + idx * lineHeight;
    if (hasStroke) ctx.strokeText(l, drawX, lineY);
    ctx.fillText(l, drawX, lineY);
    if (itemClip.textUnderline) {
      const lw = ctx.measureText(l).width;
      const ulY = lineY + Math.max(2, effectiveFontSize * 0.45);
      const ulStartX =
        resolvedAlign === 'left'
          ? drawX
          : resolvedAlign === 'right'
          ? drawX - lw
          : -lw / 2;
      ctx.fillRect(ulStartX, ulY, lw, Math.max(1.5, effectiveFontSize * 0.08));
    }
  });
  ctx.restore();

  const pngBase64 = c.toDataURL('image/png');
  if (!pngBase64 || !pngBase64.startsWith('data:image/png;base64,')) return null;

  return {
    pngBase64,
    x: boxX,
    y: boxY,
    frameWidth,
    frameHeight,
    frameCount: 1,
  };
}

let cachedOfficialWatermarkImg: HTMLImageElement | null = null;
let cachedOfficialWatermarkPromise: Promise<HTMLImageElement | null> | null = null;

async function loadOfficialWatermarkImage(): Promise<HTMLImageElement | null> {
  if (typeof Image === 'undefined') return null;
  if (cachedOfficialWatermarkImg && cachedOfficialWatermarkImg.naturalWidth > 0) {
    return cachedOfficialWatermarkImg;
  }
  if (!cachedOfficialWatermarkPromise) {
    cachedOfficialWatermarkPromise = new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      let done = false;
      const timer =
        typeof window !== 'undefined'
          ? window.setTimeout(() => {
              if (!done) {
                done = true;
                resolve(null);
              }
            }, 2000)
          : null;
      img.onload = () => {
        if (done) return;
        done = true;
        if (timer !== null) window.clearTimeout(timer);
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
          cachedOfficialWatermarkImg = img;
          resolve(img);
        } else {
          resolve(null);
        }
      };
      img.onerror = () => {
        if (done) return;
        done = true;
        if (timer !== null) window.clearTimeout(timer);
        resolve(null);
      };
      img.src = '/tdocut-watermark.png';
    });
  }
  const resolved = await cachedOfficialWatermarkPromise;
  if (!resolved) cachedOfficialWatermarkPromise = null;
  return resolved;
}

function buildPrebakedWatermarkCanvas(
  w: number,
  h: number,
  watermarkImg: HTMLImageElement | null
): { canvas: HTMLCanvasElement; x: number; y: number } | null {
  if (typeof document === 'undefined') return null;
  const shadowPad = 4;
  if (watermarkImg && watermarkImg.naturalWidth > 0 && watermarkImg.naturalHeight > 0) {
    const aspect = watermarkImg.naturalWidth / watermarkImg.naturalHeight;
    const wmH = Math.max(16, Math.round(Math.min(w, h) * 0.032));
    const wmW = Math.max(64, Math.round(wmH * aspect));
    const padX = Math.max(12, Math.round(w * 0.025));
    const padY = Math.max(12, Math.round(h * 0.025));
    const c = document.createElement('canvas');
    c.width = wmW + shadowPad * 2;
    c.height = wmH + shadowPad * 2;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.globalAlpha = 0.68;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = 3;
    ctx.shadowOffsetX = 1.5;
    ctx.shadowOffsetY = 1.5;
    ctx.drawImage(watermarkImg, shadowPad, shadowPad, wmW, wmH);
    return {
      canvas: c,
      x: Math.max(0, w - padX - wmW - shadowPad),
      y: Math.max(0, h - padY - wmH - shadowPad),
    };
  }
  const wmFontSize = Math.max(18, Math.round(Math.min(w, h) * 0.042));
  const wmW = Math.ceil(wmFontSize * 5.2);
  const wmH = Math.ceil(wmFontSize * 1.4);
  const c = document.createElement('canvas');
  c.width = wmW;
  c.height = wmH;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.font = `800 ${wmFontSize}px "Inter", "Segoe UI", sans-serif`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.fillText('TDOCUT', wmW - shadowPad + 1.5, wmH - shadowPad + 1.5);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.68)';
  ctx.fillText('TDOCUT', wmW - shadowPad, wmH - shadowPad);
  return {
    canvas: c,
    x: Math.max(0, w - Math.round(w * 0.025) - wmW + shadowPad),
    y: Math.max(0, h - Math.round(h * 0.025) - wmH + shadowPad),
  };
}

function drawOfficialGuestWatermark(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  watermarkImg: HTMLImageElement | null,
  customRect?: { x: number; y: number; wmW: number; wmH: number }
): void {
  ctx.save();
  if (watermarkImg && watermarkImg.naturalWidth > 0 && watermarkImg.naturalHeight > 0) {
    const aspect = watermarkImg.naturalWidth / watermarkImg.naturalHeight;
    const wmH = customRect?.wmH ?? Math.max(16, Math.round(Math.min(w, h) * 0.032));
    const wmW = customRect?.wmW ?? Math.max(64, Math.round(wmH * aspect));
    const padX = Math.max(12, Math.round(w * 0.025));
    const padY = Math.max(12, Math.round(h * 0.025));
    const drawX = customRect?.x ?? Math.max(0, w - padX - wmW);
    const drawY = customRect?.y ?? Math.max(0, h - padY - wmH);
    ctx.globalAlpha = 0.68;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = 3;
    ctx.shadowOffsetX = 1.5;
    ctx.shadowOffsetY = 1.5;
    ctx.drawImage(watermarkImg, drawX, drawY, wmW, wmH);
  } else {
    const wmFontSize = Math.max(18, Math.round(Math.min(w, h) * 0.042));
    ctx.font = `800 ${wmFontSize}px "Inter", "Segoe UI", sans-serif`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    const x = customRect ? customRect.x + customRect.wmW : w - Math.round(w * 0.025);
    const y = customRect ? customRect.y + customRect.wmH : h - Math.round(h * 0.025);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.fillText('TDOCUT', x + 1.5, y + 1.5);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.68)';
    ctx.fillText('TDOCUT', x, y);
  }
  ctx.restore();
}

interface ExportVideoModalProps {
  isOpen: boolean;
  onClose: () => void;
  projectName: string;
  aspectRatio: AspectRatioOption;
  clips: TimelineClip[];
  markers?: TimelineMarker[];
  antiDetect: AntiDetectConfig;
  onUpdateAntiDetect?: (patch: Partial<AntiDetectConfig>) => void;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  coverDataUrl?: string | null;
  onCaptureCover?: () => void;
  onScrubPlayheadForExport: (time: number) => void;
  onLockExportDimensions?: (dims: { width: number; height: number } | null) => void;
  onDownloadCapCutDraft: () => void;
  onShuffleBeforeVariantExport?: () => void;
  onAutoFixQcIssues?: (resolvedAspectRatio?: string) => void;
  language?: AppLanguage;
  isMobile?: boolean;
  trackHidden?: Record<number, boolean>;
  trackMuted?: Record<number, boolean>;
  globalAdjustments?: GlobalAdjustmentLayer;
  blurredPadding916?: boolean;
  initialResolution?: '480p' | '720p' | '1080p' | '2K' | '4K';
  onResolutionChange?: (res: '480p' | '720p' | '1080p' | '2K' | '4K') => void;
  projectColorSpace?: 'Rec.709 SDR' | 'Rec.2020 HDR';
  onChangeProjectColorSpace?: (cs: 'Rec.709 SDR' | 'Rec.2020 HDR') => void;
  isAuthenticated?: boolean;
  onRequireAuth?: () => void;
}

export const ExportVideoModal: React.FC<ExportVideoModalProps> = ({
  isOpen,
  onClose,
  projectName,
  aspectRatio,
  clips: rawClips,
  markers = [],
  antiDetect,
  onUpdateAntiDetect,
  canvasRef,
  coverDataUrl,
  onCaptureCover,
  onScrubPlayheadForExport,
  onLockExportDimensions,
  onDownloadCapCutDraft,
  onShuffleBeforeVariantExport,
  onAutoFixQcIssues,
  language = 'vi',
  isMobile: propIsMobile,
  trackHidden = {},
  trackMuted = {},
  globalAdjustments,
  blurredPadding916 = false,
  initialResolution,
  onResolutionChange,
  projectColorSpace,
  onChangeProjectColorSpace,
  isAuthenticated = true,
  onRequireAuth,
}) => {
  const isEn = language === 'en';
  const clips = useMemo(
    () => resolveTimelineClipsForPlayback(rawClips, 'export_master'),
    [rawClips]
  );
  const [isWindowMobile, setIsWindowMobile] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return window.innerWidth < 768;
    }
    return false;
  });

  useEffect(() => {
    const handleResize = () => {
      setIsWindowMobile(window.innerWidth < 768);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const isMobile = propIsMobile !== undefined ? propIsMobile : isWindowMobile;

  // Track active object URLs to prevent OOM memory leak in mobile browsers
  const activeObjectUrlsRef = useRef<Set<string>>(new Set());
  const revokeAllObjectUrls = () => {
    activeObjectUrlsRef.current.forEach((u) => {
      try {
        URL.revokeObjectURL(u);
      } catch {
        // Ignore
      }
    });
    activeObjectUrlsRef.current.clear();
  };

  useEffect(() => {
    return () => {
      cleanupActiveExportResources();
      revokeAllObjectUrls();
    };
  }, []);

  const [title, setTitle] = useState(() => resolveDefaultProjectTitle(projectName, language));
  const isNativeWpfHost = isDesktopNativeHost();
  const isDesktopEnv = isNativeWpfHost || isDesktopAppShell() || isLocalDesktopServerOrigin();
  const supportsFileSystemSavePicker =
    !isNativeWpfHost &&
    typeof window !== 'undefined' &&
    typeof (window as unknown as { showSaveFilePicker?: unknown }).showSaveFilePicker === 'function';
  const saveFileHandleRef = useRef<any>(null);
  const [pickedSaveFileName, setPickedSaveFileName] = useState<string | null>(null);
  const [pickedDesktopCustomPath, setPickedDesktopCustomPath] = useState<string | null>(null);
  const [desktopExportsDir, setDesktopExportsDir] = useState<string | null>(null);
  const [saveDestinationNotice, setSaveDestinationNotice] = useState<string | null>(null);
  const [directDiskStream, setDirectDiskStream] = useState<boolean>(
    () => !isMobile && (supportsFileSystemSavePicker || isDesktopEnv)
  );

  useEffect(() => {
    if (!isOpen || !isDesktopEnv) return;
    let cancelled = false;
    fetch('/api/app-info')
      .then((r) => (r.ok ? r.json() : null))
      .then((info) => {
        if (!cancelled && typeof info?.exportsDir === 'string' && info.exportsDir.trim()) {
          setDesktopExportsDir(info.exportsDir.trim());
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isOpen, isDesktopEnv]);

  // Sync default project name when projectName prop or language changes
  useEffect(() => {
    setTitle((prev) => {
      const trimmedProject = (projectName || '').trim();
      const isProjectValidCustom =
        Boolean(trimmedProject) &&
        trimmedProject !== '1' &&
        trimmedProject !== '0421-sao chép' &&
        trimmedProject !== '0421-copy' &&
        trimmedProject !== 'Chưa có dự án' &&
        trimmedProject !== 'Untitled Project' &&
        trimmedProject !== 'Nhập tên dự án' &&
        trimmedProject !== 'Enter project name';
      if (isProjectValidCustom) {
        return trimmedProject;
      }
      const isPrevPlaceholder =
        !prev.trim() ||
        prev === '1' ||
        prev === '0421-sao chép' ||
        prev === '0421-copy' ||
        prev === 'Chưa có dự án' ||
        prev === 'Untitled Project' ||
        prev === 'Nhập tên dự án' ||
        prev === 'Enter project name';
      if (isPrevPlaceholder) {
        return resolveDefaultProjectTitle(projectName, language);
      }
      return prev;
    });
  }, [projectName, language]);

  // Left Column: Cover Editor — default text is "Nhập văn bản" (VI) / "Enter text" (EN)
  const [coverTextOverlay, setCoverTextOverlay] = useState(
    isEn ? 'Enter text' : 'Nhập văn bản'
  );
  const [coverTemplateColor, setCoverTemplateColor] = useState('#00CAE0');
  const [localCapturedCoverUrl, setLocalCapturedCoverUrl] = useState<string | null>(null);
  const [mediaSizeMap, setMediaSizeMap] = useState<Record<string, number>>({});
  const probedUrlsRef = useRef<Set<string>>(new Set());
  const serverFfmpegCheckRef = useRef<{
    status: 'unknown' | 'available' | 'unavailable';
    checkedAt: number;
  }>({ status: 'unknown', checkedAt: 0 });

  // Sync default cover text when switching language if still at default value
  useEffect(() => {
    setCoverTextOverlay((prev) => {
      if (prev === 'Nhập văn bản' || prev === 'Enter text' || prev === 'TDOCUT VIRAL') {
        return isEn ? 'Enter text' : 'Nhập văn bản';
      }
      return prev;
    });
  }, [isEn]);

  // Probe actual byte sizes of uploaded mediaUrl blobs so Estimated Size is 100% realistic
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    const preKnown: Record<string, number> = {};
    for (const c of clips) {
      if (c.mediaUrl && c.fileSizeBytes && c.fileSizeBytes > 0 && !mediaSizeMap[c.mediaUrl]) {
        preKnown[c.mediaUrl] = c.fileSizeBytes;
        probedUrlsRef.current.add(c.mediaUrl);
      }
    }

    const urlsToProbe = Array.from(
      new Set(
        clips
          .map((c) => c.mediaUrl)
          .filter(
            (u): u is string =>
              Boolean(u && !mediaSizeMap[u] && !preKnown[u] && !probedUrlsRef.current.has(u))
          )
      )
    );
    if (urlsToProbe.length === 0) {
      if (Object.keys(preKnown).length > 0) {
        setMediaSizeMap((prev) => ({ ...prev, ...preKnown }));
      }
      return;
    }

    (async () => {
      const discovered: Record<string, number> = { ...preKnown };
      for (const u of urlsToProbe) {
        probedUrlsRef.current.add(u);
        try {
          const r = await fetch(u);
          const b = await r.blob();
          if (b.size > 0) {
            discovered[u] = b.size;
          }
        } catch {
          // Ignore probe errors
        }
      }
      if (!cancelled && Object.keys(discovered).length > 0) {
        setMediaSizeMap((prev) => ({ ...prev, ...discovered }));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isOpen, clips, mediaSizeMap]);

  // Auto-capture actual video frame from canvas whenever Export modal opens
  useEffect(() => {
    if (!isOpen) return;
    const captureNow = () => {
      const cvs = canvasRef.current;
      if (cvs && cvs.width > 0 && cvs.height > 0) {
        try {
          const dataUrl = cvs.toDataURL('image/jpeg', 0.92);
          if (dataUrl && dataUrl.startsWith('data:image/')) {
            setLocalCapturedCoverUrl(dataUrl);
          }
        } catch {
          // Ignore tainted canvas if external cross-origin
        }
      }
    };
    captureNow();
    const timer = window.setTimeout(captureNow, 90);
    return () => window.clearTimeout(timer);
  }, [isOpen, canvasRef]);

  // Right Column Sections (TDOCUT Studio Export Spec)
  const [exportVideoChecked, setExportVideoChecked] = useState(true);
  const [resolution, setResolution] = useState<'480p' | '720p' | '1080p' | '2K' | '4K'>(() =>
    !isAuthenticated && (initialResolution === '1080p' || initialResolution === '2K' || initialResolution === '4K' || !initialResolution)
      ? '720p'
      : initialResolution || '1080p'
  );
  useEffect(() => {
    if (!isOpen) return;
    if (!isAuthenticated) {
      setResolution((prev) => (prev === '480p' ? '480p' : '720p'));
      return;
    }
    if (initialResolution) {
      setResolution(initialResolution);
    }
  }, [isOpen, initialResolution, isAuthenticated]);
  const [bitrateMode, setBitrateMode] = useState<'recommended' | 'higher' | 'lower'>('recommended');
  const [codec, setCodec] = useState<'h264' | 'hevc' | 'av1' | 'prores4444'>('h264');
  const [codecSupportNote, setCodecSupportNote] = useState<string | null>(null);
  const [format, setFormat] = useState<'mp4' | 'mov' | 'webm' | 'gif'>('mp4');
  const [gifTargetFps, setGifTargetFps] = useState<10 | 15 | 24>(15);
  const [gifMaxEdge, setGifMaxEdge] = useState<480 | 640 | 800>(640);
  const [fps, setFps] = useState<'24fps' | '25fps' | '30fps' | '50fps' | '60fps'>('30fps');
  const [colorSpace, setColorSpace] = useState<'Rec.709 SDR' | 'HLG HDR' | 'PQ HDR10'>(() =>
    projectColorSpace === 'Rec.2020 HDR' ? 'PQ HDR10' : 'Rec.709 SDR'
  );
  useEffect(() => {
    if (!isOpen || !projectColorSpace) return;
    setColorSpace(projectColorSpace === 'Rec.2020 HDR' ? 'PQ HDR10' : 'Rec.709 SDR');
  }, [isOpen, projectColorSpace]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    if (codec === 'prores4444') {
      setCodecSupportNote(
        isEn
          ? 'Browser export encodes ProRes selections using high-bitrate H.264 (.mov) unless rendered by the desktop FFmpeg engine.'
          : 'Xuất trực tiếp trên trình duyệt sẽ dùng H.264 bitrate cao (.mov) cho tùy chọn ProRes (Alpha ProRes gốc cần FFmpeg Desktop).'
      );
      return;
    }
    if (codec === 'h264' || typeof VideoEncoder === 'undefined') {
      setCodecSupportNote(null);
      return;
    }
    const checkPreFlight = async () => {
      const testCodecStr =
        codec === 'hevc'
          ? Math.max(exportSpec.width, exportSpec.height) >= 3840 || exportSpec.fps > 30
            ? 'hvc1.1.6.L153.90'
            : 'hvc1.1.6.L120.90'
          : Math.max(exportSpec.width, exportSpec.height) >= 3840 || exportSpec.fps > 30
          ? 'av01.0.12M.08'
          : 'av01.0.08M.08';
      try {
        const res = await VideoEncoder.isConfigSupported({
          codec: testCodecStr,
          width: Math.max(2, Math.round(exportSpec.width / 2) * 2),
          height: Math.max(2, Math.round(exportSpec.height / 2) * 2),
          bitrate: Math.max(4_000_000, exportSpec.videoBitsPerSecond || 12_000_000),
          framerate: Math.max(24, exportSpec.fps || 30),
        });
        if (!cancelled) {
          setCodecSupportNote(
            res?.supported
              ? null
              : isEn
              ? `${codec.toUpperCase()} encoder unavailable on this browser — will auto-fallback to H.264.`
              : `Trình duyệt chưa hỗ trợ phần cứng ${codec.toUpperCase()} — hệ thống sẽ tự động chuyển về H.264 tương thích.`
          );
        }
      } catch {
        if (!cancelled) {
          setCodecSupportNote(
            isEn
              ? `${codec.toUpperCase()} pre-flight failed — auto-fallback to H.264 enabled.`
              : `Không thể khởi tạo ${codec.toUpperCase()} — tự động dự phòng H.264.`
          );
        }
      }
    };
    checkPreFlight();
    return () => {
      cancelled = true;
    };
  }, [isOpen, codec, isEn]);

  const [exportAudioChecked, setExportAudioChecked] = useState(false);
  const [audioFormat, setAudioFormat] = useState<AudioOnlyFormatOption>('aac');
  const [audioCapabilities, setAudioCapabilities] = useState<AudioExportCapabilities>({
    webCodecsAudioAac: false,
    webCodecsAudioOpus: false,
    mediaRecorderWebmOpus: false,
    mediaRecorderMp4Aac: false,
    mediaRecorderMp3: false,
  });

  useEffect(() => {
    if (!isOpen || !exportAudioChecked) return;
    let cancelled = false;
    probeAudioOnlyCapabilities().then((caps) => {
      if (!cancelled) {
        setAudioCapabilities(caps);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen, exportAudioChecked]);

  const resolvedAudioSpec = resolveAudioOnlyExportSpec(audioFormat, audioCapabilities);

  const [exportCaptionChecked, setExportCaptionChecked] = useState(false);
  const [captionFormat, setCaptionFormat] = useState<'srt' | 'vtt' | 'txt'>('srt');

  const [batchVariantCount, setBatchVariantCount] = useState<number>(1);
  const [crfValue, setCrfValue] = useState<number>(antiDetect.crf ?? 18);
  const [fastCopyMode, setFastCopyMode] = useState<boolean>(false);
  const [scriptOs, setScriptOs] = useState<'bat' | 'sh'>('bat');

  const [isRendering, setIsRendering] = useState(false);
  const [progress, setProgress] = useState(0);
  const [renderStats, setRenderStats] = useState<{
    frame: number;
    totalFrames: number;
    speedRatio: string;
  } | null>(null);
  const exportStartedAtRef = useRef<number>(0);
  const [cancelNotice, setCancelNotice] = useState<string | null>(null);
  const [exportedFiles, setExportedFiles] = useState<
    Array<{ name: string; url: string; localPath?: string; qualitySummary?: string }>
  >([]);
  const activeDesktopStreamIdRef = useRef<string | null>(null);
  const mobileDoneBoxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (isMobile && exportedFiles.length > 0 && !isRendering) {
      const t = window.setTimeout(() => {
        mobileDoneBoxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 120);
      return () => window.clearTimeout(t);
    }
  }, [isMobile, exportedFiles.length, isRendering]);

  const abortExportRef = useRef<boolean>(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const activeJobIdRef = useRef<string | null>(null);
  const activeRecorderRef = useRef<MediaRecorder | null>(null);
  const activeVideoEncoderRef = useRef<VideoEncoder | null>(null);
  const activeAudioEncoderRef = useRef<AudioEncoder | null>(null);
  const stopAudioKeepAliveRef = useRef<(() => void) | null>(null);

  const cleanupActiveExportResources = () => {
    abortExportRef.current = true;
    exportStartedAtRef.current = 0;
    if (activeDesktopStreamIdRef.current) {
      const deadStreamId = activeDesktopStreamIdRef.current;
      activeDesktopStreamIdRef.current = null;
      fetch('/api/desktop/export-stream/finish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ streamId: deadStreamId, abort: true }),
      }).catch(() => {});
    }
    if (activeJobIdRef.current) {
      const cancelJobId = activeJobIdRef.current;
      activeJobIdRef.current = null;
      fetch(`/api/export-video/cancel/${cancelJobId}`, { method: 'POST' }).catch(() => {});
    }
    if (abortControllerRef.current) {
      try {
        abortControllerRef.current.abort();
      } catch {
        // Ignore abort error
      }
      abortControllerRef.current = null;
    }
    const rec = activeRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        // Ignore stop error
      }
    }
    activeRecorderRef.current = null;
    const vEnc = activeVideoEncoderRef.current;
    if (vEnc && vEnc.state !== 'closed') {
      try {
        vEnc.close();
      } catch {
        // Ignore close error
      }
      activeVideoEncoderRef.current = null;
    }
    const aEnc = activeAudioEncoderRef.current;
    if (aEnc && aEnc.state !== 'closed') {
      try {
        aEnc.close();
      } catch {
        // Ignore close error
      }
      activeAudioEncoderRef.current = null;
    }
    const playerVid = document.querySelector<HTMLVideoElement>('video[data-player-video="true"]');
    if (playerVid) {
      delete playerVid.dataset.exportPlaying;
      if (!playerVid.paused) {
        try {
          playerVid.pause();
        } catch {
          // Ignore
        }
      }
    }
    if (stopAudioKeepAliveRef.current) {
      try {
        stopAudioKeepAliveRef.current();
      } catch {
        // Ignore
      }
      stopAudioKeepAliveRef.current = null;
    }
    onLockExportDimensions?.(null);
  };

  const exportRunIdRef = useRef<number>(0);

  const handleCancelExport = () => {
    if (
      isRendering &&
      typeof window !== 'undefined' &&
      !window.confirm(
        isEn
          ? 'Cancel the ongoing video export?'
          : 'Bạn có chắc chắn muốn hủy quá trình xuất video đang chạy?'
      )
    ) {
      return;
    }
    cleanupActiveExportResources();
    setIsRendering(false);
    setProgress(0);
    setRenderStats(null);
    setCancelNotice(
      isEn
        ? 'Video export cancelled by user.'
        : 'Đã hủy quá trình xuất video theo yêu cầu.'
    );
  };

  const handleModalClose = () => {
    if (isRendering) {
      if (
        typeof window !== 'undefined' &&
        !window.confirm(
          isEn
            ? 'Closing will cancel the ongoing export. Continue?'
            : 'Đóng cửa sổ sẽ hủy quá trình xuất video đang chạy. Bạn muốn tiếp tục?'
        )
      ) {
        return;
      }
      cleanupActiveExportResources();
      setIsRendering(false);
      setProgress(0);
      setRenderStats(null);
    } else {
      cleanupActiveExportResources();
    }
    saveFileHandleRef.current = null;
    setPickedSaveFileName(null);
    setSaveDestinationNotice(null);
    revokeAllObjectUrls();
    setExportedFiles([]);
    onClose();
  };

  const handleModalCloseRef = useRef(handleModalClose);
  handleModalCloseRef.current = handleModalClose;

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        handleModalCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [isOpen]);

  if (!isOpen) return null;

  const effectiveCoverUrl = localCapturedCoverUrl || coverDataUrl;

  const handleCaptureCoverFrame = () => {
    const cvs = canvasRef.current;
    if (cvs && cvs.width > 0 && cvs.height > 0) {
      try {
        const url = cvs.toDataURL('image/jpeg', 0.94);
        if (url && url.startsWith('data:image/')) {
          setLocalCapturedCoverUrl(url);
        }
      } catch {
        // Ignore
      }
    }
    onCaptureCover?.();
  };

  const handleResetCoverFrame = () => {
    setLocalCapturedCoverUrl(null);
    setCoverTextOverlay(isEn ? 'Enter text' : 'Nhập văn bản');
    setCoverTemplateColor('#00CAE0');
  };

  const activeV1Clips = collectSequentialExportVideoClips(clips);
  const livePlayerVid =
    typeof document !== 'undefined'
      ? document.querySelector<HTMLVideoElement>('video[data-player-video="true"]')
      : null;
  const primaryClipForDims = activeV1Clips[0];
  const detectedNativeW =
    (primaryClipForDims?.mediaWidth && primaryClipForDims.mediaWidth > 0
      ? primaryClipForDims.mediaWidth
      : 0) ||
    (livePlayerVid && livePlayerVid.videoWidth > 0 ? livePlayerVid.videoWidth : 0);
  const detectedNativeH =
    (primaryClipForDims?.mediaHeight && primaryClipForDims.mediaHeight > 0
      ? primaryClipForDims.mediaHeight
      : 0) ||
    (livePlayerVid && livePlayerVid.videoHeight > 0 ? livePlayerVid.videoHeight : 0);

  const effectiveAspectRatio = resolveEffectiveClipAspectRatio(
    aspectRatio,
    primaryClipForDims
      ? {
          ...primaryClipForDims,
          mediaWidth: detectedNativeW || primaryClipForDims.mediaWidth,
          mediaHeight: detectedNativeH || primaryClipForDims.mediaHeight,
        }
      : null,
    clips
  );

  const totalDuration = computeActiveTimelineDurationSec(clips);

  const exportSpec = computeHighQualityExportSpec(
    resolution,
    effectiveAspectRatio,
    fps,
    bitrateMode,
    totalDuration
  );

  // Honor exact CapCut Studio resolution (480p, 720p, 1080p, 2K, 4K) while preserving exact aspect ratios (1080x1920 for 9:16, 1920x1080 for 16:9)
  const computeExactTargetDimensions = (): { width: number; height: number } => {
    const currentRatio = effectiveAspectRatio;
    const toEven = (n: number) => Math.max(2, Math.round(n / 2) * 2);

    if (currentRatio === '9:16') {
      if (resolution === '720p') return { width: 720, height: 1280 };
      if (resolution === '1080p') return { width: 1080, height: 1920 };
      if (resolution === '2K') return { width: 1440, height: 2560 };
      if (resolution === '4K') return { width: 2160, height: 3840 };
      if (resolution === '480p') return { width: 480, height: 854 };
      return { width: 1080, height: 1920 };
    }
    if (currentRatio === '16:9') {
      if (resolution === '720p') return { width: 1280, height: 720 };
      if (resolution === '1080p') return { width: 1920, height: 1080 };
      if (resolution === '2K') return { width: 2560, height: 1440 };
      if (resolution === '4K') return { width: 3840, height: 2160 };
      if (resolution === '480p') return { width: 854, height: 480 };
      return { width: 1920, height: 1080 };
    }
    if (currentRatio === '1:1') {
      const dim =
        resolution === '4K'
          ? 2160
          : resolution === '2K'
          ? 1440
          : resolution === '720p'
          ? 720
          : resolution === '480p'
          ? 480
          : 1080;
      return { width: dim, height: dim };
    }
    if (currentRatio === '3:4') {
      const h =
        resolution === '4K'
          ? 2880
          : resolution === '2K'
          ? 1920
          : resolution === '720p'
          ? 960
          : resolution === '480p'
          ? 640
          : 1440;
      return { width: toEven((h * 3) / 4), height: h };
    }
    if (currentRatio === '4:3') {
      const w =
        resolution === '4K'
          ? 2880
          : resolution === '2K'
          ? 1920
          : resolution === '720p'
          ? 960
          : resolution === '480p'
          ? 640
          : 1440;
      return { width: w, height: toEven((w * 3) / 4) };
    }
    if (aspectRatio === 'original' && detectedNativeW > 0 && detectedNativeH > 0) {
      const shortSideMap: Record<typeof resolution, number> = {
        '480p': 480,
        '720p': 720,
        '1080p': 1080,
        '2K': 1440,
        '4K': 2160,
      };
      const shortSide = shortSideMap[resolution] || 1080;
      const natRatio = detectedNativeW / detectedNativeH;
      if (natRatio >= 1) {
        return { width: toEven(shortSide * natRatio), height: toEven(shortSide) };
      }
      return { width: toEven(shortSide), height: toEven(shortSide / natRatio) };
    }
    return { width: exportSpec.width, height: exportSpec.height };
  };
  const { width: targetExportW, height: targetExportH } = computeExactTargetDimensions();

  const realisticEstimate = computeRealisticExportEstimate(
    clips,
    resolution,
    effectiveAspectRatio,
    fps,
    bitrateMode,
    codec,
    totalDuration,
    mediaSizeMap,
    fastCopyMode
  );

  const estimatedSizeMb = realisticEstimate.estimatedSizeMb.toFixed(1);

  const safeFileBaseTitle = (
    title.trim() &&
    title.trim() !== 'Nhập tên dự án' &&
    title.trim() !== 'Enter project name'
      ? title.trim()
      : 'TDOCUT_Video'
  ).replace(/\s+/g, '_');

  const downloadSidecarBlob = (filename: string, content: Blob | string, mimeType: string = 'text/plain;charset=utf-8') => {
    const safeMime = mimeType === 'image/png' ? 'image/png' : 'application/octet-stream';
    const blob =
      content instanceof Blob
        ? new Blob([content], { type: safeMime })
        : new Blob([new TextEncoder().encode(content)], { type: safeMime });
    const rawUrl = URL.createObjectURL(blob);
    let safeBlobUrl: URL | null = null;
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol === 'blob:') {
        safeBlobUrl = parsed;
      }
    } catch {
      safeBlobUrl = null;
    }
    if (!safeBlobUrl) {
      URL.revokeObjectURL(rawUrl);
      return;
    }
    const a = document.createElement('a');
    a.setAttribute('href', safeBlobUrl.href);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(rawUrl), 1500);
  };

  const handleExportSrtDirect = () => {
    let content = '';
    if (captionFormat === 'txt') {
      const subs = clips
        .filter((c) => c.trackIndex === 2 && !c.stickerEmoji && !c.disabled)
        .sort((a, b) => a.startTime - b.startTime);
      content =
        subs.length > 0
          ? subs.map((c) => c.subtitleText || c.name).join('\n')
          : 'TDOCUT — Phụ đề tự động';
    } else if (captionFormat === 'vtt') {
      content = exportSubtitlesToVtt(clips);
    } else {
      content = exportSubtitlesToSrt(clips);
    }
    downloadSidecarBlob(`${safeFileBaseTitle}.${captionFormat}`, content, 'text/plain;charset=utf-8');
  };

  const handleExportEdlDirect = () => {
    const edlContent = exportTimelineToEdl(clips, safeFileBaseTitle, exportSpec.fps);
    downloadSidecarBlob(`${safeFileBaseTitle}.edl`, edlContent, 'text/plain;charset=utf-8');
  };

  const handleExportXmlDirect = () => {
    const xmlContent = exportTimelineToXml(clips, safeFileBaseTitle, exportSpec.fps);
    downloadSidecarBlob(`${safeFileBaseTitle}_Premiere_DaVinci.xml`, xmlContent, 'application/xml;charset=utf-8');
  };

  const handleExportChaptersDirect = () => {
    const chaptersContent = exportMarkersToYouTubeChapters(markers, clips);
    downloadSidecarBlob(`${safeFileBaseTitle}_youtube_chapters.txt`, chaptersContent, 'text/plain;charset=utf-8');
  };

  const handleDownloadCoverPng = async () => {
    const cW = targetExportW || 1280;
    const cH = targetExportH || 720;
    const covCanvas = document.createElement('canvas');
    covCanvas.width = cW;
    covCanvas.height = cH;
    const cCtx = covCanvas.getContext('2d');
    if (!cCtx) return;

    const grad = cCtx.createLinearGradient(0, 0, cW, cH);
    grad.addColorStop(0, '#0D9488');
    grad.addColorStop(0.55, '#1E1B4B');
    grad.addColorStop(1, '#090D16');
    cCtx.fillStyle = grad;
    cCtx.fillRect(0, 0, cW, cH);

    if (effectiveCoverUrl) {
      await new Promise<void>((resolve) => {
        const im = new Image();
        im.crossOrigin = 'anonymous';
        im.onload = () => {
          const ir = im.naturalWidth / Math.max(1, im.naturalHeight);
          const cr = cW / cH;
          const dw = ir > cr ? cH * ir : cW;
          const dh = ir > cr ? cH : cW / ir;
          cCtx.drawImage(im, (cW - dw) / 2, (cH - dh) / 2, dw, dh);
          resolve();
        };
        im.onerror = () => resolve();
        im.src = effectiveCoverUrl;
      });
    }

    const txt = (coverTextOverlay || '').trim();
    if (txt && txt !== 'Nhập văn bản' && txt !== 'Enter text') {
      const fPx = Math.max(36, Math.round(cH * 0.075));
      cCtx.font = `900 ${fPx}px "Plus Jakarta Sans", sans-serif`;
      cCtx.textAlign = 'center';
      cCtx.textBaseline = 'middle';
      const tw = Math.min(cW * 0.88, cCtx.measureText(txt).width + fPx * 1.1);
      const th = fPx * 1.65;
      const boxY = cH * 0.78 - th / 2;
      cCtx.fillStyle = 'rgba(0, 0, 0, 0.72)';
      cCtx.beginPath();
      cCtx.roundRect((cW - tw) / 2, boxY, tw, th, 16);
      cCtx.fill();
      cCtx.lineWidth = Math.max(3, Math.round(fPx * 0.1));
      cCtx.strokeStyle = '#000000';
      cCtx.fillStyle = coverTemplateColor || '#00CAE0';
      cCtx.strokeText(txt, cW / 2, cH * 0.78, cW * 0.84);
      cCtx.fillText(txt, cW / 2, cH * 0.78, cW * 0.84);
    }

    covCanvas.toBlob((blob) => {
      if (!blob) return;
      downloadSidecarBlob(`${safeFileBaseTitle}_Cover.png`, blob);
    }, 'image/png');
  };

  const pickSaveFileDestination = async (): Promise<'picked' | 'cancelled' | 'unavailable'> => {
    if (!isNativeWpfHost && !supportsFileSystemSavePicker) return 'unavailable';
    const ext = !exportVideoChecked && exportAudioChecked
      ? resolvedAudioSpec.extension
      : format === 'gif'
      ? 'gif'
      : format === 'mov'
      ? 'mov'
      : format === 'webm'
      ? 'webm'
      : 'mp4';
    const mimeByExt: Record<string, Record<string, string[]>> = {
      mp4: { 'video/mp4': ['.mp4'] },
      mov: { 'video/quicktime': ['.mov'] },
      webm: { 'video/webm': ['.webm'] },
      gif: { 'image/gif': ['.gif'] },
      m4a: { 'audio/mp4': ['.m4a'] },
      wav: { 'audio/wav': ['.wav'] },
      mp3: { 'audio/mpeg': ['.mp3'] },
    };
    const suggestedName = !exportVideoChecked && exportAudioChecked
      ? `${safeFileBaseTitle}_AudioMix.${ext}`
      : `${safeFileBaseTitle}_${resolution}_${exportSpec.fps}fps.${ext}`;

    // Native C# Windows SaveFileDialog (no browser WebView2 "trang web" warning popup)
    if (isNativeWpfHost) {
      const picked = await new Promise<{ cancelled: boolean; path?: string }>((resolve) => {
        const requestId = `exp_pick_${Date.now()}_${createSecureClientRandomToken(3)}`;
        const wv = (window as unknown as { chrome?: { webview?: any } }).chrome?.webview;
        if (!wv?.addEventListener) {
          resolve({ cancelled: true });
          return;
        }
        const timer = window.setTimeout(() => {
          wv.removeEventListener('message', onMsg);
          resolve({ cancelled: true });
        }, 120_000);
        const onMsg = (ev: any) => {
          const d = ev?.data;
          if (!d || typeof d !== 'object') return;
          if (d.type === 'export-save-path-selected' && d.requestId === requestId) {
            window.clearTimeout(timer);
            wv.removeEventListener('message', onMsg);
            resolve({
              cancelled: Boolean(d.cancelled) || !d.path,
              path: typeof d.path === 'string' ? d.path : undefined,
            });
          }
        };
        wv.addEventListener('message', onMsg);
        const sent = sendDesktopHostCommand('pick-export-save-path', {
          requestId,
          suggestedName,
          initialDir: desktopExportsDir || undefined,
        });
        if (!sent) {
          window.clearTimeout(timer);
          wv.removeEventListener('message', onMsg);
          resolve({ cancelled: true });
        }
      });
      if (picked.cancelled || !picked.path) {
        return 'cancelled';
      }
      setPickedDesktopCustomPath(picked.path);
      setPickedSaveFileName(picked.path);
      if (ext === 'mp4' || ext === 'mov') {
        setDirectDiskStream(true);
      }
      setSaveDestinationNotice(
        isEn
          ? `Ready to export directly to: ${picked.path}`
          : `Sẵn sàng xuất thẳng vào: ${picked.path}`
      );
      return 'picked';
    }

    try {
      const picker = (window as unknown as {
        showSaveFilePicker: (opts?: unknown) => Promise<any>;
      }).showSaveFilePicker;
      const handle = await picker({
        suggestedName,
        types: [
          {
            description: `${ext.toUpperCase()} Media File`,
            accept: mimeByExt[ext] || { 'video/mp4': ['.mp4'] },
          },
        ],
      });
      saveFileHandleRef.current = handle;
      setPickedSaveFileName(handle?.name || suggestedName);
      if (ext === 'mp4' || ext === 'mov') {
        setDirectDiskStream(true);
      }
      setSaveDestinationNotice(
        isEn
          ? `Ready to stream chunks directly to "${handle?.name || suggestedName}" (low RAM).`
          : `Sẵn sàng ghi từng đoạn thẳng vào tệp "${handle?.name || suggestedName}" (Không ngốn RAM).`
      );
      return 'picked';
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') {
        return 'cancelled';
      }
      setSaveDestinationNotice(
        isEn
          ? 'Save picker unavailable here — falling back to ArrayBufferTarget / Browser Downloads.'
          : 'Trình duyệt hoặc khung hiện tại chưa mở được hộp thoại lưu tệp — tự động chuyển về ArrayBufferTarget / Downloads.'
      );
      return 'unavailable';
    }
  };

  const handlePickSaveFileLocation = async (): Promise<boolean> => {
    const status = await pickSaveFileDestination();
    return status === 'picked';
  };

  const handleClearPickedSaveFile = () => {
    saveFileHandleRef.current = null;
    setPickedDesktopCustomPath(null);
    setPickedSaveFileName(null);
    setSaveDestinationNotice(null);
  };

  const saveExportedBlobToDestination = async (
    blob: Blob,
    blobUrl: string,
    fileName: string,
    allowPickedHandle: boolean
  ): Promise<string | undefined> => {
    if (isDesktopEnv) {
      try {
        const useCustom = Boolean(allowPickedHandle && pickedDesktopCustomPath);
        const customParam =
          useCustom && pickedDesktopCustomPath
            ? `&customPath=${encodeURIComponent(pickedDesktopCustomPath)}`
            : '';
        let res = await fetch(
          `/api/desktop/export-save-file?fileName=${encodeURIComponent(fileName)}${customParam}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/octet-stream' },
            body: blob,
          }
        );
        let fellBackToDefaultDir = false;
        if (!res.ok && useCustom) {
          fellBackToDefaultDir = true;
          res = await fetch(
            `/api/desktop/export-save-file?fileName=${encodeURIComponent(fileName)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/octet-stream' },
              body: blob,
            }
          );
        }
        if (res.ok) {
          const json = await res.json().catch(() => null);
          const savedPath = typeof json?.targetPath === 'string' ? json.targetPath : undefined;
          if (savedPath) {
            setSaveDestinationNotice(
              fellBackToDefaultDir
                ? isEn
                  ? `Selected folder is outside your user directory; saved safely to: ${savedPath}`
                  : `Thư mục đã chọn nằm ngoài thư mục người dùng nên đã lưu an toàn tại: ${savedPath}`
                : isEn
                ? `Saved to: ${savedPath}`
                : `Đã lưu tại: ${savedPath}`
            );
            return savedPath;
          }
        }
      } catch {
        // Fall through to browser handle/download fallback if local save route failed
      }
    }
    if (allowPickedHandle && saveFileHandleRef.current) {
      try {
        const writable = await saveFileHandleRef.current.createWritable();
        await writable.write(blob);
        await writable.close();
        setSaveDestinationNotice(
          isEn
            ? `Saved "${pickedSaveFileName || fileName}" via File System Access API.`
            : `Đã lưu "${pickedSaveFileName || fileName}" qua File System Access API.`
        );
        return undefined;
      } catch {
        // Fall back to standard browser download if handle permission expired or write failed
        saveFileHandleRef.current = null;
        setPickedSaveFileName(null);
      }
    }
    let downloadWaitPromise: Promise<string | undefined> | null = null;
    if (isNativeWpfHost) {
      const wv = (window as unknown as { chrome?: { webview?: any } }).chrome?.webview;
      if (wv?.addEventListener) {
        downloadWaitPromise = new Promise<string | undefined>((resolve) => {
          const t = window.setTimeout(() => {
            wv.removeEventListener('message', onDone);
            resolve(undefined);
          }, 5000);
          const onDone = (ev: any) => {
            const d = ev?.data;
            if (d && d.type === 'desktop-download-completed' && typeof d.path === 'string') {
              window.clearTimeout(t);
              wv.removeEventListener('message', onDone);
              resolve(d.path);
            }
          };
          wv.addEventListener('message', onDone);
        });
      }
    }
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = fileName;
    a.click();
    if (downloadWaitPromise) {
      const interceptedPath = await downloadWaitPromise;
      if (interceptedPath) {
        setSaveDestinationNotice(
          isEn ? `Saved to: ${interceptedPath}` : `Đã lưu tại: ${interceptedPath}`
        );
        return interceptedPath;
      }
    }
    setSaveDestinationNotice(
      isEn
        ? `Downloaded "${fileName}" to your browser Downloads folder.`
        : `Đã tải "${fileName}" về thư mục Downloads của trình duyệt.`
    );
    return undefined;
  };

  const handleStartRealVideoExport = async () => {
    const canvas = canvasRef.current;
    if (!canvas || isRendering) return;
    if (!exportVideoChecked && !exportAudioChecked && !exportCaptionChecked) {
      setCancelNotice(
        isEn
          ? 'Please select at least one export target (Video, Audio, or Captions).'
          : 'Vui lòng chọn ít nhất một mục để xuất (Video, Âm thanh rời hoặc Phụ đề).'
      );
      return;
    }

    abortExportRef.current = false;
    setCancelNotice(null);

    const wantsSingleDirectMp4 =
      !isMobile &&
      exportVideoChecked &&
      (format === 'mp4' || format === 'mov') &&
      Math.max(1, Math.min(50, batchVariantCount)) === 1;
    if (wantsSingleDirectMp4 && directDiskStream && supportsFileSystemSavePicker && !saveFileHandleRef.current) {
      const pickStatus = await pickSaveFileDestination();
      if (pickStatus === 'cancelled') {
        setCancelNotice(
          isEn
            ? 'Export cancelled: no destination file selected.'
            : 'Đã hủy xuất video vì bạn đóng hộp thoại chọn nơi lưu.'
        );
        return;
      }
      // If pickStatus === 'unavailable', proceed seamlessly with ArrayBufferTarget fallback.
    }

    const myRunId = ++exportRunIdRef.current;
    setIsRendering(true);
    setProgress(2);
    setRenderStats(null);
    setExportedFiles([]);
    exportStartedAtRef.current = Date.now();
    if (exportCaptionChecked) {
      handleExportSrtDirect();
    }

    const v1ClipsForAudio = activeV1Clips.filter((c) => !trackMuted[c.trackIndex]);
    const v1AudioIdSet = new Set(activeV1Clips.map((c) => c.id));
    const extraAudioForMix = clips.filter(
      (c) =>
        !c.disabled &&
        Boolean(c.mediaUrl) &&
        !v1AudioIdSet.has(c.id) &&
        !trackMuted[c.trackIndex] &&
        (c.trackIndex === 1 ||
          isAudioTimelineClip(c) ||
          (!trackHidden[c.trackIndex] &&
            c.trackIndex >= 3 &&
            !c.subtitleText &&
            !c.stickerEmoji &&
            !isImageMediaClip(c) &&
            !c.name.startsWith('Adjustment:')))
    );
    const speechClipsForDucking = filterAutoDuckingGuideClips(clips, trackMuted);

    let exportedAudioFileName: string | null = null;
    let exportedAudioFallbackNote: string | undefined;
    let audioExportFailedMsg: string | null = null;

    if (exportAudioChecked) {
      try {
        const liveAudioCaps = await probeAudioOnlyCapabilities();
        setAudioCapabilities(liveAudioCaps);
        const audioSpec = resolveAudioOnlyExportSpec(audioFormat, liveAudioCaps);
        const audioMixClips = [...v1ClipsForAudio, ...extraAudioForMix];
        const mixedBuf = await mixProjectAudioOffline(
          audioMixClips,
          Math.max(0.5, totalDuration),
          abortExportRef,
          48000,
          speechClipsForDucking
        );
        if (mixedBuf && !abortExportRef.current) {
          const encodedAudio = await encodeStandaloneAudioBlob(
            mixedBuf,
            audioSpec,
            abortExportRef,
            activeAudioEncoderRef
          );
          if (!abortExportRef.current) {
            const audioUrl = URL.createObjectURL(encodedAudio.blob);
            activeObjectUrlsRef.current.add(audioUrl);
            exportedAudioFileName = `${safeFileBaseTitle}_AudioMix.${encodedAudio.extension}`;
            exportedAudioFallbackNote = encodedAudio.note;
            await saveExportedBlobToDestination(
              encodedAudio.blob,
              audioUrl,
              exportedAudioFileName,
              !exportVideoChecked
            );
          }
        } else if (!abortExportRef.current) {
          audioExportFailedMsg = isEn
            ? 'No audible audio stream found on Timeline.'
            : 'Không tìm thấy luồng âm thanh hợp lệ trên Timeline.';
        }
      } catch (audioErr) {
        audioExportFailedMsg = isEn
          ? `Audio export failed: ${audioErr instanceof Error ? audioErr.message : String(audioErr)}`
          : `Lỗi xuất âm thanh: ${audioErr instanceof Error ? audioErr.message : String(audioErr)}`;
      }
    }

    if (!exportVideoChecked) {
      if (audioExportFailedMsg) {
        setCancelNotice(audioExportFailedMsg);
        if (exportRunIdRef.current === myRunId) setIsRendering(false);
        return;
      }
      if (!exportedAudioFileName && !exportCaptionChecked) {
        setCancelNotice(
          isEn
            ? 'Nothing was exported. Select Video, Audio, or Captions.'
            : 'Chưa có tệp nào được xuất. Hãy bật Video, Âm thanh hoặc Phụ đề.'
        );
        if (exportRunIdRef.current === myRunId) setIsRendering(false);
        return;
      }
      setProgress(100);
      const baseMsg = exportedAudioFileName
        ? isEn
          ? `Exported "${exportedAudioFileName}" directly (Video Export unchecked).`
          : `Đã xuất tệp "${exportedAudioFileName}" thành công (tùy chọn Xuất Video đang tắt).`
        : isEn
        ? 'Exported Captions directly (Video Export unchecked).'
        : 'Đã xuất tệp Phụ đề thành công (tùy chọn Xuất Video đang tắt).';
      setCancelNotice(
        exportedAudioFallbackNote ? `${baseMsg} ${exportedAudioFallbackNote}` : baseMsg
      );
      if (exportRunIdRef.current === myRunId) setIsRendering(false);
      return;
    }

    setProgress(4);

    const totalVariants = Math.max(1, Math.min(50, batchVariantCount));
    const generatedList: Array<{ name: string; url: string; localPath?: string; qualitySummary?: string }> = [];

    // PATH 1: Direct Lossless Native Stream Copy (Remux) ONLY when exporting a single unmodified uploaded video clip
    // whose native resolution already meets or exceeds the target export resolution and bitrateMode is 'recommended'.
    const streamCopyCheck = canUseDirectStreamCopyForExport(clips, fastCopyMode);
    const primaryExactW = streamCopyCheck.primaryClip?.mediaWidth || detectedNativeW;
    const primaryExactH = streamCopyCheck.primaryClip?.mediaHeight || detectedNativeH;
    const primaryBytes =
      streamCopyCheck.primaryClip?.fileSizeBytes ||
      (streamCopyCheck.primaryClip?.mediaUrl
        ? mediaSizeMap[streamCopyCheck.primaryClip.mediaUrl] || 0
        : 0);
    const primaryBitrateBps =
      primaryBytes > 0 && totalDuration > 0 ? (primaryBytes * 8) / totalDuration : 0;
    const primaryMeetsTargetRes =
      Boolean(streamCopyCheck.primaryClip) &&
      primaryExactW === targetExportW &&
      primaryExactH === targetExportH &&
      primaryBitrateBps >= exportSpec.videoBitsPerSecond * 0.75;

    if (
      isAuthenticated &&
      totalVariants === 1 &&
      fastCopyMode &&
      bitrateMode === 'recommended' &&
      format === 'mp4' &&
      streamCopyCheck.eligible &&
      primaryMeetsTargetRes &&
      streamCopyCheck.primaryClip?.mediaUrl
    ) {
      try {
        const primaryClip = streamCopyCheck.primaryClip;
        const checkpoints = [18, 42, 68, 88, 96];
        for (const pt of checkpoints) {
          if (abortExportRef.current) {
            setIsRendering(false);
            setProgress(0);
            return;
          }
          setProgress(pt);
          await new Promise((r) => setTimeout(r, 70));
        }
        if (abortExportRef.current) {
          setIsRendering(false);
          setProgress(0);
          return;
        }

        if (!primaryClip.mediaUrl) {
          throw new Error('Primary clip has no media URL');
        }
        const resp = await fetch(primaryClip.mediaUrl);
        if (abortExportRef.current) {
          setIsRendering(false);
          setProgress(0);
          return;
        }
        const sourceBlob = await resp.blob();
        if (abortExportRef.current) {
          setIsRendering(false);
          setProgress(0);
          return;
        }

        const outName = `${safeFileBaseTitle}_${resolution}_${exportSpec.fps}fps.mp4`;
        const outUrl = URL.createObjectURL(sourceBlob);
        activeObjectUrlsRef.current.add(outUrl);
        const actualMb = Math.max(0.05, sourceBlob.size / (1024 * 1024)).toFixed(2);
        const nativeW = primaryClip.mediaWidth || targetExportW;
        const nativeH = primaryClip.mediaHeight || targetExportH;

        const savedLocalPath = await saveExportedBlobToDestination(
          sourceBlob,
          outUrl,
          outName,
          totalVariants === 1
        );

        generatedList.push({
          name: outName,
          url: outUrl,
          localPath: savedLocalPath,
          qualitySummary: `${nativeW}×${nativeH} Full HD · ${exportSpec.fps} FPS · ${primaryClip.duration.toFixed(1)}s · ${actualMb} MB`,
        });

        setExportedFiles(generatedList);
        setProgress(100);
        setIsRendering(false);
        return;
      } catch {
        // Fall through to Path 2 if fetch fails
      }
    }

    // PATH 2: Native Server-Side FFmpeg Multi-Track & Overlay Engine (/api/export-video)
    // Encodes at true CapCut Studio High Profile (H.264 High + 48kHz Stereo AAC + +faststart)
    // with continuous audio across all clips (even if Clip 2 has no audio) and never runs twice!
    // Only used when the server reproduces the project exactly; anything richer is rendered by PATH 3.
    const serverEligibility = checkServerExportEligibility(clips, {
      trackHidden,
      trackMuted,
      globalAdjustments,
      blurredPadding916,
      colorSpace,
    });
    if (!serverEligibility.eligible) {
      console.info('[Export] Using browser renderer instead of server FFmpeg:', serverEligibility);
    }
    let serverFfmpegAvailable = false;
    const ffmpegNowMs = Date.now();
    const isFfmpegStatusStale =
      serverFfmpegCheckRef.current.status === 'unknown' ||
      (serverFfmpegCheckRef.current.status === 'unavailable' &&
        ffmpegNowMs - serverFfmpegCheckRef.current.checkedAt >= 20000);
    if (isStaticBrowserDeployment()) {
      serverFfmpegCheckRef.current = { status: 'unavailable', checkedAt: ffmpegNowMs };
    } else if (serverFfmpegCheckRef.current.status === 'available') {
      serverFfmpegAvailable = true;
    }
    if (serverEligibility.eligible && format !== 'gif' && !isStaticBrowserDeployment() && isFfmpegStatusStale) {
      try {
        const healthCtrl = new AbortController();
        const healthTimer = window.setTimeout(() => healthCtrl.abort(), 900);
        const healthResp = await fetch('/api/health', { signal: healthCtrl.signal });
        window.clearTimeout(healthTimer);
        const ct = healthResp.headers.get('content-type') || '';
        if (healthResp.ok && ct.includes('application/json')) {
          const healthData = (await healthResp.json()) as {
            ok?: boolean;
            ffmpegAvailable?: boolean;
            endpoints?: { exportVideo?: string };
          };
          serverFfmpegAvailable = Boolean(
            healthData?.ok && healthData?.ffmpegAvailable && healthData?.endpoints?.exportVideo
          );
          serverFfmpegCheckRef.current = {
            status: serverFfmpegAvailable ? 'available' : 'unavailable',
            checkedAt: Date.now(),
          };
        } else {
          serverFfmpegCheckRef.current = { status: 'unavailable', checkedAt: Date.now() };
        }
      } catch {
        serverFfmpegAvailable = false;
        serverFfmpegCheckRef.current = { status: 'unavailable', checkedAt: Date.now() };
      }
    }

    if (serverFfmpegAvailable && serverEligibility.eligible && format !== 'gif') {
      try {
        let path2VariantClips = [...clips];
        for (let vIdx = 1; vIdx <= totalVariants; vIdx++) {
          if (abortExportRef.current) break;
          if (vIdx > 1) {
            const curSeqLen = collectSequentialExportVideoClips(path2VariantClips).length;
            path2VariantClips = shuffleVideoClipsInRange(
              path2VariantClips,
              1,
              Math.max(1, curSeqLen),
              Math.random
            );
            onShuffleBeforeVariantExport?.();
          }
          const path2V1Clips = collectSequentialExportVideoClips(path2VariantClips).filter((c) =>
            Boolean(c.mediaUrl)
          );

          setProgress(10);

          // 1. Collect unique mediaUrl blobs from all sequential video and audio clips
          const urlToIndex = new Map<string, number>();
          const mediaBlobs: Blob[] = [];
          const mediaMetaList: Array<{
            index: number;
            byteOffset: number;
            byteLength: number;
            ext: string;
          }> = [];
          let runningByteOffset = 0;

          const registerMediaUrl = async (url: string, nameHint: string): Promise<number> => {
            const existing = urlToIndex.get(url);
            if (existing !== undefined) return existing;
            const resp = await fetch(url);
            const blob = await resp.blob();
            const idx = mediaBlobs.length;
            urlToIndex.set(url, idx);
            mediaBlobs.push(blob);
            const extMatch = nameHint.match(/\.([a-z0-9]+)$/i);
            const ext = extMatch ? extMatch[1].toLowerCase() : 'mp4';
            mediaMetaList.push({
              index: idx,
              byteOffset: runningByteOffset,
              byteLength: blob.size,
              ext,
            });
            runningByteOffset += blob.size;
            return idx;
          };

          const videoSegmentsMeta: any[] = [];
          let exactOutDurationSec = 0;
          for (const vClip of path2V1Clips) {
            if (abortExportRef.current) break;
            if (!vClip.mediaUrl) continue;
            const mIdx = await registerMediaUrl(vClip.mediaUrl, vClip.name);
            videoSegmentsMeta.push({
              mediaIndex: mIdx,
              startTime: vClip.startTime,
              duration: vClip.duration,
              sourceIn: vClip.sourceIn || 0,
              speed: vClip.speed || 1.0,
              volume: vClip.volume ?? 100,
              muted: Boolean(vClip.muted || trackMuted[vClip.trackIndex]),
              flipH: Boolean(vClip.flipH),
              flipV: Boolean(vClip.flipV),
              brightness: vClip.brightness || 0,
              contrast: vClip.contrast || 0,
              saturation: vClip.saturation || 0,
              scale: vClip.scale ?? 100,
              posX: vClip.posX || 0,
              posY: vClip.posY || 0,
              rotation: vClip.rotation || 0,
              opacity: vClip.opacity ?? 100,
              cropLeft: vClip.cropLeft || 0,
              cropTop: vClip.cropTop || 0,
              cropRight: vClip.cropRight || 0,
              cropBottom: vClip.cropBottom || 0,
              transitionType: vClip.transitionType || 'none',
              transitionDuration: vClip.transitionDuration || 0.5,
            });
            exactOutDurationSec += vClip.duration;
          }

          const v1IdSet = new Set(path2V1Clips.map((c) => c.id));
          const audioSegmentsMeta: any[] = [];
          const activeAudioClips = clips.filter(
            (c) =>
              !c.disabled &&
              !trackMuted[c.trackIndex] &&
              Boolean(c.mediaUrl) &&
              !v1IdSet.has(c.id) &&
              (c.trackIndex === 1 ||
                isAudioTimelineClip(c) ||
                (c.trackIndex >= 3 &&
                  !c.subtitleText &&
                  !c.stickerEmoji &&
                  !isImageMediaClip(c) &&
                  !c.name.startsWith('Adjustment:')))
          );
          for (const aClip of activeAudioClips) {
            if (abortExportRef.current) break;
            if (!aClip.mediaUrl) continue;
            const mIdx = await registerMediaUrl(aClip.mediaUrl, aClip.name);
            audioSegmentsMeta.push({
              mediaIndex: mIdx,
              startTime: aClip.startTime,
              duration: aClip.duration,
              sourceIn: aClip.sourceIn || 0,
              volume: aClip.volume ?? 100,
              muted: Boolean(aClip.muted),
              eqLowDb: aClip.eqLowDb || 0,
              eqMidDb: aClip.eqMidDb || 0,
              eqHighDb: aClip.eqHighDb || 0,
            });
          }

          if (abortExportRef.current) break;
          setProgress(24);

          // 2. Render only genuine stickers / world flags / text / subtitle overlay clips to cropped animated sprite strips
          const overlayClips = clips.filter(
            (c) =>
              !c.disabled &&
              !trackHidden[c.trackIndex] &&
              (Boolean(c.subtitleText) || Boolean(c.stickerEmoji))
          );
          await ensureStudioFontsLoaded(
            overlayClips.map((c) => c.fontFamily || '').filter(Boolean)
          );
          const overlaysMeta: Array<{
            pngBase64: string;
            startTime: number;
            endTime: number;
            x: number;
            y: number;
            frameWidth: number;
            frameHeight: number;
            frameCount: number;
          }> = [];

          const computeConcurrentStickerOffsetIdx = (list: TimelineClip[], target: TimelineClip): number => {
            if (!target.stickerEmoji || target.subtitleText) return 0;
            if ((target.posX ?? 0) !== 0 || (target.posY ?? 0) !== 0) return 0;
            const tStart = target.startTime;
            const tEnd = target.startTime + target.duration;
            let count = 0;
            for (const other of list) {
              if (other.id === target.id) break;
              if (!other.stickerEmoji || other.subtitleText) continue;
              if ((other.posX ?? 0) !== 0 || (other.posY ?? 0) !== 0) continue;
              const oStart = other.startTime;
              const oEnd = other.startTime + other.duration;
              if (oStart < tEnd && oEnd > tStart) count++;
            }
            return count;
          };
          for (const ovClip of overlayClips) {
            if (abortExportRef.current) break;
            const autoIdx = computeConcurrentStickerOffsetIdx(overlayClips, ovClip);
            const spriteData = await renderOverlayClipToSpriteData(
              ovClip,
              targetExportW,
              targetExportH,
              true,
              autoIdx
            );
            if (spriteData) {
              overlaysMeta.push({
                pngBase64: spriteData.pngBase64,
                startTime: ovClip.startTime,
                endTime: ovClip.startTime + ovClip.duration,
                x: spriteData.x,
                y: spriteData.y,
                frameWidth: spriteData.frameWidth,
                frameHeight: spriteData.frameHeight,
                frameCount: spriteData.frameCount,
              });
            }
          }

          const effectiveTimelineDurSec = Math.max(
            exactOutDurationSec,
            computeActiveTimelineDurationSec(clips, exactOutDurationSec)
          );
          if (!isAuthenticated && !abortExportRef.current) {
            const officialWmImg = await loadOfficialWatermarkImage();
            const wmH = Math.max(16, Math.round(Math.min(targetExportW, targetExportH) * 0.032));
            const wmAspect =
              officialWmImg && officialWmImg.naturalHeight > 0
                ? officialWmImg.naturalWidth / officialWmImg.naturalHeight
                : 5.76;
            const wmW = Math.max(64, Math.round(wmH * wmAspect));
            const wmPadX = Math.max(12, Math.round(targetExportW * 0.025));
            const wmPadY = Math.max(12, Math.round(targetExportH * 0.025));
            const shadowMargin = 4;
            const wmCanvas = document.createElement('canvas');
            wmCanvas.width = wmW + shadowMargin * 2;
            wmCanvas.height = wmH + shadowMargin * 2;
            const wmCtx = wmCanvas.getContext('2d');
            if (wmCtx) {
              drawOfficialGuestWatermark(wmCtx, targetExportW, targetExportH, officialWmImg, {
                x: shadowMargin,
                y: shadowMargin,
                wmW,
                wmH,
              });
              overlaysMeta.push({
                pngBase64: wmCanvas.toDataURL('image/png'),
                startTime: 0,
                endTime: Math.max(0.5, effectiveTimelineDurSec),
                x: Math.max(0, targetExportW - wmPadX - wmW - shadowMargin),
                y: Math.max(0, targetExportH - wmPadY - wmH - shadowMargin),
                frameWidth: wmCanvas.width,
                frameHeight: wmCanvas.height,
                frameCount: 1,
              });
            }
          }

          if (abortExportRef.current) break;
          setProgress(35);

          const colorSpaceMeta = resolveColorSpaceExportMetadata(colorSpace);

          // 3. Build binary payload: [4-byte uint32 metaLen][UTF-8 JSON meta][mediaBlobs...]
          const buildExportPayload = (includeOverlays: boolean) => {
            const metaObj = {
              width: targetExportW,
              height: targetExportH,
              respectNativeResolution: false,
              fps: exportSpec.fps,
              format,
              codec,
              preferGpuEncoder: true,
              isAuthenticated: Boolean(isAuthenticated),
              colorSpace: colorSpaceMeta.label,
              colorMetadata: colorSpaceMeta.ffmpeg,
              crf: crfValue,
              bitrateMode,
              targetBitrateMbps: realisticEstimate.effectiveBitrateMbps,
              videoBitsPerSecond: exportSpec.videoBitsPerSecond,
              totalDurationSec: effectiveTimelineDurSec,
              mediaFiles: mediaMetaList,
              videoSegments: videoSegmentsMeta,
              audioSegments: audioSegmentsMeta,
              overlays: includeOverlays ? overlaysMeta : [],
            };
            const metaBytes = new TextEncoder().encode(JSON.stringify(metaObj));
            const lenBuf = new ArrayBuffer(4);
            new DataView(lenBuf).setUint32(0, metaBytes.byteLength, false);
            return new Blob([lenBuf, metaBytes, ...mediaBlobs], {
              type: 'application/octet-stream',
            });
          };

          const abortCtrl = new AbortController();
          abortControllerRef.current = abortCtrl;
          setProgress(25);

          // Step A: Start async FFmpeg job on server (returns immediately in <300ms, never hits Cloud Run 60s timeout!)
          const startResp = await fetch('/api/export-video?async=1', {
            method: 'POST',
            headers: { 'Content-Type': 'application/octet-stream' },
            body: buildExportPayload(true),
            signal: abortCtrl.signal,
          });

          if (!startResp.ok) {
            let serverErrDetail = `status ${startResp.status}`;
            try {
              const errJson = (await startResp.json()) as { error?: string };
              if (errJson?.error) serverErrDetail = errJson.error;
            } catch {
              // Ignore non-JSON error body
            }
            throw new Error(`Server FFmpeg export (${serverErrDetail})`);
          }

          const startData = (await startResp.json()) as {
            jobId: string;
            status: string;
            totalDurationSec: number;
          };
          const jobId = startData.jobId;
          activeJobIdRef.current = jobId;

          // Step B: Poll live FFmpeg encoding progress every 750ms (keeps Cloud Run CPU active indefinitely)
          interface FfmpegJobStatus {
            status: 'processing' | 'done' | 'error' | 'cancelled';
            progressPct: number;
            encodedSec: number;
            totalSec: number;
            fileSize: number;
            resolution: string;
            bitrateMbps: string;
            encoderUsed?: string;
            mimeType: string;
            error: string | null;
          }
          let finalStatus: FfmpegJobStatus | null = null;

          while (!abortExportRef.current) {
            await new Promise((r) => setTimeout(r, 750));
            if (abortExportRef.current) break;

            const statusResp = await fetch(`/api/export-video/status/${jobId}`, {
              signal: abortCtrl.signal,
            });
            if (!statusResp.ok) {
              throw new Error(`Export status check failed (${statusResp.status})`);
            }
            const statusJson = (await statusResp.json()) as FfmpegJobStatus;
            const mappedProgress = Math.min(
              95,
              Math.max(26, Math.round(25 + (statusJson.progressPct || 0) * 0.7))
            );
            setProgress(mappedProgress);

            if (statusJson.status === 'done') {
              finalStatus = statusJson;
              break;
            }
            if (statusJson.status === 'error') {
              throw new Error(statusJson.error || 'FFmpeg encode error');
            }
            if (statusJson.status === 'cancelled') {
              break;
            }
          }

          if (abortExportRef.current || !finalStatus) break;

          // Step C: Download the finished video in 16 MB chunks (safely below Cloud Run 32 MB response limit)
          const totalBytes = Math.max(1, finalStatus.fileSize);
          const chunkSize = 16 * 1024 * 1024;
          const downloadedChunks: Blob[] = [];
          let offset = 0;

          while (offset < totalBytes && !abortExportRef.current) {
            const chunkResp = await fetch(
              `/api/export-video/chunk/${jobId}?offset=${offset}&length=${chunkSize}`,
              { signal: abortCtrl.signal }
            );
            if (!chunkResp.ok) {
              throw new Error(`Chunk download failed (${chunkResp.status})`);
            }
            const chunkBlob = await chunkResp.blob();
            if (chunkBlob.size <= 0) break;
            downloadedChunks.push(chunkBlob);
            offset += chunkBlob.size;
            const dlRatio = Math.min(1, offset / totalBytes);
            setProgress(Math.min(99, Math.round(95 + dlRatio * 4)));
          }

          activeJobIdRef.current = null;
          abortControllerRef.current = null;
          if (abortExportRef.current) break;

          const outBlob = new Blob(downloadedChunks, {
            type: finalStatus.mimeType || 'video/mp4',
          });

          const ext = format === 'mov' ? 'mov' : format === 'webm' ? 'webm' : 'mp4';
          const suffix = totalVariants > 1 ? `_Var${String(vIdx).padStart(2, '0')}` : '';
          const outName = `${safeFileBaseTitle}${suffix}_${resolution}_${exportSpec.fps}fps.${ext}`;
          const outUrl = URL.createObjectURL(outBlob);
          activeObjectUrlsRef.current.add(outUrl);
          const actualMb = Math.max(0.05, outBlob.size / (1024 * 1024)).toFixed(2);
          const actualMbps = Math.max(
            0.2,
            (outBlob.size * 8) / Math.max(0.5, exactOutDurationSec) / 1_000_000
          ).toFixed(1);

          const finalResLabel =
            finalStatus.resolution || `${targetExportW}×${targetExportH}`;
          const encoderBadge = finalStatus.encoderUsed ? ` · ${finalStatus.encoderUsed}` : '';

          const savedLocalPath = await saveExportedBlobToDestination(
            outBlob,
            outUrl,
            outName,
            totalVariants === 1 && vIdx === 1
          );

          generatedList.push({
            name: outName,
            url: outUrl,
            localPath: savedLocalPath,
            qualitySummary: `${finalResLabel} · ${exportSpec.fps} FPS · ${actualMbps} Mbps · ${exactOutDurationSec.toFixed(1)}s · ${actualMb} MB${encoderBadge}`,
          });
        }

        if (!abortExportRef.current && generatedList.length > 0) {
          setExportedFiles(generatedList);
          setProgress(100);
          setIsRendering(false);
          return;
        }
        if (abortExportRef.current) {
          setIsRendering(false);
          setProgress(0);
          return;
        }
      } catch {
        if (abortExportRef.current) {
          setIsRendering(false);
          setProgress(0);
          return;
        }
        // Automatically fall through to PATH 3 (Dedicated Offscreen High-Bitrate Browser Export Engine)
      }
    }

    // PATH 3: CapCut-Grade Dedicated Offscreen High-Resolution & High-Bitrate Browser Export Engine
    // Runs 100% serverless on Netlify / Vercel / Static Hosting or when FFmpeg is not installed locally.
    // Renders onto a dedicated offscreen canvas locked to exact targetExportW x targetExportH (1080p, 2K, 4K)
    // at full studio bitrate (20-85 Mbps) and 48kHz stereo WebAudio mix without React re-render lag.
    const stopAudioKeepAlive = webAudioEngine.startExportAudioKeepAlive();
    stopAudioKeepAliveRef.current = stopAudioKeepAlive;

    // Maintain exact user-selected resolution locked to even dimensions required by video encoders
    const renderExportW = Math.max(2, Math.round(targetExportW / 2) * 2);
    const renderExportH = Math.max(2, Math.round(targetExportH / 2) * 2);

    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = renderExportW;
    exportCanvas.height = renderExportH;
    const expCtx = exportCanvas.getContext('2d', { alpha: false });

    const AudioCtxClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    const exportAudioCtx = AudioCtxClass ? new AudioCtxClass({ sampleRate: 48000 }) : null;
    const exportAudioDest = exportAudioCtx ? exportAudioCtx.createMediaStreamDestination() : null;
    if (exportAudioCtx && exportAudioCtx.state === 'suspended') {
      await exportAudioCtx.resume().catch(() => {});
    }

    // Preload dedicated <video> elements for each active video clip and <audio> elements for external audio tracks
    const preloadedVideos = new Map<
      string,
      {
        el: HTMLVideoElement;
        gainNode: GainNode | null;
        img?: HTMLImageElement;
        mp4Decoder?: Mp4DemuxVideoDecoder | null;
        activeFrame?: VideoFrame | null;
        activeBitmap?: ImageBitmap | null;
        activeCutoutCanvas?: HTMLCanvasElement | null;
        cutoutBufferCanvas?: HTMLCanvasElement | null;
      }
    >();
    const preloadedAudios = new Map<
      string,
      { el: HTMLAudioElement; gainNode: GainNode | null }
    >();
    let slowMoTrail: { clipId: string; canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null = null;

    const cleanupPreloadedMedia = () => {
      if (slowMoTrail) {
        try {
          slowMoTrail.canvas.width = 1;
          slowMoTrail.canvas.height = 1;
        } catch {}
        slowMoTrail = null;
      }
      preloadedVideos.forEach((entry) => {
        try {
          if (entry.activeFrame) {
            entry.activeFrame.close();
            entry.activeFrame = null;
          }
          if (entry.activeBitmap) {
            entry.activeBitmap.close();
            entry.activeBitmap = null;
          }
          if (entry.mp4Decoder) {
            entry.mp4Decoder.close();
            entry.mp4Decoder = null;
          }
          entry.el.pause();
          entry.el.removeAttribute('src');
          entry.el.load();
          if (entry.el.parentNode) {
            entry.el.parentNode.removeChild(entry.el);
          }
        } catch {
          // Ignore
        }
      });
      preloadedVideos.clear();
      preloadedAudios.forEach(({ el }) => {
        try {
          el.pause();
          el.removeAttribute('src');
          el.load();
        } catch {
          // Ignore
        }
      });
      preloadedAudios.clear();
      if (exportAudioCtx && exportAudioCtx.state !== 'closed') {
        exportAudioCtx.close().catch(() => {});
      }
      if (exportAudioDest) {
        try {
          exportAudioDest.stream.getTracks().forEach((t) => t.stop());
        } catch {
          // Ignore
        }
      }
      if (exportCanvas.parentNode) {
        exportCanvas.parentNode.removeChild(exportCanvas);
      }
    };

    try {
      setProgress(10);

      const v1PreloadIdSet = new Set(activeV1Clips.map((c) => c.id));
      let activePipClips = clips
        .filter(
          (c) =>
            !c.disabled &&
            !v1PreloadIdSet.has(c.id) &&
            !trackHidden[c.trackIndex] &&
            c.trackIndex >= 3 &&
            Boolean(c.mediaUrl) &&
            !c.subtitleText &&
            !c.stickerEmoji &&
            !c.name.startsWith('Adjustment:') &&
            !isAudioTimelineClip(c) &&
            !/\.(mp3|wav|m4a|aac|ogg|opus)$/i.test(c.filePath || c.name || '')
        )
        .sort((a, b) => a.trackIndex - b.trackIndex);

      const clipsToPreloadVideo = [...activeV1Clips, ...activePipClips];
      for (const vClip of clipsToPreloadVideo) {
        if (abortExportRef.current) break;
        if (!vClip.mediaUrl || preloadedVideos.has(vClip.id)) continue;

        const isImage =
          isImageMediaClip(vClip) ||
          Boolean(vClip.mediaUrl.startsWith('data:image')) ||
          /\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(vClip.name || '');

        if (isImage) {
          const img = new Image();
          if (!vClip.mediaUrl.startsWith('data:')) {
            img.crossOrigin = 'anonymous';
          }
          img.src = vClip.mediaUrl;
          await new Promise<void>((resolve) => {
            let done = false;
            const finish = () => {
              if (done) return;
              done = true;
              img.removeEventListener('load', finish);
              img.removeEventListener('error', finish);
              resolve();
            };
            img.addEventListener('load', finish, { once: true });
            img.addEventListener('error', finish, { once: true });
            if (img.complete) finish();
            window.setTimeout(finish, 1000);
          });
          const dummyVid = document.createElement('video');
          preloadedVideos.set(vClip.id, { el: dummyVid, gainNode: null, img });
          continue;
        }

        // Try initializing WebCodecs MP4Box VideoDecoder (Cách 1) for MP4 clips
        let mp4Decoder: Mp4DemuxVideoDecoder | null = null;
        try {
          mp4Decoder = await Mp4DemuxVideoDecoder.create(vClip.mediaUrl);
        } catch {
          mp4Decoder = null;
        }

        // Dedicated <video> fallback (Cách 2): keep minimally visible above backdrop to avoid Blink occlusion freeze
        const vid = document.createElement('video');
        vid.playsInline = true;
        vid.preload = 'auto';
        vid.muted = true;
        vid.volume = 0;
        vid.style.position = 'fixed';
        vid.style.top = '0px';
        vid.style.left = '0px';
        vid.style.width = '16px';
        vid.style.height = '16px';
        vid.style.opacity = '0.004';
        vid.style.pointerEvents = 'none';
        vid.style.zIndex = '44';
        document.body.appendChild(vid);

        if (!vClip.mediaUrl.startsWith('blob:') && !vClip.mediaUrl.startsWith('data:')) {
          vid.crossOrigin = 'anonymous';
        }
        vid.src = vClip.mediaUrl;
        vid.load();
        await new Promise<void>((resolve) => {
          let done = false;
          const finish = () => {
            if (done) return;
            done = true;
            vid.removeEventListener('canplay', finish);
            vid.removeEventListener('loadeddata', finish);
            vid.removeEventListener('error', finish);
            resolve();
          };
          vid.addEventListener('canplay', finish, { once: true });
          vid.addEventListener('loadeddata', finish, { once: true });
          vid.addEventListener('error', finish, { once: true });
          window.setTimeout(finish, 1500);
        });
        let gainNode: GainNode | null = null;
        if (exportAudioCtx && exportAudioDest) {
          try {
            const srcNode = exportAudioCtx.createMediaElementSource(vid);
            gainNode = exportAudioCtx.createGain();
            gainNode.gain.value =
              vClip.muted || trackMuted[vClip.trackIndex]
                ? 0
                : Math.max(0, Math.min(2, (vClip.volume ?? 100) / 100));
            connectAudioDspChain(exportAudioCtx, srcNode, gainNode, {
              noiseReduction: vClip.noiseReduction,
              enhanceVoice: vClip.enhanceVoice,
              loudnessNormalize: vClip.loudnessNormalize || vClip.normalizeLoudness,
              loudnessTargetLufs: vClip.loudnessTargetLufs,
              eqLowDb: vClip.eqLowDb,
              eqMidDb: vClip.eqMidDb,
              eqHighDb: vClip.eqHighDb,
              vocalIsolation: vClip.vocalIsolation,
              voiceEffect: vClip.voiceEffect,
              voiceChanger: vClip.voiceChanger,
            });
            gainNode.connect(exportAudioDest);
          } catch {
            gainNode = null;
          }
        }
        preloadedVideos.set(vClip.id, { el: vid, gainNode, mp4Decoder });
      }

      const v1IdSet = new Set(activeV1Clips.map((c) => c.id));
      let activeAudioClips = clips.filter(
        (c) =>
          !c.disabled &&
          !trackMuted[c.trackIndex] &&
          Boolean(c.mediaUrl) &&
          !v1IdSet.has(c.id) &&
          (c.trackIndex === 1 ||
            isAudioTimelineClip(c) ||
            (c.trackIndex >= 3 &&
              !c.subtitleText &&
              !c.stickerEmoji &&
              !isImageMediaClip(c) &&
              !c.name.startsWith('Adjustment:')))
      );

      for (const aClip of activeAudioClips) {
        if (abortExportRef.current) break;
        if (!aClip.mediaUrl || preloadedAudios.has(aClip.id)) continue;
        const aud = document.createElement('audio');
        aud.preload = 'auto';
        aud.muted = false;
        aud.volume = 1.0;
        if (!aClip.mediaUrl.startsWith('blob:') && !aClip.mediaUrl.startsWith('data:')) {
          aud.crossOrigin = 'anonymous';
        }
        aud.src = aClip.mediaUrl;
        aud.load();
        await new Promise<void>((resolve) => {
          let done = false;
          const finish = () => {
            if (done) return;
            done = true;
            resolve();
          };
          aud.addEventListener('canplay', finish, { once: true });
          aud.addEventListener('loadeddata', finish, { once: true });
          aud.addEventListener('error', finish, { once: true });
          window.setTimeout(finish, 1000);
        });
        let gainNode: GainNode | null = null;
        if (exportAudioCtx && exportAudioDest) {
          try {
            const srcNode = exportAudioCtx.createMediaElementSource(aud);
            gainNode = exportAudioCtx.createGain();
            gainNode.gain.value = aClip.muted ? 0 : Math.max(0, Math.min(2, (aClip.volume ?? 100) / 100));
            connectAudioDspChain(exportAudioCtx, srcNode, gainNode, {
              noiseReduction: aClip.noiseReduction,
              enhanceVoice: aClip.enhanceVoice,
              loudnessNormalize: aClip.loudnessNormalize || aClip.normalizeLoudness,
              loudnessTargetLufs: aClip.loudnessTargetLufs,
              eqLowDb: aClip.eqLowDb,
              eqMidDb: aClip.eqMidDb,
              eqHighDb: aClip.eqHighDb,
              vocalIsolation: aClip.vocalIsolation,
              voiceEffect: aClip.voiceEffect,
              voiceChanger: aClip.voiceChanger,
            });
            gainNode.connect(exportAudioDest);
          } catch {
            gainNode = null;
          }
        }
        preloadedAudios.set(aClip.id, { el: aud, gainNode });
      }

      // Pre-render all text, subtitle, flag, and sticker overlay sprites at exact targetExportW x targetExportH
      if (clips.some((c) => Boolean(resolveGlTransitionShaderName(c.transitionType)))) {
        await ensureGlTransitionsLoaded();
      }
      const overlayClips = clips.filter(
        (c) => !c.disabled && !trackHidden[c.trackIndex] && (Boolean(c.subtitleText) || Boolean(c.stickerEmoji))
      );
      await ensureStudioFontsLoaded(
        overlayClips.map((c) => c.fontFamily || '').filter(Boolean)
      );
      const guestWatermarkImg = !isAuthenticated ? await loadOfficialWatermarkImage() : null;
      let cachedBakedWatermark: { w: number; h: number; baked: { canvas: HTMLCanvasElement; x: number; y: number } | null } | null = null;
      const renderedOverlays: Array<{
        clip: TimelineClip;
        img: HTMLImageElement;
        x: number;
        y: number;
        frameWidth: number;
        frameHeight: number;
        frameCount: number;
      }> = [];

      const computeBrowserStickerOffsetIdx = (list: TimelineClip[], target: TimelineClip): number => {
        if (!target.stickerEmoji || target.subtitleText) return 0;
        if ((target.posX ?? 0) !== 0 || (target.posY ?? 0) !== 0) return 0;
        const tStart = target.startTime;
        const tEnd = target.startTime + target.duration;
        let count = 0;
        for (const other of list) {
          if (other.id === target.id) break;
          if (!other.stickerEmoji || other.subtitleText) continue;
          if ((other.posX ?? 0) !== 0 || (other.posY ?? 0) !== 0) continue;
          if (other.startTime < tEnd && other.startTime + other.duration > tStart) count++;
        }
        return count;
      };
      for (const ovClip of overlayClips) {
        if (abortExportRef.current) break;
        const autoIdx = computeBrowserStickerOffsetIdx(overlayClips, ovClip);
        const sprite = await renderOverlayClipToSpriteData(
          ovClip,
          renderExportW,
          renderExportH,
          false,
          autoIdx
        );
        if (sprite) {
          const img = await new Promise<HTMLImageElement | null>((resolve) => {
            const i = new Image();
            i.onload = () => resolve(i);
            i.onerror = () => resolve(null);
            i.src = sprite.pngBase64;
          });
          if (img) {
            renderedOverlays.push({
              clip: ovClip,
              img,
              x: sprite.x,
              y: sprite.y,
              frameWidth: sprite.frameWidth,
              frameHeight: sprite.frameHeight,
              frameCount: sprite.frameCount,
            });
          }
        }
      }

      await preloadVfx3dClips(clips, 'export', renderExportW, renderExportH);
      setProgress(18);

      let activeVariantClipsForDraw = clips;
      let activeVariantV1ForDraw = activeV1Clips;
      const tkhdScratchCanvases: Record<'prev' | 'main' | 'pip', HTMLCanvasElement | null> = {
        prev: null,
        main: null,
        pip: null,
      };
      const orientRawVideoFrameToUpright = (
        slot: 'prev' | 'main' | 'pip',
        src: CanvasImageSource,
        rotDeg: number
      ): { source: CanvasImageSource; remainingRotDeg: number } => {
        const norm = ((Math.round(rotDeg) % 360) + 360) % 360;
        if (norm !== 90 && norm !== 180 && norm !== 270) {
          return { source: src, remainingRotDeg: rotDeg };
        }
        const dims = getDrawableDimensions(src, 0);
        const swap = norm === 90 || norm === 270;
        const outW = Math.max(2, Math.round(swap ? dims.h : dims.w));
        const outH = Math.max(2, Math.round(swap ? dims.w : dims.h));
        let cvs = tkhdScratchCanvases[slot];
        if (!cvs) {
          cvs = document.createElement('canvas');
          tkhdScratchCanvases[slot] = cvs;
        }
        if (cvs.width !== outW) cvs.width = outW;
        if (cvs.height !== outH) cvs.height = outH;
        const sCtx = cvs.getContext('2d');
        if (!sCtx) return { source: src, remainingRotDeg: rotDeg };
        sCtx.save();
        sCtx.clearRect(0, 0, outW, outH);
        sCtx.translate(outW / 2, outH / 2);
        sCtx.rotate((norm * Math.PI) / 180);
        sCtx.drawImage(src, -dims.w / 2, -dims.h / 2, dims.w, dims.h);
        sCtx.restore();
        return { source: cvs, remainingRotDeg: 0 };
      };

      const drawCompositeExportFrame = (timelineSec: number, frameIdx: number) => {
        if (!expCtx) return;
        const w = exportCanvas.width;
        const h = exportCanvas.height;
        const dpiScale = Math.max(0.5, Math.max(w, h) / 1920);
        expCtx.save();
        expCtx.imageSmoothingEnabled = true;
        expCtx.imageSmoothingQuality = 'high';
        expCtx.fillStyle = '#000000';
        expCtx.fillRect(0, 0, w, h);

        // Find active Track 3+ Effect, Filter, and Adjustment layers at timelineSec (honoring per-track hidden)
        const overlayEffectClip = activeVariantClipsForDraw.find(
          (c) =>
            !c.disabled &&
            !trackHidden[c.trackIndex] &&
            c.trackIndex >= 3 &&
            timelineSec >= c.startTime &&
            timelineSec <= c.startTime + c.duration &&
            c.visualEffect &&
            c.visualEffect !== 'none'
        );
        const overlayFilterClip = activeVariantClipsForDraw.find(
          (c) =>
            !c.disabled &&
            !trackHidden[c.trackIndex] &&
            c.trackIndex >= 3 &&
            timelineSec >= c.startTime &&
            timelineSec <= c.startTime + c.duration &&
            c.filterPreset &&
            c.filterPreset !== 'none'
        );
        const track3AdjustClip = findActiveAdjustmentLayerClip(activeVariantClipsForDraw, timelineSec, trackHidden);

        // Find active video clip and preceding clip at timelineSec using exact same boundary logic as seek loop
        const { activeClip, prevClip } = resolveExportActiveClipAtTime(
          activeVariantV1ForDraw,
          timelineSec
        );

        if (activeClip && !trackHidden[activeClip.trackIndex]) {
          const entry = preloadedVideos.get(activeClip.id);
          const vid = entry?.el;
          const img = entry?.img;
          const prevEntry = prevClip ? preloadedVideos.get(prevClip.id) : undefined;
          const prevVid = prevEntry?.el;
          const prevImg = prevEntry?.img;

          const effectiveVisualEffect =
            overlayEffectClip?.visualEffect ||
            (activeClip.visualEffect && activeClip.visualEffect !== 'none' ? activeClip.visualEffect : 'none');
          const effectiveFilterPreset =
            overlayFilterClip?.filterPreset ||
            (activeClip.filterPreset && activeClip.filterPreset !== 'none' ? activeClip.filterPreset : 'none');

          const clipElapsed = Math.max(0, timelineSec - activeClip.startTime);
          const transDur = activeClip.transitionDuration || 0.6;
          const tType = activeClip.transitionType || 'none';
          const isTransActive = tType !== 'none' && clipElapsed < transDur;
          const transProgress = isTransActive
            ? Math.max(0.05, Math.min(1, clipElapsed / Math.max(0.15, transDur)))
            : 1;

          const prevBmp = prevEntry?.activeBitmap;
          const prevVf = prevEntry?.activeFrame;

          const rawPrevDrawable: CanvasImageSource | null =
            prevVf
              ? prevVf
              : prevBmp
              ? prevBmp
              : prevVid && prevVid.readyState >= 2 && prevVid.videoWidth > 0 && prevVid.videoHeight > 0
              ? prevVid
              : prevImg && prevImg.naturalWidth > 0 && prevImg.naturalHeight > 0
              ? prevImg
              : null;
          const prevOrigExtraRot =
            prevVf && prevEntry?.mp4Decoder?.rotationDeg ? prevEntry.mp4Decoder.rotationDeg : 0;
          const prevOriented =
            rawPrevDrawable && prevOrigExtraRot !== 0
              ? orientRawVideoFrameToUpright('prev', rawPrevDrawable, prevOrigExtraRot)
              : { source: rawPrevDrawable, remainingRotDeg: prevOrigExtraRot };
          const prevDrawable = prevOriented.source;
          const pExtraRot = prevOriented.remainingRotDeg;

          const tState = isTransActive
            ? computeTransitionFrameState(tType, transProgress, w, h, timelineSec, Boolean(prevDrawable))
            : null;

          const glExpShader = isTransActive ? resolveGlTransitionShaderName(tType) : null;
          let usedGlExportTrans = false;

          const bmp = entry?.activeBitmap;
          const vf = entry?.activeFrame;

          const rawMainDrawable: CanvasImageSource | null =
            vf
              ? vf
              : bmp
              ? bmp
              : vid && vid.readyState >= 2 && vid.videoWidth > 0 && vid.videoHeight > 0
              ? vid
              : img && img.naturalWidth > 0 && img.naturalHeight > 0
              ? img
              : null;
          const mainOrigExtraRot =
            vf && entry?.mp4Decoder?.rotationDeg ? entry.mp4Decoder.rotationDeg : 0;
          const mainOriented =
            rawMainDrawable && mainOrigExtraRot !== 0
              ? orientRawVideoFrameToUpright('main', rawMainDrawable, mainOrigExtraRot)
              : { source: rawMainDrawable, remainingRotDeg: mainOrigExtraRot };
          const drawable = mainOriented.source;
          const extraRot = mainOriented.remainingRotDeg;

          const hasUnsupportedGlTransGeom = (c: TimelineClip | null | undefined): boolean => {
            if (!c) return false;
            if ((c.cropLeft || 0) > 0 || (c.cropTop || 0) > 0 || (c.cropRight || 0) > 0 || (c.cropBottom || 0) > 0) {
              return true;
            }
            if (c.maskType && c.maskType !== 'none') return true;
            if (c.uniformScale === false) {
              const baseS = c.scale ?? 100;
              if (Math.abs((c.scaleX ?? baseS) - (c.scaleY ?? baseS)) > 0.01) return true;
            }
            return false;
          };
          const glExpGeomCompatible =
            !hasUnsupportedGlTransGeom(activeClip) && !hasUnsupportedGlTransGeom(prevClip);

          if (isTransActive && drawable && glExpShader && glExpGeomCompatible) {
            const glTransInterp = interpolateClipAtPlayhead(activeClip, timelineSec);
            const prevGlInterp = prevClip
              ? interpolateClipAtPlayhead(
                  prevClip,
                  Math.max(prevClip.startTime, prevClip.startTime + prevClip.duration - 0.001)
                )
              : null;
            const prepareExportGlSource = (
              rawSrc: CanvasImageSource,
              clipForFx: TimelineClip,
              clipEntry: typeof entry,
              slotKey: 'main' | 'pip'
            ): CanvasImageSource => {
              const d = getDrawableDimensions(rawSrc, 0);
              let cur: CanvasImageSource =
                clipForFx.autoCutout && clipEntry?.activeCutoutCanvas
                  ? clipEntry.activeCutoutCanvas
                  : rawSrc;
              if (clipForFx.removeBg) {
                const ck = applyChromaKeyToOffscreenCanvas(
                  cur,
                  d.w,
                  d.h,
                  clipForFx.chromaColor || 'green',
                  clipForFx.chromaTolerance ?? 32,
                  clipForFx.chromaSmoothness ?? 16,
                  clipForFx.chromaSpill ?? 85,
                  slotKey
                );
                if (ck) cur = ck;
              }
              const graded = applySelectiveColorGradingToOffscreenCanvas(
                cur,
                d.w,
                d.h,
                clipForFx,
                track3AdjustClip
              );
              if (graded) cur = graded;
              const retouched = applyBeautyRetouchToOffscreenCanvas(cur, d.w, d.h, clipForFx);
              return retouched || cur;
            };
            const glPrevDrawable = prevDrawable && prevClip
              ? prepareExportGlSource(prevDrawable, prevClip, prevEntry, 'pip')
              : prevDrawable;
            const glCurDrawable = prepareExportGlSource(drawable, activeClip, entry, 'main');
            const toAnimTf = computeAnimationTransform(activeClip, timelineSec, clipElapsed, w, h);
            const toFxCam = computeVisualEffectCameraTransform(
              effectiveVisualEffect,
              timelineSec,
              clipElapsed,
              activeClip.duration,
              w,
              h
            );
            const toStabScale = computeStabilizeCropScale(activeClip.stabilizeLevel);
            const fromStabScale = prevClip ? computeStabilizeCropScale(prevClip.stabilizeLevel) : 1;
            const combinedExpFilter = buildClipCanvasFilterString(
              activeClip,
              globalAdjustments,
              track3AdjustClip,
              effectiveFilterPreset,
              effectiveVisualEffect
            );
            const prevExpFilter = prevClip
              ? buildClipCanvasFilterString(prevClip, globalAdjustments, track3AdjustClip)
              : '';
            const fromRot = prevClip
              ? (prevGlInterp?.rotation ?? prevClip.rotation ?? 0) + (prevClip.cropRotateDeg || 0) + pExtraRot
              : 0;
            const toRot =
              (glTransInterp.rotation ?? activeClip.rotation ?? 0) +
              (activeClip.cropRotateDeg || 0) +
              extraRot +
              toAnimTf.rotDeg;
            usedGlExportTrans = renderGlTransitionTo2dCanvas(
              expCtx,
              glExpShader,
              glPrevDrawable,
              glCurDrawable,
              transProgress,
              w,
              h,
              {
                fromFilterCss: prevExpFilter || undefined,
                toFilterCss: combinedExpFilter || undefined,
                softness: activeClip.transitionSoftness,
                directionDeg: activeClip.transitionDirectionDeg,
                fromRotationDeg: fromRot,
                toRotationDeg: toRot,
                ...(prevClip
                  ? {
                      fromScale: ((prevGlInterp?.scale ?? prevClip.scale ?? 100) / 100) * fromStabScale,
                      fromPosX: prevGlInterp?.posX ?? prevClip.posX ?? 0,
                      fromPosY: prevGlInterp?.posY ?? prevClip.posY ?? 0,
                      fromFlipH: Boolean(prevClip.flipH),
                      fromFlipV: Boolean(prevClip.flipV),
                      fromOpacity: (prevGlInterp?.opacity ?? prevClip.opacity ?? 100) / 100,
                    }
                  : {}),
                toScale: ((glTransInterp.scale ?? activeClip.scale ?? 100) / 100) * toAnimTf.scaleMult * toStabScale,
                toPosX: (glTransInterp.posX ?? activeClip.posX ?? 0) + ((toAnimTf.offsetX + toFxCam.offsetX) / Math.max(1, w)) * 1920,
                toPosY: (glTransInterp.posY ?? activeClip.posY ?? 0) + ((toAnimTf.offsetY + toFxCam.offsetY) / Math.max(1, h)) * 1080,
                toFlipH: Boolean(activeClip.flipH),
                toFlipV: Boolean(activeClip.flipV),
                toOpacity: ((glTransInterp.opacity ?? activeClip.opacity ?? 100) / 100) * toAnimTf.alphaMult,
              }
            );
          }

          if (!usedGlExportTrans && isTransActive && prevDrawable && prevClip && tState) {
            expCtx.save();
            const pFilterStr = buildClipCanvasFilterString(prevClip, globalAdjustments, track3AdjustClip);
            expCtx.filter = pFilterStr || 'none';
            expCtx.globalAlpha =
              Math.max(0, Math.min(1, (prevClip.opacity ?? 100) / 100)) * tState.outAlpha;

            const pPosXOffset = ((prevClip.posX || 0) / 1920) * w + tState.outOffsetX;
            const pPosYOffset = ((prevClip.posY || 0) / 1080) * h + tState.outOffsetY;
            expCtx.translate(w / 2 + pPosXOffset, h / 2 + pPosYOffset);

            const pTotalRotDeg =
              (prevClip.rotation || 0) + (prevClip.cropRotateDeg || 0) + pExtraRot + tState.outRotDeg;
            if (pTotalRotDeg !== 0) {
              expCtx.rotate((pTotalRotDeg * Math.PI) / 180);
            }

            const pRawScale = (prevClip.scale ?? 100) * tState.outScale;
            const pScaleXFactor =
              ((prevClip.uniformScale === false ? prevClip.scaleX ?? pRawScale : pRawScale) / 100) *
              (prevClip.flipH ? -1 : 1);
            const pScaleYFactor =
              ((prevClip.uniformScale === false ? prevClip.scaleY ?? pRawScale : pRawScale) / 100) *
              (prevClip.flipV ? -1 : 1);
            expCtx.scale(pScaleXFactor, pScaleYFactor);

            const pDims = getDrawableDimensions(prevDrawable, 0);
            const pDispRatio =
              pExtraRot === 90 || pExtraRot === 270 ? pDims.h / pDims.w : pDims.w / pDims.h;
            const cRatio = w / h;
            let pFitW = w;
            let pFitH = h;
            if (Math.abs(pDispRatio - cRatio) > 0.01) {
              if (pDispRatio > cRatio) {
                pFitW = w;
                pFitH = w / pDispRatio;
              } else {
                pFitH = h;
                pFitW = h * pDispRatio;
              }
            }
            const pDrawRawW = pExtraRot === 90 || pExtraRot === 270 ? pFitH : pFitW;
            const pDrawRawH = pExtraRot === 90 || pExtraRot === 270 ? pFitW : pFitH;

            const pCropLeftPct = Math.max(0, Math.min(85, prevClip.cropLeft || 0));
            const pCropTopPct = Math.max(0, Math.min(85, prevClip.cropTop || 0));
            const pCropRightPct = Math.max(0, Math.min(85, prevClip.cropRight || 0));
            const pCropBottomPct = Math.max(0, Math.min(85, prevClip.cropBottom || 0));
            if (pCropLeftPct > 0 || pCropTopPct > 0 || pCropRightPct > 0 || pCropBottomPct > 0) {
              const cropX = -pDrawRawW / 2 + (pCropLeftPct / 100) * pDrawRawW;
              const cropY = -pDrawRawH / 2 + (pCropTopPct / 100) * pDrawRawH;
              const cropW = Math.max(16, pDrawRawW * (1 - (pCropLeftPct + pCropRightPct) / 100));
              const cropH = Math.max(16, pDrawRawH * (1 - (pCropTopPct + pCropBottomPct) / 100));
              expCtx.beginPath();
              expCtx.rect(cropX, cropY, cropW, cropH);
              expCtx.clip();
            }

            expCtx.drawImage(prevDrawable, -pDrawRawW / 2, -pDrawRawH / 2, pDrawRawW, pDrawRawH);
            expCtx.restore();
          }

          if (!usedGlExportTrans && drawable) {
            const rawDims = getDrawableDimensions(drawable, 0);
            const dispRatio =
              extraRot === 90 || extraRot === 270 ? rawDims.h / rawDims.w : rawDims.w / rawDims.h;
            const canvasRatio = w / h;
            let fitW = w;
            let fitH = h;
            if (Math.abs(dispRatio - canvasRatio) > 0.01) {
              if (dispRatio > canvasRatio) {
                fitW = w;
                fitH = w / dispRatio;
              } else {
                fitH = h;
                fitW = h * dispRatio;
              }
            }
            const drawRawW = extraRot === 90 || extraRot === 270 ? fitH : fitW;
            const drawRawH = extraRot === 90 || extraRot === 270 ? fitW : fitH;

            const interp = interpolateClipAtPlayhead(activeClip, timelineSec);
            const combinedFilter = buildClipCanvasFilterString(
              activeClip,
              globalAdjustments,
              track3AdjustClip,
              effectiveFilterPreset,
              effectiveVisualEffect
            );

            // Blurred 9:16 padding or clip blurBg backdrop (aspect-ratio-preserving cover fit + rotation)
            if (blurredPadding916 || activeClip.blurBg) {
              expCtx.save();
              expCtx.filter = `${combinedFilter} blur(${Math.round(14 * dpiScale)}px) brightness(65%)`.trim();
              const coverScale = Math.max(
                (w * 1.12) / Math.max(1, fitW),
                (h * 1.12) / Math.max(1, fitH)
              );
              expCtx.translate(w / 2, h / 2);
              if (extraRot !== 0) {
                expCtx.rotate((extraRot * Math.PI) / 180);
              }
              expCtx.drawImage(
                drawable,
                -(drawRawW * coverScale) / 2,
                -(drawRawH * coverScale) / 2,
                drawRawW * coverScale,
                drawRawH * coverScale
              );
              expCtx.restore();
            }

            expCtx.save();
            expCtx.filter = combinedFilter || 'none';

            let transAlpha = tState ? tState.inAlpha : 1;
            let transOffsetX = tState ? tState.inOffsetX : 0;
            let transOffsetY = tState ? tState.inOffsetY : 0;
            let transScale = tState ? tState.inScale : 1;
            let animRotDeg = tState ? tState.inRotDeg : 0;
            if (tState && tState.clipMode !== 'none') {
              applyTransitionClipPath(expCtx, tState.clipMode, transProgress, w, h);
            }

            const animTf = computeAnimationTransform(activeClip, timelineSec, clipElapsed, w, h);
            transAlpha *= animTf.alphaMult;
            transOffsetX += animTf.offsetX;
            transOffsetY += animTf.offsetY;
            transScale *= animTf.scaleMult;
            animRotDeg += animTf.rotDeg;

            const fxCam = computeVisualEffectCameraTransform(
              effectiveVisualEffect,
              timelineSec,
              clipElapsed,
              activeClip.duration,
              w,
              h
            );
            transOffsetX += fxCam.offsetX;
            transOffsetY += fxCam.offsetY;
            transScale *= fxCam.scaleMult;

            expCtx.globalAlpha =
              Math.max(0, Math.min(1, (interp.opacity ?? activeClip.opacity ?? 100) / 100)) *
              transAlpha;
            const rawBlend = activeClip.blendMode || 'normal';
            expCtx.globalCompositeOperation = (
              rawBlend === 'normal' ? 'source-over' : rawBlend
            ) as GlobalCompositeOperation;

            const posXOffset = (((interp.posX ?? activeClip.posX) || 0) / 1920) * w + transOffsetX;
            const posYOffset = (((interp.posY ?? activeClip.posY) || 0) / 1080) * h + transOffsetY;
            expCtx.translate(w / 2 + posXOffset, h / 2 + posYOffset);

            const userRotDeg =
              ((interp.rotation ?? activeClip.rotation) || 0) +
              (activeClip.cropRotateDeg || 0) +
              animRotDeg;
            if (userRotDeg !== 0) {
              expCtx.rotate((userRotDeg * Math.PI) / 180);
            }

            const baseScale = interp.scale ?? activeClip.scale ?? 100;
            const motionScale = transScale * computeStabilizeCropScale(activeClip.stabilizeLevel);
            const flipScaleX =
              (activeClip.flipH ? -1 : 1) * ((activeClip.maskType || 'none') === 'mirror' ? -1 : 1);
            const flipScaleY = activeClip.flipV ? -1 : 1;
            const scaleXFactor =
              ((activeClip.uniformScale === false ? activeClip.scaleX ?? baseScale : baseScale) / 100) *
              motionScale;
            const scaleYFactor =
              ((activeClip.uniformScale === false ? activeClip.scaleY ?? baseScale : baseScale) / 100) *
              motionScale;
            expCtx.scale(scaleXFactor * animTf.scaleXMult, scaleYFactor * animTf.scaleYMult);

            // Apply spatial crop in displayed orientation before tkhd matrix rotation so 90/270deg phone footage crops on exact visible edges
            const cLeftPct = Math.max(0, Math.min(85, activeClip.cropLeft || 0));
            const cTopPct = Math.max(0, Math.min(85, activeClip.cropTop || 0));
            const cRightPct = Math.max(0, Math.min(85, activeClip.cropRight || 0));
            const cBottomPct = Math.max(0, Math.min(85, activeClip.cropBottom || 0));
            if (cLeftPct > 0 || cTopPct > 0 || cRightPct > 0 || cBottomPct > 0) {
              const cropX = -fitW / 2 + (cLeftPct / 100) * fitW;
              const cropY = -fitH / 2 + (cTopPct / 100) * fitH;
              const cropW = Math.max(16, fitW * (1 - (cLeftPct + cRightPct) / 100));
              const cropH = Math.max(16, fitH * (1 - (cTopPct + cBottomPct) / 100));
              expCtx.beginPath();
              expCtx.rect(cropX, cropY, cropW, cropH);
              expCtx.clip();
            }

            if (extraRot !== 0) {
              expCtx.rotate((extraRot * Math.PI) / 180);
            }

            // Apply clip-local Mask clipping when feather === 0 to match feathered mask coordinates
            if ((activeClip.maskFeather ?? 0) <= 0) {
              applyMaskClipToContext(
                expCtx,
                activeClip.maskType,
                drawRawW,
                drawRawH,
                dpiScale,
                Boolean(activeClip.maskInvert),
                activeClip,
                -drawRawW / 2,
                -drawRawH / 2
              );
            }
            expCtx.scale(flipScaleX, flipScaleY);

            const rawSrc = (activeClip.autoCutout && entry?.activeCutoutCanvas) ? entry.activeCutoutCanvas : drawable;
            const chromaKeyed = activeClip.removeBg
              ? applyChromaKeyToOffscreenCanvas(
                  rawSrc,
                  drawRawW,
                  drawRawH,
                  activeClip.chromaColor || 'green',
                  activeClip.chromaTolerance ?? 32,
                  activeClip.chromaSmoothness ?? 16,
                  activeClip.chromaSpill ?? 85,
                  'main'
                )
              : null;
            const gradedSrc = applySelectiveColorGradingToOffscreenCanvas(
              chromaKeyed || rawSrc,
              drawRawW,
              drawRawH,
              activeClip,
              track3AdjustClip
            );
            const retouchedSrc = applyBeautyRetouchToOffscreenCanvas(
              gradedSrc || chromaKeyed || rawSrc,
              drawRawW,
              drawRawH,
              activeClip
            );
            const preMaskSource = retouchedSrc || gradedSrc || chromaKeyed || rawSrc;
            const mainFlipNegX =
              (activeClip.flipH ? -1 : 1) * ((activeClip.maskType || 'none') === 'mirror' ? -1 : 1) < 0;
            const featheredMainSrc =
              preMaskSource && (activeClip.maskFeather ?? 0) > 0
                ? applyFeatheredMaskToOffscreenCanvas(
                    preMaskSource,
                    drawRawW,
                    drawRawH,
                    activeClip,
                    'main',
                    { flipH: mainFlipNegX, flipV: Boolean(activeClip.flipV) }
                  )
                : null;
            const crispSource = featheredMainSrc || preMaskSource;
            const slowMode = activeClip.smoothSlowMo || 'none';
            const instSpeedRate = sampleSourceTimeWithSpeedCurve(activeClip, clipElapsed).instantaneousRate;
            const isSlowMoBlend =
              slowMode !== 'none' &&
              instSpeedRate < 0.95 &&
              activeClip.mediaKind !== 'image' &&
              crispSource;
            expCtx.drawImage(
              crispSource,
              -drawRawW / 2,
              -drawRawH / 2,
              drawRawW,
              drawRawH
            );
            if (isSlowMoBlend && crispSource) {
              const targetW = Math.max(2, Math.round(drawRawW));
              const targetH = Math.max(2, Math.round(drawRawH));
              if (!slowMoTrail || slowMoTrail.clipId !== activeClip.id) {
                const trailCvs = document.createElement('canvas');
                trailCvs.width = targetW;
                trailCvs.height = targetH;
                const trailCtx = trailCvs.getContext('2d');
                if (trailCtx) {
                  trailCtx.drawImage(crispSource, 0, 0, targetW, targetH);
                  slowMoTrail = { clipId: activeClip.id, canvas: trailCvs, ctx: trailCtx };
                }
              } else {
                if (slowMoTrail.canvas.width !== targetW || slowMoTrail.canvas.height !== targetH) {
                  slowMoTrail.canvas.width = targetW;
                  slowMoTrail.canvas.height = targetH;
                }
                expCtx.save();
                expCtx.globalAlpha = slowMode === 'optical_flow' ? 0.42 : 0.32;
                if (slowMode === 'optical_flow') {
                  expCtx.filter = 'blur(0.6px)';
                }
                expCtx.drawImage(
                  slowMoTrail.canvas,
                  -drawRawW / 2,
                  -drawRawH / 2,
                  drawRawW,
                  drawRawH
                );
                expCtx.restore();
                slowMoTrail.ctx.clearRect(0, 0, targetW, targetH);
                slowMoTrail.ctx.drawImage(crispSource, 0, 0, targetW, targetH);
              }
            }
            const gSharpen =
              (globalAdjustments?.enabled ? globalAdjustments.sharpen : 0) +
              (track3AdjustClip?.sharpen || 0);
            const totalSharpen =
              (activeClip.sharpen || 0) + gSharpen + (activeClip.aiUpscale ? 30 : 0);
            if (totalSharpen > 10 && crispSource) {
              expCtx.save();
              expCtx.globalCompositeOperation = 'overlay';
              expCtx.globalAlpha = Math.min(0.22, totalSharpen / 260);
              expCtx.filter =
                combinedFilter && combinedFilter !== 'none'
                  ? `${combinedFilter} contrast(145%) saturate(108%)`
                  : 'contrast(145%) saturate(108%)';
              expCtx.drawImage(crispSource, -drawRawW / 2, -drawRawH / 2, drawRawW, drawRawH);
              expCtx.restore();
            }
            expCtx.restore();

            if (isTransActive && !usedGlExportTrans) {
              renderTransitionOverlayAccent(expCtx, tType, transProgress, w, h, dpiScale);
            }
            const scopeExpFxToClip = Boolean(!overlayEffectClip && drawRawW > 0 && drawRawH > 0);
            if (scopeExpFxToClip) {
              expCtx.save();
              expCtx.translate(w / 2 + posXOffset, h / 2 + posYOffset);
              if (userRotDeg !== 0) expCtx.rotate((userRotDeg * Math.PI) / 180);
              expCtx.scale(scaleXFactor * animTf.scaleXMult, scaleYFactor * animTf.scaleYMult);
              if (extraRot !== 0) expCtx.rotate((extraRot * Math.PI) / 180);
              expCtx.beginPath();
              expCtx.rect(-drawRawW / 2, -drawRawH / 2, drawRawW, drawRawH);
              expCtx.restore();
              expCtx.save();
              expCtx.clip();
            }
            renderVisualEffectOverlay(
              expCtx,
              exportCanvas,
              effectiveVisualEffect,
              timelineSec,
              clipElapsed,
              w,
              h,
              dpiScale,
              (overlayEffectClip || activeClip).visualEffectIntensity,
              {
                clipDurationSec: (overlayEffectClip || activeClip).duration,
                params: (overlayEffectClip || activeClip).visualEffectParams,
              }
            );
            if (scopeExpFxToClip) {
              expCtx.restore();
            }
            renderColorAndVignetteOverlays(
              expCtx,
              activeClip,
              globalAdjustments,
              track3AdjustClip,
              w,
              h
            );
            drawFilmGrainOverlay(
              expCtx,
              w,
              h,
              activeClip.filmGrain || 0,
              activeClip.halation || 0,
              timelineSec
            );
          } else if (usedGlExportTrans) {
            renderVisualEffectOverlay(
              expCtx,
              exportCanvas,
              effectiveVisualEffect,
              timelineSec,
              clipElapsed,
              w,
              h,
              dpiScale,
              (overlayEffectClip || activeClip).visualEffectIntensity,
              {
                clipDurationSec: (overlayEffectClip || activeClip).duration,
                params: (overlayEffectClip || activeClip).visualEffectParams,
              }
            );
            renderColorAndVignetteOverlays(
              expCtx,
              activeClip,
              globalAdjustments,
              track3AdjustClip,
              w,
              h
            );
            drawFilmGrainOverlay(
              expCtx,
              w,
              h,
              activeClip.filmGrain || 0,
              activeClip.halation || 0,
              timelineSec
            );
          } else if (canvasRef.current && canvasRef.current.width > 0 && canvasRef.current.height > 0) {
            expCtx.drawImage(canvasRef.current, 0, 0, w, h);
          }

          // Motion Tracking overlay is an interactive Preview-only guide and must NOT be burned into exported video
        }

        // Composite all active Track 3+ PIP media overlays (ascending track order)
        const track3AdjustForPip = findActiveAdjustmentLayerClip(
          activeVariantClipsForDraw,
          timelineSec,
          trackHidden
        );
        for (const curPip of activePipClips) {
          if (timelineSec < curPip.startTime || timelineSec > curPip.startTime + curPip.duration) {
            continue;
          }
          const pEntry = preloadedVideos.get(curPip.id);
          const rawPipSrc: CanvasImageSource | null =
            pEntry?.activeCutoutCanvas ||
            pEntry?.activeFrame ||
            pEntry?.activeBitmap ||
            (pEntry?.el && pEntry.el.readyState >= 2 && pEntry.el.videoWidth > 0 ? pEntry.el : null) ||
            (pEntry?.img && pEntry.img.naturalWidth > 0 ? pEntry.img : null);
          if (!rawPipSrc) continue;
          const pSrc =
            !pEntry?.activeCutoutCanvas &&
            pEntry?.activeFrame &&
            pEntry?.mp4Decoder?.rotationDeg
              ? orientRawVideoFrameToUpright('pip', rawPipSrc, pEntry.mp4Decoder.rotationDeg).source
              : rawPipSrc;

          expCtx.save();
          const pDims = getDrawableDimensions(pSrc, 0);
          const ovInterp = interpolateClipAtPlayhead(curPip, timelineSec);
          const ovScale = (ovInterp.scale ?? curPip.scale ?? 48) / 100;
          const scaledFactor = Math.min(5.0, Math.max(0.08, ovScale <= 1 ? ovScale * 0.55 : 0.55 + (ovScale - 1) * 1.1125));
          const pipContained = computeObjectFitContainRect(w * scaledFactor, h * scaledFactor, pDims.w, pDims.h);
          const ovW = pipContained.width;
          const ovH = pipContained.height;
          const ovElapsed = Math.max(0, timelineSec - curPip.startTime);
          const ovAnim = computeAnimationTransform(curPip, timelineSec, ovElapsed, ovW, ovH);
          const ovPosX = ovInterp.posX ?? curPip.posX ?? 380;
          const ovPosY = ovInterp.posY ?? curPip.posY ?? -220;

          expCtx.globalAlpha = Math.max(
            0,
            Math.min(1, ((ovInterp.opacity ?? curPip.opacity ?? 100) / 100) * ovAnim.alphaMult)
          );
          const rawPipBlend = curPip.blendMode || 'normal';
          expCtx.globalCompositeOperation = (
            rawPipBlend === 'normal' ? 'source-over' : rawPipBlend
          ) as GlobalCompositeOperation;
          const activeVideoClipForMotion = resolveExportActiveClipAtTime(
            activeVariantV1ForDraw,
            timelineSec
          ).activeClip ?? undefined;
          const pipMotionOffset = computeMotionTrackingOverlayOffset(
            curPip,
            activeVideoClipForMotion,
            dpiScale
          );
          expCtx.translate(
            w / 2 + (ovPosX / 1920) * w + ovAnim.offsetX + pipMotionOffset.offsetX,
            h / 2 + (ovPosY / 1080) * h + ovAnim.offsetY + pipMotionOffset.offsetY
          );
          const ovRot = ((ovInterp.rotation ?? curPip.rotation) || 0) + ovAnim.rotDeg;
          if (ovRot !== 0) {
            expCtx.rotate((ovRot * Math.PI) / 180);
          }
          const pipStabScale = computeStabilizeCropScale(curPip.stabilizeLevel);
          const pipNonUniformX =
            curPip.uniformScale === false && (curPip.scale ?? 100) > 0
              ? (curPip.scaleX ?? (curPip.scale ?? 100)) / (curPip.scale ?? 100)
              : 1;
          const pipNonUniformY =
            curPip.uniformScale === false && (curPip.scale ?? 100) > 0
              ? (curPip.scaleY ?? (curPip.scale ?? 100)) / (curPip.scale ?? 100)
              : 1;
          const ovAnimScaleX = ovAnim.scaleMult * ovAnim.scaleXMult * pipNonUniformX * pipStabScale;
          const ovAnimScaleY = ovAnim.scaleMult * ovAnim.scaleYMult * pipNonUniformY * pipStabScale;
          if (ovAnimScaleX !== 1 || ovAnimScaleY !== 1) {
            expCtx.scale(ovAnimScaleX, ovAnimScaleY);
          }

          const oL = curPip.cropLeft || 0;
          const oT = curPip.cropTop || 0;
          const oR = curPip.cropRight || 0;
          const oB = curPip.cropBottom || 0;
          const pipX = -ovW / 2 + (oL / 100) * ovW;
          const pipY = -ovH / 2 + (oT / 100) * ovH;
          const pipW = Math.max(12, ovW * (1 - (oL + oR) / 100));
          const pipH = Math.max(12, ovH * (1 - (oT + oB) / 100));
          const pipRadius = ((curPip.cornerRadius ?? 6) as number) * dpiScale;

          expCtx.save();
          if (pipRadius > 0.5) {
            applyPipRoundedCornerClip(expCtx, pipX, pipY, pipW, pipH, pipRadius);
          } else {
            expCtx.beginPath();
            expCtx.rect(pipX, pipY, pipW, pipH);
            expCtx.clip();
          }

          const ovFilter = buildClipCanvasFilterString(curPip, globalAdjustments, track3AdjustForPip);
          if (ovFilter) expCtx.filter = ovFilter;
          const pipFlipX =
            (curPip.flipH ? -1 : 1) * ((curPip.maskType || 'none') === 'mirror' ? -1 : 1);
          const pipFlipY = curPip.flipV ? -1 : 1;
          if ((curPip.maskFeather ?? 0) <= 0) {
            applyMaskClipToContext(
              expCtx,
              curPip.maskType,
              ovW,
              ovH,
              dpiScale,
              Boolean(curPip.maskInvert),
              curPip,
              -ovW / 2,
              -ovH / 2
            );
          }
          expCtx.scale(pipFlipX, pipFlipY);

          const chromaPipSrc = curPip.removeBg
            ? applyChromaKeyToOffscreenCanvas(
                pSrc,
                ovW,
                ovH,
                curPip.chromaColor || 'green',
                curPip.chromaTolerance ?? 32,
                curPip.chromaSmoothness ?? 16,
                curPip.chromaSpill ?? 85,
                'pip'
              ) || pSrc
            : pSrc;
          const gradedPipSrc = applySelectiveColorGradingToOffscreenCanvas(
            chromaPipSrc,
            ovW,
            ovH,
            curPip,
            track3AdjustForPip
          ) || chromaPipSrc;
          const retouchedPipSrc = applyBeautyRetouchToOffscreenCanvas(
            gradedPipSrc,
            ovW,
            ovH,
            curPip
          ) || gradedPipSrc;
          const featheredPipSrc =
            (curPip.maskFeather ?? 0) > 0
              ? applyFeatheredMaskToOffscreenCanvas(
                  retouchedPipSrc,
                  ovW,
                  ovH,
                  curPip,
                  'pip',
                  { flipH: pipFlipX < 0, flipV: pipFlipY < 0 }
                )
              : null;
          const finalPipSrc = featheredPipSrc || retouchedPipSrc;
          expCtx.drawImage(finalPipSrc, -ovW / 2, -ovH / 2, ovW, ovH);
          expCtx.save();
          expCtx.translate(-ovW / 2, -ovH / 2);
          renderColorAndVignetteOverlays(expCtx, curPip, globalAdjustments, track3AdjustForPip, ovW, ovH);
          drawFilmGrainOverlay(expCtx, ovW, ovH, curPip.filmGrain || 0, curPip.halation || 0, timelineSec);
          expCtx.restore();
          expCtx.restore();

          if ((curPip.borderWidth ?? 0) > 0) {
            drawPipBorderOutline(
              expCtx,
              pipX,
              pipY,
              pipW,
              pipH,
              pipRadius,
              (curPip.borderWidth ?? 0) * dpiScale,
              curPip.borderColor || '#FFFFFF'
            );
          }
          expCtx.restore();
        }

        expCtx.restore();

        // Draw active Motif & 3D Procedural VFX overlays
        for (const mc of activeVariantClipsForDraw) {
          if (
            mc.disabled ||
            trackHidden[mc.trackIndex] ||
            timelineSec < mc.startTime ||
            timelineSec > mc.startTime + mc.duration
          ) {
            continue;
          }
          if (mc.motifConfig) {
            renderMotifToCanvas2D(expCtx, w, h, mc, timelineSec);
          }
          if (mc.vfx3dConfig) {
            const vfxInterp = interpolateClipAtPlayhead(mc, timelineSec);
            renderVfx3dClipToCanvas2D(expCtx, w, h, mc, timelineSec, undefined, 'export', {
              posX: vfxInterp.posX ?? mc.posX,
              posY: vfxInterp.posY ?? mc.posY,
              scale: vfxInterp.scale ?? mc.scale,
              rotation: vfxInterp.rotation ?? mc.rotation,
            });
          }
        }

        // Draw active text, subtitle, world flag, and sticker overlays respecting per-track visibility
        {
          const activeOvs = renderedOverlays
            .filter(
              (ov) =>
                !trackHidden[ov.clip.trackIndex] &&
                timelineSec >= ov.clip.startTime &&
                timelineSec < ov.clip.startTime + ov.clip.duration
            )
            .sort((a, b) => a.y - b.y);
          const subLaneBoxes: Array<{ id: string; desiredCenterY: number; halfH: number }> = [];
          for (const ov of activeOvs) {
            if (!ov.clip.subtitleText) continue;
            const ovInterp = interpolateClipAtPlayhead(ov.clip, timelineSec);
            if (needsLetterRendering(ov.clip)) {
              expCtx.save();
              const layout = layoutTextBlock(expCtx, ov.clip, w, h, dpiScale);
              expCtx.restore();
              subLaneBoxes.push({
                id: ov.clip.id,
                desiredCenterY: resolveTextAnchorY(ovInterp.posY, h),
                halfH: (layout.boxH / 2 + 3) * Math.max(0.2, resolveTextScale(ov.clip, ovInterp.scale).laneScale),
              });
              continue;
            }
            const dy = (((ovInterp.posY ?? ov.clip.posY) || 0) - (ov.clip.posY || 0)) * (h / 1080);
            subLaneBoxes.push({
              id: ov.clip.id,
              desiredCenterY: ov.y + dy + ov.frameHeight / 2,
              halfH: ov.frameHeight / 2,
            });
          }
          const solvedExpCenterY = resolveVerticalSubtitleLanes(subLaneBoxes, h, {
            minGap: Math.max(12, Math.round(h * 0.024)),
            topMargin: 10,
            bottomMargin: Math.max(16, Math.round(h * 0.032)),
          });

          for (const ov of activeOvs) {
            const ovInterp = interpolateClipAtPlayhead(ov.clip, timelineSec);
            const dx = (((ovInterp.posX ?? ov.clip.posX) || 0) - (ov.clip.posX || 0)) * (w / 1920);
            const dy = (((ovInterp.posY ?? ov.clip.posY) || 0) - (ov.clip.posY || 0)) * (h / 1080);
            const isLetterRendered = Boolean(ov.clip.subtitleText) && needsLetterRendering(ov.clip);
            let drawY = ov.y + dy;
            if (ov.clip.subtitleText && solvedExpCenterY[ov.clip.id] !== undefined) {
              drawY = solvedExpCenterY[ov.clip.id] - ov.frameHeight / 2;
            }
            const ovAnim = computeAnimationTransform(
              ov.clip,
              timelineSec,
              Math.max(0, timelineSec - ov.clip.startTime),
              w,
              h
            );
            const fIdx =
              ov.frameCount > 1
                ? Math.floor((timelineSec - ov.clip.startTime) * 16) % ov.frameCount
                : 0;
            expCtx.save();
            const ovBlend = ov.clip.blendMode || 'normal';
            expCtx.globalCompositeOperation = (
              ovBlend === 'normal' ? 'source-over' : ovBlend
            ) as GlobalCompositeOperation;
            expCtx.globalAlpha = Math.max(
              0,
              Math.min(1, ((ovInterp.opacity ?? ov.clip.opacity ?? 100) / 100) * ovAnim.alphaMult)
            );
            const activeVideoClipForOvMotion = resolveExportActiveClipAtTime(
              activeVariantV1ForDraw,
              timelineSec
            ).activeClip ?? undefined;
            const ovMotionOffset = computeMotionTrackingOverlayOffset(
              ov.clip,
              activeVideoClipForOvMotion,
              dpiScale
            );
            // Animated and curved text is drawn live at its true anchor; sprites are placed by their clamped frame
            const anchorX = isLetterRendered
              ? w / 2 + ((ovInterp.posX || 0) / 1920) * w
              : ov.x + dx + ov.frameWidth / 2;
            const anchorY = isLetterRendered
              ? solvedExpCenterY[ov.clip.id] ?? resolveTextAnchorY(ovInterp.posY, h)
              : drawY + ov.frameHeight / 2;
            expCtx.translate(
              anchorX + ovAnim.offsetX + ovMotionOffset.offsetX,
              anchorY + ovAnim.offsetY + ovMotionOffset.offsetY
            );
            const baseSpriteScale = Math.max(1, ov.clip.scale ?? 100);
            const interpSpriteScale = ovInterp.scale ?? ov.clip.scale ?? 100;
            const spriteRelScale = interpSpriteScale / baseSpriteScale;
            const spriteRelRotDeg =
              (ovInterp.rotation ?? ov.clip.rotation ?? 0) - (ov.clip.rotation || 0);
            const ovRotDeg =
              ovAnim.rotDeg + (isLetterRendered ? ovInterp.rotation || 0 : spriteRelRotDeg);
            if (ovRotDeg !== 0) {
              expCtx.rotate((ovRotDeg * Math.PI) / 180);
            }
            const ovAnimScaleX =
              ovAnim.scaleMult * ovAnim.scaleXMult * (isLetterRendered ? 1 : spriteRelScale);
            const ovAnimScaleY =
              ovAnim.scaleMult * ovAnim.scaleYMult * (isLetterRendered ? 1 : spriteRelScale);
            if (ovAnimScaleX !== 1 || ovAnimScaleY !== 1) {
              expCtx.scale(ovAnimScaleX, ovAnimScaleY);
            }
            if (isLetterRendered) {
              const { scaleX, scaleY } = resolveTextScale(ov.clip, ovInterp.scale);
              expCtx.scale(scaleX, scaleY);
              drawAnimatedText(expCtx, ov.clip, {
                w,
                h,
                dpiScale,
                elapsedSec: Math.max(0, timelineSec - ov.clip.startTime),
              });
              expCtx.restore();
              continue;
            }
            expCtx.drawImage(
              ov.img,
              fIdx * ov.frameWidth,
              0,
              ov.frameWidth,
              ov.frameHeight,
              -ov.frameWidth / 2,
              -ov.frameHeight / 2,
              ov.frameWidth,
              ov.frameHeight
            );
            expCtx.restore();
          }
        }

        // Apply pre-baked official Guest Watermark when exporting without an authenticated account
        if (!isAuthenticated) {
          if (!cachedBakedWatermark || cachedBakedWatermark.w !== w || cachedBakedWatermark.h !== h) {
            cachedBakedWatermark = {
              w,
              h,
              baked: buildPrebakedWatermarkCanvas(w, h, guestWatermarkImg),
            };
          }
          if (cachedBakedWatermark.baked) {
            expCtx.drawImage(
              cachedBakedWatermark.baked.canvas,
              cachedBakedWatermark.baked.x,
              cachedBakedWatermark.baked.y
            );
          } else {
            drawOfficialGuestWatermark(expCtx, w, h, guestWatermarkImg);
          }
        }

        // Active dynamic micro-pattern at bottom edge so hardware encoders maintain studio bitrate and never drop frames
        for (let px = 0; px < 16; px++) {
          const v = ((frameIdx + px * 7) % 6) + 1;
          expCtx.fillStyle = `rgb(${v},${v},${v})`;
          expCtx.fillRect(w - 16 + px, h - 2, 1, 2);
        }
      };

      // Check if WebCodecs offline frame-by-frame export is supported
      const isWebCodecsSupported =
        typeof VideoEncoder !== 'undefined' &&
        typeof VideoFrame !== 'undefined';

      const targetFps = Math.min(60, Math.max(24, exportSpec.fps || 30));
      const fullTimelineSec = Math.max(0.1, totalDuration);
      const totalFrames = Math.max(1, Math.round(fullTimelineSec * targetFps));

      // True CapCut target bitrate scaled accurately across 480p/720p/1080p/2K/4K, bitrateMode & high FPS
      const mobileBaseBps =
        resolution === '4K'
          ? 40_000_000
          : resolution === '2K'
          ? 24_000_000
          : resolution === '720p'
          ? 9_000_000
          : resolution === '480p'
          ? 5_500_000
          : 15_000_000;
      const mobileModeMult =
        bitrateMode === 'higher' ? 1.35 : bitrateMode === 'lower' ? 0.7 : 1.0;
      const mobileFpsMult = targetFps >= 50 ? 1.2 : 1.0;
      const mobileTargetBps = Math.round(mobileBaseBps * mobileModeMult * mobileFpsMult);

      const effectiveTargetBps = isMobile
        ? mobileTargetBps
        : Math.max(4_000_000, Math.min(95_000_000, exportSpec.videoBitsPerSecond || 24_000_000));

      const wantsMp4Container = format === 'mp4' || format === 'mov';
      let preferSoftwareFromSettings = false;
      try {
        const rawPerf = localStorage.getItem('tdo_cut_perf_settings_v1');
        if (rawPerf) {
          const parsedPerf = JSON.parse(rawPerf);
          if (parsedPerf?.hwEncode === false) {
            preferSoftwareFromSettings = true;
          }
        }
      } catch {
        // Ignore storage read failure
      }
      const colorSpaceMeta = resolveColorSpaceExportMetadata(colorSpace);
      let activeEncodeW = renderExportW;
      let activeEncodeH = renderExportH;
      let activeEncodeFps = targetFps;
      let chosenVideoConfig =
        isWebCodecsSupported && wantsMp4Container
          ? await selectSupportedVideoEncoderConfig(
              activeEncodeW,
              activeEncodeH,
              activeEncodeFps,
              effectiveTargetBps,
              preferSoftwareFromSettings,
              codec,
              colorSpaceMeta
            )
          : null;
      if (isWebCodecsSupported && wantsMp4Container && !chosenVideoConfig && activeEncodeFps > 30) {
        activeEncodeFps = 30;
        chosenVideoConfig = await selectSupportedVideoEncoderConfig(
          activeEncodeW,
          activeEncodeH,
          activeEncodeFps,
          effectiveTargetBps,
          preferSoftwareFromSettings,
          codec,
          colorSpaceMeta
        );
      }
      if (
        isWebCodecsSupported &&
        wantsMp4Container &&
        !chosenVideoConfig &&
        Math.max(activeEncodeW, activeEncodeH) > 1920
      ) {
        const scaleDown = 1920 / Math.max(activeEncodeW, activeEncodeH);
        activeEncodeW = Math.max(2, Math.floor((activeEncodeW * scaleDown) / 2) * 2);
        activeEncodeH = Math.max(2, Math.floor((activeEncodeH * scaleDown) / 2) * 2);
        exportCanvas.width = activeEncodeW;
        exportCanvas.height = activeEncodeH;
        chosenVideoConfig = await selectSupportedVideoEncoderConfig(
          activeEncodeW,
          activeEncodeH,
          activeEncodeFps,
          Math.min(effectiveTargetBps, 16_000_000),
          preferSoftwareFromSettings,
          codec,
          colorSpaceMeta
        );
      }

      // Re-rasterize overlay sprites if encoder fallback downscaled exportCanvas (prevents 4K text sprites misaligning on 1080p)
      if (
        (activeEncodeW !== renderExportW || activeEncodeH !== renderExportH) &&
        overlayClips.length > 0
      ) {
        renderedOverlays.length = 0;
        for (const ovClip of overlayClips) {
          if (abortExportRef.current) break;
          const autoIdx = computeBrowserStickerOffsetIdx(overlayClips, ovClip);
          const sprite = await renderOverlayClipToSpriteData(ovClip, activeEncodeW, activeEncodeH, false, autoIdx);
          if (sprite) {
            const img = await new Promise<HTMLImageElement | null>((resolve) => {
              const i = new Image();
              i.onload = () => resolve(i);
              i.onerror = () => resolve(null);
              i.src = sprite.pngBase64;
            });
            if (img) {
              renderedOverlays.push({
                clip: ovClip,
                img,
                x: sprite.x,
                y: sprite.y,
                frameWidth: sprite.frameWidth,
                frameHeight: sprite.frameHeight,
                frameCount: sprite.frameCount,
              });
            }
          }
        }
      }

      // Check whether project has audio clips or audible video
      const hasTimelineAudio =
        activeV1Clips.some((c) => !c.muted && ((c.volume ?? 100) > 0)) ||
        activeAudioClips.length > 0;

      // Detect supported AudioEncoder config: AAC (48000Hz, 44100Hz) or Opus (48000Hz)
      const supportedAudioConfig = wantsMp4Container
        ? await detectSupportedAudioEncoderConfig()
        : null;

      // If project has audio but neither AAC nor Opus is supported by AudioEncoder,
      // fall through to MediaRecorder branch which captures audio via Web Audio stream.
      if (hasTimelineAudio && supportedAudioConfig === null) {
        console.warn('[WebCodecs] Neither AAC nor Opus AudioEncoder supported on this device; falling back to MediaRecorder to preserve audio.');
        chosenVideoConfig = null;
      }

      const canUseWebCodecs = Boolean(isWebCodecsSupported && wantsMp4Container && chosenVideoConfig);

      const seekAndCutoutExportMediaAtTime = async (t: number, seqV1Clips: TimelineClip[]) => {
        const { activeClip, prevClip } = resolveExportActiveClipAtTime(seqV1Clips, t);
        if (activeClip) {
          const entry = preloadedVideos.get(activeClip.id);
          if (entry && !entry.img) {
            const clipOffset = Math.max(0, t - activeClip.startTime);
            const videoSampleOffset = computeTransitionPreRollSampleOffset(activeClip, clipOffset);
            const { targetMediaTime } = sampleSourceTimeWithSpeedCurve(
              activeClip,
              videoSampleOffset
            );
            const clampedMediaTime =
              entry.el.duration && !isNaN(entry.el.duration) && entry.el.duration > 0
                ? Math.min(entry.el.duration, targetMediaTime)
                : targetMediaTime;

            let gotFrame = false;
            if (entry.mp4Decoder) {
              try {
                const vf = await entry.mp4Decoder.getFrameAtTime(clampedMediaTime);
                if (vf) {
                  if (entry.activeFrame && entry.activeFrame !== vf) {
                    try { entry.activeFrame.close(); } catch {}
                  }
                  entry.activeFrame = vf;
                  gotFrame = true;
                }
              } catch {
                // Fall back to <video> + createImageBitmap
              }
            }
            if (!gotFrame && entry.el) {
              // A leftover decoder frame would be drawn in place of this fallback
              entry.activeFrame?.close();
              entry.activeFrame = null;
              entry.activeBitmap = await seekVideoToTime(entry.el, clampedMediaTime);
            }
          }
        }

        const activePipsNow = activePipClips.filter(
          (c) => t >= c.startTime && t <= c.startTime + c.duration
        );
        for (const activePip of activePipsNow) {
          const pipEntry = preloadedVideos.get(activePip.id);
          if (pipEntry && !pipEntry.img) {
            const pipOffset = Math.max(0, t - activePip.startTime);
            const { targetMediaTime: rawPTime } = sampleSourceTimeWithSpeedCurve(activePip, pipOffset);
            const pTime =
              pipEntry.el.duration && !isNaN(pipEntry.el.duration) && pipEntry.el.duration > 0
                ? Math.min(pipEntry.el.duration, rawPTime)
                : rawPTime;
            let gotPip = false;
            if (pipEntry.mp4Decoder) {
              try {
                const pvf = await pipEntry.mp4Decoder.getFrameAtTime(pTime);
                if (pvf) {
                  if (pipEntry.activeFrame && pipEntry.activeFrame !== pvf) {
                    try { pipEntry.activeFrame.close(); } catch {}
                  }
                  pipEntry.activeFrame = pvf;
                  gotPip = true;
                }
              } catch {}
            }
            if (!gotPip && pipEntry.el) {
              // A leftover decoder frame would be drawn in place of this fallback
              pipEntry.activeFrame?.close();
              pipEntry.activeFrame = null;
              pipEntry.activeBitmap = await seekVideoToTime(pipEntry.el, pTime);
            }
          }
          if (activePip.autoCutout && pipEntry) {
            const rawPipCutSrc: CanvasImageSource | null =
              pipEntry.activeFrame ||
              pipEntry.activeBitmap ||
              pipEntry.img ||
              (pipEntry.el.readyState >= 2 ? pipEntry.el : null);
            if (rawPipCutSrc) {
              const pipOrigRot =
                pipEntry.activeFrame && pipEntry.mp4Decoder?.rotationDeg
                  ? pipEntry.mp4Decoder.rotationDeg
                  : 0;
              const pipCutSrc =
                pipOrigRot !== 0
                  ? orientRawVideoFrameToUpright('pip', rawPipCutSrc, pipOrigRot).source
                  : rawPipCutSrc;
              if (pipCutSrc) {
                const { w: cw, h: ch } = getDrawableDimensions(pipCutSrc);
                if (cw > 0 && ch > 0) {
                  if (!pipEntry.cutoutBufferCanvas && typeof document !== 'undefined') {
                    pipEntry.cutoutBufferCanvas = document.createElement('canvas');
                  }
                  const targetW = Math.min(720, cw);
                  pipEntry.activeCutoutCanvas = await getCutoutFrameAsync(
                    pipCutSrc,
                    targetW,
                    Math.max(2, Math.round((targetW / cw) * ch)),
                    pipEntry.cutoutBufferCanvas || undefined
                  );
                }
              }
            }
          }
        }

        if (activeClip && prevClip) {
          const clipOffset = Math.max(0, t - activeClip.startTime);
          const transDur = activeClip.transitionDuration || 0.6;
          const tType = activeClip.transitionType || 'none';
          if (tType !== 'none' && clipOffset < transDur) {
            const prevEntry = preloadedVideos.get(prevClip.id);
            if (prevEntry && !prevEntry.img) {
              const { targetMediaTime: prevEndTime } = sampleSourceTimeWithSpeedCurve(
                prevClip,
                prevClip.duration
              );
              const clampedPrevEndTime =
                prevEntry.el.duration && !isNaN(prevEntry.el.duration) && prevEntry.el.duration > 0
                  ? Math.min(prevEntry.el.duration, prevEndTime)
                  : prevEndTime;

              let gotPrevFrame = false;
              if (prevEntry.mp4Decoder) {
                try {
                  const vf = await prevEntry.mp4Decoder.getFrameAtTime(clampedPrevEndTime);
                  if (vf) {
                    if (prevEntry.activeFrame && prevEntry.activeFrame !== vf) {
                      try { prevEntry.activeFrame.close(); } catch {}
                    }
                    prevEntry.activeFrame = vf;
                    gotPrevFrame = true;
                  }
                } catch {
                  // Fall back to <video> + createImageBitmap
                }
              }
              if (!gotPrevFrame && prevEntry.el) {
                // A leftover decoder frame would be drawn in place of this fallback
                prevEntry.activeFrame?.close();
                prevEntry.activeFrame = null;
                prevEntry.activeBitmap = await seekVideoToTime(prevEntry.el, clampedPrevEndTime);
              }
            }
          }
        }

        if (activeClip?.autoCutout) {
          const entry = preloadedVideos.get(activeClip.id);
          if (entry) {
            const rawSrcForCut: CanvasImageSource | null =
              entry.activeFrame || entry.activeBitmap || entry.img || (entry.el.readyState >= 2 ? entry.el : null);
            if (rawSrcForCut) {
              const mainOrigRot =
                entry.activeFrame && entry.mp4Decoder?.rotationDeg ? entry.mp4Decoder.rotationDeg : 0;
              const srcForCut =
                mainOrigRot !== 0
                  ? orientRawVideoFrameToUpright('main', rawSrcForCut, mainOrigRot).source
                  : rawSrcForCut;
              if (srcForCut) {
                const { w: cw, h: ch } = getDrawableDimensions(srcForCut);
                if (cw > 0 && ch > 0) {
                  if (!entry.cutoutBufferCanvas && typeof document !== 'undefined') {
                    entry.cutoutBufferCanvas = document.createElement('canvas');
                  }
                  const targetW = Math.min(720, cw);
                  entry.activeCutoutCanvas = await getCutoutFrameAsync(
                    srcForCut,
                    targetW,
                    Math.max(2, Math.round((targetW / cw) * ch)),
                    entry.cutoutBufferCanvas || undefined
                  );
                }
              }
            }
          }
        }

        return { activeClip, prevClip, activePipsNow };
      };

      const releaseFrameExportBuffers = (
        activeClip: TimelineClip | null,
        prevClip: TimelineClip | undefined,
        activePipsNow: TimelineClip[]
      ) => {
        for (const c of [activeClip, prevClip, ...activePipsNow]) {
          if (!c) continue;
          const entry = preloadedVideos.get(c.id);
          if (!entry) continue;
          if (entry.activeBitmap) {
            try { entry.activeBitmap.close(); } catch {}
            entry.activeBitmap = null;
          }
          if (entry.activeFrame) {
            try { entry.activeFrame.close(); } catch {}
            entry.activeFrame = null;
          }
          entry.activeCutoutCanvas = null;
        }
      };

      for (let vIdx = 1; vIdx <= totalVariants; vIdx++) {
        if (abortExportRef.current) break;

        if (vIdx > 1) {
          activeVariantClipsForDraw = shuffleVideoClipsInRange(
            activeVariantClipsForDraw,
            1,
            Math.max(1, activeVariantV1ForDraw.length),
            Math.random
          );
          activeVariantV1ForDraw = collectSequentialExportVideoClips(activeVariantClipsForDraw);
          activePipClips = activeVariantClipsForDraw
            .filter(
              (c) =>
                !c.disabled &&
                !v1PreloadIdSet.has(c.id) &&
                !trackHidden[c.trackIndex] &&
                c.trackIndex >= 3 &&
                Boolean(c.mediaUrl) &&
                !c.subtitleText &&
                !c.stickerEmoji &&
                !c.name.startsWith('Adjustment:') &&
                !isAudioTimelineClip(c) &&
                !/\.(mp3|wav|m4a|aac|ogg|opus)$/i.test(c.filePath || c.name || '')
            )
            .sort((a, b) => a.trackIndex - b.trackIndex);
          activeAudioClips = activeVariantClipsForDraw.filter(
            (c) =>
              !c.disabled &&
              !trackMuted[c.trackIndex] &&
              Boolean(c.mediaUrl) &&
              !v1IdSet.has(c.id) &&
              (c.trackIndex === 1 ||
                isAudioTimelineClip(c) ||
                (c.trackIndex >= 3 &&
                  !c.subtitleText &&
                  !c.stickerEmoji &&
                  !isImageMediaClip(c) &&
                  !c.name.startsWith('Adjustment:')))
          );
          onShuffleBeforeVariantExport?.();
        }

        let webCodecsVariantDone = false;
        if (canUseWebCodecs && chosenVideoConfig) {
          // =========================================================================
          // PATH 3 (Primary): CapCut-Grade Offline Frame-by-Frame WebCodecs Engine
          // (VideoEncoder + AudioEncoder + mp4-muxer + OfflineAudioContext)
          // Automatic hardware -> software retry before MediaRecorder fallback
          // =========================================================================
          setProgress(20);

          const allAudioClips = [
            ...activeVariantV1ForDraw.filter((c) => !trackMuted[c.trackIndex]),
            ...activeAudioClips.filter((c) => !trackMuted[c.trackIndex]),
          ];
          const speechClipsForMix = filterAutoDuckingGuideClips(clips, trackMuted);
          const audioSampleRate = supportedAudioConfig?.sampleRate || 48000;
          let renderedAudioBuffer = hasTimelineAudio
            ? await mixProjectAudioOffline(
                allAudioClips,
                fullTimelineSec,
                abortExportRef,
                audioSampleRate,
                speechClipsForMix
              )
            : null;

          if (abortExportRef.current) break;

          const encodeTotalFrames = Math.max(1, Math.round(fullTimelineSec * activeEncodeFps));
          const candidateEncoderConfigs: VideoEncoderConfig[] = [chosenVideoConfig];
          const noColorSpaceCfg = await selectSupportedVideoEncoderConfig(
            activeEncodeW,
            activeEncodeH,
            activeEncodeFps,
            effectiveTargetBps,
            false,
            codec,
            undefined
          );
          if (
            noColorSpaceCfg &&
            (noColorSpaceCfg.codec !== chosenVideoConfig.codec ||
              Boolean((chosenVideoConfig as VideoEncoderConfigWithColorSpace).colorSpace))
          ) {
            candidateEncoderConfigs.push(noColorSpaceCfg);
          }
          const swFallbackCfg = await selectSupportedVideoEncoderConfig(
            activeEncodeW,
            activeEncodeH,
            activeEncodeFps,
            effectiveTargetBps,
            true,
            codec,
            undefined
          );
          if (
            swFallbackCfg &&
            (swFallbackCfg.codec !== chosenVideoConfig.codec ||
              chosenVideoConfig.hardwareAcceleration !== 'prefer-software')
          ) {
            candidateEncoderConfigs.push(swFallbackCfg);
          }

          const rewindPreloadedVideos = () => {
            preloadedVideos.forEach((entry) => {
              try {
                if (entry.activeBitmap) {
                  entry.activeBitmap.close();
                  entry.activeBitmap = null;
                }
                if (entry.activeFrame) {
                  try { entry.activeFrame.close(); } catch {}
                  entry.activeFrame = null;
                }
                if (entry.mp4Decoder) {
                  entry.mp4Decoder.reset();
                }
                entry.el.pause();
                entry.el.currentTime = 0;
              } catch {}
            });
          };

          for (let encIdx = 0; encIdx < candidateEncoderConfigs.length; encIdx++) {
            const encCfg = candidateEncoderConfigs[encIdx];
            if (abortExportRef.current || webCodecsVariantDone) break;

            const muxerVideoCodec: 'avc' | 'hevc' | 'av1' =
              encCfg.codec.startsWith('hvc1') || encCfg.codec.startsWith('hev1')
                ? 'hevc'
                : encCfg.codec.startsWith('av01')
                ? 'av1'
                : 'avc';

            let videoEncoderError: Error | null = null;
            let muxerRef: Muxer<any> | null = null;
            const videoEncoder = new VideoEncoder({
              output: (chunk, meta) => {
                try {
                  muxerRef?.addVideoChunk(chunk, meta);
                } catch (e) {
                  console.error('[WebCodecs Muxer] addVideoChunk error:', e);
                }
              },
              error: (err) => {
                console.error('[WebCodecs VideoEncoder] error:', err);
                videoEncoderError = err instanceof Error ? err : new Error(String(err));
              },
            });
            activeVideoEncoderRef.current = videoEncoder;
            try {
              videoEncoder.configure(encCfg);
            } catch (cfgErr) {
              console.warn('[WebCodecs] configure failed, trying next fallback:', cfgErr);
              try {
                if (videoEncoder.state !== 'closed') videoEncoder.close();
              } catch {}
              activeVideoEncoderRef.current = null;
              continue;
            }

            // Use native Desktop disk streaming (no WebView2 warning popup) or browser FileSystemWritableFileStreamTarget
            // to stream encoded chunks straight to disk instead of accumulating in RAM.
            let diskWritableStream: FileSystemWritableFileStream | null = null;
            let streamTarget: FileSystemWritableFileStreamTarget | null = null;
            let desktopStreamTarget: StreamTarget | null = null;
            let desktopStreamId: string | null = null;
            let desktopTargetPath: string | null = null;
            let desktopWriteChain: Promise<void> = Promise.resolve();
            let desktopWriteFailed: Error | null = null;
            let arrayTarget: ArrayBufferTarget | null = null;

            const ext = format === 'mov' ? 'mov' : 'mp4';
            const suffix = totalVariants > 1 ? `_Var${String(vIdx).padStart(2, '0')}` : '';
            const plannedDesktopOutName = `${safeFileBaseTitle}${suffix}_${resolution}_${activeEncodeFps}fps.${ext}`;

            if (isDesktopEnv && !isMobile && (directDiskStream || Boolean(pickedDesktopCustomPath))) {
              try {
                const openRes = await fetch('/api/desktop/export-stream/open', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    suggestedName: plannedDesktopOutName,
                    customPath: totalVariants === 1 && vIdx === 1 ? pickedDesktopCustomPath : undefined,
                  }),
                });
                const openJson = await openRes.json().catch(() => null);
                if (openRes.ok && openJson?.ok && typeof openJson?.streamId === 'string') {
                  const sid: string = openJson.streamId;
                  desktopStreamId = sid;
                  desktopTargetPath = typeof openJson.targetPath === 'string' ? openJson.targetPath : null;
                  activeDesktopStreamIdRef.current = sid;
                  desktopStreamTarget = new StreamTarget({
                    chunked: true,
                    chunkSize: 16 * 1024 * 1024,
                    onData: (data, position) => {
                      const copy = new Uint8Array(data.byteLength);
                      copy.set(data);
                      desktopWriteChain = desktopWriteChain.then(async () => {
                        if (desktopWriteFailed) return;
                        const wr = await fetch(
                          `/api/desktop/export-stream/chunk?streamId=${encodeURIComponent(sid)}&position=${Math.max(0, Math.floor(position))}`,
                          {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/octet-stream' },
                            body: copy,
                          }
                        );
                        if (!wr.ok) {
                          desktopWriteFailed = new Error(`Desktop disk chunk write failed (${wr.status})`);
                        }
                      });
                    },
                  });
                }
              } catch (dErr) {
                console.warn('[DesktopStreamTarget] Falling back to ArrayBufferTarget:', dErr);
                desktopStreamTarget = null;
                desktopStreamId = null;
                activeDesktopStreamIdRef.current = null;
              }
            }

            const canUseBrowserDiskTarget =
              !desktopStreamTarget &&
              !isMobile &&
              totalVariants === 1 &&
              vIdx === 1 &&
              Boolean(saveFileHandleRef.current);
            if (canUseBrowserDiskTarget) {
              try {
                diskWritableStream = await saveFileHandleRef.current.createWritable();
                if (diskWritableStream) {
                  streamTarget = new FileSystemWritableFileStreamTarget(diskWritableStream, {
                    chunkSize: 8 * 1024 * 1024,
                  });
                }
              } catch (fsErr) {
                console.warn('[FileSystemWritableFileStreamTarget] Fallback to ArrayBufferTarget:', fsErr);
                diskWritableStream = null;
                streamTarget = null;
                saveFileHandleRef.current = null;
                setPickedSaveFileName(null);
              }
            }

            if (!desktopStreamTarget && !streamTarget) {
              arrayTarget = new ArrayBufferTarget();
            }

            const muxer = new Muxer({
              target: desktopStreamTarget || streamTarget || arrayTarget!,
              video: {
                codec: muxerVideoCodec,
                width: activeEncodeW,
                height: activeEncodeH,
                frameRate: activeEncodeFps,
              },
              audio:
                supportedAudioConfig !== null && renderedAudioBuffer
                  ? {
                      codec: supportedAudioConfig.muxerCodec,
                      numberOfChannels: 2,
                      sampleRate: renderedAudioBuffer.sampleRate,
                    }
                  : undefined,
              fastStart: desktopStreamTarget || streamTarget ? false : 'in-memory',
              firstTimestampBehavior: 'offset',
            });
            muxerRef = muxer;

            if (supportedAudioConfig !== null && renderedAudioBuffer) {
              await encodeAudioBufferToMuxer(
                renderedAudioBuffer,
                muxer,
                abortExportRef,
                activeAudioEncoderRef,
                supportedAudioConfig
              );
              if (encIdx === candidateEncoderConfigs.length - 1) {
                renderedAudioBuffer = null;
              }
            }

            if (abortExportRef.current) {
              if (desktopStreamId) {
                activeDesktopStreamIdRef.current = null;
                await fetch('/api/desktop/export-stream/finish', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ streamId: desktopStreamId, abort: true }),
                }).catch(() => {});
              }
              if (diskWritableStream) {
                await diskWritableStream.abort().catch(() => {});
              }
              try {
                if (videoEncoder.state !== 'closed') videoEncoder.close();
              } catch {}
              activeVideoEncoderRef.current = null;
              break;
            }
            setProgress(25);

            // Deterministic frame-by-frame loop: frameIdx = 0 .. encodeTotalFrames - 1
            for (let frameIdx = 0; frameIdx < encodeTotalFrames; frameIdx++) {
              if (abortExportRef.current || videoEncoderError) break;

              const t = frameIdx / activeEncodeFps;
              const { timestampUs, durationUs, keyFrame: isKeyFrame } = buildFrameEncodeTiming(
                frameIdx,
                activeEncodeFps,
                activeEncodeFps * 2
              );

            // Seek primary, PIP, and outgoing clips + compute any AI cutouts
            const { activeClip, prevClip, activePipsNow } = await seekAndCutoutExportMediaAtTime(
              t,
              activeVariantV1ForDraw
            );
            // Draw composite frame onto exportCanvas
            drawCompositeExportFrame(t, frameIdx);
            // Clean up temporary ImageBitmaps and VideoFrames immediately after drawing to free GPU memory
            releaseFrameExportBuffers(activeClip, prevClip, activePipsNow);

            // Construct new VideoFrame from exportCanvas
            const videoFrame = new VideoFrame(exportCanvas, {
              timestamp: timestampUs,
              duration: durationUs,
            });
            try {
              videoEncoder.encode(videoFrame, { keyFrame: isKeyFrame });
            } catch (encErr) {
              videoEncoderError = encErr instanceof Error ? encErr : new Error(String(encErr));
            } finally {
              videoFrame.close();
            }

            if (videoEncoder.encodeQueueSize > 5 && !videoEncoderError) {
              await new Promise<void>((resolve) => {
                let resolved = false;
                let timer: any = null;
                const onDone = () => {
                  if (resolved) return;
                  resolved = true;
                  if (timer) {
                    clearInterval(timer);
                    timer = null;
                  }
                  try {
                    videoEncoder.removeEventListener('dequeue', onDequeue);
                  } catch {}
                  resolve();
                };
                const onDequeue = () => {
                  if (videoEncoder.encodeQueueSize <= 2 || abortExportRef.current || videoEncoderError) {
                    onDone();
                  }
                };
                try {
                  videoEncoder.addEventListener('dequeue', onDequeue);
                } catch {}
                const bpStartMs = performance.now();
                timer = setInterval(() => {
                  if (
                    videoEncoder.encodeQueueSize <= 2 ||
                    abortExportRef.current ||
                    videoEncoderError ||
                    performance.now() - bpStartMs >= 1500
                  ) {
                    onDone();
                  }
                }, 8);
              });
            }

            if (frameIdx % Math.max(1, Math.floor(activeEncodeFps / 2)) === 0 || frameIdx === encodeTotalFrames - 1) {
              const pct = Math.min(
                96,
                Math.round(
                  25 +
                    (((vIdx - 1) * encodeTotalFrames + frameIdx) /
                      (totalVariants * encodeTotalFrames)) *
                      71
                )
              );
              setProgress(pct);
              const wallElapsedSec = Math.max(
                0.25,
                exportStartedAtRef.current > 0 ? (Date.now() - exportStartedAtRef.current) / 1000 : 1
              );
              const renderedSec = Math.max(0.05, t);
              const speedRatio = `${Math.max(0.1, renderedSec / wallElapsedSec).toFixed(1)}x`;
              setRenderStats({
                frame: frameIdx + 1,
                totalFrames: encodeTotalFrames,
                speedRatio,
              });
            }
          }

          if (abortExportRef.current) {
            if (desktopStreamId) {
              activeDesktopStreamIdRef.current = null;
              await fetch('/api/desktop/export-stream/finish', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ streamId: desktopStreamId, abort: true }),
              }).catch(() => {});
            }
            if (diskWritableStream) {
              await diskWritableStream.abort().catch(() => {});
            }
            try {
              if (videoEncoder.state !== 'closed') videoEncoder.close();
            } catch {}
            activeVideoEncoderRef.current = null;
            break;
          }

          if (videoEncoderError) {
            console.warn('[WebCodecs] Runtime VideoEncoder error, trying next fallback:', videoEncoderError);
            if (desktopStreamId) {
              activeDesktopStreamIdRef.current = null;
              await fetch('/api/desktop/export-stream/finish', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ streamId: desktopStreamId, abort: true }),
              }).catch(() => {});
            }
            if (diskWritableStream) {
              await diskWritableStream.abort().catch(() => {});
            }
            try {
              if (videoEncoder.state !== 'closed') videoEncoder.close();
            } catch {}
            activeVideoEncoderRef.current = null;
            rewindPreloadedVideos();
            continue;
          }

          setProgress(97);
          try {
            await Promise.race([
              videoEncoder.flush(),
              new Promise<void>((_, reject) =>
                setTimeout(() => reject(new Error('VideoEncoder flush timeout')), 30000)
              ),
            ]);
          } catch (flushErr) {
            console.error('[WebCodecs VideoEncoder] flush error:', flushErr);
            videoEncoderError = flushErr instanceof Error ? flushErr : new Error(String(flushErr));
          } finally {
            try {
              if (videoEncoder.state !== 'closed') videoEncoder.close();
            } catch {}
            activeVideoEncoderRef.current = null;
          }

          if (abortExportRef.current) {
            if (desktopStreamId) {
              activeDesktopStreamIdRef.current = null;
              await fetch('/api/desktop/export-stream/finish', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ streamId: desktopStreamId, abort: true }),
              }).catch(() => {});
            }
            if (diskWritableStream) {
              await diskWritableStream.abort().catch(() => {});
            }
            break;
          }
          if (videoEncoderError) {
            if (desktopStreamId) {
              activeDesktopStreamIdRef.current = null;
              await fetch('/api/desktop/export-stream/finish', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ streamId: desktopStreamId, abort: true }),
              }).catch(() => {});
            }
            if (diskWritableStream) {
              await diskWritableStream.abort().catch(() => {});
            }
            rewindPreloadedVideos();
            continue;
          }

          setProgress(98);
          muxer.finalize();

          const outName =
            desktopTargetPath
              ? desktopTargetPath.split(/[\\/]/).pop() || plannedDesktopOutName
              : streamTarget && pickedSaveFileName
              ? pickedSaveFileName
              : plannedDesktopOutName;

          if (desktopStreamTarget && desktopStreamId) {
            setProgress(99);
            await desktopWriteChain;
            if (desktopWriteFailed) {
              activeDesktopStreamIdRef.current = null;
              await fetch('/api/desktop/export-stream/finish', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ streamId: desktopStreamId, abort: true }),
              }).catch(() => {});
              throw desktopWriteFailed;
            }
            const finRes = await fetch('/api/desktop/export-stream/finish', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ streamId: desktopStreamId, abort: false }),
            });
            activeDesktopStreamIdRef.current = null;
            const finJson = await finRes.json().catch(() => null);
            const writtenBytes = Number(finJson?.fileSize || 0);
            const finalDiskPath =
              typeof finJson?.targetPath === 'string' ? finJson.targetPath : desktopTargetPath || outName;
            if (writtenBytes < 1024) {
              rewindPreloadedVideos();
              continue;
            }
            const actualMb =
              writtenBytes > 0
                ? Math.max(0.05, writtenBytes / (1024 * 1024)).toFixed(2)
                : estimatedSizeMb;
            const actualMbps =
              writtenBytes > 0
                ? ((writtenBytes * 8) / Math.max(0.5, fullTimelineSec) / 1_000_000).toFixed(1)
                : ((effectiveTargetBps / 1_000_000)).toFixed(1);
            generatedList.push({
              name: outName,
              url: '',
              localPath: finalDiskPath,
              qualitySummary: `${activeEncodeW}×${activeEncodeH} · ${activeEncodeFps} FPS · ${actualMbps} Mbps · ${fullTimelineSec.toFixed(1)}s · ${actualMb} MB · Desktop Disk`,
            });
            setSaveDestinationNotice(
              isEn ? `Saved directly to: ${finalDiskPath}` : `Đã xuất trực tiếp vào: ${finalDiskPath}`
            );
            webCodecsVariantDone = true;
            rewindPreloadedVideos();
          } else if (streamTarget && diskWritableStream) {
            await diskWritableStream.close();
            const writtenFile = await saveFileHandleRef.current?.getFile?.().catch(() => null);
            const writtenBytes = Number(writtenFile?.size || 0);
            if (writtenBytes < 1024) {
              rewindPreloadedVideos();
              continue;
            }
            const previewUrl =
              writtenFile && writtenBytes > 0 && writtenBytes <= 350 * 1024 * 1024
                ? URL.createObjectURL(writtenFile)
                : '';
            if (previewUrl) activeObjectUrlsRef.current.add(previewUrl);
            const actualMb =
              writtenBytes > 0
                ? Math.max(0.05, writtenBytes / (1024 * 1024)).toFixed(2)
                : estimatedSizeMb;
            const actualMbps =
              writtenBytes > 0
                ? ((writtenBytes * 8) / Math.max(0.5, fullTimelineSec) / 1_000_000).toFixed(1)
                : ((effectiveTargetBps / 1_000_000)).toFixed(1);
            generatedList.push({
              name: outName,
              url: previewUrl,
              qualitySummary: `${activeEncodeW}×${activeEncodeH} · ${activeEncodeFps} FPS · ${actualMbps} Mbps · ${fullTimelineSec.toFixed(1)}s · ${actualMb} MB · Disk Stream`,
            });
            setSaveDestinationNotice(
              isEn
                ? `Streamed directly to disk "${outName}" via FileSystemWritableFileStreamTarget (low RAM).`
                : `Đã ghi từng đoạn thẳng ra ổ cứng "${outName}" (Tiết kiệm RAM).`
            );
            webCodecsVariantDone = true;
            rewindPreloadedVideos();
          } else {
            const mp4Blob = new Blob([arrayTarget!.buffer], {
              type: format === 'mov' ? 'video/quicktime' : 'video/mp4',
            });
            if (mp4Blob.size < 1024) {
              rewindPreloadedVideos();
              continue;
            }
            const url = URL.createObjectURL(mp4Blob);
            activeObjectUrlsRef.current.add(url);

            const actualMb = Math.max(0.05, mp4Blob.size / (1024 * 1024)).toFixed(2);
            const actualMbps = (
              (mp4Blob.size * 8) /
              Math.max(0.5, fullTimelineSec) /
              1_000_000
            ).toFixed(1);

            const savedLocalPath = !isMobile
              ? await saveExportedBlobToDestination(
                  mp4Blob,
                  url,
                  outName,
                  totalVariants === 1 && vIdx === 1
                )
              : undefined;

            generatedList.push({
              name: outName,
              url,
              localPath: savedLocalPath,
              qualitySummary: `${activeEncodeW}×${activeEncodeH} · ${activeEncodeFps} FPS · ${actualMbps} Mbps · ${fullTimelineSec.toFixed(1)}s · ${actualMb} MB`,
            });
            webCodecsVariantDone = true;

            // Rewind preloaded videos for next variant
            rewindPreloadedVideos();
          }
          } // end candidateEncoderConfigs loop
          renderedAudioBuffer = null;
        }

        if (!abortExportRef.current && !webCodecsVariantDone && format === 'gif') {
          const gifFps = Math.max(6, Math.min(24, gifTargetFps));
          const maxGifFrames = Math.min(300, Math.max(1, Math.round(fullTimelineSec * gifFps)));
          const maxGifEdge = gifMaxEdge;
          const gifScale = Math.min(1, maxGifEdge / Math.max(renderExportW, renderExportH));
          const gifW = Math.max(2, Math.round((renderExportW * gifScale) / 2) * 2);
          const gifH = Math.max(2, Math.round((renderExportH * gifScale) / 2) * 2);
          const gifCanvas = document.createElement('canvas');
          gifCanvas.width = gifW;
          gifCanvas.height = gifH;
          const gifCtx = gifCanvas.getContext('2d', { willReadFrequently: true });

          if (gifCtx) {
            const gifFrames: GifFrameInput[] = [];
            const delayCs = Math.max(4, Math.round(100 / gifFps));
            for (let gIdx = 0; gIdx < maxGifFrames; gIdx++) {
              if (abortExportRef.current) break;
              const tSec = Math.min(fullTimelineSec - 0.01, gIdx / gifFps);
              const { activeClip, prevClip, activePipsNow } = await seekAndCutoutExportMediaAtTime(
                tSec,
                activeVariantV1ForDraw
              );
              drawCompositeExportFrame(tSec, gIdx);
              gifCtx.drawImage(exportCanvas, 0, 0, gifW, gifH);
              releaseFrameExportBuffers(activeClip, prevClip, activePipsNow);
              const imgData = gifCtx.getImageData(0, 0, gifW, gifH);
              gifFrames.push({ rgba: imgData.data, delayCs });
              setProgress(Math.min(92, Math.round(20 + (gIdx / maxGifFrames) * 72)));
            }

            if (!abortExportRef.current && gifFrames.length > 0) {
              const gifBlob = encodeRgbaFramesToGifBlob(gifFrames, gifW, gifH, delayCs);
              const gifUrl = URL.createObjectURL(gifBlob);
              activeObjectUrlsRef.current.add(gifUrl);
              const suffix = totalVariants > 1 ? `_Var${String(vIdx).padStart(2, '0')}` : '';
              const outName = `${safeFileBaseTitle}${suffix}_${gifFps}fps.gif`;
              const actualMb = Math.max(0.05, gifBlob.size / (1024 * 1024)).toFixed(2);
              const savedLocalPath = !isMobile
                ? await saveExportedBlobToDestination(
                    gifBlob,
                    gifUrl,
                    outName,
                    totalVariants === 1 && vIdx === 1
                  )
                : undefined;
              generatedList.push({
                name: outName,
                url: gifUrl,
                localPath: savedLocalPath,
                qualitySummary: `${gifW}×${gifH} GIF89a · ${gifFps} FPS · ${gifFrames.length} frames · ${actualMb} MB`,
              });
              webCodecsVariantDone = true;
            }
          }
        }

        if (!abortExportRef.current && !webCodecsVariantDone) {
          // =========================================================================
          // Fallback: MediaRecorder for legacy browsers lacking VideoEncoder
          // Unmute <video> elements captured via MediaElementAudioSourceNode (destination isn't connected to speakers)
          // =========================================================================
          if (!exportCanvas.parentNode) {
            exportCanvas.style.position = 'fixed';
            exportCanvas.style.top = '0';
            exportCanvas.style.left = '0';
            exportCanvas.style.width = '16px';
            exportCanvas.style.height = '16px';
            exportCanvas.style.opacity = '0.004';
            exportCanvas.style.pointerEvents = 'none';
            exportCanvas.style.zIndex = '44';
            document.body.appendChild(exportCanvas);
          }
          preloadedVideos.forEach((entry, clipId) => {
            const matched = clipsToPreloadVideo.find((c) => c.id === clipId);
            if (entry.el) {
              const isMuted = Boolean(matched?.muted || (matched && trackMuted[matched.trackIndex]));
              entry.el.muted = isMuted;
              entry.el.volume = isMuted ? 0 : Math.min(1, Math.max(0, (matched?.volume ?? 100) / 100));
            }
          });
          const firstClip = activeVariantV1ForDraw[0];
          if (firstClip) {
            const firstEntry = preloadedVideos.get(firstClip.id);
            if (firstEntry && firstEntry.el) {
              const startSec = Math.max(0, firstClip.sourceIn || 0);
              const spd = Math.max(0.25, Math.min(4.0, firstClip.speed || 1.0));
              firstEntry.el.playbackRate = spd;
              firstEntry.el.pause();
              firstEntry.el.currentTime = startSec;
              await new Promise<void>((resolve) => {
                let done = false;
                const finish = () => {
                  if (done) return;
                  done = true;
                  firstEntry.el.removeEventListener('seeked', finish);
                  firstEntry.el.removeEventListener('canplay', finish);
                  resolve();
                };
                firstEntry.el.addEventListener('seeked', finish, { once: true });
                firstEntry.el.addEventListener('canplay', finish, { once: true });
                window.setTimeout(finish, 350);
              });
            }
          }
          drawCompositeExportFrame(0, 0);

          const videoStream = exportCanvas.captureStream(targetFps);
          const videoTrack = videoStream.getVideoTracks()[0] as
            | (MediaStreamTrack & { requestFrame?: () => void })
            | undefined;
          if (videoTrack && typeof videoTrack.requestFrame === 'function') {
            try {
              videoTrack.requestFrame();
            } catch {
              // Ignore
            }
          }

          if (exportAudioDest && exportAudioDest.stream.getAudioTracks().length > 0) {
            exportAudioDest.stream.getAudioTracks().forEach((t) => videoStream.addTrack(t));
          } else {
            const fallbackAudioStream = webAudioEngine.getAudioStream();
            if (fallbackAudioStream) {
              fallbackAudioStream.getAudioTracks().forEach((track) => {
                if (track.readyState === 'live') {
                  videoStream.addTrack(track);
                }
              });
            }
          }

          const mp4Candidates = [
            'video/mp4;codecs=avc1.640034,mp4a.40.2',
            'video/mp4;codecs=avc1.640028,mp4a.40.2',
            'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
            'video/mp4;codecs=avc1.640028',
            'video/mp4;codecs=avc1',
            'video/mp4;codecs=h264',
            'video/mp4',
          ];
          const webmCandidates = [
            'video/webm;codecs=vp9,opus',
            'video/webm;codecs=vp9',
            'video/webm;codecs=h264',
            'video/webm;codecs=vp8,opus',
            'video/webm;codecs=vp8',
            'video/webm',
          ];
          const preferredMimeCandidates =
            format === 'mp4' || format === 'mov'
              ? [...mp4Candidates, ...webmCandidates]
              : [...webmCandidates, ...mp4Candidates];

          const mimeType =
            preferredMimeCandidates.find(
              (m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)
            ) || '';

          const buildRecorder = (bps: number): MediaRecorder => {
            if (mimeType) {
              return new MediaRecorder(videoStream, {
                mimeType,
                videoBitsPerSecond: bps,
                audioBitsPerSecond: 192_000,
              });
            }
            return new MediaRecorder(videoStream, {
              videoBitsPerSecond: bps,
              audioBitsPerSecond: 192_000,
            });
          };

          const testBitrates = [
            effectiveTargetBps,
            Math.round(effectiveTargetBps * 0.85),
            12_000_000,
            10_000_000,
            8_000_000,
          ];
          let recorder: MediaRecorder | null = null;
          for (const bps of testBitrates) {
            try {
              recorder = buildRecorder(bps);
              break;
            } catch {
              // try next bitrate level
            }
          }
          if (!recorder) {
            try {
              recorder = new MediaRecorder(videoStream, {
                videoBitsPerSecond: Math.max(8_000_000, effectiveTargetBps),
              });
            } catch {
              recorder = new MediaRecorder(videoStream);
            }
          }
          activeRecorderRef.current = recorder;

          const actualMime = recorder.mimeType || mimeType || 'video/mp4';
          const chunks: BlobPart[] = [];
          recorder.ondataavailable = (e) => {
            if (e.data && e.data.size > 0) {
              chunks.push(e.data);
            }
          };

          const renderCompletePromise = new Promise<Blob>((resolve, reject) => {
            recorder.onstop = () => {
              resolve(new Blob(chunks, { type: actualMime }));
            };
            recorder.onerror = (e) => {
              reject(new Error(`MediaRecorder error: ${(e as any)?.error?.message || 'unknown'}`));
            };
          });

          let recordStartMs = performance.now();
          if (firstClip) {
            const firstEntry = preloadedVideos.get(firstClip.id);
            if (firstEntry && firstEntry.el) {
              const startSec = Math.max(0, firstClip.sourceIn || 0);
              const spd = Math.max(0.25, Math.min(4.0, firstClip.speed || 1.0));
              firstEntry.el.playbackRate = spd;
              firstEntry.el.currentTime = startSec;

              await new Promise<void>((resolve) => {
                let settled = false;
                const finish = () => {
                  if (settled) return;
                  settled = true;
                  firstEntry.el.removeEventListener('playing', finish);
                  firstEntry.el.removeEventListener('timeupdate', onTimeUpdate);
                  resolve();
                };
                const onTimeUpdate = () => {
                  if (firstEntry.el.currentTime > startSec) {
                    finish();
                  }
                };
                firstEntry.el.addEventListener('playing', finish, { once: true });
                firstEntry.el.addEventListener('timeupdate', onTimeUpdate);
                firstEntry.el.play().catch(() => finish());
                window.setTimeout(finish, 600);
              });

              const currentMediaOffset = Math.max(0, firstEntry.el.currentTime - startSec);
              recordStartMs = performance.now() - (currentMediaOffset / spd) * 1000;
            }
          }

          drawCompositeExportFrame(0, 0);
          if (videoTrack && typeof videoTrack.requestFrame === 'function') {
            try {
              videoTrack.requestFrame();
            } catch {
              // Ignore
            }
          }

          recorder.start(250);
          let frameCounter = 0;
          let lastProgressUpdateMs = 0;

          while (!abortExportRef.current) {
            const nowMs = performance.now();
            const elapsedSec = (nowMs - recordStartMs) / 1000;
            if (elapsedSec >= fullTimelineSec) {
              break;
            }

            for (let vClipIdx = 0; vClipIdx < activeVariantV1ForDraw.length; vClipIdx++) {
              const vClip = activeVariantV1ForDraw[vClipIdx];
              const nextVClip = activeVariantV1ForDraw[vClipIdx + 1];
              const entry = preloadedVideos.get(vClip.id);
              if (!entry) continue;
              const { el, gainNode } = entry;
              const isClipActive =
                elapsedSec >= vClip.startTime - 0.02 &&
                elapsedSec < vClip.startTime + vClip.duration + 0.02;
              const isUpcomingSoon =
                !isClipActive &&
                elapsedSec >= vClip.startTime - 0.45 &&
                elapsedSec < vClip.startTime - 0.02;

              if (isClipActive) {
                const clipOffset = Math.max(0, elapsedSec - vClip.startTime);
                const videoSampleOffset = computeTransitionPreRollSampleOffset(vClip, clipOffset);
                const { targetMediaTime } = sampleSourceTimeWithSpeedCurve(
                  vClip,
                  videoSampleOffset
                );
                const { instantaneousRate: spd } = sampleSourceTimeWithSpeedCurve(vClip, clipOffset);
                if (gainNode && exportAudioCtx) {
                  const vInterp = interpolateClipAtPlayhead(vClip, elapsedSec);
                  const baseGain = vClip.muted || trackMuted[vClip.trackIndex]
                    ? 0
                    : Math.max(0, Math.min(2, (vInterp.volume ?? vClip.volume ?? 100) / 100));
                  const seamMult = computeClipAudioFadeAndCrossfadeGain(
                    vClip,
                    nextVClip,
                    clipOffset
                  );
                  const duckMult =
                    vClip.audioDucking
                      ? computeAutoDuckingGainAtTime(vClip, elapsedSec, filterAutoDuckingGuideClips(activeVariantClipsForDraw, trackMuted))
                      : 1;
                  gainNode.gain.setValueAtTime(
                    baseGain * seamMult * duckMult,
                    exportAudioCtx.currentTime
                  );
                }
                if (el.paused) {
                  el.play().catch(() => {});
                }
                const timeDiff = el.currentTime - targetMediaTime;
                if (Math.abs(timeDiff) > 0.35 && !el.seeking) {
                  try {
                    el.currentTime = targetMediaTime;
                  } catch {
                    // Ignore
                  }
                } else if (Math.abs(timeDiff) > 0.04) {
                  const rateAdj = Math.max(-0.25, Math.min(0.25, -timeDiff * 0.6));
                  el.playbackRate = Math.max(0.25, Math.min(4.0, spd * (1 + rateAdj)));
                } else if (Math.abs(el.playbackRate - spd) > 0.01) {
                  el.playbackRate = spd;
                }
              } else if (isUpcomingSoon) {
                if (gainNode && exportAudioCtx) {
                  gainNode.gain.setValueAtTime(0, exportAudioCtx.currentTime);
                }
                const targetStart = Math.max(0, vClip.sourceIn || 0);
                if (Math.abs(el.currentTime - targetStart) > 0.25 && !el.seeking) {
                  try {
                    el.currentTime = targetStart;
                  } catch {
                    // Ignore
                  }
                }
              } else {
                if (gainNode && exportAudioCtx) {
                  gainNode.gain.setValueAtTime(0, exportAudioCtx.currentTime);
                }
                if (!el.paused) {
                  el.pause();
                }
              }
            }

            for (const pipClip of activePipClips) {
              const pEntry = preloadedVideos.get(pipClip.id);
              if (!pEntry || pEntry.img) continue;
              const { el, gainNode } = pEntry;
              const isPipActive =
                elapsedSec >= pipClip.startTime - 0.02 &&
                elapsedSec < pipClip.startTime + pipClip.duration + 0.02;
              if (isPipActive) {
                const pipOffset = Math.max(0, elapsedSec - pipClip.startTime);
                const { targetMediaTime, instantaneousRate: spd } = sampleSourceTimeWithSpeedCurve(
                  pipClip,
                  pipOffset
                );
                if (gainNode && exportAudioCtx) {
                  const baseGain =
                    pipClip.muted || trackMuted[pipClip.trackIndex]
                      ? 0
                      : Math.max(0, Math.min(2, (pipClip.volume ?? 100) / 100));
                  gainNode.gain.setValueAtTime(baseGain, exportAudioCtx.currentTime);
                }
                if (el.paused) {
                  el.play().catch(() => {});
                }
                const timeDiff = el.currentTime - targetMediaTime;
                if (Math.abs(timeDiff) > 0.35 && !el.seeking) {
                  try {
                    el.currentTime = targetMediaTime;
                  } catch {
                    // Ignore
                  }
                } else if (Math.abs(timeDiff) > 0.04) {
                  const rateAdj = Math.max(-0.25, Math.min(0.25, -timeDiff * 0.6));
                  el.playbackRate = Math.max(0.25, Math.min(4.0, spd * (1 + rateAdj)));
                } else if (Math.abs(el.playbackRate - spd) > 0.01) {
                  el.playbackRate = spd;
                }
              } else {
                if (gainNode && exportAudioCtx) {
                  gainNode.gain.setValueAtTime(0, exportAudioCtx.currentTime);
                }
                if (!el.paused) {
                  el.pause();
                }
              }
            }

            for (const aClip of activeAudioClips) {
              const entry = preloadedAudios.get(aClip.id);
              if (!entry) continue;
              const { el, gainNode } = entry;
              const isAudioActive =
                elapsedSec >= aClip.startTime - 0.02 &&
                elapsedSec < aClip.startTime + aClip.duration + 0.02;
              if (isAudioActive) {
                const clipOffset = Math.max(0, elapsedSec - aClip.startTime);
                const spd = Math.max(0.25, Math.min(4.0, aClip.speed || 1.0));
                const targetMediaTime = aClip.reversed
                  ? Math.max(0, (aClip.sourceIn || 0) + Math.max(0, aClip.duration - clipOffset) * spd)
                  : (aClip.sourceIn || 0) + clipOffset * spd;
                if (Math.abs(el.playbackRate - spd) > 0.01) {
                  try {
                    el.playbackRate = spd;
                  } catch {
                    // Ignore
                  }
                }
                if (gainNode && exportAudioCtx) {
                  const aInterp = interpolateClipAtPlayhead(aClip, elapsedSec);
                  let targetGain =
                    aClip.muted || trackMuted[aClip.trackIndex]
                      ? 0
                      : Math.max(0, Math.min(2, (aInterp.volume ?? aClip.volume ?? 100) / 100));
                  if (aClip.audioDucking) {
                    targetGain *= computeAutoDuckingGainAtTime(
                      aClip,
                      elapsedSec,
                      filterAutoDuckingGuideClips(activeVariantClipsForDraw, trackMuted)
                    );
                  }
                  if (aClip.fadeIn && aClip.fadeIn > 0 && clipOffset < aClip.fadeIn) {
                    targetGain *= clipOffset / aClip.fadeIn;
                  }
                  const remAud = aClip.duration - clipOffset;
                  if (aClip.fadeOut && aClip.fadeOut > 0 && remAud < aClip.fadeOut) {
                    targetGain *= Math.max(0, remAud / aClip.fadeOut);
                  }
                  gainNode.gain.setValueAtTime(targetGain, exportAudioCtx.currentTime);
                }
                if (Math.abs(el.currentTime - targetMediaTime) > 0.75 && !el.seeking) {
                  try {
                    el.currentTime = targetMediaTime;
                  } catch {
                    // Ignore
                  }
                }
                if (el.paused) {
                  el.play().catch(() => {});
                }
              } else if (!el.paused) {
                el.pause();
              }
            }

            drawCompositeExportFrame(elapsedSec, frameCounter++);
            if (videoTrack && typeof videoTrack.requestFrame === 'function') {
              try {
                videoTrack.requestFrame();
              } catch {
                // Ignore
              }
            }

            if (nowMs - lastProgressUpdateMs >= 180) {
              lastProgressUpdateMs = nowMs;
              const pct = Math.min(
                98,
                Math.round(
                  18 +
                    (((vIdx - 1) * fullTimelineSec + elapsedSec) /
                      (totalVariants * fullTimelineSec)) *
                      80
                )
              );
              setProgress(Math.max(18, pct));
            }

            const nextTargetTimeMs = recordStartMs + frameCounter * (1000 / targetFps);
            const curTimeMs = performance.now();
            const sleepMs = Math.max(0, Math.round(nextTargetTimeMs - curTimeMs));
            if (sleepMs > 0) {
              await new Promise((r) => setTimeout(r, sleepMs));
            } else {
              await new Promise((r) => setTimeout(r, 0));
            }
          }

          if (recorder.state !== 'inactive') {
            try {
              recorder.requestData();
            } catch {
              // Ignore
            }
            await new Promise((r) => setTimeout(r, 60));
            if ((recorder as MediaRecorder).state !== 'inactive') {
              recorder.stop();
            }
          }
          activeRecorderRef.current = null;

          if (abortExportRef.current) break;

          const rawVideoBlob = await renderCompletePromise;
          if (abortExportRef.current) break;

          try {
            videoStream.getTracks().forEach((t) => t.stop());
          } catch {
            // Ignore
          }

          preloadedVideos.forEach((entry) => {
            try {
              if (entry.activeBitmap) {
                entry.activeBitmap.close();
                entry.activeBitmap = null;
              }
              if (entry.activeFrame) {
                try { entry.activeFrame.close(); } catch {}
                entry.activeFrame = null;
              }
              entry.el.pause();
              entry.el.currentTime = 0;
            } catch {
              // Ignore
            }
          });
          preloadedAudios.forEach(({ el }) => {
            try {
              el.pause();
              el.currentTime = 0;
            } catch {
              // Ignore
            }
          });

          const isRecordedWebm = (recorder.mimeType || mimeType).toLowerCase().includes('webm');
          const videoBlob = isRecordedWebm
            ? await patchMediaRecorderBlobDuration(rawVideoBlob, fullTimelineSec)
            : rawVideoBlob;
          const url = URL.createObjectURL(videoBlob);
          activeObjectUrlsRef.current.add(url);
          const suffix = totalVariants > 1 ? `_Var${String(vIdx).padStart(2, '0')}` : '';
          const isActualWebm = (recorder.mimeType || mimeType).toLowerCase().includes('webm');
          if (isActualWebm && saveFileHandleRef.current) {
            // Prevent writing WebM bytes into a user-selected .mp4/.mov FileSystemFileHandle
            saveFileHandleRef.current = null;
          }
          const ext = isActualWebm ? 'webm' : (format === 'gif' ? 'webm' : format);
          const outName = `${safeFileBaseTitle}${suffix}_${resolution}_${exportSpec.fps}fps.${ext}`;
          const actualMb = Math.max(0.05, videoBlob.size / (1024 * 1024)).toFixed(2);
          const actualMbps = (
            (videoBlob.size * 8) /
            Math.max(0.5, fullTimelineSec) /
            1_000_000
          ).toFixed(1);
          const savedLocalPath = !isMobile
            ? await saveExportedBlobToDestination(
                videoBlob,
                url,
                outName,
                totalVariants === 1 && vIdx === 1
              )
            : undefined;
          generatedList.push({
            name: outName,
            url,
            localPath: savedLocalPath,
            qualitySummary: `${renderExportW}×${renderExportH} · ${exportSpec.fps} FPS · ${actualMbps} Mbps · ${fullTimelineSec.toFixed(1)}s · ${actualMb} MB`,
          });
        }
      }

      if (!abortExportRef.current) {
        if (generatedList.length === 0) {
          throw new Error(
            isEn
              ? 'No video output produced by device encoder'
              : 'Bộ mã hóa thiết bị không tạo được tệp đầu ra'
          );
        }
        setExportedFiles(generatedList);
        setProgress(100);
      }
    } catch (exportErr) {
      if (!abortExportRef.current) {
        const msg = exportErr instanceof Error ? exportErr.message : String(exportErr);
        setCancelNotice(
          isEn
            ? `Export failed on this device (${msg}). Try 1080p / 30fps.`
            : `Thiết bị không hỗ trợ xuất cấu hình này (${msg}). Hãy thử 1080p / 30fps.`
        );
        setProgress(0);
      }
    } finally {
      if (exportRunIdRef.current === myRunId) {
        disposeVfx3dInstancesForSurface('export');
        cleanupPreloadedMedia();
        try {
          exportCanvas.width = 1;
          exportCanvas.height = 1;
        } catch {
          // Ignore
        }
        stopAudioKeepAlive();
        stopAudioKeepAliveRef.current = null;
        activeRecorderRef.current = null;
        activeVideoEncoderRef.current = null;
        activeAudioEncoderRef.current = null;
        onLockExportDimensions?.(null);
        setIsRendering(false);
      }
    }
  };

  const handleDownloadFfmpegScript = () => {
    const ratioForFfmpeg: '16:9' | '9:16' = aspectRatio === '9:16' ? '9:16' : '16:9';
    const cmdBody = buildFfmpegMatrixCommand(
      clips,
      {
        ...antiDetect,
        variantCount: Math.max(1, batchVariantCount),
        crf: crfValue,
        preset: 'slow',
      },
      ratioForFfmpeg,
      fastCopyMode
    );

    const header =
      scriptOs === 'bat'
        ? `@echo off\r\nREM TDOCUT — Studio FFmpeg Export Script (${antiDetect.gpuEncoder} / -crf ${crfValue} -preset slow)\r\nREM Project: ${title}\r\n\r\n`
        : `#!/usr/bin/env bash\n# TDOCUT — Studio FFmpeg Export Script (${antiDetect.gpuEncoder} / -crf ${crfValue} -preset slow)\n# Project: ${title}\n\n`;

    const fullScript = `${header}${cmdBody}\n`;
    downloadSidecarBlob(`${safeFileBaseTitle}_TDOCut_FFmpeg.${scriptOs}`, fullScript);
  };

  // Dedicated Mobile Export Bottom Sheet (Matching CapCut Mobile aesthetics)
  if (isMobile) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isEn ? 'Mobile Export Window' : 'Xuất video'}
        onClick={(e) => {
          if (e.target === e.currentTarget && !isRendering) handleModalClose();
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || isRendering) return;
          const target = e.target as HTMLElement | null;
          if (
            target &&
            (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A'].includes(target.tagName) ||
              target.isContentEditable)
          ) {
            return;
          }
          e.preventDefault();
          handleStartRealVideoExport();
        }}
        className="fixed inset-0 z-[110] flex flex-col justify-end sm:justify-center items-center bg-black/85 backdrop-blur-sm p-0 sm:p-4 text-xs text-[#E4E4E7]"
      >
        <div className="w-full max-w-[480px] bg-[#18181E] border-t sm:border border-[#2C2C36] rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] sm:max-h-[85vh]">
          {/* Mobile Header */}
          <div className="flex items-center justify-between px-4 py-3.5 bg-[#202028] border-b border-[#2C2C36] shrink-0">
            <div className="flex items-center gap-2 font-bold text-sm text-white">
              <Film className="w-4 h-4 text-[#00CAE0]" />
              <span>{isEn ? 'Export Video' : 'Xuất video'}</span>
            </div>
            <button
              type="button"
              onClick={handleModalClose}
              aria-label={isEn ? 'Close export' : 'Đóng'}
              className="p-1.5 text-[#A1A1AA] hover:text-white rounded-full bg-[#2C2C36]/50 active:bg-[#383846] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Mobile Body: Vertical Scroll */}
          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
            {/* Top Preview & Title Card */}
            <div className="flex items-center gap-3 p-2.5 bg-[#202028] border border-[#2C2C36] rounded-xl">
              <div
                style={
                  effectiveCoverUrl
                    ? {
                        backgroundImage: `url(${effectiveCoverUrl})`,
                        backgroundSize: 'cover',
                        backgroundPosition: 'center',
                      }
                    : {
                        background: 'linear-gradient(135deg, #0D9488 0%, #1E1B4B 55%, #090D16 100%)',
                      }
                }
                className="w-14 h-18 rounded-lg border border-[#3A3A48] shrink-0 overflow-hidden relative flex items-end justify-center shadow-md"
              >
                <span className="absolute top-1 left-1 px-1 py-0.2 text-[8px] font-mono bg-black/70 text-[#00CAE0] rounded">
                  {aspectRatio === 'original' ? 'Gốc' : aspectRatio}
                </span>
                {coverTextOverlay && (
                  <span
                    style={{ color: coverTemplateColor }}
                    className="text-[9px] font-black truncate max-w-[90%] mb-1 px-1 bg-black/75 rounded"
                  >
                    {coverTextOverlay}
                  </span>
                )}
              </div>
              <div className="flex-1 min-w-0 space-y-1">
                <input
                  type="text"
                  aria-label={isEn ? 'Export project name' : 'Tên tệp xuất video'}
                  value={title}
                  placeholder={isEn ? 'Enter project name' : 'Nhập tên dự án'}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-2 py-1 bg-[#141418] border border-[#32323C] rounded text-white text-xs font-semibold focus:border-[#00CAE0] outline-none"
                />
                <div className="text-[11px] text-[#A1A1AA] flex items-center gap-1.5">
                  <span data-testid="export-quality-spec" className="text-[#00CAE0] font-mono font-bold">
                    {targetExportW}×{targetExportH}
                  </span>
                  <span>•</span>
                  <span>{exportSpec.fps} FPS</span>
                  <span>•</span>
                  <span>{totalDuration.toFixed(1)}s</span>
                </div>
                <div className="text-[10px] text-[#9CA3AF]">
                  {isEn ? 'Est. size:' : 'Dung lượng ước tính:'}{' '}
                  <span data-testid="export-estimated-size" className="text-[#00CAE0] font-mono font-bold">
                    ~{estimatedSizeMb} MB
                  </span>
                </div>
              </div>
            </div>

            {/* Social Platform One-Click Export Presets */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold text-[#D4D4D8]">
                {isEn ? 'Quick Social Presets' : 'Cấu hình Nhanh Mạng Xã Hội'}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { label: 'TikTok 1080p 60', res: '1080p', f: '60fps', bm: 'higher', fmt: 'mp4', cd: 'h264' },
                    { label: 'YouTube 1080p', res: '1080p', f: '30fps', bm: 'recommended', fmt: 'mp4', cd: 'h264' },
                    { label: 'YouTube 4K', res: '4K', f: '60fps', bm: 'higher', fmt: 'mp4', cd: 'h264' },
                    { label: 'Reels 1080p', res: '1080p', f: '30fps', bm: 'higher', fmt: 'mp4', cd: 'h264' },
                    { label: 'Nhẹ <25MB', res: '720p', f: '30fps', bm: 'lower', fmt: 'mp4', cd: 'h264' },
                  ] as const
                ).map((preset) => {
                  const lockedPreset = !isAuthenticated && preset.res !== '720p';
                  const isActivePreset =
                    !lockedPreset &&
                    resolution === preset.res &&
                    fps === preset.f &&
                    bitrateMode === preset.bm &&
                    format === preset.fmt;
                  return (
                  <button
                    key={`mob-${preset.label}`}
                    type="button"
                    aria-pressed={isActivePreset}
                    aria-label={isEn ? `Apply preset ${preset.label}` : `Chọn cấu hình nhanh ${preset.label}`}
                    title={isEn ? `Apply preset ${preset.label}` : `Áp dụng nhanh ${preset.label}`}
                    onClick={() => {
                      if (lockedPreset) {
                        onClose();
                        onRequireAuth?.();
                        return;
                      }
                      setExportVideoChecked(true);
                      setResolution(preset.res);
                      setFps(preset.f);
                      setBitrateMode(preset.bm);
                      setFormat(preset.fmt);
                      setCodec(preset.cd);
                    }}
                    className={`px-2 py-1 rounded-md text-[10px] font-semibold border cursor-pointer ${
                      isActivePreset
                        ? 'bg-[#00CAE0]/20 border-[#00CAE0] text-[#00CAE0]'
                        : lockedPreset
                        ? 'bg-[#181920] border-[#2C2C36] text-[#71717A] opacity-80'
                        : 'bg-[#202028] border-[#2C2C36] text-[#D4D4D8]'
                    }`}
                  >
                    {lockedPreset ? `${preset.label} 🔒` : preset.label}
                  </button>
                  );
                })}
              </div>
            </div>

            {clips.length === 0 && (
              <div
                role="status"
                className="p-2.5 rounded-lg bg-amber-500/15 border border-amber-500/40 flex items-center gap-2 text-[11px] text-amber-200"
              >
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  {isEn
                    ? 'No clips on Timeline yet — import video or images before exporting.'
                    : 'Chưa có clip nào trên Timeline — hãy thêm video hoặc ảnh trước khi xuất.'}
                </span>
              </div>
            )}
            {clips.length > 0 && (() => {
              const qcReport = runTimelineQualityControl(clips, {
                aspectRatio: aspectRatio === 'original' ? effectiveAspectRatio : aspectRatio,
                trackMuted,
                trackHidden,
              });
              if (qcReport.passed) {
                return (
                  <div
                    data-testid="export-qc-banner"
                    className="px-3 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between gap-2 text-[11px] text-emerald-300"
                  >
                    <span className="font-semibold">
                      {isEn
                        ? '✓ Timeline QC Passed — No black gaps, audio clipping, or safe-zone overflow.'
                        : '✓ Đạt chuẩn QC Timeline — Không có khung hình đen, méo tiếng hay chữ tràn vùng an toàn.'}
                    </span>
                  </div>
                );
              }
              return (
                <div
                  data-testid="export-qc-banner"
                  className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/35 space-y-1.5 text-[11px]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-semibold text-amber-300">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span>
                        {isEn
                          ? `Timeline QC Check: ${qcReport.findings.length} issue(s) detected`
                          : `Kiểm tra QC Timeline: Phát hiện ${qcReport.findings.length} điểm cần lưu ý`}
                      </span>
                    </div>
                    {qcReport.autoFixableCount > 0 && onAutoFixQcIssues && (
                      <button
                        type="button"
                        onClick={() =>
                          onAutoFixQcIssues(
                            aspectRatio === 'original' ? effectiveAspectRatio : aspectRatio
                          )
                        }
                        className="px-2.5 py-1 rounded bg-[#00CAE0] hover:bg-[#19D9EE] text-[#071013] font-bold text-[10px] cursor-pointer shrink-0"
                      >
                        {isEn
                          ? `⚡ Auto-Fix (${qcReport.autoFixableCount})`
                          : `⚡ Tự sửa nhanh (${qcReport.autoFixableCount})`}
                      </button>
                    )}
                  </div>
                  <ul className="space-y-0.5 text-[10.5px] text-amber-200/90 pl-1">
                    {qcReport.findings.slice(0, 4).map((item) => (
                      <li key={item.id} className="flex items-start gap-1.5">
                        <span className="shrink-0">•</span>
                        <span>{isEn ? item.messageEn : item.messageVi}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })()}

            {/* Resolution Segmented Control */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold text-[#D4D4D8]">
                {isEn ? 'Resolution' : 'Độ phân giải'}
              </span>
              <div className="grid grid-cols-5 gap-1.5">
                {(['480p', '720p', '1080p', '2K', '4K'] as const).map((r) => {
                  const locked = !isAuthenticated && (r === '1080p' || r === '2K' || r === '4K');
                  const active = resolution === r;
                  return (
                    <button
                      key={r}
                      type="button"
                      aria-pressed={active}
                      aria-label={isEn ? `Resolution ${r}` : `Độ phân giải ${r}`}
                      onClick={() => {
                        if (locked) {
                          onClose();
                          onRequireAuth?.();
                          return;
                        }
                        setResolution(r);
                        onResolutionChange?.(r);
                      }}
                      className={`py-2 text-xs font-bold rounded-lg transition-all border cursor-pointer ${
                        active
                          ? 'bg-[#00CAE0] text-black border-[#00CAE0] shadow-md shadow-[#00CAE0]/20'
                          : locked
                          ? 'bg-[#181920] text-[#71717A] border-[#2C2C36] opacity-75'
                          : 'bg-[#202028] text-[#D4D4D8] border-[#2C2C36] hover:bg-[#282834]'
                      }`}
                    >
                      {locked ? `${r.toUpperCase()} 🔒` : r.toUpperCase()}
                    </button>
                  );
                })}
              </div>
              {!isAuthenticated && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onRequireAuth?.();
                  }}
                  className="w-full py-2 px-3 rounded-lg bg-[#00CAE0] hover:bg-[#00D8EE] text-[#071013] text-[11px] font-bold text-center cursor-pointer transition-colors"
                >
                  {isEn
                    ? 'Sign in free to unlock 1080p & Remove Watermark'
                    : 'Đăng nhập miễn phí để mở khóa 1080p & Xóa Watermark'}
                </button>
              )}
              {resolution === '4K' && (
                <div className="p-2 rounded-lg bg-amber-500/15 border border-amber-500/40 flex items-center justify-between gap-2 text-[10.5px] text-amber-300">
                  <span>
                    {isEn
                      ? '4K encoding uses high RAM on mobile devices. 1080p is recommended.'
                      : 'Xuất 4K tiêu tốn rất nhiều RAM trên điện thoại. Khuyên dùng 1080p để tránh văng trình duyệt.'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setResolution('1080p');
                      onResolutionChange?.('1080p');
                    }}
                    aria-label={isEn ? 'Switch resolution to 1080p' : 'Chuyển độ phân giải về 1080P'}
                    className="px-2 py-0.5 rounded bg-amber-400 text-black font-bold shrink-0 cursor-pointer"
                  >
                    1080P
                  </button>
                </div>
              )}
            </div>

            {/* Frame Rate Segmented Control */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold text-[#D4D4D8]">
                {isEn ? 'Frame Rate' : 'Tốc độ khung hình'}
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {(['24fps', '30fps', '60fps'] as const).map((f) => {
                  const active = fps === f;
                  return (
                    <button
                      key={f}
                      type="button"
                      aria-pressed={active}
                      aria-label={isEn ? `Frame rate ${f}` : `Tốc độ khung hình ${f}`}
                      onClick={() => setFps(f)}
                      className={`py-2 text-xs font-bold rounded-lg transition-all border ${
                        active
                          ? 'bg-[#00CAE0] text-black border-[#00CAE0] shadow-md shadow-[#00CAE0]/20'
                          : 'bg-[#202028] text-[#D4D4D8] border-[#2C2C36] hover:bg-[#282834]'
                      }`}
                    >
                      {f.replace('fps', ' FPS')}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Quality / Bitrate Segmented Control */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold text-[#D4D4D8]">
                {isEn ? 'Bitrate / Quality' : 'Chất lượng / Tốc độ mã'}
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { id: 'lower', label: isEn ? 'Compact' : 'Nhẹ máy' },
                  { id: 'recommended', label: isEn ? 'Standard' : 'Tiêu chuẩn' },
                  { id: 'higher', label: isEn ? 'High Quality' : 'Chất lượng cao' },
                ].map((b) => {
                  const active = bitrateMode === b.id;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      aria-pressed={active}
                      aria-label={isEn ? `Quality ${b.label}` : `Chất lượng ${b.label}`}
                      onClick={() => setBitrateMode(b.id as 'lower' | 'recommended' | 'higher')}
                      className={`py-2 text-xs font-bold rounded-lg transition-all border ${
                        active
                          ? 'bg-[#00CAE0] text-black border-[#00CAE0] shadow-md shadow-[#00CAE0]/20'
                          : 'bg-[#202028] text-[#D4D4D8] border-[#2C2C36] hover:bg-[#282834]'
                      }`}
                    >
                      {b.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Format Selection (MP4 / MOV) */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold text-[#D4D4D8]">
                {isEn ? 'Format' : 'Định dạng tệp'}
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {(['mp4', 'mov', 'webm'] as const).map((fmt) => {
                  const active = format === fmt;
                  return (
                    <button
                      key={fmt}
                      type="button"
                      aria-pressed={active}
                      aria-label={isEn ? `Container format ${fmt.toUpperCase()}` : `Định dạng tệp ${fmt.toUpperCase()}`}
                      onClick={() => setFormat(fmt)}
                      className={`py-2 text-xs font-bold rounded-lg transition-all border ${
                        active
                          ? 'bg-[#00CAE0] text-black border-[#00CAE0] shadow-md shadow-[#00CAE0]/20'
                          : 'bg-[#202028] text-[#D4D4D8] border-[#2C2C36] hover:bg-[#282834]'
                      }`}
                    >
                      {fmt.toUpperCase()}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Extra Audio & Subtitle Export Toggles on Mobile */}
            <div className="grid grid-cols-2 gap-2">
              <label className="flex items-center gap-2 px-2.5 py-2 rounded-lg bg-[#202028] border border-[#2C2C36] text-[11px] font-semibold text-[#D4D4D8] cursor-pointer">
                <input
                  type="checkbox"
                  checked={exportAudioChecked}
                  onChange={(e) => setExportAudioChecked(e.target.checked)}
                  className="accent-[#00CAE0]"
                />
                <span>
                  {isEn
                    ? `Export Audio (.${resolvedAudioSpec.extension})`
                    : `Kèm âm thanh (.${resolvedAudioSpec.extension})`}
                </span>
              </label>
              <label className="flex items-center gap-2 px-2.5 py-2 rounded-lg bg-[#202028] border border-[#2C2C36] text-[11px] font-semibold text-[#D4D4D8] cursor-pointer">
                <input
                  type="checkbox"
                  checked={exportCaptionChecked}
                  onChange={(e) => setExportCaptionChecked(e.target.checked)}
                  className="accent-[#00CAE0]"
                />
                <span>{isEn ? 'Subtitles (.srt)' : 'Kèm phụ đề (.srt)'}</span>
              </label>
            </div>
            <button
              type="button"
              disabled={clips.length === 0}
              onClick={onDownloadCapCutDraft}
              className="w-full py-2 px-3 rounded-lg bg-[#1C1D26] border border-[#353746] hover:border-[#00CAE0] disabled:opacity-40 text-[11px] font-semibold text-[#D4D4D8] flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5 text-[#00CAE0]" />
              <span>{isEn ? 'Export CapCut Draft (.json)' : 'Xuất Dự án CapCut đa rãnh (.json)'}</span>
            </button>

            {/* Live Progress Bar when Rendering */}
            {isRendering && (
              <div className="p-3 bg-[#202028] border border-[#00CAE0]/50 rounded-xl space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2 font-bold text-[#00CAE0]">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>{isEn ? 'Exporting video...' : 'Đang xuất video...'}</span>
                  </div>
                  <span className="font-mono font-bold text-white text-sm">{progress}%</span>
                </div>
                {renderStats && (
                  <div className="flex items-center justify-between text-[10px] font-mono text-[#9CA3AF]">
                    <span>Frame {renderStats.frame}/{renderStats.totalFrames}</span>
                    <span className="text-emerald-400">Speed {renderStats.speedRatio}</span>
                  </div>
                )}
                <div className="w-full h-2.5 bg-[#141418] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[#00CAE0] to-[#38BDF8] transition-all duration-150"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <p className="text-[10px] text-[#A1A1AA] text-center">
                  {isEn
                    ? 'Please keep this screen open and do not close browser'
                    : 'Vui lòng giữ nguyên màn hình và không đóng trình duyệt'}
                </p>
              </div>
            )}

            {/* Cancel / Error Notice on Mobile */}
            {cancelNotice && !isRendering && (
              <div className="p-3 bg-[#2B171A] border border-[#EF4444]/60 rounded-xl flex items-start gap-2 text-xs text-[#FCA5A5]">
                <AlertTriangle className="w-4 h-4 shrink-0 text-[#EF4444] mt-0.5" />
                <span>{cancelNotice}</span>
              </div>
            )}

            {/* Exported Video Done Box */}
            {exportedFiles.length > 0 && !isRendering && (
              <div
                ref={mobileDoneBoxRef}
                className="p-3 bg-[#1A2624] border border-[#00CAE0] rounded-xl space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2 text-xs font-bold text-[#00CAE0]">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      {exportedFiles.length > 1
                        ? isEn
                          ? `Exported ${exportedFiles.length} videos successfully!`
                          : `Đã xuất ${exportedFiles.length} video thành công!`
                        : isEn
                        ? 'Video exported successfully!'
                        : 'Đã xuất video thành công!'}
                    </span>
                  </div>
                </div>
                {exportedFiles.map((f, fIdx) => (
                  <div key={`${f.name}-${fIdx}`} className="space-y-2 pt-1 border-t border-white/10 first:border-t-0 first:pt-0">
                    {f.qualitySummary && (
                      <div className="text-[10px] font-mono text-[#A1A1AA]">
                        {f.name} · {f.qualitySummary}
                      </div>
                    )}
                    {f.url && fIdx === 0 && (
                      <video
                        src={toSafePlaybackUrl(f.url) || undefined}
                        controls
                        playsInline
                        className="w-full max-h-48 rounded-lg bg-black object-contain"
                      />
                    )}
                    {f.url && (
                      <a
                        href={toSafePlaybackUrl(f.url) || undefined}
                        download={f.name}
                        className="w-full py-2.5 bg-[#00CAE0] hover:bg-[#00c4ae] active:scale-[0.98] text-black font-extrabold text-xs rounded-lg flex items-center justify-center gap-1.5 transition"
                      >
                        <Download className="w-4 h-4" />
                        <span>
                          {exportedFiles.length > 1
                            ? isEn
                              ? `Download ${f.name}`
                              : `Tải xuống ${f.name}`
                            : isEn
                            ? 'Download Video to Phone'
                            : 'Lưu video vào điện thoại'}
                        </span>
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Mobile Footer Action Button */}
          <div className="p-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] bg-[#202028] border-t border-[#2C2C36] shrink-0">
            {isRendering ? (
              <button
                type="button"
                onClick={handleCancelExport}
                aria-label={isEn ? 'Cancel video export' : 'Hủy quá trình xuất video'}
                title={isEn ? 'Cancel Export' : 'Hủy xuất video'}
                className="w-full py-3 bg-[#EF4444] hover:bg-[#DC2626] active:scale-[0.98] text-white font-bold text-sm rounded-xl flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <Ban className="w-4 h-4" />
                <span>{isEn ? 'Cancel Export' : 'Hủy xuất video'}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={isRendering || clips.length === 0 || (!exportVideoChecked && !exportAudioChecked && !exportCaptionChecked)}
                onClick={handleStartRealVideoExport}
                aria-label={isEn ? 'Start exporting video' : 'Bắt đầu xuất video ngay'}
                title={isEn ? 'Export Video Now' : 'Xuất video ngay'}
                className="w-full py-3 bg-[#00CAE0] hover:bg-[#00c4ae] disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.98] text-black font-extrabold text-sm rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-[#00CAE0]/25 transition cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>{isEn ? 'Export Video Now' : 'Xuất video ngay'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'TDOCUT Export Window' : 'Cửa sổ Xuất Video TDOCUT'}
      onClick={(e) => {
        if (e.target === e.currentTarget && !isRendering) handleModalClose();
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' || isRendering) return;
        const target = e.target as HTMLElement | null;
        if (
          target &&
          (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A'].includes(target.tagName) ||
            target.isContentEditable)
        ) {
          return;
        }
        e.preventDefault();
        handleStartRealVideoExport();
      }}
      className="fixed inset-0 z-[110] flex items-center justify-center bg-black/80 p-4"
    >
      <div className="w-full max-w-[880px] bg-[#1E1E24] border border-[#32323C] rounded-xl shadow-2xl overflow-hidden text-xs text-[#E4E4E7] flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 py-3 bg-[#25252C] border-b border-[#32323C] shrink-0">
          <div className="flex items-center gap-2 font-semibold text-sm text-white">
            <Film className="w-4 h-4 text-[#00CAE0]" />
            <span>
              {isEn
                ? 'Export Video'
                : 'Xuất Video (Export)'}
            </span>
          </div>
          <button
            type="button"
            onClick={handleModalClose}
            aria-label={isEn ? 'Close export modal' : 'Đóng hộp thoại xuất'}
            title={isEn ? 'Close (Esc)' : 'Đóng (Esc)'}
            className="p-1 text-[#A1A1AA] hover:text-white rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 2-Column Studio Export Body */}
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0 overflow-y-auto lg:overflow-hidden">
          {/* LEFT COLUMN (5 cols): Cover Preview & Thumbnail Title Overlay */}
          <div className="lg:col-span-5 bg-[#16161B] border-b lg:border-b-0 lg:border-r border-[#2B2B34] p-4 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-white">
                  {isEn ? 'Video Cover (Edit Cover)' : 'Ảnh bìa video (Edit Cover)'}
                </span>
                <div className="flex items-center gap-1">
                  {localCapturedCoverUrl && (
                    <button
                      type="button"
                      onClick={handleResetCoverFrame}
                      aria-label={isEn ? 'Reset captured cover frame' : 'Đặt lại ảnh bìa mặc định'}
                      title={isEn ? 'Reset cover frame' : 'Đặt lại ảnh bìa'}
                      className="px-2 py-1 text-[10px] font-medium bg-[#25252E] hover:bg-[#32323E] text-[#A1A1AA] hover:text-white border border-[#383846] rounded cursor-pointer"
                    >
                      {isEn ? 'Reset' : 'Đặt lại'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleCaptureCoverFrame}
                    aria-label={isEn ? 'Capture current frame as cover' : 'Chụp khung hình hiện tại làm ảnh bìa'}
                    title={isEn ? 'Capture current video frame' : 'Chụp khung hình hiện tại làm ảnh bìa'}
                    className="flex items-center gap-1 px-2 py-1 text-[10px] font-semibold bg-[#25252E] hover:bg-[#32323E] text-[#00CAE0] border border-[#383846] rounded cursor-pointer"
                  >
                    <ImageIcon className="w-3 h-3" />
                    <span>{isEn ? 'Capture current frame' : 'Chụp khung hình hiện tại'}</span>
                  </button>
                </div>
              </div>

              {/* Cover Preview Frame (Shows actual captured video frame) */}
              <div
                data-keep-dark="true"
                style={
                  effectiveCoverUrl
                    ? {
                        backgroundImage: `url(${effectiveCoverUrl})`,
                        backgroundSize: 'cover',
                        backgroundPosition: 'center',
                      }
                    : {
                        background:
                          'linear-gradient(135deg, #0D9488 0%, #1E1B4B 55%, #090D16 100%)',
                      }
                }
                className="relative aspect-video rounded-lg border border-[#32323E] overflow-hidden flex flex-col items-center justify-end p-3 shadow-inner"
              >
                <span className="absolute top-2 left-2 px-1.5 py-0.5 text-[9px] font-bold bg-black/70 text-[#00CAE0] rounded">
                  {isEn ? 'Edit cover' : 'Sửa ảnh bìa (Edit cover)'}
                </span>
                <span className="absolute top-2 right-2 px-1.5 py-0.5 font-mono text-[9px] bg-black/70 text-white rounded">
                  {aspectRatio === 'original' ? `Gốc (${effectiveAspectRatio})` : aspectRatio}
                </span>

                {coverTextOverlay && (
                  <div
                    style={{ color: coverTemplateColor }}
                    className="px-3 py-1 bg-black/75 border border-white/15 rounded font-extrabold text-sm tracking-wide text-center shadow-lg"
                  >
                    {coverTextOverlay}
                  </div>
                )}
              </div>

              {/* Cover Template Title Input */}
              <div className="space-y-1.5 pt-1">
                <label className="block text-[11px] text-[#A1A1AA]">
                  {isEn
                    ? 'Cover Title Text (Thumbnail Text):'
                    : 'Chữ tiêu đề trên Ảnh bìa (Thumbnail Text):'}
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={coverTextOverlay}
                    onChange={(e) => setCoverTextOverlay(e.target.value)}
                    placeholder={isEn ? 'Enter text...' : 'Nhập văn bản...'}
                    className="flex-1 px-2.5 py-1.5 bg-[#1E1E26] border border-[#32323C] rounded text-white text-xs"
                  />
                  <input
                    type="color"
                    aria-label={isEn ? 'Cover text color' : 'Màu chữ ảnh bìa'}
                    value={coverTemplateColor}
                    onChange={(e) => setCoverTemplateColor(e.target.value)}
                    className="w-8 h-7 bg-[#1E1E26] border border-[#32323C] rounded cursor-pointer"
                  />
                    <button
                      type="button"
                      onClick={handleDownloadCoverPng}
                      aria-label={isEn ? 'Download cover image as PNG' : 'Tải xuống ảnh bìa định dạng PNG'}
                      title={isEn ? 'Download Cover PNG' : 'Tải ảnh bìa PNG'}
                      className="px-2 py-1.5 bg-[#25252E] hover:bg-[#32323E] text-[#00CAE0] border border-[#383846] rounded text-[10px] font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Download className="w-3 h-3" />
                      <span>PNG</span>
                    </button>
                </div>
              </div>
            </div>

            {/* Bottom Summary Info (Duration & Estimated File Size) */}
            <div className="p-3 bg-[#1E1E26] border border-[#2E2E38] rounded-lg space-y-1.5 text-[11px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#9CA3AF] whitespace-nowrap">
                  {isEn ? 'Output Spec:' : 'Chuẩn đầu ra:'}
                </span>
                <span
                  data-testid="export-quality-spec"
                  className="font-mono font-bold text-[#00CAE0] whitespace-nowrap"
                >
                  {realisticEstimate.qualityLabel}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#9CA3AF]">
                  {isEn ? 'Duration:' : 'Thời lượng (Duration):'}
                </span>
                <span className="font-mono font-semibold text-white">
                  {totalDuration.toFixed(1)}s ({clips.filter((c) => c.trackIndex === 0).length} video clips)
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#9CA3AF]">
                  {isEn ? 'Estimated Size:' : 'Dung lượng dự kiến (Estimated Size):'}
                </span>
                <span
                  data-testid="export-estimated-size"
                  className="font-mono font-semibold text-[#00CAE0]"
                >
                  ~{estimatedSizeMb} MB
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#9CA3AF]">
                  {isEn ? 'Render Engine:' : 'Công nghệ kết xuất:'}
                </span>
                <span className="font-mono text-[10px] text-[#34D399]">
                  {typeof VideoEncoder !== 'undefined' && typeof AudioEncoder !== 'undefined'
                    ? `WebCodecs MP4 · ${antiDetect.gpuEncoder.toUpperCase()}`
                    : 'MediaRecorder Fallback'}
                </span>
              </div>
            </div>
          </div>

          {/* RIGHT COLUMN (7 cols): Detailed Export Settings */}
          <div className="lg:col-span-7 p-4 overflow-y-auto space-y-3.5">
            {clips.length === 0 && (
              <div
                role="status"
                className="p-2.5 rounded-lg bg-amber-500/15 border border-amber-500/40 flex items-center gap-2 text-[11px] text-amber-200"
              >
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  {isEn
                    ? 'No clips on Timeline yet — import video or images before exporting.'
                    : 'Chưa có clip nào trên Timeline — hãy thêm video hoặc ảnh trước khi xuất.'}
                </span>
              </div>
            )}
            {clips.length > 0 && (() => {
              const qcReport = runTimelineQualityControl(clips, {
                aspectRatio: aspectRatio === 'original' ? effectiveAspectRatio : aspectRatio,
                trackMuted,
                trackHidden,
              });
              if (qcReport.passed) {
                return (
                  <div
                    data-testid="export-qc-banner"
                    className="px-3 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between gap-2 text-[11px] text-emerald-300"
                  >
                    <span className="font-semibold">
                      {isEn
                        ? '✓ Timeline QC Passed — No black gaps, audio clipping, or safe-zone overflow.'
                        : '✓ Đạt chuẩn QC Timeline — Không có khung hình đen, méo tiếng hay chữ tràn vùng an toàn.'}
                    </span>
                  </div>
                );
              }
              return (
                <div
                  data-testid="export-qc-banner"
                  className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/35 space-y-1.5 text-[11px]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-semibold text-amber-300">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span>
                        {isEn
                          ? `Timeline QC Check: ${qcReport.findings.length} issue(s) detected`
                          : `Kiểm tra QC Timeline: Phát hiện ${qcReport.findings.length} điểm cần lưu ý`}
                      </span>
                    </div>
                    {qcReport.autoFixableCount > 0 && onAutoFixQcIssues && (
                      <button
                        type="button"
                        onClick={() =>
                          onAutoFixQcIssues(
                            aspectRatio === 'original' ? effectiveAspectRatio : aspectRatio
                          )
                        }
                        className="px-2.5 py-1 rounded bg-[#00CAE0] hover:bg-[#19D9EE] text-[#071013] font-bold text-[10px] cursor-pointer shrink-0"
                      >
                        {isEn
                          ? `⚡ Auto-Fix (${qcReport.autoFixableCount})`
                          : `⚡ Tự sửa nhanh (${qcReport.autoFixableCount})`}
                      </button>
                    )}
                  </div>
                  <ul className="space-y-0.5 text-[10.5px] text-amber-200/90 pl-1">
                    {qcReport.findings.slice(0, 4).map((item) => (
                      <li key={item.id} className="flex items-start gap-1.5">
                        <span className="shrink-0">•</span>
                        <span>{isEn ? item.messageEn : item.messageVi}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })()}
            {/* Name & Export To */}
            <div className="space-y-2 pb-3 border-b border-[#2B2B34]">
              <div className="grid grid-cols-3 items-center gap-2">
                <label htmlFor="export-title" className="text-[#A1A1AA]">
                  {isEn ? 'Project Name:' : 'Tên dự án (Name):'}
                </label>
                <input
                  id="export-title"
                  type="text"
                  value={title}
                  placeholder={isEn ? 'Enter project name' : 'Nhập tên dự án'}
                  onChange={(e) => setTitle(e.target.value)}
                  className="col-span-2 px-2.5 py-1.5 bg-[#141418] border border-[#32323C] rounded text-white"
                />
              </div>

              <div className="grid grid-cols-3 items-start gap-2">
                <span className="text-[#A1A1AA] pt-1">
                  {isEn ? 'Save to:' : 'Nơi lưu (Save to):'}
                </span>
                <div className="col-span-2 space-y-1">
                  <div className="flex items-center gap-1.5">
                    <div
                      title={
                        pickedSaveFileName ||
                        (isDesktopEnv
                          ? desktopExportsDir || '%UserProfile%\\Videos\\TDOCUT\\Exports'
                          : undefined)
                      }
                      className="flex-1 min-w-0 px-2.5 py-1.5 bg-[#141418] border border-[#32323C] rounded text-[#D4D4D8] font-mono text-[11px] truncate"
                    >
                      {pickedSaveFileName
                        ? pickedSaveFileName
                        : isDesktopEnv
                        ? desktopExportsDir || '%UserProfile%\\Videos\\TDOCUT\\Exports'
                        : isEn
                        ? 'Browser Downloads (Default)'
                        : 'Thư mục Downloads của trình duyệt'}
                    </div>
                    {(isNativeWpfHost || supportsFileSystemSavePicker) && (
                      <button
                        type="button"
                        onClick={handlePickSaveFileLocation}
                        aria-label={isEn ? 'Choose save file location' : 'Chọn vị trí lưu tệp video'}
                        className="px-2.5 py-1.5 bg-[#25252E] hover:bg-[#32323E] text-[#00CAE0] border border-[#383846] rounded text-[11px] font-semibold cursor-pointer shrink-0"
                      >
                        {pickedSaveFileName
                          ? isEn
                            ? 'Change...'
                            : 'Đổi tệp...'
                          : isEn
                          ? 'Browse...'
                          : 'Chọn nơi lưu...'}
                      </button>
                    )}
                    {isNativeWpfHost && !pickedSaveFileName && (
                      <button
                        type="button"
                        onClick={() =>
                          sendDesktopHostCommand('open-path-in-explorer', {
                            path: desktopExportsDir || '',
                          })
                        }
                        title={isEn ? 'Open Exports Folder' : 'Mở thư mục lưu video'}
                        className="p-1.5 bg-[#25252E] hover:bg-[#32323E] text-[#CBD5E1] hover:text-white border border-[#383846] rounded text-[11px] cursor-pointer shrink-0"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {pickedSaveFileName && (
                      <button
                        type="button"
                        onClick={handleClearPickedSaveFile}
                        aria-label={
                          isDesktopEnv
                            ? isEn
                              ? 'Reset to default Exports folder'
                              : 'Đặt lại về thư mục Exports mặc định'
                            : isEn
                            ? 'Reset save destination to Browser Downloads'
                            : 'Đặt lại nơi lưu về thư mục Downloads mặc định'
                        }
                        title={
                          isDesktopEnv
                            ? isEn
                              ? 'Reset to default Exports folder'
                              : 'Quay lại thư mục Exports mặc định'
                            : isEn
                            ? 'Reset to Browser Downloads'
                            : 'Quay lại Downloads mặc định'
                        }
                        className="px-2 py-1.5 bg-[#25252E] hover:bg-[#32323E] text-[#A1A1AA] hover:text-white border border-[#383846] rounded text-[11px] cursor-pointer shrink-0"
                      >
                        ×
                      </button>
                    )}
                  </div>
                  {(isDesktopEnv || supportsFileSystemSavePicker) && (format === 'mp4' || format === 'mov') && batchVariantCount === 1 && (
                    <label className="flex items-center gap-2 pt-1 text-[11px] text-[#E4E4E7] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={directDiskStream || Boolean(pickedSaveFileName)}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setDirectDiskStream(checked);
                          if (!checked && saveFileHandleRef.current) {
                            handleClearPickedSaveFile();
                          }
                        }}
                        className="accent-[#00CAE0]"
                      />
                      <span>
                        {isEn
                          ? 'Stream directly to disk (Low RAM for heavy/1GB+ exports)'
                          : 'Ghi từng đoạn thẳng ra ổ cứng (Không ngốn RAM cho video nặng)'}
                      </span>
                    </label>
                  )}
                  <p className="text-[10px] text-[#9CA3AF] leading-snug">
                    {saveDestinationNotice
                      ? saveDestinationNotice
                      : isDesktopEnv
                      ? isEn
                        ? 'Exports directly to your TDOCUT Exports folder on Windows (no browser prompts).'
                        : 'Xuất trực tiếp thành tệp trên máy tính vào thư mục TDOCUT\\Exports (không qua trình duyệt).'
                      : supportsFileSystemSavePicker
                      ? isEn
                        ? 'Use "Choose File..." or enable direct disk streaming to write chunks via FileSystemWritableFileStreamTarget without filling RAM.'
                        : 'Bấm "Chọn nơi lưu..." hoặc bật ghi thẳng ổ cứng để ghi trực tiếp từng chunk, tránh tràn RAM khi xuất file nặng.'
                      : isEn
                      ? 'Files save to your browser Downloads folder (File System Access API picker is not supported in this browser).'
                      : 'Tệp sẽ được lưu vào thư mục Downloads của trình duyệt (trình duyệt này chưa hỗ trợ File System Access API).'}
                  </p>
                </div>
              </div>
            </div>

            {/* Section 1: Video Export */}
            <div className="space-y-2.5 pb-3 border-b border-[#2B2B34]">
              <label className="flex items-center gap-2 font-semibold text-white cursor-pointer">
                <input
                  type="checkbox"
                  checked={exportVideoChecked}
                  onChange={(e) => setExportVideoChecked(e.target.checked)}
                  className="accent-[#00CAE0]"
                />
                <span>{isEn ? 'Video Export' : 'Xuất Video (Video Export)'}</span>
              </label>

              {exportVideoChecked && (
                <div className="pl-5 space-y-2">
                  <div className="grid grid-cols-3 items-center gap-2">
                    <span className="text-[#A1A1AA]">
                      {isEn ? 'Resolution:' : 'Độ phân giải (Resolution):'}
                    </span>
                    <select
                      aria-label={isEn ? 'Resolution' : 'Độ phân giải'}
                      value={resolution}
                      onChange={(e) => {
                        const val = e.target.value as '480p' | '720p' | '1080p' | '2K' | '4K';
                        if (!isAuthenticated && (val === '1080p' || val === '2K' || val === '4K')) {
                          onClose();
                          onRequireAuth?.();
                          return;
                        }
                        setResolution(val);
                        onResolutionChange?.(val);
                      }}
                      className="col-span-2 px-2.5 py-1 bg-[#141418] border border-[#32323C] rounded text-white"
                    >
                      <option value="480p">480P</option>
                      <option value="720p">720P HD</option>
                      <option value="1080p" disabled={!isAuthenticated}>
                        {!isAuthenticated ? '1080P Full HD (Đăng nhập để mở khóa)' : '1080P Full HD'}
                      </option>
                      <option value="2K" disabled={!isAuthenticated}>
                        {!isAuthenticated ? '2K QHD (Đăng nhập để mở khóa)' : '2K QHD'}
                      </option>
                      <option value="4K" disabled={!isAuthenticated}>
                        {!isAuthenticated ? '4K UHD (Đăng nhập để mở khóa)' : '4K UHD'}
                      </option>
                    </select>
                  </div>
                  {!isAuthenticated && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onRequireAuth?.();
                      }}
                      className="w-full py-2 px-3 rounded-lg bg-[#00CAE0] hover:bg-[#00D8EE] text-[#071013] font-bold text-[11px] text-center cursor-pointer transition-colors"
                    >
                      {isEn
                        ? 'Sign in free to unlock 1080p & Remove Watermark'
                        : 'Đăng nhập miễn phí để mở khóa 1080p & Xóa Watermark'}
                    </button>
                  )}

                  <div className="grid grid-cols-3 items-center gap-2">
                    <span className="text-[#A1A1AA]">
                      {isEn ? 'Bitrate & Codec:' : 'Bitrate & Bộ mã hóa:'}
                    </span>
                    <div className="col-span-2 grid grid-cols-2 gap-2">
                      <select
                        aria-label={isEn ? 'Bitrate Mode' : 'Chế độ Bitrate'}
                        value={bitrateMode}
                        onChange={(e) =>
                          setBitrateMode(e.target.value as 'recommended' | 'higher' | 'lower')
                        }
                        className="px-2 py-1 bg-[#141418] border border-[#32323C] rounded text-white"
                      >
                        <option value="recommended">
                          {isEn ? 'Recommended' : 'Khuyên dùng (Recommended)'}
                        </option>
                        <option value="higher">
                          {isEn ? 'Higher Bitrate' : 'Cao hơn (Higher Bitrate)'}
                        </option>
                        <option value="lower">
                          {isEn ? 'Lower Size' : 'Thấp hơn (Lower Size)'}
                        </option>
                      </select>

                      <select
                        aria-label={isEn ? 'Video Codec' : 'Bộ mã hóa Codec'}
                        value={codec}
                        onChange={(e) =>
                          setCodec(e.target.value as 'h264' | 'hevc' | 'av1' | 'prores4444')
                        }
                        className="px-2 py-1 bg-[#141418] border border-[#32323C] rounded text-white"
                      >
                        <option value="h264">H.264 (AVC)</option>
                        <option value="hevc">HEVC (H.265)</option>
                        <option value="av1">AV1 (Next-Gen)</option>
                        <option value="prores4444">
                          {isEn ? 'Apple ProRes 4444 (Alpha)' : 'Apple ProRes 4444 (Kênh Alpha)'}
                        </option>
                      </select>
                    </div>
                  </div>

                  {codecSupportNote && (
                    <div className="px-2.5 py-1.5 rounded bg-amber-500/10 border border-amber-500/40 text-[10.5px] text-amber-300 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>{codecSupportNote}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-3 items-center gap-2">
                    <span className="text-[#A1A1AA]">
                      {isEn ? 'Format & FPS:' : 'Định dạng & FPS:'}
                    </span>
                    <div className="col-span-2 grid grid-cols-3 gap-2">
                      <select
                        aria-label={isEn ? 'Video Format' : 'Định dạng tệp video'}
                        value={format}
                        onChange={(e) =>
                          setFormat(e.target.value as 'mp4' | 'mov' | 'webm' | 'gif')
                        }
                        className="px-2 py-1 bg-[#141418] border border-[#32323C] rounded text-white"
                      >
                        <option value="mp4">mp4</option>
                        <option value="mov">mov</option>
                        <option value="webm">webm</option>
                        <option value="gif">GIF ({gifMaxEdge}P)</option>
                      </select>

                      <select
                        aria-label={isEn ? 'Frame Rate' : 'Tốc độ khung hình'}
                        value={fps}
                        onChange={(e) =>
                          setFps(
                            e.target.value as '24fps' | '25fps' | '30fps' | '50fps' | '60fps'
                          )
                        }
                        className="px-2 py-1 bg-[#141418] border border-[#32323C] rounded text-white"
                      >
                        <option value="24fps">24 fps</option>
                        <option value="25fps">25 fps</option>
                        <option value="30fps">30 fps</option>
                        <option value="50fps">50 fps</option>
                        <option value="60fps">60 fps</option>
                      </select>

                      <select
                        aria-label={isEn ? 'Color Space' : 'Không gian màu'}
                        value={colorSpace}
                        onChange={(e) => {
                          const nextCs = e.target.value as 'Rec.709 SDR' | 'HLG HDR' | 'PQ HDR10';
                          setColorSpace(nextCs);
                          onChangeProjectColorSpace?.(nextCs === 'Rec.709 SDR' ? 'Rec.709 SDR' : 'Rec.2020 HDR');
                        }}
                        className="px-2 py-1 bg-[#141418] border border-[#32323C] rounded text-white"
                      >
                        <option value="Rec.709 SDR">Rec.709 SDR</option>
                        <option value="HLG HDR">HLG HDR</option>
                        <option value="PQ HDR10">PQ HDR10</option>
                      </select>
                    </div>
                  </div>

                  {format === 'gif' && (
                    <div className="grid grid-cols-3 items-center gap-2">
                      <span className="text-[#A1A1AA]">
                        {isEn ? 'GIF FPS & Size:' : 'GIF FPS & Khổ tối đa:'}
                      </span>
                      <div className="col-span-2 grid grid-cols-2 gap-2">
                        <select
                          aria-label={isEn ? 'GIF FPS' : 'Tốc độ khung hình GIF'}
                          value={gifTargetFps}
                          onChange={(e) => setGifTargetFps(Number(e.target.value) as 10 | 15 | 24)}
                          className="px-2 py-1 bg-[#141418] border border-[#32323C] rounded text-white text-[11px]"
                        >
                          <option value={10}>10 FPS (Nhẹ nhất)</option>
                          <option value={15}>15 FPS (Khuyên dùng)</option>
                          <option value={24}>24 FPS (Mượt cao)</option>
                        </select>
                        <select
                          aria-label={isEn ? 'GIF Max Width' : 'Kích thước GIF tối đa'}
                          value={gifMaxEdge}
                          onChange={(e) => setGifMaxEdge(Number(e.target.value) as 480 | 640 | 800)}
                          className="px-2 py-1 bg-[#141418] border border-[#32323C] rounded text-white text-[11px]"
                        >
                          <option value={480}>{isEn ? '480px Edge' : 'Cạnh 480px'}</option>
                          <option value={640}>{isEn ? '640px Edge' : 'Cạnh 640px'}</option>
                          <option value={800}>{isEn ? '800px Edge' : 'Cạnh 800px'}</option>
                        </select>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-3 items-center gap-2">
                    <span className="text-[#A1A1AA]">
                      {isEn ? 'GPU Encoder & CRF:' : 'Encoder GPU & CRF:'}
                    </span>
                    <div className="col-span-2 grid grid-cols-2 gap-2">
                      <select
                        aria-label={isEn ? 'Hardware GPU Encoder' : 'Bộ mã hóa phần cứng Encoder'}
                        value={antiDetect.gpuEncoder}
                        onChange={(e) => {
                          const enc = e.target.value as GpuEncoderOption;
                          onUpdateAntiDetect?.({ gpuEncoder: enc });
                          if (enc === 'hevc_nvenc') setCodec('hevc');
                          else if (enc === 'prores') {
                            setCodec('prores4444');
                            setFormat('mov');
                          } else setCodec('h264');
                        }}
                        className="px-2 py-1 bg-[#141418] border border-[#00CAE0]/45 rounded text-[#00CAE0] font-mono text-[11px]"
                      >
                        <option value="hevc_nvenc">hevc_nvenc (NVIDIA H.265 10-bit)</option>
                        <option value="prores">prores (Apple ProRes 422 HQ / 4444)</option>
                        <option value="h264_nvenc">h264_nvenc (NVIDIA NVENC H.264)</option>
                        <option value="h264_qsv">h264_qsv (Intel QuickSync)</option>
                        <option value="h264_amf">h264_amf (AMD AMF)</option>
                        <option value="libx264">libx264 (CPU Studio x264)</option>
                      </select>

                      <select
                        aria-label={isEn ? 'CRF Quality & Preset' : 'Chỉ số nét CRF và Preset'}
                        value={crfValue}
                        onChange={(e) => {
                          const nextCrf = Number(e.target.value);
                          setCrfValue(nextCrf);
                          onUpdateAntiDetect?.({ crf: nextCrf, preset: 'slow' });
                        }}
                        className="px-2 py-1 bg-[#141418] border border-[#32323C] rounded text-white font-mono text-[11px]"
                      >
                        <option value={18}>
                          {isEn ? '-crf 18 -preset slow (Ultra Sharp)' : '-crf 18 -preset slow (Siêu nét Studio)'}
                        </option>
                        <option value={19}>
                          {isEn ? '-crf 19 -preset slow (Cinema Grade)' : '-crf 19 -preset slow (Chuẩn Cinema)'}
                        </option>
                        <option value={20}>
                          {isEn ? '-crf 20 -preset slow (Balanced)' : '-crf 20 -preset slow (Cân bằng Mượt)'}
                        </option>
                      </select>
                    </div>
                  </div>

                  {/* Matrix Batch Variant Count */}
                  <div className="grid grid-cols-3 items-center gap-2 pt-1">
                    <label htmlFor="export-batch-count" className="text-[#A1A1AA]">
                      {isEn ? 'Batch Variant Count (N):' : 'Số bản xuất hàng loạt (N):'}
                    </label>
                    <div className="col-span-2 flex items-center gap-2">
                      <input
                        id="export-batch-count"
                        type="number"
                        min={1}
                        max={50}
                        value={batchVariantCount}
                        onChange={(e) => setBatchVariantCount(Math.min(50, Math.max(1, Number(e.target.value) || 1)))}
                        className="w-16 px-2 py-1 bg-[#141418] border border-[#32323C] rounded text-[#00CAE0] font-mono"
                      />
                      <span className="text-[11px] text-[#9CA3AF]">
                        {batchVariantCount === 1
                          ? isEn
                            ? 'Export 1 master copy'
                            : 'Xuất 1 bản chuẩn'
                          : isEn
                          ? `Shuffle & export ${batchVariantCount} variants`
                          : `Trộn ngẫu nhiên & xuất ${batchVariantCount} biến thể`}
                      </span>
                    </div>
                  </div>

                  {/* Stream Copy & FFmpeg CLI Script */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <label className="flex items-center gap-2 text-[11px] text-[#D4D4D8] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={fastCopyMode}
                        onChange={(e) => setFastCopyMode(e.target.checked)}
                        className="accent-[#00CAE0]"
                      />
                      <span>
                        {isEn ? 'Fast Stream Copy when eligible (no re-encode)' : 'Sao chép luồng gốc (Fast Stream Copy) nếu đủ điều kiện'}
                      </span>
                    </label>
                    <div className="flex items-center gap-1.5">
                      <select
                        aria-label={isEn ? 'Script OS' : 'Hệ điều hành script'}
                        value={scriptOs}
                        onChange={(e) => setScriptOs(e.target.value as 'bat' | 'sh')}
                        className="px-1.5 py-0.5 bg-[#141418] border border-[#32323C] rounded text-[10px] text-[#D4D4D8]"
                      >
                        <option value="bat">.BAT (Win)</option>
                        <option value="sh">.SH (Mac/Linux)</option>
                      </select>
                      <button
                        type="button"
                        disabled={clips.length === 0}
                        onClick={handleDownloadFfmpegScript}
                        className="px-2 py-0.5 rounded border border-[#32323C] bg-[#1E1E26] hover:border-[#00CAE0] text-[10px] font-semibold text-[#00CAE0] disabled:opacity-40 cursor-pointer"
                      >
                        {isEn ? 'Download FFmpeg Script' : 'Tải script FFmpeg'}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Section 2: Audio & Caption Export */}
            <div className="grid grid-cols-2 gap-3 pb-3 border-b border-[#2B2B34]">
              <div className="p-2.5 bg-[#141418] border border-[#2B2B34] rounded space-y-2">
                <label className="flex items-center gap-2 font-semibold text-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={exportAudioChecked}
                    onChange={(e) => setExportAudioChecked(e.target.checked)}
                    className="accent-[#00CAE0]"
                  />
                  <Music className="w-3.5 h-3.5 text-[#00CAE0]" />
                  <span>{isEn ? 'Export Audio' : 'Xuất Âm thanh rời (Audio)'}</span>
                </label>
                {exportAudioChecked && (
                  <div className="space-y-1">
                    <select
                      aria-label={isEn ? 'Audio Export Format' : 'Định dạng xuất âm thanh'}
                      value={audioFormat}
                      onChange={(e) =>
                        setAudioFormat(e.target.value as AudioOnlyFormatOption)
                      }
                      className="w-full px-2 py-1 bg-[#1E1E26] border border-[#32323C] rounded text-white text-[11px]"
                    >
                      <option value="aac">
                        {audioCapabilities.webCodecsAudioAac || audioCapabilities.mediaRecorderMp4Aac
                          ? 'AAC (.m4a)'
                          : isEn
                          ? 'AAC (.m4a — WAV fallback)'
                          : 'AAC (.m4a — dự phòng WAV)'}
                      </option>
                      <option value="opus">
                        {audioCapabilities.mediaRecorderWebmOpus || audioCapabilities.webCodecsAudioOpus
                          ? audioCapabilities.mediaRecorderWebmOpus
                            ? 'Opus (.webm)'
                            : 'Opus (.m4a)'
                          : isEn
                          ? 'Opus (WAV fallback)'
                          : 'Opus (dự phòng WAV)'}
                      </option>
                      <option value="wav">WAV (Lossless PCM .wav)</option>
                      <option value="mp3">
                        {audioCapabilities.mediaRecorderMp3
                          ? 'MP3 (.mp3)'
                          : isEn
                          ? `MP3 (Browser lacks native MP3 -> .${resolvedAudioSpec.extension})`
                          : `MP3 (Trình duyệt chưa mã hóa MP3 -> .${resolvedAudioSpec.extension})`}
                      </option>
                    </select>
                    {resolvedAudioSpec.fallbackReason && (
                      <p className="text-[10px] text-amber-300/90 leading-snug">
                        {resolvedAudioSpec.fallbackReason}
                      </p>
                    )}
                  </div>
                )}
              </div>

              <div className="p-2.5 bg-[#141418] border border-[#2B2B34] rounded space-y-2">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 font-semibold text-white cursor-pointer">
                    <input
                      type="checkbox"
                      checked={exportCaptionChecked}
                      onChange={(e) => setExportCaptionChecked(e.target.checked)}
                      className="accent-[#00CAE0]"
                    />
                    <FileText className="w-3.5 h-3.5 text-[#F59E0B]" />
                    <span>{isEn ? 'Export Captions' : 'Xuất Phụ đề (Captions)'}</span>
                  </label>
                  <div className="flex items-center flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={handleExportXmlDirect}
                      aria-label={isEn ? 'Export timeline XML' : 'Xuất tệp timeline định dạng XML'}
                      title={isEn ? 'Export Timeline XML interchange file' : 'Xuất project timeline chuẩn XML'}
                      className="px-2 py-0.5 text-[10px] font-semibold bg-[#25252E] hover:bg-[#323240] text-amber-300 rounded cursor-pointer"
                    >
                      .XML
                    </button>
                    <button
                      type="button"
                      onClick={handleExportEdlDirect}
                      aria-label={isEn ? 'Export timeline EDL' : 'Xuất danh sách cắt EDL'}
                      title={isEn ? 'Export Edit Decision List (.edl)' : 'Xuất tệp danh sách cắt chuẩn .EDL'}
                      className="px-2 py-0.5 text-[10px] font-semibold bg-[#25252E] hover:bg-[#323240] text-emerald-400 rounded cursor-pointer"
                    >
                      .EDL
                    </button>
                    <button
                      type="button"
                      onClick={handleExportChaptersDirect}
                      aria-label={isEn ? 'Download video chapters (.txt)' : 'Tải tệp mô tả Chapters (.txt)'}
                      title={isEn ? 'Download Video Chapters (.txt)' : 'Tải tệp mô tả YouTube Chapters (.txt)'}
                      className="px-2 py-0.5 text-[10px] font-semibold bg-[#25252E] hover:bg-[#323240] text-sky-300 rounded cursor-pointer"
                    >
                      Chapters
                    </button>
                    <button
                      type="button"
                      onClick={handleExportSrtDirect}
                      aria-label={isEn ? `Download captions .${captionFormat}` : `Tải tệp phụ đề .${captionFormat}`}
                      title={isEn ? `Download captions .${captionFormat}` : `Tải ngay tệp phụ đề .${captionFormat.toUpperCase()}`}
                      className="px-2 py-0.5 text-[10px] font-semibold bg-[#25252E] hover:bg-[#323240] text-[#00CAE0] rounded cursor-pointer"
                    >
                      {isEn ? `Download .${captionFormat.toUpperCase()}` : `Tải .${captionFormat.toUpperCase()} ngay`}
                    </button>
                  </div>
                </div>
                {exportCaptionChecked && (
                  <select
                    aria-label={isEn ? 'Subtitle export format' : 'Định dạng xuất phụ đề'}
                    value={captionFormat}
                    onChange={(e) => setCaptionFormat(e.target.value as 'srt' | 'vtt' | 'txt')}
                    className="w-full px-2 py-1 bg-[#1E1E26] border border-[#32323C] rounded text-white text-[11px]"
                  >
                    <option value="srt">
                      {isEn ? 'SRT (SubRip Timecode)' : 'SRT (Có mốc thời gian Timecode)'}
                    </option>
                    <option value="vtt">
                      {isEn ? 'WebVTT (.vtt Web Captions)' : 'WebVTT (.vtt Chuẩn trình duyệt Web)'}
                    </option>
                    <option value="txt">
                      {isEn ? 'TXT (Plain Text Only)' : 'TXT (Chỉ nội dung văn bản)'}
                    </option>
                  </select>
                )}
              </div>
            </div>



            {/* Cancellation Notice */}
            {cancelNotice && !isRendering && (
              <div className="p-2.5 bg-[#EF4444]/15 border border-[#EF4444]/50 rounded flex items-center justify-between text-xs text-[#FCA5A5]">
                <span>{cancelNotice}</span>
                <button
                  type="button"
                  onClick={() => setCancelNotice(null)}
                  className="text-[11px] underline hover:text-white cursor-pointer"
                >
                  {isEn ? 'Dismiss' : 'Đóng'}
                </button>
              </div>
            )}

            {/* Progress Bar + Instant Cancel Export Button */}
            {(isRendering || progress > 0) && (
              <div className="p-2.5 bg-[#141418] border border-[#2B2B34] rounded space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-[#00CAE0] font-medium truncate">
                    {isRendering
                      ? isEn
                        ? `Exporting ${resolution.toUpperCase()} (${exportSpec.width}×${exportSpec.height} @ ${exportSpec.fps}fps)...`
                        : `Đang kết xuất Video ${resolution.toUpperCase()} (${exportSpec.width}×${exportSpec.height} @ ${exportSpec.fps}fps)...`
                      : isEn
                      ? `Rendered ${exportedFiles.length} video file(s) successfully!`
                      : `Đã kết xuất ${exportedFiles.length} file video thành công!`}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    {isRendering && renderStats && (
                      <span className="font-mono text-[10px] text-emerald-400">
                        {renderStats.frame}/{renderStats.totalFrames} · {renderStats.speedRatio}
                      </span>
                    )}
                    {isRendering && progress >= 5 && progress < 100 && exportStartedAtRef.current > 0 && (() => {
                      const elapsedSec = Math.max(0.5, (Date.now() - exportStartedAtRef.current) / 1000);
                      const etaSec = Math.max(1, Math.round((elapsedSec / progress) * (100 - progress)));
                      return (
                        <span className="font-mono text-[10px] text-[#9CA3AF]">
                          ~{etaSec}s
                        </span>
                      );
                    })()}
                    <span className="font-mono tabular-nums text-white font-bold">
                      {progress}%
                    </span>
                  </div>
                </div>
                <div className="w-full h-2 bg-[#1E1E26] rounded overflow-hidden">
                  <div
                    className="h-full bg-[#00CAE0] transition-all duration-150"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              </div>
            )}

            {/* Exported Files List & Seekable Video Player with Timecode */}
            {exportedFiles.length > 0 && (
              <div className="space-y-2">
                <div className="p-2 bg-[#141418] border border-[#00CAE0]/50 rounded-lg space-y-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-[#00CAE0]">
                      {isEn
                        ? '🎬 Export Preview (Embedded Timecode & Exact Duration):'
                        : '🎬 Xem trước tệp xuất (Đã nhúng Timecode & Thời lượng chuẩn):'}
                    </span>
                    <span className="font-mono text-[10px] text-[#A1A1AA]">
                      {exportedFiles[0].qualitySummary}
                    </span>
                  </div>
                  {exportedFiles[0].url ? (
                    <video
                      src={exportedFiles[0].url}
                      controls
                      preload="auto"
                      playsInline
                      className="w-full max-h-36 rounded bg-black object-contain"
                    />
                  ) : (
                    <div className="p-2.5 rounded bg-[#0E131B] border border-[#00CAE0]/25 text-[11px] text-[#CBD5E1]">
                      {isEn
                        ? 'Large file was streamed directly to disk — open the saved file on your computer to play.'
                        : 'Tệp dung lượng lớn đã được ghi thẳng ra ổ cứng (không nạp lại RAM) — hãy mở trực tiếp tệp đã lưu trên máy để xem.'}
                    </div>
                  )}
                </div>
                <div className="max-h-28 overflow-y-auto space-y-1.5">
                  {exportedFiles.map((item, idx) => (
                    <div
                      key={idx}
                      className="p-2 bg-[#141418] border border-[#00CAE0]/40 rounded flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#00CAE0] shrink-0" />
                          <span className="truncate text-white font-mono text-[11px]">{item.name}</span>
                        </div>
                        {item.localPath && (
                          <div className="pl-5 text-[10px] font-mono text-[#9CA3AF] truncate" title={item.localPath}>
                            {item.localPath}
                          </div>
                        )}
                      </div>
                      {item.localPath && isNativeWpfHost ? (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              sendDesktopHostCommand('open-path-in-explorer', { path: item.localPath })
                            }
                            className="flex items-center gap-1 px-2.5 py-1 bg-[#00CAE0] hover:bg-[#00D8EE] text-[#090D12] font-bold rounded text-[11px] cursor-pointer whitespace-nowrap"
                          >
                            <FolderOpen className="w-3 h-3" />
                            <span>{isEn ? 'Open Folder' : 'Mở thư mục'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              sendDesktopHostCommand('open-media-file', { path: item.localPath })
                            }
                            className="flex items-center gap-1 px-2 py-1 bg-[#25252E] hover:bg-[#32323E] text-white border border-[#383846] rounded text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                          >
                            <ExternalLink className="w-3 h-3 text-[#00CAE0]" />
                            <span>{isEn ? 'Play' : 'Mở video'}</span>
                          </button>
                        </div>
                      ) : item.localPath ? (
                        <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 text-[10px] font-bold whitespace-nowrap shrink-0">
                          {isEn ? 'Saved on Disk' : 'Đã lưu trên máy'}
                        </span>
                      ) : item.url ? (
                        <a
                          href={item.url}
                          download={item.name}
                          className="px-2.5 py-1 bg-[#00CAE0] text-[#090D12] font-semibold rounded whitespace-nowrap shrink-0"
                        >
                          {isEn ? 'Download' : 'Tải lại'}
                        </a>
                      ) : (
                        <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 text-[10px] font-bold whitespace-nowrap shrink-0">
                          {isEn ? 'Saved on Disk' : 'Đã ghi ổ cứng'}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Modal Footer with CapCut Draft Export & Clean Direct Video Export */}
        <div className="flex items-center justify-between gap-2 px-5 py-3 bg-[#25252C] border-t border-[#32323C] shrink-0">
          <button
            type="button"
            disabled={clips.length === 0}
            onClick={onDownloadCapCutDraft}
            title={
              isEn
                ? 'Export multi-track CapCut Desktop draft (draft_content.json + draft_meta_info.json)'
                : 'Xuất dự án CapCut đa rãnh (draft_content.json + draft_meta_info.json)'
            }
            className="flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#3C3C4A] bg-[#1E1E26] hover:border-[#00CAE0] hover:text-[#00CAE0] disabled:opacity-40 text-[11px] font-semibold text-[#D4D4D8] transition-colors cursor-pointer whitespace-nowrap"
          >
            <FolderOpen className="w-3.5 h-3.5 text-[#00CAE0]" />
            <span>{isEn ? 'Export CapCut Draft' : 'Xuất Dự án CapCut'}</span>
          </button>

          {/* Primary Export & Cancel Export Buttons */}
          <div className="flex items-center gap-2">
            {isRendering && (
              <button
                type="button"
                onClick={handleCancelExport}
                aria-label={isEn ? 'Cancel ongoing video export' : 'Hủy quá trình xuất video đang chạy'}
                title={isEn ? 'Cancel Export' : 'Hủy xuất video'}
                className="flex items-center gap-1.5 px-4 py-1.5 font-bold bg-[#EF4444] hover:bg-[#DC2626] text-white rounded transition-colors cursor-pointer"
              >
                <Ban className="w-3.5 h-3.5" />
                <span>{isEn ? 'Cancel Export' : 'Hủy xuất'}</span>
              </button>
            )}
            <button
              type="button"
              disabled={isRendering || clips.length === 0 || (!exportVideoChecked && !exportAudioChecked && !exportCaptionChecked)}
              onClick={handleStartRealVideoExport}
              aria-label={isRendering ? (isEn ? 'Exporting video in progress' : 'Đang xuất video') : (isEn ? 'Start exporting video' : 'Bắt đầu xuất video')}
              title={isEn ? 'Export Video (Enter)' : 'Xuất Video (Enter)'}
              className="flex items-center gap-1.5 px-5 py-1.5 font-bold bg-[#00CAE0] hover:bg-[#00D8EE] disabled:opacity-50 disabled:cursor-not-allowed text-[#090D12] rounded transition-colors cursor-pointer"
            >
              {isRendering ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>
                    {isEn ? `Exporting (${progress}%)...` : `Đang xuất (${progress}%)...`}
                  </span>
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5" />
                  <span>{isEn ? 'Export Video' : 'Xuất Video (Export)'}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// MATRIX BATCH GENERATOR MODAL (Công cụ AI hàng loạt / Tạo AI)
// ============================================================================
interface MatrixBatchGeneratorModalProps {
  isOpen: boolean;
  onClose: () => void;
  maxClipCount: number;
  onGenerateBatchVariants: (config: {
    startOrder: number;
    endOrder: number;
    targetDurationSec: number;
    enableSubClipSlicing: boolean;
    minSliceSec: number;
    maxSliceSec: number;
    variantCount: number;
  }) => void;
}

export const MatrixBatchGeneratorModal: React.FC<MatrixBatchGeneratorModalProps> = ({
  isOpen,
  onClose,
  maxClipCount,
  onGenerateBatchVariants,
}) => {
  const safeMaxClips = Math.max(1, maxClipCount);
  const prevMaxClipCountRef = useRef(safeMaxClips);
  const [startOrder, setStartOrder] = useState(1);
  const [endOrder, setEndOrder] = useState(safeMaxClips);
  const [targetDurationSec, setTargetDurationSec] = useState(60);
  const [enableSubClipSlicing, setEnableSubClipSlicing] = useState(true);
  const [minSliceSec, setMinSliceSec] = useState(2.0);
  const [maxSliceSec, setMaxSliceSec] = useState(5.0);
  const [variantCount, setVariantCount] = useState(5);

  useEffect(() => {
    const prevMax = prevMaxClipCountRef.current;
    prevMaxClipCountRef.current = safeMaxClips;
    setEndOrder((prevEnd) => syncMatrixEndOrder(prevEnd, prevMax, safeMaxClips));
    setStartOrder((prevStart) => Math.max(1, Math.min(prevStart, safeMaxClips)));
  }, [safeMaxClips, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleConfirmBatch = () => {
    onGenerateBatchVariants({
      startOrder,
      endOrder,
      targetDurationSec,
      enableSubClipSlicing,
      minSliceSec,
      maxSliceSec,
      variantCount,
    });
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Chế độ Sản Xuất Hàng Loạt (Matrix Batch Generator)"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Enter') return;
        const target = e.target as HTMLElement | null;
        if (
          target &&
          (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A'].includes(target.tagName) ||
            target.isContentEditable)
        ) {
          return;
        }
        e.preventDefault();
        handleConfirmBatch();
      }}
      className="fixed inset-0 z-[110] flex items-center justify-center bg-black/75 p-4"
    >
      <div className="w-full max-w-[540px] max-h-[90dvh] flex flex-col bg-[#1E1E24] border border-[#32323C] rounded-lg shadow-2xl overflow-hidden text-xs text-[#E4E4E7]">
        <div className="flex items-center justify-between px-4 py-3 bg-[#25252C] border-b border-[#32323C]">
          <div className="flex items-center gap-2 font-semibold text-sm text-white">
            <Sparkles className="w-4 h-4 text-[#00CAE0]" />
            <span>Chế độ Sản Xuất Hàng Loạt (Matrix Batch Generator)</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cửa sổ sản xuất hàng loạt"
            title="Đóng (Esc)"
            className="p-1 text-[#A1A1AA] hover:text-white rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3.5 flex-1 min-h-0 overflow-y-auto">
          {/* Range X..Y */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="matrix-start-order" className="block text-[#A1A1AA] mb-1">Từ Clip số (X):</label>
              <input
                id="matrix-start-order"
                type="number"
                min={1}
                max={Math.max(1, maxClipCount)}
                value={startOrder}
                onChange={(e) => setStartOrder(Math.max(1, Number(e.target.value)))}
                className="w-full px-2.5 py-1.5 bg-[#141418] border border-[#32323C] rounded text-white font-mono"
              />
            </div>
            <div>
              <label htmlFor="matrix-end-order" className="block text-[#A1A1AA] mb-1">Đến Clip số (Y):</label>
              <input
                id="matrix-end-order"
                type="number"
                min={1}
                max={Math.max(1, maxClipCount)}
                value={endOrder}
                onChange={(e) => setEndOrder(Math.max(1, Number(e.target.value)))}
                className="w-full px-2.5 py-1.5 bg-[#141418] border border-[#32323C] rounded text-white font-mono"
              />
            </div>
          </div>

          {/* Target Duration */}
          <div>
            <label htmlFor="matrix-target-duration" className="block text-[#A1A1AA] mb-1">
              Thời lượng video đầu ra mong muốn (giây):
            </label>
            <div className="flex items-center gap-2">
              <input
                id="matrix-target-duration"
                type="number"
                min={5}
                max={7200}
                value={targetDurationSec}
                onChange={(e) => setTargetDurationSec(Math.max(5, Number(e.target.value)))}
                className="w-28 px-2.5 py-1.5 bg-[#141418] border border-[#32323C] rounded text-[#00CAE0] font-mono"
              />
              {[30, 60, 90, 180].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  aria-pressed={targetDurationSec === preset}
                  aria-label={`Chọn thời lượng ${preset} giây`}
                  onClick={() => setTargetDurationSec(preset)}
                  className={`px-2.5 py-1 rounded border text-[11px] font-mono cursor-pointer ${
                    targetDurationSec === preset
                      ? 'bg-[#00CAE0] text-black border-[#00CAE0] font-bold'
                      : 'bg-[#141418] text-[#D4D4D8] border-[#32323C] hover:text-white'
                  }`}
                >
                  {preset}s
                </button>
              ))}
            </div>
          </div>

          {/* Sub-clip Slicing */}
          <div className="p-3 bg-[#141418] border border-[#2B2B34] rounded space-y-2">
            <label className="flex items-center gap-2 font-medium text-white cursor-pointer">
              <input
                type="checkbox"
                checked={enableSubClipSlicing}
                onChange={(e) => setEnableSubClipSlicing(e.target.checked)}
                className="accent-[#00CAE0]"
              />
              <span>Cắt nhỏ cảnh dài (Sub-clip Slicing — lấy ngẫu nhiên đoạn giữa)</span>
            </label>
            {enableSubClipSlicing && (
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <span className="block text-[10px] text-[#9CA3AF] mb-1">Tối thiểu Min (giây):</span>
                  <input
                    type="number"
                    step={0.5}
                    min={0.5}
                    max={30}
                    value={minSliceSec}
                    onChange={(e) => setMinSliceSec(Number(e.target.value))}
                    className="w-full px-2 py-1 bg-[#1E1E24] border border-[#32323C] rounded text-white font-mono"
                  />
                </div>
                <div>
                  <span className="block text-[10px] text-[#9CA3AF] mb-1">Tối đa Max (giây):</span>
                  <input
                    type="number"
                    step={0.5}
                    min={0.5}
                    max={60}
                    value={maxSliceSec}
                    onChange={(e) => setMaxSliceSec(Number(e.target.value))}
                    className="w-full px-2 py-1 bg-[#1E1E24] border border-[#32323C] rounded text-white font-mono"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Variant Count N */}
          <div>
            <label className="block text-[#A1A1AA] mb-1">
              Số lượng video biến thể muốn tạo cùng lúc (N bản):
            </label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={50}
                value={variantCount}
                onChange={(e) => setVariantCount(Math.max(1, Number(e.target.value)))}
                className="w-24 px-2.5 py-1.5 bg-[#141418] border border-[#32323C] rounded text-[#00CAE0] font-mono"
              />
              {[3, 5, 10, 20].map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={variantCount === n}
                  aria-label={`Tạo ${n} biến thể`}
                  onClick={() => setVariantCount(n)}
                  className={`px-2.5 py-1 rounded border text-[11px] font-mono cursor-pointer ${
                    variantCount === n
                      ? 'bg-[#00CAE0] text-black border-[#00CAE0] font-bold'
                      : 'bg-[#141418] text-[#D4D4D8] border-[#32323C] hover:text-white'
                  }`}
                >
                  {n} bản
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 px-4 py-3 bg-[#25252C] border-t border-[#32323C]">
          <button
            type="button"
            onClick={onClose}
            aria-label="Hủy sản xuất hàng loạt"
            className="px-3 py-1.5 bg-[#30303A] hover:bg-[#3B3B48] text-white rounded cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={handleConfirmBatch}
            aria-label="Chạy trộn và đưa vào danh sách xuất hàng loạt"
            className="flex items-center gap-1.5 px-4 py-1.5 font-semibold bg-[#00CAE0] hover:bg-[#00D8EE] text-[#090D12] rounded cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Chạy trộn &amp; Đưa vào danh sách xuất hàng loạt</span>
          </button>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// AI SCENE CUT MODAL (Công cụ cắt clip bằng AI -> Bắt đầu cắt clip)
// ============================================================================
interface AiSceneCutModalProps {
  isOpen: boolean;
  onClose: () => void;
  onRunSceneSplit: (config: {
    mode: 'auto_scene' | 'fixed_interval';
    sensitivity: number;
    intervalSec: number;
    randomRange: boolean;
    minSec: number;
    maxSec: number;
  }) => void;
}

export const AiSceneCutModal: React.FC<AiSceneCutModalProps> = ({
  isOpen,
  onClose,
  onRunSceneSplit,
}) => {
  const [mode, setMode] = useState<'auto_scene' | 'fixed_interval'>('auto_scene');
  const [sensitivity, setSensitivity] = useState(28);
  const [intervalSec, setIntervalSec] = useState(3.0);
  const [randomRange, setRandomRange] = useState(false);
  const [minSec, setMinSec] = useState(2.0);
  const [maxSec, setMaxSec] = useState(4.5);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleConfirmSceneSplit = () => {
    onRunSceneSplit({
      mode,
      sensitivity,
      intervalSec,
      randomRange,
      minSec,
      maxSec,
    });
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Công cụ cắt clip bằng AI (Auto Scene Split)"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Enter') return;
        const target = e.target as HTMLElement | null;
        if (
          target &&
          (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A'].includes(target.tagName) ||
            target.isContentEditable)
        ) {
          return;
        }
        e.preventDefault();
        handleConfirmSceneSplit();
      }}
      className="fixed inset-0 z-[110] flex items-center justify-center bg-black/75 p-4"
    >
      <div className="w-full max-w-[480px] max-h-[90dvh] flex flex-col bg-[#1E1E24] border border-[#32323C] rounded-lg shadow-2xl overflow-hidden text-xs text-[#E4E4E7]">
        <div className="flex items-center justify-between px-4 py-3 bg-[#25252C] border-b border-[#32323C]">
          <div className="flex items-center gap-2 font-semibold text-sm text-white">
            <Scissors className="w-4 h-4 text-[#00CAE0]" />
            <span>Công cụ Cắt Clip Tự Động bằng AI</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng công cụ tách cảnh"
            title="Đóng (Esc)"
            className="p-1 text-[#A1A1AA] hover:text-white rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3.5 flex-1 min-h-0 overflow-y-auto">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              aria-pressed={mode === 'auto_scene'}
              onClick={() => setMode('auto_scene')}
              className={`p-2.5 rounded border text-left transition-colors cursor-pointer ${
                mode === 'auto_scene'
                  ? 'bg-[#00CAE0]/15 border-[#00CAE0] text-white'
                  : 'bg-[#141418] border-[#2E2E38] text-[#A1A1AA]'
              }`}
            >
              <div className="font-semibold text-xs text-[#00CAE0] mb-0.5">
                Chế độ 1: Tự động phát hiện chuyển cảnh
              </div>
              <div className="text-[10px] text-[#9CA3AF]">
                Quét độ chênh lệch màu sắc giữa các khung hình để tách các cảnh phim dài.
              </div>
            </button>

            <button
              type="button"
              aria-pressed={mode === 'fixed_interval'}
              onClick={() => setMode('fixed_interval')}
              className={`p-2.5 rounded border text-left transition-colors cursor-pointer ${
                mode === 'fixed_interval'
                  ? 'bg-[#00CAE0]/15 border-[#00CAE0] text-white'
                  : 'bg-[#141418] border-[#2E2E38] text-[#A1A1AA]'
              }`}
            >
              <div className="font-semibold text-xs text-[#00CAE0] mb-0.5">
                Chế độ 2: Chia nhỏ theo khoảng giây
              </div>
              <div className="text-[10px] text-[#9CA3AF]">
                Cắt tự động mỗi N giây cố định hoặc ngẫu nhiên từ Min đến Max giây.
              </div>
            </button>
          </div>

          {mode === 'auto_scene' ? (
            <div className="p-3 bg-[#141418] border border-[#2B2B34] rounded space-y-2">
              <div className="flex justify-between">
                <span className="text-[#A1A1AA]">Ngưỡng nhạy phát hiện chuyển cảnh:</span>
                <span className="font-mono text-[#00CAE0]">{sensitivity}%</span>
              </div>
              <input
                type="range"
                aria-label="Ngưỡng nhạy phát hiện chuyển cảnh"
                min={10}
                max={80}
                value={sensitivity}
                onChange={(e) => setSensitivity(Number(e.target.value))}
                className="w-full accent-[#00CAE0]"
              />
            </div>
          ) : (
            <div className="p-3 bg-[#141418] border border-[#2B2B34] rounded space-y-2.5">
              <label className="flex items-center gap-2 text-white cursor-pointer">
                <input
                  type="checkbox"
                  checked={randomRange}
                  onChange={(e) => setRandomRange(e.target.checked)}
                  className="accent-[#00CAE0]"
                />
                <span>Cắt độ dài ngẫu nhiên (Min giây → Max giây)</span>
              </label>

              {!randomRange ? (
                <div className="flex items-center justify-between">
                  <span className="text-[#A1A1AA]">Độ dài mỗi clip con (giây):</span>
                  <input
                    type="number"
                    step={0.5}
                    min={1}
                    max={60}
                    value={intervalSec}
                    onChange={(e) => setIntervalSec(Math.max(1, Number(e.target.value)))}
                    className="w-24 px-2 py-1 bg-[#1E1E24] border border-[#32323C] rounded text-white font-mono"
                  />
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <span className="block text-[10px] text-[#9CA3AF] mb-1">Min (giây):</span>
                    <input
                      type="number"
                      step={0.5}
                      min={1}
                      max={30}
                      value={minSec}
                      onChange={(e) => setMinSec(Number(e.target.value))}
                      className="w-full px-2 py-1 bg-[#1E1E24] border border-[#32323C] rounded text-white font-mono"
                    />
                  </div>
                  <div>
                    <span className="block text-[10px] text-[#9CA3AF] mb-1">Max (giây):</span>
                    <input
                      type="number"
                      step={0.5}
                      min={1}
                      max={60}
                      value={maxSec}
                      onChange={(e) => setMaxSec(Number(e.target.value))}
                      className="w-full px-2 py-1 bg-[#1E1E24] border border-[#32323C] rounded text-white font-mono"
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 px-4 py-3 bg-[#25252C] border-t border-[#32323C]">
          <button
            type="button"
            onClick={onClose}
            aria-label="Hủy tách cảnh"
            className="px-3 py-1.5 bg-[#30303A] hover:bg-[#3B3B48] text-white rounded cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={handleConfirmSceneSplit}
            aria-label="Tách cảnh và đẩy xuống Timeline"
            className="flex items-center gap-1.5 px-4 py-1.5 font-semibold bg-[#00CAE0] hover:bg-[#00D8EE] text-[#090D12] rounded cursor-pointer"
          >
            <Scissors className="w-3.5 h-3.5" />
            <span>Tách cảnh &amp; Đẩy xuống Timeline</span>
          </button>
        </div>
      </div>
    </div>
  );
};