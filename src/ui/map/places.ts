/**
 * What the world map names (#137). Every position is read from the code that
 * stands the place in the world, so the map follows when a place moves.
 */
import { TOWN, TOWN_START } from '../../world/town';
import { WORLD_HALF, coastZ, inland, landBox } from '../../world/atlas';
import { PLACE_SITES, COVE } from '../../world/anime/Places';
import { LIGHTHOUSE, PIER, SKY_TEMPLE } from '../../world/anime/sites';
import { COURT } from '../../world/court';
import { BELL } from '../../world/highbell';
import plan from '../../world/plan.json';
import { REGIONS, SITES, type RegionId } from '../../world/regions';
import { CROWN_POS, SHRINE_POS, TREE_POS, WATERFALL_POS } from '../../world/Terrain';
import type { ShrineId } from '../../game/types';

export type PlaceIcon =
  | 'shrine'
  | 'arch'
  | 'court'
  | 'castle'
  | 'village'
  | 'lighthouse'
  | 'pier'
  | 'temple'
  | 'spring'
  | 'cove'
  | 'tree'
  | 'waterfall'
  | 'torii'
  | 'ring'
  | 'bridge';

export interface Place {
  id: string;
  name: string;
  /** One line about it, shown on a click. */
  line: string;
  x: number;
  z: number;
  icon: PlaceIcon;
  /** The higher wins when two would cover each other. */
  rank: number;
  /** Shown from this zoom on (px per metre). */
  from: number;
  /** Its name is written from this zoom on; `Infinity`: the region's name says it. */
  named: number;
  shrine?: ShrineId;
  /** #253: the map takes the hero here: where they stand and which way they look (atan2(x, z)). */
  travel?: { x: number; z: number; facing: number };
}

/** Where the sea meets the land due south of x. */
function shore(x: number): number {
  let z = coastZ(x) - 90;
  while (inland(x, z) > 0 && z < WORLD_HALF) z += 0.5;
  return z;
}

const [sx0, sx1, sz0, sz1] = landBox('springs');

export const PLACES: readonly Place[] = [
  { id: 'verdant', shrine: 'verdant', icon: 'shrine', ...SHRINE_POS.verdant, rank: 100, from: 0.45, named: 1.5, name: 'Stone of Moss', line: 'South-west among the blossom trees.' },
  { id: 'tide', shrine: 'tide', icon: 'shrine', ...SHRINE_POS.tide, rank: 99, from: 0.45, named: 1.5, name: 'Stone of Tide', line: 'East, beneath the falling water.' },
  { id: 'sun', shrine: 'sun', icon: 'shrine', ...SHRINE_POS.sun, rank: 98, from: 0.45, named: 1.5, name: 'Stone of Embers', line: 'North-west, upon the broken ridge.' },
  { id: 'arch', icon: 'arch', ...CROWN_POS, rank: 90, from: 0.75, named: 1.1, name: 'Crownless Arch', line: 'Walk beneath it once the three Halo Stones burn.' },
  { id: 'court', icon: 'court', x: COURT.x, z: COURT.z, rank: 92, from: 0, named: 0.2, name: 'Hollow Court', line: 'Every champion sent to the Arch is still here.' },
  { id: 'lastlight', icon: 'village', x: TOWN.x, z: TOWN.z, rank: 95, from: 0, named: 0.5, name: 'Lastlight', line: 'The town round the great circle, where the road begins.', travel: { ...TOWN_START, facing: Math.PI } },
  { id: 'emberwick', icon: 'village', ...SITES.emberwick, rank: 85, from: 0, named: 0.8, name: 'Emberwick Village', line: 'A village that kept its hearths lit: inn, chapel, watchtower and mill.', travel: { x: SITES.emberwick.x - 10, z: SITES.emberwick.z, facing: Math.PI / 2 } },
  { id: 'highbell', icon: 'castle', x: BELL.gate.x, z: BELL.gate.z, rank: 88, from: 0, named: 0.3, name: 'Highbell', line: 'The white castle across the arm of the sea. The big road ends on its bridge.', travel: { x: BELL.court.x + 22, z: BELL.court.z, facing: -Math.PI / 2 } },
  { id: 'belltree', icon: 'tree', x: BELL.hill.x, z: BELL.hill.z, rank: 54, from: 0.45, named: 0.7, name: 'The Bell Tree', line: 'A hill with one great tree: the sea on one side, the castle on the other.' },
  { id: 'lighthouse', icon: 'lighthouse', ...LIGHTHOUSE, rank: 76, from: 0, named: 0.21, name: 'Lighthouse', line: 'Its lamp still turns over the Warm Sea.' },
  { id: 'temple', icon: 'temple', ...SKY_TEMPLE, rank: 74, from: 0, named: 0.2, name: 'Sky Temple', line: 'Where the mountain road ends, above the sea of clouds.' },
  { id: 'pier', icon: 'pier', x: PIER.x, z: PIER.z + PIER.length * 0.6, rank: 66, from: 0, named: 0.42, name: 'The Pier', line: 'Old boards running out over clear water.' },
  { id: 'cove', icon: 'cove', x: COVE.x, z: shore(COVE.x) + 15, rank: 64, from: 0.34, named: 0.5, name: 'Fallen Halo Cove', line: 'A ring of the old sun lies half drowned in the shallows.' },
  { id: 'springs', icon: 'spring', x: (sx0 + sx1) / 2, z: (sz0 + sz1) / 2, rank: 60, from: 0, named: Infinity, name: 'Hot Springs', line: 'Warm mist and bamboo in a quiet fold of the hills.' },
  { id: 'lakeshrine', icon: 'torii', x: PLACE_SITES.shrine.x, z: PLACE_SITES.shrine.z, rank: 58, from: 0.45, named: 0.62, name: 'Lake Shrine', line: 'A shrine on the water, reached by the causeway through the great gate.' },
  { id: 'ring', icon: 'ring', x: PLACE_SITES.ring.x, z: PLACE_SITES.ring.z, rank: 56, from: 0.34, named: 0.55, name: 'Hollow Ring', line: 'A great ring of stone over the black water of the Frost Mere.' },
  { id: 'bridge', icon: 'bridge', x: PLACE_SITES.redBridge.x, z: PLACE_SITES.redBridge.z, rank: 52, from: 0.5, named: 0.7, name: 'Red Bridge', line: 'Hung with lanterns across the Glowbrook.' },
  { id: 'tree', icon: 'tree', ...TREE_POS, rank: 50, from: 1.2, named: 1.7, name: 'Great Golden Tree', line: 'The old tree of the valley, lit from within.' },
  { id: 'waterfall', icon: 'waterfall', ...WATERFALL_POS, rank: 48, from: 1.2, named: 1.7, name: 'Tidefall', line: 'The east pool, and the brook that runs south from it.' },
];

export interface AreaName {
  id: RegionId | 'sea';
  name: string;
  line: string;
  x: number;
  z: number;
  rank: number;
  /** Written between these zooms (px per metre). */
  from: number;
  to: number;
}

const landLabel = (id: string): [number, number] => plan.lands.find((l) => l.id === id)!.label as [number, number];

function area(id: RegionId, x: number, z: number, rank: number, from = 0, to = 2.4): AreaName {
  return { id, name: REGIONS[id].title.replace(/^The /, ''), line: REGIONS[id].sub, x, z, rank, from, to };
}

export const AREAS: readonly AreaName[] = [
  area('halo-fields', 0, 175, 80, 0, 1.5),
  area('long-green', ...landLabel('green'), 72),
  area('glasswater', ...landLabel('glasswater'), 70),
  area('cloudsea-peaks', ...landLabel('peaks'), 69),
  area('pale-steppe', ...landLabel('steppe'), 68),
  area('whisperwood', ...landLabel('whisper'), 67),
  area('emberwick', ...landLabel('ember'), 66),
  area('beach', -250, 800, 65),
  area('flower-hills', ...landLabel('flowers'), 64),
  area('hot-springs', (sx0 + sx1) / 2, (sz0 + sz1) / 2 + 58, 63),
  area('mountains', 80, -1130, 50, 0, 1.2),
  area('sundered-spires', 0, -150, 40, 0.55, 2.4),
  { id: 'sea', name: 'The Warm Sea', line: 'Clear shallows, islands, and the last of the old sun on the water.', x: 130, z: 1085, rank: 45, from: 0, to: 1.6 },
];
