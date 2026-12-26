import { describe, expect, it } from 'vitest';
import { Pilgrim } from '../src/game/Pilgrim';
import { SPELLS } from '../src/game/content';
import { EARNING, IN_A_ROW, LAST_STEP, STEERED, lastStep } from '../src/combat/lastStep';

const deg = Math.PI / 180;
const at = (angle: number, d: number, radius = 0.5) => ({ x: Math.sin(angle * deg) * d, z: Math.cos(angle * deg) * d, radius });

describe('a dash that comes back (Thunderstep)', () => {
  const cast = (p: Pilgrim, hit: boolean): number => { p.startCooldown('thunderstep', 8); p.landed('thunderstep', hit, LAST_STEP.earned); return p.cooldowns.thunderstep; };
  it('is ready soon after a hit, three times in a row at most', () => {
    const p = new Pilgrim(null, 'mage');
    // No number on it: that would read as three stacks.
    expect(p.countOf('thunderstep')).toBeNull();
    expect(p.rowOf('thunderstep')).toEqual({ hits: 0, most: 3 });
    expect(cast(p, true)).toBe(LAST_STEP.earned);
    expect(p.rowOf('thunderstep')?.hits).toBe(1);
    p.tick(1.3, true);
    expect(cast(p, true)).toBe(LAST_STEP.earned);
    expect(p.rowOf('thunderstep')?.hits).toBe(2);
    p.tick(1.3, true);
    expect(cast(p, true)).toBeGreaterThan(5);
    expect(p.rowOf('thunderstep')?.hits).toBe(0);
  });
  it('every dash that comes back has the same limit', () => {
    for (const id of EARNING) expect(IN_A_ROW[id], id).toBe(3);
    // And the hover text says so.
    for (const id of EARNING) expect(SPELLS[id].description, id).toContain('three times in a row at most');
    expect(new Pilgrim(null, 'mage').rowOf('flashcut')).toBeNull();
  });
  it('a miss rests in full; a pause as long as its rest starts the count over', () => {
    const p = new Pilgrim(null, 'mage');
    expect(cast(p, false)).toBeGreaterThan(5);
    p.tick(9, true);
    cast(p, true);
    p.tick(9, true);
    expect(p.rowOf('thunderstep')?.hits).toBe(0);
  });
  it('Flashcut is one step', () => {
    expect(EARNING.has('flashcut')).toBe(false);
  });
});

describe('the last step of a dash (#178)', () => {
  it('goes at somebody it was nearly aimed at', () => {
    expect(lastStep(0, 0, 0, 12, [at(10, 8)]) / deg).toBeCloseTo(10, 5);
    expect(lastStep(0, 0, 0, 12, [at(-10, 8)]) / deg).toBeCloseTo(-10, 5);
  });
  it('misses when the aim was well beside them', () => {
    expect(lastStep(0, 0, 0, 12, [at(25, 8)])).toBe(0);
  });
  it('never turns towards somebody it cannot reach', () => {
    expect(lastStep(0, 0, 0, 7, [at(10, 7 + LAST_STEP.beside + 0.6)])).toBe(0);
  });
  it('takes the one nearest the line, and works across the back', () => {
    expect(lastStep(0, 0, 0, 12, [at(12, 4), at(-5, 9)]) / deg).toBeCloseTo(-5, 5);
    const yaw = lastStep(0, 0, 179 * deg, 12, [at(-174, 8)]);
    expect(Math.cos(yaw - -174 * deg)).toBeCloseTo(1, 8);
  });
  it('keeps an empty dash as aimed', () => {
    expect(lastStep(3, 4, 1.2, 12, [])).toBe(1.2);
  });
  it('a chain with runs of its own does not also earn its rest back', () => {
    expect(EARNING.has('swallow')).toBe(false);
    expect(STEERED.swallow).toBeGreaterThan(0);
  });
});
