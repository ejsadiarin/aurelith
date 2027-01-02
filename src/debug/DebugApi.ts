import type { Crowd } from '../world/kingdom/Crowd';
import type { WhiteDragon } from '../world/kingdom/WhiteDragon';
import type { WeaponFamily } from '../game/builds';
/**
 * `window.__aurelith` — the test/debug surface from #2.
 *
 * Installed by `main.ts` only in dev or when `?debug=1` is present. The window
 * key is assembled at runtime so a production bundle without the flag never
 * carries the literal and never exposes the API.
 */
import type { ChargeSpell } from '../game/aimShapes';
import type { SpawnKind } from '../game/Enemies';
import type { Game } from '../core/Game';
import type { ClassId, HeroId } from '../game/types';

type Vec3Like = { x: number; y?: number; z: number };

export interface AurelithDebugApi {
  state: () => ReturnType<Game['debugState']>;
  start: (options?: { classId?: ClassId; weapon?: WeaponFamily; hero?: HeroId; sandbox?: boolean; training?: boolean }) => void;
  /** Write the main save now, even in a debug-started run (no-op in training runs). */
  save: () => void;
  cast: (
    spellId: string,
    options?: { target?: Vec3Like; charge?: number; path?: Array<{ x: number; z: number }> },
  ) => boolean;
  castTidal: (index: number) => boolean;
  /** `y`: drop onto the surface below that height (a slab or spire top, #53). */
  teleport: (x: number, z: number, y?: number) => void;
  /** Take parts of the picture away by object name, to see what they cost. */
  hide: (name: string, on: boolean) => number;
  /** Caldrath's people (#266): how many there are, have bodies, are drawn; null until somebody comes near. */
  citizens: (line?: Parameters<Crowd['lineUp']>) => ReturnType<Crowd['state']> | null;
  /** #286: the houses one walks into. */
  rooms: () => ReturnType<Game['debugRooms']>;
  /** The white dragon of Caldrath (#265): what it does; begin something else, `into` seconds in it. */
  king: (what?: Parameters<Game['debugKing']>[0]) => ReturnType<Game['debugKing']>;
  /** #282: the castle's gate: how far open, and whether hall and city are drawn. */
  hall: () => ReturnType<Game['debugHall']>;
  /** Borin Emberhand (#285): what he does, what he remembers; `act` keeps him at it, `null` lets go. */
  /** #285: the sword with the hero's name on it, worn or put away. */
  namedBlade: (on: boolean) => Promise<void>;
  /** #282: every group of flames: its name, whether it is drawn, and its flames in the world, the largest first. */
  fires: () => ReturnType<Game['debugFires']>;
  /** #295: `state()`: what they own and wear, and what is drawn of it; `pence(n)`: fill the purse; `own('male' | 'female' | null)`: a created hero. */
  readonly armour: ReturnType<Game['debugArmour']>;
  smith: (act?: Parameters<Game['debugSmith']>[0]) => ReturnType<Game['debugSmith']>;
  dragon: (doing?: Parameters<WhiteDragon['begin']>[0], into?: number) => ReturnType<WhiteDragon['state']> | null;
  /** The animals (#140): group, place, clip, state. */
  creatures: () => ReturnType<Game['debugCreatures']>;
  /** #148: `list()`, `food(n)`, `order(i, 'follow' | 'home')`, `rename(i, name)`, `release(i)`. */
  readonly companions: ReturnType<Game['debugCompanions']>;
  small: () => ReturnType<Game['debugSmallLife']>;
  setTimeScale: (scale: number) => void;
  pause: (paused?: boolean) => void;
  resume: () => void;
  /** `step(n)` renders every frame; `step(n, { render: false })` is simulation-only (one render at the end). */
  step: (frames?: number, options?: { render?: boolean; hz?: number }) => Promise<void>;
  /** #14: wisp, golem, warden, husk, vanguard (elite husk), archer, flyer. */
  spawnEnemy: (kind: SpawnKind, x: number, z: number) => number;
  damageWorld: (
    kind: 'crater' | 'cut',
    options?: {
      x?: number;
      z?: number;
      radius?: number;
      depth?: number;
      width?: number;
      path?: Array<{ x: number; z: number }>;
    },
  ) => void;
  /** The healing world: how deep an open wound shows at a point (m). */
  scar: (x: number, z: number) => number;
  setSeed: (seed: number) => void;
  camera: (position: { x: number; y: number; z: number }, look: { x: number; y: number; z: number }) => void;
  clearCamera: () => void;
  /** #239: the follow camera's own angles, read, or set and read: what the mouse does, for films that ride a road. */
  view: (to?: { yaw?: number; pitch?: number }) => { yaw: number; pitch: number };
  /** #68: the follow camera's rig and what is around it. */
  cameraState: () => ReturnType<Game['debugCameraState']>;
  screenshotReady: (frames?: number) => Promise<void>;
  perf: () => ReturnType<Game['debugPerf']>;
  hits: () => ReturnType<Game['debugHits']>;
  setMuted: (muted: boolean) => void;
  spawnBoss: () => number;
  setHudScale: (scale: number) => void;
  setHudOpacity: (opacity: number) => void;
  charge: (spell: ChargeSpell, ratio?: number) => void;
  impact: (name: 'light' | 'medium' | 'heavy' | 'crit' | 'cataclysm' | 'finisher' | 'playerHurt' | 'parry', point?: { x: number; y: number; z: number }) => void;
  stressHits: (count?: number, targetId?: number) => void;
  /** Settings (#9): `get()`, `set('graphics.bloom', false)`, `preset('low')`, `open()`, `close()`, `reset()`. */
  readonly settings: ReturnType<Game['debugSettings']>;
  /** Training Grounds (#7): `spawn(type, x?, z?)`, `reset()`, `stats()`, `toggle(name, on)`. */
  readonly training: ReturnType<Game['debugTraining']>;
  /** #305: `state()`, `mode('always')`, `pretend()` (the mouse is there when asked for), `move(dx, dy)` in pixels. */
  readonly crosshair: ReturnType<Game['debugCrosshair']>;
  /** #306: `open()`, `turn(id, value)`, `flip()`, `read()`, `report()`. */
  readonly tuning: ReturnType<Game['debugTuning']>;
  /** Rivals (#82): `start(style, level)`, `stop()`, `state()`, `force({ idle, press, at })`, `pilot(fn)`. */
  readonly rival: ReturnType<Game['debugRival']>;
  /** Input guards (#32): `state()` → context menu / key capture counts, leave guard, fullscreen + lock. */
  readonly input: ReturnType<Game['debugInput']>;
  /** Skill shots + attack-move (#31): `state()`, `cursor(x, z)`, `project(x, y, z)`. */
  readonly aim: ReturnType<Game['debugAim']>;
  /** Physics (#5): `stats()`, `toggle()`, `props()`, `raycast(o, d)`, `groundAt(x, z, y)`, `walkTo(x, z)`. */
  readonly physics: ReturnType<Game['debugPhysics']>;
  /** Terrain v2 (#18): `stats()`, `carve(x, z, r, d)`, `sample(x, z, r)`, `facets(v)`, `edits()`, `prepare()`. */
  readonly terrain: ReturnType<Game['debugTerrain']>;
  /** The place's mood (#128): `state()`, `hold('aurora' | null)`, `quality(steps)` of the water's mirror. */
  readonly mood: ReturnType<Game['debugMood']>;
  /** The weather (#139): `state()`, `set(0…1 | null, wet?)`, `seek(seconds)`. */
  readonly weather: ReturnType<Game['debugWeather']>;
  /** #155: `state()`, `wear(look | null, name?)`, `open()`, `set(look)`, `view('body' | 'face')`. */
  readonly creator: ReturnType<Game['debugCreator']>;
  readonly emotes: ReturnType<Game['debugEmotes']>;
  readonly slices: ReturnType<Game['debugSlices']>;
  /** Voxel formations (#23): `info()`, `stats()`, `top(x, z)`, `carve`, `tunnel`, `cut`, `ops()`, `ready()`. */
  readonly voxels: ReturnType<Game['debugVoxels']>;
  /** Scatter (#20): `info()`, `near(x, z, r)`, `region(x, z)`, `deep(x, z)`. */
  readonly scatter: ReturnType<Game['debugScatter']>;
  /** Emberwick (#24): `props()`, `villagers()`, `townsfolk()` (Lastlight), `restore()`, `alarm(x, z)`, `centre`. */
  readonly village: ReturnType<Game['debugVillage']>;
  /** #80: `state()`, `equip(uid)`, `unequip(slot)`, `armoury(key)`, `swap()`, `give(slot, family?)`. */
  readonly builds: ReturnType<Game['debugBuilds']>;
  /** Arts loadout (#25): `get()`, `set(slot, art)`, `reset()`, `open()` (Constellation → Loadout). */
  readonly loadout: ReturnType<Game['debugLoadout']>;
  /** Backpack (#58): `state()`, `open()`, `award(rarity, slot)`, `draught(n)`, `fill(n)`, `clear()`, `equip/use/discard(uid)`, `sort()`, `select(uid)`, `pickUp()`, `autoEquip(v)`, `hurt(hp)`. */
  readonly inventory: ReturnType<Game['debugInventory']>;
  /** #137: the world map: state, toggle, close, look(x, z, px per m), project(x, z). */
  readonly map: ReturnType<Game['debugMap']>;
  /** Anime Arts I (#25): `state()` (crescents, cannon, sphere, corona rhythm, last Hundredfold), `coronaPress()`. */
  readonly arts: ReturnType<Game['debugArts']>;
  /** #83: blade skills: the one running, how the last went, and test blows. */
  readonly blades: ReturnType<Game['debugBlades']>;
  /** #83, #101: the other blades' skills: the thrown spear, ice spikes standing. */
  readonly families: ReturnType<Game['debugFamilies']>;
  /** #101: the Stone set: the last cast, rocks in the air. */
  readonly stone: ReturnType<Game['debugStone']>;
  /** #101: Storm, Gale and Solar magic: the last cast, clouds, columns, fires. */
  readonly tempest: ReturnType<Game['debugTempest']>;
  /** #101: Tide and Frost magic: the last cast, waves, prisons, rain. */
  readonly waters: ReturnType<Game['debugWaters']>;
  /** #97: guard skills. */
  readonly guards: ReturnType<Game['debugGuards']>;
  /** #104: the defences standing, what they met, and a test blow on a barrier. */
  readonly wards: ReturnType<Game['debugWards']>;
  /** Anime Arts II (#26): `state()` (resonance, cut-in, sanctum, requiem, clash, control arts), `fill()`, `set(id)`, `cast()`, `skip()`, `eclipse(id)`, `press()`. */
  readonly ultimate: ReturnType<Game['debugUltimate']>;
  /** Audio (#17): `state()` (voices, peak dB, bus log, samples), `cues()`, `cue(id, part, at)`, `side(x, y, z)`. */
  readonly audio: ReturnType<Game['debugAudio']>;
  /** VFX (#16): `stats()` → geometries, textures, programs, scene materials, objects. */
  readonly vfx: ReturnType<Game['debugVfx']>;
  /** Drawn faces (#154): `bend(0…1)` (0 = as modelled), `at(name?)` → where a head is and faces (`enemy-husk`, `enemy-woman`; the hero without a name). */
  readonly faces: ReturnType<Game['debugFaces']>;
  /** Hollow roster (#14): `list()`, `feet(id)`, `fx()`, `kit()`, `force(id, phase)`, `hold(on)`. */
  readonly hollow: ReturnType<Game['debugHollow']>;
  /** Element rules (#77): `state()`, `surfaces(x?, z?)`, `paint(element, x, z, r)`, `status(id | 'hero', status?)`, `clear()`, `cover(x, z, dirX, dirZ, width)`. */
  readonly elements: ReturnType<Game['debugElements']>;
  /** Action verbs (#15): `state()`, `lock(id?)`, `cycle()`, `dodge(x, z)`, `parry()`, `press()`, `release()`, `jump()`, `enemy(id)`. */
  readonly verbs: ReturnType<Game['debugVerbs']>;
  /** Resting and fighting stance (#95): `state()`, `force('rest' | 'ready' | null, snap?)`. */
  readonly stance: ReturnType<Game['debugStance']>;
  /** Being in the water (#153): `state()`: swimming, depth, wet, the field round the hero. */
  readonly water: ReturnType<Game['debugWater']>;
  /** Motion probe (#76): `clear()`, `sample()` after each step, `mark(tag)`, `take()`, `hurt(x, z, heavy)`, `perform(id)`. */
  readonly motion: ReturnType<Game['debugMotion']>;
  /** Shrine sieges (#14): `begin(id)`, `state()`, `at(id)`. */
  readonly siege: ReturnType<Game['debugSiege']>;
  /** The Warden (#152): `begin()`, `state()`, `wound(ratio)`, `slay()`. */
  readonly boss: ReturnType<Game['debugBoss']>;
  /** Post stack (#19): `state()`, `toneMapping('agx' | 'aces')`. */
  readonly post: ReturnType<Game['debugPost']>;
  feedback: {
    set: (name: string, patch: Record<string, unknown>) => void;
    stats: () => unknown;
    setIntensity: (intensity: number, reduceFlashes?: boolean) => void;
  };
}

const KEY = ['__', 'aurelith'].join('');

export function installDebugApi(game: Game): AurelithDebugApi {
  const api: AurelithDebugApi = {
    state: () => game.debugState(),
    start: (options) => game.startRun(options),
    save: () => game.saveNow(true),
    cast: (spellId, options) => game.debugCast(spellId, options),
    castTidal: (index) => game.debugCastTidal(index),
    teleport: (x, z, y) => game.debugTeleport(x, z, y),
    creatures: () => game.debugCreatures(),
    citizens: (line) => game.debugCitizens(line),
    rooms: () => game.debugRooms(),
    king: (what) => game.debugKing(what),
    hall: () => game.debugHall(),
    smith: (act) => game.debugSmith(act),
    namedBlade: (on) => game.wearNamedBlade(on),
    fires: () => game.debugFires(),
    get armour() {
      return game.debugArmour();
    },
    dragon: (doing, into) => game.debugDragon(doing, into),
    get companions() {
      return game.debugCompanions();
    },
    small: () => game.debugSmallLife(),
    hide: (name, on) => game.debugHide(name, on),
    setTimeScale: (scale) => game.debugSetTimeScale(scale),
    pause: (paused = true) => game.debugPause(paused),
    resume: () => game.debugPause(false),
    step: (frames = 1, options) => game.debugStep(frames, options),
    spawnEnemy: (kind, x, z) => game.debugSpawnEnemy(kind, x, z),
    damageWorld: (kind, options) => game.debugDamageWorld(kind, options),
    setSeed: (seed) => game.debugSetSeed(seed),
    camera: (position, look) => game.debugCamera(position, look),
    clearCamera: () => game.debugClearCamera(),
    view: (to) => game.debugView(to),
    cameraState: () => game.debugCameraState(),
    screenshotReady: (frames = 2) => game.debugScreenshotReady(frames),
    perf: () => game.debugPerf(),
    hits: () => game.debugHits(),
    setMuted: (muted) => game.debugSetMuted(muted),
    spawnBoss: () => game.debugSpawnBoss(),
    setHudScale: (scale) => game.debugSetHudScale(scale),
    setHudOpacity: (opacity) => game.debugSetHudOpacity(opacity),
    charge: (spell, ratio) => game.debugCharge(spell, ratio),
    impact: (name, point) => game.debugImpact(name, point),
    stressHits: (count, targetId) => game.debugStressHits(count, targetId),
    get training() {
      return game.debugTraining();
    },
    get crosshair() {
      return game.debugCrosshair();
    },
    get tuning() {
      return game.debugTuning();
    },
    get rival() {
      return game.debugRival();
    },
    get physics() {
      return game.debugPhysics();
    },
    get aim() {
      return game.debugAim();
    },
    get terrain() {
      return game.debugTerrain();
    },
    get mood() {
      return game.debugMood();
    },
    get weather() {
      return game.debugWeather();
    },
    get creator() {
      return game.debugCreator();
    },
    get emotes() {
      return game.debugEmotes();
    },
    scar: (x, z) => game.debugScar(x, z),
    get slices() {
      return game.debugSlices();
    },
    get scatter() {
      return game.debugScatter();
    },
    get village() {
      return game.debugVillage();
    },
    get builds() {
      return game.debugBuilds();
    },
    get loadout() {
      return game.debugLoadout();
    },
    get inventory() {
      return game.debugInventory();
    },
    get map() {
      return game.debugMap();
    },
    get blades() {
      return game.debugBlades();
    },
    get families() {
      return game.debugFamilies();
    },
    get stone() {
      return game.debugStone();
    },
    get tempest() {
      return game.debugTempest();
    },
    get wards() {
      return game.debugWards();
    },
    get waters() {
      return game.debugWaters();
    },
    get guards() {
      return game.debugGuards();
    },
    get arts() {
      return game.debugArts();
    },
    get ultimate() {
      return game.debugUltimate();
    },
    get audio() {
      return game.debugAudio();
    },
    get vfx() {
      return game.debugVfx();
    },
    get faces() {
      return game.debugFaces();
    },
    get hollow() {
      return game.debugHollow();
    },
    get boss() {
      return game.debugBoss();
    },
    get siege() {
      return game.debugSiege();
    },
    get elements() {
      return game.debugElements();
    },
    get verbs() {
      return game.debugVerbs();
    },
    get water() {
      return game.debugWater();
    },
    get stance() {
      return game.debugStance();
    },
    get motion() {
      return game.debugMotion();
    },
    get voxels() {
      return game.debugVoxels();
    },
    get post() {
      return game.debugPost();
    },
    get input() {
      return game.debugInput();
    },
    get settings() {
      return game.debugSettings();
    },
    feedback: {
      set: (name, patch) =>
        game.debugFeedbackSet(
          name as Parameters<Game['debugFeedbackSet']>[0],
          patch as Parameters<Game['debugFeedbackSet']>[1],
        ),
      stats: () => game.debugFeedback(),
      setIntensity: (intensity, reduceFlashes) =>
        game.debugFeedbackIntensity(intensity, reduceFlashes),
    },
  };

  Object.defineProperty(window, KEY, {
    value: api,
    configurable: true,
    enumerable: false,
  });
  return api;
}
