/**
 * FeedbackDirector (#6): central combat juice.
 *
 * Subscribes to the typed battle bus and drives hitstop, trauma shake, camera
 * kicks, screen-space impact frames, knockback/launch/stagger and damage
 * numbers from named profiles. Profiles are tunable at runtime through
 * `__aurelith.feedback.set(...)`.
 */
import type * as THREE from 'three';
import { FEEL } from './feel';
import type { CombatEventBus, HitEvent, HitWeight, PlayerHurtEvent, KillEvent, WorldDamageEvent } from '../core/events';
import type { ImpactMode } from '../core/ImpactEffect';

export interface ImpactProfile {
  hitstop: { attacker: number; victim: number; global?: number };
  trauma: number;
  kick?: number;
  fovPunch?: number;
  impactFrame?: ImpactMode;
  frames?: number;
  knockback?: number;
  launch?: number;
  stagger?: number;
  chroma?: number;
  blur?: number;
  numbers?: 'normal' | 'big' | 'crit';
  /** Impact-frame accent colour (CSS hex). */
  accent?: string;
}

export type ProfileName = HitWeight | 'graze' | 'crit' | 'basicCrit' | 'finisher' | 'playerHurt' | 'parry' | 'corona' | 'onecut';

const BASE_PROFILES: Record<ProfileName, ImpactProfile> = {
  light: {
    hitstop: { attacker: 0.018, victim: 0.035 },
    trauma: 0.12,
    kick: 0.35,
    fovPunch: 0.4,
    impactFrame: 'flash',
    frames: 1,
    knockback: 0.45,
    stagger: 0.05,
    chroma: 0.08,
    blur: 0.1,
    numbers: 'normal',
  },
  // #83 Reed Storm: nine cuts a second; the target is held in them, not knocked out of them.
  graze: {
    hitstop: { attacker: 0, victim: 0.02 },
    trauma: 0.06,
    kick: 0.12,
    knockback: 0.05,
    stagger: 0.09,
    numbers: 'normal',
  },
  medium: {
    hitstop: { attacker: 0.028, victim: 0.06 },
    trauma: 0.24,
    kick: 0.7,
    fovPunch: 0.9,
    impactFrame: 'flash',
    frames: 2,
    knockback: 1.3,
    stagger: 0.12,
    chroma: 0.2,
    blur: 0.25,
    numbers: 'normal',
  },
  heavy: {
    hitstop: { attacker: 0.045, victim: 0.09 },
    trauma: 0.42,
    kick: 1.2,
    fovPunch: 1.8,
    impactFrame: 'ink',
    frames: 2,
    knockback: 2.6,
    launch: 4.5,
    stagger: 0.4,
    chroma: 0.4,
    blur: 0.4,
    numbers: 'big',
  },
  crit: {
    hitstop: { attacker: 0.055, victim: 0.11 },
    trauma: 0.5,
    kick: 1.4,
    fovPunch: 2.2,
    impactFrame: 'ink',
    frames: 3,
    knockback: 2.2,
    launch: 5.5,
    stagger: 0.5,
    chroma: 0.5,
    blur: 0.5,
    numbers: 'crit',
  },
  // #86: a critical plain swing. Swings land up to three times a second, so no ink frame and no launch.
  basicCrit: {
    hitstop: { attacker: 0.035, victim: 0.08 },
    trauma: 0.3,
    kick: 0.9,
    fovPunch: 1.2,
    impactFrame: 'flash',
    frames: 2,
    knockback: 1.3,
    stagger: 0.25,
    chroma: 0.25,
    blur: 0.25,
    numbers: 'crit',
  },
  cataclysm: {
    hitstop: { attacker: 0.08, victim: 0.16, global: 0.12 },
    trauma: 0.95,
    kick: 2.2,
    fovPunch: 4.5,
    impactFrame: 'crack',
    frames: 4,
    knockback: 5.5,
    launch: 8.5,
    stagger: 1.2,
    chroma: 0.4,
    blur: 0.6,
    numbers: 'crit',
  },
  finisher: {
    hitstop: { attacker: 0.06, victim: 0.14 },
    trauma: 0.6,
    kick: 1.6,
    fovPunch: 2.4,
    impactFrame: 'invert',
    frames: 2,
    knockback: 3,
    launch: 1.2,
    stagger: 0.8,
    chroma: 0.6,
    blur: 0.5,
    numbers: 'crit',
  },
  playerHurt: {
    hitstop: { attacker: 0, victim: 0 },
    trauma: 0.4,
    kick: 0.9,
    fovPunch: 1.2,
    impactFrame: 'flash',
    frames: 2,
    chroma: 0.3,
    blur: 0.3,
  },
  // #25 Black Corona: a 2-frame inverted frame, black and crimson.
  corona: {
    hitstop: { attacker: 0.07, victim: 0.16 },
    trauma: 0.62,
    kick: 1.8,
    fovPunch: 3,
    impactFrame: 'invert',
    frames: 2,
    knockback: 3.2,
    launch: 2.5,
    stagger: 0.9,
    chroma: 0.8,
    blur: 0.5,
    numbers: 'crit',
    accent: '#ff2a3c',
  },
  // #25 Hundredfold Step: every cut at once, one ink frame.
  onecut: {
    hitstop: { attacker: 0.09, victim: 0.2, global: 0.1 },
    trauma: 0.7,
    kick: 1.6,
    fovPunch: 3.2,
    impactFrame: 'ink',
    frames: 1,
    knockback: 2.4,
    launch: 1.5,
    stagger: 1,
    chroma: 0.7,
    blur: 0.6,
    numbers: 'crit',
    accent: '#e8fffb',
  },
  parry: {
    hitstop: { attacker: 0.04, victim: 0.12 },
    trauma: 0.32,
    kick: 1,
    fovPunch: 2,
    impactFrame: 'ink',
    frames: 1,
    knockback: 1.5,
    stagger: 1,
    chroma: 0.5,
    blur: 0.4,
  },
};

const PRIORITY: Record<ProfileName, number> = {
  light: 1,
  graze: 0,
  medium: 2,
  heavy: 3,
  crit: 4,
  basicCrit: 2,
  cataclysm: 6,
  finisher: 5,
  playerHurt: 3,
  parry: 4,
  corona: 7,
  onecut: 7,
};

/** Arts whose impact frame has their own colour instead of the profile's gold. */
const ACCENTS: Readonly<Record<string, string>> = { zoltraak: '#8f92ff' };

/** Arts of many cuts: they hurt and slow, and leave who they hit standing where they are. */
const ROOTED: ReadonlySet<string> = new Set(['wake', 'crescendo', 'hallow', 'lodestone', 'arrowfall', 'homeward']);

/** #83: arts whose blows are read from the steel and the target alone: no full-screen frame, even on a kill. */
const FRAMELESS: ReadonlySet<string> = new Set(['moonfang', 'zoltrain', 'zolrain', 'zolring', 'zolgrand', 'flashcut', 'stillwater', 'petal', 'reed', 'shieldrush', 'oath', 'sunder', 'faultline', 'stonebreaker', 'chainbolt', 'reaction:shock', 'stormcloud', 'cyclone', 'firestorm', 'waterspout', 'updraft', 'wildfire', 'undertow', 'icicle', 'skybolt', 'skyspear', 'heron', 'windshear', 'thunderstep', 'crescendo', 'sunfall', 'eclipsecut', 'winteredge', 'sunrend', 'cinderquake', 'dayarc', 'unbowed', 'galedraw', 'skyclap', 'stormlance', 'riptide', 'waterprison', 'rainfall', 'icespears', 'frostbreak', 'glacier', 'silence', 'stormpoints', 'swallow', 'wake', 'hallow', 'verdict', 'elsewhere', 'lodestone', 'recoil', 'longshot', 'fivefold', 'arrowfall', 'partingshot', 'homeward', 'horizon', 'sunwheel', 'toll', 'breakwater', 'featherstep', ...Array.from({ length: 11 }, (_, i) => `tidal${i}`)]);

/** #223: how large the sign of a blow is (radius, m). */
const MARK: Record<ProfileName, number> = { light: 0.95, graze: 0.5, medium: 1.15, heavy: 1.45, crit: 1.7, basicCrit: 1.35, cataclysm: 2.1, finisher: 1.8, playerHurt: 0, parry: 0, corona: 2.1, onecut: 2.1 };

export interface FeedbackHost {
  playImpact: (
    mode: ImpactMode,
    options: {
      center?: { x: number; y: number };
      frames?: number;
      intensity?: number;
      accent?: string;
      chroma?: number;
      blur?: number;
    },
  ) => void;
  addTrauma: (amount: number) => void;
  cameraKick: (dir: THREE.Vector3, amount: number) => void;
  fovPunch: (amount: number) => void;
  freezeHero: (seconds: number) => void;
  freezeEnemy: (enemy: HitEvent['target'], seconds: number) => void;
  reactEnemy: (
    enemy: HitEvent['target'],
    dir: THREE.Vector3,
    knockback: number,
    launch: number,
    stagger: number,
  ) => void;
  spawnDamageNumber: (hit: HitEvent) => void;
  /** #223: the sign at the point of contact, `size` its radius (m). */
  hitMark?: (hit: HitEvent, size: number) => void;
  project: (point: THREE.Vector3) => { x: number; y: number } | null;
  viewport: () => { width: number; height: number };
}

export class FeedbackDirector {
  private readonly profiles: Record<ProfileName, ImpactProfile>;
  private readonly unsubscribers: Array<() => void> = [];
  private intensityValue = 1;
  private reduceFlashesValue = false;
  private activeFrames = 0;
  private activePriority = 0;
  private hitCount = 0;
  private lastProfile: ProfileName | null = null;

  constructor(
    private readonly events: CombatEventBus,
    private readonly host: FeedbackHost,
    profiles: Partial<Record<ProfileName, ImpactProfile>> = {},
  ) {
    this.profiles = { ...BASE_PROFILES };
    for (const [name, patch] of Object.entries(profiles) as Array<[ProfileName, ImpactProfile]>) {
      this.profiles[name] = { ...this.profiles[name], ...patch };
    }
    this.unsubscribers.push(
      events.on('hit', (hit) => this.onHit(hit)),
      events.on('kill', (kill) => this.onKill(kill)),
      events.on('playerHurt', (hurt) => this.onPlayerHurt(hurt)),
      events.on('worldDamage', (damage) => this.onWorldDamage(damage)),
    );
  }

  get intensity(): number {
    return this.intensityValue;
  }

  get reduceFlashes(): boolean {
    return this.reduceFlashesValue;
  }

  setIntensity(value: number): void {
    this.intensityValue = Math.max(0, Math.min(1, value));
  }

  setReduceFlashes(reduce: boolean): void {
    this.reduceFlashesValue = reduce;
  }

  set(name: ProfileName, patch: Partial<ImpactProfile>): void {
    if (!this.profiles[name]) return;
    this.profiles[name] = { ...this.profiles[name], ...patch, hitstop: { ...this.profiles[name].hitstop, ...patch.hitstop } };
  }

  stats(): { hits: number; lastProfile: ProfileName | null; activeFrames: number; intensity: number; reduceFlashes: boolean } {
    return {
      hits: this.hitCount,
      lastProfile: this.lastProfile,
      activeFrames: this.activeFrames,
      intensity: this.intensityValue,
      reduceFlashes: this.reduceFlashesValue,
    };
  }

  /** Advance frame-counted impact state; called once per rendered frame. */
  update(dt: number): void {
    void dt;
    if (this.activeFrames > 0) this.activeFrames -= 1;
    else this.activePriority = 0;
  }

  private profileFor(hit: HitEvent): ProfileName {
    if (hit.source === 'hundredfold') return 'onecut';
    if (hit.source === 'reed' && hit.weight === 'light') return 'graze';
    if (hit.crit) return hit.source === 'basic' ? 'basicCrit' : 'crit';
    return hit.weight;
  }

  private onHit(hit: HitEvent): void {
    this.hitCount += 1;
    const name = this.profileFor(hit);
    const profile = this.profiles[name];
    this.lastProfile = name;
    const intensity = this.intensityValue;

    this.host.freezeEnemy(hit.target, profile.hitstop.victim * FEEL.hitStop);
    this.host.freezeHero(profile.hitstop.attacker * FEEL.hitStop);
    this.host.addTrauma(profile.trauma * intensity);
    this.host.cameraKick(hit.dir, (profile.kick ?? 0) * intensity);
    this.host.fovPunch((profile.fovPunch ?? 0) * intensity);
    const rooted = ROOTED.has(hit.source);
    this.host.reactEnemy(
      hit.target,
      hit.dir,
      rooted ? 0 : (profile.knockback ?? 0) * intensity,
      rooted ? 0 : (profile.launch ?? 0) * intensity,
      Math.min(rooted ? 0.12 : Infinity, (profile.stagger ?? 0) * intensity),
    );
    this.host.spawnDamageNumber(hit);
    // #223: every blow says it landed, whatever skill it was. What burns or arcs on its own is no blow.
    if (!hit.source.startsWith('reaction:')) this.host.hitMark?.(hit, MARK[name] * (0.6 + 0.4 * intensity));
    if (FRAMELESS.has(hit.source) || hit.frameless) return;
    // The greataxe's plain swing keeps its weight, not the ink frame.
    this.impact(name === 'heavy' && hit.source === 'basic' ? 'medium' : name, hit.point, ACCENTS[hit.source]);
  }

  private onKill(kill: KillEvent): void {
    this.lastProfile = 'finisher';
    this.host.addTrauma(this.profiles.finisher.trauma * this.intensityValue);
    this.host.cameraKick(kill.dir, (this.profiles.finisher.kick ?? 0) * this.intensityValue);
    const source = kill.target.lastHit?.source ?? '';
    if (FRAMELESS.has(source)) return;
    // One ink frame, not the negative.
    this.impact(source === 'stillwater' ? 'heavy' : 'finisher', kill.target.pos, ACCENTS[source]);
  }

  private onWorldDamage(hurt: WorldDamageEvent): void {
    const name: ProfileName =
      hurt.kind === 'cut' || hurt.radius >= 4 ? 'heavy' : hurt.kind === 'crater' ? 'medium' : 'light';
    this.host.addTrauma(this.profiles[name].trauma * 0.5 * this.intensityValue);
    // #107: a slash opens the ground a stretch at a time; a frame for each washed the whole view out.
    // #113: nor does every small hole: only what opens the ground wide does that.
    if (hurt.kind === 'crater' && hurt.radius >= 4 && !hurt.frameless) this.impact(name, hurt.point);
  }

  private onPlayerHurt(hurt: PlayerHurtEvent): void {
    this.lastProfile = 'playerHurt';
    this.host.addTrauma(this.profiles.playerHurt.trauma * this.intensityValue);
    this.host.fovPunch((this.profiles.playerHurt.fovPunch ?? 0) * this.intensityValue);
    this.impact('playerHurt', hurt.source);
  }

  /** #15: a successful parry: the `parry` profile on the attacker (ink frame, hitstop, stagger). */
  parry(target: HitEvent['target'], dir: THREE.Vector3, point: THREE.Vector3): void {
    const profile = this.profiles.parry;
    const intensity = this.intensityValue;
    this.lastProfile = 'parry';
    this.host.freezeEnemy(target, profile.hitstop.victim * FEEL.hitStop);
    this.host.freezeHero(profile.hitstop.attacker * FEEL.hitStop);
    this.host.addTrauma(profile.trauma * intensity);
    this.host.cameraKick(dir, (profile.kick ?? 0) * intensity);
    this.host.fovPunch((profile.fovPunch ?? 0) * intensity);
    this.host.reactEnemy(target, dir, (profile.knockback ?? 0) * intensity, 0, (profile.stagger ?? 0) * intensity);
    this.impact('parry', point);
  }

  /** Trigger an impact frame at a world point (or screen centre). */
  impact(name: ProfileName, point?: THREE.Vector3, accent?: string): void {
    const profile = this.profiles[name];
    const priority = PRIORITY[name];
    if (this.activeFrames > 0 && priority < this.activePriority) return;
    this.activePriority = priority;
    this.activeFrames = profile.frames ?? 1;

    let mode: ImpactMode = profile.impactFrame ?? 'flash';
    if (this.reduceFlashesValue && (mode === 'invert' || mode === 'ink' || mode === 'crack')) {
      mode = 'flash';
    }
    let center = { x: 0.5, y: 0.5 };
    if (point) {
      const screen = this.host.project(point);
      const viewport = this.host.viewport();
      if (screen && viewport.width > 0 && viewport.height > 0) {
        center = {
          x: Math.max(0, Math.min(1, screen.x / viewport.width)),
          y: Math.max(0, Math.min(1, 1 - screen.y / viewport.height)),
        };
      }
    }
    this.host.playImpact(mode, {
      center,
      frames: profile.frames ?? 1,
      intensity: this.intensityValue,
      accent: accent ?? profile.accent ?? '#ffe4a8',
      chroma: (profile.chroma ?? 0) * this.intensityValue,
      blur: (profile.blur ?? 0) * this.intensityValue,
    });
  }

  dispose(): void {
    for (const unsubscribe of this.unsubscribers) unsubscribe();
    this.unsubscribers.length = 0;
  }
}

export { BASE_PROFILES };
