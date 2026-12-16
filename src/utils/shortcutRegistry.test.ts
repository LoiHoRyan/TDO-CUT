import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SHORTCUT_CATALOG,
  detectShortcutConflicts,
  formatShortcutCombo,
  matchShortcutEvent,
  parseShortcutCombo,
  resolveShortcutBindings,
  serializeShortcutCombo,
} from './shortcutRegistry.ts';

test('DEFAULT_SHORTCUT_CATALOG includes core NLE shortcuts and has zero conflicts on all platforms', () => {
  const requiredCommands = [
    'playback.toggle',
    'playback.shuttle_reverse',
    'playback.shuttle_pause',
    'playback.shuttle_forward',
    'tool.split',
    'tool.select',
    'timeline.add_marker',
    'playback.mark_in',
    'playback.mark_out',
    'edit.undo',
    'edit.redo',
    'project.save',
  ];

  for (const cmd of requiredCommands) {
    assert.ok(
      DEFAULT_SHORTCUT_CATALOG.some((entry) => entry.commandId === cmd),
      `Missing default command: ${cmd}`,
    );
  }

  const resolved = resolveShortcutBindings(DEFAULT_SHORTCUT_CATALOG);
  assert.deepEqual(detectShortcutConflicts(resolved, 'windows'), []);
  assert.deepEqual(detectShortcutConflicts(resolved, 'mac'), []);
  assert.deepEqual(detectShortcutConflicts(resolved, 'linux'), []);
});

test('formatShortcutCombo formats platform modifiers accurately for Windows, Linux, and macOS', () => {
  assert.equal(formatShortcutCombo({ key: 'S', mod: true }, 'windows'), 'Ctrl+S');
  assert.equal(formatShortcutCombo({ key: 'S', mod: true }, 'linux'), 'Ctrl+S');
  assert.equal(formatShortcutCombo({ key: 'S', mod: true }, 'mac'), '⌘S');
  assert.equal(
    formatShortcutCombo({ key: 'Z', mod: true, shift: true }, 'mac', {
      macSymbols: false,
      separator: '+',
    }),
    'Shift+Cmd+Z',
  );
  assert.equal(formatShortcutCombo('Ctrl+Alt+M', 'windows'), 'Ctrl+Alt+M');
  assert.equal(
    formatShortcutCombo('Ctrl+S', 'mac', { treatCtrlAsMod: true }),
    '⌘S',
  );
  assert.equal(formatShortcutCombo(' ', 'windows'), 'Space');
});

test('parseShortcutCombo and serializeShortcutCombo normalize aliases and key casing', () => {
  assert.equal(
    serializeShortcutCombo(parseShortcutCombo('spacebar'), 'windows'),
    'space',
  );
  assert.equal(
    serializeShortcutCombo(parseShortcutCombo('mod+shift+z'), 'mac'),
    'shift+meta+z',
  );
  assert.equal(
    serializeShortcutCombo(parseShortcutCombo('mod+shift+z'), 'windows'),
    'ctrl+shift+z',
  );
  assert.throws(() => parseShortcutCombo(''), /cannot be empty/);
  assert.throws(() => parseShortcutCombo('Hyper+K'), /Unknown modifier/);
});

test('resolveShortcutBindings applies overrides, disables commands with null, and detectShortcutConflicts catches overlaps', () => {
  const custom = resolveShortcutBindings(DEFAULT_SHORTCUT_CATALOG, {
    'tool.split': 'B',
    'tool.select': 'B', // intentional conflict in same scope ('tools')
    'playback.mark_in': null, // disabled
  });

  const splitBinding = custom.find((b) => b.commandId === 'tool.split');
  const markInBinding = custom.find((b) => b.commandId === 'playback.mark_in');
  assert.equal(splitBinding?.isCustomized, true);
  assert.equal(splitBinding?.combos[0].key, 'B');
  assert.equal(markInBinding?.isDisabled, true);
  assert.equal(markInBinding?.combos.length, 0);

  const conflicts = detectShortcutConflicts(custom, 'windows');
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].formattedCombo, 'B');
  assert.deepEqual(
    [conflicts[0].commandA, conflicts[0].commandB].sort(),
    ['tool.select', 'tool.split'],
  );

  // Global scope conflicts with non-global scopes
  const globalConflict = resolveShortcutBindings(DEFAULT_SHORTCUT_CATALOG, {
    'edit.undo': 'M',
  });
  const globalHits = detectShortcutConflicts(globalConflict, 'windows');
  assert.equal(globalHits.length, 1);
  assert.equal(globalHits[0].formattedCombo, 'M');
});

test('matchShortcutEvent resolves events across platforms, scopes, and key repeat rules', () => {
  const bindings = resolveShortcutBindings(DEFAULT_SHORTCUT_CATALOG);

  const saveWin = matchShortcutEvent(
    bindings,
    { key: 's', ctrlKey: true },
    { platform: 'windows' },
  );
  assert.equal(saveWin?.commandId, 'project.save');

  const saveMac = matchShortcutEvent(
    bindings,
    { key: 's', metaKey: true },
    { platform: 'mac' },
  );
  assert.equal(saveMac?.commandId, 'project.save');

  // Repeat blocked on split (allowRepeat=false), allowed on undo (allowRepeat=true)
  const repeatSplit = matchShortcutEvent(bindings, { key: 'c', repeat: true });
  assert.equal(repeatSplit, null);

  const repeatUndo = matchShortcutEvent(
    bindings,
    { key: 'z', ctrlKey: true, repeat: true },
    { platform: 'windows' },
  );
  assert.equal(repeatUndo?.commandId, 'edit.undo');

  // Scope filtering respects global commands while filtering inactive scopes
  const scopedMiss = matchShortcutEvent(
    bindings,
    { key: 'c' },
    { activeScopes: ['playback'] },
  );
  assert.equal(scopedMiss, null);

  const scopedGlobalHit = matchShortcutEvent(
    bindings,
    { key: 'z', ctrlKey: true },
    { activeScopes: ['playback'] },
  );
  assert.equal(scopedGlobalHit?.commandId, 'edit.undo');
});
