import * as THREE from 'three';
import { CLASH, ClashState, beamsHeadOn, clashRates } from '../combat/beamClash';
import { ART_ELEMENTS, ECLIPSE_POWER, ENEMY_ELEMENTS, powerOf } from '../combat/elements/table';
import { ResonanceGauge } from '../combat/resonance';
import type { ShotPath } from '../game/aimPath';
import type { ChargeSpell, PathPoint } from '../game/aimShapes';
import { ECLIPSE, type Enemy, type HitWeight } from '../game/Enemies';
import { SPELLS } from '../game/content';
import { isUltimate, type UltimateId } from '../game/loadout';
import type { SpellId } from '../game/types';
import { CutIn } from '../ui/CutIn';
import { fresnelShell, tickMaterial } from '../visuals/vfx/kit/materials';
import { LAYER } from '../physics/Physics';
import { rand } from './rng';
import { ControlArts } from './ControlArts';

/**
 * Anime Arts II, Ultimates (#26): the Resonance gauge, the anime cut-in, the
 * Sanctum of the Hollow Sun (domain), Heaven's Requiem (blade rain) and the
 * Hollow Warden's eclipse beam with its clash against the Solar Cannon (#52).
 */

export const ULTIMATE = {
  sanctum: { radius: 30, duration: 12, slow: 0.6, cooldownRate: 2 },
  requiem: { radius: 12.5, blades: 60, rain: 3, portalHeight: 22, fall: 0.22, hitRadius: 2.2, bladeSP: 0.6, blastRadius: 3, blastSP: 1.1, detonateGap: 0.03, maxSlices: 4 },
  eclipse: { tick: 0.25, damage: 0.45, clashSP: 8 },
} as const;

/** What the cut-in says of each. */
const CUT_IN: Record<UltimateId, { epithet: string; color: string; accent: string; seed: number }> = {
  sanctum: { epithet: 'Domain · the eclipse obeys', color: '#1a1206', accent: '#ffd36b', seed: 26 },
  requiem: { epithet: 'Sixty blades of morning', color: '#2a2210', accent: '#fff1c4', seed: 2626 },
  cleave: { epithet: 'The world is a page', color: '#1c1216', accent: '#ffe9c9', seed: 55 },
  purple: { epithet: 'The imaginary mass', color: '#160a26', accent: '#c9a0ff', seed: 100 },
  dawnbringer: { epithet: 'Every last light', color: '#2a1a08', accent: '#ffe2a0', seed: 25 },
  risingsun: { epithet: 'And who decided that?', color: '#2a0f04', accent: '#ffb040', seed: 12 },
};

const GOLD = { core: 0xffffff, mid: 0xffd36b, edge: 0xb8741a };
const INK = { core: 0xfff6da, mid: 0xffc24a, edge: 0x2a1a08 };
const BLADE = { core: 0xffffff, mid: 0xfff6da, edge: 0xffc24a };
const ECLIPSE_FX = { core: 0xffd6e0, mid: 0xff2a5c, edge: 0x40001a };

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();
const _down = new THREE.Vector3(0, -1, 0);

interface Sanctum {
  t: number;
  x: number;
  y: number;
  z: number;
  trapped: Set<number>;
  shattered: boolean;
}

interface Blade {
  x: number;
  z: number;
  /** Seconds after the cast at which it falls. */
  at: number;
  /** Where it sticks (y of the hit, or NaN before it lands). */
  hy: number;
  tilt: number;
  yaw: number;
  portal: boolean;
  landed: boolean;
  detonated: boolean;
  slice: boolean;
}

interface Requiem {
  t: number;
  x: number;
  z: number;
  blades: Blade[];
  detonateAt: number;
  order: number[];
  next: number;
  slices: number;
  hits: number;
}

export class UltimateArts extends ControlArts {
  protected readonly resonance = new ResonanceGauge();
  protected cutIn: CutIn | null = null;
  /** What comes when the cut-in is over. */
  private pendingUltimate: (() => void) | null = null;
  private seenPerfect = 0;
  private seenParry = 0;
  private seenCorona = 0;
  private resonanceArc: SVGCircleElement | null = null;
  private portraitFrame: HTMLElement | null = null;
  private lastArc = -1;
  private sanctum: Sanctum | null = null;
  private domeMesh: THREE.Mesh | null = null;
  private domeMat: THREE.ShaderMaterial | null = null;
  private eclipseMesh: THREE.Group | null = null;
  private requiem: Requiem | null = null;
  private bladeMesh: THREE.InstancedMesh | null = null;
  private clash: { state: ClashState; warden: Enemy; fx: number; cue: number } | null = null;
  private eclipseTick = 0;
  private eclipseFx = 0;
  /** Harness: the last clash result and the last Ultimate cast. */
  private lastClash: 'hero' | 'warden' | null = null;
  private lastUltimate: UltimateId | null = null;
  private lastRequiem: { landed: number; detonated: number; hits: number; slices: number } | null = null;
  /** Domain auto-hit stats: every Starbolt fired inside, and those that landed nothing. */
  private domainStats = { bolts: 0, hits: 0 };
  /** Cast times of Sanctum bolts not yet matched by a hit: with 2× cooldowns several fly at once. */
  private readonly boltsInFlight: number[] = [];
  private readonly offCast = this.events.on('cast', (e) => {
    if (!this.sanctum || e.id !== 'basic' || e.source !== 'player') return;
    this.domainStats.bolts++;
    this.boltsInFlight.push(this.elapsed);
  });

  // ---- Resonance ---------------------------------------------------------------

  protected override applyHit(enemy: Enemy, amount: number, crit: boolean, source: string, weight: HitWeight): boolean {
    const killed = super.applyHit(enemy, amount, crit, source, weight);
    if (this.pilgrim && amount > 0) this.resonance.onDamage(amount, this.pilgrim.stats.spellPower);
    if (this.sanctum && source === 'basic') {
      this.domainStats.hits++;
      this.boltsInFlight.shift();
    }
    return killed;
  }

  private updateResonance(dt: number): void {
    if (this.perfectCount > this.seenPerfect) this.resonance.onPerfectDodge();
    if (this.parryCount > this.seenParry) this.resonance.onParry();
    if (this.corona.count > this.seenCorona) this.resonance.onCorona();
    this.seenPerfect = this.perfectCount;
    this.seenParry = this.parryCount;
    this.seenCorona = this.corona.count;
    this.resonance.update(dt, this.inCombat);
    this.resonanceArc ??= document.getElementById('hud-resonance') as SVGCircleElement | null;
    this.portraitFrame ??= this.resonanceArc?.closest('.portrait-frame') ?? null;
    const pct = Math.round(this.resonance.ratio * 100);
    if (pct !== this.lastArc && this.resonanceArc) {
      this.lastArc = pct;
      this.resonanceArc.style.strokeDasharray = `${pct} 100`;
      this.portraitFrame?.classList.toggle('is-resonant', this.resonance.full && Boolean(this.pilgrim && this.pilgrim.abilityUnlocked(this.pilgrim.ultimate)));
    }
  }

  // ---- the Ultimate key and the cut-in ------------------------------------------

  protected castUltimate(): void {
    const pilgrim = this.pilgrim;
    if (!pilgrim || this.mode !== 'playing' || this.ui.hasOpenPanel() || this.cutIn?.active) return;
    const id = pilgrim.ultimate;
    if (!pilgrim.abilityUnlocked(id)) {
      this.audio.ui();
      this.ui.showTutorial(this.lockMessage(id), 4200);
      return;
    }
    if (this.sanctum || this.requiem) {
      this.audio.ui();
      return;
    }
    if (this.dawnGather) return;
    if (!this.resonance.full) {
      this.audio.ui();
      this.showPlayerStatus('RESONANCE NOT FULL');
      return;
    }
    // #107: three are aimed first; the gauge is paid when they are let go.
    if (id === 'cleave') this.beginCleave();
    else if (id === 'sanctum' || id === 'requiem' || !this.aimUltimate(id)) this.launchUltimate(id, () => this.releaseUltimate(id, null));
  }

  /** Shows the aim of `id`; false when the cast mode has none (Quick cast). Filled by `SkillShots`. */
  protected aimUltimate(id: UltimateId): boolean {
    void id;
    return false;
  }

  /** Pay the gauge, stop the world for the cut-in, then `release`. */
  protected launchUltimate(id: UltimateId, release: () => void): void {
    if (!this.pilgrim || !this.resonance.consume()) return;
    if (this.chargeState.active) this.cancelCharge();
    this.pendingUltimate = release;
    this.lastUltimate = id;
    this.cutIn ??= new CutIn(document.body);
    if (!this.disposersHasCutIn) {
      this.disposersHasCutIn = true;
      this.disposers.push(() => this.cutIn?.dispose());
    }
    const portrait = (document.getElementById('hud-portrait-image') as HTMLImageElement | null)?.src ?? '';
    this.cutIn.play({ id, name: SPELLS[id].name, portrait, reduced: this.settings.get().accessibility.reduceFlashing, ...CUT_IN[id] });
    this.audio.cue('ultimate', { part: 'release' });
    if (id === 'sanctum' || id === 'requiem') this.events.emit('cast', { id, source: 'player', point: this.playerPos.clone() });
  }

  protected override commitCleave(samples: Parameters<ControlArts['commitCleave']>[0], eye: THREE.Vector3): void {
    if (!this.resonance.full) {
      this.cancelCleave();
      this.showPlayerStatus('RESONANCE NOT FULL');
      return;
    }
    this.cancelCleave();
    this.launchUltimate('cleave', () => this.executeCleaveStroke(samples, eye));
  }

  private disposersHasCutIn = false;

  /**
   * Called by `Game.update` before the world: while a cut-in plays, world time
   * stops and the camera holds a low angle on the hero. True while it plays.
   */
  protected tickCutIn(dt: number): boolean {
    const cut = this.cutIn;
    if (!cut?.active) {
      if (this.pendingUltimate) this.firePending();
      return false;
    }
    cut.update(dt);
    // A dramatic low angle: in front of the hero, below the chest, looking up.
    const yaw = this.playerFacing;
    const side = 0.9;
    const k = cut.progress;
    _a.set(
      this.playerPos.x + Math.sin(yaw) * 3.4 + Math.cos(yaw) * side,
      this.playerPos.y + 0.45 + k * 0.25,
      this.playerPos.z + Math.cos(yaw) * 3.4 - Math.sin(yaw) * side,
    );
    this.camera.position.copy(_a);
    this.camera.lookAt(this.playerPos.x, this.playerPos.y + 1.55, this.playerPos.z);
    if (!cut.active && this.pendingUltimate) this.firePending();
    return cut.active;
  }

  private firePending(): void {
    const release = this.pendingUltimate;
    this.pendingUltimate = null;
    if (release && this.pilgrim && !this.pilgrim.dead) release();
  }

  /** The world moves again: the art itself. `aim` is where and how it was aimed (null: at the cursor or the marked one). */
  protected releaseUltimate(id: UltimateId, aim: { point: THREE.Vector3; path: ShotPath | null } | null): void {
    switch (id) {
      case 'sanctum':
        this.performAbility('sanctum', () => this.openSanctum());
        return;
      case 'requiem': {
        const point = this.getAimTarget('requiem', 30).clone();
        this.performAbility('requiem', () => this.openRequiem(point));
        return;
      }
      case 'purple':
        this.withAim(aim, () => this.castSpell('purple'));
        return;
      case 'dawnbringer':
        // The light is gathered for a moment, and nothing stops it any more.
        this.beginCharge('dawnbringer');
        if (this.chargeState.active) this.dawnGather = { aim };
    }
  }

  private withAim(aim: { point: THREE.Vector3; path: ShotPath | null } | null, cast: () => void): void {
    this.skillShotPoint = aim?.point ?? null;
    this.skillShotPath = aim?.path ?? null;
    try {
      cast();
    } finally {
      this.skillShotPoint = null;
      this.skillShotPath = null;
    }
  }

  /** #107: Dawnbringer's light on its way into the hands. */
  private dawnGather: { aim: { point: THREE.Vector3; path: ShotPath | null } | null } | null = null;

  private updateGather(): void {
    const gather = this.dawnGather;
    if (!gather || !this.pilgrim) return;
    this.pilgrim.invuln = Math.max(this.pilgrim.invuln, 0.3);
    if (this.chargeState.active && this.chargeState.ratio < 1) return;
    this.dawnGather = null;
    if (this.chargeState.active) this.withAim(gather.aim, () => this.releaseCharge());
  }

  protected override releaseCharge(): void {
    // No key holds it: letting one go does not end it.
    if (this.dawnGather) return;
    super.releaseCharge();
  }

  protected override cancelCharge(): void {
    // Something else ended it (a panel, a change of gear): the gauge comes back.
    if (this.dawnGather && this.pilgrim && !this.pilgrim.dead) this.resonance.fill();
    this.dawnGather = null;
    super.cancelCharge();
  }

  protected override castSpell(spell: Exclude<SpellId, 'bolt'>): void {
    if (this.dawnGather) return;
    super.castSpell(spell);
  }

  // ---- Sanctum of the Hollow Sun ------------------------------------------------

  private openSanctum(): void {
    const x = this.playerPos.x;
    const z = this.playerPos.z;
    const y = this.world.heightAt(x, z);
    const trapped = new Set<number>();
    for (const e of this.enemies.all) if (e.alive && Math.hypot(e.pos.x - x, e.pos.z - z) < ULTIMATE.sanctum.radius) trapped.add(e.id);
    this.sanctum = { t: 0, x, y, z, trapped, shattered: false };
    this.domainStats = { bolts: 0, hits: 0 };
    this.boltsInFlight.length = 0;
    const dome = this.ensureDome();
    dome.position.set(x, y, z);
    dome.scale.setScalar(0.01);
    dome.visible = true;
    const eclipse = this.ensureEclipse();
    eclipse.visible = true;
    this.postFx.setGrade('ink');
    this.world.setGloom(0.35, 0);
    const kit = this.vfx.kit;
    const R = ULTIMATE.sanctum.radius;
    kit.spawn('sigil', { x, y: y + 0.08, z, from: R * 0.3, to: R * 0.9, duration: ULTIMATE.sanctum.duration, erode: 0.2, spin: 0.08, ...INK, intensity: 1.4, opacity: 0.8 });
    kit.spawn('ring', { x, y: y + 0.1, z, from: 2, to: R * 2, duration: 0.9, erode: 0.3, ...GOLD, intensity: 2.6 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const sx = x + Math.sin(a) * R * 0.92;
      const sz = z + Math.cos(a) * R * 0.92;
      kit.spawn('sigil', { x: sx, y: this.world.heightAt(sx, sz) + 0.1, z: sz, from: 2.4, to: 3.2, duration: ULTIMATE.sanctum.duration, delay: 0.3 + i * 0.05, erode: 0.25, spin: -0.4, ...GOLD, intensity: 1.8 });
    }
    kit.distort(x, y + 2, z, 1);
    this.audio.cue('sanctum', { at: this.playerPos, part: 'both' });
    this.feedback?.impact('cataclysm', _a.set(x, y + 1, z));
    this.shake(0.6, 0.8);
  }

  private ensureDome(): THREE.Mesh {
    if (!this.domeMesh) {
      const geometry = new THREE.SphereGeometry(ULTIMATE.sanctum.radius, 48, 20, 0, Math.PI * 2, 0, Math.PI / 2);
      const material = fresnelShell({ ...INK, intensity: 0.9, power: 2.8, fill: 0.02, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = 'sanctum-dome';
      mesh.frustumCulled = false;
      mesh.renderOrder = 4;
      mesh.visible = false;
      this.scene.add(mesh);
      this.domeMesh = mesh;
      this.domeMat = material;
      this.disposers.push(() => {
        mesh.removeFromParent();
        geometry.dispose();
        material.dispose();
      });
    }
    return this.domeMesh;
  }

  /** The giant eclipsed sun that replaces the sky's sun while the domain stands. */
  private ensureEclipse(): THREE.Group {
    if (!this.eclipseMesh) {
      const group = new THREE.Group();
      group.name = 'sanctum-eclipse';
      const disc = new THREE.CircleGeometry(1, 48);
      const ring = new THREE.RingGeometry(1, 1.45, 64);
      const black = new THREE.MeshBasicMaterial({ color: 0x07050a, fog: false, depthWrite: false, toneMapped: false });
      const corona = new THREE.MeshBasicMaterial({ color: 0xffc24a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, fog: false, depthWrite: false, toneMapped: false });
      const a = new THREE.Mesh(disc, black);
      const b = new THREE.Mesh(ring, corona);
      a.renderOrder = -2;
      b.renderOrder = -1;
      group.add(b, a);
      group.visible = false;
      group.frustumCulled = false;
      this.scene.add(group);
      this.eclipseMesh = group;
      this.disposers.push(() => {
        group.removeFromParent();
        disc.dispose();
        ring.dispose();
        black.dispose();
        corona.dispose();
      });
    }
    return this.eclipseMesh;
  }

  private updateSanctum(dt: number): void {
    const s = this.sanctum;
    if (!s) return;
    const cfg = ULTIMATE.sanctum;
    s.t += dt;
    const dome = this.domeMesh;
    if (dome) {
      const grow = Math.min(1, s.t / 0.8);
      const k = 1 - Math.pow(1 - grow, 3);
      dome.scale.setScalar(Math.max(0.01, k));
      if (this.domeMat) tickMaterial(this.domeMat, this.elapsed);
    }
    const eclipse = this.eclipseMesh;
    if (eclipse) {
      // Far along the sun's direction from the camera, always facing it.
      this.world.sunDirection(_dir);
      eclipse.position.copy(this.camera.position).addScaledVector(_dir, 600);
      eclipse.scale.setScalar(70 + Math.min(1, s.t / 1.2) * 30);
      eclipse.quaternion.copy(this.camera.quaternion);
    }
    // Cooldowns run at double speed inside.
    const pilgrim = this.pilgrim;
    if (pilgrim) {
      for (const key of Object.keys(pilgrim.cooldowns) as SpellId[]) {
        if (pilgrim.cooldowns[key] > 0) pilgrim.cooldowns[key] = Math.max(0, pilgrim.cooldowns[key] - dt * (cfg.cooldownRate - 1));
      }
    }
    // Hollow inside are slowed and cannot leave.
    const R = cfg.radius - 1;
    for (const e of this.enemies.all) {
      if (!e.alive) continue;
      const dx = e.pos.x - s.x;
      const dz = e.pos.z - s.z;
      const d = Math.hypot(dx, dz);
      if (d < R) s.trapped.add(e.id);
      if (!s.trapped.has(e.id)) continue;
      e.slowFactor = Math.min(e.slowFactor, cfg.slow);
      e.slowTimer = Math.max(e.slowTimer, 0.2);
      if (d > R) {
        e.pos.x = s.x + (dx / d) * R;
        e.pos.z = s.z + (dz / d) * R;
      }
    }
    if (s.t >= cfg.duration) this.shatterSanctum();
  }

  private shatterSanctum(): void {
    const s = this.sanctum;
    if (!s) return;
    this.sanctum = null;
    if (this.domeMesh) this.domeMesh.visible = false;
    if (this.eclipseMesh) this.eclipseMesh.visible = false;
    this.postFx.setGrade('golden');
    this.world.setGloom(0, 0);
    const kit = this.vfx.kit;
    const R = ULTIMATE.sanctum.radius;
    // Glass shards: arcs of the dome tumbling down.
    for (let i = 0; i < 28; i++) {
      const a = rand() * Math.PI * 2;
      const el = rand() * Math.PI * 0.45;
      const x = s.x + Math.sin(a) * Math.cos(el) * R;
      const z = s.z + Math.cos(a) * Math.cos(el) * R;
      const y = s.y + Math.sin(el) * R;
      kit.spawn('arc', { x, y, z, yaw: a, pitch: rand() * 2 - 1, roll: rand() * 3, from: 1.6 + rand() * 2, to: 1.2, duration: 1.2 + rand() * 0.6, delay: rand() * 0.2, erode: 0.4, spin: (rand() - 0.5) * 6, rise: -8 - rand() * 6, ...INK, intensity: 2 });
    }
    kit.spawn('ring', { x: s.x, y: s.y + 0.2, z: s.z, from: R * 1.6, to: R * 2.4, duration: 0.7, erode: 0.35, ...GOLD, intensity: 2.2 });
    kit.distort(s.x, s.y + 4, s.z, 1);
    this.audio.cue('sanctum_shatter', { at: _a.set(s.x, s.y + 4, s.z), part: 'release' });
    // The camera pulls back as the sky returns.
    this.cameraKick(_dir.set(-Math.sin(this.playerFacing), 0.4, -Math.cos(this.playerFacing)), 2.4);
    this.shake(0.5, 0.6);
  }

  /** Inside the dome every art finds its mark: aims snap to the nearest Hollow inside. */
  protected override getAimTarget(spell: Exclude<SpellId, 'bolt'>, maxRange = 22): THREE.Vector3 {
    const point = super.getAimTarget(spell, maxRange);
    // #77: a wall goes where it was aimed, not onto a Hollow.
    if (spell === 'bastion' || spell === 'lattice' || spell === 'veil' || spell === 'glacier') return point;
    // #101: nor does the pillar meant for the hero's own feet.
    if ((spell === 'upheaval' || spell === 'updraft') && Math.hypot(point.x - this.playerPos.x, point.z - this.playerPos.z) < 1.2) return point;
    return this.domainSnap(point);
  }

  /** The same for arts that fly (#96), at the body; the preview shows it. */
  protected override shotAim(enemy: Enemy | null, out: PathPoint = { x: 0, y: 0, z: 0 }): PathPoint {
    super.shotAim(enemy, out);
    const mark = enemy?.alive ? null : this.nearestTrapped(out);
    if (mark) {
      out.x = mark.pos.x;
      out.y = mark.pos.y + mark.model.height * 0.55;
      out.z = mark.pos.z;
    }
    return out;
  }

  private domainSnap(point: THREE.Vector3): THREE.Vector3 {
    const mark = this.nearestTrapped(point);
    return mark ? point.copy(mark.pos) : point;
  }

  private nearestTrapped(point: { x: number; z: number }): Enemy | null {
    const s = this.sanctum;
    if (!s) return null;
    let best: Enemy | null = null;
    let bestD = Infinity;
    for (const e of this.enemies.all) {
      if (!e.alive || !s.trapped.has(e.id)) continue;
      const d = Math.hypot(e.pos.x - point.x, e.pos.z - point.z);
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    return best;
  }

  protected override fireChargedArt(spell: ChargeSpell, ratio: number, aimed: THREE.Vector3 | null): void {
    if (this.sanctum) {
      const aim = aimed ?? this.aimPoint?.clone() ?? this.getAimTarget(spell, 40).clone();
      super.fireChargedArt(spell, ratio, this.domainSnap(aim));
      return;
    }
    super.fireChargedArt(spell, ratio, aimed);
  }

  /** Basic projectiles home on the nearest trapped Hollow when nothing is marked. */
  protected override tryBasicAttack(): boolean {
    if (this.sanctum && !this.selectedEnemy?.alive) {
      const best = this.nearestTrapped(this.playerPos);
      if (best) this.selectEnemy(best);
    }
    return super.tryBasicAttack();
  }

  /** #69: the attack key snaps to it too, without marking it. */
  protected override freeAimSnap(): Enemy | null {
    return this.nearestTrapped(this.playerPos) ?? super.freeAimSnap();
  }

  // ---- Heaven's Requiem ------------------------------------------------------------

  private openRequiem(point: THREE.Vector3): void {
    const cfg = ULTIMATE.requiem;
    const blades: Blade[] = [];
    for (let i = 0; i < cfg.blades; i++) {
      // Even coverage: sunflower spiral with jitter.
      const r = cfg.radius * Math.sqrt((i + 0.5) / cfg.blades);
      const a = i * 2.39996 + rand() * 0.5;
      blades.push({
        x: point.x + Math.sin(a) * r,
        z: point.z + Math.cos(a) * r,
        at: (i / cfg.blades) * cfg.rain + rand() * 0.05,
        hy: Number.NaN,
        tilt: (rand() - 0.5) * 0.4,
        yaw: rand() * Math.PI * 2,
        portal: false,
        landed: false,
        detonated: false,
        slice: false,
      });
    }
    // Shuffle the fall order so the rain is not a spiral.
    for (let i = blades.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const t = blades[i].at;
      blades[i].at = blades[j].at;
      blades[j].at = t;
    }
    const order = blades.map((_, i) => i).sort((a, b) => Math.hypot(blades[a].x - point.x, blades[a].z - point.z) - Math.hypot(blades[b].x - point.x, blades[b].z - point.z));
    this.requiem = { t: 0, x: point.x, z: point.z, blades, detonateAt: cfg.rain + cfg.fall + 0.5, order, next: 0, slices: 0, hits: 0 };
    this.ensureBlades();
    this.audio.cue('requiem', { at: point, part: 'release' });
    const y = this.world.heightAt(point.x, point.z);
    this.vfx.kit.spawn('sigil', { x: point.x, y: y + cfg.portalHeight, z: point.z, from: cfg.radius * 0.6, to: cfg.radius * 1.15, duration: cfg.rain + 0.6, erode: 0.3, spin: 0.2, ...BLADE, intensity: 1.6, opacity: 0.7 });
  }

  private ensureBlades(): THREE.InstancedMesh {
    if (!this.bladeMesh) {
      const geometry = new THREE.ConeGeometry(0.17, 2.6, 4, 1);
      geometry.rotateX(Math.PI); // point down
      const material = new THREE.MeshStandardMaterial({ color: 0xfff6da, emissive: 0xffd36b, emissiveIntensity: 2.2, metalness: 0.4, roughness: 0.25 });
      const mesh = new THREE.InstancedMesh(geometry, material, ULTIMATE.requiem.blades);
      mesh.name = 'requiem-blades';
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.scene.add(mesh);
      this.bladeMesh = mesh;
      this.disposers.push(() => {
        mesh.removeFromParent();
        geometry.dispose();
        material.dispose();
      });
    }
    return this.bladeMesh;
  }

  private updateRequiem(dt: number): void {
    const r = this.requiem;
    const pilgrim = this.pilgrim;
    if (!r || !pilgrim) return;
    const cfg = ULTIMATE.requiem;
    r.t += dt;
    const kit = this.vfx.kit;
    const mesh = this.ensureBlades();
    const SP = pilgrim.stats.spellPower;
    let n = 0;
    for (const b of r.blades) {
      const ground = this.world.heightAt(b.x, b.z);
      const top = ground + cfg.portalHeight;
      // A portal opens just before its blade falls.
      if (!b.portal && r.t >= b.at - 0.35) {
        b.portal = true;
        kit.spawn('sigil', { x: b.x, y: top, z: b.z, from: 0.4, to: 1.3, duration: 0.8, erode: 0.35, spin: 2, ...BLADE, intensity: 2.2 });
      }
      if (r.t < b.at || b.detonated) continue;
      if (!b.landed) {
        if (Number.isNaN(b.hy)) {
          // Stick into whatever is below: props, walls and members, or the ground.
          const hit = this.world.physics.raycast(_a.set(b.x, top, b.z), _down, cfg.portalHeight + 4, LAYER.TERRAIN | LAYER.STATIC | LAYER.PROP | LAYER.MEMBER);
          b.hy = hit ? hit.point.y : ground;
          b.slice = Boolean(hit && hit.point.y - ground > 0.8);
        }
        const k = Math.min(1, (r.t - b.at) / cfg.fall);
        const y = top + (b.hy - top) * k * k;
        _q.setFromEuler(_e.set(b.tilt * k, b.yaw, 0));
        _m.compose(_a.set(b.x, y + 1.3, b.z), _q, _s.set(1, 1, 1));
        mesh.setMatrixAt(n++, _m);
        if (k >= 1) {
          b.landed = true;
          this.bladeImpact(b, SP);
        }
        continue;
      }
      _q.setFromEuler(_e.set(b.tilt, b.yaw, 0));
      _m.compose(_a.set(b.x, b.hy + 0.9, b.z), _q, _s.set(1, 1, 1));
      mesh.setMatrixAt(n++, _m);
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    // The finale: every stuck blade detonates in sequence, rippling outward.
    if (r.t >= r.detonateAt) {
      const due = Math.floor((r.t - r.detonateAt) / cfg.detonateGap) + 1;
      while (r.next < Math.min(due, r.order.length)) {
        const b = r.blades[r.order[r.next++]];
        if (b.landed && !b.detonated) this.detonateBlade(b, SP, r.next === r.order.length);
      }
      if (r.next >= r.order.length) {
        const c = _b.set(r.x, this.world.heightAt(r.x, r.z), r.z);
        this.world.damageDestruction(c, 6, SP * 2, { heavy: true, color: GOLD.mid, craterRadius: 6, craterDepth: 1.8 });
        this.feedback?.impact('cataclysm', c);
        this.audio.cue('requiem_detonate', { at: c, part: 'both' });
        kit.distort(r.x, c.y + 1, r.z, 1);
        this.shake(0.9, 1);
        this.lastRequiem = { landed: r.blades.filter((b) => b.landed).length, detonated: r.blades.filter((b) => b.detonated).length, hits: r.hits, slices: r.slices };
        this.requiem = null;
        mesh.count = 0;
      }
    }
  }

  private bladeImpact(b: Blade, SP: number): void {
    const cfg = ULTIMATE.requiem;
    const r = this.requiem;
    if (!r) return;
    const at = _b.set(b.x, b.hy, b.z);
    for (const e of this.enemies.all) {
      if (!e.alive || Math.hypot(e.pos.x - b.x, e.pos.z - b.z) > cfg.hitRadius + e.radius) continue;
      const rolled = this.rollDamage(SP * cfg.bladeSP);
      this.applyHit(e, rolled.damage, rolled.crit, 'requiem', 'medium');
      r.hits++;
    }
    if (b.slice && r.slices < cfg.maxSlices) {
      // A blade through a prop cuts it (#21): a short vertical slice along the blade's yaw.
      r.slices++;
      const sx = Math.sin(b.yaw) * 1.6;
      const sz = Math.cos(b.yaw) * 1.6;
      this.world.slicePath([{ x: b.x - sx, z: b.z - sz }, { x: b.x + sx, z: b.z + sz }], 0.1, this.playerPos, null, { roll: Math.PI / 2, top: 8, rock: false });
    }
    this.world.damageDestruction(at, 1.2, SP * cfg.bladeSP, { color: BLADE.mid });
    this.vfx.kit.spawn('ring', { x: b.x, y: b.hy + 0.1, z: b.z, from: 0.3, to: 2.2, duration: 0.3, erode: 0.35, ...BLADE, intensity: 2.2 });
    if (r.blades.indexOf(b) % 6 === 0) this.audio.cue('requiem', { at, part: 'impact', gain: 0.6 });
  }

  private detonateBlade(b: Blade, SP: number, last: boolean): void {
    const cfg = ULTIMATE.requiem;
    b.detonated = true;
    const at = _b.set(b.x, b.hy + 0.6, b.z);
    for (const e of this.enemies.all) {
      if (!e.alive || Math.hypot(e.pos.x - b.x, e.pos.z - b.z) > cfg.blastRadius + e.radius) continue;
      const rolled = this.rollDamage(SP * cfg.blastSP);
      this.applyHit(e, rolled.damage, rolled.crit, 'requiem', last ? 'cataclysm' : 'heavy');
    }
    this.elements.blast('requiem', at, cfg.blastRadius);
    this.world.damageDestruction(at, cfg.blastRadius, SP * cfg.blastSP, { heavy: true, color: GOLD.mid });
    this.vfx.matter.fireBurst(b.x, b.hy, b.z, 1, 'sun');
  }

  // ---- the Warden's eclipse beam and the clash (#52) ---------------------------------

  private updateEclipse(dt: number): void {
    let warden: Enemy | null = null;
    for (const e of this.enemies.all) if (e.alive && e.eclipse) warden = e;
    if (!warden?.eclipse) {
      if (this.clash) this.endClash(null);
      return;
    }
    const beam = warden.eclipse;
    const pouring = beam.t >= beam.windup;
    const wy = warden.pos.y + warden.model.height * 0.62;
    const kit = this.vfx.kit;
    // The clash: the Solar Cannon meets the beam head-on.
    const cannon = this.cannon;
    if (!this.clash && pouring && cannon && beamsHeadOn(this.playerPos.x, this.playerPos.z, cannon.yaw, warden.pos.x, warden.pos.z, beam.yaw)) {
      const length = Math.hypot(warden.pos.x - this.playerPos.x, warden.pos.z - this.playerPos.z);
      // #77: a fuller Cannon presses harder.
      const rates = clashRates({ element: ART_ELEMENTS.cannon.element, power: powerOf(ART_ELEMENTS.cannon, cannon.ratio) }, { element: ENEMY_ELEMENTS.eclipse.element, power: ECLIPSE_POWER });
      this.clash = { state: new ClashState(length, rates), warden, fx: 0, cue: 0 };
      this.lastClash = null;
      this.showPlayerStatus('CLASH · STRIKE TO PUSH');
    }
    const clash = this.clash;
    let reach: number = ECLIPSE.range;
    // #77: walls hold the beam up, and other beams and orbs can meet it.
    if (pouring && !clash) reach = this.elements.eclipse(warden.id, warden.pos, beam.yaw, ECLIPSE.range, ECLIPSE.halfWidth, wy, this.eclipseTick - dt <= 0);
    if (clash) {
      const result = clash.state.update(dt);
      const d = clash.state.d;
      reach = clash.state.length - d;
      // Both beams are held at the clash point.
      if (this.cannon) {
        this.cannon.t = Math.min(this.cannon.t, this.cannon.duration - 0.2);
        this.cannon.dist = Math.max(1, d);
      }
      beam.t = Math.min(beam.t, beam.windup + beam.duration - 0.2);
      const ux = (warden.pos.x - this.playerPos.x) / clash.state.length;
      const uz = (warden.pos.z - this.playerPos.z) / clash.state.length;
      const cx = this.playerPos.x + ux * d;
      const cz = this.playerPos.z + uz * d;
      const cy = (this.playerPos.y + 1.4 + wy) / 2;
      clash.fx -= dt;
      if (clash.fx <= 0) {
        clash.fx = 0.05;
        kit.spawn('ring', { x: cx, y: cy, z: cz, normal: _dir.set(ux, 0, uz), from: 0.6, to: 3.6, duration: 0.25, erode: 0.35, ...ECLIPSE_FX, intensity: 2.4 });
        kit.spawn('orb', { x: cx, y: cy, z: cz, from: 1.6, to: 0.9, duration: 0.12, erode: 0.4, core: 0xffffff, mid: 0xffe0a0, edge: 0xff2a5c, intensity: 2.6 });
      }
      clash.cue -= dt;
      if (clash.cue <= 0) {
        clash.cue = 1;
        this.audio.cue('clash', { at: _a.set(cx, cy, cz), part: 'release' });
        kit.distort(cx, cy, cz, 0.5);
      }
      if (result) this.endClash(result);
    }
    // Draw the beam (windup: a thin tell; pour: the beam itself).
    this.eclipseFx -= dt;
    if (this.eclipseFx <= 0) {
      this.eclipseFx = 0.045;
      const len = pouring ? reach : ECLIPSE.range;
      const pitch = 0;
      kit.spawn('beam', {
        x: warden.pos.x + Math.sin(beam.yaw) * 1.2,
        y: wy,
        z: warden.pos.z + Math.cos(beam.yaw) * 1.2,
        yaw: beam.yaw,
        pitch,
        from: pouring ? [ECLIPSE.halfWidth * 1.6, ECLIPSE.halfWidth * 1.6, len] : [0.12, 0.12, len],
        to: pouring ? [ECLIPSE.halfWidth * 1.9, ECLIPSE.halfWidth * 1.9, len] : [0.18, 0.18, len],
        duration: 0.09,
        erode: 0.3,
        ...ECLIPSE_FX,
        intensity: pouring ? 2.4 : 1.4,
      });
    }
    // Unclashed, the beam burns the hero.
    if (pouring && !clash) {
      this.eclipseTick -= dt;
      if (this.eclipseTick <= 0) {
        this.eclipseTick = ULTIMATE.eclipse.tick;
        const ux = Math.sin(beam.yaw);
        const uz = Math.cos(beam.yaw);
        const px = this.playerPos.x - warden.pos.x;
        const pz = this.playerPos.z - warden.pos.z;
        const along = px * ux + pz * uz;
        const lateral = Math.abs(px * uz - pz * ux);
        if (along > 0 && along < reach && lateral < ECLIPSE.halfWidth + 0.5) {
          this.onPlayerHit(warden.damage * ULTIMATE.eclipse.damage, false, _a.set(warden.pos.x, wy, warden.pos.z), warden);
        }
      }
    }
  }

  private endClash(result: 'hero' | 'warden' | null): void {
    const clash = this.clash;
    this.clash = null;
    if (!clash || !result) return;
    this.lastClash = result;
    const warden = clash.warden;
    const pilgrim = this.pilgrim;
    if (result === 'hero' && pilgrim) {
      // The Warden breaks: its beam dies, it staggers and takes the Cannon's full force.
      warden.eclipse = null;
      warden.staggerTimer = Math.max(warden.staggerTimer, CLASH.stagger);
      this.enemies.react(warden, _dir.set(warden.pos.x - this.playerPos.x, 0, warden.pos.z - this.playerPos.z).normalize(), 1, 0, CLASH.stagger);
      const rolled = this.rollDamage(pilgrim.stats.spellPower * ULTIMATE.eclipse.clashSP);
      this.applyHit(warden, rolled.damage, true, 'cannon', 'cataclysm');
      const kit = this.vfx.kit;
      const y = warden.pos.y + warden.model.height * 0.6;
      kit.spawn('orb', { x: warden.pos.x, y, z: warden.pos.z, from: 1, to: 6, duration: 0.4, erode: 0.35, core: 0xffffff, mid: 0xffd36b, edge: 0xff8a2a, intensity: 2.8 });
      kit.spawn('ring', { x: warden.pos.x, y: y - 1, z: warden.pos.z, from: 1, to: 14, duration: 0.6, erode: 0.3, core: 0xffffff, mid: 0xffd36b, edge: 0xff8a2a, intensity: 2.4 });
      kit.distort(warden.pos.x, y, warden.pos.z, 1);
      this.feedback?.impact('cataclysm', _a.set(warden.pos.x, y, warden.pos.z));
      this.audio.cue('clash', { at: _a, part: 'impact' });
      this.showPlayerStatus('THE ECLIPSE BREAKS');
      this.stopCannon();
    } else if (result === 'warden') {
      // The eclipse wins: the Cannon dies and the hero is thrown back.
      this.stopCannon();
      this.onPlayerHit(warden.damage * 1.2, true, _a.set(warden.pos.x, warden.pos.y + 1.5, warden.pos.z), warden);
      this.showPlayerStatus('OVERWHELMED');
    }
  }

  /** While clashing, every attack press pushes the clash point. */
  protected override attackPress(): void {
    if (this.clash) {
      this.clash.state.press();
      return;
    }
    super.attackPress();
  }

  // ---- frame / reset / debug -----------------------------------------------------

  protected updateUltimateArts(dt: number): void {
    this.updateResonance(dt);
    this.updateGather();
    this.updateSanctum(dt);
    this.updateRequiem(dt);
    this.updateEclipse(dt);
    this.updateElements(dt, dt * this.worldTimeScale());
  }

  protected resetUltimateArts(): void {
    this.resetElements();
    this.dawnGather = null;
    this.pendingUltimate = null;
    this.resonance.reset();
    this.seenPerfect = this.perfectCount;
    this.seenParry = this.parryCount;
    this.seenCorona = this.corona.count;
    if (this.sanctum) {
      this.sanctum = null;
      this.postFx.setGrade('golden');
    }
    if (this.domeMesh) this.domeMesh.visible = false;
    if (this.eclipseMesh) this.eclipseMesh.visible = false;
    this.requiem = null;
    if (this.bladeMesh) this.bladeMesh.count = 0;
    this.clash = null;
    this.pendingUltimate = null;
    if (this.cutIn?.active) this.cutIn.skip();
    this.lastArc = -1;
  }

  /** Harness surface (`__aurelith.ultimate`). */
  debugUltimate(): {
    state: () => {
      resonance: number;
      full: boolean;
      ultimate: string;
      cutIn: { active: boolean; skippable: boolean; progress: number; lastEnd: string | null };
      sanctum: { t: number; trapped: number; grade: string; x: number; z: number } | null;
      requiem: { t: number; landed: number; detonated: number; hits: number; slices: number } | null;
      clash: { d: number; length: number; ratio: number; presses: number } | null;
      lastClash: string | null;
      lastRequiem: { landed: number; detonated: number; hits: number; slices: number } | null;
      lastUltimate: string | null;
      domain: { bolts: number; hits: number; misses: number };
      eclipse: { id: number; t: number; yaw: number; pouring: boolean } | null;
      control: ReturnType<ControlArts['controlState']>;
    };
    fill: () => void;
    set: (id: string) => boolean;
    cast: () => boolean;
    skip: () => boolean;
    resetSeen: () => void;
    eclipse: (enemyId: number) => boolean;
    press: () => boolean;
  } {
    return {
      state: () => {
        const s = this.sanctum;
        const r = this.requiem;
        const c = this.clash;
        const w = this.enemies.all.find((e) => e.alive && e.eclipse);
        return {
          resonance: this.resonance.value,
          full: this.resonance.full,
          ultimate: this.pilgrim?.ultimate ?? '',
          cutIn: { active: Boolean(this.cutIn?.active), skippable: Boolean(this.cutIn?.skippable), progress: this.cutIn?.progress ?? 0, lastEnd: this.cutIn?.lastEnd ?? null },
          sanctum: s ? { t: s.t, trapped: s.trapped.size, grade: this.postFx.grade, x: s.x, z: s.z } : null,
          requiem: r ? { t: r.t, landed: r.blades.filter((b) => b.landed).length, detonated: r.blades.filter((b) => b.detonated).length, hits: r.hits, slices: r.slices } : null,
          clash: c ? { d: c.state.d, length: c.state.length, ratio: c.state.ratio, presses: c.state.presses } : null,
          lastClash: this.lastClash,
          lastRequiem: this.lastRequiem,
          lastUltimate: this.lastUltimate,
          // The last bolt counts as a miss if nothing has landed since it was fired.
          // A bolt unmatched this long after its cast never landed.
          domain: { ...this.domainStats, misses: this.boltsInFlight.filter((t) => this.elapsed - t > 1.2).length },
          eclipse: w?.eclipse ? { id: w.id, t: w.eclipse.t, yaw: w.eclipse.yaw, pouring: w.eclipse.t >= w.eclipse.windup } : null,
          control: this.controlState(),
        };
      },
      fill: () => {
        this.resonance.add(1000);
      },
      set: (id) => {
        if (!this.pilgrim || !isUltimate(id)) return false;
        return this.setUltimateChoice(id);
      },
      cast: () => {
        const before = this.lastUltimate;
        this.lastUltimate = null;
        this.castUltimate();
        const ok = this.lastUltimate !== null;
        if (!ok) this.lastUltimate = before;
        return ok;
      },
      skip: () => this.cutIn?.skip() ?? false,
      resetSeen: () => {
        this.cutIn ??= new CutIn(document.body);
        this.cutIn.resetSeen();
      },
      eclipse: (enemyId) => {
        const e = this.enemies.all.find((x) => x.id === enemyId && x.alive);
        if (!e) return false;
        this.enemies.beginEclipse(e, this.playerPos);
        return true;
      },
      press: () => {
        if (!this.clash) return false;
        this.clash.state.press();
        return true;
      },
    };
  }
}
