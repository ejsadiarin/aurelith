import type { EffectChip } from '../ui/EffectRow';
import type { Beat, Mark } from '../game/ai/warden';
import { courtBolt, wardenDrag, wardenErupt, wardenGale, wardenKindle, wardenLand, wardenMark, wardenPull, wardenRoar, wardenSlam, wardenStep } from '../visuals/vfx/arts/wardenArts';
import { hudFx } from '../ui/HudFx';
import type { ArrivalBeat } from './BossPresence';
import { mood } from '../world/anime/moods';
import { COURT, courtDistance } from '../world/court';
import { propMatter } from '../audio/matter';
import { BossPresence } from './BossPresence';
import { CourtStorm } from './CourtStorm';
import type { Beast } from '../world/creatures/brain';
import type { CreatureKind } from '../world/creatures/Creatures';
import { stalls } from '../world/village/Emberwick';
import { townStalls } from '../world/village/Lastlight';
import { HOME, homeOffer, insideHome, REST_SPOTS, type RestSpot } from '../world/village/home';
import { Dialogue } from './Dialogue';
import { CompanionKeeper } from './CompanionKeeper';
import { EMBERWICK } from '../world/village/Emberwick';
import { CAMERA } from './cameraRig';
import * as THREE from 'three';
import { AudioDirector } from '../audio/Audio';
import { DetailLod, pruneShadowCasters } from './DetailLod';
import { Mage } from '../visuals/Mage';
import { SpellVfx } from '../visuals/Vfx';
import { SMITH, World } from '../world/World';
import type { BreakableTarget } from '../world/Destruction';
import { EnemyManager, enemyName, type Enemy } from '../game/Enemies';
import { FlightController } from '../game/Flight';
import {
  armouryItem, SLOT_META, SPELLS,
  createItem,
  itemScore,
} from '../game/content';
import { Pilgrim } from '../game/Pilgrim';
import { BAG_CAPACITY, CONSUMABLES, countOf, type ConsumableId } from '../game/inventory';
import { GroundLoot, pileName } from '../visuals/GroundLoot';
import { keyLabel } from './bindings';
import { castPlain, FAMILY, canSwapBuild, type WeaponFamily, type Beside } from '../game/builds';
import { HERO_CLASSES, type HeroClassDefinition } from '../game/classes';
import type { ClassId, HeroId, Item, SaveData, SavedBagEntry, ShrineId, SkillId, SpellId } from '../game/types';
import { UI, type QuestState } from '../ui/UI';
import { PerfHud } from '../ui/PerfHud';
import { createRenderer, renderPixelRatio } from './Renderer';
import { PostFx } from './PostFx';
import { getSeed, rand, setSeed } from './rng';
import { rollDamage as rollDamageRoll } from '../combat/damage';
import { CombatScheduler } from '../combat/CombatScheduler';
import { enemiesAlongPath as resolveAlongPath, enemiesInCone as resolveCone } from '../combat/HitResolver';
import { TypedEventBus, type CombatEventMap, type HitWeight } from './events';
import type { HitInfo } from '../game/Enemies';
import { GameMode, QualityPreset, GameOptions, GameStateSnapshot, PerfSnapshot, PendingStrike, PendingArt, ClickRipple, PendingBeam, PendingNova, InteractTarget, INTRO_DURATION, PLAYER_BOUNDS, FLIGHT_BOUNDS, FLIGHT_COLOR, ARCANE, VOID, AZURE, TIDE, STORM, CHARGE_MAX, TIDAL_FORM_TOTALS, TIDAL_FORM_KEYS, _vecA, _vecB, _vecC, _vecD, _screen, smoothstep, distanceXZ, distanceToSegmentXZ, hexColor, dampAngle, parseShrineGroup, RARITY_INDEX } from './GameSupport';
import { TidalStance } from './TidalStance';
import { STRINGS } from '../ui/strings';
import { PIN_REACHED } from '../ui/map/pin';
import type { ShopWish } from '../ui/Shop';
import { STORE_AT, STORES, type StoreId } from '../game/stores';
import type { WorldSeat } from '../world/kingdom/seats';
import type { SavedPurse } from '../game/types';
import type { Find } from '../world/finds';
import { barter, buyRelic, buyStack, buySuit, sell, spoils, turnAt, type Refusal, serve } from '../game/market';
import { isSuit, SUITS } from '../game/suits';
import { mayTravel } from '../game/travel';
import type { AreaName, Place } from '../ui/map/places';

const PET_LABEL: Partial<Record<CreatureKind, string>> = { cat: 'Pet the cat', dog: 'Pet the dog', fox: 'Pet the fox', horse: 'Stroke the horse', wolf: 'Pet the wolf', rabbit: 'Pet the rabbit', deer: 'Stroke the stag', doe: 'Stroke the deer' };

/**
 * Shrines, the Warden, interaction, HUD presentation, loot and player death/respawn.
 * Split out of the 4.2k-line Game.ts in #3; behaviour-preserving.
 */
const _threats: Array<{ x: number; z: number }> = [];
/** Something clicked on, and where it is. */
export interface ClickedThing {
  kind: InteractTarget['kind'];
  x: number;
  z: number;
  folk?: number;
}

/** Emberwick gives food for animals away; Lastlight has the market (#236). */
const STALLS = stalls();
const MARKET = townStalls();

export class EncounterDirector extends TidalStance {
  private readonly chips: EffectChip[] = [];
  private effectsDue = 0;

  protected renderHUD(dt: number, inCombat: boolean): void {
    if (!this.pilgrim) return;
    this.ui.updateVitals(this.pilgrim, inCombat);
    if (this.flight.active) {
      this.ui.setFlight({
        speed: this.flightSpeed,
        altitude: this.playerPos.y - this.world.heightAt(this.playerPos.x, this.playerPos.z),
        landing: this.flight.landing,
        boosting: this.flightBoosting,
      });
      this.ui.setDashCooldown(0);
    } else {
      this.ui.setFlight(null);
      this.ui.setDashCooldown(this.dashCooldown);
    }
    this.effectsDue -= dt;
    if (this.effectsDue <= 0) {
      this.effectsDue = 0.05;
      this.chips.length = 0;
      this.effects(this.chips);
      this.ui.effects.show(this.chips);
    }
    this.ui.setTarget(
      this.selectedEnemy?.alive
        ? {
            name: this.enemyDisplayName(this.selectedEnemy),
            hp: this.selectedEnemy.hp,
            maxHp: this.selectedEnemy.maxHp,
            kind: this.selectedEnemy.kind,
            level: this.selectedEnemy.level,
            poise: this.selectedEnemy.broken > 0 ? 0 : Math.max(0, Math.min(1, this.selectedEnemy.poise / Math.max(1, this.selectedEnemy.maxPoise))),
          }
        : null,
    );
    this.ui.updateMinimap(
      this.playerPos,
      this.playerFacing,
      this.selectedEnemy?.alive ? { x: this.selectedEnemy.pos.x, z: this.selectedEnemy.pos.z } : null,
      this.elapsed,
    );
    this.updatePin();
    this.ui.updateDamageNumbers(
      (point) => this.projectWorld(point.x, point.y, point.z),
      dt,
    );

    const boss = this.enemies.activeBoss;
    if (boss) {
      this.ui.setBoss(boss, boss.hp / boss.maxHp);
      this.uiBossVisible = true;
    } else if (this.uiBossVisible) {
      this.ui.hideBoss();
      this.uiBossVisible = false;
    }
    void dt;
  }

  protected enemyDisplayName(enemy: Enemy): string {
    if (enemy.dummy) return enemy.dummy.config.name;
    if (enemy.fighter) return enemy.fighter.name;
    return enemyName(enemy);
  }

  protected updateCombatState(dt: number): void {
    this.watchCast();
    this.combatTimer = Math.max(0, this.combatTimer - dt);
    this.updateFight(dt);
    const nearbyAggro = this.enemies.all.some(
      (enemy) =>
        enemy.alive && enemy.aggro && distanceXZ(this.playerPos, enemy.pos) < 25,
    );
    const bossActive = Boolean(this.enemies.activeBoss);
    const calm = !this.inCombat;
    this.inCombat = this.combatTimer > 0 || nearbyAggro || bossActive || this.activeShrine !== null;
    // #149: taken by surprise after a quiet while.
    if (calm && this.inCombat && this.quietFor > 12) this.mage.emote('surprise', 0.9);
    this.quietFor = this.inCombat ? 0 : this.quietFor + dt;
    if (!this.inCombat && this.mode === 'playing') {
      // The hero recovers in safety; the Pilgrim handles the actual regeneration.
    }
  }

  protected updateAudioMood(): void {
    let mood: 'explore' | 'combat' | 'boss' | 'victory' = 'explore';
    if (this.mode === 'victory' || this.victoryTimer > 0) mood = 'victory';
    else if (this.enemies.activeBoss) mood = 'boss';
    else if (this.inCombat) mood = 'combat';
    if (mood !== this.currentMood && this.started) {
      this.currentMood = mood;
      this.audio.setMood(mood);
    }
  }

  protected updateVictoryCountdown(dt: number): void {
    if (this.victoryTimer <= 0) return;
    this.victoryTimer -= dt;
    if (this.victoryTimer > 1.7 && this.lastBossClear <= 0) {
      this.lastBossClear = this.elapsed;
    }
    if (this.victoryTimer <= 1.6 && this.lastBossClear > 0) {
      if (this.elapsed - this.lastBossClear > 0.4) {
        this.enemies.clearAllEnemies(false);
        this.enemies.clearHazards();
        this.lastBossClear = -1;
      }
    }
    if (this.victoryTimer <= 0 && !this.victoryShown) {
      this.victoryShown = true;
      this.resetSkillModes();
      this.mode = 'victory';
      this.playerSpeed = 0;
      this.clearTarget();
      this.aimMarker.visible = false;
      this.ui.setInteraction(null);
      this.ui.showVictory(
        this.pilgrim?.playTime ?? 0,
        this.pilgrim?.level ?? 1,
        this.pilgrim?.itemsFound ?? 0,
      );
      this.audio.setMood('victory');
      this.audio.victory();
      this.currentMood = 'victory';
      this.save();
    }
  }

  protected updateInteractionTarget(): void {
    // #58: loot left on the ground (a full backpack) can be taken in any zone.
    let loot: InteractTarget | null = null;
    if (this.groundLootStore && this.groundLootStore.count > 0) {
      this.groundLootStore.update(this.elapsed);
      const pile = this.groundLootStore.nearest(this.playerPos.x, this.playerPos.z, 2.4);
      if (pile) loot = { kind: 'loot', lootId: pile.id, label: `Take ${pileName(pile.entry)}`, distance: Math.hypot(pile.x - this.playerPos.x, pile.z - this.playerPos.z) };
    }
    if (!this.pilgrim || this.mode !== 'playing' || this.victoryTimer > 0 || this.world.zone !== 'valley') {
      this.setInteractPrompt(this.pilgrim && this.mode === 'playing' ? loot : null);
      return;
    }
    if (
      this.flight.active &&
      this.playerPos.y - this.world.heightAt(this.playerPos.x, this.playerPos.z) > 3.2
    ) {
      this.setInteractPrompt(null);
      return;
    }
    if (this.activeShrine) {
      this.setInteractPrompt(null);
      return;
    }
    let target: InteractTarget | null = null;
    for (const id of ['verdant', 'tide', 'sun'] as ShrineId[]) {
      if (this.pilgrim.litShrines[id]) continue;
      const location = this.world.locations.shrines[id];
      const distance = distanceXZ(this.playerPos, location);
      if (distance < 5.4 && (!target || distance < target.distance)) {
        target = {
          kind: 'shrine',
          shrine: id,
          label: 'Awaken the Halo Stone',
          distance,
        };
      }
    }

    const allLit = this.pilgrim.sandbox || this.pilgrim.litShrineCount >= 3;
    if (
      allLit &&
      !this.bossSpawned &&
      !this.pilgrim.bossDefeated &&
      distanceXZ(this.playerPos, this.world.locations.crown) < 8.6
    ) {
      target = {
        kind: 'crown',
        label: 'Face the Hollow Warden',
        distance: distanceXZ(this.playerPos, this.world.locations.crown),
      };
    }
    // #24: at Emberwick's well, once the raid is beaten and something lies broken.
    if (!target && this.raid.state !== 'active') {
      const well = distanceXZ(this.playerPos, _vecA.set(EMBERWICK.well.x, 0, EMBERWICK.well.z));
      if (well < 3.6 && this.world.villageDamaged()) {
        target = { kind: 'restore', label: 'Restore Emberwick', distance: well };
      }
    }
    if (!target) target = loot;
    // #236: something lying there that the market wants.
    this.world.finds.update(this.playerPos.x, this.playerPos.z, turnAt(this.pilgrim.playTime));
    if (!target && !this.inCombat) {
      const find = this.world.finds.nearest(this.playerPos.x, this.playerPos.z, 1.9);
      if (find) target = { kind: 'find', find: find.key, label: `Pick up the ${CONSUMABLES[find.id].name}`, distance: Math.hypot(find.x - this.playerPos.x, find.z - this.playerPos.z) };
    }
    // #148: food for animals at the market.
    if (!target && this.raid.state !== 'active') {
      for (const at of STALLS) {
        const distance = Math.hypot(at.x - this.playerPos.x, at.z - this.playerPos.z);
        if (distance < 3.6 && this.companions.wants()) target = { kind: 'stall', label: 'Take food for animals', distance };
      }
    }
    if (!target) for (const at of MARKET) {
      const distance = Math.hypot(at.x - this.playerPos.x, at.z - this.playerPos.z);
      if (distance < 3.6 && !this.inCombat) target = { kind: 'market', label: 'Look at the wares', distance };
    }
    // #148: an animal within reach that is at ease.
    let second: string | null = null;
    if (!target && !this.inCombat && !this.flight.active) {
      const friend = this.world.wildlife?.willing();
      const mine = friend && this.companions.of(friend.brain);
      second = this.companions.offer(friend ?? null);
      if (friend) target = { kind: 'pet', label: mine ? `${friend.kind === 'horse' ? 'Stroke' : 'Pet'} ${mine.name}` : (PET_LABEL[friend.kind] ?? 'Pet it'), distance: distanceXZ(this.playerPos, _vecA.set(friend.x, 0, friend.z)) };
    }
    if (!target) target = this.homeTarget();
    // #233: the folk of Lastlight have a word for whoever stops by.
    if (this.dialogue.open) target = null;
    else if ((!target || target.kind === 'pet' || target.kind === 'sit') && !this.inCombat && !this.flight.active) {
      // Between an animal and a person the nearer one has the key.
      const near = this.world.talk.nearest(this.playerPos.x, this.playerPos.z, 2.8);
      // Before a stool at the bar stands somebody one looks at: them, not the stool (#286).
      if (near && (target?.kind === 'sit' ? this.looksAt(near.id) : near.distance < (target?.distance ?? Infinity))) {
        target = { kind: 'talk', label: `Talk to ${this.world.talk.voice(near.id).name}`, distance: near.distance, folk: near.id };
        // The animal's wish would read like the person's. The smith has wares as well.
        second = near.id === SMITH ? STORES.smith.label : null;
      }
    }
    this.setInteractPrompt(target, second);
    if (target?.kind === 'shrine') {
      this.fireHint('shrine', `Press ${this.keyOf('interact')} at the Halo Stone. The Hollow will come to stop you.`, 4500);
    }
  }

  /** Whether the hero is turned to somebody, more than to the seat within reach. */
  private looksAt(id: number): boolean {
    const seat = this.world.seatNear(this.playerPos);
    if (!seat || !this.world.talk.face(id, _vecA)) return false;
    const off = (x: number, z: number): number => Math.abs(Math.atan2(Math.sin(Math.atan2(x - this.playerPos.x, z - this.playerPos.z) - this.playerFacing), Math.cos(Math.atan2(x - this.playerPos.x, z - this.playerPos.z) - this.playerFacing)));
    const turned = off(_vecA.x, _vecA.z);
    return turned < 0.5 && turned < off(seat.x, seat.z) - 0.08;
  }

  /** #235: eye to eye with whoever is spoken to. */
  protected readonly dialogue = new Dialogue({
    voice: (id) => this.world.talk.voice(id),
    face: (id, out) => this.world.talk.face(id, out),
    said: (id, line) => {
      this.world.talk.said(id, line);
      if (line) return;
      const { showing } = this;
      this.showing = null;
      if (showing && this.loco.wanted === 0 && this.mode === 'playing' && !this.inCombat) this.openStore(showing);
    },
    chose: (id, choice) => {
      this.showing = choice.store ?? null;
      this.world.talk.chose(id, choice);
    },
    ready: (id) => this.world.talk.ready(id),
    show: (view) => this.ui.talk.show(view, this.keyOf('interact')),
  });

  /** #286: whose wares come up when this talk ends. */
  private showing: StoreId | null = null;

  protected override answerTalk(i: number, pick: boolean): void {
    if (pick) this.dialogue.choose(i);
    else this.dialogue.point(i);
  }

  /** #281: while somebody talks, the numbers, the arrows and Enter are for the answers; none of them reaches a skill. */
  protected talkKey(code: string, repeat: boolean): boolean {
    const { dialogue } = this;
    if (!dialogue.open) return false;
    const number = /^(?:Digit|Numpad)([0-9])$/.exec(code);
    if (number) {
      if (!repeat) dialogue.choose(Number(number[1]) - 1);
      return true;
    }
    if (code === 'ArrowUp' || code === 'ArrowDown') dialogue.move(code === 'ArrowUp' ? -1 : 1);
    else if (code === 'Enter' || code === 'NumpadEnter') {
      if (!repeat) dialogue.confirm();
    } else return code === 'ArrowLeft' || code === 'ArrowRight';
    return true;
  }

  private beginTalk(folk: number): void {
    this.moveTarget = null;
    this.setInteractPrompt(null);
    this.dialogue.start(folk);
  }

  /** The hero stands and looks at them; a step, a blow or a panel ends it. */
  private updateTalk(): void {
    const { dialogue } = this;
    if (!dialogue.open) return;
    if (this.loco.wanted > 0 || this.airborne || this.inCombat || this.flight.active || this.dash !== null || this.mode !== 'playing' || this.ui.hasOpenPanel() || this.pilgrim?.dead) {
      dialogue.end();
      return;
    }
    this.world.talk.greet(dialogue.with, this.playerPos.x, this.playerPos.z);
    if (this.world.talk.face(dialogue.with, _vecA)) this.playerFacing = Math.atan2(_vecA.x - this.playerPos.x, _vecA.z - this.playerPos.z);
  }

  /** #236: the couch or the bed the hero has gone to; null on their feet. */
  private resting: Pick<RestSpot, 'kind' | 'view'> & { facing: number; seat?: WorldSeat } | null = null;
  /** Seconds the view still turns to face them. */
  private restTurn = 0;

  protected override indoors(): boolean {
    if (this.world.rooms?.inside) return true;
    return this.world.home !== null && this.world.zone === 'valley' && this.playerPos.y < this.world.home.level + HOME.ceiling && insideHome(this.playerPos.x, this.playerPos.z);
  }

  /** #286: a hall leaves the camera more room than a kitchen. */
  protected override roomBoom(): number {
    return this.world.rooms?.inside?.house.boom ?? super.roomBoom();
  }

  /** What the house has for the hand: its door, a place to sit, a place to lie, or getting up again. */
  private homeTarget(): InteractTarget | null {
    const { home } = this.world;
    if (this.inCombat || this.flight.active || this.ride.mounted) return null;
    if (this.resting) {
      const table = this.tableOf(this.resting.seat);
      return table ? { kind: 'order', label: STORES[table].label, distance: 0, store: table } : { kind: 'rise', label: 'Get up', distance: 0 };
    }
    const seat = this.world.seatNear(this.playerPos);
    const store = this.world.storeNear(this.playerPos);
    const far = seat ? Math.hypot(seat.x - this.playerPos.x, seat.z - this.playerPos.z) : Infinity;
    if (store && store.distance < far + 0.6) return { kind: 'store', label: STORES[store.store].label, distance: Math.min(1.6, store.distance), store: store.store };
    if (seat) return { kind: 'sit', label: 'Sit down', distance: far };
    if (!home) return null;
    const { x, y, z } = this.playerPos;
    if (Math.abs(y - home.level) > 1.4) return null;
    const offer = homeOffer(x, z);
    if (!offer) return null;
    if ('door' in offer) return { kind: 'door', label: home.open ? 'Close the door' : 'Open the door', distance: offer.door };
    return { kind: offer.rest.kind, label: offer.rest.label, distance: offer.distance };
  }

  /** At a table of the café or the tavern one is served. */
  private tableOf(seat: WorldSeat | undefined): StoreId | null {
    const store = seat && STORE_AT[seat.piece]?.[0];
    return store && STORES[store].served ? store : null;
  }

  private useDoor(): void {
    const { home } = this.world;
    if (!home) return;
    if (!home.turnDoor(!home.open, this.playerPos)) {
      this.ui.showTutorial('You are standing in the doorway.', 2200);
      return;
    }
    this.audio.cue('strike:wood:force', { at: home.doorAt(_vecA), gain: home.open ? 0.22 : 0.4 });
  }

  private goToRest(): void {
    const { home } = this.world;
    const seat = this.world.seatNear(this.playerPos);
    if (seat) {
      this.settle({ kind: 'sit', facing: seat.yaw, view: { round: 0.55, pitch: 0.14 }, seat });
      this.mage.rest.at.set(seat.x, seat.y, seat.z);
      return;
    }
    const offer = homeOffer(this.playerPos.x, this.playerPos.z);
    if (!home || !offer || !('rest' in offer)) return;
    const { rest } = offer;
    this.settle({ kind: rest.kind, facing: HOME.yaw + rest.turn, view: rest.view });
    home.spot(rest.x, rest.y, rest.z, this.mage.rest.at);
  }

  private settle(resting: NonNullable<EncounterDirector['resting']>): void {
    this.resting = resting;
    this.restTurn = 1.6;
    this.moveTarget = null;
    this.loco.halt();
    this.mage.putAway();
    this.mage.rest.kind = resting.kind;
    this.setInteractPrompt(null);
  }

  /** Down onto it and up again; a step, a leap, a blow or a fight gets the hero up. */
  private updateRest(dt: number): void {
    const { rest } = this.mage;
    const spot = this.resting;
    if (spot && (this.loco.wanted > 0 || this.airborne || this.inCombat || this.flight.active || this.dash !== null || (this.mode !== 'playing' && !this.ui.hasOpenPanel()) || this.mage.action.id !== null || this.pilgrim?.dead || !(spot.seat || this.indoors()))) this.resting = null;
    if (!this.resting) {
      if (rest.weight > 0) rest.weight = Math.max(0, rest.weight - dt / (this.loco.wanted > 0 ? 0.38 : 0.6));
      return;
    }
    rest.weight = Math.min(1, rest.weight + dt / (rest.kind === 'lie' ? 1.25 : 0.85));
    const { facing } = this.resting;
    this.playerFacing = dampAngle(this.playerFacing, facing, 7, dt);
    // The view comes round to where they can be seen, unless the player turns it.
    if (this.restTurn > 0) {
      this.restTurn = this.orbitDragging ? 0 : this.restTurn - dt;
      this.cameraYaw = dampAngle(this.cameraYaw, facing + this.resting.view.round, 3.2, dt);
      this.cameraPitch = THREE.MathUtils.damp(this.cameraPitch, this.resting.view.pitch, 3.2, dt);
    }
  }

  protected override talkView(dt: number): void {
    this.updateRest(dt);
    this.updateTalk();
    if (!this.dialogue.open && this.dialogue.share === 0) return;
    if (!this.mage.headPosition(_vecB)) _vecB.copy(this.playerPos).setY(this.playerPos.y + 1.6);
    this.dialogue.view(this.camera, _vecB, dt);
    // The hero's own head and hair are not in the hero's eyes.
    this.mage.root.visible = this.dialogue.share < 0.55;
  }

  /** Escape: out of a talk first. */
  protected override leaveTalk(): boolean {
    // An open sheet closes first: at the table one looks up from the card.
    if (this.ui.hasOpenPanel()) return false;
    if (this.resting) {
      this.resting = null;
      return true;
    }
    if (!this.dialogue.open) return false;
    this.dialogue.end();
    return true;
  }

  protected setInteractPrompt(target: InteractTarget | null, second: string | null = null): void {
    this.currentInteractTarget = target;
    this.lastInteractLabel = target?.label ?? '';
    this.ui.setInteraction(target ? target.label : null, second ? { key: this.keyOf('companion'), label: second } : null);
  }

  /** #244: what a click along this ray means, of all there is to act on within `reach` metres of the hero. */
  protected thingAlong(ray: THREE.Ray, reach: number): ClickedThing | null {
    let best: ClickedThing | null = null;
    let nearest = Infinity;
    const p = this.playerPos;
    const look = (kind: ClickedThing['kind'], x: number, y: number, z: number, size: number, folk?: number): void => {
      if (Math.hypot(x - p.x, z - p.z) > reach) return;
      _vecC.set(x, y, z);
      if (ray.distanceToPoint(_vecC) > size) return;
      const along = _vecC.sub(ray.origin).dot(ray.direction);
      if (along <= 0 || along >= nearest) return;
      nearest = along;
      best = { kind, x, z, folk };
    };
    this.groundLootStore?.each((pile) => look('loot', pile.x, this.world.heightAt(pile.x, pile.z) + 0.3, pile.z, 0.8));
    if (this.world.zone !== 'valley' || this.activeShrine || !this.pilgrim) return best;
    this.world.talk.each((id) => {
      if (!this.world.talk.face(id, _vecB)) return;
      const { x, y, z } = _vecB;
      for (const down of [0.05, 0.6, 1.2]) look('talk', x, y - down, z, down ? 0.45 : 0.3, id);
    });
    const { home } = this.world;
    if (home) {
      const { x, y, z } = home.doorAt(_vecB);
      for (const by of [-0.7, 0, 0.7]) look('door', x, y + by, z, 0.6);
      // Only from within: nobody walks to a bed through a wall.
      if (this.indoors()) for (const spot of REST_SPOTS) {
        const at = home.spot(spot.x, spot.y, spot.z, _vecB);
        look(spot.kind, at.x, at.y, at.z, spot.kind === 'lie' ? 0.9 : 0.7);
      }
    }
    this.world.wildlife?.pettable((x, y, z) => look('pet', x, y + 0.45, z, 0.75));
    for (const id of ['verdant', 'tide', 'sun'] as ShrineId[]) {
      const at = this.world.locations.shrines[id];
      if (!this.pilgrim.litShrines[id]) look('shrine', at.x, this.world.heightAt(at.x, at.z) + 1.6, at.z, 2.2);
    }
    if (this.companions.wants()) for (const at of STALLS) look('stall', at.x, this.world.heightAt(at.x, at.z) + 1, at.z, 1.6);
    this.world.finds.each((f) => look('find', f.x, this.world.heightAt(f.x, f.z) + 0.1, f.z, 0.5));
    for (const at of MARKET) look('market', at.x, this.world.heightAt(at.x, at.z) + 1, at.z, 1.6);
    if (this.world.villageDamaged()) look('restore', EMBERWICK.well.x, this.world.heightAt(EMBERWICK.well.x, EMBERWICK.well.z) + 1, EMBERWICK.well.z, 1.6);
    return best;
  }

  protected interact(): void {
    if (!this.pilgrim || this.mode !== 'playing' || this.ui.hasOpenPanel()) return;
    if (this.dialogue.open) {
      this.dialogue.confirm();
      return;
    }
    const target = this.currentInteractTarget;
    if (!target) return;
    if (target.kind === 'shrine' && target.shrine) {
      this.beginShrineEncounter(target.shrine);
    } else if (target.kind === 'crown') {
      this.beginBossEncounter();
    } else if (target.kind === 'loot' && target.lootId !== undefined) {
      this.pickUpLoot(target.lootId);
    } else if (target.kind === 'stall') {
      this.companions.stock();
    } else if (target.kind === 'find' && target.find) {
      this.pickUpFind(target.find);
    } else if (target.kind === 'market') {
      this.moveTarget = null;
      this.shopOf = null;
      this.ui.openShop(null);
    } else if ((target.kind === 'store' || target.kind === 'order') && target.store) {
      this.openStore(target.store);
    } else if (target.kind === 'talk' && target.folk !== undefined) {
      this.beginTalk(target.folk);
    } else if (target.kind === 'door') {
      this.useDoor();
    } else if (target.kind === 'sit' || target.kind === 'lie') {
      this.goToRest();
    } else if (target.kind === 'rise') {
      this.resting = null;
    } else if (target.kind === 'pet') {
      this.petAnimal();
    } else if (target.kind === 'restore') {
      const n = this.world.resetRegion('emberwick');
      this.ui.showBanner('VILLAGE RESTORATION', 'Emberwick', `${n} homes and hearths stand again.`, 4200);
      this.audio.bossAwaken();
      this.setInteractPrompt(null);
      this.save();
    }
  }

  private keeper: CompanionKeeper | null = null;

  /** #148: tamed animals. */
  protected get companions(): CompanionKeeper {
    if (!this.keeper) {
      const keeper = new CompanionKeeper({
        pilgrim: () => this.pilgrim,
        wildlife: () => this.world.wildlife,
        give: (friend) => this.petAnimal(friend, true),
        say: (eyebrow, title, sub) => this.ui.toast('rare', eyebrow, title, sub, 4200),
        glad: () => this.mage.emote('laugh', 3),
        key: () => this.keyOf('companion'),
        changed: () => {
          this.audio.pickup(1);
          this.ui.refreshPanels();
          this.save();
        },
        scene: this.scene,
      });
      this.keeper = keeper;
      this.disposers.push(() => keeper.dispose());
    }
    return this.keeper;
  }

  protected override tellCompanion(what: 'follow' | 'home' | 'rename' | 'release', i: number, name = ''): void {
    const one = this.pilgrim?.companions[i];
    if (!one) return;
    if (what === 'rename') this.companions.rename(one, name);
    else if (what === 'release') this.companions.release(one);
    else this.companions.order(one, what);
  }

  private pickUpFind(key: string): void {
    const pilgrim = this.pilgrim!;
    const find = this.world.finds.nearest(this.playerPos.x, this.playerPos.z, 3);
    if (!find || find.key !== key) return;
    const meta = CONSUMABLES[find.id];
    if (pilgrim.addConsumable(find.id) > 0) {
      this.ui.toast('common', 'BACKPACK FULL', meta.name, 'It stays where it is until you have room.', 2600);
      return;
    }
    this.world.finds.take(key);
    this.playerFacing = Math.atan2(find.x - this.playerPos.x, find.z - this.playerPos.z);
    this.audio.pickup(0);
    this.ui.toast('common', 'FOUND', meta.name, `${countOf(pilgrim.bag, find.id)} in your backpack. The market in Lastlight wants them.`, 2400);
    this.setInteractPrompt(null);
    this.ui.refreshPanels();
    this.save();
  }

  protected override shopGift(): boolean {
    return this.companions.wants();
  }

  /** #284: the shop one stands in; null: Lastlight's market. */
  private shopOf: StoreId | null = null;

  /** #236: something bought, sold or traded at the market. */
  protected override shopWish(wish: ShopWish): void {
    const pilgrim = this.pilgrim;
    if (!pilgrim) return;
    if (wish.what === 'gift') {
      this.companions.stock();
      return;
    }
    const no = (why: Refusal): void => {
      this.audio.ui();
      if (why === 'room') this.ui.toast('common', 'BACKPACK FULL', 'No room for it', 'Sell or discard something first.', 2600);
      this.ui.refreshPanels();
    };
    if (wish.what === 'sell') {
      if (!sell(pilgrim, wish.id, wish.all)) return;
      pilgrim.bagChanged();
    } else if (wish.what === 'relic') {
      const got = buyRelic(pilgrim, wish.id, this.shopOf);
      if (typeof got === 'string') return no(got);
      this.ui.markNewItems(1);
    } else if (wish.what === 'suit') {
      const got = buySuit(pilgrim, wish.id);
      if (!isSuit(got)) return no(got);
      this.ui.toast('rare', 'MADE TO MEASURE', SUITS[got].name, pilgrim.harness.worn === got ? 'You wear it now. Helmet and clothes are chosen in the backpack.' : `It is yours. Press ${this.actionKey('inventory')} to wear it.`, 4600);
      this.ui.showHarness();
      void this.wearHarness();
    } else if (wish.what === 'serve') {
      const id = wish.id as ConsumableId;
      const got = serve(pilgrim, id);
      if (got !== true) return no(got);
      const { heal, focus, name, flavor } = CONSUMABLES[id];
      pilgrim.hp = Math.min(pilgrim.stats.maxHp, pilgrim.hp + Math.round(pilgrim.stats.maxHp * heal));
      pilgrim.mana = Math.min(pilgrim.stats.maxMana, pilgrim.mana + Math.round(pilgrim.stats.maxMana * focus));
      this.ui.toast('common', 'AT YOUR TABLE', name, flavor, 4200);
    } else if (wish.what === 'stack') {
      const got = buyStack(pilgrim, wish.id as ConsumableId);
      if (got !== true) return no(got);
    } else {
      const got = barter(pilgrim, wish.id);
      if (typeof got === 'string') return no(got);
      if (got.relic) {
        this.ui.markNewItems(1);
        this.ui.toast(got.relic.rarity, 'TRADED', got.relic.name, `It lies in your backpack. Press ${this.actionKey('inventory')} to wear it.`, 4600);
      }
    }
    this.audio.pickup(wish.what === 'relic' || wish.what === 'suit' ? 2 : 1);
    this.ui.refreshPanels();
    this.ui.updateBadges();
    this.save();
  }

  /** #236: sunpence and glass from one that fell; no toast, a fight is no place to count money. */
  private takeSpoils(enemy: Enemy): void {
    const pilgrim = this.pilgrim!;
    const got = spoils(enemy.kind, enemy.elite, Math.abs(Math.sin(enemy.pos.x * 12.9898 + enemy.pos.z * 78.233) * 43758.5453) % 1);
    pilgrim.purse.pence += got.pence;
    if (got.glass) pilgrim.addConsumable('glass', got.glass);
    if (got.ore) pilgrim.addConsumable('starore', got.ore);
  }

  private openStore(store: StoreId): void {
    this.moveTarget = null;
    this.shopOf = store;
    this.ui.openShop(store);
  }

  protected companionKey(): void {
    if (!this.pilgrim || this.trainingRun || this.mode !== 'playing' || this.ui.hasOpenPanel() || this.world.zone !== 'valley') return;
    if (this.currentInteractTarget?.folk === SMITH) {
      this.openStore('smith');
      return;
    }
    const friend = this.inCombat || this.flight.active ? null : this.world.wildlife?.willing();
    this.companions.press(friend ?? null);
  }

  /** #148: down on a knee for a small one, a hand to the neck of a horse. Any step ends it. */
  protected petAnimal(friend = this.world.wildlife?.willing(), fed = false): void {
    if (!friend) return;
    friend.brain.pet();
    this.playerFacing = Math.atan2(friend.x - this.playerPos.x, friend.z - this.playerPos.z);
    // Sitting, a wolf looks a kneeling hero over the head (#235).
    const tall = friend.kind === 'horse' || friend.kind === 'wolf' || friend.kind === 'deer' || friend.kind === 'doe';
    // The hand is led to the fur every time: the bare kneel holds it in front of the nose (#235).
    this.pats++;
    this.patted = friend.brain;
    // #149: every third one makes them laugh.
    if (!fed && this.pats % 3 === 0) this.mage.emote('laugh', 2.4);
    if (!tall) this.mage.play('kneel');
    this.audio.cue(`pet:${friend.kind}`, { at: { x: friend.x, y: friend.y + 0.4, z: friend.z } });
    this.vfx.fondness(_vecA.set(friend.x, friend.y + (tall ? 1.5 : 0.42), friend.z), tall ? 0.5 : 0.22);
    this.setInteractPrompt(null);
  }

  private quietFor = 0;
  private pats = 0;
  private patted: Beast | null = null;

  /** Keep the hand on the head while it is petted there. */
  protected updatePat(dt: number): void {
    const { stroke } = this.mage;
    if (!this.patted) {
      stroke.on = false;
      return;
    }
    const moving = this.playerSpeed > 0.4 || this.airborne || this.inCombat;
    // Right on top of it no arm bends that way: back to arm's length, on the knee (#235).
    const { body, armsLength } = this.patted;
    const away = Math.hypot(this.playerPos.x - body.x, this.playerPos.z - body.z);
    const short = Math.min(armsLength - 0.04, 0.68) - away;
    if (!moving && short > 0 && away > 0.05) {
      const step = short * (1 - Math.exp(-7 * dt));
      this.playerPos.x += ((this.playerPos.x - body.x) / away) * step;
      this.playerPos.z += ((this.playerPos.z - body.z) / away) * step;
      this.playerFacing = Math.atan2(body.x - this.playerPos.x, body.z - this.playerPos.z);
    }
    stroke.on = !moving && (this.world.wildlife?.crown(this.patted, stroke.from, stroke.to) ?? false);
    stroke.tall = stroke.from.y - this.playerPos.y > 1.35;
    // Up to where the arm reaches the head.
    if (stroke.on) {
      const gap = Math.hypot(stroke.to.x - this.playerPos.x, stroke.to.z - this.playerPos.z);
      const far = gap - 0.6;
      if (far > 0) {
        const step = (far * (1 - Math.exp(-6 * dt))) / gap;
        this.playerPos.x += (stroke.to.x - this.playerPos.x) * step;
        this.playerPos.z += (stroke.to.z - this.playerPos.z) * step;
      }
    }
    if (moving || this.patted.state !== 'pet') this.patted = null;
  }

  /**
   * Emberwick (#24): the first arrival of a journey brings a Hollow raid from
   * the far side of the village; beating it offers the restoration at the
   * well. Raiders near the village keep its folk running.
   */
  protected updateEmberwick(dt: number): void {
    if (!this.pilgrim || this.world.zone !== 'valley') return;
    const d = Math.hypot(this.playerPos.x - EMBERWICK.x, this.playerPos.z - EMBERWICK.z);
    if (this.raid.state === 'idle') {
      if (d > EMBERWICK.radius - 8 || this.activeShrine || this.bossSpawned) return;
      const away = Math.atan2(EMBERWICK.z - this.playerPos.z, EMBERWICK.x - this.playerPos.x);
      const kinds = ['husk', 'husk', 'vanguard', 'archer', 'husk', 'wisp', 'husk'] as const;
      const points = kinds.map((kind, i) => {
        const a = away + (i - 3) * 0.26;
        const r = 30 + (i % 2) * 6;
        return { kind, x: EMBERWICK.x + Math.cos(a) * r, z: EMBERWICK.z + Math.sin(a) * r };
      });
      this.enemies.spawnRaid(points, this.pilgrim.level);
      this.raid = { state: 'active', alarm: 0 };
      this.ui.showBanner('HOLLOW RAID', 'Emberwick', 'The Hollow come for the village. Drive them out.', 4800);
      this.audio.bossAwaken();
      this.shake(0.2, 0.5);
      return;
    }
    if (this.raid.state !== 'active') return;
    let alive = 0;
    _threats.length = 0;
    for (const enemy of this.enemies.all) {
      if (!enemy.alive || enemy.groupId !== 'raid:emberwick') continue;
      alive++;
      if (_threats.length < 6) _threats.push({ x: enemy.pos.x, z: enemy.pos.z });
    }
    this.raid.alarm -= dt;
    if (this.raid.alarm <= 0 && _threats.length > 0) {
      this.raid.alarm = 0.5;
      this.world.alarmVillage(_threats);
    }
    if (alive === 0) {
      this.raid = { state: 'won', alarm: 0 };
      this.pilgrim.gainXp(60);
      this.ui.showBanner('EMBERWICK IS SAFE', 'The raid is broken', 'Its folk will come home once it is quiet.', 4800);
      const atWell = Math.hypot(this.playerPos.x - EMBERWICK.well.x, this.playerPos.z - EMBERWICK.well.z) < 6;
      if (!atWell) this.fireHint('restore', `Press ${this.keyOf('interact')} at the well in the square to restore Emberwick.`, 6000);
    }
  }

  protected beginShrineEncounter(id: ShrineId): void {
    if (!this.pilgrim || this.activeShrine || this.pilgrim.litShrines[id]) return;
    this.activeShrine = id;
    this.clearTarget();
    this.enemies.spawnShrineWave(id, this.pilgrim.level);
    this.audio.bossAwaken();
    this.shake(0.28, 0.65);
    const name =
      id === 'verdant' ? 'Stone of Moss' : id === 'tide' ? 'Stone of Tide' : 'Stone of Embers';
    this.ui.showBanner(
      'A HALO STONE STIRS',
      name,
      'The Hollow are drawn to the light. Break them.',
      4800,
    );
    this.refreshQuest();
    this.setInteractPrompt(null);
  }

  /** #14 harness: run a shrine siege without walking to it. */
  debugSiege(): {
    begin: (id: ShrineId) => boolean;
    state: () => { active: ShrineId | null; lit: string[]; remaining: number; kinds: string[]; targets: Array<{ x: number; z: number }> };
    at: (id: ShrineId) => { x: number; z: number };
  } {
    return {
      begin: (id) => {
        if (!this.pilgrim || this.activeShrine || this.pilgrim.litShrines[id]) return false;
        const at = this.world.locations.shrines[id];
        this.playerPos.set(at.x + 7, this.world.heightAt(at.x + 7, at.z + 7), at.z + 7);
        this.mage.root.position.copy(this.playerPos);
        this.beginShrineEncounter(id);
        return this.activeShrine === id;
      },
      state: () => {
        const group = this.activeShrine ? `shrine:${this.activeShrine}` : '';
        const live = this.enemies.all.filter((e) => e.alive && e.groupId === group);
        return {
          active: this.activeShrine,
          lit: this.pilgrim ? (Object.keys(this.pilgrim.litShrines) as ShrineId[]).filter((k) => this.pilgrim?.litShrines[k]) : [],
          remaining: live.length,
          kinds: live.map((e) => (e.elite ? 'vanguard' : e.kind)),
          targets: live.map((e) => ({ x: e.pos.x, z: e.pos.z })),
        };
      },
      at: (id) => ({ x: this.world.locations.shrines[id].x, z: this.world.locations.shrines[id].z }),
    };
  }

  /** #152: the arrival, the dusk and the fall of a boss. */
  protected readonly bossPresence = new BossPresence({
    dread: (amount) => this.world.setDread(amount),
    sky: (amount, now) => this.world.setCourtSky(amount, now),
    music: (phase) => this.audio.setBossPhase(phase),
    hush: () => this.audio.hushForBoss(),
    ground: (x, z) => this.world.groundAt(x, z, this.playerPos.y + 1.2, 6),
    strike: (arriving) => {
      this.audio.bossAwaken();
      if (arriving && this.enemies.activeBoss) this.audio.cue('warden:name', { at: this.enemies.activeBoss.pos });
      // Under its name nothing may stand before its face.
      if (!arriving) this.vfx.crownAwaken((this.enemies.activeBoss?.pos ?? this.world.locations.crown).clone());
      this.shake(0.7, 0.8);
    },
    raise: () => this.wardenRises(),
    beat: (id) => this.arrivalBeat(id),
  });

  /** `window.__aurelith.boss` (#152). */
  debugBoss(): { begin: () => void; state: () => BossPresence['state'] & { hp: number | null; mode: string }; wound: (ratio: number) => void; slay: () => void; tough: (times: number) => void } {
    const boss = (): Enemy | null => this.enemies.activeBoss;
    return {
      begin: () => this.beginBossEncounter(),
      state: () => ({ ...this.bossPresence.state, hp: boss() ? boss()!.hp / boss()!.maxHp : null, mode: this.mode }),
      wound: (ratio) => {
        const b = boss();
        if (b) b.hp = b.maxHp * ratio;
      },
      // For films: as many times its health, so a scripted fight lasts.
      tough: (times) => {
        const b = boss();
        if (!b) return;
        b.maxHp *= times;
        b.hp *= times;
      },
      slay: () => {
        const b = boss();
        if (b) this.enemies.damage(b, b.hp + 1, false);
      },
    };
  }

  /** The arrival holds the fight: the Warden stands, the camera moves. */
  protected updateArrival(dt: number): void {
    const boss = this.enemies.activeBoss;
    this.cameraFollowLive = false;
    if (!boss || !this.bossPresence.arrive(dt, this.camera, this.cameraLookTarget, this.playerPos, boss, this.getFollowPosition())) {
      this.mode = 'playing';
      if (boss) {
        boss.posed = false;
        // It lost sight of them while nobody could be hurt.
        boss.aggro = true;
        boss.model.present?.(null);
      }
      if (this.pilgrim) this.pilgrim.invuln = Math.max(this.pilgrim.invuln, 1.5);
    }
  }

  protected beginBossEncounter(): void {
    if (!this.pilgrim || this.bossSpawned || this.pilgrim.bossDefeated) return;
    if (!this.pilgrim.sandbox && this.pilgrim.litShrineCount < 3) return;
    this.bossSpawned = true;
    this.activeShrine = null;
    this.clearTarget();
    this.moveTarget = null;
    this.resetSkillModes();
    this.standAt(COURT.x, COURT.z + COURT.entry - 6);
    this.cameraYaw = 0;
    this.cameraPitch = CAMERA.defaultPitch;
    this.cameraChosen = false;
    this.settleDistance(this.defaultCameraDistance);
    this.cameraDistance = this.cameraDistanceTarget;
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
    this.dash = null;
    this.dashCooldown = 0;
    this.jumpOffset = 0;
    this.jumpVelocity = 0;
    this.airborne = false;
    this.resetLocomotion();
    this.fovKick = 0;
    this.rollKick = 0;
    this.camera.position.copy(this.getFollowPosition());
    this.cameraLookTarget.copy(this.playerPos).add(_vecA.set(0, 1.55, 0));
    this.camera.lookAt(this.cameraLookTarget);
    this.pilgrim.invuln = Math.max(this.pilgrim.invuln, 1.5);
    const boss = this.enemies.spawnBoss(this.pilgrim.level, { x: COURT.x, z: COURT.z - 6 });
    boss.posed = true;
    this.audio.setMood('boss');
    this.currentMood = 'boss';
    this.keys.clear();
    this.playerSpeed = 0;
    boss.facing = Math.atan2(this.playerPos.x - boss.pos.x, this.playerPos.z - boss.pos.z);
    this.bossPresence.begin(this.baseFov);
    this.storm.clear();
    this.mode = 'arrival';
    this.ui.setBoss(boss, 1);
    this.uiBossVisible = true;
    this.refreshQuest();
    this.setInteractPrompt(null);
  }

  protected override giantNear(): number {
    const boss = this.enemies.activeBoss;
    if (!boss?.model.act) return 0;
    return 1 - THREE.MathUtils.smoothstep(distanceXZ(this.playerPos, boss.pos), 13, 25) * 0.75;
  }

  /** What the Warden's moves do to the picture and the sound (#152). */
  protected override onBossBeat(enemy: Enemy, beat: Beat, x: number, z: number, yaw: number): void {
    const { matter: m, kit } = this.vfx;
    const ground = (px: number, pz: number): number => this.world.heightAt(px, pz);
    const y = ground(x, z);
    const at = _vecA.set(x, y + 2, z);
    // Near it the whole floor shakes; from the far side of the Court it is only felt.
    const near = 1 - 0.6 * Math.min(1, distanceXZ(this.playerPos, enemy.pos) / 34);
    if (beat === 'draw') {
      this.audio.cue('warden:swing', { at });
      this.audio.cue('warden:effort', { at });
    } else if (beat === 'move') this.audio.cue('warden:move', { at });
    else if (beat === 'hurt') this.audio.cue('warden:hurt', { at });
    else if (beat === 'swing') {
      const back = enemy.mind?.move === 'back';
      wardenGale(m, kit, x, y, z, yaw, 9, back ? -1 : 1);
      this.shake(0.4 * near, 0.35);
    } else if (beat === 'slam') {
      wardenSlam(m, kit, x, y, z, yaw, ground);
      this.audio.cue('warden:slam', { at });
      this.shake(1.1 * near, 0.9);
      this.combatKick(5 * near);
    } else if (beat === 'erupt') {
      wardenErupt(m, kit, x, y, z, ground);
      this.audio.cue('warden:erupt', { at });
      this.shake(1.2 * near, 1.1);
      this.combatKick(6 * near);
    } else if (beat === 'land') {
      wardenLand(m, kit, x, y, z, ground);
      this.audio.cue('warden:slam', { at });
      this.shake(1.3 * near, 1);
      this.combatKick(7 * near);
    } else if (beat === 'cast') this.audio.cue('warden:cast', { at });
    else if (beat === 'charge' || beat === 'inhale') this.audio.cue('warden:growl', { at });
    else if (beat === 'roar') {
      wardenRoar(m, kit, x, y, z);
      this.audio.cue('warden:roar', { at });
      this.shake(0.9, 1.6);
      hudFx.focus(0.8);
    }
  }

  protected override onBossStep(enemy: Enemy, x: number, z: number, haste: number): void {
    const y = this.world.heightAt(x, z);
    wardenStep(this.vfx.matter, x, y, z, haste);
    this.audio.cue('warden:step', { at: _vecA.set(x, y, z) });
    // Every other step the point of the sword goes over the flagstones behind it.
    this.dragging = !this.dragging;
    if (this.dragging && enemy.model.place) {
      const tip = enemy.model.place('sword', _vecB, 0, 0, 7.1);
      const floor = this.world.heightAt(tip.x, tip.z);
      if (tip.y - floor < 1.2) {
        tip.y = floor;
        wardenDrag(this.vfx.matter, tip.x, tip.y, tip.z);
        this.audio.cue('warden:drag', { at: tip });
      }
    }
    const near = 1 - Math.min(1, Math.hypot(this.playerPos.x - x, this.playerPos.z - z) / 26);
    this.shake((0.1 + 0.2 * haste) * near, 0.22);
  }

  private markHeard = -1;
  private dragging = false;
  private breathIn = 4;

  /** The storm over the Court: seen, then heard, all through the arrival and the fight. */
  private readonly storm = new CourtStorm(COURT, {
    bolt: (x, z, power, y) => {
      courtBolt(this.vfx.matter, this.vfx.kit, x, y ?? this.world.heightAt(x, z), z, power, y === undefined);
    },
    flash: (amount) => {
      if (!this.settings.get().accessibility.reduceFlashing) mood.flash = Math.max(mood.flash, amount);
    },
    thunder: (x, z, near) => {
      // From its side of the sky, near enough to fill it: loudness is the cue's own.
      const eye = this.camera.position;
      const d = Math.max(1, Math.hypot(x - eye.x, z - eye.z));
      const k = Math.min(1, (near ? 9 : 15) / d);
      this.audio.cue(near ? 'thunder:near' : 'thunder:far', { at: _vecD.set(eye.x + (x - eye.x) * k, eye.y + 5, eye.z + (z - eye.z) * k) });
      this.shake(near ? 0.3 : 0.1, 0.5);
    },
    rand: Math.random,
  });

  /** What goes on round the Warden whatever it does: the storm, its breath, fire on a blade that is about to come. */
  protected updateCourt(dt: number): void {
    const boss = this.enemies.activeBoss;
    const { arriving, phase } = this.bossPresence.state;
    // In the arrival the strikes belong to the sword.
    this.storm.update(dt, boss?.model.act && !arriving && this.mode === 'playing' ? phase : 0, this.camera.position);
    if (!boss?.mind || !boss.model.place || arriving || this.mode !== 'playing') return;
    if (boss.mind.windup > 0.04 && boss.mind.windup < 0.75) {
      const at = boss.model.place('sword', _vecB, 0, 0, 2.4 + Math.random() * 4.8);
      wardenKindle(this.vfx.matter, at.x, at.y, at.z, 1 - boss.mind.windup / 0.75);
    }
    this.breathIn -= dt;
    if (this.breathIn > 0 || boss.mind.busy) return;
    this.breathIn = 4 + Math.random() * 3.5;
    this.audio.cue(Math.random() < 0.4 ? 'warden:growl' : 'warden:breath', { at: boss.model.place('Head', _vecB) });
  }

  protected override onBossMark(mark: Mark): void {
    wardenMark(this.vfx.matter, this.vfx.kit, mark, (x, z) => this.world.heightAt(x, z));
    // Seven lanes at once are one fire.
    if (mark.leaves !== 'fire' || this.elapsed - this.markHeard < 0.2) return;
    this.markHeard = this.elapsed;
    this.audio.cue('warden:fire', { at: _vecA.set(mark.x, this.world.heightAt(mark.x, mark.z) + 1, mark.z) });
    this.shake(0.35, 0.4);
  }

  private pinHeight = { x: NaN, z: NaN, y: 0 };
  /** #253: the player's pin in the view, and its end when the hero is there. */
  private updatePin(): void {
    const pin = this.trainingRun ? null : this.ui.pins.at;
    if (!pin) {
      this.ui.pinSign.update(null, 0, 0, false, 0);
      return;
    }
    const away = Math.hypot(pin.x - this.playerPos.x, pin.z - this.playerPos.z);
    if (away < PIN_REACHED) {
      this.ui.pins.set(null);
      this.ui.showTutorial(STRINGS.map.arrived, 2200);
      return;
    }
    const top = this.pinHeight;
    if (top.x !== pin.x || top.z !== pin.z) Object.assign(top, { x: pin.x, z: pin.z, y: this.world.heightAt(pin.x, pin.z) + 2.4 });
    const at = _vecA.set(pin.x, top.y, pin.z).applyMatrix4(this.camera.matrixWorldInverse);
    const behind = at.z > -0.1;
    const reach = Math.max(0.1, Math.abs(at.z)) * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const px = window.innerHeight / 2 / reach;
    this.ui.pinSign.update(pin, (behind ? -at.x : at.x) * px, -at.y * px, behind, away);
  }

  /** Looking that way at once, the camera behind. */
  protected faceTo(facing: number): void {
    this.playerFacing = facing;
    this.mage.setFacing(facing, true);
    this.loco.reset(facing);
    this.cameraYaw = facing + Math.PI;
  }

  private curtain: HTMLElement | null = null;
  /** #253: a town chosen on the map: the picture goes dark, the hero stands there, and it comes back. */
  protected override travelTo(place: Place | AreaName): void {
    const to = place.travel;
    if (!to || !this.pilgrim || this.pilgrim.dead || this.trainingRun || this.curtain || !mayTravel(to, { capital: this.pilgrim.capitalSeen })) return;
    if (this.inCombat) {
      this.ui.showTutorial(STRINGS.map.noTravel, 2600);
      return;
    }
    const curtain = document.createElement('div');
    curtain.className = 'travel-curtain';
    document.body.append(curtain);
    this.curtain = curtain;
    // Laid out once before it is drawn, or it does not fade.
    void curtain.offsetWidth;
    curtain.classList.add('is-drawn');
    // #265: Caldrath is raised behind the title; whoever leaves in the first seconds waits for it in the dark.
    const raised = to.after === 'capital' ? this.raiseCaldrath() : Promise.resolve();
    const dark = new Promise((resolve) => window.setTimeout(resolve, 320));
    void Promise.allSettled([dark, raised]).then(([, land]) => {
      if (land.status === 'fulfilled' && this.pilgrim && !this.pilgrim.dead && !this.trainingRun && !this.inCombat && this.mode === 'playing') {
        this.clearTarget();
        this.moveTarget = null;
        this.dash = null;
        this.jumpOffset = 0;
        this.jumpVelocity = 0;
        this.airborne = false;
        this.resetLocomotion();
        this.standAt(to.x, to.z);
        this.faceTo(to.facing);
        this.steer = null;
        const pin = this.ui.pins.at;
        if (pin && Math.hypot(pin.x - place.x, pin.z - place.z) < 60) this.ui.pins.set(null);
      }
      window.setTimeout(() => {
        curtain.classList.remove('is-drawn');
        window.setTimeout(() => curtain.remove(), 350);
        this.curtain = null;
      }, 650);
    });
  }

  /** Set the hero down somewhere else in the valley, facing north. */
  protected standAt(x: number, z: number): void {
    this.world.arriveAt(x, z);
    this.playerPos.set(x, this.world.groundAt(x, z, this.world.heightAt(x, z) + 3, 6), z);
    this.playerFacing = Math.PI;
    this.mage.root.position.copy(this.playerPos);
    this.mage.setFacing(Math.PI, true);
  }

  /** The Warden's rising, as it sounds and as the floor feels it. */
  private arrivalBeat(id: ArrivalBeat): void {
    const boss = this.enemies.activeBoss;
    if (!boss) return;
    const m = this.vfx.matter;
    const { x, y, z } = boss.pos;
    const [ux, uz] = [Math.sin(boss.facing), Math.cos(boss.facing)];
    const at = _vecA.set(x + ux * 1.5, y + 3, z + uz * 1.5);
    // Where the sword stands in the floor.
    const [sx, sz] = [x + ux * 2.9 - uz * 0.4, z + uz * 2.9 + ux * 0.4];
    if (id === 'air') this.audio.cue('court:air', { at: this.camera.position });
    else if (id === 'far') this.storm.strike(x - 52, z - 96, 0.7);
    else if (id === 'breath') this.audio.cue('warden:breath', { at });
    else if (id === 'wake') {
      this.audio.cue('warden:wake', { at });
      if (boss.model.place) boss.model.place('Head', at, 0, 0.1, 0.5);
      m.light(at.x, at.y, at.z, 0xff5a22, 26, 12, 1.6, 0.3);
      this.shake(0.22, 0.6);
    } else if (id === 'neck' || id === 'spine') this.audio.cue('warden:bones', { at, gain: id === 'spine' ? 1.2 : 1 });
    else if (id === 'growl') this.audio.cue('warden:growl', { at });
    else if (id === 'gather') this.audio.cue('warden:move', { at });
    else if (id === 'strain') {
      this.audio.cue('warden:strain', { at });
      this.shake(0.12, 2.6);
    } else if (id === 'step') {
      wardenStep(m, x + uz * 1.2, y, z + uz * 0.9, 0.3);
      this.audio.cue('warden:step', { at, gain: 1.2 });
      this.shake(0.35, 0.4);
    } else if (id === 'draw') {
      this.audio.cue('warden:draw', { at: _vecB.set(sx, y + 1, sz) });
      wardenPull(m, this.vfx.kit, sx, y, sz, 1.75, (px, pz) => this.world.heightAt(px, pz));
      this.shake(0.22, 1.7);
    } else if (id === 'turn') this.audio.cue('court:turn', { at: this.camera.position });
    else if (id === 'lift') {
      this.audio.cue('warden:lift', { at });
      this.shake(0.5, 0.5);
    } else if (id === 'roar') {
      this.audio.cue('warden:roar', { at });
      this.audio.duck(-7, 2.2, 1.4);
      this.shake(0.8, 2.2);
    } else {
      this.audio.cue('warden:swing', { at, gain: 0.7 });
      this.audio.cue('warden:move', { at });
    }
  }

  /** The sword goes up: lightning takes it, the ring of the floor answers, and the sky after it. */
  private wardenRises(): void {
    const boss = this.enemies.activeBoss;
    if (!boss) return;
    const tip = _vecA.copy(boss.pos);
    if (boss.model.place) boss.model.place('sword', tip, 0, 0, 7.2);
    else tip.y += boss.model.height * 1.45;
    courtBolt(this.vfx.matter, this.vfx.kit, tip.x, tip.y, tip.z, 1.2, false);
    // The frame of ink hides the first; the sword takes two more in plain sight.
    this.storm.strike(tip.x, tip.z, 1.1, 0.3, tip.y);
    this.storm.strike(tip.x, tip.z, 0.9, 0.95, tip.y);
    if (!this.settings.get().accessibility.reduceFlashing) mood.flash = 1;
    this.audio.cue('thunder:near', { at: tip });
    for (let i = 0; i < 5; i++) {
      const a = [-0.5, 0.75, -1.05, 0.4, 1.15][i] + Math.PI;
      this.storm.strike(COURT.x + Math.sin(a) * 40, COURT.z + Math.cos(a) * 40, 0.6, 0.2 + i * 0.17);
    }
    this.storm.strike(COURT.x + 58, COURT.z - 92, 1, 1.5);
    this.storm.strike(COURT.x - 74, COURT.z - 80, 0.8, 2.9);
    this.impactFrame('critical', '#ff7a45');
    this.shake(1, 1.2);
  }

  /** The fight stays on the floor: past its edge the ground itself pushes back. */
  protected holdCourt(dt: number): void {
    const boss = this.enemies.activeBoss;
    if (!boss || !this.bossSpawned) return;
    for (const pos of [this.playerPos, boss.pos]) {
      const d = courtDistance(pos.x, pos.z);
      if (d <= COURT.fight || d > COURT.clear + 60) continue;
      const k = 1 - ((d - COURT.fight) / d) * (1 - Math.exp(-9 * dt));
      pos.x = COURT.x + (pos.x - COURT.x) * k;
      pos.z = COURT.z + (pos.z - COURT.z) * k;
      if (pos === this.playerPos) this.fireHint('court-edge', 'The Court does not let go of anyone while the Warden stands.', 3800);
    }
  }

  protected onGroupCleared(groupId: string): void {
    const id = parseShrineGroup(groupId);
    if (!id || !this.pilgrim) return;
    if (this.activeShrine === id) {
      this.completeShrine(id);
    }
  }

  protected completeShrine(id: ShrineId): void {
    if (!this.pilgrim || this.pilgrim.litShrines[id]) return;
    this.pilgrim.addShrineLight(id);
    this.activeShrine = null;
    this.world.awakenShrine(id, true);
    const location = this.world.locations.shrines[id];
    this.vfx.waystone(location.clone());
    this.audio.waystone();
    this.pilgrim.addSkillPoints(2);
    this.pilgrim.gainXp(48);
    this.pilgrim.heal(this.pilgrim.stats.maxHp * 0.25);
    const item = createItem({
      minRarity: 'epic',
      level: this.pilgrim.level + 1,
    });
    this.awardItem(item);
    this.audio.levelUp();
    this.questRefreshAfterDelay();
    this.save();
    this.ui.updateVitals(this.pilgrim, this.inCombat);

    if (this.pilgrim.litShrineCount >= 3) {
      this.world.awakenCrown(true);
      this.vfx.crownAwaken(this.world.locations.crown.clone());
      this.audio.bossAwaken();
      // #163: the wind that will carry them gathers round the hero.
      this.fight.reset();
      this.vfx.flightBurst(this.playerPos.clone(), FLIGHT_COLOR, 1.6);
      this.vfx.flightLand(this.playerPos.clone(), FLIGHT_COLOR);
      this.ui.showBanner(
        'THREE LIGHTS, ONE DAWN',
        'Flight Is Yours',
        `Press ${this.keyOf('flight')}, and the wind lifts you.`,
        6500,
      );
      this.ui.toast(
        'legendary',
        'THE PILGRIMAGE',
        'The Crownless Arch is open',
        'Walk north beneath the arch. The Hollow Warden waits.',
        6500,
      );
    } else {
      const name =
        id === 'verdant' ? 'The Stone of Moss' : id === 'tide' ? 'The Stone of Tide' : 'The Stone of Embers';
      this.ui.showBanner(
        'A HALO STONE SINGS',
        name,
        'The valley remembers a little more light.',
        5000,
      );
      this.ui.toast(
        'epic',
        'STARLIGHT',
        '+2 Starlight',
        'Press K to kindle the Constellation.',
        6000,
      );
    }
    this.fireHint('constellation', 'Press K to kindle a star in the Constellation.', 5000);
    this.refreshQuest();
  }

  protected questRefreshAfterDelay(): void {
    // Immediate HUD update ensures dots respond before the banner fully appears.
    this.refreshQuest();
  }

  protected onEnemyDamaged(enemy: Enemy, amount: number, crit: boolean): void {
    void amount;
    void crit;
    this.combatTimer = 6;
    if (!enemy.dummy) this.fight.blow();
    // Damage numbers are spawned by the FeedbackDirector (#6) so they merge
    // multi-hits and follow the victim from the event bus.
  }

  protected onEnemyDeath(enemy: Enemy): void {
    if (!this.pilgrim) return;
    this.events.emit('kill', {
      target: enemy,
      dir: enemy.lastHit?.dir.clone() ?? new THREE.Vector3(),
      weight: enemy.lastHit?.weight ?? 'medium',
    });
    if (enemy.dummy) {
      // Training dummies grant no aether, loot or quest progress.
      this.audio.enemyDeath();
      if (this.selectedEnemy === enemy) {
        const next = this.enemies.nearest(this.playerPos, 11, enemy);
        if (next) this.selectEnemy(next);
        else this.clearTarget();
      }
      return;
    }
    this.combatTimer = 6;
    this.audio.enemyDeath();

    const elite = enemy.elite || enemy.kind === 'golem';
    const dropChance =
      enemy.kind === 'warden' ? 1 : enemy.kind === 'golem' ? 0.42 : enemy.elite ? 0.35 : enemy.kind === 'husk' ? 0.08 : 0.15;
    // #58: one roll decides both: low gives a relic, high a Sunwell Draught (no extra rand()).
    const draughtChance = enemy.kind === 'warden' ? 0 : elite ? 0.25 : 0.1;
    const dropRoll = rand();
    if (dropRoll >= 1 - draughtChance && dropRoll >= dropChance) this.awardConsumable('draught', enemy.pos);
    this.takeSpoils(enemy);
    if (dropRoll < dropChance) {
      const minRarity = enemy.kind === 'warden' ? 'legendary' : elite ? 'rare' : 'common';
      const item = createItem({
        minRarity,
        level: this.pilgrim.level + (enemy.kind === 'warden' ? 1 : 0),
      });
      this.awardItem(item, enemy.pos);
    }

    if (enemy.isBoss) {
      this.handleBossDefeated();
    } else if (this.selectedEnemy === enemy) {
      const next = this.enemies.nearest(this.playerPos, 11, enemy);
      if (next) this.selectEnemy(next);
      else this.clearTarget();
    }
    this.save();
  }

  /** #14: an enemy's soul mote reached the hero: its XP (aether) is granted now. */
  protected onSoulArrive(enemy: Enemy): void {
    if (!this.pilgrim || enemy.dummy) return;
    const xp = enemy.xp;
    this.audio.ui();
    const levelResult = this.pilgrim.gainXp(xp);
    if (levelResult.levels > 0) {
      this.audio.levelUp();
      this.vfx.levelUp(this.playerPos.clone());
      this.ui.toast(
        'legendary',
        'STARLIGHT',
        `Level ${this.pilgrim.level}`,
        'A new star waits in the Constellation. Press K.',
        6500,
      );
      this.fireHint('level', 'A new star waits in the Constellation. Press K to kindle it.', 5200);
      this.shake(0.18, 0.35);
    } else if (enemy.kind === 'golem' || enemy.elite) {
      this.ui.toast('common', 'AETHER', `+${xp}`, 'The valley drinks the dark.', 1900);
    }
    if (this.pilgrim.skillPoints > 0) this.ui.updateBadges();
    this.ui.updateVitals(this.pilgrim, this.inCombat);
    if (levelResult.levels > 0) this.save();
  }

  protected handleBossDefeated(): void {
    if (!this.pilgrim || this.pilgrim.bossDefeated) return;
    const boss = this.enemies.all.find((e) => e.isBoss);
    this.impactFrame('critical', '#ffd27a');
    this.pilgrim.bossDefeated = true;
    this.pilgrim.invuln = 6;
    this.combatTimer = 0;
    this.bossSpawned = false;
    // It goes to its knees and burns away before the victory is counted.
    this.victoryTimer = boss?.model.act ? 7.6 : 3.5;
    this.lastBossClear = this.elapsed;
    this.world.awakenCrown(true);
    this.vfx.crownAwaken((this.enemies.activeBoss?.pos ?? this.playerPos).clone());
    this.audio.bossAwaken();
    this.ui.hideBoss();
    this.uiBossVisible = false;
    if (boss?.model.act) this.audio.cue('warden:fall', { at: boss.pos });
    this.bossPresence.fallen();
    const legendary = createItem({ minRarity: 'legendary', level: (this.pilgrim.level ?? 1) + 2 });
    this.awardItem(legendary);
    this.refreshQuest();
    this.save();
  }

  /** The bound key label for an action (#58 toasts name the real key). */
  protected actionKey(action: 'inventory' | 'interact'): string {
    return keyLabel(this.settings.get().controls.bindings[action]);
  }

  protected awardItem(item: Item, at?: THREE.Vector3): void {
    if (!this.pilgrim) return;
    const current = this.pilgrim.equipped[item.slot];
    const comparison = current ? itemScore(item) - itemScore(current) : 99;
    const result = this.pilgrim.addItem(item);
    if (result.action === 'equipped') {
      this.ui.toast(
        item.rarity,
        comparison > 0 ? 'RELIC EQUIPPED' : 'RELIC TAKEN',
        item.name,
        `${this.enemySlotLabel(item.slot)} · ${itemScore(item)} power`,
        item.rarity === 'common' ? 3600 : 5200,
      );
      this.ui.markNewItems(0);
      // The relic it replaced found no room: it waits on the ground.
      if (result.overflow) this.leaveOnGround({ kind: 'gear', item: result.overflow }, at);
    } else if (result.action === 'stored') {
      this.ui.markNewItems(1);
      this.ui.toast(
        item.rarity,
        'RELIC ADDED TO BACKPACK',
        item.name,
        `Press ${this.actionKey('inventory')} to compare and equip.`,
        item.rarity === 'common' ? 3800 : 5400,
      );
      if (item.rarity !== 'common') {
        this.ui.showLoot(item, this.pilgrim.equipped[item.slot]);
      }
    } else {
      this.leaveOnGround({ kind: 'gear', item }, at);
    }
    this.ui.refreshPanels();
    this.ui.updateBadges();
    this.save();
  }

  /** #58: a consumable drop (stacks in the bag; a full bag leaves it on the ground). */
  protected awardConsumable(id: ConsumableId, at?: THREE.Vector3, count = 1): void {
    if (!this.pilgrim) return;
    const overflow = this.pilgrim.addConsumable(id, count);
    const meta = CONSUMABLES[id];
    if (overflow > 0) {
      this.leaveOnGround({ kind: 'consumable', id, count: overflow }, at);
    } else {
      let total = 0;
      for (const entry of this.pilgrim.bag) if (entry.kind === 'consumable' && entry.id === id) total += entry.count;
      this.ui.toast(meta.rarity, 'DRAUGHT GATHERED', meta.name, `${total} in your backpack · ${this.actionKey('inventory')} to open`, 2800);
    }
    this.ui.refreshPanels();
    this.save();
  }

  private groundLootStore: GroundLoot | null = null;

  protected get groundLoot(): GroundLoot {
    if (!this.groundLootStore) {
      const loot = new GroundLoot(this.scene);
      this.groundLootStore = loot;
      this.disposers.push(() => loot.dispose());
    }
    return this.groundLootStore;
  }

  /** #58: a full backpack leaves the drop where it fell, with a toast. */
  protected leaveOnGround(entry: SavedBagEntry, at?: THREE.Vector3): void {
    const n = this.groundLoot.count;
    const base = at ?? this.playerPos;
    // Spread piles on a golden-angle spiral so they never sit on one spot.
    const angle = n * 2.39996;
    const radius = at ? 0.4 : 1.4 + (n % 3) * 0.35;
    const x = base.x + Math.cos(angle) * radius;
    const z = base.z + Math.sin(angle) * radius;
    this.groundLoot.drop(entry, x, this.world.heightAt(x, z), z);
    const rarity = entry.kind === 'gear' ? entry.item.rarity : CONSUMABLES[entry.id].rarity;
    this.ui.toast(
      rarity,
      'BACKPACK FULL',
      `${pileName(entry)} waits in the grass`,
      `Make room (${this.actionKey('inventory')}), then press ${this.actionKey('interact')} beside it.`,
      4200,
    );
  }

  /** #58: take a ground pile into the backpack (Interact beside it). */
  protected pickUpLoot(id: number): boolean {
    if (!this.pilgrim) return false;
    const pile = this.groundLoot.list().find((p) => p.id === id);
    if (!pile) return false;
    const entry = pile.entry;
    const bag = this.pilgrim.bag;
    const fits =
      bag.length < BAG_CAPACITY ||
      (entry.kind === 'consumable' && bag.some((e) => e.kind === 'consumable' && e.id === entry.id && e.count < CONSUMABLES[entry.id].maxStack));
    if (!fits) {
      this.audio.ui();
      this.ui.toast('common', 'BACKPACK FULL', 'No room to carry it', `Discard something first (${this.actionKey('inventory')}).`, 3000);
      return false;
    }
    this.groundLoot.take(id);
    if (entry.kind === 'gear') {
      bag.push({ uid: entry.item.id, kind: 'gear', item: entry.item });
      this.audio.pickup(RARITY_INDEX[entry.item.rarity]);
      this.ui.toast(entry.item.rarity, 'RELIC TAKEN', entry.item.name, 'Stowed in your backpack.', 3000);
      this.ui.markNewItems(1);
    } else {
      const overflow = this.pilgrim.addConsumable(entry.id, entry.count);
      if (overflow > 0) this.groundLoot.drop({ kind: 'consumable', id: entry.id, count: overflow }, pile.x, pile.y, pile.z);
      this.audio.pickup(1);
    }
    this.setInteractPrompt(null);
    this.ui.refreshPanels();
    this.ui.updateBadges();
    this.save();
    return true;
  }

  protected clearGroundLoot(): void {
    this.groundLootStore?.clear();
  }

  protected enemySlotLabel(slot: Item['slot']): string {
    return SLOT_META[slot].label;
  }

  protected onPlayerHit(amount: number, heavy: boolean, source: THREE.Vector3, attacker?: Enemy): void {
    void attacker;
    if (!this.pilgrim || this.mode !== 'playing') return;
    this.lastCombatAt = this.elapsed;
    if (this.godMode) {
      // Training rule: the hit still reads (so dodges can be judged) but
      // the hero takes nothing.
      const screen = this.projectWorld(this.playerPos.x, this.playerPos.y + 2.1, this.playerPos.z);
      if (screen) this.ui.spawnCombatText(screen.x, screen.y, `HIT ${Math.round(amount)} · GOD`, 'status');
      this.audio.impact(heavy);
      this.shake(heavy ? 0.12 : 0.06, 0.16);
      return;
    }
    this.lastCombatAt = this.elapsed;
    const result = this.pilgrim.takeDamage(this.blowLands(amount), this.blowGrace());
    if (result.actual <= 0 && result.absorbed <= 0) return;
    this.events.emit('playerHurt', {
      amount: Math.round(result.actual),
      heavy,
      source: source.clone(),
    });
    this.combatTimer = 6;
    this.fight.blow();
    const steady = this.steadyFooting();
    if (!steady) this.hurtTimer = 0.45;
    // Heavy blows that take a real chunk knock the pilgrim down (i-frames while
    // down, root-locked until the get-up); everything else flinches away from
    // the source (#12).
    if (heavy && !result.died && this.canFall && result.actual >= this.pilgrim.stats.maxHp * 0.18) {
      this.loseCast(() => this.mage.knockdown(source));
      this.pilgrim.invuln = Math.max(this.pilgrim.invuln, 1.9);
    } else if (!steady) {
      this.mage.hurt(source);
    }
    if (result.actual > 0) this.mage.struck(0xff4a38, heavy ? 0.9 : 0.7);
    this.audio.hurt();
    this.ui.flashDamage();
    this.shake(heavy ? 0.5 : 0.22, heavy ? 0.6 : 0.3);
    this.combatKick(heavy ? 2.6 : 1.0);
    const screen = this.projectWorld(this.playerPos.x, this.playerPos.y + 1.45, this.playerPos.z);
    if (screen) {
      this.ui.spawnCombatText(screen.x - 58, screen.y, `−${Math.round(result.actual || result.absorbed)}`, 'hurt');
    }
    this.ui.updateVitals(this.pilgrim, true);
    if (result.died) {
      this.handlePlayerDeath(source);
    }
  }

  /** #83 Rallying Light: light blows hurt but do not move the hero. */
  /** #82: a fighter's blow is past every guard: what its element makes of it. */
  protected blowLands(amount: number): number {
    return amount;
  }

  /** Whether a great blow throws the hero to the ground, where nothing reaches them for a while. */
  protected get canFall(): boolean {
    return true;
  }

  /** Seconds a hero cannot be hurt again after a blow. */
  protected blowGrace(): number {
    return 0.55;
  }

  protected steadyFooting(): boolean {
    return false;
  }

  protected handlePlayerDeath(source: THREE.Vector3): void {
    if (!this.pilgrim) return;
    this.resetSkillModes();
    this.mode = 'dead';
    this.playerSpeed = 0;
    this.castTimer = 0;
    this.dash = null;
    this.dashCooldown = 0;
    this.jumpOffset = 0;
    this.jumpVelocity = 0;
    this.airborne = false;
    this.resetLocomotion();
    this.hitstop = 0;
    this.fovKick = 0;
    this.rollKick = 0;
    this.clearTarget();
    this.aimMarker.visible = false;
    this.ui.showDeath();
    this.ui.setInteraction(null);
    this.mage.setTransparent(0.42);
    this.lastAlpha = 0.42;
    this.audio.setMood('explore');
    this.currentMood = 'explore';
    this.vfx.impact(
      _vecA.set(source.x, source.y + 0.5, source.z),
      0xff7658,
      0.9,
    );
    this.save();
  }

  protected respawn(): void {
    if (!this.pilgrim) return;
    this.resetSkillModes();
    this.ui.hideDeath();
    this.pilgrim.respawn();
    this.mode = 'playing';
    this.activeShrine = null;
    this.bossSpawned = false;
    // A raid lost to death comes again on the next arrival (#24).
    if (this.raid.state === 'active') this.raid = { state: 'idle', alarm: 0 };
    this.victoryTimer = 0;
    this.playerPos.copy(this.world.spawnPoint);
    this.playerPos.y = this.world.heightAt(this.playerPos.x, this.playerPos.z);
    this.playerFacing = Math.PI;
    this.mage.root.position.copy(this.playerPos);
    this.mage.setFacing(this.playerFacing, true);
    this.mage.setTransparent(1);
    this.lastAlpha = 1;
    this.moveTarget = null;
    this.strikeQueue = [];
    this.vfx.arrows.clear();
    this.pendingBeams = [];
    this.pendingNovas = [];
    this.pendingArts = [];
    this.scheduler.clear();
    this.enemies.resetForRespawn();
    this.fight.reset();
    this.clearTarget();
    this.ui.hideBoss();
    this.uiBossVisible = false;
    this.cameraYaw = 0;
    this.cameraPitch = CAMERA.defaultPitch;
    this.cameraChosen = false;
    this.settleDistance(this.defaultCameraDistance);
    this.cameraDistance = this.cameraDistanceTarget;
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
    this.dash = null;
    this.dashCooldown = 0;
    this.jumpOffset = 0;
    this.jumpVelocity = 0;
    this.airborne = false;
    this.resetLocomotion();
    this.fovKick = 0;
    this.rollKick = 0;
    this.camera.position.copy(this.getFollowPosition());
    this.cameraLookTarget.copy(this.playerPos).add(_vecA.set(0, 1.55, 0));
    this.camera.lookAt(this.cameraLookTarget);
    this.refreshQuest();
    this.ui.setQuest(this.buildQuestState());
    this.ui.showTutorial('The light returns. The Halo Stones are patient.', 4400);
    this.save();
  }

  protected toggleMute(): void {
    // Settings own the mute flag (#9); the store applies it everywhere.
    const muted = !this.settings.get().audio.muted;
    this.settings.set('audio.muted', muted);
    if (!this.pilgrim) return;
    if (!muted) this.audio.ui();
    this.save();
  }

  protected setAutoEquip(value: boolean): void {
    if (!this.pilgrim) return;
    this.pilgrim.autoEquip = value;
    this.audio.ui();
    this.ui.refreshPanels();
    this.save();
  }

  /** #80: when the hero last dealt or took damage (game time). */
  private lastCombatAt = -Infinity;
  private readonly offBuildEvents = [
    this.events.on('hit', () => {
      this.lastCombatAt = this.elapsed;
      const level = this.pilgrim?.gainMastery(1, this.mage.casting);
      if (level && this.pilgrim && !this.pilgrim.sandbox) {
        this.ui.toast('rare', 'MASTERY', `${FAMILY[this.mage.casting].name} · level ${level}`, 'Practice opens finer arms.', 3600);
      }
    }),
    this.events.on('statusDamage', () => {
      this.lastCombatAt = this.elapsed;
    }),
  ];

  /** #80: after any change of gear: drop held arts and re-dress the hero and HUD. */
  private onBuildChanged(): void {
    const pilgrim = this.pilgrim;
    if (!pilgrim) return;
    this.cancelCharge();
    this.cancelAim();
    this.cancelCleave();
    if (this.tidalTimer > 0 && !pilgrim.abilityUnlocked('breath')) this.exitTidal();
    this.dropComing();
    this.mage.setWeapon(pilgrim.family, pilgrim.shieldWorn, pilgrim.second);
    this.ui.setUltimate(pilgrim.ultimate);
    this.ui.refreshBuild();
    this.training?.syncBuild();
    this.ui.updateBadges();
    this.ui.updateVitals(pilgrim, this.inCombat);
    this.save();
  }

  protected override canSwapSkills(): boolean {
    return this.mode === 'playing' && !this.gearLocked();
  }

  /** Gear and builds change out of a fight only (any time in sandbox); says so when it refuses. */
  private gearLocked(): boolean {
    if (canSwapBuild(this.elapsed - this.lastCombatAt, this.pilgrim?.sandbox ?? false)) return false;
    this.audio.ui();
    this.showPlayerStatus('NOT IN THE MIDDLE OF A FIGHT');
    return true;
  }

  protected override equipItem(uid: string): void {
    if (!this.pilgrim || this.gearLocked()) return;
    const entry = this.pilgrim.bag.find((e) => e.uid === uid);
    const refusal = entry?.kind === 'gear' ? this.pilgrim.equipRefusal(entry.item) : null;
    if (entry?.kind === 'gear' && refusal) {
      this.audio.ui();
      this.ui.toast(entry.item.rarity, 'CANNOT EQUIP', entry.item.name, refusal, 3800);
      return;
    }
    const result = this.pilgrim.equipFromBag(uid);
    if (!result) return;
    const { item, replaced } = result;
    this.audio.pickup(RARITY_INDEX[item.rarity]);
    this.ui.toast(item.rarity, 'RELIC EQUIPPED', item.name, replaced ? `${replaced.name} returned to your backpack.` : 'A new shape of light.', 3800);
    this.onBuildChanged();
  }

  protected override unequipItem(slot: 'weapon' | 'offhand'): void {
    if (!this.pilgrim || this.gearLocked()) return;
    if (!this.pilgrim.unequip(slot)) {
      this.audio.ui();
      this.showPlayerStatus('BACKPACK FULL');
      return;
    }
    this.audio.ui();
    this.onBuildChanged();
  }

  /** #85: one click takes a weapon family in hand. */
  protected override wieldWeapon(family: WeaponFamily): boolean {
    const pilgrim = this.pilgrim;
    if (!pilgrim) return false;
    if (pilgrim.family === family && (family !== 'longsword' || pilgrim.equipped.offhand)) return true;
    if (this.gearLocked()) return false;
    if (!pilgrim.wield(family)) {
      this.audio.ui();
      this.showPlayerStatus('BACKPACK FULL');
      return false;
    }
    this.audio.pickup(1);
    this.onBuildChanged();
    return true;
  }

  /** #160: carry `family` beside the weapon in hand (null: nothing). */
  protected override carrySecond(family: Beside | null): boolean {
    const pilgrim = this.pilgrim;
    if (!pilgrim || this.gearLocked()) return false;
    if (!pilgrim.setSecond(family)) {
      this.audio.ui();
      this.showPlayerStatus(pilgrim.bagFull ? 'BACKPACK FULL' : 'NOT TO HAND');
      return false;
    }
    this.audio.pickup(1);
    this.onBuildChanged();
    return true;
  }

  /** #80 harness surface (`__aurelith.builds`). */
  debugBuilds() {
    return {
      state: () => {
        const p = this.pilgrim;
        if (!p) return null;
        return {
          family: p.family,
          second: p.second,
          hand: this.mage.hand,
          casting: this.mage.casting,
          stats: { ...p.stats },
          classId: p.classId,
          sandbox: p.sandbox,
          attunement: [...p.attunement],
          focus: p.focus,
          activeBuild: p.activeBuild,
          loadout: [...p.loadout],
          needs: Object.fromEntries(p.loadout.flatMap((art) => (art ? [[art, p.needFor(art)]] : []))),
          equipped: { ...p.equipped },
          bag: p.bag.flatMap((e) => (e.kind === 'gear' ? [e.item] : [])),
          level: p.level,
          masteryXp: { ...p.mastery },
          mastery: p.masteryLevel(),
          shrinesLit: { ...p.litShrines },
          skills: [...p.skills],
          cooldowns: { ...p.cooldowns },
          mana: p.mana,
          spellPower: p.stats.spellPower,
        };
      },
      equip: (uid: string) => this.equipItem(uid),
      wield: (family: WeaponFamily) => this.wieldWeapon(family),
      /** #160: the second weapon. */
      second: (family: WeaponFamily | null) => this.carrySecond(family),
      /** #120: spells as they are, in no weapon's style. */
      plain: (on: boolean) => castPlain(on),
      unequip: (slot: 'weapon' | 'offhand') => this.unequipItem(slot),
      armoury: (key: string) => this.wearArmoury(key),
      swap: () => this.swapBuild(),
      give: (slot: Item['slot'], family?: Item['family'], schools?: Item['schools']) => {
        if (!this.pilgrim) return '';
        const item = createItem({ slot, family, schools, weight: 'light', level: this.pilgrim.level, offhand: 'shield' });
        this.awardItem(item);
        return item.id;
      },
    };
  }

  protected override wearArmoury(key: string): void {
    if (!this.pilgrim) return;
    if (!this.pilgrim.wearArmoury(key)) {
      const item = armouryItem(key);
      this.audio.ui();
      this.showPlayerStatus((item && this.pilgrim.equipRefusal(item)) || 'BACKPACK FULL');
      return;
    }
    this.audio.pickup(1);
    this.onBuildChanged();
  }

  protected override swapBuild(): void {
    const pilgrim = this.pilgrim;
    if (!pilgrim || this.mode !== 'playing' || pilgrim.dead || this.gearLocked()) return;
    if (!pilgrim.swapBuild()) {
      this.audio.ui();
      this.showPlayerStatus('BACKPACK FULL');
      return;
    }
    this.audio.pickup(1);
    this.showPlayerStatus(`BUILD ${pilgrim.activeBuild === 0 ? 'A' : 'B'} · ${FAMILY[pilgrim.family].name.toUpperCase()}`);
    this.onBuildChanged();
  }

  protected useItem(uid: string): void {
    if (!this.pilgrim) return;
    const entry = this.pilgrim.bag.find((e) => e.uid === uid);
    const food = entry?.kind === 'consumable' ? CONSUMABLES[entry.id].food : undefined;
    if (food) {
      this.audio.ui();
      this.ui.toast('common', 'NOT FOR YOU', `${food} love it`, `Stand still near one, then press ${this.keyOf('companion')}.`, 3200);
      return;
    }
    if (entry?.kind === 'consumable' && CONSUMABLES[entry.id].find) {
      this.audio.ui();
      this.ui.toast('common', 'FOR THE MARKET', CONSUMABLES[entry.id].name, 'Lastlight buys it, or takes it in trade.', 3200);
      return;
    }
    const used = this.pilgrim.useFromBag(uid);
    if (!used) {
      this.audio.ui();
      this.ui.toast('common', 'THE DRAUGHT WAITS', 'You are already whole', 'Keep it for a harder hour.', 2600);
      return;
    }
    const meta = CONSUMABLES[used.id];
    this.audio.pickup(1);
    this.ui.toast(meta.rarity, 'DRAUGHT TAKEN', meta.name, `+${used.hp} Vitality · +${used.focus} Focus`, 2800);
    this.ui.refreshPanels();
    this.ui.updateVitals(this.pilgrim, this.inCombat);
    this.save();
  }

  protected discardItem(uid: string): void {
    if (!this.pilgrim) return;
    if (!this.pilgrim.discard(uid)) return;
    this.audio.ui();
    this.ui.refreshPanels();
    this.save();
  }

  protected sortBag(): void {
    if (!this.pilgrim) return;
    this.pilgrim.sortBag();
    this.audio.ui();
    this.ui.refreshPanels();
    this.save();
  }

  /** #58 debug surface: the backpack and the ground piles (loose types at the debug boundary). */
  debugInventory(): {
    state: () => unknown;
    open: () => void;
    market: () => { purse: SavedPurse; finds: Find[] };
    give: (id: ConsumableId, count: number) => number;
    award: (rarity?: string, slot?: string) => string;
    draught: (count?: number) => void;
    fill: (n?: number) => number;
    clear: () => void;
    equip: (uid: string) => void;
    use: (uid: string) => void;
    discard: (uid: string) => void;
    sort: () => void;
    select: (uid: string | null) => void;
    pickUp: () => boolean;
    autoEquip: (value: boolean) => void;
    hurt: (hp: number) => void;
  } {
    const entries = (): unknown[] =>
      (this.pilgrim?.bag ?? []).map((e) =>
        e.kind === 'gear'
          ? { uid: e.uid, kind: e.kind, name: e.item.name, rarity: e.item.rarity, slot: e.item.slot, score: itemScore(e.item), count: 1 }
          : { uid: e.uid, kind: e.kind, id: e.id, name: CONSUMABLES[e.id].name, rarity: CONSUMABLES[e.id].rarity, count: e.count },
      );
    return {
      state: () => ({
        capacity: BAG_CAPACITY,
        count: this.pilgrim?.bag.length ?? 0,
        full: Boolean(this.pilgrim?.bagFull),
        entries: entries(),
        equipped: this.pilgrim
          ? Object.fromEntries(
              Object.entries(this.pilgrim.equipped).map(([slot, item]) => [slot, item ? { id: item.id, name: item.name, score: itemScore(item) } : null]),
            )
          : {},
        hp: this.pilgrim?.hp ?? 0,
        maxHp: this.pilgrim?.stats.maxHp ?? 0,
        autoEquip: this.pilgrim?.autoEquip ?? false,
        open: Boolean(document.getElementById('panel-gear')?.classList.contains('is-visible')),
        panelOpen: this.ui.hasOpenPanel(),
        selected: this.ui.bag.selection,
        confirming: this.ui.bag.confirmingDiscard,
        ground: this.groundLoot.list().map((p) => ({ id: p.id, name: pileName(p.entry), x: p.x, z: p.z })),
        prompt: this.currentInteractTarget?.label ?? null,
      }),
      open: () => this.ui.togglePanel('gear'),
      award: (rarity = 'common', slot) => {
        const item = createItem({ minRarity: rarity as Item['rarity'], level: this.pilgrim?.level ?? 1, slot: slot as Item['slot'] | undefined });
        this.awardItem(item);
        return item.id;
      },
      draught: (count = 1) => this.awardConsumable('draught', undefined, count),
      fill: (n = BAG_CAPACITY) => {
        let added = 0;
        while (this.pilgrim && added < n && this.pilgrim.bag.length < BAG_CAPACITY) {
          const item = createItem({ level: 1 });
          this.pilgrim.bag.push({ uid: item.id, kind: 'gear', item });
          added += 1;
        }
        this.ui.refreshPanels();
        return added;
      },
      clear: () => {
        if (this.pilgrim) this.pilgrim.bag.length = 0;
        this.ui.refreshPanels();
      },
      /** #236: the purse, and what lies on the ground near the hero. */
      market: () => ({ purse: { ...this.pilgrim!.purse }, finds: this.world.finds.list() }),
      give: (id: ConsumableId, count: number) => this.pilgrim?.addConsumable(id, count) ?? count,
      equip: (uid) => this.equipItem(uid),
      use: (uid) => this.useItem(uid),
      discard: (uid) => this.discardItem(uid),
      sort: () => this.sortBag(),
      select: (uid) => this.ui.bag.select(uid),
      autoEquip: (value) => this.setAutoEquip(value),
      hurt: (hp) => {
        if (!this.pilgrim) return;
        this.pilgrim.hp = Math.max(1, Math.min(this.pilgrim.stats.maxHp, hp));
        this.ui.updateVitals(this.pilgrim, this.inCombat);
      },
      pickUp: () => {
        const pile = this.groundLoot.nearest(this.playerPos.x, this.playerPos.z, 2.4);
        return pile ? this.pickUpLoot(pile.id) : false;
      },
    };
  }

  protected unlockSkill(skillId: SkillId): void {
    if (!this.pilgrim) return;
    const result = this.pilgrim.unlockSkill(skillId);
    if (!result.ok) {
      this.audio.ui();
      this.ui.toast('common', 'THE CONSTELLATION', result.reason, 'The stars wait for those who are ready.', 3200);
      this.ui.refreshPanels();
      return;
    }
    this.audio.levelUp();
    this.vfx.levelUp(this.playerPos.clone());
    const mythic = skillId === 'zoltraak' || skillId === 'purple' || skillId === 'rasengan' || skillId === 'breath';
    this.ui.toast(
      'legendary',
      mythic ? 'A MYTHIC ART REMEMBERS' : 'A STAR IS KINDLED',
      result.nodeName ?? 'A new light',
      mythic ? 'Slot it in the Constellation → Loadout tab to wield it.' : 'Your covenant with the dawn grows brighter.',
      5200,
    );
    this.ui.refreshPanels();
    this.ui.updateVitals(this.pilgrim, this.inCombat);
    this.save();
  }

  /** Dust, shake, hit-stop and the one-time discovery hint for destruction. */
  protected applyDestructionFeedback(): void {
    const events = this.world.drainDestructionEvents();
    for (const ev of events) {
      _vecA.set(ev.x, ev.y, ev.z);
      this.vfx.destructionBurst(
        _vecA,
        ev.scale,
        ev.dustColor,
        ev.color,
        ev.kind === 'crater',
        ev.big,
      );
      // #24: the chapel bell tolls as it falls; a fallen lantern lights a small fire.
      if (ev.bell) this.audio.chapelBell();
      if (ev.fire) this.world.fires.light(ev.x, ev.y, ev.z);
      if (ev.quiet) {
        // A landing thud (#22): the ground shakes a little; no hit-stop or impact frame.
        if (ev.shake > 0) this.shake(ev.shake, ev.shakeDuration);
        continue;
      }
      if (ev.kind === 'propHit') continue;
      this.events.emit('worldDamage', {
        kind: ev.kind === 'crater' ? 'crater' : 'prop',
        point: new THREE.Vector3(ev.x, ev.y, ev.z),
        radius: ev.scale,
        amount: ev.scale,
        // A crater sounds of the ground it opens, a broken thing of what it was made of.
        matter: ev.kind === 'crater' && ev.material === 'earth' ? this.world.groundMatter(ev.x, ev.z, ev.y) : propMatter(ev.material),
        frameless: ev.slash,
      });
      this.audio.impact(ev.big);
      this.shake(ev.shake, ev.shakeDuration);
      this.combatKick(ev.kick);
      if (ev.kind === 'propBreak') {
        this.fireHint(
          'destruction',
          'The old works yield. Cleave timber, crack stone, and the meadow remembers.',
          4600,
        );
      } else {
        this.fireHint(
          'destruction',
          'The old works yield. Cleave timber, crack stone, and the meadow remembers.',
          4600,
        );
      }
    }
  }

  protected updateBossUI(): void {
    if (!this.enemies.activeBoss && this.uiBossVisible) {
      this.ui.hideBoss();
      this.uiBossVisible = false;
    }
  }

  protected currentInteractTarget: InteractTarget | null = null;
}
