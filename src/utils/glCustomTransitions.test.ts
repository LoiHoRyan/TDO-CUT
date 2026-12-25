import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CUSTOM_GL_TRANSITIONS,
  CUSTOM_GL_TRANSITION_CATALOG,
  getCustomGlTransitionShader,
  resolveCustomGlTransitionKey,
} from './glCustomTransitions';
import { TRANSITION_CATALOG } from './visualCatalog';

test('CUSTOM_GL_TRANSITIONS contains unique valid GLSL transitions with transition(vec2 uv)', () => {
  const keys = Object.keys(CUSTOM_GL_TRANSITIONS);
  assert.ok(keys.length >= 38, `Expected at least 38 custom/studio transitions, got ${keys.length}`);

  const seenGlsl = new Set<string>();
  for (const key of keys) {
    const def = getCustomGlTransitionShader(key);
    assert.ok(def, `Missing shader def for ${key}`);
    assert.match(def.glsl, /vec4\s+transition\s*\(\s*vec2\s+uv\s*\)/, `Invalid signature in ${key}`);
    assert.match(def.glsl, /\buSoftness\b/, `Expected uSoftness usage in ${key}`);
    assert.ok(!seenGlsl.has(def.glsl), `Duplicate GLSL detected at ${key}`);
    seenGlsl.add(def.glsl);
  }
});

test('CUSTOM_GL_TRANSITION_CATALOG entries are all registered in TRANSITION_CATALOG and resolvable', () => {
  assert.strictEqual(CUSTOM_GL_TRANSITION_CATALOG.length, 16);
  const catalogIds = new Set(TRANSITION_CATALOG.map((item) => item.id));
  for (const item of CUSTOM_GL_TRANSITION_CATALOG) {
    assert.ok(catalogIds.has(item.id), `${item.id} missing from TRANSITION_CATALOG`);
    const resolved = resolveCustomGlTransitionKey(item.id);
    assert.strictEqual(resolved, item.shaderName, `${item.id} did not resolve to ${item.shaderName}`);
    assert.ok(getCustomGlTransitionShader(item.shaderName), `Shader missing for ${item.shaderName}`);
  }
});

test('core studio transitions resolve cleanly to GPU shaders', () => {
  const coreIds = [
    'cross_dissolve',
    'black_fade',
    'white_flash',
    'film_burn',
    'light_leak',
    'flare_wipe',
    'diagonal_wipe',
    'wipe_split',
    'iris_circle',
    'diamond_wipe',
    'clock_sweep',
    'blinds_venetian',
    'glitch_transition',
    'rgb_split',
    'crt_static',
    'zoom_blur',
    'radial_blur',
    'mix_blur',
    'shatter_glass',
    'whip_pan',
  ];
  for (const id of coreIds) {
    const key = resolveCustomGlTransitionKey(id);
    assert.ok(key, `Expected ${id} to resolve to a custom GPU transition`);
    assert.ok(getCustomGlTransitionShader(key!), `Expected shader for ${key}`);
  }
});
