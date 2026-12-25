/** #176: ready-made pairs of weapons in the Training Grounds, and any other two put together. */
import { describe, expect, it } from 'vitest';
import { WEAPON_FAMILIES, hasArts, weaponAllows } from '../src/game/builds';
import { BUFF_SLOTS, SKILL_SLOTS } from '../src/game/loadout';
import { Pilgrim } from '../src/game/Pilgrim';
import { OWN_KEYS, PAIRS, PLAYSTYLES, pairStyle } from '../src/training/presets';

describe('pairs of weapons in the Training Grounds (#176)', () => {
  it('offers the runehands beside every weapon, each pair once', () => {
    const with_ = PAIRS.filter((p) => p.second === 'runehands').map((p) => p.family).sort();
    expect(with_).toEqual(WEAPON_FAMILIES.filter((f) => f !== 'runehands').sort());
    expect(new Set([...PAIRS, ...PLAYSTYLES].map((p) => p.id)).size).toBe(PAIRS.length + PLAYSTYLES.length);
    expect(new Set(PAIRS.map((p) => `${p.family}+${p.second}`)).size).toBe(PAIRS.length);
  });

  it('puts the first weapon on Q E R and the second one on F Z X C', () => {
    for (const p of PAIRS) {
      if (!hasArts(p.family)) continue;
      expect(p.skills).toHaveLength(SKILL_SLOTS);
      p.skills.forEach((art, i) => expect(weaponAllows(art, i < OWN_KEYS ? p.family : p.second!), `${p.id} ${art}`).toBe(true));
    }
  });

  it('fills every key of any two weapons with what they can cast', () => {
    for (const first of WEAPON_FAMILIES) for (const second of WEAPON_FAMILIES) {
      if (first === second || (!hasArts(first) && !hasArts(second))) continue;
      const name = `${first}+${second}`;
      const p = new Pilgrim(null, first, 'seraphine', true);
      expect(p.setSecond(second), name).toBe(true);
      const style = pairStyle(first, second);
      expect(new Set(style.skills).size, name).toBe(SKILL_SLOTS);
      const bar = [...style.skills, ...Array.from({ length: BUFF_SLOTS }, (_, i) => style.buffs[i] ?? null)];
      p.setBar(bar);
      expect(p.loadout, name).toEqual(bar);
      expect(p.setUltimate(style.ultimate), `${name} ${style.ultimate}`).toBe(true);
    }
  });
});
