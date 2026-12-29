/**
 * The flight of a travelling skill in 3D (#96). One function, `buildShotPath`,
 * gives the path from the hand to the point under the cursor; the preview draws
 * its points, the effect flies them and the hit test measures to them. Pure (no
 * Three.js): the world is two callbacks. Unit-tested in `tests/aimPath.test.ts`.
 *
 * Two ways a shot leaves the hand:
 *  - **level fire**: the hero stands on about the same footing as the target.
 *    The path eases from the hand to its height over the ground (a bare ground
 *    point is raised to body height, so a shot aimed near the feet doesn't dive
 *    into the soil) and then rides the terrain.
 *  - **3D fire** (from the air or a ledge, or at something high up): a straight
 *    line from the hand through the point.
 * It ends at the aim point (`point` arts), at the first solid thing, or at the
 * art's range measured along it.
 */
import { BOW } from '../combat/bow';
import { PURPLE_RADIUS, SKILL_RANGE, beamPoint, rasenganPoint, type AimSpell, type PathPoint } from './aimShapes';

export type TravelSpell = 'zoltraak' | 'zolgrand' | 'beam' | 'purple' | 'rasengan' | 'moonfang' | 'cannon' | 'gravity' | 'dawnbringer' | 'boulder' | 'icespears' | 'longshot' | 'horizon';

export function isTravelSpell(spell: AimSpell): spell is TravelSpell {
  return spell in TRAVEL;
}

/**
 * What ends a path: `solid` = ground, rock, walls, houses and standing props;
 * `rock` = ground, rock and walls (the art goes through what it destroys);
 * `ground` = the ground only (it bores, cuts or erases everything else).
 */
export type PathStop = 'solid' | 'rock' | 'ground';

export interface TravelProfile {
  shape: 'straight' | 'orb' | 'lob';
  /** Ends at the aim point, or flies on through it to its range. */
  end: 'point' | 'through';
  stop: PathStop;
  /** Height over the ground a bare ground point is raised to in level fire (m). */
  lift: number;
  /** Never rides the terrain: one straight line from the hand. */
  ruled?: boolean;
}

export const TRAVEL: Record<TravelSpell, TravelProfile> = {
  zoltraak: { shape: 'straight', end: 'point', stop: 'solid', lift: 1.05, ruled: true },
  zolgrand: { shape: 'straight', end: 'through', stop: 'ground', lift: 2.8 },
  beam: { shape: 'straight', end: 'through', stop: 'rock', lift: 1.1 },
  purple: { shape: 'straight', end: 'through', stop: 'ground', lift: 1.15 },
  rasengan: { shape: 'orb', end: 'point', stop: 'solid', lift: 1.15 },
  moonfang: { shape: 'straight', end: 'through', stop: 'ground', lift: 1.1 },
  cannon: { shape: 'straight', end: 'point', stop: 'rock', lift: 0.2 },
  gravity: { shape: 'straight', end: 'through', stop: 'solid', lift: 1.4 },
  dawnbringer: { shape: 'lob', end: 'point', stop: 'solid', lift: 0 },
  // #101: thrown; it breaks on the first solid thing.
  boulder: { shape: 'lob', end: 'point', stop: 'solid', lift: 0 },
  // #101: five in a row down one line.
  icespears: { shape: 'straight', end: 'point', stop: 'solid', lift: 0 },
  // #218: an arrow flies straight; the great one follows the land and goes through whatever is on it.
  longshot: { shape: 'straight', end: 'through', stop: 'solid', lift: 1.2, ruled: true },
  horizon: { shape: 'straight', end: 'through', stop: 'ground', lift: 2 },
};

/** The charged Zoltraak flies on and cuts clean through. */
const ZOLTRAAK_LONG: TravelProfile = { shape: 'straight', end: 'through', stop: 'ground', lift: 1.05, ruled: true };

/** An uncharged Moonfang is stopped by rock (#102); the grown fang goes through. */
const MOONFANG_LIGHT: TravelProfile = { shape: 'straight', end: 'through', stop: 'rock', lift: 1.1 };

export function travelProfile(spell: TravelSpell, charged: boolean): TravelProfile {
  if (spell === 'moonfang' && !charged) return MOONFANG_LIGHT;
  return spell === 'zoltraak' && charged ? ZOLTRAAK_LONG : TRAVEL[spell];
}

/** Half width of the hit capsule along the path (m), for the preview and the hit test alike. */
export function pathHalfWidth(spell: TravelSpell, charged: boolean, ratio: number): number {
  switch (spell) {
    case 'zoltraak':
      return charged ? 1.15 : 1.7;
    case 'zolgrand':
      return 2.5;
    case 'beam':
      return 1.6;
    case 'purple':
      return PURPLE_RADIUS;
    case 'moonfang':
      return 1.6 + 1.8 * ratio;
    case 'cannon':
      return 1.5;
    case 'gravity':
      return 3;
    case 'rasengan':
      return 0.5;
    case 'dawnbringer':
      return 1.2;
    case 'icespears':
      return 0.45;
    case 'boulder':
      return 0.75;
    case 'longshot':
      return BOW.longshot.halfWidth;
    case 'horizon':
      return BOW.horizon.halfWidth;
  }
}

/** #100: how long the Hollow Purple's orb takes over `length` metres (s): slow enough to watch it eat its way. */
export function purpleSeconds(length: number): number {
  return Math.min(2.1, Math.max(0.8, 0.5 + length * 0.027));
}

/** Points of a path, evenly spaced in flight parameter (one per preview strip row). */
export const PATH_POINTS = 73;
/** A hero this far above the ground at the target shoots down in 3D (m). */
export const LEVEL_DROP = 2.5;
/** A target higher than this over its ground is shot at in 3D (m). */
export const LEVEL_CLEARANCE = 2.6;
/** An aim point this close to the ground is "on the ground" (m). */
const ON_GROUND = 0.4;
/** Level fire reaches its cruising height over at least this distance (m). */
const EASE_MIN = 3;
/** A shot that goes on past its mark: its slope is taken over at least this distance (m), and is no steeper than this. */
const SLOPE_OVER = 10;
const SLOPE_MOST = 0.3;
/** Ground rising steeper than this stops level fire (a cliff). */
const CLIFF = 1.4;
/** The first metres out of the hand are not tested against solids. */
const MUZZLE_CLEAR = 0.6;
/** Flight samples per ray of the solid test. */
const RAY_STRIDE = 4;
/** How far the Dawnbringer's arc rises above the straight line (m). */
export const LOB_RISE = 3;

export interface ShotPath {
  xyz: Float32Array;
  /** Arc length (m). */
  length: number;
  /** Why it ends: at the aim point, on something solid, or out of range. */
  end: 'point' | 'surface' | 'range';
  /** The cursor is farther than the art reaches. */
  beyond: boolean;
  range: number;
  /** Level fire: straight on at body height; only ground that comes up above that line lifts it (#242). */
  level: boolean;
  /** One straight line, whatever the ground does. */
  ruled: boolean;
}

export function createShotPath(): ShotPath {
  return { xyz: new Float32Array(PATH_POINTS * 3), length: 0, end: 'point', beyond: false, range: 0, level: false, ruled: false };
}

export function copyShotPath(from: ShotPath, to: ShotPath): ShotPath {
  to.xyz.set(from.xyz);
  to.length = from.length;
  to.end = from.end;
  to.beyond = from.beyond;
  to.range = from.range;
  to.level = from.level;
  to.ruled = from.ruled;
  return to;
}

export interface PathWorld {
  /** Terrain height. */
  ground(x: number, z: number): number;
  /** Fraction (0–1) of the segment before something solid of `stop`, 1 when clear. */
  solid(a: PathPoint, b: PathPoint, stop: PathStop): number;
}

export interface ShotRequest {
  spell: TravelSpell;
  charged: boolean;
  /** The hand (or focus) the shot leaves from. */
  from: PathPoint;
  /** The cursor's 3D point: enemy body, rock, prop or ground. */
  aim: PathPoint;
  /** The hero's feet. */
  heroY: number;
  /** Override the art's range (the preview's ghost of a filling charge). */
  reach?: number;
}

/** Scratch state of the curve being built (module-level: no allocation). */
const curve = {
  from: { x: 0, y: 0, z: 0 } as PathPoint,
  to: { x: 0, y: 0, z: 0 } as PathPoint,
  shape: 'straight' as TravelProfile['shape'],
  level: false,
  /** Level fire: clearance at the hand and at the target, and the ease distance. */
  c0: 0,
  c1: 0,
  ease: 1,
  /** Level fire: the ground line, from under the hand to the mark's ground: its height there and its rise per metre. */
  base: 0,
  rise: 0,
  /** Horizontal distance hand → `to`. */
  flat: 1,
  world: null as unknown as PathWorld,
};

function evaluate(u: number, out: PathPoint): PathPoint {
  const { from, to } = curve;
  if (curve.shape === 'orb') return rasenganPoint(from, to, u, out);
  if (curve.shape === 'lob') {
    out.x = from.x + (to.x - from.x) * u;
    out.z = from.z + (to.z - from.z) * u;
    out.y = from.y + (to.y - from.y) * u + Math.sin(u * Math.PI) * LOB_RISE;
    return out;
  }
  beamPoint(from, to, 0, u, out);
  if (curve.level) {
    const k = Math.min(1, (u * curve.flat) / curve.ease);
    const s = k * k * (3 - 2 * k);
    // A ruler laid from the hand to the mark: over a hollow it goes straight, a hump lifts it.
    out.y = Math.max(curve.base + curve.rise * u * curve.flat, curve.world.ground(out.x, out.z)) + curve.c0 + (curve.c1 - curve.c0) * s;
  }
  return out;
}

const _a: PathPoint = { x: 0, y: 0, z: 0 };
const _b: PathPoint = { x: 0, y: 0, z: 0 };
const _ray: PathPoint = { x: 0, y: 0, z: 0 };
const _end: PathPoint = { x: 0, y: 0, z: 0 };

function distance(a: PathPoint, b: PathPoint): number {
  return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
}

function copy(from: PathPoint, to: PathPoint): void {
  to.x = from.x;
  to.y = from.y;
  to.z = from.z;
}

/** Build the path of a travelling art into `out`. The only implementation. */
export function buildShotPath(req: ShotRequest, world: PathWorld, out: ShotPath): ShotPath {
  const profile = travelProfile(req.spell, req.charged);
  const ranges = SKILL_RANGE[req.spell];
  const range = req.reach ?? (req.charged ? ranges.charged : ranges.short);
  const { from, to } = curve;
  copy(req.from, from);
  copy(req.aim, to);
  curve.world = world;
  curve.shape = profile.shape;

  const under = world.ground(to.x, to.z);
  const level = req.heroY - under < LEVEL_DROP && to.y - under <= LEVEL_CLEARANCE;
  if (level && to.y - under < ON_GROUND && profile.lift > 0) to.y = under + profile.lift;
  // A long shot goes on past its mark: level with the hand over the mark's ground, or it would dive into the earth behind it.
  if (level && profile.ruled && profile.end === 'through') to.y = under + from.y - world.ground(from.x, from.z);
  let dx = to.x - from.x;
  let dz = to.z - from.z;
  let flat = Math.hypot(dx, dz);
  if (flat < 1e-3) {
    dz = 1e-3;
    to.z = from.z + dz;
    flat = 1e-3;
  }
  const chord = distance(from, to);
  out.range = range;
  out.beyond = chord > range + 1e-6;
  const through = profile.end === 'through';
  curve.level = level && profile.shape === 'straight' && !profile.ruled;
  out.level = curve.level;
  out.ruled = Boolean(profile.ruled);
  curve.c0 = from.y - world.ground(from.x, from.z);
  curve.c1 = to.y - world.ground(to.x, to.z);
  curve.ease = Math.max(EASE_MIN, Math.min(flat, range));
  curve.base = world.ground(from.x, from.z);
  // What goes on past its mark does not take a pebble right before the feet for a slope.
  curve.rise = (world.ground(to.x, to.z) - curve.base) / (through ? Math.max(flat, SLOPE_OVER) : flat);
  if (through) curve.rise = Math.max(-SLOPE_MOST, Math.min(SLOPE_MOST, curve.rise));

  if (through) {
    // Stretch the far end out to the full range.
    const k = curve.level ? (range * 1.02) / flat : (range * 1.02) / Math.max(1e-3, chord);
    to.x = from.x + dx * k;
    to.z = from.z + dz * k;
    to.y = from.y + (to.y - from.y) * k;
    flat *= k;
  } else if (chord > range) {
    // Pull a far target in to the reach of the throw.
    const dy = to.y - from.y;
    const reach = Math.sqrt(Math.max(0, range * range - dy * dy));
    const k = curve.level ? reach / flat : range / chord;
    to.x = from.x + dx * k;
    to.z = from.z + dz * k;
    to.y = curve.level ? world.ground(to.x, to.z) + curve.c1 : from.y + dy * k;
    flat *= k;
    curve.rise = (world.ground(to.x, to.z) - curve.base) / flat;
  }
  curve.flat = flat;

  // Walk the flight: end it at the range, at the ground or at something solid.
  const measured = profile.shape === 'straight';
  const steps = PATH_POINTS - 1;
  let uEnd = 1;
  let end: ShotPath['end'] = through ? 'range' : out.beyond ? 'range' : 'point';
  let length = 0;
  let rayU = 0;
  let travelled = 0;
  evaluate(0, _a);
  copy(_a, _ray);
  for (let i = 1; i <= steps; i++) {
    const u = i / steps;
    evaluate(u, _b);
    const step = distance(_a, _b);
    // Range, measured along the path (thrown arcs are clamped at the target instead).
    if (measured && length + step >= range - 1e-4) {
      uEnd = (i - 1 + (step > 0 ? (range - length) / step : 0)) / steps;
      end = 'range';
      travelled = -1;
    }
    // The ground.
    const g = world.ground(_b.x, _b.z);
    const cliff = curve.level && g - world.ground(_a.x, _a.z) > CLIFF * Math.max(0.05, Math.hypot(_b.x - _a.x, _b.z - _a.z));
    if ((_b.y < g - 0.05 || cliff) && (profile.shape !== 'lob' || u > 0.5)) {
      let lo = (i - 1) / steps;
      let hi = u;
      for (let n = 0; n < 8; n++) {
        const mid = (lo + hi) / 2;
        evaluate(mid, _end);
        if (_end.y < world.ground(_end.x, _end.z) - 0.05) hi = mid;
        else lo = mid;
      }
      if (lo < uEnd) {
        uEnd = lo;
        end = 'surface';
      }
      travelled = -1;
    }
    length += step;
    // Solids, one ray over a few samples.
    if (profile.stop !== 'ground' && (i % RAY_STRIDE === 0 || i === steps || travelled < 0)) {
      if (length > MUZZLE_CLEAR) {
        const t = world.solid(_ray, _b, profile.stop);
        if (t < 1) {
          const at = (rayU + (u - rayU) * t) as number;
          if (at < uEnd && at * length > MUZZLE_CLEAR * u) {
            uEnd = at;
            end = 'surface';
            travelled = -1;
          }
        }
      }
      copy(_b, _ray);
      rayU = u;
    }
    if (travelled < 0) break;
    copy(_b, _a);
  }

  // Sample the flight that remains.
  const xyz = out.xyz;
  out.length = 0;
  for (let i = 0; i <= steps; i++) {
    evaluate((uEnd * i) / steps, _b);
    if (i > 0) out.length += distance(_a, _b);
    copy(_b, _a);
    xyz[i * 3] = _b.x;
    xyz[i * 3 + 1] = _b.y;
    xyz[i * 3 + 2] = _b.z;
  }
  out.end = end;
  return out;
}

/** The point at flight fraction `u` (0–1): the same parameter the path was built with. */
export function pathAtParam(path: ShotPath, u: number, out: PathPoint): PathPoint {
  const s = Math.min(1, Math.max(0, u)) * (PATH_POINTS - 1);
  const i = Math.min(PATH_POINTS - 2, Math.floor(s)) * 3;
  const t = s - i / 3;
  const q = path.xyz;
  out.x = q[i] + (q[i + 3] - q[i]) * t;
  out.y = q[i + 1] + (q[i + 4] - q[i + 1]) * t;
  out.z = q[i + 2] + (q[i + 5] - q[i + 2]) * t;
  return out;
}

/**
 * The path as a short polyline for effects: its ends and whatever bends more
 * than `tolerance` from the straight run between them.
 */
export function simplifyPath(path: ShotPath, tolerance = 0.12): number[] {
  const q = path.xyz;
  const keep = [0, PATH_POINTS - 1];
  const split = (a: number, b: number): void => {
    let worst = tolerance;
    let at = -1;
    const ax = q[a * 3];
    const ay = q[a * 3 + 1];
    const az = q[a * 3 + 2];
    const dx = q[b * 3] - ax;
    const dy = q[b * 3 + 1] - ay;
    const dz = q[b * 3 + 2] - az;
    const len2 = dx * dx + dy * dy + dz * dz || 1;
    for (let i = a + 1; i < b; i++) {
      const px = q[i * 3] - ax;
      const py = q[i * 3 + 1] - ay;
      const pz = q[i * 3 + 2] - az;
      const t = Math.min(1, Math.max(0, (px * dx + py * dy + pz * dz) / len2));
      const d = Math.hypot(px - dx * t, py - dy * t, pz - dz * t);
      if (d > worst) {
        worst = d;
        at = i;
      }
    }
    if (at < 0) return;
    keep.push(at);
    split(a, at);
    split(at, b);
  };
  split(0, PATH_POINTS - 1);
  return keep.sort((x, y) => x - y);
}

/** The point `d` metres along the path. */
export function pathPointAt(path: ShotPath, d: number, out: PathPoint): PathPoint {
  const q = path.xyz;
  let left = Math.max(0, d);
  for (let i = 3; i < PATH_POINTS * 3; i += 3) {
    const step = Math.hypot(q[i] - q[i - 3], q[i + 1] - q[i - 2], q[i + 2] - q[i - 1]);
    if (left <= step) {
      const t = step > 1e-9 ? left / step : 0;
      out.x = q[i - 3] + (q[i] - q[i - 3]) * t;
      out.y = q[i - 2] + (q[i + 1] - q[i - 2]) * t;
      out.z = q[i - 1] + (q[i + 2] - q[i - 1]) * t;
      return out;
    }
    left -= step;
  }
  return pathEnd(path, out);
}

export function pathStart(path: ShotPath, out: PathPoint): PathPoint {
  out.x = path.xyz[0];
  out.y = path.xyz[1];
  out.z = path.xyz[2];
  return out;
}

export function pathEnd(path: ShotPath, out: PathPoint): PathPoint {
  const e = (PATH_POINTS - 1) * 3;
  out.x = path.xyz[e];
  out.y = path.xyz[e + 1];
  out.z = path.xyz[e + 2];
  return out;
}

/** Cut the path to its first `fraction` (a wall or another skill stopped it). */
export function truncatePath(path: ShotPath, fraction: number): void {
  if (fraction >= 1) return;
  const keep = path.length * Math.max(0, fraction);
  const q = path.xyz;
  let along = 0;
  let px = q[0];
  let py = q[1];
  let pz = q[2];
  for (let i = 3; i < PATH_POINTS * 3; i += 3) {
    const x = q[i];
    const y = q[i + 1];
    const z = q[i + 2];
    const step = Math.hypot(x - px, y - py, z - pz);
    if (along + step > keep) {
      const t = step > 1e-9 ? Math.max(0, keep - along) / step : 0;
      const ex = px + (x - px) * t;
      const ey = py + (y - py) * t;
      const ez = pz + (z - pz) * t;
      for (let k = i; k < PATH_POINTS * 3; k += 3) {
        q[k] = ex;
        q[k + 1] = ey;
        q[k + 2] = ez;
      }
      break;
    }
    along += step;
    px = x;
    py = y;
    pz = z;
  }
  path.length = keep;
  path.end = 'surface';
}

/** Squared distance between segments p0–p1 and q0–q1; `_s` gets the fraction along p. */
let _s = 0;
function segmentDistanceSq(
  p0x: number, p0y: number, p0z: number, p1x: number, p1y: number, p1z: number,
  q0x: number, q0y: number, q0z: number, q1y: number,
): number {
  // q is vertical (an enemy's body).
  const ux = p1x - p0x;
  const uy = p1y - p0y;
  const uz = p1z - p0z;
  const vy = q1y - q0y;
  const wx = p0x - q0x;
  const wy = p0y - q0y;
  const wz = p0z - q0z;
  const a = ux * ux + uy * uy + uz * uz;
  const b = uy * vy;
  const c = vy * vy;
  const d = ux * wx + uy * wy + uz * wz;
  const e = vy * wy;
  const den = a * c - b * b;
  let s = den > 1e-9 ? Math.min(1, Math.max(0, (b * e - c * d) / den)) : 0;
  const t = c > 1e-9 ? Math.min(1, Math.max(0, (b * s + e) / c)) : 0;
  s = a > 1e-9 ? Math.min(1, Math.max(0, (b * t - d) / a)) : 0;
  _s = s;
  const dx = wx + ux * s;
  const dy = wy + uy * s - vy * t;
  const dz = wz + uz * s;
  return dx * dx + dy * dy + dz * dz;
}

const _back: PathPoint = { x: 0, y: 0, z: 0 };

/**
 * Does the path's capsule (radius `reach`) touch a body standing at (x, z) from
 * `y0` to `y1`? Returns how far along the path (m), or -1. Nothing past the end
 * of a path stopped by a solid or by its range is touched, and nothing past
 * the art's range at all.
 */
export function pathHit(path: ShotPath, x: number, y0: number, y1: number, z: number, reach: number): number {
  const q = path.xyz;
  const mid = (y0 + y1) / 2;
  let best = reach * reach;
  let at = -1;
  let along = 0;
  for (let i = 3; i < PATH_POINTS * 3; i += 3) {
    const step = Math.hypot(q[i] - q[i - 3], q[i + 1] - q[i - 2], q[i + 2] - q[i - 1]);
    if (step < 1e-6) continue;
    const d = segmentDistanceSq(q[i - 3], q[i - 2], q[i - 1], q[i], q[i + 1], q[i + 2], x, y0, z, y1);
    if (d <= best) {
      best = d;
      at = along + _s * step;
    }
    along += step;
  }
  if (at < 0) return -1;
  // The end cap, square to the last stretch of the flight (a throw's last
  // steps are all drop, so look a little further back).
  const e = (PATH_POINTS - 1) * 3;
  pathPointAt(path, along - 2, _back);
  const tx = q[e] - _back.x;
  const ty = q[e + 1] - _back.y;
  const tz = q[e + 2] - _back.z;
  const tl = Math.hypot(tx, ty, tz) || 1;
  const past = ((x - q[e]) * tx + (mid - q[e + 1]) * ty + (z - q[e + 2]) * tz) / tl;
  if (past > 0 && (path.end !== 'point' || along + past > path.range)) return -1;
  return at;
}

/**
 * The longest stretch of the path within `clearance` of the ground, as two arc
 * distances: where the shot can scar the world. False when it flies high.
 */
export function groundRun(path: ShotPath, ground: (x: number, z: number) => number, clearance: number, out: { from: number; to: number }): boolean {
  const q = path.xyz;
  let along = 0;
  let start = -1;
  let best = -1;
  for (let i = 0; i < PATH_POINTS * 3; i += 3) {
    if (i > 0) along += Math.hypot(q[i] - q[i - 3], q[i + 1] - q[i - 2], q[i + 2] - q[i - 1]);
    if (q[i + 1] - ground(q[i], q[i + 2]) <= clearance) {
      if (start < 0) start = along;
      if (along - start > best) {
        best = along - start;
        out.from = start;
        out.to = along;
      }
    } else start = -1;
  }
  return best >= 0;
}
