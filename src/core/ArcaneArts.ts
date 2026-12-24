import * as THREE from 'three';
import { ARCANE, barragePlace, skyfallPlace, type CirclePlace } from '../combat/arcane';
import { copyShotPath, createShotPath, groundRun, pathHalfWidth, pathPointAt, type ShotPath, type TravelSpell } from '../game/aimPath';
import { beamPoint, type PathPoint } from '../game/aimShapes';
import type { UltimateId } from '../game/loadout';
import type { SpellId } from '../game/types';
import type { Enemy } from '../game/Enemies';
import type { RuneCircle } from '../visuals/vfx/RuneCircle';
import { circleMotes, grandGather, grandLoose, grandSparks, shotLand, zoltraakMotes } from '../visuals/vfx/arts/arcaneArts';
import { rand } from './rng';
import { TempestArts } from './TempestArts';

/**
 * Zoltraak's kin (#112): the barrage (many circles, many shots, one place) and
 * Skyfall (the same shots straight down from high above), and the Grand Circle,
 * its Ultimate. Numbers: `combat/arcane`.
 */
const VIOLET = 0x8f96ff;
const POINTS = 14;
const _place: CirclePlace = { right: 0, up: 0, ahead: 0 };
const _spot = { x: 0, z: 0 };
const _pt = { x: 0, y: 0, z: 0 };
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
    const path = aim?.path ? copyShotPath(aim.path, createShotPath()) : this.buildShot('zolgrand', 0, this.shotAim(this.selectedEnemy?.alive ? this.selectedEnemy : null));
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
    this.barrage?.open.forEach((circle, i) => circle.carry(this.barrage!.place(i, _from)));
    this.vfx.circle.leaveBehind(this.playerPos);
  }

  protected override resetBladeArts(): void {
    super.resetBladeArts();
    if (this.grand) this.dropGrand();
    this.barrage = null;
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

  protected override castBarrage(target: THREE.Vector3): void {
    const c = ARCANE.zoltrain;
    const at = target.clone();
    const p = this.playerPos;
    const yaw = Math.hypot(at.x - p.x, at.z - p.z) > 0.1 ? Math.atan2(at.x - p.x, at.z - p.z) : this.playerFacing;
    this.playerFacing = yaw;
    this.castKind = 'beam';
    this.castTimer = c.first + c.shots * c.every;
    const circle = (i: number, out: THREE.Vector3): THREE.Vector3 => {
      barragePlace(i, _place);
      return out.set(p.x + Math.cos(yaw) * -_place.right + Math.sin(yaw) * _place.ahead, p.y + _place.up, p.z + Math.sin(yaw) * _place.right + Math.cos(yaw) * _place.ahead);
    };
    const open: RuneCircle[] = [];
    this.barrage = { open, place: circle };
    for (let i = 0; i < c.shots; i++) {
      const fires = c.first + i * c.every;
      this.scheduler.schedule(i * c.open, () => {
        circle(i, _from);
        open[i] = this.vfx.openCircle(_from, _n.set(at.x - _from.x, at.y + 1 - _from.y, at.z - _from.z).normalize(), 0.6, fires - i * c.open);
      });
      this.scheduler.schedule(fires, () => {
        if (!this.pilgrim || this.pilgrim.dead || this.mode !== 'playing') return;
        circle(i, _from);
        const marks = this.under(at, 3.4);
        const enemy = marks.length > 0 ? marks[i % marks.length] : null;
        if (enemy) _to.set(enemy.pos.x, enemy.pos.y + enemy.model.height * (0.35 + rand() * 0.4), enemy.pos.z);
        else {
          const a = rand() * Math.PI * 2;
          const r = Math.sqrt(rand()) * 2.6;
          _to.set(at.x + Math.cos(a) * r, 0, at.z + Math.sin(a) * r);
          _to.y = Math.max(at.y, this.world.heightAt(_to.x, _to.z)) + 0.1;
        }
        open[i]?.flare();
        // It is the pool's again: the next art may take it.
        delete open[i];
        if (i === c.shots - 1 && this.barrage?.open === open) this.barrage = null;
        this.arcaneShot('zoltrain', enemy, c.damage, (i % 2 ? 1 : -1) * c.bend * (0.4 + rand() * 0.6), c.halfWidth, 1);
      });
    }
    this.fireHint('zoltrain', 'Zoltraak, twelve times. Point at one, or at a crowd: the shots share themselves out.', 4600);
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
        this.arcaneShot('zolrain', null, 0, 0, 0.5, 1.8);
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

  /** One thin shot from `_from` to `_to`; walls and wards on the way take it. */
  private arcaneShot(art: 'zoltrain' | 'zolrain', enemy: Enemy | null, damage: number, bend: number, radius: number, big: number): void {
    let carried = 1;
    if (art === 'zoltrain') carried = this.elements.beam(art, _from, _to, radius, 0).strength;
    for (let i = 0; i < POINTS; i++) {
      beamPoint(_from, _to, bend, i / (POINTS - 1), _pt);
      this.shotPoints[i].set(_pt.x, _pt.y, _pt.z);
    }
    this.vfx.thinLaser(this.shotPoints, art === 'zolrain' ? 0.36 : 0.15, art === 'zolrain' ? 9 : 5);
    shotLand(this.vfx.kit, this.vfx.matter, _to.x, _to.y, _to.z, this.world.heightAt(_to.x, _to.z), big);
    if (!this.pilgrim) return;
    if (enemy?.alive && carried > 0 && damage > 0) {
      const rolled = this.rollDamage(this.pilgrim.stats.spellPower * damage * carried);
      this.applyHit(enemy, rolled.damage, rolled.crit, art, 'light');
    } else if (art === 'zoltrain') {
      this.world.damageDestruction(_to, 0.9, this.pilgrim.stats.spellPower * 0.5, { heavy: false, color: VIOLET, craterRadius: 0.7, craterDepth: 0.2, spare: this.footing() });
    }
  }
}
