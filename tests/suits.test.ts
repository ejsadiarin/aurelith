import { describe, expect, it } from 'vitest';
import { buySuit } from '../src/game/market';
import { migrateSave, Pilgrim, SAVE_VERSION } from '../src/game/Pilgrim';
import { noHarness, putOn, readHarness, SUIT_IDS, SUITS, suitSeen } from '../src/game/suits';
import type { SaveData } from '../src/game/types';

const first = SUIT_IDS[0];

describe('suits of armour (#295)', () => {
  it('cost their price once, and the first is worn at once', () => {
    const p = new Pilgrim();
    p.purse.pence = SUITS[first].price - 1;
    expect(buySuit(p, first)).toBe('money');
    expect(p.harness).toEqual(noHarness());
    p.purse.pence = SUITS[first].price + 5;
    expect(buySuit(p, first)).toBe(first);
    expect([p.purse.pence, suitSeen(p.harness)]).toEqual([5, first]);
    p.purse.pence = 99_999;
    expect(buySuit(p, first)).toBe('gone');
    expect(buySuit(p, 'nobody')).toBe('gone');
    expect(p.purse.pence).toBe(99_999);
    // A second one waits in the backpack.
    expect(buySuit(p, SUIT_IDS[1])).toBe(SUIT_IDS[1]);
    expect(p.harness.worn).toBe(first);
  });

  it('only what is theirs goes on; clothes over it hide it until another is put on', () => {
    const h = noHarness();
    expect(putOn(h, first)).toBe(false);
    h.owned = [...SUIT_IDS];
    putOn(h, first);
    h.shown = false;
    expect([h.worn, suitSeen(h)]).toEqual([first, null]);
    putOn(h, SUIT_IDS[1]);
    expect(suitSeen(h)).toBe(SUIT_IDS[1]);
    putOn(h, null);
    expect(suitSeen(h)).toBe(null);
  });

  it('give no strength yet: the numbers are the owner’s', () => {
    const p = new Pilgrim();
    const before = JSON.stringify(p.stats);
    p.harness = { owned: [...SUIT_IDS], worn: first, helmet: true, shown: true };
    expect(JSON.stringify(new Pilgrim(p.toSave()).stats)).toBe(before);
  });

  it('are saved (v25); older saves have none, nonsense is made whole', () => {
    const p = new Pilgrim();
    p.harness = { owned: [...SUIT_IDS], worn: first, helmet: false, shown: false };
    expect(new Pilgrim(JSON.parse(JSON.stringify(p.toSave())) as SaveData).harness).toEqual(p.harness);
    const { harness: _none, ...old } = { ...p.toSave(), version: 24 };
    const next = migrateSave(old as SaveData)!;
    expect([next.version, next.harness]).toEqual([SAVE_VERSION, noHarness()]);
    expect(readHarness({ owned: ['crown', first, first], worn: SUIT_IDS[1], helmet: 1 })).toEqual({ ...noHarness(), owned: [first] });
    expect(readHarness(7)).toEqual(noHarness());
  });
});
