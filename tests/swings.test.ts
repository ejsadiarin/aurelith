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

  /** Metres the weapon's point has to travel between one swing's end (as the next may start) and the next one's start. */
  const gap = (set: readonly SwingSpec[], i: number, family: WeaponFamily, hand: 'right' | 'left' = 'right'): number => {
    const point = (spec: SwingSpec, t: number): THREE.Vector3 => {
      pathOf(spec).sample(t, pose);
      return new THREE.Vector3(0, 0.9, 0).applyQuaternion(hand === 'right' ? pose.rightQ : pose.leftQ).add(pose[hand]);
    };
    return point(set[i - 1], FAMILY[family].basicCooldown).distanceTo(point(set[i], 0));
  };
  const facing = (spec: SwingSpec): number => {
    const path = pathOf(spec);
    let most = 0;
    for (let t = 0; t <= path.length; t += 0.01) most = Math.max(most, Math.abs(path.sample(t, pose).body[BODY.yaw]) * DEG);
    return most;
  };

  it('katana: one hand first, two hands to finish, each cut starting where the last ended', () => {
    const set = swings('katana');
    expect(set.map((s) => s.left)).toEqual(['own', 'own', 'own', 'haft']);
    for (let i = 1; i < set.length; i++) expect(gap(set, i, 'katana'), set[i].id).toBeLessThan(0.45);
    // The last one: a step, a clean stop, then stillness past the next press.
    const last = set[3];
    const path = pathOf(last);
    expect(path.sample(last.release + 0.04, pose).body[BODY.rightZ] - path.sample(0.09, pose).body[BODY.rightZ]).toBeGreaterThan(0.35);
    const at = aimed(last, 0.3).clone();
    const grip = pose.right.clone();
    for (let t = 0.3; t <= 0.54; t += 0.02) {
      expect(aimed(last, t).angleTo(at) * DEG).toBeLessThan(2);
      expect(pose.right.distanceTo(grip)).toBeLessThan(0.02);
    }
  });

  it('longsword: side to side, each cut from where the last ended, never her back to the enemy', () => {
    const set = swings('longsword');
    expect(set).toHaveLength(4);
    for (let i = 1; i < set.length; i++) expect(gap(set, i, 'longsword'), set[i].id).toBeLessThan(0.45);
    for (const spec of set) expect(facing(spec), spec.id).toBeLessThan(85);
    // The fourth crosses from her left to her right and ends side on, the left shoulder ahead.
    const last = set[3];
    expect(tip(last, 0, 0.9).x).toBeGreaterThan(0.8);
    expect(tip(last, 0.3, 0.9).x).toBeLessThan(-1);
    expect(pose.body[BODY.yaw] * DEG).toBeLessThan(-50);
  });

  it.each([...swings('longsword'), ...swings('katana')])('$id: the whole body turns, hips first, then shoulders (#99)', (spec) => {
    const path = pathOf(spec);
    const channel = (c: number, from: number, to: number): number[] => {
      const out: number[] = [];
      for (let t = from; t <= to; t += 1 / 240) out.push(path.sample(t, pose).body[c]);
      return out;
    };
    /** The turn of the cut, degrees, and when half of it is done. */
    const turn = (c: number): { range: number; half: number } => {
      const from = spec.release - 0.1;
      const xs = channel(c, from, spec.release + 0.13);
      const low = Math.min(...xs);
      const high = Math.max(...xs);
      const mid = (low + high) / 2;
      const up = xs[xs.length - 1] > mid;
      let i = xs.length - 1;
      while (i > 0 && xs[i - 1] > mid === up) i--;
      return { range: (high - low) * DEG, half: from + i / 240 };
    };
    const hips = turn(BODY.hip);
    const chest = turn(BODY.yaw);
    expect(hips.range).toBeGreaterThan(50);
    expect(chest.range).toBeGreaterThan(70);
    // Over a frame between the two, and the shoulders are through by the blow.
    expect(chest.half - hips.half).toBeGreaterThan(0.018);
    expect(chest.half).toBeLessThanOrEqual(spec.release + 0.005);
    // Feet step or pivot.
    const moved = (c: number): number => {
      const xs = channel(c, 0, spec.release + 0.13);
      return Math.max(...xs) - Math.min(...xs);
    };
    const step = Math.max(moved(BODY.leftZ), moved(BODY.rightZ));
    const pivot = Math.max(moved(BODY.leftTurn), moved(BODY.rightTurn)) * DEG;
    expect(step > 0.2 || pivot > 12).toBe(true);
  });

  it('only longsword, katana and bow move the body on its own keys: the rest turn hips and spine together as before (#99, #109)', () => {
    for (const { family, spec } of all) {
      expect(spec.body !== undefined, spec.id).toBe(family === 'longsword' || family === 'katana' || family === 'bow');
      if (spec.body) continue;
      for (let t = 0; t <= pathOf(spec).length; t += 0.02) {
        const { body } = pathOf(spec).sample(t, pose);
        expect(body[BODY.hip]).toBeCloseTo(body[BODY.yaw] * 0.45, 6);
      }
    }
  });

  it('bow: drawn along the line of the arrow, side on, and the string hand let go only after the release (#109)', () => {
    const spec = swings('bow')[0];
    const path = pathOf(spec);
    path.sample(spec.release, pose);
    const line = pose.left.clone().sub(pose.right);
    expect(line.length()).toBeGreaterThan(0.6);
    // Level and straight ahead, the shoulders turned well off it.
    expect(line.normalize().z).toBeGreaterThan(0.98);
    expect(pose.body[BODY.yaw] * DEG).toBeLessThan(-65);
    const drawn = pose.right.z;
    path.sample(spec.release + 0.045, pose);
    expect(pose.right.z).toBeLessThan(drawn - 0.1);
  });

  it('twin blades: right diagonal, left diagonal, X, at 0.3 s, the body turning with each', () => {
    const set = swings('twinblades');
    expect(set.map((s) => s.trail)).toEqual(['r', 'l', 'both']);
    expect(FAMILY.twinblades.basicCooldown).toBeCloseTo(0.3);
    for (let i = 1; i < 3; i++) for (const hand of ['right', 'left'] as const) expect(gap(set, i, 'twinblades', hand), `${hand} ${i}`).toBeLessThan(0.6);
    set.slice(0, 2).forEach((spec, i) => {
      const s = i === 0 ? 1 : -1;
      const cutting = i === 0 ? 'right' : 'left';
      const other = i === 0 ? 'left' : 'right';
      const path = pathOf(spec);
      path.sample(0.08, pose);
      const from = pose[cutting].clone();
      const yaw = pose.body[BODY.yaw];
      path.sample(0.215, pose);
      // High on its own side to low on the other, with some 90 degrees of turn behind it.
      expect(from.y - pose[cutting].y, spec.id).toBeGreaterThan(0.5);
      expect((pose[cutting].x - from.x) * s, spec.id).toBeGreaterThan(0.5);
      expect((pose.body[BODY.yaw] - yaw) * s * DEG, spec.id).toBeGreaterThan(75);
      // The other sword is up and loaded for the next.
      expect(pose[other].y, spec.id).toBeGreaterThan(0.1);
    });
    const cross = pathOf(set[2]);
    cross.sample(0.12, pose);
    expect(pose.left.x - pose.right.x).toBeGreaterThan(0.6);
    // Crossed through, both arms out in front, and held.
    for (const t of [0.22, 0.32]) {
      cross.sample(t, pose);
      expect(pose.right.x - pose.left.x).toBeGreaterThan(0.3);
      expect(Math.min(pose.right.z, pose.left.z)).toBeGreaterThan(0.35);
    }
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
    for (const family of WEAPON_FAMILIES) if (FAMILY[family].blade && family !== 'spear') expect(FAMILY.spear.basicRange).toBeGreaterThan(FAMILY[family].basicRange);
    // #89, second round: longest, but not out of the others' league.
    expect(FAMILY.spear.basicRange).toBeLessThanOrEqual(5.8);
  });

  it('the wand points level at the enemy as the shot leaves; the staff leans out over it at about 45 degrees', () => {
    for (const family of ['staff', 'wand'] as const) {
      for (const spec of swings(family)) {
        // The shot reads the pose of the frame before the marker.
        for (const t of [spec.release - 1 / 60, spec.release]) {
          const d = aimed(spec, t).clone();
          if (family === 'wand') {
            expect(d.angleTo(new THREE.Vector3(0, 0, 1)) * DEG, spec.id).toBeLessThan(12);
            expect(pathOf(spec).sample(t, pose).aim, spec.id).toBeGreaterThan(0.9);
          } else {
            expect(Math.asin(d.y) * DEG, spec.id).toBeGreaterThan(38);
            expect(Math.asin(d.y) * DEG, spec.id).toBeLessThan(52);
            expect(d.z, spec.id).toBeGreaterThan(0.6);
          }
        }
        expect(spec.trail).toBeUndefined();
      }
    }
    // The staff is never levelled, at any moment.
    for (const spec of swings('staff')) for (let t = 0; t <= pathOf(spec).length; t += 0.01) expect(Math.asin(aimed(spec, t).y) * DEG, `${spec.id} ${t}`).toBeGreaterThan(38);
  });

  it('bare hands: standing tall, the arm one straight line at the enemy: left, right, then variations', () => {
    const set = swings('runehands');
    expect(set.map((s) => s.shot).slice(0, 2)).toEqual(['l', 'r']);
    for (const spec of set) {
      const path = pathOf(spec);
      for (let t = 0; t <= path.length; t += 0.02) {
        const { body } = path.sample(t, pose);
        expect(Math.abs(body[BODY.yaw]) * DEG).toBeLessThan(30);
        expect(Math.abs(body[BODY.lean]) * DEG).toBeLessThan(6);
        expect(body[BODY.drop]).toBe(0);
      }
      path.sample(spec.release, pose);
      const yaw = pose.body[BODY.yaw];
      for (const side of [spec.shot as 'l' | 'r']) {
        const s = side === 'l' ? 1 : -1;
        const shoulder = new THREE.Vector3(s * 0.13, 0.11, -0.02).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
        const arm = (side === 'l' ? pose.left : pose.right).clone().sub(shoulder);
        // Out to the full 0.52 m of the arm (and the palm), within a few degrees of dead ahead.
        expect(arm.length(), spec.id).toBeGreaterThan(0.53);
        expect(arm.angleTo(new THREE.Vector3(0, 0, 1)) * DEG, spec.id).toBeLessThan(12);
      }
    }
  });
});
