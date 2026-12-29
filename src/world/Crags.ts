import * as THREE from 'three';
import { withRockGrain } from './rockGrain';
import { seatFoot, withSoftEdges } from './softShade';
import { PAL } from './palette';
import { type Terrain } from './Terrain';
import { MeshBuilder, wornRock, trs, type FacePainter } from './geometry';
import { hash1, mulberry32, smoothstep, TAU } from './noise';

/** A vertical, cylindrical flight obstruction. Arches never fill their opening. */
export interface AirObstacle {
  x: number;
  z: number;
  radius: number;
  bottom: number;
  top: number;
}

interface SpireSpec {
  x: number;
  z: number;
  radius: number;
  height: number;
  seed: number;
}

interface MesaSpec {
  x: number;
  z: number;
  radius: number;
  height: number;
  seed: number;
}

interface ArchSpec {
  x: number;
  z: number;
  yaw: number;
  innerR: number;
  thickness: number;
  depth: number;
  spring: number;
  seed: number;
}

/**
 * Pale desert sandstone against the green valley. These are deliberately
 * lighter and warmer than the blue-gray cliff palette used by the terrain.
 */
const SAND = {
  pale: 0xf3e7cf,
  light: 0xe6d4b4,
  mid: 0xd5bd98,
  warm: 0xcbb18a,
  dark: 0xb39676,
  crack: 0x8f7862,
  scrub: 0xc8ba70,
  scrubOlive: 0x96945a,
} as const;

/**
 * Spires built as voxel volumes (#23) instead of rock batches: the east gate
 * tower, the south tower and the west gate tower.
 */
export const VOXEL_SPIRES: readonly number[] = [0, 4, 10];

/** Mirrors PLAYER_BOUNDS in Game.ts; formations must never reach the walkable meadow. */
const WALK_X = 71;
const WALK_Z_MIN = -75;
const WALK_Z_MAX = 71;

const COOL_SHADOW = new THREE.Color(0x8b8794);
const PALE_SAND = new THREE.Color(SAND.pale);
const DARK_BED = new THREE.Color(SAND.dark);
const CRACK_TINT = new THREE.Color(0x635146);
const DRY_GOLD = new THREE.Color(PAL.grassGold);

const paintSandstone: FacePainter = (color, normal, center, random) => {
  const up = Math.max(0, normal.y);
  // Broad horizontal beds plus a fine silt line. This is baked colour, not a texture.
  const bed = Math.sin(center.y * 0.58 + 1.35) * 0.5 + 0.5;
  const broadBed = smoothstep(0.38, 0.86, Math.sin(center.y * 0.31 + 0.7) * 0.5 + 0.5);
  const seam = smoothstep(0.7, 0.94, Math.sin(center.y * 0.9 + 2.1) * 0.5 + 0.5);
  const fine = Math.sin(center.y * 2.6 + center.x * 0.03 + 0.7) * 0.5 + 0.5;
  color.lerp(DARK_BED, broadBed * 0.12 + seam * 0.1);
  color.multiplyScalar(0.945 + bed * 0.05 - fine * 0.02);
  color.lerp(PALE_SAND, up * 0.07);
  const facingSun = normal.x * -0.54 + normal.z * 0.4;
  color.lerp(COOL_SHADOW, Math.max(0, -facingSun) * 0.1);
  color.multiplyScalar(0.94 + up * 0.08 + (random - 0.5) * 0.045);
};

/**
 * Sandstone plus one or two dark vertical fissures baked as an angular sector.
 * This keeps the crack in the surface instead of adding a floating dark slab.
 */
function makeCrackPainter(
  centerX: number,
  centerZ: number,
  seed: number,
  baseY: number,
  height: number,
): FacePainter {
  const cracks = [
    {
      angle: hash1(seed + 501) * TAU,
      width: 0.045 + hash1(seed + 503) * 0.035,
      from: 0.08 + hash1(seed + 505) * 0.12,
      to: 0.52 + hash1(seed + 507) * 0.34,
    },
    {
      angle: hash1(seed + 511) * TAU,
      width: 0.03 + hash1(seed + 513) * 0.03,
      from: 0.2 + hash1(seed + 515) * 0.16,
      to: 0.42 + hash1(seed + 517) * 0.2,
    },
  ];
  return (color, normal, center, random) => {
    paintSandstone(color, normal, center, random);
    for (const crack of cracks) {
      const y = (center.y - baseY) / height;
      if (y < crack.from || y > crack.to) continue;
      let da = Math.atan2(center.z - centerZ, center.x - centerX) - crack.angle;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      if (Math.abs(da) > crack.width) continue;
      color.lerp(CRACK_TINT, 0.5 + random * 0.12);
    }
  };
}

const paintScrub: FacePainter = (color, normal, center, random) => {
  const up = Math.max(0, normal.y);
  color.lerp(DRY_GOLD, 0.08 + up * 0.12);
  color.multiplyScalar(0.86 + up * 0.16 + (random - 0.5) * 0.16);
};

function isOutsideWalkable(x: number, z: number, radius: number): boolean {
  return (
    x + radius <= -WALK_X ||
    x - radius >= WALK_X ||
    z + radius <= WALK_Z_MIN ||
    z - radius >= WALK_Z_MAX
  );
}

/**
 * One eroded, faceted tier of a mesa, closed all round: a layer that stands out over the one below is seen from
 * underneath, and an open one showed the sky through the rock (#241). Local y runs from 0 to height. The big shape
 * (`body`) is the whole mesa's, so its layers lie on one another; `seed` only chips each edge.
 */
export function tierGeometry(
  radiusBottom: number,
  radiusTop: number,
  height: number,
  segments: number,
  body: number,
  seed: number,
  jitter = 0.08,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const rb = new Float32Array(segments);
  const rt = new Float32Array(segments);
  for (let k = 0; k < segments; k++) {
    const own = 1 + (hash1(body + k * 13 + 1) - 0.5) * jitter * 2;
    rb[k] = radiusBottom * own * (1 + (hash1(seed + k * 17 + 3) - 0.5) * 0.05);
    rt[k] = radiusTop * own * (1 + (hash1(seed + k * 23 + 5) - 0.5) * 0.05);
  }
  for (let k = 0; k < segments; k++) {
    const k2 = (k + 1) % segments;
    const a0 = (k / segments) * TAU;
    const a1 = (k2 / segments) * TAU;
    const b0x = Math.cos(a0) * rb[k];
    const b0z = Math.sin(a0) * rb[k];
    const b1x = Math.cos(a1) * rb[k2];
    const b1z = Math.sin(a1) * rb[k2];
    const t0x = Math.cos(a0) * rt[k];
    const t0z = Math.sin(a0) * rt[k];
    const t1x = Math.cos(a1) * rt[k2];
    const t1z = Math.sin(a1) * rt[k2];
    positions.push(b0x, 0, b0z, t0x, height, t0z, b1x, 0, b1z);
    positions.push(b1x, 0, b1z, t0x, height, t0z, t1x, height, t1z);
    // Sandy, flat cap, facing up; and the underside, facing down.
    positions.push(0, height, 0, t1x, height, t1z, t0x, height, t0z);
    positions.push(0, 0, 0, b0x, 0, b0z, b1x, 0, b1z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return g;
}

/** A cheap five-blade dry grass tuft, reused for every scatter. */
function tuftGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  for (let i = 0; i < 5; i++) {
    const a = hash1(i * 31 + 4) * TAU;
    const baseR = 0.03 + hash1(i * 17 + 9) * 0.15;
    const bx = Math.cos(a) * baseR;
    const bz = Math.sin(a) * baseR;
    const width = 0.035 + hash1(i * 11 + 2) * 0.04;
    const height = 0.42 + hash1(i * 23 + 7) * 0.48;
    const lean = (hash1(i * 41 + 3) - 0.5) * 0.4;
    const px = -Math.sin(a) * width;
    const pz = Math.cos(a) * width;
    positions.push(bx - px, 0, bz - pz, bx + px, 0, bz + pz, bx + lean, height, bz + lean * 0.7);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return g;
}

/** Where the rim's spires and buttes stand (the world map draws them there too, #137). */
export const SPIRE_SITES: readonly SpireSpec[] = [
  { x: 99, z: 2, radius: 7, height: 32, seed: 1101 },
  { x: 95, z: 30, radius: 8.5, height: 49, seed: 1102 },
  { x: 84, z: 56, radius: 7, height: 34, seed: 1103 },
  { x: 58, z: 84, radius: 7.5, height: 44, seed: 1104 },
  { x: 26, z: 92, radius: 7, height: 29, seed: 1105 },
  { x: -8, z: 94, radius: 8, height: 53, seed: 1106 },
  { x: -42, z: 88, radius: 7.5, height: 41, seed: 1107 },
  { x: -74, z: 86, radius: 8.5, height: 57, seed: 1108 },
  { x: -94, z: 64, radius: 7, height: 38, seed: 1109 },
  { x: -101, z: 30, radius: 9, height: 50, seed: 1110 },
  { x: -100, z: -8, radius: 7, height: 33, seed: 1111 },
  { x: -92, z: -42, radius: 8, height: 47, seed: 1112 },
  { x: -84, z: -72, radius: 6.5, height: 27, seed: 1113 },
  { x: -58, z: -90, radius: 7, height: 55, seed: 1114 },
  { x: -26, z: -92, radius: 7.5, height: 58, seed: 1115 },
  { x: 22, z: -92, radius: 8, height: 62, seed: 1116 },
  { x: 54, z: -90, radius: 9.5, height: 60, seed: 1117 },
  { x: 84, z: -78, radius: 7, height: 49, seed: 1118 },
  { x: 96, z: -40, radius: 8, height: 55, seed: 1119 },
];

export const MESA_SITES: readonly MesaSpec[] = [
  { x: 86, z: 82, radius: 13, height: 16, seed: 2201 },
  { x: 66, z: -98, radius: 12, height: 56, seed: 2203 },
  { x: -104, z: 90, radius: 13, height: 30, seed: 2207 },
  { x: -100, z: -94, radius: 12, height: 20, seed: 2211 },
];

/**
 * Sandstone spires, mesas and natural arches around the meadow rim.
 *
 * Everything is merged into three static draw calls:
 *   1. pale sandstone bodies, strata, arches and boulders
 *   2. sparse dry scrub
 *
 * The bases sit outside the walking bounds; only flight is obstructed.
 */
export class Crags {
  readonly group = new THREE.Group();
  readonly obstacles: AirObstacle[] = [];
  readonly flightCeiling = 132;

  private readonly terrain: Terrain;
  /** Solid parts become static collision hulls (#5). */
  private readonly stone = new MeshBuilder({ solids: 0.3 });
  private readonly scrub = new MeshBuilder();

  private readonly fineRocks: THREE.BufferGeometry[];
  private readonly midRocks: THREE.BufferGeometry[];
  private readonly smallRocks: THREE.BufferGeometry[];
  private readonly tuftGeo = tuftGeometry();

  constructor(terrain: Terrain) {
    this.terrain = terrain;
    this.group.name = 'SandstoneCrags';

    this.fineRocks = [
      wornRock(4101, 2, 0.28),
      wornRock(4103, 2, 0.32),
      wornRock(4107, 2, 0.25),
    ];
    this.midRocks = [
      wornRock(4201, 1, 0.3),
      wornRock(4203, 1, 0.35),
      wornRock(4207, 1, 0.26),
      wornRock(4211, 1, 0.32),
    ];
    this.smallRocks = [
      wornRock(4301, 0, 0.38),
      wornRock(4303, 0, 0.32),
      wornRock(4307, 0, 0.42),
    ];

    this.buildSpires();
    this.buildMesas();
    this.buildArches();
    this.buildFallens();
    this.buildMeshes();
  }

  /* ---------------------------------------------------------------- */
  /* Placement                                                         */
  /* ---------------------------------------------------------------- */

  // Nineteen spires ring the rim in two outer layers. The gaps left between
  // them form the main gates: east (99,2)-(96,-40), south (26,92)-(-8,94),
  // west (-101,30)-(-100,-8), north (-26,-92)-(22,-92), plus wide diagonal
  // slots at (84,56)-(58,84) and (84,-78)-(96,-40).
  readonly spires: readonly SpireSpec[] = SPIRE_SITES;

  // Four flat-topped buttes at the corners of the aerial playground.
  /** Spire and mesa footprints (#20: the scatter keeps clear of them). */
  footprints(): Array<{ x: number; z: number; radius: number }> {
    return [...this.spires, ...this.mesas].map((s) => ({ x: s.x, z: s.z, radius: s.radius }));
  }

  private readonly mesas: readonly MesaSpec[] = MESA_SITES;

  // Arch openings run radially through the ring, so a flyer can thread them
  // while crossing between the valley and the crags.
  private readonly arches: ArchSpec[] = [
    { x: 9, z: 84, yaw: 0, innerR: 9, thickness: 6, depth: 10, spring: 15, seed: 3301 },
    { x: 94, z: -20, yaw: Math.PI / 2, innerR: 9, thickness: 6, depth: 10, spring: 16, seed: 3307 },
  ];

  private readonly mesaFractions = [0, 0.12, 0.24, 0.36, 0.48, 0.6, 0.72, 0.84, 1];
  private readonly mesaProfile = [1, 0.98, 1.0, 0.93, 0.95, 0.86, 0.84, 0.7, 0.46];

  /* ---------------------------------------------------------------- */
  /* Spires                                                            */
  /* ---------------------------------------------------------------- */

  private buildSpires(): void {
    for (let index = 0; index < this.spires.length; index++) {
      const spec = this.spires[index];
      const { radius, height, seed } = spec;
      const groundY = this.terrain.heightAt(spec.x, spec.z);
      const baseY = groundY - 1.2;
      const rng = mulberry32(seed * 977 + 13);
      const yaw = rng() * TAU;
      const leanX = (rng() - 0.5) * height * 0.045;
      const leanZ = (rng() - 0.5) * height * 0.045;
      const lowerColor = hash1(seed) > 0.68 ? SAND.warm : SAND.mid;
      const crackPaint = makeCrackPainter(spec.x, spec.z, seed, baseY, height);

      // #23: voxel spires are volumes (VoxelTerrain); only their foot dressing is here.
      const voxel = VOXEL_SPIRES.includes(index);
      if (!voxel) {
        // Wide eroded foot and three leaning bodies. The lower body is the
        // widest silhouette, so the flight capsule below is slightly inset.
        this.stone.add(this.fineRocks[(seed + 0) % 3], SAND.dark, {
          matrix: trs(
            spec.x,
            baseY + height * 0.07,
            spec.z,
            yaw + 0.4,
            0.02,
            -0.02,
            radius * 1.28,
            height * 0.1,
            radius * 1.24,
          ),
          variation: 0.11,
          painter: paintSandstone,
        });
        this.stone.add(this.fineRocks[(seed + 1) % 3], lowerColor, {
          matrix: trs(
            spec.x + leanX * 0.18,
            baseY + height * 0.25,
            spec.z + leanZ * 0.18,
            yaw + 0.5,
            (rng() - 0.5) * 0.07,
            (rng() - 0.5) * 0.07,
            radius * 1.07,
            (height * 0.3) / 0.82,
            radius * 1.02,
          ),
          variation: 0.1,
          painter: crackPaint,
        });
        this.stone.add(this.midRocks[(seed + 2) % 4], SAND.light, {
          matrix: trs(
            spec.x + leanX * 0.55,
            baseY + height * 0.63,
            spec.z + leanZ * 0.55,
            yaw + 1.1,
            0.02,
            -0.03,
            radius * 0.84,
            (height * 0.27) / 0.82,
            radius * 0.8,
          ),
          variation: 0.1,
          painter: crackPaint,
        });
        this.stone.add(this.midRocks[(seed + 3) % 4], SAND.light, {
          matrix: trs(
            spec.x + leanX,
            baseY + height * 0.89,
            spec.z + leanZ,
            yaw + 1.7,
            -0.015,
            0.025,
            radius * 0.55,
            (height * 0.16) / 0.82,
            radius * 0.52,
          ),
          variation: 0.11,
          painter: crackPaint,
        });

        // A cap rock on many towers gives the eroded silhouette a hard lid.
        if (hash1(seed + 91) > 0.36) {
          const cap = radius * (0.42 + hash1(seed + 19) * 0.18);
          this.stone.add(this.smallRocks[seed % 3], SAND.pale, {
            matrix: trs(
              spec.x + leanX,
              baseY + height * 1.015,
              spec.z + leanZ,
              yaw + 2.1,
              0,
              0,
              cap,
              (radius * 0.15) / 0.82,
              cap * 0.82,
            ),
            variation: 0.12,
            painter: paintSandstone,
          });
        }
      }

      // Fallen boulders and a leaning fin at the foot for scale.
      const boulders = 2 + (seed % 2);
      for (let i = 0; i < boulders; i++) {
        const a = rng() * TAU;
        const distance = radius * (1.16 + rng() * 0.38);
        const bx = spec.x + Math.cos(a) * distance;
        const bz = spec.z + Math.sin(a) * distance;
        const size = 1.1 + rng() * 2.6;
        if (!isOutsideWalkable(bx, bz, size * 1.4)) continue;
        const by = this.terrain.heightAt(bx, bz);
        this.stone.add(this.smallRocks[(seed + i * 7) % 3], i % 2 ? SAND.mid : SAND.warm, {
          matrix: trs(
            bx,
            by + size * 0.28,
            bz,
            rng() * TAU,
            (rng() - 0.5) * 0.18,
            (rng() - 0.5) * 0.18,
            size * 1.16,
            size * 0.54,
            size * 0.94,
          ),
          variation: 0.13,
          painter: paintSandstone,
        });
      }

      if (index % 3 === 0) {
        const a = yaw + 1.1;
        const distance = radius * 1.5;
        const fx = spec.x + Math.cos(a) * distance;
        const fz = spec.z + Math.sin(a) * distance;
        const finHeight = 4.5 + hash1(seed + 83) * 6;
        if (isOutsideWalkable(fx, fz, 2.2)) {
          const fy = this.terrain.heightAt(fx, fz);
          this.stone.add(this.fineRocks[(seed + 2) % 3], SAND.warm, {
            matrix: trs(
              fx,
              fy + finHeight * 0.42,
              fz,
              a + 0.7,
              0.1,
              0.22,
              1.05 + hash1(seed + 85) * 0.8,
              finHeight / 1.64,
              0.8 + hash1(seed + 87) * 0.45,
            ),
            variation: 0.13,
            painter: paintSandstone,
          });
        }
      }

      // A low sand apron blends the sandstone foot into the meadow.
      this.stone.add(this.smallRocks[(seed + 4) % 3], SAND.light, {
        matrix: trs(
          spec.x,
          groundY + 0.06,
          spec.z,
          yaw + 0.8,
          0,
          0,
          radius * (1.38 + hash1(seed + 29) * 0.22),
          0.08,
          radius * (1.28 + hash1(seed + 31) * 0.2),
        ),
        variation: 0.14,
        painter: paintSandstone,
      });

      // A dry tuft or two at the foot.
      const tuftAngle = hash1(seed + 101) * TAU;
      const tx = spec.x + Math.cos(tuftAngle) * radius * 1.35;
      const tz = spec.z + Math.sin(tuftAngle) * radius * 1.35;
      if (isOutsideWalkable(tx, tz, 0.8)) {
        this.addTuft(tx, this.terrain.heightAt(tx, tz) + 0.05, tz, 0.7 + hash1(seed + 103) * 0.5, seed + 105);
      }

      if (!voxel) {
        this.obstacles.push({
          x: spec.x,
          z: spec.z,
          radius: radius * 0.94,
          bottom: groundY - 3,
          top: groundY + height * 1.06,
        });
      }
    }
  }

  /* ---------------------------------------------------------------- */
  /* Mesas                                                             */
  /* ---------------------------------------------------------------- */

  private mesaRadiusAt(radius: number, t: number): number {
    const f = Math.max(0, Math.min(1, t));
    for (let i = 0; i < this.mesaFractions.length - 1; i++) {
      const f0 = this.mesaFractions[i];
      const f1 = this.mesaFractions[i + 1];
      if (f <= f1) {
        const u = (f - f0) / Math.max(1e-6, f1 - f0);
        return radius * (this.mesaProfile[i] + (this.mesaProfile[i + 1] - this.mesaProfile[i]) * u);
      }
    }
    return radius * this.mesaProfile[this.mesaProfile.length - 1];
  }

  private buildMesas(): void {
    for (const spec of this.mesas) {
      const { radius, height, seed } = spec;
      const groundY = this.terrain.heightAt(spec.x, spec.z);
      const rng = mulberry32(seed * 613 + 7);
      const baseYaw = rng() * TAU;
      let lastOffsetX = 0;
      let lastOffsetZ = 0;

      for (let i = 0; i < this.mesaFractions.length - 1; i++) {
        const f0 = this.mesaFractions[i];
        const f1 = this.mesaFractions[i + 1];
        const r0 = radius * this.mesaProfile[i];
        const r1 = radius * this.mesaProfile[i + 1];
        const tierHeight = (f1 - f0) * height;
        const offsetX = (hash1(seed + i * 17) - 0.5) * radius * 0.03;
        const offsetZ = (hash1(seed + i * 23 + 3) - 0.5) * radius * 0.03;
        lastOffsetX = offsetX;
        lastOffsetZ = offsetZ;
        // Each layer sits a little in the one below; the lowest goes into the ground.
        const sunk = i === 0 ? 2 : 0.35;
        const color =
          i === this.mesaFractions.length - 2
            ? SAND.pale
            : [SAND.mid, SAND.warm, SAND.light][i % 3];
        this.stone.add(tierGeometry(r0, r1, tierHeight + sunk, 11, seed, seed + i * 41, 0.09), color, {
          matrix: trs(
            spec.x + offsetX,
            groundY + f0 * height - sunk,
            spec.z + offsetZ,
            baseYaw,
            0,
            0,
          ),
          variation: 0.1,
          painter: paintSandstone,
        });
      }

      // Base rubble.
      for (let i = 0; i < 4; i++) {
        const a = rng() * TAU;
        const distance = radius * (1.08 + rng() * 0.22);
        const bx = spec.x + Math.cos(a) * distance;
        const bz = spec.z + Math.sin(a) * distance;
        const size = 1.4 + rng() * 3.2;
        if (!isOutsideWalkable(bx, bz, size * 1.4)) continue;
        const by = this.terrain.heightAt(bx, bz);
        this.stone.add(this.smallRocks[(seed + i) % 3], i % 2 ? SAND.warm : SAND.dark, {
          matrix: trs(bx, by + size * 0.26, bz, rng() * TAU, 0, 0, size * 1.1, size * 0.5, size * 0.9),
          variation: 0.12,
          painter: paintSandstone,
        });
      }

      // Flat sandy top: a scatter of small stones and sparse dry tufts.
      const topR = radius * this.mesaProfile[this.mesaProfile.length - 1];
      const topY = groundY + height;
      for (let i = 0; i < 4; i++) {
        const a = rng() * TAU;
        const rr = Math.sqrt(rng()) * topR * 0.82;
        const bx = spec.x + lastOffsetX + Math.cos(a) * rr;
        const bz = spec.z + lastOffsetZ + Math.sin(a) * rr;
        const size = 0.7 + rng() * 1.5;
        this.stone.add(this.smallRocks[(seed + i * 5) % 3], i === 0 ? SAND.light : SAND.mid, {
          matrix: trs(bx, topY + size * 0.22, bz, rng() * TAU, 0, 0, size * 1.1, size * 0.38, size * 0.85),
          variation: 0.13,
          painter: paintSandstone,
        });
      }
      const tufts = 5 + (seed % 4);
      for (let i = 0; i < tufts; i++) {
        const a = rng() * TAU;
        const rr = Math.sqrt(rng()) * topR * 0.78;
        this.addTuft(
          spec.x + lastOffsetX + Math.cos(a) * rr,
          topY + 0.06,
          spec.z + lastOffsetZ + Math.sin(a) * rr,
          0.7 + rng() * 0.8,
          seed + i * 11,
        );
      }
      for (let i = 0; i < 2; i++) {
        const a = rng() * TAU;
        const rr = Math.sqrt(rng()) * topR * 0.6;
        this.addShrub(
          spec.x + lastOffsetX + Math.cos(a) * rr,
          topY + 0.1,
          spec.z + lastOffsetZ + Math.sin(a) * rr,
          0.5 + rng() * 0.7,
          seed + i * 19,
        );
      }

      // A couple of gold specks on the exposed first and second ledges.
      for (const f of [0.24, 0.48]) {
        const a = baseYaw + hash1(seed + f * 211) * TAU;
        const rr = this.mesaRadiusAt(radius, f) * 0.98;
        this.addTuft(
          spec.x + Math.cos(a) * rr,
          groundY + f * height + 0.06,
          spec.z + Math.sin(a) * rr,
          0.55 + hash1(seed + f * 223) * 0.45,
          seed + Math.round(f * 1000),
        );
      }

      this.obstacles.push({
        x: spec.x,
        z: spec.z,
        radius: radius * 0.94,
        bottom: groundY - 3,
        top: groundY + height,
      });
    }
  }

  /* ---------------------------------------------------------------- */
  /* Natural arches                                                    */
  /* ---------------------------------------------------------------- */

  private buildArch(spec: ArchSpec): void {
    const midR = spec.innerR + spec.thickness * 0.5;
    const legR = spec.thickness * 0.61;
    const baseRotation = new THREE.Matrix4().makeRotationY(spec.yaw);

    const legPoints = [-midR, midR].map((lx) => {
      const p = new THREE.Vector3(lx, 0, 0).applyMatrix4(baseRotation);
      const x = spec.x + p.x;
      const z = spec.z + p.z;
      return { x, z, ground: this.terrain.heightAt(x, z) };
    });
    const centerGround = this.terrain.heightAt(spec.x, spec.z);
    const springY = Math.max(centerGround, ...legPoints.map((p) => p.ground)) + spec.spring;
    const ringBase = trs(spec.x, springY, spec.z, spec.yaw);
    const rng = mulberry32(spec.seed * 197 + 3);

    // Nine overlapping rock masses make the open ring. The hole stays clear.
    const chunks = 9;
    for (let i = 0; i < chunks; i++) {
      const a = ((i + 0.5) / chunks) * Math.PI;
      const spacing = (Math.PI * midR) / chunks;
      const tangential = spacing * 0.76;
      const radial = spec.thickness * 0.57;
      const depth = spec.depth * 0.54;
      this.stone.add(this.fineRocks[(spec.seed + i) % 3], i % 3 === 0 ? SAND.light : SAND.mid, {
        matrix: ringBase.clone().multiply(
          trs(
            Math.cos(a) * midR,
            Math.sin(a) * midR,
            0,
            0,
            0,
            a - Math.PI / 2,
            tangential,
            radial,
            depth,
          ),
        ),
        variation: 0.12,
        painter: paintSandstone,
      });
    }

    // Thick salt-and-pepper legs down to their own ground.
    for (let side = 0; side < legPoints.length; side++) {
      const leg = legPoints[side];
      const legHeight = springY - leg.ground + 3;
      const legChunks = 3;
      const step = legHeight / legChunks;
      for (let j = 0; j < legChunks; j++) {
        const cy = leg.ground - 2 + (j + 0.5) * step;
        const taper = 1.06 - j * 0.05;
        this.stone.add(this.midRocks[(spec.seed + side * 7 + j) % 4], j % 2 ? SAND.light : SAND.mid, {
          matrix: trs(
            leg.x + (hash1(spec.seed + side * 11 + j) - 0.5) * 0.7,
            cy,
            leg.z + (hash1(spec.seed + side * 13 + j) - 0.5) * 0.7,
            spec.yaw + j * 0.4,
            0.04,
            (hash1(spec.seed + side * 17 + j) - 0.5) * 0.1,
            legR * taper,
            (step * 1.35) / 1.64,
            legR * taper,
          ),
          variation: 0.12,
          painter: paintSandstone,
        });
      }

      // Knot of rock where the leg meets the ring.
      this.stone.add(this.fineRocks[(spec.seed + side * 5) % 3], SAND.light, {
        matrix: trs(leg.x, springY - 0.5, leg.z, spec.yaw + side, 0.03, 0.02, legR * 1.25, (legR * 1.25) / 0.82, spec.depth * 0.42),
        variation: 0.11,
        painter: paintSandstone,
      });

      // Base rubble.
      for (let i = 0; i < 2; i++) {
        const a = spec.yaw + side * Math.PI + (i - 0.5) * 0.9;
        const bx = leg.x + Math.cos(a) * legR * 1.2;
        const bz = leg.z + Math.sin(a) * legR * 1.2;
        if (!isOutsideWalkable(bx, bz, 2)) continue;
        const by = this.terrain.heightAt(bx, bz);
        const size = 1.2 + rng() * 2.4;
        this.stone.add(this.smallRocks[(spec.seed + i + side) % 3], SAND.warm, {
          matrix: trs(bx, by + size * 0.25, bz, rng() * TAU, 0, 0, size, size * 0.55, size * 0.8),
          variation: 0.12,
          painter: paintSandstone,
        });
      }

      this.obstacles.push({
        x: leg.x,
        z: leg.z,
        radius: legR * 0.95,
        bottom: leg.ground - 3,
        top: springY + 0.5,
      });
    }

    // Dry tufts clinging to the crown of the arch.
    const apex = new THREE.Vector3(0, midR + 0.1, 0).applyMatrix4(ringBase);
    for (let i = 0; i < 2; i++) {
      this.addTuft(apex.x + (i - 0.5) * 1.5, apex.y + 0.15, apex.z + (i - 0.5) * 0.8, 0.6 + i * 0.2, spec.seed + 41 + i);
    }
  }

  private buildArches(): void {
    for (const spec of this.arches) this.buildArch(spec);
  }

  /* ---------------------------------------------------------------- */
  /* Fallen fins and vegetation                                        */
  /* ---------------------------------------------------------------- */

  private buildFallens(): void {
    const fins: Array<{ x: number; z: number; height: number; width: number; seed: number }> = [
      { x: 78, z: 68, height: 9, width: 1.5, seed: 5101 },
      { x: 30, z: 83, height: 7, width: 1.2, seed: 5107 },
      { x: -6, z: 84, height: 11, width: 1.8, seed: 5113 },
      { x: -66, z: 78, height: 8, width: 1.4, seed: 5119 },
      { x: -90, z: 53, height: 12, width: 2.1, seed: 5123 },
      { x: -94, z: -27, height: 10, width: 1.7, seed: 5129 },
      { x: -73, z: -66, height: 9, width: 1.5, seed: 5137 },
      { x: -44, z: -84, height: 13, width: 2.2, seed: 5141 },
      { x: 68, z: -84, height: 11, width: 1.8, seed: 5147 },
      { x: 91, z: -55, height: 8, width: 1.4, seed: 5153 },
    ];
    for (const fin of fins) {
      if (!isOutsideWalkable(fin.x, fin.z, fin.width * 2)) continue;
      const y = this.terrain.heightAt(fin.x, fin.z);
      this.stone.add(this.fineRocks[fin.seed % 3], SAND.warm, {
        matrix: trs(
          fin.x,
          y + fin.height * 0.42,
          fin.z,
          hash1(fin.seed) * TAU,
          0.1,
          (hash1(fin.seed + 3) - 0.5) * 0.8,
          fin.width,
          fin.height / 1.64,
          fin.width * 0.55,
        ),
        variation: 0.14,
        painter: paintSandstone,
      });
    }
  }

  private addTuft(x: number, y: number, z: number, scale: number, seed: number): void {
    this.scrub.add(this.tuftGeo, SAND.scrub, {
      matrix: trs(x, y, z, hash1(seed) * TAU, 0, 0, scale, scale * (0.8 + hash1(seed + 7) * 0.6), scale),
      variation: 0.2,
      painter: paintScrub,
    });
  }

  private addShrub(x: number, y: number, z: number, scale: number, seed: number): void {
    this.scrub.add(this.smallRocks[seed % 3], seed % 2 ? SAND.scrubOlive : SAND.scrub, {
      matrix: trs(x, y + scale * 0.2, z, hash1(seed + 13) * TAU, 0, 0, scale, scale * 0.6, scale * 0.8),
      variation: 0.18,
      painter: paintScrub,
    });
  }

  /* ---------------------------------------------------------------- */
  /* Render                                                            */
  /* ---------------------------------------------------------------- */

  private buildMeshes(): void {
    const stoneMaterial = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.96,
      metalness: 0,
      dithering: true,
    });
    withSoftEdges(withRockGrain(stoneMaterial, { scale: 17, strength: 0.32, hew: 0.36 }), { radius: 0.3, wear: 0.1, foot: 0.75, climb: 1.3 });
    const scrubMaterial = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.92,
      metalness: 0,
      side: THREE.DoubleSide,
      dithering: true,
    });

    const stone = new THREE.Mesh(this.stone.build(), stoneMaterial);
    seatFoot(stone.geometry, null, (x, z) => this.terrain.heightAt(x, z));
    stone.name = 'CragsSandstone';
    stone.castShadow = true;
    stone.receiveShadow = true;
    this.group.add(stone);

    const scrub = new THREE.Mesh(this.scrub.build(), scrubMaterial);
    scrub.name = 'CragsScrub';
    scrub.castShadow = false;
    scrub.receiveShadow = true;
    this.group.add(scrub);
  }

  /* ---------------------------------------------------------------- */
  /* Flight collision                                                  */
  /* ---------------------------------------------------------------- */

  isInsideObstacle(x: number, y: number, z: number, radius = 0): boolean {
    for (const obstacle of this.obstacles) {
      if (y < obstacle.bottom || y > obstacle.top) continue;
      const reach = obstacle.radius + radius;
      const dx = x - obstacle.x;
      const dz = z - obstacle.z;
      if (dx * dx + dz * dz < reach * reach) return true;
    }
    return false;
  }

  /**
   * Push a flying point out of any sandstone cylinder. Iterates a few times so
   * overlapping tower groups cannot leave the point trapped in a neighbour.
   */
  resolveFlightCollision(position: THREE.Vector3, radius = 1.2): boolean {
    let hit = false;
    for (let pass = 0; pass < 5; pass++) {
      let pushed = false;
      for (const obstacle of this.obstacles) {
        if (position.y < obstacle.bottom || position.y > obstacle.top) continue;
        const reach = obstacle.radius + radius;
        const dx = position.x - obstacle.x;
        const dz = position.z - obstacle.z;
        const distanceSq = dx * dx + dz * dz;
        if (distanceSq >= reach * reach) continue;

        const distance = Math.sqrt(distanceSq);
        let nx = 1;
        let nz = 0;
        if (distance > 1e-4) {
          nx = dx / distance;
          nz = dz / distance;
        }
        position.x = obstacle.x + nx * (reach + 0.02);
        position.z = obstacle.z + nz * (reach + 0.02);
        pushed = true;
        hit = true;
      }
      if (!pushed) break;
    }
    return hit;
  }
}
