import * as THREE from 'three';
import { cloudPicture } from './cloudPicture';
import { hash1, mulberry32, TAU } from './noise';
import { MOOD_GLSL } from './anime/light';
import { LAMPS, MOOD, mood } from './anime/moods';

const SKY_RADIUS = 380;
/** Heaped clouds stand on this circle round the eye (m); the camera sees 2600. */
const CLOUD_RADIUS = 2150;

const moodUniforms = (): Record<string, THREE.IUniform> => ({ uMood: { value: MOOD }, uLamp: { value: LAMPS } });

const NOISE = /* glsl */ `
  float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    mat2 turn = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 5; i++) { v += vnoise(p) * a; p = turn * p * 2.03 + 11.7; a *= 0.52; }
    return v;
  }
`;

const domeVert = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vDir = world.xyz - cameraPosition;
    // As far away as anything can be: only where nothing else was drawn.
    gl_Position = (projectionMatrix * viewMatrix * world).xyww;
  }
`;

/** The sky's colour in a direction, without clouds: also what water and metal mirror. */
export const SKY_GLSL = /* glsl */ `
  vec3 moodSky(vec3 dir) {
    float h = max(dir.y, 0.0);
    vec3 col = mix(M_HORIZON, M_SKY, pow(clamp(h / 0.32, 0.0, 1.0), 0.62));
    col = mix(col, M_ZENITH, smoothstep(0.12, 0.85, h));
    float sd = max(dot(dir, M_SUN_DIR), 0.0);
    col += M_HAZE_SUN * (pow(sd, 6.0) * 0.28 + pow(sd, 40.0) * 0.5) * M_GLOW;
    return col;
  }
`;

const domeFrag = /* glsl */ `
  ${MOOD_GLSL}
  ${SKY_GLSL}
  ${NOISE}
  varying vec3 vDir;
  float curtain(vec2 p, float t) {
    // Folded sheets: the ridge of a slowly bending field.
    p += vec2(t * 0.035, t * 0.012) + 1.15 * vec2(vnoise(p * 0.45 + t * 0.11), vnoise(p * 0.45 + 7.7 - t * 0.09));
    float a = abs(vnoise(p * vec2(0.42, 0.9) + vec2(t * 0.05, 0.0)) * 2.0 - 1.0);
    float rays = 0.25 + 1.1 * vnoise(p * vec2(8.0, 6.0) + vec2(t * 0.42, -t * 0.2));
    // Pulses of light run along the folds.
    float run = 0.65 + 0.6 * vnoise(p * 0.8 - vec2(t * 0.3, t * 0.12));
    return pow(1.0 - a, 7.0) * rays * run;
  }
  vec3 aurora(vec3 dir, float t, float grain) {
    vec3 sum = vec3(0.0);
    float carry = 0.0;
    for (int i = 0; i < 26; i++) {
      float fi = (float(i) + grain) / 26.0;
      float high = 0.62 + fi * fi * 0.75;
      vec2 p = dir.xz * (high / (dir.y + 0.09)) * 2.1;
      carry = mix(carry, curtain(p, t), 0.55);
      vec3 tone = mix(mix(vec3(0.05, 1.0, 0.5), vec3(0.12, 0.72, 1.0), smoothstep(0.12, 0.5, fi)), vec3(0.85, 0.16, 0.95), smoothstep(0.34, 0.85, fi));
      sum += carry * tone * exp(-fi * 1.9);
    }
    return sum * smoothstep(0.03, 0.22, dir.y) * 0.17;
  }
  /** Quiet ribbons of light over every clear night: two folded bands, far simpler than the Steppe's northern lights. */
  vec3 ribbons(vec3 dir, float t) {
    vec3 sum = vec3(0.0);
    vec2 p = dir.xz / (dir.y + 0.35);
    for (int i = 0; i < 2; i++) {
      float fi = float(i);
      float bend = (vnoise(vec2(p.x * 1.7 + fi * 7.0, t * 0.02 + fi)) - 0.5) * 1.7 + (vnoise(vec2(p.x * 4.2 - t * 0.03, p.y * 1.3 + fi * 5.0)) - 0.5) * 0.7;
      float off = p.y + 0.55 - fi * 1.35 - bend;
      // Sharp below, running out in long rays above.
      float band = smoothstep(-0.035, 0.02, off) * exp(-max(off, 0.0) * 3.4);
      float rays = 0.5 + 0.8 * vnoise(vec2(p.x * 13.0 + bend * 4.0, t * 0.16 + fi * 3.0));
      float part = smoothstep(0.3, 0.7, vnoise(vec2(p.x * 0.8 - t * 0.012, 3.0 + fi * 9.0)));
      vec3 tone = mix(vec3(0.16, 0.95, 0.78), vec3(0.6, 0.38, 1.0), smoothstep(0.03, 0.6, off));
      sum += band * rays * part * tone;
    }
    return sum * smoothstep(0.05, 0.3, dir.y);
  }
  /** Now and then a falling star: one try in every seven seconds, seen for less than one. */
  vec3 fallingStar(vec3 dir, float t) {
    float slot = floor(t / 7.0);
    float life = fract(t / 7.0) * 7.0 / 0.9;
    float r1 = hash21(vec2(slot, 1.7)), r2 = hash21(vec2(slot, 5.1)), r3 = hash21(vec2(slot, 9.3));
    if (life > 1.0 || r3 > 0.7) return vec3(0.0);
    float az = r1 * 6.2832, el = 0.45 + r2 * 0.5;
    vec3 from = vec3(sin(az) * cos(el), sin(el), cos(az) * cos(el));
    vec3 side = normalize(vec3(cos(az), 0.0, -sin(az))) * (r2 > 0.5 ? 1.0 : -1.0);
    vec3 way = normalize(side - vec3(0.0, 0.55, 0.0));
    way = normalize(way - from * dot(way, from));
    vec3 q = dir - from * dot(dir, from);
    float along = dot(q, way), across = length(q - way * along);
    float head = life * 0.42;
    float tail = smoothstep(head - 0.17, head, along) * step(along, head) * step(0.0, dot(dir, from));
    return vec3(0.85, 0.94, 1.0) * tail * tail * smoothstep(0.0032, 0.0006, across) * sin(life * 3.1416) * 2.6;
  }
  void main() {
    vec3 dir = normalize(vDir);
    float h = dir.y;
    vec3 col = moodSky(dir);
    float up = max(h, 0.0);
    if (M_CIRRUS > 0.01) {
      float k = 1.0 / (up + 0.22);
      vec2 p = vec2(dir.x * 0.55 + dir.z * 0.25, dir.z * 1.9 - dir.x * 0.7) * k + vec2(M_TIME * 0.007, M_TIME * 0.0016);
      p += 0.35 * vec2(vnoise(p * 1.3), vnoise(p * 1.3 + 9.0));
      float w = smoothstep(0.42, 0.78, fbm(p * 1.5)) * smoothstep(0.4, 0.66, vnoise(p * 0.55 + vec2(4.0, 9.0)));
      // Seen end on, along their threads, high clouds draw together to a beam like a searchlight's: only a breath of them that way.
      w *= 1.0 - 0.75 * smoothstep(0.72, 0.97, abs(dot(normalize(dir.xz + 1e-5), vec2(0.938, 0.346))));
      col = mix(col, M_CLOUD_HI, w * smoothstep(0.03, 0.2, h) * M_CIRRUS);
    }
    if (M_RAIN > 0.004 && h > 0.0) {
      // #139: a ceiling of heavy clouds: broad dark bellies with torn edges, pale gaps between them; pale over the horizon too, where the far peaks melt into it.
      vec2 p = dir.xz / (up + 0.24) * 1.15 + vec2(M_TIME * 0.012, M_TIME * 0.005);
      p += 0.5 * vec2(vnoise(p * 0.9 + 3.0), vnoise(p * 0.9 + 21.0));
      float f = vnoise(p) * 0.5 + vnoise(p * 2.1 + 5.0) * 0.24 + vnoise(p * 4.6 + 9.0) * 0.14 + vnoise(p * 10.0 + 2.0) * 0.08 + vnoise(p * 21.0 + 6.0) * 0.04;
      col = mix(col, mix(mix(M_CLOUD_LO, M_CLOUD_MID, smoothstep(0.34, 0.48, f)), M_CLOUD_HI, smoothstep(0.47, 0.57, f)), M_RAIN * smoothstep(0.07, 0.27, h) * 0.9);
    }
    float sd = max(dot(dir, M_SUN_DIR), 0.0);
    col += M_SUN * (smoothstep(0.35, 0.6, pow(sd, 2600.0)) * 5.0 + pow(sd, 380.0) * 0.8) * M_GLOW;
    // The old sun's halo: a faint ring round it, warm within, cool without.
    float ringAt = acos(clamp(dot(dir, M_SUN_DIR), -1.0, 1.0));
    if (abs(ringAt - 0.4) < 0.07) {
      float lit = M_GLOW * (1.0 - M_RAIN) * (1.0 - M_STARS) * smoothstep(0.0, 0.14, h) * (0.75 + 0.25 * vnoise(dir.xz * 9.0 + M_TIME * 0.05));
      vec3 bow = vec3(smoothstep(0.022, 0.0, abs(ringAt - 0.388)), smoothstep(0.022, 0.0, abs(ringAt - 0.4)), smoothstep(0.026, 0.0, abs(ringAt - 0.413)));
      col += (bow * vec3(1.0, 0.86, 0.8) + smoothstep(0.07, 0.0, abs(ringAt - 0.4)) * 0.25) * 0.17 * lit;
    }
    if (M_STARS > 0.01) {
      vec3 q = abs(dir);
      vec2 face = q.y > max(q.x, q.z) ? dir.xz / q.y : q.x > q.z ? dir.zy / q.x + 5.0 : dir.xy / q.z + 9.0;
      vec2 g = face * 62.0;
      vec2 id = floor(g);
      float r = hash21(id);
      vec2 at = fract(g) - 0.5 - (vec2(hash21(id + 3.1), hash21(id + 8.7)) - 0.5) * 0.7;
      float tw = 0.7 + 0.3 * sin(M_TIME * (1.0 + r * 2.0) + r * 40.0);
      float star = smoothstep(0.11 * (0.35 + r), 0.0, length(at)) * smoothstep(0.62, 1.0, r) * tw;
      // Few of them (#235): one cell in eight, most of those faint, a handful bright.
      star *= step(0.875, hash21(id + 5.3)) * (0.35 + 0.9 * pow(hash21(id + 12.9), 3.0));
      vec2 band = dir.xz * 1.9 + dir.y * vec2(1.3, -1.7) + 4.0;
      float veil = smoothstep(0.42, 0.72, fbm(band * 1.4)) * smoothstep(0.35, 0.75, vnoise(band * 0.7 + 3.0));
      float fade = smoothstep(0.02, 0.3, h) * M_STARS;
      col += (mix(vec3(1.0, 0.86, 0.75), vec3(0.72, 0.86, 1.0), hash21(id + 1.7)) * star * 2.6 + vec3(0.26, 0.28, 0.72) * veil * 0.13) * fade;
    }
    if (M_STARS > 0.05 && h > 0.05) {
      float clear = M_STARS * (1.0 - M_RAIN);
      col += ribbons(dir, M_TIME) * clear * (1.0 - min(M_AURORA * 2.0, 1.0)) * 0.34 + fallingStar(dir, M_TIME) * clear;
    }
    if (M_AURORA > 0.01 && h > 0.03) col += aurora(dir, M_TIME, hash21(gl_FragCoord.xy)) * M_AURORA;
    // Below the horizon the world dissolves into its own haze.
    col = mix(M_HAZE, col, smoothstep(-0.06, 0.03, h));
    col += (hash21(gl_FragCoord.xy + 0.37) - 0.5) / 255.0;
    gl_FragColor = vec4(col, 1.0);
  }
`;

const cloudVert = /* glsl */ `
  ${MOOD_GLSL}
  attribute vec4 aSky;   // azimuth, base elevation, half width (radians), dim
  attribute vec3 aKind;  // sprite, flip, drift
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vKind;    // sun side, sun behind, dim
  void main() {
    float az = aSky.x + uTime * aKind.z;
    vec3 f = vec3(sin(az), 0.0, cos(az));
    vec3 r = vec3(-f.z, 0.0, f.x);
    float half_ = tan(aSky.z) * ${CLOUD_RADIUS.toFixed(1)};
    float high = half_ * 2.0 * 0.625;
    vec3 p = f * ${CLOUD_RADIUS.toFixed(1)} + r * position.x * half_;
    p.y = tan(aSky.y) * ${CLOUD_RADIUS.toFixed(1)} + (position.y - 0.1) * high;
    float flip = aKind.y;
    vec2 cell = vec2(mod(aKind.x, 4.0), floor(aKind.x / 4.0));
    float u = position.x * 0.5 + 0.5;
    u = mix(u, 1.0 - u, flip);
    vUv = vec2((cell.x + mix(0.004, 0.996, u)) * 0.25, 1.0 - (cell.y + 1.0 - mix(0.004, 0.996, position.y)) * 0.5);
    float side = dot(M_SUN_DIR, r) * 0.5 + 0.5;
    float back = max(dot(M_SUN_DIR, f), 0.0);
    vKind = vec3(mix(side, 1.0 - side, flip), back * back, aSky.w);
    // The eye stands at the ring's middle, a little under it when it flies.
    vec3 eye = cameraPosition;
    eye.y *= 0.35;
    gl_Position = projectionMatrix * viewMatrix * vec4(p + eye, 1.0);
  }
`;

const cloudFrag = /* glsl */ `
  ${MOOD_GLSL}
  uniform sampler2D uClouds;
  varying vec2 vUv;
  varying vec3 vKind;
  void main() {
    // Edges boil slowly, so a cloud is never the same twice.
    vec2 churn = vec2(sin(vUv.y * 70.0 + M_TIME * 0.21) + sin(vUv.x * 95.0 - M_TIME * 0.16), cos(vUv.x * 80.0 + M_TIME * 0.18)) * 0.0011;
    vec4 t = texture2D(uClouds, vUv + churn);
    float s = mix(t.g, t.r, vKind.x) * 0.78 + t.b * 0.22;
    // #240: more of a cloud lies in its own blue shade.
    s = smoothstep(0.2, 0.88, s);
    vec3 col = mix(mix(M_CLOUD_LO, M_CLOUD_MID, clamp(s * 2.0, 0.0, 1.0)), M_CLOUD_HI, clamp(s * 2.0 - 1.0, 0.0, 1.0));
    col += M_HAZE_SUN * smoothstep(0.95, 0.25, t.a) * vKind.y * 0.9 * M_GLOW;
    col = mix(col, M_HAZE, vKind.z);
    gl_FragColor = vec4(col, t.a * M_CLOUDS);
  }
`;

interface BirdData {
  flock: number;
  angle: number;
  radius: number;
  height: number;
  speed: number;
  phase: number;
  scale: number;
}

/**
 * The sky of the anime world: a dome painted by the mood where the eye is
 * (colours, sun, high combed cloud, stars, northern lights) and a ring of
 * heaped clouds lit by that mood's sun. The clouds are sprites baked with
 * their light from the right, the left and above
 * (scripts/assets/build-clouds.ts), so any sun can light them.
 */
export class Sky {
  readonly group = new THREE.Group();
  private readonly follow = new THREE.Group();
  private readonly domeMaterial: THREE.ShaderMaterial;
  private readonly cloudUniforms: Record<string, THREE.IUniform>;
  private readonly birdMesh: THREE.InstancedMesh;
  private readonly birds: BirdData[] = [];
  private readonly birdDummy = new THREE.Object3D();
  private readonly birdUniforms = { uTime: { value: 0 } };

  constructor() {
    this.group.name = 'AurelithSky';
    this.follow.name = 'SkyFollow';
    this.group.add(this.follow);
    this.domeMaterial = new THREE.ShaderMaterial({
      name: 'sky-dome',
      uniforms: moodUniforms(),
      vertexShader: domeVert,
      fragmentShader: domeFrag,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(SKY_RADIUS, 48, 24), this.domeMaterial);
    dome.name = 'sky-dome';
    dome.frustumCulled = false;
    dome.renderOrder = 0.6;
    this.follow.add(dome);
    this.cloudUniforms = { ...moodUniforms(), uTime: { value: 0 }, uClouds: { value: null } };
    this.group.add(this.buildClouds());
    this.birdMesh = this.buildBirds();
    this.group.add(this.birdMesh);
  }

  /** Where the pictures are served from; without them the sky is simply clear. */
  loadPictures(): Promise<void> {
    return cloudPicture().then((t) => {
      if (!t) return;
      this.cloudUniforms.uClouds.value = t;
      this.clouds.visible = true;
    });
  }

  private clouds!: THREE.Mesh;

  private buildClouds(): THREE.Mesh {
    const rnd = mulberry32(2214);
    const sky: number[] = [];
    const kind: number[] = [];
    const rad = Math.PI / 180;
    const items: Array<[number, number, number, number, number, number]> = [];
    // Three rows: a hazy bank on the horizon, great towers, small strays above.
    for (let i = 0; i < 17; i++) items.push([((i + rnd() * 0.7) / 17) * 360, 0.5 + rnd() * 2, 10 + rnd() * 7, Math.floor(rnd() * 8), rnd() < 0.5 ? 1 : 0, 0.5 + rnd() * 0.25]);
    for (let i = 0; i < 9; i++) items.push([((i + rnd() * 0.6) / 9) * 360, 3.5 + rnd() * 4.5, 15 + rnd() * 9, [0, 2, 4, 5, 1][Math.floor(rnd() * 5)], rnd() < 0.5 ? 1 : 0, 0.05 + rnd() * 0.22]);
    // A stray in front of a tower reads as part of it (a beak, the same in every picture): strays keep to the gaps between towers.
    const gaps = items.slice(17).map(([az], i, all) => az + (((all[(i + 1) % all.length][0] - az + 360) % 360)) / 2);
    for (let i = 0; i < 18; i++) items.push([gaps[i % 9] + (rnd() - 0.5) * (i < 9 ? 8 : 16), 13 + rnd() * 17, 5 + rnd() * 5, [3, 7, 6][Math.floor(rnd() * 3)], rnd() < 0.5 ? 1 : 0, 0.05 + rnd() * 0.2]);
    items.sort((a, b) => b[5] - a[5]);
    for (const [az, el, half, sprite, flip, dim] of items) {
      sky.push(az * rad, el * rad, half * rad, dim);
      kind.push(sprite, flip, 0.0009 + 0.0024 * (1 - dim));
    }
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('aSky', new THREE.InstancedBufferAttribute(new Float32Array(sky), 4));
    g.setAttribute('aKind', new THREE.InstancedBufferAttribute(new Float32Array(kind), 3));
    g.instanceCount = items.length;
    const mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({ name: 'sky-clouds', uniforms: this.cloudUniforms, vertexShader: cloudVert, fragmentShader: cloudFrag, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false }),
    );
    mesh.name = 'sky-clouds';
    mesh.frustumCulled = false;
    mesh.renderOrder = -900;
    mesh.visible = false;
    this.clouds = mesh;
    return mesh;
  }

  private buildBirds(): THREE.InstancedMesh {
    const positions: number[] = [];
    const wing = 0.62;
    // Two slender wings with a tiny body notch.
    positions.push(0, 0.03, 0.12, -wing, 0.16, -0.14, -0.16, 0.02, -0.1);
    positions.push(0, 0.03, 0.12, 0.16, 0.02, -0.1, wing, 0.16, -0.14);
    positions.push(0, 0.03, 0.12, -0.1, 0.02, 0.02, 0.1, 0.02, 0.02);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshBasicMaterial({
      color: 0x2d3144,
      side: THREE.DoubleSide,
      fog: true,
    });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.birdUniforms.uTime;
      shader.vertexShader = `uniform float uTime;\n${shader.vertexShader}`;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float flap = sin(uTime * 5.6 + float(gl_InstanceID) * 1.91);
        transformed.y += abs(transformed.x) * flap * 0.42;
        transformed.z += abs(transformed.x) * abs(flap) * 0.12;
        `,
      );
    };
    mat.customProgramCacheKey = () => 'aurelith-bird-flap';
    const flocks = [
      { cx: -96, cy: 29, cz: -112, radius: 34, speed: 0.028 },
      { cx: 92, cy: 25, cz: -70, radius: 26, speed: -0.036 },
      { cx: 16, cy: 39, cz: -176, radius: 44, speed: 0.02 },
    ];
    for (let f = 0; f < flocks.length; f++) {
      const flock = flocks[f];
      for (let i = 0; i < 7; i++) {
        this.birds.push({
          flock: f,
          angle: (i / 7) * TAU + hash1(i * 31 + f) * 0.4,
          radius: flock.radius * (0.55 + hash1(i + 90 + f) * 0.75),
          height: (hash1(i + 45 + f) - 0.5) * 8,
          speed: flock.speed,
          phase: hash1(i + 77 + f) * TAU,
          scale: 0.8 + hash1(i + 12 + f) * 0.6,
        });
      }
    }
    const mesh = new THREE.InstancedMesh(geo, mat, this.birds.length);
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    // Park the flock centers once; update composes around them.
    const centers = flocks;
    this.flockCenters = centers;
    return mesh;
  }

  private flockCenters: Array<{ cx: number; cy: number; cz: number; radius: number; speed: number }> = [];

  /** Image-based light from the dome (#19), for what is still lit physically. */
  makeEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
    const scene = new THREE.Scene();
    const dome = new THREE.Mesh(new THREE.SphereGeometry(SKY_RADIUS * 0.5, 32, 16), this.domeMaterial);
    scene.add(dome);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const target = pmrem.fromScene(scene, 0, 0.1, SKY_RADIUS);
    dome.geometry.dispose();
    pmrem.dispose();
    return target.texture;
  }

  update(elapsed: number, focus: THREE.Vector3): void {
    this.follow.position.copy(focus);
    this.cloudUniforms.uTime.value = elapsed;
    // Birds — deterministic circular glides with a small wingbeat.
    for (let i = 0; i < this.birds.length; i++) {
      const b = this.birds[i];
      const flock = this.flockCenters[b.flock];
      const angle = b.angle + elapsed * b.speed;
      const wobble = Math.sin(elapsed * 0.13 + b.phase) * 7;
      const x = flock.cx + Math.cos(angle) * (flock.radius + b.radius * 0.4) + wobble;
      const z = flock.cz + Math.sin(angle) * (flock.radius * 0.62 + b.radius * 0.25);
      const y = flock.cy + b.height + Math.sin(elapsed * 0.4 + b.phase) * 1.4;
      this.birdDummy.position.set(x, y, z);
      this.birdDummy.rotation.set(0, -angle + Math.PI * 0.5, Math.sin(elapsed * 1.2 + b.phase) * 0.08);
      this.birdDummy.scale.set(b.scale, b.scale, b.scale);
      this.birdDummy.updateMatrix();
      this.birdMesh.setMatrixAt(i, this.birdDummy.matrix);
    }
    this.birdMesh.instanceMatrix.needsUpdate = true;
    this.birdUniforms.uTime.value = elapsed;
    // They sleep at night.
    this.birdMesh.visible = mood.shares[3] < 0.5;
  }
}
