import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CONSUMABLES } from '../src/game/inventory';
import { buyRelic, buyStack, PRICE, relicsAt, sell, serve, shelves, type Pocket } from '../src/game/market';
import { STORE_AT, STORES, type StoreId } from '../src/game/stores';
import { Seats } from '../src/world/kingdom/seats';

const pocket = (pence = 500): Pocket => ({ bag: [], level: 10, playTime: 0, purse: { pence, turn: 0, gone: [] } });

describe("Caldrath's shops (#284)", () => {
  it('each has something to sell, a word to say, and a place in the city', () => {
    const placed = new Set(Object.values(STORE_AT).map(([store]) => store));
    for (const [id, store] of Object.entries(STORES)) {
      expect(store.goods.length + (store.relics?.many ?? 0), id).toBeGreaterThan(0);
      expect(store.says.length, id).toBeGreaterThan(1);
      expect(placed.has(id as StoreId), id).toBe(true);
      for (const g of store.goods) expect(PRICE[g].buy, `${id}: ${g}`).toBeGreaterThan(0);
    }
  });

  it('a shelf shows the kinds it is known for, the same ones on a second look, others next door', () => {
    const smith = relicsAt(3, 10, 'smith');
    expect(smith.map((i) => i.slot)).toEqual(Array(5).fill('weapon'));
    expect(relicsAt(3, 10, 'smith')).toEqual(smith);
    expect(relicsAt(3, 10, 'armoury').map((i) => i.id)).not.toEqual(smith.map((i) => i.id));
    expect(relicsAt(3, 10, 'baker')).toEqual([]);
  });

  it('what is bought is paid, carried and gone from the shelf', () => {
    const p = pocket(5000);
    const [first] = shelves(p, 'smith');
    expect(typeof buyRelic(p, first.id, 'smith')).toBe('object');
    expect(shelves(p, 'smith').map((i) => i.id)).not.toContain(first.id);
    expect(p.purse.pence).toBeLessThan(5000);
    expect(buyRelic(p, first.id, 'smith')).toBe('gone');
  });

  it('nobody grows rich on food: a meal cannot be sold again, and at a table it is never carried', () => {
    const p = pocket(10);
    expect(buyStack(p, 'honeybread')).toBe(true);
    expect(sell(p, p.bag[0].uid)).toBe(0);
    expect(serve(p, 'tea')).toBe(true);
    expect(p.bag).toHaveLength(1);
    expect(serve(p, 'cake')).toBe('money');
    // Never better than the draught, coin for coin.
    for (const store of Object.values(STORES)) for (const g of store.goods) expect((CONSUMABLES[g].heal + CONSUMABLES[g].focus) / PRICE[g].buy, g).toBeLessThan(0.8 / 12 + 0.001);
  });
});

describe('seats', () => {
  it('stand where their piece stands, look the way it looks, and are given to one only', () => {
    const at = new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(10, 5, 20);
    const seats = new Seats(new Map([['cd-yard-seat', [at]]]));
    expect(seats.all).toHaveLength(2);
    const near = seats.nearest(10.5, 5, 20.4, 1.4, () => false)!;
    expect(near.yaw).toBeCloseTo(Math.PI / 2);
    expect(near.y).toBeCloseTo(5.6);
    const other = seats.nearest(10.5, 5, 20.4, 1.4, (s) => s === near)!;
    expect(other).not.toBe(near);
    expect(seats.nearest(10, 9, 20, 1.4, () => false)).toBeNull();
  });
});
