import { LAYER } from '../physics/Physics';
import * as THREE from 'three';
import type { Enemy } from '../game/Enemies';
import type { BreakableTarget } from '../world/Destruction';
import { HERO_CLASSES } from '../game/classes';
import { AimPreview } from '../visuals/AimPreview';
import { EncounterDirector } from './EncounterDirector';
import { distanceXZ } from './GameSupport';

/** Give up the chase when the quarry gets this far away (m). */
const CHASE_LEASH = 28;
/** Stop this far inside the reach so a strafing target stays hittable. */
const REACH_MARGIN = 0.35;
/** How long the reach ring lingers after a click that needs no chase (s). */
const RING_LINGER = 1.3;

export type ChaseEnd =
  | 'move'
  | 'jump'
  | 'dash'
  | 'cast'
  | 'ground'
  | 'retarget'
  | 'dead'
  | 'leash'
  | 'blocked'
  | 'struck'
  | 'flight'
  | 'reset';

interface ChaseState {
  enemy: Enemy | null;
  /** The enemy's id at the click (pooled enemies are reused with new ids). */
  enemyId: number;
  /** The run the chase belongs to: a new run (or class switch) ends it. */
  pilgrim: object;
  breakable: BreakableTarget | null;
  /** Seconds since the chase began. */
  time: number;
}

/** What stands no higher than this over a preview's line is floor to it (m). */
const PREVIEW_STEP = 0.4;

/**
 * Auto-attack (#31, double click since #103): the basic-attack reach ring, and attack-move
 * (walk into reach of the locked Hollow or clicked prop, then keep striking on
 * cooldown). Owns the shared `AimPreview` used by the skill-shot layer.
 */
export class AttackMove extends EncounterDirector {
  protected aimPreview: AimPreview | null = null;
  protected chase: ChaseState | null = null;
  /** Reused move target while chasing (identity matters for the stuck guard). */
  private readonly chasePoint = new THREE.Vector3();
  private chaseMoving = false;
  private ringTimer = 0;
  private ringInReach = false;
  /** Why the last chase ended (debug API / harness). */
  protected lastChaseEnd: ChaseEnd | null = null;

  /**
   * What a preview lies on (#56, #242): the terrain, or a rock's top, deck or floor no
   * more than a step over `near`. Never whatever stands overhead: a dash's arrow ran up a tree.
   */
  protected previewSurfaceAt(x: number, z: number, near: number): number {
    const ground = this.world.heightAt(x, z);
    const from = near + PREVIEW_STEP;
    if (from <= ground) return ground;
    const top = this.world.physics.surfaceBelow(x, z, from, from - ground, LAYER.STATIC | LAYER.MEMBER);
    // Begun inside a trunk or a wall: that is no floor.
    return top > ground && top < from - 1e-3 ? top : ground;
  }

  protected ensureAimPreview(): AimPreview {
    if (!this.aimPreview) {
      const preview = new AimPreview({ land: (x, z) => this.world.heightAt(x, z), surface: (x, z, near) => this.previewSurfaceAt(x, z, near) });
      this.scene.add(preview.group);
      this.aimPreview = preview;
      this.disposers.push(() => {
        preview.dispose();
        this.aimPreview = null;
      });
    }
    return this.aimPreview;
  }

  protected basicReach(): number {
    return this.pilgrim?.basicRange ?? HERO_CLASSES.mage.basicRange;
  }

  /**
   * A double click on a Hollow, a click on a breakable or V at the lock: show the reach ring, strike when
   * in reach, otherwise walk into reach first (attack-move).
   */
  protected startAttack(target: { enemy?: Enemy; breakable?: BreakableTarget }, run = false): void {
    if (!this.pilgrim || this.afloat()) return;
    this.ensureAimPreview();
    this.stopChase('retarget');
    this.ringTimer = RING_LINGER;
    const breakable = target.breakable ?? null;
    const enemy = target.enemy ?? null;
    if (breakable) this.breakTarget = breakable;
    const distance = this.chaseDistance(enemy, breakable);
    const reach = this.chaseReach(breakable);
    this.ringInReach = distance <= reach;
    if (this.ringInReach) {
      this.tryBasicAttack();
      // In reach: a Hollow keeps being struck on cooldown; a prop takes one blow.
      if (enemy) this.chase = { enemy, enemyId: enemy.id, pilgrim: this.pilgrim, breakable: null, time: 0 };
      return;
    }
    if (this.flight.active) {
      this.showPlayerStatus('FLY CLOSER OR LAND');
      return;
    }
    // #69: the attack key runs to a locked target whatever the click-to-move setting.
    if (!this.clickToMove && !run) {
      // Click-to-move off: no attack-move either.
      this.showPlayerStatus('Out of range');
      return;
    }
    this.chase = { enemy, enemyId: enemy?.id ?? -1, pilgrim: this.pilgrim, breakable, time: 0 };
    this.showPlayerStatus('Closing in');
  }

  /** End the chase (and the walk it issued). The mark on the Hollow stays. */
  protected stopChase(reason: ChaseEnd): void {
    if (!this.chase) return;
    this.chase = null;
    this.lastChaseEnd = reason;
    if (this.chaseMoving && this.moveTarget === this.chasePoint) this.moveTarget = null;
    this.chaseMoving = false;
  }

  /** Per frame while playing: steer the chase and keep striking in reach. */
  protected updateChase(dt: number): void {
    this.ringTimer = Math.max(0, this.ringTimer - dt);
    const chase = this.chase;
    if (chase) {
      chase.time += dt;
      this.steerChase(chase);
    }
    const preview = this.aimPreview;
    if (!preview) return;
    const active = this.chase;
    const held = this.heldReach();
    const showRing = Boolean(this.pilgrim && !this.pilgrim.dead) && (active !== null || this.ringTimer > 0 || held !== null);
    preview.updateReach(showRing, this.playerPos.x, this.playerPos.y, this.playerPos.z, this.basicReach(), held ?? this.ringInReach, dt, this.elapsed);
  }

  /** #103: a held attack key asks for the ring: whether something is in reach, or null. */
  protected heldReach(): boolean | null {
    return null;
  }

  private steerChase(chase: ChaseState): void {
    const pilgrim = this.pilgrim;
    if (!pilgrim || pilgrim.dead || this.mode !== 'playing' || chase.pilgrim !== pilgrim) return this.stopChase('reset');
    if (this.held('moveForward') || this.held('moveBack') || this.held('moveLeft') || this.held('moveRight')) {
      return this.stopChase('move');
    }
    if (this.flight.active || this.afloat(true)) return this.stopChase('flight');
    if (chase.enemy && (!chase.enemy.alive || chase.enemy.id !== chase.enemyId)) return this.stopChase('dead');
    if (chase.breakable && this.breakTarget !== chase.breakable) return this.stopChase('struck');
    const distance = this.chaseDistance(chase.enemy, chase.breakable);
    if (chase.enemy && distance > CHASE_LEASH) return this.stopChase('leash');
    const reach = this.chaseReach(chase.breakable);
    this.ringInReach = distance <= reach;
    if (distance <= reach - REACH_MARGIN || (this.ringInReach && !this.chaseMoving)) {
      if (this.chaseMoving && this.moveTarget === this.chasePoint) this.moveTarget = null;
      this.chaseMoving = false;
      if (pilgrim.cooldowns.bolt <= 0 && !this.mage.rootLocked) {
        if (chase.enemy && this.selectedEnemy !== chase.enemy) this.selectEnemy(chase.enemy);
        this.tryBasicAttack();
        if (chase.breakable) this.stopChase('struck');
      }
      return;
    }
    if (this.chaseMoving && this.moveTarget !== this.chasePoint) {
      // The click-to-move stuck guard (or a cliff) dropped the walk.
      this.showPlayerStatus('Way blocked');
      return this.stopChase('blocked');
    }
    const x = chase.enemy ? chase.enemy.pos.x : (chase.breakable as BreakableTarget).x;
    const z = chase.enemy ? chase.enemy.pos.z : (chase.breakable as BreakableTarget).z;
    this.chasePoint.set(x, this.world.heightAt(x, z), z);
    this.moveTarget = this.chasePoint;
    this.chaseMoving = true;
  }

  private chaseDistance(enemy: Enemy | null, breakable: BreakableTarget | null): number {
    if (enemy) return distanceXZ(this.playerPos, enemy.pos);
    if (breakable) return Math.hypot(this.playerPos.x - breakable.x, this.playerPos.z - breakable.z);
    return Infinity;
  }

  private chaseReach(breakable: BreakableTarget | null): number {
    return this.basicReach() + (breakable ? breakable.radius : 0);
  }

  /** Chase snapshot for the debug API. */
  protected chaseSnapshot(): {
    active: boolean;
    target: number | 'prop' | null;
    moving: boolean;
    time: number;
    reach: number;
    ring: boolean;
    inReach: boolean;
    lastEnd: ChaseEnd | null;
  } {
    const chase = this.chase;
    return {
      active: chase !== null,
      target: chase ? (chase.enemy ? chase.enemy.id : 'prop') : null,
      moving: this.chaseMoving,
      time: chase?.time ?? 0,
      reach: this.basicReach(),
      ring: this.aimPreview?.reachVisible ?? false,
      inReach: this.ringInReach,
      lastEnd: this.lastChaseEnd,
    };
  }
}
