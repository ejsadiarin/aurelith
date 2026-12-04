/**
 * Anime smear (#12): during a fast swing's active window, a ribbon is swept
 * between the grip and the weapon tip over the last few frames, bright at
 * the newest edge and fading with age, then dissolves after the swing. Pairs
 * with weapon trails (#13) and the VFX overhaul (#16).
 */
import * as THREE from 'three';

const SAMPLES = 12;

const VERTEX = /* glsl */ `
attribute float alpha;
varying float vAlpha;
varying float vEdge;
attribute float edge;
void main() {
  vAlpha = alpha;
  vEdge = edge;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;

const FRAGMENT = /* glsl */ `
uniform vec3 color;
uniform float life;
varying float vAlpha;
varying float vEdge;
void main() {
  // Hot near the blade edge, softer toward the grip.
  float a = vAlpha * life * mix(0.04, 0.8, vEdge * vEdge);
  gl_FragColor = vec4(color, a);
}`;

export class SmearTrail {
  readonly mesh: THREE.Mesh;
  private readonly positions: Float32Array;
  private readonly alpha: Float32Array;
  private readonly material: THREE.ShaderMaterial;
  private count = 0;
  private life = 0;

  constructor() {
    this.positions = new Float32Array(SAMPLES * 2 * 3);
    this.alpha = new Float32Array(SAMPLES * 2);
    const edge = new Float32Array(SAMPLES * 2);
    const indices: number[] = [];
    for (let i = 0; i < SAMPLES; i++) {
      edge[i * 2] = 0;
      edge[i * 2 + 1] = 1;
      if (i < SAMPLES - 1) {
        const a = i * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('edge', new THREE.BufferAttribute(edge, 1));
    geometry.setIndex(indices);
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { color: { value: new THREE.Color(0xffe8b0) }, life: { value: 0 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.name = 'smear';
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 5;
  }

  /** Start a fresh smear in `color`. */
  begin(color: THREE.ColorRepresentation): void {
    this.material.uniforms.color.value.set(color);
    this.count = 0;
    this.life = 1;
  }

  /** Record this frame's grip and tip (world space). */
  push(base: THREE.Vector3, tip: THREE.Vector3): void {
    const p = this.positions;
    p.copyWithin(6, 0, (SAMPLES - 1) * 6);
    p[0] = base.x;
    p[1] = base.y;
    p[2] = base.z;
    p[3] = tip.x;
    p[4] = tip.y;
    p[5] = tip.z;
    this.count = Math.min(SAMPLES, this.count + 1);
    // Unfilled samples collapse onto the oldest real one.
    for (let i = this.count; i < SAMPLES; i++) p.copyWithin(i * 6, (this.count - 1) * 6, this.count * 6);
    this.life = 1;
  }

  /** Fade when not emitting; returns whether anything is visible. */
  update(dt: number, emitting: boolean): void {
    if (!emitting) this.life = Math.max(0, this.life - dt * 7);
    this.mesh.visible = this.life > 0.01 && this.count > 1;
    if (!this.mesh.visible) return;
    for (let i = 0; i < SAMPLES; i++) {
      const a = i < this.count ? Math.pow(1 - i / SAMPLES, 2.0) : 0;
      this.alpha[i * 2] = a;
      this.alpha[i * 2 + 1] = a;
    }
    this.material.uniforms.life.value = this.life;
    const geometry = this.mesh.geometry;
    (geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (geometry.getAttribute('alpha') as THREE.BufferAttribute).needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.mesh.removeFromParent();
  }
}
