/**
 * Faces that look drawn from every angle (#154). An animator never draws a head
 * as a lens sees it, so the vertex stage bends it for whoever is looking:
 *
 *  - flat: no perspective across the head, so a close-up doesn't swell the nose;
 *  - profile: the near eye, its lids and brow open from front to back, where a
 *    modelled eye shrinks to a sliver, and a lock hanging over it is tucked back;
 *  - the far eye: past three quarters its lashes would stand out before the
 *    bridge of the nose; they sink behind it (characters built from drawings);
 *  - from above: the face tips up a little out of its fringe.
 *
 * It works in the bind pose, before the skin moves: the watcher is brought into
 * the head's own space instead, so skin, eyes, hair and outlines take one bend
 * and nothing tears. VRM 0 bodies face −Z there. The field is smooth in place
 * and in angle: nothing pops as the camera turns round a face.
 */
import * as THREE from 'three';
import type { MToonMaterial } from '@pixiv/three-vrm';

/** How much of the bend is applied, 0..1, for everybody at once: the debug switch. */
export const FACE_BEND = { value: 1 };

export interface FaceUniforms {
  /** The middle of the skull. */
  uFaceMid: { value: THREE.Vector3 };
  /** The left eye's surface; the right is its mirror. */
  uFaceIris: { value: THREE.Vector3 };
  /** Whoever is looking. */
  uFaceView: { value: THREE.Vector3 };
  uFaceBend: { value: number };
}

/** From the eye's joint to the middle of the drawn eye, m, on every VRoid head. */
const EYE_SURFACE = new THREE.Vector3(0.018, 0, -0.043);

const PARS = /* glsl */ `
uniform vec3 uFaceMid;
uniform vec3 uFaceIris;
uniform vec3 uFaceView;
uniform float uFaceBend;
#ifdef FACE_LOCKS
  attribute float faceLock;
#endif
vec3 drawnFace( vec3 p ) {
  vec3 off = p - uFaceMid;
  float hold = uFaceBend * smoothstep( -0.165, -0.1, off.y ) * ( 1.0 - smoothstep( 0.17, 0.3, length( off ) ) );
  if ( hold <= 0.0 ) return p;
  vec3 toView = uFaceView - uFaceMid;
  float far = max( length( toView ), 0.2 );
  vec3 dir = toView / far;
  vec2 round = dir.xz / max( length( dir.xz ), 0.05 );
  float profile = smoothstep( 0.6, 0.97, abs( round.x ) ) * smoothstep( 0.45, 0.0, round.y ) * hold;
  float above = smoothstep( 0.25, 0.8, dir.y ) * smoothstep( 0.3, -0.4, round.y ) * hold;

  float side = round.x < 0.0 ? -1.0 : 1.0;
  vec3 eye = off - vec3( side * abs( uFaceIris.x ), uFaceIris.yz );
  vec3 q = eye / vec3( 0.034, 0.036, 0.04 );
  float near = exp( -dot( q, q ) ) * profile;
  off.z += eye.z * near * EYE_OPEN;
  off.y += eye.y * near * 0.16;

  #ifdef FACE_LOCKS
    float level = ( eye.y + 0.015 ) / 0.065;
    off.z += faceLock * smoothstep( 0.0, 0.03, side * off.x ) * exp( -level * level ) * profile;
  #endif
  #ifdef FACE_TUCK
    float tuck = smoothstep( FACE_TUCK, FACE_TUCK + 0.018, side * off.x ) * smoothstep( -0.035, -0.01, eye.z ) * smoothstep( 0.15, 0.03, eye.z );
    float low = ( eye.y + 0.02 ) / 0.06;
    off.z += 0.044 * tuck * exp( -low * low ) * profile;
  #endif

  #ifdef FACE_FAR
    off.z += 0.03 * smoothstep( 0.74, 0.86, abs( round.x ) ) * smoothstep( 0.0, 0.012, -side * off.x ) * hold;
  #endif

  off.y -= off.z * above * 0.3;

  // Along the line of sight a point only changes size: put back what the lens took.
  float depth = dot( off, dir );
  vec3 across = off - dir * depth;
  off = dir * depth + across * mix( 1.0, ( far - depth ) / far, hold );
  return uFaceMid + off;
}
`;

/** Give a material the bend. Its outline must have it too. `tuck`: side locks further out than this (m) are tucked off the near eye;
 * `open`: how far the near eye opens in profile. `far`: the far eye's lashes sink away past three quarters. `'locks'`: whole strands move, as `measureLocks` found them (hair of few points would smear). */
export function drawFace(material: MToonMaterial, uniforms: FaceUniforms, tuck: number | 'locks' = 0, open = 0.95, far = false): void {
  shareFace(material, uniforms);
  material.vertexShader = material.vertexShader
    .replace('#include <common>', `#include <common>\n#define EYE_OPEN ${open.toFixed(2)}\n${far ? '#define FACE_FAR\n' : ''}${tuck === 'locks' ? '#define FACE_LOCKS\n' : tuck > 0 ? `#define FACE_TUCK ${tuck.toFixed(3)}\n` : ''}${PARS}`)
    .replace('#include <skinning_vertex>', 'transformed = drawnFace( transformed );\n#include <skinning_vertex>');
}

/** Point a material that already bends at one body's own uniforms. */
export function shareFace(material: MToonMaterial, uniforms: FaceUniforms): void {
  Object.assign(material.uniforms, uniforms);
}

export function faceUniforms(): FaceUniforms {
  return { uFaceMid: { value: new THREE.Vector3() }, uFaceIris: { value: new THREE.Vector3() }, uFaceView: { value: new THREE.Vector3(0, 0, -100) }, uFaceBend: FACE_BEND };
}

const _bone = new THREE.Matrix4();

/** One body's head, told each time it is drawn who is looking. */
export class DrawnFace {
  private readonly inverse = new THREE.Matrix4();

  private constructor(private readonly head: THREE.Object3D, inverse: THREE.Matrix4, readonly uniforms: FaceUniforms) {
    this.inverse.copy(inverse);
  }

  /** Null for a body without a head or eyes: it keeps its shape. */
  static of(mesh: THREE.SkinnedMesh, uniforms: FaceUniforms = faceUniforms()): DrawnFace | null {
    const at = mesh.skeleton.bones.findIndex((bone) => bone.name === 'Head');
    if (at < 0) return null;
    const head = mesh.skeleton.bones[at];
    const eye = head.children.find((child) => /FaceEye|^eye/i.test(child.name));
    if (!eye) return null;
    const bind = _bone.copy(mesh.skeleton.boneInverses[at]).invert();
    uniforms.uFaceMid.value.setFromMatrixPosition(bind);
    uniforms.uFaceMid.value.y += eye.position.y;
    uniforms.uFaceIris.value.set(Math.abs(eye.position.x) + EYE_SURFACE.x, 0, eye.position.z + EYE_SURFACE.z);
    return new DrawnFace(head, mesh.skeleton.boneInverses[at], uniforms);
  }

  watch(camera: THREE.Camera): void {
    // The bones' world matrices are this frame's by the time anything is drawn.
    _bone.multiplyMatrices(this.head.matrixWorld, this.inverse).invert();
    this.uniforms.uFaceView.value.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(_bone);
  }
}

/** How far behind the middle of the eye a strand must start to leave it clear in profile, m. */
const CLEAR = 0.03;

/**
 * For each strand of hair hanging beside an eye, how far back it must go to
 * clear it: one length for the whole strand, kept as `faceLock`. `isHair` says
 * which vertices are hair.
 */
export function measureLocks(geometry: THREE.BufferGeometry, face: FaceUniforms, isHair: (vertex: number) => boolean): void {
  const position = geometry.getAttribute('position');
  const index = geometry.index as THREE.BufferAttribute;
  const out = new Float32Array(position.count);
  // Strands: triangles joined by shared places (a seam splits a vertex, not the strand).
  const parent = new Int32Array(position.count).map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  const places = new Map<string, number>();
  for (let i = 0; i < index.count; i += 3) {
    if (!isHair(index.getX(i))) continue;
    for (let k = 0; k < 3; k++) {
      const v = index.getX(i + k);
      const key = `${Math.round(position.getX(v) * 1e4)},${Math.round(position.getY(v) * 1e4)},${Math.round(position.getZ(v) * 1e4)}`;
      const same = places.get(key);
      if (same === undefined) places.set(key, v);
      else parent[find(v)] = find(same);
      parent[find(v)] = find(index.getX(i));
    }
  }
  const mid = face.uFaceMid.value;
  const iris = face.uFaceIris.value;
  interface Strand { front: number; sum: number; count: number; out: number }
  const strands = new Map<number, Strand>();
  // Where triangles cross eye height: long ones have no vertex there.
  for (let i = 0; i < index.count; i += 3) {
    if (!isHair(index.getX(i))) continue;
    for (let k = 0; k < 3; k++) {
      const a = index.getX(i + k);
      const b = index.getX(i + ((k + 1) % 3));
      for (let t = 0; t <= 1; t += 0.25) {
        const at = (get: (v: number) => number): number => get(a) + (get(b) - get(a)) * t;
        if (Math.abs(at((v) => position.getY(v)) - mid.y - iris.y) > 0.022) continue;
        const z = at((v) => position.getZ(v)) - mid.z - iris.z;
        const root = find(a);
        const strand = strands.get(root) ?? { front: 9, sum: 0, count: 0, out: 0 };
        strand.front = Math.min(strand.front, z);
        strand.sum += z;
        strand.out += Math.abs(at((v) => position.getX(v)) - mid.x);
        strand.count++;
        strands.set(root, strand);
      }
    }
  }
  for (const [root, { front, sum, count, out: x }] of strands) {
    // The fringe before the eye, and what lies against the brow, stay.
    if (sum / count < -0.02 || x / count < 0.04) continue;
    const back = THREE.MathUtils.clamp(CLEAR - front, 0, 0.075);
    if (back > 0) for (let v = 0; v < out.length; v++) if (find(v) === root) out[v] = back;
  }
  geometry.setAttribute('faceLock', new THREE.BufferAttribute(out, 1));
}

/** Thin hair shows the skull between its strands: from here up (m over the eyes) and back it takes the hair's colour. */
const SCALP = { up: 0.07, behind: 0.035 };

/** Paint the skull under the hair with the hair's own spot on the sheet. Bodies without hair keep their skin. */
export function paintScalp(geometry: THREE.BufferGeometry, face: FaceUniforms, isHair: (vertex: number) => boolean): void {
  const position = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  const mid = face.uFaceMid.value;
  const iris = face.uFaceIris.value;
  let crown = -1;
  for (let i = 0; i < position.count; i++) if (isHair(i) && (crown < 0 || position.getY(i) > position.getY(crown))) crown = i;
  if (crown < 0) return;
  const u = uv.getX(crown);
  const v = uv.getY(crown);
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i) - mid.y;
    if (isHair(i) || y < SCALP.up || y > 0.2 || Math.abs(position.getX(i) - mid.x) > 0.1) continue;
    const z = position.getZ(i) - mid.z;
    if (z > iris.z + SCALP.behind && z < 0.12) uv.setXY(i, u, v);
  }
}
