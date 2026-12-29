import { describe, expect, it } from 'vitest';
import { ROADS, inland } from '../src/world/atlas';
import { BELL, OUTCROPS, bellGround, bellGrass, bellPaved, bellView } from '../src/world/highbell';

describe('the Bell Coast (#239)', () => {
  const { bridge, court, hill } = BELL;

  it('leads the road level onto the bridge', () => {
    const road = ROADS.find((r) => r.points.some(([x, z]) => Math.hypot(x - bridge.to, z - bridge.z) < 6));
    expect(road, 'a road ends at the bridge').toBeDefined();
    // Past the road's last point too: it is graded over a stretch.
    for (let x = bridge.to + 18; x >= bridge.to - 5; x -= 1) {
      expect(Math.abs(bellGround(x, bridge.z, 3, inland(x, bridge.z)) - court.level), `x ${x}`).toBeLessThan(0.8);
    }
  });

  it('keeps water under the middle of the bridge and dry ground at the court', () => {
    expect(inland((bridge.from + bridge.to) / 2, bridge.z)).toBeLessThan(0);
    expect(bellGround(court.x, court.z, 3, inland(court.x, court.z))).toBeCloseTo(court.level - 0.12, 1);
  });

  it('lifts the hill over the land around it', () => {
    expect(bellGround(hill.x, hill.z, 4)).toBeGreaterThan(24);
  });

  it('grows nothing on the paving, under the rocks, or tall in the views', () => {
    expect(bellPaved(court.x, court.z)).toBe(true);
    expect(bellGrass(court.x, court.z)).toBe(0);
    for (const [x, z] of OUTCROPS) expect(bellPaved(x, z)).toBe(true);
    expect(bellView(-450, 655)).toBe(true);
  });

  it('leaves the road free of rocks', () => {
    for (const { points, wide } of ROADS) {
      for (let i = 1; i < points.length; i++) {
        const [[ax, az], [bx, bz]] = [points[i - 1], points[i]];
        for (const [x, z, k] of OUTCROPS) {
          const t = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)));
          expect(Math.hypot(x - ax - (bx - ax) * t, z - az - (bz - az) * t), `rock ${x},${z}`).toBeGreaterThan((wide ?? 1.6) + k * 0.9);
        }
      }
    }
  });
});
