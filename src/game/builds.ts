/**
 * No classes (#80): what is equipped decides the basics, stats and usable arts.
 * Pure data and rules, unit-tested; docs/COMBAT_DESIGN.md §1–2.
 */
import type { ClassId, SpellId } from './types';

export type WeaponFamily =
  | 'katana' | 'longsword' | 'twinblades' | 'greataxe' | 'spear'
  | 'staff' | 'wand' | 'runehands' | 'bow';

export type School = 'solar' | 'tide' | 'frost' | 'storm' | 'light' | 'dark' | 'void' | 'gale' | 'stone';

export type ArmourWeight = 'light' | 'medium' | 'heavy';

export const SCHOOLS: readonly School[] = ['solar', 'tide', 'frost', 'storm', 'light', 'dark', 'void', 'gale', 'stone'];

export const SCHOOL_NAMES: Record<School, string> = {
  solar: 'Solar', tide: 'Tide', frost: 'Frost', storm: 'Storm', light: 'Light', dark: 'Dark', void: 'Void', gale: 'Gale', stone: 'Stone',
};

/** `families`: only these blades (#83); without it any blade will do. */
export type ArtRequirement = { kind: 'free' } | /** #97: any weapon that casts, whatever the raiment's schools. */ { kind: 'magic' } | { kind: 'blade'; families?: readonly WeaponFamily[] } | { kind: 'spell'; school: School } | /** #221: a shield on the arm. */ { kind: 'shield' } | /** #104: a blade or magic: the swing does not suit a bow. */ { kind: 'armed' };

const free: ArtRequirement = { kind: 'free' };
const blade: ArtRequirement = { kind: 'blade' };
const only = (...families: WeaponFamily[]): ArtRequirement => ({ kind: 'blade', families });
const shield: ArtRequirement = { kind: 'shield' };
const armed: ArtRequirement = { kind: 'armed' };
const magic: ArtRequirement = { kind: 'magic' };
const spell = (school: School): ArtRequirement => ({ kind: 'spell', school });

export const ART_REQUIREMENT: Record<SpellId, ArtRequirement> = {
  bolt: free,
  step: free,
  breath: only('katana', 'spear'),
  cleave: blade,
  moonfang: blade,
  hundredfold: only('katana', 'twinblades'),
  corona: blade,
  requiem: blade,
  starfall: spell('solar'),
  beam: spell('solar'),
  cannon: spell('solar'),
  dawnbringer: spell('solar'),
  nova: spell('frost'),
  thunder: spell('storm'),
  mend: spell('light'),
  chains: spell('light'),
  sanctum: spell('light'),
  purple: spell('void'),
  gravity: spell('void'),
  zoltraak: spell('void'),
  rasengan: spell('gale'),
  bastion: spell('stone'),
  flashcut: only('katana'),
  stillwater: only('katana'),
  petal: only('katana'),
  reed: only('katana'),
  shieldrush: shield,
  oath: only('longsword'),
  sunder: only('longsword'),
  rally: only('longsword'),
  // #221: the shield's, beside any one-handed weapon.
  parry: shield,
  mirror: magic,
  tower: shield,
  sunwheel: shield,
  toll: shield,
  breakwater: only('spear'),
  featherstep: only('bow'),
  upheaval: spell('stone'),
  boulder: spell('stone'),
  faultline: only('greataxe'),
  stonebreaker: only('longsword'),
  chainbolt: spell('storm'),
  stormcloud: spell('storm'),
  cyclone: spell('gale'),
  updraft: spell('gale'),
  wildfire: spell('solar'),
  undertow: only('spear'),
  icicle: only('spear'),
  skybolt: only('spear'),
  heron: only('spear'),
  windshear: only('twinblades'),
  emberbrand: only('longsword', 'twinblades'),
  thunderstep: only('katana', 'twinblades'),
  crescendo: only('twinblades'),
  sunfall: only('greataxe'),
  // #110: the axe is all fire; the dark stays with the katana.
  eclipsecut: only('katana'),
  noon: only('greataxe'),
  winteredge: only('katana'),
  lattice: spell('light'),
  cloister: spell('light'),
  veil: spell('tide'),
  rime: blade,
  galewheel: armed,
  riptide: spell('tide'),
  waterprison: spell('tide'),
  rainfall: spell('tide'),
  icespears: spell('frost'),
  frostbreak: spell('frost'),
  glacier: spell('frost'),
  // #107: the katana's water path; the spear has the two that thrust and drag.
  tide1: only('katana'),
  tide2: only('katana'),
  tide3: only('katana'),
  tide4: only('katana'),
  tide5: only('katana'),
  tide6: only('katana', 'spear'),
  tide7: only('katana', 'spear'),
  tide8: only('katana'),
  tide9: only('katana'),
  tide10: only('katana'),
  tide11: only('katana'),
  // #110, #111, #112.
  sunrend: only('greataxe'),
  cinderquake: only('greataxe'),
  dayarc: only('greataxe'),
  unbowed: only('greataxe'),
  risingsun: only('greataxe'),
  galedraw: only('katana'),
  skyclap: only('katana'),
  stormlance: only('spear'),
  zoltrain: spell('void'),
  zolrain: spell('void'),
  zolring: spell('void'),
  zolgrand: spell('void'),
  // #113.
  silence: only('katana'),
  stormpoints: only('spear'),
  swallow: only('twinblades'),
  wake: only('twinblades'),
  hallow: only('longsword'),
  verdict: only('longsword'),
  elsewhere: only('runehands'),
  lodestone: only('runehands'),
  recoil: only('runehands'),
  // #218.
  longshot: only('bow'),
  fivefold: only('bow'),
  arrowfall: only('bow'),
  partingshot: only('bow'),
  homeward: only('bow'),
  tailwind: only('bow'),
  horizon: only('bow'),
  // #216.
  skyward: only('katana'),
  ebb: only('katana', 'twinblades'),
};

export interface FamilyProfile {
  name: string;
  /** Visuals, audio, combos, parry, dodge and elements still follow one of the three kits. */
  kit: ClassId;
  blade: boolean;
  casting: boolean;
  hands: 1 | 2;
  basicRange: number;
  basicCooldown: number;
  basicDamage: number;
  hpMul: number;
  manaMul: number;
  spellMul: number;
  attackMul: number;
  critAdd: number;
  moveMul: number;
  damageReduction: number;
}

type Numbers = [range: number, cooldown: number, damage: number, hp: number, mana: number, spell: number, attack: number, crit: number, move: number, dr: number];

function family(name: string, kit: ClassId, hands: 1 | 2, n: Numbers): FamilyProfile {
  const [basicRange, basicCooldown, basicDamage, hpMul, manaMul, spellMul, attackMul, critAdd, moveMul, damageReduction] = n;
  return {
    name, kit, hands, basicRange, basicCooldown, basicDamage, hpMul, manaMul, spellMul, attackMul, critAdd, moveMul, damageReduction,
    blade: kit === 'warrior',
    casting: kit === 'mage',
  };
}

/**
 * Staff, bow and longsword (in medium armour) are the Dawnsworn, Veilrunner and
 * Sunblade; the rest are spread around them. #86: `basicDamage × attackMul` (one
 * basic blow) is 1.4 for every family, 3.78 for the greataxe. That is the force
 * with which a blow meets props and houses; what it does to a body is `basicBlow`.
 */
export const FAMILY: Record<WeaponFamily, FamilyProfile> = {
  katana: family('Katana', 'warrior', 2, [4.4, 0.4, 1.4 / 1.42, 1.2, 0.75, 0.75, 1.42, 0.02, 1.04, 0.02]),
  longsword: family('Longsword', 'warrior', 1, [4.8, 0.5, 1.4 / 1.5, 1.45 / 1.05, 0.72, 0.75, 1.5, 0.01, 1, 0.08]),
  twinblades: family('Twin Longswords', 'warrior', 2, [4.4, 0.3, 1.4 / 1.45, 1.25, 0.72, 0.75, 1.45, 0.015, 1.02, 0.05]),
  greataxe: family('Greataxe', 'warrior', 2, [5.4, 1.35, 3.78 / 1.65, 1.5, 0.65, 0.7, 1.65, 0.005, 0.93, 0.1]),
  spear: family('Spear', 'warrior', 2, [5.8, 0.56, 1.4 / 1.45, 1.3, 0.75, 0.78, 1.45, 0.01, 1, 0.06]),
  staff: family('Staff', 'mage', 2, [13, 1, 1.4 / 0.9, 1, 1.15, 1.2, 0.9, 0, 1, 0]),
  wand: family('Wand', 'mage', 1, [10, 0.78, 1.4 / 0.9, 0.95, 1.05, 0.88, 0.9, 0.01, 1.06, 0]),
  runehands: family('Runehands', 'mage', 2, [6, 0.88, 1.4 / 1, 1.15, 1.1, 1.05, 1, 0.005, 1.02, 0.04]),
  bow: family('Bow', 'ranger', 2, [16.5, 0.68, 1.4 / 1.18, 0.93, 0.98, 0.9, 1.18, 0.03, 1.12, 0]),
};

/** Basic attacks are what happens between skills: they grow slowly with power and stay in two digits. */
const BASIC_BLOW = { base: 6, perPower: 0.28 };
/** Slower hands strike harder. #258: magic's basics come a quarter slower and weigh a quarter more. */
const BASIC_WEIGHT: Partial<Record<WeaponFamily, number>> = { greataxe: 1.8, staff: 1.25, wand: 1.25, runehands: 1.25 };
/** What one basic blow does to a body, at `power` (level and gear together). */
export function basicBlow(family: WeaponFamily, power: number): number {
  return (BASIC_BLOW.base + power * BASIC_BLOW.perPower) * (BASIC_WEIGHT[family] ?? 1);
}

/** Criticals are rare: a base chance, a little from the weapon, a skill and gear, never more than `max`. */
export const CRIT = { base: 0.02, skill: 0.03, /** Share of the figure stored on an item that counts. */ gear: 0.2, max: 0.2 };

/**
 * #120: what the hands do to a spell. The staff is for standing still against
 * many: wider, further, harder, slower. The wand is for one opponent, on the
 * move: quicker, lighter, and what it holds stays held.
 */
export interface CastingStyle {
  /** Casts go this much faster. */
  speed: number;
  /** Radius of blasts, storms and fires. */
  area: number;
  /** Range of what is placed. */
  reach: number;
  /** How long slows, frost and binds last. */
  control: number;
}
const PLAIN: CastingStyle = { speed: 1, area: 1, reach: 1, control: 1 };
const CASTING: Partial<Record<WeaponFamily, CastingStyle>> = {
  staff: { speed: 0.8, area: 1.35, reach: 1.25, control: 1 },
  wand: { speed: 1.35, area: 1, reach: 1, control: 1.45 },
  runehands: { speed: 1.1, area: 1, reach: 1, control: 1.15 },
};
let plain = false;
/** Harness: checks that measure a spell itself cast it as if in no weapon's style. */
export function castPlain(on: boolean): void {
  plain = on;
}
export const castingStyle = (family: WeaponFamily): CastingStyle => (plain ? PLAIN : (CASTING[family] ?? PLAIN));
/** Zoltraak and its kin are quick in any hand: they are thrown on the run. */
const QUICK_SPELLS: ReadonlySet<string> = new Set(['zoltraak', 'zoltraak_charged', 'zoltrain', 'zolrain', 'zolring', 'basic', 'blink', 'parry_ward', 'step']);
export const castSpeed = (family: WeaponFamily, action: string): number => (QUICK_SPELLS.has(action) ? Math.max(1, castingStyle(family).speed) : castingStyle(family).speed);
/** Seconds until an action of `windup` seconds lets go in that hand: a slow staff takes longer. */
export const releaseAfter = (family: WeaponFamily, action: string, windup: number): number => windup / castSpeed(family, action);
/** Spells whose blast grows with the staff. */
export const WIDE_SPELLS: ReadonlySet<string> = new Set(['starfall', 'nova', 'stormcloud', 'updraft', 'wildfire', 'cyclone']);

export const WEAPON_FAMILIES = Object.keys(FAMILY) as WeaponFamily[];

export function isWeaponFamily(value: unknown): value is WeaponFamily {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(FAMILY, value);
}

export function isSchool(value: unknown): value is School {
  return (SCHOOLS as readonly unknown[]).includes(value);
}

export function isArmourWeight(value: unknown): value is ArmourWeight {
  return value === 'light' || value === 'medium' || value === 'heavy';
}

/** What the raiment's weight adds on top of the family. */
export const ARMOUR: Record<ArmourWeight, { hpMul: number; moveMul: number; damageReduction: number }> = {
  light: { hpMul: 1, moveMul: 1, damageReduction: 0 },
  medium: { hpMul: 1.05, moveMul: 0.97, damageReduction: 0.04 },
  heavy: { hpMul: 1.12, moveMul: 0.92, damageReduction: 0.1 },
};

/** Every school on anything worn, in `SCHOOLS` order. */
export function attunementOf(equipped: Iterable<{ schools?: readonly School[] } | null | undefined>): School[] {
  const worn = new Set<School>();
  for (const item of equipped) for (const school of item?.schools ?? []) worn.add(school);
  return SCHOOLS.filter((school) => worn.has(school));
}

/** Breadth costs depth: a raiment of exactly one school deepens it. */
export function focusOf(raiment: { schools?: readonly School[] } | null | undefined): School | null {
  return raiment?.schools?.length === 1 ? raiment.schools[0] : null;
}

export const FOCUS_BONUS = 0.2;

export function focusMultiplier(source: string, focus: School | null): number {
  if (!focus || !Object.prototype.hasOwnProperty.call(ART_REQUIREMENT, source)) return 1;
  const need = ART_REQUIREMENT[source as SpellId];
  return need.kind === 'spell' && need.school === focus ? 1 + FOCUS_BONUS : 1;
}

export interface BuildView {
  family: WeaponFamily;
  attunement: readonly School[];
  /** #221: a shield on the arm. */
  shieldWorn?: boolean;
}

/** #221: what is carried beside the first weapon: another one, or a shield. */
export type Beside = WeaponFamily | 'shield';
export const besideName = (what: Beside): string => (what === 'shield' ? 'Shield' : FAMILY[what].name);

export type Usability = { ok: true } | { ok: false; need: string };

const OK: Usability = { ok: true };
const NEEDS_SHIELD: Usability = { ok: false, need: 'Needs a shield' };
const NEEDS_ARMS: Usability = { ok: false, need: 'Needs a blade or magic' };
const NEEDS_BLADE: Usability = { ok: false, need: 'Needs a blade' };
const NEEDS_CASTER: Usability = { ok: false, need: 'Needs a staff, wand or bare hands' };
const NEEDS_SCHOOL = Object.fromEntries(
  SCHOOLS.map((school) => [school, { ok: false, need: `Needs ${SCHOOL_NAMES[school]} attunement` }]),
) as Record<School, Usability>;

/** "a katana", "a katana, longsword or spear", "a katana or twin longswords". */
function familyList(families: readonly WeaponFamily[]): string {
  const names = families.map((id) => FAMILY[id].name.toLowerCase());
  return `a ${names.length > 1 ? `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}` : names[0]}`;
}

/** One shared answer per family-bound art: the HUD asks every frame. */
const NEEDS_FAMILY = Object.fromEntries(
  (Object.keys(ART_REQUIREMENT) as SpellId[]).flatMap((art) => {
    const need = ART_REQUIREMENT[art];
    return need.kind === 'blade' && need.families ? [[art, { ok: false, need: `Needs ${familyList(need.families)}` }]] : [];
  }),
) as Partial<Record<SpellId, Usability>>;

/** What the weapon alone says of `art`; raiment and mastery aside. */
function weaponNeed(art: SpellId, family: WeaponFamily): Usability {
  const need = ART_REQUIREMENT[art];
  if (need.kind === 'free') return OK;
  if (need.kind === 'armed') return family === 'bow' ? NEEDS_ARMS : OK;
  if (need.kind === 'shield') return NEEDS_SHIELD;
  if (need.kind === 'blade') {
    if (need.families) return need.families.includes(family) ? OK : NEEDS_FAMILY[art]!;
    return FAMILY[family].blade ? OK : NEEDS_BLADE;
  }
  return FAMILY[family].casting ? OK : NEEDS_CASTER;
}

export function weaponAllows(art: SpellId, family: WeaponFamily): boolean {
  return weaponNeed(art, family).ok;
}

/** #215: too big to carry beside another weapon. */
const FIRST_ONLY: ReadonlySet<WeaponFamily> = new Set(['greataxe', 'spear', 'staff']);
export const canBeSecond = (family: WeaponFamily): boolean => !FIRST_ONLY.has(family);

/** Results are shared constants: the HUD asks every frame. */
export function canUse(art: SpellId, build: BuildView): Usability {
  if (build.shieldWorn && ART_REQUIREMENT[art].kind === 'shield') return OK;
  const held = weaponNeed(art, build.family);
  const need = ART_REQUIREMENT[art];
  if (!held.ok || need.kind !== 'spell') return held;
  return build.attunement.includes(need.school) ? OK : NEEDS_SCHOOL[need.school];
}

/**
 * #160: a second weapon lends its skills and nothing else: basics, guard, evade,
 * speed and every stat stay the first one's. Which of the two casts `art`: the
 * first if it can, else the second, else neither.
 */
export function wielderOf(art: SpellId, first: BuildView, second: BuildView | null): WeaponFamily | null {
  if (canUse(art, first).ok) return first.family;
  return second && canUse(art, second).ok ? second.family : null;
}

/** #160: whether either weapon (or the shield, #221) knows `art`, schools aside. */
export function pairAllows(art: SpellId, first: WeaponFamily, second: Beside | null): boolean {
  return weaponAllows(art, first) || (second === 'shield' ? ART_REQUIREMENT[art].kind === 'shield' : second !== null && weaponAllows(art, second));
}

/** #160: seconds it takes to bring the second weapon out: the price of variety. */
export const SECOND_DRAW = 0.15;

/** The requirement as a label: "Blade", "Katana, longsword or spear", "Frost spell". */
export function requirementLabel(art: SpellId): string {
  const need = ART_REQUIREMENT[art];
  if (need.kind === 'free') return 'Any weapon';
  if (need.kind === 'magic') return 'Staff, wand or hands';
  if (need.kind === 'shield') return 'Shield';
  if (need.kind === 'armed') return 'Blade or magic';
  if (need.kind === 'spell') return `${SCHOOL_NAMES[need.school]} spell`;
  if (!need.families) return 'Blade';
  const list = familyList(need.families).slice(2);
  return list[0].toUpperCase() + list.slice(1);
}

/** #123: 1 forgives, 2 wants timing, 3 wants timing, aim and a plan. */
export type Difficulty = 1 | 2 | 3;
export const DIFFICULTY_NAME: Record<Difficulty, string> = { 1: 'Easy', 2: 'Medium', 3: 'Hard' };
/** Three pips, filled up to it, and the word. */
export const difficultyMark = (level: Difficulty): string =>
  `<span class="difficulty is-${level}" title="Difficulty: ${DIFFICULTY_NAME[level]}"><i></i><i></i><i></i>${DIFFICULTY_NAME[level]}</span>`;

/** #85: how each weapon is offered: an icon, how it plays and a few skills it opens. */
export interface WeaponInfo {
  icon: string;
  line: string;
  opens: readonly SpellId[];
  /** #123: how much it asks of the player. */
  difficulty: Difficulty;
}

export const WEAPON_INFO: Record<WeaponFamily, WeaponInfo> = {
  katana: { icon: 'w-katana', line: 'Wind and lightning, or the water path. Draw, cut, gone.', opens: ['flashcut', 'thunderstep', 'skyclap', 'tide1'], difficulty: 3 },
  longsword: { icon: 'w-longsword', line: 'Sword and shield: hold them, heal, give their blows back.', opens: ['hallow', 'verdict', 'oath', 'sunder'], difficulty: 1 },
  twinblades: { icon: 'w-twinblades', line: 'Dash after dash, cuts left hanging behind you.', opens: ['swallow', 'wake', 'windshear', 'crescendo'], difficulty: 3 },
  greataxe: { icon: 'w-greataxe', line: 'Fire. Slow, huge swings that hit hardest.', opens: ['sunrend', 'cinderquake', 'sunfall', 'noon'], difficulty: 2 },
  spear: { icon: 'w-spear', line: 'Water, ice and lightning at the longest reach.', opens: ['skybolt', 'stormpoints', 'stormlance', 'icicle'], difficulty: 2 },
  staff: { icon: 'w-staff', line: 'Stand your ground: wide, far, destructive spells, cast slowly. Best against many.', opens: ['starfall', 'cannon', 'thunder', 'nova'], difficulty: 1 },
  wand: { icon: 'w-wand', line: 'Quick casts on the move, and holds that last. Best one on one.', opens: ['zoltraak', 'beam', 'rasengan', 'chains'], difficulty: 2 },
  runehands: { icon: 'w-runehands', line: 'Pull them in, throw them off, be somewhere else.', opens: ['lodestone', 'recoil', 'elsewhere', 'rasengan'], difficulty: 3 },
  bow: { icon: 'w-bow', line: 'Wind and distance. Your arrows stay standing; call them home through whoever is between.', opens: ['longshot', 'fivefold', 'arrowfall', 'homeward'], difficulty: 2 },
};

export const MASTERY_MAX = 20;

/** Total XP (one per landed hit) to reach `level`: 20, 60, 120, … 3800 at 20. */
export function masteryXpFor(level: number): number {
  const steps = Math.max(0, Math.min(MASTERY_MAX, level) - 1);
  return 10 * steps * (steps + 1);
}

export function masteryLevel(xp: number): number {
  let level = 1;
  while (level < MASTERY_MAX && xp >= masteryXpFor(level + 1)) level += 1;
  return level;
}

/** Builds swap only out of a fight: nothing dealt or taken for this long. */
export const BUILD_SWAP_CALM = 5;

export function canSwapBuild(secondsSinceCombat: number, unlocked: boolean): boolean {
  return unlocked || secondsSinceCombat >= BUILD_SWAP_CALM;
}
