import * as THREE from 'three';
import { ARCANE, rootOf, barrageOrder, barragePlace, barrageTurn, besideBeam, shareCircles, skyfallPlace, writeRune, type CirclePlace, type Runes } from '../combat/arcane';
import type { HitWeight } from './events';
import { CHARGES } from '../game/content';
import { damp } from '../visuals/characters/ProceduralKit';
import { copyShotPath, createShotPath, groundRun, pathHalfWidth, pathPointAt, type ShotPath, type TravelSpell } from '../game/aimPath';
import type { PathPoint } from '../game/aimShapes';
import type { UltimateId } from '../game/loadout';
import type { SpellId } from '../game/types';
import type { Enemy } from '../game/Enemies';
import type { RuneCircle } from '../visuals/vfx/RuneCircle';
import { circleMotes, grandGather, grandLoose, grandSparks, shotLand, zoltraakMotes } from '../visuals/vfx/arts/arcaneArts';
import { rand } from './rng';
import { TempestArts } from './TempestArts';

/**
 * Zoltraak's kin (#112): the Barrage (a fan of beams, one after another),
 * Skyfall (straight down from high above), Convergence (every rune the others
 * wrote, fired inward) and the Grand Circle, its Ultimate. Numbers: `combat/arcane`.
 */
const VIOLET = 0x8f96ff;
const POINTS = 14;
const _place: CirclePlace = { right: 0, up: 0, ahead: 0 };
const _spot = { x: 0, z: 0 };
const _pt = { x: 0, y: 0, z: 0 };
const _gap = { gap: 0, y: 0 };
/** What leaves a rune. */
const WRITES: ReadonlySet<string> = new Set(['zoltraak', 'zoltrain', 'zolrain']);
/** All the stacks there are: nothing to give back. */
const REPAID = CHARGES.zoltraak?.stacks ?? 0;
const _from = new THREE.Vector3();
const _to = new THREE.Vector3();
const _n = new THREE.Vector3();
const _run = { from: 0, to: 0 };
const DOWN = new THREE.Vector3(0, -1, 0);
const UP = new THREE.Vector3(0, 1, 0);

export class ArcaneArts extends TempestArts {
  private readonly shotPoints = Array.from({ length: POINTS }, () => new THREE.Vector3());

  /** The Grand Circle being written (`t` below its gather time) or pouring. */
  private grand: { t: number; path: ShotPath; points: THREE.Vector3[]; ticks: number; emit: number; poured: boolean; carried: number } | null = null;

  // ---- the Grand Circle ---------------------------------------------------------------

  /** Where its middle hangs over the ground here: over the head of who stands, at the heart of who is in the air. */
  private grandHeight(): number {
    const c = ARCANE.zolgrand;
    return Math.max(this.playerPos.y + c.air.up, this.groundHere() + (this.airborne || this.flight.active ? c.air.clear : c.up));
  }

  /** It leaves the middle of the circle, a step ahead of the caster. */
  protected override pathOrigin(spell: TravelSpell, ratio: number, aim: PathPoint, out: PathPoint): PathPoint {
    if (spell !== 'zolgrand') return super.pathOrigin(spell, ratio, aim, out);
    const c = ARCANE.zolgrand;
    const dx = aim.x - this.playerPos.x;
    const dz = aim.z - this.playerPos.z;
    const d = Math.hypot(dx, dz);
    const ahead = this.airborne || this.flight.active ? c.air.ahead : c.ahead;
    out.x = this.playerPos.x + (d > 0.05 ? dx / d : Math.sin(this.playerFacing)) * ahead;
    out.y = this.grandHeight();
    out.z = this.playerPos.z + (d > 0.05 ? dz / d : Math.cos(this.playerFacing)) * ahead;
    return out;
  }

  /** Never down into the caster's own feet. */
  protected override shapeAim(spell: TravelSpell, ratio: number, aim: PathPoint): void {
    if (spell !== 'zolgrand') return super.shapeAim(spell, ratio, aim);
    const dx = aim.x - this.playerPos.x;
    const dz = aim.z - this.playerPos.z;
    const d = Math.hypot(dx, dz);
    if (d >= 9) return;
    aim.x = this.playerPos.x + (d > 0.05 ? dx / d : Math.sin(this.playerFacing)) * 9;
    aim.z = this.playerPos.z + (d > 0.05 ? dz / d : Math.cos(this.playerFacing)) * 9;
    aim.y = Math.max(aim.y, this.world.heightAt(aim.x, aim.z));
  }

  protected override releaseUltimate(id: UltimateId, aim: { point: THREE.Vector3; path: ShotPath | null } | null): void {
    if (id !== 'zolgrand') {
      super.releaseUltimate(id, aim);
      return;
    }
    const path = aim?.path ? copyShotPath(aim.path, createShotPath()) : this.buildShot('zolgrand', 0, this.shotAim(this.uncursored()));
    this.lastShot = { spell: 'zolgrand', path };
    const points = this.pathPoints(path, 24);
    this.playerFacing = Math.atan2(points[points.length - 1].x - this.playerPos.x, points[points.length - 1].z - this.playerPos.z);
    this.moveTarget = null;
    // Fired in the air, they hang in the middle of it until it is spent (a low one lifts them to it).
    this.jumpWindup = this.jumpBuffer = 0;
    if (this.airborne && !this.flight.active) {
      this.leap = null;
      this.hang = points[0].y - ARCANE.zolgrand.air.up;
      this.loco.halt();
      this.jumpCut = true;
    }
    this.mage.abortActions();
    this.mage.perform('zolgrand');
    this.grand = { t: 0, path, points, ticks: 0, emit: 0, poured: false, carried: 1 };
    this.audio.cue('zolgrand_gather', { at: this.playerPos });
  }

  /** The Barrage's circles still to fire: they keep their places round the caster, wherever they run. */
  private barrage: { open: RuneCircle[]; place: (i: number, out: THREE.Vector3) => THREE.Vector3 } | null = null;

  private updateGrand(dt: number): void {
    const g = this.grand;
    if (!g || !this.pilgrim) return;
    if (this.pilgrim.dead) return this.dropGrand();
    const c = ARCANE.zolgrand;
    g.t += dt;
    this.pilgrim.invuln = Math.max(this.pilgrim.invuln, 0.2);
    const end = g.points[g.points.length - 1];
    const yaw = Math.atan2(end.x - this.playerPos.x, end.z - this.playerPos.z);
    this.playerFacing = yaw;
    this.mage.setFacing(yaw, false);
    _n.subVectors(g.points[1], g.points[0]).normalize();
    const at = _from.copy(g.points[0]);
    g.emit -= dt;
    const beat = g.emit <= 0;
    if (beat) g.emit = 0.03;
    if (g.t < c.gather) {
      const u = g.t / c.gather;
      // The day drains into it.
      this.gatherLight(u);
      this.vfx.grandCircle.hold(at, _n, u, 0.96);
      if (beat) grandGather(this.vfx.matter, at, _n, u);
      return;
    }
    if (!g.poured) this.pour(g, at);
    this.gatherLight(1);
    const poured = g.t - c.gather;
    if (beat && poured < c.pour - 0.25) grandSparks(this.vfx.matter, g.points, c.radius);
    while (g.ticks < c.ticks && poured >= g.ticks * c.every) this.grandTick(g);
    if (poured < c.pour) return;
    // It closes, and the last of it hangs in the air.
    zoltraakMotes(this.vfx.motes, g.points, 110, c.radius * 0.75, 0);
    circleMotes(this.vfx.motes, g.points[0], g.points[1], 3.1, 46, 0);
    this.grand = null;
    this.hang = null;
  }

  private pour(g: NonNullable<ArcaneArts['grand']>, at: THREE.Vector3): void {
    const c = ARCANE.zolgrand;
    g.poured = true;
    g.carried = this.beamThrough('zolgrand', g.path, 2).carried;
    g.points = this.pathPoints(g.path, 24);
    this.vfx.grandCircle.fire(at, _n, true);
    this.vfx.grandBeam.fire(g.points, c.radius, c.pour);
    grandLoose(this.vfx.matter, this.vfx.kit, g.points);
    this.events.emit('cast', { id: 'zolgrand', source: 'player', point: this.playerPos.clone() });
    this.impactFrame('critical', '#8f92ff');
    this.shake(0.9, 1.4);
    this.combatKick(9);
    this.digGrand(g.path);
  }

  /** It goes through what stands in the way, a stretch at a time. */
  private digGrand(path: ShotPath): void {
    const d = ARCANE.zolgrand.dig;
    const run = groundRun(path, (x, z) => this.world.heightAt(x, z), d.clearance, _run) ? { from: Math.max(d.ahead, _run.from), to: _run.to } : null;
    const power = (this.pilgrim?.stats.spellPower ?? 0) * ARCANE.zolgrand.damage * ARCANE.zolgrand.ticks;
    const erasure = this.world.openErasure(this.pathPoints(path, 25), run, d.radius, power, { width: d.width, depth: d.depth, bore: d.bore, color: VIOLET, spare: this.footing() });
    for (let k = 0; k < d.steps; k++) {
      const from = (path.length * k) / d.steps;
      const to = (path.length * (k + 1)) / d.steps;
      this.scheduler.schedule((d.seconds * k) / d.steps, () => {
        if (!this.pilgrim || this.mode !== 'playing') return;
        if (!erasure.step(from, to)) return;
        pathPointAt(path, (from + to) / 2, _pt);
        this.elements.mark('zolgrand', _to.set(_pt.x, _pt.y, _pt.z), d.width);
      });
    }
  }

  private grandTick(g: NonNullable<ArcaneArts['grand']>): void {
    const c = ARCANE.zolgrand;
    const first = g.ticks++ === 0;
    if (!this.pilgrim || g.carried <= 0) return;
    for (const { enemy } of this.pathEnemies(g.path, pathHalfWidth('zolgrand', false, 0))) {
      const rolled = this.rollDamage(this.pilgrim.stats.spellPower * c.damage * g.carried);
      this.applyHit(enemy, rolled.damage, rolled.crit, 'zolgrand', first ? 'heavy' : 'light');
      enemy.slowFactor = Math.min(enemy.slowFactor, 0.5);
      enemy.slowTimer = Math.max(enemy.slowTimer, 0.6);
    }
    this.shake(0.16, 0.2);
  }

  private dropGrand(): void {
    this.grand = null;
    this.hang = null;
    this.vfx.grandCircle.cancel();
    this.vfx.grandBeam.stop();
  }

  protected override updateBladeArts(dt: number): void {
    super.updateBladeArts(dt);
    if (this.mode !== 'playing') return;
    this.updateGrand(dt);
    this.updateRunes(dt);
    this.barrage?.open.forEach((circle, i) => circle.carry(this.barrage!.place(i, _from)));
    this.vfx.circle.leaveBehind(this.playerPos);
  }

  protected override resetBladeArts(): void {
    super.resetBladeArts();
    if (this.grand) this.dropGrand();
    this.barrage = null;
    this.closing.length = 0;
    this.written.clear();
    this.vfx.runes.begin();
    this.vfx.runes.end();
  }

  // Nothing else is done while it is cast.
  protected override castSpell(spell: Exclude<SpellId, 'bolt'>): void {
    if (!this.grand) super.castSpell(spell);
  }

  protected override castUltimate(): void {
    if (!this.grand) super.castUltimate();
  }

  protected override tryBasicAttack(): boolean {
    return this.grand ? false : super.tryBasicAttack();
  }

  protected override performEvade(dirX?: number, dirZ?: number): boolean {
    return this.grand ? false : super.performEvade(dirX, dirZ);
  }

  protected override jump(): void {
    if (!this.grand) super.jump();
  }

  protected override steadyFooting(): boolean {
    return this.grand !== null || super.steadyFooting();
  }

  // ---- the barrage and Skyfall ----------------------------------------------------------

  /** Who stands within `radius` of the mark, the nearest first. */
  private under(at: THREE.Vector3, radius: number): Enemy[] {
    return this.enemies
      .enemiesInRadius(at, radius)
      .filter((e) => e.alive)
      .sort((a, b) => Math.hypot(a.pos.x - at.x, a.pos.z - at.z) - Math.hypot(b.pos.x - at.x, b.pos.z - at.z));
  }

  /** The Barrage: circles open round the shoulders and fire one by one, each to its own place in the fan. */
  protected override castBarrage(target: THREE.Vector3): void {
    const c = ARCANE.zoltrain;
    const p = this.playerPos;
    const far = Math.hypot(target.x - p.x, target.z - p.z);
    const yaw = far > 0.1 ? Math.atan2(target.x - p.x, target.z - p.z) : this.playerFacing;
    // #220: always all of it, wherever the cursor is.
    const length = c.range * this.style.reach;
    const top = target.y;
    this.playerFacing = yaw;
    this.castKind = 'beam';
    this.castTimer = c.first + c.shots * c.every;
    // Ahead (a) and to the right (r) of the caster.
    const at = (a: number, r: number, out: THREE.Vector3): THREE.Vector3 => out.set(p.x + Math.sin(yaw) * a - Math.cos(yaw) * r, 0, p.z + Math.cos(yaw) * a + Math.sin(yaw) * r);
    const circle = (i: number, out: THREE.Vector3): THREE.Vector3 => {
      barragePlace(barrageOrder(i), _place);
      return at(_place.ahead, _place.right, out).setY(p.y + _place.up);
    };
    const end = (i: number, out: THREE.Vector3): THREE.Vector3 => {
      const turn = barrageTurn(barrageOrder(i), length);
      at(Math.cos(turn) * length, Math.sin(turn) * length, out);
      return out.setY(Math.max(top, this.world.heightAt(out.x, out.z)) + 0.1);
    };
    const open: RuneCircle[] = [];
    this.barrage = { open, place: circle };
    const struck = new Map<Enemy, number>();
    for (let i = 0; i < c.shots; i++) {
      const fires = c.first + i * c.every;
      this.scheduler.schedule(i * c.open, () => {
        open[i] = this.vfx.openCircle(circle(i, _from), _n.subVectors(end(i, _to), _from).normalize(), 0.52, fires - i * c.open);
      });
      this.scheduler.schedule(fires, () => {
        if (!this.pilgrim || this.pilgrim.dead || this.mode !== 'playing') return;
        circle(i, _from);
        end(i, _to);
        open[i]?.flare();
        // It is the pool's again: the next art may take it.
        delete open[i];
        if (i === c.shots - 1 && this.barrage?.open === open) this.barrage = null;
        this.barrageBeam(struck, i % 3 === 0);
      });
    }
    this.fireHint('zoltrain', 'Barrage. Twelve beams, one after another, across everything in the fan.', 4600);
  }

  /** One beam of a Barrage from `_from` to `_to`: through everyone, and into whatever stops it. */
  private barrageBeam(struck: Map<Enemy, number>, digs: boolean): void {
    const c = ARCANE.zoltrain;
    const carried = this.elements.beam('zoltrain', _from, _to, 0.5, 0).strength;
    this.thinShot(0.17, 5, 1);
    if (!this.pilgrim) return;
    for (const enemy of this.enemies.all) {
      const times = struck.get(enemy) ?? 0;
      if (!enemy.alive || times >= c.most) continue;
      besideBeam(enemy.pos.x, enemy.pos.z, _from.x, _from.y, _from.z, _to.x, _to.y, _to.z, _gap);
      if (_gap.gap > c.halfWidth + enemy.radius || _gap.y < enemy.pos.y - 0.8 || _gap.y > enemy.pos.y + enemy.model.height + 1.3) continue;
      struck.set(enemy, times + 1);
      const rolled = this.rollDamage(this.pilgrim.stats.spellPower * c.damage * carried);
      this.applyHit(enemy, rolled.damage, rolled.crit, 'zoltrain', 'light');
    }
    // Every third one: three Barrages are not to bury the place in rubble.
    if (digs) this.world.damageDestruction(_to, 0.9, this.pilgrim.stats.spellPower * 0.4, { heavy: false, color: VIOLET, craterRadius: 0.5, craterDepth: 0.1, spare: this.footing() });
  }

  protected override castSkyfall(target: THREE.Vector3): void {
    const c = ARCANE.zolrain;
    const at = target.clone();
    this.castKind = 'beam';
    this.castTimer = c.first;
    const open: [RuneCircle, RuneCircle][] = [];
    for (let i = 0; i < c.shots; i++) {
      const fires = c.first + i * c.every;
      // Once its circle is open a shot falls where the circle hangs: stepping away helps.
      const spot = new THREE.Vector3();
      this.scheduler.schedule(i * c.open, () => {
        const marks = this.under(at, c.spread);
        if (marks.length > 0 && i % 4 !== 3) {
          const m = marks[i % marks.length];
          spot.set(m.pos.x + (rand() - 0.5) * 0.8, 0, m.pos.z + (rand() - 0.5) * 0.8);
        } else {
          skyfallPlace(i, _spot);
          spot.set(at.x + _spot.x, 0, at.z + _spot.z);
        }
        spot.y = Math.max(this.world.heightAt(spot.x, spot.z), at.y) + c.height;
        // The same circle, small, on the ground: where not to stand.
        open[i] = [this.vfx.openCircle(spot, DOWN, 1.5, fires - i * c.open), this.vfx.openCircle(_from.set(spot.x, this.world.heightAt(spot.x, spot.z) + 0.12, spot.z), UP, 0.95, fires - i * c.open)];
      });
      this.scheduler.schedule(fires, () => {
        if (!this.pilgrim || this.pilgrim.dead || this.mode !== 'playing') return;
        const ground = this.world.heightAt(spot.x, spot.z);
        for (const circle of open[i] ?? []) circle.flare();
        _from.copy(spot);
        _to.set(spot.x, ground + 0.05, spot.z);
        // Rock and roofs do not stop it.
        this.world.boreFlight([_from.clone(), _to.clone()], c.bore, this.footing());
        this.thinShot(0.36, 9, 1.8);
        for (const enemy of this.enemies.enemiesInRadius(_to, c.radius)) {
          const rolled = this.rollDamage((this.pilgrim?.stats.spellPower ?? 0) * c.damage);
          this.applyHit(enemy, rolled.damage, rolled.crit, 'zolrain', 'medium');
        }
        this.world.damageDestruction(_to, 1.8, this.pilgrim.stats.spellPower * 1.2, { heavy: true, color: VIOLET, craterRadius: 1.3, craterDepth: 0.4, spare: this.footing() });
        this.shake(0.14, 0.14);
      });
    }
    this.fireHint('zolrain', 'Skyfall. A wall in front of them does not help them now.', 4200);
  }

  /** The look of one thin shot from `_from` to `_to`. */
  private thinShot(radius: number, motes: number, big: number): void {
    for (let i = 0; i < POINTS; i++) this.shotPoints[i].lerpVectors(_from, _to, i / (POINTS - 1));
    this.vfx.thinLaser(this.shotPoints, radius, motes);
    shotLand(this.vfx.kit, this.vfx.matter, _to.x, _to.y, _to.z, this.world.heightAt(_to.x, _to.z), big);
  }

  // ---- runes and Convergence --------------------------------------------------------------

  /** Who carries runes. */
  private readonly written = new Map<Enemy, Runes & { fresh: number }>();
  /** Convergence's circles, going with whoever they were opened round. */
  private closing: { circle: RuneCircle; enemy: Enemy | null; dx: number; dy: number; dz: number; left: number }[] = [];
  /** #214: whose feet it holds, and how long yet (s): the circle on the ground stays that long. */
  private readonly rooted = new Map<Enemy, number>();
  /** Harness: circles and full marks of the last Convergence. */
  private lastRing = { enemies: 0, circles: 0, full: 0 };

  protected override applyHit(enemy: Enemy, amount: number, crit: boolean, source: string, weight: HitWeight): boolean {
    const killed = super.applyHit(enemy, amount, crit, source, weight);
    if (WRITES.has(source) && amount > 0 && enemy.alive) {
      const runes = this.written.get(enemy) ?? { count: 0, left: 0, wait: 0, fresh: 0 };
      this.written.set(enemy, runes);
      // Only the long shot is a heavy blow.
      if (writeRune(runes, weight === 'heavy' ? ARCANE.runes.long : 1)) {
        runes.fresh = 1;
        if (runes.count === ARCANE.runes.most) this.fireHint('runes-full', `Five runes. Convergence (${this.artKeyOf('zolring')}) on them now.`, 4200);
      }
    }
    return killed;
  }

  private updateRunes(dt: number): void {
    const marks = this.vfx.runes;
    marks.begin();
    for (const [enemy, runes] of this.written) {
      runes.left -= dt;
      runes.wait -= dt;
      runes.fresh = damp(runes.fresh, 0, 7, dt);
      if (runes.left <= 0 || !enemy.alive) {
        this.written.delete(enemy);
        continue;
      }
      marks.ring(enemy.pos.x, enemy.pos.y, enemy.pos.z, enemy.radius, enemy.model.height, runes.count, this.elapsed, runes.fresh, Math.min(1, runes.left / 1.2));
    }
    for (const [enemy, left] of this.rooted) {
      if (left <= dt || !enemy.alive) {
        this.rooted.delete(enemy);
        continue;
      }
      this.rooted.set(enemy, left - dt);
      marks.ring(enemy.pos.x, enemy.pos.y, enemy.pos.z, enemy.radius, enemy.model.height, ARCANE.runes.most, this.elapsed * 3, 1, Math.min(1, left / 0.25));
    }
    marks.end();
    for (let i = this.closing.length - 1; i >= 0; i--) {
      const c = this.closing[i];
      c.left -= dt;
      if (c.left <= 0) this.closing.splice(i, 1);
      else if (c.enemy) c.circle.carry(_from.set(c.enemy.pos.x + c.dx, c.enemy.pos.y + c.dy, c.enemy.pos.z + c.dz));
    }
  }

  /** Every rune near the mark opens a circle round whoever carries it, and all of them fire inward. */
  protected override castConvergence(target: THREE.Vector3): void {
    const c = ARCANE.zolring;
    const who = this.under(target, c.radius);
    const share = shareCircles(who.map((e) => this.written.get(e)?.count ?? 0));
    this.castKind = 'beam';
    this.castTimer = 0.4;
    this.lastRing = { enemies: 0, circles: 0, full: 0 };
    if (who.length === 0) this.converge(null, target.clone(), c.bare, false, 0);
    who.forEach((enemy, i) => {
      if (share[i] === 0) return;
      const runes = this.written.get(enemy)?.count ?? 0;
      const full = runes >= ARCANE.runes.most;
      this.written.delete(enemy);
      this.converge(enemy, enemy.pos.clone(), share[i], full, i, rootOf(runes));
    });
    this.fireHint('zolring', 'Convergence. One circle for every rune they carry; at five, one more from above.', 4600);
  }

  private converge(enemy: Enemy | null, foot: THREE.Vector3, n: number, full: boolean, order: number, root = 0): void {
    const c = ARCANE.zolring;
    this.lastRing.enemies += enemy ? 1 : 0;
    this.lastRing.circles += n;
    this.lastRing.full += full ? 1 : 0;
    const heart = enemy ? enemy.model.height * 0.55 : 0.15;
    const reach = c.ring + (enemy?.radius ?? 0);
    // Whoever falls meanwhile is shot at where they fell.
    const feet = (out: THREE.Vector3): THREE.Vector3 => out.copy(enemy ? enemy.pos : foot);
    const place = (k: number, out: THREE.Vector3): THREE.Vector3 => {
      const a = order * 0.9 + (k / n) * Math.PI * 2;
      feet(out);
      return out.set(out.x + Math.cos(a) * reach, out.y + heart + (k % 2 ? 1.25 : 0.55), out.z + Math.sin(a) * reach);
    };
    const open = (at: THREE.Vector3, size: number, seconds: number): RuneCircle => {
      feet(_to);
      const circle = this.vfx.openCircle(at, _n.set(_to.x - at.x, _to.y + heart - at.y, _to.z - at.z).normalize(), size, seconds);
      this.closing.push({ circle, enemy, dx: at.x - _to.x, dy: at.y - _to.y, dz: at.z - _to.z, left: seconds });
      return circle;
    };
    for (let k = 0; k < n; k++) {
      const fires = c.fires + k * 0.018;
      let circle: RuneCircle | null = null;
      this.scheduler.schedule(k * c.opens, () => { circle = open(place(k, _from), 0.8, fires - k * c.opens); });
      this.scheduler.schedule(fires, () => {
        if (!this.pilgrim || this.pilgrim.dead || this.mode !== 'playing') return;
        circle?.flare();
        place(k, _from);
        feet(_to).y += heart;
        this.thinShot(0.1, 5, enemy ? 0.8 : 1.2);
        if (enemy?.alive) {
          const landed = this.debugHitCount;
          this.arcaneBlow(enemy, c.damage, 'light');
          // #214: the first one that is not guarded takes hold of the feet.
          if (root > 0 && this.debugHitCount > landed && enemy.alive) {
            if (this.enemies.root(enemy, root)) this.rooted.set(enemy, root);
            root = 0;
          }
        }
        else if (!enemy && k === 0) this.world.damageDestruction(_to, 1.4, this.pilgrim.stats.spellPower * 0.8, { heavy: false, color: VIOLET, craterRadius: 1, craterDepth: 0.25, spare: this.footing() });
      });
    }
    if (!full || !enemy) return;
    const last = c.fires + c.lastAfter;
    let above: RuneCircle | null = null;
    this.scheduler.schedule(0.08, () => { above = open(feet(_from).setY(enemy.pos.y + c.height), 2, last - 0.08); });
    this.scheduler.schedule(last, () => {
      if (!this.pilgrim || this.pilgrim.dead || this.mode !== 'playing') return;
      above?.flare();
      feet(_from).y += c.height;
      feet(_to).y += 0.05;
      this.thinShot(0.5, 16, 2.4);
      if (enemy.alive) this.arcaneBlow(enemy, c.last, 'heavy');
      this.shake(0.3, 0.3);
      this.combatKick(3);
      if (this.pilgrim.stacksLeft('zoltraak') === REPAID) return;
      this.pilgrim.refill('zoltraak');
      this.ui.pulseSpell('zoltraak');
    });
  }

  private arcaneBlow(enemy: Enemy, damage: number, weight: HitWeight): void {
    if (!this.pilgrim) return;
    const rolled = this.rollDamage(this.pilgrim.stats.spellPower * damage);
    this.applyHit(enemy, rolled.damage, rolled.crit, 'zolring', weight);
  }

  /** Harness: runes per enemy, and the last Convergence. */
  runeState(): { runes: number[]; last: { enemies: number; circles: number; full: number } } {
    return { runes: [...this.written.values()].map((r) => r.count), last: { ...this.lastRing } };
  }
}
