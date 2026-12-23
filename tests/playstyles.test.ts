import { describe, expect, it } from 'vitest';
import { ARCANE, barragePlace, skyfallPlace } from '../src/combat/arcane';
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
    for (let i = 0; i < ARCANE.zoltrain.shots; i++) {
      const p = barragePlace(i);
      expect(p.up).toBeGreaterThan(0.6);
      seen.add(`${p.right.toFixed(2)},${p.up.toFixed(2)}`);
    }
    expect(seen.size).toBe(ARCANE.zoltrain.shots);
  });
  it('Skyfall stays inside its circle', () => {
    for (let i = 0; i < ARCANE.zolrain.shots; i++) {
      const p = skyfallPlace(i);
      expect(Math.hypot(p.x, p.z)).toBeLessThanOrEqual(ARCANE.zolrain.spread);
    }
  });
});
