import { describe, expect, it } from 'vitest';
import { resolveAim, createAimResult } from '../src/game/aimShapes';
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
  it('rests only when none is left, until the first is back', () => {
    const p = mage();
    for (let i = 0; i < 5; i++) { p.tick(0.4, true); spend(p); }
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
    expect([p.stacksLeft('zoltraak'), p.cooldowns.zoltraak]).toEqual([5, CHARGES.zoltraak!.gap]);
  });
  it('a Barrage counts its volleys and rests after the fifth', () => {
    const p = mage();
    for (let i = 4; i > 0; i--) { p.startCooldown('zoltrain', 12); expect([p.repeatsLeft('zoltrain'), p.resting('zoltrain')]).toEqual([i, false]); p.tick(0.31, true); }
    p.startCooldown('zoltrain', 12);
    expect([p.repeatsLeft('zoltrain'), p.resting('zoltrain'), p.countOf('zoltrain')]).toEqual([0, true, null]);
  });
  it('the Barrage fan ends at the cursor, inside its range', () => {
    const at = (z: number) => ({ ...resolveAim('zoltrain', { heroX: 0, heroZ: 0, facing: 0, cursorX: 0, cursorZ: z, ratio: 0, novaScale: 1 }, createAimResult()) });
    expect([at(2).radius, at(14).radius, at(80).radius, at(80).range]).toEqual([6, 14, 26, 26]);
    expect(Math.tan(at(20).fan) * 20 * 2).toBeCloseTo(7);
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
