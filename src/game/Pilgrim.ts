import {
  ITEM_SLOTS,
  RARITY_META,
  createItem,
  itemScore,
  SPELLS,
  starterEquipment,
} from './content';
import { canUnlockSkill, SKILL_NODES, skillById } from './skills';
import { HERO_CLASSES, isClassId } from './classes';
import { HEROES, isHeroId } from './heroes';
import type {
  ClassId,
  DerivedStats,
  HeroId,
  Item,
  ItemSlot,
  SaveData,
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
import { DEFAULT_LOADOUT, DEFAULT_ULTIMATE, assignArt, isLoadoutArt, isUltimate, sanitizeLoadout, sanitizeUltimate, type LoadoutArt, type UltimateId } from './loadout';

const SAVE_KEY = 'aurelith.save.v1';
/** Base ground speed before class and gear; gait speeds scale by stats.moveSpeed / this. */
export const BASE_MOVE_SPEED = 6.35;
/**
 * v2 (#18) adds `world` (terrain edits); v3 (#22) `world.ruins`; v4 (#23) `world.voxel`;
 * v5 (#20) `world.felled`; v6 (#25) `loadout`; v7 (#26) `ultimate`; v8 (#58) `bag`
 * (the backpack replaces the gear-only `inventory`); v9 (#57) the loadout is 7 skills +
 * 3 buffs (a six-art loadout migrates, `sanitizeLoadout`). Older saves migrate.
 */
export const SAVE_VERSION = 9;
const LOADABLE_VERSIONS: readonly number[] = [1, 2, 3, 4, 5, 6, 7, 8, 9];
export { BAG_CAPACITY };

export interface AddItemResult {
  action: 'equipped' | 'stored' | 'full';
  replaced?: Item;
  /** An auto-equip swap whose old relic found no room in the bag. */
  overflow?: Item;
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

function equippedFallback(): Record<ItemSlot, Item | null> {
  return starterEquipment();
}

export class Pilgrim {
  classId: ClassId = 'mage';
  heroId: HeroId = 'seraphine';
  sandbox = false;
  level = 1;
  xp = 0;
  skillPoints = 1;
  skills = new Set<SkillId>();
  /** The backpack (#58), in grid order: the one list the panel and the loot read. */
  bag: BagEntry[] = [];
  equipped: Record<ItemSlot, Item | null> = equippedFallback();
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
  muted = false;

  cooldowns: Record<SpellId, number> = {
    bolt: 0,
    starfall: 0,
    nova: 0,
    beam: 0,
    mend: 0,
    step: 0,
    zoltraak: 0,
    purple: 0,
    rasengan: 0,
    breath: 0,
    cleave: 0,
    thunder: 0,
    ward: 0,
    moonfang: 0,
    hundredfold: 0,
    corona: 0,
    cannon: 0,
    dawnbringer: 0,
    chains: 0,
    legion: 0,
    gravity: 0,
    sanctum: 0,
    requiem: 0,
    bastion: 0,
  };

  /** #25: the six art slots (keys 5–0). */
  loadout: LoadoutArt[] = [...DEFAULT_LOADOUT];
  /** #26: the equipped Ultimate (X). */
  ultimate: UltimateId = DEFAULT_ULTIMATE;

  stats: DerivedStats = this.computeStats(equippedFallback());

  constructor(
    save?: SaveData | null,
    classId: ClassId = 'mage',
    heroId: HeroId = 'seraphine',
    sandbox = false,
  ) {
    if (save) {
      this.restore(save);
    } else {
      this.classId = isClassId(classId) ? classId : 'mage';
      this.heroId = isHeroId(heroId) ? heroId : 'seraphine';
      if (sandbox) {
        this.enterSandbox();
      } else {
        this.addStartingSkills();
        this.recompute(true);
        this.hp = this.stats.maxHp;
        this.mana = this.stats.maxMana;
      }
    }
  }

  get heroClass() {
    return HERO_CLASSES[this.classId];
  }

  get hero() {
    return HEROES[this.heroId];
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
    this.equipped = equippedFallback();
    for (const slot of ITEM_SLOTS) {
      this.equipped[slot] = createItem({ slot, minRarity: 'legendary', level: 15 });
    }
    this.bag = [];
    for (const slot of ITEM_SLOTS) addGear(this.bag, createItem({ slot, minRarity: 'legendary', level: 15 }));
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

  setClass(classId: ClassId): void {
    if (!isClassId(classId)) return;
    this.classId = classId;
    this.recompute(true);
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

  abilityUnlocked(spell: SpellId): boolean {
    const skill = SPELLS[spell]?.requiresSkill;
    return !skill || this.skills.has(skill);
  }

  /** #25: put an art in an art slot (swaps if it is already slotted). */
  setLoadoutSlot(slot: number, art: SpellId): boolean {
    if (!isLoadoutArt(art)) return false;
    this.loadout = assignArt(this.loadout, slot, art);
    return true;
  }

  /** #26: equip an Ultimate. */
  setUltimate(id: SpellId): boolean {
    if (!isUltimate(id)) return false;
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
    const cls = HERO_CLASSES[this.classId];
    const solarMultiplier = 1 + (has('ember') ? 0.15 : 0) + (has('zenith') ? 0.12 : 0);
    const basePower = 12 + (this.level - 1) * 3.5;
    const spellPower = (basePower + gear.power) * solarMultiplier * cls.spellMul;
    const attackPower = (basePower + gear.power) * cls.attackMul;
    const maxHp = Math.round((130 + (this.level - 1) * 24 + gear.hp) * cls.hpMul);
    const maxMana = Math.round(
      (100 + (this.level - 1) * 10 + gear.mana + (has('well') ? 30 : 0)) * cls.manaMul,
    );
    const critChance = clamp(
      0.055 + gear.crit / 100 + (has('crit') ? 0.08 : 0) + cls.critAdd,
      0,
      0.7,
    );
    const critMultiplier = 1.75 + (has('sunbrand') ? 0.35 : 0);
    const cooldownReduction = clamp(gear.haste / 100 * 0.35 + (has('zenith') ? 0.12 : 0), 0, 0.42);
    const mpRegen = (2.6 + this.level * 0.35 + (has('well') ? 2 : 0)) * (0.75 + cls.manaMul * 0.25);
    const hpRegen = maxHp * 0.035;
    const moveSpeed = BASE_MOVE_SPEED * (1 + gear.move / 100) * cls.moveMul;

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
      critChance,
      critMultiplier,
      cooldownReduction,
      damageReduction: cls.damageReduction,
      hpRegen,
      mpRegen,
      moveSpeed,
      novaScale: has('frost') ? 1.3 : 1,
    };
  }

  recompute(initial = false): void {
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

  addItem(item: Item): AddItemResult {
    const current = this.equipped[item.slot];
    const upgrades = !current || itemScore(item) > itemScore(current);
    if (this.autoEquip && upgrades) {
      this.equipped[item.slot] = item;
      let replaced: Item | undefined;
      let overflow: Item | undefined;
      if (current) {
        replaced = current;
        if (!addGear(this.bag, current)) overflow = current;
      }
      this.itemsFound += 1;
      this.recompute();
      return { action: 'equipped', replaced, overflow };
    }

    if (!addGear(this.bag, item)) return { action: 'full' };
    this.itemsFound += 1;
    return { action: 'stored' };
  }

  /** Put a consumable in the bag; returns how many did not fit. */
  addConsumable(id: ConsumableId, count = 1): number {
    return addStack(this.bag, id, count).overflow;
  }

  /**
   * Equip a relic from the bag (#58). The relic it replaces takes the freed
   * slot, so a swap never needs room. Null if `uid` is not a relic.
   */
  equipFromBag(uid: string): { item: Item; replaced: Item | null } | null {
    const index = this.bag.findIndex((entry) => entry.uid === uid);
    const entry = this.bag[index];
    if (!entry || entry.kind !== 'gear') return null;
    const item = entry.item;
    const current = this.equipped[item.slot];
    if (current) this.bag[index] = { uid: current.id, kind: 'gear', item: current };
    else this.bag.splice(index, 1);
    this.equipped[item.slot] = item;
    this.recompute();
    return { item, replaced: current };
  }

  /** Drink one of a consumable stack: restores a share of HP and Focus. */
  useFromBag(uid: string): { id: ConsumableId; hp: number; focus: number } | null {
    const entry = findEntry(this.bag, uid);
    if (!entry || entry.kind !== 'consumable' || this.dead) return null;
    const meta = CONSUMABLES[entry.id];
    const hp = Math.min(this.stats.maxHp - this.hp, Math.round(this.stats.maxHp * meta.heal));
    const focus = Math.min(this.stats.maxMana - this.mana, Math.round(this.stats.maxMana * meta.focus));
    if (hp <= 0 && focus <= 0) return null;
    takeOne(this.bag, uid);
    this.hp += hp;
    this.mana += focus;
    return { id: entry.id, hp, focus };
  }

  discard(uid: string): BagEntry | null {
    return removeEntry(this.bag, uid);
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

  takeDamage(amount: number): DamageResult {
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
    this.invuln = 0.55;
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
    const seconds = baseSeconds * (1 - reduction);
    this.cooldowns[spell] = seconds;
    return seconds;
  }

  cooldownRatio(spell: SpellId, baseSeconds: number): number {
    if (baseSeconds <= 0) return 0;
    return clamp(this.cooldowns[spell] / baseSeconds, 0, 1);
  }

  tick(dt: number, inCombat: boolean): void {
    for (const spell of Object.keys(this.cooldowns) as SpellId[]) {
      this.cooldowns[spell] = Math.max(0, this.cooldowns[spell] - dt);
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

  respawn(): void {
    this.dead = false;
    this.hp = this.stats.maxHp;
    this.mana = this.stats.maxMana;
    this.shield = 0;
    this.shieldTimer = 0;
    this.invuln = 1.6;
    for (const spell of Object.keys(this.cooldowns) as SpellId[]) this.cooldowns[spell] = 0;
  }

  private restore(save: SaveData): void {
    this.classId = isClassId(save.classId) ? save.classId : 'mage';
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

    const fallback = starterEquipment();
    const loadedEquipped = save.equipped ?? ({} as Partial<Record<ItemSlot, Item | null>>);
    for (const slot of ITEM_SLOTS) {
      const candidate = sanitizeItem(loadedEquipped[slot]);
      this.equipped[slot] = candidate ?? fallback[slot];
    }

    // v8 (#58) `bag`; older saves only had the gear `inventory` (migrateSave converts it too).
    this.bag = sanitizeBag(Array.isArray(save.bag) ? save.bag : bagFromLegacy(save.inventory));

    this.recompute(true);
    this.hp = this.stats.maxHp;
    this.mana = this.stats.maxMana;
  }

  toSave(): SaveData {
    return {
      version: SAVE_VERSION,
      classId: this.classId,
      heroId: this.heroId,
      sandbox: this.sandbox,
      level: this.level,
      xp: this.xp,
      skillPoints: this.skillPoints,
      skills: Array.from(this.skills),
      bag: serializeBag(this.bag),
      equipped: {
        staff: this.equipped.staff ? { ...this.equipped.staff } : null,
        robe: this.equipped.robe ? { ...this.equipped.robe } : null,
        circlet: this.equipped.circlet ? { ...this.equipped.circlet } : null,
        charm: this.equipped.charm ? { ...this.equipped.charm } : null,
      },
      autoEquip: this.autoEquip,
      shrinesLit: { ...this.litShrines },
      bossDefeated: this.bossDefeated,
      itemsFound: this.itemsFound,
      playTime: Math.floor(this.playTime),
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

/** Bring an older save up to the current version (null if unknown). */
export function migrateSave(save: SaveData): SaveData | null {
  if (!save || typeof save !== 'object' || !LOADABLE_VERSIONS.includes(save.version)) return null;
  // v7 → v8 (#58): the gear-only satchel becomes the backpack, in the same order.
  const bag = Array.isArray(save.bag) ? save.bag : bagFromLegacy(save.inventory);
  const common = { version: SAVE_VERSION, bag, loadout: sanitizeLoadout(save.loadout), ultimate: sanitizeUltimate(save.ultimate) };
  const { inventory: _legacy, ...rest } = save;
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
  // v5 → v6 (#25): no loadout yet → today's bindings exactly. v6 → v7 (#26): the default Ultimate.
  return { ...rest, ...common, world: { ...world, ruins, voxel, felled } };
}
