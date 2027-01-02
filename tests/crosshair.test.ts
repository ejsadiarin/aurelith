import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import { boomOffset } from '../src/core/cameraRig';
import { CROSSHAIR, CROSSHAIR_RULE, aimFacing, alongRay, crosshairLeft, lookBy, rayStart, type CrosshairSigns } from '../src/game/crosshair';

const signs = (change: Partial<CrosshairSigns> = {}): CrosshairSigns => ({ mode: 'auto', grounds: true, fit: true, duel: false, nearest: Infinity, ...change });

/** The camera over the right shoulder of a hero at the origin, looking along -z, as `CameraDirector` puts it. */
function shoulder(yaw = 0, pitch = 0.1): { eye: Vector3; dir: Vector3 } {
  const pivot = new Vector3(Math.cos(yaw) * CROSSHAIR.side, 1.55 + CROSSHAIR.height, -Math.sin(yaw) * CROSSHAIR.side);
  const camera = new PerspectiveCamera();
  camera.position.copy(pivot).add(boomOffset(yaw, pitch, CROSSHAIR.distance, new Vector3()));
  camera.lookAt(pivot);
  return { eye: camera.position.clone(), dir: camera.getWorldDirection(new Vector3()) };
}
const hero = { x: 0, y: 0, z: 0 };

describe('#305: when the crosshair is on', () => {
  it('comes with an enemy and goes a few seconds after the last one', () => {
    expect(crosshairLeft(0, signs(), 0.1)).toBe(0);
    let left = crosshairLeft(0, signs({ nearest: CROSSHAIR_RULE.enter - 1 }), 0.1);
    expect(left).toBe(CROSSHAIR_RULE.linger);
    // Between the two distances it stays, but would not have come.
    const between = (CROSSHAIR_RULE.enter + CROSSHAIR_RULE.leave) / 2;
    expect(crosshairLeft(left, signs({ nearest: between }), 0.1)).toBe(CROSSHAIR_RULE.linger);
    expect(crosshairLeft(0, signs({ nearest: between }), 0.1)).toBe(0);
    left = crosshairLeft(left, signs(), CROSSHAIR_RULE.linger - 0.1);
    expect(left).toBeGreaterThan(0);
    expect(crosshairLeft(left, signs(), 0.2)).toBe(0);
  });

  it('is on in a duel, always when asked for, and never when off', () => {
    expect(crosshairLeft(0, signs({ duel: true }), 0.1)).toBeGreaterThan(0);
    expect(crosshairLeft(0, signs({ mode: 'always' }), 0.1)).toBeGreaterThan(0);
    expect(crosshairLeft(3, signs({ mode: 'off', duel: true, nearest: 1 }), 0.1)).toBe(0);
  });

  it('never leaves the Training Grounds, nor comes along into the air', () => {
    for (const mode of ['auto', 'always'] as const) {
      expect(crosshairLeft(3, signs({ mode, grounds: false, duel: true, nearest: 1 }), 0.1)).toBe(0);
      expect(crosshairLeft(3, signs({ mode, fit: false, nearest: 1 }), 0.1)).toBe(0);
    }
  });
});

describe('#305: what the crosshair aims at', () => {
  it('begins past the hero, and past whoever stands between them and the camera', () => {
    const { eye, dir } = shoulder();
    const start = rayStart(eye, dir, hero);
    expect(start).toBeGreaterThan(eye.distanceTo(new Vector3(0, 1, 0)) * 0.9);
    expect(eye.clone().addScaledVector(dir, start).z).toBeLessThan(0);
    // One right before the hero is still met.
    expect(alongRay(eye, dir, { x: 0, y: 1, z: -1.2 })).toBeGreaterThan(start);
  });

  it('stays ahead with an enemy to the left', () => {
    const { eye, dir } = shoulder();
    const from = eye.clone().addScaledVector(dir, rayStart(eye, dir, hero));
    const ahead = from.clone().addScaledVector(dir, 20);
    const facing = aimFacing(hero, ahead, 0);
    const enemy = Math.atan2(-4, -7);
    const off = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
    expect(off(facing, Math.PI)).toBeLessThan(0.06);
    expect(off(facing, enemy)).toBeGreaterThan(0.4);
  });

  it('faces as the camera does when the aim is at the feet or nowhere', () => {
    for (const aim of [null, { x: 0.3, y: 0, z: 0.2 }]) {
      const facing = aimFacing(hero, aim, 0.7);
      expect(Math.sin(facing)).toBeCloseTo(-Math.sin(0.7));
      expect(Math.cos(facing)).toBeCloseTo(-Math.cos(0.7));
    }
  });

  it('turns right with the mouse to the right, looks up with it up, and leaves out a slip of the browser', () => {
    const at = { yaw: 0, pitch: 0.1 };
    const right = lookBy(at, 100, 0, 1, false);
    expect(right.yaw).toBeCloseTo(-100 * CROSSHAIR.sensitivity);
    expect(lookBy(at, 0, -50, 1, false).pitch).toBeLessThan(at.pitch);
    expect(lookBy(at, 0, -50, 1, true).pitch).toBeGreaterThan(at.pitch);
    expect(lookBy(at, 100, 0, 2, false).yaw).toBeCloseTo(right.yaw * 2);
    expect(lookBy(at, 5000, 3, 1, false)).toEqual(at);
  });
});
