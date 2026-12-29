/**
 * Faces that look drawn from every angle (#154). An animator never draws a head
 * as a lens sees it, so the vertex stage bends it for whoever is looking:
 *
 *  - flat: no perspective across the head, so a close-up doesn't swell the nose;
 *  - profile: the near eye, its lids and brow open from front to back, where a
 *    modelled eye shrinks to a sliver, and a lock hanging over it is tucked back;
 *  - the far eye: past three quarters its lashes would stand out before the
 *    bridge of the nose; they sink behind it (characters built from drawings);
 *  - the near eye sits further back in profile, behind the bridge of the nose, and
 *    its white ends in a corner, as measured on the drawings (drawn heroes);
 *  - the iris: painted on a card, it stayed nearly round in profile and seemed
 *    to look at the watcher; there it narrows, a tall whole oval,
 *    little white behind it, so the eyes look where the head does (drawn heroes);
 *  - the open mouth: in profile it was a hole through the face with the sky in
 *    it. It opens about half as far there, and the inside of the mouth comes
 *    forward to fill it, as it is drawn (drawn heroes);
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
  /** How far the lids are closed, 0..1: a closed eye keeps its iris under the lid. */
  uFaceShut: { value: number };
  /** The front of the closed lips: height and depth from the middle of the skull. */
  uFaceLips: { value: THREE.Vector2 };
}

/** From the eye's joint to the middle of the drawn eye, m, on every VRoid head. */
const EYE_SURFACE = new THREE.Vector3(0.018, 0, -0.043);

const PARS = /* glsl */ `
uniform vec3 uFaceMid;
uniform vec3 uFaceIris;
uniform vec3 uFaceView;
uniform float uFaceBend;
uniform float uFaceShut;
uniform vec2 uFaceLips;
#ifdef FACE_FAR
  attribute vec4 faceIris;
#endif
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

  #ifdef FACE_DRAWN
    // p holds the expression already: below the nose take some of it back.
    float beside = smoothstep( 0.72, 1.0, abs( round.x ) ) * smoothstep( 0.45, 0.0, round.y ) * hold;
    float level_ = off.y - uFaceLips.x;
    vec3 put = p - position;
    off -= put * vec3( 0.0, 0.5, 0.5 ) * beside * smoothstep( 0.02, 0.008, position.y - uFaceMid.y - uFaceLips.x );
    #ifdef FACE_FAR
      float inside = smoothstep( 0.018, 0.012, level_ ) * smoothstep( -0.04, -0.034, level_ ) * step( off.z, uFaceLips.y + 0.05 ) * smoothstep( 0.003, 0.007, length( put ) );
      float lipsAt = uFaceLips.y + 0.004 + max( -level_, 0.0 ) * 0.35;
      off.z += min( lipsAt - off.z, 0.0 ) * inside * smoothstep( 0.018, 0.002, abs( off.x ) ) * beside;
    #endif
  #endif

  float side = round.x < 0.0 ? -1.0 : 1.0;
  vec3 eye = off - vec3( side * abs( uFaceIris.x ), uFaceIris.yz );
  vec3 q = eye / vec3( 0.034, 0.036, 0.04 );
  float near = exp( -dot( q, q ) ) * profile;
  #ifdef FACE_DRAWN
    // Drawn, the eye sits well behind the bridge of the nose, and its white ends in a corner.
    off.z += ( eye.z * EYE_OPEN * EYE_LONG + EYE_BACK * smoothstep( 0.003, 0.016, side * off.x ) ) * near;
    float corner = 1.0;
    #ifdef FACE_FAR
      corner -= faceIris.w; // the iris stays a whole oval
    #endif
    off.y -= min( eye.y + 0.002, 0.0 ) * 0.72 * smoothstep( -0.011, 0.000, eye.z ) * smoothstep( -0.034, -0.017, eye.y ) * near * corner;
  #else
    off.z += eye.z * near * EYE_OPEN;
  #endif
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
    float ahead = smoothstep( 0.72, 1.0, abs( round.x ) ) * smoothstep( 0.45, 0.0, round.y ) * step( 0.0, side * off.x ) * hold;
    off += faceIris.xyz * vec3( 1.0, 0.42 + 1.1 * uFaceShut, 1.0 - smoothstep( 0.3, 0.6, uFaceShut ) ) * ahead;
    // Fully closed, the iris goes back into the head (its own move leads forward, the lash's doesn't), or a laugh lifts its rim over the lid.
    off.z += 0.012 * step( faceIris.z, -0.0001 ) * smoothstep( 0.86, 0.97, uFaceShut );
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
 * `open`: how far the near eye opens in profile. `far`: the far eye's lashes sink away past three quarters. `lips`: the open mouth is drawn in profile. `'locks'`: whole strands move, as `measureLocks` found them (hair of few points would smear). */
export function drawFace(material: MToonMaterial, uniforms: FaceUniforms, tuck: number | 'locks' = 0, open = 0.95, far = false, lips = far): void {
  shareFace(material, uniforms);
  material.vertexShader = material.vertexShader
    .replace('#include <common>', `#include <common>\n#define EYE_LONG 0.30\n#define EYE_BACK 0.008\n#define EYE_OPEN ${open.toFixed(2)}\n${far ? '#define FACE_FAR\n' : ''}${lips ? '#define FACE_DRAWN\n' : ''}${tuck === 'locks' ? '#define FACE_LOCKS\n' : tuck > 0 ? `#define FACE_TUCK ${tuck.toFixed(3)}\n` : ''}${PARS}`)
    .replace('#include <skinning_vertex>', 'transformed = drawnFace( transformed );\n#include <skinning_vertex>');
}

/** Point a material that already bends at one body's own uniforms. */
export function shareFace(material: MToonMaterial, uniforms: FaceUniforms): void {
  Object.assign(material.uniforms, uniforms);
}

export function faceUniforms(): FaceUniforms {
  return { uFaceMid: { value: new THREE.Vector3() }, uFaceIris: { value: new THREE.Vector3() }, uFaceView: { value: new THREE.Vector3(0, 0, -100) }, uFaceBend: FACE_BEND, uFaceShut: { value: 0 }, uFaceLips: { value: new THREE.Vector2(-0.068, -0.108) } };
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

/** In profile: how wide the iris stays, how far it moves to the front, how much of the lash before it is drawn in, and how far
 * out and back the lash's outer end goes to close over the white, m. */
const IRIS = { narrow: 0.62, ahead: -0.003, lash: 0.5, out: 0.016, back: 0.005 };

/**
 * For a drawn hero's eyes: how far each point of iris, spark and lash moves
 * in profile, kept as `faceIris`. They share one material: the iris and its spark
 * are the pieces round the eye's middle, the lash is the wide one over them.
 */
export function measureIris(geometry: THREE.BufferGeometry, face: FaceUniforms): void {
  const position = geometry.getAttribute('position');
  const index = geometry.index as THREE.BufferAttribute;
  const parent = new Int32Array(position.count).map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  const places = new Map<string, number>();
  for (let i = 0; i < index.count; i++) {
    const v = index.getX(i);
    const key = `${Math.round(position.getX(v) * 1e4)},${Math.round(position.getY(v) * 1e4)},${Math.round(position.getZ(v) * 1e4)}`;
    const same = places.get(key);
    if (same === undefined) places.set(key, v);
    else parent[find(v)] = find(same);
    parent[find(v)] = find(index.getX(i - (i % 3)));
  }
  const pieces = new Map<number, { box: THREE.Box3; points: number[] }>();
  for (const v of new Set(Array.from(index.array))) {
    const root = find(v);
    const piece = pieces.get(root) ?? { box: new THREE.Box3(), points: [] };
    piece.box.expandByPoint(_point.fromBufferAttribute(position, v));
    piece.points.push(v);
    pieces.set(root, piece);
  }
  const out = new Float32Array(position.count * 4);
  const middle = new THREE.Vector3().copy(face.uFaceMid.value).add(face.uFaceIris.value);
  for (const side of [-1, 1]) {
    const here = [...pieces.values()].filter(({ box }) => {
      const x = ((box.min.x + box.max.x) / 2 - face.uFaceMid.value.x) * side;
      return Math.abs(x - face.uFaceIris.value.x) < 0.015 && box.min.y < middle.y && box.max.y > middle.y;
    });
    const round = here.filter(({ box }) => box.max.x - box.min.x < 0.035);
    if (!round.length) continue;
    const front = Math.min(...round.map(({ box }) => box.min.z));
    const goal = front - IRIS.ahead;
    const level = Math.min(...round.map(({ box }) => (box.min.y + box.max.y) / 2));
    for (const { points } of round) {
      for (const v of points) {
        out[v * 4 + 3] = 1;
        out[v * 4 + 2] = goal + (position.getZ(v) - front) * IRIS.narrow - position.getZ(v);
        out[v * 4 + 1] = -Math.max(position.getY(v) - level, 0);
      }
    }
    for (const { points } of here.filter((piece) => !round.includes(piece))) {
      for (const v of points) {
        const end = THREE.MathUtils.smoothstep((position.getX(v) - face.uFaceMid.value.x) * side - face.uFaceIris.value.x, 0.006, 0.02);
        out[v * 4] = side * end * IRIS.out;
        out[v * 4 + 2] = Math.max(goal - position.getZ(v), 0) * IRIS.lash + end * IRIS.back;
      }
    }
  }
  geometry.setAttribute('faceIris', new THREE.BufferAttribute(out, 4));
}
const _point = new THREE.Vector3();

/** Where the closed lips of a drawn hero meet (the inside of the mouth lies behind them), and how far to the front the skin is there. */
export function measureLips(skin: THREE.BufferGeometry, inside: THREE.BufferGeometry, face: FaceUniforms): void {
  const { uFaceMid: mid, uFaceLips: lips } = face;
  const mouth = inside.getAttribute('position');
  let sum = 0;
  let count = 0;
  for (const i of new Set(Array.from((inside.index as THREE.BufferAttribute).array))) {
    const y = mouth.getY(i) - mid.value.y;
    if (Math.abs(mouth.getX(i) - mid.value.x) > 0.012 || y > -0.04 || y < -0.1 || mouth.getZ(i) - mid.value.z > -0.06) continue;
    sum += y;
    count++;
  }
  if (count) lips.value.x = sum / count;
  const position = skin.getAttribute('position');
  let front = Infinity;
  for (let i = 0; i < position.count; i++) {
    if (Math.abs(position.getX(i) - mid.value.x) > 0.006 || Math.abs(position.getY(i) - mid.value.y - lips.value.x) > 0.008) continue;
    front = Math.min(front, position.getZ(i) - mid.value.z);
  }
  if (front < Infinity) lips.value.y = front;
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
