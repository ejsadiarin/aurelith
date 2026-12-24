/**
 * Taming (#148), the rules: who eats what, how often it must be fed before it
 * trusts you, and what is kept of a tamed one. Pure. Where it stands and walks
 * is `src/world/creatures/brain.ts` (`Beast.master`).
 */
import type { CreatureKind } from '../world/creatures/Creatures';
import type { FoodId } from './inventory';

export type TameKind = 'cat' | 'dog' | 'fox' | 'horse' | 'wolf';
export type Order = 'follow' | 'home';

export const TAMING: Record<TameKind, { food: FoodId; meals: number; names: readonly string[] }> = {
  cat: { food: 'fish', meals: 1, names: ['Miso', 'Tama', 'Pip', 'Sesame'] },
  dog: { food: 'meat', meals: 1, names: ['Hachi', 'Kuma', 'Biscuit'] },
  fox: { food: 'fish', meals: 2, names: ['Ember', 'Inari', 'Maple', 'Rusty'] },
  horse: { food: 'apple', meals: 2, names: ['Aurora', 'Juniper', 'Cinder', 'Willow'] },
  wolf: { food: 'meat', meals: 3, names: ['Fenrir', 'Ash', 'Yuki', 'Storm'] },
};
export const isTameKind = (kind: CreatureKind | string): kind is TameKind => Object.prototype.hasOwnProperty.call(TAMING, kind);

/** Few enough to know them all, and to walk with. */
export const MOST = 8;
export const MOST_BESIDE = 3;
export const NAME_LENGTH = 16;

export interface Companion {
  /** Which animal of the world it was: its group and number there. */
  group: string;
  index: number;
  kind: TameKind;
  name: string;
  order: Order;
}

/** A name none of the others has. */
export function nameFor(kind: TameKind, taken: readonly Companion[]): string {
  const free = TAMING[kind].names.filter((n) => !taken.some((c) => c.name === n));
  return free[0] ?? `${TAMING[kind].names[0]} ${taken.length + 1}`;
}

export function cleanName(raw: unknown, or: string): string {
  if (typeof raw !== 'string') return or;
  const name = raw.replace(/\s+/g, ' ').trim().slice(0, NAME_LENGTH);
  return name || or;
}

export function sanitizeCompanions(raw: unknown): Companion[] {
  if (!Array.isArray(raw)) return [];
  const out: Companion[] = [];
  for (const v of raw as Array<Partial<Companion> | null>) {
    if (!v || typeof v.group !== 'string' || !Number.isInteger(v.index) || typeof v.kind !== 'string' || !isTameKind(v.kind)) continue;
    if (out.length >= MOST || out.some((c) => c.group === v.group && c.index === v.index)) continue;
    const beside = out.filter((c) => c.order === 'follow').length;
    out.push({ group: v.group, index: v.index!, kind: v.kind, name: cleanName(v.name, nameFor(v.kind, out)), order: v.order === 'follow' && beside < MOST_BESIDE ? 'follow' : 'home' });
  }
  return out;
}
