import { NEW_YORK_MORNING_IMG, SCENE_B_PREVIEW_IMG } from './visualCatalog';
import { getCustomGlTransitionShader, resolveCustomGlTransitionKey } from './glCustomTransitions';

export interface CompactGlShaderEntry {
  g: string;
  d: Record<string, number | boolean | number[]>;
  p: Record<string, string>;
  v?: number;
}

type GlShaderDictionary = Record<string, CompactGlShaderEntry>;

let shaderDict: GlShaderDictionary | null = null;
let shaderDictPromise: Promise<GlShaderDictionary | null> | null = null;

export function getLoadedGlTransitionsDict(): GlShaderDictionary | null {
  return shaderDict;
}

export async function ensureGlTransitionsLoaded(): Promise<GlShaderDictionary | null> {
  if (shaderDict) return shaderDict;
  if (shaderDictPromise) return shaderDictPromise;
  if (typeof fetch !== 'function') return null;

  shaderDictPromise = fetch('/assets/transitions/gl-transitions.min.json')
    .then((resp) => (resp.ok ? resp.json() : null))
    .then((json: GlShaderDictionary | null) => {
      if (json && typeof json === 'object') {
        shaderDict = json;
      } else {
        shaderDictPromise = null;
      }
      return shaderDict;
    })
    .catch(() => {
      shaderDictPromise = null;
      return null;
    });

  return shaderDictPromise;
}

export function resolveGlTransitionShaderName(transitionId: string | undefined): string | null {
  if (!transitionId) return null;
  const customKey = resolveCustomGlTransitionKey(transitionId);
  if (customKey) return customKey;
  if (transitionId.startsWith('gl_')) {
    return transitionId.slice(3);
  }
  return null;
}

export interface GlTransitionRenderOptions {
  toFilterCss?: string;
  fromFilterCss?: string;
  softness?: number;        // 0 .. 100 (default 50)
  directionDeg?: number;    // 0 .. 360 (default 0)
  fromRotationDeg?: number; // tkhd / clip rotation for outgoing frame
  toRotationDeg?: number;   // tkhd / clip rotation for incoming frame
  fromScale?: number;       // 1.0 = 100%
  fromPosX?: number;        // 1920-ref pixels
  fromPosY?: number;        // 1080-ref pixels
  fromFlipH?: boolean;
  fromFlipV?: boolean;
  fromOpacity?: number;     // 0 .. 1
  toScale?: number;         // 1.0 = 100%
  toPosX?: number;          // 1920-ref pixels
  toPosY?: number;          // 1080-ref pixels
  toFlipH?: boolean;
  toFlipV?: boolean;
  toOpacity?: number;       // 0 .. 1
}

// Shared WebGL2 state (single reusable offscreen context so we never hit context limits)
let glCanvas: HTMLCanvasElement | null = null;
let glCtx: WebGL2RenderingContext | null = null;
let quadVbo: WebGLBuffer | null = null;
let vertexShaderObj: WebGLShader | null = null;
let texFrom: WebGLTexture | null = null;
let texTo: WebGLTexture | null = null;
const programCache = new Map<string, WebGLProgram>();
const failedShaders = new Set<string>();

let normFromCanvas: HTMLCanvasElement | null = null;
let normToCanvas: HTMLCanvasElement | null = null;

const VERTEX_SHADER_SRC = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPos;
out vec2 _uv;
void main() {
  _uv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

function getSharedWebGL2Context(): WebGL2RenderingContext | null {
  if (typeof document === 'undefined') return null;
  if (glCtx && !glCtx.isContextLost()) return glCtx;

  programCache.clear();
  failedShaders.clear();
  vertexShaderObj = null;
  quadVbo = null;
  texFrom = null;
  texTo = null;

  if (!glCanvas || glCtx?.isContextLost()) {
    glCanvas = document.createElement('canvas');
  }
  const gl = glCanvas.getContext('webgl2', {
    alpha: true,
    premultipliedAlpha: false,
    preserveDrawingBuffer: true,
    antialias: false,
    powerPreference: 'high-performance',
  });
  if (!gl || gl.isContextLost()) return null;

  const vs = gl.createShader(gl.VERTEX_SHADER);
  if (!vs) return null;
  gl.shaderSource(vs, VERTEX_SHADER_SRC);
  gl.compileShader(vs);
  if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) {
    gl.deleteShader(vs);
    return null;
  }

  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

  const createTex = () => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };

  vertexShaderObj = vs;
  quadVbo = vbo;
  texFrom = createTex();
  texTo = createTex();
  glCtx = gl;
  return gl;
}

function getOrCompileTransitionProgram(
  gl: WebGL2RenderingContext,
  shaderName: string,
  glslBody: string
): WebGLProgram | null {
  const existing = programCache.get(shaderName);
  if (existing) {
    // Refresh LRU order
    programCache.delete(shaderName);
    programCache.set(shaderName, existing);
    return existing;
  }
  if (failedShaders.has(shaderName) || !vertexShaderObj) return null;

  const fragSrc = `#version 300 es
precision highp float;
in vec2 _uv;
out vec4 _fragColor;
uniform sampler2D from;
uniform sampler2D to;
uniform float progress;
uniform float ratio;
uniform float uSoftness;
uniform float uDirection;
vec4 getFromColor(vec2 uv) {
  return texture(from, clamp(uv, 0.0, 1.0));
}
vec4 getToColor(vec2 uv) {
  return texture(to, clamp(uv, 0.0, 1.0));
}
vec4 tdSafeFrom(vec2 uv) {
  return getFromColor(clamp(uv, vec2(0.001), vec2(0.999)));
}
vec4 tdSafeTo(vec2 uv) {
  return getToColor(clamp(uv, vec2(0.001), vec2(0.999)));
}
${glslBody}
void main() {
  _fragColor = transition(_uv);
}`;

  const fs = gl.createShader(gl.FRAGMENT_SHADER);
  if (!fs) return null;
  gl.shaderSource(fs, fragSrc);
  gl.compileShader(fs);
  if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
    failedShaders.add(shaderName);
    gl.deleteShader(fs);
    return null;
  }

  const prog = gl.createProgram();
  if (!prog) {
    gl.deleteShader(fs);
    return null;
  }
  gl.attachShader(prog, vertexShaderObj);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(fs);

  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    failedShaders.add(shaderName);
    gl.deleteProgram(prog);
    return null;
  }

  if (programCache.size >= 64) {
    const oldestKey = programCache.keys().next().value;
    if (oldestKey) {
      const oldProg = programCache.get(oldestKey);
      if (oldProg) gl.deleteProgram(oldProg);
      programCache.delete(oldestKey);
    }
  }
  programCache.set(shaderName, prog);
  return prog;
}

function bindUniforms(
  gl: WebGL2RenderingContext,
  prog: WebGLProgram,
  entry: CompactGlShaderEntry,
  progress: number,
  ratio: number,
  softness01: number,
  directionRad: number
): void {
  const progLoc = gl.getUniformLocation(prog, 'progress');
  if (progLoc) gl.uniform1f(progLoc, progress);
  const ratioLoc = gl.getUniformLocation(prog, 'ratio');
  if (ratioLoc) gl.uniform1f(ratioLoc, ratio);
  const softLoc = gl.getUniformLocation(prog, 'uSoftness');
  if (softLoc) gl.uniform1f(softLoc, softness01);
  const dirLoc = gl.getUniformLocation(prog, 'uDirection');
  if (dirLoc) gl.uniform1f(dirLoc, directionRad);

  for (const [key, val] of Object.entries(entry.d || {})) {
    const loc = gl.getUniformLocation(prog, key);
    if (!loc) continue;
    const type = entry.p?.[key] || '';
    if (type === 'int') {
      gl.uniform1i(loc, Math.round(Number(val) || 0));
    } else if (type === 'bool') {
      gl.uniform1i(loc, val ? 1 : 0);
    } else if (type === 'vec2' && Array.isArray(val)) {
      gl.uniform2f(loc, Number(val[0]) || 0, Number(val[1]) || 0);
    } else if (type === 'ivec2' && Array.isArray(val)) {
      gl.uniform2i(loc, Math.round(Number(val[0]) || 0), Math.round(Number(val[1]) || 0));
    } else if (type === 'vec3' && Array.isArray(val)) {
      gl.uniform3f(loc, Number(val[0]) || 0, Number(val[1]) || 0, Number(val[2]) || 0);
    } else if (type === 'vec4' && Array.isArray(val)) {
      gl.uniform4f(
        loc,
        Number(val[0]) || 0,
        Number(val[1]) || 0,
        Number(val[2]) || 0,
        val[3] !== undefined && val[3] !== null && Number.isFinite(Number(val[3]))
          ? Number(val[3])
          : 1
      );
    } else {
      gl.uniform1f(loc, Number(val) || 0);
    }
  }
}

function getSourceDims(src: CanvasImageSource): { sw: number; sh: number } {
  if (typeof HTMLVideoElement !== 'undefined' && src instanceof HTMLVideoElement) {
    return { sw: src.videoWidth || 1, sh: src.videoHeight || 1 };
  }
  if (typeof HTMLImageElement !== 'undefined' && src instanceof HTMLImageElement) {
    return { sw: src.naturalWidth || src.width || 1, sh: src.naturalHeight || src.height || 1 };
  }
  const anySrc = src as {
    displayWidth?: number;
    displayHeight?: number;
    codedWidth?: number;
    codedHeight?: number;
    width?: number;
    height?: number;
  };
  return {
    sw: anySrc.displayWidth || anySrc.codedWidth || anySrc.width || 1,
    sh: anySrc.displayHeight || anySrc.codedHeight || anySrc.height || 1,
  };
}

interface ContainClipTransform {
  filterCss?: string;
  rotationDeg?: number;
  scale?: number;
  posX?: number;
  posY?: number;
  flipH?: boolean;
  flipV?: boolean;
  opacity?: number;
}

function prepareContainCanvas(
  cacheSlot: 'from' | 'to',
  source: CanvasImageSource | null,
  w: number,
  h: number,
  tx: ContainClipTransform = {}
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  let cvs = cacheSlot === 'from' ? normFromCanvas : normToCanvas;
  if (!cvs) {
    cvs = document.createElement('canvas');
    if (cacheSlot === 'from') normFromCanvas = cvs;
    else normToCanvas = cvs;
  }
  if (cvs.width !== w) cvs.width = w;
  if (cvs.height !== h) cvs.height = h;
  const c2d = cvs.getContext('2d');
  if (!c2d) return null;

  const rotationDeg = tx.rotationDeg ?? 0;
  const clipScale = Math.max(0.05, tx.scale ?? 1);
  const posXOffset = ((tx.posX ?? 0) / 1920) * w;
  const posYOffset = ((tx.posY ?? 0) / 1080) * h;
  const flipX = tx.flipH ? -1 : 1;
  const flipY = tx.flipV ? -1 : 1;
  const alpha = Math.max(0, Math.min(1, tx.opacity ?? 1));

  c2d.save();
  c2d.fillStyle = '#000000';
  c2d.fillRect(0, 0, w, h);
  if (source && alpha > 0) {
    if (tx.filterCss) c2d.filter = tx.filterCss;
    c2d.globalAlpha = alpha;
    const { sw, sh } = getSourceDims(source);
    const normRot = ((Math.round(rotationDeg) % 360) + 360) % 360;
    const swapDims = normRot === 90 || normRot === 270;
    const dispW = swapDims ? sh : sw;
    const dispH = swapDims ? sw : sh;
    const fitScale = Math.min(w / Math.max(1, dispW), h / Math.max(1, dispH));
    const dw = sw * fitScale;
    const dh = sh * fitScale;
    c2d.translate(w / 2 + posXOffset, h / 2 + posYOffset);
    if (rotationDeg !== 0) {
      c2d.rotate((rotationDeg * Math.PI) / 180);
    }
    if (flipX !== 1 || flipY !== 1 || clipScale !== 1) {
      c2d.scale(clipScale * flipX, clipScale * flipY);
    }
    c2d.drawImage(source, -dw / 2, -dh / 2, dw, dh);
  }
  c2d.restore();
  return cvs;
}

/**
 * Renders any built-in custom or MIT gl-transitions GLSL shader synchronously onto targetCtx.
 * Returns true if WebGL rendered the frame, false if shader isn't loaded yet or WebGL unavailable.
 */
export function renderGlTransitionTo2dCanvas(
  targetCtx: CanvasRenderingContext2D,
  shaderName: string,
  fromSource: CanvasImageSource | null,
  toSource: CanvasImageSource,
  progress: number,
  w: number,
  h: number,
  optionsOrToFilterCss?: string | GlTransitionRenderOptions
): boolean {
  const opts: GlTransitionRenderOptions =
    typeof optionsOrToFilterCss === 'string'
      ? { toFilterCss: optionsOrToFilterCss }
      : (optionsOrToFilterCss || {});

  const customDef = getCustomGlTransitionShader(shaderName);
  let entry: CompactGlShaderEntry | undefined;
  if (customDef) {
    entry = { g: customDef.glsl, d: {}, p: {} };
  } else {
    if (!shaderDict) {
      void ensureGlTransitionsLoaded();
      return false;
    }
    entry = shaderDict[shaderName];
  }
  if (!entry) return false;

  const gl = getSharedWebGL2Context();
  if (!gl || !glCanvas || !texFrom || !texTo || !quadVbo) return false;

  const prog = getOrCompileTransitionProgram(gl, shaderName, entry.g);
  if (!prog) return false;

  const safeW = Number.isFinite(w) ? w : 640;
  const safeH = Number.isFinite(h) ? h : 360;
  const rw = Math.max(2, Math.round(safeW));
  const rh = Math.max(2, Math.round(safeH));
  const fromNorm = prepareContainCanvas('from', fromSource, rw, rh, {
    filterCss: opts.fromFilterCss,
    rotationDeg: opts.fromRotationDeg ?? 0,
    scale: opts.fromScale,
    posX: opts.fromPosX,
    posY: opts.fromPosY,
    flipH: opts.fromFlipH,
    flipV: opts.fromFlipV,
    opacity: opts.fromOpacity,
  });
  const toNorm = prepareContainCanvas('to', toSource, rw, rh, {
    filterCss: opts.toFilterCss,
    rotationDeg: opts.toRotationDeg ?? 0,
    scale: opts.toScale,
    posX: opts.toPosX,
    posY: opts.toPosY,
    flipH: opts.toFlipH,
    flipV: opts.toFlipV,
    opacity: opts.toOpacity,
  });
  if (!fromNorm || !toNorm) return false;

  try {
    if (glCanvas.width !== rw) glCanvas.width = rw;
    if (glCanvas.height !== rh) glCanvas.height = rh;
    gl.viewport(0, 0, rw, rh);

    gl.useProgram(prog);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texFrom);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, fromNorm);
    const fromLoc = gl.getUniformLocation(prog, 'from');
    if (fromLoc) gl.uniform1i(fromLoc, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, texTo);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, toNorm);
    const toLoc = gl.getUniformLocation(prog, 'to');
    if (toLoc) gl.uniform1i(toLoc, 1);

    const safeProgress = Number.isFinite(progress) ? progress : 0;
    const clampedP = Math.max(0, Math.min(1, safeProgress));
    const softnessRaw = Number.isFinite(opts.softness) ? Number(opts.softness) : 50;
    const dirRaw = Number.isFinite(opts.directionDeg) ? Number(opts.directionDeg) : 0;
    const softness01 = Math.max(0, Math.min(1, softnessRaw / 100));
    const directionRad = (dirRaw * Math.PI) / 180;
    bindUniforms(gl, prog, entry, clampedP, rw / Math.max(1, rh), softness01, directionRad);

    gl.bindBuffer(gl.ARRAY_BUFFER, quadVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    targetCtx.drawImage(glCanvas, 0, 0, w, h);
    return true;
  } catch {
    return false;
  }
}

// ---------- Cached Thumbnail Queue for NyPreviewThumb ----------
const glThumbUrlCache = new Map<string, string>();
const glThumbWaiters = new Map<string, Array<(url: string | null) => void>>();
const glThumbQueue: Array<{ shaderName: string; preview: number }> = [];
let isProcessingThumbQueue = false;
let pairImagesPromise: Promise<{ imgA: HTMLImageElement; imgB: HTMLImageElement } | null> | null = null;

function loadThumbPairImages(): Promise<{ imgA: HTMLImageElement; imgB: HTMLImageElement } | null> {
  if (typeof Image === 'undefined') return Promise.resolve(null);
  if (pairImagesPromise) return pairImagesPromise;

  const loadImg = (src: string) =>
    new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });

  pairImagesPromise = Promise.all([loadImg(NEW_YORK_MORNING_IMG), loadImg(SCENE_B_PREVIEW_IMG)]).then(
    ([imgA, imgB]) => {
      if (imgA && imgB) return { imgA, imgB };
      pairImagesPromise = null;
      return null;
    }
  );
  return pairImagesPromise;
}

async function processGlThumbQueue(): Promise<void> {
  if (isProcessingThumbQueue) return;
  isProcessingThumbQueue = true;
  try {
    const [, pair] = await Promise.all([ensureGlTransitionsLoaded(), loadThumbPairImages()]);
    if (!pair || typeof document === 'undefined') {
      while (glThumbQueue.length > 0) {
        const item = glThumbQueue.shift()!;
        const cbs = glThumbWaiters.get(item.shaderName) || [];
        glThumbWaiters.delete(item.shaderName);
        cbs.forEach((cb) => cb(null));
      }
      return;
    }

    const outCvs = document.createElement('canvas');
    outCvs.width = 160;
    outCvs.height = 120;
    const outCtx = outCvs.getContext('2d');
    let budgetStart = typeof performance !== 'undefined' ? performance.now() : 0;

    while (glThumbQueue.length > 0) {
      const item = glThumbQueue.shift()!;
      let dataUrl: string | null = glThumbUrlCache.get(item.shaderName) || null;
      if (!dataUrl && outCtx) {
        outCtx.clearRect(0, 0, 160, 120);
        const ok = renderGlTransitionTo2dCanvas(
          outCtx,
          item.shaderName,
          pair.imgA,
          pair.imgB,
          item.preview,
          160,
          120
        );
        if (ok) {
          dataUrl = outCvs.toDataURL('image/jpeg', 0.84);
          glThumbUrlCache.set(item.shaderName, dataUrl);
        }
      }
      const cbs = glThumbWaiters.get(item.shaderName) || [];
      glThumbWaiters.delete(item.shaderName);
      cbs.forEach((cb) => cb(dataUrl));

      if (typeof performance !== 'undefined' && performance.now() - budgetStart > 8) {
        await new Promise((r) => setTimeout(r, 12));
        budgetStart = performance.now();
      }
    }
  } finally {
    isProcessingThumbQueue = false;
  }
}

export function getCachedGlTransitionThumbUrl(shaderName: string): string | null {
  return glThumbUrlCache.get(shaderName) || null;
}

export function getOrRenderGlTransitionThumbUrl(
  shaderName: string,
  previewProgress: number = 0.45
): Promise<string | null> {
  const hit = glThumbUrlCache.get(shaderName);
  if (hit) return Promise.resolve(hit);
  if (typeof document === 'undefined') return Promise.resolve(null);

  return new Promise((resolve) => {
    const list = glThumbWaiters.get(shaderName);
    if (list) {
      list.push(resolve);
    } else {
      glThumbWaiters.set(shaderName, [resolve]);
      glThumbQueue.push({ shaderName, preview: previewProgress });
    }
    void processGlThumbQueue();
  });
}
