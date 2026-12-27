import React, { useEffect, useState } from 'react';
import { NEW_YORK_MORNING_IMG, SCENE_B_PREVIEW_IMG, type VisualPreviewSpec } from '../utils/visualCatalog';
import { applyCubeLutToRgba, parseCube3dLut, type Cube3dLut } from '../utils/lutPresets';
import {
  getCachedGlTransitionThumbUrl,
  getOrRenderGlTransitionThumbUrl,
} from '../utils/glTransitionRenderer';
import { getGlEffectThumbUrl } from '../utils/glVisualEffects';

const lutThumbUrlCache = new Map<string, string>();
const lutParsedCache = new Map<string, Cube3dLut>();
const lutThumbInFlight = new Map<string, Promise<string | null>>();
let cachedSampleImageDataPromise: Promise<ImageData | null> | null = null;

function loadSamplePreviewImageData(): Promise<ImageData | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return Promise.resolve(null);
  }
  if (cachedSampleImageDataPromise) return cachedSampleImageDataPromise;
  cachedSampleImageDataPromise = new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const w = 144;
        const h = 108;
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(ctx.getImageData(0, 0, w, h));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = NEW_YORK_MORNING_IMG;
  });
  return cachedSampleImageDataPromise;
}

async function getOrRenderLutThumbUrl(lutUrl: string): Promise<string | null> {
  const cached = lutThumbUrlCache.get(lutUrl);
  if (cached) return cached;
  const inflight = lutThumbInFlight.get(lutUrl);
  if (inflight) return inflight;

  const task = (async () => {
    try {
      const sample = await loadSamplePreviewImageData();
      if (!sample || typeof document === 'undefined') return null;

      let lut = lutParsedCache.get(lutUrl);
      if (!lut) {
        const resp = await fetch(lutUrl);
        if (!resp.ok) return null;
        const text = await resp.text();
        lut = parseCube3dLut(text);
        lutParsedCache.set(lutUrl, lut);
      }

      const graded = applyCubeLutToRgba(sample.data, lut, 1.0);
      const c = document.createElement('canvas');
      c.width = sample.width;
      c.height = sample.height;
      const ctx = c.getContext('2d');
      if (!ctx) return null;
      ctx.putImageData(new ImageData(new Uint8ClampedArray(graded), sample.width, sample.height), 0, 0);
      const dataUrl = c.toDataURL('image/jpeg', 0.88);
      lutThumbUrlCache.set(lutUrl, dataUrl);
      return dataUrl;
    } catch {
      return null;
    } finally {
      lutThumbInFlight.delete(lutUrl);
    }
  })();

  lutThumbInFlight.set(lutUrl, task);
  return task;
}

interface NyPreviewThumbProps {
  spec: VisualPreviewSpec;
  className?: string;
}

export const NyPreviewThumb: React.FC<NyPreviewThumbProps> = ({ spec, className = '' }) => {
  const { imgStyle, overlayStyle, splitGrid, dualScene, lutUrl, glShaderName, glPreview, glEffectId } = spec;
  const [lutThumbSrc, setLutThumbSrc] = useState<string | null>(() =>
    lutUrl ? lutThumbUrlCache.get(lutUrl) || null : null
  );
  const [glThumbSrc, setGlThumbSrc] = useState<string | null>(() =>
    glShaderName ? getCachedGlTransitionThumbUrl(glShaderName) : null
  );

  useEffect(() => {
    let active = true;
    if (!lutUrl) {
      setLutThumbSrc(null);
      return;
    }
    const hit = lutThumbUrlCache.get(lutUrl);
    if (hit) {
      setLutThumbSrc(hit);
      return;
    }
    setLutThumbSrc(null);
    void getOrRenderLutThumbUrl(lutUrl).then((res) => {
      if (active) setLutThumbSrc(res);
    });
    return () => {
      active = false;
    };
  }, [lutUrl]);

  useEffect(() => {
    let active = true;
    if (glEffectId) {
      setGlThumbSrc(null);
      void getGlEffectThumbUrl(glEffectId).then((res) => {
        if (active) setGlThumbSrc(res);
      });
      return () => {
        active = false;
      };
    }
    if (!glShaderName) {
      setGlThumbSrc(null);
      return;
    }
    const hit = getCachedGlTransitionThumbUrl(glShaderName);
    if (hit) {
      setGlThumbSrc(hit);
      return;
    }
    setGlThumbSrc(null);
    void getOrRenderGlTransitionThumbUrl(glShaderName, glPreview ?? 0.45).then((res) => {
      if (active) setGlThumbSrc(res);
    });
    return () => {
      active = false;
    };
  }, [glShaderName, glPreview, glEffectId]);

  if (glThumbSrc) {
    return (
      <div data-keep-dark="true" className={`relative w-full h-full overflow-hidden bg-[#0B1220] ${className}`}>
        <img
          src={glThumbSrc}
          alt={glEffectId ? 'Effect Preview' : 'Transition Preview'}
          loading="lazy"
          decoding="async"
          draggable={false}
          className="w-full h-full object-cover object-center select-none"
        />
      </div>
    );
  }

  const activeImgSrc = lutThumbSrc || NEW_YORK_MORNING_IMG;
  const activeImgStyle = lutThumbSrc ? { ...imgStyle, filter: undefined } : imgStyle;

  return (
    <div data-keep-dark="true" className={`relative w-full h-full overflow-hidden bg-[#0B1220] ${className}`}>
      {splitGrid === '2x2' ? (
        <div className="grid grid-cols-2 grid-rows-2 w-full h-full gap-[1px] bg-black/50">
          {[0, 1, 2, 3].map((idx) => (
            <img
              key={idx}
              src={activeImgSrc}
              alt="Preview"
              loading="lazy"
              decoding="async"
              draggable={false}
              style={activeImgStyle}
              className="w-full h-full object-cover select-none"
            />
          ))}
        </div>
      ) : splitGrid === '1x2' ? (
        <div className="grid grid-cols-2 w-full h-full gap-[1px] bg-black/50">
          <img
            src={activeImgSrc}
            alt="Preview A"
            loading="lazy"
            decoding="async"
            draggable={false}
            style={activeImgStyle}
            className="w-full h-full object-cover select-none"
          />
          <img
            src={SCENE_B_PREVIEW_IMG}
            alt="Preview B"
            loading="lazy"
            decoding="async"
            draggable={false}
            style={activeImgStyle}
            className="w-full h-full object-cover select-none"
          />
        </div>
      ) : splitGrid === '1x2_h' ? (
        <div className="grid grid-rows-2 w-full h-full gap-[1px] bg-black/50">
          <img
            src={activeImgSrc}
            alt="Preview Top"
            loading="lazy"
            decoding="async"
            draggable={false}
            style={activeImgStyle}
            className="w-full h-full object-cover select-none"
          />
          <img
            src={SCENE_B_PREVIEW_IMG}
            alt="Preview Bottom"
            loading="lazy"
            decoding="async"
            draggable={false}
            style={activeImgStyle}
            className="w-full h-full object-cover select-none"
          />
        </div>
      ) : splitGrid === '3x1' ? (
        <div className="grid grid-cols-3 w-full h-full gap-[1px] bg-black/50">
          {[activeImgSrc, SCENE_B_PREVIEW_IMG, activeImgSrc].map((src, idx) => (
            <img
              key={idx}
              src={src}
              alt="Preview Split"
              loading="lazy"
              decoding="async"
              draggable={false}
              style={activeImgStyle}
              className="w-full h-full object-cover select-none"
            />
          ))}
        </div>
      ) : (
        <img
          src={activeImgSrc}
          alt="Preview"
          loading="lazy"
          decoding="async"
          draggable={false}
          style={activeImgStyle}
          className="w-full h-full object-cover object-center select-none transition-transform duration-300"
        />
      )}

      {dualScene && (
        <img
          src={SCENE_B_PREVIEW_IMG}
          alt="Scene B Transition"
          loading="lazy"
          decoding="async"
          draggable={false}
          style={dualScene.sceneBStyle}
          className="absolute inset-0 w-full h-full object-cover object-center select-none pointer-events-none"
        />
      )}

      {overlayStyle && (
        <div className="absolute inset-0 pointer-events-none" style={overlayStyle} />
      )}
    </div>
  );
};
