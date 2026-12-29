import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { regionAt } from '../src/world/regions';
import { Terrain, VALLEY_LAYOUT } from '../src/world/Terrain';
import { FOLK, MIRROR, TOWN, TOWN_START } from '../src/world/town';
import { LASTLIGHT, lastlightPlacements } from '../src/world/village/Lastlight';
import { type DrySpot, Villagers } from '../src/world/village/Emberwick';

describe('Lastlight (#233)', () => {
  const terrain = new Terrain(VALLEY_LAYOUT);
  it('lies level in the Long Green, and the start is on the stone circle', () => {
    expect(regionAt(TOWN.x, TOWN.z).id).toBe('long-green');
    const out = Math.hypot(TOWN_START.x - TOWN.x, TOWN_START.z - TOWN.z);
    expect(out).toBeGreaterThan(4.6);
    expect(out).toBeLessThan(TOWN.plaza);
    for (const p of lastlightPlacements()) expect(Math.abs(terrain.heightAt(p.x, p.z) - TOWN.level), `${p.kind} ${p.seed}`).toBeLessThan(1.2);
    expect(terrain.heightAt(MIRROR.x, MIRROR.z)).toBeLessThan(MIRROR.level);
  });
  it('its folk walk round the monument, never through it, and never get stuck', () => {
    const folk = new Villagers(() => 0, FOLK.length, LASTLIGHT);
    const focus = new THREE.Vector3(TOWN.x, 0, TOWN.z);
    const walked = folk.state().map(() => 0);
    let was = folk.state();
    for (let i = 0; i < 30 * 600; i++) {
      folk.update(1 / 30, i / 30, focus);
      const now = folk.state();
      now.forEach((v, k) => {
        expect(Math.hypot(v.x - TOWN.x, v.z - TOWN.z)).toBeGreaterThan(4.5);
        walked[k] += Math.hypot(v.x - was[k].x, v.z - was[k].z);
      });
      was = now;
    }
    for (const m of walked) expect(m).toBeGreaterThan(200);
  });
  it('in the rain most of them go under a roof, each to a place of their own, and come out when it eases (#139)', () => {
    const dry: DrySpot = (x, z, taken) => {
      for (let i = 0; i < 12; i++) {
        const spot = { x: x + 6, z: z + i * 1.2 };
        if (!taken.some((t) => Math.hypot(t.x - spot.x, t.z - spot.z) < 1.1)) return spot;
      }
      return null;
    };
    const folk = new Villagers(() => 0, FOLK.length, LASTLIGHT, dry);
    const focus = new THREE.Vector3(TOWN.x, 0, TOWN.z);
    const run = (seconds: number, rain: number): string[] => {
      for (let i = 0; i < 30 * seconds; i++) folk.update(1 / 30, i / 30, focus, rain);
      return folk.state().map((v) => v.mode);
    };
    expect(run(60, 0)).not.toContain('dry');
    expect(run(60, 0.8).filter((m) => m === 'dry').length).toBe(6);
    const under = folk.state().filter((v) => v.mode === 'dry');
    for (const a of under) for (const b of under) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.8);
    // Spoken to, they stay where it is dry.
    folk.greet(under[0].id, 0, 0);
    expect(folk.state()[under[0].id].mode).toBe('dry');
    expect(run(15, 0)).not.toContain('dry');
  });
});
