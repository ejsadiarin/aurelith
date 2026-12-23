import { pathEnd, pathHalfWidth, pathPointAt, pathStart, type ShotPath, type TravelSpell } from '../game/aimPath';
import type { PathPoint } from '../game/aimShapes';
import { gravityShock, voidCollapse } from '../visuals/vfx/arts/matterArts';
import * as THREE from 'three';
import type Rapier from '@dimforge/rapier3d-compat';
import { CHARGE_THRESHOLD, type ChargeSpell } from '../game/aimShapes';
import type { Enemy, HitWeight } from '../game/Enemies';
import type { SpellId } from '../game/types';
import { rand } from './rng';
import { MirrorClones } from '../visuals/MirrorClones';
import type { Shot } from '../combat/elements/clash';
import { AnimeArts } from './AnimeArts';

/**
 * Anime Arts II, control arts (#26): Chains of Dawn, Mirror Legion and Twin
 * Gravity (Repel / Collapse). Paid and cooled down by the shared cast paths;
 * this layer adds the binds, clones and gravity fields, updated per frame with
 * pooled temporaries.
 */

export const CONTROL = {
  chains: { range: 9, maxTargets: 5, hold: 3, links: 12, perTarget: 3, yankTime: 0.32, bindSP: 0.7, yankSP: 2.4 },
  legion: { duration: 8, echo: 0.35, offsets: [[-2.4, -0.6], [2.4, -0.6], [0, -2.6]] as const },
  gravity: { repelRadius: 14, repelBodyRadius: 18, repelSP: 2.2, pullRadius: 24, enemyPull: 16, gather: 4.5, rocks: 40, launchSpeed: 38, launchRange: 42, launchSP: 1.5, launchSPCharge: 1.2 },
} as const;

const GOLD = { core: 0xffffff, mid: 0xffd36b, edge: 0xb8741a };
const PETAL = { core: 0xffffff, mid: 0xffc8de, edge: 0xc76a9a };
const VOID = { core: 0xf1e8ff, mid: 0x9a6bff, edge: 0x2a124f };

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _pts = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
const _t = { x: 0, y: 0, z: 0 };
const _imp = { x: 0, y: 0, z: 0 };
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3(1, 1, 1);
const _up = new THREE.Vector3(0, 1, 0);

interface ChainLine {
  ax: number;
  ay: number;
  az: number;
  /** Verlet points (current, previous), flat xyz. */
  p: Float32Array;
  q: Float32Array;
}

interface Bound {
  enemy: Enemy | null;
  body: Rapier.RigidBody | null;
  lines: ChainLine[];
  /** Hover anchor for bound rubble. */
  hx: number;
  hy: number;
  hz: number;
}

interface Yank {
  t: number;
  cx: number;
  cy: number;
  cz: number;
  starts: Array<{ x: number; z: number }>;
  done: boolean;
}

interface Singularity {
  x: number;
  y: number;
  z: number;
  t: number;
  rockTimer: number;
  rocks: number;
  fx: number;
  gathered: number;
  bodies: number;
}

interface GravityShot {
  x: number;
  y: number;
  z: number;
  dx: number;
  dz: number;
  travelled: number;
  /** #96: the flight the preview showed, and who stands in it. */
  path: ShotPath;
  victims: Array<{ enemy: Enemy; along: number }>;
  damage: number;
  fx: number;
  shot: Shot | null;
}

export class ControlArts extends AnimeArts {
  private readonly bound: Bound[] = [];
  private chainTimer = 0;
  private yank: Yank | null = null;
  private linkMesh: THREE.InstancedMesh | null = null;
  private clones: MirrorClones | null = null;
  protected legionTimer = 0;
  private echoBudget = 0;
  private singularity: Singularity | null = null;
  private gravityShot: GravityShot | null = null;
  private lastRepel = { bodies: 0, enemies: 0 };
  private launchedGathered = 0;

  // ---- cast hooks -----------------------------------------------------------

  protected override castSpell(spell: Exclude<SpellId, 'bolt'>): void {
    const pilgrim = this.pilgrim;
    if (!pilgrim || this.mode !== 'playing') return super.castSpell(spell);
    if (spell === 'gravity') {
      // A tap (Quick cast, hotbar) is Repel; Collapse needs the hold.
      if (!pilgrim.abilityUnlocked('gravity')) return super.castSpell(spell);
      this.executeChargedSpell('gravity', 0);
      return;
    }
    if (spell === 'chains' && this.bound.length > 0 && this.chainTimer > 0 && !this.yank) {
      // The recast is free: yank everything chained together.
      this.yankChains();
      return;
    }
    if (spell !== 'chains' && spell !== 'legion') return super.castSpell(spell);
    if (spell === 'chains' && pilgrim.abilityUnlocked('chains') && pilgrim.cooldowns.chains <= 0) {
      const point = this.getAimTarget('chains', 24);
      if (this.pickChainTargets(point, true) === 0) {
        this.audio.ui();
        this.showPlayerStatus('NOTHING TO BIND');
        return;
      }
    }
    const before = pilgrim.cooldowns[spell];
    super.castSpell(spell);
    if (!(before <= 0 && pilgrim.cooldowns[spell] > 0)) return;
    if (spell === 'chains') this.castChains(this.getAimTarget('chains', 24));
    else this.castLegion();
  }

  protected override fireChargedArt(spell: ChargeSpell, ratio: number, aimed: THREE.Vector3 | null): void {
    if (spell !== 'gravity') return super.fireChargedArt(spell, ratio, aimed);
    if (ratio < CHARGE_THRESHOLD.gravity || !this.singularity) {
      this.performAbility('gravity_repel', () => this.repel());
      return;
    }
    const path = this.skillShotPath;
    this.performAbility('gravity_launch', () => this.launchCollapse(ratio, path));
  }

  /** Mirror Legion: every blow the hero lands is echoed by the clones. */
  protected override applyHit(enemy: Enemy, amount: number, crit: boolean, source: string, weight: HitWeight): boolean {
    const killed = super.applyHit(enemy, amount, crit, source, weight);
    if (this.legionTimer > 0 && source !== 'legion' && !source.startsWith('reaction:') && amount > 0) this.echo(enemy, amount);
    return killed;
  }

  // ---- Chains of Dawn -------------------------------------------------------

  /** Fill `bound` (or just count when `dry`) with enemies, then loose rubble, near a point. */
  private pickChainTargets(point: THREE.Vector3, dry: boolean): number {
    const c = CONTROL.chains;
    const enemies = this.enemies.all
      .filter((e) => e.alive && !e.dying && Math.hypot(e.pos.x - point.x, e.pos.z - point.z) <= c.range + e.radius)
      .sort((a, b) => Math.hypot(a.pos.x - point.x, a.pos.z - point.z) - Math.hypot(b.pos.x - point.x, b.pos.z - point.z))
      .slice(0, c.maxTargets);
    const bodies: Rapier.RigidBody[] = [];
    if (enemies.length < c.maxTargets) {
      const want = c.maxTargets - enemies.length;
      const found: Array<{ body: Rapier.RigidBody; d: number }> = [];
      this.world.physics.world.forEachRigidBody((body) => {
        if (!body.isDynamic()) return;
        const p = body.translation(_t);
        const d = Math.hypot(p.x - point.x, p.z - point.z);
        if (d <= c.range && body.mass() > 0.3) found.push({ body, d });
      });
      found.sort((x, y) => x.d - y.d);
      for (const f of found.slice(0, want)) bodies.push(f.body);
    }
    if (dry) return enemies.length + bodies.length;
    this.releaseChains();
    for (const enemy of enemies) this.bound.push(this.makeBound(enemy, null, enemy.pos.x, enemy.pos.z));
    for (const body of bodies) {
      const p = body.translation(_t);
      const b = this.makeBound(null, body, p.x, p.z);
      b.hx = p.x;
      b.hy = this.world.heightAt(p.x, p.z) + 1.1;
      b.hz = p.z;
      this.bound.push(b);
    }
    return this.bound.length;
  }

  /**
   * Debris recycles, comes to rest as static rubble, or is cleared by Reset
   * world: a removed body's handle must never be touched again (Rapier panics).
   */
  private pruneBound(): void {
    const bodies = this.world.physics.world.bodies;
    for (let i = this.bound.length - 1; i >= 0; i--) {
      const b = this.bound[i];
      if (b.body && (bodies.get(b.body.handle) !== b.body || !b.body.isDynamic())) {
        b.body = null;
        if (!this.yank) this.bound.splice(i, 1);
      }
    }
  }

  private makeBound(enemy: Enemy | null, body: Rapier.RigidBody | null, x: number, z: number): Bound {
    const c = CONTROL.chains;
    const lines: ChainLine[] = [];
    for (let k = 0; k < c.perTarget; k++) {
      const a = (k / c.perTarget) * Math.PI * 2 + rand() * 0.8;
      const r = 1.5 + rand() * 0.6;
      const ax = x + Math.sin(a) * r;
      const az = z + Math.cos(a) * r;
      const ay = this.world.heightAt(ax, az);
      const p = new Float32Array(c.links * 3);
      for (let i = 0; i < c.links; i++) {
        p[i * 3] = ax;
        p[i * 3 + 1] = ay;
        p[i * 3 + 2] = az;
      }
      lines.push({ ax, ay, az, p, q: p.slice() });
    }
    return { enemy, body, lines, hx: x, hy: 0, hz: z };
  }

  private castChains(point: THREE.Vector3): void {
    const pilgrim = this.pilgrim;
    if (!pilgrim) return;
    this.performAbility('chains', () => {
      if (this.pickChainTargets(point, false) === 0) return;
      this.chainTimer = CONTROL.chains.hold * this.style.control;
      const kit = this.vfx.kit;
      const damage = pilgrim.stats.spellPower * CONTROL.chains.bindSP;
      for (const b of this.bound) {
        const x = b.enemy ? b.enemy.pos.x : b.hx;
        const z = b.enemy ? b.enemy.pos.z : b.hz;
        const y = this.world.heightAt(x, z) + 0.06;
        kit.spawn('sigil', { x, y, z, from: 2.6, to: 3.1, duration: CONTROL.chains.hold * this.style.control, erode: 0.3, spin: 0.6, ...GOLD, intensity: 2 });
        kit.spawn('ring', { x, y: y + 0.05, z, from: 0.5, to: 3.4, duration: 0.5, erode: 0.3, ...GOLD, intensity: 2.2 });
        for (const line of b.lines) kit.spawn('crack', { x: line.ax, y: line.ay + 0.04, z: line.az, yaw: rand() * Math.PI * 2, from: 1.2, to: 1.6, duration: 2.2, erode: 0.2, ...GOLD, intensity: 2 });
        if (b.enemy) {
          this.enemies.freeze(b.enemy, CONTROL.chains.hold * this.style.control);
          const rolled = this.rollDamage(damage);
          this.applyHit(b.enemy, rolled.damage, rolled.crit, 'chains', 'medium');
        } else if (b.body) {
          b.body.setLinearDamping(6);
          b.body.wakeUp();
        }
      }
      this.audio.cue('chains', { at: point, part: 'both' });
      this.shake(0.25, 0.3);
    });
  }

  private yankChains(): void {
    this.pruneBound();
    if (this.bound.length === 0) return;
    let cx = 0;
    let cz = 0;
    for (const b of this.bound) {
      if (b.enemy) {
        cx += b.enemy.pos.x;
        cz += b.enemy.pos.z;
      } else if (b.body) {
        const p = b.body.translation(_t);
        cx += p.x;
        cz += p.z;
      }
    }
    cx /= this.bound.length;
    cz /= this.bound.length;
    const cy = this.world.heightAt(cx, cz) + 1;
    this.yank = { t: 0, cx, cy, cz, starts: this.bound.map((b) => (b.enemy ? { x: b.enemy.pos.x, z: b.enemy.pos.z } : { x: b.hx, z: b.hz })), done: false };
    this.performAbility('chains_yank', () => undefined);
    for (const b of this.bound) {
      if (!b.body) continue;
      const p = b.body.translation(_t);
      const d = Math.max(0.1, Math.hypot(cx - p.x, cz - p.z));
      const speed = d / CONTROL.chains.yankTime;
      b.body.setLinearDamping(0.05);
      b.body.setLinvel({ x: ((cx - p.x) / d) * speed, y: 3, z: ((cz - p.z) / d) * speed }, true);
    }
    this.audio.cue('chains_yank', { at: _a.set(cx, cy, cz), part: 'release' });
  }

  private updateChains(dt: number): void {
    if (this.bound.length === 0) {
      if (this.linkMesh) this.linkMesh.count = 0;
      return;
    }
    const c = CONTROL.chains;
    this.pruneBound();
    const yank = this.yank;
    if (yank) {
      yank.t += dt;
      const k = Math.min(1, yank.t / c.yankTime);
      const e = k * k;
      this.bound.forEach((b, i) => {
        if (!b.enemy?.alive) return;
        const s = yank.starts[i];
        b.enemy.pos.x = s.x + (yank.cx - s.x) * e * 0.85;
        b.enemy.pos.z = s.z + (yank.cz - s.z) * e * 0.85;
      });
      if (k >= 1 && !yank.done) {
        yank.done = true;
        this.yankImpact(yank);
      }
      if (yank.t > c.yankTime + 0.15) {
        this.releaseChains();
        return;
      }
    } else {
      this.chainTimer -= dt;
      if (this.chainTimer <= 0) {
        this.releaseChains();
        return;
      }
    }
    // Bound rubble hovers at its anchor, straining against the chains.
    for (const b of this.bound) {
      if (!b.body || yank) continue;
      const p = b.body.translation(_t);
      const m = b.body.mass();
      _imp.x = (b.hx - p.x) * m * 6 * dt;
      _imp.y = (b.hy - p.y) * m * 8 * dt + m * 25 * dt;
      _imp.z = (b.hz - p.z) * m * 6 * dt;
      b.body.applyImpulse(_imp, true);
    }
    this.drawChains(dt);
  }

  private yankImpact(yank: Yank): void {
    const pilgrim = this.pilgrim;
    if (!pilgrim) return;
    const damage = pilgrim.stats.spellPower * CONTROL.chains.yankSP;
    const center = _a.set(yank.cx, yank.cy, yank.cz);
    for (const b of this.bound) {
      if (!b.enemy?.alive) continue;
      const rolled = this.rollDamage(damage);
      this.applyHit(b.enemy, rolled.damage, rolled.crit, 'chains', 'heavy');
    }
    this.world.damageDestruction(center, 3.2, damage, { heavy: true, color: GOLD.mid });
    const kit = this.vfx.kit;
    this.vfx.matter.fireBurst(yank.cx, yank.cy - 0.8, yank.cz, 1.3, 'sun');
    kit.distort(yank.cx, yank.cy, yank.cz, 0.6);
    this.feedback?.impact('heavy', center);
    this.audio.cue('chains_yank', { at: center, part: 'impact' });
    this.shake(0.55, 0.5);
  }

  private releaseChains(): void {
    this.pruneBound();
    for (const b of this.bound) if (b.body) b.body.setLinearDamping(0.05);
    this.bound.length = 0;
    this.yank = null;
    this.chainTimer = 0;
    if (this.linkMesh) this.linkMesh.count = 0;
  }

  private ensureLinks(): THREE.InstancedMesh {
    if (!this.linkMesh) {
      const c = CONTROL.chains;
      const geometry = new THREE.TorusGeometry(0.13, 0.035, 5, 10);
      const material = new THREE.MeshStandardMaterial({ color: 0xffd36b, emissive: 0xffa21f, emissiveIntensity: 1.6, metalness: 0.6, roughness: 0.35 });
      const mesh = new THREE.InstancedMesh(geometry, material, c.maxTargets * c.perTarget * c.links);
      mesh.name = 'chains-of-dawn';
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.scene.add(mesh);
      this.linkMesh = mesh;
      this.disposers.push(() => {
        mesh.removeFromParent();
        geometry.dispose();
        material.dispose();
      });
    }
    return this.linkMesh;
  }

  /** Verlet chains from the ground anchors to each bound target, drawn as instanced links. */
  private drawChains(dt: number): void {
    const c = CONTROL.chains;
    const mesh = this.ensureLinks();
    const seg = 0.27;
    const struggle = this.elapsed * 22;
    let n = 0;
    for (const b of this.bound) {
      let tx: number;
      let ty: number;
      let tz: number;
      if (b.enemy) {
        tx = b.enemy.pos.x;
        tz = b.enemy.pos.z;
        ty = b.enemy.pos.y + b.enemy.model.height * 0.55;
        // The struggle: a small shudder on the frozen pose.
        b.enemy.model.root.rotation.z = Math.sin(struggle + b.enemy.id) * 0.05;
      } else if (b.body) {
        const p = b.body.translation(_t);
        tx = p.x;
        ty = p.y;
        tz = p.z;
      } else continue;
      for (const line of b.lines) {
        const p = line.p;
        const q = line.q;
        const last = c.links - 1;
        // Integrate (gravity, light damping), pin both ends, then satisfy lengths.
        for (let i = 1; i < last; i++) {
          const o = i * 3;
          for (let k = 0; k < 3; k++) {
            const v = (p[o + k] - q[o + k]) * 0.92;
            q[o + k] = p[o + k];
            p[o + k] += v + (k === 1 ? -9 * dt * dt : 0);
          }
        }
        p[0] = line.ax;
        p[1] = line.ay;
        p[2] = line.az;
        p[last * 3] = tx;
        p[last * 3 + 1] = ty;
        p[last * 3 + 2] = tz;
        const total = Math.hypot(tx - line.ax, ty - line.ay, tz - line.az);
        const rest = Math.max(seg, (total * 1.02) / last);
        for (let iter = 0; iter < 4; iter++) {
          for (let i = 0; i < last; i++) {
            const o = i * 3;
            const dx = p[o + 3] - p[o];
            const dy = p[o + 4] - p[o + 1];
            const dz = p[o + 5] - p[o + 2];
            const d = Math.hypot(dx, dy, dz) || 1e-4;
            const diff = (d - rest) / d;
            const wa = i === 0 ? 0 : 0.5;
            const wb = i + 1 === last ? 0 : 0.5;
            const sum = wa + wb || 1;
            p[o] += dx * diff * (wa / sum);
            p[o + 1] += dy * diff * (wa / sum);
            p[o + 2] += dz * diff * (wa / sum);
            p[o + 3] -= dx * diff * (wb / sum);
            p[o + 4] -= dy * diff * (wb / sum);
            p[o + 5] -= dz * diff * (wb / sum);
          }
        }
        for (let i = 0; i < last; i++) {
          const o = i * 3;
          _a.set(p[o], p[o + 1], p[o + 2]);
          _b.set(p[o + 3], p[o + 4], p[o + 5]);
          _dir.subVectors(_b, _a);
          const len = _dir.length();
          if (len < 1e-4) continue;
          _dir.divideScalar(len);
          // Links alternate their twist, like a real chain.
          _q.setFromUnitVectors(_up, _dir);
          if (i % 2) _q.multiply(_twist);
          _a.add(_b).multiplyScalar(0.5);
          _s.set(1, Math.max(1, len / 0.26), 1);
          _m.compose(_a, _q, _s);
          mesh.setMatrixAt(n++, _m);
        }
      }
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
  }

  // ---- Mirror Legion --------------------------------------------------------

  private castLegion(): void {
    this.performAbility('legion', () => {
      if (!this.clones) {
        this.clones = new MirrorClones(this.scene, this.mage.root, 3);
        this.disposers.push(() => this.clones?.dispose());
      }
      this.legionTimer = CONTROL.legion.duration;
      const kit = this.vfx.kit;
      this.placeClones(0);
      for (let i = 0; i < 3; i++) {
        const p = this.clonePoint(i, _a);
        this.vfx.matter.volumes.spawn({ sheet: 'puff', x: p.x, y: p.y + 0.9, z: p.z, size: 0.8, grow: 2.4, life: 0.8, from: 0.15, snap: 1.6, fadeOut: 0.7, opacity: 0.6, smoke: 0xf0c8d4, heat: 0 });
      }
      this.audio.cue('legion', { at: this.playerPos, part: 'release' });
    });
  }

  private clonePoint(i: number, out: THREE.Vector3): THREE.Vector3 {
    const [ox, oz] = CONTROL.legion.offsets[i];
    const yaw = this.playerFacing;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    // Offsets are in the hero's frame: x right, z forward.
    const x = this.playerPos.x + ox * c + oz * s;
    const z = this.playerPos.z - ox * s + oz * c;
    return out.set(x, this.world.heightAt(x, z), z);
  }

  private placeClones(fadeIn: number): void {
    const clones = this.clones;
    if (!clones?.ready) return;
    const t = this.legionTimer;
    const fade = Math.min(1, (CONTROL.legion.duration - t) / 0.35 + fadeIn, t / 0.5);
    for (let i = 0; i < 3; i++) {
      const p = this.clonePoint(i, _a);
      clones.place(i, p.x, p.y, p.z, this.playerFacing, 0.42 * Math.max(0, fade), 0xcfe8ff);
    }
    clones.sync();
  }

  private echo(enemy: Enemy, amount: number): void {
    const clones = this.clones;
    for (let i = 0; i < 3; i++) {
      const delay = 0.06 + i * 0.05;
      this.scheduler.schedule(delay, () => {
        if (this.legionTimer <= 0 || !enemy.alive) return;
        this.applyHit(enemy, amount * CONTROL.legion.echo, false, 'legion', 'light');
        // Ribbons are capped per frame: an AoE on a crowd must not flood the kit.
        if (this.echoBudget <= 0) return;
        this.echoBudget--;
        const from = clones?.ready ? clones.chest(i, _pts[0]) : this.clonePoint(i, _pts[0]).setY(this.playerPos.y + 1.2);
        _pts[2].set(enemy.pos.x, enemy.pos.y + enemy.model.height * 0.55, enemy.pos.z);
        _pts[1].lerpVectors(from, _pts[2], 0.5).setY((from.y + _pts[2].y) / 2 + 0.6);
        this.vfx.kit.ribbon('trail', _pts, 3, { width: 0.12, duration: 0.3, reveal: 0.12, erode: 0.4, ...PETAL, intensity: 2.2 });
      });
    }
  }

  private updateLegion(dt: number): void {
    this.echoBudget = 6;
    if (this.legionTimer <= 0) return;
    this.legionTimer -= dt;
    if (this.legionTimer <= 0) {
      this.legionTimer = 0;
      this.clones?.hideAll();
      const kit = this.vfx.kit;
      for (let i = 0; i < 3; i++) {
        const p = this.clonePoint(i, _a);
        // They fall away as petals.
        for (let k = 0; k < 4; k++) {
          _pts[0].set(p.x + (rand() - 0.5) * 0.6, p.y + 0.4 + rand() * 1.4, p.z + (rand() - 0.5) * 0.6);
          _pts[2].set(_pts[0].x + (rand() - 0.5) * 3, _pts[0].y + 1.5 + rand() * 1.5, _pts[0].z + (rand() - 0.5) * 3);
          _pts[1].lerpVectors(_pts[0], _pts[2], 0.5).x += 0.6;
          kit.ribbon('trail', _pts, 3, { width: 0.1, duration: 0.9, reveal: 0.5, erode: 0.5, ...PETAL, intensity: 1.8 });
        }
        kit.spawn('ring', { x: p.x, y: p.y + 0.05, z: p.z, from: 0.4, to: 1.6, duration: 0.6, erode: 0.4, ...PETAL, intensity: 1.6 });
      }
      this.audio.cue('legion', { at: this.playerPos, part: 'impact' });
      return;
    }
    this.placeClones(0);
  }

  // ---- Twin Gravity ---------------------------------------------------------

  private repel(): void {
    const pilgrim = this.pilgrim;
    if (!pilgrim) return;
    const g = CONTROL.gravity;
    const cx = this.playerPos.x;
    const cz = this.playerPos.z;
    const cy = this.world.heightAt(cx, cz);
    const damage = pilgrim.stats.spellPower * g.repelSP;
    let enemies = 0;
    for (const enemy of this.enemies.all) {
      if (!enemy.alive) continue;
      const d = Math.hypot(enemy.pos.x - cx, enemy.pos.z - cz);
      if (d > g.repelRadius + enemy.radius) continue;
      _dir.set(enemy.pos.x - cx, 0, enemy.pos.z - cz).normalize();
      const k = 1 - 0.5 * Math.min(1, d / g.repelRadius);
      const rolled = this.rollDamage(damage * k);
      this.applyHit(enemy, rolled.damage, rolled.crit, 'gravity', 'heavy');
      this.enemies.react(enemy, _dir, 3.2 * k, 3.5 * k, 0.6);
      enemies++;
    }
    let bodies = 0;
    this.world.physics.world.forEachRigidBody((body) => {
      if (!body.isDynamic()) return;
      const p = body.translation(_t);
      const d = Math.hypot(p.x - cx, p.z - cz);
      if (d > g.repelBodyRadius) return;
      const m = body.mass();
      const k = (1 - d / g.repelBodyRadius) * 16 + 5;
      const inv = d > 0.01 ? 1 / d : 0;
      _imp.x = (p.x - cx) * inv * k * m;
      _imp.y = 5 * m;
      _imp.z = (p.z - cz) * inv * k * m;
      body.applyImpulse(_imp, true);
      bodies++;
    });
    this.lastRepel = { bodies, enemies };
    this.elements.blast('gravity', _a.set(cx, cy, cz), g.repelRadius * 0.6);
    this.world.damageDestruction(_a.set(cx, cy + 1, cz), g.repelRadius * 0.6, damage * 0.6, { heavy: true, color: VOID.mid });
    const kit = this.vfx.kit;
    gravityShock(this.vfx.matter, kit, cx, cy, cz, g.repelRadius);
    this.feedback?.impact('heavy', _a.set(cx, cy + 1, cz));
    this.shake(0.5, 0.45);
  }

  /** While Collapse is held: the singularity gathers the field. */
  private updateSingularity(dt: number): void {
    const holding = this.chargeState.active && this.chargeState.spell === 'gravity' && this.chargeState.ratio >= CHARGE_THRESHOLD.gravity;
    if (!holding) {
      if (this.singularity && !(this.chargeState.active && this.chargeState.spell === 'gravity')) {
        // Released into a launch (handled in fireChargedArt) or cancelled: let go.
        if (!this.launchPending) this.singularity = null;
      }
      return;
    }
    const g = CONTROL.gravity;
    if (!this.singularity) {
      const yaw = this.playerFacing;
      const x = this.playerPos.x + Math.sin(yaw) * 8;
      const z = this.playerPos.z + Math.cos(yaw) * 8;
      this.singularity = { x, y: this.singularityHeight(x, z), z, t: 0, rockTimer: 0, rocks: 0, fx: 0, gathered: 0, bodies: 0 };
    }
    const s = this.singularity;
    s.t += dt;
    const ratio = this.chargeState.ratio;
    // Loose rocks torn from the ground.
    s.rockTimer -= dt;
    if (s.rockTimer <= 0 && s.rocks < g.rocks) {
      s.rockTimer = 0.07;
      for (let i = 0; i < 2; i++) {
        const a = rand() * Math.PI * 2;
        const r = 5 + rand() * 9;
        s.rocks += this.world.spawnRubble(s.x + Math.sin(a) * r, s.z + Math.cos(a) * r, 2, 0.6);
      }
    }
    // Every dynamic body in reach falls toward the point and is crushed into a sphere.
    let gathered = 0;
    let bodies = 0;
    const pull = 18 + ratio * 26;
    this.world.physics.world.forEachRigidBody((body) => {
      if (!body.isDynamic()) return;
      const p = body.translation(_t);
      const dx = s.x - p.x;
      const dy = s.y - p.y;
      const dz = s.z - p.z;
      const d = Math.hypot(dx, dy, dz);
      if (d > g.pullRadius) return;
      bodies++;
      const m = body.mass();
      const inv = 1 / Math.max(0.3, d);
      if (d < g.gather) {
        gathered++;
        // Inside the core: a stiff spring and heavy damping hold the sphere together.
        const v = body.linvel(_t);
        _imp.x = (dx * 14 - v.x * 5) * m * dt;
        _imp.y = (dy * 14 - v.y * 5 + 25) * m * dt;
        _imp.z = (dz * 14 - v.z * 5) * m * dt;
      } else {
        _imp.x = dx * inv * pull * m * dt;
        _imp.y = (dy * inv * pull + 25) * m * dt;
        _imp.z = dz * inv * pull * m * dt;
      }
      body.applyImpulse(_imp, true);
    });
    s.gathered = gathered;
    s.bodies = bodies;
    // Hollow are dragged in and held aloft.
    for (const enemy of this.enemies.all) {
      if (!enemy.alive || enemy.dying) continue;
      const dx = s.x - enemy.pos.x;
      const dz = s.z - enemy.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > g.enemyPull || d < 0.01) continue;
      const step = Math.min(Math.max(0, d - 1.4), (4 + ratio * 8) * dt);
      enemy.pos.x += (dx / d) * step;
      enemy.pos.z += (dz / d) * step;
      enemy.staggerTimer = Math.max(enemy.staggerTimer, 0.25);
      enemy.airHeight = Math.max(enemy.airHeight, Math.min(1.6, enemy.airHeight + dt * 2));
      enemy.airVelocity = Math.max(enemy.airVelocity, 0);
    }
    this.vfx.matter.edges.orb('void', s.x, s.y, s.z, 0.5 + ratio * 1.5);
    s.fx -= dt;
    if (s.fx <= 0) {
      s.fx = 0.07;
      const kit = this.vfx.kit;
      const a = rand() * Math.PI * 2;
      const rr = 6 + rand() * 10;
      _pts[0].set(s.x + Math.sin(a) * rr, s.y - 2 + rand() * 4, s.z + Math.cos(a) * rr);
      _pts[2].set(s.x, s.y, s.z);
      _pts[1].lerpVectors(_pts[0], _pts[2], 0.5).y += 1;
      kit.ribbon('trail', _pts, 3, { width: 0.16, duration: 0.3, reveal: 0.6, erode: 0.5, ...VOID, intensity: 1.8 });
    }
  }

  /** Set between the release and the launch pose's release marker. */
  private launchPending = false;

  protected override executeChargedSpell(spell: ChargeSpell, ratio: number): boolean {
    if (spell === 'gravity' && ratio >= CHARGE_THRESHOLD.gravity && this.singularity) this.launchPending = true;
    const ok = super.executeChargedSpell(spell, ratio);
    if (!ok) this.launchPending = false;
    return ok;
  }

  protected override liveEffects(): Array<{ kind: string; x: number; y: number; z: number }> {
    const out = super.liveEffects();
    const s = this.gravityShot;
    if (s) out.push({ kind: 'gravity', x: s.x, y: s.y, z: s.z });
    return out;
  }

  /** #96: it opens over the ground, or level with a hero standing high on rock. */
  private singularityHeight(x: number, z: number): number {
    const ground = this.world.heightAt(x, z);
    return (this.flight.active ? ground : Math.max(ground, this.playerPos.y)) + 3.2;
  }

  /** #96: the collapse is thrown from the singularity (or where it will open). */
  protected override pathOrigin(spell: TravelSpell, ratio: number, aim: PathPoint, out: PathPoint): PathPoint {
    if (spell !== 'gravity') return super.pathOrigin(spell, ratio, aim, out);
    const s = this.singularity;
    if (s) {
      out.x = s.x;
      out.y = s.y;
      out.z = s.z;
    } else {
      out.x = this.playerPos.x + Math.sin(this.playerFacing) * 8;
      out.z = this.playerPos.z + Math.cos(this.playerFacing) * 8;
      out.y = this.singularityHeight(out.x, out.z);
    }
    return out;
  }

  /**
   * What the singularity drags in ends up under the cursor and right beside it,
   * where the way from one to the other means nothing: there it is thrown the way
   * the hero aims.
   */
  protected override shapeAim(spell: TravelSpell, ratio: number, aim: PathPoint): void {
    const s = this.singularity;
    if (spell !== 'gravity' || !s) return super.shapeAim(spell, ratio, aim);
    const near = 1 - THREE.MathUtils.smoothstep(Math.hypot(aim.x - s.x, aim.y - s.y, aim.z - s.z), 3, 7);
    if (near <= 0) return;
    const dx = aim.x - this.playerPos.x;
    const dz = aim.z - this.playerPos.z;
    const d = Math.hypot(dx, dz);
    const ux = d > 0.5 ? dx / d : Math.sin(this.playerFacing);
    const uz = d > 0.5 ? dz / d : Math.cos(this.playerFacing);
    const x = s.x + ux * 12;
    const z = s.z + uz * 12;
    aim.x += (x - aim.x) * near;
    aim.z += (z - aim.z) * near;
    aim.y += (this.world.heightAt(x, z) - aim.y) * near;
  }

  private launchCollapse(ratio: number, committed: ShotPath | null): void {
    this.launchPending = false;
    const s = this.singularity;
    const pilgrim = this.pilgrim;
    if (!s || !pilgrim) {
      this.singularity = null;
      return;
    }
    const g = CONTROL.gravity;
    // Built while the singularity still stands: it is where the flight starts.
    const path = committed ?? this.buildShot('gravity', ratio, this.shotAim(null));
    this.singularity = null;
    this.lastShot = { spell: 'gravity', path };
    const end = pathEnd(path, _pts[0]);
    let dx = end.x - s.x;
    let dz = end.z - s.z;
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    let gathered = 0;
    this.world.physics.world.forEachRigidBody((body) => {
      if (!body.isDynamic()) return;
      const p = body.translation(_t);
      if (Math.hypot(p.x - s.x, p.y - s.y, p.z - s.z) > g.gather + 1.5) return;
      gathered++;
      body.setLinvel({ x: dx * g.launchSpeed + (rand() - 0.5) * 3, y: 3 + rand() * 2 + ((end.y - s.y) / len) * g.launchSpeed, z: dz * g.launchSpeed + (rand() - 0.5) * 3 }, true);
    });
    this.launchedGathered = gathered;
    const damage = pilgrim.stats.spellPower * (g.launchSP + g.launchSPCharge * ratio);
    const victims = this.pathEnemies(path, pathHalfWidth('gravity', false, 0));
    const start = pathStart(path, _pts[1]);
    this.gravityShot = { x: start.x, y: start.y, z: start.z, dx, dz, travelled: 0, path, victims, damage, fx: 0, shot: this.elements.follow('gravity', _a.set(s.x, s.y, s.z), 1.8, ratio) };
    this.playerFacing = Math.atan2(dx, dz);
    this.audio.cue('gravity_launch', { at: _a.set(s.x, s.y, s.z), part: 'release' });
    this.shake(0.35, 0.3);
  }

  private updateGravityShot(dt: number): void {
    const shot = this.gravityShot;
    if (!shot) return;
    const g = CONTROL.gravity;
    const step = g.launchSpeed * dt;
    const px = shot.x;
    const py = shot.y;
    const pz = shot.z;
    shot.travelled = Math.min(shot.path.length, shot.travelled + step);
    const at = pathPointAt(shot.path, shot.travelled, _pts[0]);
    shot.x = at.x;
    shot.y = at.y;
    shot.z = at.z;
    // #77: a wall it can't break, or a stronger skill, sets it off there.
    const stopped = !this.elements.carry(shot.shot, _a.set(shot.x, shot.y, shot.z));
    for (let i = shot.victims.length - 1; i >= 0; i--) {
      const { enemy, along } = shot.victims[i];
      // The pull reaches them as the sphere's edge does.
      if (!enemy.alive || shot.travelled < along - 2) continue;
      shot.victims.splice(i, 1);
      const rolled = this.rollDamage(shot.damage);
      this.applyHit(enemy, rolled.damage, rolled.crit, 'gravity', 'heavy');
      this.enemies.react(enemy, _dir.set(shot.dx, 0, shot.dz), 4, 3, 0.8);
    }
    const ground = this.world.heightAt(shot.x, shot.z);
    if (shot.y - ground < 3) this.world.damageDestructionLine(_a.set(px, py, pz), _b.set(shot.x, shot.y, shot.z), 2.6, shot.damage * 0.25, { heavy: true, color: VOID.mid });
    this.vfx.matter.edges.orb('void', shot.x, shot.y, shot.z, 1.3);
    if (stopped || shot.travelled >= shot.path.length) {
      // It breaks on the ground if it is near it, else where it is.
      const low = shot.y - ground < 3;
      const cy = low ? ground : shot.y;
      const center = _a.set(shot.x, cy, shot.z);
      this.elements.end(shot.shot);
      this.elements.blast('gravity', center, 4.5);
      this.world.damageDestruction(center, 4.5, shot.damage, { heavy: true, color: VOID.mid, craterRadius: low ? 3.4 : 0, craterDepth: 1.4, spare: this.footing() });
      const kit = this.vfx.kit;
      voidCollapse(this.vfx.matter, shot.x, cy + 0.8, shot.z, 2);
      kit.distort(shot.x, cy + 1, shot.z, 0.8);
      this.feedback?.impact('heavy', center);
      this.audio.cue('gravity_launch', { at: center, part: 'impact' });
      this.shake(0.6, 0.5);
      this.gravityShot = null;
    }
  }

  // ---- frame / reset / debug -------------------------------------------------

  protected updateControlArts(dt: number): void {
    this.updateChains(dt);
    this.updateLegion(dt);
    this.updateSingularity(dt);
    this.updateGravityShot(dt);
  }

  protected resetControlArts(): void {
    this.releaseChains();
    this.legionTimer = 0;
    this.clones?.hideAll();
    this.singularity = null;
    this.gravityShot = null;
    this.launchPending = false;
  }

  /** Harness surface (part of `__aurelith.arts`). */
  controlState(): {
    chains: { bound: number; enemies: number; bodies: number; timer: number; yanking: boolean };
    legion: { timer: number; clones: boolean };
    gravity: { singularity: { gathered: number; bodies: number; rocks: number; t: number } | null; shot: boolean; lastRepel: { bodies: number; enemies: number }; launched: number; stepMs: number };
  } {
    const s = this.singularity;
    return {
      chains: {
        bound: this.bound.length,
        enemies: this.bound.filter((b) => b.enemy).length,
        bodies: this.bound.filter((b) => b.body).length,
        timer: this.chainTimer,
        yanking: Boolean(this.yank),
      },
      legion: { timer: this.legionTimer, clones: Boolean(this.clones?.ready) },
      gravity: {
        singularity: s ? { gathered: s.gathered, bodies: s.bodies, rocks: s.rocks, t: s.t } : null,
        shot: Boolean(this.gravityShot),
        lastRepel: { ...this.lastRepel },
        launched: this.launchedGathered,
        stepMs: this.world.physics.stats.stepMs,
      },
    };
  }
}

const _twist = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
