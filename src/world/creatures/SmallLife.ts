import * as THREE from 'three';
import { mulberry32 } from '../noise';
import { MOOD_GLSL } from '../anime/light';
import { MOOD } from '../anime/moods';
import { OVERLAY_GLSL, overlayUniforms, waterScene } from '../anime/WaterPass';
import type { Stir } from './brain';
import { Small, type SmallKind, type Where } from './flutter';

/**
 * The small ones (#140), all made here: wings and scales are painted once on a
 * sheet, bodies are a few dozen triangles, one draw per kind. `flutter.ts` says
 * where each one is.
 */
const COUNT: Record<SmallKind, number> = { butterfly: 26, moth: 20, dragonfly: 9, koi: 16, glow: 18 };
/** Body lengths in metres: a little larger than life, to be seen from behind the hero. */
const SIZE: Record<SmallKind, number> = { butterfly: 0.17, moth: 0.15, dragonfly: 0.2, koi: 0.62, glow: 0.3 };

/* The sheet: 4 × 3 cells -------------------------------------------------- */

const CELL = 256;
const COLS = 4;
const ROWS = 3;
/** First cell and how many kinds of coat. */
const COATS: Partial<Record<SmallKind, [number, number]>> = { butterfly: [0, 4], moth: [4, 2], dragonfly: [6, 1], koi: [8, 4] };
const PLAIN = 7;

type Ctx = CanvasRenderingContext2D;

/** Right wings, root at the left edge, front up: outline of the fore and hind wing. */
function wingPaths(tail: boolean): [Path2D, Path2D] {
  const fore = new Path2D('M8 122 C 40 60, 120 14, 216 10 C 246 12, 244 44, 226 78 C 204 116, 150 138, 96 138 C 60 138, 28 132, 8 128 Z');
  const hind = new Path2D(tail
    ? 'M8 128 C 50 130, 110 134, 160 146 C 198 158, 202 188, 178 206 C 168 214, 170 228, 178 246 C 180 254, 168 254, 162 244 C 152 224, 140 222, 122 224 C 78 226, 34 188, 8 134 Z'
    : 'M8 128 C 50 130, 110 134, 164 146 C 206 158, 210 198, 176 222 C 140 244, 92 236, 62 208 C 36 184, 16 156, 8 134 Z');
  return [fore, hind];
}

function wings(g: Ctx, inner: string, outer: string, edge: string, spot: string, tail = false, vein = edge, eyes = false): void {
  for (const path of wingPaths(tail).reverse()) {
    g.save();
    g.clip(path);
    const wash = g.createRadialGradient(8, 128, 10, 8, 128, 235);
    wash.addColorStop(0, inner);
    wash.addColorStop(0.85, outer);
    g.fillStyle = wash;
    g.fillRect(0, 0, CELL, CELL);
    g.strokeStyle = vein;
    g.lineWidth = 3.2;
    for (let k = 0; k < 13; k++) {
      const a = -1.12 + k * 0.2;
      g.beginPath();
      g.moveTo(8, 128);
      g.quadraticCurveTo(8 + Math.cos(a) * 120, 128 + Math.sin(a) * 96, 8 + Math.cos(a) * 260, 128 + Math.sin(a) * 250);
      g.stroke();
    }
    // The dark hem, wide at the tip, with its row of pale dots.
    g.strokeStyle = edge;
    g.lineWidth = 34;
    g.stroke(path);
    g.restore();
  }
  g.fillStyle = spot;
  const dots: Array<[number, number, number]> = [[212, 26, 5], [224, 46, 5], [214, 68, 5], [198, 90, 4.5], [176, 108, 4], [186, 164, 5], [190, 186, 5], [174, 206, 5], [150, 218, 4.5], [122, 222, 4]];
  for (const [x, y, r] of dots) {
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
  }
  if (eyes) for (const [x, y, r] of [[150, 74, 19], [122, 186, 16]] as const) {
    for (const [k, c] of [[1, edge], [0.78, spot], [0.5, '#22305c'], [0.2, '#ffffff']] as const) {
      g.fillStyle = c;
      g.beginPath();
      g.arc(x, y, r * k, 0, 7);
      g.fill();
    }
  }
}

function dragonWings(g: Ctx): void {
  for (const path of [new Path2D('M4 104 C 60 72, 170 62, 246 76 C 256 88, 244 104, 214 110 C 140 120, 60 118, 4 110 Z'), new Path2D('M4 122 C 60 120, 160 118, 226 128 C 244 140, 226 164, 180 168 C 110 172, 40 150, 4 130 Z')]) {
    g.save();
    g.clip(path);
    g.fillStyle = 'rgba(226,246,255,0.36)';
    g.fillRect(0, 0, CELL, CELL);
    g.strokeStyle = 'rgba(70,110,140,0.9)';
    g.lineWidth = 2;
    for (let x = 6; x < 256; x += 13) {
      g.beginPath();
      g.moveTo(x, 50);
      g.lineTo(x + 12, 180);
      g.stroke();
    }
    for (let y = 70; y < 180; y += 11) {
      g.beginPath();
      g.moveTo(0, 100 + (y - 100) * 0.4);
      g.lineTo(256, y);
      g.stroke();
    }
    g.lineWidth = 6;
    g.stroke(path);
    g.restore();
  }
  g.fillStyle = 'rgba(40,60,90,0.95)';
  g.fillRect(206, 71, 24, 7);
  g.fillRect(192, 122, 22, 7);
}

/** A koi's skin: u from nose (0) to tail (1), v from belly (0, 1) over the back (0.5). */
function koiSkin(g: Ctx, base: string, back: string, patches: string[], seed: number): void {
  const rnd = mulberry32(seed);
  const wash = g.createLinearGradient(0, 0, 0, CELL);
  wash.addColorStop(0, base);
  wash.addColorStop(0.5, back);
  wash.addColorStop(1, base);
  g.fillStyle = wash;
  g.fillRect(0, 0, CELL, CELL);
  for (const colour of patches) for (let k = 0; k < 4; k++) {
    g.fillStyle = colour;
    const [x, y] = [30 + k * 54 + rnd() * 26, 128 + (rnd() - 0.5) * 56];
    g.beginPath();
    for (let i = 0; i <= 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const r = (colour === patches[0] ? 26 : 11) * (0.75 + 0.5 * rnd());
      const [px, py] = [x + Math.cos(a) * r, y + Math.sin(a) * r * 1.5];
      if (i) g.lineTo(px, py);
      else g.moveTo(px, py);
    }
    g.fill();
  }
  // Scales.
  g.strokeStyle = 'rgba(60,40,60,0.2)';
  g.lineWidth = 1.5;
  for (let x = 62; x < 230; x += 12) for (let y = 24, j = 0; y < 236; y += 12, j++) {
    g.beginPath();
    g.arc(x + (j % 2) * 6, y, 7, -1.3, 1.3);
    g.stroke();
  }
  g.fillStyle = '#191420';
  for (const y of [92, 164]) {
    g.beginPath();
    g.arc(20, y, 6, 0, 7);
    g.fill();
  }
}

function sheet(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = CELL * COLS;
  canvas.height = CELL * ROWS;
  const g = canvas.getContext('2d')!;
  const paints: Array<(g: Ctx) => void> = [
    (c) => wings(c, '#ffd27a', '#ff7a1c', '#2a1626', '#fff4dc'),
    (c) => wings(c, '#9ff4ff', '#1f7cf2', '#101a44', '#d8f6ff', false, 'rgba(20,50,130,0.5)'),
    (c) => wings(c, '#ffffff', '#ffc4dc', '#c8609a', '#ffffff', false, 'rgba(214,120,170,0.45)'),
    (c) => wings(c, '#fffbd0', '#ffd83a', '#241c30', '#7ecbff', true),
    (c) => wings(c, '#f2fff4', '#a8f0d8', '#4fae9c', '#fff6c0', true, 'rgba(90,190,170,0.5)', true),
    (c) => wings(c, '#fff4d8', '#ffd08a', '#c07a3c', '#fff8e8', false, 'rgba(190,120,60,0.45)', true),
    dragonWings,
    (c) => {
      c.fillStyle = '#ffffff';
      c.fillRect(0, 0, CELL, CELL);
    },
    (c) => koiSkin(c, '#fffaf4', '#fff2e8', ['#f2542a'], 5),
    (c) => koiSkin(c, '#fff8f0', '#fbeee6', ['#e8431f', '#231a2a'], 9),
    (c) => koiSkin(c, '#fff0c0', '#ffb92e', ['#ffd870'], 12),
    (c) => koiSkin(c, '#f4ece8', '#2b2434', ['#2b2434', '#f0582a'], 17),
  ];
  paints.forEach((paint, i) => {
    g.save();
    g.translate((i % COLS) * CELL, Math.floor(i / COLS) * CELL);
    g.beginPath();
    g.rect(0, 0, CELL, CELL);
    g.clip();
    paint(g);
    g.restore();
  });
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.flipY = false;
  t.anisotropy = 4;
  return t;
}

/* Bodies ------------------------------------------------------------------ */

/** Collects triangles: position, uv in a cell, colour, and `aPart`: 0 body, ±1 wing (side), 2 the instance's coat; y how far it moves. */
class Shape {
  private readonly pos: number[] = [];
  private readonly uv: number[] = [];
  private readonly col: number[] = [];
  private readonly part: number[] = [];
  private readonly index: number[] = [];

  add(p: [number, number, number], uv: [number, number], colour: THREE.Color, part: [number, number]): number {
    this.pos.push(...p);
    this.uv.push(...uv);
    this.col.push(colour.r, colour.g, colour.b);
    this.part.push(...part);
    return this.pos.length / 3 - 1;
  }

  /** Rows × columns of points into faces. */
  grid(rows: number, cols: number, at: (r: number, c: number) => number): void {
    const ids = Array.from({ length: rows * cols }, (_, i) => at(Math.floor(i / cols), i % cols));
    for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
      const i = r * cols + c;
      this.index.push(ids[i], ids[i + cols], ids[i + 1], ids[i + 1], ids[i + cols], ids[i + cols + 1]);
    }
  }

  /** A body along z: rings of (z, half width, half height, height of its middle). */
  tube(rings: Array<[number, number, number, number, THREE.Color?]>, colour: THREE.Color, sides = 8): void {
    this.grid(rings.length, sides + 1, (r, c) => {
      const [z, w, h, y, own] = rings[r];
      const a = (c / sides) * Math.PI * 2;
      return this.add([Math.sin(a) * w, y - Math.cos(a) * h, z], [0.5, 0.5], own ?? colour, [0, 0]);
    });
  }

  done(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aPart', new THREE.Float32BufferAttribute(this.part, 2));
    g.setIndex(this.index);
    g.computeVertexNormals();
    return g;
  }
}

const c = (hex: number): THREE.Color => new THREE.Color(hex);
const WHITE = c(0xffffff);

function pairOfWings(s: Shape, wide: number, deep: number, at: number, y: number): void {
  for (const side of [1, -1]) s.grid(5, 5, (r, k) => {
    const [u, v] = [k / 4, r / 4];
    // Slightly cupped, so light runs over it.
    return s.add([side * u * wide, y + 0.05 * wide * Math.sin(u * 3), at + (0.5 - v) * deep], [0.01 + u * 0.98, 0.01 + v * 0.98], WHITE, [side, u]);
  });
}

function flutterer(body: number, belly: number): THREE.BufferGeometry {
  const s = new Shape();
  const [dark, pale] = [c(body), c(belly)];
  s.tube([[-0.34, 0, 0, -0.02], [-0.3, 0.02, 0.02, -0.018, pale], [-0.12, 0.034, 0.034, -0.008, dark], [0.02, 0.03, 0.03, 0], [0.1, 0.046, 0.046, 0.006, pale], [0.2, 0.036, 0.036, 0.008], [0.24, 0.02, 0.02, 0.01], [0.28, 0.034, 0.032, 0.012, dark], [0.33, 0, 0, 0.01]], dark, 7);
  for (const side of [1, -1]) s.grid(2, 2, (r, k) => s.add([side * (0.012 + r * 0.1) + k * 0.007, 0.02 + r * 0.07, 0.31 + r * 0.17], [0.5, 0.5], dark, [0, 0]));
  pairOfWings(s, 0.72, 0.86, 0.02, 0.015);
  return s.done();
}

function darter(): THREE.BufferGeometry {
  const s = new Shape();
  const [body, ring, eye] = [WHITE, c(0x5a7a90), c(0x2a4a48)];
  const rings: Array<[number, number, number, number, THREE.Color?]> = [[-0.86, 0, 0, 0]];
  for (let k = 0; k < 7; k++) rings.push([-0.84 + k * 0.125, 0.022, 0.022, 0, ring], [-0.76 + k * 0.125, 0.026, 0.026, 0]);
  rings.push([0.06, 0.05, 0.055, 0.005], [0.18, 0.066, 0.07, 0.01], [0.28, 0.04, 0.04, 0.01], [0.31, 0.062, 0.05, 0.012, eye], [0.37, 0.07, 0.052, 0.012, eye], [0.42, 0, 0, 0.01, eye]);
  s.tube(rings, body, 8);
  pairOfWings(s, 0.95, 1.1, 0.12, 0.05);
  return s.done();
}

function koiBody(): THREE.BufferGeometry {
  const s = new Shape();
  // z, half width, half height, along the skin.
  const rings: Array<[number, number, number]> = [[0.5, 0.004, 0.004], [0.485, 0.042, 0.034], [0.44, 0.076, 0.064], [0.36, 0.104, 0.094], [0.22, 0.118, 0.118], [0.06, 0.112, 0.12], [-0.1, 0.09, 0.104], [-0.24, 0.06, 0.076], [-0.34, 0.034, 0.05], [-0.4, 0.02, 0.046]];
  s.grid(rings.length, 13, (r, k) => {
    const [z, w, h] = rings[r];
    const a = (k / 12) * Math.PI * 2;
    return s.add([Math.sin(a) * w, -Math.cos(a) * h, z], [0.02 + 0.92 * ((0.5 - z) / 0.9), k / 12], WHITE, [2, 0]);
  });
  const fin = (a: [number, number, number], b: [number, number, number], d: [number, number, number], e: [number, number, number]): void => s.grid(3, 3, (r, k) => {
    const [u, v] = [k / 2, r / 2];
    const p = [0, 1, 2].map((i) => (a[i] * (1 - u) + b[i] * u) * (1 - v) + (d[i] * (1 - u) + e[i] * u) * v) as [number, number, number];
    return s.add(p, [0.84 + 0.08 * u, 0.06 + 0.06 * v], c(0xfff2ec), [2, v * 0.6]);
  });
  // The forked tail, the back fin, and the pairs below.
  fin([0, 0.045, -0.39], [0, 0, -0.4], [0, 0.15, -0.66], [0, 0.02, -0.53]);
  fin([0, 0, -0.4], [0, -0.045, -0.39], [0, -0.02, -0.53], [0, -0.13, -0.64]);
  fin([0, 0.11, 0.14], [0, 0.09, -0.12], [0, 0.2, 0.05], [0, 0.13, -0.19]);
  for (const side of [1, -1]) {
    fin([side * 0.1, -0.045, 0.3], [side * 0.1, -0.05, 0.22], [side * 0.27, -0.08, 0.2], [side * 0.2, -0.08, 0.1]);
    fin([side * 0.07, -0.08, 0.0], [side * 0.06, -0.08, -0.06], [side * 0.15, -0.13, -0.06], [side * 0.1, -0.12, -0.13]);
  }
  return s.done();
}

/** Bell and threads of a drifting light: aPart.x 0 bell (y: down it), 1 thread (y: down it). */
function lantern(): THREE.BufferGeometry {
  const s = new Shape();
  s.grid(9, 21, (r, k) => {
    const [v, a] = [r / 8, (k / 20) * Math.PI * 2];
    const t = v * 1.75;
    const lobes = 1 + 0.06 * Math.cos(a * 8) * v * v;
    return s.add([Math.sin(a) * Math.sin(t) * 0.5 * lobes, Math.cos(t) * 0.42, Math.cos(a) * Math.sin(t) * 0.5 * lobes], [k / 20, v], WHITE, [0, v]);
  });
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const r0 = i % 3 === 0 ? 0.12 : 0.36;
    const long = i % 3 === 0 ? 1.7 : 1.05 + 0.25 * Math.sin(i * 5);
    s.grid(9, 2, (r, k) => s.add([Math.sin(a) * r0 + (k - 0.5) * Math.cos(a) * 0.05, -0.02 - (r / 8) * long, Math.cos(a) * r0 - (k - 0.5) * Math.sin(a) * 0.05], [k, r / 8], WHITE, [1, r / 8]));
  }
  return s.done();
}

/* Drawn ------------------------------------------------------------------- */

const HUES = [0x37b7c9, 0xd9483b, 0x4a8fe0, 0x5fae4a].map(c);
const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();

/** Wings turn on the body's line; a fish bends along its own. */
function moved(shader: { vertexShader: string; fragmentShader: string }, fish: boolean): void {
  shader.vertexShader = `attribute vec2 aPart;\nattribute vec4 aLife;\nvarying float vGlow;\n${shader.vertexShader}`
    .replace('#include <beginnormal_vertex>', fish
      ? `#include <beginnormal_vertex>
        float back = 0.5 - position.z;
        float bend = 0.16 * back * back;
        float swing = sin(aLife.x - position.z * 4.2);`
      : `#include <beginnormal_vertex>
        float side = aPart.x;
        float lift = aLife.x * 1.45;
        float cl = cos(lift), sl = sin(lift);
        if (side != 0.0) objectNormal = normalize(vec3(objectNormal.x * cl - side * objectNormal.y * sl, side * objectNormal.x * sl + objectNormal.y * cl, objectNormal.z));`)
    .replace('#include <begin_vertex>', fish
      ? 'vec3 transformed = position;\ntransformed.x += swing * bend + aPart.y * swing * 0.05;\nvGlow = aLife.w;'
      : `vec3 transformed = position;
        if (side != 0.0) {
          float out_ = abs(position.x);
          transformed.x = side * out_ * cl;
          transformed.y = position.y + out_ * sl;
        }
        vGlow = aLife.w * step(0.5, abs(side));`)
    // The tint is the body's; wings keep their own colours.
    .replace('#include <color_vertex>', `#include <color_vertex>${fish ? '' : '\n        if (aPart.x != 0.0) vColor.rgb = color.rgb;'}`)
    .replace('#include <uv_vertex>', `#include <uv_vertex>
        float cell = aPart.x != 0.0 ? aLife.y : ${PLAIN.toFixed(1)};
        vMapUv = (vec2(mod(cell, ${COLS.toFixed(1)}), floor(cell / ${COLS.toFixed(1)})) + clamp(uv, 0.004, 0.996)) / vec2(${COLS.toFixed(1)}, ${ROWS.toFixed(1)});`);
  shader.fragmentShader = `varying float vGlow;\n${shader.fragmentShader}`.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * vGlow;');
}

interface Flock {
  kind: SmallKind;
  mesh: THREE.InstancedMesh;
  life: THREE.InstancedBufferAttribute;
  all: Small[];
}

export class SmallLife {
  readonly group = new THREE.Group();
  private readonly flocks: Flock[] = [];
  private readonly sheet = sheet();

  constructor(private readonly where: Where) {
    this.group.name = 'small-life';
    const shapes: Record<SmallKind, () => THREE.BufferGeometry> = {
      butterfly: () => flutterer(0x2c2028, 0x6a5048), moth: () => flutterer(0xe8d8c0, 0xfff6e4), dragonfly: darter, koi: koiBody, glow: lantern,
    };
    (Object.keys(COUNT) as SmallKind[]).forEach((kind, k) => {
      const rnd = mulberry32(900 + k * 31);
      const count = COUNT[kind];
      const geometry = shapes[kind]();
      const life = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute('aLife', life);
      const mesh = new THREE.InstancedMesh(geometry, kind === 'glow' ? this.glowing() : this.painted(kind), count);
      mesh.name = `small-${kind}`;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      const all = Array.from({ length: count }, () => new Small(kind, rnd));
      const [first, kinds] = COATS[kind] ?? [PLAIN, 1];
      all.forEach((one, i) => {
        life.setXYZW(i, 0, first + (i % kinds), one.seed, 0);
        if (kind === 'dragonfly') mesh.setColorAt(i, HUES[i % HUES.length]);
      });
      if (kind === 'glow') {
        mesh.renderOrder = 8;
        waterScene.add(mesh);
      } else this.group.add(mesh);
      this.flocks.push({ kind, mesh, life, all });
    });
  }

  private painted(kind: SmallKind): THREE.Material {
    const fish = kind === 'koi';
    const material = new THREE.MeshStandardMaterial({ map: this.sheet, vertexColors: true, roughness: fish ? 0.35 : 0.8, metalness: 0, side: THREE.DoubleSide, alphaTest: 0.34 });
    material.onBeforeCompile = (shader) => moved(shader, fish);
    material.customProgramCacheKey = () => `aurelith-small-${fish ? 'fish' : 'wing'}-2`;
    return material;
  }

  /** Whisperwood's drifting lights: over the finished frame, like all that has no body. */
  private glowing(): THREE.Material {
    return new THREE.ShaderMaterial({
      name: 'small-glow',
      uniforms: { ...overlayUniforms, uMood: { value: MOOD } },
      vertexShader: /* glsl */ `
        uniform vec4 uMood[${MOOD.length / 4}];
        attribute vec2 aPart;
        attribute vec4 aLife;
        varying vec3 vN;
        varying vec3 vEye;
        varying vec2 vPart;
        varying vec2 vUv;
        varying vec2 vLife;
        void main() {
          float t = uMood[6].z;
          vec3 p = position;
          float beat = aLife.x;
          if (aPart.x < 0.5) {
            // The bell closes from its rim.
            float rim = aPart.y * aPart.y;
            p.xz *= 1.0 + 0.2 * (beat - 0.5) * (0.4 + rim);
            p.y += 0.1 * (0.5 - beat) * (1.0 - rim);
          } else {
            float d = aPart.y;
            p.x += d * 0.16 * sin(t * 1.1 + d * 5.0 + aLife.z * 30.0 + position.z * 6.0);
            p.z += d * 0.16 * cos(t * 0.9 + d * 4.0 + aLife.z * 20.0 + position.x * 6.0);
          }
          vec4 w = instanceMatrix * vec4(p, 1.0);
          vN = normalize(mat3(instanceMatrix) * normal);
          vEye = normalize(cameraPosition - w.xyz);
          vPart = aPart;
          vUv = uv;
          vLife = aLife.zw;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        ${OVERLAY_GLSL}
        varying vec3 vN;
        varying vec3 vEye;
        varying vec2 vPart;
        varying vec2 vUv;
        varying vec2 vLife;
        void main() {
          if (overlayHidden()) discard;
          float edge = pow(1.0 - abs(dot(normalize(vN), normalize(vEye))), 1.6);
          vec3 cool = mix(vec3(0.25, 0.95, 0.95), vec3(0.62, 0.55, 1.0), step(0.55, vLife.x));
          vec3 col;
          if (vPart.x < 0.5) {
            float ribs = pow(0.5 + 0.5 * cos(vUv.x * 50.265), 6.0) * vPart.y;
            float hem = smoothstep(0.86, 0.98, vPart.y);
            col = cool * (0.16 + 0.95 * edge + 0.3 * ribs + 0.7 * hem) + vec3(1.0, 0.92, 0.7) * 0.6 * pow(1.0 - vPart.y, 4.0);
          } else {
            float thin = 1.0 - abs(vUv.x - 0.5) * 2.0;
            col = cool * 0.75 * thin * (1.0 - vPart.y);
          }
          gl_FragColor = vec4(col * vLife.y, 1.0);
        }`,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
  }

  set visible(on: boolean) {
    this.group.visible = on;
    for (const f of this.flocks) if (f.kind === 'glow') f.mesh.visible = on;
  }

  update(dt: number, stir: Stir, dark: number): void {
    for (const { kind, mesh, life, all } of this.flocks) {
      let any = false;
      for (let i = 0; i < all.length; i++) {
        const one = all[i];
        one.update(Math.min(dt, 0.1), stir, this.where);
        const size = SIZE[kind] * (0.8 + 0.45 * one.seed) * (kind === 'glow' ? 1 : one.shown);
        if (one.shown > 0.02) any = true;
        _q.setFromEuler(_e.set(-one.pitch, one.yaw, one.roll, 'YXZ'));
        mesh.setMatrixAt(i, _m.compose(_p.set(one.x, one.y, one.z), _q, _s.setScalar(Math.max(1e-4, one.shown > 0.02 ? size : 0))));
        life.setX(i, one.wing);
        // Moths carry a light of their own; the drifting ones are nothing else.
        life.setW(i, kind === 'glow' ? one.shown * (0.75 + 0.35 * one.wing) : kind === 'moth' ? 0.12 + 0.3 * dark : 0);
      }
      mesh.count = any ? all.length : 0;
      if (!any) continue;
      mesh.instanceMatrix.needsUpdate = life.needsUpdate = true;
    }
  }

  /** Debug and checks. */
  list(): Array<{ kind: SmallKind; x: number; y: number; z: number; yaw: number; state: string; shown: number }> {
    return this.flocks.flatMap(({ kind, all }) => all.map((o) => ({ kind, x: o.x, y: o.y, z: o.z, yaw: o.yaw, state: o.state, shown: o.shown })));
  }

  dispose(): void {
    for (const { mesh } of this.flocks) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      mesh.dispose();
    }
    this.sheet.dispose();
  }
}
