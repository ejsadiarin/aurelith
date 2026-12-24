/**
 * Playstyles for the Training Grounds (#112): one click takes up the weapon and
 * fills every key and the Ultimate. Inspired by fighters from elsewhere, in our
 * own names. `combo` is one way to play it, shown when it is chosen.
 */
import type { Difficulty, WeaponFamily } from '../game/builds';
import type { BuffArt, SkillArt, UltimateId } from '../game/loadout';

export interface Playstyle {
  id: string;
  name: string;
  /** What it is, in a few words. */
  line: string;
  combo: string;
  difficulty: Difficulty;
  family: WeaponFamily;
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
    skills: ['zoltraak', 'zoltrain', 'zolrain', 'mirror', 'lattice', 'cloister', 'legion'], buffs: ['ward', 'mend'], ultimate: 'zolgrand',
    combo: 'Zoltraak (Q): tap it, or hold for the long shot. The barrage (E) for one who stands, Skyfall (R) for one who hides. A small pane (F), a wall (Z) or a dome (X). Full Resonance: the Grand Circle (T).',
  },
  {
    id: 'infinite', name: 'Red and Blue', line: 'Draw them in, throw them off, stand behind them.', family: 'runehands', difficulty: 3,
    skills: ['lodestone', 'recoil', 'elsewhere', 'chains', 'rasengan', 'mirror', 'cloister'], buffs: ['ward', 'mend'], ultimate: 'purple',
    combo: 'Lodestone (Q) drags them together, Chains (F) keep them there, Elsewhere (R) puts you where they all stand in one line, then T: Hollow Purple through all of it. Recoil (E) when they get close.',
  },
  {
    id: 'wildfire', name: 'Burning Season', line: 'Stand still and burn everything. For many enemies.', family: 'staff', difficulty: 1,
    skills: ['wildfire', 'cyclone', 'starfall', 'cannon', 'updraft', 'mirror', 'beam'], buffs: ['ward', 'mend'], ultimate: 'dawnbringer',
    combo: 'Wildfire (Q), then send the Cyclone (E) over it: a firestorm. Starfall (R) relights it; Updraft (Z) carries the flames, and you, up.',
  },
  {
    id: 'winter', name: 'Winter Court', line: 'Quick water and ice that holds. For one opponent.', family: 'wand', difficulty: 2,
    skills: ['rainfall', 'icespears', 'riptide', 'nova', 'glacier', 'mirror', 'waterprison'], buffs: ['ward', 'mend'], ultimate: 'sanctum',
    combo: 'Rainfall (Q) soaks them all, Ice Spears (E) freeze the pool they stand in, Riptide (R) breaks over the rest. Glacier (Z) is your wall.',
  },
  {
    id: 'oath', name: 'The Oathkeeper', line: 'Hold, heal, give it back. A wall that hits.', family: 'longsword', difficulty: 1,
    skills: ['shieldrush', 'oath', 'sunder', 'hallow', 'verdict', 'parry', 'tower'], buffs: ['rally', 'emberbrand', 'corona'], ultimate: 'requiem',
    combo: 'Tower Guard (C) and Oath’s Answer (E) store their blows and give them back; Hallowed Ground (F) holds them with you while you heal; Verdict (Z) pins the one that matters, Sunder (R) on top.',
  },
  {
    id: 'thousand', name: 'Ten Thousand Cuts', line: 'Dash after dash, cuts left hanging behind you.', family: 'twinblades', difficulty: 3,
    skills: ['swallow', 'windshear', 'wake', 'hundredfold', 'thunderstep', 'parry', 'crescendo'], buffs: ['corona', 'emberbrand'], ultimate: 'requiem',
    combo: 'Swallow Chain (Q, up to five times) builds tempo, Wake of Blades (R, twice) crosses the place where they stand, Crescendo (C) spends all of it.',
  },
];
