import * as THREE from 'three';
import type { WindLoad } from '../../../combat/tempest';
import type { VfxKit } from '../kit/VfxKit';
import type { Matter } from '../matter/Matter';
import type { VolumeParticle, VolumeSpawn } from '../matter/Volumes';

/**
 * Storm, Gale and Solar magic as matter (#101): forked lightning that jumps to
 * the ground and leaves it scorched, a cloud with a lit back and a dark belly,
 * wind you see by what it carries, fire that goes on by itself. Looks only;
 * the rules are `combat/tempest.ts` and `core/TempestArts.ts`.
 */
const TAU = Math.PI * 2;
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
const BOLT = { core: 0xffffff, mid: 0xa8e2ff, edge: 0x4a6dff };
const REEDS = [0xb7b25a, 0x8f9d4c, 0xd2c07c] as const;
const _pts = Array.from({ length: 28 }, () => new THREE.Vector3());
const _fork = Array.from({ length: 3 }, () => new THREE.Vector3());
const _v = new THREE.Vector3();

/* ---- lightning ------------------------------------------------------------ */

/** Short arcs between a point and the air or the ground round it. */
function crackle(kit: VfxKit, x: number, y: number, z: number, n: number, reach: number, down: number, width: number, delay = 0): void {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU;
    const d = reach * rnd(0.5, 1);
    _pts[0].set(x, y, z);
    _pts[1].set(x + Math.cos(a) * d * 0.5, y + rnd(-0.3, 0.3) * reach - down * 0.4, z + Math.sin(a) * d * 0.5);
    _pts[2].set(x + Math.cos(a) * d, y - down * rnd(0.6, 1) + (down > 0 ? 0 : rnd(-0.5, 0.5) * reach), z + Math.sin(a) * d);
    kit.ribbon('bolt', _pts, 3, { width, jitter: reach * 0.12, duration: rnd(0.12, 0.2), delay: delay + i * 0.03, ...BOLT, intensity: 1.05 });
  }
}

/** One leap: a thin jagged trunk that forks, struck twice in the same air. Dark between, so it reads as a line and not a wash. */
export function boltLeap(m: Matter, kit: VfxKit, a: THREE.Vector3, b: THREE.Vector3, s = 1): void {
  const len = a.distanceTo(b);
  const n = Math.max(4, Math.min(14, Math.round(len * 1.1)));
  const kink = Math.min(0.75, 0.16 + len * 0.05);
  for (let k = 0; k < 2; k++) {
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const off = Math.min(1, Math.min(t, 1 - t) * 6) * kink;
      _pts[i].lerpVectors(a, b, t);
      _pts[i].x += rnd(-off, off);
      _pts[i].y += rnd(-off, off) + Math.sin(t * Math.PI) * len * 0.05;
      _pts[i].z += rnd(-off, off);
    }
    // The first stroke is the bright one; the second flickers beside it.
    kit.ribbon('bolt', _pts, n + 1, { width: (k ? 0.12 : 0.22) * s, jitter: 0.1, duration: k ? 0.18 : 0.24, delay: k * 0.11, ...BOLT, intensity: k ? 1 : 1.25 });
    if (k) continue;
    for (let f = 0; f < 3; f++) {
      const from = _pts[1 + Math.floor(Math.random() * (n - 1))];
      _fork[0].copy(from);
      _fork[2].copy(from).add(_v.set(rnd(-1, 1), rnd(-1.1, 0.5), rnd(-1, 1)).multiplyScalar(0.5 + len * 0.11));
      _fork[1].lerpVectors(_fork[0], _fork[2], 0.5).add(_v.set(rnd(-0.25, 0.25), rnd(-0.25, 0.25), rnd(-0.25, 0.25)));
      kit.ribbon('bolt', _fork, 3, { width: 0.08, jitter: 0.12, duration: 0.16, delay: 0.02, ...BOLT, intensity: 1 });
    }
  }
  m.light((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, 0xbfe0ff, 6 * s, 5 + len * 0.6, 0.2, 0.8);
}

/** Charge gathering in the hand before the bolt goes. */
export function boltGather(m: Matter, kit: VfxKit, x: number, y: number, z: number): void {
  crackle(kit, x, y, z, 2, 0.6, 0, 0.09);
  m.light(x, y, z, 0xbfe0ff, 7, 6, 0.14, 0.8);
}

/** A leap has landed: it runs down the body into the ground, which smokes, or into the water, which jumps. */
export function boltLand(m: Matter, kit: VfxKit, x: number, y: number, z: number, ground: number, wet: boolean): void {
  crackle(kit, x, y, z, 3, 1.3, y - ground, 0.1, 0.02);
  m.volumes.spawn({ sheet: 'burst', x, y, z, size: 0.35, grow: 1, life: 0.3, snap: 2.4, from: 0.17, to: 0.8, ramp: 'aether', smoke: 0x7f8c9a, opacity: 0.8 });
  m.light(x, y + 0.6, z, 0xbfe0ff, 8, 9, 0.24, 0.8);
  if (wet) {
    m.water.spray(x, ground + 0.1, z, 46, { speed: 4.6, spread: 0.8, dy: 1.2, radius: 0.5 });
    return;
  }
  m.ground.stamp('char', x, z, 1);
  m.ground.stamp('heat', x, z, 0.6, 0.8);
  for (let i = 0; i < 2; i++) m.volumes.spawn({ sheet: 'puff', x: x + rnd(-0.3, 0.3), y: ground + 0.3, z: z + rnd(-0.3, 0.3), vy: rnd(0.8, 1.4), drag: 0.4, size: 0.4, grow: rnd(1.1, 1.6), life: rnd(1.1, 1.7), delay: 0.12 + i * 0.1, from: 0.25, fadeIn: 0.2, fadeOut: 0.7, opacity: 0.45, smoke: 0x4d4744, heat: 0, airy: 1 });
}

/** Raised stone took the bolt: it spreads over the face of it and stops. */
export function boltGrounded(m: Matter, kit: VfxKit, x: number, y: number, z: number, ground: number): void {
  crackle(kit, x, y, z, 5, 1.5, y - ground, 0.16);
  for (let i = 0; i < 10; i++) {
    const a = Math.random() * TAU;
    m.flakes.spawn({ kind: 'stone', x, y, z, vx: Math.cos(a) * rnd(1, 4), vy: rnd(1, 4), vz: Math.sin(a) * rnd(1, 4), size: rnd(0.05, 0.14), life: rnd(0.8, 1.4), color: 0x8d7a62 });
  }
  m.light(x, y, z, 0xbfe0ff, 8, 8, 0.2, 0.8);
}

/* ---- Storm Cloud ---------------------------------------------------------- */

/**
 * One handful of the cloud (call about 16 times a second). `u` 0–1: how far it
 * has gathered: it comes in from outside, turning, and thickens.
 */
export function cloudPuffs(m: Matter, x: number, y: number, z: number, r: number, u: number, left: number): void {
  const inward = 1 - u;
  for (let i = 0; i < 2; i++) {
    const a = Math.random() * TAU;
    const d = r * 0.88 * Math.sqrt(Math.random()) * (1 + inward * 0.8);
    // Two storeys: a wide dark belly, and heaps on top the sun still reaches.
    const top = Math.random() < 0.42;
    const h = top ? rnd(0.6, 1.5) * (1 - (0.5 * d) / (r * 1.9)) : rnd(-0.35, 0.2);
    const size = (top ? rnd(3.4, 4.6) : rnd(4.6, 6.2)) * (0.7 + 0.3 * u);
    const life = Math.min(left, rnd(1.9, 2.8));
    if (life < 0.35) continue;
    m.volumes.spawn({
      sheet: 'puff', x: x + Math.cos(a) * d, y: y + h, z: z + Math.sin(a) * d, vx: -Math.cos(a) * inward * 4.4 - Math.sin(a) * (0.7 + inward * 4), vz: -Math.sin(a) * inward * 4.4 + Math.cos(a) * (0.7 + inward * 4), vy: 0, drag: 0.7,
      size: size * 0.75, grow: size * 1.25, life, from: 0.34, to: 0.62, snap: 1, fadeIn: 0.25, fadeOut: 0.35, opacity: top ? 0.8 : 0.95, smoke: top ? 0x5c6470 : 0x2a2f38, heat: 0, spin: rnd(-0.25, 0.25), aspect: top ? 0.8 : 0.55,
    });
  }
}

/** Lightning inside the cloud: it lights up from within, and a short arc shows at its edge. */
export function cloudFlicker(m: Matter, kit: VfxKit, x: number, y: number, z: number, r: number): void {
  const a = Math.random() * TAU;
  const d = r * rnd(0.1, 0.65);
  const px = x + Math.cos(a) * d;
  const pz = z + Math.sin(a) * d;
  m.volumes.spawn({ sheet: 'burst', x: px, y: y - 0.1, z: pz, size: 1.2, grow: 2.6, life: 0.24, from: 0.2, to: 0.7, snap: 2, ramp: 'aether', smoke: 0x6f7f92, opacity: 0.55 });
  m.light(px, y - 1.1, pz, 0xa8ccff, 16, 13, 0.2, 0.9);
  _pts[0].set(px, y - 0.2, pz);
  _pts[1].set(px + rnd(-1.6, 1.6), y - rnd(0.3, 0.9), pz + rnd(-1.6, 1.6));
  _pts[2].set(px + rnd(-3, 3), y - rnd(0.1, 0.7), pz + rnd(-3, 3));
  kit.ribbon('bolt', _pts, 3, { width: 0.13, jitter: 0.35, duration: 0.18, ...BOLT, intensity: 1.5 });
}

/** The tell of a strike: a thread feels its way down, and the ground under it answers. */
export function cloudFeeler(kit: VfxKit, fromX: number, y: number, fromZ: number, x: number, ground: number, z: number, u: number): void {
  const reach = 0.45 + 0.4 * u;
  for (let i = 0; i < 6; i++) {
    const t = (i / 5) * reach;
    _pts[i].set(fromX + (x - fromX) * t, y + (ground - y) * t, fromZ + (z - fromZ) * t);
  }
  kit.ribbon('bolt', _pts, 6, { width: 0.07, jitter: 0.35, duration: 0.1, ...BOLT, intensity: 1.2 });
  crackle(kit, x, ground + 0.15 + u * 0.5, z, 2, 0.8, 0, 0.06);
}

/* ---- wind ----------------------------------------------------------------- */

const LOOK: Record<WindLoad, { smoke: number; opacity: number }> = {
  air: { smoke: 0xc3cdbf, opacity: 0.34 },
  dust: { smoke: 0xb08d60, opacity: 0.62 },
  fire: { smoke: 0x33291f, opacity: 0.85 },
  water: { smoke: 0xc4dae4, opacity: 0.42 },
};

/**
 * A standing column of moving air, drawn by what goes round in it. The owner
 * moves it (`x`, `y`, `z`) and calls `emit` every step; what it has taken on
 * (`load`) changes its body, colour and light. Particles ride it until `release`.
 */
export class WindColumn {
  x = 0;
  y = 0;
  z = 0;
  height = 6;
  /** Radius at the foot and at the top (m). */
  foot = 0.8;
  crown = 2.6;
  /** Radians per second, and the speed things rise in it (m/s). */
  spin = 8;
  rise = 6;
  /** How steep the streaks stand: low, they wrap round it; high, they go straight up. */
  steep = 0.22;
  load: WindLoad = 'air';
  /** 0–1: how much of it is there. */
  strength = 0;
  private free = false;
  private due = 0;
  private streamDue = 0;
  private lightDue = 0;
  private turn = 0;
  private readonly spawn: VolumeSpawn;

  constructor(private readonly m: Matter) {
    this.spawn = { sheet: 'puff', x: 0, y: 0, z: 0, size: 1, life: 1, follow: this.carry };
  }

  /** `rx`: share of the radius, `rz`: angle (a volume uses them only while it rolls). */
  private readonly carry = (p: VolumeParticle, dt: number): boolean => {
    // Torn out of it by another wind: let go.
    if (p.roll !== 0) return true;
    const h = Math.max(0, Math.min(1, (p.y - this.y) / this.height));
    const r = this.radius(h) * p.rx;
    const speed = this.spin * (1.2 - 0.45 * h);
    if (this.free) {
      if (p.mark !== -2) {
        p.mark = -2;
        p.vx = -Math.sin(p.rz) * speed * r * 0.5 + Math.cos(p.rz) * 2;
        p.vz = Math.cos(p.rz) * speed * r * 0.5 + Math.sin(p.rz) * 2;
        p.vy *= 0.3;
        p.drag = 1.8;
      }
      return true;
    }
    p.rz += speed * dt;
    const c = Math.cos(p.rz);
    const s = Math.sin(p.rz);
    p.x = this.axisX(h) + c * r;
    p.z = this.axisZ(h) + s * r;
    p.vx = p.vz = 0;
    p.ax = -s;
    p.ay = this.steep;
    p.az = c;
    return true;
  };

  private radius(h: number): number {
    return (this.foot + (this.crown - this.foot) * h ** 1.35) * (0.4 + 0.6 * this.strength);
  }

  /** The column sways: its waist wanders off the foot. */
  private axisX(h: number): number {
    return this.x + Math.sin(this.turn * 1.3 + h * 2.6) * 0.42 * h * (this.spin > 6 ? 1 : 0.3);
  }

  private axisZ(h: number): number {
    return this.z + Math.cos(this.turn * 1.1 + h * 2.2) * 0.42 * h * (this.spin > 6 ? 1 : 0.3);
  }

  private put(sheet: VolumeSpawn['sheet'], h: number, share: number, size: number, grow: number, life: number): VolumeSpawn {
    const o = this.spawn;
    const a = Math.random() * TAU;
    o.sheet = sheet;
    o.y = this.y + h * this.height;
    o.rx = share;
    o.rz = a;
    o.x = this.axisX(h) + Math.cos(a) * this.radius(h) * share;
    o.z = this.axisZ(h) + Math.sin(a) * this.radius(h) * share;
    o.ax = -Math.sin(a);
    o.ay = this.steep;
    o.az = Math.cos(a);
    o.size = size;
    o.grow = grow;
    o.life = life;
    o.vy = this.rise * rnd(0.7, 1.15);
    o.drag = 0;
    o.align = sheet === 'jet' ? 'along' : 'free';
    o.aspect = 1;
    o.ramp = 'fire';
    o.heat = 0;
    o.glow = 1;
    o.from = 0.25;
    o.to = 1;
    o.snap = 1.2;
    o.fps = 50;
    o.fadeIn = 0.22;
    o.fadeOut = 0.5;
    o.spin = 0;
    o.smoke = LOOK[this.load].smoke;
    o.opacity = LOOK[this.load].opacity * this.strength;
    return o;
  }

  /** A new column, or the old one again. */
  begin(x: number, y: number, z: number): void {
    this.x = x;
    this.y = y;
    this.z = z;
    this.free = false;
    this.strength = 0;
    this.load = 'air';
    this.due = this.streamDue = this.lightDue = 0;
  }

  /** Everything in it is let go and drifts off. */
  release(): void {
    this.free = true;
  }

  emit(dt: number): void {
    if (this.strength <= 0.02) return;
    this.turn += dt * this.spin * 0.25;
    this.due -= dt;
    this.streamDue -= dt;
    this.lightDue -= dt;
    if (this.load === 'water' && this.streamDue <= 0 && this.strength > 0.5) {
      this.streamDue = 0.12;
      this.water();
    }
    if (this.lightDue <= 0 && this.load === 'fire') {
      this.lightDue = 0.24;
      this.m.light(this.x, this.y + this.height * 0.4, this.z, 0xff8a3a, 26 * this.strength, 15, 0.42, 0.4);
    }
    // Two rounds a step at most, however long the step was.
    for (let i = 0; this.due <= 0 && i < 3; i++) {
      this.due += 0.02;
      this.round();
    }
  }

  private round(): void {
    const v = this.m.volumes;
    const { load } = this;
    const fire = load === 'fire';
    // Most of it starts low, where the ground is torn at, and climbs.
    const h = Math.random() ** 1.7 * 0.8;
    if (fire) {
      // Tongues torn along by the turn, white-gold low down, and the smoke they end in.
      const o = this.put('jet', h * 0.85, rnd(0.55, 1), rnd(1.5, 2.1), rnd(2.4, 3.3), rnd(0.4, 0.65));
      o.aspect = 0.58;
      o.heat = 1 - h * 0.35;
      o.glow = 1.05;
      o.fps = 64;
      v.spawn(o);
      const up = this.put('burst', h * 0.5, rnd(0.1, 0.7), 1, rnd(1.8, 2.7), rnd(0.6, 0.95));
      up.from = 0.18;
      up.snap = 1.3;
      up.heat = 1;
      v.spawn(up);
      if (Math.random() < 0.45) {
        const s = this.put('puff', rnd(0.65, 0.95), rnd(0.5, 1.05), 1.5, rnd(2.6, 3.6), rnd(0.9, 1.4));
        s.opacity = 0.6 * this.strength;
        v.spawn(s);
      }
    } else {
      const wide = 0.75 + h * 0.6;
      v.spawn(this.put('puff', h, rnd(0.55, 1), rnd(1, 1.4) * wide, rnd(1.7, 2.4) * wide, rnd(0.6, 0.95)));
      if (load === 'dust' && Math.random() < 0.6) v.spawn(this.put('puff', h * 0.7, rnd(0.1, 0.5), 1.1, rnd(1.7, 2.3), rnd(0.6, 0.9)));
      for (let i = 0; load !== 'water' && i < 2; i++) {
        // Streaks: the only thing that shows how fast it turns.
        const at = rnd(0.02, 0.72);
        const j = this.put('jet', at, rnd(0.9, 1.12), rnd(1.4, 2) * (0.7 + at * 0.6), rnd(2.2, 3) * (0.7 + at * 0.6), rnd(0.28, 0.46));
        j.aspect = 0.2;
        j.opacity = 0.45 * this.strength;
        j.smoke = load === 'dust' ? 0xcaa877 : 0xdfe8dd;
        v.spawn(j);
      }
    }
    this.skirt();
  }

  /** Where it stands: the ground is torn at and thrown outward, or the air streams in. */
  private skirt(): void {
    const { m, load } = this;
    const a = Math.random() * TAU;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const r = this.foot * rnd(0.9, 1.4);
    const x = this.x + c * r;
    const z = this.z + s * r;
    const v = this.spin * 0.55 * this.strength;
    if (Math.random() < 0.4) {
      m.volumes.spawn({ sheet: 'puff', x, y: this.y + 0.25, z, vx: -s * v + c * 1.6, vz: c * v + s * 1.6, vy: rnd(0.3, 1), drag: 2.2, size: 0.6, grow: rnd(1.4, 2), life: rnd(0.7, 1.1), from: 0.15, snap: 1.4, fadeOut: 0.65, opacity: 0.5 * this.strength, smoke: load === 'water' ? 0xd2e4ec : load === 'fire' ? 0x4a3c30 : 0xb09468, heat: 0 });
    }
    if (load === 'water') {
      m.water.spray(x, this.y + 0.15, z, 9, { speed: 5.5, spread: 0.7, dx: -s * 0.9 + c * 0.4, dy: 0.8, dz: c * 0.9 + s * 0.4, radius: 0.4 });
      return;
    }
    if (Math.random() > 0.3) return;
    const kind = load === 'air' ? 'reed' : 'stone';
    const w = this.spin * r;
    m.flakes.spawn({
      kind, x, y: this.y + rnd(0.1, this.height * 0.5), z, vx: -s * w * 0.8, vz: c * w * 0.8, vy: this.rise * rnd(0.6, 1.3), size: kind === 'reed' ? rnd(0.16, 0.34) : rnd(0.05, 0.15), life: rnd(0.9, 1.7),
      color: load === 'fire' ? 0xff7a2a : kind === 'reed' ? REEDS[Math.floor(Math.random() * 3)] : 0x8f7350,
    });
  }

  /** Ropes of water winding up the outside, and a thick one inside. */
  private water(): void {
    const n = 26;
    const start = this.turn * 4;
    for (let rope = 0; rope < 3; rope++) {
      const inner = rope === 2;
      const a0 = start + rope * Math.PI;
      for (let i = 0; i < n; i++) {
        const h = (i / (n - 1)) * (inner ? 0.95 : 0.86);
        const a = a0 + h * (inner ? 9 : 7.4);
        const r = this.radius(h) * (inner ? 0.16 : 0.92);
        _pts[i].set(this.axisX(h) + Math.cos(a) * r, this.y + h * this.height * Math.max(0.3, this.strength), this.axisZ(h) + Math.sin(a) * r);
      }
      this.m.waterStream(_pts, n, (inner ? 0.72 : 0.27) * (0.5 + 0.5 * this.strength), 0.36, { run: 0.08, foam: inner ? 0.8 : 1.3, body: inner ? 1 : 0.8 });
    }
    this.m.water.spray(this.x, this.y + this.height * 0.85, this.z, 14, { speed: 5, spread: 1.4, dy: 0.3, radius: this.crown * 0.8 });
  }
}

/** Steam, mist and smoke near a column are drawn in, wound round it and carried up. Fire leans in. */
export function whirl(m: Matter, x: number, y: number, z: number, reach: number, spin: number, rise: number, dt: number): void {
  const k = 1 - Math.exp(-4 * dt);
  for (const p of m.volumes.live) {
    if (p.airy === 0) continue;
    const dx = p.x - x;
    const dz = p.z - z;
    const d = Math.hypot(dx, dz);
    if (d > reach || d < 0.05 || p.y > y + 9) continue;
    const near = 1 - d / reach;
    const ix = -dx / d;
    const iz = -dz / d;
    if (p.airy === 2) {
      p.ax += (ix * 0.9 * near - p.ax * 0.2) * k;
      p.az += (iz * 0.9 * near - p.az * 0.2) * k;
      continue;
    }
    p.drag = 0;
    p.roll = 0;
    const turn = spin * (0.4 + near);
    p.vx += (iz * turn + ix * 3.4 * (d > 1.6 ? 1 : -0.2) - p.vx) * k;
    p.vz += (-ix * turn + iz * 3.4 * (d > 1.6 ? 1 : -0.2) - p.vz) * k;
    p.vy += (rise * (0.3 + near) - p.vy) * k;
  }
}

/** Updraft's tell: air runs in along the ground from all sides. `u` 0–1; call it a few times. */
export function updraftGather(m: Matter, x: number, y: number, z: number, r: number, u: number): void {
  const n = 9;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + u * 1.7 + rnd(-0.2, 0.2);
    const c = Math.cos(a);
    const s = Math.sin(a);
    const d = r * rnd(1.5, 1.9);
    m.volumes.spawn({ sheet: 'jet', x: x + c * d, y: y + rnd(0.2, 0.5), z: z + s * d, vx: -c * r * 3.6 - s * 2, vz: -s * r * 3.6 + c * 2, drag: 1.4, align: 'along', ax: -c, ay: 0, az: -s, size: 1.3, grow: 2.3, aspect: 0.3, life: 0.42, fadeIn: 0.2, fadeOut: 0.5, opacity: 0.55, smoke: 0xd3c7a8, heat: 0, fps: 60 });
    if (i % 3 === 0) m.flakes.spawn({ kind: 'reed', x: x + c * d, y: y + 0.15, z: z + s * d, vx: -c * r * 3, vy: 1.4, vz: -s * r * 3, size: rnd(0.16, 0.3), life: 0.9, color: REEDS[i % 3] });
  }
}

/** Someone falls out of an Updraft. */
export function fallLand(m: Matter, x: number, y: number, z: number): void {
  m.dustRing(x, y, z, 1.3, 0xa58c68, 9, 1.3);
  for (let i = 0; i < 8; i++) {
    const a = Math.random() * TAU;
    m.flakes.spawn({ kind: 'stone', x, y: y + 0.1, z, vx: Math.cos(a) * rnd(1, 4), vy: rnd(2, 5), vz: Math.sin(a) * rnd(1, 4), size: rnd(0.05, 0.14), life: rnd(0.8, 1.4), color: 0x86694a });
  }
}

/* ---- Wildfire ------------------------------------------------------------- */

/** The fire running along the ground to where it was thrown. */
export function fireRun(m: Matter, x: number, y: number, z: number, dx: number, dz: number): void {
  m.volumes.spawn({ sheet: 'jet', x, y: y + 0.4, z, vx: dx * 9, vz: dz * 9, vy: 0.8, drag: 3, align: 'along', ax: dx, ay: 0, az: dz, size: 1.6, grow: 2.8, aspect: 0.55, life: rnd(0.35, 0.55), fadeOut: 0.55, ramp: 'fire', smoke: 0x33291f, fps: 64 });
  m.volumes.spawn({ sheet: 'flame', x, y: y - 0.1, z, size: 0.7, grow: rnd(1, 1.5), life: rnd(0.5, 0.9), align: 'up', ax: dx * 0.5, az: dz * 0.5, fadeIn: 0.1, fadeOut: 0.5, smoke: 0x2c2420, airy: 2 });
  m.ground.stamp('char', x, z, 0.8);
  m.ground.stamp('heat', x, z, 0.55, 0.9);
}

/** Where it lands: low and wide, thrown on along the ground rather than up. */
export function fireLand(m: Matter, x: number, y: number, z: number, r: number, dx: number, dz: number): void {
  for (let i = 0; i < 13; i++) {
    const a = Math.atan2(dx, dz) + rnd(-1.5, 1.5);
    const v = r * rnd(1.4, 3);
    m.volumes.spawn({ sheet: 'burst', x: x + rnd(-0.4, 0.4) * r, y: y + 0.4, z: z + rnd(-0.4, 0.4) * r, vx: Math.sin(a) * v, vz: Math.cos(a) * v, vy: rnd(0.6, 2.6), drag: 2.8, size: r * 0.5, grow: r * rnd(1.1, 1.7), life: rnd(0.6, 1), delay: rnd(0, 0.06), from: 0.17, snap: 1.7, smoke: 0x33291f });
  }
  m.groundFire(x, y, z, r * 0.9, 2);
}

/** One more metre catches: a lick thrown the way the fire came, and sparks off it. */
export function fireCatch(m: Matter, x: number, y: number, z: number, dx: number, dz: number, wind: number): void {
  const v = 1.2 + wind * 5;
  m.volumes.spawn({ sheet: 'flame', x, y: y - 0.1, z, size: 0.7, grow: rnd(1.4, 2.1) + wind * 0.5, life: rnd(0.8, 1.2), align: 'up', ax: dx * (0.2 + wind * 0.8), az: dz * (0.2 + wind * 0.8), aspect: rnd(1, 1.3), fadeIn: 0.12, fadeOut: 0.45, smoke: 0x2c2420, airy: 2, fps: rnd(34, 46), follow: m.snuff });
  if (wind > 0.1) m.volumes.spawn({ sheet: 'jet', x, y: y + 0.55, z, vx: dx * v, vz: dz * v, vy: 0.5, drag: 1.6, align: 'along', ax: dx, ay: 0.12, az: dz, size: 1.3, grow: rnd(2.2, 3), aspect: 0.5, life: rnd(0.35, 0.6), fadeOut: 0.55, smoke: 0x33291f, fps: 60, opacity: 0.8 });
  if (Math.random() < 0.6) m.flakes.spawn({ kind: 'reed', x, y: y + 0.4, z, vx: dx * v * 0.8 + rnd(-0.6, 0.6), vy: rnd(1.6, 3.4), vz: dz * v * 0.8 + rnd(-0.6, 0.6), size: rnd(0.07, 0.14), life: rnd(0.8, 1.6), color: 0xff7a2a });
}

/** Smoke standing over a burning field, leaning with the wind. */
export function fireSmoke(m: Matter, x: number, y: number, z: number, wx: number, wz: number, wind: number): void {
  m.volumes.spawn({ sheet: 'puff', x, y: y + rnd(1.1, 1.8), z, vy: rnd(1.1, 2), drag: 0.25, kx: wx * wind * 4.5, kz: wz * wind * 4.5, size: 0.9, grow: rnd(2.6, 3.8), life: rnd(1.6, 2.5), from: 0.2, snap: 1.2, fadeIn: 0.25, fadeOut: 0.65, opacity: 0.42, smoke: 0x40372f, heat: 0, airy: 1 });
}
