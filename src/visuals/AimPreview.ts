/**
 * Skill-shot preview decals (#31): a soft painterly area disc, a range ring
 * around the hero, a travel strip (line / dash arrow, with a ghost reach while
 * charging) and an arrow head. Every piece drapes over the surface: vertex
 * heights are re-sampled each frame (#56: terrain *and* formations, ruins and
 * building members) into preallocated buffers (no per-frame allocation). In
 * flight the travel strip lies level at the hero's altitude, where the art
 * actually flies. #62: an art whose flight bends or falls (the Rasengan's
 * throw) hands in its path instead, and the strip
 * follows it: at the path's own heights, or draped. Also hosts the
 * basic-attack range ring.
 */
import * as THREE from 'three';
import { PATH_POINTS } from '../game/aimPath';
import type { AimResult } from '../game/aimShapes';
import { damp } from './characters/ProceduralKit';

export type HeightSampler = (x: number, z: number) => number;

/** #62: a flight path for the travel strip, `PATH_POINTS` xyz points from the hand to the landing. */
export interface AimPath {
  xyz: Float32Array;
  /** Path length (m), for the strip's chevrons. */
  length: number;
  /** How much of it is drawn solid; the rest is the charge's ghost. */
  solid: number;
  /** True: a flight, drawn at its own heights and draped where it runs low. False: a ground line. */
  air: boolean;
  /** Level fire: the whole strip lies on the ground, also under the hand it leaves from. */
  flat?: boolean;
  /** One straight line: drawn at its own heights all the way, never draped. */
  ruled?: boolean;
  /** #96: why it ends there, for the end mark. */
  end: 'point' | 'surface' | 'range';
}

/** Below the first height a flight's strip lies on the surface; above the second it is in the air. */
const DRAPE_BELOW = 1.3;
const AIR_ABOVE = 2.2;

const LIFT = 0.07;
const DISC_RINGS = 7;
const DISC_SEGMENTS = 56;
const RING_SEGMENTS = 160;
/** Rows of the arrow head, base to tip, so it drapes too. */
const HEAD_ROWS = 8;
/** Thickest a drawn edge gets (m). */
const EDGE = 0.17;
/** Half the thickness of the ring of the reach, as a share of its distance: about 14 px across on a 900 px screen, dark edges included. */
const REACH_LINE = 0.0062;
/** One strip row per path point. */
const STRIP_SEGMENTS = PATH_POINTS - 1;
/** The ring of an art's furthest reach: glass, quieter than the shape itself; a little plainer far out. */
const rangeOpacity = (range: number): number => 0.8 + Math.min(0.2, range * 0.008);
/** Ember red for "can't cast now" (cooldown, Focus). Out of range is never red: the shape stays at its range. */
const INVALID = new THREE.Color(0xff5a46);

const VERTEX = /* glsl */ `
  attribute vec2 aShape;
  uniform float uKind;
  varying vec2 vShape;
  varying vec2 vWorld;
  void main() {
    vShape = aShape;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xz;
    vec4 view = viewMatrix * world;
    // The ring of the reach lies far out, where the ground is drawn coarser than it is and grass stands before it:
    // nearer to the eye by a little, along its own line of sight, it is on top of both.
    if (uKind > 3.5) { float d = length(view.xyz); view.xyz *= 1.0 - clamp(d * 0.07, 0.5, 4.0) / d; }
    gl_Position = projectionMatrix * view;
  }
`;

// uKind: 0 area disc · 1 thin ring · 2 travel strip · 3 arrow head · 4 the ring of the reach.
const FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uInvalidColor;
  uniform float uInvalid;
  uniform float uOpacity;
  uniform float uTime;
  uniform float uKind;
  uniform float uSolid;
  uniform float uReach;
  uniform float uHalf;
  uniform float uBody;
  uniform float uJoined;
  varying vec2 vShape;
  varying vec2 vWorld;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  void main() {
    // Brushed grain so the decal reads painted, not vector-flat.
    float grain = 0.78 + 0.22 * noise(vWorld * 1.6 + vec2(uTime * 0.05, 0.0));
    float alpha = 0.0;
    if (uKind < 0.5) {
      float r = vShape.x;
      float rim = smoothstep(0.84, 0.96, r) * (1.0 - smoothstep(0.985, 1.0, r));
      float fill = 0.13 + 0.12 * r * r;
      float pulse = 0.5 + 0.5 * sin(uTime * 3.2 - r * 7.0);
      alpha = fill * grain + rim * (0.82 + 0.12 * pulse);
    } else if (uKind < 1.5) {
      float band = 1.0 - abs(vShape.x * 2.0 - 1.0);
      alpha = smoothstep(0.0, 0.7, band) * 0.55 * grain;
    } else if (uKind > 3.5) {
      // A thin light line one sees through, in a breath of shade: light alone is lost on sunlit grass.
      float off = abs(vShape.x * 2.0 - 1.0);
      float core = 1.0 - smoothstep(0.16, 0.42, off);
      float dark = (1.0 - smoothstep(0.3, 1.0, off)) * 0.26;
      gl_FragColor = vec4(mix(vec3(0.03, 0.03, 0.05), mix(uColor * 1.15, uInvalidColor, uInvalid), core), max(core * 0.58, dark) * uOpacity);
      return;
    } else if (uKind < 2.5) {
      float across = abs(vShape.x);
      float meters = vShape.y * uReach;
      // The edge is a line of its own width, however wide the strip.
      float inward = (1.0 - across) * uHalf;
      float thick = min(uHalf * 0.26, ${EDGE.toFixed(2)});
      float edge = 1.0 - smoothstep(thick * 0.45, thick, inward);
      float fill = 0.15 * grain;
      float chevron = smoothstep(0.82, 1.0, fract(meters * 0.28 - uTime * 0.9 + across * 0.35)) * 0.32 * (1.0 - uJoined);
      // Under an arrow head the body runs right up to it; else it fades out.
      float tip = mix(smoothstep(0.0, 1.2, uReach - meters), 1.0, uJoined) * smoothstep(0.0, 0.5, meters + 0.12);
      alpha = (fill + edge * 0.72 + chevron) * tip;
      if (meters > uSolid + 0.01) {
        // Ghost reach: what a fuller charge would cover.
        float dash = step(0.45, fract(meters * 0.4 - uTime * 0.6));
        alpha = (0.05 + edge * 0.38) * (0.4 + 0.6 * dash);
      }
    } else {
      // One outline with the body: the two slanted sides, and the base where it stands out past the body.
      float across = abs(vShape.x);
      float wide = uHalf * (1.0 - vShape.y);
      float slant = (1.0 - across) * wide * uReach / length(vec2(uReach, uHalf));
      float base = across * wide > uBody ? vShape.y * uReach : 9.0;
      float thick = min(uBody * 0.26, ${EDGE.toFixed(2)});
      alpha = 0.15 * grain + 0.72 * (1.0 - smoothstep(thick * 0.45, thick, min(slant, base)));
    }
    vec3 color = mix(uColor, uInvalidColor, uInvalid);
    gl_FragColor = vec4(color * (0.9 + 0.25 * grain), alpha * uOpacity);
  }
`;

/** Halfway to white: a school's deep colour is lost on sunlit ground. */
const paler = (hex: number): number => ((hex >> 1) & 0x7f7f7f) + 0x808080;

function material(kind: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      uColor: { value: new THREE.Color(0xffd889) },
      uInvalidColor: { value: INVALID.clone() },
      uInvalid: { value: 0 },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
      uKind: { value: kind },
      uSolid: { value: 0 },
      uReach: { value: 1 },
      uHalf: { value: 1 },
      uBody: { value: 0 },
      uJoined: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: kind === 4 ? THREE.NormalBlending : THREE.AdditiveBlending,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
}

/** A mesh whose vertex buffer is rewritten in place every frame. */
interface Piece {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  positions: Float32Array;
  attribute: THREE.BufferAttribute;
}

function piece(vertexCount: number, shape: Float32Array, index: number[], kind: number): Piece {
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(vertexCount * 3);
  const attribute = new THREE.BufferAttribute(positions, 3);
  attribute.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', attribute);
  geometry.setAttribute('aShape', new THREE.BufferAttribute(shape, 2));
  geometry.setIndex(index);
  // Positions move every frame and span up to ~80 m: never cull.
  const mesh = new THREE.Mesh(geometry, material(kind));
  mesh.frustumCulled = false;
  mesh.renderOrder = 13;
  mesh.visible = false;
  return { mesh, positions, attribute };
}

/** Polar grid: centre + DISC_RINGS rings of DISC_SEGMENTS (unit radius in aShape.x). */
function discPiece(): Piece {
  const count = 1 + DISC_RINGS * DISC_SEGMENTS;
  const shape = new Float32Array(count * 2);
  const index: number[] = [];
  for (let r = 0; r < DISC_RINGS; r++) {
    const radius = (r + 1) / DISC_RINGS;
    for (let s = 0; s < DISC_SEGMENTS; s++) {
      const i = 1 + r * DISC_SEGMENTS + s;
      shape[i * 2] = radius;
      shape[i * 2 + 1] = s / DISC_SEGMENTS;
      const next = 1 + r * DISC_SEGMENTS + ((s + 1) % DISC_SEGMENTS);
      if (r === 0) {
        index.push(0, i, next);
      } else {
        const inner = i - DISC_SEGMENTS;
        const innerNext = next - DISC_SEGMENTS;
        index.push(inner, i, next, inner, next, innerNext);
      }
    }
  }
  return piece(count, shape, index, 0);
}

/** Thin band of RING_SEGMENTS quads; aShape.x = 0 inner edge … 1 outer edge. */
function ringPiece(kind = 1): Piece {
  const count = RING_SEGMENTS * 2;
  const shape = new Float32Array(count * 2);
  const index: number[] = [];
  for (let s = 0; s < RING_SEGMENTS; s++) {
    shape[s * 4] = 0;
    shape[s * 4 + 1] = s / RING_SEGMENTS;
    shape[s * 4 + 2] = 1;
    shape[s * 4 + 3] = s / RING_SEGMENTS;
    const a = s * 2;
    const b = ((s + 1) % RING_SEGMENTS) * 2;
    index.push(a, a + 1, b + 1, a, b + 1, b);
  }
  return piece(count, shape, index, kind);
}

/** Strip of STRIP_SEGMENTS quads; aShape = (across −1…1, along 0…1). */
function stripPiece(): Piece {
  const count = (STRIP_SEGMENTS + 1) * 2;
  const shape = new Float32Array(count * 2);
  const index: number[] = [];
  for (let s = 0; s <= STRIP_SEGMENTS; s++) {
    shape[s * 4] = -1;
    shape[s * 4 + 1] = s / STRIP_SEGMENTS;
    shape[s * 4 + 2] = 1;
    shape[s * 4 + 3] = s / STRIP_SEGMENTS;
    if (s < STRIP_SEGMENTS) {
      const a = s * 2;
      index.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
  }
  return piece(count, shape, index, 2);
}

/** Arrow head: rows from the base to the tip; aShape = (across −1…1, along 0…1). */
function headPiece(): Piece {
  const shape = new Float32Array((HEAD_ROWS + 1) * 6);
  const index: number[] = [];
  for (let row = 0; row <= HEAD_ROWS; row++) {
    for (let k = 0; k < 3; k++) {
      shape[(row * 3 + k) * 2] = k - 1;
      shape[(row * 3 + k) * 2 + 1] = row / HEAD_ROWS;
      if (row < HEAD_ROWS && k < 2) {
        const a = row * 3 + k;
        index.push(a, a + 1, a + 4, a, a + 4, a + 3);
      }
    }
  }
  return piece((HEAD_ROWS + 1) * 3, shape, index, 3);
}

export class AimPreview {
  readonly group = new THREE.Group();
  private readonly disc = discPiece();
  private readonly range = ringPiece(4);
  private readonly strip = stripPiece();
  private readonly head = headPiece();
  /** #96: where a flight ends: a landing disc on a surface, a cap facing the eye in the air. */
  private readonly landing = discPiece();
  private readonly cap = ringPiece();
  /** Basic-attack reach ring (own piece so it can show while a skill shot aims). */
  private readonly reach = ringPiece();
  /** The skill-shot pieces (not the reach ring), for fade loops without allocation. */
  private readonly aimPieces: readonly Piece[] = [this.disc, this.range, this.strip, this.head, this.landing, this.cap];
  private opacity = 0;
  private reachOpacity = 0;
  private reachTarget = 0;
  private active = false;
  private disposed = false;

  constructor(private readonly heightAt: HeightSampler) {
    for (const p of [this.disc, this.range, this.strip, this.head, this.landing, this.cap, this.reach]) this.group.add(p.mesh);
  }

  /** Level height for the travel strip and arrow head (flight, #56), or NaN to drape. */
  private lineY = Number.NaN;
  /** #62: the last strip followed a handed-in path. */
  private pathShown = false;
  /** #62: the camera, so a path in the air turns its ribbon toward the eye. */
  private readonly eye = new THREE.Vector3(0, 50, 0);

  /** Where the camera is this frame (a level path's ribbon faces it). */
  setEye(x: number, y: number, z: number): void {
    this.eye.set(x, y, z);
  }

  /**
   * Show the preview for an aim result this frame. `lineY` lays the travel
   * strip level at that height (the hero's altitude in flight) instead of
   * draping it over the ground.
   */
  show(
    aim: AimResult,
    heroX: number,
    heroZ: number,
    color: number,
    invalid: boolean,
    dt: number,
    time: number,
    lineY = Number.NaN,
    path: AimPath | null = null,
  ): void {
    this.lineY = lineY;
    this.pathShown = path !== null && path.air;
    if (this.disposed) return;
    this.active = true;
    this.opacity = damp(this.opacity, 1, 18, dt);
    const invalidMix = invalid ? 1 : 0;
    const flight = path !== null && path.air;
    const showStrip = aim.kind === 'line' || aim.kind === 'arrow';
    const showRange = aim.range > 0;
    let showDisc = aim.radius > 0;
    let showLanding = false;
    let showCap = false;
    let discX = aim.pointX;
    let discZ = aim.pointZ;
    if (flight) {
      const q = path.xyz;
      const e = (PATH_POINTS - 1) * 3;
      const lift = q[e + 1] - this.heightAt(q[e], q[e + 2]);
      // On a surface (or close over it) the end lies on it; in the air it is a cap.
      const down = lift < AIR_ABOVE && lift > -0.6;
      discX = q[e];
      discZ = q[e + 2];
      showDisc = aim.radius > 0 && down;
      showLanding = aim.radius === 0 && down;
      showCap = !down;
      if (showLanding) this.layDisc(this.landing, discX, discZ, Math.min(1.5, Math.max(0.7, aim.halfWidth)));
      if (showCap) this.layCap(q[e], q[e + 1], q[e + 2], aim.radius > 0 ? Math.min(aim.radius, 3) : Math.min(1.5, Math.max(0.6, aim.halfWidth)));
    }
    if (aim.fan > 0) this.layFan(heroX, heroZ, aim);
    else if (showDisc) this.layDisc(this.disc, discX, discZ, aim.radius);
    if (showRange) {
      this.layReach(heroX, heroZ, aim.range);
    }
    const showHead = aim.kind === 'arrow' && !path;
    const strip = this.strip.mesh.material.uniforms;
    strip.uHalf.value = Math.max(0.05, aim.halfWidth);
    strip.uJoined.value = showHead ? 1 : 0;
    if (showStrip && path) {
      this.layPath(path, aim.halfWidth);
      strip.uSolid.value = path.solid;
      strip.uReach.value = Math.max(0.01, path.length);
    } else if (showStrip) {
      // Start a little ahead of the hero so the strip doesn't paint the feet.
      const start = Math.min(0.6, aim.reach * 0.2);
      // The body ends where the head begins: nothing lies over anything.
      const headHalf = aim.halfWidth + 0.55;
      const headLength = showHead ? Math.min(headHalf * 1.35, aim.length * 0.5) : 0;
      const end = Math.max(start + 0.01, aim.reach - headLength);
      this.layStrip(heroX, heroZ, aim.dirX, aim.dirZ, start, end, aim.halfWidth);
      strip.uSolid.value = showHead ? end : aim.length - start;
      strip.uReach.value = Math.max(0.01, end - start);
      if (showHead) this.layHead(heroX + aim.dirX * end, heroZ + aim.dirZ * end, aim.dirX, aim.dirZ, headHalf, headLength, aim.halfWidth);
    }
    this.setVisible(this.disc, showDisc, color, invalidMix, this.opacity * (aim.fan > 0 ? 0.9 : aim.kind === 'arrow' ? 0.75 : 1), time);
    this.setVisible(this.range, showRange, paler(color), invalidMix, this.opacity * rangeOpacity(aim.range), time);
    this.setVisible(this.strip, showStrip, color, invalidMix, this.opacity, time);
    this.setVisible(this.head, showHead, color, invalidMix, this.opacity, time);
    this.setVisible(this.landing, showLanding, color, invalidMix, this.opacity, time);
    this.setVisible(this.cap, showCap, color, invalidMix, this.opacity, time);
  }

  /** No aim this frame: fade out. */
  hide(dt: number): void {
    if (!this.active) return;
    this.opacity = damp(this.opacity, 0, 22, dt);
    for (const p of this.aimPieces) p.mesh.material.uniforms.uOpacity.value = this.opacity * (p === this.range ? 0.8 : 1);
    if (this.opacity < 0.02) {
      this.active = false;
      this.opacity = 0;
      for (const p of this.aimPieces) p.mesh.visible = false;
    }
  }

  /**
   * Basic-attack reach ring around the hero: green-gold when the target is in
   * reach, warm ember when not. `visible` false fades it out.
   */
  updateReach(visible: boolean, heroX: number, heroZ: number, radius: number, inReach: boolean, dt: number, time: number): void {
    if (this.disposed) return;
    this.reachTarget = visible ? 1 : 0;
    this.reachOpacity = damp(this.reachOpacity, this.reachTarget, visible ? 14 : 5, dt);
    if (this.reachOpacity < 0.02 && !visible) {
      this.reach.mesh.visible = false;
      return;
    }
    this.layRing(this.reach, heroX, heroZ, radius - 0.12, radius + 0.12);
    this.setVisible(this.reach, true, inReach ? 0x9fe8a0 : 0xffa35c, 0, this.reachOpacity, time);
  }

  /** Harness (#56): a few disc vertices (outer ring, every 7th) and the strip's first vertex, world xyz. */
  sample(): { disc: Array<[number, number, number]>; strip: [number, number, number] } {
    const disc: Array<[number, number, number]> = [];
    const p = this.disc.positions;
    for (let s = 0; s < DISC_SEGMENTS; s += 7) {
      for (const r of [DISC_RINGS - 1, (DISC_RINGS >> 1)]) {
        const i = (1 + r * DISC_SEGMENTS + s) * 3;
        disc.push([p[i], p[i + 1] - LIFT, p[i + 2]]);
      }
    }
    const q = this.strip.positions;
    return { disc, strip: [q[0], q[1] - LIFT, q[2]] };
  }

  /** Harness (#62): the strip's centreline every `every` rows (world xyz, lift removed), and whether a path drew it. */
  centreline(every = 4): { path: boolean; points: Array<[number, number, number]> } {
    const q = this.strip.positions;
    const points: Array<[number, number, number]> = [];
    for (let s = 0; s <= STRIP_SEGMENTS; s += every) {
      const i = s * 6;
      points.push([(q[i] + q[i + 3]) / 2, (q[i + 1] + q[i + 4]) / 2 - LIFT, (q[i + 2] + q[i + 5]) / 2]);
    }
    return { path: this.pathShown, points };
  }

  get previewVisible(): boolean {
    return this.active && this.opacity > 0.02;
  }

  get reachVisible(): boolean {
    return this.reach.mesh.visible && this.reachOpacity > 0.02;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.group.removeFromParent();
    for (const p of [this.disc, this.range, this.strip, this.head, this.landing, this.cap, this.reach]) {
      p.mesh.geometry.dispose();
      p.mesh.material.dispose();
    }
  }

  private setVisible(p: Piece, visible: boolean, color: number, invalid: number, opacity: number, time: number): void {
    p.mesh.visible = visible;
    if (!visible) return;
    const u = p.mesh.material.uniforms;
    (u.uColor.value as THREE.Color).setHex(color);
    u.uInvalid.value = invalid;
    u.uOpacity.value = opacity;
    u.uTime.value = time;
  }

  private setVertex(pos: Float32Array, index: number, x: number, z: number): void {
    pos[index * 3] = x;
    pos[index * 3 + 1] = (Number.isNaN(this.lineY) ? this.heightAt(x, z) : this.lineY) + LIFT + 0.01;
    pos[index * 3 + 2] = z;
  }

  /** #115: the disc folded into a fan: half its spokes go out, half come back, so it closes on itself. */
  private layFan(cx: number, cz: number, aim: AimResult): void {
    const pos = this.disc.positions;
    const yaw = Math.atan2(aim.dirX, aim.dirZ);
    this.setVertex(pos, 0, cx, cz);
    for (let s = 0; s < DISC_SEGMENTS; s++) {
      const u = Math.abs((s / DISC_SEGMENTS) * 2 - 1);
      const a = yaw + (u * 2 - 1) * aim.fan;
      for (let r = 0; r < DISC_RINGS; r++) {
        const d = (aim.radius * (r + 1)) / DISC_RINGS;
        this.setVertex(pos, 1 + r * DISC_SEGMENTS + s, cx + Math.sin(a) * d, cz + Math.cos(a) * d);
      }
    }
    this.disc.attribute.needsUpdate = true;
  }

  /** A ring in the air, facing the eye: the end of a flight that meets nothing. */
  private layCap(cx: number, cy: number, cz: number, radius: number): void {
    const pos = this.cap.positions;
    let nx = this.eye.x - cx;
    let ny = this.eye.y - cy;
    let nz = this.eye.z - cz;
    const n = Math.hypot(nx, ny, nz) || 1;
    nx /= n;
    ny /= n;
    nz /= n;
    let ux = nz;
    let uz = -nx;
    const u = Math.hypot(ux, uz) || 1;
    ux /= u;
    uz /= u;
    const vx = ny * uz;
    const vy = nz * ux - nx * uz;
    const vz = -ny * ux;
    for (let s = 0; s < RING_SEGMENTS; s++) {
      const a = (s / RING_SEGMENTS) * Math.PI * 2;
      const c = Math.cos(a);
      const d = Math.sin(a);
      for (let k = 0; k < 2; k++) {
        const r = k === 0 ? radius * 0.55 : radius;
        const i = (s * 2 + k) * 3;
        pos[i] = cx + (ux * c + vx * d) * r;
        pos[i + 1] = cy + vy * d * r;
        pos[i + 2] = cz + (uz * c + vz * d) * r;
      }
    }
    this.cap.attribute.needsUpdate = true;
  }

  private layDisc(piece: Piece, cx: number, cz: number, radius: number): void {
    const pos = piece.positions;
    pos[0] = cx;
    pos[1] = this.heightAt(cx, cz) + LIFT;
    pos[2] = cz;
    for (let r = 0; r < DISC_RINGS; r++) {
      const rr = (radius * (r + 1)) / DISC_RINGS;
      for (let s = 0; s < DISC_SEGMENTS; s++) {
        const a = (s / DISC_SEGMENTS) * Math.PI * 2;
        const x = cx + Math.cos(a) * rr;
        const z = cz + Math.sin(a) * rr;
        const i = (1 + r * DISC_SEGMENTS + s) * 3;
        pos[i] = x;
        pos[i + 1] = this.heightAt(x, z) + LIFT;
        pos[i + 2] = z;
      }
    }
    piece.attribute.needsUpdate = true;
  }

  /** The ring of the reach: as thick on the screen far out as up close, however flat the eye looks along the ground. */
  private layReach(cx: number, cz: number, radius: number): void {
    const pos = this.range.positions;
    for (let i = 0; i < RING_SEGMENTS; i++) {
      const a = (i / RING_SEGMENTS) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const dx = cx + c * radius - this.eye.x;
      const dz = cz + s * radius - this.eye.z;
      const flat = Math.hypot(dx, dz) || 1;
      const up = Math.max(1, this.eye.y - this.heightAt(cx + c * radius, cz + s * radius));
      const d = Math.hypot(flat, up);
      // How much of its width the eye sees: all of it from the side, a sliver along the line of sight.
      const along = (dx * c + dz * s) / flat;
      const seen = Math.sqrt(1 - along * along + (along * up / d) ** 2) / d;
      const half = Math.min(3.6, Math.max(0.12, REACH_LINE / seen));
      this.setVertex(pos, i * 2, cx + c * (radius - half), cz + s * (radius - half));
      this.setVertex(pos, i * 2 + 1, cx + c * (radius + half), cz + s * (radius + half));
    }
    this.range.attribute.needsUpdate = true;
  }

  private layRing(p: Piece, cx: number, cz: number, inner: number, outer: number): void {
    const pos = p.positions;
    for (let s = 0; s < RING_SEGMENTS; s++) {
      const a = (s / RING_SEGMENTS) * Math.PI * 2;
      const c = Math.cos(a);
      const n = Math.sin(a);
      for (let k = 0; k < 2; k++) {
        const r = k === 0 ? inner : outer;
        const x = cx + c * r;
        const z = cz + n * r;
        const i = (s * 2 + k) * 3;
        pos[i] = x;
        pos[i + 1] = this.heightAt(x, z) + LIFT;
        pos[i + 2] = z;
      }
    }
    p.attribute.needsUpdate = true;
  }

  private layStrip(hx: number, hz: number, dx: number, dz: number, start: number, end: number, halfWidth: number): void {
    const pos = this.strip.positions;
    const px = -dz;
    const pz = dx;
    for (let s = 0; s <= STRIP_SEGMENTS; s++) {
      const along = start + ((end - start) * s) / STRIP_SEGMENTS;
      const ax = hx + dx * along;
      const az = hz + dz * along;
      for (let k = 0; k < 2; k++) {
        const side = k === 0 ? -halfWidth : halfWidth;
        const x = ax + px * side;
        const z = az + pz * side;
        const i = (s * 2 + k) * 3;
        pos[i] = x;
        pos[i + 1] = (Number.isNaN(this.lineY) ? this.heightAt(x, z) : this.lineY) + LIFT;
        pos[i + 2] = z;
      }
    }
    this.strip.attribute.needsUpdate = true;
  }

  /** The strip along a given path: rows across the local ground-plane tangent. */
  private layPath(path: AimPath, halfWidth: number): void {
    const pos = this.strip.positions;
    const q = path.xyz;
    const last = PATH_POINTS - 1;
    for (let s = 0; s <= STRIP_SEGMENTS; s++) {
      const a = Math.max(0, s - 1) * 3;
      const b = Math.min(last, s + 1) * 3;
      const cx = q[s * 3];
      const cy = q[s * 3 + 1];
      const cz = q[s * 3 + 2];
      // How much this row is in the air (0 lies on the surface).
      const clear = path.air && !path.flat ? cy - this.heightAt(cx, cz) : 0;
      const air = path.ruled ? 1 : Math.min(1, Math.max(0, (clear - DRAPE_BELOW) / (AIR_ABOVE - DRAPE_BELOW)));
      const tx = q[b] - q[a];
      const ty = q[b + 1] - q[a + 1];
      const tz = q[b + 2] - q[a + 2];
      // Across: flat on the ground; in the air square to the path and the eye,
      // so the ribbon shows its full width to the camera.
      let gx = -tz;
      let gz = tx;
      const gl = Math.hypot(gx, gz) || 1;
      gx /= gl;
      gz /= gl;
      const ex = this.eye.x - cx;
      const ey = this.eye.y - cy;
      const ez = this.eye.z - cz;
      let fx = ty * ez - tz * ey;
      let fy = tz * ex - tx * ez;
      let fz = tx * ey - ty * ex;
      const fl = Math.hypot(fx, fy, fz) || 1;
      fx /= fl;
      fy /= fl;
      fz /= fl;
      // Both across vectors point to the same side, so the blend never pinches.
      if (fx * gx + fz * gz < 0) {
        fx = -fx;
        fy = -fy;
        fz = -fz;
      }
      for (let k = 0; k < 2; k++) {
        const side = k === 0 ? -halfWidth : halfWidth;
        // A wide flight narrows in the air, so it doesn't fill the sky.
        const w = side * (1 - air * 0.4);
        const x = cx + (gx + (fx - gx) * air) * w;
        const z = cz + (gz + (fz - gz) * air) * w;
        const floor = this.heightAt(x, z);
        const i = (s * 2 + k) * 3;
        pos[i] = x;
        pos[i + 1] = floor + (cy + fy * w * air - floor) * air + LIFT;
        pos[i + 2] = z;
      }
    }
    this.strip.attribute.needsUpdate = true;
  }

  private layHead(bx: number, bz: number, dx: number, dz: number, halfWidth: number, length: number, body: number): void {
    const pos = this.head.positions;
    for (let row = 0; row <= HEAD_ROWS; row++) {
      const along = row / HEAD_ROWS;
      const half = halfWidth * (1 - along);
      const x = bx + dx * length * along;
      const z = bz + dz * length * along;
      for (let k = 0; k < 3; k++) this.setVertex(pos, row * 3 + k, x - dz * half * (k - 1), z + dx * half * (k - 1));
    }
    this.head.attribute.needsUpdate = true;
    const u = this.head.mesh.material.uniforms;
    u.uHalf.value = halfWidth;
    u.uReach.value = Math.max(0.01, length);
    u.uBody.value = body;
  }
}
