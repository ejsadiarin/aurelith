import { AT, pose, type Key, type Move, type Pose, type PoseSpec } from './pose';

/**
 * How the Faceless Blade stands, walks and cuts (#161). A man's size, metres.
 * It is still, then it is somewhere else: every blow is gathered in plain
 * sight, goes in a tenth of a second, and is held long enough to answer.
 * `fingers` is where the scabbard's mouth looks, `palm` where its edge does.
 */

/** Low and wide, the long sword trailing at its right, the empty scabbard before it. */
export const STANCE: Pose = pose({
  hip: [0, -0.15, 0], hipTurn: [0.03, 0.22, 0], chest: [0.08, -0.02, 0.02], head: [0.02, -0.2, 0],
  handR: [-0.45, 0.86, 0.06], blade: [-0.82, -0.32, -0.3], edge: [0, -1, 0.1], elbowR: [-0.8, 0.1, -0.7],
  handL: [0.47, 0.98, 0.27], fingers: [-0.74, 0.55, -0.3], palm: [0, -1, 0.2], elbowL: [0.9, 0.1, -0.5],
  footR: [-0.33, 0, -0.24, -0.62, 0], footL: [0.27, 0, 0.26, 0.28, 0], fury: 0,
});
const P = (spec: PoseSpec, from: Pose = STANCE): Pose => pose(spec, from);
const move = (hit: number, length: number, keys: Array<[number, Pose]>, more: Partial<Move> = {}): Move => ({ hit, length, keys: keys.map(([t, p]): Key => ({ t, pose: p })), flow: 0.25, loose: 0.45, ...more });

/* ---- the cuts ------------------------------------------------------------------------- */

const LOW_BACK = P({
  hip: [-0.08, -0.3, -0.1], hipTurn: [0.12, -0.5, 0.03], chest: [0.24, -0.5, 0.08], head: [-0.16, 0.9, 0],
  handR: [-0.46, 0.86, -0.2], blade: [-0.42, -0.28, -0.86], edge: [-0.3, -0.9, 0.3], elbowR: [-0.6, 0.4, -0.7],
  handL: [0.2, 1.12, 0.42], fingers: [-0.9, 0.35, 0.1], palm: [0, -1, 0],
  footR: [-0.36, 0, -0.34, -0.8, 0], footL: [0.24, 0, 0.3, 0.1, 0], fury: 0.5,
});
const RISING = P({
  hip: [0.02, -0.26, 0.2], hipTurn: [0.12, 0.05, 0], chest: [0.14, 0.05, 0], head: [-0.12, -0.05, 0],
  handR: [-0.1, 1.08, 0.5], blade: [-0.06, -0.02, 1], edge: [0.6, 0.8, 0.05], elbowR: [-1, -0.2, 0],
  handL: [0.5, 1.05, -0.02], fingers: [-0.5, 0.6, 0.5], footR: [-0.32, 0.02, -0.3, -0.5, 0.35], footL: [0.22, 0, 0.62, 0.12, 0], fury: 1,
});
const RISEN = P({
  hip: [0.08, -0.1, 0.24], hipTurn: [-0.02, 0.45, 0], chest: [-0.12, 0.45, -0.1], head: [0.06, -0.72, 0],
  handR: [0.2, 1.72, 0.26], blade: [0.5, 0.8, -0.32], edge: [-0.25, -0.2, -0.95], elbowR: [-0.6, 0.2, 0.8],
  handL: [0.44, 1.0, -0.22], fingers: [-0.35, 0.6, 0.65], footR: [-0.3, 0.03, -0.22, -0.3, 0.5], footL: [0.22, 0, 0.62, 0.15, 0], fury: 0.6,
});
const HIGH = P({
  hip: [-0.02, -0.06, 0.02], hipTurn: [-0.05, -0.18, 0], chest: [-0.2, -0.25, 0.05], head: [0.12, 0.4, 0],
  handR: [-0.2, 1.93, -0.02], blade: [-0.06, 0.45, -0.89], edge: [0, 0.89, 0.45], elbowR: [-0.8, 0.2, 0.6],
  handL: [0.42, 1.2, 0.34], fingers: [-0.7, 0.6, -0.1], footR: [-0.3, 0, -0.28, -0.5, 0], footL: [0.22, 0, 0.3, 0.1, 0], fury: 0.7,
});
const OVER = P({
  hip: [0, -0.16, 0.18], hipTurn: [0.08, 0.05, 0], chest: [0.12, 0, 0], head: [-0.08, 0, 0],
  handR: [-0.12, 1.66, 0.46], blade: [0, 0.6, 0.8], edge: [0, -0.8, 0.6], elbowR: [-0.9, 0.3, 0.2],
  handL: [0.48, 1.0, 0.0], fingers: [-0.45, 0.7, 0.4], footR: [-0.3, 0, -0.34, -0.45, 0.3], footL: [0.22, 0.05, 0.6, 0.1, 0], fury: 1,
});
const FELLED = P({
  hip: [0.02, -0.4, 0.24], hipTurn: [0.2, 0.15, 0], chest: [0.42, 0.12, 0], head: [-0.42, -0.2, 0],
  handR: [-0.08, 0.8, 0.56], blade: [0.03, -0.32, 0.95], edge: [0, -0.95, -0.32], elbowR: [-0.9, 0.4, 0],
  handL: [0.52, 0.92, -0.2], fingers: [-0.3, 0.5, 0.75], footR: [-0.3, 0.02, -0.5, -0.4, 0.6], footL: [0.24, 0, 0.7, 0.1, 0], fury: 0.6,
});
const LEVEL_BACK = P({
  hip: [-0.1, -0.28, -0.06], hipTurn: [0.08, -0.6, 0.04], chest: [0.16, -0.7, 0.08], head: [-0.12, 1.15, 0],
  handR: [-0.52, 1.16, -0.16], blade: [-0.4, 0.06, -0.9], edge: [-0.9, 0, 0.4], elbowR: [-0.7, 0.3, -0.6],
  handL: [0.12, 1.2, 0.42], fingers: [-0.95, 0.2, 0.1], palm: [0, -1, 0], footR: [-0.4, 0, -0.3, -0.9, 0], footL: [0.26, 0, 0.3, 0.05, 0], fury: 0.55,
});
const LEVEL = P({
  hip: [0.03, -0.34, 0.2], hipTurn: [0.12, 0, 0], chest: [0.24, 0, 0], head: [-0.2, 0, 0],
  handR: [-0.08, 1.08, 0.55], blade: [-0.05, 0.0, 1], edge: [1, 0.05, 0.05], elbowR: [-1, 0.1, 0],
  handL: [0.52, 1.06, -0.05], fingers: [-0.4, 0.45, 0.7], footR: [-0.36, 0, -0.32, -0.6, 0.35], footL: [0.26, 0, 0.62, 0.1, 0], fury: 1,
});
const LEVEL_END = P({
  hip: [0.1, -0.32, 0.2], hipTurn: [0.08, 0.6, -0.03], chest: [0.16, 0.62, -0.08], head: [-0.12, -1.05, 0],
  handR: [0.4, 1.18, 0.24], blade: [0.86, 0.1, -0.5], edge: [-0.5, 0.05, -0.86], elbowR: [-0.3, 0.2, 1],
  handL: [0.42, 0.94, -0.3], fingers: [-0.15, 0.4, 0.9], footR: [-0.34, 0.02, -0.24, -0.2, 0.55], footL: [0.28, 0, 0.62, 0.3, 0], fury: 0.6,
});
const BACK_THROUGH = P({
  hip: [-0.02, -0.3, 0.26], hipTurn: [0.1, -0.05, 0], chest: [0.2, -0.1, 0], head: [-0.16, 0.1, 0],
  handR: [-0.12, 1.24, 0.55], blade: [0.05, 0.06, 1], edge: [-1, 0, 0.05], elbowR: [-1, 0.3, 0],
  handL: [0.44, 1.0, 0.1], fingers: [-0.6, 0.45, 0.5], footR: [-0.28, 0, 0.5, -0.2, 0], footL: [0.28, 0, -0.1, 0.4, 0.3], fury: 1,
});
const BACK_END = P({
  hip: [-0.1, -0.2, 0.2], hipTurn: [0.02, -0.5, 0], chest: [0.02, -0.55, 0.1], head: [-0.02, 0.95, 0],
  handR: [-0.66, 1.42, 0.0], blade: [-0.85, 0.32, -0.4], edge: [0.4, 0.05, -0.9], elbowR: [-0.5, -0.2, -0.8],
  handL: [0.3, 1.08, 0.36], fingers: [-0.8, 0.45, 0.1], footR: [-0.3, 0, 0.48, -0.5, 0], footL: [0.28, 0.02, -0.16, 0.3, 0.5], fury: 0.5,
});
/* ---- the point ------------------------------------------------------------------------ */
const POINTED = P({
  hip: [-0.06, -0.3, -0.18], hipTurn: [0.05, -0.75, 0], chest: [0.1, -0.5, 0.04], head: [-0.06, 1.15, 0],
  handR: [-0.34, 1.32, -0.2], blade: [0.1, -0.02, 1], edge: [0.1, 1, 0], elbowR: [-0.7, 0.5, -0.6],
  handL: [0.1, 1.3, 0.48], fingers: [-0.98, 0.1, 0.1], palm: [0, -1, 0], footR: [-0.34, 0, -0.42, -1.1, 0], footL: [0.18, 0, 0.32, 0.02, 0], fury: 0.7,
});
const THROUGH = P({
  hip: [0.04, -0.36, 0.34], hipTurn: [0.14, 0.45, 0], chest: [0.3, 0.45, 0], head: [-0.3, -0.8, 0],
  handR: [-0.02, 1.2, 0.72], blade: [0.02, -0.03, 1], edge: [0.1, 1, 0], elbowR: [-1, 0, 0],
  handL: [0.42, 1.0, -0.38], fingers: [-0.1, 0.4, 0.9], footR: [-0.26, 0.02, -0.55, -0.4, 0.6], footL: [0.2, 0, 0.78, 0.05, 0], fury: 1.2,
});
/* ---- the sheathed sword --------------------------------------------------------------- */
const SHEATHED: PoseSpec = { sheathe: 1, depth: 1, handR: [0.02, 0.92, 0.38], blade: [0.3, -0.1, -0.95], edge: [0, 1, -0.1], elbowR: [-0.9, 0.1, 0.1], handL: [0.17, 0.89, 0.14], fingers: [-0.3, 0.1, 0.95], palm: [0, 1, -0.1], elbowL: [0.7, 0.1, -0.9] };
const COILED = P({
  ...SHEATHED, hip: [0.02, -0.34, -0.08], hipTurn: [0.18, 0.3, 0], chest: [0.42, 0.28, 0], head: [0.02, -0.52, 0],
  handL: [0.2, 0.78, 0.1], handR: [0.04, 0.82, 0.34], footR: [-0.2, 0, 0.36, -0.12, 0], footL: [0.26, 0, -0.42, 0.75, 0.25], fury: 0.2,
});
const DRAWING = P({
  sheathe: 0, depth: 0, hip: [0, -0.4, 0.26], hipTurn: [0.14, -0.1, 0], chest: [0.3, -0.15, 0], head: [-0.28, 0.2, 0],
  handR: [-0.1, 1.12, 0.56], blade: [0.2, 0.02, 1], edge: [-1, 0, 0.2], elbowR: [-1, 0.2, 0.1],
  handL: [0.36, 0.92, -0.22], fingers: [-0.1, 0.2, 0.97], palm: [0, 1, -0.2], footR: [-0.2, 0, 0.72, -0.1, 0], footL: [0.26, 0.02, -0.62, 0.6, 0.6], fury: 1.4,
});
const DRAWN = P({
  hip: [-0.06, -0.42, 0.24], hipTurn: [0.1, -0.5, 0], chest: [0.2, -0.6, 0.06], head: [0.1, 0.35, 0],
  handR: [-0.68, 1.24, 0.12], blade: [-0.96, 0.16, -0.2], edge: [0.2, 0, -0.98], elbowR: [-0.6, -0.3, -0.7],
  handL: [0.36, 0.9, -0.24], fingers: [-0.1, 0.25, 0.96], palm: [0, 1, -0.2], footR: [-0.24, 0, 0.72, -0.3, 0], footL: [0.26, 0.02, -0.66, 0.5, 0.6], fury: 0.7,
});
// Out of the scabbard: the blade lies level to its left, and only then goes across.
const LEAVES = P({
  hip: [0, -0.4, 0.16], hipTurn: [0.14, 0.15, 0], handR: [0.2, 1.06, 0.46], blade: [0.94, 0.03, -0.12], edge: [0.12, 0, 0.98], elbowR: [-0.8, 0.1, 0.5],
}, DRAWING);

/* ---- the scabbard, the guard, the blows it takes --------------------------------------- */
const BUTT_BACK = P({
  hip: [0.06, -0.24, -0.06], hipTurn: [0.04, 0.55, 0], chest: [0.1, 0.5, 0], head: [-0.05, -0.95, 0],
  handL: [0.4, 1.2, -0.2], fingers: [0.05, 0.05, -1], palm: [0, -1, 0], elbowL: [0.6, 0.4, -0.7], fury: 0.3,
});
const BUTT = P({
  hip: [-0.02, -0.26, 0.26], hipTurn: [0.1, -0.35, 0], chest: [0.2, -0.4, 0], head: [-0.16, 0.7, 0],
  handL: [0.1, 1.28, 0.62], fingers: [0.02, 0.02, -1], palm: [0, -1, 0], elbowL: [0.9, -0.2, 0.1],
  handR: [-0.56, 0.96, -0.2], blade: [-0.6, -0.3, -0.75], footL: [0.2, 0, 0.62, 0.05, 0], footR: [-0.3, 0.02, -0.34, -0.6, 0.4], fury: 0.5,
});
const GUARDED = P({
  hip: [0, -0.24, -0.06], hipTurn: [0.02, -0.2, 0], chest: [0.06, -0.2, 0], head: [-0.02, 0.35, 0],
  handR: [-0.24, 1.16, 0.46], blade: [0.5, 0.82, 0.3], edge: [0.2, -0.45, 0.87], elbowR: [-0.8, -0.3, -0.2],
  handL: [0.36, 1.14, 0.32], fingers: [-0.55, 0.8, 0.1], fury: 0.8,
});
const REEL = P({
  hip: [-0.04, -0.16, -0.3], hipTurn: [-0.18, -0.4, 0.04], chest: [-0.34, -0.35, 0.1], head: [0.28, 0.5, 0.06],
  handR: [-0.62, 1.6, -0.12], blade: [-0.55, 0.62, -0.55], edge: [0.5, -0.4, 0.75], elbowR: [-0.7, -0.4, -0.5],
  handL: [0.58, 1.22, 0.1], fingers: [-0.7, 0.6, -0.35], footR: [-0.3, 0, -0.62, -0.7, 0], footL: [0.26, 0.04, 0.1, 0.3, -0.25], fury: 0,
});
const KNELT = P({
  hip: [0, -0.52, -0.05], hipTurn: [0.14, 0.05, 0], chest: [0.42, 0.05, 0.08], head: [0.3, 0, 0.08],
  handR: [-0.34, 0.78, 0.36], blade: [-0.72, -0.42, 0.45], edge: [0, -0.9, -0.4], elbowR: [-0.9, 0.3, -0.3],
  handL: [0.34, 0.62, 0.36], fingers: [-0.55, 0.42, -0.72], footR: [-0.16, 0.04, -0.52, -0.2, 1.05], footL: [0.18, 0, 0.3, 0.15, 0], fury: 0,
});
/* ---- it is found, and it is left --------------------------------------------------------- */
const WAITS = P({
  ...SHEATHED, hip: [0, -0.03, 0], hipTurn: [0, 0, 0], chest: [0.05, 0, 0], head: [0.32, 0, 0],
  handL: [0.22, 1.0, 0.1], fingers: [-0.12, 0.42, 0.9], palm: [0, 0.9, -0.42], handR: [-0.29, 0.93, 0.07], sheathe: 1,
  footR: [-0.12, 0, -0.02, -0.15, 0], footL: [0.12, 0, 0.04, 0.15, 0],
});
const LOOKS = P({ head: [-0.04, 0, 0], chest: [0, 0, 0] }, WAITS);
const SETTLES = P({ hip: [0, -0.2, 0], chest: [0.16, 0.18, 0], hipTurn: [0.05, 0.2, 0], head: [-0.1, -0.3, 0], footR: [-0.26, 0, -0.18, -0.5, 0], footL: [0.2, 0, 0.2, 0.2, 0], handL: [0.2, 0.96, 0.14], fingers: [-0.3, 0.2, 0.93], palm: [0, 1, -0.2], fury: 0.3 }, WAITS);
const SHOWS = P({
  hip: [0, -0.18, 0.04], hipTurn: [0, -0.15, 0], chest: [-0.06, -0.2, 0.04], head: [0, 0.3, 0],
  handR: [-0.5, 1.5, 0.32], blade: [-0.3, 0.93, 0.2], edge: [0.2, -0.2, 0.95], elbowR: [-0.8, -0.4, -0.3], handL: [0.4, 0.94, 0.05], fingers: [-0.4, 0.4, 0.8], palm: [0, 1, -0.4], fury: 1.2,
});

export const BLADE_MOVES = {
  /** Up from the ground behind it, across, to its left shoulder. */
  rising: move(0.72, 1.5, [[0, STANCE], [0.42, LOW_BACK], [0.62, P({ hip: [-0.1, -0.33, -0.13] }, LOW_BACK)], [0.72, RISING], [0.8, RISEN], [1.05, P({ hip: [0.08, -0.12, 0.2] }, RISEN)], [1.5, STANCE]], { cut: [0.64, 0.86], travel: [[0.6, 0], [0.8, 1.7]] }),
  /** From over its shoulder to the ground: on its own, or out of `rising`. */
  falling: move(0.7, 1.7, [[0, STANCE], [0.4, HIGH], [0.58, P({ hip: [-0.02, -0.03, -0.03], chest: [-0.25, -0.28, 0.05] }, HIGH)], [0.655, OVER], [0.71, FELLED], [1.1, P({ hip: [0.02, -0.42, 0.24] }, FELLED)], [1.7, STANCE]], { cut: [0.6, 0.78], travel: [[0.56, 0], [0.74, 1.5]] }),
  /** Across at the waist, right to left. */
  level: move(0.68, 1.45, [[0, STANCE], [0.38, LEVEL_BACK], [0.58, P({ hip: [-0.12, -0.31, -0.09], chest: [0.16, -0.78, 0.08] }, LEVEL_BACK)], [0.68, LEVEL], [0.76, LEVEL_END], [1.0, P({ hip: [0.1, -0.3, 0.18] }, LEVEL_END)], [1.45, STANCE]], { cut: [0.6, 0.82], travel: [[0.56, 0], [0.76, 1.5]] }),
  /** And back, stepping through: only ever after `level`. */
  back: move(0.46, 1.3, [[0, LEVEL_END], [0.26, P({ chest: [0.18, 0.72, -0.08], hip: [0.12, -0.36, 0.14] }, LEVEL_END)], [0.46, BACK_THROUGH], [0.54, BACK_END], [0.8, P({ hip: [-0.1, -0.22, 0.18] }, BACK_END)], [1.3, STANCE]], { cut: [0.38, 0.6], travel: [[0.34, 0], [0.54, 1.6]] }),
  /** The point: it lies along its eye, then it is through you. */
  thrust: move(0.86, 1.75, [[0, STANCE], [0.42, POINTED], [0.76, P({ hip: [-0.07, -0.34, -0.24], fury: 1.2 }, POINTED)], [0.86, THROUGH], [1.2, P({ hip: [0.04, -0.38, 0.32] }, THROUGH)], [1.75, STANCE]], { cut: [0.78, 0.9], travel: [[0.76, 0], [0.9, 4.2]] }),
  /** The sword goes home; it is still; it has passed. */
  iai: move(1.62, 3.0, [[0, STANCE], [0.3, P({ sheathe: 1, depth: 0.55, handL: [0.24, 0.98, 0.2] }, COILED)], [0.5, COILED], [1.2, P({ hip: [0.02, -0.38, -0.12], chest: [0.46, 0.32, 0] }, COILED)], [1.5, P({ hip: [0.02, -0.4, -0.13], chest: [0.48, 0.34, 0], depth: 0.97, fury: 1 }, COILED)], [1.535, P({ hip: [0.02, -0.4, 0.04], depth: 0.45, fury: 1.4, handL: [0.24, 0.84, 0.0], footR: [-0.2, 0, 0.55, -0.12, 0] }, COILED)], [1.57, LEAVES], [1.62, DRAWING], [1.7, DRAWN], [2.35, P({ hip: [-0.06, -0.4, 0.2] }, DRAWN)], [3.0, STANCE]], { cut: [1.565, 1.78], travel: [[1.52, 0], [1.72, 9]], strain: [[0, 0.1], [0.5, 0], [1.5, 0], [1.6, 0.4]] }),
  /** Too near: the end of the scabbard. */
  butt: move(0.42, 0.95, [[0, STANCE], [0.28, BUTT_BACK], [0.42, BUTT], [0.55, BUTT], [0.95, STANCE]], { travel: [[0.3, 0], [0.44, 0.7]] }),
  /** Once round, low, on one foot: the water goes with it. */
  wheel: move(0.86, 1.9, [[0, STANCE], [0.5, LEVEL_BACK], [0.7, P({ hip: [-0.1, -0.44, -0.06] }, LEVEL_BACK)], [0.84, P({ hip: [0, -0.46, 0.04], handR: [-0.62, 1.0, 0.24], blade: [-0.98, -0.05, 0.2], edge: [0.2, 0, 0.98] }, LEVEL)], [1.12, P({ hip: [0, -0.42, 0.04], handR: [-0.62, 1.05, 0.2], blade: [-0.98, 0.02, 0.15], edge: [0.2, 0, 0.98] }, LEVEL)], [1.4, P({ hip: [0, -0.3, 0] }, LEVEL_END)], [1.9, STANCE]], { cut: [0.72, 1.24], turn: [[0.7, 0], [1.24, Math.PI * 2]] }),
  /** Steel on steel, and an answer after. */
  guard: move(0, 0.75, [[0, STANCE], [0.09, GUARDED], [0.32, P({ hip: [0, -0.26, -0.12] }, GUARDED)], [0.75, STANCE]]),
  reel: move(0, 1.15, [[0, STANCE], [0.12, REEL], [0.42, P({ hip: [-0.04, -0.2, -0.34] }, REEL)], [1.15, STANCE]], { travel: [[0, 0], [0.4, -1.1]] }),
  broken: move(0, 3.0, [[0, STANCE], [0.14, REEL], [0.6, KNELT], [1.6, P({ hip: [0, -0.54, -0.05], chest: [0.48, 0.05, 0.08] }, KNELT)], [2.4, P({ hip: [0, -0.4, 0], chest: [0.32, 0, 0], head: [-0.1, 0, 0] }, KNELT)], [3.0, STANCE]], { travel: [[0, 0], [0.4, -0.9]] }),
  /** Met: it stands with its sword at rest, looks up, draws it whole and lets it sink into its stance. */
  greet: move(3.0, 5.2, [[0, WAITS], [1.0, P({ chest: [0.03, 0, 0] }, WAITS)], [1.7, LOOKS], [2.4, SETTLES], [2.8, P({ handR: [-0.05, 1.0, 0.42], hip: [0, -0.22, 0], depth: 0.94 }, SETTLES)], [2.9, P({ handR: [0.02, 1.1, 0.46], depth: 0.45, hip: [0, -0.2, 0.02] }, SETTLES)], [2.99, P({ sheathe: 0, handR: [-0.05, 1.32, 0.46], blade: [0.72, 0.62, 0.3], edge: [-0.4, 0.75, 0.3], hipTurn: [0, 0.05, 0] }, SHOWS)], [3.14, SHOWS], [3.9, P({ chest: [-0.05, -0.22, 0.04], hip: [0, -0.16, 0.04], fury: 0.5 }, SHOWS)], [5.2, STANCE]], { flow: 0.5, loose: 1.2, cut: [2.98, 3.24] }),
  /** It loses: the sword goes home by itself, once more, slowly; then the knees. */
  farewell: move(0, 5.6, [[0, STANCE], [0.14, REEL], [0.8, P({ hip: [0, -0.1, -0.05], head: [0.1, 0, 0] })], [1.5, P({ depth: 0.5, chest: [0.12, 0.1, 0], head: [0.3, 0.1, 0] }, WAITS)], [2.7, P({ head: [0.4, 0.05, 0] }, WAITS)], [3.4, P({ head: [0.1, 0, 0] }, WAITS)],
    [4.3, P({ hip: [0, -0.62, -0.12], chest: [0.34, 0, 0], head: [0.5, 0, 0], handL: [0.24, 0.5, 0.3], handR: [-0.24, 0.42, 0.28], sheathe: 1, footR: [-0.14, 0.04, -0.42, -0.1, 1.1], footL: [0.14, 0.04, -0.4, 0.1, 1.1] }, WAITS)],
    [5.6, P({ hip: [0, -0.66, -0.12], chest: [0.5, 0, 0], head: [0.62, 0, 0.05], handL: [0.24, 0.42, 0.3], handR: [-0.22, 0.4, 0.26], footR: [-0.14, 0.04, -0.42, -0.1, 1.1], footL: [0.14, 0.04, -0.4, 0.1, 1.1] }, WAITS)]], { flow: 0.4, loose: 1 }),
} satisfies Record<string, Move>;
export type BladeMove = keyof typeof BLADE_MOVES;

/* ---- on its feet ------------------------------------------------------------------------ */

export const BLADE_STRIDE = { walk: 0.95, charge: 2.7 } as const;
const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Which way it goes in its own space (unit): it circles as readily as it comes on. */
export interface Heading {
  x: number;
  z: number;
}

export function bladeGait(phase: number, go: number, haste: number, time: number, out: Pose, way: Heading): Pose {
  out.set(STANCE);
  const still = 1 - go * 0.7;
  const b = Math.sin(time * 1.1);
  out[AT.chest] -= 0.012 * b * still;
  out[AT.hip + 1] += 0.007 * b * still;
  out[AT.handR + 1] += 0.012 * Math.sin(time * 1.1 - 0.8) * still;
  out[AT.handL + 1] += 0.012 * Math.sin(time * 1.1 - 1.1) * still;
  // The point wanders, the hat does not.
  out[AT.blade + 2] += 0.05 * Math.sin(time * 0.6) * still;
  out[AT.hip] += 0.018 * Math.sin(time * 0.5) * still;
  if (go <= 0.001) return out;
  const stride = BLADE_STRIDE.walk + (BLADE_STRIDE.charge - BLADE_STRIDE.walk) * haste;
  const down = 0.62 - 0.24 * haste;
  // Running it stands narrow and looks along its way.
  for (const side of [0, 1] as const) {
    const at = side ? AT.footL : AT.footR;
    const p = (((phase + side * 0.5) % 1) + 1) % 1;
    let s: number;
    let lift = 0;
    let pitch = 0;
    if (p < down) {
      const u = p / down;
      s = stride * down * (0.5 - u);
      pitch = (0.35 + 0.6 * haste) * smooth(0.7, 1, u);
      lift = 0.06 * smooth(0.75, 1, u) * haste;
    } else {
      const u = (p - down) / (1 - down);
      s = stride * down * (-0.5 + smooth(0, 1, u));
      lift = (0.05 + 0.24 * haste) * Math.sin(Math.PI * u) + 0.06 * haste * (1 - u);
      pitch = (0.35 + 0.6 * haste) * (1 - smooth(0, 0.5, u));
    }
    const x = out[at] * (1 - 0.65 * haste);
    const z = out[at + 2] * (1 - haste * Math.abs(way.z));
    out[at] += (x + way.x * s - out[at]) * go;
    out[at + 1] += lift * go;
    out[at + 2] += (z + way.z * s - out[at + 2]) * go;
    out[at + 3] *= 1 - 0.7 * haste;
    out[at + 4] += pitch * go;
  }
  const a = phase * Math.PI * 2;
  const land = Math.cos(a * 2 - 0.8);
  out[AT.hip + 1] += (-0.012 - 0.03 * haste) * land * go - 0.12 * haste * go;
  out[AT.hipTurn + 1] += (0.06 + 0.12 * haste) * Math.cos(a) * go - 0.2 * haste * go;
  out[AT.chest + 1] -= (0.06 + 0.1 * haste) * Math.cos(a - 0.2) * go;
  // It runs bent, both arms thrown back, the sword drawn after it.
  out[AT.chest] += 0.5 * haste * go;
  out[AT.hipTurn] += 0.2 * haste * go;
  out[AT.head] -= 0.62 * haste * go;
  out[AT.head + 1] += 0.2 * haste * go;
  out[AT.handR + 2] += (-0.38 * haste + 0.02 * Math.cos(a)) * go;
  out[AT.handR + 1] += 0.06 * haste * go;
  out[AT.blade + 2] -= 0.9 * haste * go;
  out[AT.blade + 1] += 0.12 * haste * go;
  out[AT.handL + 2] -= 0.5 * haste * go;
  out[AT.handL] -= 0.04 * haste * go;
  out[AT.fingers + 2] += 1.3 * haste * go;
  out[AT.fingers + 1] -= 0.3 * haste * go;
  return out;
}
