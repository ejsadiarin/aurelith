/**
 * Proof reels: scripted scenes played in the real production build, captioned, for the owner to
 * judge look and feel without playing. Fixed 60 Hz steps, filmed at 30 fps, so speed is true.
 *
 *   npm run showcase -- skills interactions animation attack [--only fire,steam] [--query rig=vrm] [--tag vrm]
 *
 * Writes .shots/showcase/<reel><-tag>.mp4 and <reel><-tag>.jpg (a sheet: three moments per scene).
 */
import { KEY } from './lib/keys';
import { keyLabel } from '../src/core/bindings';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';
import { BASIC_ANIMS } from '../src/combat/abilityAnims';
import { FAMILY, type WeaponFamily } from '../src/game/builds';
import { holding } from './lib/wield';

interface Scene {
  id: string;
  caption: string;
  /** Runs once, off camera, on a cleared arena: hero at (0, 30) facing −z. */
  setup?: string;
  /** Things done while filming, keyed by seconds. */
  beats: Array<[number, string]>;
  seconds: number;
  /** Camera [eye, look]; left out = the game's own camera. */
  cam?: [[number, number, number], [number, number, number]];
  classId?: string;
  /** A camera that goes with the hero: [from this second, offset from the hero]. */
  follow?: Array<[number, [number, number, number]]>;
  /** Run once, on the first filmed frame where the condition holds: timing a guard to a blow. */
  when?: Array<[string, string]>;
  /** A page still (the DOM included) instead of the game canvas, held for `seconds`. */
  still?: boolean;
  /** Half speed: one game frame per picture. */
  slow?: boolean;
}

const side: Scene['cam'] = [[11, 5, 31], [0, 1.3, 23]];
const wide: Scene['cam'] = [[15, 7, 34], [0, 1.5, 21]];
/** From behind and above: a gap ahead is seen as a gap. */
const over: Scene['cam'] = [[5, 7.5, 37], [0, 0.6, 20.5]];
const close: Scene['cam'] = [[4.2, 2.1, 27.2], [0, 1.1, 30]];
const cast = (id: string, z = 20, charge = 0.3, x = 0): string => `${holding(id)}; __a.cast('${id}', { target: { x: ${x}, z: ${z} }, charge: ${charge} })`;
const dummies = (...at: Array<[number, number]>): string => at.map(([x, z]) => `__a.training.spawn('sentinel', ${x}, ${z})`).join(';');
const key = (code: string, down: boolean): string => `window.dispatchEvent(new KeyboardEvent('key${down ? 'down' : 'up'}', { code: '${code}', key: '${code.replace('Key', '').toLowerCase()}', bubbles: true }))`;

/** #160: a pair of weapons, before the scene starts. */
const pair = (first: string, second: string, ...at: Array<[number, number]>): string => `__a.builds.wield('${first}'); __a.builds.second('${second}'); ${dummies(...at)}`;
const lent = (id: string, z: number, charge = 0): string => `__a.cast('${id}', { target: { x: 0, z: ${z} }, charge: ${charge} })`;

const REELS: Record<string, Scene[]> = {
  freehand: [
    { id: 'body', caption: 'Lodestone, then Recoil · the katana stays in the hand', setup: `${pair('katana', 'runehands', [-1.5, 22], [1.5, 22])}; __a.arts.face(Math.PI)`, beats: [[0.6, lent('lodestone', 22)], [3.4, "__a.cast('recoil', { target: { x: 0, z: 22 } })"]], seconds: 5.2, cam: [[2.5, 1.75, 27.4], [0.1, 1.05, 29.7]] },
    { id: 'slow', caption: 'Half speed · the hand lets go of the hilt, casts, and takes hold again', setup: `${pair('katana', 'runehands')}; __a.arts.face(Math.PI)`, beats: [[0.4, lent('lodestone', 22)], [3.4, "__a.cast('recoil', { target: { x: 0, z: 22 } })"]], slow: true, seconds: 6, cam: [[0.9, 1.6, 27.3], [0.05, 1.05, 29.8]] },
    { id: 'fight', caption: 'In a fight · cut, Lodestone, cut, Recoil, cut', setup: pair('katana', 'runehands', [-2.4, 25.5], [2.4, 25.5], [0, 27.6]), beats: [[0.4, "__a.cast('bolt')"], [0.95, "__a.cast('bolt')"], [1.55, lent('lodestone', 26)], [2.5, "__a.cast('bolt')"], [3.05, "__a.cast('bolt')"], [3.8, "__a.cast('recoil', { target: { x: 0, z: 22 } })"], [4.9, "__a.cast('bolt')"]], seconds: 6.2, cam: [[6, 2.7, 32.4], [0, 1.1, 27.8]] },
    { id: 'game', caption: 'From the game camera', setup: pair('katana', 'runehands', [-2.4, 24], [2.4, 24], [0, 26]), beats: [[0.4, lent('lodestone', 24.5)], [2.7, "__a.cast('recoil', { target: { x: 0, z: 22 } })"], [3.9, "__a.cast('bolt')"]], seconds: 5 },
  ],
  second: [
    { id: 'rest', caption: 'Two weapons, both worn: katana and greataxe', setup: `${pair('katana', 'greataxe', [0, 12])}; __a.stance.force('rest', true)`, beats: [], seconds: 3, cam: [[1.9, 2.1, 33.2], [0, 1.1, 30]] },
    { id: 'hands', caption: 'Katana + runehands · Lodestone pulls them in, Flashcut goes through, Recoil throws them off', setup: pair('katana', 'runehands', [-2.5, 21], [2.5, 21], [0, 18]), beats: [[0.4, lent('lodestone', 21)], [2.5, lent('flashcut', 16)], [4.4, "__a.cast('recoil', { target: { x: 0, z: 22 } })"], [5.8, "__a.cast('bolt')"], [6.3, "__a.cast('bolt')"]], seconds: 7.6, cam: [[11, 4.4, 33], [0, 1.2, 23.5]] },
    { id: 'axe', caption: 'Katana + greataxe · light cuts, then the axe comes off the back', setup: pair('katana', 'greataxe', [0, 25.5], [1.6, 24]), beats: [[0.3, "__a.cast('bolt')"], [0.8, "__a.cast('bolt')"], [1.3, "__a.cast('bolt')"], [1.9, lent('faultline', 20)], [4.4, "__a.cast('bolt')"], [4.9, "__a.cast('bolt')"]], seconds: 6.2, cam: [[6.5, 2.8, 31], [0, 1.2, 27]] },
    { id: 'staff', caption: 'Staff + spear · the spear drags them near, the staff burns the place', setup: pair('staff', 'spear', [0, 21], [1.5, 19.5]), beats: [[0.4, lent('undertow', 20)], [3, lent('starfall', 25, 0.4)], [5.4, lent('icicle', 22)]], seconds: 7.4, cam: [[8, 3.6, 33], [0, 1.4, 25]] },
  ],
  skills: [
    { id: 'starfall', caption: 'Starfall · fire that burns and leaves scorched ground', setup: dummies([0, 20]), beats: [[0.3, cast('starfall', 20, 0.9)]], seconds: 4, cam: wide },
    { id: 'nova', caption: 'Frost Nova · real ice spikes', setup: dummies([0, 26], [3, 27]), beats: [[0.3, cast('nova', 26)]], seconds: 3.6, cam: wide },
    { id: 'lance', caption: 'Solar Lance', setup: dummies([0, 16]), beats: [[0.3, cast('beam', 14)]], seconds: 2.8, cam: side },
    { id: 'thunder', caption: 'Thunderclap', setup: dummies([0, 20]), beats: [[0.3, cast('thunder', 20, 1)]], seconds: 3, cam: wide },
    { id: 'rasengan', caption: 'Rasengan', setup: dummies([0, 19]), beats: [[0.3, cast('rasengan', 19, 1)]], seconds: 3, cam: wide },
    { id: 'purple', caption: 'Hollow Purple · the ground breaks under the orb as it passes', setup: dummies([0, 14]), beats: [[0.3, cast('purple', 12)]], seconds: 3.6, cam: wide },
    { id: 'moonfang', caption: 'Moonfang Crescent', setup: dummies([0, 18]), beats: [[0.3, cast('moonfang', 12, 0.6)]], seconds: 2.6, cam: side },
    { id: 'tidal', caption: 'Tidal Breathing · three water forms', setup: dummies([0, 26], [2.5, 25]), beats: [[0.3, `${holding('breath')}; __a.castTidal(3)`], [2.2, '__a.castTidal(6)'], [4.1, '__a.castTidal(9)']], seconds: 6.2, cam: side },
    { id: 'dawnbringer', caption: 'Dawnbringer Sphere', setup: dummies([0, 14]), beats: [[0.3, cast('dawnbringer', 12, 1)]], seconds: 6.5, cam: [[22, 11, 38], [0, 4, 16]] },
  ],
  interactions: [
    { id: 'steam', caption: 'Fire + water = steam · the cloud hides you', setup: dummies([0, 22]), beats: [[0.3, cast('starfall', 22, 0.4)], [2.6, `${holding('breath')}; __a.teleport(0, 27.5); __a.castTidal(0)`]], seconds: 5.6, cam: side },
    { id: 'wind', caption: 'Wind on steam · Moonfang slits the cloud and carries it off', setup: `${dummies([0, 22])}; __a.elements.paint('solar', 0, 22, 3); __a.step(20); __a.elements.paint('tide', 0, 22, 3.4)`, beats: [[1.2, cast('moonfang', 10)]], seconds: 3.4, cam: over },
    { id: 'wind-orb', caption: 'Wind on steam · Rasengan bores in and throws it out in a whirl', setup: `${dummies([0, 21])}; __a.elements.paint('solar', 0, 22, 3); __a.step(20); __a.elements.paint('tide', 0, 22, 3.4)`, beats: [[1.2, cast('rasengan', 21, 0.2)]], seconds: 3.4, cam: over },
    { id: 'wind-through', caption: 'Wind on steam · an orb flying through leaves a tunnel', setup: `${dummies([0, 12])}; __a.elements.paint('solar', 0, 23, 3); __a.step(20); __a.elements.paint('tide', 0, 23, 3.4)`, beats: [[1.2, cast('rasengan', 12, 0.4)]], seconds: 3.2, cam: [[5.5, 3.2, 35], [0, 1.6, 22]] },
    { id: 'wildfire', caption: 'Fire + wind = the fire spreads to the next target', setup: `const d = __a.training.spawn('sentinel', 0, 22); __a.training.spawn('sentinel', 4.6, 22); __a.elements.paint('solar', 0, 22, 2.5); __a.elements.status(d[0], 'burning')`, beats: [[0.8, cast('rasengan', 22, 0.2)]], seconds: 3.6, cam: side },
    { id: 'freeze', caption: 'Water + frost = frozen solid · a heavy blow shatters it', setup: `const d = __a.training.spawn('sentinel', 0, 23); __a.elements.paint('tide', 0, 25, 6); __a.elements.status(d[0], 'soaked')`, beats: [[0.6, cast('nova', 26)], [2.9, `${holding('cleave')}; __a.cast('cleave', { path: [{ x: -4, z: 23 }, { x: 4, z: 23 }] })`]], seconds: 4.8, cam: [[8, 4.5, 15], [0, 1.2, 24]] },
    { id: 'conduct', caption: 'Water + lightning = it arcs between everyone standing wet', setup: `${dummies([0, 21], [3.4, 20], [-3.4, 20])}; __a.elements.paint('tide', 0, 20.5, 5.5)`, beats: [[0.8, cast('thunder', 21)]], seconds: 3.2, cam: side },
    { id: 'melt', caption: 'Fire melts ice back to water', setup: `__a.elements.paint('tide', 0, 22, 3.5); __a.elements.paint('frost', 0, 22, 3.5)`, beats: [[0.8, cast('starfall', 22, 0.4)]], seconds: 4, cam: side },
    { id: 'discharge', caption: 'A blow on a charged target · one arc leaps to the next', setup: `const d = __a.training.spawn('sentinel', 0, 26.5); __a.training.spawn('sentinel', 3.4, 25); __a.elements.status(d[0], 'charged')`, beats: [[0.7, `${holding('cleave')}; __a.cast('cleave', { path: [{ x: -2, z: 26.5 }, { x: 1.2, z: 26.5 }] })`]], seconds: 2.6, cam: [[8, 3.6, 32], [1.4, 1.2, 26]] },
    { id: 'smother', caption: 'Bastion raised in a fire · the earth buries it', setup: `__a.elements.paint('solar', 0, 23, 3.2)`, beats: [[0.8, cast('bastion', 23)]], seconds: 3.6, cam: side },
    { id: 'void', caption: 'Void swallows fire and steam alike', setup: `__a.elements.paint('solar', 0, 23, 3); __a.elements.paint('solar', 0, 15, 3); __a.step(20); __a.elements.paint('tide', 0, 15, 3.4)`, beats: [[1, cast('purple', 2)]], seconds: 3.8, cam: wide },
    { id: 'wall', caption: 'Bastion · a raised wall stops an archer’s bolts', setup: `globalThis.__archer = __a.spawnEnemy('archer', 0, 17)`, beats: [[0.3, '__a.elements.cover(0, 25, 0, -1)'], [1, "__a.hollow.force(globalThis.__archer, 'windup')"], [3, "__a.hollow.force(globalThis.__archer, 'windup')"]], seconds: 5, cam: side },
    { id: 'wallbreak', caption: 'Strong skills smash the wall apart', setup: `__a.elements.cover(0, 23, 0, -1); __a.step(40)`, beats: [[0.6, cast('rasengan', 18, 1)], [2.4, cast('purple', 10)]], seconds: 5, cam: side },
    { id: 'clash', caption: 'Your bolt meets the archer’s in mid-air and both burst', setup: `__a.builds.armoury('weapon:staff'); globalThis.__archer = __a.spawnEnemy('archer', 0, 19); __a.step(10)`, beats: [[0.2, 0.57], [2.4, 0.6], [4.6, 0.63]].flatMap(([t, lead]): Array<[number, string]> => [[t, "__a.hollow.force(globalThis.__archer, 'windup')"], [t + lead, "__a.cast('bolt')"]]), seconds: 6.4, cam: [[8.4, 2.8, 27.6], [0, 1.3, 25.4]] },
  ],
  aim: [],
  animation: [
    { id: 'run', caption: 'Run, turn, sprint, stop', beats: [[0.3, key('KeyW', true)], [1.7, `${key('KeyW', false)}; ${key('KeyD', true)}`], [2.8, `${key('KeyD', false)}; ${key('KeyS', true)}`], [4, `${key('KeyS', false)}; ${key('KeyA', true)}`], [5.1, key('KeyA', false)]], seconds: 6.2 },
    { id: 'jump', caption: 'Jump, double jump, land', beats: [[0.3, key('KeyW', true)], [0.9, key('Space', true)], [1.05, key('Space', false)], [1.4, key('Space', true)], [1.5, key('Space', false)], [2.9, key('KeyW', false)]], seconds: 3.8 },
  ],
};

// #96: aim with the real preview (key arms it, left button casts it), from the ground and from 12 m up.
const slot = (spell: string): string => `${holding(spell)}; __a.loadout.set(0, '${spell}')`;
const point = (x: number, z: number): string => `globalThis.__at = __a.aim.cursor(${x}, ${z})`;
const mouse = (type: 'down' | 'up'): string => `document.querySelector('canvas').dispatchEvent(new PointerEvent('pointer${type}', { button: 0, pointerId: 1, clientX: globalThis.__at.clientX, clientY: globalThis.__at.clientY, bubbles: true }))`;
/** Arm at `t`, sweep the cursor to the target, hold the button for `hold` seconds, loose. */
const aimed = (t: number, spell: string, x: number, z: number, hold = 0): Array<[number, string]> => [
  [t, `${slot(spell)}; ${point(x + 4, z + 3)}; ${key('KeyQ', true)}; ${key('KeyQ', false)}`],
  [t + 0.35, point(x + 2, z + 1)],
  [t + 0.6, point(x, z)],
  [t + 1.0, mouse('down')],
  [t + 1.05 + hold, mouse('up')],
];
/** #176: the free hand with every weapon; charges by the real key and mouse button. */
const pressed = (t: number, spell: string, z: number, hold: number): Array<[number, string]> => [
  [t, `__a.loadout.set(0, '${spell}'); ${point(0, z)}; ${key('KeyQ', true)}; ${key('KeyQ', false)}`],
  [t + 0.25, mouse('down')],
  [t + 0.3 + hold, mouse('up')],
];
const FREE_CAM: Scene['cam'] = [[3.6, 2, 26.6], [0, 1.15, 29.2]];
const FOES: Array<[number, number]> = [[0, 24], [2, 22.6], [-2, 22.6]];
REELS.gestures = [
  { id: 'katana', caption: 'Katana · Updraft, Wildfire, Water Prison', setup: pair('katana', 'runehands', ...FOES), beats: [[0.3, lent('updraft', 24)], [1.7, lent('wildfire', 23)], [3.2, lent('waterprison', 24)]], seconds: 4.8, cam: FREE_CAM },
  { id: 'longsword', caption: 'Longsword · Boulder, Halo Lattice, then a cut', setup: pair('longsword', 'runehands', ...FOES), beats: [[0.3, lent('boulder', 23)], [2, lent('lattice', 25)], [3.2, "__a.cast('bolt')"]], seconds: 4.2, cam: FREE_CAM },
  { id: 'twins', caption: 'Twin longswords · the left blade turns over in the grip', setup: pair('twinblades', 'runehands', ...FOES), beats: [[0.3, lent('chainbolt', 24)], [1.6, lent('riptide', 22)], [3.2, lent('updraft', 24)]], seconds: 4.6, cam: FREE_CAM },
  { id: 'twins-slow', caption: 'Half speed · the turn of the blade', setup: pair('twinblades', 'runehands'), beats: [[0.3, lent('riptide', 22)]], slow: true, seconds: 3.4, cam: [[1.4, 1.7, 27.2], [0.1, 1.05, 29.7]] },
  { id: 'axe', caption: 'Greataxe · it rests on the shoulder while the hand casts', setup: pair('greataxe', 'runehands', ...FOES), beats: [[0.3, lent('glacier', 24)], [1.8, lent('lodestone', 23)], [3.2, "__a.cast('recoil', { target: { x: 0, z: 22 } })"]], seconds: 4.6, cam: FREE_CAM },
  { id: 'spear', caption: 'Spear · Storm Cloud, Halo Lattice', setup: pair('spear', 'runehands', ...FOES), beats: [[0.3, lent('stormcloud', 23)], [1.9, lent('lattice', 24)]], seconds: 3.6, cam: FREE_CAM },
  { id: 'bow', caption: 'Bow · the left hand holds it, so the right one casts', setup: pair('bow', 'runehands', ...FOES), beats: [[0.3, lent('chainbolt', 24)], [1.6, lent('waterprison', 24)], [2.9, "__a.cast('bolt')"]], seconds: 4.2, cam: [[-3.4, 2, 26.6], [0, 1.15, 29.2]] },
  { id: 'charge', caption: 'Charged with the mouse held · the hand gathers as long as you hold', setup: pair('katana', 'runehands', [0, 20]), beats: [...pressed(0.3, 'rasengan', 20, 1.1), ...pressed(2.9, 'gravity', 19, 1.2)], seconds: 6, cam: [[4.4, 2.2, 27], [0, 1.3, 28.8]] },
  { id: 'run', caption: 'On the run · the legs keep running, the hand casts', setup: pair('katana', 'runehands', [6, 20], [9, 20]), beats: [[0.2, key('KeyD', true)], [0.8, "__a.cast('zoltraak', { target: { x: 7, z: 20 }, charge: 0 })"], [1.4, "__a.cast('chainbolt', { target: { x: 7, z: 20 } })"], [2.4, key('KeyD', false)]], seconds: 3, follow: [[0, [2.2, 1.6, -3]]] },
  { id: 'wand', caption: 'Wand · Elsewhere: two fingers, and gone', setup: pair('wand', 'runehands', [0, 24]), beats: [[0.4, lent('elsewhere', 24)], [1.7, lent('lodestone', 27)]], seconds: 3.4, cam: [[5, 2.4, 28.6], [0, 1.1, 26]] },
];
/** On the side the staff floats. */
const FLOAT_CAM: Scene['cam'] = [[-3.4, 2, 26.4], [-0.2, 1.3, 29.3]];
REELS.floating = [
  { id: 'idle', caption: 'Katana + staff · it hovers round your shoulders while you fight', setup: `${pair('katana', 'staff', [0, 27.8])}; __a.stance.force('rest', true)`, beats: [[0.6, "__a.cast('bolt')"], [1.2, "__a.cast('bolt')"], [5, "__a.cast('bolt')"]], seconds: 8, cam: [[1.6, 2.2, 33.4], [0, 1.3, 29.6]] },
  { id: 'sides', caption: 'Fire on the left · wind on the right, and once round you', setup: pair('katana', 'staff', [0, 22]), beats: [[0.5, lent('starfall', 21)], [2.3, lent('cyclone', 21)], [4.6, lent('wildfire', 22)]], seconds: 6.6, cam: [[1.2, 2.5, 34], [0, 1.3, 28.5]] },
  { id: 'more', caption: 'Ice on the right · water circles you · lightning from above', setup: pair('longsword', 'staff', [0, 22]), beats: [[0.5, lent('icespears', 21)], [2.8, lent('riptide', 21)], [5.2, lent('thunder', 22)]], seconds: 7, cam: [[1.2, 2.5, 34], [0, 1.3, 28.5]] },
  { id: 'wand', caption: 'Twin longswords + wand · Zoltraak, from one side and then the other', setup: pair('twinblades', 'wand', [0, 20]), beats: [[0.4, lent('zoltraak', 20)], [1.5, lent('zoltraak', 20)], [2.6, lent('zoltraak', 20)]], seconds: 4.2, cam: [[1, 2.2, 33], [0, 1.4, 28.5]] },
  { id: 'spear', caption: 'Staff + spear · it leaves the hand, hovers, and comes back', setup: pair('staff', 'spear', [0, 26.8]), beats: [[0.6, lent('icicle', 26)], [3, lent('undertow', 25)]], seconds: 5.4, cam: [[1.8, 2.2, 33.4], [0, 1.3, 29.2]] },
];
/** #176: one blade after the other, close and at half speed. */
const BLADE_CAM: Scene['cam'] = [[-3.2, 1.9, 27.2], [0, 1.1, 29.6]];
const blades = (id: string, first: string, second: string, art: string, z: number, caption: string, more: Array<[number, string]> = [], slow = true): Scene => ({ id, caption, setup: pair(first, second, [0, 26.6]), beats: [[0.3, lent(art, z)], ...more], slow, seconds: slow ? 4.6 : 5, cam: BLADE_CAM });
REELS.bowstaff = [
  { id: 'bow', caption: 'Bow + staff', setup: pair('bow', 'staff', [0, 22]), beats: [[0.4, "__a.cast('bolt')"], [1.6, lent('starfall', 21)], [3.2, lent('zoltraak', 21)]], seconds: 4.6, cam: [[-2.6, 2, 26.8], [0, 1.3, 29.4]] },
  { id: 'axe', caption: 'Greataxe + staff', setup: pair('greataxe', 'staff', [0, 22]), beats: [[0.4, lent('icespears', 21)], [2.4, lent('cyclone', 21)]], seconds: 4.4, cam: [[2, 2.2, 33.4], [0, 1.3, 29.2]] },
];
REELS.changes = [
  blades('axe', 'katana', 'greataxe', 'faultline', 22, 'Katana to greataxe · half speed'),
  blades('sword', 'greataxe', 'longsword', 'sunder', 26.6, 'Greataxe to longsword · half speed'),
  blades('twins', 'katana', 'twinblades', 'windshear', 24, 'Katana to twin longswords · half speed'),
  blades('spear', 'longsword', 'spear', 'icicle', 26, 'Longsword to spear · half speed'),
  blades('draw', 'spear', 'katana', 'galedraw', 25, 'Spear to katana · half speed'),
  { ...blades('flow', 'katana', 'greataxe', 'sunrend', 26.6, 'Full speed · cut, cut, the axe, cut', [], false), beats: [[0.3, "__a.cast('bolt')"], [0.8, "__a.cast('bolt')"], [1.5, lent('sunrend', 26.6)], [3.3, "__a.cast('bolt')"], [3.8, "__a.cast('bolt')"]] },
];
const takeWing = `${key('KeyO', true)}; ${key('KeyO', false)}; ${key('Space', true)}; await __a.step(75); ${key('Space', false)}; await __a.step(40)`;
const ground: Shot = [[9, 6.5, 41], [0, 0.5, 19]];
const high: Shot = [[13, 19, 47], [0, 4, 19]];
for (const [where, cam, before] of [['ground', ground, ''], ['air', high, takeWing]] as const) {
  const from = where === 'air' ? 'From 12 m up' : 'On the ground';
  const scene = (id: string, caption: string, beats: Array<[number, string]>, seconds: number, targets: Array<[number, number]> = [[0, 16]]): Scene => ({
    id: `${id}-${where}`,
    caption: `${from} · ${caption}`,
    setup: `${dummies(...targets)}; ${before}`,
    beats,
    seconds,
    cam,
  });
  REELS.aim.push(
    scene('tap', 'Zoltraak tap: the line is the shot', aimed(0.3, 'zoltraak', 0, 16), 2.6),
    scene('charge', 'Zoltraak held: the reach grows to 82 m', aimed(0.3, 'zoltraak', 0, 16, 1.5), 4.2),
    scene('curve', 'quick taps curve, and the preview curves first', [...aimed(0.3, 'zoltraak', 0, 16), [1.75, `${key('KeyQ', true)}; ${key('KeyQ', false)}`], [2.1, mouse('down')], [2.15, mouse('up')], [2.35, `${key('KeyQ', true)}; ${key('KeyQ', false)}`], [2.75, mouse('down')], [2.8, mouse('up')]], 3.8),
    scene('purple', 'Hollow Purple', aimed(0.3, 'purple', 0, 14), 3.4, [[0, 14]]),
    scene('rasengan', 'Rasengan', aimed(0.3, 'rasengan', 2, 18, 0.8), 3.2, [[2, 18]]),
    scene('cannon', 'Solar Cannon, steered in yaw and pitch', [...aimed(0.3, 'cannon', -3, 18, 1.2), [3, point(3, 15)], [3.8, point(1, 8)]], 5.4, [[-3, 18], [3, 15]]),
    scene('starfall', 'Starfall under the cursor', aimed(0.3, 'starfall', 0, 17), 3.2, [[0, 17]]),
  );
}

// #80: one character, no reload between scenes: only what it carries changes.
const wear = (...keys: string[]): string => keys.map((k) => `__a.builds.armoury('${k}')`).join('; ');
const bolts = [0.4, 0.95, 1.5, 2.05].map((t): [number, string] => [t, "__a.cast('bolt')"]);

// #69, #103: V is the basic attack. Cooldowns on: the weapon keeps its own speed. A drawn cursor shows where the mouse is.
const own = `__a.training.toggle('noCooldowns', false); __a.verbs.unlock()`;
const v = `${key('KeyV', true)}; ${key('KeyV', false)}`;
/** Put the (drawn) mouse on a world point `y` m over the ground. */
const hover = (x: number, z: number, y = 1.1): string => `{ const at = __a.aim.project(${x}, __a.terrain.heightAt(${x}, ${z}) + ${y}, ${z}); if (at) { __a.aim.cursor(${x}, ${z}); globalThis.__cursor = { ...at, note: '', left: 0 }; document.querySelector('canvas').dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: at.clientX, clientY: at.clientY, bubbles: true })); } }`;
/** A click there: 0 left, 1 middle; `times` 2 is a double click. */
const clickOn = (button: number, note: string, times = 1): string => `{ const c = globalThis.__cursor; const canvas = document.querySelector('canvas'); for (let i = 0; i < ${times}; i++) for (const type of ['pointerdown', 'pointerup']) canvas.dispatchEvent(new PointerEvent(type, { button: ${button}, pointerId: 1, clientX: c.clientX, clientY: c.clientY, bubbles: true })); c.note = '${note}'; c.left = 24; }`;
const click = (t: number, x: number, z: number, button: number, note: string, times = 1): Array<[number, string]> => [
  [t, hover(x, z)],
  [t + 0.35, clickOn(button, note, times)],
];
const HIGH_BEHIND: [[number, number, number], [number, number, number]] = [[0, 8, 40], [0, 0.6, 24]];
REELS.attack = [
  { id: 'facing', caption: 'V strikes the way the hero faces · the mouse is behind, and nothing turns', setup: `${own}; ${wear('weapon:longsword')}; ${dummies([0, 27.4], [0, 33])}`, beats: [[0.2, hover(0, 33)], [0.9, v], [1.6, v], [2.3, v]], seconds: 3.4, cam: [[8, 4, 33], [0, 0.9, 30]] },
  { id: 'turn', caption: 'Turn with A or D and V follows the body, not the mouse', setup: `${own}; ${wear('weapon:katana')}; ${dummies([-3.4, 30])}`, beats: [[0.2, hover(5, 27)], [0.5, v], [1.2, key('KeyA', true)], [1.45, key('KeyA', false)], [2.2, v], [2.8, v], [3.4, v]], seconds: 4.4, cam: [[0, 6, 38], [-1, 0.8, 29]] },
  { id: 'spam', caption: 'Spam V · the weapon sets the pace', setup: `${own}; ${wear('weapon:katana')}; ${dummies([0, 27.6])}`, beats: Array.from({ length: 16 }, (_, i): [number, string] => [0.4 + i * 0.16, v]), seconds: 3.8, cam: [[5, 2.6, 31], [0, 1, 28.6]] },
  { id: 'hold', caption: 'Hold V with no lock · one blow, then only your reach', setup: `${own}; ${wear('weapon:longsword')}; ${dummies([0, 22])}`, beats: [[0.5, key('KeyV', true)], [3, key('KeyV', false)]], seconds: 3.8, cam: [[0, 10, 39], [0, 0, 27]] },
  { id: 'hold-staff', caption: 'Hold V, staff · a far longer reach, and green when something is inside it', setup: `${own}; ${wear('weapon:staff')}; ${dummies([0, 21])}`, beats: [[0.5, key('KeyV', true)], [3, key('KeyV', false)]], seconds: 3.6, cam: [[0, 22, 50], [0, 0, 26]] },
  { id: 'middle', caption: 'Middle click locks · hold V chases · another switches · ground lets go', setup: `${own}; ${wear('weapon:longsword')}; ${dummies([-4, 20], [4, 20])}`, beats: [...click(0.3, -4, 20, 1, 'middle click'), [1.5, key('KeyV', true)], ...click(4, 4, 20, 1, 'middle click'), [3.8, key('KeyV', false)], [4.9, v], ...click(6.6, -7, 26, 1, 'middle click')], seconds: 7.8, cam: HIGH_BEHIND },
  { id: 'double', caption: 'One click only marks · double click locks, runs in and keeps attacking', setup: `${own}; ${wear('weapon:longsword')}; ${dummies([3, 18])}`, beats: [...click(0.3, 3, 18, 0, 'click'), ...click(1.9, 3, 18, 0, 'double click', 2), [5.6, key('KeyS', true)], [6.2, key('KeyS', false)]], seconds: 6.8, cam: HIGH_BEHIND },
];

// #86: one scene per weapon family's basic attack, pressed at its own rhythm.
const hands = (family: string): string => (family === 'runehands' ? `__a.builds.unequip('weapon')` : wear(`weapon:${family}`));
type Shot = NonNullable<Scene['cam']>;
const NEAR: Shot = [[2.5, 1.6, 27.7], [0.25, 0.95, 29.5]];
/** The whole rotation twice, pressed as fast as the weapon allows, then a beat to settle. */
const attacks = (family: WeaponFamily, caption: string, distance: number, cam: Shot = NEAR, more = ''): Scene => {
  const presses = BASIC_ANIMS[family].length * 2;
  // The harness presses with cooldowns off: keep the weapon's own rhythm.
  const every = FAMILY[family].basicCooldown + 0.02;
  return {
    id: `attack-${family}`,
    caption,
    setup: `${hands(family)}; ${dummies([0, 30 - distance])}; ${more}`,
    beats: Array.from({ length: presses }, (_, i): [number, string] => [0.4 + i * every, "__a.cast('bolt')"]),
    seconds: 0.4 + presses * every + 0.8,
    cam,
  };
};
// #87: the evade, both ways and again; blades show their four variants.
const evades = (family: string, caption: string, presses: number): Scene => ({
  id: `evade-${family}`,
  caption,
  setup: hands(family),
  beats: Array.from({ length: presses }, (_, i): [number, string] => [0.4 + i * 1.1, `__a.verbs.dodge(${i % 2 ? -1 : 1}, 0)`]),
  seconds: 0.4 + presses * 1.1 + 0.3,
  cam: [[-0.6, 2.4, 24.2], [-0.6, 0.9, 30]],
});
/** #99: from ahead and to her right, both hips and shoulders in view. */
const TURNING: Shot = [[2.05, 1.5, 28], [0.1, 0.88, 29.7]];
/** The same presses from the game's own camera. */
const played = (scene: Scene): Scene => ({ ...scene, id: `${scene.id}-game`, caption: `${scene.caption} · game camera`, cam: undefined });
const longswordTurns = attacks('longsword', 'Longsword · hips, shoulders, blade: the whole body turns with every cut', 2.4, TURNING);
const katanaTurns = attacks('katana', 'Katana · the body winds up and lets go: three one-handed, then both hands', 2.6, TURNING);
REELS.animation.push(
  longswordTurns,
  played(longswordTurns),
  katanaTurns,
  played(katanaTurns),
  attacks('twinblades', 'Twin longswords · right diagonal, left diagonal, X', 2.6),
  attacks('greataxe', 'Greataxe · both hands: overhead, wide swing, rising', 2.9, [[3.3, 1.7, 27.6], [0.1, 0.95, 29.2]]),
  attacks('spear', 'Spear · shorter reach: still the one behind, no further', 2.9, [[5.2, 1.9, 28.6], [0, 0.95, 27.4]], dummies([0, 24.6])),
  attacks('staff', 'Staff · held at 45°, the crystal towards the enemy', 5.5, [[3.4, 1.7, 28.2], [0, 1, 28.6]]),
  attacks('wand', 'Wand · point, flick, circle', 5, [[1.9, 1.5, 28], [0.2, 1.05, 29.4]]),
  attacks('runehands', 'Bare hands · left arm, right arm, two fingers', 4.5, [[1.6, 1.5, 28.3], [0.15, 1.1, 29.5]]),
  attacks('bow', 'Bow · one draw, one loose', 5),
  evades('staff', 'Evade · magic flickers', 3),
  evades('longsword', 'Evade · blades: smoke dash, roll, guard dash, vault', 4),
  evades('bow', 'Evade · the bow rolls', 2),
);
REELS.equipment = [
  { id: 'staff', caption: 'Staff + solar raiment · fire spells', setup: `${wear('weapon:staff', 'robe:light:solar')}; ${dummies([0, 21])}`, beats: [[0.4, "__a.cast('bolt')"], [1.3, cast('starfall', 21, 0.6)]], seconds: 4, cam: side },
  { id: 'longsword', caption: 'Same character, longsword + shield · blade swings', setup: `${wear('weapon:longsword', 'offhand:shield', 'robe:heavy:none')}; ${dummies([0, 28])}`, beats: bolts, seconds: 3.4, cam: [[6, 2.6, 24], [0, 1.2, 29]] },
  { id: 'katana', caption: 'Katana · Moonfang needs a blade', setup: `${wear('weapon:katana', 'robe:medium:none')}; ${dummies([0, 20])}`, beats: [[0.5, cast('moonfang', 12, 0.6)]], seconds: 2.8, cam: side },
  { id: 'tidal', caption: 'Katana · Tidal Breathing', setup: `${wear('weapon:katana')}; ${dummies([0, 26])}`, beats: [[0.4, `${holding('breath')}; __a.castTidal(3)`], [2.2, '__a.castTidal(6)']], seconds: 4.2, cam: side },
  { id: 'greataxe', caption: 'Greataxe · slow and heavy', setup: `${wear('weapon:greataxe', 'robe:heavy:none')}; ${dummies([0, 28])}`, beats: [[0.4, "__a.cast('bolt')"], [1.4, "__a.cast('bolt')"], [2.4, "__a.cast('bolt')"]], seconds: 3.6, cam: [[6, 2.6, 24], [0, 1.2, 29]] },
  { id: 'runehands', caption: 'Bare hands · Runehands cast without a weapon', setup: `${wear('robe:light:frost')}; __a.builds.unequip('weapon'); ${dummies([0, 26])}`, beats: [[0.4, "__a.cast('bolt')"], [1.3, cast('nova', 26)]], seconds: 3.8, cam: side },
  { id: 'bow', caption: 'Bow · a second weapon, one clean shot', setup: `${wear('weapon:bow', 'robe:light:none')}; ${dummies([0, 22])}`, beats: bolts, seconds: 3.2, cam: side },
];

// #95: at rest, walking, drawn into an attack, put away, drawn again without one.
const BEHIND: [number, number, number] = [-1.05, 1.35, 1.5];
const FRONT: [number, number, number] = [-1.75, 1.35, -1.2];
const stances = (family: string, caption: string): Scene => ({
  id: `stance-${family}`,
  caption,
  setup: `__a.builds.unequip('offhand'); ${hands(family)}; ${family === 'longsword' ? wear('offhand:shield') : ''}; __a.stance.force(null); await __a.step(420, { render: false }); __a.teleport(0, 30); __a.arts.face(Math.PI); ${dummies([0, 27.4])}`,
  beats: [
    [1.6, key('KeyA', true)],
    [2.5, `${key('KeyA', false)}; ${key('KeyD', true)}`],
    [3.4, key('KeyD', false)],
    [4.2, "__a.arts.face(Math.PI); __a.cast('bolt')"],
    [5.1, "__a.cast('bolt')"],
    [7, "__a.stance.force('rest')"],
    [9, "__a.stance.force('ready')"],
    [10.2, "__a.stance.force(null)"],
  ],
  seconds: 10.3,
  follow: [[0, BEHIND], [4, FRONT], [8, BEHIND]],
});
REELS.stance = [
  stances('katana', 'Katana · scabbard at the left hip'),
  stances('longsword', 'Longsword · hip scabbard, shield on the back'),
  stances('twinblades', 'Twin longswords · crossed on the back'),
  stances('greataxe', 'Greataxe · on the back, head up'),
  stances('spear', 'Spear · a walking staff'),
  stances('staff', 'Staff · a walking staff'),
  stances('wand', 'Wand · at the belt'),
  stances('runehands', 'Bare hands · the bands go dim'),
  stances('bow', 'Bow · on the back'),
];

// #100: blades and the elements: steel takes up what it is drawn through.
const blade = (family: string, more: string): string => `${wear(`weapon:${family}`, ...(family === 'longsword' ? ['offhand:shield'] : []))}; ${more}`;
REELS['steel-edges'] = [
  { id: 'steel-fire', caption: 'Flashcut through fire · the blade carries it into the target', setup: blade('katana', `${dummies([0, 21])}; __a.elements.paint('solar', 0, 26.4, 1.9)`), beats: [[0.8, "__a.cast('flashcut', { target: { x: 0, z: 18 } })"]], seconds: 3.2, cam: [[7, 2.8, 29], [0, 0.9, 24]] },
  { id: 'steel-water', caption: 'Flashcut through water soaks it · then lightning finds everyone wet', setup: blade('katana', `${dummies([0, 21], [2.4, 20.4])}; __a.elements.paint('tide', 0, 25, 4.5)`), beats: [[0.8, "__a.cast('flashcut', { target: { x: 0, z: 17 } })"], [2.4, `${wear('weapon:staff')}; __a.cast('thunder', { target: { x: 0, z: 21 }, charge: 0.4 })`]], seconds: 4.6, cam: [[9, 4, 29], [0.6, 0.9, 22]] },
  { id: 'steel-ice', caption: 'Falling Petal from ice · the cut chills', setup: blade('katana', `${dummies([0, 25])}; __a.elements.paint('tide', 0, 29, 3); __a.elements.paint('frost', 0, 29, 3)`), beats: [[0.8, "__a.cast('petal', { target: { x: 0, z: 25 } })"]], seconds: 3.4, cam: [[6.4, 2.5, 26.4], [0, 1.3, 26]] },
  { id: 'steel-arrow', caption: 'Reed Storm · arrows don’t get through', setup: blade('katana', `globalThis.__archer = __a.spawnEnemy('archer', 0, 20); __a.step(10)`), beats: [[0.3, "__a.hollow.force(globalThis.__archer, 'windup')"], [0.95, "__a.cast('reed', { target: { x: 0, z: 20 }, charge: 1 })"]], seconds: 3.4, cam: [[4.8, 2.1, 32], [0, 1.1, 26.6]] },
  { id: 'steel-wall', caption: 'Oath’s Answer and Shield Rush break a stone wall', setup: blade('longsword', `__a.elements.cover(0, 27.2, 0, 1); await __a.step(50)`), beats: [[0.5, "__a.cast('oath', { target: { x: 0, z: 20 } })"], [2.3, "__a.cast('shieldrush', { target: { x: 1.6, z: 20 } })"]], seconds: 4.4, cam: [[6.5, 3, 32.4], [0, 1, 27.4]] },
  { id: 'steel-sunder', caption: 'Sunder · buries fire, throws up water', setup: blade('longsword', `__a.elements.paint('solar', 0, 25.4, 2); __a.elements.paint('tide', 0, 21.4, 2)`), beats: [[0.9, "__a.cast('sunder', { target: { x: 0, z: 18 } })"]], seconds: 3.6, cam: [[7.6, 3.6, 30], [0, 0.6, 23.6]] },
];

// #101: the earth wall as earth.
REELS.earth = [
  { id: 'wall-rise', caption: 'Bastion · the ground itself is pushed up', setup: `${wear('weapon:staff')}`, beats: [[0.5, cast('bastion', 23)]], seconds: 3, cam: [[7, 3.4, 33], [0, 0.9, 23.5]] },
  { id: 'wall-close', caption: 'Bastion · close up, no two parts alike', setup: `__a.elements.cover(0, 24, 0, 1); await __a.step(60)`, beats: [], seconds: 2, cam: [[2.6, 1.9, 29.4], [-0.6, 1.4, 24]] },
  { id: 'wall-hit', caption: 'Shots chip it, a heavy blow breaks it into rock and soil', setup: `${wear('weapon:staff')}; __a.elements.cover(0, 23, 0, 1); await __a.step(60)`, beats: [[0.4, cast('zoltraak', 20)], [1.3, cast('zoltraak', 20)], [2.4, cast('rasengan', 21, 1)]], seconds: 4.4, cam: [[8, 3.8, 31], [0, 1, 23]] },
];

// #102: the world is cut in the shape of what cuts it.
REELS.cuts = [
  { id: 'cut-scratch', caption: 'Moonfang, a tap · cuts timber, only scratches rock', setup: `__a.teleport(0, -4); __a.arts.face(Math.PI)`, beats: [[0.5, cast('moonfang', -40, 0.1)]], seconds: 3, cam: [[12, 7, -6], [0, 4, -28]] },
  { id: 'cut-fang', caption: 'Moonfang, fully charged · an upright cut through the rock', setup: `__a.teleport(0, -4); __a.arts.face(Math.PI)`, beats: [[0.5, cast('moonfang', -40, 1)]], seconds: 3.4, cam: [[17, 12, 4], [0, 8, -30]] },
  { id: 'cut-trees', caption: 'Moonfang · trees are split upright', setup: `__a.training.prefab('trees')`, beats: [[0.5, cast('moonfang', 0, 0.3)]], seconds: 3.4, cam: [[13, 5, 30], [0, 2, 20]] },
  { id: 'cut-zoltraak', caption: 'Zoltraak, charged · a beam leaves a round hole', setup: `__a.teleport(0, -8); __a.arts.face(Math.PI)`, beats: [[0.5, cast('zoltraak', -40, 1)]], seconds: 3, cam: [[8, 4.5, -11], [0, 2, -30]] },
  { id: 'cut-nova', caption: 'Frost Nova · freezes the ground, digs nothing', setup: dummies([0, 26]), beats: [[0.5, cast('nova', 26)]], seconds: 3.4, cam: [[8, 5, 36], [0, 0.6, 28.5]] },
];

// #100: Hollow Purple eats its way, on the ground and from the air.
REELS.purple = [
  { id: 'purple-side', caption: 'Hollow Purple · the ground breaks under the orb as it passes', setup: `${dummies([0, 18], [0.6, 8])}`, beats: [[0.4, cast('purple', -4)]], seconds: 4, cam: [[19, 7.5, 24], [0, 0.5, 14]] },
  { id: 'purple-behind', caption: 'Hollow Purple · seen from behind the caster', setup: `${dummies([0, 16])}`, beats: [[0.4, cast('purple', -4)]], seconds: 4, cam: [[3.2, 3.6, 38], [0, 0.6, 14]] },
  { id: 'purple-trees', caption: 'Hollow Purple · trees and a wall of stone in its way', setup: `__a.training.prefab('trees'); __a.elements.cover(0, 22, 0, 1); await __a.step(40)`, beats: [[0.4, cast('purple', -4)]], seconds: 4.4, cam: [[17, 7, 32], [0, 1, 16]] },
];

// #83: the katana's and the longsword's own skills, each alone and against someone who hits back.
const katana = wear('weapon:katana', 'robe:medium:none');
const longsword = wear('weapon:longsword', 'offhand:shield', 'robe:heavy:none');
const skill = (id: string, z: number, charge = 1, x = 0): string => `__a.cast('${id}', { target: { x: ${x}, z: ${z} }, charge: ${charge} })`;
const attackers = "__a.training.toggle('freezeDummies', false)";
const calm = "__a.training.toggle('freezeDummies', true)";
/** Calls `then` once a Striker's blow is `before` seconds away (its windup is 1.1 s, every 3 s). */
const strikerAt = (x: number, z: number): string => `${attackers}; globalThis.__foe = __a.training.spawn('striker', ${x}, ${z})[0]`;
REELS.blades = [
  { id: 'flashcut', caption: 'Flashcut · hand to the hilt, 12 m, the cuts open on arrival', setup: `${calm}; ${katana}; ${dummies([0.3, 26], [-0.4, 22.6], [0.3, 19.6])}`, beats: [[0.5, skill('flashcut', 16)], [2.6, `__a.teleport(0, 30); __a.arts.face(Math.PI)`], [3, skill('flashcut', 16)]], seconds: 5, cam: [[6.8, 2.7, 31.6], [-0.6, 0.9, 24.6]] },
  { id: 'flashcut-miss', caption: 'Flashcut · a miss leaves you open for 0.4 s', setup: `${katana}; ${dummies([3.4, 23])}`, beats: [[0.5, skill('flashcut', 16)]], seconds: 2.4, cam: [[6.5, 2.6, 15.5], [0, 0.9, 20.5]] },
  { id: 'stillwater', caption: 'Stillwater · wait for the blow, answer it with one cut', setup: `${katana}; ${strikerAt(0, 26.2)}`, beats: [[1.9, skill('stillwater', 26)]], seconds: 4, cam: [[4.2, 1.8, 30.6], [0, 1.05, 28.2]] },
  { id: 'stillwater-bolt', caption: 'Stillwater · an archer’s bolt is cut out of the air', setup: `${calm}; ${katana}; globalThis.__archer = __a.spawnEnemy('archer', 0, 22.4); __a.step(10)`, beats: [[0.3, "__a.hollow.force(globalThis.__archer, 'windup')"], [0.95, skill('stillwater', 22)]], seconds: 3, cam: [[4.6, 1.9, 31.2], [0, 1.05, 27]] },
  { id: 'petal', caption: 'Falling Petal · over the target, down behind it, on the marked spot', setup: `${calm}; ${katana}; ${dummies([0, 25])}`, beats: [[0.4, skill('petal', 25)]], seconds: 3.4, cam: [[6.4, 2.5, 26.4], [0, 1.5, 26]] },
  { id: 'reed', caption: 'Reed Storm · hold for a flurry, the last cut pushes', setup: `${katana}; __a.training.spawn('runner', 0, 27); __a.training.spawn('striker', 1.2, 26.4)`, beats: [[0.4, skill('reed', 26)]], seconds: 3.6, cam: [[4.4, 2.1, 31.2], [0.2, 1, 28.2]] },
  { id: 'shieldrush', caption: 'Shield Rush · stops the bolt, then rams the first one into a wall', setup: `${calm}; ${longsword}; __a.training.spawn('striker', 0.3, 25.4); globalThis.__archer = __a.spawnEnemy('archer', 1.5, 22.6); __a.elements.cover(0, 21.2, 0, 1); __a.step(60)`, beats: [[0.3, "__a.hollow.force(globalThis.__archer, 'windup')"], [0.98, skill('shieldrush', 20)]], seconds: 3.4, cam: [[7, 2.6, 28.4], [0, 1, 25.4]] },
  { id: 'shieldrush-guard', caption: 'Shield Rush · breaks a guard and carries the target along', setup: `${calm}; ${longsword}; __a.training.spawn('bulwark', 0, 26.4)`, beats: [[0.4, skill('shieldrush', 20)]], seconds: 2.8, cam: [[6.6, 2.4, 28], [0, 1, 25.4]] },
  { id: 'oath', caption: 'Oath’s Answer · hold the blow, give it back', setup: `${longsword}; ${strikerAt(0, 27)}`, beats: [[1.7, skill('oath', 27)]], seconds: 4.2, cam: [[3.9, 1.8, 30.4], [0, 1.05, 28.6]] },
  { id: 'sunder', caption: 'Sunder · the ground splits in a line', setup: `${calm}; ${longsword}; __a.training.spawn('striker', 0, 26); __a.training.spawn('striker', 0.3, 22.5)`, beats: [[0.4, skill('sunder', 18)]], seconds: 4.4, cam: [[7.2, 3.6, 30.4], [0, 0.8, 24.8]] },
  { id: 'rally', caption: 'Rallying Light · every blow adds a little shield', setup: `${longsword}; ${dummies([0, 27.6])}`, beats: [[0.4, skill('rally', 26)], ...[1.7, 2.2, 2.7, 3.2].map((t): [number, string] => [t, "__a.cast('bolt')"])], seconds: 4.4, cam: [[3.8, 1.9, 26.6], [0, 1.25, 29.4]] },
];

// #101: the Stone set, each alone and with what it meets.
const stoneCast = (id: string, z: number, x = 0): string => `__a.cast('${id}', { target: { x: ${x}, z: ${z} } })`;
const wallAt = (z: number): string => `__a.elements.cover(0, ${z}, 0, 1); await __a.step(50)`;
const strikers = (...at: Array<[number, number]>): string => at.map(([x, z]) => `__a.training.spawn('striker', ${x}, ${z})`).join('; ');
const greataxe = wear('weapon:greataxe', 'robe:heavy:none');
REELS.stone = [
  { id: 'upheaval', caption: 'Upheaval · the ground bulges, then throws them up', setup: `${wear('weapon:staff')}; ${strikers([0, 22])}`, beats: [[0.5, stoneCast('upheaval', 22)]], seconds: 3.4, cam: [[7.5, 3.4, 30], [0, 1.6, 22.4]] },
  { id: 'upheaval-ride', caption: 'Upheaval at your own feet · ride it up, then jump off', setup: wear('weapon:staff'), beats: [[0.5, stoneCast('upheaval', 30)], [2.6, key('KeyW', true)], [2.75, key('Space', true)], [2.95, key('Space', false)], [3.6, key('KeyW', false)]], seconds: 4.4, cam: [[8, 3.4, 35], [0, 2, 28.8]] },
  { id: 'upheaval-wall', caption: 'Upheaval under a wall · the wall goes up with it', setup: `${wear('weapon:staff')}; ${wallAt(23)}`, beats: [[0.6, stoneCast('upheaval', 23)]], seconds: 3, cam: [[8.5, 3.6, 32.5], [0, 1.8, 23]] },
  { id: 'boulder', caption: 'Boulder · torn out of the ground and thrown', setup: `${wear('weapon:staff')}; ${strikers([0, 17])}`, beats: [[0.5, stoneCast('boulder', 17)]], seconds: 3, cam: [[7.5, 3, 32.5], [-0.4, 1.3, 24.5]] },
  { id: 'boulder-fire', caption: 'Boulder over fire · it lands burning', setup: `${wear('weapon:staff')}; ${strikers([0, 17])}; __a.elements.paint('solar', 0, 21.4, 2.2)`, beats: [[0.8, stoneCast('boulder', 17)]], seconds: 3.6, cam: [[9, 3.4, 26.5], [0, 1.2, 20.5]] },
  { id: 'boulder-wall', caption: 'Boulder beside a wall · a block of the wall is thrown instead', setup: `${wear('weapon:staff')}; ${strikers([0, 16])}; ${wallAt(27)}`, beats: [[0.6, stoneCast('boulder', 16)]], seconds: 3.2, cam: [[8.4, 4, 33], [0, 1.3, 24]] },
  { id: 'faultline', caption: 'Faultline · the slam raises a ridge that stays as cover', setup: `${greataxe}; ${strikers([0, 25.5], [0.4, 22])}`, beats: [[0.5, stoneCast('faultline', 18)]], seconds: 3.8, cam: [[8.4, 4, 31], [0, 0.9, 25]] },
  { id: 'faultline-close', caption: 'Faultline · the swing, up close', setup: greataxe, beats: [[0.4, stoneCast('faultline', 18)]], seconds: 2.4, cam: [[4, 1.8, 31.6], [0, 1, 28.6]] },
  { id: 'breaker', caption: 'Stonebreaker · the wall bursts and flies at them', setup: `${longsword}; ${strikers([0, 22], [1.2, 19.5])}; ${wallAt(27.2)}`, beats: [[0.6, stoneCast('stonebreaker', 18)]], seconds: 3.2, cam: [[8.6, 3.4, 31.5], [0, 1.1, 24.5]] },
  { id: 'breaker-fire', caption: 'Stonebreaker through fire · burning shards', setup: `${longsword}; ${strikers([0, 19.4])}; ${wallAt(27.2)}; __a.elements.paint('solar', 0, 23.6, 1.9)`, beats: [[0.8, stoneCast('stonebreaker', 18)]], seconds: 3.4, cam: [[8.6, 3.4, 29.5], [0, 1.1, 23]] },
  { id: 'breaker-ridge', caption: 'Faultline’s ridge is stone for Stonebreaker too', setup: `${greataxe}; ${strikers([0, 18.6])}; ${stoneCast('faultline', 18)}; await __a.step(100); ${longsword}; await __a.step(40)`, beats: [[0.5, stoneCast('stonebreaker', 18)]], seconds: 3, cam: [[8.6, 3.6, 31], [0, 1, 24.5]] },
];

// #83, #101: the spear, twin longswords, greataxe and the elemental blade skills: each alone, close enough to judge the body, then with what it meets.
const spear = wear('weapon:spear', 'robe:medium:none');
const twins = wear('weapon:twinblades', 'robe:light:none');
const famCast = (id: string, z: number, x = 0): string => `__a.cast('${id}', { target: { x: ${x}, z: ${z} } })`;
REELS.families = [
  { id: 'undertow', caption: 'Undertow · a stream finds them and hauls them onto the point', setup: `${calm}; ${spear}; ${strikers([0, 21.4])}`, beats: [[0.5, famCast('undertow', 18)]], seconds: 2.8, cam: [[6.2, 2.4, 30.2], [0, 1, 26.6]] },
  { id: 'undertow-fire', caption: 'Undertow through fire · steam; the burning one is put out', setup: `${calm}; ${spear}; ${strikers([0, 21.4])}; __a.elements.paint('solar', 0, 23.4, 2.4)`, beats: [[0.9, famCast('undertow', 18)]], seconds: 3.4, cam: [[7.4, 3, 30], [0, 1, 25.2]] },
  { id: 'undertow-ice', caption: 'Undertow, then Icicle · what is soaked freezes', setup: `${calm}; ${spear}; ${strikers([0, 22])}`, beats: [[0.4, famCast('undertow', 18)], [1.9, famCast('icicle', 18)]], seconds: 4, cam: [[6.2, 2.4, 29.8], [0, 1, 26.6]] },
  { id: 'icicle', caption: 'Icicle · driven into the ground, the ice runs out and stands', setup: `${calm}; ${spear}; ${strikers([0.2, 25.6])}`, beats: [[0.5, famCast('icicle', 18)]], seconds: 2.8, cam: [[5.2, 2.2, 30.4], [0, 1, 27.4]] },
  { id: 'icicle-cover', caption: 'The spike stops arrows · fire turns it to water', setup: `${calm}; ${spear}; ${famCast('icicle', 18)}; await __a.step(70); globalThis.__archer = __a.spawnEnemy('archer', 0, 17.5); __a.step(10)`, beats: [[0.3, "__a.hollow.force(globalThis.__archer, 'windup')"], [2.4, "__a.elements.paint('solar', 0.4, 25, 1.7)"]], seconds: 4.6, cam: [[7.4, 2.8, 30], [0, 1.1, 24.4]] },
  { id: 'skybolt', caption: 'Skybolt · thrown, it sticks, then lightning finds it', setup: `${calm}; ${spear}; ${strikers([0, 20.6], [1.6, 19.8])}`, beats: [[0.5, famCast('skybolt', 20.6)]], seconds: 3.4, cam: [[7.6, 2.8, 32.4], [0, 1.4, 24.4]] },
  { id: 'skybolt-body', caption: 'Skybolt · the throw and the catch, up close', setup: `${calm}; ${spear}`, beats: [[0.4, famCast('skybolt', 12)]], seconds: 2.8, cam: [[3.7, 1.7, 28.4], [0, 1.1, 29.8]] },
  { id: 'skybolt-wet', caption: 'Skybolt into water · it reaches everyone standing in it', setup: `${calm}; ${spear}; ${strikers([0, 20], [3.2, 19.2], [-3, 19.4])}; __a.elements.paint('tide', 0, 19.6, 5)`, beats: [[0.5, famCast('skybolt', 20)]], seconds: 3.2, cam: [[8.4, 3.8, 30], [0, 1.2, 21.4]] },
  { id: 'heron', caption: 'Heron Vault · over them, and back with the point', setup: `${calm}; ${spear}; ${strikers([0, 25.6])}`, beats: [[0.5, famCast('heron', 25.6)]], seconds: 2.9, cam: [[7, 2.2, 26.8], [0, 1.6, 25.6]] },
  { id: 'heron-wall', caption: 'Heron Vault · a wall is no higher than you are', setup: `${calm}; ${spear}; ${strikers([0, 24.4])}; ${wallAt(26.6)}`, beats: [[0.6, famCast('heron', 24.4)]], seconds: 3, cam: [[10.5, 7.2, 27.5], [0, 1.6, 23.5]] },
  { id: 'windshear', caption: 'Windshear · thrown open, two crossed edges fly on', setup: `${calm}; ${twins}; ${strikers([0, 23], [0.6, 18.4])}`, beats: [[0.5, famCast('windshear', 14)]], seconds: 2.6, cam: [[6, 2.3, 31], [0, 1.1, 26]] },
  { id: 'windshear-fire', caption: 'Windshear through fire · it is fanned, and the blades burn on', setup: `${calm}; ${twins}; ${strikers([0, 18.6])}; __a.elements.paint('solar', 0, 24.4, 1.9)`, beats: [[0.8, famCast('windshear', 14)]], seconds: 3.2, cam: [[8.4, 3.2, 28.6], [0, 1, 22]] },
  { id: 'emberbrand', caption: 'Emberbrand · fire struck down the steel, 8 s', setup: `${calm}; ${twins}; ${strikers([0, 27.2])}`, beats: [[0.5, famCast('emberbrand', 26)], [1.5, "__a.cast('bolt')"], [1.9, "__a.cast('bolt')"], [2.4, "__a.cast('bolt')"]], seconds: 3.6, cam: [[3.6, 1.9, 26.4], [0, 1.1, 29.2]] },
  { id: 'emberbrand-out', caption: 'Water puts it out in a cloud of steam', setup: `${calm}; ${longsword}; __a.elements.paint('tide', 0, 25, 2.6); ${famCast('emberbrand', 26)}; await __a.step(50)`, beats: [[0.5, key('KeyW', true)], [1.7, key('KeyW', false)]], seconds: 3.2, cam: [[6, 2.6, 29], [0, 1, 26.6]] },
  { id: 'thunderstep', caption: 'Thunderstep · a crackle, then gone', setup: `${calm}; ${twins}; ${strikers([0.3, 26], [-0.4, 23.6])}`, beats: [[0.5, famCast('thunderstep', 18)]], seconds: 2.4, cam: [[6.6, 2.4, 30.8], [0, 1, 26]] },
  { id: 'thunderstep-wet', caption: 'Thunderstep from water · it runs 14 m and arcs between the wet', setup: `${calm}; ${katana}; ${strikers([0.3, 24.4], [2.8, 23.6], [-0.3, 19.4])}; __a.elements.paint('tide', 0, 27, 4.6)`, beats: [[0.6, famCast('thunderstep', 18)]], seconds: 2.8, cam: [[9, 3.6, 30.6], [0, 1, 23]] },
  { id: 'thunderstep-wall', caption: 'Raised stone grounds it, and you with it', setup: `${calm}; ${twins}; ${wallAt(24.6)}`, beats: [[0.6, famCast('thunderstep', 18)]], seconds: 2.4, cam: [[5.4, 2.4, 29.8], [0, 1, 26]] },
  { id: 'crescendo', caption: 'Crescendo · tempo built, then spent: the more, the longer', setup: `${calm}; ${twins}; ${dummies([0, 27.4])}`, beats: [...[0.3, 0.65, 1, 1.35, 1.7, 2.05, 2.4, 2.75, 3.1, 3.45].map((t): [number, string] => [t, "__a.cast('bolt')"]), [4, famCast('crescendo', 26)]], seconds: 6.3, cam: [[4.3, 2, 30.8], [0, 1, 28.4]] },
  { id: 'crescendo-miss', caption: 'Crescendo at nobody · the rhythm breaks and you stand open', setup: `${calm}; ${twins}`, beats: [[0.4, famCast('crescendo', 26)]], seconds: 2, cam: [[4, 1.9, 27.4], [0, 1, 29.2]] },
  { id: 'sunfall', caption: 'Sunfall · the landing is marked; over once behind the axe, down in fire', setup: `${calm}; ${greataxe}; ${strikers([0, 23.4], [2, 22.6])}`, beats: [[0.5, famCast('sunfall', 23.4)]], seconds: 3.4, cam: [[7.6, 2.8, 30], [0, 1.5, 26]] },
  { id: 'sunfall-wet', caption: 'Sunfall into water · it goes up in steam', setup: `${calm}; ${greataxe}; ${strikers([0, 23.4])}; __a.elements.paint('tide', 0, 23.4, 4.4)`, beats: [[0.8, famCast('sunfall', 23.4)]], seconds: 3.4, cam: [[8.4, 3.2, 29.6], [0, 1.2, 25]] },
  { id: 'eclipsecut', caption: 'Eclipse Edge · a wide cut of dark that goes on', setup: `${calm}; ${greataxe}; ${strikers([0.4, 26.6], [0, 21.4])}; __a.elements.paint('solar', 0, 23.6, 1.5)`, beats: [[0.5, famCast('eclipsecut', 18)]], seconds: 2.8, cam: [[5.8, 2.4, 31], [0, 1, 26.8]] },
  { id: 'eclipsecut-shot', caption: 'Eclipse Edge · arrows go into it, and it cuts harder', setup: `${calm}; ${greataxe}; globalThis.__archer = __a.spawnEnemy('archer', 0, 19.5); __a.step(10)`, beats: [[0.3, "__a.hollow.force(globalThis.__archer, 'windup')"]], when: [["(__a.elements.state().shots.some((s) => s.team === 'hollow') ? (globalThis.__seen = (globalThis.__seen ?? 0) + 1) : 0) > 0", '0'], ["__a.elements.state().shots.some((s) => s.team === 'hollow') || (globalThis.__archerT = (globalThis.__archerT ?? 0) + 1) > 22", famCast('eclipsecut', 19)]], seconds: 2.8, cam: [[5.4, 2.2, 31.2], [0, 1.1, 27]] },
  { id: 'eclipsecut-katana', caption: 'Eclipse Edge in the katana’s hands · quicker, lighter', setup: `${calm}; ${katana}; ${strikers([0.3, 26.6])}`, beats: [[0.5, famCast('eclipsecut', 18)]], seconds: 2.2, cam: [[4.8, 2, 30.8], [0, 1, 27.8]] },
  { id: 'noon', caption: 'High Noon · heavier with every blow, then it burns out', setup: `${calm}; ${greataxe}; ${dummies([0, 26.6])}`, beats: [[0.4, famCast('noon', 26)], ...[1.8, 3.4, 5, 6.6, 8.2].map((t): [number, string] => [t, "__a.cast('bolt')"])], seconds: 11.8, cam: [[4.8, 2.2, 31], [0, 1.1, 28]] },
  { id: 'winteredge', caption: 'Winter’s Edge · one draw; what is soaked freezes, what is dry is chilled', setup: `${calm}; ${katana}; globalThis.__w = __a.training.spawn('striker', 0.8, 26.4)[0]; ${strikers([-1.4, 26.8])}; __a.elements.status(globalThis.__w, 'soaked')`, beats: [[0.5, famCast('winteredge', 18)]], seconds: 2.8, cam: [[4.6, 2.1, 31], [0, 1, 27.9]] },
  { id: 'winteredge-water', caption: 'Winter’s Edge over water · the pool freezes and stands up; then Flashcut shatters', setup: `${calm}; ${katana}; ${strikers([0, 25.6])}; __a.elements.paint('tide', 0, 26.4, 3.6)`, beats: [[0.8, famCast('winteredge', 18)], [2.3, famCast('flashcut', 18)]], seconds: 4.2, cam: [[7, 2.8, 30.6], [0, 1, 26]] },
  { id: 'windshear-trees', caption: 'Windshear · trees are cut along both edges', setup: `${calm}; ${twins}; __a.training.prefab('trees')`, beats: [[0.5, famCast('windshear', 10)]], seconds: 3.4, cam: [[11, 4, 31], [0, 1.8, 20]] },
];

// #101: Storm, Gale and Solar magic, each alone and with what it meets.
const staffIn = wear('weapon:staff');
const paint = (element: string, x: number, z: number, r: number): string => `__a.elements.paint('${element}', ${x}, ${z}, ${r})`;
const cold = "__a.training.toggle('freezeDummies', true)";
const loose = "__a.training.toggle('freezeDummies', false)";
/** On the grass round the floor, looking along it (+x). */
const meadow = '__a.teleport(-16, 54); __a.arts.face(Math.PI / 2); await __a.step(20)';
const wetRow = `for (let i = 0; i < 6; i++) __a.elements.paint('tide', -7 + i * 3, 21 - (i % 2), 3); await __a.step(20)`;
REELS.storm = [
  { id: 'chain', caption: 'Chain Lightning · leaps from one to the next, four on dry ground', setup: `${cold}; ${staffIn}; ${strikers([-5, 22], [0, 20.5], [4.6, 22.5], [9.4, 20.5], [14.5, 21])}`, beats: [[0.5, stoneCast('chainbolt', 22, -5)]], seconds: 2.4, cam: [[1, 5.4, 38.5], [3, 1.2, 23]] },
  { id: 'chain-wet', caption: 'Chain Lightning on wet ground · further, more, and the whole pool shocks', setup: `${cold}; ${staffIn}; ${strikers([-7, 21], [-2.4, 18.6], [2.4, 21], [7.6, 19.6], [1, 24])}; ${wetRow}`, beats: [[0.6, stoneCast('chainbolt', 21, -7)]], seconds: 3, cam: [[2, 7.4, 38], [0.4, 0.4, 23]] },
  { id: 'chain-wall', caption: 'How it is beaten · raised stone takes the bolt', setup: `${cold}; ${staffIn}; ${strikers([0, 19])}; ${wallAt(24)}`, beats: [[0.5, stoneCast('chainbolt', 19)]], seconds: 2, cam: [[8, 4, 33], [0, 1.3, 25]] },
  { id: 'cloud', caption: 'Storm Cloud · gathers, then strikes whoever moves; the one who stands still is spared', setup: `${loose}; ${staffIn}; __a.training.spawn('runner', -4.6, 18.6); __a.training.spawn('runner', 4.6, 17.6); __a.training.spawn('sentinel', 1.6, 21.8)`, beats: [[0.5, stoneCast('stormcloud', 20)]], seconds: 6.4, cam: [[8.5, 2.6, 34.5], [0, 3.5, 20]] },
  { id: 'cloud-pool', caption: 'Storm Cloud over water · every strike shocks the pool', setup: `${cold}; ${staffIn}; ${strikers([-2.6, 20], [2.8, 18.6])}; ${paint('tide', 0, 19.5, 4.6)}`, beats: [[0.4, stoneCast('stormcloud', 19.5)]], seconds: 4.4, cam: [[8.5, 4.4, 33], [0, 2.4, 19.5]] },
  { id: 'cloud-spout', caption: 'Storm Cloud over a waterspout · it strikes the spout and all it holds', setup: `${cold}; ${staffIn}; ${strikers([1.4, 18.6], [-1.8, 17])}; ${paint('tide', 0, 23.4, 2.6)}`, beats: [[0.3, stoneCast('stormcloud', 17.5)], [1, stoneCast('cyclone', 12)]], seconds: 5, cam: [[10, 3.6, 31], [0, 3.2, 19]] },
];
REELS.gale = [
  { id: 'cyclone', caption: 'Cyclone · a walking column of wind drags them in; over bare earth it is dust', setup: `${cold}; ${staffIn}; ${strikers([2.6, 23], [-2.4, 19.5])}`, beats: [[0.5, stoneCast('cyclone', 12)]], seconds: 5, cam: [[9, 3.2, 32], [0, 2.5, 21.5]] },
  { id: 'cyclone-fire', caption: 'Cyclone + fire = fire storm', setup: `${cold}; ${staffIn}; ${strikers([1.8, 17.4], [-1.6, 15.6])}; ${paint('solar', 0, 23, 2.4)}`, beats: [[0.5, stoneCast('cyclone', 12)]], seconds: 5, cam: [[10.5, 3.4, 30], [0, 2.6, 19]] },
  { id: 'cyclone-water', caption: 'Cyclone + water = waterspout: whoever it takes is soaked', setup: `${cold}; ${staffIn}; ${strikers([1.8, 17.4], [-1.6, 15.6])}; ${paint('tide', 0, 23, 2.8)}`, beats: [[0.5, stoneCast('cyclone', 12)]], seconds: 5, cam: [[10.5, 3.4, 30], [0, 2.6, 19]] },
  { id: 'cyclone-both', caption: 'A fire storm walks into water · steam, and from then on it carries the water', setup: `${cold}; ${staffIn}; ${paint('solar', 0, 24.4, 1.8)}; ${paint('tide', 0, 17, 2.4)}`, beats: [[0.4, stoneCast('cyclone', 12)]], seconds: 4.6, cam: [[10.5, 3.6, 30.5], [0, 2.4, 20]] },
  { id: 'cyclone-steam', caption: 'Cyclone carries steam away', setup: `${staffIn}; ${paint('solar', 0, 20, 3)}; __a.step(20); ${paint('tide', 0, 20, 3.4)}`, beats: [[0.9, stoneCast('cyclone', 12)]], seconds: 5, cam: [[10, 4.4, 32], [0, 2, 20.5]] },
  { id: 'updraft', caption: 'Updraft · air rushes in, throws them up, lets them fall', setup: `${cold}; ${staffIn}; ${strikers([0.6, 22.6], [-1, 21.4])}`, beats: [[0.5, stoneCast('updraft', 22)]], seconds: 3.8, cam: [[8.5, 2.6, 31], [0, 2.8, 22]] },
  { id: 'updraft-ride', caption: 'Updraft at your own feet · rise, jump at the top, look down on them', setup: staffIn, beats: [[0.5, stoneCast('updraft', 30)], [2.6, key('KeyW', true)], [2.75, key('Space', true)], [2.95, key('Space', false)], [4.4, key('KeyW', false)]], seconds: 5, cam: [[11, 5, 38], [0, 4.6, 28]] },
  { id: 'updraft-arrow', caption: 'Updraft · arrows are carried off', setup: `${staffIn}; globalThis.__archer = __a.spawnEnemy('archer', 0, 14.5); __a.step(10)`, beats: [[0.3, stoneCast('updraft', 24)], [1.2, "__a.hollow.force(globalThis.__archer, 'windup')"], [2.8, "__a.hollow.force(globalThis.__archer, 'windup')"]], seconds: 4.6, cam: [[7.5, 2.4, 29.5], [0, 2.6, 23.4]] },
];
REELS.solar = [
  { id: 'wildfire', caption: 'Wildfire · thrown along the ground, on grass it goes on by itself', setup: `${cold}; ${staffIn}; ${meadow}; __a.training.spawn('sentinel', -8, 54)`, beats: [[0.5, stoneCast('wildfire', 54, -8)]], seconds: 6, cam: [[-12, 7, 41], [-6.5, 1, 54]] },
  { id: 'wildfire-cyclone', caption: 'Wildfire + Cyclone · the wind drives it across the field, and takes it along', setup: `${staffIn}; ${meadow}`, beats: [[0.4, stoneCast('wildfire', 54, -10)], [1.8, stoneCast('cyclone', 54, 6)]], seconds: 6.6, cam: [[-6, 8, 39], [-2.5, 1.4, 54]] },
  { id: 'wildfire-orb', caption: 'Wildfire + Rasengan · any gale skill pushes it on', setup: `${staffIn}; ${meadow}`, beats: [[0.4, stoneCast('wildfire', 54, -10)], [1.8, cast('rasengan', 54, 0.3, -6)]], seconds: 5, cam: [[-7, 7.5, 40], [-4, 1, 54]] },
  { id: 'wildfire-water', caption: 'How it is beaten · water stops it', setup: `${staffIn}; ${meadow}; for (let z = 48; z < 61; z += 1.5) __a.elements.paint('tide', -5, z, 1.7); await __a.step(30)`, beats: [[0.4, stoneCast('wildfire', 54, -9.5)]], seconds: 6, cam: [[-10, 7, 41], [-6, 0.8, 54]] },
];

// #101: Tide magic, each skill alone and with what it meets.
const magic = wear('weapon:staff');
const at0 = (id: string, z: number, x = 0, charge = 0): string => `__a.cast('${id}', { target: { x: ${x}, z: ${z} }${charge ? `, charge: ${charge}` : ''} })`;
const lay = (element: string, z: number, r: number, x = 0): string => `__a.elements.paint('${element}', ${x}, ${z}, ${r})`;
REELS.tide = [
  { id: 'riptide', caption: 'Riptide · a wave stands up, runs, and carries them off', setup: `${magic}; ${strikers([-1.4, 24], [1.2, 22], [0.2, 19])}`, beats: [[0.4, at0('riptide', 14)]], seconds: 3.6, cam: [[10, 4.4, 28], [0, 1.1, 20]] },
  { id: 'riptide-cast', caption: 'Riptide · from behind the caster', setup: `${magic}; ${strikers([0.6, 21])}`, beats: [[0.4, at0('riptide', 14)]], seconds: 3.4, cam: [[3.4, 3.2, 36], [0, 1.2, 24]] },
  { id: 'riptide-fire', caption: 'Riptide · puts out the fire on its way', setup: `${magic}; ${lay('solar', 20, 3.4)}`, beats: [[0.9, at0('riptide', 14)]], seconds: 4, cam: [[11, 5, 28], [0, 0.8, 19]] },
  { id: 'riptide-wall', caption: 'Riptide against a pillar of stone · split, the rest runs on', setup: `${magic}; ${stoneCast('upheaval', 22)}; await __a.step(100); ${strikers([-2.6, 18], [2.6, 18], [0, 19.4])}`, beats: [[0.5, at0('riptide', 14)]], seconds: 3.6, cam: [[7, 8, 33], [0, 0.8, 19.5]] },
  { id: 'riptide-bastion', caption: 'Riptide against a wall · it breaks there', setup: `${magic}; ${wallAt(20)}; ${strikers([0.4, 23.4])}`, beats: [[0.5, at0('riptide', 14)]], seconds: 3.2, cam: [[10.5, 5, 29], [0, 1.4, 20.5]] },
  { id: 'prison', caption: 'Water Prison · held off the ground', setup: `${magic}; ${strikers([0, 23])}`, beats: [[0.4, at0('waterprison', 23)]], seconds: 5, cam: [[4.6, 2.3, 27.6], [0, 1.7, 23]] },
  { id: 'prison-storm', caption: 'Water Prison + lightning · it hurts far more', setup: `${magic}; ${strikers([0, 23])}`, beats: [[0.4, at0('waterprison', 23)], [2, at0('thunder', 23, 0, 0.2)]], seconds: 3.8, cam: [[5.4, 2.6, 28], [0, 1.6, 23]] },
  { id: 'prison-ice', caption: 'Water Prison + frost · ice, a fall, and it shatters', setup: `${magic}; ${strikers([0, 23])}`, beats: [[0.4, at0('waterprison', 23)], [2.2, at0('icespears', 23)]], seconds: 4.6, cam: [[5, 2.4, 27.4], [0, 1.6, 23]] },
  { id: 'rain', caption: 'Rainfall · six seconds of rain, everyone soaked', setup: `${magic}; ${strikers([-2, 22], [2.4, 20.6])}`, beats: [[0.4, at0('rainfall', 22)]], seconds: 5, cam: [[11, 5.2, 32], [0, 2.6, 22]] },
  { id: 'rain-fire', caption: 'Rainfall · puts the fire out', setup: `${magic}; ${lay('solar', 22, 4)}`, beats: [[0.8, at0('rainfall', 22)]], seconds: 4.6, cam: [[10, 4.8, 31], [0, 1.6, 22]] },
  { id: 'rain-storm', caption: 'Rainfall + lightning · the whole pool is shocked', setup: `${magic}; ${strikers([-4, 22.5], [4, 21], [0, 18.6], [0.6, 24])}`, beats: [[0.3, at0('rainfall', 22)], [3.2, at0('thunder', 24, 0.6, 0.2)]], seconds: 5, cam: [[11, 6, 32], [0, 1, 21.5]] },
  { id: 'rain-frost', caption: 'Rainfall + Ice Spears · the pool becomes a field of ice', setup: `${magic}; ${strikers([-3, 23], [3, 21.6])}`, beats: [[0.3, at0('rainfall', 23)], [3.4, at0('icespears', 24)]], seconds: 6.4, cam: [[11, 6.4, 34], [0, 0.8, 24]] },
];

// #101: Frost magic.
const glacierAt = (z: number, x = 0): string => `${at0('glacier', z, x)}; await __a.step(110)`;
REELS.frost = [
  { id: 'spears', caption: 'Ice Spears · five form in the air, thrown one after another', setup: `${magic}; ${strikers([0, 17])}`, beats: [[0.4, at0('icespears', 17)]], seconds: 3.6, cam: [[5.4, 3, 34], [0, 1.7, 25]] },
  { id: 'spears-ground', caption: 'Ice Spears · they stick where they land', setup: magic, beats: [[0.4, at0('icespears', 21)]], seconds: 3.4, cam: [[5, 2.2, 25.4], [0, 0.8, 21.4]] },
  { id: 'spears-soaked', caption: 'Ice Spears on someone soaked · frozen solid', setup: `${magic}; ${strikers([0, 21])}; ${lay('tide', 21, 4)}; await __a.step(30)`, beats: [[0.4, at0('icespears', 21)]], seconds: 3.6, cam: [[5.4, 2.6, 26.4], [0, 1.1, 21.4]] },
  { id: 'glacier', caption: 'Glacier · a wall of clear ice', setup: `${magic}; ${strikers([1, 18])}`, beats: [[0.4, at0('glacier', 23)]], seconds: 3.4, cam: [[8, 3.4, 32], [0, 1.1, 23]] },
  { id: 'glacier-close', caption: 'Glacier · up close', setup: `${magic}; ${glacierAt(23)}`, beats: [], seconds: 2, cam: [[2.8, 1.8, 28], [-0.4, 1.2, 23]] },
  { id: 'glacier-slide', caption: 'Glacier · run along its foot and slide', setup: `${magic}; ${glacierAt(25)}; __a.teleport(-6.4, 27); __a.arts.face(Math.PI / 2)`, beats: [[0.3, key('KeyD', true)], [1.5, key('KeyD', false)]], seconds: 3.4, cam: [[0, 4.4, 37], [0, 0.8, 26]] },
  { id: 'glacier-top', caption: 'Glacier · or along the top of it', setup: `${magic}; ${glacierAt(25)}; __a.teleport(-4.4, 25, 12); await __a.step(60); __a.arts.face(Math.PI / 2)`, beats: [[0.4, key('KeyD', true)], [1.3, key('KeyD', false)]], seconds: 2.8, cam: [[1, 5, 36], [0, 2, 25]] },
  { id: 'glacier-fire', caption: 'Glacier + fire · it goes to water and steam', setup: `${magic}; ${glacierAt(20)}`, beats: [[0.5, at0('starfall', 20, 1)]], seconds: 5, cam: [[9.4, 4.4, 30], [0, 1, 20]] },
  { id: 'glacier-boulder', caption: 'Boulder into Glacier · ice shards fly on', setup: `${magic}; ${glacierAt(22)}; ${strikers([0.4, 17.4], [-0.6, 16])}`, beats: [[0.5, at0('boulder', 21)]], seconds: 3.4, cam: [[9.6, 4.2, 28], [0, 1, 20]] },
  { id: 'glacier-breaker', caption: 'Stonebreaker on Glacier · it bursts into them', setup: `${magic}; ${glacierAt(26.4)}; ${longsword}; ${strikers([0, 21], [1.2, 18.6])}`, beats: [[0.6, at0('stonebreaker', 18)]], seconds: 3, cam: [[8.6, 3.4, 31.5], [0, 1.1, 24]] },
  { id: 'wave-frost', caption: 'Riptide, then Ice Spears · its whole wet track freezes', setup: `${magic}; ${strikers([1.8, 20])}`, beats: [[0.3, at0('riptide', 14)], [2.8, at0('icespears', 24)]], seconds: 5.4, cam: [[10, 6, 33], [0, 0.6, 21]] },
];

// #97: guards, each timed to the blow or shot it answers.
const press = (code: string): string => `${key(code, true)}; ${key(code, false)}`;
const windup = (under: number): string => `(() => { const e = __a.verbs.enemy(globalThis.__foe); return !!e && e.windup > 0 && e.windup <= ${under}; })()`;
const arrow = '__a.hollow.fx().arrows > 0';
const looses = `globalThis.__archer = __a.spawnEnemy('archer', 0, 20.5); __a.step(10)`;
const draw = "__a.hollow.force(globalThis.__archer, 'windup')";
// From the hero's shield side (hero faces −z, so that is −x).
const guardCam: Scene['cam'] = [[-4.6, 1.9, 27.4], [0, 1.1, 28.7]];
// Over the shoulder, so the pane shows its face.
const shotCam: Scene['cam'] = [[-4.6, 3.1, 34.4], [0.2, 1, 25]];
// #104: near enough to judge the light. The hero faces −z; the shield side is −x.
const guardNear: Scene['cam'] = [[-2.6, 1.7, 26.2], [0.1, 1.1, 29.2]];
const paneFront: Scene['cam'] = [[-2.3, 1.9, 26.6], [0.1, 1.15, 29.4]];
const onEdge = (element: string): string => `${katana}; ${strikerAt(0, 27.4)}; __a.elements.paint('${element}', 0, 28.4, 1.5)`;
const staff = wear('weapon:staff');
const ward = (id: string, z: number): string => `__a.cast('${id}', { target: { x: 0, z: ${z} } })`;
const wardCam: Scene['cam'] = [[-5.6, 2.9, 33.4], [0.2, 1.2, 26]];
const domeCam: Scene['cam'] = [[-4.4, 2.6, 25.2], [0, 1, 29.8]];
const wheelCam: Scene['cam'] = [[-4.8, 2.3, 33], [0.2, 1.1, 29]];
REELS.guards = [
  { id: 'mirror', caption: 'Rune Mirror · hexagons light up; the shot goes back to the archer', setup: `${calm}; ${wear('weapon:staff')}; ${looses}`, beats: [[0.3, draw]], when: [[arrow, press(KEY.skill5)]], seconds: 3, cam: shotCam },
  { id: 'mirror-near', caption: 'Rune Mirror · cell by cell, then it goes out into light', setup: wear('weapon:staff'), beats: [[0.4, press(KEY.skill5)]], seconds: 2.2, cam: paneFront },
  { id: 'mirror-blow', caption: 'Rune Mirror · a blow rings through its neighbours', setup: `${wear('weapon:staff')}; ${strikerAt(0, 27.4)}`, beats: [], when: [[windup(0.22), press(KEY.skill5)]], seconds: 3.2, cam: guardNear },
  { id: 'parry', caption: 'Parry · met in time: the Striker staggers', setup: `${katana}; ${strikerAt(0, 27.4)}`, beats: [], when: [[windup(0.1), press(KEY.skill5)]], seconds: 3.2, cam: guardCam },
  { id: 'parry-fire', caption: 'Parry through fire · the edge burns whoever struck it', setup: onEdge('solar'), beats: [], when: [[windup(0.1), press(KEY.skill5)]], seconds: 3.2, cam: guardCam },
  { id: 'parry-water', caption: 'Parry through water', setup: onEdge('tide'), beats: [], when: [[windup(0.1), press(KEY.skill5)]], seconds: 3.2, cam: guardCam },
  { id: 'parry-ice', caption: 'Parry over ice', setup: `${onEdge('tide')}; __a.elements.paint('frost', 0, 28.4, 1.5)`, beats: [], when: [[windup(0.1), press(KEY.skill5)]], seconds: 3.2, cam: guardCam },
  { id: 'parry-miss', caption: 'Parry too early · 0.4 s open, and the blow lands', setup: `${katana}; ${strikerAt(0, 27.4)}`, beats: [], when: [[windup(0.45), press(KEY.skill5)]], seconds: 3, cam: guardCam },
  { id: 'tower', caption: 'Tower Guard · the sign of the Hollow Sun; blows run through it', setup: `${longsword}; ${strikerAt(0, 27.4)}`, beats: [], when: [[windup(0.6), key(KEY.skill7, true)]], seconds: 4, cam: guardCam },
  { id: 'tower-near', caption: 'Tower Guard · raised, and put away', setup: longsword, beats: [[0.4, key(KEY.skill7, true)], [2, key(KEY.skill7, false)]], seconds: 2.8, cam: guardNear },
  { id: 'tower-walk', caption: 'Tower Guard · the paladin’s walk', setup: `${calm}; ${longsword}`, beats: [[0.3, key(KEY.skill7, true)], [0.5, key('KeyW', true)], [2.7, `${key('KeyW', false)}; ${key(KEY.skill7, false)}`]], seconds: 3.4, cam: guardNear, follow: [[0, [-2.7, 1.9, -3.1]]] },
  { id: 'tower-break', caption: 'Tower Guard · out of Focus: it breaks', setup: longsword, beats: [[0.4, key(KEY.skill7, true)], [1.4, "__a.training.toggle('infiniteFocus', false); __a.blades.strikeHero(1, 0, 27)"], ...Array.from({ length: 6 }, (_, i): [number, string] => [1.5 + i * 0.26, `for (let i = 0; i < ${i < 5 ? 2 : 12}; i++) __a.blades.strikeHero(1, 0, 27)`]), [3.3, `${key(KEY.skill7, false)}; __a.training.toggle('infiniteFocus', true)`]], seconds: 3.6, cam: guardNear },
  // The new defences, each raised, struck, beaten, and with what it meets.
  { id: 'lattice', caption: 'Halo Lattice · it stops an archer’s shots, cell by cell', setup: `${staff}; ${looses}`, beats: [[0.4, ward('lattice', 26.4)], [1.1, draw], [2.7, draw]], seconds: 4.4, cam: wardCam },
  { id: 'lattice-through', caption: 'Halo Lattice · your own arts pass through it', setup: `${staff}; ${dummies([0, 21])}; ${ward('lattice', 26.4)}; await __a.step(60)`, beats: [[0.4, "__a.cast('bolt')"], [1.3, cast('zoltraak', 21, 0.3)]], seconds: 2.8, cam: wardCam },
  { id: 'lattice-stone', caption: 'Halo Lattice · a golem’s stone shatters it', setup: `${staff}; ${ward('lattice', 26.4)}; await __a.step(40); __a.spawnEnemy('golem', 0, 22.6)`, beats: [], seconds: 4.6, cam: wardCam },
  { id: 'lattice-storm', caption: 'Lightning stays in the Lattice · whoever touches it is struck', setup: `${staff}; ${ward('lattice', 26)}; await __a.step(60)`, beats: [[0.4, cast('thunder', 25.4)], [1.1, "__a.spawnEnemy('husk', -0.7, 24.5); __a.spawnEnemy('husk', 0.9, 24.2)"]], seconds: 4.4, cam: wardCam },
  { id: 'lattice-end', caption: 'Halo Lattice · its time is up: it goes out into light', setup: `${staff}; ${ward('lattice', 26.4)}; await __a.step(372)`, beats: [], seconds: 2, cam: wardCam },
  { id: 'cloister', caption: 'Cloister · a dome around you; blows ring on it from every side', setup: `${staff}; ${attackers}`, beats: [[0.4, ward('cloister', 26)], ...([[1.4, 0, 24], [1.75, -6, 28], [2.1, 5, 26], [2.45, -5, 33], [2.8, 0, 24]] as const).map(([t, x, z]): [number, string] => [t, `__a.wards.strike(${x}, ${z}, 2, 'aether')`])], seconds: 4, cam: domeCam },
  { id: 'cloister-husks', caption: 'Cloister · husks are held at the light, until a cell breaks', setup: `${staff}; ${ward('cloister', 26)}; await __a.step(40); __a.spawnEnemy('husk', 0.4, 25.4); __a.spawnEnemy('husk', -3.4, 27)`, beats: [], seconds: 5.4, cam: domeCam },
  { id: 'cloister-stone', caption: 'Cloister · heavy stone breaks a hole in it, then all of it', setup: `${staff}; ${ward('cloister', 26)}; await __a.step(60)`, beats: [[0.5, "__a.wards.strike(-3, 26, 4, 'stone')"], [1.2, "__a.wards.strike(-5, 29, 4, 'stone')"], [1.8, "__a.wards.strike(0, 24, 4, 'stone')"], [2.2, "for (const [x, z] of [[3, 26], [5, 30], [4, 34], [-4, 34], [0, 36]]) __a.wards.strike(x, z, 7, 'stone')"]], seconds: 3.4, cam: domeCam },
  { id: 'veil', caption: 'Rainveil · shots come out of it slow and weak', setup: `${staff}; ${looses}`, beats: [[0.4, ward('veil', 26.2)], [1, draw], [2.6, draw]], seconds: 4.4, cam: wardCam },
  { id: 'veil-wade', caption: 'Rainveil · whoever wades through is soaked and held back', setup: `${staff}; ${ward('veil', 25.6)}; await __a.step(50); __a.spawnEnemy('husk', -0.9, 21.5); __a.spawnEnemy('husk', 1.1, 21)`, beats: [], seconds: 4, cam: wardCam },
  { id: 'veil-storm', caption: 'Lightning + Rainveil · it shocks everyone it touches', setup: `${staff}; ${ward('veil', 25.6)}; await __a.step(40); `, beats: [[0.3, cast('thunder', 25)], [1, "__a.spawnEnemy('husk', -0.9, 23.2); __a.spawnEnemy('husk', 1.1, 22.8)"]], seconds: 4, cam: wardCam },
  { id: 'veil-ice', caption: 'Frost + Rainveil · it stands still: a wall of ice', setup: `${staff}; ${ward('veil', 26)}; await __a.step(60)`, beats: [[0.4, cast('nova', 26)]], seconds: 5, cam: [[-7.5, 7.5, 38.5], [0, 0.8, 27]] },
  { id: 'veil-steam', caption: 'Fire + Rainveil · it boils away into steam', setup: `${staff}; ${ward('veil', 25.6)}; await __a.step(60)`, beats: [[0.4, cast('starfall', 24.4, 0.3)]], seconds: 3.6, cam: wardCam },
  { id: 'rime', caption: 'Rimeguard · met as it goes up: whoever struck is frozen', setup: `${katana}; __a.loadout.set(4, 'rime'); ${strikerAt(0, 27.4)}`, beats: [], when: [[windup(0.12), press(KEY.skill5)]], seconds: 4.2, cam: guardCam },
  { id: 'rime-near', caption: 'Rimeguard · the star of frost', setup: `${katana}; __a.loadout.set(4, 'rime')`, beats: [[0.4, press(KEY.skill5)]], seconds: 2.8, cam: guardNear },
  { id: 'rime-chill', caption: 'Rimeguard · later, most of the blow is taken and the attacker chilled', setup: `${katana}; __a.loadout.set(4, 'rime'); ${strikerAt(0, 27.4)}`, beats: [], when: [[windup(0.7), press(KEY.skill5)]], seconds: 3.6, cam: guardCam },
  { id: 'rime-melt', caption: 'Rimeguard · fire melts it', setup: `${katana}; __a.loadout.set(4, 'rime')`, beats: [[0.4, press(KEY.skill5)], [1.1, "__a.elements.paint('solar', 0, 30, 1.6)"]], seconds: 2.6, cam: guardNear },
  { id: 'wheel', caption: 'Galewheel · it turns shots away', setup: `${katana}; ${looses}`, beats: [[0.3, draw], [0.7, ward('galewheel', 26)], [2, draw]], seconds: 4.4, cam: wheelCam },
  { id: 'wheel-fire', caption: 'Galewheel over fire · it sweeps it up and burns whoever is near', setup: `${katana}; ${dummies([1.9, 28.2])}; __a.elements.paint('solar', 0, 30, 2.4)`, beats: [[0.5, ward('galewheel', 26)]], seconds: 4, cam: wheelCam },
  { id: 'wheel-steam', caption: 'Galewheel clears steam', setup: `${katana}; __a.elements.paint('solar', 0, 29, 3); await __a.step(20); __a.elements.paint('tide', 0, 29, 3.2); await __a.step(20)`, beats: [[0.6, ward('galewheel', 26)]], seconds: 3.4, cam: wheelCam },
  { id: 'loadout', caption: 'The loadout names each role and the mix', setup: `${katana}; __a.loadout.open()`, beats: [], seconds: 3, still: true },
];

// #109: the bow, the parries and the steel skills. No `cam`: the game's own camera, as it is played.
const bowIn = wear('weapon:bow', 'robe:light:none');
const parryAs = (id: string, name: string, weapon: string, cam?: Scene['cam']): Scene => ({ id, caption: `Parry · ${name}`, setup: `${weapon}; ${strikerAt(0, 27.4)}`, beats: [], when: [[windup(0.1), "__a.cast('parry')"]], seconds: 3.2, cam });
const parryNear: Scene['cam'] = [[-4.2, 1.8, 26.8], [0, 1.1, 28.7]];
/** Behind the shoulder, nearer than the game's camera: these are watched on a phone. */
const shoulder: Scene['cam'] = [[2.3, 2.5, 33.4], [0.1, 1.2, 28.2]];
REELS.bow = [
  { id: 'draw', caption: 'Bow · the string is drawn, the arrow leaves, the string snaps back', setup: `${calm}; ${bowIn}; ${dummies([0, 24])}`, beats: bolts, seconds: 3.2, cam: [[2.6, 1.5, 28.4], [0, 1.05, 29.2]] },
  { id: 'flight', caption: 'Bow · real arrows fly in an arc and stay in the target', setup: `${calm}; ${bowIn}; ${dummies([0, 19])}`, beats: bolts, seconds: 3.4, cam: [[6.5, 2, 26], [0, 1.2, 24]] },
  { id: 'stuck', caption: 'Bow · straw flies where they go in', setup: `${calm}; ${bowIn}; ${dummies([0, 24])}`, beats: bolts, seconds: 3.2, cam: [[1.9, 2.1, 25.6], [0, 1.6, 24.4]] },
  { id: 'tree', caption: 'Bow · they stick in trees, and enough of them bring one down', setup: `${calm}; ${bowIn}; __a.training.prefab('trees'); await __a.step(60)`, beats: [[0.4, v], [1.2, v], [2, v]], seconds: 3.4, cam: [[1.6, 1.7, 19.5], [0, 1.3, 17]] },
  { id: 'game', caption: 'Bow · as you see it when you play', setup: `${calm}; ${bowIn}; ${dummies([0, 19])}`, beats: bolts, seconds: 3.2 },
];
REELS.steel = [
  parryAs('parry-katana', 'katana: one long thin flash, sparks along the edge', katana, parryNear),
  parryAs('parry-katana-game', 'katana, as you see it when you play', katana),
  parryAs('parry-longsword', 'longsword: a broad flash, sparks both ways', longsword, shoulder),
  parryAs('parry-greataxe', 'greataxe: low and heavy, the ground cracks', greataxe, shoulder),
  parryAs('parry-twinblades', 'twin blades: crossed, two fans of sparks', twins, shoulder),
  parryAs('parry-spear', 'spear: the shaft is whirled in the way', spear, shoulder),
  { id: 'stillwater', caption: 'Stillwater · one level cut answers the blow', setup: `${katana}; ${strikerAt(0, 26.2)}`, beats: [], when: [[windup(0.35), skill('stillwater', 26)]], seconds: 3.2, cam: shoulder },
  { id: 'petal', caption: 'Falling Petal · straight down, and the ground is cut under it', setup: `${calm}; ${katana}; ${dummies([0, 25])}`, beats: [[0.4, skill('petal', 25)]], seconds: 3.2, cam: [[6.4, 2.5, 26.4], [0, 1.3, 25]] },
  { id: 'reed', caption: 'Reed Storm · every cut is a thin line, the last one a wide fan', setup: `${calm}; ${katana}; ${strikers([0, 26.8])}`, beats: [[0.4, skill('reed', 26)]], seconds: 3.6, cam: shoulder },
  { id: 'hundredfold', caption: 'Hundredfold Step · lines first; the cuts open when the blade is home', setup: `${calm}; ${katana}; ${dummies([-2, 25], [2, 24], [0, 21])}`, beats: [[0.5, skill('hundredfold', 24)]], seconds: 3.2, cam: [[4.6, 3.4, 34], [0, 1, 25.4]] },
  { id: 'heron', caption: 'Heron Vault · over them, and the point comes out in front', setup: `${calm}; ${spear}; ${dummies([0, 25.6])}`, beats: [[0.4, famCast('heron', 25.6)]], seconds: 3, cam: [[7, 2.2, 26.8], [0, 1.4, 25]] },
  { id: 'crescendo', caption: 'Crescendo · each cut brighter, then a cross', setup: `${calm}; ${twins}; ${dummies([0, 27.4])}`, beats: [...[0.2, 0.55, 0.9, 1.25, 1.6, 1.95, 2.3, 2.65].map((t): [number, string] => [t, "__a.cast('bolt')"]), [3.1, famCast('crescendo', 26)]], seconds: 5.4, cam: shoulder },
  { id: 'crescendo-game', caption: 'Crescendo · as you see it when you play', setup: `${calm}; ${twins}; ${dummies([0, 27.4])}; for (let i = 0; i < 9; i++) { __a.cast('bolt'); await __a.step(24, { render: false }); }`, beats: [[0.3, famCast('crescendo', 26)]], seconds: 2.4 },
  { id: 'rush', caption: 'Shield Rush · feet plough the ground, the wall stops them', setup: `${calm}; ${longsword}; ${strikers([0, 26])}; ${wallAt(23.4)}`, beats: [[0.4, skill('shieldrush', 20)]], seconds: 2.8, cam: shoulder },
  { id: 'oath', caption: 'Oath’s Answer · what the shield takes, the sword gives back', setup: `${longsword}; ${strikerAt(0, 27)}`, beats: [], when: [[windup(0.3), skill('oath', 27)]], seconds: 3.8, cam: [[3.9, 1.8, 30.4], [0, 1.05, 28.2]] },
  { id: 'sunder', caption: 'Sunder · straight down, sparks all along the split', setup: `${calm}; ${longsword}; ${dummies([0, 24])}`, beats: [[0.4, skill('sunder', 18)]], seconds: 3.4, cam: [[7.2, 3.6, 30.4], [0, 0.8, 24.8]] },
  { id: 'breaker', caption: 'Stonebreaker · steel on stone', setup: `${calm}; ${longsword}; ${dummies([0, 21])}; ${wallAt(27.2)}`, beats: [[0.5, stoneCast('stonebreaker', 18)]], seconds: 3, cam: shoulder },
];

// #106: the weapon identities. The Ultimates and the playstyles are played with the real keys and mouse
// (the drawn cursor names the key); skills on their own are cast straight, from a little nearer than the game's camera.
const nearer: Scene['cam'] = [[2.8, 4.4, 37.5], [0, 1, 24.5]];
/** Point at (x, z), press the key, and click once it aims. The cursor shows `label`. */
const keyThen = (t: number, code: string, label: string, x: number, z: number, y = 1.1): Array<[number, string]> => [
  [t, `${hover(x, z, y)}; globalThis.__cursor.note = '${label}'; globalThis.__cursor.left = 26; ${key(code, true)}; ${key(code, false)}`],
  [t + 0.3, `if (__a.aim.state().aiming) { ${clickOn(0, label)} }`],
];
/** The slots by the letters they had when these scenes were written; the picture shows today's key. */
const SLOT_KEYS: Record<string, string> = { Q: 'KeyQ', E: 'KeyE', R: 'KeyR', F: KEY.skill4, Z: KEY.skill5, X: 'KeyX', C: KEY.skill7, V: 'KeyV', T: 'KeyT', 1: KEY.buff1, 2: KEY.buff2, 3: KEY.buff3 };
const keysAt = (...presses: Array<[number, string, number, number]>): Array<[number, string]> => presses.flatMap(([t, k, x, z]) => keyThen(t, SLOT_KEYS[k], keyLabel(SLOT_KEYS[k]), x, z)).sort((a, b) => a[0] - b[0]);
const real = "__a.training.toggle('noCooldowns', false)";
const ultimate = (id: string, weapon: string, more = ''): string => `${calm}; ${weapon}; ${real}; __a.ultimate.set('${id}'); __a.ultimate.fill(); ${more}`;
/** A stroke of the held left button across the screen, between two points in the world. */
const stroke = (t: number, from: [number, number, number], to: [number, number, number]): Array<[number, string]> => {
  const at = (u: number, type: string): string => `{ const a = __a.aim.project(${from.join(', ')}); const b = __a.aim.project(${to.join(', ')}); const clientX = a.clientX + (b.clientX - a.clientX) * ${u}; const clientY = a.clientY + (b.clientY - a.clientY) * ${u}; globalThis.__cursor = { clientX, clientY, note: '', left: 0 }; document.querySelector('canvas').dispatchEvent(new PointerEvent('${type}', { button: ${type === 'pointermove' ? -1 : 0}, buttons: 1, pointerId: 1, clientX, clientY, bubbles: true })); }`;
  return [[t, at(0, 'pointerdown')], ...Array.from({ length: 9 }, (_, i): [number, string] => [t + 0.05 * (i + 1), at((i + 1) / 9, 'pointermove')]), [t + 0.5, at(1, 'pointerup')]];
};
const before = '__a.teleport(0, 10); __a.arts.face(Math.PI); await __a.step(60, { render: false })';
REELS.ultimates = [
  { id: 'ult-sun', caption: 'Rising Sun (greataxe) · T, then click where it goes', setup: ultimate('risingsun', greataxe, dummies([0, 12], [2.4, 11], [-2.4, 13])), beats: keyThen(0.4, 'KeyT', 'T', 0, 12), seconds: 6.5 },
  { id: 'ult-cleave', caption: 'Cleave (katana) · T, then draw the cut across the great wall', setup: ultimate('cleave', katana, before), beats: [...keyThen(0.4, 'KeyT', 'T', -4, -10).slice(0, 1), ...stroke(1, [-13, 7, -31], [13, 11, -31])], seconds: 5 },
  { id: 'ult-purple', caption: 'Hollow Purple (magic) · straight through the great wall', setup: ultimate('purple', staffIn, before), beats: keyThen(0.4, 'KeyT', 'T', 0, -31, 7), seconds: 5 },
  { id: 'ult-dawn', caption: 'Dawnbringer (magic) · a slow sun into the great wall', setup: ultimate('dawnbringer', staffIn, before), beats: keyThen(0.4, 'KeyT', 'T', 0, -31, 7), seconds: 9.5 },
];
REELS.fireaxe = [
  { id: 'sunrend', caption: 'Sunrend · a fan of fire now, the same 13 m far', setup: `${calm}; ${greataxe}; ${strikers([0, 20], [5, 22], [-5, 22])}`, beats: [[0.4, famCast('sunrend', 20)]], seconds: 3.2, cam: nearer },
  { id: 'fault-fire', caption: 'Faultline · the ground splits and burns', setup: `${calm}; ${greataxe}; ${strikers([0, 21.6])}`, beats: [[0.4, famCast('faultline', 20)]], seconds: 3.6, cam: nearer },
  { id: 'cinder', caption: 'Cinderquake · 12 m round you, the ground breaks twice', setup: `${calm}; ${greataxe}; ${strikers([0, 26.4], [2.4, 25.6], [-2.4, 25.6])}`, beats: [[0.4, famCast('cinderquake', 26)]], seconds: 2.6, cam: nearer },
  { id: 'cinder-set', caption: 'Sunrend first, then Cinderquake · every fire goes off', setup: `${calm}; ${greataxe}; ${strikers([0, 25.4], [2.4, 24.6], [-2.4, 24.6])}`, beats: [[0.4, famCast('sunrend', 20)], [2.2, famCast('cinderquake', 25)]], seconds: 4.8, cam: nearer },
  { id: 'dayarc', caption: 'Day’s Arc · the axe is thrown, and comes back', setup: `${calm}; ${greataxe}; ${strikers([0, 20], [2.2, 21.4])}`, beats: [[0.4, famCast('dayarc', 18)]], seconds: 3.4, cam: nearer },
  { id: 'meteor', caption: 'Sunfall · high up, then down like a meteor', setup: `${calm}; ${greataxe}; ${strikers([0, 20], [2.2, 19.2])}`, beats: [[0.4, famCast('sunfall', 20)]], seconds: 4, cam: [[11, 3.6, 31], [0, 3, 23.5]] },
  { id: 'meteor-game', caption: 'Sunfall · as you see it when you play', setup: `${calm}; ${greataxe}; ${strikers([0, 20], [2.2, 19.2])}`, beats: [[0.4, famCast('sunfall', 20)]], seconds: 4 },
  { id: 'meteor-three', caption: 'Sunfall three times in a row, before it rests', setup: `${calm}; ${real}; ${greataxe}; ${strikers([0, 21], [6, 15], [-4, 10])}`, beats: [...keyThen(0.4, KEY.skill4, keyLabel(KEY.skill4), 0, 21), ...keyThen(2.1, KEY.skill4, keyLabel(KEY.skill4), 6, 15), ...keyThen(3.8, KEY.skill4, keyLabel(KEY.skill4), -4, 10)], seconds: 6.6 },
  { id: 'unbowed', caption: 'Unbowed · they hit you, you keep standing', setup: `${calm}; ${greataxe}; ${strikers([0, 27])}`, beats: [[0.4, famCast('unbowed', 26)], [1.1, '__a.blades.strikeHero(60, 0, 27)'], [1.7, '__a.blades.strikeHero(60, 0, 27)'], [2.3, "__a.cast('bolt')"]], seconds: 3.8, cam: [[4.2, 2.1, 25.4], [0, 1.1, 29.4]] },
];
REELS.storm2 = [
  { id: 'flash-wind', caption: 'Flashcut · wind: gone before it is seen', setup: `${calm}; ${katana}; ${strikers([0.3, 25], [-0.4, 21.6])}`, beats: [[0.4, famCast('flashcut', 18)]], seconds: 2.6, cam: nearer },
  { id: 'step-storm', caption: 'Thunderstep · lightning; whoever is cut carries the charge', setup: `${calm}; ${katana}; ${strikers([0.3, 25], [-0.4, 22.6])}`, beats: [[0.4, famCast('thunderstep', 18)]], seconds: 2.6, cam: nearer },
  { id: 'gale', caption: 'Gale Draw · the draw throws them into the air', setup: `${calm}; ${katana}; ${strikers([0, 23], [1.8, 22])}`, beats: [[0.4, famCast('galedraw', 18)]], seconds: 3, cam: nearer },
  { id: 'clap', caption: 'Skyclap · up, then a thunderbolt onto the target', setup: `${calm}; ${katana}; ${strikers([0, 21])}`, beats: [[0.4, famCast('skyclap', 21)]], seconds: 3.2, cam: [[11, 3.6, 31], [0, 3, 23.5]] },
  { id: 'clap-set', caption: 'Thunderstep first, then Skyclap · it jumps to everyone charged', setup: `${calm}; ${katana}; ${strikers([0.3, 26], [-0.4, 24.4], [5, 17])}`, beats: [[0.4, famCast('thunderstep', 18)], [2, '__a.cast(\'skyclap\', { target: { x: 5, z: 17 } })']], seconds: 4.6, cam: [[-6, 6, 36], [1, 0.8, 21]] },
  { id: 'fang', caption: 'Moonfang · no element: first a tap, then fully held', setup: `${calm}; ${katana}; ${dummies([0, 20])}`, beats: [[0.4, cast('moonfang', 12, 0.1)], [2, cast('moonfang', 12, 1)]], seconds: 4.4, cam: nearer },
];
REELS.spear2 = [
  { id: 'lance', caption: 'Stormlance · lightning down one line', setup: `${calm}; ${spear}; ${strikers([0, 24], [0.2, 20])}`, beats: [[0.4, famCast('stormlance', 18)]], seconds: 2.8, cam: nearer },
  { id: 'lance-ice', caption: 'Icicle, then Stormlance · the ice bursts into a live pool', setup: `${calm}; ${spear}; ${strikers([0, 25.6], [2.4, 24.8], [-2.4, 24.8])}`, beats: [[0.4, famCast('icicle', 24)], [2, famCast('stormlance', 24)]], seconds: 4.2, cam: nearer },
  { id: 'bolt-ice', caption: 'Icicle, then Skybolt · the same pool, from the sky', setup: `${calm}; ${spear}; ${strikers([0, 25], [3.4, 25], [-3.4, 25])}`, beats: [[0.4, famCast('icicle', 24)], [2, famCast('skybolt', 25)]], seconds: 4.8, cam: nearer },
  { id: 'spear-whirl', caption: 'Whirlpool with the spear · it gathers them', setup: `${calm}; ${spear}; ${strikers([0, 25.6], [3, 27], [-3, 27])}`, beats: [[0.4, famCast('tide6', 26)]], seconds: 3.2, cam: nearer },
  { id: 'spear-ripple', caption: 'Ripple Thrust with the spear · one drop, 15 m', setup: `${calm}; ${spear}; ${strikers([0, 24], [0.2, 19])}`, beats: [[0.4, famCast('tide7', 18)]], seconds: 2.6, cam: nearer },
];
const form = (n: number, caption: string, seconds: number, ...at: Array<[number, number]>): Scene => ({ id: `tide${n}`, caption, setup: `${calm}; ${katana}; ${strikers(...at)}`, beats: [[0.4, famCast(`tide${n}`, at[0][1])]], seconds, cam: nearer });
REELS.water = [
  form(1, 'Surface Slash · one broad, level cut', 2.6, [0, 25], [2.4, 24.6]),
  form(2, 'Water Wheel · a somersault in a wheel of water', 3, [0, 27.4], [1.8, 28.6]),
  form(3, 'Flowing Dance · three cuts on the move', 3.2, [0, 26.4], [1, 24.4]),
  form(4, 'Striking Tide · four sweeps in a row', 3.6, [0, 23], [2, 21]),
  form(5, 'Blessed Rain · soaks the ground, heals you', 3.6, [0, 27]),
  form(6, 'Whirlpool · gathers them and cuts three times', 3.2, [0, 25.6], [3, 27], [-3, 27]),
  form(7, 'Ripple Thrust · one drop, 15 m', 2.6, [0, 24], [0.2, 19]),
  form(8, 'Waterfall Basin · falls where you aim', 3.4, [0, 22.4], [2, 22]),
  form(9, 'Splashing Flow · quick feet, spray on every side', 3, [0, 27], [1.6, 26]),
  { ...form(10, 'Constant Flux · the dragon winds round you, then dives', 5, [0, 19], [3.6, 28], [-3.4, 27]), cam: [[7.5, 5.2, 41], [0, 2.6, 25]] },
  form(11, 'Dead Calm · nothing reaches you, then one clean ring', 3.6, [0, 26.4], [2.4, 27]),
];
// #113: the second pass, skill by skill.
const hands2 = `__a.builds.wield('runehands')`;
const far: Scene['cam'] = [[4.5, 6.5, 40], [0, 1, 22]];
// #124–#128: adult heroes, the anime Hollow, turning, Silence on a lock.
const foe = (kind: string, x: number, z: number): string => `__a.spawnEnemy('${kind}', ${x}, ${z})`;
const held = '__a.hollow.hold(true)';
const parade = (kind: string, caption: string, k: number, attack = 1.6): Scene => ({
  id: kind, caption, setup: `${held}; globalThis.__foe = ${foe(kind, 1.5, 27.2)}; __a.step(60)`,
  beats: [[0.2, `__a.hollow.drive(globalThis.__foe, 1.5, 28.4, 1.6)`], [attack, `__a.hollow.force(globalThis.__foe, 'windup')`], [3.4, `__a.hollow.hit(globalThis.__foe, 1e9, 1, 0, -1)`]],
  seconds: 4.8, cam: [[2.2 + 3.4 * k, 1.5 * k, 28.6 + 2.4 * k], [1, 0.95 * k, 28.3]],
});
REELS.characters = [
  { id: 'turn', caption: 'Turning on the spot · hips, legs and body come round together', setup: held, beats: [[0.4, key('KeyS', true)], [0.52, key('KeyS', false)], [1.3, key('KeyW', true)], [1.42, key('KeyW', false)], [2.2, key('KeyD', true)], [2.32, key('KeyD', false)], [3, key('KeyA', true)], [3.12, key('KeyA', false)]], seconds: 4, follow: [[0, [2.6, 1.5, 3.4]]] },
  { id: 'run', caption: 'Seraphine · an adult elf; the coat swings and settles', setup: held, beats: [[0.3, key('KeyW', true)], [2.6, key('KeyW', false)]], seconds: 3.6, follow: [[0, [3.6, 1.4, 1.2]]] },
  parade('husk', 'Hollow Husk · the walking dead', 1),
  parade('archer', 'Hollow Archer', 1),
  parade('vanguard', 'Hollow Vanguard · the elite', 1.25),
  parade('golem', 'Golem · a brute in stone plate', 1.5),
  parade('wisp', 'Wisp · a wraith with a broken halo', 1),
  { ...parade('flyer', 'Ashwing · it dives with its wings drawn back', 1.5), cam: [[7.5, 2.4, 32], [1, 2.9, 28]] },
  { ...parade('warden', 'The Warden · 5.8 m, antlers and a greatsword', 3), cam: [[10.5, 3.6, 35], [1, 2.9, 28]] },
  { id: 'silence-lock', caption: 'Silence with a lock · the far one is locked, so it goes first', setup: `${calm}; ${katana}; ${strikers([-3, 25], [3, 23], [-2, 20])}; globalThis.__far = __a.training.spawn('striker', 4, 18)[0]; __a.verbs.lock(globalThis.__far)`, beats: [[0.6, famCast('silence', 20)]], seconds: 3.8, cam: far },
];
/** #129, #130: a hero walks a circle in front of the camera, then runs from it. */
const heroWalk = (hero: string, classId: string, caption: string): Scene => ({
  id: `hero-${hero}-${classId}`, caption, setup: `__a.start({ training: true, hero: '${hero}', classId: '${classId}' }); await __a.step(30); ${held}`,
  beats: [[0.5, key('KeyS', true)], [1.5, `${key('KeyS', false)}; ${key('KeyA', true)}`], [2.2, `${key('KeyA', false)}; ${key('KeyW', true)}`], [4.2, key('KeyW', false)]], seconds: 5, follow: [[0, [0.9, 1.35, 3.9]]],
});
/** #132, #133: the two heroes side by side in feel, and how an enemy ends. */
const stroll = (hero: string, classId: string, caption: string, cam: [number, number, number]): Scene => ({
  id: `manner-${hero}-${classId}-${cam[2] > 0 ? 'back' : 'side'}`, caption,
  setup: `__a.start({ training: true, hero: '${hero}', classId: '${classId}' }); await __a.step(30); __a.stance?.force?.('relaxed'); ${held}`,
  beats: [[0.2, `${key('ControlLeft', true)}; ${key('KeyW', true)}`], [2.6, key('ControlLeft', false)], [4, key('KeyW', false)]], seconds: 6, follow: [[0, cam]],
});
const death = (kind: string, caption: string, k: number): Scene => ({
  id: `death-${kind}`, caption, setup: `${held}; globalThis.__foe = ${foe(kind, 1.5, 27.2)}; __a.step(60)`,
  beats: [[0.5, `__a.hollow.hit(globalThis.__foe, 1e9, 1, 0, -1)`]], seconds: 4.6, cam: [[1.5 + 2.8 * k, 1.5 * k, 27.2 + 2.8 * k], [1.5, 0.6 * k, 26.6]],
});
REELS.feel = [
  stroll('seraphine', 'mage', 'Seraphine · walk, run, stop: the staff stands beside her', [0.3, 1.3, 3.6]),
  stroll('elian', 'mage', 'Elian · the same steps, his own way', [0.3, 1.3, 3.6]),
  stroll('seraphine', 'ranger', 'Seraphine from the front', [0.6, 1.3, -3.6]),
  stroll('elian', 'ranger', 'Elian from the front', [0.6, 1.3, -3.6]),
  death('archer', 'Death · it falls, lies, chars and blows away', 1),
  death('husk', 'Death · a husk', 1),
  death('golem', 'Death · a golem', 1.35),
];
REELS.outfits = [
  heroWalk('seraphine', 'mage', 'Seraphine · long hair, a fitted bodice, split coat tails'),
  heroWalk('seraphine', 'warrior', 'Seraphine, warrior'),
  heroWalk('elian', 'mage', 'Elian · broad shoulders, a chest that stands out, a thin waist'),
  heroWalk('elian', 'ranger', 'Elian, ranger'),
  parade('husk', 'Husk · grave wrappings and a burial shroud', 1),
  parade('archer', "Archer · a hunter's leathers and a torn cloak", 1),
  { ...parade('flyer', 'Ashwing · feathers', 1.5), cam: [[7.5, 2.4, 32], [1, 2.9, 28]] },
];
REELS.pass2 = [
  { id: 'silence', caption: 'Silence (katana) · one after the other, a breath, then all of it', setup: `${calm}; ${katana}; ${strikers([-3, 25], [3, 23], [-2, 20], [4, 18])}`, beats: [[0.4, famCast('silence', 20)]], seconds: 3.6, cam: far },
  { id: 'points', caption: 'Thousand Points (spear) · it follows your cursor for 2.6 s', setup: `${calm}; ${spear}; ${strikers([-6, 20], [0, 17], [6, 20])}`, beats: [[0.3, hover(-6, 20)], [0.4, famCast('stormpoints', 20)], ...Array.from({ length: 24 }, (_, i): [number, string] => [0.9 + i * 0.09, hover(-6 + i * 0.52, 20 - Math.sin((i / 23) * Math.PI) * 3)])], seconds: 4, cam: far },
  { id: 'swallow', caption: 'Swallow Chain (twin longswords) · each dash that lands opens the next', setup: `${calm}; ${real}; ${twins}; ${strikers([-2, 25], [3, 21], [-3, 17])}`, beats: [[0.4, "__a.cast('swallow', { target: { x: -2, z: 25 } })"], [0.85, "__a.cast('swallow', { target: { x: 3, z: 21 } })"], [1.3, "__a.cast('swallow', { target: { x: -3, z: 17 } })"], [1.75, "__a.cast('swallow', { target: { x: 3, z: 21 } })"], [2.2, "__a.cast('swallow', { target: { x: -2, z: 25 } })"]], seconds: 3.4, cam: far },
  { id: 'wake', caption: 'Wake of Blades (twin longswords) · twice, crossed: what is left behind keeps cutting', setup: `${calm}; ${real}; ${twins}; ${strikers([0, 22], [1.6, 21], [-1.4, 23])}`, beats: [[0.4, "__a.cast('wake', { target: { x: 0, z: 15 } })"], [1.3, "__a.teleport(-7, 22); __a.cast('wake', { target: { x: 8, z: 22 } })"]], seconds: 4.4, cam: far },
  { id: 'hallow', caption: 'Hallowed Ground (longsword) · they are held, you heal and stand', setup: `${longsword}; ${strikerAt(3, 26)}; ${strikers([-4, 27], [1, 23])}`, beats: [[0.4, famCast('hallow', 27)]], seconds: 4.6, cam: [[5, 5.5, 39], [0, 0.8, 28]] },
  { id: 'verdict', caption: 'Verdict (longsword) · a sword of light holds the one you mark', setup: `${calm}; ${longsword}; ${strikers([0, 20])}`, beats: [[0.4, famCast('verdict', 20)]], seconds: 3, cam: far },
  { id: 'sunder', caption: 'Sunder (longsword) · wider, longer, and it throws them', setup: `${calm}; ${longsword}; ${strikers([0, 24], [1.6, 20], [-1.6, 18])}`, beats: [[0.4, skill('sunder', 18)]], seconds: 3.2, cam: far },
  { id: 'lodestone', caption: 'Lodestone, then Recoil (bare hands) · in, and off', setup: `${calm}; ${hands2}; ${strikers([-5, 22], [5, 21], [0, 17])}`, beats: [[0.3, hover(-2, 22)], [0.4, famCast('lodestone', 22)], [1.2, hover(1, 23)], [3.4, famCast('recoil', 22)]], seconds: 5.2, cam: far },
  { id: 'elsewhere', caption: 'Elsewhere (bare hands) · you stand behind them, twice', setup: `${calm}; ${real}; ${hands2}; ${strikers([0, 21], [6, 16])}`, beats: [[0.5, famCast('elsewhere', 21)], [1.5, "__a.cast('elsewhere', { target: { x: 6, z: 16 } })"]], seconds: 3, cam: far },
  { id: 'fern', caption: 'Zoltraak on the run (staff) · taps, the barrage, Skyfall', setup: `${calm}; ${staffIn}; ${strikers([0, 14], [3, 13], [-3, 13])}`, beats: [[0.2, key('KeyD', true)], [0.4, cast('zoltraak', 14)], [1, cast('zoltraak', 14)], [1.6, `${key('KeyD', false)}; ${key('KeyA', true)}`], [1.8, famCast('zoltrain', 14)], [3.6, famCast('zolrain', 14)], [5.4, key('KeyA', false)]], seconds: 6 },
  { id: 'fern-charged', caption: 'Zoltraak, fully held', setup: `${calm}; ${staffIn}; ${strikers([0, 6])}`, beats: [[0.4, cast('zoltraak', 6, 1)]], seconds: 2.4, cam: far },
  { id: 'staff-fire', caption: 'Staff · Wildfire, Cyclone, Starfall: wider and further than with a wand', setup: `${calm}; ${staffIn}; ${strikers([0, 16], [4, 14], [-4, 14], [2, 11], [-2, 11])}`, beats: [[0.4, famCast('wildfire', 16)], [2.2, famCast('cyclone', 14)], [4.4, famCast('starfall', 14)]], seconds: 7 },
];
/** One click takes the whole playstyle; then its own combination, on its own keys. */
const style = (id: string, caption: string, at: Array<[number, number]>, presses: Array<[number, string, number, number]>, seconds: number): Scene => ({
  id: `style-${id}`,
  caption,
  setup: `${calm}; __a.training.playstyle('${id}'); __a.stance.force(null); __a.ultimate.fill(); ${strikers(...at)}; await __a.step(30, { render: false })`,
  beats: keysAt(...presses),
  seconds,
});
const trio: Array<[number, number]> = [[0, 24.4], [2.2, 23.6], [-2.2, 23.6]];
REELS.styles = [
  style('noon', 'Pride of Noon · greataxe, heavy fire', trio, [[0.4, '1', 0, 24], [1.7, 'Q', 0, 23], [3.3, 'E', 0, 23], [5, 'R', 0, 24], [6.8, 'F', 0, 22]], 9.6),
  style('thunder', 'Thunder, Then Silence · katana, lightning and wind', trio, [[0.4, 'Q', 0, 18], [1.7, 'E', 0, 28], [3, 'R', 0, 23.6], [4.3, 'F', 0, 23.6], [6, 'Z', 0, 23.6]], 8.6),
  style('current', 'The Quiet Current · katana, the water path', trio, [[0.4, '1', 0, 24], [1.6, 'R', 0, 25], [3.4, 'Z', 0, 24], [5, 'E', 0, 20], [6.2, 'F', 0, 22]], 10),
  style('rainspear', 'Rain and Lightning · spear', trio, [[0.4, 'Q', 0, 24], [2, 'E', 0, 26], [3.2, 'R', 0, 26], [4.8, 'F', 0, 22], [6, 'Z', 0, 24]], 9.4),
  style('plain', 'The Plain Mage · Zoltraak and hexagon shields', [[0, 18], [2.6, 16], [-2.6, 16]], [[0.4, 'Q', 0, 18], [1.4, 'E', 0, 18], [4, 'R', 0, 17], [6.4, 'Z', 0, 25]], 8.6),
  style('infinite', 'Red and Blue · bare hands, gravity, then Hollow Purple', [[0, 18], [3, 17], [-3, 17]], [[0.4, 'Q', 0, 18], [3, 'F', 0, 18], [4.6, 'R', 0, 18], [5.6, 'T', 0, 24]], 10),
  style('wildfire', 'Burning Season · fire driven by wind', [[0, 18], [3, 17], [-3, 17]], [[0.4, 'Q', 0, 20], [2.2, 'E', 0, 18], [5, 'R', 0, 17]], 8.4),
  style('winter', 'Winter Court · wand, water and ice', [[0, 19], [2.6, 18], [-2.6, 18]], [[0.4, 'Q', 0, 19], [2.4, 'E', 0, 19], [3.8, 'E', 0, 19], [5.2, 'R', 0, 18]], 7.4),
  style('oath', 'The Oathkeeper · longsword and shield', [[0, 25], [1.8, 24]], [[0.4, 'Q', 0, 24], [2, 'F', 0, 24], [3.6, 'Z', 0, 24], [5.2, 'R', 0, 20]], 7.4),
  style('thousand', 'Ten Thousand Cuts · twin longswords, tempo', [[0, 27.4], [1.6, 26]], [[0.4, 'Q', 0, 27], [1.1, 'Q', 0, 27], [1.8, 'Q', 0, 27], [2.5, 'Q', 0, 27], [3.2, 'Q', 0, 27], [4.4, 'R', 0, 20], [5.4, 'R', 0, 30], [6.8, 'C', 0, 26]], 9),
];

// #178: a mark, not a lock. All from the game's own camera.
const markOne = (i: number): string => `__a.verbs.lock(__a.state().enemies[${i}].id)`;
REELS.mark = [
  { id: 'cursor', caption: 'Marked: the one on the left · Zoltraak still goes to your cursor', setup: `${calm}; ${staffIn}; ${dummies([-6, 23], [1.5, 17])}; ${markOne(0)}`, beats: [[0.3, hover(1.5, 17)], [0.8, cast('zoltraak', 17, 0, 1.5)], [1.6, cast('zoltraak', 17, 0, 1.5)], [2.3, hover(5, 18)], [2.8, cast('zoltraak', 18, 0, 5)]], seconds: 4.2 },
  { id: 'aimed', caption: 'Flashcut, aimed a little beside them: it lands', setup: `${calm}; ${katana}; ${dummies([1.4, 22.1])}; ${markOne(0)}`, beats: [[0.3, hover(0, 20)], [1, skill('flashcut', 18)]], seconds: 3.4 },
  { id: 'wide', caption: 'Aimed well beside them: it misses, and leaves you open', setup: `${calm}; ${katana}; ${dummies([3.4, 22.8])}; ${markOne(0)}`, beats: [[0.3, hover(0, 20)], [1, skill('flashcut', 18)]], seconds: 3.4 },
  { id: 'chain', caption: 'Through them and back, four times · the camera never turns', setup: `${calm}; ${katana}; ${dummies([0, 24])}; ${markOne(0)}`, beats: [[0.3, hover(0, 24)], [0.6, skill('flashcut', 18)], [2.0, skill('flashcut', 30)], [3.4, skill('flashcut', 18)], [4.8, skill('flashcut', 30)]], seconds: 6.6 },
  { id: 'through', caption: 'Somebody between you and the camera is seen through', setup: `${calm}; ${katana}; __a.spawnEnemy('golem', 0, 33.4); __a.spawnEnemy('husk', 1.6, 33); __a.hollow.hold(true)`, beats: [], seconds: 2.4 },
  { id: 'camera', caption: 'The camera stays yours · Z looks at the marked enemy, once', setup: `${calm}; ${katana}; ${dummies([10, 31])}; ${markOne(0)}`, beats: [[2, `${key(KEY.lookAtMark, true)}; ${key(KEY.lookAtMark, false)}`]], seconds: 4.4 },
];

const argv = process.argv.slice(2);
const flag = (name: string): string => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : '';
};
const names = argv.filter((a, i) => !a.startsWith('--') && !(argv[i - 1] ?? '').startsWith('--'));
const only = flag('only').split(',').filter(Boolean);
const tag = flag('tag') ? `-${flag('tag')}` : '';
const OUT = '.shots/showcase';
const FPS = 30;
mkdirSync(OUT, { recursive: true });

const preview = process.env.SMOKE_URL ? null : await startPreview(Number(process.env.SHOWCASE_PORT ?? 4351));
const url = process.env.SMOKE_URL ?? preview!.url;
const browser = await launchChromium(false);
try {
  for (const reel of names) {
    const scenes = REELS[reel]?.filter((s) => only.length === 0 || only.includes(s.id));
    if (!scenes?.length) throw new Error(`no reel "${reel}" (have ${Object.keys(REELS).join(', ')})`);
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const errors = captureErrors(page);
    const video = `${OUT}/${reel}${tag}.mp4`;
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(FPS), '-i', '-', '-c:v', 'libx264', '-preset', 'fast', '-crf', '23', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', video], { stdio: ['pipe', 'inherit', 'inherit'] });
    const tiles: Buffer[] = [];
    let classId = '';
    for (const scene of scenes) {
      const wanted = scene.classId ?? 'mage';
      if (wanted !== classId) {
        classId = wanted;
        await openGame(page, url, `play=1&training=1&seed=7&debug=1&mute=1&class=${classId}&${flag('query')}`);
        await waitForPlaying(page, { timeout: 180_000 });
// Frames are read off the game canvas right after a step (page.screenshot can stall mid-reel).
        await debug(page, `(() => {
          const game = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0];
          const film = Object.assign(document.createElement('canvas'), { width: 1280, height: 720 });
          const g = film.getContext('2d', { willReadFrequently: true });
          globalThis.__film = async (caption, steps = 2) => {
            await __a.step(steps);
            g.drawImage(game, 0, 0, 1280, 720);
            // #103: the lock reticle is DOM, so it is redrawn here; then the mouse, where a scene moves one.
            const mark = document.querySelector('.lock-reticle');
            const spot = mark && !mark.hidden && /translate\\((-?[\\d.]+)px, (-?[\\d.]+)px\\)/.exec(mark.style.transform);
            if (spot) {
              g.save();
              g.translate(Number(spot[1]), Number(spot[2]));
              g.rotate(Math.PI / 4);
              g.fillStyle = 'rgba(255,190,110,.35)';
              g.fillRect(-9, -9, 18, 18);
              g.strokeStyle = '#ffd36a';
              g.lineWidth = 3;
              g.strokeRect(-9, -9, 18, 18);
              g.restore();
            }
            const c = globalThis.__cursor;
            if (c) {
              const x = c.clientX, y = c.clientY;
              g.beginPath();
              for (const [dx, dy] of [[0, 0], [0, 26], [7, 20], [12, 30], [17, 27], [12, 18], [21, 18]]) g.lineTo(x + dx, y + dy);
              g.closePath();
              g.fillStyle = '#fff';
              g.strokeStyle = '#111';
              g.lineWidth = 2;
              g.fill();
              g.stroke();
              if (c.left > 0) {
                c.left--;
                g.beginPath();
                g.arc(x, y, 30 - c.left, 0, Math.PI * 2);
                g.strokeStyle = '#ffd36a';
                g.lineWidth = 4;
                g.stroke();
                g.font = '600 22px system-ui, sans-serif';
                g.fillStyle = 'rgba(12,14,20,.72)';
                g.fillRect(x + 26, y + 20, g.measureText(c.note).width + 16, 32);
                g.fillStyle = '#ffd36a';
                g.fillText(c.note, x + 34, y + 43);
              }
            }
            g.font = '600 25px system-ui, sans-serif';
            g.fillStyle = 'rgba(12,14,20,.72)';
            g.fillRect(28, 646, g.measureText(caption).width + 36, 48);
            g.fillStyle = '#fff';
            g.fillText(caption, 46, 678);
            return film.toDataURL('image/jpeg', 0.92).slice(23);
          };
        })()`);
        await debug(page, `(async () => { __a.settings.preset('high'); __a.settings.set('graphics.fpsCap', 0); for (const t of ['noCooldowns', 'infiniteFocus', 'godMode', 'freezeDummies']) __a.training.toggle(t, true); __a.training.panel(false); __a.pause(); await __a.step(120); })()`);
      }
      await debug(page, `(async () => {
        __a.training.clear(); __a.training.reset(); __a.elements.clear();
        globalThis.__cursor = null;
        for (const e of __a.hollow.list()) __a.hollow.hit(e.id, 1e9, 1.2);
        // Off whatever the last scene left them standing on; who is still up there is flying.
        await __a.step(40, { render: false });
        if (__a.state().player.pos.y - __a.terrain.heightAt(0, 30) > 3) { ${key('KeyO', true)}; ${key('KeyO', false)}; await __a.step(150, { render: false }); }
        __a.teleport(0, 30); __a.arts.face(Math.PI); __a.clearCamera();
        if (__a.state().tidal > 0) __a.cast('breath');
        await __a.step(200, { render: false });
        __a.vfx.clear(); __a.vfx.matter.clear(); __a.elements.clear(); __a.teleport(0, 30); __a.arts.face(Math.PI);
      })()`);
      const v = (p: [number, number, number]): string => `{ x: ${p[0]}, y: ${p[1]} + __a.terrain.heightAt(0, 30), z: ${p[2]} }`;
      await debug(page, `(async () => { ${scene.setup ?? ''}; ${scene.cam ? `__a.camera(${v(scene.cam[0])}, ${v(scene.cam[1])});` : ''} await __a.step(20); })()`);
      const total = Math.round(scene.seconds * FPS);
      const beats = [...scene.beats];
      const first = Math.round((beats[0]?.[0] ?? 0) * FPS);
      const stills = [0.18, 0.42, 0.75].map((u) => Math.round(first + (total - first) * u));
      const waiting = [...(scene.when ?? [])];
      if (scene.still) {
        // The panel lives in the DOM: photograph the page once and hold it.
        await debug(page, '(async () => { await __a.step(4); })()');
        await page.waitForTimeout(600);
        const jpg = await page.screenshot({ type: 'jpeg', quality: 90, style: '#aurelith-perf { display: none !important; }' });
        await sharp(jpg).toFile(`${OUT}/${reel}-${scene.id}${tag}.jpg`);
        for (let f = 0; f < total; f++) if (!ff.stdin.write(jpg)) await once(ff.stdin, 'drain');
        for (let i = 0; i < 3; i++) tiles.push(await sharp(jpg).resize(640).toBuffer());
        await page.keyboard.keyThen('Escape');
        console.log(`${reel}: ${scene.id} still → ${OUT}/${reel}-${scene.id}${tag}.jpg`);
        continue;
      }
      for (let f = 0; f < total; f++) {
        for (let i = waiting.length - 1; i >= 0; i--) {
          if (!(await debug<boolean>(page, waiting[i][0]))) continue;
          await debug(page, `(() => { ${waiting[i][1]}; })()`);
          if (process.env.SHOWCASE_LOG) console.log(`  ${scene.id}: acted at ${(f / FPS).toFixed(2)} s`);
          waiting.splice(i, 1);
        }
        while (beats.length && beats[0][0] * FPS <= f) await debug(page, `(() => { ${beats.shift()![1]}; })()`);
        const eye = scene.follow?.filter(([t]) => t * FPS <= f).at(-1)?.[1];
        if (eye) await debug(page, `(() => { const p = __a.state().player.pos; __a.camera({ x: p.x + ${eye[0]}, y: p.y + ${eye[1]}, z: p.z + ${eye[2]} }, { x: p.x, y: p.y + 0.95, z: p.z }); })()`);
        const jpg = Buffer.from(await debug<string>(page, `__film(${JSON.stringify(scene.caption)}, ${scene.slow ? 1 : 2})`), 'base64');
        if (!ff.stdin.write(jpg)) await once(ff.stdin, 'drain');
        if (stills.includes(f)) tiles.push(await sharp(jpg).resize(640).toBuffer());
      }
      console.log(`${reel}: ${scene.id} ${total} frames`);
    }
    ff.stdin.end();
    const [code] = (await once(ff, 'close')) as [number];
    if (code !== 0) throw new Error(`ffmpeg exited ${code}`);
    await sharp({ create: { width: 1920, height: 360 * Math.ceil(tiles.length / 3), channels: 3, background: '#000' } })
      .composite(tiles.map((input, i) => ({ input, left: (i % 3) * 640, top: Math.floor(i / 3) * 360 })))
      .jpeg({ quality: 82 })
      .toFile(`${OUT}/${reel}${tag}.jpg`);
    console.log(`${video} · ${OUT}/${reel}${tag}.jpg${errors.length ? ` · CONSOLE ERRORS ${errors.slice(0, 3).join(' | ').slice(0, 600)}` : ''}`);
    await page.close();
  }
} finally {
  await closeBrowser(browser);
  await preview?.stop();
}
process.exit(0);
