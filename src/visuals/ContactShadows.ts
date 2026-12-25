import * as THREE from 'three';

/**
 * Contact shadows (#19): a soft violet blob under each character, so feet
 * read as planted even where the sun's shadow map is coarse. One instanced
 * draw; blobs shrink and fade as a character leaves the ground.
 */

const MAX = 64;
/** Fully gone this high above the ground (m). */
const FADE_HEIGHT = 3.2;

const VERT = /* glsl */ `
attribute float aStrength;
varying vec2 vUv;
varying float vStrength;
void main() {
  vUv = uv;
  vStrength = aStrength;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}
`;

const FRAG = /* glsl */ `
varying vec2 vUv;
varying float vStrength;
void main() {
  float r = length(vUv - 0.5) * 2.0;
  float a = pow(1.0 - smoothstep(0.0, 1.0, r), 1.6) * vStrength;
  if (a < 0.004) discard;
  gl_FragColor = vec4(0.17, 0.12, 0.2, a * 0.5);
}
`;

/** Draw order of a body that stands on its own blob. */
export const CAST_ORDER = 2;

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

export class ContactShadows {
  readonly mesh: THREE.InstancedMesh;
  private readonly strength: THREE.InstancedBufferAttribute;
  private count = 0;

  constructor() {
    const geometry = new THREE.PlaneGeometry(1, 1);
    this.strength = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1);
    this.strength.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('aStrength', this.strength);
    const material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      // Blended, yet drawn with the solid things: after the ground and before the hero (CAST_ORDER), or it would lie over bare toes.
      transparent: false,
      blending: THREE.CustomBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.mesh = new THREE.InstancedMesh(geometry, material, MAX);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.name = 'contact-shadows';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.count = 0;
  }

  begin(): void {
    this.count = 0;
  }

  /** A blob of `radius` at a character standing `height` above `groundY`. */
  add(x: number, groundY: number, z: number, radius: number, height: number): void {
    if (this.count >= MAX) return;
    const lift = Math.max(0, height);
    const fade = 1 - Math.min(1, lift / FADE_HEIGHT);
    if (fade <= 0.01) return;
    const size = radius * 2 * (1 - (1 - fade) * 0.35);
    _p.set(x, groundY + 0.035, z);
    _s.set(size, size, 1);
    _m.compose(_p, _q, _s);
    this.mesh.setMatrixAt(this.count, _m);
    this.strength.setX(this.count, fade);
    this.count++;
  }

  end(): void {
    this.mesh.count = this.count;
    if (this.count === 0) return;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.strength.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
