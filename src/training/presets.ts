/**
 * Playstyles for the Training Grounds (#112): one click takes up the weapon and
 * fills every key and the Ultimate. Inspired by fighters from elsewhere, in our
 * own names. `combo` is one way to play it, shown when it is chosen.
 */
import { pairAllows, weaponAllows, type Difficulty, type WeaponFamily } from '../game/builds';
import { BUFF_ARTS, BUFF_SLOTS, GUARD_SLOT, OPEN_SKILLS, SKILL_ARTS, bar, defaultLoadout, isGuard, type BuffArt, type LoadoutSlot, type SkillArt, type UltimateId } from '../game/loadout';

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
  /** Q E R F Z. */
  skills: readonly SkillArt[];
  /** C. */
  guard: SkillArt;
  /** 1 2 3. */
  buffs: readonly BuffArt[];
  ultimate: UltimateId;
}

export const PLAYSTYLES: readonly Playstyle[] = [
  {
    id: 'noon', name: 'Pride of Noon', line: 'Heavy fire. Light the ground, then set it all off.', family: 'greataxe', difficulty: 2,
    skills: ['sunrend', 'faultline', 'cinderquake', 'sunfall', 'unbowed'], guard: 'parry', buffs: ['noon', 'corona'], ultimate: 'risingsun',
    combo: 'High Noon (1), then Sunrend (Q) and the fault (E) to set the ground alight; Cinderquake (R) sets off every fire near you. Unbowed (Z) when they answer.',
  },
  {
    id: 'thunder', name: 'Thunder, Then Silence', line: 'Lightning and wind. In, through, up, down, and silence.', family: 'katana', difficulty: 3,
    skills: ['flashcut', 'thunderstep', 'skyward', 'skyclap', 'silence'], guard: 'parry', buffs: ['corona'], ultimate: 'cleave',
    combo: 'Skyward (R) takes you up. Come down with Thunderstep (E): it stuns, and they carry the charge. Skyclap (F) on top, then Silence (Z) for whoever still stands. Flashcut (Q) when they run.',
  },
  {
    id: 'current', name: 'The Quiet Current', line: 'The water path. Never the same form twice.', family: 'katana', difficulty: 2,
    skills: ['tide1', 'tide7', 'tide6', 'tide10', 'tide8'], guard: 'parry', buffs: ['breath', 'corona'], ultimate: 'cleave',
    combo: 'Breathe (1), then never the same form twice: Whirlpool (R) gathers them, Waterfall Basin (Z) lands on them, Ripple Thrust (E) runs them through, and the dragon of Constant Flux (F) ends it.',
  },
  {
    id: 'rainspear', name: 'Rain and Lightning', line: 'Water, ice and lightning from the longest reach.', family: 'spear', difficulty: 2,
    skills: ['undertow', 'icicle', 'skybolt', 'stormlance', 'stormpoints'], guard: 'parry', buffs: ['corona'], ultimate: 'requiem',
    combo: 'Undertow (Q) hauls one in and wets the ground, Icicle (E) freezes it; Skybolt (R) into the ice bursts it into water, and Stormlance (F) runs through the whole pool. Thousand Points (Z) finishes them: keep the cursor on them.',
  },
  {
    id: 'plain', name: 'The Plain Mage', line: 'Zoltraak on the move, behind hexagon shields.', family: 'staff', difficulty: 1,
    skills: ['zoltraak', 'zoltrain', 'zolrain', 'zolring', 'lattice'], guard: 'mirror', buffs: ['cloister', 'mend'], ultimate: 'zolgrand',
    combo: 'Every Zoltraak that strikes writes a rune on them, up to five. Zoltraak (Q) for one, Barrage (E) for a crowd, Skyfall (R) for one who hides. At five runes: Convergence (F). It gives a Zoltraak back, so begin again. Full Resonance: the Grand Circle (T).',
  },
  {
    id: 'infinite', name: 'Red and Blue', line: 'Draw them in, throw them off, stand behind them.', family: 'runehands', difficulty: 3,
    skills: ['lodestone', 'recoil', 'elsewhere', 'chains', 'gravity'], guard: 'mirror', buffs: ['cloister', 'mend'], ultimate: 'purple',
    combo: 'Lodestone (Q) slows them and draws them in; Q again sends it off with them. Or put the cursor on the stone and cast Elsewhere (R): it is gone, and Q sets it down where you like, everyone in one heap. Chains (F) keep them there, Recoil (E) blows them away, or T: Hollow Purple through all of it.',
  },
  {
    id: 'wildfire', name: 'Burning Season', line: 'Stand still and burn everything. For many enemies.', family: 'staff', difficulty: 1,
    skills: ['wildfire', 'cyclone', 'starfall', 'cannon', 'updraft'], guard: 'mirror', buffs: ['cloister', 'mend'], ultimate: 'dawnbringer',
    combo: 'Wildfire (Q), then send the Cyclone (E) over it: a firestorm. Starfall (R) relights it; Updraft (Z) carries the flames, and you, up.',
  },
  {
    id: 'winter', name: 'Winter Court', line: 'Soak them, freeze them, burst the ice.', family: 'wand', difficulty: 2,
    skills: ['rainfall', 'frostbreak', 'icespears', 'nova', 'waterprison'], guard: 'mirror', buffs: ['cloister', 'mend'], ultimate: 'sanctum',
    combo: 'Rainfall (Q) soaks them all, Frostbreak (E) freezes them where they stand, and E again bursts the ice with them in it. Ice Spears (R) for one who got away, Frost Nova (F) when they are on you, Water Prison (Z) holds the last one still for the next round.',
  },
  {
    id: 'oath', name: 'The Oathkeeper', line: 'Hold, heal, give it back. A wall that hits.', family: 'longsword', difficulty: 1,
    skills: ['shieldrush', 'oath', 'sunder', 'hallow', 'verdict'], guard: 'tower', buffs: ['rally', 'emberbrand', 'corona'], ultimate: 'requiem',
    combo: 'Tower Guard (C) and Oath’s Answer (E) store their blows and give them back; Hallowed Ground (F) holds them with you while you heal; Verdict (Z) pins the one that matters, Sunder (R) on top.',
  },
  {
    id: 'thousand', name: 'Ten Thousand Cuts', line: 'Dash after dash, cuts left hanging behind you.', family: 'twinblades', difficulty: 3,
    skills: ['swallow', 'windshear', 'wake', 'thunderstep', 'crescendo'], guard: 'parry', buffs: ['corona', 'emberbrand'], ultimate: 'requiem',
    combo: 'Swallow Chain (Q, up to five times) builds tempo, Wake of Blades (R) goes through the place where they stand, Crescendo (Z) spends all of it.',
  },
  {
    id: 'skyhunter', name: 'The Open Sky', line: 'Fill the field with arrows, then call them all home.', family: 'bow', difficulty: 2,
    skills: ['longshot', 'fivefold', 'arrowfall', 'partingshot', 'homeward'], guard: 'parry', buffs: ['tailwind'], ultimate: 'horizon',
    combo: 'Tailwind (1), then plant arrows behind them: Arrowfall (R) on the place where they stand, Fivefold (E) through them. Now move until they are between you and your arrows, and Homeward (Z) brings all of it back through them. Parting Shot (F) when they reach you, Longshot (Q) when they run.',
  },
];

/** #215: keys that hold the first weapon's skills in a pair; the last one is the second weapon's. */
export const OWN_KEYS = 4;

/** #176, #215: two weapons together: Q E R F are the first one's skills, Z is the one the second lends. */
export const PAIRS: readonly Playstyle[] = [
  {
    id: 'blade-palm', name: 'Blade and Palm', line: 'Pull them together, then go through all of them.', family: 'katana', second: 'runehands', difficulty: 3,
    skills: ['flashcut', 'thunderstep', 'skyclap', 'silence', 'lodestone'], guard: 'parry', buffs: ['cloister', 'mend', 'corona'], ultimate: 'purple',
    combo: 'Lodestone (Z) drags them together, Thunderstep (E) through all of them, Skyclap (R) on the heap. Silence (F) for whoever still carries a charge.',
  },
  {
    id: 'stone-oath', name: 'Stone Oath', line: 'Sword in one hand, the ground in the other.', family: 'longsword', second: 'runehands', difficulty: 2,
    skills: ['sunder', 'hallow', 'verdict', 'stonebreaker', 'boulder'], guard: 'parry', buffs: ['cloister', 'mend', 'rally'], ultimate: 'sanctum',
    combo: 'Verdict (R) pins one, Boulder (Z) hits them where they stand. Hallowed Ground (E) when the others come, Stonebreaker (F) and Sunder (Q) into them.',
  },
  {
    id: 'winter-dance', name: 'Winter Dance', line: 'Fast blades over a lane of ice.', family: 'twinblades', second: 'runehands', difficulty: 3,
    skills: ['swallow', 'windshear', 'wake', 'crescendo', 'frostbreak'], guard: 'parry', buffs: ['cloister', 'mend', 'corona'], ultimate: 'dawnbringer',
    combo: 'Frostbreak (Z) freezes them in a lane, Swallow Chain (Q) dances through while they stand still, and Z again bursts the ice around them. Crescendo (F) at full tempo.',
  },
  {
    id: 'fire-season', name: 'Season of Fire', line: 'An axe on the shoulder, fire in the hand.', family: 'greataxe', second: 'runehands', difficulty: 2,
    skills: ['sunrend', 'cinderquake', 'dayarc', 'sunfall', 'wildfire'], guard: 'parry', buffs: ['cloister', 'mend', 'noon'], ultimate: 'risingsun',
    combo: 'Wildfire (Z) and Sunrend (Q) set the ground alight, Cinderquake (E) sets off every fire near you. Dayarc (R) for one who keeps away.',
  },
  {
    id: 'storm-caller', name: 'Storm Caller', line: 'The spear wets them, the hand calls the lightning.', family: 'spear', second: 'runehands', difficulty: 2,
    skills: ['undertow', 'stormlance', 'stormpoints', 'icicle', 'stormcloud'], guard: 'parry', buffs: ['cloister', 'mend', 'corona'], ultimate: 'requiem',
    combo: 'Storm Cloud (Z) over them, then Undertow (Q) hauls one in and wets the ground under it. Stormlance (E) runs through the whole pool.',
  },
  {
    id: 'silent-archer', name: 'The Silent Archer', line: 'Arrows here, and you are somewhere else.', family: 'bow', second: 'runehands', difficulty: 3,
    skills: ['longshot', 'fivefold', 'arrowfall', 'homeward', 'elsewhere'], guard: 'parry', buffs: ['cloister', 'mend', 'tailwind'], ultimate: 'horizon',
    combo: 'Arrowfall (R) and Fivefold (E) into them, Elsewhere (Z) to their other side, and Homeward (F) brings every arrow through their backs.',
  },
  {
    id: 'far-near', name: 'Far and Near', line: 'A great mage nobody can corner.', family: 'staff', second: 'runehands', difficulty: 2,
    skills: ['starfall', 'cannon', 'thunder', 'chains', 'lodestone'], guard: 'mirror', buffs: ['cloister', 'mend'], ultimate: 'purple',
    combo: 'Lodestone (Z) gathers them, Chains (F) keep them there, Starfall (Q) lands on all of them. The Solar Cannon (E) for what is left.',
  },
  {
    id: 'sleight', name: 'Sleight of Hand', line: 'Quick casts, quicker steps.', family: 'wand', second: 'runehands', difficulty: 3,
    skills: ['zoltraak', 'beam', 'rasengan', 'waterprison', 'elsewhere'], guard: 'mirror', buffs: ['cloister', 'mend'], ultimate: 'purple',
    combo: 'Water Prison (F) holds one, Elsewhere (Z) behind them, Rasengan (R) into their back. Zoltraak (Q) all the while.',
  },
  {
    id: 'three-swords', name: 'Three Swords', line: 'One blade in the hand, two more when it counts.', family: 'katana', second: 'twinblades', difficulty: 3,
    skills: ['flashcut', 'galedraw', 'skyclap', 'silence', 'swallow'], guard: 'parry', buffs: ['corona', 'emberbrand'], ultimate: 'cleave',
    combo: 'Flashcut (Q) in, Gale Draw (E) lifts them, then both longswords for Swallow Chain (Z), up to five dashes. Skyclap (R) on whoever is left.',
  },
  {
    id: 'last-word', name: 'The Last Word', line: 'Nobody runs from this katana.', family: 'katana', second: 'bow', difficulty: 3,
    skills: ['flashcut', 'thunderstep', 'galedraw', 'silence', 'longshot'], guard: 'parry', buffs: ['corona', 'tailwind'], ultimate: 'cleave',
    combo: 'Flashcut (Q) and Thunderstep (E) while they stand; when they run, Longshot (Z): the farther they got, the harder it hits.',
  },
  {
    id: 'hidden-blade', name: 'The Hidden Blade', line: 'A mage you should not walk up to.', family: 'staff', second: 'katana', difficulty: 2,
    skills: ['starfall', 'wildfire', 'cyclone', 'nova', 'flashcut'], guard: 'mirror', buffs: ['cloister', 'mend'], ultimate: 'dawnbringer',
    combo: 'Wildfire (E), and the Cyclone (R) over it. When they reach you: Frost Nova (F), and Flashcut (Z) through them and out the other side.',
  },
  {
    id: 'dawn-knight', name: 'Dawn Knight', line: 'A knight who learned one great spell.', family: 'longsword', second: 'wand', difficulty: 1,
    skills: ['sunder', 'hallow', 'verdict', 'stonebreaker', 'starfall'], guard: 'parry', buffs: ['rally', 'mend', 'cloister'], ultimate: 'sanctum',
    combo: 'Verdict (R) holds one, Starfall (Z) lands there. Hallowed Ground (E) keeps you standing while the next star comes.',
  },
];

/** Skills that are the shield's as much as the sword's. */
const SHIELD_ARTS: ReadonlySet<SkillArt> = new Set<SkillArt>(['tower', 'shieldrush', 'oath']);

const styleOf = (family: WeaponFamily): Playstyle | undefined => PLAYSTYLES.find((s) => s.family === family);

type Kit = Pick<Playstyle, 'skills' | 'guard' | 'buffs' | 'ultimate'>;

/** The ten places of the bar. */
export const barOf = (style: Kit): LoadoutSlot[] => bar(style.skills, style.guard, style.buffs);

/** Keys, buffs and Ultimate for any two weapons (#176, #215): the ready-made pair, or one put together from what each does best. */
export function pairStyle(first: WeaponFamily, second: WeaponFamily | null): Kit & { combo?: string } {
  const made = second ? PAIRS.find((p) => p.family === first && p.second === second) : styleOf(first);
  if (made) return made;
  const mine = styleOf(first);
  const other = second ? styleOf(second) : undefined;
  const skills: SkillArt[] = [];
  // The shield is down while a second weapon is carried.
  const ready = (art: SkillArt): boolean => !isGuard(art) && (second === null || !SHIELD_ARTS.has(art));
  const take = (pool: readonly SkillArt[], upTo: number, fits: (art: SkillArt) => boolean): void => {
    for (const art of pool) if (skills.length < upTo && !skills.includes(art) && ready(art) && fits(art)) skills.push(art);
  };
  const own = [...(mine?.skills ?? []), ...SKILL_ARTS];
  const knows = (art: SkillArt): boolean => weaponAllows(art, first);
  take(own, OWN_KEYS, knows);
  if (second) take([...(other?.skills ?? []), ...SKILL_ARTS], OPEN_SKILLS, (art) => weaponAllows(art, second) && !knows(art));
  // Two casting weapons know the same spells.
  take(own, OPEN_SKILLS, knows);
  const buffs = [...new Set([...(mine?.buffs ?? []), ...(other?.buffs ?? []), ...BUFF_ARTS])].filter((art) => pairAllows(art, first, second)).slice(0, BUFF_SLOTS);
  const guard = second === null && mine ? mine.guard : (defaultLoadout(first)[GUARD_SLOT] as SkillArt);
  return { skills, guard, buffs, ultimate: mine?.ultimate ?? other?.ultimate ?? 'purple' };
}
