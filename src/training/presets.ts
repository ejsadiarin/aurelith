/**
 * Playstyles for the Training Grounds (#112): one click takes up the weapon and
 * fills every key and the Ultimate. Inspired by fighters from elsewhere, in our
 * own names. `combo` is one way to play it, shown when it is chosen.
 */
import { pairAllows, weaponAllows, type Difficulty, type WeaponFamily } from '../game/builds';
import { BUFF_ARTS, BUFF_SLOTS, SKILL_ARTS, SKILL_SLOTS, type BuffArt, type SkillArt, type UltimateId } from '../game/loadout';

export interface Playstyle {
  id: string;
  name: string;
  /** What it is, in a few words. */
  line: string;
  combo: string;
  difficulty: Difficulty;
  family: WeaponFamily;
  /** #160, #176: carried beside it. */
  second?: WeaponFamily;
  /** Q E R F Z X C. */
  skills: readonly SkillArt[];
  /** 1 2 3. */
  buffs: readonly BuffArt[];
  ultimate: UltimateId;
}

export const PLAYSTYLES: readonly Playstyle[] = [
  {
    id: 'noon', name: 'Pride of Noon', line: 'Heavy fire. Light the ground, then set it all off.', family: 'greataxe', difficulty: 2,
    skills: ['sunrend', 'faultline', 'cinderquake', 'sunfall', 'dayarc', 'parry', 'unbowed'], buffs: ['noon', 'corona'], ultimate: 'risingsun',
    combo: 'High Noon (1), then Sunrend (Q) and the fault (E) to set the ground alight; Cinderquake (R) sets off every fire near you. Unbowed (C) when they answer.',
  },
  {
    id: 'thunder', name: 'Thunder, Then Silence', line: 'Lightning and wind. In, through, up, down, and silence.', family: 'katana', difficulty: 3,
    skills: ['flashcut', 'thunderstep', 'galedraw', 'skyclap', 'silence', 'parry', 'petal'], buffs: ['corona'], ultimate: 'cleave',
    combo: 'Flashcut (Q) in, Thunderstep (E) through them so they carry the charge, Gale Draw (R) lifts them, Skyclap (F) falls on them and jumps to everyone charged. End on Silence (Z).',
  },
  {
    id: 'current', name: 'The Quiet Current', line: 'The water path. Never the same form twice.', family: 'katana', difficulty: 2,
    skills: ['tide1', 'tide7', 'tide6', 'tide10', 'tide8', 'parry', 'tide11'], buffs: ['breath', 'corona'], ultimate: 'cleave',
    combo: 'Breathe (1), then never the same form twice: Whirlpool (R) gathers them, Waterfall Basin (Z) lands on them, Ripple Thrust (E) runs them through, and the dragon of Constant Flux (F) ends it.',
  },
  {
    id: 'rainspear', name: 'Rain and Lightning', line: 'Water, ice and lightning from the longest reach.', family: 'spear', difficulty: 2,
    skills: ['undertow', 'icicle', 'skybolt', 'stormlance', 'stormpoints', 'parry', 'heron'], buffs: ['corona'], ultimate: 'requiem',
    combo: 'Undertow (Q) hauls one in and wets the ground, Icicle (E) freezes it; Skybolt (R) into the ice bursts it into water, and Stormlance (F) runs through the whole pool. Thousand Points (Z) finishes them: keep the cursor on them.',
  },
  {
    id: 'plain', name: 'The Plain Mage', line: 'Zoltraak on the move, behind hexagon shields.', family: 'staff', difficulty: 1,
    skills: ['zoltraak', 'zoltrain', 'zolrain', 'mirror', 'lattice', 'veil', 'zolring'], buffs: ['cloister', 'mend'], ultimate: 'zolgrand',
    combo: 'Every Zoltraak that strikes writes a rune on them, up to five. Zoltraak (Q) for one, Barrage (E) for a crowd, Skyfall (R) for one who hides. At five runes: Convergence (C). It gives a Zoltraak back, so begin again. Full Resonance: the Grand Circle (T).',
  },
  {
    id: 'infinite', name: 'Red and Blue', line: 'Draw them in, throw them off, stand behind them.', family: 'runehands', difficulty: 3,
    skills: ['lodestone', 'recoil', 'elsewhere', 'chains', 'rasengan', 'mirror', 'gravity'], buffs: ['cloister', 'mend'], ultimate: 'purple',
    combo: 'Lodestone (Q) slows them and draws them in; Q again sends it off with them. Or put the cursor on the stone and cast Elsewhere (R): it is gone, and Q sets it down where you like, everyone in one heap. Chains (F) keep them there, Recoil (E) blows them away, or T: Hollow Purple through all of it.',
  },
  {
    id: 'wildfire', name: 'Burning Season', line: 'Stand still and burn everything. For many enemies.', family: 'staff', difficulty: 1,
    skills: ['wildfire', 'cyclone', 'starfall', 'cannon', 'updraft', 'mirror', 'beam'], buffs: ['cloister', 'mend'], ultimate: 'dawnbringer',
    combo: 'Wildfire (Q), then send the Cyclone (E) over it: a firestorm. Starfall (R) relights it; Updraft (Z) carries the flames, and you, up.',
  },
  {
    id: 'winter', name: 'Winter Court', line: 'Soak them, freeze them, burst the ice.', family: 'wand', difficulty: 2,
    skills: ['rainfall', 'frostbreak', 'icespears', 'nova', 'riptide', 'mirror', 'waterprison'], buffs: ['cloister', 'mend'], ultimate: 'sanctum',
    combo: 'Rainfall (Q) soaks them all, Frostbreak (E) freezes them where they stand, and E again bursts the ice with them in it. Ice Spears (R) for one who got away, Frost Nova (F) when they are on you, Riptide (Z) carries them off. Water Prison (C) holds the last one still for the next round.',
  },
  {
    id: 'oath', name: 'The Oathkeeper', line: 'Hold, heal, give it back. A wall that hits.', family: 'longsword', difficulty: 1,
    skills: ['shieldrush', 'oath', 'sunder', 'hallow', 'verdict', 'parry', 'tower'], buffs: ['rally', 'emberbrand', 'corona'], ultimate: 'requiem',
    combo: 'Tower Guard (C) and Oath’s Answer (E) store their blows and give them back; Hallowed Ground (F) holds them with you while you heal; Verdict (Z) pins the one that matters, Sunder (R) on top.',
  },
  {
    id: 'thousand', name: 'Ten Thousand Cuts', line: 'Dash after dash, cuts left hanging behind you.', family: 'twinblades', difficulty: 3,
    skills: ['swallow', 'windshear', 'wake', 'hundredfold', 'thunderstep', 'parry', 'crescendo'], buffs: ['corona', 'emberbrand'], ultimate: 'requiem',
    combo: 'Swallow Chain (Q, up to five times) builds tempo, Wake of Blades (R) goes through the place where they stand, Crescendo (C) spends all of it.',
  },
];

/** Keys that hold the first weapon's skills in a pair; the rest are the second one's. */
export const OWN_KEYS = 3;

/** #176: two weapons together: Q E R are the first one's skills, F Z X C the second one's. */
export const PAIRS: readonly Playstyle[] = [
  {
    id: 'blade-palm', name: 'Blade and Palm', line: 'Cut them, pull them in, throw them off.', family: 'katana', second: 'runehands', difficulty: 3,
    skills: ['flashcut', 'skyclap', 'silence', 'lodestone', 'recoil', 'elsewhere', 'chainbolt'], buffs: ['cloister', 'mend', 'corona'], ultimate: 'purple',
    combo: 'Lodestone (F) drags them together, Flashcut (Q) goes through all of them, Recoil (Z) throws off whoever is left. Elsewhere (X) puts you behind one who runs.',
  },
  {
    id: 'stone-oath', name: 'Stone Oath', line: 'Sword in one hand, the ground in the other.', family: 'longsword', second: 'runehands', difficulty: 2,
    skills: ['sunder', 'hallow', 'verdict', 'boulder', 'upheaval', 'lattice', 'waterprison'], buffs: ['cloister', 'mend', 'rally'], ultimate: 'sanctum',
    combo: 'Water Prison (C) holds one, Boulder (F) hits it. Upheaval (Z) throws them up, Verdict (R) pins the one that lands. Halo Lattice (X) when they shoot.',
  },
  {
    id: 'winter-dance', name: 'Winter Dance', line: 'Fast blades over water and ice.', family: 'twinblades', second: 'runehands', difficulty: 3,
    skills: ['swallow', 'windshear', 'wake', 'riptide', 'icespears', 'rainfall', 'glacier'], buffs: ['cloister', 'mend', 'corona'], ultimate: 'dawnbringer',
    combo: 'Rainfall (X) soaks them, Ice Spears (Z) freeze the pool, Swallow Chain (Q) dances through while they stand still. Watch the left blade turn over as that hand casts.',
  },
  {
    id: 'fire-season', name: 'Season of Fire', line: 'An axe on the shoulder, fire in the hand.', family: 'greataxe', second: 'runehands', difficulty: 2,
    skills: ['sunrend', 'cinderquake', 'dayarc', 'wildfire', 'cyclone', 'updraft', 'starfall'], buffs: ['cloister', 'mend', 'noon'], ultimate: 'risingsun',
    combo: 'Wildfire (F), then the Cyclone (Z) over it: a firestorm. Cinderquake (E) sets off every fire near you. Updraft (X) carries the flames up.',
  },
  {
    id: 'storm-caller', name: 'Storm Caller', line: 'The spear wets them, the hand calls the lightning.', family: 'spear', second: 'runehands', difficulty: 2,
    skills: ['undertow', 'stormlance', 'stormpoints', 'stormcloud', 'chainbolt', 'nova', 'thunder'], buffs: ['cloister', 'mend', 'corona'], ultimate: 'requiem',
    combo: 'Undertow (Q) hauls one in and wets the ground. Storm Cloud (F) over it, then Chain Bolt (Z) jumps to everyone who is wet. Frost Nova (X) if they get close.',
  },
  {
    id: 'silent-archer', name: 'The Silent Archer', line: 'Arrows with the left hand, white light with the right.', family: 'bow', second: 'runehands', difficulty: 2,
    skills: ['zoltraak', 'zoltrain', 'zolrain', 'elsewhere', 'lodestone', 'recoil', 'mirror'], buffs: ['cloister', 'mend'], ultimate: 'zolgrand',
    combo: 'The bow has no skills of its own, so every key is the hands’. Shoot, tap Zoltraak (Q) between arrows, and be Elsewhere (F) when they reach you.',
  },
  {
    id: 'far-near', name: 'Far and Near', line: 'A great mage nobody can corner.', family: 'staff', second: 'runehands', difficulty: 2,
    skills: ['starfall', 'cannon', 'thunder', 'lodestone', 'recoil', 'elsewhere', 'chains'], buffs: ['cloister', 'mend'], ultimate: 'purple',
    combo: 'Lodestone (F) gathers them, Starfall (Q) lands on all of them. Recoil (Z) or Elsewhere (X) when they come close.',
  },
  {
    id: 'sleight', name: 'Sleight of Hand', line: 'Quick casts, quicker steps.', family: 'wand', second: 'runehands', difficulty: 3,
    skills: ['zoltraak', 'beam', 'rasengan', 'lodestone', 'recoil', 'elsewhere', 'waterprison'], buffs: ['cloister', 'mend'], ultimate: 'purple',
    combo: 'Elsewhere (X) behind them, Rasengan (R) into their back, Recoil (Z) to be rid of the rest.',
  },
  {
    id: 'wind-ember', name: 'Wind and Ember', line: 'Light cuts, then the axe comes off the back.', family: 'katana', second: 'greataxe', difficulty: 3,
    skills: ['flashcut', 'thunderstep', 'galedraw', 'sunrend', 'cinderquake', 'faultline', 'sunfall'], buffs: ['corona', 'noon'], ultimate: 'cleave',
    combo: 'Flashcut (Q) in, Gale Draw (R) lifts them, Sunfall (C) lands on them. Weapons still change hands here.',
  },
  {
    id: 'tide-flame', name: 'Tide and Flame', line: 'The spear drags them near, the staff burns the place.', family: 'staff', second: 'spear', difficulty: 2,
    skills: ['starfall', 'wildfire', 'cyclone', 'undertow', 'icicle', 'stormlance', 'stormpoints'], buffs: ['cloister', 'mend'], ultimate: 'dawnbringer',
    combo: 'Undertow (F) hauls them in, Starfall (Q) burns the spot. Weapons still change hands here.',
  },
  {
    id: 'dawn-knight', name: 'Dawn Knight', line: 'A knight who learned a few great spells.', family: 'longsword', second: 'staff', difficulty: 1,
    skills: ['sunder', 'hallow', 'verdict', 'starfall', 'cannon', 'bastion', 'nova'], buffs: ['rally', 'mend', 'cloister'], ultimate: 'sanctum',
    combo: 'Hallowed Ground (E) holds them, Starfall (F) lands there. Bastion (X) buys time for the Solar Cannon (Z). Weapons still change hands here.',
  },
];

/** Skills that are the shield's as much as the sword's. */
const SHIELD_ARTS: ReadonlySet<SkillArt> = new Set<SkillArt>(['tower', 'shieldrush', 'oath']);

const styleOf = (family: WeaponFamily): Playstyle | undefined => PLAYSTYLES.find((s) => s.family === family);

/** Keys, buffs and Ultimate for any two weapons (#176): the ready-made pair, or one put together from what each does best. */
export function pairStyle(first: WeaponFamily, second: WeaponFamily | null): Pick<Playstyle, 'skills' | 'buffs' | 'ultimate'> & { combo?: string } {
  const made = second ? PAIRS.find((p) => p.family === first && p.second === second) : styleOf(first);
  if (made) return made;
  const mine = styleOf(first);
  const other = second ? styleOf(second) : undefined;
  const skills: SkillArt[] = [];
  const take = (pool: readonly SkillArt[], upTo: number, fits: (art: SkillArt) => boolean): void => {
    for (const art of pool) if (skills.length < upTo && !skills.includes(art) && fits(art)) skills.push(art);
  };
  // The shield is down while a second weapon is carried.
  const noShield = (art: SkillArt): boolean => second === null || !SHIELD_ARTS.has(art);
  take([...(mine?.skills ?? []), ...SKILL_ARTS], OWN_KEYS, (art) => weaponAllows(art, first) && noShield(art));
  if (second) {
    const lent = (art: SkillArt): boolean => weaponAllows(art, second) && !weaponAllows(art, first) && noShield(art);
    take([...(other?.skills ?? []), ...SKILL_ARTS], SKILL_SLOTS, lent);
    // Two casting weapons know the same spells: the second one's favourites then.
    take([...(other?.skills ?? []), ...(mine?.skills ?? []), ...SKILL_ARTS], SKILL_SLOTS, (art) => pairAllows(art, first, second) && noShield(art));
  }
  const buffs = [...new Set([...(mine?.buffs ?? []), ...(other?.buffs ?? []), ...BUFF_ARTS])].filter((art) => pairAllows(art, first, second)).slice(0, BUFF_SLOTS);
  return { skills, buffs, ultimate: mine?.ultimate ?? other?.ultimate ?? 'purple' };
}
