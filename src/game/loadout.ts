/**
 * Loadout (#25, #57). Every hero carries **7 skills** on Q E R F Z X C and
 * **3 buffs** on 1 2 3, each slot holding one entry of its pool, chosen in the
 * Constellation's Loadout tab or the Training Grounds picker and saved with the
 * journey (save v9; a six-art v6–v8 loadout migrates). Pure data, unit-tested.
 */
import { ART_REQUIREMENT, FAMILY, weaponAllows, type WeaponFamily } from './builds';
import type { SpellId } from './types';

/** Ability categories: skills on Q–C, buffs on 1–3, the dash step, the Ultimate. */
export type SlotCategory = 'basic' | 'skill' | 'buff' | 'utility' | 'ultimate';

export const SLOT_CATEGORY: Record<SpellId, SlotCategory> = {
  bolt: 'basic',
  starfall: 'skill',
  nova: 'skill',
  beam: 'skill',
  mend: 'buff',
  step: 'utility',
  ward: 'buff',
  zoltraak: 'skill',
  purple: 'skill',
  rasengan: 'skill',
  breath: 'buff',
  cleave: 'skill',
  thunder: 'skill',
  moonfang: 'skill',
  hundredfold: 'skill',
  corona: 'buff',
  cannon: 'skill',
  dawnbringer: 'skill',
  chains: 'skill',
  legion: 'skill',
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
  cloister: 'skill',
  veil: 'skill',
  rime: 'skill',
  galewheel: 'skill',
  riptide: 'skill',
  waterprison: 'skill',
  rainfall: 'skill',
  icespears: 'skill',
  glacier: 'skill',
};

/** #97: what a skill is for. Nothing is forced: the loadout screen only shows the mix. */
export type SkillRole = 'attack' | 'defence' | 'movement' | 'support';

export const SKILL_ROLE: Record<SpellId, SkillRole> = {
  bolt: 'attack',
  starfall: 'attack',
  nova: 'attack',
  beam: 'attack',
  mend: 'support',
  step: 'movement',
  ward: 'defence',
  zoltraak: 'attack',
  purple: 'attack',
  rasengan: 'attack',
  breath: 'attack',
  cleave: 'attack',
  thunder: 'attack',
  moonfang: 'attack',
  hundredfold: 'attack',
  corona: 'support',
  cannon: 'attack',
  dawnbringer: 'attack',
  chains: 'support',
  legion: 'support',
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
  glacier: 'defence',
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

export type SkillArt = Extract<
  SpellId,
  'starfall' | 'nova' | 'beam' | 'zoltraak' | 'purple' | 'rasengan' | 'cleave' | 'thunder' | 'moonfang' | 'hundredfold' | 'cannon' | 'dawnbringer' | 'chains' | 'legion' | 'gravity' | 'bastion'
  | 'flashcut' | 'stillwater' | 'petal' | 'reed' | 'shieldrush' | 'oath' | 'sunder'
  | 'parry' | 'mirror' | 'tower'
  | 'upheaval' | 'boulder' | 'faultline' | 'stonebreaker'
  | 'chainbolt' | 'stormcloud' | 'cyclone' | 'updraft' | 'wildfire'
  | 'undertow' | 'icicle' | 'skybolt' | 'heron' | 'windshear' | 'thunderstep' | 'crescendo' | 'sunfall' | 'eclipsecut' | 'winteredge'
  | 'lattice' | 'cloister' | 'veil' | 'rime' | 'galewheel'
  | 'riptide' | 'waterprison' | 'rainfall' | 'icespears' | 'glacier'
>;
export type BuffArt = Extract<SpellId, 'ward' | 'mend' | 'breath' | 'corona' | 'rally' | 'emberbrand' | 'noon'>;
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

/** Binding actions of the 7 skill slots (Q E R F Z X C) and the 3 buff slots (1 2 3). */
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

export const DEFAULT_LOADOUT: readonly LoadoutArt[] = [
  'starfall', 'zoltraak', 'purple', 'rasengan', 'cleave', 'thunder', 'nova',
  'ward', 'mend', 'breath',
];

export function isLoadoutArt(id: unknown): id is LoadoutArt {
  return typeof id === 'string' && (LOADOUT_ARTS as readonly string[]).includes(id);
}

/** Which kind of slot this index is. */
export function slotKind(slot: number): 'skill' | 'buff' {
  return slot < SKILL_SLOTS ? 'skill' : 'buff';
}

/** Can `art` sit in `slot`? */
export function fitsSlot(art: LoadoutArt, slot: number): boolean {
  return SLOT_CATEGORY[art] === slotKind(slot);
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
  const skills = ['starfall', ...arts.filter((a) => SLOT_CATEGORY[a] === 'skill'), 'nova', 'beam'];
  const buffs = [...arts.filter((a) => SLOT_CATEGORY[a] === 'buff'), 'ward', 'mend', 'breath'];
  const unique = (list: string[], n: number): string[] => list.filter((a, i) => list.indexOf(a) === i).slice(0, n);
  const order: readonly string[] = ['ward', 'mend', 'breath', 'corona'];
  const buffSlots = unique(buffs, BUFF_SLOTS).sort((x, y) => order.indexOf(x) - order.indexOf(y));
  return sanitizeLoadout([...unique(skills, SKILL_SLOTS), ...buffSlots]);
}

/**
 * A valid 7 + 3 loadout from anything (a save, a debug call): a six-entry
 * #25 loadout migrates; unknown ids, entries in the wrong kind of slot and
 * duplicates are dropped and the gaps refilled from the defaults, then the
 * pool. A slot left empty (null) stays empty.
 */
export function sanitizeLoadout(raw: unknown): LoadoutSlot[] {
  if (Array.isArray(raw) && raw.length === 6) return migrateLegacyLoadout(raw);
  const out: LoadoutSlot[] = new Array(LOADOUT_SIZE).fill(null);
  const used = new Set<LoadoutArt>();
  const empty = new Set<number>();
  if (Array.isArray(raw)) {
    for (let i = 0; i < LOADOUT_SIZE; i++) {
      const id = raw[i];
      if (id === null) empty.add(i);
      else if (isLoadoutArt(id) && fitsSlot(id, i) && !used.has(id)) {
        out[i] = id;
        used.add(id);
      }
    }
  }
  for (let i = 0; i < LOADOUT_SIZE; i++) {
    if (out[i] || empty.has(i)) continue;
    const spare = [...DEFAULT_LOADOUT, ...LOADOUT_ARTS].find((id) => fitsSlot(id, i) && !used.has(id))!;
    out[i] = spare;
    used.add(spare);
  }
  return out;
}

/** #85: the bar a weapon starts with: its skills (Q E R F Z X C), then its buffs (1 2 3). */
function bar(skills: SkillArt[], buffs: BuffArt[]): readonly LoadoutSlot[] {
  return [
    ...Array.from({ length: SKILL_SLOTS }, (_, i) => skills[i] ?? null),
    ...Array.from({ length: BUFF_SLOTS }, (_, i) => buffs[i] ?? null),
  ];
}

const FAMILY_LOADOUT: Record<WeaponFamily, readonly LoadoutSlot[]> = {
  katana: bar(['flashcut', 'stillwater', 'petal', 'reed', 'parry', 'cleave', 'hundredfold'], ['breath', 'corona']),
  longsword: bar(['shieldrush', 'oath', 'sunder', 'cleave', 'moonfang', 'parry', 'tower'], ['rally', 'breath', 'corona']),
  twinblades: bar(['hundredfold', 'cleave', 'moonfang', 'parry', 'windshear', 'thunderstep', 'crescendo'], ['corona', 'emberbrand']),
  greataxe: bar(['faultline', 'cleave', 'moonfang', 'parry', 'sunfall', 'eclipsecut'], ['corona', 'noon']),
  spear: bar(['moonfang', 'cleave', 'parry', 'undertow', 'icicle', 'skybolt', 'heron'], ['breath', 'corona']),
  staff: bar(['starfall', 'zoltraak', 'purple', 'rasengan', 'mirror', 'thunder', 'nova'], ['ward', 'mend']),
  wand: bar(['zoltraak', 'beam', 'rasengan', 'chains', 'thunder', 'nova', 'mirror'], ['ward', 'mend']),
  runehands: bar(['rasengan', 'nova', 'gravity', 'bastion', 'mirror', 'thunder', 'chains'], ['ward', 'mend']),
  bow: bar([], []),
};

/**
 * Earlier default bars: before blades had skills of their own (#83), and before
 * guards were skills (#97), before the Stone set and the other blades' skills (#101). A bar still exactly one of these takes today's.
 */
const FORMER_LOADOUT: Partial<Record<WeaponFamily, ReadonlyArray<readonly LoadoutSlot[]>>> = {
  katana: [
    bar(['hundredfold', 'moonfang', 'cleave'], ['breath', 'corona']),
    bar(['flashcut', 'stillwater', 'petal', 'reed', 'moonfang', 'cleave', 'hundredfold'], ['breath', 'corona']),
  ],
  longsword: [
    bar(['cleave', 'moonfang', 'hundredfold'], ['breath', 'corona']),
    bar(['shieldrush', 'oath', 'sunder', 'cleave', 'moonfang'], ['rally', 'breath', 'corona']),
  ],
  twinblades: [bar(['hundredfold', 'cleave', 'moonfang'], ['corona']), bar(['hundredfold', 'cleave', 'moonfang', 'parry'], ['corona'])],
  greataxe: [bar(['cleave', 'moonfang'], ['corona']), bar(['cleave', 'moonfang', 'parry'], ['corona']), bar(['faultline', 'cleave', 'moonfang', 'parry'], ['corona'])],
  spear: [bar(['moonfang', 'cleave'], ['breath', 'corona']), bar(['moonfang', 'cleave', 'parry'], ['breath', 'corona'])],
  staff: [bar(['starfall', 'zoltraak', 'purple', 'rasengan', 'beam', 'thunder', 'nova'], ['ward', 'mend'])],
  wand: [bar(['zoltraak', 'beam', 'rasengan', 'chains', 'thunder', 'nova', 'legion'], ['ward', 'mend'])],
  runehands: [bar(['rasengan', 'nova', 'gravity', 'bastion', 'legion', 'thunder', 'chains'], ['ward', 'mend'])],
};

/**
 * #83: a saved bar in the hands of `family`. One never touched since the old
 * default takes the new one; otherwise only blade arts this blade no longer
 * knows leave it, and their keys stay empty.
 */
export function loadoutFor(family: WeaponFamily, raw: unknown): LoadoutSlot[] {
  const loadout = sanitizeLoadout(raw);
  if (FORMER_LOADOUT[family]?.some((former) => loadout.every((art, i) => art === former[i]))) return defaultLoadout(family);
  if (!FAMILY[family].blade) return loadout;
  return loadout.map((art) => (art && ART_REQUIREMENT[art].kind === 'blade' && !weaponAllows(art, family) ? null : art));
}

export function defaultLoadout(family: WeaponFamily): LoadoutSlot[] {
  return [...FAMILY_LOADOUT[family]];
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
export type UltimateId = Extract<SpellId, 'sanctum' | 'requiem'>;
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

/** Blades call the rain of blades; magic (and the bow) opens the Sanctum. */
export function defaultUltimate(family: WeaponFamily): UltimateId {
  return FAMILY_LOADOUT[family].includes('cleave') ? 'requiem' : 'sanctum';
}

/** The slot action that casts `art` in this loadout (null when it is not slotted). */
export function slotActionFor(loadout: readonly LoadoutSlot[], art: SpellId): SlotAction | null {
  const slot = loadout.indexOf(art as LoadoutArt);
  return slot >= 0 ? SLOT_ACTIONS[slot] : null;
}
