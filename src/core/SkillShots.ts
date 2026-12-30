import * as THREE from 'three';
import {
  AIM_SHAPES,
  clipAim,
  flatRange,
  createAimResult,
  isAimSpell,
  isChargeSpell as holds,
  resolveAim,
  wallPlan,
  WALL_DRAG_MIN,
  type WallPlan,
  type AimInput,
  type PathPoint,
  type AimResult,
  type AimSpell,
  type ChargeSpell,
} from '../game/aimShapes';
import { isUltimate, type UltimateId } from '../game/loadout';
import type { SpellId } from '../game/types';
import type { AimPath } from '../visuals/AimPreview';
import { PATH_POINTS, copyShotPath, createShotPath, isTravelSpell, pathEnd, pathHalfWidth, type TravelSpell } from '../game/aimPath';
import { LAYER } from '../physics/Physics';
import { FROST } from '../combat/frost';
import { COVER } from '../combat/elements/CoverField';
import { WARDS, wallFace } from '../combat/wards';
import { HANDS } from '../combat/hands';
import { FAMILIES } from '../combat/families';
import { SecondHand } from './SecondHand';


interface AimingState {
  spell: AimSpell;
  /** The key that started the aim (its keyup casts), or null for a hotbar click / click-cast mode. */
  code: string | null;
  time: number;
  /** A charge art is charging for this aim (held key, or held left button in click mode). */
  charging: boolean;
  /** Clicked between two casts: the click goes off as soon as the skill is ready, held or let go. */
  wait?: 'held' | 'let go';
  /** #77: where a Bastion line drag began (left button held). */
  anchor?: { x: number; z: number };
}

export interface SkillShotRecord {
  spell: AimSpell;
  preview: { x: number; z: number };
  length: number;
  radius: number;
  ratio: number;
  charged: boolean;
}

const _from = new THREE.Vector3();
const _to = new THREE.Vector3();
const _aim: PathPoint = { x: 0, y: 0, z: 0 };
const _pt: PathPoint = { x: 0, y: 0, z: 0 };
/** Dashes: their preview ends at the wall that stops them. */
const DASHES: ReadonlySet<AimSpell> = new Set<AimSpell>(['step', 'flashcut', 'shieldrush', 'swallow', 'wake', 'thunderstep']);
const _throw = { x: 0, z: 0, dirX: 0, dirZ: 1 };
const _wall: WallPlan = { x: 0, z: 0, dirX: 0, dirZ: 1, width: 0 };

/** A path as plain numbers for the harness. */
function xyz(path: { end: string; length: number }, points: THREE.Vector3[]): { end: string; length: number; points: Array<[number, number, number]> } {
  return { end: path.end, length: path.length, points: points.map((p): [number, number, number] => [p.x, p.y, p.z]) };
}

/**
 * Skill-shot aiming (#31): pressing an art's key shows its shape (circle, line,
 * dash arrow or self ring) under the cursor; releasing the key — or a left
 * click — casts exactly there. Right-click, Esc or another art cancels/switches.
 * Charge arts keep hold-to-charge and their preview grows with the charge.
 * Settings → Controls → Cast mode → Quick cast restores cast-on-press.
 */
/** Held to charge. #107: an Ultimate never is; Dawnbringer gathers by itself. */
const isChargeSpell = (spell: AimSpell): spell is ChargeSpell & AimSpell => holds(spell) && !isUltimate(spell);

export class SkillShots extends SecondHand {
  protected aiming: AimingState | null = null;
  protected readonly aimResult: AimResult = createAimResult();
  private readonly throwAim: AimResult = createAimResult();
  private readonly aimInput: AimInput = {
    heroX: 0,
    heroZ: 0,
    facing: 0,
    cursorX: null,
    cursorZ: null,
    ratio: 0,
    novaScale: 1,
  };
  private readonly committedPoint = new THREE.Vector3();
  protected lastSkillShot: SkillShotRecord | null = null;
  /** #242: the strip's height at the hero and at its end this frame, or the height a disc lies at. */
  /** #255: where the dash being aimed will really end, sliding along walls and through posts; `dashEnds`: it is known. */
  private readonly dashEnd = new THREE.Vector3();
  private dashEnds = false;
  private readonly dashAim = {} as AimResult;
  private readonly stand = (x: number, z: number, y: number): number => this.world.groundAt(x, z, y);
  private lineFrom = 0;
  private lineTo = 0;
  /** #96: the aimed art's flight, the charge ghost, and the strip handed to the preview. */
  private readonly previewPath = createShotPath();
  private readonly ghostPath = createShotPath();
  private readonly aimPath: AimPath = { xyz: new Float32Array(PATH_POINTS * 3), length: 0, solid: 0, air: true, end: 'point' };
  /** The most recent player `cast` event (id + point) for the harness. */
  private lastCastEvent: { id: string; x: number; z: number; time: number } | null = null;

  /** Record player casts (called once at boot from `setupAimMarkers`). */
  protected trackCasts(): void {
    const off = this.events.on('cast', (event) => {
      if (event.source !== 'player') return;
      this.lastCastEvent = { id: event.id, x: event.point.x, z: event.point.z, time: this.elapsed };
    });
    this.disposers.push(off);
  }

  /** Arts aim before they cast (click-cast or release-to-cast). */
  protected get skillShotMode(): boolean {
    return this.castMode === 'skillshot' || this.castMode === 'click';
  }

  /** #54: the key only arms the preview; left click casts, held left click charges. */
  protected get clickCast(): boolean {
    return this.castMode === 'click';
  }

  protected override weaponWanted(): boolean {
    return super.weaponWanted() || this.aiming !== null;
  }

  /** #54: left button pressed while aiming. Charge arts start charging; the rest cast. */
  protected aimPointerDown(): void {
    const aiming = this.aiming;
    if (!aiming) return;
    if (this.pilgrim?.resting(aiming.spell)) this.tellResting(aiming.spell);
    if (this.waits(aiming, 'held')) return;
    if (this.clickCast && isChargeSpell(aiming.spell) && !aiming.charging) {
      this.beginCharge(aiming.spell);
      if (this.chargeState.active && this.chargeState.spell === aiming.spell) {
        aiming.charging = true;
        return;
      }
      // The charge could not start (cooldown, focus): cast the usual way to show why.
    }
    if (aiming.spell === 'bastion' || aiming.spell === 'glacier') {
      // #77: press, drag along the ground, let go: the wall stands on that line.
      const aim = this.resolveCurrentAim(aiming.spell, 0);
      aiming.anchor = { x: aim.pointX, z: aim.pointZ };
      return;
    }
    this.commitAim();
  }

  /** Between two casts of the same skill a click is kept, not lost. */
  private waits(aiming: AimingState, how: 'held' | 'let go'): boolean {
    if (isUltimate(aiming.spell) || aiming.charging || !this.pilgrim?.inGap(aiming.spell)) return false;
    aiming.wait = how;
    return true;
  }

  /** The breath between two casts is over: the kept click goes off. */
  private letGoKept(aiming: AimingState): void {
    const how = aiming.wait;
    if (!how || this.pilgrim?.inGap(aiming.spell)) return;
    aiming.wait = undefined;
    // A held key charges the next one; a click is a click.
    if (aiming.code !== null && isChargeSpell(aiming.spell)) {
      this.beginCharge(aiming.spell);
      aiming.charging = this.chargeState.active && this.chargeState.spell === aiming.spell;
      if (how === 'let go') this.commitAim();
      return;
    }
    this.aimPointerDown();
    if (how === 'let go') this.aimPointerUp();
  }

  /** #54: left button released: a mouse-held charge fires at the preview. */
  protected aimPointerUp(): void {
    const aiming = this.aiming;
    if (aiming?.wait) {
      aiming.wait = 'let go';
      return;
    }
    if (aiming && ((this.clickCast && aiming.charging) || aiming.anchor)) this.commitAim();
  }

  /**
   * Key pressed for an art in skill-shot mode. Charge arts start charging here;
   * the others only aim. Returns false when the art can't aim (it was handled
   * the quick way instead, e.g. to show "locked").
   */
  protected beginAim(spell: AimSpell, code: string | null): boolean {
    const pilgrim = this.pilgrim;
    if (!pilgrim || this.mode !== 'playing' || this.ui.hasOpenPanel() || pilgrim.dead) return false;
    if (!pilgrim.abilityUnlocked(spell)) {
      this.castSpell(spell);
      return false;
    }
    if (this.quickRepeat(spell)) {
      this.castSpell(spell);
      return false;
    }
    if (this.aiming) this.cancelAim();
    this.stopChase('cast');
    if (this.cleave.armed) this.cancelCleave();
    let wait: AimingState['wait'];
    if (isChargeSpell(spell)) {
      if (code !== null && !this.clickCast && pilgrim.inGap(spell)) {
        // The key is down before the last one's breath is over: it starts charging then.
        if (this.chargeState.active) this.cancelCharge();
        wait = 'held';
      } else if (code === null || this.clickCast) {
        // Hotbar click: aim now, cast the tap version on the confirming click.
        if (this.chargeState.active) this.cancelCharge();
      } else {
        this.beginCharge(spell);
        if (!this.chargeState.active || this.chargeState.spell !== spell) return false;
      }
    } else if (this.chargeState.active) {
      this.cancelCharge();
    }
    this.aiming = { spell, code: this.clickCast ? null : code, time: 0, charging: isChargeSpell(spell) && code !== null && !this.clickCast && !wait, wait };
    return true;
  }

  /** #107: T shows an aimed Ultimate's flight; a click lets it go, T again puts it away. */
  protected override aimUltimate(id: UltimateId): boolean {
    if (!this.skillShotMode || !isAimSpell(id)) return false;
    return this.beginAim(id, null);
  }

  protected override castUltimate(): void {
    if (this.aiming && isUltimate(this.aiming.spell)) {
      this.cancelAim();
      return;
    }
    super.castUltimate();
  }

  /** How far the aimed art is charged; a Dawnbringer always comes down full. */
  private aimRatio(spell: AimSpell): number {
    if (spell === 'dawnbringer') return 1;
    return isChargeSpell(spell) && this.chargeState.active ? this.chargeState.ratio : 0;
  }

  /** Cast the aimed art at the current preview. */
  protected commitAim(): boolean {
    const aiming = this.aiming;
    if (!aiming || !this.pilgrim || this.reeling()) return false;
    const { spell } = aiming;
    if (this.waits(aiming, 'let go')) return false;
    const ratio = this.aimRatio(spell);
    this.resolveCurrentAim(spell, ratio);
    const aim = this.aimResult;
    this.aiming = null;
    this.committedPoint.set(aim.pointX, this.world.heightAt(aim.pointX, aim.pointZ), aim.pointZ);
    this.lastSkillShot = {
      spell,
      preview: { x: aim.pointX, z: aim.pointZ },
      length: aim.length,
      radius: aim.radius,
      ratio,
      charged: aim.charged,
    };
    if (isUltimate(spell)) {
      const aimed = { point: this.committedPoint.clone(), path: isTravelSpell(spell) ? copyShotPath(this.previewPath, createShotPath()) : null };
      this.launchUltimate(spell, () => this.releaseUltimate(spell, aimed));
      return true;
    }
    this.skillShotPoint = this.committedPoint;
    this.wallLine = this.dragLine(aiming);
    // #96: the cast flies exactly the previewed path.
    this.skillShotPath = isTravelSpell(spell) ? copyShotPath(this.previewPath, createShotPath()) : null;
    try {
      if (isChargeSpell(spell) && this.chargeState.active && this.chargeState.spell === spell) {
        this.releaseCharge();
      } else {
        this.castSpell(spell);
      }
    } finally {
      this.skillShotPoint = null;
      this.skillShotPath = null;
      this.wallLine = null;
    }
    return true;
  }

  /** #258: a stun ends a charge; an aim that is only shown stays, to be cast as soon as they are free again. */
  protected override loseAim(): void {
    if (this.chargeState.active || this.aiming?.charging) this.cancelAim();
  }

  /** Drop the aim without casting (right-click, Esc, focus loss). */
  protected override cancelAim(): void {
    const aiming = this.aiming;
    if (!aiming) return;
    this.aiming = null;
    if (isChargeSpell(aiming.spell) && this.chargeState.active && this.chargeState.spell === aiming.spell) {
      this.cancelCharge();
    }
  }

  /** Per frame while playing (from `updateAim`): follow the cursor, draw the preview. */
  protected updateSkillShot(dt: number): void {
    const preview = this.aimPreview;
    const aiming = this.aiming;
    if (!aiming) {
      if (!this.showNextDash(dt)) preview?.hide(dt);
      return;
    }
    const pilgrim = this.pilgrim;
    if (!pilgrim || pilgrim.dead || this.mode !== 'playing' || this.ui.hasOpenPanel()) {
      this.cancelAim();
      preview?.hide(dt);
      return;
    }
    const charging = aiming.charging;
    if (charging && (!this.chargeState.active || this.chargeState.spell !== aiming.spell)) {
      // The charge ended elsewhere (toggle release, blur): the aim goes with it.
      this.aiming = null;
      preview?.hide(dt);
      return;
    }
    aiming.time += dt;
    if (aiming.wait) {
      this.letGoKept(aiming);
      if (this.aiming !== aiming) return;
    }
    const ratio = this.aimRatio(aiming.spell);
    const aim = this.resolveCurrentAim(aiming.spell, ratio);
    const blocked = !charging && (pilgrim.resting(aiming.spell) || pilgrim.mana < this.costOf(aiming.spell));
    const spell = aiming.spell;
    this.layLine(spell, aim);
    const drawn = this.drawnDash(spell, aim);
    let path: AimPath | null = null;
    if (isTravelSpell(spell)) path = this.flightStrip(spell, aim, ratio, charging);
    else if (spell === 'bastion' || spell === 'lattice' || spell === 'veil' || spell === 'glacier') {
      // The strip lies where the stone will stand.
      path = this.wallPath(aim, aiming);
      aim.kind = 'line';
    }
    const cam = this.camera.position;
    this.ensureAimPreview().setEye(cam.x, cam.y, cam.z);
    this.ensureAimPreview().show(drawn, this.playerPos.x, this.playerPos.z, AIM_SHAPES[spell].color, blocked, dt, this.elapsed, this.lineFrom, this.lineTo, path);
  }

  /**
   * #242: a preview shows the way the art really goes. On the ground: straight from the feet to the ground at its end.
   * From the air: the diagonal down to where it lands. In flight, and for Aetherstep, level. A disc lies on what was aimed at.
   */
  private layLine(spell: AimSpell, aim: AimResult): void {
    const { x, y, z } = this.playerPos;
    this.lineFrom = y;
    if (aim.kind === 'self') {
      this.lineTo = this.airborne || this.flight.active ? this.world.groundAt(x, z, y, 60) : y;
      return;
    }
    if (aim.kind !== 'line' && aim.kind !== 'arrow') {
      const on = !aim.clamped && this.cursorPoint(_pt);
      this.lineTo = this.previewSurfaceAt(aim.pointX, aim.pointZ, on ? Math.max(_pt.y, this.world.heightAt(aim.pointX, aim.pointZ)) : y);
      return;
    }
    if (this.flight.active || (this.airborne && spell === 'step')) this.lineTo = y;
    else this.lineTo = this.lineEnd(aim, x, z, y, this.airborne);
  }

  /** #255: the arrow of a dash as it is drawn: from the feet to where they will stand. */
  private drawnDash(spell: AimSpell, aim: AimResult): AimResult {
    if (!this.dashEnds || !DASHES.has(spell)) return aim;
    const out = Object.assign(this.dashAim, aim);
    const [x, z] = [this.dashEnd.x - this.playerPos.x, this.dashEnd.z - this.playerPos.z];
    const far = Math.hypot(x, z);
    if (far > 0.05) {
      out.dirX = x / far;
      out.dirZ = z / far;
    }
    out.length = out.reach = Math.max(0.05, far);
    out.pointX = this.dashEnd.x;
    out.pointZ = this.dashEnd.z;
    this.lineTo = this.dashEnd.y;
    return out;
  }

  /** The ground a line from (x, y, z) comes to; off a cliff or into one it goes level. */
  private lineEnd(aim: AimResult, x: number, z: number, y: number, down: boolean): number {
    const end = this.world.groundAt(aim.pointX, aim.pointZ, y, down ? 60 : 4.4);
    const most = 0.5 + 0.8 * Math.hypot(aim.pointX - x, aim.pointZ - z);
    return down || Math.abs(end - y) <= most ? end : y;
  }

  /**
   * #127: while Swallow Chain waits for its next dash (cast on the key itself,
   * without aiming), its line stays on the ground: where that dash would end.
   */
  private showNextDash(dt: number): boolean {
    const pilgrim = this.pilgrim;
    if (!pilgrim || pilgrim.dead || this.mode !== 'playing' || this.ui.hasOpenPanel() || this.castMode === 'quick') return false;
    if (this.dash) return false;
    if (this.quickRepeat('lodestone') && this.stoneThrow(_throw)) {
      this.showThrow(dt);
      return true;
    }
    if (!this.quickRepeat('swallow')) return false;
    const aim = this.resolveCurrentAim('swallow', 0);
    const cam = this.camera.position;
    this.ensureAimPreview().setEye(cam.x, cam.y, cam.z);
    this.layLine('swallow', aim);
    this.ensureAimPreview().show(this.drawnDash('swallow', aim), this.playerPos.x, this.playerPos.z, AIM_SHAPES.swallow.color, false, dt, this.elapsed, this.lineFrom, this.lineTo, null);
    return true;
  }

  /** Where the hanging Lodestone would go if it were sent off now: an arrow from the stone, not from the hero. */
  private showThrow(dt: number): void {
    const { reach } = HANDS.lodestone;
    const aim = this.throwAim;
    aim.kind = 'arrow';
    aim.dirX = _throw.dirX;
    aim.dirZ = _throw.dirZ;
    aim.pointX = _throw.x + _throw.dirX * reach;
    aim.pointZ = _throw.z + _throw.dirZ * reach;
    aim.length = aim.reach = reach;
    aim.halfWidth = 0.45;
    const cam = this.camera.position;
    this.ensureAimPreview().setEye(cam.x, cam.y, cam.z);
    const under = this.world.groundAt(_throw.x, _throw.z, this.playerPos.y);
    this.ensureAimPreview().show(aim, _throw.x, _throw.z, AIM_SHAPES.lodestone.color, false, dt, this.elapsed, under, this.lineEnd(aim, _throw.x, _throw.z, under, false), null);
  }

  /** Elsewhere with the cursor on the stone: it is the stone that goes. */
  private aimAtStone(aim: AimResult): void {
    const at = this.stoneAt;
    if (!at) return;
    aim.pointX = at.x;
    aim.pointZ = at.z;
    aim.radius = 1.7;
    aim.clamped = false;
  }

  /**
   * #96: the strip along the art's real flight (`buildShot`, the path the cast
   * flies). A filling Zoltraak shows the ghost of the long shot beyond it.
   */
  private flightStrip(spell: TravelSpell, aim: AimResult, ratio: number, charging: boolean): AimPath {
    const shot = this.previewPath;
    const strip = this.aimPath;
    if (spell === 'zoltraak' && charging && !aim.charged && ratio > 0) {
      const ghost = this.buildShot(spell, ratio, this.shotAim(null, _aim), this.ghostPath, aim.reach);
      strip.xyz.set(ghost.xyz);
      strip.length = ghost.length;
      strip.solid = shot.length;
      strip.end = ghost.end;
    } else {
      strip.xyz.set(shot.xyz);
      strip.length = shot.length;
      strip.solid = shot.length;
      strip.end = shot.end;
    }
    strip.air = true;
    strip.flat = shot.level;
    strip.drop = strip.xyz[1] - this.world.heightAt(strip.xyz[0], strip.xyz[2]);
    return strip;
  }

  /** #77: the ground line dragged so far, or null for a plain click. */
  private dragLine(aiming: AimingState): { ax: number; az: number; bx: number; bz: number } | null {
    const a = aiming.anchor;
    const b = this.aimPoint;
    if (!a || !b || Math.hypot(b.x - a.x, b.z - a.z) < WALL_DRAG_MIN) return null;
    return { ax: a.x, az: a.z, bx: b.x, bz: b.z };
  }

  /** #77: Bastion's curve on the ground (`bastionArc`'s parabola). */
  private wallPath(aim: AimResult, aiming: AimingState): AimPath {
    const plan = wallPlan(this.playerPos.x, this.playerPos.z, aim.pointX, aim.pointZ, this.dragLine(aiming), _wall, aiming.spell);
    // #104: the barriers and the veil have a curve of their own.
    const ward = aiming.spell === 'lattice' || aiming.spell === 'veil' ? WARDS[aiming.spell] : null;
    const bow = ward ? -wallFace(ward.width / 2, ward.bend) : aiming.spell === 'glacier' ? (FROST.glacier.bow * plan.width) / FROST.glacier.width : (COVER.stone.bow * plan.width) / COVER.stone.width;
    const path = this.aimPath;
    const xyz = path.xyz;
    let length = 0;
    for (let i = 0; i < PATH_POINTS; i++) {
      const u = (i / (PATH_POINTS - 1)) * 2 - 1;
      const x = plan.x + plan.dirZ * u * (plan.width / 2) - plan.dirX * bow * u * u;
      const z = plan.z - plan.dirX * u * (plan.width / 2) - plan.dirZ * bow * u * u;
      xyz[i * 3] = x;
      xyz[i * 3 + 1] = this.world.heightAt(x, z);
      xyz[i * 3 + 2] = z;
      if (i > 0) length += Math.hypot(x - xyz[i * 3 - 3], z - xyz[i * 3 - 1]);
    }
    path.length = length;
    path.solid = length;
    path.air = false;
    path.flat = false;
    return path;
  }

  /** Resolve the preview for the cursor now; dash arrows stop at walls. */
  private resolveCurrentAim(spell: AimSpell, ratio: number): AimResult {
    const input = this.aimInput;
    input.heroX = this.playerPos.x;
    input.heroZ = this.playerPos.z;
    input.facing = this.playerFacing;
    // #96: the 3D point under the cursor.
    const cursor = this.cursorPoint(_aim);
    input.cursorX = cursor ? _aim.x : null;
    input.cursorZ = cursor ? _aim.z : null;
    input.cursorY = cursor ? _aim.y : null;
    input.heroY = this.playerPos.y;
    input.ratio = ratio;
    input.novaScale = this.pilgrim?.stats.novaScale ?? 1;
    input.area = this.style.area;
    input.reach = this.style.reach;
    const aim = resolveAim(spell, input, this.aimResult);
    if (spell === 'elsewhere' && this.stoneMarked()) this.aimAtStone(aim);
    if (DASHES.has(spell) && aim.length > 0) {
      const p = this.playerPos;
      const strikes = this.airborne && !this.flight.active && spell !== 'step';
      const goes = strikes ? this.airStop(spell, Math.atan2(aim.dirX, aim.dirZ)) : Infinity;
      // #242: from wet ground the thunder carries further: the arrow says so.
      if (spell === 'thunderstep' && this.wetStart(Math.atan2(aim.dirX, aim.dirZ))) {
        aim.length = aim.reach = aim.range = FAMILIES.thunderstep.wet;
        aim.pointX = p.x + aim.dirX * aim.length;
        aim.pointZ = p.z + aim.dirZ * aim.length;
      }
      if (goes < aim.length) clipAim(aim, p.x, p.z, goes / aim.length);
      _from.set(p.x, p.y + 0.9, p.z);
      _to.set(aim.pointX, (strikes ? this.world.groundAt(aim.pointX, aim.pointZ, p.y + 0.6, 60) : p.y) + 0.9, aim.pointZ);
      this.dashEnds = !this.airborne && !this.flight.active;
      if (this.dashEnds) {
        // #255: the way the body will take, by its own steps; the cast keeps the direction it was aimed in.
        const end = this.world.playerMover.trace(p, aim.dirX * aim.length, aim.dirZ * aim.length, this.stand, this.dashEnd);
        const along = (end.x - p.x) * aim.dirX + (end.z - p.z) * aim.dirZ;
        clipAim(aim, p.x, p.z, Math.max(0.02, along / aim.length));
        return aim;
      }
      const toi = this.world.physics.sphereCast(_from, _to, 0.4, LAYER.STATIC | LAYER.PROP | LAYER.MEMBER, LAYER.DASH);
      if (toi < 1) clipAim(aim, this.playerPos.x, this.playerPos.z, Math.max(0, toi - 0.4 / Math.max(0.01, aim.length)));
    }
    if (isTravelSpell(spell)) {
      // The shot's own end, reason and width replace the flat estimate.
      const shot = this.buildShot(spell, ratio, this.shotAim(null, _aim), this.previewPath);
      const end = pathEnd(shot, _pt);
      aim.pointX = end.x;
      aim.pointZ = end.z;
      // At full range say the range, not the last millimetres of arithmetic.
      aim.length = shot.end === 'range' ? shot.range : shot.length;
      aim.clamped = shot.beyond;
      aim.halfWidth = pathHalfWidth(spell, aim.charged, ratio);
      const high = input.heroY - this.world.heightAt(input.heroX, input.heroZ);
      aim.range = flatRange(Math.max(shot.range, aim.reach), Math.max(0, high));
      if (spell === 'gravity') aim.radius = 4.5;
      if (spell === 'zoltraak' && aim.charged) aim.reach = aim.length;
    }
    return aim;
  }

  /** Is this key code the one holding the current aim? */
  protected isAimKey(code: string): boolean {
    return this.aiming !== null && this.aiming.code === code;
  }

  protected aimableSpell(spell: SpellId): spell is AimSpell {
    return isAimSpell(spell);
  }

  /** Skill-shot surface for `window.__aurelith.aim` (#31). */
  debugAim(): {
    state: () => {
      mode: 'click' | 'skillshot' | 'quick';
      aiming: AimSpell | null;
      key: string | null;
      ratio: number;
      preview: AimResult | null;
      visible: boolean;
      last: SkillShotRecord | null;
      lastCast: { id: string; x: number; z: number; time: number } | null;
      chase: ReturnType<SkillShots['chaseSnapshot']>;
    };
    /** Runes on the enemies and the last Convergence; stacks, volleys and rest of a skill. */
    runes: () => ReturnType<SkillShots['runeState']>;
    /** The Lodestone: hanging, flying, gathering, or away. */
    stone: () => ReturnType<SkillShots['stoneState']>;
    count: (spell: SpellId) => { left: number; ring: number; resting: boolean } | null;
    /** Put the cursor over a world point (drives the real pointer raycast). */
    cursor: (x: number, z: number) => { clientX: number; clientY: number } | null;
    /** Screen position of a world point (for real mouse events in the harness). */
    project: (x: number, y: number, z: number) => { clientX: number; clientY: number } | null;
    /** #56: preview vertices, the level line height, and the surface (terrain vs drape) under each sampled vertex. */
    /** #55: the last screen-drawn Cleave (samples, eye, cuts). */
    cleave: () => SkillShots['lastCleaveStroke'];
    /** #257: the drawing and the flying slash; `free` turns the free line on anywhere. */
    slash: () => ReturnType<SkillShots['slashState']>;
    free: (on: boolean) => void;
    /** A slash of that tilt towards a point, without drawing or gauge. */
    hang: (roll: number, x: number, z: number) => void;
    /** #62: the preview strip's centreline, the last Zoltraak hit path. */
    path: () => {
      preview: { path: boolean; points: Array<[number, number, number]> } | null;
      dash: { x: number; y: number; z: number } | null;
      zoltraak: Array<{ x: number; y: number; z: number }>;
      /** #96: the aimed art's path (what the preview draws), and where its live effects are. */
      flight: { end: string; length: number; points: Array<[number, number, number]> } | null;
      effects: Array<{ kind: string; x: number; y: number; z: number }>;
      shot: { spell: string; end: string; length: number; points: Array<[number, number, number]> } | null;
    };
    drape: () => {
      /** The strip's heights at the hero and at its end. */
      lineY: number;
      endY: number;
      hero: { x: number; y: number; z: number };
      disc: Array<{ x: number; z: number; y: number; surface: number; terrain: number }>;
      strip: { x: number; z: number; y: number; terrain: number };
    } | null;
  } {
    return {
      cleave: () => this.lastCleaveStroke,
      slash: () => this.slashState(),
      free: (on) => {
        this.freeForced = on;
      },
      hang: (roll, x, z) => this.hangSlash({ roll, half: 4.5, grow: 0.3 }, { x, y: this.world.heightAt(x, z) + 1, z, hit: 1 }),
      runes: () => this.runeState(),
      stone: () => this.stoneState(),
      count: (spell) => {
        const count = this.pilgrim?.countOf(spell);
        return count && this.pilgrim ? { ...count, resting: this.pilgrim.resting(spell) } : null;
      },
      path: () => ({
        preview: this.aimPreview ? this.aimPreview.centreline() : null,
        /** #255: where the arrow of the dash being aimed points to. */
        dash: this.aiming && this.dashEnds && DASHES.has(this.aiming.spell) ? { x: this.dashAim.pointX, y: this.lineTo, z: this.dashAim.pointZ } : null,
        zoltraak: this.lastZoltraakPath,
        flight: this.aiming && isTravelSpell(this.aiming.spell) ? xyz(this.previewPath, this.pathPoints(this.previewPath, 49)) : null,
        effects: this.liveEffects(),
        shot: this.lastShot ? { spell: this.lastShot.spell, ...xyz(this.lastShot.path, this.pathPoints(this.lastShot.path, 49)) } : null,
      }),
      drape: () => {
        const preview = this.aimPreview;
        if (!preview) return null;
        const s = preview.sample();
        const ground = (x: number, z: number): number => this.world.heightAt(x, z);
        const surface = (x: number, z: number): number => {
          return this.previewSurfaceAt(x, z, this.lineTo);
        };
        return {
          lineY: this.lineFrom,
          endY: this.lineTo,
          hero: { x: this.playerPos.x, y: this.playerPos.y, z: this.playerPos.z },
          disc: s.disc.map(([x, y, z]) => ({ x, z, y, surface: surface(x, z), terrain: ground(x, z) })),
          strip: { x: s.strip[0], y: s.strip[1], z: s.strip[2], terrain: ground(s.strip[0], s.strip[2]) },
        };
      },
      state: () => {
        const aiming = this.aiming;
        const ratio = aiming && isChargeSpell(aiming.spell) && this.chargeState.active ? this.chargeState.ratio : 0;
        return {
          mode: this.castMode,
          aiming: aiming?.spell ?? null,
          key: aiming?.code ?? null,
          ratio,
          preview: aiming ? { ...this.resolveCurrentAim(aiming.spell, ratio) } : null,
          visible: this.aimPreview?.previewVisible ?? false,
          last: this.lastSkillShot,
          lastCast: this.lastCastEvent,
          chase: this.chaseSnapshot(),
        };
      },
      cursor: (x, z) => {
        const screen = this.projectToClient(x, this.world.heightAt(x, z), z);
        if (!screen) return null;
        const rect = this.renderer.domElement.getBoundingClientRect();
        this.pointerNDC.set(((screen.clientX - rect.left) / rect.width) * 2 - 1, -((screen.clientY - rect.top) / rect.height) * 2 + 1);
        this.pointerInside = true;
        this.pointerDirty = true;
        this.lastAimSample = -Infinity;
        return screen;
      },
      project: (x, y, z) => this.projectToClient(x, y, z),
    };
  }

  private projectToClient(x: number, y: number, z: number): { clientX: number; clientY: number } | null {
    // Simulation-only steps move the camera without rendering: refresh its matrices first.
    this.camera.updateMatrixWorld();
    const v = _from.set(x, y, z).project(this.camera);
    if (v.z < -1 || v.z > 1) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    return {
      clientX: rect.left + (v.x * 0.5 + 0.5) * rect.width,
      clientY: rect.top + (-v.y * 0.5 + 0.5) * rect.height,
    };
  }
}
