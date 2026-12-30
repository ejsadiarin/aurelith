/**
 * Basic-attack choreography (#89): where the weapon is through each swing.
 *
 * A key names the right grip `r` and where the weapon points `d`; hero space
 * (+X the hero's left, +Y up, +Z ahead), offsets from the chest for a 0.52 m
 * arm, seconds from the start of the attack. The arms are solved onto it
 * (`visuals/hero/WeaponPose`), the path between keys is `visuals/anim/swingPath`.
 * Whatever a key leaves out stays as the key before had it.
 *
 * Pure data: no three.js.
 */
import type { School } from '../game/builds';
import type { GestureId } from './freeHand';
import type { WeaponFamily } from '../game/builds';

export type V3 = readonly [number, number, number];
type V2 = readonly [number, number];

export interface SwingKey {
  t: number;
  /** Right grip and the direction of the weapon (or of an open hand's index side). */
  r: V3;
  d: V3;
  /** Way the right fingers point (default: whatever leaves the wrist relaxed). */
  rf?: V3;
  /** Left hand: along the haft from the right (`haft`), or its own grip and weapon (`own`). */
  along?: number;
  l?: V3;
  ld?: V3;
  lf?: V3;
  /** Torso, degrees: turned to the hero's left, bent forward, tipped to the hero's right. */
  yaw?: number;
  lean?: number;
  side?: number;
  /** Hips, metres: down, to the left, ahead. */
  drop?: number;
  x?: number;
  z?: number;
  /** Feet moved from the idle stance (x, z), metres. */
  fl?: V2;
  fr?: V2;
  /** 0..1 how much the weapon follows the target's height. */
  aim?: number;
}

/**
 * #99: the body on its own clock, so the hips can start, the shoulders follow
 * and the blade arrive last. Turns are headings from the enemy, whatever the
 * clip under it does: 0 is square on, positive to the hero's left. The head
 * stays on the enemy by itself.
 */
export interface BodyKey {
  t: number;
  hip: number;
  chest: number;
  lean?: number;
  side?: number;
  drop?: number;
  x?: number;
  z?: number;
  /** Feet moved from where the clip has them: to the left, ahead, and off the ground on the way (from 0.08 up the step is taken as written). */
  fl?: readonly [number, number, number?];
  fr?: readonly [number, number, number?];
  /** Feet on the spot, degrees: turned to the hero's left, and the heel off the ground. */
  pl?: V2;
  pr?: V2;
}

export type HandShape = 'fist' | 'open' | 'point' | 'rest';

export interface SwingSpec {
  id: string;
  /** Seconds to the blow (or the shot), and how long it is live. The last key ends the attack. */
  release: number;
  active: number;
  /** `haft`: holds the same weapon; `own`: its own path; `free`: the body clip has it. */
  left: 'haft' | 'own' | 'free';
  /** #176: the free hand's gesture; a floating weapon goes where it leads. */
  gesture?: GestureId;
  /** …and the element says round which shoulder. */
  school?: School;
  hands?: { r: HandShape; l: HandShape };
  /** #176: the left blade is turned over in the grip, its point past the little finger. */
  turned?: boolean;
  /** #83: until then (s) the blade is in its scabbard. */
  sheathed?: number;
  /** #218: from here (s) until the release an arrow lies on the string. */
  nock?: number;
  /** Which blade draws a trail; a thrust draws a line along its way. */
  trail?: 'r' | 'l' | 'both' | 'thrust';
  /** The cut in the air, radians: 0 level, π/2 upright (`Vfx.meleeSlash`). */
  roll?: number;
  /** The hand a bare-handed shot leaves from; otherwise it leaves the weapon's crystal. */
  shot?: 'l' | 'r';
  /** A thrust hits a long narrow line instead of an arc. */
  thrust?: boolean;
  keys: readonly SwingKey[];
  /** #99: torso, hips and feet on their own keys; those in `keys` are then ignored. */
  body?: readonly BodyKey[];
}

/* ---- Katana: a draw and two one-handed cuts, then both hands for the last ---- */

/** The free hand closed round the scabbard at the hip. */
const HILT: V3 = [-0.35, 0.65, 0.65];
const SHEATH: V3 = [-0.3, -0.7, 0.6];

const KATANA: SwingSpec[] = [
  {
    // The draw: from the left hip out and level across, the hips thrown open behind it.
    id: 'katana-draw',
    release: 0.17,
    active: 0.08,
    left: 'own',
    trail: 'r',
    roll: -0.16,
    body: [
      { t: 0, hip: 18, chest: 34, lean: 9, drop: 0.07, fl: [0.03, 0.04], fr: [-0.02, -0.04], x: 0.02 },
      { t: 0.1, hip: 38, chest: 66, lean: 13, drop: 0.12, z: 0.02, x: 0.03, pr: [10, 22] },
      { t: 0.135, hip: 6, chest: 52, lean: 11, drop: 0.12, z: 0.1, fl: [0.03, 0.26, 0.11], pr: [0, 10] },
      { t: 0.165, hip: -24, chest: -8, lean: 8, drop: 0.11, z: 0.16, x: 0, fl: [0.03, 0.4], pr: [-12, 0], pl: [-6, 0] },
      { t: 0.205, hip: -40, chest: -48, lean: 6, drop: 0.1, z: 0.18 },
      { t: 0.25, hip: -46, chest: -72, lean: 5, side: 3, drop: 0.09, pr: [-20, 0], pl: [-14, 0] },
      { t: 0.4, hip: -46, chest: -75, lean: 4, drop: 0.085 },
      { t: 0.56, hip: -28, chest: -44, lean: 4, side: 0, drop: 0.05, fl: [0.03, 0.18], fr: [-0.02, -0.02], pl: [0, 0], pr: [0, 0], z: 0.08 },
    ],
    keys: [
      { t: 0, r: [0.12, -0.27, 0.24], d: [0.88, -0.28, 0.1], l: [0.17, -0.31, 0.17], ld: HILT, lf: SHEATH, aim: 0 },
      { t: 0.1, r: [0.18, -0.25, 0.17], d: [0.8, -0.24, -0.55], l: [0.17, -0.26, 0.07] },
      { t: 0.17, r: [-0.05, -0.02, 0.56], d: [0.1, 0.0, 0.99], l: [0.20, -0.26, 0.14], aim: 0.5 },
      { t: 0.205, r: [-0.36, 0.06, 0.42], d: [-0.72, 0.1, 0.69], l: [0.20, -0.26, 0.19] },
      { t: 0.25, r: [-0.54, 0.09, 0.16], d: [-0.97, 0.16, 0.12], l: [0.18, -0.26, 0.22] },
      { t: 0.4, r: [-0.54, 0.1, 0.12], d: [-0.95, 0.24, 0.02], aim: 0 },
      { t: 0.56, r: [-0.4, -0.06, 0.2], d: [-0.6, 0.45, 0.6], l: [0.20, -0.26, 0.19] },
    ],
  },
  {
    // Turned over the shoulder and down through to the left hip.
    id: 'katana-kesa',
    release: 0.16,
    active: 0.08,
    left: 'own',
    trail: 'r',
    roll: 0.75,
    body: [
      { t: 0, hip: -46, chest: -74, lean: 3, drop: 0.08, fl: [0.03, 0.38], fr: [-0.02, -0.04], pl: [-14, 0], pr: [-20, 0], z: 0.16 },
      { t: 0.09, hip: -49, chest: -80, lean: -4, side: 5, drop: 0.03, fl: [0.03, 0.26], fr: [-0.02, 0.02], x: -0.04, z: 0.08 },
      { t: 0.125, hip: -2, chest: -62, lean: 0, drop: 0.05, fr: [-0.01, 0.34, 0.12], pl: [0, 0], pr: [-8, 0], z: 0.14 },
      { t: 0.155, hip: 24, chest: 6, lean: 9, side: 0, drop: 0.1, x: 0, fl: [0.03, 0, 0.1], fr: [0, 0.6], pl: [12, 14], z: 0.18 },
      { t: 0.195, hip: 42, chest: 46, lean: 16, side: -4, drop: 0.14, fl: [0.03, -0.24], fr: [0, 0.64], z: 0.18 },
      { t: 0.24, hip: 47, chest: 66, lean: 18, drop: 0.15, pl: [24, 26], pr: [0, 0] },
      { t: 0.4, hip: 47, chest: 68, lean: 16, drop: 0.14 },
      { t: 0.54, hip: 28, chest: 40, lean: 9, side: 0, drop: 0.07, pl: [0, 0], fl: [0.03, -0.1], fr: [-0.02, 0.4], z: 0.12 },
    ],
    keys: [
      { t: 0, r: [-0.5, 0.18, 0.1], d: [-0.85, 0.5, -0.1], l: [0.18, -0.26, 0.23], ld: HILT, lf: SHEATH, aim: 0 },
      { t: 0.095, r: [-0.36, 0.34, 0.05], d: [-0.55, 0.58, -0.6], l: [0.18, -0.26, 0.23] },
      { t: 0.16, r: [-0.06, 0.1, 0.54], d: [-0.02, 0.26, 0.96], l: [0.20, -0.26, 0.14], aim: 0.5 },
      { t: 0.195, r: [0.14, -0.18, 0.44], d: [0.6, -0.4, 0.69], l: [0.19, -0.26, 0.09] },
      { t: 0.24, r: [0.24, -0.32, 0.24], d: [0.84, -0.5, 0.24], l: [0.18, -0.26, 0.08] },
      { t: 0.4, r: [0.24, -0.32, 0.2], d: [0.84, -0.48, 0.18], aim: 0 },
      { t: 0.54, r: [0.14, -0.3, 0.24], d: [0.7, -0.1, 0.6] },
    ],
  },
  {
    // The edge turned and back up the same way, off the back foot.
    id: 'katana-rising',
    release: 0.15,
    active: 0.08,
    left: 'own',
    trail: 'r',
    roll: -0.75,
    body: [
      { t: 0, hip: 47, chest: 67, lean: 16, side: -4, drop: 0.14, fl: [0.03, -0.24], fr: [0, 0.64], pl: [24, 26], z: 0.18 },
      { t: 0.08, hip: 51, chest: 76, lean: 19, side: -5, drop: 0.17, x: 0.03, z: 0.16 },
      { t: 0.115, hip: 4, chest: 60, lean: 15, drop: 0.13, fl: [0.03, 0.16, 0.12], fr: [-0.01, 0.6], pl: [8, 10], z: 0.2 },
      { t: 0.145, hip: -24, chest: -8, lean: 6, side: 0, drop: 0.06, x: 0, fl: [0.03, 0.52], fr: [-0.02, 0.3, 0.1], pl: [-4, 0], pr: [-10, 12], z: 0.26 },
      { t: 0.185, hip: -40, chest: -44, lean: -3, side: 4, drop: 0.02, fl: [0.03, 0.54], fr: [-0.02, 0.14] },
      { t: 0.235, hip: -46, chest: -70, lean: -7, drop: 0.0, pl: [-14, 0], pr: [-20, 18] },
      { t: 0.4, hip: -46, chest: -73, lean: -7, drop: 0.01 },
      { t: 0.54, hip: -28, chest: -44, lean: 0, side: 0, drop: 0.02, fl: [0.03, 0.3], pl: [0, 0], pr: [0, 0], z: 0.12 },
    ],
    keys: [
      { t: 0, r: [0.23, -0.32, 0.2], d: [0.84, -0.49, 0.12], l: [0.17, -0.26, 0.07], ld: HILT, lf: SHEATH, aim: 0 },
      { t: 0.085, r: [0.21, -0.32, 0.16], d: [0.74, -0.54, -0.4], l: [0.17, -0.26, 0.07] },
      { t: 0.15, r: [-0.08, -0.03, 0.55], d: [0.06, -0.04, 1], l: [0.20, -0.26, 0.13], aim: 0.5 },
      { t: 0.185, r: [-0.32, 0.26, 0.42], d: [-0.52, 0.56, 0.65], l: [0.20, -0.26, 0.19] },
      { t: 0.235, r: [-0.4, 0.42, 0.2], d: [-0.62, 0.78, 0.04], l: [0.19, -0.26, 0.21] },
      { t: 0.4, r: [-0.38, 0.41, 0.15], d: [-0.56, 0.8, -0.18], l: [0.19, -0.26, 0.21], aim: 0 },
      { t: 0.54, r: [-0.3, 0.12, 0.24], d: [-0.4, 0.8, 0.4], l: [0.20, -0.26, 0.18] },
    ],
  },
  {
    // Gathered overhead in both hands, a full step, straight down, and stillness.
    id: 'katana-shomen',
    release: 0.23,
    active: 0.08,
    left: 'haft',
    trail: 'r',
    roll: 1.42,
    body: [
      { t: 0, hip: -46, chest: -72, lean: -6, side: 3, drop: 0.01, fl: [0.03, 0.5], fr: [-0.02, 0.14], pl: [-12, 0], pr: [-20, 16], z: 0.24 },
      { t: 0.1, hip: -44, chest: -62, lean: -9, side: 2, drop: -0.01, fl: [0.03, 0.26], fr: [-0.02, 0.06], pr: [-20, 0], z: 0.1 },
      { t: 0.165, hip: -40, chest: -58, lean: -11, drop: 0.0, fl: [0.03, 0.2], fr: [-0.02, 0.1], z: 0.08 },
      { t: 0.198, hip: -8, chest: -40, lean: -3, drop: 0.04, fr: [-0.01, 0.44, 0.13], pr: [-6, 0], pl: [0, 6], z: 0.18 },
      { t: 0.23, hip: 14, chest: -8, lean: 10, side: 0, drop: 0.11, fl: [0.03, 0.02, 0.09], fr: [0, 0.76], pr: [0, 0], pl: [6, 18], z: 0.24 },
      { t: 0.265, hip: 22, chest: 12, lean: 18, drop: 0.18, fl: [0.03, -0.2], fr: [0, 0.82], z: 0.28 },
      { t: 0.31, hip: 24, chest: 18, lean: 19, drop: 0.19, pl: [10, 26] },
      { t: 0.54, hip: 24, chest: 18, lean: 18, drop: 0.185 },
      { t: 0.78, hip: 0, chest: 0, lean: 7, drop: 0.06, fl: [0.03, -0.06], fr: [-0.02, 0.4], pl: [0, 0], pr: [0, 0], z: 0.13 },
    ],
    keys: [
      { t: 0, r: [-0.28, 0.36, 0.18], d: [-0.4, 0.9, -0.15], along: -0.15, aim: 0 },
      { t: 0.09, r: [-0.07, 0.42, 0.22], d: [-0.06, 0.78, -0.62] },
      { t: 0.165, r: [-0.05, 0.44, 0.19], d: [-0.02, 0.62, -0.78] },
      { t: 0.23, r: [-0.03, 0.12, 0.53], d: [0, 0.3, 0.95], aim: 0.4 },
      { t: 0.265, r: [-0.02, -0.17, 0.47], d: [0.02, -0.22, 0.97] },
      { t: 0.3, r: [-0.02, -0.22, 0.44], d: [0.02, -0.3, 0.95] },
      { t: 0.54, r: [-0.02, -0.22, 0.44], d: [0.02, -0.29, 0.95], aim: 0 },
      { t: 0.78, r: [-0.03, -0.24, 0.32], d: [0.1, 0.35, 0.9] },
    ],
  },
];

/*
 * ---- Longsword: one hand, side to side. The shield arm is the counterweight: it reaches for
 * the enemy as the sword is drawn back, whips past the hip as the cut lands, overshoots, settles ----
 */

/** The shield arm: half hung beside the leading shoulder, so the shield stands upright towards the enemy. */
const GUARD_D: V3 = [-0.35, 0.8, 0.45];
/** Thrown back behind the shoulder, the forearm trails and the shield faces out. */
const BACK_D: V3 = [0.25, 0.85, -0.45];

const LONGSWORD: SwingSpec[] = [
  {
    // From over the right shoulder down across to the left hip.
    id: 'longsword-down',
    release: 0.17,
    active: 0.08,
    left: 'own',
    trail: 'r',
    roll: 0.7,
    body: [
      { t: 0, hip: -34, chest: -54 },
      { t: 0.085, hip: -48, chest: -76, lean: -6, x: -0.03, fr: [0, 0, 0.11] },
      { t: 0.125, hip: -8, chest: -56, lean: -3, fl: [0, 0, 0.1], fr: [0, 0, 0.04] },
      { t: 0.165, hip: 30, chest: 12, lean: 0, x: 0.02, fl: [0, 0], fr: [0, 0] },
      { t: 0.205, hip: 45, chest: 56, side: -4 },
      { t: 0.27, hip: 50, chest: 73, pl: [16, 14] },
      { t: 0.45, hip: 49, chest: 75 },
      { t: 0.64, hip: 26, chest: 40, side: 0, x: 0, fl: [0, 0.3], fr: [0, -0.16], pl: [0, 0] },
    ],
    keys: [
      { t: 0, r: [-0.36, 0.06, 0.2], d: [-0.45, 0.85, 0.1], l: [0.18, -0.1, 0.3], ld: GUARD_D, aim: 0 },
      { t: 0.105, r: [-0.38, 0.3, 0.02], d: [-0.5, 0.6, -0.62], l: [0.1, 0.06, 0.46], ld: GUARD_D },
      { t: 0.17, r: [-0.07, 0.08, 0.55], d: [-0.02, 0.24, 0.97], l: [0.36, 0.02, 0.24], ld: GUARD_D, aim: 0.5 },
      { t: 0.21, r: [0.14, -0.18, 0.44], d: [0.62, -0.38, 0.69], l: [0.47, 0.02, -0.02], ld: GUARD_D },
      { t: 0.26, r: [0.24, -0.3, 0.24], d: [0.88, -0.47, 0.16], l: [0.45, 0.05, -0.24], ld: BACK_D },
      { t: 0.34, r: [0.28, -0.3, 0.16], d: [0.88, -0.45, -0.08], l: [0.39, 0.08, -0.33], ld: BACK_D },
      { t: 0.45, r: [0.28, -0.3, 0.14], d: [0.87, -0.44, -0.14], l: [0.38, -0.02, -0.27], ld: BACK_D, aim: 0 },
      { t: 0.64, r: [0.08, -0.26, 0.28], d: [0.5, 0.0, 0.8], l: [0.28, -0.13, 0.12], ld: GUARD_D },
    ],
  },
  {
    // Back up the other way, off the back foot, past the right shoulder.
    id: 'longsword-rising',
    release: 0.17,
    active: 0.08,
    left: 'own',
    trail: 'r',
    roll: -0.62,
    body: [
      { t: 0, hip: 48, chest: 73, side: -4, pl: [16, 14] },
      { t: 0.085, hip: 53, chest: 80, side: -5, drop: 0.05, pl: [20, 18] },
      { t: 0.125, hip: 12, chest: 58, lean: -4, drop: 0.03, fl: [0, 0.1], pl: [0, 6] },
      { t: 0.165, hip: -28, chest: -10, lean: -8, side: 0, drop: 0, fl: [0.02, 0.18], fr: [0, 0.08], pl: [-10, 0], pr: [-14, 0] },
      { t: 0.205, hip: -45, chest: -55, lean: -17, side: 4, drop: -0.02 },
      { t: 0.27, hip: -50, chest: -74, lean: -21, drop: -0.04, pr: [-24, 0] },
      { t: 0.45, hip: -49, chest: -76, lean: -21 },
      { t: 0.64, hip: -28, chest: -42, lean: -10, side: 0, drop: -0.02, fl: [0, 0.42], fr: [0, -0.16], pl: [0, 0], pr: [0, 0] },
    ],
    keys: [
      { t: 0, r: [0.27, -0.3, 0.16], d: [0.88, -0.44, -0.08], l: [0.38, -0.02, -0.27], ld: BACK_D, aim: 0 },
      { t: 0.105, r: [0.22, -0.28, 0.15], d: [0.76, -0.46, -0.46], l: [0.42, -0.1, -0.18], ld: BACK_D },
      { t: 0.17, r: [-0.07, -0.01, 0.56], d: [0.06, 0.0, 1], l: [0.44, -0.22, 0.12], ld: GUARD_D, aim: 0.5 },
      { t: 0.21, r: [-0.36, 0.2, 0.4], d: [-0.62, 0.42, 0.66], l: [0.31, -0.2, 0.28], ld: GUARD_D },
      { t: 0.26, r: [-0.47, 0.32, 0.17], d: [-0.78, 0.62, 0.04], l: [0.19, -0.11, 0.37], ld: GUARD_D },
      { t: 0.45, r: [-0.47, 0.3, 0.12], d: [-0.76, 0.6, -0.2], l: [0.2, -0.09, 0.36], ld: GUARD_D, aim: 0 },
      { t: 0.64, r: [-0.38, 0.06, 0.2], d: [-0.5, 0.75, 0.35], l: [0.19, -0.12, 0.3], ld: GUARD_D },
    ],
  },
  {
    // A step in and level across, right to left, at the height of the chest.
    id: 'longsword-level',
    release: 0.17,
    active: 0.08,
    left: 'own',
    trail: 'r',
    roll: 0.08,
    body: [
      { t: 0, hip: -49, chest: -75, lean: -19, side: 4, drop: -0.03, fl: [0.02, 0.18], fr: [0, -0.02], pr: [-20, 0] },
      { t: 0.085, hip: -53, chest: -81, lean: -14, side: 3, drop: 0, z: -0.04, x: -0.03, fl: [0, 0.1], pr: [-16, 0] },
      { t: 0.125, hip: -10, chest: -58, lean: -4, z: 0.04, fr: [0, 0.1], pr: [0, 0] },
      { t: 0.165, hip: 30, chest: 12, lean: 2, side: 0, z: 0.12, x: 0.02, fl: [0, 0], fr: [0, 0.2], pl: [10, 10] },
      { t: 0.205, hip: 46, chest: 56, lean: 4, side: -3, drop: 0.03, z: 0.14, fr: [0, 0.24] },
      { t: 0.27, hip: 51, chest: 74, drop: 0.04, pl: [20, 20] },
      { t: 0.45, hip: 50, chest: 76 },
      { t: 0.64, hip: 26, chest: 40, lean: 0, side: 0, drop: 0, z: 0.06, x: 0, fl: [0, 0.36], fr: [0, -0.1], pl: [0, 0] },
    ],
    keys: [
      { t: 0, r: [-0.46, 0.22, 0.12], d: [-0.8, 0.5, -0.2], l: [0.2, -0.09, 0.36], ld: GUARD_D, aim: 0 },
      { t: 0.105, r: [-0.44, 0.06, 0.0], d: [-0.7, 0.1, -0.7], l: [0.1, -0.02, 0.49], ld: GUARD_D },
      { t: 0.17, r: [-0.07, 0.03, 0.56], d: [-0.04, 0.03, 1], l: [0.39, 0, 0.23], ld: GUARD_D, aim: 0.6 },
      { t: 0.21, r: [0.22, -0.02, 0.43], d: [0.76, -0.06, 0.64], l: [0.48, 0.01, -0.03], ld: GUARD_D },
      { t: 0.26, r: [0.34, -0.05, 0.2], d: [0.97, -0.1, 0.16], l: [0.44, 0.01, -0.28], ld: BACK_D },
      { t: 0.34, r: [0.36, -0.05, 0.12], d: [0.97, -0.1, -0.12], l: [0.38, 0.04, -0.36], ld: BACK_D },
      { t: 0.45, r: [0.36, -0.06, 0.1], d: [0.97, -0.08, -0.2], l: [0.38, -0.03, -0.31], ld: BACK_D, aim: 0 },
      { t: 0.64, r: [0.14, -0.14, 0.28], d: [0.7, 0.2, 0.65], l: [0.28, -0.14, 0.1], ld: GUARD_D },
    ],
  },
  {
    // From where that ended all the way back: side on at the end, the shield shoulder to the enemy.
    id: 'longsword-across',
    release: 0.18,
    active: 0.1,
    left: 'own',
    trail: 'r',
    roll: -0.12,
    body: [
      { t: 0, hip: 50, chest: 74, side: -3, drop: 0.02, z: 0.08, fr: [0, 0.14], pl: [20, 20] },
      { t: 0.055, hip: 53, chest: 80, side: -4, drop: 0.04, z: 0.05, fl: [0, 0.08], fr: [0, 0.06], pl: [18, 24] },
      { t: 0.095, hip: 50, chest: 82, lean: -2, drop: 0.03, z: 0.05, fl: [-0.01, 0.3, 0.1], fr: [0, 0.05], pl: [6, 16] },
      { t: 0.135, hip: 10, chest: 60, lean: -6, drop: 0, z: 0.08, fl: [-0.02, 0.62, 0.12], fr: [0, 0.02], pl: [-6, 0], pr: [-8, 8] },
      { t: 0.175, hip: -28, chest: -8, lean: -12, side: 0, drop: -0.05, z: 0.14, fl: [-0.04, 0.9], fr: [-0.02, -0.24, 0.12], pr: [-16, 10] },
      { t: 0.215, hip: -46, chest: -56, lean: -17, side: 3, drop: -0.1, z: 0.16, fl: [-0.04, 0.94], fr: [-0.02, -0.5], pr: [-22, 4] },
      { t: 0.28, hip: -52, chest: -78, lean: -20, drop: -0.12, fr: [-0.02, -0.52], pl: [-16, 0], pr: [-28, 0] },
      { t: 0.48, hip: -52, chest: -80, lean: -20 },
      { t: 0.72, hip: -28, chest: -44, lean: -10, side: 0, drop: -0.12, z: 0.08, fl: [0, 0.8], fr: [0, -0.5], pl: [0, 0], pr: [0, 0] },
    ],
    keys: [
      { t: 0, r: [0.35, -0.04, 0.12], d: [0.97, -0.02, -0.14], l: [0.38, -0.04, -0.28], ld: BACK_D, aim: 0 },
      { t: 0.11, r: [0.29, 0.04, 0.13], d: [0.8, 0.12, -0.6], l: [0.42, -0.1, -0.2], ld: BACK_D },
      { t: 0.18, r: [-0.09, 0.04, 0.56], d: [0.04, 0.03, 1], l: [0.45, -0.09, 0.12], ld: GUARD_D, aim: 0.6 },
      { t: 0.22, r: [-0.42, 0.06, 0.34], d: [-0.76, 0.08, 0.64], l: [0.28, -0.03, 0.4], ld: GUARD_D },
      { t: 0.28, r: [-0.6, 0.07, 0.0], d: [-0.96, 0.12, -0.26], l: [0.07, 0.03, 0.53], ld: GUARD_D },
      { t: 0.48, r: [-0.59, 0.05, -0.06], d: [-0.93, 0.1, -0.35], l: [0.04, -0.03, 0.48], ld: GUARD_D, aim: 0 },
      { t: 0.72, r: [-0.4, 0.0, 0.14], d: [-0.6, 0.65, 0.3], l: [0.16, -0.12, 0.3], ld: GUARD_D },
    ],
  },
];

/* ---- Twin longswords: one turn of the body, back and forth; the blade behind is always the next ---- */

const TWIN: SwingSpec[] = [
  {
    // High right to low left: hip and shoulder go through with it and wind the left blade up.
    id: 'twin-right',
    release: 0.14,
    active: 0.07,
    left: 'own',
    trail: 'r',
    roll: 0.78,
    keys: [
      { t: 0, r: [-0.4, 0.22, 0.12], d: [-0.6, 0.74, -0.25], l: [0.12, -0.14, 0.42], ld: [0.2, 0.25, 0.94], yaw: -36, lean: 0, side: 5, drop: 0.034, fl: [0.04, 0.12], fr: [-0.04, -0.06], aim: 0 },
      { t: 0.08, r: [-0.38, 0.34, 0.02], d: [-0.52, 0.56, -0.64], l: [0.12, -0.08, 0.46], ld: [0.15, 0.3, 0.94], yaw: -48, lean: -4, side: 7, drop: 0.034, z: -0.02 },
      { t: 0.14, r: [-0.06, 0.1, 0.56], d: [-0.02, 0.22, 0.97], l: [0.34, -0.1, 0.2], ld: [0.6, 0.45, 0.66], yaw: 4, lean: 10, side: 0, drop: 0.082, z: 0.16, fr: [-0.02, 0.36], aim: 0.5 },
      { t: 0.175, r: [0.17, -0.2, 0.44], d: [0.62, -0.46, 0.63], l: [0.45, 0.06, 0.0], ld: [0.75, 0.62, 0.1], yaw: 34, lean: 16, side: -5, drop: 0.109, z: 0.2 },
      { t: 0.215, r: [0.27, -0.34, 0.27], d: [0.8, -0.6, 0.12], l: [0.44, 0.2, -0.06], ld: [0.62, 0.7, -0.34], yaw: 42, lean: 17, side: -7, drop: 0.116 },
      { t: 0.31, r: [0.27, -0.34, 0.24], d: [0.8, -0.6, 0.02], l: [0.42, 0.28, -0.05], ld: [0.56, 0.68, -0.48], yaw: 42, lean: 13, side: -7, drop: 0.102, aim: 0 },
      { t: 0.46, r: [0.1, -0.28, 0.3], d: [0.5, -0.2, 0.8], l: [0.4, 0.0, 0.08], ld: [0.6, 0.55, 0.4], yaw: 26, lean: 8, side: -2, drop: 0.061, z: 0.12 },
    ],
  },
  {
    // The same turn let go: high left to low right.
    id: 'twin-left',
    release: 0.14,
    active: 0.07,
    left: 'own',
    trail: 'l',
    roll: -0.78,
    keys: [
      { t: 0, r: [0.26, -0.34, 0.25], d: [0.8, -0.6, 0.04], l: [0.42, 0.27, -0.04], ld: [0.56, 0.68, -0.46], lf: [0.05, 0.29, 0.96], yaw: 42, lean: 13, side: -7, drop: 0.102, z: 0.2, fr: [-0.02, 0.36], fl: [0.04, 0.1], aim: 0 },
      { t: 0.08, r: [0.06, -0.24, 0.42], d: [0.3, -0.05, 0.95], l: [0.38, 0.34, 0.02], ld: [0.52, 0.56, -0.64], lf: [0.02, 0.74, 0.67], yaw: 42, lean: -2, side: -7, drop: 0.061, z: 0.16 },
      { t: 0.14, r: [-0.32, -0.14, 0.24], d: [-0.6, 0.4, 0.69], l: [0.06, 0.1, 0.56], ld: [0.02, 0.22, 0.97], lf: [-0.73, -0.67, 0.17], yaw: -4, lean: 10, side: 0, drop: 0.082, z: 0.24, fl: [0.02, 0.5], aim: 0.5 },
      { t: 0.175, r: [-0.45, 0.04, 0.02], d: [-0.75, 0.62, 0.1], l: [-0.17, -0.2, 0.44], ld: [-0.62, -0.46, 0.63], lf: [0.55, -0.83, -0.07], yaw: -34, lean: 16, side: 5, drop: 0.109, z: 0.27 },
      { t: 0.215, r: [-0.44, 0.19, -0.05], d: [-0.62, 0.7, -0.34], l: [-0.27, -0.34, 0.27], ld: [-0.8, -0.6, 0.12], lf: [0.59, -0.7, 0.4], yaw: -47, lean: 17, side: 7, drop: 0.116 },
      { t: 0.31, r: [-0.42, 0.28, -0.04], d: [-0.56, 0.68, -0.48], l: [-0.26, -0.33, 0.26], ld: [-0.8, -0.58, 0.1], lf: [0.52, -0.67, 0.53], yaw: -47, lean: 12, side: 6, drop: 0.095, aim: 0 },
      { t: 0.46, r: [-0.4, 0.0, 0.08], d: [-0.6, 0.55, 0.4], l: [-0.1, -0.28, 0.3], ld: [-0.5, -0.2, 0.8], lf: [-0.28, -0.88, -0.39], yaw: -26, lean: 8, side: 2, drop: 0.061, z: 0.14 },
    ],
  },
  {
    // Both thrown up and wide, the chest open; then down and across together, onto bent knees.
    id: 'twin-cross',
    release: 0.175,
    active: 0.09,
    left: 'own',
    trail: 'both',
    roll: 0.78,
    keys: [
      { t: 0, r: [-0.41, 0.28, 0.0], d: [-0.56, 0.72, -0.4], l: [-0.2, -0.27, 0.33], ld: [-0.74, -0.35, 0.57], yaw: -40, lean: 8, side: 4, drop: 0.082, z: 0.24, fl: [0.02, 0.5], fr: [-0.02, 0.3], aim: 0 },
      { t: 0.07, r: [-0.39, 0.38, 0.06], d: [-0.52, 0.76, -0.38], l: [0.2, 0.16, 0.42], ld: [0.3, 0.75, 0.58], yaw: -12, lean: -5, side: 1, drop: 0.014, z: 0.18 },
      { t: 0.12, r: [-0.36, 0.42, 0.06], d: [-0.5, 0.62, -0.6], l: [0.36, 0.42, 0.06], ld: [0.5, 0.62, -0.6], yaw: 0, lean: -12, side: 0, drop: -0.01, z: 0.16, fr: [-0.02, 0.4] },
      { t: 0.175, r: [-0.04, 0.12, 0.56], d: [0.2, 0.32, 0.93], l: [0.04, 0.06, 0.55], ld: [-0.2, 0.32, 0.93], lf: [-0.34, -0.91, 0.24], yaw: 0, lean: 11, drop: 0.109, z: 0.36, fr: [-0.02, 0.68], aim: 0.5 },
      { t: 0.215, r: [0.17, -0.16, 0.48], d: [0.64, -0.36, 0.68], l: [-0.17, -0.22, 0.44], ld: [-0.64, -0.36, 0.68], lf: [0.5, -0.86, 0.02], lean: 20, drop: 0.163, z: 0.4 },
      { t: 0.25, r: [0.21, -0.22, 0.43], d: [0.72, -0.44, 0.54], l: [-0.21, -0.28, 0.39], ld: [-0.72, -0.44, 0.54], lf: [0.6, -0.79, 0.16], lean: 21, drop: 0.17 },
      { t: 0.33, r: [0.2, -0.22, 0.42], d: [0.72, -0.42, 0.54], l: [-0.2, -0.28, 0.38], ld: [-0.72, -0.42, 0.54], lf: [0.58, -0.8, 0.15], lean: 19, drop: 0.156, aim: 0 },
      { t: 0.54, r: [-0.3, -0.24, 0.26], d: [-0.4, 0.05, 0.9], l: [0.3, -0.24, 0.26], ld: [0.4, 0.05, 0.9], lf: [-0.37, -0.91, 0.21], lean: 7, drop: 0.061, z: 0.16, fl: [0.02, 0.26], fr: [-0.02, 0.3] },
    ],
  },
];

/* ---- Greataxe: always two-handed; long up, fast down, dead stop, dragged back ---- */

const GREATAXE: SwingSpec[] = [
  {
    // Lifted over the head and dropped: the head lands in front of the feet and stays there.
    id: 'axe-overhead',
    release: 0.62,
    active: 0.13,
    left: 'haft',
    trail: 'r',
    roll: 1.5,
    keys: [
      { t: 0, r: [-0.17, -0.28, 0.25], d: [0.5, 0.8, 0.3], along: 0.4, yaw: -4, lean: 4, aim: 0 },
      { t: 0.24, r: [-0.09, 0.05, 0.3], d: [0.1, 0.99, 0.1], along: 0.36, yaw: -8, lean: -4, drop: -0.01, z: -0.04, fr: [-0.02, -0.1] },
      { t: 0.44, r: [-0.05, 0.46, 0.17], d: [0.02, 0.5, -0.87], along: 0.24, yaw: -6, lean: -13, drop: -0.03, z: -0.1, fr: [-0.02, -0.14] },
      { t: 0.53, r: [-0.05, 0.49, 0.12], d: [0.02, 0.3, -0.95], along: 0.22, yaw: -6, lean: -16, drop: -0.03, z: -0.11 },
      { t: 0.62, r: [0, 0.06, 0.45], d: [0, 0.18, 0.98], along: 0.19, yaw: 2, lean: 18, drop: 0.1, z: 0.12, fr: [0, 0.3], aim: 0.2 },
      { t: 0.67, r: [0.01, -0.34, 0.36], d: [0.02, -0.5, 0.86], along: 0.18, yaw: 4, lean: 36, drop: 0.2, z: 0.16, aim: 0 },
      { t: 0.72, r: [0.01, -0.35, 0.35], d: [0.02, -0.47, 0.88], lean: 34, drop: 0.19 },
      { t: 0.9, r: [0.01, -0.36, 0.35], d: [0.02, -0.49, 0.87], lean: 35, drop: 0.2 },
      { t: 1.14, r: [-0.06, -0.38, 0.24], d: [-0.1, -0.52, 0.84], along: 0.28, yaw: -8, lean: 22, drop: 0.14, z: 0.04 },
      { t: 1.36, r: [-0.17, -0.33, 0.2], d: [-0.1, 0.25, 0.95], along: 0.38, yaw: -10, lean: 9, drop: 0.05, z: 0, fr: [0, 0.1] },
      { t: 1.55, r: [-0.19, -0.32, 0.21], d: [0.45, 0.8, 0.35], along: 0.4, yaw: -4, lean: 3, drop: 0.01, fr: [0, 0] },
    ],
  },
  {
    // Wound up behind the right hip, then all the way round with the hips behind it.
    id: 'axe-wide',
    release: 0.63,
    active: 0.14,
    left: 'haft',
    trail: 'r',
    roll: 0.04,
    keys: [
      { t: 0, r: [-0.18, -0.28, 0.22], d: [0.35, 0.85, 0.35], along: 0.4, yaw: -8, lean: 5, aim: 0 },
      { t: 0.24, r: [-0.26, -0.14, 0.14], d: [-0.6, 0.6, 0.2], along: 0.34, yaw: -40, lean: 6, drop: 0.06, z: -0.04, fr: [-0.06, -0.16] },
      { t: 0.45, r: [-0.25, -0.05, 0.05], d: [-0.72, 0.12, -0.68], along: 0.26, yaw: -72, lean: 9, drop: 0.12, z: -0.08, fr: [-0.08, -0.2] },
      { t: 0.54, r: [-0.24, -0.04, 0.02], d: [-0.62, 0.08, -0.78], along: 0.25, yaw: -77, lean: 9, drop: 0.13 },
      { t: 0.63, r: [-0.04, -0.06, 0.45], d: [-0.05, 0, 1], along: 0.2, yaw: 0, lean: 12, drop: 0.12, z: 0.12, fr: [0, 0.26], aim: 0.5 },
      { t: 0.69, r: [0.2, -0.1, 0.35], d: [0.88, -0.08, 0.46], along: 0.2, yaw: 44, lean: 12, drop: 0.12, z: 0.14 },
      { t: 0.77, r: [0.26, -0.13, 0.2], d: [0.93, -0.1, -0.35], along: 0.22, yaw: 66, lean: 10, drop: 0.11 },
      { t: 0.95, r: [0.26, -0.15, 0.18], d: [0.88, -0.14, -0.46], yaw: 69, lean: 10, drop: 0.11, aim: 0 },
      { t: 1.18, r: [0.12, -0.26, 0.24], d: [0.85, -0.35, 0.3], along: 0.3, yaw: 40, lean: 14, drop: 0.09, z: 0.06 },
      { t: 1.38, r: [-0.08, -0.32, 0.25], d: [0.65, 0.3, 0.65], along: 0.38, yaw: 12, lean: 9, drop: 0.04, z: 0, fr: [0, 0.1] },
      { t: 1.55, r: [-0.18, -0.32, 0.22], d: [0.58, 0.75, 0.3], along: 0.4, yaw: 0, lean: 3, drop: 0.01, fr: [0, 0] },
    ],
  },
  {
    // Dragged low on the left, then heaved up through and over the right shoulder.
    id: 'axe-rising',
    release: 0.63,
    active: 0.14,
    left: 'haft',
    trail: 'r',
    roll: -0.8,
    keys: [
      { t: 0, r: [-0.12, -0.3, 0.25], d: [0.62, 0.6, 0.45], along: 0.4, yaw: 4, lean: 6, aim: 0 },
      { t: 0.24, r: [0.1, -0.28, 0.24], d: [0.88, -0.3, 0.25], along: 0.34, yaw: 36, lean: 14, drop: 0.12, z: -0.02, fl: [0.06, -0.14] },
      { t: 0.45, r: [0.17, -0.27, 0.13], d: [0.66, -0.5, -0.56], along: 0.27, yaw: 62, lean: 20, drop: 0.2, z: -0.05, fl: [0.08, -0.18] },
      { t: 0.54, r: [0.17, -0.27, 0.11], d: [0.58, -0.5, -0.64], along: 0.26, yaw: 66, lean: 21, drop: 0.21 },
      { t: 0.63, r: [-0.01, -0.08, 0.46], d: [0.05, 0.02, 1], along: 0.22, yaw: 6, lean: 8, drop: 0.1, z: 0.12, fl: [0, 0.24], aim: 0.5 },
      { t: 0.69, r: [-0.18, 0.24, 0.37], d: [-0.45, 0.74, 0.5], along: 0.22, yaw: -26, lean: -4, drop: 0.02, z: 0.13 },
      { t: 0.77, r: [-0.22, 0.36, 0.22], d: [-0.62, 0.72, -0.3], along: 0.24, yaw: -44, lean: -9, drop: -0.01 },
      { t: 0.95, r: [-0.22, 0.34, 0.19], d: [-0.6, 0.62, -0.5], yaw: -48, lean: -10, drop: 0, aim: 0 },
      { t: 1.18, r: [-0.24, 0.06, 0.22], d: [-0.35, 0.92, -0.15], along: 0.32, yaw: -30, lean: 0, drop: 0.05, z: 0.04 },
      { t: 1.38, r: [-0.2, -0.24, 0.23], d: [0.2, 0.95, 0.2], along: 0.38, yaw: -10, lean: 5, drop: 0.05, z: 0, fl: [0, 0.08] },
      { t: 1.55, r: [-0.19, -0.32, 0.21], d: [0.55, 0.78, 0.25], along: 0.4, yaw: -2, lean: 3, drop: 0.01, fl: [0, 0] },
    ],
  },
];

/* ---- Spear: the rear hand drives the shaft through the front one ---- */

const SPEAR: SwingSpec[] = [
  {
    id: 'spear-thrust',
    release: 0.18,
    active: 0.1,
    left: 'haft',
    trail: 'thrust',
    thrust: true,
    keys: [
      { t: 0, r: [-0.23, -0.2, 0.02], d: [0.16, 0.08, 0.98], along: 0.46, yaw: -30, lean: 4, drop: 0.05, z: -0.02, fl: [0.02, 0.12], fr: [-0.04, -0.14], aim: 0.6 },
      { t: 0.11, r: [-0.25, -0.13, -0.14], d: [0.16, 0.05, 0.98], along: 0.5, yaw: -44, lean: 2, drop: 0.09, z: -0.07, aim: 1 },
      { t: 0.18, r: [-0.04, 0.01, 0.5], d: [0.01, 0.0, 1], along: 0.2, yaw: 22, lean: 15, drop: 0.12, z: 0.24, fl: [0.02, 0.5] },
      { t: 0.22, r: [-0.03, 0.02, 0.54], d: [0.01, 0.0, 1], along: 0.17, yaw: 28, lean: 17, drop: 0.13, z: 0.28 },
      { t: 0.32, r: [-0.04, 0.0, 0.5], d: [0.01, 0.01, 1], along: 0.19, yaw: 25, lean: 15, drop: 0.12, z: 0.26 },
      { t: 0.47, r: [-0.2, -0.16, 0.08], d: [0.14, 0.1, 0.98], along: 0.42, yaw: -14, lean: 7, drop: 0.07, z: 0.08, fl: [0.02, 0.26], aim: 0.5 },
      { t: 0.68, r: [-0.24, -0.26, 0.06], d: [0.3, 0.18, 0.92], along: 0.42, yaw: -20, lean: 4, drop: 0.04, z: 0.02, fl: [0.02, 0.14], aim: 0 },
    ],
  },
  {
    // Under the guard: sunk into the knees, the point at the thighs.
    id: 'spear-low',
    release: 0.18,
    active: 0.1,
    left: 'haft',
    trail: 'thrust',
    thrust: true,
    keys: [
      { t: 0, r: [-0.23, -0.12, 0.02], d: [0.16, -0.02, 0.98], along: 0.46, yaw: -30, lean: 6, drop: 0.08, z: 0.02, fl: [0.02, 0.22], fr: [-0.04, -0.14], aim: 0.4 },
      { t: 0.11, r: [-0.25, 0.0, -0.13], d: [0.16, -0.2, 0.96], along: 0.5, yaw: -44, lean: 8, drop: 0.16, z: -0.04, aim: 0.4 },
      { t: 0.18, r: [-0.05, -0.16, 0.46], d: [0.01, -0.24, 0.97], along: 0.2, yaw: 22, lean: 25, drop: 0.26, z: 0.26, fl: [0.02, 0.56] },
      { t: 0.22, r: [-0.04, -0.17, 0.49], d: [0.01, -0.25, 0.97], along: 0.17, yaw: 27, lean: 27, drop: 0.28, z: 0.3 },
      { t: 0.32, r: [-0.05, -0.17, 0.46], d: [0.01, -0.24, 0.97], along: 0.19, yaw: 24, lean: 25, drop: 0.26, z: 0.28 },
      { t: 0.47, r: [-0.2, -0.17, 0.08], d: [0.14, -0.04, 0.98], along: 0.42, yaw: -14, lean: 11, drop: 0.13, z: 0.08, fl: [0.02, 0.28] },
      { t: 0.68, r: [-0.24, -0.26, 0.06], d: [0.3, 0.18, 0.92], along: 0.42, yaw: -20, lean: 5, drop: 0.05, z: 0.02, fl: [0.02, 0.14], aim: 0 },
    ],
  },
  {
    // The one sweep: the whole length swung flat to keep them out.
    id: 'spear-sweep',
    release: 0.18,
    active: 0.11,
    left: 'haft',
    trail: 'r',
    roll: 0.05,
    keys: [
      { t: 0, r: [-0.24, -0.14, 0.1], d: [-0.2, 0.12, 0.97], along: 0.4, yaw: -28, lean: 5, drop: 0.07, fl: [0.02, 0.16], fr: [-0.04, -0.1], aim: 0 },
      { t: 0.11, r: [-0.24, -0.08, 0.14], d: [-0.86, 0.16, 0.48], along: 0.36, yaw: -50, lean: 5, drop: 0.1, z: -0.03 },
      { t: 0.18, r: [-0.1, -0.1, 0.38], d: [0.0, 0.0, 1], along: 0.3, yaw: -2, lean: 10, drop: 0.12, z: 0.1, fr: [-0.02, 0.1], aim: 0.6 },
      { t: 0.23, r: [0.04, -0.13, 0.36], d: [0.76, -0.08, 0.64], along: 0.3, yaw: 32, lean: 11, drop: 0.12, z: 0.12 },
      { t: 0.3, r: [0.08, -0.15, 0.3], d: [0.92, -0.1, 0.36], along: 0.3, yaw: 44, lean: 10, drop: 0.11 },
      { t: 0.44, r: [0.06, -0.17, 0.28], d: [0.9, -0.08, 0.42], yaw: 42, lean: 9, drop: 0.1, aim: 0 },
      { t: 0.7, r: [-0.2, -0.26, 0.12], d: [0.4, 0.2, 0.9], along: 0.4, yaw: -8, lean: 4, drop: 0.04, z: 0.02, fr: [-0.02, 0] },
    ],
  },
  {
    // The long step: everything behind the point, the spear run out to its last hand's breadth.
    id: 'spear-lunge',
    release: 0.18,
    active: 0.12,
    left: 'haft',
    trail: 'thrust',
    thrust: true,
    keys: [
      { t: 0, r: [-0.22, -0.12, 0.06], d: [0.2, 0.08, 0.97], along: 0.44, yaw: -26, lean: 4, drop: 0.07, z: 0, fl: [0.02, 0.14], fr: [-0.04, -0.14], aim: 0.6 },
      { t: 0.11, r: [-0.25, 0.02, -0.15], d: [0.16, 0.0, 0.98], along: 0.5, yaw: -52, lean: 0, drop: 0.11, z: -0.12, fr: [-0.05, -0.24], aim: 1 },
      { t: 0.18, r: [-0.02, 0.06, 0.5], d: [0, 0, 1], along: 0.14, yaw: 34, lean: 20, drop: 0.24, z: 0.42, fl: [0.02, 0.78], fr: [-0.05, -0.2] },
      { t: 0.23, r: [-0.01, 0.07, 0.56], d: [0, 0, 1], along: 0.11, yaw: 42, lean: 23, drop: 0.27, z: 0.48 },
      { t: 0.35, r: [-0.02, 0.06, 0.53], d: [0, 0.01, 1], along: 0.13, yaw: 39, lean: 21, drop: 0.25, z: 0.46 },
      { t: 0.52, r: [-0.18, -0.14, 0.12], d: [0.14, 0.1, 0.98], along: 0.38, yaw: -6, lean: 9, drop: 0.12, z: 0.16, fl: [0.02, 0.34], fr: [-0.04, -0.1], aim: 0.5 },
      { t: 0.74, r: [-0.24, -0.26, 0.06], d: [0.3, 0.18, 0.92], along: 0.42, yaw: -20, lean: 4, drop: 0.05, z: 0.03, fl: [0.02, 0.14], aim: 0 },
    ],
  },
];

/* ---- Staff: held aslant, the crystal up and leaning out over the enemy; never level, that is the wand ---- */

const STAFF: SwingSpec[] = [
  {
    // One hand: drawn upright to the shoulder, then the whole staff pushed out on a step.
    id: 'staff-push',
    release: 0.3,
    active: 0.12,
    left: 'own',
    hands: { r: 'fist', l: 'open' },
    keys: [
      { t: 0, r: [-0.3, -0.12, 0.18], d: [-0.05, 0.96, 0.26], l: [0.2, -0.2, 0.22], ld: [-0.7, 0.5, 0.4], lf: [-0.2, 0.2, 0.9], yaw: -8, lean: 0, aim: 0 },
      { t: 0.17, r: [-0.34, -0.06, 0.04], d: [-0.1, 0.96, 0.1], l: [0.14, 0.02, 0.4], ld: [-0.9, 0.2, 0.1], lf: [-0.1, 0.85, 0.5], yaw: -28, lean: -4, drop: 0.03, z: -0.05, fl: [0.02, 0.06], fr: [-0.03, -0.1], aim: 0.2 },
      { t: 0.28, r: [-0.17, 0.02, 0.53], d: [-0.02, 0.7, 0.71], l: [0.3, -0.18, 0.04], ld: [-0.6, 0.2, 0.7], lf: [0.3, -0.5, 0.7], yaw: 22, lean: 7, drop: 0.06, z: 0.14, fr: [0, 0.34], aim: 0.35 },
      { t: 0.33, r: [-0.16, 0.03, 0.55], d: [-0.02, 0.67, 0.74], l: [0.32, -0.2, 0.0], lf: [0.3, -0.5, 0.7], yaw: 25, lean: 8, z: 0.16 },
      { t: 0.6, r: [-0.17, 0.01, 0.52], d: [-0.02, 0.71, 0.7], l: [0.31, -0.2, 0.02], lf: [0.3, -0.5, 0.7], yaw: 22, lean: 6, z: 0.14 },
      { t: 0.94, r: [-0.28, -0.12, 0.22], d: [-0.02, 0.92, 0.38], l: [0.26, -0.24, 0.1], ld: [-0.6, 0.3, 0.7], lf: [0.1, -0.7, 0.6], yaw: 4, lean: 1, drop: 0.01, z: 0.02, fr: [0, 0.08], aim: 0 },
    ],
  },
  {
    // Side on, both hands: planted low, then driven up and forward along its own slant.
    id: 'staff-brace',
    release: 0.3,
    active: 0.12,
    left: 'haft',
    hands: { r: 'fist', l: 'fist' },
    keys: [
      { t: 0, r: [-0.28, -0.16, 0.18], d: [0.02, 0.92, 0.38], along: 0.3, yaw: -12, lean: 1, aim: 0 },
      { t: 0.17, r: [-0.26, -0.3, 0.0], d: [0.16, 0.8, 0.56], along: 0.36, yaw: -42, lean: 3, drop: 0.12, z: -0.06, fl: [0.03, 0.22], fr: [-0.05, -0.14], aim: 0.2 },
      { t: 0.28, r: [-0.16, -0.14, 0.3], d: [0.12, 0.69, 0.71], along: 0.32, yaw: -26, lean: 9, drop: 0.1, z: 0.14, fl: [0.03, 0.4], aim: 0.35 },
      { t: 0.33, r: [-0.15, -0.12, 0.33], d: [0.11, 0.67, 0.73], along: 0.31, yaw: -24, lean: 10, z: 0.17 },
      { t: 0.6, r: [-0.17, -0.15, 0.29], d: [0.12, 0.7, 0.7], along: 0.32, yaw: -26, lean: 8, z: 0.13 },
      { t: 0.94, r: [-0.27, -0.14, 0.18], d: [0.03, 0.9, 0.42], along: 0.3, yaw: -6, lean: 1, drop: 0.02, z: 0.01, fl: [0.01, 0.08], fr: [-0.02, -0.02], aim: 0 },
    ],
  },
  {
    // Lifted high to the right, then tilted down over the enemy while the free palm points it out.
    id: 'staff-tilt',
    release: 0.3,
    active: 0.12,
    left: 'own',
    hands: { r: 'fist', l: 'open' },
    keys: [
      { t: 0, r: [-0.3, -0.06, 0.2], d: [-0.05, 0.95, 0.28], l: [0.22, -0.18, 0.2], ld: [-0.8, 0.4, 0.4], lf: [0, 0.2, 0.95], yaw: -4, lean: 0, aim: 0 },
      { t: 0.17, r: [-0.34, 0.26, 0.12], d: [-0.24, 0.95, -0.2], l: [0.18, -0.02, 0.2], ld: [-0.95, 0.2, 0.1], lf: [0, 0.85, 0.5], yaw: 6, lean: -8, drop: -0.01, z: -0.03, aim: 0.2 },
      { t: 0.28, r: [-0.34, 0.3, 0.28], d: [0.02, 0.71, 0.7], l: [0.09, 0.12, 0.58], ld: [-1, 0.05, 0], lf: [0, 0.94, 0.34], yaw: -24, lean: 5, drop: 0.04, z: 0.1, fl: [0.03, 0.32], aim: 0.35 },
      { t: 0.33, r: [-0.33, 0.28, 0.31], d: [0.03, 0.66, 0.75], l: [0.09, 0.13, 0.59], lf: [0, 0.96, 0.28], yaw: -26, lean: 7, drop: 0.05, z: 0.12 },
      { t: 0.6, r: [-0.34, 0.27, 0.29], d: [0.02, 0.7, 0.71], l: [0.09, 0.12, 0.57], lf: [0, 0.95, 0.31], yaw: -24, lean: 5, z: 0.1 },
      { t: 0.94, r: [-0.28, -0.1, 0.2], d: [-0.02, 0.92, 0.38], l: [0.24, -0.22, 0.16], ld: [-0.8, 0.3, 0.5], lf: [0.1, -0.5, 0.8], yaw: -2, lean: 0, drop: 0, z: 0.01, fl: [0.01, 0.05], aim: 0 },
    ],
  },
];

/* ---- Wand: upright, all in the forearm and wrist ---- */

const WAND: SwingSpec[] = [
  {
    id: 'wand-point',
    release: 0.17,
    active: 0.07,
    left: 'free',
    keys: [
      { t: 0, r: [-0.2, -0.06, 0.28], d: [-0.08, 0.8, 0.6], yaw: 0, aim: 0.3 },
      { t: 0.09, r: [-0.21, 0.08, 0.2], d: [-0.12, 0.92, 0.36], yaw: -10, lean: -2, aim: 0.6 },
      { t: 0.16, r: [-0.1, 0.11, 0.5], d: [0.04, 0.02, 1], yaw: 12, lean: 3, z: 0.03, fr: [0, 0.1], aim: 1 },
      { t: 0.21, r: [-0.1, 0.12, 0.49], d: [0.04, 0.1, 0.99], yaw: 12, lean: 2 },
      { t: 0.42, r: [-0.11, 0.09, 0.47], d: [0.04, 0.04, 1], yaw: 10, lean: 2 },
      { t: 0.7, r: [-0.2, -0.08, 0.3], d: [-0.02, 0.6, 0.8], yaw: 0, lean: 0, z: 0, fr: [0, 0], aim: 0 },
    ],
  },
  {
    // A flick from the left shoulder that stops dead on the target.
    id: 'wand-flick',
    release: 0.17,
    active: 0.07,
    left: 'free',
    keys: [
      { t: 0, r: [-0.12, 0.0, 0.32], d: [0.35, 0.75, 0.55], yaw: 4, aim: 0.3 },
      { t: 0.09, r: [0.02, 0.12, 0.28], d: [0.78, 0.6, 0.15], yaw: 14, lean: -1, aim: 0.6 },
      { t: 0.16, r: [-0.13, 0.1, 0.49], d: [-0.05, 0.02, 1], yaw: 6, lean: 3, z: 0.02, aim: 1 },
      { t: 0.21, r: [-0.14, 0.1, 0.48], d: [-0.1, 0.05, 0.99], yaw: 4, lean: 3 },
      { t: 0.42, r: [-0.13, 0.08, 0.47], d: [0.0, 0.04, 1], yaw: 5, lean: 2 },
      { t: 0.7, r: [-0.2, -0.08, 0.3], d: [-0.02, 0.6, 0.8], yaw: 0, lean: 0, z: 0, aim: 0 },
    ],
  },
  {
    // A small circle drawn in the air, closed on the target.
    id: 'wand-circle',
    release: 0.23,
    active: 0.07,
    left: 'free',
    keys: [
      { t: 0, r: [-0.14, 0.02, 0.38], d: [0.05, 0.62, 0.78], yaw: 2, aim: 0.3 },
      { t: 0.05, r: [-0.1, 0.07, 0.4], d: [0.4, 0.36, 0.84], yaw: 3, aim: 0.6 },
      { t: 0.1, r: [-0.09, 0.03, 0.42], d: [0.35, -0.2, 0.91], yaw: 4, aim: 0.8 },
      { t: 0.145, r: [-0.13, 0.03, 0.43], d: [-0.3, -0.18, 0.93], yaw: 5 },
      { t: 0.18, r: [-0.14, 0.09, 0.44], d: [-0.24, 0.26, 0.93], yaw: 7, aim: 1 },
      { t: 0.22, r: [-0.1, 0.1, 0.5], d: [0.03, 0.01, 1], yaw: 11, lean: 3, z: 0.03, fr: [0, 0.1] },
      { t: 0.27, r: [-0.1, 0.1, 0.49], d: [0.03, 0.08, 0.99], lean: 2 },
      { t: 0.44, r: [-0.11, 0.08, 0.47], d: [0.03, 0.03, 1], yaw: 9 },
      { t: 0.72, r: [-0.2, -0.08, 0.3], d: [-0.02, 0.6, 0.8], yaw: 0, lean: 0, z: 0, fr: [0, 0], aim: 0 },
    ],
  },
];

/* ---- Bare hands: one straight line, shoulder to palm, at the enemy; `d` is the index side of the hand ---- */

const RUNEHANDS: SwingSpec[] = [
  {
    // The left arm straight out, palm to the enemy; the right drawn to the hip.
    id: 'rune-left',
    release: 0.22,
    active: 0.1,
    shot: 'l',
    left: 'own',
    hands: { r: 'rest', l: 'open' },
    keys: [
      { t: 0, r: [-0.18, -0.12, 0.28], d: [0.8, 0.5, 0.2], rf: [0.1, 0.2, 0.95], l: [0.18, -0.12, 0.26], ld: [-0.9, 0.3, 0.2], lf: [-0.1, 0.5, 0.85], yaw: 6, aim: 0.2 },
      { t: 0.12, r: [-0.14, 0.0, 0.36], d: [0.9, 0.3, 0.1], rf: [0.1, 0.6, 0.8], l: [0.2, 0.02, 0.14], ld: [-0.95, 0.1, 0.2], lf: [0, 0.9, 0.4], yaw: 18, lean: -2, z: -0.02, aim: 0.6 },
      { t: 0.21, r: [-0.24, -0.2, 0.08], d: [0.3, 0.75, 0.6], rf: [0.2, -0.5, 0.8], l: [0.07, 0.16, 0.62], ld: [-1, 0.03, 0], lf: [0, 0.96, 0.28], yaw: -24, lean: 3, z: 0.06, fl: [0.02, 0.22], aim: 1 },
      { t: 0.27, r: [-0.25, -0.22, 0.04], d: [0.3, 0.75, 0.6], rf: [0.2, -0.5, 0.8], l: [0.07, 0.17, 0.62], lf: [0, 0.98, 0.2], yaw: -26, lean: 2, z: 0.07 },
      { t: 0.54, r: [-0.25, -0.22, 0.05], d: [0.3, 0.75, 0.6], rf: [0.2, -0.5, 0.8], l: [0.07, 0.16, 0.62], lf: [0, 0.97, 0.24], yaw: -25 },
      { t: 0.84, r: [-0.2, -0.2, 0.22], d: [0.7, 0.55, 0.3], rf: [0.1, -0.2, 0.95], l: [0.18, -0.16, 0.28], ld: [-0.85, 0.35, 0.3], lf: [-0.1, 0, 0.95], yaw: -4, lean: 0, z: 0.01, fl: [0, 0.04], aim: 0 },
    ],
  },
  {
    // The turn comes back and the right arm takes its place.
    id: 'rune-right',
    release: 0.22,
    active: 0.1,
    shot: 'r',
    left: 'own',
    hands: { r: 'open', l: 'rest' },
    keys: [
      { t: 0, r: [-0.23, -0.16, 0.12], d: [0.6, 0.6, 0.5], rf: [0.1, 0.1, 0.95], l: [0.09, 0.1, 0.56], ld: [-1, 0.05, 0], lf: [0, 0.85, 0.5], yaw: -22, z: 0.05, fl: [0.02, 0.2], aim: 0.6 },
      { t: 0.12, r: [-0.21, 0.02, 0.13], d: [0.95, 0.1, 0.2], rf: [0, 0.9, 0.4], l: [0.14, 0.0, 0.38], ld: [-0.9, 0.3, 0.1], lf: [-0.1, 0.6, 0.8], yaw: -20, lean: -2, z: 0.0 },
      { t: 0.21, r: [-0.07, 0.16, 0.62], d: [1, 0.03, 0], rf: [0, 0.96, 0.28], l: [0.24, -0.2, 0.08], ld: [-0.3, 0.75, 0.6], lf: [-0.2, -0.5, 0.8], yaw: 24, lean: 3, z: 0.08, fr: [0, 0.26], aim: 1 },
      { t: 0.27, r: [-0.07, 0.17, 0.62], rf: [0, 0.98, 0.2], d: [1, 0.03, 0], l: [0.25, -0.22, 0.04], lf: [-0.2, -0.5, 0.8], yaw: 26, lean: 2, z: 0.09 },
      { t: 0.54, r: [-0.07, 0.16, 0.62], rf: [0, 0.97, 0.24], d: [1, 0.03, 0], l: [0.25, -0.22, 0.05], lf: [-0.2, -0.5, 0.8], yaw: 25 },
      { t: 0.84, r: [-0.18, -0.16, 0.28], d: [0.85, 0.35, 0.3], rf: [0.1, 0, 0.95], l: [0.2, -0.2, 0.22], ld: [-0.7, 0.55, 0.3], lf: [-0.1, -0.2, 0.95], yaw: 4, lean: 0, z: 0.01, fl: [0, 0.04], fr: [0, 0.06], aim: 0 },
    ],
  },
  {
    // Two fingers at the end of a straight arm, the other hand closed on the wrist.
    id: 'rune-point',
    release: 0.22,
    active: 0.1,
    shot: 'r',
    left: 'own',
    hands: { r: 'point', l: 'rest' },
    keys: [
      { t: 0, r: [-0.1, 0.06, 0.5], d: [0.8, 0.6, 0.0], rf: [0.05, 0.4, 0.9], l: [0.16, -0.14, 0.2], ld: [-0.5, 0.5, 0.7], lf: [-0.6, 0.1, 0.7], yaw: 18, z: 0.05, fr: [0, 0.2], aim: 0.6 },
      { t: 0.12, r: [-0.12, 0.12, 0.27], d: [0.65, 0.6, -0.45], rf: [0.0, 0.7, 0.7], l: [-0.02, 0.05, 0.24], ld: [-0.3, 0.5, 0.8], lf: [-0.9, 0.3, 0], yaw: 4, lean: -2, z: 0.0 },
      { t: 0.21, r: [-0.05, 0.11, 0.62], d: [0.72, 0.69, 0], rf: [0.01, 0, 1], l: [-0.02, 0.06, 0.46], ld: [-0.15, 0.4, 0.9], lf: [-0.95, 0.3, 0.1], yaw: 18, lean: 4, z: 0.08, fr: [0, 0.28], aim: 1 },
      { t: 0.27, r: [-0.05, 0.13, 0.6], d: [0.72, 0.69, 0], rf: [0.01, 0.08, 1], l: [-0.02, 0.08, 0.44], lf: [-0.95, 0.3, 0.1], yaw: 17, lean: 2 },
      { t: 0.54, r: [-0.05, 0.11, 0.61], d: [0.72, 0.69, 0], rf: [0.01, 0.01, 1], l: [-0.02, 0.06, 0.45], lf: [-0.95, 0.3, 0.1], yaw: 17 },
      { t: 0.84, r: [-0.17, -0.18, 0.28], d: [0.8, 0.5, 0.2], rf: [0.05, -0.1, 0.95], l: [0.14, -0.2, 0.26], ld: [-0.6, 0.4, 0.6], lf: [-0.5, 0, 0.8], yaw: 2, lean: 0, z: 0.01, fr: [0, 0.05], aim: 0 },
    ],
  },
];

/* ---- Bow: side on, the left arm out, the string to the cheek; `ld` is the way the bow stands ---- */

const BOW_UP: V3 = [-0.12, 1, 0];
const BOW_PALM: V3 = [0.6, 0, 0.8];

const BOW: SwingSpec[] = [
  {
    // The arrow laid on as the bow comes up, drawn through the push of the front arm, held a breath, loosed.
    id: 'bow-draw',
    nock: 0.03,
    release: 0.22,
    active: 0.06,
    left: 'own',
    hands: { r: 'fist', l: 'fist' },
    body: [
      { t: 0, hip: -16, chest: -26, lean: 3, drop: 0.02 },
      { t: 0.07, hip: -34, chest: -52, lean: 2, drop: 0.05, fl: [0.03, 0.12, 0.03], fr: [-0.03, -0.1] },
      { t: 0.17, hip: -44, chest: -74, lean: -2, drop: 0.07, z: 0.03, fl: [0.03, 0.22], fr: [-0.04, -0.18], pr: [-30, 0] },
      { t: 0.22, hip: -45, chest: -77, lean: -3, drop: 0.07 },
      { t: 0.27, hip: -46, chest: -82, lean: -2, drop: 0.06, z: 0.04 },
      { t: 0.44, hip: -44, chest: -78, lean: -1, drop: 0.06 },
      { t: 0.74, hip: -22, chest: -34, lean: 2, drop: 0.03, z: 0, fl: [0.02, 0.08], fr: [-0.02, -0.06], pr: [0, 0] },
    ],
    keys: [
      { t: 0, r: [-0.08, -0.04, 0.32], d: [0.3, 0.9, 0.2], rf: [0.3, 0, 0.95], l: [0.12, -0.02, 0.44], ld: BOW_UP, lf: BOW_PALM, aim: 0.5 },
      { t: 0.07, r: [-0.01, 0.13, 0.4], d: [0.2, 0.95, 0.1], rf: [0.2, 0, 1], l: [0.05, 0.13, 0.62], ld: BOW_UP, lf: BOW_PALM, aim: 1 },
      { t: 0.17, r: [-0.07, 0.2, 0.05], d: [0.15, 0.97, 0.05], rf: [0.15, 0, 1], l: [0.02, 0.16, 0.67], ld: BOW_UP, lf: BOW_PALM },
      { t: 0.22, r: [-0.07, 0.205, 0.03], d: [0.15, 0.97, 0.05], rf: [0.15, 0, 1], l: [0.02, 0.165, 0.675], ld: BOW_UP, lf: BOW_PALM },
      { t: 0.265, r: [-0.15, 0.24, -0.13], d: [0.1, 0.9, 0.3], rf: [0.1, 0.3, 0.9], l: [0.02, 0.15, 0.68], ld: [-0.12, 1, 0.22], lf: BOW_PALM },
      { t: 0.44, r: [-0.18, 0.21, -0.14], d: [0.1, 0.9, 0.3], rf: [0.1, 0.2, 0.9], l: [0.03, 0.12, 0.67], ld: [-0.12, 1, 0.12], lf: BOW_PALM, aim: 0.6 },
      { t: 0.74, r: [-0.2, -0.14, 0.2], d: [0.3, 0.85, 0.4], rf: [0.2, -0.3, 0.9], l: [0.2, -0.14, 0.34], ld: [-0.1, 0.95, 0.3], lf: BOW_PALM, aim: 0 },
    ],
  },
];

const later = (t: number, by: number): number => +(t * by).toFixed(3);
/** The same moves, taken more slowly. */
const slower = (specs: readonly SwingSpec[], by: number): SwingSpec[] =>
  specs.map((s) => ({
    ...s,
    release: later(s.release, by),
    active: later(s.active, by),
    ...(s.sheathed === undefined ? {} : { sheathed: later(s.sheathed, by) }),
    keys: s.keys.map((k) => ({ ...k, t: later(k.t, by) })),
    ...(s.body ? { body: s.body.map((k) => ({ ...k, t: later(k.t, by) })) } : {}),
  }));
/** #258: magic's basics take their time; `FAMILY` has the pace. */
const MAGIC = 1.26;

export const SWINGS: Partial<Record<WeaponFamily, readonly SwingSpec[]>> = {
  katana: KATANA,
  longsword: LONGSWORD,
  twinblades: TWIN,
  greataxe: GREATAXE,
  spear: SPEAR,
  staff: slower(STAFF, MAGIC),
  wand: slower(WAND, MAGIC),
  runehands: slower(RUNEHANDS, MAGIC),
  bow: BOW,
};
