import { HANDS } from '../src/combat/hands';
import { describe, expect, it } from 'vitest';
import { resolveAim, createAimResult } from '../src/game/aimShapes';
import { rootOf } from '../src/combat/arcane';
import { CHARGES, SPELLS } from '../src/game/content';
import { migrateSave, Pilgrim, type SaveData } from '../src/game/Pilgrim';

const mage = (): Pilgrim => new Pilgrim(null, 'mage');
const spend = (p: Pilgrim): number => p.startCooldown('zoltraak', SPELLS.zoltraak.cooldown);

describe('skills in stacks', () => {
  it('each stack comes back by itself, in its own time', () => {
    const p = mage();
    const { stacks, gap } = CHARGES.zoltraak!;
    const rest = SPELLS.zoltraak.cooldown * (1 - p.stats.cooldownReduction);
    expect([p.stacksLeft('zoltraak'), p.countOf('zoltraak')]).toEqual([stacks, { left: stacks, ring: 1 }]);
    spend(p);
    expect([p.stacksLeft('zoltraak'), p.inGap('zoltraak'), p.resting('zoltraak')]).toEqual([stacks - 1, true, false]);
    p.tick(gap + 0.01, true);
    expect(p.cooldowns.zoltraak).toBe(0);
    p.tick(2, true);
    spend(p);
    // The first is back while the second is still on its way.
    p.tick(rest - gap - 1.99, true);
    expect(p.stacksLeft('zoltraak')).toBe(stacks - 1);
    p.tick(gap + 2.1, true);
    expect(p.stacksLeft('zoltraak')).toBe(stacks);
  });
  it('a yank that waits (Chains of Dawn) counts as one cast left, until it is used or gone', () => {
    const p = mage();
    expect(p.countOf('chains')).toBeNull();
    p.offer('chains', 0.5);
    expect(p.countOf('chains')).toEqual({ left: 1, ring: 0.5 });
    p.offer('chains', null);
    expect(p.countOf('chains')).toBeNull();
  });
  it('rests only when none is left, until the first is back', () => {
    const p = mage();
    for (let i = 0; i < CHARGES.zoltraak!.stacks; i++) { p.tick(0.4, true); spend(p); }
    expect([p.stacksLeft('zoltraak'), p.resting('zoltraak')]).toEqual([0, true]);
    p.refill('zoltraak');
    expect([p.stacksLeft('zoltraak'), p.resting('zoltraak')]).toEqual([1, false]);
    p.tick(0.4, true);
    spend(p);
    let t = 0;
    while (p.cooldowns.zoltraak > 0) { p.tick(0.05, true); t += 0.05; }
    expect(p.stacksLeft('zoltraak')).toBe(1);
    expect(t).toBeLessThan(8);
  });
  it('Training refills them but keeps the breath between two casts', () => {
    const p = mage();
    spend(p);
    p.readyAll();
    expect([p.stacksLeft('zoltraak'), p.cooldowns.zoltraak]).toEqual([3, CHARGES.zoltraak!.gap]);
  });
  it('#214, #220: Skyfall and the Barrage keep two', () => {
    expect([CHARGES.zolrain!.stacks, CHARGES.zoltrain!.stacks]).toEqual([2, 2]);
    const p = mage();
    p.startCooldown('zoltrain', 12);
    expect(p.resting('zoltrain')).toBe(false);
    p.tick(1.3, true);
    p.startCooldown('zoltrain', 12);
    expect([p.resting('zoltrain'), p.cooldowns.zoltrain > 5]).toEqual([true, true]);
  });
  it('#214: Convergence holds the feet longer for every rune, to a limit', () => {
    expect([1, 2, 4, 5, 9].map(rootOf)).toEqual([0.25, 0.5, 1, 1.2, 1.2]);
  });
  it('a Lodestone taken away gets its whole time again, and rests once it is set down', () => {
    const p = mage();
    p.startCooldown('lodestone', 9);
    expect([p.repeatsLeft('lodestone'), p.castCost('lodestone', 24)]).toEqual([1, 0]);
    p.tick(3, true);
    p.renewRepeats('lodestone', HANDS.lodestone.waits);
    p.tick(4, true);
    expect(p.repeatsLeft('lodestone')).toBe(1);
    p.startCooldown('lodestone', 9);
    expect([p.repeatsLeft('lodestone'), p.resting('lodestone')]).toEqual([0, true]);
  });
  it('the Barrage fan runs its whole length, wherever the cursor is (#220)', () => {
    const at = (z: number) => ({ ...resolveAim('zoltrain', { heroX: 0, heroZ: 0, facing: 0, cursorX: 0, cursorZ: z, ratio: 0, novaScale: 1 }, createAimResult()) });
    expect([at(2).radius, at(14).radius, at(80).radius, at(80).range]).toEqual([26, 26, 26, 26]);
    expect(Math.tan(at(20).fan) * 26 * 2).toBeCloseTo(7);
  });
  it('Mirror Legion leaves an older save: its keys take Convergence, its star is paid back', () => {
    const p = mage();
    const bar = [...p.loadout] as unknown[];
    bar[3] = 'legion';
    const old = { ...p.toSave(), version: 15, loadout: bar, familyLoadouts: { wand: bar }, skills: ['zoltraak', 'legion'], skillPoints: 2 } as unknown as SaveData;
    const next = migrateSave(old)!;
    expect([next.loadout![3], next.familyLoadouts!.wand![3], next.skills, next.skillPoints]).toEqual(['zolring', 'zolring', ['zoltraak'], 5]);
    expect(new Pilgrim(next).loadout[3]).toBe('zolring');
  });
});
