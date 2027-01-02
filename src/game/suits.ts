/**
 * Suits of armour as gear (#295): which there are, what the smith asks for them, and what a pilgrim does with theirs. Pure.
 * They will make one stronger against the Hollow, never between heroes. How much is the owner's to say, so no suit has a number yet.
 */
export const SUIT_IDS = ['grey', 'plume', 'sash', 'horns', 'black'] as const;
export type SuitId = (typeof SUIT_IDS)[number];

export interface Suit {
  name: string;
  line: string;
  /** Sunpence. */
  price: number;
}

export const SUITS: Readonly<Record<SuitId, Suit>> = {
  grey: { name: 'Plain harness of Caldrath', line: 'Grey plate over mail, the white dragon on the breast.', price: 180 },
  plume: { name: 'Blue plume harness', line: 'Steel with gold rims, a blue plume and tabard.', price: 340 },
  sash: { name: 'Half-cape dragon harness', line: 'Black steel, white dragons, a half cape and a red sash.', price: 520 },
  horns: { name: 'Horned dragon harness', line: 'Dark steel, white dragons on the shoulders, a skirt of scales.', price: 720 },
  black: { name: 'The king’s old black harness', line: 'Black and gold, winged shoulders, a dark red cape. Darius wore it for years.', price: 960 },
};

/** A pilgrim's armour (save v25). `shown`: false wears it under the clothes; it counts all the same. */
export interface Harness {
  owned: SuitId[];
  worn: SuitId | null;
  helmet: boolean;
  shown: boolean;
}

export const noHarness = (): Harness => ({ owned: [], worn: null, helmet: true, shown: true });
export const isSuit = (id: unknown): id is SuitId => SUIT_IDS.some((s) => s === id);

export function readHarness(raw: unknown): Harness {
  const h = (raw && typeof raw === 'object' ? raw : {}) as Partial<Harness>;
  const owned = SUIT_IDS.filter((id) => Array.isArray(h.owned) && h.owned.includes(id));
  return { owned, worn: owned.find((id) => id === h.worn) ?? null, helmet: h.helmet !== false, shown: h.shown !== false };
}

/** What is to be seen on them; null: their clothes. */
export const suitSeen = (h: Harness): SuitId | null => (h.shown ? h.worn : null);

/** Put one on that is theirs, or (null) take it off. What was put on is seen, whatever was hidden before. */
export function putOn(h: Harness, id: SuitId | null): boolean {
  if (id !== null && !h.owned.includes(id)) return false;
  if (id !== null && id !== h.worn) h.shown = true;
  h.worn = id;
  return true;
}
