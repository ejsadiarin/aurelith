import type { ClassId, SkillId } from './types';

export interface HeroClassDefinition {
  id: ClassId;
  name: string;
  role: string;
  epithet: string;
  description: string;
  flavor: string;
  glyph: string;
  accent: string;
  accentRgb: string;
  /** Multipliers and additive bonuses applied in DerivedStats. */
  hpMul: number;
  manaMul: number;
  spellMul: number;
  attackMul: number;
  critAdd: number;
  moveMul: number;
  damageReduction: number;
  /** Basic attack profile. */
  basicName: string;
  basicGlyph: string;
  basicDescription: string;
  basicRange: number;
  basicCooldown: number;
  basicDamage: number;
  basicKind: 'bolt' | 'cleave' | 'arrow';
  basicColor: number;
  dashColor: number;
  /** Four short pitch lines shown on the class card. */
  traits: string[];
  /** Free nodes learned at the start; the whole tree stays open to every path. */
  startingSkills: SkillId[];
}

export const HERO_CLASSES: Record<ClassId, HeroClassDefinition> = {
  mage: {
    id: 'mage',
    name: 'Dawnsworn',
    role: 'Mage',
    epithet: 'Keeper of the Hymn',
    description: 'Channel the last dawn through staff and sigil. Highest spellpower and focus; mythic arts burn brightest.',
    flavor: 'The sun did not die. It learned to be carried.',
    glyph: 'i-bolt',
    accent: '#f2d18b',
    accentRgb: '242, 209, 139',
    hpMul: 1,
    manaMul: 1.15,
    spellMul: 1.08,
    attackMul: 0.9,
    critAdd: 0,
    moveMul: 1,
    damageReduction: 0,
    basicName: 'Starbolt',
    basicGlyph: 'i-bolt',
    basicDescription: 'A swift mote of starfire. Click a Hollow to loose it.',
    basicRange: 13,
    basicCooldown: 0.8,
    basicDamage: 1.4 / 0.9,
    basicKind: 'bolt',
    basicColor: 0xffd889,
    dashColor: 0x9ff6e7,
    traits: ['Highest spellpower', 'Deep focus pool', 'Starbolt at range', 'Mythic arts excel'],
    startingSkills: ['ember', 'lance'],
  },
  warrior: {
    id: 'warrior',
    name: 'Sunblade',
    role: 'Warrior',
    epithet: 'Shield of the Last Dawn',
    description: 'Close the distance beneath sword and shield. Cleave packs of Hollow, endure punishment and answer with the dawn.',
    flavor: 'Some light is not spoken. It is struck.',
    glyph: 'i-sword',
    accent: '#ffb184',
    accentRgb: '255, 177, 132',
    hpMul: 1.45,
    manaMul: 0.72,
    spellMul: 0.75,
    attackMul: 1.5,
    critAdd: 0.01,
    moveMul: 0.97,
    damageReduction: 0.12,
    basicName: 'Suncleave',
    basicGlyph: 'i-sword',
    basicDescription: 'A wide sword arc that cuts every Hollow at close range.',
    basicRange: 4.8,
    basicCooldown: 0.5,
    basicDamage: 1.4 / 1.5,
    basicKind: 'cleave',
    basicColor: 0xffcf83,
    dashColor: 0xffc27a,
    traits: ['+45% vitality', '12% damage reduction', 'Cleaving melee basic', 'Shift dash closes gaps'],
    startingSkills: ['well', 'mend', 'cleave'],
  },
  ranger: {
    id: 'ranger',
    name: 'Veilrunner',
    role: 'Ranger',
    epithet: 'Arrow of the Open Sky',
    description: 'Read the wind, kite the dark and strike from beyond its reach. Fastest movement, highest critical chance and the longest basic attack.',
    flavor: 'The horizon is a bowstring. Loose it.',
    glyph: 'i-bow',
    accent: '#9ff0cf',
    accentRgb: '159, 240, 207',
    hpMul: 0.93,
    manaMul: 0.98,
    spellMul: 0.9,
    attackMul: 1.18,
    critAdd: 0.03,
    moveMul: 1.12,
    damageReduction: 0,
    basicName: 'Veilshot',
    basicGlyph: 'i-bow',
    basicDescription: 'A fast, long-range arrow with a high chance to critically strike.',
    basicRange: 16.5,
    basicCooldown: 0.68,
    basicDamage: 1.4 / 1.18,
    basicKind: 'arrow',
    // #109: wood and feather, not light.
    basicColor: 0xcdb892,
    dashColor: 0xa9f5d8,
    traits: ['+12% movement', '+10% critical chance', '16.5m basic range', 'Shift dash weaves the field'],
    startingSkills: ['ember', 'crit'],
  },
};

export const CLASS_ORDER: ClassId[] = ['mage', 'warrior', 'ranger'];

export function isClassId(value: unknown): value is ClassId {
  return value === 'mage' || value === 'warrior' || value === 'ranger';
}

export function heroClass(id: ClassId): HeroClassDefinition {
  return HERO_CLASSES[id];
}
