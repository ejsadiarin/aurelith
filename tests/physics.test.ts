import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CharacterMover, LAYER, Physics, RAPIER, SLIGHT, initPhysics } from '../src/physics/Physics';
import { Terrain } from '../src/world/Terrain';
import { BODIES_PER_FRAME, DebrisField } from '../src/world/Debris';

beforeAll(async () => {
  await initPhysics();
});

function settle(physics: Physics, seconds: number, debris?: DebrisField): void {
  for (let t = 0; t < seconds; t += 1 / 60) {
    physics.step(1 / 60);
    debris?.update(1 / 60);
  }
}

describe('physics (#5)', () => {
  const terrain = new Terrain();

  it('heightfield matches heightAt (row/column convention)', () => {
    const physics = new Physics();
    physics.attachTerrain(terrain);
    physics.ensureTerrain(0, 0, 150);
    physics.step(1 / 60);
    let worst = 0;
    for (let i = 0; i < 400; i++) {
      const x = Math.sin(i * 12.9898) * 100;
      const z = Math.cos(i * 78.233) * 100;
      const y = physics.surfaceBelow(x, z, 80, 200, LAYER.TERRAIN);
      worst = Math.max(worst, Math.abs(y - terrain.heightAt(x, z)));
    }
    expect(worst).toBeLessThan(0.002);
    physics.dispose();
  });

  it('a ball dropped into a fresh crater rests within 5 cm of heightAt', () => {
    const local = new Terrain();
    const physics = new Physics();
    physics.attachTerrain(local);
    const x = 6;
    const z = -8;
    physics.ensureTerrain(x, z, 20);
    const before = local.heightAt(x, z);
    expect(local.carveCrater(x, z, 3.2, 1.1)).toBe(true);
    const floor = local.heightAt(x, z);
    expect(floor).toBeLessThan(before - 0.5);
    const t0 = performance.now();
    physics.rebuildTerrain();
    const rebuildMs = performance.now() - t0;
    // Generous for CI; the browser rebuild is logged by the debug HUD.
    expect(rebuildMs).toBeLessThan(25);
    const radius = 0.2;
    const body = physics.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x + 0.4, before + 3, z - 0.3));
    physics.world.createCollider(RAPIER.ColliderDesc.ball(radius).setCollisionGroups(0xffffffff), body);
    settle(physics, 5);
    const p = body.translation();
    const rest = p.y - radius;
    expect(Math.abs(rest - local.heightAt(p.x, p.z))).toBeLessThan(0.05);
    // It rolled to the bowl's bottom, not perched on the old surface.
    expect(rest).toBeLessThan(before - 0.5);
    physics.dispose();
  });

  it('the character mover slides along a wall instead of passing through', () => {
    const physics = new Physics();
    physics.attachTerrain(terrain);
    const y = terrain.heightAt(0, 0);
    // A 4 m wall across +x at x = 2.
    const wall = new Float32Array([
      2, y - 1, -2, 2.4, y - 1, -2, 2, y + 3, -2, 2.4, y + 3, -2,
      2, y - 1, 2, 2.4, y - 1, 2, 2, y + 3, 2, 2.4, y + 3, 2,
    ]);
    physics.addHull(wall, LAYER.STATIC);
    physics.step(1 / 60);
    const mover = new CharacterMover(physics, 0.38, 1.75, 0.36, LAYER.PLAYER, LAYER.DEBRIS);
    const pos = new THREE.Vector3(0, y, 0);
    const out = new THREE.Vector3();
    for (let i = 0; i < 120; i++) {
      // Push diagonally into the wall: x is blocked, z slides.
      mover.move(pos, 0.12, 0.05, out);
      pos.set(out.x, terrain.heightAt(out.x, out.z), out.z);
      // Beside the wall the capsule (r 0.38) never overlaps it; past its end it may round the corner.
      if (pos.z < 2) expect(pos.x).toBeLessThan(2 - 0.3);
    }
    expect(pos.z).toBeGreaterThan(2);
    mover.dispose();
    physics.dispose();
  });

  it('a dash goes through a fence and stops at a wall; a walk stops at the fence; none ends inside it (#255)', () => {
    const physics = new Physics();
    const wall = (x: number, half: number, filter?: number): void => {
      const points: number[] = [];
      for (const dx of [-half, half]) for (const y of [0, 2]) for (const z of [-3, 3]) points.push(x + dx, y, z);
      physics.addHull(new Float32Array(points), LAYER.PROP, 0.8, filter);
    };
    wall(3, 0.1, SLIGHT);
    wall(8, 0.1);
    const mover = new CharacterMover(physics, 0.38, 1.75, 0.36, LAYER.PLAYER, LAYER.DEBRIS);
    physics.step(1 / 60);
    const feet = new THREE.Vector3();
    const out = new THREE.Vector3();
    const flat = (): number => 0;
    expect(mover.move(feet, 12, 0, out).x).toBeCloseTo(2.47, 1);
    expect(mover.trace(feet, 12, 0, flat, out).x).toBeCloseTo(7.47, 1);
    expect(mover.trace(feet, 3, 0, flat, out).x).toBeGreaterThan(3.4);
    const cast = (by?: number): number => 12 * physics.sphereCast(new THREE.Vector3(0, 1, 0), new THREE.Vector3(12, 1, 0), 0.4, LAYER.PROP, by);
    expect(cast()).toBeCloseTo(2.5, 1);
    expect(cast(LAYER.DASH)).toBeCloseTo(7.5, 1);
    mover.dispose();
    physics.dispose();
  });

  it('debris piles, rests, and clears without leaking bodies across resets', () => {
    const local = new Terrain();
    const physics = new Physics();
    physics.attachTerrain(local);
    const debris = new DebrisField(local, physics);
    debris.setBudget(400);
    const baseline = physics.world.bodies.len();
    const counts: number[] = [];
    for (let round = 0; round < 5; round++) {
      const y = local.heightAt(10, 10);
      const spawned =
        debris.spawn({ x: 10, y: y + 0.5, z: 10, count: 150, colors: [0x887766], material: 'stone', spread: 1.5 }) +
        debris.spawn({ x: 10, y: y + 0.5, z: 10, count: 150, colors: [0x775533], material: 'wood', spread: 1.5 });
      expect(spawned).toBe(300);
      // #27: only so many new bodies a frame; the rest arrive over the next updates.
      expect(physics.world.bodies.len()).toBe(baseline + BODIES_PER_FRAME);
      for (let frame = 0; frame < Math.ceil(300 / BODIES_PER_FRAME); frame++) debris.update(1 / 60);
      expect(physics.world.bodies.len()).toBe(baseline + 300);
      settle(physics, round === 0 ? 6 : 1.5, debris);
      debris.clear();
      counts.push(physics.world.bodies.len());
    }
    expect(new Set(counts).size).toBe(1);
    expect(counts[0]).toBe(baseline);
    debris.dispose();
    physics.dispose();
  });

  it('pieces stack on each other instead of sinking to the ground', () => {
    const local = new Terrain();
    const physics = new Physics();
    physics.attachTerrain(local);
    const debris = new DebrisField(local, physics);
    debris.setBudget(400);
    const y = local.heightAt(-4, 30);
    debris.spawn({ x: -4, y: y + 0.6, z: 30, count: 220, colors: [0x887766], material: 'stone', spread: 0.6, speed: 0.4, up: 0.5, size: 0.3 });
    settle(physics, 6, debris);
    let highest = -Infinity;
    physics.world.bodies.forEach((body) => {
      const t = body.translation();
      highest = Math.max(highest, t.y - local.heightAt(t.x, t.z));
    });
    // A pile, not a single layer of pebbles.
    expect(highest).toBeGreaterThan(0.45);
    debris.dispose();
    physics.dispose();
  });

  it('a budget below the active count recycles the oldest pieces', () => {
    const local = new Terrain();
    const physics = new Physics();
    physics.attachTerrain(local);
    const debris = new DebrisField(local, physics);
    debris.setBudget(120);
    const y = local.heightAt(0, 0);
    debris.spawn({ x: 0, y: y + 1, z: 0, count: 100, colors: [0x887766] });
    settle(physics, 1, debris);
    debris.spawn({ x: 0, y: y + 1, z: 0, count: 100, colors: [0x887766] });
    expect(debris.activeCount).toBe(120);
    for (let frame = 0; frame < Math.ceil(100 / BODIES_PER_FRAME); frame++) debris.update(1 / 60);
    expect(debris.bodyCount).toBe(120);
    debris.dispose();
    physics.dispose();
  });
});
