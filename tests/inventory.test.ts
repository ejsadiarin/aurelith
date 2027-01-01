import { describe, expect, it } from 'vitest';
import { createItem } from '../src/game/content';
import {
  BAG_CAPACITY,
  CONSUMABLES,
  addGear,
  addStack,
  bagFromLegacy,
  removeEntry,
  sanitizeBag,
  serializeBag,
  sortBag,
  stackRoom,
  takeOne,
  type BagEntry,
} from '../src/game/inventory';
import { Pilgrim, SAVE_VERSION, migrateSave } from '../src/game/Pilgrim';
import { ACTIONS, DEFAULT_BINDINGS } from '../src/core/bindings';
import type { SaveData } from '../src/game/types';

const MAX = CONSUMABLES.draught.maxStack;

describe('backpack (#58)', () => {
  it('B opens the backpack and no default key is bound twice', () => {
    expect(DEFAULT_BINDINGS.inventory).toBe('KeyB');
    const field = ACTIONS.filter((a) => a.context !== 'tidal').map((a) => DEFAULT_BINDINGS[a.id]).filter((code) => code !== '');
    expect(new Set(field).size).toBe(field.length);
  });

  it('stacks consumables up to maxStack before opening new slots', () => {
    const bag: BagEntry[] = [];
    expect(addStack(bag, 'draught', 3)).toEqual({ added: 3, overflow: 0 });
    expect(bag.length).toBe(1);
    expect(addStack(bag, 'draught', MAX)).toEqual({ added: MAX, overflow: 0 });
    expect(bag.length).toBe(2);
    expect(bag.map((e) => (e.kind === 'consumable' ? e.count : 0))).toEqual([MAX, 3]);
    expect(stackRoom(bag, 'draught', 2)).toBe(MAX - 3);
  });

  it('respects capacity: relics and new stacks refuse a full bag, partial stacks still top up', () => {
    const bag: BagEntry[] = [];
    addStack(bag, 'draught', 1);
    for (let i = 0; i < BAG_CAPACITY - 1; i += 1) expect(addGear(bag, createItem({ level: 1 }))).toBe(true);
    expect(bag.length).toBe(BAG_CAPACITY);
    expect(addGear(bag, createItem({ level: 1 }))).toBe(false);
    const result = addStack(bag, 'draught', MAX + 2);
    expect(result).toEqual({ added: MAX - 1, overflow: 3 });
    expect(bag.length).toBe(BAG_CAPACITY);
  });

  it('takeOne empties a stack slot at zero; removeEntry takes a whole entry', () => {
    const bag: BagEntry[] = [];
    addStack(bag, 'draught', 2);
    const uid = bag[0].uid;
    expect(takeOne(bag, uid)).toBe(true);
    expect(bag[0].kind === 'consumable' && bag[0].count).toBe(1);
    expect(takeOne(bag, uid)).toBe(true);
    expect(bag.length).toBe(0);
    const item = createItem({ level: 1 });
    addGear(bag, item);
    expect(takeOne(bag, item.id)).toBe(false);
    expect(removeEntry(bag, item.id)?.uid).toBe(item.id);
    expect(removeEntry(bag, 'nope')).toBeNull();
  });

  it('sorts relics by slot, rarity, power and merges stacks after them', () => {
    const bag: BagEntry[] = [];
    addStack(bag, 'draught', 2);
    addGear(bag, createItem({ slot: 'charm', minRarity: 'common', level: 1 }));
    const legendaryStaff = createItem({ slot: 'weapon', family: 'staff', minRarity: 'legendary', level: 5 });
    const commonStaff = { ...createItem({ slot: 'weapon', family: 'staff', level: 1 }), rarity: 'common' as const };
    addGear(bag, commonStaff);
    bag.push({ uid: 'extra', kind: 'consumable', id: 'draught', count: 4 });
    addGear(bag, legendaryStaff);
    addGear(bag, createItem({ slot: 'robe', level: 1 }));
    sortBag(bag);
    const slots = bag.map((e) => (e.kind === 'gear' ? e.item.slot : 'draught'));
    expect(slots).toEqual(['weapon', 'weapon', 'robe', 'charm', 'draught', 'draught']);
    expect(bag[0].kind === 'gear' && bag[0].item.id).toBe(legendaryStaff.id);
    expect(bag.slice(4).map((e) => (e.kind === 'consumable' ? e.count : 0))).toEqual([MAX, 6 - MAX]);
  });

  it('sanitizes saved bags: junk, duplicate relic ids, oversized stacks and overflow', () => {
    const item = createItem({ level: 2 });
    const raw = [
      { kind: 'gear', item },
      { kind: 'gear', item },
      { kind: 'gear', item: { id: 'x' } },
      { kind: 'consumable', id: 'draught', count: 99 },
      { kind: 'consumable', id: 'elixir', count: 1 },
      { kind: 'consumable', id: 'draught', count: 0 },
      'junk',
    ];
    const bag = sanitizeBag(raw);
    expect(bag.length).toBe(2);
    expect(bag[1].kind === 'consumable' && bag[1].count).toBe(MAX);
    const many = Array.from({ length: 40 }, () => ({ kind: 'gear', item: createItem({ level: 1 }) }));
    expect(sanitizeBag(many).length).toBe(BAG_CAPACITY);
    expect(serializeBag(bag)[0]).toEqual({ kind: 'gear', item });
  });

  it('migrates a v7 satchel (gear-only inventory) into the v8 bag, in order', () => {
    expect(SAVE_VERSION).toBe(24);
    const items = [createItem({ level: 1 }), createItem({ level: 3 })];
    const v7 = { ...Pilgrim.makeStarterSave(), version: 7, inventory: items } as SaveData;
    delete v7.bag;
    const migrated = migrateSave(v7)!;
    expect(migrated.version).toBe(SAVE_VERSION);
    expect('inventory' in migrated).toBe(false);
    expect(migrated.bag).toEqual(bagFromLegacy(items));
    const pilgrim = new Pilgrim(migrated, 'mage');
    // #290: the wind scale joins every bag.
    expect(pilgrim.bag.filter((e) => e.uid !== 'wind-scale').map((e) => e.uid)).toEqual(items.map((i) => i.id));
    for (const version of [1, 2, 3, 4, 5, 6]) {
      const old = { ...Pilgrim.makeStarterSave(), version, inventory: items } as SaveData;
      delete old.bag;
      expect(migrateSave(old)?.bag?.length).toBe(2);
    }
  });

  it('equip from the bag swaps into the same slot; a full bag keeps auto-equip overflow out', () => {
    const pilgrim = new Pilgrim(null, 'mage');
    pilgrim.bag.length = 0; // past the bow every journey carries (#85)
    pilgrim.autoEquip = false;
    const staff = { ...createItem({ slot: 'weapon', family: 'staff', minRarity: 'legendary', level: 9 }), mastery: 1 };
    expect(pilgrim.addItem(staff).action).toBe('stored');
    pilgrim.addConsumable('draught', 1);
    const worn = pilgrim.equipped.weapon!;
    const result = pilgrim.equipFromBag(staff.id)!;
    expect(result.replaced?.id).toBe(worn.id);
    expect(pilgrim.equipped.weapon?.id).toBe(staff.id);
    expect(pilgrim.bag[0].uid).toBe(worn.id);

    while (!pilgrim.bagFull) pilgrim.addItem(createItem({ level: 1 }));
    expect(pilgrim.addItem(createItem({ level: 1 })).action).toBe('full');
    pilgrim.autoEquip = true;
    const better = createItem({ slot: 'robe', minRarity: 'legendary', level: 15, weight: 'light', schools: ['solar', 'frost', 'storm'] });
    const auto = pilgrim.addItem(better);
    expect(auto.action).toBe('equipped');
    expect(auto.overflow).toBeDefined();
    expect(pilgrim.bag.length).toBe(BAG_CAPACITY);
  });

  it('a draught restores Vitality and Focus and refuses when already whole', () => {
    const pilgrim = new Pilgrim(null, 'mage');
    pilgrim.bag.length = 0; // past the bow every journey carries (#85)
    pilgrim.addConsumable('draught', 2);
    const uid = pilgrim.bag[0].uid;
    expect(pilgrim.useFromBag(uid)).toBeNull();
    pilgrim.hp = 1;
    const used = pilgrim.useFromBag(uid)!;
    expect(used.hp).toBeGreaterThan(0);
    expect(pilgrim.hp).toBe(1 + used.hp);
    expect(pilgrim.bag[0].kind === 'consumable' && pilgrim.bag[0].count).toBe(1);
  });

  it('the bag round-trips through a save', () => {
    const pilgrim = new Pilgrim(null, 'mage');
    pilgrim.addItem(createItem({ level: 1 }));
    pilgrim.addConsumable('draught', 7);
    const again = new Pilgrim(migrateSave(JSON.parse(JSON.stringify(pilgrim.toSave())))!, 'mage');
    expect(serializeBag(again.bag)).toEqual(serializeBag(pilgrim.bag));
  });
});
