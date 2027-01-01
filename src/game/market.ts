/**
 * The market (#236), the rules: what things are worth, what lies on the
 * shelves, and which finds are taken in trade. Pure and seeded; the purse is
 * saved. Food for animals is a gift and never sold, so it cannot be bought back.
 */
import { withSeed } from '../core/rng';
import { createItem, isArmouryItem, itemScore } from './content';
import { addGear, addStack, BAG_CAPACITY, CONSUMABLES, countOf, findEntry, removeEntry, stackRoom, takeMany, type BagEntry, type ConsumableId, type FindId } from './inventory';
import { STORES, type StoreId } from './stores';
import { type Harness, isSuit, putOn, type SuitId, SUITS } from './suits';
import type { Item, ItemSlot, Rarity, SavedPurse } from './types';

/** What everybody has in their pocket on the first day, and an older save finds there. */
export const FIRST_PENCE = 20;
export const MOST_PENCE = 99_999;
/** The shelves are filled again after this much play (seconds). */
export const RESTOCK = 1200;
/** A relic is bought back for this share of its price. */
const BACK = 0.25;
const WORTH: Record<Rarity, number> = { common: 0.9, rare: 1.3, epic: 2, legendary: 3.4 };

/** What a stack costs a piece, and what is paid for one; 0 is neither sold nor bought. */
export const PRICE: Record<ConsumableId, { buy: number; sell: number }> = {
  draught: { buy: 12, sell: 3 },
  fish: { buy: 0, sell: 0 },
  meat: { buy: 0, sell: 0 },
  apple: { buy: 0, sell: 0 },
  glass: { buy: 0, sell: 2 },
  shell: { buy: 0, sell: 3 },
  mooncap: { buy: 0, sell: 4 },
  // Meals are eaten, not traded.
  honeybread: { buy: 4, sell: 0 },
  tart: { buy: 5, sell: 0 },
  cake: { buy: 6, sell: 0 },
  tea: { buy: 5, sell: 0 },
  stew: { buy: 8, sell: 0 },
  skewer: { buy: 5, sell: 0 },
  cider: { buy: 4, sell: 0 },
  cheese: { buy: 3, sell: 0 },
  pear: { buy: 2, sell: 0 },
  orange: { buy: 2, sell: 0 },
  smokedfish: { buy: 4, sell: 0 },
  posy: { buy: 3, sell: 0 },
  wine: { buy: 14, sell: 0 },
  ale: { buy: 6, sell: 0 },
  roast: { buy: 12, sell: 0 },
  starore: { buy: 60, sell: 12 },
};

export const relicPrice = (item: Item): number => Math.max(4, Math.round(itemScore(item) * WORTH[item.rarity]));
export const relicOffer = (item: Item): number => (isArmouryItem(item) || item.flies ? 0 : Math.max(1, Math.floor(relicPrice(item) * BACK)));

/** One relic, or one piece of a stack. */
export const offerFor = (entry: BagEntry): number => (entry.kind === 'gear' ? relicOffer(entry.item) : PRICE[entry.id].sell);

export interface Trade {
  id: string;
  who: string;
  line: string;
  give: ReadonlyArray<{ id: FindId; count: number }>;
  get: { pence: number } | { id: ConsumableId; count: number } | { relic: Rarity };
  /** Once per filling of the shelves. */
  once?: boolean;
}

export const TRADES: readonly Trade[] = [
  { id: 'glass', who: 'Corin, the smith', line: 'It melts clean. I can use every splinter.', give: [{ id: 'glass', count: 5 }], get: { pence: 16 } },
  { id: 'mooncaps', who: 'Wren, the gardener', line: 'Two of these in well water, and an hour of sun.', give: [{ id: 'mooncap', count: 3 }], get: { id: 'draught', count: 2 } },
  { id: 'heirloom', who: 'Oswin, the old traveller', line: 'I carried it for thirty years. Bring me the sea and the wood, and it is yours.', give: [{ id: 'shell', count: 6 }, { id: 'mooncap', count: 4 }, { id: 'glass', count: 6 }], get: { relic: 'epic' }, once: true },
];

export const turnAt = (playTime: number): number => Math.floor(Math.max(0, playTime) / RESTOCK);

const seeded = (turn: number, i: number, level: number, minRarity: Rarity, slot?: ItemSlot): Item => ({
  ...withSeed(0x9e37 + turn * 7919 + i * 104729, () => createItem({ level, minRarity, slot })),
  id: `market-${turn}-${i}`,
});

/** The relics on the shelves: the same however often one looks, others after the next filling. */
export function relicsAt(turn: number, level: number, store: StoreId | null = null): Item[] {
  const shelf = store && STORES[store].relics;
  if (store) {
    const own = 40 + Object.keys(STORES).indexOf(store) * 10;
    return Array.from({ length: shelf?.many ?? 0 }, (_, i) => seeded(turn, own + i, level, i === shelf!.many - 1 ? shelf!.best : 'common', shelf!.slots[i % shelf!.slots.length]));
  }
  return [seeded(turn, 0, level, 'common', 'weapon'), seeded(turn, 1, level, 'common'), seeded(turn, 2, level, 'common'), seeded(turn, 3, level, 'rare')];
}

export interface Pocket {
  bag: BagEntry[];
  level: number;
  playTime: number;
  purse: SavedPurse;
}

export type Refusal = 'money' | 'room' | 'things' | 'gone';

/** What is gone from the shelves belongs to one filling only. */
export function freshen(p: Pocket): void {
  const turn = turnAt(p.playTime);
  if (p.purse.turn !== turn) p.purse = { pence: p.purse.pence, turn, gone: [] };
}

export const shelves = (p: Pocket, store: StoreId | null = null): Item[] => relicsAt(turnAt(p.playTime), p.level, store).filter((item) => p.purse.turn !== turnAt(p.playTime) || !p.purse.gone.includes(item.id));

const earn = (p: Pocket, pence: number): void => {
  p.purse.pence = Math.min(MOST_PENCE, p.purse.pence + pence);
};

export function buyRelic(p: Pocket, id: string, store: StoreId | null = null): Item | Refusal {
  freshen(p);
  const item = shelves(p, store).find((i) => i.id === id);
  if (!item) return 'gone';
  if (p.purse.pence < relicPrice(item)) return 'money';
  if (!addGear(p.bag, item)) return 'room';
  p.purse.pence -= relicPrice(item);
  p.purse.gone.push(id);
  return item;
}

export function buyStack(p: Pocket, id: ConsumableId): true | Refusal {
  const { buy } = PRICE[id];
  if (!buy) return 'gone';
  if (p.purse.pence < buy) return 'money';
  if (stackRoom(p.bag, id) < 1) return 'room';
  addStack(p.bag, id, 1);
  p.purse.pence -= buy;
  return true;
}

/** A suit of armour (#295): made to measure, so it takes no room in the backpack. Whoever wears none yet walks out in it. */
export function buySuit(p: Pick<Pocket, 'purse'> & { harness: Harness }, id: string): SuitId | Refusal {
  if (!isSuit(id) || p.harness.owned.includes(id)) return 'gone';
  if (p.purse.pence < SUITS[id].price) return 'money';
  p.purse.pence -= SUITS[id].price;
  p.harness.owned.push(id);
  if (!p.harness.worn) putOn(p.harness, id);
  return id;
}

/** Eaten at the table (#284): paid, and gone at once; what it is worth is the hero's to take. */
export function serve(p: Pocket, id: ConsumableId): true | Refusal {
  const { buy } = PRICE[id];
  if (!buy) return 'gone';
  if (p.purse.pence < buy) return 'money';
  p.purse.pence -= buy;
  return true;
}

/** Sell a relic, or `all` or one of a stack; what was paid, 0 if nobody wants it. */
export function sell(p: Pocket, uid: string, all = false): number {
  const entry = findEntry(p.bag, uid);
  const each = entry ? offerFor(entry) : 0;
  if (!entry || !each) return 0;
  const count = entry.kind === 'gear' ? 1 : all ? entry.count : 1;
  if (entry.kind === 'gear' || count === entry.count) removeEntry(p.bag, uid);
  else entry.count -= count;
  earn(p, each * count);
  return each * count;
}

export function refusalOf(p: Pocket, trade: Trade): Refusal | null {
  if (trade.once && p.purse.turn === turnAt(p.playTime) && p.purse.gone.includes(trade.id)) return 'gone';
  if (trade.give.some((g) => countOf(p.bag, g.id) < g.count)) return 'things';
  // Tried on a copy: what is handed over may free the slot that is needed.
  const after = p.bag.map((e) => ({ ...e }));
  for (const g of trade.give) takeMany(after, g.id, g.count);
  if ('relic' in trade.get) return after.length < BAG_CAPACITY ? null : 'room';
  if ('id' in trade.get) return stackRoom(after, trade.get.id) >= trade.get.count ? null : 'room';
  return null;
}

/** Hand the things over; the relic if it was for one. */
export function barter(p: Pocket, id: string): { relic?: Item } | Refusal {
  freshen(p);
  const trade = TRADES.find((t) => t.id === id);
  if (!trade) return 'gone';
  const no = refusalOf(p, trade);
  if (no) return no;
  for (const g of trade.give) takeMany(p.bag, g.id, g.count);
  if (trade.once) p.purse.gone.push(trade.id);
  if ('pence' in trade.get) earn(p, trade.get.pence);
  else if ('id' in trade.get) addStack(p.bag, trade.get.id, trade.get.count);
  else {
    const relic = { ...seeded(p.purse.turn, 9, p.level, trade.get.relic), id: `trade-${p.purse.turn}-${trade.id}` };
    addGear(p.bag, relic);
    return { relic };
  }
  return {};
}

export const nameOfGain = (get: Trade['get']): string => ('pence' in get ? `${get.pence} sunpence` : 'id' in get ? `${CONSUMABLES[get.id].name}${get.count > 1 ? ` ×${get.count}` : ''}` : 'An heirloom of his');

/** What a Hollow leaves: sunpence it once carried, splinters of glass, and in the stone ones now and then star iron (#285). `roll` 0…1. */
export function spoils(kind: string, elite: boolean, roll: number): { pence: number; glass: number; ore?: number } {
  if (kind === 'warden') return { pence: 80, glass: 6, ore: 1 };
  if (kind === 'golem') return { pence: 9, glass: 3, ...(roll < 0.35 && { ore: 1 }) };
  if (elite) return { pence: 6, glass: 2 };
  return { pence: 1 + Math.floor(roll * 3), glass: roll < 0.4 ? 1 : 0 };
}

export function sanitizePurse(raw: unknown): SavedPurse {
  const p = (raw && typeof raw === 'object' ? raw : {}) as Partial<SavedPurse>;
  const whole = (v: unknown, or: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : or);
  return { pence: Math.min(MOST_PENCE, whole(p.pence, FIRST_PENCE)), turn: whole(p.turn, 0), gone: Array.isArray(p.gone) ? p.gone.filter((g): g is string => typeof g === 'string').slice(0, 80) : [] };
}
