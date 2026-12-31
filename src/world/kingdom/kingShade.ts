import * as THREE from 'three';
import { MToonMaterial, type VRM } from '@pixiv/three-vrm';

/** The cold light along his outline when he turns grave. */
const PALE = new THREE.Color(0.62, 0.76, 1.05);
/** Round the hair, whose strands also hang before the face: there a bright line would cut through it. */
const DIM = new THREE.Color(0.12, 0.16, 0.28);

/**
 * How Darius looks when he means it (#276): the body sinks into shadow, the eyes burn white, a thin cold line runs along the
 * edges. Paint over his own materials alone: no light is added, the heroes' shaders stay as they are. 0 himself … 1 wholly so.
 */
export class KingShade {
  private readonly grave = { value: 0 };
  private readonly inks: Array<{ material: MToonMaterial; colour: THREE.Color; mix: number; to: THREE.Color }> = [];

  constructor(vrm: VRM) {
    const seen = new Set<THREE.Material>();
    vrm.scene.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      for (const material of [mesh.material].flat()) {
        if (seen.has(material) || !(material instanceof MToonMaterial)) continue;
        seen.add(material);
        this.take(material);
      }
    });
  }

  private take(material: MToonMaterial): void {
    if (material.isOutline) this.inks.push({ material, colour: material.outlineColorFactor.clone(), mix: material.outlineLightingMixFactor, to: /HAIR/.test(material.name) ? DIM : PALE });
    const { name } = material;
    const white = /Eye_FACE/.test(name);
    const iris = /Lash_FACE/.test(name);
    const face = /SKIN/.test(name);
    // The crown keeps some of its gold, or it reads as a cap; fine hair takes no line of light inside its mass.
    const gold = /RegalCrown|Gold_/.test(name);
    const neck = face && !/Face/.test(name);
    const hair = /HAIR/.test(name);
    (material.uniforms as Record<string, THREE.IUniform>).uGrave = this.grave;
    if (iris) {
      material.vertexShader = material.vertexShader
        .replace('void main() {', 'varying float vKingIris;\nvoid main() {\n  vKingIris = faceIris.w;');
    }
    material.fragmentShader = material.fragmentShader
      .replace('uniform float opacity;', `uniform float opacity;\nuniform float uGrave;${iris ? '\nvarying float vKingIris;' : ''}`)
      .replace('// -- MToon: Emission', `#ifndef OUTLINE
  if ( uGrave > 0.002 ) {
    float kgEdge = 1.0 - max( dot( viewDir, normal ), 0.0 );
    float kgTone = dot( col, vec3( 0.3, 0.59, 0.11 ) );
    // What was bright stays a breath above black: the drawing can still be made out.
    vec3 kgDark = vec3( 0.006, 0.008, 0.018 ) + vec3( 0.03, 0.036, 0.055 ) * kgTone;
    kgDark += vec3( ${PALE.r}, ${PALE.g}, ${PALE.b} ) * smoothstep( ${face ? '0.8, 0.9' : hair ? '0.82, 0.92' : '0.74, 0.84'}, kgEdge ) * ${neck ? '0.0' : face ? '0.5' : hair ? '0.3' : '0.75'};
    ${gold ? 'kgDark += col * 0.3;' : ''}
    ${white ? 'kgDark = vec3( 1.7, 1.85, 2.1 );' : ''}
    ${iris ? 'kgDark = mix( vec3( 0.004, 0.005, 0.01 ), vec3( 1.9, 2.0, 2.2 ), step( 0.5, vKingIris ) );' : ''}
    col = mix( col, kgDark, uGrave );
  }
  #endif
  // -- MToon: Emission`);
    material.needsUpdate = true;
  }

  set(k: number): void {
    if (k === this.grave.value) return;
    this.grave.value = k;
    for (const { material, colour, mix, to } of this.inks) {
      material.outlineColorFactor.copy(colour).lerp(to, k);
      material.outlineLightingMixFactor = mix * (1 - k);
    }
  }
}
