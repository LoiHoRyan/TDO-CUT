import test from 'node:test';
import assert from 'node:assert/strict';
import { GL_EFFECTS, canRenderGlEffect, getGlEffectParamSchemas, resolveGlEffectId } from './glVisualEffects';
import { VISUAL_EFFECT_CATALOG, getVisualEffectPreview } from './visualCatalog';
import { buildClipCanvasFilterString } from './canvasEffects';
import { createDefaultClip } from './timelineEngine';

test('every GPU effect is listed once in the library with a shader thumbnail', () => {
  assert.equal(new Set(GL_EFFECTS.map((e) => e.id)).size, GL_EFFECTS.length);
  assert.equal(new Set(GL_EFFECTS.map((e) => e.glsl)).size, GL_EFFECTS.length, 'no two effects share one shader');
  for (const effect of GL_EFFECTS) {
    assert.equal(VISUAL_EFFECT_CATALOG.filter((fx) => fx.id === effect.id).length, 1, effect.id);
    assert.equal(getVisualEffectPreview(effect.id).glEffectId, effect.id);
    assert.match(effect.glsl, /vec4 effect\(vec2 uv\)/);
    assert.match(effect.glsl, /\bamt\b/, `${effect.id} reacts to intensity`);
  }
});

test('only known effects resolve to a shader', () => {
  assert.equal(resolveGlEffectId('gpu_oil'), 'gpu_oil');
  assert.equal(resolveGlEffectId('fisheye_wide'), 'gpu_fisheye');
  for (const id of [undefined, '', 'none', 'shake', 'constructor', 'gpu_missing']) assert.equal(resolveGlEffectId(id), null);
});

test('upgraded effects keep their Canvas 2D look when WebGL2 is unavailable', () => {
  assert.equal(canRenderGlEffect('xray_invert'), false);
  const clip = { ...createDefaultClip({ id: 'v', name: 'v', trackIndex: 0, startTime: 0, duration: 2 }), visualEffect: 'xray_invert' };
  assert.match(buildClipCanvasFilterString(clip), /invert/);
});

test('multi-param GPU shader schemas & multi-pass bloom metadata expose valid slider ranges', () => {
  const bloomDef = GL_EFFECTS.find((e) => e.id === 'gpu_soft_bloom_aura');
  assert.equal(bloomDef?.multiPassBloom, true);
  assert.match(bloomDef?.glsl || '', /\bbloomTex\b/);
  const leakParams = getGlEffectParamSchemas('gpu_light_leak_warm');
  assert.ok(leakParams.some((p) => p.key === 'speed') && leakParams.some((p) => p.key === 'angle'));
  for (const p of leakParams) {
    assert.ok(p.defaultValue >= p.min && p.defaultValue <= p.max);
  }
  assert.deepEqual(getGlEffectParamSchemas('unknown_effect'), []);
});
