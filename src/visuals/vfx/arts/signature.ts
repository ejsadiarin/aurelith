import * as THREE from 'three';
import type { VfxKit } from '../kit/VfxKit';
import type { Matter } from '../matter/Matter';
import { zoltraakSheath } from './matterArts';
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

/* ---- Hollow Purple ----------------------------------------------------- */

export function purpleRelease(kit: VfxKit, points: readonly THREE.Vector3[], radius: number, seconds: number): void {
  // The wake closes behind the void as a thin violet seam.
  const n = Math.min(points.length, _pts.length);
  for (let i = 0; i < n; i++) _pts[i].copy(points[i]);
  kit.ribbon('trail', _pts, n, { width: radius * 0.22, duration: seconds * 1.6, reveal: 0.95, erode: 0.95, ...VOID, intensity: 1.8, opacity: 0.8 });
}

/* ---- Rasengan ---------------------------------------------------------- */

export function orbLaunch(kit: VfxKit, from: THREE.Vector3, to: THREE.Vector3, radius: number, kind: 'rasengan' | 'void'): void {
  _pts[0].copy(from);
  _pts[1].copy(to);
  kit.ribbon('trail', _pts, 2, { width: radius * 0.3, duration: 0.45, reveal: 0.55, erode: 0.4, ...(kind === 'void' ? VOID : AZURE), intensity: 1.4, opacity: 0.6 });
}

/* ---- Zoltraak ---------------------------------------------------------- */

/** The beam itself: a hot core ribbon inside a wide school-coloured halo, along `points` (its flight, #96). */
export function zoltraakBeam(kit: VfxKit, matter: Matter, points: readonly THREE.Vector3[], color: number, width: number, charged: boolean): void {
  const count = Math.min(points.length, _pts.length);
  for (let i = 0; i < count; i++) _pts[i].copy(points[i]);
  const r = rampOf(color);
  const dur = charged ? 0.42 : 0.3;
  kit.ribbon('trail', _pts, count, { width: Math.max(0.26, width), duration: dur + 0.08, reveal: 0.18, erode: 0.4, taper: false, core: 0xffffff, mid: r.core, edge: r.mid, intensity: charged ? 3 : 2.5 });
  zoltraakSheath(matter, _pts, count, width, charged);
  // #118: a halo as wide as the shot is dangerous, a circle where it left the hand, rings where it broke through the air.
  kit.ribbon('trail', _pts, count, { width: Math.max(0.7, width * 2.6), duration: dur + 0.25, reveal: 0.16, erode: 0.3, taper: false, core: r.mid, mid: 0x8a4dff, edge: 0x3a12a8, intensity: 1.1, opacity: 0.75 });
  const a = _pts[0];
  _n.subVectors(_pts[Math.min(count - 1, 2)], a).normalize();
  kit.spawn('sigil', { x: a.x + _n.x * 0.7, y: a.y + _n.y * 0.7, z: a.z + _n.z * 0.7, normal: _n, from: charged ? 1.4 : 0.8, to: charged ? 3 : 1.7, duration: charged ? 0.75 : 0.5, erode: 0.35, spin: 3, core: 0xffffff, mid: 0xc9a2ff, edge: 0x5a2fd0, intensity: 1.6 });
  for (let k = 1; k <= (charged ? 5 : 3); k++) {
    const i = Math.min(count - 2, Math.round((k / (charged ? 6 : 4)) * (count - 1)));
    _n.subVectors(_pts[i + 1], _pts[i]).normalize();
    kit.spawn('ring', { x: _pts[i].x, y: _pts[i].y, z: _pts[i].z, normal: _n, from: 0.3, to: charged ? 3.4 : 2, duration: 0.42, delay: k * 0.022, erode: 0.35, core: 0xffffff, mid: 0xc9a2ff, edge: 0x5a2fd0, intensity: 1.5 });
  }
  const to = _pts[count - 1];
  matter.light(a.x, a.y, a.z, 0xb48cff, charged ? 22 : 12, 12, 0.22);
  matter.light(to.x, to.y, to.z, 0xb48cff, charged ? 34 : 18, 16, 0.3);
  if (charged) kit.distort(to.x, to.y, to.z, 0.5);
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
