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

/** Hair takes any colour (`#rrggbb`), and another one underneath; these are only the ready-made ones. */
export const HAIR_COLOURS: ReadonlyArray<{ name: string; colour: number }> = [
  { name: 'Ivory', colour: 0xf1e9dc },
  { name: 'Silver', colour: 0xc9ced8 },
  { name: 'Honey', colour: 0xe2b566 },
  { name: 'Chestnut', colour: 0x7a4a30 },
  { name: 'Copper', colour: 0xc2602f },
  { name: 'Crimson', colour: 0x9c2436 },
  { name: 'Rose', colour: 0xe79ab0 },
  { name: 'Lilac', colour: 0xb79ad6 },
  { name: 'Azure', colour: 0x4f86cf },
  { name: 'Jade', colour: 0x4c9a7e },
  { name: 'Umber', colour: 0x3b2a26 },
  { name: 'Raven', colour: 0x1a1d29 },
];

/** What a hero's hair is coloured with. `null`: as Seraphine's or Elian's is painted; no `under`: the hair's own shade. */
export interface HairChoice {
  colour: number | null;
  under?: number | null;
}

export type EyesId = 'clear' | 'gentle' | 'keen' | 'dreamy';
export type NoseId = 'fine' | 'straight' | 'button';
export type MouthId = 'small' | 'smiling' | 'full';

/** The parts of a face. The first of each is the one Seraphine and Elian have; every one goes with every other. */
export interface FaceChoice {
  eyes: EyesId;
  nose: NoseId;
  mouth: MouthId;
}
export const OWN_FACE: Readonly<FaceChoice> = { eyes: 'clear', nose: 'fine', mouth: 'small' };
export const EYES: Record<EyesId, string> = { clear: 'Clear', gentle: 'Gentle', keen: 'Keen', dreamy: 'Dreamy' };
export const NOSES: Record<NoseId, string> = { fine: 'Fine', straight: 'Straight', button: 'Button' };
export const MOUTHS: Record<MouthId, string> = { small: 'Small', smiling: 'Smiling', full: 'Full' };
