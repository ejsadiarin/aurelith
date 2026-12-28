import * as THREE from 'three';
import { MOOD_GLSL } from '../anime/light';
import { LAMPS, MOOD } from '../anime/moods';

/**
 * The woods beyond the reach of real trees (#136): every tree of the world as
 * one painted card that turns to the eye, all in one draw. A card appears
 * exactly where `ScatterField` stops drawing the tree itself.
 */
export interface FarTree {
  x: number;
  y: number;
  z: number;
  /** Crown to foot, m. */
  height: number;
  width: number;
  /** × on the distance at which the real tree goes. */
  reach: number;
  /** 0 round crown, 1 pine, 2 palm. */
  shape: number;
  lo: THREE.Color;
  mid: THREE.Color;
  hi: THREE.Color;
}

export class FarWoods {
  readonly mesh: THREE.Mesh;
  private readonly uniforms = { uMood: { value: MOOD }, uLamp: { value: LAMPS }, uFrom: { value: 230 } };

  constructor(trees: readonly FarTree[]) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const n = trees.length;
    const at = new Float32Array(n * 4);
    const size = new Float32Array(n * 4);
    const paint = [new Uint8Array(n * 4), new Uint8Array(n * 4), new Uint8Array(n * 4)];
    trees.forEach((t, i) => {
      at.set([t.x, t.y, t.z, t.height], i * 4);
      size.set([t.width, t.reach, t.shape, ((t.x * 0.37 + t.z * 0.71) % 1 + 1) % 1], i * 4);
      [t.lo, t.mid, t.hi].forEach((c, k) => paint[k].set([Math.sqrt(c.r) * 255, Math.sqrt(c.g) * 255, Math.sqrt(c.b) * 255, 255], i * 4));
    });
    g.setAttribute('aAt', new THREE.InstancedBufferAttribute(at, 4));
    g.setAttribute('aSize', new THREE.InstancedBufferAttribute(size, 4));
    ['aLo', 'aMid', 'aHi'].forEach((name, k) => g.setAttribute(name, new THREE.InstancedBufferAttribute(paint[k], 4, true)));
    g.instanceCount = n;
    const material = new THREE.ShaderMaterial({
      name: 'far-woods',
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        ${MOOD_GLSL}
        attribute vec4 aAt;
        attribute vec4 aSize;
        attribute vec4 aLo;
        attribute vec4 aMid;
        attribute vec4 aHi;
        uniform float uFrom;
        varying vec2 vUv;
        varying vec3 vRay;
        varying vec3 vLo;
        varying vec3 vMid;
        varying vec3 vHi;
        varying vec3 vKind;
        varying float vIn;
        void main() {
          vec2 to = aAt.xz - cameraPosition.xz;
          float d = length(to);
          // They fill in over a few metres while the tree itself thins out (#238).
          vIn = smoothstep(uFrom * aSize.y - 1.0, uFrom * aSize.y + 9.0, d);
          if (vIn <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          vec2 side = vec2(-to.y, to.x) / d;
          vUv = vec2(position.x * 2.0, position.y);
          vec3 p = vec3(aAt.x + side.x * position.x * aSize.x, aAt.y + position.y * aAt.w, aAt.z + side.y * position.x * aSize.x);
          vRay = p - cameraPosition;
          vLo = aLo.rgb * aLo.rgb;
          vMid = aMid.rgb * aMid.rgb;
          vHi = aHi.rgb * aHi.rgb;
          vKind = vec3(aSize.z, aSize.w, dot(normalize(vec3(side.x, 0.0, side.y)), M_SUN_DIR));
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${MOOD_GLSL}
        varying vec2 vUv;
        varying vec3 vRay;
        varying vec3 vLo;
        varying vec3 vMid;
        varying vec3 vHi;
        varying vec3 vKind;
        varying float vIn;
        void main() {
          if (vIn < 1.0 && fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))) >= vIn) discard;
          float s = vKind.y * 40.0;
          vec2 p = vUv;
          float lit;
          float in_;
          if (vKind.x > 1.5) {
            vec2 q = vec2(p.x, (p.y - 0.78) / 0.34);
            float a = atan(q.y, q.x);
            float r = length(q);
            in_ = 0.35 + 0.6 * pow(abs(sin(a * 3.5 + s)), 0.7) - r;
            in_ = max(in_, p.y < 0.78 ? 0.05 - abs(p.x - 0.1 * p.y) : -1.0);
            lit = 0.4 + q.y * 0.4 + q.x * vKind.z * 0.3;
          } else if (vKind.x > 0.5) {
            // Tiers of a pine, sawn at the edge.
            float tier = fract(p.y * 4.2 + 0.1);
            float half_ = (1.0 - p.y) * 0.92 * (0.62 + 0.38 * (1.0 - tier));
            in_ = half_ - abs(p.x);
            lit = 0.35 + p.x * vKind.z * 1.1 + (1.0 - tier) * 0.12 + p.y * 0.2;
          } else {
            vec2 q = vec2(p.x, (p.y - 0.62) / 0.4);
            float a = atan(q.y, q.x);
            float edge = 0.86 + 0.09 * sin(a * 5.0 + s) + 0.06 * sin(a * 9.0 - s * 1.7);
            in_ = edge - length(q);
            // The trunk below it.
            if (p.y < 0.4) in_ = max(in_, 0.09 - abs(p.x));
            lit = 0.42 + q.x * vKind.z * 0.55 + q.y * 0.42 + 0.1 * sin(p.x * 13.0 + s) * sin(p.y * 17.0 + s * 2.0);
          }
          if (in_ < 0.0) discard;
          vec3 col = mix(vLo, vMid, smoothstep(0.12, 0.42, lit));
          col = mix(col, vHi, smoothstep(0.5, 0.85, lit) * 0.85);
          col *= mix(M_SHADE * 0.95 + M_BOUNCE * 0.4, M_SUN, smoothstep(0.22, 0.6, lit));
          vec4 air = moodHaze(vRay, cameraPosition.y);
          gl_FragColor = vec4(mix(col, air.rgb, air.a), 1.0);
        }`,
      fog: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.name = 'far-woods';
    this.mesh.frustumCulled = false;
  }

  /** From how far out (m) the cards stand in. */
  set from(metres: number) {
    this.uniforms.uFrom.value = metres;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
