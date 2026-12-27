// Real-time & Export AI Background Removal (Auto Cutout) using @mediapipe/tasks-vision (Selfie Segmenter)
// Runs 100% free in the browser (PC & Mobile) with zero API keys.

let segmenterPromise: Promise<any> | null = null;
let segmenterFailedUntilMs = 0;

const maskCanvasCache = new Map<string, HTMLCanvasElement>();
const inFlightMaskKeys = new Set<string>();
let tempSegCanvas: HTMLCanvasElement | null = null;
let tempMaskCanvas: HTMLCanvasElement | null = null;
let exportInputCanvas: HTMLCanvasElement | null = null;

async function getSegmenter(): Promise<any> {
  if (Date.now() < segmenterFailedUntilMs) return null;
  if (!segmenterPromise) {
    segmenterPromise = (async () => {
      let vision: any;
      try {
        vision = await import(/* @vite-ignore */ 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs');
        const { FilesetResolver, ImageSegmenter } = vision;
        const fileset = await FilesetResolver.forVisionTasks(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm'
        );
        return await ImageSegmenter.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath:
              'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite',
            delegate: 'GPU',
          },
          runningMode: 'IMAGE',
          outputCategoryMask: false,
          outputConfidenceMasks: true,
        });
      } catch {
        try {
          if (!vision) {
            vision = await import(/* @vite-ignore */ 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs');
          }
          const { FilesetResolver, ImageSegmenter } = vision;
          const fileset = await FilesetResolver.forVisionTasks(
            'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm'
          );
          return await ImageSegmenter.createFromOptions(fileset, {
            baseOptions: {
              modelAssetPath:
                'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite',
              delegate: 'CPU',
            },
            runningMode: 'IMAGE',
            outputCategoryMask: false,
            outputConfidenceMasks: true,
          });
        } catch {
          segmenterFailedUntilMs = Date.now() + 15_000;
          segmenterPromise = null;
          return null;
        }
      }
    })();
  }
  return segmenterPromise;
}

export function warmUpBackgroundSegmenter(): void {
  void getSegmenter();
}

function applyMaskToOffscreen(
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  confidence: Float32Array,
  maskW: number,
  maskH: number,
  targetCanvas?: HTMLCanvasElement
): HTMLCanvasElement | null {
  if (typeof document === 'undefined' || srcW <= 0 || srcH <= 0) return null;
  if (!tempMaskCanvas) tempMaskCanvas = document.createElement('canvas');
  tempMaskCanvas.width = maskW;
  tempMaskCanvas.height = maskH;
  const mCtx = tempMaskCanvas.getContext('2d');
  if (!mCtx) return null;

  const imgData = mCtx.createImageData(maskW, maskH);
  const d = imgData.data;
  for (let i = 0; i < confidence.length; i++) {
    const c = confidence[i];
    // Cubic smoothstep alpha feathering around threshold 0.32 -> 0.68 for silky hair/edge transitions
    let alpha = 0;
    if (c >= 0.68) {
      alpha = 255;
    } else if (c > 0.32) {
      const t = (c - 0.32) / 0.36;
      alpha = Math.round(t * t * (3 - 2 * t) * 255);
    }
    const p = i * 4;
    d[p] = 255;
    d[p + 1] = 255;
    d[p + 2] = 255;
    d[p + 3] = alpha;
  }
  mCtx.putImageData(imgData, 0, 0);

  const outCanvas = targetCanvas ?? (tempSegCanvas || (tempSegCanvas = document.createElement('canvas')));
  outCanvas.width = srcW;
  outCanvas.height = srcH;
  const sCtx = outCanvas.getContext('2d');
  if (!sCtx) return null;

  sCtx.clearRect(0, 0, srcW, srcH);
  sCtx.globalCompositeOperation = 'source-over';
  sCtx.drawImage(source, 0, 0, srcW, srcH);
  sCtx.globalCompositeOperation = 'destination-in';
  sCtx.imageSmoothingEnabled = true;
  sCtx.imageSmoothingQuality = 'high';
  sCtx.filter = 'blur(1px)';
  sCtx.drawImage(tempMaskCanvas, 0, 0, srcW, srcH);
  sCtx.filter = 'none';
  sCtx.globalCompositeOperation = 'source-over';

  return outCanvas;
}

/**
 * Synchronous cached cutout for real-time 60fps Canvas preview.
 * Triggers background segmentation if model is ready; returns masked canvas or null.
 */
export function getCutoutFrameSync(
  clipId: string,
  timeBucket: number,
  source: HTMLVideoElement | HTMLImageElement | ImageBitmap,
  srcW: number,
  srcH: number
): HTMLCanvasElement | null {
  if (!(Number.isFinite(srcW) && srcW > 0 && Number.isFinite(srcH) && srcH > 0)) return null;
  const cacheKey = `${clipId}:${timeBucket}`;
  const cached = maskCanvasCache.get(cacheKey);
  if (cached) return cached;

  // Deduplicate concurrent async segmentation calls for the same clip & timeBucket
  if (!inFlightMaskKeys.has(cacheKey)) {
    inFlightMaskKeys.add(cacheKey);
    // Snapshot frame synchronously so seeking/unloading the video before the model resolves doesn't cache the wrong frame
    const frameSnap = document.createElement('canvas');
    frameSnap.width = srcW;
    frameSnap.height = srcH;
    const frameSnapCtx = frameSnap.getContext('2d');
    try {
      frameSnapCtx?.drawImage(source, 0, 0, srcW, srcH);
    } catch {
      inFlightMaskKeys.delete(cacheKey);
      return null;
    }

    void getSegmenter()
      .then((segmenter) => {
        if (!segmenter) return;
        let res: any = null;
        let mask: any = null;
        try {
          res = segmenter.segment(frameSnap);
          mask = res?.confidenceMasks?.[0];
          if (!mask) return;
          const floatData = mask.getAsFloat32Array();
          const masked = applyMaskToOffscreen(frameSnap, srcW, srcH, floatData, mask.width, mask.height);
          if (masked) {
            const snap = document.createElement('canvas');
            snap.width = srcW;
            snap.height = srcH;
            snap.getContext('2d')?.drawImage(masked, 0, 0);
            // Keep cache bounded to 12 entries to save mobile RAM
            if (maskCanvasCache.size > 12) {
              const firstKey = maskCanvasCache.keys().next().value;
              if (firstKey) maskCanvasCache.delete(firstKey);
            }
            maskCanvasCache.set(cacheKey, snap);
          }
        } catch {
          // Ignore transient frame errors
        } finally {
          try {
            mask?.close?.();
          } catch {
            // Ignore close error
          }
          try {
            res?.close?.();
          } catch {
            // Ignore close error
          }
        }
      })
      .finally(() => {
        inFlightMaskKeys.delete(cacheKey);
      });
  }

  // Return most recent cached frame for this clip if available so preview never flickers
  for (const [k, v] of Array.from(maskCanvasCache.entries()).reverse()) {
    if (k.startsWith(`${clipId}:`)) return v;
  }
  return null;
}

/**
 * Awaitable cutout for offline frame-by-frame WebCodecs MP4 export.
 */
export async function getCutoutFrameAsync(
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  targetCanvas?: HTMLCanvasElement
): Promise<HTMLCanvasElement | null> {
  if (!(Number.isFinite(srcW) && srcW > 0 && Number.isFinite(srcH) && srcH > 0)) return null;
  const segmenter = await getSegmenter();
  if (!segmenter) return null;
  let res: any = null;
  let mask: any = null;
  try {
    if (!exportInputCanvas) exportInputCanvas = document.createElement('canvas');
    exportInputCanvas.width = Math.min(640, srcW);
    exportInputCanvas.height = Math.max(2, Math.round((Math.min(640, srcW) / srcW) * srcH));
    exportInputCanvas.getContext('2d')?.drawImage(source, 0, 0, exportInputCanvas.width, exportInputCanvas.height);

    res = segmenter.segment(exportInputCanvas);
    mask = res?.confidenceMasks?.[0];
    if (!mask) return null;
    const floatData = mask.getAsFloat32Array();
    return applyMaskToOffscreen(
      source,
      srcW,
      srcH,
      floatData,
      mask.width,
      mask.height,
      targetCanvas
    );
  } catch {
    return null;
  } finally {
    try {
      mask?.close?.();
    } catch {
      // Ignore close error
    }
    try {
      res?.close?.();
    } catch {
      // Ignore close error
    }
  }
}
