import type * as THREE from 'three';

/**
 * Critically damped smoothing (#11). A second-order spring with its own
 * velocity, stable across frame rates (Game Programming Gems 4, 1.10; the
 * same form as Unity's SmoothDamp). `smoothTime` is roughly the time to
 * close most of the gap.
 */
export function smoothDamp(
  current: number,
  target: number,
  velocity: { value: number },
  smoothTime: number,
  dt: number,
): number {
  const omega = 2 / Math.max(1e-4, smoothTime);
  const x = omega * dt;
  const exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = current - target;
  const temp = (velocity.value + omega * change) * dt;
  velocity.value = (velocity.value - omega * temp) * exp;
  return target + (change + temp) * exp;
}

const _scratch = { value: 0 };

/** Vector form of `smoothDamp`; writes into `current` and `velocity`. */
export function smoothDampVec3(
  current: THREE.Vector3,
  target: THREE.Vector3,
  velocity: THREE.Vector3,
  smoothTime: number,
  dt: number,
): THREE.Vector3 {
  _scratch.value = velocity.x;
  current.x = smoothDamp(current.x, target.x, _scratch, smoothTime, dt);
  velocity.x = _scratch.value;
  _scratch.value = velocity.y;
  current.y = smoothDamp(current.y, target.y, _scratch, smoothTime, dt);
  velocity.y = _scratch.value;
  _scratch.value = velocity.z;
  current.z = smoothDamp(current.z, target.z, _scratch, smoothTime, dt);
  velocity.z = _scratch.value;
  return current;
}

/**
 * Idle look-target sway. A pure function of time that is applied at
 * `lookAt` and never accumulated, so it is identical at any frame rate.
 * (The old code added it to the damped look target every frame.)
 */
export function cameraSway(elapsed: number): number {
  return Math.sin(elapsed * 1.6) * 0.035;
}
