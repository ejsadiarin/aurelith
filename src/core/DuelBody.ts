import * as THREE from 'three';
import type { Enemy } from '../game/Enemies';
import { DUEL, type Doing, type Fighter, type FighterBlow } from '../game/fighter';
import { STEERED } from '../combat/lastStep';
import { SKILL_ROLE, type LoadoutArt, type SkillArt } from '../game/loadout';
import { otherSide, type Duel, type DuelSide } from '../game/duel';
import type { Intent } from '../game/ai/rival';
import type { SpellId } from '../game/types';
import { slotActionFor } from '../game/loadout';
import { statusShare } from '../combat/elements/StatusChips';
import type { StatusId } from '../combat/elements/types';
import type { EffectChip } from '../ui/EffectRow';
import type { HeadSign } from '../ui/HeadRow';
import { emberOff } from '../visuals/vfx/arts/bladeArts';
import type { ActionId } from './bindings';
import { InputController } from './InputController';

/** Farther off than this a blow is a shot: a parry turns it aside, but nobody stands there to stagger (m). */
const ARMS_LENGTH = 5;
/** Falling no faster than this counts as being lifted, not dropped (m/s). */
const LIFT_LEAST = 1;

/** Skills that take their caster somewhere else. */
export const carriesOff = (art: SpellId): boolean => art in STEERED || SKILL_ROLE[art as SkillArt] === 'movement' || art === 'skyclap' || art === 'sunfall' || art === 'hundredfold' || art === 'step';

const _from = new THREE.Vector3();
const _to = new THREE.Vector3();

/** A key held down for a skill, as a pair of hands would. */
interface Pressing {
  art: LoadoutArt | null;
  t: number;
  hold: number;
  stage: 'key' | 'button' | 'held';
}

const STATES: readonly StatusId[] = ['frozen', 'burning', 'charged', 'chilled', 'soaked'];
/** #227: how a state shows on the whole body: its colour, and how much of it. */
const LOOK = {
  frozen: [0xcdeeff, 0.85],
  stunned: [0xffd15c, 0.5],
  burning: [0xff6a24, 0.55],
  rooted: [0x9dbb52, 0.5],
  charged: [0xffe24a, 0.45],
  chilled: [0x9fdcff, 0.6],
  soaked: [0x3f86b8, 0.45],
  slowed: [0x8fb4e8, 0.4],
} as const;
/** Ice and water say themselves that they slow. */
const CHILLY = (sign: HeadSign): boolean => sign.id === 'chilled' || sign.id === 'soaked' || sign.id === 'frozen';
const NO_LOOK = [0xffffff, 0] as const;

/**
 * #82: a hero as the other one of a duel meets them, on both sides: the player's
 * game and the rival are each one of these. Blows come in through `asFighter`, are
 * met by the hero's own guards, wards and evades, and are written down; `drive`
 * turns what a mind wants into the same presses the keys make.
 */
export class DuelBody extends InputController {
  protected duel: Duel | null = null;
  protected duelSide: DuelSide = 'player';
  /** The other fighter, among this one's enemies. */
  protected foe: Enemy | null = null;
  private taking: FighterBlow | null = null;
  private serial = 0;
  private lastDoing: string | null = null;
  private lastDoingAt = 0;
  private readonly doingNow: Doing = { phase: 'idle', id: null, serial: 0, left: 0 };

  readonly asFighter: Fighter = this.makeFighter();

  private makeFighter(): Fighter {
    const self = (): DuelBody => this;
    return {
      get name() { return self().fighterName(); },
      get pos() { return self().playerPos; },
      get facing() { return self().playerFacing; },
      get alive() { const p = self().pilgrim; return p !== null && !p.dead; },
      get hp() { return self().pilgrim?.hp ?? 0; },
      get maxHp() { return self().pilgrim?.stats.maxHp ?? 1; },
      get air() { return self().airborne ? Math.max(0, self().jumpOffset) : 0; },
      get airSpeed() { return self().airborne ? self().jumpVelocity : 0; },
      get doing() { return self().readDoing(); },
      struck: (blow) => this.struckBy(blow),
      burned: (amount, source) => this.burnedBy(amount, source),
      shielded: (ax, az, bx, bz, radius) => this.barrierAcross(ax, az, bx, bz, radius),
      moved: (dx, dz) => this.movedBy(dx, dz),
      lifted: (speed) => this.liftedBy(speed),
      held: (seconds) => (this.duel?.phase === 'fight' && !this.steadyFooting() && !this.wasShielded && this.stunHero(Math.min(DUEL.heldMost, seconds)) ? this.heldFor(this.mage.stunned) : 0),
      rooted: (seconds) => this.rootedBy(seconds),
      slowed: (factor, onIce) => {
        this.duelSlow = factor * (onIce ? 0.92 : 1);
      },
      passes: (covers) => this.passedBy(covers),
      outpaced: () => {
        if (this.duel?.phase === 'fight') this.lagLeft = DUEL.outpaced.seconds;
      },
    };
  }

  protected fighterName(): string {
    return this.pilgrim?.hero.name ?? '';
  }

  // ---- what lands on this fighter ---------------------------------------------------

  private struckBy(blow: FighterBlow): number {
    const { pilgrim, foe, duel } = this;
    if (!pilgrim || pilgrim.dead || !foe || duel?.phase !== 'fight') return 0;
    const before = pilgrim.hp + pilgrim.shield;
    const timely = this.perfectCount + this.parryCount;
    const { phase } = this.readDoing();
    // Plain blows go on all the time: only a skill of one's own is a risk worth counting.
    const skill = this.mage.action.id !== null && this.mage.action.id !== 'basic';
    _from.set(foe.pos.x, foe.pos.y + 1, foe.pos.z);
    const near = Math.hypot(foe.pos.x - this.playerPos.x, foe.pos.z - this.playerPos.z) < ARMS_LENGTH;
    this.taking = blow;
    this.struckWith = blow.source;
    this.elements.struckBy = blow.attack;
    // A shot has a shooter, not somebody within reach.
    this.enemies.shooter = near ? null : foe;
    this.strikingArt = blow.source;
    // #257: nothing held up stops a Cleave; only being gone does.
    this.unguarded = blow.source === 'cleave' && this.dodgeIframes <= 0 && pilgrim.invuln <= 0;
    if (this.unguarded && this.loseGuard()) this.showPlayerStatus('GUARD BROKEN');
    this.onPlayerHit(blow.amount * DUEL.damage * (DUEL.share[blow.source] ?? 1), blow.weight === 'heavy' || blow.weight === 'cataclysm', _from, near ? foe : undefined);
    this.enemies.shooter = null;
    this.elements.struckBy = null;
    this.strikingArt = null;
    this.unguarded = false;
    this.taking = null;
    const dealt = Math.max(0, before - pilgrim.hp - pilgrim.shield);
    const mine = duel.ledgers[this.duelSide];
    // A blow turned is an opening made.
    if (this.perfectCount + this.parryCount > timely) this.landedAt = this.elapsed;
    if (dealt > 0) {
      // #223: the rival shows a hit in white, one's own hero in red.
      this.mage.struck(this.duelSide === 'rival' ? 0xfff6e6 : 0xff4a38, blow.source === 'basic' ? 0.8 : 0.95);
      duel.ledgers[otherSide(this.duelSide)].hit(blow.source, dealt);
      mine.taken++;
      if (skill && (phase === 'windup' || phase === 'active' || phase === 'recovery')) mine.caughtOpen++;
    } else {
      mine.defended++;
      if (this.perfectCount + this.parryCount > timely) mine.perfect++;
    }
    return dealt;
  }

  // ---- a perfect dodge between two heroes (#259) ------------------------------------

  /** Two players share one clock: the world never slows in a duel. */
  protected override worldTimeScale(): number {
    return this.duel ? 1 : super.worldTimeScale();
  }

  private passedBy(covers: (x: number, y: number, z: number) => boolean): void {
    const { duel, foe, pilgrim } = this;
    if (duel?.phase !== 'fight' || !foe || !pilgrim || pilgrim.dead || !this.leapt(covers)) return;
    const mine = duel.ledgers[this.duelSide];
    this.perfectDodge(foe.pos);
    this.landedAt = this.elapsed;
    mine.defended++;
    mine.perfect++;
  }

  /** The dodger keeps the look and the sharpened next blow; whoever struck lags for a moment. */
  protected override perfectDodge(source: THREE.Vector3): void {
    const before = this.perfectCount;
    super.perfectDodge(source);
    if (!this.duel || this.perfectCount === before) return;
    this.foe?.fighter?.outpaced();
    this.spawnGhost(0xe6f2ff);
  }

  /** What last struck: whatever holds this fighter now came with it. */
  private struckWith = '';

  private heldFor(seconds: number): number {
    this.duel?.ledgers[otherSide(this.duelSide)].hold(this.struckWith, seconds);
    return seconds;
  }

  private burnedBy(amount: number, source: string): number {
    const { pilgrim, duel } = this;
    if (!pilgrim || pilgrim.dead || duel?.phase !== 'fight') return 0;
    const dealt = Math.min(amount, Math.max(0, pilgrim.hp - 1));
    pilgrim.hp -= dealt;
    if (dealt > 0) duel.ledgers[otherSide(this.duelSide)].hit(source, dealt, false);
    return dealt;
  }

  private movedBy(dx: number, dz: number): void {
    const p = this.playerPos;
    _to.copy(this.collideMove(p.x + dx, p.z + dz));
    p.x = _to.x;
    p.z = _to.z;
  }

  // ---- what they have and what they suffer, over the head and on the body (#227) ----

  private stunFull = 0;
  private readonly helping: EffectChip[] = [];
  private smoulders = 0;

  /** Troubles first, then what helps. */
  headSigns(out: HeadSign[]): void {
    out.length = 0;
    const { pilgrim } = this;
    if (!pilgrim || pilgrim.dead) return;
    const state = this.elements.hero;
    if (this.mage.stunned > 0) out.push({ id: 'stunned', bad: true, left: this.mage.stunned / this.stunFull });
    if (this.rootedNow) out.push({ id: 'rooted', bad: true, left: (this.rootedUntil - this.elapsed) / this.rootFull });
    for (const id of STATES) {
      const left = statusShare(state, id);
      if (left > 0) out.push({ id, bad: true, left });
    }
    if (this.lagLeft > 0) out.push({ id: 'slowed', bad: true, left: this.lagLeft / DUEL.outpaced.seconds });
    else if (this.duelSlow < 0.95 && !out.some(CHILLY)) out.push({ id: 'slowed', bad: true, left: 1 });
    this.helping.length = 0;
    this.effects(this.helping);
    for (const e of this.helping) if (e.pips === undefined) out.push({ id: e.id, bad: false, left: e.ring });
  }

  protected override updateVerbs(dt: number): void {
    super.updateVerbs(dt);
    this.lagLeft = Math.max(0, this.lagLeft - dt);
    const { mage } = this;
    this.stunFull = mage.stunned > 0 ? Math.max(this.stunFull, mage.stunned) : 0;
    const state = this.elements.hero;
    const [color, amount] = this.pilgrim?.dead ? NO_LOOK
      : statusShare(state, 'frozen') > 0 ? LOOK.frozen
      : mage.stunned > 0 ? LOOK.stunned
      : statusShare(state, 'burning') > 0 ? LOOK.burning
      : this.rootedNow ? LOOK.rooted
      : statusShare(state, 'charged') > 0 ? LOOK.charged
      : statusShare(state, 'chilled') > 0 ? LOOK.chilled
      : statusShare(state, 'soaked') > 0 ? LOOK.soaked
      : this.lagLeft > 0 || this.duelSlow < 0.95 ? LOOK.slowed
      : NO_LOOK;
    mage.wearState(color, amount);
    this.smoulders -= dt;
    if (this.smoulders > 0) return;
    this.smoulders = 0.13;
    const { x, y, z } = this.playerPos;
    const a = this.elapsed * 7.3;
    if (statusShare(state, 'burning') > 0) emberOff(this.vfx.matter, x + Math.cos(a) * 0.28, y + 0.4 + ((this.elapsed * 3.1) % 1) * 1.1, z + Math.sin(a) * 0.28);
  }

  // ---- held by the feet (#214) ----------------------------------------------------

  private rootedUntil = -1;
  private rootFull = 1;

  private rootedBy(seconds: number): boolean {
    if (!this.pilgrim || this.pilgrim.dead || this.duel?.phase !== 'fight' || this.pilgrim.invuln > 0 || this.steadyFooting()) return false;
    this.rootedUntil = Math.max(this.rootedUntil, this.elapsed + seconds);
    this.moveTarget = null;
    this.stopChase('cast');
    this.loco.halt();
    this.heldFor(seconds);
    this.rootFull = seconds;
    this.tellTrouble('rooted', seconds);
    return true;
  }

  protected get rootedNow(): boolean {
    return this.elapsed < this.rootedUntil;
  }

  protected override readMoveIntent(): ReturnType<InputController['readMoveIntent']> {
    const intent = super.readMoveIntent();
    if (this.rootedNow || this.slashHangs) intent.magnitude = 0;
    return intent;
  }

  protected override performEvade(dirX?: number, dirZ?: number): boolean {
    return this.rootedNow ? this.stuck() : super.performEvade(dirX, dirZ);
  }

  protected override jump(): void {
    if (this.rootedNow) this.stuck();
    else super.jump();
  }

  protected override castSpell(spell: Exclude<SpellId, 'bolt'>): void {
    if (this.rootedNow && carriesOff(spell)) this.stuck();
    else super.castSpell(spell);
  }

  /** When a skill of this one's last hurt the other (s). */
  private landedAt = -9;

  protected override applyHit(...hit: Parameters<InputController['applyHit']>): boolean {
    const before = this.debugHitCount;
    const killed = super.applyHit(...hit);
    if (this.debugHitCount > before && hit[3] !== 'bolt' && hit[3] !== 'basic' && !hit[3].startsWith('reaction:')) this.landedAt = this.elapsed;
    return killed;
  }

  protected get justLanded(): boolean {
    return this.elapsed - this.landedAt < 0.6;
  }

  private stuck(): false {
    this.audio.ui();
    this.showPlayerStatus('ROOTED');
    return false;
  }

  private liftedBy(speed: number): void {
    if (this.rootedNow) return;
    if (speed < LIFT_LEAST || this.leap || this.hang !== null || this.flight.active || this.steadyFooting()) return;
    if (!this.airborne) {
      this.airborne = true;
      this.airY = this.playerPos.y + 0.02;
      this.jumpFromY = this.airY;
      this.jumpWindup = 0;
      this.airJumpsUsed = 0;
    }
    // As far as it goes; no key was let go to trim it.
    this.jumpCut = true;
    this.jumpVelocity = Math.max(this.jumpVelocity, speed);
  }

  protected override blowLands(amount: number): number {
    return this.taking ? this.taking.land(amount) : super.blowLands(amount);
  }

  /** #214: between fighters the ground is no shelter: 1.9 s out of reach would undo the very blow that earned it. Holds have limits of their own (`StunGuard`). */
  protected override get canFall(): boolean {
    return this.duel === null;
  }

  protected override healShare(): number {
    return this.duel ? DUEL.mend : super.healShare();
  }

  protected override blowGrace(): number {
    return this.taking ? 0 : super.blowGrace();
  }

  protected override handlePlayerDeath(source: THREE.Vector3): void {
    if (!this.duel) {
      super.handlePlayerDeath(source);
      return;
    }
    // The round is lost, not the run.
    this.cancelAim();
    this.cancelCharge();
    this.cancelCleave();
    this.exitTidal();
    this.stopChase('dead');
    this.playerSpeed = 0;
    this.dash = null;
    this.hands.art = null;
  }

  // ---- what can be seen of this fighter ----------------------------------------------

  private readDoing(): Doing {
    const out = this.doingNow;
    const { id, phase, windup, time } = this.mage.action;
    let key: string | null = id;
    const coming = this.foe ? this.slashDue(Math.hypot(this.foe.pos.x - this.playerPos.x, this.foe.pos.z - this.playerPos.z)) : null;
    out.left = 0;
    out.id = id;
    if (this.mage.stunned > 0 || (this.mage.rootLocked && id === null)) out.phase = 'reel';
    else if (this.chargeState.active) {
      out.phase = 'windup';
      out.id = this.chargeState.spell;
      key = `charge:${out.id}`;
      out.left = 0.3;
    } else if (coming !== null) {
      // #257: the line hangs in the air, then flies: a wind-up until it is there.
      out.phase = 'windup';
      out.id = 'cleave';
      key = 'cleaving';
      out.left = coming;
    } else if (this.guard) {
      out.phase = 'guard';
      out.id = this.guard.id;
    } else if (this.dash && !this.dash.skill && !this.dash.quiet) out.phase = 'evade';
    else if (id === null || phase === 'done') out.phase = 'idle';
    else {
      out.phase = phase as 'windup' | 'active' | 'recovery';
      if (phase === 'windup') out.left = Math.max(0, windup - time);
      if (this.blade?.phase === 'hold') out.phase = 'guard';
    }
    // The same action begun again starts from the front.
    if (key !== this.lastDoing || (key !== null && key !== 'cleaving' && time < this.lastDoingAt - 1e-4)) this.serial++;
    this.lastDoing = key;
    this.lastDoingAt = time;
    out.serial = this.serial;
    return out;
  }

  // ---- hands ---------------------------------------------------------------------------

  protected readonly hands: Pressing = { art: null, t: 0, hold: 0, stage: 'key' };
  private readonly heldKeys = new Set<ActionId>();
  private drivenAim = new THREE.Vector3();
  protected driven = false;

  protected override held(action: ActionId): boolean {
    return this.driven ? this.heldKeys.has(action) : super.held(action);
  }

  /** Is that skill there to be pressed: off its cooldown and paid for? */
  protected canPress(art: SpellId): boolean {
    const { pilgrim } = this;
    return pilgrim !== null && !pilgrim.dead && pilgrim.cooldowns[art] <= 0 && pilgrim.mana >= this.costOf(art) && pilgrim.abilityUnlocked(art) && this.airAllows(art) && !(this.rootedNow && carriesOff(art)) && (art !== 'homeward' || this.arrowsOut() > 0);
  }

  /** The body is given to something that does not let go yet. */
  protected get occupied(): boolean {
    return this.slashHangs || this.hands.art !== null || this.blade !== null || this.mage.rootLocked || this.reeling() || !this.mage.action.cancelable || (this.dash !== null && !this.riding);
  }

  /** One frame of a mind's wishes, through the same doors as the keys and the mouse. */
  protected drive(want: Intent, dt: number): void {
    const keys = this.heldKeys;
    keys.clear();
    if (want.moveX !== 0 || want.moveZ !== 0) {
      // Forward is wherever the view would look.
      this.cameraYaw = Math.atan2(-want.moveX, -want.moveZ);
      keys.add('moveForward');
    }
    if (want.walk) keys.add('walk');
    const { foe } = this;
    this.drivenAim.set(want.aimX, this.world.heightAt(want.aimX, want.aimZ), want.aimZ);
    this.aimPoint = this.aimSurfaceOf = this.drivenAim;
    this.aimSurface.copy(this.drivenAim);
    // On the body when the cursor is over it, else on the ground.
    if (foe && Math.hypot(foe.pos.x - want.aimX, foe.pos.z - want.aimZ) < 1.2) this.aimSurface.y = foe.pos.y + foe.model.height * 0.55;

    const hands = this.hands;
    if (hands.art) {
      hands.t += dt;
      const action = this.pilgrim ? slotActionFor(this.pilgrim.loadout, hands.art) : null;
      if (action && hands.t < hands.hold) keys.add(action);
      if (hands.stage === 'key') {
        if (this.aiming?.spell === hands.art) {
          this.aimPointerDown();
          hands.stage = 'button';
        } else if (hands.t >= hands.hold) hands.art = null;
      } else if (hands.t >= hands.hold) {
        this.aimPointerUp();
        if (this.aiming && !this.aiming.wait) this.cancelAim();
        hands.art = null;
      }
    } else if (want.evade) {
      this.stopChase('dash');
      this.performEvade(want.evadeX, want.evadeZ);
    } else if (want.press && !this.reeling()) {
      hands.art = want.press;
      hands.t = 0;
      hands.hold = want.hold;
      hands.stage = 'key';
      const action = this.pilgrim ? slotActionFor(this.pilgrim.loadout, want.press) : null;
      if (action) keys.add(action);
      this.pressArt(want.press, '');
    } else if (want.basic && foe?.alive) {
      if (this.selectedEnemy !== foe) this.selectEnemy(foe);
      this.tryBasicAttack();
    }
  }

  protected letGo(): void {
    this.driven = false;
    this.heldKeys.clear();
    this.hands.art = null;
  }

  // ---- rounds ----------------------------------------------------------------------------

  /** Fresh for a round: health, Focus, cooldowns, nothing under way, standing at (x, z). */
  protected freshFor(x: number, z: number, facing: number): void {
    const { pilgrim } = this;
    if (!pilgrim) return;
    this.cancelAim();
    this.cancelCharge();
    this.cancelCleave();
    this.exitTidal();
    this.dropComing();
    this.hands.art = null;
    this.strikeQueue = [];
    this.pendingBeams = [];
    this.pendingNovas = [];
    this.pendingArts = [];
    this.scheduler.clear();
    this.resetVerbs();
    this.resetAnimeArts();
    this.resetControlArts();
    this.resetUltimateArts();
    this.resetBladeArts();
    this.moveTarget = null;
    this.dash = null;
    this.dashCooldown = 0;
    this.jumpOffset = 0;
    this.jumpVelocity = 0;
    this.airborne = false;
    this.hurtTimer = this.castTimer = this.heroFreeze = this.lagLeft = 0;
    this.duelSlow = 1;
    this.rootedUntil = -1;
    this.landedAt = -9;
    this.mage.stunned = 0;
    this.stunGuard.reset();
    pilgrim.respawn();
    pilgrim.invuln = 0;
    this.playerPos.set(x, this.world.heightAt(x, z), z);
    this.playerFacing = facing;
    this.mage.root.position.copy(this.playerPos);
    this.mage.setFacing(facing, true);
    this.resetLocomotion();
    this.mage.setTransparent(1);
    this.lastAlpha = 1;
    if (this.foe) this.selectEnemy(this.foe);
  }
}
