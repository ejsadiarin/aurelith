/**
 * The lands around the Halo Fields (#20): one table of regions, their sites
 * and colours, and `regionAt` for the HUD, the minimap and the scatter rules.
 * docs/WORLD_MAP.md draws the plan.
 *
 * The valley (inside the rampart ring, ±110 m) keeps its own named areas;
 * the outer lands between the ring and the mountain wall (±262 m walk
 * bounds) are split into four sectors by bearing from the valley centre,
 * with a noisy border so they blend rather than meet on a ruler line.
 */
import { noise2 } from './noise';

export type RegionId =
  | 'halo-fields'
  | 'sundered-spires'
  | 'whisperwood'
  | 'glasswater'
  | 'pale-steppe'
  | 'emberwick'
  | 'mountains';

export interface Region {
  id: RegionId;
  /** Short name for the minimap label. */
  name: string;
  /** HUD and banner title. */
  title: string;
  /** Banner line under the title. */
  sub: string;
  /** Minimap wash (CSS colour). */
  minimap: string;
}

export const REGIONS: Record<RegionId, Region> = {
  'halo-fields': { id: 'halo-fields', name: 'Halo Fields', title: 'The Halo Fields', sub: 'The valley in the last light', minimap: '#2d5640' },
  'sundered-spires': {
    id: 'sundered-spires',
    name: 'Sundered Spires',
    title: 'The Sundered Spires',
    sub: 'Stone teeth of the broken crown',
    minimap: '#5b4a3c',
  },
  whisperwood: { id: 'whisperwood', name: 'Whisperwood', title: 'Whisperwood', sub: 'The old trees remember the sun', minimap: '#1f4a33' },
  glasswater: { id: 'glasswater', name: 'Glasswater', title: 'Glasswater Lake', sub: 'Where the aqueduct drank the sky', minimap: '#2b5f6c' },
  'pale-steppe': { id: 'pale-steppe', name: 'Pale Steppe', title: 'The Pale Steppe', sub: 'Snow, crystal and northern lights', minimap: '#7b7448' },
  emberwick: { id: 'emberwick', name: 'Emberwick', title: 'Emberwick', sub: 'A village that kept its hearths lit', minimap: '#7a5338' },
  mountains: { id: 'mountains', name: 'The Crownwall', title: 'The Crownwall', sub: 'The mountains at the edge of the light', minimap: '#4b4652' },
};

/** Rampart ring half-extent (Terrain.RING_HALF), repeated to keep this module pure. */
const RING = 110;
/** Where the mountain wall starts (the walk bounds, ±262 m). */
const WALL = 262;

/**
 * Sector borders by bearing atan2(z, x) in degrees (north is −z).
 * Pale Steppe east, Emberwick south-east to south, Whisperwood south-west to
 * west, Glasswater north-west to north-east.
 */
const SECTORS: Array<{ id: RegionId; from: number; to: number }> = [
  { id: 'pale-steppe', from: -38, to: 32 },
  { id: 'emberwick', from: 32, to: 102 },
  { id: 'whisperwood', from: 102, to: 222 },
  { id: 'glasswater', from: 222, to: 322 },
];

/** Region sites: the centre of each region's set-piece and road end. */
export const SITES = {
  glasswater: { x: -30, z: -186 },
  steppeStones: { x: 186, z: -24 },
  emberwick: { x: 132, z: 166 },
  whisperwood: { x: -182, z: 62 },
} as const;

/** The bearing (degrees, 0–360) with a slow wobble so borders meander. */
function bearing(x: number, z: number): number {
  let deg = (Math.atan2(z, x) * 180) / Math.PI;
  deg += (noise2(x * 0.012 + 3.1, z * 0.012 - 7.7) - 0.5) * 18;
  return ((deg % 360) + 360) % 360;
}

/** The outer sector a point belongs to (ignores the ring and the wall). */
export function sectorAt(x: number, z: number): RegionId {
  const b = bearing(x, z);
  for (const s of SECTORS) {
    const from = (s.from + 360) % 360;
    const to = (s.to + 360) % 360;
    if (from < to ? b >= from && b < to : b >= from || b < to) return s.id;
  }
  return 'pale-steppe';
}

/** 0 at the ring, 1 well into the outer lands (Chebyshev distance like the ring). */
export function outerness(x: number, z: number): number {
  const e = Math.max(Math.abs(x), Math.abs(z)) / RING;
  const t = (e - 1.08) / 0.3;
  return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
}

/** The region at a point; height above 24 m inside the valley reads as the Spires. */
export function regionAt(x: number, z: number, y = 0): Region {
  const r = Math.max(Math.abs(x), Math.abs(z));
  if (r > WALL - 4) return REGIONS.mountains;
  if (r < RING * 0.84) return y > 24 ? REGIONS['sundered-spires'] : REGIONS['halo-fields'];
  if (r < RING * 1.14) return REGIONS['sundered-spires'];
  return REGIONS[sectorAt(x, z)];
}
