import { COURT, courtDistance } from '../world/court';
import * as THREE from 'three';
import { ElementSystem, type ElementSide } from '../combat/elements/ElementSystem';
import { wallPlan, type WallPlan } from '../game/aimShapes';
import type { SurfaceView } from '../combat/elements/surfaceView';
import { STATUS_IDS, type ElementId, type StatusId } from '../combat/elements/types';
import type { Enemy } from '../game/Enemies';
import { regionAt } from '../world/regions';
import { arenaFuel } from '../world/TrainingArena';
import type { HitWeight } from './events';
import type { GameOptions } from './GameSupport';
import { PlayerController } from './PlayerController';
import { rand } from './rng';

/**
 * The element rules in the game (#77): builds the `ElementSystem` with what it
 * needs from the world and the hero, and hands it to the cast layers above as
 * `this.elements`. The rules themselves live in `src/combat/elements/`.
 */
export class ElementalCombat extends PlayerController {
  private elementStore: ElementSystem | null = null;
  private lastCrash = -1;
  /** #82: what the other fighter's skills leave of the pace. */
  protected duelSlow = 1;
  /** #77: the wall line drawn for Bastion (set around its cast by `SkillShots`). */
  protected wallLine: { ax: number; az: number; bx: number; bz: number } | null = null;

  /** Built with the game, not on the first cast, so its programs are in the boot compile. */
  protected override initBase(container: HTMLElement, options: GameOptions = {}): void {
    super.initBase(container, options);
    void this.elements;
  }

  protected get elements(): ElementSystem {
    return (this.elementStore ??= this.createElements());
  }

  /** #82: a rival's rules work on the player's ground. */
  protected elementSide(): ElementSide | null {
    return null;
  }

  private createElements(): ElementSystem {
    const world = this.world;
    const system = new ElementSystem({
      scene: this.scene,
      enemies: this.enemies,
      heroPos: this.playerPos,
      physics: () => world.physics,
      slices: () => world.slices,
      heightAt: (x, z) => world.heightAt(x, z),
      fuel: (x, z) => this.groundFuel(x, z),
      water: (x, z) => (world.zone === 'valley' ? world.ground.waterMask(x, z) : 0),
      classId: () => this.pilgrim?.classId ?? 'mage',
      spellPower: () => this.pilgrim?.stats.spellPower ?? 0,
      random: rand,
      strike: (enemy, amount, source, weight) => {
        if (this.pilgrim && this.mode === 'playing' && enemy.alive) this.applyHit(enemy, amount, false, source, weight);
      },
      burnEnemy: (enemy, amount) => {
        const dealt = this.enemies.burn(enemy, amount);
        if (dealt > 0) this.events.emit('statusDamage', { target: enemy, amount: dealt, status: 'burning' });
      },
      burnHero: (share) => this.burnHero(share),
      later: (seconds, run) => this.scheduler.schedule(seconds, run),
      sound: (kind, x, y, z) => {
        // A whole wall going is one crash, not seven.
        if (this.elapsed - this.lastCrash < 0.12) return;
        this.lastCrash = this.elapsed;
        this.audio.cue(kind === 'wall' ? 'destroy:stone' : 'ice_break', { at: _at.set(x, y, z), part: 'both', gain: 0.9 });
      },
      reactionSound: (cue, x, y, z) => this.audio.cue(cue, { at: _at.set(x, y, z), aside: true }),
      calloutAt: (x, y, z, text) => {
        const screen = this.projectWorld(x, y, z);
        if (screen) this.ui.spawnCombatText(screen.x, screen.y, text, 'status');
      },
      callout: (enemy, text) => (enemy ? this.showEnemyStatus(enemy, text) : this.showPlayerStatus(text)),
    }, this.elementSide());
    this.disposers.push(
      this.events.on('playerHurt', (hurt) => system.heroHurt(hurt.amount)),
      () => system.dispose(),
    );
    return system;
  }

  /** Grass feeds a fire (the Training Grounds' apron too), roads, bare rock and the Training floor don't. */
  protected groundFuel(x: number, z: number): number {
    const world = this.world;
    if (world.zone !== 'valley') return arenaFuel(x, z);
    const ground = world.ground;
    if (courtDistance(x, z) < COURT.clear || ground.pathEdge(x, z) < 0.2 || ground.isProtected(x, z)) return 0;
    const region = regionAt(x, z).id;
    return region === 'mountains' || region === 'sundered-spires' ? 0.3 : 1;
  }

  /** Gentle: it stings and never kills. */
  private burnHero(share: number): void {
    const pilgrim = this.pilgrim;
    if (!pilgrim || pilgrim.dead || this.godMode || pilgrim.invuln > 0) return;
    pilgrim.hp = Math.max(Math.min(pilgrim.hp, 1), pilgrim.hp - pilgrim.stats.maxHp * share);
    this.combatTimer = Math.max(this.combatTimer, 2);
  }

  protected override speedScale(): number {
    return super.speedScale() * this.elements.heroSlow * this.duelSlow;
  }

  /** Once a frame while playing. */
  protected updateElements(dt: number, worldDt: number): void {
    this.elements.setCalm(this.settings.get().accessibility.reduceFlashing);
    this.elements.update(dt, worldDt, this.elapsed);
  }

  protected resetElements(): void {
    this.elements.clear();
  }

  /** Filled by `CombatAbilities`. */
  protected applyHit(enemy: Enemy, amount: number, crit: boolean, source: string, weight: HitWeight): boolean {
    void enemy;
    void amount;
    void crit;
    void source;
    void weight;
    return false;
  }

  /**
   * Bastion (#77): a curved stone wall. A click raises it across the aim; a line
   * dragged on the ground raises it along that line, facing away from the hero.
   */
  protected castBastion(target: THREE.Vector3): void {
    if (Math.hypot(target.x - this.playerPos.x, target.z - this.playerPos.z) < 0.1) {
      target = _at.set(this.playerPos.x + Math.sin(this.playerFacing) * 6, 0, this.playerPos.z + Math.cos(this.playerFacing) * 6);
    }
    const { x, z, dirX, dirZ, width } = wallPlan(this.playerPos.x, this.playerPos.z, target.x, target.z, this.wallLine, _plan);
    const cover = this.elements.raiseBastion(x, z, dirX, dirZ, width);
    if (!cover) {
      this.showPlayerStatus('NO ROOM');
      return;
    }
    this.audio.cue('bastion', { at: _at.set(x, cover.y, z), part: 'impact' });
    this.shake(0.3, 0.4);
    this.combatKick(2.4);
    this.fireHint('bastion', 'Bastion. Stone stops steps, bolts and beams alike, until it breaks. Drag to draw where it stands.', 5200);
  }

  /** Replace the stand-in looks (#78). */
  setElementView(view: SurfaceView | null): void {
    this.elements.setView(view);
  }

  /** Harness surface (`__aurelith.elements`). */
  debugElements(): {
    /** Cells, patches, live shots and walls, reactions so far, statuses of everyone. */
    state: () => {
      cells: number;
      patches: number;
      /** Skills in the air. */
      shots: Array<{ art: string; team: string; x: number; y: number; z: number; power: number }>;
      met: number;
      covers: number;
      chips: number;
      heroSlow: number;
      hero: Record<string, number>;
      reactions: Record<string, number>;
      seen: ElementSystem['seen'];
      enemies: Array<{ id: number; kind: string; statuses: Record<string, number>; frozen: boolean; onIce: boolean }>;
    };
    /** The patches, and with a point what lies there. */
    surfaces: (x?: number, z?: number) => unknown;
    /** Paint an element on the ground. */
    paint: (element: ElementId, x: number, z: number, radius?: number, strength?: number, team?: 'dawn' | 'hollow') => unknown;
    /** Give an enemy (by id) or the hero (`'hero'`) a status; without one, read them. */
    status: (target: number | 'hero', status?: StatusId) => Record<string, number> | null;
    clear: () => void;
    /** The walls; with a point and a facing, raise one. */
    cover: (x?: number, z?: number, dirX?: number, dirZ?: number, width?: number) => unknown;
  } {
    const system = this.elements;
    return {
      state: () => ({
        cells: system.surfaces.cells,
        patches: system.surfaces.patchCount,
        shots: system.clash.shots.map((s) => ({ art: s.art, team: s.team, x: s.x, y: s.y, z: s.z, power: s.power })),
        met: system.clash.met,
        covers: system.cover.activeCount,
        chips: system.chips.shown,
        heroSlow: system.heroSlow,
        hero: system.statusesOf(system.hero),
        reactions: { ...system.counts },
        seen: system.seen,
        enemies: this.enemies.all.filter((e) => e.alive).map((e) => ({ id: e.id, kind: e.dummy?.type ?? e.kind, statuses: system.statusesOf(e.elements), frozen: e.frozen, onIce: e.onIce })),
      }),
      surfaces: (x, z) => {
        const patches = system.surfaces.patchInfo();
        if (x === undefined || z === undefined) return patches;
        return { patches, here: { ...system.surfaces.sample(x, z) }, contact: { ...system.surfaces.contact(x, z) } };
      },
      paint: (element, x, z, radius = 3, strength = 1, team = 'dawn') => {
        this.debugNeedsRender = true;
        return { ...system.surfaces.paint(element, x, z, radius, strength, { owner: team === 'dawn' ? 0 : 1, team, burn: (this.pilgrim?.stats.spellPower ?? 40) * 0.045 }) };
      },
      status: (target, status) => {
        if (target === 'hero') {
          if (status && STATUS_IDS.includes(status)) {
            system.hero[status].t = 3;
            system.hero[status].stacks = 1;
          }
          return system.statusesOf(system.hero);
        }
        const enemy = this.enemies.all.find((e) => e.id === target && e.alive);
        if (!enemy) return null;
        if (status && STATUS_IDS.includes(status)) system.give(enemy, status);
        return system.statusesOf(enemy.elements);
      },
      clear: () => {
        system.clear();
        this.debugNeedsRender = true;
      },
      cover: (x, z, dirX = 0, dirZ = 1, width) => {
        if (x !== undefined && z !== undefined) {
          system.raiseBastion(x, z, dirX, dirZ, width);
          this.debugNeedsRender = true;
        }
        return system.cover.covers
          .filter((c) => c.active)
          .map((c) => ({ id: c.id, kind: c.kind, team: c.team, owner: c.owner, x: c.x, z: c.z, standing: c.standing, life: c.life, segments: c.segments.slice(0, c.used).map((s) => ({ x: s.x, z: s.z, hp: s.hp, rise: s.rise, standing: s.standing })) }));
      },
    };
  }
}

const _at = new THREE.Vector3();
const _plan: WallPlan = { x: 0, z: 0, dirX: 0, dirZ: 1, width: 0 };
