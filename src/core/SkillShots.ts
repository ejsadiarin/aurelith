import * as THREE from 'three';
import { SPELLS } from '../game/content';
import {
  AIM_SHAPES,
  clipAim,
  createAimResult,
  isAimSpell,
  isChargeSpell,
  beamPoint,
  rasenganPoint,
  releasePoint,
  resolveAim,
  wallPlan,
  WALL_DRAG_MIN,
  type WallPlan,
  type AimInput,
  type PathPoint,
  type AimResult,
  type AimSpell,
} from '../game/aimShapes';
import type { SpellId } from '../game/types';
import { PATH_POINTS, type AimPath } from '../visuals/AimPreview';
import { LAYER } from '../physics/Physics';
import { COVER } from '../combat/elements/CoverField';
import { BladeArts } from './BladeArts';


interface AimingState {
  spell: AimSpell;
  /** The key that started the aim (its keyup casts), or null for a hotbar click / click-cast mode. */
  code: string | null;
  time: number;
  /** A charge art is charging for this aim (held key, or held left button in click mode). */
  charging: boolean;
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
const _hand = new THREE.Vector3();
const _start: PathPoint = { x: 0, y: 0, z: 0 };
const _end: PathPoint = { x: 0, y: 0, z: 0 };
const _pt: PathPoint = { x: 0, y: 0, z: 0 };
const _wall: WallPlan = { x: 0, z: 0, dirX: 0, dirZ: 1, width: 0 };

/**
 * Skill-shot aiming (#31): pressing an art's key shows its shape (circle, line,
 * dash arrow or self ring) under the cursor; releasing the key — or a left
 * click — casts exactly there. Right-click, Esc or another art cancels/switches.
 * Charge arts keep hold-to-charge and their preview grows with the charge.
 * Settings → Controls → Cast mode → Quick cast restores cast-on-press.
 */
export class SkillShots extends BladeArts {
  protected aiming: AimingState | null = null;
  protected readonly aimResult: AimResult = createAimResult();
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
  /** #56: the level height of the travel strip this frame (NaN when draped). */
  private previewLineY = Number.NaN;
  /** #62: the flight path handed to the preview (preallocated). */
  private readonly committedRelease = new THREE.Vector3();
  private readonly aimPath: AimPath = { xyz: new Float32Array(PATH_POINTS * 3), level: false, length: 0 };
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
    if (this.clickCast && isChargeSpell(aiming.spell) && !aiming.charging) {
      this.beginCharge(aiming.spell);
      if (this.chargeState.active && this.chargeState.spell === aiming.spell) {
        aiming.charging = true;
        return;
      }
      // The charge could not start (cooldown, focus): cast the usual way to show why.
    }
    if (aiming.spell === 'bastion') {
      // #77: press, drag along the ground, let go: the wall stands on that line.
      const aim = this.resolveCurrentAim(aiming.spell, 0);
      aiming.anchor = { x: aim.pointX, z: aim.pointZ };
      return;
    }
    this.commitAim();
  }

  /** #54: left button released: a mouse-held charge fires at the preview. */
  protected aimPointerUp(): void {
    const aiming = this.aiming;
    if (aiming && ((this.clickCast && aiming.charging) || aiming.anchor)) this.commitAim();
  }

  /**
   * Key pressed for an art in skill-shot mode. Charge arts start charging here;
   * the others only aim. Returns false when the art can't aim (it was handled
   * the quick way instead, e.g. to show "locked" or the Tidal status).
   */
  protected beginAim(spell: AimSpell, code: string | null): boolean {
    const pilgrim = this.pilgrim;
    if (!pilgrim || this.mode !== 'playing' || this.ui.hasOpenPanel() || pilgrim.dead) return false;
    if (!pilgrim.abilityUnlocked(spell) || (this.tidalTimer > 0 && spell !== 'breath')) {
      this.castSpell(spell);
      return false;
    }
    if (this.aiming) this.cancelAim();
    this.stopChase('cast');
    if (this.cleave.armed) this.cancelCleave();
    if (isChargeSpell(spell)) {
      if (code === null || this.clickCast) {
        // Hotbar click: aim now, cast the tap version on the confirming click.
        if (this.chargeState.active) this.cancelCharge();
      } else {
        this.beginCharge(spell);
        if (!this.chargeState.active || this.chargeState.spell !== spell) return false;
      }
    } else if (this.chargeState.active) {
      this.cancelCharge();
    }
    this.aiming = { spell, code: this.clickCast ? null : code, time: 0, charging: isChargeSpell(spell) && code !== null && !this.clickCast };
    return true;
  }

  /** Cast the aimed art at the current preview. */
  protected commitAim(): boolean {
    const aiming = this.aiming;
    if (!aiming || !this.pilgrim) return false;
    const { spell } = aiming;
    const ratio = isChargeSpell(spell) && this.chargeState.active ? this.chargeState.ratio : 0;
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
    this.skillShotPoint = this.committedPoint;
    this.wallLine = this.dragLine(aiming);
    if (spell === 'rasengan') {
      const airborne = this.flight.active || this.playerPos.y - this.world.heightAt(this.playerPos.x, this.playerPos.z) > 1.5;
      const path = this.flightPath(spell, aim, airborne);
      this.skillShotRelease = path ? this.committedRelease.set(path.xyz[0], path.xyz[1], path.xyz[2]) : null;
    }
    try {
      if (isChargeSpell(spell) && this.chargeState.active && this.chargeState.spell === spell) {
        this.releaseCharge();
      } else {
        this.castSpell(spell);
      }
    } finally {
      this.skillShotPoint = null;
      this.skillShotRelease = null;
      this.wallLine = null;
    }
    return true;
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
      preview?.hide(dt);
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
    const ratio = charging ? this.chargeState.ratio : 0;
    const aim = this.resolveCurrentAim(aiming.spell, ratio);
    const meta = SPELLS[aiming.spell];
    const blocked = !charging && (pilgrim.cooldowns[aiming.spell] > 0 || pilgrim.mana < meta.cost);
    const invalid = blocked || (aim.kind === 'circle' && aim.clamped);
    // #56: airborne, a line art flies level from the hero, so its strip does too.
    const airborne = this.flight.active || this.playerPos.y - this.world.heightAt(this.playerPos.x, this.playerPos.z) > 1.5;
    const lineY = airborne ? this.playerPos.y + 0.15 : Number.NaN;
    let path = this.flightPath(aiming.spell, aim, airborne);
    if (aiming.spell === 'bastion') {
      // The strip lies where the stone will stand.
      path = this.wallPath(aim, aiming);
      aim.kind = 'line';
    }
    const cam = this.camera.position;
    this.ensureAimPreview().setEye(cam.x, cam.y, cam.z);
    this.ensureAimPreview().show(aim, this.playerPos.x, this.playerPos.z, AIM_SHAPES[aiming.spell].color, invalid, dt, this.elapsed, lineY, path);
    this.previewLineY = lineY;
  }

  /**
   * #62: the art's real flight for the preview, or null for the plain strip.
   * The Rasengan's throw from the hand down to the target (`rasenganPoint`, as
   * the orb flies); a spammed Zoltraak's curve (`beamPoint` with the bend the
   * next cast will take). A straight or charged Zoltraak keeps the plain strip.
   */
  private flightPath(spell: AimSpell, aim: AimResult, airborne: boolean): AimPath | null {
    let bend = 0;
    if (spell === 'zoltraak') {
      if (aim.charged) return null;
      bend = this.zoltraakBendNow(false);
      if (bend === 0) return null;
    } else if (spell !== 'rasengan') {
      return null;
    }
    // Where the hand will be once the hero turns to the aim.
    this.mage.staffOrb.getWorldPosition(_hand);
    releasePoint(this.playerPos.x, this.playerPos.z, _hand, this.mage.root.rotation.y, aim.pointX, aim.pointZ, _start);
    const ground = this.world.heightAt(aim.pointX, aim.pointZ);
    _end.x = aim.pointX;
    _end.z = aim.pointZ;
    _end.y = ground + (spell === 'rasengan' ? 1.15 : 1.05);
    const path = this.aimPath;
    const xyz = path.xyz;
    let length = 0;
    for (let i = 0; i < PATH_POINTS; i++) {
      const t = i / (PATH_POINTS - 1);
      if (spell === 'rasengan') rasenganPoint(_start, _end, t, _pt);
      else beamPoint(_start, _end, bend, t, _pt);
      if (i > 0) length += Math.hypot(_pt.x - xyz[i * 3 - 3], _pt.y - xyz[i * 3 - 2], _pt.z - xyz[i * 3 - 1]);
      xyz[i * 3] = _pt.x;
      xyz[i * 3 + 1] = _pt.y;
      xyz[i * 3 + 2] = _pt.z;
    }
    path.length = length;
    // The Rasengan arc rides its own heights; a Zoltraak curve drapes (level in the air).
    path.level = spell === 'rasengan' || airborne;
    return path;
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
    const plan = wallPlan(this.playerPos.x, this.playerPos.z, aim.pointX, aim.pointZ, this.dragLine(aiming), _wall);
    const bow = (COVER.stone.bow * plan.width) / COVER.stone.width;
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
    path.level = false;
    return path;
  }

  /** Resolve the preview for the cursor now; dash arrows stop at walls. */
  private resolveCurrentAim(spell: AimSpell, ratio: number): AimResult {
    const input = this.aimInput;
    input.heroX = this.playerPos.x;
    input.heroZ = this.playerPos.z;
    input.facing = this.playerFacing;
    input.cursorX = this.aimPoint ? this.aimPoint.x : null;
    input.cursorZ = this.aimPoint ? this.aimPoint.z : null;
    input.ratio = ratio;
    input.novaScale = this.pilgrim?.stats.novaScale ?? 1;
    const aim = resolveAim(spell, input, this.aimResult);
    if ((spell === 'step' || spell === 'flashcut' || spell === 'shieldrush') && aim.length > 0) {
      const y = this.playerPos.y + 0.9;
      _from.set(this.playerPos.x, y, this.playerPos.z);
      _to.set(aim.pointX, y, aim.pointZ);
      const toi = this.world.physics.sphereCast(_from, _to, 0.4, LAYER.STATIC | LAYER.PROP | LAYER.MEMBER);
      if (toi < 1) clipAim(aim, this.playerPos.x, this.playerPos.z, Math.max(0, toi - 0.4 / Math.max(0.01, aim.length)));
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
    /** Put the cursor over a world point (drives the real pointer raycast). */
    cursor: (x: number, z: number) => { clientX: number; clientY: number } | null;
    /** Screen position of a world point (for real mouse events in the harness). */
    project: (x: number, y: number, z: number) => { clientX: number; clientY: number } | null;
    /** #56: preview vertices, the level line height, and the surface (terrain vs drape) under each sampled vertex. */
    /** #55: the last screen-drawn Cleave (samples, eye, cuts). */
    cleave: () => SkillShots['lastCleaveStroke'];
    /** #62: the preview strip's centreline, the next Zoltraak bend, the last Zoltraak hit path. */
    path: () => {
      preview: { path: boolean; points: Array<[number, number, number]> } | null;
      bend: number;
      zoltraak: Array<{ x: number; y: number; z: number }>;
    };
    drape: () => {
      lineY: number | null;
      hero: { x: number; y: number; z: number };
      disc: Array<{ x: number; z: number; y: number; surface: number; terrain: number }>;
      strip: { x: number; z: number; y: number; terrain: number };
    } | null;
  } {
    return {
      cleave: () => this.lastCleaveStroke,
      path: () => ({
        preview: this.aimPreview ? this.aimPreview.centreline() : null,
        bend: this.zoltraakBendNow(false),
        zoltraak: this.lastZoltraakPath,
      }),
      drape: () => {
        const preview = this.aimPreview;
        if (!preview) return null;
        const s = preview.sample();
        const ground = (x: number, z: number): number => this.world.heightAt(x, z);
        const surface = (x: number, z: number): number => {
          const g = ground(x, z);
          const top = this.world.physics.surfaceBelow(x, z, g + 60, 60.2, LAYER.STATIC | LAYER.MEMBER);
          return Math.max(g, top);
        };
        return {
          lineY: Number.isNaN(this.previewLineY) ? null : this.previewLineY,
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
