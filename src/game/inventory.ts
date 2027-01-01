/**
 * The backpack (#58): one ordered list of bag entries, pure and testable.
 *
 * A gear entry is one relic (never stacks); a consumable entry is a stack of
 * up to `maxStack`. Each entry takes one of `BAG_CAPACITY` grid slots. Quest
 * keepsakes (the kindled Halo Stones) are derived from the journey state and
 * never take a slot. Saved as `bag` (save v8); older saves carry `inventory`
 * (gear only, ≤ 12) and migrate through `bagFromLegacy`.
 */
import { ITEM_SLOTS, RARITY_META, SLOT_META, itemScore } from './content';
import { FAMILY, isArmourWeight, isSchool, isWeaponFamily } from './builds';
import type { Item, ItemSlot, Rarity, SavedBagEntry } from './types';

export type { SavedBagEntry };

export const BAG_CAPACITY = 30;

/** #148: what animals eat. */
export type FoodId = 'fish' | 'meat' | 'apple';
/** #236: what is found in the world and wanted at a market. */
export type FindId = 'glass' | 'shell' | 'mooncap';
/** #285: brought along for somebody. */
export type PresentId = 'wine' | 'ale' | 'roast' | 'starore' | 'posy';
/** #284: what Caldrath cooks, bakes and grows. */
export type MealId = 'honeybread' | 'tart' | 'cake' | 'tea' | 'stew' | 'skewer' | 'cider' | 'cheese' | 'pear' | 'orange' | 'smokedfish';
export type ConsumableId = 'draught' | FoodId | FindId | MealId | PresentId;

export interface ConsumableMeta {
  id: ConsumableId;
  name: string;
  rarity: Rarity;
  maxStack: number;
  /** Fractions of max HP / Focus restored on use. */
  heal: number;
  focus: number;
  icon: string;
  flavor: string;
  /** For animals, and whose favourite it is. */
  food?: string;
  /** For the market, and where it is found. */
  find?: string;
}

export const CONSUMABLES: Record<ConsumableId, ConsumableMeta> = {
  draught: {
    id: 'draught',
    name: 'Sunwell Draught',
    rarity: 'rare',
    maxStack: 5,
    heal: 0.4,
    focus: 0.4,
    icon: 'i-draught',
    flavor: 'Well water left an hour in the last light. It tastes of warm stone.',
  },
  fish: { id: 'fish', name: 'Lake Fish', rarity: 'common', maxStack: 5, heal: 0, focus: 0, icon: 'i-fish', food: 'Cats and foxes', flavor: 'Fresh from Glasswater this morning. Someone small has already noticed.' },
  meat: { id: 'meat', name: 'Smoked Ham', rarity: 'common', maxStack: 5, heal: 0, focus: 0, icon: 'i-meat', food: 'Dogs and wolves', flavor: 'Smoked over maple for three days. It can be smelled across a snowfield.' },
  apple: { id: 'apple', name: 'Red Apple', rarity: 'common', maxStack: 5, heal: 0, focus: 0, icon: 'i-apple', food: 'Horses', flavor: 'The orchard behind the inn grows them this red every autumn.' },
  glass: { id: 'glass', name: 'Hollow Glass', rarity: 'common', maxStack: 20, heal: 0, focus: 0, icon: 'i-glass', find: 'Left behind by the Hollow', flavor: 'What is left when a Hollow comes apart. Hold it to the light and it is only glass again.' },
  shell: { id: 'shell', name: 'Sunshell', rarity: 'common', maxStack: 20, heal: 0, focus: 0, icon: 'i-shell', find: 'On beaches, near the water', flavor: 'It keeps the warmth of the beach for an hour after dark.' },
  mooncap: { id: 'mooncap', name: 'Mooncap', rarity: 'common', maxStack: 20, heal: 0, focus: 0, icon: 'i-mooncap', find: 'Between the old trees of Whisperwood', flavor: 'It glows a little brighter when nobody looks at it.' },
  honeybread: { id: 'honeybread', name: 'Honey Bread', rarity: 'common', maxStack: 5, heal: 0.15, focus: 0, icon: 'i-bread', flavor: 'Warm, with a crust that crackles. A certain king would do a great deal for it.' },
  tart: { id: 'tart', name: 'Berry Tart', rarity: 'common', maxStack: 5, heal: 0.1, focus: 0.1, icon: 'i-tart', flavor: 'It stains the fingers. Nobody has ever minded.' },
  cake: { id: 'cake', name: 'Blossom Cake', rarity: 'common', maxStack: 5, heal: 0.08, focus: 0.16, icon: 'i-cake', flavor: 'Layers as thin as petals, pink as the trees by the moat.' },
  tea: { id: 'tea', name: 'Dragon Tea', rarity: 'common', maxStack: 5, heal: 0, focus: 0.22, icon: 'i-tea', flavor: 'Smoky, a little sweet. Its steam curls the way she sleeps.' },
  stew: { id: 'stew', name: 'Watchman’s Stew', rarity: 'common', maxStack: 5, heal: 0.28, focus: 0.08, icon: 'i-stew', flavor: 'It has been on the fire since the first watch. So has the spoon.' },
  skewer: { id: 'skewer', name: 'Festival Skewer', rarity: 'common', maxStack: 5, heal: 0.2, focus: 0, icon: 'i-skewer', flavor: 'Best eaten walking, shouting for somebody on a horse.' },
  cider: { id: 'cider', name: 'Hill Cider', rarity: 'common', maxStack: 5, heal: 0, focus: 0.18, icon: 'i-cider', flavor: 'Pressed from windfalls, cool as the cellar. No knight on duty may have it.' },
  cheese: { id: 'cheese', name: 'Ring Cheese', rarity: 'common', maxStack: 5, heal: 0.12, focus: 0, icon: 'i-cheese', flavor: 'As round as the city, and nearly as old.' },
  pear: { id: 'pear', name: 'Golden Pear', rarity: 'common', maxStack: 5, heal: 0.06, focus: 0.04, icon: 'i-pear', flavor: 'It drips. Lean forward.' },
  orange: { id: 'orange', name: 'Sun Orange', rarity: 'common', maxStack: 5, heal: 0.04, focus: 0.06, icon: 'i-orange', flavor: 'It smells of a warmer country, and of the ship that brought it.' },
  smokedfish: { id: 'smokedfish', name: 'Smoked Herring', rarity: 'common', maxStack: 5, heal: 0.16, focus: 0, icon: 'i-fish', flavor: 'Hung over beech for a night. Every cat on the quay knows the hour.' },
  wine: { id: 'wine', name: 'South Slope Red', rarity: 'common', maxStack: 5, heal: 0, focus: 0.2, icon: 'i-wine', flavor: 'From the old vines under the wall. Too good to drink alone; somebody would be glad of it.' },
  ale: { id: 'ale', name: 'Black Ale', rarity: 'common', maxStack: 5, heal: 0.06, focus: 0.12, icon: 'i-ale', flavor: 'Out of the back cellar, in a jug with a lid. Nobody carries one home without running.' },
  roast: { id: 'roast', name: 'Feast Roast', rarity: 'common', maxStack: 5, heal: 0.3, focus: 0, icon: 'i-roast', flavor: 'Crackling on top, wrapped in cloth. It feeds two, or one smith.' },
  starore: { id: 'starore', name: 'Star Iron', rarity: 'rare', maxStack: 5, heal: 0, focus: 0, icon: 'i-ore', flavor: 'It fell out of the sky long ago and still hums a little. Only one smith would know what to do with it.' },
  posy: { id: 'posy', name: 'Little Posy', rarity: 'common', maxStack: 5, heal: 0, focus: 0.12, icon: 'i-posy', flavor: 'Violets, one sunflower, a ribbon in the crown’s crimson. Breathe in.' },
};

export type BagEntry =
  | { uid: string; kind: 'gear'; item: Item }
  | { uid: string; kind: 'consumable'; id: ConsumableId; count: number };

let stackSeq = 0;
function stackUid(): string {
  stackSeq += 1;
  return `stack-${stackSeq}`;
}

export function gearEntry(item: Item): BagEntry {
  return { uid: item.id, kind: 'gear', item };
}

export function isConsumableId(value: unknown): value is ConsumableId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(CONSUMABLES, value);
}

export function entryRarity(entry: BagEntry): Rarity {
  return entry.kind === 'gear' ? entry.item.rarity : CONSUMABLES[entry.id].rarity;
}

export function entryName(entry: BagEntry): string {
  return entry.kind === 'gear' ? entry.item.name : CONSUMABLES[entry.id].name;
}

export function entryCount(entry: BagEntry): number {
  return entry.kind === 'gear' ? 1 : entry.count;
}

/** Add one relic; false when every slot is taken. */
export function addGear(bag: BagEntry[], item: Item, capacity = BAG_CAPACITY): boolean {
  if (bag.length >= capacity) return false;
  bag.push(gearEntry(item));
  return true;
}

/**
 * Add `count` of a consumable: top up existing stacks first, then open new
 * slots. Returns how many went in and how many did not fit.
 */
export function addStack(
  bag: BagEntry[],
  id: ConsumableId,
  count: number,
  capacity = BAG_CAPACITY,
): { added: number; overflow: number } {
  const max = CONSUMABLES[id].maxStack;
  let left = Math.max(0, Math.floor(count));
  const start = left;
  for (const entry of bag) {
    if (left <= 0) break;
    if (entry.kind !== 'consumable' || entry.id !== id || entry.count >= max) continue;
    const take = Math.min(max - entry.count, left);
    entry.count += take;
    left -= take;
  }
  while (left > 0 && bag.length < capacity) {
    const take = Math.min(max, left);
    bag.push({ uid: stackUid(), kind: 'consumable', id, count: take });
    left -= take;
  }
  return { added: start - left, overflow: left };
}

/** How many of a consumable the bag holds. */
export function countOf(bag: readonly BagEntry[], id: ConsumableId): number {
  return bag.reduce((n, e) => n + (e.kind === 'consumable' && e.id === id ? e.count : 0), 0);
}

/** Take `count` of a consumable out, smallest stacks first; false (and nothing taken) if there are fewer. */
export function takeMany(bag: BagEntry[], id: ConsumableId, count: number): boolean {
  if (countOf(bag, id) < count) return false;
  const stacks = bag.filter((e): e is Extract<BagEntry, { kind: 'consumable' }> => e.kind === 'consumable' && e.id === id).sort((a, b) => a.count - b.count);
  let left = count;
  for (const stack of stacks) {
    const take = Math.min(left, stack.count);
    stack.count -= take;
    left -= take;
    if (stack.count <= 0) removeEntry(bag, stack.uid);
  }
  return true;
}

/** Would `count` more of a consumable fit? */
export function stackRoom(bag: readonly BagEntry[], id: ConsumableId, capacity = BAG_CAPACITY): number {
  const max = CONSUMABLES[id].maxStack;
  let room = (capacity - bag.length) * max;
  for (const entry of bag) if (entry.kind === 'consumable' && entry.id === id) room += max - entry.count;
  return Math.max(0, room);
}

export function findEntry(bag: readonly BagEntry[], uid: string): BagEntry | undefined {
  return bag.find((entry) => entry.uid === uid);
}

/** Remove a whole entry (a relic or a full stack). */
export function removeEntry(bag: BagEntry[], uid: string): BagEntry | null {
  const index = bag.findIndex((entry) => entry.uid === uid);
  if (index < 0) return null;
  return bag.splice(index, 1)[0];
}

/** Take one from a stack (the slot empties at zero); false if not a stack. */
export function takeOne(bag: BagEntry[], uid: string): boolean {
  const index = bag.findIndex((entry) => entry.uid === uid);
  if (index < 0) return false;
  const entry = bag[index];
  if (entry.kind !== 'consumable' || entry.count <= 0) return false;
  entry.count -= 1;
  if (entry.count <= 0) bag.splice(index, 1);
  return true;
}

const RARITY_RANK: Record<Rarity, number> = { common: 0, rare: 1, epic: 2, legendary: 3 };

/**
 * Sort in place: relics first (weapon, off-hand, raiment, circlet, relic; rarer and
 * stronger first), then consumables with partial stacks merged.
 */
export function sortBag(bag: BagEntry[]): void {
  const merged: BagEntry[] = [];
  const totals = new Map<ConsumableId, number>();
  for (const entry of bag) {
    if (entry.kind === 'gear') merged.push(entry);
    else totals.set(entry.id, (totals.get(entry.id) ?? 0) + entry.count);
  }
  merged.sort((a, b) => {
    if (a.kind !== 'gear' || b.kind !== 'gear') return 0;
    const slot = SLOT_META[a.item.slot].order - SLOT_META[b.item.slot].order;
    if (slot) return slot;
    const rarity = RARITY_RANK[b.item.rarity] - RARITY_RANK[a.item.rarity];
    if (rarity) return rarity;
    const score = itemScore(b.item) - itemScore(a.item);
    if (score) return score;
    return a.item.name.localeCompare(b.item.name);
  });
  // Keep the existing stack uids where possible so a selection survives a sort.
  const stacks = bag.filter((entry): entry is Extract<BagEntry, { kind: 'consumable' }> => entry.kind === 'consumable');
  for (const id of Object.keys(CONSUMABLES) as ConsumableId[]) {
    let total = totals.get(id) ?? 0;
    const max = CONSUMABLES[id].maxStack;
    const reuse = stacks.filter((entry) => entry.id === id);
    while (total > 0) {
      const count = Math.min(max, total);
      const prior = reuse.shift();
      merged.push({ uid: prior?.uid ?? stackUid(), kind: 'consumable', id, count });
      total -= count;
    }
  }
  bag.length = 0;
  for (const entry of merged) bag.push(entry);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function sanitizeItem(raw: unknown): Item | null {
  if (!raw || typeof raw !== 'object') return null;
  // #80: before save v10 the weapon slot was `staff`, and only held staves.
  const legacy = (raw as { slot?: unknown }).slot === 'staff';
  const item = (legacy ? { ...(raw as object), slot: 'weapon', family: 'staff' } : raw) as Partial<Item>;
  if (typeof item.id !== 'string' || typeof item.name !== 'string') return null;
  if (!ITEM_SLOTS.includes(item.slot as ItemSlot)) return null;
  if (!Object.prototype.hasOwnProperty.call(RARITY_META, item.rarity as string)) return null;
  const out: Item = {
    id: item.id,
    name: item.name,
    slot: item.slot as ItemSlot,
    rarity: item.rarity as Item['rarity'],
    level: isFiniteNumber(item.level) ? item.level : 1,
    power: isFiniteNumber(item.power) ? item.power : 0,
    hp: isFiniteNumber(item.hp) ? item.hp : 0,
    mana: isFiniteNumber(item.mana) ? item.mana : 0,
    crit: isFiniteNumber(item.crit) ? item.crit : 0,
    haste: isFiniteNumber(item.haste) ? item.haste : 0,
    move: isFiniteNumber(item.move) ? item.move : 0,
    flavor: typeof item.flavor === 'string' ? item.flavor : '',
  };
  if (out.slot === 'weapon') {
    out.family = isWeaponFamily(item.family) && item.family !== 'runehands' ? item.family : 'staff';
    out.hands = FAMILY[out.family].hands;
    if (isFiniteNumber(item.mastery)) out.mastery = item.mastery;
  }
  if (Array.isArray(item.schools)) out.schools = item.schools.filter(isSchool);
  if (isArmourWeight(item.weight)) out.weight = item.weight;
  if (item.flies === true && out.slot === 'charm') out.flies = true;
  return out;
}

/** Rebuild a bag from saved entries: drops junk, duplicate relic ids and overflow. */
export function sanitizeBag(raw: unknown, capacity = BAG_CAPACITY): BagEntry[] {
  const bag: BagEntry[] = [];
  if (!Array.isArray(raw)) return bag;
  const seen = new Set<string>();
  for (const value of raw) {
    if (bag.length >= capacity) break;
    if (!value || typeof value !== 'object') continue;
    const entry = value as Partial<SavedBagEntry> & { item?: unknown; id?: unknown; count?: unknown };
    if (entry.kind === 'gear') {
      const item = sanitizeItem(entry.item);
      if (!item || seen.has(item.id)) continue;
      seen.add(item.id);
      bag.push(gearEntry(item));
    } else if (entry.kind === 'consumable' && isConsumableId(entry.id) && isFiniteNumber(entry.count)) {
      const count = Math.min(CONSUMABLES[entry.id].maxStack, Math.floor(entry.count));
      if (count > 0) bag.push({ uid: stackUid(), kind: 'consumable', id: entry.id, count });
    }
  }
  return bag;
}

/** v1–v7 kept a gear-only `inventory` (≤ 12 relics). */
export function bagFromLegacy(inventory: unknown): SavedBagEntry[] {
  if (!Array.isArray(inventory)) return [];
  const out: SavedBagEntry[] = [];
  for (const raw of inventory) {
    const item = sanitizeItem(raw);
    if (item) out.push({ kind: 'gear', item });
  }
  return out.slice(0, BAG_CAPACITY);
}

export function serializeBag(bag: readonly BagEntry[]): SavedBagEntry[] {
  return bag.map((entry) =>
    entry.kind === 'gear' ? { kind: 'gear', item: { ...entry.item } } : { kind: 'consumable', id: entry.id, count: entry.count },
  );
}
