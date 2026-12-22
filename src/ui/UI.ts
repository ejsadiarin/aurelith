import { FAMILY, FOCUS_BONUS, SCHOOL_NAMES, requirementLabel } from '../game/builds';
import { BUFF_ARTS, SKILL_ARTS, SKILL_SLOTS, SLOT_ACTIONS, ULTIMATES, isUltimate, type LoadoutArt, type UltimateId } from '../game/loadout';

/** #57: default key chip per loadout slot (7 skills, 3 buffs) until bindings arrive. */
const SLOT_KEYS = ['Q', 'E', 'R', 'F', 'Z', 'X', 'C', '1', '2', '3'];
import { CHARGE_THRESHOLD, type ChargeSpell } from '../game/aimShapes';
import portraitMage from '../assets/seraphine-bust.webp';
import portraitWarrior from '../assets/seraphine-warrior-bust.webp';
import portraitRanger from '../assets/seraphine-ranger-bust.webp';
import portraitElianMage from '../assets/elian-mage-bust.webp';
import portraitElianWarrior from '../assets/elian-warrior-bust.webp';
import portraitElianRanger from '../assets/elian-ranger-bust.webp';
import fullSeraphine from '../assets/seraphine-full.webp';
import fullElian from '../assets/elian-full.webp';
import type { Enemy } from '../game/Enemies';
import type { Vector3 } from 'three';
import { regionAt, type RegionId } from '../world/regions';
import {
  RARITIES,
  RARITY_META,
  ARMOURY,
  SLOT_META,
  itemTraits,
  SPELLS,
  TIDAL_FORMS,
  itemScore,
  statLines,
} from '../game/content';
import type { Pilgrim } from '../game/Pilgrim';
import { BackpackView } from './Backpack';
import { CLASS_ORDER, HERO_CLASSES } from '../game/classes';
import { HEROES, HERO_ORDER } from '../game/heroes';
import {
  ROOT_POS,
  SKILL_LINKS,
  SKILL_NODES,
  canUnlockSkill,
  skillById,
} from '../game/skills';
import type {
  ClassId,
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

/** #80: the cards are starting outfits, not classes: anything can be worn later. */
const OUTFIT_ROLES: Record<ClassId, string> = { mage: 'Staff', warrior: 'Sword & shield', ranger: 'Bow' };
const OUTFITS: Record<ClassId, string> = {
  mage: 'Staff · robe of Solar, Frost, Storm',
  warrior: 'Longsword · shield · medium armour',
  ranger: 'Bow · light armour',
};

const HERO_PORTRAITS: Record<HeroId, Record<ClassId, string>> = {
  seraphine: { mage: portraitMage, warrior: portraitWarrior, ranger: portraitRanger },
  elian: { mage: portraitElianMage, warrior: portraitElianWarrior, ranger: portraitElianRanger },
};

const HERO_FULL: Record<HeroId, string> = {
  seraphine: fullSeraphine,
  elian: fullElian,
};

export interface QuestState {
  lit: Record<ShrineId, boolean>;
  activeShrine: ShrineId | null;
  bossAvailable: boolean;
  bossActive: boolean;
  bossDefeated: boolean;
  sandbox: boolean;
}

export interface TargetInfo {
  name: string;
  hp: number;
  maxHp: number;
  kind: 'wisp' | 'golem' | 'warden' | 'husk' | 'archer' | 'flyer' | 'dummy';
  level: number;
}

export interface UICallbacks {
  onClassChosen: (classId: ClassId, heroId: HeroId, sandbox: boolean) => void;
  onContinue: () => void;
  /** Title-screen "Training Grounds" (#7). */
  onTraining: (heroId: HeroId) => void;
  onSpell: (spell: SpellId) => void;
  onInteract: () => void;
  onRespawn: () => void;
  onVictoryContinue: () => void;
  onToggleMute: () => void;
  onDash: () => void;
  onJump: () => void;
  onTidalForm: (index: number) => void;
  onTidalExit: () => void;
  onPanelOpened: (panel: PanelName) => void;
  onPanelClosed: () => void;
  onReturnToTitle: () => void;
  onAutoEquipChanged: (value: boolean) => void;
  onEquipItem: (itemId: string) => void;
  onDiscardItem: (itemId: string) => void;
  /** #58: drink a consumable stack from the backpack (by bag uid). */
  onUseItem: (uid: string) => void;
  /** #58: sort the backpack. */
  onSortBag: () => void;
  onUnlockSkill: (skillId: SkillId) => void;
  /** #25: put an art in an art slot (0–5 = keys 5–0). */
  onLoadout: (slot: number, art: SpellId) => void;
  /** #26: equip an Ultimate. */
  onUltimate: (id: UltimateId) => void;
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

function setText(element: HTMLElement | null, value: string): void {
  if (element && element.textContent !== value) element.textContent = value;
}

export class UI {
  private callbacks: UICallbacks;
  private pilgrim: Pilgrim | null = null;
  private minimap: Minimap | null = null;
  private openPanelName: PanelName | null = null;
  private selectedSkill: SkillId | null = null;
  private quest: QuestState = {
    lit: { verdant: false, tide: false, sun: false },
    activeShrine: null,
    bossAvailable: false,
    bossActive: false,
    bossDefeated: false,
    sandbox: false,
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
  private readonly wardMeter = byId('ward-meter');
  private readonly wardTime = byId('ward-time');
  private readonly wardFill = byId('ward-fill');
  private readonly chargeMeter = byId('charge-meter');
  private readonly chargeName = byId('charge-name');
  private readonly chargeHint = byId('charge-hint');
  private readonly chargeFill = byId('charge-fill');
  private readonly chargeMark = byId('charge-mark');
  private readonly tidalPanel = byId('tidal-panel');
  private readonly tidalTimer = byId('tidal-timer');
  private readonly tidalForms = byId('tidal-forms');
  private readonly tidalRelease = byId<HTMLButtonElement>('tidal-release');
  private readonly tidalReadout = byId('tidal-readout');
  private readonly hudTitle = byId('hud-title');
  private readonly journalPath = byId('journal-path');
  private readonly hpFill = byId('hud-hp-fill');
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
  private readonly targetName = byId('target-name-ui');
  private readonly targetLevel = byId('target-level-ui');
  private readonly targetFill = byId('target-hp-fill');
  private readonly targetHpText = byId('target-hp-text');
  private readonly targetThreat = byId('target-threat');
  private readonly hotbarObjective = byId('hotbar-objective');
  private readonly interaction = byId('interaction-prompt');
  private readonly interactionText = byId('interaction-text');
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
  private readonly announcedRegions = new Set<RegionId>();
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
  private tidalButtons: HTMLButtonElement[] = [];
  private tidalCds: HTMLElement[] = [];
  private lastTidalRemaining = -1;
  private lastTidalCooldowns: number[] = [];
  private hudIdleTimer = 0;
  private hudInCombat = false;
  private lastFlightSpeed = -1;
  private lastFlightAltitude = -1;
  private lastFlightState = '';
  private lastWardTime = -1;

  constructor(callbacks: UICallbacks) {
    this.callbacks = callbacks;
    for (const byClass of Object.values(HERO_PORTRAITS)) {
      for (const url of Object.values(byClass)) {
        const image = new Image();
        image.decoding = 'async';
        image.src = url;
      }
    }
    this.portraitImage.src = portraitMage;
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
    this.buildTidalForms();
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
    if (this.openPanelName === 'skills') this.renderLoadout();
  }

  /** #25/#57: show the loadout in the 7 skill and 3 buff slots (icon, tooltip, cooldown sweep). */
  setLoadout(loadout: readonly SpellId[]): void {
    for (const slot of this.spellSlots) {
      if (slot.dataset.slot === undefined) continue;
      const index = Number(slot.dataset.slot);
      const art = loadout[index];
      if (!art || slot.dataset.spell === art) continue;
      const meta = SPELLS[art];
      slot.dataset.spell = art;
      slot.querySelector('.slot-icon use')?.setAttribute('href', `#${meta.glyph}`);
      const name = slot.querySelector('.slot-name');
      if (name) name.textContent = meta.name;
      const key = this.keyLabels[SLOT_ACTIONS[index]] ?? SLOT_KEYS[index];
      slot.title = `${meta.name} — ${key}`;
      slot.setAttribute('aria-label', `${meta.name}, key ${key}`);
      const cd = slot.querySelector<HTMLElement>('.slot-cd');
      if (cd) {
        cd.style.background = 'transparent';
        cd.dataset.cd = '';
      }
    }
    this.slotCdRatio.clear();
    this.cacheHotbarRefs();
    if (this.pilgrim) this.updateHotbarStates(this.pilgrim);
    if (this.openPanelName === 'skills') this.renderLoadout();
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
    this.tidalCds = this.tidalButtons.map((button) => button.querySelector<HTMLElement>('.tidal-cd') as HTMLElement);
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

  setPilgrim(pilgrim: Pilgrim): void {
    this.pilgrim = pilgrim;
    this.selectedHero = pilgrim.heroId;
    this.sandboxChoice = pilgrim.sandbox;
    this.autoEquipToggle.checked = pilgrim.autoEquip;
    this.applyClassIdentity();
  }

  /** #80: the worn weapon changed: portrait, basic attack, hotbar locks and open sheets. */
  refreshBuild(): void {
    if (!this.pilgrim) return;
    this.applyClassIdentity();
    this.setLoadout(this.pilgrim.loadout);
    this.updateHotbarStates(this.pilgrim);
    this.refreshPanels();
  }

  private applyClassIdentity(): void {
    if (!this.pilgrim) return;
    const cls = HERO_CLASSES[this.pilgrim.classId];
    const hero = HEROES[this.pilgrim.heroId];
    this.hudName.textContent = hero.name;
    this.journalHeroName.textContent = hero.name;
    this.hudTitle.textContent = cls.name;
    this.hudTitle.title = `${hero.name} · ${cls.role} · ${cls.epithet}`;
    this.journalPath.textContent = `Path · ${cls.name} — ${cls.role}`;
    this.vitalsPanel.classList.toggle('sandbox', this.pilgrim.sandbox);
    this.portraitImage.src = HERO_PORTRAITS[this.pilgrim.heroId][this.pilgrim.classId];
    this.portraitImage.alt = `${hero.name}, ${cls.name} portrait`;
    document.documentElement.style.setProperty('--class-accent', cls.accent);
    document.documentElement.style.setProperty('--class-accent-rgb', cls.accentRgb);
    document.documentElement.style.setProperty('--hero-accent', hero.accent);
    document.documentElement.style.setProperty('--hero-full', `url('${HERO_FULL[this.pilgrim.heroId]}')`);
    const basic = this.spellSlots.find((slot) => slot.dataset.spell === 'bolt');
    if (basic) {
      basic.style.setProperty('--school', cls.accent);
      basic.style.setProperty('--school-soft', `rgba(${cls.accentRgb}, 0.16)`);
      basic.title = `${cls.basicName} — click a Hollow`;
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
    this.applyHeroArt();
    this.classScreen.classList.remove('hidden');
    void this.classScreen.offsetWidth;
    this.classScreen.classList.add('is-visible');
    document.body.classList.add('class-select-open');
    window.setTimeout(() => {
      this.classGrid.querySelector<HTMLButtonElement>('.class-card')?.focus({ preventScroll: true });
    }, 80);
  }

  hideClassSelect(immediate = false): void {
    this.classScreen.classList.remove('is-visible');
    document.body.classList.remove('class-select-open');
    window.clearTimeout(this.classHideTimer);
    if (immediate) {
      this.classScreen.classList.add('hidden');
      return;
    }
    this.classHideTimer = window.setTimeout(() => {
      if (!document.body.classList.contains('class-select-open')) {
        this.classScreen.classList.add('hidden');
      }
    }, 380);
  }

  private buildClassSelect(): void {
    this.classGrid.innerHTML = CLASS_ORDER.map((id) => {
      const cls = HERO_CLASSES[id];
      return `<button class="class-card" type="button" data-class="${id}" style="--class-accent:${cls.accent};--class-accent-rgb:${cls.accentRgb};--class-art:url('${HERO_PORTRAITS[this.selectedHero][id]}')">
        <span class="class-card-glow"></span>
        <span class="class-art" aria-hidden="true"></span>
        <span class="class-emblem"><svg><use href="#${cls.glyph}"></use></svg></span>
        <span class="class-role">${OUTFIT_ROLES[id]}</span>
        <span class="class-name">${cls.name}</span>
        <span class="class-epithet">${cls.epithet}</span>
        <span class="class-description">${cls.description}</span>
        <span class="class-starting">Outfit · ${OUTFITS[id]}</span>
        <span class="class-traits">${cls.traits.map((trait) => `<span>✦ ${trait}</span>`).join('')}</span>
        <span class="class-starting">First light · ${cls.startingSkills.map((skill) => skillById(skill)?.name ?? skill).join(' · ')}</span>
        <span class="class-flavor">“${cls.flavor}”</span>
        <span class="class-choose">Take this path <svg><use href="#i-arrow"></use></svg></span>
      </button>`;
    }).join('');
    for (const card of this.classGrid.querySelectorAll<HTMLButtonElement>('.class-card')) {
      card.addEventListener('click', () => {
        const id = card.dataset.class as ClassId | undefined;
        if (!id) return;
        this.sandboxChoice = this.sandboxToggle.checked;
        this.hideClassSelect();
        this.callbacks.onClassChosen(id, this.selectedHero, this.sandboxChoice);
      });
    }
    this.buildHeroChoice();
    this.classBack.addEventListener('click', () => {
      this.hideClassSelect();
    });
  }

  private buildHeroChoice(): void {
    this.heroChoice.innerHTML = HERO_ORDER.map((id) => {
      const hero = HEROES[id];
      return `<button class="hero-option" type="button" data-hero="${id}" aria-pressed="false" style="--hero-accent:${hero.accent};--hero-accent-rgb:${hero.accentRgb}">
        <span class="hero-portrait" style="background-image:url('${HERO_PORTRAITS[id].mage}')"></span>
        <span class="hero-copy"><strong>${hero.name}</strong><small>${hero.tagline}</small></span>
      </button>`;
    }).join('');
    for (const button of this.heroChoice.querySelectorAll<HTMLButtonElement>('.hero-option')) {
      button.addEventListener('click', () => {
        const id = button.dataset.hero as HeroId | undefined;
        if (id) this.selectHero(id);
      });
    }
    this.updateHeroChoice();
  }

  private selectHero(hero: HeroId): void {
    this.selectedHero = hero;
    this.updateHeroChoice();
    this.applyHeroArt();
  }

  private updateHeroChoice(): void {
    for (const button of this.heroChoice.querySelectorAll<HTMLButtonElement>('.hero-option')) {
      const active = button.dataset.hero === this.selectedHero;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  }

  private setSandboxChoice(value: boolean): void {
    this.sandboxToggle.checked = value;
    this.sandboxLabel?.classList.toggle('is-on', value);
  }

  private applyHeroArt(): void {
    for (const card of this.classGrid.querySelectorAll<HTMLButtonElement>('.class-card')) {
      const id = card.dataset.class as ClassId | undefined;
      if (!id) continue;
      card.style.setProperty('--class-art', `url('${HERO_PORTRAITS[this.selectedHero][id]}')`);
    }
  }

  attachMinimap(locations: MapLocations): void {
    this.minimap = new Minimap(this.minimapCanvas, locations);
  }

  hideBoot(): void {
    document.body.classList.remove('is-loading');
    document.body.classList.add('is-ready');
    this.bootScreen.classList.add('is-gone');
  }

  showTitle(hasSave: boolean, save: SaveData | null = null, completed = save?.bossDefeated ?? false): void {
    this.hasSave = hasSave;
    this.selectedHero = save?.heroId === 'elian' ? 'elian' : 'seraphine';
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
      const pathName = save.classId && HERO_CLASSES[save.classId]
        ? HERO_CLASSES[save.classId].name
        : 'Dawnsworn';
      const heroName = HEROES[save.heroId === 'elian' ? 'elian' : 'seraphine'].name;
      const prefix = save.sandbox ? 'Sandbox · ' : '';
      this.titleSaveNote.textContent = save.bossDefeated
        ? `${prefix}${heroName} · ${pathName} · Level ${save.level ?? 1} · The dawn remembers`
        : `${prefix}${heroName} · ${pathName} · Level ${save.level ?? 1} · ${lit} of 3 Halo Stones · ${minutes} min`;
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
    this.setWard(null);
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
  private tidalKeyLabels = ['Q', 'E', 'R', 'F', 'Z', 'X', 'C', '1', '2', '3', '4'];

  registerOverlay(overlay: { isOpen: () => boolean; close: () => void }): void {
    this.overlays.push(overlay);
  }

  /** Settings → Damage numbers (#9). */
  setDamageNumberMode(mode: 'off' | 'on' | 'merged'): void {
    this.damageNumberMode = mode;
  }

  /** Settings → Minimap size (#9). */
  setMinimapSize(size: 'small' | 'medium' | 'large'): void {
    const px = size === 'small' ? 96 : size === 'large' ? 168 : 128;
    document.documentElement.style.setProperty('--minimap-size', `${px}px`);
  }

  /** Rebinding (#9): refresh every hotbar and Tidal key chip and tooltip. */
  setKeyLabels(spells: Partial<Record<string, string>>, tidal: string[]): void {
    this.keyLabels = { ...spells };
    document.querySelectorAll<HTMLButtonElement>('.spell-slot[data-spell]').forEach((slot) => {
      // #25: an art slot shows its slot action's key, whatever art it holds.
      const slotIndex = slot.dataset.slot !== undefined ? Number(slot.dataset.slot) : -1;
      const label = spells[slotIndex >= 0 ? SLOT_ACTIONS[slotIndex] : (slot.dataset.spell ?? '')];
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
    if (spells.tidalRelease) {
      // #63: the stance's own release key.
      const chip = this.tidalRelease.querySelector('kbd');
      if (chip) chip.textContent = spells.tidalRelease;
      this.tidalRelease.title = `Release the stance — ${spells.tidalRelease}`;
    }
    this.tidalKeyLabels = tidal.slice();
    this.tidalButtons.forEach((button, index) => {
      const chip = button.querySelector('.tidal-key');
      if (chip && tidal[index]) chip.textContent = tidal[index];
    });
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
    if (!this.spellTooltip || !this.pilgrim) return;
    const spell = button.dataset.spell as SpellId;
    const cls = this.pilgrim.heroClass;
    const meta = spell === 'bolt'
      ? {
          name: cls.basicName,
          cost: 0,
          cooldown: cls.basicCooldown,
          school: cls.role,
          description: cls.basicDescription,
          glyph: cls.basicGlyph,
          requiresSkill: undefined,
        }
      : SPELLS[spell];
    if (!meta) return;
    const unlocked = this.pilgrim.abilityUnlocked(spell);
    const cooldown = this.pilgrim.cooldowns[spell];
    const rect = button.getBoundingClientRect();
    const stateText = !unlocked
      ? meta.requiresSkill
        ? 'Kindle this star in the Constellation.'
        : 'Not yet attuned.'
      : cooldown > 0.05
        ? `Recovering · ${cooldown.toFixed(1)}s`
        : meta.cost > 0 && this.pilgrim.mana < meta.cost
          ? 'Not enough Focus.'
          : 'Ready.';
    this.spellTooltip.innerHTML = `
      <p class="tt-school">${meta.school.toUpperCase()} · ${meta.cost > 0 ? `${meta.cost} FOCUS` : 'NO COST'}</p>
      <h4>${meta.name}</h4>
      <p class="tt-description">${meta.description}</p>
      <div class="tt-foot"><span>${unlocked ? 'ATTUNED' : 'DORMANT'}</span><span>${stateText}</span></div>`;
    const halfWidth = 142;
    const center = Math.min(
      window.innerWidth - halfWidth,
      Math.max(halfWidth, rect.left + rect.width / 2),
    );
    this.spellTooltip.style.left = `${center}px`;
    this.spellTooltip.style.top = `${rect.top - 14}px`;
    this.spellTooltip.classList.toggle('is-locked', !unlocked);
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
    this.btnTraining.addEventListener('click', () => this.callbacks.onTraining(this.selectedHero));
    this.btnTitleSound.addEventListener('click', () => this.callbacks.onToggleMute());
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
      button.addEventListener('mouseenter', () => this.showSpellTooltip(button));
      button.addEventListener('focus', () => this.showSpellTooltip(button));
      button.addEventListener('mouseleave', () => this.hideSpellTooltip());
      button.addEventListener('blur', () => this.hideSpellTooltip());
    });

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
      byId('btn-bag-sort'),
      {
        onEquip: (uid) => this.callbacks.onEquipItem(uid),
        onUse: (uid) => this.callbacks.onUseItem(uid),
        onDiscard: (uid) => this.callbacks.onDiscardItem(uid),
        onSort: () => this.callbacks.onSortBag(),
      },
    );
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
      button.dataset.skill = node.id;
      button.style.left = `${(node.x / 1000) * 100}%`;
      button.style.top = `${(node.y / 620) * 100}%`;
      button.innerHTML = `
        <span class="node-halo"></span>
        <span class="node-ring">
          <svg><use href="#${node.glyph}"></use></svg>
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
    if (!this.pilgrim) return;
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
      this.hpFill.style.width = `${hpPercent}%`;
      this.lastHpPercent = hpPercent;
    }
    if (this.lastMpPercent !== mpPercent) {
      this.mpFill.style.width = `${mpPercent}%`;
      this.lastMpPercent = mpPercent;
    }
    if (this.lastXpPercent !== xpPercent) {
      this.xpFill.style.width = `${xpPercent}%`;
      this.xpRing.style.strokeDashoffset = `${(100 - xpPercent).toFixed(2)}`;
      this.lastXpPercent = xpPercent;
    }
    const hpLabel = pilgrim.shield
      ? `${Math.ceil(pilgrim.hp)} / ${pilgrim.stats.maxHp} · ${Math.ceil(pilgrim.shield)} shield`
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
      slot.classList.toggle('locked', !unlocked);
      // #80: a slotted art the worn gear cannot use says why.
      const need = (!unlocked && pilgrim.kindled(spellId) && pilgrim.needFor(spellId)) || '';
      if ((slot.dataset.need ?? '') !== need) {
        slot.dataset.need = need;
        slot.title = need ? `${meta.name} — ${need}` : meta.name;
      }
      slot.classList.remove('no-mana');
      const cd = this.slotCds.get(spellId);
      if (!unlocked) {
        if (cd) {
          cd.style.background = 'transparent';
          cd.dataset.cd = '';
        }
        this.slotCdRatio.set(spellId, 0);
        this.spellReady.set(spellId, false);
        continue;
      }
      if (pilgrim.cooldowns[spellId] > 0.02) {
        const baseCooldown = spellId === 'bolt' ? pilgrim.basicCooldown : meta.cooldown;
        const effectiveCooldown = Math.max(0.1, baseCooldown * (1 - pilgrim.stats.cooldownReduction));
        const ratio = Math.max(0, Math.min(1, pilgrim.cooldowns[spellId] / effectiveCooldown));
        const rounded = Math.round(ratio * 100) / 100;
        if (cd && this.slotCdRatio.get(spellId) !== rounded) {
          this.slotCdRatio.set(spellId, rounded);
          cd.style.background = `conic-gradient(rgba(4, 14, 17, .8) ${rounded * 360}deg, transparent 0deg)`;
        }
        const label = pilgrim.cooldowns[spellId] >= 1
          ? String(Math.ceil(pilgrim.cooldowns[spellId]))
          : pilgrim.cooldowns[spellId].toFixed(1);
        if (cd && this.slotCdLabel.get(spellId) !== label) {
          this.slotCdLabel.set(spellId, label);
          cd.dataset.cd = label;
        }
        slot.classList.add('cooling');
      } else {
        if (cd && this.slotCdRatio.get(spellId) !== 0) {
          this.slotCdRatio.set(spellId, 0);
          this.slotCdLabel.set(spellId, '');
          cd.style.background = 'transparent';
          cd.dataset.cd = '';
        }
        slot.classList.remove('cooling');
        if (meta.cost > 0 && pilgrim.mana < meta.cost) slot.classList.add('no-mana');
      }

      const ready =
        pilgrim.cooldowns[spellId] <= 0.02 &&
        (meta.cost === 0 || pilgrim.mana >= meta.cost);
      const wasReady = this.spellReady.get(spellId);
      if (wasReady === false && ready) {
        slot.classList.remove('ready-pulse');
        void slot.offsetWidth;
        slot.classList.add('ready-pulse');
        window.setTimeout(() => slot.classList.remove('ready-pulse'), 520);
      }
      this.spellReady.set(spellId, ready);
    }
  }

  pulseSpell(spell: SpellId): void {
    const slot = this.spellSlotsById.get(spell) ?? document.querySelector<HTMLElement>(`.spell-slot[data-spell="${spell}"]`);
    if (!slot) return;
    slot.classList.remove('cast-pulse');
    void slot.offsetWidth;
    slot.classList.add('cast-pulse');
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
      const ratio = Math.max(0, Math.min(1, value / 0.5));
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

  setWard(state: { remaining: number; ratio: number } | null): void {
    const active = Boolean(state);
    this.wardMeter.classList.toggle('hidden', !active);
    if (!state) {
      this.lastWardTime = -1;
      return;
    }
    const rounded = Math.ceil(state.remaining * 10) / 10;
    if (rounded !== this.lastWardTime) {
      this.lastWardTime = rounded;
      this.wardTime.textContent = `${rounded.toFixed(1)}s`;
    }
    this.wardFill.style.transform = `scaleX(${Math.max(0, Math.min(1, state.ratio)).toFixed(3)})`;
    this.wardMeter.classList.toggle('is-low', state.ratio < 0.28);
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

  pulseTidalForm(index: number): void {
    const button = this.tidalButtons[index];
    if (!button) return;
    button.classList.remove('cast-pulse');
    void button.offsetWidth;
    button.classList.add('cast-pulse');
    window.setTimeout(() => button.classList.remove('cast-pulse'), 420);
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

  setTidalMode(
    active: boolean,
    remaining: number,
    cooldowns: readonly number[],
    totals: readonly number[],
  ): void {
    document.body.classList.toggle('tidal-active', active);
    this.tidalPanel.classList.toggle('hidden', !active);
    if (!active) {
      this.lastTidalRemaining = -1;
      this.lastTidalCooldowns.length = 0;
      for (let i = 0; i < this.tidalButtons.length; i += 1) {
        const button = this.tidalButtons[i];
        button.classList.remove('cooling', 'no-mana', 'cast-pulse');
        const cd = this.tidalCds[i];
        if (cd) cd.textContent = '';
      }
      return;
    }
    const rounded = Math.ceil(remaining * 10) / 10;
    if (rounded !== this.lastTidalRemaining) {
      this.lastTidalRemaining = rounded;
      this.tidalTimer.textContent = `${rounded.toFixed(1)}s`;
      this.tidalPanel.classList.toggle('is-fading', remaining < 5);
    }
    for (let i = 0; i < this.tidalButtons.length; i++) {
      const remainingTime = cooldowns[i] ?? 0;
      const total = totals[i] ?? 1;
      const ratio = total > 0 ? Math.max(0, Math.min(1, remainingTime / total)) : 0;
      const button = this.tidalButtons[i];
      const cost = TIDAL_FORMS[i]?.cost ?? 0;
      button.classList.toggle('no-mana', Boolean(this.pilgrim && this.pilgrim.mana < cost));
      if (Math.abs((this.lastTidalCooldowns[i] ?? -1) - ratio) < 0.01) continue;
      this.lastTidalCooldowns[i] = ratio;
      button.classList.toggle('cooling', ratio > 0.01);
      const cd = this.tidalCds[i];
      if (cd) {
        cd.textContent = ratio > 0.01 ? remainingTime.toFixed(1) : '';
      }
    }
  }

  /** Build the eleven Water Form buttons once; visibility is driven by setTidalMode. */
  private buildTidalForms(): void {
    const keys = this.tidalKeyLabels;
    this.tidalForms.innerHTML = TIDAL_FORMS.map(
      (form, index) => `<button class="tidal-form" type="button" data-form="${index}" data-ui title="${form.name} — ${form.description} · ${form.cost} Focus · ${form.cooldown}s cooldown" aria-label="${form.name}, key ${keys[index]}">
        <span class="tidal-key">${keys[index]}</span>
        <span class="tidal-glyph"><svg><use href="#i-tide-${index + 1}"></use></svg></span>
        <span class="tidal-name">${form.shortName}</span>
        <span class="tidal-cd"></span>
      </button>`,
    ).join('');
    this.tidalRelease.addEventListener('click', () => this.callbacks.onTidalExit());
    this.tidalButtons = Array.from(this.tidalForms.querySelectorAll<HTMLButtonElement>('.tidal-form'));
    for (const button of this.tidalButtons) {
      const index = Number(button.dataset.form);
      const describe = (): void => {
        const form = TIDAL_FORMS[index];
        if (form) this.tidalReadout.textContent = `${form.name} — ${form.description}`;
      };
      button.addEventListener('pointerenter', describe);
      button.addEventListener('focus', describe);
      button.addEventListener('pointerleave', () => {
        this.tidalReadout.textContent = 'Hover a Form to read its technique.';
      });
      button.addEventListener('blur', () => {
        this.tidalReadout.textContent = 'Hover a Form to read its technique.';
      });
      button.addEventListener('click', () => {
        if (Number.isFinite(index)) this.callbacks.onTidalForm(index);
      });
    }
  }

  setTarget(target: TargetInfo | null): void {
    if (!target || target.kind === 'warden') {
      this.clearTargetUI();
      return;
    }
    const kindLabel =
      target.kind === 'dummy'
        ? 'TRAINING DUMMY'
        : target.kind === 'golem' || target.name === 'Hollow Vanguard'
          ? 'ELITE HOLLOW'
          : 'HOLLOW';
    const threat =
      target.hp / target.maxHp < 0.3
        ? 'NEAR UNMADE'
        : target.kind === 'golem'
          ? 'STONE-BOUND'
          : target.kind === 'husk'
            ? 'BONE-BOUND'
            : target.kind === 'flyer'
              ? 'ASH-WINGED'
              : 'AETHER-THIN';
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
      this.targetLevel.textContent = `LV ${target.level}`;
    }
    setText(this.targetThreat, threat);
    const hpChanged = this.lastTargetHp !== Math.ceil(hp);
    if (hpChanged) {
      this.lastTargetHp = Math.ceil(hp);
      this.targetHpText.textContent = `${Math.ceil(hp)} / ${Math.ceil(target.maxHp)}`;
      this.targetFill.style.width = `${Math.max(0, Math.min(1, hp / target.maxHp)) * 100}%`;
    }
    this.targetUi.classList.toggle('is-low', hp / target.maxHp < 0.3);
    const basic = this.spellSlots.find((slot) => slot.dataset.spell === 'bolt');
    basic?.classList.add('has-mark');
  }

  private clearTargetUI(): void {
    const basic = this.spellSlots.find((slot) => slot.dataset.spell === 'bolt');
    basic?.classList.remove('has-mark');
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

  setInteraction(label: string | null): void {
    if (!label || this.openPanelName) {
      this.interaction.classList.add('hidden');
      return;
    }
    this.interactionText.textContent = label;
    this.interaction.classList.remove('hidden');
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
        ratio < 0.34 ? 'The dark is wearing thin.' : 'Keeper of the Crownless Arch';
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
      point.y += entry.age * 1.25 + Math.sin(entry.age * 2.8) * 0.18;
      const screen = project(point);
      if (!screen) {
        entry.el.style.opacity = '0';
        continue;
      }
      const size = Math.min(1.75, 0.92 + Math.log10(entry.amount + 1) * 0.22);
      const fade = Math.min(1, (entry.life - entry.age) / 0.32);
      entry.el.style.left = `${screen.x + entry.drift * entry.age}px`;
      entry.el.style.top = `${screen.y}px`;
      entry.el.style.opacity = String(fade);
      entry.el.style.transform = `translate(-50%, -50%) scale(${size.toFixed(2)})`;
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
    void this.lootCompare.offsetWidth;
    this.lootCompare.classList.add('is-visible');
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

  private loadoutPick: LoadoutArt | null = null;
  private loadoutBound = false;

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
    if (this.loadoutBound) return;
    this.loadoutBound = true;
    const panel = byId('panel-skills');
    panel.querySelectorAll<HTMLButtonElement>('[data-skills-tab]').forEach((button) => {
      button.addEventListener('click', () => this.showSkillsTab(button.dataset.skillsTab === 'loadout' ? 'loadout' : 'stars'));
    });
    const body = byId('loadout-body');
    body.addEventListener('click', (event) => {
      const target = event.target as HTMLElement;
      const art = target.closest<HTMLElement>('[data-loadout-art]');
      if (art && !art.classList.contains('is-locked')) {
        this.loadoutPick = art.dataset.loadoutArt as LoadoutArt;
        this.renderLoadout();
        return;
      }
      const ult = target.closest<HTMLElement>('[data-ultimate]');
      if (ult && !ult.classList.contains('is-locked') && isUltimate(ult.dataset.ultimate ?? '')) {
        this.callbacks.onUltimate(ult.dataset.ultimate as UltimateId);
        return;
      }
      const slot = target.closest<HTMLElement>('[data-loadout-slot]');
      if (slot && this.loadoutPick) {
        this.callbacks.onLoadout(Number(slot.dataset.loadoutSlot), this.loadoutPick);
        this.loadoutPick = null;
      }
    });
    body.addEventListener('dragstart', (event) => {
      const art = (event.target as HTMLElement).closest<HTMLElement>('[data-loadout-art]');
      if (!art || art.classList.contains('is-locked')) return;
      event.dataTransfer?.setData('text/plain', art.dataset.loadoutArt ?? '');
      this.loadoutPick = art.dataset.loadoutArt as LoadoutArt;
    });
    body.addEventListener('dragover', (event) => {
      if ((event.target as HTMLElement).closest('[data-loadout-slot]')) event.preventDefault();
    });
    body.addEventListener('drop', (event) => {
      const slot = (event.target as HTMLElement).closest<HTMLElement>('[data-loadout-slot]');
      if (!slot) return;
      event.preventDefault();
      const art = (event.dataTransfer?.getData('text/plain') || this.loadoutPick) as LoadoutArt | null;
      if (art) this.callbacks.onLoadout(Number(slot.dataset.loadoutSlot), art);
      this.loadoutPick = null;
    });
  }

  renderLoadout(): void {
    const pilgrim = this.pilgrim;
    if (!pilgrim) return;
    const body = byId('loadout-body');
    const slotButton = (art: LoadoutArt, i: number): string => {
      const meta = SPELLS[art];
      const key = this.keyLabels[SLOT_ACTIONS[i]] ?? SLOT_KEYS[i];
      const kind = i < SKILL_SLOTS ? `Skill ${i + 1}` : `Buff ${i - SKILL_SLOTS + 1}`;
      return `<button type="button" class="loadout-slot ${pilgrim.abilityUnlocked(art) ? '' : 'is-locked'}" data-loadout-slot="${i}" data-ui title="${kind} · key ${key}${pilgrim.needFor(art) ? ` · ${pilgrim.needFor(art)}` : ''}">
          <span class="slot-key">${key}</span>
          <svg><use href="#${meta.glyph}"></use></svg>
          <span class="loadout-name">${meta.name}</span>
        </button>`;
    };
    const slots = pilgrim.loadout.slice(0, SKILL_SLOTS).map((art, i) => slotButton(art, i)).join('');
    const buffSlots = pilgrim.loadout.slice(SKILL_SLOTS).map((art, i) => slotButton(art, i + SKILL_SLOTS)).join('');
    const poolButton = (art: LoadoutArt): string => {
      const meta = SPELLS[art];
      const unlocked = pilgrim.abilityUnlocked(art);
      const need = pilgrim.kindled(art) ? pilgrim.needFor(art) : null;
      const requirement = requirementLabel(art);
      const slotted = pilgrim.loadout.indexOf(art);
      const picked = this.loadoutPick === art;
      return `<button type="button" class="loadout-art ${unlocked ? '' : 'is-locked'} ${picked ? 'is-picked' : ''} ${slotted >= 0 ? 'is-slotted' : ''}" data-loadout-art="${art}" draggable="${unlocked}" data-ui title="${requirementLabel(art)} · ${unlocked ? meta.description : (need ?? 'Kindle it in the Stars view first.')}">
        <svg><use href="#${meta.glyph}"></use></svg>
        <span class="loadout-name">${meta.name}</span>
        <em>${unlocked ? (slotted >= 0 ? `key ${this.keyLabels[SLOT_ACTIONS[slotted]] ?? SLOT_KEYS[slotted]} · ${requirement}` : requirement) : (need ?? `Dormant · ${requirement}`)}</em>
      </button>`;
    };
    const pool = SKILL_ARTS.map(poolButton).join('');
    const buffPool = BUFF_ARTS.map(poolButton).join('');
    const ultKey = this.keyLabels.ultimate ?? 'T';
    const ultimates = ULTIMATES.map((id) => {
      const meta = SPELLS[id];
      const unlocked = pilgrim.abilityUnlocked(id);
      const on = pilgrim.ultimate === id;
      return `<button type="button" class="loadout-art loadout-ultimate ${unlocked ? '' : 'is-locked'} ${on ? 'is-slotted is-picked' : ''}" data-ultimate="${id}" data-ui title="${requirementLabel(id)} · ${unlocked ? meta.description : (pilgrim.kindled(id) ? pilgrim.needFor(id) : 'Kindle it in the Stars view first.')}">
        <svg><use href="#${meta.glyph}"></use></svg>
        <span class="loadout-name">${meta.name}</span>
        <em>${unlocked ? (on ? `equipped · ${ultKey}` : 'Ultimate') : ((pilgrim.kindled(id) && pilgrim.needFor(id)) || 'Dormant')}</em>
      </button>`;
    }).join('');
    body.innerHTML = `<div class="loadout-columns">
        <section>
          <p class="column-label">SKILLS · 7 SLOTS</p>
          <div class="loadout-slots">${slots}</div>
          <p class="column-label">BUFFS · 3 SLOTS</p>
          <div class="loadout-slots loadout-buffs">${buffSlots}</div>
          <p class="loadout-help">Drag a skill or buff onto a slot of its kind, or pick one and then a slot. The key stays with the slot; one already slotted swaps places.</p>
          <p class="column-label">ULTIMATE · ${ultKey} AT FULL RESONANCE</p>
          <div class="loadout-pool loadout-ultimates">${ultimates}</div>
        </section>
        <section>
          <p class="column-label">SKILLS</p>
          <div class="loadout-pool">${pool}</div>
          <p class="column-label">BUFFS</p>
          <div class="loadout-pool loadout-buff-pool">${buffPool}</div>
        </section>
      </div>`;
  }

  /** #80: what this build can use, the two builds and, in the sandbox, the armoury. */
  private buildSummary(pilgrim: Pilgrim): string {
    const profile = FAMILY[pilgrim.family];
    let can = profile.blade ? 'blade arts' : '';
    if (profile.casting) can = pilgrim.attunement.map((school) => SCHOOL_NAMES[school]).join(', ') || 'no school: find an attuned piece';
    if (!can) can = 'bow shots';
    if (pilgrim.sandbox) can = 'every art (sandbox)';
    const focus = pilgrim.focus ? ` · ${SCHOOL_NAMES[pilgrim.focus]} +${FOCUS_BONUS * 100}%` : '';
    const mastery = pilgrim.sandbox ? '' : ` · mastery ${pilgrim.masteryLevel()}`;
    const builds = ([0, 1] as const)
      .map((i) => `<button type="button" class="bag-btn${pilgrim.activeBuild === i ? ' is-primary' : ''}" data-build="${i}" data-ui title="Out of combat (${this.keyLabels.swapBuild ?? 'H'})">Build ${i ? 'B' : 'A'}</button>`)
      .join('');
    let armoury = '';
    if (pilgrim.sandbox) {
      const groups = [['weapon', 'Weapon'], ['offhand', 'Off-hand'], ['robe', 'Raiment']] as const;
      armoury = `<div class="armoury">${groups
        .map(([slot, label]) => `<select class="armoury-pick" data-armoury="${slot}" data-ui aria-label="Armoury: ${label}"><option value="">${label}…</option>${
          slot === 'weapon' ? '<option value="bare:weapon">Bare hands (runes)</option>' : slot === 'offhand' ? '<option value="bare:offhand">No off-hand</option>' : ''
        }${ARMOURY.filter((e) => e.slot === slot).map((e) => `<option value="${e.key}">${e.label}</option>`).join('')}</select>`)
        .join('')}</div>`;
    }
    return `<div class="build-summary">
      <p class="relic-slot">${profile.name}${mastery}</p>
      <p class="equipped-stats">Can use: ${can}${focus}</p>
      <div class="build-tabs">${builds}</div>
      ${armoury}
    </div>`;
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
      const build = target.closest<HTMLElement>('[data-build]');
      if (build && Number(build.dataset.build) !== this.pilgrim?.activeBuild) this.callbacks.onSwapBuild();
    });
    this.equippedList.addEventListener('change', (event) => {
      const select = (event.target as HTMLElement).closest<HTMLSelectElement>('select[data-armoury]');
      if (!select?.value) return;
      const value = select.value;
      select.blur();
      if (value === 'bare:weapon') this.callbacks.onUnequip('weapon');
      else if (value === 'bare:offhand') this.callbacks.onUnequip('offhand');
      else this.callbacks.onArmoury(value);
    });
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
          <span class="equipped-icon"><svg><use href="#${SLOT_META[slot].icon}"></use></svg></span>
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

    const spells: SpellId[] = [
      'bolt',
      'starfall',
      'nova',
      'beam',
      'mend',
      'ward',
      'zoltraak',
      'purple',
      'rasengan',
      'breath',
      'cleave',
      'thunder',
    ];
    this.attunementList.innerHTML = spells
      .map((id) => {
        const meta = SPELLS[id];
        const unlocked = pilgrim.abilityUnlocked(id);
        const need = pilgrim.kindled(id) ? pilgrim.needFor(id) : null;
        const mythic = id === 'zoltraak' || id === 'purple' || id === 'rasengan' || id === 'breath' || id === 'cleave' || id === 'thunder';
        return `<div class="attunement-row ${unlocked ? 'is-attuned' : ''} ${mythic ? 'is-mythic' : ''}">
          <span class="attune-glyph"><svg><use href="#${meta.glyph}"></use></svg></span>
          <span>${meta.name}</span>
          <em>${unlocked ? 'Ready' : (need ?? 'Dormant')}</em>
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
      <span class="detail-sigil"><svg><use href="#${node.glyph}"></use></svg></span>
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
      },
      elapsed,
    );
    const east = Math.round(player.x);
    const north = Math.round(-player.z);
    this.minimapCoords.textContent = `${north >= 0 ? 'N' : 'S'} ${Math.abs(north)} · ${east >= 0 ? 'E' : 'W'} ${Math.abs(east)}`;
    let zone = 'Halo Fields';
    let hudZone = 'The Halo Fields';
    const region = regionAt(player.x, player.z, player.y ?? 0);
    const outer = region.id !== 'halo-fields' && region.id !== 'sundered-spires';
    if (outer) {
      zone = region.name;
      hudZone = region.title;
      if (!this.announcedRegions.has(region.id)) {
        this.announcedRegions.add(region.id);
        this.showBanner('Entering', region.title, region.sub, 4200);
      }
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
