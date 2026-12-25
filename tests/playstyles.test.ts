import { describe, expect, it } from 'vitest';
import { ARCANE, barragePlace, barrageTurn, besideBeam, shareCircles, skyfallPlace, writeRune } from '../src/combat/arcane';
import { weaponAllows } from '../src/game/builds';
import { SLOT_CATEGORY } from '../src/game/loadout';
import { PLAYSTYLES } from '../src/training/presets';

describe('playstyles (#112)', () => {
  it('each fills seven keys with different skills its weapon can use, and an Ultimate', () => {
    expect(new Set(PLAYSTYLES.map((s) => s.id)).size).toBe(PLAYSTYLES.length);
    for (const s of PLAYSTYLES) {
      expect(s.skills, s.id).toHaveLength(7);
      expect(new Set([...s.skills, ...s.buffs]).size, s.id).toBe(s.skills.length + s.buffs.length);
      for (const art of s.skills) expect([SLOT_CATEGORY[art], weaponAllows(art, s.family)], `${s.id} ${art}`).toEqual(['skill', true]);
      for (const art of s.buffs) expect([SLOT_CATEGORY[art], weaponAllows(art, s.family)], `${s.id} ${art}`).toEqual(['buff', true]);
      expect([SLOT_CATEGORY[s.ultimate], weaponAllows(s.ultimate, s.family)], s.id).toEqual(['ultimate', true]);
    }
  });
});

describe('Zoltraak’s kin (#112)', () => {
  it('no two circles of the barrage hang in the same place, and none under the feet', () => {
    const seen = new Set<string>();
    for (const volley of [0, 1])
      for (let i = 0; i < ARCANE.zoltrain.shots; i++) {
        const p = barragePlace(i, volley);
        expect(p.up).toBeGreaterThan(0.6);
        // The beam to the right leaves from the right.
        if (i !== 2) expect(Math.sign(p.right)).toBe(Math.sign(barrageTurn(i, 12)));
        seen.add(`${p.right.toFixed(2)},${p.up.toFixed(2)}`);
      }
    expect(seen.size).toBe(ARCANE.zoltrain.shots * 2);
  });
  it('a volley is never wider than its place, and leaves nobody standing between two beams', () => {
    const c = ARCANE.zoltrain;
    for (const length of [c.least, 12, c.range]) {
      const x = Array.from({ length: c.shots }, (_, i) => Math.sin(barrageTurn(i, length)) * length);
      expect(x[c.shots - 1] - x[0]).toBeLessThanOrEqual(c.wide + 0.01);
      expect(x[1] - x[0]).toBeLessThan(2 * (c.halfWidth + 0.35));
    }
    expect(besideBeam(1, 5, 0, 3, 0, 0, 0, 10, { gap: 0, y: 0 })).toEqual({ gap: 1, y: 1.5 });
  });
  it('writes at most one rune at a time and five in all; Convergence shares its circles', () => {
    const r = { count: 0, left: 0, wait: 0 };
    expect([writeRune(r), writeRune(r), r.count]).toEqual([true, false, 1]);
    r.wait = 0;
    writeRune(r, ARCANE.runes.long);
    expect(r.count).toBe(3);
    for (let i = 0; i < 4; i++) { r.wait = 0; writeRune(r, 2); }
    expect(r.count).toBe(ARCANE.runes.most);
    expect(shareCircles([5, 0, 2])).toEqual([5, 1, 2]);
    const crowd = shareCircles([5, 5, 5, 5, 5]);
    expect(crowd.reduce((a, b) => a + b)).toBe(ARCANE.zolring.shots);
    expect(Math.min(...crowd)).toBeGreaterThan(0);
  });
  it('Skyfall stays inside its circle', () => {
    for (let i = 0; i < ARCANE.zolrain.shots; i++) {
      const p = skyfallPlace(i);
      expect(Math.hypot(p.x, p.z)).toBeLessThanOrEqual(ARCANE.zolrain.spread);
    }
  });
});
