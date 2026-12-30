import { StunGuard } from '../combat/pace';
import * as THREE from 'three';
import { GUARDS, heldBlow, heldDone, isGuardSkill, parryRefund, towerBlow, towerDone, towerThrow, type GuardSkillId } from '../combat/guards';
import { fromFront } from '../combat/blades';
import { PARRY_STYLE } from '../combat/parryStyles';
import type { Shot } from '../combat/elements/clash';
import { FAMILY } from '../game/builds';
import { SPELLS } from '../game/content';
import type { Enemy } from '../game/Enemies';
import { GUARD_SLOT, slotActionFor } from '../game/loadout';
import type { SpellId } from '../game/types';
import { shieldBlock } from '../visuals/vfx/arts/bladeArts';
import { mirrorLand, mirrorRaise, mirrorStrike, parryRaise, parryStrike, TowerLight } from '../visuals/vfx/arts/guardArts';
import { towerThrown } from '../visuals/vfx/arts/shieldArts';
import type { EdgeElement } from '../combat/elements/table';
import { ShieldArts } from './ShieldArts';
import { keyLabel } from './bindings';
import { PLAYER_BOUNDS, distanceXZ } from './GameSupport';
import type { VerbsSnapshot } from './ActionVerbs';

/**
 * Guard skills (#97): Parry and Tower Guard with a shield (#221), Rune Mirror
 * for any caster. Cost and cooldown go through the shared
 * cast path; this layer holds the one guard that is up and meets the blow.
 * Numbers and rules: `combat/guards`.
 */

export interface Guard {
  id: GuardSkillId;
  /** When it went up (hero time). */
  at: number;
  /** Blows held so far. */
  blows: number;
  /** It has answered something (counted once for the gauge). */
  answered: boolean;
  /** Raised with its key down, so letting go lowers it. */
  keyed: boolean;
}

interface Returned {
  live: boolean;
  plate: number;
  target: Enemy | null;
  shot: Shot | null;
  t: number;
  readonly pos: THREE.Vector3;
  readonly to: THREE.Vector3;
}

/** How far before the feet a parry's blade passes over the ground (m). */
const PARRY_REACH = 2.2;

const _a = new THREE.Vector3();
const _dir = new THREE.Vector3();

export class GuardArts extends ShieldArts {
  protected guard: Guard | null = null;
  /** #104: Rune Mirror's pane (−1: none), Tower Guard's light, and what a parry's blade went through. */
  private pane = -1;
  private towerLight: TowerLight | null = null;
  private parryEdge: EdgeElement | null = null;
  private readonly returned: Returned[] = Array.from({ length: 6 }, () => ({ live: false, plate: -1, target: null, shot: null, t: 0, pos: new THREE.Vector3(), to: new THREE.Vector3() }));
  private lastGuardStyle: string | null = null;
  /** Where the pane was last rungAt (y = 0: not yet). */
  private readonly rungAt = new THREE.Vector3();
  private readonly tally = { parried: 0, turned: 0, returned: 0, blocked: 0, perfect: 0, broken: 0, through: 0 };

  // ---- stunned ---------------------------------------------------------------

  private readonly stunGuard = new StunGuard();

  /** Somebody stuns the hero: whatever they were about to do is gone, and for a moment they only reel. Again and again takes less and less. */
  protected stunHero(seconds: number): boolean {
    if (!this.pilgrim || this.pilgrim.dead || this.mode !== 'playing' || this.pilgrim.invuln > 0) return false;
    const held = this.stunGuard.take(seconds, this.elapsed);
    if (held <= 0) return false;
    const lost = this.blade?.id ?? this.chargeState.spell ?? this.mage.action.id;
    // One trouble at a time: a hold is not stretched by a body that lags.
    this.lagLeft = 0;
    this.loseAim();
    this.cancelCharge();
    this.stopChase('cast');
    this.moveTarget = null;
    this.loseCast(() => {
      this.dropBlade();
      this.mage.stun(held);
    });
    this.audio.hurt();
    this.tellTrouble('stunned', held, lost);
    return true;
  }

  protected reeling(): boolean {
    return this.mage.stunned > 0;
  }

  // ---- casting ---------------------------------------------------------------

  protected override castSpell(spell: Exclude<SpellId, 'bolt'>): void {
    if (this.reeling()) return;
    // #83: no guard without the spear in hand.
    if (isGuardSkill(spell) && this.emptyHanded()) return;
    const guard = this.guard;
    if (!isGuardSkill(spell)) {
      if (guard) {
        this.lowerGuard();
      }
      super.castSpell(spell);
      return;
    }
    if (guard) {
      // A shield raised from the hotbar comes down on a second press.
      if (guard.id === spell && !guard.keyed) this.lowerGuard();
      else this.audio.ui();
      return;
    }
    const pilgrim = this.pilgrim;
    if (!pilgrim || pilgrim.dead || this.mode !== 'playing' || this.ui.hasOpenPanel()) return;
    if (!pilgrim.abilityUnlocked(spell)) {
      super.castSpell(spell);
      return;
    }
    if (spell !== 'mirror') {
      if (this.shieldAway(spell)) return;
      if (!this.shieldWorn) {
        this.audio.ui();
        this.showPlayerStatus('NEEDS A SHIELD');
        this.ui.showTutorial(`${SPELLS[spell].name} needs a shield. Carry one as your second weapon: backpack (B).`, 4600);
        return;
      }
      if (spell === 'tower' && (this.flight.active || this.airborne)) {
        this.audio.ui();
        this.showPlayerStatus('NEEDS FOOTING');
        return;
      }
    }
    if (this.blade) {
      // A flurry can be left for a guard; other blade skills run their course.
      if (this.blade.id !== 'reed') {
        this.audio.ui();
        return;
      }
      this.dropBlade();
    }
    if (this.mage.rootLocked || !this.mage.tryCancelAction()) return;
    const yaw = Math.atan2(this.guardDirection(_dir).x, _dir.z);
    const before = pilgrim.cooldowns[spell];
    super.castSpell(spell);
    if (!(before <= 0 && pilgrim.cooldowns[spell] > 0)) return; // refused (cost)
    this.playerFacing = yaw;
    this.mage.setFacing(yaw, true);
    this.raise(spell);
  }

  private raise(id: GuardSkillId): void {
    const p = this.playerPos;
    const yaw = this.playerFacing;
    const action = this.pilgrim ? slotActionFor(this.pilgrim.loadout, id) : null;
    this.guard = { id, at: this.elapsed, blows: 0, answered: false, keyed: action !== null && this.held(action) };
    this.stopChase('cast');
    this.moveTarget = null;
    this.combatTimer = Math.max(this.combatTimer, 3);
    _dir.set(Math.sin(yaw), 0, Math.cos(yaw));
    if (id === 'parry') {
      this.lastGuardStyle = 'shield';
      this.mage.perform(PARRY_STYLE.anim);
      this.parryEdge = this.elements.takeUp(p.x, p.z, p.x + _dir.x * PARRY_REACH, p.z + _dir.z * PARRY_REACH);
      parryRaise(this.vfx, p, yaw, this.parryEdge, this.mage.hand, this.mage.rig);
      this.fireHint('parry', 'Parry. Hold the key. Meet the blow as it lands and they are stunned.', 4600);
    } else if (id === 'mirror') {
      this.lastGuardStyle = 'mirror';
      this.mage.perform('parry_ward');
      this.dropPane();
      this.rungAt.set(0, 0, 0);
      this.pane = mirrorRaise(this.vfx, p, yaw);
      this.fireHint('mirror', 'Rune Mirror. Hold the key. Raised just in time it sends the shot back.', 4600);
    } else {
      this.lastGuardStyle = 'tower';
      this.moveTarget = null;
      this.mage.perform('tower');
      (this.towerLight ??= new TowerLight(this.vfx)).raise(p, yaw);
      this.audio.cue('tower_set', { at: p });
      this.fireHint('tower', 'Tower Guard. Hold the key. Your back is open.', 4600);
    }
  }

  /** The pane goes out into light, wherever it was last rungAt. */
  private dropPane(): void {
    if (this.pane < 0) return;
    if (this.vfx.hex.standing(this.pane)) this.audio.cue('mirror_break', { at: this.playerPos });
    this.vfx.hex.end(this.pane, this.rungAt.y > 0 ? this.rungAt : null);
    this.pane = -1;
  }

  protected lowerGuard(broken = false): void {
    const guard = this.guard;
    if (!guard) return;
    this.guard = null;
    if (guard.id === 'mirror') {
      this.dropPane();
      this.pilgrim?.startCooldown('mirror', GUARDS.mirror.cooldown);
      if (this.mage.action.id === 'parry_ward') this.mage.abortActions();
    }
    if (guard.id === 'parry') {
      this.pilgrim?.startCooldown('parry', GUARDS.parry.cooldown);
      if (this.mage.action.id === PARRY_STYLE.anim) this.mage.abortActions();
    }
    if (guard.id === 'tower') {
      if (!broken && this.pilgrim && !this.pilgrim.dead && this.mode === 'playing' && !this.mage.rootLocked) this.throwOff(guard.blows);
      this.towerLight?.end(this.playerPos, this.playerFacing, broken);
      // The cooldown runs from when the shield comes down.
      this.pilgrim?.startCooldown('tower', GUARDS.tower.cooldown);
      if (this.mage.action.id === 'tower') this.mage.abortActions();
    }
  }

  /** #221: Tower Guard comes down: whoever stands before it is thrown off, the farther the more it took. */
  private throwOff(blows: number): void {
    const p = this.playerPos;
    const yaw = this.playerFacing;
    const far = towerThrow(blows);
    towerThrown(this.vfx, p.x, p.y, p.z, yaw, far / GUARDS.tower.throws.most);
    this.audio.cue('tower_throw', { at: p, gain: 0.7 + 0.1 * Math.min(4, blows) });
    for (const enemy of this.enemies.enemiesInRadius(p, GUARDS.tower.throws.reach)) {
      if (!fromFront(p.x, p.z, yaw, enemy.pos.x, enemy.pos.z)) continue;
      this.enemies.react(enemy, _dir.set(Math.sin(yaw), 0, Math.cos(yaw)), far, 0, 0.35);
    }
  }

  /** #97: seconds until a dropped custom parry key is explained (once). */
  private noticeIn = 7;

  private tellParryMoved(dt: number): void {
    if (this.noticeIn <= 0 || this.mode !== 'playing') return;
    this.noticeIn -= dt;
    if (this.noticeIn > 0) return;
    const key = this.settings.get().controls.parryNotice;
    if (!key) return;
    this.ui.showTutorial(`Parry is a skill now, so your parry key (${keyLabel(key)}) is free. Every weapon has a guard of its own: it is on ${this.keyOf('skill7')}.`, 9000);
    this.settings.set('controls.parryNotice', '');
  }

  /** #215: an older bar had more skills than there are keys now: what is not on it any more is named once. */
  private tellIn = 2.5;

  private tellLeftOut(dt: number): void {
    const left = this.pilgrim?.leftOut;
    if (!left || (left.arts.length === 0 && !left.second) || this.mode !== 'playing') return;
    this.tellIn -= dt;
    if (this.tellIn > 0) return;
    this.tellIn = 2.5;
    const arts = left.arts.map((art) => SPELLS[art].name).join(', ');
    const second = left.second ? ` ${FAMILY[left.second].name} is too big to carry second now, so it is back in the pack.` : '';
    this.ui.showTutorial(`Five skill keys now, and your guard on ${this.keyOf('skill7')}.${arts ? ` Without a key: ${arts}. You still know them:` : ''}${second}${arts ? ' ' : ' Change your bar in '}Constellation (K) → Loadout.`, 12000);
    left.arts.length = 0;
    left.second = null;
  }

  private updateGuard(dt: number): void {
    this.tellParryMoved(dt);
    this.tellLeftOut(dt);
    this.updateReturned(dt);
    if (this.pane >= 0) this.vfx.hex.place(this.pane, this.playerPos);
    const guard = this.guard;
    if (!guard) return;
    if (!this.pilgrim || this.pilgrim.dead || this.mode !== 'playing') {
      this.lowerGuard();
      return;
    }
    const since = this.elapsed - guard.at;
    if (guard.id !== 'tower') {
      const { id } = guard;
      const action = slotActionFor(this.pilgrim.loadout, id);
      if ((id === 'parry' && (this.mage.rootLocked || !this.shieldWorn)) || heldDone(id, since, guard.keyed && action !== null && this.held(action))) {
        this.lowerGuard();
        return;
      }
      if (id === 'mirror') this.vfx.hex.place(this.pane, this.playerPos, this.playerFacing);
      // A flinch from behind only hides the pose.
      else if (this.mage.action.id !== PARRY_STYLE.anim) this.mage.perform(PARRY_STYLE.anim);
      this.combatTimer = Math.max(this.combatTimer, 2);
    } else {
      // Knocked down: the shield is gone. A flinch from behind only hides the pose.
      if (this.mage.rootLocked || this.flight.active || !this.shieldWorn) {
        this.lowerGuard();
        return;
      }
      const action = this.pilgrim ? slotActionFor(this.pilgrim.loadout, 'tower') : null;
      const held = !guard.keyed || (action !== null && this.held(action));
      if (towerDone(since, held)) {
        this.lowerGuard();
        return;
      }
      if (this.mage.action.id !== 'tower') this.mage.perform('tower');
      this.combatTimer = Math.max(this.combatTimer, 2);
      this.towerLight?.update(dt, this.playerPos, this.playerFacing, (x, z) => this.world.heightAt(x, z));
    }
  }

  protected override loseGuard(): boolean {
    const had = this.guard !== null;
    this.lowerGuard(true);
    return super.loseGuard() || had;
  }

  // ---- what reaches the hero ----------------------------------------------------------

  protected override onPlayerHit(amount: number, heavy: boolean, source: THREE.Vector3, attacker?: Enemy): void {
    const guard = this.guard;
    if (guard && this.pilgrim && this.mode === 'playing') {
      const since = this.elapsed - guard.at;
      // A shot's archer; the blow itself came from where it rungAt.
      const shooter = this.enemies.shooter;
      if (guard.id !== 'tower' && this.heldTake(guard, since, heavy, source, attacker, shooter)) return;
      if (guard.id === 'tower' && this.towerTake(guard, since, heavy, source, attacker, shooter)) return;
    }
    super.onPlayerHit(amount, heavy, source, attacker);
  }

  /** The direction of a blow from the hero's feet (ahead when it has none). */
  private toward(from: THREE.Vector3): THREE.Vector3 {
    _dir.set(from.x - this.playerPos.x, 0, from.z - this.playerPos.z);
    if (_dir.lengthSq() < 1e-6) _dir.set(Math.sin(this.playerFacing), 0, Math.cos(this.playerFacing));
    return _dir.normalize();
  }

  private answered(guard: Guard): void {
    if (!guard.answered) this.parryCount++;
    guard.answered = true;
  }

  /** The blow is staggered back into its owner (a timed parry or a shield met as it goes up). */
  private breakAttacker(attacker: Enemy | undefined, dir: THREE.Vector3): void {
    if (attacker?.alive) {
      this.enemies.parried(attacker);
      this.feedback?.parry(attacker, dir.clone(), new THREE.Vector3(attacker.pos.x, attacker.pos.y + attacker.model.height * 0.6, attacker.pos.z));
    } else {
      this.feedback?.impact('parry', this.playerPos.clone().setY(this.playerPos.y + 1.2));
    }
  }

  private shove(dx: number, dz: number, distance: number, seconds: number): void {
    if (this.dash || this.flight.active || distance === 0) return;
    const from = this.playerPos.clone();
    const to = from.clone();
    to.x = THREE.MathUtils.clamp(from.x + dx * distance, PLAYER_BOUNDS.xMin, PLAYER_BOUNDS.x);
    to.z = THREE.MathUtils.clamp(from.z + dz * distance, PLAYER_BOUNDS.zMin, PLAYER_BOUNDS.zMax);
    this.dash = { from, to, t: 0, dur: seconds, keepFacing: true, quiet: true };
  }

  private parryTurn(source: THREE.Vector3, attacker?: Enemy): void {
    const pilgrim = this.pilgrim!;
    // It has done its work: both hands are free for the answer.
    this.lowerGuard();
    this.parryCount++;
    this.tally.parried++;
    const back = parryRefund(SPELLS.parry.cost, pilgrim.cooldowns.parry);
    pilgrim.mana = Math.min(pilgrim.stats.maxMana, pilgrim.mana + back.focus);
    pilgrim.cooldowns.parry = back.cooldown;
    pilgrim.invuln = Math.max(pilgrim.invuln, 0.3);
    const dir = this.toward(attacker?.pos ?? source);
    this.breakAttacker(attacker, dir);
    if (attacker?.alive) this.enemies.stun(attacker, GUARDS.parry.stun);
    if (attacker?.alive && this.parryEdge) {
      // #104: what the blade went through takes hold of whoever rungAt it.
      this.elements.edge = this.parryEdge;
      this.elements.onHit(attacker, 1, 'parry', 'light');
      this.elements.edge = null;
    }
    this.playerFacing = Math.atan2(dir.x, dir.z);
    this.mage.setFacing(this.playerFacing, true);
    parryStrike(this.vfx, this.playerPos, this.playerFacing, this.parryEdge, this.mage.hand, attacker?.alive ? attacker.pos : null);
    this.audio.parry(PARRY_STYLE.cue);
    this.shake(PARRY_STYLE.shake, 0.32);
    this.shove(dir.x, dir.z, PARRY_STYLE.move, 0.16);
    this.showPlayerStatus(PARRY_STYLE.label);
    this.ui.updateVitals(pilgrim, true);
  }

  /** #221: the first moment answers, the rest of it holds. True when the pane or the shield dealt with it. */
  private heldTake(guard: Guard, since: number, heavy: boolean, source: THREE.Vector3, attacker: Enemy | undefined, shooter: Enemy | null): boolean {
    const pilgrim = this.pilgrim!;
    const p = this.playerPos;
    const yaw = this.playerFacing;
    const from = shooter?.pos ?? attacker?.pos ?? source;
    const id = guard.id as 'parry' | 'mirror';
    const blow = heldBlow(id, since, fromFront(p.x, p.z, yaw, from.x, from.z), heavy, pilgrim.mana);
    if (blow === 'timed') {
      if (id === 'parry') this.parryTurn(source, attacker);
      else this.mirrorTurn(guard, source, attacker, shooter);
      return true;
    }
    if (blow === 'through') return false;
    const dir = this.toward(from);
    this.rungAt.set(p.x + dir.x * 0.95, p.y + 1.2, p.z + dir.z * 0.95);
    if (blow === 'break') {
      this.lowerGuard();
      this.showPlayerStatus('GUARD BROKEN');
      return false;
    }
    if (id === 'parry') {
      shieldBlock(this.vfx.matter, this.rungAt.x, this.rungAt.y, this.rungAt.z, yaw);
      this.audio.cue('tower_block', { at: p, gain: heavy ? 1.1 : 0.8 });
      this.shake(heavy ? 0.24 : 0.1, heavy ? 0.3 : 0.16);
    } else {
      this.vfx.hex.strike(this.pane, this.rungAt.x, this.rungAt.y, this.rungAt.z, heavy ? 1 : 0.7);
      this.audio.cue('ward_hit', { at: p });
    }
    guard.blows++;
    pilgrim.mana = Math.max(0, pilgrim.mana - blow.cost);
    this.tally.blocked++;
    this.combatTimer = Math.max(this.combatTimer, 3);
    this.showPlayerStatus('BLOCKED');
    this.ui.updateVitals(pilgrim, true);
    return true;
  }

  private mirrorTurn(guard: Guard, source: THREE.Vector3, attacker: Enemy | undefined, shooter: Enemy | null): void {
    const p = this.playerPos;
    const by = shooter ?? attacker;
    const dir = this.toward(by?.pos ?? source);
    const yaw = Math.atan2(dir.x, dir.z);
    this.answered(guard);
    this.pilgrim!.invuln = Math.max(this.pilgrim!.invuln, 0.12);
    this.playerFacing = yaw;
    this.vfx.hex.place(this.pane, p, yaw);
    this.rungAt.set(p.x + dir.x * 0.95, p.y + 1.2, p.z + dir.z * 0.95);
    mirrorStrike(this.vfx, this.pane, this.rungAt.x, this.rungAt.y, this.rungAt.z, yaw);
    this.audio.cue('mirror_ring', { at: p });
    this.shake(0.14, 0.2);
    if (shooter?.alive) {
      this.sendBack(shooter, _a.set(p.x + dir.x * 0.9, p.y + 1.15, p.z + dir.z * 0.9));
      this.showPlayerStatus('RETURNED');
      return;
    }
    this.tally.turned++;
    if (attacker?.alive) {
      this.enemies.react(attacker, dir.clone(), GUARDS.mirror.push, 0, 0);
      this.enemies.stun(attacker, GUARDS.mirror.stun);
    }
    this.showPlayerStatus('TURNED');
  }

  private sendBack(target: Enemy, from: THREE.Vector3): void {
    const r = this.returned.find((x) => !x.live);
    if (!r) return;
    r.live = true;
    r.target = target;
    r.pos.copy(from);
    r.to.set(target.pos.x, target.pos.y + target.model.height * 0.6, target.pos.z);
    r.t = 0;
    r.plate = this.vfx.hex.takeShot();
    this.vfx.hex.placeShot(r.plate, from);
    r.shot = this.elements.follow('mirror', from, 0.3);
  }

  private endReturned(r: Returned): void {
    r.live = false;
    this.vfx.hex.endShot(r.plate);
    this.elements.end(r.shot);
    r.shot = null;
    r.target = null;
  }

  private updateReturned(dt: number): void {
    for (const r of this.returned) {
      if (!r.live) continue;
      const target = r.target;
      if (target?.alive) r.to.set(target.pos.x, target.pos.y + target.model.height * 0.6, target.pos.z);
      r.t += dt;
      const left = r.pos.distanceTo(r.to);
      const step = GUARDS.mirror.speed * dt;
      r.pos.lerp(r.to, left > 0 ? Math.min(1, step / left) : 1);
      this.vfx.hex.placeShot(r.plate, r.pos);
      // A wall stops it; so does running out of time.
      if (!this.elements.carry(r.shot, r.pos) || r.t > 2 || !this.pilgrim) {
        this.endReturned(r);
        continue;
      }
      if (left > step + 0.3) continue;
      if (target?.alive) {
        const rolled = this.rollDamage(this.pilgrim.stats.spellPower * GUARDS.mirror.damage);
        this.applyHit(target, rolled.damage, rolled.crit, 'mirror', 'medium');
        if (target.alive) {
          this.enemies.react(target, _dir.copy(r.to).sub(this.playerPos).setY(0).normalize(), GUARDS.mirror.push, 0, 0);
          this.enemies.stun(target, GUARDS.mirror.stun);
        }
        this.tally.returned++;
      }
      mirrorLand(this.vfx, r.pos);
      this.audio.cue('mirror_ring', { at: r.pos, gain: 0.7 });
      this.endReturned(r);
    }
  }

  /** True when the shield dealt with it. */
  private towerTake(guard: Guard, since: number, heavy: boolean, source: THREE.Vector3, attacker: Enemy | undefined, shooter: Enemy | null): boolean {
    const pilgrim = this.pilgrim!;
    const p = this.playerPos;
    const yaw = this.playerFacing;
    const from = shooter?.pos ?? attacker?.pos ?? source;
    const blow = towerBlow(since, fromFront(p.x, p.z, yaw, from.x, from.z), heavy, pilgrim.mana);
    if (blow.kind === 'through') {
      this.tally.through++;
      return false;
    }
    if (blow.kind === 'break') {
      this.tally.broken++;
      this.audio.cue('tower_block', { at: p });
      this.audio.cue('mirror_break', { at: p, gain: 0.8 });
      this.lowerGuard(true);
      this.showPlayerStatus('GUARD BROKEN');
      return false;
    }
    const perfect = blow.kind === 'perfect';
    guard.blows++;
    this.towerLight?.strike(p, yaw, heavy, perfect);
    this.audio.cue('tower_block', { at: p, gain: heavy || perfect ? 1.2 : 0.85 });
    if (perfect) {
      this.tally.perfect++;
      this.answered(guard);
      pilgrim.invuln = Math.max(pilgrim.invuln, 0.2);
      const dir = this.toward(from);
      this.vfx.parryBreak(p, dir, PARRY_STYLE.spark);
      this.breakAttacker(attacker, dir);
      this.showPlayerStatus('PERFECT GUARD');
      this.shake(0.22, 0.3);
    } else {
      this.tally.blocked++;
      pilgrim.mana = Math.max(0, pilgrim.mana - blow.cost);
      if (blow.push > 0) this.shove(-Math.sin(yaw), -Math.cos(yaw), blow.push, 0.18);
      this.showPlayerStatus('BLOCKED');
      this.shake(heavy ? 0.3 : 0.12, heavy ? 0.35 : 0.18);
    }
    this.combatTimer = Math.max(this.combatTimer, 3);
    this.ui.updateVitals(pilgrim, true);
    return true;
  }

  // ---- the hero meanwhile ---------------------------------------------------------

  protected override updateBladeArts(dt: number): void {
    super.updateBladeArts(dt);
    this.updateGuard(dt);
  }

  protected override resetBladeArts(): void {
    super.resetBladeArts();
    this.guard = null;
    for (const r of this.returned) if (r.live) this.endReturned(r);
    this.pane = -1;
    this.towerLight?.drop();
    this.vfx.clearGuardLight();
  }

  /** Parry and the raised shield hold the hero to them; the pane does not. */
  private get committed(): boolean {
    return this.guard?.id === 'parry' || this.guard?.id === 'tower';
  }

  protected override speedScale(): number {
    const guard = this.guard;
    const scale = guard ? GUARDS[guard.id].walk : 1;
    return super.speedScale() * scale;
  }

  protected override holdsFacing(): boolean {
    return this.guard !== null || super.holdsFacing();
  }

  protected override updateFacing(dt: number): void {
    super.updateFacing(dt);
    const guard = this.guard;
    if (!guard) return;
    // The shield follows the cursor, slowly enough to be got behind.
    const at = this.aimPoint ?? this.uncursored()?.pos;
    if (at && distanceXZ(at, this.playerPos) > 0.6) {
      const want = Math.atan2(at.x - this.playerPos.x, at.z - this.playerPos.z);
      const turn = Math.atan2(Math.sin(want - this.playerFacing), Math.cos(want - this.playerFacing));
      const most = GUARDS[guard.id].turn * dt;
      this.playerFacing += THREE.MathUtils.clamp(turn, -most, most);
    }
    this.mage.setFacing(this.playerFacing, false);
  }

  protected override tryBasicAttack(): boolean {
    return this.committed ? false : super.tryBasicAttack();
  }

  protected override freeAttack(): boolean {
    return this.committed ? false : super.freeAttack();
  }

  protected override performEvade(dirX?: number, dirZ?: number): boolean {
    const gone = super.performEvade(dirX, dirZ);
    if (gone) this.lowerGuard();
    return gone;
  }

  protected override jump(): void {
    if (!this.committed) super.jump();
  }

  protected override beginCharge(spell: Parameters<ShieldArts['beginCharge']>[0]): void {
    this.lowerGuard();
    super.beginCharge(spell);
  }

  protected override beginCleave(): void {
    this.lowerGuard();
    super.beginCleave();
  }

  protected override castUltimate(): void {
    this.lowerGuard();
    super.castUltimate();
  }

  /** `__aurelith.verbs.parry()`: the guard this weapon has. */
  protected override performParry(): void {
    const guard = this.pilgrim?.loadout[GUARD_SLOT];
    if (guard) this.castSpell(guard);
  }

  protected override verbsSnapshot(): VerbsSnapshot {
    const guard = this.guard;
    const window = guard?.id === 'parry' ? Math.max(0, GUARDS.parry.window - (this.elapsed - guard.at)) : 0;
    return { ...super.verbsSnapshot(), parry: { window, cooldown: this.pilgrim?.cooldowns.parry ?? 0, parries: this.parryCount, style: this.lastGuardStyle } };
  }

  /** Harness surface (`__aurelith.guards`). */
  debugGuards(): {
    /** Stun the hero, as a rival's Rune Mirror would. */
    stunHero: (seconds?: number) => boolean;
    /** Stun an enemy as Rune Mirror does. */
    stun: (id: number, seconds?: number) => boolean;
    state: () => { up: { id: string; since: number; blows: number } | null; tally: GuardArts['tally']; returning: number };
  } {
    return {
      stunHero: (seconds = GUARDS.mirror.stun) => this.stunHero(seconds),
      stun: (id, seconds = GUARDS.mirror.stun) => {
        const enemy = this.enemies.all.find((e) => e.id === id);
        return enemy ? this.enemies.stun(enemy, seconds) : false;
      },
      state: () => ({
        up: this.guard ? { id: this.guard.id, since: this.elapsed - this.guard.at, blows: this.guard.blows } : null,
        tally: { ...this.tally },
        returning: this.returned.filter((r) => r.live).length,
      }),
    };
  }
}
