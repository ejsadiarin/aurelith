import * as THREE from 'three';
import { PAL } from './palette';
import { BROOKS, MIRROR_LAKE, STREAM_NODES, STREAM_WIDTH, WATER_BODIES, type Terrain, pondRadiusAt } from './Terrain';
import { MOOD_GLSL } from './anime/light';
import { OVERLAY_GLSL, overlayUniforms, waterMaterial, waterScene } from './anime/WaterPass';
import { buildSea, SeaPatch } from './anime/Sea';
import { MeshBuilder, wornRock, trs } from './geometry';
import { seatFoot, withSoftEdges } from './softShade';
import { clamp, hash1, lerp, mulberry32, noise2, smoothstep, TAU } from './noise';
import { mistTexture, sparkleTexture } from './textures';

/* ------------------------------------------------------------------ */
/* Shaders                                                             */
/* ------------------------------------------------------------------ */

const fallVert = /* glsl */ `
  uniform float uTime;
  attribute float aFoam;
  varying vec2 vUv;
  varying vec3 vWorld;
  varying float vFoam;
  #include <fog_pars_vertex>
  void main() {
    vec3 p = position;
    p.x += sin(p.y * 2.3 + uTime * 2.4 + uv.x * 8.0) * 0.02;
    p.z += cos(p.y * 1.7 - uTime * 1.8 + uv.x * 5.0) * 0.025;
    vWorld = p;
    vUv = uv;
    vFoam = aFoam;
    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const fallFrag = /* glsl */ `
  ${MOOD_GLSL}
  ${OVERLAY_GLSL}
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vWorld;
  varying float vFoam;
  #include <fog_pars_fragment>
  float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  void main() {
    if (overlayHidden()) discard;
    // Long falling strands, painted in two tones with hard borders.
    float fall = vUv.y * 3.4 - uTime * 2.1;
    float a = vnoise(vec2(vUv.x * 9.0 + sin(vUv.y * 5.0) * 0.3, fall * 0.55));
    float b = vnoise(vec2(vUv.x * 24.0, fall * 1.1 + 4.0));
    float s = smoothstep(0.4, 0.6, a * 0.65 + b * 0.35 + vFoam * 0.12);
    vec3 light = mix(M_SHADE * 1.1, M_SUN, 0.7);
    vec3 col = mix(mix(M_WATER, M_SKY, 0.45) * 1.25, vec3(1.0), s) * light;
    float lip = smoothstep(0.14, 0.0, vUv.y) + smoothstep(0.8, 1.0, vUv.y) * (0.5 + b * 0.5);
    col = mix(col, light, clamp(lip, 0.0, 1.0) * 0.8);
    vec3 dir = normalize(vWorld - cameraPosition);
    col += M_SUN * pow(max(dot(dir, M_SUN_DIR), 0.0), 3.0) * 0.35;
    float edge = smoothstep(0.0, 0.1, vUv.x) * smoothstep(1.0, 0.9, vUv.x);
    gl_FragColor = vec4(col, (0.68 + s * 0.32) * edge);
    #include <fog_fragment>
  }
`;

/* ------------------------------------------------------------------ */

interface FallTier {
  topX: number;
  topY: number;
  bottomX: number;
  bottomY: number;
  z: number;
  topW: number;
  bottomW: number;
  bow: number;
}

const FALL_TIERS: FallTier[] = [
  { topX: 59.7, topY: 9.1, bottomX: 58.9, bottomY: 6.0, z: -12, topW: 3.8, bottomW: 4.5, bow: 0.34 },
  { topX: 58.85, topY: 5.95, bottomX: 58.35, bottomY: 3.0, z: -12.05, topW: 4.3, bottomW: 5.0, bow: 0.32 },
  { topX: 58.3, topY: 2.95, bottomX: 58.55, bottomY: 0.78, z: -12.02, topW: 4.6, bottomW: 5.3, bow: 0.4 },
];

const FALL_POOLS = [
  { x: 59.65, y: 9.08, z: -12, r: 1.75 },
  { x: 58.85, y: 5.98, z: -12, r: 1.55 },
  { x: 58.3, y: 3.0, z: -12, r: 1.3 },
];

export class Water {
  readonly group = new THREE.Group();
  private readonly terrain: Terrain;
  private readonly sea: THREE.Mesh;
  /** #153: the finer sheet of it round the hero. */
  private readonly patch: SeaPatch;
  /** The clear surfaces: drawn by `WaterPass`, not with the world. */
  readonly surfaces: THREE.Mesh[] = [];
  private readonly fallUniforms: Record<string, THREE.IUniform>;
  private mistUniforms!: Record<string, THREE.IUniform>;
  private sparkleUniforms!: Record<string, THREE.IUniform>;
  private readonly mistSprites: THREE.Sprite[] = [];
  private readonly pixelScale: number;

  constructor(terrain: Terrain, renderer: THREE.WebGLRenderer) {
    this.terrain = terrain;
    this.group.name = 'Tidewater';
    const db = renderer.getDrawingBufferSize(new THREE.Vector2());
    this.pixelScale = Math.max(600, db.y);

    this.fallUniforms = { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...overlayUniforms, uTime: { value: 0 } };
    const fallMat = new THREE.ShaderMaterial({
      uniforms: this.fallUniforms,
      vertexShader: fallVert,
      fragmentShader: fallFrag,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: true,
    });

    const material = waterMaterial();
    for (const geometry of this.buildSurfaces()) {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = 'clear-water';
      waterScene.add(mesh);
      this.surfaces.push(mesh);
    }

    this.sea = buildSea();
    this.patch = new SeaPatch();
    waterScene.add(this.sea, this.patch.mesh);
    this.surfaces.push(this.sea);

    const falls = this.buildFalls();
    const fallMesh = new THREE.Mesh(falls, fallMat);
    fallMesh.renderOrder = 3;
    waterScene.add(fallMesh);
    this.surfaces.push(fallMesh);

    this.group.add(this.buildCascadeRocks());
    this.group.add(this.buildMist());
    this.group.add(this.buildSparkles());
    this.group.add(this.buildLilies());
  }

  /* ---------------------------------------------------------------- */
  /* Geometry                                                         */
  /* ---------------------------------------------------------------- */

  /**
   * One sheet per water body, brook and pool. A sheet runs on under its banks;
   * the ground in the frame decides where the water ends. `aFlow` = direction
   * (x, z), speed (m/s), ripple size.
   */
  private buildSurfaces(): THREE.BufferGeometry[] {
    const out: THREE.BufferGeometry[] = [];
    const sheet = (pos: number[], flow: number[]): void => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 4));
      g.computeBoundingSphere();
      out.push(g);
    };
    for (const body of WATER_BODIES) {
      const pos: number[] = [];
      const flow: number[] = [];
      const n = 72;
      const at = (i: number): void => {
        const a = (i / n) * TAU;
        const r = pondRadiusAt(a, body) * 1.1;
        pos.push(body.x + Math.cos(a) * r * body.squash, body.level, body.z + (Math.sin(a) * r) / body.squash);
      };
      for (let i = 0; i < n; i++) {
        pos.push(body.x, body.level, body.z);
        at(i + 1);
        at(i);
        for (let k = 0; k < 3; k++) flow.push(0.8, 0.6, body.kind === 'splash' ? 0.5 : body === MIRROR_LAKE ? 0 : 0.05, body.radius > 15 ? 1.7 : 1);
      }
      sheet(pos, flow);
    }
    this.pushBrook(sheet, STREAM_NODES, STREAM_WIDTH * 0.62, 0.55);
    for (const brook of BROOKS) this.pushBrook(sheet, brook.nodes, brook.half * 1.7, 0.6);
    for (const pool of FALL_POOLS) {
      const pos: number[] = [];
      const flow: number[] = [];
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * TAU;
        const b = ((i + 1) / 24) * TAU;
        pos.push(pool.x, pool.y, pool.z, pool.x + Math.cos(b) * pool.r, pool.y, pool.z + Math.sin(b) * pool.r, pool.x + Math.cos(a) * pool.r, pool.y, pool.z + Math.sin(a) * pool.r);
        for (let k = 0; k < 3; k++) flow.push(-1, 0, 1, 0.7);
      }
      sheet(pos, flow);
    }
    return out;
  }

  /** A ribbon along the nodes, smoothed, its flow running downstream. */
  private pushBrook(sheet: (pos: number[], flow: number[]) => void, nodes: ReadonlyArray<{ x: number; z: number; level: number }>, half: number, speed: number): void {
    const curve = new THREE.CatmullRomCurve3(nodes.map((n) => new THREE.Vector3(n.x, n.level, n.z)), false, 'centripetal');
    const steps = nodes.length * 5;
    const rows: Array<{ l: THREE.Vector3; r: THREE.Vector3; t: THREE.Vector3 }> = [];
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const p = curve.getPoint(u);
      const t = curve.getTangent(u).setY(0).normalize();
      const side = new THREE.Vector3(-t.z, 0, t.x).multiplyScalar(half);
      rows.push({ l: p.clone().add(side), r: p.clone().sub(side), t });
    }
    const pos: number[] = [];
    const flow: number[] = [];
    const push = (v: THREE.Vector3, t: THREE.Vector3): void => {
      pos.push(v.x, v.y, v.z);
      flow.push(t.x, t.z, speed, 0.8);
    };
    for (let i = 0; i < steps; i++) {
      const [a, b] = [rows[i], rows[i + 1]];
      for (const [v, t] of [[a.l, a.t], [b.l, b.t], [b.r, b.t], [a.l, a.t], [b.r, b.t], [a.r, a.t]] as const) push(v, t);
    }
    sheet(pos, flow);
  }

  /** Shown with the valley, hidden in the Training Grounds. */
  setVisible(on: boolean): void {
    for (const mesh of this.surfaces) mesh.visible = on;
  }

  private buildFalls(): THREE.BufferGeometry {
    const pos: number[] = [];
    const uv: number[] = [];
    const foam: number[] = [];
    const across = 4;
    const down = 9;
    for (const tier of FALL_TIERS) {
      for (let j = 0; j < down; j++) {
        const f0 = j / down;
        const f1 = (j + 1) / down;
        for (let i = 0; i < across; i++) {
          const u0 = i / across;
          const u1 = (i + 1) / across;
          const p = (u: number, f: number): [number, number, number] => {
            const w = lerp(tier.topW, tier.bottomW, f);
            const x = lerp(tier.topX, tier.bottomX, f) - Math.sin(f * Math.PI) * tier.bow;
            const z = tier.z + Math.sin(f * 4.2 + u * 2.4) * 0.06;
            return [x, lerp(tier.topY, tier.bottomY, f), z + (u - 0.5) * w];
          };
          const foamBottom = Math.pow(f0, 2.2) * 0.9;
          const foamBottom1 = Math.pow(f1, 2.2) * 0.9;
          const edge0 = i === 0 || i === across - 1 ? 0.22 : 0.04;
          const edge1 = i === 0 || i === across - 1 ? 0.22 : 0.04;
          const pushRow = (uA: number, fA: number, uB: number, fB: number): void => {
            const a = p(uA, fA);
            const b = p(uB, fA);
            const c = p(uB, fB);
            pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
            uv.push(uA, fA, uB, fA, uB, fB);
            foam.push(edge0 + foamBottom, edge1 + foamBottom, edge1 + foamBottom1);
            const a2 = p(uA, fA);
            const c2 = p(uB, fB);
            const d = p(uA, fB);
            pos.push(a2[0], a2[1], a2[2], c2[0], c2[1], c2[2], d[0], d[1], d[2]);
            uv.push(uA, fA, uB, fB, uA, fB);
            foam.push(edge0 + foamBottom, edge1 + foamBottom1, edge0 + foamBottom1);
          };
          pushRow(u0, f0, u1, f1);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('aFoam', new THREE.Float32BufferAttribute(foam, 1));
    g.computeBoundingSphere();
    return g;
  }

  /* ---------------------------------------------------------------- */
  /* Rocks, mist, glints                                              */
  /* ---------------------------------------------------------------- */

  private buildCascadeRocks(): THREE.Mesh {
    const b = new MeshBuilder();
    const moss = new THREE.Color(PAL.moss);
    const mossDeep = new THREE.Color(PAL.mossDeep);
    const wet = new THREE.Color(PAL.stoneShadow);
    const cliffLight = new THREE.Color(PAL.cliffLight);
    const painter = (c: THREE.Color, n: THREE.Vector3, center: THREE.Vector3): void => {
      const mossT = smoothstep(0.32, 0.82, n.y * 0.7 + noise2(center.x * 0.7, center.z * 0.7) * 0.5);
      c.lerp(moss, mossT * 0.46);
      c.lerp(mossDeep, mossT * 0.16);
      const sunFacing = clamp(-n.x * 0.54 + n.z * 0.4, 0, 1);
      c.lerp(new THREE.Color(0xc0ae96), sunFacing * 0.26);
      c.lerp(cliffLight, Math.max(0, n.y) * 0.12);
      if (center.y < 1.8) c.lerp(wet, 0.3);
    };

    const addRock = (
      x: number,
      y: number,
      z: number,
      sx: number,
      sy: number,
      sz: number,
      seed: number,
      yaw = 0,
    ): void => {
      b.add(wornRock(seed, 1, 0.4), PAL.stone, {
        matrix: trs(x, y, z, yaw, 0, 0, sx, sy, sz),
        variation: 0.16,
        bakeLight: 0.04,
        painter,
      });
    };

    // A sheer east wall, held back behind the falling water. Its western
    // faces stay clear of the sheets so the three tiers read from the meadow.
    const ground = (x: number, z: number): number => this.terrain.heightAt(x, z);
    addRock(62.6, ground(62.6, -12) + 2.0, -12, 2.8, 3.2, 3.0, 22, 0.2);
    addRock(62.8, ground(62.8, -8.7) + 2.5, -8.7, 2.4, 3.3, 2.4, 31, 0.8);
    addRock(62.8, ground(62.8, -15.4) + 2.6, -15.4, 2.4, 3.4, 2.5, 44, -0.5);
    addRock(63.0, 6.3, -12, 3.2, 2.8, 2.7, 57, 0.1);
    addRock(63.1, 9.0, -9.2, 2.6, 2.5, 2.2, 68, 0.7);
    addRock(63.0, 9.4, -14.8, 2.7, 2.7, 2.3, 77, -0.4);
    addRock(62.0, 10.35, -12, 2.8, 1.5, 2.5, 89, 0.2);

    // Flanking outcrops keep the falls framed like a shrine mouth.
    addRock(60.2, ground(60.2, -6.6) + 1.9, -6.6, 1.9, 2.4, 1.9, 103, 0.4);
    addRock(60.1, ground(60.1, -17.4) + 2.1, -17.4, 2.1, 2.6, 2.0, 110, -0.6);
    addRock(58.8, ground(58.8, -2.8) + 1.0, -2.8, 1.5, 1.2, 1.4, 117, 0.9);
    addRock(59.4, ground(59.4, -20.4) + 1.1, -20.4, 1.6, 1.3, 1.4, 123, -0.2);

    // Low shelves sit beneath the water, never in front of the falls.
    addRock(60.0, 5.58, -12, 1.3, 0.42, 2.0, 132, 0.1);
    addRock(59.9, 2.48, -12, 1.05, 0.38, 1.8, 141, -0.3);

    // Wading stones at the plunge pool, off to either side of the foam.
    addRock(57.6, 0.35, -9.2, 0.8, 0.55, 0.7, 148, 0.5);
    addRock(58.0, 0.28, -15.2, 0.9, 0.6, 0.8, 151, -0.4);

    // Pond-shore boulders and half-submerged stones.
    const rnd = mulberry32(5001);
    for (let i = 0; i < 16; i++) {
      const a = rnd() * TAU;
      const main = WATER_BODIES[0];
      const r = main.radius * (0.96 + rnd() * 0.24);
      const x = main.x + Math.cos(a) * r * main.squash;
      const z = main.z + Math.sin(a) * r / main.squash;
      if (x < 41 && z > -16 && z < -6) continue;
      if (Math.hypot(x - 34, z + 6) < 8.5) continue;
      const s = 0.4 + rnd() * 0.95;
      b.add(wornRock(200 + i, rnd() > 0.5 ? 1 : 0, 0.45), PAL.stone, {
        matrix: trs(x, this.terrain.heightAt(x, z) + s * 0.22, z, rnd() * TAU, 0, 0, s * (1 + rnd() * 0.4), s * 0.7, s),
        variation: 0.13,
        painter,
      });
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + 0.2;
      const main = WATER_BODIES[0];
      const r = main.radius * (0.5 + rnd() * 0.28);
      const x = main.x + Math.cos(a) * r * main.squash;
      const z = main.z + Math.sin(a) * r / main.squash;
      const s = 0.4 + rnd() * 0.7;
      b.add(wornRock(300 + i, 0, 0.4), PAL.stoneShadow, {
        matrix: trs(x, main.level - s * 0.25, z, rnd() * TAU, 0, 0, s * 1.3, s * 0.5, s),
        variation: 0.12,
        painter,
      });
    }

    // A few stones along the stream banks.
    for (let i = 2; i < STREAM_NODES.length - 2; i++) {
      const n = STREAM_NODES[i];
      const prev = STREAM_NODES[i - 1];
      const next = STREAM_NODES[i + 1];
      const tx = next.x - prev.x;
      const tz = next.z - prev.z;
      const tl = Math.hypot(tx, tz) || 1;
      const nx = -tz / tl;
      const nz = tx / tl;
      for (const side of [-1, 1]) {
        if (hash1(i * 7 + side * 3) < 0.35) continue;
        const d = 2.0 + hash1(i * 9 + side) * 1.4;
        const x = n.x + nx * d * side;
        const z = n.z + nz * d * side;
        const s = 0.22 + hash1(i * 11 + side) * 0.45;
        b.add(wornRock(400 + i * 3 + side, 0, 0.4), PAL.stone, {
          matrix: trs(x, this.terrain.heightAt(x, z) + s * 0.25, z, hash1(i + side) * TAU, 0, 0, s * 1.2, s * 0.65, s),
          variation: 0.12,
          painter,
        });
      }
    }

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.01,
      dithering: true,
    });
    withSoftEdges(mat, { radius: 0.06, wear: 0.12, foot: 0.7, climb: 0.35 });
    const mesh = new THREE.Mesh(b.build(), mat);
    seatFoot(mesh.geometry, null, (x, z) => this.terrain.heightAt(x, z));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  private buildMist(): THREE.Group {
    const group = new THREE.Group();
    const count = 230;
    const positions = new Float32Array(count * 3);
    const phases = new Float32Array(count);
    const sizes = new Float32Array(count);
    const speeds = new Float32Array(count);
    const rnd = mulberry32(812);
    for (let i = 0; i < count; i++) {
      const base = i < 140 ? 0 : i < 190 ? 1 : 2;
      const anchor = FALL_POOLS[base];
      const a = rnd() * TAU;
      const r = Math.sqrt(rnd()) * (base === 0 ? 4.8 : 2.6);
      positions[i * 3] = anchor.x + Math.cos(a) * r * 0.8;
      positions[i * 3 + 1] = anchor.y - 0.3;
      positions[i * 3 + 2] = anchor.z + Math.sin(a) * r;
      phases[i] = rnd();
      sizes[i] = 1.4 + rnd() * 4.4;
      speeds[i] = 0.035 + rnd() * 0.055;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    geo.computeBoundingSphere();

    this.mistUniforms = {
      uTime: { value: 0 },
      uPixelScale: { value: this.pixelScale },
      uMap: { value: mistTexture(256) },
      uColor: { value: new THREE.Color(0xfff0db) },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.mistUniforms,
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform float uPixelScale;
        attribute float aPhase;
        attribute float aSize;
        attribute float aSpeed;
        varying float vAlpha;
        varying float vRot;
        void main() {
          float rise = fract(aPhase + uTime * aSpeed);
          vec3 p = position;
          p.y += rise * 5.4;
          p.x += sin(aPhase * 6.28 + uTime * 0.4 + rise * 4.0) * 1.5 * rise;
          p.z += cos(aPhase * 3.2 + uTime * 0.3 + rise * 3.0) * 1.2 * rise;
          vAlpha = smoothstep(0.0, 0.15, rise) * (1.0 - smoothstep(0.55, 1.0, rise));
          vRot = aPhase * 6.28 + uTime * 0.06;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(aSize * (1.0 + rise * 0.8) * uPixelScale / max(1.0, -mv.z), 8.0, 280.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform vec3 uColor;
        varying float vAlpha;
        varying float vRot;
        void main() {
          vec2 p = gl_PointCoord - 0.5;
          float s = sin(vRot);
          float c = cos(vRot);
          vec2 q = mat2(c, -s, s, c) * p + 0.5;
          vec4 tex = texture2D(uMap, q);
          gl_FragColor = vec4(uColor, tex.a * vAlpha * 0.27);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      toneMapped: true,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    points.renderOrder = 4;
    group.add(points);

    // Broad hand-painted mist cards at the base.
    for (let i = 0; i < 4; i++) {
      const matSprite = new THREE.SpriteMaterial({
        map: mistTexture(256),
        color: 0xfff2df,
        transparent: true,
        opacity: 0.14,
        depthWrite: false,
        toneMapped: false,
        fog: false,
        rotation: i * 0.8,
      });
      const sprite = new THREE.Sprite(matSprite);
      sprite.position.set(58.0 + i * 0.7, 0.9 + i * 0.4, -13.2 + i * 1.3);
      sprite.scale.set(8 + i, 3.5 + i * 0.4, 1);
      sprite.renderOrder = 4;
      group.add(sprite);
      this.mistSprites.push(sprite);
    }

    return group;
  }

  private buildLilies(): THREE.Mesh {
    const b = new MeshBuilder();
    const rnd = mulberry32(3077);
    const main = WATER_BODIES[0];
    for (let i = 0; i < 18; i++) {
      const a = rnd() * TAU;
      const r = Math.sqrt(rnd()) * 0.68;
      const x = main.x + Math.cos(a) * main.radius * r * main.squash;
      const z = main.z + Math.sin(a) * main.radius * r / main.squash;
      const rr = 0.3 + rnd() * 0.48;
      b.add(new THREE.CircleGeometry(1, 7), i % 4 === 0 ? PAL.grassTeal : PAL.grassDeep, {
        matrix: trs(x, main.level + 0.045 + i * 0.0002, z, rnd() * TAU, -Math.PI / 2, 0, rr, rr * (0.72 + rnd() * 0.3), 1),
        variation: 0.12,
      });
      if (i % 3 === 0) {
        b.add(new THREE.ConeGeometry(0.11, 0.22, 5), i % 2 ? PAL.blossomPale : PAL.blossom, {
          matrix: trs(x, main.level + 0.14, z, rnd() * TAU, 0.1, 0.1),
          variation: 0.1,
        });
        b.add(new THREE.SphereGeometry(0.045, 5, 3), PAL.goldBright, {
          matrix: trs(x, main.level + 0.22, z),
          variation: 0.08,
        });
      }
    }
    // A few in the marsh.
    for (let i = 0; i < 5; i++) {
      const body = WATER_BODIES[1];
      const a = rnd() * TAU;
      const r = Math.sqrt(rnd()) * 0.65;
      const x = body.x + Math.cos(a) * body.radius * r * body.squash;
      const z = body.z + Math.sin(a) * body.radius * r / body.squash;
      b.add(new THREE.CircleGeometry(1, 7), PAL.grassTeal, {
        matrix: trs(x, body.level + 0.04, z, rnd() * TAU, -Math.PI / 2, 0, 0.26 + rnd() * 0.3, 0.22 + rnd() * 0.22, 1),
        variation: 0.1,
      });
    }
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.86,
      metalness: 0,
      side: THREE.DoubleSide,
      dithering: true,
    });
    const mesh = new THREE.Mesh(b.build(), mat);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    return mesh;
  }

  private buildSparkles(): THREE.Points {
    const positions: number[] = [];
    const phases: number[] = [];
    const sizes: number[] = [];
    const rnd = mulberry32(2219);

    const main = WATER_BODIES[0];
    for (let i = 0; i < 190; i++) {
      const a = rnd() * TAU;
      const r = Math.sqrt(rnd()) * main.radius * 0.85;
      positions.push(
        main.x + Math.cos(a) * r * main.squash,
        main.level + 0.035,
        main.z + Math.sin(a) * r / main.squash,
      );
      phases.push(rnd());
      sizes.push(0.05 + rnd() * 0.11);
    }
    for (let i = 0; i < STREAM_NODES.length - 1; i++) {
      for (let k = 0; k < 6; k++) {
        const f = rnd();
        const n0 = STREAM_NODES[i];
        const n1 = STREAM_NODES[i + 1];
        positions.push(
          lerp(n0.x, n1.x, f) + (rnd() - 0.5) * 1.4,
          lerp(n0.level, n1.level, f) + 0.04,
          lerp(n0.z, n1.z, f) + (rnd() - 0.5) * 1.4,
        );
        phases.push(rnd());
        sizes.push(0.04 + rnd() * 0.08);
      }
    }
    for (let i = 0; i < 40; i++) {
      const a = rnd() * TAU;
      const r = Math.sqrt(rnd()) * 3.1;
      positions.push(58.6 + Math.cos(a) * r, 0.76, -12 + Math.sin(a) * r);
      phases.push(rnd());
      sizes.push(0.07 + rnd() * 0.15);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('aPhase', new THREE.Float32BufferAttribute(phases, 1));
    geo.setAttribute('aSize', new THREE.Float32BufferAttribute(sizes, 1));
    geo.computeBoundingSphere();

    this.sparkleUniforms = {
      uTime: { value: 0 },
      uPixelScale: { value: this.pixelScale },
      uMap: { value: sparkleTexture(128) },
      uColor: { value: new THREE.Color(0xfff4d2) },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.sparkleUniforms,
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform float uPixelScale;
        attribute float aPhase;
        attribute float aSize;
        varying float vAlpha;
        void main() {
          vec3 p = position;
          p.y += sin(uTime * 0.7 + aPhase * 6.28) * 0.02;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float twinkle = pow(max(0.0, sin(uTime * 1.15 + aPhase * 6.283 + position.x * 0.2)), 9.0);
          vAlpha = 0.15 + twinkle;
          gl_PointSize = clamp(aSize * uPixelScale / max(1.0, -mv.z), 1.0, 24.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform vec3 uColor;
        varying float vAlpha;
        void main() {
          vec4 tex = texture2D(uMap, gl_PointCoord);
          gl_FragColor = vec4(uColor, tex.a * vAlpha * 0.9);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: true,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    points.renderOrder = 5;
    return points;
  }

  update(elapsed: number, hero?: { x: number; z: number }): void {
    if (hero) this.patch.update(hero.x, hero.z, this.sea.visible);
    this.fallUniforms.uTime.value = elapsed;
    this.mistUniforms.uTime.value = elapsed;
    this.sparkleUniforms.uTime.value = elapsed;
    const t = elapsed;
    for (let i = 0; i < this.mistSprites.length; i++) {
      const s = this.mistSprites[i];
      const m = s.material as THREE.SpriteMaterial;
      m.rotation = t * 0.018 + i * 0.9;
      m.opacity = 0.11 + Math.sin(t * 0.22 + i * 1.7) * 0.035;
      s.position.y = 0.9 + i * 0.4 + Math.sin(t * 0.3 + i) * 0.12;
    }
  }
}
