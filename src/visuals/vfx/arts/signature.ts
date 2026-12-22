import * as THREE from 'three';
import type { VfxKit } from '../kit/VfxKit';
import { rampOf } from './ramp';

/**
 * Signature art layers (#16), built from the pooled kit. Each art reads in
 * four beats: anticipation (sigils, gathering), release (sweeps and beams
 * revealing along their length), impact (domes, rings, cracks, a screen
 * ripple) and dissipation (noise erosion with hard edges). The particle
 * layers in `Vfx.ts` sit on top of these; nothing here allocates per cast.
 */

const TAU = Math.PI * 2;
const _pts: THREE.Vector3[] = Array.from({ length: 48 }, () => new THREE.Vector3());
const _n = new THREE.Vector3();

const VOID = { core: 0xfff0ff, mid: 0xb36bff, edge: 0x4a1fb8 };
const AZURE = { core: 0xf2fbff, mid: 0x8fd8ff, edge: 0x2f6dff };
const EMBER = { core: 0xfff4d0, mid: 0xffb347, edge: 0xc2401f };
const STORM = { core: 0xffffff, mid: 0xa8e2ff, edge: 0x5a7dff };
const MEND = { core: 0xfffbe0, mid: 0xb8f5a0, edge: 0x3fae78 };
const TIDE = { core: 0xf4fdff, mid: 0x5fd2ff, edge: 0x1a64b0 };
const SUN = { core: 0xfff8e4, mid: 0xffd37d, edge: 0xe0782a };

/* ---- melee slashes ------------------------------------------------------ */

/** A crescent sweep in front of the striker; `variant` tilts alternating cuts. */
export function slashArc(kit: VfxKit, at: THREE.Vector3, facing: number, color: number, reach: number, variant = 0): void {
  const r = rampOf(color);
  const tilt = variant % 2 === 0 ? -0.22 : 0.26;
  kit.spawn('arc', {
    x: at.x,
    y: at.y + 0.95,
    z: at.z,
    yaw: facing,
    roll: tilt,
    from: [reach * 0.82, 1, reach * 0.82],
    to: [reach * 1.02, 1, reach * 1.02],
    duration: 0.3,
    reveal: 0.38,
    erode: 0.42,
    core: r.core,
    mid: r.mid,
    edge: r.edge,
    intensity: 2.2,
  });
  // A thin white leading crescent just ahead of the body.
  kit.spawn('arc', {
    x: at.x,
    y: at.y + 0.97,
    z: at.z,
    yaw: facing,
    roll: tilt,
    from: [reach * 0.96, 1, reach * 0.96],
    to: [reach * 1.08, 1, reach * 1.08],
    duration: 0.2,
    reveal: 0.45,
    erode: 0.25,
    core: 0xffffff,
    mid: 0xfff6e0,
    edge: r.core,
    intensity: 2.8,
    opacity: 0.8,
  });
}

/* ---- Hollow Purple ----------------------------------------------------- */

export function purpleRelease(kit: VfxKit, from: THREE.Vector3, to: THREE.Vector3, radius: number): void {
  // Anticipation: a violet sigil at the caster, facing the line of fire.
  _n.subVectors(to, from).normalize();
  kit.spawn('sigil', { x: from.x, y: from.y, z: from.z, normal: _n, from: radius * 1.2, to: radius * 2.4, duration: 0.55, erode: 0.3, ...VOID, intensity: 2.2, spin: 3 });
  // Release: the void tears a wide erasing wake along the path.
  _pts[0].copy(from);
  _pts[1].copy(to);
  kit.ribbon('trail', _pts, 2, { width: radius * 2.2, duration: 1.1, reveal: 0.42, erode: 0.45, ...VOID, intensity: 2.0 });
  kit.ribbon('trail', _pts, 2, { width: radius * 0.7, duration: 0.8, reveal: 0.38, erode: 0.35, core: 0xffffff, mid: 0xf1d8ff, edge: 0xb36bff, intensity: 2.8 });
}

/* ---- Rasengan ---------------------------------------------------------- */

export function orbLaunch(kit: VfxKit, from: THREE.Vector3, to: THREE.Vector3, radius: number, kind: 'rasengan' | 'void'): void {
  _pts[0].copy(from);
  _pts[1].copy(to);
  const c = kind === 'void' ? VOID : AZURE;
  kit.ribbon('trail', _pts, 2, { width: radius * 1.3, duration: 0.7, reveal: 0.55, erode: 0.4, ...c, intensity: 1.8, opacity: 0.85 });
}

/* ---- Zoltraak ---------------------------------------------------------- */

/** The beam itself: a hot core ribbon inside a wide school-coloured halo, along the (curved) path. */
export function zoltraakBeam(
  kit: VfxKit,
  from: THREE.Vector3,
  to: THREE.Vector3,
  color: number,
  width: number,
  curveSide: THREE.Vector3 | null,
  curve: number,
  charged: boolean,
): void {
  const count = 24;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    _pts[i].lerpVectors(from, to, t);
    if (curveSide && curve !== 0) {
      // Quadratic through the offset midpoint: offset peaks 2·curve at t 0.5 (B(t) = 4t(1-t)·mid offset / 2).
      const k = 2 * t * (1 - t) * curve * 2;
      _pts[i].addScaledVector(curveSide, k);
    }
  }
  const r = rampOf(color);
  const dur = charged ? 0.42 : 0.3;
  kit.ribbon('trail', _pts, count, { width: width * 2.4, duration: dur * 1.25, reveal: 0.22, erode: 0.35, taper: false, core: r.core, mid: r.mid, edge: r.edge, intensity: charged ? 2.4 : 1.9 });
  kit.ribbon('trail', _pts, count, { width: width * 0.62, duration: dur, reveal: 0.18, erode: 0.4, taper: false, core: 0xffffff, mid: 0xffffff, edge: r.core, intensity: charged ? 3.2 : 2.6 });
  _n.subVectors(to, from).normalize();
  // Anticipation sigil at the staff, facing the shot; impact ring at the end.
  kit.spawn('sigil', { x: from.x, y: from.y, z: from.z, normal: _n, from: charged ? 1.2 : 0.7, to: charged ? 2.1 : 1.2, duration: 0.42, erode: 0.35, core: r.core, mid: r.mid, edge: r.edge, intensity: 2.2, spin: 4 });
  kit.spawn('ring', { x: to.x, y: to.y, z: to.z, normal: _n, from: 0.2, to: charged ? 3 : 1.6, duration: 0.4, erode: 0.3, core: r.core, mid: r.mid, edge: r.edge, intensity: 2.4 });
  if (charged) kit.distort(to.x, to.y, to.z, 0.5);
}

/* ---- Cleave ------------------------------------------------------------ */

export function cleaveCut(kit: VfxKit, points: readonly THREE.Vector3[], color: number, width: number): void {
  const n = Math.min(points.length, _pts.length);
  if (n < 2) return;
  for (let i = 0; i < n; i++) _pts[i].copy(points[i]);
  const r = rampOf(color);
  // A razor-thin white cut first, then the coloured wake opening behind it.
  kit.ribbon('trail', _pts, n, { width: width * 0.5, duration: 0.5, reveal: 0.16, erode: 0.3, taper: false, core: 0xffffff, mid: 0xffffff, edge: r.core, intensity: 3.2 });
  kit.ribbon('trail', _pts, n, { width: width * 3.2, duration: 1.0, reveal: 0.2, erode: 0.35, taper: false, core: r.core, mid: r.mid, edge: r.edge, intensity: 1.9, opacity: 0.85 });
  const mid = points[Math.floor(n / 2)];
  kit.distort(mid.x, mid.y, mid.z, 0.7);
}

/* ---- Thunder / Honoikazuchi -------------------------------------------- */

export function thunderStrike(kit: VfxKit, from: THREE.Vector3, to: THREE.Vector3, intensity: number): void {
  const big = intensity >= 1.6;
  // The branching bolt itself is drawn by `SpellVfx.spawnLightning` through the kit.
  if (big) {
    // Honoikazuchi: a thunder dragon coiling down around the strike.
    const turns = 2.6;
    const count = 44;
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const a = t * TAU * turns;
      const coil = 2.6 * (1 - t * 0.85);
      _pts[i].lerpVectors(from, to, t);
      _pts[i].x += Math.cos(a) * coil;
      _pts[i].z += Math.sin(a) * coil;
    }
    kit.ribbon('bolt', _pts, count, { width: 1.1, jitter: 0.25, duration: 0.6, reveal: 0.4, ...STORM, intensity: 2.4 * intensity });
    kit.ribbon('trail', _pts, count, { width: 2.6, duration: 0.8, reveal: 0.4, erode: 0.35, ...STORM, intensity: 1.6, opacity: 0.7 });
    kit.distort(to.x, to.y + 1, to.z, 0.9);
  }
}

export function chainArcs(kit: VfxKit, points: readonly THREE.Vector3[], intensity: number): void {
  for (let i = 1; i < points.length; i++) {
    _pts[0].copy(points[i - 1]);
    _pts[1].copy(points[i]);
    const len = _pts[0].distanceTo(_pts[1]);
    kit.ribbon('bolt', _pts, 2, { width: 0.55, jitter: len * 0.08, duration: 0.28, delay: (i - 1) * 0.05, ...STORM, intensity: 2.2 * intensity });
  }
}

export function novaBurst(kit: VfxKit, at: THREE.Vector3, color: number, radius: number): void {
  const r = rampOf(color);
  kit.spawn('sigil', { x: at.x, y: at.y + 0.06, z: at.z, from: radius * 0.8, to: radius * 1.7, duration: 0.7, erode: 0.4, core: r.core, mid: r.mid, edge: r.edge, intensity: 1.8, spin: 2.4 });
  kit.spawn('ring', { x: at.x, y: at.y + 0.1, z: at.z, from: radius * 0.2, to: radius * 1.05, duration: 0.5, erode: 0.35, core: r.core, mid: r.mid, edge: r.edge, intensity: 2 });
  kit.spawn('dome', { x: at.x, y: at.y, z: at.z, from: radius * 0.2, to: radius * 0.75, duration: 0.4, erode: 0.2, core: r.core, mid: r.mid, edge: r.edge, intensity: 1 });
  if (radius >= 5) kit.distort(at.x, at.y + 0.6, at.z, 0.5);
}

export function mendBloom(kit: VfxKit, at: THREE.Vector3): void {
  kit.spawn('sigil', { x: at.x, y: at.y + 0.06, z: at.z, from: 1.6, to: 3.6, duration: 1.3, erode: 0.55, ...MEND, intensity: 2, spin: -1.2 });
  kit.spawn('ring', { x: at.x, y: at.y + 0.1, z: at.z, from: 2.6, to: 0.7, duration: 0.55, erode: 0.5, ease: 'in', ...MEND, intensity: 2.2 });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU;
    kit.spawn('plume', {
      x: at.x + Math.sin(a) * 0.6,
      y: at.y,
      z: at.z + Math.cos(a) * 0.6,
      yaw: a,
      from: [0.6, 0.4, 0.6],
      to: [0.9, 3.2, 0.9],
      duration: 1.1,
      delay: 0.1 + i * 0.08,
      erode: 0.35,
      ...MEND,
      intensity: 1.8,
      rise: 0.6,
    });
  }
}

/** Ground height under an airborne impact: a sphere centred r above the ground sits on it. */
function groundY(at: THREE.Vector3, r: number): number {
  return at.y - Math.min(r, 1.2) + 0.06;
}
