import type { EffectChip } from '../ui/EffectRow';
import { FLUX, fluxDragon, fluxFall } from '../visuals/vfx/arts/matterArts';
import { groundRun, pathHalfWidth, pathPointAt, purpleSeconds } from '../game/aimPath';
import { voidCollapse, voidFurrow } from '../visuals/vfx/arts/matterArts';
import { PURPLE_RADIUS } from '../game/aimShapes';
import * as THREE from 'three';
import { AudioDirector } from '../audio/Audio';
import { DetailLod, pruneShadowCasters } from './DetailLod';
import { Mage } from '../visuals/Mage';
import { SpellVfx } from '../visuals/Vfx';
import { World } from '../world/World';
import type { BreakableTarget } from '../world/Destruction';
import { EnemyManager, type Enemy } from '../game/Enemies';
import { FlightController } from '../game/Flight';
import {
  SPELLS,
  BREATH,
  TIDAL_FORMS,
  createItem,
  itemScore,
  tideIndex,
} from '../game/content';
import { Pilgrim } from '../game/Pilgrim';
import { HERO_CLASSES, type HeroClassDefinition } from '../game/classes';
import type { ClassId, HeroId, SaveData, ShrineId, SkillId, SpellId } from '../game/types';
import { UI, type QuestState } from '../ui/UI';
import { PerfHud } from '../ui/PerfHud';
import { createRenderer, renderPixelRatio } from './Renderer';
import { PostFx } from './PostFx';
import { getSeed, rand, setSeed } from './rng';
import { rollDamage as rollDamageRoll } from '../combat/damage';
import { CombatScheduler } from '../combat/CombatScheduler';
import { enemiesAlongPath as resolveAlongPath, enemiesInCone as resolveCone } from '../combat/HitResolver';
import { TypedEventBus, type CombatEventMap, type HitWeight } from './events';
import type { HitInfo } from '../game/Enemies';
import { GameMode, QualityPreset, GameOptions, GameStateSnapshot, PerfSnapshot, PendingStrike, PendingArt, ClickRipple, PendingBeam, PendingNova, InteractTarget, INTRO_DURATION, PLAYER_BOUNDS, FLIGHT_BOUNDS, FLIGHT_COLOR, ARCANE, VOID, AZURE, TIDE, STORM, CHARGE_MAX, TIDAL_FORM_TOTALS, TIDAL_FORM_KEYS, _vecA, _vecB, _vecC, _vecD, _screen, smoothstep, distanceXZ, distanceToSegmentXZ, hexColor, dampAngle, parseShrineGroup, RARITY_INDEX } from './GameSupport';
import { CombatAbilities } from './CombatAbilities';

/**
 * Tidal Breathing (a buff since #107), the eleven water forms and Hollow Purple.
 * Split out of the 4.2k-line Game.ts in #3; behaviour-preserving.
 */
/** Hollow Purple's way through the world (#100), metres. The trench starts `ahead` of the hand: its round end reaches back to the feet. */
const PURPLE = { ahead: 5.2, radius: 6.2, width: 6.8, depth: 3.6, /** Down to the trench's floor, so the tunnel can be walked. */ bore: 6.4, /** What it tears out of rock where it ends. */ burst: 13, damage: 13, /** The orb touches the ground from this height. */ clearance: 4.4, end: 10, endDepth: 5 };
/** #116: how far off Constant Flux's dragon may fall, and how wide (m). */
const FLUX_AIM = { min: 5, range: 16, radius: 6 };
const _run = { from: 0, to: 0 };

export class TidalStance extends CombatAbilities {
  /** #107: which form came last, when, and how many different ones in a row under the breath. */
  private readonly flow = { last: -1, at: -Infinity, count: 0 };

  protected override enterTidalBreathing(): void {
    if (!this.pilgrim) return;
    this.tidalTimer = BREATH.seconds;
    this.flow.last = -1;
    this.flow.count = 0;
    this.vfx.setTidalAura(true, this.playerPos.clone());
    this.vfx.nova(_vecA.set(this.playerPos.x, this.playerPos.y + 0.18, this.playerPos.z), TIDE, 5.4);
    this.spellFlourish(TIDE, 1.3);
    this.castKind = 'nova';
    this.castTimer = 0.8;
    this.fireHint('breath', 'Tidal Breathing. Water forms cost less now, and each one that differs from the last hits harder.', 5200);
    this.shake(0.22, 0.36);
  }

  protected updateTidalMode(dt: number): void {
    if (this.tidalTimer <= 0) return;
    this.tidalTimer = Math.max(0, this.tidalTimer - dt);
    if (this.tidalTimer <= 0 || !this.pilgrim || this.pilgrim.dead) this.exitTidal();
    else this.vfx.setTidalAura(true, this.playerPos);
  }

  protected override exitTidal(): void {
    this.tidalTimer = 0;
    this.flow.count = 0;
    this.vfx.setTidalAura(false);
  }

  protected override costOf(spell: SpellId): number {
    const cost = super.costOf(spell);
    return this.tidalTimer > 0 && tideIndex(spell) >= 0 ? Math.round(cost * BREATH.cost) : cost;
  }

  protected override effects(out: EffectChip[]): void {
    super.effects(out);
    if (this.tidalTimer > 0) out.push({ id: 'breath', ring: this.tidalTimer / BREATH.seconds, text: `${Math.ceil(this.tidalTimer)}` });
  }

  /** The breath's share in a form's damage: it grows while the forms change. */
  private flowing(index: number): number {
    const f = this.flow;
    if (this.tidalTimer <= 0) return 1;
    f.count = f.last < 0 || f.last === index || this.elapsed - f.at > BREATH.rest ? 0 : Math.min(BREATH.most, f.count + 1);
    f.last = index;
    f.at = this.elapsed;
    if (f.count > 0) this.showPlayerStatus(`FLOW ×${f.count}`);
    return 1 + BREATH.flow * f.count;
  }

  /** #107: one water form, paid and posed by the ordinary cast path. */
  protected override castTide(index: number, aim: THREE.Vector3): void {
    if (!this.pilgrim || !TIDAL_FORMS[index]) return;
    const source = `tidal${index}`;
    this.combatTimer = 6;
    const origin = this.playerPos.clone();
    const facing = distanceXZ(aim, origin) > 0.05 ? Math.atan2(aim.x - origin.x, aim.z - origin.z) : this.playerFacing;
    this.playerFacing = facing;
    const base = this.pilgrim.stats.spellPower * this.flowing(index);
    const forward = new THREE.Vector3(Math.sin(facing), 0, Math.cos(facing));

    const damageTargets = (center: THREE.Vector3, radius: number, damage: number, slow = 0.8): void => {
      for (const enemy of this.enemies.enemiesInRadius(center, radius)) {
        const rolled = this.rollDamage(damage);
        this.applyHit(enemy, rolled.damage, rolled.crit, source, 'medium');
        if (slow > 0) {
          enemy.slowFactor = Math.min(enemy.slowFactor, slow);
          enemy.slowTimer = Math.max(enemy.slowTimer, 1.2);
        }
      }
    };

    switch (index) {
      case 0: {
        this.vfx.tidalForm(0, origin, facing, 9.4);
        const damage = base * 2.25;
        for (const enemy of this.enemiesInCone(origin, facing, 9.4, 1.15)) {
          const rolled = this.rollDamage(damage);
          this.applyHit(enemy, rolled.damage, rolled.crit, source, 'light');
        }
        this.elements.cone('tidal0', origin, facing, 9.4);
        this.world.damageDestructionCone(origin, facing, 9.4, damage, {
          heavy: true,
          color: TIDE,
        });
        this.audio.cast('beam');
        this.audio.impact(false);
        this.shake(0.22, 0.32);
        this.combatKick(3.2);
        break;
      }
      case 1: {
        this.vfx.tidalForm(1, origin, facing, 5.5);
        const damage = base * 1.85;
        this.elements.blast('tidal1', origin, 5.5);
        damageTargets(origin, 5.5, damage, 0.7);
        this.world.damageDestruction(origin, 5.5, damage, {
          heavy: false,
          color: TIDE,
          craterRadius: 2.0,
          craterDepth: 0.4,
          spare: this.footing(),
        });
        this.pilgrim.invuln = Math.max(this.pilgrim.invuln, 0.35);
        this.audio.cast('nova');
        this.shake(0.16, 0.26);
        break;
      }
      case 2: {
        this.vfx.tidalForm(2, origin, facing, 8.2);
        for (let i = 0; i < 3; i++) {
          this.pendingArts.push({
            timer: i * 0.14,
            fire: () => {
              const danceOrigin = this.playerPos.clone();
              for (const enemy of this.enemiesInCone(danceOrigin, facing, 8.2, 0.9)) {
                const rolled = this.rollDamage(base * 0.82);
                this.applyHit(enemy, rolled.damage, rolled.crit, source, 'medium');
              }
              if (i === 0) this.elements.cone('tidal2', danceOrigin, facing, 8.2);
              this.world.damageDestructionCone(danceOrigin, facing, 8.2, base * 0.82, {
                heavy: false,
                color: TIDE,
              });
            },
          });
        }
        this.audio.cast('beam');
        this.shake(0.12, 0.24);
        break;
      }
      case 3: {
        this.vfx.tidalForm(3, origin, facing, 10.5);
        for (let i = 0; i < 4; i++) {
          this.pendingArts.push({
            timer: i * 0.12,
            fire: () => {
              const from = this.playerPos.clone();
              const end = from.clone().addScaledVector(forward, 10.5).add(new THREE.Vector3(0, 1.0, 0));
              this.elements.beam('tidal3', _vecA.copy(from).setY(from.y + 1), end, 1.2);
              const targets = this.enemies.enemiesAlongLine(from, end, 1.4);
              for (const enemy of targets) {
                const rolled = this.rollDamage(base * 0.8);
                this.applyHit(enemy, rolled.damage, rolled.crit, source, 'medium');
              }
              this.world.damageDestructionLine(from, end, 1.5, base * 0.8, {
                heavy: false,
                color: TIDE,
                slice: { from: this.playerPos },
              });
            },
          });
        }
        this.audio.cast('beam');
        this.shake(0.16, 0.28);
        break;
      }
      case 4: {
        this.vfx.tidalForm(4, origin, facing, 6.8);
        this.vfx.heal(origin);
        this.elements.mark('tidal4', origin, 6.8);
        const healed = this.pilgrim.heal(this.pilgrim.stats.maxHp * 0.22);
        if (healed > 0) this.showPlayerHeal(healed);
        this.pilgrim.invuln = Math.max(this.pilgrim.invuln, 0.6);
        this.audio.cast('heal');
        break;
      }
      case 5: {
        this.vfx.tidalForm(5, origin, facing, 6.4);
        for (let i = 0; i < 3; i++) {
          this.pendingArts.push({
            timer: i * 0.22,
            fire: () => {
              const center = this.playerPos.clone();
              this.elements.blast('tidal5', center, 6.4);
              damageTargets(center, 6.4, base * 0.72, 0.58);
              // It drags them in; what is heavy only leans.
              for (const enemy of this.enemies.enemiesInRadius(center, 6.4)) {
                _vecB.set(center.x - enemy.pos.x, 0, center.z - enemy.pos.z);
                if (enemy.alive && _vecB.length() > 1.6) this.enemies.react(enemy, _vecB.normalize(), 0.7, 0, 0.2);
              }
              this.world.damageDestruction(center, 6.4, base * 0.72, {
                heavy: false,
                color: TIDE,
              });
            },
          });
        }
        this.audio.cast('nova');
        this.shake(0.2, 0.4);
        break;
      }
      case 6: {
        this.vfx.tidalForm(6, origin, facing, 15);
        const end = origin.clone().addScaledVector(forward, 15).add(new THREE.Vector3(0, 1.0, 0));
        const damage = base * 3.4;
        this.elements.beam('tidal6', _vecA.copy(origin).setY(origin.y + 1), end, 1.1);
        for (const enemy of this.enemies.enemiesAlongLine(origin, end, 1.1)) {
          const rolled = this.rollDamage(damage);
          this.applyHit(enemy, rolled.damage, rolled.crit, source, 'heavy');
        }
        // #102: a thrust pierces: a round hole.
        this.world.boreFlight([_vecA.copy(origin).setY(origin.y + 1.3).clone(), _vecB.copy(end).setY(origin.y + 1.3).clone()], 0.8, this.footing());
        this.world.damageDestructionLine(origin, end, 1.0, damage, {
          heavy: true,
          color: TIDE,
          craterRadius: 1.8,
          craterDepth: 0.45,
          spare: this.footing(),
        });
        this.audio.cast('beam');
        this.audio.impact(true);
        this.shake(0.34, 0.45);
        this.combatKick(4.2);
        break;
      }
      case 7: {
        const basin = new THREE.Vector3(
          aim.x,
          this.world.heightAt(aim.x, aim.z) + 0.1,
          aim.z,
        );
        this.vfx.tidalForm(7, basin, facing, 4.8);
        this.strikeQueue.push({
          source: 'tidal7',
          timer: 0.18,
          kind: 'area',
          center: basin,
          radius: 4.8,
          baseDamage: base * 3.35,
          color: TIDE,
          heavy: true,
          frame: 'magic',
          craterRadius: 3.2,
          craterDepth: 0.78,
        });
        this.audio.cast('nova');
        this.audio.impact(true);
        this.shake(0.44, 0.52);
        this.combatKick(5.2);
        break;
      }
      case 8: {
        this.vfx.tidalForm(8, origin, facing, 8.4);
        const damage = base * 1.75;
        this.elements.blast('tidal8', origin, 8.4);
        damageTargets(origin, 8.4, damage, 0.72);
        this.world.damageDestruction(origin, 8.4, damage, {
          heavy: false,
          color: TIDE,
          craterRadius: 2.1,
          craterDepth: 0.36,
          spare: this.footing(),
        });
        this.audio.cast('beam');
        this.shake(0.2, 0.32);
        break;
      }
      case 9: {
        // #116: the dragon winds round the hero, striking wider and harder, then falls where it was aimed.
        const to = distanceXZ(aim, origin);
        const reach = THREE.MathUtils.clamp(to, FLUX_AIM.min, FLUX_AIM.range);
        const mark = new THREE.Vector3(origin.x + Math.sin(facing) * reach, 0, origin.z + Math.cos(facing) * reach);
        mark.y = this.world.heightAt(mark.x, mark.z);
        this.vfx.tidalForm(9, origin, facing, 8.6);
        fluxDragon(this.vfx.matter, origin, facing, mark.x, mark.y, mark.z);
        for (let i = 0; i < 3; i++) {
          this.pendingArts.push({
            timer: 0.4 + i * 0.45,
            fire: () => {
              const radius = 5.2 + i * 1.3;
              this.elements.blast('tidal9', origin, radius);
              damageTargets(origin, radius, base * (0.75 + i * 0.2), 0.7);
              this.world.damageDestruction(origin, radius, base * 0.8, { color: TIDE });
              this.shake(0.16, 0.2);
            },
          });
        }
        this.pendingArts.push({
          timer: FLUX.circle + FLUX.dive - 0.04,
          fire: () => {
            const damage = base * 2.6;
            fluxFall(this.vfx.matter, this.vfx.kit, mark.x, mark.y, mark.z, FLUX_AIM.radius);
            this.elements.blast('tidal9', mark, FLUX_AIM.radius);
            damageTargets(mark, FLUX_AIM.radius, damage, 0.5);
            this.world.damageDestruction(mark, FLUX_AIM.radius, damage, { heavy: true, color: TIDE, craterRadius: 4.6, craterDepth: 1.9, spare: this.footing() });
            this.world.breakRock(mark.clone().setY(mark.y + 2), 4.5, this.footing());
            this.audio.cue('riptide', { at: mark, part: 'impact' });
            this.audio.impact(true);
            this.shake(0.75, 0.8);
            this.combatKick(6.5);
          },
        });
        this.audio.cast('nova');
        break;
      }
      default: {
        this.vfx.tidalForm(10, origin, facing, 9.0);
        this.pilgrim.invuln = Math.max(this.pilgrim.invuln, 1.35);
        this.pilgrim.grantShield(this.pilgrim.stats.maxHp * 0.18, 5);
        const damage = base * 3.15;
        this.elements.blast('tidal10', origin, 9);
        damageTargets(origin, 9.0, damage, 0.4);
        this.world.damageDestruction(origin, 9.0, damage, {
          heavy: true,
          color: TIDE,
          craterRadius: 2.6,
          craterDepth: 0.52,
          spare: this.footing(),
        });
        this.audio.cast('nova');
        this.audio.impact(true);
        this.shake(0.42, 0.6);
        this.combatKick(5.8);
        break;
      }
    }
  }

  protected castHollowPurple(target: THREE.Vector3): void {
    if (!this.pilgrim) return;
    let path = this.shotPath;
    if (!path) {
      const enemy = this.castAimed ? null : this.uncursored();
      path = this.buildShot('purple', 0, enemy || this.aimPoint ? this.shotAim(enemy) : target);
    }
    this.lastShot = { spell: 'purple', path };
    const points = this.pathPoints(path, 13);
    const start = points[0];
    const end = points[points.length - 1];
    const dir = new THREE.Vector3(end.x - start.x, 0, end.z - start.z);
    if (dir.lengthSq() < 1e-4) dir.set(Math.sin(this.playerFacing), 0, Math.cos(this.playerFacing));
    dir.normalize();
    this.playerFacing = Math.atan2(dir.x, dir.z);
    this.spellFlourish(VOID, 1.8);
    this.audio.cue('purple_go', { at: start, part: 'impact' });
    this.vfx.streakBurst(start, 0xff4f83, 1.2, 6);
    this.vfx.streakBurst(start, AZURE, 1.2, 6);
    this.vfx.convergence(start);
    this.vfx.hollowPurpleOrb(start, end, PURPLE_RADIUS + 0.05, path, this.pathLine(path));
    this.castKind = 'beam';
    this.castTimer = 0.95;
    // Damage follows the orb's sweep: each victim is hit when the orb reaches
    // its place along the flight (#6 sync fix).
    const length = Math.max(1, path.length);
    const travel = purpleSeconds(length);
    const damage = this.pilgrim.stats.spellPower * PURPLE.damage;
    // #77: the orb in flight; it breaks through walls, weakened each time.
    const orb = this.elements.launch('purple', start, end, travel, 2.4);
    for (const { enemy, along } of this.pathEnemies(path, pathHalfWidth('purple', false, 0))) {
      this.scheduler.schedule(travel * THREE.MathUtils.clamp(along / length, 0, 1), () => {
        const carried = this.elements.at(orb, along);
        if (!this.pilgrim || this.mode !== 'playing' || !enemy.alive || carried <= 0) return;
        const rolled = this.rollDamage(damage * carried);
        this.applyHit(enemy, rolled.damage, rolled.crit, 'purple', 'cataclysm');
        enemy.slowFactor = Math.min(enemy.slowFactor, 0.55);
        enemy.slowTimer = Math.max(enemy.slowTimer, 1.8);
      });
    }
    // #100: it eats its way: whatever is under the orb goes as it passes, the
    // ground too where the flight runs low. A high flight spares the ground below.
    const run = groundRun(path, (x, z) => this.world.heightAt(x, z), PURPLE.clearance, _run) ? { from: Math.max(PURPLE.ahead, _run.from), to: _run.to } : null;
    const heroY = this.playerPos.y;
    const level = path.level;
    // A level shot bores level (a walkable tunnel, #23); one aimed up or down along its flight (#96).
    const way = this.pathPoints(path, 25).map((q) => ({ x: q.x, y: level ? Math.max(q.y - 0.8, heroY + 0.7) : q.y, z: q.z }));
    const erasure = this.world.openErasure(way, run, PURPLE.radius, damage, { width: PURPLE.width, depth: PURPLE.depth, bore: PURPLE.bore, color: 0xc9a0ff, spare: this.footing() });
    const steps = Math.max(3, Math.min(24, Math.ceil(length / 2.6)));
    let stopped = false;
    const point = new THREE.Vector3();
    const collapse = (at: number): void => {
      stopped = true;
      pathPointAt(path, at, point);
      const ground = this.world.heightAt(point.x, point.z);
      const low = point.y - ground < PURPLE.clearance;
      if (low) this.world.damageDestruction(point.clone().setY(ground), PURPLE.end, damage, { heavy: true, color: 0xc9a0ff, craterRadius: PURPLE.end, craterDepth: PURPLE.endDepth, spare: this.footing() });
      this.world.breakRock(point, PURPLE.burst, this.footing());
      voidCollapse(this.vfx.matter, point.x, point.y, point.z, low ? 5.6 : 5);
      this.vfx.kit.distort(point.x, point.y, point.z, 1);
      this.audio.cue('purple_end', { at: point });
      this.world.debrisStorm(point.x, point.z, PURPLE.end, 36);
      this.shake(0.9, 1);
      this.combatKick(8);
      this.impactFrame('critical', '#c9a0ff');
    };
    for (let k = 0; k < steps; k++) {
      const from = (length * k) / steps;
      const to = (length * (k + 1)) / steps;
      // As the orb's middle reaches the end of the stretch: its front hides the edge.
      this.scheduler.schedule(travel * ((k + 0.8) / steps), () => {
        if (stopped || !this.pilgrim || this.mode !== 'playing') return;
        // A wall it couldn't break, or a stronger skill, ended it back there.
        if (this.elements.at(orb, from) <= 0) return collapse(from);
        const dug = erasure.step(from, to);
        pathPointAt(path, (from + to) / 2, point);
        // Fire, water and ice on the ground go with it.
        if (dug) this.elements.mark('purple', point, PURPLE.width);
        if (dug) {
          if (Math.hypot(point.x - start.x, point.z - start.z) > 3) voidFurrow(this.vfx.matter, point.x, this.world.heightAt(point.x, point.z), point.z, dir.x, dir.z, PURPLE.width);
          this.shake(0.22, 0.2);
        }
        if (k === steps - 1) collapse(length);
      });
    }
  }
}
