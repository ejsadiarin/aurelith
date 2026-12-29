import { describe, expect, it } from 'vitest';
import {
  buildShotPath,
  createShotPath,
  groundRun,
  pathAtParam,
  pathEnd,
  pathHit,
  pathPointAt,
  truncatePath,
  type PathWorld,
  type ShotRequest,
  type TravelSpell,
} from '../src/game/aimPath';
import { AIM_SHAPES, SKILL_RANGE, createAimResult, rasenganPoint, resolveAim, type PathPoint } from '../src/game/aimShapes';
import { SPELLS } from '../src/game/content';

/** #96: the one path the preview draws, the effect flies and the hit test measures. */
const p = (x: number, y: number, z: number): PathPoint => ({ x, y, z });
const flat: PathWorld = { ground: () => 0, solid: () => 1 };

function shot(spell: TravelSpell, aim: PathPoint, more: Partial<ShotRequest> = {}, world = flat) {
  return buildShotPath({ spell, charged: false, from: p(0, (more.heroY ?? 0) + 1.7, 0), aim, heroY: 0, ...more }, world, createShotPath());
}

/** A 1.8 m body standing on the ground at (x, z). */
const body = (path: ReturnType<typeof createShotPath>, x: number, z: number, reach: number) => pathHit(path, x, 0.4, 1.4, z, reach);

describe('level fire (#96)', () => {
  it('raises a ground point near the feet to body height instead of diving into the soil', () => {
    const path = shot('zoltraak', p(0, 0, 3));
    const end = pathEnd(path, p(0, 0, 0));
    expect(end.z).toBeCloseTo(3, 3);
    expect(end.y).toBeCloseTo(1.05, 3);
    expect(path.end).toBe('point');
  });

  it('flies a through shot on at body height, riding a rise', () => {
    const hill: PathWorld = { ground: (_x, z) => (z > 10 ? Math.min(1.5, (z - 10) * 0.2) : 0), solid: () => 1 };
    const path = shot('beam', p(0, 0, 6), {}, hill);
    expect(path.length).toBeCloseTo(SKILL_RANGE.beam.short, 1);
    const far = pathPointAt(path, 18, p(0, 0, 0));
    expect(far.y - hill.ground(far.x, far.z)).toBeCloseTo(1.1, 2);
  });

  it('goes straight over a hollow instead of down through it (#242)', () => {
    const hollow: PathWorld = { ground: (_x, z) => (z > 4 && z < 16 ? -2 : 0), solid: () => 1 };
    const path = shot('beam', p(0, 0, 18), {}, hollow);
    for (const d of [2, 6, 10, 14, 18]) {
      expect(pathPointAt(path, d, p(0, 0, 0)).y).toBeGreaterThan(1);
      expect(pathPointAt(path, d, p(0, 0, 0)).y).toBeLessThan(1.75);
    }
  });

  it('keeps the slope of the ground to its mark, never up into the sky for a step before the feet (#242)', () => {
    const step: PathWorld = { ground: (_x, z) => (z > 1.5 ? 0.6 : 0), solid: () => 1 };
    const path = shot('purple', p(0, 0.6, 2), {}, step);
    expect(pathEnd(path, p(0, 0, 0)).y).toBeLessThan(0.6 + 1.2 + 0.06 * SKILL_RANGE.purple.short);
  });

  it('keeps an enemy hovered at its own height', () => {
    expect(pathEnd(shot('zoltraak', p(0, 1.0, 12)), p(0, 0, 0)).y).toBeCloseTo(1.0, 3);
  });
});

describe('3D fire from the air (#96)', () => {
  it('runs a straight diagonal to the ground point and ends there', () => {
    const path = shot('zoltraak', p(0, 0, 15), { heroY: 12 });
    const end = pathEnd(path, p(0, 0, 0));
    expect(end.y).toBeCloseTo(0, 3);
    expect(end.z).toBeCloseTo(15, 3);
    const mid = pathPointAt(path, path.length / 2, p(0, 0, 0));
    expect(mid.y).toBeCloseTo(13.7 / 2, 2);
  });

  it('a through shot stops where it meets the ground', () => {
    const path = shot('purple', p(0, 0, 15), { heroY: 12 });
    expect(path.end).toBe('surface');
    expect(pathEnd(path, p(0, 0, 0)).z).toBeCloseTo(15, 0);
  });

  it('hits what the diagonal passes and misses over a head', () => {
    const path = shot('beam', p(0, 0, 15), { heroY: 12 });
    expect(body(path, 0, 14, 2)).toBeGreaterThan(0);
    // Half way down it is 6 m up: a head at 1.8 m is safe.
    expect(body(path, 0, 7, 2)).toBe(-1);
  });
});

describe('range is honest (#96)', () => {
  const aims: Array<[TravelSpell, boolean, number]> = [
    ['zoltraak', false, SKILL_RANGE.zoltraak.short],
    ['zoltraak', true, SKILL_RANGE.zoltraak.charged],
    ['beam', false, SKILL_RANGE.beam.short],
    ['purple', false, SKILL_RANGE.purple.short],
    ['moonfang', false, SKILL_RANGE.moonfang.short],
    ['moonfang', true, SKILL_RANGE.moonfang.charged],
    ['cannon', false, SKILL_RANGE.cannon.short],
    ['gravity', false, SKILL_RANGE.gravity.short],
    ['rasengan', false, SKILL_RANGE.rasengan.short],
  ];
  it.each(aims)('%s (charged %s): 1 m inside is hit, 1 m past is not', (spell, charged, range) => {
    const path = shot(spell, p(0, 0, 200), { charged });
    expect(path.beyond).toBe(true);
    const from = p(path.xyz[0], path.xyz[1], path.xyz[2]);
    const end = pathEnd(path, p(0, 0, 0));
    expect(Math.hypot(end.x - from.x, end.y - from.y, end.z - from.z)).toBeLessThanOrEqual(range + 0.05);
    // Distance from the hand, along the flight.
    expect(body(path, 0, range - 1, 2)).toBeGreaterThan(0);
    expect(body(path, 0, range + 1, 2)).toBe(-1);
  });

  it('a tap ending just short of its range does not reach a body past it', () => {
    const range = SKILL_RANGE.zoltraak.short;
    const path = shot('zoltraak', p(0, 0, range - 0.3));
    expect(body(path, 0, range + 1, 2)).toBe(-1);
    expect(body(path, 0, range - 1, 2)).toBeGreaterThan(0);
  });

  it('is one table: shapes and descriptions read it', () => {
    const z = AIM_SHAPES.zoltraak.shape;
    expect(z.kind === 'line' && z.length).toBe(28);
    expect(z.kind === 'line' && z.chargedLength).toBe(82);
    expect(SPELLS.zoltraak.description).toContain('Range 28 m, 82 m charged.');
    expect(SPELLS.starfall.description).toContain(`Range ${SKILL_RANGE.starfall.short} m.`);
  });

  it('limits placed circles by 3D distance from the air', () => {
    const out = resolveAim('starfall', { heroX: 0, heroZ: 0, heroY: 12, facing: 0, cursorX: 0, cursorY: 0, cursorZ: 40, ratio: 0, novaScale: 1 }, createAimResult());
    expect(Math.hypot(out.pointZ, 12)).toBeCloseTo(22, 5);
    expect(out.clamped).toBe(true);
  });
});

describe('solids, bends and arcs (#96)', () => {
  const wall: PathWorld = { ground: () => 0, solid: (a, b) => (a.z <= 9 && b.z > 9 ? (9 - a.z) / (b.z - a.z) : 1) };

  it('ends at a wall and reaches nothing behind it', () => {
    const path = shot('zoltraak', p(0, 0, 20), {}, wall);
    expect(path.end).toBe('surface');
    expect(pathEnd(path, p(0, 0, 0)).z).toBeCloseTo(9, 1);
    expect(body(path, 0, 10, 2)).toBe(-1);
  });

  it('a boring art goes through it', () => {
    expect(pathEnd(shot('purple', p(0, 0, 20), {}, wall), p(0, 0, 0)).z).toBeGreaterThan(30);
  });

  it('a Zoltraak is one straight line, tap or long shot, whatever the ground does', () => {
    const hills: PathWorld = { ground: (_x, z) => Math.sin(z * 0.4) * 0.5, solid: () => 1 };
    for (const [charged, z, least] of [[false, 16, 15], [true, 16, 81]] as const) {
      const path = buildShotPath({ spell: 'zoltraak', charged, from: p(0, 1.7, 0), aim: p(3, hills.ground(3, z), z), heroY: 0 }, hills, createShotPath());
      const a = pathAtParam(path, 0, p(0, 0, 0));
      const b = pathEnd(path, p(0, 0, 0));
      for (const u of [0.2, 0.5, 0.8]) {
        const q = pathAtParam(path, u, p(0, 0, 0));
        expect(q.x).toBeCloseTo(a.x + (b.x - a.x) * u, 4);
        expect(q.y).toBeCloseTo(a.y + (b.y - a.y) * u, 4);
      }
      expect(path.length).toBeGreaterThan(least);
    }
  });

  it('a Rasengan flies the orb arc', () => {
    const path = shot('rasengan', p(0, 0, 12));
    const from = p(0, 1.7, 0);
    const to = pathEnd(path, p(0, 0, 0));
    const want = rasenganPoint(from, to, 0.5, p(0, 0, 0));
    const got = pathAtParam(path, 0.5, p(0, 0, 0));
    expect(got.z).toBeCloseTo(want.z, 4);
    expect(got.y).toBeCloseTo(want.y, 4);
  });

  it('truncates, and finds where a flight runs low', () => {
    const path = shot('beam', p(0, 0, 15), { heroY: 12 });
    const run = { from: 0, to: 0 };
    expect(groundRun(path, () => 0, 3, run)).toBe(true);
    expect(run.from).toBeGreaterThan(path.length * 0.6);
    expect(run.to).toBeCloseTo(path.length, 3);
    truncatePath(path, 0.5);
    expect(pathEnd(path, p(0, 0, 0)).z).toBeCloseTo(7.5, 1);
    expect(path.end).toBe('surface');
    expect(groundRun(path, () => 0, 3, run)).toBe(false);
  });
});
