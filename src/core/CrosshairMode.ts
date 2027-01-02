import * as THREE from 'three';
import { CROSSHAIR_MODES, CROSSHAIR_RULE, alongRay, crosshairLeft, lookBy, rayStart, type CrosshairMode as Mode, type CrosshairSigns } from '../game/crosshair';
import type { Enemy } from '../game/Enemies';
import { LAYER } from '../physics/Physics';
import { STRINGS } from '../ui/strings';
import { DuelMode } from './DuelMode';

/** What the crosshair's ray can end on. */
const SOLID = LAYER.TERRAIN | LAYER.STATIC | LAYER.PROP | LAYER.MEMBER;
/** Given back by the game itself, the mouse is asked for again this long (s), this often (s). */
const REGAIN = { for: 1.5, every: 0.2 } as const;

const _origin = new THREE.Vector3();
const _met = new THREE.Vector3();
const _middle = new THREE.Vector3();

/** `?crosshair=auto|always|off` for a run, over the setting. */
function askedFor(): Mode | null {
  const asked = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('crosshair');
  return CROSSHAIR_MODES.find((mode) => mode === asked) ?? null;
}

/**
 * #305: the crosshair in the Training Grounds. The mouse turns the camera at the hero's shoulder, and the middle of the
 * screen is the pointer: `updatePointerAim` fills the same aim point the cursor fills, so no art knows the difference.
 * Only the player's layer: a rival (`DuelBody`) never has it.
 */
export class CrosshairMode extends DuelMode {
  private forRun = askedFor();
  private wantedFor = 0;
  /** The player took the mouse back (Esc, another window): it stays theirs until they click into the view. */
  private takenBack = false;
  /** A panel beside the fight was opened: the mouse is free for it until a click into the view. */
  private lent = false;
  private regain = 0;
  private sinceAsked = Infinity;
  /** The way the camera's height eases to, coming in and going out. */
  private pitchGoal: number | null = null;
  private pitchBefore: number | null = null;
  private cross: HTMLDivElement | null = null;
  private crossShown = false;
  private crossOnBody = false;
  private readonly seen: CrosshairSigns = { mode: 'auto', grounds: false, fit: false, duel: false, nearest: Infinity };

  private get crosshairMode(): Mode {
    return this.forRun ?? this.settings.get().controls.crosshair;
  }

  /** The key: by itself, always, off. */
  protected override cycleCrosshair(): void {
    const next = CROSSHAIR_MODES[(CROSSHAIR_MODES.indexOf(this.crosshairMode) + 1) % CROSSHAIR_MODES.length];
    this.setCrosshair(next);
    this.audio.ui();
    this.showPlayerStatus(this.trainingRun ? STRINGS.crosshair[next] : STRINGS.crosshair.elsewhere);
  }

  private setCrosshair(mode: Mode): void {
    this.forRun = null;
    this.settings.set('controls.crosshair', mode);
  }

  private readSigns(): CrosshairSigns {
    const { seen: signs, pilgrim } = this;
    signs.mode = this.crosshairMode;
    signs.grounds = this.trainingRun;
    signs.fit = pilgrim !== null && !pilgrim.dead && !this.flight.active && !this.ride.mounted && !this.swim.active && !this.driven;
    signs.duel = this.duel !== null;
    const nearest = signs.grounds && signs.mode === 'auto' ? this.enemies.nearest(this.playerPos, CROSSHAIR_RULE.leave + 1) : null;
    signs.nearest = nearest ? Math.hypot(nearest.pos.x - this.playerPos.x, nearest.pos.z - this.playerPos.z) : Infinity;
    return signs;
  }

  /** Something on the screen wants the cursor: a panel, a talk, the end of a duel, a line to draw, or Alt. */
  private cursorNeeded(): boolean {
    return (
      this.lent ||
      this.ui.hasOpenPanel() ||
      this.ui.pickerOpen ||
      this.ui.emotes.isOpen ||
      this.settingsSheetOpen() ||
      this.dialogue.open ||
      this.cleave.armed ||
      this.cleave.drawing ||
      this.duel?.phase === 'over' ||
      this.keys.has('AltLeft') ||
      this.keys.has('AltRight')
    );
  }

  /** Per frame while playing, panels open or not. */
  protected updateCrosshair(dt: number): void {
    const { mouse } = this;
    if (!mouse) return;
    this.wantedFor = crosshairLeft(this.wantedFor, this.readSigns(), dt);
    this.sinceAsked += dt;
    if (this.wantedFor <= 0) {
      this.regain = 0;
      mouse.release();
    } else if (this.cursorNeeded()) {
      if (mouse.on) {
        this.regain = REGAIN.for;
        mouse.release();
      }
    } else if (mouse.on) this.regain = 0;
    else if (this.regain > 0 || mouse.pretend) {
      this.regain -= dt;
      this.askForMouse();
    }
    const framed = this.wantedFor > 0 && (mouse.on || this.regain > 0);
    if (framed !== this.crosshairFramed) this.reframe(framed);
    const on = framed && mouse.on && !this.cursorNeeded();
    if (on && !this.crosshairOn) this.takeAim();
    this.crosshairOn = on;
    if (this.pitchGoal !== null) {
      this.cameraPitch = THREE.MathUtils.damp(this.cameraPitch, this.pitchGoal, 7, dt);
      if (Math.abs(this.cameraPitch - this.pitchGoal) < 0.002 || this.orbitDragging) this.pitchGoal = null;
    }
    this.drawCrosshair();
  }

  /** In no other mode of the game is the mouse held. */
  protected override syncInputGuards(): void {
    super.syncInputGuards();
    if (this.mode === 'playing' || !this.mouse) return;
    this.wantedFor = this.regain = 0;
    this.lent = false;
    this.mouse.release();
    this.crosshairFramed = this.crosshairOn = false;
    this.pitchGoal = this.pitchBefore = null;
    this.drawCrosshair();
  }

  /** The training panel and the tuning hub stay open in a fight: opening one gives the mouse, closing it takes it again. */
  protected lendMouse(lent: boolean): void {
    this.lent = lent;
  }

  private askForMouse(): void {
    if (this.sinceAsked < REGAIN.every) return;
    this.sinceAsked = 0;
    this.mouse?.ask();
  }

  /** A key or a click: the moment in which a browser gives the mouse. */
  protected override mouseGesture(onView: boolean): void {
    if (onView) this.takenBack = this.lent = false;
    if (this.takenBack || this.wantedFor <= 0 || this.cursorNeeded()) return;
    this.askForMouse();
  }

  protected override mouseChanged(on: boolean, taken: boolean): void {
    super.mouseChanged(on, taken);
    if (!taken) return;
    this.takenBack = true;
    this.regain = 0;
  }

  /** The camera goes to the shoulder, or back to where the player had it. */
  private reframe(framed: boolean): void {
    this.crosshairFramed = framed;
    if (framed) {
      this.pitchBefore = this.cameraPitch;
      if (this.cameraPitch > CROSSHAIR_RULE.level) this.pitchGoal = CROSSHAIR_RULE.level;
      this.fireHint('crosshair', STRINGS.crosshair.hint(this.keyOf('crosshair')), 5200);
    } else {
      this.pitchGoal = this.pitchBefore;
      this.pitchBefore = null;
    }
  }

  private takeAim(): void {
    this.orbitDragging = false;
    this.moveTarget = null;
    this.stopChase('retarget');
    this.pointerNDC.set(0, 0);
    this.pointerInside = true;
    this.aimMarker.visible = false;
    this.renderer.domElement.classList.remove('enemy-hover');
  }

  /** The mouse moved while the game holds it. */
  protected override mouseLook(dx: number, dy: number): void {
    if (!this.crosshairOn) return;
    const before = this.cameraPitch;
    const { yaw, pitch } = lookBy({ yaw: this.cameraYaw, pitch: before }, dx, dy, this.mouseSensitivity, this.invertY);
    this.cameraYaw = yaw;
    this.cameraPitch = pitch;
    if (this.pitchGoal !== null) this.pitchGoal += pitch - before;
    this.cameraInputTimer = 0;
    this.cameraChosen = true;
  }

  /** The same aim point as the cursor's, from the middle of the screen; a fresh vector, as arts keep the one they were given. */
  protected override updatePointerAim(): void {
    if (!this.crosshairOn) {
      super.updatePointerAim();
      return;
    }
    if (this.ui.hasOpenPanel()) return;
    this.camera.updateMatrixWorld();
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const { ray } = this.raycaster;
    const dir = ray.direction;
    _origin.copy(ray.origin).addScaledVector(dir, rayStart(ray.origin, dir, this.playerPos));
    ray.origin.copy(_origin);
    const met = this.world.physics.raycast(_origin, dir, 165, SOLID, _met);
    let hover = this.enemies.raycast(this.raycaster);
    if (hover) {
      // Where on the body, not its middle: a shot goes to what is under the crosshair.
      _middle.copy(hover.pos).y += hover.model.height * 0.55;
      const along = alongRay(_origin, dir, _middle);
      if (met && met.distance < along - hover.radius - 0.3) hover = null;
      else this.aimAt(_met.copy(_origin).addScaledVector(dir, along), hover.pos.y);
    }
    this.hoveredEnemy = hover;
    if (hover) return;
    if (met) this.aimAt(_met);
    else {
      // The ground is rebuilt for a moment after a crater; else it is the open sky.
      const ground = dir.y < 0 ? this.marchTerrain(ray, 165) : null;
      this.aimAt(ground ?? _met.copy(_origin).addScaledVector(dir, CROSSHAIR_RULE.far));
    }
  }

  private aimAt(at: THREE.Vector3, y = this.world.heightAt(at.x, at.z)): void {
    const old = this.aimPoint;
    if (!old || this.aimSurfaceOf !== old || this.aimSurface.distanceToSquared(at) > 1e-6) this.aimPoint = this.aimSurfaceOf = new THREE.Vector3(at.x, y, at.z);
    this.aimSurface.copy(at);
  }

  protected override pickEnemy(): Enemy | null {
    return this.crosshairOn ? this.hoveredEnemy : super.pickEnemy();
  }

  protected override pickEnemyNearScreen(x: number, y: number, tolerance?: number): Enemy | null {
    return this.crosshairOn ? this.hoveredEnemy : super.pickEnemyNearScreen(x, y, tolerance);
  }

  private drawCrosshair(): void {
    const { crosshairOn: on } = this;
    const body = on && this.hoveredEnemy !== null;
    if (on && !this.cross) {
      const el = document.createElement('div');
      el.className = 'crosshair';
      el.setAttribute('aria-hidden', 'true');
      document.body.appendChild(el);
      this.cross = el;
      this.disposers.push(() => el.remove());
    }
    if (on !== this.crossShown) this.cross?.classList.toggle('is-shown', (this.crossShown = on));
    if (body !== this.crossOnBody) this.cross?.classList.toggle('is-on', (this.crossOnBody = body));
  }

  /** `__aurelith.crosshair` (#305): the mouse as a check has it, through the very same way. */
  debugCrosshair() {
    return {
      state: () => ({
        mode: this.crosshairMode,
        on: this.crosshairOn,
        framed: this.crosshairFramed,
        share: this.crosshairShare,
        held: this.mouse?.on ?? false,
        over: this.crosshairOn ? (this.hoveredEnemy?.id ?? null) : null,
        aim: this.aimPoint ? { x: this.aimSurface.x, y: this.aimSurface.y, z: this.aimSurface.z } : null,
        facing: this.playerFacing,
      }),
      mode: (mode: Mode) => this.setCrosshair(mode),
      /** No browser gives the mouse to a script: from here on it is there when the game asks. */
      pretend: () => {
        if (this.mouse) this.mouse.pretend = true;
      },
      move: (dx: number, dy: number) => this.mouseLook(dx, dy),
    };
  }
}
