/**
 * Playstyles for the Training Grounds (#112): one click takes up the weapon and
 * fills every key and the Ultimate. Inspired by fighters from elsewhere, in our
 * own names. `combo` is one way to play it, shown when it is chosen.
 */
import type { ActionId } from '../core/bindings';
import { pairAllows, weaponAllows, type Beside, type Difficulty, type WeaponFamily } from '../game/builds';
import { BUFF_ARTS, BUFF_SLOTS, GUARD_SLOT, OPEN_SKILLS, SKILL_ARTS, bar, defaultLoadout, isGuard, lentKeys, type BuffArt, type LoadoutSlot, type SkillArt, type UltimateId } from '../game/loadout';

export interface Playstyle {
  id: string;
  name: string;
  /** What it is, in a few words. */
  line: string;
  /** Names its keys by action, `{skill4}`: `toldKeys` puts in the player's own. */
  combo: string;
  difficulty: Difficulty;
  family: WeaponFamily;
  /** #160, #176, #221: carried beside it. */
  second?: Beside;
  /** On Q E R 1 2. */
  skills: readonly SkillArt[];
  /** On F. */
  guard: SkillArt;
  /** On 3 4 5. */
  buffs: readonly BuffArt[];
  ultimate: UltimateId;
}

export const PLAYSTYLES: readonly Playstyle[] = [
  {
    id: 'noon', name: 'Pride of Noon', line: 'Heavy fire. Light the ground, then set it all off.', family: 'greataxe', difficulty: 2,
    skills: ['sunrend', 'faultline', 'cinderquake', 'sunfall', 'dayarc'], guard: 'unbowed', buffs: ['noon', 'corona'], ultimate: 'risingsun',
    combo: 'High Noon ({buff1}), then Sunrend ({skill1}) and the fault ({skill2}) to set the ground alight; Cinderquake ({skill3}) sets off every fire near you. Day’s Arc ({skill5}) for one who runs. Unbowed ({skill7}) when they answer.',
  },
  {
    id: 'thunder', name: 'Thunder, Then Silence', line: 'Lightning and wind. In, through, up, down, and silence.', family: 'katana', difficulty: 3,
    skills: ['flashcut', 'thunderstep', 'skyward', 'skyclap', 'silence'], guard: 'ebb', buffs: ['corona'], ultimate: 'cleave',
    combo: 'Skyward ({skill3}) takes you up. Come down with Thunderstep ({skill2}): it stuns, and they carry the charge. Skyclap ({skill4}) on top, then Silence ({skill5}) for whoever still stands. Flashcut ({skill1}) when they run.',
  },
  {
    id: 'current', name: 'The Quiet Current', line: 'The water path. Never the same form twice.', family: 'katana', difficulty: 2,
    skills: ['tide1', 'tide7', 'tide6', 'tide10', 'tide8'], guard: 'ebb', buffs: ['breath', 'corona'], ultimate: 'cleave',
    combo: 'Breathe ({buff1}), then never the same form twice: Whirlpool ({skill3}) gathers them, Waterfall Basin ({skill5}) lands on them, Ripple Thrust ({skill2}) runs them through, and the dragon of Constant Flux ({skill4}) ends it.',
  },
  {
    id: 'rainspear', name: 'Rain and Lightning', line: 'Water, ice and lightning from the longest reach.', family: 'spear', difficulty: 2,
    skills: ['undertow', 'icicle', 'skybolt', 'stormlance', 'stormpoints'], guard: 'breakwater', buffs: ['corona'], ultimate: 'requiem',
    combo: 'Undertow ({skill1}) hauls one in and wets the ground, Icicle ({skill2}) freezes it; Skybolt ({skill3}) into the ice bursts it into water, and Stormlance ({skill4}) runs through the whole pool. Thousand Points ({skill5}) finishes them: keep the cursor on them.',
  },
  {
    id: 'plain', name: 'The Plain Mage', line: 'Zoltraak on the move, behind hexagon shields.', family: 'staff', difficulty: 1,
    skills: ['zoltraak', 'zoltrain', 'zolrain', 'zolring', 'cloister'], guard: 'mirror', buffs: ['mend'], ultimate: 'zolgrand',
    combo: 'Every Zoltraak that strikes writes a rune on them, up to five. Zoltraak ({skill1}) for one, Barrage ({skill2}) for a crowd, Skyfall ({skill3}) for one who hides. At five runes: Convergence ({skill4}). Cloister ({skill5}) when they get close. It gives a Zoltraak back, so begin again. Full Resonance: the Grand Circle ({ultimate}).',
  },
  {
    id: 'infinite', name: 'Red and Blue', line: 'Draw them in, throw them off, stand behind them.', family: 'runehands', difficulty: 3,
    skills: ['lodestone', 'recoil', 'elsewhere', 'chains', 'gravity'], guard: 'mirror', buffs: ['mend'], ultimate: 'purple',
    combo: 'Lodestone ({skill1}) slows them and draws them in; {skill1} again sends it off with them. Or put the cursor on the stone and cast Elsewhere ({skill3}): it is gone, and {skill1} sets it down where you like, everyone in one heap. Chains ({skill4}) keep them there, Recoil ({skill2}) blows them away, or {ultimate}: Hollow Purple through all of it.',
  },
  {
    id: 'wildfire', name: 'Burning Season', line: 'Stand still and burn everything. For many enemies.', family: 'staff', difficulty: 1,
    skills: ['wildfire', 'cyclone', 'starfall', 'cannon', 'updraft'], guard: 'mirror', buffs: ['mend'], ultimate: 'dawnbringer',
    combo: 'Wildfire ({skill1}), then send the Cyclone ({skill2}) over it: a firestorm. Starfall ({skill3}) relights it; Updraft ({skill5}) carries the flames, and you, up.',
  },
  {
    id: 'winter', name: 'Winter Court', line: 'Soak them, freeze them, burst the ice.', family: 'wand', difficulty: 2,
    skills: ['rainfall', 'frostbreak', 'icespears', 'nova', 'waterprison'], guard: 'mirror', buffs: ['mend'], ultimate: 'sanctum',
    combo: 'Rainfall ({skill1}) soaks them all, Frostbreak ({skill2}) freezes them where they stand, and {skill2} again bursts the ice with them in it. Ice Spears ({skill3}) for one who got away, Frost Nova ({skill4}) when they are on you, Water Prison ({skill5}) holds the last one still for the next round.',
  },
  {
    id: 'oath', name: 'The Oathkeeper', line: 'Behind the shield, through them, and the sword after it.', family: 'longsword', second: 'shield', difficulty: 1,
    skills: ['shieldrush', 'toll', 'sunder', 'hallow', 'verdict'], guard: 'parry', buffs: ['rally', 'emberbrand', 'corona'], ultimate: 'requiem',
    combo: 'Shield Rush ({skill1}) into them, Toll ({skill2}) stuns everyone round you. Verdict ({skill5}) pins the one that matters, Sunder ({skill3}) on top. Hold Parry ({skill7}): met just in time, whoever struck is stunned too. Hallowed Ground ({skill4}) keeps you standing.',
  },
  {
    id: 'thrownsun', name: 'The Thrown Sun', line: 'The shield goes out, and comes back through them.', family: 'longsword', second: 'shield', difficulty: 2,
    skills: ['sunwheel', 'tower', 'sunder', 'stonebreaker', 'verdict'], guard: 'parry', buffs: ['rally', 'emberbrand', 'corona'], ultimate: 'requiem',
    combo: 'Sunwheel ({skill1}) hits them going and coming, and knocks shots out of the air. Stand so that it comes back through them. Until it does, you have no shield. Tower Guard ({skill2}) takes what they have; let go and it throws them off. Verdict ({skill5}), then Sunder ({skill3}).',
  },
  {
    id: 'thousand', name: 'Ten Thousand Cuts', line: 'Dash after dash, cuts left hanging behind you.', family: 'twinblades', difficulty: 3,
    skills: ['swallow', 'windshear', 'wake', 'thunderstep', 'crescendo'], guard: 'ebb', buffs: ['corona', 'emberbrand'], ultimate: 'requiem',
    combo: 'Swallow Chain ({skill1}, up to five times) builds tempo, Wake of Blades ({skill3}) goes through the place where they stand, Crescendo ({skill5}) spends all of it.',
  },
  {
    id: 'skyhunter', name: 'The Open Sky', line: 'Fill the field with arrows, then call them all home.', family: 'bow', difficulty: 2,
    skills: ['longshot', 'fivefold', 'arrowfall', 'partingshot', 'homeward'], guard: 'featherstep', buffs: ['tailwind'], ultimate: 'horizon',
    combo: 'Tailwind ({buff1}), then plant arrows behind them: Arrowfall ({skill3}) on the place where they stand, Fivefold ({skill2}) through them. Now move until they are between you and your arrows, and Homeward ({skill5}) brings all of it back through them. Featherstep ({skill7}) or Parting Shot ({skill4}) when they reach you, Longshot ({skill1}) when they run.',
  },
];

/** #215: keys that hold the first weapon's skills in a pair; the last one is the second weapon's. */
export const OWN_KEYS = 4;

/** #176, #215: two weapons together: Q E R F are the first one's skills, Z is the one the second lends. */
export const PAIRS: readonly Playstyle[] = [
  {
    id: 'blade-palm', name: 'Blade and Palm', line: 'Pull them together, then go through all of them.', family: 'katana', second: 'runehands', difficulty: 3,
    skills: ['flashcut', 'thunderstep', 'skyclap', 'silence', 'lodestone'], guard: 'ebb', buffs: ['mend', 'corona'], ultimate: 'purple',
    combo: 'Lodestone ({skill5}) drags them together, Thunderstep ({skill2}) through all of them, Skyclap ({skill3}) on the heap. Silence ({skill4}) for whoever still carries a charge.',
  },
  {
    id: 'stone-oath', name: 'Stone Oath', line: 'Sword in one hand, the ground in the other.', family: 'longsword', second: 'runehands', difficulty: 2,
    skills: ['sunder', 'hallow', 'verdict', 'stonebreaker', 'boulder'], guard: 'oath', buffs: ['mend', 'rally'], ultimate: 'sanctum',
    combo: 'Verdict ({skill3}) pins one, Boulder ({skill5}) hits them where they stand. Hallowed Ground ({skill2}) when the others come, Stonebreaker ({skill4}) and Sunder ({skill1}) into them.',
  },
  {
    id: 'winter-dance', name: 'Winter Dance', line: 'Fast blades over a lane of ice.', family: 'twinblades', second: 'runehands', difficulty: 3,
    skills: ['swallow', 'windshear', 'wake', 'crescendo', 'frostbreak'], guard: 'ebb', buffs: ['mend', 'corona'], ultimate: 'dawnbringer',
    combo: 'Frostbreak ({skill5}) freezes them in a lane, Swallow Chain ({skill1}) dances through while they stand still, and {skill5} again bursts the ice around them. Crescendo ({skill4}) at full tempo.',
  },
  {
    id: 'fire-season', name: 'Season of Fire', line: 'An axe on the shoulder, fire in the hand.', family: 'greataxe', second: 'runehands', difficulty: 2,
    skills: ['sunrend', 'cinderquake', 'dayarc', 'sunfall', 'wildfire'], guard: 'unbowed', buffs: ['mend', 'noon'], ultimate: 'risingsun',
    combo: 'Wildfire ({skill5}) and Sunrend ({skill1}) set the ground alight, Cinderquake ({skill2}) sets off every fire near you. Dayarc ({skill3}) for one who keeps away.',
  },
  {
    id: 'storm-caller', name: 'Storm Caller', line: 'The spear wets them, the hand calls the lightning.', family: 'spear', second: 'runehands', difficulty: 2,
    skills: ['undertow', 'stormlance', 'stormpoints', 'icicle', 'stormcloud'], guard: 'breakwater', buffs: ['mend', 'corona'], ultimate: 'requiem',
    combo: 'Storm Cloud ({skill5}) over them, then Undertow ({skill1}) hauls one in and wets the ground under it. Stormlance ({skill2}) runs through the whole pool.',
  },
  {
    id: 'silent-archer', name: 'The Silent Archer', line: 'Arrows here, and you are somewhere else.', family: 'bow', second: 'runehands', difficulty: 3,
    skills: ['longshot', 'fivefold', 'arrowfall', 'homeward', 'elsewhere'], guard: 'featherstep', buffs: ['mend', 'tailwind'], ultimate: 'horizon',
    combo: 'Arrowfall ({skill3}) and Fivefold ({skill2}) into them, Elsewhere ({skill5}) to their other side, and Homeward ({skill4}) brings every arrow through their backs.',
  },
  {
    id: 'far-near', name: 'Far and Near', line: 'A great mage nobody can corner.', family: 'staff', second: 'runehands', difficulty: 2,
    skills: ['starfall', 'cannon', 'thunder', 'chains', 'lodestone'], guard: 'mirror', buffs: ['mend'], ultimate: 'purple',
    combo: 'Lodestone ({skill5}) gathers them, Chains ({skill4}) keep them there, Starfall ({skill1}) lands on all of them. The Solar Cannon ({skill2}) for what is left.',
  },
  {
    id: 'sleight', name: 'Sleight of Hand', line: 'Quick casts, quicker steps.', family: 'wand', second: 'runehands', difficulty: 3,
    skills: ['zoltraak', 'beam', 'rasengan', 'waterprison', 'elsewhere'], guard: 'mirror', buffs: ['mend'], ultimate: 'purple',
    combo: 'Water Prison ({skill4}) holds one, Elsewhere ({skill5}) behind them, Rasengan ({skill3}) into their back. Zoltraak ({skill1}) all the while.',
  },
  {
    id: 'three-swords', name: 'Three Swords', line: 'One blade in the hand, two more when it counts.', family: 'katana', second: 'twinblades', difficulty: 3,
    skills: ['flashcut', 'galedraw', 'skyclap', 'silence', 'swallow'], guard: 'ebb', buffs: ['corona', 'emberbrand'], ultimate: 'cleave',
    combo: 'Flashcut ({skill1}) in, Gale Draw ({skill2}) lifts them, then both longswords for Swallow Chain ({skill5}), up to five dashes. Skyclap ({skill3}) on whoever is left.',
  },
  {
    id: 'last-word', name: 'The Last Word', line: 'Nobody runs from this katana.', family: 'katana', second: 'bow', difficulty: 3,
    skills: ['flashcut', 'thunderstep', 'galedraw', 'silence', 'longshot'], guard: 'ebb', buffs: ['corona', 'tailwind'], ultimate: 'cleave',
    combo: 'Flashcut ({skill1}) and Thunderstep ({skill2}) while they stand; when they run, Longshot ({skill5}): the farther they got, the harder it hits.',
  },
  {
    id: 'hidden-blade', name: 'The Hidden Blade', line: 'A mage you should not walk up to.', family: 'staff', second: 'katana', difficulty: 2,
    skills: ['starfall', 'wildfire', 'cyclone', 'nova', 'flashcut'], guard: 'mirror', buffs: ['mend'], ultimate: 'dawnbringer',
    combo: 'Wildfire ({skill2}), and the Cyclone ({skill3}) over it. When they reach you: Frost Nova ({skill4}), and Flashcut ({skill5}) through them and out the other side.',
  },
  {
    id: 'dawn-knight', name: 'Dawn Knight', line: 'A knight who learned one great spell.', family: 'longsword', second: 'wand', difficulty: 1,
    skills: ['sunder', 'hallow', 'verdict', 'stonebreaker', 'starfall'], guard: 'oath', buffs: ['rally', 'mend'], ultimate: 'sanctum',
    combo: 'Verdict ({skill3}) holds one, Starfall ({skill5}) lands there. Hallowed Ground ({skill2}) keeps you standing while the next star comes.',
  },
];

const styleOf = (family: WeaponFamily, second?: Beside): Playstyle | undefined => PLAYSTYLES.find((s) => s.family === family && s.second === second);

type Kit = Pick<Playstyle, 'skills' | 'guard' | 'buffs' | 'ultimate'>;

/** A text with the keys of its actions put in. */
export const toldKeys = (text: string, keyOf: (action: ActionId) => string): string => text.replace(/\{(\w+)\}/g, (_, action: string) => keyOf(action as ActionId));

/** The ten places of the bar. */
export const barOf = (style: Kit): LoadoutSlot[] => bar(style.skills, style.guard, style.buffs);

/** Keys, buffs and Ultimate for any two weapons (#176, #215): the ready-made pair, or one put together from what each does best. */
export function pairStyle(first: WeaponFamily, second: Beside | null): Kit & { combo?: string } {
  const made = PAIRS.find((p) => p.family === first && p.second === second) ?? styleOf(first, second ?? undefined);
  if (made) return made;
  // A longsword's own style has a shield; without one its other skills fill the keys.
  const mine = styleOf(first) ?? styleOf(first, 'shield');
  const other = second && second !== 'shield' ? styleOf(second) : undefined;
  const skills: SkillArt[] = [];
  const take = (pool: readonly SkillArt[], upTo: number, fits: (art: SkillArt) => boolean): void => {
    for (const art of pool) if (skills.length < upTo && !skills.includes(art) && !isGuard(art) && fits(art)) skills.push(art);
  };
  const own = [...(mine?.skills ?? []), ...SKILL_ARTS];
  const knows = (art: SkillArt): boolean => weaponAllows(art, first);
  take(own, OPEN_SKILLS - (second ? lentKeys(second) : 1), knows);
  if (second) take([...(other?.skills ?? []), ...SKILL_ARTS], OPEN_SKILLS, (art) => !knows(art) && pairAllows(art, first, second));
  // Two casting weapons know the same spells.
  take(own, OPEN_SKILLS, knows);
  const buffs = [...new Set([...(mine?.buffs ?? []), ...(other?.buffs ?? []), ...BUFF_ARTS])].filter((art) => pairAllows(art, first, second)).slice(0, BUFF_SLOTS);
  const guard = (defaultLoadout(first, second)[GUARD_SLOT] as SkillArt);
  return { skills, guard, buffs, ultimate: mine?.ultimate ?? other?.ultimate ?? 'purple' };
}
