import * as THREE from 'three';
import { FOG_COLOR, PAL, SUN_DIR } from './palette';
import {
  CROWN_POS,
  SHRINE_POS,
  START_POS,
  TREE_POS,
  WATERFALL_POS,
  Terrain,
} from './Terrain';
import { Sky } from './Sky';
import { Water } from './Water';
import { Flora } from './Flora';
import { Ruins } from './Ruins';
import { Arch } from './Arch';
import { Atmosphere } from './Atmosphere';
import { Crags } from './Crags';
import { Shrines, type ShrineId } from './Shrines';
import { TrainingArena } from './TrainingArena';
import {
  Destruction,
  type BreakableTarget,
  type DestructionEvent,
  type DestructionOptions,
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
const SHADOW_MAP_SIZE = 2048;

/**
 * AURELITH — the Halo Fields.
 *
 * One deterministic, hand-authored valley: a warm painterly sky, a faceted
 * flower meadow, three halo shrines, a broken crown arch, a tiered waterfall,
 * a great golden tree and a scatter of hallowed ruins.
 */
export class World {
  readonly group: THREE.Group;
  readonly locations: WorldLocations;
  readonly terrain: THREE.Mesh;

  private readonly terrainField: Terrain;
  private readonly sky: Sky;
  private readonly water: Water;
  private readonly flora: Flora;
  private readonly ruins: Ruins;
  private readonly shrines: Shrines;
  private readonly arch: Arch;
  private readonly atmosphere: Atmosphere;
  private readonly crags: Crags;
  private readonly destruction: Destruction;
  private arena: TrainingArena | null = null;
  private zoneId: WorldZone = 'valley';
  private qualityScale = 1;
  private vegetation = 1;
  private debrisBudget = 400;
  private readonly baseFogDensity: number;
  private readonly valleyGroups: THREE.Object3D[];

  private readonly sun: THREE.DirectionalLight;
  private readonly sunTarget = new THREE.Object3D();
  private readonly sunDir = new THREE.Vector3(SUN_DIR.x, SUN_DIR.y, SUN_DIR.z).normalize();
  private readonly sunRight = new THREE.Vector3();
  private readonly sunUp = new THREE.Vector3();
  private readonly worldUp = new THREE.Vector3(0, 1, 0);
  private readonly shadowFocus = new THREE.Vector3();
  private shadowTexel = (SHADOW_RADIUS * 2) / SHADOW_MAP_SIZE;
  private readonly fog: THREE.FogExp2;

  constructor(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
    this.group = new THREE.Group();
    this.group.name = 'AurelithWorld';
    scene.add(this.group);

    // The game level's atmosphere. Tone mapping and postprocessing belong to
    // the Game, so this class only establishes fog and shadow quality.
    scene.fog = new THREE.FogExp2(FOG_COLOR, 0.00205);
    this.baseFogDensity = 0.00205;
    this.fog = scene.fog;
    if (!scene.background) scene.background = new THREE.Color(PAL.skyHaze);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;

    /* Lighting ------------------------------------------------------ */
    this.sun = new THREE.DirectionalLight(0xffd8a8, 3.0);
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

    const hemi = new THREE.HemisphereLight(0xffd7a6, 0x245c63, 1.02);
    this.group.add(hemi);

    const ambient = new THREE.AmbientLight(0x9396c6, 0.28);
    this.group.add(ambient);

    // A cool, shadowless bounce from the opposite horizon keeps the shadows
    // violet and full of air rather than black.
    const fill = new THREE.DirectionalLight(0x9bc6cf, 0.5);
    fill.position.set(52, 26, -44);
    fill.castShadow = false;
    this.group.add(fill);

    /* Ground -------------------------------------------------------- */
    this.terrainField = new Terrain();
    this.terrain = this.terrainField.mesh;
    this.group.add(this.terrain);

    /* Scenery ------------------------------------------------------- */
    this.sky = new Sky();
    this.group.add(this.sky.group);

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

    this.destruction = new Destruction(this.terrainField, this.flora);
    this.group.add(this.destruction.group);

    this.valleyGroups = [
      this.terrain,
      this.water.group,
      this.flora.group,
      this.ruins.group,
      this.shrines.group,
      this.arch.group,
      this.atmosphere.group,
      this.crags.group,
      this.destruction.group,
    ];

    /* Locations ----------------------------------------------------- */
    const ground = (x: number, z: number): number => this.terrainField.heightAt(x, z);
    this.locations = {
      start: new THREE.Vector3(START_POS.x, ground(START_POS.x, START_POS.z), START_POS.z),
      shrines: {
        verdant: new THREE.Vector3(SHRINE_POS.verdant.x, ground(SHRINE_POS.verdant.x, SHRINE_POS.verdant.z), SHRINE_POS.verdant.z),
        tide: new THREE.Vector3(SHRINE_POS.tide.x, ground(SHRINE_POS.tide.x, SHRINE_POS.tide.z), SHRINE_POS.tide.z),
        sun: new THREE.Vector3(SHRINE_POS.sun.x, ground(SHRINE_POS.sun.x, SHRINE_POS.sun.z), SHRINE_POS.sun.z),
      },
      crown: new THREE.Vector3(CROWN_POS.x, ground(CROWN_POS.x, CROWN_POS.z), CROWN_POS.z),
      tree: new THREE.Vector3(TREE_POS.x, ground(TREE_POS.x, TREE_POS.z), TREE_POS.z),
      waterfall: new THREE.Vector3(WATERFALL_POS.x, ground(WATERFALL_POS.x, WATERFALL_POS.z), WATERFALL_POS.z),
    };

    // Prime all deterministic animation before the first render.
    this.update(0, 0, this.locations.start);
  }

  get zone(): WorldZone {
    return this.zoneId;
  }

  /**
   * Swap the playable space. The Training Grounds are built lazily on first
   * entry so the valley boot cost is unchanged; the valley stays in memory
   * (hidden) so returning to the title is instant.
   */
  setZone(zone: WorldZone): void {
    if (zone === this.zoneId) return;
    if (zone === 'training' && !this.arena) {
      this.arena = new TrainingArena();
      this.arena.setQuality(this.qualityScale);
      this.arena.setDebrisBudget(this.debrisBudget);
      this.group.add(this.arena.group);
    }
    this.zoneId = zone;
    const valley = zone === 'valley';
    for (const object of this.valleyGroups) object.visible = valley;
    if (this.arena) this.arena.group.visible = !valley;
  }

  /** Where a run in the current zone begins. */
  get spawnPoint(): THREE.Vector3 {
    return this.arena && this.zoneId === 'training' ? this.arena.spawn : this.locations.start;
  }

  private get activeTerrain(): Terrain {
    return this.arena && this.zoneId === 'training' ? this.arena.terrain : this.terrainField;
  }

  private get activeDestruction(): Destruction {
    return this.arena && this.zoneId === 'training' ? this.arena.destruction : this.destruction;
  }

  heightAt(x: number, z: number): number {
    return this.activeTerrain.heightAt(x, z);
  }

  /** Push a flying position out of the sandstone formations. */
  resolveFlightCollision(position: THREE.Vector3, radius = 1.2): boolean {
    if (this.zoneId !== 'valley') return false;
    return this.crags.resolveFlightCollision(position, radius);
  }

  get flightCeiling(): number {
    return this.crags.flightCeiling;
  }

  raycastGround(raycaster: THREE.Raycaster): THREE.Vector3 | null {
    const hits = raycaster.intersectObject(this.activeTerrain.mesh, false);
    if (hits.length === 0) return null;
    return hits[0].point.clone();
  }

  awakenShrine(id: ShrineId, lit: boolean): void {
    this.shrines.awaken(id, lit);
  }

  awakenCrown(lit: boolean): void {
    this.arch.awaken(lit);
  }

  damageDestruction(
    center: THREE.Vector3,
    radius: number,
    amount: number,
    options: DestructionOptions = {},
  ): number {
    return this.activeDestruction.damageAt(center, radius, amount, options);
  }

  damageDestructionLine(
    from: THREE.Vector3,
    to: THREE.Vector3,
    width: number,
    amount: number,
    options: DestructionOptions = {},
  ): number {
    return this.activeDestruction.damageLine(from, to, width, amount, options);
  }

  damageDestructionPath(
    points: Array<{ x: number; z: number }>,
    width: number,
    amount: number,
    options: DestructionOptions = {},
  ): number {
    return this.activeDestruction.damagePath(points, width, amount, options);
  }

  damageDestructionCone(
    origin: THREE.Vector3,
    facing: number,
    radius: number,
    amount: number,
    options: DestructionOptions = {},
  ): number {
    return this.activeDestruction.damageCone(origin, facing, radius, amount, options);
  }

  drainDestructionEvents(): DestructionEvent[] {
    return this.activeDestruction.drainEvents();
  }

  pickDestructible(x: number, z: number, tolerance = 1.35): BreakableTarget | null {
    return this.activeDestruction.findProp(x, z, tolerance);
  }

  resetDestruction(): void {
    this.activeDestruction.reset();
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
    this.sky.update(elapsed, focus);
    if (this.arena && this.zoneId === 'training') {
      this.arena.update(dt, elapsed);
    } else {
      this.terrainField.update(elapsed);
      this.water.update(elapsed);
      this.flora.update(elapsed);
      this.ruins.update(elapsed);
      this.shrines.update(dt, elapsed);
      this.arch.update(dt, elapsed);
      this.atmosphere.update(elapsed);
      this.destruction.update(dt, elapsed);
    }

    this.followSun(focus);
  }

  /** Fewer close-up vegetation instances when the adaptive renderer downsizes. */
  setQuality(scale: number): void {
    this.qualityScale = scale;
    this.flora.setQuality(scale * this.vegetation);
    this.atmosphere.setQuality(scale);
    this.destruction.setQuality(scale);
    this.arena?.setQuality(scale);
  }

  /** Settings → Shadows (#9). Off drops the sun's shadow entirely. */
  setShadowQuality(level: 'off' | 'low' | 'high' | 'ultra'): void {
    const size = level === 'ultra' ? 4096 : level === 'high' ? 2048 : 1024;
    this.sun.castShadow = level !== 'off';
    if (this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.mapSize.set(size, size);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.shadowTexel = (SHADOW_RADIUS * 2) / size;
  }

  /** Applied graphics state, for the settings harness. */
  get graphicsState(): { shadows: boolean; shadowMap: number; fogDensity: number; vegetation: number; debrisBudget: number } {
    return {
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
  }

  /** Settings → Vegetation density (#9). */
  setVegetation(scale: number): void {
    this.vegetation = Math.max(0.25, Math.min(1, scale));
    this.flora.setQuality(this.qualityScale * this.vegetation);
  }

  /** Settings → Physics debris cap (#9). */
  setDebrisBudget(maxActive: number): void {
    this.debrisBudget = maxActive;
    this.destruction.setDebrisBudget(maxActive);
    this.arena?.setDebrisBudget(maxActive);
  }

  /** Snap the shadow frustum in light space to avoid shimmering edges. */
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
