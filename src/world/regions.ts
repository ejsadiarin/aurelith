/**
 * The lands around the Halo Fields (#20): one table of regions, their sites
 * and colours, and `regionAt` for the HUD, the minimap and the scatter rules.
 * docs/WORLD_MAP.md draws the plan.
 *
 * The valley (inside the rampart ring, ±110 m) keeps its own named areas;
 * beyond it the map of `atlas.ts` says whose land it is: the nearest place,
 * along borders that wander, the sand along the sea, the mountains at the rim.
 */
import { inAmberfall } from './amberfall';
import { COURT, courtDistance } from './court';
import { inland, MOVED, nearestLand, rimAt, sandAt, type LandId } from './atlas';
import { KINGDOM, kingdomAir } from './kingdom/plan';

export type RegionId =
  | 'halo-fields'
  | 'long-green'
  | 'sundered-spires'
  | 'whisperwood'
  | 'glasswater'
  | 'pale-steppe'
  | 'emberwick'
  | 'beach'
  | 'flower-hills'
  | 'hot-springs'
  | 'cloudsea-peaks'
  | 'mountains'
  | 'amberfall';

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
  'long-green': { id: 'long-green', name: 'The Long Green', title: 'The Long Green', sub: 'Grass to the edge of the sky', minimap: '#54803c' },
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
  beach: { id: 'beach', name: 'The Beach', title: 'The Long Beach', sub: 'White sand and a warm sea', minimap: '#d9c28c' },
  'flower-hills': { id: 'flower-hills', name: 'The Bell Coast', title: 'The Bell Coast', sub: 'White stone over a blue bay', minimap: '#54803c' },
  'hot-springs': { id: 'hot-springs', name: 'Hot Springs', title: 'The Hot Springs', sub: 'Warm water among the bamboo', minimap: '#4f7f58' },
  'cloudsea-peaks': { id: 'cloudsea-peaks', name: 'Cloudsea Peaks', title: 'The Cloudsea Peaks', sub: 'Where the road climbs out of the clouds', minimap: '#7d6a58' },
  mountains: { id: 'mountains', name: 'The Crownwall', title: 'The Crownwall', sub: 'The mountains at the edge of the light', minimap: '#4b4652' },
  amberfall: { id: 'amberfall', name: 'Amberfall', title: 'Amberfall', sub: 'The one place in the wood the sun still finds', minimap: '#6f7a34' },
};

/** Rampart ring half-extent (Terrain.RING_HALF), repeated to keep this module pure. */
const RING = 110;
const REGION_OF: Record<LandId, RegionId> = {
  halo: 'halo-fields',
  green: 'long-green',
  glasswater: 'glasswater',
  peaks: 'cloudsea-peaks',
  steppe: 'pale-steppe',
  whisper: 'whisperwood',
  ember: 'emberwick',
  coast: 'beach',
  springs: 'hot-springs',
  flowers: 'flower-hills',
};

/** Region sites: the centre of each region's set-piece and road end. */
export const SITES = {
  glasswater: { x: -30 + MOVED.glasswater.x, z: -186 + MOVED.glasswater.z },
  steppeStones: { x: 186 + MOVED.steppe.x, z: -24 + MOVED.steppe.z },
  emberwick: { x: 132 + MOVED.ember.x, z: 166 + MOVED.ember.z },
  whisperwood: { x: -182 + MOVED.whisper.x, z: 62 + MOVED.whisper.z },
} as const;

/** Whose land a point is, sand and sea included (ignores the ring and the mountains). */
export function sectorAt(x: number, z: number): RegionId {
  if (inAmberfall(x, z)) return 'amberfall';
  if (inland(x, z) < sandAt(x)) return 'beach';
  return REGION_OF[nearestLand(x, z)];
}

/** 0 at the ring, 1 well into the outer lands (Chebyshev distance like the ring). */
export function outerness(x: number, z: number): number {
  const e = Math.max(Math.abs(x), Math.abs(z)) / RING;
  const t = (e - 1.08) / 0.3;
  return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
}

/** #152: a place of its own within the Halo Fields' borders. */
const HOLLOW_COURT: Region = { ...REGIONS['halo-fields'], name: 'Hollow Court', title: 'The Hollow Court', sub: 'Every champion sent to the Arch is still here', minimap: '#3a2f2e' };

/** The kingdom of knights (#167) has names of its own (placeholders of #265); ground, plants and sounds go on as the land under it has them. */
const CALDRATH = { name: 'Caldrath', title: 'Caldrath', sub: 'White walls, and an oath on every one', minimap: '#a89a7c' };
const KINGS_LANDS = { name: "King's Lands", title: "The King's Lands", sub: 'One straight road to the castle' };
const named = new Map<object, Map<RegionId, Region>>([[CALDRATH, new Map()], [KINGS_LANDS, new Map()]]);
function inKingdom(land: Region, x: number, z: number): Region {
  if (kingdomAir(x, z) < 0.5 || z > 1100) return land;
  const city = Math.hypot(x - KINGDOM.capital.x, z - KINGDOM.capital.z) < KINGDOM.capital.r;
  if (!city && land.id === 'mountains') return land;
  const own = city ? CALDRATH : KINGS_LANDS;
  const known = named.get(own)!;
  let region = known.get(land.id);
  if (!region) known.set(land.id, (region = { ...land, ...own }));
  return region;
}

/** The region at a point; height above 24 m inside the valley reads as the Spires. */
export function regionAt(x: number, z: number, y = 0): Region {
  const r = Math.max(Math.abs(x), Math.abs(z));
  if (r < RING * 0.84) return y > 24 ? REGIONS['sundered-spires'] : REGIONS['halo-fields'];
  if (courtDistance(x, z) < COURT.clear) return HOLLOW_COURT;
  if (r < RING * 1.14) return REGIONS['sundered-spires'];
  return inKingdom(REGIONS[rimAt(x, z) > 0.3 ? 'mountains' : sectorAt(x, z)], x, z);
}
