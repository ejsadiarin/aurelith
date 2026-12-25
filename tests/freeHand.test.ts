/** #176: spells cast with the free hand: the skill's own clock, inside the arms' reach, no jumps, the weapon out of the way. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ACTION_ANIMS } from '../src/combat/abilityAnims';
import { freeHandCast, freeHandLength, type FreeHandCast } from '../src/combat/freeHand';
import { SECOND_DRAW, WEAPON_FAMILIES, weaponAllows, type WeaponFamily } from '../src/game/builds';
import { LOADOUT_ARTS, ULTIMATES } from '../src/game/loadout';
import type { SwingSpec } from '../src/combat/swings';
import { BODY, pathOf, swingPose } from '../src/visuals/anim/swingPath';

const arts = [...new Set([...LOADOUT_ARTS, ...ULTIMATES])];
const others = WEAPON_FAMILIES.filter((f) => f !== 'runehands');
const lent = others.flatMap((first) => arts.filter((art) => weaponAllows(art, 'runehands') && !weaponAllows(art, first)).map((art) => ({ first, art })));
const casts = lent.map(({ first, art }) => ({ first, art, cast: freeHandCast(first, 'runehands', art) as FreeHandCast }));
const specs: Array<{ name: string; first: WeaponFamily; spec: SwingSpec }> = casts.flatMap(({ first, art, cast }) => [
  { name: `${first} ${art} gather`, first, spec: cast.gather },
  ...[...cast.actions].map(([action, anim]) => ({ name: `${first} ${art} ${action}`, first, spec: anim.swing! })),
]);
/** Metres of weapon below and above the grip (models in `public/assets/models/weapons`). */
const LENGTH: Record<WeaponFamily, [number, number]> = { katana: [-0.4, 0.95], longsword: [-0.2, 1.02], twinblades: [-0.24, 0.93], greataxe: [-0.4, 1.2], spear: [-0.74, 1.57], staff: [-0.65, 1.24], wand: [-0.15, 0.55], bow: [-0.73, 0.73], runehands: [0, 0] };

describe('spells of the free hand (#176)', () => {
  it('every spell the runehands lend leaves the first weapon in the hand', () => {
    expect(casts.filter((c) => !c.cast).map((c) => `${c.first} ${c.art}`)).toEqual([]);
    expect(casts.length).toBeGreaterThan(200);
    for (const { first, cast } of casts) expect(cast.hand).toBe(first === 'bow' ? 'r' : 'l');
    expect(freeHandCast('katana', 'staff', 'recoil')).toBeNull();
    expect(freeHandCast('katana', 'runehands', 'recoil')).toBe(freeHandCast('katana', 'runehands', 'recoil'));
  });

  it('a staff or wand as second weapon lends the same way, led by the hand', () => {
    for (const second of ['staff', 'wand'] as const) for (const first of others) {
      if (first === second) continue;
      for (const art of arts) {
        if (!weaponAllows(art, second) || weaponAllows(art, first)) continue;
        expect(freeHandCast(first, second, art)?.gather.gesture, `${first} + ${second}: ${art}`).toBeTruthy();
      }
    }
  });

  it('fires, holds and lets go when the skill always did, and every action goes on from the same gathering', () => {
    for (const { cast } of casts) for (const [action, anim] of cast.actions) {
      const own = ACTION_ANIMS[action as keyof typeof ACTION_ANIMS];
      for (const key of ['windup', 'active', 'recovery', 'cancelableAfter', 'rootLock'] as const) expect(anim[key], `${cast.art} ${key}`).toBe(own[key]);
      expect(pathOf(anim.swing!).length).toBeCloseTo(freeHandLength(anim), 6);
      if (action === 'chains_yank') continue;
      const a = pathOf(cast.gather).sample(SECOND_DRAW, swingPose());
      const b = pathOf(anim.swing!).sample(SECOND_DRAW, swingPose());
      expect(a.left.distanceTo(b.left), cast.art).toBeLessThan(0.03);
      expect(a.right.distanceTo(b.right), cast.art).toBeLessThan(0.03);
    }
  });

  it('keeps both hands on their arms and never whips them', () => {
    const wrong = new Set<string>();
    const pose = swingPose();
    const dt = 1 / 240;
    for (const { name, spec } of specs) {
      const path = pathOf(spec);
      const last = [new THREE.Vector3(), new THREE.Vector3()];
      const turn = [new THREE.Quaternion(), new THREE.Quaternion()];
      for (let t = 0; t <= path.length; t += dt) {
        path.sample(t, pose);
        for (const [i, p, q] of [[0, pose.right, pose.rightQ], [1, pose.left, pose.leftQ]] as const) {
          if (p.length() > 0.72) wrong.add(`${name}: hand ${i} ${p.length().toFixed(2)} m out`);
          if (t > 0 && p.distanceTo(last[i]) / dt > 24) wrong.add(`${name}: hand ${i} jumps`);
          if (t > 0 && THREE.MathUtils.radToDeg(q.angleTo(turn[i])) / dt > 4200) wrong.add(`${name}: hand ${i} whips`);
          last[i].copy(p);
          turn[i].copy(q);
        }
      }
    }
    expect([...wrong]).toEqual([]);
  });

  it('keeps the waiting weapon off the ground, the head and the hand that casts', () => {
    const wrong = new Set<string>();
    const pose = swingPose();
    const point = new THREE.Vector3();
    const head = new THREE.Vector3(0, 0.36, 0.02);
    for (const { name, first, spec } of specs) {
      const bow = first === 'bow';
      const path = pathOf(spec);
      for (let t = 0; t <= path.length; t += 1 / 120) {
        path.sample(t, pose);
        const [low, high] = LENGTH[first];
        for (let d = low; d <= high; d += 0.08) {
          point.set(0, d, 0).applyQuaternion(bow ? pose.leftQ : pose.rightQ).add(bow ? pose.left : pose.right);
          // The chest is some 1.2 m up and sinks with the hips.
          if (point.y - pose.body[BODY.drop] < -1.19) wrong.add(`${name}: into the ground at ${t.toFixed(2)} s`);
          if (Math.abs(d) > 0.15 && point.distanceTo(bow ? pose.right : pose.left) < 0.11) wrong.add(`${name}: meets the casting hand at ${t.toFixed(2)} s`);
          if (point.distanceTo(head) < 0.17) wrong.add(`${name}: meets the head at ${t.toFixed(2)} s`);
        }
      }
    }
    expect([...new Set([...wrong].map((w) => w.replace(/ at .*/, '')))]).toEqual([]);
  });

  it('turns the left of two blades away from the body', () => {
    const pose = swingPose();
    const tip = new THREE.Vector3();
    const wrong: string[] = [];
    for (const { name, first, spec } of specs) {
      if (first !== 'twinblades') continue;
      const path = pathOf(spec);
      for (let t = SECOND_DRAW; t <= spec.release + spec.active; t += 1 / 60) {
        path.sample(t, pose);
        for (const d of [0.3, 0.6, 0.9]) {
          tip.set(0, spec.turned ? -d : d, 0).applyQuaternion(pose.leftQ).add(pose.left);
          if (Math.hypot(tip.x, tip.z) < 0.2 && tip.y < 0.55) wrong.push(`${name} ${t.toFixed(2)}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });
});
