import { touch, touchPath } from '../touch';
import * as THREE from 'three';
import { PAL, SUN_DIR } from '../../../world/palette';
import { MATTER_DEPTH_GLSL, matterUniforms } from './MatterPass';
import { vfxNoise } from '../kit/noise';

/**
 * Thrown water (#78): thick streams along a path, with a real surface that
 * bends the scene behind it, carries foam, and tears into spray at its ends;
 * plus instanced droplets with ballistic arcs. Streams are pooled dynamic
 * tubes; nothing allocates per cast.
 */
const SEGMENTS = 56;
const SIDES = 14;
const STREAMS = 10;
const DROPS = 2400;
const WAVES = 6;
const BALLS = 3;
const WAVE_COLS = 72;
const WAVE_ROWS = 22;

export interface StreamSpawn {
  /** Body radius (m) at its thickest. */
  radius: number;
  duration: number;
  delay?: number;
  /** Flatten across the vertical: 1 = round, 0.35 = a sheet or wave. */
  flat?: number;
  /** Seconds for the head to run the whole path. */
  run?: number;
  /** Length of the body as a fraction of the path (1 = the whole path stays filled). */
  body?: number;
  /** How much foam (0..1.5). */
  foam?: number;
}

interface Stream {
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  material: THREE.ShaderMaterial;
  active: boolean;
  t: number;
  delay: number;
  duration: number;
  run: number;
  body: number;
}

interface Drop {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  t: number;
  life: number;
  floor: number;
  /** Rain falls at its own speed and splashes where it lands. */
  rain: boolean;
  /** 0 a bead; 2… clear water stretched as it flies; 4… a sheet that tears. The fraction tells them apart. */
  torn: number;
}

/** How water looks: the scene bent through it, sun, foam. Shared with the dragon (#116). */
export const WATER_SURFACE = /* glsl */ `
  uniform sampler2D uNoise;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uDeep;
  uniform vec3 uShallow;
  uniform vec3 uFoam;
  uniform float uTime;
  uniform float uBend; // how far it bends what is behind it
  ${MATTER_DEPTH_GLSL}
  vec3 sky(vec3 d) {
    float h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 c = mix(vec3(0.2, 0.26, 0.2), vec3(1.1, 0.85, 0.6), smoothstep(0.3, 0.52, h));
    return mix(c, vec3(0.22, 0.46, 0.8), smoothstep(0.52, 0.85, h));
  }
  vec3 waterColor(vec3 n, vec3 eye, float viewZ, float thick, float foam) {
    vec2 screen = gl_FragCoord.xy * uView.xy;
    vec3 vn = (viewMatrix * vec4(n, 0.0)).xyz;
    vec2 bend = vn.xy * uBend * clamp(9.0 / viewZ, 0.25, 1.5);
    vec3 behind = texture2D(uSceneColor, clamp(screen - bend, 0.002, 0.998)).rgb;
    float facing = clamp(dot(n, eye), 0.0, 1.0);
    vec3 tint = exp(-(vec3(1.0) - uShallow) * thick * 2.2);
    float through = pow(clamp(dot(-eye, uSunDir) * 0.5 + 0.5, 0.0, 1.0), 2.0);
    float lambert = clamp(dot(n, uSunDir) * 0.6 + 0.4, 0.0, 1.0);
    vec3 color = behind * tint;
    color = mix(color, mix(uDeep, uShallow, lambert) * (0.55 + lambert * 0.55 + through * 0.6), clamp(thick * 0.72, 0.0, 0.88));
    vec3 r = reflect(-eye, n);
    float fresnel = 0.03 + 0.97 * pow(1.0 - facing, 5.0);
    color = mix(color, sky(r), clamp(fresnel, 0.0, 1.0) * 0.85);
    float s = clamp(dot(r, uSunDir), 0.0, 1.0);
    color += uSunColor * (pow(s, 160.0) * 4.0 + pow(s, 24.0) * 0.18);
    vec3 white = uFoam * (0.5 + 0.75 * clamp(dot(n, uSunDir) * 0.5 + 0.5, 0.0, 1.0));
    return mix(color, white, clamp(foam, 0.0, 1.0));
  }
`;

const STREAM_VERT = /* glsl */ `
  attribute vec3 centre;
  attribute float along;
  attribute float around;
  uniform float uHead;
  uniform float uTail;
  uniform float uTime;
  uniform float uSeed;
  uniform sampler2D uNoise;
  varying vec3 vWorld;
  varying vec3 vN;
  varying vec2 vUv;
  varying float vBody;
  varying float vViewZ;
  #include <fog_pars_vertex>
  void main() {
    // Swell behind the head, taper to the tail.
    float u = clamp((along - uTail) / max(0.001, uHead - uTail), 0.0, 1.0);
    float inside = step(uTail, along) * step(along, uHead);
    float swell = pow(sin(3.14159 * pow(u, 1.7)), 0.62) * inside;
    float lump = texture2D(uNoise, vec2(along * 2.4 - uTime * 1.5 + uSeed, around * 1.0)).r;
    float lump2 = texture2D(uNoise, vec2(along * 6.0 - uTime * 2.6, around * 2.0 + uSeed)).b;
    float k = swell * (0.78 + (lump - 0.45) * 1.1 + (lump2 - 0.5) * 0.35);
    vec3 world = mix(centre, position, max(0.0, k));
    vWorld = world;
    vN = normal;
    vUv = vec2(along, around);
    vBody = u * inside;
    vec4 mvPosition = viewMatrix * vec4(world, 1.0);
    vViewZ = -mvPosition.z;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const STREAM_FRAG = /* glsl */ `
  uniform float uFoamAmount;
  uniform float uFade;
  uniform float uSeed;
  varying vec3 vWorld;
  varying vec3 vN;
  varying vec2 vUv;
  varying float vBody;
  varying float vViewZ;
  ${WATER_SURFACE}
  #include <fog_pars_fragment>
  void main() {
    float gap = sceneGap(vViewZ);
    if (gap < 0.0) discard;
    vec3 eye = normalize(cameraPosition - vWorld);
    vec3 facet = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
    if (dot(facet, eye) < 0.0) facet = -facet;
    vec3 n = normalize(vN);
    if (dot(n, eye) < 0.0) n = -n;
    n = normalize(mix(n, facet, 0.45));
    vec2 flow = vec2(vUv.x * 5.0 - uTime * 2.2, vUv.y * 2.0 + uSeed);
    float a = texture2D(uNoise, flow).r;
    float b = texture2D(uNoise, flow * vec2(2.3, 2.0) + vec2(-uTime * 0.9, 0.3)).b;
    float c = texture2D(uNoise, flow * vec2(1.4, 1.0) + 0.37).g;
    n = normalize(n + vec3(a - 0.5, (b - 0.5) * 0.8, c - 0.5) * 0.9);
    // Holes tear in the body toward the ends and as it falls apart.
    float edge = min(vBody * 5.0, (1.0 - vBody) * 9.0);
    float solid = clamp(edge, 0.0, 1.0) - uFade * 1.25 + (a * 0.6 + b * 0.5 - 0.5) * 0.95;
    if (solid < 0.02) discard;
    float thick = clamp(0.35 + dot(n, eye) * 0.75, 0.15, 1.1);
    // Foam in long streaks, thick at the torn edges and the leading crest.
    float streak = smoothstep(0.52, 0.75, a * 0.62 + b * 0.5);
    float foam = streak * 0.75 + smoothstep(0.3, 0.02, solid) + smoothstep(0.8, 0.98, vBody) * (0.35 + b);
    foam += smoothstep(0.35, 0.0, gap) * 0.8;
    vec3 color = waterColor(n, eye, vViewZ, thick, foam * uFoamAmount);
    gl_FragColor = vec4(color, 1.0);
    #include <fog_fragment>
  }
`;

const DROP_VERT = /* glsl */ `
  attribute vec4 iDrop;  // xyz, size
  attribute vec4 iSpeed; // velocity, foam (from 2 on: torn water, see Drop.torn)
  varying vec2 vP;
  varying vec3 vWorld;
  varying float vViewZ;
  varying float vFoam;
  #include <fog_pars_vertex>
  void main() {
    // A camera-facing bead stretched along its motion.
    vec3 eye = normalize(cameraPosition - iDrop.xyz);
    vec3 v = iSpeed.xyz - eye * dot(iSpeed.xyz, eye);
    float speed = length(v);
    vec3 along = speed > 0.3 ? v / speed : vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vec3 side = normalize(cross(along, eye));
    vP = position.xy;
    // A drop before the lens is still a drop, not a ball.
    float size = iDrop.w * clamp(length(cameraPosition - iDrop.xyz) / 5.0, 0.15, 1.0);
    vWorld = iDrop.xyz + side * position.x * size + along * position.y * size * (1.0 + min(speed * 0.16, 2.6) + max(0.0, speed - 13.0) * 1.5);
    if (iSpeed.w >= 4.0) {
      // Every sheet lies its own way.
      float turn = (fract(iSpeed.w) - 0.5) * 2.4;
      vec2 q = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * position.xy;
      vWorld = iDrop.xyz + (side * q.x * 0.8 + along * q.y * (1.0 + min(speed * 0.22, 1.2))) * size;
    } else if (iSpeed.w >= 2.0) vWorld = iDrop.xyz + side * position.x * size * 0.55 + along * position.y * size * (1.0 + min(speed * 0.5, 3.0));
    vFoam = iSpeed.w;
    vec4 mvPosition = viewMatrix * vec4(vWorld, 1.0);
    vViewZ = -mvPosition.z;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const DROP_FRAG = /* glsl */ `
  varying vec2 vP;
  varying vec3 vWorld;
  varying float vViewZ;
  varying float vFoam;
  ${WATER_SURFACE}
  #include <fog_pars_fragment>
  void main() {
    float r = dot(vP, vP);
    if (r > 1.0 || sceneGap(vViewZ) < 0.0) discard;
    vec3 eye = normalize(cameraPosition - vWorld);
    vec3 vn = vec3(vP, sqrt(1.0 - r));
    if (vFoam >= 2.0) {
      float seed = fract(vFoam);
      float rim = r;
      if (vFoam >= 4.0) {
        // A sheet: ragged, full of holes, folded.
        vec2 q = vP * 0.16 + seed * 7.0;
        float a = texture2D(uNoise, q).r, b = texture2D(uNoise, q * 2.6 + 0.4).b;
        float body = 1.05 - r + (a - 0.5) * 1.7 + (b - 0.5) * 0.9;
        if (body < 0.42) discard;
        rim = 1.0 - smoothstep(0.42, 0.85, body);
        vn = normalize(vec3(vP * 0.3 + vec2(a - 0.5, b - 0.5) * 0.9, 1.0));
      } else if (abs(vP.x) > 1.0 - 0.45 * (vP.y * 0.5 + 0.5)) discard;
      vec3 n = normalize(vn * mat3(viewMatrix));
      if (vFoam >= 4.0) {
        // Nearly nothing of its own: threads of white in it, gone before its edge, so it has no outline.
        vec2 q2 = vP * vec2(0.34, 0.13) + seed * 5.0;
        float thread = smoothstep(0.45, 0.8, texture2D(uNoise, q2).r * 0.6 + texture2D(uNoise, q2 * 2.7 + 0.2).b * 0.5);
        vec3 back = texture2D(uSceneColor, clamp(gl_FragCoord.xy * uView.xy - vn.xy * 0.006, 0.002, 0.998)).rgb;
        float lies = (1.0 - rim);
        gl_FragColor = vec4(mix(back, uFoam * 0.95, lies * (0.1 + 0.7 * thread)), 1.0);
        #include <fog_fragment>
        return;
      }
      // Clear: what is behind, bent, with a bright edge and the sun in it.
      vec3 clear_ = waterColor(n, eye, vViewZ, 0.06, 0.0);
      gl_FragColor = vec4(mix(clear_, uFoam * 0.95, 0.1 + 0.5 * rim * rim), 1.0);
      #include <fog_fragment>
      return;
    }
    vec3 n = normalize(vn * mat3(viewMatrix));
    gl_FragColor = vec4(waterColor(n, eye, vViewZ, 0.55, vFoam), 1.0);
    #include <fog_fragment>
  }
`;

/** A breaking wave: a curling profile swept over an arc, running outward. */
const WAVE_VERT = /* glsl */ `
  attribute vec2 cell;    // across the arc (0..1), along the profile (0..1, back foot → curl tip)
  attribute vec2 ground;  // height of the ground under this column, and how much of the wave stands there (0..1)
  uniform vec4 uArc;      // centre x, z, yaw, span
  uniform vec4 uRun;      // radius, height, crest lean, seed
  uniform float uRoll;    // 0 torn and short, 1 a long unbroken roller
  uniform float uTime;
  uniform sampler2D uNoise;
  varying vec3 vWorld;
  varying vec3 vN;
  varying vec2 vUv;
  varying float vBody;
  varying float vViewZ;
  varying float vKeep;
  #include <fog_pars_vertex>
  vec2 profile(float s, float lean) {
    // Long back, steep shoulder, then the lip throwing forward and down.
    if (s < 0.6) {
      float u = s / 0.6;
      return vec2(mix(-1.9, 0.02, pow(u, 0.8)), u * u * (3.0 - 2.0 * u));
    }
    float t = (s - 0.6) / 0.4;
    float a = mix(1.5708, -1.1, t) ;
    float r = mix(0.36, 0.2, t) * lean;
    return vec2(cos(a) * r + t * 0.12 * lean, 1.0 - 0.36 * lean + sin(a) * r);
  }
  vec3 place(vec2 c) {
    float a = uArc.z - uArc.w * 0.5 + uArc.w * c.x;
    float ends = pow(sin(3.14159 * clamp(c.x, 0.0, 1.0)), mix(0.55, 0.26, uRoll));
    float n = texture2D(uNoise, vec2(c.x * mix(1.7, 0.42, uRoll) + uRun.w, uTime * 0.35)).r;
    float n2 = texture2D(uNoise, vec2(c.x * mix(4.5, 1.6, uRoll) - uRun.w, c.y * 0.8 - uTime * 0.8)).b;
    float h = uRun.y * ends * mix(0.68 + n * 0.7, 0.9 + n * 0.3, uRoll) * (0.12 + 0.88 * ground.y);
    vec2 p = profile(c.y, uRun.z) * vec2(h * 0.95, h);
    p += vec2(n2 - 0.5, n - 0.5) * mix(0.3, 0.2, uRoll) * h * smoothstep(0.1, 0.7, c.y);
    float r = uRun.x + p.x - (1.0 - ends) * uRun.y * 0.9 + (n - 0.5) * uRun.y * mix(0.8, 0.5, uRoll);
    return vec3(uArc.x + sin(a) * r, p.y, uArc.y + cos(a) * r);
  }
  void main() {
    vec3 p = place(cell);
    vec3 du = place(cell + vec2(0.012, 0.0)) - p;
    vec3 dv = place(cell + vec2(0.0, 0.02)) - p;
    vN = normalize(cross(dv, du));
    vWorld = p + vec3(0.0, ground.x - 0.08, 0.0);
    vUv = cell;
    vKeep = ground.y;
    vBody = cell.y;
    vec4 mvPosition = viewMatrix * vec4(vWorld, 1.0);
    vViewZ = -mvPosition.z;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const WAVE_FRAG = /* glsl */ `
  uniform float uFade;
  uniform vec4 uRun;
  uniform float uRoll;
  varying vec3 vWorld;
  varying vec3 vN;
  varying vec2 vUv;
  varying float vBody;
  varying float vViewZ;
  varying float vKeep;
  ${WATER_SURFACE}
  #include <fog_pars_fragment>
  void main() {
    float gap = sceneGap(vViewZ);
    if (gap < 0.0) discard;
    vec3 eye = normalize(cameraPosition - vWorld);
    vec3 n = normalize(vN);
    if (dot(n, eye) < 0.0) n = -n;
    // Streaks are drawn up the face and thrown off the lip.
    vec2 flow = vec2(vUv.x * mix(9.0, 3.4, uRoll) + uRun.w, vUv.y * 1.3 - uTime * 1.5);
    float a = texture2D(uNoise, flow * vec2(1.0, 0.45)).r;
    float b = texture2D(uNoise, flow * vec2(2.2, 0.8) + 0.4).b;
    float c = texture2D(uNoise, vec2(vUv.x * mix(5.0, 2.0, uRoll), vUv.y * 1.1 - uTime * 0.7)).g;
    n = normalize(n + vec3(a - 0.5, (b - 0.5) * 0.7, c - 0.5) * 0.75);
    float side = min(vUv.x, 1.0 - vUv.x) * 9.0;
    float solid = min(min(side, 1.0), min(vUv.y * 7.0, (1.0 - vUv.y) * 5.0)) - uFade * 1.3 - (1.0 - vKeep) * 2.0 + (a * 0.6 + b * 0.55 - 0.52) * 1.05;
    if (solid < 0.02) discard;
    float lip = smoothstep(0.52, 0.72, vUv.y);
    float foam = smoothstep(0.5, 0.62, a * 0.55 + b * 0.5) * (0.2 + lip * 0.8) * (0.55 + 0.45 * step(0.5, c)) + smoothstep(0.32, 0.03, solid) * 0.9 + smoothstep(0.88, 1.0, vUv.y) * 0.7;
    foam += smoothstep(0.4, 0.0, gap) * 0.9;
    // The thin upper face lets the sun through: the green heart of a wave.
    float thick = mix(1.25, 0.72, lip) + (c - 0.5) * 0.5;
    gl_FragColor = vec4(waterColor(n, eye, vViewZ, thick, foam), 1.0);
    #include <fog_fragment>
  }
`;

interface Wave {
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  material: THREE.ShaderMaterial;
  active: boolean;
  t: number;
  delay: number;
  duration: number;
  r0: number;
  r1: number;
  height: number;
  yaw: number;
  span: number;
  x: number;
  z: number;
  spat: number;
  driven: boolean;
}

/** Columns of a wave: what `DrivenWave.keep` is counted in. */
export const WAVE_COLUMNS = WAVE_COLS + 1;

/** #101 Riptide: a wave whose owner moves it. Set the fields each frame, then `Water.drive`. */
export interface DrivenWave {
  x: number;
  z: number;
  yaw: number;
  span: number;
  /** Distance of the crest from (x, z). */
  r: number;
  height: number;
  /** 0.3 upright … 1.15 breaking. */
  lean: number;
  /** 0 whole … 1 gone. */
  fade: number;
  /** How much of it stands, per column: a wall takes a piece out of it. */
  keep: Float32Array;
}

/** #101 Water Prison: a ball of water its owner moves. */
export interface WaterBall {
  readonly mesh: THREE.Mesh;
  active: boolean;
  x: number;
  y: number;
  z: number;
  r: number;
  /** 0 water … 1 ice. */
  ice: number;
  /** 0 whole … 1 gone. */
  fade: number;
}

const BALL_VERT = /* glsl */ `
  uniform vec4 uAt; // centre, radius
  uniform vec3 uBall; // ice, fade, seed
  uniform float uTime;
  uniform sampler2D uNoise;
  varying vec3 vWorld;
  varying vec3 vD;
  varying float vViewZ;
  #include <fog_pars_vertex>
  float facets(vec3 d) {
    float m = 0.0;
    for (int i = 0; i < 16; i++) {
      float k = float(i) + 0.5;
      float y = 1.0 - k / 8.0;
      float a = k * 2.39996 + uBall.z;
      float w = sqrt(1.0 - y * y);
      m = max(m, dot(d, vec3(cos(a) * w, y, sin(a) * w)) * (1.0 + 0.09 * sin(k * 5.3 + uBall.z)));
    }
    return 0.93 / max(m, 0.5);
  }
  void main() {
    vec3 d = normalize(position);
    float t = uTime + uBall.z;
    float a = texture2D(uNoise, d.xy * 0.34 + vec2(t * 0.11, -t * 0.17)).r;
    float b = texture2D(uNoise, d.zy * 0.62 + vec2(-t * 0.23, t * 0.13)).b;
    float r = mix(1.0 + (a - 0.5) * 0.24 + (b - 0.5) * 0.05, facets(d), uBall.x);
    vWorld = uAt.xyz + d * r * uAt.w;
    vD = d;
    vec4 mvPosition = viewMatrix * vec4(vWorld, 1.0);
    vViewZ = -mvPosition.z;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const BALL_FRAG = /* glsl */ `
  uniform vec3 uBall;
  varying vec3 vWorld;
  varying vec3 vD;
  varying float vViewZ;
  ${WATER_SURFACE}
  #include <fog_pars_fragment>
  void main() {
    float gap = sceneGap(vViewZ);
    if (gap < 0.0) discard;
    vec3 eye = normalize(cameraPosition - vWorld);
    vec3 facet = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
    if (dot(facet, eye) < 0.0) facet = -facet;
    float ice = uBall.x;
    // Currents wind round it.
    float s = uTime * 0.9 * (1.0 - ice);
    vec3 d = vec3(vD.x * cos(s) - vD.z * sin(s), vD.y, vD.x * sin(s) + vD.z * cos(s));
    vec3 w = pow(abs(d), vec3(4.0));
    w /= w.x + w.y + w.z;
    vec2 lift = vec2(uBall.z, -uTime * 0.12);
    float a = texture2D(uNoise, d.zy * vec2(0.42, 0.6) + lift).r * w.x + texture2D(uNoise, d.xz * 0.5 + lift).r * w.y + texture2D(uNoise, d.xy * vec2(0.42, 0.6) - lift).r * w.z;
    float b = texture2D(uNoise, vD.xy * 1.3 + vec2(-uTime * 0.3, uTime * 0.42)).b;
    float c = texture2D(uNoise, vD.zy * 0.9 + uTime * 0.12).g;
    vec3 n = normalize(mix(facet, vD, 0.35 * (1.0 - ice)));
    n = normalize(n + vec3(a - 0.5, b - 0.5, c - 0.5) * mix(0.26, 0.16, ice));
    float solid = 1.0 - uBall.y * 1.5 + (a * 0.6 + b * 0.5 - 0.55) * step(0.001, uBall.y) * 1.6;
    if (solid < 0.02) discard;
    float facing = clamp(dot(n, eye), 0.0, 1.0);
    // Clear in the middle, so whoever is inside is seen; deep at the rim.
    float thick = mix(0.07 + pow(1.0 - facing, 1.6) * 0.95, 0.34 + (1.0 - facing) * 0.6 + (c - 0.5) * 0.3, ice);
    float streak = smoothstep(0.62, 0.78, a * 0.62 + b * 0.5);
    float foam = streak * (0.12 + 0.7 * pow(1.0 - facing, 1.5)) + smoothstep(0.3, 0.02, solid) + smoothstep(0.35, 0.0, gap) * 0.7;
    float crack = smoothstep(0.05, 0.0, abs(c - 0.5)) * 0.7 + smoothstep(0.62, 0.86, b) * 0.35;
    vec3 color = waterColor(n, eye, vViewZ, thick, mix(foam, crack * 0.6, ice));
    float lambert = clamp(dot(n, uSunDir) * 0.5 + 0.5, 0.0, 1.0);
    color = mix(color, vec3(0.62, 0.84, 1.0) * (0.35 + lambert * 0.85), ice * (0.1 + 0.34 * (1.0 - facing)));
    gl_FragColor = vec4(color, 1.0);
    #include <fog_fragment>
  }
`;

const _t = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _prev = new THREE.Vector3();
const _n = new THREE.Vector3();
const _spine = Array.from({ length: SEGMENTS + 1 }, () => new THREE.Vector3());
const _cum = new Float32Array(256);

export class Water {
  readonly group = new THREE.Group();
  groundAt: (x: number, z: number) => number = () => 0;
  private readonly streams: Stream[] = [];
  private readonly waves: Wave[] = [];
  private readonly balls: WaterBall[] = [];
  private readonly drops: Drop[] = [];
  private readonly dropGeometry = new THREE.InstancedBufferGeometry();
  private readonly dropMesh: THREE.Mesh;
  private readonly iDrop: THREE.InstancedBufferAttribute;
  private readonly iSpeed: THREE.InstancedBufferAttribute;
  /** Streams and waves ever poured (harness). */
  spawned = 0;
  private cursor = 0;
  private live = 0;

  constructor() {
    this.group.name = 'matter-water';
    const shared = (): Record<string, THREE.IUniform> => ({
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      ...matterUniforms,
      uNoise: { value: vfxNoise() },
      uBend: { value: 0.07 },
      uSunDir: { value: new THREE.Vector3(SUN_DIR.x, SUN_DIR.y, SUN_DIR.z).normalize() },
      uSunColor: { value: new THREE.Color(PAL.sunCream).multiplyScalar(1.8) },
      uDeep: { value: new THREE.Color(0x0f5f8c) },
      uShallow: { value: new THREE.Color(0x46c4d6) },
      uFoam: { value: new THREE.Color(0xf4fbff) },
    });
    for (let i = 0; i < STREAMS; i++) {
      const geometry = tubeGeometry();
      const material = new THREE.ShaderMaterial({
        name: 'matter-stream',
        uniforms: { ...shared(), uHead: { value: 0 }, uTail: { value: 0 }, uSeed: { value: Math.random() * 9 }, uFoamAmount: { value: 1 }, uFade: { value: 0 } },
        vertexShader: STREAM_VERT,
        fragmentShader: STREAM_FRAG,
        fog: true,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = 'matter-stream';
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.renderOrder = 2;
      this.group.add(mesh);
      this.streams.push({ mesh, geometry, material, active: false, t: 0, delay: 0, duration: 1, run: 0.3, body: 1 });
    }
    for (let i = 0; i < WAVES; i++) {
      const geometry = waveGeometry();
      const material = new THREE.ShaderMaterial({
        name: 'matter-wave',
        uniforms: { ...shared(), uArc: { value: new THREE.Vector4() }, uRun: { value: new THREE.Vector4() }, uRoll: { value: 0 }, uFade: { value: 0 } },
        vertexShader: WAVE_VERT,
        fragmentShader: WAVE_FRAG,
        fog: true,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = 'matter-wave';
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.renderOrder = 2;
      this.group.add(mesh);
      this.waves.push({ mesh, geometry, material, active: false, t: 0, delay: 0, duration: 1, r0: 0, r1: 1, height: 1, yaw: 0, span: 1, x: 0, z: 0, spat: 0, driven: false });
    }
    const round = new THREE.IcosahedronGeometry(1, 14);
    for (let i = 0; i < BALLS; i++) {
      const mesh = new THREE.Mesh(
        round,
        new THREE.ShaderMaterial({ name: 'matter-ball', uniforms: { ...shared(), uBend: { value: 0.035 }, uAt: { value: new THREE.Vector4() }, uBall: { value: new THREE.Vector3(0, 0, i * 2.7) } }, vertexShader: BALL_VERT, fragmentShader: BALL_FRAG, fog: true }),
      );
      mesh.name = 'matter-ball';
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.renderOrder = 2;
      this.group.add(mesh);
      this.balls.push({ mesh, active: false, x: 0, y: 0, z: 0, r: 1, ice: 0, fade: 0 });
    }
    this.dropGeometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3));
    this.dropGeometry.setIndex([0, 1, 2, 1, 3, 2]);
    this.iDrop = new THREE.InstancedBufferAttribute(new Float32Array(DROPS * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.iSpeed = new THREE.InstancedBufferAttribute(new Float32Array(DROPS * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.dropGeometry.setAttribute('iDrop', this.iDrop);
    this.dropGeometry.setAttribute('iSpeed', this.iSpeed);
    this.dropGeometry.instanceCount = 0;
    this.dropMesh = new THREE.Mesh(
      this.dropGeometry,
      new THREE.ShaderMaterial({ name: 'matter-drops', uniforms: shared(), vertexShader: DROP_VERT, fragmentShader: DROP_FRAG, fog: true, side: THREE.DoubleSide }),
    );
    this.dropMesh.name = 'matter-drops';
    this.dropMesh.frustumCulled = false;
    this.dropMesh.renderOrder = 3;
    this.group.add(this.dropMesh);
    for (let i = 0; i < DROPS; i++) this.drops.push({ active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 0.05, t: 0, life: 1, floor: 0, rain: false, torn: 0 });
  }

  /** A body of water that runs along `points[0..count)`. */
  stream(points: ArrayLike<THREE.Vector3>, count: number, o: StreamSpawn): void {
    if (count < 2) return;
    this.spawned++;
    touchPath(points, count, o.radius + 0.4);
    let s = this.streams.find((x) => !x.active);
    if (!s) s = this.streams.reduce((old, x) => (x.t / x.duration > old.t / old.duration ? x : old));
    const n = Math.min(count, _cum.length);
    _cum[0] = 0;
    for (let i = 1; i < n; i++) _cum[i] = _cum[i - 1] + points[i].distanceTo(points[i - 1]);
    const total = _cum[n - 1] || 1;
    let seg = 1;
    for (let i = 0; i <= SEGMENTS; i++) {
      const d = (i / SEGMENTS) * total;
      while (seg < n - 1 && _cum[seg] < d) seg++;
      _spine[i].copy(points[seg - 1]).lerp(points[seg], Math.min(1, Math.max(0, (d - _cum[seg - 1]) / (_cum[seg] - _cum[seg - 1] || 1))));
    }
    const position = s.geometry.getAttribute('position') as THREE.BufferAttribute;
    const normal = s.geometry.getAttribute('normal') as THREE.BufferAttribute;
    const centre = s.geometry.getAttribute('centre') as THREE.BufferAttribute;
    const flat = o.flat ?? 1;
    let v = 0;
    for (let i = 0; i <= SEGMENTS; i++) {
      _t.subVectors(_spine[Math.min(SEGMENTS, i + 1)], _spine[Math.max(0, i - 1)]).normalize();
      // Parallel-transported frame, so the tube never twists.
      if (i === 0) _a.set(-_t.z, 0, _t.x).normalize();
      else _a.copy(_prev).addScaledVector(_t, -_prev.dot(_t)).normalize();
      if (_a.lengthSq() < 0.5) _a.set(1, 0, 0);
      _prev.copy(_a);
      _b.crossVectors(_t, _a);
      for (let j = 0; j <= SIDES; j++) {
        const angle = (j / SIDES) * Math.PI * 2;
        const c = Math.cos(angle);
        const sn = Math.sin(angle);
        const p = _spine[i];
        position.setXYZ(v, p.x + (_a.x * c + _b.x * sn * flat) * o.radius, p.y + (_a.y * c + _b.y * sn * flat) * o.radius, p.z + (_a.z * c + _b.z * sn * flat) * o.radius);
        _n.set(0, 0, 0).addScaledVector(_a, c * flat).addScaledVector(_b, sn).normalize();
        normal.setXYZ(v, _n.x, _n.y, _n.z);
        centre.setXYZ(v, p.x, p.y, p.z);
        v++;
      }
    }
    position.needsUpdate = normal.needsUpdate = centre.needsUpdate = true;
    s.active = true;
    s.t = 0;
    s.delay = o.delay ?? 0;
    s.duration = o.duration;
    s.run = o.run ?? 0.25;
    s.body = o.body ?? 1;
    s.mesh.visible = false;
    s.material.uniforms.uFoamAmount.value = o.foam ?? 1;
    s.material.uniforms.uSeed.value = Math.random() * 9;
  }

  /** A wave that rises at `from` metres, runs out to `to` and breaks. */
  wave(x: number, z: number, yaw: number, span: number, from: number, to: number, height: number, duration: number, delay = 0): void {
    this.spawned++;
    const w = this.takeWave();
    Object.assign(w, { active: true, driven: false, t: 0, delay, duration, r0: from, r1: to, height, yaw, span, x, z, spat: 0 });
    const ground = w.geometry.getAttribute('ground') as THREE.BufferAttribute;
    const middle = from + (to - from) * 0.55;
    for (let i = 0; i <= WAVE_COLS; i++) {
      const a = yaw - span / 2 + (span * i) / WAVE_COLS;
      const h = this.groundAt(x + Math.sin(a) * middle, z + Math.cos(a) * middle);
      for (let j = 0; j <= WAVE_ROWS; j++) ground.setXY(i * (WAVE_ROWS + 1) + j, h, 1);
      for (let r = from; r <= to; r += 1.5) touch(x + Math.sin(a) * r, h, z + Math.cos(a) * r, 1);
    }
    ground.needsUpdate = true;
    w.material.uniforms.uArc.value.set(x, z, yaw, span);
    w.material.uniforms.uRoll.value = 0;
    w.material.uniforms.uRun.value.set(from, 0.01, 0.3, Math.random() * 9);
    w.mesh.visible = false;
  }

  /** A free wave, or the one furthest gone; never one that is being driven. */
  private takeWave(): Wave {
    let best = this.waves[0];
    for (const w of this.waves) {
      if (!w.active) return w;
      if (best.driven || (!w.driven && w.t / w.duration > best.t / best.duration)) best = w;
    }
    return best;
  }

  /** #101: a wave its owner moves: give it to `drive` every frame, and to `letGo` at the end. */
  hold(height: number): number {
    this.spawned++;
    const w = this.takeWave();
    Object.assign(w, { active: true, driven: true, t: 0, delay: 0, duration: Infinity, height, spat: 0 });
    w.material.uniforms.uRun.value.w = Math.random() * 9;
    w.material.uniforms.uRoll.value = 0.55;
    return this.waves.indexOf(w);
  }

  drive(index: number, o: DrivenWave): void {
    const w = this.waves[index];
    if (!w?.driven) return;
    Object.assign(w, { x: o.x, z: o.z, yaw: o.yaw, span: o.span, r0: o.r, height: o.height });
    const ground = w.geometry.getAttribute('ground') as THREE.BufferAttribute;
    for (let i = 0; i <= WAVE_COLS; i++) {
      const a = o.yaw - o.span / 2 + (o.span * i) / WAVE_COLS;
      const h = this.groundAt(o.x + Math.sin(a) * o.r, o.z + Math.cos(a) * o.r);
      for (let j = 0; j <= WAVE_ROWS; j++) ground.setXY(i * (WAVE_ROWS + 1) + j, h, o.keep[i]);
    }
    ground.needsUpdate = true;
    const u = w.material.uniforms;
    u.uArc.value.set(o.x, o.z, o.yaw, o.span);
    u.uRun.value.x = o.r;
    u.uRun.value.y = Math.max(0.01, o.height);
    u.uRun.value.z = o.lean;
    u.uFade.value = o.fade;
    w.mesh.visible = o.fade < 1;
  }

  letGo(index: number): void {
    const w = this.waves[index];
    if (!w?.driven) return;
    w.active = w.driven = false;
    w.mesh.visible = false;
  }

  /** #101: a ball of water its owner moves (set its fields) until `fade` reaches 1. Null: all in use. */
  ball(x: number, y: number, z: number): WaterBall | null {
    const b = this.balls.find((v) => !v.active);
    if (!b) return null;
    this.spawned++;
    return Object.assign(b, { active: true, x, y, z, r: 0.05, ice: 0, fade: 0 });
  }

  /** #101: `n` drops of rain falling through a disc, from `top` metres over it. */
  rain(x: number, z: number, radius: number, top: number, n: number): void {
    for (let i = 0; i < n; i++) {
      const d = this.takeDrop();
      const a = Math.random() * Math.PI * 2;
      const r = radius * Math.sqrt(Math.random());
      d.rain = true;
      d.x = x + Math.cos(a) * r;
      d.z = z + Math.sin(a) * r;
      d.floor = this.groundAt(d.x, d.z) + 0.03;
      d.y = d.floor + top * (0.8 + Math.random() * 0.3);
      d.vx = 0.7;
      d.vy = -15 - Math.random() * 3;
      d.vz = 0.4;
      d.size = 0.016 + Math.random() * 0.012;
      d.life = 2;
    }
  }

  private takeDrop(): Drop {
    for (let k = 0; k < DROPS; k++) {
      this.cursor = (this.cursor + 1) % DROPS;
      if (!this.drops[this.cursor].active) break;
    }
    const d = this.drops[this.cursor];
    d.active = true;
    d.rain = false;
    d.torn = 0;
    d.t = 0;
    return d;
  }

  /** Ballistic droplets thrown from a point, mostly along (dx, dy, dz). */
  spray(x: number, y: number, z: number, n: number, o: { speed: number; spread?: number; size?: number; dx?: number; dy?: number; dz?: number; radius?: number; floor?: number; torn?: boolean }): void {
    const spread = o.spread ?? 1;
    const dir = _n.set(o.dx ?? 0, o.dy ?? 1, o.dz ?? 0);
    for (let i = 0; i < n; i++) {
      const d = this.takeDrop();
      const s = o.speed * (0.3 + Math.random() * 0.9);
      const r = o.radius ?? 0.2;
      d.life = 0.9 + Math.random() * 0.8;
      d.x = x + (Math.random() - 0.5) * 2 * r;
      d.y = y + (Math.random() - 0.5) * r;
      d.z = z + (Math.random() - 0.5) * 2 * r;
      d.vx = dir.x * s + (Math.random() - 0.5) * spread * s * 1.3;
      d.vy = dir.y * s + (Math.random() - 0.3) * spread * s * 0.8;
      d.vz = dir.z * s + (Math.random() - 0.5) * spread * s * 1.3;
      d.size = (o.size ?? 0.05) * (0.22 + Math.random() * Math.random() * Math.random() * 1.5);
      if (o.torn) {
        // Many fine drops, now and then a sheet that is gone sooner.
        const sheet = Math.random() < 0.09;
        d.torn = (sheet ? 4 : 2) + Math.random() * 0.98;
        d.size = (o.size ?? 0.05) * (sheet ? 0.9 + Math.random() * 1.1 : 0.3 + Math.random() * Math.random() * 0.85);
        if (sheet) d.life *= 0.4;
      }
      d.floor = o.floor ?? this.groundAt(d.x + d.vx * 0.5, d.z + d.vz * 0.5);
    }
  }

  get active(): number {
    return this.live;
  }

  update(dt: number): void {
    let live = 0;
    for (const s of this.streams) {
      if (!s.active) continue;
      if (s.delay > 0) {
        s.delay -= dt;
        live++;
        if (s.delay > 0) continue;
      }
      s.t += dt;
      const u = s.t / s.duration;
      if (u >= 1) {
        s.active = false;
        s.mesh.visible = false;
        continue;
      }
      live++;
      s.mesh.visible = true;
      const run = s.t / s.run;
      const head = Math.min(1, 1 - Math.pow(1 - Math.min(1, run), 1.6)) * 1.02;
      s.material.uniforms.uHead.value = head;
      // A short body keeps moving: its tail leaves the start behind.
      s.material.uniforms.uTail.value = s.body >= 1 ? Math.max(0, (u - 0.72) / 0.28) * 0.6 - 0.02 : Math.max(-0.02, Math.min(run, 1 + (run - 1) * 0.6) - s.body);
      s.material.uniforms.uFade.value = Math.max(0, (u - 0.5) / 0.5);
    }
    for (const w of this.waves) {
      if (!w.active) continue;
      live++;
      if (w.driven) continue;
      if (w.delay > 0) {
        w.delay -= dt;
        if (w.delay > 0) continue;
      }
      w.t += dt;
      const u = w.t / w.duration;
      if (u >= 1) {
        w.active = false;
        w.mesh.visible = false;
        continue;
      }
      w.mesh.visible = true;
      const run = 1 - Math.pow(1 - u, 1.7);
      const rise = Math.min(1, u / 0.2);
      const fall = Math.max(0, (u - 0.62) / 0.38);
      const h = w.height * (1 - (1 - rise) * (1 - rise)) * (1 - fall * fall * 0.72);
      const r = w.r0 + (w.r1 - w.r0) * run;
      const v = w.material.uniforms.uRun.value as THREE.Vector4;
      v.x = r;
      v.y = h;
      v.z = 0.3 + 0.85 * Math.min(1, u / 0.45);
      w.material.uniforms.uFade.value = Math.max(0, (u - 0.6) / 0.4);
      // Spray torn off the lip while it runs.
      w.spat += dt * (u > 0.12 && u < 0.85 ? 170 * w.span : 0);
      while (w.spat >= 1) {
        w.spat--;
        const a = w.yaw + (Math.random() - 0.5) * w.span * 0.92;
        const lip = r + h * 0.35;
        const px = w.x + Math.sin(a) * lip;
        const pz = w.z + Math.cos(a) * lip;
        this.spray(px, this.groundAt(px, pz) + h * (0.75 + Math.random() * 0.4), pz, 1, { speed: 3.2 + w.height * 1.5, spread: 0.6, size: 0.05, dx: Math.sin(a) * 0.9, dy: 0.45, dz: Math.cos(a) * 0.9, radius: 0.12 });
      }
    }
    for (const b of this.balls) {
      if (!b.active) continue;
      if (b.fade >= 1) {
        b.active = false;
        b.mesh.visible = false;
        continue;
      }
      live++;
      b.mesh.visible = true;
      const u = (b.mesh.material as THREE.ShaderMaterial).uniforms;
      u.uAt.value.set(b.x, b.y, b.z, b.r);
      u.uBall.value.x = b.ice;
      u.uBall.value.y = b.fade;
    }
    let n = 0;
    for (const d of this.drops) {
      if (!d.active) continue;
      d.t += dt;
      if (!d.rain) d.vy -= 13 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      if (d.rain && d.y < d.floor) {
        // It lands: a drop thrown back up.
        d.rain = false;
        d.y = d.floor;
        d.vx = (Math.random() - 0.5) * 2;
        d.vy = 1.4 + Math.random() * 1.6;
        d.vz = (Math.random() - 0.5) * 2;
        d.t = 0;
        d.life = 0.34;
        d.size *= 0.9;
      }
      if (d.t > d.life || (d.vy < 0 && d.y < d.floor)) {
        d.active = false;
        continue;
      }
      this.iDrop.setXYZW(n, d.x, d.y, d.z, d.size * Math.min(1, (d.life - d.t) * 5));
      this.iSpeed.setXYZW(n, d.vx, d.vy, d.vz, d.torn || (d.size < 0.022 ? 0.85 : 0.3));
      n++;
    }
    this.dropGeometry.instanceCount = n;
    this.dropMesh.visible = n > 0;
    if (n > 0) {
      for (const a of [this.iDrop, this.iSpeed]) {
        a.clearUpdateRanges();
        a.addUpdateRange(0, n * 4);
        a.needsUpdate = true;
      }
    }
    this.live = live + n;
  }

  clear(): void {
    for (const s of this.streams) {
      s.active = false;
      s.mesh.visible = false;
    }
    for (const b of this.balls) {
      b.active = false;
      b.mesh.visible = false;
    }
    for (const w of this.waves) {
      w.active = w.driven = false;
      w.mesh.visible = false;
    }
    for (const d of this.drops) d.active = false;
  }

  dispose(): void {
    this.balls[0].mesh.geometry.dispose();
    for (const b of this.balls) (b.mesh.material as THREE.Material).dispose();
    for (const w of this.waves) {
      w.geometry.dispose();
      w.material.dispose();
    }
    for (const s of this.streams) {
      s.geometry.dispose();
      s.material.dispose();
    }
    this.dropGeometry.dispose();
    (this.dropMesh.material as THREE.Material).dispose();
  }
}

function tubeGeometry(): THREE.BufferGeometry {
  const count = (SEGMENTS + 1) * (SIDES + 1);
  const g = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'centre']) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
  const along = new Float32Array(count);
  const around = new Float32Array(count);
  const index: number[] = [];
  for (let i = 0; i <= SEGMENTS; i++) {
    for (let j = 0; j <= SIDES; j++) {
      const v = i * (SIDES + 1) + j;
      along[v] = i / SEGMENTS;
      around[v] = j / SIDES;
      if (i < SEGMENTS && j < SIDES) {
        const w = v + SIDES + 1;
        index.push(v, w, v + 1, v + 1, w, w + 1);
      }
    }
  }
  g.setAttribute('along', new THREE.BufferAttribute(along, 1));
  g.setAttribute('around', new THREE.BufferAttribute(around, 1));
  g.setIndex(index);
  return g;
}

function waveGeometry(): THREE.BufferGeometry {
  const count = (WAVE_COLS + 1) * (WAVE_ROWS + 1);
  const g = new THREE.BufferGeometry();
  const cell = new Float32Array(count * 2);
  const index: number[] = [];
  for (let i = 0; i <= WAVE_COLS; i++) {
    for (let j = 0; j <= WAVE_ROWS; j++) {
      const v = i * (WAVE_ROWS + 1) + j;
      cell[v * 2] = i / WAVE_COLS;
      cell[v * 2 + 1] = j / WAVE_ROWS;
      if (i < WAVE_COLS && j < WAVE_ROWS) {
        const w = v + WAVE_ROWS + 1;
        index.push(v, w, v + 1, v + 1, w, w + 1);
      }
    }
  }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  g.setAttribute('cell', new THREE.BufferAttribute(cell, 2));
  g.setAttribute('ground', new THREE.BufferAttribute(new Float32Array(count * 2).fill(1), 2).setUsage(THREE.DynamicDrawUsage));
  g.setIndex(index);
  return g;
}
