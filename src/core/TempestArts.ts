import * as THREE from 'three';
import { tempestFor, type Tempest, Wildfire, cloudPick, cycloneArt, leapsOn, liftSpeed, nextLeap, takeOn, type ChainTarget, type FireGround, type TempestId, type WindLoad } from '../combat/tempest';
import { STATUS } from '../combat/elements/status';
import type { Enemy, HitWeight } from '../game/Enemies';
import { LOCOMOTION } from '../game/Locomotion';
import type { SpellId } from '../game/types';
import { WindColumn, boltGather, boltGrounded, boltLeap, boltLand, cloudFeeler, cloudFlicker, cloudPuffs, fallLand, fireCatch, fireLand, fireRun, fireSmoke, updraftGather, whirl } from '../visuals/vfx/arts/tempestArts';
import { damp } from '../visuals/characters/ProceduralKit';
import type { GameOptions } from './GameSupport';
import { rand } from './rng';
import { WaterArts } from './WaterArts';

/**
 * Storm, Gale and Solar magic (#101): Chain Lightning, Storm Cloud, Cyclone,
 * Updraft and Wildfire. Each is a thing that stays in the world for a while and
 * is moved here; what they do to one another goes through `ElementSystem` and
 * the ground. Numbers and rules: `combat/tempest`.
 */
interface Chain {
  t: number;
  at: THREE.Vector3;
  wet: boolean;
  struck: Enemy[];
  wetStruck: number;
  power: number;
  shocked: boolean;
}

interface Cloud {
  x: number;
  y: number;
  z: number;
  t: number;
  puff: number;
  flick: number;
  /** Seconds to the next strike it may make. */
  next: number;
  look: number;
  opened: boolean;
  strike: { t: number; spark: number; enemy: Enemy | null; spout: Column | null; x: number; z: number; fx: number; fz: number } | null;
  /** Where everyone was at the last look, and how fast they went. */
  seen: Map<number, { x: number; y: number; z: number; v: number }>;
}

interface Column {
  kind: 'cyclone' | 'updraft';
  t: number;
  life: number;
  x: number;
  y: number;
  z: number;
  dx: number;
  dz: number;
  wind: WindColumn;
  load: WindLoad;
  held: number;
  tick: number;
  marked: number;
  sound: number;
  beat: number;
  body: number;
  /** Updraft: who is held up, for how long; `Infinity` once let go. */
  aloft: Map<number, number>;
}

interface Faller {
  enemy: Enemy;
  t: number;
}

interface FireRun {
  x: number;
  z: number;
  dx: number;
  dz: number;
  left: number;
  trail: number;
}

interface Fire {
  sim: Wildfire;
  smoke: number;
  sound: number;
  x: number;
  z: number;
}

export interface TempestRecord {
  id: TempestId;
  hits: number;
  /** Chain Lightning: targets. Storm Cloud: strikes. Cyclone, Updraft: arrows taken. Wildfire: m² burned. */
  count: number;
  /** Cyclone, Updraft: everything it has been made of. */
  loads: WindLoad[];
  /** A pool was shocked, a waterspout struck, a wall met. */
  shocked: boolean;
  spout: boolean;
  grounded: boolean;
}

const COLUMNS = 3;
const CLOUDS = 2;
const FIRES = 3;
const STORM = 0xbfe9ff;
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _imp = { x: 0, y: 0, z: 0 };
const _t = { x: 0, y: 0, z: 0 };
const _ground = { burning: 0, wet: 0, fuel: 0 };

/** The wind has no hold on these. */
const heavy = (e: Enemy): boolean => e.isBoss || e.kind === 'warden' || e.kind === 'golem' || e.dummy?.type === 'colossus';

export class TempestArts extends WaterArts {
  private get tempest(): Tempest {
    return tempestFor(this.style.area);
  }

  private readonly leaps: Chain[] = [];
  private readonly clouds: Cloud[] = [];
  private readonly columns: Column[] = [];
  private readonly spare: WindColumn[] = [];
  private readonly fallers: Faller[] = [];
  private readonly runs: FireRun[] = [];
  private readonly fires: Fire[] = [];
  private gather: { t: number; next: number } | null = null;
  private lastTempest: TempestRecord | null = null;
  private fireGround!: FireGround;

  protected override initBase(container: HTMLElement, options: GameOptions = {}): void {
    super.initBase(container, options);
    for (let i = 0; i < COLUMNS; i++) this.spare.push(new WindColumn(this.vfx.matter));
    const { surfaces, cover } = this.elements;
    this.fireGround = {
      fuel: (x, z) => this.groundFuel(x, z),
      open: (x, z) => !this.elements.isWet(x, z) && surfaces.sample(x, z).ice < 0.3 && !cover.near(x, z, 0.5),
      burning: (x, z) => surfaces.sample(x, z).burning > 0.25,
    };
    this.elements.onWind = (x, z, dx, dz, radius) => this.driveFires(x, z, dx, dz, radius);
  }

  private begin(id: TempestId): TempestRecord {
    return (this.lastTempest = { id, hits: 0, count: 0, loads: [], shocked: false, spout: false, grounded: false });
  }

  private recordOf(id: TempestId): TempestRecord | null {
    return this.lastTempest?.id === id ? this.lastTempest : null;
  }

  private tempestHit(enemy: Enemy, power: number, weight: HitWeight, id: TempestId, source: string = id): void {
    if (!enemy.alive || !this.pilgrim) return;
    const rolled = this.rollDamage(this.pilgrim.stats.spellPower * power);
    this.applyHit(enemy, rolled.damage, rolled.crit, source, weight);
    const last = this.recordOf(id);
    if (last) last.hits++;
  }

  private groundY(x: number, z: number): number {
    return this.world.heightAt(x, z);
  }

  /** From the press on: the charge gathers in the hand. */
  protected override castSpell(spell: Exclude<SpellId, 'bolt'>): void {
    const pilgrim = this.pilgrim;
    const before = spell === 'chainbolt' && pilgrim ? pilgrim.cooldowns.chainbolt : 1;
    super.castSpell(spell);
    if (before <= 0 && pilgrim && pilgrim.cooldowns.chainbolt > 0) this.gather = { t: 0, next: 0 };
  }

  protected override castTempest(id: TempestId, target: THREE.Vector3): void {
    if (id === 'chainbolt') this.castChain(target);
    else if (id === 'stormcloud') this.castCloud(target);
    else if (id === 'cyclone' || id === 'updraft') this.castColumn(id, target);
    else this.castWildfire(target);
  }

  // ---- Chain Lightning -------------------------------------------------------------

  private hand(out: THREE.Vector3): THREE.Vector3 {
    this.mage.root.updateMatrixWorld(true);
    return this.mage.staffOrb.getWorldPosition(out);
  }

  private castChain(target: THREE.Vector3): void {
    const c = this.tempest.chainbolt;
    this.gather = null;
    const last = this.begin('chainbolt');
    const from = this.hand(new THREE.Vector3());
    const first = this.castAimed ? this.enemies.nearest(target, c.seek) : this.selectedEnemy?.alive ? this.selectedEnemy : this.enemies.nearest(target, c.seek * 1.5);
    this.shake(0.16, 0.24);
    this.combatKick(2.2);
    this.fireHint('chainbolt', 'Chain Lightning. It leaps further out of the soaked and shocks the pool they stand in. Raised stone ends it.', 5000);
    if (!first) {
      // Nobody there: it goes into the ground.
      const y = this.groundY(target.x, target.z);
      _a.set(target.x, y + 0.1, target.z);
      if (this.meetsStone(from, _a)) return;
      const wet = this.elements.isWet(target.x, target.z);
      boltLeap(this.vfx.matter, this.vfx.kit, from, _a);
      boltLand(this.vfx.matter, this.vfx.kit, _a.x, y + 0.4, _a.z, y, wet);
      this.audio.cue('chainbolt_hop', { at: _a });
      last.shocked = wet;
      this.elements.blast('chainbolt', _a, 1.4);
      return;
    }
    const chain: Chain = { t: 0, at: from, wet: false, struck: [], wetStruck: 0, power: c.damage, shocked: false };
    if (this.leapTo(chain, first)) this.leaps.push(chain);
  }

  /** Raised stone between two points takes the bolt. */
  private meetsStone(from: THREE.Vector3, to: THREE.Vector3): boolean {
    const met = this.elements.cover.sweep(from.x, from.y, from.z, to.x, to.y, to.z, 0.1);
    if (!met || met.cover.kind !== 'stone') return false;
    _b.lerpVectors(from, to, met.t);
    boltLeap(this.vfx.matter, this.vfx.kit, from, _b);
    boltGrounded(this.vfx.matter, this.vfx.kit, _b.x, _b.y, _b.z, this.groundY(_b.x, _b.z));
    this.elements.cover.strike(met.cover, met.segment, 3.5, 'storm', from.x, from.z);
    this.audio.cue('chainbolt_hop', { at: _b });
    const last = this.recordOf('chainbolt');
    if (last) last.grounded = true;
    return true;
  }

  /** One leap onto `enemy`. False when stone stopped it. */
  private leapTo(chain: Chain, enemy: Enemy): boolean {
    const y = this.groundY(enemy.pos.x, enemy.pos.z);
    const to = new THREE.Vector3(enemy.pos.x, enemy.pos.y + enemy.model.height * 0.55, enemy.pos.z);
    if (this.meetsStone(chain.at, to)) return false;
    const inPool = enemy.airHeight < 0.4 && this.elements.isWet(enemy.pos.x, enemy.pos.z);
    const wet = inPool || enemy.elements.soaked.t > 0;
    boltLeap(this.vfx.matter, this.vfx.kit, chain.at, to);
    boltLand(this.vfx.matter, this.vfx.kit, to.x, to.y, to.z, y, inPool);
    this.audio.cue('chainbolt_hop', { at: to });
    chain.struck.push(enemy);
    if (wet) chain.wetStruck++;
    // The pool carries it to everyone in it: that stands in for the arcs between the soaked.
    if (inPool) enemy.elements.conductLock = STATUS.lock;
    this.tempestHit(enemy, chain.power, 'medium', 'chainbolt');
    if (enemy.alive) this.enemies.react(enemy, _dir.set(to.x - chain.at.x, 0, to.z - chain.at.z).normalize(), 0.25, 0, 0.3);
    if (!wet) chain.power *= this.tempest.chainbolt.keep;
    if (inPool && !chain.shocked) {
      chain.shocked = true;
      this.elements.shock(to.x, to.z);
    }
    chain.at = to;
    chain.wet = wet;
    chain.t = 0;
    const last = this.recordOf('chainbolt');
    if (last) {
      last.count = chain.struck.length;
      last.shocked ||= chain.shocked;
    }
    return true;
  }

  private updateBolts(dt: number): void {
    const g = this.gather;
    if (g) {
      g.t += dt;
      g.next -= dt;
      if (g.t > 0.4 || this.mage.action.id !== 'chainbolt') this.gather = null;
      else if (g.next <= 0) {
        g.next = 0.06;
        this.hand(_a);
        boltGather(this.vfx.matter, this.vfx.kit, _a.x, _a.y, _a.z);
      }
    }
    for (let i = this.leaps.length - 1; i >= 0; i--) {
      const chain = this.leaps[i];
      chain.t += dt;
      if (chain.t < this.tempest.chainbolt.hop) continue;
      let on = leapsOn(chain.struck.length, chain.wetStruck);
      if (on) {
        const all: ChainTarget[] = [];
        const who: Enemy[] = [];
        for (const e of this.enemies.all) {
          if (!e.alive || chain.struck.includes(e)) continue;
          all.push({ x: e.pos.x, z: e.pos.z, wet: e.elements.soaked.t > 0 || this.elements.isWet(e.pos.x, e.pos.z) });
          who.push(e);
        }
        const next = nextLeap({ x: chain.at.x, z: chain.at.z, wet: chain.wet }, all, NONE);
        on = next >= 0 && this.leapTo(chain, who[next]);
      }
      if (!on) this.leaps.splice(i, 1);
    }
  }

  // ---- Storm Cloud -----------------------------------------------------------------

  private castCloud(target: THREE.Vector3): void {
    this.begin('stormcloud');
    if (this.clouds.length >= CLOUDS) this.clouds.shift();
    const y = this.groundY(target.x, target.z);
    this.clouds.push({ x: target.x, y, z: target.z, t: 0, puff: 0, flick: 0.35, next: 0, look: 0, opened: false, strike: null, seen: new Map() });
    this.combatKick(2);
    this.fireHint('stormcloud', 'Storm Cloud. It strikes what moves under it, the soaked even standing still, and a waterspout first of all.', 5200);
  }

  private updateClouds(dt: number): void {
    const s = this.tempest.stormcloud;
    const { matter, kit } = this.vfx;
    for (let i = this.clouds.length - 1; i >= 0; i--) {
      const c = this.clouds[i];
      c.t += dt;
      const end = s.gather + s.life;
      if (c.t >= end) {
        this.clouds.splice(i, 1);
        continue;
      }
      const top = c.y + s.height;
      const u = Math.min(1, c.t / s.gather);
      c.puff -= dt;
      if (c.puff <= 0) {
        c.puff = 0.045;
        // It thins out at the end instead of going all at once.
        cloudPuffs(matter, c.x, top, c.z, s.radius, u, end - c.t + 0.9);
      }
      c.flick -= dt;
      if (c.flick <= 0) {
        c.flick = 0.35 + rand() * 0.7;
        cloudFlicker(matter, kit, c.x, top, c.z, s.radius);
      }
      if (c.t < s.gather - s.tell) continue;
      c.look -= dt;
      if (c.look <= 0) {
        c.look = 0.1;
        this.watch(c, 0.1);
      }
      if (c.strike) {
        this.updateStrike(c, dt);
        continue;
      }
      c.next -= dt;
      if (c.next <= 0 && c.t < end - s.tell) this.aimStrike(c, top);
    }
  }

  /** How fast everyone under the cloud goes, whatever moves them. */
  private watch(c: Cloud, every: number): void {
    for (const e of this.enemies.all) {
      if (!e.alive) continue;
      const near = Math.hypot(e.pos.x - c.x, e.pos.z - c.z) <= this.tempest.stormcloud.radius + 2;
      const was = c.seen.get(e.id);
      if (!near) {
        if (was) c.seen.delete(e.id);
      } else if (!was) c.seen.set(e.id, { x: e.pos.x, y: e.pos.y, z: e.pos.z, v: 0 });
      else {
        was.v = Math.max(was.v * 0.6, Math.hypot(e.pos.x - was.x, e.pos.y - was.y, e.pos.z - was.z) / every);
        was.x = e.pos.x;
        was.y = e.pos.y;
        was.z = e.pos.z;
      }
    }
  }

  private aimStrike(c: Cloud, top: number): void {
    const s = this.tempest.stormcloud;
    const at = { t: 0, spark: 0, fx: c.x, fz: c.z };
    const spout = this.columns.find((w) => w.load === 'water' && Math.hypot(w.x - c.x, w.z - c.z) < s.radius + 1.5);
    if (spout) c.strike = { ...at, enemy: null, spout, x: spout.x, z: spout.z };
    else if (!c.opened) c.strike = { ...at, enemy: null, spout: null, x: c.x, z: c.z };
    else {
      const under = this.enemies.all.filter((e) => e.alive && e.pos.y < top && Math.hypot(e.pos.x - c.x, e.pos.z - c.z) <= s.radius + e.radius);
      const pick = cloudPick(under.map((e) => ({ speed: c.seen.get(e.id)?.v ?? 0, wet: e.elements.soaked.t > 0 })));
      // Nobody moves: it waits.
      if (pick < 0) {
        c.next = 0.1;
        return;
      }
      c.strike = { ...at, enemy: under[pick], spout: null, x: under[pick].pos.x, z: under[pick].pos.z };
    }
    c.opened = true;
    // It comes from its own side of the cloud, never straight down a line.
    const a = rand() * Math.PI * 2;
    c.strike.fx = c.strike.x * 0.55 + c.x * 0.45 + Math.cos(a) * 1.4;
    c.strike.fz = c.strike.z * 0.55 + c.z * 0.45 + Math.sin(a) * 1.4;
  }

  private updateStrike(c: Cloud, dt: number): void {
    const s = this.tempest.stormcloud;
    const k = c.strike!;
    k.t += dt;
    // It follows until the last tenth of a second.
    const goal = k.spout ?? (k.enemy?.alive ? k.enemy.pos : null);
    if (goal && k.t < s.tell - 0.1) {
      k.x = goal.x;
      k.z = goal.z;
    }
    const y = this.groundY(k.x, k.z);
    k.spark -= dt;
    if (k.t < s.tell) {
      if (k.spark <= 0) {
        k.spark = 0.07;
        cloudFeeler(this.vfx.kit, k.fx, c.y + s.height, k.fz, k.x, y, k.z, k.t / s.tell);
      }
      return;
    }
    c.strike = null;
    c.next = s.every - s.tell;
    c.flick = Math.min(c.flick, 0.1);
    const last = this.recordOf('stormcloud');
    if (last) last.count++;
    const at = new THREE.Vector3(k.x, y + 0.1, k.z);
    cloudFlicker(this.vfx.matter, this.vfx.kit, k.fx, c.y + s.height, k.fz, 0.5);
    this.audio.cue('stormcloud_strike', { at });
    this.shake(0.16, 0.22);
    const wet = this.elements.isWet(k.x, k.z);
    _b.set(k.fx, c.y + s.height - 0.2, k.fz);
    // Dry ground is scorched and split; water only jumps.
    if (wet) {
      boltLeap(this.vfx.matter, this.vfx.kit, _b, at, 1.9);
      boltLand(this.vfx.matter, this.vfx.kit, at.x, y + 0.6, at.z, y, true);
    } else this.vfx.lightning(_b.clone(), at, STORM, 1.45);
    if (last && wet) last.shocked = true;
    this.elements.blast('stormcloud', at, s.blast);
    const reach = k.spout ? this.tempest.cyclone.pull * 0.8 : s.blast;
    if (k.spout) {
      if (last) last.spout = true;
      boltLand(this.vfx.matter, this.vfx.kit, k.x, y + 3.4, k.z, y, true);
      boltLand(this.vfx.matter, this.vfx.kit, k.x, y + 1.4, k.z, y, true);
    }
    for (const enemy of this.enemies.enemiesInRadius(at, reach)) {
      this.tempestHit(enemy, s.damage * (k.spout ? s.spout : 1), 'medium', 'stormcloud');
      if (enemy.alive) this.enemies.react(enemy, _dir.set(0, 0, 1), 0, 0, 0.3);
    }
    this.world.damageDestruction(at, s.blast, (this.pilgrim?.stats.spellPower ?? 0) * s.damage, { heavy: false, color: STORM, craterRadius: 0 });
  }

  // ---- Cyclone and Updraft -----------------------------------------------------------

  private castColumn(kind: 'cyclone' | 'updraft', target: THREE.Vector3): void {
    const p = this.playerPos;
    this.begin(kind);
    _dir.set(target.x - p.x, 0, target.z - p.z);
    if (_dir.lengthSq() < 0.04) _dir.set(Math.sin(this.playerFacing), 0, Math.cos(this.playerFacing));
    _dir.normalize();
    const c = this.tempest.cyclone;
    const u = this.tempest.updraft;
    const walks = kind === 'cyclone';
    const x = walks ? p.x + _dir.x * c.from : target.x;
    const z = walks ? p.z + _dir.z * c.from : target.z;
    const y = this.groundY(x, z);
    if (this.spare.length === 0) this.dropColumn(0);
    const wind = this.spare.pop()!;
    wind.begin(x, y, z);
    wind.height = walks ? c.height : u.height;
    wind.foot = walks ? 0.75 : u.radius * 0.72;
    wind.crown = walks ? 2.9 * this.style.area : u.radius * 1.05;
    wind.spin = walks ? 9 : 2.6;
    wind.rise = walks ? 5.6 : 10.5;
    wind.steep = walks ? 0.22 : 2.6;
    this.columns.push({
      kind, t: 0, life: walks ? c.gather + c.life : u.tell + u.life, x, y, z, dx: _dir.x, dz: _dir.z, wind,
      load: 'air', held: 0, tick: 0, marked: 0, sound: walks ? 0.7 : 0.9, beat: 0, body: 0, aloft: new Map(),
    });
    this.combatKick(2.4);
    if (walks) this.fireHint('cyclone', 'Cyclone. Send it over fire, water or bare earth and it takes that along. A stone wall stops it.', 5000);
    else this.fireHint('updraft', 'Updraft. Step in and rise; jump at the top to go further. Enemies in it are thrown up and dropped.', 5000);
  }

  private dropColumn(i: number): void {
    const w = this.columns[i];
    w.wind.release();
    // Whoever it still held falls now.
    for (const [id, t] of w.aloft) {
      if (t === Infinity) continue;
      const enemy = this.enemies.all.find((e) => e.id === id);
      if (enemy?.alive) this.letFall(enemy);
    }
    this.spare.unshift(w.wind);
    this.columns.splice(i, 1);
  }

  private updateColumns(dt: number): void {
    for (let i = this.columns.length - 1; i >= 0; i--) {
      const w = this.columns[i];
      w.t += dt;
      const over = w.kind === 'cyclone' ? this.walkCyclone(w, dt) : this.holdUpdraft(w, dt);
      if (over || w.t >= w.life) {
        this.dropColumn(i);
        continue;
      }
      w.wind.x = w.x;
      w.wind.y = w.y;
      w.wind.z = w.z;
      w.wind.load = w.load;
      w.wind.emit(dt);
      w.sound -= dt;
      if (w.sound <= 0) {
        w.sound = 0.6;
        this.audio.cue('cyclone_turn', { at: _a.set(w.x, w.y + 1, w.z), aside: true });
      }
    }
  }

  /** What lies at a point changes what the column is made of. */
  private feed(w: Column, x: number, z: number, dt: number): void {
    w.held -= dt;
    if (w.held > 0) return;
    const s = this.elements.surfaces.sample(x, z);
    _ground.burning = s.burning;
    _ground.wet = this.elements.isWet(x, z) ? 1 : s.wet;
    _ground.fuel = this.groundFuel(x, z);
    const { load, steam } = takeOn(w.load, _ground);
    if (load === w.load) return;
    const last = this.recordOf(w.kind);
    last?.loads.push(load);
    w.load = load;
    w.held = this.tempest.cyclone.hold;
    if (steam) this.elements.announce('steam', 'gale', w.x, w.z, 2.6, w.dx, w.dz);
    else if (load === 'fire') this.elements.announce('firestorm', 'gale', w.x, w.z, 2.6, w.dx, w.dz);
    else if (load === 'water') this.elements.announce('waterspout', 'gale', w.x, w.z, 2.6, w.dx, w.dz);
  }

  /** Arrows and bolts, cloud and loose stone inside a column go round and up with it. */
  private carryLoose(w: Column, radius: number, dt: number): void {
    const { spin, rise, height } = w.wind;
    whirl(this.vfx.matter, w.x, w.y, w.z, radius + 2.5, spin, rise, dt);
    let taken = this.enemies.projectiles.sweep(w.x, w.z, radius, w.y, w.y + height, spin * 1.2, rise, dt, this.elements);
    for (const s of this.elements.clash.shots) {
      if (s.dead || s.team !== 'hollow' || s.art !== 'wisp' || Math.hypot(s.x - w.x, s.z - w.z) > radius || s.y > w.y + height) continue;
      s.dead = true;
      s.stopped = 'clash';
      taken++;
    }
    const last = this.recordOf(w.kind);
    if (last) last.count += taken;
    w.body -= dt;
    if (w.body > 0) return;
    const step = 0.066;
    w.body += step;
    this.world.physics.world.forEachRigidBody((body) => {
      if (!body.isDynamic()) return;
      const p = body.translation(_t);
      const dx = w.x - p.x;
      const dz = w.z - p.z;
      const d = Math.hypot(dx, dz);
      const m = body.mass();
      if (d > radius || p.y > w.y + height * 0.8 || m > 900) return;
      const inv = 1 / Math.max(0.4, d);
      _imp.x = (dx * inv * 9 + dz * inv * spin * 1.6) * m * step;
      _imp.y = 27 * m * step;
      _imp.z = (dz * inv * 9 - dx * inv * spin * 1.6) * m * step;
      body.applyImpulse(_imp, true);
    });
  }

  /** One step of its walk; true when something ended it. */
  private walkCyclone(w: Column, dt: number): boolean {
    const c = this.tempest.cyclone;
    const age = w.t - c.gather;
    w.wind.strength = Math.min(1, w.t / c.gather, (w.life - w.t) / 0.5 + 0.15);
    if (age > 0) {
      const step = c.speed * Math.min(1, age / 0.4) * dt;
      const x = w.x + w.dx * step;
      const z = w.z + w.dz * step;
      const y = this.groundY(x, z);
      const met = this.elements.cover.sweep(w.x, w.y + 1, w.z, x + w.dx * 0.5, y + 1, z + w.dz * 0.5, 0.4);
      if (met) {
        // Stone: it breaks against it.
        this.elements.cover.strike(met.cover, met.segment, 4, 'gale', w.x, w.z);
        this.vfx.matter.dustRing(w.x, w.y, w.z, 2, 0xb08d60, 12, 1.4);
        const last = this.recordOf('cyclone');
        if (last) last.grounded = true;
        return true;
      }
      if (y - w.y > step * 2.6 + 0.02) return true; // A cliff.
      w.x = x;
      w.z = z;
      w.y = y;
      w.marked += step;
    }
    this.feed(w, w.x + w.dx * c.ahead, w.z + w.dz * c.ahead, dt);
    const art = cycloneArt(w.load);
    if (w.marked >= 1.1) {
      w.marked = 0;
      // Behind it, so it never feeds on its own trail.
      _a.set(w.x - w.dx * 0.8, w.y, w.z - w.dz * 0.8);
      this.elements.gust(art, _a, w.dx, w.dz, w.load === 'air' || w.load === 'dust' ? c.core : 1.3);
      this.driveFires(w.x, w.z, w.dx, w.dz, c.pull);
      this.world.damageDestruction(_a.set(w.x, w.y + 0.8, w.z), c.core, (this.pilgrim?.stats.spellPower ?? 0) * 0.25, { heavy: false, color: 0xb59a78, craterRadius: 0 });
    }
    this.carryLoose(w, c.pull * 0.8, dt);
    w.tick -= dt;
    const strike = w.tick <= 0;
    if (strike) w.tick += c.tick;
    for (const e of this.enemies.all) {
      if (!e.alive || e.dying || e.frozen) continue;
      const dx = w.x - e.pos.x;
      const dz = w.z - e.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > c.pull + e.radius) continue;
      if (strike && d <= c.core + e.radius) this.tempestHit(e, c.damage, 'light', 'cyclone', art);
      if (!e.alive) continue;
      // Dust in the eyes.
      if (w.load === 'dust') {
        e.slowFactor = Math.min(e.slowFactor, 0.6);
        e.slowTimer = Math.max(e.slowTimer, 0.8);
      }
      const near = 1 - 0.6 * (d / (c.pull + e.radius));
      const v = c.drag * near * (heavy(e) ? 0.18 : 1) * w.wind.strength;
      const inv = 1 / Math.max(0.2, d);
      const move = Math.min(Math.max(0, d - 0.7), v * dt);
      // In and round.
      e.pos.x += dx * inv * move + dz * inv * v * 0.45 * dt;
      e.pos.z += dz * inv * move - dx * inv * v * 0.45 * dt;
      this.elements.cover.pushOut(e.pos, e.radius);
      if (heavy(e) || d > c.core + e.radius) continue;
      e.staggerTimer = Math.max(e.staggerTimer, 0.2);
      if (e.kind !== 'flyer' && !(e.dummy && e.dummy.config.hover > 0)) e.airVelocity = liftSpeed(e.airHeight, c.lift, 5) + 20 * dt;
    }
    return false;
  }

  private holdUpdraft(w: Column, dt: number): boolean {
    const u = this.tempest.updraft;
    if (w.t < u.tell) {
      while (w.beat < 4 && w.t >= (w.beat * u.tell) / 4) updraftGather(this.vfx.matter, w.x, w.y, w.z, u.radius, w.beat++ / 3);
      return false;
    }
    if (w.beat < 5) {
      w.beat = 5;
      this.elements.blast('updraft', _a.set(w.x, w.y, w.z), u.radius);
      this.vfx.matter.dustRing(w.x, w.y, w.z, u.radius * 0.8, 0xb09468, 12, 1.3);
      for (const e of this.enemies.enemiesInRadius(_a, u.radius)) if (e.airHeight < 4) this.tempestHit(e, u.damage, 'medium', 'updraft');
      this.shake(0.2, 0.3);
    }
    w.wind.strength = Math.min(1, (w.t - u.tell) / 0.25 + 0.3, (w.life - w.t) / 0.5 + 0.1);
    this.feed(w, w.x, w.z, dt);
    this.carryLoose(w, u.radius, dt);
    w.tick -= dt;
    const strike = w.tick <= 0;
    if (strike) w.tick += 0.5;
    for (const e of this.enemies.all) {
      if (!e.alive || e.dying || e.frozen) continue;
      const dx = w.x - e.pos.x;
      const dz = w.z - e.pos.z;
      const d = Math.hypot(dx, dz);
      const held = w.aloft.get(e.id);
      if (held === Infinity || d > u.radius + (held === undefined ? 0 : 1.5)) continue;
      if (strike && (w.load === 'fire' || w.load === 'water')) this.tempestHit(e, 0.12, 'light', 'updraft', cycloneArt(w.load));
      if (!e.alive || heavy(e)) continue;
      const t = (held ?? 0) + dt;
      w.aloft.set(e.id, t);
      e.staggerTimer = Math.max(e.staggerTimer, 0.25);
      const k = 1 - Math.exp(-2.5 * dt);
      e.pos.x += dx * k;
      e.pos.z += dz * k;
      if (t >= u.carry) {
        w.aloft.set(e.id, Infinity);
        this.letFall(e);
      } else e.airVelocity = liftSpeed(e.airHeight, u.lift, u.rise) + 20 * dt;
    }
    this.liftHero(w, dt);
    return false;
  }

  /** The hero goes up with it, and stays up while in it. */
  private liftHero(w: Column, dt: number): void {
    const u = this.tempest.updraft;
    const p = this.playerPos;
    if (this.flight.active || this.pilgrim?.dead || Math.hypot(p.x - w.x, p.z - w.z) > u.radius || p.y < w.y - 1.5 || p.y > w.y + u.height + 1) return;
    if (!this.airborne) {
      this.airborne = true;
      this.airY = p.y + 0.06;
      this.jumpFromY = this.airY;
      this.jumpVelocity = 2;
      this.moveTarget = null;
    }
    this.leap = null;
    this.jumpWindup = 0;
    // The jump in the air is there again at the top.
    this.airJumpsUsed = 0;
    this.jumpCut = true;
    this.jumpVelocity = damp(this.jumpVelocity, liftSpeed(p.y - w.y, u.height, u.rise), 6, dt) + LOCOMOTION.jump.gravity * dt;
    const last = this.recordOf('updraft');
    if (last) last.spout = true;
  }

  private letFall(enemy: Enemy): void {
    enemy.airVelocity = Math.min(enemy.airVelocity, -5);
    this.fallers.push({ enemy, t: 0 });
  }

  private updateFallers(dt: number): void {
    const u = this.tempest.updraft;
    for (let i = this.fallers.length - 1; i >= 0; i--) {
      const f = this.fallers[i];
      const e = f.enemy;
      f.t += dt;
      const hovers = e.kind === 'flyer' || Boolean(e.dummy && e.dummy.config.hover > 0);
      if (e.alive && e.airHeight > 0.05 && f.t < 2 && !hovers) continue;
      this.fallers.splice(i, 1);
      if (!e.alive || f.t >= 2) continue;
      const at = _a.set(e.pos.x, this.groundY(e.pos.x, e.pos.z), e.pos.z).clone();
      fallLand(this.vfx.matter, at.x, at.y, at.z);
      this.audio.cue('updraft_fall', { at });
      this.shake(0.16, 0.2);
      for (const other of this.enemies.enemiesInRadius(at, u.fallRadius)) if (other.airHeight < 1) this.tempestHit(other, u.fall * (other === e ? 1 : 0.6), 'medium', 'updraft');
      if (e.alive) this.enemies.react(e, _dir.set(0, 0, 1), 0, 0, 0.8);
    }
  }

  // ---- Wildfire -------------------------------------------------------------------------

  private castWildfire(target: THREE.Vector3): void {
    this.begin('wildfire');
    const p = this.playerPos;
    _dir.set(target.x - p.x, 0, target.z - p.z);
    const length = _dir.length();
    if (length < 0.2) _dir.set(Math.sin(this.playerFacing), 0, Math.cos(this.playerFacing));
    else _dir.divideScalar(length);
    this.runs.push({ x: p.x + _dir.x * 0.9, z: p.z + _dir.z * 0.9, dx: _dir.x, dz: _dir.z, left: Math.max(0.1, length - 0.9), trail: 0 });
    this.combatKick(2.2);
    this.fireHint('wildfire', 'Wildfire. On grass it goes on by itself; blow it along with any wind skill. Water, ice and stone stop it.', 5000);
  }

  private updateRuns(dt: number): void {
    const f = this.tempest.wildfire;
    for (let i = this.runs.length - 1; i >= 0; i--) {
      const r = this.runs[i];
      const step = Math.min(r.left, f.run * dt);
      const x = r.x + r.dx * step;
      const z = r.z + r.dz * step;
      const y = this.groundY(x, z);
      const met = this.elements.cover.sweep(r.x, this.groundY(r.x, r.z) + 0.5, r.z, x, y + 0.5, z, 0.2);
      if (!met) {
        r.x = x;
        r.z = z;
        r.left -= step;
      }
      r.trail -= step;
      if (r.trail <= 0) {
        r.trail = 0.9;
        fireRun(this.vfx.matter, r.x, y, r.z, r.dx, r.dz);
      }
      // Stone stops it, and so does water.
      if (!met && r.left > 0.01 && !this.elements.isWet(r.x, r.z)) continue;
      this.runs.splice(i, 1);
      this.landFire(r);
    }
  }

  private landFire(r: FireRun): void {
    const f = this.tempest.wildfire;
    const at = new THREE.Vector3(r.x, this.groundY(r.x, r.z), r.z);
    const drowned = this.elements.isWet(r.x, r.z);
    this.elements.blast('wildfire', at, f.radius);
    if (!drowned) {
      this.elements.kindle(r.x, r.z, f.radius, f.burn);
      fireLand(this.vfx.matter, at.x, at.y, at.z, f.radius, r.dx, r.dz);
    }
    this.audio.cue('wildfire', { at, part: 'impact' });
    for (const e of this.enemies.enemiesInRadius(at, f.radius)) {
      if (e.airHeight > 2.5 || this.elements.walled(this.playerPos, e.pos)) continue;
      this.tempestHit(e, f.damage, 'medium', 'wildfire');
      if (e.alive) this.enemies.react(e, _dir.set(r.dx, 0, r.dz), 0.3, 0, 0.3);
    }
    this.world.damageDestruction(at, f.radius * 0.8, (this.pilgrim?.stats.spellPower ?? 0) * 0.8, { heavy: false, color: 0xff9a4a, craterRadius: 0 });
    this.shake(0.2, 0.3);
    if (drowned) return;
    if (this.fires.length >= FIRES) this.fires.shift();
    this.fires.push({ sim: new Wildfire(r.x, r.z, f.radius, rand, f.most), smoke: 0.4, sound: 0.4, x: r.x, z: r.z });
  }

  private driveFires(x: number, z: number, dx: number, dz: number, radius: number): void {
    for (const f of this.fires) if (f.sim.near(x, z, radius + 1.5)) f.sim.blow(dx, dz);
  }

  private updateFires(dt: number): void {
    const { matter } = this.vfx;
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i];
      const wind = f.sim.wind;
      f.sound -= dt;
      f.sim.step(dt, this.fireGround, (x, z, dx, dz) => {
        this.elements.kindle(x, z, 0.72, this.tempest.wildfire.burn);
        fireCatch(matter, x, this.groundY(x, z), z, dx, dz, wind.strength);
        f.x = x;
        f.z = z;
        if (f.sound > 0) return;
        f.sound = 0.45;
        this.audio.cue('wildfire_catch', { at: _a.set(x, this.groundY(x, z), z), aside: true });
      });
      const last = this.recordOf('wildfire');
      if (last && i === this.fires.length - 1) last.count = f.sim.area;
      f.smoke -= dt;
      if (f.smoke <= 0) {
        f.smoke = 0.16;
        const x = f.x + (rand() - 0.5) * 3;
        const z = f.z + (rand() - 0.5) * 3;
        if (this.fireGround.burning(x, z)) fireSmoke(matter, x, this.groundY(x, z), z, wind.x, wind.z, wind.strength);
      }
      if (f.sim.done) this.fires.splice(i, 1);
    }
  }

  // ---- time -------------------------------------------------------------------------------

  protected override updateBladeArts(dt: number): void {
    super.updateBladeArts(dt);
    if (!this.pilgrim || this.mode !== 'playing') return;
    this.updateBolts(dt);
    this.updateColumns(dt);
    this.updateClouds(dt);
    this.updateFallers(dt);
    this.updateRuns(dt);
    this.updateFires(dt);
  }

  protected override resetBladeArts(): void {
    super.resetBladeArts();
    this.gather = null;
    this.leaps.length = 0;
    this.clouds.length = 0;
    for (const w of this.columns) {
      w.wind.release();
      this.spare.push(w.wind);
    }
    this.columns.length = 0;
    this.fallers.length = 0;
    this.runs.length = 0;
    this.fires.length = 0;
  }

  /** Harness surface (`__aurelith.tempest`). */
  debugTempest(): {
    state: () => {
      last: TempestRecord | null;
      clouds: Array<{ x: number; z: number; t: number }>;
      columns: Array<{ kind: string; load: WindLoad; x: number; z: number; t: number }>;
      fires: Array<{ area: number; wind: number }>;
    };
    clear: () => void;
  } {
    return {
      state: () => ({
        last: this.lastTempest ? { ...this.lastTempest, loads: [...this.lastTempest.loads] } : null,
        clouds: this.clouds.map((c) => ({ x: c.x, z: c.z, t: c.t })),
        columns: this.columns.map((w) => ({ kind: w.kind, load: w.load, x: w.x, z: w.z, t: w.t })),
        fires: this.fires.map((f) => ({ area: f.sim.area, wind: f.sim.wind.strength })),
      }),
      clear: () => this.resetBladeArts(),
    };
  }
}

const NONE: ReadonlySet<number> = new Set();
