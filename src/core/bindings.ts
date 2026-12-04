/**
 * Rebindable input actions (#9). The keyboard handler, movement, flight and
 * the hotbar key chips all read this table instead of hard-coded codes.
 *
 * Actions live in contexts. A key may appear once per context; the Tidal
 * stance deliberately reuses the number row, so `tidal` actions only conflict
 * with each other and with the always-on actions (movement, jump, dash).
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
  | 'ward'
  | 'starfall'
  | 'nova'
  | 'beam'
  | 'mend'
  | 'zoltraak'
  | 'purple'
  | 'rasengan'
  | 'breath'
  | 'cleave'
  | 'thunder'
  | 'gear'
  | 'skills'
  | 'mute'
  | 'training'
  | 'settings'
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
  | 'tidal10';

export type ActionContext = 'always' | 'field' | 'tidal';

export interface ActionInfo {
  id: ActionId;
  label: string;
  group: 'Movement' | 'Arts' | 'Tidal forms' | 'Interface';
  context: ActionContext;
  defaultCode: string;
}

const TIDAL_LABELS = TIDAL_FORMS.map((form) => form.shortName);
const TIDAL_DEFAULTS = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit9', 'Digit0', 'Minus', 'Equal'];

export const ACTIONS: ActionInfo[] = [
  { id: 'moveForward', label: 'Move forward', group: 'Movement', context: 'always', defaultCode: 'KeyW' },
  { id: 'moveBack', label: 'Move back', group: 'Movement', context: 'always', defaultCode: 'KeyS' },
  { id: 'moveLeft', label: 'Move left', group: 'Movement', context: 'always', defaultCode: 'KeyA' },
  { id: 'moveRight', label: 'Move right', group: 'Movement', context: 'always', defaultCode: 'KeyD' },
  { id: 'jump', label: 'Jump · rise in flight', group: 'Movement', context: 'always', defaultCode: 'Space' },
  { id: 'dash', label: 'Dash · hold to sprint', group: 'Movement', context: 'always', defaultCode: 'ShiftLeft' },
  { id: 'walk', label: 'Walk (hold)', group: 'Movement', context: 'always', defaultCode: 'ControlLeft' },
  { id: 'flight', label: 'Take flight / land', group: 'Movement', context: 'field', defaultCode: 'KeyF' },
  { id: 'descend', label: 'Dive in flight', group: 'Movement', context: 'always', defaultCode: 'KeyC' },
  { id: 'interact', label: 'Interact', group: 'Movement', context: 'field', defaultCode: 'KeyE' },
  { id: 'starfall', label: 'Starfall', group: 'Arts', context: 'field', defaultCode: 'Digit1' },
  { id: 'nova', label: 'Frost Nova', group: 'Arts', context: 'field', defaultCode: 'Digit2' },
  { id: 'beam', label: 'Solar Lance', group: 'Arts', context: 'field', defaultCode: 'Digit3' },
  { id: 'mend', label: 'Dawnmend', group: 'Arts', context: 'field', defaultCode: 'Digit4' },
  { id: 'zoltraak', label: 'Zoltraak (hold)', group: 'Arts', context: 'field', defaultCode: 'Digit5' },
  { id: 'purple', label: 'Hollow Purple', group: 'Arts', context: 'field', defaultCode: 'Digit6' },
  { id: 'rasengan', label: 'Rasengan (hold)', group: 'Arts', context: 'field', defaultCode: 'Digit7' },
  { id: 'breath', label: 'Tidal Breathing', group: 'Arts', context: 'field', defaultCode: 'Digit8' },
  { id: 'cleave', label: 'Cleave', group: 'Arts', context: 'field', defaultCode: 'Digit9' },
  { id: 'thunder', label: 'Thunderclap (hold)', group: 'Arts', context: 'field', defaultCode: 'Digit0' },
  { id: 'ward', label: 'Aegis Ward', group: 'Arts', context: 'field', defaultCode: 'KeyQ' },
  ...TIDAL_LABELS.map(
    (label, index): ActionInfo => ({
      id: `tidal${index}` as ActionId,
      label,
      group: 'Tidal forms',
      context: 'tidal',
      defaultCode: TIDAL_DEFAULTS[index],
    }),
  ),
  { id: 'gear', label: 'Reliquary', group: 'Interface', context: 'field', defaultCode: 'KeyI' },
  { id: 'skills', label: 'Constellation', group: 'Interface', context: 'field', defaultCode: 'KeyK' },
  { id: 'mute', label: 'Mute', group: 'Interface', context: 'field', defaultCode: 'KeyM' },
  { id: 'training', label: 'Training panel', group: 'Interface', context: 'field', defaultCode: 'KeyT' },
  { id: 'settings', label: 'Settings', group: 'Interface', context: 'field', defaultCode: 'F10' },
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
  walk: ['ControlRight'],
};

/** Keys that can never be bound (they open menus or belong to the browser). */
export const RESERVED_CODES = new Set(['Escape', 'Tab', 'MetaLeft', 'MetaRight', 'F5', 'F11', 'F12']);

export const TIDAL_ACTIONS: ActionId[] = TIDAL_LABELS.map((_, index) => `tidal${index}` as ActionId);

export function sanitizeBindings(raw: unknown): Record<ActionId, string> {
  const out = { ...DEFAULT_BINDINGS };
  if (!raw || typeof raw !== 'object') return out;
  for (const action of ACTIONS) {
    const code = (raw as Record<string, unknown>)[action.id];
    if (typeof code === 'string' && code.length > 0 && code.length < 32 && !RESERVED_CODES.has(code)) {
      out[action.id] = code;
    }
  }
  return out;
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
  for (const other of swapped) next[other] = previous;
  next[action] = code;
  return { bindings: next, swapped };
}

/** Reverse lookup for the keydown handler, per context. */
export class BindingMap {
  private field = new Map<string, ActionId>();
  private tidal = new Map<string, number>();
  private held = new Map<ActionId, string[]>();

  constructor(bindings: Record<ActionId, string>) {
    this.update(bindings);
  }

  update(bindings: Record<ActionId, string>): void {
    this.field.clear();
    this.tidal.clear();
    this.held.clear();
    for (const action of ACTIONS) {
      const code = bindings[action.id];
      this.held.set(action.id, [code, ...(ALTERNATES[action.id] ?? [])]);
      if (action.context === 'tidal') {
        this.tidal.set(code, Number(action.id.slice(5)));
      } else {
        this.field.set(code, action.id);
        for (const alt of ALTERNATES[action.id] ?? []) this.field.set(alt, action.id);
      }
    }
  }

  action(code: string): ActionId | undefined {
    return this.field.get(code);
  }

  tidalForm(code: string): number | undefined {
    return this.tidal.get(code);
  }

  codes(action: ActionId): readonly string[] {
    return this.held.get(action) ?? [];
  }

  isHeld(keys: ReadonlySet<string>, action: ActionId): boolean {
    for (const code of this.codes(action)) if (keys.has(code)) return true;
    return false;
  }
}

/** Short label for a key chip (`Digit1` → `1`, `KeyG` → `G`). */
export function keyLabel(code: string): string {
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
