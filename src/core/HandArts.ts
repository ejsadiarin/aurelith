import { DUEL } from '../game/fighter';
import * as THREE from 'three';
import type { Enemy } from '../game/Enemies';
import type { SpellId } from '../game/types';
import { HANDS, stonePull } from '../combat/hands';
import { elsewhereCome, elsewhereGo, lodestoneHang, lodestoneHolds, lodestoneMarked, lodestoneSent, lodestoneShut, recoilBlast, recoilGather } from '../visuals/vfx/arts/handArts';
import { LAYER } from '../physics/Physics';
import { PLAYER_BOUNDS, distanceXZ } from './GameSupport';
import { WardArts } from './WardArts';

/**
 * Bare hands (#119): Elsewhere puts the hero behind them, Lodestone hangs like a
 * black hole and is sent off by a second cast (or taken by Elsewhere and set down
 * anywhere), Recoil drives them off. Numbers: `combat/hands`.
 */
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _way = { x: 0, z: 0, dirX: 0, dirZ: 1 };

/** Seconds the hand takes to send the stone off, or to set it down. */
const SENDS = 0.12;

type HandSkill = 'elsewhere' | 'lodestone' | 'recoil';
const isHand = (id: SpellId): id is HandSkill => id === 'elsewhere' || id === 'lodestone' || id === 'recoil';

export class HandArts extends WardArts {
  private push: { t: number; yaw: number } | null = null;
  /** Elsewhere was pressed with the cursor on the stone: it is the stone that goes, wherever the cursor is by then. Until when that holds. */
  private pointedAt = -Infinity;

  protected override castSpell(spell: Exclude<SpellId, 'bolt'>): void {
    const pilgrim = this.pilgrim;
    if (!pilgrim || !isHand(spell)) {
      super.castSpell(spell);
      return;
    }
    if (this.push) return;
    if (spell === 'elsewhere' && this.elapsed >= this.pointedAt) this.pointedAt = -Infinity;
    const aim = this.getAimTarget(spell, spell === 'elsewhere' ? HANDS.elsewhere.range : HANDS.lodestone.range).clone();
    // On the ball itself, Elsewhere takes the stone. An aimed one was set on it already.
    const at = this.stoneAt;
    const takes = spell === 'elsewhere' && at !== null && (this.elapsed < this.pointedAt || distanceXZ(aim, at) < 0.5 || (!this.skillShotPoint && this.stoneMarked()));
    const before = pilgrim.cooldowns[spell];
    super.castSpell(spell);
    if (!(before <= 0 && pilgrim.cooldowns[spell] > 0)) return;
    if (takes) this.takeStone();
    else if (spell === 'elsewhere') this.goElsewhere(aim);
    else if (spell === 'lodestone' && this.away) {
      this.setAway(false);
      this.mage.perform('gravity_repel');
      this.scheduler.schedule(SENDS, () => {
        if (!this.pilgrim || this.pilgrim.dead || this.mode !== 'playing') return;
        this.newStone('gather', aim);
        elsewhereCome(this.vfx.matter, this.vfx.kit, aim.x, this.stone!.at.y - HANDS.lodestone.height, aim.z, this.playerFacing);
        this.audio.cue('elsewhere', { at: aim, part: 'release' });
        this.audio.cue('lodestone', { at: aim, part: 'release' });
      });
    } else if (spell === 'lodestone' && this.stoneAt && pilgrim.repeatsLeft('lodestone') === 0) this.throwStone();
    else if (spell === 'lodestone') this.performAbility('chains', () => this.hangStone(aim));
    else {
      const p = this.playerPos;
      const yaw = distanceXZ(aim, p) > 0.2 ? Math.atan2(aim.x - p.x, aim.z - p.z) : this.playerFacing;
      this.playerFacing = yaw;
      this.mage.perform('gravity_repel');
      this.push = { t: 0, yaw };
      this.audio.cue('recoil', { at: p, part: 'release' });
    }
  }

  // ---- Elsewhere ---------------------------------------------------------------------------

  private goElsewhere(aim: THREE.Vector3): void {
    const h = HANDS.elsewhere;
    const p = this.playerPos;
    let on: Enemy | null = null;
    let best: number = h.pick;
    for (const enemy of this.enemies.all) {
      const d = distanceXZ(enemy.pos, aim) - enemy.radius;
      if (!enemy.alive || d >= best || distanceXZ(enemy.pos, p) > h.range + 3) continue;
      best = d;
      on = enemy;
    }
    let x = aim.x;
    let z = aim.z;
    let facing = distanceXZ(aim, p) > 0.2 ? Math.atan2(aim.x - p.x, aim.z - p.z) : this.playerFacing;
    if (on) {
      // On their far side, seen from here, and looking at their back.
      const yaw = distanceXZ(on.pos, p) > 0.2 ? Math.atan2(on.pos.x - p.x, on.pos.z - p.z) : this.playerFacing;
      const off = on.radius + h.behind;
      x = on.pos.x + Math.sin(yaw) * off;
      z = on.pos.z + Math.cos(yaw) * off;
      facing = yaw + Math.PI;
    }
    x = THREE.MathUtils.clamp(x, PLAYER_BOUNDS.xMin, PLAYER_BOUNDS.x);
    z = THREE.MathUtils.clamp(z, PLAYER_BOUNDS.zMin, PLAYER_BOUNDS.zMax);
    // Never into something solid: back towards where it began until there is room.
    for (let i = 0; i < 10 && this.blocked(x, z); i++) {
      x += (p.x - x) * 0.15;
      z += (p.z - z) * 0.15;
    }
    elsewhereGo(this.vfx.matter, this.vfx.kit, p.x, p.y, p.z);
    this.audio.cue('elsewhere', { at: p, part: 'release' });
    this.blinkTo(x, z, facing);
    elsewhereCome(this.vfx.matter, this.vfx.kit, p.x, p.y, p.z, facing);
    if (this.pilgrim) this.pilgrim.invuln = Math.max(this.pilgrim.invuln, 0.3);
    if (on) {
      // They lost sight of the hero.
      this.enemies.react(on, _dir.set(0, 0, 1), 0, 0, h.lost);
    }
    this.fireHint('elsewhere', 'Elsewhere. Aim at someone and you stand behind them. Twice in a row.', 4400);
  }

  private blocked(x: number, z: number): boolean {
    const y = this.world.groundAt(x, z, this.playerPos.y + 0.6) + 1;
    _a.set(x, y + 0.6, z);
    _b.set(x + 0.01, y, z);
    return this.world.physics.sphereCast(_a, _b, 0.45, LAYER.STATIC | LAYER.PROP | LAYER.MEMBER) < 1;
  }

  // ---- Lodestone ------------------------------------------------------------------------------

  /** Hung in the air (`hang`), sent off (`fly`), or set down again after Elsewhere took it (`gather`). */
  private stone: { phase: 'hang' | 'fly' | 'gather'; t: number; tick: number; hum: number; at: THREE.Vector3; dir: THREE.Vector3; flown: number; /** Seconds until the hand that sends it off is out; negative: nobody has called. */ called: number } | null = null;
  /** Elsewhere has it: the next cast sets it down. */
  private away = false;

  protected get stoneAt(): THREE.Vector3 | null {
    return this.stone?.phase === 'hang' ? this.stone.at : null;
  }

  /** The cursor is on the ball itself (it hangs, and can be taken away). */
  protected stoneMarked(): boolean {
    const at = this.stoneAt;
    if (!at || !this.pointerInside) return false;
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    return this.raycaster.ray.distanceToPoint(at) < HANDS.lodestone.pick;
  }

  /** From where and which way the hanging stone would go now: towards the cursor, away from the hero with the cursor on it. */
  protected stoneThrow(out: { x: number; z: number; dirX: number; dirZ: number }): boolean {
    const at = this.stoneAt;
    if (!at) return false;
    const p = this.playerPos;
    let dx = (this.aimPoint?.x ?? at.x) - at.x;
    let dz = (this.aimPoint?.z ?? at.z) - at.z;
    if (Math.hypot(dx, dz) < 0.7) {
      dx = at.x - p.x;
      dz = at.z - p.z;
    }
    const d = Math.hypot(dx, dz);
    out.x = at.x;
    out.z = at.z;
    out.dirX = d > 0.05 ? dx / d : Math.sin(this.playerFacing);
    out.dirZ = d > 0.05 ? dz / d : Math.cos(this.playerFacing);
    return true;
  }

  /** Cast again on the key itself: it hangs, and only waits to be told which way. */
  protected override quickRepeat(spell: SpellId): boolean {
    if (spell === 'lodestone') return !this.away && (this.pilgrim?.repeatsLeft(spell) ?? 0) > 0;
    return super.quickRepeat(spell);
  }

  private newStone(phase: 'hang' | 'gather', aim: THREE.Vector3): void {
    if (this.stone) this.shutStone();
    const at = aim.clone();
    at.y = this.world.heightAt(at.x, at.z) + HANDS.lodestone.height;
    this.stone = { phase, t: 0, tick: 0, hum: 1.6, at, dir: new THREE.Vector3(), flown: 0, called: -1 };
  }

  private hangStone(aim: THREE.Vector3): void {
    this.newStone('hang', aim);
    this.audio.cue('lodestone', { at: this.stone!.at, part: 'release' });
    // Everyone it holds feels it at once.
    for (const enemy of this.enemies.enemiesInRadius(this.stone!.at, HANDS.lodestone.radius)) {
      this.drawIn(enemy, this.stone!, 0);
      lodestoneHolds(this.vfx.kit, enemy.pos.x, this.world.heightAt(enemy.pos.x, enemy.pos.z), enemy.pos.z, enemy.radius);
    }
    this.fireHint('lodestone', `Lodestone. ${this.artKeyOf('lodestone')} again sends it off towards the cursor, with everyone it holds.`, 4800);
  }

  private throwStone(): void {
    const s = this.stone;
    if (!s || !this.stoneThrow(_way)) return;
    s.called = SENDS;
    s.dir.set(_way.dirX, 0, _way.dirZ);
    this.playerFacing = Math.atan2(s.dir.x, s.dir.z);
    this.mage.perform('gravity_repel');
  }

  private sendStone(s: NonNullable<HandArts['stone']>): void {
    s.phase = 'fly';
    s.t = s.tick = 0;
    lodestoneSent(this.vfx.matter, this.vfx.kit, s.at.x, s.at.y, s.at.z, s.dir.x, s.dir.z);
    this.audio.cue('lodestone_throw', { at: s.at, part: 'release' });
  }

  /** Elsewhere on the stone: it is gone, and Lodestone's key sets it down again. */
  private takeStone(): void {
    const s = this.stone;
    if (!s) return;
    this.stone = null;
    const foot = s.at.y - HANDS.lodestone.height;
    elsewhereGo(this.vfx.matter, this.vfx.kit, s.at.x, foot, s.at.z);
    this.vfx.kit.distort(s.at.x, s.at.y, s.at.z, 0.4);
    this.audio.cue('elsewhere', { at: s.at, part: 'release' });
    this.mage.perform('chains_yank');
    this.pointedAt = -Infinity;
    this.pilgrim?.renewRepeats('lodestone', HANDS.lodestone.waits);
    this.setAway(true);
    this.fireHint('lodestone-away', `The stone is elsewhere. ${this.artKeyOf('lodestone')} sets it down where you point, and everyone comes together there.`, 5200);
  }

  private setAway(on: boolean): void {
    if (this.away === on) return;
    this.away = on;
    this.ui.setSkillFace('lodestone', on ? 'lodestone-away' : null);
  }

  /** Elsewhere's key with the cursor on the stone: no aiming, it goes at once. True: that is what was meant. */
  protected callStone(): boolean {
    if (!this.takesStone()) return false;
    this.cancelAim();
    // Long enough for a second weapon to be on its way.
    this.pointedAt = this.elapsed + 0.6;
    this.castSpell('elsewhere');
    return true;
  }

  private stoneCalls = false;

  /** While the cursor is on it, Elsewhere's slot shows the stone, and its key stands beside the ball. */
  private showCall(on: boolean): void {
    if (on !== this.stoneCalls) {
      this.stoneCalls = on;
      this.ui.setSkillFace('elsewhere', on ? 'lodestone-away' : null);
    }
    const at = on ? this.stoneAt : null;
    const screen = at ? this.projectWorld(at.x, at.y + 1.15, at.z) : null;
    this.ui.setCallout(screen ? { x: screen.x, y: screen.y, key: this.artKeyOf('elsewhere'), text: 'Elsewhere' } : null);
  }

  private stepStone(dt: number): void {
    this.showCall(this.stoneAt !== null && this.takesStone());
    // Not set down in time: it is lost.
    if (this.away && this.pilgrim?.repeatsLeft('lodestone') === 0) this.setAway(false);
    const s = this.stone;
    if (!s || !this.pilgrim) return;
    const h = HANDS.lodestone;
    s.t += dt;
    if (s.phase === 'hang' && s.called >= 0 && (s.called -= dt) < 0) this.sendStone(s);
    if (s.phase === 'fly') {
      const step = Math.min(h.speed * dt, h.reach - s.flown);
      s.at.addScaledVector(s.dir, step);
      s.flown += step;
    }
    if (s.phase === 'fly' ? s.flown >= h.reach - 0.01 : s.called < 0 && s.t >= (s.phase === 'gather' ? h.gather : h.seconds)) {
      this.shutStone();
      return;
    }
    s.at.y = THREE.MathUtils.damp(s.at.y, this.world.heightAt(s.at.x, s.at.z) + h.height, 8, dt);
    const u = s.phase === 'fly' ? 1 : Math.min(1, s.t / 0.25);
    const marked = this.stoneCalls && s.phase === 'hang';
    lodestoneHang(this.vfx.matter, this.vfx.kit, s.at.x, s.at.y, s.at.z, (marked ? 0.75 : 0.55) * u, h.radius, s.at.y - h.height);
    if (marked) lodestoneMarked(this.vfx.kit, s.at.x, s.at.y, s.at.z);
    for (const enemy of this.enemies.enemiesInRadius(s.at, h.radius)) this.drawIn(enemy, s, dt);
    s.hum -= dt;
    if (s.hum <= 0) {
      s.hum = 1.6;
      this.audio.cue('lodestone_hum', { at: s.at, part: 'release' });
    }
    if (s.t < s.tick) return;
    s.tick += h.every;
    for (const enemy of this.enemies.enemiesInRadius(s.at, h.radius * 0.6)) this.handHit(enemy, h.tickDamage, 'light', 'lodestone');
    // Hanging, it only works at what is under it now and then.
    if (s.phase === 'hang' && Math.round(s.tick / h.every) % 4 !== 0) return;
    this.world.damageDestruction(_a.copy(s.at).setY(s.at.y - h.height + 0.6), 2.4, this.pilgrim.stats.spellPower * 0.5, { heavy: true, color: 0x7fbcff });
  }

  /** Is an aimed (or ready second) Elsewhere on the stone? */
  private takesStone(): boolean {
    const pilgrim = this.pilgrim;
    return pilgrim !== null && pilgrim.loadout.includes('elsewhere') && !pilgrim.resting('elsewhere') && pilgrim.abilityUnlocked('elsewhere') && this.stoneMarked();
  }

  /** The black hole: slowed at once, drawn slowly, then faster the nearer; a stone on its way takes them along. */
  private drawIn(enemy: Enemy, s: NonNullable<HandArts['stone']>, dt: number): void {
    const h = HANDS.lodestone;
    const hold = this.enemies.resistOf(enemy);
    const dx = s.at.x - enemy.pos.x;
    const dz = s.at.z - enemy.pos.z;
    const d = Math.hypot(dx, dz);
    enemy.slowFactor = Math.min(enemy.slowFactor, 1 - (1 - (enemy.fighter ? DUEL.stoneSlow : h.slow)) * Math.min(1, hold + 0.25));
    enemy.slowTimer = Math.max(enemy.slowTimer, 0.3);
    const gripped = s.phase === 'gather' || (s.phase === 'fly' && d < h.grip);
    const speed = (s.phase === 'gather' ? h.rush : gripped ? h.drag : stonePull(d, s.phase === 'fly' ? h.ramp : s.t)) * (enemy.fighter ? DUEL.stone : 1);
    if (d > 0.05) {
      const step = Math.min(Math.max(0, d - 0.9), speed * hold * dt);
      // Round it as they fall in, not straight at it.
      const round = gripped || d < h.core ? 0 : speed * hold * 0.3 * dt;
      enemy.pos.x += (dx / d) * step - (dz / d) * round;
      enemy.pos.z += (dz / d) * step + (dx / d) * round;
    }
    // #225: a hero at its heart keeps their hands and feet.
    if (!enemy.fighter && hold > 0.25 && (gripped || (d < h.core && s.t > 0.6))) enemy.staggerTimer = Math.max(enemy.staggerTimer, 0.2);
  }

  private shutStone(): void {
    const s = this.stone;
    if (!s) return;
    const h = HANDS.lodestone;
    this.stone = null;
    // Left hanging until its time was over: it rests from here on.
    if (s.phase === 'hang') this.pilgrim?.endRepeats('lodestone');
    lodestoneShut(this.vfx.matter, this.vfx.kit, s.at.x, s.at.y, s.at.z, h.radius);
    for (const enemy of this.enemies.enemiesInRadius(s.at, h.shutRadius)) {
      this.handHit(enemy, s.phase === 'gather' ? h.away : h.shut, 'heavy', 'lodestone');
      if (enemy.alive) this.enemies.react(enemy, _dir.set(0, 0, 1), 0, 3, h.hold);
    }
    this.elements.blast('lodestone', _a.copy(s.at).setY(s.at.y - h.height), h.shutRadius);
    this.world.damageDestruction(_a, h.shutRadius, (this.pilgrim?.stats.spellPower ?? 0) * h.shut, { heavy: true, color: 0x7fbcff, craterRadius: 2.2, craterDepth: 0.8, spare: this.footing() });
    this.world.breakRock(_a.copy(s.at), 3, this.footing());
    this.audio.cue('lodestone', { at: s.at, part: 'impact' });
    this.shake(0.45, 0.4);
  }

  /** Harness: the stone, and whether Elsewhere has it. */
  stoneState(): { phase: string; x: number; y: number; z: number; t: number } | 'away' | null {
    const s = this.stone;
    return this.away ? 'away' : s ? { phase: s.phase, x: s.at.x, y: s.at.y, z: s.at.z, t: s.t } : null;
  }

  // ---- Recoil ------------------------------------------------------------------------------------

  private stepPush(dt: number): void {
    const s = this.push;
    if (!s || !this.pilgrim) return;
    const h = HANDS.recoil;
    const p = this.playerPos;
    s.t += dt;
    const ux = Math.sin(s.yaw);
    const uz = Math.cos(s.yaw);
    const x = p.x + ux * 1.1;
    const y = p.y + 1.25;
    const z = p.z + uz * 1.1;
    this.playerFacing = s.yaw;
    if (s.t < h.tell) {
      recoilGather(this.vfx.matter, this.vfx.kit, x, y, z, s.t / h.tell);
      return;
    }
    this.push = null;
    recoilBlast(this.vfx.matter, this.vfx.kit, x, y, z, s.yaw, h.length, h.half);
    for (const enemy of this.enemies.all) {
      if (!enemy.alive || enemy.airHeight > 5) continue;
      const dx = enemy.pos.x - p.x;
      const dz = enemy.pos.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d - enemy.radius > h.length) continue;
      const off = Math.abs(Math.atan2(dx * uz - dz * ux, dx * ux + dz * uz));
      if (off > h.half + Math.atan2(enemy.radius, Math.max(0.6, d))) continue;
      const near = 1 - 0.4 * Math.min(1, d / h.length);
      this.handHit(enemy, h.damage * near, 'heavy', 'recoil');
      if (enemy.alive) this.enemies.react(enemy, _dir.set(d > 0.05 ? dx / d : ux, 0, d > 0.05 ? dz / d : uz), h.knock * near, 4, h.hold);
    }
    for (let i = 0; i < 10; i++) {
      // One before the hand, then three abreast, further and further out.
      const d = i === 0 ? 2.5 : 6 + Math.floor((i - 1) / 3) * 4.5;
      const a = s.yaw + (i === 0 ? 0 : (((i - 1) % 3) - 1) * h.half * 0.62);
      _a.set(p.x + Math.sin(a) * d, 0, p.z + Math.cos(a) * d);
      _a.y = this.world.heightAt(_a.x, _a.z);
      this.elements.mark('recoil', _a, 1.5 + d * 0.2);
      this.world.damageDestruction(_a, 1.6 + d * 0.16, this.pilgrim.stats.spellPower * h.damage, { heavy: true, color: 0xff7a66, craterRadius: d < 7 ? 1.7 : 0, craterDepth: 0.6, spare: this.footing() });
      this.world.breakRock(_b.copy(_a).setY(_a.y + 1.5), 2.6, this.footing());
    }
    this.audio.cue('recoil', { at: p, part: 'impact' });
    this.shake(0.65, 0.5);
    this.combatKick(6);
    this.fireHint('recoil', 'Recoil. Gather them with Lodestone first, then send them all one way.', 4400);
  }

  private handHit(enemy: Enemy, power: number, weight: 'light' | 'heavy', id: HandSkill): void {
    if (!enemy.alive || !this.pilgrim) return;
    const rolled = this.rollDamage(this.pilgrim.stats.spellPower * power);
    this.applyHit(enemy, rolled.damage, rolled.crit, id, weight);
  }

  // ---- time ----------------------------------------------------------------------------------------

  protected override updateBladeArts(dt: number): void {
    super.updateBladeArts(dt);
    if (!this.pilgrim || this.mode !== 'playing') return;
    if (this.pilgrim.dead) {
      this.stone = null;
      this.setAway(false);
      this.showCall(false);
      this.push = null;
      return;
    }
    this.stepStone(dt);
    this.stepPush(dt);
  }

  protected override resetBladeArts(): void {
    super.resetBladeArts();
    this.stone = null;
    this.setAway(false);
    this.showCall(false);
    this.push = null;
  }
}
