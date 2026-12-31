/**
 * Spatial audio helpers (#17), pure so they are unit-testable. World sounds
 * play through a `PannerNode` (HRTF on High, equal-power otherwise) with the
 * context listener following the camera every frame; distance also darkens
 * the sound (air absorption).
 */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Tuned for a camera that stands 10 m behind the hero: a skill 20 m out keeps its power, a fight 100 m away is far. */
export const PANNER = {
  distanceModel: 'inverse' as DistanceModelType,
  refDistance: 6,
  maxDistance: 260,
  rolloffFactor: 0.55,
};

/** Air absorption: a low-pass cutoff (Hz) that falls with distance. */
export function airCutoff(distance: number): number {
  const d = Math.max(0, distance);
  return Math.max(1400, 21000 / (1 + d / 90));
}

/** Inverse-distance gain the panner applies (WebAudio's inverse model). */
export function distanceGain(distance: number): number {
  const d = Math.min(PANNER.maxDistance, Math.max(PANNER.refDistance, distance));
  return PANNER.refDistance / (PANNER.refDistance + PANNER.rolloffFactor * (d - PANNER.refDistance));
}

/** What the white dragon says (#265), and how far each carries: metres to half its strength, and to silence. */
export const DRAGON_REACH = { in: [12, 32], out: [12, 32], wing: [38, 240], claw: [16, 80], land: [34, 200], call: [170, 950] } as const;
/** From here on its sounds are fetched: well before the farthest of them, the call, can be heard. */
export const DRAGON_NEAR = 1200;
export type DragonSays = keyof typeof DRAGON_REACH;

/** How loud something of the dragon's is at this distance, as a gain for its cue: the panner's own fall is taken out, so that silence is silence. */
export function dragonGain(says: DragonSays, distance: number): number {
  const [half, gone] = DRAGON_REACH[says];
  if (distance >= gone) return 0;
  const edge = Math.min(1, (gone - distance) / (gone * 0.35));
  return (edge / (1 + (distance / half) ** 1.4)) / distanceGain(distance);
}

/**
 * Which side the listener hears a source on, −1 (left) … +1 (right): the
 * source direction projected on the listener's right vector (forward × up),
 * the same basis the PannerNode azimuth uses.
 */
export function stereoSide(listener: Vec3, forward: Vec3, up: Vec3, source: Vec3): number {
  // right = forward × up
  const rx = forward.y * up.z - forward.z * up.y;
  const ry = forward.z * up.x - forward.x * up.z;
  const rz = forward.x * up.y - forward.y * up.x;
  const rl = Math.hypot(rx, ry, rz) || 1;
  const dx = source.x - listener.x;
  const dy = source.y - listener.y;
  const dz = source.z - listener.z;
  const dl = Math.hypot(dx, dy, dz) || 1;
  return (dx * rx + dy * ry + dz * rz) / (rl * dl);
}

/** Point the context listener at the camera (positionX/forwardX AudioParams, with the legacy fallback). */
export function placeListener(listener: AudioListener, at: Vec3, forward: Vec3, up: Vec3, when: number): void {
  if (listener.positionX) {
    listener.positionX.setValueAtTime(at.x, when);
    listener.positionY.setValueAtTime(at.y, when);
    listener.positionZ.setValueAtTime(at.z, when);
    listener.forwardX.setValueAtTime(forward.x, when);
    listener.forwardY.setValueAtTime(forward.y, when);
    listener.forwardZ.setValueAtTime(forward.z, when);
    listener.upX.setValueAtTime(up.x, when);
    listener.upY.setValueAtTime(up.y, when);
    listener.upZ.setValueAtTime(up.z, when);
  } else {
    const legacy = listener as unknown as {
      setPosition: (x: number, y: number, z: number) => void;
      setOrientation: (x: number, y: number, z: number, ux: number, uy: number, uz: number) => void;
    };
    legacy.setPosition(at.x, at.y, at.z);
    legacy.setOrientation(forward.x, forward.y, forward.z, up.x, up.y, up.z);
  }
}

export function makePanner(ctx: BaseAudioContext, at: Vec3, hrtf: boolean): PannerNode {
  const p = ctx.createPanner();
  p.panningModel = hrtf ? 'HRTF' : 'equalpower';
  p.distanceModel = PANNER.distanceModel;
  p.refDistance = PANNER.refDistance;
  p.maxDistance = PANNER.maxDistance;
  p.rolloffFactor = PANNER.rolloffFactor;
  if (p.positionX) {
    p.positionX.value = at.x;
    p.positionY.value = at.y;
    p.positionZ.value = at.z;
  } else {
    (p as unknown as { setPosition: (x: number, y: number, z: number) => void }).setPosition(at.x, at.y, at.z);
  }
  return p;
}
