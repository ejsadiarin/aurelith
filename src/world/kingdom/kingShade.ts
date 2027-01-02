import * as THREE from 'three';
import { MToonMaterial, type VRM } from '@pixiv/three-vrm';

/** The cold light along his outline when he turns grave. */
const PALE = new THREE.Color(0.62, 0.76, 1.05);
/** Round the hair, whose strands also hang before the face: there a bright line would cut through it. */
const DIM = new THREE.Color(0.12, 0.16, 0.28);

/** The shadow climbs `col` toward `kgDark`, a pale line at its front. */
const CLIMB = /* glsl */ `    float kgUp = cameraPosition.y - dot( viewMatrix[ 1 ].xyz, vViewPosition );
    float kgSide = cameraPosition.x + cameraPosition.z - dot( viewMatrix[ 0 ].xyz + viewMatrix[ 2 ].xyz, vViewPosition );
    kgUp += 0.05 * sin( kgSide * 17.0 + kgUp * 9.0 ) + 0.03 * sin( kgSide * 41.0 - kgUp * 23.0 );
    float kgIn = 1.0 - smoothstep( uFront - 0.07, uFront, kgUp );
    col = mix( col, kgDark, kgIn );
    col = mix( col, vec3( 0.75, 0.92, 1.25 ), ( 1.0 - smoothstep( 0.0, 0.028, abs( kgUp - uFront ) ) ) * 0.8 );
`;

/**
 * How Darius looks when he means it (#276): the body sinks into shadow, the eyes burn white, a thin cold line runs along the
 * edges. The shadow climbs him from the feet with a pale line at its front (#281). Paint over his own materials alone: no light is
 * added, the heroes' shaders stay as they are. 0 himself … 1 wholly so.
 */
export class KingShade {
  private readonly grave = { value: 0 };
  /** How high in the world the shadow has come (m), and how far the eyes burn. */
  private readonly front = { value: 0 };
  private readonly eyes = { value: 0 };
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
    Object.assign(material.uniforms, { uGrave: this.grave, uFront: this.front, uEyes: this.eyes });
    if (iris) {
      material.vertexShader = material.vertexShader
        .replace('void main() {', 'varying float vKingIris;\nvoid main() {\n  vKingIris = faceIris.w;');
    }
    material.fragmentShader = material.fragmentShader
      .replace('uniform float opacity;', `uniform float opacity;\nuniform float uGrave;\nuniform float uFront;\nuniform float uEyes;${iris ? '\nvarying float vKingIris;' : ''}`)
      .replace('// -- MToon: Emission', `#ifndef OUTLINE
  if ( uGrave > 0.002 ) {
    float kgEdge = 1.0 - max( dot( viewDir, normal ), 0.0 );
    float kgTone = dot( col, vec3( 0.3, 0.59, 0.11 ) );
    // What was bright stays a breath above black: the drawing can still be made out.
    vec3 kgDark = vec3( 0.006, 0.008, 0.018 ) + vec3( 0.03, 0.036, 0.055 ) * kgTone;
    kgDark += vec3( ${PALE.r}, ${PALE.g}, ${PALE.b} ) * smoothstep( ${face ? '0.8, 0.9' : hair ? '0.82, 0.92' : '0.74, 0.84'}, kgEdge ) * ${neck ? '0.0' : face ? '0.5' : hair ? '0.3' : '0.75'};
    ${gold ? 'kgDark += col * 0.3;' : ''}
    ${white ? 'kgDark = mix( kgDark, vec3( 1.7, 1.85, 2.1 ), uEyes );' : ''}
    ${iris ? 'kgDark = mix( vec3( 0.004, 0.005, 0.01 ), vec3( 1.9, 2.0, 2.2 ), step( 0.5, vKingIris ) * uEyes );' : ''}
${CLIMB}  }
  #endif
  // -- MToon: Emission`);
    material.needsUpdate = true;
  }

  /** The same over his armour (#295): steel in the dark keeps its edges and a breath of its gold. */
  steel(material: THREE.MeshStandardMaterial): void {
    const [compile, key] = [material.onBeforeCompile, material.customProgramCacheKey()];
    material.onBeforeCompile = (shader, renderer) => {
      compile.call(material, shader, renderer);
      Object.assign(shader.uniforms, { uGrave: this.grave, uFront: this.front });
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', 'uniform float uGrave;\nuniform float uFront;\nvoid main() {')
        .replace('#include <opaque_fragment>', `if ( uGrave > 0.002 ) {
    vec3 col = outgoingLight;
    float kgEdge = 1.0 - max( dot( normalize( vViewPosition ), normal ), 0.0 );
    vec3 kgDark = vec3( 0.006, 0.008, 0.018 ) + vec3( 0.03, 0.036, 0.055 ) * dot( col, vec3( 0.3, 0.59, 0.11 ) ) + max( col - col.b, 0.0 ) * 0.2;
    kgDark += vec3( ${PALE.r}, ${PALE.g}, ${PALE.b} ) * smoothstep( 0.74, 0.84, kgEdge ) * 0.6;
${CLIMB}    outgoingLight = col;
  }
  #include <opaque_fragment>`);
    };
    material.customProgramCacheKey = () => `${key}-king`;
    material.needsUpdate = true;
  }

  /** `k`: how far it has climbed between `foot` and `head` (world heights, m). */
  set(k: number, eyes: number, foot: number, head: number): void {
    this.front.value = foot - 0.15 + (head - foot + 0.45) * k;
    this.eyes.value = eyes;
    if (k === this.grave.value) return;
    this.grave.value = k;
    // The outlines have no height of their own to go by: they follow late.
    const late = k * k;
    for (const { material, colour, mix, to } of this.inks) {
      material.outlineColorFactor.copy(colour).lerp(to, late);
      material.outlineLightingMixFactor = mix * (1 - late);
    }
  }
}
