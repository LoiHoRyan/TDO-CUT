# TDO-CUT Keyboard Shortcuts & Registry

TDO-CUT separates its **Workstation Keyboard Handler** ([src/App.tsx](../src/App.tsx)) from its zero-dependency **Shortcut Registry Engine** ([src/utils/shortcutRegistry.ts](../src/utils/shortcutRegistry.ts)).

## 1. Workstation Shortcuts (`src/App.tsx`)

> On macOS, `Ctrl` bindings accept `Cmd` (`metaKey`). Single-key shortcuts are suppressed while typing inside `input`, `textarea`, or `select` elements; `Ctrl/Cmd+Z`, `Ctrl/Cmd+Y`, and `Ctrl/Cmd+Shift+Z` continue to work on sliders, checkboxes, and spinbuttons.

### Project, History & Workspace

| Shortcut | Action |
| --- | --- |
| `Ctrl/Cmd + Z` | Undo last timeline edit |
| `Ctrl/Cmd + Y` or `Ctrl/Cmd + Shift + Z` | Redo timeline edit |
| `Ctrl/Cmd + N` | Create new project |
| `Ctrl/Cmd + I` | Import media files |
| `Ctrl/Cmd + E` | Open Export Video modal |
| `Ctrl/Cmd + F` | Toggle fullscreen workspace |
| `?` | Toggle Keyboard Shortcuts modal |
| `Escape` | Clear active clip/resource selection and reset inspector |

### Playback & Navigation

| Shortcut | Action |
| --- | --- |
| `Space` or `K` | Play / Pause transport |
| `J` | Step backward 1.0s (pauses playback) |
| `L` | Step forward 1.0s (pauses playback) |
| `ArrowLeft` / `ArrowRight` | Nudge playhead backward/forward 1 frame (`1/30`s) |
| `Shift + ArrowLeft` / `Shift + ArrowRight` | Nudge playhead backward/forward 5 frames (`5/30`s) |
| `[` / `]` | Jump playhead to previous / next timeline marker |
| `I` / `O` | Set Mark In / Mark Out range at playhead |
| `M` | Add timeline marker at playhead |

### Timeline Editing & Tools

| Shortcut | Action |
| --- | --- |
| `A` | Switch to Select pointer tool |
| `B` | Toggle Razor Blade split tool |
| `Ctrl/Cmd + B` | Split selected clip at playhead |
| `Ctrl/Cmd + Shift + B` | Split all tracks at playhead |
| `Shift + B` | Insert Freeze Frame at playhead |
| `Q` / `W` | Trim clip start / end to playhead |
| `V` | Toggle clip disabled state |
| `P` | Toggle magnetic Track 0 packing (`packTrackClipsContiguously`) |
| `N` | Toggle auto-snap edge alignment |
| `Ctrl/Cmd + =` / `Ctrl/Cmd + -` | Zoom timeline in / out |
| `Delete` / `Backspace` | Delete selected clips or media cards |

### Clipboard, Attributes & Grouping

| Shortcut | Action |
| --- | --- |
| `Ctrl/Cmd + C` / `Ctrl/Cmd + X` / `Ctrl/Cmd + V` | Copy / Cut / Paste selected clips |
| `Ctrl/Cmd + Shift + C` / `Ctrl/Cmd + Shift + V` | Copy / Paste clip attributes |
| `Ctrl/Cmd + Shift + S` | Extract audio from selected video clip to Track 1 |
| `Ctrl/Cmd + G` / `Ctrl/Cmd + Shift + G` | Group / Ungroup selected clips |
| `Ctrl/Cmd + A` | Zone-aware Select All (Resource Pool or Timeline) |
| `Alt + K` | Toggle Transform keyframe at playhead |
| `Alt + G` | Toggle Compound Clip state on selection |

---

## 2. Customizable Shortcut Registry (`src/utils/shortcutRegistry.ts`)

`shortcutRegistry.ts` provides pure, cross-platform (`'windows' | 'mac' | 'linux'`) shortcut resolution, formatting, and conflict detection across five scopes: `'global' | 'playback' | 'timeline' | 'tools' | 'project'`.

- **Catalog (`DEFAULT_SHORTCUT_CATALOG`)**: Defines canonical commands (`playback.toggle`, `playback.shuttle_reverse`, `playback.shuttle_pause`, `playback.shuttle_forward`, `tool.split`, `tool.select`, `timeline.add_marker`, `playback.mark_in`, `playback.mark_out`, `edit.undo`, `edit.redo`, `project.save`) using cross-platform `mod` (`Ctrl` on Windows/Linux, `⌘` on macOS).
- **Resolution & Matching**:
  - `resolveShortcutBindings(catalog, customOverrides)`: Merges user overrides (string combo, `ShortcutCombo`, array, or `null` to disable).
  - `detectShortcutConflicts(bindings, platform)`: Flags duplicate serialized combos across overlapping scopes.
  - `matchShortcutEvent(bindings, event, { platform, activeScopes })`: Matches keyboard events respecting `allowRepeat` and `activeScopes`.
  - `parseShortcutCombo()` / `formatShortcutCombo()` / `serializeShortcutCombo()`: Bidirectional combo parsing and platform-aware display formatting.
