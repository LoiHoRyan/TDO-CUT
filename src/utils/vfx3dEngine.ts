import { getVfx3dCatalogItem, type Vfx3dBlendMode, type Vfx3dConfig } from './vfx3dCatalog';
import { VFX3D_MODULE_LOADERS } from './vfx3dLoaderMap';
import type { TimelineClip } from './timelineEngine';

export type Vfx3dSurface = 'preview' | 'export' | 'thumb';

interface LoadedEffectEntry {
  status: 'loading' | 'ready' | 'error';
  promise?: Promise<Record<string, any> | null>;
  mod?: Record<string, any> | null;
  error?: string;
}

interface ActiveVfx3dInstance {
  key: string;
  clipId: string;
  effectId: string;
  configHash: string;
  surface: Vfx3dSurface;
  scene: any;
  camera: any;
  fx: any;
  composer?: any;
  isPostProcess?: boolean;
  weaponPivot?: any;
  weaponBlade?: any;
  simTimeSec: number;
  lastUsedMs: number;
  disposed: boolean;
  ready: boolean;
}

const effectModuleCache = new Map<string, LoadedEffectEntry>();
const instanceCache = new Map<string, ActiveVfx3dInstance>();
const pendingInstanceKeys = new Set<string>();

let threeModulePromise: Promise<any> | null = null;
let threeAddonsPromise: Promise<{ EffectComposer: any; RenderPass: any; OutputPass: any } | null> | null = null;

const sharedRenderers: Partial<Record<Vfx3dSurface, { renderer: any; width: number; height: number }>> = {};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function getInstanceKey(surface: Vfx3dSurface, clipId: string): string {
  return `${surface}:${clipId}`;
}

function computeConfigHash(cfg: Vfx3dConfig): string {
  return [
    cfg.effectId,
    cfg.color || '',
    cfg.secondaryColor || '',
    Number(cfg.scale ?? 1).toFixed(2),
    Number(cfg.density ?? 1).toFixed(2),
  ].join('|');
}

async function loadThree(): Promise<any | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;
  if (!threeModulePromise) {
    threeModulePromise = import('three')
      .then((mod) => {
        cachedThreeSync = mod;
        return mod;
      })
      .catch(() => null);
  }
  return threeModulePromise;
}

async function loadThreePostprocessing(): Promise<{ EffectComposer: any; RenderPass: any; OutputPass: any } | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;
  if (!threeAddonsPromise) {
    threeAddonsPromise = Promise.all([
      import('three/addons/postprocessing/EffectComposer.js'),
      import('three/addons/postprocessing/RenderPass.js'),
      import('three/addons/postprocessing/OutputPass.js'),
    ])
      .then(([ec, rp, op]) => ({
        EffectComposer: ec.EffectComposer,
        RenderPass: rp.RenderPass,
        OutputPass: op.OutputPass,
      }))
      .catch(() => null);
  }
  return threeAddonsPromise;
}

function getOrCreateRenderer(THREE: any, surface: Vfx3dSurface, width: number, height: number): any | null {
  if (typeof document === 'undefined') return null;
  const dpr = surface === 'preview' ? Math.min(2, window.devicePixelRatio || 1) : 1;
  const maxDim = surface === 'export' ? 1080 : surface === 'thumb' ? 240 : 960;
  const minDim = surface === 'export' ? 720 : surface === 'thumb' ? 180 : 680;
  const side = Math.max(minDim, Math.min(maxDim, Math.round(Math.min(width, height) * dpr)));
  const safeW = side;
  const safeH = side;

  const existing = sharedRenderers[surface];
  if (existing?.renderer) {
    const gl = existing.renderer.getContext?.();
    if (gl && !gl.isContextLost?.()) {
      if (existing.width !== safeW || existing.height !== safeH) {
        existing.renderer.setSize(safeW, safeH, false);
        existing.width = safeW;
        existing.height = safeH;
      }
      return existing.renderer;
    }
    try {
      existing.renderer.dispose?.();
    } catch {
      // ignore
    }
    delete sharedRenderers[surface];
  }

  try {
    const canvas = document.createElement('canvas');
    canvas.width = safeW;
    canvas.height = safeH;
    const renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: surface !== 'thumb',
      premultipliedAlpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(1);
    renderer.setSize(safeW, safeH, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setClearColor(0x000000, 0);
    sharedRenderers[surface] = { renderer, width: safeW, height: safeH };
    return renderer;
  } catch {
    return null;
  }
}

export function loadVfx3dModule(effectId: string): Promise<Record<string, any> | null> {
  const cached = effectModuleCache.get(effectId);
  if (cached?.status === 'ready') return Promise.resolve(cached.mod || null);
  if (cached?.status === 'loading' && cached.promise) return cached.promise;

  const loader = VFX3D_MODULE_LOADERS[effectId];
  if (!loader) return Promise.resolve(null);

  const entry: LoadedEffectEntry = { status: 'loading' };
  const promise = Promise.all([loadThree(), loader()])
    .then(([, mod]) => {
      entry.status = 'ready';
      entry.mod = mod;
      return mod;
    })
    .catch((err) => {
      entry.status = 'error';
      entry.error = err?.message || String(err);
      return null;
    });
  entry.promise = promise;
  effectModuleCache.set(effectId, entry);
  return promise;
}

function disposeInstance(inst: ActiveVfx3dInstance) {
  if (inst.disposed) return;
  inst.disposed = true;
  try {
    if (inst.fx?.group && inst.scene) {
      inst.scene.remove(inst.fx.group);
    }
    inst.fx?.dispose?.();
    inst.composer?.dispose?.();
  } catch {
    // ignore cleanup errors
  }
}

function pruneStaleInstances(surface: Vfx3dSurface, maxKeep = 8) {
  const list = Array.from(instanceCache.values())
    .filter((i) => i.surface === surface)
    .sort((a, b) => a.lastUsedMs - b.lastUsedMs);
  while (list.length > maxKeep) {
    const oldest = list.shift();
    if (!oldest) break;
    instanceCache.delete(oldest.key);
    disposeInstance(oldest);
  }
}

async function createOrRefreshInstance(
  surface: Vfx3dSurface,
  clipId: string,
  cfg: Vfx3dConfig,
  renderW: number,
  renderH: number
): Promise<ActiveVfx3dInstance | null> {
  const key = getInstanceKey(surface, clipId);
  const configHash = computeConfigHash(cfg);
  const existing = instanceCache.get(key);
  if (existing && !existing.disposed && existing.configHash === configHash && existing.ready) {
    existing.lastUsedMs = Date.now();
    return existing;
  }

  const THREE = await loadThree();
  const mod = await loadVfx3dModule(cfg.effectId);
  if (!THREE || !mod || typeof mod.default !== 'function') return null;

  const renderer = getOrCreateRenderer(THREE, surface, renderW, renderH);
  if (!renderer) return null;

  if (existing) {
    instanceCache.delete(key);
    disposeInstance(existing);
  }

  const catalogMeta = getVfx3dCatalogItem(cfg.effectId);
  const scene = new THREE.Scene();
  const aspect = Math.max(0.25, renderW / Math.max(1, renderH));
  const camera = new THREE.PerspectiveCamera(45, aspect, 0.1, 200);
  camera.position.set(0, 3.2, clamp(cfg.cameraDistance ?? 10, 4, 24));
  camera.lookAt(0, 0.6, 0);

  const ambient = new THREE.AmbientLight(0xffffff, 1.15);
  const keyLight = new THREE.DirectionalLight(0xffffff, 1.4);
  keyLight.position.set(4, 8, 6);
  scene.add(ambient);
  scene.add(keyLight);

  const defaultOpts = (mod.defaultOptions && typeof mod.defaultOptions === 'object') ? mod.defaultOptions : {};
  const scaleFactor = clamp(cfg.scale ?? 1, 0.25, 2.5);
  const baseSize = typeof defaultOpts.size === 'number' ? defaultOpts.size : 1;
  const baseDensity = typeof defaultOpts.density === 'number' ? defaultOpts.density : 1;

  const fxOptions: Record<string, any> = {
    ...defaultOpts,
    speed: clamp(cfg.speed ?? 1, 0.25, 3),
    size: baseSize * scaleFactor,
    density: clamp(baseDensity * (cfg.density ?? 1), 0.15, 3),
  };
  if (cfg.color) fxOptions.color = cfg.color;
  if (cfg.secondaryColor) fxOptions.secondaryColor = cfg.secondaryColor;

  let fx: any;
  try {
    fx = mod.default(fxOptions);
  } catch {
    return null;
  }

  const inst: ActiveVfx3dInstance = {
    key,
    clipId,
    effectId: cfg.effectId,
    configHash,
    surface,
    scene,
    camera,
    fx,
    simTimeSec: 0,
    lastUsedMs: Date.now(),
    disposed: false,
    ready: false,
  };

  if (catalogMeta?.integrationType === 'postprocess') {
    const pp = await loadThreePostprocessing();
    if (pp && typeof fx?.setSize === 'function') {
      try {
        // Subtle radial burst geometry so post-process impact frames have visual ink contrast
        const ringGeo = new THREE.TorusGeometry(2.1, 0.16, 12, 48);
        const ringMat = new THREE.MeshBasicMaterial({
          color: new THREE.Color(cfg.color || '#ffffff'),
          transparent: true,
          opacity: 0.9,
        });
        const ringMesh = new THREE.Mesh(ringGeo, ringMat);
        ringMesh.position.set(0, 0.5, 0);
        scene.add(ringMesh);

        const composer = new pp.EffectComposer(renderer);
        composer.addPass(new pp.RenderPass(scene, camera));
        composer.addPass(fx);
        composer.addPass(new pp.OutputPass());
        inst.composer = composer;
        inst.isPostProcess = true;
        fx.trigger?.({ x: 0.5, y: 0.5 });
      } catch {
        // fallback cleanly if EffectComposer fails
      }
    }
  } else {
    if (fx?.group) {
      scene.add(fx.group);
    }
    if (typeof fx?.prepare === 'function') {
      try {
        await fx.prepare(renderer);
      } catch {
        // ignore optional prepare failures
      }
    }
    if (catalogMeta?.hasAttachWeapon && typeof fx?.attachWeapon === 'function') {
      const pivot = new THREE.Group();
      const blade = new THREE.Object3D();
      blade.position.set(1.8, 0.5, 0);
      pivot.add(blade);
      scene.add(pivot);
      inst.weaponPivot = pivot;
      inst.weaponBlade = blade;
      try {
        fx.attachWeapon(blade, {
          base: new THREE.Vector3(0, -1.2, 0),
          tip: new THREE.Vector3(0, 2.0, 0),
        });
      } catch {
        // ignore
      }
    }
  }

  inst.ready = true;
  instanceCache.set(key, inst);
  pruneStaleInstances(surface);
  return inst;
}

function updateInstanceCameraAndWeapon(THREE: any, inst: ActiveVfx3dInstance, cfg: Vfx3dConfig, aspect: number) {
  const dist = clamp(cfg.cameraDistance ?? 10, 4, 24);
  const pitchRad = (clamp(cfg.cameraAngleDeg ?? 18, -45, 65) * Math.PI) / 180;
  const camY = Math.sin(pitchRad) * dist + 0.6;
  const camZ = Math.cos(pitchRad) * dist;
  inst.camera.aspect = Math.max(0.25, aspect);
  inst.camera.position.set(0, camY, camZ);
  inst.camera.lookAt(0, 0.5, 0);
  inst.camera.updateProjectionMatrix();

  if (inst.weaponPivot && inst.weaponBlade) {
    const t = inst.simTimeSec * 2.8;
    inst.weaponPivot.rotation.set(Math.sin(t * 0.7) * 0.5, t * 2.2, Math.cos(t) * 0.9);
    inst.weaponPivot.updateMatrixWorld(true);
    inst.weaponBlade.updateMatrixWorld(true);
  }
  void THREE;
}

function advanceAndRenderInstance(
  THREE: any,
  renderer: any,
  inst: ActiveVfx3dInstance,
  cfg: Vfx3dConfig,
  targetLocalSec: number
): HTMLCanvasElement | null {
  const safeTarget = Math.max(0, targetLocalSec);
  const speed = clamp(cfg.speed ?? 1, 0.25, 3);
  if (inst.fx?.settings && typeof inst.fx.settings.speed === 'number') {
    inst.fx.settings.speed = speed;
  }

  // Rewind or large jump -> reset and step deterministically
  if (safeTarget < inst.simTimeSec - 0.04 || safeTarget - inst.simTimeSec > 2.5) {
    try {
      inst.fx?.reset?.();
      if (inst.isPostProcess) {
        inst.fx?.trigger?.({ x: 0.5, y: 0.5 });
      }
    } catch {
      // ignore
    }
    inst.simTimeSec = 0;
  }

  const deltaTotal = safeTarget - inst.simTimeSec;
  if (deltaTotal > 0.001) {
    const maxSteps = 90;
    const rawStep = 1 / 30;
    const stepSize = deltaTotal / maxSteps > rawStep ? deltaTotal / maxSteps : rawStep;
    let remaining = deltaTotal;
    let steps = 0;
    while (remaining > 0.0005 && steps < maxSteps) {
      const dt = Math.min(stepSize, remaining);
      inst.simTimeSec += dt;
      updateInstanceCameraAndWeapon(THREE, inst, cfg, renderer.domElement.width / Math.max(1, renderer.domElement.height));
      try {
        inst.fx?.update?.(dt * speed);
        if (inst.fx?.finished && cfg.loop !== false) {
          inst.fx.reset?.();
          if (inst.isPostProcess) inst.fx.trigger?.({ x: 0.5, y: 0.5 });
        }
      } catch {
        break;
      }
      remaining -= dt;
      steps++;
    }
  } else {
    updateInstanceCameraAndWeapon(THREE, inst, cfg, renderer.domElement.width / Math.max(1, renderer.domElement.height));
    // Ensure initial frame at t=0 evaluates materials cleanly
    if (inst.simTimeSec === 0) {
      try {
        inst.fx?.update?.(1 / 60);
      } catch {
        // ignore
      }
      inst.simTimeSec = 1 / 60;
    }
  }

  renderer.setClearColor(0x000000, 0);
  renderer.clear();

  try {
    if (inst.isPostProcess && inst.composer) {
      inst.composer.render();
    } else if (typeof inst.fx?.render === 'function') {
      inst.fx.render(renderer, inst.scene, inst.camera);
    } else {
      renderer.render(inst.scene, inst.camera);
    }
  } catch {
    return null;
  }

  inst.lastUsedMs = Date.now();
  return renderer.domElement;
}

export interface Vfx3dCanvasLayout {
  cx: number;
  cy: number;
  drawW: number;
  drawH: number;
  xNorm: number;
  yNorm: number;
  wNorm: number;
  hNorm: number;
  posX: number;
  posY: number;
  scale: number;
  rotation: number;
  opacity: number;
  flipH: boolean;
  blendMode: Vfx3dBlendMode;
}

export function computeVfx3dCanvasLayout(
  canvasW: number,
  canvasH: number,
  clip: TimelineClip,
  cfg: Vfx3dConfig,
  override?: { posX?: number; posY?: number; scale?: number; rotation?: number } | null
): Vfx3dCanvasLayout {
  const dpiScale = canvasH / 1080;
  const posX = override?.posX ?? clip.posX ?? 0;
  const posY = override?.posY ?? clip.posY ?? 0;
  const scalePct = override?.scale ?? clip.scale ?? 82;
  const rotation = override?.rotation ?? clip.rotation ?? 0;
  const cx = canvasW / 2 + posX * dpiScale;
  const cy = canvasH / 2 + posY * dpiScale;
  const overlayScale = clamp(scalePct / 100, 0.15, 4);
  const isFullScreenFx = cfg.category === 'screen';
  const baseSquare = Math.min(canvasW, canvasH) * 0.92;
  const drawW = (isFullScreenFx ? canvasW : baseSquare) * overlayScale;
  const drawH = (isFullScreenFx ? canvasH : baseSquare) * overlayScale;
  const safeW = Math.max(1, canvasW);
  const safeH = Math.max(1, canvasH);
  return {
    cx,
    cy,
    drawW,
    drawH,
    xNorm: (cx - drawW / 2) / safeW,
    yNorm: (cy - drawH / 2) / safeH,
    wNorm: drawW / safeW,
    hNorm: drawH / safeH,
    posX,
    posY,
    scale: scalePct,
    rotation,
    opacity: clamp((clip.opacity ?? 100) / 100, 0, 1),
    flipH: Boolean(clip.flipH),
    blendMode: cfg.blendMode || 'screen',
  };
}

function compositeVfxCanvasOnto2D(
  ctx: CanvasRenderingContext2D,
  vfxCanvas: HTMLCanvasElement,
  canvasW: number,
  canvasH: number,
  clip: TimelineClip,
  cfg: Vfx3dConfig,
  override?: { posX?: number; posY?: number; scale?: number; rotation?: number } | null
): Vfx3dCanvasLayout {
  const layout = computeVfx3dCanvasLayout(canvasW, canvasH, clip, cfg, override);

  ctx.save();
  ctx.globalAlpha = layout.opacity;
  ctx.globalCompositeOperation = layout.blendMode === 'normal' ? 'source-over' : layout.blendMode;
  ctx.translate(layout.cx, layout.cy);
  if (layout.rotation) {
    ctx.rotate((layout.rotation * Math.PI) / 180);
  }
  if (layout.flipH) {
    ctx.scale(-1, 1);
  }
  ctx.drawImage(vfxCanvas, -layout.drawW / 2, -layout.drawH / 2, layout.drawW, layout.drawH);
  ctx.restore();
  return layout;
}

/**
 * Synchronous preview-loop entry point: renders cached/ready Three.js VFX onto Canvas 2D immediately.
 * If the Three.js or effect module chunk isn't loaded yet, starts lazy-loading in the background and calls `onAsyncReady()`.
 */
export function renderVfx3dClipToCanvas2D(
  ctx: CanvasRenderingContext2D,
  canvasW: number,
  canvasH: number,
  clip: TimelineClip,
  timelineSec: number,
  onAsyncReady?: () => void,
  surface: Vfx3dSurface = 'preview',
  override?: { posX?: number; posY?: number; scale?: number; rotation?: number } | null
): boolean {
  const cfg = clip.vfx3dConfig;
  if (!cfg || clip.disabled || typeof window === 'undefined') return false;

  const key = getInstanceKey(surface, clip.id);
  const expectedHash = computeConfigHash(cfg);
  const inst = instanceCache.get(key);
  const threeCached = threeModulePromise;

  if (!inst || inst.disposed || inst.configHash !== expectedHash || !inst.ready || !threeCached) {
    if (!pendingInstanceKeys.has(key)) {
      pendingInstanceKeys.add(key);
      const maxDim = surface === 'export' ? 1080 : surface === 'thumb' ? 240 : 960;
      createOrRefreshInstance(surface, clip.id, cfg, Math.min(maxDim, canvasW), Math.min(maxDim, canvasH))
        .then((created) => {
          pendingInstanceKeys.delete(key);
          if (created) onAsyncReady?.();
        })
        .catch(() => {
          pendingInstanceKeys.delete(key);
        });
    }
    return false;
  }

  const renderer = sharedRenderers[surface]?.renderer;
  if (!renderer) return false;

  // Synchronous access to already-resolved Three namespace
  const THREE = cachedThreeSync;
  if (!THREE) {
    loadThree().then((mod) => {
      cachedThreeSync = mod;
      if (mod) onAsyncReady?.();
    });
    return false;
  }

  const localSec = Math.max(0, timelineSec - clip.startTime);
  const vfxCanvas = advanceAndRenderInstance(THREE, renderer, inst, cfg, localSec);
  if (!vfxCanvas) return false;

  compositeVfxCanvasOnto2D(ctx, vfxCanvas, canvasW, canvasH, clip, cfg, override);
  return true;
}

let cachedThreeSync: any = null;
if (typeof window !== 'undefined') {
  // Warm cachedThreeSync ONLY once loadThree is invoked; never fetches Three on initial startup unless needed.
}

export async function preloadVfx3dClips(
  clips: TimelineClip[],
  surface: Vfx3dSurface = 'export',
  width = 1280,
  height = 720
): Promise<void> {
  const vfxClips = clips.filter((c) => !c.disabled && c.vfx3dConfig);
  if (vfxClips.length === 0) return;
  cachedThreeSync = await loadThree();
  if (!cachedThreeSync) return;
  for (const c of vfxClips) {
    if (!c.vfx3dConfig) continue;
    await createOrRefreshInstance(surface, c.id, c.vfx3dConfig, width, height);
  }
}

export async function renderVfx3dClipToCanvas2DAsync(
  ctx: CanvasRenderingContext2D,
  canvasW: number,
  canvasH: number,
  clip: TimelineClip,
  timelineSec: number,
  surface: Vfx3dSurface = 'export'
): Promise<boolean> {
  const cfg = clip.vfx3dConfig;
  if (!cfg || clip.disabled || typeof window === 'undefined') return false;
  const THREE = cachedThreeSync || (await loadThree());
  if (!THREE) return false;
  cachedThreeSync = THREE;

  const targetW = surface === 'export' ? Math.min(1280, canvasW) : Math.min(720, canvasW);
  const targetH = surface === 'export' ? Math.min(1280, canvasH) : Math.min(720, canvasH);
  const renderer = getOrCreateRenderer(THREE, surface, targetW, targetH);
  if (!renderer) return false;

  const inst = await createOrRefreshInstance(surface, clip.id, cfg, targetW, targetH);
  if (!inst) return false;

  const localSec = Math.max(0, timelineSec - clip.startTime);
  const vfxCanvas = advanceAndRenderInstance(THREE, renderer, inst, cfg, localSec);
  if (!vfxCanvas) return false;

  compositeVfxCanvasOnto2D(ctx, vfxCanvas, canvasW, canvasH, clip, cfg);
  return true;
}

export function disposeVfx3dInstancesForSurface(surface: Vfx3dSurface) {
  for (const [key, inst] of instanceCache.entries()) {
    if (inst.surface === surface) {
      instanceCache.delete(key);
      disposeInstance(inst);
    }
  }
  const entry = sharedRenderers[surface];
  if (entry?.renderer) {
    try {
      entry.renderer.dispose?.();
    } catch {
      // ignore
    }
    delete sharedRenderers[surface];
  }
}
