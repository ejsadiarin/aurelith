/** #89: the choreography of the basic attacks: smooth, inside the arms' reach, and doing what each weapon should. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BASIC_ANIMS } from '../src/combat/abilityAnims';
import { actionLength } from '../src/combat/AnimEvents';
import { SWINGS, type SwingSpec } from '../src/combat/swings';
import { FAMILY, WEAPON_FAMILIES, type WeaponFamily } from '../src/game/builds';
import { BODY, pathOf, swingPose } from '../src/visuals/anim/swingPath';

const all = WEAPON_FAMILIES.flatMap((family) => (SWINGS[family] ?? []).map((spec) => ({ family, spec })));
const pose = swingPose();
const DEG = 180 / Math.PI;
/** Which way the weapon points. */
const aimed = (spec: SwingSpec, t: number): THREE.Vector3 => new THREE.Vector3(0, 1, 0).applyQuaternion(pathOf(spec).sample(t, pose).rightQ);
/** Metres from the chest to a point `reach` up the weapon. */
const tip = (spec: SwingSpec, t: number, reach: number): THREE.Vector3 => aimed(spec, t).multiplyScalar(reach).add(pose.right);

describe('swing paths (#89)', () => {
  it.each(all)('$spec.id passes through its keys, in order, and ends with the attack', ({ family, spec }) => {
    const path = pathOf(spec);
    spec.keys.forEach((key, i) => {
      if (i > 0) expect(key.t).toBeGreaterThan(spec.keys[i - 1].t);
      path.sample(key.t, pose);
      expect(pose.right.distanceTo(new THREE.Vector3(...key.r))).toBeLessThan(1e-6);
      expect(aimed(spec, key.t).angleTo(new THREE.Vector3(...key.d).normalize()) * DEG).toBeLessThan(0.01);
    });
    const anim = BASIC_ANIMS[family].find((a) => a.swing === spec);
    expect(anim && actionLength(anim)).toBeCloseTo(path.length, 6);
    expect(spec.release + spec.active).toBeLessThan(path.length);
    // It is still playing when the next one may start, so a chain never drops to idle between.
    expect(path.length).toBeGreaterThan(FAMILY[family].basicCooldown);
  });

  it.each(all)('$spec.id never jumps: no hand moves faster than a whip', ({ spec }) => {
    const path = pathOf(spec);
    const last = new THREE.Vector3();
    const lastQ = new THREE.Quaternion();
    path.sample(0, pose);
    last.copy(pose.right);
    lastQ.copy(pose.rightQ);
    const dt = 1 / 240;
    for (let t = dt; t <= path.length + 0.05; t += dt) {
      path.sample(t, pose);
      expect(pose.right.distanceTo(last) / dt, `${t}`).toBeLessThan(24);
      expect((pose.rightQ.angleTo(lastQ) * DEG) / dt, `${t}`).toBeLessThan(4200);
      last.copy(pose.right);
      lastQ.copy(pose.rightQ);
      // An arm is 0.52 m plus the palm; the torso's turn carries the shoulder the rest.
      expect(pose.right.length(), `${t}`).toBeLessThan(0.72);
      if (spec.left === 'own') expect(pose.left.length(), `${t}`).toBeLessThan(0.72);
    }
  });

  it('samples the same whatever was sampled before it', () => {
    const spec = (SWINGS.greataxe as SwingSpec[])[1];
    const a = pathOf(spec).sample(0.61, swingPose());
    pathOf(spec).sample(1.2, pose);
    const b = pathOf(spec).sample(0.61, pose);
    expect(b.right.toArray()).toEqual(a.right.toArray());
    expect([...b.body]).toEqual([...a.body]);
  });
});

describe('what each weapon does (#89)', () => {
  const swings = (family: WeaponFamily): readonly SwingSpec[] => SWINGS[family] as readonly SwingSpec[];

  it('katana: two hands first, one hand after, each cut starting where the last ended', () => {
    const set = swings('katana');
    expect(set.map((s) => s.left)).toEqual(['haft', 'own', 'own', 'own']);
    for (let i = 1; i < set.length; i++) {
      const end = tip(set[i - 1], FAMILY.katana.basicCooldown, 0.9);
      expect(end.distanceTo(tip(set[i], 0, 0.9)), set[i].id).toBeLessThan(0.45);
    }
  });

  it('twin blades: right, left, both, at 0.3 s', () => {
    expect(swings('twinblades').map((s) => s.trail)).toEqual(['r', 'l', 'both']);
    expect(FAMILY.twinblades.basicCooldown).toBeCloseTo(0.3);
    const cross = swings('twinblades')[2];
    pathOf(cross).sample(0.19, pose);
    // Crossed: each hand on the other side; then torn open past the shoulders.
    expect(pose.right.x).toBeGreaterThan(pose.left.x);
    pathOf(cross).sample(0.31, pose);
    expect(pose.left.x - pose.right.x).toBeGreaterThan(0.8);
  });

  it('greataxe: both hands always, a long wind-up, a fast blow and a dead stop', () => {
    for (const spec of swings('greataxe')) {
      expect(spec.left).toBe('haft');
      expect(spec.release).toBeGreaterThan(0.55);
      const speed = (t: number): number => (aimed(spec, t).angleTo(aimed(spec, t + 0.02).clone()) * DEG) / 0.02;
      const blow = Math.max(...[-0.06, -0.04, -0.02, 0].map((d) => speed(spec.release + d)));
      expect(blow, spec.id).toBeGreaterThan(900);
      // The head hangs there, then is dragged back slowly.
      expect(speed(spec.release + 0.2), spec.id).toBeLessThan(blow * 0.12);
    }
  });

  it('spear: at least three thrusts, driven by the rear hand, one sweep at most, the longest melee reach', () => {
    const set = swings('spear');
    expect(set.filter((s) => s.thrust).length).toBeGreaterThanOrEqual(3);
    expect(set.filter((s) => !s.thrust).length).toBeLessThanOrEqual(1);
    for (const spec of set.filter((s) => s.thrust)) {
      const path = pathOf(spec);
      const cocked = path.sample(0.11, pose).right.z;
      const wide = pose.along;
      const out = path.sample(spec.release + 0.03, pose).right.z + pose.body[BODY.z];
      expect(out - cocked, spec.id).toBeGreaterThan(0.7);
      expect(pose.along, spec.id).toBeLessThan(wide - 0.2);
      expect(aimed(spec, spec.release).z, spec.id).toBeGreaterThan(0.95);
    }
    for (const family of WEAPON_FAMILIES) if (FAMILY[family].blade && family !== 'spear') expect(FAMILY.spear.basicRange).toBeGreaterThan(FAMILY[family].basicRange + 2);
  });

  it('staff and wand point at the enemy, level, as the shot leaves', () => {
    for (const family of ['staff', 'wand'] as const) {
      for (const spec of swings(family)) {
        // The shot reads the pose of the frame before the marker.
        for (const t of [spec.release - 1 / 60, spec.release]) {
          expect(aimed(spec, t).angleTo(new THREE.Vector3(0, 0, 1)) * DEG, spec.id).toBeLessThan(12);
          expect(pathOf(spec).sample(t, pose).aim, spec.id).toBeGreaterThan(0.9);
        }
        expect(spec.trail).toBeUndefined();
      }
    }
  });

  it('bare hands: upright, small, the hand out in front', () => {
    for (const spec of swings('runehands')) {
      const path = pathOf(spec);
      for (let t = 0; t <= path.length; t += 0.02) {
        const { body } = path.sample(t, pose);
        expect(Math.abs(body[BODY.yaw]) * DEG).toBeLessThan(16);
        expect(Math.abs(body[BODY.lean]) * DEG).toBeLessThan(5);
        expect(body[BODY.drop]).toBe(0);
      }
      expect(path.sample(spec.release, pose).right.z, spec.id).toBeGreaterThan(0.4);
    }
  });
});
