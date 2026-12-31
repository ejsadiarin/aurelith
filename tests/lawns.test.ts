import { describe, expect, it } from 'vitest';
import { lawnsOf } from '../src/world/kingdom/lawns';
import { KINGDOM, kingdomPlan, onAxis } from '../src/world/kingdom/plan';

const plan = kingdomPlan(() => KINGDOM.capital.level, 'built');
const made = lawnsOf(plan.paving, plan.city, () => KINGDOM.capital.level);

describe('lawns round the great market', () => {
  it('nothing planted there stands on a street or the square', () => {
    expect(made.stands.length).toBeGreaterThan(100);
    const on = made.stands.filter((s) =>
      plan.paving.some((p) => {
        if ('r' in p) return Math.hypot(s.x - p.x, s.z - p.z) < p.r && Math.hypot(s.x - p.x, s.z - p.z) > (p.hole ?? 0);
        return p.pts.slice(1).some(([bx, bz], k) => {
          const [ax, az] = p.pts[k];
          const [dx, dz] = [bx - ax, bz - az];
          const t = Math.min(1, Math.max(0, ((s.x - ax) * dx + (s.z - az) * dz) / (dx * dx + dz * dz)));
          return Math.hypot(s.x - ax - dx * t, s.z - az - dz * t) < p.half;
        });
      }),
    );
    expect(on).toEqual([]);
  });

  it('leaves the finished stretch of the first street alone', () => {
    const [x, z] = onAxis(394);
    expect(made.kerbs.filter(([a]) => Math.hypot(a[0] - x, a[1] - z) < 20)).toEqual([]);
  });

  it('kerbs run in short unbroken steps', () => {
    for (const [a, b] of made.kerbs) expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeLessThan(1.5);
  });
});
