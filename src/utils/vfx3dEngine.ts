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

const RADIAL_FEATHER_CATEGORIES = new Set<string>([
  'burst',
  'area',
  'vortex',
  'smoke',
  'shield',
  'portal',
  'environment',
  'screen',
]);

interface VfxRuntimeProfile {
  worldScale?: number;
  timeOffsetSec?: number;
  hideCollisionProps?: boolean;
}

const VFX3D_RUNTIME_PROFILES: Record<string, VfxRuntimeProfile> = {
  'stellar-explosion': { worldScale: 0.042, timeOffsetSec: 5.0 },
  'doomsday-meteor': { worldScale: 0.42, timeOffsetSec: 4.5 },
  'fire-god-sword': { worldScale: 0.36, timeOffsetSec: 5.6 },
  'five-thunder-lances': { worldScale: 0.65, timeOffsetSec: 2.6 },
  'dark-annihilation-beam': { worldScale: 0.82, timeOffsetSec: 1.9 },
  'hyperdimensional-meteor-arrow': { worldScale: 0.72, timeOffsetSec: 1.3 },
  'dark-gravity-sphere': { worldScale: 0.62 },
  'energy-sword-wave': { worldScale: 0.68 },
  'rainbow-flame': { worldScale: 0.68 },
  'starblade-explosion': { worldScale: 0.72 },
  'meteor-strike': { worldScale: 0.72 },
  'dimensional-rend': { worldScale: 0.72 },
  'colorful-big-explosion': { worldScale: 0.75 },
  thunderstorm: { worldScale: 0.72 },
  'anime-flame-shield': { worldScale: 0.85, hideCollisionProps: true },
};

interface SharedVfxRendererEntry {
  renderer: any;
  width: number;
  height: number;
  compositeRT: any;
  postScene: any;
  postCamera: any;
  postQuad: any;
  postMaterial: any;
}

const sharedRenderers: Partial<Record<Vfx3dSurface, SharedVfxRendererEntry>> = {};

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

function disposeSharedRendererEntry(entry: SharedVfxRendererEntry) {
  try {
    entry.compositeRT?.dispose?.();
    entry.postQuad?.geometry?.dispose?.();
    entry.postMaterial?.dispose?.();
    entry.renderer?.dispose?.();
  } catch {
    // ignore cleanup errors
  }
}

function getOrCreateRendererEntry(
  THREE: any,
  surface: Vfx3dSurface,
  width: number,
  height: number
): SharedVfxRendererEntry | null {
  if (typeof document === 'undefined') return null;
  const safeAspect = clamp(width / Math.max(1, height), 0.35, 3.0);
  const dpr = surface === 'preview' ? Math.min(1.5, window.devicePixelRatio || 1) : 1;
  const maxDim = surface === 'export' ? 1280 : surface === 'thumb' ? 220 : 960;
  const minDim = surface === 'export' ? 480 : surface === 'thumb' ? 180 : 420;
  const targetMax = Math.max(minDim, Math.min(maxDim, Math.round(Math.max(width, height) * dpr)));
  const safeW = safeAspect >= 1 ? targetMax : Math.max(200, Math.round(targetMax * safeAspect));
  const safeH = safeAspect >= 1 ? Math.max(200, Math.round(targetMax / safeAspect)) : targetMax;

  const existing = sharedRenderers[surface];
  if (existing?.renderer) {
    const gl = existing.renderer.getContext?.();
    if (gl && !gl.isContextLost?.()) {
      if (existing.width !== safeW || existing.height !== safeH) {
        existing.renderer.setSize(safeW, safeH, false);
        existing.compositeRT?.setSize?.(safeW, safeH);
        existing.width = safeW;
        existing.height = safeH;
      }
      return existing;
    }
    disposeSharedRendererEntry(existing);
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
      premultipliedAlpha: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(1);
    renderer.setSize(safeW, safeH, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setClearColor(0x000000, 0);

    const hasFloat = Boolean(renderer.extensions?.has?.('EXT_color_buffer_float'));
    const compositeRT = new THREE.WebGLRenderTarget(safeW, safeH, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: hasFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
      depthBuffer: true,
      stencilBuffer: false,
    });
    compositeRT.texture.colorSpace = THREE.LinearSRGBColorSpace;

    const postScene = new THREE.Scene();
    const postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const postMaterial = new THREE.ShaderMaterial({
      uniforms: {
        tSrc: { value: compositeRT.texture },
        uUnblacken: { value: 0.0 },
        uRadialFeather: { value: 0.0 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: `
        varying vec2 vUv;
        uniform sampler2D tSrc;
        uniform float uUnblacken;
        uniform float uRadialFeather;
        void main() {
          vec4 s = texture2D(tSrc, vUv);
          float lum = max(s.r, max(s.g, s.b));
          float edgeX = smoothstep(0.015, 0.14, min(vUv.x, 1.0 - vUv.x));
          float edgeY = smoothstep(0.015, 0.14, min(vUv.y, 1.0 - vUv.y));
          float rectEdge = edgeX * edgeY;
          float radDist = length((vUv - 0.5) * 2.0);
          float radMask = 1.0 - smoothstep(0.56, 0.94, radDist);
          float edgeMask = mix(rectEdge, rectEdge * radMask, uRadialFeather);
          float unblackAlpha = smoothstep(0.012, 0.16, lum);
          float additiveRescue = smoothstep(0.008, 0.14, lum);
          float normalBlackGuard = (s.a > 0.94 && lum < 0.018) ? smoothstep(0.004, 0.025, lum) : 1.0;
          float nonBlackGuard = mix(normalBlackGuard, smoothstep(0.010, 0.045, lum), uUnblacken);
          float rawAlpha = mix(max(s.a, additiveRescue), unblackAlpha, uUnblacken) * nonBlackGuard;
          float outA = clamp(max(rawAlpha * edgeMask, min(1.0, lum * edgeMask)), 0.0, 1.0);
          float denom = max(outA, 0.045);
          vec3 straightRgb = outA > 0.002 ? clamp(s.rgb / denom, 0.0, 1.0) : vec3(0.0);
          gl_FragColor = vec4(straightRgb, outA);
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.NoBlending,
    });
    const postQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), postMaterial);
    postQuad.frustumCulled = false;
    postScene.add(postQuad);

    const entry: SharedVfxRendererEntry = {
      renderer,
      width: safeW,
      height: safeH,
      compositeRT,
      postScene,
      postCamera,
      postQuad,
      postMaterial,
    };
    sharedRenderers[surface] = entry;
    return entry;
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
    inst.scene?.traverse?.((obj: any) => {
      try {
        obj.geometry?.dispose?.();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m: any) => m?.dispose?.());
        } else {
          obj.material?.dispose?.();
        }
      } catch {
        // ignore nested dispose errors
      }
    });
    inst.fx?.dispose?.();
    inst.composer?.dispose?.();
  } catch {
    // ignore cleanup errors
  }
}

const surfaceGeneration: Record<Vfx3dSurface, number> = {
  preview: 0,
  export: 0,
  thumb: 0,
};
const desiredConfigHashByKey = new Map<string, string>();

function pruneStaleInstances(surface: Vfx3dSurface, maxKeep = 8) {
  // Never evict active instances during MP4 export (prevents blank frames when >8 3D VFX clips exist)
  if (surface === 'export') return;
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
  const startGen = surfaceGeneration[surface];
  const existing = instanceCache.get(key);
  if (existing && !existing.disposed && existing.configHash === configHash && existing.ready) {
    existing.lastUsedMs = Date.now();
    return existing;
  }

  const THREE = await loadThree();
  const mod = await loadVfx3dModule(cfg.effectId);
  if (!THREE || !mod || typeof mod.default !== 'function') return null;

  const rendererEntry = getOrCreateRendererEntry(THREE, surface, renderW, renderH);
  const renderer = rendererEntry?.renderer;
  if (!renderer || !rendererEntry) return null;

  if (existing) {
    instanceCache.delete(key);
    disposeInstance(existing);
  }

  const catalogMeta = getVfx3dCatalogItem(cfg.effectId);
  const scene = new THREE.Scene();
  const aspect = Math.max(0.25, rendererEntry.width / Math.max(1, rendererEntry.height));
  const camera = new THREE.PerspectiveCamera(45, aspect, 0.1, 1600);
  camera.position.set(0, 3.4, clamp(cfg.cameraDistance ?? 12, 4, 24));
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

  const profile = VFX3D_RUNTIME_PROFILES[cfg.effectId];
  const worldScale = profile?.worldScale ?? 1;
  const fxOptions: Record<string, any> = {
    ...defaultOpts,
    speed: clamp(cfg.speed ?? 1, 0.25, 3),
    size: baseSize * scaleFactor * worldScale,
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
        // Lightweight radial anime starburst spikes so Impact Frame produces sharp speed-streaks instead of a solid circle/box
        const burstGroup = new THREE.Group();
        const spikeGeo = new THREE.ConeGeometry(0.11, 2.9, 4);
        const spikeMat = new THREE.MeshBasicMaterial({
          color: new THREE.Color(cfg.color || '#ffffff'),
          transparent: true,
          opacity: 0.92,
        });
        const spikeCount = 16;
        for (let i = 0; i < spikeCount; i++) {
          const spike = new THREE.Mesh(spikeGeo, spikeMat);
          const angle = (i / spikeCount) * Math.PI * 2;
          const dist = i % 2 === 0 ? 1.85 : 2.35;
          spike.position.set(Math.cos(angle) * dist, Math.sin(angle) * dist + 0.5, 0);
          spike.rotation.z = angle - Math.PI / 2;
          burstGroup.add(spike);
        }
        scene.add(burstGroup);

        const composer = new pp.EffectComposer(renderer);
        composer.renderToScreen = false;
        composer.setSize(rendererEntry.width, rendererEntry.height);
        composer.addPass(new pp.RenderPass(scene, camera));
        composer.addPass(fx);
        inst.composer = composer;
        inst.isPostProcess = true;
        fx.trigger?.({ x: 0.5, y: 0.5 });
      } catch {
        // Post-process setup failed: dispose burst spikes & effect rather than rendering bare geometry
        disposeInstance(inst);
        return null;
      }
    }
  } else {
    if (fx?.group) {
      if (profile?.worldScale && typeof defaultOpts.size !== 'number') {
        fx.group.scale.multiplyScalar(profile.worldScale);
      }
      if (profile?.hideCollisionProps && typeof fx.group.traverse === 'function') {
        fx.group.traverse((obj: any) => {
          if (obj?.userData?.isCollisionProp && obj.material) {
            obj.material.colorWrite = false;
            obj.material.depthWrite = false;
          }
        });
      }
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

  if (surfaceGeneration[surface] !== startGen) {
    disposeInstance(inst);
    return null;
  }
  inst.ready = true;
  instanceCache.set(key, inst);
  pruneStaleInstances(surface);
  return inst;
}

export function computeVfx3dCameraFraming(aspect: number, baseDistance = 10): {
  safeAspect: number;
  fovDeg: number;
  distance: number;
} {
  const safeAspect = Math.max(0.35, aspect);
  const portraitPullback = safeAspect < 1 ? 1 / Math.max(0.68, Math.sqrt(safeAspect)) : 1;
  const distance = clamp(baseDistance * portraitPullback, 4, 34);
  const baseFovRad = (45 * Math.PI) / 180;
  const fovDeg =
    safeAspect < 1
      ? clamp((2 * Math.atan(Math.tan(baseFovRad / 2) / Math.max(0.64, Math.sqrt(safeAspect))) * 180) / Math.PI, 45, 70)
      : 45;
  return { safeAspect, fovDeg, distance };
}

function updateInstanceCameraAndWeapon(THREE: any, inst: ActiveVfx3dInstance, cfg: Vfx3dConfig, aspect: number) {
  const framing = computeVfx3dCameraFraming(aspect, cfg.cameraDistance ?? 10);
  const dist = framing.distance;
  const pitchRad = (clamp(cfg.cameraAngleDeg ?? 18, -45, 65) * Math.PI) / 180;
  const camY = Math.sin(pitchRad) * dist + 0.6;
  const camZ = Math.cos(pitchRad) * dist;
  inst.camera.fov = framing.fovDeg;
  inst.camera.aspect = framing.safeAspect;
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

function stepVfx3dInstance(inst: ActiveVfx3dInstance, cfg: Vfx3dConfig, dtSec: number) {
  const id = inst.effectId;
  if (id === 'fire-god-sword') {
    inst.fx?.update?.(dtSec, cfg.loop !== false, inst.camera);
    return;
  }
  if (id === 'flame-magic-bolt') {
    inst.fx?.update?.(dtSec, inst.camera?.position, cfg.loop !== false);
    return;
  }
  if (
    id === 'rainbow-black-hole' ||
    id === 'thunderstorm' ||
    id === 'celestial-arrow-rain' ||
    id === 'energy-sword-wave' ||
    id === 'five-thunder-lances'
  ) {
    inst.fx?.update?.(dtSec, inst.camera);
    return;
  }
  inst.fx?.setCamera?.(inst.camera);
  inst.fx?.update?.(dtSec);
}

function advanceAndRenderInstance(
  THREE: any,
  rendererEntry: SharedVfxRendererEntry,
  inst: ActiveVfx3dInstance,
  cfg: Vfx3dConfig,
  targetLocalSec: number
): HTMLCanvasElement | null {
  const renderer = rendererEntry.renderer;
  const profile = VFX3D_RUNTIME_PROFILES[inst.effectId];
  const safeTarget = Math.max(0, targetLocalSec) + (profile?.timeOffsetSec ?? 0);
  const speed = clamp(cfg.speed ?? 1, 0.25, 3);
  let internalSpeedApplied = false;
  if (inst.fx?.settings && typeof inst.fx.settings.speed === 'number') {
    const desc = Object.getOwnPropertyDescriptor(inst.fx.settings, 'speed');
    if (desc && desc.writable) {
      try {
        inst.fx.settings.speed = speed;
        internalSpeedApplied = true;
      } catch {
        // ignore read-only settings objects
      }
    } else {
      internalSpeedApplied = true;
    }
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

  const aspect = rendererEntry.width / Math.max(1, rendererEntry.height);
  const deltaTotal = safeTarget - inst.simTimeSec;
  if (deltaTotal > 0.001) {
    const maxSteps = 120;
    const rawStep = 1 / 30;
    const stepSize = deltaTotal / maxSteps > rawStep ? deltaTotal / maxSteps : rawStep;
    let remaining = deltaTotal;
    let steps = 0;
    while (remaining > 0.0005 && steps < maxSteps) {
      const dt = Math.min(stepSize, remaining);
      inst.simTimeSec += dt;
      updateInstanceCameraAndWeapon(THREE, inst, cfg, aspect);
      try {
        // Avoid double-multiplying speed when the vendor module already scales dt by settings.speed
        stepVfx3dInstance(inst, cfg, internalSpeedApplied ? dt : dt * speed);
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
    updateInstanceCameraAndWeapon(THREE, inst, cfg, aspect);
    // Ensure initial frame at t=0 evaluates materials cleanly
    if (inst.simTimeSec === 0) {
      try {
        stepVfx3dInstance(inst, cfg, 1 / 60);
      } catch {
        // ignore
      }
      inst.simTimeSec = 1 / 60;
    }
  }

  const hasRenderHook = typeof inst.fx?.render === 'function';
  const catalogMeta = getVfx3dCatalogItem(inst.effectId);
  const effectiveBlend = cfg.blendMode || catalogMeta?.recommendedBlendMode || 'screen';
  const needsUnblacken =
    effectiveBlend !== 'normal' ||
    Boolean(inst.isPostProcess) ||
    hasRenderHook ||
    Boolean(catalogMeta?.requiredRenderHook) ||
    inst.effectId === 'black-hole';
  const needsRadialFeather = Boolean(
    catalogMeta?.category && RADIAL_FEATHER_CATEGORIES.has(catalogMeta.category)
  );

  try {
    if (inst.isPostProcess && inst.composer) {
      inst.composer.renderToScreen = false;
      inst.composer.setSize(rendererEntry.width, rendererEntry.height);
      inst.composer.render();
      const postTex = inst.composer.readBuffer?.texture;
      if (!postTex) return null;
      renderer.setRenderTarget(null);
      renderer.setViewport(0, 0, rendererEntry.width, rendererEntry.height);
      renderer.setScissorTest(false);
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, true, true);
      rendererEntry.postMaterial.uniforms.tSrc.value = postTex;
      rendererEntry.postMaterial.uniforms.uUnblacken.value = 1.0;
      rendererEntry.postMaterial.uniforms.uRadialFeather.value = 1.0;
      renderer.render(rendererEntry.postScene, rendererEntry.postCamera);
    } else {
      renderer.setRenderTarget(rendererEntry.compositeRT);
      renderer.setViewport(0, 0, rendererEntry.width, rendererEntry.height);
      renderer.setScissorTest(false);
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, true, true);

      if (hasRenderHook) {
        inst.fx.render(renderer, inst.scene, inst.camera);
      } else {
        renderer.render(inst.scene, inst.camera);
      }

      renderer.setRenderTarget(null);
      renderer.setViewport(0, 0, rendererEntry.width, rendererEntry.height);
      renderer.setScissorTest(false);
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, true, true);
      rendererEntry.postMaterial.uniforms.tSrc.value = rendererEntry.compositeRT.texture;
      rendererEntry.postMaterial.uniforms.uUnblacken.value = needsUnblacken ? 1.0 : 0.0;
      rendererEntry.postMaterial.uniforms.uRadialFeather.value = needsRadialFeather ? 1.0 : 0.0;
      renderer.render(rendererEntry.postScene, rendererEntry.postCamera);
    }
  } catch {
    renderer.setRenderTarget(null);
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
  const scalePct = override?.scale ?? clip.scale ?? 100;
  const rotation = override?.rotation ?? clip.rotation ?? 0;
  const cx = canvasW / 2 + posX * dpiScale;
  const cy = canvasH / 2 + posY * dpiScale;
  const overlayScale = clamp(scalePct / 100, 0.15, 4);
  const drawW = canvasW * overlayScale;
  const drawH = canvasH * overlayScale;
  const handleSpan = Math.min(canvasW, canvasH) * 0.56 * overlayScale;
  const safeW = Math.max(1, canvasW);
  const safeH = Math.max(1, canvasH);
  return {
    cx,
    cy,
    drawW,
    drawH,
    xNorm: (cx - handleSpan / 2) / safeW,
    yNorm: (cy - handleSpan / 2) / safeH,
    wNorm: handleSpan / safeW,
    hNorm: handleSpan / safeH,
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
  desiredConfigHashByKey.set(key, expectedHash);
  const inst = instanceCache.get(key);
  const threeCached = threeModulePromise;

  if (!inst || inst.disposed || inst.configHash !== expectedHash || !inst.ready || !threeCached) {
    if (!pendingInstanceKeys.has(key)) {
      pendingInstanceKeys.add(key);
      createOrRefreshInstance(surface, clip.id, cfg, canvasW, canvasH)
        .then((created) => {
          pendingInstanceKeys.delete(key);
          const latestDesired = desiredConfigHashByKey.get(key);
          if (created && latestDesired && latestDesired !== expectedHash) {
            onAsyncReady?.();
          } else if (created) {
            onAsyncReady?.();
          }
        })
        .catch(() => {
          pendingInstanceKeys.delete(key);
        });
    }
    return false;
  }

  // Synchronous access to already-resolved Three namespace
  const THREE = cachedThreeSync;
  if (!THREE) {
    loadThree().then((mod) => {
      cachedThreeSync = mod;
      if (mod) onAsyncReady?.();
    });
    return false;
  }

  const rendererEntry = getOrCreateRendererEntry(THREE, surface, canvasW, canvasH);
  if (!rendererEntry) return false;

  const localSec = Math.max(0, timelineSec - clip.startTime);
  const vfxCanvas = advanceAndRenderInstance(THREE, rendererEntry, inst, cfg, localSec);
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

  const rendererEntry = getOrCreateRendererEntry(THREE, surface, canvasW, canvasH);
  if (!rendererEntry) return false;

  const inst = await createOrRefreshInstance(surface, clip.id, cfg, canvasW, canvasH);
  if (!inst) return false;

  const localSec = Math.max(0, timelineSec - clip.startTime);
  const vfxCanvas = advanceAndRenderInstance(THREE, rendererEntry, inst, cfg, localSec);
  if (!vfxCanvas) return false;

  compositeVfxCanvasOnto2D(ctx, vfxCanvas, canvasW, canvasH, clip, cfg);
  return true;
}

export function disposeVfx3dInstancesForSurface(surface: Vfx3dSurface) {
  surfaceGeneration[surface] += 1;
  for (const [key, inst] of instanceCache.entries()) {
    if (inst.surface === surface) {
      instanceCache.delete(key);
      desiredConfigHashByKey.delete(key);
      disposeInstance(inst);
    }
  }
  const entry = sharedRenderers[surface];
  if (entry) {
    disposeSharedRendererEntry(entry);
    delete sharedRenderers[surface];
  }
}
