/**
 * Runtime asset registry (#4). Every external file the game can load, with
 * the group it preloads in. Paths are relative to Vite's base URL; files live
 * under `public/assets/` and are listed (source, author, license) in
 * ASSETS.md. Anything missing falls back to the procedural builders.
 */
export type AssetKind = 'gltf' | 'texture' | 'ktx2' | 'hdr' | 'audio' | 'json';

/** `boot` blocks the title screen; `lazy` loads on first use. */
export type AssetGroup = 'boot' | 'world' | 'combat' | 'training' | 'lazy';

export interface AssetEntry {
  id: string;
  url: string;
  kind: AssetKind;
  group: AssetGroup;
  /** Approximate size, for progress weighting. */
  bytes?: number;
}

export const ASSETS: readonly AssetEntry[] = [
  {
    // KayKit Adventurers Mage (CC0): rigged, 76 clips. The Training Grounds
    // showcase uses it to prove the GLTF/meshopt/WebP path; #10 evaluates it
    // as a skinned-hero candidate.
    id: 'kaykit-mage',
    url: 'assets/models/kaykit-mage.glb',
    kind: 'gltf',
    group: 'training',
    bytes: 1_668_000,
  },
];

export const ASSET_INDEX: Readonly<Record<string, AssetEntry>> = Object.fromEntries(
  ASSETS.map((asset) => [asset.id, asset]),
);
