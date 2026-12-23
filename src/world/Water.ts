import * as THREE from 'three';
import { PAL, SUN_DIR } from './palette';
import {
  STREAM_NODES,
  STREAM_WIDTH,
  EMBER_BROOK,
  WATER_BODIES,
  LAKE,
  type Terrain,
  type WaterBody,
  pondRadiusAt,
} from './Terrain';
import { MeshBuilder, wornRock, trs } from './geometry';
import { seatFoot, withSoftEdges } from './softShade';
import { clamp, hash1, lerp, mulberry32, noise2, smoothstep, TAU } from './noise';
import { mistTexture, sparkleTexture } from './textures';

/* ------------------------------------------------------------------ */
/* Shaders                                                             */
/* ------------------------------------------------------------------ */

const waterVert = /* glsl */ `
  uniform float uTime;
  attribute float aFoam;
  attribute float aFlow;
  varying vec2 vUv;
  varying vec3 vWorld;
  varying float vFoam;
  varying float vFlow;
  #include <fog_pars_vertex>
  void main() {
    vec3 p = position;
    float ripple = sin(p.x * 1.2 + p.z * 0.9 + uTime * 0.9) * 0.018
                 + sin(p.z * 2.3 - uTime * 0.6) * 0.01;
    p.y += ripple * (0.45 + aFlow * 0.8);
    vWorld = p;
    vUv = uv;
    vFoam = aFoam;
    vFlow = aFlow;
    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const waterFrag = /* glsl */ `
  uniform float uTime;
  uniform vec3 uDeep;
  uniform vec3 uMid;
  uniform vec3 uShallow;
  uniform vec3 uFoam;
  uniform vec3 uSky;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  uniform vec4 uLake;
  varying vec2 vUv;
  varying vec3 vWorld;
  varying float vFoam;
  varying float vFlow;
  #include <fog_pars_fragment>

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
               mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.55;
    for (int i = 0; i < 3; i++) {
      v += vnoise(p) * a;
      p = p * 2.07 + vec2(11.2, -7.4);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 p = vWorld.xz;
    float t = uTime;
    vec3 n = normalize(vec3(
      -0.16 * sin(p.x * 0.95 + p.y * 0.72 + t * 0.85) - 0.06 * sin(p.x * 2.4 - p.y * 1.8 - t * 1.2),
      1.0,
      -0.13 * cos(p.y * 1.15 - p.x * 0.55 + t * 0.73) - 0.05 * cos(p.y * 3.1 + p.x * 2.1 + t * 1.4)
    ));
    vec3 viewDir = normalize(cameraPosition - vWorld);
    float fres = pow(1.0 - max(dot(n, viewDir), 0.0), 2.1);

    float flowA = fbm(p * 0.4 + vec2(t * 0.024, -t * 0.03));
    float flowB = fbm(p * 1.55 + vec2(-t * 0.11, t * 0.08));
    // Glasswater (#20): the open lake deepens toward its middle, and its
    // foam stays on the rim (a pond's foam attribute spans the whole body).
    vec2 lakeD = vec2((p.x - uLake.x) / uLake.w, (p.y - uLake.y) * uLake.w) / uLake.z;
    float lakeR = length(lakeD);
    float inLake = step(lakeR, 1.4);
    float foamV = vFoam * mix(1.0, smoothstep(0.8, 1.0, lakeR), inLake);
    float shore = smoothstep(0.04, 0.58, foamV);
    vec3 col = mix(uMid, uDeep, (1.0 - shore) * 0.36 + smoothstep(0.22, 0.8, flowA) * 0.34);
    col = mix(col, uShallow, (smoothstep(0.5, 0.88, flowB) * 0.3 + shore * 0.2) * (1.0 - inLake * 0.55));
    float open = smoothstep(1.02, 0.5, lakeR);
    col = mix(col, uDeep * 0.84, inLake * (0.3 + open * 0.42));
    col = mix(col, uSky, fres * 0.25);

    // Painted movement streaks.
    float streak = smoothstep(0.48, 0.86, fbm(vec2(p.x * 1.1, p.y * 2.2 + t * (0.22 + vFlow * 0.3))));
    col += uShallow * streak * 0.07;

    // Sun glitter.
    vec3 refl = reflect(-uSunDir, n);
    float spec = pow(max(dot(refl, viewDir), 0.0), 160.0);
    float broad = pow(max(dot(refl, viewDir), 0.0), 14.0) * 0.035;
    col += uSunColor * (spec * 0.95 + broad * 1.35);

    // Shore and lip foam, broken into painterly lace by noise.
    float foamNoise = fbm(p * 2.4 + vec2(t * 0.09, -t * 0.13));
    float shoreFoam = smoothstep(0.35, 0.82, foamV) * smoothstep(0.38, 0.78, foamNoise);
    float lipFoam = smoothstep(0.82, 1.0, foamV) * 0.48;
    col = mix(col, uFoam, clamp(shoreFoam * 0.73 + lipFoam, 0.0, 0.8));

    // Tiny caustic ribbons beneath the surface.
    float caustic = smoothstep(0.7, 0.92, abs(fbm(p * 0.8 + vec2(t * 0.05, -t * 0.03)) - 0.5) * 2.4);
    col += uShallow * caustic * 0.08;

    // Slow rain of ripples across the pond.
    float ripA = fract(t * 0.105);
    float ripB = fract(t * 0.087 + 0.37);
    float ripC = fract(t * 0.128 + 0.71);
    float ripple = 0.0;
    ripple += smoothstep(0.075, 0.0, abs(length(p - vec2(46.5, -14.5)) - ripA * 5.4)) * (1.0 - ripA);
    ripple += smoothstep(0.06, 0.0, abs(length(p - vec2(51.5, -11.5)) - ripB * 3.7)) * (1.0 - ripB);
    ripple += smoothstep(0.05, 0.0, abs(length(p - vec2(49.5, -16.2)) - ripC * 2.8)) * (1.0 - ripC);
    col += uShallow * ripple * 0.14;

    float alpha = mix(0.91, 0.985, fres) + clamp(lipFoam, 0.0, 1.0) * 0.06;
    alpha = clamp(alpha, 0.88, 0.995);
    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
    #include <dithering_fragment>
  }
`;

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
  uniform float uTime;
  uniform vec3 uMid;
  uniform vec3 uShallow;
  uniform vec3 uFoam;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  varying vec2 vUv;
  varying vec3 vWorld;
  varying float vFoam;
  #include <fog_pars_fragment>

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
               mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.55;
    for (int i = 0; i < 3; i++) { v += vnoise(p) * a; p = p * 2.03 + 13.1; a *= 0.5; }
    return v;
  }

  void main() {
    float t = uTime;
    vec2 uv = vUv;
    float scroll = uv.y * 1.8 + t * 0.62;
    float streak = fbm(vec2(uv.x * 8.5, scroll * 7.0));
    float fine = fbm(vec2(uv.x * 21.0, scroll * 21.0 + 4.0));
    float lace = smoothstep(0.38, 0.72, streak * 0.7 + fine * 0.5);
    vec3 col = mix(uMid, uShallow, lace * 0.85);
    col = mix(col, uFoam, smoothstep(0.6, 0.92, lace) * 0.78);
    float bottom = smoothstep(0.52, 1.0, uv.y);
    col = mix(col, uFoam, bottom * (0.35 + fine * 0.35));
    // foam gathers on the lip too
    col = mix(col, uFoam, smoothstep(0.18, 0.0, uv.y) * 0.4);
    float edge = smoothstep(0.0, 0.12, uv.x) * smoothstep(1.0, 0.88, uv.x);
    float alpha = (0.8 + lace * 0.2) * edge * smoothstep(0.0, 0.06, uv.y);
    vec3 viewDir = normalize(cameraPosition - vWorld);
    vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
    float halo = pow(max(dot(viewDir, -uSunDir), 0.0), 1.5);
    col += uSunColor * halo * 0.24;
    gl_FragColor = vec4(col, alpha * 0.97);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
    #include <dithering_fragment>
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
  private readonly stillUniforms: Record<string, THREE.IUniform>;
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

    this.stillUniforms = THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uDeep: { value: new THREE.Color(PAL.waterDeep) },
        uMid: { value: new THREE.Color(PAL.waterMid) },
        uShallow: { value: new THREE.Color(PAL.waterShallow) },
        uFoam: { value: new THREE.Color(PAL.foam) },
        uSky: { value: new THREE.Color(0x9fc8cd) },
        uLake: { value: new THREE.Vector4(LAKE.x, LAKE.z, LAKE.radius, LAKE.squash) },
        uSunColor: { value: new THREE.Color(PAL.sunCream).multiplyScalar(1.4) },
        uSunDir: { value: new THREE.Vector3(SUN_DIR.x, SUN_DIR.y, SUN_DIR.z).normalize() },
      },
    ]);
    const stillMat = new THREE.ShaderMaterial({
      uniforms: this.stillUniforms,
      vertexShader: waterVert,
      fragmentShader: waterFrag,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: true,
      vertexColors: false,
    });

    this.fallUniforms = THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uMid: { value: new THREE.Color(PAL.waterMid) },
        uShallow: { value: new THREE.Color(PAL.waterShallow) },
        uFoam: { value: new THREE.Color(PAL.foam) },
        uSunColor: { value: new THREE.Color(PAL.sunCream).multiplyScalar(1.2) },
        uSunDir: { value: new THREE.Vector3(SUN_DIR.x, SUN_DIR.y, SUN_DIR.z).normalize() },
      },
    ]);
    const fallMat = new THREE.ShaderMaterial({
      uniforms: this.fallUniforms,
      vertexShader: fallVert,
      fragmentShader: fallFrag,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: true,
    });

    const still = this.buildStillWater();
    const stillMesh = new THREE.Mesh(still, stillMat);
    stillMesh.renderOrder = 2;
    stillMesh.frustumCulled = false;
    this.group.add(stillMesh);

    const falls = this.buildFalls();
    const fallMesh = new THREE.Mesh(falls, fallMat);
    fallMesh.renderOrder = 3;
    fallMesh.frustumCulled = false;
    this.group.add(fallMesh);

    this.group.add(this.buildCascadeRocks());
    this.group.add(this.buildMist());
    this.group.add(this.buildSparkles());
    this.group.add(this.buildLilies());
  }

  /* ---------------------------------------------------------------- */
  /* Geometry                                                         */
  /* ---------------------------------------------------------------- */

  private buildStillWater(): THREE.BufferGeometry {
    const pos: number[] = [];
    const uv: number[] = [];
    const foam: number[] = [];
    const flow: number[] = [];

    for (const body of WATER_BODIES) {
      this.pushPond(pos, uv, foam, flow, body);
    }

    this.pushStream(pos, uv, foam, flow, STREAM_NODES, STREAM_WIDTH);
    this.pushStream(pos, uv, foam, flow, EMBER_BROOK, 2.6);
    this.pushFoamRing(pos, uv, foam, flow, 58.62, 0.735, -12, 1.3, 3.6, 34, 0.95);

    for (const pool of FALL_POOLS) {
      this.pushDisc(pos, uv, foam, flow, pool.x, pool.y, pool.z, pool.r, pool.r, 24, 3, 0.55, 0.7);
      this.pushFoamRing(pos, uv, foam, flow, pool.x, pool.y + 0.02, pool.z, pool.r * 0.55, pool.r * 1.14, 28, 0.9);
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('aFoam', new THREE.Float32BufferAttribute(foam, 1));
    g.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 1));
    g.computeBoundingSphere();
    return g;
  }

  private pushDisc(
    pos: number[],
    uv: number[],
    foam: number[],
    flow: number[],
    cx: number,
    y: number,
    cz: number,
    rx: number,
    rz: number,
    segments: number,
    rings: number,
    rimFoam: number,
    flowValue: number,
  ): void {
    // Center fan closes the little pool surface.
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * TAU;
      const a1 = ((i + 1) / segments) * TAU;
      const rOuter = 0.18;
      const w0 = 1 + 0.03 * Math.sin(a0 * 5 + 1.7);
      const w1 = 1 + 0.03 * Math.sin(a1 * 5 + 1.7);
      pos.push(cx, y, cz);
      uv.push(0.5, 0.5);
      foam.push(0);
      flow.push(flowValue);
      pos.push(cx + Math.cos(a1) * rx * rOuter * w1, y, cz + Math.sin(a1) * rz * rOuter * w1);
      uv.push(0.5 + Math.cos(a1) * 0.09, 0.5 + Math.sin(a1) * 0.09);
      foam.push(0.02);
      flow.push(flowValue);
      pos.push(cx + Math.cos(a0) * rx * rOuter * w0, y, cz + Math.sin(a0) * rz * rOuter * w0);
      uv.push(0.5 + Math.cos(a0) * 0.09, 0.5 + Math.sin(a0) * 0.09);
      foam.push(0.02);
      flow.push(flowValue);
    }
    for (let r = 0; r < rings; r++) {
      const f0 = r / rings;
      const f1 = (r + 1) / rings;
      for (let i = 0; i < segments; i++) {
        const a0 = (i / segments) * TAU;
        const a1 = ((i + 1) / segments) * TAU;
        const r0 = 0.18 + f0 * 0.82;
        const r1 = 0.18 + f1 * 0.82;
        const wob0 = 1 + 0.03 * Math.sin(a0 * 5 + 1.7);
        const wob1 = 1 + 0.03 * Math.sin(a1 * 5 + 1.7);
        const pts = [
          [cx + Math.cos(a0) * rx * r0 * wob0, cz + Math.sin(a0) * rz * r0 * wob0],
          [cx + Math.cos(a1) * rx * r0 * wob1, cz + Math.sin(a1) * rz * r0 * wob1],
          [cx + Math.cos(a1) * rx * r1 * wob1, cz + Math.sin(a1) * rz * r1 * wob1],
          [cx + Math.cos(a0) * rx * r1 * wob0, cz + Math.sin(a0) * rz * r1 * wob0],
        ];
        const fv0 = rimFoam * smoothstep(0.55, 1.0, f0);
        const fv1 = rimFoam * smoothstep(0.55, 1.0, f1);
        const uvs = [
          [f0 * 0.5 + 0.5 + Math.cos(a0) * f0 * 0.5, 0.5 + Math.sin(a0) * f0 * 0.5],
          [f0 * 0.5 + 0.5 + Math.cos(a1) * f0 * 0.5, 0.5 + Math.sin(a1) * f0 * 0.5],
          [f1 * 0.5 + 0.5 + Math.cos(a1) * f1 * 0.5, 0.5 + Math.sin(a1) * f1 * 0.5],
          [f1 * 0.5 + 0.5 + Math.cos(a0) * f1 * 0.5, 0.5 + Math.sin(a0) * f1 * 0.5],
        ];
        const push = (k: number, fv: number): void => {
          pos.push(pts[k][0], y, pts[k][1]);
          uv.push(uvs[k][0], uvs[k][1]);
          foam.push(fv);
          flow.push(flowValue);
        };
        push(0, fv0);
        push(1, fv0);
        push(2, fv1);
        push(1, fv0);
        push(3, fv1);
        push(2, fv1);
      }
    }
  }

  private pushPond(
    pos: number[],
    uv: number[],
    foam: number[],
    flow: number[],
    body: WaterBody,
  ): void {
    const segments = 72;
    const rim = 0.995;
    const flowValue = body.kind === 'marsh' ? 0.15 : 0.25;
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * TAU;
      const a1 = ((i + 1) / segments) * TAU;
      const R0 = pondRadiusAt(a0, body) * rim;
      const R1 = pondRadiusAt(a1, body) * rim;
      const p0x = body.x + Math.cos(a0) * R0 * body.squash;
      const p0z = body.z + Math.sin(a0) * R0 / body.squash;
      const p1x = body.x + Math.cos(a1) * R1 * body.squash;
      const p1z = body.z + Math.sin(a1) * R1 / body.squash;
      // A watertight triangle fan; the shader supplies all the movement.
      pos.push(body.x, body.level, body.z);
      uv.push(0.5, 0.5);
      foam.push(0.01);
      flow.push(flowValue);
      pos.push(p0x, body.level, p0z);
      uv.push(0.5 + Math.cos(a0) * 0.5, 0.5 + Math.sin(a0) * 0.5);
      foam.push(body.kind === 'marsh' ? 0.74 : 0.58);
      flow.push(flowValue);
      pos.push(p1x, body.level, p1z);
      uv.push(0.5 + Math.cos(a1) * 0.5, 0.5 + Math.sin(a1) * 0.5);
      foam.push(body.kind === 'marsh' ? 0.74 : 0.58);
      flow.push(flowValue);
    }
  }

  private pushStream(
    pos: number[],
    uv: number[],
    foam: number[],
    flow: number[],
    nodes: ReadonlyArray<{ x: number; z: number; level: number }>,
    streamWidth: number,
  ): void {
    const STREAM_NODES = nodes;
    const STREAM_WIDTH = streamWidth;
    const rows: Array<{ x: number; z: number; level: number }> = [];
    const dists: number[] = [];
    let total = 0;
    for (let i = 0; i < STREAM_NODES.length; i++) {
      const n = STREAM_NODES[i];
      const prev = STREAM_NODES[Math.max(0, i - 1)];
      const next = STREAM_NODES[Math.min(STREAM_NODES.length - 1, i + 1)];
      const tx = next.x - prev.x;
      const tz = next.z - prev.z;
      const tl = Math.hypot(tx, tz) || 1;
      const nx = -tz / tl;
      const nz = tx / tl;
      if (i === 0) {
        dists.push(0);
      } else {
        total += Math.hypot(n.x - STREAM_NODES[i - 1].x, n.z - STREAM_NODES[i - 1].z);
        dists.push(total);
      }
      const width = STREAM_WIDTH * (0.78 + 0.16 * Math.sin(i * 1.7 + 0.8));
      for (let s = 0; s < 3; s++) {
        const off = (s - 1) * width * 0.5; // -half, 0, +half
        const edge = s === 0 || s === 2;
        rows.push({
          x: n.x + nx * off,
          z: n.z + nz * off,
          level: n.level + (edge ? -0.008 : 0.012),
        });
      }
    }
    const vLen = total || 1;
    for (let i = 0; i < STREAM_NODES.length - 1; i++) {
      for (let s = 0; s < 2; s++) {
        const aIdx = i * 3 + s;
        const bIdx = i * 3 + s + 1;
        const cIdx = (i + 1) * 3 + s;
        const dIdx = (i + 1) * 3 + s + 1;
        const a = rows[aIdx];
        const b = rows[bIdx];
        const c = rows[cIdx];
        const d = rows[dIdx];
        const u0 = s * 0.5;
        const u1 = (s + 1) * 0.5;
        const v0 = dists[i] / vLen;
        const v1 = dists[i + 1] / vLen;
        const edgeFoam0 = s === 0 ? 0.5 : s === 1 ? 0.06 : 0.4;
        const edgeFoam1 = s === 0 ? 0.5 : s === 1 ? 0.06 : 0.4;
        const push = (p: { x: number; z: number; level: number }, u: number, v: number, fv: number): void => {
          pos.push(p.x, p.level, p.z);
          uv.push(u, v);
          foam.push(fv);
          flow.push(1);
        };
        const wob = Math.sin(i * 2.1 + s) * 0.03;
        push(a, u0, v0 + wob, edgeFoam0);
        push(b, u1, v0 - wob, edgeFoam1);
        push(d, u1, v1 + wob, edgeFoam1);
        push(a, u0, v0 + wob, edgeFoam0);
        push(d, u1, v1 + wob, edgeFoam1);
        push(c, u0, v1 - wob, edgeFoam0);
      }
    }
  }

  private pushFoamRing(
    pos: number[],
    uv: number[],
    foam: number[],
    flow: number[],
    cx: number,
    y: number,
    cz: number,
    inner: number,
    outer: number,
    segments: number,
    foamValue: number,
  ): void {
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * TAU;
      const a1 = ((i + 1) / segments) * TAU;
      const wob = 1 + 0.08 * Math.sin(a0 * 5.0 + 1.3);
      const wob1 = 1 + 0.08 * Math.sin(a1 * 5.0 + 1.3);
      const p0 = [cx + Math.cos(a0) * inner * wob, cz + Math.sin(a0) * inner * wob];
      const p1 = [cx + Math.cos(a1) * inner * wob1, cz + Math.sin(a1) * inner * wob1];
      const p2 = [cx + Math.cos(a1) * outer * wob1, cz + Math.sin(a1) * outer * wob1];
      const p3 = [cx + Math.cos(a0) * outer * wob, cz + Math.sin(a0) * outer * wob];
      const push = (p: number[], fv: number): void => {
        pos.push(p[0], y, p[1]);
        uv.push(0.5, 0.5);
        foam.push(fv);
        flow.push(0.8);
      };
      push(p0, 0.4);
      push(p1, 0.4);
      push(p2, foamValue);
      push(p1, 0.4);
      push(p3, foamValue);
      push(p2, foamValue);
    }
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

  update(elapsed: number): void {
    this.stillUniforms.uTime.value = elapsed;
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
