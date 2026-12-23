import { groundRun, pathHalfWidth, pathPointAt, purpleSeconds } from '../game/aimPath';
import { voidCollapse, voidFurrow } from '../visuals/vfx/arts/matterArts';
import { TIDAL_ACTIONS } from './bindings';
import { slotActionFor } from '../game/loadout';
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
  TIDAL_FORMS,
  TIDAL_MODE_DRAIN,
  TIDAL_MODE_DURATION,
  createItem,
  itemScore,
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
 * Tidal Breathing stance, its eleven forms and Hollow Purple.
 * Split out of the 4.2k-line Game.ts in #3; behaviour-preserving.
 */
/** Hollow Purple's way through the world (#100), metres. The trench starts `ahead` of the hand: its round end reaches back to the feet. */
const PURPLE = { ahead: 4.4, radius: 3.4, width: 3.8, depth: 2, /** Down to the trench's floor, so the tunnel can be walked. */ bore: 3.3, /** The orb touches the ground from this height. */ clearance: 3, end: 5.4, endDepth: 2.8 };
const _run = { from: 0, to: 0 };

export class TidalStance extends CombatAbilities {
  protected enterTidalBreathing(): void {
    if (!this.pilgrim) return;
    if (this.tidalTimer > 0) {
      this.exitTidal('released');
      return;
    }
    this.tidalTimer = TIDAL_MODE_DURATION;
    this.tidalGrace = 1.4;
    this.tidalFormCooldowns.fill(0);
    this.vfx.setTidalAura(true, this.playerPos.clone());
    this.vfx.nova(_vecA.set(this.playerPos.x, this.playerPos.y + 0.18, this.playerPos.z), TIDE, 5.4);
    this.spellFlourish(TIDE, 1.3);
    this.audio.cast('nova');
    this.audio.impact(false);
    this.castKind = 'nova';
    this.castTimer = 0.8;
    const parry = slotActionFor(this.pilgrim.loadout, 'parry');
    const parryKey = parry ? this.keyOf(parry) : '';
    const forms = TIDAL_ACTIONS.map((id) => this.keyOf(id)).map((key) => (key === parryKey ? this.keyOf('tidalSpare') : key)).join(' ');
    this.ui.showTutorial(`Tidal Breathing. ${forms} cast the eleven Water Forms.${parry ? ` ${parryKey} stays Parry.` : ''} Press ${this.keyOf('tidalRelease')} to release.`, 6200);
    this.shake(0.22, 0.36);
  }

  protected updateTidalMode(dt: number): void {
    if (this.tidalTimer <= 0) return;
    if (!this.pilgrim || this.pilgrim.dead) {
      this.exitTidal('death');
      return;
    }
    for (let i = 0; i < this.tidalFormCooldowns.length; i++) {
      this.tidalFormCooldowns[i] = Math.max(0, this.tidalFormCooldowns[i] - dt);
    }
    this.tidalTimer = Math.max(0, this.tidalTimer - dt);
    this.tidalGrace = Math.max(0, this.tidalGrace - dt);
    this.pilgrim.mana = Math.max(0, this.pilgrim.mana - TIDAL_MODE_DRAIN * dt);
    this.vfx.setTidalAura(true, this.playerPos);
    if (this.tidalTimer <= 0) {
      this.exitTidal('expired');
    } else if (this.tidalGrace <= 0 && this.pilgrim.mana <= 0.2) {
      this.exitTidal('drained');
    }
  }

  protected exitTidal(reason: string): void {
    if (this.tidalTimer <= 0 && !this.vfx) return;
    const wasActive = this.tidalTimer > 0;
    this.tidalTimer = 0;
    this.tidalGrace = 0;
    this.vfx.setTidalAura(false);
    this.ui.setTidalMode(false, 0, [], []);
    this.tidalFormCooldowns.fill(0);
    if (!wasActive) return;
    if (reason === 'released') {
      this.audio.ui();
      this.ui.showTutorial('The tide releases. Water returns to water.', 3000);
    } else if (reason === 'drained') {
      this.ui.showTutorial('The breath runs dry. Focus the tide before you call it again.', 4200);
    } else if (reason === 'expired') {
      this.ui.showTutorial('Tidal Breathing fades. The eleven forms return to the deep.', 3800);
    }
  }

  protected castTidalForm(index: number): void {
    if (!this.pilgrim || this.mode !== 'playing' || this.tidalTimer <= 0 || this.pilgrim.dead) return;
    const form = TIDAL_FORMS[index];
    if (!form) return;
    if (this.tidalFormCooldowns[index] > 0.02) {
      this.audio.ui();
      return;
    }
    if (this.pilgrim.mana < form.cost) {
      this.audio.ui();
      this.showPlayerStatus('NOT ENOUGH FOCUS');
      return;
    }
    if (!this.pilgrim.spendMana(form.cost)) return;
    this.events.emit('cast', {
      id: `tidal:${index}`,
      source: 'player',
      point: this.playerPos.clone(),
    });
    this.tidalHitSource = `tidal${index}`;
    this.tidalFormCooldowns[index] = Math.max(
      0.35,
      form.cooldown * (1 - this.pilgrim.stats.cooldownReduction),
    );
    this.combatTimer = 6;
    this.ui.pulseTidalForm(index);
    this.audio.ui();
    const formCast =
      index === 4 ? 'heal' : index === 1 || index === 7 || index === 10 ? 'nova' : index === 3 || index === 6 ? 'beam' : 'bolt';
    this.castKind = formCast;
    this.castTimer = index === 7 || index === 9 ? 0.7 : 0.46;

    this.performAbility(`tidal${index}`, () => {
      if (!this.pilgrim) return;
      const origin = this.playerPos.clone();
          const aim = this.getAimTarget('breath', 17);
          const facing = Math.atan2(aim.x - origin.x, aim.z - origin.z);
          this.playerFacing = facing;
          const base = this.pilgrim.stats.spellPower;
          const forward = new THREE.Vector3(Math.sin(facing), 0, Math.cos(facing));

          const damageTargets = (center: THREE.Vector3, radius: number, damage: number, slow = 0.8): void => {
            for (const enemy of this.enemies.enemiesInRadius(center, radius)) {
              const rolled = this.rollDamage(damage);
              this.applyHit(enemy, rolled.damage, rolled.crit, this.tidalHitSource, 'medium');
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
                this.applyHit(enemy, rolled.damage, rolled.crit, this.tidalHitSource, 'light');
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
                      this.applyHit(enemy, rolled.damage, rolled.crit, this.tidalHitSource, 'medium');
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
                      this.applyHit(enemy, rolled.damage, rolled.crit, this.tidalHitSource, 'medium');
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
              const damage = base * 4.5;
              this.elements.beam('tidal6', _vecA.copy(origin).setY(origin.y + 1), end, 1.1);
              for (const enemy of this.enemies.enemiesAlongLine(origin, end, 1.1)) {
                const rolled = this.rollDamage(damage);
                this.applyHit(enemy, rolled.damage, rolled.crit, this.tidalHitSource, 'heavy');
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
              this.vfx.tidalForm(9, origin, facing, 8.6);
              for (let i = 0; i < 4; i++) {
                this.pendingArts.push({
                  timer: i * 0.38,
                  fire: () => {
                    const center = this.playerPos.clone();
                    const radius = 5.2 + i * 1.05;
                    const damage = base * (0.7 + i * 0.2);
                    this.elements.blast('tidal9', center, radius);
                    damageTargets(center, radius, damage, 0.7);
                    this.world.damageDestruction(center, radius, damage, {
                      heavy: i === 3,
                      color: TIDE,
                      craterRadius: i === 3 ? 3.1 : 0,
                      craterDepth: 0.5,
                      spare: this.footing(),
                    });
                    if (i === 3) {
                      this.audio.impact(true);
                      this.shake(0.34, 0.48);
                      this.combatKick(4.4);
                    }
                  },
                });
              }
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
    });
  }

  protected castHollowPurple(target: THREE.Vector3): void {
    if (!this.pilgrim) return;
    let path = this.shotPath;
    if (!path) {
      const enemy = !this.castAimed && this.selectedEnemy?.alive ? this.selectedEnemy : null;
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
    this.audio.cast('nova');
    this.vfx.streakBurst(start, 0xff4f83, 1.2, 6);
    this.vfx.streakBurst(start, AZURE, 1.2, 6);
    this.vfx.convergence(start);
    this.vfx.hollowPurpleOrb(start, end, 3.35, path, this.pathLine(path));
    this.castKind = 'beam';
    this.castTimer = 0.95;
    // Damage follows the orb's sweep: each victim is hit when the orb reaches
    // its place along the flight (#6 sync fix).
    const length = Math.max(1, path.length);
    const travel = purpleSeconds(length);
    const damage = this.pilgrim.stats.spellPower * 6.6;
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
    const steps = Math.max(3, Math.min(14, Math.ceil(length / 2.6)));
    let stopped = false;
    const point = new THREE.Vector3();
    const collapse = (at: number): void => {
      stopped = true;
      pathPointAt(path, at, point);
      const ground = this.world.heightAt(point.x, point.z);
      const low = point.y - ground < PURPLE.clearance;
      if (low) this.world.damageDestruction(point.clone().setY(ground), PURPLE.end, damage, { heavy: true, color: 0xc9a0ff, craterRadius: PURPLE.end, craterDepth: PURPLE.endDepth, spare: this.footing() });
      voidCollapse(this.vfx.matter, point.x, point.y, point.z, low ? 2.6 : 2);
      this.vfx.kit.distort(point.x, point.y, point.z, 1);
      this.audio.cast('beam');
      this.audio.impact(true);
      this.shake(0.8, 0.85);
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
