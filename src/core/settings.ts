/**
 * Player settings (#9): one typed object persisted to
 * `localStorage 'aurelith.settings.v1'`, validated on load, migrated from the
 * pre-settings keys, and exposed as a small reactive store.
 */
import { DEFAULT_BINDINGS, migrateAttackKey, migrateComfortKeys, migrateMovedBindings, migrateParryKey, migrateLegacyBindings, sanitizeBindings, type ActionId } from './bindings';
import { CROSSHAIR_MODES, type CrosshairMode } from '../game/crosshair';
import type { WeatherHold } from '../world/weather';

export type TimeOfDay = 'flow' | 'dawn' | 'day' | 'gold' | 'night';
export type GraphicsPreset = 'low' | 'medium' | 'high' | 'ultra' | 'custom';
export type ShadowQuality = 'off' | 'low' | 'high' | 'ultra';
export type AntiAlias = 'off' | 'smaa' | 'msaa';
export type BloomQuality = 'low' | 'high';
export type DamageNumbers = 'off' | 'on' | 'merged';
/** What the HUD editor can resize on its own (#151); `target` is the enemy and boss bar. */
export const HUD_PARTS = ['bar', 'map', 'vitals', 'objective', 'buttons', 'target'] as const;
export type HudPart = (typeof HUD_PARTS)[number];
export const HUD_PART_RANGE = { min: 0.6, max: 1.6 } as const;
/** The whole HUD, on top of each part's own size. */
export const HUD_SCALE_RANGE = { min: 0.75, max: 1.4 } as const;

export interface GraphicsSettings {
  preset: GraphicsPreset;
  /** Render resolution multiplier, 0.5–1. */
  renderScale: number;
  /** Let the frame-time governor lower resolution under load. */
  adaptive: boolean;
  shadows: ShadowQuality;
  /** Grass and flower density, 0.25–1. */
  vegetation: number;
  /** Fog and far-plane multiplier, 0.6–1.4. */
  viewDistance: number;
  bloom: boolean;
  /** Bloom mip chain (#19): low = 3 levels at half resolution, high = 6 levels. */
  bloomQuality: BloomQuality;
  /** Screen-space ambient occlusion (N8AO, #19). */
  ambientOcclusion: boolean;
  /** SMAA (post) or MSAA ×4 (render target), never both (#19). */
  antialias: AntiAlias;
  /** Sun shafts through the scene (#19). */
  godRays: boolean;
  /** Screen-space impact frames (#6). */
  impactPass: boolean;
  /** Faceted low-poly terrain shading (#18 art toggle; not part of presets). */
  terrainFacets: boolean;
  /** #138: the day passes, or one hour is held (not part of presets). */
  timeOfDay: TimeOfDay;
  /** #139: showers come and go, never, or it rains (not part of presets). */
  weather: WeatherHold;
  /** Active physics debris bodies (#5); the current debris field honours it. */
  debrisCap: number;
  /** Particle budget multiplier (#16), 0.25–1.5. */
  particleBudget: number;
  /** 0 = unlocked. */
  fpsCap: 0 | 30 | 60 | 120;
  showFps: boolean;
  /** #238: the stats window (F3). */
  stats: boolean;
}

export interface AudioSettings {
  master: number;
  music: number;
  sfx: number;
  ambience: number;
  voice: number;
  muted: boolean;
  muteUnfocused: boolean;
}

export interface ControlSettings {
  bindings: Record<ActionId, string>;
  mouseSensitivity: number;
  invertY: boolean;
  cameraDistance: number;
  fov: number;
  /** Follow-camera smoothing multiplier, 0.5 (snappy) – 2 (floaty). */
  cameraSmoothing: number;
  cameraRecenter: boolean;
  /** #178: the camera keeps the marked enemy in front (off: the camera is the player's alone). */
  cameraFollowsMark: boolean;
  clickToMove: boolean;
  /** #305: the crosshair with the mouse on the camera: by itself in a fight, always, or never. */
  crosshair: CrosshairMode;
  /** Press once to charge, again to release (Zoltraak, Rasengan, Thunder). */
  toggleCharge: boolean;
  /** #97: a parry key the player had chosen, still to be explained ('' once told). */
  parryNotice: string;
  /** #31: aim on press + cast on release (`skillshot`), or cast on press (`quick`). */
  castMode: CastMode;
  /** #32: fullscreen + Keyboard Lock (Chromium) when a run starts from the title. */
  immersiveFullscreen: boolean;
}

/**
 * `click` (#54, default): an art key arms the preview, left click casts, holding
 * left click charges. `skillshot` (#31): release the key to cast. `quick`: cast on press.
 */
export type CastMode = 'click' | 'skillshot' | 'quick';

export interface InterfaceSettings extends Record<`${HudPart}Scale`, number> {
  hudScale: number;
  hudOpacity: number;
  damageNumbers: DamageNumbers;
  combatLog: boolean;
}

export interface AccessibilitySettings {
  /** Camera shake, 0–1. */
  shake: number;
  reduceFlashing: boolean;
  /** Impact-frame strength, 0–1. */
  impactIntensity: number;
  highContrastTelegraphs: boolean;
}

export interface Settings {
  /** 2 (#54): cast mode `click` (key aims, left click casts) became the default. 3 (#57): QERFZXC. 4 (#63): Tidal 1–4, parry RMB. 5 (#64): flight on `. 6 (#69): V attacks, Tab locks on. 7 (#97): Parry is a skill; right click is the camera's. 8 (#103): Tab no longer locks on. */
  version: 12;
  /** Set once the first-launch GPU benchmark has chosen a preset. */
  autoDetected: boolean;
  graphics: GraphicsSettings;
  audio: AudioSettings;
  controls: ControlSettings;
  interface: InterfaceSettings;
  accessibility: AccessibilitySettings;
}

export type SettingsSection = Exclude<keyof Settings, 'version' | 'autoDetected'>;

export const STORAGE_KEY = 'aurelith.settings.v1';

type PresetValues = Omit<GraphicsSettings, 'preset' | 'showFps' | 'stats' | 'fpsCap' | 'terrainFacets' | 'timeOfDay' | 'weather'>;

export const GRAPHICS_PRESETS: Record<Exclude<GraphicsPreset, 'custom'>, PresetValues> = {
  low: {
    renderScale: 0.7,
    adaptive: true,
    shadows: 'off',
    vegetation: 0.45,
    viewDistance: 0.75,
    bloom: false,
    bloomQuality: 'low',
    ambientOcclusion: false,
    antialias: 'smaa',
    godRays: false,
    impactPass: true,
    debrisCap: 120,
    particleBudget: 0.5,
  },
  medium: {
    renderScale: 0.85,
    adaptive: true,
    shadows: 'low',
    vegetation: 0.75,
    viewDistance: 0.9,
    bloom: true,
    bloomQuality: 'low',
    ambientOcclusion: false,
    antialias: 'smaa',
    godRays: false,
    impactPass: true,
    debrisCap: 250,
    particleBudget: 0.75,
  },
  high: {
    renderScale: 1,
    adaptive: true,
    shadows: 'high',
    vegetation: 1,
    viewDistance: 1,
    bloom: true,
    bloomQuality: 'high',
    ambientOcclusion: true,
    antialias: 'smaa',
    godRays: true,
    impactPass: true,
    debrisCap: 400,
    particleBudget: 1,
  },
  ultra: {
    renderScale: 1,
    adaptive: false,
    shadows: 'ultra',
    vegetation: 1,
    viewDistance: 1.3,
    bloom: true,
    bloomQuality: 'high',
    ambientOcclusion: true,
    antialias: 'msaa',
    godRays: true,
    impactPass: true,
    debrisCap: 700,
    particleBudget: 1.25,
  },
};

export function defaultSettings(): Settings {
  return {
    version: 12,
    autoDetected: false,
    graphics: { preset: 'high', ...GRAPHICS_PRESETS.high, terrainFacets: true, timeOfDay: 'flow', weather: 'flow', fpsCap: 0, showFps: false, stats: false },
    audio: {
      master: 0.9,
      music: 0.8,
      sfx: 0.9,
      ambience: 0.8,
      voice: 1,
      muted: false,
      muteUnfocused: true,
    },
    controls: {
      bindings: { ...DEFAULT_BINDINGS },
      mouseSensitivity: 1,
      invertY: false,
      cameraDistance: 9.8,
      fov: 55,
      cameraSmoothing: 1,
      cameraRecenter: true,
      cameraFollowsMark: true,
      clickToMove: false,
      crosshair: 'auto',
      toggleCharge: false,
      parryNotice: '',
      castMode: 'click',
      immersiveFullscreen: true,
    },
    interface: {
      hudScale: 1,
      hudOpacity: 1,
      damageNumbers: 'merged',
      combatLog: false,
      barScale: 1,
      mapScale: 1,
      vitalsScale: 1,
      objectiveScale: 1,
      buttonsScale: 1,
      targetScale: 1,
    },
    accessibility: {
      shake: 1,
      reduceFlashing: false,
      impactIntensity: 1,
      highContrastTelegraphs: false,
    },
  };
}

/* ---------------------------------------------------------------- */
/* Validation                                                        */
/* ---------------------------------------------------------------- */

function num(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function partScale(value: unknown, fallback = 1): number {
  return value === null ? fallback : num(value, fallback, HUD_PART_RANGE.min, HUD_PART_RANGE.max);
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function oneOf<T extends string | number>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

function obj(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

/** Coerce anything (old saves, hand edits, the debug API) into valid settings. */
export function sanitizeSettings(raw: unknown): Settings {
  const d = defaultSettings();
  const r = obj(raw);
  const g = obj(r.graphics);
  const a = obj(r.audio);
  const c = obj(r.controls);
  const i = obj(r.interface);
  const x = obj(r.accessibility);
  // v1 → v2 (#54): the old default cast mode moves to the new default.
  const version = typeof r.version === 'number' ? r.version : 1;
  // #54: v1 on the old default moves to click-cast. #57: v1–v2 bindings move to the QERFZXC layout.
  const legacyCast = version < 2 && c.castMode === 'skillshot';
  // #228 (v12): skills Q E R 1 2, buffs 3 4 5, guard F, attack on the left button.
  const stored = version >= 3 && version < 12 ? migrateComfortKeys(c.bindings) : c.bindings;
  const saved = version < 3 ? migrateLegacyBindings(stored) : version < 9 ? migrateMovedBindings(stored, version) : sanitizeBindings(stored);
  // #69 (v6): V attacks. #103 (v8): a saved Tab is reserved, so it reads as no lock key.
  const keyed = version < 6 ? migrateAttackKey(saved, stored) : saved;
  // #97: the right button leaves combat (v7).
  const parry = version < 7 ? migrateParryKey(keyed, stored, version) : { bindings: keyed, dropped: '' };
  // v10: sound is muted in the settings; M is free unless another key was chosen for it.
  if (version < 10 && parry.bindings.mute === 'KeyM') parry.bindings = { ...parry.bindings, mute: '' };
  return {
    version: 12,
    autoDetected: bool(r.autoDetected, d.autoDetected),
    graphics: {
      preset: oneOf(g.preset, ['low', 'medium', 'high', 'ultra', 'custom'] as const, d.graphics.preset),
      renderScale: num(g.renderScale, d.graphics.renderScale, 0.5, 1),
      adaptive: bool(g.adaptive, d.graphics.adaptive),
      shadows: oneOf(g.shadows, ['off', 'low', 'high', 'ultra'] as const, d.graphics.shadows),
      vegetation: num(g.vegetation, d.graphics.vegetation, 0.25, 1),
      viewDistance: num(g.viewDistance, d.graphics.viewDistance, 0.6, 1.4),
      bloom: bool(g.bloom, d.graphics.bloom),
      // #19 keys: a stored preset fills what it didn't know yet.
      bloomQuality: oneOf(g.bloomQuality, ['low', 'high'] as const, presetFor(g.preset, d).bloomQuality),
      ambientOcclusion: bool(g.ambientOcclusion, d.graphics.ambientOcclusion),
      // FXAA left with the pmndrs stack (#19): SMAA replaces it.
      antialias: oneOf(g.antialias === 'fxaa' ? 'smaa' : g.antialias, ['off', 'smaa', 'msaa'] as const, d.graphics.antialias),
      godRays: bool(g.godRays, presetFor(g.preset, d).godRays),
      impactPass: bool(g.impactPass, d.graphics.impactPass),
      terrainFacets: bool(g.terrainFacets, d.graphics.terrainFacets),
      timeOfDay: oneOf(g.timeOfDay, ['flow', 'dawn', 'day', 'gold', 'night'] as const, d.graphics.timeOfDay),
      weather: oneOf(g.weather, ['flow', 'dry', 'rain'] as const, d.graphics.weather),
      debrisCap: Math.round(num(g.debrisCap, d.graphics.debrisCap, 40, 800)),
      particleBudget: num(g.particleBudget, d.graphics.particleBudget, 0.25, 1.5),
      fpsCap: oneOf(Number(g.fpsCap), [0, 30, 60, 120] as const, d.graphics.fpsCap),
      showFps: bool(g.showFps, d.graphics.showFps),
      stats: bool(g.stats, d.graphics.stats),
    },
    audio: {
      master: num(a.master, d.audio.master, 0, 1),
      music: num(a.music, d.audio.music, 0, 1),
      sfx: num(a.sfx, d.audio.sfx, 0, 1),
      ambience: num(a.ambience, d.audio.ambience, 0, 1),
      voice: num(a.voice, d.audio.voice, 0, 1),
      muted: bool(a.muted, d.audio.muted),
      muteUnfocused: bool(a.muteUnfocused, d.audio.muteUnfocused),
    },
    controls: {
      bindings: parry.bindings,
      mouseSensitivity: num(c.mouseSensitivity, d.controls.mouseSensitivity, 0.25, 3),
      invertY: bool(c.invertY, d.controls.invertY),
      cameraDistance: num(c.cameraDistance, d.controls.cameraDistance, 5, 16),
      fov: num(c.fov, d.controls.fov, 50, 90),
      cameraSmoothing: num(c.cameraSmoothing, d.controls.cameraSmoothing, 0.5, 2),
      cameraRecenter: bool(c.cameraRecenter, d.controls.cameraRecenter),
      // #219: a lock turns the camera now; the switch still turns that off.
      cameraFollowsMark: version < 11 ? true : bool(c.cameraFollowsMark, d.controls.cameraFollowsMark),
      crosshair: oneOf(c.crosshair, CROSSHAIR_MODES, d.controls.crosshair),
      clickToMove: version < 12 ? false : bool(c.clickToMove, d.controls.clickToMove),
      toggleCharge: bool(c.toggleCharge, d.controls.toggleCharge),
      parryNotice: parry.dropped || (typeof c.parryNotice === 'string' ? c.parryNotice.slice(0, 40) : ''),
      castMode: legacyCast ? 'click' : oneOf(c.castMode, ['click', 'skillshot', 'quick'] as const, d.controls.castMode),
      immersiveFullscreen: bool(c.immersiveFullscreen, d.controls.immersiveFullscreen),
    },
    interface: {
      hudScale: num(i.hudScale, d.interface.hudScale, HUD_SCALE_RANGE.min, HUD_SCALE_RANGE.max),
      hudOpacity: num(i.hudOpacity, d.interface.hudOpacity, 0.35, 1),
      damageNumbers: oneOf(i.damageNumbers, ['off', 'on', 'merged'] as const, d.interface.damageNumbers),
      combatLog: bool(i.combatLog, d.interface.combatLog),
      barScale: partScale(i.barScale),
      // Before the HUD editor (#151) the map came in three sizes.
      mapScale: partScale(i.mapScale, i.minimapSize === 'small' ? 0.75 : i.minimapSize === 'large' ? 1.3 : 1),
      vitalsScale: partScale(i.vitalsScale),
      objectiveScale: partScale(i.objectiveScale),
      buttonsScale: partScale(i.buttonsScale),
      targetScale: partScale(i.targetScale),
    },
    accessibility: {
      shake: num(x.shake, d.accessibility.shake, 0, 1),
      reduceFlashing: bool(x.reduceFlashing, d.accessibility.reduceFlashing),
      impactIntensity: num(x.impactIntensity, d.accessibility.impactIntensity, 0, 1),
      highContrastTelegraphs: bool(x.highContrastTelegraphs, d.accessibility.highContrastTelegraphs),
    },
  };
}

/**
 * First run after the settings menu shipped: fold the scattered pre-#9 keys
 * (mute, HUD scale/opacity, feedback intensity, reduce flashes, camera
 * re-centre) into a fresh settings object. The old keys are left in place so
 * an older build still reads them.
 */
export function migrateLegacy(storage: Pick<Storage, 'getItem'>): Settings {
  const s = defaultSettings();
  const read = (key: string): string | null => {
    try {
      return storage.getItem(key);
    } catch {
      return null;
    }
  };
  const muted = read('aurelith.muted');
  if (muted !== null) s.audio.muted = muted === '1';
  else {
    try {
      const save = JSON.parse(read('aurelith.save.v1') ?? 'null') as { muted?: unknown } | null;
      if (save && typeof save.muted === 'boolean') s.audio.muted = save.muted;
    } catch {
      /* ignore malformed saves */
    }
  }
  const hudScale = Number(read('aurelith.hud.scale'));
  if (Number.isFinite(hudScale) && hudScale > 0) s.interface.hudScale = hudScale;
  const hudOpacity = Number(read('aurelith.hud.opacity'));
  if (Number.isFinite(hudOpacity) && hudOpacity > 0) s.interface.hudOpacity = hudOpacity;
  const intensity = Number(read('aurelith.feedback.intensity'));
  if (Number.isFinite(intensity) && intensity > 0) s.accessibility.impactIntensity = intensity;
  if (read('aurelith.reduceFlashes') === '1') s.accessibility.reduceFlashing = true;
  if (read('aurelith.camera.recenter') === '0') s.controls.cameraRecenter = false;
  return sanitizeSettings(s);
}

/** Which preset (if any) the graphics block matches exactly. */
/** The values a stored preset stands for (defaults for custom/unknown). */
function presetFor(preset: unknown, d: Settings): PresetValues {
  return typeof preset === 'string' && preset in GRAPHICS_PRESETS ? GRAPHICS_PRESETS[preset as Exclude<GraphicsPreset, 'custom'>] : d.graphics;
}

export function matchPreset(graphics: GraphicsSettings): GraphicsPreset {
  for (const name of ['low', 'medium', 'high', 'ultra'] as const) {
    const preset = GRAPHICS_PRESETS[name];
    const same = (Object.keys(preset) as Array<keyof PresetValues>).every(
      (key) => preset[key] === graphics[key],
    );
    if (same) return name;
  }
  return 'custom';
}

/**
 * First-launch preset from a short title-screen benchmark plus device hints.
 * `frameMs` is the median frame time measured over ~2 s.
 */
export function detectPreset(frameMs: number, cores: number, coarsePointer: boolean): Exclude<GraphicsPreset, 'custom'> {
  let preset: Exclude<GraphicsPreset, 'custom'> =
    frameMs <= 11 ? 'high' : frameMs <= 20 ? 'medium' : 'low';
  if ((coarsePointer || cores <= 4) && preset === 'high') preset = 'medium';
  return preset;
}

/* ---------------------------------------------------------------- */
/* Store                                                             */
/* ---------------------------------------------------------------- */

type Listener = (settings: Readonly<Settings>, changed: ReadonlySet<string>) => void;

export class SettingsStore {
  private value: Settings;
  private readonly listeners = new Map<string, Set<Listener>>();

  constructor(private readonly storage: Pick<Storage, 'getItem' | 'setItem'> | null = safeStorage()) {
    this.value = this.load();
  }

  /** #69: the key the attack got because the player had V bound to something else. */
  private movedAttackKey: string | null = null;

  /** That key, once. */
  takeMovedAttackKey(): string | null {
    const key = this.movedAttackKey;
    this.movedAttackKey = null;
    return key;
  }

  private load(): Settings {
    if (!this.storage) return defaultSettings();
    let raw: string | null = null;
    try {
      raw = this.storage.getItem(STORAGE_KEY);
    } catch {
      raw = null;
    }
    if (raw) {
      try {
        const parsed: unknown = JSON.parse(raw);
        const settings = sanitizeSettings(parsed);
        const version = (parsed as { version?: unknown } | null)?.version;
        if (typeof version !== 'number' || version < 6) {
          // #69: migrate once, and say so if the attack couldn't have V.
          this.value = settings;
          this.persist();
          const attack = settings.controls.bindings.attack;
          if (attack !== 'KeyV') this.movedAttackKey = attack;
        }
        return settings;
      } catch {
        return defaultSettings();
      }
    }
    const migrated = migrateLegacy(this.storage);
    this.value = migrated;
    this.persist();
    return migrated;
  }

  get(): Readonly<Settings> {
    return this.value;
  }

  /** Deep copy for Revert. */
  snapshot(): Settings {
    return JSON.parse(JSON.stringify(this.value)) as Settings;
  }

  /**
   * Set one value by dot path (`'graphics.bloom'`). Graphics edits flip the
   * preset to whatever they now match (usually `custom`).
   */
  set(path: string, value: unknown): boolean {
    const [section, key] = path.split('.') as [string, string | undefined];
    const next = this.snapshot() as unknown as Record<string, Record<string, unknown> | unknown>;
    if (key === undefined) {
      next[section] = value;
    } else {
      const block = next[section];
      if (!block || typeof block !== 'object') return false;
      (block as Record<string, unknown>)[key] = value;
    }
    const sanitized = sanitizeSettings(next);
    if (section === 'graphics' && key && key !== 'preset' && key !== 'fpsCap' && key !== 'showFps' && key !== 'stats' && key !== 'terrainFacets' && key !== 'timeOfDay' && key !== 'weather') {
      sanitized.graphics.preset = matchPreset(sanitized.graphics);
    }
    if (section === 'graphics' && key === 'preset' && sanitized.graphics.preset !== 'custom') {
      Object.assign(sanitized.graphics, GRAPHICS_PRESETS[sanitized.graphics.preset]);
    }
    return this.replace(sanitized);
  }

  /** Replace everything (Revert, reset, debug). Returns whether anything changed. */
  replace(next: Settings): boolean {
    const sanitized = sanitizeSettings(next);
    const changed = diffPaths(this.value, sanitized);
    if (changed.size === 0) return false;
    this.value = sanitized;
    this.persist();
    this.emit(changed);
    return true;
  }

  applyPreset(preset: Exclude<GraphicsPreset, 'custom'>): void {
    this.set('graphics.preset', preset);
  }

  resetSection(section: SettingsSection): void {
    const next = this.snapshot();
    (next as unknown as Record<string, unknown>)[section] = defaultSettings()[section];
    this.replace(next);
  }

  /** Subscribe to a section (`'graphics'`), a path (`'graphics.bloom'`) or `'*'`. */
  on(key: string, listener: Listener): () => void {
    let set = this.listeners.get(key);
    if (!set) {
      set = new Set();
      this.listeners.set(key, set);
    }
    set.add(listener);
    return () => set?.delete(listener);
  }

  private emit(changed: ReadonlySet<string>): void {
    const notified = new Set<Listener>();
    const fire = (key: string): void => {
      for (const listener of this.listeners.get(key) ?? []) {
        if (notified.has(listener)) continue;
        notified.add(listener);
        listener(this.value, changed);
      }
    };
    for (const path of changed) {
      fire(path);
      fire(path.split('.')[0]);
    }
    fire('*');
  }

  private persist(): void {
    try {
      this.storage?.setItem(STORAGE_KEY, JSON.stringify(this.value));
    } catch {
      /* storage may be full or unavailable */
    }
  }
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** Changed leaf paths between two settings objects (`section.key`). */
export function diffPaths(a: Settings, b: Settings): Set<string> {
  const out = new Set<string>();
  for (const section of ['graphics', 'audio', 'controls', 'interface', 'accessibility'] as const) {
    const left = a[section] as unknown as Record<string, unknown>;
    const right = b[section] as unknown as Record<string, unknown>;
    for (const key of Object.keys(right)) {
      if (JSON.stringify(left[key]) !== JSON.stringify(right[key])) out.add(`${section}.${key}`);
    }
  }
  if (a.autoDetected !== b.autoDetected) out.add('autoDetected');
  return out;
}
