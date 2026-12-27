import { describe, expect, it } from 'vitest';
import { AIR, SKYWARD, fromAir, skywardDrift, strikesFromAir } from '../src/combat/air';
import { ACTION_ANIMS } from '../src/combat/abilityAnims';
import { weaponAllows } from '../src/game/builds';
import { SPELLS } from '../src/game/content';
import { FAMILIES } from '../src/combat/families';

describe('fighting from the air (#216)', () => {
  it('two strikes, then the feet have to touch the ground; Skyward once', () => {
    expect([0, 1, 2].map((n) => fromAir('thunderstep', n, true))).toEqual([true, true, false]);
    expect([fromAir('skyward', 2, false), fromAir('skyward', 0, true)]).toEqual([true, false]);
    expect(AIR.strikes).toBe(2);
  });
  it('only what can come down at somebody; the rest still needs footing', () => {
    expect((['flashcut', 'thunderstep', 'petal', 'skyclap', 'skybolt'] as const).every(strikesFromAir)).toBe(true);
    expect((['silence', 'galedraw', 'reed', 'sunder', 'stillwater'] as const).some(strikesFromAir)).toBe(false);
  });
  it('leans ten degrees off the upright, no more', () => {
    expect((Math.atan2(skywardDrift(), SKYWARD.height) * 180) / Math.PI).toBeCloseTo(10);
  });
  it('is the katana’s, and the blow of Skyclap from the air comes when its pose says so', () => {
    expect([weaponAllows('skyward', 'katana'), weaponAllows('skyward', 'staff'), SPELLS.skyward.school]).toEqual([true, false, 'Gale']);
    expect(ACTION_ANIMS.skyclap_air.windup).toBeCloseTo((FAMILIES.skyclap.tell + FAMILIES.skyclap.air) * AIR.quick, 5);
  });
});
