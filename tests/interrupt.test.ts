import { describe, expect, it } from 'vitest';
import { Pilgrim } from '../src/game/Pilgrim';

/** #258: whoever is struck out of a cast has the skill again after a moment. */
describe('a cast that was cut short', () => {
  const REST = 0.5;

  it('gives back the cooldown', () => {
    const p = new Pilgrim(null, 'warrior');
    p.startCooldown('flashcut', 5);
    expect(p.cooldowns.flashcut).toBeGreaterThan(3);
    expect(p.giveBack('flashcut', REST)).toBe(true);
    expect(p.cooldowns.flashcut).toBe(REST);
    // Once: a second blow does not shorten anything.
    p.startCooldown('flashcut', 5);
    p.giveBack('flashcut', REST);
    expect(p.giveBack('flashcut', REST)).toBe(false);
  });

  it('gives back the stack that was spent, and only that one', () => {
    const p = new Pilgrim(null, 'mage');
    p.startCooldown('zoltraak', 8);
    p.startCooldown('zoltraak', 8);
    expect(p.stacksLeft('zoltraak')).toBe(1);
    p.giveBack('zoltraak', REST);
    expect(p.stacksLeft('zoltraak')).toBe(2);
    expect(p.cooldowns.zoltraak).toBe(REST);
  });

  it('leaves every other skill alone', () => {
    const p = new Pilgrim(null, 'warrior');
    p.startCooldown('flashcut', 5);
    p.startCooldown('skyclap', 11);
    const rest = p.cooldowns.skyclap;
    expect(p.giveBack('flashcut', REST)).toBe(false);
    expect(p.cooldowns.skyclap).toBe(rest);
  });
});
