/**
 * Caldrath's shops (#284): who sells what. Pure; the rules of buying are `market.ts`, the sheet is `ui/Shop.ts`.
 * A store is found by the piece of the city that stands there (`STORE_AT`).
 */
import type { ConsumableId, MealId } from './inventory';
import { SUIT_IDS, type SuitId } from './suits';
import type { ItemSlot, Rarity } from './types';

export type StoreId = 'cafe' | 'tavern' | 'baker' | 'smith' | 'tailor' | 'jeweller' | 'florist' | 'fruit' | 'bread' | 'cloth' | 'greens' | 'meat' | 'posies' | 'fish' | 'armoury' | 'feast' | 'regalia';

export interface Store {
  name: string;
  /** What the hand is offered before it. */
  label: string;
  /** What the keeper says: another line each time. */
  says: readonly string[];
  goods: readonly ConsumableId[];
  /** Relics on its shelves: of which kind, how many, the least rarity of the last one. */
  relics?: { slots: readonly ItemSlot[]; many: number; best: Rarity };
  /** #295: suits of armour, made to measure. */
  suits?: readonly SuitId[];
  /** Eaten at the table and never carried away. */
  served?: true;
  /** #285: what such a house sells to take along: for somebody at home, or a friend. */
  carry?: readonly ConsumableId[];
}

export const STORES: Readonly<Record<StoreId, Store>> = {
  cafe: { name: 'The Dragon’s Cup', label: 'Order something', says: ['Sit as long as you like. The wisteria does.', 'The steam draws a dragon if you wait for it.', 'The berry tart is still warm. I would not wait.'], goods: ['tea', 'cake', 'tart', 'honeybread'], served: true },
  tavern: { name: 'The Long Table', label: 'Order something', says: ['Stew today. Stew yesterday, too. Nobody complained.', 'Mind the knights at the back, they sing.', 'You look like somebody who has walked far. Sit.'], goods: ['stew', 'skewer', 'cider', 'cheese'], served: true, carry: ['wine', 'ale', 'roast'] },
  baker: { name: 'The baker', label: 'Look at the bread', says: ['The king’s loaves go first. The second batch is better.', 'Hear it crackle? That is how bread says good morning.', 'Honey bread, still warm. One for the road, one for the first corner.'], goods: ['honeybread', 'tart', 'cake'] },
  smith: { name: 'The master smith', label: 'Look at weapons and armour', says: ['Take it in your hand first. A blade tells you soon enough.', 'Folded, quenched, sworn at. In that order.', 'I do not sell to people who only want to look dangerous.'], goods: [], relics: { slots: ['weapon'], many: 5, best: 'rare' }, suits: SUIT_IDS },
  tailor: { name: 'The tailor', label: 'Look at the clothes', says: ['Turn round once. Yes. I know your size.', 'A good coat forgives a bad day.', 'Crimson is taken, that is the crown’s. Anything else is yours.'], goods: [], relics: { slots: ['robe'], many: 4, best: 'rare' } },
  jeweller: { name: 'The jeweller', label: 'Look at the jewels', says: ['Breathe on it. A true one clears at once.', 'This one came over the sea. It misses it, I think.', 'Set in our own gold. The dragon on the clasp costs nothing.'], goods: ['starore'], relics: { slots: ['circlet', 'charm'], many: 5, best: 'epic' } },
  florist: { name: 'The flower shop', label: 'Look at the flowers', says: ['The violet ones open at dusk. Stay and see.', 'For somebody, or for yourself? Both are good reasons.', 'Cut this morning, before the bees were up.'], goods: ['posy'] },
  fruit: { name: 'Fruit stall', label: 'Look at the fruit', says: ['Press it gently. Gently!', 'Sweet as a lie and twice as honest.', 'The pears are from the vineyard side. More sun.'], goods: ['pear', 'orange'] },
  bread: { name: 'Bread stall', label: 'Look at the bread', says: ['The crust is the best part. The rest is the best part, too.', 'Two loaves today and you save me the way home.'], goods: ['honeybread', 'tart'] },
  cloth: { name: 'Cloth stall', label: 'Look at the cloth', says: ['Feel that. Go on, feel it.', 'Woven on the hill, dyed by the river.'], goods: [], relics: { slots: ['robe', 'circlet'], many: 2, best: 'common' } },
  greens: { name: 'Greengrocer', label: 'Look at the greens', says: ['Still has the morning on it, see?', 'My garlic keeps everything away. Husbands, mostly.'], goods: ['pear', 'cheese'] },
  meat: { name: 'Roast and cheese', label: 'Look at the food', says: ['Straight off the fire. Blow first.', 'The knights take ten at a time. I count.'], goods: ['skewer', 'roast', 'cheese'] },
  posies: { name: 'Flower stall', label: 'Look at the flowers', says: ['A posy for the lapel? It makes people smile at you.', 'Sunflowers always know where the last light is.'], goods: ['posy'] },
  fish: { name: 'Fish stall', label: 'Look at the fish', says: ['In the sea this morning, and still offended about it.', 'Come at dusk, when the boats are in.'], goods: ['smokedfish'] },
  armoury: { name: 'Festival armoury', label: 'Look at the weapons', says: ['Every one of these has seen the sand of the stadium.', 'The winner’s sword is not for sale. The one that nearly won is.'], goods: [], relics: { slots: ['weapon', 'offhand'], many: 4, best: 'rare' } },
  feast: { name: 'Festival kitchen', label: 'Look at the food', says: ['Festival portions, all year round!', 'You cannot cheer on an empty stomach. It is known.'], goods: ['skewer', 'stew', 'cider', 'tart'] },
  regalia: { name: 'Keepsakes of the realm', label: 'Look at the keepsakes', says: ['Scales of the dragon? Painted. But painted with love.', 'Something small to remember a large city by.'], goods: ['posy'], relics: { slots: ['charm'], many: 3, best: 'rare' } },
};

/** Which piece of the city is which store, and how far before its middle one stands to look. */
export const STORE_AT: Readonly<Record<string, readonly [store: StoreId, ahead: number, reach: number]>> = {
  'cd-shop-cafe': ['cafe', 0, 0], 'cd-tavern': ['tavern', 0, 0], 'cd-shop-baker': ['baker', 2.6, 3.4], 'cd-shop-smith': ['smith', 2.2, 4], 'cd-shop-tailor': ['tailor', 2.6, 3.4], 'cd-shop-jeweller': ['jeweller', 2.6, 3.4], 'cd-shop-flowers': ['florist', 2.6, 3.4],
  'cd-stall-a': ['fruit', 1.7, 1.7], 'cd-stall-b': ['bread', 1.7, 1.7], 'cd-stall-c': ['cloth', 1.7, 1.7], 'cd-stall-d': ['greens', 1.7, 1.7], 'cd-stall-e': ['meat', 1.7, 1.7], 'cd-stall-f': ['posies', 1.7, 1.7], 'cd-fishstall': ['fish', 1.9, 1.9],
  'cd-armoury': ['armoury', 4, 2.8], 'cd-feast': ['feast', 4, 2.8], 'cd-regalia': ['regalia', 4, 2.8],
};

export const isMeal = (id: string): id is MealId => ['honeybread', 'tart', 'cake', 'tea', 'stew', 'skewer', 'cider', 'cheese', 'pear', 'orange', 'smokedfish'].includes(id);
