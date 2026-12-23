import * as THREE from 'three';
import type { HexSeat } from '../../combat/hexCells';

/**
 * Hexagons of light (#104): the magic guards are allowed to glow
 * (docs/ART_BIBLE.md → Magic guards). A panel is a set of cells that light up
 * one by one, flare where they are struck while the flare runs on through
 * their neighbours, and go out into drifting outlines and motes. Everything is
 * one instanced draw, made at boot.
 */
const PANELS = 5;
const CELLS = 112;
const BITS = 460;
const SHOTS = 6;
const CAPACITY = PANELS * CELLS + BITS + SHOTS * 3;
const HITS = 4;
/** A struck cell's flare runs outward this fast (m/s) and dies away (1/s). */
const WAVE = 6.5;
const FADE = 4.2;
const LIT = 0.16;
const TAU = Math.PI * 2;
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);

const VERT = /* glsl */ `
  attribute vec4 aLook;
  attribute vec3 aTint;
  varying vec2 vP;
  varying vec4 vLook;
  varying vec3 vTint;
  void main() {
    // A quarter wider than the cell, for the light that spills over its rim.
    vP = position.xy * 1.3;
    vLook = aLook;
    vTint = aTint;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(vP, 0.0, 1.0);
  }
`;

const FRAG = /* glsl */ `
  uniform float uTime;
  varying vec2 vP;
  varying vec4 vLook;
  varying vec3 vTint;
  void main() {
    vec2 q = abs(vP);
    // Distance in from the flat sides of a hexagon standing on its point.
    float s = 0.866 - max(q.x, q.x * 0.5 + q.y * 0.866);
    float aa = fwidth(s) * 1.2;
    float edge = vLook.x;
    float fill = vLook.y;
    float flare = vLook.z;
    float inside = smoothstep(-aa, aa, s - 0.02);
    float rim = smoothstep(0.042 + aa, 0.0, abs(s - 0.055));
    float inner = smoothstep(0.014 + aa, 0.0, abs(s - 0.19)) * 0.4;
    float spill = exp(-abs(s - 0.05) * 7.0);
    float glass = inside * (0.05 + 0.42 * exp(-s * 6.5));
    // A slow sheen crosses the cells, each a little apart from the next.
    float sheen = pow(0.5 + 0.5 * sin(vP.x * 2.2 + vP.y * 3.4 - uTime * 2.6 + vLook.w * 6.283), 6.0) * inside * 0.35;
    float line = (rim * 1.75 + inner + spill * 0.26) * edge;
    vec3 color = vTint * (line + (glass + sheen) * fill * 1.15) + mix(vTint, vec3(1.0), 0.7) * (inside * 1.25 + spill * 0.8 + rim * 1.2) * flare;
    // A little cover, so white light still stands out before a sunlit field.
    float cover = clamp(rim * edge * 0.75 + inside * fill * 0.12 + inside * flare * 0.5, 0.0, 0.9);
    // The quad ends before the spill does.
    float bound = smoothstep(-0.26, -0.12, s);
    if (bound * (line + fill + flare) < 0.004) discard;
    gl_FragColor = vec4(color * bound, cover * bound);
  }
`;

/** How a panel looks when nothing touches it. */
export interface HexLook {
  tint: number;
  /** Strength of the outline and of the glass in it. */
  edge?: number;
  fill?: number;
}

export interface HexRaise extends HexLook {
  /** Where the first cell lights, in the panel's frame, and how fast the rest follow (m/s). */
  from?: readonly [number, number, number];
  speed?: number;
}

interface Hit {
  t: number;
  strength: number;
  x: number;
  y: number;
  z: number;
}

interface Panel {
  seats: readonly HexSeat[];
  live: boolean;
  t: number;
  /** Seconds since it began to go out; −1 while it stands. */
  ending: number;
  readonly at: THREE.Vector3;
  yaw: number;
  readonly tint: THREE.Color;
  readonly base: THREE.Color;
  edge: number;
  fill: number;
  /** When each cell lights, and when it goes out (from `ending`; −1 is gone). */
  readonly on: Float32Array;
  readonly off: Float32Array;
  readonly flare: Float32Array;
  /** 0 whole … 1 about to break. */
  readonly worn: Float32Array;
  readonly hits: Hit[];
}

interface Bit {
  live: boolean;
  t: number;
  life: number;
  size: number;
  /** An outline (0) or a mote, filled (1). */
  mote: boolean;
  bright: number;
  rise: number;
  drag: number;
  spin: number;
  readonly pos: THREE.Vector3;
  readonly vel: THREE.Vector3;
  readonly axis: THREE.Vector3;
  readonly q: THREE.Quaternion;
  readonly tint: THREE.Color;
}

interface Shot {
  live: boolean;
  t: number;
  shed: number;
  readonly pos: THREE.Vector3;
}

const _m = new THREE.Matrix4();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _p = new THREE.Vector3();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _spin = new THREE.Quaternion();
const _e = new THREE.Euler();
const _c = new THREE.Color();
export const HEX_WHITE = 0xcfe4ff;

export class HexLight {
  readonly mesh: THREE.InstancedMesh;
  private readonly material: THREE.ShaderMaterial;
  private readonly look: THREE.InstancedBufferAttribute;
  private readonly tint: THREE.InstancedBufferAttribute;
  private readonly panels: Panel[] = [];
  private readonly bits: Bit[] = [];
  private readonly shots: Shot[] = [];
  private nextBit = 0;
  private n = 0;
  private warming = false;

  constructor() {
    const quad = new THREE.PlaneGeometry(2, 2);
    this.look = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.tint = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 3), 3).setUsage(THREE.DynamicDrawUsage);
    quad.setAttribute('aLook', this.look);
    quad.setAttribute('aTint', this.tint);
    this.material = new THREE.ShaderMaterial({
      name: 'vfx-hexlight',
      uniforms: { uTime: { value: 0 } },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      // Premultiplied: light added, with a little of the ground behind held back.
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      toneMapped: false,
    });
    this.mesh = new THREE.InstancedMesh(quad, this.material, CAPACITY);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.name = 'hex-light';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 18;
    this.mesh.count = 0;
    this.mesh.visible = false;
    for (let i = 0; i < PANELS; i++) {
      this.panels.push({
        seats: [], live: false, t: 0, ending: -1, at: new THREE.Vector3(), yaw: 0, tint: new THREE.Color(), base: new THREE.Color(), edge: 1, fill: 1,
        on: new Float32Array(CELLS), off: new Float32Array(CELLS), flare: new Float32Array(CELLS), worn: new Float32Array(CELLS),
        hits: Array.from({ length: HITS }, () => ({ t: 99, strength: 0, x: 0, y: 0, z: 0 })),
      });
    }
    for (let i = 0; i < BITS; i++) {
      this.bits.push({ live: false, t: 0, life: 1, size: 0.1, mote: false, bright: 1, rise: 0, drag: 0, spin: 0, pos: new THREE.Vector3(), vel: new THREE.Vector3(), axis: new THREE.Vector3(), q: new THREE.Quaternion(), tint: new THREE.Color() });
    }
    for (let i = 0; i < SHOTS; i++) this.shots.push({ live: false, t: 0, shed: 0, pos: new THREE.Vector3() });
  }

  /* ---- panels ------------------------------------------------------------------ */

  /** Light a panel's cells one after another. Returns its handle; the oldest gives way. */
  raise(seats: readonly HexSeat[], at: THREE.Vector3, yaw: number, o: HexRaise): number {
    let id = this.panels.findIndex((p) => !p.live);
    if (id < 0) id = this.panels.reduce((best, p, i) => (p.t > this.panels[best].t ? i : best), 0);
    const p = this.panels[id];
    p.seats = seats;
    p.live = true;
    this.mesh.visible = true;
    p.t = 0;
    p.ending = -1;
    p.at.copy(at);
    p.yaw = yaw;
    p.tint.setHex(o.tint);
    p.base.copy(p.tint);
    p.edge = o.edge ?? 1;
    p.fill = o.fill ?? 1;
    const [x, y, z] = o.from ?? [0, 1, 0];
    const speed = o.speed ?? 12;
    seats.forEach((c, i) => {
      p.on[i] = Math.hypot(c.x - x, c.y - y, c.z - z) / speed;
      p.off[i] = Infinity;
      p.flare[i] = 0;
      p.worn[i] = 0;
    });
    for (const h of p.hits) h.t = 99;
    return id;
  }

  /** Keep a panel before someone who moves. */
  place(id: number, at: THREE.Vector3, yaw?: number): void {
    const p = this.panels[id];
    if (!p?.live || p.ending >= 0) return;
    p.at.copy(at);
    if (yaw !== undefined) p.yaw = yaw;
  }

  /** Change what a panel is lit with (what ran into it), eased over a moment. */
  recolor(id: number, look: HexLook): void {
    const p = this.panels[id];
    if (!p) return;
    p.base.setHex(look.tint);
    p.edge = look.edge ?? p.edge;
    p.fill = look.fill ?? p.fill;
  }

  /** Something meets it at a world point: that cell flares and the flare runs on. */
  strike(id: number, x: number, y: number, z: number, strength = 1): void {
    const p = this.panels[id];
    if (!p?.live) return;
    let h = p.hits[0];
    for (const other of p.hits) if (other.t > h.t) h = other;
    const c = Math.cos(p.yaw);
    const s = Math.sin(p.yaw);
    const dx = x - p.at.x;
    const dz = z - p.at.z;
    h.t = 0;
    h.strength = strength;
    h.x = dx * c - dz * s;
    h.y = y - p.at.y;
    h.z = dx * s + dz * c;
    // On the panel itself, wherever the blow really landed.
    let best = Infinity;
    let on = -1;
    for (let i = 0; i < p.seats.length; i++) {
      const seat = p.seats[i];
      const d = Math.hypot(seat.x - h.x, seat.y - h.y, seat.z - h.z);
      if (d < best) (best = d), (on = i);
    }
    if (on >= 0) {
      h.x = p.seats[on].x;
      h.y = p.seats[on].y;
      h.z = p.seats[on].z;
    }
  }

  /** How near a cell is to breaking, 0–1: it burns unevenly. */
  wear(id: number, cell: number, worn: number): void {
    const p = this.panels[id];
    if (p) p.worn[cell] = worn;
  }

  /** One cell goes out. */
  breakCell(id: number, cell: number, force = 1): void {
    const p = this.panels[id];
    if (!p?.live || p.off[cell] < 0 || cell >= p.seats.length) return;
    p.off[cell] = -1;
    this.shed(p, cell, force);
  }

  /** The whole panel goes out, cell by cell from a world point (or from everywhere at once, unevenly). */
  end(id: number, from: THREE.Vector3 | null = null, speed = 9): void {
    const p = this.panels[id];
    if (!p?.live || p.ending >= 0) return;
    p.ending = 0;
    for (let i = 0; i < p.seats.length; i++) {
      if (p.off[i] < 0) continue;
      const wait = from ? this.cellAt(p, i, _p).distanceTo(from) / speed : rnd(0, 0.16);
      p.off[i] = wait + rnd(0, 0.05);
    }
  }

  standing(id: number): boolean {
    const p = this.panels[id];
    return Boolean(p?.live) && p.ending < 0;
  }

  private cellAt(p: Panel, i: number, out: THREE.Vector3): THREE.Vector3 {
    const seat = p.seats[i];
    const c = Math.cos(p.yaw);
    const s = Math.sin(p.yaw);
    return out.set(p.at.x + seat.x * c + seat.z * s, p.at.y + seat.y, p.at.z - seat.x * s + seat.z * c);
  }

  /** A cell's own basis in the world, into `_m` at `scale`. */
  private cellMatrix(p: Panel, i: number, scale: number): THREE.Matrix4 {
    const seat = p.seats[i];
    const c = Math.cos(p.yaw);
    const s = Math.sin(p.yaw);
    _x.set(seat.tx * c + seat.tz * s, seat.ty, -seat.tx * s + seat.tz * c);
    _z.set(seat.nx * c + seat.nz * s, seat.ny, -seat.nx * s + seat.nz * c);
    _y.crossVectors(_z, _x);
    this.cellAt(p, i, _p);
    _m.makeBasis(_x, _y, _z);
    _m.scale(_s.setScalar(scale));
    return _m.setPosition(_p);
  }

  /** What is left of a cell: its outline, drifting off and turning, and a few motes. */
  private shed(p: Panel, i: number, force: number): void {
    const seat = p.seats[i];
    this.cellMatrix(p, i, 1);
    _q.setFromRotationMatrix(_m);
    const out = rnd(0.35, 1.1) * force;
    _v.copy(_z).multiplyScalar(out).addScaledVector(_x, rnd(-0.5, 0.5) * force).setY(_z.y * out + rnd(0.1, 0.75));
    this.bit(_p, _v, seat.size * rnd(0.82, 0.98), rnd(0.55, 1.05), false, p.tint, 1.15, 0.35, 1.6, rnd(-2.6, 2.6), _q);
    if (Math.random() < 0.4) this.bit(_p, _v.multiplyScalar(1.5), seat.size * rnd(0.3, 0.5), rnd(0.5, 0.9), false, p.tint, 1, 0.5, 1.4, rnd(-5, 5), _q);
    for (let k = 0; k < 2; k++) {
      _v.copy(_z).multiplyScalar(rnd(-0.3, 1.9) * force).addScaledVector(_x, rnd(-1.4, 1.4) * force).addScaledVector(_y, rnd(-1.2, 1.4) * force);
      this.bit(_p, _v, rnd(0.018, 0.045), rnd(0.5, 1.2), true, p.tint, 1.6, 0.7, 2.2, rnd(-6, 6));
    }
  }

  /* ---- loose light --------------------------------------------------------------- */

  private bit(pos: THREE.Vector3, vel: THREE.Vector3, size: number, life: number, mote: boolean, tint: THREE.Color, bright: number, rise: number, drag: number, spin: number, q?: THREE.Quaternion): void {
    const b = this.bits[this.nextBit];
    this.nextBit = (this.nextBit + 1) % BITS;
    b.live = true;
    b.t = 0;
    b.life = life;
    b.size = size;
    b.mote = mote;
    b.bright = bright;
    b.rise = rise;
    b.drag = drag;
    b.spin = spin;
    b.pos.copy(pos);
    b.vel.copy(vel);
    b.axis.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize();
    if (q) b.q.copy(q);
    else b.q.setFromEuler(_e.set(rnd(0, TAU), rnd(0, TAU), 0));
    b.tint.copy(tint);
    this.mesh.visible = true;
  }

  /** `n` motes (or little outlines) thrown from a point, along (dx, dy, dz) with a spread. */
  burst(x: number, y: number, z: number, n: number, o: { tint: number; speed: number; dx?: number; dy?: number; dz?: number; spread?: number; size?: number; life?: number; rise?: number; outlines?: number; from?: number }): void {
    _c.setHex(o.tint);
    const spread = o.spread ?? 1;
    const size = o.size ?? 0.035;
    for (let i = 0; i < n; i++) {
      _v.set((o.dx ?? 0) + rnd(-1, 1) * spread, (o.dy ?? 0) + rnd(-1, 1) * spread, (o.dz ?? 0) + rnd(-1, 1) * spread);
      _s.copy(_v).normalize();
      _p.set(x, y, z).addScaledVector(_s, o.from ?? 0);
      _v.multiplyScalar(o.speed * rnd(0.4, 1.1));
      const outline = Math.random() < (o.outlines ?? 0);
      this.bit(_p, _v, outline ? size * rnd(2.5, 4.5) : size * rnd(0.6, 1.4), (o.life ?? 0.7) * rnd(0.6, 1.3), !outline, _c, outline ? 1 : 1.6, o.rise ?? 0.3, 2.4, rnd(-6, 6));
    }
  }

  /* ---- a shot sent back -------------------------------------------------------------- */

  /** Take a slot (−1: none free), then place it every frame. */
  takeShot(): number {
    const i = this.shots.findIndex((s) => !s.live);
    if (i >= 0) {
      this.shots[i].live = true;
      this.shots[i].t = 0;
      this.shots[i].shed = 0;
      this.mesh.visible = true;
    }
    return i;
  }

  placeShot(i: number, pos: THREE.Vector3): void {
    this.shots[i]?.pos.copy(pos);
  }

  endShot(i: number): void {
    const s = this.shots[i];
    if (!s?.live) return;
    s.live = false;
    this.burst(s.pos.x, s.pos.y, s.pos.z, 18, { tint: HEX_WHITE, speed: 3.6, outlines: 0.4, life: 0.6 });
  }

  /* ---- drawing ------------------------------------------------------------------------ */

  private put(edge: number, fill: number, flare: number, seed: number, tint: THREE.Color): void {
    if (this.n >= CAPACITY) return;
    this.mesh.setMatrixAt(this.n, _m);
    this.look.setXYZW(this.n, edge, fill, flare, seed);
    this.tint.setXYZ(this.n, tint.r, tint.g, tint.b);
    this.n++;
  }

  private drawPanel(p: Panel, dt: number): void {
    p.t += dt;
    if (p.ending >= 0) p.ending += dt;
    for (const h of p.hits) h.t += dt;
    p.tint.lerp(p.base, 1 - Math.exp(-7 * dt));
    let left = 0;
    for (let i = 0; i < p.seats.length; i++) {
      if (p.off[i] < 0) continue;
      if (p.ending >= 0 && p.ending >= p.off[i]) {
        p.off[i] = -1;
        this.shed(p, i, 1);
        continue;
      }
      left++;
      const since = p.t - p.on[i];
      if (since <= 0) continue;
      const lit = Math.min(1, since / LIT);
      const seat = p.seats[i];
      let ring = 0;
      for (const h of p.hits) {
        if (h.t > 1.2) continue;
        const d = Math.hypot(seat.x - h.x, seat.y - h.y, seat.z - h.z);
        const u = (d - h.t * WAVE) / 0.34;
        ring += h.strength * Math.exp(-u * u) * Math.exp(-h.t * FADE);
        // The struck cell itself holds its light a little longer.
        ring += h.strength * Math.exp(-(d * d) / 0.05) * Math.exp(-h.t * 5);
      }
      // Lights up white and settles; a last flicker before it goes out.
      const birth = Math.exp(-since * 9);
      const going = p.ending >= 0 ? Math.max(0, 1 - (p.off[i] - p.ending) / 0.07) : 0;
      const worn = p.worn[i];
      const flicker = worn > 0 ? 1 - worn * 0.65 * (0.5 + 0.5 * Math.sin(p.t * 34 + i * 2.4)) : 1;
      this.cellMatrix(p, i, seat.size * 0.95 * (0.55 + 0.45 * (1 - (1 - lit) * (1 - lit))) * (1 + Math.min(0.1, ring * 0.07)));
      this.put(p.edge * lit * flicker, p.fill * lit * (1 - worn * 0.6) * flicker, birth * 0.6 + ring + going * 0.35, (i * 0.618) % 1, p.tint);
    }
    if (left === 0) p.live = false;
  }

  update(dt: number): void {
    if (!this.mesh.visible || this.warming) return;
    this.material.uniforms.uTime.value += dt;
    this.n = 0;
    for (const p of this.panels) if (p.live) this.drawPanel(p, dt);
    for (const b of this.bits) {
      if (!b.live) continue;
      b.t += dt;
      const u = b.t / b.life;
      if (u >= 1) {
        b.live = false;
        continue;
      }
      b.vel.multiplyScalar(Math.exp(-b.drag * dt));
      b.vel.y += b.rise * dt;
      b.pos.addScaledVector(b.vel, dt);
      b.q.premultiply(_spin.setFromAxisAngle(b.axis, b.spin * dt));
      const fade = (1 - u) * (1 - u * u);
      _m.compose(b.pos, b.q, _s.setScalar(b.size * (b.mote ? 1 - u * 0.5 : 1)));
      if (b.mote) this.put(b.bright * fade, 0, b.bright * fade * 1.3, 0, b.tint);
      else this.put(b.bright * fade, 0.25 * fade, Math.max(0, 0.5 - u * 3), 0, b.tint);
    }
    for (const s of this.shots) {
      if (!s.live) continue;
      s.t += dt;
      s.shed -= dt;
      _c.setHex(HEX_WHITE);
      // Three cells turning through each other: the shot, folded into light.
      for (let k = 0; k < 3; k++) {
        _m.compose(s.pos, _q.setFromEuler(_e.set(s.t * 9 + k * 2.1, s.t * 13 + k * 1.05, k)), _s.setScalar(0.3 - k * 0.055));
        this.put(1.5, 0.8, 0.55, k * 0.3, _c);
      }
      if (s.shed <= 0) {
        s.shed = 0.016;
        this.bit(s.pos, _v.set(rnd(-0.4, 0.4), rnd(-0.2, 0.5), rnd(-0.4, 0.4)), rnd(0.1, 0.22), 0.42, Math.random() < 0.3, _c, 1.1, 0, 1, rnd(-7, 7));
      }
    }
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    this.upload(this.mesh.instanceMatrix, 16);
    this.upload(this.look, 4);
    this.upload(this.tint, 3);
  }

  /** Only the live prefix goes to the GPU. */
  private upload(attribute: THREE.InstancedBufferAttribute, size: number): void {
    attribute.clearUpdateRanges();
    attribute.addUpdateRange(0, this.n * size);
    attribute.needsUpdate = true;
  }

  /** One cell, unseen, so the program links at boot. */
  warm(at: THREE.Vector3): void {
    this.warming = true;
    _m.makeScale(0.05, 0.05, 0.05).setPosition(at);
    this.n = 0;
    this.put(1, 1, 0, 0, _c.setHex(HEX_WHITE));
    this.mesh.count = 1;
    this.mesh.instanceMatrix.needsUpdate = this.look.needsUpdate = this.tint.needsUpdate = true;
    this.mesh.visible = true;
  }

  clear(): void {
    this.warming = false;
    for (const p of this.panels) p.live = false;
    for (const b of this.bits) b.live = false;
    for (const s of this.shots) s.live = false;
    this.mesh.count = 0;
    this.mesh.visible = false;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.mesh.dispose();
    this.mesh.removeFromParent();
  }
}
