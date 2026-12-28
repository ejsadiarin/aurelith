/**
 * Loadout (#25, #57, #215). Every hero carries **5 skills** on Q E R F Z, the
 * weapon's (or the shield's, #221) **guard** on F and **3 buffs** on 3 4 5 (X waits for the skills that
 * armour will bring). At most one of the five belongs to the second weapon, two to a shield; each slot holding one entry of its pool, chosen in the
 * Constellation's Loadout tab or the Training Grounds picker and saved with the
 * journey (save v9; a six-art v6–v8 loadout migrates). Pure data, unit-tested.
 */
import { ART_REQUIREMENT, FAMILY, pairAllows, weaponAllows, type Beside, type WeaponFamily } from './builds';
import type { SpellId } from './types';

/** Ability categories: skills on Q–C, buffs on 1–3, the dash step, the Ultimate. */
export type SlotCategory = 'basic' | 'skill' | 'buff' | 'utility' | 'ultimate';

export const SLOT_CATEGORY = {
  bolt: 'basic',
  starfall: 'skill',
  nova: 'skill',
  beam: 'skill',
  mend: 'buff',
  step: 'utility',
  // The sphere round the hero; Aegis Ward became this one, on its place in the pool.
  cloister: 'skill',
  zoltraak: 'skill',
  purple: 'ultimate',
  rasengan: 'skill',
  breath: 'buff',
  // #107: too strong for a key of their own: they are paid with Resonance.
  cleave: 'ultimate',
  thunder: 'skill',
  moonfang: 'skill',
  hundredfold: 'skill',
  corona: 'buff',
  cannon: 'skill',
  dawnbringer: 'ultimate',
  chains: 'skill',
  gravity: 'skill',
  sanctum: 'ultimate',
  requiem: 'ultimate',
  // #77: last, so the pool's order (and the slots refilled from it) stays as it was.
  bastion: 'skill',
  // #83: appended for the same reason.
  flashcut: 'skill',
  stillwater: 'skill',
  petal: 'skill',
  reed: 'skill',
  shieldrush: 'skill',
  oath: 'skill',
  sunder: 'skill',
  rally: 'buff',
  // #97.
  parry: 'skill',
  mirror: 'skill',
  tower: 'skill',
  // #101.
  upheaval: 'skill',
  boulder: 'skill',
  faultline: 'skill',
  stonebreaker: 'skill',
  chainbolt: 'skill',
  stormcloud: 'skill',
  cyclone: 'skill',
  updraft: 'skill',
  wildfire: 'skill',
  // #83, #101.
  undertow: 'skill',
  icicle: 'skill',
  skybolt: 'skill',
  heron: 'skill',
  windshear: 'skill',
  emberbrand: 'buff',
  thunderstep: 'skill',
  crescendo: 'skill',
  sunfall: 'skill',
  eclipsecut: 'skill',
  noon: 'buff',
  winteredge: 'skill',
  // #104.
  lattice: 'skill',
  veil: 'skill',
  rime: 'skill',
  galewheel: 'skill',
  riptide: 'skill',
  waterprison: 'skill',
  rainfall: 'skill',
  icespears: 'skill',
  glacier: 'skill',
  // #107.
  tide1: 'skill',
  tide2: 'skill',
  tide3: 'skill',
  tide4: 'skill',
  tide5: 'skill',
  tide6: 'skill',
  tide7: 'skill',
  tide8: 'skill',
  tide9: 'skill',
  tide10: 'skill',
  tide11: 'skill',
  // #110, #111, #112.
  sunrend: 'skill',
  cinderquake: 'skill',
  dayarc: 'skill',
  unbowed: 'skill',
  risingsun: 'ultimate',
  galedraw: 'skill',
  skyclap: 'skill',
  stormlance: 'skill',
  zoltrain: 'skill',
  zolrain: 'skill',
  zolring: 'skill',
  zolgrand: 'ultimate',
  // #113.
  silence: 'skill',
  stormpoints: 'skill',
  swallow: 'skill',
  wake: 'skill',
  hallow: 'skill',
  verdict: 'skill',
  elsewhere: 'skill',
  lodestone: 'skill',
  recoil: 'skill',
  frostbreak: 'skill',
  // #218.
  longshot: 'skill',
  fivefold: 'skill',
  arrowfall: 'skill',
  partingshot: 'skill',
  homeward: 'skill',
  tailwind: 'buff',
  horizon: 'ultimate',
  // #216.
  skyward: 'skill',
  ebb: 'skill',
  // #221.
  sunwheel: 'skill',
  toll: 'skill',
  breakwater: 'skill',
  featherstep: 'skill',
} as const satisfies Record<SpellId, SlotCategory>;

/** #97: what a skill is for. Nothing is forced: the loadout screen only shows the mix. */
export type SkillRole = 'attack' | 'defence' | 'movement' | 'support';

export const SKILL_ROLE: Record<SpellId, SkillRole> = {
  bolt: 'attack',
  starfall: 'attack',
  nova: 'attack',
  beam: 'attack',
  mend: 'support',
  step: 'movement',
  zoltraak: 'attack',
  purple: 'attack',
  rasengan: 'attack',
  breath: 'support',
  cleave: 'attack',
  thunder: 'attack',
  moonfang: 'attack',
  hundredfold: 'attack',
  corona: 'support',
  cannon: 'attack',
  dawnbringer: 'attack',
  chains: 'support',
  gravity: 'attack',
  sanctum: 'support',
  requiem: 'attack',
  bastion: 'defence',
  flashcut: 'movement',
  stillwater: 'defence',
  petal: 'movement',
  reed: 'attack',
  shieldrush: 'movement',
  oath: 'defence',
  sunder: 'attack',
  rally: 'support',
  parry: 'defence',
  mirror: 'defence',
  tower: 'defence',
  upheaval: 'attack',
  boulder: 'attack',
  faultline: 'attack',
  stonebreaker: 'attack',
  chainbolt: 'attack',
  stormcloud: 'attack',
  cyclone: 'attack',
  updraft: 'movement',
  wildfire: 'attack',
  undertow: 'attack',
  icicle: 'attack',
  skybolt: 'attack',
  heron: 'movement',
  windshear: 'attack',
  emberbrand: 'support',
  thunderstep: 'movement',
  crescendo: 'attack',
  sunfall: 'attack',
  eclipsecut: 'defence',
  noon: 'support',
  winteredge: 'attack',
  lattice: 'defence',
  cloister: 'defence',
  veil: 'defence',
  rime: 'defence',
  galewheel: 'defence',
  riptide: 'attack',
  waterprison: 'support',
  rainfall: 'support',
  icespears: 'attack',
  frostbreak: 'attack',
  glacier: 'defence',
  tide1: 'attack',
  tide2: 'attack',
  tide3: 'attack',
  tide4: 'attack',
  tide5: 'support',
  tide6: 'attack',
  tide7: 'attack',
  tide8: 'attack',
  tide9: 'movement',
  tide10: 'attack',
  tide11: 'defence',
  sunrend: 'attack',
  cinderquake: 'attack',
  dayarc: 'attack',
  unbowed: 'defence',
  risingsun: 'attack',
  galedraw: 'attack',
  skyclap: 'attack',
  stormlance: 'attack',
  zoltrain: 'attack',
  zolrain: 'attack',
  zolring: 'attack',
  zolgrand: 'attack',
  // #113.
  silence: 'attack',
  stormpoints: 'attack',
  swallow: 'attack',
  wake: 'attack',
  hallow: 'defence',
  verdict: 'attack',
  elsewhere: 'movement',
  lodestone: 'attack',
  recoil: 'attack',
  // #218.
  longshot: 'attack',
  fivefold: 'attack',
  arrowfall: 'attack',
  partingshot: 'movement',
  homeward: 'attack',
  tailwind: 'support',
  horizon: 'attack',
  skyward: 'movement',
  ebb: 'defence',
  sunwheel: 'attack',
  toll: 'attack',
  breakwater: 'defence',
  featherstep: 'defence',
};

/** "5 attack, 1 defence, 1 movement"; with no defence at all, "…, 0 defence: glass cannon". */
export function roleMix(loadout: readonly (SpellId | null)[]): string {
  const count: Record<SkillRole, number> = { attack: 0, defence: 0, movement: 0, support: 0 };
  for (const art of loadout) if (art) count[SKILL_ROLE[art]]++;
  const parts = [`${count.attack} attack`, `${count.defence} defence`];
  if (count.movement) parts.push(`${count.movement} movement`);
  if (count.support) parts.push(`${count.support} support`);
  return `${parts.join(', ')}${count.attack > 0 && count.defence === 0 ? ': glass cannon' : ''}`;
}

type InCategory<C extends SlotCategory> = { [K in SpellId]: (typeof SLOT_CATEGORY)[K] extends C ? K : never }[SpellId];
export type SkillArt = InCategory<'skill'>;
export type BuffArt = InCategory<'buff'>;
/** Anything that can sit in a slot. */
export type LoadoutArt = SkillArt | BuffArt;
/** A slot may be left empty (#85): a weapon with few arts. */
export type LoadoutSlot = LoadoutArt | null;

/** The skill pool, in Constellation order. */
export const SKILL_ARTS: readonly SkillArt[] = (Object.keys(SLOT_CATEGORY) as SpellId[]).filter(
  (id): id is SkillArt => SLOT_CATEGORY[id] === 'skill',
);
/** The buff pool. */
export const BUFF_ARTS: readonly BuffArt[] = (Object.keys(SLOT_CATEGORY) as SpellId[]).filter(
  (id): id is BuffArt => SLOT_CATEGORY[id] === 'buff',
);
/** Every slottable entry: skills, then buffs. */
export const LOADOUT_ARTS: readonly LoadoutArt[] = [...SKILL_ARTS, ...BUFF_ARTS];

/** Binding actions of the 7 skill slots (Q E R 1 2, X, and F for the guard) and the 3 buff slots (3 4 5). */
export const SKILL_SLOT_ACTIONS = ['skill1', 'skill2', 'skill3', 'skill4', 'skill5', 'skill6', 'skill7'] as const;
export const BUFF_SLOT_ACTIONS = ['buff1', 'buff2', 'buff3'] as const;
export const SLOT_ACTIONS = [...SKILL_SLOT_ACTIONS, ...BUFF_SLOT_ACTIONS] as const;
/** @deprecated #25 name, kept for callers: every slot action, skills then buffs. */
export const ART_SLOT_ACTIONS = SLOT_ACTIONS;
export type SlotAction = (typeof SLOT_ACTIONS)[number];
export type ArtSlotAction = SlotAction;

export const SKILL_SLOTS = SKILL_SLOT_ACTIONS.length;
export const BUFF_SLOTS = BUFF_SLOT_ACTIONS.length;
export const LOADOUT_SIZE = SLOT_ACTIONS.length;

export const DEFAULT_LOADOUT: readonly LoadoutSlot[] = [
  'starfall', 'zoltraak', 'beam', 'rasengan', 'chains', null, null,
  'mend', 'corona', 'breath',
];

/** #107: arts that left the bar: three became Ultimates. A key that held one is filled anew by `loadoutFor`. */
const LEFT_THE_BAR: ReadonlySet<unknown> = new Set(['cleave', 'purple', 'dawnbringer']);

export function isLoadoutArt(id: unknown): id is LoadoutArt {
  return typeof id === 'string' && (LOADOUT_ARTS as readonly string[]).includes(id);
}

/** An art under the name it has today: Aegis Ward became Cloister. */
function renamed(id: unknown): unknown {
  return id === 'ward' ? 'cloister' : id;
}

/** #215: the keys a hero fills with skills: Q E R 1 2 (#228). */
export const OPEN_SKILLS = 5;
/** X: empty until helmets, armour and boots bring skills of their own. */
export const GEAR_SLOT = 5;
/** F: the weapon's guard. */
export const GUARD_SLOT = 6;
/** #221: every weapon has its own; the shield brings Parry. */
export const GUARD_ARTS: readonly SkillArt[] = ['parry', 'mirror', 'ebb', 'oath', 'unbowed', 'breakwater', 'featherstep'];
export const isGuard = (art: unknown): boolean => (GUARD_ARTS as readonly unknown[]).includes(art);

/** Which kind of slot this index is. */
export function slotKind(slot: number): 'skill' | 'gear' | 'guard' | 'buff' {
  return slot < OPEN_SKILLS ? 'skill' : slot === GEAR_SLOT ? 'gear' : slot === GUARD_SLOT ? 'guard' : 'buff';
}

/** #215: how a key of the bar is called. */
export const SLOT_NAME = { skill: 'Skill', gear: 'Armour', guard: 'Guard', buff: 'Buff' } as const;

/** Can `art` sit in `slot`? */
export function fitsSlot(art: LoadoutArt, slot: number): boolean {
  const kind = slotKind(slot);
  return kind === 'guard' ? isGuard(art) : kind === 'skill' ? SLOT_CATEGORY[art] === 'skill' && !isGuard(art) : SLOT_CATEGORY[art] === kind;
}

/**
 * #215: a bar of seven skills on the five keys. A guard goes to C, wherever it was; skills on Q to Z stay where
 * they are; those of X and C move into the gaps. `left` names what found no key: the player is told. A bar that
 * is already one of five comes out as it went in.
 */
export function onFiveKeys(raw: readonly unknown[]): { bar: unknown[]; left: SkillArt[] } {
  const bar = [...raw];
  const guards = raw.slice(0, SKILL_SLOTS).filter(isGuard) as SkillArt[];
  const homeless = raw.slice(OPEN_SKILLS, SKILL_SLOTS).filter((art): art is SkillArt => isLoadoutArt(art) && SLOT_CATEGORY[art] === 'skill' && !isGuard(art));
  // One that stands on F already stays there.
  const guard = guards.find((art) => art === raw[GUARD_SLOT]) ?? guards[0] ?? null;
  for (let i = 0; i < OPEN_SKILLS; i++) if (isGuard(bar[i])) bar[i] = null;
  for (let i = 0; i < OPEN_SKILLS && homeless.length; i++) if (bar[i] === null) bar[i] = homeless.shift();
  bar[GEAR_SLOT] = null;
  bar[GUARD_SLOT] = guard;
  return { bar, left: [...homeless, ...guards.filter((art) => art !== guard)] };
}

/** How many of the five keys what is carried beside the first weapon may fill. */
export const lentKeys = (second: Beside | null): number => (second === 'shield' ? 2 : 1);

/** #221: can `art` be the guard on F? A second weapon's never is, the shield's is. */
export const guardAllows = (art: SpellId, first: WeaponFamily, second: Beside | null): boolean => pairAllows(art, first, second === 'shield' ? second : null);

/** #215: whether `art` is only there because of the second weapon, or the shield. */
export function isLent(art: LoadoutSlot, first: WeaponFamily): boolean {
  return art !== null && SLOT_CATEGORY[art] === 'skill' && !weaponAllows(art, first);
}

/** Slot index of a binding action, or −1 when it is not a slot action. */
export function slotOfAction(action: string): number {
  return (SLOT_ACTIONS as readonly string[]).indexOf(action);
}

/**
 * #57: a #25 six-art loadout (keys 5–0) on the new slots. Its skills keep
 * their order behind Starfall, padded with Nova, then Solar Lance; its buffs
 * (Tidal Breathing, Black Corona) keep a buff slot, the rest filled with Ward
 * and Mend (in Ward · Mend · Breath · Corona order).
 */
export function migrateLegacyLoadout(old: readonly unknown[]): LoadoutSlot[] {
  const arts = old.filter(isLoadoutArt);
  // Always seven places, or the buffs would slide onto other keys.
  const skills = ['starfall', ...arts.filter((a) => SLOT_CATEGORY[a] === 'skill'), 'nova', 'beam', ...DEFAULT_LOADOUT.filter((a) => a && SLOT_CATEGORY[a] === 'skill')] as string[];
  const buffs = [...arts.filter((a) => SLOT_CATEGORY[a] === 'buff'), 'mend', 'breath', 'corona'];
  const unique = (list: string[], n: number): string[] => list.filter((a, i) => list.indexOf(a) === i).slice(0, n);
  const order: readonly string[] = ['mend', 'breath', 'corona'];
  const buffSlots = unique(buffs, BUFF_SLOTS).sort((x, y) => order.indexOf(x) - order.indexOf(y));
  return sanitizeLoadout([...unique(skills, OPEN_SKILLS), null, null, ...buffSlots]);
}

/**
 * A valid loadout (five skills, X, the guard, three buffs) from anything (a save, a debug call): a six-entry
 * #25 loadout migrates; unknown ids, entries in the wrong kind of slot and
 * duplicates are dropped and the gaps refilled from the defaults, then the
 * pool. A slot left empty (null) stays empty.
 */
export function sanitizeLoadout(raw: unknown): LoadoutSlot[] {
  if (Array.isArray(raw) && raw.length === 6) return migrateLegacyLoadout(raw.map(renamed));
  const out: LoadoutSlot[] = new Array(LOADOUT_SIZE).fill(null);
  const used = new Set<LoadoutArt>();
  // X holds nothing yet, and a weapon may have no guard.
  const empty = new Set<number>([GEAR_SLOT, GUARD_SLOT]);
  if (Array.isArray(raw)) {
    const { bar } = onFiveKeys(raw.map(renamed));
    for (let i = 0; i < LOADOUT_SIZE; i++) {
      const id = bar[i];
      // #220: Cloister was a buff once: its key stays free.
      if (id === null || LEFT_THE_BAR.has(id) || (id === 'cloister' && slotKind(i) === 'buff')) empty.add(i);
      else if (isLoadoutArt(id) && fitsSlot(id, i) && !used.has(id)) {
        out[i] = id;
        used.add(id);
      }
    }
  }
  for (let i = 0; i < LOADOUT_SIZE; i++) {
    if (out[i] || empty.has(i)) continue;
    const spare = [...DEFAULT_LOADOUT, ...LOADOUT_ARTS].find((id): id is LoadoutArt => id !== null && fitsSlot(id, i) && !used.has(id))!;
    out[i] = spare;
    used.add(spare);
  }
  return out;
}

/**
 * #107: a saved bar on its way through a migration. A whole one is passed on as it was: `loadoutFor` still has to see
 * which keys held an art that left the bar, to give them the weapon's next skill.
 */
export function carryLoadout(raw: unknown): LoadoutSlot[] {
  return Array.isArray(raw) && raw.length === LOADOUT_SIZE ? raw.map(renamed).map((art) => (typeof art === 'string' && art in SLOT_CATEGORY ? (art as LoadoutSlot) : null)) : sanitizeLoadout(raw);
}

/** A bar of an earlier version, its retired arts included. */
function was(skills: (string | null)[], buffs: string[]): readonly (string | null)[] {
  return [
    ...Array.from({ length: SKILL_SLOTS }, (_, i) => skills[i] ?? null),
    ...Array.from({ length: BUFF_SLOTS }, (_, i) => buffs[i] ?? null),
  ];
}

/** #85: the bar a weapon starts with: its skills (Q E R F Z), its guard (C), then its buffs (1 2 3). */
export function bar(skills: readonly SkillArt[], guard: SkillArt | null, buffs: readonly BuffArt[]): LoadoutSlot[] {
  return [
    ...Array.from({ length: OPEN_SKILLS }, (_, i) => skills[i] ?? null),
    null,
    guard,
    ...Array.from({ length: BUFF_SLOTS }, (_, i) => buffs[i] ?? null),
  ];
}

const FAMILY_LOADOUT: Record<WeaponFamily, readonly LoadoutSlot[]> = {
  katana: bar(['flashcut', 'thunderstep', 'galedraw', 'skyclap', 'silence'], 'ebb', ['corona']),
  longsword: bar(['sunder', 'hallow', 'verdict', 'stonebreaker', 'moonfang'], 'oath', ['rally', 'emberbrand', 'corona']),
  twinblades: bar(['swallow', 'windshear', 'wake', 'thunderstep', 'crescendo'], 'ebb', ['corona', 'emberbrand']),
  greataxe: bar(['sunrend', 'faultline', 'cinderquake', 'sunfall', 'dayarc'], 'unbowed', ['noon', 'corona']),
  spear: bar(['undertow', 'icicle', 'skybolt', 'stormlance', 'stormpoints'], 'breakwater', ['corona']),
  staff: bar(['starfall', 'zoltraak', 'cannon', 'rasengan', 'thunder'], 'mirror', ['mend']),
  wand: bar(['zoltraak', 'beam', 'rasengan', 'chains', 'nova'], 'mirror', ['mend']),
  runehands: bar(['lodestone', 'recoil', 'elsewhere', 'chains', 'gravity'], 'mirror', ['mend']),
  bow: bar(['longshot', 'fivefold', 'arrowfall', 'partingshot', 'homeward'], 'featherstep', ['tailwind']),
};

/** #221: with a shield on the arm. Another weapon keeps its own keys and takes only the guard. */
const SHIELD_LOADOUT: Partial<Record<WeaponFamily, readonly LoadoutSlot[]>> = {
  longsword: bar(['shieldrush', 'toll', 'sunder', 'hallow', 'verdict'], 'parry', ['rally', 'emberbrand', 'corona']),
};

/** #107: the Ultimate each weapon starts with. */
const FAMILY_ULTIMATE: Record<WeaponFamily, UltimateId> = {
  katana: 'cleave', longsword: 'requiem', twinblades: 'requiem', greataxe: 'risingsun', spear: 'requiem', staff: 'purple', wand: 'sanctum', runehands: 'dawnbringer', bow: 'horizon',
};

/**
 * Earlier default bars: before blades had skills of their own (#83), and before
 * guards were skills (#97), before the Stone set and the other blades' skills (#101), and those of seven skills (#215). A bar still exactly one of these takes today's.
 */
const FORMER_LOADOUT: Partial<Record<WeaponFamily, ReadonlyArray<readonly (string | null)[]>>> = {
  // #218: it had its shot and nothing else.
  bow: [was([], []), was(['longshot', 'fivefold', 'arrowfall', 'partingshot', 'homeward', null, 'parry'], ['tailwind'])],
  // #222: the parry goes to the shield; a katana and two swords step back.
  katana: [was(['flashcut', 'thunderstep', 'galedraw', 'skyclap', 'silence', null, 'parry'], ['corona']), was(['flashcut', 'thunderstep', 'galedraw', 'skyclap', 'silence', 'parry', 'petal'], ['corona']), was(['flashcut', 'thunderstep', 'galedraw', 'skyclap', 'hundredfold', 'parry', 'petal'], ['corona']), was(['flashcut', 'stillwater', 'petal', 'reed', 'parry', 'cleave', 'hundredfold'], ['breath', 'corona']), 
    was(['hundredfold', 'moonfang', 'cleave'], ['breath', 'corona']),
    was(['flashcut', 'stillwater', 'petal', 'reed', 'moonfang', 'cleave', 'hundredfold'], ['breath', 'corona']),
  ],
  // #221: the shield is a second weapon now.
  longsword: [was(['shieldrush', 'oath', 'sunder', 'hallow', 'verdict', null, 'parry'], ['rally', 'emberbrand', 'corona']), was(['shieldrush', 'oath', 'sunder', 'hallow', 'verdict', null, 'tower'], ['rally', 'emberbrand', 'corona']), was(['shieldrush', 'oath', 'sunder', 'hallow', 'verdict', 'parry', 'tower'], ['rally', 'emberbrand', 'corona']), was(['shieldrush', 'oath', 'sunder', 'stonebreaker', 'moonfang', 'parry', 'tower'], ['rally', 'emberbrand', 'corona']), was(['shieldrush', 'oath', 'sunder', 'cleave', 'moonfang', 'parry', 'tower'], ['rally', 'breath', 'corona']), 
    was(['cleave', 'moonfang', 'hundredfold'], ['breath', 'corona']),
    was(['shieldrush', 'oath', 'sunder', 'cleave', 'moonfang'], ['rally', 'breath', 'corona']),
  ],
  twinblades: [was(['swallow', 'windshear', 'wake', 'thunderstep', 'crescendo', null, 'parry'], ['corona', 'emberbrand']), was(['swallow', 'windshear', 'wake', 'hundredfold', 'thunderstep', 'parry', 'crescendo'], ['corona', 'emberbrand']), was(['hundredfold', 'moonfang', 'windshear', 'parry', 'galewheel', 'thunderstep', 'crescendo'], ['corona', 'emberbrand']), was(['hundredfold', 'cleave', 'moonfang', 'parry', 'windshear', 'thunderstep', 'crescendo'], ['corona', 'emberbrand']), was(['hundredfold', 'cleave', 'moonfang'], ['corona']), was(['hundredfold', 'cleave', 'moonfang', 'parry'], ['corona'])],
  greataxe: [was(['sunrend', 'faultline', 'cinderquake', 'sunfall', 'unbowed', null, 'parry'], ['noon', 'corona']), was(['sunrend', 'faultline', 'cinderquake', 'sunfall', 'dayarc', 'parry', 'unbowed'], ['noon', 'corona']), was(['faultline', 'cleave', 'moonfang', 'parry', 'sunfall', 'eclipsecut'], ['corona', 'noon']), was(['cleave', 'moonfang'], ['corona']), was(['cleave', 'moonfang', 'parry'], ['corona']), was(['faultline', 'cleave', 'moonfang', 'parry'], ['corona'])],
  spear: [was(['undertow', 'icicle', 'skybolt', 'stormlance', 'stormpoints', null, 'parry'], ['corona']), was(['undertow', 'icicle', 'skybolt', 'stormlance', 'stormpoints', 'parry', 'heron'], ['corona']), was(['undertow', 'icicle', 'skybolt', 'stormlance', 'heron', 'parry', 'tide7'], ['corona']), was(['moonfang', 'cleave', 'parry', 'undertow', 'icicle', 'skybolt', 'heron'], ['breath', 'corona']), was(['moonfang', 'cleave'], ['breath', 'corona']), was(['moonfang', 'cleave', 'parry'], ['breath', 'corona'])],
  staff: [was(['starfall', 'zoltraak', 'cannon', 'rasengan', 'mirror', 'thunder', 'nova'], ['cloister', 'mend']), was(['starfall', 'zoltraak', 'purple', 'rasengan', 'mirror', 'thunder', 'nova'], ['cloister', 'mend']), was(['starfall', 'zoltraak', 'purple', 'rasengan', 'beam', 'thunder', 'nova'], ['cloister', 'mend'])],
  wand: [was(['zoltraak', 'beam', 'rasengan', 'chains', 'thunder', 'nova', 'mirror'], ['cloister', 'mend']), was(['zoltraak', 'beam', 'rasengan', 'chains', 'thunder', 'nova', 'zolring'], ['cloister', 'mend'])],
  runehands: [was(['lodestone', 'recoil', 'elsewhere', 'chains', 'rasengan', 'mirror', 'gravity'], ['cloister', 'mend']), was(['lodestone', 'recoil', 'elsewhere', 'chains', 'rasengan', 'mirror', 'cloister'], ['cloister', 'mend']), was(['rasengan', 'nova', 'gravity', 'bastion', 'mirror', 'thunder', 'chains'], ['cloister', 'mend']), was(['rasengan', 'nova', 'gravity', 'bastion', 'zolring', 'thunder', 'chains'], ['cloister', 'mend'])],
};

/**
 * #83: a saved bar in the hands of `family`. One never touched since the old
 * default takes the new one; otherwise only blade arts this blade no longer
 * knows leave it, and their keys stay empty. What the second weapon knows stays (#160).
 */
export function loadoutFor(family: WeaponFamily, raw: unknown, second: Beside | null = null): LoadoutSlot[] {
  // A bar that an older save already brought through `sanitizeLoadout` has lost its retired arts.
  const same = (former: readonly (string | null)[], bar: readonly unknown[]): boolean =>
    bar.length === LOADOUT_SIZE && former.every((art, i) => (renamed(bar[i]) ?? null) === art || (LEFT_THE_BAR.has(art) && bar[i] === null));
  if (Array.isArray(raw) && FORMER_LOADOUT[family]?.some((former) => same(former, raw))) return defaultLoadout(family, second);
  const loadout = sanitizeLoadout(raw);
  const guarded = loadout[GUARD_SLOT];
  // Spells may sleep on a blade's bar until a caster lends them again; the bow's was filled for another weapon altogether (#218).
  if (!FAMILY[family].casting) {
    loadout.forEach((art, i) => {
      const { kind } = art ? ART_REQUIREMENT[art] : { kind: 'free' };
      // A shield may still be on its way to the arm: one hand is free for it (`Pilgrim.wield`).
      if (kind === 'shield' && second === null && FAMILY[family].hands === 1) return;
      if (art && (family === 'bow' || kind === 'blade' || kind === 'shield') && !pairAllows(art, family, second)) loadout[i] = null;
    });
    if (family === 'bow' && loadout.every((art) => art === null)) return defaultLoadout(family, second);
  }
  if (!Array.isArray(raw)) return loadout;
  const own = defaultLoadout(family, second);
  const waits = second === null && FAMILY[family].hands === 1 && guarded === 'parry';
  // #221: the parry went with the shield: every other weapon has a guard of its own now.
  if (guarded && !waits && !guardAllows(guarded, family, second)) loadout[GUARD_SLOT] = own[GUARD_SLOT];
  // #215: one key for the second weapon (two for a shield). The first of its skills stay, the others make way for the first weapon's own.
  const lent = loadout.slice(0, OPEN_SKILLS).filter((art) => isLent(art, family));
  // Shield skills on their way to the arm count as the shield's already.
  const shielded = lent.some((art) => art !== null && ART_REQUIREMENT[art].kind === 'shield');
  for (const art of lent.slice(lentKeys(shielded ? 'shield' : second))) {
    const at = loadout.indexOf(art);
    loadout[at] = own.find((spare) => spare && fitsSlot(spare, at) && !loadout.includes(spare)) ?? null;
  }
  // #107: a key whose art became an Ultimate (#221: or a guard) takes the next skill of this weapon's own bar.
  raw.forEach((art, i) => {
    if (i >= LOADOUT_SIZE || !(LEFT_THE_BAR.has(art) || (i < OPEN_SKILLS && isGuard(art))) || loadout[i]) return;
    loadout[i] = own.find((spare) => spare && fitsSlot(spare, i) && !loadout.includes(spare)) ?? null;
  });
  return loadout;
}

export function defaultLoadout(family: WeaponFamily, second: Beside | null = null): LoadoutSlot[] {
  const own = [...FAMILY_LOADOUT[family]];
  if (second !== 'shield') return own;
  own[GUARD_SLOT] = 'parry';
  return [...(SHIELD_LOADOUT[family] ?? own)];
}

/** #215: what a saved bar held that `now` does not: said to the player once, when it happens. */
export function leftBehind(raw: unknown, now: readonly LoadoutSlot[]): LoadoutArt[] {
  return Array.isArray(raw) ? raw.map(renamed).filter((art): art is LoadoutArt => isLoadoutArt(art) && !now.includes(art)) : [];
}

/**
 * #215: `assignArt` under the rule of one key for the second weapon (#221: two for a shield): one skill of it
 * too many, and the first one leaves the bar.
 */
export function assignFor(loadout: readonly LoadoutSlot[], slot: number, art: LoadoutArt, first: WeaponFamily, second: Beside | null = null): LoadoutSlot[] {
  // The guard is the first weapon's own, or the shield's.
  if (slot === GUARD_SLOT && !guardAllows(art, first, second)) return [...loadout];
  const next = assignArt(loadout, slot, art);
  const most = leavesFor(next, slot, art, first, second);
  if (next[slot] === art && most) next[next.indexOf(most)] = null;
  return next;
}

/** The skill that makes way when the lent `art` goes onto key `slot`; null: there is room. */
export function leavesFor(loadout: readonly LoadoutSlot[], slot: number, art: LoadoutArt, first: WeaponFamily, second: Beside | null): LoadoutArt | null {
  if (slot >= OPEN_SKILLS || !isLent(art, first)) return null;
  const others = loadout.slice(0, OPEN_SKILLS).filter((other, i) => i !== slot && other !== art && isLent(other, first));
  return others.length >= lentKeys(second) ? others[0] : null;
}

/** Put `art` in `slot` (if it fits that kind of slot); if it already sits elsewhere the two swap. */
export function assignArt(loadout: readonly LoadoutSlot[], slot: number, art: LoadoutArt): LoadoutSlot[] {
  const next = sanitizeLoadout(loadout);
  if (slot < 0 || slot >= LOADOUT_SIZE || !isLoadoutArt(art) || !fitsSlot(art, slot)) return next;
  const from = next.indexOf(art);
  if (from === slot) return next;
  if (from >= 0) next[from] = next[slot];
  next[slot] = art;
  return next;
}

/** #26: Resonance Ultimates (one equipped, cast with T (#57; X before) when the gauge is full). */
export type UltimateId = InCategory<'ultimate'>;
export const ULTIMATES: readonly UltimateId[] = (Object.keys(SLOT_CATEGORY) as SpellId[]).filter(
  (id): id is UltimateId => SLOT_CATEGORY[id] === 'ultimate',
);
export const DEFAULT_ULTIMATE: UltimateId = 'sanctum';

export function isUltimate(id: unknown): id is UltimateId {
  return typeof id === 'string' && (ULTIMATES as readonly string[]).includes(id);
}

export function sanitizeUltimate(raw: unknown): UltimateId {
  return isUltimate(raw) ? raw : DEFAULT_ULTIMATE;
}

export function defaultUltimate(family: WeaponFamily): UltimateId {
  return FAMILY_ULTIMATE[family];
}

/** The slot action that casts `art` in this loadout (null when it is not slotted). */
export function slotActionFor(loadout: readonly LoadoutSlot[], art: SpellId): SlotAction | null {
  const slot = loadout.indexOf(art as LoadoutArt);
  return slot >= 0 ? SLOT_ACTIONS[slot] : null;
}
