import { COMBOS } from './combos';
import { CUE_IDS } from '../audio/cues';
import { pictured } from '../ui/icons';
import type { PickSlot } from '../ui/SkillPicker';
import { DEFAULT_BINDINGS, keyLabel, type ActionId } from '../core/bindings';
import { weaponIcon } from '../ui/weapons';
import { GEAR_SLOT, LOADOUT_ARTS, SLOT_ACTIONS, SLOT_NAME, fitsSlot, slotKind } from '../game/loadout';

/** #57: slot key chips in the picker (7 skills, 3 buffs). */
const defaultKey = (action: ActionId): string => keyLabel(DEFAULT_BINDINGS[action]);
const TP_SLOT_KEYS = SLOT_ACTIONS.map(defaultKey);
import { DUMMY_ORDER, DUMMY_TYPES, type DummyType } from '../game/Dummy';
import { SPELLS, TIDAL_FORMS } from '../game/content';
import { FAMILY, WEAPON_FAMILIES, WEAPON_INFO, besideName, difficultyMark, canBeSecond, pairAllows, weaponAllows, type Beside, type WeaponFamily } from '../game/builds';
import { OUTFIT_NAMES, OUTFITS, type OutfitId } from '../game/looks';
import { ATTIRES, DYES, PARTS, partColours, WARDROBE } from '../game/attire';
import { HEROES } from '../game/heroes';
import type { Attire, HeroId, SpellId } from '../game/types';
import { PAIRS, PLAYSTYLES, barOf, toldKeys, type Playstyle } from './presets';
import type { RivalLevel } from '../game/ai/rival';
import { STRINGS } from '../ui/strings';
import type { TrainingSnapshot } from './TrainingStats';

export type TrainingToggle = 'noCooldowns' | 'infiniteFocus' | 'godMode' | 'hitboxes' | 'freezeDummies' | 'solidWorld' | 'freeCleave';

export const TOGGLE_LABELS: Record<TrainingToggle, { label: string; title: string }> = {
  noCooldowns: { label: 'No cooldowns', title: 'No cooldowns: every skill, the evade and the Ultimate are always ready. Basic attacks keep the weapon’s pace' },
  infiniteFocus: { label: 'Endless focus', title: 'Infinite focus: focus never runs out' },
  godMode: { label: 'Take no damage', title: 'God mode: hits still register but deal no damage' },
  hitboxes: { label: 'Show hitboxes', title: 'Show hitboxes: draw every hit query and enemy radius' },
  freezeDummies: { label: 'Dummies hold still', title: 'Freeze dummies: they hold still and stop attacking' },
  solidWorld: { label: 'Unbreakable world', title: 'Unbreakable world: skills leave no craters, cuts or rubble; what is broken now is put back' },
  freeCleave: { label: 'Freehand Cleave', title: 'Freehand Cleave: draw any line and it cuts at once, as long as you like. For fun, and only here; never in a duel' },
};

/** #123: what one comes here for first. */
const TABS = [['styles', 'Playstyles'], ['pairs', 'Pairs'], ['duel', STRINGS.duel.tab], ['outfits', 'Outfits'], ['field', 'Field'], ['numbers', 'Numbers'], ['more', 'More']] as const;
type TabId = (typeof TABS)[number][0];

/** Who stands in the Grounds, in what. */
/** #155: the hero of the player's own, as the tab shows them. */
export interface OwnLook {
  name: string | null;
  worn: boolean;
  outfit: OutfitId | null;
}

export interface Look {
  hero: HeroId;
  attire: Attire;
  dye: string;
}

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
  /** #176: the popup that swaps the skill of a key, beside `anchor`. */
  pickSkill: (slot: PickSlot, anchor: HTMLElement) => void;
  /** #17: play an audio cue (release + impact) for the audition fold. */
  audition: (cue: string) => void;
  wield: (family: WeaponFamily) => void;
  /** #112. */
  playstyle: (id: string) => void;
  /** #176: these two weapons, with keys to match. */
  pair: (first: WeaponFamily, second: Beside | null) => void;
  /** The Outfits tab: what changes of the look. */
  wear: (change: Partial<Look>) => void;
  beOwn: () => void;
  createOwn: () => void;
  wearOutfit: (outfit: OutfitId | null) => void;
  /** A colour of one's own for a part; `done` once the picker is let go. */
  paint: (part: number, colour: string, done: boolean) => void;
  exit: () => void;
  /** #306. */
  tuning: () => void;
  /** #82. */
  startDuel: (style: string, level: RivalLevel) => void;
  stopDuel: () => void;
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

const ruleButton = (name: TrainingToggle): string => `<button type="button" class="tp-rule" data-toggle="${name}" aria-pressed="false" title="${TOGGLE_LABELS[name].title}"><span>${TOGGLE_LABELS[name].label}</span><i></i></button>`;

/** A playstyle or a ready-made pair as a card; its keys and its combo open once it is taken. */
function styleCard(s: Playstyle): string {
  const keys = [...barOf(s), s.ultimate].flatMap((id, i) => {
    if (!id) return [];
    const key = TP_SLOT_KEYS[i] ?? 'T';
    return `<span title="${SPELLS[id].name}"><kbd>${key}</kbd>${pictured(id, SPELLS[id].glyph)}</span>`;
  });
  const mine = [...barOf(s), s.ultimate];
  const combos = (COMBOS[s.id] ?? []).map((c) => {
    const row = c.keys.map((art) => (art === 'basic' ? `<span title="Attack"><kbd>V</kbd>${pictured('bolt', SPELLS.bolt.glyph)}</span>` : `<span title="${SPELLS[art].name}"><kbd>${TP_SLOT_KEYS[mine.indexOf(art)] ?? ''}</kbd>${pictured(art, SPELLS[art].glyph)}</span>`));
    return `<span class="tp-combo"><b>${c.name}</b><span class="tp-keys">${row.join('<i>›</i>')}</span>${c.why}<em>Way out: ${c.out}</em></span>`;
  }).join('');
  return `<button type="button" class="tp-style${s.second ? ' is-pair' : ''}" data-style="${s.id}" aria-pressed="false">
              <span class="tp-style-icon">${weaponIcon(s.family)}${s.second ? weaponIcon(s.second) : ''}</span>
              <span class="tp-style-text"><b>${s.name}</b><em>${FAMILY[s.family].name}${s.second ? ` + ${besideName(s.second).toLowerCase()}` : ''}</em><small>${s.line}</small></span>
              ${difficultyMark(s.difficulty)}
              <span class="tp-style-more">
                <span class="tp-keys">${keys.join('')}</span>
                ${combos || `<span class="tp-combo">${toldKeys(s.combo, defaultKey)}</span>`}
              </span>
            </button>`;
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
  private readonly nowEl: HTMLElement;
  /** A rule can stand on more than one page. */
  private readonly toggles = new Map<TrainingToggle, HTMLButtonElement[]>();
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
        <button class="tp-icon" type="button" data-act="collapse" title="Collapse (Y hides the panel)" aria-label="Collapse panel">${svg('<path d="M6 9l6 6 6-6"/>')}</button>
      </header>
      <section class="tp-meter" aria-live="off">
        <div class="tp-dps"><b data-el="dps">0</b><small>damage / s</small></div>
        <dl class="tp-stats">
          <div><dt>Total</dt><dd data-el="total">0</dd></div>
          <div><dt>Hits</dt><dd data-el="hits">0</dd></div>
          <div class="tp-max"><dt>Best</dt><dd data-el="max">—</dd></div>
        </dl>
        <button type="button" class="tp-reset" data-act="reset-stats" title="Reset the numbers, then play a combo: Total is what it dealt">${svg('<path d="M4 12a8 8 0 1 0 2.6-5.9M4 4v5h5"/>')}<span>Reset</span></button>
      </section>
      <nav class="tp-tabs" role="tablist">
        ${TABS.map(([id, name], i) => `<button type="button" class="tp-tab" role="tab" data-tab="${id}" aria-selected="${i === 0}">${name}</button>`).join('')}
      </nav>
      <div class="tp-body" data-el="body">
        <div class="tp-page" data-page="styles">
          <div class="tp-styles">
            ${PLAYSTYLES.map(styleCard).join('')}
          </div>
          <h4>Or only the weapon</h4>
          <div class="tp-weapons">
            ${WEAPON_FAMILIES.map(
              (family) =>
                `<button type="button" class="tp-weapon" data-weapon="${family}" title="${WEAPON_INFO[family].line}" aria-pressed="false">${weaponIcon(family)}<b>${FAMILY[family].name}</b>${difficultyMark(WEAPON_INFO[family].difficulty)}</button>`,
            ).join('')}
          </div>
        </div>
        <div class="tp-page" data-page="pairs" hidden>
          <h4>In your hand</h4>
          <div class="tp-picks">
            ${WEAPON_FAMILIES.map((family) => `<button type="button" class="tp-pick" data-first="${family}" aria-pressed="false">${weaponIcon(family)}<b>${FAMILY[family].name}</b></button>`).join('')}
          </div>
          <h4>Second weapon</h4>
          <div class="tp-picks">
            <button type="button" class="tp-pick" data-beside="" aria-pressed="true">${svg('<circle cx="12" cy="12" r="7"/><path d="M7 17L17 7"/>')}<b>None</b></button>
            ${(['shield', ...WEAPON_FAMILIES.filter(canBeSecond)] as const).map((family) => `<button type="button" class="tp-pick" data-beside="${family}" aria-pressed="false">${weaponIcon(family)}<b>${besideName(family)}</b></button>`).join('')}
          </div>
          <h4>On your keys now <small>click one to swap it</small></h4>
          <ol class="tp-now" data-el="now"></ol>
          <h4>Ready-made pairs</h4>
          <div class="tp-styles">${PAIRS.map(styleCard).join('')}</div>
        </div>
        <div class="tp-page" data-page="duel" hidden>
          <p class="tp-empty">${STRINGS.duel.intro}</p>
          <h4>${STRINGS.duel.level}</h4>
          <div class="tp-seg tp-three">
            ${(Object.entries(STRINGS.duel.levels) as Array<[RivalLevel, string]>).map(([id, name]) => `<button type="button" class="tp-seg-btn" data-level="${id}" aria-pressed="${id === 'middle'}">${name}</button>`).join('')}
          </div>
          <button type="button" class="tp-btn tp-wide tp-create" data-act="duel">${STRINGS.duel.start}</button>
          <div class="tp-rules">${ruleButton('solidWorld')}</div>
          <h4>${STRINGS.duel.against}</h4>
          <div class="tp-picks">
            ${[...PLAYSTYLES, ...PAIRS].map((s, i) => `<button type="button" class="tp-pick" data-rival="${s.id}" title="${s.line}" aria-pressed="${i === 1}">${weaponIcon(s.family)}<b>${s.name}</b></button>`).join('')}
          </div>
          <p class="tp-empty">${STRINGS.duel.rules}</p>
        </div>
        <div class="tp-page" data-page="outfits" hidden>
          <h4>Who</h4>
          <div class="tp-seg tp-three">
            ${(Object.keys(PARTS) as HeroId[]).map((hero) => `<button type="button" class="tp-seg-btn" data-hero="${hero}" aria-pressed="false">${HEROES[hero].name}</button>`).join('')}
            <button type="button" class="tp-seg-btn" data-own aria-pressed="false">Your own</button>
          </div>
          <button type="button" class="tp-btn tp-create" data-create>Create your own hero</button>
          <div class="tp-own" hidden>
            <h4>Outfit</h4>
            <div class="tp-seg tp-two">
              ${[null, ...OUTFITS].map((id) => `<button type="button" class="tp-seg-btn" data-outfit="${id ?? ''}" aria-pressed="false">${id ? OUTFIT_NAMES[id] : 'No outfit'}</button>`).join('')}
            </div>
          </div>
          <div class="tp-known">
          <h4>Outfit</h4>
          <div class="tp-seg tp-two">
            ${(Object.keys(ATTIRES) as Attire[]).map((attire) => `<button type="button" class="tp-seg-btn" data-attire="${attire}" aria-pressed="false">${ATTIRES[attire]}</button>`).join('')}
          </div>
          <h4>Ready-made colours</h4>
          <div class="tp-dyes" data-el="dyes"></div>
          <h4>Your own colours <small>click a square to choose</small></h4>
          <div class="tp-paints" data-el="paints"></div>
          </div>
        </div>
        <div class="tp-page" data-page="field" hidden>
          <h4>Dummies <span data-el="count" class="tp-count">0</span></h4>
          <div class="tp-dummies">
            ${DUMMY_ORDER.map(
              (type) => `<button type="button" class="tp-btn tp-dummy" data-spawn="${type}" title="${DUMMY_TYPES[type].blurb}">${svg(DUMMY_ICONS[type])}<span>${DUMMY_TYPES[type].name}</span></button>`,
            ).join('')}
            <button type="button" class="tp-btn tp-dummy tp-danger" data-act="clear">${svg('<path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13"/>')}<span>Clear all</span></button>
          </div>
          <h4>Things to break</h4>
          <div class="tp-actions">
            <button type="button" class="tp-btn tp-wide" data-prefab="cottage">${svg('<path d="M4 11l8-6 8 6M6 10v9h12v-9M10 19v-5h4v5"/>')}<span>Cottage</span></button>
            <button type="button" class="tp-btn tp-wide" data-prefab="tower">${svg('<path d="M8 21V7h8v14M7 7V4h2v2h2V4h2v2h2V4h2v3M11 21v-4h2v4"/>')}<span>Tower</span></button>
            <button type="button" class="tp-btn tp-wide" data-prefab="trees">${svg('<path d="M6 20v-5M12 20v-6M18 20v-5M3 15l3-7 3 7zM9 14l3-8 3 8zM15 15l3-7 3 7z"/>')}<span>Trees</span></button>
            <button type="button" class="tp-btn tp-wide" data-act="reset-world" title="Put the ground, props and the great wall back">${svg('<path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4"/>')}<span>Reset world</span></button>
          </div>
          <h4>Rules</h4>
          <div class="tp-rules">
            ${(Object.keys(TOGGLE_LABELS) as TrainingToggle[]).map(ruleButton).join('')}
          </div>
          <h4>Speed of time</h4>
          <div class="tp-seg">
            ${TIME_SCALES.map(
              (scale) => `<button type="button" class="tp-seg-btn" data-scale="${scale}" aria-pressed="${scale === 1}">${scale === 1 ? '1×' : `${scale}×`}</button>`,
            ).join('')}
          </div>
        </div>
        <div class="tp-page" data-page="numbers" hidden>
          <button type="button" class="tp-btn tp-wide" data-act="reset-stats" title="Total, hits, best blow and both lists start again from zero">${svg('<path d="M4 12a8 8 0 1 0 2.6-5.9M4 4v5h5"/>')}<span>Reset numbers</span></button>
          <h4>Damage by skill</h4>
          <div class="tp-spells" data-el="spells"><p class="tp-empty">Strike a dummy to begin.</p></div>
          <h4>Last blows</h4>
          <ol class="tp-log" data-el="log"></ol>
        </div>
        <div class="tp-page" data-page="more" hidden>
          <details class="tp-fold" data-fold="loadout" open>
            <summary>Your keys</summary>
            <div class="tp-loadout">
              ${SLOT_ACTIONS.map((_, slot) => {
                if (slot === GEAR_SLOT) return '';
                const pool = LOADOUT_ARTS.filter((art) => fitsSlot(art, slot));
                return `<label class="tp-loadout-row"><kbd>${TP_SLOT_KEYS[slot]}</kbd><select data-loadout-slot="${slot}"><option value="" disabled>Empty</option>${pool.map((art) => `<option value="${art}">${SPELLS[art].name}</option>`).join('')}</select></label>`;
              }).join('')}
            </div>
          </details>
          <details class="tp-fold" data-fold="arts">
            <summary>Cast any skill</summary>
            <div class="tp-arts">
              ${(Object.keys(SPELLS) as SpellId[]).map((id) => `<button type="button" class="tp-art" data-cast="${id}">${SPELLS[id].name}</button>`).join('')}
            </div>
          </details>
          <details class="tp-fold" data-fold="audio">
            <summary>Listen to sounds</summary>
            <div class="tp-arts">
              ${CUE_IDS.map((id) => `<button type="button" class="tp-art" data-cue="${id}">${id}</button>`).join('')}
            </div>
          </details>
        </div>
      </div>
      <button type="button" class="tp-btn tp-wide tp-tune" data-act="tuning" title="Sliders for how fights feel, while you fight"><span>Tuning hub</span><kbd>${defaultKey('tuning')}</kbd></button>
      <button type="button" class="tp-leave" data-act="exit">Leave the Grounds</button>`;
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
    this.nowEl = el('now');

    root.querySelectorAll<HTMLButtonElement>('[data-toggle]').forEach((button) => {
      const name = button.dataset.toggle as TrainingToggle;
      this.toggles.set(name, [...(this.toggles.get(name) ?? []), button]);
    });
    root.querySelectorAll<HTMLButtonElement>('[data-scale]').forEach((button) => {
      this.scales.set(Number(button.dataset.scale), button);
    });
    root.querySelectorAll<HTMLButtonElement>('[data-weapon]').forEach((button) => {
      this.weaponButtons.set(button.dataset.weapon as WeaponFamily, button);
    });
    root.addEventListener('click', this.onClick);
    // As on the bar: the right button opens it too.
    root.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      if ((event.target as HTMLElement).closest('[data-pick]')) this.onClick(event);
    });
    root.addEventListener('input', (event) => this.onPaint(event, false));
    root.addEventListener('change', (event) => {
      this.onPaint(event, true);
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
    if (target.dataset.tab) this.openTab(target.dataset.tab as TabId);
    else if (spawn) this.callbacks.spawn(spawn as DummyType);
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
    else if (target.dataset.pick) this.callbacks.pickSkill(target.dataset.pick === 'ultimate' ? 'ultimate' : Number(target.dataset.pick), target);
    else if (weapon) this.callbacks.wield(weapon);
    else if (target.dataset.first) this.callbacks.pair(target.dataset.first as WeaponFamily, this.second === 'shield' && FAMILY[target.dataset.first as WeaponFamily].hands !== 1 ? null : this.second);
    else if (target.dataset.beside !== undefined) this.callbacks.pair(this.held ?? 'staff', (target.dataset.beside || null) as Beside | null);
    else if (target.dataset.own !== undefined) this.callbacks.beOwn();
    else if (target.dataset.create !== undefined) this.callbacks.createOwn();
    else if (target.dataset.outfit !== undefined) this.callbacks.wearOutfit((target.dataset.outfit || null) as OutfitId | null);
    else if (target.dataset.hero) this.callbacks.wear({ hero: target.dataset.hero as HeroId });
    else if (target.dataset.attire) this.callbacks.wear({ attire: target.dataset.attire as Attire });
    else if (target.dataset.dye) this.callbacks.wear({ dye: target.dataset.dye });
    else if (target.dataset.style) this.callbacks.playstyle(target.dataset.style);
    else if (target.dataset.rival) this.chooseRival(target.dataset.rival);
    else if (target.dataset.level) {
      this.level = target.dataset.level as RivalLevel;
      this.root.querySelectorAll('[data-level]').forEach((b) => b.setAttribute('aria-pressed', String(b === target)));
    } else if (act === 'duel') {
      if (this.duelOn) this.callbacks.stopDuel();
      else this.callbacks.startDuel(this.rival, this.level);
    } else if (act === 'clear') this.callbacks.clearDummies();
    else if (act === 'reset-world') this.callbacks.resetWorld();
    else if (act === 'reset-stats') this.callbacks.resetStats();
    else if (act === 'exit') this.callbacks.exit();
    else if (act === 'tuning') this.callbacks.tuning();
    else if (act === 'collapse') {
      const collapsed = !this.root.classList.contains('is-collapsed');
      this.setCollapsed(collapsed);
      this.callbacks.collapsedChanged(collapsed);
    }
    target.blur();
  };

  private onPaint(event: Event, done: boolean): void {
    const input = (event.target as HTMLElement).closest<HTMLInputElement>('input[data-paint]');
    if (input) this.callbacks.paint(Number(input.dataset.paint), input.value, done);
  }

  private rival: string = PLAYSTYLES[1].id;
  private level: RivalLevel = 'middle';
  private duelOn = false;

  private chooseRival(id: string): void {
    this.rival = id;
    this.root.querySelectorAll<HTMLElement>('[data-rival]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.rival === id)));
  }

  /** #82. */
  setDuel(on: boolean): void {
    this.duelOn = on;
    this.root.querySelector('[data-act="duel"]')!.textContent = on ? STRINGS.duel.stop : STRINGS.duel.start;
  }

  /** Clothes are on their way. */
  setBusy(busy: boolean): void {
    this.root.querySelector('[data-page="outfits"]')?.setAttribute('aria-busy', String(busy));
  }

  /** #155: the player's own hero. Seraphine's and Elian's clothes and colours are not cut for them. */
  setOwn({ name, worn, outfit }: OwnLook): void {
    const page = this.root.querySelector('[data-page="outfits"]') as HTMLElement;
    const own = page.querySelector('[data-own]') as HTMLElement;
    own.textContent = name ?? 'Your own';
    own.setAttribute('aria-pressed', String(worn));
    page.querySelector('[data-create]')!.textContent = name ? 'Change their look' : 'Create your own hero';
    page.querySelector('.tp-own')!.toggleAttribute('hidden', !worn);
    page.querySelector('.tp-known')!.toggleAttribute('hidden', worn);
    page.querySelectorAll<HTMLElement>('[data-outfit]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.outfit === (outfit ?? ''))));
    if (worn) page.querySelectorAll<HTMLElement>('[data-hero]').forEach((b) => b.setAttribute('aria-pressed', 'false'));
  }

  /** What is worn now; `own` are the colours of one's own, if there are any. */
  setLook({ hero, attire, dye }: Look, own: ReadonlyArray<string | null> | null): void {
    this.root.querySelectorAll<HTMLElement>('[data-hero]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.hero === hero)));
    this.root.querySelectorAll<HTMLElement>('[data-attire]').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.attire === attire));
      b.hidden = !WARDROBE[hero].includes(b.dataset.attire as Attire);
    });
    // Built anew only for other clothes: an open colour picker must keep its square.
    const [dyes, paints] = ['dyes', 'paints'].map((name) => this.root.querySelector<HTMLElement>(`[data-el="${name}"]`)!);
    const key = `${hero}:${attire}`;
    if (paints.dataset.of !== key) {
      paints.dataset.of = key;
      dyes.innerHTML = DYES[attire].map(({ id, name, swatch }) => `<button type="button" class="tp-dye" data-dye="${id}" aria-pressed="false" style="--a:${swatch[hero][0]};--b:${swatch[hero][1]}"><i></i><span>${name}</span></button>`).join('');
      paints.innerHTML = PARTS[hero][attire].map(({ name }, i) => `<label class="tp-paint"><input type="color" data-paint="${i}" /><span>${name}</span><code></code></label>`).join('');
    }
    dyes.querySelectorAll<HTMLElement>('[data-dye]').forEach((b) => b.setAttribute('aria-pressed', String(!own && b.dataset.dye === dye)));
    const painted = PARTS[hero][attire].map((p) => p.colour);
    const colours = own ? own.map((c, i) => c ?? painted[i]) : partColours(hero, attire, dye);
    paints.classList.toggle('is-own', own !== null);
    paints.querySelectorAll<HTMLInputElement>('input').forEach((input, i) => {
      if (input.value !== colours[i]) input.value = colours[i];
      input.parentElement!.querySelector('code')!.textContent = colours[i];
    });
  }

  openTab(id: TabId): void {
    this.root.querySelectorAll<HTMLElement>('[data-tab]').forEach((tab) => tab.setAttribute('aria-selected', String(tab.dataset.tab === id)));
    this.root.querySelectorAll<HTMLElement>('[data-page]').forEach((page) => page.toggleAttribute('hidden', page.dataset.page !== id));
    this.body.scrollTop = 0;
  }

  /** Reflect the current loadout in the picker, and which playstyle it is, if it is one. */
  setLoadout(loadout: ReadonlyArray<string | null>, ultimate: string | null): void {
    this.bar = loadout.slice(0, GEAR_SLOT).join();
    this.markStyle();
    this.renderNow(loadout, ultimate);
    this.root.querySelectorAll<HTMLSelectElement>('select[data-loadout-slot]').forEach((select) => {
      const art = loadout[Number(select.dataset.loadoutSlot)] ?? '';
      if (select.value !== art) select.value = art;
    });
  }

  /** #176: what each key casts, and which of the two weapons it comes from. */
  private renderNow(loadout: ReadonlyArray<string | null>, ultimate: string | null): void {
    const { held, second } = this;
    if (!held) {
      this.nowEl.innerHTML = '';
      return;
    }
    const row = (art: string | null, slot: PickSlot): string => {
      // X waits for the skills of armour.
      if (slot === GEAR_SLOT && !art) return '';
      const key = `<kbd>${slot === 'ultimate' ? 'T' : TP_SLOT_KEYS[slot]}</kbd>`;
      const open = (more: string): string => `<li><button type="button" class="tp-now-key${more}" data-pick="${slot}">${key}`;
      if (!art) return `${open(' is-empty')}<span>${slot === 'ultimate' ? 'Ultimate' : SLOT_NAME[slotKind(slot)]}: empty</span></button></li>`;
      const id = art as SpellId;
      const from = second !== null && !weaponAllows(id, held) ? second : held;
      return `${open(from === second ? ' is-lent' : '')}${pictured(id, SPELLS[id].glyph)}<span>${SPELLS[id].name}</span><i title="${besideName(from)}">${weaponIcon(from)}</i></button></li>`;
    };
    this.nowEl.innerHTML = [...loadout.map(row), row(ultimate, 'ultimate')].join('');
  }

  private bar = '';
  private held: WeaponFamily | null = null;
  private second: Beside | null = null;
  private markStyle(): void {
    for (const style of [...PLAYSTYLES, ...PAIRS]) {
      const mine = style.family === this.held && (style.second ?? null) === this.second && barOf(style).slice(0, GEAR_SLOT).join() === this.bar;
      this.root.querySelector(`[data-style="${style.id}"]`)?.setAttribute('aria-pressed', String(mine));
    }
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
    for (const button of this.toggles.get(name) ?? []) button.setAttribute('aria-pressed', String(on));
  }

  setTimeScale(scale: number): void {
    for (const [value, button] of this.scales) {
      button.setAttribute('aria-pressed', String(Math.abs(value - scale) < 1e-3));
    }
  }

  /** #85: mark the held weapon and offer only what it can do. */
  setWeapon(held: WeaponFamily, second: Beside | null = null): void {
    this.held = held;
    this.second = second;
    this.root.querySelectorAll<HTMLButtonElement>('.tp-pick').forEach((pick) => {
      const { first, beside } = pick.dataset;
      pick.setAttribute('aria-pressed', String(first !== undefined ? first === held : beside === (second ?? '')));
      // One weapon cannot stand beside itself, and a shield wants a free hand.
      if (beside) pick.disabled = beside === held || (beside === 'shield' && FAMILY[held].hands !== 1);
    });
    this.markStyle();
    for (const [family, button] of this.weaponButtons) button.setAttribute('aria-pressed', String(family === held));
    this.root.querySelectorAll<HTMLOptionElement>('select[data-loadout-slot] option').forEach((option) => {
      if (!option.value) return;
      const allowed = pairAllows(option.value as SpellId, held, second);
      option.disabled = !allowed;
      option.hidden = !allowed;
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-cast]').forEach((button) => {
      const cast = button.dataset.cast ?? '';
      button.disabled = !pairAllows(cast as SpellId, held, second);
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
        .slice(0, 12)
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
