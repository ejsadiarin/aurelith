import { hillGreen, kingdomPaved, schoolGreen } from './kingdom/plan';
import { clamp, fbm2, lerp, noise2, smoothstep } from './noise';

/**
 * The Bell Coast (#239): a hill under one great tree, a bay on one side of it,
 * and on the other a big road that runs to Highbell, a white castle across an
 * arm of the sea. Pure numbers: land, sea, roads, plants, set-pieces and the
 * map all read them here. x east, z south.
 */
export const BELL = {
  /** The hill the great tree stands on. */
  hill: { x: -285, z: 625, top: 28 },
  /** The paved court before the gate. */
  court: { x: -705, z: 560, r: 46, level: 7 },
  /** The bridge over the inlet, west to east, and half its width. */
  bridge: { from: -660, to: -500, z: 560, half: 11 },
  /** The gate stands on the west side of the court and looks east. */
  gate: { x: -762, z: 560 },
  /** The rock the castle leans on. */
  rock: { x0: -854, x1: -776, z0: 462, z1: 664, top: 36 },
  /** Between bay and beach. */
  headland: { x: -168, z: 842, rx: 50, rz: 66, top: 30 },
  /** Green dunes between the road and the bay: from the hill one sees the sea over them, not the sand (#240). */
  ridge: { x0: -452, x1: -238, z: 741, half: 27 },
  /** Where the path comes down to the long causeway, and the height of its deck. */
  landing: { x: -526, z: 798, level: 3.05 },
  /** The crossroads with the tent. */
  cross: { x: -450, z: 612 },
} as const;

/** Rocks as big as houses beside the road, on the inlet's banks and in the hill's flank: x, z, size, which of the three. */
export const OUTCROPS: ReadonlyArray<readonly [number, number, number, 'a' | 'b' | 'c' | 'd']> = [
  [-418, 668, 3, 'a'], [-433, 669, 8, 'd'], [-415, 675, 1.7, 'b'], [-437, 653, 2.4, 'a'],
  // The big rock goes on along the road, lower and lower, till it is a few stones in the grass (#240).
  [-419, 680, 7, 'd'], [-409, 675.5, 2.6, 'a'], [-404, 678, 1.9, 'c'], [-401, 674.5, 1.1, 'b'],
  [-479, 604, 2.2, 'a'], [-489, 598, 3, 'a'], [-471, 609, 1.6, 'b'],
  [-318, 655, 1.7, 'a'], [-311, 660, 1.5, 'c'], [-352, 676, 1.6, 'b'],
  [-531, 521, 2.2, 'a'], [-522, 511, 3.1, 'a'], [-540, 510, 2.1, 'b'], [-529, 592, 2, 'a'], [-538, 601, 2.8, 'a'], [-524, 604, 1.8, 'b'],
];

const INLET = { x: -580, sea: -605, head: 502, narrow: 66, wide: 64 } as const;

/** Metres from the arm of the sea that reaches up to the bridge (negative on it); Infinity far from it. */
export function inletAt(x: number, z: number): number {
  if (x < -790 || x > -420 || z < 380 || z > 900) return Infinity;
  const dx = Math.abs(x - lerp(INLET.x, INLET.sea, smoothstep(600, 760, z)));
  const d = z < INLET.head ? Math.hypot(dx, z - INLET.head) - INLET.narrow : dx - lerp(INLET.narrow, INLET.wide, smoothstep(600, 800, z));
  const w = d + (noise2(x * 0.045 + 2, z * 0.045 - 6) - 0.5) * 9 * smoothstep(20, 60, Math.abs(z - BELL.bridge.z));
  // Its banks are steep and green: hardly any sand.
  return w > 0 ? w * 6 : w;
}

/** The land as the coast wants it; `h` elsewhere. `sea`: metres inland of the waterline. */
export function bellGround(x: number, z: number, h: number, sea = 100): number {
  if (x < -900 || x > -90 || z < 380 || z > 930) return h;
  const { hill, court, bridge, rock, headland, ridge, landing } = BELL;

  const hd = Math.hypot(x - hill.x, z - hill.z);
  if (hd < 78) h = lerp(h, hill.top - hd * 0.16 + (noise2(x * 0.09, z * 0.09) - 0.5) * 0.9, 1 - smoothstep(5, 76, hd));

  if (x > ridge.x0 && x < ridge.x1 && z > 700 && z < 780) {
    const off = Math.abs(z - ridge.z - (noise2(x * 0.03, 5) - 0.5) * 12);
    const along = smoothstep(ridge.x0, ridge.x0 + 60, x) * (1 - smoothstep(ridge.x1 - 48, ridge.x1, x));
    const top = lerp(13.5, 5.5, smoothstep(-335, -385, x)) + (fbm2(x * 0.03 + 3, z * 0.03, 2) - 0.5) * 6;
    h = lerp(h, Math.max(h, top), along * (1 - smoothstep(2, ridge.half, off)) * smoothstep(8, 24, sea));
  }
  const ld = Math.hypot(x - landing.x, z - landing.z);
  if (ld < 22) h = lerp(h, landing.level, 1 - smoothstep(8, 22, ld));

  const q = Math.hypot((x - headland.x) / headland.rx, (z - headland.z) / headland.rz) + (fbm2(x * 0.03, z * 0.03 + 7, 3) - 0.5) * 0.5;
  if (q < 1 && sea > 0) {
    // A green back; the pale rock that breaks out of it is `hb-cliff` (HighbellScene).
    const up = 1 - smoothstep(0.35, 1, q);
    const steps = 5;
    const s = up * steps;
    const ledge = (Math.floor(s) + smoothstep(0.25, 0.8, s - Math.floor(s))) / steps;
    // Its foot stands in the surf, never beyond it.
    h = Math.max(h, (headland.top * lerp(up, ledge, 0.18) + (noise2(x * 0.11, z * 0.11) - 0.5) * 1.5) * smoothstep(0, 14, sea));
  }

  // The rock behind the castle: a cliff toward the court, a long back toward the brook.
  if (x < rock.x1 + 12 && z > rock.z0 - 60 && z < rock.z1 + 60) {
    const wob = (fbm2(x * 0.05 + 9, z * 0.05, 3) - 0.5) * 16;
    const face = 1 - smoothstep(rock.x1 - 16, rock.x1, x + wob * 0.35);
    const back = smoothstep(rock.x0 - 6, rock.x0 + 22, x + wob * 0.5);
    const ends = smoothstep(rock.z0 - 50, rock.z0 + 22, z + wob) * (1 - smoothstep(rock.z1 - 22, rock.z1 + 50, z + wob));
    const top = rock.top + (fbm2(x * 0.021, z * 0.021 + 4, 2) - 0.5) * 16;
    h = lerp(h, Math.max(h, top), face * back * ends * smoothstep(6, 40, sea));
  }

  // The court, and level ground from it to the foot of the rock; its edge over the water is a wall.
  const cd = Math.hypot(x - court.x, z - court.z);
  const seaward = x > court.x ? 1 : 0;
  let level = 1 - smoothstep(court.r + 3, court.r + (seaward ? 8 : 34), cd);
  if (x < court.x && x > rock.x1 - 4) level = Math.max(level, 1 - smoothstep(118, 150, Math.abs(z - court.z)));
  level *= smoothstep(0, 5, sea);
  if (level > 0) h = lerp(h, court.level - 0.12, level);

  // Where the bridge lands on the near side: level past the road's last metre, or the road is graded down under the deck.
  const bx = x - (bridge.to + 7);
  if (bx > -18 && bx < 60) {
    const at = (1 - smoothstep(8, 34, Math.abs(z - bridge.z))) * smoothstep(-18, -13, bx) * (1 - smoothstep(12, 60, bx));
    h = lerp(h, court.level - 0.12, at);
  }
  return h;
}

/** On the deck of the bridge or the floor of the court or under an outcrop (m to spare)? Nothing grows there. */
export function bellPaved(x: number, z: number, spare = 0): boolean {
  if (kingdomPaved(x, z, spare)) return true;
  const { court, bridge, gate } = BELL;
  if (x > -560 && x < -300 && z > 500 && z < 700 && OUTCROPS.some(([ox, oz, k]) => Math.hypot(x - ox, z - oz) < k * 1.5 + spare)) return true;
  if (Math.hypot(x - court.x, z - court.z) < court.r + 1 + spare) return true;
  if (x > bridge.from - 4 && x < bridge.to + 5 && Math.abs(z - bridge.z) < bridge.half + spare) return true;
  return x < court.x && x > gate.x - 14 - spare && Math.abs(z - gate.z) < 62 + spare;
}

/** Lines of sight that stay open: from the hill, along the road, to the gate. Metres of plant may lean in, trunks may not. */
const VIEWS: Array<[number, number, number, number, number]> = [
  [-400, 664, -500, 648, 13],
  [-450, 612, -560, 560, 15],
  [-285, 625, -345, 735, 12],
  [-285, 625, -470, 760, 14],
  [-318, 704, -400, 712, 11],
];

/** Would a tree at (x, z) stand in one of the views? */
export function bellView(x: number, z: number): boolean {
  if (x < -620 || x > -240 || z < 520 || z > 820) return false;
  return VIEWS.some(([ax, az, bx, bz, r]) => {
    const [dx, dz] = [bx - ax, bz - az];
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
    return Math.hypot(x - ax - dx * t, z - az - dz * t) < r;
  });
}

/** How freely grass grows (0 on the paving). */
export function bellGrass(x: number, z: number): number {
  if (kingdomPaved(x, z)) return hillGreen(x, z) ? 1 : schoolGreen(x, z) ? 0.45 : 0;
  if (x < -800 || x > -490 || z < 480 || z > 640) return 1;
  const { court } = BELL;
  if (bellPaved(x, z)) return 0;
  return clamp((Math.hypot(x - court.x, z - court.z) - court.r - 1) / 3, 0, 1);
}
