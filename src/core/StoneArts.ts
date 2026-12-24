import * as THREE from 'three';
import { releaseAfter } from '../game/builds';
import { STONE, boulderOf, boulderSeconds, pillarSpec, ridgeSpecs, shardDamage } from '../combat/stone';
import { enemiesInCone } from '../combat/HitResolver';
import type { Shot } from '../combat/elements/clash';
import { COVER, type Cover } from '../combat/elements/CoverField';
import { buildBoulder, stoneMaterial } from '../combat/elements/coverMesh';
import type { EdgeElement } from '../combat/elements/table';
import type { Enemy, HitWeight } from '../game/Enemies';
import { pathPointAt, type ShotPath } from '../game/aimPath';
import type { PathPoint } from '../game/aimShapes';
import type { SpellId } from '../game/types';
import { faultFire } from '../visuals/vfx/arts/fireAxeArts';
import { boulderCrash, boulderShed, boulderTear, breakerBlow, breakerBurst, faultlineBreak, upheavalBulge, upheavalRise, wallLifted } from '../visuals/vfx/arts/stoneArts';
import { distanceXZ, type GameOptions } from './GameSupport';
import { UltimateArts } from './UltimateArts';

/**
 * The Stone set (#101): Upheaval and Boulder, and what Faultline and
 * Stonebreaker do to the ground once `BladeArts` has swung them. The rock is
 * raised cover (`ElementSystem.cover`), so every wall rule holds for it.
 * Numbers and rules: `combat/stone`.
 */
export type StoneSkillId = 'upheaval' | 'boulder' | 'faultline' | 'stonebreaker';

interface Rising {
  t: number;
  beat: number;
  x: number;
  z: number;
  yaw: number;
}

interface Rock {
  phase: 'torn' | 'flying';
  t: number;
  size: number;
  damage: number;
  charge: number;
  from: THREE.Vector3;
  pos: THREE.Vector3;
  /** Where it was when it was thrown: it eases onto its flight from there. */
  hand: THREE.Vector3;
  path: ShotPath | null;
  seconds: number;
  shot: Shot | null;
  edge: EdgeElement | null;
  /** Torn out of a wall: that wall lets it by until it is clear of it. */
  clear: boolean;
  shed: number;
  spin: THREE.Vector3;
  q: THREE.Quaternion;
}

/** Something running along a line after the blow: Faultline's split, Stonebreaker's pieces. */
interface Wave {
  id: 'faultline' | 'stonebreaker';
  t: number;
  done: number;
  steps: number;
  x: number;
  z: number;
  yaw: number;
  reach: number;
  power: number;
  shot: Shot | null;
  edge: EdgeElement | null;
  struck: Set<number>;
}

export interface StoneRecord {
  id: StoneSkillId;
  hits: number;
  power: number;
  edge: EdgeElement | null;
  /** Upheaval: blocks lifted. Stonebreaker: blocks burst. Faultline: blocks raised. */
  blocks: number;
  /** Upheaval: the hero went up with it. Boulder: torn out of a raised wall. */
  special: boolean;
}

const ROCKS = 3;
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();
const _pt: PathPoint = { x: 0, y: 0, z: 0 };

export class StoneArts extends UltimateArts {
  private readonly rising: Rising[] = [];
  private readonly rocks: Rock[] = [];
  private readonly waves: Wave[] = [];
  private rockMesh: THREE.InstancedMesh | null = null;
  private lastStone: StoneRecord | null = null;

  protected override initBase(container: HTMLElement, options: GameOptions = {}): void {
    super.initBase(container, options);
    const geometry = buildBoulder();
    const material = stoneMaterial();
    const mesh = (this.rockMesh = new THREE.InstancedMesh(geometry, material, ROCKS));
    mesh.name = 'thrown-rock';
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.count = 0;
    this.scene.add(mesh);
    this.disposers.push(() => {
      mesh.removeFromParent();
      mesh.dispose();
      geometry.dispose();
      material.dispose();
    });
  }

  private record(id: StoneSkillId, power: number): StoneRecord {
    return (this.lastStone = { id, hits: 0, power, edge: null, blocks: 0, special: false });
  }

  /** One blow of the set; `edge` is what the stone took up on its way. */
  protected stoneHit(enemy: Enemy, power: number, weight: HitWeight, id: StoneSkillId, edge: EdgeElement | null): void {
    if (!enemy.alive || !this.pilgrim) return;
    const rolled = this.rollDamage(this.pilgrim.stats.spellPower * power);
    this.elements.edge = edge;
    this.applyHit(enemy, rolled.damage, rolled.crit, id, weight);
    this.elements.edge = null;
    if (this.lastStone?.id === id) this.lastStone.hits++;
  }

  protected override castSpell(spell: Exclude<SpellId, 'bolt'>): void {
    const pilgrim = this.pilgrim;
    if (spell !== 'boulder' || !pilgrim) {
      super.castSpell(spell);
      return;
    }
    const before = pilgrim.cooldowns.boulder;
    super.castSpell(spell);
    if (before <= 0 && pilgrim.cooldowns.boulder > 0) this.tearRock();
  }

  // ---- Upheaval ------------------------------------------------------------------

  protected override castUpheaval(target: THREE.Vector3): void {
    const p = this.playerPos;
    const own = distanceXZ(target, p) < STONE.upheaval.ride;
    // Under the hero's own feet it follows them to the last step.
    const x = own ? p.x : target.x;
    const z = own ? p.z : target.z;
    this.rising.push({ t: 0, beat: 0, x, z, yaw: own ? this.playerFacing : Math.atan2(x - p.x, z - p.z) });
    this.shake(0.14, 0.4);
    this.fireHint('upheaval', 'Upheaval. Aim it at your own feet to ride the pillar up, or under a raised wall to lift it.', 5000);
  }

  private updateRising(dt: number): void {
    const { tell, radius } = STONE.upheaval;
    for (let i = this.rising.length - 1; i >= 0; i--) {
      const r = this.rising[i];
      r.t += dt;
      while (r.beat < 4 && r.t >= (r.beat * tell) / 4) {
        upheavalBulge(this.vfx.matter, r.x, this.world.heightAt(r.x, r.z), r.z, radius, r.beat / 3);
        r.beat++;
      }
      if (r.t < tell) continue;
      this.rising.splice(i, 1);
      this.upheave(r);
    }
  }

  private upheave(r: Rising): void {
    const u = STONE.upheaval;
    const y = this.world.heightAt(r.x, r.z);
    const at = _a.set(r.x, y, r.z).clone();
    const last = this.record('upheaval', u.damage);
    const p = this.playerPos;
    const wall = this.elements.cover.near(r.x, r.z, 0.7);
    let cover: Cover | null;
    let riding: boolean;
    if (wall) {
      const under = wall.segments[wall.segment];
      riding = !this.flight.active && Math.hypot(p.x - under.x, p.z - under.z) < under.halfWidth + 0.4 && p.y > under.y + under.height * under.rise - 0.6;
      last.blocks = this.elements.cover.lift(wall, r.x, r.z, u.wall, u.lift, u.tallest, riding ? this.rideSeconds(under.y + Math.min(u.tallest, under.height + u.lift)) : 0);
      for (let i = 0; i < wall.used; i++) {
        const s = wall.segments[i];
        if (s.standing && Math.hypot(s.x - r.x, s.z - r.z) < u.wall + s.halfWidth) wallLifted(this.vfx.matter, s.x, s.y, s.z, s.height, s.halfWidth);
      }
      cover = wall;
    } else {
      riding = !this.flight.active && Math.hypot(p.x - r.x, p.z - r.z) < u.ride && p.y < y + 1.2;
      // Someone who only stands near is not walled in: the block is left out.
      cover = this.elements.raiseRock([pillarSpec(r.x, r.z, r.yaw)], { look: 'pillar', hp: u.hp, life: u.life, crumbles: true, soft: riding ? this.rideSeconds(y + u.height) : 0 }, riding);
      if (cover) last.blocks = 1;
    }
    for (const enemy of this.enemies.enemiesInRadius(at, u.radius)) {
      if (enemy.airHeight > 3) continue;
      this.stoneHit(enemy, u.damage, 'heavy', 'upheaval', null);
      _dir.set(enemy.pos.x - r.x, 0, enemy.pos.z - r.z);
      if (_dir.lengthSq() < 0.01) _dir.set(Math.sin(r.yaw), 0, Math.cos(r.yaw));
      if (enemy.alive) this.enemies.react(enemy, _dir.normalize(), 0.5, u.launch, 0.7);
      this.elements.cover.pushOut(enemy.pos, enemy.radius);
    }
    if (riding && cover) {
      const s = cover.segments[wall ? wall.segment : 0];
      this.rideUp(s.y + s.height);
      last.special = true;
    }
    this.elements.mark('upheaval', at, u.radius);
    // Timber and masonry over it are broken from below; the pillar fills its own hole.
    this.world.damageDestruction(at, u.radius, (this.pilgrim?.stats.spellPower ?? 0) * u.damage * 0.7, { heavy: true, color: 0xb59a78, craterRadius: 0 });
    upheavalRise(this.vfx.matter, this.vfx.kit, r.x, y, r.z, u.half, u.height);
    this.audio.cue('upheaval_rise', { at });
    this.shake(0.42, 0.5);
    this.combatKick(3.4);
  }

  private rideSeconds(top: number): number {
    return Math.max(COVER.rise, 0.12 * (top - this.playerPos.y));
  }

  /** The hero goes up with the ground under them and is set down on top. */
  private rideUp(top: number): void {
    const from = this.playerPos.y;
    this.dash = null;
    this.airborne = true;
    this.airY = from;
    this.jumpFromY = -Infinity;
    this.moveTarget = null;
    this.leap = { t: 0, dur: this.rideSeconds(top), height: 0.35, from, to: top + 0.02 };
  }

  // ---- Boulder ---------------------------------------------------------------------

  /** From the press: the rock comes out of the ground, or out of a raised wall, and up over the hand. */
  private tearRock(): void {
    const p = this.playerPos;
    const f = this.playerFacing;
    const wall = this.elements.takeBlock(STONE.boulder.reach, _a);
    if (!wall) {
      // Ahead and to the right, clear of the feet.
      _a.set(p.x + Math.sin(f) * 1.3 - Math.cos(f) * 1.5, 0, p.z + Math.cos(f) * 1.3 + Math.sin(f) * 1.5);
      _a.y = this.world.heightAt(_a.x, _a.z);
      if (Math.abs(_a.y - p.y) < 1.5) this.world.damageDestruction(_a, 0.9, 0, { craterRadius: 0.95, craterDepth: 0.5, color: 0x86694a, spare: { ...this.footing(), inner: 0.8, outer: 1.2 } });
      else _a.copy(p);
    }
    const rock = boulderOf(wall);
    const last = this.record('boulder', rock.damage);
    last.special = wall;
    if (this.rocks.length >= ROCKS) this.dropRock(0);
    this.rocks.push({
      phase: 'torn', t: 0, ...rock, from: _a.clone(), pos: _a.clone(), hand: new THREE.Vector3(), path: null, seconds: 0, shot: null, edge: null, shed: 0, clear: !wall,
      spin: new THREE.Vector3(1.3, 0.7, 0.4), q: new THREE.Quaternion().setFromEuler(_e.set(p.x, p.z, f)),
    });
    boulderTear(this.vfx.matter, _a.x, _a.y, _a.z, wall);
    this.shake(0.16, 0.3);
    this.fireHint('boulder', 'Boulder. Throw it over fire and it burns; beside raised stone it is torn out of the wall, and hits harder.', 5200);
  }

  protected override castBoulder(target: THREE.Vector3): void {
    const rock = this.rocks.find((r) => r.phase === 'torn');
    if (!rock) return;
    const path = this.shotPath ?? this.buildShot('boulder', 0, this.aimPoint ? this.shotAim(null) : target);
    this.lastShot = { spell: 'boulder', path };
    rock.phase = 'flying';
    rock.t = 0;
    rock.path = path;
    rock.seconds = boulderSeconds(path.length);
    rock.hand.copy(rock.pos);
    if (rock.clear) rock.shot = this.elements.follow('boulder', rock.pos, rock.size, rock.charge);
    const e = pathPointAt(path, path.length, _pt);
    if (Math.hypot(e.x - this.playerPos.x, e.z - this.playerPos.z) > 0.3) this.playerFacing = Math.atan2(e.x - this.playerPos.x, e.z - this.playerPos.z);
    const speed = path.length / rock.seconds;
    rock.spin.set(speed * 0.35, 0.8, 0.5);
    this.audio.cue('boulder_throw', { at: this.playerPos });
    this.combatKick(2);
  }

  private updateRocks(dt: number): void {
    const mesh = this.rockMesh;
    for (let i = this.rocks.length - 1; i >= 0; i--) {
      const r = this.rocks[i];
      r.t += dt;
      const x = r.pos.x;
      const z = r.pos.z;
      if (r.phase === 'torn') {
        // Thrown nothing: the hero was stopped before the release.
        const windup = releaseAfter(this.pilgrim?.family ?? 'staff', 'boulder', STONE.boulder.windup);
        if (r.t > windup + 0.1 || this.mage.action.id !== 'boulder') {
          this.dropRock(i);
          continue;
        }
        const u = Math.min(1, r.t / (windup * 0.8));
        const up = u * u * (3 - 2 * u);
        const p = this.playerPos;
        const f = this.playerFacing;
        const side = 0.3 + r.size * 0.3;
        _b.set(p.x - Math.cos(f) * side - Math.sin(f) * 0.15, p.y + 2.05 + r.size, p.z + Math.sin(f) * side - Math.cos(f) * 0.15);
        r.pos.lerpVectors(r.from, _b, up);
        r.pos.y = r.from.y + (_b.y - r.from.y) * Math.min(1, up * 1.12) - (1 - u) * r.size * 0.6;
      } else if (this.flyRock(r)) {
        this.rocks.splice(i, 1);
        continue;
      }
      r.shed -= dt;
      const vx = dt > 0 ? (r.pos.x - x) / dt : 0;
      const vz = dt > 0 ? (r.pos.z - z) / dt : 0;
      if (r.shed <= 0) {
        r.shed = 0.028;
        boulderShed(this.vfx.matter, r.pos.x, r.pos.y, r.pos.z, r.size, r.edge, vx, vz);
      }
      // It rolls over the way it goes.
      const f = this.playerFacing;
      const l = Math.hypot(vx, vz);
      _dir.set(l > 0.5 ? vz / l : Math.cos(f), 0, l > 0.5 ? -vx / l : -Math.sin(f));
      r.q.premultiply(_q.setFromAxisAngle(_dir, r.spin.x * dt)).normalize();
    }
    if (!mesh) return;
    if (this.rocks.length === 0 && mesh.count === 0) return;
    mesh.count = this.rocks.length;
    for (let i = 0; i < this.rocks.length; i++) {
      const r = this.rocks[i];
      mesh.setMatrixAt(i, _m.compose(r.pos, r.q, _s.setScalar(r.size * 2)));
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  /** One step of the flight; true when it is over. */
  private flyRock(r: Rock): boolean {
    const path = r.path!;
    const u = Math.min(1, r.t / r.seconds);
    pathPointAt(path, path.length * u, _pt);
    // Off the hand and onto the drawn arc within the first tenth of a second.
    const k = Math.min(1, r.t / 0.1);
    _b.set(_pt.x, _pt.y, _pt.z);
    if (k < 1) _b.lerpVectors(r.hand, _b, k);
    const over = _b.y - this.world.heightAt(_b.x, _b.z);
    if (over < STONE.boulder.dip) {
      const edge = this.elements.takeUp(r.pos.x, r.pos.z, _b.x, _b.z);
      // Fire holds; water puts it out again.
      if (edge && edge !== r.edge) r.edge = edge;
    }
    if (!r.clear && Math.hypot(_b.x - r.hand.x, _b.z - r.hand.z) > STONE.boulder.clear) {
      r.clear = true;
      r.shot = this.elements.follow('boulder', _b, r.size, r.charge);
    }
    const on = this.elements.carry(r.shot, _b);
    r.pos.copy(_b);
    if (on && u < 1) return false;
    this.crashRock(r);
    return true;
  }

  private crashRock(r: Rock): void {
    const { blast } = STONE.boulder;
    const left = this.elements.strengthOf(r.shot);
    // Met by something as strong in the air, it is only gravel.
    const share = r.shot?.stopped === 'clash' ? 0 : Math.max(left, 0.6);
    this.elements.end(r.shot);
    const at = r.pos;
    const ground = this.world.heightAt(at.x, at.z);
    const low = at.y - ground < 1.6;
    const y = low ? ground : at.y - r.size;
    const path = r.path!;
    pathPointAt(path, Math.max(0, path.length - 2), _pt);
    _dir.set(at.x - _pt.x, 0, at.z - _pt.z);
    if (_dir.lengthSq() > 1e-4) _dir.normalize();
    const ux = _dir.x;
    const uz = _dir.z;
    const last = this.lastStone?.id === 'boulder' ? this.lastStone : null;
    if (last) last.edge = r.edge;
    boulderCrash(this.vfx.matter, this.vfx.kit, at.x, y, at.z, r.size, r.edge, ux, uz);
    this.audio.cue('boulder_crash', { at });
    this.world.rubble(at.x, y + 0.6, at.z, r.size > STONE.boulder.radius ? 14 : 9, r.size * 0.42, ux * 4, uz * 4);
    if (share <= 0) return;
    this.elements.edge = r.edge;
    this.elements.blast('boulder', _a.set(at.x, y, at.z), blast * 0.8, r.charge);
    this.elements.edge = null;
    for (const enemy of this.enemies.enemiesInRadius(at, blast)) {
      if (Math.abs(enemy.pos.y + enemy.model.height * 0.5 - at.y) > blast + enemy.model.height * 0.5) continue;
      this.stoneHit(enemy, r.damage * share, 'heavy', 'boulder', r.edge);
      if (enemy.alive) this.enemies.react(enemy, _dir.set(ux, 0, uz), 0.9, 2.5, 0.5);
    }
    this.world.damageDestruction(_a.set(at.x, low ? ground : at.y, at.z), blast * 0.8, (this.pilgrim?.stats.spellPower ?? 0) * r.damage * share * 0.8, {
      heavy: true, color: 0xb59a78, craterRadius: low ? 1.5 * (r.size / STONE.boulder.radius) : 0, craterDepth: 0.55, spare: this.footing(), pushX: ux * 3, pushZ: uz * 3,
    });
    this.shake(0.4, 0.45);
    this.combatKick(3.4);
  }

  /** Let go of: it falls where it is. */
  private dropRock(i: number): void {
    const r = this.rocks[i];
    this.elements.end(r.shot);
    this.rocks.splice(i, 1);
    this.world.rubble(r.pos.x, r.pos.y, r.pos.z, 6, r.size * 0.45);
  }

  // ---- Faultline ---------------------------------------------------------------------

  /** The axe is in the ground: the split runs out from it, the ridge standing up behind it. */
  protected runFaultline(yaw: number): void {
    const f = STONE.faultline;
    const p = this.playerPos;
    const ux = Math.sin(yaw);
    const uz = Math.cos(yaw);
    const last = this.record('faultline', f.damage);
    // Raised stone in its way takes the blow and ends it; its own ridge comes after.
    const y = this.world.heightAt(p.x, p.z);
    const end = _b.set(p.x + ux * f.length, this.world.heightAt(p.x + ux * f.length, p.z + uz * f.length), p.z + uz * f.length);
    const met = this.elements.cover.sweep(p.x, y + 0.6, p.z, end.x, end.y + 0.6, end.z, 0.3);
    const reach = met ? Math.max(f.from, met.t * f.length - 0.3) : f.length;
    this.elements.ram('faultline', _a.set(p.x, y, p.z), end);
    const cover = this.elements.raiseRock(ridgeSpecs(p.x, p.z, yaw, reach, COVER.ripple), { look: 'ridge', hp: f.hp, life: f.life });
    last.blocks = cover?.standing ?? 0;
    this.waves.push({ id: 'faultline', t: 0, done: 0, steps: 8, x: p.x, z: p.z, yaw, reach, power: f.damage, shot: null, edge: null, struck: new Set() });
    // Houses and props along it are struck; the ground is raised, not dug.
    this.world.damageDestructionPath([{ x: p.x + ux * 1.6, z: p.z + uz * 1.6 }, { x: p.x + ux * reach, z: p.z + uz * reach }], 0.9, (this.pilgrim?.stats.spellPower ?? 0) * f.damage * 0.7, { heavy: true, color: 0xb59a78, cutDepth: 0, spare: this.footing() });
    this.audio.cue('faultline_split', { at: p });
    this.shake(0.6, 0.65);
    this.combatKick(5.4);
    this.fireHint('faultline', 'Faultline. The ridge stays for 8 s and stops shots; the ground beside it burns.', 4800);
  }

  // ---- Stonebreaker --------------------------------------------------------------------

  /** The blow lands. Returns how many it struck itself. */
  protected runStonebreaker(yaw: number): void {
    const s = STONE.stonebreaker;
    const p = this.playerPos;
    const ux = Math.sin(yaw);
    const uz = Math.cos(yaw);
    const last = this.record('stonebreaker', s.damage);
    breakerBlow(this.vfx.matter, p.x, p.y, p.z, yaw, s.range);
    const struck = new Set<number>();
    for (const enemy of enemiesInCone(this.enemies.all, p, yaw, s.range, s.halfAngle)) {
      // Not through the wall it is about to break.
      if (this.elements.walled(p, enemy.pos)) continue;
      struck.add(enemy.id);
      this.stoneHit(enemy, s.damage, 'heavy', 'stonebreaker', null);
      if (enemy.alive) this.enemies.react(enemy, _dir.set(ux, 0, uz), 0.8, 0, 0.5);
    }
    this.world.damageDestruction(_a.set(p.x + ux * 2.2, p.y + 0.8, p.z + uz * 2.2), 1.7, (this.pilgrim?.stats.spellPower ?? 0) * s.damage, { heavy: true, color: 0xb59a78, craterRadius: 0, spare: this.footing(), pushX: ux * 5, pushZ: uz * 5 });
    const burst = this.elements.burst(p, yaw, s.reach, _b);
    last.blocks = burst.blocks;
    if (burst.blocks > 0) {
      const from = Math.max(1, (_b.x - p.x) * ux + (_b.z - p.z) * uz);
      const x = p.x + ux * from;
      const z = p.z + uz * from;
      const edge = burst.ice ? 'frost' : this.elements.takeUp(x, z, x + ux * s.shards, z + uz * s.shards);
      last.edge = edge;
      last.power = shardDamage(burst.blocks);
      this.elements.edge = edge;
      const y = this.world.heightAt(x, z) + 1.1;
      const shot = this.elements.launch('stonebreaker', _a.set(x, y, z), _dir.set(x + ux * s.shards, this.world.heightAt(x + ux * s.shards, z + uz * s.shards) + 0.8, z + uz * s.shards), s.shards / s.speed, 1.3, 0, 'wave');
      this.elements.edge = null;
      this.waves.push({ id: 'stonebreaker', t: 0, done: 0, steps: 6, x, z, yaw, reach: s.shards, power: last.power, shot, edge, struck });
      _b.y = this.world.heightAt(_b.x, _b.z);
      breakerBurst(this.vfx.matter, this.vfx.kit, _b, yaw, burst.blocks, s.shards, s.speed, edge);
      this.world.rubble(x, _b.y + 1.2, z, 6 + burst.blocks * 3, 0.26, ux * 12, uz * 12);
      this.audio.cue('stonebreaker_burst', { at: _b });
      this.showPlayerStatus(edge === 'solar' ? 'BURNING SHARDS' : edge === 'frost' ? 'ICE SHARDS' : 'SHARDS');
    }
    this.shake(burst.blocks > 0 ? 0.5 : 0.24, 0.42);
    this.combatKick(burst.blocks > 0 ? 4.6 : 2.6);
    this.fireHint('stonebreaker', 'Stonebreaker. Strike a raised wall, a ridge or ice: it bursts, and the pieces fly on.', 4800);
  }

  // ---- what runs on after a blow ----------------------------------------------------------

  private updateWaves(dt: number): void {
    for (let i = this.waves.length - 1; i >= 0; i--) if (this.runWave(this.waves[i], dt)) this.waves.splice(i, 1);
  }

  private runWave(w: Wave, dt: number): boolean {
    const split = w.id === 'faultline';
    const speed = split ? STONE.faultline.speed : STONE.stonebreaker.speed;
    const start = split ? 1.2 : 0;
    const ux = Math.sin(w.yaw);
    const uz = Math.cos(w.yaw);
    w.t += dt;
    while (w.done < w.steps) {
      const d0 = start + ((w.reach - start) * w.done) / w.steps;
      const d1 = start + ((w.reach - start) * (w.done + 1)) / w.steps;
      if (w.t * speed < d0 - start) return false;
      const share = split ? 1 : this.elements.at(w.shot, d0);
      if (share <= 0) return true;
      _a.set(w.x + ux * d0, 0, w.z + uz * d0);
      _b.set(w.x + ux * d1, 0, w.z + uz * d1);
      if (split) {
        const y = this.world.heightAt(_b.x, _b.z);
        if (this.elements.takeUp(_b.x, _b.z, _b.x, _b.z) === 'tide') this.vfx.matter.splash(_b.x, y + 0.2, _b.z, 1.3, ux * 3, uz * 3);
        faultlineBreak(this.vfx.matter, _b.x, y, _b.z, w.yaw, w.done / (w.steps - 1), w.done === 0);
        faultFire(this.vfx.matter, _b.x, y, _b.z, w.yaw, w.done / (w.steps - 1));
        _dir.set(_b.x, y, _b.z);
        this.elements.mark('faultline', _dir, STONE.faultline.halfWidth + 0.6);
      } else if (w.edge) {
        // Burning or frozen pieces leave some of it where they pass.
        this.elements.edge = w.edge;
        _dir.set(_b.x, this.world.heightAt(_b.x, _b.z), _b.z);
        this.elements.mark('stonebreaker', _dir, 1.1);
        this.elements.edge = null;
      }
      for (const enemy of this.enemies.enemiesAlongLine(_a, _b, split ? STONE.faultline.halfWidth : STONE.stonebreaker.halfWidth)) {
        if (w.struck.has(enemy.id) || enemy.airHeight > 2.5) continue;
        w.struck.add(enemy.id);
        this.stoneHit(enemy, w.power * share, 'heavy', w.id, split ? null : w.edge);
        if (!enemy.alive) continue;
        if (split) {
          // Off the ridge, to whichever side it stood.
          const side = (enemy.pos.x - w.x) * uz - (enemy.pos.z - w.z) * ux >= 0 ? 1 : -1;
          this.elements.cover.pushOut(enemy.pos, enemy.radius);
          this.enemies.react(enemy, _dir.set(uz * side, 0, -ux * side), STONE.faultline.aside, STONE.faultline.launch, 0.6);
        } else this.enemies.react(enemy, _dir.set(ux, 0, uz), 1.2, 0, 0.6);
      }
      w.done++;
    }
    return true;
  }

  // ---- time -------------------------------------------------------------------------------------

  protected updateBladeArts(dt: number): void {
    if (!this.pilgrim || this.mode !== 'playing') {
      this.resetBladeArts();
      return;
    }
    this.updateRising(dt);
    this.updateRocks(dt);
    this.updateWaves(dt);
  }

  protected resetBladeArts(): void {
    for (const r of this.rocks) this.elements.end(r.shot);
    this.rising.length = 0;
    this.rocks.length = 0;
    this.waves.length = 0;
    if (this.rockMesh) this.rockMesh.count = 0;
  }

  /** Harness surface (`__aurelith.stone`). */
  debugStone(): { state: () => { last: StoneRecord | null; rising: number; waves: number; rocks: Array<{ phase: string; x: number; y: number; z: number; size: number; edge: string | null }> } } {
    return {
      state: () => ({
        last: this.lastStone ? { ...this.lastStone } : null,
        rising: this.rising.length,
        waves: this.waves.length,
        rocks: this.rocks.map((r) => ({ phase: r.phase, x: r.pos.x, y: r.pos.y, z: r.pos.z, size: r.size, edge: r.edge })),
      }),
    };
  }
}
