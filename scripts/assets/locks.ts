/** Locks of hair for the horse's mane, forelock and tail (#140): flat, tapered, each hung on the bones it grows from. */
import type { V3 } from './heads';

export interface Lock {
  points: V3[];
  /** Half its width and half its thickness (m), and the way the width lies. */
  wide: number;
  thin: number;
  flat: V3;
  /** Shares by bone name, per point. */
  hang: Array<Record<string, number>>;
}

const rand = (n: number): number => {
  const s = Math.sin(n * 91.73 + 17.1) * 43758.5453;
  return s - Math.floor(s);
};
/** Between the two bones round z. */
const between = (z: number, bones: ReadonlyArray<readonly [string, number]>): Record<string, number> => {
  for (let i = 1; i < bones.length; i++) {
    const [[a, za], [b, zb]] = [bones[i - 1], bones[i]];
    const t = (z - za) / (zb - za);
    if (t <= 0) return { [a]: 1 };
    if (t < 1) return { [a]: 1 - t, [b]: t };
  }
  return { [bones[bones.length - 1][0]]: 1 };
};
const NECK = [['spine_3', 0.31], ['spine_4', 0.53], ['spine_5', 0.74], ['spine_6', 0.9], ['head', 1.08]] as const;
const TAIL = [['tail_1', -0.7], ['tail_2', -1.0], ['tail_3', -1.35], ['tail_4', -1.68]] as const;
/** The crest of the neck: height over z. */
const CREST: ReadonlyArray<readonly [number, number]> = [[0.4, 1.5], [0.58, 1.665], [0.76, 1.775], [0.92, 1.88], [1.08, 1.93], [1.16, 1.925]];
const crest = (z: number): number => {
  for (let i = 1; i < CREST.length; i++) if (z <= CREST[i][0]) {
    const [[a, ya], [b, yb]] = [CREST[i - 1], CREST[i]];
    return ya + ((yb - ya) * Math.max(0, z - a)) / (b - a);
  }
  return CREST[CREST.length - 1][1];
};

export function horseHair(): Lock[] {
  const out: Lock[] = [];
  // The mane falls to the left, with a few locks strayed to the right.
  const count = 46;
  for (let i = 0; i < count; i++) {
    const z = 0.43 + (0.71 * i) / (count - 1);
    const side = i % 4 === 3 ? -1 : 1;
    const long = (0.27 + 0.12 * rand(i)) * (side < 0 ? 0.6 : 1) * (z < 0.55 ? 0.7 : 1);
    const neck = 0.125 + 0.1 * Math.max(0, 0.85 - z) * 2;
    const [y, sway] = [crest(z), (rand(i + 60) - 0.5) * 0.07];
    const points = [0, 0.1, 0.28, 0.5, 0.75, 1].map((t): V3 => [
      side * ([0, 0.055, 0.6 * neck + 0.03, neck + 0.015, neck + 0.03, neck + 0.028][Math.round(t < 0.2 ? t * 10 : t < 0.4 ? 2 : t < 0.6 ? 3 : t < 0.9 ? 4 : 5)] + 0.012 * rand(i + 9)),
      y + 0.012 - long * Math.max(0, t - 0.05),
      z - 0.09 * t * t + sway * t + 0.012 * Math.sin(t * 7 + i),
    ]);
    const h = between(z, NECK);
    out.push({ points, wide: 0.026 + 0.012 * rand(i + 30), thin: 0.009, flat: [0, 0, 1], hang: points.map(() => h) });
  }
  // The forelock, between the ears and down the brow.
  for (let i = 0; i < 7; i++) {
    const x = (i - 3) * 0.013;
    const long = 0.8 + 0.4 * rand(i + 80);
    const points = [[0, 1.925, 1.13], [0, 1.925, 1.215], [0, 1.865, 1.285], [0, 1.79, 1.328], [0, 1.79 - 0.1 * long, 1.375]].map(([, y, z], k): V3 => [x * (0.6 + k * 0.32), y, z + 0.006]);
    out.push({ points, wide: 0.017, thin: 0.008, flat: [1, 0, 0], hang: points.map(() => ({ head: 1 })) });
  }
  // The tail: a full sheaf round the dock, longest in the middle.
  for (let i = 0; i < 34; i++) {
    const a = i * 2.39996;
    const [ring, from] = [0.35 + 0.65 * rand(i + 120), -0.66 - 0.34 * rand(i + 140)];
    const to = -2.04 + 0.3 * rand(i + 160);
    const points = [0, 0.2, 0.42, 0.64, 0.84, 1].map((t, k): V3 => {
      const r = [0.035, 0.085, 0.115, 0.115, 0.085, 0.045][k] * ring;
      const z = from + (to - from) * t;
      return [Math.cos(a + t * 0.5) * r, 1.385 + Math.sin(a + t * 0.5) * r * 0.95, z];
    });
    out.push({ points, wide: 0.034, thin: 0.012, flat: [-Math.sin(a), Math.cos(a), 0], hang: points.map((p) => between(p[2], TAIL)) });
  }
  return out;
}
