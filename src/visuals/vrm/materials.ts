/**
 * MToon tuned for the golden hour (#75). VRM materials arrive lit for a white
 * studio; here the sun is warm and strong (3.0), the fill cool, and the
 * image is ACES-graded. Per material class this sets:
 *
 *  - shading: a crisp terminator, with the face biased toward the light and
 *    its shade a saturated blush, never grey;
 *  - shadows: sampled from a point lifted off the body toward the sun, so
 *    trees, walls and Hollows shade the hero but the coarse valley shadow map
 *    never draws the hero's own blocky shadow across the face;
 *  - outlines: constant width on screen, so they hold at 10 m and don't
 *    swallow the face in a cut-in;
 *  - a warm rim, brightest on the side away from the camera.
 *
 * Material classes come from VRoid's name suffixes (`_SKIN`, `_FACE`, `_EYE`,
 * `_HAIR`, `_CLOTH`), which VRoid Studio still writes.
 */
import * as THREE from 'three';
import { MToonMaterial, type VRM } from '@pixiv/three-vrm';
import { SUN_DIR } from '../../world/palette';

export type VrmMaterialClass = 'skin' | 'overlay' | 'hair' | 'cloth';

export function classify(name: string): VrmMaterialClass {
  if (/HAIR/i.test(name)) return 'hair';
  if (/SKIN/i.test(name)) return 'skin';
  if (/FACE|EYE|MOUTH|BROW|LASH/i.test(name)) return 'overlay';
  return 'cloth';
}

interface Tune {
  toony: number;
  shift: number;
  /** Multiplies the authored shade colour. */
  shade: number;
  /** Outline half-width as a fraction of the screen's half-height. */
  outline: number;
  /** How far the outline sinks behind the surface, m (`sinkOutline`). */
  sink: number;
  rim: number;
}

const TUNE: Record<VrmMaterialClass, Tune> = {
  skin: { toony: 0.86, shift: 0.18, shade: 0xffffff, outline: 0.0022, sink: 0.004, rim: 0.12 },
  overlay: { toony: 0.9, shift: 1, shade: 0xffffff, outline: 0, sink: 0, rim: 0 },
  hair: { toony: 0.9, shift: 0.05, shade: 0xffffff, outline: 0.0024, sink: 0.012, rim: 0.4 },
  cloth: { toony: 0.92, shift: -0.02, shade: 0xffffff, outline: 0.0026, sink: 0.04, rim: 0.6 },
};

const _grey = new THREE.Color();
const RIM = new THREE.Color(0xffd9a0);
const OUTLINE: Record<VrmMaterialClass, THREE.Color> = {
  skin: new THREE.Color(0x7a3526),
  overlay: new THREE.Color(0x3a1a1a),
  hair: new THREE.Color(0x5a2f1c),
  cloth: new THREE.Color(0x1c1020),
};

/** How far toward the sun shadows are sampled, m: clear of the hero's own body and cape. */
const SHADOW_LIFT = 1.1;

const sun = new THREE.Vector3(SUN_DIR.x, SUN_DIR.y, SUN_DIR.z).normalize().multiplyScalar(SHADOW_LIFT);
const f = (n: number): string => n.toFixed(5);
/** Runs after three's own shadow coordinates: re-projects them from the lifted point. */
export const LIFTED_SHADOWS = /* glsl */ `
#include <shadowmap_vertex>
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
  vDirectionalShadowCoord[ 0 ] = directionalShadowMatrix[ 0 ] * ( worldPosition + vec4( ${f(sun.x)}, ${f(sun.y)}, ${f(sun.z)}, 0.0 ) );
#endif
`;

/**
 * Sink an outline hull `metres` behind the surface it wraps, so it draws the
 * silhouette and never shows through a folded coat or between two strands.
 */
export function sinkOutline(material: MToonMaterial, metres: number): void {
  material.vertexShader = material.vertexShader.replace(
    'gl_Position.z += 1E-6 * gl_Position.w;',
    `vec4 sunk = projectionMatrix * vec4( mvPosition.xy, mvPosition.z - ${f(metres)}, 1.0 );
    gl_Position.z = sunk.z / sunk.w * gl_Position.w;`,
  );
}

/** Tune every MToon material in place. Returns them for `update(dt)` and disposal. */
export function tuneMaterials(vrm: VRM): THREE.Material[] {
  const seen = new Set<THREE.Material>();
  vrm.scene.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (seen.has(material)) continue;
      seen.add(material);
      if (!(material instanceof MToonMaterial)) continue;
      const kind = classify(material.name);
      const tune = TUNE[kind];
      material.shadingToonyFactor = tune.toony;
      material.shadingShiftFactor = tune.shift;
      material.shadeColorFactor.multiply(new THREE.Color(tune.shade));
      if (kind === 'hair') {
        // The authored shade is a pink blush: right on skin, but it turned pale hair
        // flat pink against the sun. Keep how dark it is, drop most of the colour.
        const c = material.shadeColorFactor;
        const grey = c.r * 0.3 + c.g * 0.59 + c.b * 0.11;
        c.lerp(_grey.setRGB(grey * 1.04, grey, grey * 0.97), 0.8);
      }
      material.giEqualizationFactor = 0.9;
      material.matcapTexture = null;
      material.parametricRimColorFactor.copy(RIM).multiplyScalar(tune.rim);
      material.parametricRimFresnelPowerFactor = 4.5;
      material.parametricRimLiftFactor = 0;
      material.rimLightingMixFactor = 1;
      // Tinted by the cloth itself, so dark coats keep their depth.
      material.rimMultiplyTexture = material.map;
      if (material.isOutline) {
        material.outlineWidthMode = 'screenCoordinates';
        material.outlineWidthFactor = tune.outline;
        material.outlineColorFactor.copy(OUTLINE[kind]);
        material.outlineLightingMixFactor = 0.6;
        sinkOutline(material, tune.sink);
      }
      material.vertexShader = material.vertexShader.replace('#include <shadowmap_vertex>', LIFTED_SHADOWS);
      for (const map of [material.map, material.shadeMultiplyTexture]) {
        if (map && map.anisotropy < 4) {
          map.anisotropy = 4;
          map.needsUpdate = true;
        }
      }
      material.needsUpdate = true;
    }
  });
  return [...seen];
}

/**
 * Bend a face's normals toward a sphere around the head, so the light falls
 * across it in one clean sweep instead of catching on the nose and sockets.
 */
export function smoothFaceNormals(mesh: THREE.SkinnedMesh, head: THREE.Object3D, amount: number): void {
  const at = mesh.skeleton.bones.indexOf(head as THREE.Bone);
  if (at < 0) return;
  const bind = mesh.skeleton.boneInverses[at].clone().invert();
  const centre = new THREE.Vector3().setFromMatrixPosition(bind);
  const position = mesh.geometry.getAttribute('position');
  const normal = mesh.geometry.getAttribute('normal');
  const out = new Float32Array(position.count * 3);
  const n = new THREE.Vector3();
  const p = new THREE.Vector3();
  // The skull's middle sits a little above the head joint.
  centre.y += 0.06;
  for (let i = 0; i < position.count; i++) {
    n.fromBufferAttribute(normal, i);
    p.fromBufferAttribute(position, i).sub(centre).normalize();
    n.lerp(p, amount).normalize().toArray(out, i * 3);
  }
  mesh.geometry.setAttribute('normal', new THREE.Float32BufferAttribute(out, 3));
}
