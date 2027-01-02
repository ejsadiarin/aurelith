import { type UltimateId } from '../game/loadout';
import { PAIRS, PLAYSTYLES, barOf, pairStyle, toldKeys, type Playstyle } from '../training/presets';
import { CrosshairMode } from './CrosshairMode';
import { TrainingDirector, type TrainingToggle } from '../training/TrainingDirector';
import { DIALS } from '../training/dials';
import { TuningPanel } from '../training/TuningPanel';
import { isDummyType } from '../game/Dummy';
import { INTRO_DURATION } from './GameSupport';
import * as THREE from 'three';
import { AssetShowcase } from '../training/AssetShowcase';
import { ARENA } from '../world/TrainingArena';
import type { WeaponFamily, Beside } from '../game/builds';
import type { World } from '../world/World';
import { attireFor, firstDyes } from '../game/attire';
import { lookName, type OwnHero } from '../game/looks';
import type { Attire, ClassId, HeroId, SpellId } from '../game/types';

/**
 * Training Grounds lifecycle (#7): entering and leaving the arena zone, the
 * per-frame training rules and the debug surface. The director itself lives
 * in `src/training/`; this layer only connects it to the game state.
 */
export class TrainingMode extends CrosshairMode {
  protected showcase: AssetShowcase | null = null;
  private tuning: TuningPanel | null = null;
  /** The training panel was open when the hub took its place. */
  private panelWaits = false;

  private tuningHub(): TuningPanel {
    if (!this.tuning) {
      const hub = new TuningPanel(() => this.afterTuning());
      this.tuning = hub;
      this.disposers.push(() => hub.dispose());
    }
    return this.tuning;
  }

  private afterTuning(): void {
    this.lendMouse(false);
    if (this.panelWaits) this.training?.showPanel(true);
    this.panelWaits = false;
  }

  /** #306: the hub opens and closes; what is turned stays turned until one leaves the Grounds. */
  protected override toggleTuning(): void {
    if (!this.trainingRun) return;
    const hub = this.tuningHub();
    const open = !hub.visible;
    hub.setVisible(open, { hub: this.keyOf('tuning'), flip: this.keyOf('tuningFlip') });
    if (open) {
      this.lendMouse(true);
      this.ui.closePicker();
      this.panelWaits = this.training?.panelVisible ?? false;
      this.training?.showPanel(false);
    } else this.afterTuning();
    this.audio.ui();
  }

  protected override flipTuning(): void {
    if (!this.trainingRun || !this.tuning) return;
    this.showPlayerStatus(`SET ${this.tuning.flip()}`);
    this.audio.ui();
  }

  /** #257: the free line is a toy of the Grounds; a duel has the real Cleave or none. */
  protected override freehand(): boolean {
    return super.freehand() || Boolean(this.training?.active && this.training.toggles.freeCleave && !this.duel);
  }

  /** Per-frame Training Grounds work: rules, director, showcase. */
  protected updateTraining(dt: number): void {
    if (this.training?.active) this.applyTrainingRules();
    if (this.duelling && !this.ui.hasOpenPanel()) this.updateDuel(dt);
    this.training?.update(dt);
    this.updateCrosshair(dt);
    this.showcase?.update(dt);
  }

  /** Load the KayKit showcase onto the arena plinth (#4); silent if missing. */
  protected async spawnShowcase(): Promise<void> {
    if (this.showcase) return;
    const gltf = await this.assets.load('kaykit-mage');
    if (!gltf || !this.trainingRun || this.showcase) return;
    const instance = this.assets.instance('kaykit-mage');
    if (!instance) return;
    const at = ARENA.showcase;
    this.showcase = new AssetShowcase(
      instance,
      new THREE.Vector3(at.x, this.world.heightAt(at.x, at.z) + 0.65, at.z),
      Math.PI / 2,
    );
    this.scene.add(this.showcase.group);
    this.debugNeedsRender = true;
  }

  /**
   * Enter the Training Grounds (#7): a sandbox-unlocked hero in the arena
   * zone, straight into play (no intro), with the training panel open. The
   * main save is never read or written.
   */
  startTraining(options: { classId?: ClassId; weapon?: WeaponFamily; hero?: HeroId; own?: OwnHero | null } = {}): void {
    const start = options.weapon ?? options.classId ?? this.pilgrim?.family ?? 'staff';
    const hero = options.hero ?? this.pilgrim?.heroId ?? 'seraphine';
    // A choice of Seraphine or Elian is one too: only who says nothing stays as they are.
    const own = options.own !== undefined ? options.own : options.hero ? null : (this.pilgrim?.own ?? null);
    this.stopDuel();
    this.trainingRun = true;
    this.ui.hideVictory();
    this.ui.hideDeath();
    this.beginJourney(null, start, hero, true, own);
    this.mode = 'playing';
    this.introTime = INTRO_DURATION;
    this.ui.enterGame();
    this.ui.hideTutorial();
    this.ui.setQuest(this.buildQuestState());
    this.ui.showBanner(
      'TRAINING GROUNDS',
      'The Proving Bowl',
      'Summon dummies from the panel · Y toggles it · Esc for the journal',
      3800,
    );
    this.updateFollowCamera(0, true);
    this.ensureTraining().activate(true);
    void this.spawnShowcase();
  }

  /** Close a training session and return the world to the valley. */
  protected leaveTraining(): void {
    this.stopDuel();
    this.tuning?.restore();
    this.panelWaits = false;
    if (this.training?.active) this.training.deactivate();
    this.showcase?.dispose();
    this.showcase = null;
    this.godMode = false;
    if (!this.trainingRun) return;
    this.trainingRun = false;
    this.world.setZone('valley');
    this.enemies.ambientEnabled = true;
    document.body.classList.remove('is-training');
  }

  protected toggleTrainingPanel(): void {
    if (!this.pilgrim || this.mode !== 'playing') return;
    // Training tools are for the Grounds and sandbox runs, never a real journey.
    if (!this.trainingRun && !this.pilgrim.sandbox) return;
    this.ui.closePicker();
    // One place for both: the panel takes it back from the hub.
    if (this.tuning?.visible) {
      this.panelWaits = true;
      this.toggleTuning();
      this.lendMouse(true);
      return;
    }
    const training = this.ensureTraining();
    training.togglePanel();
    this.lendMouse(training.panelVisible);
  }

  protected ensureTraining(): TrainingDirector {
    if (this.training) return this.training;
    this.training = new TrainingDirector({
      events: this.events,
      enemies: this.enemies,
      scene: this.scene,
      heightAt: (x, z) => this.world.heightAt(x, z),
      elapsed: () => this.elapsed,
      player: () => ({ x: this.playerPos.x, z: this.playerPos.z, facing: this.playerFacing }),
      setTimeScale: (scale) => this.debugSetTimeScale(scale),
      resetWorld: () => {
        // #26: a domain, blade rain or binds end with the world they changed
        // (first, while their bodies still exist).
        this.resetControlArts();
        this.resetUltimateArts();
        this.vfx.matter.clear();
        this.world.resetDestruction();
        this.debugNeedsRender = true;
      },
      holdWorld: (on) => {
        this.world.unbreakable = on;
        this.vfx.matter.firm = on;
      },
      spawnPrefab: (kind, x, z, yaw) => {
        this.debugNeedsRender = true;
        return this.world.spawnPrefab(kind, x, z, yaw);
      },
      cast: (ability) => {
        return this.debugCast(ability);
      },
      setLoadoutSlot: (slot, art) => void this.setLoadoutSlot(slot, art as SpellId),
      pickSkill: (slot, anchor) => this.ui.openPicker(slot, anchor),
      audition: (cue) => {
        this.audio.init();
        this.audio.cue(cue, { part: 'both', at: this.playerPos });
      },
      wield: (family) => {
        this.wieldWeapon(family);
      },
      playstyle: (id) => this.takePlaystyle(id),
      pair: (first, second) => {
        this.takePair(first, second);
      },
      currentWeapon: () => this.pilgrim?.family ?? 'staff',
      currentSecond: () => this.pilgrim?.beside ?? null,
      currentLoadout: () => this.pilgrim?.loadout ?? [],
      currentUltimate: () => this.pilgrim?.ultimate ?? null,
      look: () => ({ hero: this.pilgrim?.heroId ?? 'seraphine', attire: this.pilgrim?.attire ?? 'traveller', dye: this.pilgrim?.dyes[this.pilgrim.attire] ?? 'mage' }),
      wear: (hero, attire, dye) => this.tryOn(hero, attire, dye),
      ownLook: () => ({ name: this.ui.ownHero ? lookName(this.ui.ownHero.look, this.ui.ownHero.name) : null, worn: this.pilgrim?.own != null, outfit: this.pilgrim?.own?.look.outfit ?? null }),
      beOwn: () => (this.ui.ownHero && !this.pilgrim?.own ? void this.becomeOwn(this.ui.ownHero) : this.ui.openCreator()),
      createOwn: () => this.ui.openCreator(),
      wearOutfit: (outfit) => void this.wearOutfit(outfit),
      paint: (colours) => {
        this.mage.paint(colours);
        this.debugNeedsRender = true;
      },
      exit: () => this.returnToTitle(),
      tuning: () => this.toggleTuning(),
      startDuel: (style, level) => void this.startDuel(style, level),
      stopDuel: () => this.stopDuel(),
    });
    this.disposers.push(() => this.training?.dispose());
    return this.training;
  }

  /** The Outfits tab says who stands there, wherever that was changed. */
  override async wearOwn(own: OwnHero | null): Promise<boolean> {
    const worn = await super.wearOwn(own);
    if (this.training?.active) this.training.syncLook();
    return worn;
  }

  /** The Outfits tab: any hero in any clothes. Another hero only in the Grounds, whose run is never saved. */
  private async tryOn(hero: HeroId, attire: Attire, dye?: string): Promise<boolean> {
    const pilgrim = this.pilgrim;
    if (!pilgrim) return false;
    // Their clothes are cut for Seraphine and Elian: whoever tries them on is one of the two.
    if (pilgrim.own) await this.wearOwn(null);
    if (hero !== pilgrim.heroId) {
      if (!this.trainingRun) return false;
      pilgrim.heroId = hero;
      pilgrim.dyes = firstDyes(hero);
      this.mage.setHero(hero);
    }
    const own = attireFor(hero, attire);
    const worn = await this.wearAttire(own, own === attire ? dye : undefined);
    if (this.pilgrim) this.ui.setPilgrim(this.pilgrim);
    return worn;
  }

  /** Wherever a key changes, the panel's list follows. */
  override setLoadoutSlot(slot: number, art: SpellId): boolean {
    const done = super.setLoadoutSlot(slot, art);
    if (done) this.training?.syncBuild();
    return done;
  }

  override setUltimateChoice(id: UltimateId): boolean {
    const done = super.setUltimateChoice(id);
    if (done) this.training?.syncBuild();
    return done;
  }

  /** #112: a playstyle's weapon, bar and Ultimate in one step. */
  protected takePlaystyle(id: string): boolean {
    const style = PLAYSTYLES.find((s) => s.id === id) ?? PAIRS.find((s) => s.id === id);
    return style !== undefined && this.takeStyle(style.family, style.second ?? null, style);
  }

  /** #176: any two weapons, their keys filled. */
  protected takePair(first: WeaponFamily, second: Beside | null): boolean {
    return this.takeStyle(first, second === first ? null : second, pairStyle(first, second === first ? null : second));
  }

  private takeStyle(first: WeaponFamily, second: Beside | null, style: Pick<Playstyle, 'skills' | 'guard' | 'buffs' | 'ultimate'> & { combo?: string }): boolean {
    this.stopDuel();
    const pilgrim = this.pilgrim;
    // The second weapon first goes down, so that a longsword can take its shield back.
    if (!pilgrim || (pilgrim.second && !this.carrySecond(null)) || !this.wieldWeapon(first)) return false;
    // #221: a longsword comes with its shield; without one is a choice, too.
    if (second !== pilgrim.beside && !this.carrySecond(second)) return false;
    this.cancelCharge();
    this.cancelAim();
    pilgrim.setBar(barOf(style));
    this.setUltimateChoice(style.ultimate);
    this.ui.setLoadout(pilgrim.loadout);
    this.ui.renderLoadout();
    this.training?.syncBuild();
    if (style.combo) this.ui.showTutorial(toldKeys(style.combo, (action) => this.keyOf(action)), 12000);
    return true;
  }

  /** Per-frame training rules: cooldowns, focus and god mode. */
  protected applyTrainingRules(): void {
    const training = this.training;
    const pilgrim = this.pilgrim;
    if (!training || !pilgrim) return;
    if (this.duelling) {
      // #82: both pay for what they do.
      this.godMode = false;
      return;
    }
    if (training.toggles.noCooldowns) {
      // Not the basic attack: its cooldown is the weapon's own pace, and hammering would beat ten times a second.
      pilgrim.readyAll();
      this.dashCooldown = 0;
      // #107: the Ultimate is always ready too.
      this.resonance.fill();
    }
    if (training.toggles.infiniteFocus) pilgrim.mana = pilgrim.stats.maxMana;
    this.godMode = training.toggles.godMode;
    if (this.godMode && pilgrim.hp < pilgrim.stats.maxHp) pilgrim.hp = pilgrim.stats.maxHp;
  }

  /** `__aurelith.tuning` (#306). */
  debugTuning() {
    const hub = this.tuningHub();
    return {
      open: () => this.toggleTuning(),
      visible: () => hub.visible,
      turn: (id: string, to: number) => {
        const value = hub.board.turn(id, to);
        hub.sync();
        return value;
      },
      flip: () => hub.flip(),
      read: () => Object.fromEntries(DIALS.map((d) => [d.id, d.read()])),
      report: () => hub.board.report(),
    };
  }

  /** Debug API surface for the Training Grounds. */
  debugTraining(): {
    spawn: (type: string, x?: number, z?: number) => number[];
    spawnAll: () => number[];
    clear: () => void;
    reset: () => void;
    resetStats: () => void;
    stats: () => ReturnType<TrainingDirector['report']>;
    toggle: (name: string, on: boolean) => boolean;
    timeScale: (scale: number) => void;
    panel: (visible?: boolean) => boolean;
    world: () => World['destructionStats'];
    showcase: () => string | null;
    /** #24: 'cottage' | 'tower' | 'trees' 13–16 m ahead of the hero. */
    prefab: (kind: string) => number;
    /** #176: two weapons with their keys filled. */
    pair: (first: WeaponFamily, second: Beside | null) => boolean;
    /** #112: take a playstyle or a ready-made pair (`src/training/presets.ts`). */
    playstyle: (id: string) => boolean;
  } {
    const director = this.ensureTraining();
    if (!director.active && this.mode === 'playing') director.activate(false);
    const toggles: TrainingToggle[] = ['noCooldowns', 'infiniteFocus', 'godMode', 'hitboxes', 'freezeDummies', 'solidWorld', 'freeCleave'];
    return {
      spawn: (type, x, z) => {
        this.debugNeedsRender = true;
        return isDummyType(type) ? director.spawn(type, x, z) : [];
      },
      spawnAll: () => director.spawnAll(),
      clear: () => this.enemies.clearDummies(),
      reset: () => director.resetWorld(),
      prefab: (kind) => (kind === 'cottage' || kind === 'tower' || kind === 'trees' ? director.spawnPrefab(kind) : 0),
      pair: (first, second) => this.takePair(first, second),
      playstyle: (id) => this.takePlaystyle(id),
      resetStats: () => director.stats.reset(),
      stats: () => director.report(),
      toggle: (name, on) => {
        if (!toggles.includes(name as TrainingToggle)) return false;
        director.toggle(name as TrainingToggle, on);
        return true;
      },
      timeScale: (scale) => director.setTimeScale(scale),
      panel: (visible) => {
        if (visible === undefined) director.togglePanel();
        else if (visible !== director.panelVisible) director.togglePanel();
        return director.panelVisible;
      },
      world: () => this.world.destructionStats,
      showcase: () => (this.showcase ? this.showcase.clipName || 'loaded' : null),
    };
  }
}
