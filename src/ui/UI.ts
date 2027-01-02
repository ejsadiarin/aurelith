import { EffectRow } from './EffectRow';
import type { StoreId } from '../game/stores';
import { HeadRow } from './HeadRow';
import { LOCOMOTION } from '../game/Locomotion';
import type { Attire } from '../game/types';
import { DYES } from '../game/attire';
import { isSuit, putOn, SUITS } from '../game/suits';
import { suitPicture } from './Shop';
import { keepOwn, loadOwn, lookName, OUTFIT_NAMES, OUTFITS, type OutfitId, type OwnHero, sanitizeOwn } from '../game/looks';
import type { AssetLoader } from '../assets/AssetLoader';
import { Creator } from './Creator';
import { STRINGS } from './strings';
import { hasPicture, iconFor, paintIcon, pictured } from './icons';
import { PinBoard } from './map/pin';
import type { AreaName, Place } from './map/places';
import { WorldMap } from './map/WorldMap';
import { PinSign } from './PinSign';
import { MapBook } from './map/MapBook';
import type { WorldTree } from './map/woods';
import { FAMILY, FOCUS_BONUS, SCHOOL_NAMES, WEAPON_FAMILIES, WEAPON_INFO, difficultyMark, type WeaponFamily, type Beside } from '../game/builds';
import { SLOT_ACTIONS, type UltimateId } from '../game/loadout';
import { LoadoutView } from './LoadoutView';
import { TalkPanel } from './TalkPanel';
import { SkillPicker, type PickSlot } from './SkillPicker';
import { EmoteWheel } from './EmoteWheel';
import type { Feeling, Gesture } from '../game/emotes';
import { weaponIcon, weaponRow, secondRow, SECOND_NOTE } from './weapons';
import { hudFx } from './HudFx';
import { WEAPON_LIGHT, WeaponStage } from './WeaponStage';

/** #57: default key chip per loadout slot (7 skills, 3 buffs) until bindings arrive. */
const SLOT_KEYS = ['Q', 'E', 'R', '1', '2', 'X', 'F', '3', '4', '5'];
import { CHARGE_THRESHOLD, type ChargeSpell } from '../game/aimShapes';
import { HERO_FULL, HERO_PORTRAITS } from './portraits';
import type { Enemy } from '../game/Enemies';
import type { Vector3 } from 'three';
import { regionAt, REGIONS } from '../world/regions';
import {
  RARITIES,
  RARITY_META,
  ARMOURY,
  CHARGES,
  SLOT_META,
  itemTraits,
  SPELLS,
  TIDAL_FORMS,
  itemScore,
  statLines,
} from '../game/content';
import type { Pilgrim } from '../game/Pilgrim';
import { HUD_PARTS, HUD_PART_RANGE, type HudPart } from '../core/settings';
import { BackpackView } from './Backpack';
import { ShopView, type ShopWish } from './Shop';
import { HERO_CLASSES } from '../game/classes';
import { HEROES, HERO_ORDER } from '../game/heroes';
import {
  ROOT_POS,
  SKILL_LINKS,
  SKILL_NODES,
  canUnlockSkill,
  skillById,
} from '../game/skills';
import type {
  HeroId,
  Item,
  ItemSlot,
  PanelName,
  Rarity,
  SaveData,
  ShrineId,
  SkillId,
  SpellId,
} from '../game/types';
import { Minimap, type MapLocations } from './Minimap';

export interface QuestState {
  lit: Record<ShrineId, boolean>;
  activeShrine: ShrineId | null;
  bossAvailable: boolean;
  bossActive: boolean;
  bossDefeated: boolean;
  sandbox: boolean;
  /** #265: the map may take the hero to Caldrath. */
  capitalSeen: boolean;
}

export interface TargetInfo {
  name: string;
  hp: number;
  maxHp: number;
  kind: 'wisp' | 'golem' | 'warden' | 'husk' | 'archer' | 'flyer' | 'dummy' | 'fighter';
  level: number;
  /** How much stands between it and a break, 0–1. */
  poise: number;
}

export interface UICallbacks {
  onWeaponChosen: (weapon: WeaponFamily, heroId: HeroId, sandbox: boolean, own: OwnHero | null) => void;
  onContinue: () => void;
  /** Title-screen "Training Grounds" (#7). */
  onTraining: (heroId: HeroId, own: OwnHero | null) => void;
  onSpell: (spell: SpellId) => void;
  /** #176: may the skills on the keys change now? Not in a fight; it says so itself. */
  canSwapSkills: () => boolean;
  onGesture: (gesture: Gesture) => void;
  onFeeling: (feeling: Feeling) => void;
  onInteract: () => void;
  /** #281: answer `i` is under the cursor, or taken. */
  onAnswer: (i: number, pick: boolean) => void;
  onRespawn: () => void;
  onVictoryContinue: () => void;
  onToggleMute: () => void;
  onDash: () => void;
  onUltimatePress: () => void;
  onJump: () => void;
  onPanelOpened: (panel: PanelName | 'map') => void;
  /** #137: the minimap was clicked. */
  onMapRequest: () => void;
  /** #253: a town chosen on the map. */
  onTravel: (place: Place | AreaName) => void;
  onPanelClosed: () => void;
  onReturnToTitle: () => void;
  onAutoEquipChanged: (value: boolean) => void;
  /** #149: other clothes, looks only. */
  onAttire: (attire: Attire, dye?: string) => void;
  /** #285: the smith's sword with their name on it, on or put away. */
  onNamedBlade: (on: boolean) => void;
  /** #295: the pilgrim's harness was changed in the backpack. */
  onHarness: () => void;
  /** #155: what the creator's stage is built from, and the hero that comes out of it in the middle of a journey. */
  heroAssets: () => AssetLoader;
  onOwnHero: (own: OwnHero | null) => void;
  onOutfit: (outfit: OutfitId | null) => void;
  /** #148: an order to companion `i`, or its new name. */
  onCompanion: (what: 'follow' | 'home' | 'rename' | 'release', i: number, name?: string) => void;
  onEquipItem: (itemId: string) => void;
  onDiscardItem: (itemId: string) => void;
  /** #58: drink a consumable stack from the backpack (by bag uid). */
  onUseItem: (uid: string) => void;
  /** #58: sort the backpack. */
  onSortBag: () => void;
  /** #236: buy, sell or trade; and whether the stall still has a gift for you. */
  onShop: (wish: ShopWish) => void;
  shopGift: () => boolean;
  onUnlockSkill: (skillId: SkillId) => void;
  /** #25: put an art in an art slot (0–5 = keys 5–0). */
  onLoadout: (slot: number, art: SpellId) => void;
  /** #26: equip an Ultimate. */
  onUltimate: (id: UltimateId) => void;
  /** #85: take a weapon family in hand (Loadout tab, backpack). */
  onWield: (family: WeaponFamily) => void;
  /** #160: the weapon carried beside it. */
  onSecond: (family: Beside | null) => void;
  /** #80: take the weapon or off-hand off, swap builds, wear an armoury piece (sandbox). */
  onUnequip: (slot: 'weapon' | 'offhand') => void;
  onSwapBuild: () => void;
  onArmoury: (key: string) => void;
}

const SHRINE_NAMES: Record<ShrineId, string> = {
  verdant: 'Stone of Moss',
  tide: 'Stone of Tide',
  sun: 'Stone of Embers',
};

function byId<T extends Element = HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing UI element #${id}`);
  return element as unknown as T;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function formatNumber(value: number): string {
  return Math.round(value).toLocaleString('en-US');
}

function formatTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${minutes}:${rest.toString().padStart(2, '0')}`;
}

/** Only what changes is written: a class set to what it is still makes the browser look at the element again (#245). */
function flag(element: Element, name: string, on: boolean): void {
  if (element.classList.contains(name) !== on) element.classList.toggle(name, on);
}

/** A bar filled by sliding it: no layout, unlike a width. */
function fillBar(element: HTMLElement, percent: number): void {
  element.style.transform = `translateX(${percent - 100}%)`;
}

function setText(element: HTMLElement | null, value: string): void {
  if (element && element.textContent !== value) element.textContent = value;
}

/** Stars whose skill goes by another name. */
const NODE_ART: Readonly<Record<string, string>> = { lance: 'beam' };

/** #224: ways a hero loses hold of what they were doing. */
export type Trouble = 'interrupted' | 'stunned' | 'rooted';
const TROUBLE_WORD: Record<Trouble, string> = { interrupted: 'Interrupted', stunned: 'Stunned', rooted: 'Rooted' };

export class UI {
  private callbacks: UICallbacks;
  private pilgrim: Pilgrim | null = null;
  private minimap: Minimap | null = null;
  /** #137: the world map, and where the hero stood at the last minimap update. */
  private readonly mapBook = new MapBook();
  readonly pins = new PinBoard();
  readonly pinSign = new PinSign();
  readonly worldMap = new WorldMap(this.mapBook, { opened: () => this.callbacks.onPanelOpened('map'), closed: () => this.callbacks.onPanelClosed(), travel: (place) => this.callbacks.onTravel(place) }, this.pins);
  private readonly mapSnapshot = { x: 0, z: 0, facing: 0, lit: { verdant: false, tide: false, sun: false } as Record<ShrineId, boolean>, been: { capital: false } };
  private openPanelName: PanelName | null = null;
  private selectedSkill: SkillId | null = null;
  private quest: QuestState = {
    lit: { verdant: false, tide: false, sun: false },
    activeShrine: null,
    bossAvailable: false,
    bossActive: false,
    bossDefeated: false,
    sandbox: false,
    capitalSeen: false,
  };
  private toastTimers = new Map<HTMLElement, number>();
  private bannerTimer = 0;
  private tutorialTimer = 0;
  private lootTimer = 0;
  private lootHideTimer = 0;
  private lootItemId: string | null = null;
  private newItemCount = 0;
  private lastTargetText = '';
  private lastTargetHp = -1;
  private hasSave = false;
  private selectedHero: HeroId = 'seraphine';
  private sandboxChoice = false;
  private readonly spellSlots = Array.from(document.querySelectorAll<HTMLButtonElement>('.spell-slot[data-spell]'));
  private readonly spellSlotsById = new Map<SpellId, HTMLButtonElement>();
  private readonly slotCds = new Map<SpellId, HTMLElement>();
  /** The number on a slot whose skill has stacks or a run of casts. */
  private readonly slotCounts = new WeakMap<HTMLElement, HTMLElement>();
  private readonly slotCdRatio = new Map<SpellId, number>();
  private readonly slotCdLabel = new Map<SpellId, string>();

  private readonly titleScreen = byId('title-screen');
  private readonly bootScreen = byId('boot-screen');
  private readonly hud = byId('ui');
  private readonly btnBegin = byId<HTMLButtonElement>('btn-begin');
  private readonly btnContinue = byId<HTMLButtonElement>('btn-continue');
  private readonly btnNew = byId<HTMLButtonElement>('btn-new');
  private readonly btnTraining = byId<HTMLButtonElement>('btn-training');
  private readonly btnTitleSound = byId<HTMLButtonElement>('btn-title-sound');
  private readonly titleSaveNote = byId('title-save-note');
  private readonly classScreen = byId('class-select');
  private readonly classGrid = byId('class-grid');
  private readonly classBack = byId<HTMLButtonElement>('class-back');
  private readonly heroChoice = byId('hero-choice');
  private readonly hudName = byId('hud-name');
  private readonly journalHeroName = byId('journal-hero-name');
  private readonly sandboxToggle = byId<HTMLInputElement>('sandbox-toggle');
  private readonly sandboxLabel = document.querySelector<HTMLElement>('.sandbox-toggle');
  private readonly vitalsPanel = byId('hud-vitals');
  private readonly btnDash = byId<HTMLButtonElement>('btn-dash');
  private readonly btnJump = byId<HTMLButtonElement>('btn-jump');
  private readonly flightHud = byId('flight-hud');
  private readonly flightStateLabel = byId('flight-state');
  private readonly flightSpeed = byId('flight-speed');
  private readonly flightAltitude = byId('flight-altitude');
  /** What is running or stored up, above the bar. */
  readonly effects = new EffectRow(byId('effects'));
  private readonly chargeMeter = byId('charge-meter');
  private readonly chargeName = byId('charge-name');
  private readonly chargeHint = byId('charge-hint');
  private readonly chargeFill = byId('charge-fill');
  private readonly chargeMark = byId('charge-mark');
  private readonly hudTitle = byId('hud-title');
  private readonly journalPath = byId('journal-path');
  private readonly hpFill = byId('hud-hp-fill');
  private readonly hpGhost = byId('hud-hp-ghost');
  private readonly vitals = byId('hud-vitals');
  private readonly hpText = byId('hud-hp-text');
  private readonly mpFill = byId('hud-mp-fill');
  private readonly mpText = byId('hud-mp-text');
  private readonly xpFill = byId('hud-xp-fill');
  private readonly xpText = byId('hud-xp-text');
  private readonly xpRing = byId<SVGCircleElement>('hud-xp-ring');
  private readonly levelText = byId('hud-level');
  private readonly portraitImage = byId<HTMLImageElement>('hud-portrait-image');
  private readonly combatState = byId('hud-combat-state');
  private readonly objectiveText = byId('objective-text');
  private readonly objectiveProgress = byId('objective-progress');
  private readonly objectiveDots = byId('objective-dots');
  private readonly targetUi = byId('target-ui');
  private readonly targetKind = byId('target-kind');
  private readonly targetGhost = byId('target-hp-ghost');
  private readonly targetPoise = byId('target-poise-fill');
  private readonly targetName = byId('target-name-ui');
  private readonly targetLevel = byId('target-level-ui');
  private readonly targetFill = byId('target-hp-fill');
  private readonly targetHpText = byId('target-hp-text');
  private readonly targetThreat = byId('target-threat');
  private readonly hotbarObjective = byId('hotbar-objective');
  private readonly interaction = byId('interaction-prompt');
  private readonly interactionText = byId('interaction-text');
  /** #235, #281: what somebody says, and what one may answer. */
  readonly talk = new TalkPanel(byId('dialogue'), (i, pick) => this.callbacks.onAnswer(i, pick));
  private readonly interactionSecond = byId('interaction-second');
  private readonly tutorial = byId('tutorial');
  private readonly tutorialText = byId('tutorial-text');
  private readonly toastStack = byId('toast-stack');
  private readonly lootCompare = byId('loot-compare');
  private readonly lootName = byId('loot-name');
  private readonly lootRarity = byId('loot-rarity');
  private readonly lootStats = byId('loot-stats');
  private readonly bossUi = byId('boss-ui');
  private readonly bossName = byId('boss-name');
  private readonly bossSub = byId('boss-sub');
  private readonly bossFill = byId('boss-fill');
  private readonly bossGhost = byId('boss-ghost');
  private readonly bossBreakFill = byId('boss-break-fill');
  private lastBossBreak = -1;
  private readonly bossPhase = byId('boss-phase');
  private readonly bossHpText = byId('boss-hp-text');
  private readonly damageLayer = byId('damage-layer');
  private readonly damagePool: Array<{
    el: HTMLSpanElement;
    anchor: Vector3;
    age: number;
    life: number;
    drift: number;
    mergeKey: string | null;
    amount: number;
    type: 'normal' | 'crit';
  }> = [];
  private readonly screenFlash = byId('screen-flash');
  private readonly banner = byId('banner');
  private readonly bannerKicker = byId('banner-kicker');
  private readonly bannerTitle = byId('banner-title');
  private readonly bannerSub = byId('banner-sub');
  private readonly skillPoints = byId('skill-points');
  private readonly skillCount = byId('skill-count');
  private readonly skillDetail = byId('skill-detail');
  private readonly skillNodes = byId('skill-nodes');
  private readonly skillLines = byId<SVGSVGElement>('skill-lines');
  private readonly equippedList = byId('equipped-list');
  private backpack!: BackpackView;
  private shop!: ShopView;
  private readonly statsList = byId('stats-list');
  private readonly attunementList = byId('attunement-list');
  private readonly gearScore = byId('gear-score');
  private readonly autoEquipToggle = byId<HTMLInputElement>('toggle-autoequip');
  private readonly gearBadge = byId('gear-badge');
  private readonly skillsBadge = byId('skills-badge');
  private readonly panelScrim = byId('panel-scrim');
  private readonly deathScreen = byId('panel-death');
  private readonly victoryScreen = byId('panel-victory');
  private readonly victoryTime = byId('victory-time');
  private readonly victoryLevel = byId('victory-level');
  private readonly victoryItems = byId('victory-items');
  private readonly minimapCanvas = byId<HTMLCanvasElement>('minimap');
  private readonly minimapCoords = byId('minimap-coords');
  private readonly minimapZone = byId('minimap-zone');
  private readonly hudZone = byId('hud-zone');
  private readonly hudTime = byId('hud-time');
  private readonly journalMute = byId<HTMLButtonElement>('btn-journal-mute');
  private confirmLayer: HTMLElement | null = null;
  private confirmAction: (() => void) | null = null;
  private spellTooltip: HTMLElement | null = null;
  private panelScrimTimer = 0;
  private readonly spellReady = new Map<SpellId, boolean>();
  private lastHpPercent = -1;
  private lastMpPercent = -1;
  private lastXpPercent = -1;
  private lastCombatFlag: boolean | null = null;
  private lastLowHealth: boolean | null = null;
  private lastLevel = -1;
  private lastHudZone = '';
  /** Outer regions (#20) already announced with a banner this session. */
  private readonly announcedRegions = new Set<string>();
  private zoneShiftTimer = 0;
  private lastBossPhase = '';
  private lastBossHp = '';
  private bossShiftTimer = 0;
  private lastObjective = '';
  private objectivePulseTimer = 0;
  private targetCardShown = false;
  private targetHideTimer = 0;
  private classHideTimer = 0;
  private lastDashCooldown = -1;
  private lastChargeRatio = -1;
  private hudIdleTimer = 0;
  private hudInCombat = false;
  private lastFlightSpeed = -1;
  private lastFlightAltitude = -1;
  private lastFlightState = '';

  constructor(callbacks: UICallbacks) {
    this.callbacks = callbacks;
    for (const byClass of Object.values(HERO_PORTRAITS)) {
      for (const url of Object.values(byClass)) {
        const image = new Image();
        image.decoding = 'async';
        image.src = url;
      }
    }
    this.portraitImage.src = HERO_PORTRAITS.seraphine.mage;
    document.querySelectorAll<HTMLElement>('.sheet.panel').forEach((panel) => {
      panel.classList.remove('hidden');
    });
    this.createConfirmLayer();
    this.buildClassSelect();
    this.sandboxToggle.addEventListener('change', () => {
      this.setSandboxChoice(this.sandboxToggle.checked);
    });
    this.bindTitle();
    this.bindHud();
    this.bindPanels();
    this.bindInventory();
    this.buildConstellation();
    this.bindLoadout();
    this.buildSkillLines();
    this.cacheHotbarRefs();
    this.applyHudPreferences();
  }

  private keyLabels: Partial<Record<string, string>> = {};

  /** #26: the equipped Ultimate (portrait key badge, Loadout tab). */
  setUltimate(id: UltimateId): void {
    const key = this.keyLabels.ultimate ?? 'T';
    const badge = document.getElementById('hud-resonance-key');
    if (badge) {
      badge.textContent = key;
      badge.title = `${SPELLS[id].name} — ${key}`;
    }
    const slot = byId('btn-ultimate');
    slot.title = `${SPELLS[id].name} — ${key}`;
    slot.querySelector('.slot-key')!.textContent = key;
    slot.querySelector('use')?.setAttribute('href', `#${SPELLS[id].glyph}`);
    paintIcon(slot.querySelector('.slot-icon'), id);
    this.markLenders();
    if (this.openPanelName === 'skills') this.renderLoadout();
  }

  /** #25/#57: show the loadout in the 7 skill and 3 buff slots (icon, tooltip, cooldown sweep). */
  setLoadout(loadout: ReadonlyArray<SpellId | null>): void {
    for (const slot of this.spellSlots) {
      if (slot.dataset.slot === undefined) continue;
      const index = Number(slot.dataset.slot);
      const art = loadout[index];
      if ((slot.dataset.spell ?? '') === (art ?? '')) continue;
      slot.classList.toggle('is-empty', !art);
      slot.classList.remove('locked', 'cooling', 'no-mana', 'ready-pulse', 'is-away');
      slot.dataset.need = '';
      const cd = slot.querySelector<HTMLElement>('.slot-cd');
      if (cd) {
        cd.style.background = 'transparent';
        cd.dataset.cd = '';
      }
      if (!art) {
        slot.dataset.spell = '';
        slot.querySelector('.slot-icon use')?.setAttribute('href', '');
        paintIcon(slot.querySelector('.slot-icon'), null);
        const label = slot.querySelector('.slot-name');
        if (label) label.textContent = '';
        slot.title = 'Empty slot';
        slot.setAttribute('aria-label', 'Empty slot');
        continue;
      }
      const meta = SPELLS[art];
      slot.dataset.spell = art;
      slot.querySelector('.slot-icon use')?.setAttribute('href', `#${meta.glyph}`);
      paintIcon(slot.querySelector('.slot-icon'), art);
      const name = slot.querySelector('.slot-name');
      if (name) name.textContent = meta.name;
      const key = this.keyLabels[SLOT_ACTIONS[index]] ?? SLOT_KEYS[index];
      slot.title = `${meta.name} — ${key}`;
      slot.setAttribute('aria-label', `${meta.name}, key ${key}`);
    }
    this.slotCdRatio.clear();
    this.cacheHotbarRefs();
    if (this.pilgrim) this.updateHotbarStates(this.pilgrim);
    this.markLenders();
    if (this.openPanelName === 'skills') this.renderLoadout();
  }

  /** A skill that has become something else for a moment shows another picture (`face`), null its own again. */
  setSkillFace(spell: SpellId, face: string | null): void {
    const slot = this.spellSlotsById.get(spell);
    if (!slot) return;
    paintIcon(slot.querySelector('.slot-icon'), face ?? spell);
    slot.classList.toggle('is-away', face !== null);
  }

  private cacheHotbarRefs(): void {
    this.spellSlotsById.clear();
    this.slotCds.clear();
    for (const slot of this.spellSlots) {
      const id = slot.dataset.spell as SpellId | undefined;
      if (!id) continue;
      this.spellSlotsById.set(id, slot);
      const cd = slot.querySelector<HTMLElement>('.slot-cd');
      if (cd) this.slotCds.set(id, cd);
    }
  }

  private applyHudPreferences(): void {
    let scale = 1;
    let opacity = 1;
    try {
      const storedScale = Number(localStorage.getItem('aurelith.hud.scale'));
      const storedOpacity = Number(localStorage.getItem('aurelith.hud.opacity'));
      if (Number.isFinite(storedScale) && storedScale > 0) scale = storedScale;
      if (Number.isFinite(storedOpacity) && storedOpacity > 0) opacity = storedOpacity;
    } catch {
      /* storage may be unavailable */
    }
    this.setHudScale(scale, false);
    this.setHudOpacity(opacity, false);
  }

  setHudScale(value: number, persist = true): void {
    const scale = Math.max(0.75, Math.min(1.4, Number.isFinite(value) ? value : 1));
    document.documentElement.style.setProperty('--hud-scale', scale.toFixed(3));
    if (persist) {
      try {
        localStorage.setItem('aurelith.hud.scale', String(scale));
      } catch {
        /* noop */
      }
    }
  }

  setHudOpacity(value: number, persist = true): void {
    const opacity = Math.max(0.35, Math.min(1, Number.isFinite(value) ? value : 1));
    document.documentElement.style.setProperty('--hud-opacity', opacity.toFixed(3));
    if (persist) {
      try {
        localStorage.setItem('aurelith.hud.opacity', String(opacity));
      } catch {
        /* noop */
      }
    }
  }

  /** Full-opacity HUD for a moment after keyboard/pointer activity. */
  wakeHud(): void {
    document.body.classList.remove('hud-idle');
    window.clearTimeout(this.hudIdleTimer);
    if (this.hudInCombat) return;
    this.hudIdleTimer = window.setTimeout(() => {
      if (!this.hudInCombat) document.body.classList.add('hud-idle');
    }, 4000);
  }

  private scheduleHudIdle(inCombat: boolean): void {
    this.hudInCombat = inCombat;
    window.clearTimeout(this.hudIdleTimer);
    document.body.classList.toggle('hud-in-combat', inCombat);
    if (inCombat) {
      document.body.classList.remove('hud-idle');
      return;
    }
    this.hudIdleTimer = window.setTimeout(() => {
      if (!this.hudInCombat) document.body.classList.add('hud-idle');
    }, 4000);
  }

  /** #148: who is yours, what they are told to do, and what they are called. */
  private showCompanions(pilgrim: Pilgrim): void {
    const list = byId('companion-list');
    if (pilgrim.companions.length === 0) {
      list.innerHTML = '<p>None yet. Stand still near a cat, dog, fox, horse or wolf and feed it. The market in Emberwick has food.</p>';
      return;
    }
    list.replaceChildren(
      ...pilgrim.companions.map((c, i) => {
        const row = document.createElement('div');
        row.className = 'companion';
        row.dataset.companion = String(i);
        const follows = c.order === 'follow';
        row.innerHTML = `<input type="text" maxlength="16" spellcheck="false" aria-label="Name" data-ui /><span>${c.kind} · ${follows ? 'with you' : 'at home'}</span><button type="button" class="bag-btn" data-order="${follows ? 'home' : 'follow'}" data-ui>${follows ? 'Send home' : 'Call'}</button><button type="button" class="bag-btn" data-order="release" data-ui>Set free</button>`;
        row.querySelector('input')!.value = c.name;
        return row;
      }),
    );
  }

  private showAttire(attire: Attire): void {
    for (const button of byId('attire-list').querySelectorAll<HTMLElement>('[data-attire]')) {
      const on = button.dataset.attire === attire;
      button.classList.toggle('is-primary', on);
      button.setAttribute('aria-pressed', String(on));
    }
    const { pilgrim } = this;
    if (!pilgrim) return;
    const blade = byId<HTMLButtonElement>('btn-named-blade');
    blade.classList.toggle('hidden', pilgrim.namedBlade === null);
    blade.setAttribute('aria-pressed', String(pilgrim.namedBlade === true));
    blade.textContent = pilgrim.namedBlade ? 'Put Borin’s blade away' : 'Carry Borin’s blade';
    byId('attire-dyes').innerHTML = DYES[attire].map(({ id, name, swatch }) => {
      const [a, b] = swatch[pilgrim.heroId];
      const on = pilgrim.dyes[attire] === id;
      return `<button type="button" class="dye${on ? ' is-on' : ''}" data-dye="${id}" aria-pressed="${on}" aria-label="${name}" title="${name}" style="--a:${a};--b:${b}" data-ui></button>`;
    }).join('') + `<span class="dye-name">${DYES[attire].find((d) => d.id === pilgrim.dyes[attire])?.name ?? ''}</span>`;
  }

  /** #295: the suits they own, the helmet, and whether the clothes are worn over it. */
  showHarness(): void {
    const harness = this.pilgrim?.harness;
    if (!harness) return;
    const button = (what: string, on: boolean, label: string): string => `<button type="button" class="bag-btn${on ? ' is-primary' : ''}" data-harness="${what}" aria-pressed="${on}" data-ui>${label}</button>`;
    const list = byId('harness-list');
    const focused = (document.activeElement as HTMLElement | null)?.dataset.harness;
    list.hidden = harness.owned.length === 0;
    list.innerHTML = `<p class="column-label">Armour</p>${harness.owned.map((id) => `<button type="button" class="harness-suit${harness.worn === id ? ' is-on' : ''}" data-harness="${id}" aria-pressed="${harness.worn === id}" title="${SUITS[id].line}" data-ui>${suitPicture(id)}<span>${SUITS[id].name}</span></button>`).join('')}
      ${harness.worn ? `<div class="harness-how">${button('helmet', harness.helmet, 'Helmet')}${button('over', !harness.shown, 'Clothes over it')}</div>` : ''}`;
    if (focused) list.querySelector<HTMLElement>(`[data-harness="${focused}"]`)?.focus({ preventScroll: true });
  }

  setPilgrim(pilgrim: Pilgrim): void {
    this.pilgrim = pilgrim;
    this.selectedHero = pilgrim.heroId;
    this.ownChosen = pilgrim.own !== null;
    if (pilgrim.own) this.own = pilgrim.own;
    this.sandboxChoice = pilgrim.sandbox;
    this.autoEquipToggle.checked = pilgrim.autoEquip;
    this.showAttire(pilgrim.attire);
    this.showHarness();
    this.applyClassIdentity();
  }

  /** #80: the worn weapon changed: portrait, basic attack, hotbar locks and open sheets. */
  refreshBuild(): void {
    if (!this.pilgrim) return;
    this.applyClassIdentity();
    this.setLoadout(this.pilgrim.loadout);
    this.updateHotbarStates(this.pilgrim);
    this.markLenders();
    this.refreshPanels();
  }

  /** #160, #176: with two weapons worn, each skill on the bar carries the picture of the one it comes from. */
  private markLenders(): void {
    const { pilgrim } = this;
    if (!pilgrim) return;
    const ultimate = byId('btn-ultimate');
    for (const slot of [...this.spellSlots, ultimate]) {
      const spell = (slot === ultimate ? pilgrim.ultimate : slot.dataset.spell) as SpellId | '' | undefined;
      const lender = (pilgrim.second && spell && spell !== 'bolt' && spell in SPELLS && pilgrim.wielder(spell)) || '';
      if ((slot.dataset.lender ?? '') === lender) continue;
      slot.dataset.lender = lender;
      slot.querySelector('.slot-lender')?.remove();
      if (lender) slot.insertAdjacentHTML('beforeend', `<i class="slot-lender" title="From the ${FAMILY[lender].name.toLowerCase()}">${weaponIcon(lender)}</i>`);
    }
  }

  private applyClassIdentity(): void {
    if (!this.pilgrim) return;
    const cls = HERO_CLASSES[this.pilgrim.classId];
    const { hero, own } = this.pilgrim;
    this.hudName.textContent = hero.name;
    this.journalHeroName.textContent = hero.name;
    const family = this.pilgrim.family;
    const weapon = FAMILY[family].name;
    this.hudTitle.textContent = weapon;
    byId('hero-card').innerHTML = `<strong></strong><span>${weapon}</span>`;
    // A name of the player's own is text, never markup.
    byId('hero-card').querySelector('strong')!.textContent = hero.name;
    byId('attire-list').classList.toggle('is-own', own !== null);
    byId('btn-change-look').textContent = own ? 'Change look' : this.own ? `Be ${lookName(this.own.look, this.own.name)}` : 'Create your own hero';
    byId('btn-own-off').textContent = `Be ${HEROES[this.pilgrim.heroId].name} again`;
    byId('own-outfits').innerHTML = own ? [null, ...OUTFITS].map((id) => `<button type="button" class="bag-btn${own.look.outfit === id ? ' is-primary' : ''}" data-outfit="${id ?? ''}" aria-pressed="${own.look.outfit === id}" data-ui>${id ? OUTFIT_NAMES[id] : 'No outfit'}</button>`).join('') : '';
    // #151: slots that hold from the start what the page says they hold.
    for (const slot of this.spellSlots) if (slot.dataset.slot !== undefined) paintIcon(slot.querySelector('.slot-icon'), slot.dataset.spell || null);
    this.hudTitle.title = `${hero.name} · ${weapon}`;
    this.journalPath.textContent = `In hand · ${weapon}. ${WEAPON_INFO[family].line}`;
    this.vitalsPanel.classList.toggle('sandbox', this.pilgrim.sandbox);
    this.portraitImage.src = own?.bust ?? HERO_PORTRAITS[this.pilgrim.heroId][this.pilgrim.classId];
    this.portraitImage.alt = `${hero.name} portrait`;
    document.documentElement.style.setProperty('--class-accent', cls.accent);
    document.documentElement.style.setProperty('--class-accent-rgb', cls.accentRgb);
    document.documentElement.style.setProperty('--hero-accent', hero.accent);
    document.documentElement.style.setProperty('--hero-full', `url('${own?.full ?? HERO_FULL[this.pilgrim.heroId][this.pilgrim.classId]}')`);
    const basic = this.spellSlots.find((slot) => slot.dataset.spell === 'bolt');
    if (basic) {
      paintIcon(basic.querySelector('.slot-icon'), family === 'staff' ? 'bolt' : `item-${family}`);
      basic.style.setProperty('--school', cls.accent);
      basic.style.setProperty('--school-soft', `rgba(${cls.accentRgb}, 0.16)`);
      basic.title = `${cls.basicName} — left click or ${this.keyLabels.attack ?? 'V'}`;
      basic.setAttribute('aria-label', `${cls.basicName}, basic attack`);
      const name = basic.querySelector('.slot-name');
      if (name) name.textContent = cls.basicName;
      const use = basic.querySelector('.slot-icon use');
      use?.setAttribute('href', `#${cls.basicGlyph}`);
    }
    this.btnDash.style.setProperty('--school', cls.accent);
    this.btnDash.style.setProperty('--school-soft', `rgba(${cls.accentRgb}, 0.16)`);
  }

  showClassSelect(): void {
    window.clearTimeout(this.classHideTimer);
    this.hideConfirm();
    this.closePanels(false);
    if (this.pilgrim) this.selectedHero = this.pilgrim.heroId;
    this.setSandboxChoice(this.pilgrim ? this.pilgrim.sandbox : this.sandboxChoice);
    this.updateHeroChoice();
    this.classScreen.classList.remove('hidden');
    void this.classScreen.offsetWidth;
    this.classScreen.classList.add('is-visible');
    document.body.classList.add('class-select-open');
    this.openWeaponStage();
    window.setTimeout(() => {
      this.classGrid.querySelector<HTMLButtonElement>(`[data-weapon="${this.chosenWeapon}"]`)?.focus({ preventScroll: true });
    }, 80);
  }

  hideClassSelect(immediate = false): void {
    this.classScreen.classList.remove('is-visible');
    document.body.classList.remove('class-select-open');
    window.clearTimeout(this.classHideTimer);
    if (immediate) {
      this.closeWeaponStage();
      this.classScreen.classList.add('hidden');
      return;
    }
    this.classHideTimer = window.setTimeout(() => {
      if (!document.body.classList.contains('class-select-open')) {
        this.closeWeaponStage();
        this.classScreen.classList.add('hidden');
      }
    }, 380);
  }

  /** #85: the start screen offers weapons. */
  private buildClassSelect(): void {
    this.classGrid.innerHTML = WEAPON_FAMILIES.map((family) => {
      const cls = HERO_CLASSES[FAMILY[family].kit];
      const info = WEAPON_INFO[family];
      return `<button class="weapon-card" type="button" data-weapon="${family}" aria-pressed="false" style="--class-accent:${cls.accent};--class-accent-rgb:${cls.accentRgb}">
        <span class="weapon-emblem">${weaponIcon(family)}</span>
        <span class="weapon-name">${FAMILY[family].name}</span>
        ${difficultyMark(info.difficulty)}
      </button>`;
    }).join('');
    const pick = (event: Event): WeaponFamily | null => ((event.target as HTMLElement).closest<HTMLElement>('.weapon-card')?.dataset.weapon as WeaponFamily | undefined) ?? null;
    const choose = (event: Event): void => {
      const family = pick(event);
      if (family) this.chooseWeapon(family);
    };
    // A click or the keyboard's focus brings it on stage; Begin, or a double click, takes it.
    this.classGrid.addEventListener('click', choose);
    this.classGrid.addEventListener('focusin', choose);
    this.classGrid.addEventListener('dblclick', (event) => {
      if (pick(event)) this.beginWithWeapon();
    });
    byId('class-begin').addEventListener('click', () => this.beginWithWeapon());
    this.buildHeroChoice();
    this.classBack.addEventListener('click', () => {
      this.hideClassSelect();
    });
  }

  private chosenWeapon: WeaponFamily = 'katana';
  private weaponStage: WeaponStage | null = null;

  private beginWithWeapon(): void {
    this.sandboxChoice = this.sandboxToggle.checked;
    this.hideClassSelect();
    this.callbacks.onWeaponChosen(this.chosenWeapon, this.selectedHero, this.sandboxChoice, this.ownChosen ? this.own : null);
  }

  /** #152: the weapon on the stage, and what it does beside it. */
  private chooseWeapon(family: WeaponFamily): void {
    this.chosenWeapon = family;
    for (const card of this.classGrid.querySelectorAll<HTMLElement>('.weapon-card')) card.setAttribute('aria-pressed', String(card.dataset.weapon === family));
    const info = WEAPON_INFO[family];
    const story = byId('weapon-story');
    if (story.dataset.weapon !== family) {
      story.dataset.weapon = family;
      story.innerHTML = `<h3>${FAMILY[family].name}</h3>${difficultyMark(info.difficulty)}<p>${info.line}</p>
        <ul>${info.opens.map((art) => `<li>${pictured(art, SPELLS[art].glyph)}<span><b>${SPELLS[art].name}</b><small>${SPELLS[art].description.split('. ')[0].replace(/\.$/, '')}.</small></span></li>`).join('')}</ul>`;
    }
    byId('class-select').style.setProperty('--weapon-light', `#${WEAPON_LIGHT[family].toString(16).padStart(6, '0')}`);
    void this.weaponStage?.show(family);
  }

  private openWeaponStage(): void {
    const host = byId('weapon-stage');
    if (!this.weaponStage) {
      const canvas = document.createElement('canvas');
      host.replaceChildren(canvas);
      try {
        this.weaponStage = new WeaponStage(canvas, import.meta.env.BASE_URL ?? '/', (missing) => {
          host.classList.toggle('is-missing', missing);
          host.querySelector('.picture')?.remove();
          if (missing) host.insertAdjacentHTML('beforeend', weaponIcon(this.chosenWeapon));
        });
      } catch {
        // No second WebGL context to be had: the picture stands in.
        host.innerHTML = weaponIcon(this.chosenWeapon);
      }
    }
    this.weaponStage?.start();
    this.chooseWeapon(this.chosenWeapon);
  }

  private closeWeaponStage(): void {
    this.weaponStage?.dispose();
    this.weaponStage = null;
  }

  private buildHeroChoice(): void {
    this.heroChoice.innerHTML = HERO_ORDER.map((id) => {
      const hero = HEROES[id];
      return `<button class="hero-option" type="button" data-hero="${id}" aria-pressed="false" style="--hero-accent:${hero.accent};--hero-accent-rgb:${hero.accentRgb}">
        <span class="hero-portrait" style="background-image:url('${HERO_PORTRAITS[id].mage}')"></span>
        <span class="hero-copy"><strong>${hero.name}</strong><small>${hero.tagline}</small></span>
      </button>`;
    }).join('') + `<button class="hero-option" type="button" data-own aria-pressed="false" style="--hero-accent:#e6d3a0;--hero-accent-rgb:230, 211, 160">
        <span class="hero-portrait"></span>
        <span class="hero-copy"><strong></strong><small></small></span>
      </button>`;
    for (const button of this.heroChoice.querySelectorAll<HTMLButtonElement>('.hero-option')) {
      button.addEventListener('click', () => {
        const id = button.dataset.hero as HeroId | undefined;
        if (id) this.selectHero(id);
        // The first click brings your hero back, the next opens the creator.
        else if (this.own && !this.ownChosen) this.selectHero(this.own.look.gender === 'male' ? 'elian' : 'seraphine', true);
        else this.openCreator();
      });
    }
    this.updateHeroChoice();
  }

  /** #155: the hero the player made last, and whether it is the one chosen. */
  private own: OwnHero | null = loadOwn();
  private ownChosen = false;
  readonly creator = new Creator(() => this.callbacks.heroAssets());

  /** The hero made last, worn or not. */
  get ownHero(): OwnHero | null {
    return this.own;
  }

  /** The creator, over the weapon choice or a paused journey. */
  openCreator(): void {
    const playing = document.body.classList.contains('in-game');
    this.creator.open((playing && this.pilgrim?.own) || this.own, (own) => {
      this.own = own;
      keepOwn(own);
      this.selectHero(own.look.gender === 'male' ? 'elian' : 'seraphine', true);
      if (playing) this.callbacks.onOwnHero(own);
    });
  }

  private selectHero(hero: HeroId, own = false): void {
    this.selectedHero = hero;
    this.ownChosen = own;
    this.updateHeroChoice();
  }

  private updateHeroChoice(): void {
    for (const button of this.heroChoice.querySelectorAll<HTMLButtonElement>('.hero-option')) {
      const mine = button.dataset.own !== undefined;
      const active = mine ? this.ownChosen : !this.ownChosen && button.dataset.hero === this.selectedHero;
      if (mine) {
        button.querySelector('strong')!.textContent = this.own ? lookName(this.own.look, this.own.name) : 'Your own';
        button.querySelector('small')!.textContent = this.own ? (this.ownChosen ? 'Click to change' : 'Your hero') : 'Create a hero';
        button.querySelector<HTMLElement>('.hero-portrait')!.style.backgroundImage = this.own?.bust ? `url('${this.own.bust}')` : '';
      }
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  }

  private setSandboxChoice(value: boolean): void {
    this.sandboxToggle.checked = value;
    this.sandboxLabel?.classList.toggle('is-on', value);
  }

  attachMinimap(locations: MapLocations): void {
    this.minimap = new Minimap(this.minimapCanvas, locations, this.mapBook);
    this.mapBook.warm();
    this.registerOverlay({ isOpen: () => this.worldMap.isOpen, close: () => this.worldMap.close() });
    byId('btn-map').addEventListener('click', (event) => {
      (event.currentTarget as HTMLElement).blur();
      this.callbacks.onMapRequest();
    });
  }

  /** #137: the world's trees are known: the maps can be painted. */
  setMapTrees(trees: readonly WorldTree[]): void {
    this.mapBook.setTrees(trees);
  }

  /** #274: the kingdom stands: its land is surveyed for the maps, so that whoever arrives finds the small map drawn. */
  surveyKingdom(): void {
    void this.mapBook.ahead();
  }

  /** #137: open the world map over a paused game, or close it. */
  toggleMap(): void {
    if (this.worldMap.isOpen) {
      this.worldMap.close();
      return;
    }
    if (this.isConfirmOpen()) return;
    this.closePanels();
    this.hideSpellTooltip();
    this.picker.close();
    this.emotes.close();
    this.hideTutorial();
    this.worldMap.open(this.mapSnapshot);
  }

  hideBoot(): void {
    document.body.classList.remove('is-loading');
    document.body.classList.add('is-ready');
    this.bootScreen.classList.add('is-gone');
  }

  showTitle(hasSave: boolean, save: SaveData | null = null, completed = save?.bossDefeated ?? false): void {
    this.picker.close();
    this.emotes.close();
    this.hasSave = hasSave;
    this.selectedHero = save?.heroId === 'elian' ? 'elian' : 'seraphine';
    const savedOwn = sanitizeOwn(save?.own);
    this.ownChosen = savedOwn !== null;
    if (savedOwn) this.own = savedOwn;
    this.sandboxChoice = Boolean(save?.sandbox);
    this.hideConfirm();
    this.hideClassSelect(true);
    this.clearTargetUI();
    this.hideSpellTooltip();
    window.clearTimeout(this.bannerTimer);
    this.banner.classList.remove('is-visible');
    this.banner.classList.add('hidden');
    document.body.classList.remove('in-game', 'is-dead', 'is-victorious');
    document.body.classList.add('title-mode');
    this.titleScreen.classList.remove('is-hidden');
    this.btnBegin.classList.toggle('hidden', hasSave);
    this.btnContinue.classList.toggle('hidden', !hasSave);
    this.btnNew.classList.toggle('hidden', !hasSave);
    if (completed) {
      this.btnContinue.querySelector('.btn-label')!.textContent = 'Walk the Fields Again';
    } else {
      this.btnContinue.querySelector('.btn-label')!.textContent = 'Continue the Pilgrimage';
    }
    if (hasSave && save) {
      const shrines = save.shrinesLit ?? { verdant: false, tide: false, sun: false };
      const lit = (Object.keys(shrines) as ShrineId[]).filter((id) => shrines[id]).length;
      const minutes = Math.max(1, Math.round((save.playTime ?? 0) / 60));
      const held = save.equipped?.weapon?.family ?? (save.version < 10 ? undefined : 'runehands');
      const weaponName = FAMILY[held ?? (save.classId === 'warrior' ? 'longsword' : save.classId === 'ranger' ? 'bow' : 'staff')].name;
      const heroName = savedOwn ? lookName(savedOwn.look, savedOwn.name) : HEROES[save.heroId === 'elian' ? 'elian' : 'seraphine'].name;
      const prefix = save.sandbox ? 'Sandbox · ' : '';
      this.titleSaveNote.textContent = save.bossDefeated
        ? `${prefix}${heroName} · ${weaponName} · Level ${save.level ?? 1} · The dawn remembers`
        : `${prefix}${heroName} · ${weaponName} · Level ${save.level ?? 1} · ${lit} of 3 Halo Stones · ${minutes} min`;
      this.titleSaveNote.classList.remove('hidden');
    } else {
      this.titleSaveNote.classList.add('hidden');
    }
    this.closePanels(false);
    this.deathScreen.classList.add('hidden');
    this.victoryScreen.classList.add('hidden');
    this.hideBoss();
    document.body.classList.remove('low-health');
    this.hideTutorial();
    this.setInteraction(null);
    this.hideLoot();
  }

  enterGame(): void {
    this.hideClassSelect(true);
    document.body.classList.remove('title-mode', 'is-dead', 'is-victorious', 'low-health');
    document.body.classList.add('in-game');
    this.titleScreen.classList.add('is-hidden');
    this.hud.classList.add('is-visible');
    this.deathScreen.classList.add('hidden');
    this.victoryScreen.classList.add('hidden');
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    this.toastStack.replaceChildren();
    this.newItemCount = 0;
    window.clearTimeout(this.bannerTimer);
    this.banner.classList.remove('is-visible');
    this.banner.classList.add('hidden');
    this.setInteraction(null);
    this.hideTutorial();
    this.hideLoot();
    this.hideBoss();
    this.updateBadges();
    this.hideSpellTooltip();
    this.clearTargetUI();
    this.setFlight(null);
    this.effects.show([]);
  }

  setMuted(muted: boolean): void {
    document.body.classList.toggle('is-muted', muted);
    this.journalMute.textContent = muted ? 'Sound: Off' : 'Sound: On';
    this.btnTitleSound.setAttribute('aria-pressed', String(muted));
    this.btnTitleSound.title = muted ? 'Unmute sound' : 'Mute sound';
  }

  onReady(): void {
    this.hideBoot();
  }

  /** Extra modal layers (the settings sheet, #9) that pause play and take Esc. */
  private readonly overlays: Array<{ isOpen: () => boolean; close: () => void }> = [];
  private damageNumberMode: 'off' | 'on' | 'merged' = 'merged';

  registerOverlay(overlay: { isOpen: () => boolean; close: () => void }): void {
    this.overlays.push(overlay);
  }

  /** Settings → Damage numbers (#9). */
  setDamageNumberMode(mode: 'off' | 'on' | 'merged'): void {
    this.damageNumberMode = mode;
  }

  private hudParts: Readonly<Record<HudPart, number>> | null = null;

  /** The HUD editor (#151): each part's own size, multiplied with the HUD scale. */
  setHudParts(sizes: Readonly<Record<HudPart, number>>): void {
    if (!this.hudParts) {
      // The bar's width changes with the window and the weapon.
      const fit = (): void => this.setHudParts(this.hudParts!);
      window.addEventListener('resize', fit);
      new ResizeObserver(fit).observe(this.hotbar);
    }
    this.hudParts = sizes;
    const style = document.documentElement.style;
    for (const part of HUD_PARTS) style.setProperty(`--${part}-size`, Math.min(sizes[part], this.hudPartLimit(part)).toFixed(3));
  }

  /** The largest a part can get: the skill bar never grows past the screen's sides. */
  hudPartLimit(part: HudPart): number {
    const width = part === 'bar' ? this.hotbar.offsetWidth : 0;
    if (width === 0) return HUD_PART_RANGE.max;
    const whole = Number(getComputedStyle(document.documentElement).getPropertyValue('--hud-scale')) || 1;
    return Math.min(HUD_PART_RANGE.max, (window.innerWidth - 24) / width / whole);
  }

  private readonly hotbar = document.querySelector<HTMLElement>('.hotbar-wrap')!;

  /** Rebinding (#9): refresh every hotbar key chip and tooltip. */
  setKeyLabels(spells: Partial<Record<string, string>>): void {
    this.keyLabels = { ...spells };
    document.querySelectorAll<HTMLButtonElement>('.spell-slot[data-spell]').forEach((slot) => {
      // #25: an art slot shows its slot action's key, whatever art it holds.
      const slotIndex = slot.dataset.slot !== undefined ? Number(slot.dataset.slot) : -1;
      // #69: the basic slot shows the attack key.
      const spell = slot.dataset.spell === 'bolt' ? 'attack' : (slot.dataset.spell ?? '');
      const label = spells[slotIndex >= 0 ? SLOT_ACTIONS[slotIndex] : spell];
      if (!label) return;
      const chip = slot.querySelector('.slot-key');
      if (chip) chip.textContent = label;
      const name = slot.querySelector('.slot-name')?.textContent?.trim();
      if (name) slot.title = `${name} — ${label}`;
    });
    if (spells.interact) {
      const chip = document.querySelector('#interaction-prompt kbd');
      if (chip) chip.textContent = spells.interact;
    }
    if (spells.jump) this.btnJump.title = `Jump — ${spells.jump}`;
    if (spells.inventory) {
      this.backpack.setKeyLabel(spells.inventory);
      byId('btn-gear').title = `Backpack — ${spells.inventory}${spells.gear ? ` · ${spells.gear}` : ''}`;
    }
    if (spells.dash) this.btnDash.title = `Dash — ${spells.dash}`;
    if (spells.map) {
      this.worldMap.setKeyLabel(spells.map);
      const button = byId('btn-map');
      button.title = `${STRINGS.map.open} — ${spells.map}`;
      button.querySelector('kbd')!.textContent = spells.map;
      for (const row of document.querySelectorAll('.map-key')) row.textContent = spells.map;
    }
  }

  hasOpenPanel(): boolean {
    return (
      this.overlays.some((overlay) => overlay.isOpen()) ||
      this.openPanelName !== null ||
      this.classScreen.classList.contains('is-visible') ||
      this.confirmLayer?.classList.contains('is-visible') === true
    );
  }

  isConfirmOpen(): boolean {
    return this.confirmLayer?.classList.contains('is-visible') === true;
  }

  activateTitlePrimary(): void {
    if (this.titleScreen.classList.contains('is-hidden')) return;
    (this.hasSave ? this.btnContinue : this.btnBegin).click();
  }

  handleEscape(): boolean {
    const overlay = this.overlays.find((entry) => entry.isOpen());
    if (overlay) {
      overlay.close();
      return true;
    }
    if (this.classScreen.classList.contains('is-visible')) {
      this.classBack.click();
      return true;
    }
    if (this.confirmLayer?.classList.contains('is-visible')) {
      this.hideConfirm();
      return true;
    }
    if (this.openPanelName) {
      this.closePanels();
      return true;
    }
    return false;
  }

  private createConfirmLayer(): void {
    const layer = document.createElement('div');
    layer.id = 'confirm-layer';
    layer.className = 'screen-layer confirm-layer';
    layer.innerHTML = `
      <div class="confirm-veil"></div>
      <div class="confirm-card" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
        <span class="confirm-sigil">✦</span>
        <p class="eyebrow">A CROSSROAD</p>
        <h2 id="confirm-title">Begin anew?</h2>
        <p class="confirm-copy">The road you have walked will fade from memory. Your relics, starlight and lit Halo Stones will be lost.</p>
        <div class="confirm-actions">
          <button class="btn btn-quiet" data-confirm-cancel type="button">Remain</button>
          <button class="btn btn-primary" data-confirm-yes type="button"><span class="btn-label">Begin Anew</span></button>
        </div>
      </div>`;
    document.body.appendChild(layer);
    this.confirmLayer = layer;
    layer.querySelector('[data-confirm-cancel]')?.addEventListener('click', () => this.hideConfirm());
    layer.querySelector('[data-confirm-yes]')?.addEventListener('click', () => {
      const action = this.confirmAction;
      this.confirmAction = null;
      this.hideConfirm();
      action?.();
    });
    layer.addEventListener('click', (event) => {
      if (event.target === layer) this.hideConfirm();
    });
  }

  private askConfirm(onConfirm: () => void): void {
    if (!this.confirmLayer) return;
    this.confirmAction = onConfirm;
    this.confirmLayer.classList.add('is-visible');
  }

  private hideConfirm(): void {
    this.confirmLayer?.classList.remove('is-visible');
    this.confirmAction = null;
  }

  private createSpellTooltip(): void {
    const tooltip = document.createElement('div');
    tooltip.className = 'spell-tooltip';
    tooltip.setAttribute('aria-hidden', 'true');
    document.body.appendChild(tooltip);
    this.spellTooltip = tooltip;
  }

  private showSpellTooltip(button: HTMLButtonElement): void {
    if (!this.spellTooltip || !this.pilgrim || this.picker.isOpen()) return;
    if (button === this.btnDash || button === this.btnJump) {
      this.showMoveTooltip(button);
      return;
    }
    const ultimate = button.id === 'btn-ultimate';
    const spell = ultimate ? this.pilgrim.ultimate : (button.dataset.spell as SpellId);
    const cls = this.pilgrim.heroClass;
    const meta = spell === 'bolt'
      ? {
          name: cls.basicName,
          cost: 0,
          cooldown: cls.basicCooldown,
          school: FAMILY[this.pilgrim.family].name,
          description: cls.basicDescription,
          glyph: cls.basicGlyph,
          requiresSkill: undefined,
        }
      : SPELLS[spell];
    if (!meta) return;
    const unlocked = this.pilgrim.abilityUnlocked(spell);
    const cooldown = this.pilgrim.cooldowns[spell];
    const stateText = ultimate
      ? button.classList.contains('is-full') ? 'Ready.' : 'Strike, dodge and parry to fill it.'
      : !unlocked
      ? meta.requiresSkill
        ? 'Kindle this star in the Constellation.'
        : 'Not yet attuned.'
      : cooldown > 0.05 && this.pilgrim.resting(spell)
        ? `Recovering · ${cooldown.toFixed(1)}s`
        : meta.cost > 0 && this.pilgrim.mana < meta.cost
          ? 'Not enough Focus.'
          : 'Ready.';
    // What it takes with the gear worn now.
    const wait = (spell === 'bolt' ? this.pilgrim.basicCooldown : meta.cooldown) * (1 - this.pilgrim.stats.cooldownReduction);
    const full = ultimate ? 'Needs full Resonance' : wait > 0 ? `Cooldown ${Number(wait.toFixed(wait < 10 ? 1 : 0))} s${CHARGES[spell] ? ` a stack · ${CHARGES[spell].stacks} stacks` : ''}` : 'No cooldown';
    this.spellTooltip.innerHTML = `
      <p class="tt-school">${meta.school.toUpperCase()} · ${meta.cost > 0 ? `${meta.cost} FOCUS` : 'NO COST'}</p>
      <h4>${meta.name}</h4>
      <p class="tt-cooldown">${full}</p>
      <p class="tt-description">${meta.description}</p>
      <div class="tt-foot"><span>${ultimate ? 'ULTIMATE' : unlocked ? 'ATTUNED' : 'DORMANT'}</span><span>${stateText}</span></div>`;
    this.placeSpellTooltip(button, !unlocked && !ultimate);
  }

  /** Dash and Jump are no skills, but they answer a hover like one. */
  private showMoveTooltip(button: HTMLButtonElement): void {
    if (!this.spellTooltip) return;
    const flying = document.body.classList.contains('flying');
    const text = STRINGS.moves[button === this.btnJump ? 'jump' : flying ? 'boost' : 'dash'];
    this.spellTooltip.innerHTML = `
      <p class="tt-school">MOVEMENT · NO COST</p>
      <h4>${text.name}</h4>
      <p class="tt-cooldown">${text.pace}</p>
      <p class="tt-description">${text.description}</p>
      <div class="tt-foot"><span>ALWAYS YOURS</span><span>${button.classList.contains('cooling') ? 'Recovering.' : 'Ready.'}</span></div>`;
    this.placeSpellTooltip(button, false);
  }

  private placeSpellTooltip(button: HTMLButtonElement, locked: boolean): void {
    if (!this.spellTooltip) return;
    const rect = button.getBoundingClientRect();
    const halfWidth = 142;
    const center = Math.min(
      window.innerWidth - halfWidth,
      Math.max(halfWidth, rect.left + rect.width / 2),
    );
    this.spellTooltip.style.left = `${center}px`;
    this.spellTooltip.style.top = `${rect.top - 14}px`;
    this.spellTooltip.classList.toggle('is-locked', locked);
    this.spellTooltip.classList.add('is-visible');
  }

  private hideSpellTooltip(): void {
    this.spellTooltip?.classList.remove('is-visible');
  }

  private bindTitle(): void {
    this.btnBegin.addEventListener('click', () => this.showClassSelect());
    this.btnNew.addEventListener('click', () => {
      if (this.hasSave) this.askConfirm(() => this.showClassSelect());
      else this.showClassSelect();
    });
    this.btnContinue.addEventListener('click', () => this.callbacks.onContinue());
    this.btnTraining.addEventListener('click', () => this.callbacks.onTraining(this.selectedHero, this.ownChosen ? this.own : null));
    this.btnTitleSound.addEventListener('click', () => this.callbacks.onToggleMute());
  }

  /** #176: click a key to swap its skill. */
  private readonly picker = new SkillPicker({
    pilgrim: () => this.pilgrim,
    keyOf: (slot) => (slot === 'ultimate' ? this.keyLabels.ultimate ?? 'T' : this.keyLabels[SLOT_ACTIONS[slot]] ?? SLOT_KEYS[slot]),
    choose: (slot, art) => {
      // A fight may have begun since it opened.
      if (!this.callbacks.canSwapSkills()) return;
      if (slot === 'ultimate') this.callbacks.onUltimate(art as UltimateId);
      else this.callbacks.onLoadout(slot, art);
    },
  });

  /** #207: gestures and moods. */
  readonly emotes = new EmoteWheel({
    gesture: (gesture) => this.callbacks.onGesture(gesture),
    feel: (feeling) => this.callbacks.onFeeling(feeling),
  });

  get pickerOpen(): boolean {
    return this.picker.isOpen();
  }

  closePicker(): void {
    this.picker.close();
  }

  openPicker(slot: PickSlot, anchor: HTMLElement): void {
    this.hideSpellTooltip();
    this.picker.toggle(slot, anchor);
  }

  /** A right click on a key of the bar swaps its skill; a left click casts it, always. */
  private pickFor(event: MouseEvent, slot: PickSlot, button: HTMLElement): void {
    event.preventDefault();
    // A key in focus would take the next Space for a click.
    button.blur();
    if (this.callbacks.canSwapSkills()) this.openPicker(slot, button);
  }

  private bindHud(): void {
    this.createSpellTooltip();
    document.querySelectorAll<HTMLButtonElement>('.spell-slot[data-spell]').forEach((button) => {
      button.addEventListener('click', () => {
        this.hideSpellTooltip();
        const spell = button.dataset.spell as SpellId | undefined;
        if (!spell) return;
        this.callbacks.onSpell(spell);
      });
      if (button.dataset.slot !== undefined) button.addEventListener('contextmenu', (event) => this.pickFor(event, Number(button.dataset.slot), button));
      button.addEventListener('mouseenter', () => this.showSpellTooltip(button));
      button.addEventListener('focus', () => this.showSpellTooltip(button));
      button.addEventListener('mouseleave', () => this.hideSpellTooltip());
      button.addEventListener('blur', () => this.hideSpellTooltip());
    });

    paintIcon(this.btnDash.querySelector('.slot-icon'), 'step');
    byId('btn-ultimate').addEventListener('click', () => {
      this.hideSpellTooltip();
      this.callbacks.onUltimatePress();
    });
    const ultimate = byId<HTMLButtonElement>('btn-ultimate');
    for (const button of [ultimate, this.btnDash, this.btnJump]) {
      for (const on of ['mouseenter', 'focus']) button.addEventListener(on, () => this.showSpellTooltip(button));
      for (const off of ['mouseleave', 'blur']) button.addEventListener(off, () => this.hideSpellTooltip());
    }
    byId('btn-ultimate').addEventListener('contextmenu', (event) => this.pickFor(event, 'ultimate', byId('btn-ultimate')));
    this.btnDash.addEventListener('click', () => {
      this.hideSpellTooltip();
      this.callbacks.onDash();
    });

    this.btnJump.addEventListener('click', () => {
      this.hideSpellTooltip();
      this.callbacks.onJump();
    });

    byId('btn-gear').addEventListener('click', () => this.togglePanel('gear'));
    byId('btn-skills').addEventListener('click', () => this.togglePanel('skills'));
    byId('btn-journal').addEventListener('click', () => this.togglePanel('journal'));
    byId('btn-sound').addEventListener('click', () => this.callbacks.onToggleMute());

    byId('btn-loot-equip').addEventListener('click', () => {
      if (this.lootItemId) this.callbacks.onEquipItem(this.lootItemId);
      this.hideLoot();
    });
    byId('btn-loot-dismiss').addEventListener('click', () => this.hideLoot());

    byId('btn-respawn').addEventListener('click', () => this.callbacks.onRespawn());
    byId('btn-victory-continue').addEventListener('click', () => this.callbacks.onVictoryContinue());
    byId('btn-victory-new').addEventListener('click', () => this.askConfirm(() => this.showClassSelect()));

    document.querySelectorAll<HTMLButtonElement>('[data-close]').forEach((button) => {
      button.addEventListener('click', () => this.closePanels());
    });
    this.panelScrim.addEventListener('click', () => this.closePanels());

    this.registerOverlay({ isOpen: () => this.creator.isOpen, close: () => this.creator.close() });
    byId('btn-change-look').addEventListener('click', () => {
      if (this.own && !this.pilgrim?.own) this.callbacks.onOwnHero(this.own);
      else this.openCreator();
    });
    byId('btn-own-off').addEventListener('click', () => this.callbacks.onOwnHero(null));
    byId('own-outfits').addEventListener('click', (event) => {
      const id = (event.target as HTMLElement).closest<HTMLElement>('[data-outfit]')?.dataset.outfit;
      if (id !== undefined) this.callbacks.onOutfit((id || null) as OutfitId | null);
    });
    byId('btn-named-blade').addEventListener('click', () => this.callbacks.onNamedBlade(this.pilgrim?.namedBlade !== true));
    byId('attire-list').addEventListener('click', (event) => {
      const at = event.target as HTMLElement;
      const dye = at.closest<HTMLElement>('[data-dye]')?.dataset.dye;
      const attire = (at.closest<HTMLElement>('[data-attire]')?.dataset.attire as Attire | undefined) ?? (dye ? this.pilgrim?.attire : undefined);
      if (!attire) return;
      this.callbacks.onAttire(attire, dye);
      this.showAttire(attire);
    });
    byId('harness-list').addEventListener('click', (event) => {
      const what = (event.target as HTMLElement).closest<HTMLElement>('[data-harness]')?.dataset.harness;
      const harness = this.pilgrim?.harness;
      if (!what || !harness) return;
      if (what === 'helmet') harness.helmet = !harness.helmet;
      else if (what === 'over') harness.shown = !harness.shown;
      else if (isSuit(what)) putOn(harness, harness.worn === what ? null : what);
      this.showHarness();
      this.callbacks.onHarness();
    });
    const companions = byId('companion-list');
    const which = (target: EventTarget | null): number => Number((target as HTMLElement | null)?.closest<HTMLElement>('[data-companion]')?.dataset.companion ?? -1);
    companions.addEventListener('click', (event) => {
      const order = (event.target as HTMLElement).closest<HTMLElement>('[data-order]')?.dataset.order as 'follow' | 'home' | 'release' | undefined;
      if (order && which(event.target) >= 0) this.callbacks.onCompanion(order, which(event.target));
    });
    companions.addEventListener('change', (event) => {
      if (event.target instanceof HTMLInputElement && which(event.target) >= 0) this.callbacks.onCompanion('rename', which(event.target), event.target.value);
    });
    this.autoEquipToggle.addEventListener('change', () => {
      if (!this.pilgrim) return;
      this.callbacks.onAutoEquipChanged(this.autoEquipToggle.checked);
    });

    byId('btn-journal-title').addEventListener('click', () => {
      this.closePanels();
      this.callbacks.onReturnToTitle();
    });
    byId('btn-new-run').addEventListener('click', () => {
      this.askConfirm(() => this.showClassSelect());
    });
    this.journalMute.addEventListener('click', () => this.callbacks.onToggleMute());
  }

  private bindPanels(): void {
    // Panel buttons are bound in bindHud; this keeps panel scrim logic in one place.
  }

  private bindInventory(): void {
    this.backpack = new BackpackView(
      byId('inventory-grid'),
      byId('bag-keepsakes'),
      byId('bag-detail'),
      byId('inventory-count'),
      this.equippedList,
      byId('bag-pence'),
      byId('btn-bag-sort'),
      {
        onEquip: (uid) => this.callbacks.onEquipItem(uid),
        onUse: (uid) => this.callbacks.onUseItem(uid),
        onDiscard: (uid) => this.callbacks.onDiscardItem(uid),
        onSort: () => this.callbacks.onSortBag(),
      },
    );
    this.shop = new ShopView(byId('shop-body'), byId('shop-purse'), byId('shop-foot'), (wish) => this.callbacks.onShop(wish));
  }

  /** #284: a shop of Caldrath's, or Lastlight's market (null). */
  openShop(store: StoreId | null): void {
    this.shop.enter(store);
    this.openPanel('shop');
  }

  private renderShop(): void {
    if (this.pilgrim) this.shop.render(this.pilgrim, this.callbacks.shopGift());
  }

  /** #58: the backpack grid (debug/check surface). */
  get bag(): BackpackView {
    return this.backpack;
  }

  private buildSkillLines(): void {
    const svgNS = 'http://www.w3.org/2000/svg';
    this.skillLines.innerHTML = '';
    const defs = document.createElementNS(svgNS, 'defs');
    defs.innerHTML = `
      <filter id="lineGlow" x="-40%" y="-40%" width="180%" height="180%">
        <feGaussianBlur stdDeviation="4" result="blur"/>
        <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
      </filter>`;
    this.skillLines.appendChild(defs);

    for (const [from, to] of SKILL_LINKS) {
      const fromNode = from === 'root' ? ROOT_POS : SKILL_NODES.find((node) => node.id === from);
      const toNode = SKILL_NODES.find((node) => node.id === to);
      if (!fromNode || !toNode) continue;
      const line = document.createElementNS(svgNS, 'line');
      line.setAttribute('x1', String(fromNode.x));
      line.setAttribute('y1', String(fromNode.y));
      line.setAttribute('x2', String(toNode.x));
      line.setAttribute('y2', String(toNode.y));
      line.setAttribute('class', 'constellation-line');
      line.dataset.from = from;
      line.dataset.to = to;
      this.skillLines.appendChild(line);
    }
  }

  private buildConstellation(): void {
    this.skillNodes.innerHTML = '';
    const root = document.createElement('div');
    root.className = 'skill-root';
    root.style.left = `${(ROOT_POS.x / 1000) * 100}%`;
    root.style.top = `${(ROOT_POS.y / 620) * 100}%`;
    root.innerHTML = `
      <span class="root-halo"></span>
      <span class="root-glyph">✦</span>
      <span class="root-label">DAWNSWORN</span>`;
    this.skillNodes.appendChild(root);

    for (const node of SKILL_NODES) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'skill-node';
      // A star that only makes you stronger has no picture: it stays a line drawing in a round frame.
      button.classList.toggle('is-art', hasPicture(NODE_ART[node.id] ?? node.id));
      button.dataset.skill = node.id;
      button.style.left = `${(node.x / 1000) * 100}%`;
      button.style.top = `${(node.y / 620) * 100}%`;
      button.innerHTML = `
        <span class="node-halo"></span>
        <span class="node-ring">
          ${pictured(NODE_ART[node.id] ?? node.id, node.glyph)}
        </span>
        <span class="node-copy">
          <span class="node-name">${escapeHtml(node.name)}</span>
          <span class="node-cost">${node.cost} ✦</span>
        </span>`;
      button.setAttribute('aria-label', `${node.name}: ${node.description}`);
      button.addEventListener('click', () => {
        if (!this.pilgrim) return;
        this.selectedSkill = node.id;
        this.renderSkillInspector();
        this.refreshSkillNodeStates();
      });
      this.skillNodes.appendChild(button);
    }
    this.skillDetail.addEventListener('click', (event) => {
      const target = event.target as HTMLElement;
      const unlock = target.closest<HTMLButtonElement>('[data-unlock-skill]');
      if (!unlock?.dataset.unlockSkill || !this.pilgrim) return;
      this.callbacks.onUnlockSkill(unlock.dataset.unlockSkill as SkillId);
    });
  }

  openPanel(panel: PanelName): void {
    this.picker.close();
    this.emotes.close();
    if (!this.pilgrim) return;
    this.worldMap.close();
    this.hideSpellTooltip();
    if (this.openPanelName === panel) {
      this.closePanels();
      return;
    }
    this.openPanelName = panel;
    document.querySelectorAll<HTMLElement>('.sheet.panel').forEach((element) => {
      if (element.id === `panel-${panel}`) element.classList.remove('hidden');
      element.classList.toggle('is-visible', element.id === `panel-${panel}`);
    });
    window.clearTimeout(this.panelScrimTimer);
    this.panelScrim.classList.remove('hidden');
    void this.panelScrim.offsetWidth;
    this.panelScrim.classList.add('is-visible');
    document.body.classList.add('panel-open');
    this.interaction.classList.add('hidden');
    this.hideTutorial();
    this.hideLoot();
    this.hideSpellTooltip();
    if (panel === 'gear') {
      this.newItemCount = 0;
      this.updateBadges(true);
      this.renderGear();
    } else if (panel === 'skills') {
      if (!this.selectedSkill) {
        const available = SKILL_NODES.find(
          (node) =>
            !this.pilgrim!.skills.has(node.id) &&
            (!node.requires || this.pilgrim!.skills.has(node.requires)),
        );
        this.selectedSkill = available ? available.id : 'ember';
      }
      this.renderSkills();
      this.renderSkillInspector();
    } else if (panel === 'shop') {
      this.renderShop();
    } else {
      this.renderJournal();
    }
    const activeSheet = document.getElementById(`panel-${panel}`);
    activeSheet?.querySelector<HTMLButtonElement>('.close-btn')?.focus({ preventScroll: true });
    this.callbacks.onPanelOpened(panel);
  }

  togglePanel(panel: PanelName): void {
    if (this.openPanelName === panel) this.closePanels();
    else this.openPanel(panel);
  }

  closePanels(notify = true): void {
    if (!this.openPanelName) return;
    this.openPanelName = null;
    document.querySelectorAll<HTMLElement>('.sheet.panel').forEach((element) => {
      element.classList.remove('is-visible');
    });
    this.panelScrim.classList.remove('is-visible');
    window.clearTimeout(this.panelScrimTimer);
    this.panelScrimTimer = window.setTimeout(() => {
      if (!this.openPanelName) this.panelScrim.classList.add('hidden');
    }, 340);
    document.body.classList.remove('panel-open');
    this.backpack.close();
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    if (notify) this.callbacks.onPanelClosed();
  }

  updateVitals(pilgrim: Pilgrim, inCombat: boolean): void {
    this.pilgrim = pilgrim;
    const hpRatio = Math.max(0, Math.min(1, pilgrim.hp / pilgrim.stats.maxHp));
    const mpRatio = Math.max(0, Math.min(1, pilgrim.mana / pilgrim.stats.maxMana));
    const xpRatio = Math.max(0, Math.min(1, pilgrim.xp / pilgrim.xpToNext));
    const hpPercent = Number((hpRatio * 100).toFixed(2));
    const mpPercent = Number((mpRatio * 100).toFixed(2));
    const xpPercent = Number((xpRatio * 100).toFixed(2));
    if (this.lastHpPercent !== hpPercent) {
      fillBar(this.hpFill, hpPercent);
      fillBar(this.hpGhost, hpPercent);
      this.lastHpPercent = hpPercent;
    }
    // Focus comes back all the time: half a percent is a step nobody sees.
    if (Math.abs(this.lastMpPercent - mpPercent) >= 0.5 || (mpPercent === 100 && this.lastMpPercent !== 100)) {
      fillBar(this.mpFill, mpPercent);
      this.lastMpPercent = mpPercent;
    }
    if (this.lastXpPercent !== xpPercent) {
      this.xpFill.style.width = `${xpPercent}%`;
      this.xpRing.style.strokeDashoffset = `${(100 - xpPercent).toFixed(2)}`;
      this.lastXpPercent = xpPercent;
    }
    const hpLabel = pilgrim.shield
      ? `${Math.ceil(pilgrim.hp)} / ${pilgrim.stats.maxHp} +${Math.ceil(pilgrim.shield)}`
      : `${Math.ceil(pilgrim.hp)} / ${pilgrim.stats.maxHp}`;
    setText(this.hpText, hpLabel);
    setText(this.mpText, `${Math.ceil(pilgrim.mana)} / ${pilgrim.stats.maxMana}`);
    setText(this.xpText, `${formatNumber(pilgrim.xp)} / ${formatNumber(pilgrim.xpToNext)} aether`);
    if (this.lastLevel !== pilgrim.level) {
      this.lastLevel = pilgrim.level;
      this.levelText.textContent = String(pilgrim.level);
    }
    if (this.lastCombatFlag !== inCombat) {
      this.lastCombatFlag = inCombat;
      this.combatState.textContent = inCombat ? 'IN BATTLE' : 'AT PEACE';
      this.combatState.classList.toggle('in-combat', inCombat);
      this.scheduleHudIdle(inCombat);
    }
    const lowHealth = hpRatio < 0.3 && !pilgrim.dead;
    if (this.lastLowHealth !== lowHealth) {
      this.lastLowHealth = lowHealth;
      document.body.classList.toggle('low-health', lowHealth);
    }
    setText(this.skillPoints, String(pilgrim.skillPoints));
    this.updateHotbarStates(pilgrim);
    this.updateBadges();
  }

  private updateHotbarStates(pilgrim: Pilgrim): void {
    for (const slot of this.spellSlots) {
      const spellId = slot.dataset.spell as SpellId;
      const meta = SPELLS[spellId];
      if (!meta) continue;
      const unlocked = pilgrim.abilityUnlocked(spellId);
      flag(slot, 'locked', !unlocked);
      // #80: a slotted art the worn gear cannot use says why.
      const need = (!unlocked && pilgrim.kindled(spellId) && pilgrim.needFor(spellId)) || '';
      if ((slot.dataset.need ?? '') !== need) {
        slot.dataset.need = need;
        slot.title = need ? `${meta.name} — ${need}` : meta.name;
      }
      // #115: casts left in a run of them.
      // Stacks, too: the ring round the number is the next one coming back (or, in a run, the time left for the next cast).
      const count = unlocked ? pilgrim.countOf(spellId) : null;
      if (count || slot.dataset.left) this.showCount(slot, count);
      this.showRow(slot, unlocked ? pilgrim.rowOf(spellId) : null, pilgrim.cooldowns[spellId] <= 0.02);
      const cd = this.slotCds.get(spellId);
      if (!unlocked) {
        if (cd) {
          cd.style.background = 'transparent';
          cd.dataset.cd = '';
        }
        this.slotCdRatio.set(spellId, 0);
        this.spellReady.set(spellId, false);
        flag(slot, 'no-mana', false);
        continue;
      }
      const resting = pilgrim.cooldowns[spellId] > 0.02 && pilgrim.resting(spellId);
      if (resting) {
        const baseCooldown = spellId === 'bolt' ? pilgrim.basicCooldown : meta.cooldown;
        const effectiveCooldown = Math.max(0.1, baseCooldown * (1 - pilgrim.stats.cooldownReduction));
        const ratio = Math.max(0, Math.min(1, pilgrim.cooldowns[spellId] / effectiveCooldown));
        const rounded = Math.round(ratio * 100) / 100;
        if (cd && this.slotCdRatio.get(spellId) !== rounded) {
          this.slotCdRatio.set(spellId, rounded);
          cd.style.background = `conic-gradient(rgba(10, 11, 12, .76) ${rounded * 360}deg, transparent 0deg)`;
        }
        const label = pilgrim.cooldowns[spellId] >= 1
          ? String(Math.ceil(pilgrim.cooldowns[spellId]))
          : (Math.ceil(pilgrim.cooldowns[spellId] * 10) / 10).toFixed(1);
        if (cd && this.slotCdLabel.get(spellId) !== label) {
          this.slotCdLabel.set(spellId, label);
          cd.dataset.cd = label;
        }
        flag(slot, 'cooling', true);
        flag(slot, 'no-mana', false);
      } else {
        // The sweep of a long cooldown rounds to nothing before its number does: either one still showing is cleared.
        if (cd && (this.slotCdRatio.get(spellId) !== 0 || this.slotCdLabel.get(spellId))) {
          this.slotCdRatio.set(spellId, 0);
          this.slotCdLabel.set(spellId, '');
          cd.style.background = 'transparent';
          cd.dataset.cd = '';
        }
        flag(slot, 'cooling', false);
        flag(slot, 'no-mana', meta.cost > 0 && pilgrim.mana < pilgrim.castCost(spellId, meta.cost));
      }

      const ready =
        !resting &&
        (meta.cost === 0 || pilgrim.mana >= pilgrim.castCost(spellId, meta.cost));
      const wasReady = this.spellReady.get(spellId);
      if (wasReady === false && ready) {
        slot.classList.remove('ready-pulse');
        void slot.offsetWidth;
        slot.classList.add('ready-pulse');
        if (spellId !== 'bolt') hudFx.ready(slot);
        window.setTimeout(() => slot.classList.remove('ready-pulse'), 520);
      }
      this.spellReady.set(spellId, ready);
    }
  }

  private readonly slotRows = new Map<HTMLElement, { mark: HTMLElement; shown: string }>();

  /** A dash that comes back on a hit: three ticks on its rim, one lit for each clean hit in this row. They glow while the next one is won. */
  private showRow(slot: HTMLElement, row: { hits: number; most: number } | null, ready: boolean): void {
    let at = this.slotRows.get(slot);
    if (!row && !at) return;
    if (!at) {
      const mark = document.createElement('span');
      mark.className = 'slot-row';
      mark.setAttribute('aria-hidden', 'true');
      at = { mark, shown: '' };
      slot.append(mark);
      this.slotRows.set(slot, at);
    }
    const shown = row ? `${row.hits}/${row.most}${row.hits > 0 && ready ? '!' : ''}` : '';
    if (at.shown === shown) return;
    at.shown = shown;
    slot.dataset.row = shown;
    at.mark.innerHTML = row ? Array.from({ length: row.most }, (_, i) => `<i class="${i < row.hits ? 'is-lit' : ''}"></i>`).join('') : '';
    at.mark.classList.toggle('is-won', shown.endsWith('!'));
  }

  private callout: HTMLElement | null = null;

  /** A key and what it does, at a place on the screen (over something in the world); null: none. */
  setCallout(at: { x: number; y: number; key: string; text: string } | null): void {
    if (!at) {
      this.callout?.classList.add('hidden');
      return;
    }
    if (!this.callout) {
      this.callout = document.createElement('div');
      this.callout.className = 'world-callout hidden';
      this.callout.innerHTML = '<kbd></kbd><span></span>';
      document.body.append(this.callout);
    }
    const [key, text] = this.callout.children;
    if (key.textContent !== at.key) key.textContent = at.key;
    if (text.textContent !== at.text) text.textContent = at.text;
    this.callout.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px) translate(-50%, -100%)`;
    this.callout.classList.remove('hidden');
  }

  private showCount(slot: HTMLElement, count: { left: number; ring: number } | null): void {
    let badge = this.slotCounts.get(slot);
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'slot-count';
      slot.append(badge);
      this.slotCounts.set(slot, badge);
    }
    const left = count ? String(count.left) : '';
    if (slot.dataset.left !== left) {
      slot.dataset.left = left;
      badge.textContent = left;
      badge.classList.toggle('is-spent', left === '0');
    }
    const ring = count ? (Math.round(count.ring * 60) / 60).toFixed(3) : '';
    if (slot.dataset.ring === ring) return;
    slot.dataset.ring = ring;
    badge.style.setProperty('--count-ring', ring || '1');
  }

  pulseSpell(spell: SpellId): void {
    const slot = this.spellSlotsById.get(spell) ?? document.querySelector<HTMLElement>(`.spell-slot[data-spell="${spell}"]`);
    if (!slot) return;
    slot.classList.remove('cast-pulse');
    void slot.offsetWidth;
    slot.classList.add('cast-pulse');
    if (spell !== 'bolt') hudFx.burst(slot);
    window.setTimeout(() => slot.classList.remove('cast-pulse'), 420);
  }

  setDashCooldown(remaining: number): void {
    if (document.body.classList.contains('flying')) return;
    const dashName = this.btnDash.querySelector('.slot-name');
    if (dashName && dashName.textContent !== 'Dash') dashName.textContent = 'Dash';
    const value = Math.max(0, remaining);
    if (Math.abs(value - this.lastDashCooldown) < 0.025) return;
    this.lastDashCooldown = value;
    const cd = this.btnDash.querySelector<HTMLElement>('.slot-cd');
    if (!cd) return;
    if (value > 0.02) {
      const ratio = Math.max(0, Math.min(1, value / LOCOMOTION.dash.cooldown));
      cd.style.background = `conic-gradient(rgba(4, 14, 17, .76) ${ratio * 360}deg, transparent 0deg)`;
      cd.dataset.cd = (Math.ceil(value * 10) / 10).toFixed(1);
      this.btnDash.classList.add('cooling');
    } else {
      cd.style.background = 'transparent';
      cd.dataset.cd = '';
      this.btnDash.classList.remove('cooling');
    }
  }

  setFlight(
    state: { speed: number; altitude: number; landing: boolean; boosting: boolean } | null,
  ): void {
    const active = Boolean(state);
    this.flightHud.classList.toggle('hidden', !active);
    document.body.classList.toggle('flying', active);
    if (!state) {
      this.lastFlightSpeed = -1;
      this.lastFlightAltitude = -1;
      this.lastFlightState = '';
      return;
    }
    const speed = Math.max(0, Math.round(state.speed));
    const altitude = Math.max(0, Math.round(state.altitude));
    if (speed !== this.lastFlightSpeed) {
      this.lastFlightSpeed = speed;
      this.flightSpeed.textContent = String(speed);
    }
    if (altitude !== this.lastFlightAltitude) {
      this.lastFlightAltitude = altitude;
      this.flightAltitude.textContent = String(altitude);
    }
    const label = state.landing ? 'LANDING' : state.boosting ? 'BOOST' : speed > 8 ? 'GLIDING' : 'HOVER';
    if (label !== this.lastFlightState) {
      this.lastFlightState = label;
      this.flightStateLabel.textContent = label;
    }
    this.flightHud.classList.toggle('is-boosting', state.boosting && !state.landing);
    this.flightHud.classList.toggle('is-landing', state.landing);
    const dashName = this.btnDash.querySelector('.slot-name');
    if (dashName) dashName.textContent = state.landing ? 'Landing' : state.boosting ? 'Boosting' : 'Boost';
  }

  setCharge(
    state: { kind: ChargeSpell; label: string; hint: string; ratio: number } | null,
  ): void {
    if (!state) {
      if (!this.chargeMeter.classList.contains('hidden')) this.chargeMeter.classList.add('hidden');
      this.lastChargeRatio = -1;
      return;
    }
    this.chargeMeter.classList.remove('hidden');
    this.chargeMeter.dataset.kind = state.kind;
    this.chargeName.textContent = state.label;
    this.chargeHint.textContent = state.hint;
    if (Math.abs(state.ratio - this.lastChargeRatio) > 0.008) {
      this.lastChargeRatio = state.ratio;
      const ratio = Math.max(0, Math.min(1, state.ratio));
      const threshold = CHARGE_THRESHOLD[state.kind];
      this.chargeFill.style.transform = `scaleX(${ratio.toFixed(3)})`;
      this.chargeMark.style.left = `${(ratio * 100).toFixed(1)}%`;
      this.chargeMeter.classList.toggle('is-ready', ratio >= threshold);
    }
  }

  setCleaveArmed(armed: boolean): void {
    document.body.classList.toggle('cleave-armed', armed);
    this.chargeMeter.classList.toggle('hidden', true);
    if (armed) {
      this.lastChargeRatio = -1;
      this.chargeName.textContent = 'Cleave';
      this.chargeHint.textContent = 'Drag a line across the world';
      this.chargeFill.style.transform = 'scaleX(0)';
      this.chargeMark.style.left = '0%';
      this.chargeMeter.classList.remove('hidden', 'is-ready');
      this.chargeMeter.dataset.kind = 'cleave';
    }
  }

  /** #257: the time left to draw (1 to 0); null: no clock, the free line. */
  setCleaveLeft(left: number | null): void {
    this.chargeHint.textContent = left === null ? 'Draw any line: it cuts at once' : 'Draw a straight line';
    this.chargeFill.style.transform = `scaleX(${(left ?? 0).toFixed(3)})`;
  }

  setTarget(target: TargetInfo | null): void {
    // The Warden and a rival (#82) have bars of their own.
    if (!target || target.kind === 'warden' || target.kind === 'fighter') {
      this.clearTargetUI();
      return;
    }
    const kindLabel =
      target.kind === 'dummy'
        ? 'Training dummy'
        : target.kind === 'golem' || target.name === 'Hollow Vanguard'
          ? 'Elite Hollow'
          : 'Hollow';
    const threat =
      target.hp / target.maxHp < 0.3
        ? 'Near unmade'
        : target.kind === 'golem'
          ? 'Stone-bound'
          : target.kind === 'husk'
            ? 'Bone-bound'
            : target.kind === 'flyer'
              ? 'Ash-winged'
              : 'Aether-thin';
    window.clearTimeout(this.targetHideTimer);
    this.targetCardShown = true;
    const entering = !this.targetUi.classList.contains('is-visible');
    this.targetUi.classList.remove('hidden');
    this.targetUi.dataset.kind = target.kind;
    if (entering) {
      this.targetUi.classList.remove('is-visible');
      void this.targetUi.offsetWidth;
    }
    this.targetUi.classList.add('is-visible');
    const hp = Math.max(0, target.hp);
    const nameChanged = this.lastTargetText !== target.name;
    if (nameChanged) {
      this.lastTargetText = target.name;
      this.targetKind.textContent = kindLabel;
      this.targetName.textContent = target.name;
      this.targetLevel.textContent = String(target.level);
    }
    setText(this.targetThreat, threat);
    const hpChanged = this.lastTargetHp !== Math.ceil(hp);
    if (hpChanged) {
      this.lastTargetHp = Math.ceil(hp);
      this.targetHpText.textContent = `${Math.ceil(hp)} / ${Math.ceil(target.maxHp)}`;
      const share = `${Math.max(0, Math.min(1, hp / target.maxHp)) * 100}%`;
      this.targetFill.style.width = share;
      // A new target starts whole: no trail from the last one's wounds.
      this.targetGhost.style.transition = nameChanged ? 'none' : '';
      this.targetGhost.style.width = share;
    }
    flag(this.targetUi, 'is-low', hp / target.maxHp < 0.3);
    flag(this.targetUi, 'is-elite', kindLabel === 'Elite Hollow');
    const poise = `${Math.round(target.poise * 50) * 2}%`;
    if (this.targetPoise.style.width !== poise) this.targetPoise.style.width = poise;
    const basic = this.spellSlots.find((slot) => slot.dataset.spell === 'bolt');
    if (basic) flag(basic, 'has-mark', true);
  }

  private clearTargetUI(): void {
    const basic = this.spellSlots.find((slot) => slot.dataset.spell === 'bolt');
    if (basic) flag(basic, 'has-mark', false);
    this.lastTargetText = '';
    this.lastTargetHp = -1;
    if (!this.targetCardShown) return;
    this.targetCardShown = false;
    this.targetUi.classList.remove('is-visible');
    window.clearTimeout(this.targetHideTimer);
    this.targetHideTimer = window.setTimeout(() => {
      if (!this.targetCardShown) this.targetUi.classList.add('hidden');
    }, 300);
  }

  setInteraction(label: string | null, second: { key: string; label: string } | null = null): void {
    if (!label || this.openPanelName) {
      flag(this.interaction, 'hidden', true);
      return;
    }
    setText(this.interactionText, label);
    const other = this.interactionSecond;
    flag(other, 'hidden', !second);
    if (second) {
      setText(other.children[0] as HTMLElement, second.key);
      setText(other.children[1] as HTMLElement, second.label);
    }
    flag(this.interaction, 'hidden', false);
  }

  showTutorial(text: string, duration = 4200): void {
    window.clearTimeout(this.tutorialTimer);
    this.tutorialText.textContent = text;
    this.tutorial.classList.remove('is-hidden');
    this.tutorial.classList.add('is-visible');
    this.tutorialTimer = window.setTimeout(() => {
      this.tutorial.classList.remove('is-visible');
      this.tutorialTimer = window.setTimeout(() => this.tutorial.classList.add('is-hidden'), 600);
    }, duration);
  }

  hideTutorial(): void {
    window.clearTimeout(this.tutorialTimer);
    this.tutorial.classList.remove('is-visible');
    this.tutorial.classList.add('is-hidden');
  }

  showBanner(kicker: string, title: string, sub: string, duration = 4800): void {
    window.clearTimeout(this.bannerTimer);
    this.bannerKicker.textContent = kicker;
    this.bannerTitle.textContent = title;
    this.bannerSub.textContent = sub;
    this.banner.classList.remove('hidden');
    void this.banner.offsetWidth;
    this.banner.classList.add('is-visible');
    this.bannerTimer = window.setTimeout(() => {
      this.banner.classList.remove('is-visible');
      this.bannerTimer = window.setTimeout(() => this.banner.classList.add('hidden'), 900);
    }, duration);
  }

  /** Take the banner away at once: something else is to be read there. */
  hideBanner(): void {
    window.clearTimeout(this.bannerTimer);
    this.banner.classList.remove('is-visible');
    this.banner.classList.add('hidden');
  }

  setQuest(quest: QuestState): void {
    this.quest = quest;
    const litCount = (Object.keys(quest.lit) as ShrineId[]).filter((id) => quest.lit[id]).length;
    let text = 'Awaken the three Halo Stones.';
    let progress = `${litCount} / 3`;
    let short = 'Seek the Halo Stones';

    if (quest.activeShrine) {
      text = `The Hollow besiege the ${SHRINE_NAMES[quest.activeShrine]}.`;
      short = 'Break the siege';
    } else if (quest.bossActive) {
      text = 'Unmake the Hollow Warden beneath the Crownless Arch.';
      progress = '✦';
      short = 'The Warden awaits';
    } else if (quest.bossDefeated) {
      text = 'The dawn remembers. Wander in the light.';
      progress = '✦';
      short = 'The dawn remembers';
    } else if (quest.sandbox && litCount < 3) {
      text = 'All arts are unsealed. The Halo Stones and the Crownless Arch are open.';
      short = 'The veil is thin';
    } else if (litCount >= 3) {
      text = 'Walk beneath the Crownless Arch. The way is open.';
      progress = '3 / 3';
      short = 'Enter the Crownless Arch';
    } else if (litCount === 0) {
      text = 'Awaken the three Halo Stones.';
      short = 'Seek the Halo Stones';
    } else {
      text = `${litCount} of the three Halo Stones sing. Awaken the rest.`;
      short = 'Seek the Halo Stones';
    }

    const objectiveChanged = this.lastObjective !== '' && this.lastObjective !== text;
    this.lastObjective = text;
    setText(this.objectiveText, text);
    setText(this.objectiveProgress, progress);
    setText(this.hotbarObjective, short);
    if (objectiveChanged) {
      const card = this.objectiveText.closest('.objective-card');
      if (card) {
        card.classList.remove('is-updating');
        void (card as HTMLElement).offsetWidth;
        card.classList.add('is-updating');
        window.clearTimeout(this.objectivePulseTimer);
        this.objectivePulseTimer = window.setTimeout(
          () => card.classList.remove('is-updating'),
          900,
        );
      }
    }

    this.objectiveDots.querySelectorAll<HTMLElement>('.stone-dot[data-shrine]').forEach((dot) => {
      const id = dot.dataset.shrine as ShrineId;
      dot.classList.toggle('is-lit', quest.lit[id]);
      dot.classList.toggle('is-besieged', quest.activeShrine === id);
    });
    document.querySelectorAll<HTMLElement>('.stone-dot[data-shrine]').forEach((dot) => {
      const id = dot.dataset.shrine as ShrineId;
      dot.classList.toggle('is-lit', quest.lit[id]);
      dot.classList.toggle('is-besieged', quest.activeShrine === id);
    });
    document.querySelectorAll<HTMLElement>('.boss-dot').forEach((dot) => {
      dot.classList.toggle('is-lit', quest.bossDefeated);
      dot.classList.toggle('is-besieged', quest.bossActive);
      dot.classList.toggle('is-ready', quest.bossAvailable && !quest.bossDefeated);
    });
    if (quest.bossDefeated) {
      this.bossUi.classList.add('hidden');
    }
  }

  updateCooldowns(pilgrim: Pilgrim): void {
    if (!this.pilgrim) this.pilgrim = pilgrim;
    this.updateHotbarStates(pilgrim);
    if (this.openPanelName === 'gear') {
      // The panel is static while open; stats update on equip through refreshPanels.
    }
  }

  setBoss(enemy: Enemy | null, ratio = 0): void {
    if (!enemy) {
      this.bossUi.classList.add('hidden');
      return;
    }
    this.clearTargetUI();
    this.bossUi.classList.remove('hidden');
    this.bossName.textContent = enemy.kind === 'warden' ? 'The Hollow Warden' : 'Hollow Guardian';
    const phase = ratio < 0.34 ? '3' : ratio < 0.67 ? '2' : '1';
    if (this.lastBossPhase !== phase) {
      this.lastBossPhase = phase;
      this.bossUi.dataset.phase = phase;
      this.bossSub.textContent =
        STRINGS.boss.warden.phases[Number(phase) - 1];
      this.bossPhase.textContent =
        phase === '3' ? 'PHASE III · UNMADE' : phase === '2' ? 'PHASE II · THE HOLLOW' : 'PHASE I · THE KEEPER';
      this.bossUi.classList.remove('is-shifting');
      void this.bossUi.offsetWidth;
      this.bossUi.classList.add('is-shifting');
      window.clearTimeout(this.bossShiftTimer);
      this.bossShiftTimer = window.setTimeout(() => this.bossUi.classList.remove('is-shifting'), 900);
    }
    const clamped = Math.max(0, Math.min(1, ratio));
    this.bossFill.style.width = `${clamped * 100}%`;
    this.bossGhost.style.width = `${clamped * 100}%`;
    // #15 break gauge: poise spent (fills toward a break); flashes while broken.
    const spent = enemy.broken > 0 ? 1 : 1 - Math.max(0, Math.min(1, enemy.poise / Math.max(1, enemy.maxPoise)));
    const step = Math.round(spent * 50) / 50;
    if (step !== this.lastBossBreak) {
      this.lastBossBreak = step;
      this.bossBreakFill.style.width = `${step * 100}%`;
    }
    this.bossUi.classList.toggle('is-broken', enemy.broken > 0);
    const hpLabel = `${Math.ceil(clamped * 100)}%`;
    if (this.lastBossHp !== hpLabel) {
      this.lastBossHp = hpLabel;
      this.bossHpText.textContent = hpLabel;
    }
    document.body.classList.add('boss-fight');
  }

  hideBoss(): void {
    this.bossUi.classList.add('hidden');
    this.bossUi.classList.remove('is-shifting');
    document.body.classList.remove('boss-fight');
    this.lastBossPhase = '';
    this.lastBossHp = '';
  }

  /**
   * Pooled world-anchored damage numbers (#6). They follow the victim, arc,
   * scale by damage and merge multi-hits within 250 ms per target.
   */
  spawnDamageWorld(anchor: Vector3, amount: number, crit: boolean, mergeKey: string | null = null): void {
    if (this.damageNumberMode === 'off') return;
    if (this.damageNumberMode === 'on') mergeKey = null;
    const type: 'normal' | 'crit' = crit ? 'crit' : 'normal';
    const merge = mergeKey
      ? this.damagePool.find(
          (entry) => entry.mergeKey === mergeKey && entry.age < 0.25 && entry.life > 0,
        )
      : undefined;
    if (merge) {
      merge.amount += amount;
      merge.age = 0;
      merge.type = merge.type === 'crit' || crit ? 'crit' : 'normal';
      merge.el.className = `damage-number ${merge.type} pooled`;
      merge.el.textContent =
        merge.type === 'crit'
          ? `${formatNumber(merge.amount)}!`
          : formatNumber(merge.amount);
      return;
    }
    let entry = this.damagePool.find((item) => item.life <= 0 || item.age >= item.life);
    if (!entry) {
      if (this.damagePool.length >= 64) {
        entry = this.damagePool.reduce((oldest, item) => (item.age > oldest.age ? item : oldest));
      } else {
        const el = document.createElement('span');
        el.className = 'damage-number pooled';
        this.damageLayer.appendChild(el);
        entry = {
          el,
          anchor: anchor.clone(),
          age: 0,
          life: 1.1,
          drift: 0,
          mergeKey: null,
          amount: 0,
          type: 'normal',
        };
        this.damagePool.push(entry);
      }
    }
    entry.anchor.copy(anchor);
    entry.age = 0;
    entry.life = 1.1;
    entry.drift = (Math.random() - 0.5) * 22;
    entry.mergeKey = mergeKey;
    entry.amount = amount;
    entry.type = type;
    entry.el.className = `damage-number ${type} pooled`;
    entry.el.textContent = type === 'crit' ? `${formatNumber(amount)}!` : formatNumber(amount);
    entry.el.style.opacity = '1';
  }

  /** Position pooled numbers from their world anchors every frame. */
  updateDamageNumbers(
    project: (point: Vector3) => { x: number; y: number } | null,
    dt: number,
  ): void {
    for (const entry of this.damagePool) {
      if (entry.life <= 0 || entry.age >= entry.life) continue;
      entry.age += dt;
      if (entry.age >= entry.life) {
        entry.el.style.opacity = '0';
        continue;
      }
      const point = entry.anchor.clone();
      point.y += 0.3 + entry.age * 1.25 + Math.sin(entry.age * 2.8) * 0.18;
      const screen = project(point);
      if (!screen) {
        entry.el.style.opacity = '0';
        continue;
      }
      const size = Math.min(1.75, 0.92 + Math.log10(entry.amount + 1) * 0.22);
      const fade = Math.min(1, (entry.life - entry.age) / 0.32);
      // Beside the body and the sign of the blow, not on them (#223).
      entry.el.style.left = `${screen.x + 52 + entry.drift * entry.age}px`;
      entry.el.style.top = `${screen.y}px`;
      entry.el.style.opacity = String(fade);
      entry.el.style.transform = `translate(-50%, -50%) scale(${(size * (1 + 0.55 * Math.max(0, 1 - entry.age / 0.13) ** 2)).toFixed(3)})`;
    }
  }

  spawnDamage(x: number, y: number, amount: number, type: 'normal' | 'crit' | 'heal' | 'shield' = 'normal'): void {
    const element = document.createElement('span');
    element.className = `damage-number ${type}`;
    const jitterX = (Math.random() - 0.5) * 26;
    const jitterY = (Math.random() - 0.5) * 12;
    element.style.left = `${x + jitterX}px`;
    element.style.top = `${y + jitterY}px`;
    element.textContent =
      type === 'heal' || type === 'shield'
        ? `+${formatNumber(Math.abs(amount))}`
        : type === 'crit'
          ? `${formatNumber(amount)}!`
          : formatNumber(amount);
    this.damageLayer.appendChild(element);
    window.setTimeout(() => element.remove(), 1150);
  }

  /** #227: a row of signs over somebody's head. */
  headRow(): HeadRow {
    return new HeadRow(this.damageLayer);
  }

  private trouble: HTMLElement | null = null;
  private troubleEdge: HTMLElement | null = null;

  /** #224: `at` is over the hero's head; `lost` the skill that never came out. */
  showTrouble(kind: Trouble, seconds: number, at: { x: number; y: number } | null, lost: string | null): void {
    this.trouble?.remove();
    const word = document.createElement('span');
    word.className = `trouble is-${kind}`;
    word.textContent = TROUBLE_WORD[kind];
    const stay = Math.max(0.9, seconds + 0.25);
    word.style.setProperty('--stay', `${stay}s`);
    word.style.left = `${at?.x ?? window.innerWidth / 2}px`;
    word.style.top = `${at?.y ?? window.innerHeight * 0.4}px`;
    this.damageLayer.append(word);
    this.trouble = word;
    word.addEventListener('animationend', () => word.remove());
    if (!this.troubleEdge) {
      this.troubleEdge = document.createElement('div');
      this.damageLayer.prepend(this.troubleEdge);
    }
    const edge = this.troubleEdge;
    edge.className = '';
    void edge.offsetWidth;
    edge.style.setProperty('--stay', `${stay}s`);
    edge.className = `trouble-edge is-${kind}`;
    const slot = lost ? this.spellSlots.find((s) => s.dataset.spell === lost) : undefined;
    if (!slot) return;
    slot.classList.remove('is-lost');
    void slot.offsetWidth;
    slot.classList.add('is-lost');
    window.setTimeout(() => slot.classList.remove('is-lost'), 1000);
  }

  /** A skill was asked for while the hero reels: the word shakes. */
  nudgeTrouble(): void {
    this.trouble?.animate([{ translate: '0' }, { translate: '-9px' }, { translate: '8px' }, { translate: '-4px' }, { translate: '0' }], 180);
  }

  spawnCombatText(x: number, y: number, text: string, className = 'status'): void {
    const element = document.createElement('span');
    element.className = `damage-number ${className}`;
    element.style.left = `${x}px`;
    element.style.top = `${y}px`;
    element.textContent = text;
    this.damageLayer.appendChild(element);
    window.setTimeout(() => element.remove(), 1250);
  }

  flashDamage(): void {
    this.screenFlash.classList.remove('is-hurt');
    void this.screenFlash.offsetWidth;
    this.screenFlash.classList.add('is-hurt');
    this.vitals.classList.remove('is-jolted');
    void this.vitals.offsetWidth;
    this.vitals.classList.add('is-jolted');
  }

  toast(rarity: Rarity, eyebrow: string, title: string, sub: string, duration = 4300): void {
    const element = document.createElement('div');
    element.className = `toast rarity-${rarity}`;
    element.style.setProperty('--rarity', RARITY_META[rarity].color);
    element.innerHTML = `
      <span class="toast-gem">✦</span>
      <div class="toast-copy">
        <p class="toast-eyebrow">${escapeHtml(eyebrow)}</p>
        <p class="toast-title">${escapeHtml(title)}</p>
        <p class="toast-sub">${escapeHtml(sub)}</p>
      </div>`;
    this.toastStack.appendChild(element);
    while (this.toastStack.children.length > 3) {
      const first = this.toastStack.firstElementChild as HTMLElement | null;
      if (first) first.remove();
    }
    void element.offsetWidth;
    element.classList.add('is-visible');
    const timer = window.setTimeout(() => {
      element.classList.remove('is-visible');
      window.setTimeout(() => element.remove(), 500);
      this.toastTimers.delete(element);
    }, duration);
    this.toastTimers.set(element, timer);
  }

  showLoot(item: Item, current: Item | null): void {
    window.clearTimeout(this.lootTimer);
    window.clearTimeout(this.lootHideTimer);
    this.lootItemId = item.id;
    this.lootName.textContent = item.name;
    byId('loot-picture').innerHTML = pictured(iconFor(item), SLOT_META[item.slot].icon);
    byId('loot-stars').innerHTML = '<i></i>'.repeat({ common: 2, rare: 3, epic: 4, legendary: 5 }[item.rarity]);
    this.lootCompare.dataset.rarity = item.rarity;
    this.lootRarity.textContent = `${RARITY_META[item.rarity].label} ${SLOT_META[item.slot].label} · ${itemScore(item)} power${itemTraits(item) ? ` · ${itemTraits(item)}` : ''}`;
    this.lootRarity.style.color = RARITY_META[item.rarity].color;
    this.lootCompare.style.setProperty('--rarity', RARITY_META[item.rarity].color);
    this.lootStats.innerHTML = statLines(item)
      .map((line) => {
        const currentValue =
          current && line.key in current ? (current[line.key as keyof Item] as number) : 0;
        const nextValue = line.value.replace('+', '').replace('%', '');
        const numeric = Number(nextValue);
        const delta = numeric - currentValue;
        const direction = delta > 0 ? 'up' : delta < 0 ? 'down' : 'same';
        const suffix =
          current && Math.abs(delta) > 0
            ? `<em class="${direction}">${delta > 0 ? '▲' : '▼'} ${Math.abs(delta)}</em>`
            : current
              ? '<em class="same">·</em>'
              : '';
        return `<span class="${line.key}">${line.label} <strong>${line.value}</strong>${suffix}</span>`;
      })
      .join('');
    this.lootCompare.classList.remove('hidden');
    this.lootCompare.classList.remove('is-visible');
    // Two frames on, the browser has laid it out by itself: asking for its width here held up the blow it came from (#40).
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (this.lootItemId === item.id) this.lootCompare.classList.add('is-visible');
    }));
    if (item.rarity === 'legendary' || item.rarity === 'epic') hudFx.gleam(byId('loot-picture'));
    this.lootTimer = window.setTimeout(() => this.hideLoot(), 12000);
  }

  hideLoot(): void {
    window.clearTimeout(this.lootTimer);
    window.clearTimeout(this.lootHideTimer);
    this.lootItemId = null;
    this.lootCompare.classList.remove('is-visible');
    this.lootHideTimer = window.setTimeout(() => this.lootCompare.classList.add('hidden'), 320);
  }

  showDeath(): void {
    this.clearTargetUI();
    document.body.classList.add('is-dead');
    this.deathScreen.classList.remove('hidden');
    this.closePanels(false);
    this.hideBoss();
    this.setInteraction(null);
  }

  hideDeath(): void {
    document.body.classList.remove('is-dead');
    this.deathScreen.classList.add('hidden');
  }

  showVictory(time: number, level: number, items: number): void {
    this.clearTargetUI();
    document.body.classList.remove('is-dead');
    document.body.classList.add('is-victorious');
    this.victoryTime.textContent = formatTime(time);
    this.victoryLevel.textContent = String(level);
    this.victoryItems.textContent = String(items);
    this.victoryScreen.classList.remove('hidden');
    this.deathScreen.classList.add('hidden');
    this.hideBoss();
    this.closePanels(false);
  }

  hideVictory(): void {
    document.body.classList.remove('is-victorious');
    this.victoryScreen.classList.add('hidden');
  }

  markNewItems(count = 1): void {
    this.newItemCount += count;
    this.updateBadges();
  }

  updateBadges(clearGear = false): void {
    if (clearGear) this.newItemCount = 0;
    this.gearBadge.classList.toggle('hidden', this.newItemCount <= 0 || this.openPanelName === 'gear');
    const points = this.pilgrim?.skillPoints ?? 0;
    this.skillsBadge.classList.toggle('hidden', points <= 0 || this.openPanelName === 'skills');
  }

  refreshPanels(): void {
    if (!this.pilgrim) return;
    if (this.openPanelName === 'gear') this.renderGear();
    else if (this.openPanelName === 'skills') {
      this.renderSkills();
      this.renderSkillInspector();
    } else if (this.openPanelName === 'shop') {
      this.renderShop();
    } else if (this.openPanelName === 'journal') {
      this.renderJournal();
    }
    this.updateBadges();
  }

  refreshGear(): void {
    this.renderGear();
  }

  refreshSkills(): void {
    this.renderSkills();
    this.renderSkillInspector();
  }

  /* ---- #25 Loadout tab ------------------------------------------------- */

  private loadoutView: LoadoutView | null = null;

  /** Stars ↔ Loadout inside the Constellation sheet. */
  showSkillsTab(tab: 'stars' | 'loadout'): void {
    const panel = byId('panel-skills');
    panel.querySelectorAll<HTMLButtonElement>('[data-skills-tab]').forEach((button) => {
      button.setAttribute('aria-selected', String(button.dataset.skillsTab === tab));
    });
    panel.querySelector<HTMLElement>('.skills-body')?.toggleAttribute('hidden', tab !== 'stars');
    byId('loadout-body').toggleAttribute('hidden', tab !== 'loadout');
    if (tab === 'loadout') this.renderLoadout();
  }

  private bindLoadout(): void {
    if (this.loadoutView) return;
    const panel = byId('panel-skills');
    panel.querySelectorAll<HTMLButtonElement>('[data-skills-tab]').forEach((button) => {
      button.addEventListener('click', () => this.showSkillsTab(button.dataset.skillsTab === 'loadout' ? 'loadout' : 'stars'));
    });
    this.loadoutView = new LoadoutView(byId('loadout-body'), this.callbacks, {
      slot: (i) => this.keyLabels[SLOT_ACTIONS[i]] ?? SLOT_KEYS[i],
      ultimate: () => this.keyLabels.ultimate ?? 'T',
    });
  }

  renderLoadout(): void {
    if (this.pilgrim) this.loadoutView?.render(this.pilgrim);
  }

  private armouryOpen = false;

  /** #80/#85: what this build can use, the weapon row, the two builds and, in the sandbox, the armoury. */
  private buildSummary(pilgrim: Pilgrim): string {
    const profile = FAMILY[pilgrim.family];
    const schools = pilgrim.sandbox ? 'every school' : pilgrim.attunement.map((school) => SCHOOL_NAMES[school]).join(', ') || 'no school yet: wear an attuned piece';
    const can = profile.casting ? `spells of ${schools}` : `${profile.name.toLowerCase()} skills`;
    const focus = pilgrim.focus ? ` · ${SCHOOL_NAMES[pilgrim.focus]} +${FOCUS_BONUS * 100}%` : '';
    const mastery = pilgrim.sandbox ? '' : ` · mastery ${pilgrim.masteryLevel()}`;
    const builds = ([0, 1] as const)
      .map((i) => `<button type="button" class="bag-btn${pilgrim.activeBuild === i ? ' is-primary' : ''}" data-build="${i}" data-ui title="Out of combat (${this.keyLabels.swapBuild ?? 'H'})">Build ${i ? 'B' : 'A'}</button>`)
      .join('');
    return `<div class="build-summary">
      <p class="build-weapon">${profile.name}${mastery}</p>
      <p class="equipped-stats">Can use: ${can}${focus}</p>
      ${weaponRow(pilgrim)}
      <p class="armoury-label" title="${SECOND_NOTE}">Second weapon</p>
      ${secondRow(pilgrim)}
      ${pilgrim.sandbox ? this.armoury(pilgrim) : ''}
      <div class="build-tabs">${builds}</div>
    </div>`;
  }

  /** Sandbox: off-hand and raiment as chips. */
  private armoury(pilgrim: Pilgrim): string {
    const chip = (key: string, label: string, on: boolean): string =>
      `<button type="button" class="chip${on ? ' is-on' : ''}" data-armoury="${key}" data-ui aria-pressed="${on}">${label}</button>`;
    const off = pilgrim.equipped.offhand;
    const offhands = FAMILY[pilgrim.family].hands === 1 && pilgrim.equipped.weapon
      ? `<p class="armoury-label">Off-hand</p><div class="chips">${chip('bare:offhand', 'None', !off)}${ARMOURY.filter((e) => e.slot === 'offhand')
          .map((e) => chip(e.key, e.label.replace(' focus', ''), e.options.offhand === 'shield' ? Boolean(off?.weight) : Boolean(off && !off.weight && off.schools?.[0] === e.options.schools?.[0])))
          .join('')}</div>`
      : '';
    const robe = pilgrim.equipped.robe;
    const weight = robe?.weight ?? 'light';
    const worn = (robe?.schools ?? []).join();
    const robes = ARMOURY.filter((e) => e.slot === 'robe');
    const id = robes.find((e) => e.options.weight === weight && (e.options.schools ?? []).join() === worn)?.key.split(':')[2] ?? 'all';
    const weights = (['light', 'medium', 'heavy'] as const)
      .map((w) => chip(`robe:${w}:${id}`, `${w[0].toUpperCase()}${w.slice(1)}`, w === weight))
      .join('');
    const sets = robes
      .filter((e) => e.options.weight === weight)
      .map((e) => chip(e.key, e.label.split(' · ')[1], (e.options.schools ?? []).join() === worn))
      .join('');
    return `<details class="armoury"${this.armouryOpen ? ' open' : ''}><summary data-ui>Armoury: off-hand and raiment</summary>
      ${offhands}
      <p class="armoury-label">Raiment weight</p><div class="chips">${weights}</div>
      <p class="armoury-label">Raiment schools</p><div class="chips">${sets}</div>
    </details>`;
  }

  private buildBound = false;

  private bindBuildControls(): void {
    if (this.buildBound) return;
    this.buildBound = true;
    this.equippedList.addEventListener('click', (event) => {
      const target = event.target as HTMLElement;
      const off = target.closest<HTMLElement>('[data-unequip]');
      if (off) {
        this.callbacks.onUnequip(off.dataset.unequip === 'offhand' ? 'offhand' : 'weapon');
        return;
      }
      const wield = target.closest<HTMLElement>('[data-wield]');
      if (wield) {
        this.callbacks.onWield(wield.dataset.wield as WeaponFamily);
        return;
      }
      const second = target.closest<HTMLElement>('[data-second]');
      if (second) {
        this.callbacks.onSecond((second.dataset.second || null) as Beside | null);
        return;
      }
      const piece = target.closest<HTMLElement>('[data-armoury]');
      if (piece) {
        if (piece.dataset.armoury === 'bare:offhand') this.callbacks.onUnequip('offhand');
        else this.callbacks.onArmoury(piece.dataset.armoury!);
        return;
      }
      const build = target.closest<HTMLElement>('[data-build]');
      if (build && Number(build.dataset.build) !== this.pilgrim?.activeBuild) this.callbacks.onSwapBuild();
    });
    this.equippedList.addEventListener('toggle', (event) => {
      this.armouryOpen = (event.target as HTMLDetailsElement).open;
    }, true);
  }

  private renderGear(): void {
    if (!this.pilgrim) return;
    const pilgrim = this.pilgrim;

    this.bindBuildControls();
    this.equippedList.innerHTML = this.buildSummary(pilgrim) + (Object.keys(SLOT_META) as ItemSlot[])
      .sort((a, b) => SLOT_META[a].order - SLOT_META[b].order)
      .map((slot) => {
        const item = pilgrim.equipped[slot];
        if (!item) {
          const empty = slot === 'weapon' ? 'Bare hands · runes' : 'Nothing carried';
          return `<div class="equipped-row is-empty" data-slot="${slot}">
            <span class="equipped-icon"><svg><use href="#${SLOT_META[slot].icon}"></use></svg></span>
            <div class="equipped-copy"><p class="relic-slot">${SLOT_META[slot].label}</p><p class="equipped-empty">${empty}</p></div>
          </div>`;
        }
        const meta = RARITY_META[item.rarity];
        const traits = itemTraits(item);
        const remove = slot === 'weapon' || slot === 'offhand'
          ? `<button type="button" class="bag-btn" data-unequip="${slot}" data-ui title="Take off">✕</button>`
          : '';
        return `<article class="equipped-row rarity-${item.rarity}" data-slot="${slot}" style="--rarity:${meta.color}" title="${escapeHtml(item.flavor)}">
          <span class="equipped-icon">${pictured(iconFor(item), SLOT_META[slot].icon)}</span>
          <div class="equipped-copy">
            <p class="relic-slot">${SLOT_META[slot].label} · ${meta.label}</p>
            <p class="equipped-name">${escapeHtml(item.name)}</p>
            ${traits ? `<p class="equipped-stats equipped-traits">${traits}</p>` : ''}
            <p class="equipped-stats">${statLines(item).map((line) => `${line.label} ${line.value}`).join(' · ')}</p>
          </div>
          <span class="equipped-score">${itemScore(item)}${remove}</span>
        </article>`;
      })
      .join('');

      this.showCompanions(this.pilgrim!);
      this.backpack.render(pilgrim);
    this.autoEquipToggle.checked = pilgrim.autoEquip;

    const stats: [string, string][] = [
      ['Spellpower', formatNumber(pilgrim.stats.spellPower)],
      ['Might', formatNumber(pilgrim.stats.attackPower)],
      ['Vitality', `${formatNumber(pilgrim.stats.maxHp)}`],
      ['Focus', formatNumber(pilgrim.stats.maxMana)],
      ['Critical', `${(pilgrim.stats.critChance * 100).toFixed(0)}%`],
      ['Tempo', `${(pilgrim.stats.haste).toFixed(0)}%`],
      ['Grace', `${(pilgrim.stats.move).toFixed(0)}%`],
      ['Ward', `${(pilgrim.stats.damageReduction * 100).toFixed(0)}%`],
      ['Aether flow', `${pilgrim.stats.mpRegen.toFixed(1)} / s`],
      ['Recovery', `${pilgrim.stats.hpRegen.toFixed(1)} / s`],
    ];
    this.statsList.innerHTML = stats
      .map(
        ([label, value]) =>
          `<div class="stat-row"><span>${label}</span><strong>${value}</strong></div>`,
      )
      .join('');

    const slotted: Array<[string, SpellId]> = pilgrim.loadout.flatMap((art, i) => (art ? [[this.keyLabels[SLOT_ACTIONS[i]] ?? SLOT_KEYS[i], art]] : []));
    slotted.push([this.keyLabels.ultimate ?? 'T', pilgrim.ultimate]);
    this.attunementList.innerHTML = slotted
      .map(([key, id]) => {
        const meta = SPELLS[id];
        const unlocked = pilgrim.abilityUnlocked(id);
        const need = pilgrim.kindled(id) ? pilgrim.needFor(id) : null;
        return `<div class="attunement-row ${unlocked ? 'is-attuned' : ''}" title="${escapeHtml(meta.name)}">
          <span class="attune-glyph">${pictured(id, meta.glyph)}</span>
          <span>${meta.name}</span>
          <em>${unlocked ? key : (need ?? 'Dormant')}</em>
        </div>`;
      })
      .join('');

    this.gearScore.textContent = `POWER ${pilgrim.powerScore}`;
  }

  private renderSkills(): void {
    if (!this.pilgrim) return;
    this.skillPoints.textContent = String(this.pilgrim.skillPoints);
    this.skillCount.textContent = `${this.pilgrim.skills.size} / ${SKILL_NODES.length}`;
    this.refreshSkillNodeStates();
  }

  private refreshSkillNodeStates(): void {
    if (!this.pilgrim) return;
    const unlocked = this.pilgrim.skills;
    this.skillNodes.querySelectorAll<HTMLButtonElement>('.skill-node').forEach((button) => {
      const id = button.dataset.skill as SkillId;
      const node = skillById(id);
      const isUnlocked = unlocked.has(id);
      const dependencyMet = !node.requires || unlocked.has(node.requires);
      const canBuy = canUnlockSkill(id, unlocked, this.pilgrim!.skillPoints).ok;
      button.classList.toggle('is-unlocked', isUnlocked);
      button.classList.toggle('is-available', !isUnlocked && dependencyMet);
      button.classList.toggle('is-locked', !isUnlocked && !dependencyMet);
      button.classList.toggle('is-affordable', canBuy);
      button.classList.toggle('is-selected', this.selectedSkill === id);
    });

    this.skillLines.querySelectorAll<SVGLineElement>('.constellation-line').forEach((line) => {
      const from = line.dataset.from as SkillId | 'root';
      const to = line.dataset.to as SkillId;
      const fromLit = from === 'root' || unlocked.has(from);
      const toLit = unlocked.has(to);
      line.classList.toggle('is-lit', fromLit && toLit);
      line.classList.toggle('is-reachable', fromLit && !toLit);
    });
  }

  private renderSkillInspector(): void {
    if (!this.pilgrim || !this.selectedSkill) return;
    const node = skillById(this.selectedSkill);
    const unlocked = this.pilgrim.skills.has(node.id);
    const check = canUnlockSkill(node.id, this.pilgrim.skills, this.pilgrim.skillPoints);
    const dependencyName = node.requires ? skillById(node.requires).name : null;
    let action = '';
    if (unlocked) {
      action = `<div class="skill-kindled">✦ Kindled</div>`;
    } else if (check.ok) {
      action = `<button class="btn btn-primary btn-skill" data-unlock-skill="${node.id}" type="button"><span class="btn-label">Kindle · ${node.cost} Starlight</span></button>`;
    } else {
      action = `<div class="skill-unavailable">${escapeHtml(check.reason)}${dependencyName && !this.pilgrim.skills.has(node.requires!) ? `<span>Requires ${escapeHtml(dependencyName)}</span>` : ''}</div>`;
    }
    this.skillDetail.innerHTML = `
      <span class="detail-sigil">${pictured(NODE_ART[node.id] ?? node.id, node.glyph)}</span>
      <p class="detail-branch branch-${node.branch}">${node.branch === 'solar' ? 'SOLAR BRANCH' : node.branch === 'tide' ? 'TIDE BRANCH' : 'MYTHIC BRANCH'} · ${node.cost} STARLIGHT</p>
      <h3>${escapeHtml(node.name)}</h3>
      <p class="detail-epithet">${escapeHtml(node.epithet)}</p>
      <p class="detail-description">${escapeHtml(node.description)}</p>
      <p class="detail-flavor">“${escapeHtml(node.flavor)}”</p>
      ${action}`;
  }

  private renderJournal(): void {
    if (!this.pilgrim) return;
    document.querySelectorAll<HTMLElement>('.journal-check .stone-dot[data-shrine]').forEach((dot) => {
      const id = dot.dataset.shrine as ShrineId;
      dot.classList.toggle('is-lit', this.pilgrim!.litShrines[id]);
    });
    document.querySelectorAll<HTMLElement>('.journal-check .boss-dot').forEach((dot) => {
      dot.classList.toggle('is-lit', this.pilgrim!.bossDefeated);
      dot.classList.toggle('is-ready', this.quest.bossAvailable && !this.pilgrim!.bossDefeated);
    });
  }

  updateMinimap(
    player: { x: number; y?: number; z: number },
    facing: number,
    target: { x: number; z: number } | null,
    elapsed: number,
  ): void {
    if (!this.minimap) return;
    this.mapSnapshot.x = player.x;
    this.mapSnapshot.z = player.z;
    this.mapSnapshot.facing = facing;
    Object.assign(this.mapSnapshot.lit, this.quest.lit);
    this.mapSnapshot.been.capital = this.quest.capitalSeen;
    this.minimap.update(
      {
        player,
        facing,
        lit: this.quest.lit,
        activeShrine: this.quest.activeShrine,
        bossAvailable: this.quest.bossAvailable,
        bossActive: this.quest.bossActive,
        bossDefeated: this.quest.bossDefeated,
        target,
        pin: this.pins.at,
      },
      elapsed,
    );
    const east = Math.round(player.x);
    const north = Math.round(-player.z);
    setText(this.minimapCoords, `${north >= 0 ? 'N' : 'S'} ${Math.abs(north)} · ${east >= 0 ? 'E' : 'W'} ${Math.abs(east)}`);
    let zone = 'Halo Fields';
    let hudZone = 'The Halo Fields';
    const region = regionAt(player.x, player.z, player.y ?? 0);
    // The kingdom has names of its own over whatever land lies under it (`inKingdom`).
    const outer = (region.id !== 'halo-fields' && region.id !== 'sundered-spires') || region.title !== REGIONS[region.id].title;
    if (region.name === 'Hollow Court') {
      zone = region.name;
      hudZone = region.title;
    } else if (outer) {
      zone = region.name;
      hudZone = region.title;
      if (!this.announcedRegions.has(region.name)) {
        this.announcedRegions.add(region.name);
        this.showBanner('Entering', region.title, region.sub, 4200);
      }
    } else if (Math.max(Math.abs(player.x), Math.abs(player.z)) > 126) {
      // The green land between the valley and its neighbours.
    } else if ((player.y ?? 0) > 24 || Math.hypot(player.x, player.z) > 72) {
      zone = 'Sundered Spires';
      hudZone = 'The Sundered Spires';
    } else if (player.z < -48) {
      zone = 'Crownless Arch';
      hudZone = 'The Crownless Arch';
    } else if (player.z > 22) {
      zone = 'Pilgrim’s Meadow';
      hudZone = 'Pilgrim’s Meadow';
    } else if (player.x > 26 && player.z < 4) {
      zone = 'Tidefall';
      hudZone = 'Tidefall';
    } else if (player.x < -32) {
      zone = 'Great Tree';
      hudZone = 'The Great Tree';
    }
    setText(this.minimapZone, zone);
    if (this.lastHudZone !== hudZone) {
      this.lastHudZone = hudZone;
      this.hudZone.textContent = hudZone;
      this.hudZone.classList.remove('is-shifting');
      void this.hudZone.offsetWidth;
      this.hudZone.classList.add('is-shifting');
      window.clearTimeout(this.zoneShiftTimer);
      this.zoneShiftTimer = window.setTimeout(
        () => this.hudZone.classList.remove('is-shifting'),
        700,
      );
    }
    setText(this.hudTime, 'Golden hour · Vael');
  }

  formatElapsed(seconds: number): string {
    return formatTime(seconds);
  }

  rarityMeta(rarity: Rarity): (typeof RARITY_META)[Rarity] {
    return RARITY_META[rarity];
  }
}
