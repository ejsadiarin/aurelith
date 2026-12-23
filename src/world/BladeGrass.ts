import { GrassPress, PRESS_SIZE } from './GrassPress';
import * as THREE from 'three';
import type { WindUniforms } from './materials';
import { PAL } from './palette';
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
 *   ground height, grass density, tallness and hue. Cells entering the window
 *   (or reshaped by craters and cuts) are recomputed on a per-frame budget;
 *   until then they carry no grass.
 * - Scars: the vertex shader reads the terrain's damage field (#18), so
 *   craters and cuts leave bare earth at once.
 * - Discs: up to PUSHERS trample discs (the hero, nearby enemies) plus one
 *   attractor (#51), each with a signed strength: positive pushes blades away
 *   from the centre and flattens them (trample; anything airborne leaves the
 *   grass alone), negative pulls them in toward it (Dawnbringer's gather).
 * - Edge: blades shrink to nothing toward RADIUS, fading into the terrain.
 */

const TILE = 12;
const RADIUS = 60;
const NEAR = 30;
const WINDOW = 128;
/** Blades per tile at full density (~35 per m²). */
const BLADES = 5040;
const FAR_FRACTION = 0.34;
const PUSHERS = 6;
/** The attractor's slot, after the trample discs. */
const ATTRACTOR = PUSHERS;
const DISCS = PUSHERS + 1;
/** Cells (re)computed per frame, and the time cap on that work (ms). */
const CELL_BUDGET = 1400;
const CELL_MS = 1.5;
const MAX_TILES = 120;

/** What the grass needs to know about the ground. */
export interface GrassGround {
  heightAt(x: number, z: number): number;
  /** 0 bare … 1 full grass, before damage (paths, water, slopes, landmarks, regions). */
  density(x: number, z: number): number;
  region(x: number, z: number): RegionId;
  /** The terrain's damage field (#18): G = exposed soil. */
  damage: { texture: THREE.Texture; transform: THREE.Vector4 };
}

/** Per-region tallness (×) and hue (0 green … 1 straw gold). */
const LOOK: Record<RegionId, [number, number]> = {
  'halo-fields': [1, 0.18],
  'sundered-spires': [0.75, 0.42],
  whisperwood: [0.8, 0.05],
  glasswater: [1.05, 0.12],
  'pale-steppe': [1.55, 0.62],
  emberwick: [1.15, 0.5],
  mountains: [0.6, 0.3],
};

function makePatch(): THREE.BufferGeometry {
  const n = BLADES;
  const pos = new Float32Array(n * 9);
  const blade = new Float32Array(n * 12);
  const normal = new Float32Array(n * 9);
  let seed = 0x2f6e2b1;
  const rnd = (): number => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let b = 0; b < n; b++) {
    const x = rnd() * TILE;
    const z = rnd() * TILE;
    const yaw = rnd() * Math.PI * 2;
    const h = 0.22 + rnd() * 0.3;
    for (let k = 0; k < 3; k++) {
      const v = b * 3 + k;
      // position: (corner, 0, 0); the shader builds the blade.
      pos[v * 3] = k;
      normal[v * 3 + 1] = 1;
      blade[v * 4] = x;
      blade[v * 4 + 1] = z;
      blade[v * 4 + 2] = yaw;
      blade[v * 4 + 3] = h;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  g.setAttribute('aBlade', new THREE.BufferAttribute(blade, 4));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(TILE / 2, 0, TILE / 2), 1e5);
  return g;
}

function linear(hex: number): string {
  const c = new THREE.Color(hex);
  return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;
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
    uPush: { value: [] as THREE.Vector4[] },
    uPushS: { value: new Array<number>(DISCS).fill(1) },
    uPress: { value: null as unknown as THREE.Texture },
    uDamage: { value: null as unknown as THREE.Texture },
    uDamageT: { value: new THREE.Vector4() },
  };
  /** #128: the grass lies down under skills. */
  private readonly press = new GrassPress();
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
    for (let i = 0; i < DISCS; i++) this.uniforms.uPush.value.push(new THREE.Vector4(0, 0, 0, -1e4));

    this.material = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, side: THREE.DoubleSide, dithering: true });
    const u = this.uniforms;
    this.material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, u, { uTime: wind.uTime, uWindStrength: wind.uWindStrength });
      shader.vertexShader = `
        uniform float uTime;
        uniform float uWindStrength;
        uniform sampler2D uGrassData;
        uniform vec3 uFocus;
        uniform vec4 uPush[${DISCS}];
        uniform float uPushS[${DISCS}];
        uniform sampler2D uPress;
        uniform sampler2D uDamage;
        uniform vec4 uDamageT;
        attribute vec4 aBlade;
        varying vec3 vGrass;
        vec4 grassCell(vec2 g) {
          vec2 t = mod(g, ${WINDOW.toFixed(1)});
          return texelFetch(uGrassData, ivec2(t), 0);
        }
        ${shader.vertexShader}`.replace(
        '#include <begin_vertex>',
        `
        vec2 tileO = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
        vec2 root = tileO + aBlade.xy;
        vec2 f = root - 0.5;
        vec2 g0 = floor(f);
        vec2 ft = f - g0;
        vec4 c00 = grassCell(g0);
        vec4 c10 = grassCell(g0 + vec2(1.0, 0.0));
        vec4 c01 = grassCell(g0 + vec2(0.0, 1.0));
        vec4 c11 = grassCell(g0 + vec2(1.0, 1.0));
        vec4 cell = mix(mix(c00, c10, ft.x), mix(c01, c11, ft.x), ft.y);
        float lean = fract(sin(dot(aBlade.xy, vec2(12.9898, 78.233))) * 43758.5453);
        // Toward a border the field thins and shortens, so it ends in low tufts, not a wall of spikes.
        float lush = smoothstep(0.0, 0.8, cell.g);
        float width = (0.036 + fract(lean * 13.7) * 0.034) * mix(0.75, 1.0, lush);
        float bh = aBlade.w;
        float soil = texture(uDamage, (root - uDamageT.xy) * uDamageT.zw).g;
        float dist = length(root - uFocus.xz);
        float keep = step(fract(lean * 7.31 + aBlade.x * 0.37), cell.g) * (1.0 - smoothstep(0.2, 0.55, soil));
        float fade = 1.0 - smoothstep(${(RADIUS * 0.72).toFixed(1)}, ${RADIUS.toFixed(1)}, dist);
        float height = bh * mix(0.42, 1.0, lush) * cell.b * keep * fade;
        float corner = position.x;
        vec2 side = vec2(cos(aBlade.z), sin(aBlade.z));
        vec3 p = vec3(root.x, cell.r - 0.04, root.y);
        if (corner < 0.5) p.xz -= side * width * 0.5;
        else if (corner < 1.5) p.xz += side * width * 0.5;
        else {
          vec2 leanDir = vec2(-side.y, side.x) * (lean - 0.5) * 0.5;
          float phase = uTime * 1.8 + root.x * 0.34 + root.y * 0.27;
          float gust = (sin(phase) * 0.7 + sin(phase * 1.73 + 1.7) * 0.3) * uWindStrength;
          vec2 bend = leanDir * height + vec2(gust, cos(phase * 0.83 + 0.6) * 0.55 * uWindStrength) * height * 0.32;
          float up = height;
          for (int i = 0; i < ${DISCS}; i++) {
            vec4 q = uPush[i];
            float r = q.z;
            if (r < 0.001) continue;
            vec2 d = root - q.xy;
            float dl = length(d);
            float onGround = 1.0 - smoothstep(0.6, 2.4, q.w - cell.r);
            // Signed: > 0 tramples (bend away, flatten), < 0 pulls toward the centre.
            float k = (1.0 - smoothstep(r * 0.35, r, dl)) * onGround * uPushS[i];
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
          p.xz += bend;
          p.y += up;
        }
        float tip = step(1.5, corner);
        vec3 baseC = mix(${linear(PAL.grassDeep)}, ${linear(PAL.grassMid)}, 0.35 + lean * 0.3);
        vec3 tipC = mix(${linear(PAL.grassLight)}, ${linear(PAL.grassGold)}, clamp(cell.a + (lean - 0.5) * 0.3, 0.0, 1.0));
        // Far blades settle into the ground's own colour, or their tips read as noise.
        tipC = mix(tipC, baseC, 0.18 + 0.5 * smoothstep(10.0, 46.0, dist));
        vGrass = mix(baseC, tipC, tip);
        vec3 transformed = p - vec3(tileO.x, 0.0, tileO.y);
        `,
      );
      shader.fragmentShader = `varying vec3 vGrass;\n${shader.fragmentShader}`.replace(
        '#include <color_fragment>',
        '#include <color_fragment>\n  diffuseColor.rgb *= vGrass;',
      );
    };
    this.material.customProgramCacheKey = () => 'aurelith-blade-grass';

    this.nearGeo = makePatch();
    this.farGeo = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'aBlade']) this.farGeo.setAttribute(name, this.nearGeo.getAttribute(name));
    this.farGeo.boundingSphere = this.nearGeo.boundingSphere!.clone();
    this.near = this.makeMesh(this.nearGeo, 'blade-grass-near');
    this.far = this.makeMesh(this.farGeo, 'blade-grass-far');
    this.setDensity(1);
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
    const near = Math.round(BLADES * this.density) * 3;
    this.nearGeo.setDrawRange(0, near);
    this.farGeo.setDrawRange(0, Math.round(BLADES * this.density * FAR_FRACTION) * 3);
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
  }

  /** Trampling discs for this frame (the hero first). */
  setPusher(index: number, x: number, y: number, z: number, radius: number): void {
    if (index >= PUSHERS) return;
    this.uniforms.uPush.value[index].set(x, z, radius, y);
  }

  /**
   * The attractor disc (#51): `strength` < 0 pulls blades within `radius` in
   * toward (x, z), > 0 pushes them away; 0 (or radius 0) switches it off.
   * `y` is the ground under the centre.
   */
  setAttractor(x: number, y: number, z: number, radius: number, strength: number): void {
    const off = Math.abs(strength) < 1e-3;
    this.uniforms.uPush.value[ATTRACTOR].set(x, z, off ? 0 : radius, y);
    this.uniforms.uPushS.value[ATTRACTOR] = strength;
  }

  clearPushers(from: number): void {
    for (let i = from; i < PUSHERS; i++) this.uniforms.uPush.value[i].set(0, 0, 0, -1e4);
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
      const look = LOOK[this.ground.region(wx, wz)];
      this.data[o] = this.ground.heightAt(wx, wz);
      this.data[o + 1] = this.ground.density(wx, wz);
      this.data[o + 2] = look[0];
      this.data[o + 3] = look[1];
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
        if (d < NEAR + half * 1.42) {
          if (near < MAX_TILES) _m.toArray(this.near.instanceMatrix.array, near++ * 16);
        } else if (far < MAX_TILES) _m.toArray(this.far.instanceMatrix.array, far++ * 16);
      }
    }
    this.near.count = near;
    this.far.count = far;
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
    this.texture.dispose();
    this.pressTexture.dispose();
    this.group.clear();
  }
}
