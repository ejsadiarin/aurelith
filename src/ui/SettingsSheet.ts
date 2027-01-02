import type { Settings, SettingsSection, SettingsStore } from '../core/settings';
import {
  ACTIONS,
  ACTION_INFO,
  MODIFIER_CODES,
  RESERVED_CODES,
  chordOf,
  keyLabel,
  MOUSE_BINDABLE,
  mouseCode,
  rebind,
  type ActionId,
} from '../core/bindings';
import { STRINGS } from './strings';

const T = STRINGS.settings;

function immersiveSupported(): boolean {
  const nav = navigator as Navigator & { keyboard?: { lock?: unknown } };
  return Boolean(document.fullscreenEnabled) && typeof nav.keyboard?.lock === 'function';
}

type Control =
  | { kind: 'select'; path: string; label: string; options: Array<[string, string]>; hint?: string }
  | {
      kind: 'range';
      path: string;
      label: string;
      min: number;
      max: number;
      step: number;
      format: (value: number) => string;
      hint?: string;
      disabled?: boolean;
    }
  | { kind: 'toggle'; path: string; label: string; hint?: string; when?: () => boolean }
  | { kind: 'hud' }
  | { kind: 'bindings' };

const pct = (value: number): string => `${Math.round(value * 100)}%`;

const TABS: Array<{ id: SettingsSection; label: string; controls: Control[] }> = [
  {
    id: 'graphics',
    label: T.tabs.graphics,
    controls: [
      {
        kind: 'select',
        path: 'graphics.preset',
        label: T.graphics.preset,
        hint: T.graphics.presetHint,
        options: Object.entries(T.graphics.presetOptions),
      },
      { kind: 'select', path: 'graphics.timeOfDay', label: T.graphics.timeOfDay, hint: T.graphics.timeOfDayHint, options: Object.entries(T.graphics.timeOfDayOptions) },
      { kind: 'select', path: 'graphics.weather', label: T.graphics.weather, hint: T.graphics.weatherHint, options: Object.entries(T.graphics.weatherOptions) },
      { kind: 'range', path: 'graphics.renderScale', label: T.graphics.renderScale, min: 0.5, max: 1, step: 0.05, format: pct },
      { kind: 'toggle', path: 'graphics.adaptive', label: T.graphics.adaptive, hint: T.graphics.adaptiveHint },
      { kind: 'select', path: 'graphics.shadows', label: T.graphics.shadows, options: Object.entries(T.graphics.shadowOptions) },
      { kind: 'range', path: 'graphics.vegetation', label: T.graphics.vegetation, min: 0.25, max: 1, step: 0.05, format: pct },
      { kind: 'range', path: 'graphics.viewDistance', label: T.graphics.viewDistance, min: 0.6, max: 1.4, step: 0.05, format: pct },
      { kind: 'toggle', path: 'graphics.bloom', label: T.graphics.bloom },
      { kind: 'select', path: 'graphics.bloomQuality', label: T.graphics.bloomQuality, options: Object.entries(T.graphics.bloomQualityOptions) },
      { kind: 'toggle', path: 'graphics.godRays', label: T.graphics.godRays },
      { kind: 'select', path: 'graphics.antialias', label: T.graphics.antialias, options: Object.entries(T.graphics.antialiasOptions) },
      { kind: 'toggle', path: 'graphics.impactPass', label: T.graphics.impactPass },
      { kind: 'toggle', path: 'graphics.terrainFacets', label: T.graphics.terrainFacets },
      {
        kind: 'toggle',
        path: 'graphics.ambientOcclusion',
        label: T.graphics.ambientOcclusion,
        hint: T.graphics.ambientOcclusionHint,
      },
      { kind: 'range', path: 'graphics.debrisCap', label: T.graphics.debrisCap, min: 40, max: 800, step: 20, format: (v) => String(Math.round(v)) },
      { kind: 'range', path: 'graphics.particleBudget', label: T.graphics.particleBudget, min: 0.25, max: 1.5, step: 0.05, format: pct },
      {
        kind: 'select',
        path: 'graphics.fpsCap',
        label: T.graphics.fpsCap,
        options: (['0', '120', '60', '30'] as const).map((value) => [value, T.graphics.fpsOptions[value]]),
      },
      { kind: 'toggle', path: 'graphics.showFps', label: T.graphics.showFps },
      { kind: 'toggle', path: 'graphics.stats', label: T.graphics.stats, hint: T.graphics.statsHint },
    ],
  },
  {
    id: 'audio',
    label: T.tabs.audio,
    controls: [
      { kind: 'range', path: 'audio.master', label: T.audio.master, min: 0, max: 1, step: 0.05, format: pct },
      { kind: 'range', path: 'audio.music', label: T.audio.music, min: 0, max: 1, step: 0.05, format: pct },
      { kind: 'range', path: 'audio.sfx', label: T.audio.sfx, min: 0, max: 1, step: 0.05, format: pct },
      { kind: 'range', path: 'audio.ambience', label: T.audio.ambience, min: 0, max: 1, step: 0.05, format: pct },
      { kind: 'range', path: 'audio.voice', label: T.audio.voice, min: 0, max: 1, step: 0.05, format: pct, hint: T.audio.voiceHint },
      { kind: 'toggle', path: 'audio.muted', label: T.audio.muted },
      { kind: 'toggle', path: 'audio.muteUnfocused', label: T.audio.muteUnfocused },
    ],
  },
  {
    id: 'controls',
    label: T.tabs.controls,
    controls: [
      { kind: 'range', path: 'controls.mouseSensitivity', label: T.controls.mouseSensitivity, min: 0.25, max: 3, step: 0.05, format: (v) => `${v.toFixed(2)}×` },
      { kind: 'toggle', path: 'controls.invertY', label: T.controls.invertY },
      { kind: 'range', path: 'controls.cameraDistance', label: T.controls.cameraDistance, min: 5, max: 16, step: 0.2, format: (v) => `${v.toFixed(1)} m` },
      { kind: 'range', path: 'controls.fov', label: T.controls.fov, min: 50, max: 90, step: 1, format: (v) => `${Math.round(v)}°` },
      { kind: 'range', path: 'controls.cameraSmoothing', label: T.controls.cameraSmoothing, min: 0.5, max: 2, step: 0.05, format: (v) => `${v.toFixed(2)}×` },
      { kind: 'toggle', path: 'controls.cameraRecenter', label: T.controls.cameraRecenter },
      { kind: 'toggle', path: 'controls.cameraFollowsMark', label: T.controls.cameraFollowsMark, hint: T.controls.cameraFollowsMarkHint },
      { kind: 'select', path: 'controls.crosshair', label: T.controls.crosshair, options: Object.entries(T.controls.crosshairOptions), hint: T.controls.crosshairHint },
      { kind: 'toggle', path: 'controls.clickToMove', label: T.controls.clickToMove },
      { kind: 'select', path: 'controls.castMode', label: T.controls.castMode, options: Object.entries(T.controls.castOptions), hint: T.controls.castModeHint },
      { kind: 'toggle', path: 'controls.toggleCharge', label: T.controls.toggleCharge },
      {
        kind: 'toggle',
        path: 'controls.immersiveFullscreen',
        label: T.controls.immersiveFullscreen,
        hint: T.controls.immersiveHint,
        // Firefox/Safari/iOS have no Keyboard Lock: hide the option there.
        when: () => immersiveSupported(),
      },
      { kind: 'bindings' },
    ],
  },
  {
    id: 'interface',
    label: T.tabs.interface,
    controls: [
      { kind: 'hud' },
      { kind: 'range', path: 'interface.hudScale', label: T.interface.hudScale, min: 0.75, max: 1.4, step: 0.05, format: pct },
      { kind: 'range', path: 'interface.hudOpacity', label: T.interface.hudOpacity, min: 0.35, max: 1, step: 0.05, format: pct },
      { kind: 'select', path: 'interface.damageNumbers', label: T.interface.damageNumbers, options: Object.entries(T.interface.damageOptions) },
      { kind: 'toggle', path: 'interface.combatLog', label: T.interface.combatLog, hint: T.interface.combatLogHint },
    ],
  },
  {
    id: 'accessibility',
    label: T.tabs.accessibility,
    controls: [
      { kind: 'range', path: 'accessibility.shake', label: T.accessibility.shake, min: 0, max: 1, step: 0.05, format: pct },
      {
        kind: 'toggle',
        path: 'accessibility.reduceFlashing',
        label: T.accessibility.reduceFlashing,
        hint: T.accessibility.reduceFlashingHint,
      },
      { kind: 'range', path: 'accessibility.impactIntensity', label: T.accessibility.impactIntensity, min: 0, max: 1, step: 0.05, format: pct },
      {
        kind: 'toggle',
        path: 'accessibility.highContrastTelegraphs',
        label: T.accessibility.highContrastTelegraphs,
        hint: T.accessibility.highContrastHint,
      },
    ],
  },
];

function read(settings: Readonly<Settings>, path: string): unknown {
  const [section, key] = path.split('.');
  return (settings as unknown as Record<string, Record<string, unknown>>)[section]?.[key];
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

/**
 * The settings sheet (#9): tabs, live-applying controls, rebinding with
 * conflict swaps, Revert (to the state when opened) and per-tab reset.
 */
export class SettingsSheet {
  readonly root: HTMLElement;
  private readonly body: HTMLElement;
  private readonly status: HTMLElement;
  private tab: SettingsSection = 'graphics';
  private openSnapshot: Settings | null = null;
  private capturing: ActionId | null = null;
  private lastFocus: HTMLElement | null = null;
  private readonly unsubscribe: () => void;

  constructor(
    private readonly store: SettingsStore,
    private readonly hudEditor: { available: () => boolean; open: () => void },
  ) {
    const root = document.createElement('div');
    root.id = 'settings-layer';
    root.className = 'screen-layer settings-layer';
    root.innerHTML = `
      <div class="settings-veil" data-act="close"></div>
      <section class="sheet settings-sheet" role="dialog" aria-modal="true" aria-labelledby="settings-title">
        <div class="sheet-corner tl"></div><div class="sheet-corner tr"></div><div class="sheet-corner bl"></div><div class="sheet-corner br"></div>
        <header class="settings-head">
          <div>
            <p class="eyebrow">${T.eyebrow}</p>
            <h2 id="settings-title">${T.title}</h2>
          </div>
          <button class="icon-btn settings-x" type="button" data-act="close" aria-label="${T.close}"><svg><use href="#i-close"></use></svg></button>
        </header>
        <nav class="settings-tabs" role="tablist">
          ${TABS.map((tab) => `<button type="button" role="tab" class="settings-tab" data-tab="${tab.id}">${tab.label}</button>`).join('')}
        </nav>
        <div class="settings-body" data-el="body" role="tabpanel"></div>
        <footer class="settings-foot">
          <span class="settings-status" data-el="status" aria-live="polite">${T.liveNote}</span>
          <button type="button" class="btn btn-small btn-quiet" data-act="reset-tab">${T.resetTab}</button>
          <button type="button" class="btn btn-small btn-quiet" data-act="revert" title="${T.revertHint}">${T.revert}</button>
          <button type="button" class="btn btn-small" data-act="close">${T.close}</button>
        </footer>
      </section>`;
    document.body.appendChild(root);
    this.root = root;
    this.body = root.querySelector<HTMLElement>('[data-el="body"]')!;
    this.status = root.querySelector<HTMLElement>('[data-el="status"]')!;
    root.addEventListener('click', this.onClick);
    root.addEventListener('input', this.onInput);
    root.addEventListener('change', this.onInput);
    window.addEventListener('keydown', this.onKey, true);
    window.addEventListener('keyup', this.onKeyUp, true);
    window.addEventListener('pointerdown', this.onPointer, true);
    this.unsubscribe = store.on('*', () => {
      if (this.isOpen && !this.capturing) this.syncValues();
    });
  }

  get isOpen(): boolean {
    return this.root.classList.contains('is-visible');
  }

  open(tab?: SettingsSection): void {
    this.openSnapshot = this.store.snapshot();
    if (tab) this.tab = tab;
    this.lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.render();
    this.root.classList.add('is-visible');
    document.body.classList.add('settings-open');
    this.root.querySelector<HTMLElement>(`.settings-tab[data-tab="${this.tab}"]`)?.focus();
  }

  close(): void {
    this.capturing = null;
    this.root.classList.remove('is-visible');
    document.body.classList.remove('settings-open');
    this.lastFocus?.focus?.();
  }

  private render(): void {
    this.root.querySelectorAll<HTMLElement>('.settings-tab').forEach((button) => {
      const active = button.dataset.tab === this.tab;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-selected', String(active));
    });
    const tab = TABS.find((entry) => entry.id === this.tab) ?? TABS[0];
    this.body.innerHTML = tab.controls
      .filter((control) => control.kind !== 'toggle' || !control.when || control.when())
      .map((control) => this.renderControl(control))
      .join('');
    this.syncValues();
  }

  private renderControl(control: Control): string {
    if (control.kind === 'bindings') return this.renderBindings();
    if (control.kind === 'hud') {
      const ready = this.hudEditor.available();
      return `<div class="set-row"><span class="set-label">${T.interface.editHud}<small>${ready ? T.interface.editHudHint : T.interface.editHudLater}</small></span><button type="button" class="btn btn-small" data-act="edit-hud"${ready ? '' : ' disabled'}>${T.interface.editHudOpen}</button></div>`;
    }
    const hint = control.hint ? `<small>${escapeHtml(control.hint)}</small>` : '';
    const label = `<span class="set-label">${escapeHtml(control.label)}${hint}</span>`;
    if (control.kind === 'toggle') {
      return `<label class="set-row set-toggle">${label}<input type="checkbox" data-path="${control.path}" /><i aria-hidden="true"></i></label>`;
    }
    if (control.kind === 'select') {
      const options = control.options.map(([value, text]) => `<option value="${value}">${escapeHtml(text)}</option>`).join('');
      return `<label class="set-row">${label}<select data-path="${control.path}">${options}</select></label>`;
    }
    return `<label class="set-row set-range">${label}<input type="range" data-path="${control.path}" min="${control.min}" max="${control.max}" step="${control.step}" /><output data-out="${control.path}"></output></label>`;
  }

  private renderBindings(): string {
    const groups = new Map<string, typeof ACTIONS>();
    for (const action of ACTIONS) {
      const list = groups.get(action.group) ?? [];
      list.push(action);
      groups.set(action.group, list);
    }
    let html = `<div class="set-bindings"><div class="set-bind-head"><h4>${T.controls.bindings}</h4><button type="button" class="btn btn-small btn-quiet" data-act="reset-bindings">${T.controls.resetBindings}</button></div><p class="set-bind-hint">${T.controls.bindingsHint}</p>`;
    for (const [group, actions] of groups) {
      html += `<h5>${escapeHtml(group)}</h5><div class="set-bind-grid">`;
      html += actions
        .map(
          (action) =>
            `<div class="set-bind"><span>${escapeHtml(action.label)}</span><button type="button" class="set-key" data-bind="${action.id}"></button></div>`,
        )
        .join('');
      html += '</div>';
    }
    return `${html}</div>`;
  }

  /** Reflect the store into every rendered control. */
  private syncValues(): void {
    const settings = this.store.get();
    this.body.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-path]').forEach((input) => {
      const value = read(settings, input.dataset.path!);
      if (input instanceof HTMLInputElement && input.type === 'checkbox') input.checked = Boolean(value);
      else input.value = String(value);
    });
    for (const tab of TABS) {
      for (const control of tab.controls) {
        if (control.kind !== 'range') continue;
        const out = this.body.querySelector<HTMLOutputElement>(`[data-out="${control.path}"]`);
        if (out) out.textContent = control.format(Number(read(settings, control.path)));
      }
    }
    this.body.querySelectorAll<HTMLButtonElement>('[data-bind]').forEach((button) => {
      const action = button.dataset.bind as ActionId;
      button.textContent = this.capturing === action ? T.controls.pressKey : keyLabel(settings.controls.bindings[action]);
      button.classList.toggle('is-capturing', this.capturing === action);
    });
  }

  private readonly onInput = (event: Event): void => {
    const input = event.target as HTMLInputElement | HTMLSelectElement;
    const path = input.dataset?.path;
    if (!path) return;
    let value: unknown;
    if (input instanceof HTMLInputElement && input.type === 'checkbox') value = input.checked;
    else if (input instanceof HTMLInputElement && input.type === 'range') value = Number(input.value);
    else value = path === 'graphics.fpsCap' ? Number(input.value) : input.value;
    this.store.set(path, value);
  };

  private readonly onClick = (event: MouseEvent): void => {
    const target = (event.target as HTMLElement).closest<HTMLElement>('[data-act], [data-tab], [data-bind]');
    if (!target) return;
    if (target.dataset.tab) {
      this.tab = target.dataset.tab as SettingsSection;
      this.capturing = null;
      this.render();
      return;
    }
    if (target.dataset.bind) {
      this.capturing = target.dataset.bind as ActionId;
      this.syncValues();
      return;
    }
    switch (target.dataset.act) {
      case 'close':
        this.close();
        break;
      case 'edit-hud':
        this.hudEditor.open();
        break;
      case 'revert':
        if (this.openSnapshot) this.store.replace(this.openSnapshot);
        this.say(T.revert);
        break;
      case 'reset-tab':
        this.store.resetSection(this.tab);
        this.say(`${T.resetTab}: ${TABS.find((tab) => tab.id === this.tab)?.label ?? ''}`);
        break;
      case 'reset-bindings': {
        const next = this.store.snapshot();
        next.controls.bindings = { ...this.store.get().controls.bindings };
        for (const action of ACTIONS) next.controls.bindings[action.id] = action.defaultCode;
        this.store.replace(next);
        break;
      }
      default:
        break;
    }
  };

  /** Captures keys while rebinding; Esc cancels capture or closes the sheet. */
  private readonly onKey = (event: KeyboardEvent): void => {
    if (!this.isOpen) return;
    if (this.capturing) {
      event.preventDefault();
      event.stopPropagation();
      const action = this.capturing;
      if (event.code === 'Escape') {
        this.capturing = null;
        this.syncValues();
        return;
      }
      if (RESERVED_CODES.has(event.code)) return;
      if (MODIFIER_CODES.has(event.code)) {
        // Wait: Ctrl/Alt + a key records a chord (#32); releasing it alone binds the modifier.
        this.pendingModifier = event.code;
        return;
      }
      this.commitBinding(action, chordOf(event));
      return;
    }
    if (event.code === 'Escape' || event.code === this.store.get().controls.bindings.settings) {
      event.preventDefault();
      event.stopPropagation();
      this.close();
    }
  };

  private pendingModifier: string | null = null;

  /** #63: while capturing, the right, back and forward mouse buttons bind too. */
  private readonly onPointer = (event: PointerEvent): void => {
    if (!this.isOpen || !this.capturing || !MOUSE_BINDABLE.has(event.button)) return;
    event.preventDefault();
    event.stopPropagation();
    this.commitBinding(this.capturing, mouseCode(event.button));
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    if (!this.isOpen || !this.capturing) return;
    event.preventDefault();
    event.stopPropagation();
    if (this.pendingModifier === event.code) this.commitBinding(this.capturing, event.code);
  };

  private commitBinding(action: ActionId, binding: string): void {
    this.pendingModifier = null;
    const result = rebind(this.store.get().controls.bindings, action, binding);
    this.capturing = null;
    this.store.set('controls.bindings', result.bindings);
    if (result.swapped.length > 0) {
      const other = ACTION_INFO[result.swapped[0]];
      this.say(T.controls.swapped(other.label, keyLabel(result.bindings[other.id])));
    } else {
      this.say(`${ACTION_INFO[action].label} → ${keyLabel(binding)}`);
    }
    this.syncValues();
  }

  private say(text: string): void {
    this.status.textContent = text;
  }

  dispose(): void {
    this.unsubscribe();
    window.removeEventListener('keydown', this.onKey, true);
    window.removeEventListener('keyup', this.onKeyUp, true);
    window.removeEventListener('pointerdown', this.onPointer, true);
    this.root.remove();
  }
}
