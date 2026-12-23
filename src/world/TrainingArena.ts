import * as THREE from 'three';
import { PAL } from './palette';
import { Terrain, type TerrainLayout } from './Terrain';
import { Destruction, type Placement } from './Destruction';
import { LAYER, Physics } from '../physics/Physics';
import { MeshBuilder, takeSolids, trs } from './geometry';
import { fbm2, hash2, ridged2, smoothstep } from './noise';
import { VoxelTerrain } from './VoxelTerrain';
import type { VolumeShape } from './voxel/VoxelVolume';
import { MAT_ARENA, PAINT_SANDSTONE } from './voxel/shapes';

/**
 * The Training Grounds (#7): a flagstone proving bowl swapped in for the
 * valley. A 90 × 90 m floor with a 1 m / 5 m grid, a ring of resettable
 * destructible props and a 25 m cliff slab to carve, all on the same
 * heightfield and destruction pipeline as the Halo Fields.
 */
export const ARENA = {
  half: 45,
  floor: 1,
  spawn: { x: 0, z: 22 },
  /** Plinth for the loaded-asset showcase (#4). */
  showcase: { x: -12, z: 24 },
  slab: { x: 0, z: -36.5, halfW: 11, halfD: 5.5, height: 25 },
} as const;

/** Rounded-square distance: 45 along the axes, softened corners. */
function arenaRadius(x: number, z: number): number {
  const ex = Math.max(0, Math.abs(x) - 31);
  const ez = Math.max(0, Math.abs(z) - 31);
  return 31 + Math.hypot(ex, ez);
}

/** Signed outside-distance to the slab footprint, with a weathered outline. */
function slabOutside(x: number, z: number): number {
  const s = ARENA.slab;
  const dx = Math.abs(x - s.x) - s.halfW;
  const dz = Math.abs(z - s.z) - s.halfD;
  const wobble = (fbm2(x * 0.19 + 7.1, z * 0.19 - 3.3, 2) - 0.5) * 2.4;
  return Math.max(dx, dz) + wobble;
}

/** The slab's crown: two ledges stepping down to the faces, in 2.4 m terraces. */
function slabTop(x: number, z: number, outside: number): number {
  const ledge = smoothstep(-1.2, 0.4, outside);
  const crown = ARENA.slab.height + (fbm2(x * 0.21 + 4.2, z * 0.21 - 1.3, 2) - 0.5) * 2.6;
  const top = crown - ledge * 3.2 - smoothstep(-3.5, -1.5, outside) * 1.6;
  return ARENA.floor + Math.floor(top / 2.4) * 2.4 + (top % 2.4) * 0.35;
}

/** The skirt of talus at the slab's foot. */
function slabTalus(x: number, z: number, outside: number): number {
  return ARENA.floor + (1 - smoothstep(0, 5, outside)) * (2.6 + fbm2(x * 0.5, z * 0.5, 2) * 2.4);
}

/**
 * The 25 m cliff slab and its talus as a signed distance field (#23): it
 * can be tunnelled, cratered without a depth clamp and sliced.
 */
export function slabShape(): VolumeShape {
  const s = ARENA.slab;
  const pad = 6.6;
  return {
    min: { x: s.x - s.halfW - pad, y: ARENA.floor - 3, z: s.z - s.halfD - pad },
    size: { x: (s.halfW + pad) * 2, y: s.height + 6, z: (s.halfD + pad) * 2 },
    voxel: 0.5,
    ground: () => ARENA.floor,
    sdf(x, y, z) {
      const outside = slabOutside(x, z);
      const floor = ARENA.floor - 3 - y;
      const slab = Math.max(outside - 0.35, y - slabTop(x, z, outside), floor);
      // Talus: a height field inside the volume (0.7 × its rise keeps it a distance).
      const talus = outside > 5 ? 1 : Math.max((y - slabTalus(x, z, outside)) * 0.7, floor);
      return Math.min(slab, talus);
    },
    material: () => MAT_ARENA,
  };
}

function arenaHeight(x: number, z: number): number {
  const r = arenaRadius(x, z);
  let h = ARENA.floor;
  // A low kerb frames the floor so its edge reads from the air.
  h += (smoothstep(45.2, 45.8, r) - smoothstep(46.6, 47.3, r)) * 0.32;
  // Grassy apron, then ridged ramparts that close the bowl.
  const apron = smoothstep(47, 60, r);
  h += apron * (1.4 + (fbm2(x * 0.06 + 1.7, z * 0.06 - 2.4, 3) - 0.5) * 1.8);
  const wall = smoothstep(62, 94, r);
  const ridge = ridged2(x * 0.026 + 3.1, z * 0.026 - 1.7, 3);
  h += wall * (9 + ridge * 15 + (fbm2(x * 0.09, z * 0.09, 2) - 0.5) * 4);
  return h;
}

/** #101: does a fire find anything to burn here? Only the grassy apron round the floor. */
export function arenaFuel(x: number, z: number): number {
  return arenaRadius(x, z) > 47.4 && slabOutside(x, z) > 5.5 ? 1 : 0;
}

const C_FLAG = new THREE.Color(0xcdb58a);
const C_FLAG_LIGHT = new THREE.Color(0xe0cba0);
const C_FLAG_DARK = new THREE.Color(0xae956b);
const C_KERB = new THREE.Color(PAL.stoneLight);
const C_SAND_A = new THREE.Color(0xd7a978);
const C_SAND_B = new THREE.Color(0xb98458);
const C_SAND_C = new THREE.Color(0x9c6b4c);
const C_SAND_TOP = new THREE.Color(0x8fa65a);
const _flag = new THREE.Color();

function paintArena(
  x: number,
  z: number,
  y: number,
  normalY: number,
  out: THREE.Color,
): number {
  if (slabOutside(x, z) < 5.5 && y > ARENA.floor + 0.6) {
    // Banded sandstone so cuts and craters read against the strata.
    const band = 0.5 + 0.5 * Math.sin(y * 1.35 + fbm2(x * 0.15, z * 0.15, 2) * 3.2);
    _flag.copy(C_SAND_A).lerp(C_SAND_B, band).lerp(C_SAND_C, smoothstep(0.55, 0.15, normalY) * 0.3);
    if (normalY > 0.82 && y > ARENA.floor + 6) _flag.lerp(C_SAND_TOP, 0.55);
    out.copy(_flag).multiplyScalar(0.92 + hash2(Math.floor(y * 1.7), Math.floor(x + z)) * 0.14);
    return 1;
  }
  const r = arenaRadius(x, z);
  if (r > 47.4 || y > ARENA.floor + 0.9 || normalY < 0.55) return 0;
  if (r > 45.2) {
    out.copy(C_KERB);
    return 0.82;
  }
  // 5 m flagstones, each with its own warmth so the grid feels laid by hand.
  const tile = hash2(Math.floor(x / 5), Math.floor(z / 5));
  _flag.copy(C_FLAG).lerp(tile > 0.5 ? C_FLAG_LIGHT : C_FLAG_DARK, Math.abs(tile - 0.5) * 1.2);
  const wear = fbm2(x * 0.18 + 2.2, z * 0.18 - 0.7, 2);
  _flag.multiplyScalar(0.94 + wear * 0.12);
  out.copy(_flag);
  return 0.9;
}

export const ARENA_LAYOUT: TerrainLayout = {
  id: 'training',
  size: 256,
  ringHalf: 110,
  paintHalf: 64,
  rawHeight: arenaHeight,
  paths: [],
  stream: [],
  water: [],
  pads: [],
  paint: paintArena,
  grid: { x: 0, z: 0, half: ARENA.half, y: ARENA.floor },
};

/** Test props ring the floor; every one is restored by Reset world. */
export const ARENA_PLACEMENTS: Placement[] = [
  // West: three trees, small to large.
  { kind: 'tree', variant: 2, x: -36, z: 12, scale: 0.72, yaw: 0.4, seed: 7101 },
  { kind: 'tree', variant: 1, x: -37, z: 0, scale: 1.0, yaw: 1.9, seed: 7113 },
  { kind: 'tree', variant: 0, x: -36.5, z: -13, scale: 1.38, yaw: 3.1, seed: 7127 },
  // East: two cottages.
  { kind: 'hut', variant: 0, x: 35, z: 8, scale: 1, yaw: -1.2, seed: 7201 },
  { kind: 'hut', variant: 1, x: 35, z: -12, scale: 0.95, yaw: -1.9, seed: 7217 },
  // South-east: a four-bay stone wall.
  { kind: 'wall', variant: 0, x: 15.2, z: 35, scale: 1, yaw: 0, seed: 7301 },
  { kind: 'wall', variant: 0, x: 18.6, z: 35, scale: 1, yaw: 0, seed: 7303 },
  { kind: 'wall', variant: 1, x: 22.0, z: 35, scale: 1, yaw: 0, seed: 7307 },
  { kind: 'wall', variant: 0, x: 25.4, z: 35, scale: 1, yaw: 0, seed: 7309 },
  // South-west: a pillar row.
  { kind: 'pillar', variant: 1, x: -28, z: 35, scale: 1, yaw: 0.2, seed: 7401 },
  { kind: 'pillar', variant: 1, x: -23, z: 35, scale: 1, yaw: 1.1, seed: 7403 },
  { kind: 'pillar', variant: 2, x: -18, z: 35, scale: 1, yaw: 2.2, seed: 7409 },
  { kind: 'pillar', variant: 1, x: -13, z: 35, scale: 1, yaw: 0.7, seed: 7411 },
  // Boulders at the foot of the slab.
  { kind: 'boulder', variant: 0, x: -15.5, z: -27, scale: 1.1, yaw: 0.3, seed: 7501 },
  // #21: the mountain-slab test block, an 8 m monolith for Cleave…
  { kind: 'slab', variant: 0, x: -31, z: 24, scale: 0.85, yaw: 0.5, seed: 7601 },
  // …and a third hut past the pillar row, so one ~80 m stroke crosses a tree
  // line, the slab, the pillars and a hut (the #21 acceptance cut).
  { kind: 'hut', variant: 1, x: -1, z: 41, scale: 0.85, yaw: 0.4, seed: 7231 },
  { kind: 'boulder', variant: 2, x: 15, z: -28, scale: 1.25, yaw: 2.2, seed: 7503 },
  // #22: two more cottages, so the east side is a five-house hamlet to level at once.
  { kind: 'hut', variant: 0, x: 36, z: 26, scale: 0.9, yaw: -0.6, seed: 7241 },
  { kind: 'hut', variant: 1, x: 36, z: -31, scale: 0.9, yaw: -2.4, seed: 7253 },
];

export class TrainingArena {
  readonly group = new THREE.Group();
  readonly terrain: Terrain;
  readonly destruction: Destruction;
  /** The Grounds' own Rapier world (#5). */
  readonly physics: Physics;
  readonly voxels: VoxelTerrain;
  readonly spawn: THREE.Vector3;
  private readonly decor: THREE.Mesh;
  private readonly decorMaterial: THREE.MeshStandardMaterial;

  constructor() {
    this.group.name = 'TrainingGrounds';
    this.terrain = new Terrain(ARENA_LAYOUT);
    this.group.add(this.terrain.group);
    this.physics = new Physics();
    this.physics.attachTerrain(this.terrain);
    this.destruction = new Destruction(this.terrain, this.physics, null, ARENA_PLACEMENTS);
    this.destruction.group.name = 'TrainingProps';
    this.group.add(this.destruction.group);
    this.voxels = new VoxelTerrain(this.physics);
    this.voxels.add({ id: 'arena-slab', shape: slabShape(), painter: PAINT_SANDSTONE });
    this.destruction.attachVoxels(this.voxels);
    this.spawn = new THREE.Vector3(
      ARENA.spawn.x,
      this.terrain.heightAt(ARENA.spawn.x, ARENA.spawn.z),
      ARENA.spawn.z,
    );

    this.decorMaterial = new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.88,
      metalness: 0.04,
      dithering: true,
    });
    this.decor = new THREE.Mesh(this.buildDecor(), this.decorMaterial);
    this.decor.name = 'training-decor';
    this.decor.castShadow = true;
    this.decor.receiveShadow = true;
    this.group.add(this.decor);
    this.decor.updateMatrixWorld(true);
    for (const points of takeSolids(this.decor.geometry, this.decor.matrixWorld)) this.physics.addHull(points, LAYER.STATIC);
  }

  /** Banner pylons at the corners and gate posts on each side. */
  private buildDecor(): THREE.BufferGeometry {
    const b = new MeshBuilder({ solids: 0.3 });
    const y0 = ARENA.floor;
    const corners: Array<[number, number, number]> = [
      [-47.5, -47.5, Math.PI * 0.25],
      [47.5, -47.5, -Math.PI * 0.25],
      [-47.5, 47.5, Math.PI * 0.75],
      [47.5, 47.5, -Math.PI * 0.75],
    ];
    corners.forEach(([x, z, yaw], i) => {
      const banner = i % 2 === 0 ? PAL.wine : PAL.aetherDeep;
      b.add(new THREE.BoxGeometry(1.7, 0.6, 1.7), PAL.stoneWarm, {
        matrix: trs(x, y0 + 0.3, z, yaw),
        variation: 0.08,
      });
      b.add(new THREE.CylinderGeometry(0.32, 0.4, 6.4, 8), PAL.stoneLight, {
        matrix: trs(x, y0 + 3.6, z, yaw),
        variation: 0.06,
      });
      b.add(new THREE.BoxGeometry(2.6, 0.18, 0.18), PAL.goldDeep, {
        matrix: trs(x, y0 + 6.2, z, yaw),
        variation: 0.05,
      });
      b.add(new THREE.BoxGeometry(2.1, 3.3, 0.06), banner, {
        matrix: trs(x, y0 + 4.5, z, yaw, 0, 0),
        variation: 0.05,
      });
      b.add(new THREE.ConeGeometry(1.05, 0.9, 3), banner, {
        matrix: trs(x, y0 + 2.4, z, yaw, Math.PI, 0, 1, 1, 0.06),
        variation: 0.05,
      });
      b.add(new THREE.OctahedronGeometry(0.42, 0), PAL.gold, {
        matrix: trs(x, y0 + 7.25, z, yaw),
        variation: 0.04,
      });
    });
    // Showcase plinth for loaded CC0 models (#4).
    const sc = ARENA.showcase;
    b.add(new THREE.CylinderGeometry(1.25, 1.45, 0.6, 12), PAL.stoneWarm, {
      matrix: trs(sc.x, y0 + 0.3, sc.z),
      variation: 0.06,
    });
    b.add(new THREE.CylinderGeometry(1.3, 1.3, 0.07, 24), PAL.goldDeep, {
      matrix: trs(sc.x, y0 + 0.62, sc.z),
      variation: 0.03,
    });

    // Gate posts at the centre of each side mark the 0 m lines.
    const gates: Array<[number, number]> = [
      [0, 47.2],
      [47.2, 0],
      [-47.2, 0],
    ];
    for (const [x, z] of gates) {
      for (const offset of [-2.6, 2.6]) {
        const gx = x === 0 ? offset : x;
        const gz = x === 0 ? z : offset;
        b.add(new THREE.BoxGeometry(0.7, 2.6, 0.7), PAL.stone, {
          matrix: trs(gx, y0 + 1.3, gz),
          variation: 0.1,
        });
        b.add(new THREE.BoxGeometry(0.9, 0.22, 0.9), PAL.gold, {
          matrix: trs(gx, y0 + 2.7, gz),
          variation: 0.04,
        });
      }
    }
    return b.build();
  }

  update(dt: number, elapsed: number, focus?: THREE.Vector3, camera?: THREE.Camera): void {
    if (focus) this.physics.focusTerrain(focus.x, focus.z);
    this.physics.step(dt);
    this.terrain.update(elapsed, camera);
    this.destruction.update(dt, elapsed);
  }

  setQuality(scale: number): void {
    this.destruction.setQuality(scale);
  }

  setDebrisBudget(maxActive: number): void {
    this.destruction.setDebrisBudget(maxActive);
  }

  dispose(): void {
    this.decor.geometry.dispose();
    this.decorMaterial.dispose();
    this.terrain.dispose();
    this.destruction.dispose();
    this.physics.dispose();
    this.group.removeFromParent();
  }
}
