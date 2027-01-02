/**
 * #305: the crosshair, pure: when it is on, where its ray starts, how the mouse turns the view.
 * The crosshair is a pointer fixed to the middle of the screen: whatever reads the aim point aims by it.
 */
import { clampPitch } from '../core/cameraRig';

/** Where the camera stands and how the mouse turns it. Mutable: the tuning hub (#306) turns these. */
export const CROSSHAIR = {
  /** Behind the hero's shoulder, m. */
  distance: 4.2,
  /** To the right of the hero, who so stands left of the middle, m. */
  side: 0.7,
  /** Over the usual pivot: the hero stands low in the picture, m. */
  height: 0.75,
  /** Field of view, degrees. */
  fov: 65,
  /** Radians per pixel of mouse, before the player's own sensitivity. */
  sensitivity: 0.0022,
};

export const CROSSHAIR_RULE = {
  /** An enemy this near turns it on; gone further than `leave`, it goes off after `linger` s. */
  enter: 16,
  leave: 21,
  linger: 3,
  /** The way in and out, s. */
  ease: 0.5,
  /** Coming in from a view that looks down, the crosshair would rest on the ground: it is raised to this, rad. */
  level: 0.1,
  /** How far off an aim at the open sky is, m. */
  far: 60,
  /** Aims nearer the hero than this turn nobody, m. */
  tooNear: 1,
} as const;

/** `auto`: in a fight; `always`: as long as one is in the Training Grounds. */
export const CROSSHAIR_MODES = ['auto', 'always', 'off'] as const;
export type CrosshairMode = (typeof CROSSHAIR_MODES)[number];

export interface CrosshairSigns {
  mode: CrosshairMode;
  /** In the Training Grounds. */
  grounds: boolean;
  /** On their own feet: alive, not flying, riding or swimming. */
  fit: boolean;
  duel: boolean;
  /** The nearest enemy, m; Infinity without one. */
  nearest: number;
}

/** How long the crosshair stays from here, s. Over 0 it is on. */
export function crosshairLeft(left: number, signs: CrosshairSigns, dt: number): number {
  if (signs.mode === 'off' || !signs.grounds || !signs.fit) return 0;
  const reach = left > 0 ? CROSSHAIR_RULE.leave : CROSSHAIR_RULE.enter;
  if (signs.mode === 'always' || signs.duel || signs.nearest <= reach) return CROSSHAIR_RULE.linger;
  return Math.max(0, left - dt);
}

interface Point {
  x: number;
  y: number;
  z: number;
}

/** Past the hero by this much the ray begins, m. */
const BEYOND = 0.35;

/** How far along its way the crosshair's ray begins: neither the hero nor what stands between them and the camera is aimed at. */
export function rayStart(eye: Point, dir: Point, hero: Point): number {
  return Math.max(0, (hero.x - eye.x) * dir.x + (hero.y + 1 - eye.y) * dir.y + (hero.z - eye.z) * dir.z + BEYOND);
}

/** How far along the ray it passes nearest to a point. */
export function alongRay(from: Point, dir: Point, to: Point): number {
  return Math.max(0, (to.x - from.x) * dir.x + (to.y - from.y) * dir.y + (to.z - from.z) * dir.z);
}

/** Where the hero faces: towards the aim, or ahead as the camera looks when that is at their feet. */
export function aimFacing(hero: Point, aim: Point | null, cameraYaw: number): number {
  if (aim) {
    const dx = aim.x - hero.x;
    const dz = aim.z - hero.z;
    if (Math.hypot(dx, dz) > CROSSHAIR_RULE.tooNear) return Math.atan2(dx, dz);
  }
  return Math.atan2(-Math.sin(cameraYaw), -Math.cos(cameraYaw));
}

/** More than this in one event is the browser's slip, not a hand, px. */
const SLIP = 400;

/** The view after a movement of the mouse, px: right turns right, up looks up. */
export function lookBy(view: { yaw: number; pitch: number }, dx: number, dy: number, own: number, invertY: boolean): { yaw: number; pitch: number } {
  if (Math.abs(dx) > SLIP || Math.abs(dy) > SLIP) return view;
  const turn = CROSSHAIR.sensitivity * own;
  return { yaw: view.yaw - dx * turn, pitch: clampPitch(view.pitch + dy * turn * (invertY ? -1 : 1)) };
}
