import type { Matter } from '../audio/matter';
import { castingStyle, type CastingStyle } from '../game/builds';
import { isGuardSkill } from '../combat/guards';
import { CHARGE_THRESHOLD, flatRange, isChargeSpell, releasePoint, type ChargeSpell, type PathPoint } from '../game/aimShapes';
import {
  buildShotPath,
  createShotPath,
  groundRun,
  pathEnd,
  pathHalfWidth,
  pathHit,
  pathPointAt,
  pathStart,
  simplifyPath,
  truncatePath,
  type PathStop,
  type PathWorld,
  type ShotPath,
  type TravelSpell,
} from '../game/aimPath';
import { STONE } from '../combat/stone';
import type { TempestId } from '../combat/tempest';
import { hitProbe } from '../combat/HitProbe';
import * as THREE from 'three';
import { TERRAIN_HALF } from '../world/Terrain';
import { bodyPlane, type StrokeSample } from '../destruction/SliceField';
import { LAYER, RAPIER, type Rapier } from '../physics/Physics';
import { firstAlongShot, shotSeconds } from '../combat/freeShot';
import type { Shot } from '../combat/elements/clash';
import { bowLoose, type ArrowGround } from '../visuals/vfx/arts/arrowArts';
import { hitSpray } from '../visuals/vfx/arts/hitArts';

import { AudioDirector } from '../audio/Audio';
import { DetailLod, pruneShadowCasters } from './DetailLod';
import { Mage } from '../visuals/Mage';
import { attackName, type ActionId } from '../combat/abilityAnims';
import type { ActionAnim } from '../combat/AnimEvents';
import { SpellVfx } from '../visuals/Vfx';
import { World } from '../world/World';
import type { BreakableTarget } from '../world/Destruction';
import { EnemyManager, type Enemy } from '../game/Enemies';
import { FlightController } from '../game/Flight';
import {
  SPELLS,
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
import { ABILITIES, isRegistryAbility, type AbilityRuntime } from '../combat/AbilityRegistry';
import { enemiesAlongPath as resolveAlongPath, enemiesInCone as resolveCone } from '../combat/HitResolver';
import { TypedEventBus, type CombatEventMap, type HitEvent, type HitWeight } from './events';
import { ELEMENT_COLOR } from '../combat/elements/table';
import type { HitInfo } from '../game/Enemies';
import { GameMode, QualityPreset, GameOptions, GameStateSnapshot, PerfSnapshot, PendingStrike, PendingArt, ClickRipple, PendingBeam, PendingNova, InteractTarget, INTRO_DURATION, PLAYER_BOUNDS, FLIGHT_BOUNDS, FLIGHT_COLOR, ARCANE, VOID, AZURE, TIDE, STORM, CHARGE_MAX, TIDAL_FORM_TOTALS, TIDAL_FORM_KEYS, _vecA, _vecB, _vecC, _vecD, _screen, smoothstep, distanceXZ, distanceToSegmentXZ, hexColor, dampAngle, parseShrineGroup, RARITY_INDEX } from './GameSupport';
import { ElementalCombat } from './ElementalCombat';
import { AIM_SHAPES } from '../game/aimShapes';
import { aimFacing } from '../game/crosshair';

/** Longest drawn Cleave (m, #21): far enough to sever a distant spire. */
/** #60: Hollow a single stroke cuts in two (the rest take the usual death). */
/** #107: an Ultimate's blow, in spell power. */
const CLEAVE_DAMAGE = 9;
/** #258: a skill struck out of its wind-up rests this share of its cooldown, at least so long (s). */
export const INTERRUPTED = { share: 1 / 3, least: 0.5 } as const;
/** #114: how many places along the stroke burst open at most. */
const CLEAVE_BURSTS = 12;
const CLEAVE_SEVER_MAX = 6;
const CLEAVE_MAX_LENGTH = 120;
/** #55: a screen-drawn Cleave needs this many pixels of stroke and reaches this far. */
const CLEAVE_MIN_PIXELS = 36;
const CLEAVE_REACH = 160;

/** Charged Zoltraak travel, shared with its skill-shot preview (#31). */

/** Half width of a spear thrust's hit line (m), before the target's own radius. */
const THRUST_HALF_WIDTH = 0.7;
/** The dive strike meets the world with this many blows' force. */
const DIVE_FORCE = 2.2;

/** The tilt of the cuts a swing leaves in the air; a crossed pair leaves two. */
function slashRolls(anim: ActionAnim): number[] | undefined {
  const { swing } = anim;
  if (!swing || swing.roll === undefined) return undefined;
  return swing.trail === 'both' ? [swing.roll, Math.PI - swing.roll] : [swing.roll];
}

/**
 * Basic attacks, spell dispatch, charge arts, Cleave, wards and delayed hit resolution.
 * Split out of the 4.2k-line Game.ts in #3; behaviour-preserving.
 */
export class CombatAbilities extends ElementalCombat {
  /** #86: the clip of the last basic swing (harness). */
  protected lastSwing: string | null = null;
  /** Consecutive blade swings at one prop (#21 finisher). */
  private readonly sunbladeStreak = { x: Number.NaN, z: Number.NaN, n: 0 };

  protected resizeCleaveOverlay(): void {
    if (!this.cleaveCanvas || !this.cleaveCtx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.cleaveCanvas.width = Math.max(1, Math.round(window.innerWidth * dpr));
    this.cleaveCanvas.height = Math.max(1, Math.round(window.innerHeight * dpr));
    this.cleaveCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.drawCleaveOverlay();
  }

  protected tryBasicAttack(): boolean {
    if (!this.pilgrim || this.mode !== 'playing' || this.ui.hasOpenPanel()) return false;
    if (this.pilgrim.cooldowns.bolt > 0) return false;
    const cls = this.pilgrim.heroClass;
    const stats = this.pilgrim.stats;
    const rawDamage = stats.basicBlow;
    // A deliberately clicked tree/rock/hut wins over any nearby Hollow.
    if (this.breakTarget) {
      const breakable = this.breakTarget;
      const reach = Math.hypot(this.playerPos.x - breakable.x, this.playerPos.z - breakable.z);
      if (reach <= cls.basicRange + breakable.radius) {
        this.attackBreakable(breakable, cls, rawDamage);
        return true;
      }
      this.showPlayerStatus('Out of range');
      return false;
    }
    let target = this.selectedEnemy;
    if (!target?.alive) {
      target = this.enemies.nearest(this.playerPos, cls.basicRange);
      if (!target) return false;
      this.selectEnemy(target);
    }
    const distance = distanceXZ(this.playerPos, target.pos);
    if (distance > cls.basicRange) {
      this.showPlayerStatus('Out of range');
      return false;
    }
    const facing = Math.atan2(target.pos.x - this.playerPos.x, target.pos.z - this.playerPos.z);
    this.playerFacing = facing;
    this.combatTimer = 5;
    this.pilgrim.startCooldown('bolt', cls.basicCooldown);
    this.ui.pulseSpell('bolt');
    this.events.emit('cast', {
      id: 'basic',
      source: 'player',
      point: target.pos.clone(),
    });

    const aimed = target.pos.clone();
    aimed.y += target.model.height * 0.55;
    if (cls.basicKind === 'cleave') {
      this.swingBlade(cls, rawDamage, facing, distance, target.pos.y + target.model.height * 0.5, aimed);
      return true;
    }

    const family = this.pilgrim.family;
    this.castKind = 'bolt';
    this.castTimer = 0.4;
    const spec = this.performAbility('basic', () => {
      if (!this.pilgrim) return;
      const arrow = cls.basicKind === 'arrow';
      const from = arrow ? this.mage.arrowPoint(new THREE.Vector3()) : this.shotOrigin(spec);
      const to = new THREE.Vector3(
        target.pos.x,
        target.pos.y + target.model.height * (arrow ? 0.62 : 0.55),
        target.pos.z,
      );
      const flight = shotSeconds(cls.basicKind === 'arrow' ? 'arrow' : 'bolt', from.distanceTo(to));
      const shot = this.elements.launch('basic', from, to, flight, 0.25, 0, 'bolt');
      let loosed: number | undefined;
      if (arrow) {
        // It stops at the near side of the body, not in the middle of it.
        const into = _arrowEnd.subVectors(from, to).setLength(Math.min(target.radius * 0.7, from.distanceTo(to) * 0.5)).add(to);
        loosed = this.looseArrow(from, into, flight, shot);
      } else this.vfx.bolt(from, to, cls.basicColor, family === 'staff' ? 1 : 0.8, shot);
      this.audio.cast('bolt');
      const rolled = this.rollDamage(rawDamage, 0);
      this.strikeQueue.push({
        source: 'basic',
        shot,
        arrow: loosed,
        timer: flight,
        kind: 'single',
        center: to.clone(),
        radius: 0,
        baseDamage: rolled.damage,
        color: cls.basicColor,
        heavy: false,
        enemy: target,
        crit: rolled.crit,
      });
    }, aimed);
    this.lastSwing = attackName(spec);
    return true;
  }

  /** The melee basic: the swing (or the spear's thrust) strikes what is there along `facing`. */
  private swingBlade(cls: HeroClassDefinition, rawDamage: number, facing: number, distance: number, height: number, aimed: THREE.Vector3): void {
    const family = this.pilgrim!.family;
    this.castKind = 'bolt';
    this.castTimer = 0.34;
    const heavy = family === 'greataxe';
    const swung = this.performAbility('basic', () => {
      if (!this.pilgrim) return;
      // The swing covers the weapon's reach: the longsword's 2 m ahead, 2.8 m round.
      const reach = cls.basicRange / 4.8;
      if (swung.swing?.thrust) {
        this.thrust(facing, distance, cls, rawDamage, height);
        return;
      }
      this.vfx.meleeSlash(this.playerPos, facing, cls.basicColor, 4.2 * Math.min(reach, 1.2), slashRolls(swung));
      this.audio.impact(heavy);
      const forward = new THREE.Vector3(Math.sin(facing), 0, Math.cos(facing));
      const center = this.playerPos.clone().addScaledVector(forward, 2.0 * reach);
      center.y = this.world.heightAt(center.x, center.z) + 0.35;
      this.strikeQueue.push({
        source: 'basic',
        timer: 0.02,
        kind: 'area',
        center,
        radius: 2.8 * reach,
        baseDamage: rawDamage,
        color: cls.basicColor,
        heavy: false,
        weight: heavy ? 'heavy' : 'light',
        // Only the axe is let fall all the way to the ground.
        swing: { facing, reach: cls.basicRange * 0.72, down: heavy && Math.abs(swung.swing?.roll ?? 0) > 1.1 },
        // #102: a blade cuts and breaks what it meets; it doesn't dig holes.
        craterRadius: 0,
      });
    }, aimed);
    this.lastSwing = attackName(swung);
  }

  /** #69: an unmarked Hollow the attack key still aims at (the Sanctum's trapped). */
  protected freeAimSnap(): Enemy | null {
    return null;
  }

  /**
   * #69, #103: a basic attack at nothing marked: the way the hero faces, without
   * turning and whatever the cursor does. Nothing is selected: the swing or the
   * shot strikes whatever it really touches.
   */
  protected freeAttack(): boolean {
    const pilgrim = this.pilgrim;
    if (!pilgrim || this.mode !== 'playing' || this.ui.hasOpenPanel() || pilgrim.cooldowns.bolt > 0) return false;
    const cls = pilgrim.heroClass;
    const rawDamage = pilgrim.stats.basicBlow;
    const snap = this.crosshairOn ? null : this.freeAimSnap();
    const at: PathPoint = { x: 0, y: 0, z: 0 };
    if (this.crosshairOn && this.cursorPoint(at)) {
      // #305: the blade strikes towards the crosshair, a shot meets what is under it.
      this.playerFacing = aimFacing(this.playerPos, at, this.cameraYaw);
    } else if (snap) {
      this.shotAim(snap, at);
      this.playerFacing = Math.atan2(at.x - this.playerPos.x, at.z - this.playerPos.z);
    } else {
      at.x = this.playerPos.x + Math.sin(this.playerFacing) * cls.basicRange;
      at.z = this.playerPos.z + Math.cos(this.playerFacing) * cls.basicRange;
      // Chest height over the ground ahead, so a shot follows a slope.
      at.y = (this.airborne ? this.playerPos.y : this.world.heightAt(at.x, at.z)) + 1.2;
    }
    this.markFacingOff = true;
    pilgrim.startCooldown('bolt', cls.basicCooldown);
    this.ui.pulseSpell('bolt');
    const aimed = new THREE.Vector3(at.x, at.y, at.z);
    this.events.emit('cast', { id: 'basic', source: 'player', point: aimed.clone() });
    if (cls.basicKind === 'cleave') {
      this.swingBlade(cls, rawDamage, this.playerFacing, cls.basicRange * 0.6, this.playerPos.y + 1, aimed);
      return true;
    }
    this.castKind = 'bolt';
    this.castTimer = 0.4;
    const family = pilgrim.family;
    const spec = this.performAbility('basic', () => {
      if (this.pilgrim) this.looseShot(cls, rawDamage, cls.basicKind === 'arrow' ? this.mage.arrowPoint(new THREE.Vector3()) : this.shotOrigin(spec), aimed, family === 'staff' ? 1 : 0.8);
    }, aimed);
    this.lastSwing = attackName(spec);
    return true;
  }

  /** #69: a basic shot from `from` through `aim`, to the first Hollow, stone or ground on its way. */
  private looseShot(cls: HeroClassDefinition, rawDamage: number, from: THREE.Vector3, aim: THREE.Vector3, size: number): void {
    // Close to a wall the staff's head is already through it: the shot starts on this side.
    _swingFrom.set(this.playerPos.x, from.y, this.playerPos.z);
    const past = _swingFrom.distanceTo(from);
    if (past > 0.05 && this.world.physics.raycast(_swingFrom, _rayDir.subVectors(from, _swingFrom).divideScalar(past), past, LAYER.STATIC | LAYER.PROP | LAYER.MEMBER, _rayHit)) from.copy(_rayHit).addScaledVector(_rayDir, -0.15);
    const dir = _rayDir.subVectors(aim, from);
    if (dir.lengthSq() < 0.04) dir.set(Math.sin(this.playerFacing), 0, Math.cos(this.playerFacing));
    dir.normalize();
    const surface = this.world.physics.raycast(from, dir, cls.basicRange, LAYER.TERRAIN | LAYER.STATIC | LAYER.PROP | LAYER.MEMBER, _rayHit);
    let length = surface ? surface.distance : cls.basicRange;
    const met = firstAlongShot(this.enemies.all, from, dir, length);
    if (met) length = met.distance;
    const to = from.clone().addScaledVector(dir, length);
    const arrow = cls.basicKind === 'arrow';
    const flight = shotSeconds(arrow ? 'arrow' : 'bolt', length);
    const shot = this.elements.launch('basic', from, to, flight, 0.25, 0, 'bolt');
    let loosed: number | undefined;
    if (arrow) loosed = this.looseArrow(from, met ? _arrowEnd.copy(to).addScaledVector(dir, met.enemy.radius * 0.3 + 0.2) : to, flight, shot);
    else this.vfx.bolt(from, to, cls.basicColor, size, shot);
    this.audio.cast('bolt');
    const rolled = met ? this.rollDamage(rawDamage, 0) : { damage: rawDamage, crit: false };
    this.strikeQueue.push({
      source: 'basic',
      shot,
      arrow: loosed,
      ground: surface && !met ? this.arrowGround(surface.collider, to) : undefined,
      into: surface && !met ? this.matterOf(surface.collider, to) : undefined,
      timer: flight,
      kind: 'single',
      center: to,
      radius: 0,
      baseDamage: rolled.damage,
      color: cls.basicColor,
      heavy: false,
      enemy: met?.enemy,
      crit: rolled.crit,
      whiff: !met && !surface,
    });
  }

  /** #89: a spear's thrust strikes a narrow line whose rounded end, like the light it leaves, stops at its range. */
  private thrust(facing: number, distance: number, cls: HeroClassDefinition, damage: number, height: number): void {
    const forward = new THREE.Vector3(Math.sin(facing), 0, Math.cos(facing));
    const from = this.playerPos.clone();
    const to = from.clone().addScaledVector(forward, cls.basicRange - THRUST_HALF_WIDTH);
    const center = from.clone().addScaledVector(forward, distance);
    center.y = height;
    const point = this.mage.rig?.tip?.getWorldPosition(new THREE.Vector3()) ?? from.clone().setY(from.y + 1.2);
    this.vfx.meleeThrust(point, to.clone().setY(height), cls.basicColor);
    this.audio.impact(false);
    this.strikeQueue.push({
      source: 'basic',
      timer: 0.02,
      kind: 'area',
      center,
      radius: 1.1,
      swing: { facing, reach: cls.basicRange, down: false },
      line: { from, to, width: THRUST_HALF_WIDTH },
      baseDamage: damage,
      color: cls.basicColor,
      heavy: false,
      weight: 'light',
      // A point goes through; it doesn't dig.
      craterRadius: 0,
      spareCaster: true,
    });
  }

  /** An arrow's blow is read from the arrow: no flash over the whole screen. */
  private arrowLands = false;

  /** #109: an arrow leaves the string for `to`; returns its handle. */
  private looseArrow(from: THREE.Vector3, to: THREE.Vector3, seconds: number, shot: Shot | null): number {
    const dir = _loosed.subVectors(to, from).normalize();
    bowLoose(this.vfx.matter, from.x, from.y, from.z, dir.x, dir.y, dir.z, this.playerPos.y);
    const id = this.vfx.arrows.loose(from, to, seconds, shot);
    this.onLoosed(id, from, to, seconds);
    return id;
  }

  /** #218: a basic shot's arrow is on its way. */
  protected onLoosed(id: number, from: THREE.Vector3, to: THREE.Vector3, seconds: number): void {
    void id;
    void from;
    void to;
    void seconds;
  }

  /** #218: the first solid thing between the two, if any: `to` moves there. Null: nothing but air. */
  protected arrowMeets(from: THREE.Vector3, to: THREE.Vector3): ArrowGround | null {
    const dir = _rayDir.subVectors(to, from);
    const length = dir.length();
    if (length < 0.05) return null;
    const face = this.world.physics.raycast(from, dir.divideScalar(length), length + 0.15, LAYER.TERRAIN | LAYER.STATIC | LAYER.PROP | LAYER.MEMBER, _rayHit);
    if (!face) return null;
    to.copy(face.point);
    return this.arrowGround(face.collider, to);
  }

  /** What an arrow goes into there, for the look of it. */
  private arrowGround(collider: Rapier.Collider | null, at: THREE.Vector3): 'earth' | 'wood' | 'stone' {
    const layer = collider ? collider.collisionGroups() >>> 16 : 0;
    if (layer & LAYER.TERRAIN) return 'earth';
    // A slim upright cylinder is a trunk.
    if (layer & LAYER.MEMBER || (collider && collider.shapeType() === RAPIER.ShapeType.Cylinder && collider.radius() < 0.9)) return 'wood';
    return this.world.matterAt(at.x, at.z) === 'stone' ? 'stone' : 'wood';
  }

  /** #153: what a wall, a trunk, a raised block or the ground at a point is, for the ear. */
  private matterOf(collider: Rapier.Collider | null, at: THREE.Vector3): Matter {
    const cover = this.elements.cover.near(at.x, at.z, 0.3);
    if (cover) return cover.kind === 'ice' ? 'ice' : 'stone';
    const ground = this.arrowGround(collider, at);
    return ground === 'earth' ? this.groundMatter(at.x, at.z, at.y) : ground;
  }

  /** The ground there, frozen over or not. */
  private groundMatter(x: number, z: number, y: number): Matter {
    return this.elements.surfaces.sample(x, z).ice > 0.35 ? 'ice' : this.world.groundMatter(x, z, y);
  }

  /** #153: what a basic swing runs into besides bodies; null is thin air. */
  private swingMeets(swing: NonNullable<PendingStrike['swing']>, point: THREE.Vector3): Matter | null {
    const from = _swingFrom.copy(this.playerPos);
    from.y += 1.1;
    let nearest = swing.reach;
    let collider: Rapier.Collider | null = null;
    for (const turn of SWING_RAYS) {
      _rayDir.set(Math.sin(swing.facing + turn), 0, Math.cos(swing.facing + turn));
      const hit = this.world.physics.raycast(from, _rayDir, nearest, LAYER.TERRAIN | LAYER.STATIC | LAYER.PROP | LAYER.MEMBER, _rayHit);
      if (!hit) continue;
      nearest = hit.distance;
      collider = hit.collider;
      point.copy(hit.point);
    }
    if (collider) {
      const matter = this.matterOf(collider, point);
      // Uphill the ground is only close; a cliff is really struck.
      if (matter === 'stone' || !(collider.collisionGroups() >>> 16 & LAYER.TERRAIN)) return matter;
    }
    const ahead = swing.reach * 0.6;
    point.set(from.x + Math.sin(swing.facing) * ahead, this.playerPos.y, from.z + Math.cos(swing.facing) * ahead);
    if (this.airborne) return null;
    // Wading, every swing goes through the water.
    if (this.world.groundMatter(this.playerPos.x, this.playerPos.z, this.playerPos.y) === 'water') return 'water';
    return swing.down ? this.groundMatter(point.x, point.z, this.playerPos.y) : null;
  }

  /** #86, #89: rune shots leave from the hand (or both) of that gesture; staff, wand and bow from their focus. */
  private shotOrigin(spec: ActionAnim): THREE.Vector3 {
    this.mage.root.updateMatrixWorld(true);
    const bones = this.mage.rig?.bones;
    const hand = spec.hand ? bones?.get(spec.hand === 'l' ? 'hand_l' : 'hand_r') : undefined;
    if (!hand) return this.mage.staffOrb.getWorldPosition(new THREE.Vector3());
    const at = hand.getWorldPosition(new THREE.Vector3());
    const other = spec.hand === 'both' ? bones?.get('hand_l') : undefined;
    if (other) at.lerp(other.getWorldPosition(new THREE.Vector3()), 0.5);
    // Just past the fingers, toward where the hero faces.
    at.x += Math.sin(this.playerFacing) * 0.18;
    at.z += Math.cos(this.playerFacing) * 0.18;
    return at;
  }

  /** A manual strike at an explicitly clicked tree, boulder or ruin. */
  protected attackBreakable(target: BreakableTarget, cls: HeroClassDefinition, rawDamage: number): void {
    if (!this.pilgrim) return;
    const facing = Math.atan2(target.x - this.playerPos.x, target.z - this.playerPos.z);
    this.playerFacing = facing;
    this.combatTimer = 5;
    this.pilgrim.startCooldown('bolt', cls.basicCooldown);
    this.ui.pulseSpell('bolt');
    const groundY = this.world.heightAt(target.x, target.z);
    this.castKind = 'bolt';
    this.castTimer = 0.4;
    if (cls.basicKind === 'cleave') {
      // #21: Sunblade's third straight swing at the same prop is a finisher that slices it.
      const streak = this.sunbladeStreak;
      if (Math.abs(streak.x - target.x) < 0.01 && Math.abs(streak.z - target.z) < 0.01) streak.n++;
      else {
        streak.x = target.x;
        streak.z = target.z;
        streak.n = 1;
      }
      const finisher = streak.n >= 3;
      if (finisher) streak.n = 0;
      const swung = this.performAbility('basic', () => {
        if (!this.pilgrim) return;
        if (finisher) {
          // #102: in the plane of the swing itself, along the way the hero faces.
          const sx = Math.sin(facing) * (target.radius + 1);
          const sz = Math.cos(facing) * (target.radius + 1);
          const roll = swung.swing?.roll ?? 0.3;
          this.world.slicePath(
            [
              { x: target.x - sx, z: target.z - sz },
              { x: target.x + sx, z: target.z + sz },
            ],
            0.2,
            this.playerPos,
            null,
            // Never quite level: the top has to slide off.
            { roll: Math.abs(roll) < 0.25 ? 0.25 * (roll < 0 ? -1 : 1) : roll, top: 6, rock: true },
          );
        }
        if (swung.swing?.thrust) {
          const from = this.playerPos.clone().setY(this.playerPos.y + 1.2);
          const to = new THREE.Vector3(target.x, groundY + target.height * 0.4, target.z);
          this.vfx.meleeThrust(from, to, cls.basicColor);
        } else this.vfx.meleeSlash(this.playerPos, facing, cls.basicColor, 4.2, slashRolls(swung));
        this.audio.impact(false);
        this.strikeQueue.push({
          source: 'basic',
          timer: 0.02,
          kind: 'area',
          center: new THREE.Vector3(target.x, groundY + target.height * 0.4, target.z),
          radius: 2.8,
          baseDamage: rawDamage,
          color: cls.basicColor,
          heavy: false,
          swing: { facing, reach: Math.hypot(target.x - this.playerPos.x, target.z - this.playerPos.z), down: false },
        });
      });
    } else {
      this.performAbility('basic', () => {
        if (!this.pilgrim) return;
        const arrow = cls.basicKind === 'arrow';
        const from = this.mage.arrowPoint(new THREE.Vector3());
        const to = new THREE.Vector3(target.x, groundY + target.height * 0.52, target.z);
        const flight = shotSeconds(arrow ? 'arrow' : 'bolt', from.distanceTo(to));
        const shot = this.elements.launch('basic', from, to, flight, 0.25, 0, 'bolt');
        let loosed: number | undefined;
        let ground: ArrowGround | undefined;
        let struck: Matter = this.world.matterAt(target.x, target.z);
        if (arrow) {
          // Low enough to go into the trunk, not the leaves; to its real face when a ray finds one.
          const into = _arrowEnd.copy(to).setY(Math.min(to.y, groundY + 1.7));
          const dir = _rayDir.subVectors(into, from);
          const length = dir.length();
          const face = this.world.physics.raycast(from, dir.normalize(), length, LAYER.STATIC | LAYER.PROP | LAYER.MEMBER, _rayHit);
          if (face) into.copy(face.point);
          else into.addScaledVector(dir, -Math.min(target.radius * 0.5, length * 0.5));
          ground = this.arrowGround(face?.collider ?? null, into);
          if (face) struck = this.matterOf(face.collider, into);
          loosed = this.looseArrow(from, into, flight, shot);
        } else this.vfx.bolt(from, to, cls.basicColor, 1, shot);
        this.audio.cast('bolt');
        const rolled = this.rollDamage(rawDamage);
        this.strikeQueue.push({
          source: 'basic',
          shot,
          arrow: loosed,
          ground,
          into: struck,
          timer: flight,
          kind: 'single',
          center: to,
          radius: 0,
          baseDamage: rolled.damage,
          color: cls.basicColor,
          heavy: false,
          crit: rolled.crit,
          scale: 0.56,
        });
      });
    }
    this.breakTarget = null;
  }

  protected updatePendingArts(dt: number): void {
    if (!this.pilgrim) return;
    for (const art of this.pendingArts) art.timer -= dt;
    const ready = this.pendingArts.filter((art) => art.timer <= 0);
    this.pendingArts = this.pendingArts.filter((art) => art.timer > 0);
    for (const art of ready) art.fire();
  }

  // ---- #96: travelling arts fly in 3D -------------------------------------------

  /** The committed path of the cast in progress (registry arts read it at release). */
  protected shotPath: ShotPath | null = null;
  /** Harness: the path the last travelling art flew. */
  protected lastShot: { spell: TravelSpell; path: ShotPath } | null = null;
  /** Where the cursor was when the art was cast; stands in for it while the pose releases. */
  protected frozenAim: PathPoint | null = null;
  private pathWorldStore: PathWorld | null = null;

  private get pathWorld(): PathWorld {
    return (this.pathWorldStore ??= {
      ground: (x, z) => this.world.heightAt(x, z),
      solid: (a, b, stop) => this.solidFraction(a, b, stop),
    });
  }

  /** Raised walls this near the hero don't end the path being built (0: all do). */
  private passNear = 0;

  private solidFraction(a: PathPoint, b: PathPoint, stop: PathStop): number {
    const from = _rayFrom.set(a.x, a.y, a.z);
    const dir = _rayDir.set(b.x - a.x, b.y - a.y, b.z - a.z);
    const length = dir.length();
    if (length < 1e-4) return 1;
    // #101: a rock torn out of a wall leaves over what is left of that wall.
    if (this.passNear > 0 && Math.hypot(a.x - this.playerPos.x, a.z - this.playerPos.z) < this.passNear) {
      const rock = this.world.physics.raycast(from, dir.divideScalar(length), length, LAYER.STATIC, _rayHit);
      return rock ? rock.distance / length : 1;
    }
    const mask = stop === 'solid' ? LAYER.STATIC | LAYER.PROP | LAYER.MEMBER : LAYER.STATIC;
    const hit = this.world.physics.raycast(from, dir.divideScalar(length), length, mask, _rayHit);
    let t = hit ? hit.distance / length : 1;
    // #77: raised walls stop every art that stops at rock.
    const wall = this.elements.cover.activeCount > 0 ? this.elements.cover.sweep(a.x, a.y, a.z, b.x, b.y, b.z, 0.1) : null;
    if (wall && wall.t < t) t = wall.t;
    return t;
  }

  /** The 3D point under the cursor (body, rock, prop or ground), or false when nothing is. */
  protected cursorPoint(out: PathPoint): boolean {
    const frozen = this.frozenAim;
    if (frozen) {
      out.x = frozen.x;
      out.y = frozen.y;
      out.z = frozen.z;
      return true;
    }
    const at = this.aimPoint;
    if (!at) return false;
    if (this.aimSurfaceOf === at) {
      out.x = this.aimSurface.x;
      out.y = this.aimSurface.y;
      out.z = this.aimSurface.z;
    } else {
      // Set by a caller (`__a.cast`, a click order): a ground point.
      out.x = at.x;
      out.y = this.world.heightAt(at.x, at.z);
      out.z = at.z;
    }
    return true;
  }

  /** Where an unaimed cast goes: the marked Hollow, the cursor, or ahead of the hero. */
  protected shotAim(enemy: Enemy | null, out: PathPoint = { x: 0, y: 0, z: 0 }): PathPoint {
    if (enemy?.alive) {
      out.x = enemy.pos.x;
      out.y = enemy.pos.y + enemy.model.height * 0.55;
      out.z = enemy.pos.z;
    } else if (!this.cursorPoint(out)) {
      out.x = this.playerPos.x + Math.sin(this.playerFacing) * 7;
      out.z = this.playerPos.z + Math.cos(this.playerFacing) * 7;
      out.y = this.world.heightAt(out.x, out.z);
    }
    return out;
  }

  /** The hand (or focus) a shot leaves from, turned to the aim. */
  protected pathOrigin(spell: TravelSpell, ratio: number, aim: PathPoint, out: PathPoint): PathPoint {
    void spell;
    void ratio;
    this.mage.root.updateMatrixWorld(true);
    this.mage.staffOrb.getWorldPosition(_hand);
    return releasePoint(this.playerPos.x, this.playerPos.z, _hand, this.mage.root.rotation.y, aim.x, aim.z, out);
  }

  /** Per-art rules on the aim point, before the path is built. */
  protected shapeAim(spell: TravelSpell, ratio: number, aim: PathPoint): void {
    void spell;
    void ratio;
    void aim;
  }

  /** The one path of a travelling art (`buildShotPath`), for the preview and the cast. */
  protected buildShot(spell: TravelSpell, ratio: number, aim: PathPoint, out: ShotPath = createShotPath(), reach?: number): ShotPath {
    const charged = (spell === 'zoltraak' && ratio >= CHARGE_THRESHOLD.zoltraak) || (spell === 'moonfang' && ratio >= CHARGE_THRESHOLD.moonfang);
    _aimAt.x = aim.x;
    _aimAt.y = aim.y;
    _aimAt.z = aim.z;
    this.shapeAim(spell, ratio, _aimAt);
    this.passNear = spell === 'boulder' && this.elements.blockWithin(STONE.boulder.reach) ? STONE.boulder.clear : 0;
    return buildShotPath(
      {
        spell,
        charged: charged || reach !== undefined,
        from: this.pathOrigin(spell, ratio, _aimAt, _origin),
        aim: _aimAt,
        heroY: this.playerPos.y,
        reach,
      },
      this.pathWorld,
      out,
    );
  }

  /** The Hollow whose bodies the path's capsule touches, with how far along it each is met. */
  protected pathEnemies(path: ShotPath, halfWidth: number): Array<{ enemy: Enemy; along: number }> {
    if (hitProbe.enabled) hitProbe.path(this.pathPoints(path, 9), halfWidth);
    const out: Array<{ enemy: Enemy; along: number }> = [];
    for (const enemy of this.enemies.all) {
      if (!enemy.alive) continue;
      const trim = Math.min(enemy.radius, enemy.model.height / 2);
      const along = pathHit(path, enemy.pos.x, enemy.pos.y + trim, enemy.pos.y + enemy.model.height - trim, enemy.pos.z, halfWidth + enemy.radius);
      if (along >= 0) out.push({ enemy, along });
      else enemy.fighter?.passes((x, y, z) => pathHit(path, x, y + trim, y + enemy.model.height - trim, z, halfWidth + enemy.radius) >= 0);
    }
    return out;
  }

  /** `count` points evenly spaced along the path. */
  protected pathPoints(path: ShotPath, count: number): THREE.Vector3[] {
    const out: THREE.Vector3[] = [];
    for (let i = 0; i < count; i++) {
      const p = pathPointAt(path, (path.length * i) / (count - 1), _pt);
      out.push(new THREE.Vector3(p.x, p.y, p.z));
    }
    return out;
  }

  /** The few points that describe the path, for effects. */
  protected pathLine(path: ShotPath): THREE.Vector3[] {
    return simplifyPath(path).map((i) => new THREE.Vector3(path.xyz[i * 3], path.xyz[i * 3 + 1], path.xyz[i * 3 + 2]));
  }

  /**
   * Where a shot scars the world: the stretch near the ground, or the spot where
   * it strikes something. Null for one that flies high and ends in the air.
   */
  protected pathScar(path: ShotPath, clearance = 3): { from: THREE.Vector3; to: THREE.Vector3; low: boolean } | null {
    let a: number;
    let b: number;
    let low = true;
    if (groundRun(path, (x, z) => this.world.heightAt(x, z), clearance, _run)) {
      a = _run.from;
      b = _run.to;
    } else if (path.end === 'surface') {
      a = Math.max(0, path.length - 1.5);
      b = path.length;
      low = false;
    } else return null;
    const p = pathPointAt(path, a, _pt);
    const from = new THREE.Vector3(p.x, p.y, p.z);
    const q = pathPointAt(path, b, _pt);
    return { from, to: new THREE.Vector3(q.x, q.y, q.z), low };
  }

  /** #77: walls and hostile skills on the line may stop the path; returns the damage share left. */
  protected beamThrough(art: string, path: ShotPath, radius: number, charge = 0): { from: THREE.Vector3; end: THREE.Vector3; carried: number } {
    const s = pathStart(path, _pt);
    const from = new THREE.Vector3(s.x, s.y, s.z);
    const e = pathEnd(path, _pt);
    const end = new THREE.Vector3(e.x, e.y, e.z);
    const full = from.distanceTo(end);
    const carried = this.elements.beam(art, from, end, radius, charge).strength;
    const kept = from.distanceTo(end);
    if (kept < full - 0.01) truncatePath(path, kept / full);
    return { from, end, carried };
  }

  protected updatePendingBeams(dt: number): void {
    for (const beam of this.pendingBeams) beam.timer -= dt;
    const ready = this.pendingBeams.filter((beam) => beam.timer <= 0);
    this.pendingBeams = this.pendingBeams.filter((beam) => beam.timer > 0);
    for (const beam of ready) {
      // #77: walls and hostile skills on the line stop it.
      const { from, end, carried } = this.beamThrough('beam', beam.path, 1.4);
      this.vfx.beam(from, end, 0xffd37d, this.pathLine(beam.path));
      for (const { enemy } of this.pathEnemies(beam.path, pathHalfWidth('beam', false, 0))) {
        const { damage, crit } = this.rollDamage(beam.damage * carried);
        this.applyHit(enemy, damage, crit, 'beam', 'heavy');
      }
      this.audio.cast('beam');
      this.audio.impact(true);
      // It burns the ground it runs over; it digs nothing and breaks nothing.
      const scar = this.pathScar(beam.path);
      if (scar?.low) {
        this.vfx.matter.ground.line('char', scar.from.x, scar.from.z, scar.to.x, scar.to.z, 1.1, 0.9);
        this.vfx.matter.ground.line('heat', scar.from.x, scar.from.z, scar.to.x, scar.to.z, 0.7, 0.8);
      }
      this.shake(0.32, 0.5);
      this.combatKick(4);
      this.impactFrame('magic', '#ffe0a8');
    }
  }

  protected updatePendingNovas(dt: number): void {
    if (!this.pilgrim) return;
    for (const nova of this.pendingNovas) nova.timer -= dt;
    const ready = this.pendingNovas.filter((nova) => nova.timer <= 0);
    this.pendingNovas = this.pendingNovas.filter((nova) => nova.timer > 0);
    for (const nova of ready) {
      const center = this.playerPos.clone();
      this.vfx.nova(_vecA.set(center.x, center.y + 0.18, center.z), 0x8ef3e2, nova.radius);
      this.elements.blast('nova', center, nova.radius);
      this.audio.cast('nova');
      this.audio.impact(false);
      this.shake(0.15, 0.3);
      this.combatKick(2);
      const targets = this.enemies.enemiesInRadius(center, nova.radius);
      this.enemies.passBy(center, nova.radius);
      if (targets.length === 0) this.events.emit('land', { source: 'nova', point: center.clone() });
      for (const enemy of targets) {
        const { damage, crit } = this.rollDamage(nova.damage);
        this.applyHit(enemy, damage, crit, 'nova', 'medium');
        enemy.slowFactor = 0.52;
        enemy.slowTimer = 3.2;
      }
      this.world.damageDestruction(center, nova.radius, nova.damage, {
        heavy: false,
        color: 0x8ef3e2,
        // #102: it freezes, it does not dig.
        craterRadius: 0,
      });
    }
  }

  protected updateStrikes(dt: number): void {
    this.vfx.arrows.fly(dt);
    for (const strike of this.strikeQueue) strike.timer -= dt;
    const ready = this.strikeQueue.filter((strike) => strike.timer <= 0);
    this.strikeQueue = this.strikeQueue.filter((strike) => strike.timer > 0);

    for (const strike of ready) {
      if (strike.shot) {
        // #77: met by a wall or another skill on the way.
        strike.baseDamage *= this.elements.at(strike.shot);
        if (strike.shot.dead) {
          // An orb still goes off where stone stopped it; a bolt is just gone.
          if (strike.kind === 'single' && strike.shot.stopped === 'wall') this.events.emit('meet', { matter: this.elements.cover.near(strike.shot.x, strike.shot.z, 1)?.kind === 'ice' ? 'ice' : (strike.into ?? 'stone'), point: new THREE.Vector3(strike.shot.x, strike.shot.y, strike.shot.z), under: false });
          if (strike.kind === 'single' || strike.shot.stopped !== 'wall') continue;
          strike.center.set(strike.shot.x, strike.shot.y, strike.shot.z);
          strike.baseDamage = strike.fullDamage ?? 0;
        }
      }
      if (strike.kind === 'single') {
        // A shot that ran out in the open air strikes nothing.
        const { arrow } = strike;
        if (strike.whiff) {
          if (arrow !== undefined) this.vfx.arrows.land(arrow, 'air');
          continue;
        }
        if (arrow === undefined) this.vfx.impact(strike.center, strike.color, strike.scale ?? 0.52);
        else if (strike.enemy?.alive) this.vfx.arrows.land(arrow, 'body', strike.enemy);
        // Whoever it was for is down: it flies on past.
        else this.vfx.arrows.land(arrow, strike.enemy ? 'air' : (strike.ground ?? 'earth'));
        let killed = false;
        if (strike.enemy?.alive) {
          this.arrowLands = arrow !== undefined;
          killed = this.applyHit(
            strike.enemy,
            strike.baseDamage,
            Boolean(strike.crit),
            strike.source ?? 'basic',
            strike.weight ?? (strike.heavy ? 'heavy' : strike.crit ? 'medium' : 'light'),
          );
          this.arrowLands = false;
        }
        this.world.damageDestruction(strike.center, 1.05, this.forceOf(strike), {
          heavy: Boolean(strike.crit),
          color: strike.color,
        });
        if (strike.into) this.events.emit('meet', { matter: strike.into, point: strike.center.clone(), under: false });
        this.audio.impact(Boolean(strike.crit));
        if (killed && !strike.frame) {
          this.shake(0.2, 0.3);
        }
        if (strike.frame) {
          this.shake(0.22, 0.3);
          this.combatKick(2.5);
        } else if (strike.crit) {
          this.shake(0.14, 0.24);
          this.combatKick(1.2);
        }
      } else {
        if (strike.nova) {
          this.vfx.nova(strike.center, strike.color, strike.radius * 1.08);
        }
        this.vfx.impact(strike.center, strike.color, Math.max(0.7, strike.radius * 0.5));
        let targets = strike.line
          ? this.enemies.enemiesAlongLine(strike.line.from, strike.line.to, strike.line.width)
          : this.enemies.enemiesInRadius(strike.center, strike.radius);
        // #96: a burst in the air doesn't reach the ground far below it.
        if (!strike.line) this.enemies.passBy(strike.center, strike.radius);
        if (strike.sphere) targets = targets.filter((e) => Math.hypot(e.pos.x - strike.center.x, Math.max(0, e.pos.y - strike.center.y, strike.center.y - e.pos.y - e.model.height), e.pos.z - strike.center.z) <= strike.radius + e.radius);
        if (strike.source) this.elements.blast(strike.source, strike.center, strike.radius, strike.charge);
        let killedAny = false;
        for (const enemy of targets) {
          const { damage, crit } = this.rollDamage(strike.baseDamage, strike.source === 'basic' ? 0 : undefined);
          if (this.applyHit(enemy, damage, crit, strike.source ?? 'strike', strike.weight ?? (strike.heavy ? 'heavy' : 'medium'))) {
            killedAny = true;
          }
        }
        this.world.damageDestruction(strike.center, strike.radius, this.forceOf(strike), {
          heavy: strike.heavy,
          color: strike.color,
          craterRadius:
            strike.craterRadius ?? Math.min(4, Math.max(1.7, strike.radius * 0.72)),
          craterDepth: strike.craterDepth ?? (strike.heavy ? 0.9 : 0.36),
          spare: strike.spareCaster ? this.footing() : undefined,
        });
        if (strike.source && strike.source !== 'basic' && targets.length === 0) this.events.emit('land', { source: strike.source, point: strike.center.clone() });
        if (strike.swing) {
          const point = new THREE.Vector3();
          const matter = this.swingMeets(strike.swing, point);
          if (matter) this.events.emit('meet', { matter, point, under: targets.length > 0 });
        }
        this.audio.impact(strike.heavy);
        this.shake(strike.heavy ? 0.4 : 0.14, strike.heavy ? 0.55 : 0.22);
        this.combatKick(strike.heavy ? 2.8 : 0.6);
      }
    }
  }

  /** What a blow does to props and houses: a basic one meets them with the weapon's full force. */
  private forceOf(strike: PendingStrike): number {
    if (strike.source !== 'basic' || !this.pilgrim) return strike.baseDamage;
    return this.pilgrim.stats.attackPower * this.pilgrim.heroClass.basicDamage * (strike.heavy ? DIVE_FORCE : 1);
  }

  protected critChance(): number {
    return this.pilgrim?.stats.critChance ?? 0;
  }

  protected rollDamage(base: number, spread?: number): { damage: number; crit: boolean } {
    if (!this.pilgrim) return { damage: base, crit: false };
    return rollDamageRoll(
      base,
      this.critChance(),
      this.pilgrim.stats.critMultiplier,
      rand,
      spread,
    );
  }

  /**
   * Apply one damage instance: record hit context, notify the enemy manager
   * and publish `hit` on the bus for feedback/audio/UI subscribers.
   */

  /** #214: what a heal gives back of its whole (`DuelBody`). */
  protected healShare(): number {
    return 1;
  }

  /** #230: who was last struck by what, and when: many blows in a row throw sparks and no new sliver. */
  private readonly struckLast = new WeakMap<Enemy, { source: string; at: number }>();

  /** #223: the sign at the point of contact, in the colour of what struck, lying the way the blow went. */
  protected markHit(hit: HitEvent, size: number): void {
    const element = this.elements.attack(hit.source)?.element ?? null;
    const own = element !== null && element !== 'aether';
    const color = MARK_COLOR[hit.source] ?? (own ? ELEMENT_COLOR[element] : (this.pilgrim?.heroClass.basicColor ?? ELEMENT_COLOR.aether));
    let last = this.struckLast.get(hit.target);
    const again = last !== undefined && last.source === hit.source && this.elapsed - last.at < MARK_AGAIN && hit.weight === 'light' && hit.source !== 'basic';
    if (!last) this.struckLast.set(hit.target, (last = { source: '', at: 0 }));
    last.source = hit.source;
    last.at = this.elapsed;
    // Several blows in one place: each a little beside the last.
    const n = this.vfx.marks.shown;
    _markAt.copy(hit.point);
    _markAt.y += Math.sin(n * 2.4) * 0.16;
    hitSpray(this.vfx.matter, _markAt.x, _markAt.y, _markAt.z, hit.dir.x, hit.dir.z, element, color, Math.min(2, size), again);
    if (again) return;
    const from = this.projectWorld(_markAt.x, _markAt.y, _markAt.z);
    const to = this.projectWorld(_markAt.x + hit.dir.x * 0.5, _markAt.y + hit.dir.y * 0.5, _markAt.z + hit.dir.z * 0.5);
    const across = from && to && Math.hypot(to.x - from.x, to.y - from.y) > 4 ? Math.atan2(from.y - to.y, to.x - from.x) : 0;
    this.vfx.marks.show(_markAt, color, size, across + Math.sin(n * 1.7) * 0.5, hit.crit);
  }

  protected applyHit(
    enemy: Enemy,
    amount: number,
    crit: boolean,
    source: string,
    weight: HitWeight,
  ): boolean {
    // Armour/guard (training dummies today) applies before the bus so damage
    // numbers and the DPS meter report what actually landed.
    amount = this.enemies.mitigate(enemy, amount * (this.pilgrim?.damageMultiplier(source) ?? 1), weight, crit);
    const { fighter } = enemy;
    // #77: statuses and reactions of the blow's element.
    if (!fighter) amount = this.elements.onHit(enemy, amount, source, weight);
    const dir = new THREE.Vector3(enemy.pos.x - this.playerPos.x, 0, enemy.pos.z - this.playerPos.z);
    if (dir.lengthSq() < 1e-6) {
      dir.set(Math.sin(this.playerFacing), 0, Math.cos(this.playerFacing));
    } else {
      dir.normalize();
    }
    const info: HitInfo = {
      dir,
      point: new THREE.Vector3(
        enemy.pos.x,
        enemy.pos.y + enemy.model.height * 0.55,
        enemy.pos.z,
      ),
      weight,
      source,
    };
    if (fighter) {
      // #82: a hero is struck: their guards first, then the element, then their health.
      enemy.lastHit = info;
      const attack = this.elements.attack(source);
      amount = fighter.struck({ amount, crit, source, weight, point: info.point, attack: attack && { ...attack }, land: (n) => this.elements.onHit(enemy, n, source, weight) });
      if (amount <= 0) return !fighter.alive;
      this.combatTimer = 6;
    }
    const killed = fighter ? !fighter.alive : this.enemies.damage(enemy, amount, crit, info);
    this.events.emit('hit', {
      target: enemy,
      amount: Math.max(1, Math.round(amount)),
      crit,
      dir: dir.clone(),
      point: info.point.clone(),
      weight,
      source,
      frameless: this.arrowLands,
    });
    this.debugHitCount += 1;
    this.debugHitLog.push({
      source,
      weight,
      amount: Math.max(1, Math.round(amount)),
      crit,
      dir: { x: dir.x, y: dir.y, z: dir.z },
      point: { x: info.point.x, y: info.point.y, z: info.point.z },
    });
    if (this.debugHitLog.length > 40) this.debugHitLog.shift();
    return killed;
  }

  /**
   * Run an ability action (#12): the pose plays now and `release` fires the
   * gameplay (VFX, sound, damage) on the animation's release marker. Skipped
   * if the run ended or the pilgrim fell in the meantime.
   */
  protected performAbility(id: ActionId, release: () => void, at?: THREE.Vector3): ActionAnim {
    // The aim is the one of the press, wherever the cursor goes during the windup.
    const cursor: PathPoint = { x: 0, y: 0, z: 0 };
    const aimed = this.cursorPoint(cursor);
    return this.mage.perform(id, {
      release: () => {
        if (!this.pilgrim || this.pilgrim.dead || this.mode !== 'playing') return;
        this.frozenAim = aimed ? cursor : null;
        try {
          release();
        } finally {
          this.frozenAim = null;
        }
      },
    }, at);
  }

  protected castFromUI(spell: SpellId): void {
    if (spell === 'bolt') {
      this.tryBasicAttack();
      return;
    }
    this.castSpell(spell);
  }

  /** A conjured circle at the staff head that snaps shut as the spell leaves. */
  protected spellFlourish(color: number, scale = 1): void {
    if (!this.mage) return;
    this.mage.root.updateMatrixWorld(true);
    const at = this.mage.staffOrb.getWorldPosition(new THREE.Vector3());
    const view = new THREE.Vector3().subVectors(this.camera.position, at);
    this.vfx.sigil(at, view, color, scale);
    this.vfx.streakBurst(at, color, scale * 0.45, 3);
  }

  private readonly abilityRuntime: AbilityRuntime = {
    castStarfall: (target) => this.castStarfall(target),
    castNova: () => this.castNova(),
    castBeam: (target) => this.castBeam(target),
    castMend: () => this.castMend(),
    castStep: (target) => this.castStep(target),
    castHollowPurple: (target) => this.castHollowPurple(target),
    enterTidalBreathing: () => this.enterTidalBreathing(),
    castBastion: (target) => this.castBastion(target),
    castUpheaval: (target) => this.castUpheaval(target),
    castBoulder: (target) => this.castBoulder(target),
    castTempest: (id, target) => this.castTempest(id, target),
    castRiptide: (target) => this.castRiptide(target),
    castWaterPrison: (target) => this.castWaterPrison(target),
    castRainfall: (target) => this.castRainfall(target),
    castIceSpears: (target) => this.castIceSpears(target),
    castFrostbreak: (target) => this.castFrostbreak(target),
    castGlacier: (target) => this.castGlacier(target),
    castTide: (index, target) => this.castTide(index, target),
    castBarrage: (target) => this.castBarrage(target),
    castSkyfall: (target) => this.castSkyfall(target),
    castConvergence: (target) => this.castConvergence(target),
  };

  /** #120: what the weapon in hand does to a spell. */
  protected get style(): CastingStyle {
    return castingStyle(this.mage.casting);
  }

  /** Focus a skill costs now. */
  protected costOf(spell: SpellId): number {
    const cost = SPELLS[spell].cost;
    return this.pilgrim?.castCost(spell, cost) ?? cost;
  }

  // ---- a cast that is cut short (#258) ----------------------------------------------

  /** The last skill that was paid for, until it goes off. */
  private underway: { spell: SpellId; focus: number; at: number } | null = null;

  /** Has it not gone off yet? */
  protected stillBegins(spell: SpellId): boolean {
    void spell;
    const { id, phase } = this.mage.action;
    return id !== null && id !== 'basic' && phase === 'windup';
  }

  /** Per frame: once it is off, nothing brings it back. */
  protected watchCast(): void {
    if (this.underway && this.elapsed > this.underway.at && !this.stillBegins(this.underway.spell)) this.underway = null;
  }

  /** Whoever is struck out of a cast before it goes off gets its Focus back and most of its cooldown: an interruption costs time, not the skill. */
  protected override loseCast(drop: () => void): void {
    const lost = this.underway && this.stillBegins(this.underway.spell) ? this.underway : null;
    this.underway = null;
    drop();
    const { pilgrim } = this;
    if (!lost || !pilgrim || !pilgrim.giveBack(lost.spell, INTERRUPTED.share, INTERRUPTED.least)) return;
    pilgrim.mana = Math.min(pilgrim.stats.maxMana, pilgrim.mana + lost.focus);
  }

  protected castSpell(spell: Exclude<SpellId, 'bolt'>): void {
    if (!this.pilgrim || this.mode !== 'playing' || this.ui.hasOpenPanel()) return;
    const meta = SPELLS[spell];
    if (!this.pilgrim.abilityUnlocked(spell)) {
      this.audio.ui();
      this.ui.showTutorial(this.lockMessage(spell), 4200);
      return;
    }
    if (this.cleave.armed && spell !== 'cleave') this.cancelCleave();
    if (this.chargeState.active) this.cancelCharge();
    if (spell === 'cleave') {
      this.beginCleave();
      return;
    }
    if (isChargeSpell(spell)) {
      // Quick cast / hotbar tap: the tap version (above Solar Cannon's 0.8 s minimum).
      this.executeChargedSpell(spell, 0.42);
      return;
    }
    if (this.pilgrim.cooldowns[spell] > 0) {
      this.audio.ui();
      return;
    }
    const cost = this.costOf(spell);
    if (this.pilgrim.mana < cost) {
      this.audio.ui();
      this.showPlayerStatus('NOT ENOUGH FOCUS');
      return;
    }

    const targetPos = this.getAimTarget(spell);
    const focus = this.pilgrim.mana;
    if (!this.pilgrim.spendMana(cost)) return;
    this.events.emit('cast', { id: spell, source: 'player', point: targetPos.clone() });

    if (isRegistryAbility(spell)) {
      this.castKind = spell === 'mend' ? 'heal' : 'bolt';
      this.castTimer = 0.5;
      const aimed = this.skillShotPoint !== null;
      // #77: a drawn wall line is read when the pose releases.
      const wall = this.wallLine;
      const path = this.skillShotPath;
      this.performAbility(ABILITIES[spell].anim ?? (spell as ActionId), () => {
        this.castAimed = aimed;
        this.wallLine = wall;
        this.shotPath = path;
        ABILITIES[spell].cast(this.abilityRuntime, targetPos);
        this.shotPath = null;
        this.castAimed = false;
        this.wallLine = null;
      });
    }

    // Aimed at the hero's own feet there is no way to turn.
    if (spell !== 'step' && spell !== 'mend' && spell !== 'nova' && distanceXZ(targetPos, this.playerPos) > 0.3) {
      this.playerFacing = Math.atan2(
        targetPos.x - this.playerPos.x,
        targetPos.z - this.playerPos.z,
      );
    }
    this.pilgrim.startCooldown(spell, meta.cooldown);
    this.underway = { spell, focus: focus - this.pilgrim.mana, at: this.elapsed };
    this.combatTimer = 6;
    this.ui.pulseSpell(spell);
    this.fireHint('spell', `Magic answers intention. ${this.keysOf('skill1', 'skill2', 'skill3', 'skill4', 'skill5')} hold your skills, ${this.keyOf('skill7')} your guard, ${this.keysOf('buff1', 'buff2', 'buff3')} your buffs.`, 3800);
  }

  protected getAimTarget(spell: Exclude<SpellId, 'bolt'>, maxRange = 22): THREE.Vector3 {
    if (this.skillShotPoint) {
      // Skill shot (#31): the preview already clamped the point to the art's reach.
      const point = this.skillShotPoint.clone();
      point.y = this.world.heightAt(point.x, point.z);
      return point;
    }
    const fallback = new THREE.Vector3(
      this.playerPos.x + Math.sin(this.playerFacing) * 7,
      this.playerPos.y,
      this.playerPos.z + Math.cos(this.playerFacing) * 7,
    );
    const marked = this.uncursored();
    if (marked && (spell === 'starfall' || spell === 'beam')) return marked.pos.clone();
    if (this.aimPoint) {
      const point = this.aimPoint.clone();
      const dist = distanceXZ(this.playerPos, point);
      // #96: the range is the true 3D distance.
      const reach = flatRange(maxRange * this.style.reach, this.playerPos.y - this.world.heightAt(point.x, point.z));
      if (dist > reach) {
        point.x = this.playerPos.x + ((point.x - this.playerPos.x) / dist) * reach;
        point.z = this.playerPos.z + ((point.z - this.playerPos.z) / dist) * reach;
      }
      point.y = this.world.heightAt(point.x, point.z);
      return point;
    }
    return fallback;
  }

  /** #101: filled by `StoneArts`. */
  protected castUpheaval(target: THREE.Vector3): void {
    void target;
  }

  protected castBoulder(target: THREE.Vector3): void {
    void target;
  }

  /** #101: filled by `TempestArts`. */
  protected castTempest(id: TempestId, target: THREE.Vector3): void {
    void id;
    void target;
  }

  /** #101: filled by `WaterArts`. */
  protected castRiptide(target: THREE.Vector3): void {
    void target;
  }

  protected castWaterPrison(target: THREE.Vector3): void {
    void target;
  }

  protected castRainfall(target: THREE.Vector3): void {
    void target;
  }

  protected castFrostbreak(target: THREE.Vector3): void {
    void target;
  }

  protected castIceSpears(target: THREE.Vector3): void {
    void target;
  }

  protected castGlacier(target: THREE.Vector3): void {
    void target;
  }

  protected castStarfall(target: THREE.Vector3): void {
    if (!this.pilgrim) return;
    const radius = 4.1 * this.style.area;
    const base = this.pilgrim.stats.spellPower * 2.05;
    this.spellFlourish(0xffcf7d, 1.15);
    this.vfx.targetRune(
      _vecA.set(target.x, this.world.heightAt(target.x, target.z) + 0.06, target.z),
      0xffcf7d,
      radius,
      0.62,
    );
    this.vfx.meteor(target, radius, 0xffcf7d);
    this.audio.cast('nova');
    this.castKind = 'nova';
    this.castTimer = 0.55;
    this.strikeQueue.push({
      source: 'starfall',
      timer: 0.6,
      kind: 'area',
      center: target.clone(),
      radius,
      baseDamage: base,
      color: 0xffcf7d,
      heavy: true,
      frame: 'heavy',
    });
    this.shake(0.2, 0.3);
    this.combatKick(2.6);
  }

  protected castNova(): void {
    if (!this.pilgrim) return;
    const radius = 6.1 * this.pilgrim.stats.novaScale * this.style.area;
    const damage = this.pilgrim.stats.spellPower * 1.35 * this.pilgrim.stats.novaScale;
    this.spellFlourish(0x8ef3e2, 1.25);
    this.castKind = 'nova';
    this.castTimer = 0.55;
    this.pendingNovas.push({ timer: 0.1, radius, damage });
  }

  protected castBeam(target: THREE.Vector3): void {
    if (!this.pilgrim) return;
    let path = this.shotPath;
    if (!path) {
      const enemy = this.castAimed ? null : this.uncursored();
      path = this.buildShot('beam', 0, enemy || this.aimPoint ? this.shotAim(enemy) : target);
    }
    this.lastShot = { spell: 'beam', path };
    this.spellFlourish(0xffd37d, 1.25);
    this.audio.cast('beam');
    this.castKind = 'beam';
    this.castTimer = 0.6;
    this.pendingBeams.push({
      timer: 0.06,
      path,
      damage: this.pilgrim.stats.spellPower * 3.15,
    });
  }

  protected castMend(): void {
    if (!this.pilgrim) return;
    const amount = this.pilgrim.stats.maxHp * 0.35 * this.pilgrim.damageMultiplier('mend');
    const healed = this.pilgrim.heal(amount * this.healShare());
    this.spellFlourish(0xa9f5c8, 1);
    this.vfx.heal(this.playerPos.clone());
    this.audio.cast('heal');
    this.castKind = 'heal';
    this.castTimer = 0.5;
    if (healed > 0) {
      this.showPlayerHeal(healed);
    }
    this.ui.updateVitals(this.pilgrim, this.inCombat);
  }

  protected beginCharge(spell: ChargeSpell): void {
    if (!this.pilgrim || this.mode !== 'playing' || this.ui.hasOpenPanel() || this.pilgrim.dead) {
      return;
    }
    if (this.chargeState.active || this.cleave.armed) {
      this.audio.ui();
      return;
    }
    const meta = SPELLS[spell];
    if (!this.pilgrim.abilityUnlocked(spell)) {
      this.audio.ui();
      this.ui.showTutorial(this.lockMessage(spell), 4200);
      return;
    }
    if (this.pilgrim.cooldowns[spell] > 0) {
      this.audio.ui();
      return;
    }
    if (this.pilgrim.mana < meta.cost) {
      this.audio.ui();
      this.showPlayerStatus('NOT ENOUGH FOCUS');
      return;
    }
    this.cancelCleave();
    this.chargeState.begin(spell);
    this.audio.chargeStart(spell);
    this.mage.setCharge(spell, 0);
    this.castKind = spell === 'rasengan' ? 'bolt' : 'beam';
    this.castTimer = 0.42;
    this.audio.ui();
    if (spell === 'rasengan') {
      this.fireHint('charge-rasengan', `${this.artKeyOf('rasengan')}, then hold the click to gather the Rasengan. Release to hurl the spiral.`, 4800);
    } else if (spell === 'zoltraak') {
      this.fireHint('charge-zoltraak', `${this.artKeyOf('zoltraak')}, then click: three of them, and each comes back by itself. Hold past the mark to charge a sniper shot.`, 5000);
    } else if (spell === 'thunder') {
      this.fireHint('charge-thunder', `${this.artKeyOf('thunder')}, then click to chain thunder. Hold to call Honoikazuchi no Kami.`, 5000);
    }
  }

  /** Draws the held orb and feeds the charge meter. */
  protected updateChargeVisual(dt: number): void {
    if (!this.chargeState.active) return;
    if (!this.pilgrim || this.pilgrim.dead || this.mode !== 'playing' || this.ui.hasOpenPanel()) {
      this.cancelCharge();
      return;
    }
    const spell = this.chargeState.spell;
    if (!spell) return;
    const ratio = this.chargeState.update(dt);
    this.mage.setCharge(spell, ratio);
    this.audio.chargeLevel(ratio);
    this.mage.root.updateMatrixWorld(true);
    const at = this.mage.staffOrb.getWorldPosition(_vecA);
    const radius =
      spell === 'rasengan'
        ? 0.28 + ratio * 1.5
        : spell === 'dawnbringer'
          ? 0.5 + ratio * 5.5
          : spell === 'cannon'
            ? 0.25 + ratio * 0.95
            : spell === 'gravity'
              ? 0.3 + ratio * 0.7
              : 0.16 + ratio * 0.3;
    // The sun hangs over the raised hands, where it will fly from.
    if (spell === 'dawnbringer') at.set(this.playerPos.x, this.playerPos.y + 2.6 + radius, this.playerPos.z);
    // Zoltraak gathers in its circle, not in an orb.
    if (spell === 'zoltraak') this.holdCircle(ratio);
    else this.vfx.setChargeOrb(spell, at, radius, ratio);

    let label = 'Rasengan';
    let hint = 'Hold to gather · release to hurl';
    if (spell === 'zoltraak') {
      const sniper = ratio >= 0.55;
      label = sniper ? 'Long-Range Zoltraak' : 'Zoltraak';
      hint = sniper ? 'Sniper · release to fire' : 'Hold to charge · release to pierce';
    } else if (spell === 'thunder') {
      const storm = ratio >= 0.62;
      label = storm ? 'Honoikazuchi no Kami' : 'Thunderclap';
      hint = storm ? 'The dragon answers · release the sky' : 'Hold to call the storm · tap to chain';
    } else if (spell === 'moonfang') {
      const fang = ratio >= CHARGE_THRESHOLD.moonfang;
      label = fang ? 'Moonfang · Giant Crescent' : 'Moonfang Crescent';
      hint = fang ? 'The moon is drawn · release to split the world' : 'Hold to grow the crescent · release to draw';
    } else if (spell === 'cannon') {
      const ready = ratio >= CHARGE_THRESHOLD.cannon;
      label = ratio >= 0.98 ? 'Solar Cannon · Noon' : 'Solar Cannon';
      hint = ready ? 'Release to pour the sun · steer with the cursor' : 'Gathering the sun…';
    } else if (spell === 'dawnbringer') {
      label = 'Dawnbringer Sphere';
      hint = ratio >= 0.98 ? 'Every last light · release' : 'The valley gives its light';
    } else if (spell === 'gravity') {
      const collapse = ratio >= CHARGE_THRESHOLD.gravity;
      label = collapse ? 'Twin Gravity · Collapse' : 'Twin Gravity · Repel';
      hint = collapse ? 'Everything falls inward · release to hurl the sphere' : 'Tap to repel · hold to collapse';
    }
    this.ui.setCharge({ kind: spell, label, hint, ratio });
  }

  protected releaseCharge(): void {
    // Read the ratio before consuming so the cast sees the held time.
    if (!this.chargeState.active || !this.chargeState.spell) return;
    const spell = this.chargeState.spell;
    const ratio = this.chargeState.ratio;
    this.chargeState.reset();
    this.audio.chargeStop(true);
    this.lastChargeRatio = ratio;
    this.vfx.setChargeOrb(spell, null, 0, 0);
    if (!this.executeChargedSpell(spell, ratio)) {
      this.ui.setCharge(null);
      return;
    }
    this.ui.setCharge(null);
  }

  protected cancelCharge(): void {
    this.audio.chargeStop(false);
    const spell = this.chargeState.cancel();
    this.mage.setCharge(null);
    if (!spell) return;
    this.vfx.setChargeOrb(spell, null, 0, 0);
    this.vfx.circle.cancel();
    this.ui.setCharge(null);
  }

  /** Zoltraak's circle, held open where the shot will leave, turned the way it will go. */
  private holdCircle(ratio: number): void {
    const aim = this.shotAim(null, _aimAt);
    const from = this.pathOrigin('zoltraak', ratio, aim, _origin);
    _circleDir.set(aim.x - from.x, aim.y + 1.05 - from.y, aim.z - from.z);
    if (_circleDir.lengthSq() < 0.04) _circleDir.set(Math.sin(this.playerFacing), 0, Math.cos(this.playerFacing));
    _circleDir.normalize();
    this.vfx.circle.hold(_circleAt.set(from.x, from.y, from.z).addScaledVector(_circleDir, CIRCLE_AHEAD), _circleDir, ratio, CHARGE_THRESHOLD.zoltraak);
  }

  protected executeChargedSpell(
    spell: ChargeSpell,
    ratio: number,
  ): boolean {
    if (!this.pilgrim || this.mode !== 'playing' || this.pilgrim.dead) return false;
    const meta = SPELLS[spell];
    if (!this.pilgrim.abilityUnlocked(spell)) {
      this.audio.ui();
      this.ui.showTutorial(this.lockMessage(spell), 4200);
      return false;
    }
    if (this.pilgrim.cooldowns[spell] > 0) {
      this.audio.ui();
      return false;
    }
    if (this.pilgrim.mana < meta.cost) {
      this.audio.ui();
      this.showPlayerStatus('NOT ENOUGH FOCUS');
      return false;
    }
    const focus = this.pilgrim.mana;
    if (!this.pilgrim.spendMana(meta.cost)) return false;
    // A skill shot (#31) fixes the aim at release time of the key, not of the pose.
    const aim = this.skillShotPoint ? this.skillShotPoint.clone() : null;
    this.events.emit('cast', {
      id: spell,
      source: 'player',
      point: aim ? aim.clone() : this.playerPos.clone(),
    });

    this.mage.setCharge(null);
    this.fireChargedArt(spell, ratio, aim);

    const extra = spell === 'thunder' && ratio >= 0.62 ? 1.6 : 0;
    this.pilgrim.startCooldown(spell, meta.cooldown + extra + ratio * (spell === 'rasengan' ? 1.2 : 0));
    this.underway = { spell, focus: focus - this.pilgrim.mana, at: this.elapsed };
    this.combatTimer = 6;
    this.ui.pulseSpell(spell);
    return true;
  }

  /** Pose + gameplay of a paid charged art (#25: `AnimeArts` adds its own). */
  protected fireChargedArt(spell: ChargeSpell, ratio: number, aim: THREE.Vector3 | null): void {
    const path = this.skillShotPath;
    if (spell === 'zoltraak') this.holdCircle(ratio);
    if (spell === 'zoltraak') this.performAbility(ratio >= 0.55 ? 'zoltraak_charged' : 'zoltraak', () => this.fireZoltraak(ratio, path));
    else if (spell === 'rasengan') this.performAbility('rasengan', () => this.fireRasengan(ratio, path));
    else if (spell === 'thunder') this.performAbility(ratio >= 0.62 ? 'thunder_charged' : 'thunder', () => this.fireThunder(ratio, aim));
  }

  /** Harness: the last Zoltraak's hit path. */
  protected lastZoltraakPath: Array<{ x: number; y: number; z: number }> = [];

  protected fireZoltraak(ratio: number, committed: ShotPath | null = null): void {
    if (!this.pilgrim) return;
    const charged = ratio >= 0.55;
    const selected = !committed && !charged ? this.uncursored() : null;
    const path = committed ?? this.buildShot('zoltraak', ratio, this.shotAim(selected));
    // #77: walls and hostile skills on the line stop it.
    const { from, end, carried } = this.beamThrough('zoltraak', path, charged ? 1 : 0.8, ratio);
    this.lastShot = { spell: 'zoltraak', path };
    const dir = new THREE.Vector3(end.x - from.x, 0, end.z - from.z);
    if (dir.lengthSq() < 1e-4) dir.set(Math.sin(this.playerFacing), 0, Math.cos(this.playerFacing));
    dir.normalize();
    this.playerFacing = Math.atan2(dir.x, dir.z);

    this.spellFlourish(ARCANE, charged ? 1.75 : 1.1);
    this.vfx.streakBurst(from, ARCANE, charged ? 1.5 : 0.8, charged ? 9 : 5);
    const beam = this.pathPoints(path, 24);
    this.vfx.arcaneLaser(beam, ARCANE, charged ? 0.62 : 0.4, charged);
    _circleDir.subVectors(beam[1], beam[0]).normalize();
    this.vfx.circle.fire(_circleAt.copy(beam[0]).addScaledVector(_circleDir, CIRCLE_AHEAD), _circleDir, charged);
    this.audio.cast('beam');
    this.audio.impact(charged);
    this.castKind = 'beam';
    this.castTimer = charged ? 0.85 : 0.55;

    const damage = this.pilgrim.stats.spellPower * (charged ? 4.4 : 1.5) * carried;
    // The hit test measures to the path the beam draws (#62, #96).
    this.lastZoltraakPath = this.pathPoints(path, 15).map((p) => ({ x: p.x, y: p.y, z: p.z }));
    for (const { enemy } of this.pathEnemies(path, pathHalfWidth('zoltraak', charged, ratio))) {
      const rolled = this.rollDamage(damage);
      this.applyHit(enemy, rolled.damage, rolled.crit, 'zoltraak', charged ? 'heavy' : 'medium');
      enemy.slowFactor = Math.min(enemy.slowFactor, 0.78);
      enemy.slowTimer = Math.max(enemy.slowTimer, 0.8);
    }
    const scar = this.pathScar(path);
    if (scar) {
      this.world.damageDestructionLine(scar.from, scar.to, charged ? 1.0 : 1.5, damage, {
        heavy: charged,
        color: ARCANE,
        craterRadius: charged && scar.low ? 1.8 : 0,
        craterDepth: 0.48,
        spare: this.footing(),
        pushX: dir.x * 0.12,
        pushZ: dir.z * 0.12,
      });
    }
    // #102: a beam leaves a round hole, not a cut.
    if (charged) this.world.boreFlight(this.pathPoints(path, 9), 0.95, this.footing());
    this.shake(charged ? 0.5 : 0.2, charged ? 0.6 : 0.3);
    this.combatKick(charged ? 5.2 : 2.0);
    if (charged) {
      this.fireHint('zoltraak-sniper', 'The long Zoltraak. It simply arrives.', 4600);
    }
  }

  protected fireRasengan(ratio: number, committed: ShotPath | null = null): void {
    if (!this.pilgrim) return;
    const charged = ratio >= 0.55;
    const enemy = committed ? null : this.uncursored();
    // #62: an aimed throw flies the drawn arc.
    const path = committed ?? this.buildShot('rasengan', ratio, this.shotAim(enemy));
    this.lastShot = { spell: 'rasengan', path };
    const s = pathStart(path, _pt);
    const from = new THREE.Vector3(s.x, s.y, s.z);
    const e = pathEnd(path, _pt);
    const target = new THREE.Vector3(e.x, e.y, e.z);
    this.playerFacing = Math.atan2(target.x - this.playerPos.x, target.z - this.playerPos.z);
    const radius = 0.62 + ratio * 1.95;
    const blast = 3.1 + ratio * 4.1;
    const damage = this.pilgrim.stats.spellPower * (2.15 + ratio * 4.55);
    const grounded = target.y - this.world.heightAt(target.x, target.z) < 2.5;

    this.spellFlourish(AZURE, 1.0 + ratio * 0.8);
    this.vfx.rasenganOrb(from, target, radius, charged);
    this.audio.cast('bolt');
    this.audio.impact(charged);
    this.castKind = 'bolt';
    this.castTimer = 0.48;
    this.strikeQueue.push({
      source: 'rasengan',
      shot: this.elements.launch('rasengan', from, target, 0.34, Math.min(1.4, radius), ratio),
      charge: ratio,
      fullDamage: damage,
      timer: 0.34,
      kind: 'area',
      center: target.clone(),
      radius: blast,
      sphere: true,
      baseDamage: damage,
      color: AZURE,
      heavy: true,
      frame: charged ? 'critical' : 'magic',
      nova: charged,
      // A full charge is a cataclysm (#18): up to a 14 m, 6 m deep bowl.
      craterRadius: grounded ? 2.4 + Math.pow(ratio, 1.5) * 11.6 : 0,
      craterDepth: 0.62 + ratio * ratio * 5.38,
      spareCaster: true,
    });
    this.shake(0.24 + ratio * 0.3, 0.35 + ratio * 0.35);
    this.combatKick(2.2 + ratio * 4.2);
  }

  protected fireThunder(ratio: number, aimed: THREE.Vector3 | null = null): void {
    if (!this.pilgrim) return;
    const charged = ratio >= 0.62;
    const aim = aimed ? aimed.clone() : this.getAimTarget('thunder', 28);
    this.castKind = 'beam';
    this.castTimer = charged ? 0.95 : 0.52;

    if (!charged) {
      // Aimed (#31): the chain starts at the Hollow nearest the preview circle (r 4).
      const first = aimed
        ? this.enemies.nearest(aim, AIM_SHAPES.thunder.shape.kind === 'circle' ? AIM_SHAPES.thunder.shape.radius : 4)
        : (this.uncursored() ?? this.enemies.nearest(aim, this.aimPoint ? 4 : 26));
      const points: THREE.Vector3[] = [];
      this.mage.root.updateMatrixWorld(true);
      points.push(this.mage.staffOrb.getWorldPosition(new THREE.Vector3()));
      if (!first) {
        const ground = this.world.heightAt(aim.x, aim.z);
        const strike = new THREE.Vector3(aim.x, ground + 0.15, aim.z);
        this.vfx.lightning(new THREE.Vector3(aim.x, ground + 18, aim.z), strike, STORM, 1.2);
        this.elements.blast('thunder', strike, 2.1);
        this.events.emit('land', { source: 'thunder', point: strike.clone() });
        this.audio.cast('bolt');
        this.audio.impact(false);
        this.world.damageDestruction(aim, 2.1, this.pilgrim.stats.spellPower * 1.8, {
          heavy: false,
          color: STORM,
          craterRadius: 1.3,
          craterDepth: 0.25,
        });
        this.shake(0.16, 0.26);
        return;
      }
      const hit = new Set<Enemy>();
      let current: Enemy | null = first;
      while (current && hit.size < 5) {
        hit.add(current);
        points.push(
          new THREE.Vector3(
            current.pos.x,
            current.pos.y + current.model.height * 0.55,
            current.pos.z,
          ),
        );
        let next: Enemy | null = null;
        let best = 7.2;
        for (const other of this.enemies.all) {
          if (!other.alive || hit.has(other)) continue;
          const distance = distanceXZ(current.pos, other.pos);
          if (distance < best) {
            best = distance;
            next = other;
          }
        }
        current = next;
      }
      this.vfx.chainLightning(points, STORM, 1.15);
      this.audio.cast('bolt');
      this.audio.impact(false);
      const base = this.pilgrim.stats.spellPower * 2.25;
      let step = 0;
      for (const enemy of hit) {
        const rolled = this.rollDamage(base * (1 - step * 0.13));
        this.applyHit(enemy, rolled.damage, rolled.crit, 'thunder', 'medium');
        enemy.slowFactor = Math.min(enemy.slowFactor, 0.62);
        enemy.slowTimer = Math.max(enemy.slowTimer, 1.5);
        step += 1;
      }
      for (let i = 1; i < points.length; i++) {
        this.world.damageDestructionLine(points[i - 1], points[i], 0.8, base * 0.5, {
          heavy: false,
          color: STORM,
        });
      }
      this.playerFacing = Math.atan2(first.pos.x - this.playerPos.x, first.pos.z - this.playerPos.z);
      this.shake(0.28, 0.36);
      this.combatKick(2.4);
      return;
    }

    const enemy = aimed ? null : this.uncursored();
    const target = enemy
      ? new THREE.Vector3(enemy.pos.x, enemy.pos.y, enemy.pos.z)
      : new THREE.Vector3(aim.x, this.world.heightAt(aim.x, aim.z), aim.z);
    const sky = new THREE.Vector3(target.x, target.y + 19, target.z);
    this.playerFacing = Math.atan2(target.x - this.playerPos.x, target.z - this.playerPos.z);
    this.spellFlourish(STORM, 1.5);
    this.vfx.lightning(sky, target, STORM, 2.1);
    for (let i = 0; i < 2; i++) {
      const side = (i === 0 ? -1 : 1) * (2.5 + Math.random() * 2.4);
      const branchTarget = new THREE.Vector3(
        target.x + side,
        this.world.heightAt(target.x + side, target.z + (Math.random() - 0.5) * 3),
        target.z + (Math.random() - 0.5) * 3,
      );
      this.vfx.lightning(
        new THREE.Vector3(branchTarget.x, target.y + 16, branchTarget.z),
        branchTarget,
        STORM,
        1.1,
      );
    }
    this.audio.cast('beam');
    this.audio.impact(true);
    this.strikeQueue.push({
      source: 'thunder',
      charge: ratio,
      timer: 0.24,
      kind: 'area',
      center: target.clone(),
      radius: 5.4,
      baseDamage: this.pilgrim.stats.spellPower * 5.9,
      color: STORM,
      heavy: true,
      frame: 'critical',
      craterRadius: 3.6,
      craterDepth: 1.02,
    });
    this.shake(0.66, 0.72);
    this.combatKick(7.2);
    this.impactFrame('critical', '#bfe9ff');
    this.fireHint('honoi', 'Honoikazuchi no Kami. The sky remembers how to fall.', 5200);
  }

  protected beginCleave(): void {
    if (!this.pilgrim || this.mode !== 'playing' || this.ui.hasOpenPanel() || this.pilgrim.dead) {
      return;
    }
    if (this.cleave.armed) {
      this.cancelCleave();
      return;
    }
    const meta = SPELLS.cleave;
    if (!this.pilgrim.abilityUnlocked('cleave')) {
      this.audio.ui();
      this.ui.showTutorial(this.lockMessage('cleave'), 4200);
      return;
    }
    if (this.pilgrim.cooldowns.cleave > 0) {
      this.audio.ui();
      return;
    }
    if (this.pilgrim.mana < meta.cost) {
      this.audio.ui();
      this.showPlayerStatus('NOT ENOUGH FOCUS');
      return;
    }
    this.cancelCharge();
    // Until the window was resized once, the canvas had its default 300 × 150 and the line fell outside it (#257).
    this.resizeCleaveOverlay();
    this.cleave.arm();
    this.ui.setCleaveArmed(true);
    this.audio.ui();
    this.fireHint('cleave', 'Drag a line and let go. The slash flies the way you drew it.', 5200);
  }

  protected startCleaveStroke(event: PointerEvent): void {
    if (!this.cleave.armed) return;
    const ground = this.groundAtScreen(event.clientX, event.clientY);
    this.cleave.beginStroke(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
      ground: ground ?? undefined,
    });
    this.cleave.katana = event.altKey;
    this.renderer.domElement.setPointerCapture(event.pointerId);
    this.drawCleaveOverlay();
    event.preventDefault();
  }

  protected appendCleavePoint(event: PointerEvent): void {
    if (!this.cleave.drawing || event.pointerId !== this.cleave.pointer) return;
    if (event.altKey) this.cleave.katana = true;
    const lastScreen = this.cleave.screen[this.cleave.screen.length - 1];
    if (lastScreen && Math.hypot(event.clientX - lastScreen.x, event.clientY - lastScreen.y) < 3) return;
    // #55: the stroke lives on the screen; where it lands is resolved on release.
    if (this.cleave.screen.length < 600) this.cleave.screen.push({ x: event.clientX, y: event.clientY });
    this.drawCleaveOverlay();
    const ground = this.groundAtScreen(event.clientX, event.clientY);
    if (!ground) return;
    const lastWorld = this.cleave.world[this.cleave.world.length - 1];
    if (lastWorld) {
      if (distanceXZ(lastWorld, ground) < 0.28) return;
      let total = 0;
      for (let i = 1; i < this.cleave.world.length; i++) {
        total += distanceXZ(this.cleave.world[i - 1], this.cleave.world[i]);
      }
      total += distanceXZ(lastWorld, ground);
      if (total > CLEAVE_MAX_LENGTH) return;
    }
    this.cleave.world.push(ground);
  }

  protected finishCleaveStroke(): void {
    if (!this.cleave.drawing || this.mode !== 'playing' || this.ui.hasOpenPanel()) return;
    this.cleave.drawing = false;
    if (this.cleave.pointer !== null && this.renderer.domElement.hasPointerCapture(this.cleave.pointer)) {
      this.renderer.domElement.releasePointerCapture(this.cleave.pointer);
    }
    this.cleave.pointer = null;
    // #55: the minimum is on the screen (a short deliberate flick is enough),
    // not in world metres (a stroke across a near rock face spans little ground).
    const screen = this.cleave.screen;
    let pixels = 0;
    for (let i = 1; i < screen.length; i++) pixels += Math.hypot(screen[i].x - screen[i - 1].x, screen[i].y - screen[i - 1].y);
    if (screen.length < 2 || pixels < CLEAVE_MIN_PIXELS) {
      this.cleave.screen = [];
      this.cleave.world = [];
      this.drawCleaveOverlay();
      this.showPlayerStatus('DRAW A LONGER LINE');
      return;
    }
    this.cleave.katana = false;
    const samples = this.strokeSamples(screen);
    if (samples.every((s) => s.hit === 0)) {
      this.cleave.screen = [];
      this.cleave.world = [];
      this.drawCleaveOverlay();
      this.showPlayerStatus('NOTHING TO CUT');
      return;
    }
    this.commitCleave(samples, this.camera.position.clone());
  }

  /**
   * #55: resample a screen stroke every few pixels and cast each camera ray to
   * the first thing it meets: a formation, ruin, prop, building member or
   * Hollow (an object), else the terrain, else a point 60 m out.
   */
  protected strokeSamples(screen: ReadonlyArray<{ x: number; y: number }>): StrokeSample[] {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const out: StrokeSample[] = [];
    let total = 0;
    for (let i = 1; i < screen.length; i++) total += Math.hypot(screen[i].x - screen[i - 1].x, screen[i].y - screen[i - 1].y);
    const spacing = Math.max(4, total / 180);
    const ray = this.raycaster.ray;
    const sample = (x: number, y: number): void => {
      this.pointerNDC.x = ((x - rect.left) / rect.width) * 2 - 1;
      this.pointerNDC.y = -((y - rect.top) / rect.height) * 2 + 1;
      this.raycaster.setFromCamera(this.pointerNDC, this.camera);
      const object = this.world.physics.raycast(ray.origin, ray.direction, CLEAVE_REACH, LAYER.STATIC | LAYER.PROP | LAYER.MEMBER | LAYER.ENEMY);
      const ground = this.groundAlongRay(ray);
      const groundDistance = ground ? ground.distanceTo(ray.origin) : Infinity;
      // #60: live Hollow have no colliders; a stroke across one on screen meets its body.
      const body = this.rayToHollow(ray, Math.min(groundDistance, object?.distance ?? Infinity, CLEAVE_REACH));
      if (body < Infinity) out.push({ x: ray.origin.x + ray.direction.x * body, y: ray.origin.y + ray.direction.y * body, z: ray.origin.z + ray.direction.z * body, hit: 2 });
      else if (object && object.distance < groundDistance) out.push({ x: object.point.x, y: object.point.y, z: object.point.z, hit: 2 });
      else if (ground && groundDistance < CLEAVE_REACH) out.push({ x: ground.x, y: ground.y, z: ground.z, hit: 1 });
      else out.push({ x: ray.origin.x + ray.direction.x * 60, y: ray.origin.y + ray.direction.y * 60, z: ray.origin.z + ray.direction.z * 60, hit: 0 });
    };
    sample(screen[0].x, screen[0].y);
    let carry = 0;
    for (let i = 1; i < screen.length; i++) {
      const a = screen[i - 1];
      const b = screen[i];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      let t = spacing - carry;
      while (t <= len) {
        sample(a.x + ((b.x - a.x) * t) / len, a.y + ((b.y - a.y) * t) / len);
        t += spacing;
      }
      carry = len - (t - spacing);
    }
    const last = screen[screen.length - 1];
    sample(last.x, last.y);
    return out;
  }

  /**
   * #60: distance along `ray` to the nearest live Hollow's standing cylinder
   * (its radius, from its feet to its height), or Infinity within `max`.
   */
  private rayToHollow(ray: THREE.Ray, max: number): number {
    const o = ray.origin;
    const d = ray.direction;
    const a = d.x * d.x + d.z * d.z;
    if (a < 1e-8) return Infinity;
    let best = max;
    let found = false;
    for (const enemy of this.enemies.all) {
      if (!enemy.alive || enemy.dummy) continue;
      const base = enemy.model.root.position.y;
      const r = Math.max(0.35, enemy.radius * 0.8);
      const px = o.x - enemy.pos.x;
      const pz = o.z - enemy.pos.z;
      const b = px * d.x + pz * d.z;
      const c = px * px + pz * pz - r * r;
      const disc = b * b - a * c;
      if (disc < 0) continue;
      const t = (-b - Math.sqrt(disc)) / a;
      if (t <= 0 || t >= best) continue;
      const y = o.y + d.y * t;
      if (y < base || y > base + enemy.model.height) continue;
      best = t;
      found = true;
    }
    return found ? best : Infinity;
  }

  protected cancelCleaveStroke(): void {
    if (this.cleave.pointer !== null && this.renderer.domElement.hasPointerCapture(this.cleave.pointer)) {
      this.renderer.domElement.releasePointerCapture(this.cleave.pointer);
    }
    this.cleave.cancelStroke();
    this.drawCleaveOverlay();
  }

  protected cancelCleave(): void {
    this.cleave.disarm();
    this.cancelCleaveStroke();
    this.ui.setCleaveArmed(false);
  }

  protected drawCleaveOverlay(): void {
    const ctx = this.cleaveCtx;
    if (!ctx) return;
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    if (!this.cleave.armed || this.cleave.screen.length < 2) return;
    const points = this.cleave.screen;
    const trace = (): void => {
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
      ctx.stroke();
    };
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // The same white-hot line and golden glow the slash will have.
    ctx.strokeStyle = 'rgba(40, 22, 6, 0.38)';
    ctx.lineWidth = 7;
    trace();
    ctx.strokeStyle = 'rgba(255, 181, 74, 0.28)';
    ctx.lineWidth = 14;
    ctx.shadowColor = 'rgba(255, 181, 74, 0.85)';
    ctx.shadowBlur = 18;
    trace();
    ctx.shadowBlur = 8;
    ctx.strokeStyle = 'rgba(255, 246, 226, 0.96)';
    ctx.lineWidth = 2.2;
    trace();
    const tip = points[points.length - 1];
    ctx.fillStyle = 'rgba(255, 250, 238, 0.96)';
    ctx.beginPath();
    ctx.arc(tip.x, tip.y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  protected executeCleave(points: THREE.Vector3[], katana = false): void {
    if (!this.pilgrim || this.mode !== 'playing' || this.pilgrim.dead) return;
    const meta = SPELLS.cleave;
    if (this.pilgrim.cooldowns.cleave > 0) {
      this.audio.ui();
      this.cancelCleave();
      return;
    }
    if (this.pilgrim.mana < meta.cost || !this.pilgrim.spendMana(meta.cost)) {
      this.audio.ui();
      this.showPlayerStatus('NOT ENOUGH FOCUS');
      this.cancelCleave();
      return;
    }
    this.cleave.armed = false;
    this.cleave.screen = [];
    this.cleave.world = [];
    this.ui.setCleaveArmed(false);
    this.drawCleaveOverlay();

    const last = points[points.length - 1];
    const previous = points[points.length - 2];
    this.playerFacing = Math.atan2(last.x - previous.x, last.z - previous.z);
    this.pilgrim.startCooldown('cleave', meta.cooldown);
    this.ui.pulseSpell('cleave');
    this.combatTimer = 6;
    this.castKind = 'beam';
    this.castTimer = 0.62;

    this.performAbility('cleave', () => {
      if (!this.pilgrim) return;
      const path = points.map((point) => ({ x: point.x, z: point.z }));
          this.events.emit('cast', { id: 'cleave', source: 'player', point: points[points.length - 1].clone() });
          const damage = this.pilgrim.stats.spellPower * CLEAVE_DAMAGE;
          const targets = this.enemiesAlongPath(points, 2);
          for (const enemy of targets) {
            const rolled = this.rollDamage(damage);
            this.applyHit(enemy, rolled.damage, rolled.crit, 'cleave', 'heavy');
            enemy.slowFactor = Math.min(enemy.slowFactor, 0.72);
            enemy.slowTimer = Math.max(enemy.slowTimer, 1.2);
          }
          const vfxPoints = points.map(
            (point) => new THREE.Vector3(point.x, this.world.heightAt(point.x, point.z) + 0.72, point.z),
          );
          this.vfx.cleaveSlash(vfxPoints, 0xf2a8d2, 0.62);
          // #21: every sliceable thing the line crosses is cut by a plane.
          this.world.slicePath(path, 0.35, this.playerPos, katana ? this.camera.position : null);
          this.world.damageDestructionPath(path, 1.35, damage, {
            heavy: true,
            color: 0xf2a8d2,
            cutDepth: 0.86,
            spare: this.footing(),
          });
          this.audio.cast('beam');
          this.audio.impact(true);
          this.shake(0.38, 0.48);
          this.combatKick(5.2);
          this.impactFrame('critical', '#f2a8d2');
          this.fireHint('cleave-cut', 'The line remembers. Terrain, timber and Hollow share the same cut.', 4800);
    });
  }

  /** #107: the drawn stroke; `UltimateArts` makes the world stand still first. */
  protected commitCleave(samples: StrokeSample[], eye: THREE.Vector3): void {
    this.executeCleaveStroke(samples, eye);
  }

  /**
   * #55: the screen-drawn Cleave. No wave and no projectile: what the stroke
   * touched first falls apart along the plane through the eye and the stroke;
   * Hollow under it are cut; where it only met ground, the ground is scored.
   */
  protected executeCleaveStroke(samples: StrokeSample[], eye: THREE.Vector3): void {
    if (!this.pilgrim || this.mode !== 'playing' || this.pilgrim.dead) return;
    const meta = SPELLS.cleave;
    if (this.pilgrim.cooldowns.cleave > 0) {
      this.audio.ui();
      this.cancelCleave();
      return;
    }
    if (this.pilgrim.mana < meta.cost || !this.pilgrim.spendMana(meta.cost)) {
      this.audio.ui();
      this.showPlayerStatus('NOT ENOUGH FOCUS');
      this.cancelCleave();
      return;
    }
    this.cleave.armed = false;
    this.cleave.screen = [];
    this.cleave.world = [];
    this.ui.setCleaveArmed(false);
    this.drawCleaveOverlay();
    const landed = samples.filter((s) => s.hit !== 0);
    const mid = landed[landed.length >> 1];
    this.playerFacing = Math.atan2(mid.x - this.playerPos.x, mid.z - this.playerPos.z);
    this.pilgrim.startCooldown('cleave', meta.cooldown);
    this.ui.pulseSpell('cleave');
    this.combatTimer = 6;
    this.castKind = 'beam';
    this.castTimer = 0.62;
    this.lastCleaveStroke = { samples: samples.map((s) => ({ ...s })), eye: { x: eye.x, y: eye.y, z: eye.z }, cuts: 0 };

    this.performAbility('cleave', () => {
      if (!this.pilgrim) return;
      this.events.emit('cast', { id: 'cleave', source: 'player', point: new THREE.Vector3(mid.x, mid.y, mid.z) });
      const damage = this.pilgrim.stats.spellPower * CLEAVE_DAMAGE;
      const points = landed.map((s) => new THREE.Vector3(s.x, s.y, s.z));
      const slain: Enemy[] = [];
      for (const enemy of this.enemiesAlongPath(points, 2)) {
        const rolled = this.rollDamage(damage);
        const killed = this.applyHit(enemy, rolled.damage, rolled.crit, 'cleave', 'heavy');
        enemy.slowFactor = Math.min(enemy.slowFactor, 0.72);
        enemy.slowTimer = Math.max(enemy.slowTimer, 1.2);
        if (killed) slain.push(enemy);
        else this.scarAlongStroke(enemy, samples, eye);
      }
      this.strokeSlashVfx(samples, eye);
      const cuts = this.world.sliceStroke(samples, eye);
      if (this.lastCleaveStroke) this.lastCleaveStroke.cuts = cuts;
      // #60: the line cuts what it killed (a few bodies a stroke; the rest fall as usual).
      // After the world's cut is queued, so the fresh halves aren't cut again.
      let severed = 0;
      for (const enemy of slain) if (severed < CLEAVE_SEVER_MAX && this.severAlongStroke(enemy, samples, eye)) severed++;
      if (this.lastCleaveStroke) this.lastCleaveStroke.severed = severed;
      // Where the stroke met only ground, the ground carries a thin score. A few
      // frames later, under the slash: the blow's own frame pays for the deaths (#60).
      this.scheduler.schedule(0.05, () => {
        let run: Array<{ x: number; z: number }> = [];
        const flush = (): void => {
          if (run.length >= 2) this.world.damageDestructionPath(run, 1.5, damage * 0.6, { heavy: true, color: 0xf2a8d2, cutDepth: 1.8, spare: this.footing() });
          run = [];
        };
        for (const s of samples) {
          if (s.hit === 1) run.push({ x: s.x, z: s.z });
          else flush();
        }
        flush();
      });
      this.burstStroke(landed, damage);
      this.audio.cast('beam');
      this.audio.impact(true);
      this.shake(0.55, 0.6);
      this.combatKick(6);
      this.fireHint('cleave-cut', 'The line remembers. Whatever it touched first shares the same cut.', 4800);
    });
  }

  /** #114: a breath after the cut, the line bursts open: rock, walls and ground break all along it. */
  private burstStroke(landed: readonly StrokeSample[], damage: number): void {
    const at: THREE.Vector3[] = [];
    for (const s of landed) {
      const p = new THREE.Vector3(s.x, s.y, s.z);
      if (at.length < CLEAVE_BURSTS && at.every((q) => q.distanceTo(p) > 4.5)) at.push(p);
    }
    at.forEach((p, i) => this.scheduler.schedule(0.42 + i * 0.045, () => {
      if (!this.pilgrim || this.mode !== 'playing') return;
      const low = p.y - this.world.heightAt(p.x, p.z) < 2.5;
      this.world.damageDestruction(p, 4.6, damage * 0.7, { heavy: true, color: 0xffe9c9, craterRadius: low ? 3.4 : 0, craterDepth: 1.8, spare: this.footing() });
      this.world.breakRock(p, 4.6, this.footing());
      this.vfx.matter.dustRing(p.x, p.y, p.z, 2.6, 0xb8a078, 9);
      this.shake(0.3, 0.25);
    }));
  }

  /**
   * The blade line along the drawn stroke: one depth from the eye (the median
   * distance to what the stroke touched, objects first), so from the eye it
   * covers the line the player drew and two strokes cross as an X.
   */
  private strokeSlashVfx(samples: StrokeSample[], eye: THREE.Vector3): void {
    const directions = samples.map((s) => new THREE.Vector3(s.x - eye.x, s.y - eye.y, s.z - eye.z).normalize());
    const touched = samples.filter((s) => s.hit === 2);
    const pool = touched.length > 0 ? touched : samples.filter((s) => s.hit === 1);
    const distances = pool.map((s) => Math.hypot(s.x - eye.x, s.y - eye.y, s.z - eye.z)).sort((a, b) => a - b);
    const depth = THREE.MathUtils.clamp(distances[distances.length >> 1] ?? 20, 4, 90);
    this.vfx.strokeSlash.slash(eye, directions, depth, this.camera.quaternion);
    if (this.lastCleaveStroke) this.lastCleaveStroke.slash = { depth, active: this.vfx.strokeSlash.active };
  }

  /** #60: a survivor's glowing scar along the stroke's line on its body. */
  protected scarAlongStroke(enemy: Enemy, samples: StrokeSample[], eye: THREE.Vector3): void {
    const plane = bodyPlane(samples, eye, enemy.pos.x, enemy.pos.z, Math.max(0.4, enemy.radius), enemy.model.root.position.y, enemy.model.height);
    if (plane) this.enemies.scarBody(enemy, plane.nx, plane.ny, plane.nz, plane.d, eye);
  }

  /** #60: queue a slain Hollow's cut along the stroke's plane at its body (one per frame). */
  protected severAlongStroke(enemy: Enemy, samples: StrokeSample[], eye: THREE.Vector3): boolean {
    const h = enemy.model.height;
    const plane = bodyPlane(samples, eye, enemy.pos.x, enemy.pos.z, Math.max(0.4, enemy.radius), enemy.model.root.position.y, h);
    if (!plane) return false;
    // Slash direction: along the stroke, horizontal (the plane's in-plane horizontal axis).
    let dx = -plane.nz;
    let dz = plane.nx;
    const l = Math.hypot(dx, dz);
    if (l < 1e-3) {
      dx = Math.sin(this.playerFacing);
      dz = Math.cos(this.playerFacing);
    } else {
      dx /= l;
      dz /= l;
    }
    return this.enemies.queueCut(enemy, plane.nx, plane.ny, plane.nz, plane.d, dx, dz);
  }

  /** #55 harness: the last screen-drawn Cleave. */
  protected lastCleaveStroke: {
    samples: StrokeSample[];
    eye: { x: number; y: number; z: number };
    cuts: number;
    slash?: { depth: number; active: number };
    /** #60: Hollow cut in two by it. */
    severed?: number;
  } | null = null;

  protected enemiesAlongPath(points: THREE.Vector3[], width: number): Enemy[] {
    return resolveAlongPath(this.enemies.all, points, width);
  }

  protected groundAtScreen(clientX: number, clientY: number): THREE.Vector3 | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const point = this.groundAlongRay(this.raycaster.ray);
    if (!point) return null;
    // The cut reaches past the walk bounds (#21): a slash can sever a distant spire.
    const edge = TERRAIN_HALF - 4;
    return new THREE.Vector3(
      THREE.MathUtils.clamp(point.x, -edge, edge),
      point.y,
      THREE.MathUtils.clamp(point.z, -edge, edge),
    );
  }

  protected enemiesInCone(
    origin: THREE.Vector3,
    facing: number,
    radius: number,
    halfAngle: number,
  ): Enemy[] {
    return resolveCone(this.enemies.all, origin, facing, radius, halfAngle);
  }

  protected castStep(target: THREE.Vector3): void {
    if (!this.pilgrim) return;
    let dx = target.x - this.playerPos.x;
    let dz = target.z - this.playerPos.z;
    let length = Math.hypot(dx, dz);
    if (length < 0.5) {
      dx = Math.sin(this.playerFacing);
      dz = Math.cos(this.playerFacing);
      length = 1;
    }
    dx /= length;
    dz /= length;
    const distance = Math.min(6.6, Math.max(2.8, length));
    const from = this.playerPos.clone();
    const nextX = THREE.MathUtils.clamp(
      this.playerPos.x + dx * distance,
      PLAYER_BOUNDS.xMin,
      PLAYER_BOUNDS.x,
    );
    const nextZ = THREE.MathUtils.clamp(
      this.playerPos.z + dz * distance,
      PLAYER_BOUNDS.zMin,
      PLAYER_BOUNDS.zMax,
    );
    const to = new THREE.Vector3(nextX, this.world.heightAt(nextX, nextZ), nextZ);
    this.playerFacing = Math.atan2(dx, dz);
    this.moveTarget = null;
    this.pilgrim.invuln = Math.max(this.pilgrim.invuln, 0.5);
    this.dash = { from, to, t: 0, dur: 0.16, through: true };
    this.dashColor = 0x9ff6e7;
    this.dashEmit = 0;
    this.vfx.aetherstep(
      from.clone().setY(this.world.heightAt(from.x, from.z)),
      to,
      0x9ff6e7,
    );
    this.audio.cast('bolt');
    this.castKind = 'bolt';
    this.castTimer = 0.32;
    this.shake(0.1, 0.22);
    this.combatKick(4.2);
  }

  /* Filled by TidalStance (next layer). */
  protected enterTidalBreathing(): void {}
  protected exitTidal(): void {}
  protected castTide(index: number, aim: THREE.Vector3): void {}
  /* Filled by ArcaneArts (#112). */
  protected castBarrage(target: THREE.Vector3): void {}
  protected castSkyfall(target: THREE.Vector3): void {}
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  protected castConvergence(target: THREE.Vector3): void {}
  protected castHollowPurple(target: THREE.Vector3): void {}
  /* Filled by InputController (later layer). */
  protected selectEnemy(enemy: Enemy): void {}
  protected clearTarget(): void {}

}

/** A light blow of the same skill within so long (s) belongs to the one before. */
const MARK_AGAIN = 0.6;
/** Skills that do not wear their element's colour. */
const MARK_COLOR: Readonly<Record<string, number>> = { lodestone: 0x5a9cff, recoil: 0xff5a4a };
const _markAt = new THREE.Vector3();
const _rayFrom = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _circleAt = new THREE.Vector3();
const _circleDir = new THREE.Vector3();
/** Metres the circle stands before the staff. */
const CIRCLE_AHEAD = 0.75;
const _swingFrom = new THREE.Vector3();
/** Across the arc of a swing, radians off the way it goes. */
const SWING_RAYS = [0, -0.45, 0.45];
const _rayHit = new THREE.Vector3();
const _hand = new THREE.Vector3();
const _arrowEnd = new THREE.Vector3();
const _loosed = new THREE.Vector3();
const _origin: PathPoint = { x: 0, y: 0, z: 0 };
const _aimAt: PathPoint = { x: 0, y: 0, z: 0 };
const _pt: PathPoint = { x: 0, y: 0, z: 0 };
const _run = { from: 0, to: 0 };
