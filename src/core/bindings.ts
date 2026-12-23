/**
 * Rebindable input actions (#9). The keyboard handler, movement, flight and
 * the hotbar key chips all read this table instead of hard-coded codes.
 *
 * Actions live in contexts. A key may appear once per context; the Tidal
 * stance deliberately reuses the skill and buff keys (#63: Q E R F Z X C, then
 * 1 2 3 4; 5 releases the stance; Parry keeps its bar key and the form it
 * displaces is on 6), so `tidal` actions only conflict with each
 * other and with the always-on actions (movement, jump, dash, dodge, attack,
 * lock-on).
 * #69: V is the basic attack. #103: lock-on is the middle mouse button or a
 * double click; a key for it can be bound, none is by default.
 *
 * #57: 7 skill slots on Q E R F Z X C and 3 buff slots on 1 2 3 (what each
 * holds is the loadout, `src/game/loadout.ts`); interact G, Ultimate T,
 * Training panel Y, dive N. #64: flight on ` (press again to land); Space in
 * the air is a double jump.
 * Mouse buttons bind as `Mouse3` / `Mouse4`
 * (back / forward); #97: the right button only turns the camera.
 */
import { TIDAL_FORMS } from '../game/content';

export type ActionId =
  | 'moveForward'
  | 'moveBack'
  | 'moveLeft'
  | 'moveRight'
  | 'jump'
  | 'dash'
  | 'walk'
  | 'flight'
  | 'descend'
  | 'interact'
  | 'attack'
  | 'lockOn'
  | 'ultimate'
  | 'swapBuild'
  | 'sheathe'
  | 'dodge'
  | 'skill1'
  | 'skill2'
  | 'skill3'
  | 'skill4'
  | 'skill5'
  | 'skill6'
  | 'skill7'
  | 'buff1'
  | 'buff2'
  | 'buff3'
  | 'gear'
  | 'inventory'
  | 'skills'
  | 'mute'
  | 'training'
  | 'settings'
  | 'fullscreen'
  | 'tidal0'
  | 'tidal1'
  | 'tidal2'
  | 'tidal3'
  | 'tidal4'
  | 'tidal5'
  | 'tidal6'
  | 'tidal7'
  | 'tidal8'
  | 'tidal9'
  | 'tidal10'
  | 'tidalSpare'
  | 'tidalRelease';

export type ActionContext = 'always' | 'field' | 'tidal';

/**
 * A binding is a `KeyboardEvent.code`, optionally with Ctrl/Alt modifiers as a
 * chord (#32): `KeyG`, `Ctrl+Digit1`, `Alt+KeyQ`, `Ctrl+Alt+KeyE`.
 */
export interface ParsedBinding {
  code: string;
  ctrl: boolean;
  alt: boolean;
}

/** Physical modifier keys: bound alone (Ctrl walks) they are never chords. */
export const MODIFIER_CODES = new Set(['ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'ShiftLeft', 'ShiftRight', 'MetaLeft', 'MetaRight']);

export function parseBinding(binding: string): ParsedBinding {
  let rest = binding;
  let ctrl = false;
  let alt = false;
  for (;;) {
    if (rest.startsWith('Ctrl+')) {
      ctrl = true;
      rest = rest.slice(5);
    } else if (rest.startsWith('Alt+')) {
      alt = true;
      rest = rest.slice(4);
    } else break;
  }
  return { code: rest, ctrl, alt };
}

/** The binding string a keydown would produce (modifier keys alone stay bare). */
export function chordOf(event: { code: string; ctrlKey: boolean; altKey: boolean }): string {
  if (MODIFIER_CODES.has(event.code)) return event.code;
  return `${event.ctrlKey ? 'Ctrl+' : ''}${event.altKey ? 'Alt+' : ''}${event.code}`;
}

export interface ActionInfo {
  id: ActionId;
  label: string;
  group: 'Movement' | 'Combat' | 'Arts' | 'Tidal forms' | 'Interface';
  context: ActionContext;
  defaultCode: string;
}

const TIDAL_LABELS = TIDAL_FORMS.map((form) => form.shortName);
const TIDAL_DEFAULTS = ['KeyQ', 'KeyE', 'KeyR', 'KeyF', 'KeyZ', 'KeyX', 'KeyC', 'Digit1', 'Digit2', 'Digit3', 'Digit4'];

export const ACTIONS: ActionInfo[] = [
  { id: 'moveForward', label: 'Move forward', group: 'Movement', context: 'always', defaultCode: 'KeyW' },
  { id: 'moveBack', label: 'Move back', group: 'Movement', context: 'always', defaultCode: 'KeyS' },
  { id: 'moveLeft', label: 'Move left', group: 'Movement', context: 'always', defaultCode: 'KeyA' },
  { id: 'moveRight', label: 'Move right', group: 'Movement', context: 'always', defaultCode: 'KeyD' },
  { id: 'jump', label: 'Jump · rise in flight', group: 'Movement', context: 'always', defaultCode: 'Space' },
  { id: 'dash', label: 'Evade · hold to sprint', group: 'Movement', context: 'always', defaultCode: 'ShiftLeft' },
  { id: 'walk', label: 'Walk (hold)', group: 'Movement', context: 'always', defaultCode: 'ControlLeft' },
  { id: 'flight', label: 'Take flight / land', group: 'Movement', context: 'field', defaultCode: 'Backquote' },
  { id: 'descend', label: 'Dive in flight (Ctrl too)', group: 'Movement', context: 'always', defaultCode: 'KeyN' },
  { id: 'interact', label: 'Interact', group: 'Movement', context: 'field', defaultCode: 'KeyG' },
  // #69: the basic attack (towards the cursor, or at the locked target); held, it keeps attacking.
  { id: 'attack', label: 'Attack (hold to keep attacking)', group: 'Combat', context: 'always', defaultCode: 'KeyV' },
  // #15 action verbs. #103: the mouse locks on; no key does unless the player binds one.
  { id: 'lockOn', label: 'Lock on · cycle (also middle mouse, double click)', group: 'Combat', context: 'always', defaultCode: '' },
  { id: 'dodge', label: 'Evade (second key)', group: 'Combat', context: 'always', defaultCode: 'AltLeft' },
  { id: 'ultimate', label: 'Ultimate (full Resonance)', group: 'Combat', context: 'field', defaultCode: 'KeyT' },
  { id: 'swapBuild', label: 'Swap build (out of combat)', group: 'Combat', context: 'field', defaultCode: 'KeyH' },
  { id: 'sheathe', label: 'Draw / sheathe (out of combat)', group: 'Combat', context: 'field', defaultCode: 'KeyL' },
  { id: 'skill1', label: 'Skill slot 1', group: 'Arts', context: 'field', defaultCode: 'KeyQ' },
  { id: 'skill2', label: 'Skill slot 2', group: 'Arts', context: 'field', defaultCode: 'KeyE' },
  { id: 'skill3', label: 'Skill slot 3', group: 'Arts', context: 'field', defaultCode: 'KeyR' },
  { id: 'skill4', label: 'Skill slot 4', group: 'Arts', context: 'field', defaultCode: 'KeyF' },
  { id: 'skill5', label: 'Skill slot 5', group: 'Arts', context: 'field', defaultCode: 'KeyZ' },
  { id: 'skill6', label: 'Skill slot 6', group: 'Arts', context: 'field', defaultCode: 'KeyX' },
  { id: 'skill7', label: 'Skill slot 7', group: 'Arts', context: 'field', defaultCode: 'KeyC' },
  { id: 'buff1', label: 'Buff slot 1', group: 'Arts', context: 'field', defaultCode: 'Digit1' },
  { id: 'buff2', label: 'Buff slot 2', group: 'Arts', context: 'field', defaultCode: 'Digit2' },
  { id: 'buff3', label: 'Buff slot 3', group: 'Arts', context: 'field', defaultCode: 'Digit3' },
  ...TIDAL_LABELS.map(
    (label, index): ActionInfo => ({
      id: `tidal${index}` as ActionId,
      label,
      group: 'Tidal forms',
      context: 'tidal',
      defaultCode: TIDAL_DEFAULTS[index],
    }),
  ),
  { id: 'tidalSpare', label: 'The form on Parry\'s key', group: 'Tidal forms', context: 'tidal', defaultCode: 'Digit6' },
  { id: 'tidalRelease', label: 'Release the stance', group: 'Tidal forms', context: 'tidal', defaultCode: 'Digit5' },
  { id: 'gear', label: 'Reliquary', group: 'Interface', context: 'field', defaultCode: 'KeyI' },
  { id: 'inventory', label: 'Backpack', group: 'Interface', context: 'field', defaultCode: 'KeyB' },
  { id: 'skills', label: 'Constellation', group: 'Interface', context: 'field', defaultCode: 'KeyK' },
  { id: 'mute', label: 'Mute', group: 'Interface', context: 'field', defaultCode: 'KeyM' },
  { id: 'training', label: 'Training panel', group: 'Interface', context: 'field', defaultCode: 'KeyY' },
  { id: 'settings', label: 'Settings', group: 'Interface', context: 'field', defaultCode: 'F10' },
  { id: 'fullscreen', label: 'Immersive fullscreen', group: 'Interface', context: 'field', defaultCode: 'F9' },
];

export const ACTION_INFO: Record<ActionId, ActionInfo> = Object.fromEntries(
  ACTIONS.map((action) => [action.id, action]),
) as Record<ActionId, ActionInfo>;

export const DEFAULT_BINDINGS: Record<ActionId, string> = Object.fromEntries(
  ACTIONS.map((action) => [action.id, action.defaultCode]),
) as Record<ActionId, string>;

/** Hard-wired alternates that always work alongside the binding. */
export const ALTERNATES: Partial<Record<ActionId, string[]>> = {
  moveForward: ['ArrowUp'],
  moveBack: ['ArrowDown'],
  moveLeft: ['ArrowLeft'],
  moveRight: ['ArrowRight'],
  dash: ['ShiftRight'],
  dodge: ['AltRight'],
  walk: ['ControlRight'],
};

/** Keys that can never be bound (they open menus or belong to the browser). */
export const RESERVED_CODES = new Set(['Escape', 'Tab', 'MetaLeft', 'MetaRight', 'F5', 'F11', 'F12']);

export const TIDAL_ACTIONS: ActionId[] = TIDAL_LABELS.map((_, index) => `tidal${index}` as ActionId);

/** Mouse buttons that can be bound (back, forward). Left and middle stay hard-wired; #97: right only turns the camera. */
export const MOUSE_BINDABLE = new Set([3, 4]);

/** The binding code for a pointer button. */
export function mouseCode(button: number): string {
  return `Mouse${button}`;
}

/** `BindingMap.tidalForm` result for the stance-release key. */
export const TIDAL_RELEASE = -1;

/** `BindingMap.tidalForm` result for the key that casts whatever Parry's own key displaced (#101 round). */
export const TIDAL_SPARE = -2;

/**
 * Defaults that moved after #57, by the settings version that moved them
 * (#63 → v4, #64 → v5). A saved binding still on the old default moves to the
 * new one; a key the player chose stays.
 */
const MOVED_DEFAULTS: Array<[version: number, action: ActionId, from: string, to: string]> = [
  [4, 'tidal7', 'Digit5', 'Digit1'],
  [4, 'tidal8', 'Digit6', 'Digit2'],
  [4, 'tidal9', 'Digit7', 'Digit3'],
  [4, 'tidal10', 'Digit8', 'Digit4'],
  [5, 'flight', 'KeyH', 'Backquote'],
];

/** Settings saved at `version` (≥ 3) → today's bindings. Clashes swap, so nothing is bound twice. */
export function migrateMovedBindings(raw: unknown, version: number): Record<ActionId, string> {
  let out = readBindings(raw);
  for (const [since, id, from, to] of MOVED_DEFAULTS) {
    if (version < since && out[id] === from) out = rebind(out, id, to).bindings;
  }
  return placeNewActions(out, raw);
}

/** Parry's default key in each settings version: right button (#63, v4), 4 before it, R before #57. */
const PARRY_DEFAULTS = ['Mouse2', 'Digit4', 'KeyR'];

/**
 * #97 (settings v7): Parry is a skill on the bar, not an action of its own.
 * `bindings` is the saved set already brought up to date, `raw` the saved one.
 * Whatever sat on the right button moves off it (to the old parry key, which it
 * had swapped with, else its default). `dropped` is a parry key the player had
 * chosen, to be explained once.
 */
export function migrateParryKey(bindings: Record<ActionId, string>, raw: unknown, version: number): { bindings: Record<ActionId, string>; dropped: string } {
  const saved = raw && typeof raw === 'object' ? (raw as Record<string, unknown>).parry : undefined;
  const custom = typeof saved === 'string' && (version >= 4 ? saved !== 'Mouse2' : !PARRY_DEFAULTS.includes(saved));
  const out = { ...bindings };
  for (const action of ACTIONS) {
    const was = raw && typeof raw === 'object' ? (raw as Record<string, unknown>)[action.id] : undefined;
    if (was !== 'Mouse2') continue;
    const free = [custom ? saved : '', action.defaultCode, ...SPARE_CODES].find(
      (code): code is string => typeof code === 'string' && code !== '' && validBinding(code) && findConflicts(out, action.id, code).length === 0,
    );
    out[action.id] = free ?? action.defaultCode;
  }
  return { bindings: out, dropped: custom ? (saved as string) : '' };
}

/** Where a new action goes when its default key is taken. */
const SPARE_CODES = ['KeyH', 'KeyJ', 'KeyO', 'KeyU', 'KeyN', 'KeyL', 'KeyY', 'F6', 'F7', 'F8'];

export function sanitizeBindings(raw: unknown): Record<ActionId, string> {
  return placeNewActions(readBindings(raw), raw);
}

function readBindings(raw: unknown): Record<ActionId, string> {
  const out = { ...DEFAULT_BINDINGS };
  if (!raw || typeof raw !== 'object') return out;
  for (const action of ACTIONS) {
    const code = (raw as Record<string, unknown>)[action.id];
    // A reserved key (lock-on's old Tab) falls back to the default.
    if (typeof code === 'string' && code.length > 0 && code.length < 40 && (code === action.defaultCode || validBinding(code))) {
      out[action.id] = code;
    }
  }
  return out;
}

/** An action newer than the save never takes a key the player already uses. */
function placeNewActions(out: Record<ActionId, string>, raw: unknown): Record<ActionId, string> {
  if (!raw || typeof raw !== 'object') return out;
  for (const action of ACTIONS) {
    if (typeof (raw as Record<string, unknown>)[action.id] === 'string') continue;
    if (findConflicts(out, action.id, out[action.id]).length === 0) continue;
    const spare = SPARE_CODES.find((code) => findConflicts(out, action.id, code).length === 0);
    if (spare) out[action.id] = spare;
  }
  return out;
}

/**
 * #69 (settings v6): V becomes the basic attack and lock-on leaves it (#103: for
 * no key). A lock-on key the player chose stays. When the player put something else on
 * V, that stays and the attack takes the first free spare key.
 */
export function migrateAttackKey(bindings: Record<ActionId, string>, raw: unknown): Record<ActionId, string> {
  if (!raw || typeof raw !== 'object') return bindings;
  const saved = raw as Record<string, unknown>;
  if (typeof saved.attack === 'string') return bindings;
  const out = { ...bindings };
  if (typeof saved.lockOn !== 'string' || saved.lockOn === 'KeyV') out.lockOn = '';
  const free = (code: string): boolean => findConflicts(out, 'attack', code).length === 0;
  out.attack = ['KeyV', ...SPARE_CODES].find(free) ?? out.attack;
  return out;
}

/**
 * #57: the #9–#26 layout's defaults for the actions that moved or were
 * replaced, and where each old action's key goes now (old art and spell
 * actions → the slot that holds that art in the default loadout).
 */
const LEGACY_DEFAULTS: Record<string, string> = {
  lockOn: 'KeyV', flight: 'KeyF', descend: 'KeyC', interact: 'KeyE', ultimate: 'KeyX', training: 'KeyT',
  starfall: 'Digit1', nova: 'Digit2', beam: 'Digit3', mend: 'Digit4',
  zoltraak: 'Digit5', purple: 'Digit6', rasengan: 'Digit7', breath: 'Digit8', cleave: 'Digit9', thunder: 'Digit0', ward: 'KeyQ',
  tidal0: 'Digit1', tidal1: 'Digit2', tidal2: 'Digit3', tidal3: 'Digit4', tidal4: 'Digit5', tidal5: 'Digit6', tidal6: 'Digit7', tidal7: 'Digit9', tidal8: 'Digit0', tidal9: 'Minus', tidal10: 'Equal',
};
const LEGACY_TARGET: Record<string, ActionId> = {
  starfall: 'skill1', zoltraak: 'skill2', purple: 'skill3', rasengan: 'skill4', cleave: 'skill5', thunder: 'skill6', nova: 'skill7',
  ward: 'buff1', mend: 'buff2', breath: 'buff3',
};

/**
 * #57: bindings saved under the old layout. Keys the player chose themselves
 * (anything but the old default) carry over onto the action that now does
 * the same job; clashes with the new defaults swap (`rebind`), so nothing is
 * left bound twice or unbound.
 */
export function migrateLegacyBindings(raw: unknown): Record<ActionId, string> {
  let out = { ...DEFAULT_BINDINGS };
  if (!raw || typeof raw !== 'object') return out;
  const saved = raw as Record<string, unknown>;
  for (const [id, code] of Object.entries(saved)) {
    if (typeof code !== 'string' || code.length === 0 || code.length >= 40 || !validBinding(code)) continue;
    const legacyDefault = LEGACY_DEFAULTS[id];
    const target = (LEGACY_TARGET[id] ?? id) as ActionId;
    if (!ACTION_INFO[target]) continue;
    const custom = legacyDefault !== undefined ? code !== legacyDefault : code !== DEFAULT_BINDINGS[target];
    if (!custom) continue;
    out = rebind(out, target, code).bindings;
  }
  return out;
}

function validBinding(binding: string): boolean {
  const { code } = parseBinding(binding);
  // #97: the right button is the camera's.
  return code.length > 0 && code !== 'Mouse2' && !RESERVED_CODES.has(code) && !(binding !== code && MODIFIER_CODES.has(code));
}

function contextsClash(a: ActionContext, b: ActionContext): boolean {
  if (a === 'always' || b === 'always') return true;
  return a === b;
}

/** Actions that would share `code` with `action` in an overlapping context. */
export function findConflicts(
  bindings: Record<ActionId, string>,
  action: ActionId,
  code: string,
): ActionId[] {
  if (code === '') return [];
  const context = ACTION_INFO[action].context;
  return ACTIONS.filter(
    (other) =>
      other.id !== action &&
      bindings[other.id] === code &&
      contextsClash(context, other.context),
  ).map((other) => other.id);
}

/**
 * Bind `action` to `code`. A clashing action takes the previous key of the
 * one being rebound (a swap), so nothing is left unbound.
 */
export function rebind(
  bindings: Record<ActionId, string>,
  action: ActionId,
  code: string,
): { bindings: Record<ActionId, string>; swapped: ActionId[] } {
  const next = { ...bindings };
  const previous = next[action];
  const swapped = findConflicts(next, action, code);
  // No key (or a reserved one) can't be handed on: the other action takes a spare one.
  for (const other of swapped) {
    next[other] = previous === '' || RESERVED_CODES.has(previous) ? (SPARE_CODES.find((spare) => spare !== code && findConflicts(next, other, spare).length === 0) ?? previous) : previous;
  }
  next[action] = code;
  return { bindings: next, swapped };
}

/** Reverse lookup for the keydown handler, per context. */
export class BindingMap {
  private field = new Map<string, ActionId>();
  private tidal = new Map<string, number>();
  private held = new Map<ActionId, string[]>();
  private parsed = new Map<ActionId, ParsedBinding[]>();
  private bound = new Set<string>();

  constructor(bindings: Record<ActionId, string>) {
    this.update(bindings);
  }

  update(bindings: Record<ActionId, string>): void {
    this.field.clear();
    this.tidal.clear();
    this.held.clear();
    this.parsed.clear();
    this.bound.clear();
    for (const action of ACTIONS) {
      const code = bindings[action.id];
      const all = [code, ...(ALTERNATES[action.id] ?? [])].filter(Boolean);
      this.held.set(action.id, all);
      this.parsed.set(action.id, all.map(parseBinding));
      for (const binding of all) this.bound.add(parseBinding(binding).code);
      if (action.id === 'tidalRelease') {
        this.tidal.set(code, TIDAL_RELEASE);
      } else if (action.id === 'tidalSpare') {
        this.tidal.set(code, TIDAL_SPARE);
      } else if (action.context === 'tidal') {
        this.tidal.set(code, Number(action.id.slice(5)));
      } else {
        if (code) this.field.set(code, action.id);
        for (const alt of ALTERNATES[action.id] ?? []) this.field.set(alt, action.id);
      }
    }
  }

  /**
   * The action for a keydown. With Ctrl/Alt held a chord binding wins; a plain
   * binding still fires under a modifier (Ctrl walks while you cast).
   */
  action(code: string, mods?: { ctrlKey: boolean; altKey: boolean }): ActionId | undefined {
    if (mods && (mods.ctrlKey || mods.altKey)) {
      const chord = this.field.get(chordOf({ code, ctrlKey: mods.ctrlKey, altKey: mods.altKey }));
      if (chord) return chord;
    }
    return this.field.get(code);
  }

  tidalForm(code: string, mods?: { ctrlKey: boolean; altKey: boolean }): number | undefined {
    if (mods && (mods.ctrlKey || mods.altKey)) {
      const chord = this.tidal.get(chordOf({ code, ctrlKey: mods.ctrlKey, altKey: mods.altKey }));
      if (chord !== undefined) return chord;
    }
    return this.tidal.get(code);
  }

  /**
   * What a key does in the Tidal stance: a form, `TIDAL_RELEASE`, or undefined
   * (not the stance's key). `parry` is the slot action that holds Parry: its key
   * stays Parry's, and the spare key casts what it would have.
   */
  stanceKey(code: string, parry: ActionId | null, mods?: { ctrlKey: boolean; altKey: boolean }): number | undefined {
    const form = this.tidalForm(code, mods);
    if (parry && this.action(code, mods) === parry) return undefined;
    if (form !== TIDAL_SPARE) return form;
    const displaced = parry ? this.tidal.get(this.held.get(parry)?.[0] ?? '') : undefined;
    return displaced === TIDAL_SPARE ? undefined : displaced;
  }

  /** Does this physical key take part in any binding (chord base included)? */
  isBoundCode(code: string): boolean {
    return this.bound.has(code);
  }

  /** Is `code` the base key of one of the action's bindings (keyup release)? */
  usesCode(action: ActionId, code: string): boolean {
    for (const binding of this.parsed.get(action) ?? []) if (binding.code === code) return true;
    return false;
  }

  codes(action: ActionId): readonly string[] {
    return this.held.get(action) ?? [];
  }

  isHeld(keys: ReadonlySet<string>, action: ActionId): boolean {
    for (const binding of this.parsed.get(action) ?? []) {
      if (!keys.has(binding.code)) continue;
      if (binding.ctrl && !keys.has('ControlLeft') && !keys.has('ControlRight')) continue;
      if (binding.alt && !keys.has('AltLeft') && !keys.has('AltRight')) continue;
      return true;
    }
    return false;
  }
}

/** Short label for a key chip (`Digit1` → `1`, `KeyG` → `G`). */
export function keyLabel(binding: string): string {
  const { code, ctrl, alt } = parseBinding(binding);
  const prefix = `${ctrl ? 'Ctrl+' : ''}${alt ? 'Alt+' : ''}`;
  return prefix + baseKeyLabel(code);
}

function baseKeyLabel(code: string): string {
  if (code === '') return '—';
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Numpad')) return `N${code.slice(6)}`;
  const named: Record<string, string> = {
    Space: 'Space',
    ShiftLeft: 'Shift',
    ShiftRight: 'R-Shift',
    ControlLeft: 'Ctrl',
    ControlRight: 'R-Ctrl',
    AltLeft: 'Alt',
    AltRight: 'R-Alt',
    Minus: '-',
    Equal: '=',
    BracketLeft: '[',
    BracketRight: ']',
    Semicolon: ';',
    Quote: "'",
    Comma: ',',
    Period: '.',
    Slash: '/',
    Backslash: '\\',
    Backquote: '`',
    CapsLock: 'Caps',
    Enter: 'Enter',
    Backspace: 'Bksp',
    ArrowUp: '↑',
    ArrowDown: '↓',
    ArrowLeft: '←',
    ArrowRight: '→',
    Mouse3: 'M4',
    Mouse4: 'M5',
  };
  return named[code] ?? code;
}
