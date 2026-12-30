/**
 * Films with sound, for the owner to judge by ear (#153): the real game in real
 * time, captioned, music off, the waiting between scenes cut out.
 *
 *   SOUND_URL=http://127.0.0.1:4171 npx tsx scripts/sound-reel.ts hits|world|skills|greataxe|spear|katana|water|swords|spells|spells2|ultimates|guards|moving|court|swim|swaps|bow|duel|parry|air|combos|thunderstep|lock|dodge|ebb|shield|rain|cleave [1/2 | boulder]
 *
 * Film a long reel in halves, side by side (`1/2`, `2/2`), or only the scenes whose title holds a word.
 *
 * Writes .shots/sound/<reel>.mp4 and prints what was heard in every scene.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, waitForPlaying } from './lib/harness';
import { holding } from './lib/wield';
import { RIVALS } from './lib/rivalPilots';
import { SPELLS } from '../src/game/content';
import { COMBOS } from '../src/training/combos';
import { PLAYSTYLES } from '../src/training/presets';
import type { SpellId } from '../src/game/types';

interface Scene {
  /** The player's own camera instead of a fixed one. */
  follow?: boolean;
  /** The camera runs along beside the hero. */
  chase?: boolean;
  /** Turned with the mouse beforehand to look along this yaw. */
  look?: number;
  title: string;
  note: string;
  /** Wait off camera until this is true in the page. */
  until?: string;
  /** Off camera: the hero at a place, looking along `yaw`. */
  at: [x: number, z: number, yaw: number];
  setup?: string;
  /** On camera: [seconds, what]; `V` is the attack key. */
  beats: [number, string][];
  seconds: number;
  /** Camera beside the hero: metres to the side, behind, up, and how far ahead it looks. */
  cam?: [side: number, back: number, up: number, ahead: number];
}

const reel = process.argv[2] ?? 'hits';
const part = process.argv[3];
const name = `${part ? `${reel}-${part[0]}` : reel}${process.env.REEL_HERO ? `-${process.env.REEL_HERO}` : ''}`;
const url = process.env.SOUND_URL ?? 'http://127.0.0.1:4171';
const arm = (family: string): string => (family === 'runehands' ? "__a.builds.unequip('weapon')" : `__a.builds.armoury('weapon:${family}')`);
const ahead = (kind: string, [x, z, yaw]: Scene['at'], d = 2.3): string => `window.__foe = __a.spawnEnemy('${kind}', ${x + Math.sin(yaw) * d}, ${z + Math.cos(yaw) * d}); __a.hollow.toughen(window.__foe, 5000); __a.hollow.hold(true)`;

const NAMES: Record<string, string> = { katana: 'Katana', longsword: 'Longsword', twinblades: 'Twin blades', greataxe: 'Greataxe', spear: 'Spear', staff: 'Staff', wand: 'Wand', runehands: 'Runehands', bow: 'Bow' };
const OPEN: Scene['at'] = [0, 20, 0];

/** The last blow: up to where the first one threw it, and hardly alive. */
const closeIn = ([, , yaw]: Scene['at']): string => `(() => { const e = __a.hollow.list().find((h) => h.id === window.__foe); if (e) __a.teleport(e.x - ${Math.sin(yaw) * 2.2}, e.z - ${Math.cos(yaw) * 2.2}); __a.arts.face(${yaw}); __a.hollow.toughen(window.__foe, 1); })()`;

function hits(): Scene[] {
  return Object.entries(NAMES).flatMap(([family, title]): Scene[] => {
    const slow = family === 'greataxe' ? 0.5 : 0;
    const blow = (note: string, at: Scene['at'], setup = ''): Scene => ({ title, note, at, setup: `${arm(family === 'katana' ? 'spear' : 'katana')}; ${arm(family)}; ${setup}`, beats: [[0.25, 'V']], seconds: 1.5 + slow });
    return [
      { ...blow(slow ? 'down on the stone floor, then only air' : 'only air', OPEN), beats: [[0.25, 'V'], [1.15 + slow, 'V']], seconds: 2.3 + slow * 2 },
      { ...blow('a Hollow husk: cloth and bone, then the last blow', OPEN, ahead('husk', OPEN)), beats: [[0.25, 'V'], [1.2 + slow, closeIn(OPEN)], [1.25 + slow, 'V']], seconds: 2.7 + slow * 2 },
      blow('a Hollow vanguard: armour', OPEN, ahead('vanguard', OPEN)),
      blow('stone: a pillar', [-23, 32.7, 0], '__a.training.reset()'),
      blow('wood: a tree', [-34.6, 0, -Math.PI / 2], '__a.training.reset()'),
    ];
  });
}

function world(): Scene[] {
  const meadow: Scene['at'] = [20, 30, 0];
  const sand: Scene['at'] = [-64, 850, 0];
  const sea: Scene['at'] = [-64, 886, 0];
  const snow: Scene['at'] = [752, -660, 0];
  const list: Scene[] = [];
  const add = (family: string, note: string, at: Scene['at'], foe = ''): void => {
    list.push({ title: NAMES[family], note, at, // Another weapon first: a string of blows starts over.
      setup: `${arm(family === 'katana' ? 'spear' : 'katana')}; ${arm(family)}; ${foe ? ahead(foe, at) : ''}`, beats: [[0.25, 'V']], seconds: family === 'greataxe' ? 2.1 : 1.6 });
  };
  for (const family of ['katana', 'greataxe', 'staff']) add(family, 'a golem: stone', meadow, 'golem');
  for (const family of ['katana', 'twinblades']) add(family, 'a wisp: hollow air', meadow, 'wisp');
  add('greataxe', 'grass', meadow);
  add('greataxe', 'sand', sand);
  for (const family of ['katana', 'spear', 'greataxe']) add(family, 'water', sea);
  add('greataxe', 'snow', snow);
  return list;
}

function skills(): Scene[] {
  const at: Scene['at'] = [0, 30, Math.PI];
  const foes = (...xz: [number, number][]): string => xz.map(([x, z]) => `__a.training.spawn('sentinel', ${x}, ${z})`).join('; ');
  const one = (title: string, note: string, id: string, z: number, seconds: number, charge = 0, cam?: Scene['cam']): Scene => ({
    title,
    note,
    at,
    setup: `__a.training.reset(); ${holding(id)}; ${foes([0, z], [1.6, z - 1.2])}`,
    beats: [[0.4, id.startsWith('tidal') ? `__a.castTidal(${id.slice(5)})` : `__a.cast('${id}', { target: { x: 0, z: ${z} }${charge ? `, charge: ${charge}` : ''} })`]],
    seconds,
    cam: cam ?? [5.5, 5, 3.4, 7],
  });
  return [
    one('Zoltraak', 'arcane', 'zoltraak', 20, 2.4, 0.2),
    {
      // The key held as in play: only then is the breath of the charge heard.
      ...one('Zoltraak, held and let go', 'arcane, charged', 'zoltraak', 14, 5, 1),
      setup: `__a.training.reset(); __a.settings.set('controls.castMode', 'skillshot'); ${holding('zoltraak')}; __a.loadout.set(0, 'zoltraak'); ${foes([0, 14], [1.6, 12.8])}`,
      beats: [[0.4, '__a.aim.cursor(0, 14)'], [0.5, 'down:KeyQ'], [2.6, 'up:KeyQ']],
    },
    one('Flashcut', 'wind, katana', 'flashcut', 22, 2.4),
    one('Cyclone', 'wind', 'cyclone', 16, 4.6),
    one('Thunderclap', 'storm', 'thunder', 20, 3.2, 0.3),
    one('Chain Lightning', 'storm', 'chainbolt', 21, 2.6),
    one('Water, Third Form', 'water', 'tidal2', 26, 2.8),
    one('Riptide', 'water', 'riptide', 17, 3.8),
    one('Ice Spears', 'frost', 'icespears', 19, 3.8),
    one('Frost Nova', 'frost', 'nova', 27, 3.2),
    one('Wildfire', 'fire', 'wildfire', 21, 3.6),
    one('Starfall', 'fire', 'starfall', 20, 4.2, 0.6),
    one('Boulder', 'stone', 'boulder', 18, 4.6),
    one('Moonfang Crescent', 'light', 'moonfang', 18, 2.8, 0.7),
    one('Dawnmend', 'light', 'mend', 22, 3),
    one('Hollow Purple', 'void', 'purple', 12, 4.8),
  ];
}

/** Every other skill, weapon by weapon: [id, metres to the foe, seconds on film, charge, what happens after]. */
type Art = [id: SpellId, far: number, seconds: number, charge?: number, more?: [number, string][]];
const ARTS: Record<string, { hand: string; arts: Art[] }> = {
  greataxe: { hand: 'greataxe', arts: [['sunfall', 8, 3.4], ['sunrend', 4, 3.2], ['cinderquake', 4, 3.6], ['dayarc', 9, 3.4], ['unbowed', 3, 3.2], ['faultline', 8, 3.4], ['noon', 3, 5.4, 0, [[1.8, 'V'], [3.4, 'V']]], ['risingsun', 14, 7.5]] },
  spear: { hand: 'spear', arts: [['skybolt', 10, 4.4], ['stormpoints', 2.8, 3.6], ['stormlance', 5, 3.2], ['undertow', 8, 3.2], ['icicle', 4, 3.4], ['heron', 7, 3], ['tide6', 3, 2.8], ['tide7', 4, 2.4]] },
  katana: { hand: 'katana', arts: [['thunderstep', 9, 3], ['skyclap', 9, 4.2], ['silence', 6, 4], ['galedraw', 6, 2.6], ['petal', 4, 2.6], ['reed', 2.6, 3.4], ['winteredge', 4, 3], ['eclipsecut', 5, 2.8]] },
  water: { hand: 'katana', arts: [['tide1', 3, 2.2], ['tide2', 3, 2.4], ['tide4', 3, 2.2], ['tide5', 3, 2.8], ['tide8', 4, 3], ['tide9', 5, 2.8], ['tide10', 6, 4.4], ['tide11', 3, 3]] },
  swords: { hand: '', arts: [['shieldrush', 7, 3], ['sunder', 4, 3.2], ['stonebreaker', 2.4, 3], ['verdict', 5, 5.8], ['rally', 3, 3], ['windshear', 7, 2.8], ['swallow', 5, 3], ['wake', 4, 3.4], ['crescendo', 3, 3.4], ['emberbrand', 3, 3], ['hundredfold', 6, 3.8], ['hallow', 3, 3.6]] },
  grand: { hand: 'staff', arts: [['zolgrand', 14, 5]] },
  spells: { hand: 'staff', arts: [['zoltrain', 11, 3.2], ['zolrain', 11, 4], ['beam', 11, 2.8], ['rasengan', 10, 3.4, 0.8], ['cannon', 14, 5.4, 1], ['updraft', 7, 3.2], ['upheaval', 8, 3.4], ['glacier', 7, 3.2], ['bastion', 5, 2.8], ['stormcloud', 9, 5.4]] },
  spells2: { hand: 'staff', arts: [['rainfall', 8, 4.4], ['waterprison', 7, 4], ['gravity', 6, 3.4, 0], ['chains', 8, 3.4], ['zolring', 7, 3.4], ['cloister', 7, 3], ['elsewhere', 8, 2.6], ['lodestone', 7, 3.4], ['recoil', 4, 3]] },
  ultimates: { hand: '', arts: [['dawnbringer', 16, 7.5, 1], ['cleave', 9, 3.6], ['requiem', 9, 7], ['sanctum', 8, 6]] },
};

function arts(group: string): Scene[] {
  const { hand, arts: list } = ARTS[group];
  return list.map(([id, far, seconds, charge, more]): Scene => {
    const z = 30 - far;
    const hands = ['elsewhere', 'lodestone', 'recoil'].includes(id);
    return {
      title: SPELLS[id].name,
      note: hands ? 'Runehands' : (NAMES[hand] ?? ''),
      at: [0, 30, Math.PI],
      setup: `__a.training.reset(); ${hands ? arm('runehands') : hand ? arm(hand) : holding(id)}; __a.training.spawn('sentinel', 0, ${z}); __a.training.spawn('sentinel', 1.5, ${z - 0.9})`,
      // Three of the ultimates only leave by their own key.
      beats: ['risingsun', 'requiem', 'sanctum', 'zolgrand'].includes(id) ? [[0.35, `__a.ultimate.set('${id}'); __a.ultimate.fill(); __a.aim.cursor(0, ${z})`], [0.4, '__a.ultimate.cast()']] : [[0.4, `__a.cast('${id}', { target: { x: 0, z: ${z} }${charge !== undefined ? `, charge: ${charge}` : ''} })`], ...(more ?? [])],
      seconds,
      cam: id === 'verdict' ? [6, 7, 2.6, 5] : far < 6 ? [5, 3, 2.5, 3.5] : [6, 5, 3.4, 6.5],
    };
  });
}

/** Zoltraak and its kin on the run: real keys, the player's own camera. */
function moving(): Scene[] {
  const setup = `__a.training.reset(); ${arm('staff')}; __a.settings.set('controls.castMode', 'skillshot'); __a.training.toggle('noCooldowns', true); __a.training.toggle('infiniteFocus', true); ['zoltraak','zoltrain','zolrain'].forEach((id, i) => __a.loadout.set(i, id)); __a.ultimate.set('zolgrand'); __a.ultimate.fill(); __a.training.spawn('sentinel', 0, 12); __a.training.spawn('sentinel', 2.2, 11); __a.training.spawn('sentinel', -2.2, 11)`;
  const aim = '__a.aim.cursor(0, 12)';
  const press = (t: number, key: string, held = 0.07): [number, string][] => [[t - 0.03, aim], [t, `down:${key}`], [t + held - 0.02, aim], [t + held, `up:${key}`]];
  const beats = (...list: [number, string][][]): [number, string][] => list.flat().sort((a, b) => a[0] - b[0]);
  const run = (key: string, from: number, to: number): [number, string][] => [[from, `down:${key}`], [to, `up:${key}`]];
  const jump = (t: number): [number, string][] => run('Space', t, t + 0.12);
  const scene = (title: string, note: string, x: number, seconds: number, ...list: [number, string][][]): Scene => ({ title, note, at: [x, 30, Math.PI], setup, beats: beats(...list), seconds, follow: true });
  return [
    scene('Zoltraak', 'taps while running', -6, 5, run('KeyD', 0.3, 2.5), run('KeyA', 2.55, 4.5), press(0.9, 'KeyQ'), press(1.5, 'KeyQ'), press(2.1, 'KeyQ'), press(3, 'KeyQ'), press(3.7, 'KeyQ')),
    scene('Zoltraak', 'jump, double jump', 5, 4.4, run('KeyA', 0.3, 3.8), jump(0.7), press(0.95, 'KeyQ'), jump(2), jump(2.35), press(2.6, 'KeyQ')),
    scene('Zoltraak, long range', 'held while running', -6, 5, run('KeyD', 0.3, 4.4), press(0.7, 'KeyQ', 2)),
    scene('Zoltraak, long range', 'let go in the air', 6, 5, run('KeyA', 0.3, 4), press(0.6, 'KeyQ', 1.95), jump(2.25)),
    scene('Zoltraak: Barrage', 'running, then jumping', -7, 6, run('KeyD', 0.3, 5.4), press(0.8, 'KeyE'), jump(3), press(3.15, 'KeyE')),
    scene('Zoltraak: Skyfall', 'running, then jumping', 7, 6.6, run('KeyA', 0.3, 5.6), press(0.8, 'KeyR'), jump(3.3), press(3.45, 'KeyR')),
    scene('Zoltraak: Grand Circle', 'the Ultimate: running, stands to cast, runs on', -4, 6.4, run('KeyD', 0.3, 6), press(1, 'KeyT'), [[1.7, 'click:0,12']]),
    scene('Zoltraak: Grand Circle', 'in a double jump: hangs in the air to cast', 5, 6.4, run('KeyA', 0.3, 6), press(0.6, 'KeyT'), jump(1.2), jump(1.55), [[1.75, 'click:0,12']]),
  ];
}

/** #82: a duel from each side with the HUD and the game's own camera, down to the summary; the player's side is played by the weaving script. */
function duel(): Scene[] {
  const rules = "for (const rule of ['godMode', 'infiniteFocus', 'noCooldowns']) __a.training.toggle(rule, false); __a.training.panel(false)";
  const bout = (title: string, mine: string, theirs: string, seed: number): Scene => ({
    title: '', note: title, at: [0, 13, Math.PI], follow: true, seconds: 46,
    setup: `${rules}; __a.training.playstyle('${mine}'); __a.rival.pilot((${RIVALS.weave})(${seed}))`,
    beats: [[0.2, `__a.rival.start('${theirs}', 'middle')`], [4, "document.querySelector('.sr-cap').innerHTML = ''"]],
  });
  return [bout('You: katana. The rival: staff.', 'thunder', 'plain', 1), bout('You: staff. The rival: katana.', 'plain', 'thunder', 2)];
}

/** #216: what a parry is good for: against another katana, then against a mage. */
function parry(): Scene[] {
  // Parry needs a shield (#221): The Oathkeeper, whose answer is Toll, then Verdict or Sunder.
  const rules = "for (const rule of ['godMode', 'infiniteFocus', 'noCooldowns']) __a.training.toggle(rule, false); __a.training.panel(false); __a.rival.pilot(null); __a.rival.stop()";
  const bout = (title: string, note: string, theirs: string, seconds: number, list: [string, number, string[]][]): Scene => ({
    title, note, at: [0, 13, Math.PI], follow: true, seconds, until: "__a.rival.state().phase === 'fight'",
    setup: `${rules}; __a.training.toggle('infiniteFocus', true); __a.training.playstyle('oath'); await __a.rival.start('${theirs}', 'middle'); __a.rival.force({ idle: true, drill: 'stand' })`,
    beats: [[0.1, `__a.rival.pilot((${RIVALS.parry})(${JSON.stringify(list)}))`]],
  });
  return [
    bout('Parry (F), against a katana', 'met just in time, whoever struck is stunned', 'thunder', 15, [['flashcut', 5, ['toll', 'verdict']], ['flashcut', 5, ['shieldrush', 'sunder']]]),
    bout('Parry (F), against the mage', 'the shot goes back', 'plain', 13, [['zoltraak', 7, ['shieldrush', 'toll']], ['zoltraak', 7, ['verdict', 'sunder']]]),
  ];
}

/** #210: every combo of every playstyle on a rival who stands, by the player the check uses; the keys are in the caption. */
function combos(): Scene[] {
  const rules = "for (const rule of ['godMode', 'infiniteFocus', 'noCooldowns']) __a.training.toggle(rule, false); __a.training.panel(false)";
  return PLAYSTYLES.flatMap((style) => (COMBOS[style.id] ?? []).map((combo): Scene => {
    const letters = combo.keys.map((key) => (key === 'basic' ? 'V' : 'QER12'[(style.skills as readonly string[]).indexOf(key)]));
    const from = ['staff', 'bow', 'wand'].includes(style.family) ? 9 : 5.5;
    return {
      title: `${style.name}: ${combo.name}`, note: letters.join(' › '), at: [0, 13, Math.PI], follow: true, seconds: 5.4,
      setup: `${rules}; __a.rival.stop(); __a.training.playstyle('${style.id}'); await __a.rival.start('${style.id === 'plain' ? 'oath' : 'plain'}', 'middle'); __a.rival.force({ idle: true, drill: 'stand' })`,
      until: "__a.rival.state().phase === 'fight'",
      beats: [[0.1, `__a.rival.pilot((${RIVALS.combo})(${JSON.stringify(combo.keys)}, ${from}, 0.4))`], [5.2, '__a.rival.pilot(null)']],
    };
  }));
}

/** #257: Cleave as one straight slash, from its caster and from in front of it, and the free line of the Grounds. */
function cleave(): Scene[] {
  const set = (foes: string, free = false): string => `__a.training.reset(); __a.training.clear(); __a.training.panel(false); __a.training.toggle('freezeDummies', true); __a.training.toggle('freeCleave', ${free}); __a.training.playstyle('thunder'); __a.ultimate.set('cleave'); __a.ultimate.fill(); ${foes}`;
  const foe = (x: number, z: number): string => `__a.training.spawn('sentinel', ${x}, ${z});`;
  const key: [number, string][] = [[0.3, 'down:KeyT'], [0.36, 'up:KeyT']];
  const mine = { at: [0, 30, Math.PI] as Scene['at'], look: Math.PI, follow: true };
  return [
    { ...mine, title: 'Level', note: 'T, then draw: 2 s. It can be jumped', setup: set(`${foe(-3, 17)} ${foe(0, 16)} ${foe(3, 17)}`), beats: [...key, [0.7, 'draw:450,330,300,950,300']], seconds: 4 },
    { ...mine, title: 'Upright', note: 'one step to the side is enough', setup: set(`${foe(0, 17)} ${foe(2.4, 17)}`), beats: [...key, [0.7, 'draw:450,640,90,640,470']], seconds: 4 },
    { title: 'Seen from in front', note: 'the line hangs half a second, then it comes', at: [0, 30, Math.PI], look: Math.PI, setup: set(''), beats: [...key, [0.7, 'draw:450,330,420,950,240']], seconds: 3.6, cam: [2.2, -13, 1.7, 1] },
    { ...mine, title: 'Freehand Cleave', note: 'only in the Training Grounds: any line, at once', setup: set(`${foe(-3, 17)} ${foe(3, 17)}`, true), beats: [...key, [0.7, 'draw:1500,330,240,470,400,600,220,730,400,860,220,960,360']], seconds: 5 },
    { ...mine, title: 'Tilted, through trees', note: 'it cuts what it passes', setup: set("__a.training.prefab('trees');"), beats: [...key, [0.7, 'draw:450,320,400,960,220']], seconds: 5 },
  ];
}

/** #216: up on the wind and down on somebody, each strike by itself, then in a row. */
function air(): Scene[] {
  const at: Scene['at'] = [0, 30, Math.PI];
  const foes = (...xz: [number, number][]): string => `__a.training.reset(); __a.training.toggle('freezeDummies', true); __a.training.toggle('infiniteFocus', true); __a.training.playstyle('thunder'); ${xz.map(([x, z]) => `__a.training.spawn('sentinel', ${x}, ${z})`).join('; ')}`;
  const cast = (t: number, id: string, z: number, x = 0): [number, string] => [t, `__a.cast('${id}', { target: { x: ${x}, z: ${z} } })`];
  const down = (id: SpellId, note: string, z: number): Scene => ({ title: `Skyward, ${SPELLS[id].name}`, note, at, setup: foes([0, z]), beats: [cast(0.4, 'skyward', z), cast(1.05, id, z)], seconds: 2.7, cam: [8.5, 2, 3, 4] });
  return [
    { title: 'Skyward', note: 'straight up, and a moment at the top', at, setup: foes(), beats: [cast(0.4, 'skyward', 24)], seconds: 2.4, cam: [6.5, 3, 2.6, 1] },
    { title: 'Skyward', note: 'with W: ten degrees forward', at, look: Math.PI, setup: foes(), beats: [[0.2, 'down:KeyW'], cast(0.6, 'skyward', 24), [1.7, 'up:KeyW']], seconds: 2.6, cam: [9, 0, 2.8, 5] },
    down('thunderstep', 'down as lightning, and a short stun', 24),
    down('flashcut', 'one long cut down', 21),
    down('petal', 'over them, and behind', 24),
    down('skyclap', 'no leap: it falls at once', 23),
    { title: 'All of it', note: 'Skyward, Thunderstep, Skyclap, Silence', at, setup: foes([0, 24], [1.7, 23.4], [-1.7, 23.4]), beats: [cast(0.4, 'skyward', 24), cast(1.0, 'thunderstep', 24), cast(1.75, 'skyclap', 24), cast(2.9, 'silence', 24)], seconds: 5, cam: [9, 3, 3.4, 5] },
  ];
}

/** #219 to #221: the lock that turns the camera in a duel, the words of a resting skill, held guards, the whole Barrage. */
function lock(): Scene[] {
  const rules = "for (const rule of ['godMode', 'infiniteFocus', 'noCooldowns']) __a.training.toggle(rule, false); __a.training.panel(false); __a.rival.pilot(null); __a.rival.stop()";
  const duel = (mine: string, theirs: string, drill: string | null): string => `${rules}; __a.training.playstyle('${mine}'); await __a.rival.start('${theirs}', 'middle'); ${drill ? `__a.rival.force({ idle: true, drill: '${drill}' })` : ''}`;
  const base = { at: [0, 13, Math.PI] as Scene['at'], follow: true, until: "__a.rival.state().phase === 'fight'" };
  const me = '__a.rival.state().player';
  const shot = (t: number, art: string, hold = 0.05): [number, string] => [t, `__a.rival.force({ press: '${art}', hold: ${hold} })`];
  if (reel === 'seen') {
    // #223: what a hit looks like on a hero, and what a miss does.
    const at = (t: number, art: string): [number, string] => [t, `__a.cast('${art}', { target: __a.rival.state().rival, charge: 1 })`];
    const past = (t: number, art: string): [number, string] => [t, `(() => { const p = ${me}; __a.cast('${art}', { target: { x: p.x + 20, z: p.z }, charge: 1 }); })()`];
    const one = (art: SpellId, style: string, seconds = 2.2, note = ''): Scene => ({ ...base, title: SPELLS[art].name, note, setup: duel(style, 'plain', 'stand'), beats: [at(0.4, art)], seconds });
    return [
      one('flashcut', 'thunder'),
      { ...base, title: 'Flashcut', note: 'past them: nothing', setup: duel('thunder', 'plain', 'stand'), beats: [past(0.4, 'flashcut')], seconds: 1.8 },
      { ...one('thunderstep', 'thunder', 3), beats: [at(0.4, 'flashcut'), at(1.5, 'thunderstep')] }, one('skybolt', 'rainspear', 2.6), one('skyclap', 'thunder', 2.8), one('zoltraak', 'plain'), one('swallow', 'thousand'),
      { ...base, title: 'Plain blows', note: 'left click', setup: duel('thunder', 'plain', 'stand'), beats: [at(0.2, 'thunderstep'), [1, 'V'], [1.6, 'V'], [2.2, 'V']], seconds: 3.2 },
      { ...base, title: 'Being hit', note: 'one\'s own hero, in red', setup: duel('thunder', 'thunder', 'stand'), beats: [shot(0.4, 'flashcut')], seconds: 2.2 },
    ];
  }
  const duelOf = duel;
  if (reel === 'palms') {
    // #225: Lodestone and Recoil against a hero, and a rival who has them.
    const at = (t: number, art: string): [number, string] => [t, `__a.cast('${art}', { target: __a.rival.state().rival.pos, charge: 1 })`];
    const duel = (mine: string, theirs: string, drill: string): string => `__a.training.toggle('solidWorld', true); ${duelOf(mine, theirs, drill)}`;
    return [
      { ...base, title: 'Lodestone', note: 'they can walk out of it: a drag, no stun', setup: duel('infinite', 'plain', 'sidestep'), beats: [at(0.4, 'lodestone')], seconds: 4.6 },
      { ...base, title: 'Lodestone, then Recoil', note: 'drawn in, thrown off farther than before', setup: duel('infinite', 'plain', 'stand'), beats: [at(0.4, 'lodestone'), at(2.4, 'elsewhere'), at(3.1, 'recoil')], seconds: 5 },
      { ...base, title: 'The rival’s Recoil', note: 'new: a bare-handed rival uses it', setup: duel('thunder', 'infinite', 'stand'), beats: [at(0.4, 'thunderstep'), shot(1.3, 'recoil')], seconds: 3.4 },
      { ...base, title: 'Skyclap', note: 'the world does not break', setup: duel('thunder', 'plain', 'stand'), beats: [at(0.4, 'skyclap')], seconds: 2.8 },
      { ...base, title: 'The rival’s Elsewhere', note: 'and steps behind you', setup: duel('thunder', 'infinite', 'stand'), beats: [shot(0.5, 'elsewhere'), shot(1.3, 'recoil')], seconds: 3.4 },
    ];
  }
  if (reel === 'trouble') {
    // #224, #227: what holds a hero is told at once, and what each of them has stands over their head and on their body.
    const at = (t: number, art: string): [number, string] => [t, `__a.cast('${art}', { target: __a.rival.state().rival, charge: 1 })`];
    const foe = "__a.state().enemies.find((e) => e.kind === 'fighter').id";
    const on = (title: string, status: string): Scene => ({ ...base, title, note: 'on both', setup: duel('thunder', 'plain', 'stand'), beats: [at(0.1, 'thunderstep'), [0.8, `__a.elements.status(${foe}, '${status}'); __a.elements.status('hero', '${status}')`]], seconds: 2.4 });
    return [
      { ...base, title: 'Stunned', note: 'in the middle of Skyclap', setup: duel('thunder', 'plain', 'stand'), beats: [at(0.3, 'skyclap'), [0.4, '__a.guards.stunHero(1.1)'], [0.8, 'down:KeyE'], [0.86, 'up:KeyE']], seconds: 2.4 },
      { ...base, title: 'Interrupted', note: 'the skill that was lost blinks', setup: duel('thunder', 'plain', 'stand'), beats: [shot(0.3, 'zoltraak'), at(0.33, 'skyclap')], seconds: 2.2 },
      { ...base, title: 'Rooted', note: 'a rune circle closes', setup: duel('thunder', 'plain', 'stand'), beats: [shot(0.2, 'zoltraak'), shot(0.8, 'zoltraak'), shot(1.4, 'zoltraak'), shot(2.1, 'zolring'), [3.0, 'down:KeyD'], [3.6, 'up:KeyD']], seconds: 4.4 },
      on('Burning', 'burning'), on('Chilled', 'chilled'), on('Charged', 'charged'), on('Soaked', 'soaked'),
      { ...base, title: 'What helps', note: 'in gold', setup: duel('thunder', 'plain', 'stand'), beats: [at(0.1, 'corona'), shot(0.4, 'cloister')], seconds: 2.6 },
    ];
  }
  if (reel === 'dodge') {
    // #258, #259: a perfect dodge slows only whoever struck; what an interruption costs.
    const cast = (t: number, art: string, before = ''): [number, string] => [t, `${before} __a.cast('${art}', { target: __a.rival.state().rival.pos, charge: 0 })`];
    const run = (key: string, from: number, to: number): [number, string][] => [[from, `down:${key}`], [to, `up:${key}`]];
    const aside = '__a.rival.force({ evade: true });';
    const beats = (...list: [number, string][][]): [number, string][] => list.flat().sort((a, b) => a[0] - b[0]);
    return [
      { ...base, title: 'The katana dodges your Zoltraak', note: 'only you are slowed, for 0.6 s; its next blow is sharper', setup: duel('plain', 'thunder', 'stand'), beats: beats(run('KeyD', 0.2, 2.6), [cast(0.8, 'zoltraak', aside), shot(1.0, 'flashcut')]), seconds: 3.4 },
      { ...base, title: 'You dodge its Flashcut', note: 'only the katana is slowed; you run on', setup: duel('plain', 'thunder', 'stand'), beats: beats([shot(0.6, 'flashcut'), [0.9, '__a.verbs.dodge(1, 0)'], cast(1.25, 'zoltraak'), cast(1.7, 'zoltraak')], run('KeyD', 0.95, 2.4)), seconds: 3.2 },
      { ...base, title: 'Struck in the wind-up', note: 'Skyclap: a third of the cooldown is left, the Focus is back', setup: duel('thunder', 'plain', 'stand'), beats: [cast(0.4, 'skyclap'), [0.52, '__a.guards.stunHero(0.7)']], seconds: 2.6 },
      { ...base, title: 'Mage against katana', note: 'a fight as it comes', setup: duel('plain', 'thunder', null), beats: [[0.1, `__a.rival.pilot((${RIVALS.weave})(3))`]], seconds: 18 },
    ];
  }
  if (reel === 'ebb') {
    const cast = (t: number, art: string, dz = -20): [number, string] => [t, `(() => { const p = ${me}; __a.cast('${art}', { target: { x: p.x, z: p.z + (${dz}) }, charge: 1 }); })()`];
    return [
      { ...base, title: 'Locked, and the right button held', note: 'look around freely; let go and the view comes back to them', setup: duel('thunder', 'plain', 'stand'), beats: [[0.5, 'drag:-330,0,900'], [2.8, 'drag:300,-60,900']], seconds: 5 },
      { ...base, title: 'Ebbstep (F)', note: 'straight back, untouchable for a moment', setup: duel('thunder', 'thunder', 'stand'), beats: [cast(0.3, 'flashcut'), [1.3, 'down:KeyF'], [1.35, 'up:KeyF']], seconds: 2.6 },
      { ...base, title: 'Ebbstep in a combo', note: 'Flashcut, V, Ebbstep, Thunderstep, Silence', setup: duel('thunder', 'plain', 'stand'), beats: [cast(0.3, 'flashcut'), [1.2, 'V'], [1.65, 'down:KeyF'], [1.7, 'up:KeyF'], [2.05, `__a.cast('thunderstep', { target: __a.rival.state().rival, charge: 1 })`], [2.75, `__a.cast('silence', { target: __a.rival.state().rival, charge: 1 })`]], seconds: 4.4 },
      { ...base, title: 'Twin longswords', note: 'Swallow Chain, Ebbstep, Crescendo', setup: duel('thousand', 'plain', 'stand'), beats: [cast(0.3, 'swallow'), [0.95, 'down:KeyF'], [1, 'up:KeyF'], [1.35, `__a.cast('swallow', { target: __a.rival.state().rival, charge: 1 })`], [1.9, `__a.cast('crescendo', { target: __a.rival.state().rival, charge: 1 })`]], seconds: 4 },
      { ...base, title: 'Stillwater', note: 'Gale Draw is cut out of the air', setup: duel('thunder', 'last-word', 'stand').replace("__a.training.playstyle('thunder');", "__a.training.playstyle('thunder'); __a.loadout.set(2, 'stillwater');"), beats: [shot(0.4, 'galedraw'), [0.55, "__a.cast('stillwater')"]], seconds: 2.4 },
      { ...base, title: 'Stillwater', note: 'a dash is met, and thrown back', setup: duel('thunder', 'thunder', 'stand').replace("__a.training.playstyle('thunder');", "__a.training.playstyle('thunder'); __a.loadout.set(2, 'stillwater');"), beats: [shot(0.4, 'flashcut'), [0.45, "__a.cast('stillwater')"]], seconds: 2.6 },
      { ...base, title: 'Rune Mirror, bigger', note: 'held (F)', setup: duel('plain', 'plain', 'stand'), beats: [[0.1, 'down:KeyF'], shot(0.8, 'zoltraak'), shot(1.6, 'zoltraak'), [2.3, 'up:KeyF']], seconds: 3 },
    ];
  }
  return [
    { ...base, title: 'Locked: the camera turns with them', note: 'katana against katana', setup: duel('thunder', 'thunder', null), beats: [[0.1, `__a.rival.pilot((${RIVALS.weave})(3))`]], seconds: 20 },
    { ...base, title: 'A resting skill says so', note: 'Flashcut (Q), then Q again', setup: duel('thunder', 'plain', 'stand'), beats: [[0.3, "__a.cast('flashcut', { target: { x: 0, z: -20 }, charge: 1 })"], [1.6, 'down:KeyQ'], [1.7, 'up:KeyQ'], [2.6, 'down:KeyQ'], [2.7, 'up:KeyQ']], seconds: 3.8 },
    { ...base, title: 'Rune Mirror, held (F)', note: 'held it stops shots; raised just in time it sends one back', setup: duel('plain', 'plain', 'stand'), beats: [[0.1, 'down:KeyF'], shot(0.7, 'zoltraak'), shot(1.5, 'zoltraak'), [2.2, 'up:KeyF'], shot(4.4, 'zoltraak'), [4.42, 'down:KeyF'], [5, 'up:KeyF']], seconds: 5.8 },
    { ...base, title: 'Parry (F)', note: 'easier to time, ready again soon', setup: duel('thunder', 'thunder', 'stand'), beats: [[0.1, `__a.rival.pilot((${RIVALS.parry})(${JSON.stringify([['flashcut', 6, ['silence']]])}))`]], seconds: 5 },
    { ...base, title: 'Barrage, twice (E)', note: 'always its whole length, the cursor right in front', setup: duel('plain', 'thunder', 'stand'), beats: [[0.3, `(() => { const p = ${me}; __a.cast('zoltrain', { target: { x: p.x, z: p.z - 3 } }); })()`], [1.8, `(() => { const p = ${me}; __a.cast('zoltrain', { target: { x: p.x, z: p.z - 3 } }); })()`]], seconds: 4 },
    { ...base, title: 'Thunderstep into a Cloister', note: 'striking the shield makes it ready again', setup: duel('thunder', 'plain', 'stand'), beats: [shot(0.1, 'cloister'), [1.4, `(() => { const p = ${me}; __a.cast('thunderstep', { target: { x: p.x, z: p.z - 20 }, charge: 1 }); })()`], [3, `(() => { const p = ${me}; __a.cast('thunderstep', { target: { x: p.x, z: p.z + (Math.abs(p.z) > 0 ? -20 : 20) }, charge: 1 }); })()`]], seconds: 4.4 },
  ];
}

/** #221: the shield as a second weapon, and the guards of spear, bow, longsword and greataxe. */
function shield(): Scene[] {
  const at: Scene['at'] = [0, 30, Math.PI];
  const cam: Scene['cam'] = [6.4, -2.4, 2.7, 3];
  const still = (style: string, ...foes: [number, number][]): string => `__a.training.reset(); __a.training.toggle('freezeDummies', true); __a.training.playstyle('${style}'); ${foes.map(([x, z]) => `__a.training.spawn('sentinel', ${x}, ${z})`).join('; ')}; __a.stance.force('ready', true)`;
  const striker = (style: string, z = 27.6): string => `__a.training.reset(); __a.training.playstyle('${style}'); __a.training.toggle('freezeDummies', false); window.__foe = __a.training.spawn('striker', 0, ${z})[0]`;
  const cast = (t: number, id: string, z = 20): [number, string] => [t, `__a.cast('${id}', { target: { x: 0, z: ${z} }, charge: 1 })`];
  const guard = (id: string, before: number): [number, string] => [0, `guard:${before}:__a.cast('${id}', { target: { x: 0, z: 27 } })`];
  const duel = (mine: string, theirs: string): string => `__a.training.panel(false); __a.rival.pilot(null); __a.rival.stop(); __a.training.playstyle('${mine}'); await __a.rival.start('${theirs}', 'middle'); __a.rival.force({ idle: true, drill: 'stand' })`;
  const inDuel = { at: [0, 13, Math.PI] as Scene['at'], follow: true, until: "__a.rival.state().phase === 'fight'" };
  const shot = (t: number, art: string): [number, string] => [t, `__a.rival.force({ press: '${art}', hold: 0.05 })`];
  const at_ = (t: number, art: string): [number, string] => [t, `__a.cast('${art}', { target: __a.rival.state().rival, charge: 1 })`];
  return [
    { title: 'Sunwheel', note: 'out through them, and back through them', at, setup: still('thrownsun', [0, 26], [0.5, 23], [-0.4, 20]), beats: [cast(0.4, 'sunwheel', 16)], seconds: 2.6, cam: [8, -5, 3.2, 6] },
    { title: 'Toll', note: 'everyone near is stunned', at, setup: still('oath', [0, 27.4], [2.8, 28], [-2.8, 28]), beats: [cast(0.4, 'toll', 27)], seconds: 2.8, cam: [5.2, 4.2, 3, 0.6] },
    { title: 'Parry', note: 'held; met just in time, whoever struck is stunned', at, setup: striker('oath'), beats: [guard('parry', 0.14)], seconds: 2.4, cam: [4.4, 2, 2.1, 1.8] },
    { title: 'Tower Guard', note: 'let go, and it throws them off', at, setup: striker('thrownsun'), beats: [guard('tower', 0.5), [1.3, "__a.cast('tower')"]], seconds: 2.8, cam: [5.4, 0, 2.3, 1.8] },
    { title: 'Breakwater', note: 'the spear: turned, and washed back', at, setup: striker('rainspear'), beats: [guard('breakwater', 0.14)], seconds: 2.4, cam: [6, -1, 2.4, 2] },
    { title: 'Featherstep', note: 'the bow: one hop back, one arrow left behind', at, setup: striker('skyhunter'), beats: [guard('featherstep', 0.14)], seconds: 2.4, cam: [7, -1, 2.4, 0] },
    { ...inDuel, title: 'Shield Rush, Toll, Verdict, Sunder', note: 'The Oathkeeper', setup: duel('oath', 'plain'), beats: [at_(0.3, 'shieldrush'), at_(1.35, 'toll'), at_(2.35, 'verdict'), at_(3.3, 'sunder')], seconds: 5.2 },
    { ...inDuel, title: 'Parry, held (F)', note: 'it stops shots from the front', setup: duel('oath', 'plain'), beats: [[0.1, 'down:KeyF'], shot(0.35, 'zoltraak'), [1.7, 'up:KeyF']], seconds: 2.4 },
    { ...inDuel, title: 'Sunwheel against arrows', note: 'knocked out of the air', setup: duel('thrownsun', 'skyhunter'), beats: [shot(0.3, 'fivefold'), at_(0.42, 'sunwheel')], seconds: 2.6 },
    { title: 'A wand and a shield', note: 'Parry, then Toll', at, setup: `__a.training.reset(); __a.training.toggle('freezeDummies', true); __a.training.pair('wand', 'shield'); __a.loadout.set(3, 'toll'); __a.training.spawn('sentinel', 0, 27.6)`, beats: [cast(0.3, 'parry', 27), cast(2.2, 'toll', 27)], seconds: 4, cam: [4.6, -2.6, 2.3, 1.2] },
  ];
}

/** #214: where Thunderstep ends, from near and from far, and what can follow; `REEL_NOTE` says which version this is. */
function thunderstep(): Scene[] {
  const at: Scene['at'] = [0, 30, Math.PI];
  const version = process.env.REEL_NOTE ?? '';
  const foe = (z: number): string => `__a.training.reset(); __a.training.toggle('freezeDummies', true); __a.training.playstyle('thunder'); __a.training.spawn('sentinel', 0, ${z}); __a.stance.force('ready', true)`;
  const cast = (t: number, id: string, z: number): [number, string] => [t, `__a.cast('${id}', { target: { x: 0, z: ${z} } })`];
  const cam: Scene['cam'] = [8.5, -4, 3, 4];
  return [
    { title: version, note: 'enemy 3 m away', at, setup: foe(27), beats: [cast(0.5, 'thunderstep', 27)], seconds: 2.4, cam },
    { title: version, note: 'enemy 5.5 m away', at, setup: foe(24.5), beats: [cast(0.5, 'thunderstep', 24.5)], seconds: 2.4, cam },
    { title: version, note: 'Thunderstep, then a plain attack (V) during the stun', at, setup: foe(27), beats: [cast(0.5, 'thunderstep', 27), [1.0, "__a.aim.cursor(0, 27); __a.verbs.lock?.()"], [1.05, 'V']], seconds: 3, cam },
  ];
}

/** #213: every weapon on the run: from the side out, about, and on past the camera. `REEL_HERO` picks who. */
function run(): Scene[] {
  const hold = (key: string, from: number, to: number): [number, string][] => [[from, `down:${key}`], [to, `up:${key}`]];
  return Object.entries(NAMES).map(([family, title]): Scene => ({
    title, note: 'run, turn, jump, stop, strike', at: [7, 30, -Math.PI / 2], seconds: 6.2, chase: true,
    setup: `__a.training.reset(); ${arm(family)}; ${family === 'longsword' ? "__a.builds.armoury('offhand:shield')" : ''}; __a.stance.force('ready', true)`,
    beats: [...hold('KeyA', 0.3, 2), ...hold('KeyD', 2.02, 4.5), ...hold('Space', 3.1, 3.2), [5.2, 'V'] as [number, string]].sort((a, b) => (a[0] as number) - (b[0] as number)) as [number, string][],
  }));
}

/** Guards, each put up as a Striker's blow comes down. */
function guards(): Scene[] {
  const list: [SpellId, string, number][] = [['ebb', 'katana', 0.13], ['parry', 'longsword', 0.13], ['unbowed', 'greataxe', 0.3], ['breakwater', 'spear', 0.13], ['tower', 'longsword', 0.3], ['oath', 'longsword', 0.3], ['stillwater', 'katana', 0.3], ['rime', 'spear', 0.3], ['mirror', 'staff', 0.3], ['lattice', 'staff', 0.4], ['cloister', 'staff', 0.4], ['veil', 'staff', 0.5]];
  return list.map(([id, hand, before]): Scene => ({
    title: SPELLS[id].name,
    note: `${NAMES[hand]}, against a heavy blow`,
    at: [0, 30, Math.PI],
    setup: `__a.training.reset(); ${arm(hand)}; ${hand === 'longsword' ? "__a.builds.armoury('offhand:shield')" : ''}; __a.training.toggle('freezeDummies', false); window.__foe = __a.training.spawn('striker', 0, 27.6)[0]`,
    beats: [[0, `guard:${before}:__a.cast('${id}', { target: { x: 0, z: 27 } })`]],
    seconds: 2.2,
    cam: [4.4, 2, 2.1, 1.8],
  }));
}

/** The Hollow Court: the whole entrance, then the fight, with the HUD and the game's own camera. */
function court(): Scene[] {
  const aim = "(() => { const e = __a.state().enemies.find((f) => f.kind === 'warden'); if (e) __a.aim.cursor(e.pos.x, e.pos.z); })()";
  const press = (t: number, key: string, held = 0.07): [number, string][] => [[t - 0.03, aim], [t, `down:${key}`], [t + held, `up:${key}`]];
  const run = (key: string, from: number, to: number): [number, string][] => [[from, `down:${key}`], [to, `up:${key}`]];
  const beats = (...list: [number, string][][]): [number, string][] => list.flat().sort((a, b) => a[0] - b[0]);
  return [
    {
      title: '', note: '', at: [0, -40, Math.PI], follow: true, seconds: 51,
      setup: `${arm('staff')}; __a.settings.set('controls.castMode', 'quick'); ['zoltraak','zoltrain','beam'].forEach((id, i) => __a.loadout.set(i, id)); __a.ultimate.set('zolgrand')`,
      beats: beats([[0.2, '__a.boss.begin(); __a.boss.tough(14)']], run('KeyW', 18.7, 19.9), press(19.6, 'KeyQ'), run('KeyD', 20.1, 22.5), press(20.9, 'KeyQ'), press(21.9, 'KeyE'), run('KeyA', 22.9, 25.3), press(23.7, 'KeyQ'), [[25.7, '__a.boss.wound(0.6)']], run('KeyD', 26.3, 28.7), press(27.5, 'KeyE'), run('KeyS', 29.1, 30.7), press(30.3, 'KeyQ'), run('KeyA', 31.1, 33.5), press(32.3, 'KeyR'), [[33.7, '__a.boss.wound(0.3)']], run('KeyD', 34.3, 36.7), press(35.7, 'KeyQ'), [[36.3, '__a.ultimate.fill()']], run('Space', 37.1, 37.22), run('Space', 37.45, 37.57), press(37.7, 'KeyT'), run('KeyA', 41.3, 43.3), [[43.8, '__a.boss.slay()']]),
    },
  ];
}

/** In the sea (#153): the player's own camera and keys: in, along the surf, swimming, a dive, a leap, off the pier, and out again. */
function swim(): Scene[] {
  const run = (key: string, from: number, to: number): [number, string][] => [[from, `down:${key}`], [to, `up:${key}`]];
  const scene = (title: string, note: string, at: Scene['at'], seconds: number, ...list: [number, string][][]): Scene => ({ title, note, at, seconds, follow: true, look: at[2], beats: list.flat().sort((a, b) => a[0] - b[0]) });
  const curls = (stage: number): string => `(() => { const s = __a.water.state().surf; return s.curl > 0.8 && Math.abs(s.stage - ${stage}) < 0.05; })()`;
  return [
    scene('Into the sea', 'running in, wading', [-70, 870, 0], 6.2, run('KeyW', 0.3, 6.2)),
    { ...scene('A wave that curls', 'from the side', [-72, 872, 0], 5.4), until: curls(-0.35), look: undefined, beats: [[0, '__a.camera({ x: -82, y: 1.15, z: 882.6 }, { x: -64, y: 0.7, z: 890.5 })']] },
    { ...scene('A wave that curls', 'from the shore', [-66, 876, 0.25], 7), until: curls(-0.3) },
    scene('Along the surf', '', [-92, 888, Math.PI / 2 - 0.35], 6.4, run('KeyW', 0.3, 2.6), run('KeyW', 4, 6.4)),
    scene('Swimming', 'Shift dives, held: faster; Space leaps', [-70, 910, 0], 8.4, run('KeyW', 0.2, 8.2), run('ShiftLeft', 2.6, 5.6), run('Space', 6, 6.2)),
    { ...scene('Off the pier', '', [-38, 897, 0.12], 3.8, run('KeyW', 0.3, 3), run('Space', 1.2, 1.4)), setup: '__a.teleport(-38, 897, 3); __a.arts.face(0.12)' },
    scene('Out again', 'wet clothes', [-70, 903, Math.PI + 0.3], 5.6, run('KeyW', 0.2, 5)),
  ];
}

/** #139: rain in Lastlight and in Emberwick; it comes, it falls on a roof overhead, it is over and drips on. */
function rain(): Scene[] {
  const hour = (h: number, amount: number): string => `__a.mood.hour(${h}); __a.weather.set(${amount}, ${amount > 0.3 ? 1 : 0.1})`;
  const comes: [number, string][] = Array.from({ length: 28 }, (_, i) => [0.3 + i * 0.17, `__a.weather.set(${(0.12 + (i / 27) * 0.78).toFixed(3)}, ${(0.1 + (i / 27) * 0.9).toFixed(3)})`]);
  return [
    { title: 'Lastlight', note: 'a shower comes', at: [-18, 467, Math.PI], cam: [3, 7, 2.5, 6], setup: hour(12, 0.12), beats: comes, seconds: 6 },
    { title: 'Lastlight', note: 'at night', at: [-18, 443, Math.PI], cam: [3.4, 7, 1.7, 7], setup: hour(22.3, 0.9), beats: [], seconds: 5.5 },
    { title: 'Emberwick', note: 'at dusk', at: [660, 195, Math.PI], cam: [3, 7, 2.2, 8], setup: hour(18.9, 0.95), beats: [], seconds: 6 },
    { title: 'Emberwick', note: 'under a roof', at: [655.6, 186.4, Math.PI], cam: [2.2, 3.4, 1.9, 5], setup: hour(18.9, 0.95), beats: [], seconds: 5.5 },
    { title: 'Emberwick', note: 'after the rain', at: [660, 195, Math.PI], cam: [-2.4, 5, 1.5, 6], setup: `${hour(19.6, 0)}; __a.weather.set(0, 0.95)`, beats: [], seconds: 5 },
  ];
}

/** #176: the free hand's spells, a second blade drawn, and the glide: what was too quiet to hear. */
function swaps(): Scene[] {
  const at: Scene['at'] = [0, 30, Math.PI];
  const worn = (first: string, second: string, near = 24): string => `__a.training.reset(); __a.builds.wield('${first}'); __a.builds.second('${second}'); ${[[0, near], [2, 22.6], [-2, 22.6]].map(([x, z]) => `__a.training.spawn('sentinel', ${x}, ${z})`).join('; ')}`;
  const cast = (t: number, id: string, z = 24): [number, string] => [t, `__a.cast('${id}', { target: { x: 0, z: ${z} } })`];
  const cam: Scene['cam'] = [3.6, -3.4, 2, 0.8];
  const front = (title: string, note: string, second: string, first: string, seconds: number, ...beats: [number, string][]): Scene => ({ title, note, at, setup: worn(first, second, second === 'greataxe' ? 27.7 : 24), beats, seconds, cam });
  return [
    front('Katana + greataxe', 'cut, cut, the axe comes out, cut', 'greataxe', 'katana', 6, [0.4, 'V'], [0.9, 'V'], cast(2, 'faultline'), [4.8, 'V']),
    front('Katana + runehands', 'Updraft, Wildfire, Water Prison', 'runehands', 'katana', 6.6, cast(0.4, 'updraft'), cast(2.4, 'wildfire', 23), cast(4.4, 'waterprison')),
    front('Greataxe + runehands', 'Glacier, Lodestone, Recoil', 'runehands', 'greataxe', 6.6, cast(0.4, 'glacier'), cast(2.4, 'lodestone', 23), cast(4.4, 'recoil', 22)),
    front('Twin blades + runehands', 'Chain Lightning, Riptide', 'runehands', 'twinblades', 4.8, cast(0.4, 'chainbolt'), cast(2.4, 'riptide', 22)),
    front('Bow + runehands', 'Chain Lightning, then a shot', 'runehands', 'bow', 4, cast(0.4, 'chainbolt'), cast(2.6, 'bolt')),
    { title: 'The glide', note: 'jump held in a fall', at: [0, 16, 0], look: 0, follow: true, setup: `${arm('katana')}; __a.training.reset(); const k = (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code, key: code === 'Space' ? ' ' : 'o', bubbles: true })); k('keydown', 'KeyO'); k('keyup', 'KeyO'); k('keydown', 'Space'); await new Promise((r) => setTimeout(r, 2600)); k('keyup', 'Space')`, beats: [[0, 'down:KeyW'], [0.3, '__a.verbs.drop()'], [0.8, 'down:Space'], [9, 'up:Space'], [9.4, 'up:KeyW']], seconds: 10 },
    { title: 'The glide', note: 'and again, turning', at: [0, 16, 0], look: 0, follow: true, setup: `${arm('katana')}; __a.training.reset(); const k = (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code, key: code === 'Space' ? ' ' : 'o', bubbles: true })); k('keydown', 'KeyO'); k('keyup', 'KeyO'); k('keydown', 'Space'); await new Promise((r) => setTimeout(r, 2600)); k('keyup', 'Space')`, beats: [[0, 'down:KeyW'], [0.3, '__a.verbs.drop()'], [0.8, 'down:Space'], [3, 'down:KeyD'], [4.6, 'up:KeyD'], [9, 'up:Space'], [9.4, 'up:KeyW']], seconds: 10 },
  ];
}

/** #218: each skill of the bow, then what they are for together. */
function bow(): Scene[] {
  const at: Scene['at'] = [0, 30, Math.PI];
  const foes = (...xz: [number, number][]): string => `__a.training.reset(); ${arm('bow')}; __a.loadout.reset(); ${xz.map(([x, z]) => `__a.training.spawn('sentinel', ${x}, ${z})`).join('; ')}`;
  const cast = (id: string, z: number, x = 0): string => `__a.cast('${id}', { target: { x: ${x}, z: ${z} } })`;
  const one = (id: SpellId, note: string, setup: string, beats: Scene['beats'], seconds: number, cam: Scene['cam']): Scene => ({ title: SPELLS[id].name, note, at, setup, beats, seconds, cam });
  return [
    one('longshot', 'the farther it flew, the harder it hits', foes([0, 24], [0.3, 16], [0, 7]), [[0.4, cast('longshot', 7)]], 2.6, [5.5, 4, 2.6, 9]),
    one('fivefold', 'five arrows, and they stay standing', foes([0, 24], [3, 20], [-3, 20]), [[0.4, cast('fivefold', 18)]], 2.4, [4.5, 5, 3.2, 7]),
    one('arrowfall', 'a moment to leave the circle', foes([0, 18], [1.8, 17], [-1.8, 16.6]), [[0.4, cast('arrowfall', 17)]], 3.8, [7, 5, 4, 9]),
    one('partingshot', 'away from whoever came too close', `${foes()}; __a.training.toggle('freezeDummies', false); __a.training.spawn('striker', 0, 28)`, [[0.4, cast('partingshot', 28)]], 2.4, [8, -3, 2.8, -4]),
    one('homeward', 'every standing arrow comes back, through whoever is between', `__a.training.toggle('freezeDummies', true); ${foes([0, 23], [2, 24.5], [-2, 24.5])}`, [[0.3, cast('arrowfall', 14)], [2.7, cast('fivefold', 14)], [4.2, cast('homeward', 20)]], 6.2, [7, 6, 4.4, 9]),
    one('tailwind', 'light feet, and two arrows for one', foes([0, 20]), [[0.3, "__a.cast('tailwind')"], [1.3, 'V'], [2.2, 'V'], [3.1, 'V']], 4, [4, 4, 2.4, 5]),
    { title: SPELLS.featherstep.name, note: 'a hop back, and one arrow', at, setup: `${foes()}; __a.training.toggle('freezeDummies', false); window.__foe = __a.training.spawn('striker', 0, 27.6)[0]`, beats: [[0, "guard:0.13:__a.cast('featherstep', { target: { x: 0, z: 27 } })"]], seconds: 2.2, cam: [4.4, 2, 2.1, 1.8] },
    one('horizon', 'the Ultimate', `__a.training.toggle('freezeDummies', true); ${foes([0, 20], [1.6, 14], [-1.4, 10])}`, [[0.3, "__a.ultimate.set('horizon'); __a.ultimate.fill(); __a.aim.cursor(0, 10)"], [0.4, '__a.ultimate.cast()']], 4.6, [6, 7, 3.6, 9]),
  ];
}

const all = { rain, cleave, bow, duel, parry, air, combos, thunderstep, lock, dodge: lock, ebb: lock, seen: lock, trouble: lock, palms: lock, shield, run, swaps, swim, hits, world, skills, guards, moving, court }[reel]?.() ?? (ARTS[reel] ? arts(reel) : undefined);
if (!all) throw new Error(`no reel called ${reel}`);
const half = /^(\d)\/(\d)$/.exec(part ?? '');
const scenes = half ? all.slice(Math.round((all.length * (+half[1] - 1)) / +half[2]), Math.round((all.length * +half[1]) / +half[2])) : all.filter((scene) => !part || scene.title.toLowerCase().includes(part.toLowerCase()));
const out = '.shots/sound';
const raw = `${out}/rec-${name}`;
rmSync(raw, { recursive: true, force: true });
mkdirSync(raw, { recursive: true });
const size = { width: 1280, height: 720 };
const browser = await launchChromium();
const context = await browser.newContext({ viewport: size, recordVideo: { dir: raw, size } });
const page = await context.newPage();
const errors = captureErrors(page);
// A second listener on whatever the game sends to the speakers.
await page.addInitScript(`(() => { const old = AudioNode.prototype.connect; AudioNode.prototype.connect = function (to, ...rest) { if (to === this.context.destination && this.context instanceof AudioContext && !window.__tap) { const d = this.context.createMediaStreamDestination(); window.__tap = d; old.call(this, d); } return old.call(this, to, ...rest); }; })()`);
await openGame(page, url, `play=1&${['world', 'court', 'swim', 'rain'].includes(reel) ? 'sandbox=1' : 'training=1'}&seed=1&debug=1${process.env.REEL_HERO ? `&hero=${process.env.REEL_HERO}` : ''}`);
await waitForPlaying(page, { timeout: 60_000 });
await page.addStyleTag({ content: `#aurelith-perf,.training-panel${['cleave', 'dodge', 'shield', 'seen', 'trouble', 'palms', 'parry'].includes(reel) ? ',#tutorial' : ''}{display:none!important}${['court', 'cleave', 'duel', 'parry', 'combos', 'lock', 'dodge', 'ebb', 'seen', 'trouble', 'palms', 'shield'].includes(reel) ? '' : '#ui{opacity:0!important}'}.sr-cap{position:fixed;left:0;right:0;${['cleave', 'combos', 'lock', 'dodge', 'ebb', 'seen', 'trouble', 'palms', 'shield', 'parry'].includes(reel) ? 'top:104px' : 'bottom:60px'};text-align:center;z-index:99999;font:600 30px sans-serif;color:#fff;text-shadow:0 2px 6px #000,0 0 2px #000}.sr-cap small{display:block;font-size:22px;font-weight:400}.sr-flash{position:fixed;inset:0;background:#0f0;z-index:100000}` });
if (reel === 'rain') await page.addStyleTag({ content: 'body *{visibility:hidden}canvas,.sr-cap,.sr-cap *,.sr-flash{visibility:visible!important}' });
await page.mouse.click(640, 400);
// A scripted player presses for the default casting (click); everything else casts at once.
// Capped: without vsync the game runs ahead of the graphics card until its queue is full, and the picture stands still for seconds.
await debug(page, `(() => { ${reel === 'court' ? '' : reel === 'rain' ? "__a.settings.preset('high');" : reel === 'swim' ? "__a.settings.set('audio.music', 0); __a.settings.set('graphics.timeOfDay', 'day'); __a.settings.preset('high');" : "__a.settings.set('audio.music', 0); __a.settings.set('audio.ambience', 0);"} __a.settings.set('graphics.fpsCap', 60); __a.settings.set('controls.castMode', '${['duel', 'parry', 'combos', 'lock', 'dodge', 'ebb', 'seen', 'trouble', 'palms', 'shield'].includes(reel) ? 'click' : 'quick'}'); for (const rule of ['godMode', 'infiniteFocus', 'noCooldowns', 'freezeDummies']) __a.training?.toggle?.(rule, true); const c = document.createElement('div'); c.className = 'sr-cap'; document.body.append(c); })()`);
await page.waitForTimeout(3500);
// Whether a still picture is the game's fault or the recorder's: every frame the game took too long over.
await page.evaluate(`(() => { window.__gaps = []; let last = performance.now(); const f = () => { const n = performance.now(); if (n - last > 120) window.__gaps.push([(last - window.__t0) / 1000, (n - last) / 1000]); last = n; requestAnimationFrame(f); }; f(); })()`);
// Picture and sound start together: a green flash marks the moment in the picture.
await page.evaluate(`(() => { const r = new MediaRecorder(window.__tap.stream, { audioBitsPerSecond: 256000 }); window.__chunks = []; r.ondataavailable = (e) => window.__chunks.push(e.data); r.onstart = () => { window.__t0 = performance.now(); const f = document.createElement('div'); f.className = 'sr-flash'; document.body.append(f); setTimeout(() => f.remove(), 400); }; r.start(); window.__rec = r; })()`);
await page.waitForTimeout(700);
const clock = (): Promise<number> => page.evaluate('(performance.now() - window.__t0) / 1000');
const heard = async (): Promise<{ t: number; id: string }[]> => (await debug<{ heard: { t: number; id: string }[] }>(page, '__a.audio.state()')).heard;
const cuts: [number, number][] = [];
/** The player's camera starts out looking up the map. */
let looking = Math.PI;
for (const scene of scenes) {
  const [x, z, yaw] = scene.at;
  const [side, back, up, look] = scene.cam ?? [3.3, 1.7, 1.9, 1.5];
  const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
  await debug(page, `(async () => { __a.training?.clear?.(); ${reel === 'court' ? '' : 'for (const e of __a.hollow.list()) __a.hollow.hit?.(e.id, 99999);'} __a.teleport(${x}, ${z}); __a.arts.face(${yaw}); ${scene.setup ?? ''}; const y = __a.state().player.pos.y; ${scene.follow ? '__a.clearCamera()' : `__a.camera({ x: ${x + cos * side - sin * back}, y: y + ${up}, z: ${z - sin * side - cos * back} }, { x: ${x + sin * look}, y: y + 1.1, z: ${z + cos * look} })`}; document.querySelector('.sr-cap').innerHTML = ${JSON.stringify(`${scene.title}<small>${scene.note}</small>`)}; })()`);
  await debug(page, `(() => { window.__chase = ${scene.chase ?? false}; if (!window.__chase || window.__chasing) return; window.__chasing = true; const f = () => { if (window.__chase) { const p = __a.state().player.pos; __a.camera({ x: p.x + 0.4, y: 1.45, z: p.z - 3.3 }, { x: p.x, y: 1.05 + p.y * 0.5, z: p.z }); } requestAnimationFrame(f); }; f(); })()`);
  if (scene.look !== undefined) {
    const by = Math.atan2(Math.sin(scene.look - looking), Math.cos(scene.look - looking));
    await page.mouse.move(640, 300);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(640 - by / 0.0045, 300, { steps: 6 });
    await page.mouse.up({ button: 'right' });
    looking = scene.look;
  }
  // The last scene dies away, the weapon is up, a string of blows is forgotten.
  await page.waitForTimeout(reel === 'hits' || reel === 'world' ? 750 : 1300);
  // A guard's film starts a second before the blow it answers.
  if (scene.beats[0]?.[1].startsWith('guard:')) await page.waitForFunction('(() => { const e = __aurelith.verbs.enemy(window.__foe); return !!e && e.windup > 0.8; })()', null, { timeout: 8000, polling: 16 }).catch(() => console.log('  no blow came'));
  if (scene.until) await page.waitForFunction(scene.until.replaceAll('__a', 'window.__aurelith'), null, { timeout: 90_000, polling: 30 }).catch(() => console.log('  waited in vain'));
  const from = (await heard()).at(-1)?.t ?? 0;
  const start = await clock();
  const t0 = await page.evaluate<number>('window.__tap.context.currentTime');
  for (const [t, what] of scene.beats) {
    await page.waitForTimeout(Math.max(0, (start + t - (await clock())) * 1000));
    if (what.startsWith('guard:')) {
      const [, before, cast] = /^guard:([\d.]+):(.*)$/.exec(what)!;
      await page.evaluate(`new Promise((done) => { const __a = window.__aurelith; const t = performance.now(); const f = () => { const e = __a.verbs.enemy(window.__foe); if ((e && e.windup > 0 && e.windup <= ${before}) || performance.now() - t > 1500) { ${cast}; done(0); } else requestAnimationFrame(f); }; f(); })`);
    } else if (what === 'V') await page.keyboard.press('KeyV');
    else if (what.startsWith('drag:')) {
      // The right button, held, as a hand does it: over there, a moment, and let go.
      const [dx, dy, ms] = what.slice(5).split(',').map(Number);
      await page.mouse.move(640, 330);
      await page.mouse.down({ button: 'right' });
      for (let i = 1; i <= 24; i++) {
        await page.mouse.move(640 + (dx * i) / 24, 330 + (dy * i) / 24);
        await page.waitForTimeout(ms / 48);
      }
      await page.waitForTimeout(ms / 2);
      await page.mouse.up({ button: 'right' });
    } else if (what.startsWith('down:')) await page.keyboard.down(what.slice(5));
    else if (what.startsWith('click:')) {
      // A real click on a place in the world.
      const [cx, cz] = what.slice(6).split(',').map(Number);
      const spot = await debug<{ clientX: number; clientY: number }>(page, `__a.aim.project(${cx}, 0.8, ${cz})`);
      await page.mouse.move(spot.clientX, spot.clientY);
      await page.mouse.down();
      await page.waitForTimeout(60);
      await page.mouse.up();
    } else if (what.startsWith('draw:')) {
      // #257: a line drawn with the button held: x0,y0,x1,y1,… on the screen, in as many ms as the first number says.
      const [ms, ...xy] = what.slice(5).split(',').map(Number);
      await page.mouse.move(xy[0], xy[1]);
      await page.mouse.down();
      for (let i = 2; i < xy.length; i += 2) {
        for (let k = 1; k <= 8; k++) {
          await page.mouse.move(xy[i - 2] + ((xy[i] - xy[i - 2]) * k) / 8, xy[i - 1] + ((xy[i + 1] - xy[i - 1]) * k) / 8);
          await page.waitForTimeout(ms / (xy.length / 2 - 1) / 8);
        }
      }
      await page.mouse.up();
    } else if (what.startsWith('up:')) await page.keyboard.up(what.slice(3));
    else await debug(page, `(() => { ${what}; })()`);
  }
  await page.waitForTimeout(Math.max(0, (start + scene.seconds - (await clock())) * 1000));
  cuts.push([start, await clock()]);
  if (reel === 'combos') console.log(`  cast and hit: ${await debug<string>(page, "(__a.rival.state().ledgers?.player ?? []).map((r) => `${r.art} ${r.casts}/${r.hits}`).join(', ')")}`);
  console.log(`${scene.title.padEnd(18)} ${scene.note.padEnd(30)} ${(await heard()).filter((h) => h.t > from && !h.id.startsWith('step:')).map((h) => `${h.id.replace(' release', '')}@${(h.t - t0).toFixed(2)}`).join(', ')}`);
}
const gaps = await page.evaluate<[number, number][]>('window.__gaps');
const audio = (await page.evaluate(`new Promise((done) => { window.__rec.onstop = () => { const f = new FileReader(); f.onload = () => done(f.result.split(',')[1]); f.readAsDataURL(new Blob(window.__chunks)); }; window.__rec.stop(); })`)) as string;
writeFileSync(`${raw}/sound.webm`, Buffer.from(audio, 'base64'));
await context.close();
await closeBrowser(browser);

const video = `${raw}/${readdirSync(raw).find((f) => f.endsWith('.webm') && f !== 'sound.webm')}`;
// The first green frame is the recorder's zero.
const pixels = execFileSync('ffmpeg', ['-v', 'error', '-i', video, '-vf', 'fps=25,scale=1:1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 28 });
let zero = -1;
for (let i = 0; i + 2 < pixels.length && zero < 0; i += 3) if (pixels[i + 1] > 180 && pixels[i] < 90 && pixels[i + 2] < 90) zero = i / 3 / 25;
if (zero < 0) throw new Error('no flash in the picture');
const parts = cuts.map(([a, b], i) => `[0:v]trim=${(zero + a).toFixed(3)}:${(zero + b).toFixed(3)},setpts=PTS-STARTPTS,fps=30[v${i}];[1:a]atrim=${a.toFixed(3)}:${b.toFixed(3)},asetpts=PTS-STARTPTS,afade=t=in:d=0.03,afade=t=out:st=${(b - a - 0.08).toFixed(3)}:d=0.08[a${i}]`);
const joined = `${parts.join(';')};${cuts.map((_, i) => `[v${i}][a${i}]`).join('')}concat=n=${cuts.length}:v=1:a=1[v][m];[m]volume=2dB,alimiter=limit=0.89:level=false[a]`;
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', video, '-i', `${raw}/sound.webm`, '-filter_complex', joined, '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-crf', '24', '-preset', 'fast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', `${out}/${name}.mp4`]);
console.log(`${out}/${name}.mp4  ${cuts.reduce((s, [a, b]) => s + b - a, 0).toFixed(0)} s, ${cuts.length} scenes, picture zero at ${zero.toFixed(2)} s`);
if (errors.length) console.log('errors', errors.slice(0, 3));
// Where the picture stands still for longer than an eye forgives.
const still = spawnSync('ffmpeg', ['-i', `${out}/${name}.mp4`, '-vf', 'freezedetect=n=0.0005:d=0.3', '-an', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
for (const [, at, long] of still.matchAll(/freeze_start: ([\d.]+)[\s\S]*?freeze_duration: ([\d.]+)/g)) console.log(`still picture at ${at} s for ${long} s`);
for (const [at, long] of gaps) if (cuts.some(([a, b]) => at < b && at + long > a)) console.log(`the game itself stood still at ${at.toFixed(2)} s for ${long.toFixed(2)} s`);
