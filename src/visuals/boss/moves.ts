import { AT, POSE_SIZE, pose, type Key, type Move, type Pose, type PoseSpec } from './pose';

/**
 * How the Hollow Warden stands, walks and kills (#152). Everything is authored
 * here as poses in time; `hit` is what the AI and its marks on the floor go by.
 * Weight comes first: it gathers, it goes, it is carried on, it comes back.
 */

/** Low and wide, the sword trailing behind it on the stones. */
export const STANCE: Pose = pose({
  hip: [0, -0.6, 0.05], hipTurn: [0.14, -0.38, 0], chest: [0.46, 0.2, 0.03], head: [-0.3, 0.2, -0.04], jaw: 0.1,
  shoulderR: [0.02, -0.05], shoulderL: [0.12, 0.15],
  handR: [-2.55, 2.85, -0.35], blade: [-0.28, -0.35, -0.9], edge: [0, -0.93, 0.36], elbowR: [-1, 0.1, -0.6],
  handL: [2.55, 3.0, 1.25], fingers: [-0.1, -0.75, 0.65], palm: [-0.75, -0.35, 0.3], elbowL: [1, 0.15, -0.7], grip: 0, curl: 0.3,
  footR: [-1.35, 0, -0.95, -0.55, 0], footL: [1.2, 0, 0.8, 0.22, 0], fury: 1,
});

const P = (spec: PoseSpec, from: Pose = STANCE): Pose => pose(spec, from);
const move = (hit: number, length: number, keys: Array<[number, Pose]>, cut?: readonly [number, number]): Move => ({ hit, length, cut, keys: keys.map(([t, p]): Key => ({ t, pose: p })), flow: 0.22 });

/* ---- the sword ------------------------------------------------------------------------ */

// Drawn far round to its right, all of it wound up behind the hips.
const REAP_BACK = P({
  hip: [-0.35, -0.95, -0.35], hipTurn: [0.1, -0.85, 0.05], chest: [0.42, -0.75, 0.12], head: [-0.25, 1.15, -0.05], jaw: 0.2,
  shoulderR: [0.15, -0.3], shoulderL: [0.1, 0.45],
  handR: [-3.1, 4.3, -1.9], blade: [-0.35, 0.18, -0.92], edge: [-0.92, -0.1, 0.36], elbowR: [-0.8, 0.5, -0.6],
  handL: [0.9, 4.3, 2.5], fingers: [-0.7, 0.1, 0.7], palm: [0, -0.8, -0.4], curl: 0.55, elbowL: [1, -0.1, 0.1],
  footR: [-1.55, 0, -1.25, -0.9, 0], footL: [1.25, 0, 0.95, 0.1, 0], fury: 1.25,
});
const REAP_THROUGH = P({
  hip: [0.2, -1.0, 0.75], hipTurn: [0.2, 0.05, -0.03], chest: [0.5, 0.05, 0], head: [-0.42, -0.02, 0], jaw: 0.75,
  shoulderR: [0, 0.35], shoulderL: [0.1, -0.2],
  handR: [-0.95, 3.15, 2.95], blade: [-0.12, -0.13, 0.98], edge: [1, 0.03, 0.12], elbowR: [-1, 0.25, 0.1],
  handL: [2.9, 4.0, 0.2], fingers: [0.75, -0.3, 0.3], palm: [-0.1, -0.6, 0.8], curl: 0.1, elbowL: [0.7, 0.2, -1],
  footR: [-1.5, 0, -1.0, -0.5, 0.35], footL: [1.35, 0, 1.75, 0.25, 0], fury: 1.7,
});
const REAP_END = P({
  hip: [0.5, -0.95, 0.75], hipTurn: [0.18, 0.7, -0.06], chest: [0.38, 0.75, -0.14], head: [-0.3, -0.95, 0.05], jaw: 0.4,
  shoulderR: [0.05, 0.5], shoulderL: [0.05, -0.35],
  handR: [1.75, 3.65, 2.1], blade: [0.93, 0.08, -0.32], edge: [-0.3, 0.05, -0.95], elbowR: [-0.5, 0.3, 1],
  handL: [2.8, 4.2, -1.3], fingers: [0.5, -0.4, -0.75], palm: [0.4, -0.7, 0.4], curl: 0.2, elbowL: [0.4, 0.5, -1],
  footR: [-1.35, 0.05, -0.55, 0.1, 0.7], footL: [1.4, 0, 1.75, 0.5, 0], fury: 1.3,
});
const RETURN_THROUGH = P({
  hip: [-0.15, -1.0, 0.95], hipTurn: [0.2, -0.1, 0.03], chest: [0.48, -0.1, 0.05], head: [-0.42, 0.1, 0], jaw: 0.85,
  shoulderR: [0.1, 0.25], shoulderL: [0.1, 0.2],
  handR: [-1.0, 3.7, 3.0], blade: [0.05, 0.02, 1], edge: [-1, 0.05, 0.05], elbowR: [-1, 0.4, 0],
  handL: [2.4, 3.5, 1.8], fingers: [0.3, -0.5, 0.8], palm: [-0.7, -0.5, 0.2], curl: 0.2,
  footR: [-1.45, 0, 1.7, -0.25, 0], footL: [1.35, 0, 0.4, 0.45, 0.3], fury: 1.7,
});
const RETURN_END = P({
  hip: [-0.5, -0.8, 0.7], hipTurn: [0.12, -0.85, 0.05], chest: [0.3, -0.7, 0.16], head: [-0.25, 1.1, -0.05], jaw: 0.35,
  shoulderR: [0.2, -0.35], shoulderL: [0.1, 0.45],
  handR: [-3.35, 4.6, -0.3], blade: [-0.88, 0.26, -0.4], edge: [0.35, 0.1, -0.93], elbowR: [-0.5, 0.6, -0.8],
  handL: [1.7, 3.8, 2.7], fingers: [-0.4, -0.3, 0.85], palm: [-0.4, -0.8, -0.2], curl: 0.35,
  footR: [-1.5, 0, 1.6, -0.6, 0], footL: [1.3, 0.05, 0.1, 0.1, 0.55], fury: 1.3,
});
// Both hands, up behind its head, the back bent like a bow.
const HIGH = P({
  hip: [0, 0.0, -0.45], hipTurn: [-0.12, -0.12, 0], chest: [-0.34, -0.1, 0], head: [0.05, 0.15, 0], jaw: 0.35,
  shoulderR: [0.75, 0], shoulderL: [0.75, 0.05],
  handR: [-0.55, 8.75, 0.1], blade: [-0.08, 0.42, -0.9], edge: [0, 0.9, 0.42], elbowR: [-1, 0.1, 0.35], elbowL: [1, 0.1, 0.35], grip: 1, curl: 1,
  footR: [-1.4, 0, -1.1, -0.5, 0], footL: [1.15, 0.0, 0.75, 0.15, -0.0], fury: 1.7,
});
const OVER = P({
  hip: [0, -0.35, 0.35], hipTurn: [0.15, 0, 0], chest: [0.3, 0, 0], head: [-0.25, 0, 0], jaw: 0.9, shoulderR: [0.5, 0.3], shoulderL: [0.5, 0.3],
  handR: [-0.4, 7.1, 2.6], blade: [0, 0.75, 0.66], edge: [0, -0.66, 0.75], elbowR: [-1, 0.2, 0.2], elbowL: [1, 0.2, 0.2], grip: 1, curl: 1,
  footR: [-1.4, 0, -1.0, -0.45, 0.25], footL: [1.2, 0.25, 1.5, 0.12, -0.2], fury: 2,
});
const DOWN = P({
  hip: [0, -1.45, 0.9], hipTurn: [0.42, 0, 0], chest: [0.6, 0, 0], head: [-0.75, 0, 0], jaw: 1, shoulderR: [-0.1, 0.4], shoulderL: [-0.1, 0.4],
  handR: [-0.35, 1.7, 3.35], blade: [0, -0.16, 0.99], edge: [0, -0.99, -0.16], elbowR: [-1, 0.5, -0.2], elbowL: [1, 0.5, -0.2], grip: 1, curl: 1,
  footR: [-1.45, 0, -1.3, -0.45, 0.5], footL: [1.3, 0, 1.9, 0.12, 0], fury: 2.2,
});
const HEAVE = P({
  hip: [-0.1, -1.1, 0.4], hipTurn: [0.25, -0.2, 0], chest: [0.6, -0.1, 0.05], head: [-0.45, 0.2, 0], jaw: 0.25, shoulderR: [0.15, 0.1], shoulderL: [0.1, 0.2],
  handR: [-1.6, 2.5, 1.9], blade: [-0.35, -0.24, 0.9], edge: [0, -0.96, -0.25], grip: 0.25, curl: 0.7, handL: [1.3, 2.9, 2.4], fingers: [-0.5, -0.5, 0.6],
  footR: [-1.4, 0, -1.1, -0.5, 0.2], footL: [1.25, 0, 1.5, 0.18, 0], fury: 1.3,
});

/* ---- the fire ------------------------------------------------------------------------- */

const LIFT_POINT = P({
  hip: [0, -0.05, 0.05], hipTurn: [-0.05, 0, 0], chest: [0.02, 0, 0], head: [0.25, 0, 0], jaw: 0.4, shoulderR: [0.7, 0.25], shoulderL: [0.7, 0.25],
  handR: [-0.3, 8.4, 2.0], blade: [0, -1, 0.06], edge: [0, 0.06, 1], elbowR: [-1, 0.2, 0], elbowL: [1, 0.2, 0], grip: 1, curl: 1,
  footR: [-1.45, 0, -0.35, -0.35, 0], footL: [1.45, 0, 0.35, 0.35, 0], fury: 1.8,
});
const PLUNGED = P({
  hip: [0, -1.35, 0.1], hipTurn: [0.3, 0, 0], chest: [0.42, 0, 0], head: [-0.45, 0, 0], jaw: 1, shoulderR: [-0.1, 0.45], shoulderL: [-0.1, 0.45],
  handR: [-0.3, 2.75, 2.85], blade: [0, -1, 0.06], edge: [0, 0.06, 1], elbowR: [-1, -0.4, 0], elbowL: [1, -0.4, 0], grip: 1, curl: 1,
  footR: [-1.6, 0, -0.55, -0.45, 0], footL: [1.6, 0, 0.35, 0.4, 0], fury: 2.6,
});
// The claw goes back to scoop the fire out of its own chest, and throws it wide.
const SCOOP = P({
  hip: [0.35, -0.75, -0.25], hipTurn: [0.05, 0.55, 0], chest: [0.35, 0.65, -0.1], head: [-0.2, -0.95, 0], jaw: 0.35, shoulderL: [0.45, -0.35], shoulderR: [0.05, 0.3],
  handL: [3.2, 5.9, -1.35], fingers: [0.3, 0.75, -0.4], palm: [0.0, 0.35, 0.9], curl: 0.45, elbowL: [0.6, 0.1, -1],
  handR: [-1.9, 2.9, 1.2], blade: [-0.75, -0.34, 0.35], edge: [0, -0.95, 0],
  footR: [-1.35, 0, -0.6, -0.2, 0], footL: [1.45, 0, 0.2, 0.75, 0], fury: 1.9,
});
const CAST = P({
  hip: [-0.2, -1.0, 0.8], hipTurn: [0.22, -0.35, 0], chest: [0.55, -0.6, 0.08], head: [-0.4, 0.75, 0], jaw: 0.95, shoulderL: [0.1, 0.5], shoulderR: [0.05, -0.3],
  handL: [0.1, 3.3, 3.45], fingers: [-0.55, -0.05, 0.85], palm: [-0.3, 0.55, 0.75], curl: 0, elbowL: [1, 0.3, 0.2],
  handR: [-3.0, 3.1, -0.9], blade: [-0.6, -0.36, -0.7], edge: [0, -0.93, 0.3],
  footR: [-1.4, 0, -1.1, -0.6, 0.35], footL: [1.25, 0, 1.75, 0.1, 0], fury: 2.4,
});
const CAST_END = P({
  hip: [-0.35, -0.95, 0.7], hipTurn: [0.18, -0.7, 0], chest: [0.42, -0.75, 0.12], head: [-0.3, 1.15, 0], jaw: 0.5, shoulderL: [0.05, 0.55], shoulderR: [0.05, -0.35],
  handL: [-1.9, 3.7, 2.5], fingers: [-0.9, -0.1, 0.2], palm: [0, 0.6, 0.6], curl: 0.15, elbowL: [0.8, -0.1, 0.8],
  handR: [-3.0, 3.1, -1.2], blade: [-0.5, -0.36, -0.78], edge: [0, -0.93, 0.35],
  footR: [-1.4, 0, -1.1, -0.7, 0.3], footL: [1.25, 0, 1.75, 0.0, 0], fury: 1.5,
});
// The chest thrown open: what it swallowed comes out.
const DRAW_IN = P({
  hip: [0, -1.1, -0.1], hipTurn: [0.25, 0, 0], chest: [0.52, 0, 0], head: [0.3, 0, 0], jaw: 0.05, shoulderR: [0.2, 0.55], shoulderL: [0.2, 0.55],
  handR: [-1.9, 3.1, 1.7], blade: [-0.7, -0.38, -0.55], edge: [0, -0.9, 0.4], handL: [1.2, 4.2, 2.2], fingers: [-0.8, 0.2, -0.2], palm: [-0.2, 0.2, -0.95], curl: 0.7,
  footR: [-1.55, 0, -0.7, -0.5, 0], footL: [1.55, 0, 0.6, 0.45, 0], fury: 2.4,
});
const POUR = P({
  hip: [0, -0.75, -0.3], hipTurn: [-0.05, 0, 0], chest: [-0.12, 0, 0], head: [-0.2, 0, 0], jaw: 1, shoulderR: [0.35, -0.45], shoulderL: [0.35, -0.45],
  handR: [-3.6, 4.4, -0.7], blade: [-0.72, -0.5, -0.45], edge: [0.2, -0.75, 0.5], elbowR: [-0.5, 0.2, -1], handL: [3.7, 4.9, -0.5], fingers: [0.75, 0.45, 0.2], palm: [0.0, -0.1, 1], curl: 0.35, elbowL: [0.5, 0, -1],
  footR: [-1.6, 0, -0.95, -0.5, 0], footL: [1.55, 0, 0.75, 0.4, 0], fury: 3,
});
const ROAR = P({
  hip: [0, -0.35, 0.1], hipTurn: [-0.08, 0, 0], chest: [-0.26, 0, 0], head: [-0.5, 0, 0], jaw: 1.1, shoulderR: [0.45, -0.35], shoulderL: [0.5, -0.35],
  handR: [-3.7, 5.0, 0.3], blade: [-0.72, 0.62, 0.1], edge: [-0.6, -0.7, 0.2], elbowR: [-0.4, -0.2, -1], handL: [3.8, 5.4, 0.5], fingers: [0.55, 0.8, 0.2], palm: [-0.2, 0.1, 1], curl: 0.45, elbowL: [0.4, -0.2, -1],
  footR: [-1.6, 0, -0.6, -0.55, 0], footL: [1.6, 0, 0.55, 0.5, 0], fury: 3,
});

/* ---- the leap ------------------------------------------------------------------------- */

const CROUCH = P({
  hip: [0, -1.9, 0.1], hipTurn: [0.5, 0, 0], chest: [0.7, 0, 0], head: [-0.75, 0, 0], jaw: 0.3, shoulderR: [0.1, -0.5], shoulderL: [0.1, -0.5],
  handR: [-2.9, 2.6, -1.8], blade: [-0.2, -0.22, -0.95], edge: [0, -0.96, 0.2], elbowR: [-0.8, 0.8, -0.5], handL: [2.5, 1.7, 0.9], fingers: [0.1, -0.85, 0.5], palm: [-0.2, -0.6, -0.4], curl: 0.2,
  footR: [-1.5, 0, -0.75, -0.45, 0], footL: [1.45, 0, 0.6, 0.35, 0], fury: 1.8,
});
const ALOFT = P({
  hip: [0, 0.1, 0], hipTurn: [0.05, 0, 0], chest: [-0.35, 0, 0], head: [-0.1, 0, 0], jaw: 0.8, shoulderR: [0.75, 0], shoulderL: [0.75, 0],
  handR: [-0.5, 8.7, 0.2], blade: [-0.05, 0.5, -0.86], edge: [0, 0.86, 0.5], elbowR: [-1, 0.1, 0.35], elbowL: [1, 0.1, 0.35], grip: 1, curl: 1,
  footR: [-1.1, 1.0, -1.7, -0.2, 0.9], footL: [1.0, 1.5, 0.7, 0.1, 0.35], fury: 2.4,
});

/* ---- hurt ----------------------------------------------------------------------------- */

const REEL = P({
  hip: [-0.3, -0.8, -0.75], hipTurn: [-0.1, -0.35, 0.1], chest: [-0.12, -0.35, 0.22], head: [0.1, -0.3, 0.3], jaw: 0.8, shoulderR: [0.1, -0.2], shoulderL: [0.35, 0.3],
  handR: [-3.0, 2.9, -0.7], blade: [-0.6, -0.33, -0.72], edge: [0, -0.93, 0.36], handL: [2.0, 5.6, 1.7], fingers: [-0.4, 0.7, 0.1], palm: [0, 0, 0.9], curl: 0.6, elbowL: [1, 0, 0.3],
  footR: [-1.6, 0, -1.7, -0.6, 0], footL: [1.2, 0.0, 0.2, 0.3, -0.15], fury: 0.5,
});
const KNEE: PoseSpec = {
  hip: [0, -2.15, -0.1], hipTurn: [0.18, 0, 0], footR: [-0.95, 0.22, -1.6, -0.15, 1.15], footL: [1.15, 0, 1.0, 0.2, 0],
};
const BROKEN = P({
  ...KNEE, chest: [0.62, 0.05, 0.1], head: [0.45, 0.1, 0.15], jaw: 0.35, shoulderR: [-0.1, 0.1], shoulderL: [-0.15, 0.15],
  handR: [-2.3, 2.3, 1.2], blade: [-0.3, -0.27, 0.9], edge: [0, -0.96, -0.2], handL: [1.9, 1.35, 1.9], fingers: [0.1, -0.5, 0.85], palm: [0, -0.95, 0], curl: 0.1, fury: 0.3,
});
/** On one knee over its sword, the point deep in the stones. */
const PRAYER = P({
  ...KNEE, chest: [0.42, 0, 0], head: [0.62, 0, 0], jaw: 0, shoulderR: [-0.05, 0.4], shoulderL: [-0.05, 0.4],
  handR: [-0.3, 2.65, 2.95], blade: [0, -1, 0.05], edge: [0, 0.05, 1], elbowR: [-1, -0.55, -0.1], grip: 0, curl: 0.05, fury: 0.22,
  // The claw is planted on the stones beside it.
  handL: [2.35, 1.0, 1.55], fingers: [0.15, -0.35, 0.93], palm: [0, -0.95, -0.2], elbowL: [1, 0.5, -0.4],
});

/** The arrival, second by second (`BossPresence` plays it by its own clock); `free`: the point leaves the stones. */
export const RISE_AT = { wake: 3.6, stand: 9.0, free: 11.05, sky: 12.4, down: 16.1, end: 18.2 } as const;
const breathe = (p: Pose, up: number): Pose => pose({ chest: [p[AT.chest] - 0.05 * up, 0, 0], shoulderR: [-0.05 + 0.09 * up, 0.4], shoulderL: [-0.05 + 0.09 * up, 0.4], fury: 0.22 + 0.14 * up }, p);
const LOOKS = P({ head: [-0.55, 0, 0], jaw: 0.18, fury: 0.9 }, PRAYER);
// It hauls itself up by the sword: one foot, the weight over it, the back last of all.
const HAUL = P({
  hip: [0.2, -1.7, 0.3], hipTurn: [0.34, 0.08, -0.05], chest: [0.5, 0, 0.05], head: [-0.7, -0.08, 0], jaw: 0.3, shoulderR: [0.3, 0.3], shoulderL: [0.32, 0.3],
  footR: [-1.05, 0.12, -1.3, -0.2, 0.85], footL: [1.2, 0, 1.0, 0.22, 0], fury: 1.0,
  handL: [2.2, 1.35, 1.75], fingers: [0.1, -0.5, 0.85], palm: [0, -0.9, -0.3], elbowL: [1, 0.55, -0.4],
}, PRAYER);
// First it lets its weight sink back, as anyone does who has to get up under a load.
const GATHER = P({
  hip: [-0.1, -2.28, -0.42], hipTurn: [0.3, -0.05, 0.03], chest: [0.66, 0, -0.03], head: [-0.5, 0.05, 0], jaw: 0.22, shoulderR: [0.2, 0.42], shoulderL: [0.24, 0.42],
  handL: [2.3, 1.05, 1.65], fingers: [0.12, -0.42, 0.9], palm: [0, -0.94, -0.25], elbowL: [1, 0.6, -0.4], fury: 0.95, curl: 0.2,
}, PRAYER);
const HALF = P({
  hip: [0.12, -1.05, 0.25], hipTurn: [0.3, 0, 0], chest: [0.5, 0, 0.02], head: [-0.65, 0, 0], jaw: 0.2, shoulderR: [0.12, 0.3], shoulderL: [0.12, 0.3], handR: [-0.3, 3.3, 2.9],
  footR: [-1.25, 0.0, -0.75, -0.35, 0.25], footL: [1.25, 0, 0.95, 0.25, 0], fury: 1.05,
  handL: [2.35, 2.5, 1.75], fingers: [0, -0.8, 0.55], palm: [-0.6, -0.5, 0.2], elbowL: [1, 0.25, -0.6], curl: 0.35,
}, PRAYER);
const STANDS = P({
  hip: [0, -0.35, 0.05], hipTurn: [0.08, 0, 0], chest: [0.28, 0, 0], head: [-0.32, 0, 0], jaw: 0.12, shoulderR: [0.05, 0.2], shoulderL: [0.05, 0.2], handR: [-0.35, 4.0, 2.75],
  footR: [-1.4, 0, -0.55, -0.4, 0], footL: [1.35, 0, 0.6, 0.35, 0], fury: 1.1,
  handL: [2.6, 3.3, 1.2], fingers: [0, -0.85, 0.5], palm: [-0.75, -0.35, 0.3], elbowL: [1, 0.15, -0.7], curl: 0.4,
}, PRAYER);
// Its full height: the back last of all, and the shoulders over it.
const TALL = P({
  hip: [0.16, -0.12, 0.0], hipTurn: [0.0, -0.1, 0.03], chest: [0.06, -0.06, -0.02], head: [-0.12, 0.05, 0], jaw: 0.25, shoulderR: [0.1, 0.12], shoulderL: [0.22, -0.05], handR: [-0.4, 4.15, 2.6],
  footR: [-1.4, 0, -0.55, -0.42, 0], footL: [1.35, 0, 0.6, 0.35, 0], fury: 1.2,
  handL: [2.75, 3.35, 0.85], fingers: [0.05, -0.85, 0.5], palm: [-0.7, -0.35, 0.4], elbowL: [1, 0.1, -0.8], curl: 0.2,
}, PRAYER);
// It leans into the pull.
const PULLS = P({
  hip: [-0.2, -0.5, 0.12], hipTurn: [0.14, -0.2, -0.03], chest: [0.36, -0.2, 0.06], head: [-0.42, 0.25, 0], jaw: 0.45, shoulderR: [-0.1, 0.3], shoulderL: [0.1, 0.1], handR: [-0.55, 4.5, 2.6], fury: 1.35,
  footR: [-1.42, 0, -0.62, -0.46, 0], footL: [1.35, 0, 0.65, 0.35, 0], handL: [2.5, 3.2, 1.6], fingers: [-0.1, -0.7, 0.7], palm: [-0.7, -0.4, 0.3], elbowL: [1, 0.15, -0.7], curl: 0.6,
}, PRAYER);
// The sword comes out of the ground, and goes on going up.
const DRAWN = P({
  hip: [-0.15, -0.45, 0.0], hipTurn: [0.05, -0.3, 0], chest: [0.2, -0.3, 0.06], head: [-0.25, 0.4, 0], jaw: 0.2, shoulderR: [0.45, 0.1], shoulderL: [0.1, 0.1],
  handR: [-1.7, 6.6, 1.4], blade: [-0.25, -0.95, 0.2], edge: [0.2, 0.15, 0.96], elbowR: [-1, 0.5, 0], grip: 0, curl: 0.5,
  handL: [2.4, 3.6, 1.5], fingers: [-0.1, -0.7, 0.7], palm: [-0.7, -0.4, 0.3], elbowL: [1, 0.15, -0.7],
  footR: [-1.45, 0, -0.7, -0.5, 0], footL: [1.35, 0, 0.7, 0.35, 0], fury: 1.3,
});
const SWINGS_OUT = P({
  hip: [-0.25, -0.4, -0.05], hipTurn: [0.0, -0.4, 0], chest: [0.06, -0.4, 0.1], head: [-0.2, 0.3, 0], jaw: 0.25, shoulderR: [0.35, -0.1],
  handR: [-3.3, 5.6, 0.9], blade: [-0.9, 0.1, 0.42], edge: [0.1, -0.98, 0.1], elbowR: [-0.6, -0.4, -0.7],
  handL: [2.6, 3.5, 1.2], fingers: [0.1, -0.7, 0.7], palm: [-0.7, -0.4, 0.3], curl: 0.4, footR: [-1.5, 0, -0.75, -0.5, 0], footL: [1.35, 0, 0.75, 0.35, 0], fury: 1.5,
});
/** Its right arm straight up, the point at the sky; the claw opens at its side. */
const SKYWARD = P({
  hip: [-0.1, 0.0, -0.05], hipTurn: [-0.06, -0.12, 0.02], chest: [-0.24, -0.12, 0.1], head: [-0.42, 0.05, -0.08], jaw: 0.85, shoulderR: [1.0, 0], shoulderL: [0.05, -0.25],
  handR: [-1.55, 9.95, 0.25], blade: [0.02, 1, 0.04], edge: [0.1, 0, 1], elbowR: [-1, 0, -0.1],
  handL: [3.3, 4.0, 0.2], fingers: [0.55, -0.55, 0.5], palm: [0.1, 0.25, 0.95], curl: 0.15, elbowL: [0.5, 0.1, -1],
  footR: [-1.5, 0, -0.75, -0.5, 0], footL: [1.45, 0, 0.65, 0.4, 0], fury: 2.6,
});

export const MOVES = {
  /** From its right to its left, across everything before it. */
  reap: move(1.15, 2.55, [[0, STANCE], [0.62, REAP_BACK], [0.96, P({ hip: [-0.4, -1.05, -0.42], chest: [0.42, -0.85, 0.14] }, REAP_BACK)], [1.13, REAP_THROUGH], [1.3, REAP_END], [1.75, P({ chest: [0.34, 0.6, -0.1], hip: [0.45, -0.85, 0.65] }, REAP_END)], [2.55, STANCE]], [1.0, 1.42]),
  /** And back again, stepping in: only ever after `reap`. */
  back: move(0.72, 2.0, [[0, REAP_END], [0.38, P({ hip: [0.6, -1.05, 0.6], chest: [0.42, 0.9, -0.16], handR: [2.0, 3.9, 1.6], blade: [0.8, 0.15, -0.58] }, REAP_END)], [0.7, RETURN_THROUGH], [0.86, RETURN_END], [1.25, P({ chest: [0.28, -0.6, 0.12] }, RETURN_END)], [2.0, STANCE]], [0.54, 0.98]),
  /** Both hands, from behind its head to the floor in front. */
  fell: move(1.4, 3.0, [[0, STANCE], [0.78, HIGH], [1.18, P({ hip: [0, 0.1, -0.52], chest: [-0.42, -0.1, 0] }, HIGH)], [1.3, OVER], [1.4, DOWN], [1.85, P({ hip: [0, -1.5, 0.92], jaw: 0.6 }, DOWN)], [2.35, HEAVE], [3.0, STANCE]], [1.18, 1.44]),
  /** The point driven into the ground: fire comes up all round. */
  erupt: move(1.55, 3.4, [[0, STANCE], [0.85, LIFT_POINT], [1.38, P({ hip: [0, 0.08, 0.02], handR: [-0.3, 8.7, 1.9] }, LIFT_POINT)], [1.55, PLUNGED], [2.35, P({ hip: [0, -1.42, 0.15], fury: 2 }, PLUNGED)], [2.85, HEAVE], [3.4, STANCE]]),
  /** A handful of its own fire, thrown wide. */
  cast: move(1.05, 2.3, [[0, STANCE], [0.62, SCOOP], [0.88, P({ hip: [0.42, -0.85, -0.32], chest: [0.36, 0.75, -0.12] }, SCOOP)], [1.05, CAST], [1.24, CAST_END], [1.6, P({ chest: [0.4, -0.6, 0.1] }, CAST_END)], [2.3, STANCE]]),
  /** The breath of the sun: `hit` is when it begins to pour. */
  pour: move(1.4, 4.6, [[0, STANCE], [0.7, DRAW_IN], [1.2, P({ hip: [0, -1.25, -0.15], fury: 3 }, DRAW_IN)], [1.4, POUR], [3.9, P({ chest: [-0.02, 0, 0], hip: [0, -0.85, -0.2] }, POUR)], [4.6, STANCE]]),
  roar: move(0.85, 2.6, [[0, STANCE], [0.6, P({ fury: 2 }, DRAW_IN)], [0.88, ROAR], [1.95, P({ chest: [-0.2, 0, 0], jaw: 1 }, ROAR)], [2.6, STANCE]]),
  /** Up and over: aloft from `cut[0]`, down on `hit`. */
  leap: move(1.5, 3.0, [[0, STANCE], [0.42, CROUCH], [0.55, CROUCH], [0.8, ALOFT], [1.28, P({ chest: [-0.42, 0, 0] }, ALOFT)], [1.4, OVER], [1.5, DOWN], [2.0, P({ hip: [0, -1.55, 0.9], jaw: 0.6 }, DOWN)], [2.45, HEAVE], [3.0, STANCE]], [1.26, 1.54]),
  reel: move(0, 1.2, [[0, STANCE], [0.16, REEL], [0.45, P({ hip: [-0.25, -0.9, -0.7] }, REEL)], [1.2, STANCE]]),
  broken: move(0, 3.2, [[0, STANCE], [0.25, REEL], [0.75, BROKEN], [1.7, P({ chest: [0.56, 0.05, 0.1], fury: 0.45 }, BROKEN)], [2.4, P({ hip: [0.1, -1.4, 0.2], chest: [0.7, 0, 0], head: [-0.4, 0, 0], footR: [-1.2, 0.02, -1.0, -0.4, 0.4], fury: 0.9 }, BROKEN)], [3.2, STANCE]]),
  /** It goes back to its knees, as it was found. */
  fall: move(0, 4.6, [[0, STANCE], [0.3, REEL], [1.0, P({ hip: [0, -1.2, -0.1], fury: 1.4 }, HALF)], [1.7, P({ chest: [0.5, 0, 0], fury: 1.0 }, PRAYER)], [2.4, P({ fury: 0.5 }, PRAYER)], [3.4, P({ chest: [0.62, 0, 0.05], head: [0.75, 0, 0.1], fury: 0.12 }, PRAYER)], [4.6, P({ chest: [0.7, 0, 0.06], head: [0.85, 0, 0.12], fury: 0 }, PRAYER)]]),
  /**
   * From its knees to a sword at the sky, in one breath: nothing on it ever
   * stands still, the parts go one after another, the blade takes a single arc.
   */
  rise: {
    ...move(RISE_AT.sky, RISE_AT.end, [
      [0, breathe(PRAYER, 0)], [1.3, breathe(PRAYER, 1)], [2.7, breathe(PRAYER, 0)], [RISE_AT.wake + 0.35, P({ head: [0.1, 0, 0.06], fury: 0.8, chest: [0.46, 0, 0] }, PRAYER)], [5.0, LOOKS],
      [6.0, GATHER], [7.2, HAUL], [8.2, HALF], [RISE_AT.stand, STANDS], [9.7, TALL], [10.35, PULLS],
      [RISE_AT.free, DRAWN], [11.65, SWINGS_OUT], [RISE_AT.sky, SKYWARD], [13.3, P({ chest: [-0.33, -0.14, 0.1], hip: [-0.16, 0.04, -0.12], jaw: 1.1, fury: 3 }, SKYWARD)],
      [14.7, P({ jaw: 0.6, chest: [-0.2, -0.08, 0.08], head: [-0.16, 0.12, -0.04], fury: 2.4 }, SKYWARD)], [RISE_AT.down, P({ jaw: 0.35, head: [-0.05, 0.14, 0], chest: [-0.12, -0.1, 0.08], fury: 2 }, SKYWARD)],
      [17.1, P({ hip: [-0.3, -0.6, 0.2], chest: [0.35, -0.2, 0.06], handR: [-3.1, 4.6, 1.2], blade: [-0.65, -0.3, 0.7], edge: [0, -0.92, -0.35], fury: 1.4 })], [RISE_AT.end, STANCE],
    ]),
    flow: 0.75, loose: 2.6,
    strain: [[0, 0.1], [5, 0.2], [6.2, 0.8], [7.6, 1], [9, 0.5], [9.7, 0.35], [10.4, 1], [RISE_AT.free, 0.5], [RISE_AT.sky, 0.35], [13, 0.6], [16, 0.4]],
  } as Move,
} satisfies Record<string, Move>;
export type MoveName = keyof typeof MOVES;

/* ---- on its feet ----------------------------------------------------------------------- */

/** Ground covered by one whole stride (both feet), m. */
export const STRIDE = { walk: 4.6, charge: 8.4 } as const;
const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Standing, walking, charging: `phase` counts strides, `go` 0–1 how much it walks, `haste` 0–1 how much it charges. */
export function gait(phase: number, go: number, haste: number, time: number, out: Pose): Pose {
  out.set(STANCE);
  // It breathes with its whole back; the coals breathe with it.
  const b = Math.sin(time * 1.25);
  const late = Math.sin(time * 1.25 - 0.7);
  const still = 1 - go * 0.6;
  out[AT.chest] -= 0.05 * b * still;
  out[AT.hip + 1] += 0.05 * b * still;
  out[AT.shoulderR] += 0.07 * late * still;
  out[AT.shoulderL] += 0.08 * late * still;
  out[AT.head] += 0.05 * late * still;
  out[AT.head + 1] += 0.1 * Math.sin(time * 0.43) * still;
  out[AT.handL + 1] += 0.13 * late * still;
  out[AT.handR + 1] += 0.05 * late * still;
  out[AT.jaw] += 0.06 * (1 + late) * still;
  out[AT.curl] += 0.14 * Math.sin(time * 0.9) * still;
  out[AT.fury] += 0.14 * b;
  // The weight goes from foot to foot, and the point of the sword wanders with it.
  const lean = Math.sin(time * 0.55) * still;
  out[AT.hip] += 0.13 * lean;
  out[AT.hipTurn + 1] += 0.07 * lean;
  out[AT.hipTurn + 2] += 0.02 * lean;
  out[AT.chest + 1] -= 0.1 * Math.sin(time * 0.55 - 0.5) * still;
  out[AT.handR + 2] += 0.16 * Math.sin(time * 0.55 - 0.9) * still;
  if (go <= 0.001) return out;
  const stride = STRIDE.walk + (STRIDE.charge - STRIDE.walk) * haste;
  const down = 0.64 - 0.16 * haste;
  for (const side of [0, 1] as const) {
    const at = side ? AT.footL : AT.footR;
    const p = (((phase + side * 0.5) % 1) + 1) % 1;
    let z: number;
    let lift = 0;
    let pitch = 0;
    if (p < down) {
      const u = p / down;
      z = stride * down * (0.5 - u);
      pitch = 0.75 * smooth(0.72, 1, u) - 0.22 * (1 - smooth(0, 0.14, u));
      lift = 0.3 * smooth(0.74, 1, u) * (0.6 + 0.4 * haste);
    } else {
      const u = (p - down) / (1 - down);
      z = stride * down * (-0.5 + smooth(0, 1, u));
      lift = 0.3 * (1 - smooth(0, 0.4, u)) + (0.62 + 0.5 * haste) * Math.sin(Math.PI * Math.min(1, u * 1.04));
      pitch = 0.75 * (1 - smooth(0, 0.45, u)) - 0.22 * smooth(0.6, 1, u);
    }
    const x = side ? 1.05 : -1.05;
    out[at] += (x - out[at]) * go;
    out[at + 1] += (lift - out[at + 1]) * go;
    out[at + 2] += (z + 0.15 - out[at + 2]) * go;
    out[at + 3] += ((side ? 0.12 : -0.16) - out[at + 3]) * go;
    out[at + 4] += (pitch - out[at + 4]) * go;
  }
  // The weight falls onto each foot, and the shoulders answer the hips.
  const a = phase * Math.PI * 2;
  const land = Math.cos(a * 2 - 0.9);
  out[AT.hip] += -0.2 * Math.sin(a + 0.5) * go * -1;
  out[AT.hip + 1] += (-0.14 * land - 0.16 * haste) * go;
  out[AT.hip + 2] += 0.35 * haste * go;
  out[AT.hipTurn] += (0.05 + 0.2 * haste) * go;
  out[AT.hipTurn + 1] += (0.38 * go + 0.2 * Math.cos(a)) * go;
  out[AT.hipTurn + 2] += 0.075 * Math.sin(a + 0.4) * go;
  out[AT.chest] += (0.06 * Math.cos(a * 2 - 0.2) + 0.12 * haste) * go;
  out[AT.chest + 1] += (-0.2 - 0.3 * Math.cos(a - 0.25)) * go;
  out[AT.chest + 2] -= 0.09 * Math.sin(a + 0.1) * go;
  out[AT.head] -= (0.05 * Math.cos(a * 2 - 0.6) + 0.26 * haste) * go;
  out[AT.head + 1] += (-0.2 + 0.1 * Math.cos(a - 0.25)) * go;
  out[AT.handL + 2] += (1.25 * Math.cos(a) - 0.5) * (0.75 + 0.45 * haste) * go;
  out[AT.handL + 1] += (0.35 * Math.sin(a) + 0.25) * go;
  out[AT.handR + 2] += -0.42 * Math.cos(a - 0.2) * go;
  out[AT.handR + 1] += (0.12 * land + 0.45 * haste) * go;
  out[AT.jaw] += 0.4 * haste * go;
  out[AT.fury] += 0.5 * haste * go;
  return out;
}

export const REST_POSE: Pose = new Float32Array(POSE_SIZE);
