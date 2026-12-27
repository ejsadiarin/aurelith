/**
 * Choreography of the bow's skills (#218), in the terms of `swings.ts`: side on
 * to the target, the front arm out, the string to the cheek. `nock`: from then
 * until the release an arrow lies on the string (`BowString`). Pure data.
 */
import { BOW } from './bow';
import type { BodyKey, SwingKey, SwingSpec, V3 } from './swings';

const UP: V3 = [-0.12, 1, 0];
const PALM: V3 = [0.6, 0, 0.8];
const EASE_R: Pick<SwingKey, 'r' | 'd' | 'rf'> = { r: [-0.2, -0.14, 0.2], d: [0.3, 0.85, 0.4], rf: [0.2, -0.3, 0.9] };
const EASE_L: Pick<SwingKey, 'l' | 'ld' | 'lf'> = { l: [0.2, -0.14, 0.34], ld: [-0.1, 0.95, 0.3], lf: PALM };

/** A draw that takes its time: laid on, pushed open, held until the arrow stands still. `t`: the release. */
function drawn(id: string, t: number, end: number): SwingSpec {
  const full = t * 0.72;
  const body: BodyKey[] = [
    { t: 0, hip: -16, chest: -26, lean: 4, drop: 0.03 },
    { t: 0.12, hip: -36, chest: -56, lean: 3, drop: 0.09, fl: [0.03, 0.22, 0.05], fr: [-0.04, -0.14] },
    { t: full, hip: -50, chest: -80, lean: -5, drop: 0.17, z: 0.02, fl: [0.03, 0.36], fr: [-0.05, -0.32], pr: [-40, 0] },
    { t, hip: -52, chest: -84, lean: -7, drop: 0.18 },
    { t: t + 0.06, hip: -50, chest: -86, lean: -3, drop: 0.15, z: 0.07 },
    { t: t + 0.26, hip: -48, chest: -80, lean: -2, drop: 0.14, z: 0.06 },
    { t: end, hip: -22, chest: -34, lean: 2, drop: 0.03, z: 0, fl: [0.02, 0.08], fr: [-0.02, -0.06], pr: [0, 0] },
  ];
  return {
    id, release: t, active: 0.08, left: 'own', nock: 0.07, hands: { r: 'fist', l: 'fist' }, body,
    keys: [
      { t: 0, r: [-0.08, -0.04, 0.32], d: [0.3, 0.9, 0.2], rf: [0.3, 0, 0.95], l: [0.12, -0.06, 0.44], ld: UP, lf: PALM, aim: 0.5 },
      { t: 0.12, r: [-0.01, 0.12, 0.42], d: [0.2, 0.95, 0.1], rf: [0.2, 0, 1], l: [0.05, 0.12, 0.62], ld: UP, lf: PALM, aim: 1 },
      { t: full, r: [-0.07, 0.2, 0.02], d: [0.15, 0.97, 0.05], rf: [0.15, 0, 1], l: [0.02, 0.165, 0.68], ld: UP, lf: PALM },
      { t, r: [-0.075, 0.205, -0.01], d: [0.15, 0.97, 0.05], rf: [0.15, 0, 1], l: [0.02, 0.17, 0.685], ld: UP, lf: PALM },
      { t: t + 0.05, r: [-0.2, 0.26, -0.24], d: [0.1, 0.9, 0.3], rf: [0.1, 0.3, 0.9], l: [0.02, 0.14, 0.69], ld: [-0.12, 1, 0.34], lf: PALM },
      { t: t + 0.26, r: [-0.24, 0.22, -0.24], d: [0.1, 0.9, 0.3], rf: [0.1, 0.2, 0.9], l: [0.03, 0.11, 0.68], ld: [-0.12, 1, 0.2], lf: PALM, aim: 0.6 },
      { t: end, ...EASE_R, ...EASE_L, aim: 0 },
    ],
  };
}

export const BOW_SWINGS = {
  longshot: drawn('longshot', BOW.longshot.tell, 1.1),
  // The same draw, and all the wind there is behind it.
  horizon: drawn('horizon', BOW.horizon.tell, 1.95),
  // Low and wide, the arrows spread between the fingers.
  fivefold: {
    id: 'fivefold', release: BOW.fivefold.tell, active: 0.08, left: 'own', nock: 0.04, hands: { r: 'fist', l: 'fist' },
    body: [
      { t: 0, hip: -10, chest: -20, lean: 8, drop: 0.08 },
      { t: 0.09, hip: -34, chest: -54, lean: 10, drop: 0.24, fl: [0.06, 0.3, 0.06], fr: [-0.1, -0.24] },
      { t: 0.2, hip: -44, chest: -74, lean: 6, drop: 0.3, z: 0.03, fl: [0.07, 0.4], fr: [-0.12, -0.34], pr: [-34, 0] },
      { t: 0.26, hip: -44, chest: -76, lean: 5, drop: 0.3 },
      { t: 0.34, hip: -38, chest: -66, lean: 9, drop: 0.28, z: 0.07 },
      { t: 0.5, hip: -36, chest: -62, lean: 8, drop: 0.24 },
      { t: 0.84, hip: -20, chest: -32, lean: 3, drop: 0.04, z: 0, fl: [0.02, 0.08], fr: [-0.02, -0.06], pr: [0, 0] },
    ],
    keys: [
      { t: 0, r: [-0.08, -0.06, 0.34], d: [0.3, 0.9, 0.2], rf: [0.3, 0, 0.95], l: [0.12, -0.06, 0.44], ld: UP, lf: PALM, aim: 0.5 },
      { t: 0.09, r: [-0.01, 0.06, 0.4], d: [0.2, 0.95, 0.1], rf: [0.2, 0, 1], l: [0.05, 0.08, 0.62], ld: UP, lf: PALM, aim: 1 },
      { t: 0.2, r: [-0.09, 0.12, 0.02], d: [0.15, 0.97, 0.05], rf: [0.15, 0, 1], l: [0.02, 0.1, 0.675], ld: UP, lf: PALM },
      { t: 0.26, r: [-0.09, 0.12, 0.01], d: [0.15, 0.97, 0.05], rf: [0.15, 0, 1], l: [0.02, 0.1, 0.68], ld: UP, lf: PALM },
      { t: 0.31, r: [-0.36, 0.14, -0.12], d: [0.1, 0.9, 0.3], rf: [-0.6, 0.2, 0.7], l: [0.04, 0.08, 0.68], ld: [-0.12, 1, 0.3], lf: PALM },
      { t: 0.5, r: [-0.38, 0.1, -0.1], d: [0.1, 0.9, 0.3], rf: [-0.6, 0.1, 0.7], l: [0.05, 0.06, 0.67], ld: [-0.12, 1, 0.16], lf: PALM, aim: 0.6 },
      { t: 0.84, ...EASE_R, ...EASE_L, aim: 0 },
    ],
  },
  // Leaning back, the bow at the sky.
  arrowfall: {
    id: 'arrowfall', release: BOW.arrowfall.tell, active: 0.08, left: 'own', nock: 0.05, hands: { r: 'fist', l: 'fist' },
    body: [
      { t: 0, hip: -14, chest: -22, lean: 6, drop: 0.06 },
      { t: 0.12, hip: -32, chest: -52, lean: -4, drop: 0.12, fl: [0.03, 0.2, 0.05], fr: [-0.04, -0.18] },
      { t: 0.28, hip: -42, chest: -72, lean: -20, drop: 0.16, z: -0.02, fl: [0.03, 0.26], fr: [-0.05, -0.32], pr: [-34, 0] },
      { t: 0.36, hip: -42, chest: -74, lean: -22, drop: 0.16 },
      { t: 0.44, hip: -40, chest: -72, lean: -15, drop: 0.12 },
      { t: 0.62, hip: -38, chest: -66, lean: -12, drop: 0.1 },
      { t: 0.98, hip: -20, chest: -32, lean: 2, drop: 0.03, z: 0, fl: [0.02, 0.08], fr: [-0.02, -0.06], pr: [0, 0] },
    ],
    keys: [
      { t: 0, r: [-0.08, -0.04, 0.32], d: [0.3, 0.9, 0.2], rf: [0.3, 0, 0.95], l: [0.12, 0, 0.44], ld: UP, lf: PALM, aim: 0 },
      { t: 0.12, r: [-0.03, 0.2, 0.34], d: [0.2, 0.8, -0.4], rf: [0.2, 0.5, 0.8], l: [0.04, 0.38, 0.52], ld: [-0.12, 0.8, -0.5], lf: [0.6, 0.45, 0.65] },
      { t: 0.28, r: [-0.09, 0.12, 0.05], d: [0.15, 0.6, -0.75], rf: [0.15, 0.75, 0.6], l: [0.02, 0.6, 0.42], ld: [-0.12, 0.6, -0.78], lf: [0.55, 0.65, 0.5] },
      { t: 0.36, r: [-0.09, 0.11, 0.03], d: [0.15, 0.6, -0.75], rf: [0.15, 0.75, 0.6], l: [0.02, 0.61, 0.42], ld: [-0.12, 0.6, -0.78], lf: [0.55, 0.65, 0.5] },
      { t: 0.41, r: [-0.24, 0.0, -0.14], d: [0.1, 0.7, -0.5], rf: [0.1, 0.8, 0.5], l: [0.02, 0.6, 0.43], ld: [-0.12, 0.8, -0.58], lf: [0.55, 0.65, 0.5] },
      { t: 0.62, r: [-0.28, -0.04, -0.08], d: [0.1, 0.8, -0.2], rf: [0.1, 0.6, 0.7], l: [0.04, 0.54, 0.46], ld: [-0.12, 0.85, -0.45], lf: [0.55, 0.55, 0.6] },
      { t: 0.98, ...EASE_R, ...EASE_L },
    ],
  },
  // Off the front foot and back; drawn on the way up, loosed downward at the top.
  partingshot: {
    id: 'partingshot', release: BOW.partingshot.looses, active: 0.08, left: 'own', nock: 0.02, hands: { r: 'fist', l: 'fist' },
    body: [
      { t: 0, hip: -10, chest: -20, lean: 14, drop: 0.16, fl: [0.03, 0.2], fr: [-0.04, -0.16] },
      { t: 0.12, hip: -34, chest: -62, lean: 6, drop: 0.02, fl: [0.03, 0.28], fr: [-0.05, -0.1] },
      { t: 0.2, hip: -40, chest: -74, lean: 10, drop: 0.0 },
      { t: 0.28, hip: -38, chest: -70, lean: 14, drop: 0.04 },
      { t: 0.44, hip: -30, chest: -50, lean: 22, drop: 0.28, z: 0.04, fl: [0.05, 0.38], fr: [-0.07, -0.3], pr: [-20, 20] },
      { t: 0.74, hip: -18, chest: -28, lean: 4, drop: 0.05, z: 0, fl: [0.02, 0.1], fr: [-0.02, -0.06], pr: [0, 0] },
    ],
    keys: [
      { t: 0, r: [-0.06, -0.02, 0.38], d: [0.3, 0.9, 0.2], rf: [0.3, 0, 0.95], l: [0.1, 0, 0.56], ld: UP, lf: PALM, aim: 0 },
      { t: 0.12, r: [-0.07, 0.22, 0.1], d: [0.15, 0.95, 0.2], rf: [0.15, -0.3, 0.9], l: [0.02, -0.02, 0.66], ld: [-0.12, 0.93, 0.34], lf: [0.6, -0.3, 0.74] },
      { t: 0.2, r: [-0.07, 0.24, 0.05], d: [0.15, 0.92, 0.3], rf: [0.15, -0.35, 0.9], l: [0.02, -0.08, 0.66], ld: [-0.12, 0.9, 0.42], lf: [0.58, -0.36, 0.73] },
      { t: 0.25, r: [-0.24, 0.3, -0.12], d: [0.1, 0.9, 0.3], rf: [0.1, 0.1, 0.95], l: [0.03, -0.08, 0.66], ld: [-0.12, 0.8, 0.6], lf: [0.58, -0.36, 0.73] },
      { t: 0.44, r: [-0.4, 0.02, 0.02], d: [0.1, 0.9, 0.4], rf: [-0.4, -0.2, 0.85], l: [0.16, -0.08, 0.5], ld: [-0.12, 0.9, 0.4], lf: PALM },
      { t: 0.74, ...EASE_R, ...EASE_L },
    ],
  },
  // The open hand reached out over the field, closed, and drawn home past the shoulder.
  homeward: {
    id: 'homeward', release: BOW.homeward.tell, active: 0.3, left: 'own', hands: { r: 'open', l: 'fist' },
    body: [
      { t: 0, hip: -6, chest: -8, lean: 2, drop: 0.03 },
      { t: 0.14, hip: 12, chest: 24, lean: 12, drop: 0.08, fr: [-0.04, 0.24, 0.05], fl: [0.03, -0.1] },
      { t: 0.24, hip: 13, chest: 26, lean: 13, drop: 0.09 },
      { t: 0.36, hip: -20, chest: -44, lean: -5, drop: 0.12, z: -0.05, fr: [-0.04, 0.16], pr: [-20, 0] },
      { t: 0.62, hip: -24, chest: -50, lean: -6, drop: 0.12 },
      { t: 0.96, hip: -12, chest: -18, lean: 1, drop: 0.03, z: 0, fr: [-0.02, 0.02], fl: [0.02, 0.02], pr: [0, 0] },
    ],
    keys: [
      { t: 0, r: [-0.2, -0.1, 0.3], d: [0.7, 0.6, 0.2], rf: [0.1, 0.3, 0.95], l: [0.24, -0.16, 0.26], ld: [-0.1, 0.95, 0.3], lf: PALM, aim: 0 },
      { t: 0.14, r: [-0.14, 0.22, 0.6], d: [0.9, 0.4, 0], rf: [0, 0.3, 0.95], l: [0.34, -0.2, 0.06], ld: [0.1, 0.8, -0.5] },
      { t: 0.24, r: [-0.12, 0.24, 0.62], d: [0.9, 0.4, 0], rf: [0, 0.35, 0.93], l: [0.35, -0.2, 0.04], ld: [0.1, 0.8, -0.55] },
      { t: 0.36, r: [-0.26, 0.3, -0.06], d: [0.5, 0.2, 0.8], rf: [0.5, 0.8, 0.1], l: [0.18, 0.0, 0.5], ld: [-0.2, 0.95, 0.1] },
      { t: 0.62, r: [-0.28, 0.32, -0.1], d: [0.5, 0.2, 0.8], rf: [0.5, 0.8, 0.0], l: [0.16, 0.02, 0.52], ld: [-0.2, 0.95, 0.1] },
      { t: 0.96, ...EASE_R, ...EASE_L },
    ],
  },
  // The bow lifted into the wind; it turns round whoever holds it up.
  tailwind: {
    id: 'tailwind', release: 0.3, active: 0.1, left: 'own', hands: { r: 'open', l: 'fist' },
    body: [
      { t: 0, hip: -6, chest: -8, lean: 4, drop: 0.05 },
      { t: 0.16, hip: -10, chest: -16, lean: 10, drop: 0.13 },
      { t: 0.32, hip: 6, chest: 12, lean: -9, drop: 0.0, fr: [-0.04, 0.12, 0.04] },
      { t: 0.5, hip: 6, chest: 12, lean: -10, drop: 0.0 },
      { t: 0.82, hip: -8, chest: -12, lean: 2, drop: 0.03, fr: [-0.02, 0.02] },
    ],
    keys: [
      { t: 0, r: [-0.24, -0.2, 0.24], d: [0.4, 0.6, 0.6], rf: [0.2, -0.3, 0.9], l: [0.2, -0.16, 0.36], ld: [-0.1, 0.95, 0.3], lf: PALM, aim: 0 },
      { t: 0.16, r: [-0.2, -0.28, 0.2], d: [0.4, 0.4, 0.8], rf: [0.4, -0.7, 0.5], l: [0.12, -0.2, 0.42], ld: [-0.4, 0.8, 0.4] },
      { t: 0.32, r: [-0.42, 0.06, 0.12], d: [0.1, 0.8, 0.5], rf: [-0.8, 0.4, 0.4], l: [0.16, 0.58, 0.26], ld: [-0.35, 0.94, 0], lf: [0.4, 0.75, 0.5] },
      { t: 0.5, r: [-0.44, 0.08, 0.08], d: [0.1, 0.8, 0.5], rf: [-0.8, 0.45, 0.3], l: [0.16, 0.6, 0.24], ld: [-0.35, 0.94, 0], lf: [0.4, 0.75, 0.5] },
      { t: 0.82, ...EASE_R, ...EASE_L },
    ],
  },
  // #97 for a stave: struck across the way of the blow with both arms behind it.
  bow_parry: {
    id: 'bow_parry', release: 0.04, active: 0.18, left: 'own', hands: { r: 'open', l: 'fist' },
    body: [
      { t: 0, hip: -14, chest: -22, lean: 2, drop: 0.06 },
      { t: 0.05, hip: 4, chest: 14, lean: 6, drop: 0.13, fl: [0.04, 0.2], fr: [-0.05, -0.16] },
      { t: 0.22, hip: 6, chest: 18, lean: 7, drop: 0.14 },
      { t: 0.42, hip: -8, chest: -12, lean: 2, drop: 0.04, fl: [0.02, 0.06], fr: [-0.02, -0.04] },
    ],
    keys: [
      { t: 0, r: [-0.16, -0.06, 0.3], d: [0.6, 0.7, 0.2], rf: [0.2, 0.4, 0.9], l: [0.26, 0.02, 0.38], ld: [0.2, 0.96, 0.1], lf: PALM, aim: 0 },
      { t: 0.05, r: [-0.16, 0.2, 0.4], d: [0.7, 0.6, 0.3], rf: [0.3, 0.7, 0.6], l: [0.06, 0.1, 0.56], ld: [-0.62, 0.78, 0.06] },
      { t: 0.22, r: [-0.17, 0.2, 0.41], d: [0.7, 0.6, 0.3], rf: [0.3, 0.7, 0.6], l: [0.04, 0.11, 0.57], ld: [-0.66, 0.75, 0.06] },
      { t: 0.42, ...EASE_R, ...EASE_L },
    ],
  },
  // It met nothing: the bow carried wide, the chest bare.
  bow_parry_open: {
    id: 'bow_parry_open', release: 0.06, active: 0.3, left: 'own', hands: { r: 'open', l: 'fist' },
    body: [
      { t: 0, hip: 6, chest: 18, lean: 6, drop: 0.12 },
      { t: 0.12, hip: 16, chest: 44, lean: -4, side: -4, drop: 0.08, fr: [-0.05, -0.18] },
      { t: 0.38, hip: 16, chest: 42, lean: -4, side: -4, drop: 0.08 },
      { t: 0.66, hip: -6, chest: -8, lean: 2, side: 0, drop: 0.03, fr: [-0.02, -0.02] },
    ],
    keys: [
      { t: 0, r: [-0.18, 0.16, 0.38], d: [0.7, 0.6, 0.3], rf: [0.3, 0.6, 0.7], l: [0.08, 0.08, 0.55], ld: [-0.62, 0.78, 0.06], lf: PALM, aim: 0 },
      { t: 0.12, r: [-0.42, 0.0, 0.16], d: [0.2, 0.8, 0.5], rf: [-0.6, 0, 0.8], l: [0.48, 0.02, 0.14], ld: [0.3, 0.9, -0.3] },
      { t: 0.38, r: [-0.42, -0.04, 0.14], d: [0.2, 0.8, 0.5], rf: [-0.6, 0, 0.8], l: [0.48, -0.04, 0.14], ld: [0.3, 0.9, -0.25] },
      { t: 0.66, ...EASE_R, ...EASE_L },
    ],
  },
} satisfies Record<string, SwingSpec>;
