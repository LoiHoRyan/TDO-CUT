import test from 'node:test';
import assert from 'node:assert/strict';
import { CLIP_ANIM_PRESETS, computeAnimationTransform } from './clipAnimations';
import { createDefaultClip, type TimelineClip } from './timelineEngine';

const W = 1920;
const H = 1080;
const clip = (patch: Partial<TimelineClip>): TimelineClip => ({
  ...createDefaultClip({ id: 'c', name: 'c', trackIndex: 0, startTime: 0, duration: 4 }),
  ...patch,
});
const near = (actual: number, expected: number, label = '') =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `${label} expected ${expected}, got ${actual}`);

test('animations from older projects keep their exact motion', () => {
  const at = (patch: Partial<TimelineClip>, t: number) => computeAnimationTransform(clip(patch), t, t, W, H);
  const p = 0.35 / 0.7;
  near(at({ animationIn: 'fade_in' }, 0.35).alphaMult, p);
  near(at({ animIn: 'zoom_in' }, 0.35).scaleMult, 0.62 + p * 0.38);
  const spin = at({ animIn: 'spin_in' }, 0.35);
  near(spin.rotDeg, (1 - p) * -180);
  near(spin.scaleMult, 0.55 + p * 0.45);
  near(spin.alphaMult, p * 1.4);
  near(at({ animIn: 'slide_up' }, 0.35).offsetY, (1 - p) * H * 0.35);
  near(at({ animationOut: 'fade_out' }, 3.6).alphaMult, 0.5);
  const out = at({ animationOut: 'slide_out' }, 3.6);
  near(out.offsetX, -0.5 * W * 0.65);
  near(out.alphaMult, 0.5);
  near(at({ animationCombo: 'pendulum' }, 1.3).rotDeg, Math.sin(1.3 * 6.5) * 9);
  near(at({ animationCombo: 'handheld_shake' }, 1.3).offsetX, Math.sin(1.5 * 42) * W * 0.02);
  near(at({ animationCombo: 'bounce_combo' }, 1.3).scaleMult, 1 + Math.abs(Math.sin(1.3 * 8.5)) * 0.14);
});

test('every animation stays finite, starts away and ends exactly at rest', () => {
  const rest = { alphaMult: 1, offsetX: 0, offsetY: 0, scaleMult: 1, scaleXMult: 1, scaleYMult: 1, rotDeg: 0 };
  const check = (patch: Partial<TimelineClip>, awayAt: number, id: string) => {
    for (let t = 0; t <= 4; t += 1 / 30) {
      const tf = computeAnimationTransform(clip(patch), t, t, W, H);
      assert.ok(Object.values(tf).every(Number.isFinite), `${id} at ${t}`);
    }
    assert.deepEqual(computeAnimationTransform(clip(patch), 2, 2, W, H), rest, `${id} rests mid-clip`);
    assert.notDeepEqual(computeAnimationTransform(clip(patch), awayAt, awayAt, W, H), rest, `${id} moves`);
  };
  for (const { id } of CLIP_ANIM_PRESETS.in) check({ animIn: id, animationIn: id }, 0.01, id);
  for (const { id } of CLIP_ANIM_PRESETS.out) check({ animationOut: id }, 3.99, id);
  for (const { id } of CLIP_ANIM_PRESETS.combo) {
    for (let t = 0; t < 10; t += 0.37) {
      const tf = computeAnimationTransform(clip({ animationCombo: id }), t, t, W, H);
      assert.ok(Object.values(tf).every(Number.isFinite), `${id} at ${t}`);
    }
  }
});

test('preset ids are unique within each slot', () => {
  for (const presets of Object.values(CLIP_ANIM_PRESETS)) {
    assert.equal(new Set(presets.map((p) => p.id)).size, presets.length);
  }
});

test('custom durations are honoured and never overlap on short clips', () => {
  const slow = clip({ animIn: 'fade_in', animationInDuration: 2 });
  near(computeAnimationTransform(slow, 1, 1, W, H).alphaMult, 0.5);
  const short = clip({ duration: 0.5, animIn: 'fade_in', animationOut: 'fade_out', animationInDuration: 3, animationOutDuration: 3 });
  near(computeAnimationTransform(short, 0.25, 0.25, W, H).alphaMult, 1, 'fully visible at the midpoint');
});
