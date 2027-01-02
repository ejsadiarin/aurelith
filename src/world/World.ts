import { COURT, courtDistance, courtGrass } from './court';
import { CourtScene } from './anime/CourtScene';
import { groundMatter, type Matter } from '../audio/matter';
import { gustUniforms } from './anime/gust';
import type { StrokeSample } from '../destruction/SliceField';
import * as THREE from 'three';
import { landSampler, type Obstacles } from './scatter/sampler';
import { scatterAhead } from './scatter/scatterAhead';
import { FOG_COLOR, PAL } from './palette';
import {
  CROWN_POS,
  SHRINE_POS,
  START_POS,
  TREE_POS,
  WATERFALL_POS,
  Terrain,
  BROOKS,
  ISLE_POOL,
  LAKE,
  WATER_BODIES,
  brookAt,
  islandness,
  pondNorm,
  type TerrainEdit,
} from './Terrain';
import { Sky } from './Sky';
import { Water } from './Water';
import { Flora } from './Flora';
import { Ruins } from './Ruins';
import { Arch } from './Arch';
import { Atmosphere } from './Atmosphere';
import { Crags, VOXEL_SPIRES } from './Crags';
import { VoxelTerrain } from './VoxelTerrain';
import { PAINT_SANDSTONE, spireShape } from './voxel/shapes';
import { Shrines, type ShrineId } from './Shrines';
import { arenaRadius, TrainingArena } from './TrainingArena';
import { takeSolids } from './geometry';
import { GroundSnap } from './GroundSnap';
import { applyZoneBounds } from './bounds';
import { Veil } from './Veil';
import { installAnimeLight } from './anime/light';
import { mood, ELDER } from './anime/moods';
import { HELD, type Phase } from './anime/hours';
import { FarLights, TreeFireflies } from './anime/NightLights';
import { landAt } from './anime/ground';
import { PLACE_SITES, Places, unpack, type Piece } from './anime/Places';
import { LIGHTHOUSE, onPier, PILLARS, SKY_TEMPLE } from './anime/sites';
import { Creatures, type CreatureKind } from './creatures/Creatures';
import type { Stir } from './creatures/brain';
import type { SmallKind } from './creatures/flutter';
import { SmallLife } from './creatures/SmallLife';
import { outerness, sectorAt } from './regions';
import { Finds } from './finds';
import { waterScene } from './anime/WaterPass';
import { MOOD } from './anime/moods';
import { seaHeight } from './anime/swash';
import { updateAir } from './anime/AirPass';
import { Ambience } from './anime/Ambience';
import { Rain } from './anime/Rain';
import { shelterOf, tellShelter } from './anime/shelter';
import { fallsAt, weather, type WeatherHold } from './weather';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { NatureKit } from './scatter/NatureKit';
import { BladeGrass, springStep, type Spring } from './BladeGrass';
import { smoothstep } from './noise';
import { ScatterField } from './scatter/ScatterField';
import { type Placement, scatter, scatterChecksum, type ScatterSampler } from './scatter/rules';
import { inland } from './atlas';
import { regionAt, SITES } from './regions';

/** How faceted the ground reads with Settings → Faceted terrain on. */
const TERRAIN_FACETS = 0.35;
import type { SavedTerrainEdit, SavedWorld } from '../game/types';
import { CharacterMover, LAYER, Physics, WALK_BLOCKERS, type Rapier } from '../physics/Physics';
import { BatchObject, groupParts, type BatchPart } from '../destruction/Batches';
import { LASTLIGHT, lastlightPlacements } from './village/Lastlight';
import { masonry } from './anime/masonry';
import { lodgers } from './kingdom/lodgers';
import type { Rooms } from './kingdom/RoomScene';
import { HOME, homeGrass, insideHome } from './village/home';
import { HomeScene } from './village/HomeScene';
import { damp } from '../visuals/characters/ProceduralKit';
import type { Choice, Line } from '../game/talk';
import { villagerTalk } from './kingdom/chatter';
import { FOLK, TOWN, TOWN_START } from './town';
import { inView } from '../core/frameMatrices';
import { Steed } from './creatures/Steed';
import { Verge } from './anime/Verge';
import { HighbellScene } from './anime/HighbellScene';
import { AMBER, amberGrass } from './amberfall';
import { AmberfallScene } from './anime/AmberfallScene';
import { BELL, bellGrass, bellPaved } from './highbell';
import { CapitalScene } from './kingdom/CapitalScene';
import { KingdomBlocks } from './kingdom/KingdomBlocks';
import { harbourDeck } from './kingdom/harbour';
import type { StoreId } from '../game/stores';
import type { FloorMap } from './kingdom/FloorMap';
import type { WorldSeat } from './kingdom/seats';
import { KINGDOM, kingdomFloor, kingdomSeen, LAID, type Royal, type Stand } from './kingdom/plan';
import { heightsAhead } from './terrain/heightsAhead';
import { paws, type Paws } from './kingdom/paws';
import type { Crowd } from './kingdom/Crowd';
import type { Person } from './kingdom/people';
import type { Advisor } from './kingdom/Advisor';
import type { KingBody } from './kingdom/KingBody';
import type { SmithBody } from './kingdom/SmithBody';
import type { Voice } from './kingdom/voices';
import type { WhiteDragon } from './kingdom/WhiteDragon';
import { EMBERWICK, emberwickPlacements, Villagers, type DrySpot, type Threat } from './village/Emberwick';
import type { CutBlade } from '../destruction/cutBlade';
import type { PropModelId } from './props/PropKit';
import { Fires } from './village/Fires';
import {
  Destruction,
  VALLEY_PLACEMENTS,
  type BreakableTarget,
  type DestructionEvent,
  type DestructionOptions,
  type Erasure,
} from './Destruction';

export type { ShrineId } from './Shrines';

/** Which playable space is loaded: the Halo Fields or the Training Grounds (#7). */
export type WorldZone = 'valley' | 'training';

export interface WorldLocations {
  start: THREE.Vector3;
  shrines: Record<ShrineId, THREE.Vector3>;
  crown: THREE.Vector3;
  tree: THREE.Vector3;
  waterfall: THREE.Vector3;
}

const SHADOW_RADIUS = 46;
/** #139: the two great trees: x, z, how far their crowns reach and how high they begin (m). */
const BIG_CROWNS: ReadonlyArray<readonly [number, number, number, number]> = [[TREE_POS.x, TREE_POS.z, 14, 8], [BELL.hill.x, BELL.hill.z, 11, 6]];
const _heard = [0, 0];
/** #139: round a dry spot, roof is over these too (m). */
const COVERED = [[0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]] as const;
const _dryFrom = new THREE.Vector3();
const _dryTo = new THREE.Vector3();
const _vecRay = new THREE.Vector3();
const _near = { weights: mood.weights as Readonly<typeof mood.weights>, brook: 0, shore: 0, fall: 0, homes: 0, night: 0, evening: false, rain: { amount: 0, wet: 0, roof: 0, crown: 0, roofs: 0, leaves: 0, water: 0 } };
const _threats: Threat[] = [];
/** How far ahead of the feet a mantle looks for the ledge top (m, #53). */
const LEDGE_PROBE = 0.8;
const _up = new THREE.Vector3(0, 1, 0);
const _ledgeFrom = new THREE.Vector3();
const _ledgeHit = new THREE.Vector3();
/** The landscape grows from one fixed seed: the same world on every device (#20). */
export const WORLD_SEED = 20;
/** Set-piece sites the scatter leaves open (#20; Emberwick's village is #24). */
const RESERVED_SITES = [
  { x: SITES.emberwick.x, z: SITES.emberwick.z, r: 46 },
  { x: TOWN.x, z: TOWN.z, r: 64 },
  // #239: the great tree's hilltop, Highbell's court and the ground before its rock.
  { x: BELL.hill.x, z: BELL.hill.z, r: 13 },
  { x: BELL.court.x, z: BELL.court.z, r: BELL.court.r + 10 },
  { x: BELL.gate.x + 8, z: BELL.gate.z - 62, r: 30 },
  { x: BELL.gate.x + 8, z: BELL.gate.z + 62, r: 30 },
  { x: BELL.bridge.to + 4, z: BELL.bridge.z, r: 13 },
  { x: ISLE_POOL.x, z: ISLE_POOL.z, r: 20 },
  { x: SITES.steppeStones.x, z: SITES.steppeStones.z, r: 17 },
  { ...LIGHTHOUSE, r: 9 },
  { ...SKY_TEMPLE, r: 24 },
  ...PILLARS.map((p) => ({ x: p.x, z: p.z, r: p.r })),
  ...Object.values(PLACE_SITES),
  { x: COURT.x, z: COURT.z, r: COURT.clear },
];
/** Deepest water the hero wades through (m); deeper is swum over in flight (#20). */
const WADE_DEPTH = 0.9;
/** Shadow map size, half-extent (m) and PCF softness per Settings tier (#19). */
const SHADOW_TIERS = {
  low: { size: 1024, radius: 40, softness: 1.2 },
  high: { size: 2048, radius: 64, softness: 2.2 },
  ultra: { size: 4096, radius: 96, softness: 2.6 },
} as const;
const ENVIRONMENT_INTENSITY = 0.5;
const SUN_INTENSITY = 3.0;
/** #51: Dawnbringer's gather pulls the blade grass in from this far (m). */
const GATHER_PULL_RADIUS = 12;
const SHADOW_MAP_SIZE = 2048;

/**
 * AURELITH — the Halo Fields.
 *
 * One deterministic, hand-authored valley: a warm painterly sky, a faceted
 * flower meadow, three halo shrines, a broken crown arch, a tiered waterfall,
 * a great golden tree and a scatter of hallowed ruins.
 */
/** `?debug=1&lasting=1`: the open world breaks for good, as the Training Grounds do (checks of the engine). */
const LASTING = typeof location !== 'undefined' && /[?&]debug=1/.test(location.search) && /[?&]lasting=1/.test(location.search);

/** What goes through a world that does not break. */
const UNTOUCHED: Erasure = { step: () => false };

/** From this number on somebody who talks is one of Caldrath's people. */
const CITIZEN = 1000;
/** And this one is their king, this one his advisor. */
const KING = 999;
const ADVISOR = 998;
/** #285: the smith, who may also be asked for his wares. */
export const SMITH = 997;

/** As bright as it was, a little more, in the colour of lamps; `k` of the way there. */
function lamplit(c: THREE.Color, k: number): void {
  const l = 1.15 * (0.3 * c.r + 0.55 * c.g + 0.15 * c.b);
  c.r += (l * 1.3 - c.r) * k;
  c.g += (l * 0.98 - c.g) * k;
  c.b += (l * 0.68 - c.b) * k;
}

export class World {
  readonly group: THREE.Group;
  readonly locations: WorldLocations;
  readonly terrain: THREE.Group;

  private readonly terrainField: Terrain;
  private viewCamera: THREE.Camera | null = null;
  /** The scattered landscape (#20), grown during boot by `growScatter`. */
  private scatterField: ScatterField | null = null;
  private readonly scatterGroup = new THREE.Group();
  private scatterRulesMs = 0;
  /** Where everything stands, worked out beside the boot (null: here, then). */
  private readonly placing: Promise<Placement[] | null>;
  private scatterSource = 'none';
  /** Broken placements loaded before the field grew. */
  private pendingBroken: number[] | null = null;
  private readonly veil: Veil;
  /** The valley's point lights: always in the scene, dark in the Grounds. */
  private readonly lamps: THREE.PointLight[];
  /** Blade grass v2 around the hero (#20). */
  readonly grass: BladeGrass;
  private readonly sky: Sky;
  private readonly water: Water;
  private readonly flora: Flora;
  private readonly ruins: Ruins;
  private readonly shrines: Shrines;
  private readonly arch: Arch;
  private readonly atmosphere: Atmosphere;
  private readonly crags: Crags;
  private readonly voxels: VoxelTerrain;
  readonly destruction: Destruction;
  /** The valley's Rapier world (#5); the Training Grounds own their own. */
  private readonly valleyPhysics: Physics;
  private readonly movers = new Map<Physics, CharacterMover>();
  private debugPhysics = false;
  private arena: TrainingArena | null = null;
  private zoneId: WorldZone = 'valley';
  private qualityScale = 1;
  private vegetation = 1;
  private debrisBudget = 400;
  private readonly baseFogDensity: number;
  private readonly valleyGroups: THREE.Object3D[];
  /** Emberwick's folk (#24): never harmed, flee from trouble. */
  readonly villagers: Villagers;
  /** #233: the folk of Lastlight. */
  readonly townsfolk: Villagers;
  /** Fallen lanterns' small fires (#24). */
  readonly fires = new Fires();
  /** Times Emberwick's chapel bell came down tolling (#24, debug). */
  bellsRung = 0;

  private readonly sun: THREE.DirectionalLight;
  private readonly hemi: THREE.HemisphereLight;
  /** #25 Dawnbringer: the valley gives up its light (0..1) and the grass bends to the hero. */
  private gloom = 0;
  /** Light an art draws in, and light a boss takes (#152). */
  private drawnIn = 0;
  private dread = 0;
  private gather = 0;
  /** #51: the gather's pull on the grass (signed attractor strength) as a spring. */
  private readonly grassPull: Spring = { x: 0, v: 0 };
  private readonly sceneRef: THREE.Scene;
  private readonly sunTarget = new THREE.Object3D();
  private readonly sunDir = mood.sunDir;
  private readonly sunRight = new THREE.Vector3();
  private readonly sunUp = new THREE.Vector3();
  private readonly worldUp = new THREE.Vector3(0, 1, 0);
  private readonly shadowFocus = new THREE.Vector3();
  private readonly moodAt = new THREE.Vector3(1e6, 0, 0);
  private shadowTexel = (SHADOW_RADIUS * 2) / SHADOW_MAP_SIZE;
  private readonly fog: THREE.FogExp2;

  constructor(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
    this.group = new THREE.Group();
    this.group.name = 'AurelithWorld';
    scene.add(this.group);

    // The game level's atmosphere. Tone mapping and postprocessing belong to
    // the Game, so this class only establishes fog and shadow quality.
    installAnimeLight();
    mood.update(0, 0, START_POS.x, 0, START_POS.z, 'valley', true);
    // Only switches the haze on; its colour and depth come from the mood.
    scene.fog = new THREE.FogExp2(FOG_COLOR, 0.00205);
    this.baseFogDensity = 0.00205;
    this.fog = scene.fog;
    if (!scene.background) scene.background = new THREE.Color(PAL.skyHaze);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;

    /* Lighting ------------------------------------------------------ */
    // What the characters and effects are lit by; the world's own light is `anime/light.ts`.
    this.sun = new THREE.DirectionalLight(0xffd8a8, SUN_INTENSITY);
    this.sun.position.set(-60, 32, 44);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(SHADOW_MAP_SIZE, SHADOW_MAP_SIZE);
    this.sun.shadow.camera.left = -SHADOW_RADIUS;
    this.sun.shadow.camera.right = SHADOW_RADIUS;
    this.sun.shadow.camera.top = SHADOW_RADIUS;
    this.sun.shadow.camera.bottom = -SHADOW_RADIUS;
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 250;
    this.sun.shadow.bias = -0.00032;
    this.sun.shadow.normalBias = 0.045;
    this.sun.shadow.radius = 1.4;
    this.sun.target = this.sunTarget;
    this.group.add(this.sun);
    this.group.add(this.sunTarget);

    // #19: the sky's image-based light carries most of the ambient now, so
    // the flat hemisphere and ambient terms are much lower than before (1.02 / 0.28).
    this.hemi = new THREE.HemisphereLight(0xffd7a6, 0x245c63, 0.5);
    this.group.add(this.hemi);

    const ambient = new THREE.AmbientLight(0x9396c6, 0.08);
    this.group.add(ambient);

    // A cool, shadowless bounce from the opposite horizon keeps the shadows
    // violet and full of air rather than black.
    const fill = new THREE.DirectionalLight(0x9bc6cf, 0.5);
    fill.position.set(52, 26, -44);
    fill.castShadow = false;
    this.group.add(fill);

    /* Ground -------------------------------------------------------- */
    this.terrainField = new Terrain();
    this.terrain = this.terrainField.group;
    this.group.add(this.terrain);
    this.valleyPhysics = new Physics();
    this.valleyPhysics.attachTerrain(this.terrainField);

    /* Scenery ------------------------------------------------------- */
    this.sky = new Sky();
    this.group.add(this.sky.group);
    // IBL from the painted dome (#19): gold and metal get something to reflect,
    // stone gets a soft sky bounce.
    this.sceneRef = scene;
    scene.environment = this.sky.makeEnvironment(renderer);
    scene.environmentIntensity = ENVIRONMENT_INTENSITY;

    this.water = new Water(this.terrainField, renderer);
    this.group.add(this.water.group);

    this.flora = new Flora(this.terrainField, renderer);
    this.group.add(this.flora.group);

    this.ruins = new Ruins(this.terrainField);
    this.group.add(this.ruins.group);

    this.shrines = new Shrines(this.terrainField, renderer);
    this.group.add(this.shrines.group);

    this.arch = new Arch(this.terrainField);
    this.group.add(this.arch.group);

    this.atmosphere = new Atmosphere(this.terrainField, renderer);
    this.group.add(this.atmosphere.group);

    this.crags = new Crags(this.terrainField);
    this.group.add(this.crags.group);

    // #24: Emberwick's buildings and street props join the valley's props.
    this.destruction = new Destruction(this.terrainField, this.valleyPhysics, this.flora, [...VALLEY_PLACEMENTS, ...emberwickPlacements(), ...lastlightPlacements()], !LASTING);
    this.destruction.occupied = (x, z, r) => this.standingAt(x, z, r);
    this.group.add(this.destruction.group);
    const dry: DrySpot = (x, z, taken) => this.drySpot(x, z, taken);
    this.finds = new Finds({
      region: (x, z) => (outerness(x, z) > 0.5 ? sectorAt(x, z) : 'halo-fields'),
      inland,
      free: (x, z) => this.terrainField.waterMask(x, z, 0) < 0.05 && this.terrainField.pathEdge(x, z) > 0.4 && !insideHome(x, z),
    }, (x, z) => this.terrainField.heightAt(x, z));
    this.group.add(this.finds.group);
    this.villagers = new Villagers((x, z) => this.terrainField.heightAt(x, z), undefined, undefined, dry);
    this.group.add(this.villagers.group);
    this.townsfolk = new Villagers((x, z) => this.terrainField.heightAt(x, z), 8, LASTLIGHT, dry);
    this.group.add(this.townsfolk.group);
    this.group.add(this.fires.group);
    // #23: three spires stand as voxel volumes (carve, bore, slice).
    this.voxels = new VoxelTerrain(this.valleyPhysics);
    for (const index of VOXEL_SPIRES) {
      const spec = this.crags.spires[index];
      this.voxels.add({ id: `spire-${spec.seed}`, shape: spireShape(spec, (x, z) => this.terrainField.heightAt(x, z)), painter: PAINT_SANDSTONE });
    }
    this.destruction.attachVoxels(this.voxels);

    this.veil = new Veil();
    this.group.add(this.veil.mesh);
    this.scatterGroup.name = 'scatter';
    this.group.add(this.scatterGroup);
    this.grass = new BladeGrass(
      {
        heightAt: (x, z) => this.terrainField.heightAt(x, z),
        density: (x, z) => this.grassDensity(x, z),
        region: landAt,
        damage: this.terrainField.damageMap,
      },
      this.flora.windUniforms,
    );
    this.group.add(this.grass.group);
    this.terrainField.onReshape((minX, minZ, maxX, maxZ) => this.grass.reshape(minX, minZ, maxX, maxZ));

    this.valleyGroups = [
      this.finds.group,
      this.terrain,
      this.water.group,
      this.flora.group,
      this.ruins.group,
      this.shrines.group,
      this.arch.group,
      this.atmosphere.group,
      this.crags.group,
      this.destruction.group,
      this.veil.mesh,
      this.scatterGroup,
      this.grass.group,
      this.villagers.group,
      this.townsfolk.group,
      this.fires.group,
    ];

    // #217: every shader is built for the number of lights in sight, so they hang beside the
    // valley's groups, not in them: hidden with it, entering the Grounds would build every shader anew.
    this.lamps = [...this.shrines.lights, this.arch.light];
    for (const lamp of this.lamps) this.group.attach(lamp);

    this.buildStaticColliders();

    /* Locations ----------------------------------------------------- */
    const ground = (x: number, z: number): number => this.terrainField.heightAt(x, z);
    this.locations = {
      start: new THREE.Vector3(TOWN_START.x, ground(TOWN_START.x, TOWN_START.z), TOWN_START.z),
      shrines: {
        verdant: new THREE.Vector3(SHRINE_POS.verdant.x, ground(SHRINE_POS.verdant.x, SHRINE_POS.verdant.z), SHRINE_POS.verdant.z),
        tide: new THREE.Vector3(SHRINE_POS.tide.x, ground(SHRINE_POS.tide.x, SHRINE_POS.tide.z), SHRINE_POS.tide.z),
        sun: new THREE.Vector3(SHRINE_POS.sun.x, ground(SHRINE_POS.sun.x, SHRINE_POS.sun.z), SHRINE_POS.sun.z),
      },
      crown: new THREE.Vector3(CROWN_POS.x, ground(CROWN_POS.x, CROWN_POS.z), CROWN_POS.z),
      tree: new THREE.Vector3(TREE_POS.x, ground(TREE_POS.x, TREE_POS.z), TREE_POS.z),
      waterfall: new THREE.Vector3(WATERFALL_POS.x, ground(WATERFALL_POS.x, WATERFALL_POS.z), WATERFALL_POS.z),
    };

    this.placing = scatterAhead(WORLD_SEED, this.scatterObstacles());

    // Prime all deterministic animation before the first render.
    this.update(0, 0, this.locations.start);
  }

  /**
   * Static scenery colliders (#5): every solid part the ruins, shrines, arch
   * and crag builders recorded becomes a convex hull; the grove trees get
   * trunk cylinders. Water has none.
   */
  private buildStaticColliders(): void {
    const physics = this.valleyPhysics;
    this.group.updateMatrixWorld(true);
    let hulls = 0;
    // Hulls per (mesh, part), so a sliced object drops exactly its own (#21).
    const hullsByPart = new Map<THREE.Mesh, Map<number, Array<{ points: Float32Array; collider: Rapier.Collider | null }>>>();
    for (const root of [this.ruins.group, this.shrines.group, this.arch.group, this.crags.group]) {
      root.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        const solidParts = object.geometry.userData.solidParts as Int32Array | undefined;
        const solids = takeSolids(object.geometry, object.matrixWorld);
        solids.forEach((points, k) => {
          const collider = physics.addHull(points, LAYER.STATIC);
          if (collider) hulls++;
          this.protectFootprint(points);
          if (!solidParts) return;
          let byPart = hullsByPart.get(object);
          if (!byPart) {
            byPart = new Map();
            hullsByPart.set(object, byPart);
          }
          const list = byPart.get(solidParts[k]) ?? [];
          list.push({ points, collider });
          byPart.set(solidParts[k], list);
        });
      });
    }
    const trunks: Rapier.Collider[] = [];
    for (const base of this.flora.treeBases) {
      const y = this.terrainField.heightAt(base.x, base.z);
      trunks.push(physics.addCylinder(base.x, y - 0.4, base.z, base.r * (base.r > 2 ? 0.68 : 0.45), base.r > 2 ? 6 : 3.2, LAYER.STATIC));
      // Roots hold the ground: craters can't undercut a tree (#18).
      this.terrainField.protect(base.x, base.z, base.r * 1.2, base.r * 1.2 + 3);
    }
    // #236: nothing grows through the house one walks into, and no paw goes through its walls.
    this.terrainField.protect(HOME.x, HOME.z, HOME.radius, HOME.radius + 2);
    this.staticHulls = hulls;
    // Ground cover follows craters and cuts instead of floating (#18).
    this.groundSnap = new GroundSnap((x, z) => this.terrainField.heightAt(x, z));
    this.groundSnap.registerTree(this.flora.group);
    const snap = this.groundSnap;
    this.terrainField.onReshape((minX, minZ, maxX, maxZ) => snap.resnap(minX, minZ, maxX, maxZ));
    this.registerSliceables(hullsByPart, trunks);
  }

  /**
   * Ruins, crags and grove trees become sliceable in place (#21): they stay
   * in their batches until a cut promotes them. The great tree, shrines and
   * the Crownless Arch are landmarks and stay whole.
   */
  private registerSliceables(
    hullsByPart: Map<THREE.Mesh, Map<number, Array<{ points: Float32Array; collider: Rapier.Collider | null }>>>,
    trunks: Rapier.Collider[],
  ): void {
    const physics = this.valleyPhysics;
    const field = this.destruction.slices;
    const hullsOf = (parts: BatchPart[]): Array<{ points: Float32Array; collider: Rapier.Collider | null }> => {
      const out: Array<{ points: Float32Array; collider: Rapier.Collider | null }> = [];
      for (const { mesh, part } of parts) {
        const list = hullsByPart.get(mesh)?.get(part);
        if (list) out.push(...list);
      }
      return out;
    };
    const toggle = (hulls: Array<{ points: Float32Array; collider: Rapier.Collider | null }>) => (on: boolean): void => {
      for (const hull of hulls) {
        if (on) hull.collider = physics.addHull(hull.points, LAYER.STATIC);
        else {
          physics.removeCollider(hull.collider);
          hull.collider = null;
        }
      }
    };
    let n = 0;
    for (const [name, root] of [
      ['ruin', this.ruins.group],
      ['crag', this.crags.group],
    ] as const) {
      const meshes: THREE.Mesh[] = [];
      root.traverse((object) => {
        if (object instanceof THREE.Mesh && object.geometry.userData.parts) meshes.push(object);
      });
      for (const parts of groupParts(meshes, { maxRadius: 30 })) {
        const stone = new BatchObject({ id: `${name}-${n++}`, parts, interior: 'stone', colliders: toggle(hullsOf(parts)) });
        stone.stands = () => this.destruction.heals;
        field.register(stone);
      }
    }
    for (const tree of this.flora.groveTrees) {
      const trunk = { collider: trunks[tree.base] as Rapier.Collider | null };
      const base = this.flora.treeBases[tree.base];
      const object = new BatchObject({
          id: `grove-tree-${tree.base}`,
          parts: tree.parts,
          interior: 'wood',
          colliders: (on) => {
            if (on) {
              const y = this.terrainField.heightAt(base.x, base.z);
              trunk.collider = physics.addCylinder(base.x, y - 0.4, base.z, base.r * 0.45, 3.2, LAYER.STATIC);
            } else {
              physics.removeCollider(trunk.collider);
              trunk.collider = null;
            }
          },
        });
      this.groves.push(object);
      field.register(object);
    }
  }

  /** Ground under a static solid is held so it never floats over a crater. */
  private protectFootprint(points: Float32Array): void {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    let minY = Infinity;
    for (let i = 0; i < points.length; i += 3) {
      minX = Math.min(minX, points[i]);
      maxX = Math.max(maxX, points[i]);
      minY = Math.min(minY, points[i + 1]);
      minZ = Math.min(minZ, points[i + 2]);
      maxZ = Math.max(maxZ, points[i + 2]);
    }
    const cx = (minX + maxX) / 2;
    const cz = (minZ + maxZ) / 2;
    // Only parts that rest on the ground (not arches, lintels, floating stones).
    if (minY > this.terrainField.heightAt(cx, cz) + 0.6) return;
    const r = Math.hypot(maxX - minX, maxZ - minZ) / 2;
    this.terrainField.protect(cx, cz, r, r + 2.5);
  }

  /**
   * Grow the landscape (#20): load the nature kit (or its procedural
   * stand-ins), place every biome's layers and build the batch. Called once
   * during boot; ground edits restored earlier are re-seated.
   */
  async growScatter(base: string): Promise<void> {
    if (this.scatterField) return;
    void this.sky.loadPictures();
    const kit = await NatureKit.load(base);
    const t0 = performance.now();
    const placements = (await this.placing) ?? scatter(WORLD_SEED, landSampler(this.terrainField, this.scatterObstacles()));
    if (this.destruction.heals && kit.source === 'flora') this.growAuthored(placements);
    this.scatterRulesMs = performance.now() - t0;
    const field = new ScatterField(this.destruction.scatterHost(), kit, placements, this.flora.windUniforms);
    this.scatterGroup.add(field.group);
    field.heals = this.destruction.heals;
    field.registerSources();
    this.destruction.attachScatter(field);
    this.terrainField.onReshape((minX, minZ, maxX, maxZ) => field.reseat(minX, minZ, maxX, maxZ));
    for (const edit of this.terrainField.edits) {
      if (edit.kind === 'crater') {
        const r = edit.radius * 1.6;
        field.reseat(edit.x - r, edit.z - r, edit.x + r, edit.z + r);
      } else {
        let minX = Infinity;
        let minZ = Infinity;
        let maxX = -Infinity;
        let maxZ = -Infinity;
        for (const p of edit.points) {
          minX = Math.min(minX, p.x);
          minZ = Math.min(minZ, p.z);
          maxX = Math.max(maxX, p.x);
          maxZ = Math.max(maxZ, p.z);
        }
        const r = edit.width * 2;
        field.reseat(minX - r, minZ - r, maxX + r, maxZ + r);
      }
    }
    if (this.pendingBroken) {
      field.restoreBroken(this.pendingBroken);
      this.pendingBroken = null;
    }
    this.scatterField = field;
    this.scatterSource = kit.source;
  }

  private readonly groves: BatchObject[] = [];

  /** The valley's authored trees and boulders, grown from the flora kit in place of the old ones. */
  private growAuthored(placements: Placement[]): void {
    const add = (family: string, kind: Placement['kind'], look: string, x: number, z: number, scale: number, seed: number): void => {
      placements.push({ id: 63 * 0x40000000 + placements.length, family, kind, x, z, yaw: (seed * 2.399) % (Math.PI * 2), scale, tint: seed, region: 'halo-fields', destructible: true, look });
    };
    const LOOK = { blossom: ['cherry', 'cherry-pale', 'cherry-deep'], golden: ['gold', 'lime', 'gold'], green: ['green', 'deep', 'lime'] };
    for (const object of this.groves) object.promote();
    this.flora.retireTrees();
    add('elder', 'tree', 'elder', TREE_POS.x, TREE_POS.z, 1, 3);
    ELDER.y = this.terrainField.heightAt(TREE_POS.x, TREE_POS.z) + 15;
    this.treeFireflies ??= new TreeFireflies((x, z) => this.terrainField.heightAt(x, z));
    placements[placements.length - 1].destructible = false;
    // The great tree stands alone on its knoll.
    const open = (x: number, z: number): boolean => Math.hypot(x - TREE_POS.x, z - TREE_POS.z) > 13.5;
    for (const t of this.flora.groves) if (open(t.x, t.z)) add(t.seed % 3 === 1 ? 'round' : 'cloud', 'tree', LOOK[t.kind][t.seed % 3], t.x, t.z, 0.86 * t.scale, t.seed);
    for (const p of this.destruction.retire(['tree', 'boulder'])) {
      if (p.kind === 'tree' && !open(p.x, p.z)) continue;
      if (p.kind === 'tree') add('cloud', 'tree', [LOOK.blossom, LOOK.green, LOOK.golden][p.variant % 3][p.seed % 2], p.x, p.z, 0.84 * p.scale, p.seed);
      else add('boulder', 'rock', 'granite', p.x, p.z, 1.15 * p.scale, p.seed);
    }
  }

  /** The set-pieces of #128; without their pack the land simply stands without them. */
  raisePlaces(gltf: GLTF | null, village: GLTF | null = null, cove: GLTF | null = null, bearer: GLTF | null = null, home: GLTF | null = null): void {
    if (!gltf || this.places) return;
    const physics = this.valleyPhysics;
    const from = new THREE.Vector3();
    const down = new THREE.Vector3(0, -1, 0);
    const hit = new THREE.Vector3();
    // Rays see colliders only after a step.
    physics.world.step();
    const models = village ? unpack(village) : new Map<string, Piece>();
    const places = new Places(gltf, {
      ground: (x, z) => this.terrainField.heightAt(x, z),
      top: (x, z) => (physics.raycast(from.set(x, 130, z), down, 130, WALK_BLOCKERS, hit) ? hit.y : this.terrainField.heightAt(x, z)),
      physics,
      wind: this.flora.windUniforms,
    }, models, new Map([...(cove ? unpack(cove) : []), ...(bearer ? unpack(bearer) : [])]));
    this.places = places;
    this.group.add(places.group);
    this.valleyGroups.push(places.group);
    places.group.visible = this.zoneId === 'valley';
    this.scatterField?.dress(places);
    if (village) {
      const list = (v: unknown): number[] => (Array.isArray(v) || ArrayBuffer.isView(v) ? Array.from(v as ArrayLike<number>) : []);
      this.destruction.clothe((kind, variant) => {
        const m = models.get(`${kind}-${variant}`) ?? models.get(`${kind}-0`);
        return m ? { solid: m.geometry, glow: models.get(`${kind}-${variant}-glow`)?.geometry ?? models.get(`${kind}-0-glow`)?.geometry ?? null, chimneys: list(m.extras.chimneys), lamps: list(m.extras.lamps) } : null;
      }, places.made, places.glow);
    }
    if (home) this.raiseHome(unpack(home), places);
    places.smoke([...this.destruction.marks('chimney'), ...(this.home ? [this.home.chimney] : [])]);
    for (const w of this.destruction.marks('window')) mood.lamps.push({ x: w.x, y: w.y, z: w.z, reach: 4.6, color: new THREE.Color(0xffa648), power: 1.0 });
  }

  /** #236: 0 out of doors … 1 in the room. */
  private roomLight = 0;
  /** #236: the house in Lastlight one can walk into. */
  home: HomeScene | null = null;

  private raiseHome(pieces: ReadonlyMap<string, Piece>, places: Places): void {
    if (!pieces.has('home')) return;
    this.home = new HomeScene(pieces, { ground: (x, z) => this.terrainField.heightAt(x, z), physics: this.valleyPhysics, made: places.made, glow: places.glow });
    this.group.add(this.home.group);
    this.valleyGroups.push(this.home.group);
  }

  /**
   * #264: the country's plan in stone: walls, bridges, roads, the gateway behind Highbell. Two kilometres from where everybody
   * starts, so it is laid out behind the title (`GameBase.raiseCaldrath`), its paving in a breath of its own; not in the picture yet.
   */
  async raiseKingdom(tiles: readonly number[]): Promise<THREE.Group> {
    // Its land first: heights on the other cores, its roads and waters here in small bites meanwhile.
    await Promise.all([heightsAhead(tiles), this.terrainField.finishFarMask()]);
    const royal = new URLSearchParams(location.search).get('royal') as Royal | null;
    const kingdom = new KingdomBlocks(this.valleyPhysics, (x, z) => this.terrainField.heightAt(x, z), royal ?? 'built');
    this.city = kingdom.city;
    this.cityFloor = kingdom.floor;
    this.terrainField.sinkUnder((x, z, level) => kingdom.floor.sunk(x, z, level), kingdom.floor.rect);
    this.people = kingdom.people;
    await new Promise((resolve) => setTimeout(resolve, 0));
    kingdom.pave();
    this.kingdom.name = 'kingdom';
    for (const mesh of [...kingdom.group.children]) {
      const ball = mesh instanceof THREE.Mesh && mesh.geometry.boundingSphere;
      if (ball && ball.center.x + mesh.position.x + ball.radius < KINGDOM.hall.from) this.kingdom.add(mesh);
    }
    this.gateway = kingdom.group;
    this.cityWater = kingdom.water;
    return kingdom.group;
  }

  /** #280: where the kingdom's stones lie and what is green between them. */
  private cityFloor: FloorMap | null = null;
  /** What of it lies at Highbell and is seen from the coast. */
  private gateway: THREE.Group | null = null;
  private cityWater: readonly THREE.Mesh[] = [];
  private kingdomStands = false;

  /** #265: the capital's finished streets. */
  raiseCapital(files: ReadonlyArray<GLTF | null>, dragon: GLTF | null = null): THREE.Group | null {
    if (!files[0]) return null;
    const capital = new CapitalScene(new Map(files.flatMap((gltf) => (gltf ? [...unpack(gltf)] : []))), this.valleyPhysics, (x, z) => this.terrainField.heightAt(x, z), this.city);
    if (dragon) capital.royal.raiseDragon(dragon, this.valleyPhysics);
    this.raised = capital;
    return capital.group;
  }

  /** #282: who hears the castle's gate. */
  onRoyalGate(heard: (at: THREE.Vector3, what: 'open' | 'close' | 'shut') => void): void {
    if (this.raised) this.raised.royal.onGate = heard;
  }

  /** #282: the castle's gate, and what is drawn for its sake. */
  royalHall(): ReturnType<CapitalScene['royal']['state']> | null {
    return this.capital?.royal.state() ?? null;
  }

  /** Its programs are built: into the picture with it. */
  showCapital(): void {
    if (this.gateway) this.group.add(this.gateway);
    for (const mesh of this.cityWater) waterScene.add(mesh);
    this.kingdomStands = true;
    if (!this.raised) return;
    this.capital = this.raised;
    this.group.add(this.capital.group);
  }

  /** #286: the houses one walks into. */
  get rooms(): Rooms | null {
    return this.capital?.rooms ?? null;
  }

  /** What people hold; it comes with the rooms, before or after the people themselves. */
  private readonly inHands = new Map<string, THREE.BufferGeometry>();
  private readonly held = masonry('town');

  private holdThings(): void {
    const { citizens } = this;
    if (!citizens) return;
    for (const [name, g] of this.inHands) citizens.things.set(name, g);
    this.held.emissive.setRGB(0.42, 0.32, 0.2);
    citizens.stuff = this.held;
  }

  /** The rooms have come; `build` makes their programs before they are seen. */
  async furnishCapital(gltf: GLTF | null, build: (group: THREE.Group) => Promise<void>): Promise<void> {
    const { capital } = this;
    if (!gltf || !capital) return;
    const pieces = unpack(gltf);
    for (const [name, { geometry }] of pieces) if (name.startsWith('cd-hold-')) this.inHands.set(name.slice(8), geometry);
    this.holdThings();
    const group = capital.furnish(pieces);
    await build(group);
    capital.group.add(group);
  }

  /** Raised, not shown yet. */
  private raised: CapitalScene | null = null;

  /** #284: a free seat of Caldrath's within reach of whoever stands there; nobody sits down on somebody. */
  seatNear(at: THREE.Vector3, reach = 1.35): WorldSeat | null {
    if (this.zoneId !== 'valley' || at.x > KINGDOM.hall.from) return null;
    return this.capital?.seats.nearest(at.x, at.y, at.z, reach, (seat) => {
      const other = this.citizens?.standing(seat.x, seat.z, 0.55);
      return other !== null && other !== undefined;
    }) ?? null;
  }

  /** #284: the shop or stall whose wares one stands before. */
  storeNear(at: THREE.Vector3): { store: StoreId; distance: number } | null {
    if (this.zoneId !== 'valley' || !this.capital) return null;
    let best: { store: StoreId; distance: number } | null = null;
    for (const s of this.capital.stores) {
      const distance = Math.hypot(s.x - at.x, s.z - at.z);
      if (distance < s.reach && Math.abs(s.y - at.y) < 1.5 && distance < (best?.distance ?? Infinity)) best = { store: s.store, distance };
    }
    return best;
  }

  /** The white dragon of Caldrath. */
  get dragon(): WhiteDragon | null {
    return this.capital?.royal.dragon ?? null;
  }

  /** #282: whoever stands where the dragon lays its head is moved aside. */
  makeRoom(dt: number, feet: THREE.Vector3): void {
    if (this.zoneId === 'valley') this.dragon?.makeRoom(dt, feet);
  }

  private capital: CapitalScene | null = null;
  private people: readonly Person[] = [];
  /** #266: Caldrath's people, once somebody has come near. */
  citizens: Crowd | null = null;

  /** True once: the player has come so near to the kingdom that its people are wanted. */
  wantsPeople(at: THREE.Vector3): boolean {
    if (this.peopleAsked || !this.capital || this.zoneId !== 'valley' || at.x > KINGDOM.hall.from + 260) return false;
    return (this.peopleAsked = true);
  }

  private peopleAsked = false;

  /** #276: Darius Dragonheart, once somebody has come to his city. */
  king: KingBody | null = null;
  private kingAsked = false;

  /** True once: the player has come so near to the capital that its king is wanted. */
  wantsKing(at: THREE.Vector3): boolean {
    const { x, z } = KINGDOM.capital;
    if (this.kingAsked || !this.capital || this.zoneId !== 'valley' || Math.hypot(at.x - x, at.z - z) > 560) return false;
    return (this.kingAsked = true);
  }

  /** His body, not in the picture yet: its programs are built first (`enthrone`). */
  makeKing(make: (castle: THREE.Object3D, ground: (x: number, z: number) => number, dragon: () => WhiteDragon | null, physics: Physics) => KingBody): KingBody | null {
    if (!this.capital) return null;
    return make(this.capital.royal.outside, (x, z) => kingdomFloor(x, z, this.terrainField.heightAt(x, z)) + LAID, () => this.dragon, this.valleyPhysics);
  }

  /** Sebastian beside the throne; as with the king, his programs are built before he is seen (`attend`). */
  makeAdvisor(make: (castle: THREE.Object3D, physics: Physics) => Advisor): Advisor | null {
    return this.capital && make(this.capital.royal.outside, this.valleyPhysics);
  }

  advisor: Advisor | null = null;

  attend(advisor: Advisor): void {
    this.advisor = advisor;
    this.group.add(advisor.group);
    this.valleyGroups.push(advisor.group);
  }

  enthrone(king: KingBody): void {
    this.king = king;
    this.group.add(king.group);
    this.valleyGroups.push(king.group);
  }

  /** #285: Borin Emberhand, once somebody comes near the market. */
  smith: SmithBody | null = null;
  private smithAsked = false;
  private get smithy(): Stand | undefined {
    return this.city.find((s) => s.name === 'cd-shop-smith');
  }

  /** True once: his forge is near enough to be seen soon. */
  wantsSmith(at: THREE.Vector3): boolean {
    if (this.smithAsked || !this.capital || this.zoneId !== 'valley' || Math.hypot(at.x - KINGDOM.capital.x, at.z - KINGDOM.capital.z) > 560) return false;
    const shop = this.smithy;
    if (!shop || Math.hypot(at.x - shop.x, at.z - shop.z) > 150) return false;
    return (this.smithAsked = true);
  }

  makeSmith(make: (shop: Stand, physics: Physics) => SmithBody): SmithBody | null {
    const shop = this.smithy;
    return this.capital && shop ? make(shop, this.valleyPhysics) : null;
  }

  employ(smith: SmithBody): void {
    this.smith = smith;
    this.group.add(smith.group);
    this.valleyGroups.push(smith.group);
  }

  /** #281: how often one has talked with somebody this time in the world: they do not say the same again. */
  private readonly visits = new Map<number, number>();

  private villager(id: number): Voice {
    const { name, trade, lines } = FOLK[id];
    const visit = this.visits.get(id) ?? 0;
    return {
      name, trade, lines,
      get talk() {
        return villagerTalk(id, trade, lines, visit);
      },
    };
  }

  /** Whoever can be spoken to: Lastlight's folk by their place in `FOLK`, Caldrath's people from `CITIZEN` on. */
  readonly talk = {
    nearest: (x: number, z: number, reach: number): { id: number; distance: number } | null => {
      const king = this.king?.near(x, z, reach);
      const aide = this.advisor?.near(x, z, reach);
      if (aide && (!king || aide < king)) return { id: ADVISOR, distance: aide };
      if (king) return { id: KING, distance: king };
      const smith = this.smith?.near(x, z, reach);
      if (smith) return { id: SMITH, distance: smith };
      const other = this.citizens?.nearest(x, z, reach);
      return other ? { id: other.id + CITIZEN, distance: other.distance } : this.townsfolk.nearest(x, z, reach);
    },
    face: (id: number, out: THREE.Vector3): boolean => (id === KING ? (this.king?.face(out) ?? false) : id === ADVISOR ? (this.advisor?.face(out) ?? false) : id === SMITH ? (this.smith?.face(out) ?? false) : id >= CITIZEN ? (this.citizens?.face(id - CITIZEN, out) ?? false) : this.townsfolk.face(id, out)),
    greet: (id: number, x: number, z: number): void => (id === KING ? this.king?.greet(x, z) : id === ADVISOR ? this.advisor?.greet(x, z) : id === SMITH ? this.smith?.greet(x, z) : id >= CITIZEN ? this.citizens?.greet(id - CITIZEN, x, z) : this.townsfolk.greet(id, x, z)),
    voice: (id: number): Voice => (id === KING && this.king ? this.king.voice() : id === ADVISOR && this.advisor ? this.advisor.voice(this.king?.place ?? 'throne', mood.hour) : id === SMITH && this.smith ? this.smith.voice() : id >= CITIZEN && this.citizens ? this.citizens.voice(id - CITIZEN, this.visits.get(id)) : this.villager(id)),
    /** Which line of theirs is up; null: they part. */
    said: (id: number, line: Line | null): void => {
      if (id === KING) this.king?.said(line);
      else if (id === ADVISOR) this.advisor?.said(line);
      else if (id === SMITH) this.smith?.said(line);
      else if (!line) this.visits.set(id, (this.visits.get(id) ?? 0) + 1);
    },
    chose: (id: number, choice: Choice): void => {
      if (id === KING) this.king?.hears(choice);
      else if (id === SMITH) this.smith?.hears(choice);
    },
    /** Whether they are so far that the line can be heard. */
    ready: (id: number): boolean => id !== KING || (this.king?.ready ?? true),
    /** Everybody worth a look for whoever clicks. */
    each: (visit: (id: number) => void): void => {
      for (let id = 0; id < FOLK.length; id++) visit(id);
      if (this.citizens) for (const id of this.citizens.talkers()) visit(id + CITIZEN);
      if (this.king) visit(KING);
      if (this.advisor) visit(ADVISOR);
      if (this.smith) visit(SMITH);
    },
  };

  peopleCaldrath(make: (people: readonly Person[], ground: (x: number, z: number) => number) => Crowd): Crowd {
    this.citizens = make([...this.people, ...lodgers(this.rooms?.places ?? [], this.city)], (x, z) => kingdomFloor(x, z, this.terrainField.heightAt(x, z)));
    const { rooms } = this;
    if (rooms) {
      this.citizens.roomsShown = rooms.seen;
      rooms.knocks = this.citizens.knocks;
    }
    this.holdThings();
    this.group.add(this.citizens.group);
    this.valleyGroups.push(this.citizens.group);
    return this.citizens;
  }

  private city: readonly Stand[] = [];

  /** #152: what stands round the Hollow Court. */
  private court: CourtScene | null = null;

  raiseCourt(gltf: GLTF | null): void {
    if (!gltf || this.court || !this.places) return;
    this.court = new CourtScene(unpack(gltf), { ground: (x, z) => this.terrainField.heightAt(x, z), physics: this.valleyPhysics, glow: this.places.glow });
    this.group.add(this.court.group);
    this.valleyGroups.push(this.court.group);
  }

  /** #239: Highbell and the road to it. */
  private highbell: HighbellScene | null = null;
  private verge: Verge | null = null;
  private readonly vergeEye = { value: new THREE.Vector4() };

  raiseHighbell(gltf: GLTF | null): void {
    const places = this.places;
    if (!gltf || this.highbell || !places) return;
    this.highbell = new HighbellScene(unpack(gltf), {
      ground: (x, z) => this.terrainField.heightAt(x, z),
      physics: this.valleyPhysics,
      glow: places.glow,
      fall: places.fallMaterial(),
      waterScene,
      stand: (name, x, y, z, yaw, scale) => void places.stand(name, x, y, z, yaw, scale),
    });
    this.group.add(this.highbell.group);
    this.valleyGroups.push(this.highbell.group);
    const t = this.terrainField;
    this.verge = new Verge({ ground: (x, z) => t.heightAt(x, z), road: (x, z) => t.pathEdge(x, z), water: (x, z) => t.waterMask(x, z, 0.3), wind: this.flora.windUniforms, focus: this.vergeEye });
    this.group.add(this.verge.group);
    this.valleyGroups.push(this.verge.group);
  }

  /** #299. */
  private amberfall: AmberfallScene | null = null;
  private amberAsked = false;

  /** Somebody comes near the glen for the first time. */
  wantsAmberfall(at: THREE.Vector3): boolean {
    if (this.amberAsked || this.zoneId !== 'valley' || !this.places || Math.hypot(at.x - AMBER.x, at.z - AMBER.z) > 460) return false;
    return (this.amberAsked = true);
  }

  raiseAmberfall(gltf: GLTF, base: string): THREE.Group | null {
    if (this.amberfall || !this.places) return null;
    this.amberfall = new AmberfallScene(gltf, { ground: (x, z) => this.terrainField.heightAt(x, z), physics: this.valleyPhysics, waterScene, base });
    return this.amberfall.group;
  }

  /** Its programs are built: into the picture. */
  showAmberfall(): void {
    if (!this.amberfall) return;
    this.group.add(this.amberfall.group);
    this.valleyGroups.push(this.amberfall.group, this.amberfall.over);
  }

  private creatures: Creatures | null = null;
  /** #140: butterflies, moths, dragonflies, koi and drifting lights, round the viewer. */
  private small: SmallLife | null = null;
  /** #236: shells and mushrooms to pick up. */
  readonly finds: Finds;
  private readonly smallStir: Stir = { x: 0, y: 0, z: 0, speed: 0, bang: null };

  /** Before the boot's compile: it brings shaders of its own. */
  raiseSmallLife(): void {
    if (this.small) return;
    const t = this.terrainField;
    this.small = new SmallLife({
      ground: (x, z) => t.heightAt(x, z),
      water: (x, z) => this.waterAt(x, z),
      suits: (kind, x, z) => this.suits(kind, x, z),
    });
    this.group.add(this.small.group);
    this.small.visible = this.zoneId === 'valley';
  }

  /** The level of pond, brook or river there; -Infinity on dry land. */
  private waterAt(x: number, z: number): number {
    return this.terrainField.waterMask(x, z, 0) > 0.3 ? this.waterLevel(x, z) : -Infinity;
  }

  private waterLevel(x: number, z: number): number {
    const level = this.terrainField.waterLevelNear(x, z);
    if (level > -Infinity) return level;
    for (const b of BROOKS) if (brookAt(b.nodes, x, z, _heard) < b.half) return _heard[0];
    return level;
  }

  /** In a room one can walk into: no moth's and no firefly's place. */
  private roofed(x: number, z: number): boolean {
    return insideHome(x, z) || (this.rooms?.over(x, z) ?? false);
  }

  private suits(kind: SmallKind, x: number, z: number): number {
    if (this.roofed(x, z)) return 0;
    const region = outerness(x, z) > 0.5 ? sectorAt(x, z) : 'halo-fields';
    const dark = mood.night;
    const day = (1 - Math.min(1, dark * 2)) * (1 - mood.rain);
    const t = this.terrainField;
    switch (kind) {
      case 'butterfly': {
        const much = { 'flower-hills': 1, 'halo-fields': 0.9, 'hot-springs': 0.7, glasswater: 0.7, emberwick: 0.6 }[region as string] ?? 0;
        return much > 0 && t.waterMask(x, z, 0) < 0.1 && t.pathEdge(x, z) > -0.4 ? much * day : 0;
      }
      case 'moth':
        return region === 'whisperwood' ? 0.55 : region === 'beach' || region === 'pale-steppe' ? 0 : 0.3 * dark;
      case 'glow':
        return region === 'whisperwood' ? 0.4 + 0.6 * dark : 0;
      case 'dragonfly':
        return region !== 'pale-steppe' && region !== 'beach' && t.waterMask(x, z, 0.4) > 0.05 ? day : 0;
      case 'koi':
        return region !== 'pale-steppe' && region !== 'beach' && t.waterMask(x, z, 0) > 0.6 ? 1 : 0;
    }
  }

  get smallLife(): SmallLife | null {
    return this.small;
  }

  /** Held ground is stone or roots, not for paws; but Lastlight's circle (#233) is a floor, up to the monument's steps. */
  private walkable(x: number, z: number, bulk: number): boolean {
    const out = Math.hypot(x - TOWN.x, z - TOWN.z);
    return out < TOWN.plaza + 0.4 ? out > 4.3 + bulk : !this.terrainField.isProtected(x, z, 0.3);
  }

  /** #140: the animals, once their bodies are here. Without them the land is simply quieter. */
  raiseCreatures(models: ReadonlyMap<CreatureKind, GLTF>): void {
    if (this.creatures || models.size === 0) return;
    const t = this.terrainField;
    // The city comes later than its animals: until it stands, its land is land like any other.
    let known: Paws | null = null;
    const city = (): Paws | null => (known ??= this.city.length > 0 ? paws(this.city) : null);
    this.creatures = new Creatures(models, {
      water: (x, z) => this.waterAt(x, z),
      roofs: () => this.destruction.marks('chimney'),
      ground: (x, z) => t.heightAt(x, z) + (city()?.floor(x, z) ?? 0),
      road: (x, z) => (city()?.floor(x, z) ?? 0) > 0 || t.pathEdge(x, z) < 0.2,
      open: (x, z, bulk) => city()?.open(x, z, bulk) ?? (t.waterMask(x, z, 0.1) < 0.02 && this.walkable(x, z, bulk) && !this.scatterField?.trunkAt(x, z, bulk) && this.destruction.matterAt(x, z) === null),
    });
    this.group.add(this.creatures.group);
    this.valleyGroups.push(this.creatures.group);
    this.creatures.group.visible = this.zoneId === 'valley';
  }

  private horse: Steed | null = null;

  /** #239: the hero's own horse, in the valley and in the Training Grounds; null until its body is loaded. */
  get steed(): Steed | null {
    return this.horse;
  }

  raiseSteed(model: GLTF | undefined): void {
    if (this.horse || !model) return;
    this.horse = new Steed(model);
    this.group.add(this.horse.group);
  }

  /** How far the hero is inside one of the halls (0–1). */
  private indoors = 0;

  /** Debug surface of the animals (#140). */
  get wildlife(): Creatures | null {
    return this.creatures;
  }

  /** #128: what a listener at (x, z) has around: running water, a shore, falling water, lit homes. */
  surroundings(x: number, z: number): { weights: Readonly<typeof mood.weights>; brook: number; shore: number; fall: number; homes: number; night: number; evening: boolean; rain: typeof _near.rain } {
    const near = _near;
    Object.assign(near.rain, this.rain.map.cover);
    // Behind the walls of a hall it is far away.
    near.rain.amount = mood.rain * (1 - 0.72 * this.indoors);
    near.rain.wet = mood.wet;
    near.night = mood.night;
    near.evening = mood.shares[2] + mood.shares[3] > 0.5;
    near.weights = mood.weights;
    near.brook = near.shore = near.fall = near.homes = 0;
    if (this.zoneId !== 'valley') return near;
    const close = (d: number, from: number, to: number): number => 1 - smoothstep(from, to, d);
    this.terrainField.streamAt(x, z, _heard);
    near.brook = close(_heard[0], 2, 20);
    for (const b of BROOKS) near.brook = Math.max(near.brook, close(brookAt(b.nodes, x, z, _heard), 2, 22));
    for (const b of WATER_BODIES) if (b.kind !== 'splash') near.shore = Math.max(near.shore, close((pondNorm(x, z, b) - 1) * b.radius, 0, 16) * (b.radius > 15 ? 1 : 0.5));
    near.fall = Math.max(close(Math.hypot(x - WATERFALL_POS.x, z - WATERFALL_POS.z), 6, 42), close(Math.hypot(x + 4, z + 180), 8, 60) * 0.8);
    near.homes = close(Math.hypot(x - EMBERWICK.x, z - EMBERWICK.z), 26, 52);
    return near;
  }

  private places: Places | null = null;
  private readonly ambience = new Ambience();
  /** #139 */
  private readonly rain = new Rain({
    ground: (x, z) => this.terrainField.heightAt(x, z),
    water: (x, z) => this.waterTop(x, z),
    // #282: over the dragon's court a vault of light keeps it out.
    roof: (x, z, fromY, depth) => Math.max(this.valleyPhysics.surfaceBelow(x, z, fromY, depth), this.capital?.royal.vault(x, z) ?? -Infinity),
    crown: (x, z) => {
      for (const [tx, tz, r, up] of BIG_CROWNS) if (Math.hypot(x - tx, z - tz) < r) return this.terrainField.heightAt(tx, tz) + up;
      return this.scatterField?.crownOver(x, z) ?? -Infinity;
    },
    hard: (x, z) => this.terrainField.pathEdge(x, z) < 0 || Math.hypot(x - TOWN.x, z - TOWN.z) < TOWN.plaza,
  });

  /**
   * #139: the nearest place under an eave, an awning or a bridge with room to stand, and nothing in the way there.
   * Within 16 m of (x, z); about 150 short rays at most.
   */
  private drySpot(x: number, z: number, taken: ReadonlyArray<{ x: number; z: number }>): { x: number; z: number } | null {
    const physics = this.valleyPhysics;
    const from = this.terrainField.heightAt(x, z);
    for (let r = 1; r <= 16; r += 1) {
      for (let i = 0, n = Math.min(24, 8 + r * 2); i < n; i++) {
        const a = (i / n) * Math.PI * 2 + r * 0.7;
        const [px, pz] = [x + Math.sin(a) * r, z + Math.cos(a) * r];
        if (this.roofed(px, pz)) continue;
        const y = this.terrainField.heightAt(px, pz);
        const over = physics.raycast(_vecRay.set(px, y + 0.6, pz), _up, 7, WALK_BLOCKERS);
        if (!over || over.distance < 1.5) continue;
        // Well under it, not at its edge.
        if (!COVERED.every(([dx, dz]) => physics.raycast(_vecRay.set(px + dx, y + 1.5, pz + dz), _up, 6, WALK_BLOCKERS))) continue;
        // On the ground itself, not on a step or in a barrel.
        if (physics.surfaceBelow(px, pz, y + 1.4, 1.3) > y + 0.12) continue;
        if (taken.some((t) => Math.hypot(t.x - px, t.z - pz) < 1.1)) continue;
        // A body's width of room all the way, at the knee and at the chest.
        _dryFrom.set(x, from + 0.75, z);
        _dryTo.set(px, y + 0.75, pz);
        if (physics.sphereCast(_dryFrom, _dryTo, 0.28, WALK_BLOCKERS) < 1) continue;
        _dryFrom.y += 0.65;
        _dryTo.y += 0.65;
        if (physics.sphereCast(_dryFrom, _dryTo, 0.28, WALK_BLOCKERS) < 1) continue;
        return { x: px, z: pz };
      }
    }
    return null;
  }

  /** #139 (debug): what falls, what is wet, what is over and round the hero, and the cell a drop at (x, z) meets. */
  rainState(x: number, z: number): { hold: WeatherHold; clock: number; amount: number; wet: number; here: number; cover: Rain['map']['cover']; top: number; drawn: boolean } {
    return { hold: weather.hold, clock: weather.clock, amount: weather.amount, wet: weather.wet, here: mood.rain, cover: { ...this.rain.map.cover }, top: this.rain.map.topAt(x, z), drawn: this.rain.drawn };
  }
  /** #138: lamps and windows seen from afar; the fireflies of the great tree. */
  private readonly farLights = new FarLights();
  private treeFireflies: TreeFireflies | null = null;

  /** #152: a boss takes the light of the place and reddens what is left (0–1). */
  setDread(amount: number): void {
    this.dread = amount;
    mood.dread = amount;
    // The black sun and the grooves in the floor burn up as the day goes.
    if (this.court) this.court.light = Math.min(1, 0.3 + amount * 1.35);
    this.terrainField.courtLight = 0.35 + amount * 1.5;
    this.applyGloom();
  }

  /** #152: the Hollow Court's burning sky (0–1); `now` without a passage. */
  setCourtSky(amount: number, now = false): void {
    mood.courtTo = amount;
    if (now) mood.court = amount;
  }

  private applyGloom(): void {
    // The deeper of the two darknesses, not their sum.
    this.gloom = Math.max(this.drawnIn, this.dread);
    mood.gloom = this.gloom;
    // Under a boss's sky the figures keep more of their light: a fight has to read.
    this.sun.intensity = SUN_INTENSITY * (1 - (this.dread >= this.drawnIn ? 0.3 : 0.62) * this.gloom);
  }

  /**
   * #25 Dawnbringer: dim the sun and the sky light (0 = normal, 1 = the valley's
   * light all drawn into the sphere) and bend the grass in toward the hero (#51).
   */
  setGloom(amount: number, gather = amount): void {
    const g = THREE.MathUtils.clamp(amount, 0, 1);
    if (Math.abs(g - this.drawnIn) < 1e-3 && Math.abs(gather - this.gather) < 1e-3) return;
    this.drawnIn = g;
    this.gather = THREE.MathUtils.clamp(gather, 0, 1);
    this.applyGloom();
  }

  /** #25: a storm of rubble thrown out from a big impact (pooled debris, budgeted). */
  /** #26: loose rocks for Twin Gravity's Collapse to gather (no blast). */
  spawnRubble(x: number, z: number, count: number, spread: number): number {
    return this.activeDestruction.debris.spawn({
      x,
      y: this.heightAt(x, z) + 0.4,
      z,
      count,
      colors: [0x9a8f7e, 0x857a68, 0xb3a58a, 0x6f6455],
      material: 'stone',
      spread,
      height: 1.2,
      speed: 1,
      up: 3,
    });
  }

  /** #26: the direction toward the (dead) sun, for the Sanctum's eclipse. */
  sunDirection(out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.sunDir);
  }

  /** #101: loose rocks flying from a point, pushed along (pushX, pushZ). */
  rubble(x: number, y: number, z: number, count: number, size: number, pushX = 0, pushZ = 0): number {
    if (this.firm) return 0;
    return this.activeDestruction.debris.spawn({ x, y, z, count, size, colors: [0xa58763, 0xb79c74, 0x86694a, 0x9a8362], material: 'stone', spread: 0.5, height: 0.5, speed: 3.4, up: 3.6, pushX, pushZ });
  }

  debrisStorm(x: number, z: number, radius: number, count: number): number {
    if (this.firm) return 0;
    const debris = this.activeDestruction.debris;
    const y = this.heightAt(x, z);
    let spawned = 0;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      const r = radius * 0.55;
      spawned += debris.spawn({
        x: x + Math.sin(a) * r,
        y: this.heightAt(x + Math.sin(a) * r, z + Math.cos(a) * r) + 1,
        z: z + Math.cos(a) * r,
        count: Math.ceil(count / 4),
        colors: [0x9a8f7e, 0x857a68, 0xb3a58a, 0x6f6455],
        material: 'stone',
        spread: radius * 0.3,
        height: 6,
      });
    }
    debris.blast(x, y, z, radius * 1.4, 9);
    return spawned;
  }

  /** Right before a frame: the animals that are in it. */
  drawCreatures(eye: THREE.Vector3): void {
    this.creatures?.draw(eye);
    this.horse?.draw(eye, inView);
  }

  /** Trampling (#20): enemies near by part the grass. */
  trample(enemies: readonly { pos: THREE.Vector3; radius: number; alive: boolean }[], focus: THREE.Vector3): void {
    for (const { pos, radius, alive } of enemies) {
      if (!alive || Math.abs(pos.x - focus.x) > 18 || Math.abs(pos.z - focus.z) > 18) continue;
      this.grass.part(pos.x, pos.z, pos.y - this.heightAt(pos.x, pos.z), 0, 0, radius * 1.25 + 0.3);
    }
  }

  private readonly partedAt = new THREE.Vector3();

  /** How much blade grass a 1 m cell carries (#20), before crater scars. */
  private grassDensity(x: number, z: number): number {
    const t = this.terrainField;
    if (t.waterMask(x, z, 0.15) > 0.02) return 0;
    if (Math.hypot(x - TOWN.x, z - TOWN.z) < TOWN.plaza + 0.2 || homeGrass(x, z) === 0) return 0;
    const court = this.cityFloor?.lawn(x, z) ?? courtGrass(x, z) * bellGrass(x, z) * amberGrass(x, z);
    if (court <= 0) return 0;
    const e = 0.7;
    const gx = t.heightAt(x + e, z) - t.heightAt(x - e, z);
    const gz = t.heightAt(x, z + e) - t.heightAt(x, z - e);
    const slope = Math.hypot(gx, gz) / (2 * e);
    let d = 1 - smoothstep(0.55, 0.9, slope);
    const path = t.pathEdge(x, z);
    // The spawn clearing grew green again (Terrain.buildMask), so its paths carry a lawn.
    // Laid slabs near the town stay clear: it is walked every day.
    const lawn = 0.12 * smoothstep(74, 104, Math.hypot(x - TOWN.x, z - TOWN.z)) + 0.6 * (1 - smoothstep(6, 13, Math.hypot(x, z - 10)));
    // The big road of the Bell Coast is ridden bare.
    if (path < 0.25 && Math.hypot(x + 380, z - 600) < 430) return 0;
    d *= path < 0 ? lawn : lawn + (1 - lawn) * smoothstep(0, 1.2, path);
    if (t.isProtected(x, z)) d *= 0.2;
    return d * court;
  }

  private scatterObstacles(): Obstacles {
    return { sites: RESERVED_SITES.map(({ x, z, r }) => ({ x, z, r })), solids: this.crags.footprints(), bases: this.flora.treeBases, props: this.destruction.propFootprints(), held: this.terrainField.held };
  }

  /** Scatter numbers for the debug API and the world checks (#20). */
  get scatterInfo(): (ScatterField['stats'] & { rulesMs: number; source: string; checksum: string }) | null {
    const field = this.scatterField;
    if (!field) return null;
    return { ...field.stats, lod: [...field.stats.lod], rulesMs: this.scatterRulesMs, source: this.scatterSource, checksum: scatterChecksum(field.placements) };
  }

  /** #137: the trees that stand in the world (the scatter and the islands'), for the maps. */
  mapTrees(): Array<{ x: number; z: number; look: string; scale: number }> {
    const isles = this.places?.isleTrees.map(([x, , z, scale, autumn]) => ({ x, z, look: autumn ? 'amber' : 'green', scale })) ?? [];
    return [...(this.scatterField?.mapTrees() ?? []), ...isles];
  }

  get scatter(): ScatterField | null {
    return this.scatterField;
  }

  /** The valley's ground edits for the save (#18). Coordinates kept to 1 cm. */
  saveState(): SavedWorld {
    // The healing world has nothing to remember.
    if (this.destruction.heals) return { version: 1, edits: [], ruins: [], voxel: [], felled: [] };
    const r = (v: number): number => Math.round(v * 100) / 100;
    // The kept footing and an unfinished trench's length replay with the edit (#66, #100).
    const kept = (edit: { spare?: [number, number, number, number]; upTo?: number }): Pick<Extract<SavedTerrainEdit, { kind: 'cut' }>, 'spare' | 'upTo'> => ({
      ...(edit.spare ? { spare: edit.spare.map(r) as [number, number, number, number] } : {}),
      ...(edit.upTo !== undefined ? { upTo: r(edit.upTo) } : {}),
    });
    const edits: SavedTerrainEdit[] = this.terrainField.edits.map((edit) =>
      edit.kind === 'crater'
        ? { kind: 'crater', x: r(edit.x), z: r(edit.z), radius: r(edit.radius), depth: Math.round(edit.depth * 1000) / 1000, seed: Math.round(edit.seed * 1e4) / 1e4, ...kept(edit) }
        : { kind: 'cut', points: edit.points.map((p) => ({ x: r(p.x), z: r(p.z) })), width: r(edit.width), depth: Math.round(edit.depth * 1000) / 1000, seed: Math.round(edit.seed * 1e4) / 1e4, ...kept(edit) },
    );
    return {
      version: 1,
      edits,
      ruins: this.destruction.ruinIds(),
      voxel: this.voxels.editLog.map((op) => op.slice()),
      felled: this.scatterField ? this.scatterField.brokenIds() : (this.pendingBroken ?? []),
    };
  }

  /**
   * Replay saved ground edits onto the valley (after `resetDestruction`): the
   * terrain, its damage, and the scorched ground cover. Returns the count applied.
   */
  restoreEdits(world: SavedWorld | undefined): number {
    // Saves from before the world healed: it has, by now.
    if (this.destruction.heals) return 0;
    if (world && Array.isArray(world.ruins)) this.destruction.restoreRuins(world.ruins);
    if (world && Array.isArray(world.voxel)) this.voxels.restore(world.voxel);
    if (world && Array.isArray(world.felled)) {
      const ids = world.felled.filter((id): id is number => Number.isFinite(id));
      if (this.scatterField) this.scatterField.restoreBroken(ids);
      else this.pendingBroken = ids;
    }
    if (!world || !Array.isArray(world.edits) || world.edits.length === 0) return 0;
    const applied = this.terrainField.applyEdits(world.edits as TerrainEdit[]);
    for (const edit of world.edits) {
      if (edit.kind === 'crater') this.flora.scorchGround(edit.x, edit.z, edit.radius * 1.05);
      else if (edit.kind === 'cut' && Array.isArray(edit.points)) {
        for (let i = 0; i < edit.points.length; i += 3) {
          const p = edit.points[i];
          if (this.terrainField.waterMask(p.x, p.z, 0.2) < 0.35) this.flora.scorchGround(p.x, p.z, Math.max(0.9, edit.width * 1.2));
        }
      }
    }
    return applied;
  }

  /** Terrain v2 surface for `window.__aurelith.terrain` (#18). */
  terrainDebug(): {
    stats: () => ReturnType<Terrain['stats']> & { zone: WorldZone; snap: GroundSnap['stats'] | null; size: number };
    carve: (x: number, z: number, radius: number, depth: number) => { ok: boolean; ms: number; meshBytes: number; damageBytes: number; nodes: number };
    sample: (x: number, z: number, radius: number, count?: number) => Array<{ x: number; z: number; error: number }>;
    facets: (value?: number) => number;
    edits: () => TerrainEdit[];
    /** Height tiles that exist (`scripts/boot-tiles.ts`). */
    tiles: () => number[];
    prepare: (force?: boolean) => void;
    heightAt: (x: number, z: number) => number;
  } {
    return {
      stats: () => ({
        ...this.activeTerrain.stats(),
        zone: this.zoneId,
        snap: this.zoneId === 'valley' && this.groundSnap ? { ...this.groundSnap.stats } : null,
        size: this.activeTerrain.size,
      }),
      carve: (x, z, radius, depth) => {
        const terrain = this.activeTerrain;
        terrain.resetUploadCounters();
        const t0 = performance.now();
        const ok = terrain.carveCrater(x, z, radius, depth);
        const ms = performance.now() - t0;
        const stats = terrain.stats();
        return { ok, ms, meshBytes: stats.chunks?.lastEditBytes ?? 0, damageBytes: stats.damageUploadBytes, nodes: stats.chunks?.lastEditNodes ?? 0 };
      },
      sample: (x, z, radius, count = 200) => (this.zoneId === 'valley' && this.groundSnap ? this.groundSnap.sample(x, z, radius, count) : []),
      facets: (value) => {
        const material = this.activeTerrain.material;
        if (value !== undefined) material.facets = value;
        return material.facets;
      },
      edits: () => this.activeTerrain.edits.slice(),
      tiles: () => this.activeTerrain.store.keys,
      prepare: (force = true) => this.prepareTerrain(force),
      heightAt: (x, z) => this.activeTerrain.heightAt(x, z),
    };
  }

  /** Ground-cover snapping (#18), for the harness. */
  groundSnap: GroundSnap | null = null;

  /** Static hull count, for the debug readout. */
  staticHulls = 0;

  /** The active zone's physics world. */
  get physics(): Physics {
    return this.arena && this.zoneId === 'training' ? this.arena.physics : this.valleyPhysics;
  }

  /** The player's kinematic body in the active zone (created on first use per zone). */
  get playerMover(): CharacterMover {
    const physics = this.physics;
    let mover = this.movers.get(physics);
    if (!mover) {
      mover = new CharacterMover(physics, 0.38, 1.75, 0.36, LAYER.PLAYER, LAYER.DEBRIS);
      this.movers.set(physics, mover);
    }
    return mover;
  }

  /** #82: a rival's body, as solid as the player's. */
  get rivalMover(): CharacterMover {
    const { physics } = this;
    let mover = this.rivalMovers.get(physics);
    if (!mover) {
      mover = new CharacterMover(physics, 0.38, 1.75, 0.36, LAYER.PLAYER, LAYER.DEBRIS);
      this.rivalMovers.set(physics, mover);
    }
    return mover;
  }

  private readonly rivalMovers = new Map<Physics, CharacterMover>();

  /** Shared enemy movement probes, one per (rounded) radius per zone. */
  enemyMover(radius: number): CharacterMover {
    const physics = this.physics;
    const r = Math.max(0.3, Math.min(1.6, Math.round(radius * 5) / 5));
    const key = `enemy-${r}`;
    const cache = this.enemyMovers.get(physics) ?? new Map<string, CharacterMover>();
    this.enemyMovers.set(physics, cache);
    let mover = cache.get(key);
    if (!mover) {
      // Probes never collide in the simulation (membership only for queries).
      mover = new CharacterMover(physics, r, Math.max(1.2, r * 2.2), 0.3, LAYER.ENEMY, 0);
      cache.set(key, mover);
    }
    return mover;
  }

  private readonly enemyMovers = new Map<Physics, Map<string, CharacterMover>>();

  /**
   * Walkable ground under a character at height `fromY`: the terrain, or a
   * static surface (bridge deck, dais, step, slab) up to a step above the feet.
   */
  groundAt(x: number, z: number, fromY: number, depth = 4.4): number {
    const terrain = this.heightAt(x, z);
    // #53: no "far above the terrain" shortcut: a slab or spire top stands
    // 20+ m over the heightfield and is still the ground under the feet.
    if (fromY + 0.38 <= terrain) return terrain;
    const surface = this.physics.surfaceBelow(x, z, fromY + 0.38, depth);
    // #175: the floor of a moored boat, exact and without waiting for the physics step.
    const boat = this.zoneId === 'valley' ? (this.places?.boatFloor(x, z, fromY + 0.38) ?? -Infinity) : -Infinity;
    return Math.max(surface, boat, terrain);
  }

  /** #175: brings the moored boats up to date; feet standing in one go with it. */
  floatBoats(feet: THREE.Vector3, standing: boolean): void {
    if (this.zoneId !== 'valley' || !this.places || feet.z < 600) return;
    this.places.float();
    if (standing) this.places.carry(feet);
  }

  /**
   * #53: the walkable top of a ledge just ahead of the feet, at most `reach`
   * above them, with room to stand on it; -Infinity when there is none (no
   * ledge, a wall taller than the reach, or a ceiling over the lip).
   */
  ledgeAhead(x: number, z: number, dirX: number, dirZ: number, feetY: number, reach: number): number {
    const px = x + dirX * LEDGE_PROBE;
    const pz = z + dirZ * LEDGE_PROBE;
    const from = feetY + reach + 0.05;
    const top = Math.max(this.physics.surfaceBelow(px, pz, from, reach + 0.05), this.heightAt(px, pz));
    if (!(top > feetY + 0.05) || top > feetY + reach) return -Infinity;
    // Room to stand: nothing over the lip, and the column we rise through is clear.
    _ledgeFrom.set(px, top + 0.06, pz);
    if (this.physics.raycast(_ledgeFrom, _up, 1.7, WALK_BLOCKERS, _ledgeHit)) return -Infinity;
    _ledgeFrom.set(x, feetY + 1.6, z);
    if (this.physics.raycast(_ledgeFrom, _up, Math.max(0.1, top - feetY + 0.2), WALK_BLOCKERS, _ledgeHit)) return -Infinity;
    return top;
  }

  /** Debug/test surface for physics (#5): stats, prop bounds, ray queries. */
  physicsDebug(): {
    stats: () => Record<string, number>;
    toggle: (on?: boolean) => boolean;
    props: () => Array<{ kind: string; alive: boolean; min: number[]; max: number[] }>;
    raycast: (origin: { x: number; y: number; z: number }, dir: { x: number; y: number; z: number }, max?: number) => number[] | null;
    groundAt: (x: number, z: number, fromY: number) => number;
    spawnDebris: (x: number, z: number, count: number, material?: 'stone' | 'earth' | 'wood' | 'tile' | 'leaf') => number;
    reset: () => void;
  } {
    return {
      stats: () => {
        const physics = this.physics;
        const destruction = this.activeDestruction;
        return {
          ...physics.stats,
          debris: destruction.activeDebris,
          debrisBodies: destruction.debris.bodyCount,
          staticHulls: this.staticHulls,
          worldBodies: physics.world.bodies.len(),
          worldColliders: physics.world.colliders.len(),
        };
      },
      toggle: (on) => this.togglePhysicsDebug(on),
      props: () => this.activeDestruction.propBounds(),
      raycast: (origin, dir, max = 200) => {
        const d = new THREE.Vector3(dir.x, dir.y, dir.z).normalize();
        const hit = this.physics.raycast(new THREE.Vector3(origin.x, origin.y, origin.z), d, max);
        return hit ? hit.point.toArray() : null;
      },
      groundAt: (x, z, fromY) => this.groundAt(x, z, fromY),
      spawnDebris: (x, z, count, material = 'stone') =>
        this.activeDestruction.debris.spawn({
          x,
          y: this.heightAt(x, z) + 1.2,
          z,
          count,
          colors: [0x9a8f7e, 0x857a68, 0xb3a58a, 0x6f6455],
          material,
          spread: 2.2,
          height: 2.5,
        }),
      reset: () => this.resetDestruction(),
    };
  }

  /** `?debug=1` → P toggles the collider wireframe. */
  togglePhysicsDebug(on = !this.debugPhysics): boolean {
    this.debugPhysics = on;
    for (const physics of [this.valleyPhysics, this.arena?.physics]) {
      if (!physics) continue;
      const lines = physics.debugObject();
      if (!lines.parent) this.group.add(lines);
      lines.visible = on && physics === this.physics;
    }
    return on;
  }

  get zone(): WorldZone {
    return this.zoneId;
  }

  /**
   * The Training Grounds, out of sight. The boot builds them while it waits for the driver's shaders (#217), so
   * that entering stands nothing still.
   */
  buildArena(): void {
    if (this.arena) return;
    const arena = new TrainingArena();
    this.arena = arena;
    if (this.debugPhysics) this.group.add(arena.physics.debugObject());
    arena.setQuality(this.qualityScale);
    arena.setDebrisBudget(this.debrisBudget);
    arena.terrain.facets = this.terrainFacets ? TERRAIN_FACETS : 0;
    arena.group.visible = false;
    this.group.add(arena.group);
  }

  /**
   * Swap the playable space. The valley stays in memory (hidden) so returning
   * to the title is instant.
   */
  setZone(zone: WorldZone): void {
    applyZoneBounds(zone);
    if (zone === this.zoneId) return;
    if (zone === 'training') this.buildArena();
    this.zoneId = zone;
    const valley = zone === 'valley';
    for (const object of this.valleyGroups) object.visible = valley;
    this.water.setVisible(valley);
    if (this.small) this.small.visible = valley;
    // It switches its own group with the density: a graphics change in the Grounds must not bring the valley's grass up there.
    this.grass.show(valley);
    if (this.arena) this.arena.group.visible = !valley;
    // Dark, not gone (the shrines and the Arch light them again in their own update).
    if (!valley) for (const lamp of this.lamps) lamp.intensity = 0;
    if (this.debugPhysics) this.togglePhysicsDebug(true);
  }

  /** Where a run in the current zone begins. */
  get spawnPoint(): THREE.Vector3 {
    return this.arena && this.zoneId === 'training' ? this.arena.spawn : this.locations.start;
  }

  private get activeTerrain(): Terrain {
    return this.arena && this.zoneId === 'training' ? this.arena.terrain : this.terrainField;
  }

  /** #109: what stands at a point: a prop's own stuff, else stone (ruins, crags). */
  matterAt(x: number, z: number): 'wood' | 'stone' {
    const prop = this.activeDestruction.matterAt(x, z);
    return prop === 'stone' || prop === null ? 'stone' : 'wood';
  }

  /** #153: what the ground at (x, z) is, for feet and blows standing at height `y`: water once they are in it. */
  groundMatter(x: number, z: number, y: number): Matter {
    const ground = this.heightAt(x, z);
    // A floor above the terrain: a pier or a house is wood, a rock's top is rock.
    const raised = this.groundAt(x, z, y) > ground + 0.12;
    const prop = raised ? this.activeDestruction.matterAt(x, z) : null;
    const deck = raised && (onPier(x, z) || insideHome(x, z) || (this.rooms?.inside ?? null) !== null || (prop !== null && prop !== 'stone'));
    if (raised && !deck) return 'stone';
    if (!raised && this.zoneId === 'valley') {
      const sea = z > 400 && inland(x, z) < 0 ? 0 : -Infinity;
      if (Math.max(sea, this.waterAt(x, z)) > ground + 0.12) return 'water';
    }
    const e = 0.6;
    const dx = this.heightAt(x + e, z) - this.heightAt(x - e, z);
    const dz = this.heightAt(x, z + e) - this.heightAt(x, z - e);
    const terrain = this.activeTerrain;
    return groundMatter({
      region: regionAt(x, z, ground).id,
      y: ground,
      up: (2 * e) / Math.hypot(dx, 2 * e, dz),
      path: terrain.pathEdge(x, z),
      deck,
      shore: this.zoneId === 'valley' && terrain.waterMask(x, z, 0.1) > 0.05,
      paved: this.zoneId === 'training' ? arenaRadius(x, z) < 47 : courtDistance(x, z) < COURT.floor,
    });
  }

  private get activeDestruction(): Destruction {
    return this.arena && this.zoneId === 'training' ? this.arena.destruction : this.destruction;
  }

  heightAt(x: number, z: number): number {
    return this.activeTerrain.heightAt(x, z);
  }

  /**
   * How far (m) the water at (x, z) is past wading depth (#20): 0 on land,
   * the shelf and Glasswater's causeway, > 0 over the deep bowl.
   */
  deepWater(x: number, z: number): number {
    if (this.zoneId !== 'valley') return 0;
    if (z > 400 && inland(x, z) < 0) return onPier(x, z) || bellPaved(x, z) || harbourDeck(x, z) !== null ? 0 : Math.max(0, -this.activeTerrain.heightAt(x, z) - WADE_DEPTH);
    if (pondNorm(x, z, LAKE) > 1.05) return 0;
    return Math.max(0, LAKE.level - this.activeTerrain.heightAt(x, z) - WADE_DEPTH);
  }

  /** Level of the water at (x, z) with no wave on it: the sea, a lake, a pond, a river; -Infinity on dry land (#153). */
  stillWater(x: number, z: number): number {
    if (this.zoneId !== 'valley') return -Infinity;
    if (z > 400 && inland(x, z) < 0) return 0;
    return this.waterAt(x, z);
  }

  /** The surface as it stands there now, waves and run-up. */
  waterTop(x: number, z: number): number {
    if (this.zoneId !== 'valley') return -Infinity;
    const land = z > 400 ? inland(x, z) : Infinity;
    if (land < 12) return seaHeight(x, -land, MOOD[26]) + 0.03 * Math.sin(MOOD[26] * 0.05);
    return this.waterAt(x, z);
  }

  /** Level of water within some steps of (x, z). */
  nearWater(x: number, z: number): number {
    if (this.zoneId !== 'valley') return -Infinity;
    if (z > 400 && inland(x, z) < 18) return 0;
    for (const body of WATER_BODIES) if (Math.hypot(x - body.x, z - body.z) < body.radius * 1.3 + 8) return body.level;
    return this.waterAt(x, z);
  }

  /** The Hollow, collected without a new list each time: set by the game. */
  crowd: (into: Array<{ x: number; y: number; z: number }>) => void = () => {};
  private readonly stirring: Array<{ x: number; y: number; z: number }> = [];

  /** Everyone but the hero who could stand in water. */
  stirrers(): ReadonlyArray<{ x: number; y: number; z: number }> {
    this.stirring.length = 0;
    this.crowd(this.stirring);
    this.creatures?.bodies(this.stirring);
    return this.stirring;
  }

  /** Push a flying position out of the sandstone formations. */
  resolveFlightCollision(position: THREE.Vector3, radius = 1.2): boolean {
    // #53: the Training slab is rock too: flight doesn't pass through it.
    // The sphere is the body over the feet, so a landing can set the feet on a top.
    position.y += radius;
    const rock = this.activeDestruction.voxels?.pushOut(position, radius) ?? false;
    position.y -= radius;
    if (this.zoneId !== 'valley') return rock;
    return this.crags.resolveFlightCollision(position, radius) || rock;
  }

  get flightCeiling(): number {
    return this.crags.flightCeiling;
  }

  raycastGround(raycaster: THREE.Raycaster): THREE.Vector3 | null {
    const ray = raycaster.ray;
    const t = this.activeTerrain.raycast(ray.origin, ray.direction, raycaster.far === Infinity ? 900 : raycaster.far);
    if (t < 0) return null;
    return ray.at(t, new THREE.Vector3());
  }

  /** The camera that drives terrain LOD (#18). */
  setViewCamera(camera: THREE.Camera): void {
    this.viewCamera = camera;
  }

  /** Before a hero is set down at (x, z) from far away. */
  arriveAt(x: number, z: number): void {
    this.physics.arrive(x, z);
  }

  /**
   * Choose terrain chunks for the view camera now. `force` builds every
   * missing chunk immediately (zone swaps, teleports, screenshots).
   */
  prepareTerrain(force = false): void {
    const camera = this.viewCamera;
    if (!camera) return;
    this.activeTerrain.prepareView(camera.position, force);
  }

  /** Debug: hide or show every object of this name. */
  hide(name: string, on: boolean): number {
    let n = 0;
    for (const root of [this.sceneRef, waterScene]) {
      root.traverse((o) => {
        if (o.name !== name) return;
        o.visible = !on;
        n++;
      });
    }
    return n;
  }

  /** Terrain v2 debug surface (#18). */
  get ground(): Terrain {
    return this.activeTerrain;
  }

  awakenShrine(id: ShrineId, lit: boolean): void {
    this.shrines.awaken(id, lit);
  }

  awakenCrown(lit: boolean): void {
    this.arch.awaken(lit);
  }

  /** #231: a rule of the Training Grounds: nothing a skill does leaves a mark on ground, rock or props there. */
  unbreakable = false;
  private get firm(): boolean {
    return this.unbreakable && this.zoneId === 'training';
  }

  damageDestruction(
    center: THREE.Vector3,
    radius: number,
    amount: number,
    options: DestructionOptions = {},
  ): number {
    return this.firm ? 0 : this.activeDestruction.damageAt(center, radius, amount, options);
  }

  damageDestructionLine(
    from: THREE.Vector3,
    to: THREE.Vector3,
    width: number,
    amount: number,
    options: DestructionOptions = {},
  ): number {
    return this.firm ? 0 : this.activeDestruction.damageLine(from, to, width, amount, options);
  }

/** Cleave and slicing arts (#21): queue plane cuts through everything the path crosses. */
  /** #55: a screen-drawn Cleave (see `Destruction.sliceStroke`). */
  sliceStroke(samples: ReadonlyArray<StrokeSample>, eye: THREE.Vector3, seen?: Set<string>): number {
    return this.firm ? 0 : this.activeDestruction.sliceStroke(samples, eye, seen);
  }

  slicePath(points: ReadonlyArray<{ x: number; z: number }>, width: number, from: { x: number; z: number }, eye: THREE.Vector3 | null = null, blade: CutBlade | null = null): number {
    return this.firm ? 0 : this.activeDestruction.slicePath(points, width, from, eye, blade);
  }

  scratch(x: number, z: number, dx: number, dz: number, top: number): boolean {
    return this.firm ? false : this.activeDestruction.scratch(x, z, dx, dz, top);
  }

  /** Slicing debug surface (#21). */
  get slices(): Destruction['slices'] {
    return this.activeDestruction.slices;
  }

  /** Volumetric formations of the active zone (#23). */
  get voxelTerrain(): VoxelTerrain | null {
    return this.activeDestruction.voxels;
  }

  /** Buildings coming apart (#22). */
  get structures(): Destruction['structures'] {
    return this.activeDestruction.structures;
  }

    damageDestructionPath(
    points: Array<{ x: number; z: number }>,
    width: number,
    amount: number,
    options: DestructionOptions = {},
  ): number {
    return this.firm ? 0 : this.activeDestruction.damagePath(points, width, amount, options);
  }

  /** #100: something that destroys what it passes, step by step (`Erasure`). */
  openErasure(...args: Parameters<Destruction['openErasure']>): Erasure {
    return this.firm ? UNTOUCHED : this.activeDestruction.openErasure(...args);
  }

  /** #107: a hole torn out of a cliff where it was struck. */
  breakRock(...args: Parameters<Destruction['breakRock']>): boolean {
    return this.firm ? false : this.activeDestruction.breakRock(...args);
  }

  /** #96: a flight high over the ground still hollows out the rock it passes through. */
  boreFlight(flight: ReadonlyArray<{ x: number; y: number; z: number }>, radius: number, spare?: DestructionOptions['spare']): void {
    if (!this.firm) this.activeDestruction.boreFlight(flight, radius, spare);
  }

  damageDestructionCone(
    origin: THREE.Vector3,
    facing: number,
    radius: number,
    amount: number,
    options: DestructionOptions = {},
  ): number {
    return this.firm ? 0 : this.activeDestruction.damageCone(origin, facing, radius, amount, options);
  }

  drainDestructionEvents(): DestructionEvent[] {
    const events = this.activeDestruction.drainEvents();
    if (this.zoneId === 'valley' && events.length > 0) {
      // Loud breaks and craters near Emberwick send its folk running (#24).
      _threats.length = 0;
      for (const ev of events) {
        if (ev.bell) this.bellsRung++;
        if (!ev.quiet && ev.kind !== 'propHit') _threats.push({ x: ev.x, z: ev.z });
      }
      if (_threats.length > 0) {
        this.villagers.alarm(_threats);
        this.townsfolk.alarm(_threats);
      }
      if (_threats.length > 0) {
        this.creatures?.scare(_threats[0].x, _threats[0].z);
        this.smallStir.bang = { x: _threats[0].x, z: _threats[0].z, age: 0 };
      }
    }
    return events;
  }

  /**
   * Training Grounds (#24): drop Emberwick's prefabs into the active zone, in
   * front of the hero: a cottage, the watchtower, or a row of five trees.
   * Returns how many props were added.
   */
  spawnPrefab(kind: 'cottage' | 'tower' | 'trees', x: number, z: number, yaw: number): number {
    const d = this.activeDestruction;
    const seed = 5000 + Math.floor(Math.random() * 90000);
    if (kind === 'trees') {
      const sx = Math.cos(yaw);
      const sz = -Math.sin(yaw);
      for (let i = 0; i < 5; i++) {
        const o = (i - 2) * 3.2;
        d.spawn({ kind: 'tree', variant: i % 3, x: x + sx * o, z: z + sz * o, scale: 0.85 + (i % 2) * 0.3, yaw: i * 1.3, seed: seed + i });
      }
      return 5;
    }
    d.spawn({ kind: kind === 'tower' ? 'tower' : 'cottage', variant: seed % 3, x, z, scale: 1, yaw, seed });
    return 1;
  }

  /** Blender models that arrived after the world was built replace their stand-ins. */
  adoptPropModels(kinds: readonly PropModelId[]): void {
    this.finds.dress();
    for (const kind of kinds) if (kind === 'crate') this.destruction.rebuildKind(kind);
  }

  /** Anything in Emberwick broken, felled or sliced (#24: offers the restoration)? */
  villageDamaged(): boolean {
    for (const p of this.destruction.propsNear(EMBERWICK.x, EMBERWICK.z, EMBERWICK.radius)) if (!p.alive || p.structural) return true;
    return false;
  }

  /** Hollows near Emberwick are trouble too (#24). */
  alarmVillage(threats: readonly Threat[]): void {
    if (this.zoneId === 'valley' && threats.length > 0) {
      this.villagers.alarm(threats);
      this.townsfolk.alarm(threats);
    }
  }

  /**
   * "Village Restoration" (#24): Emberwick's buildings and props stand again,
   * its pieces and rubble go and its folk come home. Returns the props restored.
   */
  resetRegion(id: 'emberwick'): number {
    void id;
    const n = this.destruction.restoreWithin(EMBERWICK.x, EMBERWICK.z, EMBERWICK.radius);
    this.villagers.reset();
    this.townsfolk.reset();
    this.fires.reset();
    return n;
  }

  pickDestructible(x: number, z: number, tolerance = 1.35): BreakableTarget | null {
    return this.activeDestruction.findProp(x, z, tolerance);
  }

  resetDestruction(): void {
    this.activeDestruction.reset();
    if (this.zoneId === 'valley') {
      this.scatterField?.reset();
      this.villagers.reset();
    this.townsfolk.reset();
      this.fires.reset();
      this.pendingBroken = null;
    }
  }

  /** Does the open world heal? The engine's own checks switch it off to break things for good. */
  get heals(): boolean {
    return this.destruction.heals;
  }

  set heals(on: boolean) {
    this.destruction.heals = on;
    if (this.scatterField) this.scatterField.heals = on;
  }

  /** The eye's ground: how deep an open scar is at a point (m); characters stand in it. */
  scarDepth(x: number, z: number): number {
    return this.zoneId === 'valley' ? (this.terrainField.scars?.depthAt(x, z) ?? 0) : 0;
  }

  /** How far a character at `p` is drawn below where it really stands: into the wound under its feet. */
  sunkAt(p: { x: number; y: number; z: number }): number {
    const d = this.scarDepth(p.x, p.z);
    if (d === 0) return 0;
    const above = p.y - this.heightAt(p.x, p.z);
    return above > 0.5 ? 0 : d * (1 - Math.max(0, above) * 2);
  }

  private readonly heroAt = new THREE.Vector3();
  /** Who else stands in the world (enemies): set by the game. */
  standers: () => ReadonlyArray<{ x: number; z: number }> = () => [];

  private standingAt(x: number, z: number, r: number): boolean {
    if (Math.hypot(this.heroAt.x - x, this.heroAt.z - z) < r) return true;
    for (const p of this.standers()) if (Math.hypot(p.x - x, p.z - z) < r) return true;
    return false;
  }

  get destructionStats(): { props: number; alive: number; debris: number; craters: number } {
    const destruction = this.activeDestruction;
    return {
      props: destruction.propCount,
      alive: destruction.alivePropCount,
      debris: destruction.activeDebris,
      craters: this.activeTerrain.craterCount,
    };
  }

  update(dt: number, elapsed: number, focus: THREE.Vector3): void {
    if (this.capital) {
      this.capital.royal.passed += dt;
      this.capital.tend(elapsed);
      this.capital.royal.hero.copy(focus);
      if (this.zoneId === 'valley') this.capital.royal.tend(dt, focus);
    }
    // #139: no weather in the Training Grounds, in the Hollow Court or while a boss is up.
    weather.step(dt, this.zoneId === 'valley' && this.dread < 0.01 && mood.courtTo === 0);
    const falls = this.zoneId === 'valley' ? fallsAt(weather.kind, mood.weights) : 0;
    mood.rain = weather.amount * falls;
    mood.wet = weather.wet * falls;
    mood.update(dt, elapsed, focus.x, focus.y, focus.z, this.zoneId, focus.distanceToSquared(this.moodAt) > 900);
    this.moodAt.copy(focus);
    tellShelter(this.viewCamera?.position ?? focus);
    this.indoors = damp(this.indoors, this.zoneId === 'valley' && shelterOf(focus) ? 1 : 0, 2, dt);
    updateAir(dt, elapsed, focus);
    // Characters and effects take the mood's light, kept bright enough to read.
    // By night they get more of the moon than the land does: a fight has to read (#138).
    this.sun.color.copy(mood.sun).multiplyScalar(1 + 0.75 * mood.night);
    // #139: clouds have no hard shadows.
    this.sun.shadow.intensity = 1 - 0.62 * mood.rain;
    this.hemi.color.copy(mood.shade).multiplyScalar(1 + 0.9 * mood.night);
    this.hemi.groundColor.copy(mood.shade).multiplyScalar(0.55);
    // #236: under a roof with a fire the hero stands in lamplight, not in the blue of the night.
    this.roomLight = damp(this.roomLight, this.zoneId === 'valley' && ((this.home && insideHome(focus.x, focus.z)) || this.rooms?.inside || this.capital?.royal.holds(focus)) ? 1 : 0, 3, dt);
    if (this.roomLight > 0.01) {
      // #276: so it is in the royal hall, but by day that is lit through its windows.
      // #286: in Caldrath's rooms the lamps win from the evening on, before the night has come.
      const k = this.roomLight * (this.rooms?.inside ? 0.38 + 0.5 * Math.max(mood.night, mood.shares[2]) : (this.home && insideHome(focus.x, focus.z) ? 0.3 : 0) + 0.6 * mood.night);
      lamplit(this.sun.color, k);
      lamplit(this.hemi.color, k);
      lamplit(this.hemi.groundColor, k);
    }
    this.sceneRef.environmentIntensity = ENVIRONMENT_INTENSITY * (1 - 0.55 * this.gloom) * (1 - 0.45 * mood.night);
    this.ambience.update();
    this.rain.update(dt, this.viewCamera, focus);
    this.farLights.update();
    this.sky.update(elapsed, focus);
    if (this.arena && this.zoneId === 'training') {
      this.arena.update(dt, elapsed, focus, this.viewCamera ?? undefined);
    } else {
      this.valleyPhysics.focusTerrain(focus.x, focus.z);
      this.valleyPhysics.step(dt);
      this.terrainField.update(elapsed, this.viewCamera ?? undefined);
      this.water.update(elapsed, focus);
      this.flora.update(elapsed);
      this.ruins.update(elapsed);
      this.shrines.update(dt, elapsed);
      this.arch.update(dt, elapsed);
      this.atmosphere.update(elapsed, mood.shares[1]);
      this.treeFireflies?.update();
      this.heroAt.copy(focus);
      gustUniforms.uGustNow.value = this.flora.windUniforms.uTime.value;
      this.terrainField.scars?.update(dt, focus.x, focus.z);
      this.destruction.update(dt, elapsed);
      this.scatterField?.update(this.viewCamera ? this.viewCamera.position : focus, dt, focus);
      const been = this.partedAt;
      const went = dt > 0 && been.distanceToSquared(focus) < 9 ? 1 / dt : 0;
      this.grass.part(focus.x, focus.z, focus.y - this.heightAt(focus.x, focus.z), (focus.x - been.x) * went, (focus.z - been.z) * went, 0.85);
      been.copy(focus);
      // #51: while Dawnbringer gathers, the grass within GATHER_PULL_RADIUS leans in
      // toward the hero, harder as the charge grows, and springs back on release.
      const pull = this.grassPull;
      springStep(pull, this.gather > 0 ? -(0.3 + 0.7 * this.gather) : 0, dt);
      if (Math.abs(pull.x) < 1e-3 && Math.abs(pull.v) < 1e-3) pull.x = pull.v = 0;
      this.grass.setAttractor(focus.x, this.heightAt(focus.x, focus.z), focus.z, GATHER_PULL_RADIUS, pull.x);
      this.grass.update(focus, this.viewCamera, dt);
      this.villagers.update(dt, elapsed, focus, mood.rain);
      this.townsfolk.update(dt, elapsed, focus, mood.rain);
      this.rooms?.update(dt, elapsed, focus);
      if (this.citizens) this.citizens.within = this.rooms?.inside?.id ?? null;
      this.citizens?.update(dt, elapsed, mood.hour, focus);
      this.king?.update(dt, elapsed, focus);
      this.advisor?.update(dt, elapsed, focus);
      this.smith?.update(dt, elapsed, focus);
      this.creatures?.update(dt, focus, this.viewCamera?.position, mood.night);
      if (this.small) {
        const s = this.smallStir;
        const gone = Math.hypot(focus.x - s.x, focus.z - s.z);
        s.speed += ((dt > 0 && gone < 3 ? gone / dt : 0) - s.speed) * Math.min(1, dt * 6);
        [s.x, s.y, s.z] = [focus.x, focus.y, focus.z];
        if (s.bang && (s.bang.age += dt) > 2) s.bang = null;
        this.small.update(dt, s, mood.night);
      }
      this.fires.update(dt, elapsed);
      this.veil.update(elapsed, focus);
    }

    if (this.zoneId === 'valley') {
      const eye = this.viewCamera ? this.viewCamera.position : focus;
      this.court?.update(eye);
      this.home?.update(dt, elapsed, eye);
      this.vergeEye.value.set(focus.x, focus.y, focus.z, 0);
      this.verge?.update(eye);
    }
    this.places?.update(this.viewCamera ? this.viewCamera.position : focus, this.zoneId === 'valley');
    this.followSun(focus);
  }

  /** Motes, dust and debris for the chosen preset. It stays as chosen while playing: what thins out by itself shows (#238). */
  setQuality(scale: number): void {
    this.qualityScale = scale;
    this.atmosphere.setQuality(scale);
    this.ambience.setQuality(scale);
    this.rain.setQuality(scale);
    this.destruction.setQuality(scale);
    this.arena?.setQuality(scale);
  }

  /** Settings → Shadows (#9). Off drops the sun's shadow entirely. */
  /**
   * Shadow tiers (#19): map size, coverage and softness grow together, so
   * texels stay ≤ 6 cm on High/Ultra. Normal bias tracks the texel size,
   * which keeps the flat-shaded terrain free of acne at every tier.
   */
  setShadowQuality(level: 'off' | 'low' | 'high' | 'ultra'): void {
    const tier = SHADOW_TIERS[level === 'off' ? 'low' : level];
    const size = tier.size;
    this.sun.castShadow = level !== 'off';
    if (this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.mapSize.set(size, size);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -tier.radius;
    cam.right = cam.top = tier.radius;
    cam.updateProjectionMatrix();
    this.shadowTexel = (tier.radius * 2) / size;
    this.sun.shadow.normalBias = Math.max(0.035, this.shadowTexel * 0.95);
    this.sun.shadow.bias = -0.00032;
    this.sun.shadow.radius = tier.softness;
    this.flora.setGrassShadows(level === 'high' || level === 'ultra');
    this.grass.setShadows(level === 'high' || level === 'ultra');
  }

  /** Applied graphics state, for the settings harness. */
  /** Settings → Faceted terrain (#18): low-poly facets on the ground, or smooth. */
  setTerrainFacets(on: boolean): void {
    this.terrainFacets = on;
    this.terrainField.facets = on ? TERRAIN_FACETS : 0;
    if (this.arena) this.arena.terrain.facets = on ? TERRAIN_FACETS : 0;
  }

  private terrainFacets = true;

  get graphicsState(): { shadows: boolean; shadowMap: number; fogDensity: number; vegetation: number; debrisBudget: number; terrainFacets: number } {
    return {
      terrainFacets: this.activeTerrain.facets,
      shadows: this.sun.castShadow,
      shadowMap: this.sun.shadow.mapSize.x,
      fogDensity: this.fog.density,
      vegetation: this.vegetation,
      debrisBudget: this.debrisBudget,
    };
  }

  /** Settings → View distance (#9): fog density scales inversely. */
  setViewDistance(scale: number): void {
    this.fog.density = this.baseFogDensity / Math.max(0.3, scale);
    mood.viewScale = scale;
  }

  /** Settings → Vegetation density (#9). */
  setVegetation(scale: number): void {
    this.vegetation = Math.max(0.25, Math.min(1, scale));
    this.flora.setQuality(this.vegetation);
    this.grass.setDensity(this.vegetation);
  }

  /** Settings → Time of day (#138). */
  setTimeOfDay(hold: Phase | 'flow'): void {
    mood.held = hold === 'flow' ? null : HELD[hold];
  }

  /** Settings → Weather (#139). */
  setWeather(hold: WeatherHold): void {
    weather.hold = hold;
  }

  /** Settings → Physics debris cap (#9). */
  setDebrisBudget(maxActive: number): void {
    this.debrisBudget = maxActive;
    this.destruction.setDebrisBudget(maxActive);
    this.arena?.setDebrisBudget(maxActive);
  }

  /** Snap the shadow frustum in light space to avoid shimmering edges. */
  private readonly seen = new THREE.Frustum();
  private readonly seenFrom = new THREE.Matrix4();
  private readonly seenAt = new THREE.Vector3();

  /**
   * #274: behind its mountains the kingdom is not merely unseen but out of the scene: nobody walks its hundreds of meshes, moves
   * its dragon or sorts its houses for a hero at the coast. From high up one sees over them.
   */
  private showKingdom(): void {
    if (!this.kingdomStands) return;
    const { x, y, z } = this.seenAt;
    const near = kingdomSeen(x, y, z);
    for (const mesh of this.cityWater) mesh.visible = near && this.zoneId === 'valley';
    for (const group of [this.capital?.group, this.kingdom]) {
      if (!group) continue;
      if (near && !group.parent) this.group.add(group);
      else if (!near && group.parent) group.removeFromParent();
    }
  }

  /** Its paving, roads and blocks behind the hall; what lies at Highbell stays (`gateway`). */
  readonly kingdom = new THREE.Group();

  /** #240: right before a frame is drawn: trees and rocks nobody sees are left out. */
  cullScatter(camera: THREE.Camera): void {
    if (!this.scatterField || !this.scatterGroup.visible) return;
    camera.updateMatrixWorld();
    this.seen.setFromProjectionMatrix(this.seenFrom.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    this.sun.updateMatrixWorld();
    this.sun.shadow.updateMatrices(this.sun);
    this.scatterField.cull(this.seen, this.sun.shadow.getFrustum());
    camera.getWorldPosition(this.seenAt);
    this.amberfall?.update(this.seenAt, MOOD[26]);
    if (this.highbell) this.highbell.group.visible = this.zoneId === 'valley' && !this.amberfall?.deep;
    this.showKingdom();
    if (!this.capital?.group.parent) return;
    const { royal, field, boats } = this.capital;
    royal.update(this.seenAt);
    // #282: behind its shut gate nobody sees the city, and nobody in the city the hall.
    const out = !royal.enclosed;
    this.kingdom.visible = field.group.visible = boats.group.visible = out;
    if (this.citizens) this.citizens.group.visible = out;
    if (!out) for (const mesh of this.cityWater) mesh.visible = false;
    // While he is out his crown lies on the seat: his group holds both.
    if (this.king) this.king.group.visible = this.king.place === 'city' || royal.seen;
    if (this.advisor) this.advisor.group.visible = royal.seen;
    if (!out) return;
    field.cull(this.seenAt, this.seen, this.sun.shadow.getFrustum());
    this.capital.rooms.look(this.seenAt);
    this.capital.boats.update(this.seenAt, this.seen, mood.hour);
    this.citizens?.cull(this.seenAt, this.seen, this.sun.shadow.getFrustum());
  }

  private followSun(focus: THREE.Vector3): void {
    const texel = this.shadowTexel;
    this.sunRight.crossVectors(this.sunDir, this.worldUp).normalize();
    this.sunUp.crossVectors(this.sunRight, this.sunDir).normalize();

    const px = focus.x * this.sunRight.x + focus.y * this.sunRight.y + focus.z * this.sunRight.z;
    const py = focus.x * this.sunUp.x + focus.y * this.sunUp.y + focus.z * this.sunUp.z;
    const pz = focus.x * this.sunDir.x + focus.y * this.sunDir.y + focus.z * this.sunDir.z;
    const sx = Math.round(px / texel) * texel;
    const sy = Math.round(py / texel) * texel;
    this.shadowFocus
      .set(0, 0, 0)
      .addScaledVector(this.sunRight, sx)
      .addScaledVector(this.sunUp, sy)
      .addScaledVector(this.sunDir, pz);

    this.sunTarget.position.copy(this.shadowFocus);
    this.sunTarget.updateMatrixWorld();
    this.sun.position.copy(this.shadowFocus).addScaledVector(this.sunDir, 110);
  }
}
