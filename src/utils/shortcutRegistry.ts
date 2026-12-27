/**
 * Zero-dependency NLE keyboard shortcut registry, conflict detector,
 * platform formatter, and custom binding resolver for TDO-CUT.
 */

export type ShortcutPlatform = 'windows' | 'mac' | 'linux';

export type ShortcutScope = 'global' | 'playback' | 'timeline' | 'tools' | 'project';

export interface ShortcutCombo {
  key: string;
  /** Cross-platform primary modifier: Cmd (⌘) on mac, Ctrl on windows/linux. */
  mod?: boolean;
  ctrl?: boolean;
  alt?: boolean;
  shift?: boolean;
  meta?: boolean;
}

export interface ShortcutDefinition {
  commandId: string;
  label: string;
  description: string;
  scope: ShortcutScope;
  defaultCombos: readonly ShortcutCombo[];
  allowRepeat?: boolean;
}

export interface ResolvedShortcutBinding {
  commandId: string;
  label: string;
  description: string;
  scope: ShortcutScope;
  combos: ShortcutCombo[];
  isCustomized: boolean;
  isDisabled: boolean;
  allowRepeat: boolean;
}

export interface ShortcutConflict {
  signature: string;
  formattedCombo: string;
  commandA: string;
  commandB: string;
  scopeA: ShortcutScope;
  scopeB: ShortcutScope;
}

export interface FormatShortcutOptions {
  separator?: string;
  macSymbols?: boolean;
  /** Treat explicit `ctrl: true` as primary `mod` when formatting (default false). */
  treatCtrlAsMod?: boolean;
}

export interface ShortcutKeyEventLike {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  repeat?: boolean;
}

export type ShortcutOverrideMap = Record<
  string,
  ShortcutCombo | string | null | readonly (ShortcutCombo | string)[]
>;

export const DEFAULT_SHORTCUT_CATALOG: readonly ShortcutDefinition[] = [
  {
    commandId: 'playback.toggle',
    label: 'Play / Pause',
    description: 'Toggle timeline transport playback',
    scope: 'playback',
    defaultCombos: [{ key: 'Space' }],
  },
  {
    commandId: 'playback.shuttle_reverse',
    label: 'Step Back 1s (J)',
    description: 'Pause playback and step backward 1 second',
    scope: 'playback',
    defaultCombos: [{ key: 'J' }],
  },
  {
    commandId: 'playback.shuttle_pause',
    label: 'Play / Pause (K)',
    description: 'Toggle playback (or exit source preview)',
    scope: 'playback',
    defaultCombos: [{ key: 'K' }],
  },
  {
    commandId: 'playback.shuttle_forward',
    label: 'Step Forward 1s (L)',
    description: 'Pause playback and step forward 1 second',
    scope: 'playback',
    defaultCombos: [{ key: 'L' }],
  },
  {
    commandId: 'playback.home',
    label: 'Jump to Start (Home)',
    description: 'Move playhead to 0:00 timeline start',
    scope: 'timeline',
    defaultCombos: [{ key: 'Home' }],
  },
  {
    commandId: 'playback.end',
    label: 'Jump to End (End)',
    description: 'Move playhead to end of timeline',
    scope: 'timeline',
    defaultCombos: [{ key: 'End' }],
  },
  {
    commandId: 'tool.split',
    label: 'Razor / Split Tool (B / C)',
    description: 'Toggle razor blade tool to split clips on click',
    scope: 'tools',
    defaultCombos: [{ key: 'B' }, { key: 'C' }],
  },
  {
    commandId: 'tool.select',
    label: 'Select Tool (A)',
    description: 'Switch to standard selection & move pointer tool',
    scope: 'tools',
    defaultCombos: [{ key: 'A' }],
  },
  {
    commandId: 'clip.disable',
    label: 'Enable / Disable Clip (V)',
    description: 'Toggle visibility/playback for selected clip(s)',
    scope: 'timeline',
    defaultCombos: [{ key: 'V' }],
  },
  {
    commandId: 'clip.duplicate',
    label: 'Duplicate Clip (Ctrl+D)',
    description: 'Duplicate selected clip(s) immediately after',
    scope: 'timeline',
    defaultCombos: [{ key: 'D', mod: true }],
  },
  {
    commandId: 'timeline.fit',
    label: 'Fit Timeline to View (Shift+Z)',
    description: 'Zoom timeline so all clips fit within view width',
    scope: 'timeline',
    defaultCombos: [{ key: 'Z', shift: true }],
  },
  {
    commandId: 'timeline.add_marker',
    label: 'Add Marker (M)',
    description: 'Drop a chapter/beat marker at the current playhead',
    scope: 'timeline',
    defaultCombos: [{ key: 'M' }],
  },
  {
    commandId: 'playback.mark_in',
    label: 'Mark In (I)',
    description: 'Set range In point at playhead',
    scope: 'timeline',
    defaultCombos: [{ key: 'I' }],
  },
  {
    commandId: 'playback.mark_out',
    label: 'Mark Out (O)',
    description: 'Set range Out point at playhead',
    scope: 'timeline',
    defaultCombos: [{ key: 'O' }],
  },
  {
    commandId: 'edit.undo',
    label: 'Undo',
    description: 'Revert the last timeline edit',
    scope: 'global',
    defaultCombos: [{ key: 'Z', mod: true }],
    allowRepeat: true,
  },
  {
    commandId: 'edit.redo',
    label: 'Redo',
    description: 'Reapply the last undone timeline edit',
    scope: 'global',
    defaultCombos: [
      { key: 'Y', mod: true },
      { key: 'Z', mod: true, shift: true },
    ],
    allowRepeat: true,
  },
  {
    commandId: 'project.save',
    label: 'Save Project',
    description: 'Persist current project timeline state',
    scope: 'project',
    defaultCombos: [{ key: 'S', mod: true }],
  },
];

const KEY_ALIASES: Record<string, string> = {
  ' ': 'Space',
  space: 'Space',
  spacebar: 'Space',
  esc: 'Escape',
  escape: 'Escape',
  del: 'Delete',
  delete: 'Delete',
  backspace: 'Backspace',
  enter: 'Enter',
  return: 'Enter',
  tab: 'Tab',
  up: 'ArrowUp',
  arrowup: 'ArrowUp',
  down: 'ArrowDown',
  arrowdown: 'ArrowDown',
  left: 'ArrowLeft',
  arrowleft: 'ArrowLeft',
  right: 'ArrowRight',
  arrowright: 'ArrowRight',
};

export function normalizeShortcutKey(rawKey: string): string {
  const trimmed = rawKey.trim();
  if (!trimmed && rawKey === ' ') return 'Space';
  const alias = KEY_ALIASES[trimmed.toLowerCase()];
  if (alias) return alias;
  if (trimmed.length === 1) {
    return trimmed.toUpperCase();
  }
  return trimmed[0].toUpperCase() + trimmed.slice(1);
}

export function normalizeShortcutCombo(combo: ShortcutCombo): ShortcutCombo {
  return {
    key: normalizeShortcutKey(combo.key),
    ...(combo.mod ? { mod: true } : {}),
    ...(combo.ctrl ? { ctrl: true } : {}),
    ...(combo.alt ? { alt: true } : {}),
    ...(combo.shift ? { shift: true } : {}),
    ...(combo.meta ? { meta: true } : {}),
  };
}

export function parseShortcutCombo(comboString: string): ShortcutCombo {
  if (comboString === ' ') {
    return { key: 'Space' };
  }
  const raw = comboString.trim();
  if (!raw) {
    throw new Error('Shortcut combo string cannot be empty');
  }

  const parts = raw
    .split('+')
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length === 0) {
    throw new Error(`Invalid shortcut combo: "${comboString}"`);
  }

  const combo: ShortcutCombo = { key: '' };

  for (let i = 0; i < parts.length; i++) {
    const token = parts[i];
    const lower = token.toLowerCase();
    const isLast = i === parts.length - 1;

    if (!isLast) {
      if (lower === 'mod' || lower === 'cmdorctrl' || lower === 'primary') {
        combo.mod = true;
      } else if (lower === 'ctrl' || lower === 'control' || lower === '⌃') {
        combo.ctrl = true;
      } else if (lower === 'alt' || lower === 'option' || lower === 'opt' || lower === '⌥') {
        combo.alt = true;
      } else if (lower === 'shift' || lower === '⇧') {
        combo.shift = true;
      } else if (
        lower === 'meta' ||
        lower === 'cmd' ||
        lower === 'command' ||
        lower === 'win' ||
        lower === 'super' ||
        lower === '⌘'
      ) {
        combo.meta = true;
      } else {
        throw new Error(`Unknown modifier "${token}" in shortcut "${comboString}"`);
      }
    } else {
      combo.key = normalizeShortcutKey(token);
    }
  }

  if (!combo.key) {
    throw new Error(`Missing key in shortcut "${comboString}"`);
  }

  return normalizeShortcutCombo(combo);
}

function resolveModifiersForPlatform(
  combo: ShortcutCombo,
  platform: ShortcutPlatform,
  treatCtrlAsMod = false,
): { ctrl: boolean; alt: boolean; shift: boolean; meta: boolean } {
  const normalized = normalizeShortcutCombo(combo);
  const effectiveMod = Boolean(normalized.mod || (treatCtrlAsMod && normalized.ctrl));
  const ctrl =
    platform === 'mac'
      ? Boolean(normalized.ctrl && !treatCtrlAsMod)
      : Boolean(normalized.ctrl || effectiveMod);
  const meta =
    platform === 'mac' ? Boolean(normalized.meta || effectiveMod) : Boolean(normalized.meta);

  return {
    ctrl,
    alt: Boolean(normalized.alt),
    shift: Boolean(normalized.shift),
    meta,
  };
}

export function serializeShortcutCombo(
  comboInput: ShortcutCombo | string,
  platform: ShortcutPlatform = 'windows',
): string {
  const combo =
    typeof comboInput === 'string' ? parseShortcutCombo(comboInput) : normalizeShortcutCombo(comboInput);
  const mods = resolveModifiersForPlatform(combo, platform);

  const tokens: string[] = [];
  if (mods.ctrl) tokens.push('ctrl');
  if (mods.alt) tokens.push('alt');
  if (mods.shift) tokens.push('shift');
  if (mods.meta) tokens.push('meta');
  tokens.push(combo.key.toLowerCase());
  return tokens.join('+');
}

export function formatShortcutCombo(
  comboInput: ShortcutCombo | string,
  platform: ShortcutPlatform = 'windows',
  options: FormatShortcutOptions = {},
): string {
  const combo =
    typeof comboInput === 'string' ? parseShortcutCombo(comboInput) : normalizeShortcutCombo(comboInput);
  const mods = resolveModifiersForPlatform(combo, platform, options.treatCtrlAsMod ?? false);
  const macSymbols = options.macSymbols ?? true;
  const separator = options.separator ?? (platform === 'mac' && macSymbols ? '' : '+');

  const keyDisplay =
    combo.key === 'Space' && platform === 'mac' && macSymbols ? 'Space' : combo.key;

  const parts: string[] = [];
  if (platform === 'mac') {
    if (mods.ctrl) parts.push(macSymbols ? '⌃' : 'Control');
    if (mods.alt) parts.push(macSymbols ? '⌥' : 'Option');
    if (mods.shift) parts.push(macSymbols ? '⇧' : 'Shift');
    if (mods.meta) parts.push(macSymbols ? '⌘' : 'Cmd');
  } else {
    if (mods.ctrl) parts.push('Ctrl');
    if (mods.alt) parts.push('Alt');
    if (mods.shift) parts.push('Shift');
    if (mods.meta) parts.push(platform === 'windows' ? 'Win' : 'Super');
  }
  parts.push(keyDisplay);

  return parts.join(separator);
}

function scopesCanOverlap(a: ShortcutScope, b: ShortcutScope): boolean {
  return a === 'global' || b === 'global' || a === b;
}

export function detectShortcutConflicts(
  bindings: readonly Pick<ResolvedShortcutBinding, 'commandId' | 'scope' | 'combos' | 'isDisabled'>[],
  platform: ShortcutPlatform = 'windows',
): ShortcutConflict[] {
  const conflicts: ShortcutConflict[] = [];
  const seenPairs = new Set<string>();

  type Entry = {
    commandId: string;
    scope: ShortcutScope;
    signature: string;
    combo: ShortcutCombo;
  };

  const entries: Entry[] = [];
  for (const binding of bindings) {
    if (binding.isDisabled) continue;
    for (const combo of binding.combos) {
      entries.push({
        commandId: binding.commandId,
        scope: binding.scope,
        signature: serializeShortcutCombo(combo, platform),
        combo,
      });
    }
  }

  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      const a = entries[i];
      const b = entries[j];
      if (a.commandId === b.commandId) continue;
      if (a.signature !== b.signature) continue;
      if (!scopesCanOverlap(a.scope, b.scope)) continue;

      const pairKey = [a.commandId, b.commandId].sort().join('::') + '@' + a.signature;
      if (seenPairs.has(pairKey)) continue;
      seenPairs.add(pairKey);

      conflicts.push({
        signature: a.signature,
        formattedCombo: formatShortcutCombo(a.combo, platform),
        commandA: a.commandId,
        commandB: b.commandId,
        scopeA: a.scope,
        scopeB: b.scope,
      });
    }
  }

  return conflicts;
}

export function resolveShortcutBindings(
  catalog: readonly ShortcutDefinition[] = DEFAULT_SHORTCUT_CATALOG,
  customOverrides: ShortcutOverrideMap = {},
): ResolvedShortcutBinding[] {
  return catalog.map((def) => {
    const hasOverride = Object.prototype.hasOwnProperty.call(customOverrides, def.commandId);
    const rawOverride = hasOverride ? customOverrides[def.commandId] : undefined;

    let combos: ShortcutCombo[];
    if (!hasOverride) {
      combos = def.defaultCombos.map((c) => normalizeShortcutCombo(c));
    } else if (rawOverride === null) {
      combos = [];
    } else if (Array.isArray(rawOverride)) {
      combos = rawOverride.map((item) =>
        typeof item === 'string' ? parseShortcutCombo(item) : normalizeShortcutCombo(item),
      );
    } else {
      const single = rawOverride as ShortcutCombo | string;
      combos = [
        typeof single === 'string' ? parseShortcutCombo(single) : normalizeShortcutCombo(single),
      ];
    }

    return {
      commandId: def.commandId,
      label: def.label,
      description: def.description,
      scope: def.scope,
      combos,
      isCustomized: hasOverride,
      isDisabled: combos.length === 0,
      allowRepeat: Boolean(def.allowRepeat),
    };
  });
}

export function matchShortcutEvent(
  bindings: readonly ResolvedShortcutBinding[],
  event: ShortcutKeyEventLike,
  options: { platform?: ShortcutPlatform; activeScopes?: readonly ShortcutScope[] } = {},
): ResolvedShortcutBinding | null {
  const platform = options.platform ?? 'windows';
  const activeScopes = options.activeScopes ? new Set(options.activeScopes) : null;

  const eventSig = serializeShortcutCombo(
    {
      key: event.key,
      ctrl: Boolean(event.ctrlKey),
      alt: Boolean(event.altKey),
      shift: Boolean(event.shiftKey),
      meta: Boolean(event.metaKey),
    },
    platform,
  );

  for (const binding of bindings) {
    if (binding.isDisabled) continue;
    if (event.repeat && !binding.allowRepeat) continue;
    if (activeScopes && binding.scope !== 'global' && !activeScopes.has(binding.scope)) {
      continue;
    }

    for (const combo of binding.combos) {
      if (serializeShortcutCombo(combo, platform) === eventSig) {
        return binding;
      }
    }
  }

  return null;
}
