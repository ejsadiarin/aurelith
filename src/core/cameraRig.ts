/**
 * Pure maths of the follow camera (#68): the pitch and zoom ranges, what
 * changes as it closes in on the face, and how it gives way to walls.
 *
 * The camera sits on a boom behind a pivot (the body far out, the head close
 * up). `pitch` is the boom's elevation: positive looks down on the hero,
 * negative looks up at the sky; from the follow distance it also brings the
 * camera down beside the legs (`lowShot`, #238).
 */
import type * as THREE from 'three';

const DEG = Math.PI / 180;

export const CAMERA = {
  minPitch: -46 * DEG,
  maxPitch: 80 * DEG,
  /** The framing of the old 0.3 rad camera at 9.8 m. */
  defaultPitch: 0.256,
  /** #233: a journey opens looking up at the Sunbearer. */
  startPitch: -0.055,
  minDistance: 0.9,
  maxDistance: 16,
  /** Each wheel notch multiplies the distance by this, so steps are fine close up. */
  zoomStep: 1.18,
  /** Below this the camera is for looking; an attack, cast or lock eases out. */
  lookingDistance: 2,
  usableDistance: 6,
  /** How long after the last attack the camera returns to the chosen distance, s. */
  engagedLinger: 1.5,
  /** #229: locked on, `apart` metres from the other one: this far back, so that both are in view; nobody chooses it. */
  locked: { least: 7.4, perMetre: 0.32, most: 13 },
  /** #249: where a locked view starts; the wheel moves it from there, m. */
  viewLocked: 9,
  /** From here out the camera is the ordinary follow camera, m. */
  farFrom: 4,
  /** The pivot's height above the feet, far out. */
  bodyHeight: 1.55,
  /** Without a head bone to ask. */
  headHeight: 1.62,
  /** The face's middle over the head joint, m. */
  faceAboveHead: 0.06,
  /** Portrait lens at the closest zoom, degrees. */
  closeFov: 30,
  /** The camera's height over whatever is under it, m. */
  floor: 0.5,
  /**
   * #238: turned to look up from the follow distance, the camera comes down and in, beside the legs, and the body
   * rises over it. `from` … `full`: the pitch where it begins and where it has arrived, radians.
   */
  low: { from: -0.06, full: -0.31, distance: 2.15, drop: 0.6, floor: 0.34 },
  /** #236: between four walls the camera stands no further off than this, m. */
  room: 3.3,
  /** Radius swept along the boom, m. */
  radius: 0.22,
  /** Never pulled closer to the pivot than this, m. */
  minBoom: 0.45,
  /** Where it stands when a wall leaves no room behind: this far over the pivot, m. */
  overHead: 0.55,
  /** How fast it slides back out once the way is clear, 1/s. */
  releaseRate: 4,
} as const;

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

export function clampPitch(pitch: number): number {
  return clamp(pitch, CAMERA.minPitch, CAMERA.maxPitch);
}

/** Wheel travel in notches: pixel, line and page delta modes; a trackpad gives fractions. */
export function wheelNotches(deltaY: number, deltaMode = 0): number {
  const perNotch = deltaMode === 1 ? 3 : deltaMode === 2 ? 1 : 100;
  return clamp(deltaY / perNotch, -3, 3);
}

/** The distance after `notches` of wheel (positive = out). */
export function zoomDistance(distance: number, notches: number): number {
  return clamp(distance * CAMERA.zoomStep ** notches, CAMERA.minDistance, CAMERA.maxDistance);
}

/** 0 at the face, 1 from `farFrom` out (smoothstep). */
export function farness(distance: number): number {
  const t = clamp((distance - CAMERA.minDistance) / (CAMERA.farFrom - CAMERA.minDistance), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * #238: how far the pivot goes down from the face for a close look from above, m: the face then stands in the upper
 * third with the body under it, not over empty ground. Nothing at eye height, nothing from the follow distance out.
 */
export function portraitDrop(distance: number, pitch: number): number {
  const ease = (t: number): number => t * t * (3 - 2 * t);
  const above = ease(clamp((pitch - 0.3) / 0.6, 0, 1));
  const near = 1 - ease(clamp((distance - 3) / 3.5, 0, 1));
  // Steeper, a metre down the body is less of the picture; and the feet are the end of it.
  return Math.min(0.6, (0.1 * distance) / Math.max(0.45, Math.cos(pitch))) * above * near;
}

/** #238: 0…1 how far the camera has come down to its low place. From close up it stays the face's. */
export function lowShot(pitch: number, distance: number): number {
  const ease = (t: number): number => t * t * (3 - 2 * t);
  const { from, full } = CAMERA.low;
  return ease(clamp((from - pitch) / (from - full), 0, 1)) * ease(clamp((distance - 1.8) / 1.6, 0, 1));
}

/** The boom's length with `low` of that. */
export function lowBoom(distance: number, low: number): number {
  return distance + (Math.min(distance, CAMERA.low.distance) - distance) * low;
}

/** Where the camera wants to be: the chosen distance, or a usable one while fighting from a close-up. */
export function wantedDistance(chosen: number, engaged: boolean): number {
  return engaged && chosen < CAMERA.lookingDistance ? CAMERA.usableDistance : chosen;
}

/** #229: how far back a lock puts the camera. */
export function lockedDistance(apart: number): number {
  const { least, perMetre, most } = CAMERA.locked;
  return clamp(least + perMetre * apart, least, most);
}

/** The boom from the pivot to the camera. */
export function boomOffset(yaw: number, pitch: number, distance: number, out: THREE.Vector3): THREE.Vector3 {
  const flat = Math.cos(pitch) * distance;
  return out.set(Math.sin(yaw) * flat, Math.sin(pitch) * distance, Math.cos(yaw) * flat);
}

/**
 * How much of the boom an obstacle takes this frame, m: at once when something
 * comes in the way, given back gently. Zooming itself is never slowed by it.
 * `length` is the unobstructed boom, `hit` the free fraction of it.
 */
export function collideBoom(taken: number, length: number, hit: number, dt: number): number {
  const blocked = Math.max(0, length - Math.max(CAMERA.minBoom, length * hit));
  if (blocked >= taken) return blocked;
  return blocked + (taken - blocked) * Math.exp(-CAMERA.releaseRate * dt);
}
