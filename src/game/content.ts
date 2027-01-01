import { SHIELD } from '../combat/shield';
import { AIR, SKYWARD } from '../combat/air';
import { FAMILIES, airTime } from '../combat/families';
import { BOW } from '../combat/bow';
import { GUARDS } from '../combat/guards';
import { WARDS } from '../combat/wards';
import { rangeNote } from './aimShapes';
import type { ClassId, Item, ItemSlot, Rarity, SkillId, SpellId } from './types';
import { CRIT, FAMILY, SCHOOLS, isWeaponFamily, SCHOOL_NAMES, type ArmourWeight, type School, type WeaponFamily } from './builds';
import { pick, randRange, rand as rng } from '../core/rng';
import { FROST } from '../combat/frost';

export const RARITIES: Rarity[] = ['common', 'rare', 'epic', 'legendary'];

export const RARITY_META: Record<
  Rarity,
  { label: string; color: string; glow: string; weight: number; scoreMult: number }
> = {
  common: { label: 'Common', color: '#d7d2c3', glow: 'rgba(215,210,195,.4)', weight: 58, scoreMult: 1 },
  rare: { label: 'Rare', color: '#86dfe2', glow: 'rgba(134,223,226,.5)', weight: 27, scoreMult: 1.5 },
  epic: { label: 'Epic', color: '#e3b4ff', glow: 'rgba(227,180,255,.55)', weight: 12, scoreMult: 2.15 },
  legendary: { label: 'Legendary', color: '#f4cd7d', glow: 'rgba(244,205,125,.65)', weight: 3, scoreMult: 3.05 },
};

export const SLOT_META: Record<
  ItemSlot,
  { label: string; icon: string; order: number; primary: string }
> = {
  weapon: { label: 'Weapon', icon: 'i-sword', order: 0, primary: 'Spellpower' },
  offhand: { label: 'Off-hand', icon: 'i-ward', order: 1, primary: 'Vitality' },
  robe: { label: 'Raiment', icon: 'i-feather', order: 2, primary: 'Vitality' },
  circlet: { label: 'Circlet', icon: 'i-crown', order: 3, primary: 'Focus' },
  charm: { label: 'Relic', icon: 'i-starfall', order: 4, primary: 'Attunement' },
};

export const ITEM_SLOTS: ItemSlot[] = ['weapon', 'offhand', 'robe', 'circlet', 'charm'];

const NAMES: Record<'robe' | 'circlet' | 'charm', Record<Rarity, string[]>> = {
  robe: {
    common: ['Duskwoven Vestment', 'Wanderer’s Habit', 'Fieldcloth Robe', 'Novice’s Raiment'],
    rare: ['Moss-Silk Vestment', 'Cloudweave Habit', 'Tidebound Gown', 'Veil of Small Hours'],
    epic: ['Emberbound Raiment', 'Robe of the Golden Hour', 'Crownless Regalia', 'Halo-Spun Vestment'],
    legendary: ['Veil of First Light', 'The Sun’s Remembrance', 'Raiments of the Dawnsworn', 'Aurelian Mantle'],
  },
  circlet: {
    common: ['Circlet of Quiet Stars', 'Tarnished Halo', 'Pilgrim’s Fillet', 'Copperleaf Crown'],
    rare: ['Diadem of the Tides', 'Crown of Petals', 'Halo of the Fallen', 'Moonworn Circlet'],
    epic: ['Sun-Touched Diadem', 'Crown of Nine Mornings', 'Wreath of Living Gold', 'Tideglass Crown'],
    legendary: ['The Dawn Crown', 'Halo of the Unmade Sun', 'Diadem of Endless Morning', 'Aurelith’s Regret'],
  },
  charm: {
    common: ['Tear of the Sun', 'Wayfarer’s Token', 'Riverstone Charm', 'Ashleaf Pendant'],
    rare: ['Seed of the Great Tree', 'Foamglass Pendant', 'Lantern of Lost Names', 'Hollow-Bell Relic'],
    epic: ['Ember of the Old Sun', 'Warden’s Broken Oath', 'Prism of Falling Stars', 'Relic of the Green Dream'],
    legendary: ['Heart of the Halo', 'The Dawn’s Last Tear', 'Sun-in-Exile', 'Memory of Morning'],
  },
};

const ARM_NAMES: Record<WeaponFamily | 'shield' | 'focus', Record<Rarity, string[]>> = {
  katana: {
    common: ['Reedcutter', 'Ash-Path Katana'],
    rare: ['Moonwater Edge', 'Kite-Feather Blade'],
    epic: ['First Frost of Evening', 'Petalfall'],
    legendary: ['The Unhurried Noon', 'Meridian’s Draw'],
  },
  longsword: {
    common: ['Wayfarer’s Longsword', 'Dawnwatch Blade'],
    rare: ['Oathkeeper’s Edge', 'Moss-Guard Sword'],
    epic: ['Halo Knight’s Brand', 'Vesper Oath'],
    legendary: ['The Last Vigil', 'Sunwrought Pledge'],
  },
  twinblades: {
    common: ['Paired Road-Knives', 'Twin Ashblades'],
    rare: ['Swallow and Swift', 'Tidebound Pair'],
    epic: ['Two Small Mornings', 'Chorus Blades'],
    legendary: ['Dusk and Daybreak', 'The Twin Meridians'],
  },
  greataxe: {
    common: ['Woodcutter’s Due', 'Iron Hillbreaker'],
    rare: ['Stonesunder', 'Cairn-Maker'],
    epic: ['Noon’s Weight', 'Warden’s Cleaver'],
    legendary: ['High Noon', 'The Sun Falls Once'],
  },
  spear: {
    common: ['Shepherd’s Pike', 'Ashwood Spear'],
    rare: ['Heron Lance', 'Tide-Reach'],
    epic: ['Spire of the Watch', 'Skyline Glaive'],
    legendary: ['The Longest Ray', 'Horizon’s Edge'],
  },
  staff: {
    common: ['Wayfarer’s Crook', 'Ashwood Stave', 'Pilgrim’s Branch', 'Dawnwatch Rod'],
    rare: ['Tidecaller’s Rod', 'Mosslight Stave', 'Hollow-Ash Spire', 'Vesper Crook'],
    epic: ['Starfall Scepter', 'Rod of the First Halo', 'Sunken Choir Staff', 'Aetherglass Spire'],
    legendary: ['Sunwrought Branch', 'The Last Meridian', 'Scepter of Quiet Dawn', 'Godsplinter'],
  },
  wand: {
    common: ['Willow Splinter', 'Candle Reed'],
    rare: ['Glasswater Wand', 'Lark-Bone Rod'],
    epic: ['Twilight Quill', 'Choir Needle'],
    legendary: ['The Small Eclipse', 'First Spark'],
  },
  runehands: {
    common: ['Chalk-Marked Wraps', 'Rune Bindings'],
    rare: ['Inked Palms', 'Sigil Cords'],
    epic: ['Glyphweaver’s Grasp', 'Choir Knots'],
    legendary: ['The Unwritten Word', 'Hands of the Hymn'],
  },
  bow: {
    common: ['Ashwood Shortbow', 'Wayfarer’s Bow'],
    rare: ['Windreader', 'Reedsong Bow'],
    epic: ['Veilrunner’s Arc', 'Skyward Yew'],
    legendary: ['The Loosed Horizon', 'Bow of Open Sky'],
  },
  shield: {
    common: ['Plank Buckler', 'Road-Worn Shield'],
    rare: ['Moss-Rimmed Targe', 'Ferry Shield'],
    epic: ['Halo Bulwark', 'Vigil’s Face'],
    legendary: ['The Unbroken Morning', 'Aurelian Aegis'],
  },
  focus: {
    common: ['Glass Bead Focus', 'Tallow Lantern'],
    rare: ['Foamglass Orb', 'Prayer Knot'],
    epic: ['Choir Prism', 'Eventide Censer'],
    legendary: ['Heart of the Eclipse', 'The Second Sun'],
  },
};

const FLAVors: Record<ItemSlot, string[]> = {
  offhand: [
    'The other hand wanted something to do.',
    'It has turned more than one bad evening.',
  ],
  weapon: [
    'It remembers a hand that held it against the dark.',
    'The crystal hums when the sun is mentioned.',
    'Cut from a tree that grew in the shadow of the arch.',
  ],
  robe: [
    'Woven at the edge of the last warm evening.',
    'The hem still carries meadow pollen.',
    'Its seams were sewn with threads of captured light.',
  ],
  circlet: [
    'A small crown for those who carry the day.',
    'The metal is warm, though it has never seen fire.',
    'It circles the brow like a patient halo.',
  ],
  charm: [
    'A little weight against an enormous dark.',
    'Hold it to your ear: a tide, a bell, a morning.',
    'The Hollow cannot hold what this remembers.',
  ],
};

const RARITY_FLAVOR: Record<Rarity, string[]> = {
  common: ['An honest thing, made for the road.', 'It has been repaired, and loved.'],
  rare: ['Old magic lingers in the making.', 'A relic of the last green summer.'],
  epic: ['The Halo Stone’s light once touched this.', 'Few hands have held it, and none forgot.'],
  legendary: ['The dawn itself seems to lean toward it.', 'It was waiting beneath the arch for you.'],
};

let serial = 0;

function makeId(): string {
  serial += 1;
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return `relic-${crypto.randomUUID()}`;
  }
  return `relic-${Date.now().toString(36)}-${serial}`;
}

function rand(min: number, max: number): number {
  return randRange(min, max);
}

function weightedRarity(minRarity: Rarity = 'common'): Rarity {
  const floor = RARITIES.indexOf(minRarity);
  const pool = RARITIES.slice(floor);
  const total = pool.reduce((sum, r) => sum + RARITY_META[r].weight, 0);
  let roll = rng() * total;
  for (const rarity of pool) {
    roll -= RARITY_META[rarity].weight;
    if (roll <= 0) return rarity;
  }
  return pool[pool.length - 1];
}

export function itemScore(item: Item): number {
  return Math.round(
    item.power * 2.4 +
      item.hp * 0.18 +
      item.mana * 0.14 +
      item.crit * CRIT.gear * 3.4 +
      item.haste * 2.2 +
      item.move * 1.3 +
      (RARITIES.indexOf(item.rarity) + 1) * 3,
  );
}

export function statLines(item: Item): { label: string; value: string; key: string }[] {
  const lines: { label: string; value: string; key: string }[] = [];
  if (item.power) lines.push({ label: 'Spellpower', value: `+${item.power}`, key: 'power' });
  if (item.hp) lines.push({ label: 'Vitality', value: `+${item.hp}`, key: 'hp' });
  if (item.mana) lines.push({ label: 'Focus', value: `+${item.mana}`, key: 'mana' });
  if (item.crit) lines.push({ label: 'Critical', value: `+${(item.crit * CRIT.gear).toFixed(1)}%`, key: 'crit' });
  if (item.haste) lines.push({ label: 'Tempo', value: `+${item.haste}%`, key: 'haste' });
  if (item.move) lines.push({ label: 'Grace', value: `+${item.move}%`, key: 'move' });
  return lines;
}

interface CreateOptions {
  minRarity?: Rarity;
  level?: number;
  slot?: ItemSlot;
  family?: WeaponFamily;
  /** Off-hand kind; a shield by default on half the rolls. */
  offhand?: 'shield' | 'focus';
  schools?: School[];
  weight?: ArmourWeight;
}

/** Mastery a found weapon asks of its family. */
const MASTERY_GATE: Record<Rarity, number> = { common: 1, rare: 3, epic: 6, legendary: 10 };

const WEIGHTS: readonly ArmourWeight[] = ['light', 'medium', 'heavy'];

/** `n` different schools, in `SCHOOLS` order. */
function rollSchools(n: number): School[] {
  const pool = [...SCHOOLS];
  const out = new Set<School>();
  while (out.size < n) out.add(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
  return SCHOOLS.filter((school) => out.has(school));
}

export function createItem(options: CreateOptions = {}): Item {
  const level = Math.max(1, Math.floor(options.level ?? 1));
  const slot = options.slot ?? (options.family ? 'weapon' : pick(ITEM_SLOTS));
  const rarity = weightedRarity(options.minRarity);
  const mult = RARITY_META[rarity].scoreMult;
  const scale = 1 + (level - 1) * 0.22;
  const fine = rarity === 'epic' || rarity === 'legendary';

  const roll = (primary: number, secondary: number): number =>
    Math.max(1, Math.round((primary * 1.35 + rand(0, secondary)) * scale * mult));

  const item: Item = {
    id: makeId(),
    name: '',
    slot,
    rarity,
    level,
    power: 0,
    hp: 0,
    mana: 0,
    crit: 0,
    haste: 0,
    move: 0,
    flavor: `${pick(FLAVors[slot])} ${pick(RARITY_FLAVOR[rarity])}`,
  };

  switch (slot) {
    case 'weapon': {
      // Runehands is the empty hand, never an item.
      const family = options.family ?? pick((Object.keys(FAMILY) as WeaponFamily[]).filter((f) => f !== 'runehands'));
      item.name = pick(ARM_NAMES[family][rarity]);
      item.family = family;
      item.hands = FAMILY[family].hands;
      item.mastery = MASTERY_GATE[rarity];
      if (family === 'wand') item.schools = options.schools ?? (rarity === 'legendary' ? ['light', 'dark'] : [rng() < 0.5 ? 'light' : 'dark']);
      item.power = roll(3.6, 1.8);
      if (rarity !== 'common' || rng() < 0.5) item.crit = Math.round(rand(1, 3) * mult);
      if (fine) item.haste = Math.round(rand(2, 5) * mult);
      break;
    }
    case 'offhand': {
      const kind = options.offhand ?? (rng() < 0.5 ? 'shield' : 'focus');
      item.name = pick(ARM_NAMES[kind][rarity]);
      if (kind === 'shield') {
        item.hp = roll(7, 5);
        item.weight = options.weight ?? 'medium';
      } else {
        item.schools = options.schools ?? rollSchools(1);
        item.power = Math.round(rand(1, 3) * mult * scale);
        item.mana = Math.round(rand(3, 8) * mult);
      }
      break;
    }
    case 'robe': {
      item.name = pick(NAMES.robe[rarity]);
      item.weight = options.weight ?? pick([...WEIGHTS]);
      // One school from common, two from rare, four only from epic up.
      const count = rarity === 'common' ? 1 : rarity === 'rare' ? 2 : pick([1, 2, 4]);
      item.schools = options.schools ?? rollSchools(count);
      item.hp = roll(13, 8);
      item.mana = Math.round(rand(7, 15) * mult);
      if (fine) item.power = Math.round(rand(1, 5) * mult);
      break;
    }
    case 'circlet':
      item.name = pick(NAMES.circlet[rarity]);
      item.mana = roll(9, 7);
      item.crit = Math.round(rand(1, 3) * mult);
      if (rarity === 'legendary') item.power = Math.round(rand(3, 8) * mult);
      break;
    case 'charm':
      item.name = pick(NAMES.charm[rarity]);
      item.power = Math.round(rand(1.5, 4) * mult * scale);
      item.crit = Math.round(rand(0.5, 2) * mult);
      if (rarity !== 'common') item.haste = Math.round(rand(1, 4) * mult);
      if (fine) item.move = Math.round(rand(2, 5) * mult);
      break;
  }

  return item;
}

/** A line under an item's name: family, hands, weight, schools, mastery asked. */
export function itemTraits(item: Item): string {
  const parts: string[] = [];
  if (item.family) parts.push(`${FAMILY[item.family].name} · ${item.hands === 1 ? 'one hand' : 'two hands'}`);
  if (item.weight) parts.push(`${item.weight[0].toUpperCase()}${item.weight.slice(1)}`);
  if (item.schools?.length) parts.push(item.schools.map((school) => SCHOOL_NAMES[school]).join(', '));
  if (item.mastery && item.mastery > 1) parts.push(`Mastery ${item.mastery}`);
  if (item.flies) parts.push('Worn, it lets you fly anywhere outside a fight');
  return parts.join(' · ');
}

/** The sandbox armoury (#80): every weapon family, off-hand and raiment to put on. */
export interface ArmouryEntry {
  key: string;
  slot: 'weapon' | 'offhand' | 'robe';
  label: string;
  options: CreateOptions;
}

const ARMOURY_ROBES: { id: string; label: string; schools: School[] }[] = [
  { id: 'all', label: 'every school', schools: [...SCHOOLS] },
  { id: 'none', label: 'no school', schools: [] },
  { id: 'dawn', label: 'Solar, Frost, Storm', schools: ['solar', 'frost', 'storm'] },
  { id: 'four', label: 'Solar, Tide, Frost, Storm', schools: ['solar', 'tide', 'frost', 'storm'] },
  { id: 'two', label: 'Light, Void', schools: ['light', 'void'] },
  ...SCHOOLS.map((school) => ({ id: school, label: SCHOOL_NAMES[school], schools: [school] })),
];

export const ARMOURY: readonly ArmouryEntry[] = [
  ...(Object.keys(FAMILY) as WeaponFamily[])
    .filter((family) => family !== 'runehands')
    .map((family): ArmouryEntry => ({ key: `weapon:${family}`, slot: 'weapon', label: FAMILY[family].name, options: { slot: 'weapon', family } })),
  { key: 'offhand:shield', slot: 'offhand', label: 'Shield', options: { slot: 'offhand', offhand: 'shield' } },
  ...SCHOOLS.map((school): ArmouryEntry => ({
    key: `offhand:${school}`,
    slot: 'offhand',
    label: `${SCHOOL_NAMES[school]} focus`,
    options: { slot: 'offhand', offhand: 'focus', schools: [school] },
  })),
  ...WEIGHTS.flatMap((weight) =>
    ARMOURY_ROBES.map((robe): ArmouryEntry => ({
      key: `robe:${weight}:${robe.id}`,
      slot: 'robe',
      label: `${weight[0].toUpperCase()}${weight.slice(1)} · ${robe.label}`,
      options: { slot: 'robe', weight, schools: robe.schools },
    })),
  ),
];

/** Armoury pieces are conjured: taking one off never fills the bag. */
export function isArmouryItem(item: Item): boolean {
  return item.id.startsWith('armoury:');
}

export function armouryItem(key: string, level = 15): Item | null {
  const entry = ARMOURY.find((e) => e.key === key);
  if (!entry) return null;
  return { ...createItem({ ...entry.options, minRarity: 'legendary', level }), id: `armoury:${key}`, mastery: 1 };
}

export function rollRarity(luck = 0): Rarity {
  const roll = rng() * 100 + luck;
  if (roll > 99.2) return 'legendary';
  if (roll > 94.5) return 'epic';
  if (roll > 79) return 'rare';
  return 'common';
}

/** #80: the three starting outfits, chosen where the class used to be. */
const CLASS_FAMILY: Record<ClassId, WeaponFamily> = { mage: 'staff', warrior: 'longsword', ranger: 'bow' };

/** Armour and schools of the raiment a journey with each weapon starts in (#85). */
const STARTER_RAIMENT: Record<WeaponFamily, { weight: ArmourWeight; schools: School[] }> = {
  katana: { weight: 'light', schools: [] },
  longsword: { weight: 'medium', schools: [] },
  twinblades: { weight: 'light', schools: [] },
  greataxe: { weight: 'heavy', schools: [] },
  spear: { weight: 'medium', schools: [] },
  staff: { weight: 'light', schools: ['solar', 'frost', 'storm'] },
  wand: { weight: 'light', schools: ['solar', 'frost', 'storm'] },
  runehands: { weight: 'light', schools: ['solar', 'frost', 'storm'] },
  bow: { weight: 'light', schools: [] },
};

/** A starting outfit: by weapon, or by one of the three old kits (`?class=`, old saves). Runehands carry nothing. */
export function starterEquipment(start: ClassId | WeaponFamily = 'mage'): Record<ItemSlot, Item | null> {
  const base = (): Omit<Item, 'id' | 'name' | 'slot' | 'flavor'> => ({
    rarity: 'common',
    level: 1,
    power: 0,
    hp: 0,
    mana: 0,
    crit: 0,
    haste: 0,
    move: 0,
  });

  const family: WeaponFamily = isWeaponFamily(start) ? start : CLASS_FAMILY[start];
  const raiment = STARTER_RAIMENT[family];
  return {
    weapon: family === 'runehands' ? null : {
      ...base(),
      id: makeId(),
      name: ARM_NAMES[family].common[0],
      slot: 'weapon',
      family,
      hands: FAMILY[family].hands,
      mastery: 1,
      power: 4,
      crit: 1,
      flavor: 'It is not much. It is enough to begin.',
      ...(family === 'wand' ? { schools: ['light' as School] } : {}),
    },
    offhand:
      family === 'longsword'
        ? { ...base(), id: makeId(), name: 'Road-Worn Shield', slot: 'offhand', weight: 'medium', flavor: 'It has turned more than one bad evening.' }
        : null,
    robe: {
      ...base(),
      id: makeId(),
      name: 'Duskwoven Vestment',
      slot: 'robe',
      weight: raiment.weight,
      schools: [...raiment.schools],
      hp: 18,
      mana: 8,
      flavor: 'The last robe the order cut for you, before the fall.',
    },
    circlet: {
      ...base(),
      id: makeId(),
      name: 'Circlet of Quiet Stars',
      slot: 'circlet',
      mana: 10,
      crit: 2,
      flavor: 'A circle of patient metal. It waits for a brighter dawn.',
    },
    charm: {
      ...base(),
      id: makeId(),
      name: 'Tear of the Sun',
      slot: 'charm',
      power: 2,
      crit: 1,
      flavor: 'A drop of old sunlight, caught in glass.',
    },
  };
}

/** #290: in every backpack, for travelling and for looking at things from above. Its strength is the wind alone: no stats. */
export const WIND_SCALE: Readonly<Item> = {
  id: 'wind-scale', name: 'Scale of the White Wind', slot: 'charm', rarity: 'legendary', level: 1,
  power: 0, hp: 0, mana: 0, crit: 0, haste: 0, move: 0, flies: true,
  flavor: 'Shed by a white dragon in the middle of a flight. It has not noticed yet that it fell.',
};

export interface TidalForm {
  name: string;
  description: string;
  cost: number;
  cooldown: number;
}

/** The eleven water forms (#107: skills like any other), by index: `tide1` is index 0. */
export const TIDAL_FORMS: readonly TidalForm[] = [
  { name: 'Surface Slash', description: 'One broad, level cut with the weight of the whole tide behind it.', cost: 21, cooldown: 5 },
  { name: 'Water Wheel', description: 'A somersault inside a standing wheel of water: it cuts all round, and nothing touches you in it.', cost: 20, cooldown: 7 },
  { name: 'Flowing Dance', description: 'Three cuts that flow into one another while you move with them.', cost: 23, cooldown: 8 },
  { name: 'Striking Tide', description: 'Four thrown sweeps in a row, like surf on stone. They fell timber.', cost: 30, cooldown: 10 },
  { name: 'Blessed Rain', description: 'A gentle cut: rain soaks the ground around you and gives back 22 % vitality.', cost: 30, cooldown: 18 },
  { name: 'Whirlpool', description: 'A vortex round you that drags them in and cuts three times.', cost: 22, cooldown: 10 },
  { name: 'Ripple Thrust', description: 'The fastest thrust there is: one drop of water through 15 m of anything.', cost: 32, cooldown: 9 },
  { name: 'Waterfall Basin', description: 'A waterfall comes down where you aim and leaves a basin.', cost: 32, cooldown: 11 },
  { name: 'Splashing Flow', description: 'Footwork too quick to follow, spray on every side.', cost: 18, cooldown: 8 },
  { name: 'Constant Flux', description: 'A dragon of water rises, winds round you, wider and harder with every turn, then dives on the place you mark and breaks the ground open.', cost: 38, cooldown: 18 },
  { name: 'Dead Calm', description: 'Stillness: for a breath nothing reaches you, a shield forms, and one clean ring goes out.', cost: 34, cooldown: 20 },
];

const tideSpell = (index: number): { name: string; cost: number; cooldown: number; glyph: string; school: string; description: string; requiresSkill: SkillId } => ({
  name: TIDAL_FORMS[index].name,
  cost: TIDAL_FORMS[index].cost,
  cooldown: TIDAL_FORMS[index].cooldown,
  glyph: `i-tide-${index + 1}`,
  school: 'Tide',
  description: TIDAL_FORMS[index].description,
  requiresSkill: 'breath',
});

/** `tide1` → 0; −1 for anything else. */
export function tideIndex(id: string): number {
  return /^tide\d+$/.test(id) ? Number(id.slice(4)) - 1 : -1;
}

/** #115: skills that can be cast several times in a row before they rest. `gap` and `window` in seconds; `cost` is the share of focus each one after the first takes. */
export const REPEATS: Partial<Record<SpellId, { times: number; gap: number; window: number; cost: number }>> = {
  sunfall: { times: 3, gap: 0.2, window: 5, cost: 0.4 },
  swallow: { times: 5, gap: 0.04, window: 1.5, cost: 0.4 },
  elsewhere: { times: 2, gap: 0.12, window: 3, cost: 0.6 },
  // The second one bursts what the first one raised.
  frostbreak: { times: 2, gap: 0.3, window: 4, cost: 0.3 },
  // Hung, then thrown (or, taken away by Elsewhere, set down again: the window starts over).
  lodestone: { times: 2, gap: 0.35, window: 3.6, cost: 0 },
};

/** Skills kept in stacks: each one spent comes back by itself after the skill's cooldown, side by side. `gap`: seconds between two casts. */
export const CHARGES: Partial<Record<SpellId, { stacks: number; gap: number }>> = {
  zoltraak: { stacks: 3, gap: 0.35 },
  zolrain: { stacks: 2, gap: 0.4 },
  // #220: the second goes off once the first has fired.
  zoltrain: { stacks: 2, gap: 1.2 },
};

export const SPELLS: Record<
  SpellId,
  {
    name: string;
    cost: number;
    cooldown: number;
    glyph: string;
    school: string;
    description: string;
    requiresSkill?: SkillId;
  }
> = {
  bolt: {
    name: 'Starbolt',
    cost: 0,
    cooldown: 0.78,
    glyph: 'i-bolt',
    school: 'Aether',
    description: 'A swift mote of starfire. Click a Hollow to loose it.',
  },
  starfall: {
    name: 'Starfall',
    cost: 22,
    cooldown: 5.5,
    glyph: 'i-starfall',
    school: 'Solar',
    description: 'Call a burning star down upon a place. 4.1m radius.' + rangeNote('starfall'),
  },
  nova: {
    name: 'Frost Nova',
    cost: 30,
    cooldown: 9,
    glyph: 'i-nova',
    school: 'Tide',
    description: 'A ring of hoarfrost erupts around you, chilling nearby Hollow. Soaked ones freeze solid; over water it raises spikes of ice.',
  },
  beam: {
    name: 'Solar Lance',
    cost: 40,
    cooldown: 11,
    glyph: 'i-beam',
    school: 'Solar',
    description: 'A spear of dawnlight pierces everything in a line.' + rangeNote('beam'),
    requiresSkill: 'lance',
  },
  mend: {
    name: 'Dawnmend',
    cost: 45,
    cooldown: 18,
    glyph: 'i-mend',
    school: 'Dawn',
    description: 'Mend your wounds in first light, restoring 35% vitality.',
    requiresSkill: 'mend',
  },
  step: {
    name: 'Aetherstep',
    cost: 15,
    cooldown: 5,
    glyph: 'i-step',
    school: 'Aether',
    description: 'Slip through the world toward your aim. Briefly untouchable.',
  },
  zoltraak: {
    name: 'Zoltraak',
    cost: 15,
    cooldown: 8,
    glyph: 'i-zoltraak',
    school: 'Arcane',
    description: 'A piercing arcane laser, straight to the cursor. Three stacks, each coming back by itself. Hold to charge a long-range sniper shot.' + rangeNote('zoltraak'),
    requiresSkill: 'zoltraak',
  },
  purple: {
    name: 'Hollow Purple',
    cost: 0,
    cooldown: 0,
    glyph: 'i-purple',
    school: 'Ultimate',
    description: 'Ultimate (full Resonance). Blue and red collapse into one great sphere that travels in a straight line and erases everything in its way, mountains too.' + rangeNote('purple'),
    requiresSkill: 'purple',
  },
  rasengan: {
    name: 'Rasengan',
    cost: 36,
    cooldown: 11,
    glyph: 'i-rasengan',
    school: 'Tempest',
    description: 'Hold to gather a light-blue sphere of spiralling aether. Release to hurl it; the longer you hold, the greater the blast and crater.' + rangeNote('rasengan'),
    requiresSkill: 'rasengan',
  },
  breath: {
    name: 'Tidal Breathing',
    cost: 24,
    cooldown: 26,
    glyph: 'i-breath',
    school: 'Tide',
    description: 'Breathe with the tide for 12 s: you move 10 % faster, water forms cost a quarter less, and each form that differs from the last hits 8 % harder, up to four times.',
    requiresSkill: 'breath',
  },
  cleave: {
    name: 'Cleave',
    cost: 0,
    cooldown: 0,
    glyph: 'i-cleave',
    school: 'Ultimate',
    description: 'Ultimate (full Resonance). You have 2 s to draw a straight line. It hangs in the air for half a second, then flies 40 m as one great slash and cuts rock, houses and Hollow alike. No guard, shield, dome or raised wall stops it. Level, it can be jumped; upright, it can be side-stepped.',
    requiresSkill: 'cleave',
  },
  thunder: {
    name: 'Thunderclap',
    cost: 38,
    cooldown: 12,
    glyph: 'i-thunder',
    school: 'Storm',
    description: 'Tap to chain lightning through nearby Hollow. Hold to call Honoikazuchi no Kami, a thunder dragon that falls from the sky.' + rangeNote('thunder'),
    requiresSkill: 'thunder',
  },
  // #25 Anime Arts I: archetypes with original names, in AURELITH's palette.
  moonfang: {
    name: 'Moonfang Crescent',
    cost: 34,
    cooldown: 10,
    glyph: 'i-moonfang',
    school: 'Severance',
    description: 'A draw that looses a crescent of plain moonlight; no element, so nothing puts it out. Tap for a 12 m crescent that cuts timber and scratches rock; hold to grow it into a 40 m fang that splits all it passes, upright.' + rangeNote('moonfang'),
    requiresSkill: 'moonfang',
  },
  hundredfold: {
    name: 'Hundredfold Step',
    cost: 40,
    cooldown: 14,
    glyph: 'i-hundredfold',
    school: 'Aether',
    description: 'Blink to the one you marked and on through up to five more near you, return, and sheathe. Only then do the cuts appear, all at once.',
    requiresSkill: 'hundredfold',
  },
  corona: {
    name: 'Black Corona',
    cost: 20,
    cooldown: 16,
    glyph: 'i-corona',
    school: 'Eclipse',
    description: 'For 6 s your blows find a critical far more often (+25%). Strike again within a heartbeat of a blow landing and the sun goes black: a 2.5× critical.',
    requiresSkill: 'corona',
  },
  cannon: {
    name: 'Solar Cannon',
    cost: 48,
    cooldown: 16,
    glyph: 'i-cannon',
    school: 'Solar',
    description: 'Gather the sun between your palms (hold 0.8–2.5 s), then pour it out for 3 s. The beam follows your aim slowly and melts a trench where it touches.' + rangeNote('cannon'),
    requiresSkill: 'cannon',
  },
  dawnbringer: {
    name: 'Dawnbringer Sphere',
    cost: 0,
    cooldown: 0,
    glyph: 'i-dawnbringer',
    school: 'Ultimate',
    description: 'Ultimate (full Resonance). Raise both hands and gather the last light of the world, then hurl it: a small sun that falls slowly and leaves a crater of daylight, in the ground or in a cliff.' + rangeNote('dawnbringer'),
    requiresSkill: 'dawnbringer',
  },
  // #26 Anime Arts II: control arts (slots) and Resonance Ultimates (X).
  chains: {
    name: 'Chains of Dawn',
    cost: 36,
    cooldown: 14,
    glyph: 'i-chains',
    school: 'Dawn',
    description: 'Golden chains burst from sigils under up to five Hollow (or loose rubble) and hold them for 3 s. Cast again to yank everything chained into one crushing collision.' + rangeNote('chains'),
    requiresSkill: 'chains',
  },
  gravity: {
    name: 'Twin Gravity',
    cost: 32,
    cooldown: 12,
    glyph: 'i-gravity',
    school: 'Void',
    description: 'Tap: Repel, a ring of force that throws Hollow and rubble away. Hold: Collapse, a singularity that drags Hollow, debris and broken houses into one sphere. Release to hurl it.' + rangeNote('gravity'),
    requiresSkill: 'gravity',
  },
  sanctum: {
    name: 'Sanctum of the Hollow Sun',
    cost: 0,
    cooldown: 0,
    glyph: 'i-sanctum',
    school: 'Ultimate',
    description: 'Ultimate (full Resonance). Raise a 30 m dome under an eclipsed sun for 12 s: every art you cast inside finds its mark, cooldowns run twice as fast, and Hollow inside are slowed and cannot leave.',
    requiresSkill: 'sanctum',
  },
  requiem: {
    name: "Heaven's Requiem",
    cost: 0,
    cooldown: 0,
    glyph: 'i-requiem',
    school: 'Ultimate',
    description: 'Ultimate (full Resonance). Open sixty portals of light over the field and rain blades for 3 s. They stay where they strike, then detonate one after another.' + rangeNote('requiem'),
    requiresSkill: 'requiem',
  },
  // #77: utility: cover.
  bastion: {
    name: 'Bastion',
    cost: 26,
    cooldown: 12,
    glyph: 'i-bastion',
    school: 'Stone',
    description: 'Tear a curved wall of stone out of the ground. It stops steps, bolts and beams, yours too, until it breaks or sinks back after 16 s. Click to raise it across your aim, or drag to draw where it stands.' + rangeNote('bastion'),
    requiresSkill: 'bastion',
  },
  // #83: blade skills. Each belongs to one weapon and is known from the start.
  flashcut: {
    name: 'Flashcut',
    cost: 26,
    cooldown: 5,
    glyph: 'i-flashcut',
    school: 'Katana',
    description: 'Hand to the hilt for a quarter second, then one 12 m dash on the wind. Everything you pass is cut deep as you stop; fire on the way is fanned, steam blown open. Hit nothing and you stand open for a moment.',
  },
  stillwater: {
    name: 'Stillwater',
    cost: 18,
    cooldown: 8,
    glyph: 'i-stillwater',
    school: 'Katana',
    description: 'The blade goes home and the water lies still, 5 m round you, for 0.9 s. A shot that comes into it is cut out of the air. Whoever strikes or dashes in is met first: one level draw, 12 m, that throws them back. Met just as you settle, it cuts deeper.',
  },
  petal: {
    name: 'Falling Petal',
    cost: 24,
    cooldown: 9,
    glyph: 'i-petal',
    school: 'Katana',
    description: 'Leap over a target and draw downward as you land behind it. Petals mark the landing spot. Land it and it is ready again after 1.2 s, three times in a row at most.',
  },
  reed: {
    name: 'Reed Storm',
    cost: 30,
    cooldown: 12,
    glyph: 'i-reed',
    school: 'Katana',
    description: 'Hold the key for a flurry of cuts in front of you, up to 1.6 s, while you walk slowly. The last cut pushes back.',
  },
  shieldrush: {
    name: 'Shield Rush',
    cost: 24,
    cooldown: 8,
    glyph: 'i-shieldrush',
    school: 'Shield',
    description: 'Charge 7 m behind your shield. It stops shots, breaks a guard and carries the first target along; ram it into a wall to stagger it longer. Land it and it is ready again after 1.2 s, three times in a row at most.',
  },
  oath: {
    name: 'Oath’s Answer',
    cost: 12,
    cooldown: 4,
    glyph: 'i-oath',
    school: 'Longsword',
    description: 'Plant your feet and guard for up to 0.8 s. What you hold back returns as one heavy strike. Press again to answer early.',
  },
  sunder: {
    name: 'Sunder',
    cost: 34,
    cooldown: 8,
    glyph: 'i-sunder',
    school: 'Longsword',
    description: 'A slow overhead blow that splits the ground 15 m ahead, as wide as a cart. Stone breaks out all along it and throws whoever stands there into the air.',
  },
  rally: {
    name: 'Rallying Light',
    cost: 26,
    cooldown: 14,
    glyph: 'i-rally',
    school: 'Longsword',
    description: 'Raise the blade. For 8 s light hits do not interrupt you, and each blow you land adds a small shield.',
  },
  // #97: guards. Defence is a skill: it costs a place on the bar.
  parry: {
    name: 'Parry',
    cost: GUARDS.parry.cost,
    cooldown: GUARDS.parry.cooldown,
    glyph: 'i-parry',
    school: 'Guard',
    description: 'Throw your shield up and hold the key, up to 1.5 s. Meet a blow in the first 0.3 s and whoever struck is stunned, and you get back half the Focus and most of the cooldown. After that it stops what comes from the front, for some Focus each time. Your back is open.',
  },
  mirror: {
    name: 'Rune Mirror',
    cost: GUARDS.mirror.cost,
    cooldown: GUARDS.mirror.cooldown,
    glyph: 'i-mirror',
    school: 'Guard',
    description: 'Hold a pane of shining hexagons before you, up to 3 s. In its first 0.35 s it sends a shot back at whoever fired it and turns a blow aside, and whoever struck is stunned. After that it stops what comes from the front, for some Focus each time. Your back is open.',
  },
  tower: {
    name: 'Tower Guard',
    cost: GUARDS.tower.cost,
    cooldown: GUARDS.tower.cooldown,
    glyph: 'i-tower',
    school: 'Shield',
    description: 'Hold the key, up to 2.5 s, behind your shield: everything from the front is stopped while you walk slowly. Each blow costs Focus and a heavy one drives you back; meet one as the shield goes up and it staggers. As it comes down it throws off whoever stands before it, the farther the more it took. Your back is open.',
  },
  // #101: the Stone set.
  upheaval: {
    name: 'Upheaval',
    cost: 24,
    cooldown: 9,
    glyph: 'i-upheaval',
    school: 'Stone',
    description: 'The ground bulges, then a pillar of rock comes up under the circle and throws whoever stands there into the air. Aim it at your own feet to ride it up. Under a raised wall it lifts the wall and mends it.' + rangeNote('upheaval'),
    requiresSkill: 'upheaval',
  },
  boulder: {
    name: 'Boulder',
    cost: 26,
    cooldown: 7,
    glyph: 'i-boulder',
    school: 'Stone',
    description: 'Tear a rock out of the ground and throw it. Over fire it burns, over water it soaks what it hits. Beside raised stone it takes a block of that instead, bigger and heavier.' + rangeNote('boulder'),
    requiresSkill: 'boulder',
  },
  faultline: {
    name: 'Faultline',
    cost: 34,
    cooldown: 12,
    glyph: 'i-faultline',
    school: 'Greataxe',
    description: 'A slow overhead slam. A burning ridge of rock runs 10 m out from the blow, throws what it meets aside and stands for 8 s as cover. The ground beside it stays alight.',
  },
  stonebreaker: {
    name: 'Stonebreaker',
    cost: 28,
    cooldown: 9,
    glyph: 'i-stonebreaker',
    school: 'Longsword',
    description: 'A heavy blow with both hands. Raised stone or ice in front of it bursts, and the pieces fly on for 11 m: the more blocks, the harder they hit. Through fire they burn; pieces of ice chill.',
  },
  // #101: Storm, Gale and Solar magic.
  chainbolt: {
    name: 'Chain Lightning',
    cost: 22,
    cooldown: 7,
    glyph: 'i-chainbolt',
    school: 'Storm',
    description: 'A bolt that leaps from one target to the next, up to four of them within 6 m of each other. Soaked targets and wet ground carry it further, up to eight, and the whole pool is shocked. Raised stone takes the bolt and ends it.' + rangeNote('chainbolt'),
    requiresSkill: 'chainbolt',
  },
  stormcloud: {
    name: 'Storm Cloud',
    cost: 34,
    cooldown: 14,
    glyph: 'i-stormcloud',
    school: 'Storm',
    description: 'A dark cloud gathers over the circle, strikes once at its middle, then at whatever moves under it for 7 s. Who stands still is spared, unless soaked. It strikes a waterspout first.' + rangeNote('stormcloud'),
    requiresSkill: 'stormcloud',
  },
  cyclone: {
    name: 'Cyclone',
    cost: 30,
    cooldown: 12,
    glyph: 'i-cyclone',
    school: 'Gale',
    description: 'A column of wind walks away from you and drags in what it passes, arrows too. It takes on what it crosses: over fire a fire storm, over water a waterspout that soaks, over bare earth blinding dust. A stone wall stops it.' + rangeNote('cyclone'),
    requiresSkill: 'cyclone',
  },
  updraft: {
    name: 'Updraft',
    cost: 22,
    cooldown: 10,
    glyph: 'i-updraft',
    school: 'Gale',
    description: 'Air rushes together, then rises for 5 s. It carries you up, throws enemies into the air and lets them fall, and takes arrows and steam with it. The heaviest stay on the ground.' + rangeNote('updraft'),
    requiresSkill: 'updraft',
  },
  wildfire: {
    name: 'Wildfire',
    cost: 24,
    cooldown: 11,
    glyph: 'i-wildfire',
    school: 'Solar',
    description: 'Throw a fire along the ground. On grass it spreads by itself, and any wind skill drives it on. Water, ice and bare stone stop it; it burns out after 12 s.' + rangeNote('wildfire'),
    requiresSkill: 'wildfire',
  },
  // #83, #101: the spear's.
  undertow: {
    name: 'Undertow',
    cost: 22,
    cooldown: 8,
    glyph: 'i-undertow',
    school: 'Spear · Tide',
    description: 'A thrust that throws a stream 16 m out. The first one it reaches is soaked and dragged in, onto your point. It puts out fire on its way; walls stop it, and the heaviest only get wet.',
  },
  icicle: {
    name: 'Icicle',
    cost: 24,
    cooldown: 8,
    glyph: 'i-icicle',
    school: 'Spear · Frost',
    description: 'Drive the spear into the ground: ice runs 5.6 m ahead and leaves a spike standing for 10 s. It freezes whoever is soaked. The spike stops shots until it is broken, or melted by fire.',
  },
  skybolt: {
    name: 'Skybolt',
    cost: 30,
    cooldown: 11,
    glyph: 'i-skybolt',
    school: 'Spear · Storm',
    description: 'Throw the spear, up to 32 m. It sticks where it lands, or in the first it hits, and a moment later lightning finds it, wider on wet ground. Then it comes back. Until it does, your hands are empty.',
  },
  heron: {
    name: 'Heron Vault',
    cost: 24,
    cooldown: 9,
    glyph: 'i-heron',
    school: 'Spear',
    description: 'Plant the spear and vault over a target or a wall, up to 15 m. You land a spear’s length behind and strike back with the point. Land it and it is ready again after 1.2 s, three times in a row at most.',
  },
  windshear: {
    name: 'Windshear',
    cost: 26,
    cooldown: 8,
    glyph: 'i-windshear',
    school: 'Twin longswords · Gale',
    description: 'Throw both blades open: two crossed edges of air fly 16 m and cut whoever they pass, twice, and any timber on the way. They clear steam, fan fire, and through flames they burn. A stone wall stops them.',
  },
  emberbrand: {
    name: 'Emberbrand',
    cost: 28,
    cooldown: 20,
    glyph: 'i-emberbrand',
    school: 'Blade · Solar',
    description: 'Strike fire down your steel. For 8 s it burns whoever it touches and the ground where it falls, and every skill of plain steel burns with it. Water puts it out, in a cloud of steam.',
  },
  thunderstep: {
    name: 'Thunderstep',
    cost: 26,
    cooldown: 8,
    glyph: 'i-thunderstep',
    school: 'Blade · Storm',
    description: 'A crackle, then 8 m as lightning, cutting everyone on the way. A clean cut stuns for 0.4 s. Cut somebody, or strike their shield, and it is ready again after 1.2 s, three times in a row at most. From soaked ground it runs 14 m. Raised stone grounds it, and you with it.',
  },
  crescendo: {
    name: 'Crescendo',
    cost: 24,
    cooldown: 9,
    glyph: 'i-crescendo',
    school: 'Twin longswords',
    description: 'Spend your tempo: 3 to 8 running cuts and a crossed one, heavier the more you had. Every blow you land with the twin longswords adds one, up to ten; a swing at nothing, or 4 s without a blow, takes them all. Every second one is a cut more. The row above your skills shows them. A cut that finds nobody ends it and leaves you open.',
  },
  sunfall: {
    name: 'Sunfall',
    cost: 32,
    cooldown: 12,
    glyph: 'i-sunfall',
    school: 'Greataxe · Solar',
    description: 'Leap out of sight, hang there a moment, and fall like a meteor up to 12 m away. Embers mark the landing. It burns on where it lands; over water it goes up in steam.',
  },
  eclipsecut: {
    name: 'Eclipse Edge',
    cost: 26,
    cooldown: 9,
    glyph: 'i-eclipsecut',
    school: 'Blade · Void',
    description: 'A wide cut of dark that swallows every shot in front of it, up to four, each making it heavier. It goes on 11 m and wipes fire, water and ice off the ground. It stops no blade.',
  },
  noon: {
    name: 'High Noon',
    cost: 30,
    cooldown: 28,
    glyph: 'i-noon',
    school: 'Greataxe',
    description: 'For 10 s your blows grow heavier, with time, with each one landed and each one taken, up to half again. Light hits do not interrupt you, and near its height the axe burns. Then it burns out: 3.5 s weaker and slower.',
  },
  winteredge: {
    name: 'Winter’s Edge',
    cost: 24,
    cooldown: 8,
    glyph: 'i-winteredge',
    school: 'Katana · Frost',
    description: 'A breath of cold, then one level draw through everything within 5 m. What is soaked freezes solid, wet ground turns to ice with spikes standing on it; what is dry is only chilled.',
  },
  // #104: defences.
  lattice: {
    name: 'Halo Lattice',
    cost: WARDS.lattice.cost,
    cooldown: WARDS.lattice.cooldown,
    glyph: 'i-lattice',
    school: 'Light',
    description: 'A wall of shining hexagons, for 7 s. It stops shots, blows and steps, and your own arts pass through it. Every cell breaks by itself, and a heavy blow of stone shatters it. Lightning stays in it and strikes whoever touches it.' + rangeNote('lattice'),
    requiresSkill: 'lattice',
  },
  cloister: {
    name: 'Cloister',
    cost: WARDS.cloister.cost,
    cooldown: WARDS.cloister.cooldown,
    glyph: 'i-cloister',
    school: 'Light',
    description: 'A sphere of shining hexagons all round you for 7 s. It goes where you go, also through the air, stops shots and blows from every side and keeps everyone at its edge. Every cell breaks by itself, and a hole stays a hole. A blade that dashes into it tears a large one and half the blow comes through; three such dashes break it.',
  },
  veil: {
    name: 'Rainveil',
    cost: WARDS.veil.cost,
    cooldown: WARDS.veil.cooldown,
    glyph: 'i-veil',
    school: 'Tide',
    description: 'A curtain of falling water, for 6 s. Shots come out of it slow and at half their strength; whoever wades through is soaked and held back. Storm electrifies it, frost turns it into a wall of ice, fire boils it into steam.' + rangeNote('veil'),
    requiresSkill: 'veil',
  },
  rime: {
    name: 'Rimeguard',
    cost: WARDS.rime.cost,
    cooldown: WARDS.rime.cooldown,
    glyph: 'i-rime',
    school: 'Guard',
    description: 'The blade laid across in a star of frost, for 1.6 s. It takes three quarters of a blow and chills whoever struck; met as it goes up, it takes all of it and freezes them. Shots pass it, and fire melts it.',
  },
  galewheel: {
    name: 'Galewheel',
    cost: WARDS.galewheel.cost,
    cooldown: WARDS.galewheel.cooldown,
    glyph: 'i-galewheel',
    school: 'Gale',
    description: 'Wind circles you for 3.5 s and goes where you go. It turns shots away and sweeps fire, water, ice and steam off the ground, and carries them round: a burning wheel burns. It does not stop a blow.',
  },
  // #101: the Tide set.
  riptide: {
    name: 'Riptide',
    cost: 28,
    cooldown: 10,
    glyph: 'i-riptide',
    school: 'Tide',
    description: 'A wave stands up in front of you and runs 18 m. It carries off whoever it catches, puts out fire and leaves the ground wet. A wall splits it; whoever is borne into one is hurt again.',
    requiresSkill: 'riptide',
  },
  waterprison: {
    name: 'Water Prison',
    cost: 28,
    cooldown: 12,
    glyph: 'i-waterprison',
    school: 'Tide',
    description: 'Water gathers under the circle, then closes on one target and holds it off the ground for 3 s. A strong blow bursts it, lightning hurts far more, and frost turns it to ice that falls and shatters. Giants are too heavy.' + rangeNote('waterprison'),
    requiresSkill: 'waterprison',
  },
  rainfall: {
    name: 'Rainfall',
    cost: 24,
    cooldown: 14,
    glyph: 'i-rainfall',
    school: 'Tide',
    description: 'Six seconds of rain over a 6 m circle, falling at once. It soaks everyone under it, you too, floods the ground and puts out fire. Lightning runs through the whole pool; frost makes a field of ice of it.' + rangeNote('rainfall'),
    requiresSkill: 'rainfall',
  },
  // #101: the Frost set.
  icespears: {
    name: 'Ice Spears',
    cost: 24,
    cooldown: 7,
    glyph: 'i-icespears',
    school: 'Frost',
    description: 'Five lances of ice form over your shoulders and fly one after another. They stick where they land and chill; what is soaked freezes solid. Raised stone stops them.' + rangeNote('icespears'),
    requiresSkill: 'icespears',
  },
  frostbreak: {
    name: 'Frostbreak',
    cost: 26,
    cooldown: 9,
    glyph: 'i-icespears',
    school: 'Frost',
    description: `Ice breaks out of the ground, ${FROST.frostbreak.length} m ahead: whoever is soaked freezes, everyone else is chilled. Cast again within 4 s and all of it bursts; whoever is frozen shatters.`,
  },
  glacier: {
    name: 'Glacier',
    cost: 24,
    cooldown: 14,
    glyph: 'i-glacier',
    school: 'Frost',
    description: 'Raise a wall of ice for 14 s; drag to draw where it stands. It stops steps, shots and beams. Run along its foot, or double jump onto it, and you slide, fast. Fire melts it to water, stone bursts it into shards.' + rangeNote('glacier'),
    requiresSkill: 'glacier',
  },
  // #107.
  tide1: tideSpell(0),
  tide2: tideSpell(1),
  tide3: tideSpell(2),
  tide4: tideSpell(3),
  tide5: tideSpell(4),
  tide6: tideSpell(5),
  tide7: tideSpell(6),
  tide8: tideSpell(7),
  tide9: tideSpell(8),
  tide10: tideSpell(9),
  tide11: tideSpell(10),
  // #110, #111, #112.
  sunrend: {
    name: 'Sunrend',
    cost: 28,
    cooldown: 9,
    glyph: 'i-sunrend',
    school: 'Solar',
    description: 'A two-handed sweep that throws a fan of fire 13 m ahead and to both sides. It sets light to the ground and to whoever it passes.',
  },
  cinderquake: {
    name: 'Cinderquake',
    cost: 30,
    cooldown: 11,
    glyph: 'i-cinderquake',
    school: 'Solar',
    description: 'The axe comes down at your feet and the ground breaks open 12 m around you. Every fire burning near you goes up with it: burning enemies and burning ground erupt.',
  },
  dayarc: {
    name: 'Day’s Arc',
    cost: 26,
    cooldown: 9,
    glyph: 'i-dayarc',
    school: 'Solar',
    description: 'Throw the axe, spinning and alight. It cuts on its way out and again on its way back to your hand.',
  },
  unbowed: {
    name: 'Unbowed',
    cost: 12,
    cooldown: 5,
    glyph: 'i-unbowed',
    school: 'Solar',
    description: 'Stand and take it for 1.2 s: blows do a third and cannot move you. Each one feeds High Noon, and all of it goes back out as a burst of heat.',
  },
  risingsun: {
    name: 'Rising Sun',
    cost: 0,
    cooldown: 0,
    glyph: 'i-risingsun',
    school: 'Ultimate',
    description: 'Ultimate (full Resonance). A sun rises off the axe and grows until it fills the sky. One swing sends it down; what it touches is gone, cliffs too.',
  },
  galedraw: {
    name: 'Gale Draw',
    cost: 22,
    cooldown: 7,
    glyph: 'i-galedraw',
    school: 'Gale',
    description: `One rising draw looses a thin blade of wind ${FAMILIES.galedraw.length} m ahead. Whoever it cuts is airborne for ${airTime(FAMILIES.galedraw.launch).toFixed(1)} s. Over burning ground (Sunrend) it takes the fire up, carries it along and lets it go in a fan at the end.`,
  },
  skyclap: {
    name: 'Skyclap',
    cost: 30,
    cooldown: 11,
    glyph: 'i-skyclap',
    school: 'Storm',
    description: 'Leap out of sight, then fall as a bolt of lightning on the place you marked. It jumps on to every charged enemy near it. Land it and it is ready again after 1.2 s, three times in a row at most.',
  },
  stormlance: {
    name: 'Stormlance',
    cost: 25,
    cooldown: 8,
    glyph: 'i-stormlance',
    school: 'Storm',
    description: 'A thrust that sends lightning 19 m down its line. Ice it crosses bursts into water, and water carries the bolt to everyone standing in it.',
  },
  // #113.
  silence: {
    name: 'Silence',
    cost: 34,
    cooldown: 13,
    glyph: 'i-silence',
    school: 'Storm',
    description: 'One line of lightning through an enemy within 9 m, then on to those who carry a charge, up to four in all. The blade goes home, nothing moves for a breath, and then every cut opens at once. Whoever carried a charge takes far more.',
  },
  stormpoints: {
    name: 'Thousand Points',
    cost: 34,
    cooldown: 12,
    glyph: 'i-stormpoints',
    school: 'Storm',
    description: 'Thrust faster than the eye for 2.6 s. Every thrust looses a bullet of lightning 22 m ahead, and the spear follows your cursor all the while.',
  },
  swallow: {
    name: 'Swallow Chain',
    cost: 14,
    cooldown: 9,
    glyph: 'i-swallow',
    school: 'Blades',
    description: 'Dash 8 m, through whoever stands there. Each dash that lands opens the next, up to five, and every one builds tempo; the fifth hits hardest.',
  },
  wake: {
    name: 'Wake of Blades',
    cost: 28,
    cooldown: 12,
    glyph: 'i-wake',
    school: 'Blades',
    description: 'Dash 15 m and leave the way behind you full of cuts for two seconds: they slow whoever stands in them. Tempo makes every cut heavier.',
  },
  hallow: {
    name: 'Hallowed Ground',
    cost: 32,
    cooldown: 16,
    glyph: 'i-hallow',
    school: 'Light',
    description: 'Drive the sword into the ground: a 7 m ring of light goes with you for 7 s. It slows whoever is in it or at its edge and knocks them back a step, again and again, and as long as it lasts you heal, take less and cannot be knocked down.',
  },
  verdict: {
    name: 'Verdict',
    cost: 26,
    cooldown: 10,
    glyph: 'i-verdict',
    school: 'Light',
    description: 'A great golden sword falls out of the sky on the one you mark, up to 15 m away. It holds them for 1.7 s, heals you and leaves a shield.',
  },
  elsewhere: {
    name: 'Elsewhere',
    cost: 12,
    cooldown: 8,
    glyph: 'i-elsewhere',
    school: 'Void',
    description: 'Be somewhere else, up to 14 m away. Aim at an enemy and you stand behind them. Twice in a row. With the cursor on your own Lodestone, it sends the stone instead of you.',
  },
  lodestone: {
    name: 'Lodestone',
    cost: 24,
    cooldown: 9,
    glyph: 'i-lodestone',
    school: 'Void',
    description: 'A blue weight hangs where you point for 3 s. Everyone within 7.5 m is slowed, then drawn in, harder and harder. Cast again to send it off towards the cursor with whoever it holds; it shuts on them at the end. Put the cursor on it and press Elsewhere, and it is gone: you have 4 s to set it down wherever you like, where it pulls everyone together and bursts.',
  },
  recoil: {
    name: 'Recoil',
    cost: 24,
    cooldown: 8,
    glyph: 'i-recoil',
    school: 'Void',
    description: 'Let go of the opposite: a red burst from the fingertips drives everything in a wide 18 m fan away from you, walls included.',
  },
  zoltrain: {
    name: 'Zoltraak: Barrage',
    cost: 18,
    cooldown: 12,
    glyph: 'i-zoltrain',
    school: 'Arcane',
    description: 'Twelve circles open around you and fire one after another, in a fan that always runs its full length the way you point, through everyone on the way. Two casts.',
    requiresSkill: 'zoltraak',
  },
  zolrain: {
    name: 'Zoltraak: Skyfall',
    cost: 20,
    cooldown: 14,
    glyph: 'i-zolrain',
    school: 'Arcane',
    description: 'Circles open high above the place you mark and five shots come straight down through roof and rock. Two stacks, each coming back by itself.',
    requiresSkill: 'zoltraak',
  },
  zolring: {
    name: 'Zoltraak: Convergence',
    cost: 30,
    cooldown: 11,
    glyph: 'i-zolring',
    school: 'Arcane',
    description: 'Every Zoltraak, Barrage and Skyfall that strikes leaves a rune on the enemy, up to five. Convergence opens a circle for each rune around everyone near the mark, and all of them fire inward at once. Whoever it strikes is rooted: 0.25 s for every rune, 1.2 s at most. They can still guard and strike, but not run, jump or dash. Five runes call one more beam from above and give back a stack of Zoltraak.' + rangeNote('zolring'),
    requiresSkill: 'zoltraak',
  },
  zolgrand: {
    name: 'Zoltraak: Grand Circle',
    cost: 0,
    cooldown: 0,
    glyph: 'i-zolgrand',
    school: 'Ultimate',
    description: 'Ultimate (full Resonance). One circle, far larger than you, and the whole of the magic through it: a beam that pours for almost two seconds and goes through everything.' + rangeNote('zolgrand'),
    requiresSkill: 'zoltraak',
  },
  // #218: the bow.
  longshot: {
    name: 'Longshot',
    cost: 20,
    cooldown: 7,
    glyph: 'i-longshot',
    school: 'Gale',
    description: `A full draw, then one arrow through everybody on a ${BOW.longshot.length} m line. The farther it has flown, the harder it hits: twice as hard from ${BOW.longshot.from} m on.`,
  },
  fivefold: {
    name: 'Fivefold',
    cost: 18,
    cooldown: 7.5,
    glyph: 'i-fivefold',
    school: 'Gale',
    description: `Five arrows at once in a ${BOW.fivefold.length} m fan; up to three can go into one body. They stay standing where they end, for Homeward.`,
  },
  arrowfall: {
    name: 'Arrowfall',
    cost: 28,
    cooldown: 11,
    glyph: 'i-arrowfall',
    school: 'Gale',
    description: `A volley into the sky, up to ${BOW.arrowfall.range} m away. A moment later it comes down over a wide circle, slows whoever is in it, and leaves the ground full of arrows.`,
  },
  partingshot: {
    name: 'Parting Shot',
    cost: 14,
    cooldown: 9,
    glyph: 'i-partingshot',
    school: 'Gale',
    description: `Leap ${BOW.partingshot.length} m back from the cursor and put an arrow of wind where you stood: it bursts and throws off whoever came after you.`,
  },
  homeward: {
    name: 'Homeward',
    cost: 16,
    cooldown: 9,
    glyph: 'i-homeward',
    school: 'Gale',
    description: `Every arrow of yours still standing, in the ground or in a body, flies back to you through everyone on its way. They stand for ${BOW.stands} s; each one you catch gives back a little Focus.`,
  },
  ebb: {
    name: 'Ebbstep',
    cost: 8,
    cooldown: 4,
    glyph: 'i-ebb',
    school: 'Gale',
    description: 'A quick dash of 5 m straight back, your eyes still on them. Nothing touches you on the way. The next skill you begin within 1.2 s hits a fifth harder: step out of their combo and into your own.',
  },
  // #221.
  sunwheel: {
    name: 'Sunwheel',
    cost: 18,
    cooldown: 7,
    glyph: 'i-sunwheel',
    school: 'Shield',
    description: `Throw your shield flat, up to ${SHIELD.sunwheel.range} m. It goes through everyone on its way, knocks shots out of the air, and comes back through them. Until you have it again your arm is bare: no parry, no other shield skill.`,
  },
  toll: {
    name: 'Toll',
    cost: 26,
    cooldown: 11,
    glyph: 'i-toll',
    school: 'Shield',
    description: `Lift the shield over your head and drive its rim into the ground. It rings like a bell: everyone within ${SHIELD.toll.radius} m is stunned for ${SHIELD.toll.stun} s. Slow, and seen coming.`,
  },
  breakwater: {
    name: 'Breakwater',
    cost: 10,
    cooldown: 4,
    glyph: 'i-breakwater',
    school: 'Tide',
    description: `Whirl the spear before you. For ${FAMILIES.breakwater.window} s it turns every blow and shot, and a ring of water washes everyone near you ${FAMILIES.breakwater.push} m back, to where your point reaches and they do not.`,
  },
  featherstep: {
    name: 'Featherstep',
    cost: 8,
    cooldown: 4,
    glyph: 'i-featherstep',
    school: 'Gale',
    description: `A light hop, ${BOW.featherstep.length} m straight back. Nothing touches you on the way, and you loose one arrow at them as you go. It stays standing for Homeward.`,
  },
  skyward: {
    name: 'Skyward',
    cost: 14,
    cooldown: 9,
    glyph: 'i-skyward',
    school: 'Gale',
    description: `The wind throws you ${SKYWARD.height} m up, leaning the way you run, and holds you a moment at the top. From the air Flashcut, Thunderstep, Falling Petal and Skyclap strike down at whoever you aim at, ${AIR.strikes} of them before you land. Skyclap needs no leap up there and falls at once.`,
  },
  tailwind: {
    name: 'Tailwind',
    cost: 18,
    cooldown: 18,
    glyph: 'i-tailwind',
    school: 'Gale',
    description: `For ${BOW.tailwind.seconds} s every shot looses a second arrow beside the first, and you run ${Math.round((BOW.tailwind.speed - 1) * 100)}% faster.`,
  },
  horizon: {
    name: 'The Loosed Horizon',
    cost: 0,
    cooldown: 0,
    glyph: 'i-horizon',
    school: 'Ultimate',
    description: `Ultimate (full Resonance). One great arrow of wind, ${BOW.horizon.length} m across the field. The ground opens under it and whoever it passes is thrown into the sky.`,
  },
};

/** #107: Tidal Breathing, the water path's buff: forms cost less, and each one different from the last hits harder. */
export const BREATH = { seconds: 12, cost: 0.75, flow: 0.08, most: 4, /** A form later than this after the last starts anew (s). */ rest: 5 } as const;
