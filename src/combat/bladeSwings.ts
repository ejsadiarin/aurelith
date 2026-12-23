/**
 * Choreography of the blade skills (#83), in the terms of `swings.ts`: where the
 * weapon is, how the torso turns with it, where the feet stand. Pure data.
 */
import type { SwingKey, SwingSpec, V3 } from './swings';

/** The left hand closed round the scabbard's mouth at the hip. */
const HILT: V3 = [-0.35, 0.65, 0.65];
const SHEATH: V3 = [-0.3, -0.7, 0.6];
/** The blade in its scabbard: the point back past the left hip. */
const SHEATHED: V3 = [0.4, -0.3, -0.87];

/** Reed Storm's flurry: two cuts a beat (0.23 s), out and back; the last key only holds until the next beat. */
const reed = (id: string, keys: readonly SwingKey[]): SwingSpec => ({ id, release: 0.05, active: 0.17, left: 'haft', trail: 'r', keys });

export const BLADE_SWINGS = {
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
    release: 0.6,
    active: 0.02,
    left: 'own',
    sheathed: 0.63,
    keys: [
      { t: 0, r: [0.08, -0.28, 0.27], d: SHEATHED, l: [0.2, -0.31, 0.13], ld: HILT, lf: SHEATH, yaw: 14, lean: 4, drop: 0.04, aim: 0 },
      { t: 0.1, r: [0.09, -0.3, 0.25], d: SHEATHED, yaw: 34, lean: 11, drop: 0.1, fr: [0.03, 0.3], fl: [0.05, -0.24] },
      { t: 0.6, r: [0.1, -0.3, 0.24], d: SHEATHED, yaw: 37, lean: 12, drop: 0.11, fr: [0.03, 0.3], fl: [0.05, -0.24] },
      { t: 0.86, r: [-0.03, -0.25, 0.3], d: [0.2, 0.55, 0.8], yaw: 12, lean: 4, drop: 0.03, fr: [0, 0.04], fl: [0, 0] },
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
      { t: 0, r: [-0.3, -0.22, 0.1], d: [-0.4, 0.1, 0.9], l: [0.12, -0.02, 0.32], ld: [-0.9, 0.35, 0.1], lf: [-0.4, 0.6, 0.6], yaw: -10, lean: 8, drop: 0.06, aim: 0 },
      { t: 0.12, r: [-0.36, -0.2, -0.06], d: [-0.5, -0.25, -0.8], l: [0.06, 0.0, 0.3], yaw: -34, lean: 22, drop: 0.2, z: -0.06, fl: [0.02, 0.24], fr: [-0.04, -0.3] },
      { t: 0.2, r: [-0.4, -0.18, -0.12], d: [-0.5, -0.2, -0.84], l: [0.02, 0.06, 0.4], yaw: -30, lean: 32, drop: 0.2, z: 0.1, fl: [0.02, 0.3] },
      { t: 0.62, r: [-0.4, -0.18, -0.12], d: [-0.5, -0.2, -0.84], l: [0.02, 0.07, 0.41], yaw: -30, lean: 33, drop: 0.2 },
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
      { t: 0, r: [-0.38, -0.18, -0.08], d: [-0.5, -0.2, -0.84], l: [0.04, 0.04, 0.34], ld: [-0.9, 0.35, 0.1], lf: [-0.4, 0.6, 0.6], yaw: -30, lean: 28, drop: 0.2, fl: [0.02, 0.3], fr: [-0.04, -0.26], aim: 0 },
      { t: 0.05, r: [-0.36, -0.22, -0.16], d: [-0.5, -0.1, -0.86], l: [0.0, 0.1, 0.52], yaw: -44, lean: 34, drop: 0.24, z: 0.2, fl: [0.02, 0.5] },
      { t: 0.24, r: [-0.36, -0.22, -0.14], d: [-0.5, -0.1, -0.86], l: [0.01, 0.09, 0.5], yaw: -42, lean: 32, drop: 0.24 },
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
      { t: 0, r: [-0.3, -0.16, 0.14], d: [-0.3, 0.4, 0.85], l: [0.12, -0.04, 0.32], ld: [-0.9, 0.35, 0.1], lf: [-0.4, 0.6, 0.6], yaw: -8, lean: 4, drop: 0.04, aim: 0 },
      { t: 0.08, r: [-0.34, 0.02, -0.02], d: [-0.35, 0.7, -0.6], l: [0.04, 0.08, 0.38], yaw: -30, lean: 14, drop: 0.2, fl: [0.02, 0.26], fr: [-0.05, -0.28] },
      { t: 0.8, r: [-0.34, 0.04, -0.05], d: [-0.36, 0.68, -0.64], l: [0.04, 0.09, 0.37], yaw: -33, lean: 15, drop: 0.22 },
      { t: 0.95, r: [-0.3, -0.12, 0.12], d: [-0.3, 0.4, 0.85], l: [0.12, -0.06, 0.32], yaw: -8, lean: 5, drop: 0.05, fl: [0, 0.08], fr: [0, 0] },
    ],
  },
  // #97: a parry that met nothing: carried wide, the chest bare.
  parry_open: {
    id: 'parry_open',
    release: 0.36,
    active: 0.02,
    left: 'own',
    keys: [
      { t: 0, r: [-0.3, 0.2, 0.3], d: [-0.6, 0.8, 0.2], l: [0.24, -0.1, 0.24], ld: [-0.9, 0.35, 0.1], lf: [-0.4, 0.6, 0.6], yaw: -10, lean: -4, drop: 0.02, aim: 0 },
      { t: 0.12, r: [-0.56, -0.02, 0.1], d: [-0.95, 0.05, 0.2], l: [0.42, -0.08, 0.02], yaw: -30, lean: -12, drop: 0.06 },
      { t: 0.34, r: [-0.52, -0.16, 0.12], d: [-0.85, -0.4, 0.3], l: [0.38, -0.18, 0.06], yaw: -24, lean: 14, drop: 0.12 },
      { t: 0.58, r: [-0.34, -0.2, 0.2], d: [-0.55, 0.15, 0.8], l: [0.24, -0.3, 0.08], yaw: -8, lean: 4, drop: 0.03 },
    ],
  },
  // #97: behind the shield: it covers chin to hip, the blade cocked back beside it.
  tower: {
    id: 'tower',
    release: 0.1,
    active: 2.5,
    left: 'own',
    keys: [
      { t: 0, r: [-0.3, -0.16, 0.14], d: [-0.3, 0.4, 0.85], l: [0.1, -0.02, 0.36], ld: [-0.9, 0.35, 0.1], lf: [-0.4, 0.6, 0.6], yaw: -8, lean: 6, drop: 0.06, aim: 0 },
      { t: 0.08, r: [-0.36, -0.02, -0.06], d: [-0.25, 0.75, -0.6], l: [-0.02, 0.1, 0.42], yaw: -30, lean: 16, drop: 0.2 },
      { t: 2.6, r: [-0.36, -0.02, -0.06], d: [-0.25, 0.75, -0.6], l: [-0.02, 0.1, 0.42], yaw: -30, lean: 16, drop: 0.2 },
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
      { t: 0, r: [-0.3, -0.16, 0.14], d: [-0.3, 0.4, 0.85], l: [0.1, -0.06, 0.32], ld: [-0.9, 0.35, 0.1], lf: [-0.4, 0.6, 0.6], yaw: -6, lean: 6, drop: 0.06, aim: 0 },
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
      { t: 0, r: [-0.33, 0.14, 0.0], d: [-0.4, 0.72, -0.56], l: [0.06, 0.06, 0.36], ld: [-0.9, 0.35, 0.1], lf: [-0.4, 0.6, 0.6], yaw: -34, lean: 10, drop: 0.18, fl: [0.02, 0.24], fr: [-0.05, -0.26], aim: 0 },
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
    left: 'haft',
    trail: 'r',
    keys: [
      { t: 0, r: [-0.16, -0.24, 0.26], d: [0.1, 0.5, 0.85], along: -0.12, yaw: -6, lean: 4, aim: 0 },
      { t: 0.18, r: [-0.16, 0.1, 0.24], d: [-0.05, 0.98, 0.1], yaw: -16, lean: -4, drop: -0.01, z: -0.04, fr: [-0.02, -0.16] },
      { t: 0.36, r: [-0.07, 0.47, 0.12], d: [0.02, 0.45, -0.89], yaw: -10, lean: -17, drop: -0.02, z: -0.1, fr: [-0.02, -0.24], fl: [0.02, 0.06] },
      { t: 0.46, r: [-0.06, 0.49, 0.08], d: [0.02, 0.3, -0.95], yaw: -10, lean: -20, drop: -0.02, z: -0.11 },
      { t: 0.52, r: [-0.02, 0.0, 0.46], d: [0, 0.0, 1], yaw: 0, lean: 24, drop: 0.24, z: 0.16, fr: [0, 0.42], fl: [0.03, -0.2] },
      { t: 0.56, r: [0, -0.35, 0.36], d: [0.02, -0.62, 0.78], yaw: 2, lean: 44, drop: 0.38, z: 0.22 },
      { t: 0.86, r: [0, -0.35, 0.35], d: [0.02, -0.63, 0.77], lean: 43, drop: 0.38 },
      { t: 1.2, r: [-0.14, -0.26, 0.26], d: [0.05, 0.3, 0.95], lean: 7, drop: 0.05, z: 0, fr: [0, 0.08], fl: [0, 0] },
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
    left: 'haft',
    trail: 'r',
    keys: [
      { t: 0, r: [-0.2, -0.2, 0.26], d: [-0.1, 0.6, 0.8], along: -0.12, yaw: -10, lean: 4, aim: 0 },
      { t: 0.14, r: [-0.32, -0.02, 0.08], d: [-0.6, 0.66, -0.3], yaw: -48, lean: 8, drop: 0.12, z: -0.06, fr: [-0.05, -0.22] },
      { t: 0.3, r: [-0.33, 0.06, -0.06], d: [-0.45, 0.3, -0.84], yaw: -76, lean: 10, drop: 0.2, z: -0.1, fr: [-0.06, -0.26] },
      { t: 0.36, r: [-0.05, -0.04, 0.47], d: [-0.05, -0.02, 1], yaw: -2, lean: 20, drop: 0.24, z: 0.16, fr: [0, 0.4], fl: [0.04, -0.14], aim: 0.2 },
      { t: 0.41, r: [0.2, -0.1, 0.34], d: [0.9, -0.12, 0.42], yaw: 46, lean: 22, drop: 0.26, z: 0.2 },
      { t: 0.5, r: [0.28, -0.12, 0.14], d: [0.88, -0.1, -0.46], yaw: 72, lean: 19, drop: 0.25 },
      { t: 0.7, r: [0.28, -0.14, 0.12], d: [0.84, -0.14, -0.52], yaw: 74, lean: 17, drop: 0.24, aim: 0 },
      { t: 1.0, r: [-0.12, -0.26, 0.27], d: [0.1, 0.35, 0.93], yaw: 6, lean: 6, drop: 0.05, z: 0, fr: [0, 0.08], fl: [0, 0] },
    ],
  },
  // The blade lifted straight up into the last light; the shield arm across the heart.
  rally: {
    id: 'rally',
    release: 0.34,
    active: 0.3,
    left: 'own',
    keys: [
      { t: 0, r: [-0.24, -0.18, 0.24], d: [-0.1, 0.6, 0.78], l: [0.14, -0.1, 0.26], ld: [-0.9, 0.35, 0.1], lf: [-0.4, 0.6, 0.6], yaw: -4, lean: 6, drop: 0.05, aim: 0 },
      { t: 0.14, r: [-0.16, -0.2, 0.24], d: [0.0, 0.94, 0.3], yaw: 8, lean: 12, drop: 0.1 },
      { t: 0.34, r: [-0.18, 0.5, 0.1], d: [-0.04, 0.99, 0.06], l: [0.06, 0.0, 0.26], yaw: -12, lean: -11, drop: -0.02, fl: [0.03, 0.12] },
      { t: 0.7, r: [-0.18, 0.51, 0.09], d: [-0.04, 0.99, 0.04], yaw: -13, lean: -12 },
      { t: 1.0, r: [-0.26, -0.18, 0.2], d: [-0.2, 0.4, 0.88], l: [0.16, -0.12, 0.28], yaw: -4, lean: 2, drop: 0.02, fl: [0, 0] },
    ],
  },
} satisfies Record<string, SwingSpec>;

export type BladeSwingId = keyof typeof BLADE_SWINGS;
