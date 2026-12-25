import type { Attire, HeroId } from './types';

/** #149: the colours each set of clothes comes in; the first is what it comes in at first. Looks only. */
export interface Dye {
  id: string;
  name: string;
  /** Two colours for its button, per hero. */
  swatch: Record<HeroId, [string, string]>;
}

const same = (a: string, b: string): Record<HeroId, [string, string]> => ({ seraphine: [a, b], elian: [a, b] });

/** Seraphine's own wardrobe (`assets-src/characters/wardrobe.py`): the painted colours first, then the two the packer makes from them. */
const wardrobe = (plum: string, violet: string): readonly Dye[] => [
  { id: 'mage', name: 'Dawn', swatch: same(plum, violet) },
  { id: 'warrior', name: 'Crimson', swatch: same('#a5353c', '#4a2233') },
  { id: 'ranger', name: 'Forest', swatch: same('#4b8265', '#22443a') },
];

export const DYES: Record<Attire, readonly Dye[]> = {
  traveller: [
    { id: 'weapon', name: 'By weapon', swatch: same('#8a6a86', '#4f8468') },
    { id: 'mage', name: 'Dawn', swatch: { seraphine: ['#86476a', '#dcb468'], elian: ['#33405f', '#c6cfe0'] } },
    { id: 'warrior', name: 'Crimson', swatch: { seraphine: ['#a5353c', '#e0b660'], elian: ['#6e2430', '#d2ac62'] } },
    { id: 'ranger', name: 'Forest', swatch: { seraphine: ['#4b8265', '#c9a05a'], elian: ['#3a6350', '#c39a5c'] } },
  ],
  seaside: [
    { id: 'ivory', name: 'Ivory', swatch: { seraphine: ['#fbf6ec', '#5cc4b8'], elian: ['#f3ead8', '#2c7f9c'] } },
    { id: 'lagoon', name: 'Lagoon', swatch: { seraphine: ['#24689a', '#5cc4b8'], elian: ['#2c7f9c', '#f4f1ea'] } },
    { id: 'coral', name: 'Coral', swatch: { seraphine: ['#d9584f', '#ffc27a'], elian: ['#c9483f', '#f8ead6'] } },
    { id: 'midnight', name: 'Midnight', swatch: { seraphine: ['#2a2750', '#8f7ad0'], elian: ['#23233a', '#b9a6e8'] } },
  ],
  field: wardrobe('#7e3c62', '#9a93a8'),
  town: wardrobe('#98447b', '#d9cfe8'),
  ritual: wardrobe('#6a3478', '#e8c27c'),
};

export const ATTIRES: Record<Attire, string> = { traveller: 'Traveller', seaside: 'Seaside', field: 'Field', town: 'Town', ritual: 'Ritual' };

/** What each hero owns. */
export const WARDROBE: Record<HeroId, readonly Attire[]> = { seraphine: ['traveller', 'seaside', 'field', 'town', 'ritual'], elian: ['traveller', 'seaside'] };
export const attireFor = (hero: HeroId, attire: unknown): Attire => WARDROBE[hero].find((a) => a === attire) ?? 'traveller';

/** The parts of an outfit that take a colour of their own, what they are painted in at first, and how light that paint is (measured, linear). */
export const PARTS: Record<HeroId, Record<Attire, ReadonlyArray<{ name: string; colour: string; light: number }>>> = {
  seraphine: {
    traveller: [{ name: 'Coat and sleeves', colour: '#98447b', light: 0.136 }, { name: 'Dress and boots', colour: '#412750', light: 0.055 }],
    seaside: [{ name: 'Swimsuit', colour: '#fcf8f2', light: 0.93 }, { name: 'Skirt', colour: '#62c6ba', light: 0.5 }],
    field: [{ name: 'Coat and sleeves', colour: '#7e3c62', light: 0.09 }, { name: 'Leggings and steel', colour: '#33253c', light: 0.05 }],
    town: [{ name: 'Bodice and skirt', colour: '#98447b', light: 0.136 }, { name: 'Corset and sleeves', colour: '#412750', light: 0.055 }],
    ritual: [{ name: 'Panels and sleeves', colour: '#6a3478', light: 0.075 }, { name: 'Mantle and tabards', colour: '#35204a', light: 0.045 }],
  },
  elian: { traveller: [{ name: 'Coat', colour: '#222c46', light: 0.034 }], seaside: [{ name: 'Shirt and shorts', colour: '#2c7f9c', light: 0.185 }], field: [], town: [], ritual: [] },
};

const SHADES: Partial<Record<Attire, Record<string, readonly string[]>>> = {
  traveller: { warrior: ['#a5353c', '#4a2233'], ranger: ['#4b8265', '#22443a'] },
  field: { warrior: ['#a5353c', '#4a2233'], ranger: ['#4b8265', '#22443a'] },
  town: { warrior: ['#a5353c', '#4a2233'], ranger: ['#4b8265', '#22443a'] },
  ritual: { warrior: ['#a5353c', '#4a2233'], ranger: ['#4b8265', '#22443a'] },
  seaside: { lagoon: ['#2b72a6', '#62c6ba'], coral: ['#e2655a', '#ffc680'], midnight: ['#3a3666', '#8472cc'] },
};

/** The colour of each part in a ready-made dye: where someone's own colours start from. */
export function partColours(hero: HeroId, attire: Attire, dye: string): string[] {
  const parts = PARTS[hero][attire].map((p) => p.colour);
  if (!parts.length) return [];
  if (hero === 'seraphine') return [...(SHADES[attire]?.[dye] ?? parts)];
  return dye === 'weapon' || dye === firstDyes(hero)[attire] ? parts : [DYES[attire].find((d) => d.id === dye)?.swatch[hero][0] ?? parts[0]];
}

/** What each set of clothes is dyed. Elian's shirt was blue from the start; Seraphine's swimsuit is ivory, and she wears the plum of her model sheets with every weapon until another is chosen (#155). */
export type Dyes = Record<Attire, string>;
export const firstDyes = (hero: HeroId): Dyes => ({ traveller: hero === 'seraphine' ? 'mage' : 'weapon', seaside: hero === 'elian' ? 'lagoon' : 'ivory', field: 'mage', town: 'mage', ritual: 'mage' });

export function sanitizeDyes(raw: unknown, hero: HeroId): Dyes {
  const out = firstDyes(hero);
  if (raw && typeof raw === 'object') {
    for (const attire of Object.keys(DYES) as Attire[]) {
      const id = (raw as Record<string, unknown>)[attire];
      if (DYES[attire].some((d) => d.id === id)) out[attire] = id as string;
    }
  }
  return out;
}
