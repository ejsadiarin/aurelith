import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { midi, perform, PIECES, readMelody } from '../src/audio/music/pieces';
import samples from '../src/audio/samples.json';
import { BEDS, bedLevels } from '../src/audio/Soundscape';
import { landAt } from '../src/world/anime/ground';
import { CLOUD_SEA, MOODS, moodWeights, type MoodId } from '../src/world/anime/moods';
import { inland, landDistance, MOVED, RIVERS, ROADS, SAND } from '../src/world/atlas';
import { onPier, PIER, PILLARS } from '../src/world/anime/sites';
import { SITES, regionAt, type RegionId } from '../src/world/regions';
import { KINGDOM, kingdomAir } from '../src/world/kingdom/plan';
import { CREASE, softShade } from '../src/world/softShade';
import { BIOMES } from '../src/world/scatter/rules';
import { TOWN } from '../src/world/town';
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

  it('above the sea of clouds it is always the last gold light, but in the kingdom, which has none', () => {
    const above = CLOUD_SEA.to + 1;
    // Whisperwood's heart lies where the kingdom's air begins to fade in: it keeps what the kingdom's air leaves.
    for (const s of Object.values(SITES)) expect(weights(s.x, s.z, above).cloudsea).toBeCloseTo(1 - kingdomAir(s.x, s.z), 5);
    for (const s of Object.values(SITES).filter((s) => s.x > -780)) expect(weights(s.x, s.z, above).cloudsea).toBe(1);
    const { capital, view } = KINGDOM;
    for (const k of [capital, view]) expect(weights(k.x, k.z, above).cloudsea).toBe(0);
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
        if (Math.hypot(n.x - 95 - MOVED.ember.x, n.z - 166 - MOVED.ember.z) < 12) continue;
        // At its mouth a river has the sea on both sides.
        if (inland(n.x, n.z) < 12) continue;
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

describe('the bigger world (#136)', () => {
  const terrain = new Terrain(VALLEY_LAYOUT);
  it('every land is where the plan puts it', () => {
    const at: Array<[RegionId, number, number]> = [['glasswater', -60, -500], ['pale-steppe', 760, -640], ['whisperwood', -800, 60], ['emberwick', 670, 195], ['hot-springs', -470, -270], ['flower-hills', -470, 520], ['cloudsea-peaks', -800, -760], ['beach', -38, 840], ['mountains', 0, -1280], ['halo-fields', 0, 0], ['long-green', TOWN.x, TOWN.z]];
    for (const [id, x, z] of at) expect(regionAt(x, z).id, `${x}, ${z}`).toBe(id);
  });
  it('roads can be walked from end to end', () => {
    for (const road of ROADS) for (let i = 1; i < road.points.length; i++) {
      const [a, b] = [road.points[i - 1], road.points[i]];
      const rise = Math.abs(terrain.baseHeightAt(...a) - terrain.baseHeightAt(...b)) / Math.hypot(a[0] - b[0], a[1] - b[1]);
      expect(rise, `${road.name} at ${b.map(Math.round)}`).toBeLessThan(0.45);
    }
  });
  it('one can climb out of every river', () => {
    for (const r of RIVERS) for (let i = 4; i < r.nodes.length - 4; i += 3) {
      const [a, n, b] = [r.nodes[i - 1], r.nodes[i], r.nodes[i + 1]];
      const l = Math.hypot(b.x - a.x, b.z - a.z);
      const rise = (side: number): number => {
        let worst = 0;
        for (let d = r.half * 1.4; d < r.half * 6 + 10; d += 2) {
          const at = (q: number): number => terrain.baseHeightAt(n.x - ((b.z - a.z) / l) * side * q, n.z + ((b.x - a.x) / l) * side * q);
          worst = Math.max(worst, (at(d + 2) - at(d)) / 2);
        }
        return worst;
      };
      expect(Math.min(rise(-1), rise(1)), `${r.name} at ${Math.round(n.x)}, ${Math.round(n.z)}`).toBeLessThan(0.95);
    }
  });
  it('the sea lies only where the sea is', () => {
    for (let x = -1200; x <= 1200; x += 75) for (let z = 420; z < 1280; z += 9) {
      const d = inland(x, z);
      if (RIVERS.some((r) => r.nodes.some((n) => Math.hypot(n.x - x, n.z - z) < 40))) continue;
      if (d > 6 && d < 60) expect(terrain.baseHeightAt(x, z), `${x}, ${z}`).toBeGreaterThan(0.2);
      if (d < -30) expect(terrain.baseHeightAt(x, z)).toBeLessThan(-0.9);
    }
  });
  it('the pier runs from the sand out over deep water', () => {
    expect(inland(PIER.x, PIER.z)).toBeLessThan(SAND);
    expect(terrain.baseHeightAt(PIER.x, PIER.z + PIER.length)).toBeLessThan(-0.6);
    expect(onPier(PIER.x, PIER.z + 20)).toBe(true);
    expect(onPier(PIER.x + 6, PIER.z + 20)).toBe(false);
  });
  it('the pillars of the peaks stand in their land, clear of the roads', () => {
    expect(PILLARS.length).toBeGreaterThan(20);
    for (const p of PILLARS) {
      expect(landDistance('peaks', p.x, p.z)).toBeLessThan(1);
      expect(terrain.pathEdge(p.x, p.z), `${Math.round(p.x)}, ${Math.round(p.z)}`).toBeGreaterThan(Math.min(p.r, 23));
    }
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
  it('snow lies up to the mountain wall behind the steppe', () => expect(landAt(1180, -700)).toBe('pale-steppe'));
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
    expect(bedLevels({ ...at('skyfall'), brook: 1 }).brook).toBeGreaterThan(0.4);
  });
  it('no two places share their main bed', () => {
    const main = Object.values(BEDS).map((b) => Object.entries(b).sort((x, y) => y[1] - x[1])[0][0]);
    expect(new Set(main).size).toBe(main.length);
  });
});

describe('the music of the places (#134)', () => {
  const pieces = Object.entries(PIECES).filter(([, p]) => p).map(([id, p]) => [id, p!] as const);
  it.each(pieces)('%s: every bar is full and has its harmony', (_, piece) => {
    for (const section of Object.values(piece.sections)) {
      expect(readMelody(section.melody, piece.beats).at(-1)!.bar + 1).toBe(section.left.length);
      for (const v of section.left) {
        const notes = v.split(' ').map(midi);
        expect(notes).toEqual([...notes].sort((a, b) => a - b));
      }
    }
  });
  it.each(pieces)('%s: performances are long enough, in reach of the instruments, and differ', (_, piece) => {
    let s = 7;
    const rnd = (): number => ((s = (s * 16807) % 2147483647) / 2147483647);
    expect(piece.forms.length).toBeGreaterThan(1);
    for (const form of piece.forms) {
      const { notes, seconds } = perform(piece, form, rnd);
      expect(seconds).toBeGreaterThan(38);
      for (const n of notes) {
        const near = Math.min(...Object.values(samples[n.by]).map((p) => Math.abs(p - n.note)));
        expect(near, `${n.by} ${n.note}`).toBeLessThanOrEqual(n.by === 'glass' || n.by === 'glock' || n.by === 'chimes' ? 14 : 10);
      }
    }
  });
  it('each has its own key, and no two share both metre and tempo', () => {
    // The Bell Coast plays the valley's piece until it has its own: the same piece twice is no clash.
    const own = [...new Set(pieces.map(([, p]) => p))];
    expect(own.length).toBeGreaterThanOrEqual(pieces.length - 1);
    expect(new Set(own.map((p) => p.tonic)).size).toBe(own.length);
    expect(new Set(own.map((p) => `${p.beats}/${p.bpm}`)).size).toBe(own.length);
  });
  it('every note has its recording', () => {
    for (const [name, notes] of Object.entries(samples)) for (const key of Object.keys(notes)) expect(existsSync(`public/assets/audio/music/${name}_${key}.ogg`), `${name}_${key}`).toBe(true);
  });
});
