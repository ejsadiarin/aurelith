import { describe, expect, it } from 'vitest';
import { CLEAVE, halfAt, slashHeight, slashMeets, slashOf } from '../src/combat/cleave';
import { LOCOMOTION } from '../src/game/Locomotion';

/** 900 px high, 50 degrees, the line hangs 9 m from the eye. */
const SIGHT = { height: 900, tan: Math.tan((25 * Math.PI) / 180), depth: 9 };
const at = (x: number, y: number) => ({ x, y });
const MAN = { radius: 0.45, tall: 1.75 };
/** Somebody `side` m beside its middle, `up` m off the ground. */
const hit = (s: NonNullable<ReturnType<typeof slashOf>>, side: number, up = 0): boolean => slashMeets(s, side, MAN.radius, up - slashHeight(s), up + MAN.tall - slashHeight(s));

describe('Cleave as a flying slash (#257)', () => {
  const level = slashOf(at(200, 400), at(900, 400), SIGHT, 36)!;
  const upright = slashOf(at(500, 700), at(500, 100), SIGHT, 36)!;

  it('has the tilt of the line, from whichever end it was drawn', () => {
    expect(level.roll).toBeCloseTo(0);
    expect(Math.abs(upright.roll)).toBeCloseTo(Math.PI / 2);
    // Up to the right on the screen is up to the right in the world.
    expect(slashOf(at(100, 500), at(400, 200), SIGHT, 36)!.roll).toBeCloseTo(Math.PI / 4);
    expect(slashOf(at(400, 200), at(100, 500), SIGHT, 36)!.roll).toBeCloseTo(Math.PI / 4);
  });

  it('is as long as the line, within its limits; a twitch is none', () => {
    expect(slashOf(at(0, 0), at(20, 0), SIGHT, 36)).toBeNull();
    expect(slashOf(at(0, 0), at(60, 0), SIGHT, 36)!.half * 2).toBe(CLEAVE.shortest);
    // The screen is 2 · tan · depth metres high there.
    expect(level.half * 2).toBeCloseTo((700 / 900) * 2 * SIGHT.tan * SIGHT.depth);
  });

  it('looks as large as it was drawn all the way, until it is as long as it gets', () => {
    for (const head of [0, 6, 15]) expect(halfAt(level, head) / (SIGHT.depth + head)).toBeCloseTo((350 / 900) * 2 * SIGHT.tan);
    const wide = slashOf(at(0, 0), at(1900, 0), SIGHT, 36)!;
    expect(halfAt(wide, CLEAVE.range) * 2).toBe(CLEAVE.longest);
  });

  it('hits whoever stands in its way, and not whoever stands beside it', () => {
    expect(hit(level, 0)).toBe(true);
    expect(hit(level, level.half - 0.2)).toBe(true);
    expect(hit(level, level.half + 1)).toBe(false);
    expect(hit(upright, 0)).toBe(true);
  });

  it('a side-step answers an upright one, a jump a level one, and not the other way round', () => {
    const { velocity, gravity } = LOCOMOTION.jump;
    const top = (velocity * velocity) / (2 * gravity);
    expect(hit(upright, 1)).toBe(false);
    expect(hit(level, 1)).toBe(true);
    expect(hit(level, 0, top)).toBe(false);
    expect(hit(upright, 0, top)).toBe(true);
  });

  it('whoever it is aimed at is in its way at every tilt and length', () => {
    for (let roll = -Math.PI / 2; roll <= Math.PI / 2 + 1e-9; roll += Math.PI / 24) for (const half of [2, 4.5, 12, 20]) expect(hit({ roll, half, grow: 0 }, 0), `${roll.toFixed(2)} ${half}`).toBe(true);
  });

  it('a tilted one is low on one side and passes over a head on the other', () => {
    const tilted = slashOf(at(300, 650), at(700, 250), SIGHT, 36)!;
    expect(hit(tilted, -1)).toBe(true);
    expect(hit(tilted, tilted.half * 0.6)).toBe(false);
  });
});
