/** #176: spells cast with the free hand: same clock as the skill's own, inside the arms' reach, no jumps. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ACTION_ANIMS } from '../src/combat/abilityAnims';
import { freeHandCast, freeHandLength } from '../src/combat/freeHand';
import { SECOND_DRAW, WEAPON_FAMILIES } from '../src/game/builds';
import { LOADOUT_ARTS } from '../src/game/loadout';
import { pathOf, swingPose } from '../src/visuals/anim/swingPath';

const casts = WEAPON_FAMILIES.flatMap((first) => WEAPON_FAMILIES.flatMap((second) => LOADOUT_ARTS.flatMap((art) => {
  const cast = freeHandCast(first, second, art);
  return cast ? [{ name: `${first}+${second} ${art}`, second, ...cast }] : [];
})));

describe('spells of the free hand (#176)', () => {
  it('knows Lodestone and Recoil beside a katana, and builds each once', () => {
    expect(casts.map((c) => c.name).sort()).toEqual(['katana+runehands lodestone', 'katana+runehands recoil']);
    expect(freeHandCast('katana', 'runehands', 'recoil')).toBe(freeHandCast('katana', 'runehands', 'recoil'));
    expect(freeHandCast('katana', 'staff', 'recoil')).toBeNull();
  });

  it.each(casts)('$name: fires, holds and lets go when the skill always did', ({ action, anim }) => {
    const own = ACTION_ANIMS[action];
    for (const key of ['windup', 'active', 'recovery', 'cancelableAfter', 'rootLock'] as const) expect(anim[key], key).toBe(own[key]);
    expect(pathOf(anim.swing!).length).toBeCloseTo(freeHandLength(anim), 6);
    expect(anim.swing!.release).toBeCloseTo(SECOND_DRAW + own.windup, 6);
  });

  it.each(casts)('$name: no hand leaves the arm or whips, the two stay apart, the blade off the ground', ({ anim }) => {
    const path = pathOf(anim.swing!);
    const pose = swingPose();
    const last = [new THREE.Vector3(), new THREE.Vector3()];
    const turn = [new THREE.Quaternion(), new THREE.Quaternion()];
    const point = new THREE.Vector3();
    const dt = 1 / 240;
    for (let t = 0; t <= path.length; t += dt) {
      path.sample(t, pose);
      [pose.right, pose.left].forEach((p, i) => {
        const q = i === 0 ? pose.rightQ : pose.leftQ;
        expect(p.length(), `${t}`).toBeLessThan(0.72);
        if (t > 0) {
          expect(p.distanceTo(last[i]) / dt, `${t}`).toBeLessThan(24);
          expect(THREE.MathUtils.radToDeg(q.angleTo(turn[i])) / dt, `${t}`).toBeLessThan(4200);
        }
        last[i].copy(p);
        turn[i].copy(q);
      });
      // Along the blade: clear of the casting hand, and above the ground (the chest is some 1.2 m up).
      for (let d = 0.15; d <= 0.95; d += 0.1) {
        point.set(0, d, 0).applyQuaternion(pose.rightQ).add(pose.right);
        expect(point.distanceTo(pose.left), `${t} ${d}`).toBeGreaterThan(0.12);
        expect(point.y).toBeGreaterThan(-0.95);
      }
    }
  });
});
