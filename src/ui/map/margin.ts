/**
 * Beyond the edge of the known world (#137): what fills a wide screen at the
 * sides of the chart. South of the coast the sea runs on; north of it the land
 * ends in a sea of cloud. Both carry a chart maker's line work: inked cloud
 * banks, wave strokes and faint bearing lines.
 */
import { coastZ, WORLD_HALF } from '../../world/atlas';
import { fbm2, hash3, smoothstep } from '../../world/noise';
import { past, type Sheet } from './sheets';

type Rgb = readonly [number, number, number];

const CLOUD: Rgb = [236, 232, 214];
const CLOUD_SHADE: Rgb = [196, 205, 196];
const PAPER: Rgb = [233, 223, 196];
const SEA: Rgb = [112, 172, 178];
const SEA_FAR: Rgb = [163, 196, 186];

/** The colour of the ground past the edge; the painting fades into exactly this. */
export function marginColour(sheet: Sheet, x: number, z: number, out: number[]): number[] {
  // How far past the known land, 0 at its edge.
  const far = smoothstep(0, WORLD_HALF * 1.6, past(sheet, x, z));
  const billow = smoothstep(0.34, 0.7, fbm2(x * 0.0034 + 11, z * 0.0052 - 4, 3));
  const sea = smoothstep(-40, 50, z - coastZ(x) + (fbm2(x * 0.009, z * 0.009, 3) - 0.5) * 60);
  for (let k = 0; k < 3; k++) {
    let land = CLOUD_SHADE[k] + (CLOUD[k] - CLOUD_SHADE[k]) * billow;
    land += (PAPER[k] - land) * far * 0.8;
    const water = SEA[k] + (SEA_FAR[k] - SEA[k]) * Math.max(far, billow * 0.4);
    out[k] = land + (water - land) * sea;
  }
  return out;
}

/** Paint the washes into a small canvas that is stretched over the whole margin. */
export function* paintMargin(sheet: Sheet, ctx: CanvasRenderingContext2D): Generator<void, void> {
  const { width, height } = ctx.canvas;
  const { x0, z0, x1, z1 } = sheet.margin;
  const image = ctx.createImageData(width, height);
  const c = [0, 0, 0];
  for (let py = 0; py < height; py++) {
    const z = z0 + ((py + 0.5) / height) * (z1 - z0);
    for (let px = 0; px < width; px++) {
      const x = x0 + ((px + 0.5) / width) * (x1 - x0);
      marginColour(sheet, x, z, c);
      image.data.set([c[0], c[1], c[2], 255], (py * width + px) * 4);
    }
    yield;
  }
  ctx.putImageData(image, 0, 0);
}

interface Cloud {
  x: number;
  z: number;
  /** Half width, m. */
  w: number;
  body: Path2D;
  /** The curl drawn inside it. */
  curl: Path2D;
}

export interface MarginArt {
  clouds: Cloud[];
  waves: Path2D;
  bearings: Path2D;
}

/** One cloud bank: a flat foot and a few round heads. */
function cloud(x: number, z: number, w: number, seed: number): Cloud {
  const rnd = (k: number): number => hash3(seed, k, 3, 71);
  const body = new Path2D();
  const foot = z + w * 0.26;
  const heads: Array<[number, number, number]> = [
    [-0.62, 0.06, 0.32 + rnd(1) * 0.08],
    [-0.16, -0.16 - rnd(2) * 0.1, 0.46 + rnd(3) * 0.08],
    [0.34, -0.08, 0.38 + rnd(4) * 0.1],
    [0.7, 0.1, 0.27 + rnd(5) * 0.06],
  ];
  for (const [u, v, r] of heads) {
    const head = new Path2D();
    head.arc(x + u * w, z + v * w, r * w, 0, Math.PI * 2);
    body.addPath(head);
  }
  body.rect(x - w * 0.62, z + w * 0.05, w * 1.32, foot - z - w * 0.05);
  const curl = new Path2D();
  const [, v, r] = heads[1];
  curl.arc(x - 0.16 * w, z + v * w, r * w * 0.62, Math.PI * 0.95, Math.PI * 1.75);
  const [u2, v2, r2] = heads[2];
  curl.moveTo(x + (u2 - r2 * 0.55) * w, z + v2 * w);
  curl.arc(x + u2 * w, z + v2 * w, r2 * w * 0.55, Math.PI, Math.PI * 1.7);
  return { x, z, w, body, curl };
}

/** The line work, built once, in world metres. */
export function marginArt(sheet: Sheet): MarginArt {
  const { margin } = sheet;
  const [cx, cz] = [(sheet.x0 + sheet.x1) / 2, (sheet.z0 + sheet.z1) / 2];
  const wide = (sheet.x1 - sheet.x0) / 2;
  const clouds: Cloud[] = [];
  const waves = new Path2D();
  const CELL = 140;
  for (let j = Math.floor(margin.z0 / CELL); j <= Math.ceil(margin.z1 / CELL); j++) {
    for (let i = Math.floor(margin.x0 / CELL); i <= Math.ceil(margin.x1 / CELL); i++) {
      const x = (i + (j & 1) * 0.5 + (hash3(i, j, 1, 67) - 0.5) * 0.7) * CELL;
      const z = (j + (hash3(i, j, 2, 67) - 0.5) * 0.7) * CELL;
      const out = past(sheet, x, z);
      if (out < -110) continue;
      const pick = hash3(i, j, 3, 67);
      if (z > coastZ(x) - 120) {
        if (out < 45 || z < coastZ(x) + 40 || pick > 0.3) continue;
        for (let k = 0; k < 2; k++) {
          const wx = x + k * 26;
          const wz = z + k * 17;
          waves.moveTo(wx - 26, wz);
          waves.quadraticCurveTo(wx - 13, wz - 11, wx, wz);
          waves.quadraticCurveTo(wx + 13, wz - 11, wx + 26, wz);
        }
        continue;
      }
      // Thick along the edge, so it closes over the painting's rim; farther out in banks with open sky between.
      const edge = out < 80;
      const bank = fbm2(x * 0.0021 - 7, z * 0.0034 + 3, 2);
      // Inside the rim only a few, where they hide its straight edge.
      if (edge ? pick > (out < -40 ? 0.45 : 0.8) : bank < 0.57 || pick > 0.55) continue;
      const size = edge ? 58 + 64 * hash3(i, j, 4, 67) : 34 + 200 * Math.max(0, bank - 0.55) + 36 * hash3(i, j, 4, 67);
      clouds.push(cloud(x, z, size, i * 733 + j));
    }
  }
  clouds.sort((a, b) => a.z - b.z);

  // Bearing lines: two roses out in the margin, their rays short of the known world.
  const bearings = new Path2D();
  for (const side of [-1, 1]) {
    const x = cx + side * (wide + WORLD_HALF * 0.62);
    const z = cz + WORLD_HALF * 0.08;
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const reach = WORLD_HALF * (k % 2 ? 0.38 : 0.6);
      bearings.moveTo(x, z);
      bearings.lineTo(x + Math.cos(a) * reach, z + Math.sin(a) * reach);
    }
    for (const r of [150, 340]) {
      bearings.moveTo(x + r, z);
      bearings.arc(x, z, r, 0, Math.PI * 2);
    }
  }
  return { clouds, waves, bearings };
}

/** Over the painting, with the context in world metres; `s` is screen px a metre; the box is what is in view. */
export function drawMarginArt(ctx: CanvasRenderingContext2D, sheet: Sheet, art: MarginArt, s: number, x0: number, z0: number, x1: number, z1: number): void {
  // Nothing of it reaches this far in.
  if (x0 > sheet.x0 + 200 && x1 < sheet.x1 - 200 && z0 > sheet.z0 && z1 < sheet.z1) return;
  ctx.save();
  ctx.strokeStyle = 'rgba(112, 92, 52, 0.2)';
  ctx.lineWidth = 1 / s;
  ctx.stroke(art.bearings);
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(244, 251, 244, 0.6)';
  ctx.lineWidth = 1.2 / s;
  ctx.stroke(art.waves);
  for (const c of art.clouds) {
    if (c.x + c.w < x0 || c.x - c.w > x1 || c.z + c.w < z0 || c.z - c.w > z1) continue;
    // The outline first, then the fill over its inner half: one edge round all the heads.
    ctx.strokeStyle = 'rgba(122, 110, 82, 0.3)';
    ctx.lineWidth = 2.2 / s;
    ctx.stroke(c.body);
    ctx.fillStyle = 'rgba(242, 237, 219, 0.94)';
    ctx.fill(c.body);
    ctx.strokeStyle = 'rgba(126, 116, 90, 0.3)';
    ctx.lineWidth = 1 / s;
    ctx.stroke(c.curl);
  }
  ctx.restore();
}
