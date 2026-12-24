import { describe, expect, it } from 'vitest';
import { SurfaceField } from '../src/combat/elements/SurfaceField';
import { FROST, glacierSpecs, iceShardDamage, spearSeat } from '../src/combat/frost';
import { COVER, CoverField } from '../src/combat/elements/CoverField';
import { attackOf } from '../src/combat/elements/table';
import { TIDE, laneAt, lanePoint, laneRuns, prisonAnswer, prisonDamage, running, tideWave } from '../src/combat/waters';

const by = { owner: 0, team: 'dawn' as const, burn: 1 };
const dry = (): SurfaceField => new SurfaceField({ fuel: () => 1, water: () => 0 });

describe('Riptide (#101)', () => {
  it('its strips lie side by side ahead of the hero and widen as they run', () => {
    const w = tideWave(3, 5, 0.7);
    const p = { x: 0, z: 0 };
    const q = { x: 0, z: 0 };
    const out = { d: 0 };
    for (const d of [2, 9, 18]) {
      for (let i = 0; i < TIDE.riptide.lanes; i++) {
        lanePoint(w, i, d, p);
        expect(laneAt(w, p.x, p.z, out)).toBe(i);
        expect(out.d).toBeCloseTo(d, 4);
      }
    }
    const wide = (d: number): number => {
      lanePoint(w, 0, d, p);
      lanePoint(w, TIDE.riptide.lanes - 1, d, q);
      return Math.hypot(p.x - q.x, p.z - q.z);
    };
    expect(wide(2)).toBeGreaterThan(5);
    expect(wide(18)).toBeGreaterThan(wide(2) * 1.6);
    // Behind the hero and beside the wave there is none of it.
    expect(laneAt(w, 3 + Math.cos(0.7) * 8, 5 - Math.sin(0.7) * 8, out)).toBe(-1);
  });

  it('a stopped strip leaves the others running', () => {
    const w = tideWave(0, 0, 0);
    expect(running(w)).toBe(TIDE.riptide.lanes);
    w.stop[4] = 6;
    expect(laneRuns(w, 4)).toBe(false);
    expect(running(w)).toBe(TIDE.riptide.lanes - 1);
  });
});

describe('Water Prison (#101)', () => {
  it('ends by a strong blow, lightning or cold; light blows leave it be', () => {
    expect(prisonAnswer('solar', false)).toBeNull();
    expect(prisonAnswer(null, false)).toBeNull();
    expect(prisonAnswer('stone', true)).toBe('struck');
    expect(prisonAnswer('storm', false)).toBe('storm');
    expect(prisonAnswer('frost', false)).toBe('ice');
  });

  it('lightning hurts the most, waiting it out the least', () => {
    const { storm, ice, struck, time } = { storm: prisonDamage('storm'), ice: prisonDamage('ice'), struck: prisonDamage('struck'), time: prisonDamage('time') };
    expect(storm).toBeGreaterThan(ice);
    expect(ice).toBeGreaterThan(struck);
    expect(struck).toBeGreaterThan(time);
  });
});

describe('pools (#101)', () => {
  it('a pool is every wet cell joined to where it is touched, and nothing beyond a gap', () => {
    const f = dry();
    const out = new Float32Array(900);
    f.paint('tide', 0, 0, 3, 1, by);
    f.paint('tide', 5, 0, 3, 1, by);
    const one = f.pool(-2, 0, 1, out);
    f.paint('tide', 20, 0, 3, 1, by);
    expect(f.pool(-2, 0, 1, out)).toBe(one);
    let far = 0;
    for (let i = 0; i < one; i++) far = Math.max(far, out[i * 2]);
    expect(far).toBeGreaterThan(6);
    expect(far).toBeLessThan(9);
    expect(f.pool(12.5, 0, 1, out)).toBe(0);
  });

  it('ice and fire are not water', () => {
    const f = dry();
    const out = new Float32Array(900);
    f.paint('tide', 0, 0, 3, 1, by);
    f.paint('frost', 0, 0, 4, 1, by);
    f.paint('solar', 8, 0, 3, 1, by);
    expect(f.pool(0, 0, 3, out)).toBe(0);
    expect(f.pool(8, 0, 3, out)).toBe(0);
  });

  it('Tide magic is water, and rain itself reacts with nobody', () => {
    for (const art of ['riptide', 'waterprison', 'rainfall']) {
      expect(attackOf(art)?.element).toBe('tide');
      expect(attackOf(art)?.ground).toBe(1);
    }
    expect(attackOf('rainfall')?.potency).toBe(0);
  });
});

describe('Glacier (#101)', () => {
  it('stands side by side across the aim, level on top', () => {
    const specs = glacierSpecs(0, 10, 0, 1);
    expect(specs).toHaveLength(FROST.glacier.segments);
    // Bastion's own arc: as wide, as bowed, as tall.
    expect([FROST.glacier.width, FROST.glacier.bow, FROST.glacier.height]).toEqual([COVER.stone.width, COVER.stone.bow, COVER.stone.height]);
    expect(new Set(specs.map((s) => s.height)).size).toBe(1);
    for (let i = 1; i < specs.length; i++) expect(Math.hypot(specs[i].x - specs[i - 1].x, specs[i].z - specs[i - 1].z)).toBeLessThan(specs[i].halfWidth + specs[i - 1].halfWidth);
    expect(glacierSpecs(0, 0, 0, 1, 16).length).toBeLessThanOrEqual(COVER.maxSegments);
  });

  it('remembers what broke it: fire melts, stone bursts', () => {
    const cover = new CoverField();
    const c = cover.raise('ice', glacierSpecs(0, 10, 0, 1), 0, 'dawn', () => 0, { look: 'glacier', hp: FROST.glacier.hp })!;
    cover.update(1);
    const by: string[] = [];
    cover.onBreak = (w) => by.push(w.by);
    expect(cover.strike(c, c.segments[2], 5, 'solar', 0, 0)).toBeGreaterThan(0);
    expect(cover.strike(c, c.segments[3], 2, 'stone', 0, 0)).toBe(0);
    cover.strike(c, c.segments[3], 6, 'stone', 0, 0);
    expect(by).toEqual(['solar', 'stone']);
    expect(iceShardDamage(0)).toBe(0);
    expect(iceShardDamage(9)).toBe(FROST.glacier.most);
  });

  it('its foot is ice though the ground was dry; fire there is left burning', () => {
    const f = dry();
    f.paint('solar', 6, 0, 2, 1, by);
    f.glaze(0, 0, 2, by);
    f.glaze(6, 0, 2, by);
    expect(f.contact(0, 0).kind).toBe('ice');
    expect(f.contact(6, 0).kind).toBe('burning');
  });
});

describe('Ice Spears (#101)', () => {
  it('hang in a fan over the shoulders, the middle one highest', () => {
    const at = Array.from({ length: FROST.icespears.count }, (_, i) => {
      const s = { right: 0, up: 0, back: 0 };
      spearSeat(i, s);
      return s;
    });
    expect(at[0].right).toBeCloseTo(-at[4].right, 6);
    expect(Math.max(...at.map((s) => s.up))).toBe(at[2].up);
  });
});
