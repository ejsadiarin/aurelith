import { FEEL } from '../combat/feel';
import { IN_A_ROW } from '../combat/lastStep';
import {
  ITEM_SLOTS,
  RARITY_META,
  armouryItem,
  createItem,
  isArmouryItem,
  itemScore,
  CHARGES,
  REPEATS,
  SPELLS,
  starterEquipment,
  WIND_SCALE,
} from './content';
import { type Companion, sanitizeCompanions } from './companions';
import { sanitizePurse } from './market';
import { type KingMemory, newMemory, readMemory } from '../world/kingdom/kingMemory';
import { type Friend, type FriendId, type Friends, newFriend, readFriends } from './friends';
import { lookName, type OwnHero, sanitizeOwn } from './looks';
import { type Harness, noHarness, readHarness } from './suits';
import { attireFor, type Dyes, firstDyes, sanitizeDyes } from './attire';
import { FIRST_HOUR, wrapHour } from '../world/anime/hours';
import { canUnlockSkill, SKILL_NODES, skillById } from './skills';
import { HERO_CLASSES, isClassId, type HeroClassDefinition } from './classes';
import { HEROES, isHeroId } from './heroes';
import {
  ARMOUR,
  ART_REQUIREMENT,
  basicBlow,
  CRIT,
  FAMILY,
  MASTERY_MAX,
  attunementOf,
  canUse,
  focusMultiplier,
  focusOf,
  isWeaponFamily,
  SCHOOLS,
  WEAPON_FAMILIES,
  weaponAllows,
  wielderOf,
  pairAllows,
  canBeSecond,
  type Beside,
  type BuildView,
  masteryLevel,
  masteryXpFor,
  type School,
  type Usability,
  type WeaponFamily,
} from './builds';
import type {
  Attire,
  ClassId,
  DerivedStats,
  HeroId,
  Item,
  ItemSlot,
  SaveData,
  SavedBagEntry,
  SavedBuild,
  ShrineId,
  SkillId,
  SpellId,
} from './types';

import {
  BAG_CAPACITY,
  CONSUMABLES,
  addGear,
  addStack,
  bagFromLegacy,
  findEntry,
  removeEntry,
  sanitizeBag,
  sanitizeItem,
  serializeBag,
  sortBag,
  takeOne,
  type BagEntry,
  type ConsumableId,
} from './inventory';
import { DEFAULT_ULTIMATE, GUARD_SLOT, assignFor, fitsSlot, leftBehind, defaultLoadout, defaultUltimate, isLoadoutArt, isUltimate, loadoutFor, carryLoadout, sanitizeLoadout, sanitizeUltimate, type LoadoutArt, type LoadoutSlot, type UltimateId } from './loadout';

const SAVE_KEY = 'aurelith.save.v1';
/** Base ground speed before class and gear; gait speeds scale by stats.moveSpeed / this. */
export const BASE_MOVE_SPEED = 6.35;
/**
 * v2 (#18) adds `world` (terrain edits); v3 (#22) `world.ruins`; v4 (#23) `world.voxel`;
 * v5 (#20) `world.felled`; v6 (#25) `loadout`; v7 (#26) `ultimate`; v8 (#58) `bag`
 * (the backpack replaces the gear-only `inventory`); v9 (#57) the loadout is 7 skills +
 * 3 buffs (a six-art loadout migrates, `sanitizeLoadout`); v10 (#80) no classes: the
 * `staff` slot is `weapon` plus `offhand`, mastery and two builds; v14 (#160) `second`; v19 (#236) `purse`; v20 (#265) `dragonMet`; v21 (#265) `capitalSeen`; v22 (#276) `kingTalks`; v23 (#281) `king` in its place; v24 (#285) `friends`. Older saves migrate.
 */
export const SAVE_VERSION = 25;
const LOADABLE_VERSIONS: readonly number[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25];
export { BAG_CAPACITY };

export interface AddItemResult {
  action: 'equipped' | 'stored' | 'full';
  replaced?: Item;
  /** An auto-equip swap whose old relic found no room in the bag. */
  overflow?: Item;
}

export interface EquipResult {
  item: Item;
  replaced: Item | null;
}

export interface DamageResult {
  actual: number;
  absorbed: number;
  died: boolean;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function total(): Item {
  return {
    id: '',
    name: '',
    slot: 'charm',
    rarity: 'common',
    level: 1,
    power: 0,
    hp: 0,
    mana: 0,
    crit: 0,
    haste: 0,
    move: 0,
    flavor: '',
  };
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function emptyItems(): Record<ItemSlot, string | null> {
  return { weapon: null, offhand: null, robe: null, circlet: null, charm: null };
}

export class Pilgrim {
  heroId: HeroId = 'seraphine';
  /** #155: a hero the player made; null: Seraphine or Elian. Set with `setOwn`. */
  own: OwnHero | null = null;
  sandbox = false;
  level = 1;
  xp = 0;
  skillPoints = 1;
  skills = new Set<SkillId>();
  /** The backpack (#58), in grid order: the one list the panel and the loot read. */
  bag: BagEntry[] = [];
  equipped: Record<ItemSlot, Item | null> = starterEquipment();
  /** #80: mastery XP per weapon family. */
  mastery: Partial<Record<WeaponFamily, number>> = {};
  familyLoadouts: Partial<Record<WeaponFamily, LoadoutSlot[]>> = {};
  /** The two saved builds; `builds[activeBuild]` is what is worn now. */
  builds: [SavedBuild | null, SavedBuild | null] = [null, null];
  activeBuild: 0 | 1 = 0;
  /** Cached from `equipped` by `recompute`. */
  attunement: School[] = [];
  focus: School | null = null;
  /** #160: the second weapon as chosen; `second` says whether it is there. */
  secondChoice: WeaponFamily | null = null;
  private secondView: { family: WeaponFamily; attunement: readonly School[] } | null = null;
  private heroClassCache: { family: WeaponFamily; value: HeroClassDefinition } | null = null;
  autoEquip = true;

  hp = 1;
  mana = 1;
  shield = 0;
  shieldTimer = 0;
  invuln = 0;
  dead = false;

  litShrines: Record<ShrineId, boolean> = { verdant: false, tide: false, sun: false };
  bossDefeated = false;
  itemsFound = 0;
  playTime = 0;
  /** The time of day (#138): the world's clock runs, this keeps it for the save. */
  hour = FIRST_HOUR;
  /** #265: has stood before the white dragon of Caldrath; from then on it flies. */
  dragonMet = false;
  /** #265: has come through Caldrath's city gate; from then on the map takes the hero there. */
  capitalSeen = false;
  /** #276, #281: what Darius remembers of the hero. */
  king: KingMemory = newMemory();
  /** #285: everybody else who has become a friend. */
  friends: Friends = {};

  /** #285: the smith's gift with their name on it: null not given, true worn. How it looks, never what it does. */
  namedBlade: boolean | null = null;

  friend(id: FriendId): Friend {
    return (this.friends[id] ??= newFriend());
  }

  /** #149: what the hero wears; looks only. */
  attire: Attire = 'traveller';
  /** #295: the suits of armour they bought. */
  harness: Harness = noHarness();
  /** #148: tamed animals. */
  companions: Companion[] = [];
  /** #236: sunpence, and what was bought off the market's shelves (`market.ts`). */
  purse = sanitizePurse(null);
  dyes: Dyes = firstDyes('seraphine');
  muted = false;

  cooldowns = Object.fromEntries((Object.keys(SPELLS) as SpellId[]).map((id) => [id, 0])) as Record<SpellId, number>;

  /** #215: five skills, X (empty until armour brings skills), the guard and three buffs; a slot may be empty. */
  loadout: LoadoutSlot[] = defaultLoadout('staff');
  /** #26: the equipped Ultimate (X). */
  ultimate: UltimateId = DEFAULT_ULTIMATE;

  stats: DerivedStats = this.computeStats(this.equipped);

  constructor(
    save?: SaveData | null,
    start: ClassId | WeaponFamily = 'mage',
    heroId: HeroId = 'seraphine',
    sandbox = false,
  ) {
    if (save) {
      this.restore(save);
    } else {
      this.equipped = starterEquipment(isWeaponFamily(start) || isClassId(start) ? start : 'mage');
      this.loadout = defaultLoadout(this.family, this.beside);
      this.ultimate = defaultUltimate(this.family);
      this.heroId = isHeroId(heroId) ? heroId : 'seraphine';
      if (sandbox) {
        this.enterSandbox();
      } else {
        this.addStartingSkills();
        // #85: every journey carries a plain bow as a second weapon.
        if (this.family !== 'bow') addGear(this.bag, starterEquipment('bow').weapon!);
        this.recompute(true);
        this.hp = this.stats.maxHp;
        this.mana = this.stats.maxMana;
      }
    }
    // #290: every journey carries it, old ones too; thrown away, it is there again the next time.
    if (!this.equipped.charm?.flies && !this.bag.some((entry) => entry.kind === 'gear' && entry.item.flies)) addGear(this.bag, { ...WIND_SCALE });
  }

  /** The family in hand; bare hands draw runes. */
  get family(): WeaponFamily {
    return this.equipped.weapon?.family ?? 'runehands';
  }

  /** #160: the weapon carried beside the one in hand: it lends its skills, never a stat. */
  get second(): WeaponFamily | null {
    return this.secondView?.family ?? null;
  }

  /** Which of the two weapons casts `art`; null when neither can. No allocation. */
  wielder(art: SpellId): WeaponFamily | null {
    return wielderOf(art, this.view, this.secondView);
  }

  /** #221: a shield on the arm: it takes the second weapon's place. */
  get shieldWorn(): boolean {
    return this.equipped.offhand?.weight !== undefined;
  }

  /** What is there beside the first weapon: another one, or a shield. */
  get beside(): Beside | null {
    return this.shieldWorn ? 'shield' : this.second;
  }

  /** The same as it was chosen, whether or not that weapon is to hand. */
  private get chosen(): Beside | null {
    return this.shieldWorn ? 'shield' : this.secondChoice;
  }

  /** Is `family` worn, as the first or the second weapon? */
  carries(family: WeaponFamily): boolean {
    return this.family === family || this.second === family;
  }

  /**
   * #160: carry `family` as the second weapon (null: none, #221: or a shield). It takes the place a
   * shield or focus has. False when it is not there, is the first one already,
   * or the backpack has no room for what the off hand held.
   */
  setSecond(family: Beside | null): boolean {
    if (family === 'shield') return this.takeShield();
    if (family === null && this.shieldWorn && !this.unequip('offhand')) return false;
    if (family !== null) {
      if (family === this.family || !canBeSecond(family) || !this.ownedFamilies().includes(family)) return false;
      if (this.equipped.offhand && !this.unequip('offhand')) return false;
    }
    this.secondChoice = family;
    this.refreshSecond();
    this.returnLent();
    if (!pairAllows(this.ultimate, this.family, this.second)) this.ultimate = defaultUltimate(this.family);
    return true;
  }

  /** #221: the best shield to hand goes onto the arm. */
  private takeShield(): boolean {
    if (this.shieldWorn) return true;
    if (this.sandbox) return this.wearArmoury('offhand:shield');
    const shield = this.shields()[0];
    return shield !== undefined && this.equipFromBag(shield.id) !== null;
  }

  /** The shields in the backpack, the best first. */
  private shields(): Item[] {
    return this.bag
      .flatMap((entry) => (entry.kind === 'gear' && entry.item.slot === 'offhand' && entry.item.weight ? [entry.item] : []))
      .sort((a, b) => itemScore(b) - itemScore(a));
  }

  /** Could a shield be carried beside the weapon in hand? */
  get canTakeShield(): boolean {
    return this.equipped.weapon?.hands === 1 && (this.shieldWorn || this.sandbox || this.shields().length > 0);
  }

  /** #215: a key whose skill went with the second weapon takes the next one of the first weapon's own. */
  private returnLent(): void {
    this.loadout.forEach((art, i) => {
      if (art && !pairAllows(art, this.family, this.chosen)) this.loadout[i] = defaultLoadout(this.family, this.chosen).find((own) => own && fitsSlot(own, i) && !this.loadout.includes(own)) ?? null;
    });
  }

  /**
   * #215: a saved bar, brought onto the five keys of `family`. What found no key is kept in
   * `leftOut` until the game has told the player.
   */
  private takeBar(raw: unknown): void {
    this.loadout = loadoutFor(this.family, raw, this.chosen);
    if (this.leftOut.second) this.returnLent();
    for (const art of leftBehind(raw, this.loadout)) if (!this.leftOut.arts.includes(art)) this.leftOut.arts.push(art);
  }

  /** Skills (and a second weapon) an older save had that this version has no place for. */
  readonly leftOut: { arts: LoadoutArt[]; second: WeaponFamily | null } = { arts: [], second: null };

  /** A second weapon out of a save: gone when it is one that is only ever carried first. */
  private savedSecond(raw: unknown): WeaponFamily | null {
    if (!isWeaponFamily(raw) || raw === this.family || this.equipped.offhand) return null;
    if (canBeSecond(raw)) return raw;
    this.leftOut.second = raw;
    return null;
  }

  /** The best of the chosen family in the backpack that mastery allows; bare hands are always there. */
  private refreshSecond(): void {
    const family = this.secondChoice;
    this.secondView = null;
    if (family === null || family === this.family || this.equipped.offhand) return;
    if (this.sandbox) this.secondView = { family, attunement: SCHOOLS };
    else if (family === 'runehands') this.secondView = { family, attunement: this.attunement };
    else {
      let best: Item | null = null;
      for (const entry of this.bag) {
        if (entry.kind !== 'gear' || entry.item.family !== family || (entry.item.mastery ?? 1) > this.masteryLevel(family)) continue;
        if (!best || itemScore(entry.item) > itemScore(best)) best = entry.item;
      }
      if (best) this.secondView = { family, attunement: attunementOf([...Object.values(this.equipped), best]) };
    }
  }

  /** #80: the kit (visuals, audio, combos, parry, dodge, elements) the weapon plays as. */
  get classId(): ClassId {
    return FAMILY[this.family].kit;
  }

  /** The kit's presentation with the family's own basic attack. */
  get heroClass(): HeroClassDefinition {
    const family = this.family;
    if (this.heroClassCache?.family !== family) {
      const { basicRange, basicCooldown, basicDamage } = FAMILY[family];
      this.heroClassCache = { family, value: { ...HERO_CLASSES[FAMILY[family].kit], basicRange, basicCooldown, basicDamage } };
    }
    return this.heroClassCache.value;
  }

  get hero() {
    const hero = HEROES[this.heroId];
    return this.own ? { ...hero, name: lookName(this.own.look, this.own.name) } : hero;
  }

  setOwn(own: OwnHero | null): void {
    this.own = own;
    if (own) this.heroId = own.look.gender === 'male' ? 'elian' : 'seraphine';
  }

  setHero(heroId: HeroId): void {
    if (!isHeroId(heroId)) return;
    this.heroId = heroId;
  }

  private addStartingSkills(): void {
    for (const id of HERO_CLASSES[this.classId].startingSkills) this.skills.add(id);
  }

  /** A testing run with every art, star and relic already open. */
  enterSandbox(): void {
    this.sandbox = true;
    this.level = 15;
    this.xp = 0;
    this.skillPoints = 0;
    this.skills = new Set(SKILL_NODES.map((node) => node.id));
    this.litShrines = { verdant: false, tide: false, sun: false };
    this.bossDefeated = false;
    this.dead = false;
    this.shield = 0;
    this.shieldTimer = 0;
    this.invuln = 0;
    this.autoEquip = true;
    // The same outfit, legendary; the armoury offers the rest.
    const outfit = this.equipped;
    const legend = (slot: ItemSlot): Item =>
      createItem({
        slot,
        minRarity: 'legendary',
        level: 15,
        family: slot === 'weapon' ? (outfit.weapon?.family ?? 'staff') : undefined,
        offhand: 'shield',
        weight: outfit.robe?.weight,
        schools: slot === 'robe' ? outfit.robe?.schools : undefined,
      });
    this.equipped = {
      weapon: outfit.weapon ? { ...legend('weapon'), mastery: 1 } : null,
      offhand: outfit.offhand ? legend('offhand') : null,
      robe: legend('robe'),
      circlet: legend('circlet'),
      charm: legend('charm'),
    };
    this.bag = [];
    for (const slot of ITEM_SLOTS) addGear(this.bag, legend(slot));
    addStack(this.bag, 'draught', 3);
    this.itemsFound = 8;
    this.recompute(true);
  }

  get basicCooldown(): number {
    return this.heroClass.basicCooldown;
  }

  get basicRange(): number {
    return this.heroClass.basicRange;
  }

  /** #80: put on a starting outfit (weapon, off-hand, raiment). */
  setClass(classId: ClassId): void {
    if (!isClassId(classId)) return;
    const outfit = starterEquipment(classId);
    this.changeGear(() => {
      this.equipped = { ...this.equipped, weapon: outfit.weapon, offhand: outfit.offhand, robe: outfit.robe };
    });
    this.recompute(true);
  }

  /** Change what is worn: keeps each family's last loadout and re-derives the stats. */
  private changeGear(change: () => void): void {
    const before = this.family;
    const { shieldWorn } = this;
    change();
    const after = this.family;
    if (after !== before) {
      this.familyLoadouts[before] = [...this.loadout];
      const remembered = this.familyLoadouts[after];
      // #160: taking up the second weapon puts the first one in its place; a shield takes that place.
      if (this.secondChoice === after) this.secondChoice = canBeSecond(before) ? before : null;
      if (remembered) this.takeBar(remembered);
      else this.loadout = defaultLoadout(after, this.chosen);
    } else if (this.shieldWorn && !shieldWorn) this.shieldBar();
    else if (!this.shieldWorn && shieldWorn) this.returnLent();
    if (this.equipped.offhand) this.secondChoice = null;
    this.recompute();
    if (after !== before && !pairAllows(this.ultimate, after, this.second)) this.ultimate = defaultUltimate(after);
  }

  /** #221: the shield comes onto the arm: a bar nobody has touched becomes its own; any other keeps its skills and takes the parry. */
  private shieldBar(): void {
    const own = defaultLoadout(this.family);
    if (own.every((art, i) => this.loadout[i] === art)) this.loadout = defaultLoadout(this.family, 'shield');
    else if (this.loadout[GUARD_SLOT] === null || this.loadout[GUARD_SLOT] === own[GUARD_SLOT]) this.loadout[GUARD_SLOT] = 'parry';
  }

  /** Sandbox and the Training Grounds lock nothing (owner's rule). */
  masteryLevel(family: WeaponFamily = this.family): number {
    return this.sandbox ? MASTERY_MAX : masteryLevel(this.mastery[family] ?? 0);
  }

  /** Hits landed with `family`; returns the new level when it rises. */
  gainMastery(xp = 1, family: WeaponFamily = this.family): number | null {
    const before = masteryLevel(this.mastery[family] ?? 0);
    this.mastery[family] = Math.min(masteryXpFor(MASTERY_MAX), (this.mastery[family] ?? 0) + Math.max(0, xp));
    const after = masteryLevel(this.mastery[family]!);
    return after > before ? after : null;
  }

  /** #85: the sandbox attunes every school; the held weapon still decides. */
  private readonly sandboxView: { family: WeaponFamily; attunement: readonly School[]; shieldWorn: boolean } = { family: 'staff', attunement: SCHOOLS, shieldWorn: false };

  /** The first weapon and what it is attuned to. */
  private get view(): BuildView {
    if (!this.sandbox) return this;
    this.sandboxView.family = this.family;
    this.sandboxView.shieldWorn = this.shieldWorn;
    return this.sandboxView;
  }

  usable(art: SpellId): Usability {
    const first = canUse(art, this.view);
    if (first.ok || !this.secondView) return first;
    const second = canUse(art, this.secondView);
    // Neither: the weapon that knows the skill says what is missing.
    return second.ok || weaponAllows(art, this.secondView.family) ? second : first;
  }

  /** Why the build cannot use `art` (null when it can). No allocation: the HUD asks every frame. */
  needFor(art: SpellId): string | null {
    const result = this.usable(art);
    return result.ok ? null : result.need;
  }

  /** Families that can be taken in hand: all in the sandbox, else those carried (and bare hands). */
  ownedFamilies(): WeaponFamily[] {
    if (this.sandbox) return [...WEAPON_FAMILIES];
    const carried = new Set<WeaponFamily>(['runehands', this.family]);
    for (const entry of this.bag) if (entry.kind === 'gear' && entry.item.family) carried.add(entry.item.family);
    return WEAPON_FAMILIES.filter((family) => carried.has(family));
  }

  /**
   * #85: take a weapon of `family` in hand in one step: conjured in the sandbox,
   * else the best carried one the mastery allows; a longsword takes a shield too.
   * False when there is none, or no room for what comes off.
   */
  wield(family: WeaponFamily): boolean {
    if (this.family !== family) {
      if (family === 'runehands') {
        if (!this.unequip('weapon')) return false;
      } else if (this.sandbox) {
        if (!this.wearArmoury(`weapon:${family}`)) return false;
      } else {
        const best = this.bag
          .flatMap((entry) => (entry.kind === 'gear' && entry.item.family === family && !this.equipRefusal(entry.item) ? [entry.item] : []))
          .sort((a, b) => itemScore(b) - itemScore(a))[0];
        if (!best || !this.equipFromBag(best.id)) return false;
      }
    }
    if (family === 'longsword' && !this.equipped.offhand && this.secondChoice === null) {
      // Its skills wait on the bar until it is there; without one they go.
      if (!this.takeShield()) this.returnLent();
    }
    return true;
  }

  /** What the raiment's focus does to `source`: damage, and Light's heal and shield. */
  damageMultiplier(source: string): number {
    return focusMultiplier(source, this.focus);
  }

  /** Why `item` cannot be put on (null when it can). */
  equipRefusal(item: Item): string | null {
    if (item.slot === 'offhand') {
      const weapon = this.equipped.weapon;
      return weapon && weapon.hands === 1 ? null : 'An off-hand needs a one-handed weapon.';
    }
    if (item.slot === 'weapon' && item.family && (item.mastery ?? 1) > this.masteryLevel(item.family)) {
      return `Needs ${FAMILY[item.family].name} mastery ${item.mastery}.`;
    }
    // A two-handed weapon stows the off-hand; the weapon it frees a slot for takes one.
    const off = this.equipped.offhand;
    if (item.slot === 'weapon' && item.hands === 2 && off && !isArmouryItem(off) && this.equipped.weapon && this.bagFull) {
      return 'No room in the backpack for the off-hand.';
    }
    return null;
  }

  get inventoryCount(): number {
    return this.bag.length;
  }

  get bagFull(): boolean {
    return this.bag.length >= BAG_CAPACITY;
  }

  get xpToNext(): number {
    return 45 + (this.level - 1) * 35;
  }

  get litShrineCount(): number {
    return (Object.keys(this.litShrines) as ShrineId[]).filter((id) => this.litShrines[id]).length;
  }

  get powerScore(): number {
    return Math.round(
      this.stats.spellPower * 1.5 +
        this.stats.attackPower * 0.8 +
        this.stats.maxHp * 0.12 +
        this.stats.maxMana * 0.09 +
        this.stats.critChance * 90,
    );
  }

  get equippedScore(): number {
    return ITEM_SLOTS.reduce((sum, slot) => {
      const item = this.equipped[slot];
      return sum + (item ? itemScore(item) : 0);
    }, 0);
  }

  hasSkill(id: SkillId): boolean {
    return this.skills.has(id);
  }

  /** Kindled in the Constellation and usable with what is worn. */
  abilityUnlocked(spell: SpellId): boolean {
    return this.kindled(spell) && this.needFor(spell) === null;
  }

  kindled(spell: SpellId): boolean {
    const skill = SPELLS[spell]?.requiresSkill;
    return !skill || this.skills.has(skill);
  }

  /** #25: put an art in an art slot (swaps if it is already slotted). */
  setLoadoutSlot(slot: number, art: SpellId): boolean {
    if (!isLoadoutArt(art) || this.needFor(art) !== null) return false;
    this.loadout = assignFor(this.loadout, slot, art, this.family, this.beside);
    return true;
  }

  /** #112: the whole bar at once; what the held weapon cannot do leaves its key empty. */
  setBar(bar: readonly LoadoutSlot[]): void {
    this.loadout = sanitizeLoadout(bar.map((art) => (art && this.needFor(art) === null ? art : null)));
  }

  /** #26: equip an Ultimate. */
  setUltimate(id: SpellId): boolean {
    if (!isUltimate(id) || this.needFor(id) !== null) return false;
    this.ultimate = id;
    return true;
  }

  private computeStats(equipped: Record<ItemSlot, Item | null>): DerivedStats {
    const gear = total();
    for (const slot of ITEM_SLOTS) {
      const item = equipped[slot];
      if (!item) continue;
      gear.power += item.power;
      gear.hp += item.hp;
      gear.mana += item.mana;
      gear.crit += item.crit;
      gear.haste += item.haste;
      gear.move += item.move;
    }

    const has = (id: SkillId): boolean => this.skills.has(id);
    const cls = FAMILY[equipped.weapon?.family ?? 'runehands'];
    const armour = ARMOUR[equipped.robe?.weight ?? 'light'];
    const solarMultiplier = 1 + (has('ember') ? 0.15 : 0) + (has('zenith') ? 0.12 : 0);
    const basePower = 12 + (this.level - 1) * 3.5;
    const spellPower = (basePower + gear.power) * solarMultiplier * cls.spellMul;
    const attackPower = (basePower + gear.power) * cls.attackMul;
    const maxHp = Math.round((130 + (this.level - 1) * 24 + gear.hp) * cls.hpMul * armour.hpMul);
    const maxMana = Math.round(
      (100 + (this.level - 1) * 10 + gear.mana + (has('well') ? 30 : 0)) * cls.manaMul,
    );
    const critChance = clamp(
      CRIT.base + (gear.crit / 100) * CRIT.gear + (has('crit') ? CRIT.skill : 0) + cls.critAdd,
      0,
      CRIT.max,
    );
    const critMultiplier = 1.75 + (has('sunbrand') ? 0.35 : 0);
    const cooldownReduction = clamp(gear.haste / 100 * 0.35 + (has('zenith') ? 0.12 : 0), 0, 0.42);
    const mpRegen = (2.6 + this.level * 0.35 + (has('well') ? 2 : 0)) * (0.75 + cls.manaMul * 0.25);
    const hpRegen = maxHp * 0.035;
    const moveSpeed = BASE_MOVE_SPEED * (1 + gear.move / 100) * cls.moveMul * armour.moveMul;

    return {
      power: gear.power,
      hp: gear.hp,
      mana: gear.mana,
      crit: gear.crit,
      haste: gear.haste,
      move: gear.move,
      maxHp,
      maxMana,
      spellPower,
      attackPower,
      basicBlow: basicBlow(equipped.weapon?.family ?? 'runehands', basePower + gear.power),
      critChance,
      critMultiplier,
      cooldownReduction,
      damageReduction: cls.damageReduction + armour.damageReduction,
      hpRegen,
      mpRegen,
      moveSpeed,
      novaScale: has('frost') ? 1.3 : 1,
    };
  }

  recompute(initial = false): void {
    this.attunement = attunementOf(Object.values(this.equipped));
    this.focus = focusOf(this.equipped.robe);
    this.refreshSecond();
    const old = this.stats;
    this.stats = this.computeStats(this.equipped);
    if (initial) {
      this.hp = this.stats.maxHp;
      this.mana = this.stats.maxMana;
      return;
    }
    const hpRatio = old.maxHp > 0 ? this.hp / old.maxHp : 1;
    const manaRatio = old.maxMana > 0 ? this.mana / old.maxMana : 1;
    this.hp = clamp(Math.round(hpRatio * this.stats.maxHp), 1, this.stats.maxHp);
    this.mana = clamp(Math.round(manaRatio * this.stats.maxMana), 0, this.stats.maxMana);
    this.shield = Math.min(this.shield, this.stats.maxHp * 0.35);
  }

  /** An auto-equip never changes what the build can do: same family, weight and schools. */
  private autoUpgrade(item: Item): boolean {
    const current = this.equipped[item.slot];
    if (this.equipRefusal(item)) return false;
    if (item.slot === 'weapon') {
      if (item.family !== current?.family) return false;
    } else if (item.slot === 'offhand') {
      if (!current || Boolean(item.weight) !== Boolean(current.weight)) return false;
    } else if (item.slot === 'robe' && current && item.weight !== current.weight) {
      return false;
    }
    // #290: what lets one fly is put on and taken off by hand.
    if (current?.flies || item.flies) return false;
    if (current && !(current.schools ?? []).every((school) => item.schools?.includes(school))) return false;
    return !current || itemScore(item) > itemScore(current);
  }

  addItem(item: Item): AddItemResult {
    const current = this.equipped[item.slot];
    if (this.autoEquip && this.autoUpgrade(item)) {
      this.changeGear(() => {
        this.equipped[item.slot] = item;
      });
      let replaced: Item | undefined;
      let overflow: Item | undefined;
      if (current) {
        replaced = current;
        if (!addGear(this.bag, current)) overflow = current;
      }
      this.itemsFound += 1;
      return { action: 'equipped', replaced, overflow };
    }

    if (!addGear(this.bag, item)) return { action: 'full' };
    if (item.family) this.refreshSecond();
    this.itemsFound += 1;
    return { action: 'stored' };
  }

  /** Put a consumable in the bag; returns how many did not fit. */
  addConsumable(id: ConsumableId, count = 1): number {
    return addStack(this.bag, id, count).overflow;
  }

  /**
   * Equip a relic from the bag (#58). The relic it replaces takes the freed
   * slot, so a swap never needs room. A two-handed weapon stows the off-hand.
   * Null if `uid` is not a relic or `equipRefusal` says no.
   */
  equipFromBag(uid: string): EquipResult | null {
    const index = this.bag.findIndex((entry) => entry.uid === uid);
    const entry = this.bag[index];
    if (!entry || entry.kind !== 'gear' || this.equipRefusal(entry.item)) return null;
    const item = entry.item;
    const current = this.equipped[item.slot];
    this.changeGear(() => {
      if (current) this.bag[index] = { uid: current.id, kind: 'gear', item: current };
      else this.bag.splice(index, 1);
      this.equipped[item.slot] = item;
      this.stowOffhand(this.equipped, this.bag);
    });
    return { item, replaced: current };
  }

  /** An off-hand without a one-handed weapon goes to the bag (room was checked). */
  private stowOffhand(equipped: Record<ItemSlot, Item | null>, bag: BagEntry[]): boolean {
    const off = equipped.offhand;
    if (!off || equipped.weapon?.hands === 1) return true;
    if (!isArmouryItem(off) && !addGear(bag, off)) return false;
    equipped.offhand = null;
    return true;
  }

  /** Take the weapon or off-hand off (bare hands draw runes). False without room. */
  unequip(slot: 'weapon' | 'offhand'): boolean {
    const item = this.equipped[slot];
    if (!item) return false;
    const off = slot === 'weapon' ? this.equipped.offhand : null;
    const need = [item, off].filter((it) => it && !isArmouryItem(it)).length;
    if (this.bag.length + need > BAG_CAPACITY) return false;
    this.changeGear(() => {
      this.equipped[slot] = null;
      if (!isArmouryItem(item)) addGear(this.bag, item);
      this.stowOffhand(this.equipped, this.bag);
    });
    return true;
  }

  /** Sandbox: put on any armoury piece (`ARMOURY` keys). */
  wearArmoury(key: string): boolean {
    const item = this.sandbox ? armouryItem(key) : null;
    if (!item || this.equipRefusal(item)) return false;
    const current = this.equipped[item.slot];
    // A two-handed weapon stows both what it replaces and the off-hand.
    const off = item.slot === 'weapon' && item.hands === 2 ? this.equipped.offhand : null;
    const stowed = [current, off].filter((it) => it && !isArmouryItem(it)).length;
    if (stowed > 0 && this.bag.length + stowed > BAG_CAPACITY) return false;
    this.changeGear(() => {
      if (current && !isArmouryItem(current)) addGear(this.bag, current);
      this.equipped[item.slot] = item;
      this.stowOffhand(this.equipped, this.bag);
    });
    return true;
  }

  private snapshotBuild(): SavedBuild {
    const items = emptyItems();
    for (const slot of ITEM_SLOTS) items[slot] = this.equipped[slot]?.id ?? null;
    return { items, loadout: [...this.loadout], second: this.secondChoice };
  }

  /**
   * Put the worn build away and wear the other one. An empty second build
   * starts as a copy. Pieces since discarded are skipped; false (nothing
   * moves) when the bag cannot take what comes off.
   */
  swapBuild(): boolean {
    const next: 0 | 1 = this.activeBuild === 0 ? 1 : 0;
    const target = this.builds[next];
    const equipped = { ...this.equipped };
    const bag = [...this.bag];
    for (const slot of target ? ITEM_SLOTS : []) {
      const want = target!.items[slot];
      const current = equipped[slot];
      if (want === (current?.id ?? null)) continue;
      if (want === null) {
        if (current && !isArmouryItem(current) && !addGear(bag, current)) return false;
        equipped[slot] = null;
        continue;
      }
      const armoury = this.sandbox && want.startsWith('armoury:') ? armouryItem(want.slice('armoury:'.length)) : null;
      const index = bag.findIndex((entry) => entry.uid === want);
      const entry = bag[index];
      const item = entry?.kind === 'gear' ? entry.item : armoury;
      if (!item) continue;
      const keep = current && !isArmouryItem(current) ? current : null;
      if (index >= 0 && keep) bag[index] = { uid: keep.id, kind: 'gear', item: keep };
      else if (index >= 0) bag.splice(index, 1);
      else if (keep && !addGear(bag, keep)) return false;
      equipped[slot] = item;
    }
    if (!this.stowOffhand(equipped, bag)) return false;
    this.builds[this.activeBuild] = this.snapshotBuild();
    this.activeBuild = next;
    this.changeGear(() => {
      this.equipped = equipped;
      this.bag = bag;
    });
    if (target) {
      this.secondChoice = this.savedSecond(target.second);
      this.refreshSecond();
      this.takeBar(target.loadout);
      if (!pairAllows(this.ultimate, this.family, this.second)) this.ultimate = defaultUltimate(this.family);
    }
    return true;
  }

  /** Drink one of a consumable stack: restores a share of HP and Focus. */
  useFromBag(uid: string): { id: ConsumableId; hp: number; focus: number } | null {
    const entry = findEntry(this.bag, uid);
    if (!entry || entry.kind !== 'consumable' || this.dead) return null;
    const meta = CONSUMABLES[entry.id];
    if (meta.food || meta.find) return null;
    const hp = Math.min(this.stats.maxHp - this.hp, Math.round(this.stats.maxHp * meta.heal));
    const focus = Math.min(this.stats.maxMana - this.mana, Math.round(this.stats.maxMana * meta.focus));
    if (hp <= 0 && focus <= 0) return null;
    takeOne(this.bag, uid);
    this.hp += hp;
    this.mana += focus;
    return { id: entry.id, hp, focus };
  }

  /** One of a food out of the bag (#148); false if there is none. */
  giveFood(id: ConsumableId): boolean {
    const entry = this.bag.find((e) => e.kind === 'consumable' && e.id === id);
    return entry ? takeOne(this.bag, entry.uid) : false;
  }

  discard(uid: string): BagEntry | null {
    const gone = removeEntry(this.bag, uid);
    this.refreshSecond();
    return gone;
  }

  /** After things left the bag by another way than `discard` (#236): a second weapon may be gone. */
  bagChanged(): void {
    this.refreshSecond();
  }

  sortBag(): void {
    sortBag(this.bag);
  }

  unlockSkill(id: SkillId): { ok: boolean; reason: string; nodeName?: string } {
    const result = canUnlockSkill(id, this.skills, this.skillPoints);
    if (!result.ok) return result;
    const node = skillById(id);
    this.skills.add(id);
    this.skillPoints -= node.cost;
    this.recompute();
    return { ok: true, reason: '', nodeName: node.name };
  }

  addSkillPoints(amount: number): void {
    this.skillPoints = Math.max(0, this.skillPoints + Math.floor(amount));
  }

  gainXp(amount: number): { levels: number; threshold: number } {
    const levelsAtStart = this.level;
    let guard = 0;
    this.xp += Math.max(0, Math.round(amount));
    while (this.xp >= this.xpToNext && this.level < 15 && guard < 20) {
      this.xp -= this.xpToNext;
      this.level += 1;
      this.skillPoints += 1;
      guard += 1;
    }
    const levels = this.level - levelsAtStart;
    if (levels > 0) {
      this.recompute();
      this.hp = this.stats.maxHp;
      this.mana = this.stats.maxMana;
    }
    return { levels, threshold: this.xpToNext };
  }

  addShrineLight(id: ShrineId): void {
    this.litShrines[id] = true;
  }

  /** `grace`: seconds nothing more can hurt after it (none between fighters, whose skills strike many times: #82). */
  takeDamage(amount: number, grace = 0.55): DamageResult {
    if (this.dead || this.invuln > 0) return { actual: 0, absorbed: 0, died: false };
    let remaining = Math.max(0, amount * (1 - this.stats.damageReduction));
    let absorbed = 0;
    if (this.shield > 0) {
      absorbed = Math.min(this.shield, remaining);
      this.shield -= absorbed;
      remaining -= absorbed;
    }
    const actual = Math.min(this.hp, remaining);
    this.hp = Math.max(0, this.hp - remaining);
    this.invuln = grace;
    if (this.hp <= 0) {
      this.dead = true;
      this.hp = 0;
      return { actual, absorbed, died: true };
    }
    return { actual, absorbed, died: false };
  }

  heal(amount: number): number {
    const before = this.hp;
    this.hp = clamp(this.hp + amount, 0, this.stats.maxHp);
    return this.hp - before;
  }

  spendMana(amount: number): boolean {
    if (this.mana < amount) return false;
    this.mana -= amount;
    return true;
  }

  startCooldown(spell: SpellId, baseSeconds: number, extraReduction = 0): number {
    const reduction = clamp(this.stats.cooldownReduction + extraReduction, 0, 0.65);
    const seconds = (baseSeconds * (1 - reduction)) / (spell === 'bolt' ? FEEL.swingPace : 1);
    const run0 = this.repeats.get(spell);
    this.paid = { spell, seconds, run: run0 ? { ...run0 } : null, stack: null };
    const stacked = CHARGES[spell];
    if (stacked) {
      const spent = this.spent.get(spell) ?? [];
      this.spent.set(spell, spent);
      const stack = { left: seconds, total: seconds };
      this.paid.stack = stack;
      spent.push(stack);
      this.cooldowns[spell] = spent.length < stacked.stacks ? stacked.gap : Math.max(stacked.gap, Math.min(...spent.map((s) => s.left)));
      return this.cooldowns[spell];
    }
    const repeat = REPEATS[spell];
    if (repeat) {
      const run = this.repeats.get(spell) ?? { left: repeat.times, window: 0, seconds };
      run.left--;
      run.window = repeat.window;
      run.seconds = seconds;
      if (run.left > 0) {
        this.repeats.set(spell, run);
        this.cooldowns[spell] = repeat.gap;
        return repeat.gap;
      }
      this.repeats.delete(spell);
    }
    this.cooldowns[spell] = seconds;
    return seconds;
  }

  /** What the last cast cost in time, for as long as it can still be cut short. */
  private paid: { spell: SpellId; seconds: number; run: { left: number; window: number; seconds: number } | null; stack: { left: number; total: number } | null } | null = null;

  /**
   * #258: it was cut short before it went off: only `share` of its time has to pass, at least `least` seconds. A stack
   * comes back that much sooner; in a run of casts, that one cast is there again after the share of its own part.
   */
  giveBack(spell: SpellId, share: number, least: number): boolean {
    const paid = this.paid;
    if (!paid || paid.spell !== spell) return false;
    this.paid = null;
    if (paid.stack) {
      paid.stack.left = Math.min(paid.stack.left, paid.stack.total * share);
      const spent = this.spent.get(spell) ?? [];
      const full = spent.length >= (CHARGES[spell]?.stacks ?? 1);
      this.cooldowns[spell] = Math.max(least, full ? Math.min(...spent.map((s) => s.left)) : 0);
      return true;
    }
    const repeat = REPEATS[spell];
    const wait = Math.max(least, (paid.seconds * share) / (paid.run && repeat ? repeat.times : 1));
    if (paid.run) this.repeats.set(spell, { ...paid.run, window: Math.max(paid.run.window, wait + 0.5) });
    else this.repeats.delete(spell);
    this.cooldowns[spell] = wait;
    return true;
  }

  /**
   * #178: a dash that comes back when it lands. One with a number in `IN_A_ROW` does so only until that many have
   * followed one another; the count starts over once it has rested its whole time since the last.
   */
  landed(spell: SpellId, hit: boolean, earned: number): void {
    const most = IN_A_ROW[spell];
    const row = this.rows.get(spell);
    const left = (row?.left ?? most ?? Infinity) - 1;
    if (!hit || left <= 0) {
      this.rows.delete(spell);
      return;
    }
    const rest = this.cooldowns[spell];
    if (most) this.rows.set(spell, { left, wait: rest, total: rest });
    this.cooldowns[spell] = Math.min(rest, earned);
  }

  private readonly rows = new Map<SpellId, { left: number; wait: number; total: number }>();

  /** #115: casts left of a skill that is in the middle of its run, 0 when it is not. */
  repeatsLeft(spell: SpellId): number {
    return this.repeats.get(spell)?.left ?? 0;
  }

  /** The run is broken: it rests from here on. */
  endRepeats(spell: SpellId): void {
    const run = this.repeats.get(spell);
    if (!run) return;
    this.repeats.delete(spell);
    this.cooldowns[spell] = run.seconds;
  }

  /** The time left for the next cast of the run starts over. */
  renewRepeats(spell: SpellId, seconds = REPEATS[spell]?.window ?? 0): void {
    const run = this.repeats.get(spell);
    if (run) run.window = seconds;
  }

  /** What casting it now costs (focus, before other reductions). */
  castCost(spell: SpellId, cost: number): number {
    return this.repeats.has(spell) ? cost * (REPEATS[spell]?.cost ?? 1) : cost;
  }

  private readonly repeats = new Map<SpellId, { left: number; window: number; seconds: number }>();
  /** Stacks on their way back, each with a time of its own. */
  private readonly spent = new Map<SpellId, { left: number; total: number }[]>();

  /** Stacks ready of a skill that is kept in stacks, null for any other. */
  stacksLeft(spell: SpellId): number | null {
    const stacked = CHARGES[spell];
    return stacked ? Math.max(0, stacked.stacks - (this.spent.get(spell)?.length ?? 0)) : null;
  }

  /** A dash that comes back on a hit: clean hits so far in this row, and how many there can be; null for any other skill. */
  rowOf(spell: SpellId): { hits: number; most: number } | null {
    const most = IN_A_ROW[spell];
    if (!most) return null;
    const row = this.rows.get(spell);
    return { hits: row ? most - row.left : 0, most };
  }

  private readonly offers = new Map<SpellId, number>();

  /** A second cast that waits outside `REPEATS` (the yank of Chains of Dawn): the share of its time left, or null once it is gone. */
  offer(spell: SpellId, share: number | null): void {
    if (share === null) this.offers.delete(spell);
    else this.offers.set(spell, clamp(share, 0, 1));
  }

  /** The number on its slot and the ring round it: how far the next stack is, or what is left of the time for the next cast. */
  countOf(spell: SpellId): { left: number; ring: number } | null {
    const stacks = this.stacksLeft(spell);
    if (stacks !== null) {
      let ring = 0;
      for (const s of this.spent.get(spell) ?? []) ring = Math.max(ring, 1 - s.left / s.total);
      return { left: stacks, ring: this.spent.get(spell)?.length ? ring : 1 };
    }
    const offer = this.offers.get(spell);
    if (offer !== undefined) return { left: 1, ring: offer };
    const run = this.repeats.get(spell);
    return run ? { left: run.left, ring: clamp(run.window / REPEATS[spell]!.window, 0, 1) } : null;
  }

  /** Between two casts of a skill that has more in it: a breath, not a rest. */
  inGap(spell: SpellId): boolean {
    return this.cooldowns[spell] > 0 && (this.repeats.has(spell) || (this.stacksLeft(spell) ?? 0) > 0);
  }

  /** Nothing left of it until its cooldown is over. */
  resting(spell: SpellId): boolean {
    return this.cooldowns[spell] > 0 && !this.inGap(spell);
  }

  /** That skill is on the bar and rests no longer. False: it is not carried, or was ready. */
  ready(spell: LoadoutArt): boolean {
    if (!this.loadout.includes(spell) || this.cooldowns[spell] <= 0) return false;
    this.cooldowns[spell] = 0;
    return true;
  }

  /** Give one stack back (the one nearest to coming back anyway), or all of them. */
  refill(spell: SpellId, all = false): void {
    const spent = this.spent.get(spell);
    if (!spent?.length) return;
    const wasEmpty = this.stacksLeft(spell) === 0;
    if (all) spent.length = 0;
    else spent.splice(spent.reduce((best, s, i) => (s.left < spent[best].left ? i : best), 0), 1);
    if (wasEmpty) this.cooldowns[spell] = Math.min(this.cooldowns[spell], CHARGES[spell]!.gap);
  }

  /** Stacks come back `dt` seconds further. */
  private restoreStacks(dt: number): void {
    for (const [spell, spent] of this.spent) {
      if (!spent.length) continue;
      const empty = this.stacksLeft(spell) === 0;
      for (const s of spent) s.left -= dt;
      for (let i = spent.length - 1; i >= 0; i--) if (spent[i].left <= 0) spent.splice(i, 1);
      if (empty && this.stacksLeft(spell)) this.cooldowns[spell] = 0;
    }
  }

  /** Every cooldown runs `dt` seconds further. */
  cool(dt: number): void {
    for (const spell of Object.keys(this.cooldowns) as SpellId[]) this.cooldowns[spell] = Math.max(0, this.cooldowns[spell] - dt);
    this.restoreStacks(dt);
    for (const [spell, row] of this.rows) if ((row.wait -= dt) <= 0) this.rows.delete(spell);
  }

  /** Training: every skill ready at once. The breath between two casts of the same one stays, as basics keep the weapon's pace. */
  readyAll(): void {
    for (const spell of this.spent.keys()) this.refill(spell, true);
    for (const spell of Object.keys(this.cooldowns) as SpellId[]) if (spell !== 'bolt' && !this.inGap(spell)) this.cooldowns[spell] = 0;
  }

  cooldownRatio(spell: SpellId, baseSeconds: number): number {
    if (baseSeconds <= 0) return 0;
    return clamp(this.cooldowns[spell] / baseSeconds, 0, 1);
  }

  tick(dt: number, inCombat: boolean): void {
    this.cool(dt);
    for (const [spell, run] of this.repeats) {
      run.window -= dt;
      if (run.window > 0) continue;
      // Left unused: it rests from here on.
      this.repeats.delete(spell);
      this.cooldowns[spell] = run.seconds;
    }
    this.invuln = Math.max(0, this.invuln - dt);
    if (this.shieldTimer > 0) {
      this.shieldTimer = Math.max(0, this.shieldTimer - dt);
      if (this.shieldTimer === 0) this.shield = 0;
    }
    if (this.dead) return;
    this.mana = clamp(this.mana + this.stats.mpRegen * dt, 0, this.stats.maxMana);
    if (!inCombat) {
      this.hp = clamp(this.hp + this.stats.hpRegen * dt, 0, this.stats.maxHp);
    }
  }

  grantShield(amount: number, duration = 7): void {
    this.shield = Math.max(this.shield, Math.round(amount));
    this.shield = Math.min(this.shield, this.stats.maxHp * 0.4);
    this.shieldTimer = Math.max(this.shieldTimer, duration);
  }

  /** #83: a little shield on top of what is there, up to `cap`; more from elsewhere is left alone. */
  addShield(amount: number, cap: number, duration: number): number {
    const before = this.shield;
    this.shield = Math.max(before, Math.min(cap, before + amount));
    this.shieldTimer = Math.max(this.shieldTimer, duration);
    return this.shield - before;
  }

  respawn(): void {
    this.dead = false;
    this.hp = this.stats.maxHp;
    this.mana = this.stats.maxMana;
    this.shield = 0;
    this.shieldTimer = 0;
    this.invuln = 1.6;
    for (const spell of Object.keys(this.cooldowns) as SpellId[]) this.cooldowns[spell] = 0;
    this.repeats.clear();
    this.spent.clear();
    this.rows.clear();
  }

  private restore(raw: SaveData): void {
    const save = raw.version < SAVE_VERSION ? (migrateSave(raw) ?? raw) : raw;
    this.heroId = isHeroId(save.heroId) ? save.heroId : 'seraphine';
    this.sandbox = Boolean(save.sandbox);
    this.level = clamp(Math.floor(isFiniteNumber(save.level) ? save.level : 1), 1, 15);
    this.xp = Math.max(0, isFiniteNumber(save.xp) ? save.xp : 0);
    this.skillPoints = Math.max(0, isFiniteNumber(save.skillPoints) ? save.skillPoints : 0);
    this.autoEquip = save.autoEquip !== false;
    this.loadout = sanitizeLoadout(save.loadout);
    this.ultimate = sanitizeUltimate(save.ultimate);
    this.itemsFound = Math.max(0, isFiniteNumber(save.itemsFound) ? save.itemsFound : 0);
    this.playTime = Math.max(0, isFiniteNumber(save.playTime) ? save.playTime : 0);
    this.muted = Boolean(save.muted);
    this.companions = sanitizeCompanions(save.companions);
    this.purse = sanitizePurse(save.purse);
    this.dyes = sanitizeDyes(save.dyes, this.heroId);
    this.attire = attireFor(this.heroId, save.attire);
    this.setOwn(sanitizeOwn(save.own));
    this.hour = isFiniteNumber(save.hour) ? wrapHour(save.hour) : FIRST_HOUR;
    this.dragonMet = save.dragonMet === true;
    this.capitalSeen = save.capitalSeen === true;
    this.king = readMemory(save.king, save.kingTalks);
    this.friends = readFriends(save.friends);
    this.harness = readHarness(save.harness);
    this.namedBlade = typeof save.namedBlade === 'boolean' ? save.namedBlade : null;

    if (save.shrinesLit && typeof save.shrinesLit === 'object') {
      this.litShrines = {
        verdant: Boolean(save.shrinesLit.verdant),
        tide: Boolean(save.shrinesLit.tide),
        sun: Boolean(save.shrinesLit.sun),
      };
    }
    this.bossDefeated = Boolean(save.bossDefeated);

    const validSkills = new Set(SKILL_NODES.map((node) => node.id));
    if (Array.isArray(save.skills)) {
      for (const raw of save.skills) {
        if (validSkills.has(raw as SkillId)) this.skills.add(raw as SkillId);
      }
    }
    if (this.sandbox) {
      this.skills = new Set(SKILL_NODES.map((node) => node.id));
    } else {
      this.addStartingSkills();
    }

    const fallback = starterEquipment(isClassId(save.classId) ? save.classId : 'mage');
    const loadedEquipped = save.equipped ?? ({} as Partial<Record<ItemSlot, Item | null>>);
    for (const slot of ITEM_SLOTS) {
      const candidate = sanitizeItem(loadedEquipped[slot]);
      // #80: an empty weapon or off-hand slot is a choice (runehands).
      const emptyOk = (slot === 'weapon' || slot === 'offhand') && loadedEquipped[slot] === null;
      this.equipped[slot] = candidate ?? (emptyOk ? null : fallback[slot]);
    }
    for (const [family, xp] of Object.entries(save.mastery ?? {})) {
      if (isWeaponFamily(family) && isFiniteNumber(xp)) this.mastery[family] = Math.max(0, xp);
    }
    for (const [family, arts] of Object.entries(save.familyLoadouts ?? {})) {
      // What a second weapon knew stays on the bar; `loadoutFor` sorts it out when the weapon is taken up.
      if (isWeaponFamily(family)) this.familyLoadouts[family] = carryLoadout(arts);
    }
    this.builds = [sanitizeBuild(save.builds?.[0]), sanitizeBuild(save.builds?.[1])];
    this.activeBuild = save.activeBuild === 1 ? 1 : 0;

    // v8 (#58) `bag`; older saves only had the gear `inventory` (migrateSave converts it too).
    this.bag = sanitizeBag(Array.isArray(save.bag) ? save.bag : bagFromLegacy(save.inventory), BAG_CAPACITY + 2);

    // #83: only now is the weapon known that this bar belongs to.
    this.secondChoice = this.savedSecond(save.second);
    this.takeBar(save.loadout);
    this.recompute(true);
    if (!pairAllows(this.ultimate, this.family, this.second)) this.ultimate = defaultUltimate(this.family);
    this.hp = this.stats.maxHp;
    this.mana = this.stats.maxMana;
  }

  toSave(): SaveData {
    return {
      version: SAVE_VERSION,
      classId: this.classId,
      heroId: this.heroId,
      own: this.own,
      sandbox: this.sandbox,
      level: this.level,
      xp: this.xp,
      skillPoints: this.skillPoints,
      skills: Array.from(this.skills),
      bag: serializeBag(this.bag),
      equipped: Object.fromEntries(
        ITEM_SLOTS.map((slot) => [slot, this.equipped[slot] ? { ...this.equipped[slot] } : null]),
      ) as Record<ItemSlot, Item | null>,
      mastery: { ...this.mastery },
      familyLoadouts: { ...this.familyLoadouts },
      builds: structuredClone(this.builds),
      activeBuild: this.activeBuild,
      second: this.secondChoice,
      autoEquip: this.autoEquip,
      shrinesLit: { ...this.litShrines },
      bossDefeated: this.bossDefeated,
      itemsFound: this.itemsFound,
      playTime: Math.floor(this.playTime),
      companions: this.companions.map((c) => ({ ...c })),
      purse: { ...this.purse, gone: [...this.purse.gone] },
      attire: this.attire,
      dyes: { ...this.dyes },
      hour: Math.round(this.hour * 100) / 100,
      dragonMet: this.dragonMet,
      capitalSeen: this.capitalSeen,
      king: structuredClone(this.king),
      friends: structuredClone(this.friends),
      harness: { ...this.harness, owned: [...this.harness.owned] },
      ...(this.namedBlade !== null && { namedBlade: this.namedBlade }),
      muted: this.muted,
      loadout: [...this.loadout],
      ultimate: this.ultimate,
      savedAt: Date.now(),
    };
  }

  writeSave(world?: SaveData['world']): void {
    try {
      const data = this.toSave();
      if (world) data.world = world;
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
    } catch {
      /* Storage can be unavailable in private mode; the pilgrimage continues regardless. */
    }
  }

  static hasSave(): boolean {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw) as SaveData;
      return LOADABLE_VERSIONS.includes(parsed.version);
    } catch {
      return false;
    }
  }

  static load(): SaveData | null {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as SaveData;
      return migrateSave(parsed);
    } catch {
      return null;
    }
  }

  static clearSave(): void {
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch {
      /* noop */
    }
  }

  static makeStarterSave(): SaveData {
    const pilgrim = new Pilgrim();
    return pilgrim.toSave();
  }
}

export { RARITY_META, createItem, itemScore };

function sanitizeBuild(raw: SavedBuild | null | undefined): SavedBuild | null {
  if (!raw || typeof raw !== 'object' || !raw.items) return null;
  const items = emptyItems();
  for (const slot of ITEM_SLOTS) items[slot] = typeof raw.items[slot] === 'string' ? raw.items[slot] : null;
  return { items, loadout: carryLoadout(raw.loadout), second: isWeaponFamily(raw.second) ? raw.second : null };
}

/** The same relic as a weapon of `family`: rarity, level and stats are kept. */
function retarget(item: Item, family: WeaponFamily): Item {
  const name = family === 'staff' ? item.name : `${item.name.replace(/ (Crook|Stave|Staff|Rod|Branch|Scepter|Spire)$/, '')} ${FAMILY[family].name}`;
  const { mastery: _none, ...rest } = item;
  void _none;
  return { ...rest, name, family, hands: FAMILY[family].hands };
}

/**
 * v9 → v10 (#80): the class becomes an outfit, the staff a weapon of the
 * matching family, and the raiment takes the schools of every art that was
 * kindled and slotted. Arts the outfit's weapon cannot use get a spare weapon
 * in the bag and, for spells, a second build holding them.
 */
function migrateToBuilds(save: SaveData, loadout: LoadoutSlot[], ultimate: UltimateId): Partial<SaveData> {
  const classId = isClassId(save.classId) ? save.classId : 'mage';
  const outfit = starterEquipment(classId);
  const family = outfit.weapon!.family!;
  const kindled = new Set<SkillId>([...(save.skills ?? []), ...HERO_CLASSES[classId].startingSkills]);
  const arts = [...loadout, ultimate].filter((art): art is Exclude<typeof art, null> => {
    if (!art) return false;
    const skill = SPELLS[art].requiresSkill;
    return !skill || kindled.has(skill);
  });
  const schools = new Set<School>(outfit.robe!.schools);
  for (const art of arts) {
    const need = ART_REQUIREMENT[art];
    if (need.kind === 'spell') schools.add(need.school);
  }
  const attune = (item: Item): Item =>
    item.slot === 'robe' ? { ...item, weight: outfit.robe!.weight, schools: attunementOf([{ schools: [...schools] }]) } : item;

  const equipped: Record<ItemSlot, Item | null> = { weapon: null, offhand: outfit.offhand, robe: null, circlet: null, charm: null };
  const worn = (save.equipped ?? {}) as Record<string, unknown>;
  for (const slot of ['weapon', 'robe', 'circlet', 'charm'] as const) {
    const item = sanitizeItem(worn[slot] ?? (slot === 'weapon' ? worn.staff : null)) ?? outfit[slot]!;
    equipped[slot] = slot === 'weapon' ? retarget(item, family) : attune(item);
  }
  const bag: SavedBagEntry[] = serializeBag(sanitizeBag(Array.isArray(save.bag) ? save.bag : bagFromLegacy(save.inventory), BAG_CAPACITY + 2)).map(
    (entry) => (entry.kind !== 'gear' ? entry : { kind: 'gear', item: entry.item.slot === 'weapon' ? retarget(entry.item, family) : attune(entry.item) }),
  );

  const builds: [SavedBuild | null, SavedBuild | null] = [null, null];
  const spare = (wanted: WeaponFamily): Item => {
    const item: Item = {
      id: `spare-${wanted}`,
      name: `Pilgrim’s Spare ${FAMILY[wanted].name}`,
      slot: 'weapon',
      rarity: 'common',
      level: 1,
      power: equipped.weapon!.power,
      hp: 0,
      mana: 0,
      crit: equipped.weapon!.crit,
      haste: 0,
      move: 0,
      flavor: 'Packed for the arts your weapon cannot speak.',
      family: wanted,
      hands: FAMILY[wanted].hands,
    };
    bag.push({ kind: 'gear', item });
    return item;
  };
  const lost = (kind: 'blade' | 'spell'): boolean => arts.some((art) => ART_REQUIREMENT[art].kind === kind);
  if (!FAMILY[family].blade && lost('blade')) spare('longsword');
  if (!FAMILY[family].casting && lost('spell')) {
    const items = emptyItems();
    for (const slot of ITEM_SLOTS) items[slot] = equipped[slot]?.id ?? null;
    items.weapon = spare('wand').id;
    items.offhand = null;
    builds[1] = { items, loadout };
  } else if (!FAMILY[family].blade && lost('blade')) {
    const items = emptyItems();
    for (const slot of ITEM_SLOTS) items[slot] = equipped[slot]?.id ?? null;
    items.weapon = 'spare-longsword';
    builds[1] = { items, loadout };
  }
  // #85: a bow casts nothing, so the weapon packed for its arts remembers their keys.
  const familyLoadouts: Partial<Record<WeaponFamily, LoadoutSlot[]>> = {};
  if (family === 'bow') {
    for (const entry of bag) if (entry.kind === 'gear' && entry.item.id.startsWith('spare-')) familyLoadouts[entry.item.family!] = [...loadout];
  }
  return { classId, equipped, bag, mastery: {}, familyLoadouts, builds, activeBuild: 0 };
}

/** v15 → v16: Mirror Legion left the game. Its key holds Convergence now, and its star gives back what it cost. */
function withoutLegion(save: SaveData): SaveData {
  const bar = <T>(raw: T): T => (Array.isArray(raw) ? (raw.map((art) => (art === 'legion' ? 'zolring' : art)) as T) : raw);
  const next = { ...save, loadout: bar(save.loadout) };
  if (save.familyLoadouts) next.familyLoadouts = Object.fromEntries(Object.entries(save.familyLoadouts).map(([family, arts]) => [family, bar(arts)]));
  if (Array.isArray(save.builds)) next.builds = save.builds.map((b) => (b ? { ...b, loadout: bar(b.loadout) } : b)) as SaveData['builds'];
  if (Array.isArray(save.skills) && (save.skills as string[]).includes('legion')) {
    next.skills = save.skills.filter((id) => (id as string) !== 'legion');
    if (!save.sandbox) next.skillPoints = (isFiniteNumber(save.skillPoints) ? save.skillPoints : 0) + 3;
  }
  return next;
}

/** Bring an older save up to the current version (null if unknown). */
export function migrateSave(save: SaveData): SaveData | null {
  if (!save || typeof save !== 'object' || !LOADABLE_VERSIONS.includes(save.version)) return null;
  if (save.version < 16) save = withoutLegion(save);
  const loadout = carryLoadout(save.loadout);
  const ultimate = sanitizeUltimate(save.ultimate);
  // v7 → v8 (#58): the gear-only satchel becomes the backpack, in the same order.
  // v9 → v10 (#80): classes become outfits.
  const builds: Partial<SaveData> =
    save.version < 10 ? migrateToBuilds(save, loadout, ultimate) : { bag: Array.isArray(save.bag) ? save.bag : bagFromLegacy(save.inventory) };
  const common = { ...builds, version: SAVE_VERSION, loadout, ultimate };
  const { inventory: _legacy, ...rest } = save;
  // v14 → v15 (#155): the new Seraphine starts in the plum she was drawn in, whatever she holds.
  if (save.version < 15 && save.heroId !== 'elian' && rest.dyes?.traveller === 'weapon') rest.dyes = { ...rest.dyes, traveller: 'mage' };
  // v16 → v17 (#205): and the new Elian in his navy.
  if (save.version < 17 && save.heroId === 'elian' && rest.dyes?.traveller === 'weapon') rest.dyes = { ...rest.dyes, traveller: 'mage' };
  // v20 → v21 (#265): the white dragon lives in the castle; whoever met it has walked through the capital.
  if (save.version < 21) rest.capitalSeen = rest.dragonMet === true;
  // v22 → v23 (#281): he remembers more than how often one came.
  if (save.version < 23) rest.king = readMemory(undefined, rest.kingTalks);
  // v23 → v24 (#285): others remember, too.
  if (save.version < 24) rest.friends = {};
  // v24 → v25 (#295): nobody had a suit of armour.
  if (save.version < 25) rest.harness = noHarness();
  delete rest.kingTalks;
  void _legacy;
  if (save.version === 1) {
    // v1 → v2: the world had no persistent edits yet.
    return { ...rest, ...common, world: { version: 1, edits: [], ruins: [], voxel: [], felled: [] } };
  }
  const world = save.world;
  if (!world || world.version !== 1 || !Array.isArray(world.edits)) return { ...rest, ...common, world: { version: 1, edits: [], ruins: [], voxel: [], felled: [] } };
  // v2 → v3: no ruins recorded yet; v3 → v4: no voxel edits; v4 → v5: nothing felled (#20).
  const ruins = Array.isArray(world.ruins) ? world.ruins.filter((id): id is string => typeof id === 'string') : [];
  const voxel = Array.isArray(world.voxel) ? world.voxel.filter((op): op is number[] => Array.isArray(op) && op.every((v) => typeof v === 'number')) : [];
  const felled = Array.isArray(world.felled) ? world.felled.filter((id) => Number.isFinite(id)) : [];
  // v18 → v19 (#236): no purse yet; `restore` puts the first pence in it.
  // v17 → v18 (#155): no hero of one's own yet; Seraphine and Elian stay who they are.
  // v12 → v13 (#148): no companions yet.
  // v11 → v12 (#149): no attire yet; everyone starts in their traveller's clothes.
  // v10 → v11 (#138): no hour yet; `restore` starts it in the morning.
  // v5 → v6 (#25): no loadout yet → today's bindings exactly. v6 → v7 (#26): the default Ultimate.
  return { ...rest, ...common, world: { ...world, ruins, voxel, felled } };
}
