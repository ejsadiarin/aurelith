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

export const RACES = ['human', 'elf'] as const satisfies readonly Race[];
export const OUTFITS = ['traveller', 'mage', 'fighter'] as const;
export type OutfitId = (typeof OUTFITS)[number];
export const OUTFIT_NAMES: Record<OutfitId, string> = { traveller: 'Traveller', mage: 'Mage', fighter: 'Fighter' };

/** Each gender's hairstyles; the first is Seraphine's and Elian's own. The ids are the builders' (`--hair`). */
export const HAIRS: Record<Gender, Readonly<Record<string, string>>> = {
  female: { long: 'Long', back: 'Swept back', pony: 'Ponytail', bob: 'Bob', waves: 'Waves', hime: 'Hime cut' },
  male: { a: 'Swept', tied: 'Tied', back: 'Combed back', messy: 'Messy', samurai: 'Samurai', buzz: 'Buzz cut' },
};

/** The whole recipe of a created hero: small enough to save, and to send to another player's game later. */
export interface Look extends FaceChoice {
  gender: Gender;
  race: Race;
  skin: SkinId;
  hair: string;
  /** `#rrggbb` as numbers; null: as Seraphine's or Elian's. */
  hairColour: number | null;
  hairUnder: number | null;
  /** None until the player chooses one, also with the presets (the owner's wish). */
  outfit: OutfitId | null;
}

/** The three files one look is put together from, the face first. */
export function partFiles({ gender, race, hair, outfit }: Pick<Look, 'gender' | 'race' | 'hair' | 'outfit'>): [string, string, string] {
  const who = gender === 'female' ? 'her' : 'him';
  const ears = race === 'elf' ? 'elf' : 'round';
  return [`${who}-face-${ears}`, `${who}-hair-${hair}-${ears}`, `${who}-body-${outfit ?? 'none'}`];
}

/** Seraphine and Elian to start from: body, race and face, no clothes chosen. */
export const PRESETS: Record<Gender, Readonly<Look>> = {
  female: { gender: 'female', race: 'elf', skin: 'porcelain', hair: 'long', hairColour: null, hairUnder: null, outfit: null, ...OWN_FACE },
  male: { gender: 'male', race: 'human', skin: 'porcelain', hair: 'a', hairColour: null, hairUnder: null, outfit: null, ...OWN_FACE },
};

const among = <T extends string>(raw: unknown, all: readonly T[], or: T): T => (all.includes(raw as T) ? (raw as T) : or);
const colour = (raw: unknown): number | null => (typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 && raw <= 0xffffff ? raw : null);

/** Whatever a save (or, one day, another player) says, a look that can be built. Null: no created hero. */
export function sanitizeLook(raw: unknown): Look | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r.gender !== 'female' && r.gender !== 'male') return null;
  const own = PRESETS[r.gender];
  return {
    gender: r.gender,
    race: among(r.race, RACES, own.race),
    skin: among(r.skin, SKIN_IDS, own.skin),
    hair: among(r.hair, Object.keys(HAIRS[r.gender]), own.hair),
    hairColour: colour(r.hairColour),
    hairUnder: colour(r.hairUnder),
    eyes: among(r.eyes, Object.keys(EYES) as EyesId[], own.eyes),
    nose: among(r.nose, Object.keys(NOSES) as NoseId[], own.nose),
    mouth: among(r.mouth, Object.keys(MOUTHS) as MouthId[], own.mouth),
    outfit: r.outfit == null ? null : among(r.outfit, OUTFITS, OUTFITS[0]),
  };
}

/** Any look at all, evenly over the choices; always dressed. */
export function randomLook(random: () => number, gender: Gender = random() < 0.5 ? 'female' : 'male'): Look {
  const of = <T>(all: readonly T[]): T => all[Math.min(Math.floor(random() * all.length), all.length - 1)];
  return {
    gender,
    race: of(RACES),
    skin: of(SKIN_IDS),
    hair: of(Object.keys(HAIRS[gender])),
    hairColour: of(HAIR_COLOURS).colour,
    hairUnder: random() < 0.25 ? of(HAIR_COLOURS).colour : null,
    eyes: of(Object.keys(EYES) as EyesId[]),
    nose: of(Object.keys(NOSES) as NoseId[]),
    mouth: of(Object.keys(MOUTHS) as MouthId[]),
    outfit: of(OUTFITS),
  };
}

export const NAME_MAX = 20;
/** #155: a hero without a name of their own is called as the preset is. */
export const lookName = (look: Pick<Look, 'gender'>, name = ''): string => name.trim().slice(0, NAME_MAX) || (look.gender === 'female' ? 'Seraphine' : 'Elian');

/** A hero of the player's own: who they are and how the menus picture them. Saved with the journey. */
export interface OwnHero {
  look: Look;
  /** Empty: called as the preset is. */
  name: string;
  /** Pictures taken on the creator's stage (`data:image/…`): a face, and the whole figure. */
  bust: string | null;
  full: string | null;
}

const picture = (raw: unknown): string | null => (typeof raw === 'string' && raw.length < 120_000 && /^data:image\/(webp|png|jpeg);base64,[\w+/=]+$/.test(raw) ? raw : null);

export function sanitizeOwn(raw: unknown): OwnHero | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const look = sanitizeLook(r.look);
  if (!look) return null;
  return { look, name: typeof r.name === 'string' ? r.name.trim().slice(0, NAME_MAX) : '', bust: picture(r.bust), full: picture(r.full) };
}

const DRAFT = 'aurelith.creator';

/** The hero made last, for the next journey and the Training Grounds, which keep no save. */
export function loadOwn(): OwnHero | null {
  try {
    return sanitizeOwn(JSON.parse(localStorage.getItem(DRAFT) ?? 'null'));
  } catch {
    return null;
  }
}

export function keepOwn(own: OwnHero): void {
  try {
    localStorage.setItem(DRAFT, JSON.stringify(own));
  } catch {
    // Private windows have no store: the hero lives as long as the page.
  }
}
