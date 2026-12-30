import * as THREE from 'three';
import { MToonMaterial } from '@pixiv/three-vrm';
import { MOOD } from '../../world/anime/moods';
import { damp } from '../characters/ProceduralKit';

/**
 * #261: clothes shade the clothes and the body beneath them, in the two steps
 * an animator paints: hair on a bodice, a forearm on a panel, a hem on a leg.
 * The world's shadow map is far too coarse for that (6 cm a texel), and one
 * more light would be part of every shader in the game. So the body draws
 * itself twice into a small depth picture of its own, seen from a high and a
 * low place on the sun's side: hidden from the high one is shade, hidden from
 * both is deep shade.
 */
const SIZE = 1024;
/** Metres the picture covers, round the hips. */
const BOX = 2.6;
const NEAR = 0.1;
const FAR = 6;
/** How high the two places stand, whatever the sun does: a low sun would throw shade sideways instead of below a hem. */
const HIGH = (55 * Math.PI) / 180;
const LOW = (28 * Math.PI) / 180;
/** Only what stands off by about a centimetre casts; garments lie 3 to 4 mm off the skin. */
const BIAS = 0.012;
/** From the eye, m: full until the first, gone at the second. */
const FADE = [12, 18] as const;

export const CLOTH_SHADE_GLSL = /* glsl */ `
#ifndef OUTLINE
uniform highp sampler2DShadow uCsMap;
uniform mat4 uCsHigh;
uniform mat4 uCsLow;
uniform vec3 uCsTo[ 2 ]; // toward the two places
uniform vec4 uCs; // amount, second step, how much darker than the cloth's own shade
float clothCut( mat4 m, vec3 at, float half_ ) {
  vec3 c = ( m * vec4( at, 1.0 ) ).xyz * 0.5 + 0.5;
  if ( any( lessThan( c, vec3( 0.002 ) ) ) || any( greaterThan( c, vec3( 0.998 ) ) ) ) return 0.0;
  c.x = ( c.x + half_ ) * 0.5;
  // Nine soft reads over about a centimetre: the edge comes out as one clean line, not as the cloth's triangles.
  float lit = 0.0;
  for ( int i = -1; i <= 1; i ++ ) for ( int j = -1; j <= 1; j ++ )
    lit += texture( uCsMap, c + vec3( vec2( 0.5, 1.0 ) * vec2( i, j ) * ${(1.5 / SIZE).toFixed(6)}, 0.0 ) );
  return 1.0 - lit / 9.0;
}
#endif
`;

const _at = new THREE.Vector3();
const _sun = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _old = new THREE.Vector4();
const _clear = new THREE.Color();

/**
 * Trunk and legs cast nothing: their own forms are painted already, and their
 * shade on themselves comes out as loose blotches. Hair, arms, panels, capes stay.
 */
const TRUNK = /^(pelvis|spine_\d\d|neck_\d\d|clavicle_[lr]|(thigh|calf|foot|ball)_[lr])$/;

/** The mesh's shape without the triangles the trunk carries; shares every attribute. Null: nothing is left. */
function withoutTrunk(mesh: THREE.SkinnedMesh): THREE.BufferGeometry | null {
  const { index, attributes } = mesh.geometry;
  const { skinIndex, skinWeight } = attributes;
  if (!index || !skinIndex || !skinWeight) return null;
  const trunk = mesh.skeleton.bones.map((bone) => TRUNK.test(bone.name));
  if (!trunk.includes(true)) throw new Error('ClothShade: the trunk\'s bones have other names');
  const share = (v: number): number => {
    let sum = 0;
    for (let k = 0; k < 4; k++) if (trunk[skinIndex.getComponent(v, k)]) sum += skinWeight.getComponent(v, k);
    return sum;
  };
  const kept: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    if (share(a) + share(b) + share(c) < 0.3) kept.push(a, b, c);
  }
  if (!kept.length) return null;
  const shape = new THREE.BufferGeometry();
  for (const name of ['position', 'skinIndex', 'skinWeight']) shape.setAttribute(name, attributes[name]);
  shape.setIndex(kept);
  return shape;
}

export class ClothShade {
  /** Shared by every material that takes the shade. */
  readonly uniforms: Record<string, THREE.IUniform>;
  private readonly target: THREE.WebGLRenderTarget;
  private readonly cameras = [HIGH, LOW].map(() => new THREE.OrthographicCamera(-BOX / 2, BOX / 2, BOX / 2, -BOX / 2, NEAR, FAR));
  private readonly scene = new THREE.Scene();
  private readonly pairs: Array<{ from: THREE.SkinnedMesh; to: THREE.SkinnedMesh }> = [];
  private readonly shapes: THREE.BufferGeometry[] = [];
  private readonly ink = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false });
  /** 0 switches it off (close-ups before and after). */
  amount = 1;
  /** Whether this body has the shade at all. */
  on = true;
  private bearing: number | null = null;
  private stale = true;

  constructor(private readonly hips: THREE.Object3D) {
    const depth = new THREE.DepthTexture(SIZE * 2, SIZE, THREE.UnsignedIntType);
    depth.compareFunction = THREE.LessEqualCompare;
    depth.minFilter = depth.magFilter = THREE.LinearFilter;
    this.target = new THREE.WebGLRenderTarget(SIZE * 2, SIZE, { depthTexture: depth });
    this.uniforms = {
      uCsMap: { value: depth },
      uCsHigh: { value: new THREE.Matrix4() },
      uCsLow: { value: new THREE.Matrix4() },
      uCsTo: { value: [new THREE.Vector3(), new THREE.Vector3()] },
      uCs: { value: new THREE.Vector4(1, 1, 0, 0) },
    };
    this.scene.matrixWorldAutoUpdate = false;
  }

  /** A part of the body that casts. */
  cast(mesh: THREE.SkinnedMesh): void {
    const geometry = withoutTrunk(mesh);
    if (!geometry) return;
    this.shapes.push(geometry);
    const to = new THREE.SkinnedMesh(geometry, this.ink);
    to.bind(mesh.skeleton, mesh.bindMatrix);
    to.frustumCulled = false;
    to.matrixAutoUpdate = to.matrixWorldAutoUpdate = false;
    this.scene.add(to);
    this.pairs.push({ from: mesh, to });
  }

  /** A part that takes the shade. The first one drawn in a frame has the picture made. */
  take(mesh: THREE.Mesh): void {
    const before = mesh.onBeforeRender;
    mesh.onBeforeRender = (renderer, scene, camera, geometry, material, group) => {
      before.call(mesh, renderer, scene, camera, geometry, material, group);
      if (this.stale) this.draw(renderer as THREE.WebGLRenderer, camera);
    };
  }

  /** The body was posed. */
  update(dt: number): void {
    const to = Math.atan2(MOOD[20], MOOD[22]);
    if (this.bearing === null) this.bearing = to;
    const off = Math.atan2(Math.sin(to - this.bearing), Math.cos(to - this.bearing));
    this.bearing += damp(0, off, 3, dt);
    this.stale = true;
  }

  private draw(renderer: THREE.WebGLRenderer, eye: THREE.Camera): void {
    this.stale = false;
    this.hips.getWorldPosition(_at);
    const near = (1 - THREE.MathUtils.smoothstep(_at.distanceTo(_right.setFromMatrixPosition(eye.matrixWorld)), FADE[0], FADE[1])) * (this.on ? this.amount : 0);
    (this.uniforms.uCs.value as THREE.Vector4).x = near;
    if (near <= 0) return;
    const texel = BOX / SIZE;
    for (const [i, camera] of this.cameras.entries()) {
      const high = i === 0 ? HIGH : LOW;
      const bearing = this.bearing ?? 0;
      _sun.set(Math.sin(bearing) * Math.cos(high), Math.sin(high), Math.cos(bearing) * Math.cos(high));
      (this.uniforms.uCsTo.value as THREE.Vector3[])[i].copy(_sun);
      camera.position.copy(_at).addScaledVector(_sun, 3);
      camera.lookAt(_at);
      camera.updateMatrixWorld(true);
      // On whole texels, so no edge crawls while she stands.
      _right.setFromMatrixColumn(camera.matrixWorld, 0);
      _up.setFromMatrixColumn(camera.matrixWorld, 1);
      const x = camera.position.dot(_right);
      const y = camera.position.dot(_up);
      camera.position.addScaledVector(_right, Math.round(x / texel) * texel - x).addScaledVector(_up, Math.round(y / texel) * texel - y);
      camera.updateMatrixWorld(true);
      (this.uniforms[i === 0 ? 'uCsHigh' : 'uCsLow'].value as THREE.Matrix4).multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    }
    for (const { from, to } of this.pairs) {
      to.visible = from.visible;
      to.matrixWorld.copy(from.matrixWorld);
      to.bindMatrixInverse.copy(from.bindMatrixInverse);
    }
    const target = renderer.getRenderTarget();
    const { autoClear } = renderer;
    const shadows = renderer.shadowMap.autoUpdate;
    renderer.getClearColor(_clear);
    const alpha = renderer.getClearAlpha();
    renderer.shadowMap.autoUpdate = false;
    renderer.autoClear = false;
    _old.copy(this.target.viewport);
    renderer.setRenderTarget(this.target);
    renderer.clear(true, true, false);
    for (const [i, camera] of this.cameras.entries()) {
      this.target.viewport.set(i * SIZE, 0, SIZE, SIZE);
      renderer.setRenderTarget(this.target);
      renderer.render(this.scene, camera);
    }
    this.target.viewport.copy(_old);
    renderer.autoClear = autoClear;
    renderer.shadowMap.autoUpdate = shadows;
    renderer.setClearColor(_clear, alpha);
    renderer.setRenderTarget(target);
  }

  dispose(): void {
    this.target.depthTexture?.dispose();
    this.target.dispose();
    this.ink.dispose();
    for (const shape of this.shapes) shape.dispose();
    this.scene.clear();
  }
}

/** Patch a cloth material, or with `much` below 1 a skin, whose shade has no hard edge: shade from what lies over it. */
export function takeClothShade(material: MToonMaterial, shade: ClothShade, much: number): void {
  Object.assign(material.uniforms, shade.uniforms);
  material.fragmentShader = material.fragmentShader
    .replace('uniform float opacity;', `uniform float opacity;\n${CLOTH_SHADE_GLSL}`)
    .replace('// #include <lights_fragment_begin>', `#ifndef OUTLINE
  {
    vec3 csN = normalize( normal * mat3( viewMatrix ) );
    vec3 csAt = cameraPosition - vViewPosition * mat3( viewMatrix );
    if ( uCs.x > 0.01 ) {
      csAt += csN * 0.008 + vec3( M_SUN_DIR.x, 0.6, M_SUN_DIR.z ) * ${BIAS.toFixed(4)};
      // What turns away from the light by itself has its shade from MToon: only what lies in another's way counts here.
      float csOne = smoothstep( ${much < 1 ? '0.0, 1.0' : '0.35, 0.65'}, clothCut( uCsHigh, csAt, 0.0 ) ) * uCs.x * smoothstep( ${much < 1 ? '0.2, 0.75' : '0.1, 0.35'}, dot( csN, uCsTo[ 0 ] ) );
      float csTwo = csOne > 0.0 ? csOne * uCs.y * smoothstep( 0.35, 0.65, clothCut( uCsLow, csAt, 1.0 ) ) * smoothstep( 0.25, 0.55, dot( csN, uCsTo[ 1 ] ) ) : 0.0;
      material.shadeColor *= mix( vec3( 1.0 ), vec3( 0.75, 0.66, 0.70 ), csTwo * ${much.toFixed(2)} );
      material.shadeColor *= mix( vec3( 1.0 ), vec3( 0.62, 0.55, 0.62 ), csOne * uCs.z );
      material.shadingShift -= 2.0 * csOne * ${much.toFixed(2)};
    }
  }
  #endif
  // #include <lights_fragment_begin>`);
}
