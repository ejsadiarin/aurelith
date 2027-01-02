import { breeze } from './masonry';
import * as THREE from 'three';
import { Pass } from 'postprocessing';
import { MOOD_GLSL } from './light';
import { HARBOUR } from '../kingdom/harbour';
import { KINGDOM } from '../kingdom/plan';
import { gloom } from './gloom';
import { LAMPS, MOOD, mood, type MoodId } from './moods';

/**
 * Light you can feel in the air (#135), over the finished frame:
 *
 * - `glow`: a map round the eye of every small light (glowcaps, crystals,
 *   lanterns, windows, the hero's footsteps on moss), hundreds at once. Each
 *   pixel knows its place in the world from the depth, so ground, trunks and
 *   people take the light of what glows beside them;
 * - the ray to each pixel is walked through that map and through beams of
 *   moon or sun, so mist lights up round a lamp and shafts stand in the wood;
 * - a polished floor (`ways.ts` keeps its polish in the picture's alpha) mirrors what the screen shows above it,
 *   drawn out into soft streaks as worn stone does;
 * - shadows of drifting clouds cross the land, and the northern lights play
 *   over the snow.
 */
interface Air {
  /** Light on surfaces, light in the mist. */
  surface: number;
  mist: number;
  /** Beams: strength, and how many to the metre. */
  shafts: number;
  beam: number;
  /** Cloud shadows; northern lights on the ground. */
  clouds: number;
  aurora: number;
  /** The hero's steps light the ground. */
  steps: number;
}
const AIR: Record<MoodId, Air> = {
  skyfall: { surface: 0.3, mist: 0.5, shafts: 0.11, beam: 0.05, clouds: 0.5, aurora: 0, steps: 0 },
  beach: { surface: 0.3, mist: 0.4, shafts: 0, beam: 0.05, clouds: 0.4, aurora: 0, steps: 0 },
  sakura: { surface: 0.4, mist: 0.6, shafts: 0.08, beam: 0.07, clouds: 0.36, aurora: 0, steps: 0 },
  hearth: { surface: 0.1, mist: 0.4, shafts: 0.04, beam: 0.06, clouds: 0.2, aurora: 0, steps: 0 },
  glowcap: { surface: 1.5, mist: 0.75, shafts: 0.7, beam: 0.16, clouds: 0, aurora: 0, steps: 1 },
  aurora: { surface: 0.5, mist: 0.7, shafts: 0, beam: 0.1, clouds: 0, aurora: 0.85, steps: 0.35 },
  cloudsea: { surface: 0.4, mist: 0.6, shafts: 0.2, beam: 0.022, clouds: 0.62, aurora: 0, steps: 0 },
  grounds: { surface: 0, mist: 0, shafts: 0, beam: 0.05, clouds: 0, aurora: 0, steps: 0 },
  coast: { surface: 0.3, mist: 0.36, shafts: 0.05, beam: 0.05, clouds: 0.62, aurora: 0, steps: 0 },
  // #299: the sun stands in the mist between the trunks.
  amber: { surface: 0.25, mist: 0.45, shafts: 0.6, beam: 0.15, clouds: 0, aurora: 0, steps: 0 },
};
/** What the hours change (#138). By night every small light tells, and mist holds it. */
const NIGHT: Partial<Record<MoodId, Partial<Air>>> = {
  skyfall: { surface: 1.25, mist: 0.8, shafts: 0.06, clouds: 0 },
  beach: { surface: 1.1, mist: 0.6, clouds: 0 },
  coast: { surface: 1.15, mist: 0.6, shafts: 0, clouds: 0 },
  sakura: { surface: 1.25, mist: 0.9, shafts: 0.1, clouds: 0 },
  hearth: { surface: 0.6, mist: 0.65, shafts: 0, clouds: 0 },
  cloudsea: { surface: 1, mist: 0.7, shafts: 0.1, clouds: 0.1 },
  amber: { surface: 1.4, mist: 0.9, shafts: 0.3, steps: 1 },
};
/** Low sun: long beams. */
const LOW: Partial<Record<MoodId, Partial<Air>>> = {
  skyfall: { shafts: 0.3, clouds: 0.3 },
  beach: { shafts: 0.07, clouds: 0.2 },
  sakura: { shafts: 0.24, clouds: 0.2 },
  hearth: { shafts: 0.1 },
};
const KEYS = Object.keys(AIR.skyfall) as Array<keyof Air>;
const IDS = Object.keys(AIR) as MoodId[];

export interface Glow {
  x: number;
  y: number;
  z: number;
  reach: number;
  color: THREE.Color;
  power: number;
}

/** Metres the map covers, and its texels. */
const SPAN = 128;
const TEXELS = 256;
const MAX = 900;
const STEPS = 22;

class GlowMap {
  readonly target = new THREE.WebGLRenderTarget(TEXELS, TEXELS, { type: THREE.HalfFloatType, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter });
  /** Centre x, z; ground height there; how strongly steps glow. */
  readonly at = new THREE.Vector4(1e6, 1e6, 0, 0);
  /** Lights that aren't lamps: they only live here. */
  readonly glows: Glow[] = [];
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.Camera();
  private readonly spot = new THREE.InstancedBufferAttribute(new Float32Array((MAX + STEPS) * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private readonly tint = new THREE.InstancedBufferAttribute(new Float32Array((MAX + STEPS) * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly hero = new THREE.Vector3();
  private readonly last = new THREE.Vector3(1e6, 0, 0);
  private readonly steps: Array<{ x: number; y: number; z: number; born: number }> = [];
  private clock = 0;

  constructor() {
    this.geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    this.geometry.setIndex([0, 1, 2, 0, 2, 3]);
    this.geometry.setAttribute('aSpot', this.spot);
    this.geometry.setAttribute('aTint', this.tint);
    const mesh = new THREE.Mesh(
      this.geometry,
      new THREE.ShaderMaterial({
        name: 'glow-map',
        uniforms: { uAt: { value: this.at }, uHero: { value: this.hero }, uMood: { value: MOOD }, uLamp: { value: LAMPS } },
        vertexShader: /* glsl */ `
          ${MOOD_GLSL}
          attribute vec4 aSpot; // x, z, reach, height
          attribute vec4 aTint; // rgb, phase
          uniform vec4 uAt;
          uniform vec3 uHero;
          varying vec2 vP;
          varying vec4 vC;
          void main() {
            vP = position.xy;
            // Each breathes in its own time, and wakes as somebody comes near.
            float breath = 0.82 + 0.18 * sin(M_TIME * (0.7 + 0.5 * fract(aTint.a * 7.3)) + aTint.a * 40.0);
            float near = smoothstep(7.0, 1.5, distance(aSpot.xy, uHero.xz)) * uAt.w;
            vec3 c = aTint.rgb * breath * (1.0 + 1.1 * near);
            vC = vec4(c, dot(c, vec3(1.0)) * (aSpot.w - uAt.z));
            vec2 at = (aSpot.xy + position.xy * aSpot.z - uAt.xy) / ${(SPAN / 2).toFixed(1)};
            gl_Position = vec4(at, 0.0, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          varying vec2 vP;
          varying vec4 vC;
          void main() {
            float k = max(0.0, 1.0 - length(vP));
            gl_FragColor = vC * k * k;
          }`,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
        blendSrcAlpha: THREE.OneFactor,
        blendDstAlpha: THREE.OneFactor,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }

  update(dt: number, time: number, hero: THREE.Vector3, steps: number): void {
    this.hero.copy(hero);
    this.at.w = steps;
    this.clock -= dt;
    if (this.last.distanceToSquared(hero) > 1.2 * 1.2) {
      // Too far for a step: they were carried here.
      if (this.last.distanceToSquared(hero) > 36) {
        this.steps.length = 0;
        this.clock = 0;
      }
      this.last.copy(hero);
      if (steps > 0.02) this.steps.push({ x: hero.x, y: hero.y, z: hero.z, born: time });
      if (this.steps.length > STEPS) this.steps.shift();
    }
    if (this.clock <= 0) {
      this.clock = 0.3;
      this.gather(hero);
    }
    const n = this.count;
    let k = n;
    for (const s of this.steps) {
      const age = (time - s.born) / 5;
      if (age >= 1 || age < 0) continue;
      const p = Math.min(1, age * 14) * (1 - age) ** 2 * 0.62 * steps;
      this.spot.setXYZW(k, s.x, s.z, 1.9 + age * 1.3, s.y + 0.1);
      this.tint.setXYZW(k, 0.22 * p, 1.0 * p, 0.85 * p, 0);
      k++;
    }
    this.geometry.instanceCount = k;
    if (k > n) {
      this.spot.addUpdateRange(n * 4, (k - n) * 4);
      this.tint.addUpdateRange(n * 4, (k - n) * 4);
      this.spot.needsUpdate = this.tint.needsUpdate = true;
    }
  }

  private count = 0;

  private gather(hero: THREE.Vector3): void {
    // On whole texels, so nothing swims.
    const cell = SPAN / TEXELS;
    this.at.x = Math.round(hero.x / cell) * cell;
    this.at.y = Math.round(hero.z / cell) * cell;
    this.at.z = Math.round(hero.y);
    let n = 0;
    const power = MOOD[51];
    // #139: on a rainy night the light stays round its lamp.
    const close = 1 - 0.36 * MOOD[59];
    const put = (l: Glow, k: number): void => {
      const half = SPAN / 2 + l.reach;
      if (n >= MAX || !Number.isFinite(l.y) || Math.abs(l.x - hero.x) > half || Math.abs(l.z - hero.z) > half) return;
      this.spot.setXYZW(n, l.x, l.z, l.reach * close, l.y);
      this.tint.setXYZW(n, l.color.r * k, l.color.g * k, l.color.b * k, (l.x * 0.37 + l.z * 0.71) % 1);
      n++;
    };
    for (const l of mood.lamps) put(l, l.power * power * 0.55);
    for (const l of this.glows) put(l, l.power * power);
    this.count = n;
    this.spot.clearUpdateRanges();
    this.tint.clearUpdateRanges();
    this.spot.addUpdateRange(0, n * 4);
    this.tint.addUpdateRange(0, n * 4);
    this.spot.needsUpdate = this.tint.needsUpdate = true;
  }

  render(renderer: THREE.WebGLRenderer): void {
    renderer.setRenderTarget(this.target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, false, false);
    renderer.render(this.scene, this.camera);
  }
}

export const glowMap = new GlowMap();

const now = { ...Object.fromEntries(KEYS.map((k) => [k, 0])), city: 0 } as unknown as Air & { city: number };

/** Once a frame, after the mood. */
export function updateAir(dt: number, time: number, hero: THREE.Vector3): void {
  // The capital burns more lamps in one square than a village has: each keeps a small pool of its own, no fog over all.
  const within = (x: number, z: number, r: number): number => THREE.MathUtils.smoothstep(r + 90 - Math.hypot(hero.x - x, hero.z - z), 0, 90);
  const thin = 1 - 0.68 * Math.max(within(KINGDOM.capital.x, KINGDOM.capital.z, KINGDOM.capital.r), within(HARBOUR.x, HARBOUR.z + 90, 95));
  for (const k of KEYS) {
    let sum = 0;
    const [dawn, , gold, night] = mood.shares;
    for (const id of IDS) {
      if (mood.weights[id] < 1e-4) continue;
      const own = AIR[id][k];
      const low = LOW[id]?.[k] ?? own;
      const dark = NIGHT[id]?.[k] ?? own;
      sum += (own + (low - own) * (dawn + gold) + (dark - own) * night) * mood.weights[id];
    }
    // #139: under rain clouds no beams and no cloud shadows; round every lamp the wet air glows, by night less than it does dry: rain washes it clear.
    now[k] = k === 'clouds' || k === 'shafts' ? sum * mood.shine * (1 - mood.rain) : k === 'mist' ? sum * (1 + (0.7 - 1.05 * mood.shares[3]) * mood.rain) * thin : sum;
  }
  const { x, z, r } = KINGDOM.capital;
  now.city = (1 - thin) / 0.68;
  polished.near = Math.hypot(hero.x - x, hero.z - z) < r + 40;
  glowMap.update(dt, time, hero, now.steps);
  breeze.value = time;
}

const _clear = new THREE.Color();
/** Is a polished floor near enough to be walked? `updateAir` asks the plan. */
const polished = { near: false };
/** 0 to 1: how far the eye is inside a hall, where a waxed floor mirrors by day as well (`RoyalHall`). */
export const waxed = { value: 0 };

/** What both steps of the pass know: where a pixel lies, noise, and the light of small lamps. */
const AIR_COMMON = /* glsl */ `
        uniform highp sampler2D uDepth;
        uniform sampler2D uGlow;
        uniform vec4 uAt;
        uniform vec2 uNear;
        uniform vec3 uEye;
        uniform vec3 uFront;
        uniform vec4 uAir; // surface, mist, shafts, beam
        uniform vec4 uSky; // clouds, aurora
        uniform int uStrides;
        varying vec2 vUv;
        varying vec3 vRay;
        float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float vnoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        vec3 glowAt(vec3 p, float spread) {
          vec2 q = (p.xz - uAt.xy) / ${SPAN.toFixed(1)};
          vec4 g = texture2D(uGlow, q + 0.5);
          float sum = g.r + g.g + g.b;
          if (sum < 1e-3) return vec3(0.0);
          float high = g.a / sum + uAt.z;
          float off = abs(p.y - high) / spread;
          vec2 rim = smoothstep(0.5, 0.42, abs(q));
          return g.rgb * exp(-off * off) * rim.x * rim.y;
        }
`;

export class AirPass extends Pass {
  private readonly material: THREE.ShaderMaterial;
  /** #238: the walk through the mist, at half size: a quarter of the work, and no grain is left of it. */
  private readonly walk: THREE.ShaderMaterial;
  private readonly half = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter });
  /** Settings: beams and mist walked in this many strides (0: only the light on surfaces). */
  private strides = 14;
  /** #274: what a polished floor mirrors, at half size; only pixels with polish walk. */
  private readonly mirror: THREE.ShaderMaterial;
  private readonly mirrored = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true });

  constructor(private readonly view: THREE.PerspectiveCamera) {
    super('AirPass');
    this.needsDepthTexture = true;
    this.material = new THREE.ShaderMaterial({
      name: 'air',
      uniforms: {
        uBase: { value: null },
        uLit: { value: this.half.texture },
        uDepth: { value: null },
        uGlow: { value: glowMap.target.texture },
        uAt: { value: glowMap.at },
        uMood: { value: MOOD },
        uLamp: { value: LAMPS },
        uNear: { value: new THREE.Vector2(0.1, 900) },
        uUnproject: { value: new THREE.Matrix4() },
        uEye: { value: new THREE.Vector3() },
        uFront: { value: new THREE.Vector3() },
        uAir: { value: new THREE.Vector4() },
        uSky: { value: new THREE.Vector4() },
        uStrides: { value: 14 },
        uMirror: { value: this.mirrored.texture },
        uPolish: { value: 0 },
        uGloom: { value: new THREE.Vector4() },
        uGloomLight: { value: 0 },
        uProject: { value: new THREE.Matrix4() },
      },
      vertexShader: /* glsl */ `
        uniform mat4 uUnproject;
        uniform vec3 uEye;
        varying vec2 vUv;
        varying vec3 vRay;
        void main() {
          vUv = position.xy * 0.5 + 0.5;
          vec4 far_ = uUnproject * vec4(position.xy, 1.0, 1.0);
          vRay = far_.xyz / far_.w - uEye;
          gl_Position = vec4(position.xy, 1.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${MOOD_GLSL}
        uniform sampler2D uBase;
        uniform sampler2D uLit;
        uniform sampler2D uMirror;
        uniform float uPolish;
        uniform vec4 uGloom; // where, how dark
        uniform float uGloomLight;
        ${AIR_COMMON}
        void main() {
          vec4 base = texture2D(uBase, vUv);
          vec3 col = base.rgb;
          float raw = texture2D(uDepth, vUv).x;
          vec3 dir = normalize(vRay);
          float z = (uNear.x * uNear.y) / (uNear.y - raw * (uNear.y - uNear.x));
          float dist = z / max(dot(dir, uFront), 1e-3);
          bool sky = raw > 0.99999;
          vec3 at = uEye + dir * dist;
          float t = M_TIME;
          if (!sky) {
            float bright = max(col.r, max(col.g, col.b));
            // What shines by itself needs no more light.
            float takes = 1.0 - smoothstep(0.55, 1.25, bright);
            if (uAir.x > 0.01) {
              vec3 g = glowAt(at, 3.6) * uAir.x;
              // A fountain's light comes through moving water: it swims over the stones in webs.
              float cool = smoothstep(1.1, 2.2, g.b / max(g.r, 1e-3)) * exp(-dist * 0.02);
              if (cool > 0.01) {
                vec2 q = at.xz * 0.85 + at.y * 0.6;
                float web = 1.0 - abs(vnoise(q + vec2(t * 0.31, t * 0.17)) - vnoise(q * 1.23 + vec2(4.0 - t * 0.23, t * 0.29))) * 3.2;
                g *= mix(1.0, 0.72 + 1.15 * pow(max(web, 0.0), 3.0), cool);
              }
              g /= 1.0 + 0.28 * max(g.r, max(g.g, g.b));
              // Pale stone gives lamplight back even where the moon does not reach.
              col += (col * 2.1 + (base.a < 0.985 ? 0.034 : 0.012)) * g * takes * (1.0 + 0.8 * uSky.w);
            }
            float close = exp(-dist * 0.0035);
            if (uSky.x > 0.01) {
              // Shadows of the clouds, drifting with them.
              vec2 q = (at.xz - M_SUN_DIR.xz / max(M_SUN_DIR.y, 0.2) * at.y) * 0.0085 + vec2(t * 0.032, t * 0.011);
              float c = vnoise(q) * 0.62 + vnoise(q * 2.3 + 5.0) * 0.28 + vnoise(q * 5.1) * 0.1;
              float k = smoothstep(0.46, 0.7, c) * uSky.x * close * smoothstep(0.1, 0.4, bright);
              col *= mix(vec3(1.0), M_SHADE / max(M_SUN, 0.2) * 0.92, k);
            }
            if (uSky.y > 0.01) {
              // Curtains of green and violet light wander over the snow.
              vec2 q = at.xz * 0.021 + vec2(t * 0.045, -t * 0.03);
              float a = vnoise(q + 0.8 * vnoise(q * 1.7 - t * 0.05));
              float b = vnoise(q * 0.8 + 11.0 - t * 0.04);
              vec3 light = vec3(0.08, 1.0, 0.62) * smoothstep(0.42, 0.8, a) + vec3(0.62, 0.22, 1.0) * smoothstep(0.5, 0.85, b) * 0.8;
              col += col * light * uSky.y * close * takes;
            }
          }
          float dull = clamp(base.a, 0.0, 1.0);
          if (!sky && uPolish > 0.0 && dull < 0.985) {
            // Worn stone draws every light out toward the eye.
            float shine = (1.0 - dull) / 0.8;
            float reach = 0.066 * (1.25 - shine * 0.6);
            // Blue night lies on stone as grey: measured on the night reference, a third of the blue goes and warmth comes back.
            float dark = smoothstep(0.3, 1.0, uPolish) * smoothstep(0.0, 0.05, 1.0 - dull) * smoothstep(1.0, 2.2, col.b / max(col.r, 1e-4));
            col = mix(col, dot(col, vec3(0.3, 0.5, 0.2)) * vec3(0.95, 1.0, 1.55), 0.78 * dark);
            vec4 sum = vec4(0.0);
            float all = 0.0;
            for (int i = 0; i < 18; i++) {
              // A sunflower's seeds: no rows, so no window's bars are drawn twice.
              float o = sqrt((float(i) + 0.5) / 18.0);
              float turn = float(i) * 2.3999632;
              float w = exp(-o * o * 2.2);
              // Each seed reads a patch as wide as the way to the next: a small lamp is a streak, not a row of dots.
              vec4 l = textureLod(uMirror, vUv + vec2(cos(turn) * 0.013, sin(turn) * reach) * o, 2.3);
              sum += vec4(l.rgb * l.a, l.a) * w;
              all += w;
            }
            float facing = clamp(-dir.y, 0.0, 1.0);
            float film = shine * (0.08 + 0.16 * shine + 0.6 * pow(1.0 - facing, 3.0)) * uPolish * exp(-dist * 0.012);
            if (sum.a > 1e-3) col = mix(col, sum.rgb / sum.a, film * min(1.0, 1.4 * sum.a / all));
          }
          if (uStrides > 0) {
            // The walked mist was made at half size: four soft reads, each trusted as far as it lies at this depth.
            vec2 px = 1.0 / vec2(textureSize(uLit, 0));
            vec4 sum = vec4(0.0);
            for (int i = 0; i < 4; i++) {
              vec4 l = texture2D(uLit, vUv + (vec2(i & 1, i >> 1) * 2.0 - 1.0) * px);
              float w = 1.0 / (0.02 + abs(l.a - min(z, 400.0)) / min(z, 400.0));
              sum += vec4(l.rgb, 1.0) * w;
            }
            vec3 lit = sum.rgb / sum.a;
            col += lit / (1.0 + 1.25 * max(lit.r, max(lit.g, lit.b)));
          }
          if (uGloom.w > 0.004) {
            float away = sky ? 60.0 : distance(at, uGloom.xyz);
            float most = max(col.r, max(col.g, col.b));
            // What burns cold stays: the flame, the eyes.
            float burns = sky ? 0.0 : smoothstep(0.85, 1.25, most) * smoothstep(1.03, 1.12, col.b / max(col.r, 1e-3));
            // It closes in from the walls, breathing slowly.
            float shut = uGloom.w * mix(0.8, 1.0, smoothstep(1.0, 9.0, away + 1.2 * sin(t * 1.7)));
            float grey = dot(col, vec3(0.32, 0.52, 0.16));
            vec3 cold = mix(vec3(grey), col, 0.22) * vec3(0.1, 0.125, 0.25);
            vec3 lit = base.rgb * vec3(0.16, 0.38, 1.0) * uGloomLight * exp(-away * 0.42) * step(away, 40.0);
            col = mix(col, cold / (1.0 + 0.8 * cold) + lit, shut * (1.0 - burns));
          }
          // One broken pixel here, and the sun's rays draw it across the screen (#238).
          gl_FragColor = vec4(any(isnan(col)) || any(isinf(col)) ? max(base.rgb, 0.0) : col, 1.0);
        }`,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.walk = new THREE.ShaderMaterial({
      name: 'air-walk',
      uniforms: this.material.uniforms,
      vertexShader: this.material.vertexShader,
      fragmentShader: /* glsl */ `
        ${MOOD_GLSL}
        ${AIR_COMMON}
        void main() {
          float raw = texture2D(uDepth, vUv).x;
          vec3 dir = normalize(vRay);
          float z = (uNear.x * uNear.y) / (uNear.y - raw * (uNear.y - uNear.x));
          float dist = z / max(dot(dir, uFront), 1e-3);
          float t = M_TIME;
          float end = min(dist, 72.0);
          float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          vec3 lit = vec3(0.0);
          float n = float(uStrides);
          vec2 slope = M_SUN_DIR.xz / max(M_SUN_DIR.y, 0.22);
          float forward = 0.45 + 0.9 * pow(max(dot(dir, M_SUN_DIR), 0.0), 3.0);
          float from = 0.4;
          for (int i = 0; i < 24; i++) {
            if (i >= uStrides) break;
            // Short strides near the eye, long ones far off.
            float a = (float(i) + 1.0) / n;
            float to = 0.4 + (end - 0.4) * a * a;
            float s = mix(from, to, grain);
            float len = to - from;
            from = to;
            vec3 p = uEye + dir * s;
            float above = max(p.y - uAt.z, 0.0);
            float mist = (0.35 + 0.65 * exp(-above * 0.22)) * (0.55 + 0.9 * vnoise(p.xz * 0.16 + vec2(t * 0.13, -t * 0.07) + p.y * 0.12));
            // In a lamplit city the air right before the eye stays clear: over a near wall lamplight in mist is brown fog, not glow.
            vec3 here = glowAt(p, 2.7) * uAir.y * mix(1.0, smoothstep(5.0, 22.0, s), uSky.w);
            if (uAir.z > 0.01) {
              vec2 q = (p.xz - slope * (p.y - uAt.z)) * uAir.w;
              float b = vnoise(q + t * 0.012) * 0.6 + vnoise(q * 2.7 + 3.0 - t * 0.02) * 0.4;
              here += M_SUN * smoothstep(0.56, 0.74, b) * uAir.z * forward * smoothstep(1.0, 9.0, s);
            }
            lit += here * mist * len * exp(-s * 0.024);
          }
          lit *= 0.052;
          gl_FragColor = vec4(lit, min(z, 400.0));
        }`,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.mirror = new THREE.ShaderMaterial({
      name: 'air-mirror',
      uniforms: this.material.uniforms,
      vertexShader: this.material.vertexShader,
      fragmentShader: /* glsl */ `
        ${MOOD_GLSL}
        ${AIR_COMMON}
        uniform sampler2D uBase;
        uniform mat4 uProject;
        float depthAt(vec2 uv) { float raw = texture2D(uDepth, uv).x; return (uNear.x * uNear.y) / (uNear.y - raw * (uNear.y - uNear.x)); }
        void main() {
          gl_FragColor = vec4(0.0);
          float raw = texture2D(uDepth, vUv).x;
          if (raw > 0.99999 || texture2D(uBase, vUv).a > 0.985) return;
          vec3 dir = normalize(vRay);
          float dist = (uNear.x * uNear.y) / (uNear.y - raw * (uNear.y - uNear.x)) / max(dot(dir, uFront), 1e-3);
          if (dist > 90.0) return;
          vec3 at = uEye + dir * dist;
          vec3 r = vec3(dir.x, abs(dir.y) + 0.01, dir.z);
          float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          // Where nothing stands in the way lies the sky.
          vec3 seen = mix(M_HORIZON, M_SKY, smoothstep(0.0, 0.6, r.y)) * 0.8;
          float sure = 0.6;
          float before = 0.0;
          for (int i = 0; i < 22; i++) {
            float a = (float(i) + 0.4 + 0.6 * grain) / 22.0;
            float s = 0.15 + 46.0 * a * a;
            vec4 c = uProject * vec4(at + r * s, 1.0);
            if (c.w <= 0.0) break;
            vec2 uv = c.xy / c.w * 0.5 + 0.5;
            if (uv.x < 0.0 || uv.x > 1.0 || uv.y > 1.0) break;
            float behind = c.w - depthAt(uv);
            if (behind > 0.02 * s && behind < 0.7 + (s - before) * 1.3) {
              // Halfway back, three times: the edge of what is mirrored.
              float lo = before, hi = s;
              for (int k = 0; k < 3; k++) {
                float m = (lo + hi) * 0.5;
                vec4 d = uProject * vec4(at + r * m, 1.0);
                vec2 there = d.xy / d.w * 0.5 + 0.5;
                if (d.w > depthAt(there)) { hi = m; uv = there; } else lo = m;
              }
              vec3 hit = clamp(texture2D(uBase, uv).rgb, 0.0, 4.0);
              float bright = max(hit.r, max(hit.g, hit.b));
              // A lit window over blue stone would turn red: its light keeps its gold.
              float lit = smoothstep(0.55, 1.0, bright);
              if (hit.r > hit.b) hit.g = mix(hit.g, max(hit.g, hit.r * 0.66), lit);
              seen = hit * (1.0 + 2.4 * lit) + glowAt(at + r * hi, 3.6) * uAir.x * hit;
              vec2 rim = smoothstep(vec2(0.0), vec2(0.08), min(uv, 1.0 - uv));
              sure = mix(0.6, 1.0, rim.x * rim.y);
              break;
            }
            before = s;
          }
          gl_FragColor = vec4(seen, sure);
        }`,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.fullscreenMaterial = this.material;
  }

  /** Anything to do here? */
  get wanted(): boolean {
    return now.surface + now.mist + now.shafts + now.clouds + now.aurora > 0.02;
  }

  setQuality(strides: number): void {
    this.strides = strides;
  }

  override setDepthTexture(depth: THREE.Texture): void {
    this.material.uniforms.uDepth.value = depth;
  }

  override render(renderer: THREE.WebGLRenderer, input: THREE.WebGLRenderTarget, output: THREE.WebGLRenderTarget | null): void {
    const u = this.material.uniforms;
    const auto = renderer.autoClear;
    const shadows = renderer.shadowMap.autoUpdate;
    const alpha = renderer.getClearAlpha();
    renderer.getClearColor(_clear);
    renderer.shadowMap.autoUpdate = false;
    renderer.autoClear = false;
    glowMap.render(renderer);
    renderer.setClearColor(_clear, alpha);
    u.uBase.value = input.texture;
    u.uNear.value.set(this.view.near, this.view.far);
    u.uUnproject.value.multiplyMatrices(this.view.matrixWorld, this.view.projectionMatrixInverse);
    u.uEye.value.setFromMatrixPosition(this.view.matrixWorld);
    this.view.getWorldDirection(u.uFront.value);
    u.uAir.value.set(now.surface, now.mist, now.shafts, now.beam);
    u.uSky.value.set(now.clouds, now.aurora, 0, now.city);
    u.uStrides.value = now.mist + now.shafts > 0.02 ? this.strides : 0;
    if (u.uStrides.value > 0) {
      const w = Math.max(2, Math.ceil(input.width / 2));
      const h = Math.max(2, Math.ceil(input.height / 2));
      if (this.half.width !== w || this.half.height !== h) this.half.setSize(w, h);
      this.fullscreenMaterial = this.walk;
      renderer.setRenderTarget(this.half);
      renderer.render(this.scene, this.camera);
      this.fullscreenMaterial = this.material;
    }
    // By day the stone only shimmers; on Low nothing walks at all.
    u.uGloom.value.set(gloom.at.x, gloom.at.y, gloom.at.z, gloom.dark);
    u.uGloomLight.value = gloom.light;
    u.uPolish.value = this.strides > 0 && polished.near ? Math.max(0.26 + 0.74 * mood.shares[3], 0.72 * waxed.value) : 0;
    if (u.uPolish.value > 0) {
      const w = Math.max(2, Math.ceil(input.width / 2));
      const h = Math.max(2, Math.ceil(input.height / 2));
      if (this.mirrored.width !== w || this.mirrored.height !== h) this.mirrored.setSize(w, h);
      u.uProject.value.multiplyMatrices(this.view.projectionMatrix, this.view.matrixWorldInverse);
      this.fullscreenMaterial = this.mirror;
      renderer.setRenderTarget(this.mirrored);
      renderer.render(this.scene, this.camera);
      this.fullscreenMaterial = this.material;
    }
    renderer.setRenderTarget(this.renderToScreen ? null : output);
    renderer.render(this.scene, this.camera);
    renderer.autoClear = auto;
    renderer.shadowMap.autoUpdate = shadows;
  }

  override dispose(): void {
    this.material.dispose();
    this.walk.dispose();
    this.half.dispose();
    this.mirror.dispose();
    this.mirrored.dispose();
    super.dispose();
  }
}
