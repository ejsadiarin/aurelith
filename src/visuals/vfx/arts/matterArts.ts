import * as THREE from 'three';
import type { VfxKit } from '../kit/VfxKit';
import type { Matter } from '../matter/Matter';

/**
 * The arts, rebuilt from matter (#78). Each keeps the timing and reach the
 * rules expect and follows the art bible's Direction 2: a body with volume,
 * three scales, contact with the ground, a trace that fades. The pooled glow
 * kit only adds the hottest core here and there.
 */
const TAU = Math.PI * 2;
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
const _pts = Array.from({ length: 64 }, () => new THREE.Vector3());
const _d = new THREE.Vector3();

const HOT = { core: 0xfffbea, mid: 0xffc766, edge: 0xff6a1e };

/* ---- solar -------------------------------------------------------------- */

/** Starfall lands: a fireball in a ring of thrown dust, burning ground, embers. */
export function starfallLand(m: Matter, kit: VfxKit, x: number, y: number, z: number, radius: number): void {
  const r = Math.max(1.4, radius * 0.62);
  m.fireBurst(x, y, z, r);
  m.groundFire(x, y, z, r * 0.85, 3.4);
  kit.distort(x, y + 0.5, z, 1);
}

/** Solar Lance: a hard white-gold core inside a sheath of flame torn along by it, and a burning scar. */
/** Where a polyline is `d` metres along; `_d` gets its direction there. */
function alongLine(points: readonly THREE.Vector3[], d: number, out: THREE.Vector3): THREE.Vector3 {
  let left = d;
  for (let i = 1; i < points.length; i++) {
    const step = points[i].distanceTo(points[i - 1]);
    if (left <= step || i === points.length - 1) {
      _d.subVectors(points[i], points[i - 1]).divideScalar(step || 1);
      return out.copy(points[i - 1]).addScaledVector(_d, Math.min(left, step));
    }
    left -= step;
  }
  return out.copy(points[0]);
}

function lineLength(points: readonly THREE.Vector3[]): number {
  let len = 0;
  for (let i = 1; i < points.length; i++) len += points[i].distanceTo(points[i - 1]);
  return len || 1;
}

const _at = new THREE.Vector3();

/** The Solar Lance along its flight (#96: the polyline the preview showed). */
export function solarLance(m: Matter, kit: VfxKit, points: readonly THREE.Vector3[]): void {
  const len = lineLength(points);
  const from = points[0];
  const to = points[points.length - 1];
  let done = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    _d.subVectors(points[i], a);
    const seg = _d.length();
    if (seg < 0.05) continue;
    _d.divideScalar(seg);
    const w0 = 0.34 - 0.24 * (done / len);
    const w1 = 0.34 - 0.24 * ((done + seg) / len);
    kit.spawn('beam', { x: a.x, y: a.y, z: a.z, yaw: Math.atan2(_d.x, _d.z), pitch: -Math.asin(_d.y), from: [w0, w0, seg], to: [w1 * 0.4, w1 * 0.4, seg], duration: 0.34, erode: 0.45, ...HOT, intensity: 3 });
    done += seg;
  }
  const n = Math.min(26, Math.round(len * 1.3));
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n;
    alongLine(points, len * u, _at);
    m.volumes.spawn({
      sheet: 'jet', x: _at.x, y: _at.y, z: _at.z, vx: _d.x * 6, vy: _d.y * 6 + 0.5, vz: _d.z * 6, drag: 3, align: 'along', ax: _d.x, ay: _d.y, az: _d.z,
      size: rnd(1.9, 2.6), grow: rnd(3, 4.2), aspect: 0.5, life: rnd(0.3, 0.52), delay: u * 0.05, fadeOut: 0.6, ramp: 'sun', smoke: 0x4a3a30, fps: 60, glow: 1.2,
    });
  }
  m.fireBurst(to.x, to.y, to.z, 1.15, 'sun');
  m.light((from.x + to.x) / 2, (from.y + to.y) / 2 + 0.5, (from.z + to.z) / 2, 0xffb060, 16, len * 0.9 + 6, 0.4);
  // It rakes the ground over its last stretch, where it runs or lands there.
  const back = Math.min(len * 0.6, 6 + Math.max(0, from.y - to.y));
  alongLine(points, len - back, _at);
  m.ground.line('char', _at.x, _at.z, to.x, to.z, 0.9);
  m.ground.line('heat', _at.x, _at.z, to.x, to.z, 0.65);
}

/** One beat of the Solar Cannon's three-second torrent (call about every 0.045 s). */
export function cannonTorrent(m: Matter, kit: VfxKit, points: readonly THREE.Vector3[], ratio: number, touching: boolean): void {
  const len = lineLength(points);
  const hit = points[points.length - 1];
  const w = 0.55 + ratio * 0.75;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    _d.subVectors(points[i], a);
    const seg = _d.length();
    if (seg < 0.05) continue;
    _d.divideScalar(seg);
    kit.spawn('beam', { x: a.x, y: a.y, z: a.z, yaw: Math.atan2(_d.x, _d.z), pitch: -Math.asin(_d.y), from: [w * 0.62, w * 0.62, seg], to: [w * 0.5, w * 0.5, seg], duration: 0.1, erode: 0.55, ...HOT, intensity: 2.6 });
  }
  const n = 3 + Math.round(len / 9);
  for (let i = 0; i < n; i++) {
    const u = Math.random();
    const s = w * (1 + u * 1.3);
    alongLine(points, len * u, _at);
    m.volumes.spawn({
      sheet: 'jet', x: _at.x, y: _at.y, z: _at.z, vx: _d.x * 22, vy: _d.y * 22, vz: _d.z * 22, drag: 2.4, align: 'along', ax: _d.x, ay: _d.y, az: _d.z,
      size: s * 3, grow: s * 5, aspect: 0.52, life: rnd(0.2, 0.34), fadeOut: 0.5, ramp: 'sun', smoke: 0x4a3a30, fps: 80, glow: 1.15,
    });
  }
  alongLine(points, len, _at);
  if (Math.random() < 0.55) {
    const a = Math.random() * TAU;
    m.volumes.spawn({
      sheet: 'burst', x: hit.x, y: hit.y + 0.3, z: hit.z, vx: Math.cos(a) * 4 * w - _d.x * 2, vz: Math.sin(a) * 4 * w - _d.z * 2, vy: rnd(2, 5), drag: 2.2, size: w * 1.7, grow: w * rnd(3.4, 5), life: rnd(0.6, 1), from: 0.17, ramp: 'sun', smoke: 0x3a302a,
    });
  }
  m.light(hit.x, hit.y + 1, hit.z, 0xffa850, 16 + ratio * 14, 16 + ratio * 10, 0.22);
  if (!touching) return;
  m.ground.stamp('char', hit.x, hit.z, 2.2 + ratio);
  m.ground.stamp('heat', hit.x, hit.z, 1.5 + ratio * 0.7);
}

/** Dawnbringer lands: a small sun breaking on the ground. */
export function dawnbringerLand(m: Matter, kit: VfxKit, x: number, y: number, z: number, blast: number): void {
  m.fireBurst(x, y, z, blast * 0.52, 'sun');
  // A second storey of fire climbs out of the first …
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + rnd(-0.2, 0.2);
    m.volumes.spawn({
      sheet: 'burst', x: x + Math.cos(a) * blast * 0.18, y: y + blast * 0.35, z: z + Math.sin(a) * blast * 0.18, vx: Math.cos(a) * blast * 0.75, vz: Math.sin(a) * blast * 0.75, vy: blast * rnd(0.55, 1.05), drag: 1.5,
      size: blast * 0.42, grow: blast * rnd(0.95, 1.35), life: rnd(1.3, 1.9), delay: 0.08 + rnd(0, 0.1), snap: 1.8, from: 0.16, ramp: 'sun', smoke: 0x3c312b,
    });
  }
  // … a wall of dust runs out, and the bowl keeps burning.
  m.dustRing(x, y, z, Math.min(blast, 12) * 0.85, 0xb89a6c, 16, 1.5);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + 0.4;
    m.groundFire(x + Math.cos(a) * blast * 0.45, y, z + Math.sin(a) * blast * 0.45, blast * 0.2, rnd(3.5, 5.5), 7, 'sun');
  }
  m.ground.stamp('char', x, z, blast * 1.05);
  m.ground.stamp('heat', x, z, blast * 0.8);
  m.light(x, y + blast * 0.5, z, 0xffb866, 95, blast * 4, 1.3);
  kit.distort(x, y + 1, z, 1);
}

/* ---- any blow ------------------------------------------------------------ */

/** A blow landing: a small burst of its element, or kicked dust. */
export function strikeBurst(m: Matter, x: number, y: number, z: number, s: number, color: number): void {
  const red = (color >> 16) & 255;
  const blue = color & 255;
  const warm = red > blue + 40;
  if (warm) m.volumes.spawn({ sheet: 'burst', x, y: y + 0.25 * s, z, size: 0.8 * s, grow: 1.9 * s, life: 0.5, snap: 2.2, from: 0.17, ramp: 'sun', smoke: 0x4a3c32 });
  else m.volumes.spawn({ sheet: 'burst', x, y: y + 0.25 * s, z, size: 0.7 * s, grow: 1.7 * s, life: 0.38, snap: 2.4, from: 0.17, to: 0.8, ramp: red > 120 && red > ((color >> 8) & 255) ? 'void' : 'aether', smoke: 0x8c9aa8, opacity: 0.85 });
  const n = Math.round(2 + s * 2);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rnd(-0.4, 0.4);
    const v = rnd(1.4, 2.8) * s;
    m.volumes.spawn({
      sheet: 'puff', x: x + Math.cos(a) * 0.2 * s, y: y + 0.12 * s, z: z + Math.sin(a) * 0.2 * s, vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: rnd(0.3, 1.1), drag: 3.4, size: 0.4 * s, grow: rnd(0.9, 1.5) * s,
      life: rnd(0.6, 1), snap: 1.5, from: 0.15, fadeOut: 0.7, opacity: 0.5, smoke: 0xb49b74, heat: 0,
    });
  }
  m.light(x, y + 0.5, z, color, 7 * s, 5 + 3 * s, 0.22);
}

/* ---- frost --------------------------------------------------------------- */

/** Frost Nova: a crown of ice bursts out of the ground around the caster. */
export function frostCrown(m: Matter, kit: VfxKit, x: number, y: number, z: number, radius: number): void {
  m.iceCrown(x, z, 1.5, radius, 1.5 + radius * 0.28);
  m.crystals.shards(x, y + 0.4, z, 26, 8, 0.32);
  m.light(x, y + 1.2, z, 0x9fd8ff, 26, radius * 2.4, 0.5);
  if (radius >= 5) kit.distort(x, y + 0.6, z, 0.5);
}

/* ---- void ---------------------------------------------------------------- */

/** Where Hollow Purple closes: it eats the light, then lets go of what it swallowed. */
export function voidCollapse(m: Matter, x: number, y: number, z: number, r: number): void {
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + rnd(-0.3, 0.3);
    m.volumes.spawn({
      sheet: 'burst', x: x + Math.cos(a) * r * 0.2, y, z: z + Math.sin(a) * r * 0.2, vx: Math.cos(a) * r * 1.8, vz: Math.sin(a) * r * 1.8, vy: rnd(0, 1.6) * r, drag: 3, size: r * 0.9, grow: r * rnd(1.8, 2.6), life: rnd(0.8, 1.2), snap: 2,
      ramp: 'void', smoke: 0x120a1e, glow: 0.9,
    });
  }
  m.dustRing(x, y - r * 0.5, z, r * 1.2, 0x8a7a80, 9);
  m.light(x, y, z, 0xa060ff, 14 * r, r * 6, 0.6);
}

/**
 * #100: the void passes over the ground at (x, y, z): the earth it bites off is
 * levered up on both sides, sucked in after it and falls back as stone and dust.
 */
export function voidFurrow(m: Matter, x: number, y: number, z: number, dx: number, dz: number, r: number): void {
  for (const side of [-1, 1]) {
    const sx = -dz * side;
    const sz = dx * side;
    // A few big plates and some small ones, never a row of posts.
    for (let i = 0; i < 3; i++) {
      const big = i === 0 ? rnd(1.2, 2.1) : rnd(0.45, 1);
      const out = r * rnd(0.66, 1.12);
      const along = rnd(-1.7, 1.7);
      m.flakes.slab({
        x: x + sx * out + dx * along, z: z + sz * out + dz * along, dx: sx * 0.95 + dx * 0.3, dz: sz * 0.95 + dz * 0.3, lean: rnd(0.55, 1.15),
        height: big * rnd(1, 1.4), width: big * rnd(0.6, 1.1), delay: rnd(0, 0.08), stand: rnd(1.4, 2.4), color: i ? 0x7d7062 : 0xa08f78,
      });
    }
    // Thrown up, and drawn along behind the orb.
    for (let i = 0; i < 5; i++) {
      const v = rnd(3, 8);
      m.flakes.spawn({ kind: 'stone', x: x + sx * r * rnd(0.3, 0.9), y: y + 0.3, z: z + sz * r * rnd(0.3, 0.9), vx: dx * v - sx * rnd(0, 2.5), vz: dz * v - sz * rnd(0, 2.5), vy: rnd(4, 9.5), size: rnd(0.09, 0.3), life: rnd(1.1, 2), color: 0x7a6c5e });
    }
    m.volumes.spawn({
      sheet: 'puff', x: x + sx * r * 0.7, y: y + 0.5, z: z + sz * r * 0.7, vx: sx * 3.2 + dx * 2, vz: sz * 3.2 + dz * 2, vy: rnd(2.2, 4.4), drag: 2.4,
      size: rnd(1.3, 1.9), grow: rnd(3.4, 4.8), life: rnd(1.5, 2.3), snap: 1.5, from: 0.12, fadeOut: 0.7, opacity: 0.6, smoke: side > 0 ? 0xa58c68 : 0x8c7a74, heat: 0,
    });
  }
}

/* ---- gale ---------------------------------------------------------------- */

/** Rasengan bursts: a ball of wind lets go, dragging dust round with it. */
export function galeBurst(m: Matter, x: number, y: number, z: number, r: number, charged: boolean): void {
  const n = charged ? 16 : 10;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const out = r * rnd(2, 3.4);
    // Thrown out and round: the spiral stays readable in the dust.
    m.volumes.spawn({
      sheet: 'puff', x: x + Math.cos(a) * r * 0.5, y: y + rnd(-0.3, 0.4) * r, z: z + Math.sin(a) * r * 0.5, vx: Math.cos(a) * out - Math.sin(a) * out * 1.3, vz: Math.sin(a) * out + Math.cos(a) * out * 1.3, vy: rnd(0, 1.5) * r, drag: 3,
      size: r * 0.7, grow: r * rnd(1.5, 2.2), life: rnd(0.8, 1.3), snap: 1.6, from: 0.12, fadeOut: 0.65, opacity: 0.6, smoke: i % 3 ? 0xc4b089 : 0xdcebf2, heat: 0, spin: 2.4,
    });
  }
  m.volumes.spawn({ sheet: 'burst', x, y, z, size: r * 1.4, grow: r * 3, life: 0.5, snap: 2.4, ramp: 'aether', smoke: 0x9ab4c4, opacity: 0.85 });
  m.light(x, y + 0.5, z, 0x8fdcff, 12 * r, r * 6, 0.4);
}

/* ---- storm --------------------------------------------------------------- */

/** Where lightning strikes: fused glowing ground, kicked dust, hard light. */
export function stormScar(m: Matter, x: number, y: number, z: number, big: boolean): void {
  m.light(x, y + 1.5, z, 0xbfe0ff, big ? 60 : 26, big ? 34 : 18, big ? 0.35 : 0.2, 0.8);
  m.ground.stamp('char', x, z, big ? 3.4 : 1.7);
  m.ground.stamp('heat', x, z, big ? 2.2 : 0.9);
  for (let i = 0; i < (big ? 5 : 3); i++) {
    const a = Math.random() * TAU;
    const l = big ? rnd(3, 6) : rnd(1.4, 3);
    m.ground.line('heat', x, z, x + Math.cos(a) * l, z + Math.sin(a) * l, 0.45, 0.9);
    m.ground.line('char', x, z, x + Math.cos(a) * l, z + Math.sin(a) * l, 0.7, 0.8);
  }
  m.dustRing(x, y, z, big ? 3 : 1.3, 0xa8916a, big ? 12 : 7, big ? 2 : 1.2);
}

/* ---- tide ---------------------------------------------------------------- */

const crescent = (at: THREE.Vector3, yaw: number, r: number, span: number, lift: number, tilt: number): number => {
  const n = 30;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const a = yaw - span / 2 + t * span;
    _pts[i].set(at.x + Math.sin(a) * r, at.y + lift + Math.sin(t * Math.PI) * 0.25 + (t - 0.5) * tilt, at.z + Math.cos(a) * r);
  }
  return n;
};

/** The eleven Tidal forms as real water. */
export function tidalForm(m: Matter, kit: VfxKit, form: number, at: THREE.Vector3, facing: number, r: number): void {
  const fx = Math.sin(facing);
  const fz = Math.cos(facing);
  const sx = fz;
  const sz = -fx;
  const spray = (d: number, h: number, n: number, speed: number, up = 0.5): void =>
    m.water.spray(at.x + fx * d, at.y + h, at.z + fz * d, n, { speed, spread: 0.75, dx: fx * 0.9, dy: up, dz: fz * 0.9, radius: 0.5 });
  /** A weaving run forward. */
  const weave = (len: number, amp: number, waves: number, lift: number, side = 1): number => {
    const n = 40;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const w = Math.sin(t * waves) * amp * side * Math.min(1, t * 4);
      _pts[i].set(at.x + fx * len * t + sx * w, at.y + lift + Math.sin(t * waves * 0.7) * 0.35, at.z + fz * len * t + sz * w);
    }
    return n;
  };
  switch (form) {
    case 0: // Water Surface Slash: one wide, flat blade of water.
      m.waterStream(_pts, crescent(at, facing, r * 0.62, 2.7, 0.95, 0.5), 0.62, 0.55, { flat: 0.34, run: 0.16, foam: 1.1 });
      m.wave(at.x, at.z, facing, r * 0.95, 1.7, 1.1, 0.8);
      spray(r * 0.6, 1, 60, 8);
      break;
    case 1: { // Water Wheel: a rolling vertical ring.
      const rr = Math.min(2.6, r * 0.45);
      const n = 48;
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        const a = -Math.PI / 2 - t * TAU * 1.12;
        const f = 1 + rr + t * r * 0.35 + Math.cos(a) * rr;
        _pts[i].set(at.x + fx * f, at.y + rr + 0.1 + Math.sin(a) * rr, at.z + fz * f);
      }
      m.waterStream(_pts, n, 0.6, 0.8, { flat: 0.6, run: 0.32, foam: 1.1 });
      m.splash(at.x + fx * (1 + rr + r * 0.35), at.y, at.z + fz * (1 + rr + r * 0.35), 1.7, fx, fz);
      break;
    }
    case 2: // Flowing Dance: two currents weaving through each other.
      m.waterStream(_pts, weave(r, 1.15, 8.5, 1), 0.42, 0.8, { run: 0.34, foam: 0.9 });
      m.waterStream(_pts, weave(r, 1.15, 8.5, 0.9, -1), 0.34, 0.85, { run: 0.38, foam: 1.1, delay: 0.05 });
      spray(r * 0.95, 0.8, 70, 6);
      break;
    case 3: // Striking Tide: cuts from both sides into one breaker.
      m.waterStream(_pts, crescent(at, facing + 0.35, r * 0.4, 2.1, 1.2, 1.3), 0.5, 0.45, { flat: 0.4, run: 0.13 });
      m.waterStream(_pts, crescent(at, facing - 0.35, r * 0.5, 2.1, 1, -1.3), 0.5, 0.5, { flat: 0.4, run: 0.13, delay: 0.09 });
      m.wave(at.x, at.z, facing, r, 1.3, 1.9);
      break;
    case 4: // Blessed Rain: soft, falling, no violence in it.
      for (let i = 0; i < 9; i++) {
        const a = Math.random() * TAU;
        const d = r * Math.sqrt(Math.random()) * 0.85;
        m.water.spray(at.x + Math.cos(a) * d, at.y + rnd(5, 7), at.z + Math.sin(a) * d, 26, { speed: 1.2, spread: 0.9, dy: -1, size: 0.045, radius: 1.6 });
      }
      m.coldMist(at.x, at.z, r * 0.8, 6);
      m.ground.stamp('wet', at.x, at.z, r);
      break;
    case 5: // Whirlpool: three arms winding up round the hero.
      for (let arm = 0; arm < 3; arm++) {
        const n = 44;
        for (let i = 0; i < n; i++) {
          const t = i / (n - 1);
          const a = facing + (arm / 3) * TAU + t * TAU * 0.95;
          const rr = r * (0.95 - 0.5 * t);
          _pts[i].set(at.x + Math.sin(a) * rr, at.y + 0.35 + t * t * 3.6, at.z + Math.cos(a) * rr);
        }
        m.waterStream(_pts, n, 0.62 - arm * 0.08, 1.05, { run: 0.45, foam: 1, delay: arm * 0.05 });
      }
      m.water.spray(at.x, at.y + 0.8, at.z, 110, { speed: 7, spread: 1.2, dy: 0.9, radius: r * 0.6 });
      m.ground.stamp('wet', at.x, at.z, r * 1.15);
      break;
    case 6: // Drop Ripple Thrust: one needle of water, then the ripple.
      for (let i = 0; i < 20; i++) _pts[i].set(at.x + fx * r * (i / 19), at.y + 1.05, at.z + fz * r * (i / 19));
      m.waterStream(_pts, 20, 0.36, 0.5, { run: 0.12, body: 0.55, foam: 0.8 });
      m.splash(at.x + fx * r * 0.95, at.y, at.z + fz * r * 0.95, 1.3, fx, fz);
      m.ground.line('wet', at.x, at.z, at.x + fx * r, at.z + fz * r, 0.8);
      break;
    case 7: // Waterfall Basin: a column drops out of the sky.
      for (let i = 0; i < 24; i++) {
        const t = i / 23;
        _pts[i].set(at.x + Math.sin(t * 5) * 0.25, at.y + 12 * (1 - t), at.z + Math.cos(t * 5) * 0.25);
      }
      m.waterStream(_pts, 24, Math.min(1.9, r * 0.4), 1, { run: 0.2, foam: 1.3 });
      m.splash(at.x, at.y, at.z, r * 0.75);
      m.wave(at.x, at.z, facing, r * 1.15, 6.1, 1.2, 1);
      break;
    case 8: // Turbulent: bursting up wherever the feet land.
      for (let i = 0; i < 4; i++) {
        const d = r * (0.22 + i * 0.24);
        const s = (i % 2 ? 1 : -1) * 1.3;
        m.splash(at.x + fx * d + sx * s, at.y, at.z + fz * d + sz * s, 1.1 + i * 0.12);
      }
      m.waterStream(_pts, weave(r, 1.4, 11, 0.8), 0.45, 0.7, { run: 0.26, body: 0.7, foam: 1.2 });
      break;
    case 9: // Constant Flux: `fluxDragon` flies it; here only the water it comes out of.
      m.splash(at.x + sx * 3, at.y, at.z + sz * 3, 2, -fx, -fz);
      m.wave(at.x, at.z, facing, r * 0.7, 6.28, 0.7, 0.9);
      break;
    default: // Dead Calm: everything goes still, and the ground turns to a mirror.
      m.wave(at.x, at.z, facing, r, 6.28, 0.5, 1.4);
      m.ground.stamp('wet', at.x, at.z, r * 1.25);
      m.coldMist(at.x, at.z, r * 0.9, 7);
  }
}

/** #116 Constant Flux: seconds round the hero, then down onto the mark. */
export const FLUX = { circle: 1.5, dive: 0.62, turns: 1.6, from: 3.4, to: 6.2 } as const;
const _flux = Array.from({ length: 180 }, () => new THREE.Vector3());

/** The dragon comes up out of the ground beside the hero, winds round, wider each turn, rises and falls on (x, y, z). */
export function fluxDragon(m: Matter, at: THREE.Vector3, facing: number, x: number, y: number, z: number): void {
  const n = 110;
  const start = facing + Math.PI * (0.5 - FLUX.turns * 2);
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    const a = start + u * FLUX.turns * TAU;
    const r = FLUX.from + (FLUX.to - FLUX.from) * u;
    const rise = Math.min(1, u * 5);
    _flux[i].set(at.x + Math.sin(a) * r, at.y - 2.5 * (1 - rise) + 1.6 * rise + u * 2.6 + Math.sin(u * 16) * 0.5 * rise, at.z + Math.cos(a) * r);
  }
  // Out of the last turn, up and over the hero, and down.
  const p0 = _flux[n - 1];
  const way = _flux[n - 1].clone().sub(_flux[n - 2]).normalize().multiplyScalar(9);
  const p1 = p0.clone().add(way).setY(p0.y + 6);
  const p2 = new THREE.Vector3(x - Math.sin(facing) * 3.5, y + 11, z - Math.cos(facing) * 3.5);
  const dive = 60;
  for (let i = 1; i <= dive; i++) {
    const u = i / dive;
    const v = 1 - u;
    _flux[n - 1 + i].set(0, 0, 0)
      .addScaledVector(p0, v * v * v).addScaledVector(p1, 3 * v * v * u).addScaledVector(p2, 3 * v * u * u);
    _flux[n - 1 + i].x += x * u * u * u;
    _flux[n - 1 + i].y += y * u * u * u;
    _flux[n - 1 + i].z += z * u * u * u;
  }
  m.dragon.fly(_flux, n + dive, FLUX.circle + FLUX.dive, 0.75);
  m.dragon.onFly = (hx, hy, hz, vx, _vy, vz, dt) => {
    m.water.spray(hx, hy, hz, Math.max(1, Math.round(dt * 320)), { speed: 3.4, spread: 1, dx: -vx * 0.02, dy: 0.35, dz: -vz * 0.02, radius: 0.8, size: 0.05 });
  };
}

/** Where it goes in: the ground gives, a ring of water stands up and runs out. */
export function fluxFall(m: Matter, kit: VfxKit, x: number, y: number, z: number, r: number): void {
  m.splash(x, y, z, r * 0.62);
  m.splash(x, y, z, r * 0.4);
  m.wave(x, z, 0, r * 1.5, 6.28, 2.4, 1.3);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + rnd(-0.3, 0.3);
    m.splash(x + Math.cos(a) * r * 0.55, y, z + Math.sin(a) * r * 0.55, 1.5, Math.cos(a), Math.sin(a));
  }
  m.coldMist(x, z, r * 0.9, 7);
  m.ground.stamp('wet', x, z, r * 1.5);
  m.dustRing(x, y, z, r * 0.7, 0x8f8676, 8);
  kit.distort(x, y + 1, z, 0.9);
}

/* ---- cuts ---------------------------------------------------------------- */

/** A weapon swing: compressed air off the edge, grit where it skims the ground. */
export function swing(m: Matter, x: number, y: number, z: number, facing: number, color: number, reach: number, variant: number): void {
  const roll = [-0.24, 0.3, -0.1, 0.62][variant % 4];
  m.edges.blade({ x, y: y + 0.95, z, yaw: facing, roll, size: reach * 0.84, grow: reach * 1.06, life: 0.3, sweep: 0.4, color, edge: 1 });
  m.edges.blade({ x, y: y + 0.98, z, yaw: facing + 0.1, roll: roll * 1.15, size: reach * 0.66, grow: reach * 0.84, life: 0.24, sweep: 0.5, delay: 0.02, color, edge: 0.45 });
  for (let i = 0; i < 3; i++) {
    const a = facing + rnd(-0.8, 0.8);
    m.volumes.spawn({
      sheet: 'puff', x: x + Math.sin(a) * reach * 0.7, y: y + 0.15, z: z + Math.cos(a) * reach * 0.7, vx: Math.sin(a) * 2.4, vz: Math.cos(a) * 2.4, vy: 0.4, drag: 3.6, size: 0.4, grow: rnd(0.9, 1.4),
      life: rnd(0.5, 0.8), from: 0.2, snap: 1.4, fadeOut: 0.7, opacity: 0.32, smoke: 0xb49b74, heat: 0,
    });
  }
}

/** Moonfang Crescent in flight: one standing blade with the air and the ground torn along by it. */
export function moonfangFlight(m: Matter, x: number, ground: number, z: number, yaw: number, span: number, charged: boolean): void {
  const s = span / 1.82;
  const dx = Math.sin(yaw);
  const dz = Math.cos(yaw);
  m.edges.blade({ x: x - dx * s * 0.92, y: ground + span * 0.42, z: z - dz * s * 0.92, yaw, roll: Math.PI / 2, size: s, grow: s * 1.03, life: charged ? 0.05 : 0.1, color: charged ? 0xd9ccaa : 0xf4ecd8, edge: charged ? 0.62 : 0.95 });
  // A paler moon hangs a moment longer where it has been: one in a few, or they add up to a white wall.
  if (Math.random() < 0.3) m.edges.blade({ x: x - dx * (s * 0.92 + 1.1), y: ground + span * 0.42, z: z - dz * (s * 0.92 + 1.1), yaw, roll: Math.PI / 2, size: s * 0.93, grow: s * 0.8, life: 0.2, color: 0xe6dcc0, edge: 0.2 });
  m.light(x, ground + 1.6, z, 0xffe9b8, charged ? 4 : 3, Math.min(16, span * 0.5), 0.1);
  for (const side of [-1, 1]) {
    m.volumes.spawn({
      sheet: 'puff', x: x - dz * side * 0.7, y: ground + 0.4, z: z + dx * side * 0.7, vx: -dz * side * rnd(3, 6) + dx * 5, vz: dx * side * rnd(3, 6) + dz * 5, vy: rnd(1, 3), drag: 2.6, size: span * 0.07,
      grow: span * rnd(0.16, 0.26), life: rnd(1, 1.7), from: 0.12, snap: 1.5, fadeOut: 0.7, opacity: 0.6, smoke: 0xa88f6c, heat: 0,
    });
  }
}

/** Cleave: a hairline in the world, black for a moment, then dust breathes out of the cut. */
export function cleaveRift(m: Matter, kit: VfxKit, points: readonly THREE.Vector3[]): void {
  const n = Math.min(points.length, _pts.length);
  for (let i = 0; i < n; i++) _pts[i].copy(points[i]);
  kit.ribbon('trail', _pts, n, { width: 0.16, duration: 0.42, reveal: 0.16, erode: 0.4, taper: false, core: 0xffffff, mid: 0xffe4f2, edge: 0xd070b0, intensity: 3 });
  for (let i = 1; i < n; i++) {
    const a = points[i - 1];
    const b = points[i];
    const len = a.distanceTo(b);
    const steps = Math.min(14, Math.ceil(len / 1.6));
    for (let k = 0; k < steps; k++) {
      const u = (k + Math.random()) / steps;
      const x = a.x + (b.x - a.x) * u;
      const z = a.z + (b.z - a.z) * u;
      const y = a.y + (b.y - a.y) * u;
      const nx = -(b.z - a.z) / (len || 1);
      const nz = (b.x - a.x) / (len || 1);
      const side = k % 2 ? 1 : -1;
      m.volumes.spawn({ sheet: 'burst', x, y: y - 0.3, z, size: 0.5, grow: rnd(1.2, 1.9), life: rnd(0.35, 0.55), delay: ((i - 1 + u) / n) * 0.1, from: 0.17, to: 0.75, snap: 2.2, ramp: 'void', smoke: 0x160c18, vy: 1.2 });
      m.volumes.spawn({
        sheet: 'puff', x, y: y - 0.6, z, vx: nx * side * rnd(1.5, 4), vz: nz * side * rnd(1.5, 4), vy: rnd(0.4, 1.6), drag: 2.8, size: 0.6, grow: rnd(1.6, 2.6), life: rnd(1, 1.7), delay: 0.08 + u * 0.08, from: 0.12, snap: 1.4,
        fadeOut: 0.7, opacity: 0.55, smoke: 0xa88f6c, heat: 0,
      });
    }
  }
}

/** Zoltraak: a needle of force in a sheath of torn light; the end of it bites. */
export function zoltraakSheath(m: Matter, points: readonly THREE.Vector3[], count: number, width: number, charged: boolean): void {
  const step = charged ? 1 : 2;
  for (let i = step; i < count; i += step) {
    const a = points[i - step];
    const b = points[i];
    _d.subVectors(b, a);
    const len = _d.length() || 1;
    _d.divideScalar(len);
    const s = width * (charged ? 2.6 : 3.2);
    m.volumes.spawn({
      sheet: 'jet', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2, vx: _d.x * 9, vy: _d.y * 9, vz: _d.z * 9, drag: 3, align: 'along', ax: _d.x, ay: _d.y, az: _d.z,
      size: Math.max(len * 1.7, s), grow: Math.max(len * 2, s * 1.5), aspect: Math.min(0.5, (s / Math.max(len * 1.7, s)) * 0.8), life: rnd(0.22, 0.38), delay: (i / count) * 0.05, fadeOut: 0.6, ramp: 'void', smoke: 0x8462a8, opacity: 0.75, fps: 70,
    });
  }
  const end = points[count - 1];
  strikeBurst(m, end.x, end.y - 0.3, end.z, charged ? 2.2 : 1.3, 0xa64dff);
  zoltraakWake(m, points, count, charged ? 1.6 : 1);
}

/** #118: where a shot went stays written in the air: motes thrown off all along it, drifting out and up, for a second and more. */
export function zoltraakWake(m: Matter, points: readonly THREE.Vector3[], count: number, s: number): void {
  let total = 0;
  for (let i = 1; i < count; i++) total += points[i].distanceTo(points[i - 1]);
  const n = Math.min(90, Math.round(total * 2.2 * s));
  let seg = 1;
  let gone = 0;
  let len = points[1].distanceTo(points[0]);
  for (let k = 0; k < n; k++) {
    const d = ((k + Math.random()) / n) * total;
    while (seg < count - 1 && gone + len < d) {
      gone += len;
      seg++;
      len = points[seg].distanceTo(points[seg - 1]);
    }
    _d.lerpVectors(points[seg - 1], points[seg], Math.min(1, (d - gone) / (len || 1)));
    const a = Math.random() * TAU;
    const v = rnd(0.6, 2.6) * s;
    m.flakes.spawn({ kind: 'petal', x: _d.x, y: _d.y, z: _d.z, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.6 + 0.7, vz: Math.sin(a * 1.7) * v, size: rnd(0.05, 0.13) * s, life: rnd(0.8, 1.7), color: k % 4 === 0 ? 0xffffff : k % 2 ? 0xc07dff : 0x9a3dff });
  }
  // The violet air left behind hangs a moment longer than the light.
  for (let i = 2; i < count; i += 3) {
    const q = points[i];
    m.volumes.spawn({ sheet: 'puff', x: q.x, y: q.y, z: q.z, vy: 0.5, size: 0.35 * s, grow: 1.1 * s, life: rnd(0.7, 1.1), snap: 1.3, from: 0.15, fadeOut: 0.8, opacity: 0.4, smoke: 0x9a5ce0, heat: 0 });
  }
}

/** Dawnmend: warm light welling up out of the ground, and the ground answers. */
export function mend(m: Matter, x: number, y: number, z: number): void {
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + rnd(-0.2, 0.2);
    const d = rnd(0.7, 1.5);
    m.volumes.spawn({
      sheet: 'flame', x: x + Math.cos(a) * d, y, z: z + Math.sin(a) * d, vx: -Math.sin(a) * 0.9, vz: Math.cos(a) * 0.9, vy: 0.9, size: 0.7, grow: rnd(1, 1.4), life: rnd(1, 1.6), delay: i * 0.05, align: 'up', aspect: 1.8, fadeIn: 0.25,
      fadeOut: 0.5, ramp: 'sun', smoke: 0xffe9b8, opacity: 0.42, heat: 0.75, fps: 26,
    });
  }
  m.light(x, y + 1.4, z, 0xffd98a, 12, 9, 1.5);
}

/** A push or a pull of raw gravity leaving a point. */
export function gravityShock(m: Matter, kit: VfxKit, x: number, y: number, z: number, r: number): void {
  m.dustRing(x, y, z, r * 0.62, 0xa08e78, 18, 1.9);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    m.edges.blade({ x, y: y + 0.7, z, yaw: a, roll: rnd(-0.2, 0.2), size: 1.2, grow: r * 0.9, life: 0.4, color: 0xa884ff, edge: 0.5 });
  }
  m.volumes.spawn({ sheet: 'burst', x, y: y + 0.8, z, size: 1.4, grow: r * 0.55, life: 0.55, from: 0.17, snap: 2.4, ramp: 'void', smoke: 0x140c20 });
  m.light(x, y + 1.2, z, 0x9a70ff, 22, r * 2, 0.45);
  kit.distort(x, y + 1, z, 0.9);
}

/** Light gathered at the caster's focus as an art leaves it. */
export function release(m: Matter, x: number, y: number, z: number, color: number, s: number): void {
  const warm = ((color >> 16) & 255) > (color & 255) + 40;
  m.volumes.spawn({ sheet: 'burst', x, y, z, size: 0.35 * s, grow: 1.1 * s, life: 0.32, from: 0.17, to: 0.8, snap: 2.2, ramp: warm ? 'sun' : 'aether', smoke: 0x9a9488, opacity: 0.8 });
  m.light(x, y, z, color, 6 * s, 6, 0.3);
}
