import { inland, landDistance, rimAt, RIVERS } from '../atlas';
import { hash3 } from '../noise';
import { spurDistance } from '../Terrain';
import { PIER_X } from './swash';

/** Where the big scenery of the outer lands stands (#136): pure, so the plants keep clear of it. */

/** The pier: x, the z of its landward end, how far it runs out, the height of its deck. */
export const PIER = ((): { x: number; z: number; length: number; deck: number } => {
  const x = PIER_X;
  let z = 780;
  while (inland(x, z) > 24) z += 1;
  return { x, z, length: 52, deck: 1.2 };
})();

/** On its boards or its head (m to spare)? */
export function onPier(x: number, z: number, spare = 0): boolean {
  const out = z - PIER.z;
  const wide = out > PIER.length - 0.5 ? 3.7 : 1.35;
  return Math.abs(x - PIER.x) < wide + spare && out > -spare && out < PIER.length + 6.4 + spare;
}

export const LIGHTHOUSE = { x: 500, z: 962 } as const;

/** The temple's height in the Cloudsea Peaks. */
export const SKY_TEMPLE = { x: -808, z: -769 } as const;

export interface Pillar {
  kind: number;
  x: number;
  z: number;
  yaw: number;
  scale: number;
  /** Radius at the foot, m. */
  r: number;
}

const FOOT = [17, 12, 21];

/** Columns of rock round the road up and the temple: near enough to stand over it, never on it. */
export const PILLARS: Pillar[] = ((): Pillar[] => {
  const out: Pillar[] = [];
  for (let k = 0; k < 420 && out.length < 40; k++) {
    const x = -1190 + 700 * hash3(k, 1, 0, 5);
    const z = -1110 + 640 * hash3(k, 2, 0, 5);
    const kind = Math.floor(hash3(k, 3, 0, 5) * 3);
    const scale = 0.7 + 0.75 * hash3(k, 4, 0, 5) ** 1.6;
    const r = FOOT[kind] * scale * 1.12;
    if (landDistance('peaks', x, z) > 0.97 || rimAt(x, z) > 0.1 || spurDistance(x, z) < r + 30) continue;
    if (RIVERS.some((v) => v.nodes.some((n) => Math.hypot(n.x - x, n.z - z) < r + 24))) continue;
    if (out.some((p) => Math.hypot(p.x - x, p.z - z) < (p.r + r) * 1.25 + 8)) continue;
    out.push({ kind, x, z, yaw: hash3(k, 5, 0, 5) * 6.28, scale, r });
  }
  return out;
})();
