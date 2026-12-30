import * as THREE from 'three';
import { CLEAVE, halfAt, slashHeight, slashMeets, slashOf, type Sight, type Slash } from '../combat/cleave';
import type { StrokeSample } from '../destruction/SliceField';
import type { Enemy } from '../game/Enemies';
import type { SpellId } from '../game/types';
import type { BladePose, CleaveBlade } from '../visuals/vfx/CleaveBlade';
import { CleaveInk } from '../ui/CleaveInk';
import { slashEnd, slashFly, slashGather, slashHang, slashLoose } from '../visuals/vfx/arts/cleaveArts';
import { UltimateArts } from './UltimateArts';

/** Least stroke on the screen (px). */
const MIN_PIXELS = 36;
/** What it passes is cut in bands of this depth (m), looked at every so far across. */
const BAND = 1.8;
const ACROSS = 0.6;
const MOST_ACROSS = 48;
/** The ground is scored this often along the way (m). */
const SCORE = 3.2;
/** Bodies cut in two by one slash; the rest fall as usual. */
const SEVERED = 6;

interface Flight extends BladePose {
  t: number;
  sent: boolean;
  slash: Slash;
  /** As it hung. */
  first: Slash;
  /** How far it has flown, been cut and scored the ground (m). */
  head: number;
  cut: number;
  scored: number;
  /** Rise of its way, metres a metre. */
  climb: number;
  startY: number;
  beat: number;
  struck: Set<number>;
  sliced: Set<string>;
  severed: number;
}

const _at = new THREE.Vector3();
const _eye = new THREE.Vector3();
const _dir = new THREE.Vector3();

/**
 * #257: Cleave, a layer over the Ultimates. In play it is one straight line,
 * drawn within `CLEAVE.window`; it hangs in the world for `CLEAVE.tell` and
 * then flies, cutting what it passes. The free line (#55), which cuts at once
 * whatever lies under it, is left to the Training Grounds (`freehand`).
 */
export class CleaveArts extends UltimateArts {
  private drawLeft = 0;
  private cleaving: Flight | null = null;
  /** Harness: the free line outside the Training Grounds as well. */
  protected freeForced = false;
  private readonly ink = new CleaveInk();
  private gatherBeat = 0;
  private lastSlash: { roll: number; length: number; flown: number; struck: number; severed: number; cuts: number } | null = null;

  /** Is the free line drawn instead? `TrainingMode` has the switch. */
  protected freehand(): boolean {
    return this.freeForced;
  }

  // ---- drawing ---------------------------------------------------------------------

  protected override beginCleave(): void {
    super.beginCleave();
    if (!this.cleave.armed) return;
    this.drawLeft = CLEAVE.window;
    this.ink.reset();
    this.gatherBeat = 0;
    this.audio.cue('cleave_gather', { at: this.playerPos });
    this.ui.setCleaveLeft(this.freehand() ? null : 1);
  }

  protected override appendCleavePoint(event: PointerEvent): void {
    if (this.freehand()) {
      super.appendCleavePoint(event);
      return;
    }
    if (!this.cleave.drawing || event.pointerId !== this.cleave.pointer) return;
    // One straight line, from where the hand went down to where it is.
    this.cleave.screen[1] = { x: event.clientX, y: event.clientY };
    this.drawCleaveOverlay();
  }

  protected override finishCleaveStroke(): void {
    if (this.freehand()) {
      super.finishCleaveStroke();
      return;
    }
    if (!this.cleave.drawing || this.mode !== 'playing' || this.ui.hasOpenPanel()) return;
    const [a, b] = this.cleave.screen;
    const slash = a && b ? slashOf(a, b, this.sight(), MIN_PIXELS) : null;
    if (!slash) {
      this.cancelCleaveStroke();
      this.showPlayerStatus('DRAW A LONGER LINE');
      return;
    }
    const [aim] = this.strokeSamples([{ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }]);
    this.cancelCleave();
    if (!this.resonance.full) {
      this.showPlayerStatus('RESONANCE NOT FULL');
      return;
    }
    this.launchUltimate('cleave', () => this.hangSlash(slash, aim));
  }

  protected override drawCleaveOverlay(): void {
    // `paint` draws every frame while it is armed; this one only wipes.
    if (!this.cleave.armed) this.cleaveCtx?.clearRect(0, 0, window.innerWidth, window.innerHeight);
  }

  private paint(left: number, dt: number): void {
    const ctx = this.cleaveCtx;
    if (!ctx) return;
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    this.ink.draw(ctx, this.cleave.screen, left, dt);
  }

  /** How large a line on the screen is where the slash will hang: in front of the hero. */
  private sight(): Sight {
    this.camera.getWorldDirection(_dir);
    const p = this.playerPos;
    const depth = (p.x - this.camera.position.x) * _dir.x + (p.y + 1.1 - this.camera.position.y) * _dir.y + (p.z - this.camera.position.z) * _dir.z + CLEAVE.ahead;
    return { height: window.innerHeight, tan: Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)), depth: Math.max(2, depth) };
  }

  private stepDrawing(dt: number): void {
    if (!this.cleave.armed) return;
    const free = this.freehand();
    // Everybody sees that something is being drawn: the air round the caster is pulled in.
    this.gatherBeat += dt;
    if (this.gatherBeat > 0.09) {
      this.gatherBeat = 0;
      slashGather(this.vfx.matter, this.playerPos.x, this.playerPos.y, this.playerPos.z, free ? 0.4 : 1 - Math.max(0, this.drawLeft) / CLEAVE.window);
    }
    if (free) {
      this.paint(1, dt);
      return;
    }
    this.drawLeft -= dt;
    this.paint(Math.max(0, this.drawLeft / CLEAVE.window), dt);
    this.ui.setCleaveLeft(Math.max(0, this.drawLeft / CLEAVE.window));
    if (this.drawLeft > 0) return;
    // Time is up: what has been drawn goes off; nothing drawn costs nothing.
    if (this.cleave.drawing) this.finishCleaveStroke();
    if (this.cleave.armed) this.cancelCleave();
  }

  // ---- the slash -------------------------------------------------------------------

  /** The line stands in the world, in front of whoever drew it. */
  protected hangSlash(slash: Slash, aim: { x: number; y: number; z: number; hit: number }): void {
    if (!this.pilgrim) return;
    const { x, z } = this.playerPos;
    const yaw = Math.atan2(aim.x - x, aim.z - z);
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const sx = x + fx * CLEAVE.ahead;
    const sz = z + fz * CLEAVE.ahead;
    const height = slashHeight(slash);
    const startY = this.playerPos.y + height;
    // Aimed at the ground or at somebody, it flies over the ground there; aimed up at a thing, it goes there.
    const far = Math.max(4, Math.hypot(aim.x - x, aim.z - z));
    const targetY = Math.max(this.world.heightAt(aim.x, aim.z) + height, aim.hit === 2 ? aim.y : -Infinity);
    this.moveTarget = null;
    this.playerFacing = yaw;
    this.mage.abortActions();
    this.dropSlash();
    this.cleaving = {
      t: 0, sent: false, slash: { ...slash }, first: slash, yaw, roll: slash.roll, half: slash.half, x: sx, y: startY, z: sz, head: 0, cut: 0, scored: 0,
      climb: THREE.MathUtils.clamp((targetY - startY) / far, -0.6, 0.6), startY, beat: 0, struck: new Set(), sliced: new Set(), severed: 0,
    };
    this.lastSlash = { roll: slash.roll, length: slash.half * 2, flown: 0, struck: 0, severed: 0, cuts: 0 };
    this.combatTimer = 6;
    slashHang(this.vfx.matter, this.cleaving, CLEAVE.tell);
    this.audio.cue('cleave_line', { at: this.playerPos });
    this.ui.pulseSpell('cleave');
  }

  /** The line hangs: whoever drew it stands by it until it flies. */
  protected get slashHangs(): boolean {
    return this.cleaving !== null && !this.cleaving.sent;
  }

  protected override castSpell(spell: Exclude<SpellId, 'bolt'>): void {
    if (!this.slashHangs) super.castSpell(spell);
  }

  private stepSlash(dt: number): void {
    const f = this.cleaving;
    if (!f || !this.pilgrim) return;
    if (!f.sent && this.pilgrim.dead) {
      this.dropSlash();
      return;
    }
    const before = f.t;
    f.t += dt;
    if (!f.sent) {
      this.playerFacing = f.yaw;
      this.mage.setFacing(f.yaw, false);
      // The body draws so that the blade is out as the line goes.
      const swing = CLEAVE.tell - 0.14;
      if (before < swing && f.t >= swing) this.performAbility('cleave', () => undefined);
      this.cleaveBlade.pose(f, Math.min(1, f.t / 0.12), 0, dt);
      if (f.t < CLEAVE.tell) return;
      f.sent = true;
      _at.set(f.x, f.y, f.z);
      this.events.emit('cast', { id: 'cleave', source: 'player', point: _at.clone() });
      slashLoose(this.vfx.matter, f);
      this.audio.cast('beam');
      this.shake(0.5, 0.4);
      this.combatKick(6);
      return;
    }
    const fx = Math.sin(f.yaw);
    const fz = Math.cos(f.yaw);
    const from = f.head;
    f.head = Math.min(CLEAVE.range, f.head + CLEAVE.speed * dt);
    f.half = f.slash.half = halfAt(f.first, f.head);
    const step = f.head - from;
    f.x += fx * step;
    f.z += fz * step;
    const soil = this.world.heightAt(f.x, f.z);
    // It follows its line, but never sinks into the land.
    f.y = Math.max(f.startY + f.climb * f.head, soil + slashHeight(f.slash));
    _at.set(f.x, f.y, f.z);
    this.cleaveBlade.pose(f, 1, Math.min(3 + f.half * 0.4, f.head * 0.6), dt);
    slashFly(this.vfx.matter, f, soil, f.beat++);
    const damage = this.pilgrim.stats.spellPower * CLEAVE.damage;
    // No wall and no guard holds it (#257): what has been raised in its way comes down first.
    // From the caster's own feet on: nobody is safe by standing close.
    const swept = from === 0 ? step + CLEAVE.ahead : step;
    this.elements.sever(f, f.slash, swept);
    this.strikeSlash(f, swept, damage, fx, fz);
    while (f.cut + BAND <= f.head) {
      f.cut += BAND;
      this.cutBand(f, fx, fz);
    }
    while (f.scored + SCORE <= f.head) {
      f.scored += SCORE;
      this.scoreGround(f, soil, damage, fx, fz);
    }
    if (this.lastSlash) Object.assign(this.lastSlash, { length: f.half * 2, flown: f.head, struck: f.struck.size, severed: f.severed });
    if (f.head < CLEAVE.range) return;
    slashEnd(this.vfx.matter, f, soil);
    this.dropSlash();
  }

  /** Whoever it went through in this step, once each. */
  private strikeSlash(f: Flight, step: number, damage: number, fx: number, fz: number): void {
    for (const enemy of this.enemies.all) {
      if (!enemy.alive || f.struck.has(enemy.id)) continue;
      const dx = enemy.pos.x - f.x;
      const dz = enemy.pos.z - f.z;
      const along = dx * fx + dz * fz;
      if (along > enemy.radius || along < -step - enemy.radius) continue;
      const feet = enemy.model.root.position.y;
      // To the right of somebody who looks along the flight.
      if (!slashMeets(f.slash, dz * fx - dx * fz, enemy.radius, feet - f.y, feet + enemy.model.height - f.y)) continue;
      f.struck.add(enemy.id);
      // Between heroes luck has no part in it: with a critical blow it would be the whole of somebody's health.
      const rolled = enemy.fighter ? { damage, crit: false } : this.rollDamage(damage);
      const killed = this.applyHit(enemy, rolled.damage, rolled.crit, 'cleave', 'heavy');
      this.cutBody(f, enemy, killed, fx, fz);
      if (enemy.alive) this.enemies.react(enemy, _dir.set(fx, 0, fz), 1.2, 3, 0.7);
      this.audio.impact(true);
      this.shake(0.4, 0.3);
    }
  }

  private cutBody(f: Flight, enemy: Enemy, killed: boolean, fx: number, fz: number): void {
    const samples = this.band(f, fx, fz);
    if (!killed) this.scarAlongStroke(enemy, samples, _eye);
    else if (f.severed < SEVERED && this.severAlongStroke(enemy, samples, _eye)) f.severed++;
  }

  /** Points all over the slash and a little behind it, and `_eye` in its plane: what the cutter calls a stroke. */
  private band(f: Flight, fx: number, fz: number): StrokeSample[] {
    const cos = Math.cos(f.roll);
    const sin = Math.sin(f.roll);
    const n = Math.max(3, Math.min(MOST_ACROSS, Math.ceil((f.half * 2) / ACROSS)));
    const out: StrokeSample[] = [];
    for (let row = 0; row < 2; row++) {
      const back = (row * BAND) / 2;
      for (let i = 0; i <= n; i++) {
        const u = (row ? n - i : i) / n;
        const s = (u * 2 - 1) * f.half;
        out.push({ x: f.x - fz * cos * s - fx * back, y: f.y + sin * s, z: f.z + fx * cos * s - fz * back, hit: 2 });
      }
    }
    _eye.set(f.x - fx * 9, f.y, f.z - fz * 9);
    return out;
  }

  private cutBand(f: Flight, fx: number, fz: number): void {
    const cuts = this.world.sliceStroke(this.band(f, fx, fz), _eye, f.sliced);
    if (this.lastSlash) this.lastSlash.cuts += cuts;
  }

  /** Where its lower end runs along the ground, the ground carries the line; what stands there breaks a breath later. */
  private scoreGround(f: Flight, soil: number, damage: number, fx: number, fz: number): void {
    const sin = Math.sin(f.roll);
    const tilted = Math.abs(sin) > 0.3;
    const low = tilted ? THREE.MathUtils.clamp((soil - f.y) / sin, -f.half, f.half) : 0;
    const x = f.x - fz * Math.cos(f.roll) * low;
    const z = f.z + fx * Math.cos(f.roll) * low;
    const p = new THREE.Vector3(tilted ? x : f.x, soil, tilted ? z : f.z);
    p.y = this.world.heightAt(p.x, p.z);
    this.scheduler.schedule(0.05, () => {
      if (this.mode !== 'playing') return;
      this.world.damageDestruction(p, tilted ? 1.8 : 2.4, damage * 0.6, { heavy: true, color: 0xffe9c9, craterRadius: tilted ? 1.3 : 0, craterDepth: 1.1, spare: this.footing() });
    });
  }

  private dropSlash(): void {
    if (this.cleaving) this.cleaveBlade.end();
    this.cleaving = null;
  }

  // ---- against a fighter (#257) ----------------------------------------------------

  /** Seconds until the slash gets to somebody `far` metres away; null when none is on its way. */
  protected slashDue(far: number): number | null {
    const f = this.cleaving;
    if (!f) return null;
    const way = far - CLEAVE.ahead - f.head;
    return way < 0 || way > CLEAVE.range ? null : Math.max(0, CLEAVE.tell - f.t) + way / CLEAVE.speed;
  }

  /** Which of the two blades in the world is this fighter's. */
  protected get cleaveBlade(): CleaveBlade {
    return this.vfx.cleaveBlades[0];
  }

  /** While a Cleave lands: what only softens a blow does nothing. */
  protected unguarded = false;

  /** A Cleave goes through whatever this hero holds up; every layer drops its own. True: there was something. */
  protected loseGuard(): boolean {
    return false;
  }

  // ---- frame / reset / debug -----------------------------------------------------

  protected override steadyFooting(): boolean {
    return (this.cleaving !== null && !this.cleaving.sent) || super.steadyFooting();
  }

  protected override updateUltimateArts(dt: number): void {
    super.updateUltimateArts(dt);
    this.stepDrawing(dt);
    this.stepSlash(dt);
  }

  protected override resetUltimateArts(): void {
    super.resetUltimateArts();
    this.dropSlash();
  }

  /** Harness (`__aurelith.aim.slash()`): the drawing and the slash in the world. */
  protected slashState(): { armed: boolean; left: number; hanging: boolean; flying: boolean; head: number; ends: { x: number; y: number; z: number }[] | null; last: { roll: number; length: number; flown: number; struck: number; severed: number; cuts: number } | null } {
    const f = this.cleaving;
    const across = f ? Math.cos(f.slash.roll) * f.half : 0;
    // Left end, right end, as the caster sees them.
    const ends = f ? [-1, 1].map((s) => ({ x: f.x - Math.cos(f.yaw) * across * s, y: f.y + Math.sin(f.slash.roll) * f.half * s, z: f.z + Math.sin(f.yaw) * across * s })) : null;
    return { armed: this.cleave.armed, left: this.drawLeft, hanging: Boolean(f && !f.sent), flying: Boolean(f?.sent), head: f?.head ?? 0, ends, last: this.lastSlash };
  }
}
