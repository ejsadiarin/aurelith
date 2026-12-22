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

export type HandShape = 'fist' | 'open' | 'point' | 'rest';

export interface SwingSpec {
  id: string;
  /** Seconds to the blow (or the shot), and how long it is live. The last key ends the attack. */
  release: number;
  active: number;
  /** `haft`: holds the same weapon; `own`: its own path; `free`: the body clip has it. */
  left: 'haft' | 'own' | 'free';
  hands?: { r: HandShape; l: HandShape };
  /** #83: until then (s) the blade is in its scabbard. */
  sheathed?: number;
  /** Which blade draws a trail; a thrust draws a line along its way. */
  trail?: 'r' | 'l' | 'both' | 'thrust';
  /** The cut in the air, radians: 0 level, π/2 upright (`Vfx.meleeSlash`). */
  roll?: number;
  /** The hand a bare-handed shot leaves from; otherwise it leaves the weapon's crystal. */
  shot?: 'r' | 'both';
  /** A thrust hits a long narrow line instead of an arc. */
  thrust?: boolean;
  keys: readonly SwingKey[];
}

/** Mirror a vector across the body. */
const flip = (v: V3): V3 => [-v[0], v[1], v[2]];

/* ---- Katana: both hands for the draw, then one-handed cuts that flow on ---- */

/** The free hand closed round the scabbard at the hip. */
const HILT: V3 = [-0.35, 0.65, 0.65];
const SHEATH: V3 = [-0.3, -0.7, 0.6];

const KATANA: SwingSpec[] = [
  {
    // From the right shoulder down through to the left hip, both hands on the grip.
    id: 'katana-kesa',
    release: 0.15,
    active: 0.1,
    left: 'haft',
    trail: 'r',
    roll: 0.75,
    keys: [
      { t: 0, r: [-0.18, 0.02, 0.28], d: [-0.25, 0.95, 0.1], along: -0.15, yaw: -14, lean: 2, aim: 0.2 },
      { t: 0.09, r: [-0.24, 0.2, 0.14], d: [-0.42, 0.62, -0.66], yaw: -36, lean: -4, z: -0.04, fr: [0, -0.06] },
      { t: 0.15, r: [-0.01, 0.05, 0.44], d: [0.02, 0.34, 0.94], yaw: 2, lean: 8, drop: 0.05, z: 0.1, fr: [0.02, 0.22], aim: 0.4 },
      { t: 0.19, r: [0.08, -0.22, 0.38], d: [0.52, -0.4, 0.75], yaw: 24, lean: 15, drop: 0.09, z: 0.14 },
      { t: 0.24, r: [0.13, -0.32, 0.25], d: [0.78, -0.52, 0.32], yaw: 32, lean: 17, drop: 0.1 },
      { t: 0.4, r: [0.14, -0.33, 0.22], d: [0.82, -0.52, 0.18], yaw: 33, lean: 15, drop: 0.09, aim: 0 },
      { t: 0.5, r: [0.12, -0.32, 0.24], d: [0.8, -0.5, 0.25], yaw: 26, lean: 11, drop: 0.07 },
    ],
  },
  {
    // Out of the left hip and up across: the left hand lets go and stays at the scabbard.
    id: 'katana-rising',
    release: 0.14,
    active: 0.08,
    left: 'own',
    trail: 'r',
    roll: -0.7,
    keys: [
      { t: 0, r: [0.15, -0.31, 0.2], d: [0.84, -0.5, -0.02], l: [0.2, -0.33, 0.12], ld: HILT, lf: SHEATH, yaw: 34, lean: 14, drop: 0.09, z: 0.1, fr: [0.02, 0.22], aim: 0 },
      { t: 0.08, r: [0.14, -0.29, 0.16], d: [0.8, -0.5, -0.34], l: [0.22, -0.34, 0.08], yaw: 38, lean: 14, drop: 0.11 },
      { t: 0.14, r: [-0.08, -0.06, 0.5], d: [0.12, -0.08, 0.99], l: [0.24, -0.34, 0.02], yaw: 4, lean: 6, drop: 0.07, z: 0.13, aim: 0.4 },
      { t: 0.18, r: [-0.33, 0.17, 0.4], d: [-0.52, 0.5, 0.69], l: [0.26, -0.33, -0.03], yaw: -22, lean: -1, drop: 0.03 },
      { t: 0.23, r: [-0.43, 0.29, 0.21], d: [-0.68, 0.72, 0.12], l: [0.27, -0.33, -0.05], yaw: -32, lean: -4, drop: 0.02 },
      { t: 0.4, r: [-0.44, 0.27, 0.16], d: [-0.76, 0.64, -0.08], yaw: -34, lean: -3, aim: 0 },
      { t: 0.5, r: [-0.4, 0.15, 0.2], d: [-0.7, 0.6, 0.2], l: [0.25, -0.32, 0.02], yaw: -24, lean: 0 },
    ],
  },
  {
    // Level, right to left, at the height of the chest.
    id: 'katana-level',
    release: 0.14,
    active: 0.08,
    left: 'own',
    trail: 'r',
    roll: 0.05,
    keys: [
      { t: 0, r: [-0.43, 0.2, 0.12], d: [-0.8, 0.5, -0.25], l: [0.25, -0.32, 0], ld: HILT, lf: SHEATH, yaw: -34, lean: 0, drop: 0.03, z: 0.06, fr: [0.02, 0.18], fl: [0.02, 0], aim: 0 },
      { t: 0.08, r: [-0.4, 0.07, 0.04], d: [-0.68, 0.1, -0.72], l: [0.22, -0.24, 0.16], yaw: -42, lean: 3, drop: 0.07, fl: [0.02, 0.16], fr: [0.02, 0.08] },
      { t: 0.14, r: [-0.08, 0.03, 0.52], d: [-0.06, 0.02, 1], l: [0.26, -0.3, 0.04], yaw: -2, lean: 7, drop: 0.09, z: 0.14, fl: [0.02, 0.3], aim: 0.6 },
      { t: 0.18, r: [0.16, -0.02, 0.43], d: [0.74, -0.05, 0.66], l: [0.28, -0.33, -0.03], yaw: 26, lean: 8, drop: 0.09 },
      { t: 0.23, r: [0.25, -0.05, 0.28], d: [0.98, -0.08, 0.05], l: [0.28, -0.34, -0.06], yaw: 38, lean: 8, drop: 0.08 },
      { t: 0.4, r: [0.25, -0.06, 0.24], d: [0.98, -0.1, -0.14], yaw: 40, lean: 7, drop: 0.07, aim: 0 },
      { t: 0.5, r: [0.16, -0.1, 0.27], d: [0.9, 0.05, 0.3], yaw: 28, lean: 5, drop: 0.05 },
    ],
  },
  {
    // The reverse: a backhand from the left shoulder down to the right.
    id: 'katana-reverse',
    release: 0.14,
    active: 0.08,
    left: 'own',
    trail: 'r',
    roll: -2.55,
    keys: [
      { t: 0, r: [0.22, 0.0, 0.24], d: [0.95, 0.15, -0.2], l: [0.28, -0.33, -0.04], ld: HILT, lf: SHEATH, yaw: 38, lean: 6, drop: 0.07, z: 0.12, fl: [0.02, 0.28], fr: [0.02, 0.06], aim: 0 },
      { t: 0.08, r: [0.16, 0.16, 0.19], d: [0.72, 0.46, -0.52], l: [0.27, -0.33, -0.02], yaw: 42, lean: 2, drop: 0.05 },
      { t: 0.14, r: [-0.07, 0.04, 0.51], d: [0.02, 0.12, 0.99], l: [0.27, -0.32, 0], yaw: 6, lean: 7, drop: 0.08, z: 0.15, fr: [0, 0.3], aim: 0.5 },
      { t: 0.18, r: [-0.33, -0.13, 0.4], d: [-0.66, -0.3, 0.69], l: [0.28, -0.32, -0.03], yaw: -20, lean: 10, drop: 0.1 },
      { t: 0.23, r: [-0.44, -0.24, 0.2], d: [-0.86, -0.5, 0.06], yaw: -32, lean: 10, drop: 0.1 },
      { t: 0.4, r: [-0.44, -0.25, 0.15], d: [-0.86, -0.5, -0.1], yaw: -34, lean: 8, drop: 0.08, aim: 0 },
      { t: 0.5, r: [-0.34, -0.2, 0.2], d: [-0.6, 0.0, 0.7], yaw: -22, lean: 5, drop: 0.05 },
    ],
  },
];

/* ---- Twin longswords: right, left, both ---- */

const LOW_LEFT: V3 = [0.22, -0.22, 0.26];

const TWIN: SwingSpec[] = [
  {
    id: 'twin-right',
    release: 0.13,
    active: 0.07,
    left: 'own',
    trail: 'r',
    roll: 0.5,
    keys: [
      { t: 0, r: [-0.36, 0.12, 0.14], d: [-0.6, 0.75, -0.2], l: [0.32, -0.2, 0.18], ld: [0.45, 0.2, 0.86], yaw: -20, lean: 3, drop: 0.05, aim: 0 },
      { t: 0.075, r: [-0.35, 0.2, 0.04], d: [-0.6, 0.45, -0.66], l: [0.24, -0.12, 0.32], ld: [0.3, 0.3, 0.9], yaw: -32, lean: 2, drop: 0.05 },
      { t: 0.13, r: [-0.07, 0.06, 0.51], d: [-0.05, 0.12, 0.99], l: [0.32, -0.14, 0.16], ld: [0.55, 0.3, 0.78], yaw: 2, lean: 9, drop: 0.08, z: 0.1, fr: [0, 0.2], aim: 0.5 },
      { t: 0.165, r: [0.14, -0.12, 0.42], d: [0.68, -0.28, 0.68], l: [0.4, -0.1, 0.0], ld: [0.75, 0.4, 0.3], yaw: 26, lean: 11, drop: 0.09 },
      { t: 0.21, r: LOW_LEFT, d: [0.9, -0.42, 0.12], l: [0.42, 0.0, -0.08], ld: [0.72, 0.58, -0.36], yaw: 36, lean: 10, drop: 0.09 },
      { t: 0.3, r: [0.2, -0.24, 0.25], d: [0.9, -0.44, 0.02], l: [0.41, 0.06, -0.08], ld: [0.68, 0.58, -0.45], yaw: 37, lean: 9, aim: 0 },
      { t: 0.44, r: [0.08, -0.24, 0.28], d: [0.6, -0.3, 0.7], l: [0.4, -0.08, 0.06], ld: [0.6, 0.4, 0.4], yaw: 22, lean: 7, drop: 0.06 },
    ],
  },
  {
    id: 'twin-left',
    release: 0.13,
    active: 0.07,
    left: 'own',
    trail: 'l',
    roll: -0.5,
    keys: [
      { t: 0, r: [0.17, -0.25, 0.26], d: [0.88, -0.45, 0.1], l: [0.4, 0.1, 0.0], ld: [0.66, 0.6, -0.45], yaw: 37, lean: 7, drop: 0.08, z: 0.1, fr: [0, 0.2], aim: 0 },
      { t: 0.075, r: [0.06, -0.3, 0.27], d: [0.62, -0.5, 0.55], l: [0.36, 0.2, 0.03], ld: [0.6, 0.45, -0.66], yaw: 36, lean: 3, drop: 0.06 },
      { t: 0.13, r: [-0.18, -0.27, 0.22], d: [-0.1, -0.2, 0.97], l: [0.07, 0.06, 0.51], ld: [0.05, 0.12, 0.99], yaw: -2, lean: 9, drop: 0.08, z: 0.14, fl: [0, 0.22], fr: [0, 0.12], aim: 0.5 },
      { t: 0.165, r: [-0.33, -0.2, 0.08], d: [-0.6, 0.0, 0.75], l: [-0.14, -0.1, 0.42], ld: [-0.68, -0.28, 0.68], yaw: -26, lean: 11, drop: 0.09 },
      { t: 0.21, r: [-0.4, -0.12, -0.02], d: [-0.78, 0.35, 0.4], l: [-0.22, -0.18, 0.27], ld: [-0.9, -0.42, 0.12], yaw: -35, lean: 10, drop: 0.09 },
      { t: 0.3, r: [-0.4, 0.02, -0.02], d: [-0.74, 0.55, 0.1], l: [-0.2, -0.2, 0.26], ld: [-0.9, -0.44, 0.02], yaw: -34, lean: 9, aim: 0 },
      { t: 0.44, r: [-0.38, -0.08, 0.08], d: [-0.6, 0.4, 0.5], l: [-0.06, -0.22, 0.28], ld: [-0.6, -0.3, 0.7], yaw: -20, lean: 7, drop: 0.06 },
    ],
  },
  {
    // Both blades from over the shoulders cross in front, hold a beat, and tear open.
    id: 'twin-cross',
    release: 0.14,
    active: 0.15,
    left: 'own',
    trail: 'both',
    roll: 0.72,
    keys: [
      { t: 0, r: [-0.33, 0.14, 0.12], d: [-0.6, 0.78, -0.1], l: [0.0, -0.02, 0.32], ld: [-0.3, 0.6, 0.6], yaw: -14, lean: 2, drop: 0.05, z: 0.08, fl: [0, 0.22], fr: [0, 0.12], aim: 0 },
      { t: 0.085, r: [-0.26, 0.36, 0.13], d: [-0.42, 0.62, -0.66], l: [0.26, 0.36, 0.13], ld: [0.42, 0.62, -0.66], yaw: 0, lean: -7, drop: 0.0, z: 0.04 },
      { t: 0.14, r: [-0.02, 0.1, 0.48], d: [0.28, 0.24, 0.93], l: [0.02, 0.04, 0.46], ld: [-0.28, 0.24, 0.93], yaw: 0, lean: 13, drop: 0.12, z: 0.18, fr: [0, 0.34], aim: 0.5 },
      { t: 0.17, r: [0.13, -0.08, 0.42], d: [0.62, -0.2, 0.76], l: [-0.13, -0.13, 0.38], ld: [-0.62, -0.2, 0.76], yaw: 0, lean: 17, drop: 0.14 },
      { t: 0.205, r: [0.15, -0.12, 0.39], d: [0.68, -0.24, 0.7], l: [-0.15, -0.17, 0.35], ld: [-0.68, -0.24, 0.7], lean: 18 },
      { t: 0.26, r: [-0.34, -0.06, 0.4], d: [-0.68, 0.06, 0.73], l: [0.34, -0.06, 0.4], ld: [0.68, 0.06, 0.73], lean: 8, drop: 0.09 },
      { t: 0.31, r: [-0.47, 0.0, 0.18], d: [-0.95, 0.15, 0.1], l: [0.47, 0.0, 0.18], ld: [0.95, 0.15, 0.1], lean: 2, drop: 0.06, aim: 0 },
      { t: 0.46, r: [-0.44, -0.04, 0.16], d: [-0.88, 0.3, 0.1], l: [0.44, -0.04, 0.16], ld: [0.88, 0.3, 0.1], lean: 2, drop: 0.05 },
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

/* ---- Staff: the crystal goes where the mage looks ---- */

const STAFF: SwingSpec[] = [
  {
    // Lowered level at arm's length, one hand; the free hand stays by the hip.
    id: 'staff-point',
    release: 0.3,
    active: 0.12,
    left: 'free',
    keys: [
      { t: 0, r: [-0.3, -0.12, 0.16], d: [-0.05, 0.97, 0.22], yaw: 0, lean: 0, aim: 0 },
      { t: 0.15, r: [-0.27, -0.02, 0.1], d: [-0.12, 0.88, 0.44], yaw: -14, lean: -3, aim: 0.5 },
      { t: 0.27, r: [-0.13, 0.06, 0.42], d: [0.05, 0.02, 1], yaw: 14, lean: 4, z: 0.04, fr: [0, 0.12], aim: 1 },
      { t: 0.32, r: [-0.12, 0.06, 0.44], d: [0.06, -0.01, 1], yaw: 16, lean: 5, z: 0.05 },
      { t: 0.37, r: [-0.13, 0.07, 0.4], d: [0.05, 0.1, 0.99], yaw: 13, lean: 3 },
      { t: 0.6, r: [-0.13, 0.06, 0.41], d: [0.05, 0.03, 1], yaw: 13, lean: 3 },
      { t: 0.92, r: [-0.28, -0.08, 0.2], d: [-0.02, 0.85, 0.5], yaw: 2, lean: 0, z: 0, fr: [0, 0.02], aim: 0 },
    ],
  },
  {
    // Side on, both hands on the shaft, braced like a lance and pushed a hand's breadth.
    id: 'staff-brace',
    release: 0.3,
    active: 0.12,
    left: 'haft',
    hands: { r: 'fist', l: 'fist' },
    keys: [
      { t: 0, r: [-0.28, -0.14, 0.18], d: [0.02, 0.9, 0.42], along: 0.3, yaw: -6, lean: 0, aim: 0 },
      { t: 0.15, r: [-0.25, -0.17, 0.02], d: [0.2, 0.3, 0.93], along: 0.4, yaw: -32, lean: 0, drop: 0.05, z: -0.04, fl: [0.02, 0.16], fr: [-0.04, -0.12], aim: 0.6 },
      { t: 0.27, r: [-0.19, -0.1, 0.17], d: [0.13, 0.03, 0.99], along: 0.36, yaw: -20, lean: 5, drop: 0.07, z: 0.04, aim: 1 },
      { t: 0.32, r: [-0.18, -0.09, 0.2], d: [0.12, 0, 0.99], along: 0.35, yaw: -18, lean: 6, z: 0.06 },
      { t: 0.37, r: [-0.2, -0.1, 0.14], d: [0.13, 0.07, 0.99], yaw: -22, lean: 3, z: 0.02 },
      { t: 0.6, r: [-0.2, -0.1, 0.16], d: [0.13, 0.03, 0.99], yaw: -21, lean: 4, z: 0.03 },
      { t: 0.92, r: [-0.27, -0.12, 0.18], d: [0.04, 0.85, 0.5], along: 0.3, yaw: -4, lean: 1, drop: 0.02, z: 0, fl: [0, 0.04], fr: [0, 0], aim: 0 },
    ],
  },
  {
    // The crystal lifted overhead, then lowered onto the target.
    id: 'staff-lift',
    release: 0.3,
    active: 0.12,
    left: 'free',
    keys: [
      { t: 0, r: [-0.28, -0.06, 0.2], d: [-0.02, 0.97, 0.2], yaw: 0, lean: 0, aim: 0 },
      { t: 0.15, r: [-0.2, 0.26, 0.24], d: [-0.04, 0.99, 0.06], yaw: -8, lean: -6, drop: -0.01 },
      { t: 0.27, r: [-0.13, 0.17, 0.42], d: [0.05, 0.06, 1], yaw: 10, lean: 4, z: 0.03, fl: [0.02, 0.12], aim: 1 },
      { t: 0.32, r: [-0.13, 0.15, 0.43], d: [0.06, -0.02, 1], yaw: 12, lean: 5, z: 0.04 },
      { t: 0.37, r: [-0.13, 0.16, 0.4], d: [0.05, 0.08, 0.99], yaw: 10, lean: 3 },
      { t: 0.6, r: [-0.13, 0.12, 0.41], d: [0.05, 0.02, 1], yaw: 10, lean: 3 },
      { t: 0.92, r: [-0.28, -0.08, 0.2], d: [-0.02, 0.85, 0.5], yaw: 2, lean: 0, z: 0, fl: [0, 0.02], aim: 0 },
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

/* ---- Bare hands: a palm, two fingers, both hands; `d` is the index side of the open hand ---- */

const RUNEHANDS: SwingSpec[] = [
  {
    // The hand raised past the chest and turned out, palm to the enemy.
    id: 'rune-palm',
    release: 0.22,
    active: 0.1,
    shot: 'r',
    left: 'free',
    hands: { r: 'open', l: 'rest' },
    keys: [
      { t: 0, r: [-0.16, -0.16, 0.24], d: [0.9, 0.3, 0.3], rf: [0.2, 0.3, 0.9], yaw: 0, aim: 0.2 },
      { t: 0.11, r: [-0.12, 0.0, 0.24], d: [0.95, 0.1, 0.25], rf: [0.05, 0.85, 0.5], yaw: -8, lean: -1, aim: 0.6 },
      { t: 0.21, r: [-0.1, 0.1, 0.48], d: [1, 0.05, 0], rf: [0.0, 0.93, 0.36], yaw: 13, lean: 2, z: 0.03, fr: [0, 0.1], aim: 1 },
      { t: 0.27, r: [-0.1, 0.11, 0.47], d: [1, 0.05, 0], rf: [0.0, 0.97, 0.22], yaw: 13, lean: 1 },
      { t: 0.5, r: [-0.1, 0.09, 0.46], d: [1, 0.05, 0], rf: [0.0, 0.95, 0.3], yaw: 11 },
      { t: 0.8, r: [-0.2, -0.2, 0.26], d: [0.85, 0.35, 0.3], rf: [0.1, -0.1, 0.95], yaw: 0, lean: 0, z: 0, fr: [0, 0], aim: 0 },
    ],
  },
  {
    // Two fingers levelled at the enemy, the other hand under the wrist.
    id: 'rune-point',
    release: 0.22,
    active: 0.1,
    shot: 'r',
    left: 'own',
    hands: { r: 'point', l: 'rest' },
    keys: [
      { t: 0, r: [-0.14, -0.14, 0.26], d: [0.75, 0.6, 0.1], rf: [0.1, 0, 1], l: [0.1, -0.2, 0.24], ld: [-0.5, 0.3, 0.8], lf: [-0.8, 0.2, 0.3], yaw: -4, aim: 0.2 },
      { t: 0.11, r: [-0.1, 0.07, 0.25], d: [0.6, 0.6, -0.4], rf: [0.0, 0.6, 0.8], l: [0.0, -0.02, 0.2], ld: [-0.3, 0.5, 0.8], lf: [-0.9, 0.3, 0], yaw: -14, lean: -1, aim: 0.6 },
      { t: 0.21, r: [-0.06, 0.09, 0.49], d: [0.72, 0.69, 0], rf: [0.02, 0, 1], l: [-0.03, 0.01, 0.34], ld: [-0.1, 0.3, 0.95], lf: [-0.95, 0.3, 0], yaw: 4, lean: 3, z: 0.03, fl: [0.02, 0.1], aim: 1 },
      { t: 0.27, r: [-0.06, 0.11, 0.46], d: [0.72, 0.69, 0], rf: [0.02, 0.1, 1], l: [-0.03, 0.03, 0.31], yaw: 3, lean: 1 },
      { t: 0.5, r: [-0.06, 0.09, 0.47], d: [0.72, 0.69, 0], rf: [0.02, 0.02, 1], l: [-0.03, 0.01, 0.32], yaw: 3 },
      { t: 0.8, r: [-0.16, -0.18, 0.28], d: [0.8, 0.5, 0.2], rf: [0.05, -0.1, 0.95], l: [0.12, -0.2, 0.26], ld: [-0.6, 0.4, 0.6], lf: [-0.5, 0, 0.8], yaw: 0, lean: 0, z: 0, fl: [0, 0], aim: 0 },
    ],
  },
  {
    // The palms brought together before the chest, then opened to the enemy like a door.
    id: 'rune-open',
    release: 0.23,
    active: 0.1,
    shot: 'both',
    left: 'own',
    hands: { r: 'open', l: 'open' },
    keys: mirrored([
      { t: 0, r: [-0.13, -0.16, 0.26], d: [0.6, 0.4, 0.6], rf: [0.35, 0.5, 0.8], yaw: 0, aim: 0.2 },
      { t: 0.11, r: [-0.035, -0.02, 0.26], d: [0.2, -0.3, -0.9], rf: [0, 0.95, 0.25], lean: 1, aim: 0.5 },
      { t: 0.22, r: [-0.14, 0.05, 0.47], d: [0.95, 0.3, 0.0], rf: [-0.3, 0.92, 0.25], lean: 3, z: 0.03, aim: 1 },
      { t: 0.28, r: [-0.16, 0.06, 0.46], d: [0.94, 0.33, 0], rf: [-0.33, 0.94, 0.1], lean: 2 },
      { t: 0.5, r: [-0.16, 0.04, 0.45], d: [0.94, 0.33, 0], rf: [-0.33, 0.93, 0.15] },
      { t: 0.8, r: [-0.19, -0.2, 0.26], d: [0.85, 0.35, 0.3], rf: [0.1, -0.1, 0.95], lean: 0, z: 0, aim: 0 },
    ]),
  },
];

/** The left hand does what the right does, across the body. */
function mirrored(keys: SwingKey[]): SwingKey[] {
  return keys.map((key) => ({ ...key, l: flip(key.r), ld: flip(key.d), lf: key.rf && flip(key.rf) }));
}

export const SWINGS: Partial<Record<WeaponFamily, readonly SwingSpec[]>> = {
  katana: KATANA,
  twinblades: TWIN,
  greataxe: GREATAXE,
  spear: SPEAR,
  staff: STAFF,
  wand: WAND,
  runehands: RUNEHANDS,
};
