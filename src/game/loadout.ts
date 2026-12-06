/**
 * Arts loadout (#25). The keyboard is full, so the six art keys (5–0) are
 * slots: each holds one art from the pool below, chosen in the Constellation's
 * Loadout tab (or the Training Grounds picker) and saved with the journey.
 *
 * The slots keep the binding action ids they always had (`zoltraak` … `thunder`
 * are the *slot* actions now), so saved key bindings carry over unchanged and
 * the default loadout reproduces today's keys exactly. Pure data, unit-tested.
 */
import type { SpellId } from './types';

/** Ability categories: spells on 1–4, arts on 5–0, utilities on Q, Shift, R, Alt. */
export type SlotCategory = 'basic' | 'spell' | 'art' | 'utility' | 'ultimate';

export const SLOT_CATEGORY: Record<SpellId, SlotCategory> = {
  bolt: 'basic',
  starfall: 'spell',
  nova: 'spell',
  beam: 'spell',
  mend: 'spell',
  step: 'utility',
  ward: 'utility',
  zoltraak: 'art',
  purple: 'art',
  rasengan: 'art',
  breath: 'art',
  cleave: 'art',
  thunder: 'art',
  moonfang: 'art',
  hundredfold: 'art',
  corona: 'art',
  cannon: 'art',
  dawnbringer: 'art',
  chains: 'art',
  legion: 'art',
  gravity: 'art',
  sanctum: 'ultimate',
  requiem: 'ultimate',
};

export type LoadoutArt = Extract<
  SpellId,
  | 'zoltraak'
  | 'purple'
  | 'rasengan'
  | 'breath'
  | 'cleave'
  | 'thunder'
  | 'moonfang'
  | 'hundredfold'
  | 'corona'
  | 'cannon'
  | 'dawnbringer'
  | 'chains'
  | 'legion'
  | 'gravity'
>;

/** Every art that can sit in a slot, in Constellation order. */
export const LOADOUT_ARTS: readonly LoadoutArt[] = (Object.keys(SLOT_CATEGORY) as SpellId[]).filter(
  (id): id is LoadoutArt => SLOT_CATEGORY[id] === 'art',
);

/** The binding actions of the six art slots (keys 5, 6, 7, 8, 9, 0 by default). */
export const ART_SLOT_ACTIONS = ['zoltraak', 'purple', 'rasengan', 'breath', 'cleave', 'thunder'] as const;
export type ArtSlotAction = (typeof ART_SLOT_ACTIONS)[number];

export const LOADOUT_SIZE = ART_SLOT_ACTIONS.length;

/** Today's bindings exactly: slot n holds the art its action is named after. */
export const DEFAULT_LOADOUT: readonly LoadoutArt[] = ART_SLOT_ACTIONS;

export function isLoadoutArt(id: unknown): id is LoadoutArt {
  return typeof id === 'string' && (LOADOUT_ARTS as readonly string[]).includes(id);
}

/** Slot index of a binding action, or −1 when it is not a slot action. */
export function slotOfAction(action: string): number {
  return (ART_SLOT_ACTIONS as readonly string[]).indexOf(action);
}

/**
 * A valid six-slot loadout from anything (a save, a debug call): unknown ids and
 * duplicates are dropped and the gaps refilled with the defaults not yet used,
 * then with any remaining art.
 */
export function sanitizeLoadout(raw: unknown): LoadoutArt[] {
  const out: (LoadoutArt | null)[] = new Array(LOADOUT_SIZE).fill(null);
  const used = new Set<LoadoutArt>();
  if (Array.isArray(raw)) {
    for (let i = 0; i < LOADOUT_SIZE; i++) {
      const id = raw[i];
      if (isLoadoutArt(id) && !used.has(id)) {
        out[i] = id;
        used.add(id);
      }
    }
  }
  const spare = [...DEFAULT_LOADOUT, ...LOADOUT_ARTS].filter((id, i, all) => all.indexOf(id) === i);
  for (let i = 0; i < LOADOUT_SIZE; i++) {
    if (out[i]) continue;
    const next = spare.find((id) => !used.has(id))!;
    out[i] = next;
    used.add(next);
  }
  return out as LoadoutArt[];
}

/** Put `art` in `slot`; if it already sits elsewhere the two slots swap. */
export function assignArt(loadout: readonly LoadoutArt[], slot: number, art: LoadoutArt): LoadoutArt[] {
  const next = sanitizeLoadout(loadout);
  if (slot < 0 || slot >= LOADOUT_SIZE || !isLoadoutArt(art)) return next;
  const from = next.indexOf(art);
  if (from === slot) return next;
  if (from >= 0) next[from] = next[slot];
  next[slot] = art;
  return next;
}

/** #26: Resonance Ultimates (one equipped, cast with X when the gauge is full). */
export type UltimateId = Extract<SpellId, 'sanctum' | 'requiem'>;
export const ULTIMATES: readonly UltimateId[] = (Object.keys(SLOT_CATEGORY) as SpellId[]).filter(
  (id): id is UltimateId => SLOT_CATEGORY[id] === 'ultimate',
);
export const DEFAULT_ULTIMATE: UltimateId = 'sanctum';

export function isUltimate(id: unknown): id is UltimateId {
  return typeof id === 'string' && (ULTIMATES as readonly string[]).includes(id);
}

export function sanitizeUltimate(raw: unknown): UltimateId {
  return isUltimate(raw) ? raw : DEFAULT_ULTIMATE;
}

/** The slot action that casts `art` in this loadout (null when it is not slotted). */
export function slotActionFor(loadout: readonly LoadoutArt[], art: SpellId): ArtSlotAction | null {
  const slot = loadout.indexOf(art as LoadoutArt);
  return slot >= 0 ? ART_SLOT_ACTIONS[slot] : null;
}
