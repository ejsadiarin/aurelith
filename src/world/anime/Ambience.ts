import * as THREE from 'three';
import { cloudPicture } from '../cloudPicture';
import { mulberry32 } from '../noise';
import { MOOD_GLSL } from './light';
import { ROOM_GLSL, roomUniforms } from './made';
import { LAMPS, MOOD, mood, type MoodId } from './moods';
import { OVERLAY_GLSL, overlayUniforms, waterScene } from './WaterPass';

/**
 * What drifts in the air of each place (#128): petals at Glasswater, leaves in
 * Emberwick, snow on the Steppe, glowing spores in Whisperwood, seed fluff
 * over the meadow, gold leaves above the clouds. One box of particles wraps
 * round the eye; each particle picks its kind by the moods' weights, so
 * crossing a border turns petals into snow one by one.
 */
const COUNT = 1500;
const BOX = [34, 15, 34];

/** Per mood: share of particles alive, then kind (0 petal, 1 leaf, 2 snow, 3 spore, 4 fluff, 5 firefly). */
const AIR: Record<MoodId, [number, number]> = {
  skyfall: [0.16, 4],
  beach: [0.05, 4],
  sakura: [0.42, 0],
  hearth: [0.3, 1],
  glowcap: [0.6, 3],
  aurora: [1, 2],
  cloudsea: [0.24, 1],
  grounds: [0, 4],
  coast: [0.14, 4],
  amber: [0.34, 3],
};
/** What takes its place by night (#138). */
const NIGHT_AIR: Partial<Record<MoodId, [number, number]>> = { skyfall: [0.11, 5], beach: [0.02, 5], coast: [0.09, 5], amber: [0.7, 3], sakura: [0.09, 5], hearth: [0.05, 5], cloudsea: [0.1, 1] };
const ORDER = Object.keys(AIR) as MoodId[];
/** Every place by day, then every place by night. */
const SLOTS = ORDER.length * 2;

const COMMON_VERT = /* glsl */ `
  attribute vec4 aSeed;
  uniform vec4 uShare[${SLOTS}]; // cumulative weight, alive share, kind, -
`;

export class Ambience {
  readonly mesh: THREE.InstancedMesh | THREE.Mesh;
  private readonly shares: THREE.Vector4[] = [...ORDER.map((id) => AIR[id]), ...ORDER.map((id) => NIGHT_AIR[id] ?? AIR[id])].map(([alive, kind]) => new THREE.Vector4(0, alive, kind, 0));

  constructor() {
    const rnd = mulberry32(3131);
    const seeds = new Float32Array(COUNT * 4);
    for (let i = 0; i < seeds.length; i++) seeds[i] = rnd();
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
    g.instanceCount = COUNT;
    const material = new THREE.ShaderMaterial({
      name: 'ambience',
      uniforms: { ...overlayUniforms, uMood: { value: MOOD }, uLamp: { value: LAMPS }, uShare: { value: this.shares }, ...roomUniforms },
      vertexShader: /* glsl */ `
        ${MOOD_GLSL}
        ${COMMON_VERT}
        ${ROOM_GLSL}
        varying vec2 vUv;
        varying vec4 vTint;
        varying float vKind;
        varying float vFade;
        mat3 spin(vec3 a, float t) {
          float c = cos(t), s = sin(t);
          return mat3(c + a.x * a.x * (1.0 - c), a.x * a.y * (1.0 - c) + a.z * s, a.x * a.z * (1.0 - c) - a.y * s,
                      a.x * a.y * (1.0 - c) - a.z * s, c + a.y * a.y * (1.0 - c), a.y * a.z * (1.0 - c) + a.x * s,
                      a.x * a.z * (1.0 - c) + a.y * s, a.y * a.z * (1.0 - c) - a.x * s, c + a.z * a.z * (1.0 - c));
        }
        void main() {
          float pick = fract(aSeed.w * 17.31 + aSeed.x * 3.7);
          float kind = 4.0;
          float alive = 0.0;
          float from = 0.0;
          for (int i = 0; i < ${SLOTS}; i++) {
            if (pick >= from && pick < uShare[i].x) { kind = uShare[i].z; alive = step(aSeed.w, uShare[i].y); }
            from = uShare[i].x;
          }
          float t = M_TIME;
          vec3 box = vec3(${BOX.map((v) => v.toFixed(1)).join(', ')});
          // Wind carries everything one way; each falls or floats in its own.
          vec3 v = vec3(0.7, -0.55, 0.3);
          float sway = 0.7;
          if (kind == 1.0) { v = vec3(0.9, -0.8, 0.35); sway = 1.0; }
          else if (kind == 2.0) { v = vec3(0.55, -0.9, 0.2); sway = 0.35; }
          else if (kind == 3.0) { v = vec3(0.05, 0.1, 0.03); sway = 0.9; }
          else if (kind == 4.0) { v = vec3(0.6, 0.02, 0.25); sway = 0.8; }
          else if (kind == 5.0) {
            v = vec3(0.04, 0.02, 0.02);
            sway = 1.5;
            // They rise out of the grass and stay near it (#233).
            box.y = 6.0;
          }
          vec3 p = aSeed.xyz * box + v * t * (0.65 + 0.7 * aSeed.w);
          float ph = aSeed.w * 40.0;
          p += sway * vec3(sin(t * 0.9 + ph), 0.35 * sin(t * 1.3 + ph * 1.7), cos(t * 0.75 + ph * 1.3));
          vec3 eye = cameraPosition - vec3(0.0, kind == 5.0 ? 1.2 : 2.0, 0.0);
          p = eye + mod(p - eye + box * 0.5, box) - box * 0.5;
          float d = distance(p, cameraPosition);
          vFade = smoothstep(box.x * 0.5, box.x * 0.36, d) * smoothstep(0.7, 1.9, d) * alive * (1.0 - roomIn(p));
          float size = 0.034 + 0.02 * aSeed.x;
          vec3 q;
          if (kind < 1.5) {
            if (kind == 1.0) size *= 1.7;
            vec3 axis = normalize(vec3(aSeed.x - 0.5, aSeed.y - 0.5, aSeed.z - 0.5) + 0.01);
            q = p + spin(axis, t * (1.2 + aSeed.y * 1.6) + ph) * vec3(position.x, position.y * 0.66, position.x * position.x * 0.35) * size;
          } else {
            size *= kind == 2.0 ? 0.42 : kind == 3.0 ? 0.95 : kind == 5.0 ? 1.3 : 0.7;
            vec3 r = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
            vec3 u = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
            q = p + (r * position.x + u * position.y) * size;
          }
          vUv = position.xy;
          vKind = kind;
          vec3 light = mix(M_SHADE * 1.1, M_SUN, 0.72);
          float k = aSeed.z;
          if (kind == 0.0) vTint = vec4(mix(vec3(1.0, 0.45, 0.62), vec3(1.0, 0.82, 0.89), k) * light, 1.0);
          else if (kind == 1.0) vTint = vec4((k < 0.4 ? vec3(0.88, 0.2, 0.05) : k < 0.75 ? vec3(0.95, 0.42, 0.06) : vec3(1.0, 0.68, 0.16)) * light, 1.0);
          else if (kind == 2.0) vTint = vec4(vec3(0.85, 0.92, 1.0) * (M_SUN * 0.55 + M_SHADE * 0.8) + vec3(0.7, 1.0, 1.0) * 2.4 * pow(max(sin(t * (1.3 + k * 2.0) + ph), 0.0), 26.0), 0.9);
          else if (kind == 3.0) {
            float beat = 0.55 + 0.45 * sin(t * (0.8 + k) + ph);
            vTint = vec4(mix(vec3(0.35, 1.0, 0.85), vec3(1.0, 0.86, 0.42), step(0.55, k)) * 2.4 * beat, beat);
          } else if (kind == 5.0) {
            float beat = smoothstep(-0.2, 0.8, sin(t * (0.8 + k) + ph * 2.1));
            vTint = vec4(mix(vec3(0.72, 1.0, 0.32), vec3(1.0, 0.82, 0.3), step(0.45, k)) * 2.5, beat);
          } else vTint = vec4(vec3(1.0, 0.99, 0.94) * light, 0.75);
          gl_Position = vFade > 0.001 ? projectionMatrix * viewMatrix * vec4(q, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${OVERLAY_GLSL}
        varying vec2 vUv;
        varying vec4 vTint;
        varying float vKind;
        varying float vFade;
        void main() {
          if (overlayHidden()) discard;
          float r = length(vUv);
          float a;
          vec3 col = vTint.rgb;
          if (vKind < 0.5) {
            // A petal: broad, with a notch.
            a = smoothstep(1.0, 0.86, length(vec2(vUv.x, vUv.y * (1.15 + vUv.x * 0.45)))) * smoothstep(0.0, 0.08, length(vUv - vec2(1.0, 0.0)) - 0.2);
            col *= 0.86 + 0.14 * smoothstep(-0.9, 0.7, vUv.x);
          } else if (vKind < 1.5) {
            a = smoothstep(0.1, 0.0, abs(vUv.y) - (1.0 - vUv.x * vUv.x) * 0.72);
            col *= vUv.y > 0.0 ? 1.0 : 0.82;
          } else if (vKind < 2.5) a = smoothstep(1.0, 0.35, r);
          else if (vKind < 3.5 || vKind > 4.5) a = smoothstep(0.34, 0.16, r) + 0.42 * pow(max(0.0, 1.0 - r), 2.2);
          else a = smoothstep(1.0, 0.2, r) * 0.8;
          gl_FragColor = vec4(col, a * vTint.a * vFade);
        }`,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
      toneMapped: false,
    });
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.name = 'ambience';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 9;
    waterScene.add(this.mesh);
  }

  /** Settings → Particles × quality. */
  setQuality(scale: number): void {
    (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = Math.round(COUNT * Math.max(0, Math.min(1, scale)));
  }

  update(): void {
    let sum = 0;
    // #139: rain washes the air clean of petals, fluff and fireflies.
    const dry = 1 - 0.92 * mood.rain;
    ORDER.forEach((id, i) => {
      this.shares[i].y = AIR[id][0] * dry;
      this.shares[ORDER.length + i].y = (NIGHT_AIR[id] ?? AIR[id])[0] * dry;
    });
    ORDER.forEach((id, i) => (this.shares[i].x = sum += mood.weights[id] * (1 - mood.shares[3])));
    ORDER.forEach((id, i) => (this.shares[ORDER.length + i].x = sum += mood.weights[id] * mood.shares[3]));
    this.mesh.visible = mood.weights.grounds < 0.99;
  }
}

const PUFFS = 14;

/** Smoke from the chimneys: a few of the painted clouds, small, rising and leaning with the wind. */
export class ChimneySmoke {
  readonly mesh: THREE.Mesh;

  constructor(at: ReadonlyArray<{ x: number; y: number; z: number }>) {
    const pos: number[] = [];
    const seed: number[] = [];
    const rnd = mulberry32(64);
    for (const c of at) {
      const phase = rnd();
      for (let i = 0; i < PUFFS; i++) {
        pos.push(c.x, c.y, c.z);
        seed.push((i + phase) / PUFFS, rnd(), rnd() * 40, rnd());
      }
    }
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(seed), 4));
    g.instanceCount = at.length * PUFFS;
    const uniforms: Record<string, THREE.IUniform> = { ...overlayUniforms, uMood: { value: MOOD }, uLamp: { value: LAMPS }, uClouds: { value: null } };
    void cloudPicture().then((t) => (uniforms.uClouds.value = t));
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        name: 'chimney-smoke',
        uniforms,
        vertexShader: /* glsl */ `
          ${MOOD_GLSL}
          attribute vec3 aAt;
          attribute vec4 aSeed;
          varying vec2 vUv;
          varying vec3 vLife;
          void main() {
            // Uneven in time and place, or the puffs stand in a column.
            float life = fract(aSeed.x + (aSeed.y - 0.5) * 0.06 + M_TIME * 0.055);
            float up = life * 7.5;
            vec3 p = aAt + vec3(0.32, 0.0, 0.14) * up * (0.4 + life) + vec3(sin(M_TIME * 0.7 + aSeed.y * 6.0) * 0.45 * life, up, 0.0);
            float size = (0.3 + life * 1.5) * (0.75 + 0.5 * aSeed.w);
            vec3 r = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
            vec3 u = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
            p += (r * position.x + u * position.y) * size;
            vUv = position.xy;
            vLife = vec3(life, aSeed.z, dot(M_SUN_DIR, r));
            gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          ${MOOD_GLSL}
          ${OVERLAY_GLSL}
          uniform sampler2D uClouds;
          varying vec2 vUv;
          varying vec3 vLife;
          float sh(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
          float sn(vec2 p) {
            vec2 i = floor(p), f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(mix(sh(i), sh(i + vec2(1.0, 0.0)), f.x), mix(sh(i + vec2(0.0, 1.0)), sh(i + vec2(1.0, 1.0)), f.x), f.y);
          }
          void main() {
            float gap = overlayGap();
            if (gap < 0.0) discard;
            // A round breath of smoke whose rim curls and frays as it rises; each turned another way.
            float turn = vLife.y + vLife.x * 1.4;
            vec2 q = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * vUv;
            float curl = sn(q * 1.9 + vLife.y) * 0.65 + sn(q * 4.3 - vLife.y + vLife.x * 2.0) * 0.35;
            float body = smoothstep(0.02, 0.62, 1.0 - length(vUv) - curl * 0.42);
            float s = clamp(0.5 + 0.38 * vUv.y + 0.3 * vUv.x * vLife.z + (curl - 0.5) * 0.5, 0.0, 1.0);
            // In it a painted cloud of the sky, small and turned, so no two flat undersides stand over each other.
            float kind = floor(fract(vLife.y * 0.731) * 8.0);
            vec2 at = clamp(q * 0.56 + vec2(0.5, 0.42), 0.02, 0.98);
            vec4 t = texture2D(uClouds, vec2((mod(kind, 4.0) + at.x) * 0.25, 1.0 - (floor(kind / 4.0) + 1.0 - at.y) * 0.5));
            float puff = t.a * smoothstep(1.0, 0.72, length(vUv));
            s = mix(s, smoothstep(0.05, 0.6, mix(t.g, t.r, 0.5 + 0.5 * vLife.z) * 0.78 + t.b * 0.22), puff * 0.75);
            body = max(body * 0.8, puff * 1.25);
            vec3 col = mix(M_CLOUD_LO * 0.9 + 0.08, M_CLOUD_MID * 0.6 + M_SUN * 0.3, s);
            gl_FragColor = vec4(col, body * 0.5 * smoothstep(0.0, 0.08, vLife.x) * pow(1.0 - vLife.x, 1.3) * smoothstep(0.0, 0.8, gap));
          }`,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
        toneMapped: false,
      }),
    );
    this.mesh.name = 'chimney-smoke';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
  }
}

const MOTES = 64;

/** Motes of light that circle the floating islands: gold by day, sea-green by night. One draw for all of them. */
export class IsleMotes {
  readonly mesh: THREE.Mesh;

  constructor(isles: ReadonlyArray<{ x: number; y: number; z: number; scale: number }>) {
    const rnd = mulberry32(262);
    const pos: number[] = [];
    const seed: number[] = [];
    for (const c of isles) {
      for (let i = 0; i < MOTES; i++) {
        pos.push(c.x, c.y, c.z);
        seed.push(rnd() * Math.PI * 2, (9 + rnd() * 13) * c.scale, rnd(), rnd());
      }
    }
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(seed), 4));
    g.instanceCount = isles.length * MOTES;
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        name: 'isle-motes',
        uniforms: { ...overlayUniforms, uMood: { value: MOOD }, uLamp: { value: LAMPS } },
        vertexShader: /* glsl */ `
          ${MOOD_GLSL}
          attribute vec3 aAt;
          attribute vec4 aSeed; // angle, radius, height and size, pace
          varying vec2 vUv;
          varying float vLit;
          void main() {
            float life = fract(aSeed.z + M_TIME * (0.012 + 0.012 * aSeed.w));
            float a = aSeed.x + M_TIME * (0.03 + 0.05 * aSeed.w);
            vec3 p = aAt + vec3(cos(a) * aSeed.y, -14.0 + life * 30.0 + sin(M_TIME * 0.4 + aSeed.x * 3.0) * 0.8, sin(a) * aSeed.y);
            // Never smaller than a point of light can be seen from the meadow.
            float size = max(0.3 + 0.45 * fract(aSeed.w * 7.3), distance(p, cameraPosition) * (0.0032 + 0.0026 * fract(aSeed.w * 7.3)));
            vec3 r = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
            vec3 u = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
            p += (r * position.x + u * position.y) * size;
            vUv = position.xy;
            vLit = smoothstep(0.0, 0.15, life) * smoothstep(1.0, 0.7, life) * (0.55 + 0.45 * sin(M_TIME * (0.8 + aSeed.w) + aSeed.x * 9.0)) * (1.0 - M_RAIN);
            gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          ${MOOD_GLSL}
          ${OVERLAY_GLSL}
          varying vec2 vUv;
          varying float vLit;
          void main() {
            float d = length(vUv);
            if (d > 1.0 || overlayHidden()) discard;
            float glow = exp(-d * d * 5.0) * 0.5 + smoothstep(0.34, 0.1, d);
            vec3 tone = mix(vec3(1.0, 0.78, 0.36), vec3(0.42, 1.0, 0.86), min(M_STARS, 1.0));
            gl_FragColor = vec4(tone * glow * vLit * (1.5 + 0.7 * M_STARS), 1.0);
          }`,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
        toneMapped: false,
      }),
    );
    this.mesh.name = 'isle-motes';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
  }
}
