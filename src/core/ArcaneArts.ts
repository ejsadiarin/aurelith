import * as THREE from 'three';
import { ARCANE, barragePlace, skyfallPlace, type CirclePlace } from '../combat/arcane';
import { beamPoint } from '../game/aimShapes';
import type { Enemy } from '../game/Enemies';
import { circleFire, circleOpen, shotBeam, shotLand } from '../visuals/vfx/arts/arcaneArts';
import { rand } from './rng';
import { TempestArts } from './TempestArts';

/**
 * Zoltraak's kin (#112): the barrage (many circles, many shots, one place) and
 * Skyfall (the same shots straight down from high above). Numbers: `combat/arcane`.
 */
const VIOLET = 0xc9a2ff;
const POINTS = 14;
const _place: CirclePlace = { right: 0, up: 0, ahead: 0 };
const _spot = { x: 0, z: 0 };
const _pt = { x: 0, y: 0, z: 0 };
const _from = new THREE.Vector3();
const _to = new THREE.Vector3();
const _n = new THREE.Vector3();
const DOWN = new THREE.Vector3(0, -1, 0);

export class ArcaneArts extends TempestArts {
  private readonly shotPoints = Array.from({ length: POINTS }, () => new THREE.Vector3());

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
    for (let i = 0; i < c.shots; i++) {
      const fires = c.first + i * c.every;
      this.scheduler.schedule(i * c.open, () => {
        circle(i, _from);
        circleOpen(this.vfx.kit, _from.x, _from.y, _from.z, _n.set(at.x - _from.x, at.y + 1 - _from.y, at.z - _from.z).normalize(), 0.85, fires - i * c.open + 0.16, i % 2 ? 2.4 : -2.4);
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
        circleFire(this.vfx.kit, this.vfx.matter, _from.x, _from.y, _from.z, _n.subVectors(_to, _from).normalize(), 0.85);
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
        circleOpen(this.vfx.kit, spot.x, spot.y, spot.z, DOWN, 2.1, fires - i * c.open + 0.2, i % 2 ? 1.6 : -1.6);
        // The same circle, small, on the ground: where not to stand.
        circleOpen(this.vfx.kit, spot.x, this.world.heightAt(spot.x, spot.z) + 0.1, spot.z, DOWN, 1.2, fires - i * c.open, 1);
      });
      this.scheduler.schedule(fires, () => {
        if (!this.pilgrim || this.pilgrim.dead || this.mode !== 'playing') return;
        const ground = this.world.heightAt(spot.x, spot.z);
        circleFire(this.vfx.kit, this.vfx.matter, spot.x, spot.y, spot.z, DOWN, 2.1);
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
    shotBeam(this.vfx.kit, this.vfx.matter, this.shotPoints, art === 'zolrain' ? 0.68 : 0.3);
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
