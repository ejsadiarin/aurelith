import * as THREE from 'three';
import { FAMILY, SECOND_DRAW, type WeaponFamily } from '../game/builds';
import { freeHandCast, type FreeHandCast } from '../combat/freeHand';
import type { UltimateId } from '../game/loadout';
import type { SpellId } from '../game/types';
import type { GameOptions } from './GameSupport';
import { HandArts } from './HandArts';

/**
 * The second weapon (#160). It lends its skills and nothing else: a skill only
 * it knows brings it out in a flash (`SECOND_DRAW`, the price of variety), and
 * once the skill is over the first weapon is back in the hand. Basics, guard,
 * evade, speed and stats never leave the first one (`Pilgrim`). Spells the free
 * hand can cast (`combat/freeHand`, #176) leave the first weapon where it is;
 * the same seconds are then their gathering.
 */

/** Seconds the second weapon stays out after its skill, so the next one of its own costs nothing. */
const LINGER = 0.55;
/** Seconds the first weapon takes to come back, when nothing hurries it. */
const RETURN = 0.3;
/** …and a free hand that gathered and has nothing to cast. */
const UNUSED = 0.12;
/** The flash as it changes hands, by weapon. */
const FLASH: Record<WeaponFamily, number> = {
  katana: 0x9ff5e6, longsword: 0xffe3a0, twinblades: 0xb8f7b0, greataxe: 0xff9a4a, spear: 0x8fdcff,
  staff: 0xffcf83, wand: 0xf4e9cf, runehands: 0xc9a6ff, bow: 0xe6dcc0,
};
const _at = new THREE.Vector3();

export class SecondHand extends HandArts {
  /** A skill waiting for its weapon, with the aim it was pressed with. */
  private coming: { spell: Exclude<SpellId, 'bolt'>; left: number; point: THREE.Vector3 | null; path: HandArts['skillShotPath']; wall: HandArts['wallLine'] } | null = null;
  private idle = 0;
  /** When the weapon in use was taken up. */
  private takenAt = -Infinity;

  protected override initBase(container: HTMLElement, options: GameOptions = {}): void {
    super.initBase(container, options);
    // Whatever is cast, the weapon that knows it is in the hand before the pose begins.
    this.disposers.push(this.events.on('cast', (event) => {
      if (event.source !== 'player' || !this.pilgrim) return;
      if (event.id === 'basic') this.takeUpWeapon(this.pilgrim.family);
      else if (event.id in this.pilgrim.cooldowns) this.weaponFor(event.id as SpellId);
    }));
  }

  /** Take up the weapon that casts `spell`; true when that is a change. `slow`: a free hand takes its time to gather. */
  private weaponFor(spell: SpellId, slow = false): boolean {
    const family = this.pilgrim?.wielder(spell);
    if (!family) return false;
    const free = this.freeCast(spell);
    if (!free) return this.takeUpWeapon(family);
    // A hand still warm from the last spell, or called away while it gathered: straight to the cast (#176).
    if (!this.mage.gathering) {
      const warm = this.mage.casting === family;
      this.idle = 0;
      this.mage.gather(free, family, SECOND_DRAW, !slow);
      if (!warm) this.announce(family);
    }
    return false;
  }

  /** #176: how the free hand casts `spell` while the first weapon is held, if it can. */
  private freeCast(spell: SpellId): FreeHandCast | null {
    const pilgrim = this.pilgrim;
    const family = pilgrim?.wielder(spell);
    if (!pilgrim || !family || family === pilgrim.family || this.mage.hand !== pilgrim.family) return null;
    return freeHandCast(pilgrim.family, family, spell);
  }

  private announce(family: WeaponFamily): void {
    this.mage.root.updateMatrixWorld(true);
    this.mage.staffOrb.getWorldPosition(_at);
    this.vfx.streakBurst(_at, FLASH[family], 0.55, 7);
    this.audio.cue(FAMILY[family].casting ? 'second_magic' : 'second_steel', { at: this.playerPos });
  }

  private takeUpWeapon(family: WeaponFamily, seconds = SECOND_DRAW): boolean {
    if (!this.mage.take(family, seconds)) return false;
    this.idle = 0;
    this.takenAt = this.elapsed;
    // Coming back is quiet: only a borrowed weapon announces itself.
    if (family !== this.pilgrim?.family) this.announce(family);
    return true;
  }

  protected override castSpell(spell: Exclude<SpellId, 'bolt'>): void {
    const pilgrim = this.pilgrim;
    // One at a time: what is on its way comes first.
    if (this.coming) return;
    const family = pilgrim?.wielder(spell);
    const borrowed = pilgrim && family && family !== pilgrim.family && family !== this.mage.casting;
    if (!borrowed || this.mode !== 'playing' || this.blade || this.ui.hasOpenPanel() || pilgrim.dead || !pilgrim.abilityUnlocked(spell) || pilgrim.cooldowns[spell] > 0 || pilgrim.mana < this.costOf(spell)) {
      super.castSpell(spell);
      // It did not go after all: the hand goes back to the weapon.
      if (this.mage.gathering && !this.chargeState.active) this.mage.endFree();
      return;
    }
    // A heavy art still holds the body: the skill's own buffer waits for it.
    if (this.mage.rootLocked || !this.mage.tryCancelAction()) {
      super.castSpell(spell);
      return;
    }
    this.coming = { spell, left: SECOND_DRAW, point: this.skillShotPoint?.clone() ?? null, path: this.skillShotPath, wall: this.wallLine };
    const free = this.freeCast(spell);
    if (free) {
      this.idle = 0;
      this.mage.gather(free, family, SECOND_DRAW);
      this.announce(family);
    } else if (this.takeUpWeapon(family)) this.mage.lead(spell);
  }

  protected override beginCharge(spell: Parameters<HandArts['beginCharge']>[0]): void {
    super.beginCharge(spell);
    if (this.chargeState.active && this.chargeState.spell === spell) this.weaponFor(spell, true);
  }

  protected override executeChargedSpell(spell: Parameters<HandArts['executeChargedSpell']>[0], ratio: number): boolean {
    const went = super.executeChargedSpell(spell, ratio);
    // #176: the same for a free hand that has not gathered yet.
    if (went && this.mage.gatherLeft > 0) this.mage.wait(this.mage.gatherLeft);
    // A charge let go at once: its weapon was still on the way.
    const since = this.elapsed - this.takenAt;
    if (went && since < SECOND_DRAW && this.mage.hand !== this.pilgrim?.family) this.mage.wait(SECOND_DRAW - since);
    return went;
  }

  /** #176: the haul on chains already cast is the same hand's. */
  protected override performAbility(...args: Parameters<HandArts['performAbility']>): ReturnType<HandArts['performAbility']> {
    if (args[0] === 'chains_yank') this.weaponFor('chains');
    return super.performAbility(...args);
  }

  /** An Ultimate has paid with the gauge: its weapon comes at once. */
  protected override releaseUltimate(id: UltimateId, aim: Parameters<HandArts['releaseUltimate']>[1]): void {
    this.weaponFor(id);
    super.releaseUltimate(id, aim);
  }

  /** Forget a skill on its way (death, a change of gear). */
  protected dropComing(): void {
    this.coming = null;
    this.mage.endFree();
  }

  /** Per frame while playing: let the waiting skill go, and put the second weapon back when it is done. */
  protected updateSecondHand(dt: number): void {
    const pilgrim = this.pilgrim;
    const next = this.coming;
    if (next) {
      next.left -= dt;
      if (!pilgrim || pilgrim.dead || this.mage.rootLocked) {
        this.coming = null;
        this.mage.endFree();
      }
      else if (next.left <= 0) {
        this.coming = null;
        const { skillShotPoint, skillShotPath, wallLine } = this;
        this.skillShotPoint = next.point;
        this.skillShotPath = next.path;
        this.wallLine = next.wall;
        try {
          this.castSpell(next.spell);
        } finally {
          this.mage.endLead();
          this.skillShotPoint = skillShotPoint;
          this.skillShotPath = skillShotPath;
          this.wallLine = wallLine;
        }
      }
      return;
    }
    if (!pilgrim || this.mage.casting === pilgrim.family) return;
    const busy = this.mage.action.id !== null || this.chargeState.active || this.blade !== null || this.guard !== null || this.cannon !== null || this.weaponAway;
    this.idle = busy ? 0 : this.idle + dt;
    // Gathered for nothing (a charge let go, a step that needs no pose): back to the weapon.
    if (this.idle < (this.mage.gathering ? UNUSED : LINGER) && !pilgrim.dead) return;
    if (this.mage.hand === pilgrim.family) this.mage.endFree();
    else this.takeUpWeapon(pilgrim.family, RETURN);
  }
}
