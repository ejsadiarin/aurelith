import * as THREE from 'three';
import { mulberry32 } from '../noise';
import { glowMap } from './AirPass';
import { MOOD_GLSL } from './light';
import { ELDER, LAMPS, MOOD, mood } from './moods';
import { OVERLAY_GLSL, overlayUniforms, waterScene } from './WaterPass';

const quad = (): THREE.InstancedBufferGeometry => {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
};
const drawn = { transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false, blending: THREE.AdditiveBlending } as const;
const uniforms = (): Record<string, THREE.IUniform> => ({ ...overlayUniforms, uMood: { value: MOOD }, uLamp: { value: LAMPS } });

/**
 * The fireflies of the great golden tree (#138): hundreds in its crown and
 * over its knoll once the sun is low, a soft halo round the crown that is seen
 * from across the valley, and their light on roots and grass.
 */
export class TreeFireflies {
  readonly mesh: THREE.Mesh;

  constructor(ground: (x: number, z: number) => number) {
    const COUNT = 950;
    const rnd = mulberry32(1380);
    const at = new Float32Array(COUNT * 3);
    const seed = new Float32Array(COUNT * 3);
    const foot = ground(ELDER.x, ELDER.z);
    for (let i = 0; i < COUNT; i++) {
      const a = rnd() * Math.PI * 2;
      let r: number;
      let y: number;
      if (i < COUNT * 0.5) {
        // In and under the crown.
        r = 13.5 * Math.sqrt(rnd());
        y = foot + 5 + rnd() * 17 * (1 - 0.35 * (r / 13.5) ** 2);
      } else {
        // Over the grass, thinning outward.
        r = 3 + 34 * rnd() ** 1.5;
        y = ground(ELDER.x + Math.cos(a) * r, ELDER.z + Math.sin(a) * r) + 0.35 + 3.4 * rnd() ** 1.7;
      }
      at.set([ELDER.x + Math.cos(a) * r, y, ELDER.z + Math.sin(a) * r], i * 3);
      seed.set([rnd(), rnd(), rnd()], i * 3);
    }
    // The first is the halo.
    at.set([ELDER.x, ELDER.y, ELDER.z], 0);
    seed[0] = -1;
    const g = quad();
    g.setAttribute('aAt', new THREE.InstancedBufferAttribute(at, 3));
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 3));
    g.instanceCount = COUNT;
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        name: 'tree-fireflies',
        uniforms: uniforms(),
        vertexShader: /* glsl */ `
          ${MOOD_GLSL}
          attribute vec3 aAt;
          attribute vec3 aSeed;
          varying vec2 vUv;
          varying vec4 vC;
          varying float vHalo;
          void main() {
            vUv = position.xy;
            float t = M_TIME;
            float on = M_ELDER.w;
            vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
            vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
            vec3 p = aAt;
            float size;
            if (aSeed.x < 0.0) {
              vHalo = 1.0;
              size = 27.0;
              vC = vec4(1.0, 0.62, 0.2, (0.2 + 0.02 * sin(t * 0.6)) * on);
            } else {
              vHalo = 0.0;
              float ph = aSeed.x * 50.0;
              p += vec3(sin(t * (0.31 + 0.3 * aSeed.y) + ph), 0.55 * sin(t * (0.47 + 0.3 * aSeed.z) + ph * 1.7), cos(t * (0.27 + 0.35 * aSeed.z) + ph * 1.3)) * (0.7 + 1.1 * aSeed.y);
              float d = distance(p, cameraPosition);
              // Slow lamps that swell and go out, each in its own time.
              float beat = smoothstep(-0.35, 0.75, sin(t * (0.7 + 0.8 * aSeed.z) + ph * 2.3));
              size = max(0.12 + 0.08 * aSeed.y, d * 0.0046);
              float thin = min(1.0, 0.16 / (d * 0.0046));
              vC = vec4(mix(vec3(1.0, 0.74, 0.24), vec3(0.82, 1.0, 0.36), step(0.7, aSeed.y)) * 3.4, beat * smoothstep(0.12, 0.7, on) * mix(0.72, 1.0, thin) * smoothstep(2.0, 7.0, d));
            }
            p += (right * position.x + up * position.y) * size;
            gl_Position = vC.a > 0.002 ? projectionMatrix * viewMatrix * vec4(p, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          ${OVERLAY_GLSL}
          varying vec2 vUv;
          varying vec4 vC;
          varying float vHalo;
          void main() {
            float gap = overlayGap();
            float r = length(vUv);
            float a = vHalo > 0.5 ? pow(max(0.0, 1.0 - r), 2.0) * smoothstep(-18.0, 4.0, gap) : (smoothstep(0.36, 0.1, r) + 0.42 * pow(max(0.0, 1.0 - r), 2.2)) * step(0.0, gap);
            if (a < 0.002) discard;
            gl_FragColor = vec4(vC.rgb * vC.a * a, 1.0);
          }`,
        ...drawn,
      }),
    );
    this.mesh.name = 'tree-fireflies';
    this.mesh.renderOrder = 7;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(ELDER.x, ELDER.y, ELDER.z), 46);
    waterScene.add(this.mesh);
    const gold = new THREE.Color(1, 0.7, 0.26);
    for (let i = 0; i < 30; i++) {
      const a = i * 2.39996;
      const r = 3 + 22 * Math.sqrt((i + 0.5) / 30);
      const [x, z] = [ELDER.x + Math.cos(a) * r, ELDER.z + Math.sin(a) * r];
      glowMap.glows.push({ x, y: ground(x, z) + 0.9, z, reach: 5.5 + 2 * rnd(), color: gold, power: 0.42 * (1 - (r / 25) * 0.55) });
    }
  }

  update(): void {
    this.mesh.visible = MOOD[63] > 0.1;
  }
}

/**
 * Lamps and lit windows across the land by night (#138): the village, the
 * pagodas, the pier and the lighthouse are points of light on the horizon
 * long before anyone could make out what carries them.
 */
export class FarLights {
  readonly mesh: THREE.Mesh;
  private known = 0;
  private readonly geometry = quad();
  private readonly amount = { value: 0 };

  constructor() {
    this.geometry.instanceCount = 0;
    this.mesh = new THREE.Mesh(
      this.geometry,
      new THREE.ShaderMaterial({
        name: 'far-lights',
        uniforms: { ...uniforms(), uAmount: this.amount },
        vertexShader: /* glsl */ `
          ${MOOD_GLSL}
          attribute vec4 aAt;
          attribute vec3 aTint;
          uniform float uAmount;
          varying vec2 vUv;
          varying vec3 vC;
          void main() {
            vUv = position.xy;
            float d = distance(aAt.xyz, cameraPosition);
            float k = uAmount * smoothstep(40.0, 120.0, d) * smoothstep(1700.0, 900.0, d);
            k *= 0.86 + 0.14 * sin(M_TIME * (1.3 + fract(aAt.w * 9.0)) + aAt.w * 60.0);
            // Air takes the colour of far lights, but not the lights.
            k *= 1.0 - 0.5 * moodHaze(aAt.xyz - cameraPosition, cameraPosition.y).a;
            vC = aTint * k * 2.3;
            vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
            vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
            vec3 p = aAt.xyz + (right * position.x + up * position.y) * max(0.9, d * 0.0105);
            gl_Position = k > 0.004 ? projectionMatrix * viewMatrix * vec4(p, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          ${OVERLAY_GLSL}
          varying vec2 vUv;
          varying vec3 vC;
          void main() {
            float r = length(vUv);
            // It hangs in its lantern or behind its pane.
            if (r > 1.0 || overlayGap() < -2.5) discard;
            gl_FragColor = vec4(vC * (smoothstep(0.34, 0.08, r) * 1.5 + 0.5 * pow(1.0 - r, 2.4)), 1.0);
          }`,
        ...drawn,
      }),
    );
    this.mesh.name = 'far-lights';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.mesh.visible = false;
    waterScene.add(this.mesh);
  }

  update(): void {
    const [, , gold, night] = mood.shares;
    this.amount.value = Math.max(night, gold * 0.35) * (1 - mood.weights.grounds);
    if (mood.lamps.length !== this.known) this.gather();
    this.mesh.visible = this.amount.value > 0.02 && this.known > 0;
    if (!this.mesh.visible || this.moving.length === 0) return;
    const at = this.geometry.getAttribute('aAt') as THREE.InstancedBufferAttribute;
    for (const i of this.moving) {
      const { x, y, z } = mood.lamps[i];
      at.setXYZ(i, x, y, z);
    }
    at.needsUpdate = true;
  }

  /** Which of the lamps are carried about. */
  private moving: number[] = [];

  private gather(): void {
    const n = (this.known = mood.lamps.length);
    const at = new Float32Array(n * 4);
    const tint = new Float32Array(n * 3);
    this.moving = mood.lamps.flatMap((l, i) => (l.moves ? [i] : []));
    mood.lamps.forEach((l, i) => {
      at.set([l.x, l.y, l.z, (Math.abs(l.x * 0.137 + l.z * 0.311) * 7.7) % 1], i * 4);
      const k = Math.min(1.6, 0.5 + 0.5 * l.power);
      tint.set([l.color.r * k, l.color.g * k, l.color.b * k], i * 3);
    });
    this.geometry.dispose();
    this.geometry.setAttribute('aAt', new THREE.InstancedBufferAttribute(at, 4));
    this.geometry.setAttribute('aTint', new THREE.InstancedBufferAttribute(tint, 3));
    this.geometry.instanceCount = n;
  }
}
