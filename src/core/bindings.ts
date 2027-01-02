/**
 * Rebindable input actions (#9). The keyboard handler, movement, flight and
 * the hotbar key chips all read this table instead of hard-coded codes.
 *
 * Actions live in contexts; a key may appear once among them. (#107: the Tidal
 * stance and its own set of keys are gone; its forms are skills on the bar.)
 * #69: V is the basic attack. #103: lock-on is the middle mouse button or a
 * double click; a key for it can be bound, none is by default.
 *
 * #228: five skills on Q E R 1 2, the guard on F and the mouse's back button,
 * 3 buffs on 3 4 5, X for the armour later (what each holds is the loadout,
 * `src/game/loadout.ts`); left click attacks as V does; interact G, Ultimate T,
 * Training panel Y, dive N. #64: flight on ` (press again to land); Space in
 * the air is a double jump.
 * Mouse buttons bind as `Mouse3` / `Mouse4`
 * (back / forward); #97: the right button only turns the camera.
 */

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
  | 'viewLock'
  | 'companion'
  | 'ride'
  | 'attack'
  | 'lockOn'
  | 'lookAtMark'
  | 'crosshair'
  | 'ultimate'
  | 'swapBuild'
  | 'sheathe'
  | 'emote'
  | 'dodge'
  | 'skill1'
  | 'skill2'
  | 'skill3'
  | 'skill4'
  | 'skill5'
  | 'skill6'
  | 'skill7'
  | 'guard'
  | 'buff1'
  | 'buff2'
  | 'buff3'
  | 'gear'
  | 'map'
  | 'inventory'
  | 'skills'
  | 'mute'
  | 'training'
  | 'tuning'
  | 'tuningFlip'
  | 'settings'
  | 'stats'
  | 'fullscreen'

export type ActionContext = 'always' | 'field';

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
  group: 'Movement' | 'Combat' | 'Arts' | 'Interface';
  context: ActionContext;
  defaultCode: string;
}

export const ACTIONS: ActionInfo[] = [
  { id: 'moveForward', label: 'Move forward', group: 'Movement', context: 'always', defaultCode: 'KeyW' },
  { id: 'moveBack', label: 'Move back', group: 'Movement', context: 'always', defaultCode: 'KeyS' },
  { id: 'moveLeft', label: 'Move left', group: 'Movement', context: 'always', defaultCode: 'KeyA' },
  { id: 'moveRight', label: 'Move right', group: 'Movement', context: 'always', defaultCode: 'KeyD' },
  { id: 'jump', label: 'Jump · hold to glide · rise in flight', group: 'Movement', context: 'always', defaultCode: 'Space' },
  { id: 'dash', label: 'Evade', group: 'Movement', context: 'always', defaultCode: 'ShiftLeft' },
  { id: 'walk', label: 'Walk (hold)', group: 'Movement', context: 'always', defaultCode: 'ControlLeft' },
  { id: 'flight', label: 'Take flight / land', group: 'Movement', context: 'field', defaultCode: 'KeyO' },
  { id: 'descend', label: 'Dive in flight (Ctrl too)', group: 'Movement', context: 'always', defaultCode: 'KeyN' },
  { id: 'interact', label: 'Interact', group: 'Movement', context: 'field', defaultCode: 'KeyG' },
  // #148: feed an animal; near a companion, follow or wait at home.
  { id: 'companion', label: 'Feed an animal · companion: follow or go home', group: 'Movement', context: 'field', defaultCode: 'KeyJ' },
  // #239: call the horse and get on; again to get off.
  { id: 'ride', label: 'Ride: call your horse · get off', group: 'Movement', context: 'field', defaultCode: 'KeyM' },
  // #69: the basic attack (towards the cursor, or at the locked target); held, it keeps attacking.
  { id: 'attack', label: 'Attack (also left click; hold to keep attacking)', group: 'Combat', context: 'always', defaultCode: 'KeyV' },
  // #15 action verbs. #103: the mouse locks on; no key does unless the player binds one.
  { id: 'lockOn', label: 'Mark an enemy · next (also middle mouse)', group: 'Combat', context: 'always', defaultCode: '' },
  // #178: the camera is free; this turns it to the mark once.
  { id: 'viewLock', label: 'Lock the view behind you (also middle mouse, with no enemy there)', group: 'Movement', context: 'field', defaultCode: '' },
  { id: 'lookAtMark', label: 'Look at the marked enemy', group: 'Combat', context: 'field', defaultCode: 'KeyZ' },
  // #305: by itself in a fight, always, or off; only in the Training Grounds so far.
  { id: 'crosshair', label: 'Crosshair: auto · always · off (Training Grounds)', group: 'Combat', context: 'field', defaultCode: 'KeyC' },
  { id: 'dodge', label: 'Evade (second key)', group: 'Combat', context: 'always', defaultCode: 'AltLeft' },
  { id: 'ultimate', label: 'Ultimate (full Resonance)', group: 'Combat', context: 'field', defaultCode: 'KeyT' },
  { id: 'swapBuild', label: 'Swap build (out of combat)', group: 'Combat', context: 'field', defaultCode: 'KeyH' },
  { id: 'sheathe', label: 'Draw / sheathe the weapon', group: 'Combat', context: 'field', defaultCode: 'KeyL' },
  { id: 'skill1', label: 'Skill slot 1', group: 'Arts', context: 'field', defaultCode: 'KeyQ' },
  { id: 'skill2', label: 'Skill slot 2', group: 'Arts', context: 'field', defaultCode: 'KeyE' },
  { id: 'skill3', label: 'Skill slot 3', group: 'Arts', context: 'field', defaultCode: 'KeyR' },
  { id: 'skill4', label: 'Skill slot 4', group: 'Arts', context: 'field', defaultCode: 'Digit1' },
  { id: 'skill5', label: 'Skill slot 5', group: 'Arts', context: 'field', defaultCode: 'Digit2' },
  { id: 'skill6', label: 'Armour skill (later)', group: 'Arts', context: 'field', defaultCode: 'KeyX' },
  { id: 'skill7', label: 'Guard', group: 'Arts', context: 'field', defaultCode: 'KeyF' },
  // #228: the same guard on a mouse with side buttons.
  { id: 'guard', label: 'Guard (second key)', group: 'Arts', context: 'field', defaultCode: 'Mouse3' },
  { id: 'buff1', label: 'Buff slot 1', group: 'Arts', context: 'field', defaultCode: 'Digit3' },
  { id: 'buff2', label: 'Buff slot 2', group: 'Arts', context: 'field', defaultCode: 'Digit4' },
  { id: 'buff3', label: 'Buff slot 3', group: 'Arts', context: 'field', defaultCode: 'Digit5' },
  // #137: M mutes, so the map takes O.
  { id: 'map', label: 'World map (also a click on the minimap)', group: 'Interface', context: 'field', defaultCode: 'Backquote' },
  { id: 'gear', label: 'Reliquary', group: 'Interface', context: 'field', defaultCode: 'KeyI' },
  { id: 'inventory', label: 'Backpack', group: 'Interface', context: 'field', defaultCode: 'KeyB' },
  { id: 'skills', label: 'Constellation', group: 'Interface', context: 'field', defaultCode: 'KeyK' },
  { id: 'emote', label: 'Emotes: gestures and moods (hold or tap)', group: 'Interface', context: 'field', defaultCode: 'KeyU' },
  { id: 'mute', label: 'Mute', group: 'Interface', context: 'field', defaultCode: '' },
  { id: 'training', label: 'Training panel', group: 'Interface', context: 'field', defaultCode: 'KeyY' },
  // #306.
  { id: 'tuning', label: 'Tuning hub (Training Grounds)', group: 'Interface', context: 'field', defaultCode: 'F8' },
  { id: 'tuningFlip', label: 'Tuning hub: flip between set A and B', group: 'Interface', context: 'field', defaultCode: 'F7' },
  { id: 'settings', label: 'Settings', group: 'Interface', context: 'field', defaultCode: 'F10' },
  { id: 'stats', label: 'Stats window: fps and more', group: 'Interface', context: 'field', defaultCode: 'F3' },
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

/** Mouse buttons that can be bound (back, forward). Left and middle stay hard-wired; #97: right only turns the camera. */
export const MOUSE_BINDABLE = new Set([3, 4]);

/** The binding code for a pointer button. */
export function mouseCode(button: number): string {
  return `Mouse${button}`;
}

/**
 * Defaults that moved after #57, by the settings version that moved them
 * (#63 → v4, #64 → v5, #137 → v9). A saved binding still on the old default moves to the
 * new one; a key the player chose stays.
 */
const MOVED_DEFAULTS: Array<[version: number, action: ActionId, from: string, to: string]> = [
  [5, 'flight', 'KeyH', 'KeyO'],
  // #137: backtick opens the map; flight takes the map's old key.
  [9, 'flight', 'Backquote', 'KeyO'],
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

/** #228 (settings v12): what sat on these defaults moved, all at once. */
const COMFORT_MOVES: Partial<Record<ActionId, [from: string, to: string]>> = {
  skill4: ['KeyF', 'Digit1'],
  skill5: ['KeyZ', 'Digit2'],
  skill7: ['KeyC', 'KeyF'],
  buff1: ['Digit1', 'Digit3'],
  buff2: ['Digit2', 'Digit4'],
  buff3: ['Digit3', 'Digit5'],
  lookAtMark: ['Digit4', 'KeyZ'],
};

/**
 * #228: saved bindings (v3 to v11) on the new layout, before anything else reads them.
 * A key the player chose stays, and keeps what a moved action would have taken.
 */
export function migrateComfortKeys(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object') return raw;
  const saved = raw as Record<string, unknown>;
  const out = { ...saved };
  const moved = ACTIONS.filter(({ id }) => saved[id] !== undefined && saved[id] === COMFORT_MOVES[id]?.[0]).map(({ id }) => id);
  const taken = new Set(ACTIONS.filter(({ id }) => !moved.includes(id)).map(({ id }) => saved[id]));
  const wanted = new Set(moved.map((id) => COMFORT_MOVES[id]![1]));
  for (const id of moved) {
    const to = COMFORT_MOVES[id]![1];
    const code = taken.has(to) ? (['KeyC', ...SPARE_CODES].find((spare) => !taken.has(spare) && !wanted.has(spare)) ?? to) : to;
    out[id] = code;
    taken.add(code);
  }
  return out;
}

/** Where a new action goes when its default key is taken. */
const SPARE_CODES = ['KeyH', 'KeyJ', 'KeyO', 'KeyN', 'KeyL', 'KeyY', 'F6', 'F7', 'F8'];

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
  private held = new Map<ActionId, string[]>();
  private parsed = new Map<ActionId, ParsedBinding[]>();
  private bound = new Set<string>();

  constructor(bindings: Record<ActionId, string>) {
    this.update(bindings);
  }

  update(bindings: Record<ActionId, string>): void {
    this.field.clear();
    this.held.clear();
    this.parsed.clear();
    this.bound.clear();
    for (const action of ACTIONS) {
      const code = bindings[action.id];
      const all = [code, ...(ALTERNATES[action.id] ?? [])].filter(Boolean);
      this.held.set(action.id, all);
      this.parsed.set(action.id, all.map(parseBinding));
      for (const binding of all) this.bound.add(parseBinding(binding).code);
      if (code) this.field.set(code, action.id);
      for (const alt of ALTERNATES[action.id] ?? []) this.field.set(alt, action.id);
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
