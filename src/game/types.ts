import type { Harness } from './suits';
import type { KingMemory } from '../world/kingdom/kingMemory';
import type { Friends } from './friends';
import type { OwnHero } from './looks';
import type { Companion } from './companions';
import type { ConsumableId } from './inventory';
import type { ArmourWeight, School, WeaponFamily } from './builds';

export type ShrineId = 'verdant' | 'tide' | 'sun';

export type ClassId = 'mage' | 'warrior' | 'ranger';

export type HeroId = 'seraphine' | 'elian';

export type ItemSlot = 'weapon' | 'offhand' | 'robe' | 'circlet' | 'charm';

export type Rarity = 'common' | 'rare' | 'epic' | 'legendary';

/** #107: the water forms, each a skill of its own (the hit bus knows them as `tidal0`…`tidal10`). */
export type TideForm = `tide${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11}`;

export type SpellId =
  | TideForm
  | 'bolt'
  | 'starfall'
  | 'nova'
  | 'beam'
  | 'mend'
  | 'step'
  | 'zoltraak'
  | 'purple'
  | 'rasengan'
  | 'breath'
  | 'cleave'
  | 'thunder'
  | 'moonfang'
  | 'hundredfold'
  | 'corona'
  | 'cannon'
  | 'dawnbringer'
  | 'chains'
  | 'gravity'
  | 'sanctum'
  | 'requiem'
  | 'bastion'
  // #83: blade skills.
  | 'flashcut'
  | 'stillwater'
  | 'petal'
  | 'reed'
  | 'shieldrush'
  | 'oath'
  | 'sunder'
  | 'rally'
  // #97: guard skills.
  | 'parry'
  | 'mirror'
  | 'tower'
  // #101: the Stone set.
  | 'upheaval'
  | 'boulder'
  | 'faultline'
  | 'stonebreaker'
  // #101: Storm, Gale and Solar magic.
  | 'chainbolt'
  | 'stormcloud'
  | 'cyclone'
  | 'updraft'
  | 'wildfire'
  // #83, #101: the spear's.
  | 'undertow'
  | 'icicle'
  | 'skybolt'
  | 'heron'
  | 'windshear'
  | 'emberbrand'
  | 'thunderstep'
  | 'crescendo'
  | 'sunfall'
  | 'eclipsecut'
  | 'noon'
  | 'winteredge'
  // #104: defences.
  | 'lattice'
  | 'cloister'
  | 'veil'
  | 'rime'
  | 'galewheel'
  // #101: Tide.
  | 'riptide'
  | 'waterprison'
  | 'rainfall'
  // #101: Frost.
  | 'icespears'
  | 'frostbreak'
  | 'glacier'
  // #110: the greataxe's fire.
  | 'sunrend'
  | 'cinderquake'
  | 'dayarc'
  | 'unbowed'
  | 'risingsun'
  // #111: katana and spear.
  | 'galedraw'
  | 'skyclap'
  | 'stormlance'
  // #112: Zoltraak's kin.
  | 'zoltrain'
  | 'zolrain'
  | 'zolring'
  | 'zolgrand'
  // #113: the second pass.
  | 'silence'
  | 'stormpoints'
  | 'swallow'
  | 'wake'
  | 'hallow'
  | 'verdict'
  | 'elsewhere'
  | 'lodestone'
  | 'recoil'
  // #218: the bow.
  | 'longshot'
  | 'fivefold'
  | 'arrowfall'
  | 'partingshot'
  | 'homeward'
  | 'tailwind'
  | 'horizon'
  // #216.
  | 'skyward'
  | 'ebb'
  // #221: the shield's own, and the guards of spear and bow.
  | 'sunwheel'
  | 'toll'
  | 'breakwater'
  | 'featherstep';

export type PointerSpell = Exclude<SpellId, 'bolt'>;

export type PanelName = 'gear' | 'skills' | 'journal' | 'shop';

export type SkillId =
  | 'ember'
  | 'well'
  | 'crit'
  | 'lance'
  | 'frost'
  | 'mend'
  | 'sunbrand'
  | 'zenith'
  | 'zoltraak'
  | 'purple'
  | 'rasengan'
  | 'breath'
  | 'cleave'
  | 'thunder'
  | 'moonfang'
  | 'hundredfold'
  | 'corona'
  | 'cannon'
  | 'dawnbringer'
  | 'chains'
  | 'gravity'
  | 'sanctum'
  | 'requiem'
  | 'bastion'
  | 'upheaval'
  | 'boulder'
  | 'chainbolt'
  | 'stormcloud'
  | 'cyclone'
  | 'updraft'
  | 'wildfire'
  | 'lattice'
  | 'cloister'
  | 'veil'
  | 'riptide'
  | 'waterprison'
  | 'rainfall'
  | 'icespears'
  | 'glacier';

export interface Item {
  id: string;
  name: string;
  slot: ItemSlot;
  rarity: Rarity;
  level: number;
  power: number;
  hp: number;
  mana: number;
  crit: number;
  haste: number;
  move: number;
  flavor: string;
  /** #80, weapons: which family, how many hands, and the mastery it asks for. */
  family?: WeaponFamily;
  hands?: 1 | 2;
  mastery?: number;
  /** #80: elements this piece attunes to (raiment, wands, foci). */
  schools?: School[];
  /** #80: raiment and shields. */
  weight?: ArmourWeight;
  /** #290: whoever wears it flies without the Halo Stones. */
  flies?: true;
}

/** #80: one of the two saved builds: worn item ids and the arts on the keys. */
export interface SavedBuild {
  items: Record<ItemSlot, string | null>;
  loadout: (SpellId | null)[];
  /** #160: the second weapon (save v14). */
  second?: WeaponFamily | null;
}

export interface ItemStats {
  power: number;
  hp: number;
  mana: number;
  crit: number;
  haste: number;
  move: number;
}

export interface DerivedStats extends ItemStats {
  maxHp: number;
  maxMana: number;
  spellPower: number;
  attackPower: number;
  /** One basic blow against a body (`basicBlow`). */
  basicBlow: number;
  critChance: number;
  critMultiplier: number;
  cooldownReduction: number;
  damageReduction: number;
  hpRegen: number;
  mpRegen: number;
  moveSpeed: number;
  novaScale: number;
}

/** A backpack slot as saved (#58): one relic, or a stack of a consumable. */
export type SavedBagEntry = { kind: 'gear'; item: Item } | { kind: 'consumable'; id: ConsumableId; count: number };

/** #149: what the hero wears; looks only. */
export type Attire = 'traveller' | 'seaside' | 'field' | 'town' | 'ritual';

export interface SaveData {
  /** #149 (save v12). */
  attire?: Attire;
  /** The colours of each set of clothes (`attire.ts`). */
  dyes?: Partial<Record<Attire, string>>;
  /** #155 (save v18): a hero the player made; `heroId` then only says which body. */
  own?: OwnHero | null;
  version: number;
  classId?: ClassId;
  heroId?: HeroId;
  sandbox?: boolean;
  level: number;
  xp: number;
  skillPoints: number;
  skills: SkillId[];
  /** v1–v7: the gear-only satchel (≤ 12 relics); migrated into `bag`. */
  inventory?: Item[];
  /** #58 (save v8): the backpack, in grid order. */
  bag?: SavedBagEntry[];
  equipped: Record<ItemSlot, Item | null>;
  autoEquip: boolean;
  shrinesLit: Record<ShrineId, boolean>;
  bossDefeated: boolean;
  itemsFound: number;
  playTime: number;
  /** #148 (save v13): tamed animals. */
  companions?: Companion[];
  /** #236 (save v19): money, and what is gone from the market's shelves this time round. */
  purse?: SavedPurse;
  /** #138 (save v11): the time of day, 0–24. */
  hour?: number;
  /** #265 (save v20): the player has met the white dragon in its hall. */
  dragonMet?: boolean;
  /** #265 (save v21): the player has been inside Caldrath's walls; the map takes them there now. */
  capitalSeen?: boolean;
  /** #281 (save v23): what King Darius remembers of the player; v22 only counted the talks (`kingTalks`). */
  king?: KingMemory;
  kingTalks?: number;
  /** #285 (save v24): what everybody else remembers of the player, by person. */
  friends?: Friends;
  /** #285 (save v24): the sword the smith made for them, a look only; absent: not given, true: worn, false: put away. */
  namedBlade?: boolean;
  /** #295 (save v25): suits of armour: owned, worn, with or without helmet, seen or under the clothes. */
  harness?: Harness;
  muted: boolean;
  savedAt: number;
  /** Terrain v2 (#18): replayable ground edits since the journey began. */
  world?: SavedWorld;
  /** #25 (save v6): the six art slots (keys 5–0), by art id. */
  loadout?: (SpellId | null)[];
  /** #26: the equipped Ultimate (save v7). */
  ultimate?: SpellId;
  /** #80 (save v10): mastery XP per family, the last loadout per family, the two builds. */
  mastery?: Partial<Record<WeaponFamily, number>>;
  familyLoadouts?: Partial<Record<WeaponFamily, (SpellId | null)[]>>;
  builds?: [SavedBuild | null, SavedBuild | null];
  activeBuild?: 0 | 1;
  /** #160 (save v14): the second weapon, by family; it stays in the backpack. */
  second?: WeaponFamily | null;
}

export interface SavedPurse {
  pence: number;
  turn: number;
  gone: string[];
}

export interface SavedWorld {
  version: 1;
  edits: SavedTerrainEdit[];
  /** #22 (save v3): props left in ruins (by id); they reload as settled rubble. */
  ruins?: string[];
  /** #23 (save v4): the voxel formations' edit log (`VoxelOp`s), replayed on load. */
  voxel?: number[][];
  /** #20 (save v5): scattered trees, rocks and bushes broken (placement ids); trees reload as stumps. */
  felled?: number[];
}

/** Mirrors `TerrainEdit` (world/Terrain.ts) without importing the renderer. */
export type SavedTerrainEdit =
  | { kind: 'crater'; x: number; z: number; radius: number; depth: number; seed: number; spare?: [number, number, number, number] }
  | { kind: 'cut'; points: Array<{ x: number; z: number }>; width: number; depth: number; seed: number; spare?: [number, number, number, number]; upTo?: number };
