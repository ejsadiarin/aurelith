import * as THREE from 'three';
import { mulberry32 } from '../noise';
import { MOOD_GLSL } from './light';
import { LAMPS, MOOD, mood } from './moods';
import { RAIN_CELL, RAIN_CELLS, rainUniforms } from './rainRings';
import { OVERLAY_GLSL, overlayUniforms, waterScene } from './WaterPass';

/**
 * Rain one can stand in (#139). `RainMap` is a small height map round the eye of whatever a drop would meet first
 * (roof, bridge, rock, ground, water) and of the crowns above it, cast a few cells a frame. The drops, their
 * splashes and the ear all read it: under a roof nothing falls, under a crown little, and eaves and boughs drip on
 * when it is over. `Rain` draws it over the finished frame with the water's other overlays; dry, nothing is drawn.
 */
export interface RainHost {
  /** The ground or the water on it, whichever is higher; and whether it is water. */
  ground(x: number, z: number): number;
  water(x: number, z: number): number;
  /** Top of what is built or lies there, seen from `fromY` down; -Infinity for nothing. */
  roof(x: number, z: number, fromY: number, depth: number): number;
  /** Underside of a tree's crown there, -Infinity for open sky. */
  crown(x: number, z: number): number;
  /** Paved, trodden or bare stone: a drop bursts there instead of sinking in. */
  hard(x: number, z: number): boolean;
}

const NONE = -1e4;
const N = RAIN_CELLS;
/** New cells cast in a frame (a gallop brings about 15), old ones looked at again, and cells cast in the frame after a jump. */
const PER_FRAME = 20;
/** Metres over the eye from where a drop is followed down: over the vaults of the highest hall (#282). */
const SKY = 90;
const AGAIN = 3;
const AT_ONCE = 700;

const enum Meets {
  Soft = 0,
  Hard = 1,
  Water = 2,
  /** Not looked at yet. */
  Unknown = 3,
}
/** Added to the kind where it drips: under the edge of a roof, open to the sky, or from a bough. */
const EAVE = 8;
const BOUGH = 16;

export interface Cover {
  /** Roof over the ear, crown over it, and what is near: roofs, leaves, water (0–1). */
  roof: number;
  crown: number;
  roofs: number;
  leaves: number;
  water: number;
}

const wrap = (v: number): number => ((v % N) + N) % N;

export class RainMap {
  /** Per cell: surface height, underside of the crown, place in the cell (x whole / 255, z fraction), kind. */
  readonly data = new Float32Array(N * N * 4);
  readonly texture = new THREE.DataTexture(this.data, N, N, THREE.RGBAFormat, THREE.FloatType);
  /** Middle x, z. */
  readonly at = new THREE.Vector2(1e6, 1e6);
  readonly cover: Cover = { roof: 0, crown: 0, roofs: 0, leaves: 0, water: 0 };
  private readonly ownX = new Int32Array(N * N).fill(1 << 30);
  private readonly ownZ = new Int32Array(N * N).fill(1 << 30);
  private readonly ground = new Float32Array(N * N);
  private cursor = 0;
  private stale = true;
  private midX = 0;
  private midZ = 0;
  private listen = 0;
  private readonly rnd = mulberry32(139);

  constructor(private readonly host: RainHost) {
    this.texture.minFilter = this.texture.magFilter = THREE.NearestFilter;
    for (let i = 0; i < N * N; i++) {
      this.data[i * 4] = this.data[i * 4 + 1] = NONE;
      this.data[i * 4 + 3] = Meets.Unknown;
    }
  }

  /** Follow the eye; `y` a height near which things stand. */
  follow(x: number, y: number, z: number): void {
    const cx = Math.floor(x / RAIN_CELL);
    const cz = Math.floor(z / RAIN_CELL);
    const jumped = Math.abs(x - this.at.x) + Math.abs(z - this.at.y) > 20;
    if (jumped) {
      this.ownX.fill(1 << 30);
      for (let i = 0; i < N * N; i++) {
        this.data[i * 4] = this.data[i * 4 + 1] = NONE;
        this.data[i * 4 + 3] = Meets.Unknown;
      }
    }
    if (jumped || cx !== this.midX || cz !== this.midZ) this.stale = true;
    this.midX = cx;
    this.midZ = cz;
    this.at.set((cx + 0.5) * RAIN_CELL, (cz + 0.5) * RAIN_CELL);
    let left = jumped ? AT_ONCE : PER_FRAME;
    const x0 = cx - N / 2;
    const z0 = cz - N / 2;
    // Cells that came into the window first, then round and round, each with a new spot for its drop.
    for (let i = 0; this.stale && i < N * N; i++) {
      const c = i % N;
      const r = (i - c) / N;
      const wx = x0 + c;
      const wz = z0 + r;
      const k = wrap(wz) * N + wrap(wx);
      if (this.ownX[k] === wx && this.ownZ[k] === wz) continue;
      if (left-- === 0) break;
      this.cast(k, wx, wz, y);
    }
    if (left >= 0) this.stale = false;
    for (let i = 0; i < AGAIN; i++) {
      const k = this.cursor;
      this.cursor = (this.cursor + 1) % (N * N);
      if (this.ownX[k] < 1 << 30) this.cast(k, this.ownX[k], this.ownZ[k], y);
    }
    this.texture.needsUpdate = true;
  }

  private cast(k: number, wx: number, wz: number, y: number): void {
    const { host, data } = this;
    const jx = Math.floor(this.rnd() * 254) / 255;
    const jz = this.rnd() * 0.98;
    const x = (wx + jx) * RAIN_CELL;
    const z = (wz + jz) * RAIN_CELL;
    const land = host.ground(x, z);
    const water = host.water(x, z);
    const from = Math.max(y, land) + SKY;
    const roof = host.roof(x, z, from, from - land + 0.5);
    const top = Math.max(land, water, roof);
    const crown = host.crown(x, z);
    let kind: number = water >= top ? Meets.Water : roof > land + 0.12 || host.hard(x, z) ? Meets.Hard : Meets.Soft;
    let hangs = crown > top + 1 ? crown : NONE;
    // Under the edge of a roof: a neighbour's top stands well over this one.
    if (hangs === NONE) {
      for (let s = 0; s < 4; s++) {
        const nx = wx + (s === 0 ? 1 : s === 1 ? -1 : 0);
        const nz = wz + (s === 2 ? 1 : s === 3 ? -1 : 0);
        const n = wrap(nz) * N + wrap(nx);
        if (this.ownX[n] === nx && this.ownZ[n] === nz && data[n * 4] > top + 1.8 && data[n * 4] < top + 9) hangs = data[n * 4] - 0.1;
      }
      if (hangs !== NONE) kind += EAVE;
    } else if (((wx * 7 + wz * 13) & 3) === 0) kind += BOUGH;
    this.ownX[k] = wx;
    this.ownZ[k] = wz;
    this.ground[k] = land;
    data[k * 4] = top;
    data[k * 4 + 1] = hangs;
    data[k * 4 + 2] = Math.round(jx * 255) + jz;
    data[k * 4 + 3] = kind;
  }

  /** What is over the ear and round it, eased. */
  hear(x: number, y: number, z: number, dt: number): void {
    this.listen -= dt;
    if (this.listen > 0) return;
    this.listen = 0.2;
    const cx = Math.floor(x / RAIN_CELL);
    const cz = Math.floor(z / RAIN_CELL);
    let [roof, crown, over, roofs, leaves, water, all] = [0, 0, 0, 0, 0, 0, 0];
    for (let dz = -14; dz <= 14; dz++) {
      for (let dx = -14; dx <= 14; dx++) {
        const near = Math.abs(dx) <= 1 && Math.abs(dz) <= 1;
        if (!near && ((dx | dz) & 1) !== 0) continue;
        const wx = cx + dx;
        const wz = cz + dz;
        const k = wrap(wz) * N + wrap(wx);
        if (this.ownX[k] !== wx || this.ownZ[k] !== wz) continue;
        const top = this.data[k * 4];
        const kind = this.data[k * 4 + 3];
        const hangs = this.data[k * 4 + 1] > NONE && (kind < EAVE || kind >= BOUGH);
        if (near) {
          over++;
          if (top > y + 1.7) roof++;
          else if (hangs) crown++;
        }
        all++;
        if (top > this.ground[k] + 2) roofs++;
        if (hangs) leaves++;
        if ((kind & 7) === Meets.Water) water++;
      }
    }
    if (all === 0) return;
    const c = this.cover;
    const ease = 0.3;
    c.roof += ((over ? roof / over : 0) - c.roof) * ease;
    c.crown += ((over ? crown / over : 0) - c.crown) * ease;
    c.roofs += (Math.min(1, (roofs / all) * 3) - c.roofs) * ease;
    c.leaves += (Math.min(1, (leaves / all) * 1.8) - c.leaves) * ease;
    c.water += (Math.min(1, (water / all) * 1.6) - c.water) * ease;
  }

  /** Height a drop falling here stops at; NaN outside the map (checks). */
  topAt(x: number, z: number): number {
    const wx = Math.floor(x / RAIN_CELL);
    const wz = Math.floor(z / RAIN_CELL);
    const k = wrap(wz) * N + wrap(wx);
    return this.ownX[k] === wx && this.ownZ[k] === wz ? this.data[k * 4] : NaN;
  }

  dispose(): void {
    this.texture.dispose();
  }
}

const COMMON = /* glsl */ `
  ${MOOD_GLSL}
  uniform highp sampler2D uRainMap;
  uniform vec2 uRainAt;
  uniform float uPixel; // metres a pixel is wide, one metre away
  const float CELL = ${RAIN_CELL.toFixed(2)};
  vec4 cellAt(vec2 xz) {
    vec2 far_ = abs(xz - uRainAt);
    if (max(far_.x, far_.y) > ${((N / 2 - 1) * RAIN_CELL).toFixed(2)}) return vec4(${NONE.toFixed(1)}, ${NONE.toFixed(1)}, 0.0, 3.0);
    vec2 c = mod(floor(xz / CELL), ${N.toFixed(1)});
    return texelFetch(uRainMap, ivec2(c), 0);
  }
  /** A drop is the light round it: the pale sky, and lamps that shine through it. */
  vec3 dropLight(vec3 p) { return M_HORIZON * (0.92 + 0.9 * M_CLOSE) + M_SUN * 0.16 + moodLamps(p, vec3(0.0)) * 3.2; }
`;

/** Streaks at the highest setting; two in five stay within some metres of the eye. */
const DROPS = 6400;

export class Rain {
  readonly map: RainMap;
  private readonly drops: THREE.Mesh;
  private readonly splashes: THREE.Mesh;
  private readonly uniforms: Record<string, THREE.IUniform>;
  private scale = 1;

  constructor(host: RainHost) {
    this.map = new RainMap(host);
    rainUniforms.uRainMap.value = this.map.texture;
    rainUniforms.uRainAt.value = this.map.at;
    this.uniforms = { ...overlayUniforms, uMood: { value: MOOD }, uLamp: { value: LAMPS }, ...rainUniforms, uPixel: { value: 0.0012 } };
    this.drops = this.makeDrops();
    this.splashes = this.makeSplashes();
    for (const mesh of [this.drops, this.splashes]) {
      mesh.frustumCulled = false;
      mesh.visible = false;
      waterScene.add(mesh);
    }
  }

  private makeDrops(): THREE.Mesh {
    const rnd = mulberry32(1390);
    const seeds = new Float32Array(DROPS * 4);
    for (let i = 0; i < seeds.length; i++) seeds[i] = rnd();
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
    g.instanceCount = DROPS;
    const mesh = new THREE.Mesh(
      g,
      this.material(
        'rain-drops',
        /* glsl */ `
        ${COMMON}
        attribute vec4 aSeed;
        varying vec2 vUv;
        varying vec4 vTint;
        void main() {
          float near_ = step(aSeed.w, 0.42);
          float pick = fract(aSeed.w * 37.7 + aSeed.y * 5.1);
          vec3 box = mix(vec3(42.0, 20.0, 42.0), vec3(15.0, 11.0, 15.0), near_);
          // One soft slant for nearly all of them, swinging slowly with the wind; no two fall quite alike.
          float own = fract(aSeed.w * 91.3 + aSeed.x * 3.7);
          vec3 v = vec3(2.3 + 0.7 * sin(M_TIME * 0.23), -8.6 - 1.8 * aSeed.x, 1.1 + 0.4 * sin(M_TIME * 0.17 + 1.0)) + vec3(own - 0.5, 0.0, 0.5 - own) * 0.9;
          vec3 p = aSeed.xyz * box + v * M_TIME;
          vec3 eye = cameraPosition + vec3(0.0, box.y * 0.16, 0.0);
          p = eye + mod(p - eye + box * 0.5, box) - box * 0.5;
          vec4 cell = cellAt(p.xz);
          // The heavier it rains the more of them; a crown lets few through.
          float much = M_RAIN * (p.y < cell.g && (cell.a < 7.5 || cell.a > 15.5) ? 0.16 : 1.0);
          float d = distance(p, cameraPosition);
          float shown = step(pick, much) * (1.0 - moodRoofed(p)) * step(cell.r + 0.04, p.y) * smoothstep(0.8, 4.0, d) * smoothstep(box.x * 0.5, box.x * 0.36, d);
          vec3 dir = normalize(v);
          vec3 side = normalize(cross(dir, p - cameraPosition));
          // Few heavy drops, many fine ones.
          float heavy = own * own * own;
          float wide = mix(0.0019, 0.0046, heavy);
          float least = uPixel * d * 0.55;
          float thin = min(1.0, wide / least);
          float long_ = mix(0.62, 0.3, near_) * (0.5 + 1.1 * fract(own * 7.3));
          vec3 q = p - dir * position.y * long_ + side * position.x * max(wide, least);
          vUv = position.xy;
          vTint = vec4(dropLight(p), shown * mix(0.36, 0.95, heavy) * (0.42 + 0.58 * thin));
          gl_Position = vTint.a > 0.004 ? projectionMatrix * viewMatrix * vec4(q, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
        }`,
        /* glsl */ `
        ${OVERLAY_GLSL}
        varying vec2 vUv;
        varying vec4 vTint;
        void main() {
          if (overlayHidden()) discard;
          // Bright at its foot, gone toward its tail.
          float a = (1.0 - vUv.x * vUv.x) * smoothstep(0.0, 0.12, vUv.y) * (1.0 - vUv.y);
          gl_FragColor = vec4(vTint.rgb, vTint.a * a * 1.5);
        }`,
      ),
    );
    mesh.name = 'rain-drops';
    mesh.renderOrder = 10;
    return mesh;
  }

  private makeSplashes(): THREE.Mesh {
    const g = new THREE.InstancedBufferGeometry();
    // A ring lying on the ground (z 0) and what jumps up from it (z 1).
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0, -1, 0, 1, 1, 0, 1, 1, 1, 1, -1, 1, 1], 3));
    g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    g.instanceCount = N * N;
    const mesh = new THREE.Mesh(
      g,
      this.material(
        'rain-splashes',
        /* glsl */ `
        ${COMMON}
        varying vec2 vUv;
        varying vec4 vTint;
        varying vec3 vLife; // age, 0 ring 1 jump 2 falling drop, seed
        float h1(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.103, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        void main() {
          int i = gl_InstanceID;
          ivec2 t = ivec2(i % ${N}, i / ${N});
          vec4 cell = texelFetch(uRainMap, t, 0);
          vec2 id = vec2(t);
          vec2 base = floor(uRainAt / CELL) - ${(N / 2).toFixed(1)};
          vec2 own = base + mod(id - base, ${N.toFixed(1)});
          vec3 p = vec3((own.x + floor(cell.b) / 255.0) * CELL, cell.r, (own.y + fract(cell.b)) * CELL);
          bool drips = cell.a > 7.5;
          float kind = mod(cell.a, 8.0);
          float seed = h1(id + 0.5);
          float high = clamp(cell.g - cell.r, 0.0, 9.0);
          float falls = drips ? sqrt(high / 4.9) : 0.0;
          float long_ = drips ? falls + 0.3 + 0.8 * seed : 0.55 + 0.5 * seed;
          float beat = M_TIME / long_ + seed * 9.0;
          float age = fract(beat) * long_;
          float roll = h1(id + floor(beat) * vec2(7.3, 3.1));
          float rate = drips ? max(M_RAIN, 0.42 * M_WET) : M_RAIN * (cell.g > ${(NONE + 1).toFixed(1)} ? 0.16 : 0.62);
          float d = distance(p, cameraPosition);
          float shown = step(roll, rate) * step(kind, 2.5) * smoothstep(13.5, 8.0, d) * smoothstep(0.6, 1.4, d);
          vec3 r = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
          // Not twice on the same spot, near enough to stay on the ground it was measured at.
          if (!drips) p.xz += (vec2(h1(id + floor(beat) * 1.7), h1(id + floor(beat) * 2.9 + 4.0)) - 0.5) * 0.3;
          vec3 q = p;
          float up = position.z;
          float life = (age - falls) / 0.26;
          vUv = position.xy;
          vLife = vec3(life, up, roll * 17.0 + seed);
          float a = 0.0;
          if (age < falls) {
            // Let go of by an eave.
            if (up > 0.5) {
              q.y = cell.g - 4.9 * age * age;
              q += r * position.x * max(0.006, uPixel * d * 0.7) + vec3(0.0, position.y * (0.03 + 0.05 * age * 9.8 * 0.2), 0.0);
              vLife.y = 2.0;
              a = 0.6;
            }
          } else if (life < 1.0) {
            float size = (kind > 1.5 ? 0.75 : kind > 0.5 ? 1.0 : 0.6) * (0.75 + 0.5 * seed);
            if (up > 0.5) q += (r * position.x * 0.1 + vec3(0.0, position.y * 0.15, 0.0)) * size;
            else q += vec3(position.x, 0.0, position.y) * 0.1 * size + vec3(0.0, 0.015, 0.0);
            // Water has rings of its own; grass swallows them.
            a = up > 0.5 ? 0.9 : kind > 0.5 && kind < 1.5 ? 0.5 : 0.0;
          }
          vTint = vec4(dropLight(p + vec3(0.0, 0.05, 0.0)), a * shown);
          gl_Position = vTint.a > 0.004 ? projectionMatrix * viewMatrix * vec4(q, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
        }`,
        /* glsl */ `
        ${OVERLAY_GLSL}
        varying vec2 vUv;
        varying vec4 vTint;
        varying vec3 vLife;
        void main() {
          if (overlayGap() < -0.03) discard;
          float a;
          float t = vLife.x;
          if (vLife.y > 1.5) a = (1.0 - vUv.x * vUv.x) * smoothstep(0.0, 0.3, vUv.y) * smoothstep(1.0, 0.5, vUv.y);
          else if (vLife.y < 0.5) {
            float d = length(vUv) - 0.2 - 0.7 * t;
            a = smoothstep(0.16, 0.0, abs(d)) * (1.0 - t) * (1.0 - t);
          } else {
            // A crown of four small drops, thrown up and falling.
            a = 0.0;
            for (int i = 0; i < 4; i++) {
              float fi = float(i);
              float h = fract(sin(fi * 12.9 + vLife.z * 7.1) * 437.5), k = fract(h * 31.7);
              // Each its own way, height and size: four in a row would read as a sign.
              vec2 at = vec2((fi - 1.5) * 0.5 * (0.3 + t) + (k - 0.5) * 0.5, (0.2 + 0.75 * h) * 4.0 * t * (1.0 - t) + 0.06 * k);
              float size = mix(0.07, 0.15, k);
              a = max(a, smoothstep(size, size * 0.4, length((vUv - at) * vec2(0.72, 1.0))) * (0.5 + 0.5 * h));
            }
            a *= smoothstep(0.0, 0.2, t) * smoothstep(0.95, 0.5, t);
          }
          gl_FragColor = vec4(vTint.rgb, a * vTint.a);
        }`,
      ),
    );
    mesh.name = 'rain-splashes';
    mesh.renderOrder = 10;
    return mesh;
  }

  private material(name: string, vertexShader: string, fragmentShader: string): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({ name, uniforms: this.uniforms, vertexShader, fragmentShader, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false });
  }

  /** Settings → Particles × quality. */
  setQuality(scale: number): void {
    this.scale = Math.max(0.25, Math.min(1, scale));
    (this.drops.geometry as THREE.InstancedBufferGeometry).instanceCount = Math.round(DROPS * this.scale);
  }

  /** Is any of it drawn? */
  get drawn(): boolean {
    return this.splashes.visible;
  }

  /** After the mood. `eye` sees it, `ear` hears it. */
  update(dt: number, camera: THREE.Camera | null, ear: THREE.Vector3): void {
    const falling = mood.rain > 0.004;
    const drips = mood.wet > 0.02 && mood.wet + mood.rain > 0;
    this.drops.visible = falling;
    this.splashes.visible = falling || drips;
    if (!this.splashes.visible) return;
    const eye = camera ? camera.position : ear;
    if (camera instanceof THREE.PerspectiveCamera) this.uniforms.uPixel.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(320, window.innerHeight);
    // Between the eye and whom it looks at: that is where one sees drops fall.
    this.map.follow((eye.x + ear.x) / 2, Math.min(eye.y, ear.y + 6), (eye.z + ear.z) / 2);
    this.map.hear(ear.x, ear.y, ear.z, dt);
  }

  dispose(): void {
    for (const mesh of [this.drops, this.splashes]) {
      waterScene.remove(mesh);
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
    this.map.dispose();
  }
}
