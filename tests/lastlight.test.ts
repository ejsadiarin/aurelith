import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { regionAt } from '../src/world/regions';
import { Terrain, VALLEY_LAYOUT } from '../src/world/Terrain';
import { FOLK, MIRROR, TOWN, TOWN_START } from '../src/world/town';
import { LASTLIGHT, lastlightPlacements } from '../src/world/village/Lastlight';
import { Villagers } from '../src/world/village/Emberwick';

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
});
