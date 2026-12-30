import type { Trouble } from '../ui/UI';
import * as THREE from 'three';
import { FeedbackDirector } from '../combat/FeedbackDirector';
import type { ElementSide, ElementSystem } from '../combat/elements/ElementSystem';
import type { AssetLoader } from '../assets/AssetLoader';
import type { AudioDirector } from '../audio/Audio';
import { footSurface } from '../audio/matter';
import type { Duel } from '../game/duel';
import { EnemyManager, type Enemy } from '../game/Enemies';
import type { Fighter } from '../game/fighter';
import { AIM_SHAPES, CHARGE_MAX, isAimSpell, isChargeSpell, type ChargeSpell } from '../game/aimShapes';
import { FAMILY, type WeaponFamily } from '../game/builds';
import { SPELLS } from '../game/content';
import { isGuardSkill } from '../combat/guards';
import { SKILL_ROLE, SLOT_CATEGORY, type LoadoutArt, isGuard } from '../game/loadout';
import { Pilgrim } from '../game/Pilgrim';
import { KEEPS_OFF, RIVAL_SKILL, RivalMind, type Intent, type RivalArt, type RivalLevel, type RivalUse, type RivalView } from '../game/ai/rival';
import type { HeroId } from '../game/types';
import { barOf, type Playstyle } from '../training/presets';
import type { UI } from '../ui/UI';
import { Mage } from '../visuals/Mage';
import type { SpellVfx } from '../visuals/Vfx';
import { RuneCircle } from '../visuals/vfx/RuneCircle';
import { RuneMarks } from '../visuals/vfx/RuneMarks';
import type { World } from '../world/World';
import type { AimPreview } from '../visuals/AimPreview';
import { AudioBridge } from './AudioBridge';
import { DetailLod, pruneShadowCasters } from './DetailLod';
import { DuelBody, carriesOff } from './DuelBody';
import { facade, silent } from './facade';
import type { CleaveBlade } from '../visuals/vfx/CleaveBlade';
import type { SettingsStore } from './settings';

/** Level, slanted either way, upright. */
const SLASHES: readonly number[] = [0, 0.6, -0.6, Math.PI / 2];

/** Whose surfaces, walls and shots are the rival's. */
export const RIVAL_OWNER = 9001;

/**
 * Skills a rival does not take up yet, and why. Whatever a playstyle has of
 * these is left off its bar, and the panel says so.
 */
export const NOT_FOR_RIVALS: Readonly<Partial<Record<string, string>>> = {
  sanctum: 'recolours the whole picture and aims for its caster; one side would fight in the other one’s dome',
  purple: 'no Ultimates in duels yet: the gauge and its answer belong to the pace rules (#81)',
  requiem: 'no Ultimates in duels yet (#81)',
  dawnbringer: 'no Ultimates in duels yet (#81); it darkens the whole sky',
  risingsun: 'no Ultimates in duels yet (#81)',
  zolgrand: 'no Ultimates in duels yet (#81)',
  horizon: 'no Ultimates in duels yet (#81)',
};

/** What the rival shares with the player's game. */
export interface RivalHost {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  readonly world: World;
  readonly vfx: SpellVfx;
  readonly audio: AudioDirector;
  readonly assets: AssetLoader;
  readonly settings: SettingsStore;
  readonly elements: ElementSystem;
  readonly random: () => number;
  /** The one opposite. */
  readonly player: Fighter;
  /** The player gathers a charge, stands in the breath or behind the dome: those looks are one of a kind. */
  charging(): boolean;
  breathing(): boolean;
  domed(): boolean;
  text(x: number, y: number, z: number, text: string): void;
  /** Link whatever shaders its body brings. */
  link(): Promise<unknown>;
}

/** What is said over the rival's head: what it did about a blow, never its troubles with Focus. */
const SAID: ReadonlySet<string> = new Set(['DODGED', 'PERFECT DODGE', 'BLOCKED', 'HELD', 'TURNED', 'RETURNED', 'PARRIED', 'PARRY', 'STUNNED', 'ROOTED', 'TORN', 'BROKEN', 'INTERRUPTED', 'OPEN', 'BURNING', 'SOAKED', 'CHILLED', 'GUARD BROKEN']);

/** Seconds from the press to the blow of what falls or flies slowly, on top of its wind-up. */
const FLIGHT: Partial<Record<LoadoutArt, number>> = { starfall: 0.75, zolrain: 0.6, rasengan: 0.45, boulder: 0.5, cyclone: 0.5, stormcloud: 0.6, upheaval: 0.4, skybolt: 0.35, thunder: 0.35, arrowfall: 0.9, icespears: 0.3, riptide: 0.5 };
/** Share of a full charge a rival holds (default: a tap). The cannon does not fire from less. */
const CHARGED: Partial<Record<ChargeSpell, number>> = { cannon: 0.42, rasengan: 0.45, moonfang: 0.3 };
const ESCAPES: ReadonlySet<string> = new Set(['elsewhere', 'recoil', 'partingshot', 'step']);
/** Metres at which a weapon likes to fight. */
const likedDistance = (family: WeaponFamily): number => {
  const { basicRange } = FAMILY[family];
  return basicRange > 7 ? Math.min(10, basicRange * 0.75) : basicRange * 0.66;
};
const HEALS: ReadonlySet<string> = new Set(['mend']);
/** Zones and holds whose shape says nothing about where they are good. */
const REACH: Partial<Record<LoadoutArt, number>> = { hundredfold: 12, cinderquake: 6, unbowed: 4, reed: 4, tower: 0, hallow: 4.5, crescendo: 4, nova: 5.4, recoil: 5.5, silence: 5, /** Up first, then down on them. */ skyward: 11, toll: 3.8, stormpoints: 5.5, zolring: 22, /** Straight home through whoever is between: far enough for some to stand behind them. */ homeward: 14 };

type AnyCanvas = Pick<HTMLCanvasElement, 'classList' | 'getBoundingClientRect'>;

/**
 * #82: the rival: the player's own chain of arts once more, with a body, a mana
 * pool and enemies of its own (the player), in the player's world. It has no
 * renderer, no HUD, no keys, no camera and no save; those are stand-ins here.
 */
export class RivalFighter extends DuelBody {
  private mind: RivalMind | null = null;
  private kit: RivalArt[] = [];
  private readonly bodies = new Set<HeroId>();
  private styleName = '';
  /** What the style has that a rival cannot use, by name. */
  left: string[] = [];
  private view: RivalView | null = null;
  private readonly circle: RuneCircle;
  private readonly marks: RuneMarks;
  /** Harness: stand still (it aims true), or press this next. */
  standsBy = false;
  /** While it stands by (#210): only stand, walk from side to side, or also step out of what it sees coming, as late as a person. */
  drill: 'stand' | 'sidestep' | 'dodge' = 'stand';
  private readonly drilled = { t: 0, seen: -1, at: -1 };
  forced: { art: LoadoutArt; hold: number } | null = null;
  /** Harness: step aside now. */
  forcedEvade = false;

  constructor(private readonly host: RivalHost) {
    super();
    this.circle = new RuneCircle(host.scene);
    this.marks = new RuneMarks(host.scene);
    this.initBase(document.body, {});
    this.disposers.push(() => {
      this.circle.dispose();
      this.marks.dispose();
      this.mage.dispose();
      this.enemies.dispose();
      this.audioBridge.dispose();
    });
  }

  protected override initFighter(): boolean {
    const { host } = this;
    const { scene, camera, world, vfx, audio, assets, settings } = host;
    const canvas: AnyCanvas = document.createElement('canvas');
    const none = (): void => undefined;
    const whenFree = <A extends unknown[]>(taken: () => boolean, run: (...args: A) => void) => (...args: A): void => {
      if (!taken()) run(...args);
    };
    Object.assign(this, {
      scene, camera, assets, settings,
      renderer: { domElement: canvas },
      // Its body is solid in the world like the player's.
      world: facade(world, Object.defineProperty({}, 'playerMover', { enumerable: true, get: () => world.rivalMover })),
      vfx: facade(vfx, {
        circle: this.circle,
        runes: this.marks,
        // The player's arrows and the rival's fly in one flock; the player's game moves them on.
        arrows: facade(vfx.arrows, { fly: none, clear: none }),
        setFlightStreaks: none,
        clearGuardLight: none,
        setChargeOrb: whenFree(host.charging, vfx.setChargeOrb.bind(vfx)),
        setTidalAura: whenFree(host.breathing, vfx.setTidalAura.bind(vfx)),
        setWard: whenFree(host.domed, vfx.setWard.bind(vfx)),
      }),
      // Its casts and blows are heard where they are; what belongs to the player's own ear is not touched.
      audio: facade(audio, { ui: none, setMood: none, glide: none, hurt: none, witchTime: () => void audio.cue('witchtime', { at: this.playerPos }), chargeStart: none, chargeLevel: none, chargeStop: none, muffleMusic: none, duck: none, pickup: none, levelUp: none, bossAwaken: none }),
      ui: silent<UI>({ hasOpenPanel: () => false, emotes: { isOpen: false, close: none, press: none, release: none }, effects: { show: none }, ownHero: null }),
      mode: 'playing',
      started: true,
      trainingRun: true,
      suppressSave: true,
      castMode: 'click',
      driven: true,
      duelSide: 'rival',
      // It squares up to its opponent as a player with the camera on the mark does.
      cameraFollowsMark: true,
      targetMarker: new THREE.Group(),
      aimMarker: new THREE.Group(),
    });
    this.mage = new Mage(scene);
    this.mage.root.name = 'Rival';
    this.mage.selfShade = false;
    this.mage.root.rotation.order = 'YXZ';
    this.mage.root.visible = false;
    this.mage.staffOrb.userData.noLod = true;
    this.mageLod = new DetailLod(this.mage.root, 0.09);
    this.enemies = new EnemyManager(scene, world, vfx, {
      onPlayerHit: (amount, heavy, source, attacker) => this.onPlayerHit(amount, heavy, source, attacker),
      onEnemyDamaged: none,
      onEnemyDeath: none,
      onGroupCleared: none,
      onStatus: (enemy, text) => this.showEnemyStatus(enemy, text),
    });
    this.enemies.ambientEnabled = false;
    this.audioBridge = new AudioBridge({
      audio, events: this.events, camera, playerPos: this.playerPos,
      surroundings: () => world.surroundings(this.playerPos.x, this.playerPos.z),
      classId: () => this.pilgrim?.classId ?? 'mage',
      weapon: () => this.pilgrim?.family,
      takeChargeRatio: () => {
        const ratio = this.lastChargeRatio;
        this.lastChargeRatio = 0;
        return ratio;
      },
    });
    let stepAt = 0;
    this.mage.onFootPlant = (_side, at) => {
      if (this.elapsed - stepAt < 0.14 || !this.duel) return;
      stepAt = this.elapsed;
      audio.cue(`step:${footSurface(world.groundMatter(at.x, at.z, this.playerPos.y))}`, { at, gain: 0.8 });
    };
    // What its blows do to the one opposite; the picture shakes for the player's own reasons.
    this.feedback = new FeedbackDirector(this.events, {
      playImpact: none, addTrauma: none, cameraKick: none, fovPunch: none, spawnDamageNumber: none,
      freezeHero: (seconds) => this.freezeHero(seconds),
      freezeEnemy: (enemy, seconds) => this.enemies.freeze(enemy, seconds),
      reactEnemy: (enemy, dir, knockback, launch, stagger) => this.enemies.react(enemy, dir, knockback, launch, stagger),
      project: () => null,
      viewport: () => ({ width: 0, height: 0 }),
    });
    return true;
  }

  protected override elementSide(): ElementSide {
    return { system: this.host.elements, owner: RIVAL_OWNER, team: 'hollow' };
  }

  // ---- looks that are the player's alone ------------------------------------------------

  protected override ensureAimPreview(): AimPreview {
    return QUIET_PREVIEW;
  }
  protected override updateReticle(): void {}
  protected override showResonance(): void {}
  protected override coronaRhythmTick(): void {}
  protected override save(): void {}
  /** The ball hangs in the world; whether a cursor lies on it is a matter of the aimed point here. */
  protected override stoneMarked(): boolean {
    return false;
  }

  protected override projectWorld(): null {
    return null;
  }

  protected override showPlayerStatus(text: string): void {
    const { x, y, z } = this.playerPos;
    if (this.duel && SAID.has(text)) this.host.text(x, y + 2.3, z, text);
  }

  protected override tellTrouble(kind: Trouble): void {
    this.showPlayerStatus(kind.toUpperCase());
  }

  protected override showEnemyStatus(_enemy: Enemy, text: string): void {
    const { x, y, z } = this.host.player.pos;
    this.host.text(x, y + 2.3, z, text);
  }

  protected override showPlayerHeal(amount: number): void {
    const { x, y, z } = this.playerPos;
    this.host.text(x, y + 2.1, z, `+${Math.round(amount)}`);
  }

  protected override fighterName(): string {
    return `${this.styleName}`;
  }

  // ---- who it is -------------------------------------------------------------------------

  /** Take up a style in a hero's body. Resolves false when that body cannot be had. */
  async become(style: Playstyle, hero: HeroId, like: Pilgrim, level: RivalLevel): Promise<boolean> {
    if (!this.bodies.has(hero)) {
      if (!(await this.mage.attachAssets(this.host.assets, undefined, [hero]))) return false;
      this.bodies.add(hero);
      this.mage.setGroundSampler((x, z) => this.world.groundAt(x, z, this.playerPos.y) - this.world.scarDepth(x, z));
      this.mageLod = new DetailLod(this.mage.root, 0.09);
      pruneShadowCasters(this.mage.root, 60);
      this.mage.setHero(hero);
      this.warmArts();
      // Its shaders are linked before anyone sees it.
      this.mage.root.visible = true;
      const linked = this.host.link();
      this.mage.root.visible = false;
      await linked;
    }
    const pilgrim = new Pilgrim(null, style.family, hero, true);
    // The same raiment as the player's: a duel is about skills, not about gear.
    for (const slot of ['robe', 'circlet', 'charm'] as const) pilgrim.equipped[slot] = like.equipped[slot];
    if (pilgrim.equipped.weapon && like.equipped.weapon) pilgrim.equipped.weapon = { ...like.equipped.weapon, family: style.family, hands: pilgrim.equipped.weapon.hands, id: pilgrim.equipped.weapon.id };
    pilgrim.recompute(true);
    if (style.second) pilgrim.setSecond(style.second);
    else pilgrim.wield(style.family);
    this.left = [...style.skills, style.guard, ...style.buffs, style.ultimate].filter((art) => NOT_FOR_RIVALS[art] !== undefined).map((art) => SPELLS[art].name);
    pilgrim.setBar(barOf(style).map((art) => (art && !NOT_FOR_RIVALS[art] ? art : null)));
    pilgrim.setUltimate(style.ultimate);
    this.pilgrim = pilgrim;
    this.styleName = style.name;
    this.mage.setHero(hero);
    this.mage.setWeapon(pilgrim.family, pilgrim.shieldWorn, pilgrim.second);
    this.kit = pilgrim.loadout.flatMap((art) => (art ? [this.know(art)] : []));
    this.mind = new RivalMind(RIVAL_SKILL[level], this.kit, likedDistance(pilgrim.family), this.host.random);
    this.view = this.makeView();
    return true;
  }

  /** What a skill is good for, read from its shape and its role. */
  private know(art: LoadoutArt): RivalArt {
    const role = SKILL_ROLE[art];
    let use: RivalUse = role === 'movement' ? 'close' : 'strike';
    if (isGuard(art) || isGuardSkill(art) || art === 'stillwater') use = 'guard';
    else if (HEALS.has(art)) use = 'heal';
    else if (SLOT_CATEGORY[art] === 'buff') use = 'buff';
    else if (role === 'defence') use = 'ward';
    // Bare hands fight up close: what drives others off is a blow there, what carries off leads to them.
    else if (ESCAPES.has(art) && likedDistance(this.pilgrim!.family) >= KEEPS_OFF) use = 'escape';
    let reach = 4;
    let near = 0;
    if (isAimSpell(art)) {
      const { shape } = AIM_SHAPES[art];
      if (shape.kind === 'self') reach = shape.radius;
      else if (shape.kind === 'circle' || shape.kind === 'wall') reach = shape.range + (shape.kind === 'circle' ? shape.radius * 0.5 : 0);
      else if (shape.kind === 'line' || shape.kind === 'fan') reach = shape.length;
      else {
        reach = shape.max;
        near = Math.max(0, Math.min(shape.min - 2, 2));
      }
    }
    reach = Math.min(REACH[art] ?? reach * 0.92, 24);
    const hold = isChargeSpell(art) ? CHARGE_MAX[art] * (CHARGED[art] ?? 0.05) : art === 'tower' || art === 'mirror' ? 0.8 : art === 'parry' ? 0.6 : art === 'reed' ? 1.2 : 0.05;
    return { art, use, reach, near, flight: FLIGHT[art] ?? 0.2, hold, dash: carriesOff(art), back: art === 'ebb' || art === 'featherstep' };
  }

  private makeView(): RivalView {
    const self = (): RivalFighter => this;
    const { player } = this.host;
    const foe = { get x() { return player.pos.x; }, get z() { return player.pos.z; }, get alive() { return player.alive; }, get facing() { return player.facing; }, get doing() { return player.doing; } };
    return {
      get x() { return self().playerPos.x; },
      get z() { return self().playerPos.z; },
      get hp() { const p = self().pilgrim; return p ? p.hp / p.stats.maxHp : 0; },
      get focus() { const p = self().pilgrim; return p ? p.mana / p.stats.maxMana : 0; },
      get busy() { return self().occupied; },
      get basicReady() { return (self().pilgrim?.cooldowns.bolt ?? 1) <= 0; },
      get basicReach() { return self().basicReach(); },
      get aloft() { return self().airborne && self().playerPos.y - self().groundHere() > 1.6; },
      get landed() { return self().justLanded; },
      get evadeReady() { return self().dashCooldown <= 0; },
      ready: (i) => this.canPress(this.kit[i].art),
      running: (i) => (this.pilgrim?.repeatsLeft(this.kit[i].art) ?? 0) > 0,
      foe,
    };
  }

  // ---- a duel -----------------------------------------------------------------------------

  enter(duel: Duel): Enemy {
    this.duel = duel;
    this.elapsed = Math.max(this.elapsed, 1);
    this.mage.root.visible = true;
    this.enemies.group.visible = true;
    // Both sides keep one state of what burns, soaks or freezes a fighter.
    this.foe = this.enemies.spawnFighter(this.host.player, this.host.elements.hero, false);
    this.setLock(this.foe);
    return this.foe;
  }

  leave(): void {
    this.mind?.reset();
    this.setLock(null);
    this.freshFor(this.playerPos.x, this.playerPos.z, this.playerFacing);
    if (this.foe) this.enemies.removeFighter(this.foe);
    this.foe = null;
    this.duel = null;
    this.selectedEnemy = null;
    this.marks.begin();
    this.marks.end();
    this.circle.cancel();
    this.mage.root.visible = false;
    this.enemies.group.visible = false;
    this.world.playerMover.place(OUT_OF_THE_WAY);
  }

  beginRound(x: number, z: number, facing: number): void {
    const earned = this.resonance.value;
    this.freshFor(x, z, facing);
    if ((this.duel?.round ?? 1) > 1) this.resonance.add(earned);
    if (this.foe) this.setLock(this.foe);
    this.mind?.reset();
  }

  get myElements(): ElementSystem {
    return this.elements;
  }

  private drillWish(want: Intent, dt: number): Intent {
    const { player } = this.host;
    const d = this.drilled;
    d.t += dt;
    const out = { ...want, aimX: player.pos.x, aimZ: player.pos.z };
    if (this.drill === 'stand') return out;
    const dx = player.pos.x - this.playerPos.x;
    const dz = player.pos.z - this.playerPos.z;
    const far = Math.hypot(dx, dz) || 1;
    const side = Math.floor(d.t / 0.9) % 2 ? 1 : -1;
    out.moveX = (-dz / far) * side;
    out.moveZ = (dx / far) * side;
    if (this.drill !== 'dodge') return out;
    const { doing } = player;
    if (doing.phase === 'windup' && doing.id !== 'basic' && doing.serial !== d.seen) {
      d.seen = doing.serial;
      d.at = d.t + RIVAL_SKILL.middle.reaction;
    }
    if (d.at < 0 || d.t < d.at || this.occupied) return out;
    const guard = this.kit.findIndex((a) => a.use === 'guard' && this.canPress(a.art));
    if (d.t > d.at + 0.4) d.at = -1;
    else if (this.dashCooldown <= 0) {
      d.at = -1;
      return { ...out, evade: true, evadeX: out.moveX, evadeZ: out.moveZ };
    } else if (guard >= 0) {
      d.at = -1;
      return { ...out, press: this.kit[guard].art, hold: this.kit[guard].hold };
    }
    return out;
  }

  protected override get cleaveBlade(): CleaveBlade {
    return this.vfx.cleaveBlades[1];
  }

  /** It has made up its mind to cut and only finishes what it is at. */
  private cutsNext = false;

  /** #257: with a full gauge and the other one in its way it cuts, at a tilt they have to read. True: nothing else now. */
  private thinkCleave(dt: number): boolean {
    const { pilgrim, duel } = this;
    const { player } = this.host;
    const far = Math.hypot(player.pos.x - this.playerPos.x, player.pos.z - this.playerPos.z);
    if (!pilgrim || pilgrim.dead || !player.alive || duel?.phase !== 'fight' || this.standsBy || !this.resonance.full || pilgrim.ultimate !== 'cleave' || !pilgrim.abilityUnlocked('cleave')) {
      this.cutsNext = false;
      return false;
    }
    if (!this.cutsNext && far > 3 && far < 20 && this.host.random() < dt * 1.4) this.cutsNext = true;
    if (!this.cutsNext || this.occupied || this.airborne) return this.cutsNext;
    this.cutsNext = false;
    const roll = SLASHES[Math.floor(this.host.random() * SLASHES.length)];
    this.launchUltimate('cleave', () => this.hangSlash({ roll, half: 4.5, grow: 0.3 }, { x: player.pos.x, y: player.pos.y + 1, z: player.pos.z, hit: 1 }));
    return true;
  }

  /** The rival's playing frame: `Game.update` without what belongs to a player. */
  frame(dt: number): void {
    const { pilgrim, duel } = this;
    if (!pilgrim || !duel) return;
    this.elapsed += dt;
    pilgrim.tick(dt, true);
    let want: Intent = STILL;
    if (duel.phase === 'fight' && !pilgrim.dead && this.mind && this.view) {
      const thought = this.mind.think(this.view, dt);
      if (!this.standsBy) want = thought;
      if (this.forced && !this.hands.art) {
        want = { ...STILL, press: this.forced.art, hold: this.forced.hold };
        this.forced = null;
      }
      if (this.standsBy) want = this.drillWish(want, dt);
      if (this.forcedEvade) {
        this.forcedEvade = false;
        want = { ...want, evade: true, evadeX: Math.cos(this.playerFacing), evadeZ: -Math.sin(this.playerFacing) };
      }
    }
    if (this.thinkCleave(dt)) want = { ...want, press: null, basic: false, evade: false };
    this.drive(want, dt);
    this.updateTidalMode(dt);
    this.playerSpeed = this.updateMovement(this.bodyTime(dt));
    this.updateFacing(this.bodyTime(dt));
    this.updateCombatState(dt);
    this.updateVerbs(dt);
    this.updateStrikes(dt);
    this.scheduler.update(dt);
    if (this.foe) this.enemies.stepFighter(this.foe, this.host.player, dt);
    this.updatePendingBeams(dt);
    this.updatePendingNovas(dt);
    this.updatePendingArts(dt);
    this.updateAnimeArts(dt);
    this.updateControlArts(dt);
    this.updateBladeArts(dt);
    this.updateUltimateArts(dt);
    this.updateChase(dt);
    this.updateSkillShot(dt);
    this.updateSecondHand(dt);
    this.updateMage(this.bodyTime(dt));
    this.updateChargeVisual(dt);
    this.circle.update(dt, this.elapsed);
  }

  dispose(): void {
    for (const dispose of this.disposers) dispose();
    this.disposers = [];
  }

  /** Harness: a full gauge; it cuts when it sees fit. */
  debugFillGauge(): void {
    this.resonance.fill();
  }

  debugSlash(): unknown {
    return this.slashState();
  }

  debugRival() {
    const p = this.pilgrim;
    return {
      name: this.styleName,
      pos: { x: this.playerPos.x, y: this.playerPos.y, z: this.playerPos.z },
      facing: this.playerFacing,
      hp: p?.hp ?? 0,
      maxHp: p?.stats.maxHp ?? 0,
      focus: p?.mana ?? 0,
      maxFocus: p?.stats.maxMana ?? 0,
      bar: [...(p?.loadout ?? [])],
      left: [...this.left],
      cooldowns: p ? Object.fromEntries(p.loadout.filter((a) => a !== null).map((a) => [a, p.cooldowns[a]])) : {},
      doing: { ...this.asFighter.doing },
      kit: this.kit.map((a) => ({ ...a })),
      mind: this.mind?.state() ?? null,
      lag: this.lagLeft,
      perfects: this.perfectCount,
      dead: p?.dead ?? false,
    };
  }
}

const STILL: Intent = { moveX: 0, moveZ: 0, walk: false, aimX: 0, aimZ: 0, basic: false, evade: false, evadeX: 0, evadeZ: 0, press: null, hold: 0 };
const OUT_OF_THE_WAY = new THREE.Vector3(0, -400, 0);
const QUIET_PREVIEW = silent<AimPreview>({});
