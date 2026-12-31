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
import { AXIS, KINGDOM, onAxis, SQUARES, VILLAGES } from '../../world/kingdom/plan';
import type { SheetId } from './sheets';
import type { Travel } from '../../game/travel';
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
  | 'bridge'
  | 'market'
  | 'academy'
  | 'stadium'
  | 'gate'
  | 'lookout'
  | 'mill'
  | 'horse'
  | 'harbour'
  | 'smiths'
  | 'quarry'
  | 'vines'
  | 'camp'
  | 'houses'
  | 'square'
  | 'ranks';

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
  /** #253: the map takes the hero here. */
  travel?: Travel;
}

/** Where the sea meets the land due south of x. */
function shore(x: number): number {
  let z = coastZ(x) - 90;
  while (inland(x, z) > 0 && z < WORLD_HALF) z += 0.5;
  return z;
}

const [sx0, sx1, sz0, sz1] = landBox('springs');

/** The first page's places. */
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
  id: RegionId | 'sea' | 'kingdom' | 'kings-road';
  name: string;
  line: string;
  x: number;
  z: number;
  rank: number;
  /** Written between these zooms (px per metre). */
  from: number;
  to: number;
  travel?: Travel;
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

/* The kingdom of knights ---------------------------------------------------- */

/** How each village shows and what one hears of it; names are the plan's working names. */
const TRADES: Record<(typeof VILLAGES)[number]['id'], [icon: PlaceIcon, line: string]> = {
  mill: ['mill', 'Two rows of houses down to the brook, and corn as far as the road.'],
  horses: ['horse', 'Long stables round an open green. Every knight’s horse was a foal here.'],
  harbour: ['harbour', 'A quay on the Warm Sea and three piers. The capital eats what lands here.'],
  smiths: ['smiths', 'Three chimneys that never go cold. The kingdom’s steel comes from here.'],
  quarry: ['quarry', 'The white stone of the walls was cut from this hillside.'],
  vines: ['vines', 'Terraces that fan along the slope and look at the evening.'],
  front: ['camp', 'The last palisade before the west, and those who keep it.'],
};
const square = (id: (typeof SQUARES)[number]['id']): { x: number; z: number } => {
  const [x, z] = SQUARES.find((s) => s.id === id)!.at;
  return { x, z };
};
const along = (f: number, s = 0): { x: number; z: number } => {
  const [x, z] = onAxis(f, s);
  return { x, z };
};
const { capital: CAP } = KINGDOM;

/** #265: on the great street a few steps inside the city gate, looking up at the castle. */
const INTO_CAPITAL: Travel = { ...along(CAP.r - 26), facing: Math.atan2(-AXIS.x, -AXIS.z), after: 'capital' };

/** The kingdom's page. The castle's mark stands at the foot of what is drawn there. */
export const KINGDOM_PLACES: readonly Place[] = [
  { id: 'castle', icon: 'castle', x: CAP.x, z: CAP.z + 59, rank: 100, from: 0, named: 0.4, name: 'Royal Castle', line: 'The seat of the crown, on its hill above every roof.' },
  { id: 'market', icon: 'market', ...square('market'), rank: 96, from: 0, named: 0.6, name: 'Great Market', line: 'Two rings of stalls round two fountains, on the way from the gate to the castle.' },
  { id: 'academy', icon: 'academy', ...square('school'), rank: 95, from: 0, named: 0.6, name: 'Knights’ Academy', line: 'Here a pupil becomes a knight. The oaths are carved on a wall in the park.' },
  { id: 'stadium', icon: 'stadium', ...square('lists'), rank: 94, from: 0, named: 0.6, name: 'Stadium', line: 'The year’s tournaments, and the Knights’ Festival.' },
  { id: 'gate', icon: 'gate', ...along(CAP.r + 16), rank: 93, from: 0, named: 0.6, name: 'City Gate', line: 'Two stone knights as tall as towers stand before it.', travel: INTO_CAPITAL },
  { id: 'lookout', icon: 'lookout', ...along(KINGDOM.lookout.at), rank: 84, from: 0, named: 0.55, name: 'The Lookout', line: 'Where the King’s Road tops its hill and the whole city opens.' },
  ...VILLAGES.map((v, i): Place => ({ id: `village-${v.id}`, icon: TRADES[v.id][0], x: v.x, z: v.z, rank: 90 - i, from: 0, named: 0.3, name: v.name, line: TRADES[v.id][1] })),
  { id: 'ranks', icon: 'ranks', ...square('ranks'), rank: 62, from: 1.15, named: 1.15, name: 'Five Ranks', line: 'A column for each rank of knighthood, the highest nearest the castle.' },
  { id: 'crafts', icon: 'square', ...square('crafts'), rank: 60, from: 0.85, named: 0.95, name: 'Guilds’ Square', line: 'Smiths, weavers and carpenters work round this fountain.' },
  { id: 'fair', icon: 'square', ...square('fair'), rank: 59, from: 0.85, named: 0.95, name: 'Festival Square', line: 'One great knight of stone, and room to dance round him.' },
  { id: 'nobles', icon: 'houses', ...square('nobles'), rank: 58, from: 1.15, named: 1.3, name: 'Noble Houses', line: 'Gardens and blossom trees inside the inner wall.' },
];

export const KINGDOM_AREAS: readonly AreaName[] = [
  { id: 'kingdom', name: 'Caldrath', line: 'White walls, and an oath on every one.', x: CAP.x, z: CAP.z - CAP.r - 44, rank: 90, from: 0, to: 1.1, travel: INTO_CAPITAL },
  { id: 'kings-road', name: 'King’s Road', line: 'One straight road to the castle.', ...along(850, 42), rank: 60, from: 0.55, to: 3 },
  { id: 'sea', name: 'The Warm Sea', line: 'Clear shallows, islands, and the last of the old sun on the water.', x: -1330, z: 1110, rank: 45, from: 0, to: 1.6 },
];

/** A sign at the edge of a page that leads to the other one. */
export interface PageSign {
  id: string;
  to: SheetId;
  name: string;
  x: number;
  z: number;
  /** Which way it points from there: -1 west, 1 east. */
  way: -1 | 1;
}

export interface PageMarks {
  places: readonly Place[];
  areas: readonly AreaName[];
  sign: PageSign;
}

export const MARKS: Readonly<Record<SheetId, PageMarks>> = {
  world: { places: PLACES, areas: AREAS, sign: { id: 'sign:kingdom', to: 'kingdom', name: 'Caldrath', x: -985, z: KINGDOM.view.z, way: -1 } },
  kingdom: { places: KINGDOM_PLACES, areas: KINGDOM_AREAS, sign: { id: 'sign:world', to: 'world', name: 'Highbell', x: -800, z: KINGDOM.view.z, way: 1 } },
};
