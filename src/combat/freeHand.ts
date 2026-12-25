/**
 * Spells of the second weapon cast with the free hand (#176): the first weapon
 * stays in its hand in a low guard, the other one lets go, casts and takes hold
 * again. A gesture per spell and a hold per weapon join into one swing whose
 * first `SECOND_DRAW` seconds are the gathering, played while the skill is on
 * its way (or held while it charges); then the skill's own clock
 * (`ACTION_ANIMS`) runs on: windup, damage and cancel times are the same as
 * with the hands alone.
 *
 * Gestures are written for the left hand; beside a bow, which the left hand
 * holds, they are mirrored onto the right.
 *
 * Pure data: no three.js.
 */
import type { SpellId } from '../game/types';
import { ART_REQUIREMENT, SECOND_DRAW, weaponAllows, type WeaponFamily } from '../game/builds';
import { ACTION_ANIMS, type ActionId } from './abilityAnims';
import { actionLength, type ActionAnim } from './AnimEvents';
import type { HandShape, SwingKey, SwingSpec, V3 } from './swings';

type Cast = Exclude<ActionId, 'basic'>;
type HandKey = Omit<SwingKey, 'r' | 'd' | 'rf' | 'along'> & { l: V3; ld: V3; lf: V3 };
type Beat = Omit<HandKey, 't'>;

interface Gesture {
  /** Default `open`. */
  shape?: HandShape;
  /** A blade in this hand turns over in the grip, so it points away from the body. */
  turned?: boolean;
  /** Leaving the weapon; gathered (a charge is held here); at the release; just past it; as long as the skill is live; on the way back. */
  start: Beat;
  gather: Beat;
  cast: Beat;
  follow: Beat;
  end: Beat;
}
export type GestureId = 'cast' | 'hurl' | 'push' | 'point' | 'raise' | 'press' | 'pull' | 'sweep' | 'ward' | 'seal' | 'mend';

/** Palm to the enemy, fingers up. */
const FRONT_D: V3 = [-1, 0.03, 0];
const FRONT_F: V3 = [0, 0.96, 0.28];
/** Palm up. */
const UP_D: V3 = [1, 0, -0.1];

const GESTURES: Record<GestureId, Gesture> = {
  // From below, palm up: something given its way.
  cast: {
    start: { l: [0.17, -0.2, 0.24], ld: [0.5, 0.2, 0.85], lf: [-0.8, 0.1, 0.45], yaw: 6, lean: 4, drop: 0.03, aim: 0 },
    gather: { l: [0.28, -0.29, 0.06], ld: [0.9, 0, -0.3], lf: [0.25, -0.1, 0.95], yaw: 28, lean: 9, side: -3, drop: 0.09, z: -0.03 },
    cast: { l: [0.1, 0.1, 0.6], ld: [0.95, 0.05, -0.1], lf: [0.02, 0.35, 0.93], yaw: -22, lean: 5, side: 0, drop: 0.07, z: 0.08, fl: [0.02, 0.24], aim: 0.8 },
    follow: { l: [0.1, 0.17, 0.58], ld: [0.93, 0.1, -0.1], lf: [0.02, 0.55, 0.83], yaw: -25, lean: 3, drop: 0.06, z: 0.08 },
    end: { l: [0.15, -0.15, 0.3], ld: [0.4, 0.5, 0.75], lf: [-0.75, 0.2, 0.55], yaw: -4, lean: 2, drop: 0.02, z: 0.01, fl: [0, 0.05], aim: 0 },
  },
  // Held over the shoulder and thrown down at them.
  hurl: {
    turned: true,
    start: { l: [0.2, 0.0, 0.28], ld: [-0.95, 0.2, 0.2], lf: [0, 0.8, 0.6], yaw: 8, lean: 1, drop: 0.02, aim: 0 },
    gather: { l: [0.24, 0.45, 0.03], ld: [-1, 0, 0], lf: [0, 0.35, -0.94], yaw: 30, lean: -9, side: 3, drop: 0.05, z: -0.06 },
    cast: { l: [0.07, 0.17, 0.6], ld: [-1, 0, 0], lf: [0, 0.4, 0.92], yaw: -24, lean: 12, side: 0, drop: 0.1, z: 0.12, fl: [0.02, 0.32], aim: 0.9 },
    follow: { l: [0.03, -0.04, 0.56], ld: [-1, 0, 0], lf: [0, -0.15, 0.99], yaw: -34, lean: 17, drop: 0.13, z: 0.15 },
    end: { l: [0.14, -0.14, 0.34], ld: [-0.9, 0.35, 0.2], lf: [-0.1, 0.2, 0.95], yaw: -8, lean: 5, drop: 0.04, z: 0.04, fl: [0, 0.1], aim: 0 },
  },
  // Drawn to the ribs, then the whole side behind the palm.
  push: {
    turned: true,
    start: { l: [0.16, -0.1, 0.27], ld: [-0.8, 0.45, 0.3], lf: [-0.2, 0.5, 0.84], yaw: 4, lean: 4, drop: 0.03, aim: 0 },
    gather: { l: [0.27, -0.05, 0.08], ld: [-0.96, 0.1, 0.25], lf: [0.05, 0.93, 0.35], yaw: 32, lean: 7, drop: 0.12, z: -0.06, fl: [0.02, 0.04] },
    cast: { l: [0.06, 0.1, 0.62], ld: FRONT_D, lf: FRONT_F, yaw: -28, lean: 12, drop: 0.13, z: 0.13, fl: [0.02, 0.34], aim: 1 },
    follow: { l: [0.06, 0.13, 0.61], ld: FRONT_D, lf: [0, 0.98, 0.2], yaw: -31, lean: 9, drop: 0.13, z: 0.14 },
    end: { l: [0.13, -0.08, 0.38], ld: [-0.9, 0.3, 0.2], lf: [-0.1, 0.6, 0.8], yaw: -8, lean: 4, drop: 0.05, z: 0.04, fl: [0, 0.12], aim: 0 },
  },
  // Two fingers along the arm.
  point: {
    shape: 'point',
    start: { l: [0.16, -0.08, 0.3], ld: [0.1, 0.9, -0.2], lf: [-0.3, 0.2, 0.93], yaw: 2, lean: 2, aim: 0 },
    gather: { l: [0.13, 0.1, 0.4], ld: [0.05, 0.98, -0.2], lf: [-0.05, 0.2, 0.98], yaw: -8, lean: -1, drop: 0.03, z: 0, aim: 0.7 },
    cast: { l: [0.05, 0.14, 0.63], ld: [0, 1, 0], lf: [0, 0.02, 1], yaw: -26, lean: 4, drop: 0.05, z: 0.06, fl: [0.02, 0.2], aim: 1 },
    follow: { l: [0.06, 0.18, 0.59], ld: [0, 0.98, -0.15], lf: [0, 0.15, 0.99], yaw: -24, lean: 1, drop: 0.05, z: 0.05 },
    end: { l: [0.15, -0.08, 0.38], ld: [0.1, 0.9, -0.2], lf: [-0.2, 0.2, 0.95], yaw: -6, lean: 1, drop: 0.02, z: 0.01, fl: [0, 0.05], aim: 0 },
  },
  // Out of the ground and up to the sky.
  raise: {
    start: { l: [0.19, -0.2, 0.26], ld: [0.8, 0.1, 0.4], lf: [-0.4, 0, 0.9], yaw: 4, lean: 5, drop: 0.04, aim: 0 },
    gather: { l: [0.27, -0.31, 0.18], ld: UP_D, lf: [0.1, -0.15, 0.98], yaw: 14, lean: 14, side: -3, drop: 0.14, z: 0 },
    cast: { l: [0.17, 0.42, 0.33], ld: [1, 0, 0], lf: [0, 0.6, 0.8], yaw: -10, lean: -5, side: 2, drop: 0.01, z: 0.03, fl: [0.03, 0.12] },
    follow: { l: [0.18, 0.51, 0.24], ld: [1, 0, 0], lf: [0, 0.72, 0.7], yaw: -12, lean: -9, side: 3, drop: 0, z: 0.02 },
    end: { l: [0.18, -0.06, 0.36], ld: [0.8, 0.3, 0.4], lf: [-0.4, 0.4, 0.85], yaw: -2, lean: 0, side: 0, drop: 0.01, z: 0, fl: [0, 0.03] },
  },
  // Down onto the ground, the body with it.
  press: {
    turned: true,
    start: { l: [0.18, -0.04, 0.3], ld: [-0.9, 0.3, 0.2], lf: [-0.1, 0.4, 0.9], yaw: 2, lean: 2, drop: 0.02, aim: 0 },
    gather: { l: [0.2, 0.2, 0.27], ld: [-1, 0, 0], lf: [0, 0.35, 0.93], yaw: 12, lean: -4, drop: 0, z: -0.02 },
    cast: { l: [0.13, -0.33, 0.35], ld: [-1, 0, 0], lf: [0, 0.12, 0.99], yaw: -12, lean: 25, drop: 0.27, z: 0.08, fl: [0.03, 0.26], fr: [-0.03, -0.12] },
    follow: { l: [0.13, -0.35, 0.34], ld: [-1, 0, 0], lf: [0, 0.18, 0.98], yaw: -13, lean: 27, drop: 0.29, z: 0.08 },
    end: { l: [0.16, -0.18, 0.32], ld: [-0.9, 0.3, 0.2], lf: [-0.1, 0.2, 0.95], yaw: -3, lean: 8, drop: 0.07, z: 0.02, fl: [0, 0.08], fr: [0, -0.03] },
  },
  // Reached out for them and drawn home.
  pull: {
    start: { l: [0.17, -0.1, 0.32], ld: [0.7, 0.4, 0.3], lf: [-0.4, 0.2, 0.9], yaw: -4, lean: 4, drop: 0.03, aim: 0 },
    gather: { l: [0.11, 0.09, 0.57], ld: [0.98, 0.1, 0], lf: [0, 0.2, 0.98], yaw: -24, lean: 9, drop: 0.07, z: 0.08, fl: [0.02, 0.24], aim: 0.6 },
    cast: { l: [0.27, -0.09, 0.14], ld: [0.85, 0.2, 0.35], lf: [-0.35, 0.45, 0.82], yaw: 24, lean: -3, drop: 0.1, z: -0.05, aim: 0 },
    follow: { l: [0.29, -0.1, 0.08], ld: [0.85, 0.2, 0.35], lf: [-0.35, 0.5, 0.79], yaw: 30, lean: -6, drop: 0.11, z: -0.07 },
    end: { l: [0.2, -0.16, 0.25], ld: [0.6, 0.4, 0.6], lf: [-0.6, 0.2, 0.75], yaw: 6, lean: 1, drop: 0.03, z: -0.01, fl: [0, 0.05] },
  },
  // Across from the other hip and wide open.
  sweep: {
    turned: true,
    start: { l: [0.1, -0.14, 0.32], ld: [-0.6, 0.1, -0.5], lf: [-0.6, 0.1, 0.75], yaw: -6, lean: 4, drop: 0.03, aim: 0 },
    gather: { l: [-0.06, -0.1, 0.36], ld: [-0.4, 0, -0.9], lf: [-0.9, 0.1, 0.4], yaw: -30, lean: 9, side: 2, drop: 0.11, z: 0 },
    cast: { l: [0.31, 0.07, 0.47], ld: [-0.78, 0, 0.6], lf: [0.6, 0.12, 0.78], yaw: 12, lean: 5, side: 0, drop: 0.08, z: 0.07, fl: [0.06, 0.22] },
    follow: { l: [0.49, 0.13, 0.2], ld: [-0.25, 0, 0.97], lf: [0.95, 0.18, 0.24], yaw: 32, lean: 1, side: -3, drop: 0.07, z: 0.06 },
    end: { l: [0.27, -0.14, 0.27], ld: [-0.7, 0.3, 0.6], lf: [0.2, 0, 0.95], yaw: 6, lean: 2, side: 0, drop: 0.02, z: 0.01, fl: [0, 0.05] },
  },
  // A hand held up between them and the hero.
  ward: {
    turned: true,
    start: { l: [0.16, -0.06, 0.3], ld: [-0.95, 0.2, 0.2], lf: [-0.05, 0.75, 0.65], yaw: 2, lean: 3, drop: 0.03, aim: 0 },
    gather: { l: [0.12, 0.05, 0.32], ld: [-0.98, 0.1, 0.1], lf: [0, 0.93, 0.36], yaw: 6, lean: 4, drop: 0.08, z: -0.02 },
    cast: { l: [0.05, 0.15, 0.52], ld: FRONT_D, lf: [0, 0.98, 0.2], yaw: -14, lean: 6, drop: 0.11, z: 0.03, fl: [0.02, 0.16], aim: 0.4 },
    follow: { l: [0.05, 0.16, 0.51], ld: FRONT_D, lf: [0, 0.99, 0.15], yaw: -15, lean: 6, drop: 0.12, z: 0.02 },
    end: { l: [0.14, -0.06, 0.36], ld: [-0.92, 0.3, 0.2], lf: [-0.05, 0.7, 0.7], yaw: -4, lean: 2, drop: 0.03, z: 0, fl: [0, 0.05], aim: 0 },
  },
  // Two fingers upright before the face, and gone.
  seal: {
    shape: 'point',
    turned: true,
    start: { l: [0.13, -0.05, 0.3], ld: [-0.2, 0.3, -0.9], lf: [-0.3, 0.85, 0.4], yaw: 2, lean: 3, drop: 0.03, aim: 0 },
    gather: { l: [0.03, 0.15, 0.31], ld: [0, 0.1, -1], lf: [0, 1, 0.1], yaw: -8, lean: 5, drop: 0.09, z: 0 },
    cast: { l: [0.03, 0.17, 0.32], ld: [0, 0.1, -1], lf: [0, 1, 0.1], yaw: -10, lean: 6, drop: 0.1 },
    follow: { l: [0.03, 0.17, 0.32], ld: [0, 0.1, -1], lf: [0, 1, 0.1], yaw: -10, lean: 6, drop: 0.1 },
    end: { l: [0.13, -0.08, 0.32], ld: [-0.2, 0.3, -0.9], lf: [-0.3, 0.75, 0.55], yaw: 0, lean: 2, drop: 0.02 },
  },
  // Laid on the heart, then the light offered.
  mend: {
    start: { l: [0.15, -0.1, 0.28], ld: [0.3, 0.9, 0.2], lf: [-0.75, 0.2, 0.6], yaw: 2, lean: 3, drop: 0.02, aim: 0 },
    gather: { l: [0.07, 0.0, 0.21], ld: [0.25, 0.97, 0], lf: [-0.95, 0.25, 0.1], yaw: 4, lean: 11, drop: 0.09 },
    cast: { l: [0.17, 0.12, 0.42], ld: [1, 0.1, 0], lf: [-0.1, 0.4, 0.9], yaw: -6, lean: -3, drop: 0.03, z: 0.02, fl: [0.02, 0.08] },
    follow: { l: [0.18, 0.17, 0.4], ld: [1, 0.1, 0], lf: [-0.1, 0.5, 0.86], yaw: -7, lean: -6, drop: 0.02, z: 0.02 },
    end: { l: [0.17, -0.1, 0.33], ld: [0.7, 0.4, 0.4], lf: [-0.5, 0.2, 0.8], yaw: 0, lean: 1, drop: 0.01, z: 0, fl: [0, 0.03] },
  },
};

/** The two the owner judged the look by (2026-12-25), key by key. */
const EXACT: Partial<Record<SpellId, readonly HandKey[]>> = {
  // Lodestone: gathered low at the hip, palm up, cast out from below, then the fingers draw it in.
  lodestone: [
    { t: 0, l: [0.17, -0.2, 0.24], ld: [0.5, 0.2, 0.85], lf: [-0.8, 0.1, 0.45], yaw: 6, lean: 4, drop: 0.03, aim: 0 },
    { t: 0.17, l: [0.28, -0.29, 0.06], ld: [0.9, 0.0, -0.3], lf: [0.25, -0.1, 0.95], yaw: 26, lean: 9, side: -3, drop: 0.09, z: -0.03 },
    { t: 0.25, l: [0.29, -0.28, 0.05], ld: [0.9, 0.0, -0.3], lf: [0.25, -0.05, 0.96], yaw: 29, lean: 9, side: -3, drop: 0.1, z: -0.03 },
    { t: 0.35, l: [0.1, 0.1, 0.6], ld: [0.95, 0.05, -0.1], lf: [0.02, 0.35, 0.93], yaw: -22, lean: 5, side: 0, drop: 0.07, z: 0.08, fl: [0.02, 0.24], aim: 0.8 },
    { t: 0.47, l: [0.1, 0.17, 0.58], ld: [0.93, 0.1, -0.1], lf: [0.02, 0.55, 0.83], yaw: -25, lean: 3, drop: 0.06, z: 0.08 },
    { t: 0.62, l: [0.13, 0.06, 0.45], ld: [0.9, 0.2, 0.0], lf: [-0.05, 0.6, 0.78], yaw: -16, lean: 3, drop: 0.05, z: 0.05, aim: 0.3 },
    { t: 0.81, l: [0.15, -0.15, 0.3], ld: [0.4, 0.5, 0.75], lf: [-0.75, 0.2, 0.55], yaw: -4, lean: 2, drop: 0.02, z: 0.01, fl: [0, 0.05], aim: 0 },
  ],
  // Recoil: the palm drawn back to the ribs against its own force, then the whole side behind it.
  recoil: [
    { t: 0, l: [0.16, -0.1, 0.27], ld: [-0.8, 0.45, 0.3], lf: [-0.2, 0.5, 0.84], yaw: 4, lean: 4, drop: 0.03, aim: 0 },
    { t: 0.17, l: [0.26, -0.05, 0.1], ld: [-0.96, 0.1, 0.25], lf: [0.05, 0.93, 0.35], yaw: 28, lean: 6, drop: 0.11, z: -0.05, fl: [0.02, 0.04], aim: 0.5 },
    { t: 0.385, l: [0.28, -0.05, 0.05], ld: [-0.96, 0.1, 0.25], lf: [0.05, 0.93, 0.35], yaw: 36, lean: 8, drop: 0.14, z: -0.07 },
    { t: 0.45, l: [0.06, 0.1, 0.62], ld: FRONT_D, lf: FRONT_F, yaw: -28, lean: 12, drop: 0.13, z: 0.13, fl: [0.02, 0.34], aim: 1 },
    { t: 0.52, l: [0.06, 0.13, 0.61], ld: FRONT_D, lf: [0, 0.98, 0.2], yaw: -32, lean: 9, drop: 0.13, z: 0.14 },
    { t: 0.61, l: [0.07, 0.11, 0.6], ld: FRONT_D, lf: FRONT_F, yaw: -30, lean: 8, drop: 0.12, z: 0.13 },
    { t: 0.73, l: [0.1, 0.03, 0.5], ld: [-0.97, 0.15, 0.1], lf: [-0.05, 0.8, 0.6], yaw: -20, lean: 6, drop: 0.08, z: 0.09, fl: [0.01, 0.24], aim: 0.4 },
  ],
};

/** Where the weapon waits meanwhile: `near` as the other hand leaves it, `low` while the spell is cast. */
interface Hold {
  near: Pick<SwingKey, 'r' | 'd' | 'rf'>;
  low: Pick<SwingKey, 'r' | 'd' | 'rf'>;
  /** The weapon is in the left hand: written as for the right, mirrored with the gesture. */
  left?: boolean;
}
const HOLDS: Partial<Record<WeaponFamily, Hold>> = {
  // A blade falls out to the side, its point low and clear of the arm that casts.
  katana: { near: { r: [-0.18, -0.24, 0.24], d: [-0.24, 0.42, 0.87] }, low: { r: [-0.34, -0.27, 0.05], d: [-0.62, -0.3, 0.72] } },
  longsword: { near: { r: [-0.27, -0.24, 0.2], d: [-0.34, 0.4, 0.85] }, low: { r: [-0.36, -0.25, 0.04], d: [-0.68, -0.26, 0.68] } },
  twinblades: { near: { r: [-0.28, -0.24, 0.18], d: [-0.4, 0.2, 0.89] }, low: { r: [-0.35, -0.24, 0.03], d: [-0.74, -0.24, 0.62] } },
  // The axe goes back against its shoulder, the spear and the staff stand beside.
  greataxe: { near: { r: [-0.23, -0.3, 0.2], d: [0.08, 0.98, 0.12] }, low: { r: [-0.3, -0.26, 0.15], d: [-0.36, 0.9, -0.24] } },
  spear: { near: { r: [-0.3, -0.3, 0.14], d: [0.14, 0.7, 0.7] }, low: { r: [-0.38, -0.2, 0.14], d: [-0.16, 0.86, 0.48] } },
  staff: { near: { r: [-0.3, -0.14, 0.2], d: [-0.05, 0.95, 0.3] }, low: { r: [-0.36, -0.14, 0.12], d: [-0.14, 0.95, 0.26] } },
  wand: { near: { r: [-0.24, -0.16, 0.26], d: [-0.15, 0.6, 0.78] }, low: { r: [-0.34, -0.22, 0.1], d: [-0.4, 0.25, 0.88] } },
  bow: { left: true, near: { r: [-0.24, -0.16, 0.26], d: [0.05, 0.85, 0.5], rf: [-0.6, 0, 0.8] }, low: { r: [-0.34, -0.2, 0.12], d: [-0.12, 0.7, 0.7], rf: [-0.6, -0.2, 0.75] } },
};

/** Each spell's gesture and the actions it performs (none: Elsewhere is gone before it could). */
const CASTS: Partial<Record<SpellId, { gesture: GestureId; actions: readonly Cast[]; other?: Partial<Record<Cast, GestureId>> }>> = {
  lodestone: { gesture: 'cast', actions: ['chains', 'gravity_repel'] },
  recoil: { gesture: 'push', actions: ['gravity_repel'] },
  elsewhere: { gesture: 'seal', actions: [] },
  starfall: { gesture: 'raise', actions: ['starfall'] },
  nova: { gesture: 'press', actions: ['nova'] },
  beam: { gesture: 'push', actions: ['beam'] },
  zoltraak: { gesture: 'point', actions: ['zoltraak', 'zoltraak_charged'] },
  zoltrain: { gesture: 'point', actions: ['zoltrain'] },
  zolrain: { gesture: 'raise', actions: ['zolrain'] },
  zolring: { gesture: 'pull', actions: ['zolring'] },
  zolgrand: { gesture: 'push', actions: ['zolgrand'] },
  rasengan: { gesture: 'push', actions: ['rasengan'] },
  thunder: { gesture: 'point', actions: ['thunder', 'thunder_charged'] },
  cannon: { gesture: 'push', actions: ['cannon'] },
  purple: { gesture: 'push', actions: ['purple'] },
  dawnbringer: { gesture: 'hurl', actions: ['dawnbringer'] },
  sanctum: { gesture: 'raise', actions: ['sanctum'] },
  chains: { gesture: 'press', actions: ['chains', 'chains_yank'], other: { chains_yank: 'pull' } },
  gravity: { gesture: 'push', actions: ['gravity_repel', 'gravity_launch'] },
  bastion: { gesture: 'raise', actions: ['chains'] },
  upheaval: { gesture: 'press', actions: ['upheaval'] },
  boulder: { gesture: 'hurl', actions: ['boulder'] },
  chainbolt: { gesture: 'cast', actions: ['chainbolt'] },
  stormcloud: { gesture: 'raise', actions: ['stormcloud'] },
  cyclone: { gesture: 'sweep', actions: ['cyclone'] },
  updraft: { gesture: 'raise', actions: ['updraft'] },
  wildfire: { gesture: 'sweep', actions: ['wildfire'] },
  riptide: { gesture: 'push', actions: ['riptide'] },
  waterprison: { gesture: 'pull', actions: ['waterprison'] },
  rainfall: { gesture: 'raise', actions: ['rainfall'] },
  icespears: { gesture: 'hurl', actions: ['icespears'] },
  frostbreak: { gesture: 'raise', actions: ['frostbreak', 'frostbreak_burst'] },
  glacier: { gesture: 'raise', actions: ['glacier'] },
  mirror: { gesture: 'ward', actions: ['parry_ward'] },
  lattice: { gesture: 'ward', actions: ['lattice'] },
  cloister: { gesture: 'raise', actions: ['cloister'] },
  veil: { gesture: 'raise', actions: ['veil'] },
  galewheel: { gesture: 'sweep', actions: ['galewheel'] },
  mend: { gesture: 'mend', actions: ['mend'] },
};

/** The beats of a gesture on the clock of an action. */
function timed(g: Gesture, own: Pick<ActionAnim, 'windup' | 'active' | 'recovery'>): HandKey[] {
  const release = SECOND_DRAW + own.windup;
  const over = release + own.active;
  const keys: HandKey[] = [{ t: 0, ...g.start }, { t: SECOND_DRAW, ...g.gather }];
  // A long windup is held, then let go in one blow.
  if (own.windup > 0.16) keys.push({ t: release - 0.1, ...g.gather });
  keys.push({ t: release, ...g.cast });
  if (own.active > 0.16) keys.push({ t: release + 0.08, ...g.follow });
  keys.push({ t: over, ...g.follow }, { t: over + own.recovery, ...g.end });
  return keys;
}

const flip = <T extends V3 | undefined>(v: T): T => (v && [-v[0], v[1], v[2]]) as unknown as T;
const across = (v: readonly [number, number] | undefined): readonly [number, number] | undefined => v && [-v[0], v[1]];

/** The same movement by the other half of the body. */
function mirrored(key: SwingKey): SwingKey {
  const { r, d, rf, l, ld, lf, yaw, side, x, fl, fr, ...rest } = key;
  const out: SwingKey = { ...rest, r: flip(l as V3), d: flip(ld as V3), rf: flip(lf), l: flip(r), ld: flip(d), lf: flip(rf) };
  if (yaw !== undefined) out.yaw = -yaw;
  if (side !== undefined) out.side = -side;
  if (x !== undefined) out.x = -x;
  if (fl) out.fr = across(fl);
  if (fr) out.fl = across(fr);
  return out;
}

/** An action nobody performs: only the seal is seen. */
const SEEN = { windup: 0.05, active: 0.05, recovery: 0.25 };

function swingOf(first: WeaponFamily, hold: Hold, art: SpellId, id: GestureId, own: Pick<ActionAnim, 'windup' | 'active' | 'recovery'>): SwingSpec {
  const gesture = GESTURES[id];
  const need = ART_REQUIREMENT[art];
  // Written for the skill's first action; another one (Lodestone sent off) plays the same after the gathering, in its own time.
  const exact = EXACT[art];
  const pace = exact ? (own.windup + own.active + own.recovery) / (exact[exact.length - 1].t - SECOND_DRAW) : 1;
  const hands = exact?.map((key) => ({ ...key, t: key.t <= SECOND_DRAW ? key.t : SECOND_DRAW + (key.t - SECOND_DRAW) * pace })) ?? timed(gesture, own);
  const last = hands.length - 1;
  const keys = hands.map((key, i): SwingKey => ({ ...key, ...(i === 0 || i === last ? hold.near : hold.low) }));
  // The twin of the blade that waits stays between the thumb and the last fingers.
  const shape: HandShape = first === 'twinblades' ? 'point' : (gesture.shape ?? 'open');
  return {
    id: `free-${first}-${id}`,
    release: SECOND_DRAW + own.windup,
    active: own.active,
    gesture: id,
    school: need.kind === 'spell' ? need.school : undefined,
    left: 'own',
    shot: hold.left ? 'r' : 'l',
    hands: hold.left ? { r: shape, l: 'fist' } : { r: 'fist', l: shape },
    turned: first === 'twinblades' && gesture.turned === true,
    keys: hold.left ? keys.map(mirrored) : keys,
  };
}

export interface FreeHandCast {
  art: SpellId;
  /** The hand that casts. */
  hand: 'l' | 'r';
  /** Played up to `SECOND_DRAW` until the skill begins; every action goes on from there. */
  gather: SwingSpec;
  actions: ReadonlyMap<ActionId, ActionAnim>;
}

function build(first: WeaponFamily, hold: Hold, art: SpellId, cast: NonNullable<(typeof CASTS)[SpellId]>): FreeHandCast {
  const hand = hold.left ? 'r' : 'l';
  const actions = new Map<ActionId, ActionAnim>();
  for (const action of cast.actions) {
    // Only the look is its own: when it fires, holds and lets go is the skill's.
    const { windup, active, recovery, cancelableAfter, rootLock } = ACTION_ANIMS[action];
    const swing = swingOf(first, hold, art, cast.other?.[action] ?? cast.gesture, ACTION_ANIMS[action]);
    actions.set(action, { clip: 'Sword_Idle', layer: 'upper', windup, active, recovery, cancelableAfter, rootLock, swing, blend: SECOND_DRAW, hand });
  }
  const gather = actions.values().next().value?.swing ?? swingOf(first, hold, art, cast.gesture, SEEN);
  return { art, hand, gather, actions };
}

const built = new Map<string, FreeHandCast>();

/** How `art` of a second weapon is cast while `first` stays in the hand, or null where the weapons still change places. */
export function freeHandCast(first: WeaponFamily, second: WeaponFamily, art: SpellId): FreeHandCast | null {
  const cast = CASTS[art];
  const hold = HOLDS[first];
  // A staff or wand floats beside the shoulder and goes where the hand leads it (`hero/FloatingWeapon`).
  if (!cast || !hold || !(second === 'runehands' || second === 'staff' || second === 'wand') || !weaponAllows(art, second)) return null;
  const key = `${first}:${art}`;
  let made = built.get(key);
  if (!made) built.set(key, (made = build(first, hold, art, cast)));
  return made;
}

/** Seconds the whole gesture takes, the gathering included. */
export const freeHandLength = (anim: ActionAnim): number => SECOND_DRAW + actionLength(anim);
