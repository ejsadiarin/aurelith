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
import { drawFace, type FaceUniforms } from './drawnFace';
import { takeHair } from './hair';
import { showBodyLook, type BodyLook } from './bodyLook';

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

/** Characters built from drawings (`Painted` in the material's name): inked like them, dark and heavier, with deeper shade. */
const INKED: Record<VrmMaterialClass, Tune> = {
  skin: { ...TUNE.skin, shift: 0.1, outline: 0.003, sink: 0.002, rim: 0.05 },
  overlay: TUNE.overlay,
  // Strands are drawn on it: ink goes round the hair as a whole, not between every lock.
  hair: { ...TUNE.hair, shift: -0.05, outline: 0.0028, sink: 0.03, rim: 0.2 },
  cloth: { ...TUNE.cloth, shift: -0.12, outline: 0.003, sink: 0.012, rim: 0.25 },
};
const INK = new THREE.Color(0x2c0f14);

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

const f = (n: number): string => n.toFixed(5);
/** Runs after three's own shadow coordinates: re-projects them from the lifted point. */
export const LIFTED_SHADOWS = /* glsl */ `
#include <shadowmap_vertex>
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
  vDirectionalShadowCoord[ 0 ] = directionalShadowMatrix[ 0 ] * ( worldPosition + vec4( M_SUN_DIR * ${f(SHADOW_LIFT)}, 0.0 ) );
#endif
`;

/** How flushed the hero's cheeks are, 0..1 (#149): `VrmFace` sets it. */
export type Blush = { value: number };

/** #153: how wet the body is: x the height in the world it is wet up to, y how much, 0…1. */
export type Soak = { value: THREE.Vector2 };

/** Wet cloth and hair turn dark and shine; wet skin only shines. */
export function getWet(material: MToonMaterial, kind: Exclude<VrmMaterialClass, 'overlay'>, soak: Soak): void {
  const [dark, shine] = { skin: [0.9, 0.55], hair: [0.66, 0.6], cloth: [0.56, 0.5] }[kind];
  (material.uniforms as Record<string, THREE.IUniform>).uSoak = soak;
  material.fragmentShader = material.fragmentShader
    .replace('uniform float opacity;', 'uniform float opacity;\nuniform vec2 uSoak;')
    .replace('// -- MToon: Emission', `#ifndef OUTLINE
  if ( uSoak.y > 0.004 ) {
    vec3 soakAt = cameraPosition - vViewPosition * mat3( viewMatrix );
    // The edge of the wet creeps in tongues.
    float soakRag = sin( soakAt.x * 23.0 + sin( soakAt.z * 17.0 ) * 1.6 ) * 0.03 + sin( soakAt.z * 41.0 + soakAt.x * 13.0 ) * 0.018;
    float soakHow = smoothstep( 0.05, -0.05, soakAt.y - uSoak.x + soakRag ) * uSoak.y;
    col *= mix( vec3( 1.0 ), vec3( ${f(dark)}, ${f(dark * 1.03)}, ${f(Math.min(1, dark * 1.09))} ), soakHow );
    vec3 soakL = normalize( ( viewMatrix * vec4( M_SUN_DIR, 0.0 ) ).xyz );
    float soakG = pow( max( dot( normal, normalize( soakL + viewDir ) ), 0.0 ), 60.0 );
    float soakE = 1.0 - max( dot( viewDir, normal ), 0.0 );
    col += ( M_SUN * smoothstep( 0.35, 0.6, soakG ) * 0.8 + M_SKY * soakE * soakE * soakE * 0.55 ) * soakHow * ${f(shine)};
  }
  #endif
  // -- MToon: Emission`);
}

/**
 * #149, what an animator adds by hand after the two tones: a hard bright rim
 * on the side of the sun, a band of shine round the crown of the hair, and
 * blush on the cheeks, soft with a few short strokes over it.
 */
function finish(material: MToonMaterial, kind: VrmMaterialClass, blush: Blush, soak: Soak): void {
  // A drawing has its light painted in: only a thread more from the sun, in its own colour (black hair got an olive edge).
  const rim = { skin: 0.3, overlay: 0, hair: 0.42, cloth: 0.3 }[kind] * (/Painted/.test(material.name) ? 0.3 : 1);
  (material.uniforms as Record<string, THREE.IUniform>).uBlush = blush;
  const parts = [`
    vec3 inkL = normalize( ( viewMatrix * vec4( M_SUN_DIR, 0.0 ) ).xyz );
    float inkEdge = 1.0 - max( dot( viewDir, normal ), 0.0 );
    float inkSun = smoothstep( -0.05, 0.3, dot( normal, inkL ) );`];
  if (rim > 0) parts.push(`col += ( ${/Painted/.test(material.name) ? 'diffuseColor.rgb * 1.05' : 'diffuseColor.rgb * 0.7 + 0.3'} ) * M_SUN * smoothstep( 0.66, 0.72, inkEdge ) * inkSun * ${f(rim)};`);
  // Hair painted with its own gloss (assets-src/characters) needs no second one.
  if (kind === 'hair' && !/Painted/.test(material.name)) parts.push(`
    vec3 inkN = normalize( normal * mat3( viewMatrix ) );
    float inkLock = sin( uv.x * 71.0 ) * 0.6 + sin( uv.x * 163.0 + 1.7 ) * 0.4;
    float inkBand = inkN.y - 0.56 - 0.035 * inkLock;
    float inkShine = smoothstep( 0.075, 0.05, abs( inkBand ) ) * ( 0.7 + 0.3 * step( -0.55, inkLock ) );
    inkShine += 0.5 * smoothstep( 0.024, 0.012, abs( inkBand + 0.13 ) );
    col += ( diffuseColor.rgb * 0.75 + vec3( 0.05, 0.055, 0.075 ) ) * ( M_SUN * 0.7 + 0.2 ) * inkShine * 0.62;`);
  if (kind === 'skin') parts.push(`
    if ( uBlush > 0.01 && uv.x < 0.5 && uv.y < 0.667 ) {
      vec2 q = vec2( abs( uv.x * 2.0 - 0.5 ) - 0.148, uv.y * 1.5 - 0.636 );
      float soft = exp( -dot( q / vec2( 0.058, 0.026 ), q / vec2( 0.058, 0.026 ) ) );
      float along = q.x + q.y * 0.35;
      float cell = fract( along * 62.0 ) - 0.5;
      float line = smoothstep( 0.16, 0.06, abs( cell ) ) * smoothstep( 0.036, 0.028, abs( along ) ) * smoothstep( 0.017, 0.011, abs( q.y + 0.004 * sin( floor( along * 62.0 ) * 2.4 ) ) );
      col *= mix( vec3( 1.0 ), vec3( 1.0, 0.6, 0.58 ), clamp( soft * uBlush * 0.85, 0.0, 1.0 ) );
      col *= mix( vec3( 1.0 ), vec3( 0.93, 0.42, 0.4 ), line * smoothstep( 0.3, 0.9, uBlush ) * 0.75 );
    }`);
  if (kind !== 'overlay') getWet(material, kind, soak);
  material.fragmentShader = material.fragmentShader
    .replace('uniform float opacity;', 'uniform float opacity;\nuniform float uBlush;')
    .replace('// -- MToon: Emission', `#ifndef OUTLINE
  {${parts.join('\n')}
  }
  #endif
  // -- MToon: Emission`);
}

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
export function tuneMaterials(vrm: VRM, blush: Blush = { value: 0 }, soak: Soak = { value: new THREE.Vector2(0, 0) }, face?: FaceUniforms, body?: BodyLook): THREE.Material[] {
  const seen = new Set<THREE.Material>();
  vrm.scene.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (seen.has(material)) continue;
      seen.add(material);
      if (!(material instanceof MToonMaterial)) continue;
      const kind = classify(material.name);
      const painted = /Painted/.test(material.name);
      const tune = (painted ? INKED : TUNE)[kind];
      // A body's own skin turns softly from light to shade; a face keeps its one clean edge.
      material.shadingToonyFactor = painted && kind === 'skin' && !/Face/.test(material.name) ? 0.7 : tune.toony;
      material.shadingShiftFactor = tune.shift;
      material.shadeColorFactor.multiply(new THREE.Color(tune.shade));
      if (kind === 'hair' && !painted) {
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
        material.outlineColorFactor.copy(painted ? INK : OUTLINE[kind]);
        material.outlineLightingMixFactor = 0.6;
        sinkOutline(material, tune.sink);
      }
      finish(material, kind, blush, soak);
      // Painted hair keeps its locks where its drawings have them.
      if (face) drawFace(material, face, kind === 'hair' && !painted ? 0.05 : 0, painted ? 0.2 : 0.95, painted && kind === 'overlay', painted);
      takeHair(material);
      // Last, over everything painted before.
      if (body) showBodyLook(material, body);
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
