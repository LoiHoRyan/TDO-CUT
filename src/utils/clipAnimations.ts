import type { TimelineClip } from './timelineEngine';

/** In, out and looping animations for video, image, PIP, sticker and text clips. */

export type ClipAnimSlot = 'in' | 'out' | 'combo';

export interface FrameAnimTransform {
  alphaMult: number;
  offsetX: number;
  offsetY: number;
  scaleMult: number;
  /** Extra per-axis scale, used by flips and squash & stretch */
  scaleXMult: number;
  scaleYMult: number;
  rotDeg: number;
}

export interface ClipAnimPreset {
  id: string;
  label: string;
  labelEn: string;
  /** Default length in seconds; loops have none */
  defaultSec?: number;
}

export const MIN_CLIP_ANIM_SEC = 0.1;
export const MAX_CLIP_ANIM_SEC = 3;

type Pose = Partial<FrameAnimTransform>;

interface TimedDefinition extends ClipAnimPreset {
  defaultSec: number;
  /** `p` runs from 0 (fully away) to 1 (at rest), for entrances and exits alike */
  pose: (p: number, w: number, h: number) => Pose;
}

interface LoopDefinition extends ClipAnimPreset {
  pose: (timeSec: number, w: number, h: number) => Pose;
}

const easeOut = (t: number) => 1 - (1 - t) ** 3;
const easeOutExpo = (t: number) => (t >= 1 ? 1 : 1 - 2 ** (-10 * t));
const easeOutBack = (t: number) => 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2;
const easeOutElastic = (t: number) =>
  t <= 0 ? 0 : t >= 1 ? 1 : 2 ** (-9 * t) * Math.sin((t * 8 - 0.75) * ((2 * Math.PI) / 3)) + 1;
const easeOutBounce = (t: number): number => {
  if (t < 1 / 2.75) return 7.5625 * t * t;
  if (t < 2 / 2.75) return 7.5625 * (t - 1.5 / 2.75) ** 2 + 0.75;
  if (t < 2.5 / 2.75) return 7.5625 * (t - 2.25 / 2.75) ** 2 + 0.9375;
  return 7.5625 * (t - 2.625 / 2.75) ** 2 + 0.984375;
};

/** Deterministic jitter in -1..1, so preview and export show the same frame. */
function jitter(step: number, channel: number): number {
  const s = Math.sin(step * 91.7 + channel * 47.3) * 43758.5453;
  return (s - Math.floor(s)) * 2 - 1;
}

const slide = (dirX: number, dirY: number) => (p: number, w: number, h: number): Pose => ({
  offsetX: (1 - easeOutExpo(p)) * dirX * w,
  offsetY: (1 - easeOutExpo(p)) * dirY * h,
});
const flip = (axis: 'scaleXMult' | 'scaleYMult') => (p: number): Pose => ({
  [axis]: Math.cos((1 - easeOut(p)) * Math.PI * 0.5),
  alphaMult: Math.min(1, p * 4),
});
const spiral = (p: number): Pose => {
  const e = easeOut(p);
  return { rotDeg: (1 - e) * -540, scaleMult: Math.max(0.02, e), alphaMult: Math.min(1, p * 2.5) };
};
const glitch = (p: number, w: number, h: number): Pose => {
  const step = Math.floor(p * 14);
  const strength = 1 - p;
  return {
    offsetX: jitter(step, 1) * strength * w * 0.12,
    offsetY: jitter(step, 2) * strength * h * 0.04,
    scaleXMult: 1 + jitter(step, 3) * strength * 0.25,
    alphaMult: p >= 1 || jitter(step, 4) > -0.55 + p * -0.45 ? 1 : 0.15,
  };
};
const blink = (p: number): Pose => ({ alphaMult: p >= 0.8 || Math.floor(p * 10) % 2 === 1 ? 1 : 0 });

/** The first four entries and the first two exits keep the exact motion of older projects. */
const ENTRANCES: TimedDefinition[] = [
  { id: 'fade_in', label: 'Hiện dần', labelEn: 'Fade in', defaultSec: 0.7, pose: (p) => ({ alphaMult: p }) },
  { id: 'zoom_in', label: 'Phóng vào', labelEn: 'Zoom in', defaultSec: 0.7, pose: (p) => ({ scaleMult: 0.62 + p * 0.38 }) },
  {
    id: 'spin_in', label: 'Xoay vào', labelEn: 'Spin in', defaultSec: 0.7,
    pose: (p) => ({ rotDeg: (1 - p) * -180, scaleMult: 0.55 + p * 0.45, alphaMult: Math.min(1, p * 1.4) }),
  },
  { id: 'slide_up', label: 'Trượt lên', labelEn: 'Slide up', defaultSec: 0.7, pose: (p, _w, h) => ({ offsetY: (1 - p) * h * 0.35 }) },
  { id: 'fly_left', label: 'Bay từ trái', labelEn: 'Fly from left', defaultSec: 0.6, pose: slide(-1, 0) },
  { id: 'fly_right', label: 'Bay từ phải', labelEn: 'Fly from right', defaultSec: 0.6, pose: slide(1, 0) },
  { id: 'fly_top', label: 'Bay từ trên', labelEn: 'Fly from top', defaultSec: 0.6, pose: slide(0, -1) },
  { id: 'fly_bottom', label: 'Bay từ dưới', labelEn: 'Fly from bottom', defaultSec: 0.6, pose: slide(0, 1) },
  {
    id: 'punch_in', label: 'Đập vào', labelEn: 'Punch in', defaultSec: 0.45,
    pose: (p) => ({ scaleMult: 1 + (1 - easeOutExpo(p)) * 1.4, alphaMult: Math.min(1, p * 3) }),
  },
  {
    id: 'pop_in', label: 'Bật nảy', labelEn: 'Pop', defaultSec: 0.55,
    pose: (p) => ({ scaleMult: Math.max(0.02, easeOutBack(p)), alphaMult: Math.min(1, p * 4) }),
  },
  {
    id: 'elastic_in', label: 'Lò xo', labelEn: 'Elastic', defaultSec: 1,
    pose: (p) => ({ scaleMult: 0.4 + 0.6 * easeOutElastic(p), alphaMult: Math.min(1, p * 5) }),
  },
  { id: 'bounce_drop', label: 'Rơi nảy', labelEn: 'Drop bounce', defaultSec: 0.9, pose: (p, _w, h) => ({ offsetY: (easeOutBounce(p) - 1) * h }) },
  { id: 'flip_x_in', label: 'Lật ngang', labelEn: 'Flip X', defaultSec: 0.6, pose: flip('scaleXMult') },
  { id: 'flip_y_in', label: 'Lật dọc', labelEn: 'Flip Y', defaultSec: 0.6, pose: flip('scaleYMult') },
  {
    id: 'swing_in', label: 'Vung vào', labelEn: 'Swing in', defaultSec: 1,
    pose: (p, w) => ({
      rotDeg: Math.cos(p * Math.PI * 3) * (1 - p) * 26, offsetX: (1 - easeOut(p)) * -w * 0.5, alphaMult: Math.min(1, p * 3),
    }),
  },
  {
    id: 'whip_in', label: 'Quất máy', labelEn: 'Whip', defaultSec: 0.45,
    pose: (p, w) => {
      const away = 1 - easeOutExpo(p);
      return { offsetX: away * w * 1.2, rotDeg: away * 14, scaleXMult: 1 + away * 0.6 };
    },
  },
  {
    id: 'stretch_in', label: 'Kéo giãn', labelEn: 'Stretch', defaultSec: 0.7,
    pose: (p) => {
      const e = easeOutElastic(p);
      return { scaleXMult: 1 + (1 - e) * 0.8, scaleYMult: Math.max(0.05, 1 - (1 - e) * 0.8), alphaMult: Math.min(1, p * 4) };
    },
  },
  { id: 'spiral_in', label: 'Xoắn ốc', labelEn: 'Spiral', defaultSec: 0.9, pose: spiral },
  { id: 'glitch_in', label: 'Nhiễu giật', labelEn: 'Glitch', defaultSec: 0.6, pose: glitch },
  { id: 'blink_in', label: 'Chớp nháy', labelEn: 'Blink', defaultSec: 0.6, pose: blink },
];

const EXITS: TimedDefinition[] = [
  { id: 'fade_out', label: 'Mờ dần', labelEn: 'Fade out', defaultSec: 0.8, pose: (p) => ({ alphaMult: p }) },
  {
    id: 'slide_out', label: 'Trượt ra', labelEn: 'Slide out', defaultSec: 0.8,
    pose: (p, w) => ({ offsetX: (1 - p) * -w * 0.65, alphaMult: Math.max(0.15, p) }),
  },
  { id: 'fly_left_out', label: 'Bay sang trái', labelEn: 'Fly left', defaultSec: 0.6, pose: slide(-1, 0) },
  { id: 'fly_right_out', label: 'Bay sang phải', labelEn: 'Fly right', defaultSec: 0.6, pose: slide(1, 0) },
  { id: 'fly_top_out', label: 'Bay lên trên', labelEn: 'Fly up', defaultSec: 0.6, pose: slide(0, -1) },
  { id: 'fly_bottom_out', label: 'Bay xuống dưới', labelEn: 'Fly down', defaultSec: 0.6, pose: slide(0, 1) },
  {
    id: 'zoom_through', label: 'Phóng xuyên qua', labelEn: 'Zoom through', defaultSec: 0.6,
    pose: (p) => ({ scaleMult: 1 + (1 - easeOut(p)) * 2.2, alphaMult: p }),
  },
  {
    id: 'shrink_out', label: 'Thu nhỏ biến mất', labelEn: 'Shrink', defaultSec: 0.5,
    pose: (p) => ({ scaleMult: Math.max(0.02, easeOutBack(p)), alphaMult: Math.min(1, p * 4) }),
  },
  {
    id: 'spin_out', label: 'Xoay ra', labelEn: 'Spin out', defaultSec: 0.7,
    pose: (p) => ({ rotDeg: (1 - p) * 180, scaleMult: 0.3 + p * 0.7, alphaMult: Math.min(1, p * 1.6) }),
  },
  {
    id: 'fall_out', label: 'Rơi đổ', labelEn: 'Fall away', defaultSec: 0.9,
    pose: (p, w, h) => {
      const t = 1 - p;
      return { offsetY: t * t * h * 1.2, offsetX: t * w * 0.12, rotDeg: t * t * 38 };
    },
  },
  { id: 'flip_x_out', label: 'Lật ngang', labelEn: 'Flip X', defaultSec: 0.6, pose: flip('scaleXMult') },
  { id: 'flip_y_out', label: 'Lật dọc', labelEn: 'Flip Y', defaultSec: 0.6, pose: flip('scaleYMult') },
  {
    id: 'tv_off', label: 'Tắt tivi', labelEn: 'TV off', defaultSec: 0.5,
    pose: (p) => ({
      // The picture collapses to a line first, then the line shrinks to a point
      scaleYMult: Math.max(0.006, Math.min(1, (p - 0.4) / 0.6)),
      scaleXMult: p < 0.4 ? Math.max(0.002, p / 0.4) : 1,
    }),
  },
  { id: 'spiral_out', label: 'Xoắn ốc', labelEn: 'Spiral', defaultSec: 0.9, pose: spiral },
  { id: 'glitch_out', label: 'Nhiễu giật', labelEn: 'Glitch', defaultSec: 0.6, pose: glitch },
  { id: 'blink_out', label: 'Chớp nháy', labelEn: 'Blink', defaultSec: 0.6, pose: blink },
];

const LOOPS: LoopDefinition[] = [
  { id: 'pendulum', label: 'Con lắc', labelEn: 'Pendulum', pose: (t) => ({ rotDeg: Math.sin(t * 6.5) * 9 }) },
  {
    id: 'handheld_shake', label: 'Rung cầm tay', labelEn: 'Handheld shake',
    pose: (t, w, h) => ({ offsetX: Math.sin((t + 0.2) * 42) * w * 0.02, offsetY: Math.cos((t + 0.2) * 37) * h * 0.02 }),
  },
  {
    id: 'bounce_combo', label: 'Nảy đàn hồi', labelEn: 'Bounce',
    pose: (t, _w, h) => {
      const bounce = Math.abs(Math.sin(t * 8.5));
      return { scaleMult: 1 + bounce * 0.14, offsetY: -bounce * h * 0.06 };
    },
  },
  { id: 'breathe', label: 'Hơi thở', labelEn: 'Breathe', pose: (t) => ({ scaleMult: 1.04 + Math.sin(t * 1.8) * 0.04 }) },
  {
    id: 'heartbeat', label: 'Nhịp tim', labelEn: 'Heartbeat',
    pose: (t) => {
      const beat = (t * 1.2) % 1;
      return { scaleMult: 1 + 0.14 * Math.exp(-(((beat - 0.12) / 0.06) ** 2)) + 0.08 * Math.exp(-(((beat - 0.34) / 0.07) ** 2)) };
    },
  },
  {
    id: 'float', label: 'Bồng bềnh', labelEn: 'Float',
    pose: (t, w, h) => ({ offsetY: Math.sin(t * 1.7) * h * 0.03, offsetX: Math.sin(t * 1.1) * w * 0.012, rotDeg: Math.sin(t * 1.3) * 1.6 }),
  },
  { id: 'orbit', label: 'Bay vòng tròn', labelEn: 'Orbit', pose: (t, w, h) => ({ offsetX: Math.cos(t * 2.4) * w * 0.05, offsetY: Math.sin(t * 2.4) * h * 0.05 }) },
  {
    id: 'jelly', label: 'Thạch rung', labelEn: 'Jelly',
    pose: (t) => ({ scaleXMult: 1 + Math.sin(t * 9) * 0.06, scaleYMult: 1 - Math.sin(t * 9) * 0.06 }),
  },
  {
    id: 'beat_zoom', label: 'Zoom theo nhịp 120 BPM', labelEn: 'Beat zoom (120 BPM)',
    pose: (t) => ({ scaleMult: 1 + 0.18 * Math.exp(-((t * 2) % 1) * 5) }),
  },
  { id: 'tremble', label: 'Run rẩy', labelEn: 'Tremble', pose: (t, w, h) => {
    const step = Math.floor(t * 20);
    return { offsetX: jitter(step, 1) * w * 0.008, offsetY: jitter(step, 2) * h * 0.008, rotDeg: jitter(step, 3) * 0.9 };
  } },
  { id: 'spin_loop', label: 'Xoay tròn', labelEn: 'Spin', pose: (t) => ({ rotDeg: (t * 120) % 360 }) },
  { id: 'coin_flip', label: 'Đồng xu xoay', labelEn: 'Coin flip', pose: (t) => ({ scaleXMult: Math.cos(t * 3.2) }) },
];

const toPreset = ({ id, label, labelEn, defaultSec }: ClipAnimPreset): ClipAnimPreset => ({
  id, label, labelEn, ...(defaultSec ? { defaultSec } : {}),
});

export const CLIP_ANIM_PRESETS: Record<ClipAnimSlot, ClipAnimPreset[]> = {
  in: ENTRANCES.map(toPreset),
  out: EXITS.map(toPreset),
  combo: LOOPS.map(toPreset),
};

const byId = <T extends ClipAnimPreset>(items: T[]) => new Map(items.map((item) => [item.id, item]));
const ENTRANCE_MAP = byId(ENTRANCES);
const EXIT_MAP = byId(EXITS);
const LOOP_MAP = byId(LOOPS);

function resolveSeconds(def: TimedDefinition | undefined, value: number | undefined): number {
  if (!def) return 0;
  return Math.max(MIN_CLIP_ANIM_SEC, Math.min(MAX_CLIP_ANIM_SEC, value || def.defaultSec));
}

/**
 * Compute clip-level animations (In, Out and Combo presets run at the same time).
 */
export function computeAnimationTransform(
  clip: TimelineClip,
  playheadSec: number,
  clipElapsed: number,
  w: number,
  h: number
): FrameAnimTransform {
  const result: FrameAnimTransform = {
    alphaMult: 1, offsetX: 0, offsetY: 0, scaleMult: 1, scaleXMult: 1, scaleYMult: 1, rotDeg: 0,
  };
  const merge = (pose: Pose) => {
    result.alphaMult *= pose.alphaMult ?? 1;
    result.offsetX += pose.offsetX ?? 0;
    result.offsetY += pose.offsetY ?? 0;
    result.scaleMult *= pose.scaleMult ?? 1;
    result.scaleXMult *= pose.scaleXMult ?? 1;
    result.scaleYMult *= pose.scaleYMult ?? 1;
    result.rotDeg += pose.rotDeg ?? 0;
  };

  const enter = ENTRANCE_MAP.get(clip.animIn || clip.animationIn || 'none');
  const exit = EXIT_MAP.get(clip.animationOut || 'none');
  const loop = LOOP_MAP.get(clip.animationCombo || 'none');

  let inSec = resolveSeconds(enter, clip.animationInDuration);
  let outSec = resolveSeconds(exit, clip.animationOutDuration);
  // On short clips both shrink together, so the entrance always finishes before the exit starts
  const fit = Math.min(1, Math.max(0.001, clip.duration) / Math.max(0.001, inSec + outSec));
  inSec *= fit;
  outSec *= fit;

  const elapsed = Math.max(0, clipElapsed);
  const remaining = Math.max(0, clip.duration - clipElapsed);
  if (enter && elapsed < inSec) merge(enter.pose(elapsed / inSec, w, h));
  if (exit && remaining < outSec) merge(exit.pose(remaining / outSec, w, h));
  // Loops follow the timeline, so splitting a clip never makes them jump
  if (loop) merge(loop.pose(playheadSec, w, h));
  return result;
}
