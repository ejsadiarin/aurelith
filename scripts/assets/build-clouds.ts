/**
 * Bakes heaped clouds (ray-marched on the GPU) into sprites any sun can light.
 * R = lit from the right, G = lit from the left, B = lit from above, A = cover.
 *   ./node_modules/.bin/tsx scripts/assets/build-clouds.ts   → assets-src/textures/world/clouds.png (4 × 2)
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { closeBrowser, launchChromium } from '../lib/harness';

const W = 1024;
const H = 640;
const FRAG = `#version 300 es
precision highp float;
uniform vec4 uBall[48];
uniform int uCount;
uniform float uSeed;
uniform vec3 uLight;
uniform vec2 uSpan;
uniform float uFray;
in vec2 vUv;
out vec4 frag;
float h1(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
vec3 h3(vec3 p) { return vec3(h1(p), h1(p + 17.3), h1(p + 41.7)); }
float vn(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h1(i), h1(i + vec3(1,0,0)), f.x), mix(h1(i + vec3(0,1,0)), h1(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h1(i + vec3(0,0,1)), h1(i + vec3(1,0,1)), f.x), mix(h1(i + vec3(0,1,1)), h1(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float worley(vec3 p) {
  vec3 i = floor(p), f = fract(p); float d = 1.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 o = vec3(x, y, z); vec3 r = o + h3(i + o) - f; d = min(d, dot(r, r));
  }
  return sqrt(d);
}
float shape(vec3 p) {
  float s = 0.0;
  for (int i = 0; i < uCount; i++) { vec3 q = p - uBall[i].xyz; q.z *= 0.9; s += exp(-(length(q) - uBall[i].w) * 5.0); }
  return -log(max(s, 1e-9)) / 5.0;
}
float density(vec3 p, bool fine) {
  float d = shape(p);
  if (d > 0.9) return 0.0;
  vec3 q = p + uSeed * 3.1;
  float warp = vn(q * 0.9) - 0.5;
  // Billows: rounded heads, sharp folds between them.
  float b = (1.0 - worley(q * 1.05 + warp * 0.8)) * 0.6 + (1.0 - worley(q * 2.3 + warp)) * 0.28;
  if (fine) b += (1.0 - worley(q * 5.1)) * 0.13 + (vn(q * 11.0) - 0.5) * 0.07;
  float base = smoothstep(0.0, 0.5, p.y - 0.05 + warp * 0.3);
  float e = -(d + 0.62 - b * 1.05);
  // Wisps where the cloud thins out: at the flanks and under the belly.
  float thin = (vn(q * vec3(1.6, 3.4, 1.6)) + vn(q * vec3(4.0, 7.0, 4.0)) * 0.5) * uFray;
  return clamp((e - thin * (1.0 - base) * 0.6) * 7.0, 0.0, 1.0) * mix(0.25, 1.0, base);
}
float lightAt(vec3 p, vec3 l) {
  float t = 0.0, s = 0.07;
  for (int i = 0; i < 9; i++) { t += density(p + l * s, i < 4) * s * 0.55; s *= 1.42; }
  // Two lobes: a bright skin and a slow glow through the mass.
  return exp(-t * 5.2) * 0.72 + exp(-t * 0.95) * 0.28;
}
void main() {
  vec3 ro = vec3((vUv.x - 0.5) * uSpan.x, vUv.y * uSpan.y - 0.55, 4.2);
  float a = 0.0; vec3 lit = vec3(0.0);
  float dt = 0.05;
  float jit = h1(vec3(gl_FragCoord.xy, 3.0)) * dt;
  vec3 R = normalize(vec3(0.82, 0.5, 0.35)), L = normalize(vec3(-0.82, 0.5, 0.35)), U = normalize(vec3(0.0, 1.0, 0.25));
  for (int i = 0; i < 170; i++) {
    vec3 p = ro - vec3(0.0, 0.0, jit + float(i) * dt);
    float d = density(p, true);
    if (d > 0.01) {
      float k = 1.0 - exp(-d * dt * 9.0);
      vec3 c = vec3(lightAt(p, R), lightAt(p, L), lightAt(p, U));
      lit += c * k * (1.0 - a);
      a += k * (1.0 - a);
      if (a > 0.985) break;
    }
  }
  vec2 rim = smoothstep(vec2(0.0), vec2(0.05, 0.07), vUv) * smoothstep(vec2(0.0), vec2(0.05), 1.0 - vUv);
  frag = vec4(a > 0.0 ? lit / a : vec3(1.0), a * rim.x * rim.y);
}`;

/** Big masses only: [half width, height, towers, fray]. */
const SHAPES: Array<[number, number, number, number]> = [
  [2.9, 3.3, 4, 0.5],
  [3.6, 2.2, 6, 0.6],
  [1.9, 3.9, 3, 0.5],
  [4.1, 1.5, 7, 0.9],
  [3.1, 2.8, 5, 0.6],
  [3.8, 2.9, 5, 0.5],
  [2.4, 1.9, 3, 0.9],
  [4.3, 0.9, 7, 1.2],
];

function heap(index: number): number[] {
  let s = 1234 + index * 977;
  const rnd = (): number => ((s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0) / 4294967296;
  const [wide, tall, towers] = SHAPES[index];
  const out: number[] = [];
  const add = (x: number, y: number, z: number, r: number): void => void (out.length < 48 * 4 && out.push(x, y, z, r));
  const peak = (rnd() - 0.5) * 0.7;
  for (let k = 0; k < towers; k++) {
    const t = towers === 1 ? 0 : (k / (towers - 1)) * 2 - 1;
    const rise = tall * Math.max(0.2, 1 - Math.abs(t - peak) ** 1.25) * (0.75 + rnd() * 0.35);
    let r = 0.85 * (1 - 0.35 * Math.abs(t)) * (0.85 + rnd() * 0.3);
    let y = r * 0.55;
    let x = t * wide * 0.78;
    while (y < rise) {
      add(x, y, (rnd() - 0.5) * 0.7, r);
      add(x + (rnd() < 0.5 ? -1 : 1) * r * 0.75, y - r * 0.2, (rnd() - 0.2) * 0.7, r * 0.72);
      y += r * 0.8;
      x += (rnd() - 0.5) * 0.35;
      r *= 0.86;
    }
  }
  for (let i = 0; i < 6; i++) add((rnd() * 2 - 1) * wide * 0.98, 0.2 + rnd() * 0.2, (rnd() - 0.5) * 0.5, 0.28 + rnd() * 0.3);
  return out;
}

const browser = await launchChromium(false);
const page = await browser.newPage({ viewport: { width: 400, height: 300 } });
await page.evaluate('globalThis.__name = (f) => f');
page.on('console', (m) => console.log(m.text()));
const tiles: Buffer[] = [];
for (let i = 0; i < SHAPES.length; i++) {
  const data = await page.evaluate(
    ({ W, H, FRAG, balls, seed, fray, high }) => {
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const gl = canvas.getContext('webgl2', { premultipliedAlpha: false, preserveDrawingBuffer: true })!;
      const sh = (type: number, src: string): WebGLShader => {
        const s = gl.createShader(type)!;
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.log(gl.getShaderInfoLog(s));
        return s;
      };
      const p = gl.createProgram()!;
      gl.attachShader(p, sh(gl.VERTEX_SHADER, '#version 300 es\nout vec2 vUv; void main(){ vec2 q = vec2((gl_VertexID<<1)&2, gl_VertexID&2); vUv = q; gl_Position = vec4(q*2.0-1.0,0,1); }'));
      gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(p);
      gl.useProgram(p);
      gl.uniform4fv(gl.getUniformLocation(p, 'uBall'), new Float32Array([...balls, ...new Array(192 - balls.length).fill(0)]));
      gl.uniform1i(gl.getUniformLocation(p, 'uCount'), balls.length / 4);
      gl.uniform1f(gl.getUniformLocation(p, 'uSeed'), seed);
      gl.uniform1f(gl.getUniformLocation(p, 'uFray'), fray);
      const span = high;
      gl.uniform2f(gl.getUniformLocation(p, 'uSpan'), span, (span * H) / W);
      gl.enable(gl.SCISSOR_TEST);
      // In strips, so no single draw runs long.
      for (let y = 0; y < H; y += 32) {
        gl.scissor(0, y, W, 32);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.finish();
      }
      const px = new Uint8Array(W * H * 4);
      gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
      let s = '';
      for (let k = 0; k < px.length; k += 32768) s += String.fromCharCode(...px.subarray(k, k + 32768));
      return btoa(s);
    },
    { W, H, FRAG, balls: heap(i), seed: i + 1, fray: SHAPES[i][3], high: Math.max(SHAPES[i][0] * 2 + 0.7, 6.6) },
  );
  tiles.push(await sharp(Buffer.from(data, 'base64'), { raw: { width: W, height: H, channels: 4 } }).flip().png().toBuffer());
}
await closeBrowser(browser);
mkdirSync('assets-src/textures/world', { recursive: true });
const atlas = Buffer.alloc(W * 4 * H * 2 * 4);
for (let i = 0; i < 8; i++) {
  const raw = await sharp(tiles[i]).raw().toBuffer();
  for (let y = 0; y < H; y++) raw.copy(atlas, ((Math.floor(i / 4) * H + y) * W * 4 + (i % 4) * W) * 4, y * W * 4, (y + 1) * W * 4);
}
await sharp(atlas, { raw: { width: W * 4, height: H * 2, channels: 4 } }).png().toFile('assets-src/textures/world/clouds.png');
console.log('clouds.png');
