import type { WeaponFamily, Beside } from '../game/builds';
import type * as THREE from 'three';
import type { CombatEventBus } from '../core/events';
import type { EnemyManager } from '../game/Enemies';
import { DUMMY_ORDER, isDummyType, type DummyType } from '../game/Dummy';
import type { PickSlot } from '../ui/SkillPicker';
import { PARTS, partColours } from '../game/attire';
import type { Attire, HeroId } from '../game/types';
import type { RivalLevel } from '../game/ai/rival';
import { HitboxOverlay } from './HitboxOverlay';
import type { OutfitId } from '../game/looks';
import { TrainingPanel, TIME_SCALES, type Look, type OwnLook, type TrainingToggle } from './TrainingPanel';
import { TrainingStats, type TrainingSnapshot } from './TrainingStats';

export type { TrainingToggle } from './TrainingPanel';

const STORAGE_KEY = 'aurelith.training';
const TOGGLES: TrainingToggle[] = ['noCooldowns', 'infiniteFocus', 'godMode', 'hitboxes', 'freezeDummies', 'solidWorld', 'freeCleave'];
const DEFAULT_TOGGLES: Record<TrainingToggle, boolean> = {
  noCooldowns: true,
  infiniteFocus: true,
  godMode: true,
  hitboxes: false,
  freezeDummies: false,
  solidWorld: false,
  freeCleave: false,
};

/** What the Training Grounds need from the game. */
export interface TrainingHost {
  readonly events: CombatEventBus;
  readonly enemies: EnemyManager;
  readonly scene: THREE.Scene;
  heightAt(x: number, z: number): number;
  elapsed(): number;
  player(): { x: number; z: number; facing: number };
  setTimeScale(scale: number): void;
  resetWorld(): void;
  /** #231: nothing breaks. */
  holdWorld(on: boolean): void;
  /** #24: Emberwick prefabs at a point, door facing `yaw`. */
  spawnPrefab(kind: 'cottage' | 'tower' | 'trees', x: number, z: number, yaw: number): number;
  cast(ability: string): boolean;
  /** #17: audition an audio cue. */
  audition(cue: string): void;
  /** #25: write an art slot; the panel follows through `syncBuild`. */
  setLoadoutSlot(slot: number, art: string): void;
  /** #176: the popup that swaps the skill of a key, beside `anchor`. */
  pickSkill(slot: PickSlot, anchor: HTMLElement): void;
  /** #85: take a weapon in hand, in place. */
  wield(family: WeaponFamily): void;
  /** #112: weapon, bar and Ultimate of a playstyle. */
  playstyle(id: string): boolean;
  /** #176: two weapons, their keys filled. */
  pair(first: WeaponFamily, second: Beside | null): void;
  currentWeapon(): WeaponFamily;
  currentSecond(): Beside | null;
  /** #25: the art loadout (keys 5–0). */
  currentLoadout(): ReadonlyArray<string | null>;
  currentUltimate(): string | null;
  /** Who stands there, in what. */
  look(): Look;
  /** Another hero, outfit or ready-made colour; false when it could not be put on. */
  wear(hero: HeroId, attire: Attire, dye?: string): Promise<boolean>;
  /** #155: the hero the player made: their name (null: none yet), whether they stand there, and in what. */
  ownLook(): OwnLook;
  /** Be that hero; already them, or none made yet: the creator. */
  beOwn(): void;
  createOwn(): void;
  wearOutfit(outfit: OutfitId | null): void;
  /** Own colours for the parts of what is worn; null: all outfits as dyed. */
  paint(colours: ReadonlyArray<string | null> | null): void;
  exit(): void;
  /** #306: the tuning hub, in this panel's place. */
  tuning(): void;
  /** #82. */
  startDuel(style: string, level: RivalLevel): void;
  stopDuel(): void;
}

export interface TrainingStatsReport extends TrainingSnapshot {
  dummies: number;
  toggles: Record<TrainingToggle, boolean>;
  timeScale: number;
  /** Ability hit shapes currently drawn by Show hitboxes. */
  hitboxes: string[];
}

interface Persisted {
  toggles?: Partial<Record<TrainingToggle, boolean>>;
  collapsed?: boolean;
  /** Own colours, by hero and outfit. */
  colours?: Record<string, (string | null)[]>;
}

function loadPersisted(): Persisted {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Persisted) : {};
  } catch {
    return {};
  }
}

/**
 * Training Grounds controller (#7): dummies, rules, DPS meter, combat log,
 * hitbox overlay and the side panel. Owned by the Game, active only during a
 * training run (or a sandbox run when the player presses T).
 */
export class TrainingDirector {
  readonly stats = new TrainingStats();
  readonly toggles: Record<TrainingToggle, boolean>;
  private readonly panel: TrainingPanel;
  private readonly overlay: HitboxOverlay;
  private readonly unsubscribe: () => void;
  private readonly unsubscribeStatus: () => void;
  private activeFlag = false;
  private collapsed: boolean;
  private readonly colours: Record<string, (string | null)[]> = {};
  private wearing = 0;
  private renderAccumulator = 0;
  private spawnIndex = 0;
  private scale = 1;

  constructor(private readonly host: TrainingHost) {
    const persisted = loadPersisted();
    this.toggles = { ...DEFAULT_TOGGLES };
    for (const name of TOGGLES) {
      const value = persisted.toggles?.[name];
      if (typeof value === 'boolean') this.toggles[name] = value;
    }
    this.collapsed = Boolean(persisted.collapsed);
    for (const [key, list] of Object.entries(persisted.colours ?? {})) {
      if (Array.isArray(list) && list.every((c) => c === null || (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)))) this.colours[key] = list;
    }

    this.overlay = new HitboxOverlay((x, z) => host.heightAt(x, z));
    host.scene.add(this.overlay.group);
    this.overlay.group.visible = false;

    this.panel = new TrainingPanel({
      spawn: (type) => this.spawnInFront(type),
      clearDummies: () => this.host.enemies.clearDummies(),
      toggle: (name, on) => this.toggle(name, on),
      setTimeScale: (scale) => this.setTimeScale(scale),
      resetWorld: () => this.resetWorld(),
      spawnPrefab: (kind) => this.spawnPrefab(kind),
      resetStats: () => this.stats.reset(),
      cast: (ability) => this.host.cast(ability),
      audition: (cue) => this.host.audition(cue),
      setLoadoutSlot: (slot, art) => this.host.setLoadoutSlot(slot, art),
      pickSkill: (slot, anchor) => this.host.pickSkill(slot, anchor),
      wield: (family) => this.host.wield(family),
      playstyle: (id) => void this.host.playstyle(id),
      pair: (first, second) => this.host.pair(first, second),
      wear: (look) => void this.wear(look),
      beOwn: () => this.host.beOwn(),
      createOwn: () => this.host.createOwn(),
      wearOutfit: (outfit) => this.host.wearOutfit(outfit),
      paint: (part, colour, done) => this.paint(part, colour, done),
      exit: () => this.host.exit(),
      tuning: () => this.host.tuning(),
      startDuel: (style, level) => this.host.startDuel(style, level),
      stopDuel: () => this.host.stopDuel(),
      collapsedChanged: (collapsed) => {
        this.collapsed = collapsed;
        this.persist();
      },
    });
    this.panel.setCollapsed(this.collapsed);
    for (const name of TOGGLES) this.panel.setToggle(name, this.toggles[name]);

    this.unsubscribe = host.events.on('hit', (hit) => {
      if (!this.activeFlag) return;
      this.stats.record({
        t: this.host.elapsed(),
        source: hit.source,
        target: hit.target.dummy?.config.name ?? hit.target.kind,
        amount: hit.amount,
        crit: hit.crit,
        weight: hit.weight,
      });
    });
    // #77: Burning counts on the meter, under its own name.
    this.unsubscribeStatus = host.events.on('statusDamage', (e) => {
      if (this.activeFlag) this.stats.record({ t: this.host.elapsed(), source: e.status, target: e.target.dummy?.config.name ?? e.target.kind, amount: Math.round(e.amount * 10) / 10, crit: false, weight: 'light' });
    });
  }

  get active(): boolean {
    return this.activeFlag;
  }

  /** Start a session: panel visible, rules applied, meter zeroed. */
  activate(showPanel = true): void {
    if (!this.activeFlag) {
      this.activeFlag = true;
      this.stats.reset();
    }
    this.applyToggleSideEffects();
    this.syncBuild();
    this.syncLook();
    this.panel.setTimeScale(this.scale);
    if (showPanel) this.panel.setVisible(true);
    this.renderNow();
  }

  /** #82: a duel is on, or on its way. */
  syncDuel(on: boolean): void {
    this.panel.setDuel(on);
  }

  /** #85: the panel's weapon row, picker and art buttons follow what is held. */
  syncBuild(): void {
    this.panel.setWeapon(this.host.currentWeapon(), this.host.currentSecond());
    this.panel.setLoadout(this.host.currentLoadout(), this.host.currentUltimate());
  }

  /** Put on what the Outfits tab says; what it leaves out stays. A ready-made colour takes the place of one's own. */
  async wear(change: Partial<Look>): Promise<boolean> {
    const now = this.host.look();
    const { hero, attire } = { ...now, ...change };
    if (change.dye) delete this.colours[`${hero}:${attire}`];
    const turn = ++this.wearing;
    this.panel.setBusy(true);
    const worn = await this.host.wear(hero, attire, change.dye);
    // A later click has the last word.
    if (turn !== this.wearing) return worn;
    this.panel.setBusy(false);
    if (this.activeFlag) this.syncLook();
    this.persist();
    return worn;
  }

  paint(part: number, colour: string, done = true): void {
    const { hero, attire, dye } = this.host.look();
    // Parts one has not touched stay as painted in the first dye, and keep their colour of any other.
    const list = (this.colours[`${hero}:${attire}`] ??= partColours(hero, attire, dye).map((c, i) => (c === PARTS[hero][attire][i].colour ? null : c)));
    if (part < 0 || part >= list.length) return;
    list[part] = colour;
    this.syncLook();
    if (done) this.persist();
  }

  syncLook(): void {
    const look = this.host.look();
    const mine = this.host.ownLook();
    this.panel.setOwn(mine);
    if (mine.worn) return;
    const own = this.colours[`${look.hero}:${look.attire}`];
    this.host.paint(own ?? []);
    this.panel.setLook(look, own ?? null);
  }

  deactivate(): void {
    this.host.paint(null);
    this.activeFlag = false;
    this.panel.setVisible(false);
    this.overlay.setEnabled(false);
    this.host.enemies.dummiesFrozen = false;
    this.host.holdWorld(false);
    this.host.enemies.clearDummies();
    this.setTimeScale(1);
    this.stats.reset();
  }

  togglePanel(): void {
    if (!this.activeFlag) this.activate(true);
    else this.panel.setVisible(!this.panel.visible);
  }

  /** #306: out of the way of the hub, and back. */
  showPanel(visible: boolean): void {
    this.panel.setVisible(visible && this.activeFlag);
  }

  get panelVisible(): boolean {
    return this.panel.visible;
  }

  toggle(name: TrainingToggle, on: boolean): void {
    this.toggles[name] = on;
    this.panel.setToggle(name, on);
    // What is broken already is put back as the rule comes on.
    if (name === 'solidWorld' && on && this.activeFlag) this.resetWorld();
    this.applyToggleSideEffects();
    this.persist();
  }

  setTimeScale(scale: number): void {
    const allowed = TIME_SCALES.find((value) => Math.abs(value - scale) < 1e-3);
    this.scale = allowed ?? Math.min(1, Math.max(0.05, scale));
    this.panel.setTimeScale(this.scale);
    this.host.setTimeScale(this.scale);
  }

  get timeScale(): number {
    return this.scale;
  }

  resetWorld(): void {
    this.host.resetWorld();
  }

  /** #24: a cottage, the watchtower or a tree row 14 m ahead, facing the hero. */
  spawnPrefab(kind: 'cottage' | 'tower' | 'trees'): number {
    const player = this.host.player();
    const distance = kind === 'tower' ? 16 : 13;
    const x = player.x + Math.sin(player.facing) * distance;
    const z = player.z + Math.cos(player.facing) * distance;
    return this.host.spawnPrefab(kind, x, z, player.facing + Math.PI);
  }

  /** Spawn at an explicit point (debug API) or in front of the hero. */
  spawn(type: DummyType, x?: number, z?: number): number[] {
    if (!isDummyType(type)) return [];
    if (x === undefined || z === undefined) return this.spawnInFront(type);
    return this.host.enemies.spawnDummy(type, x, z).map((enemy) => enemy.id);
  }

  spawnAll(): number[] {
    const ids: number[] = [];
    for (const type of DUMMY_ORDER) ids.push(...this.spawnInFront(type));
    return ids;
  }

  private spawnInFront(type: DummyType): number[] {
    const player = this.host.player();
    const distance = type === 'colossus' ? 13 : type === 'swarm' ? 10 : 7;
    // Fan repeated spawns across the view instead of stacking them.
    const lanes = [0, -1, 1, -2, 2, -3, 3];
    const lane = lanes[this.spawnIndex % lanes.length];
    this.spawnIndex += 1;
    const side = player.facing + Math.PI / 2;
    const x = player.x + Math.sin(player.facing) * distance + Math.sin(side) * lane * 3.2;
    const z = player.z + Math.cos(player.facing) * distance + Math.cos(side) * lane * 3.2;
    return this.host.enemies.spawnDummy(type, x, z).map((enemy) => enemy.id);
  }

  private applyToggleSideEffects(): void {
    this.overlay.setEnabled(this.activeFlag && this.toggles.hitboxes);
    this.host.enemies.dummiesFrozen = this.activeFlag && this.toggles.freezeDummies;
    this.host.holdWorld(this.activeFlag && this.toggles.solidWorld);
  }

  update(dt: number): void {
    if (!this.activeFlag) return;
    this.overlay.update(dt, this.host.enemies.all);
    this.renderAccumulator += dt;
    if (this.renderAccumulator >= 0.25 && this.panel.visible) this.renderNow();
  }

  private renderNow(): void {
    this.renderAccumulator = 0;
    this.panel.render(this.stats.snapshot(this.host.elapsed()), this.dummyCount());
  }

  private dummyCount(): number {
    let count = 0;
    for (const enemy of this.host.enemies.all) if (enemy.dummy && enemy.alive) count += 1;
    return count;
  }

  report(): TrainingStatsReport {
    return {
      ...this.stats.snapshot(this.host.elapsed()),
      dummies: this.dummyCount(),
      toggles: { ...this.toggles },
      timeScale: this.scale,
      hitboxes: this.overlay.shapeKinds,
    };
  }

  private persist(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ toggles: this.toggles, collapsed: this.collapsed, colours: this.colours }));
    } catch {
      /* storage may be unavailable */
    }
  }

  dispose(): void {
    this.unsubscribe();
    this.unsubscribeStatus();
    this.overlay.dispose();
    this.panel.dispose();
  }
}
