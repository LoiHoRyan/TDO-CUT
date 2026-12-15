import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHexStops, renderTemplateSceneDataUrl } from './templateArtwork.ts';

test('parseHexStops extracts up to 3 hex colors from gradient strings and falls back cleanly', () => {
  assert.deepEqual(parseHexStops('linear-gradient(135deg, #10B981, #3B82F6, #111827)'), [
    '#10B981',
    '#3B82F6',
    '#111827',
  ]);
  assert.deepEqual(parseHexStops('none'), ['#00CAE0', '#1E1B4B', '#0F172A']);
});

test('renderTemplateSceneDataUrl guards cleanly under Node SSR when document is undefined', () => {
  const result = renderTemplateSceneDataUrl({
    id: 'tpl-1',
    gradient: 'linear-gradient(135deg, #F43F5E, #1E293B)',
    badgeText: 'SHORTS',
    aspectRatio: '9:16',
    title: 'Template Test Scene',
    sceneIndex: 0,
    totalScenes: 3,
  });
  assert.equal(result, '');
});
