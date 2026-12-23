import type { ReactionHow, ReactionId } from '../../../combat/elements/surfaceView';
import * as THREE from 'three';
import type { VfxKit } from '../kit/VfxKit';
import * as Currents from './Currents';
import type { Matter } from './Matter';

/**
 * How each reaction looks (#105), in three beats: the two visibly `meet`,
 * something `change`s shape or place, and a `trace` stays. One row per
 * `ReactionId`; what it says and sounds like is in combat/elements/reactions.ts.
 * Add a row, and `MatterView` plays it. Looks only: never change a rule here.
 */
export interface ReactionScene extends ReactionHow {
  m: Matter;
  kit: VfxKit;
  x: number;
  y: number;
  z: number;
  /** Size of it (m), 0.8–5. */
  r: number;
  ground(x: number, z: number): number;
  /** Is there water at this point (by the rules, streams left out)? */
  wet(x: number, z: number): boolean;
}

export interface Beat {
  /** Seconds after the reaction. */
  at: number;
  play(s: ReactionScene): void;
}

export interface ReactionLook {
  meet(s: ReactionScene): void;
  change: Beat;
  trace: Beat;
}

const TAU = Math.PI * 2;
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
const _pts = Array.from({ length: 12 }, () => new THREE.Vector3());

/** Steam's own colour: a cloud with a shaded side, not a white-out. */
export const STEAM = 0x9fb1bd;

const wisp = (s: ReactionScene, x: number, z: number, size: number, life: number, delay = 0, color = STEAM, opacity = 0.42): void => {
  s.m.volumes.spawn({ sheet: 'puff', x, y: s.ground(x, z) + 0.2, z, vx: rnd(-0.2, 0.2), vz: rnd(-0.2, 0.2), vy: rnd(0.7, 1.3), drag: 0.3, size: size * 0.4, grow: size * rnd(1.2, 1.7), life, delay, from: 0.3, snap: 1.2, fadeIn: 0.2, fadeOut: 0.7, opacity, smoke: color, heat: 0, airy: 1 });
};

/** Current running over water: short bolts that hop from one wet point to the next. */
const crawl = (s: ReactionScene, delay: number, width: number, intensity = 1.7): void => {
  let a = Math.random() * TAU;
  let x = s.x;
  let z = s.z;
  let n = 0;
  for (let i = 0; i < 8; i++) {
    _pts[n++].set(x, s.ground(x, z) + (i % 2 ? 0.28 : 0.06), z);
    let found = false;
    for (let k = 0; k < 4 && !found; k++) {
      const b = a + rnd(-0.6, 0.6) * (k + 1);
      const step = rnd(0.5, 1);
      if (!s.wet(x + Math.sin(b) * step, z + Math.cos(b) * step)) continue;
      x += Math.sin(b) * step;
      z += Math.cos(b) * step;
      a = b;
      found = true;
    }
    if (!found) break;
  }
  if (n < 3) return;
  s.kit.ribbon('bolt', _pts, n, { width, jitter: 0.22, duration: rnd(0.16, 0.26), delay, core: 0xffffff, mid: 0x9adcff, edge: 0x4a6dff, intensity });
  // It leaves the water with a spit.
  s.m.water.spray(x, s.ground(x, z) + 0.05, z, 10, { speed: 2.4, spread: 0.7, dy: 1.1, radius: 0.12 });
};

const arcFrom = (s: ReactionScene, width: number): void => {
  const lift = 0.5 + Math.hypot(s.x - s.fromX, s.z - s.fromZ) * 0.08;
  for (let i = 0; i < 5; i++) {
    const u = i / 4;
    _pts[i].set(s.fromX + (s.x - s.fromX) * u, s.fromY + (s.y - s.fromY) * u + Math.sin(u * Math.PI) * lift, s.fromZ + (s.z - s.fromZ) * u);
  }
  s.kit.ribbon('bolt', _pts, 5, { width, jitter: 0.3, duration: 0.24, core: 0xffffff, mid: 0xa8e2ff, edge: 0x5a7dff, intensity: 2 });
};

/** Sparks that jump from what is charged down to the ground around it. */
const spit = (s: ReactionScene, n: number, width: number, apart: number): void => {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU;
    const from = s.r * rnd(0.3, 1);
    const to = from + rnd(0.2, 0.9);
    const ex = s.x + Math.cos(a) * to;
    const ez = s.z + Math.sin(a) * to;
    _pts[0].set(s.x + Math.cos(a) * from, s.y + rnd(0.5, 1.8), s.z + Math.sin(a) * from);
    _pts[1].set(ex, s.ground(ex, ez) + 0.04, ez);
    s.kit.ribbon('bolt', _pts, 2, { width, jitter: 0.3, duration: rnd(0.14, 0.22), delay: i * apart, core: 0xffffff, mid: 0xffe04a, edge: 0xff9a14, intensity: 1.8 });
  }
};

/** Fire, water or ice lifted off the ground round (x, z), circling as it rises. */
const drawUp = (s: ReactionScene, n: number, reach: number, speed: number): void => {
  const { m, x, z, r, element } = s;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rnd(-0.2, 0.2);
    const d = r * reach;
    const px = x + Math.cos(a) * d;
    const pz = z + Math.sin(a) * d;
    const y = s.ground(px, pz) + 0.2;
    const vx = -Math.sin(a) * speed - Math.cos(a) * 1.4;
    const vz = Math.cos(a) * speed - Math.sin(a) * 1.4;
    if (element === 'solar') m.volumes.spawn({ sheet: 'flame', x: px, y, z: pz, vx, vz, vy: rnd(1.4, 2.8), drag: 1.2, size: 0.6, grow: rnd(1.1, 1.6), life: rnd(0.5, 0.8), align: 'up', fadeIn: 0.05, fadeOut: 0.5, fps: 40, ramp: 'fire', smoke: 0x2c2420 });
    else if (element === 'tide') m.water.spray(px, y, pz, 14, { speed: 4.2, spread: 0.35, size: 0.055, dx: vx / speed, dy: 0.7, dz: vz / speed });
    else m.flakes.spawn({ kind: 'stone', x: px, y, z: pz, vx, vy: rnd(2, 4), vz, size: rnd(0.06, 0.15), life: rnd(0.8, 1.3), color: 0xcfeefc });
  }
};

export const REACTION_LOOKS: Readonly<Record<ReactionId, ReactionLook>> = {
  /** Fire meets water: it flashes up in jets, billows into a cloud, and the ground is left damp and smoking. */
  steam: {
    meet({ m, x, y, z, r }) {
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU + rnd(-0.4, 0.4);
        const d = r * rnd(0.1, 0.55);
        m.volumes.spawn({ sheet: 'puff', x: x + Math.cos(a) * d, y, z: z + Math.sin(a) * d, vx: Math.cos(a) * 1.4, vz: Math.sin(a) * 1.4, vy: rnd(5, 8.5), drag: 2.6, size: 0.45, grow: r * rnd(0.8, 1.2), aspect: 1.5, life: rnd(0.7, 1.1), from: 0.08, snap: 1.8, fadeOut: 0.6, opacity: 0.8, smoke: 0xb4c3cc, heat: 0, airy: 1 });
      }
      m.water.spray(x, y + 0.2, z, 36, { speed: 5, spread: 0.9, dy: 1, radius: r * 0.35 });
    },
    change: {
      at: 0.05,
      play({ m, x, y, z, r }) {
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * TAU + rnd(-0.3, 0.3);
          m.volumes.spawn({ sheet: 'puff', x: x + Math.cos(a) * r * 0.3, y: y + 0.4, z: z + Math.sin(a) * r * 0.3, vx: Math.cos(a) * r * 1.8, vz: Math.sin(a) * r * 1.8, vy: rnd(1.4, 3.4), drag: 1.8, size: r * 0.8, grow: r * rnd(1.8, 2.6), life: rnd(1.4, 2.2), from: 0.1, snap: 1.6, fadeOut: 0.65, opacity: 0.75, smoke: STEAM, heat: 0, airy: 1 });
        }
      },
    },
    trace: {
      at: 0.5,
      play(s) {
        s.m.ground.stamp('wet', s.x, s.z, s.r * 0.8, 0.55);
      },
    },
  },

  /** Cold meets water: it locks from the middle outward in plates and spikes, and rime stays. */
  freeze: {
    meet({ m, x, y, z, target }) {
      m.crystals.shards(x, y + (target ? 0 : 0.6), z, 6, 3, 0.18);
      m.light(x, y + 1, z, 0x9fd8ff, 10, 7, 0.4);
    },
    change: {
      at: 0,
      play(s) {
        const { m, x, z, r, target } = s;
        const reach = target ? r * 0.75 : r;
        const n = target ? 9 : 16;
        for (let i = 0; i < n; i++) {
          const a = i * 2.39996;
          const d = target ? reach * rnd(0.75, 1) : reach * Math.sqrt((i + 0.5) / n);
          const px = x + Math.cos(a) * d;
          const pz = z + Math.sin(a) * d;
          // Round a body it closes in; on open water it runs out from the middle.
          const lean = target ? -0.3 : 0.75;
          m.crystals.spawn({ x: px, y: s.ground(px, pz) - 0.05, z: pz, dx: Math.cos(a) * lean, dy: target ? 1 : 0.7, dz: Math.sin(a) * lean, length: target ? rnd(0.7, 1.5) : rnd(0.3, 0.75), width: rnd(0.16, 0.32), delay: target ? rnd(0, 0.1) : (d / reach) * 0.22, stand: rnd(1.3, 2.1) });
        }
        m.coldMist(x, z, r, 5);
      },
    },
    trace: {
      at: 0.3,
      play({ m, x, z, r }) {
        m.ground.stamp('ice', x, z, r * 0.9, 0.8);
      },
    },
  },

  /** A heavy blow meets ice: it bursts the way the blow went, and its pieces lie about in the cold. */
  shatter: {
    meet({ m, kit, x, y, z }) {
      m.light(x, y + 1, z, 0xc8ecff, 20, 9, 0.3);
      kit.distort(x, y + 0.4, z, 0.5);
    },
    change: {
      at: 0,
      play({ m, x, y, z, r, dx, dz }) {
        m.crystals.shards(x, y, z, 22, 8, 0.34, dx * 0.7, dz * 0.7);
        m.crystals.shards(x, y + 0.3, z, 9, 5, 0.62, dx * 0.9, dz * 0.9);
        m.shatterIce(x, z, r, 7);
      },
    },
    trace: {
      at: 0.1,
      play({ m, x, z, r, dx, dz }) {
        m.coldMist(x + dx * r, z + dz * r, r, 6);
        m.ground.line('ice', x, z, x + dx * 2.4, z + dz * 2.4, 0.9, 0.6);
      },
    },
  },

  /** Lightning meets water: it jumps along it, the water spits, and it goes on flickering. */
  conduct: {
    meet(s) {
      if (s.chained) arcFrom(s, 0.24);
      else for (let i = 0; i < 3; i++) crawl(s, 0, 0.3);
      s.m.light(s.x, s.y + 1, s.z, 0xbfe0ff, 18, 10, 0.22, 0.8);
    },
    change: {
      at: 0.07,
      play(s) {
        for (let i = 0; i < (s.chained ? 2 : 5); i++) crawl(s, i * 0.05, 0.22);
        s.m.water.spray(s.x, s.ground(s.x, s.z) + 0.1, s.z, 40, { speed: 4.6, spread: 0.6, dy: 1.2, radius: 0.5 });
      },
    },
    trace: {
      at: 0.4,
      play(s) {
        for (let i = 0; i < (s.chained ? 2 : 4); i++) crawl(s, i * 0.17, 0.11);
        for (let i = 0; i < 3; i++) wisp(s, s.x + rnd(-1, 1), s.z + rnd(-1, 1), 1, rnd(1.1, 1.7), rnd(0, 0.4), STEAM, 0.3);
      },
    },
  },

  /** A blow lets the charge out: one arc leaps across, and both ends go on sparking. */
  discharge: {
    meet(s) {
      if (s.chained) arcFrom(s, 0.34);
      s.m.volumes.spawn({ sheet: 'burst', x: s.x, y: s.y, z: s.z, size: 0.5, grow: 1.7, life: 0.32, snap: 2.4, from: 0.17, to: 0.8, ramp: 'aether', smoke: 0x7f8c9a, opacity: 0.85 });
      s.m.light(s.x, s.y + 0.6, s.z, 0xbfe0ff, 20, 10, 0.22, 0.8);
    },
    change: {
      at: 0.06,
      play({ kit, x, y, z, ground }) {
        for (let i = 0; i < 4; i++) {
          const a = Math.random() * TAU;
          const d = rnd(0.7, 1.5);
          const ex = x + Math.cos(a) * d;
          const ez = z + Math.sin(a) * d;
          _pts[0].set(x, y + rnd(-0.3, 0.5), z);
          _pts[1].set(ex, ground(ex, ez) + 0.05, ez);
          kit.ribbon('bolt', _pts, 2, { width: 0.16, jitter: 0.35, duration: rnd(0.14, 0.24), delay: i * 0.04, core: 0xffffff, mid: 0xa8e2ff, edge: 0x5a7dff, intensity: 1.8 });
        }
      },
    },
    trace: {
      at: 0.35,
      play(s) {
        s.m.ground.stamp('char', s.x, s.z, 0.9, 0.7);
        s.m.ground.stamp('heat', s.x, s.z, 0.6, 0.6);
        // What is left of the charge runs over the body for a moment.
        for (let i = 0; i < 5; i++) {
          const a = Math.random() * TAU;
          for (let k = 0; k < 4; k++) _pts[k].set(s.x + Math.cos(a + k * 0.8) * 0.5, s.y + 0.5 - k * 0.35, s.z + Math.sin(a + k * 0.8) * 0.5);
          s.kit.ribbon('bolt', _pts, 4, { width: 0.09, jitter: 0.18, duration: 0.16, delay: i * 0.13, core: 0xffffff, mid: 0xa8e2ff, edge: 0x5a7dff, intensity: 1.5 });
        }
        wisp(s, s.x, s.z, 0.9, 1.3, 0, 0x5a5350, 0.4);
      },
    },
  },

  /** Wind feeds fire: it flares, a sheet of flame rolls the way the wind goes, and embers fall beyond it. */
  spread: {
    meet(s) {
      const { m, x, y, z, r } = s;
      for (let i = 0; i < 5; i++) {
        const a = Math.random() * TAU;
        const d = r * rnd(0, 0.5);
        m.volumes.spawn({ sheet: 'flame', x: x + Math.cos(a) * d, y: s.ground(x, z) - 0.1, z: z + Math.sin(a) * d, size: 1.3, grow: rnd(2.6, 3.6), life: rnd(0.5, 0.75), align: 'up', ax: s.dx * 0.5, az: s.dz * 0.5, aspect: 1.25, fadeIn: 0.12, fadeOut: 0.5, fps: 52, smoke: 0x2c2420 });
      }
      m.light(x, y + 1.2, z, 0xff8a3a, 9 * r, r * 5, 0.6, 0.4);
    },
    change: {
      at: 0.04,
      play(s) {
        const { m, x, z, r } = s;
        if (s.chained) {
          // From the one that burned to the next: a tongue thrown across.
          for (let i = 0; i < 7; i++) {
            const u = i / 6;
            m.volumes.spawn({ sheet: 'burst', x: s.fromX + (x - s.fromX) * u, y: s.fromY + (s.y - s.fromY) * u + Math.sin(u * Math.PI) * 0.6, z: s.fromZ + (z - s.fromZ) * u, vx: (x - s.fromX) * 0.8, vz: (z - s.fromZ) * 0.8, vy: 0.6, drag: 2, size: 0.5, grow: rnd(1.1, 1.7), life: rnd(0.5, 0.8), delay: u * 0.16, from: 0.18, snap: 1.4, fadeOut: 0.5, smoke: 0x33291f });
          }
          return;
        }
        const n = 11;
        for (let i = 0; i < n; i++) {
          // Along a line it runs downwind; from a burst it runs out all round.
          const a = s.line ? Math.atan2(s.dx, s.dz) + rnd(-0.55, 0.55) : (i / n) * TAU + rnd(-0.2, 0.2);
          const ux = Math.sin(a);
          const uz = Math.cos(a);
          const v = r * rnd(2.2, 3.4);
          const px = x + ux * r * 0.45;
          const pz = z + uz * r * 0.45;
          m.volumes.spawn({ sheet: 'burst', x: px, y: s.ground(px, pz) + 0.45, z: pz, vx: ux * v, vz: uz * v, vy: rnd(0.3, 1), drag: 2.4, size: 0.8, grow: rnd(1.9, 2.9), life: rnd(0.65, 1), delay: rnd(0, 0.06), from: 0.17, snap: 1.6, fadeOut: 0.45, smoke: 0x33291f });
        }
      },
    },
    trace: {
      at: 0.3,
      play(s) {
        const { m, x, z, r } = s;
        // Brands thrown past the edge of it, each with its own thread of smoke.
        for (let i = 0; i < (s.chained ? 2 : 5); i++) {
          const a = s.line ? Math.atan2(s.dx, s.dz) + rnd(-0.8, 0.8) : Math.random() * TAU;
          const d = r * rnd(1.1, 1.7);
          const px = x + Math.sin(a) * d;
          const pz = z + Math.cos(a) * d;
          m.ground.stamp('heat', px, pz, 0.5, 0.42);
          m.ground.stamp('char', px, pz, 0.6, 0.6);
          wisp(s, px, pz, 0.8, rnd(1.2, 2), rnd(0, 0.3), 0x4a413b, 0.4);
        }
      },
    },
  },

  /** Fire meets ice: it cracks and spits, runs off as water, and the pool goes on steaming. */
  melt: {
    meet(s) {
      const { m, x, y, z, r } = s;
      m.crystals.shards(x, y + 0.2, z, 12, 4.5, 0.26);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + rnd(-0.3, 0.3);
        m.volumes.spawn({ sheet: 'puff', x: x + Math.cos(a) * r * 0.75, y: s.ground(x, z) + 0.2, z: z + Math.sin(a) * r * 0.75, vx: Math.cos(a) * 1.2, vz: Math.sin(a) * 1.2, vy: rnd(3, 5), drag: 2.4, size: 0.4, grow: rnd(1.2, 1.9), aspect: 1.4, life: rnd(0.7, 1), from: 0.1, snap: 1.7, fadeOut: 0.65, opacity: 0.7, smoke: 0xb4c3cc, heat: 0, airy: 1 });
      }
    },
    change: {
      at: 0.06,
      play(s) {
        const { m, x, z, r, target } = s;
        // The sheet lets go all at once: a low ring of water runs out over the rim.
        if (!target) m.water.wave(x, z, 0, TAU, r * 0.35, r * 1.5, 0.7, 1.15);
        m.water.spray(x, s.ground(x, z) + (target ? 1 : 0.2), z, target ? 60 : 110, { speed: 4.2, spread: 1, dy: 0.85, radius: r * 0.5 });
        m.ground.wash(x, z, r * 1.4, 0);
        m.ground.stamp('wet', x, z, r * 1.4);
        Currents.quench(m.volumes, x, z, r * 1.6);
      },
    },
    trace: {
      at: 0.62,
      play(s) {
        Currents.quench(s.m.volumes, s.x, s.z, s.r * 1.6);
        s.m.ground.wash(s.x, s.z, s.r * 1.4, 0);
        s.m.ground.stamp('wet', s.x, s.z, s.r * 1.4);
        for (let i = 0; i < 9; i++) {
          const a = i * 2.39996;
          const d = s.r * Math.sqrt((i + 0.5) / 9);
          wisp(s, s.x + Math.cos(a) * d, s.z + Math.sin(a) * d, 1.1, rnd(1.5, 2.3), i * 0.14);
        }
      },
    },
  },

  /** Wind meets a cloud: it is torn open along the way, its lips roll over, and it is carried off in shreds. */
  disperse: {
    // The tearing itself is `Currents`, on the cloud that is there: a slit for a blade, a tunnel for an orb.
    meet({ m, x, y, z, r, dx, dz, line }) {
      if (line) return;
      Currents.galeBurst(m.volumes, x, y + 1, z, r + 3.2, dx, dz);
    },
    change: {
      at: 0.05,
      play(s) {
        const { m, x, z, r, dx, dz } = s;
        // Each lip curls over along its length.
        for (const side of [-1, 1]) {
          for (let i = 0; i < 5; i++) {
            const along = rnd(-0.6, 0.9) * r;
            const px = x + dx * along + dz * side * rnd(0.6, 1.1);
            const pz = z + dz * along - dx * side * rnd(0.6, 1.1);
            m.volumes.spawn({ sheet: 'puff', x: px, y: s.ground(px, pz) + rnd(0.5, 1.6), z: pz, vx: dz * side * 5.5, vz: -dx * side * 5.5, vy: 1, roll: side * rnd(3.4, 5), rx: dx, rz: dz, kx: dx * rnd(2.5, 5), kz: dz * rnd(2.5, 5), drag: 0.8, size: 0.7, grow: rnd(1.4, 2.1), life: rnd(1, 1.6), delay: rnd(0, 0.08), from: 0.25, snap: 1.3, fadeOut: 0.8, opacity: 0.6, smoke: STEAM, heat: 0, spin: side * 2 });
          }
        }
      },
    },
    trace: {
      at: 0.35,
      play(s) {
        const { m, x, z, r, dx, dz } = s;
        // Shreds hurrying low over the ground, and the damp they leave.
        for (let i = 0; i < 6; i++) {
          const across = rnd(-0.8, 0.8) * r;
          const px = x + dx * r * rnd(0.3, 1.3) + dz * across;
          const pz = z + dz * r * rnd(0.3, 1.3) - dx * across;
          m.volumes.spawn({ sheet: 'jet', x: px, y: s.ground(px, pz) + rnd(0.25, 0.7), z: pz, kx: dx * rnd(3.5, 6.5), kz: dz * rnd(3.5, 6.5), align: 'along', ax: dx, ay: 0, az: dz, size: rnd(1.2, 1.8), grow: rnd(2.6, 3.8), aspect: 0.32, life: rnd(1.1, 1.8), delay: rnd(0, 0.25), fadeIn: 0.2, fadeOut: 0.7, opacity: 0.3, smoke: STEAM, heat: 0, fps: 30 });
        }
        m.ground.line('wet', x, z, x + dx * r * 1.8, z + dz * r * 1.8, r * 0.55, 0.5);
      },
    },
  },

  /** Earth comes down on it: clods and dust, the fire chokes, and a thread of smoke finds its way out. */
  smother: {
    meet(s) {
      const { m, x, z, r } = s;
      for (let i = 0; i < 16; i++) {
        const a = Math.random() * TAU;
        const d = r * Math.sqrt(Math.random());
        const px = x + Math.cos(a) * d;
        const pz = z + Math.sin(a) * d;
        m.flakes.spawn({ kind: 'stone', x: px, y: s.ground(px, pz) + rnd(1.2, 2.4), z: pz, vx: rnd(-0.6, 0.6), vy: -1.5, vz: rnd(-0.6, 0.6), size: rnd(0.08, 0.26), life: rnd(1.8, 3), color: i % 2 ? 0x86694a : 0x6b523a });
      }
    },
    change: {
      at: 0.12,
      play({ m, x, y, z, r }) {
        m.dustRing(x, y - 0.2, z, r * 0.7, 0x9a8160, 7, 1.2);
        m.ground.wash(x, z, r * 1.1, 0.35);
      },
    },
    trace: {
      at: 0.5,
      play(s) {
        for (let i = 0; i < 4; i++) wisp(s, s.x + rnd(-0.6, 0.6) * s.r, s.z + rnd(-0.6, 0.6) * s.r, 0.8, rnd(1.6, 2.4), i * 0.2, 0x4a4440, 0.45);
      },
    },
  },

  /** Void: what lay there is drawn to a point and gone, and the ground under it is left bare and dark. */
  erase: {
    meet({ m, x, y, z, r }) {
      Currents.swallow(m.volumes, x, y + 0.5, z, r + 1.5, 9);
      const n = 10;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + rnd(-0.2, 0.2);
        m.volumes.spawn({ sheet: 'puff', x: x + Math.cos(a) * r, y: y + 0.1, z: z + Math.sin(a) * r, vx: -Math.cos(a) * r * 2.6, vz: -Math.sin(a) * r * 2.6, vy: 0.9, size: r * 0.6, grow: 0.12, life: 0.4, from: 0.3, snap: 1, fadeIn: 0.2, fadeOut: 0.2, opacity: 0.6, smoke: 0x4a3a5c, heat: 0 });
      }
    },
    change: {
      at: 0.32,
      play({ m, x, y, z, r }) {
        m.volumes.spawn({ sheet: 'burst', x, y: y + 0.5, z, size: 0.4, grow: Math.min(3, r), life: 0.45, from: 0.17, to: 0.8, snap: 2.3, ramp: 'void', smoke: 0x140c20 });
        m.light(x, y + 0.8, z, 0x9a60ff, 12, r * 4, 0.35);
      },
    },
    trace: {
      at: 0.4,
      play(s) {
        s.m.ground.stamp('char', s.x, s.z, s.r * 0.8, 0.45);
        for (let i = 0; i < 6; i++) {
          const a = Math.random() * TAU;
          const d = s.r * rnd(0.2, 0.9);
          s.m.flakes.spawn({ kind: 'stone', x: s.x + Math.cos(a) * d, y: s.y, z: s.z + Math.sin(a) * d, vx: -Math.cos(a), vy: rnd(2.2, 4), vz: -Math.sin(a), size: rnd(0.05, 0.13), life: rnd(1, 1.7), color: 0x5b4a72 });
        }
      },
    },
  },

  /** #101: a column of wind drinks up the fire it stands in: the flames bend in, wind up it, and sparks fly off the top. */
  firestorm: {
    meet({ m, x, y, z }) {
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * TAU + rnd(-0.2, 0.2);
        const c = Math.cos(a);
        const n = Math.sin(a);
        m.volumes.spawn({ sheet: 'jet', x: x + c * 2.6, y: y + 0.3, z: z + n * 2.6, vx: -c * 7 - n * 4, vz: -n * 7 + c * 4, vy: 1.2, drag: 1.6, align: 'along', ax: -c - n * 0.6, ay: 0.1, az: -n + c * 0.6, size: 1.6, grow: 3, aspect: 0.5, life: rnd(0.4, 0.6), fadeOut: 0.5, smoke: 0x33291f, fps: 64 });
      }
    },
    change: {
      at: 0.16,
      play({ m, kit, x, y, z }) {
        for (let i = 0; i < 6; i++) m.volumes.spawn({ sheet: 'burst', x: x + rnd(-0.6, 0.6), y: y + 0.6 + i * 0.7, z: z + rnd(-0.6, 0.6), vy: rnd(5, 8), drag: 1.2, size: 1.4, grow: rnd(2.8, 3.8), life: rnd(0.6, 0.9), delay: i * 0.03, from: 0.17, snap: 1.7, smoke: 0x33291f });
        m.light(x, y + 2.4, z, 0xff9a4a, 46, 20, 0.6, 0.3);
        kit.distort(x, y + 2, z, 0.5);
      },
    },
    trace: {
      at: 0.4,
      play({ m, x, y, z }) {
        for (let i = 0; i < 14; i++) {
          const a = Math.random() * TAU;
          m.flakes.spawn({ kind: 'reed', x: x + Math.cos(a) * 1.8, y: y + rnd(3, 6), z: z + Math.sin(a) * 1.8, vx: -Math.sin(a) * 7, vy: rnd(1, 4), vz: Math.cos(a) * 7, size: rnd(0.07, 0.14), life: rnd(1, 2), color: 0xff7a2a });
        }
        m.ground.stamp('char', x, z, 2.2, 0.9);
      },
    },
  },

  /** #101: over water it sucks the pool up into itself: the water runs in, stands up, and rains down round it. */
  waterspout: {
    meet({ m, x, z }) {
      m.water.wave(x, z, 0, TAU, 3.4, 0.6, 0.7, 0.4);
    },
    change: {
      at: 0.14,
      play({ m, x, y, z }) {
        for (let i = 0; i < 12; i++) _pts[i].set(x + Math.cos(i * 0.9) * 0.3, y + (i / 11) * 6.2, z + Math.sin(i * 0.9) * 0.3);
        m.waterStream(_pts, 12, 0.95, 0.8, { run: 0.34, foam: 1.2 });
        m.water.spray(x, y + 0.2, z, 150, { speed: 7, spread: 1, dy: 1, radius: 1 });
      },
    },
    trace: {
      at: 0.7,
      play({ m, x, y, z }) {
        m.water.spray(x, y + 6, z, 120, { speed: 3, spread: 2, dy: -0.2, radius: 2.6 });
        m.ground.stamp('wet', x, z, 3.2);
      },
    },
  },

  /** #101: lightning goes into a pool: the whole surface lights and jumps, current runs to its edges, and it is left steaming. */
  shock: {
    meet(s) {
      const { m, x, y, z, r } = s;
      for (let i = 0; i < 4; i++) crawl(s, 0, 0.18, 0.9);
      m.light(x, y + 1, z, 0xbfe0ff, 13, 7 + r * 2.4, 0.32, 0.8);
      m.water.wave(x, z, 0, TAU, 0.4, r * 0.95, 0.3, 0.45);
    },
    change: {
      at: 0.08,
      play(s) {
        const n = Math.round(5 + s.r * 1.6);
        for (let i = 0; i < n; i++) {
          const a = i * 2.39996;
          const d = s.r * 1.1 * Math.sqrt((i + 0.5) / n);
          const x = s.x + Math.cos(a) * d;
          const z = s.z + Math.sin(a) * d;
          if (!s.wet(x, z)) continue;
          // All over the pool at once, not only where it struck.
          crawl({ ...s, x, z }, (d / s.r) * 0.14, 0.13, 0.75);
          s.m.water.spray(x, s.ground(x, z) + 0.05, z, 14, { speed: 4.2, spread: 0.4, dy: 1.2, radius: 0.35 });
        }
      },
    },
    trace: {
      at: 0.45,
      play(s) {
        for (let i = 0; i < 7; i++) {
          const a = Math.random() * TAU;
          const d = s.r * Math.sqrt(Math.random());
          const x = s.x + Math.cos(a) * d;
          const z = s.z + Math.sin(a) * d;
          if (!s.wet(x, z)) continue;
          crawl({ ...s, x, z }, i * 0.11, 0.1);
          wisp(s, x, z, 1, rnd(1.2, 1.9), rnd(0, 0.5), STEAM, 0.32);
        }
      },
    },
  },

  /** Lightning into a barrier or a veil (#104): it strikes in, runs out along it, and goes on spitting to the ground. */
  electrify: {
    meet({ m, kit, x, y, z }) {
      for (let i = 0; i < 2; i++) {
        _pts[0].set(x + rnd(-0.7, 0.7), y + 5.5, z + rnd(-0.7, 0.7));
        _pts[1].set(x + rnd(-0.4, 0.4), y + 3, z + rnd(-0.4, 0.4));
        _pts[2].set(x, y + 1.1, z);
        kit.ribbon('bolt', _pts, 3, { width: 0.34, jitter: 0.4, duration: 0.24, delay: i * 0.05, core: 0xffffff, mid: 0xffe04a, edge: 0xff9a14, intensity: 2.2 });
      }
      m.light(x, y + 1.5, z, 0xffe26a, 20, 11, 0.26, 0.8);
    },
    change: { at: 0.06, play: (s) => spit(s, 7, 0.2, 0.05) },
    trace: { at: 0.45, play: (s) => spit(s, 7, 0.11, 0.22) },
  },

  /** Stone through a barrier of light (#104): rock bursts on it, the cells fly (`HexLight`), and grit comes down among them. */
  splinter: {
    meet({ m, x, y, z, r, dx, dz }) {
      for (let i = 0; i < 18; i++) {
        const a = Math.random() * TAU;
        const v = rnd(2, 6.5);
        m.flakes.spawn({ kind: 'stone', x, y, z, vx: Math.cos(a) * v - dx * 2, vy: rnd(0.5, 4.5), vz: Math.sin(a) * v - dz * 2, size: rnd(0.07, 0.24), life: rnd(1.2, 2.2), color: i % 2 ? 0x8f7a5e : 0x6f5d48 });
      }
      m.light(x, y, z, 0xe6f0ff, 16, 5 + r * 2, 0.3);
    },
    change: {
      at: 0.04,
      play({ m, x, y, z, r, dx, dz }) {
        for (let i = 0; i < 5; i++) {
          m.volumes.spawn({ sheet: 'puff', x, y: y + rnd(-0.4, 0.4), z, vx: -dx * rnd(1, 4) + rnd(-2, 2), vz: -dz * rnd(1, 4) + rnd(-2, 2), vy: rnd(0, 1.4), drag: 2.6, size: 0.45, grow: r * rnd(0.8, 1.2), life: rnd(0.7, 1.2), from: 0.12, snap: 1.6, fadeOut: 0.7, opacity: 0.5, smoke: 0xa8967c, heat: 0, airy: 1 });
        }
      },
    },
    trace: { at: 0.4, play: ({ m, x, y, z, ground }) => m.dustRing(x, Math.min(y, ground(x, z)), z, 0.8, 0x9c8a70, 6, 1.1) },
  },

  /** Wind takes up what lies on the ground (#104): it is drawn in, whirls up, and the ground is left swept bare. */
  gather: {
    meet: (s) => drawUp(s, 9, 1.15, 3.2),
    change: { at: 0.1, play: (s) => drawUp(s, 9, 0.85, 5) },
    trace: {
      at: 0.45,
      play({ m, x, y, z, r }) {
        m.ground.wash(x, z, r, 0.6);
        m.dustRing(x, y - 0.2, z, r * 0.8, 0xb09a74, 9, 1);
      },
    },
  },
};
