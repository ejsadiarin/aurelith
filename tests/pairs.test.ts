/** #176: ready-made pairs of weapons in the Training Grounds, and any other two put together. */
import { describe, expect, it } from 'vitest';
import { WEAPON_FAMILIES, canBeSecond, pairAllows, weaponAllows } from '../src/game/builds';
import { GUARD_SLOT, OPEN_SKILLS, isLent } from '../src/game/loadout';
import { Pilgrim } from '../src/game/Pilgrim';
import { OWN_KEYS, PAIRS, PLAYSTYLES, barOf, pairStyle } from '../src/training/presets';

describe('pairs of weapons in the Training Grounds (#176)', () => {
  it('offers the runehands beside every weapon, each pair once', () => {
    const with_ = PAIRS.filter((p) => p.second === 'runehands').map((p) => p.family).sort();
    expect(with_).toEqual(WEAPON_FAMILIES.filter((f) => f !== 'runehands').sort());
    expect(new Set([...PAIRS, ...PLAYSTYLES].map((p) => p.id)).size).toBe(PAIRS.length + PLAYSTYLES.length);
    expect(new Set(PAIRS.map((p) => `${p.family}+${p.second}`)).size).toBe(PAIRS.length);
  });

  it('puts the first weapon on Q E R F and the second one on Z (#215)', () => {
    for (const p of PAIRS) {
      expect(p.second !== 'shield' && canBeSecond(p.second!), p.id).toBe(true);
      expect(p.skills).toHaveLength(OPEN_SKILLS);
      expect(weaponAllows(p.guard, p.family), p.id).toBe(true);
      p.skills.forEach((art, i) => expect(i < OWN_KEYS ? weaponAllows(art, p.family) : pairAllows(art, p.family, p.second!), `${p.id} ${art}`).toBe(true));
    }
  });

  it('fills every key of any two weapons with what they can cast', () => {
    for (const first of WEAPON_FAMILIES) for (const second of WEAPON_FAMILIES) {
      if (first === second || !canBeSecond(second)) continue;
      const name = `${first}+${second}`;
      const p = new Pilgrim(null, first, 'seraphine', true);
      expect(p.setSecond(second), name).toBe(true);
      const style = pairStyle(first, second);
      expect(new Set(style.skills).size, name).toBe(OPEN_SKILLS);
      const bar = barOf(style);
      expect(bar.filter((art) => isLent(art, first)).length, name).toBeLessThanOrEqual(1);
      expect(weaponAllows(bar[GUARD_SLOT]!, first), name).toBe(true);
      p.setBar(bar);
      expect(p.loadout, name).toEqual(bar);
      expect(p.setUltimate(style.ultimate), `${name} ${style.ultimate}`).toBe(true);
    }
  });
});
