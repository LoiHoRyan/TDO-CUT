import React, { useEffect, useState } from 'react';
import { NEW_YORK_MORNING_IMG, type VisualPreviewSpec } from '../utils/visualCatalog';
import { applyCubeLutToRgba, parseCube3dLut, type Cube3dLut } from '../utils/lutPresets';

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
  const { imgStyle, overlayStyle, splitLayout, lutUrl } = spec;
  const [lutThumbSrc, setLutThumbSrc] = useState<string | null>(() =>
    lutUrl ? lutThumbUrlCache.get(lutUrl) || null : null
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
    void getOrRenderLutThumbUrl(lutUrl).then((res) => {
      if (active && res) setLutThumbSrc(res);
    });
    return () => {
      active = false;
    };
  }, [lutUrl]);

  const activeImgSrc = lutThumbSrc || NEW_YORK_MORNING_IMG;
  const activeImgStyle = lutThumbSrc ? { ...imgStyle, filter: undefined } : imgStyle;

  return (
    <div data-keep-dark="true" className={`relative w-full h-full overflow-hidden bg-[#0B1220] ${className}`}>
      {splitLayout === '2x2' ? (
        <div className="grid grid-cols-2 grid-rows-2 w-full h-full gap-[1px] bg-black/70">
          {[0, 1, 2, 3].map((idx) => (
            <img
              key={idx}
              src={activeImgSrc}
              alt="NY preview"
              loading="lazy"
              decoding="async"
              draggable={false}
              style={activeImgStyle}
              className="w-full h-full object-cover select-none"
            />
          ))}
        </div>
      ) : splitLayout === '1x2' ? (
        <div className="grid grid-cols-2 w-full h-full gap-[1.5px] bg-white/80">
          <img
            src={activeImgSrc}
            alt="NY preview left"
            loading="lazy"
            decoding="async"
            draggable={false}
            style={activeImgStyle}
            className="w-full h-full object-cover select-none"
          />
          <img
            src={activeImgSrc}
            alt="NY preview right"
            loading="lazy"
            decoding="async"
            draggable={false}
            style={{ ...activeImgStyle, filter: `${activeImgStyle.filter || ''} brightness(0.82) contrast(1.15)`.trim() }}
            className="w-full h-full object-cover select-none"
          />
        </div>
      ) : splitLayout === '1x2_h' ? (
        <div className="grid grid-rows-2 w-full h-full gap-[1.5px] bg-white/80">
          <img
            src={activeImgSrc}
            alt="NY preview top"
            loading="lazy"
            decoding="async"
            draggable={false}
            style={activeImgStyle}
            className="w-full h-full object-cover select-none"
          />
          <img
            src={activeImgSrc}
            alt="NY preview bottom"
            loading="lazy"
            decoding="async"
            draggable={false}
            style={{ ...activeImgStyle, filter: `${activeImgStyle.filter || ''} brightness(0.82) contrast(1.15)`.trim() }}
            className="w-full h-full object-cover select-none"
          />
        </div>
      ) : (
        <img
          src={activeImgSrc}
          alt="NY preview"
          loading="lazy"
          decoding="async"
          draggable={false}
          style={activeImgStyle}
          className="w-full h-full object-cover object-center select-none transition-transform duration-300"
        />
      )}

      {splitLayout === 'cinema_bars' && (
        <>
          <div className="absolute top-0 inset-x-0 h-[18%] bg-black" />
          <div className="absolute bottom-0 inset-x-0 h-[18%] bg-black" />
        </>
      )}

      {splitLayout === 'crt' && (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            boxShadow: 'inset 0 0 14px 4px rgba(0,0,0,0.85)',
            background: 'repeating-linear-gradient(0deg, rgba(0,0,0,0.22) 0 1px, transparent 1px 3px)',
          }}
        />
      )}

      {splitLayout === 'blinds' && (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background: 'repeating-linear-gradient(0deg, transparent 0 7px, rgba(15,23,42,0.75) 7px 10px)',
          }}
        />
      )}

      {splitLayout === 'iris' && (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background: 'radial-gradient(circle, transparent 42%, rgba(15,23,42,0.85) 45%)',
          }}
        />
      )}

      {splitLayout === 'diagonal' && (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background: 'linear-gradient(135deg, transparent 48%, rgba(255,255,255,0.75) 50%, transparent 52%)',
          }}
        />
      )}

      {splitLayout === 'wipe' && (
        <div className="absolute inset-y-0 right-0 w-[22%] bg-[#0F172A]/85 border-l-2 border-[#00CAE0]" />
      )}

      {splitLayout === 'diamond' && (
        <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
          <div className="w-[54%] h-[54%] rotate-45 border-2 border-[#00CAE0] bg-transparent shadow-[0_0_0_99px_rgba(15,23,42,0.55)]" />
        </div>
      )}

      {splitLayout === 'curtain' && (
        <>
          <div className="absolute inset-y-0 left-0 w-[18%] bg-[#0F172A]/90 border-r border-[#00CAE0]/80" />
          <div className="absolute inset-y-0 right-0 w-[18%] bg-[#0F172A]/90 border-l border-[#00CAE0]/80" />
        </>
      )}

      {overlayStyle && (
        <div className="absolute inset-0 pointer-events-none" style={overlayStyle} />
      )}
    </div>
  );
};
