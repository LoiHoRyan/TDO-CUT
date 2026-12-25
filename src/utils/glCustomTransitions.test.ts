import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CUSTOM_GL_TRANSITIONS,
  CUSTOM_GL_TRANSITION_CATALOG,
  getCustomGlTransitionShader,
  resolveCustomGlTransitionKey,
} from './glCustomTransitions';
import { GL_EFFECTS } from './glVisualEffects';
import { resolveGlTransitionShaderName } from './glTransitionRenderer';
import { TRANSITION_CATALOG } from './visualCatalog';

test('CUSTOM_GL_TRANSITIONS contains unique valid GLSL transitions with transition(vec2 uv)', () => {
  const keys = Object.keys(CUSTOM_GL_TRANSITIONS);
  assert.ok(keys.length >= 45, `Expected at least 45 custom/studio transitions, got ${keys.length}`);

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

test('every transition in TRANSITION_CATALOG except none resolves to a WebGL2 shader', () => {
  for (const item of TRANSITION_CATALOG) {
    if (item.id === 'none') continue;
    assert.ok(item.glShaderName, `Expected glShaderName on ${item.id}`);
    const resolved = resolveGlTransitionShaderName(item.id);
    assert.ok(resolved, `Expected resolveGlTransitionShaderName(${item.id}) to be non-null`);
  }
});

test('GLSL shaders avoid inverted numeric smoothstep(high, low, x) undefined behavior', () => {
  const numericSmoothstepRe = /smoothstep\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,/g;
  const checkSource = (label: string, glsl: string) => {
    for (const m of glsl.matchAll(numericSmoothstepRe)) {
      const edge0 = Number(m[1]);
      const edge1 = Number(m[2]);
      assert.ok(edge0 < edge1, `Inverted smoothstep(${edge0}, ${edge1}) in ${label}`);
    }
  };
  for (const [key, def] of Object.entries(CUSTOM_GL_TRANSITIONS)) {
    checkSource(`transition:${key}`, def.glsl);
  }
  for (const fx of GL_EFFECTS) {
    checkSource(`effect:${fx.id}`, fx.glsl);
  }
});
