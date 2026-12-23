import type { ClashOutcome, CoverInfo, ElementId, ReactionId, SurfaceSample, SurfaceSampler, SurfaceView } from '../../../combat/elements/surfaceView';
import type { VfxKit } from '../kit/VfxKit';
import * as THREE from 'three';
import { strikeBurst } from '../arts/matterArts';
import type { Matter } from './Matter';
import type { VolumeParticle } from './Volumes';

/**
 * Draws the element rules (#77) with the matter kit (#78): ground states in the
 * terrain, flames and steam standing on the cells that burn or steam, and a
 * look for every reaction, clash and wall. It never changes a rule.
 */
const TAU = Math.PI * 2;
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
/** Flames and steam stand on a lattice this wide (m). */
const STEP = 1.3;
const MAX_FLAMES = 130;

const COLOR: Record<ElementId | 'iceWall', number> = {
  solar: 0xffb04a, tide: 0x5fd2ff, frost: 0xa9dcff, storm: 0xbfe0ff, gale: 0xc9f0e6, void: 0xa060ff, stone: 0xc8ae84, aether: 0xe6ddff, iceWall: 0xa9dcff,
};

const count = (tally: Record<string, number>, key: string): void => {
  tally[key] = (tally[key] ?? 0) + 1;
};

interface Spot {
  x: number;
  z: number;
  burn: number;
  steam: number;
  next: number;
  /** The last steam puff here, blown off when the spot is cleared. */
  puff?: VolumeParticle;
}

const _s: SurfaceSample = { burning: 0, wet: 0, ice: 0, steam: 0 };
const _arc = [new THREE.Vector3(), new THREE.Vector3()];

export class MatterView implements SurfaceView {
  private readonly spots = new Map<number, Spot>();
  /** What the rules reported (harness), as the stand-in view counts it. */
  readonly seen = { changed: 0, reactions: {} as Record<string, number>, clashes: {} as Record<string, number>, cover: {} as Record<string, number> };

  constructor(
    private readonly matter: Matter,
    private readonly kit: VfxKit,
    private readonly heightAt: (x: number, z: number) => number,
  ) {
    matter.tick = (dt) => this.update(dt);
  }

  onChanged(minX: number, minZ: number, maxX: number, maxZ: number, field: SurfaceSampler): void {
    this.seen.changed++;
    this.matter.ground.follow(minX, minZ, maxX, maxZ, field);
    for (let i = Math.floor(minX / STEP); i <= Math.floor(maxX / STEP); i++) {
      for (let j = Math.floor(minZ / STEP); j <= Math.floor(maxZ / STEP); j++) {
        // Off the lattice a little, the same for a spot every time.
        const x = (i + 0.5 + Math.sin(i * 12.9 + j * 78.2) * 0.3) * STEP;
        const z = (j + 0.5 + Math.sin(i * 39.3 + j * 11.1) * 0.3) * STEP;
        const key = (i + 4096) * 8192 + j + 4096;
        const s = field.sample(x, z, _s);
        const spot = this.spots.get(key);
        if (s.burning < 0.18 && s.steam < 0.15) {
          if (spot) {
            // Steam gone at a stroke was blown off (a gale): its cloud goes with it.
            const puff = spot.puff;
            if (puff && spot.steam > 0.35 && puff.t < puff.life) {
              const a = Math.atan2(x - (minX + maxX) / 2, z - (minZ + maxZ) / 2);
              puff.vx += Math.sin(a) * 5;
              puff.vz += Math.cos(a) * 5;
              puff.vy += 1.5;
              puff.life = Math.min(puff.life, puff.t + 0.45);
            }
            this.spots.delete(key);
          }
          continue;
        }
        if (spot) {
          spot.burn = s.burning;
          spot.steam = s.steam;
        } else if (this.spots.size < MAX_FLAMES) this.spots.set(key, { x, z, burn: s.burning, steam: s.steam, next: Math.random() * 0.3 });
      }
    }
  }

  private update(dt: number): void {
    const v = this.matter.volumes;
    for (const spot of this.spots.values()) {
      spot.next -= dt;
      if (spot.next > 0) continue;
      const y = this.heightAt(spot.x, spot.z);
      if (spot.burn >= 0.18) {
        const size = 0.7 + spot.burn * rnd(0.7, 1.5);
        // Each flame outlives the wait for the next, so a spot never goes out between two.
        v.spawn({ sheet: 'flame', x: spot.x + rnd(-0.3, 0.3), y: y - 0.1 * size, z: spot.z + rnd(-0.3, 0.3), size: size * 0.7, grow: size, life: 1.5, align: 'up', aspect: rnd(0.95, 1.3), fadeIn: 0.25, fadeOut: 0.35, fps: rnd(30, 42), smoke: 0x2c2420 });
      }
      if (spot.steam >= 0.15) {
        spot.puff = v.spawn({ sheet: 'puff', x: spot.x, y: y + rnd(0.3, 1.3), z: spot.z, vx: rnd(-0.4, 0.4), vz: rnd(-0.4, 0.4), vy: rnd(0.3, 0.8), size: 1.7, grow: rnd(3, 4.2), life: 2.4, from: 0.35, to: 0.9, snap: 1.1, fadeIn: 0.3, fadeOut: 0.6, opacity: 0.55 * Math.min(1, spot.steam * 1.5), smoke: 0xd8e2e8, heat: 0 });
      }
      spot.next = rnd(0.75, 1.05);
    }
  }

  onReaction(kind: ReactionId, at: { x: number; y: number; z: number }, radius: number): void {
    count(this.seen.reactions, kind);
    const m = this.matter;
    const { x, y, z } = at;
    const r = Math.max(0.8, Math.min(5, radius));
    if (kind === 'steam') {
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * TAU + rnd(-0.3, 0.3);
        m.volumes.spawn({ sheet: 'puff', x: x + Math.cos(a) * r * 0.3, y: y + 0.4, z: z + Math.sin(a) * r * 0.3, vx: Math.cos(a) * r * 1.8, vz: Math.sin(a) * r * 1.8, vy: rnd(1.4, 3.4), drag: 1.8, size: r * 0.8, grow: r * rnd(1.8, 2.6), life: rnd(1.4, 2.2), from: 0.1, snap: 1.6, fadeOut: 0.65, opacity: 0.75, smoke: 0xdfe8ec, heat: 0 });
      }
    } else if (kind === 'freeze') {
      m.crystals.shards(x, y + 0.6, z, 6, 3, 0.18);
      m.coldMist(x, z, r, 5);
      m.light(x, y + 1, z, 0x9fd8ff, 10, 7, 0.4);
    } else if (kind === 'shatter') {
      m.crystals.shards(x, y + 0.9, z, 30, 9, 0.34);
      m.shatterIce(x, z, r, 7);
      m.coldMist(x, z, r, 6);
      m.light(x, y + 1, z, 0xc8ecff, 20, 9, 0.3);
      this.kit.distort(x, y + 1, z, 0.5);
    } else if (kind === 'conduct' || kind === 'discharge') {
      const n = kind === 'conduct' ? 6 : 2;
      for (let i = 0; i < n; i++) {
        const a = Math.random() * TAU;
        const d = rnd(0.6, 1) * r;
        _arc[0].set(x, y + 1, z);
        const ex = x + Math.cos(a) * d;
        const ez = z + Math.sin(a) * d;
        _arc[1].set(ex, this.heightAt(ex, ez) + 0.1, ez);
        this.kit.ribbon('bolt', _arc, 2, { width: 0.22, jitter: 0.35, duration: rnd(0.14, 0.28), delay: i * 0.02, core: 0xffffff, mid: 0xa8e2ff, edge: 0x5a7dff, intensity: 2 });
      }
      m.light(x, y + 1, z, 0xbfe0ff, 18, 10, 0.22, 0.8);
    } else if (kind === 'spread') {
      for (let i = 0; i < 5; i++) m.fireTrail(x + rnd(-r, r) * 0.6, y + 0.5, z + rnd(-r, r) * 0.6, 0.9);
    } else if (kind === 'melt') {
      m.water.spray(x, y + 0.5, z, 40, { speed: 3.4, spread: 1, dy: 0.8, radius: r * 0.4 });
    } else {
      m.dustRing(x, y, z, r * 0.6, 0x9a90a0, 6, 1.1);
    }
  }

  onClash(kind: ClashOutcome, at: { x: number; y: number; z: number }, a: ElementId, b: ElementId | 'stone' | 'iceWall', power: number): void {
    count(this.seen.clashes, kind);
    const m = this.matter;
    const s = Math.min(3, 0.8 + power * 0.22);
    strikeBurst(m, at.x, at.y - 0.3, at.z, s, COLOR[a]);
    if (kind === 'burst' || kind === 'react' || kind === 'overpower') {
      strikeBurst(m, at.x, at.y, at.z, s * (kind === 'overpower' ? 0.6 : 1), COLOR[b]);
      // The two fronts meet flat: a pressure disc between them.
      for (let i = 0; i < 4; i++) m.edges.blade({ x: at.x, y: at.y, z: at.z, yaw: (i / 4) * TAU, roll: rnd(-1.4, 1.4), size: 0.6, grow: 1.6 * s, life: 0.24, color: COLOR[i % 2 ? a : b], edge: 0.8 });
      if (kind === 'burst') this.kit.distort(at.x, at.y, at.z, Math.min(1, 0.3 * s));
    } else if (b === 'iceWall') m.crystals.shards(at.x, at.y, at.z, 10, 5, 0.2);
    else m.dustRing(at.x, at.y - 0.6, at.z, 0.7 * s, 0xb09a78, 7, 1.1);
  }

  onCover(event: 'raise' | 'hit' | 'break', cover: CoverInfo): void {
    count(this.seen.cover, event);
    const m = this.matter;
    const one = cover.segment >= 0 ? cover.segments[cover.segment] : null;
    if (event === 'raise') {
      for (const s of cover.segments) {
        if (cover.kind === 'ice') {
          m.coldMist(s.x, s.z, 1.2, 1);
          m.ground.stamp('ice', s.x, s.z, 1.5);
        } else {
          for (const side of [-1, 1]) {
            const dx = Math.sin(s.yaw) * side;
            const dz = Math.cos(s.yaw) * side;
            // The crust lifts and breaks on both sides, clods fly.
            const along = rnd(-0.6, 0.6);
            const ax = Math.cos(s.yaw);
            const az = -Math.sin(s.yaw);
            m.flakes.slab({ x: s.x + dx * 0.95 + ax * along, z: s.z + dz * 0.95 + az * along, dx, dz, lean: rnd(0.75, 1.15), height: rnd(0.7, 1.3), width: rnd(0.5, 0.95), delay: s.rise > 0 ? 0 : rnd(0, 0.12), stand: rnd(5, 9), color: rnd(0, 1) < 0.5 ? 0xb79c74 : 0x9a8362 });
            for (let i = 0; i < 4; i++) m.flakes.spawn({ kind: 'stone', x: s.x + dx * 0.6 + ax * rnd(-0.7, 0.7), y: s.y + rnd(0.2, 1.6), z: s.z + dz * 0.6 + az * rnd(-0.7, 0.7), vx: dx * rnd(1, 4), vy: rnd(3, 7.5), vz: dz * rnd(1, 4), size: rnd(0.07, 0.24), life: rnd(1, 2), color: rnd(0, 1) < 0.5 ? 0x86694a : 0xae9670 });
            m.volumes.spawn({ sheet: 'puff', x: s.x + dx * 0.5, y: s.y + 0.3, z: s.z + dz * 0.5, vx: dx * rnd(2, 4), vz: dz * rnd(2, 4), vy: rnd(0.6, 2.4), drag: 2.8, size: 0.9, grow: rnd(2, 3), life: rnd(1.1, 1.8), from: 0.12, snap: 1.5, fadeOut: 0.65, opacity: 0.7, smoke: 0xa88f6c, heat: 0 });
          }
        }
      }
      return;
    }
    const at = one ?? cover;
    if (cover.kind === 'ice') m.crystals.shards(at.x, at.y + 1, at.z, event === 'break' ? 20 : 6, event === 'break' ? 7 : 4, 0.28);
    else {
      // Chips off the face; a broken block comes down as stone and soil.
      const n = event === 'break' ? 22 : 9;
      for (let i = 0; i < n; i++) {
        const a = rnd(0, Math.PI * 2);
        const v = event === 'break' ? rnd(1.5, 6) : rnd(1, 4);
        m.flakes.spawn({ kind: 'stone', x: at.x, y: at.y + rnd(0.5, 2), z: at.z, vx: Math.cos(a) * v, vy: rnd(1, 5), vz: Math.sin(a) * v, size: rnd(0.06, event === 'break' ? 0.3 : 0.16), life: rnd(0.9, 1.9), color: i % 3 ? 0xae9670 : 0x86694a });
      }
    }
    if (cover.kind !== 'ice') m.dustRing(at.x, at.y + 0.2, at.z, event === 'break' ? 1.5 : 0.7, 0xb09a78, event === 'break' ? 10 : 5, event === 'break' ? 1.9 : 1);
  }
}
