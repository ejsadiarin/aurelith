import type { SkillId } from './types';

export interface SkillNode {
  id: SkillId;
  name: string;
  epithet: string;
  description: string;
  flavor: string;
  cost: number;
  requires: SkillId | null;
  x: number;
  y: number;
  glyph: string;
  branch: 'solar' | 'tide' | 'mythic';
}

export const SKILL_NODES: SkillNode[] = [
  {
    id: 'ember',
    name: 'Kindled Soul',
    epithet: 'The first spark',
    description: 'Spellpower is increased by 15%.',
    flavor: 'The dark is not empty. It is waiting to be lit.',
    cost: 1,
    requires: null,
    x: 350,
    y: 406,
    glyph: 'i-starfall',
    branch: 'solar',
  },
  {
    id: 'well',
    name: 'Aetherwell',
    epithet: 'The deep spring',
    description: 'Maximum Focus is increased by 30 and Focus regenerates 2 faster.',
    flavor: 'Every light has a well beneath it, and the well is patient.',
    cost: 1,
    requires: null,
    x: 650,
    y: 406,
    glyph: 'i-nova',
    branch: 'tide',
  },
  {
    id: 'crit',
    name: 'Falling Star',
    epithet: 'A lucky fracture',
    description: 'Critical strike chance is increased by 8%.',
    flavor: 'Some lights do not fall where they are meant to.',
    cost: 1,
    requires: 'ember',
    x: 220,
    y: 264,
    glyph: 'i-starfall',
    branch: 'solar',
  },
  {
    id: 'lance',
    name: 'Solar Lance',
    epithet: 'The spear of morning',
    description: 'Unlocks Solar Lance. A line of dawnlight pierces all Hollow in its path.',
    flavor: 'She raised no sword. She raised the morning, and it was enough.',
    cost: 2,
    requires: 'ember',
    x: 492,
    y: 260,
    glyph: 'i-beam',
    branch: 'solar',
  },
  {
    id: 'frost',
    name: 'Winter’s Halo',
    epithet: 'The held breath',
    description: 'Frost Nova deals 30% more damage and reaches 30% farther.',
    flavor: 'The old winter never left the valley. It only learned to sleep.',
    cost: 2,
    requires: 'well',
    x: 776,
    y: 264,
    glyph: 'i-nova',
    branch: 'tide',
  },
  {
    id: 'mend',
    name: 'Dawnmend',
    epithet: 'The returning light',
    description: 'Unlocks Dawnmend. Restore 35% of your vitality in first light.',
    flavor: 'Dawn is only a wound the night learns to heal.',
    cost: 2,
    requires: 'well',
    x: 858,
    y: 420,
    glyph: 'i-mend',
    branch: 'tide',
  },
  {
    id: 'sunbrand',
    name: 'Sunbrand',
    epithet: 'The mark of no surrender',
    description: 'Critical strikes deal an additional 35% damage.',
    flavor: 'Let them know the sun was here, and did not bend.',
    cost: 2,
    requires: 'crit',
    x: 310,
    y: 132,
    glyph: 'i-bolt',
    branch: 'solar',
  },
  {
    id: 'zenith',
    name: 'Zenith',
    epithet: 'The high and terrible noon',
    description: 'All spell damage is increased by 12% and all spell cooldowns are reduced by 12%.',
    flavor: 'There is a moment when the whole sky belongs to you. Take it.',
    cost: 3,
    requires: 'lance',
    x: 604,
    y: 106,
    glyph: 'i-starfall',
    branch: 'solar',
  },
  {
    id: 'zoltraak',
    name: 'Zoltraak',
    epithet: 'The mage’s ordinary answer',
    description: 'Unlocks Zoltraak. A piercing arcane laser that can curve toward a marked Hollow. Hold to charge a straight long-range sniper shot.',
    flavor: 'A spell from a far country, where ordinary magic learned to end monsters.',
    cost: 2,
    requires: 'ember',
    x: 132,
    y: 390,
    glyph: 'i-zoltraak',
    branch: 'mythic',
  },
  {
    id: 'rasengan',
    name: 'Rasengan',
    epithet: 'The spiral that never stops',
    description: 'Unlocks Rasengan. Hold 7 to gather a spinning sphere; release to hurl it. The longer the charge, the larger the blast and the deeper the crater.',
    flavor: 'It was never a technique to be copied. Only carried, and made kinder.',
    cost: 2,
    requires: 'crit',
    x: 132,
    y: 146,
    glyph: 'i-rasengan',
    branch: 'mythic',
  },
  {
    id: 'purple',
    name: 'Hollow Purple',
    epithet: 'The imaginary mass',
    description: 'Unlocks Hollow Purple. Blue and red collapse into a huge circle that travels in a straight line, erasing everything it passes through.',
    flavor: 'Two impossible answers, pressed together until the question disappears.',
    cost: 3,
    requires: 'zenith',
    x: 842,
    y: 112,
    glyph: 'i-purple',
    branch: 'mythic',
  },
  {
    id: 'breath',
    name: 'Tidal Breathing',
    epithet: 'First form: rising tide',
    description: 'Unlocks Tidal Breathing. Enter a 22s stance with +10% movement where the eleven Water Forms replace your mythic bar.',
    flavor: 'Breathe in the sea. Breathe out the storm.',
    cost: 2,
    requires: 'mend',
    x: 880,
    y: 532,
    glyph: 'i-breath',
    branch: 'mythic',
  },
  {
    id: 'cleave',
    name: 'Cleave',
    epithet: 'The drawn edge',
    description: 'Unlocks Cleave. Draw a cut across the world; on release the slash follows your line through Hollow, timber and terrain.',
    flavor: 'The world is a page. Some hands are allowed to underline.',
    cost: 3,
    requires: 'rasengan',
    x: 70,
    y: 64,
    glyph: 'i-cleave',
    branch: 'mythic',
  },
  {
    id: 'thunder',
    name: 'Thunderclap',
    epithet: 'The falling drum',
    description: 'Unlocks Thunderclap. Tap 0 to chain lightning through nearby Hollow; hold to call Honoikazuchi no Kami from the sky.',
    flavor: 'The storm does not knock. It arrives.',
    cost: 3,
    requires: 'sunbrand',
    x: 420,
    y: 62,
    glyph: 'i-thunder',
    branch: 'mythic',
  },
];

export const SKILL_LINKS: [SkillId | 'root', SkillId][] = [
  ['root', 'ember'],
  ['root', 'well'],
  ['ember', 'crit'],
  ['ember', 'lance'],
  ['well', 'frost'],
  ['well', 'mend'],
  ['crit', 'sunbrand'],
  ['lance', 'zenith'],
  ['ember', 'zoltraak'],
  ['crit', 'rasengan'],
  ['zenith', 'purple'],
  ['mend', 'breath'],
  ['rasengan', 'cleave'],
  ['sunbrand', 'thunder'],
];

export const ROOT_POS = { x: 500, y: 516 };

export function skillById(id: SkillId): SkillNode {
  const node = SKILL_NODES.find((entry) => entry.id === id);
  if (!node) throw new Error(`Unknown skill: ${id}`);
  return node;
}

export function canUnlockSkill(
  id: SkillId,
  unlocked: ReadonlySet<SkillId>,
  points: number,
): { ok: boolean; reason: string } {
  const node = skillById(id);
  if (unlocked.has(id)) return { ok: false, reason: 'Already kindled.' };
  if (points < node.cost) return { ok: false, reason: 'Not enough Starlight.' };
  if (node.requires && !unlocked.has(node.requires)) {
    return { ok: false, reason: `Kindle ${skillById(node.requires).name} first.` };
  }
  return { ok: true, reason: '' };
}
