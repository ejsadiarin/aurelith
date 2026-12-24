import * as THREE from 'three';
import { mulberry32 } from '../noise';
import { MOOD_GLSL } from './light';
import { CLOUD_SEA, LAMPS, MOOD, mood } from './moods';
import { OVERLAY_GLSL, overlayUniforms, waterScene } from './WaterPass';

const uniforms = (): Record<string, THREE.IUniform> => ({ ...overlayUniforms, uMood: { value: MOOD }, uLamp: { value: LAMPS } });
const quad = (base = -1, top = 1): THREE.InstancedBufferGeometry => {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, base, 0, 1, base, 0, 1, top, 0, -1, top, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
};
const drawn = { transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false } as const;

/**
 * The Hollow Ring breathes (#135): motes of light come out of the night,
 * circle in and are drawn through, and its glow swells and sinks.
 */
export class RingBreath {
  readonly mesh: THREE.Mesh;

  constructor(at: THREE.Vector3, yaw: number, radius: number) {
    const COUNT = 420;
    const rnd = mulberry32(777);
    const seed = new Float32Array(COUNT * 4);
    for (let i = 0; i < seed.length; i++) seed[i] = rnd();
    // The first one is the glow itself.
    seed[0] = -1;
    const g = quad();
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
    g.instanceCount = COUNT;
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        name: 'ring-breath',
        uniforms: { ...uniforms(), uAt: { value: at }, uSide: { value: new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)) }, uFront: { value: new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)) }, uSize: { value: radius } },
        vertexShader: /* glsl */ `
          ${MOOD_GLSL}
          attribute vec4 aSeed;
          uniform vec3 uAt;
          uniform vec3 uSide;
          uniform vec3 uFront;
          uniform float uSize;
          varying vec2 vUv;
          varying vec4 vC;
          varying float vHalo;
          void main() {
            vUv = position.xy;
            float t = M_TIME;
            vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
            vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
            float breath = 0.5 + 0.5 * sin(t * 0.7);
            vec3 p;
            float size;
            if (aSeed.x < 0.0) {
              vHalo = 1.0;
              p = uAt + uFront * 0.6;
              size = uSize * (2.7 + 0.35 * breath);
              vC = vec4(0.1, 0.62, 0.8, 0.34 + 0.2 * breath);
            } else {
              vHalo = 0.0;
              // Slow far out, quick at the end, like water to a drain.
              float life = fract(aSeed.x + t * (0.035 + 0.035 * aSeed.y));
              float left = pow(1.0 - life, 1.6);
              float r = uSize * (0.15 + left * (1.1 + 2.6 * aSeed.z));
              float a = aSeed.w * 6.2831 + (1.0 - left) * (4.0 + 3.0 * aSeed.y) + t * 0.05;
              float ahead = left * uSize * (0.6 + 3.4 * fract(aSeed.w * 13.7)) + 0.1;
              p = uAt + uSide * cos(a) * r + vec3(0.0, 1.0, 0.0) * sin(a) * r * 0.82 + uFront * ahead;
              // Those that would pass under the snow glide over it.
              p.y = max(p.y, uAt.y - uSize * 0.92 + 0.5 * aSeed.y);
              size = (0.04 + 0.075 * aSeed.y * aSeed.y) * (1.0 + 0.7 * (1.0 - left));
              float beat = 0.6 + 0.4 * sin(t * (2.0 + aSeed.z * 3.0) + aSeed.w * 30.0);
              vC = vec4(mix(vec3(0.25, 0.95, 1.0), vec3(0.72, 0.55, 1.0), step(0.72, aSeed.z)) * 2.8 * beat, smoothstep(0.0, 0.16, life) * smoothstep(1.0, 0.94, life));
            }
            p += (right * position.x + up * position.y) * size;
            gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          ${OVERLAY_GLSL}
          varying vec2 vUv;
          varying vec4 vC;
          varying float vHalo;
          void main() {
            float gap = overlayGap();
            if (gap < -3.0 * vHalo) discard;
            float r = length(vUv);
            float a = vHalo > 0.5 ? pow(max(0.0, 1.0 - r), 2.0) * smoothstep(-3.0, 0.5, gap) : smoothstep(0.4, 0.12, r) + 0.45 * pow(max(0.0, 1.0 - r), 2.2);
            gl_FragColor = vec4(vC.rgb * vC.a * a, 1.0);
          }`,
        ...drawn,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.mesh.name = 'ring-breath';
    this.mesh.renderOrder = 7;
    g.boundingSphere = new THREE.Sphere(at.clone(), radius * 5);
    waterScene.add(this.mesh);
  }
}

interface Tower {
  x: number;
  z: number;
  /** Foot over the sea of clouds, half width. */
  y: number;
  half: number;
  sprite: number;
  flip: number;
  /** 0 a tower that stands, 1 a wisp that streams past the eye. */
  wisp: number;
}

/**
 * Clouds with a place in the world (#135): great towers standing out of the
 * sea of clouds, rank behind rank to the horizon, so flying past them the near
 * ones slide by the far ones; and wisps that stream past the eye.
 */
export class CloudTowers {
  readonly mesh: THREE.Mesh;
  private readonly towers: Tower[] = [];
  private readonly at: THREE.InstancedBufferAttribute;
  private readonly kind: THREE.InstancedBufferAttribute;
  private readonly show = { value: 0 };
  private readonly sorted: Array<{ i: number; d: number; x: number; y: number; z: number }> = [];

  constructor() {
    const rnd = mulberry32(9091);
    // Rings of them, small and near to vast and far; none inside the spires.
    for (const [n, from, to, small, big] of [[10, 150, 230, 24, 46], [15, 250, 400, 48, 95], [20, 420, 640, 90, 170]] as const) {
      for (let i = 0; i < n; i++) {
        const a = ((i + rnd() * 0.8) / n) * Math.PI * 2;
        const r = from + (to - from) * rnd();
        const half = small + (big - small) * rnd();
        this.towers.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, y: -half * 0.16 - 5, half, sprite: [0, 2, 4, 5, 1][Math.floor(rnd() * 5)], flip: rnd() < 0.5 ? 1 : 0, wisp: 0 });
      }
    }
    for (let i = 0; i < 16; i++) this.towers.push({ x: rnd() * 170, z: rnd() * 170, y: rnd() * 60, half: 7 + rnd() * 12, sprite: [3, 7, 6][Math.floor(rnd() * 3)], flip: rnd() < 0.5 ? 1 : 0, wisp: 1 });
    const n = this.towers.length;
    for (let i = 0; i < n; i++) this.sorted.push({ i, d: 0, x: 0, y: 0, z: 0 });
    const g = quad(0, 1);
    this.at = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.kind = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aAt', this.at);
    g.setAttribute('aKind', this.kind);
    g.instanceCount = n;
    const u: Record<string, THREE.IUniform> = { ...uniforms(), uClouds: { value: null }, uShow: this.show };
    new THREE.TextureLoader().load(`${import.meta.env.BASE_URL ?? '/'}assets/world/clouds.webp`, (t) => (u.uClouds.value = t));
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        name: 'cloud-towers',
        uniforms: u,
        vertexShader: /* glsl */ `
          ${MOOD_GLSL}
          attribute vec4 aAt;   // foot, half width
          attribute vec3 aKind; // sprite, flip, wisp
          varying vec2 vUv;
          varying vec4 vKind;   // sun side, sun behind, wisp, height
          varying vec3 vRay;
          void main() {
            vec3 to = aAt.xyz - cameraPosition;
            vec3 f = normalize(vec3(to.x, 0.0, to.z) + vec3(1e-4, 0.0, 0.0));
            vec3 r = vec3(-f.z, 0.0, f.x);
            vec3 p = aAt.xyz + r * position.x * aAt.w + vec3(0.0, position.y * aAt.w * 1.25, 0.0);
            float u = position.x * 0.5 + 0.5;
            u = mix(u, 1.0 - u, aKind.y);
            vec2 cell = vec2(mod(aKind.x, 4.0), floor(aKind.x / 4.0));
            vUv = vec2((cell.x + mix(0.004, 0.996, u)) * 0.25, 1.0 - (cell.y + 1.0 - mix(0.004, 0.996, position.y)) * 0.5);
            float side = dot(M_SUN_DIR, r) * 0.5 + 0.5;
            float back = max(dot(M_SUN_DIR, f), 0.0);
            vKind = vec4(mix(side, 1.0 - side, aKind.y), back * back, aKind.z, position.y);
            vRay = p - cameraPosition;
            gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          ${MOOD_GLSL}
          ${OVERLAY_GLSL}
          uniform sampler2D uClouds;
          uniform float uShow;
          varying vec2 vUv;
          varying vec4 vKind;
          varying vec3 vRay;
          void main() {
            float gap = overlayGap();
            if (gap < 0.0) discard;
            vec2 churn = vec2(sin(vUv.y * 60.0 + M_TIME * 0.3) + sin(vUv.x * 85.0 - M_TIME * 0.22), cos(vUv.x * 70.0 + M_TIME * 0.26)) * 0.0014;
            vec4 t = texture2D(uClouds, vUv + churn);
            float s = smoothstep(0.07, 0.62, mix(t.g, t.r, vKind.x) * 0.78 + t.b * 0.22);
            vec3 col = mix(mix(M_CLOUD_LO, M_CLOUD_MID, clamp(s * 2.0, 0.0, 1.0)), M_CLOUD_HI * 1.06, clamp(s * 2.0 - 1.0, 0.0, 1.0));
            // Sun behind a cloud sets its rim on fire.
            col += M_HAZE_SUN * smoothstep(0.95, 0.25, t.a) * vKind.y * 0.9;
            float d = length(vRay);
            vec4 air = moodHaze(vRay, cameraPosition.y);
            col = mix(col, air.rgb, air.a * mix(0.8, 0.5, vKind.z));
            float a = t.a * uShow * smoothstep(0.0, mix(16.0, 5.0, vKind.z), gap);
            // Feet melt into the sea; wisps are thin and part before the eye.
            a *= mix(smoothstep(0.02, 0.3, vKind.w), 0.34 * smoothstep(6.0, 26.0, d) * smoothstep(84.0, 50.0, d), vKind.z);
            a *= mix(smoothstep(20.0, 70.0, d), 1.0, vKind.z);
            gl_FragColor = vec4(col, a);
          }`,
        ...drawn,
      }),
    );
    this.mesh.name = 'cloud-towers';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.visible = false;
    waterScene.add(this.mesh);
  }

  update(eye: THREE.Vector3, on: boolean): void {
    const k = on ? mood.weights.cloudsea * Math.min(1, Math.max(0, (eye.y - CLOUD_SEA.level + 2) / 8)) : 0;
    this.show.value = k;
    this.mesh.visible = k > 0.01;
    if (!this.mesh.visible) return;
    const t = MOOD[26];
    // The whole field turns a little round the valley; wisps ride the wind.
    const turn = t * 0.0011;
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const wrap = (v: number, at: number): number => at + ((((v - at + 85) % 170) + 170) % 170) - 85;
    for (const o of this.sorted) {
      const w = this.towers[o.i];
      if (w.wisp) {
        o.x = wrap(w.x + t * 7, eye.x);
        o.z = wrap(w.z + t * 2.4, eye.z);
        o.y = CLOUD_SEA.level + 2 + w.y;
      } else {
        o.x = w.x * c - w.z * s;
        o.z = w.x * s + w.z * c;
        o.y = CLOUD_SEA.level + w.y;
      }
      o.d = (o.x - eye.x) ** 2 + (o.z - eye.z) ** 2;
    }
    this.sorted.sort((a, b) => b.d - a.d);
    this.sorted.forEach((o, i) => {
      const w = this.towers[o.i];
      this.at.setXYZW(i, o.x, o.y, o.z, w.half);
      this.kind.setXYZ(i, w.sprite, w.flip, w.wisp);
    });
    this.at.needsUpdate = this.kind.needsUpdate = true;
  }
}
