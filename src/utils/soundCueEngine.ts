import {
  SFX_LIBRARY,
  SOUND_CUE_DEFAULTS,
  alignSfxStartToImpactTime,
  synthesizeSamples,
  type SfxLibraryItem,
  type SfxPresetType,
} from './webAudioSynthesizer';

export { SFX_LIBRARY, SOUND_CUE_DEFAULTS, alignSfxStartToImpactTime };

export interface ProceduralWavResult {
  wavBytes: Uint8Array;
  sampleRate: number;
  numChannels: number;
  durationSec: number;
  presetId: string;
}

export interface DecodedWavSummary {
  isValidWav: boolean;
  sampleRate: number;
  numChannels: number;
  bitsPerSample: number;
  dataByteLength: number;
  durationSec: number;
  peakAmplitude: number;
  rmsAmplitude: number;
}

const proceduralCueUrlCache = new Map<string, string>();
const MAX_PROCEDURAL_URL_CACHE = 128;

function hashCueString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function deterministicNoise(idx: number, seed: number): number {
  const x = Math.sin(idx * 12.9898 + seed * 0.137 + 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

/**
 * Map a stock/library item ID or display name to the richest synthesis preset.
 */
export function resolveCuePresetId(itemId: string, name?: string): string {
  const direct = SFX_LIBRARY.find((item) => item.id === itemId);
  if (direct) return direct.id;

  const combined = `${itemId} ${name || ''}`.toLowerCase().replace(/[_-]+/g, ' ');

  if (/\b(rain|storm|thunder|drizzle)\b/.test(combined)) return 'ambient_rain';
  if (/\b(ocean|sea|wave|surf|beach|water)\b/.test(combined)) return 'ambient_ocean';
  if (/\b(wind|breeze|air|atmosphere)\b/.test(combined)) return 'ambient_wind';
  if (/\b(cafe|coffee|room|crowd|office|city|street|night)\b/.test(combined)) return 'ambient_cafe';
  if (/\b(voiceover|voice|narrat|speech|podcast|studio master)\b/.test(combined)) {
    return 'bgm_podcast';
  }
  if (/\b(lofi|lo-fi|chill)\b/.test(combined)) return 'bgm_lofi';
  if (/\b(phonk|drift)\b/.test(combined)) return 'bgm_phonk';
  if (/\b(cinematic|epic|trailer|orchestra|drone)\b/.test(combined)) return 'bgm_cinematic';
  if (/\b(upbeat|vlog|happy|travel)\b/.test(combined)) return 'bgm_upbeat';
  if (/\b(cyber|synth|neon|scifi|sci-fi|tech)\b/.test(combined)) return 'bgm_cyber';
  if (/\b(corporate|review|product|tutorial)\b/.test(combined)) return 'bgm_corporate';
  if (/\b(piano|emotional|sad|soft)\b/.test(combined)) return 'bgm_piano';
  if (/\b(trap|beat|hiphop|bass loop)\b/.test(combined)) return 'bgm_trap';
  if (/\b(acoustic|guitar)\b/.test(combined)) return 'bgm_acoustic';

  if (/\b(riser|build|tension|suspense)\b/.test(combined)) return 'suspense_riser';
  if (/\b(impact|boom|explosion|hit|punch)\b/.test(combined)) return 'hook_sub_impact';
  if (/\b(whoosh|swish|swoosh|transition)\b/.test(combined)) return 'whoosh';
  if (/\b(glitch|static|tv|no signal)\b/.test(combined)) return 'glitch_cyber';
  if (/\b(click|ui|switch|countdown|321)\b/.test(combined)) return 'ding';
  if (/\b(bell|subscribe|chime|verified|outro)\b/.test(combined)) return 'victory_chime';
  if (/\b(applause|cheer|crowd cheer)\b/.test(combined)) return 'crowd_cheer';
  if (/\b(pop|like|bubble)\b/.test(combined)) return 'pop_bubble';

  return 'ambient_studio_pad';
}

function synthesizeAmbientOrCustomTrack(
  presetId: string,
  sampleRate: number,
  durationSec: number,
  seed: number
): Float32Array {
  const numSamples = Math.max(1, Math.floor(sampleRate * durationSec));
  const out = new Float32Array(numSamples);
  let lp1 = 0;
  let lp2 = 0;
  let phase = 0;

  const fadeInSec = Math.min(0.18, durationSec * 0.15);
  const fadeOutSec = Math.min(0.28, durationSec * 0.2);

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const progress = t / durationSec;
    const fadeIn = fadeInSec > 0 ? Math.min(1, t / fadeInSec) : 1;
    const fadeOut = fadeOutSec > 0 ? Math.min(1, Math.max(0, (durationSec - t) / fadeOutSec)) : 1;
    const env = fadeIn * fadeOut;
    let s = 0;

    if (presetId === 'ambient_rain') {
      const n = deterministicNoise(i, seed);
      lp1 = lp1 * 0.86 + n * 0.14;
      lp2 = lp2 * 0.94 + lp1 * 0.06;
      const drop = (i % 173 === 0 || i % 281 === 0) ? deterministicNoise(i + 7, seed) * 0.22 : 0;
      const rumble = Math.sin(2 * Math.PI * 54 * t) * Math.max(0, Math.sin(2 * Math.PI * 0.35 * t)) * 0.12;
      s = (lp1 * 0.65 + lp2 * 0.55 + drop + rumble) * 0.72;
    } else if (presetId === 'ambient_ocean') {
      const n = deterministicNoise(i, seed);
      lp1 = lp1 * 0.93 + n * 0.07;
      const swell = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(2 * Math.PI * 0.22 * t - Math.PI / 2), 1.6);
      const foam = (n - lp1) * 0.12 * swell;
      s = (lp1 * 1.45 * swell + foam) * 0.75;
    } else if (presetId === 'ambient_wind') {
      const n = deterministicNoise(i, seed);
      const center = 260 + 180 * Math.sin(2 * Math.PI * 0.28 * t);
      phase += (2 * Math.PI * center) / sampleRate;
      lp1 = lp1 * 0.91 + n * 0.09;
      s = (lp1 * 0.9 + Math.sin(phase) * 0.18) * (0.55 + 0.45 * Math.sin(2 * Math.PI * 0.18 * t)) * 0.7;
    } else if (presetId === 'ambient_cafe') {
      const n = deterministicNoise(i, seed);
      lp1 = lp1 * 0.9 + n * 0.1;
      const murmur = Math.sin(2 * Math.PI * (145 + 18 * Math.sin(2 * Math.PI * 1.9 * t)) * t) * 0.08;
      const clinkCycle = t % 1.45;
      const clink =
        clinkCycle < 0.16
          ? Math.sin(2 * Math.PI * 2480 * clinkCycle) * Math.exp(-clinkCycle * 22) * 0.18
          : 0;
      s = lp1 * 0.7 + murmur + clink;
    } else {
      // Deterministic harmonic studio pad + gentle rhythmic pulse so every cue sounds musical
      const roots = [146.83, 164.81, 174.61, 196.0, 220.0, 246.94, 261.63];
      const base = roots[seed % roots.length];
      const chordStep = Math.floor(progress * 4);
      const chordMul = [1, 1.189, 1.335, 1.122][chordStep % 4];
      const f = base * chordMul;
      const pad =
        Math.sin(2 * Math.PI * f * t) * 0.42 +
        Math.sin(2 * Math.PI * f * 1.498 * t) * 0.26 +
        Math.sin(2 * Math.PI * f * 2.0 * t) * 0.14;
      const pulsePhase = (t * 2) % 1;
      const pluck = Math.sin(2 * Math.PI * f * 2 * t) * Math.exp(-pulsePhase * 6) * 0.18;
      s = (pad + pluck) * 0.58;
    }

    out[i] = Math.max(-0.96, Math.min(0.96, s * env));
  }
  return out;
}

/**
 * Normalize & softly saturate mono PCM samples and widen to subtle stereo 16-bit WAV bytes.
 */
export function encodeSamplesToWavBytes(
  monoSamples: Float32Array,
  sampleRate: number = 22050,
  numChannels: 1 | 2 = 2
): Uint8Array {
  const length = monoSamples.length;
  const blockAlign = numChannels * 2;
  const byteRate = sampleRate * blockAlign;
  const dataSize = length * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (off: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(off + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let peak = 0;
  for (let i = 0; i < length; i++) {
    const abs = Math.abs(monoSamples[i]);
    if (abs > peak) peak = abs;
  }
  const normGain = peak > 0.0001 && peak < 0.72 ? Math.min(3.0, 0.85 / peak) : peak > 0.96 ? 0.92 / peak : 1.0;

  const stereoDelaySamples = Math.max(8, Math.round(sampleRate * 0.004));
  let offset = 44;
  for (let i = 0; i < length; i++) {
    const dry = Math.max(-0.98, Math.min(0.98, monoSamples[i] * normGain));
    if (numChannels === 1) {
      view.setInt16(offset, dry < 0 ? dry * 0x8000 : dry * 0x7fff, true);
      offset += 2;
    } else {
      const delayed =
        i >= stereoDelaySamples
          ? Math.max(-0.98, Math.min(0.98, monoSamples[i - stereoDelaySamples] * normGain))
          : dry;
      const left = Math.max(-0.98, Math.min(0.98, dry * 0.9 + delayed * 0.1));
      const right = Math.max(-0.98, Math.min(0.98, dry * 0.86 + delayed * 0.14));
      view.setInt16(offset, left < 0 ? left * 0x8000 : left * 0x7fff, true);
      view.setInt16(offset + 2, right < 0 ? right * 0x8000 : right * 0x7fff, true);
      offset += 4;
    }
  }

  return new Uint8Array(buffer);
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  }
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(bytes.length, i + chunkSize));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToUint8Array(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(b64, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

/**
 * Generate raw stereo 16-bit PCM WAV bytes for any ambient/SFX/BGM library item.
 */
export function buildProceduralAudioCueWavBytes(
  itemId: string,
  name?: string,
  durationSec?: number
): ProceduralWavResult {
  const libItem = SFX_LIBRARY.find((item) => item.id === itemId);
  const presetId = resolveCuePresetId(itemId, name || libItem?.label);
  const clampedDuration = Number(
    Math.max(0.4, Math.min(20.0, Number.isFinite(durationSec) && (durationSec || 0) > 0 ? durationSec! : libItem?.durationSec || 3.0)).toFixed(3)
  );
  const sampleRate = 22050;
  const seed = hashCueString(`${itemId}|${name || ''}`);

  const isAmbientCustom = presetId.startsWith('ambient_');
  const samples = isAmbientCustom
    ? synthesizeAmbientOrCustomTrack(presetId, sampleRate, clampedDuration, seed)
    : synthesizeSamples(presetId as SfxPresetType, sampleRate, clampedDuration, (seed % 7) + 1);

  const wavBytes = encodeSamplesToWavBytes(samples, sampleRate, 2);
  return {
    wavBytes,
    sampleRate,
    numChannels: 2,
    durationSec: clampedDuration,
    presetId,
  };
}

/**
 * Procedural audio cue hydration helper: builds a self-contained `data:audio/wav;base64,...`
 * track for any ambient/SFX/BGM library item so dead or missing external asset paths play reliably.
 */
export function buildProceduralAudioCueUrl(
  itemId: string,
  name?: string,
  durationSec?: number
): string {
  const cacheKey = `${itemId}::${name || ''}::${durationSec ?? ''}`;
  const cached = proceduralCueUrlCache.get(cacheKey);
  if (cached) return cached;

  const { wavBytes } = buildProceduralAudioCueWavBytes(itemId, name, durationSec);
  const dataUrl = `data:audio/wav;base64,${uint8ArrayToBase64(wavBytes)}`;

  if (proceduralCueUrlCache.size >= MAX_PROCEDURAL_URL_CACHE) {
    const firstKey = proceduralCueUrlCache.keys().next().value;
    if (firstKey !== undefined) proceduralCueUrlCache.delete(firstKey);
  }
  proceduralCueUrlCache.set(cacheKey, dataUrl);
  return dataUrl;
}

/**
 * Replace dead/missing external or unresolved relative audio paths with procedural WAV cues.
 */
export function resolveAudioCueUrl(
  itemId: string,
  name?: string,
  existingUrl?: string,
  durationSec?: number,
  knownLocalAssetUrls?: ReadonlySet<string>
): string {
  const trimmed = (existingUrl || '').trim();
  if (trimmed.startsWith('data:audio/') || trimmed.startsWith('blob:')) {
    return trimmed;
  }
  if (trimmed && knownLocalAssetUrls && knownLocalAssetUrls.has(trimmed)) {
    return trimmed;
  }
  return buildProceduralAudioCueUrl(itemId, name, durationSec);
}

/**
 * Hydrate an audio/stock library entry with a valid procedural WAV URL when its external URL is missing/dead.
 */
export function hydrateAudioCueItem<
  T extends {
    id: string;
    name?: string;
    label?: string;
    durationSec?: number;
    dur?: number;
    assetUrl?: string;
    mediaUrl?: string;
  }
>(
  item: T,
  options: { forceProcedural?: boolean; knownLocalAssetUrls?: ReadonlySet<string> } = {}
): T & { mediaUrl: string; assetUrl: string; isProceduralCue: boolean } {
  const displayName = item.name || item.label || item.id;
  const dur = item.durationSec ?? item.dur;
  const candidateUrl = item.mediaUrl || item.assetUrl;
  const resolved = options.forceProcedural
    ? buildProceduralAudioCueUrl(item.id, displayName, dur)
    : resolveAudioCueUrl(item.id, displayName, candidateUrl, dur, options.knownLocalAssetUrls);
  return {
    ...item,
    mediaUrl: resolved,
    assetUrl: resolved,
    isProceduralCue: resolved.startsWith('data:audio/wav;base64,'),
  };
}

/**
 * Hydrate an entire SFX/ambient/BGM library cleanly, preserving verified local assets and replacing dead ones.
 */
export function hydrateSfxLibraryWithProceduralCues(
  items: SfxLibraryItem[] = SFX_LIBRARY,
  knownLocalAssetUrls?: ReadonlySet<string>
): Array<SfxLibraryItem & { mediaUrl: string; isProceduralCue: boolean }> {
  return items.map((item) => {
    const hydrated = hydrateAudioCueItem(item, { knownLocalAssetUrls });
    return {
      ...hydrated,
      assetUrl: hydrated.assetUrl,
      mediaUrl: hydrated.mediaUrl,
      isProceduralCue: hydrated.isProceduralCue,
    };
  });
}

/**
 * Decode a `data:audio/wav;base64,...` URI or raw WAV byte buffer to inspect header integrity and energy.
 */
export function decodeWavBytesToSummary(input: Uint8Array | string): DecodedWavSummary {
  let bytes: Uint8Array;
  if (typeof input === 'string') {
    const prefix = 'data:audio/wav;base64,';
    if (!input.startsWith(prefix)) {
      return {
        isValidWav: false,
        sampleRate: 0,
        numChannels: 0,
        bitsPerSample: 0,
        dataByteLength: 0,
        durationSec: 0,
        peakAmplitude: 0,
        rmsAmplitude: 0,
      };
    }
    bytes = base64ToUint8Array(input.slice(prefix.length));
  } else {
    bytes = input;
  }

  if (bytes.byteLength < 44) {
    return {
      isValidWav: false,
      sampleRate: 0,
      numChannels: 0,
      bitsPerSample: 0,
      dataByteLength: 0,
      durationSec: 0,
      peakAmplitude: 0,
      rmsAmplitude: 0,
    };
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const riff = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  const wave = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
  const fmt = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
  const dataTag = String.fromCharCode(bytes[36], bytes[37], bytes[38], bytes[39]);

  const audioFormat = view.getUint16(20, true);
  const numChannels = view.getUint16(22, true);
  const sampleRate = view.getUint32(24, true);
  const bitsPerSample = view.getUint16(34, true);
  const dataByteLength = view.getUint32(40, true);

  const isValidWav =
    riff === 'RIFF' &&
    wave === 'WAVE' &&
    fmt === 'fmt ' &&
    dataTag === 'data' &&
    audioFormat === 1 &&
    numChannels >= 1 &&
    sampleRate > 0 &&
    bitsPerSample === 16 &&
    bytes.byteLength >= 44 + dataByteLength;

  if (!isValidWav || dataByteLength === 0) {
    return {
      isValidWav: false,
      sampleRate,
      numChannels,
      bitsPerSample,
      dataByteLength,
      durationSec: 0,
      peakAmplitude: 0,
      rmsAmplitude: 0,
    };
  }

  const totalSamples = Math.floor(dataByteLength / 2);
  let peak = 0;
  let sumSq = 0;
  for (let i = 0; i < totalSamples; i++) {
    const val = view.getInt16(44 + i * 2, true) / 32768;
    const abs = Math.abs(val);
    if (abs > peak) peak = abs;
    sumSq += val * val;
  }

  const durationSec = Number((totalSamples / numChannels / sampleRate).toFixed(3));
  return {
    isValidWav: true,
    sampleRate,
    numChannels,
    bitsPerSample,
    dataByteLength,
    durationSec,
    peakAmplitude: Number(peak.toFixed(4)),
    rmsAmplitude: Number(Math.sqrt(sumSq / Math.max(1, totalSamples)).toFixed(4)),
  };
}

export interface TransitionAutoSfxSpec {
  presetId: SfxPresetType;
  labelVi: string;
  labelEn: string;
  volume: number;
}

/**
 * Resolves the matching transient SFX preset & balanced volume for a transition ID.
 * Returns `null` when `transitionType` is `'none'` or empty.
 */
export function resolveTransitionAutoSfxSpec(
  transitionType?: string | null
): TransitionAutoSfxSpec | null {
  const key = (transitionType || '').trim().toLowerCase();
  if (!key || key === 'none') return null;

  if (key.includes('shatter') || key.includes('glass')) {
    return { presetId: 'glass_shatter', labelVi: 'SFX: Vỡ kính chuyển cảnh', labelEn: 'SFX: Glass Shatter', volume: 65 };
  }
  if (key.includes('page_curl') || key.includes('paper') || key.includes('book')) {
    return { presetId: 'paper_slide', labelVi: 'SFX: Lật trang giấy', labelEn: 'SFX: Paper Turn', volume: 72 };
  }
  if (key.includes('rewind') || key.includes('vhs') || key.includes('tape')) {
    return { presetId: 'tape_rewind', labelVi: 'SFX: Tua băng VHS', labelEn: 'SFX: Tape Rewind', volume: 68 };
  }
  if (
    key.includes('glitch') ||
    key.includes('rgb') ||
    key.includes('crt') ||
    key.includes('pixel') ||
    key.includes('scanline') ||
    key.includes('corrupt') ||
    key.includes('cyber') ||
    key.includes('invert')
  ) {
    return { presetId: 'glitch_cyber', labelVi: 'SFX: Nhiễu sóng Glitch', labelEn: 'SFX: Cyber Glitch', volume: 66 };
  }
  if (key.includes('burn') || key.includes('fire')) {
    return { presetId: 'fire_whoosh', labelVi: 'SFX: Cháy phim 35mm', labelEn: 'SFX: Film Burn Whoosh', volume: 58 };
  }
  if (key.includes('camera_flash') || key.includes('shutter')) {
    return { presetId: 'camera_shutter', labelVi: 'SFX: Màn trập Flash', labelEn: 'SFX: Camera Shutter', volume: 72 };
  }
  if (
    key.includes('flash') ||
    key.includes('white') ||
    key.includes('exposure') ||
    key.includes('strobe') ||
    key.includes('sunburst')
  ) {
    return { presetId: 'appear_burst', labelVi: 'SFX: Chớp sáng chuyển cảnh', labelEn: 'SFX: Flash Burst', volume: 66 };
  }
  if (
    key.includes('leak') ||
    key.includes('bokeh') ||
    key.includes('flare') ||
    key.includes('prism') ||
    key.includes('anamorphic') ||
    key.includes('spark') ||
    key.includes('glow') ||
    key.includes('dream')
  ) {
    return { presetId: 'shimmer_sparkle', labelVi: 'SFX: Ánh sáng lấp lánh', labelEn: 'SFX: Light Shimmer', volume: 58 };
  }
  if (
    key.includes('whip') ||
    key.includes('fast') ||
    key.includes('swish') ||
    key.includes('snap') ||
    key.includes('punch') ||
    key.includes('vortex') ||
    key.includes('spin') ||
    key.includes('radial') ||
    key.includes('zoom_blur')
  ) {
    return { presetId: 'whip_whoosh', labelVi: 'SFX: Vút nhanh chuyển cảnh', labelEn: 'SFX: Whip Whoosh', volume: 72 };
  }
  if (key.includes('pull_out') || key.includes('zoom_out')) {
    return { presetId: 'reverse_whoosh_short', labelVi: 'SFX: Hút ngược lùi xa', labelEn: 'SFX: Reverse Whoosh', volume: 68 };
  }
  if (
    key.includes('slide') ||
    key.includes('push') ||
    key.includes('wipe') ||
    key.includes('cover') ||
    key.includes('curtain') ||
    key.includes('cube') ||
    key.includes('iris') ||
    key.includes('card') ||
    key.includes('carousel') ||
    key.includes('directional') ||
    key.includes('ripple') ||
    key.includes('zoom')
  ) {
    return { presetId: 'whoosh_wipe', labelVi: 'SFX: Gió quét chuyển cảnh', labelEn: 'SFX: Whoosh Wipe', volume: 68 };
  }

  return { presetId: 'whoosh', labelVi: 'SFX: Whoosh gió mịn', labelEn: 'SFX: Crisp Whoosh', volume: 52 };
}

