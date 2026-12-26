import { touch, touchPath } from '../touch';
import * as THREE from 'three';
import { fresnelShell, groundCrack, lightningRibbon, scrollingNoise, toonFire, waterRibbon, type VfxShape } from './materials';

/**
 * Pooled VFX mesh primitives (#16). Every primitive is preallocated at boot
 * (one shared geometry per kind, one material per pooled mesh so each can
 * carry its own colour ramp and life), so a cast allocates no GPU objects:
 * geometry/material/program counts stay flat however many arts are thrown.
 *
 * Kinds:
 *   arc     crescent slash (sweeps on with `reveal`, erodes from the trailing edge)
 *   ring    shock ring (flat or facing a normal)
 *   disc    soft flash disc
 *   sigil   rune circle (anticipation)
 *   crack   ground fissures with a cooling glow
 *   beam    crossed-quad beam along +Z (length = scale.z)
 *   dome    fresnel hemisphere (impact domes, wards)
 *   orb     fresnel sphere
 *   plume   toon-fire column (rising)
 *   water / bolt / trail   dynamic crossed ribbons along a polyline
 */
export type KitKind = 'arc' | 'ring' | 'disc' | 'sigil' | 'crack' | 'beam' | 'dome' | 'orb' | 'plume';
export type RibbonKind = 'water' | 'bolt' | 'trail';

export interface KitSpawn {
  x: number;
  y: number;
  z: number;
  /** Yaw (rad) about +Y; the default orientation faces +Z. */
  yaw?: number;
  /** Tilt (rad) about the local X axis after yaw (arcs: overhead vs. sideways cuts). */
  pitch?: number;
  /** Roll (rad) about the local Z axis. */
  roll?: number;
  /** Uniform or per-axis scale at birth / at the end. */
  from?: number | readonly [number, number, number];
  to?: number | readonly [number, number, number];
  duration?: number;
  delay?: number;
  /** Fraction of the life after which erosion starts (0..1). */
  erode?: number;
  /** Fraction of the life over which uv.x sweeps on (0 = instant). */
  reveal?: number;
  core?: number;
  mid?: number;
  edge?: number;
  intensity?: number;
  opacity?: number;
  /** Spin about local Y (rad/s). */
  spin?: number;
  /** Upward drift (m/s). */
  rise?: number;
  /** When given, local +Y follows this direction (yaw/pitch/roll ignored). */
  normal?: THREE.Vector3;
  /** It goes with this point (kept by the caller), level with it. */
  on?: THREE.Vector3;
  /** Ease of the scale curve. */
  ease?: 'out' | 'in' | 'linear' | 'back';
}

export interface RibbonSpawn {
  width?: number;
  /** Lateral jitter (m) for bolts. */
  jitter?: number;
  duration?: number;
  delay?: number;
  erode?: number;
  reveal?: number;
  core?: number;
  mid?: number;
  edge?: number;
  intensity?: number;
  opacity?: number;
  /** Ribbon width tapers to 0 at the head (default true for water/trail). */
  taper?: boolean;
}

interface Item {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  active: boolean;
  t: number;
  dur: number;
  delay: number;
  s0x: number;
  s0y: number;
  s0z: number;
  s1x: number;
  s1y: number;
  s1z: number;
  erode: number;
  reveal: number;
  opacity: number;
  spin: number;
  angle: number;
  rise: number;
  y0: number;
  /** Whom it goes with, and how far over them. */
  on: THREE.Vector3 | null;
  over: number;
  ease: number;
  base: THREE.Quaternion;
}

interface Pool {
  items: Item[];
  geometry: THREE.BufferGeometry | null;
  /** Ribbon pools own one dynamic geometry per item. */
  ribbon: boolean;
}

const RIBBON_SEGMENTS = 40;
/**
 * HDR calibration: art tables speak in "bloom units"; this maps them onto the
 * ACES + bloom stack so cores glow without blowing the whole layer to white.
 */
const INTENSITY_SCALE = 0.62;

const _q = new THREE.Quaternion();
const _qy = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _yAxis = new THREE.Vector3(0, 1, 0);
const _t = new THREE.Vector3();
const _s1 = new THREE.Vector3();
const _s2 = new THREE.Vector3();
const _p = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _x = new THREE.Vector3(1, 0, 0);
/** Resampled ribbon spine (preallocated). */
const _spine: THREE.Vector3[] = Array.from({ length: RIBBON_SEGMENTS + 1 }, () => new THREE.Vector3());
const _cum = new Float32Array(256);
const _warm = [new THREE.Vector3(), new THREE.Vector3()];

function ease(kind: number, x: number): number {
  if (kind === 1) return x * x * x;
  if (kind === 2) return x;
  if (kind === 3) {
    const c = 1.9;
    const u = x - 1;
    return 1 + (c + 1) * u * u * u + c * u * u;
  }
  const u = 1 - x;
  return 1 - u * u * u;
}

const EASES = { out: 0, in: 1, linear: 2, back: 3 } as const;

/* ---- shared geometries ----------------------------------------------- */

/** Crescent in XZ centred on +Z: uv.x along the arc, uv.y inner → outer (leading edge). */
function arcGeometry(span = 2.3, inner = 0.5, segments = 32): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const a = -span / 2 + span * u;
    const s = Math.sin(a);
    const c = Math.cos(a);
    pos.push(s * inner, 0, c * inner, s, 0, c);
    uv.push(u, 0, u, 1);
    if (i < segments) {
      const k = i * 2;
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** Flat annulus in XZ: uv.x around, uv.y inner → outer. */
function ringGeometry(inner = 0.72, segments = 64): THREE.BufferGeometry {
  const g = arcGeometry(Math.PI * 2, inner, segments);
  return g;
}

function planeGeometry(): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(1, 1);
  g.rotateX(-Math.PI / 2);
  return g;
}

/** Two crossed quads along +Z (0 → 1), width 1: uv.x along, uv.y across. */
function beamGeometry(): THREE.BufferGeometry {
  const pos = [
    -0.5, 0, 0, 0.5, 0, 0, -0.5, 0, 1, 0.5, 0, 1,
    0, -0.5, 0, 0, 0.5, 0, 0, -0.5, 1, 0, 0.5, 1,
  ];
  const uv = [0, 0, 0, 1, 1, 0, 1, 1, 0, 0, 0, 1, 1, 0, 1, 1];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex([0, 1, 2, 1, 3, 2, 4, 5, 6, 5, 7, 6]);
  return g;
}

/** Two crossed vertical quads, base at y 0, height 1: uv.y up. */
function plumeGeometry(): THREE.BufferGeometry {
  const pos = [
    -0.5, 0, 0, 0.5, 0, 0, -0.5, 1, 0, 0.5, 1, 0,
    0, 0, -0.5, 0, 0, 0.5, 0, 1, -0.5, 0, 1, 0.5,
  ];
  const uv = [0, 0, 1, 0, 0, 1, 1, 1, 0, 0, 1, 0, 0, 1, 1, 1];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex([0, 1, 2, 1, 3, 2, 4, 5, 6, 5, 7, 6]);
  return g;
}

/** A crossed ribbon strip: per segment 4 verts (two strips). */
function ribbonGeometry(): THREE.BufferGeometry {
  const n = RIBBON_SEGMENTS + 1;
  const g = new THREE.BufferGeometry();
  const pos = new THREE.BufferAttribute(new Float32Array(n * 4 * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const uv = new Float32Array(n * 4 * 2);
  const idx: number[] = [];
  for (let i = 0; i < n; i++) {
    const u = i / RIBBON_SEGMENTS;
    for (let k = 0; k < 4; k++) {
      uv[(i * 4 + k) * 2] = u;
      uv[(i * 4 + k) * 2 + 1] = k % 2;
    }
    if (i < RIBBON_SEGMENTS) {
      const a = i * 4;
      const b = a + 4;
      idx.push(a, a + 1, b, a + 1, b + 1, b, a + 2, a + 3, b + 2, a + 3, b + 3, b + 2);
    }
  }
  g.setAttribute('position', pos);
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

export interface KitStats {
  active: number;
  perKind: Record<string, number>;
  spawned: number;
  stolen: number;
}

export class VfxKit {
  readonly root = new THREE.Group();
  /** Screen-space distortion request (world point, strength 0..1). */
  onDistort: ((x: number, y: number, z: number, strength: number) => void) | null = null;

  private readonly pools = new Map<string, Pool>();
  private spawned = 0;
  private stolen = 0;
  private elapsed = 0;
  private disposed = false;

  constructor(scene: THREE.Scene) {
    this.root.name = 'vfx-kit';
    scene.add(this.root);
    const shared = {
      arc: arcGeometry(),
      ring: ringGeometry(),
      plane: planeGeometry(),
      beam: beamGeometry(),
      dome: new THREE.SphereGeometry(1, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2),
      orb: new THREE.SphereGeometry(1, 32, 16),
      plume: plumeGeometry(),
    };
    const scroll = (shape: VfxShape, extra: Partial<Parameters<typeof scrollingNoise>[0]> = {}) => () =>
      scrollingNoise({ shape, ...extra });
    this.addPool('arc', 18, shared.arc, scroll('arc', { scrollA: [-1.6, 0], tileA: [3, 1], hardness: 0.85 }), 24);
    this.addPool('ring', 18, shared.ring, scroll('ring', { scrollA: [0.4, -0.6], tileA: [6, 1], hardness: 0.75 }), 22);
    this.addPool('disc', 10, shared.plane, scroll('disc', { scrollA: [0.2, 0.3], hardness: 0.4 }), 22);
    this.addPool('sigil', 8, shared.plane, scroll('sigil', { hardness: 0.9 }), 21);
    this.addPool('crack', 10, shared.plane, () => groundCrack(), 18);
    this.addPool('beam', 8, shared.beam, scroll('beam', { scrollA: [-3.5, 0], scrollB: [-2.2, 0.3], tileA: [4, 1], hardness: 0.6 }), 23);
    this.addPool('dome', 6, shared.dome, () => fresnelShell({ power: 2.2, fill: 0.12 }), 22);
    this.addPool('orb', 6, shared.orb, () => fresnelShell({ power: 2.2, fill: 0.3 }), 23);
    this.addPool('plume', 12, shared.plume, () => toonFire(), 22);
    this.addPool('water', 12, null, () => waterRibbon(), 21);
    this.addPool('bolt', 28, null, () => lightningRibbon(), 24);
    this.addPool('trail', 10, null, scroll('ribbon', { scrollA: [-2.4, 0], tileA: [3, 1], hardness: 0.8 }), 23);
  }

  private addPool(
    kind: string,
    count: number,
    geometry: THREE.BufferGeometry | null,
    material: () => THREE.ShaderMaterial,
    renderOrder: number,
  ): void {
    const pool: Pool = { items: [], geometry, ribbon: geometry === null };
    for (let i = 0; i < count; i++) {
      const mat = material();
      const mesh = new THREE.Mesh(geometry ?? ribbonGeometry(), mat);
      mesh.name = `vfx-${kind}`;
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = renderOrder;
      mesh.matrixAutoUpdate = true;
      this.root.add(mesh);
      pool.items.push({
        mesh,
        mat,
        active: false,
        t: 0,
        dur: 1,
        delay: 0,
        s0x: 1,
        s0y: 1,
        s0z: 1,
        s1x: 1,
        s1y: 1,
        s1z: 1,
        erode: 0.4,
        reveal: 0,
        opacity: 1,
        spin: 0,
        angle: 0,
        rise: 0,
        y0: 0,
        on: null,
        over: 0,
        ease: 0,
        base: new THREE.Quaternion(),
      });
    }
    this.pools.set(kind, pool);
  }

  /** A free item, or the oldest active one (stolen) when the pool is full. */
  private acquire(kind: string): Item | null {
    if (this.disposed) return null;
    const pool = this.pools.get(kind);
    if (!pool) return null;
    let oldest: Item | null = null;
    let oldestP = -1;
    for (const item of pool.items) {
      if (!item.active) return item;
      const p = item.t / item.dur;
      if (p > oldestP) {
        oldestP = p;
        oldest = item;
      }
    }
    if (oldest) this.stolen++;
    return oldest;
  }

  private prime(item: Item, o: KitSpawn | RibbonSpawn): void {
    const u = item.mat.uniforms;
    if (o.core !== undefined) u.uCore.value.setHex(o.core);
    if (o.mid !== undefined) u.uMid.value.setHex(o.mid);
    if (o.edge !== undefined) u.uEdge.value.setHex(o.edge);
    u.uIntensity.value = (o.intensity ?? 1.6) * INTENSITY_SCALE;
    u.uLife.value = 0;
    if (u.uReveal) u.uReveal.value = (o.reveal ?? 0) > 0 ? 0 : 1;
    item.opacity = o.opacity ?? 1;
    u.uOpacity.value = item.opacity;
    item.active = true;
    item.t = 0;
    item.dur = Math.max(0.02, o.duration ?? 0.6);
    item.delay = o.delay ?? 0;
    item.erode = o.erode ?? 0.4;
    item.reveal = o.reveal ?? 0;
    item.mesh.visible = item.delay <= 0;
    this.spawned++;
  }

  spawn(kind: KitKind, o: KitSpawn): void {
    const item = this.acquire(kind);
    if (!item) return;
    this.prime(item, o);
    const from = o.from ?? 1;
    const to = o.to ?? from;
    if (typeof from === 'number') {
      item.s0x = item.s0y = item.s0z = from;
    } else {
      item.s0x = from[0];
      item.s0y = from[1];
      item.s0z = from[2];
    }
    if (typeof to === 'number') {
      item.s1x = item.s1y = item.s1z = to;
    } else {
      item.s1x = to[0];
      item.s1y = to[1];
      item.s1z = to[2];
    }
    item.spin = o.spin ?? 0;
    item.angle = 0;
    item.rise = o.rise ?? 0;
    item.y0 = o.y;
    item.on = o.on ?? null;
    item.over = o.on ? o.y - o.on.y : 0;
    item.ease = EASES[o.ease ?? 'out'];
    if (o.normal) item.base.setFromUnitVectors(_yAxis, _t.copy(o.normal).normalize());
    else item.base.setFromEuler(_e.set(o.pitch ?? 0, o.yaw ?? 0, o.roll ?? 0, 'YXZ'));
    item.mesh.position.set(o.x, o.y, o.z);
    item.mesh.quaternion.copy(item.base);
    item.mesh.scale.set(item.s0x || 1e-4, item.s0y || 1e-4, item.s0z || 1e-4);
    if (kind !== 'beam') touch(o.x, o.y, o.z, Math.min(9, Math.max(item.s0x, item.s1x) * 0.9));
  }

  /**
   * A ribbon along `points[0..count)`, resampled to a fixed spine. Bolts get
   * lateral jitter; water and trails taper toward the head.
   */
  ribbon(kind: RibbonKind, points: ArrayLike<THREE.Vector3>, count: number, o: RibbonSpawn = {}): void {
    if (count < 2) return;
    const item = this.acquire(kind);
    if (!item) return;
    this.prime(item, o);
    item.s0x = item.s0y = item.s0z = 1;
    item.s1x = item.s1y = item.s1z = 1;
    item.spin = 0;
    item.rise = 0;
    item.y0 = 0;
    item.on = null;
    item.mesh.position.set(0, 0, 0);
    item.mesh.quaternion.identity();
    item.mesh.scale.set(1, 1, 1);
    item.base.identity();
    touchPath(points, count, Math.max(0.7, (o.width ?? 0.5) * 0.8));

    // Cumulative length, then resample by arc length.
    const n = Math.min(count, _cum.length);
    _cum[0] = 0;
    for (let i = 1; i < n; i++) _cum[i] = _cum[i - 1] + points[i].distanceTo(points[i - 1]);
    const total = _cum[n - 1] || 1;
    let seg = 1;
    for (let s = 0; s <= RIBBON_SEGMENTS; s++) {
      const d = (s / RIBBON_SEGMENTS) * total;
      while (seg < n - 1 && _cum[seg] < d) seg++;
      const a = points[seg - 1];
      const b = points[seg];
      const span = _cum[seg] - _cum[seg - 1] || 1;
      _spine[s].copy(a).lerp(b, Math.min(1, Math.max(0, (d - _cum[seg - 1]) / span)));
    }
    const jitter = o.jitter ?? 0;
    if (jitter > 0) {
      for (let s = 1; s < RIBBON_SEGMENTS; s++) {
        const k = Math.sin((s / RIBBON_SEGMENTS) * Math.PI);
        _spine[s].x += (Math.random() - 0.5) * 2 * jitter * k;
        _spine[s].y += (Math.random() - 0.5) * 2 * jitter * k;
        _spine[s].z += (Math.random() - 0.5) * 2 * jitter * k;
      }
    }

    const width = o.width ?? 0.6;
    const taper = o.taper ?? kind !== 'bolt';
    const attr = item.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    for (let s = 0; s <= RIBBON_SEGMENTS; s++) {
      const prev = _spine[Math.max(0, s - 1)];
      const next = _spine[Math.min(RIBBON_SEGMENTS, s + 1)];
      _t.subVectors(next, prev).normalize();
      const ref = Math.abs(_t.y) > 0.85 ? _x : _up;
      _s1.crossVectors(_t, ref).normalize();
      _s2.crossVectors(_t, _s1).normalize();
      const u = s / RIBBON_SEGMENTS;
      const w = (width / 2) * (taper ? Math.min(1, u * 8) * (1 - u * 0.55) : 1);
      const p = _spine[s];
      const base = s * 12;
      _p.copy(p).addScaledVector(_s1, -w);
      arr[base] = _p.x;
      arr[base + 1] = _p.y;
      arr[base + 2] = _p.z;
      _p.copy(p).addScaledVector(_s1, w);
      arr[base + 3] = _p.x;
      arr[base + 4] = _p.y;
      arr[base + 5] = _p.z;
      _p.copy(p).addScaledVector(_s2, -w * 0.8);
      arr[base + 6] = _p.x;
      arr[base + 7] = _p.y;
      arr[base + 8] = _p.z;
      _p.copy(p).addScaledVector(_s2, w * 0.8);
      arr[base + 9] = _p.x;
      arr[base + 10] = _p.y;
      arr[base + 11] = _p.z;
    }
    attr.needsUpdate = true;
  }

  /** Ask the post stack for a screen-space shock ripple. */
  distort(x: number, y: number, z: number, strength: number): void {
    this.onDistort?.(x, y, z, strength);
  }

  update(dt: number, elapsed: number): void {
    if (this.disposed) return;
    this.elapsed = elapsed;
    for (const pool of this.pools.values()) {
      for (const item of pool.items) {
        if (!item.active) continue;
        const u = item.mat.uniforms;
        u.uTime.value = elapsed;
        if (item.delay > 0) {
          item.delay -= dt;
          if (item.delay > 0) continue;
          item.mesh.visible = true;
        }
        item.t += dt;
        const p = item.t / item.dur;
        if (p >= 1) {
          item.active = false;
          item.mesh.visible = false;
          continue;
        }
        const e = ease(item.ease, p);
        if (!pool.ribbon) {
          item.mesh.scale.set(
            Math.max(1e-4, item.s0x + (item.s1x - item.s0x) * e),
            Math.max(1e-4, item.s0y + (item.s1y - item.s0y) * e),
            Math.max(1e-4, item.s0z + (item.s1z - item.s0z) * e),
          );
          if (item.spin !== 0) {
            item.angle += item.spin * dt;
            _qy.setFromAxisAngle(_yAxis, item.angle);
            item.mesh.quaternion.multiplyQuaternions(item.base, _qy);
          }
          if (item.on) item.mesh.position.set(item.on.x, item.on.y + item.over, item.on.z);
          else if (item.rise !== 0) item.mesh.position.y = item.y0 + item.rise * item.t;
        }
        const life = p <= item.erode ? 0 : (p - item.erode) / (1 - item.erode);
        u.uLife.value = life;
        if (u.uReveal && item.reveal > 0) u.uReveal.value = ease(0, Math.min(1, p / item.reveal));
      }
    }
  }

  stats(): KitStats {
    const perKind: Record<string, number> = {};
    let active = 0;
    for (const [kind, pool] of this.pools) {
      let n = 0;
      for (const item of pool.items) if (item.active) n++;
      perKind[kind] = n;
      active += n;
    }
    return { active, perKind, spawned: this.spawned, stolen: this.stolen };
  }

  /** Hide everything (zone change, reset). */
  clear(): void {
    for (const pool of this.pools.values()) {
      for (const item of pool.items) {
        item.active = false;
        item.mesh.visible = false;
      }
    }
  }

  /**
   * Show one of every primitive for a frame so their programs link at boot
   * (no hitch on the first cast).
   */
  warm(at: THREE.Vector3): void {
    _warm[0].copy(at);
    _warm[1].copy(at).y += 1;
    for (const [kind, pool] of this.pools) {
      if (pool.ribbon) this.ribbon(kind as RibbonKind, _warm, 2, { duration: 0.05, opacity: 0.001 });
      else this.spawn(kind as KitKind, { x: at.x, y: at.y, z: at.z, duration: 0.05, opacity: 0.001, from: 0.01 });
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const geometries = new Set<THREE.BufferGeometry>();
    for (const pool of this.pools.values()) {
      for (const item of pool.items) {
        geometries.add(item.mesh.geometry);
        item.mat.dispose();
      }
    }
    for (const g of geometries) g.dispose();
    this.root.removeFromParent();
    this.pools.clear();
  }

  /** Elapsed time of the last update (for art helpers that need a phase). */
  get time(): number {
    return this.elapsed;
  }
}
