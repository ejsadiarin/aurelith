/**
 * Choreography of the blade skills (#83), in the terms of `swings.ts`: where the
 * weapon is, how the torso turns with it, where the feet stand. Pure data.
 */
import { BOW } from './bow';
import { BOW_SWINGS } from './bowSwings';
import { SHIELD } from './shield';
import type { SwingKey, SwingSpec, V3 } from './swings';

/** The left hand closed round the scabbard's mouth at the hip. */
const HILT: V3 = [-0.35, 0.65, 0.65];
const SHEATH: V3 = [-0.3, -0.7, 0.6];
/** The blade in its scabbard: the point back past the left hip. */
const SHEATHED: V3 = [0.4, -0.3, -0.87];

/**
 * The shield arm across the body, the back of the forearm to the enemy: only so
 * does the shield's boss look the way the hero does (its face is `ld` × `lf`).
 */
const FACE_D: V3 = [0.36, 0.93, 0.06];
const FACE_F: V3 = [-0.93, 0.36, 0.05];

/** As in the longsword's own swings: the shield arm on guard, and thrown back as the counterweight. */
const GUARD_D: V3 = [-0.35, 0.8, 0.45];
const BACK_D: V3 = [0.25, 0.85, -0.45];

/** Reed Storm's flurry: two cuts a beat (0.23 s), out and back; the last key only holds until the next beat. */
const reed = (id: string, keys: readonly SwingKey[]): SwingSpec => ({ id, release: 0.05, active: 0.17, left: 'haft', trail: 'r', keys });

const BASE = {
  // Hand to the hilt, down into the hips; then the draw, and the body stays behind the blade.
  flashcut: {
    id: 'flashcut',
    release: 0.25,
    active: 0.2,
    left: 'own',
    trail: 'r',
    sheathed: 0.24,
    keys: [
      { t: 0, r: [0.1, -0.27, 0.26], d: SHEATHED, l: [0.2, -0.31, 0.13], ld: HILT, lf: SHEATH, yaw: 20, lean: 10, drop: 0.06, aim: 0 },
      { t: 0.12, r: [0.11, -0.29, 0.23], d: SHEATHED, yaw: 42, lean: 30, drop: 0.25, z: 0.02, fr: [0.04, 0.34], fl: [0.06, -0.3] },
      { t: 0.22, r: [0.12, -0.3, 0.21], d: SHEATHED, yaw: 47, lean: 34, drop: 0.29, z: -0.02, fr: [0.04, 0.36], fl: [0.06, -0.34] },
      { t: 0.265, r: [-0.05, -0.08, 0.46], d: [0.35, -0.05, 0.93], l: [0.24, -0.33, 0.02], yaw: 6, lean: 30, drop: 0.28, z: 0.1, fr: [0.02, 0.5], fl: [0.06, -0.42] },
      { t: 0.31, r: [-0.4, 0.02, 0.28], d: [-0.9, 0.1, 0.42], l: [0.28, -0.3, -0.06], yaw: -26, lean: 28, drop: 0.3 },
      { t: 0.36, r: [-0.47, 0.06, 0.0], d: [-0.86, 0.2, -0.46], l: [0.3, -0.28, -0.08], yaw: -44, lean: 27, drop: 0.31, z: 0.12, fr: [0.02, 0.54], fl: [0.06, -0.48] },
      { t: 0.5, r: [-0.47, 0.07, -0.03], d: [-0.84, 0.22, -0.5], yaw: -46, lean: 25, drop: 0.3 },
      { t: 0.82, r: [-0.36, -0.18, 0.16], d: [-0.62, 0.1, 0.78], l: [0.24, -0.3, 0.06], yaw: -16, lean: 6, drop: 0.06, z: 0.02, fr: [0, 0.12], fl: [0, -0.06] },
    ],
  },
  // Nothing was there: carried too far over the front foot, the back open.
  flashcut_miss: {
    id: 'flashcut_miss',
    release: 0.36,
    active: 0.04,
    left: 'own',
    keys: [
      { t: 0, r: [-0.47, 0.07, -0.02], d: [-0.84, 0.22, -0.5], l: [0.3, -0.28, -0.08], ld: HILT, lf: SHEATH, yaw: -46, lean: 27, drop: 0.31, z: 0.12, fr: [0.02, 0.54], fl: [0.06, -0.48], aim: 0 },
      { t: 0.14, r: [-0.45, -0.1, 0.06], d: [-0.85, -0.25, -0.46], l: [0.34, -0.12, 0.1], yaw: -40, lean: 44, drop: 0.36, z: 0.22, fr: [0.04, 0.62] },
      { t: 0.3, r: [-0.4, -0.24, 0.16], d: [-0.8, -0.5, 0.2], l: [0.3, -0.2, 0.16], yaw: -26, lean: 40, drop: 0.32, z: 0.18 },
      { t: 0.6, r: [-0.34, -0.2, 0.2], d: [-0.55, 0.15, 0.8], l: [0.24, -0.3, 0.08], yaw: -10, lean: 6, drop: 0.05, z: 0, fr: [0, 0.08], fl: [0, 0] },
    ],
  },
  // Still water: upright, the blade home, only the thumb on the guard moves.
  stillwater: {
    id: 'stillwater',
    release: 0.9,
    active: 0.02,
    left: 'own',
    sheathed: 0.93,
    keys: [
      { t: 0, r: [0.08, -0.28, 0.27], d: SHEATHED, l: [0.2, -0.31, 0.13], ld: HILT, lf: SHEATH, yaw: 14, lean: 4, drop: 0.04, aim: 0 },
      { t: 0.1, r: [0.09, -0.3, 0.25], d: SHEATHED, yaw: 34, lean: 11, drop: 0.1, fr: [0.03, 0.3], fl: [0.05, -0.24] },
      { t: 0.9, r: [0.1, -0.3, 0.24], d: SHEATHED, yaw: 37, lean: 12, drop: 0.11, fr: [0.03, 0.3], fl: [0.05, -0.24] },
      { t: 1.16, r: [-0.03, -0.25, 0.3], d: [0.2, 0.55, 0.8], yaw: 12, lean: 4, drop: 0.03, fr: [0, 0.04], fl: [0, 0] },
    ],
  },
  // The answer: one level draw, all of it in two frames, then nothing moves.
  stillwater_cut: {
    id: 'stillwater_cut',
    release: 0.05,
    active: 0.12,
    left: 'own',
    trail: 'r',
    sheathed: 0.02,
    keys: [
      { t: 0, r: [0.1, -0.24, 0.27], d: SHEATHED, l: [0.2, -0.32, 0.1], ld: HILT, lf: SHEATH, yaw: 36, lean: 14, drop: 0.16, fr: [0.03, 0.24], fl: [0.03, -0.18], aim: 0 },
      { t: 0.05, r: [-0.06, 0.0, 0.5], d: [0.1, 0.03, 0.99], l: [0.25, -0.33, 0.02], yaw: 2, lean: 14, drop: 0.18, z: 0.1, fr: [0.02, 0.4], aim: 0.4 },
      { t: 0.09, r: [-0.4, 0.06, 0.3], d: [-0.86, 0.1, 0.5], l: [0.28, -0.31, -0.05], yaw: -28, lean: 13, drop: 0.18, z: 0.14 },
      { t: 0.14, r: [-0.48, 0.08, 0.08], d: [-0.96, 0.16, -0.2], yaw: -40, lean: 12, drop: 0.18 },
      { t: 0.42, r: [-0.48, 0.07, 0.05], d: [-0.95, 0.15, -0.25], yaw: -41, lean: 11, drop: 0.17, aim: 0 },
      { t: 0.66, r: [-0.36, -0.14, 0.18], d: [-0.6, 0.15, 0.78], l: [0.24, -0.3, 0.06], yaw: -14, lean: 4, drop: 0.04, z: 0, fr: [0, 0.06], fl: [0, 0] },
    ],
  },
  // Up off both feet, the blade over the head all the way round, and down with the whole fall behind it.
  petal: {
    id: 'petal',
    release: 0.66,
    active: 0.1,
    left: 'haft',
    trail: 'r',
    keys: [
      { t: 0, r: [-0.1, -0.24, 0.28], d: [0.2, 0.1, 0.97], along: -0.15, yaw: 6, lean: 16, drop: 0.16, aim: 0 },
      { t: 0.13, r: [-0.08, -0.32, 0.2], d: [0.3, -0.55, -0.4], yaw: 14, lean: 34, drop: 0.32 },
      { t: 0.24, r: [-0.06, 0.2, 0.3], d: [0.1, 0.9, 0.4], yaw: 0, lean: -6, drop: 0 },
      { t: 0.42, r: [-0.05, 0.44, 0.12], d: [0.05, 0.5, -0.86], yaw: 0, lean: -12 },
      { t: 0.6, r: [-0.04, 0.46, 0.1], d: [0.03, 0.42, -0.9], yaw: 0, lean: -14, drop: 0.05 },
      { t: 0.665, r: [-0.02, 0.04, 0.46], d: [0, 0.1, 0.99], yaw: 0, lean: 20, drop: 0.24, fr: [-0.02, 0.36], fl: [0.02, -0.24] },
      { t: 0.7, r: [0, -0.33, 0.36], d: [0.02, -0.55, 0.83], lean: 38, drop: 0.36 },
      { t: 0.95, r: [0, -0.34, 0.35], d: [0.02, -0.56, 0.82], lean: 37, drop: 0.35 },
      { t: 1.24, r: [-0.08, -0.26, 0.27], d: [0.1, 0.4, 0.9], lean: 6, drop: 0.04, fr: [0, 0.06], fl: [0, 0] },
    ],
  },
  reed_a: reed('reed_a', [
    { t: 0, r: [-0.28, 0.16, 0.16], d: [-0.6, 0.6, -0.4], along: -0.15, yaw: -22, lean: 8, drop: 0.08, aim: 0.3 },
    { t: 0.05, r: [0.0, 0.04, 0.46], d: [0.1, 0.12, 0.98], yaw: 4, lean: 14 },
    { t: 0.095, r: [0.18, -0.14, 0.3], d: [0.9, -0.3, 0.2], yaw: 26, lean: 13 },
    { t: 0.12, r: [0.16, -0.1, 0.28], d: [0.86, 0.1, -0.35], yaw: 27, lean: 11 },
    { t: 0.165, r: [-0.02, 0.05, 0.46], d: [0.05, 0.16, 0.98], yaw: 2, lean: 14 },
    { t: 0.23, r: [-0.32, 0.1, 0.22], d: [-0.8, 0.4, 0.1], yaw: -24, lean: 9 },
    { t: 0.3, r: [-0.32, 0.1, 0.22], d: [-0.8, 0.4, 0.1], yaw: -24, lean: 9 },
  ]),
  reed_b: reed('reed_b', [
    { t: 0, r: [-0.3, -0.12, 0.2], d: [-0.75, -0.45, 0.2], along: -0.15, yaw: -24, lean: 12, drop: 0.09, aim: 0.3 },
    { t: 0.05, r: [0.0, 0.02, 0.46], d: [0.05, 0.02, 0.99], yaw: 2, lean: 13 },
    { t: 0.095, r: [0.16, 0.24, 0.26], d: [0.68, 0.7, 0.1], yaw: 24, lean: 5 },
    { t: 0.12, r: [0.13, 0.26, 0.22], d: [0.5, 0.7, -0.5], yaw: 25, lean: 4 },
    { t: 0.165, r: [-0.02, 0.06, 0.46], d: [0.02, 0.2, 0.97], yaw: 2, lean: 13 },
    { t: 0.23, r: [-0.28, -0.18, 0.26], d: [-0.7, -0.55, 0.35], yaw: -22, lean: 14 },
    { t: 0.3, r: [-0.28, -0.18, 0.26], d: [-0.7, -0.55, 0.35], yaw: -22, lean: 14 },
  ]),
  // Gathered at the shoulder for a beat, then one wide cut with the hips in it.
  reed_last: {
    id: 'reed_last',
    release: 0.17,
    active: 0.1,
    left: 'haft',
    trail: 'r',
    keys: [
      { t: 0, r: [-0.28, 0.0, 0.16], d: [-0.7, 0.3, -0.4], along: -0.15, yaw: -24, lean: 8, drop: 0.08, aim: 0 },
      { t: 0.11, r: [-0.28, 0.1, 0.02], d: [-0.62, 0.2, -0.76], yaw: -52, lean: 8, drop: 0.16, z: -0.05, fr: [-0.04, -0.14], fl: [0.02, 0.1] },
      { t: 0.17, r: [-0.02, 0.0, 0.48], d: [0, 0.02, 1], yaw: 4, lean: 18, drop: 0.2, z: 0.14, fr: [0.02, 0.4], fl: [0.04, -0.1], aim: 0.4 },
      { t: 0.215, r: [0.2, -0.05, 0.34], d: [0.95, -0.06, 0.3], yaw: 40, lean: 18, drop: 0.2, z: 0.16 },
      { t: 0.27, r: [0.22, -0.08, 0.2], d: [0.88, -0.1, -0.46], yaw: 54, lean: 16, drop: 0.19 },
      { t: 0.46, r: [0.22, -0.1, 0.18], d: [0.85, -0.12, -0.52], yaw: 55, lean: 15, drop: 0.18, aim: 0 },
      { t: 0.68, r: [0.06, -0.24, 0.28], d: [0.5, 0.2, 0.84], yaw: 16, lean: 6, drop: 0.05, z: 0, fr: [0, 0.06], fl: [0, 0] },
    ],
  },
  // Behind the shield, shoulder first; the sword trails low.
  shieldrush: {
    id: 'shieldrush',
    release: 0.16,
    active: 0.46,
    left: 'own',
    keys: [
      { t: 0, r: [-0.3, -0.22, 0.1], d: [-0.4, 0.1, 0.9], l: [0.12, -0.02, 0.32], ld: FACE_D, lf: FACE_F, yaw: -10, lean: 8, drop: 0.06, aim: 0 },
      { t: 0.12, r: [-0.36, -0.2, -0.06], d: [-0.5, -0.25, -0.8], l: [-0.12, 0.0, 0.29], yaw: -34, lean: 22, drop: 0.2, z: -0.06, fl: [0.02, 0.24], fr: [-0.04, -0.3] },
      { t: 0.2, r: [-0.4, -0.18, -0.12], d: [-0.5, -0.2, -0.84], l: [-0.16, 0.03, 0.33], yaw: -30, lean: 32, drop: 0.2, z: 0.1, fl: [0.02, 0.3] },
      { t: 0.62, r: [-0.4, -0.18, -0.12], d: [-0.5, -0.2, -0.84], l: [-0.16, 0.04, 0.34], yaw: -30, lean: 33, drop: 0.2 },
      { t: 0.8, r: [-0.32, -0.2, 0.1], d: [-0.4, 0.1, 0.9], l: [0.14, -0.1, 0.32], yaw: -10, lean: 8, drop: 0.06, z: 0, fl: [0, 0.1], fr: [0, 0] },
    ],
  },
  // The weight of the run thrown through the shield arm.
  shieldrush_bash: {
    id: 'shieldrush_bash',
    release: 0.05,
    active: 0.1,
    left: 'own',
    keys: [
      { t: 0, r: [-0.38, -0.18, -0.08], d: [-0.5, -0.2, -0.84], l: [-0.15, 0.03, 0.3], ld: FACE_D, lf: FACE_F, yaw: -30, lean: 28, drop: 0.2, fl: [0.02, 0.3], fr: [-0.04, -0.26], aim: 0 },
      { t: 0.05, r: [-0.36, -0.22, -0.16], d: [-0.5, -0.1, -0.86], l: [-0.16, 0.08, 0.42], yaw: -44, lean: 34, drop: 0.24, z: 0.2, fl: [0.02, 0.5] },
      { t: 0.24, r: [-0.36, -0.22, -0.14], d: [-0.5, -0.1, -0.86], l: [-0.15, 0.07, 0.41], yaw: -42, lean: 32, drop: 0.24 },
      { t: 0.52, r: [-0.3, -0.22, 0.12], d: [-0.35, 0.2, 0.9], l: [0.16, -0.12, 0.3], yaw: -6, lean: 5, drop: 0.03, z: 0, fl: [0, 0.06], fr: [0, 0] },
    ],
  },
  // Planted: the shield across the body, the sword drawn back behind it and waiting.
  oath: {
    id: 'oath',
    release: 0.8,
    active: 0.02,
    left: 'own',
    keys: [
      { t: 0, r: [-0.3, -0.16, 0.14], d: [-0.3, 0.4, 0.85], l: [0.12, -0.04, 0.32], ld: FACE_D, lf: FACE_F, yaw: -8, lean: 4, drop: 0.04, aim: 0 },
      { t: 0.08, r: [-0.34, 0.02, -0.02], d: [-0.35, 0.7, -0.6], l: [0.04, 0.08, 0.38], yaw: -30, lean: 14, drop: 0.2, fl: [0.02, 0.26], fr: [-0.05, -0.28] },
      { t: 0.8, r: [-0.34, 0.04, -0.05], d: [-0.36, 0.68, -0.64], l: [0.04, 0.09, 0.37], yaw: -33, lean: 15, drop: 0.22 },
      { t: 0.95, r: [-0.3, -0.12, 0.12], d: [-0.3, 0.4, 0.85], l: [0.12, -0.06, 0.32], yaw: -8, lean: 5, drop: 0.05, fl: [0, 0.08], fr: [0, 0] },
    ],
  },
  // #221: the shield punched up and out to meet it, the weight on the front foot; then held there.
  shield_parry: {
    id: 'shield_parry',
    release: 0.06,
    active: 1.5,
    left: 'own',
    keys: [
      { t: 0, r: [-0.3, -0.16, 0.14], d: [-0.3, 0.4, 0.85], l: [0.16, -0.08, 0.26], ld: FACE_D, lf: FACE_F, yaw: -4, lean: 2, drop: 0.04, aim: 0 },
      { t: 0.06, r: [-0.4, -0.08, -0.12], d: [-0.35, 0.6, -0.7], l: [-0.1, 0.16, 0.46], yaw: -36, lean: 12, drop: 0.14 },
      { t: 0.18, r: [-0.4, -0.08, -0.12], d: [-0.35, 0.6, -0.7], l: [-0.12, 0.12, 0.4], yaw: -33, lean: 13, drop: 0.16 },
      { t: 1.56, r: [-0.4, -0.08, -0.12], d: [-0.35, 0.6, -0.7], l: [-0.12, 0.12, 0.4], yaw: -33, lean: 13, drop: 0.16 },
      { t: 1.76, r: [-0.3, -0.16, 0.14], d: [-0.3, 0.4, 0.85], l: [0.12, -0.06, 0.32], yaw: -8, lean: 4, drop: 0.04 },
    ],
  },
  // #97: behind the shield: it covers chin to hip, the blade cocked back beside it.
  tower: {
    id: 'tower',
    release: 0.1,
    active: 2.5,
    left: 'own',
    keys: [
      { t: 0, r: [-0.3, -0.16, 0.14], d: [-0.3, 0.4, 0.85], l: [0.1, -0.02, 0.36], ld: FACE_D, lf: FACE_F, yaw: -8, lean: 6, drop: 0.06, aim: 0 },
      { t: 0.08, r: [-0.36, -0.02, -0.06], d: [-0.25, 0.75, -0.6], l: [-0.17, 0.08, 0.33], yaw: -30, lean: 16, drop: 0.2 },
      { t: 2.6, r: [-0.36, -0.02, -0.06], d: [-0.25, 0.75, -0.6], l: [-0.17, 0.08, 0.33], yaw: -30, lean: 16, drop: 0.2 },
      { t: 2.8, r: [-0.3, -0.16, 0.14], d: [-0.3, 0.4, 0.85], l: [0.12, -0.06, 0.32], yaw: -8, lean: 4, drop: 0.04 },
    ],
  },
  // #104 Rimeguard: the blade level across the chest, the free hand behind its flat, the weight low.
  rime: {
    id: 'rime',
    release: 0.08,
    active: 1.6,
    left: 'own',
    keys: [
      { t: 0, r: [-0.3, -0.16, 0.14], d: [-0.3, 0.4, 0.85], l: [0.1, -0.06, 0.32], ld: FACE_D, lf: FACE_F, yaw: -6, lean: 6, drop: 0.06, aim: 0 },
      { t: 0.08, r: [-0.24, 0.08, 0.36], d: [0.95, 0.3, 0.1], l: [0.2, 0.12, 0.38], yaw: 6, lean: 10, drop: 0.16 },
      { t: 1.68, r: [-0.24, 0.07, 0.37], d: [0.95, 0.3, 0.1], l: [0.2, 0.11, 0.39], yaw: 6, lean: 11, drop: 0.17 },
      { t: 1.9, r: [-0.3, -0.16, 0.14], d: [-0.3, 0.4, 0.85], l: [0.12, -0.06, 0.32], yaw: -6, lean: 4, drop: 0.04 },
    ],
  },
  // What was held comes back: out from behind the shield and down across.
  oath_strike: {
    id: 'oath_strike',
    release: 0.14,
    active: 0.12,
    left: 'own',
    trail: 'r',
    keys: [
      { t: 0, r: [-0.33, 0.14, 0.0], d: [-0.4, 0.72, -0.56], l: [0.06, 0.06, 0.36], ld: FACE_D, lf: FACE_F, yaw: -34, lean: 10, drop: 0.18, fl: [0.02, 0.24], fr: [-0.05, -0.26], aim: 0 },
      { t: 0.09, r: [-0.3, 0.34, -0.02], d: [-0.4, 0.5, -0.76], l: [0.16, 0.0, 0.24], yaw: -52, lean: -4, drop: 0.12, z: -0.04 },
      { t: 0.14, r: [-0.05, 0.06, 0.5], d: [0.0, 0.2, 0.98], l: [0.3, -0.14, 0.06], yaw: 4, lean: 20, drop: 0.22, z: 0.16, fr: [0, 0.42], fl: [0.03, -0.06], aim: 0.3 },
      { t: 0.18, r: [0.14, -0.24, 0.4], d: [0.6, -0.5, 0.62], l: [0.34, -0.16, -0.06], yaw: 36, lean: 30, drop: 0.28, z: 0.2 },
      { t: 0.24, r: [0.2, -0.34, 0.2], d: [0.8, -0.58, 0.0], yaw: 50, lean: 32, drop: 0.29 },
      { t: 0.46, r: [0.2, -0.34, 0.18], d: [0.8, -0.58, -0.06], yaw: 50, lean: 30, drop: 0.28, aim: 0 },
      { t: 0.74, r: [-0.16, -0.24, 0.26], d: [0.0, 0.3, 0.95], l: [0.2, -0.16, 0.26], yaw: 4, lean: 6, drop: 0.05, z: 0, fr: [0, 0.08], fl: [0, 0] },
    ],
  },
  // Both hands, all the way up, a breath at the top, and into the ground.
  sunder: {
    id: 'sunder',
    release: 0.52,
    active: 0.14,
    left: 'own',
    trail: 'r',
    keys: [
      { t: 0, r: [-0.16, -0.24, 0.26], d: [0.1, 0.5, 0.85], l: [0.18, -0.1, 0.3], ld: GUARD_D, along: -0.12, yaw: -6, lean: 4, aim: 0 },
      { t: 0.18, r: [-0.16, 0.1, 0.24], d: [-0.05, 0.98, 0.1], l: [0.18, -0.02, 0.36], ld: GUARD_D, yaw: -16, lean: -4, drop: -0.01, z: -0.04, fr: [-0.02, -0.16] },
      { t: 0.36, r: [-0.2, 0.44, 0.08], d: [-0.12, 0.45, -0.88], l: [0.13, 0.06, 0.45], ld: GUARD_D, yaw: -10, lean: -17, drop: -0.02, z: -0.1, fr: [-0.02, -0.24], fl: [0.02, 0.06] },
      { t: 0.46, r: [-0.2, 0.46, 0.05], d: [-0.12, 0.3, -0.94], l: [0.12, 0.08, 0.46], ld: GUARD_D, yaw: -10, lean: -20, drop: -0.02, z: -0.11 },
      { t: 0.52, r: [-0.02, 0.0, 0.46], d: [0, 0.0, 1], l: [0.36, -0.02, 0.18], ld: GUARD_D, yaw: 0, lean: 24, drop: 0.24, z: 0.16, fr: [0, 0.42], fl: [0.03, -0.2] },
      { t: 0.56, r: [0, -0.35, 0.36], d: [0.02, -0.62, 0.78], l: [0.44, 0.05, -0.12], ld: BACK_D, yaw: 2, lean: 44, drop: 0.38, z: 0.22 },
      { t: 0.86, r: [0, -0.35, 0.35], d: [0.02, -0.63, 0.77], l: [0.42, 0.03, -0.12], ld: BACK_D, lean: 43, drop: 0.38 },
      { t: 1.2, r: [-0.14, -0.26, 0.26], d: [0.05, 0.3, 0.95], l: [0.2, -0.12, 0.28], ld: GUARD_D, lean: 7, drop: 0.05, z: 0, fr: [0, 0.08], fl: [0, 0] },
    ],
  },
  // #101: the axe hauled up from the ground behind, held at the top, and the whole body dropped behind it.
  faultline: {
    id: 'faultline',
    release: 0.62,
    active: 0.14,
    left: 'haft',
    trail: 'r',
    keys: [
      { t: 0, r: [-0.17, -0.28, 0.25], d: [0.5, 0.8, 0.3], along: 0.4, yaw: -6, lean: 6, aim: 0 },
      { t: 0.16, r: [-0.2, -0.22, 0.14], d: [-0.5, 0.35, -0.6], along: 0.34, yaw: -38, lean: 12, drop: 0.14, z: -0.05, fr: [-0.06, -0.24] },
      { t: 0.36, r: [-0.12, 0.3, 0.08], d: [-0.15, 0.75, -0.64], along: 0.26, yaw: -26, lean: -10, drop: 0.02, z: -0.1, fr: [-0.04, -0.26], fl: [0.02, 0.08] },
      { t: 0.54, r: [-0.05, 0.5, 0.08], d: [0.02, 0.24, -0.97], along: 0.22, yaw: -12, lean: -21, drop: -0.03, z: -0.13 },
      { t: 0.62, r: [0, 0, 0.46], d: [0, 0.02, 1], along: 0.18, yaw: 4, lean: 26, drop: 0.24, z: 0.18, fr: [0, 0.44], fl: [0.03, -0.18] },
      { t: 0.66, r: [0.01, -0.36, 0.36], d: [0.02, -0.56, 0.82], along: 0.17, yaw: 8, lean: 46, drop: 0.38, z: 0.24 },
      { t: 1.0, r: [0.01, -0.36, 0.35], d: [0.02, -0.57, 0.81], lean: 44, drop: 0.38 },
      { t: 1.2, r: [-0.06, -0.38, 0.24], d: [-0.1, -0.4, 0.9], along: 0.28, yaw: -4, lean: 24, drop: 0.18, z: 0.08, fr: [0, 0.26] },
      { t: 1.48, r: [-0.18, -0.31, 0.22], d: [0.45, 0.8, 0.35], along: 0.4, yaw: -4, lean: 4, drop: 0.02, z: 0, fr: [0, 0], fl: [0, 0] },
    ],
  },
  // #101: both hands on the grip, wound right round behind the shoulder, and the hips throw it level through the stone.
  stonebreaker: {
    id: 'stonebreaker',
    release: 0.36,
    active: 0.14,
    left: 'own',
    trail: 'r',
    keys: [
      { t: 0, r: [-0.2, -0.2, 0.26], d: [-0.1, 0.6, 0.8], l: [0.18, -0.1, 0.3], ld: GUARD_D, along: -0.12, yaw: -10, lean: 4, aim: 0 },
      { t: 0.14, r: [-0.32, -0.02, 0.08], d: [-0.6, 0.66, -0.3], l: [0.07, 0.02, 0.41], ld: GUARD_D, yaw: -48, lean: 8, drop: 0.12, z: -0.06, fr: [-0.05, -0.22] },
      { t: 0.3, r: [-0.33, 0.06, -0.06], d: [-0.45, 0.3, -0.84], l: [0.05, 0.05, 0.43], ld: GUARD_D, yaw: -76, lean: 10, drop: 0.2, z: -0.1, fr: [-0.06, -0.26] },
      { t: 0.36, r: [-0.05, -0.04, 0.47], d: [-0.05, -0.02, 1], l: [0.36, 0.02, 0.22], ld: GUARD_D, yaw: -2, lean: 20, drop: 0.24, z: 0.16, fr: [0, 0.4], fl: [0.04, -0.14], aim: 0.2 },
      { t: 0.41, r: [0.2, -0.1, 0.34], d: [0.9, -0.12, 0.42], l: [0.46, 0.03, -0.04], ld: BACK_D, yaw: 46, lean: 22, drop: 0.26, z: 0.2 },
      { t: 0.5, r: [0.28, -0.12, 0.14], d: [0.88, -0.1, -0.46], l: [0.42, 0.07, -0.28], ld: BACK_D, yaw: 72, lean: 19, drop: 0.25 },
      { t: 0.7, r: [0.28, -0.14, 0.12], d: [0.84, -0.14, -0.52], l: [0.4, 0.0, -0.26], ld: BACK_D, yaw: 74, lean: 17, drop: 0.24, aim: 0 },
      { t: 1.0, r: [-0.12, -0.26, 0.27], d: [0.1, 0.35, 0.93], l: [0.22, -0.12, 0.28], ld: GUARD_D, yaw: 6, lean: 6, drop: 0.05, z: 0, fr: [0, 0.08], fl: [0, 0] },
    ],
  },
  // #83, #101, the spear. Wound right back over the rear leg, then the whole length driven out behind one long step.
  undertow: {
    id: 'undertow',
    release: 0.28,
    active: 0.12,
    left: 'haft',
    trail: 'thrust',
    thrust: true,
    body: [
      { t: 0, hip: -24, chest: -34, lean: 6, drop: 0.05, fl: [0.02, 0.1], fr: [-0.04, -0.12] },
      { t: 0.15, hip: -52, chest: -82, lean: -6, side: 5, drop: 0.16, z: -0.12, fl: [0.02, 0.1], fr: [-0.06, -0.3], pl: [-10, 0], pr: [-34, 0] },
      { t: 0.215, hip: -40, chest: -84, lean: -4, side: 4, drop: 0.16, z: -0.06, fl: [0.02, 0.34, 0.12], pr: [-30, 6] },
      { t: 0.28, hip: 22, chest: 14, lean: 16, side: 0, drop: 0.2, z: 0.26, fl: [0.02, 0.62], fr: [-0.04, -0.34], pr: [-10, 26] },
      { t: 0.33, hip: 34, chest: 44, lean: 22, drop: 0.24, z: 0.32, pr: [0, 34] },
      { t: 0.5, hip: 34, chest: 46, lean: 21, drop: 0.24, z: 0.32 },
      { t: 0.8, hip: -10, chest: -14, lean: 6, drop: 0.05, z: 0.06, fl: [0.02, 0.2], fr: [-0.04, -0.12], pl: [0, 0], pr: [0, 0] },
    ],
    keys: [
      { t: 0, r: [-0.24, -0.24, 0.04], d: [0.2, 0.14, 0.97], along: 0.44, aim: 0 },
      { t: 0.15, r: [-0.34, -0.08, -0.22], d: [0.2, 0.0, 0.98], along: 0.52, aim: 0.6 },
      { t: 0.215, r: [-0.34, -0.06, -0.22], d: [0.18, 0.0, 0.98], along: 0.52 },
      { t: 0.28, r: [-0.05, 0.0, 0.5], d: [0.01, 0.0, 1], along: 0.2, aim: 1 },
      { t: 0.33, r: [-0.02, 0.0, 0.58], d: [0, 0.0, 1], along: 0.16 },
      { t: 0.5, r: [-0.03, -0.01, 0.56], d: [0, 0.01, 1], along: 0.17 },
      { t: 0.8, r: [-0.24, -0.28, 0.08], d: [0.34, 0.24, 0.9], along: 0.4, aim: 0 },
    ],
  },
  // Hauled like a net, all the weight falling back off the front foot; then the point put where they arrive.
  undertow_haul: {
    id: 'undertow_haul',
    release: 0.36,
    active: 0.1,
    left: 'haft',
    trail: 'thrust',
    thrust: true,
    body: [
      { t: 0, hip: 34, chest: 45, lean: 21, drop: 0.24, z: 0.32, fl: [0.02, 0.62], fr: [-0.04, -0.34], pr: [0, 34] },
      { t: 0.1, hip: -10, chest: 4, lean: -6, side: 3, drop: 0.24, z: 0.02, fl: [0.02, 0.6], fr: [-0.04, -0.36], pr: [-20, 0] },
      { t: 0.24, hip: -54, chest: -84, lean: -17, side: 6, drop: 0.22, z: -0.2, fl: [0.02, 0.44], fr: [-0.06, -0.42], pl: [-12, 0], pr: [-40, 0] },
      { t: 0.31, hip: -36, chest: -80, lean: -8, side: 3, drop: 0.2, z: -0.1, fl: [0.02, 0.46, 0.1], pr: [-30, 10] },
      { t: 0.36, hip: 24, chest: 20, lean: 18, side: 0, drop: 0.2, z: 0.24, fl: [0.02, 0.68], pr: [-8, 28] },
      { t: 0.41, hip: 34, chest: 46, lean: 23, drop: 0.24, z: 0.3, pr: [0, 36] },
      { t: 0.58, hip: 33, chest: 46, lean: 21, drop: 0.23, z: 0.3 },
      { t: 0.9, hip: -10, chest: -14, lean: 5, drop: 0.04, z: 0.04, fl: [0.02, 0.18], fr: [-0.04, -0.1], pl: [0, 0], pr: [0, 0] },
    ],
    keys: [
      { t: 0, r: [-0.03, -0.01, 0.56], d: [0, 0.01, 1], along: 0.17, aim: 0.4 },
      { t: 0.1, r: [-0.16, -0.02, 0.28], d: [0.06, 0.08, 0.99], along: 0.32 },
      { t: 0.24, r: [-0.36, 0.0, -0.2], d: [0.2, 0.14, 0.97], along: 0.54, aim: 0.2 },
      { t: 0.31, r: [-0.34, -0.04, -0.2], d: [0.18, 0.04, 0.98], along: 0.52, aim: 0.8 },
      { t: 0.36, r: [-0.05, 0.02, 0.5], d: [0.01, 0.02, 1], along: 0.2, aim: 1 },
      { t: 0.41, r: [-0.02, 0.02, 0.58], d: [0, 0.02, 1], along: 0.16 },
      { t: 0.58, r: [-0.03, 0.0, 0.55], d: [0, 0.01, 1], along: 0.18 },
      { t: 0.9, r: [-0.24, -0.3, 0.08], d: [0.4, 0.26, 0.88], along: 0.4, aim: 0 },
    ],
  },
  // Lifted high in both hands off the back foot, and the whole body dropped behind the point into the ground.
  icicle: {
    id: 'icicle',
    release: 0.3,
    active: 0.12,
    left: 'haft',
    trail: 'thrust',
    body: [
      { t: 0, hip: -20, chest: -30, lean: 4, drop: 0.04, fl: [0.02, 0.1], fr: [-0.04, -0.1] },
      { t: 0.17, hip: -40, chest: -62, lean: -18, side: 6, drop: -0.03, z: -0.08, fl: [0.02, 0.18, 0.16], fr: [-0.05, -0.2], pr: [-26, 0] },
      { t: 0.235, hip: -34, chest: -56, lean: -16, side: 4, drop: -0.02, z: 0.02, fl: [0.02, 0.44, 0.16], pr: [-20, 10] },
      { t: 0.3, hip: 16, chest: 16, lean: 28, side: 0, drop: 0.28, z: 0.26, fl: [0.02, 0.62], fr: [-0.04, -0.3], pr: [-6, 30] },
      { t: 0.345, hip: 26, chest: 34, lean: 40, side: -3, drop: 0.38, z: 0.3, pr: [0, 40] },
      { t: 0.6, hip: 26, chest: 35, lean: 39, drop: 0.38, z: 0.3 },
      { t: 0.74, hip: 6, chest: 4, lean: 22, drop: 0.2, z: 0.16, pr: [0, 14] },
      { t: 1.0, hip: -10, chest: -14, lean: 5, side: 0, drop: 0.04, z: 0.04, fl: [0.02, 0.16], fr: [-0.04, -0.1], pr: [0, 0] },
    ],
    keys: [
      { t: 0, r: [-0.24, -0.2, 0.08], d: [0.2, 0.2, 0.96], along: 0.42, aim: 0 },
      { t: 0.17, r: [-0.26, 0.46, 0.0], d: [0.16, -0.18, 0.97], along: 0.46 },
      { t: 0.235, r: [-0.26, 0.46, 0.02], d: [0.14, -0.28, 0.95], along: 0.46 },
      { t: 0.3, r: [-0.05, -0.02, 0.42], d: [0.02, -0.52, 0.85], along: 0.26 },
      { t: 0.345, r: [-0.03, -0.22, 0.44], d: [0.01, -0.58, 0.82], along: 0.22 },
      { t: 0.6, r: [-0.03, -0.22, 0.43], d: [0.01, -0.57, 0.82], along: 0.22 },
      { t: 0.74, r: [-0.16, -0.12, 0.24], d: [0.1, -0.2, 0.97], along: 0.36 },
      { t: 1.0, r: [-0.24, -0.3, 0.08], d: [0.4, 0.26, 0.88], along: 0.4 },
    ],
  },
  // A javelin: side on, the free hand at the mark, the arm last; carried over the front foot by its own throw.
  skybolt: {
    id: 'skybolt',
    release: 0.36,
    active: 0.1,
    left: 'own',
    hands: { r: 'fist', l: 'open' },
    body: [
      { t: 0, hip: -26, chest: -40, lean: 2, drop: 0.04, fl: [0.02, 0.1], fr: [-0.04, -0.1] },
      { t: 0.2, hip: -58, chest: -92, lean: -17, side: 10, drop: 0.14, z: -0.16, fl: [0.02, 0.24, 0.14], fr: [-0.06, -0.28], pl: [-14, 0], pr: [-46, 0] },
      { t: 0.285, hip: -30, chest: -90, lean: -15, side: 8, drop: 0.14, z: 0.0, fl: [0.02, 0.62, 0.06], pr: [-34, 12] },
      { t: 0.33, hip: 14, chest: -44, lean: -4, side: 3, drop: 0.14, z: 0.18, fl: [0.02, 0.66], pr: [-14, 26] },
      { t: 0.36, hip: 32, chest: 14, lean: 10, side: 0, drop: 0.15, z: 0.28, pr: [-4, 36] },
      { t: 0.42, hip: 46, chest: 62, lean: 30, side: -6, drop: 0.2, z: 0.36, fr: [-0.02, -0.1, 0.16], pr: [0, 30] },
      { t: 0.52, hip: 40, chest: 66, lean: 30, side: -6, drop: 0.2, z: 0.4, fr: [-0.02, 0.4], pr: [0, 10] },
      { t: 0.86, hip: 6, chest: 8, lean: 4, side: 0, drop: 0.03, z: 0.2, fl: [0.02, 0.4], fr: [-0.04, 0.3], pl: [0, 0], pr: [0, 0] },
    ],
    keys: [
      { t: 0, r: [-0.26, -0.16, 0.06], d: [0.2, 0.2, 0.96], l: [0.18, -0.1, 0.34], ld: [-0.5, 0.8, 0.3], aim: 0 },
      { t: 0.2, r: [-0.36, 0.34, -0.3], d: [0.14, 0.16, 0.98], l: [0.12, 0.12, 0.54], ld: [-0.5, 0.84, 0.2] },
      { t: 0.285, r: [-0.36, 0.36, -0.3], d: [0.12, 0.12, 0.99], l: [0.16, 0.08, 0.5] },
      { t: 0.33, r: [-0.3, 0.42, 0.06], d: [0.06, 0.06, 1], l: [0.28, -0.08, 0.26] },
      { t: 0.36, r: [-0.16, 0.34, 0.42], d: [0, 0, 1], l: [0.32, -0.16, 0.1] },
      { t: 0.42, r: [0.06, -0.02, 0.5], d: [0.3, -0.5, 0.8], l: [0.32, -0.2, -0.08] },
      { t: 0.52, r: [0.18, -0.3, 0.3], d: [0.5, -0.6, 0.6], l: [0.3, -0.22, -0.1] },
      { t: 0.86, r: [-0.24, -0.3, 0.12], d: [0.3, 0.3, 0.9], l: [0.26, -0.28, 0.12] },
    ],
  },
  // It comes home hard: the arm gives, the shoulder and hips turn with it, and one spin settles it.
  skybolt_catch: {
    id: 'skybolt_catch',
    release: 0.05,
    active: 0.05,
    left: 'own',
    hands: { r: 'fist', l: 'open' },
    body: [
      { t: 0, hip: -4, chest: 6, lean: 2, drop: 0.03, fl: [0.02, 0.1], fr: [-0.04, -0.06] },
      { t: 0.05, hip: -14, chest: -20, lean: -4, drop: 0.06, fr: [-0.05, -0.14] },
      { t: 0.15, hip: -36, chest: -70, lean: -10, side: 5, drop: 0.13, z: -0.12, fr: [-0.06, -0.26], pr: [-24, 0] },
      { t: 0.3, hip: -30, chest: -50, lean: 0, side: 2, drop: 0.08, z: -0.06 },
      { t: 0.52, hip: -10, chest: -14, lean: 3, side: 0, drop: 0.03, z: 0, fr: [-0.04, -0.08], pr: [0, 0] },
    ],
    keys: [
      { t: 0, r: [-0.16, 0.28, 0.44], d: [0.1, 0.5, 0.86], l: [0.24, -0.2, 0.2], ld: [-0.3, 0.7, 0.5], aim: 0 },
      { t: 0.05, r: [-0.2, 0.28, 0.4], d: [0.1, 0.6, 0.8] },
      { t: 0.15, r: [-0.42, 0.16, -0.12], d: [-0.2, 0.9, 0.36], l: [0.3, -0.1, 0.24] },
      { t: 0.3, r: [-0.36, -0.12, 0.08], d: [0.2, 0.7, 0.68] },
      { t: 0.52, r: [-0.24, -0.3, 0.1], d: [0.4, 0.3, 0.87], l: [0.14, -0.2, 0.34] },
    ],
  },
  // The butt driven in ahead and both hands up the shaft; over the top of it, turned in the air, the point first.
  heron: {
    id: 'heron',
    release: 0.88,
    active: 0.1,
    left: 'haft',
    trail: 'thrust',
    thrust: true,
    keys: [
      { t: 0, r: [-0.2, -0.1, 0.14], d: [0.16, 0.4, 0.9], along: 0.4, yaw: -20, lean: 6, drop: 0.04, aim: 0 },
      { t: 0.16, r: [-0.14, 0.22, 0.32], d: [0.05, 0.86, -0.5], along: 0.36, yaw: -14, lean: 22, drop: 0.24, z: 0.12, fl: [0.02, 0.4], fr: [-0.04, -0.2] },
      { t: 0.26, r: [-0.1, 0.3, 0.3], d: [0.03, 0.98, -0.2], along: 0.34, yaw: -6, lean: 4, drop: 0.02, z: 0.2, fl: [0.02, 0.3], fr: [-0.04, 0] },
      { t: 0.42, r: [-0.12, -0.12, 0.32], d: [0.06, 0.9, 0.4], along: 0.36, yaw: 6, lean: 16 },
      { t: 0.6, r: [-0.2, 0.22, 0.2], d: [0.12, 0.36, 0.92], along: 0.44, yaw: -30, lean: -4, side: 4 },
      { t: 0.78, r: [-0.3, 0.32, -0.14], d: [0.16, -0.14, 0.98], along: 0.5, yaw: -56, lean: -14, side: 6, drop: 0.02 },
      { t: 0.88, r: [-0.05, 0.02, 0.48], d: [0.01, -0.12, 0.99], along: 0.2, yaw: 20, lean: 26, side: 0, drop: 0.28, z: 0.2, fl: [0.03, 0.56], fr: [-0.05, -0.3], aim: 1 },
      { t: 0.92, r: [-0.03, 0.0, 0.55], d: [0, -0.14, 0.99], along: 0.17, yaw: 30, lean: 30, drop: 0.33, z: 0.26 },
      { t: 1.12, r: [-0.03, -0.01, 0.53], d: [0, -0.13, 0.99], along: 0.18, yaw: 29, lean: 28, drop: 0.31 },
      { t: 1.45, r: [-0.24, -0.3, 0.08], d: [0.4, 0.26, 0.88], along: 0.4, yaw: -10, lean: 5, drop: 0.04, z: 0.02, fl: [0.02, 0.14], fr: [-0.04, -0.08], aim: 0 },
    ],
  },
  // The twin longswords. Sunk down behind crossed arms, then the whole body thrown open: both blades go out and up at once.
  windshear: {
    id: 'windshear',
    release: 0.26,
    active: 0.12,
    left: 'own',
    trail: 'both',
    body: [
      { t: 0, hip: -10, chest: -14, lean: 8, drop: 0.08 },
      { t: 0.15, hip: 14, chest: 24, lean: 34, drop: 0.34, z: -0.05, fr: [-0.04, -0.2], fl: [0.02, 0.16], pr: [0, 20] },
      { t: 0.2, hip: 16, chest: 26, lean: 34, drop: 0.35, z: 0, fr: [-0.03, 0.06, 0.12], pl: [0, 8] },
      { t: 0.26, hip: -4, chest: -4, lean: 6, drop: 0.12, z: 0.24, fr: [-0.05, 0.58], fl: [0.04, -0.12], pl: [6, 24] },
      { t: 0.31, hip: -14, chest: -20, lean: -16, drop: 0.08, z: 0.28, pl: [8, 34] },
      { t: 0.5, hip: -14, chest: -22, lean: -17, drop: 0.09, z: 0.28 },
      { t: 0.82, hip: -6, chest: -8, lean: 4, drop: 0.04, z: 0.1, fr: [-0.03, 0.2], fl: [0.03, 0], pl: [0, 0] },
    ],
    keys: [
      { t: 0, r: [-0.24, -0.22, 0.28], d: [-0.3, -0.2, 0.9], l: [0.24, -0.22, 0.28], ld: [0.3, -0.2, 0.9], aim: 0 },
      { t: 0.15, r: [0.16, -0.2, 0.3], d: [0.78, -0.3, -0.55], l: [-0.14, -0.1, 0.36], ld: [-0.8, -0.24, -0.55] },
      { t: 0.2, r: [0.17, -0.2, 0.29], d: [0.72, -0.32, -0.62], l: [-0.15, -0.1, 0.35], ld: [-0.74, -0.26, -0.62] },
      { t: 0.26, r: [-0.08, 0.04, 0.54], d: [0.06, 0.1, 0.99], l: [0.1, 0.1, 0.52], ld: [-0.06, 0.14, 0.99] },
      { t: 0.31, r: [-0.46, 0.26, 0.26], d: [-0.76, 0.6, 0.25], l: [0.46, 0.28, 0.26], ld: [0.76, 0.6, 0.25] },
      { t: 0.5, r: [-0.5, 0.28, 0.1], d: [-0.76, 0.62, -0.18], l: [0.5, 0.3, 0.1], ld: [0.76, 0.62, -0.18] },
      { t: 0.82, r: [-0.3, -0.24, 0.24], d: [-0.4, 0.05, 0.9], l: [0.3, -0.24, 0.24], ld: [0.4, 0.05, 0.9] },
    ],
  },
  // Steel drawn hard down steel (or the shield's rim), and flung out alight.
  emberbrand: {
    id: 'emberbrand',
    release: 0.34,
    active: 0.16,
    left: 'own',
    trail: 'r',
    body: [
      { t: 0, hip: -8, chest: -10, lean: 4, drop: 0.04 },
      { t: 0.18, hip: 34, chest: 56, lean: 16, side: -4, drop: 0.16, z: -0.03, fl: [0.03, -0.12], fr: [-0.02, 0.18], pl: [14, 0] },
      { t: 0.26, hip: 30, chest: 54, lean: 15, drop: 0.16 },
      { t: 0.34, hip: -14, chest: -8, lean: 4, side: 0, drop: 0.08, z: 0.08, fr: [-0.04, 0.24], pl: [0, 10] },
      { t: 0.4, hip: -34, chest: -58, lean: -8, side: 5, drop: 0.03, z: 0.1, pr: [-20, 0], pl: [-6, 20] },
      { t: 0.6, hip: -34, chest: -60, lean: -9, side: 5, drop: 0.03, z: 0.1 },
      { t: 0.95, hip: -10, chest: -12, lean: 3, side: 0, drop: 0.03, z: 0, fl: [0.03, 0], fr: [-0.02, 0.06], pl: [0, 0], pr: [0, 0] },
    ],
    keys: [
      { t: 0, r: [-0.22, -0.2, 0.28], d: [-0.2, 0.3, 0.9], l: [0.2, -0.12, 0.3], ld: [-0.5, 0.7, 0.4], aim: 0 },
      { t: 0.18, r: [0.2, -0.06, 0.32], d: [0.84, 0.3, -0.3], l: [0.24, -0.04, 0.34], ld: [-0.82, 0.5, 0.2] },
      { t: 0.26, r: [0.18, -0.04, 0.33], d: [0.8, 0.36, -0.3], l: [0.24, -0.04, 0.34], ld: [-0.82, 0.5, 0.2] },
      { t: 0.34, r: [-0.14, 0.06, 0.5], d: [0.1, 0.5, 0.86], l: [0.28, -0.08, 0.24], ld: [-0.5, 0.8, 0.3] },
      { t: 0.4, r: [-0.46, 0.24, 0.22], d: [-0.7, 0.7, 0.1], l: [0.32, -0.12, 0.08], ld: [0.2, 0.7, 0.68] },
      { t: 0.6, r: [-0.46, 0.26, 0.12], d: [-0.66, 0.74, -0.1], l: [0.32, -0.14, 0.06], ld: [0.3, 0.6, 0.74] },
      { t: 0.95, r: [-0.28, -0.22, 0.22], d: [-0.3, 0.2, 0.9], l: [0.28, -0.22, 0.24], ld: [0.3, 0.2, 0.9] },
    ],
  },
  // Coiled almost to the ground on the back leg; gone; set down in a long low lunge with the steel already through.
  thunderstep: {
    id: 'thunderstep',
    release: 0.18,
    active: 0.12,
    left: 'own',
    trail: 'r',
    body: [
      { t: 0, hip: -14, chest: -20, lean: 12, drop: 0.1 },
      { t: 0.1, hip: -34, chest: -56, lean: 32, drop: 0.32, z: -0.1, fl: [0.03, 0.26], fr: [-0.05, -0.34], pr: [-20, 16] },
      { t: 0.17, hip: -36, chest: -60, lean: 36, drop: 0.35, z: -0.08, pr: [-20, 24] },
      { t: 0.22, hip: 14, chest: 10, lean: 34, drop: 0.32, z: 0.14, fl: [0.03, 0.56], fr: [-0.05, -0.44], pr: [0, 34] },
      { t: 0.29, hip: 34, chest: 52, lean: 26, side: -4, drop: 0.34, z: 0.16, fl: [0.03, 0.62], fr: [-0.05, -0.5], pr: [6, 36] },
      { t: 0.46, hip: 34, chest: 54, lean: 24, drop: 0.33, z: 0.16 },
      { t: 0.8, hip: 6, chest: 8, lean: 5, side: 0, drop: 0.05, z: 0.04, fl: [0.03, 0.12], fr: [-0.03, -0.06], pr: [0, 0] },
    ],
    keys: [
      { t: 0, r: [-0.3, -0.24, 0.16], d: [-0.4, -0.1, 0.8], l: [0.28, -0.24, 0.2], ld: [0.3, -0.1, 0.9], aim: 0 },
      { t: 0.1, r: [-0.42, -0.16, -0.16], d: [-0.5, -0.1, -0.84], l: [0.16, -0.12, 0.42], ld: [-0.6, 0.1, 0.78] },
      { t: 0.17, r: [-0.42, -0.14, -0.18], d: [-0.48, -0.06, -0.86], l: [0.14, -0.12, 0.42], ld: [-0.64, 0.1, 0.74] },
      { t: 0.22, r: [-0.12, -0.08, 0.5], d: [-0.1, 0, 1], l: [0.3, -0.14, 0.2], ld: [0.4, -0.1, 0.9] },
      { t: 0.29, r: [0.24, -0.1, 0.34], d: [0.94, -0.1, 0.3], l: [0.42, -0.12, -0.14], ld: [0.66, -0.2, -0.72] },
      { t: 0.46, r: [0.28, -0.12, 0.26], d: [0.97, -0.12, 0.1], l: [0.42, -0.12, -0.18], ld: [0.6, -0.2, -0.77] },
      { t: 0.8, r: [-0.2, -0.26, 0.26], d: [-0.2, 0.1, 0.95], l: [0.28, -0.26, 0.2], ld: [0.35, 0.05, 0.9] },
    ],
  },
  // Crescendo opens like a breath drawn: turned away over the back leg, both blades lifted behind; then the first cut.
  crescendo: {
    id: 'crescendo',
    release: 0.2,
    active: 0.06,
    left: 'own',
    trail: 'r',
    body: [
      { t: 0, hip: -10, chest: -14, lean: 5, drop: 0.05 },
      { t: 0.13, hip: -50, chest: -80, lean: -8, side: 7, drop: 0.14, z: -0.1, fl: [0.03, 0.2], fr: [-0.05, -0.28], pr: [-28, 0] },
      { t: 0.2, hip: 12, chest: 4, lean: 16, side: 0, drop: 0.16, z: 0.16, fl: [0.03, 0.3], fr: [-0.03, 0.4, 0.12], pl: [6, 14], pr: [0, 0] },
      { t: 0.255, hip: 40, chest: 62, lean: 17, side: -5, drop: 0.16, z: 0.18, fr: [-0.03, 0.5], pl: [14, 24] },
      { t: 0.44, hip: 34, chest: 56, lean: 13, side: -4, drop: 0.12, z: 0.14 },
    ],
    keys: [
      { t: 0, r: [-0.28, -0.2, 0.22], d: [-0.4, 0.2, 0.9], l: [0.26, -0.2, 0.26], ld: [0.4, 0.2, 0.9], aim: 0 },
      { t: 0.13, r: [-0.42, 0.34, -0.04], d: [-0.56, 0.6, -0.56], l: [0.02, 0.2, 0.44], ld: [-0.5, 0.8, 0.3] },
      { t: 0.2, r: [-0.06, 0.06, 0.56], d: [0.0, 0.14, 0.99], l: [0.36, 0.0, 0.16], ld: [0.7, 0.5, 0.5], aim: 0.4 },
      { t: 0.255, r: [0.22, -0.24, 0.36], d: [0.82, -0.48, 0.3], l: [0.44, 0.2, -0.04], ld: [0.62, 0.7, -0.34] },
      { t: 0.44, r: [0.24, -0.26, 0.3], d: [0.84, -0.46, 0.1], l: [0.42, 0.26, -0.04], ld: [0.56, 0.68, -0.46] },
    ],
  },
  // Then right and left by turns, the hips swung through each cut and a step under it.
  crescendo_r: {
    id: 'crescendo_r',
    release: 0.06,
    active: 0.06,
    left: 'own',
    trail: 'r',
    body: [
      { t: 0, hip: -34, chest: -58, lean: 10, side: 4, drop: 0.12, fl: [0.03, 0.2], fr: [-0.03, -0.1] },
      { t: 0.06, hip: 12, chest: 6, lean: 15, side: 0, drop: 0.14, z: 0.1, fr: [-0.03, 0.34, 0.08], pl: [6, 14] },
      { t: 0.115, hip: 38, chest: 60, lean: 16, side: -5, drop: 0.15, z: 0.12, fr: [-0.03, 0.4], pl: [14, 24] },
      { t: 0.3, hip: 34, chest: 56, lean: 13, side: -4, drop: 0.12, z: 0.1 },
    ],
    keys: [
      { t: 0, r: [-0.4, 0.28, 0.06], d: [-0.6, 0.66, -0.44], l: [0.22, -0.1, 0.36], ld: [0.5, 0.3, 0.8], aim: 0.4 },
      { t: 0.06, r: [-0.06, 0.06, 0.56], d: [0.0, 0.14, 0.99], l: [0.36, 0.0, 0.16], ld: [0.7, 0.5, 0.5] },
      { t: 0.115, r: [0.22, -0.24, 0.36], d: [0.82, -0.48, 0.3], l: [0.44, 0.2, -0.04], ld: [0.62, 0.7, -0.34] },
      { t: 0.3, r: [0.24, -0.26, 0.3], d: [0.84, -0.46, 0.1], l: [0.42, 0.26, -0.04], ld: [0.56, 0.68, -0.46] },
    ],
  },
  crescendo_l: {
    id: 'crescendo_l',
    release: 0.06,
    active: 0.06,
    left: 'own',
    trail: 'l',
    body: [
      { t: 0, hip: 34, chest: 58, lean: 10, side: -4, drop: 0.12, fl: [0.03, -0.1], fr: [-0.03, 0.2] },
      { t: 0.06, hip: -12, chest: -6, lean: 15, side: 0, drop: 0.14, z: 0.1, fl: [0.03, 0.34, 0.08], pr: [-6, 14] },
      { t: 0.115, hip: -38, chest: -60, lean: 16, side: 5, drop: 0.15, z: 0.12, fl: [0.03, 0.4], pr: [-14, 24] },
      { t: 0.3, hip: -34, chest: -56, lean: 13, side: 4, drop: 0.12, z: 0.1 },
    ],
    keys: [
      { t: 0, r: [0.2, -0.22, 0.32], d: [0.7, -0.3, 0.6], l: [0.4, 0.3, 0.02], ld: [0.56, 0.62, -0.54], lf: [0.02, 0.74, 0.67], aim: 0.4 },
      { t: 0.06, r: [-0.34, -0.1, 0.2], d: [-0.6, 0.4, 0.69], l: [0.06, 0.08, 0.56], ld: [0, 0.16, 0.98], lf: [-0.73, -0.67, 0.17] },
      { t: 0.115, r: [-0.45, 0.14, -0.02], d: [-0.66, 0.68, -0.3], l: [-0.22, -0.24, 0.36], ld: [-0.8, -0.5, 0.3], lf: [0.57, -0.76, 0.2] },
      { t: 0.3, r: [-0.42, 0.24, -0.02], d: [-0.58, 0.68, -0.44], l: [-0.24, -0.26, 0.3], ld: [-0.82, -0.48, 0.1], lf: [0.52, -0.67, 0.53] },
    ],
  },
  // Up off the ground behind both blades, and down through the cross onto bent knees.
  crescendo_last: {
    id: 'crescendo_last',
    release: 0.2,
    active: 0.12,
    left: 'own',
    trail: 'both',
    body: [
      { t: 0, hip: 10, chest: 18, lean: 6, drop: 0.12, z: 0.06, fr: [-0.03, 0.3], fl: [0.03, 0] },
      { t: 0.11, hip: 0, chest: 0, lean: -19, drop: -0.12, z: 0.06, fr: [-0.03, 0.24, 0.24], fl: [0.03, 0.02, 0.18], pl: [0, 20], pr: [0, 20] },
      { t: 0.15, hip: 0, chest: 0, lean: -17, drop: -0.1, z: 0.12, fr: [-0.03, 0.4, 0.2], fl: [0.03, 0.02, 0.12] },
      { t: 0.2, hip: 0, chest: 0, lean: 20, drop: 0.2, z: 0.3, fr: [-0.03, 0.66], fl: [0.03, -0.16], pl: [4, 26], pr: [0, 0] },
      { t: 0.245, hip: 0, chest: 0, lean: 36, drop: 0.34, z: 0.34, pl: [6, 38] },
      { t: 0.46, hip: 0, chest: 0, lean: 34, drop: 0.33, z: 0.34 },
      { t: 0.8, hip: -4, chest: -6, lean: 6, drop: 0.05, z: 0.1, fr: [-0.03, 0.2], fl: [0.03, 0], pl: [0, 0] },
    ],
    keys: [
      { t: 0, r: [-0.36, 0.1, 0.16], d: [-0.6, 0.6, 0.4], l: [0.36, 0.1, 0.16], ld: [0.6, 0.6, 0.4], aim: 0 },
      // On the way up right until the blow: up in half the time and held there, the right arm spun over in one frame.
      { t: 0.15, r: [-0.34, 0.46, 0.0], d: [-0.44, 0.52, -0.73], l: [0.34, 0.46, 0.0], ld: [0.44, 0.52, -0.73] },
      { t: 0.2, r: [-0.04, 0.1, 0.55], d: [0.2, 0.24, 0.95], l: [0.04, 0.04, 0.54], ld: [-0.2, 0.24, 0.95], lf: [-0.34, -0.91, 0.24] },
      { t: 0.245, r: [0.2, -0.26, 0.44], d: [0.7, -0.5, 0.5], l: [-0.2, -0.32, 0.4], ld: [-0.7, -0.5, 0.5], lf: [0.6, -0.79, 0.16] },
      { t: 0.46, r: [0.2, -0.26, 0.42], d: [0.7, -0.48, 0.52], l: [-0.2, -0.32, 0.38], ld: [-0.7, -0.48, 0.52], lf: [0.58, -0.8, 0.15] },
      { t: 0.8, r: [-0.28, -0.24, 0.26], d: [-0.35, 0.05, 0.9], l: [0.28, -0.24, 0.26], ld: [0.35, 0.05, 0.9], lf: [-0.37, -0.91, 0.21] },
    ],
  },
  // Nothing was there, or stone was: thrown past the front foot, both arms wide, nothing between them and the chest.
  overbalanced: {
    id: 'overbalanced',
    release: 0.42,
    active: 0.03,
    left: 'own',
    body: [
      { t: 0, hip: 20, chest: 34, lean: 18, drop: 0.16, z: 0.14, fr: [-0.03, 0.4] },
      { t: 0.14, hip: 40, chest: 70, lean: 42, side: -9, drop: 0.28, z: 0.32, fr: [-0.03, 0.7, 0.08], fl: [0.03, 0], pl: [10, 34] },
      { t: 0.32, hip: 30, chest: 50, lean: 34, side: -5, drop: 0.22, z: 0.3, fl: [0.06, 0.3, 0.06], pl: [4, 8] },
      { t: 0.62, hip: 0, chest: 0, lean: 6, side: 0, drop: 0.05, z: 0.14, fr: [-0.03, 0.4], fl: [0.03, 0.2], pl: [0, 0] },
    ],
    keys: [
      { t: 0, r: [0.1, -0.16, 0.4], d: [0.6, -0.3, 0.6], l: [0.4, 0.0, 0.0], ld: [0.7, 0.4, -0.3], aim: 0 },
      { t: 0.14, r: [0.22, -0.3, 0.32], d: [0.8, -0.56, 0.2], l: [0.5, 0.14, -0.1], ld: [0.86, 0.4, -0.2] },
      { t: 0.32, r: [0.08, -0.32, 0.34], d: [0.5, -0.6, 0.6], l: [0.46, -0.1, 0.06], ld: [0.8, 0.0, 0.5] },
      { t: 0.62, r: [-0.24, -0.26, 0.26], d: [-0.3, 0.05, 0.9], l: [0.28, -0.26, 0.24], ld: [0.35, 0.05, 0.9] },
    ],
  },
  // The greataxe. Down into the legs with the axe dragged behind; over with it, once; and the head comes down with everything.
  sunfall: {
    id: 'sunfall',
    release: 1.27,
    active: 0.12,
    left: 'haft',
    trail: 'r',
    keys: [
      { t: 0, r: [-0.17, -0.28, 0.25], d: [0.5, 0.8, 0.3], along: 0.4, yaw: -4, lean: 6, aim: 0 },
      { t: 0.18, r: [-0.24, -0.28, 0.02], d: [-0.45, -0.1, -0.88], along: 0.34, yaw: -40, lean: 28, drop: 0.32, z: -0.06, fr: [-0.06, -0.26] },
      { t: 0.29, r: [-0.24, -0.26, 0.0], d: [-0.42, -0.06, -0.9], along: 0.34, yaw: -42, lean: 30, drop: 0.35, z: -0.04 },
      { t: 0.4, r: [-0.08, 0.3, 0.26], d: [0.02, 0.8, 0.6], along: 0.3, yaw: -6, lean: -10, drop: -0.02, z: 0, fr: [0, 0] },
      { t: 0.66, r: [-0.06, 0.46, 0.1], d: [0.02, 0.44, -0.9], along: 0.24, yaw: 0, lean: -16 },
      { t: 1.19, r: [-0.05, 0.5, 0.06], d: [0.02, 0.26, -0.97], along: 0.22, yaw: 0, lean: -20 },
      { t: 1.27, r: [0, -0.02, 0.46], d: [0, -0.1, 0.99], along: 0.18, yaw: 0, lean: 30, drop: 0.32, z: 0.14, fr: [-0.02, 0.4], fl: [0.03, -0.22] },
      { t: 1.31, r: [0.01, -0.36, 0.36], d: [0.02, -0.58, 0.81], along: 0.17, lean: 50, drop: 0.44, z: 0.2 },
      { t: 1.59, r: [0.01, -0.36, 0.35], d: [0.02, -0.58, 0.81], lean: 48, drop: 0.43 },
      { t: 1.79, r: [-0.06, -0.38, 0.24], d: [-0.1, -0.4, 0.9], along: 0.28, yaw: -4, lean: 24, drop: 0.18, z: 0.08, fr: [0, 0.2] },
      { t: 2.07, r: [-0.18, -0.31, 0.22], d: [0.45, 0.8, 0.35], along: 0.4, yaw: -4, lean: 4, drop: 0.02, z: 0, fr: [0, 0], fl: [0, 0] },
    ],
  },
  // Turned right away from them, the axe hidden behind the body; then the hips, the back and the axe, in that order, all the way round.
  eclipsecut: {
    id: 'eclipsecut',
    release: 0.46,
    active: 0.16,
    left: 'haft',
    trail: 'r',
    body: [
      { t: 0, hip: -8, chest: -10, lean: 5, drop: 0.04 },
      { t: 0.22, hip: -52, chest: -84, lean: 14, side: 4, drop: 0.2, z: -0.08, x: -0.04, fl: [0.03, 0.22], fr: [-0.06, -0.34], pl: [-14, 0], pr: [-40, 0] },
      { t: 0.36, hip: -56, chest: -94, lean: 16, side: 5, drop: 0.24, z: -0.1, pr: [-44, 0] },
      { t: 0.42, hip: -14, chest: -74, lean: 15, drop: 0.24, z: 0.04, fl: [0.03, 0.44, 0.08], pr: [-20, 14] },
      { t: 0.46, hip: 20, chest: -14, lean: 14, side: 0, drop: 0.24, z: 0.14, fl: [0.03, 0.5], pr: [0, 26] },
      { t: 0.52, hip: 44, chest: 52, lean: 14, side: -5, drop: 0.24, z: 0.18, x: 0.03, pl: [14, 0], pr: [14, 34] },
      { t: 0.6, hip: 54, chest: 88, lean: 12, side: -6, drop: 0.22, pl: [22, 0], pr: [24, 36] },
      { t: 0.84, hip: 54, chest: 92, lean: 11, side: -6, drop: 0.21 },
      { t: 1.24, hip: 6, chest: 8, lean: 5, side: 0, drop: 0.04, z: 0.04, x: 0, fl: [0.03, 0.1], fr: [-0.03, -0.06], pl: [0, 0], pr: [0, 0] },
    ],
    keys: [
      { t: 0, r: [-0.18, -0.28, 0.22], d: [0.35, 0.85, 0.35], along: 0.4, aim: 0 },
      { t: 0.22, r: [-0.36, -0.12, -0.06], d: [-0.7, 0.05, -0.7], along: 0.28 },
      { t: 0.36, r: [-0.34, -0.1, -0.16], d: [-0.42, 0.02, -0.9], along: 0.25 },
      { t: 0.42, r: [-0.34, -0.08, 0.1], d: [-0.8, 0, -0.6], along: 0.23 },
      { t: 0.46, r: [-0.1, -0.04, 0.46], d: [-0.1, 0, 1], along: 0.2, aim: 0.4 },
      { t: 0.52, r: [0.24, -0.06, 0.36], d: [0.9, -0.04, 0.42], along: 0.2 },
      { t: 0.6, r: [0.34, -0.08, 0.06], d: [0.86, 0, -0.52], along: 0.22 },
      { t: 0.84, r: [0.34, -0.1, 0.0], d: [0.72, 0, -0.7], along: 0.24, aim: 0 },
      { t: 1.24, r: [-0.16, -0.31, 0.22], d: [0.5, 0.78, 0.34], along: 0.4 },
    ],
  },
  // The katana's: from over the right shoulder, low and level, and the turn carried on until the back is to them.
  eclipsecut_k: {
    id: 'eclipsecut_k',
    release: 0.26,
    active: 0.14,
    left: 'haft',
    trail: 'r',
    body: [
      { t: 0, hip: -10, chest: -14, lean: 5, drop: 0.05 },
      { t: 0.15, hip: -54, chest: -88, lean: 8, side: 5, drop: 0.2, z: -0.08, x: -0.03, fl: [0.03, 0.24], fr: [-0.05, -0.28], pl: [-12, 0], pr: [-40, 0] },
      { t: 0.215, hip: -20, chest: -76, lean: 10, drop: 0.2, z: 0.04, fl: [0.03, 0.5, 0.08], pr: [-20, 14] },
      { t: 0.26, hip: 24, chest: -4, lean: 14, side: 0, drop: 0.22, z: 0.16, fl: [0.03, 0.56], pr: [0, 28] },
      { t: 0.31, hip: 44, chest: 58, lean: 15, side: -5, drop: 0.23, z: 0.2, x: 0.03, pr: [12, 36] },
      { t: 0.37, hip: 52, chest: 84, lean: 14, side: -6, drop: 0.22, pl: [18, 0], pr: [22, 36] },
      { t: 0.58, hip: 52, chest: 86, lean: 13, drop: 0.21 },
      { t: 0.92, hip: 6, chest: 6, lean: 5, side: 0, drop: 0.04, z: 0.04, x: 0, fl: [0.03, 0.1], fr: [-0.03, -0.04], pl: [0, 0], pr: [0, 0] },
    ],
    keys: [
      { t: 0, r: [-0.12, -0.24, 0.28], d: [0.1, 0.5, 0.86], along: -0.15, aim: 0 },
      { t: 0.15, r: [-0.36, 0.08, -0.06], d: [-0.6, 0.24, -0.76] },
      { t: 0.215, r: [-0.36, 0.02, 0.1], d: [-0.84, 0.1, -0.52] },
      { t: 0.26, r: [-0.06, -0.04, 0.5], d: [-0.04, 0, 1], aim: 0.4 },
      { t: 0.31, r: [0.26, -0.08, 0.38], d: [0.88, -0.06, 0.46] },
      { t: 0.37, r: [0.36, -0.1, 0.1], d: [0.92, -0.04, -0.38] },
      { t: 0.58, r: [0.36, -0.12, 0.04], d: [0.84, -0.02, -0.54], aim: 0 },
      { t: 0.92, r: [-0.08, -0.26, 0.28], d: [0.1, 0.45, 0.88] },
    ],
  },
  // Winter's Edge: folded over the scabbard on a deep back leg, still; then the draw opens the whole body, hip to fingertips.
  winteredge: {
    id: 'winteredge',
    release: 0.32,
    active: 0.12,
    left: 'own',
    trail: 'r',
    sheathed: 0.3,
    body: [
      { t: 0, hip: 14, chest: 20, lean: 8, drop: 0.08 },
      { t: 0.15, hip: 44, chest: 74, lean: 28, side: -4, drop: 0.3, z: -0.06, x: 0.03, fl: [0.05, -0.32], fr: [-0.02, 0.3], pl: [34, 10] },
      { t: 0.26, hip: 48, chest: 80, lean: 31, side: -5, drop: 0.33, z: -0.07, pl: [38, 14] },
      { t: 0.32, hip: -4, chest: 24, lean: 18, side: 0, drop: 0.28, z: 0.16, x: 0, fr: [-0.02, 0.68], pl: [6, 28] },
      { t: 0.365, hip: -34, chest: -40, lean: 10, side: 3, drop: 0.26, z: 0.2, pl: [-4, 36] },
      { t: 0.43, hip: -46, chest: -74, lean: 5, side: 5, drop: 0.25, pr: [-14, 0] },
      { t: 0.68, hip: -46, chest: -77, lean: 4, side: 5, drop: 0.24 },
      { t: 1.0, hip: -10, chest: -16, lean: 4, side: 0, drop: 0.04, z: 0.06, fl: [0.03, -0.02], fr: [-0.02, 0.14], pl: [0, 0], pr: [0, 0] },
    ],
    keys: [
      { t: 0, r: [0.1, -0.27, 0.26], d: SHEATHED, l: [0.2, -0.31, 0.13], ld: HILT, lf: SHEATH, aim: 0 },
      { t: 0.15, r: [0.13, -0.3, 0.2], d: SHEATHED },
      { t: 0.28, r: [0.14, -0.31, 0.18], d: SHEATHED },
      { t: 0.32, r: [0.04, -0.12, 0.5], d: [0.5, -0.04, 0.86], l: [0.24, -0.33, 0.02], aim: 0.3 },
      { t: 0.365, r: [-0.34, 0.06, 0.44], d: [-0.66, 0.14, 0.74], l: [0.28, -0.28, 0.0] },
      { t: 0.43, r: [-0.54, 0.16, 0.12], d: [-0.96, 0.26, 0.02], l: [0.3, -0.24, 0.0] },
      { t: 0.68, r: [-0.54, 0.18, 0.06], d: [-0.94, 0.3, -0.12], aim: 0 },
      { t: 1.0, r: [-0.36, -0.16, 0.18], d: [-0.55, 0.2, 0.8], l: [0.25, -0.26, 0.12] },
    ],
  },
  // Up on the toes with the axe held to the sun, and the butt of it driven into the ground.
  noon: {
    id: 'noon',
    release: 0.42,
    active: 0.2,
    left: 'haft',
    body: [
      { t: 0, hip: -4, chest: -6, lean: 4, drop: 0.03 },
      { t: 0.12, hip: -10, chest: -14, lean: 14, drop: 0.14 },
      { t: 0.28, hip: 0, chest: 0, lean: -16, drop: -0.07, fr: [-0.05, 0.04], fl: [0.05, 0.02], pl: [6, 22], pr: [-6, 22] },
      { t: 0.35, hip: 0, chest: 0, lean: -15, drop: -0.06 },
      { t: 0.42, hip: 0, chest: 0, lean: 12, drop: 0.2, z: 0.04, fr: [-0.12, 0.06], fl: [0.12, 0.06], pl: [14, 0], pr: [-14, 0] },
      { t: 0.7, hip: 0, chest: 0, lean: -5, drop: 0.12, z: 0.02 },
      { t: 1.05, hip: -4, chest: -6, lean: 3, drop: 0.02, z: 0, fr: [0, 0], fl: [0, 0], pl: [0, 0], pr: [0, 0] },
    ],
    keys: [
      { t: 0, r: [-0.17, -0.28, 0.25], d: [0.5, 0.8, 0.3], along: 0.4, aim: 0 },
      { t: 0.12, r: [-0.12, -0.26, 0.3], d: [0.1, 0.98, 0.1], along: 0.36 },
      { t: 0.28, r: [-0.06, 0.34, 0.22], d: [0.02, 1, 0.04], along: 0.3 },
      { t: 0.35, r: [-0.06, 0.36, 0.22], d: [0.02, 1, 0.02], along: 0.3 },
      { t: 0.42, r: [-0.06, -0.24, 0.36], d: [0.02, 0.99, 0.08], along: 0.32 },
      { t: 0.7, r: [-0.07, -0.22, 0.35], d: [0.02, 0.99, 0.06], along: 0.32 },
      { t: 1.05, r: [-0.18, -0.31, 0.22], d: [0.45, 0.8, 0.35], along: 0.4 },
    ],
  },
  // The blade lifted straight up into the last light; the shield arm across the heart.
  rally: {
    id: 'rally',
    release: 0.34,
    active: 0.3,
    left: 'own',
    keys: [
      { t: 0, r: [-0.24, -0.18, 0.24], d: [-0.1, 0.6, 0.78], l: [0.14, -0.1, 0.26], ld: FACE_D, lf: FACE_F, yaw: -4, lean: 6, drop: 0.05, aim: 0 },
      { t: 0.14, r: [-0.16, -0.2, 0.24], d: [0.0, 0.94, 0.3], yaw: 8, lean: 12, drop: 0.1 },
      { t: 0.34, r: [-0.18, 0.5, 0.1], d: [-0.04, 0.99, 0.06], l: [0.06, 0.0, 0.26], yaw: -12, lean: -11, drop: -0.02, fl: [0.03, 0.12] },
      { t: 0.7, r: [-0.18, 0.51, 0.09], d: [-0.04, 0.99, 0.04], yaw: -13, lean: -12 },
      { t: 1.0, r: [-0.26, -0.18, 0.2], d: [-0.2, 0.4, 0.88], l: [0.16, -0.12, 0.28], yaw: -4, lean: 2, drop: 0.02, fl: [0, 0] },
    ],
  },
} satisfies Record<string, SwingSpec>;

/** Everything from `from` seconds on, `by` seconds later. */
const later = <T extends { t: number }>(keys: readonly T[], from: number, by: number): T[] => keys.map((k) => (k.t >= from ? { ...k, t: +(k.t + by).toFixed(3) } : k));

/** The same, played `k` times as long. */
const hurry = <T extends { t: number }>(keys: readonly T[], k: number): T[] => keys.map((key) => ({ ...key, t: +(key.t * k).toFixed(3) }));

/** The last pose held until `t`. */
const until = <T extends { t: number }>(keys: readonly T[], t: number): T[] => keys.map((key, i) => (i === keys.length - 1 ? { ...key, t } : key));

/** A whole skill played so that its blow comes at `release`. */
const hasten = (spec: SwingSpec, release: number): SwingSpec => {
  const k = release / spec.release;
  return { ...spec, release, active: +(spec.active * k).toFixed(3), keys: hurry(spec.keys, k), ...(spec.body ? { body: hurry(spec.body, k) } : {}), ...(spec.sheathed ? { sheathed: spec.sheathed * k } : {}) };
};

/** The butt of the axe in the ground between the feet, both hands on it: nothing moves this one. */
const PLANTED = { r: [-0.05, -0.1, 0.34], d: [0.02, 0.99, 0.04], along: -0.2 } as const;

/** Gale Draw (#111); Skyward (#216) goes up with the same cut. */
const GALE_DRAW = {
  id: 'galedraw',
  release: 0.26,
  active: 0.12,
  left: 'own',
  trail: 'r',
  sheathed: 0.23,
  body: [
    { t: 0, hip: 14, chest: 20, lean: 10, drop: 0.1 },
    { t: 0.12, hip: 42, chest: 70, lean: 34, side: -5, drop: 0.36, z: -0.05, fl: [0.05, -0.3], fr: [-0.02, 0.32], pl: [32, 12] },
    { t: 0.21, hip: 46, chest: 76, lean: 36, side: -5, drop: 0.38, z: -0.06, pl: [36, 14] },
    { t: 0.26, hip: 0, chest: 16, lean: 14, side: 0, drop: 0.24, z: 0.14, x: 0, fr: [-0.02, 0.6], pl: [6, 28] },
    { t: 0.31, hip: -28, chest: -34, lean: -10, side: 4, drop: 0.08, z: 0.18, pl: [-4, 40] },
    { t: 0.4, hip: -36, chest: -56, lean: -16, side: 6, drop: 0.05, pr: [-10, 0] },
    { t: 0.62, hip: -36, chest: -57, lean: -15, side: 6, drop: 0.06 },
    { t: 0.94, hip: -10, chest: -16, lean: 4, side: 0, drop: 0.04, z: 0.06, fl: [0.03, -0.02], fr: [-0.02, 0.14], pl: [0, 0], pr: [0, 0] },
  ],
  keys: [
    { t: 0, r: [0.1, -0.27, 0.26], d: SHEATHED, l: [0.2, -0.31, 0.13], ld: HILT, lf: SHEATH, aim: 0 },
    { t: 0.12, r: [0.13, -0.31, 0.2], d: SHEATHED },
    { t: 0.22, r: [0.14, -0.32, 0.18], d: SHEATHED },
    { t: 0.26, r: [0.04, -0.14, 0.5], d: [0.4, -0.2, 0.9], l: [0.24, -0.33, 0.02], aim: 0.2 },
    { t: 0.31, r: [-0.2, 0.24, 0.46], d: [-0.36, 0.62, 0.7], l: [0.28, -0.28, 0.0] },
    { t: 0.4, r: [-0.34, 0.5, 0.14], d: [-0.4, 0.9, -0.16], l: [0.3, -0.24, 0.0] },
    { t: 0.62, r: [-0.34, 0.5, 0.1], d: [-0.42, 0.86, -0.28], aim: 0 },
    { t: 0.94, r: [-0.36, -0.16, 0.18], d: [-0.55, 0.2, 0.8], l: [0.25, -0.26, 0.12] },
  ],
} satisfies SwingSpec;

const FIRE_AND_STORM = {
  // #110. The widest sweep there is: turned right away, then the hips, the back and the axe, all the way round.
  sunrend: { ...BASE.eclipsecut, id: 'sunrend' },
  // Heaved up over the head on the toes, and brought straight down between the feet.
  cinderquake: {
    id: 'cinderquake',
    release: 0.5,
    active: 0.12,
    left: 'haft',
    trail: 'r',
    keys: [
      { t: 0, r: [-0.17, -0.28, 0.25], d: [0.5, 0.8, 0.3], along: 0.4, yaw: -4, lean: 8, aim: 0 },
      { t: 0.14, r: [-0.14, -0.3, 0.2], d: [-0.2, 0.2, 0.95], along: 0.32, yaw: -12, lean: 24, drop: 0.24 },
      { t: 0.32, r: [-0.05, 0.5, 0.16], d: [0.02, 0.88, -0.46], along: 0.24, yaw: 0, lean: -14, drop: -0.09, fr: [-0.08, 0.04], fl: [0.08, 0.04] },
      { t: 0.44, r: [-0.05, 0.52, 0.08], d: [0.02, 0.4, -0.91], along: 0.22, lean: -22, drop: -0.1 },
      { t: 0.5, r: [0, -0.1, 0.44], d: [0, -0.5, 0.86], along: 0.18, lean: 32, drop: 0.36, fr: [-0.16, 0.12], fl: [0.16, 0.12] },
      { t: 0.54, r: [0.01, -0.4, 0.32], d: [0.01, -0.86, 0.5], along: 0.17, lean: 50, drop: 0.5 },
      { t: 0.86, r: [0.01, -0.4, 0.31], d: [0.01, -0.86, 0.5], lean: 48, drop: 0.49 },
      { t: 1.06, r: [-0.06, -0.38, 0.24], d: [-0.1, -0.4, 0.9], along: 0.28, yaw: -4, lean: 24, drop: 0.2 },
      { t: 1.36, r: [-0.18, -0.31, 0.22], d: [0.45, 0.8, 0.35], along: 0.4, yaw: -4, lean: 4, drop: 0.02, fr: [0, 0], fl: [0, 0] },
    ],
  },
  // The same wind-up as Stonebreaker's, let go of at the end of it.
  dayarc: { ...BASE.stonebreaker, id: 'dayarc', left: 'haft', trail: undefined },
  // Reached up for, taken out of the air, and its weight let round behind.
  dayarc_catch: {
    id: 'dayarc_catch',
    release: 0.03,
    active: 0.05,
    left: 'haft',
    keys: [
      { t: 0, r: [-0.24, 0.24, 0.3], d: [-0.5, 0.5, 0.7], along: 0.3, yaw: 14, lean: -4, aim: 0 },
      { t: 0.1, r: [-0.36, 0.06, 0.02], d: [-0.7, 0.3, -0.64], along: 0.3, yaw: -34, lean: 6, drop: 0.1 },
      { t: 0.24, r: [-0.34, -0.06, -0.06], d: [-0.5, 0.2, -0.84], along: 0.32, yaw: -40, lean: 8, drop: 0.12 },
      { t: 0.5, r: [-0.18, -0.31, 0.22], d: [0.45, 0.8, 0.35], along: 0.4, yaw: -4, lean: 4, drop: 0.02 },
    ],
  },
  // Feet apart, the axe planted, the chest out; then thrown wide open.
  unbowed: {
    id: 'unbowed',
    release: 1.2,
    active: 0.16,
    left: 'haft',
    keys: [
      { t: 0, r: [-0.17, -0.28, 0.25], d: [0.5, 0.8, 0.3], along: 0.4, yaw: -4, lean: 4, aim: 0 },
      { t: 0.12, r: [-0.05, 0.02, 0.34], d: PLANTED.d, along: PLANTED.along, yaw: 0, lean: -2, drop: 0.02, fr: [-0.14, 0.02], fl: [0.14, 0.02] },
      { t: 0.18, ...PLANTED, yaw: 0, lean: 4, drop: 0.1 },
      { t: 0.36, ...PLANTED, lean: -6, drop: 0.07 },
      { t: 1.08, ...PLANTED, lean: 6, drop: 0.15 },
      { t: 1.2, r: [-0.2, 0.36, 0.2], d: [-0.3, 0.94, 0.1], along: 0.3, lean: -18, drop: 0.02 },
      { t: 1.4, r: [-0.22, 0.38, 0.16], d: [-0.34, 0.93, 0.04], along: 0.3, lean: -17, drop: 0.03 },
      { t: 1.8, r: [-0.18, -0.31, 0.22], d: [0.45, 0.8, 0.35], along: 0.4, yaw: -4, lean: 4, drop: 0.02, fr: [0, 0], fl: [0, 0] },
    ],
  },
  // The axe held up to it while it grows; drawn back; and the sun is brought down with one swing.
  risingsun: {
    id: 'risingsun',
    release: 1.72,
    active: 0.16,
    left: 'haft',
    trail: 'r',
    keys: [
      { t: 0, r: [-0.17, -0.28, 0.25], d: [0.5, 0.8, 0.3], along: 0.4, yaw: -4, lean: 6, aim: 0 },
      { t: 0.18, r: [-0.2, -0.3, 0.16], d: [-0.3, 0.1, 0.9], along: 0.34, yaw: -20, lean: 22, drop: 0.22 },
      { t: 0.46, r: [-0.08, 0.48, 0.16], d: [0, 0.99, 0.06], along: 0.28, yaw: 0, lean: -12, drop: 0, fr: [-0.1, -0.14], fl: [0.1, 0.1] },
      { t: 1.36, r: [-0.08, 0.52, 0.12], d: [0, 1, 0], along: 0.28, lean: -16, drop: 0.03 },
      { t: 1.58, r: [-0.06, 0.5, 0.04], d: [0.02, 0.36, -0.93], along: 0.22, yaw: -12, lean: -24, drop: 0.04, z: -0.12 },
      { t: 1.72, r: [0, 0.02, 0.46], d: [0, 0.1, 1], along: 0.18, yaw: 4, lean: 24, drop: 0.24, z: 0.18, fr: [0, 0.42], fl: [0.03, -0.18] },
      { t: 1.77, r: [0.01, -0.34, 0.38], d: [0.02, -0.5, 0.86], along: 0.17, yaw: 8, lean: 42, drop: 0.36, z: 0.24 },
      { t: 2.2, r: [0.01, -0.34, 0.37], d: [0.02, -0.5, 0.86], lean: 40, drop: 0.35 },
      { t: 2.7, r: [-0.18, -0.31, 0.22], d: [0.45, 0.8, 0.35], along: 0.4, yaw: -4, lean: 4, drop: 0.02, z: 0, fr: [0, 0], fl: [0, 0] },
    ],
  },
  // #111. From the scabbard, low, and up through everything above it: the arm ends over the head.
  galedraw: GALE_DRAW,
  // Falling Petal's leap, longer in the air; it comes down as something else.
  skyclap: { ...BASE.petal, id: 'skyclap', release: 0.74, keys: later(BASE.petal.keys, 0.42, 0.08) },
  // #216: out of the air: the blade is up already and only comes down.
  skyclap_air: { ...BASE.petal, id: 'skyclap_air', release: 0.37, keys: hurry(BASE.petal.keys, 0.56) },
  // #221: the shield drawn back across to the sword side, then the whole back opened and the arm flung out level.
  sunwheel: {
    id: 'sunwheel',
    release: SHIELD.sunwheel.tell,
    active: 0.1,
    left: 'own',
    body: [
      { t: 0, hip: -10, chest: -16, lean: 6, drop: 0.08, fl: [0.03, 0.14], fr: [-0.04, -0.12] },
      { t: 0.14, hip: -40, chest: -70, lean: 16, drop: 0.24, z: -0.08, fl: [0.03, 0.2], fr: [-0.05, -0.3] },
      { t: 0.24, hip: 14, chest: 20, lean: 18, drop: 0.24, z: 0.14, fl: [0.04, 0.54], fr: [-0.05, -0.34] },
      { t: 0.32, hip: 34, chest: 56, lean: 14, side: 4, drop: 0.24, z: 0.18 },
      { t: 0.46, hip: 34, chest: 56, lean: 13, drop: 0.23, z: 0.18 },
      { t: 0.74, hip: 2, chest: 4, lean: 5, side: 0, drop: 0.05, z: 0.04, fl: [0.03, 0.14], fr: [-0.03, -0.06] },
    ],
    keys: [
      { t: 0, r: [-0.3, -0.18, 0.1], d: [-0.4, 0.3, 0.86], l: [0.12, -0.04, 0.32], ld: FACE_D, lf: FACE_F, aim: 0 },
      { t: 0.14, r: [-0.36, -0.16, -0.08], d: [-0.5, 0.2, -0.8], l: [-0.24, 0.0, 0.2], ld: [-0.96, 0.05, 0.2], lf: [0.1, -0.35, 0.93] },
      { t: 0.24, r: [-0.36, -0.2, -0.14], d: [-0.5, 0.0, -0.86], l: [0.14, 0.08, 0.58], ld: [0.1, 0.05, 0.99], lf: [-0.99, -0.1, 0.1] },
      { t: 0.32, r: [-0.34, -0.2, -0.16], d: [-0.5, 0.0, -0.86], l: [0.5, 0.14, 0.22], ld: [0.9, 0.1, 0.4], lf: [-0.4, -0.1, 0.9] },
      { t: 0.46, r: [-0.34, -0.2, -0.14], d: [-0.5, 0.0, -0.86], l: [0.52, 0.12, 0.08], ld: [0.97, 0.1, 0.2], lf: [-0.2, -0.1, 0.97] },
      { t: 0.74, r: [-0.3, -0.18, 0.12], d: [-0.35, 0.3, 0.88], l: [0.24, -0.16, 0.26], ld: [-0.2, 0.8, 0.5], lf: [-0.9, -0.2, 0.2] },
    ],
  },
  // The bare arm out to where it comes in, and the weight of it taken in the shoulder.
  sunwheel_catch: {
    id: 'sunwheel_catch',
    release: 0.02,
    active: 0.06,
    left: 'own',
    keys: [
      { t: 0, r: [-0.3, -0.18, 0.12], d: [-0.35, 0.3, 0.88], l: [0.16, 0.1, 0.5], ld: FACE_D, lf: FACE_F, yaw: -14, lean: 2, drop: 0.05, aim: 0 },
      { t: 0.08, r: [-0.32, -0.18, 0.06], d: [-0.4, 0.3, 0.84], l: [0.08, 0.0, 0.24], yaw: 10, lean: -8, drop: 0.1 },
      { t: 0.34, r: [-0.3, -0.18, 0.12], d: [-0.35, 0.3, 0.88], l: [0.12, -0.06, 0.32], yaw: -6, lean: 4, drop: 0.04 },
    ],
  },
  // Up on the toes with the shield over the head; all of it comes down onto the rim, one knee nearly on the ground.
  toll: {
    id: 'toll',
    release: SHIELD.toll.tell,
    active: 0.08,
    left: 'own',
    body: [
      { t: 0, hip: -8, chest: -12, lean: 6, drop: 0.08, fl: [0.03, 0.12], fr: [-0.04, -0.1] },
      { t: 0.12, hip: -20, chest: -28, lean: 22, drop: 0.24, z: -0.04, fl: [0.03, 0.12], fr: [-0.05, -0.24] },
      { t: 0.32, hip: -10, chest: -16, lean: -18, drop: -0.02, z: 0.04, fl: [0.04, 0.36, 0.14], fr: [-0.05, -0.12], pr: [0, 24] },
      { t: 0.4, hip: -8, chest: -12, lean: -20, drop: -0.02, z: 0.08, fl: [0.04, 0.44, 0.12] },
      { t: 0.46, hip: 8, chest: 12, lean: 46, drop: 0.46, z: 0.2, fl: [0.06, 0.58], fr: [-0.06, -0.4], pr: [0, 44] },
      { t: 0.72, hip: 8, chest: 12, lean: 44, drop: 0.45, z: 0.2 },
      { t: 1.06, hip: -4, chest: -6, lean: 6, drop: 0.06, z: 0.04, fl: [0.03, 0.14], fr: [-0.03, -0.08], pr: [0, 0] },
    ],
    keys: [
      { t: 0, r: [-0.3, -0.18, 0.1], d: [-0.4, 0.3, 0.86], l: [0.12, -0.04, 0.32], ld: FACE_D, lf: FACE_F, aim: 0 },
      { t: 0.12, r: [-0.34, -0.2, 0.0], d: [-0.4, 0.1, 0.9], l: [0.1, -0.24, 0.3], ld: [-0.4, 0.4, 0.82], lf: [-0.9, -0.2, -0.36] },
      { t: 0.32, r: [-0.44, 0.06, -0.06], d: [-0.7, 0.5, -0.5], l: [0.06, 0.56, 0.16], ld: [-0.5, 0.86, -0.1], lf: [-0.84, -0.5, 0.1] },
      { t: 0.4, r: [-0.46, 0.08, -0.08], d: [-0.7, 0.5, -0.5], l: [0.05, 0.58, 0.12], ld: [-0.5, 0.84, -0.2], lf: [-0.84, -0.5, 0.05] },
      { t: 0.46, r: [-0.46, -0.06, -0.14], d: [-0.8, 0.1, -0.6], l: [0.06, -0.3, 0.44], ld: [-0.3, -0.75, 0.58], lf: [-0.94, 0.28, -0.1] },
      { t: 0.72, r: [-0.46, -0.06, -0.14], d: [-0.8, 0.1, -0.6], l: [0.06, -0.31, 0.43], ld: [-0.3, -0.75, 0.58], lf: [-0.94, 0.28, -0.1] },
      { t: 1.06, r: [-0.3, -0.18, 0.12], d: [-0.35, 0.3, 0.88], l: [0.12, -0.06, 0.32], ld: FACE_D, lf: FACE_F },
    ],
  },
  // The shaft turned end over end before the chest, both hands on its middle, the feet wide.
  breakwater: {
    id: 'breakwater',
    release: 0.04,
    active: 0.42,
    left: 'haft',
    body: [
      { t: 0, hip: -10, chest: -14, lean: 8, drop: 0.12, fl: [0.05, 0.2], fr: [-0.06, -0.18] },
      { t: 0.1, hip: 8, chest: 16, lean: 14, drop: 0.24, z: 0.06, fl: [0.07, 0.36], fr: [-0.08, -0.26] },
      { t: 0.28, hip: -8, chest: -14, lean: 13, drop: 0.24, z: 0.06 },
      { t: 0.46, hip: 6, chest: 10, lean: 12, drop: 0.22, z: 0.05 },
      { t: 0.74, hip: -10, chest: -14, lean: 5, drop: 0.05, z: 0, fl: [0.02, 0.14], fr: [-0.04, -0.1] },
    ],
    keys: [
      { t: 0, r: [-0.12, 0.02, 0.4], d: [0.3, 0.6, 0.74], along: 0.1, aim: 0 },
      { t: 0.06, r: [-0.08, 0.08, 0.5], d: [0.98, 0.1, 0.16], along: 0.02 },
      { t: 0.13, r: [-0.06, 0.02, 0.52], d: [0.1, -0.98, 0.16], along: 0.02 },
      { t: 0.2, r: [-0.08, 0.04, 0.52], d: [-0.98, -0.1, 0.16], along: 0.02 },
      { t: 0.27, r: [-0.1, 0.1, 0.52], d: [-0.1, 0.98, 0.16], along: 0.02 },
      { t: 0.34, r: [-0.08, 0.08, 0.52], d: [0.98, 0.1, 0.16], along: 0.02 },
      { t: 0.41, r: [-0.06, 0.02, 0.52], d: [0.1, -0.98, 0.16], along: 0.02 },
      { t: 0.5, r: [-0.12, 0.0, 0.46], d: [-0.4, -0.3, 0.86], along: 0.1 },
      { t: 0.74, r: [-0.24, -0.28, 0.08], d: [0.34, 0.24, 0.9], along: 0.4 },
    ],
  },
  // #221: a smaller hop than the parting leap, the bow already up.
  featherstep: { ...BOW_SWINGS.partingshot, id: 'featherstep', release: BOW.featherstep.looses, keys: hurry(BOW_SWINGS.partingshot.keys, 0.8), body: hurry(BOW_SWINGS.partingshot.body, 0.8) },
  // #222: off the front foot and straight back, low, the blade left between the two; it ends coiled for the next one.
  ebb: {
    id: 'ebb',
    release: 0.03,
    active: 0.2,
    left: 'own',
    body: [
      { t: 0, hip: -8, chest: -12, lean: 16, drop: 0.2, fl: [0.03, 0.3], fr: [-0.05, -0.2] },
      { t: 0.07, hip: -16, chest: -20, lean: -6, drop: 0.24, z: -0.08, fl: [0.03, 0.5], fr: [-0.05, -0.1] },
      { t: 0.2, hip: -26, chest: -34, lean: 12, drop: 0.32, z: -0.04, fl: [0.03, 0.46], fr: [-0.06, -0.42], pr: [-10, 20] },
      { t: 0.32, hip: -28, chest: -38, lean: 20, drop: 0.3, fl: [0.03, 0.36], fr: [-0.06, -0.38] },
      { t: 0.56, hip: -6, chest: -10, lean: 6, drop: 0.06, z: 0, fl: [0.03, 0.1], fr: [-0.03, -0.08], pr: [0, 0] },
    ],
    keys: [
      { t: 0, r: [-0.16, -0.12, 0.42], d: [0.2, 0.3, 0.93], l: [0.26, -0.2, 0.2], ld: [0.3, 0.1, 0.94], aim: 0 },
      { t: 0.07, r: [-0.1, -0.02, 0.48], d: [0.45, 0.3, 0.84], l: [0.3, -0.14, 0.24], ld: [-0.2, 0.3, 0.93] },
      { t: 0.2, r: [-0.32, -0.12, 0.2], d: [-0.3, 0.12, 0.94], l: [0.32, -0.2, 0.3], ld: [-0.1, 0.1, 0.99] },
      { t: 0.32, r: [-0.36, -0.16, 0.06], d: [-0.4, 0.05, 0.91], l: [0.3, -0.22, 0.32], ld: [0.0, 0.05, 0.99] },
      { t: 0.56, r: [-0.26, -0.22, 0.24], d: [-0.3, 0.12, 0.94], l: [0.26, -0.24, 0.26], ld: [0.35, 0.05, 0.93] },
    ],
  },
  // Gale Draw's rising cut, quick, and the body goes up after it.
  skyward: { ...hasten(GALE_DRAW, 0.09), id: 'skyward' },
  // Undertow's drive, the whole length behind one step.
  stormlance: { ...hasten(BASE.undertow, 0.2), id: 'stormlance' },
  // #117: the spear is quick.
  undertow: hasten(BASE.undertow, 0.2),
  icicle: hasten(BASE.icicle, 0.2),
  skybolt: hasten(BASE.skybolt, 0.26),
  heron: hasten(BASE.heron, 0.72),
  // #113. Hand to the hilt, low, and held there while the lightning carries it from one to the next.
  silence: { ...BASE.flashcut, id: 'silence', release: 0.17, sheathed: 0.16, keys: until(hurry(BASE.flashcut.keys, 0.66), 1.25) },
  // Two thrusts, a high one and a low one, over and over.
  points_a: { ...BASE.undertow, id: 'points_a', release: 0.07, active: 0.06, keys: until(hurry(BASE.undertow.keys, 0.25), 0.36), body: until(hurry(BASE.undertow.body, 0.25), 0.36) },
  points_b: { ...BASE.undertow, id: 'points_b', release: 0.07, active: 0.06, keys: until(hurry(BASE.undertow.keys, 0.25), 0.36).map((k) => ({ ...k, r: [k.r[0] + 0.07, k.r[1] + 0.16, k.r[2]] as const })), body: until(hurry(BASE.undertow.body, 0.25), 0.36) },
  stormpoints: { ...BASE.undertow, id: 'stormpoints', release: 0.22, keys: hurry(BASE.undertow.keys, 0.78), body: hurry(BASE.undertow.body, 0.78) },
  // Through them with both blades at once: one comes down as the other goes up.
  swallow: {
    id: 'swallow',
    release: 0.06,
    active: 0.12,
    left: 'own',
    trail: 'both',
    body: [
      { t: 0, hip: -24, chest: -36, lean: 24, drop: 0.24, fl: [0.03, 0.26], fr: [-0.05, -0.3], pr: [-10, 20] },
      { t: 0.06, hip: 4, chest: 4, lean: 30, drop: 0.28, z: 0.12, fl: [0.03, 0.5], fr: [-0.05, -0.4], pr: [0, 30] },
      { t: 0.12, hip: 26, chest: 40, lean: 24, side: -4, drop: 0.27, z: 0.14, fl: [0.03, 0.54] },
      { t: 0.2, hip: 26, chest: 42, lean: 20, drop: 0.24, z: 0.13 },
      { t: 0.336, hip: 4, chest: 6, lean: 8, side: 0, drop: 0.08, z: 0.04, fl: [0.03, 0.14], fr: [-0.03, -0.08], pr: [0, 0] },
    ],
    keys: [
      { t: 0, r: [-0.38, 0.32, 0.02], d: [-0.52, 0.58, -0.62], l: [0.36, -0.28, 0.04], ld: [0.62, -0.42, -0.66], aim: 0 },
      { t: 0.06, r: [-0.06, 0.1, 0.55], d: [0.02, 0.24, 0.97], l: [0.1, -0.08, 0.54], ld: [0.0, -0.1, 0.99] },
      { t: 0.12, r: [0.22, -0.26, 0.36], d: [0.82, -0.48, 0.3], l: [-0.14, 0.26, 0.42], ld: [-0.6, 0.7, 0.38] },
      { t: 0.2, r: [0.24, -0.28, 0.3], d: [0.84, -0.48, 0.12], l: [-0.14, 0.32, 0.36], ld: [-0.6, 0.76, 0.24] },
      { t: 0.336, r: [-0.24, -0.24, 0.26], d: [-0.3, 0.1, 0.94], l: [0.26, -0.24, 0.26], ld: [0.35, 0.05, 0.93] },
    ],
  },
  // Both blades trailing like wings on the way in, crossed on the one who stood there, then flicked clean.
  wake: {
    id: 'wake',
    release: 0.26,
    active: 0.16,
    left: 'own',
    trail: 'both',
    body: [
      { t: 0, hip: 0, chest: 0, lean: 14, drop: 0.12 },
      { t: 0.13, hip: 0, chest: 0, lean: 40, drop: 0.36, z: -0.08, fl: [0.03, 0.28], fr: [-0.05, -0.36], pr: [0, 18] },
      { t: 0.22, hip: 0, chest: 0, lean: 42, drop: 0.38, z: -0.04, pr: [0, 26] },
      { t: 0.28, hip: 0, chest: 0, lean: 22, drop: 0.26, z: 0.18, fl: [0.03, 0.56], fr: [-0.05, -0.44], pr: [0, 34] },
      { t: 0.35, hip: 0, chest: 0, lean: 30, drop: 0.36, z: 0.2, fl: [0.03, 0.62], pr: [0, 38] },
      { t: 0.56, hip: 0, chest: 0, lean: 28, drop: 0.35, z: 0.2 },
      { t: 0.7, hip: -6, chest: -8, lean: 10, drop: 0.2, z: 0.14, fl: [0.03, 0.5] },
      { t: 1.04, hip: -4, chest: -6, lean: 5, drop: 0.05, z: 0.04, fl: [0.03, 0.12], fr: [-0.03, -0.06], pr: [0, 0] },
    ],
    keys: [
      { t: 0, r: [-0.3, -0.22, 0.2], d: [-0.4, -0.1, 0.8], l: [0.3, -0.22, 0.2], ld: [0.4, -0.1, 0.8], aim: 0 },
      { t: 0.13, r: [-0.46, -0.06, -0.2], d: [-0.56, 0.14, -0.82], l: [0.46, -0.06, -0.2], ld: [0.56, 0.14, -0.82] },
      { t: 0.22, r: [-0.46, -0.02, -0.22], d: [-0.52, 0.2, -0.83], l: [0.46, -0.02, -0.22], ld: [0.52, 0.2, -0.83] },
      { t: 0.28, r: [-0.05, 0.12, 0.55], d: [0.18, 0.3, 0.94], l: [0.05, 0.05, 0.54], ld: [-0.18, 0.3, 0.94], lf: [-0.34, -0.91, 0.24] },
      { t: 0.35, r: [0.21, -0.22, 0.43], d: [0.74, -0.42, 0.52], l: [-0.21, -0.28, 0.39], ld: [-0.74, -0.42, 0.52], lf: [0.6, -0.79, 0.16] },
      { t: 0.56, r: [0.21, -0.23, 0.41], d: [0.74, -0.42, 0.52], l: [-0.21, -0.29, 0.37], ld: [-0.74, -0.42, 0.52], lf: [0.58, -0.8, 0.15] },
      { t: 0.7, r: [-0.48, -0.08, 0.12], d: [-0.86, -0.4, 0.3], l: [0.48, -0.08, 0.12], ld: [0.86, -0.4, 0.3], lf: [-0.1, -0.7, -0.7] },
      { t: 1.04, r: [-0.28, -0.24, 0.24], d: [-0.35, 0.05, 0.93], l: [0.28, -0.24, 0.24], ld: [0.35, 0.05, 0.93], lf: [-0.37, -0.91, 0.21] },
    ],
  },
  // Up with both hands, and straight down into the ground.
  hallow: { ...BASE.sunder, id: 'hallow' },
  sunder: hasten(BASE.sunder, 0.42),
  verdict: { ...BASE.rally, id: 'verdict' },
} satisfies Record<string, SwingSpec>;

/** Shared skills in the hands of someone with two swords: neither blade is ever along for the ride. */
export const TWIN_SWINGS = {
  // Both blades trailing on the right, then across side by side, the left a breath behind.
  thunderstep: {
    ...BASE.thunderstep,
    trail: 'both',
    keys: [
      { t: 0, r: [-0.3, -0.24, 0.16], d: [-0.4, -0.1, 0.8], l: [0.2, -0.2, 0.3], ld: [0.1, 0.0, 0.99], aim: 0 },
      { t: 0.1, r: [-0.44, -0.16, -0.16], d: [-0.5, -0.1, -0.84], l: [-0.14, -0.02, 0.36], ld: [-0.88, 0.16, -0.36], lf: [0.3, -0.62, 0.72] },
      { t: 0.17, r: [-0.44, -0.14, -0.18], d: [-0.48, -0.06, -0.86], l: [-0.17, -0.01, 0.35], ld: [-0.84, 0.18, -0.46], lf: [0.36, -0.62, 0.69] },
      { t: 0.22, r: [-0.1, -0.1, 0.5], d: [0.0, 0, 1], l: [0.02, 0.04, 0.53], ld: [-0.36, 0.12, 0.92], lf: [-0.4, -0.9, -0.05] },
      { t: 0.29, r: [0.24, -0.16, 0.34], d: [0.94, -0.16, 0.3], l: [0.42, 0.04, 0.24], ld: [0.72, 0.16, 0.66], lf: [-0.2, -0.86, 0.45] },
      { t: 0.46, r: [0.28, -0.18, 0.26], d: [0.97, -0.18, 0.1], l: [0.5, 0.06, 0.04], ld: [0.96, 0.2, 0.06], lf: [-0.1, -0.8, 0.58] },
      { t: 0.8, r: [-0.2, -0.26, 0.26], d: [-0.2, 0.1, 0.95], l: [0.28, -0.26, 0.2], ld: [0.35, 0.05, 0.9], lf: [-0.37, -0.91, 0.21] },
    ],
  },
  // One blade struck along the other, and both thrown open alight.
  emberbrand: {
    ...BASE.emberbrand,
    trail: 'both',
    keys: [
      { t: 0, r: [-0.22, -0.2, 0.28], d: [-0.2, 0.3, 0.9], l: [0.2, -0.12, 0.3], ld: [-0.5, 0.7, 0.4], aim: 0 },
      { t: 0.18, r: [0.14, -0.04, 0.4], d: [0.76, 0.6, 0.1], l: [-0.1, -0.08, 0.36], ld: [-0.76, 0.6, 0.14] },
      { t: 0.26, r: [0.12, 0.0, 0.42], d: [0.74, 0.64, 0.1], l: [-0.08, -0.04, 0.38], ld: [-0.74, 0.64, 0.14] },
      { t: 0.34, r: [-0.2, 0.14, 0.46], d: [-0.2, 0.7, 0.68], l: [0.2, 0.14, 0.46], ld: [0.2, 0.7, 0.68] },
      { t: 0.4, r: [-0.5, 0.2, 0.18], d: [-0.84, 0.5, 0.18], l: [0.5, 0.2, 0.18], ld: [0.84, 0.5, 0.18] },
      { t: 0.6, r: [-0.51, 0.2, 0.1], d: [-0.82, 0.55, 0.0], l: [0.51, 0.2, 0.1], ld: [0.82, 0.55, 0.0] },
      { t: 0.95, r: [-0.28, -0.22, 0.22], d: [-0.3, 0.2, 0.9], l: [0.28, -0.22, 0.24], ld: [0.3, 0.2, 0.9] },
    ],
    body: [
      { t: 0, hip: 0, chest: 0, lean: 4, drop: 0.04 },
      { t: 0.18, hip: 6, chest: 10, lean: 22, drop: 0.2, z: -0.03, fl: [0.03, -0.08], fr: [-0.02, 0.18] },
      { t: 0.26, hip: 6, chest: 10, lean: 22, drop: 0.2 },
      { t: 0.34, hip: 0, chest: 0, lean: 2, drop: 0.08, z: 0.08, fr: [-0.04, 0.24] },
      { t: 0.4, hip: 0, chest: 0, lean: -12, drop: 0.05, z: 0.1, fr: [-0.06, 0.26], fl: [0.06, -0.1] },
      { t: 0.6, hip: 0, chest: 0, lean: -13, drop: 0.05, z: 0.1 },
      { t: 0.95, hip: -6, chest: -8, lean: 3, drop: 0.03, z: 0, fl: [0.03, 0], fr: [-0.02, 0.06] },
    ],
  },
  // Crossed, and gone: held low like wings while the cuts are still on their way.
  hundredfold: {
    id: 'hundredfold',
    release: 0.04,
    active: 0.62,
    left: 'own',
    trail: 'both',
    body: [
      { t: 0, hip: 0, chest: 0, lean: 18, drop: 0.2, fr: [-0.03, 0.3], fl: [0.03, -0.2] },
      { t: 0.06, hip: 0, chest: 0, lean: 30, drop: 0.36, z: 0.14, fr: [-0.05, 0.56], fl: [0.05, -0.36], pl: [0, 30] },
      { t: 0.14, hip: 0, chest: 0, lean: 34, drop: 0.42, z: 0.16, fr: [-0.05, 0.6], fl: [0.05, -0.42], pl: [0, 36] },
      { t: 0.62, hip: 0, chest: 0, lean: 32, drop: 0.41, z: 0.16 },
      { t: 0.78, hip: -4, chest: -6, lean: 14, drop: 0.16, z: 0.08, fr: [-0.03, 0.3], fl: [0.03, -0.12], pl: [0, 0] },
    ],
    keys: [
      { t: 0, r: [0.1, -0.02, 0.46], d: [0.7, 0.6, 0.38], l: [-0.1, -0.06, 0.44], ld: [-0.7, 0.6, 0.38], aim: 0 },
      { t: 0.06, r: [-0.4, 0.02, 0.3], d: [-0.94, 0.08, 0.32], l: [0.4, 0.02, 0.3], ld: [0.94, 0.08, 0.32] },
      { t: 0.14, r: [-0.5, 0.02, -0.1], d: [-0.72, 0.1, -0.68], l: [0.5, 0.02, -0.1], ld: [0.72, 0.1, -0.68] },
      { t: 0.62, r: [-0.49, 0.03, -0.14], d: [-0.68, 0.14, -0.72], l: [0.49, 0.03, -0.14], ld: [0.68, 0.14, -0.72] },
      { t: 0.78, r: [-0.34, -0.2, 0.16], d: [-0.5, 0.0, 0.85], l: [0.34, -0.2, 0.16], ld: [0.5, 0.0, 0.85] },
    ],
  },
  // One crescent drawn by two edges.
  moonfang: {
    id: 'moonfang',
    release: 0.08,
    active: 0.1,
    left: 'own',
    trail: 'both',
    body: [
      { t: 0, hip: -36, chest: -62, lean: 6, side: 4, drop: 0.16, fl: [0.03, 0.2], fr: [-0.05, -0.2] },
      { t: 0.08, hip: 6, chest: 4, lean: 16, side: 0, drop: 0.2, z: 0.14, fr: [-0.03, 0.4, 0.1], pl: [6, 14] },
      { t: 0.14, hip: 38, chest: 62, lean: 20, side: -5, drop: 0.24, z: 0.18, fr: [-0.03, 0.5], pl: [14, 26] },
      { t: 0.3, hip: 38, chest: 64, lean: 18, drop: 0.23, z: 0.18 },
      { t: 0.48, hip: 14, chest: 20, lean: 7, side: 0, drop: 0.08, z: 0.1, fr: [-0.03, 0.24], pl: [0, 0] },
    ],
    keys: [
      { t: 0, r: [-0.42, 0.32, -0.02], d: [-0.56, 0.56, -0.6], l: [-0.06, 0.26, 0.4], ld: [-0.7, 0.66, -0.26], lf: [0.4, 0.66, 0.6], aim: 0.4 },
      { t: 0.08, r: [-0.06, 0.06, 0.56], d: [0.04, 0.14, 0.99], l: [0.08, 0.16, 0.52], ld: [-0.24, 0.3, 0.92], lf: [-0.6, -0.76, 0.1] },
      { t: 0.14, r: [0.24, -0.26, 0.36], d: [0.84, -0.46, 0.28], l: [0.44, -0.02, 0.18], ld: [0.8, -0.2, 0.56], lf: [-0.2, -0.9, 0.1] },
      { t: 0.3, r: [0.26, -0.28, 0.3], d: [0.86, -0.46, 0.12], l: [0.48, -0.04, 0.02], ld: [0.92, -0.24, 0.2], lf: [-0.1, -0.86, -0.4] },
      { t: 0.48, r: [0.0, -0.26, 0.3], d: [0.3, 0.0, 0.9], l: [0.36, -0.2, 0.18], ld: [0.5, 0.1, 0.84], lf: [-0.37, -0.91, 0.21] },
    ],
  },
} satisfies Record<string, SwingSpec>;

export const BLADE_SWINGS = { ...BASE, ...FIRE_AND_STORM, ...BOW_SWINGS };

export type BladeSwingId = keyof typeof BLADE_SWINGS;
