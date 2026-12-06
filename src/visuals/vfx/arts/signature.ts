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

export function purpleImpact(kit: VfxKit, at: THREE.Vector3, radius: number): void {
  const r = Math.max(1.5, radius);
  kit.spawn('orb', { x: at.x, y: at.y, z: at.z, from: r * 0.5, to: r * 1.5, duration: 0.65, erode: 0.25, ...VOID, intensity: 1.8 });
  kit.spawn('dome', { x: at.x, y: at.y - r * 0.4, z: at.z, from: r * 0.6, to: r * 2, duration: 0.85, erode: 0.3, ...VOID, intensity: 1.2 });
  kit.spawn('ring', { x: at.x, y: at.y - r * 0.35, z: at.z, from: r * 0.6, to: r * 2.6, duration: 0.7, erode: 0.35, ...VOID, intensity: 2, spin: 2 });
  kit.spawn('crack', { x: at.x, y: groundY(at, r), z: at.z, yaw: Math.random() * TAU, from: r * 3.2, to: r * 3.4, duration: 2.6, erode: 0.2, core: 0xffe8ff, mid: 0xc890ff, edge: 0x6a2cd0, intensity: 2.2 });
  kit.distort(at.x, at.y, at.z, 1);
}

/* ---- Rasengan ---------------------------------------------------------- */

export function rasenganImpact(kit: VfxKit, at: THREE.Vector3, radius: number, charged: boolean): void {
  const r = Math.max(0.8, radius) * (charged ? 1.4 : 1);
  kit.spawn('orb', { x: at.x, y: at.y, z: at.z, from: r * 0.4, to: r * 1.2, duration: 0.45, erode: 0.2, ...AZURE, intensity: 1.6 });
  // The spiral: two counter-rotating rings, flat and tilted.
  kit.spawn('ring', { x: at.x, y: at.y, z: at.z, from: r * 0.5, to: r * 1.9, duration: 0.55, erode: 0.3, ...AZURE, intensity: 2, spin: 9 });
  kit.spawn('ring', { x: at.x, y: at.y, z: at.z, pitch: 1.1, from: r * 0.4, to: r * 1.5, duration: 0.45, erode: 0.3, ...AZURE, intensity: 1.8, spin: -12 });
  kit.spawn('disc', { x: at.x, y: at.y, z: at.z, pitch: Math.PI / 2, from: r * 1, to: r * 2.2, duration: 0.14, erode: 0.1, core: 0xffffff, mid: 0xdff6ff, edge: 0x8fd8ff, intensity: 2 });
  kit.spawn('crack', { x: at.x, y: groundY(at, r), z: at.z, yaw: Math.random() * TAU, from: r * 2.4, to: r * 2.6, duration: 1.8, erode: 0.2, core: 0xeaf8ff, mid: 0x8fd8ff, edge: 0x2f6dff, intensity: 2 });
  kit.distort(at.x, at.y, at.z, charged ? 0.9 : 0.55);
}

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
  kit.spawn('ring', { x: to.x, y: to.y + 0.08, z: to.z, from: 0.4, to: big ? 5.2 : 2.8, duration: 0.5, erode: 0.3, ...STORM, intensity: 2.4 });
  kit.spawn('crack', { x: to.x, y: to.y + 0.04, z: to.z, yaw: Math.random() * TAU, from: big ? 7 : 4, to: big ? 7.6 : 4.3, duration: 2.0, erode: 0.15, core: 0xffffff, mid: 0xbfe9ff, edge: 0x4a7dff, intensity: 2.2 });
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
    kit.spawn('plume', { x: to.x, y: to.y, z: to.z, from: [2.4, 0.2, 2.4], to: [3.2, 9, 3.2], duration: 0.5, erode: 0.2, ...STORM, intensity: 2.4 });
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

/* ---- Tidal forms -------------------------------------------------------- */

/**
 * Each of the eleven forms gets a flowing water ribbon whose shape follows the
 * form: crescents for cuts, a rising helix for the dragon, a whirlpool for
 * the basin, a wall for the rampart.
 */
const TIDAL_SHAPES: readonly ('crescent' | 'wheel' | 'spiral' | 'helix' | 'wall' | 'thrust' | 'whirl')[] = [
  'crescent', // First Form: Water Surface Slash
  'wheel', //    Second Form: Water Wheel (a vertical, forward-rolling circle)
  'thrust', //   Third Form: Flowing Dance (a weaving path)
  'crescent', // Fourth Form: Striking Tide
  'whirl', //    Fifth Form: Blessed Rain After the Drought
  'spiral', //   Sixth Form: Whirlpool
  'thrust', //   Seventh Form: Drop Ripple Thrust
  'wall', //     Eighth Form: Waterfall Basin
  'thrust', //   Ninth Form: Splashing Water Flow, Turbulent
  'helix', //    Tenth Form: Constant Flux (the water dragon)
  'whirl', //    Eleventh Form: Dead Calm
]

export function tidalWater(kit: VfxKit, index: number, at: THREE.Vector3, facing: number, radius: number): void {
  const shape = TIDAL_SHAPES[index % TIDAL_SHAPES.length];
  const fx = Math.sin(facing);
  const fz = Math.cos(facing);
  const sx = fz;
  const sz = -fx;
  let n = 0;
  if (shape === 'crescent') {
    for (let i = 0; i < 28; i++) {
      const t = i / 27;
      const a = facing - 1.3 + t * 2.6;
      _pts[n++].set(at.x + Math.sin(a) * radius * 0.7, at.y + 0.9 + Math.sin(t * Math.PI) * 0.6, at.z + Math.cos(a) * radius * 0.7);
    }
  } else if (shape === 'wheel') {
    // A vertical circle in the facing plane, rolling forward from the feet.
    const rr = Math.min(3.2, radius * 0.4);
    for (let i = 0; i < 40; i++) {
      const t = i / 39;
      const a = -Math.PI / 2 + t * TAU * 1.05;
      const f = 1.2 + rr + Math.cos(a) * rr;
      _pts[n++].set(at.x + fx * f, at.y + rr + 0.2 + Math.sin(a) * rr, at.z + fz * f);
    }
  } else if (shape === 'thrust') {
    for (let i = 0; i < 20; i++) {
      const t = i / 19;
      const wob = Math.sin(t * 9) * 0.35 * (1 - t);
      _pts[n++].set(at.x + fx * radius * t + sx * wob, at.y + 1, at.z + fz * radius * t + sz * wob);
    }
  } else if (shape === 'spiral') {
    for (let i = 0; i < 36; i++) {
      const t = i / 35;
      const a = facing + t * TAU * 1.6;
      const rr = radius * (0.25 + 0.6 * t);
      _pts[n++].set(at.x + Math.sin(a) * rr, at.y + 0.4 + t * 2.2, at.z + Math.cos(a) * rr);
    }
  } else if (shape === 'helix') {
    // The water dragon: a long sinuous body surging forward and up.
    for (let i = 0; i < 44; i++) {
      const t = i / 43;
      const wave = Math.sin(t * 10) * 1.6 * (0.4 + t);
      _pts[n++].set(
        at.x + fx * radius * t + sx * wave,
        at.y + 1.2 + Math.sin(t * Math.PI) * 4.5 + Math.cos(t * 10) * 0.8,
        at.z + fz * radius * t + sz * wave,
      );
    }
  } else if (shape === 'whirl') {
    for (let i = 0; i < 40; i++) {
      const t = i / 39;
      const a = facing + t * TAU * 2;
      const rr = radius * (1 - t * 0.75);
      _pts[n++].set(at.x + Math.sin(a) * rr, at.y + 0.3 + t * 0.6, at.z + Math.cos(a) * rr);
    }
  } else {
    // Wall: a rising line across the front.
    for (let i = 0; i < 24; i++) {
      const t = i / 23;
      const s = (t - 0.5) * radius * 1.4;
      _pts[n++].set(at.x + fx * 2.2 + sx * s, at.y + 0.6 + Math.sin(t * Math.PI) * 1.4, at.z + fz * 2.2 + sz * s);
    }
  }
  const big = shape === 'helix';
  kit.ribbon('water', _pts, n, { width: big ? 3.2 : 1.6, duration: big ? 1.3 : 0.75, reveal: 0.35, erode: 0.4, ...TIDE, intensity: 1.3 });
  kit.ribbon('water', _pts, n, { width: big ? 1.3 : 0.6, duration: big ? 1.1 : 0.6, reveal: 0.32, erode: 0.35, core: 0xffffff, mid: 0xc4f1ff, edge: 0x5fd2ff, intensity: 1.6 });
  kit.spawn('ring', { x: at.x, y: at.y + 0.1, z: at.z, from: 0.8, to: radius * 0.75, duration: 0.55, erode: 0.35, ...TIDE, intensity: 1.5 });
  if (big) kit.distort(at.x + fx * radius * 0.5, at.y + 2, at.z + fz * radius * 0.5, 0.6);
}

/* ---- Starfall ----------------------------------------------------------- */

export function starfallMark(kit: VfxKit, at: THREE.Vector3, radius: number, fall: number): void {
  kit.spawn('sigil', { x: at.x, y: at.y + 0.08, z: at.z, from: radius * 1.6, to: radius * 2.1, duration: fall + 0.2, erode: 0.85, ...EMBER, intensity: 2, spin: 1.2 });
}

export function starfallImpact(kit: VfxKit, at: THREE.Vector3, radius: number): void {
  const r = Math.max(2, radius);
  kit.spawn('disc', { x: at.x, y: at.y + 0.2, z: at.z, from: r * 1.2, to: r * 2.6, duration: 0.16, erode: 0.1, core: 0xffffff, mid: 0xfff1c2, edge: 0xffb347, intensity: 2.2 });
  kit.spawn('dome', { x: at.x, y: at.y, z: at.z, from: r * 0.3, to: r * 1.1, duration: 0.7, erode: 0.25, ...EMBER, intensity: 1.2 });
  kit.spawn('ring', { x: at.x, y: at.y + 0.12, z: at.z, from: r * 0.3, to: r * 1.6, duration: 0.65, erode: 0.35, ...EMBER, intensity: 2.2 });
  kit.spawn('ring', { x: at.x, y: at.y + 0.1, z: at.z, from: r * 0.2, to: r * 1.15, duration: 0.45, delay: 0.08, erode: 0.3, core: 0xffffff, mid: 0xfff1c2, edge: 0xffb347, intensity: 2.2 });
  kit.spawn('crack', { x: at.x, y: at.y + 0.05, z: at.z, yaw: Math.random() * TAU, from: r * 2.6, to: r * 2.8, duration: 3.2, erode: 0.15, ...EMBER, intensity: 2.4 });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + Math.random() * 0.8;
    const d = r * (0.2 + Math.random() * 0.45);
    kit.spawn('plume', {
      x: at.x + Math.sin(a) * d,
      y: at.y,
      z: at.z + Math.cos(a) * d,
      yaw: Math.random() * TAU,
      from: [r * 0.5, 0.2, r * 0.5],
      to: [r * 0.6, r * (1.1 + Math.random() * 0.6), r * 0.6],
      duration: 0.9 + Math.random() * 0.3,
      delay: i * 0.04,
      erode: 0.3,
      ...EMBER,
      intensity: 2.2,
    });
  }
  kit.distort(at.x, at.y + 0.5, at.z, 1);
}

/* ---- Nova, Lance, Mend --------------------------------------------------- */

export function novaBurst(kit: VfxKit, at: THREE.Vector3, color: number, radius: number): void {
  const r = rampOf(color);
  kit.spawn('sigil', { x: at.x, y: at.y + 0.06, z: at.z, from: radius * 0.8, to: radius * 1.7, duration: 0.7, erode: 0.4, core: r.core, mid: r.mid, edge: r.edge, intensity: 1.8, spin: 2.4 });
  kit.spawn('ring', { x: at.x, y: at.y + 0.1, z: at.z, from: radius * 0.2, to: radius * 1.05, duration: 0.5, erode: 0.35, core: r.core, mid: r.mid, edge: r.edge, intensity: 2 });
  kit.spawn('dome', { x: at.x, y: at.y, z: at.z, from: radius * 0.2, to: radius * 0.75, duration: 0.4, erode: 0.2, core: r.core, mid: r.mid, edge: r.edge, intensity: 1 });
  if (radius >= 5) kit.distort(at.x, at.y + 0.6, at.z, 0.5);
}

export function lanceBeam(kit: VfxKit, from: THREE.Vector3, to: THREE.Vector3): void {
  const len = from.distanceTo(to);
  const yaw = Math.atan2(to.x - from.x, to.z - from.z);
  const pitch = -Math.asin(Math.max(-1, Math.min(1, (to.y - from.y) / (len || 1))));
  kit.spawn('beam', { x: from.x, y: from.y, z: from.z, yaw, pitch, from: [0.3, 0.3, len], to: [1.5, 1.5, len], duration: 0.55, erode: 0.35, ...SUN, intensity: 2.6 });
  kit.spawn('beam', { x: from.x, y: from.y, z: from.z, yaw, pitch, from: [0.12, 0.12, len], to: [0.5, 0.5, len], duration: 0.45, erode: 0.4, core: 0xffffff, mid: 0xfff8e4, edge: 0xffd37d, intensity: 3.2 });
  _n.subVectors(to, from).normalize();
  kit.spawn('sigil', { x: from.x, y: from.y, z: from.z, normal: _n, from: 0.8, to: 1.9, duration: 0.5, erode: 0.4, ...SUN, intensity: 2.2, spin: 3 });
  kit.spawn('ring', { x: to.x, y: to.y, z: to.z, normal: _n, from: 0.4, to: 2.6, duration: 0.45, erode: 0.3, ...SUN, intensity: 2.4 });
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
