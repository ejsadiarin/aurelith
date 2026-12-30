import { ASSETS } from './AssetManifest';

/**
 * #217: everything the boot will ask for, asked for at once. Unpacking goes one step after another, and
 * each step used to wait for its own files; now they come down while the valley is being built. Only the
 * browser's cache is filled: whoever needs a file loads it as before, and a missing one is noticed there.
 */
const AT_BOOT = /^(creature-.+|terrain-.+)$/;
/** The anime bodies: not for who plays the older heroes (`?rig=classic`). Caldrath's people come when somebody goes there (`prepareFolk`). */
const ANIME = /^(vrm-(seraphine|elian)|boss-warden|enemy-(?!(guard|knight|pupilf?|noblef?)$).+)$/;

const LOOSE = [
  'assets/world/flora.bin',
  'assets/world/clouds.webp',
  'assets/world/strokes.webp',
  'assets/world/sprays.webp',
];

export function prefetchBoot(anime: boolean): void {
  const base = import.meta.env.BASE_URL ?? '/';
  const files = [...LOOSE, ...ASSETS.filter((a) => a.group === 'boot' || AT_BOOT.test(a.id) || (anime && ANIME.test(a.id))).map((a) => a.url)];
  for (const url of files) {
    void fetch(`${base}${url}`)
      .then((answer) => answer.arrayBuffer())
      .catch(() => undefined);
  }
}

/** The parts of the program that come after the main one: their code is read while the valley is built. */
export function prefetchCode(): void {
  void Promise.all([
    import('../visuals/vrm'),
    import('../visuals/hollow/AnimeKit'),
    import('../visuals/hollow/AnimeHollow'),
    import('../visuals/boss/WardenBody'),
  ]).catch(() => undefined);
}
