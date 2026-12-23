import { CUE_IDS } from '../audio/cues';
import { BUFF_ARTS, SKILL_ARTS, SKILL_SLOTS, SLOT_ACTIONS } from '../game/loadout';

/** #57: slot key chips in the picker (7 skills, 3 buffs). */
const TP_SLOT_KEYS = ['Q', 'E', 'R', 'F', 'Z', 'X', 'C', '1', '2', '3'];
import { DUMMY_ORDER, DUMMY_TYPES, type DummyType } from '../game/Dummy';
import { SPELLS, TIDAL_FORMS } from '../game/content';
import { FAMILY, WEAPON_FAMILIES, WEAPON_INFO, hasArts, weaponAllows, type WeaponFamily } from '../game/builds';
import type { SpellId } from '../game/types';
import { PLAYSTYLES } from './presets';
import type { TrainingSnapshot } from './TrainingStats';

export type TrainingToggle = 'noCooldowns' | 'infiniteFocus' | 'godMode' | 'hitboxes' | 'freezeDummies';

export const TOGGLE_LABELS: Record<TrainingToggle, { label: string; title: string }> = {
  noCooldowns: { label: 'No CD', title: 'No cooldowns: every skill, the evade and the Ultimate are always ready' },
  infiniteFocus: { label: '∞ Focus', title: 'Infinite focus: focus never runs out' },
  godMode: { label: 'God', title: 'God mode: hits still register but deal no damage' },
  hitboxes: { label: 'Hitboxes', title: 'Show hitboxes: draw every hit query and enemy radius' },
  freezeDummies: { label: 'Freeze', title: 'Freeze dummies: they hold still and stop attacking' },
};

export const TIME_SCALES = [0.1, 0.25, 0.5, 1] as const;

export interface TrainingPanelCallbacks {
  spawn: (type: DummyType) => void;
  clearDummies: () => void;
  toggle: (name: TrainingToggle, on: boolean) => void;
  setTimeScale: (scale: number) => void;
  resetWorld: () => void;
  /** #24: Emberwick prefabs in front of the hero. */
  spawnPrefab: (kind: 'cottage' | 'tower' | 'trees') => void;
  resetStats: () => void;
  cast: (ability: string) => void;
  /** #25: the Training ability picker writes the run's art loadout. */
  setLoadoutSlot: (slot: number, art: string) => void;
  /** #17: play an audio cue (release + impact) for the audition fold. */
  audition: (cue: string) => void;
  wield: (family: WeaponFamily) => void;
  /** #112. */
  playstyle: (id: string) => void;
  exit: () => void;
  collapsedChanged: (collapsed: boolean) => void;
}

/** Small inline glyphs for the seven dummy types (original SVG). */
const DUMMY_ICONS: Record<DummyType, string> = {
  sentinel:
    '<path d="M12 3.5a2.4 2.4 0 1 1 0 4.8 2.4 2.4 0 0 1 0-4.8ZM5 10h14M12 8.5V21M8 21h8" /><circle cx="12" cy="13.5" r="2.4"/>',
  runner:
    '<circle cx="12" cy="12" r="7.5" stroke-dasharray="3 2.2"/><path d="M17.5 6.8l1.8-1.6.4 2.4" /><circle cx="12" cy="12" r="1.6"/>',
  striker:
    '<path d="M6 20l9.5-9.5M13 6.5l4.5 4.5M15.5 4l4.5 4.5-2 2L13.5 6z" /><path d="M4 16l4 4" />',
  bulwark:
    '<path d="M12 3l7 3v5.2c0 4.6-3 8-7 9.8-4-1.8-7-5.2-7-9.8V6z" /><path d="M12 7.5v9M8.5 11h7" />',
  colossus:
    '<path d="M12 2.5a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4ZM4 9h16M12 7v14M7 21h10M7.5 13h9v4h-9z" />',
  swarm:
    '<circle cx="6.5" cy="7" r="2"/><circle cx="17.5" cy="7" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="6.5" cy="17" r="2"/><circle cx="17.5" cy="17" r="2"/>',
  flyer:
    '<path d="M12 8.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5ZM9.5 11L3 7.5l2.5 6zM14.5 11L21 7.5l-2.5 6zM9 19.5h6" stroke-dasharray="0"/>',
};

function svg(paths: string): string {
  return `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
}

function fmt(value: number): string {
  if (value >= 100000) return `${Math.round(value / 1000)}k`;
  if (value >= 10000) return `${(value / 1000).toFixed(1)}k`;
  return Math.round(value).toLocaleString('en-US');
}

function abilityName(source: string): string {
  if (source in SPELLS) return SPELLS[source as SpellId].name;
  const tidal = /^tidal(\d+)$/.exec(source);
  if (tidal) return TIDAL_FORMS[Number(tidal[1])]?.name ?? source;
  return source.replace(/^tidal:/, '');
}

/**
 * The Training Grounds side panel (#7): compact, collapsible, docked top
 * right where the minimap and objective live in the field. Built as its own
 * DOM island so the core HUD stays untouched.
 */
export class TrainingPanel {
  readonly root: HTMLElement;
  private readonly body: HTMLElement;
  private readonly dpsEl: HTMLElement;
  private readonly totalEl: HTMLElement;
  private readonly hitsEl: HTMLElement;
  private readonly maxEl: HTMLElement;
  private readonly spellsEl: HTMLElement;
  private readonly logEl: HTMLElement;
  private readonly countEl: HTMLElement;
  private readonly toggles = new Map<TrainingToggle, HTMLButtonElement>();
  private readonly scales = new Map<number, HTMLButtonElement>();
  private readonly weaponButtons = new Map<WeaponFamily, HTMLButtonElement>();
  private lastLogKey = '';

  constructor(private readonly callbacks: TrainingPanelCallbacks) {
    const root = document.createElement('aside');
    root.id = 'training-panel';
    root.className = 'training-panel hidden';
    root.setAttribute('aria-label', 'Training Grounds');
    root.innerHTML = `
      <header class="tp-head">
        <span class="tp-mark">${svg('<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>')}</span>
        <span class="tp-title">Training Grounds</span>
        <span class="tp-key"><kbd>Y</kbd></span>
        <button class="tp-icon" type="button" data-act="collapse" title="Collapse (T hides the panel)" aria-label="Collapse panel">${svg('<path d="M6 9l6 6 6-6"/>')}</button>
      </header>
      <section class="tp-meter" aria-live="off">
        <div class="tp-dps"><b data-el="dps">0</b><small>DPS · 5 s</small></div>
        <dl class="tp-stats">
          <div><dt>Total</dt><dd data-el="total">0</dd></div>
          <div><dt>Hits</dt><dd data-el="hits">0</dd></div>
          <div class="tp-max"><dt>Max</dt><dd data-el="max">—</dd></div>
        </dl>
      </section>
      <div class="tp-body" data-el="body">
        <section class="tp-row">
          <h4>Dummies <span data-el="count" class="tp-count">0</span></h4>
          <div class="tp-grid tp-dummies">
            ${DUMMY_ORDER.map(
              (type) =>
                `<button type="button" class="tp-btn tp-dummy" data-spawn="${type}" title="${DUMMY_TYPES[type].name} · ${DUMMY_TYPES[type].blurb}" aria-label="Spawn ${DUMMY_TYPES[type].name}">${svg(DUMMY_ICONS[type])}</button>`,
            ).join('')}
            <button type="button" class="tp-btn tp-dummy tp-danger" data-act="clear" title="Clear all dummies" aria-label="Clear dummies">${svg('<path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13"/>')}</button>
          </div>
        </section>
        <section class="tp-row">
          <h4>Rules</h4>
          <div class="tp-chips">
            ${(Object.keys(TOGGLE_LABELS) as TrainingToggle[])
              .map(
                (name) =>
                  `<button type="button" class="tp-chip" data-toggle="${name}" aria-pressed="false" title="${TOGGLE_LABELS[name].title}">${TOGGLE_LABELS[name].label}</button>`,
              )
              .join('')}
          </div>
        </section>
        <section class="tp-row tp-inline">
          <h4>Time</h4>
          <div class="tp-seg">
            ${TIME_SCALES.map(
              (scale) =>
                `<button type="button" class="tp-seg-btn" data-scale="${scale}" aria-pressed="${scale === 1}">${scale === 1 ? '1×' : `${scale}×`}</button>`,
            ).join('')}
          </div>
        </section>
        <section class="tp-row">
          <h4>Weapon</h4>
          <div class="tp-weapons">
            ${WEAPON_FAMILIES.map(
              (family) =>
                `<button type="button" class="tp-seg-btn tp-weapon" data-weapon="${family}" title="${FAMILY[family].name}: ${WEAPON_INFO[family].line}" aria-label="${FAMILY[family].name}" aria-pressed="false">${svg(`<use href="#${WEAPON_INFO[family].icon}"/>`)}</button>`,
            ).join('')}
          </div>
        </section>
        <details class="tp-fold" data-fold="styles" open>
          <summary>Playstyles</summary>
          <div class="tp-styles">
            ${PLAYSTYLES.map((s) => `<button type="button" class="tp-style" data-style="${s.id}" title="${s.combo}"><b>${s.name}</b><small>${s.line}</small></button>`).join('')}
          </div>
        </details>
        <div class="tp-actions">
          <button type="button" class="tp-btn tp-wide" data-prefab="cottage" title="Spawn an Emberwick cottage ahead (walls, roof, interior: all members)">${svg('<path d="M4 11l8-6 8 6M6 10v9h12v-9M10 19v-5h4v5"/>')}<span>Spawn cottage</span></button>
          <button type="button" class="tp-btn tp-wide" data-prefab="tower" title="Spawn Emberwick's stone watchtower ahead (made for cutting in half)">${svg('<path d="M8 21V7h8v14M7 7V4h2v2h2V4h2v2h2V4h2v3M11 21v-4h2v4"/>')}<span>Spawn tower</span></button>
          <button type="button" class="tp-btn tp-wide" data-prefab="trees" title="Spawn a row of five trees ahead">${svg('<path d="M6 20v-5M12 20v-6M18 20v-5M3 15l3-7 3 7zM9 14l3-8 3 8zM15 15l3-7 3 7z"/>')}<span>Spawn tree row</span></button>
          <button type="button" class="tp-btn tp-wide" data-act="reset-world" title="Restore terrain, props and debris">${svg('<path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4"/>')}<span>Reset world</span></button>
          <button type="button" class="tp-btn tp-wide" data-act="reset-stats" title="Zero the DPS meter and combat log">${svg('<path d="M5 19V9M10 19V5M15 19v-7M20 19v-4"/>')}<span>Reset meter</span></button>
        </div>
        <details class="tp-fold" data-fold="spells">
          <summary>Per art</summary>
          <div class="tp-spells" data-el="spells"><p class="tp-empty">Strike a dummy to begin.</p></div>
        </details>
        <details class="tp-fold" data-fold="log">
          <summary>Combat log</summary>
          <ol class="tp-log" data-el="log"></ol>
        </details>
        <details class="tp-fold" data-fold="arts">
          <summary>Arts palette</summary>
          <div class="tp-arts">
            ${(Object.keys(SPELLS) as SpellId[])
              .map(
                (id) =>
                  `<button type="button" class="tp-art" data-cast="${id}" title="Cast ${SPELLS[id].name} at the aim point">${SPELLS[id].name}</button>`,
              )
              .join('')}
          </div>
        </details>
        <details class="tp-fold" data-fold="loadout">
          <summary>Loadout (7 skills · 3 buffs)</summary>
          <div class="tp-loadout">
            ${SLOT_ACTIONS.map((_, slot) => {
              const pool = slot < SKILL_SLOTS ? SKILL_ARTS : BUFF_ARTS;
              return `<label class="tp-loadout-row"><span>${TP_SLOT_KEYS[slot]}</span><select data-loadout-slot="${slot}"><option value="" disabled>Empty</option>${pool.map((art) => `<option value="${art}">${SPELLS[art].name}</option>`).join('')}</select></label>`;
            }).join('')}
          </div>
        </details>
        <details class="tp-fold" data-fold="audio">
          <summary>Audio audition</summary>
          <div class="tp-arts">
            ${CUE_IDS.map((id) => `<button type="button" class="tp-art" data-cue="${id}" title="Play the ${id} cue (release, then impact)">${id}</button>`).join('')}
          </div>
        </details>
        <button type="button" class="tp-leave" data-act="exit">Leave the Grounds</button>
      </div>`;
    document.body.appendChild(root);
    this.root = root;
    const el = <T extends HTMLElement>(name: string): T => root.querySelector<T>(`[data-el="${name}"]`)!;
    this.body = el('body');
    this.dpsEl = el('dps');
    this.totalEl = el('total');
    this.hitsEl = el('hits');
    this.maxEl = el('max');
    this.spellsEl = el('spells');
    this.logEl = el('log');
    this.countEl = el('count');

    root.querySelectorAll<HTMLButtonElement>('[data-toggle]').forEach((button) => {
      this.toggles.set(button.dataset.toggle as TrainingToggle, button);
    });
    root.querySelectorAll<HTMLButtonElement>('[data-scale]').forEach((button) => {
      this.scales.set(Number(button.dataset.scale), button);
    });
    root.querySelectorAll<HTMLButtonElement>('[data-weapon]').forEach((button) => {
      this.weaponButtons.set(button.dataset.weapon as WeaponFamily, button);
    });
    root.addEventListener('click', this.onClick);
    root.addEventListener('change', (event) => {
      const select = (event.target as HTMLElement).closest<HTMLSelectElement>('select[data-loadout-slot]');
      if (!select) return;
      this.callbacks.setLoadoutSlot(Number(select.dataset.loadoutSlot), select.value);
      select.blur();
    });
    // Keep keyboard focus on the game: a focused button would swallow Space.
    root.addEventListener('pointerup', () => {
      if (document.activeElement instanceof HTMLElement && root.contains(document.activeElement)) {
        document.activeElement.blur();
      }
    });
  }

  private readonly onClick = (event: MouseEvent): void => {
    const target = (event.target as HTMLElement).closest<HTMLElement>('button');
    if (!target || !this.root.contains(target)) return;
    const { spawn, toggle, scale, act, cast, prefab, cue } = target.dataset;
    const weapon = target.dataset.weapon as WeaponFamily | undefined;
    if (spawn) this.callbacks.spawn(spawn as DummyType);
    else if (prefab) this.callbacks.spawnPrefab(prefab as 'cottage' | 'tower' | 'trees');
    else if (toggle) {
      const on = target.getAttribute('aria-pressed') !== 'true';
      this.setToggle(toggle as TrainingToggle, on);
      this.callbacks.toggle(toggle as TrainingToggle, on);
    } else if (scale) {
      this.setTimeScale(Number(scale));
      this.callbacks.setTimeScale(Number(scale));
    } else if (cast) this.callbacks.cast(cast);
    else if (cue) this.callbacks.audition(cue);
    else if (weapon) this.callbacks.wield(weapon);
    else if (target.dataset.style) this.callbacks.playstyle(target.dataset.style);
    else if (act === 'clear') this.callbacks.clearDummies();
    else if (act === 'reset-world') this.callbacks.resetWorld();
    else if (act === 'reset-stats') this.callbacks.resetStats();
    else if (act === 'exit') this.callbacks.exit();
    else if (act === 'collapse') {
      const collapsed = !this.root.classList.contains('is-collapsed');
      this.setCollapsed(collapsed);
      this.callbacks.collapsedChanged(collapsed);
    }
    target.blur();
  };

  /** Reflect the current loadout in the picker. */
  setLoadout(loadout: ReadonlyArray<string | null>): void {
    this.root.querySelectorAll<HTMLSelectElement>('select[data-loadout-slot]').forEach((select) => {
      const art = loadout[Number(select.dataset.loadoutSlot)] ?? '';
      if (select.value !== art) select.value = art;
    });
  }

  get visible(): boolean {
    return !this.root.classList.contains('hidden');
  }

  setVisible(visible: boolean): void {
    this.root.classList.toggle('hidden', !visible);
  }

  setCollapsed(collapsed: boolean): void {
    this.root.classList.toggle('is-collapsed', collapsed);
    this.body.toggleAttribute('hidden', collapsed);
  }

  setToggle(name: TrainingToggle, on: boolean): void {
    this.toggles.get(name)?.setAttribute('aria-pressed', String(on));
  }

  setTimeScale(scale: number): void {
    for (const [value, button] of this.scales) {
      button.setAttribute('aria-pressed', String(Math.abs(value - scale) < 1e-3));
    }
  }

  /** #85: mark the held weapon and offer only what it can do. */
  setWeapon(held: WeaponFamily): void {
    for (const [family, button] of this.weaponButtons) button.setAttribute('aria-pressed', String(family === held));
    this.root.querySelector<HTMLElement>('[data-fold="loadout"]')?.toggleAttribute('hidden', !hasArts(held));
    this.root.querySelectorAll<HTMLOptionElement>('select[data-loadout-slot] option').forEach((option) => {
      if (!option.value) return;
      const allowed = weaponAllows(option.value as SpellId, held);
      option.disabled = !allowed;
      option.hidden = !allowed;
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-cast]').forEach((button) => {
      const cast = button.dataset.cast ?? '';
      button.disabled = !weaponAllows(cast as SpellId, held);
    });
  }

  render(snapshot: TrainingSnapshot, dummies: number): void {
    this.dpsEl.textContent = fmt(snapshot.dps);
    this.totalEl.textContent = fmt(snapshot.total);
    this.hitsEl.textContent = String(snapshot.hits);
    this.maxEl.textContent = snapshot.biggest
      ? `${fmt(snapshot.biggest.amount)} · ${abilityName(snapshot.biggest.source)}`
      : '—';
    this.maxEl.title = this.maxEl.textContent;
    this.countEl.textContent = String(dummies);

    if (snapshot.perSpell.length === 0) {
      if (!this.spellsEl.querySelector('.tp-empty')) {
        this.spellsEl.innerHTML = '<p class="tp-empty">Strike a dummy to begin.</p>';
      }
    } else {
      const top = snapshot.perSpell[0].damage || 1;
      this.spellsEl.innerHTML = snapshot.perSpell
        .slice(0, 10)
        .map(
          (stat) =>
            `<div class="tp-spell"><span class="tp-spell-name">${abilityName(stat.source)}</span><span class="tp-spell-num">${fmt(stat.damage)} · ${stat.hits}×</span><i style="width:${Math.round((stat.damage / top) * 100)}%"></i></div>`,
        )
        .join('');
    }

    const head = snapshot.log[0];
    const key = head ? `${snapshot.hits}:${head.t}` : '';
    if (key !== this.lastLogKey) {
      this.lastLogKey = key;
      this.logEl.innerHTML = snapshot.log
        .map(
          (entry) =>
            `<li class="${entry.crit ? 'is-crit' : ''} w-${entry.weight}"><span>${abilityName(entry.source)}</span><b>${fmt(entry.amount)}${entry.crit ? '!' : ''}</b><em>${entry.weight}</em></li>`,
        )
        .join('');
    }
  }

  dispose(): void {
    this.root.removeEventListener('click', this.onClick);
    this.root.remove();
  }
}
