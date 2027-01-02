import { SCAR_GLSL, scarUniforms } from './terrain/Scars';
import { GUST_GLSL, gustUniforms } from './anime/gust';
import { GrassPress, PRESS_SIZE } from './GrassPress';
import { Wake } from './Wake';
import { AIR_GLSL, WAKE_GLSL, wakeUniforms } from './anime/breeze';
import * as THREE from 'three';
import { foliageUniforms } from './foliage';
import type { WindUniforms } from './materials';
import { GROUND_PAINT_GLSL, groundPaint, LANDS } from './anime/ground';
import type { RegionId } from './regions';

/**
 * Blade grass v2 (#20): a field of single-triangle blades that follows the
 * hero everywhere, inside the valley and out.
 *
 * - Tiles: one blade patch (TILE m square) drawn by two `InstancedMesh`es
 *   (near: every blade; far: the first third), one instance per tile within
 *   RADIUS of the focus and in the view frustum. Blades are shuffled, so a
 *   prefix of the patch is an even thinning (draw range = density setting).
 * - Ground: a toroidal WINDOW × WINDOW RGBA float texture at 1 m holding
 *   ground height, grass density, tallness and bloom. Cells entering the window
 *   (or reshaped by craters and cuts) are recomputed on a per-frame budget;
 *   until then they carry no grass.
 * - Scars: the vertex shader reads the terrain's damage field (#18), so
 *   craters and cuts leave bare earth at once.
 * - Bodies part it (#238): `Wake`, springs that lean aside and along with who
 *   runs and swing back. One attractor disc (#51) with a signed strength:
 *   positive pushes blades away from the centre and flattens them, negative
 *   pulls them in toward it (Dawnbringer's gather).
 * - Nothing pops (#238): a blade the far patch does not hold sinks into the
 *   ground before its tile turns far; toward RADIUS all shrink to nothing.
 * - Calm (#238): broad blades in one colour family, bent by one wind that
 *   rolls over the land (`anime/breeze.ts`); hair-thin ones read as grain.
 */

const TILE = 12;
/** Ground one tuft may gather its blades from (m a side). */
const TUFT = 0.62;
const RADIUS = 84;
const NEAR = 22;
const WINDOW = 176;
/** Blades per tile at full density (~78 per m² near, three tenths of that far, each broader). */
const BLADES = 11200;
const FAR_FRACTION = 0.3;
/** Cells (re)computed per frame, and the time cap on that work (ms). */
const CELL_BUDGET = 1400;
const CELL_MS = 1.5;
const MAX_TILES = 120;

const REGIONS = Object.keys(LANDS) as RegionId[];
/** Flowers per tile where the meadow blooms, and how far they are drawn (m). */
const FLOWERS = 1500;
const FLOWER_RADIUS = 40;

/** What the grass needs to know about the ground. */
export interface GrassGround {
  heightAt(x: number, z: number): number;
  /** 0 bare … 1 full grass, before damage (paths, water, slopes, landmarks, regions). */
  density(x: number, z: number): number;
  region(x: number, z: number): RegionId;
  /** The terrain's damage field (#18): G = exposed soil. */
  damage: { texture: THREE.Texture; transform: THREE.Vector4 };
}

/** `position` = (side −1/1, how far up 0–1, its place in the thinning 0–1); near blades have a waist, far ones are single triangles. */
function makePatch(count: number, waist: boolean, of = count): THREE.BufferGeometry {
  const corners: Array<[number, number]> = waist ? [[-1, 0], [1, 0], [-1, 0.52], [1, 0.52], [0, 1]] : [[-1, 0], [1, 0], [0, 1]];
  const faces = waist ? [0, 1, 3, 0, 3, 2, 2, 3, 4] : [0, 1, 2];
  const c = corners.length;
  const pos = new Float32Array(count * c * 3);
  const blade = new Float32Array(count * c * 4);
  const index = new Uint32Array(count * faces.length);
  let seed = 0x2f6e2b1;
  const rnd = (): number => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let b = 0; b < count; b++) {
    const x = rnd() * TILE;
    const z = rnd() * TILE;
    const yaw = rnd() * Math.PI * 2;
    const h = 0.2 + rnd() * 0.24;
    corners.forEach(([side, up], k) => {
      const v = b * c + k;
      pos[v * 3] = side;
      pos[v * 3 + 1] = up;
      pos[v * 3 + 2] = b / of;
      blade.set([x, z, yaw, h], v * 4);
    });
    faces.forEach((f, k) => (index[b * faces.length + k] = b * c + f));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aBlade', new THREE.BufferAttribute(blade, 4));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(TILE / 2, 0, TILE / 2), 1e5);
  return g;
}

/**
 * CPU mirror of one disc in the blade shader (#51), for tests and tuning:
 * the tip offset (xz, written to `out`) a disc at distance (dx, dz) from the
 * blade root adds, for a blade of `height`. Positive `strength` bends away
 * from the centre, negative toward it; returns the weight |k·strength| that
 * also lowers the tip.
 */
export function discBend(out: { x: number; z: number }, dx: number, dz: number, radius: number, strength: number, height: number): number {
  out.x = 0;
  out.z = 0;
  if (radius < 0.001) return 0;
  const dl = Math.hypot(dx, dz);
  const t = Math.min(1, Math.max(0, (dl - radius * 0.35) / (radius * 0.65)));
  const k = (1 - t * t * (3 - 2 * t)) * strength;
  if (dl > 0.001) {
    out.x = (dx / dl) * k * height * 0.9;
    out.z = (dz / dl) * k * height * 0.9;
  }
  return Math.abs(k);
}

/** An underdamped spring state (#51): value and velocity. */
export interface Spring {
  x: number;
  v: number;
}

/**
 * Step an underdamped spring toward `target` (stiffness `k`, damping `c`),
 * semi-implicit Euler with dt clamped for stability. Blades released from the
 * gather whip back just past upright and settle.
 */
export function springStep(s: Spring, target: number, dt: number, k = 70, c = 9): void {
  const h = Math.min(dt, 1 / 20);
  s.v += ((target - s.x) * k - s.v * c) * h;
  s.x += s.v * h;
}

/** Flower heads on stems: `position` = (corner x, corner y, 0 stem / 1 head). */
function makeFlowers(): THREE.BufferGeometry {
  const pos = new Float32Array(FLOWERS * 8 * 3);
  const blade = new Float32Array(FLOWERS * 8 * 4);
  const index = new Uint32Array(FLOWERS * 12);
  let seed = 77123;
  const rnd = (): number => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  for (let b = 0; b < FLOWERS; b++) {
    const root = [rnd() * TILE, rnd() * TILE, rnd() * Math.PI * 2, rnd()];
    for (let k = 0; k < 8; k++) {
      const v = b * 8 + k;
      pos.set([k & 1 ? 1 : -1, k & 2 ? 1 : -1, k < 4 ? 0 : 1], v * 3);
      blade.set(root, v * 4);
    }
    for (let q = 0; q < 2; q++) index.set([0, 1, 3, 0, 3, 2].map((f) => b * 8 + q * 4 + f), b * 12 + q * 6);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aBlade', new THREE.BufferAttribute(blade, 4));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(TILE / 2, 0, TILE / 2), 1e5);
  return g;
}

const _frustum = new THREE.Frustum();
const _proj = new THREE.Matrix4();
const _sphere = new THREE.Sphere();
const _m = new THREE.Matrix4();

export class BladeGrass {
  readonly group = new THREE.Group();
  readonly stats = { tiles: 0, near: 0, blades: 0, pending: 0, cellsPerFrame: 0 };
  private readonly near: THREE.InstancedMesh;
  private readonly far: THREE.InstancedMesh;
  private readonly nearGeo: THREE.BufferGeometry;
  private readonly farGeo: THREE.BufferGeometry;
  private readonly material: THREE.MeshStandardMaterial;
  private readonly flowers: THREE.InstancedMesh;
  private readonly flowerGeo: THREE.BufferGeometry;
  private readonly flowerMaterial: THREE.MeshStandardMaterial;
  private readonly data = new Float32Array(WINDOW * WINDOW * 4);
  private readonly texture: THREE.DataTexture;
  /** World cell of the window's first column/row. */
  private originX = Number.NaN;
  private originZ = Number.NaN;
  /** Queue of world cells to compute (packed as x * 65536 + z, offset). */
  private readonly queue: number[] = [];
  private queueHead = 0;
  private dirtyTexture = false;
  private framesSinceUpload = 0;
  private readonly uniforms = {
    uGrassData: { value: null as unknown as THREE.Texture },
    uFocus: { value: new THREE.Vector3() },
    uPull: { value: new THREE.Vector4(0, 0, 0, -1e4) },
    uPullS: { value: 0 },
    uKept: { value: 1 },
    uPress: { value: null as unknown as THREE.Texture },
    uDamage: { value: null as unknown as THREE.Texture },
    uDamageT: { value: new THREE.Vector4() },
    uTurf: { value: null as unknown as THREE.Texture },
    uTurfT: { value: new THREE.Vector4() },
  };
  /** #128: the grass lies down under skills. */
  private readonly press = new GrassPress();
  /** #238: … and parts for bodies. */
  private readonly wake = new Wake();
  private readonly pressTexture: THREE.DataTexture;
  private density = 1;
  private enabled = true;

  constructor(
    private readonly ground: GrassGround,
    wind: WindUniforms,
  ) {
    this.group.name = 'blade-grass';
    this.texture = new THREE.DataTexture(this.data, WINDOW, WINDOW, THREE.RGBAFormat, THREE.FloatType);
    this.texture.magFilter = THREE.NearestFilter;
    this.texture.minFilter = THREE.NearestFilter;
    this.texture.generateMipmaps = false;
    this.texture.needsUpdate = true;
    this.uniforms.uGrassData.value = this.texture;
    this.pressTexture = new THREE.DataTexture(this.press.bytes, PRESS_SIZE, PRESS_SIZE, THREE.RedFormat, THREE.UnsignedByteType);
    this.pressTexture.wrapS = this.pressTexture.wrapT = THREE.RepeatWrapping;
    this.pressTexture.magFilter = this.pressTexture.minFilter = THREE.LinearFilter;
    this.pressTexture.unpackAlignment = 1;
    this.pressTexture.needsUpdate = true;
    this.uniforms.uPress.value = this.pressTexture;
    this.uniforms.uDamage.value = ground.damage.texture;
    this.uniforms.uDamageT.value = ground.damage.transform;
    const paint = groundPaint();
    this.uniforms.uTurf.value = paint.turf;
    this.uniforms.uTurfT.value = paint.transform;
    wakeUniforms.uWake.value.image = { data: this.wake.bytes, width: wakeUniforms.uWake.value.image.width, height: wakeUniforms.uWake.value.image.height };
    wakeUniforms.uWake.value.needsUpdate = true;

    this.material = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, side: THREE.DoubleSide, dithering: true });
    // Lit as the ground it covers, deeper at the root, the sun showing through its tips.
    this.material.defines = { ...this.material.defines, ANIME_GROWN: '', ANIME_THROUGH: 'vGrassUp * 0.55', ANIME_OPEN: 'mix(0.7, 1.0, vGrassUp)', ANIME_TIPS: 'vGrassTip' };
    const u = this.uniforms;
    this.material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, u, scarUniforms, gustUniforms, wakeUniforms, { uTime: wind.uTime, uWindStrength: wind.uWindStrength });
      shader.vertexShader = `
        uniform float uTime;
        uniform float uWindStrength;
        uniform sampler2D uGrassData;
        uniform vec3 uFocus;
        uniform vec4 uPull;
        uniform float uPullS;
        uniform float uKept;
        uniform sampler2D uPress;
        uniform sampler2D uDamage;
        uniform vec4 uDamageT;
        attribute vec4 aBlade;
        varying vec3 vGrass;
        varying float vGrassUp;
        varying float vGrassTip;
        ${GROUND_PAINT_GLSL}
        ${AIR_GLSL}
        ${WAKE_GLSL}
        ${SCAR_GLSL}
        ${GUST_GLSL}
        vec4 grassCell(vec2 g) {
          vec2 t = mod(g, ${WINDOW.toFixed(1)});
          return texelFetch(uGrassData, ivec2(t), 0);
        }
        ${shader.vertexShader}`.replace(
        '#include <begin_vertex>',
        `
        vec2 tileO = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
        vec2 root = tileO + aBlade.xy;
        float lean = fract(sin(dot(aBlade.xy, vec2(12.9898, 78.233))) * 43758.5453);
        // #232: grass grows by place. Part of the blades gather into arching tufts, more of them in damp patches; short turf between.
        vec2 tuftId = floor(root / ${TUFT.toFixed(2)});
        vec3 tuftR = fract(sin(vec3(dot(tuftId, vec2(127.1, 311.7)), dot(tuftId, vec2(269.5, 183.3)), dot(tuftId, vec2(419.2, 371.9)))) * 43758.5453);
        vec2 tuftC = (tuftId + 0.25 + tuftR.xy * 0.5) * ${TUFT.toFixed(2)};
        float damp = smoothstep(-0.15, 0.5, gNoise(tuftC * 0.13 + 19.0) + 0.35 * gNoise(tuftC * 0.4));
        float tuft = step(tuftR.z, 0.16 + 0.74 * damp) * step(fract(lean * 3.77), 0.6);
        vec2 fromTuft = root - tuftC;
        root = mix(root, tuftC + fromTuft * 0.24, tuft);
        vec2 f = root - 0.5;
        vec2 g0 = floor(f);
        vec2 ft = f - g0;
        vec4 c00 = grassCell(g0);
        vec4 c10 = grassCell(g0 + vec2(1.0, 0.0));
        vec4 c01 = grassCell(g0 + vec2(0.0, 1.0));
        vec4 c11 = grassCell(g0 + vec2(1.0, 1.0));
        vec4 cell4 = grassCell(floor(root));
        vec4 cell = mix(mix(c00, c10, ft.x), mix(c01, c11, ft.x), ft.y);
        // Toward a border the field thins and shortens, so it ends in low tufts, not a wall of spikes.
        float lush = smoothstep(0.0, 0.8, cell.g);
        float width = (0.016 + fract(lean * 13.7) * 0.013) * mix(0.75, 1.0, lush);
        width *= 1.0 + tuft * 0.3;
        // #240: on the Bell Coast a road's rim is worn: no single stem stands on the earth, the last tufts are low and lie outward.
        float coast = step(abs(floor(cell4.a * 0.5) - ${REGIONS.indexOf('flower-hills').toFixed(1)}), 0.4);
        float brink = coast * smoothstep(0.62, 0.12, cell.g);
        // #299: in Amberfall it is long and silky: thin blades laid over one way in wide locks, hardly a tuft.
        float silk = step(abs(floor(cell4.a * 0.5) - ${REGIONS.indexOf('amberfall').toFixed(1)}), 0.4);
        float lock_ = gNoise(root * 0.55 + 4.0);
        tuft *= 1.0 - silk * step(0.3, tuftR.y);
        width *= mix(1.0, mix(0.6, 1.0, smoothstep(5.0, 20.0, length(root - cameraPosition.xz))), silk);
        // Nobody treads the rim of a road: tufts there stand tallest.
        float rim = smoothstep(0.98, 0.6, cell.g);
        float bh = aBlade.w * mix(mix(1.0, 1.35, damp), (1.2 + 0.5 * tuftR.x) * (1.0 + 0.3 * rim * (1.0 - coast)), tuft) * (1.0 - 0.62 * brink);
        lush = mix(lush, max(lush, 0.75), tuft);
        vec4 scar = scarAt(root);
        cell.r -= scar.x;
        float soil = texture(uDamage, (root - uDamageT.xy) * uDamageT.zw).g + scar.g;
        float dist = length(root - uFocus.xz);
        // Broader with distance, so thinner rows still cover.
        width *= 1.0 + min(length(root - cameraPosition.xz), 84.0) * 0.075;
        // What only the near patch holds has sunk away before its tile turns far; the others spread to cover for it.
        float rank = position.z / uKept;
        float last = mix(${(NEAR - 1).toFixed(1)}, ${(NEAR * 0.5).toFixed(1)}, clamp((rank - ${FAR_FRACTION}) / ${(1 - FAR_FRACTION).toFixed(2)}, 0.0, 1.0));
        float stays = rank < ${FAR_FRACTION} ? 1.0 : 1.0 - smoothstep(last - 6.0, last, dist);
        width *= mix(1.0, 1.45, smoothstep(6.0, ${(NEAR - 1).toFixed(1)}, dist));
        float clump = 0.72 + 0.4 * gNoise(root * 0.9) + 0.22 * gNoise(root * 0.21 + 3.0);
        float keep = step(fract(lean * 7.31 + aBlade.x * 0.37), cell.g * mix(1.0, smoothstep(0.06, 0.4, cell.g), coast)) * (1.0 - smoothstep(0.2, 0.55, soil));
        float fade = 1.0 - smoothstep(${(RADIUS * 0.72).toFixed(1)}, ${RADIUS.toFixed(1)}, dist);
        // Low by the ground, no blade stands before the lens nor between it and the hero (#238).
        vec3 eyeOff = cameraPosition - vec3(root.x, cell.r + 0.25, root.y);
        float clearing = smoothstep(0.35, 1.15, length(eyeOff));
        vec2 toHero = uFocus.xz - cameraPosition.xz;
        float along = clamp(dot(-eyeOff.xz, toHero) / max(dot(toHero, toHero), 0.01), 0.0, 1.0);
        float lowEye = (1.0 - smoothstep(0.35, 1.1, eyeOff.y)) * (1.0 - smoothstep(3.0, 5.0, length(toHero)));
        clearing *= 1.0 - 0.72 * lowEye * (1.0 - smoothstep(0.25, 0.8, length(-eyeOff.xz - toHero * along)));
        float height = clearing * bh * mix(0.42, 1.0, lush) * max(clump, 0.25) * cell.b * keep * fade * stays;
        float upAt = position.y;
        vec2 side = vec2(cos(aBlade.z), sin(aBlade.z));
        vec3 p = vec3(root.x, cell.r - 0.04, root.y);
        p.xz += side * position.x * width * (upAt > 0.3 ? mix(0.8, 0.48, smoothstep(12.0, 21.0, dist)) : 1.0);
        vec3 air = airAt(root, uTime);
        if (upAt > 0.0) {
          // Blades bow out, so they are seen from above too.
          vec2 leanDir = vec2(-side.y, side.x) * (lean - 0.5) * 1.15 + vec2(0.2, 0.1);
          // A tuft opens like a fountain.
          leanDir = mix(leanDir, normalize(fromTuft + vec2(1e-4)) * (0.14 + 0.5 * fract(lean * 9.1)) + vec2(0.16, 0.08), tuft);
          leanDir = mix(leanDir, vec2(0.52, 0.2) + 0.34 * vec2(cos(lock_ * 3.0), sin(lock_ * 3.0)) + vec2(-side.y, side.x) * (lean - 0.5) * 0.6, silk * 0.8);
          // The wind's long waves, and a small tremble of each blade's own on top.
          vec2 blow = air.xy + 0.045 * vec2(sin(uTime * 2.3 + lean * 6.3 + root.x), cos(uTime * 1.9 + lean * 9.0 + root.y)) * (0.4 + air.z);
          vec2 bend = leanDir * height + blow * uWindStrength * height;
          bend += gustAt(root) * height * 1.3;
          float up = height;
          vec2 parted = wakeAt(root, uFocus.xz);
          float aside = min(1.0, length(parted));
          bend += parted * height * 1.15;
          up *= 1.0 - 0.62 * aside * aside;
          if (uPull.z > 0.001) {
            vec2 d = root - uPull.xy;
            float dl = length(d);
            float onGround = 1.0 - smoothstep(0.6, 2.4, uPull.w - cell.r);
            // Signed: > 0 pushes (bend away, flatten), < 0 pulls toward the centre.
            float k = (1.0 - smoothstep(uPull.z * 0.35, uPull.z, dl)) * onGround * uPullS;
            bend += (dl > 0.001 ? d / dl : side) * k * height * 0.9;
            up *= 1.0 - abs(k) * 0.7;
          }
          // #128: flat and outward under a skill, so its light and matter are seen.
          vec2 pressAt = root / ${PRESS_SIZE.toFixed(1)};
          float down = texture(uPress, pressAt).r;
          if (down > 0.004) {
            float cellUv = 1.2 / ${PRESS_SIZE.toFixed(1)};
            vec2 slope = vec2(
              texture(uPress, pressAt - vec2(cellUv, 0.0)).r - texture(uPress, pressAt + vec2(cellUv, 0.0)).r,
              texture(uPress, pressAt - vec2(0.0, cellUv)).r - texture(uPress, pressAt + vec2(0.0, cellUv)).r);
            vec2 away = slope + side * 0.12;
            bend += normalize(away + vec2(1e-4)) * down * height * 0.85;
            up *= 1.0 - 0.9 * down;
          }
          p.xz += bend * upAt * upAt;
          p.y += up * (upAt > 0.9 ? mix(1.0, 0.86, tuft) : upAt * mix(1.08, 1.3, tuft));
        }
        // Rooted in the ground's own colour, brightening to the tip; the far field stays close to it.
        vec4 turf = turfAt(root);
        vec3 tipC = turf.rgb * mix(vec3(1.78, 1.5, 1.0), vec3(0.86, 0.95, 1.08), turf.a);
        // Blade beside blade differs a little close by; from afar the field is one colour, or it sparkles.
        float far = smoothstep(9.0, 46.0, dist);
        tipC *= 1.0 + (fract(lean * 5.7) - 0.5) * 0.18 * (1.0 - far);
        float tuftC_ = tuft * (1.0 - turf.a) * (1.0 - 0.8 * far);
        tipC *= 1.0 + gNoise(root * 0.33 + 11.0) * vec3(0.14, 0.03, -0.12);
        // Yellow where the sun gets through a tuft, blue-green down in it.
        tipC *= mix(vec3(0.86, 0.95, 0.94), vec3(1.24, 1.1, 0.66), tuftC_);
        // Sun in the tips: yellower and paler the higher the tuft stands.
        tipC *= mix(vec3(1.0), vec3(1.42, 1.32, 0.8), (1.0 - turf.a) * (0.45 + 0.55 * tuft) * (1.0 - 0.6 * far));
        // #240: a dry blade here and there, more of them in some tufts.
        float straw = step(0.93 - 0.1 * tuft * step(0.6, tuftR.x), fract(lean * 17.9)) * (1.0 - turf.a) * (1.0 - far);
        tipC = mix(tipC, vec3(0.46, 0.42, 0.2), straw * 0.5);
        vec3 rootC = turf.rgb * mix(vec3(1.0), vec3(0.6, 0.84, 0.94), tuftC_);
        // #233: where the Long Green has gone to seed: gold with pale tips, in long drifts.
        float seedy = step(abs(floor(cell4.a * 0.5) - ${REGIONS.indexOf('long-green').toFixed(1)}), 0.4) * smoothstep(0.08, 0.42, gNoise(root * vec2(0.017, 0.028) + 5.0) + 0.3 * gNoise(root * 0.09 + 2.0));
        tipC = mix(tipC, mix(vec3(0.82, 0.55, 0.17), vec3(0.95, 0.86, 0.8), mix(smoothstep(0.55, 0.95, fract(lean * 21.3)), 0.2, far)), seedy * 0.85);
        rootC = mix(rootC, vec3(0.36, 0.27, 0.07), seedy * 0.7);
        if (silk > 0.5) {
          // Straw-pale where it has ripened, green between, each blade a shade of its own.
          float ripe = smoothstep(-0.5, 0.55, gNoise(root * 0.075 + 9.0) + 0.5 * lock_ + (fract(lean * 13.3) - 0.5) * 0.9);
          tipC = mix(vec3(0.3, 0.36, 0.09), vec3(0.66, 0.58, 0.25), ripe) * (0.82 + 0.36 * fract(lean * 5.7));
          rootC = mix(vec3(0.05, 0.07, 0.016), vec3(0.11, 0.115, 0.03), ripe);
        }
        // #240: far off single tufts stand out, pale beside dark, and the coast's flowers show as specks.
        if (far > 0.0) {
          tipC *= 1.0 + far * (1.0 - turf.a) * 0.42 * (fract(tuftR.x * 7.7 + tuftR.y) - 0.45);
          tipC = mix(tipC, vec3(0.46, 0.3, 0.92), far * driftAt(tuftC) * step(0.7, tuftR.y) * 0.85);
        }
        // Where the wind lays it over, its pale side shows.
        vGrass = mix(rootC * mix(mix(0.58, 0.42, tuft), 1.0, far), tipC * (0.96 + air.z * air.z * 0.26), upAt * mix(1.0, 0.55, far));
        vGrassUp = upAt;
        // In the shade of the Bell Coast the upper part of a blade keeps some of the light around it (#240).
        vGrassTip = coast * upAt * upAt * (0.55 + 0.45 * tuft) * (1.0 - 0.5 * far);
        vec3 transformed = p - vec3(tileO.x, 0.0, tileO.y);
        `,
      )
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);');
      shader.fragmentShader = `varying vec3 vGrass;\nvarying float vGrassUp;\nvarying float vGrassTip;\n${shader.fragmentShader}`.replace(
        '#include <color_fragment>',
        '#include <color_fragment>\n  diffuseColor.rgb *= vGrass;',
      )
        // Both faces stand in the same light.
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);\n  vec3 nonPerturbedNormal = normal;');
    };
    this.material.customProgramCacheKey = () => 'aurelith-blade-grass-15';

    this.nearGeo = makePatch(BLADES, true);
    this.farGeo = makePatch(Math.ceil(BLADES * FAR_FRACTION), false, BLADES);
    this.near = this.makeMesh(this.nearGeo, 'blade-grass-near');
    this.far = this.makeMesh(this.farGeo, 'blade-grass-far');
    this.flowerGeo = makeFlowers();
    this.flowerMaterial = this.makeFlowerMaterial(wind);
    this.flowers = this.makeMesh(this.flowerGeo, 'meadow-flowers');
    this.flowers.material = this.flowerMaterial;
    this.setDensity(1);
  }

  private makeFlowerMaterial(wind: WindUniforms): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, side: THREE.DoubleSide, dithering: true });
    m.defines = { ...m.defines, ANIME_GROWN: '', ANIME_THROUGH: '0.6', ANIME_EDGE: 'vec2(-0.1, 0.35)' };
    const colors: THREE.Color[] = REGIONS.flatMap((id) => LANDS[id].flowers.map((hex) => new THREE.Color(hex)));
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms, foliageUniforms, scarUniforms, gustUniforms, wakeUniforms, { uTime: wind.uTime, uWindStrength: wind.uWindStrength, uBloom: { value: colors } });
      shader.vertexShader = `
        uniform float uTime;
        uniform float uWindStrength;
        uniform sampler2D uGrassData;
        uniform vec3 uFocus;
        uniform vec4 uPull;
        uniform float uPullS;
        uniform sampler2D uPress;
        uniform sampler2D uDamage;
        uniform vec4 uDamageT;
        uniform vec3 uBloom[${colors.length}];
        attribute vec4 aBlade;
        varying vec3 vPetal;
        varying vec3 vHead;
        ${GROUND_PAINT_GLSL}
        ${AIR_GLSL}
        ${WAKE_GLSL}
        ${SCAR_GLSL}
        ${GUST_GLSL}
        ${shader.vertexShader}`
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
        .replace(
          '#include <begin_vertex>',
          `
        vec2 tileO = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
        vec2 root = tileO + aBlade.xy;
        vec4 cell = texelFetch(uGrassData, ivec2(mod(floor(root), ${WINDOW.toFixed(1)})), 0);
        float place = floor(cell.a * 0.5);
        float bloom = cell.a - place * 2.0;
        float r1 = fract(sin(dot(root, vec2(12.9898, 78.233))) * 43758.5453);
        float r2 = fract(r1 * 91.7);
        // Drifts of flowers with a few strays between.
        float drift = smoothstep(0.02, 0.5, gNoise(root * 0.17 + 40.0) + 0.45 * gNoise(root * 0.5)) + 0.05;
        float dist = length(root - uFocus.xz);
        vec4 scar = scarAt(root);
        cell.r -= scar.x;
        float soil = texture(uDamage, (root - uDamageT.xy) * uDamageT.zw).g + scar.g;
        float grows = step(0.02, cell.g) * step(r1, drift * bloom * smoothstep(0.25, 0.7, cell.g)) * (1.0 - smoothstep(0.2, 0.5, soil)) * (1.0 - smoothstep(${(FLOWER_RADIUS * 0.7).toFixed(1)}, ${FLOWER_RADIUS.toFixed(1)}, dist));
        float high = (0.17 + aBlade.w * 0.19) * grows;
        float size = (0.036 + r2 * 0.026) * grows * (1.0 + min(dist, 40.0) * 0.022);
        vec3 air = airAt(root, uTime);
        vec2 lean = vec2(cos(aBlade.z), sin(aBlade.z)) * 0.06 + (air.xy + 0.05 * vec2(sin(uTime * 2.1 + r1 * 6.3), cos(uTime * 1.7 + r2 * 6.3))) * 0.24 * uWindStrength;
        lean += gustAt(root) * 0.3;
        vec2 parted = wakeAt(root, uFocus.xz);
        lean += parted * 0.3;
        high *= 1.0 - 0.6 * min(1.0, dot(parted, parted));
        if (uPull.z > 0.001) {
          vec2 d = root - uPull.xy;
          float k = (1.0 - smoothstep(uPull.z * 0.35, uPull.z, length(d))) * (1.0 - smoothstep(0.6, 2.4, uPull.w - cell.r)) * uPullS;
          lean += normalize(d + 1e-4) * k * 0.25;
          high *= 1.0 - abs(k) * 0.7;
        }
        high *= 1.0 - 0.9 * texture(uPress, root / ${PRESS_SIZE.toFixed(1)}).r;
        vec3 top = vec3(root.x + lean.x, cell.r - 0.02 + high, root.y + lean.y);
        vec3 p;
        if (position.z < 0.5) {
          p = mix(vec3(root.x, cell.r - 0.03, root.y), top, position.y * 0.5 + 0.5);
          p.xz += vec2(sin(aBlade.z), -cos(aBlade.z)) * position.x * 0.004 * (1.0 + dist * 0.06) * step(0.001, grows);
          vHead = vec3(0.0, 0.0, -1.0);
          vPetal = turfAt(root).rgb * vec3(0.8, 1.0, 0.7);
        } else {
          // The head looks up and a little toward the eye.
          vec3 face = normalize(vec3(cos(aBlade.z) * 0.45, 1.0, sin(aBlade.z) * 0.45) + normalize(cameraPosition - top) * 0.75);
          vec3 u = normalize(cross(face, vec3(sin(aBlade.z * 3.0), 0.1, cos(aBlade.z * 3.0))));
          vec3 w = cross(face, u);
          p = top + (u * position.x + w * position.y) * size;
          float which = floor(fract(r2 * 7.3 + gNoise(root * 0.21) * 0.8 + 1.0) * 4.0);
          vHead = vec3(position.xy, floor(fract(r1 * 53.0) * 4.0));
          vPetal = uBloom[int(place * 4.0 + which)] * (0.92 + r2 * 0.14);
        }
        vec3 transformed = p - vec3(tileO.x, 0.0, tileO.y);
        `,
        );
      shader.fragmentShader = `varying vec3 vPetal;\nvarying vec3 vHead;\nuniform sampler2D uLeafTex;\nuniform vec2 uLeafCells;\n${shader.fragmentShader}`
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          diffuseColor.rgb *= vPetal;
          if (vHead.z > -0.5) {
            vec2 at = clamp(vHead.xy * 0.5 + 0.5, 0.01, 0.99);
            if (uLeafCells.y > 1.5) {
              // Quarter of the atlas's seventh cell.
              // Whole again: carried across the face, 3 comes out as 2.9999 here and there, and that is another flower.
              float kind = floor(vHead.z + 0.5);
              vec2 quarter = vec2(mod(kind, 2.0), 1.0 - floor(kind / 2.0)) * 0.5;
              vec4 t = texture2D(uLeafTex, (vec2(2.0, 0.0) + quarter + at * 0.5) / uLeafCells);
              vec2 px = fwidth(vHead.xy) * 128.0;
              if (t.a * (1.0 + 0.35 * max(0.0, log2(max(max(px.x, px.y), 1.0)))) < 0.45) discard;
              diffuseColor.rgb = mix(diffuseColor.rgb * (0.6 + t.r * 0.42 + (t.g - 0.5) * 0.16), vec3(1.0, 0.58, 0.05), smoothstep(0.5, 0.9, t.b));
            } else if (length(vHead.xy) > 0.8) discard;
          }`,
        )
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);\n  vec3 nonPerturbedNormal = normal;');
    };
    m.customProgramCacheKey = () => 'aurelith-meadow-flowers-5';
    return m;
  }

  private makeMesh(geometry: THREE.BufferGeometry, name: string): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geometry, this.material, MAX_TILES);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.name = name;
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.matrixAutoUpdate = false;
    this.group.add(mesh);
    return mesh;
  }

  /** Settings → Vegetation × adaptive quality: 0 hides the field. */
  setDensity(scale: number): void {
    this.density = Math.max(0, Math.min(1, scale));
    this.uniforms.uKept.value = Math.max(0.01, this.density);
    const near = Math.round(BLADES * this.density) * 9;
    this.nearGeo.setDrawRange(0, near);
    this.farGeo.setDrawRange(0, Math.round(BLADES * this.density * FAR_FRACTION) * 3);
    this.flowerGeo.setDrawRange(0, Math.round(FLOWERS * this.density) * 12);
    this.group.visible = this.enabled && this.density > 0.01;
  }

  /** Off while another zone is played. */
  show(on: boolean): void {
    this.enabled = on;
    this.group.visible = on && this.density > 0.01;
  }

  /** Settings → Shadows: blades receive the sun's shadow on High/Ultra. */
  setShadows(on: boolean): void {
    this.near.receiveShadow = on;
    this.far.receiveShadow = on;
    this.flowers.receiveShadow = on;
  }

  /** A body in the grass this frame: at (x, z), `above` the ground, going (vx, vz) m/s. */
  part(x: number, z: number, above: number, vx: number, vz: number, radius: number): void {
    this.wake.push(x, z, vx, vz, radius, 1 - Math.min(1, Math.max(0, (above - 0.3) / 0.9)));
  }

  /**
   * The attractor disc (#51): `strength` < 0 pulls blades within `radius` in
   * toward (x, z), > 0 pushes them away; 0 (or radius 0) switches it off.
   * `y` is the ground under the centre.
   */
  setAttractor(x: number, y: number, z: number, radius: number, strength: number): void {
    const off = Math.abs(strength) < 1e-3;
    this.uniforms.uPull.value.set(x, z, off ? 0 : radius, y);
    this.uniforms.uPullS.value = strength;
  }

  /** Terrain reshaped: recompute the cells in the box. */
  reshape(minX: number, minZ: number, maxX: number, maxZ: number): void {
    if (Number.isNaN(this.originX)) return;
    const x0 = Math.max(this.originX, Math.floor(minX) - 1);
    const x1 = Math.min(this.originX + WINDOW - 1, Math.floor(maxX) + 1);
    const z0 = Math.max(this.originZ, Math.floor(minZ) - 1);
    const z1 = Math.min(this.originZ + WINDOW - 1, Math.floor(maxZ) + 1);
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) this.enqueue(x, z);
  }

  /** #128: an effect of half width `radius` at (x, y, z) lays the blades under it down. */
  touch(x: number, y: number, z: number, radius: number): void {
    if (!this.group.visible || x < this.originX || x >= this.originX + WINDOW || z < this.originZ || z >= this.originZ + WINDOW) return;
    const above = y - this.data[this.offset(Math.floor(x), Math.floor(z))];
    // Far under the ground: a rehearsal, not a skill.
    if (above > -4) this.press.press(x, z, radius, above);
  }

  /** How flat the grass lies there, 0..1 (checks). */
  pressedAt(x: number, z: number): number {
    return this.press.at(x, z);
  }

  update(focus: THREE.Vector3, camera: THREE.Camera | null, dt = 1 / 60): void {
    if (!this.group.visible) return;
    if (this.press.update(dt)) this.pressTexture.needsUpdate = true;
    this.uniforms.uFocus.value.copy(focus);
    this.wake.centre(focus.x, focus.z);
    if (this.wake.update(dt)) wakeUniforms.uWake.value.needsUpdate = true;
    this.recentre(focus);
    this.drain();
    this.framesSinceUpload++;
    if (this.dirtyTexture && (this.framesSinceUpload >= 3 || this.queueHead >= this.queue.length)) {
      this.texture.needsUpdate = true;
      this.dirtyTexture = false;
      this.framesSinceUpload = 0;
    }
    this.placeTiles(focus, camera);
  }

  /* Window ------------------------------------------------------------- */

  private recentre(focus: THREE.Vector3): void {
    const ox = Math.floor(focus.x) - WINDOW / 2;
    const oz = Math.floor(focus.z) - WINDOW / 2;
    if (ox === this.originX && oz === this.originZ) return;
    const jump = Number.isNaN(this.originX) || Math.abs(ox - this.originX) >= WINDOW || Math.abs(oz - this.originZ) >= WINDOW;
    if (jump) {
      this.originX = ox;
      this.originZ = oz;
      this.queue.length = 0;
      this.queueHead = 0;
      // Nearest cells first, so the field fills from the hero outward.
      const order: number[] = [];
      for (let x = ox; x < ox + WINDOW; x++) for (let z = oz; z < oz + WINDOW; z++) {
        this.clearCell(x, z);
        order.push(x, z);
      }
      const cx = focus.x;
      const cz = focus.z;
      const idx: number[] = [];
      for (let i = 0; i < order.length; i += 2) idx.push(i);
      idx.sort((a, b) => Math.hypot(order[a] - cx, order[a + 1] - cz) - Math.hypot(order[b] - cx, order[b + 1] - cz));
      for (const i of idx) this.queue.push(order[i], order[i + 1]);
      this.dirtyTexture = true;
      return;
    }
    // Slide: columns/rows leaving are reused for the ones entering.
    const px = this.originX;
    const pz = this.originZ;
    this.originX = ox;
    this.originZ = oz;
    const x0 = ox > px ? px + WINDOW : ox;
    const x1 = ox > px ? ox + WINDOW - 1 : px - 1;
    for (let x = x0; x <= x1; x++) for (let z = oz; z < oz + WINDOW; z++) this.freshCell(x, z);
    const z0 = oz > pz ? pz + WINDOW : oz;
    const z1 = oz > pz ? oz + WINDOW - 1 : pz - 1;
    for (let z = z0; z <= z1; z++) for (let x = ox; x < ox + WINDOW; x++) this.freshCell(x, z);
  }

  private freshCell(x: number, z: number): void {
    this.clearCell(x, z);
    this.enqueue(x, z);
  }

  private clearCell(x: number, z: number): void {
    const o = this.offset(x, z);
    this.data[o + 1] = 0;
    this.dirtyTexture = true;
  }

  private enqueue(x: number, z: number): void {
    if (this.queueHead > 4096 && this.queueHead * 2 > this.queue.length) {
      this.queue.splice(0, this.queueHead);
      this.queueHead = 0;
    }
    this.queue.push(x, z);
  }

  private offset(x: number, z: number): number {
    const i = ((x % WINDOW) + WINDOW) % WINDOW;
    const j = ((z % WINDOW) + WINDOW) % WINDOW;
    return (j * WINDOW + i) * 4;
  }

  private drain(): void {
    let n = 0;
    const q = this.queue;
    const t0 = performance.now();
    while (this.queueHead < q.length && n < CELL_BUDGET) {
      if ((n & 63) === 63 && performance.now() - t0 > CELL_MS) break;
      const x = q[this.queueHead++];
      const z = q[this.queueHead++];
      if (x < this.originX || x >= this.originX + WINDOW || z < this.originZ || z >= this.originZ + WINDOW) continue;
      const wx = x + 0.5;
      const wz = z + 0.5;
      const o = this.offset(x, z);
      const region = this.ground.region(wx, wz);
      const land = LANDS[region];
      this.data[o] = this.ground.heightAt(wx, wz);
      this.data[o + 1] = this.ground.density(wx, wz) * land.thick;
      this.data[o + 2] = land.tall;
      this.data[o + 3] = REGIONS.indexOf(region) * 2 + land.bloom;
      n++;
    }
    if (n > 0) this.dirtyTexture = true;
    if (this.queueHead >= q.length) {
      q.length = 0;
      this.queueHead = 0;
    }
    this.stats.pending = (q.length - this.queueHead) / 2;
    this.stats.cellsPerFrame = n;
  }

  /* Tiles ---------------------------------------------------------------- */

  private placeTiles(focus: THREE.Vector3, camera: THREE.Camera | null): void {
    if (camera) {
      _proj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      _frustum.setFromProjectionMatrix(_proj);
    }
    const t0x = Math.floor((focus.x - RADIUS) / TILE);
    const t1x = Math.floor((focus.x + RADIUS) / TILE);
    const t0z = Math.floor((focus.z - RADIUS) / TILE);
    const t1z = Math.floor((focus.z + RADIUS) / TILE);
    let near = 0;
    let far = 0;
    let bloom = 0;
    const half = TILE / 2;
    for (let tx = t0x; tx <= t1x; tx++) {
      for (let tz = t0z; tz <= t1z; tz++) {
        const cx = tx * TILE + half;
        const cz = tz * TILE + half;
        const d = Math.hypot(cx - focus.x, cz - focus.z);
        if (d > RADIUS + half * 1.42) continue;
        if (camera) {
          _sphere.center.set(cx, this.ground.heightAt(cx, cz), cz);
          _sphere.radius = half * 1.42 + 4;
          if (!_frustum.intersectsSphere(_sphere)) continue;
        }
        _m.makeTranslation(tx * TILE, 0, tz * TILE);
        if (d < FLOWER_RADIUS + half * 1.42 && bloom < MAX_TILES) _m.toArray(this.flowers.instanceMatrix.array, bloom++ * 16);
        if (d < NEAR + half * 1.42) {
          if (near < MAX_TILES) _m.toArray(this.near.instanceMatrix.array, near++ * 16);
        } else if (far < MAX_TILES) _m.toArray(this.far.instanceMatrix.array, far++ * 16);
      }
    }
    this.near.count = near;
    this.far.count = far;
    this.flowers.count = bloom;
    this.flowers.instanceMatrix.needsUpdate = true;
    this.near.instanceMatrix.needsUpdate = true;
    this.far.instanceMatrix.needsUpdate = true;
    this.stats.tiles = near + far;
    this.stats.near = near;
    const range = this.density * BLADES;
    this.stats.blades = Math.round(near * range + far * range * FAR_FRACTION);
  }

  dispose(): void {
    this.nearGeo.dispose();
    this.farGeo.dispose();
    this.material.dispose();
    this.flowerGeo.dispose();
    this.flowerMaterial.dispose();
    this.texture.dispose();
    this.pressTexture.dispose();
    this.group.clear();
  }
}
