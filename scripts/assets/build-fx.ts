/**
 * Pack the baked simulations (assets-src/blender/fx) for the game:
 *
 *   npm run assets:fx            # simulate everything (minutes), then pack
 *   npm run assets:fx -- --pack  # pack what .cache/assets-src/fx already holds
 *
 * Writes public/assets/fx/<sheet>-light.webp (lit from right · above · left)
 * and <sheet>-body.webp (opacity · heat · lit from below). RGB only: an alpha
 * channel would be premultiplied on decode and lose data. Light bleeds into
 * the empty parts of each cell so filtering never pulls in black.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, statSync } from 'node:fs';
import sharp from 'sharp';

const RAW = '.cache/assets-src/fx';
const OUT = 'public/assets/fx';
const SHEETS = ['burst', 'flame', 'puff', 'jet'];
const COLS = 8;

/** Fill texels with no opacity from their neighbours, coarse to fine. */
function bleed(light: Float32Array, weight: Float32Array, n: number): void {
  if (n <= 1) return;
  const h = n >> 1;
  const cl = new Float32Array(h * h * 4);
  const cw = new Float32Array(h * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < h; x++) {
      let w = 0;
      for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const s = (y * 2 + j) * n + x * 2 + i;
        w += weight[s];
        for (let c = 0; c < 4; c++) cl[(y * h + x) * 4 + c] += light[s * 4 + c] * weight[s];
      }
      if (w > 0) for (let c = 0; c < 4; c++) cl[(y * h + x) * 4 + c] /= w;
      cw[y * h + x] = Math.min(1, w);
    }
  }
  bleed(cl, cw, h);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const s = y * n + x;
      const d = Math.min(h - 1, y >> 1) * h + Math.min(h - 1, x >> 1);
      const k = Math.min(1, weight[s] * 12);
      for (let c = 0; c < 4; c++) light[s * 4 + c] = light[s * 4 + c] * k + cl[d * 4 + c] * (1 - k);
    }
  }
}

async function pack(name: string): Promise<void> {
  const read = async (kind: string): Promise<{ data: Buffer; size: number }> => {
    const { data, info } = await sharp(`${RAW}/${name}-${kind}.png`).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    return { data, size: info.width };
  };
  const light = await read('light');
  const body = await read('body');
  const { size } = light;
  const n = size / COLS;
  const a = Buffer.alloc(size * size * 3);
  const b = Buffer.alloc(size * size * 3);
  for (let cy = 0; cy < COLS; cy++) {
    for (let cx = 0; cx < COLS; cx++) {
      const l = new Float32Array(n * n * 4);
      const w = new Float32Array(n * n);
      const at = (x: number, y: number): number => (cy * n + y) * size + cx * n + x;
      for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
          for (let c = 0; c < 4; c++) l[(y * n + x) * 4 + c] = light.data[at(x, y) * 4 + c];
          w[y * n + x] = body.data[at(x, y) * 4] / 255;
        }
      }
      bleed(l, w, n);
      for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
          const s = (y * n + x) * 4;
          const d = at(x, y);
          for (let c = 0; c < 3; c++) a[d * 3 + c] = Math.round(l[s + c]);
          b[d * 3] = body.data[d * 4];
          b[d * 3 + 1] = body.data[d * 4 + 1];
          b[d * 3 + 2] = Math.round(l[s + 3]);
        }
      }
    }
  }
  const raw = { raw: { width: size, height: size, channels: 3 as const } };
  await sharp(a, raw).webp({ quality: 88, smartSubsample: true, effort: 5 }).toFile(`${OUT}/${name}-light.webp`);
  await sharp(b, raw).webp({ nearLossless: true, quality: 60, effort: 5 }).toFile(`${OUT}/${name}-body.webp`);
  const kb = (kind: string): string => (statSync(`${OUT}/${name}-${kind}.webp`).size / 1024).toFixed(0);
  console.log(`${name}: ${size} px · light ${kb('light')} KB · body ${kb('body')} KB`);
}

async function main(): Promise<void> {
  mkdirSync(RAW, { recursive: true });
  mkdirSync(OUT, { recursive: true });
  if (!process.argv.includes('--pack')) {
    for (const name of SHEETS) {
      console.log(`simulating ${name} …`);
      execFileSync(process.env.BLENDER ?? 'blender', ['-b', '--factory-startup', '--python-exit-code', '1', '-P', 'assets-src/blender/fx/bake.py', '--', name, '--out', RAW, '--res', '112', '--size', '192'], { stdio: ['ignore', 'ignore', 'inherit'] });
    }
  }
  await Promise.all(SHEETS.map(pack));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
