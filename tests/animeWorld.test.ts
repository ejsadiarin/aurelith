import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { bedLevels, phrase, TUNES } from '../src/audio/Soundscape';
import { landAt } from '../src/world/anime/ground';
import { CLOUD_SEA, MOODS, moodWeights, type MoodId } from '../src/world/anime/moods';
import { SITES } from '../src/world/regions';
import { CREASE, softShade } from '../src/world/softShade';
import { BIOMES } from '../src/world/scatter/rules';
import { LOOKS, REGION_LOOKS } from '../src/world/scatter/looks';
import { BROOKS, brookAt, MERE, Terrain, VALLEY_LAYOUT } from '../src/world/Terrain';

const weights = (x: number, z: number, y = 0, zone: 'valley' | 'training' = 'valley'): Record<MoodId, number> => moodWeights(x, z, y, zone, {} as Record<MoodId, number>);
const sum = (w: Record<MoodId, number>): number => Object.values(w).reduce((a, b) => a + b, 0);

describe('moods (#128)', () => {
  it('each place has its own, and they always add up to one', () => {
    expect(weights(0, 12).skyfall).toBeCloseTo(1);
    expect(weights(SITES.glasswater.x, SITES.glasswater.z).sakura).toBeGreaterThan(0.95);
    expect(weights(SITES.emberwick.x, SITES.emberwick.z).hearth).toBeGreaterThan(0.95);
    expect(weights(SITES.whisperwood.x, SITES.whisperwood.z).glowcap).toBeGreaterThan(0.95);
    expect(weights(MERE.x, MERE.z).aurora).toBeGreaterThan(0.95);
    expect(weights(0, 0, 0, 'training').grounds).toBe(1);
    for (let i = 0; i < 400; i++) expect(sum(weights(((i * 37) % 520) - 260, ((i * 91) % 520) - 260, (i * 7) % 80))).toBeCloseTo(1, 5);
  });

  it('change by steps no larger than a few percent a metre', () => {
    let last = weights(110, -10);
    for (let x = 110; x < 250; x++) {
      const now = weights(x, -10);
      for (const id of Object.keys(MOODS) as MoodId[]) expect(Math.abs(now[id] - last[id])).toBeLessThan(0.3);
      last = now;
    }
  });

  it('above the sea of clouds it is always the last gold light', () => {
    for (const s of Object.values(SITES)) expect(weights(s.x, s.z, CLOUD_SEA.to + 1).cloudsea).toBe(1);
  });
});

describe('brooks and the mere (#128)', () => {
  const terrain = new Terrain(VALLEY_LAYOUT);
  const level = [0];
  it('water lies in its bed, between banks that hold it', () => {
    for (const { nodes, half } of BROOKS) {
      for (let i = 1; i < nodes.length - 1; i++) {
        const [a, n, b] = [nodes[i - 1], nodes[i], nodes[i + 1]];
        // Emberwick's lane crosses here on its bridge; the ramp cuts the bank.
        if (Math.hypot(n.x - 95, n.z - 166) < 12) continue;
        const l = Math.hypot(b.x - a.x, b.z - a.z);
        const [sx, sz] = [-(b.z - a.z) / l, (b.x - a.x) / l];
        expect(terrain.baseHeightAt(n.x, n.z)).toBeLessThan(n.level - 0.3);
        for (const side of [-1, 1]) {
          const [x, z] = [n.x + sx * side * half * 2.4, n.z + sz * side * half * 2.4];
          brookAt(nodes, x, z, level);
          expect(terrain.baseHeightAt(x, z)).toBeGreaterThan(level[0]);
        }
      }
    }
  });
  it('nothing grows in them', () => {
    for (const { nodes } of BROOKS) for (const n of nodes) expect(terrain.waterMask(n.x, n.z, 0.15)).toBeGreaterThan(0.9);
    expect(terrain.baseHeightAt(MERE.x, MERE.z)).toBeLessThan(MERE.level - 1.5);
  });
});

describe('looks (#128)', () => {
  it('every biome layer has something to wear', () => {
    for (const biome of BIOMES) for (const layer of biome.layers) {
      const list = REGION_LOOKS[biome.region][layer.kind];
      expect(list.length).toBeGreaterThan(0);
      for (const id of list) expect(LOOKS[id]).toBeDefined();
    }
  });
  it('snow lies up to the mountain wall behind the steppe', () => expect(landAt(275, -10)).toBe('pale-steppe'));
});

describe('soft shading (#128)', () => {
  const soup = (g: THREE.BufferGeometry): Float32Array => g.toNonIndexed().getAttribute('position').array as Float32Array;
  it('a ball is round, a box keeps its corners', () => {
    const ball = soup(new THREE.IcosahedronGeometry(1, 2));
    const s = softShade(ball, null, { crease: CREASE.rock });
    for (let i = 0; i < ball.length; i += 3) expect(s.normals[i] * ball[i] + s.normals[i + 1] * ball[i + 1] + s.normals[i + 2] * ball[i + 2]).toBeGreaterThan(0.99);
    const box = softShade(soup(new THREE.BoxGeometry(1, 1, 1)), null);
    for (let i = 0; i < box.normals.length; i += 3) expect(Math.max(...[0, 1, 2].map((k) => Math.abs(box.normals[i + k])))).toBeCloseTo(1);
    // Two of a box triangle's three sides are corners, the diagonal is not.
    const sides = [0, 1, 2].filter((k) => box.edge[k] < 65535 || box.edge[4 + k] < 65535 || box.edge[8 + k] < 65535);
    expect(sides.length).toBe(2);
  });
  it('a fresh cut stays sharp', () => {
    const box = soup(new THREE.BoxGeometry(1, 1, 1));
    const s = softShade(box, null, { caps: Int32Array.from([0, 6]) });
    for (let i = 0; i < 6; i++) expect([s.soft[i * 4], s.soft[i * 4 + 1], s.soft[i * 4 + 2]]).toEqual([0, 0, 0]);
  });
});

describe('soundscapes (#128)', () => {
  const at = (id: MoodId): Parameters<typeof bedLevels>[0] => ({ weights: { ...weights(0, 0), skyfall: 0, [id]: 1 }, brook: 0, shore: 0, fall: 0, homes: 0, calm: true });
  it('each place opens its own beds; water and hearths follow what is near', () => {
    expect(bedLevels(at('aurora')).coldwind).toBeGreaterThan(0.3);
    expect(bedLevels(at('hearth')).crickets).toBeGreaterThan(0.2);
    expect(bedLevels(at('skyfall')).brook).toBe(0);
    expect(bedLevels({ ...at('skyfall'), brook: 1 }).brook).toBeGreaterThan(0.5);
  });
  it('phrases stay in the scale and come home', () => {
    let s = 7;
    const rnd = (): number => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (const tune of Object.values(TUNES)) {
      if (!tune) continue;
      const home = Math.floor(tune.scale.length * 0.45);
      for (let i = 0; i < 40; i++) {
        const p = phrase(4 + (i % 6), tune.scale, rnd);
        for (const n of p) expect(tune.scale).toContain(n.note);
        expect([tune.scale[home], tune.scale[Math.min(tune.scale.length - 1, home + 2)]]).toContain(p[p.length - 1].note);
      }
    }
  });
});
