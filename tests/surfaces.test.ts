import { describe, expect, it } from 'vitest';
import { SURFACE, SurfaceField, type PaintSource } from '../src/combat/elements/SurfaceField';

const rock = { fuel: () => 0, water: () => 0 };
const grass = { fuel: () => 1, water: () => 0 };
const hero: PaintSource = { owner: 0, team: 'dawn', burn: 5 };
const run = (f: SurfaceField, seconds: number): void => {
  for (let i = 0; i < Math.round(seconds * 60); i++) f.update(1 / 60);
};

describe('SurfaceField', () => {
  it('paints fire, water and rime; nothing where nothing was painted', () => {
    const f = new SurfaceField(rock);
    f.paint('solar', 0, 0, 3, 1, hero);
    f.paint('tide', 20, 0, 3, 1, hero);
    f.paint('frost', 40, 0, 3, 1, hero);
    expect(f.sample(0, 0).burning).toBeGreaterThan(0.9);
    expect(f.sample(20, 0).wet).toBeGreaterThan(0.9);
    expect(f.sample(40, 0).ice).toBeGreaterThan(0.2);
    // Rime is too thin to slip on.
    expect(f.contact(40, 0).kind).toBeNull();
    expect(f.sample(10, 0)).toEqual({ burning: 0, wet: 0, ice: 0, steam: 0 });
    expect(f.contact(0, 0)).toMatchObject({ kind: 'burning', burn: 5, owner: 0, team: 'dawn' });
  });

  it('Frost on wet = ice; it thaws back to a puddle, then dries', () => {
    const f = new SurfaceField(rock);
    f.paint('tide', 0, 0, 3, 1, hero);
    const r = f.paint('frost', 0, 0, 3, 1, hero);
    expect(r.reaction).toBe('freeze');
    expect(f.contact(0, 0).kind).toBe('ice');
    run(f, SURFACE.ice + 0.3);
    expect(f.contact(0, 0).kind).toBe('wet');
    run(f, 12);
    expect(f.cells).toBe(0);
    expect(f.patchCount).toBe(0);
  });

  it('Solar on ice = wet', () => {
    const f = new SurfaceField(rock);
    f.paint('tide', 0, 0, 3, 1, hero);
    f.paint('frost', 0, 0, 3, 1, hero);
    expect(f.paint('solar', 0, 0, 3, 1, hero).reaction).toBe('melt');
    expect(f.contact(0, 0).kind).toBe('wet');
  });

  it('Tide on burning = steam that blocks sight, and Gale clears it', () => {
    const f = new SurfaceField(rock);
    f.paint('solar', 0, 0, 4, 1, hero);
    const r = f.paint('tide', 0, 0, 4, 1, hero);
    expect(r.reaction).toBe('steam');
    expect(f.sample(0, 0).burning).toBe(0);
    expect(f.sightBlocked(-10, 0, 10, 0)).toBe(true);
    expect(f.sightBlocked(-10, 12, 10, 12)).toBe(false);
    expect(f.paint('gale', 0, 0, 5, 1, hero).reaction).toBe('disperse');
    expect(f.sightBlocked(-10, 0, 10, 0)).toBe(false);
  });

  it('a gale drags steam away from beside its path, not only on it', () => {
    const f = new SurfaceField();
    f.cloud(2.5, 0, 0.6, hero);
    expect(f.sample(2.5, 0).steam).toBeGreaterThan(0.3);
    f.paint('gale', 0, 0, 0.8, 1, hero);
    expect(f.sample(2.5, 0).steam).toBe(0);
  });

  it('Gale spreads fire outward', () => {
    const f = new SurfaceField(grass);
    f.paint('solar', 0, 0, 3, 1, hero);
    const before = f.cells;
    const r = f.paint('gale', 0, 0, 4, 1, hero);
    expect(r.reaction).toBe('spread');
    expect(f.cells).toBeGreaterThan(before * 1.4);
    expect(f.contact(4, 0).kind).toBe('burning');
  });

  it('Void erases everything', () => {
    const f = new SurfaceField(rock);
    f.paint('solar', 0, 0, 3, 1, hero);
    expect(f.paint('void', 0, 0, 5, 1, hero).reaction).toBe('erase');
    run(f, 0.2);
    expect(f.cells).toBe(0);
  });

  it('grass burns longer than rock', () => {
    const lifetime = (ground: typeof rock): number => {
      const f = new SurfaceField(ground);
      f.paint('solar', 0, 0, 2, 1, hero);
      let t = 0;
      while (f.cells > 0 && t < 30) {
        f.update(0.1);
        t += 0.1;
      }
      return t;
    };
    expect(lifetime(grass)).toBeGreaterThan(lifetime(rock) * 1.6);
  });

  it('streams and ponds count as wet, freeze over, and put fire out', () => {
    const f = new SurfaceField({ fuel: () => 1, water: (x) => (x > 0 ? 1 : 0) });
    expect(f.contact(5, 0).kind).toBe('wet');
    expect(f.contact(-5, 0).kind).toBeNull();
    expect(f.paint('solar', 5, 0, 2, 1, hero).reaction).toBe('steam');
    expect(f.paint('frost', 5, 0, 2, 1, hero).reaction).toBe('freeze');
    expect(f.contact(5, 0).kind).toBe('ice');
    run(f, SURFACE.ice + 1);
    expect(f.contact(5, 0).kind).toBe('wet');
    expect(f.cells).toBe(0);
  });

  it('merges repaints, and stays inside its caps', () => {
    const f = new SurfaceField(rock);
    for (let i = 0; i < 40; i++) f.paint('solar', 0.1 * i, 0, 2, 1, hero);
    expect(f.patchCount).toBeLessThanOrEqual(3);
    for (let i = 0; i < 400; i++) f.paint(i % 2 ? 'solar' : 'tide', (i % 20) * 12, Math.floor(i / 20) * 12, 5, 1, hero);
    expect(f.patchCount).toBeLessThanOrEqual(SURFACE.maxPatches);
    expect(f.cells).toBeLessThanOrEqual(SURFACE.maxCells);
    run(f, 20);
    expect(f.cells).toBe(0);
    expect(f.patchCount).toBe(0);
  });

  it('a line is one patch, and a second line is another', () => {
    const f = new SurfaceField(rock);
    f.paintLine('tide', 0, 0, 0, 30, 1.2, 1, hero);
    expect(f.patchCount).toBe(1);
    expect(f.patchInfo()[0].z).toBeCloseTo(15);
    f.paintLine('solar', 10, 0, 10, 30, 1.2, 1, hero);
    f.paintLine('void', 40, 0, 40, 30, 1.2, 1, hero);
    expect(f.patchCount).toBe(2);
    expect(f.paintLine('frost', 0, 0, 0, 30, 1.2, 1, hero).reaction).toBe('freeze');
    run(f, 20);
    expect(f.patchCount).toBe(0);
  });

  it('tells the view which tiles changed, once, and nothing while still', () => {
    const f = new SurfaceField(rock);
    f.paint('tide', 0, 0, 2, 1, hero);
    const rects: number[][] = [];
    f.flushDirty((...r) => rects.push(r));
    expect(rects.length).toBeGreaterThan(0);
    expect(rects.some(([x0, z0, x1, z1]) => x0 <= 0 && z0 <= 0 && x1 >= 0 && z1 >= 0)).toBe(true);
    run(f, 1);
    expect(f.flushDirty(() => undefined)).toBe(0);
  });

  it('is deterministic', () => {
    const play = (): unknown[] => {
      const f = new SurfaceField(grass);
      f.paint('solar', 3, 2, 4, 1, hero);
      run(f, 1);
      f.paint('gale', 4, 2, 4, 1, hero);
      run(f, 1);
      f.paint('tide', 6, 2, 2, 1, hero);
      const out: unknown[] = [];
      f.forEachCell((...c) => out.push(c));
      return out;
    };
    expect(play()).toEqual(play());
  });
});
