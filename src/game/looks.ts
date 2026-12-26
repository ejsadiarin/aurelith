/** What a player chooses for a hero of their own (#155). Looks only: nothing here changes strength, reach or speed. */

export type Gender = 'female' | 'male';
export type Race = 'human' | 'elf';
export type SkinId = 'porcelain' | 'fair' | 'honey' | 'bronze' | 'umber' | 'ebony';

/** Six natural tones, light to dark. `null`: as painted. */
export const SKINS: Record<SkinId, { name: string; colour: number | null }> = {
  porcelain: { name: 'Porcelain', colour: null },
  fair: { name: 'Fair', colour: 0xfadcc4 },
  honey: { name: 'Honey', colour: 0xe9c4a6 },
  bronze: { name: 'Bronze', colour: 0xc89a7c },
  umber: { name: 'Umber', colour: 0x98694f },
  ebony: { name: 'Ebony', colour: 0x6b4433 },
};
export const SKIN_IDS = Object.keys(SKINS) as SkinId[];
