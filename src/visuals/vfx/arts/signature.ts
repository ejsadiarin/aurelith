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

export function purpleRelease(kit: VfxKit, from: THREE.Vector3, to: THREE.Vector3, radius: number): void {
  // The wake closes behind the void as a thin violet seam.
  _pts[0].copy(from);
  _pts[1].copy(to);
  kit.ribbon('trail', _pts, 2, { width: radius * 0.22, duration: 1.0, reveal: 0.5, erode: 0.5, ...VOID, intensity: 1.8, opacity: 0.8 });
}

/* ---- Rasengan ---------------------------------------------------------- */

export function orbLaunch(kit: VfxKit, from: THREE.Vector3, to: THREE.Vector3, radius: number, kind: 'rasengan' | 'void'): void {
  _pts[0].copy(from);
  _pts[1].copy(to);
  kit.ribbon('trail', _pts, 2, { width: radius * 0.3, duration: 0.45, reveal: 0.55, erode: 0.4, ...(kind === 'void' ? VOID : AZURE), intensity: 1.4, opacity: 0.6 });
}

/* ---- Zoltraak ---------------------------------------------------------- */

/** The beam itself: a hot core ribbon inside a wide school-coloured halo, along the (curved) path. */
export function zoltraakBeam(
  kit: VfxKit,
  matter: Matter,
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
  kit.ribbon('trail', _pts, count, { width: width * 0.5, duration: dur, reveal: 0.18, erode: 0.4, taper: false, core: 0xffffff, mid: r.core, edge: r.mid, intensity: charged ? 3 : 2.5 });
  zoltraakSheath(matter, _pts, count, width, charged);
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
