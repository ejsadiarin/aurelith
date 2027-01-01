import { particleBudget } from '../visuals/vfx/Particles';
import { GRAPHICS_PRESETS, detectPreset, type Settings, type SettingsSection } from './settings';
import { ACTIONS, keyLabel } from './bindings';
import { SettingsSheet } from '../ui/SettingsSheet';
import { hudFx } from '../ui/HudFx';
import { HudEditor } from '../ui/HudEditor';
import { CombatFeed } from '../ui/CombatFeed';
import { TrainingMode } from './TrainingMode';

const BASE_FAR = 2600;

/**
 * Settings integration (#9): applies the typed settings store live to the
 * renderer, world, post stack, audio, input, HUD and accessibility hooks, and
 * owns the settings sheet, the FPS chip, focus muting and the first-launch
 * benchmark that picks a graphics preset.
 */
export class SettingsLayer extends TrainingMode {
  protected settingsSheet: SettingsSheet | null = null;
  protected combatFeed: CombatFeed | null = null;
  private hudEditor: HudEditor | null = null;
  private fpsChip: HTMLElement | null = null;
  private fpsTimer = 0;
  private windowFocused = true;

  protected installSettings(): void {
    const unsubscribe = this.settings.on('*', (_settings, changed) => this.applySettings(changed));
    this.disposers.push(unsubscribe);
    this.applySettings(null);

    for (const id of ['btn-settings', 'btn-title-settings', 'btn-journal-settings']) {
      document.getElementById(id)?.addEventListener('click', () => this.openSettings());
    }

    const updateFocus = (): void => {
      this.windowFocused = document.hasFocus() && !document.hidden;
      this.updateFocusMute();
    };
    window.addEventListener('blur', updateFocus);
    window.addEventListener('focus', updateFocus);
    document.addEventListener('visibilitychange', updateFocus);
    this.disposers.push(() => {
      window.removeEventListener('blur', updateFocus);
      window.removeEventListener('focus', updateFocus);
      document.removeEventListener('visibilitychange', updateFocus);
      window.clearInterval(this.fpsTimer);
      this.combatFeed?.dispose();
      this.settingsSheet?.dispose();
      this.hudEditor?.dispose();
      hudFx.dispose();
      this.fpsChip?.remove();
    });

    if (!this.settings.get().autoDetected && this.options.autoDetect) this.scheduleBenchmark();
  }

  /**
   * First launch: let the title scene render for ~2.4 s, then choose a preset
   * from the median frame time, core count and pointer type.
   */
  private scheduleBenchmark(): void {
    window.setTimeout(() => {
      if (this.settings.get().autoDetected) return;
      const perf = this.perfStats();
      if (perf.samples < 30) return;
      const coarse = window.matchMedia?.('(pointer: coarse)')?.matches ?? false;
      const preset = detectPreset(perf.p50, navigator.hardwareConcurrency || 4, coarse);
      this.settings.applyPreset(preset);
      this.settings.set('autoDetected', true);
      console.info(`AURELITH: graphics preset "${preset}" chosen (median frame ${perf.p50.toFixed(1)} ms).`);
    }, 2400);
  }

  protected settingsSheetOpen(): boolean {
    return Boolean(this.settingsSheet?.isOpen || this.hudEditor?.isOpen);
  }

  openSettings(tab?: SettingsSection): void {
    this.ui.worldMap.close();
    if (!this.settingsSheet) {
      const sheet = new SettingsSheet(this.settings, {
        available: () => this.mode === 'playing',
        open: () => this.editHud(),
      });
      this.settingsSheet = sheet;
      this.ui.registerOverlay({ isOpen: () => sheet.isOpen, close: () => sheet.close() });
    }
    if (this.settingsSheet.isOpen) {
      this.settingsSheet.close();
      return;
    }
    this.keys.clear();
    this.cancelCharge();
    this.cancelCleave();
    this.settingsSheet.open(tab);
    this.audio.ui();
  }

  /** Settings → Interface → Edit HUD (#151): the sheet makes way for the HUD itself. */
  private editHud(): void {
    if (!this.hudEditor) {
      const editor = new HudEditor(this.settings, (part) => this.ui.hudPartLimit(part));
      this.hudEditor = editor;
      this.ui.registerOverlay({ isOpen: () => editor.isOpen, close: () => editor.close() });
    }
    this.settingsSheet?.close();
    this.ui.closePanels();
    this.hudEditor.open();
  }

  /** Persisted settings with session-only URL overrides (`?quality=`, `?mute=1`). */
  protected effectiveSettings(): Settings {
    const stored = this.settings.get() as Settings;
    const quality = this.options.quality;
    let graphics = stored.graphics;
    if (quality) {
      const preset = quality === 'low' ? 'low' : quality === 'med' ? 'medium' : 'high';
      graphics = { ...graphics, preset, ...GRAPHICS_PRESETS[preset] };
    }
    const audio = this.options.muted ? { ...stored.audio, muted: true } : stored.audio;
    return { ...stored, graphics, audio };
  }

  protected applySettings(changed: ReadonlySet<string> | null): void {
    const s = this.effectiveSettings();
    const touched = (section: string): boolean =>
      changed === null || [...changed].some((path) => path.startsWith(`${section}.`));

    if (touched('graphics')) {
      const g = s.graphics;
      this.renderScale = g.renderScale;
      this.adaptiveResolution = g.adaptive;
      if (!g.adaptive) this.qualityScale = 1;
      this.applyQualityScale();
      this.world.setShadowQuality(g.shadows);
      this.world.setVegetation(g.vegetation);
      this.sizeFolk(g.preset === 'low' || g.preset === 'medium');
      this.world.setQuality(g.preset === 'low' ? 0.72 : g.preset === 'medium' ? 0.86 : 1);
      this.world.setViewDistance(g.viewDistance);
      this.camera.far = BASE_FAR * Math.max(1, g.viewDistance);
      this.camera.updateProjectionMatrix();
      this.postFx.setBloom(g.bloom, g.bloomQuality);
      this.postFx.setGodRays(g.godRays);
      this.postFx.setAmbientOcclusion(g.ambientOcclusion, g.preset === 'ultra' ? 'high' : 'low');
      this.postFx.setAntialias(g.antialias, g.preset === 'low' || g.preset === 'medium' ? 'low' : 'high');
      this.postFx.air.setQuality(g.preset === 'low' ? 0 : g.preset === 'medium' ? 8 : g.preset === 'ultra' ? 22 : 14);
      this.postFx.water.setQuality(g.preset === 'low' ? 8 : g.preset === 'medium' ? 14 : g.preset === 'ultra' ? 30 : 22);
      this.postFx.setImpactEnabled(g.impactPass);
      this.world.setTerrainFacets(g.terrainFacets);
      this.world.setTimeOfDay(g.timeOfDay);
      this.world.setWeather(g.weather);
      this.world.setDebrisBudget(g.debrisCap);
      particleBudget.scale = Math.min(1, g.particleBudget);
      this.fpsCap = g.fpsCap;
      this.setFpsChip(g.showFps);
      this.showStats(g.stats || Boolean(this.options.debugHud), g.preset);
    }

    if (touched('audio')) {
      const a = s.audio;
      this.audio.setVolumes(a);
      this.preferredMuted = a.muted;
      this.audio.setMuted(a.muted);
      this.ui.setMuted(a.muted);
      if (this.pilgrim) this.pilgrim.muted = a.muted;
      try {
        // Older builds read this key; keep it in step.
        localStorage.setItem('aurelith.muted', a.muted ? '1' : '0');
      } catch {
        /* storage may be unavailable */
      }
      this.updateFocusMute();
    }

    if (touched('controls')) {
      const c = s.controls;
      this.bindings.update(c.bindings);
      const labels: Record<string, string> = {};
      for (const action of ACTIONS) labels[action.id] = keyLabel(c.bindings[action.id]);
      this.ui.setKeyLabels(labels);
      if (this.pilgrim) this.ui.setUltimate(this.pilgrim.ultimate);
      this.mouseSensitivity = c.mouseSensitivity;
      this.invertY = c.invertY;
      if (changed === null || changed.has('controls.cameraDistance')) {
        this.defaultCameraDistance = c.cameraDistance;
        this.settleDistance(c.cameraDistance);
      }
      this.baseFov = c.fov;
      this.cameraSmoothing = c.cameraSmoothing;
      this.cameraRecenter = c.cameraRecenter;
      this.cameraFollowsMark = c.cameraFollowsMark;
      this.clickToMove = c.clickToMove;
      if (!c.clickToMove) this.moveTarget = null;
      this.toggleCharge = c.toggleCharge;
      if (c.castMode !== this.castMode) this.cancelAim();
      this.castMode = c.castMode;
      if (this.inputGuards) this.inputGuards.immersive = c.immersiveFullscreen;
    }

    if (touched('interface')) {
      const i = s.interface;
      this.ui.setHudScale(i.hudScale, false);
      this.ui.setHudOpacity(i.hudOpacity, false);
      this.ui.setDamageNumberMode(i.damageNumbers);
      this.ui.setHudParts({
        bar: i.barScale,
        map: i.mapScale,
        vitals: i.vitalsScale,
        objective: i.objectiveScale,
        buttons: i.buttonsScale,
        target: i.targetScale,
      });
      if (i.combatLog && !this.combatFeed) {
        this.combatFeed = new CombatFeed(this.events, (hit) => this.enemyDisplayName(hit.target));
      }
      this.combatFeed?.setEnabled(i.combatLog);
    }

    if (touched('accessibility')) {
      const x = s.accessibility;
      this.shakeScale = x.shake;
      this.impactIntensity = x.impactIntensity;
      this.feedback?.setReduceFlashes(x.reduceFlashing);
      hudFx.setCalm(x.reduceFlashing);
      this.enemies.highContrastTelegraphs = x.highContrastTelegraphs;
    }
  }

  private updateFocusMute(): void {
    const settings = this.settings.get();
    this.audio.setFocusMuted(settings.audio.muteUnfocused && !this.windowFocused);
  }

  private setFpsChip(show: boolean): void {
    if (show && !this.fpsChip) {
      const chip = document.createElement('div');
      chip.className = 'fps-chip';
      chip.setAttribute('aria-hidden', 'true');
      document.body.appendChild(chip);
      this.fpsChip = chip;
      this.fpsTimer = window.setInterval(() => {
        const perf = this.perfStats();
        chip.textContent = `${Math.round(perf.fps)} fps`;
      }, 500);
    } else if (!show && this.fpsChip) {
      window.clearInterval(this.fpsTimer);
      this.fpsChip.remove();
      this.fpsChip = null;
    }
  }

  /** Debug API surface for settings. */
  debugSettings(): {
    get: () => Settings;
    set: (path: string, value: unknown) => boolean;
    preset: (name: 'low' | 'medium' | 'high' | 'ultra') => void;
    open: (tab?: SettingsSection) => void;
    close: () => void;
    reset: () => void;
    effects: () => Record<string, unknown>;
    impacts: () => string[];
  } {
    return {
      get: () => this.settings.snapshot(),
      set: (path, value) => this.settings.set(path, value),
      preset: (name) => this.settings.applyPreset(name),
      open: (tab) => {
        if (!this.settingsSheetOpen()) this.openSettings(tab);
      },
      close: () => {
        if (this.settingsSheetOpen()) this.settingsSheet?.close();
      },
      reset: () => {
        for (const section of ['graphics', 'audio', 'controls', 'interface', 'accessibility'] as const) {
          this.settings.resetSection(section);
        }
      },
      /** What is actually applied right now, read back from each system. */
      effects: () => {
        const css = getComputedStyle(document.documentElement);
        const post = this.postFx.state;
        return {
          pixelRatio: this.renderer.getPixelRatio(),
          adaptive: this.adaptiveResolution,
          ...this.world.graphicsState,
          cameraFar: this.camera.far,
          bloom: post.bloom,
          godRays: post.godRays,
          ambientOcclusion: post.ao,
          smaa: post.smaa,
          msaaSamples: post.msaaSamples,
          toneMapping: post.toneMapping,
          impactPass: post.impactPass,
          particleBudget: particleBudget.scale,
          fpsCap: this.fpsCap,
          fpsChip: Boolean(document.querySelector('.fps-chip')),
          muted: this.preferredMuted,
          mouseSensitivity: this.mouseSensitivity,
          invertY: this.invertY,
          cameraDistance: this.defaultCameraDistance,
          fov: this.baseFov,
          cameraSmoothing: this.cameraSmoothing,
          cameraRecenter: this.cameraRecenter,
          clickToMove: this.clickToMove,
          toggleCharge: this.toggleCharge,
          castMode: this.castMode,
          immersiveFullscreen: this.inputGuards?.immersive ?? false,
          starfallKey: this.bindings.codes('skill1')[0],
          starfallChip: document.querySelector('.spell-slot[data-spell="starfall"] .slot-key')?.textContent ?? '',
          hudScale: css.getPropertyValue('--hud-scale').trim(),
          hudOpacity: css.getPropertyValue('--hud-opacity').trim(),
          barSize: css.getPropertyValue('--bar-size').trim(),
          mapSize: css.getPropertyValue('--map-size').trim(),
          combatLog: Boolean(document.querySelector('.combat-feed:not(.hidden)')),
          shake: this.shakeScale,
          impactIntensity: this.impactIntensity,
          reduceFlashes: this.feedback?.reduceFlashes ?? false,
          highContrast: this.enemies.highContrastTelegraphs,
        };
      },
      impacts: () => {
        const out = [...this.impactLog];
        this.impactLog.length = 0;
        return out;
      },
    };
  }
}
