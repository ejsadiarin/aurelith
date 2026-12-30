import { describe, expect, it } from 'vitest';
import { Pilgrim } from '../src/game/Pilgrim';

/** #258: whoever is struck out of a cast waits a third of its cooldown. */
describe('a cast that was cut short', () => {
  const SHARE = 1 / 3;
  const LEAST = 0.5;

  it('gives back two thirds of the cooldown', () => {
    const p = new Pilgrim(null, 'warrior');
    p.startCooldown('flashcut', 5);
    const whole = p.cooldowns.flashcut;
    expect(whole).toBeGreaterThan(3);
    expect(p.giveBack('flashcut', SHARE, LEAST)).toBe(true);
    expect(p.cooldowns.flashcut).toBeCloseTo(whole / 3);
    // Once: a second blow does not shorten anything.
    p.startCooldown('flashcut', 5);
    p.giveBack('flashcut', SHARE, LEAST);
    expect(p.giveBack('flashcut', SHARE, LEAST)).toBe(false);
  });

  it('never less than the least', () => {
    const p = new Pilgrim(null, 'warrior');
    p.startCooldown('flashcut', 0.9);
    p.giveBack('flashcut', SHARE, LEAST);
    expect(p.cooldowns.flashcut).toBe(LEAST);
  });

  it('brings the stack that was spent back sooner, and only that one', () => {
    const p = new Pilgrim(null, 'mage');
    p.startCooldown('zoltraak', 9);
    p.startCooldown('zoltraak', 9);
    expect(p.stacksLeft('zoltraak')).toBe(1);
    p.giveBack('zoltraak', SHARE, LEAST);
    expect(p.cooldowns.zoltraak).toBe(LEAST);
    for (let i = 0; i < 32; i++) p.tick(0.1, true);
    expect(p.stacksLeft('zoltraak')).toBe(2);
    for (let i = 0; i < 40; i++) p.tick(0.1, true);
    expect(p.stacksLeft('zoltraak')).toBe(2);
  });

  it('in a run of casts only the part of that one cast', () => {
    const p = new Pilgrim(null, 'warrior');
    p.startCooldown('sunfall', 12);
    const left = p.repeatsLeft('sunfall');
    p.startCooldown('sunfall', 12);
    p.giveBack('sunfall', SHARE, LEAST);
    expect(p.repeatsLeft('sunfall')).toBe(left);
    expect(p.cooldowns.sunfall).toBeLessThan(12 / 3);
  });

  it('leaves every other skill alone', () => {
    const p = new Pilgrim(null, 'warrior');
    p.startCooldown('flashcut', 5);
    p.startCooldown('skyclap', 11);
    const rest = p.cooldowns.skyclap;
    expect(p.giveBack('flashcut', SHARE, LEAST)).toBe(false);
    expect(p.cooldowns.skyclap).toBe(rest);
  });
});
