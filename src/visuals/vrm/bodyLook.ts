/**
 * What a fight does to the look of a whole hero (#223, #227), as paint over the finished two tones:
 * a flash when a blow lands on them, and one colour of a state that lasts (ice, soot, a stun …), strongest
 * along the edges so the drawing stays readable. No light is added to the scene.
 */
import * as THREE from 'three';
import type { MToonMaterial } from '@pixiv/three-vrm';

/** Longest a flash is seen (s), hitstop left out. */
const FLASH = 0.3;

export class BodyLook {
  /** Colour, and how much of it. */
  readonly struck = { value: new THREE.Vector4(1, 1, 1, 0) };
  readonly state = { value: new THREE.Vector4(1, 1, 1, 0) };
  private left = 0;
  private strength = 0;
  private readonly want = new THREE.Vector4(1, 1, 1, 0);

  /** A blow landed: `strength` 0…1. A weaker one never cuts a stronger one short. */
  flash(color: number, strength: number): void {
    if (strength < this.strength * (this.left / FLASH)) return;
    this.left = FLASH;
    this.strength = strength;
    _c.set(color);
    this.struck.value.set(_c.r, _c.g, _c.b, strength);
  }

  /** The state that shows now, or none (`amount` 0). */
  wear(color: number, amount: number): void {
    _c.set(color);
    this.want.set(_c.r, _c.g, _c.b, amount);
  }

  update(dt: number): void {
    this.left = Math.max(0, this.left - dt);
    const k = this.left / FLASH;
    // Full for the first third, then gone quickly: a cut, not a glow.
    this.struck.value.w = this.strength * Math.min(1, k * 1.5) ** 1.6;
    const s = this.state.value;
    const { want } = this;
    if (want.w > 0) {
      const near = s.w < 0.02 ? 1 : 1 - Math.exp(-9 * dt);
      s.x += (want.x - s.x) * near;
      s.y += (want.y - s.y) * near;
      s.z += (want.z - s.z) * near;
    }
    s.w += (want.w - s.w) * (1 - Math.exp(-(want.w > s.w ? 14 : 7) * dt));
  }
}

const _c = new THREE.Color();

/** Let a material of the hero show it. */
export function showBodyLook(material: MToonMaterial, look: BodyLook): void {
  const uniforms = material.uniforms as Record<string, THREE.IUniform>;
  uniforms.uStruck = look.struck;
  uniforms.uBodyState = look.state;
  material.fragmentShader = material.fragmentShader
    .replace('uniform float opacity;', 'uniform float opacity;\nuniform vec4 uStruck;\nuniform vec4 uBodyState;')
    .replace('// -- MToon: Emission', `#ifndef OUTLINE
  if ( uBodyState.a > 0.004 ) {
    float stateEdge = smoothstep( 0.25, 0.85, 1.0 - max( dot( viewDir, normal ), 0.0 ) );
    float stateTone = dot( col, vec3( 0.3, 0.59, 0.11 ) );
    col = mix( col, uBodyState.rgb * ( 0.35 + stateTone * 0.9 ), uBodyState.a * ( 0.45 + 0.55 * stateEdge ) );
  }
  col = mix( col, uStruck.rgb, uStruck.a );
  #endif
  // -- MToon: Emission`);
}
