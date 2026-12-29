import { beforeEach, describe, expect, it } from 'vitest';
import { rand, setSeed } from '../src/core/rng';
import { createItem } from '../src/game/content';
import { addGear, addStack, BAG_CAPACITY, CONSUMABLES, countOf, type BagEntry, type ConsumableId } from '../src/game/inventory';
import { barter, buyRelic, buyStack, FIRST_PENCE, offerFor, PRICE, relicOffer, relicPrice, RESTOCK, sanitizePurse, sell, shelves, TRADES, type Pocket } from '../src/game/market';
import { migrateSave, Pilgrim, SAVE_VERSION } from '../src/game/Pilgrim';
import type { SaveData } from '../src/game/types';
import { CELL, findIn, type Find, type Lie } from '../src/world/finds';

const pocket = (pence = 1000): Pocket => ({ bag: [], level: 4, playTime: 10, purse: { pence, turn: 0, gone: [] } });

describe('market (#236)', () => {
  beforeEach(() => setSeed(7));

  it('shows the same shelves until they are filled again, and leaves the run its own dice', () => {
    const p = pocket();
    const first = shelves(p);
    setSeed(99);
    const next = rand();
    setSeed(99);
    expect(shelves(p)).toEqual(first);
    expect(rand()).toBe(next);
    expect(shelves({ ...p, playTime: RESTOCK + 1 })).not.toEqual(first);
    expect(first[0].slot).toBe('weapon');
  });

  it('sells a relic once, for its price, and never without money or room', () => {
    const p = pocket();
    const [item] = shelves(p);
    expect(buyRelic(p, item.id)).toEqual(item);
    expect(p.purse.pence).toBe(1000 - relicPrice(item));
    expect(buyRelic(p, item.id)).toBe('gone');
    expect(buyRelic(pocket(0), item.id)).toBe('money');
    const full = pocket();
    while (full.bag.length < BAG_CAPACITY) addGear(full.bag, createItem({ level: 1 }));
    expect(buyRelic(full, item.id)).toBe('room');
    expect(full.purse.pence).toBe(1000);
    // Filled again: the list of what is gone starts anew.
    p.playTime = RESTOCK + 1;
    expect(shelves(p).length).toBe(4);
  });

  it('nothing is worth more sold than bought', () => {
    for (let i = 0; i < 300; i++) {
      const item = createItem({ level: 1 + (i % 15) });
      expect(relicOffer(item)).toBeLessThan(relicPrice(item));
      expect(relicOffer(item)).toBeGreaterThan(0);
    }
    for (const id of Object.keys(CONSUMABLES) as ConsumableId[]) {
      if (PRICE[id].buy) expect(PRICE[id].sell).toBeLessThan(PRICE[id].buy);
      // A gift stays one.
      if (CONSUMABLES[id].food) expect(PRICE[id].sell).toBe(0);
    }
    // Nor does a trade turn bought things into money.
    for (const t of TRADES) for (const g of t.give) expect(PRICE[g.id].buy).toBe(0);
  });

  it('pays for one or for the whole stack', () => {
    const p = pocket(0);
    addStack(p.bag, 'shell', 5);
    const { uid } = p.bag[0];
    expect(sell(p, uid)).toBe(PRICE.shell.sell);
    expect(countOf(p.bag, 'shell')).toBe(4);
    expect(sell(p, uid, true)).toBe(4 * PRICE.shell.sell);
    expect(p.bag.length).toBe(0);
    expect(p.purse.pence).toBe(5 * PRICE.shell.sell);
    addStack(p.bag, 'apple', 2);
    expect(sell(p, p.bag[0].uid, true)).toBe(0);
    expect(offerFor(p.bag[0])).toBe(0);
    expect(countOf(p.bag, 'apple')).toBe(2);
  });

  it('every trade takes exactly what it names, and only when all of it is there', () => {
    for (const trade of TRADES) {
      const p = pocket(0);
      expect(barter(p, trade.id)).toBe('things');
      for (const g of trade.give) addStack(p.bag, g.id, g.count + 1);
      const done = barter(p, trade.id);
      expect(typeof done).toBe('object');
      for (const g of trade.give) expect(countOf(p.bag, g.id)).toBe(1);
      if ('pence' in trade.get) expect(p.purse.pence).toBe(trade.get.pence);
      else if ('id' in trade.get) expect(countOf(p.bag, trade.get.id)).toBe(trade.get.count);
      else expect(p.bag.filter((e: BagEntry) => e.kind === 'gear').length).toBe(1);
      if (trade.once) {
        for (const g of trade.give) addStack(p.bag, g.id, g.count);
        expect(barter(p, trade.id)).toBe('gone');
      }
    }
  });

  it('a draught costs its price', () => {
    const p = pocket(PRICE.draught.buy);
    expect(buyStack(p, 'draught')).toBe(true);
    expect(buyStack(p, 'draught')).toBe('money');
    expect(buyStack(p, 'fish')).toBe('gone');
  });

  it('an older save finds the first pence; the purse survives a save', () => {
    const old = { ...Pilgrim.makeStarterSave(), version: 18 } as SaveData;
    delete old.purse;
    const migrated = migrateSave(old)!;
    expect(migrated.version).toBe(SAVE_VERSION);
    const hero = new Pilgrim(migrated);
    expect(hero.purse.pence).toBe(FIRST_PENCE);
    hero.purse = { pence: 77, turn: 2, gone: ['market-2-1'] };
    expect(new Pilgrim(hero.toSave()).purse).toEqual(hero.purse);
    expect(sanitizePurse({ pence: -4, turn: 'x', gone: [3, 'a'] })).toEqual({ pence: 0, turn: 0, gone: ['a'] });
  });
});

describe('finds (#236)', () => {
  const lie = (region: string, off: number): Lie => ({ region: () => region, inland: () => off, free: () => true });
  const all = (l: Lie, z = 40): Find[] => Array.from({ length: 400 }, (_, i) => findIn(i % 20, z + Math.floor(i / 20), l)).filter((f): f is Find => f !== null);

  it('lie where they belong, the same every time', () => {
    const shells = all(lie('beach', 10));
    expect(shells.length).toBeGreaterThan(120);
    expect(shells.every((f) => f.id === 'shell')).toBe(true);
    expect(all(lie('beach', 10))).toEqual(shells);
    expect(all(lie('beach', 60)).length).toBe(0);
    expect(all(lie('whisperwood', 300), -30).every((f) => f.id === 'mooncap')).toBe(true);
    expect(all(lie('long-green', 10)).length).toBe(0);
    expect(all({ ...lie('beach', 10), free: () => false }).length).toBe(0);
    for (const f of shells) expect(`${Math.floor(f.x / CELL)},${Math.floor(f.z / CELL)}`).toBe(f.key);
  });
});
