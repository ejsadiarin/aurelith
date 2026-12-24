import { describe, expect, it } from 'vitest';
import type { Stir } from '../src/world/creatures/brain';
import { RANGE, Small, type SmallKind, type Where } from '../src/world/creatures/flutter';
import { mulberry32 } from '../src/world/noise';

const still: Stir = { x: 0, y: 0, z: 0, speed: 0, bang: null };
/** Meadow west of x = 0, a pond a metre deep east of it, dry again past 30. */
const place: Where = { ground: (x) => (x > 0 && x < 30 ? -1 : 0.1), water: (x) => (x > 0 && x < 30 ? 0 : -Infinity), suits: (kind, x) => (kind === 'koi' ? (x > 0 && x < 30 ? 1 : 0) : 1) };
const flock = (kind: SmallKind, n = 8): Small[] => {
  const rnd = mulberry32(7);
  return Array.from({ length: n }, () => new Small(kind, rnd));
};
const live = (all: Small[], seconds: number, stir: Stir, each?: (s: Small) => void, where = place): void => {
  for (let t = 0; t < seconds; t += 1 / 60) for (const s of all) {
    s.update(1 / 60, stir, where);
    each?.(s);
  }
};

describe('small life (#140)', () => {
  it.each(['butterfly', 'moth', 'dragonfly', 'koi', 'glow'] as const)('%s: there within 20 s, near the viewer, never jumping while seen', (kind) => {
    const all = flock(kind);
    const last = new Map<Small, [number, number, number, number]>();
    live(all, 60, still, (s) => {
      const was = last.get(s);
      if (was && was[3] > 0.03 && s.shown > 0.03) expect(Math.hypot(s.x - was[0], s.y - was[1], s.z - was[2])).toBeLessThan(0.25);
      last.set(s, [s.x, s.y, s.z, s.shown]);
      if (s.shown > 0.03) expect(Math.hypot(s.x, s.z)).toBeLessThan(RANGE[kind].far + 9);
    });
    expect(all.filter((s) => s.shown > 0.8).length).toBeGreaterThanOrEqual(5);
  });
  it('koi keep to deep water, under its surface', () => {
    live(flock('koi'), 90, still, (s) => {
      if (s.shown < 0.05) return;
      expect(s.x).toBeGreaterThan(0);
      expect(s.x).toBeLessThan(30);
      expect(s.y).toBeLessThan(0.02);
      expect(s.y).toBeGreaterThan(-1);
    });
  });
  it('butterflies settle now and then, and leave when someone runs by', () => {
    const all = flock('butterfly', 14);
    const rested = new Set<Small>();
    live(all, 60, still, (s) => s.state === 'rest' && rested.add(s));
    expect(rested.size).toBeGreaterThan(5);
    const one = all.find((s) => s.state === 'rest')!;
    one.update(1 / 60, { ...still, x: one.x + 1, z: one.z, speed: 5 }, place);
    expect(one.state).toBe('go');
  });
  it('all are gone where nothing suits them, and turn up again round someone who moved on', () => {
    const all = flock('butterfly');
    live(all, 20, still);
    live(all, 10, { ...still, x: 400 });
    expect(all.filter((s) => s.shown > 0.5 && Math.abs(s.x - 400) < 30).length).toBeGreaterThan(4);
    live(all, 10, { ...still, x: 400 }, undefined, { ...place, suits: () => 0 });
    expect(all.every((s) => s.shown < 0.03)).toBe(true);
  });
});
