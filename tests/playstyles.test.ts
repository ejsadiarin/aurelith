import { describe, expect, it } from 'vitest';
import { ARCANE, barrageOrder, barragePlace, barrageTurn, besideBeam, shareCircles, skyfallPlace, writeRune } from '../src/combat/arcane';
import { HANDS, stonePull } from '../src/combat/hands';
import { pairAllows, weaponAllows } from '../src/game/builds';
import { ACTION_INFO, type ActionId } from '../src/core/bindings';
import { SPELLS } from '../src/game/content';
import { SLOT_ACTIONS, SLOT_CATEGORY, isGuard, isLent } from '../src/game/loadout';
import { PAIRS, PLAYSTYLES, barOf, toldKeys } from '../src/training/presets';

describe('playstyles (#112)', () => {
  it('each fills five keys and the guard with different skills its weapon can use, and an Ultimate', () => {
    expect(new Set(PLAYSTYLES.map((s) => s.id)).size).toBe(PLAYSTYLES.length);
    for (const s of PLAYSTYLES) {
      expect(s.skills, s.id).toHaveLength(5);
      expect([isGuard(s.guard), s.skills.some(isGuard), pairAllows(s.guard, s.family, s.second ?? null)], s.id).toEqual([true, false, true]);
      expect(new Set([...s.skills, ...s.buffs]).size, s.id).toBe(s.skills.length + s.buffs.length);
      for (const art of s.skills) expect([SLOT_CATEGORY[art], pairAllows(art, s.family, s.second ?? null)], `${s.id} ${art}`).toEqual(['skill', true]);
      expect(s.skills.filter((art) => isLent(art, s.family)).length, s.id).toBe(s.second ? 2 : 0);
      for (const art of s.buffs) expect([SLOT_CATEGORY[art], weaponAllows(art, s.family)], `${s.id} ${art}`).toEqual(['buff', true]);
      expect([SLOT_CATEGORY[s.ultimate], weaponAllows(s.ultimate, s.family)], s.id).toEqual(['ultimate', true]);
    }
  });

  it('their texts name keys by action, each the one its skill lies on', () => {
    for (const s of [...PLAYSTYLES, ...PAIRS]) {
      const named = [...s.combo.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
      expect(named.length, s.id).toBeGreaterThan(2);
      for (const action of named) expect(ACTION_INFO[action as ActionId], `${s.id} ${action}`).toBeDefined();
      expect(s.combo, s.id).not.toMatch(/\([A-Z0-9][,)]/);
      barOf(s).forEach((art, i) => {
        const at = art && s.combo.split(`${SPELLS[art].name} ({`)[1];
        if (at) expect(at.slice(0, at.indexOf('}')), `${s.id} ${art}`).toBe(SLOT_ACTIONS[i]);
      });
    }
    expect(toldKeys('Parry ({skill7}), {skill1} again', (action) => (action === 'skill7' ? 'F' : 'Q'))).toBe('Parry (F), Q again');
  });
});

describe('Zoltraak’s kin (#112)', () => {
  it('no two circles of the barrage hang in the same place, and none under the feet', () => {
    const seen = new Set<string>();
    const { shots } = ARCANE.zoltrain;
    for (let k = 0; k < shots; k++) {
      const p = barragePlace(k);
      expect(p.up).toBeGreaterThan(0.6);
      // The beam to the right leaves from the right.
      expect(Math.sign(p.right)).toBe(Math.sign(barrageTurn(k, 12)));
      seen.add(`${p.right.toFixed(2)},${p.up.toFixed(2)}`);
    }
    expect(seen.size).toBe(shots);
  });
  it('the shots of a barrage take every place in the fan once, never two neighbours in a row', () => {
    const order = Array.from({ length: ARCANE.zoltrain.shots }, (_, i) => barrageOrder(i));
    expect(new Set(order).size).toBe(order.length);
    for (let i = 1; i < order.length; i++) expect(Math.abs(order[i] - order[i - 1])).toBeGreaterThan(1);
  });
  it('a barrage is never wider than its place, and leaves nobody standing between two beams', () => {
    const c = ARCANE.zoltrain;
    for (const length of [c.range]) {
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

describe('the Lodestone as a black hole', () => {
  const h = HANDS.lodestone;
  it('hardly pulls at first, then more and more, and the more the nearer', () => {
    expect(stonePull(4, 0.1)).toBeLessThan(0.1);
    expect(stonePull(4, 0.7)).toBeLessThan(stonePull(4, h.ramp));
    expect(stonePull(6, 2)).toBeLessThan(stonePull(2, 2));
    expect(stonePull(h.radius, 2)).toBe(0);
  });
  it('someone at its rim who walks away slowed is still drawn in before it shuts', () => {
    // A husk's 3.1 m/s, slowed, straight away from it.
    let d = h.radius - 0.5;
    for (let t = 0; t < h.seconds; t += 1 / 60) d -= (stonePull(d, t) - 3.1 * h.slow) / 60;
    expect(d).toBeLessThan(h.radius - 0.5);
    // Whoever stands their ground is at its heart in time.
    d = 6;
    let t = 0;
    while (d > h.core && t < h.seconds) { d -= stonePull(d, t) / 60; t += 1 / 60; }
    expect(t).toBeGreaterThan(1.2);
    expect(t).toBeLessThan(2.6);
  });
});
