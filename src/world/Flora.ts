import * as THREE from 'three';
import { foliageUniforms, leavesFor } from './foliage';
import type { BatchPart } from '../destruction/Batches';
import { PAL, SUN_DIR } from './palette';
import {
  CROWN_POS,
  SHRINE_POS,
  STREAM_NODES,
  TREE_POS,
  type Terrain,
} from './Terrain';
import {
  MeshBuilder,
  leafTriangleGeometry,
  rockGeometry,
  taperedLimbGeometry,
  trs,
} from './geometry';
import {
  createFoliageMaterial,
  createGrassMaterial,
  createReedMaterial,
  createWoodMaterial,
  makeWindUniforms,
  type WindUniforms,
  withWind,
} from './materials';
import {
  clamp,
  hash1,
  hash3,
  mulberry32,
  noise2,
  smoothstep,
  TAU,
} from './noise';
import {
  butterflyTexture,
  glowTexture,
  petalTexture,
  sparkleTexture,
} from './textures';

type TreeKind = 'blossom' | 'golden' | 'olive';

interface TreePlacement {
  x: number;
  z: number;
  kind: TreeKind;
  scale: number;
  seed: number;
}

const TREE_LIST: TreePlacement[] = [
  { x: -34.5, z: 7.2, kind: 'blossom', scale: 1.25, seed: 11 },
  { x: -32.0, z: 20.5, kind: 'blossom', scale: 1.08, seed: 17 },
  { x: -19.0, z: 19.0, kind: 'blossom', scale: 1.1, seed: 23 },
  { x: -40.5, z: 14.0, kind: 'blossom', scale: 0.92, seed: 29 },
  { x: -44.0, z: 34.0, kind: 'golden', scale: 1.05, seed: 33 },
  { x: -58.0, z: 35.5, kind: 'golden', scale: 0.86, seed: 37 },
  { x: -62.5, z: 23.0, kind: 'golden', scale: 0.96, seed: 41 },
  { x: -59.0, z: 17.0, kind: 'golden', scale: 0.78, seed: 47 },
  { x: -29.5, z: -1.5, kind: 'olive', scale: 0.94, seed: 53 },
  { x: -42.0, z: -14.5, kind: 'olive', scale: 1.06, seed: 59 },
  { x: -28.0, z: -18.5, kind: 'olive', scale: 0.9, seed: 61 },
  { x: -44.5, z: -3.5, kind: 'olive', scale: 0.82, seed: 67 },
  { x: -24.0, z: -54.0, kind: 'olive', scale: 1.02, seed: 71 },
  { x: 17.0, z: -44.0, kind: 'golden', scale: 0.92, seed: 79 },
  { x: 13.5, z: -35.0, kind: 'olive', scale: 0.86, seed: 83 },
  { x: -39.0, z: -34.0, kind: 'olive', scale: 0.8, seed: 89 },
  { x: 37.0, z: 10.0, kind: 'golden', scale: 0.98, seed: 97 },
  { x: 43.0, z: 2.0, kind: 'golden', scale: 0.95, seed: 101 },
  { x: 44.0, z: -27.0, kind: 'blossom', scale: 1.05, seed: 103 },
  { x: 27.0, z: -14.0, kind: 'olive', scale: 0.88, seed: 107 },
  { x: 23.0, z: 37.0, kind: 'olive', scale: 0.98, seed: 109 },
  { x: 37.0, z: 27.0, kind: 'golden', scale: 0.9, seed: 113 },
  { x: -61.0, z: 4.0, kind: 'olive', scale: 1.05, seed: 127 },
  { x: -49.0, z: -20.0, kind: 'olive', scale: 0.94, seed: 131 },
  { x: -21.0, z: 42.0, kind: 'golden', scale: 0.9, seed: 137 },
  { x: -10.0, z: 33.0, kind: 'blossom', scale: 0.82, seed: 139 },
  { x: 68.0, z: -26.0, kind: 'olive', scale: 1.25, seed: 149 },
  { x: 71.0, z: 4.0, kind: 'olive', scale: 1.15, seed: 151 },
  { x: 65.0, z: 24.0, kind: 'olive', scale: 1.0, seed: 157 },
];

const FLOWER_PATCHES = [
  { x: -26, z: 12, r: 14, type: 0 },
  { x: 2, z: 5, r: 17, type: 0 },
  { x: -9, z: 18, r: 12, type: 1 },
  { x: 9, z: 16, r: 11, type: 2 },
  { x: -13, z: 27, r: 11, type: 0 },
  { x: -36, z: -9, r: 12, type: 1 },
  { x: 16, z: 27, r: 11, type: 1 },
  { x: -46, z: 24, r: 13, type: 1 },
  { x: -16, z: -42, r: 11, type: 2 },
  { x: 2, z: -55, r: 10, type: 2 },
  { x: 34, z: -6, r: 10, type: 2 },
  { x: -54, z: 7, r: 10, type: 1 },
  { x: 43, z: -20, r: 9, type: 2 },
  { x: 30, z: 38, r: 9, type: 1 },
  { x: -2, z: -16, r: 13, type: 0 },
  { x: -17, z: -2, r: 11, type: 2 },
];

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _sun = new THREE.Vector3(SUN_DIR.x, SUN_DIR.y, SUN_DIR.z).normalize();

/* ------------------------------------------------------------------ */
/* Shared geometry generators                                          */
/* ------------------------------------------------------------------ */

function makeGrassGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const deep = new THREE.Color(PAL.grassDeep);
  const mid = new THREE.Color(PAL.grassMid);
  const light = new THREE.Color(PAL.grassLight);
  const gold = new THREE.Color(PAL.grassGold);
  const blades = 6;
  for (let b = 0; b < blades; b++) {
    const angle = b * 2.39996 + 0.6;
    const dirX = Math.cos(angle);
    const dirZ = Math.sin(angle);
    const sideX = -dirZ;
    const sideZ = dirX;
    const bx = Math.cos(angle * 1.7) * 0.075;
    const bz = Math.sin(angle * 1.7) * 0.075;
    const height = 0.34 + hash1(b * 13 + 3) * 0.36;
    const lean = (0.1 + hash1(b * 7 + 9) * 0.24) * height;
    const width = 0.048 + hash1(b * 17 + 2) * 0.03;
    const midY = height * 0.56;
    const midX = bx + dirX * lean * 0.32;
    const midZ = bz + dirZ * lean * 0.32;
    const tipX = bx + dirX * lean;
    const tipZ = bz + dirZ * lean;
    const mw = width * 0.62;
    const verts = [
      [bx - sideX * width, 0, bz - sideZ * width, deep],
      [bx + sideX * width, 0, bz + sideZ * width, deep],
      [midX + sideX * mw, midY, midZ + sideZ * mw, mid],
      [midX - sideX * mw, midY, midZ - sideZ * mw, mid],
      [tipX, height, tipZ, hash1(b * 3 + 11) > 0.7 ? gold : light],
    ] as const;
    const addTri = (a: (typeof verts)[number], bb: (typeof verts)[number], c: (typeof verts)[number]): void => {
      for (const v of [a, bb, c]) {
        positions.push(v[0], v[1], v[2]);
        colors.push(v[3].r, v[3].g, v[3].b);
      }
    };
    addTri(verts[0], verts[2], verts[1]);
    addTri(verts[1], verts[2], verts[3]);
    addTri(verts[2], verts[4], verts[3]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

function makeCloverGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const deep = new THREE.Color(PAL.grassDeep);
  const mid = new THREE.Color(PAL.grassMid);
  const light = new THREE.Color(PAL.grassLight);
  for (let i = 0; i < 5; i++) {
    const a = i * 2.39996;
    const r = 0.035 + hash1(i * 9 + 4) * 0.05;
    const cx = Math.cos(a) * r;
    const cz = Math.sin(a) * r;
    const s = 0.045 + hash1(i * 3 + 1) * 0.035;
    const sx = Math.cos(a + 0.5) * s;
    const sz = Math.sin(a + 0.5) * s;
    const y = 0.025 + hash1(i + 2) * 0.025;
    positions.push(cx - sx, y, cz - sz, cx + sx, y, cz + sz, cx + Math.cos(a) * s * 0.5, y + 0.015, cz + Math.sin(a) * s * 0.5);
    const c = hash1(i * 7) > 0.5 ? mid : light;
    for (let k = 0; k < 3; k++) colors.push(c.r, c.g, c.b);
  }
  // a few tiny dark stems
  positions.push(-0.02, 0, 0, 0.02, 0, 0, 0.02, 0.04, 0);
  for (let k = 0; k < 3; k++) colors.push(deep.r, deep.g, deep.b);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

function flowerGeometry(type: number): THREE.BufferGeometry {
  const b = new MeshBuilder();
  const stem = new THREE.CylinderGeometry(0.006, 0.011, 0.3, 3, 1);
  b.add(stem, PAL.grassDeep, {
    matrix: trs(0, 0.15, 0, 0, 0, (hash1(type) - 0.5) * 0.2),
    variation: 0.18,
  });
  b.add(new THREE.ConeGeometry(0.035, 0.14, 3), PAL.grassMid, {
    matrix: trs(0.04, 0.12, 0, 0.4, 0, 1.1),
    variation: 0.16,
  });

  if (type === 0) {
    // cream daisy
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      const petal = new THREE.BufferGeometry();
      petal.setAttribute(
        'position',
        new THREE.Float32BufferAttribute([0, 0, 0, 0.055, 0, 0.075, -0.035, 0.005, 0.06], 3),
      );
      b.add(petal, i % 3 === 0 ? PAL.blossomPale : PAL.ivory, {
        matrix: trs(0, 0.3 + (i % 2) * 0.015, 0, a, 0, 0.05),
        variation: 0.09,
      });
    }
    b.add(new THREE.CylinderGeometry(0.03, 0.033, 0.022, 6), PAL.gold, {
      matrix: trs(0, 0.325, 0),
      variation: 0.1,
    });
  } else if (type === 1) {
    // lavender sprig
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + 0.4;
      const rr = 0.022 + (i % 2) * 0.012;
      b.add(new THREE.ConeGeometry(0.022, 0.11 - i * 0.012, 4), i % 2 ? PAL.lavender : 0x9a86c4, {
        matrix: trs(Math.cos(a) * rr, 0.38 + i * 0.012, Math.sin(a) * rr, a, 0.24, 0),
        variation: 0.14,
      });
    }
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + 0.9;
      b.add(new THREE.ConeGeometry(0.008, 0.07, 3), PAL.lavender, {
        matrix: trs(Math.cos(a) * 0.06, 0.33, Math.sin(a) * 0.06, a, 0, 0.55),
        variation: 0.16,
      });
    }
  } else {
    // ember marigold
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU;
      const petal = new THREE.BufferGeometry();
      petal.setAttribute(
        'position',
        new THREE.Float32BufferAttribute([0, 0, 0, 0.048, 0, 0.07, -0.026, 0.006, 0.056], 3),
      );
      b.add(petal, i % 2 ? PAL.gold : PAL.ember, {
        matrix: trs(0, 0.31, 0, a, 0, 0.12),
        variation: 0.1,
      });
    }
    b.add(new THREE.CylinderGeometry(0.022, 0.026, 0.02, 5), PAL.goldDeep, {
      matrix: trs(0, 0.33, 0),
      variation: 0.12,
    });
  }
  const g = b.build();
  g.computeBoundingSphere();
  return g;
}

function makeReedGeometry(): THREE.BufferGeometry {
  const b = new MeshBuilder();
  for (let i = 0; i < 5; i++) {
    const a = i * 2.399 + 0.3;
    const h = 0.75 + hash1(i * 9 + 2) * 0.6;
    const lean = 0.08 + hash1(i + 3) * 0.16;
    const positions: number[] = [];
    const w = 0.012;
    const sideX = Math.cos(a + Math.PI / 2);
    const sideZ = Math.sin(a + Math.PI / 2);
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    const baseX = Math.cos(a * 1.3) * 0.06;
    const baseZ = Math.sin(a * 1.3) * 0.06;
    positions.push(baseX - sideX * w, 0, baseZ - sideZ * w);
    positions.push(baseX + dx * lean * 0.4 + sideX * w, h * 0.55, baseZ + dz * lean * 0.4 + sideZ * w);
    positions.push(baseX + dx * lean, h, baseZ + dz * lean);
    const blade = new THREE.BufferGeometry();
    blade.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    b.add(blade, i % 2 === 0 ? PAL.grassTeal : PAL.grassDeep, {
      variation: 0.14,
      bakeLight: 0.1,
    });
  }
  // Cattail heads.
  for (let i = 0; i < 2; i++) {
    b.add(new THREE.CylinderGeometry(0.025, 0.035, 0.2, 5), PAL.barkDeep, {
      matrix: trs(
        0.05 * (i === 0 ? 1 : -1),
        1.1,
        0.03 * i,
        0.15,
        0.08,
        0.04,
      ),
      variation: 0.1,
    });
  }
  const g = b.build();
  g.computeBoundingSphere();
  return g;
}

function makeMushroomGeometry(glow: boolean): THREE.BufferGeometry {
  const b = new MeshBuilder();
  b.add(new THREE.CylinderGeometry(0.018, 0.038, 0.17, 5, 1), glow ? 0xd8f0d9 : 0xf0dfc0, {
    matrix: trs(0, 0.085, 0),
    variation: 0.1,
  });
  const cap = new THREE.SphereGeometry(0.13, 7, 3, 0, TAU, 0, Math.PI * 0.55);
  b.add(cap, glow ? 0x74d6ba : 0xb45638, {
    matrix: trs(0, 0.15, 0, 0, 0, 0, 1, 0.62, 1),
    variation: 0.12,
    bakeLight: 0.14,
  });
  b.add(new THREE.CylinderGeometry(0.1, 0.115, 0.018, 7), glow ? 0xa8f5e1 : 0x7f5a3a, {
    matrix: trs(0, 0.16, 0),
    variation: 0.08,
  });
  const g = b.build();
  g.computeBoundingSphere();
  return g;
}

/* ------------------------------------------------------------------ */

interface PetalAnchor {
  x: number;
  y: number;
  z: number;
  radius: number;
  fall: number;
  count: number;
  warm: number;
}

export class Flora {
  readonly group = new THREE.Group();
  private readonly terrain: Terrain;
  private readonly wind: WindUniforms;
  private readonly pixelScale: number;
  private readonly grassMaterial: THREE.MeshStandardMaterial;
  private readonly particleUniforms: Record<string, THREE.IUniform>[] = [];
  /** Trunk footprints (also the physics trunk colliders, #5). */
  readonly treeBases: Array<{ x: number; z: number; r: number }> = [];
  /** Grove trees as sliceable batch objects (#21): their parts in the wood/leaf batches. */
  readonly groveTrees: Array<{ base: number; parts: BatchPart[] }> = [];
  private readonly blossomTrees: Array<{ x: number; y: number; z: number }> = [];
  private readonly flowerPoints: Array<{ x: number; y: number; z: number }> = [];
  private readonly densityMeshes: Array<{ mesh: THREE.InstancedMesh; full: number; floor: number; base: Float32Array }> = [];

  constructor(terrain: Terrain, renderer: THREE.WebGLRenderer) {
    this.terrain = terrain;
    this.wind = makeWindUniforms();
    this.group.name = 'LivingValley';
    const db = renderer.getDrawingBufferSize(new THREE.Vector2());
    this.pixelScale = Math.max(600, db.y);
    this.grassMaterial = createGrassMaterial(this.wind);

    this.buildTrees();
    this.buildGrass();
    this.buildClover();
    this.buildFlowers();
    this.buildReeds();
    this.buildShrubsAndStones();
    this.buildMushrooms();
    this.buildLitter();
    this.buildParticles();
  }

  /* ---------------------------------------------------------------- */
  /* Trees                                                             */
  /* ---------------------------------------------------------------- */

  private canPlace(x: number, z: number, clearance = 0): boolean {
    if (this.terrain.pathEdge(x, z) < clearance + 1.6) return false;
    if (this.terrain.waterMask(x, z, 1.0) > 0.02) return false;
    const h = this.terrain.heightAt(x, z);
    if (h > 17) return false;
    const hx = this.terrain.heightAt(x + 1.5, z) - this.terrain.heightAt(x - 1.5, z);
    const hz = this.terrain.heightAt(x, z + 1.5) - this.terrain.heightAt(x, z - 1.5);
    if (Math.hypot(hx, hz) > 2.8) return false;
    const exclusions = [
      [SHRINE_POS.verdant.x, SHRINE_POS.verdant.z, 6.5],
      [SHRINE_POS.tide.x, SHRINE_POS.tide.z, 6.5],
      [SHRINE_POS.sun.x, SHRINE_POS.sun.z, 6.5],
      [CROWN_POS.x, CROWN_POS.z, 21],
    ] as const;
    for (const [ex, ez, r] of exclusions) {
      if (Math.hypot(x - ex, z - ez) < r) return false;
    }
    return true;
  }

  private paintLeaf(
    color: THREE.Color,
    normal: THREE.Vector3,
    kind: TreeKind | 'great',
    random: number,
    goldBias = 0.5,
  ): void {
    const sunDot = normal.x * _sun.x + normal.y * 0.25 + normal.z * _sun.z;
    const up = normal.y;
    const deep = new THREE.Color(
      kind === 'blossom' ? PAL.blossomDeep : kind === 'great' ? PAL.leafTeal : PAL.leafDeep,
    );
    const mid = new THREE.Color(
      kind === 'blossom' ? PAL.blossom : kind === 'golden' || kind === 'great' ? PAL.leafOlive : PAL.leafOlive,
    );
    const bright = new THREE.Color(
      kind === 'blossom'
        ? PAL.blossomPale
        : kind === 'golden'
          ? PAL.goldBright
          : kind === 'great'
            ? PAL.leafGold
            : PAL.grassGold,
    );
    if (kind === 'golden' || kind === 'great') {
      mid.lerp(new THREE.Color(PAL.leafAmber), 0.1 + goldBias * 0.22);
    }
    color.copy(mid);
    color.lerp(deep, clamp(0.24 - up * 0.62, 0, 0.7));
    color.lerp(bright, clamp(up * 0.56 + sunDot * 0.7 + 0.05, 0, 0.9) * (0.6 + random * 0.4));
    color.offsetHSL(0, 0.02 + goldBias * 0.02, (random - 0.5) * 0.045);
  }

  private addBlob(
    builder: MeshBuilder,
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
    kind: TreeKind | 'great',
    baseColor: number,
    matrix: THREE.Matrix4,
    seed: number,
    goldBias = 0.5,
  ): void {
    const geo = new THREE.IcosahedronGeometry(1, 1);
    const p = geo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const vx = p.getX(i);
      const vy = p.getY(i);
      const vz = p.getZ(i);
      const j = 1 + (hash3(vx, vy, vz, seed) - 0.5) * 0.34;
      p.setXYZ(i, vx * j, vy * j, vz * j);
    }
    builder.add(geo, baseColor, {
      matrix: matrix.clone().multiply(trs(x, y, z, hash1(seed) * TAU, 0, 0, rx, ry, rz)),
      variation: 0.11,
      painter: (c, n, _center, rnd) => this.paintLeaf(c, n, kind, rnd, goldBias),
    });
  }

  private buildTrees(): void {
    const wood = new MeshBuilder();
    const leaves = new MeshBuilder();
    const goldLeaves = new MeshBuilder();
    const barkPaint = (c: THREE.Color, n: THREE.Vector3, center: THREE.Vector3): void => {
      const mossT = smoothstep(0.1, 0.9, n.y + noise2(center.x * 0.45, center.z * 0.45) * 0.45);
      c.lerp(new THREE.Color(PAL.moss), mossT * 0.38);
      c.lerp(new THREE.Color(PAL.barkLight), clamp(n.x * _sun.x + n.z * _sun.z, 0, 1) * 0.22);
    };

    // The great golden tree.
    const gx = TREE_POS.x;
    const gz = TREE_POS.z;
    const gy = this.terrain.heightAt(gx, gz) - 0.1;
    const base = trs(gx, gy, gz, 0.28, 0, 0);
    this.treeBases.push({ x: gx, z: gz, r: 3.0 });
    const trunkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.8, 3.5, 0.4),
      new THREE.Vector3(-0.6, 7.4, -0.5),
      new THREE.Vector3(0.9, 11.2, 0.4),
      new THREE.Vector3(0.0, 14.6, 0),
    ]);
    wood.add(taperedLimbGeometry(trunkCurve, 2.4, 0.85, 18, 8, 0.9), PAL.bark, {
      matrix: base,
      variation: 0.13,
      painter: barkPaint,
    });

    // Great roots reaching into the soil.
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU + 0.25;
      const len = 4 + hash1(i * 3 + 1) * 5;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.9, 0),
        new THREE.Vector3(Math.cos(a) * len * 0.5, 0.42, Math.sin(a) * len * 0.5),
        new THREE.Vector3(Math.cos(a + 0.15) * len, -0.9, Math.sin(a + 0.15) * len),
      ]);
      wood.add(taperedLimbGeometry(curve, 0.82, 0.16, 7, 5), PAL.barkDeep, {
        matrix: base,
        variation: 0.16,
        painter: barkPaint,
      });
    }

    const majorBranches: Array<{ p: THREE.Vector3[]; r0: number; r1: number }> = [
      {
        p: [new THREE.Vector3(0.4, 8.0, 0.2), new THREE.Vector3(5.0, 11.5, 2.4), new THREE.Vector3(10.5, 15.2, 4.2)],
        r0: 0.82,
        r1: 0.18,
      },
      {
        p: [new THREE.Vector3(-0.3, 9.0, 0.1), new THREE.Vector3(-6.0, 12.3, -1.4), new THREE.Vector3(-12.0, 15.2, -3.8)],
        r0: 0.9,
        r1: 0.2,
      },
      {
        p: [new THREE.Vector3(0.7, 10.0, 0.4), new THREE.Vector3(1.5, 14.6, 4.8), new THREE.Vector3(3.4, 18.0, 8.2)],
        r0: 0.7,
        r1: 0.16,
      },
      {
        p: [new THREE.Vector3(-0.2, 11.0, -0.2), new THREE.Vector3(-2.2, 15.2, -4.2), new THREE.Vector3(-5.0, 18.5, -7.0)],
        r0: 0.75,
        r1: 0.16,
      },
      {
        p: [new THREE.Vector3(0.0, 13.2, 0.0), new THREE.Vector3(0.8, 17.8, 0.4), new THREE.Vector3(1.2, 21.5, 0.2)],
        r0: 0.62,
        r1: 0.14,
      },
      {
        p: [new THREE.Vector3(0.5, 7.4, 0.2), new THREE.Vector3(6.4, 10.2, -2.0), new THREE.Vector3(9.4, 13.0, -6.2)],
        r0: 0.6,
        r1: 0.14,
      },
      {
        p: [new THREE.Vector3(-0.4, 6.6, -0.2), new THREE.Vector3(-6.0, 9.6, 2.2), new THREE.Vector3(-9.4, 12.8, 5.4)],
        r0: 0.62,
        r1: 0.14,
      },
    ];
    for (const branch of majorBranches) {
      const curve = new THREE.CatmullRomCurve3(branch.p);
      wood.add(taperedLimbGeometry(curve, branch.r0, branch.r1, 10, 6), PAL.bark, {
        matrix: base,
        variation: 0.14,
        painter: barkPaint,
      });
    }

    const greatBlobs = [
      [0, 16.0, 0, 4.8, 2.7, 4.4],
      [8.8, 16.2, 3.9, 4.0, 2.4, 3.6],
      [-9.4, 16.0, -3.2, 4.2, 2.4, 3.8],
      [4.2, 19.2, 6.4, 3.6, 2.2, 3.3],
      [-4.4, 19.6, -6.0, 3.8, 2.2, 3.4],
      [1.0, 22.2, 0.0, 3.8, 2.4, 3.5],
      [8.2, 14.0, -5.0, 3.0, 1.8, 2.8],
      [-7.8, 13.8, 4.8, 3.0, 1.8, 2.8],
      [12.4, 16.8, 0.6, 2.8, 1.7, 2.5],
      [-12.4, 16.6, -0.6, 2.8, 1.7, 2.5],
      [2.0, 17.2, 8.6, 2.8, 1.7, 2.5],
      [-2.2, 17.4, -8.4, 2.8, 1.7, 2.5],
      [6.0, 20.2, 2.2, 2.6, 1.6, 2.3],
      [-5.8, 20.4, -2.4, 2.6, 1.6, 2.3],
      [0.6, 24.4, 0.2, 2.4, 1.5, 2.2],
      [9.8, 18.0, 6.8, 2.2, 1.4, 2.0],
      [-9.6, 18.2, -6.6, 2.2, 1.4, 2.0],
      [4.8, 15.0, -3.6, 3.4, 2.0, 3.0],
      [-4.6, 15.2, 3.2, 3.4, 2.0, 3.0],
      [14.0, 14.6, 3.6, 1.7, 1.1, 1.5],
      [-13.8, 14.4, -2.4, 1.7, 1.1, 1.5],
      [3.2, 23.6, 3.8, 1.8, 1.1, 1.6],
      [-2.8, 23.2, -4.2, 1.8, 1.1, 1.6],
      [10.4, 20.8, -3.4, 1.9, 1.2, 1.6],
      [-10.8, 21.0, 3.0, 1.9, 1.2, 1.6],
      [17.2, 15.6, -2.8, 1.6, 1.0, 1.4],
      [-17.0, 15.2, 2.0, 1.6, 1.0, 1.4],
      [6.4, 24.8, -5.2, 1.5, 1.0, 1.4],
      [-6.8, 24.2, 5.0, 1.5, 1.0, 1.4],
      [14.6, 20.2, 7.8, 1.3, 0.9, 1.2],
      [-14.2, 20.0, -7.4, 1.3, 0.9, 1.2],
      [19.0, 15.2, 4.8, 1.2, 0.8, 1.1],
      [-18.6, 14.8, -4.0, 1.2, 0.8, 1.1],
    ] as const;
    for (let i = 0; i < greatBlobs.length; i++) {
      const b = greatBlobs[i];
      this.addBlob(
        goldLeaves,
        b[0],
        b[1],
        b[2],
        b[3],
        b[4],
        b[5],
        'great',
        i % 3 === 0 ? PAL.leafGold : PAL.leafOlive,
        base,
        900 + i,
        0.2 + (i % 5) * 0.16,
      );
    }

    // A fringe of loose, sunlit leaves rustling on the canopy edge.
    for (let i = 0; i < 300; i++) {
      const a = hash1(i * 13 + 3) * TAU;
      const r = 6.8 + hash1(i * 7 + 1) * 8.6;
      const y = 12.8 + hash1(i * 11 + 9) * 12.4;
      const geo = leafTriangleGeometry(0.1 + hash1(i * 5 + 2) * 0.16, i + 40);
      goldLeaves.add(geo, i % 4 === 0 ? PAL.leafGold : PAL.leafOlive, {
        matrix: base.clone().multiply(trs(Math.cos(a) * r, y, Math.sin(a) * r, hash1(i) * TAU, 0, (hash1(i + 8) - 0.5) * 0.8)),
        variation: 0.16,
        bakeLight: 0.14,
      });
    }

    // Hanging golden vine strands.
    for (let i = 0; i < 14; i++) {
      const a = hash1(i * 3 + 2) * TAU;
      const r = 2.2 + hash1(i * 7 + 5) * 8.2;
      const topY = 13.2 + hash1(i * 11 + 3) * 8;
      const drop = 2.4 + hash1(i * 13 + 1) * 5.2;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.cos(a) * r * 0.7, topY, Math.sin(a) * r * 0.55),
        new THREE.Vector3(Math.cos(a) * r, topY - drop * 0.4, Math.sin(a) * r * 0.85),
        new THREE.Vector3(Math.cos(a) * r * 1.04, topY - drop, Math.sin(a) * r * 0.96),
      ]);
      const geo = taperedLimbGeometry(curve, 0.035, 0.012, 6, 3);
      goldLeaves.add(geo, PAL.gold, { matrix: base, variation: 0.15, bakeLight: 0.1 });
      for (let k = 0; k < 7; k++) {
        const t = 0.16 + hash1(i * 19 + k * 5) * 0.76;
        const point = curve.getPoint(t);
        goldLeaves.add(
          leafTriangleGeometry(0.08 + hash1(i * 31 + k) * 0.12, i * 41 + k),
          k % 3 === 0 ? PAL.leafGold : k % 2 === 0 ? PAL.gold : PAL.leafOlive,
          {
            matrix: base.clone().multiply(
              trs(
                point.x,
                point.y,
                point.z,
                hash1(i * 23 + k) * TAU,
                (hash1(i * 13 + k) - 0.5) * 0.5,
                (hash1(i * 17 + k) - 0.5) * 0.5,
              ),
            ),
            variation: 0.14,
            bakeLight: 0.12,
          },
        );
      }
    }

    // Smaller groves.
    const grove: Array<{ base: number; wood: [number, number]; leaves: [number, number] }> = [];
    for (const t of TREE_LIST) {
      if (!this.canPlace(t.x, t.z, 1.2)) continue;
      const y = this.terrain.heightAt(t.x, t.z) - 0.08;
      const w0 = wood.partCount;
      const l0 = leaves.partCount;
      this.addSmallTree(t, y, wood, leaves);
      grove.push({ base: this.treeBases.length, wood: [w0, wood.partCount], leaves: [l0, leaves.partCount] });
      this.treeBases.push({ x: t.x, z: t.z, r: 0.8 * t.scale });
      if (t.kind === 'blossom') {
        this.blossomTrees.push({ x: t.x, y, z: t.z });
      }
    }

    const woodMat = createWoodMaterial();
    const leafMat = createFoliageMaterial(this.wind);
    const goldMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.78,
      metalness: 0.04,
      emissive: new THREE.Color(0xc99836),
      emissiveIntensity: 0.24,
      dithering: true,
    });
    withWind(goldMat, this.wind, 'canopy', 0.13);

    const woodMesh = new THREE.Mesh(wood.build(), woodMat);
    woodMesh.castShadow = true;
    woodMesh.receiveShadow = true;
    this.group.add(woodMesh);

    const leafMesh = new THREE.Mesh(leaves.build(), leafMat);
    leafMesh.castShadow = true;
    leafMesh.receiveShadow = true;
    this.group.add(leafMesh);
    const foliage = leavesFor(leafMesh.geometry, 64, 11);
    if (foliage) this.group.add(foliage);

    for (const g of grove) {
      const parts: BatchPart[] = [];
      for (let p = g.wood[0]; p < g.wood[1]; p++) parts.push({ mesh: woodMesh, part: p });
      for (let p = g.leaves[0]; p < g.leaves[1]; p++) {
        parts.push({ mesh: leafMesh, part: p });
        if (foliage) parts.push({ mesh: foliage, part: p, leaves: true });
      }
      this.groveTrees.push({ base: g.base, parts });
    }

    const goldMesh = new THREE.Mesh(goldLeaves.build(), goldMat);
    goldMesh.castShadow = true;
    goldMesh.receiveShadow = true;
    this.group.add(goldMesh);
    const crown = leavesFor(goldMesh.geometry, 130, 12);
    if (crown) this.group.add(crown);
  }

  private addSmallTree(
    t: TreePlacement,
    y: number,
    wood: MeshBuilder,
    leaves: MeshBuilder,
  ): void {
    const seed = t.seed;
    const base = trs(t.x, y, t.z, hash1(seed) * TAU, 0, 0, t.scale, t.scale, t.scale);
    const height = t.kind === 'golden' ? 5.8 : t.kind === 'blossom' ? 4.7 : 5.1;
    const lean = (hash1(seed + 2) - 0.5) * 0.9;
    const lean2 = (hash1(seed + 5) - 0.5) * 0.7;
    const trunkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(lean * 0.25, height * 0.3, lean2 * 0.25),
      new THREE.Vector3(lean * 0.45, height * 0.62, lean2 * 0.4),
      new THREE.Vector3(lean * 0.8, height * 0.9, lean2 * 0.7),
    ]);
    const barkColor = t.kind === 'blossom' ? 0x6d5243 : t.kind === 'golden' ? PAL.bark : PAL.barkDeep;
    wood.add(taperedLimbGeometry(trunkCurve, height * 0.072, height * 0.024, 8, 6), barkColor, {
      matrix: base,
      variation: 0.15,
      painter: (c, n, center) => {
        c.lerp(new THREE.Color(PAL.moss), smoothstep(0.2, 0.9, n.y) * 0.3);
        c.lerp(new THREE.Color(PAL.barkLight), clamp(n.x * _sun.x + n.z * _sun.z, 0, 1) * 0.22);
        void center;
      },
    });

    const branchCount = t.kind === 'blossom' ? 4 : 3;
    const tips: Array<[number, number, number]> = [];
    for (let i = 0; i < branchCount; i++) {
      const a = (i / branchCount) * TAU + seed;
      const startY = height * (0.5 + hash1(seed + i) * 0.16);
      const reach = height * (0.36 + hash1(seed + i * 7) * 0.18);
      const start = new THREE.Vector3(lean * 0.3, startY, lean2 * 0.3);
      const mid = new THREE.Vector3(Math.cos(a) * reach * 0.55, startY + height * 0.17, Math.sin(a) * reach * 0.55);
      const end = new THREE.Vector3(Math.cos(a) * reach, startY + height * 0.34, Math.sin(a) * reach);
      const curve = new THREE.CatmullRomCurve3([start, mid, end]);
      wood.add(taperedLimbGeometry(curve, height * 0.028, height * 0.007, 6, 5), barkColor, {
        matrix: base,
        variation: 0.15,
        painter: (c, n) => c.lerp(new THREE.Color(PAL.moss), smoothstep(0.3, 0.9, n.y) * 0.32),
      });
      tips.push([end.x, end.y, end.z]);
    }
    tips.push([lean * 0.7, height * 0.97, lean2 * 0.6]);
    tips.push([lean * 0.35, height * 0.82, lean2 * 0.35]);

    const palette =
      t.kind === 'blossom'
        ? [PAL.blossom, PAL.blossomPale, PAL.blossomDeep]
        : t.kind === 'golden'
          ? [PAL.leafOlive, PAL.leafGold, PAL.leafAmber]
          : [PAL.leafGreen, PAL.leafOlive, PAL.leafDeep];
    const goldBias = t.kind === 'golden' ? 0.75 : t.kind === 'blossom' ? 0.15 : 0.25;
    for (let i = 0; i < tips.length; i++) {
      const tip = tips[i];
      const blobs = 4;
      for (let k = 0; k < blobs; k++) {
        const a = hash1(seed + i * 13 + k) * TAU;
        const rr = hash1(seed + i * 17 + k + 4) * height * 0.14;
        const bx = tip[0] + Math.cos(a) * rr;
        const by = tip[1] + height * (0.04 + k * 0.05);
        const bz = tip[2] + Math.sin(a) * rr;
        const rx = height * (0.18 + hash1(seed + i * 19 + k) * 0.09);
        const ry = rx * (0.58 + hash1(seed + i * 23 + k) * 0.2);
        this.addBlob(
          leaves,
          bx,
          by,
          bz,
          rx,
          ry,
          rx * (0.85 + hash1(seed + i + k) * 0.3),
          t.kind,
          palette[k % palette.length],
          base,
          seed + i * 31 + k,
          goldBias,
        );
      }
    }
    this.addBlob(
      leaves,
      lean * 0.4,
      height * 0.9,
      lean2 * 0.4,
      height * 0.32,
      height * 0.2,
      height * 0.3,
      t.kind,
      palette[1],
      base,
      seed + 941,
      goldBias,
    );
  }

  /* ---------------------------------------------------------------- */
  /* Ground cover                                                      */
  /* ---------------------------------------------------------------- */

  private isNearStructure(x: number, z: number): boolean {
    for (const t of this.treeBases) {
      if (Math.hypot(x - t.x, z - t.z) < 0.75 + t.r * 0.55) return true;
    }
    return false;
  }

  /** The shared wind uniforms (#20: the scatter sways with the grass). */
  get windUniforms(): WindUniforms {
    return this.wind;
  }

  /** Settings → Shadows (#19): grass receives the sun's shadow on High and Ultra. */
  setGrassShadows(on: boolean): void {
    for (const entry of this.densityMeshes) if (entry.mesh.material === this.grassMaterial) entry.mesh.receiveShadow = on;
  }

  private buildGrass(): void {
    const geometry = makeGrassGeometry();
    const target = 12500;
    const mesh = new THREE.InstancedMesh(geometry, this.grassMaterial, target);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    const rnd = mulberry32(7781);
    const anchors: Array<{ x: number; z: number; r: number; w: number }> = [
      { x: 0, z: 9, r: 41, w: 0.34 },
      { x: TREE_POS.x, z: TREE_POS.z, r: 26, w: 0.26 },
      { x: -26, z: 12, r: 18, w: 0.05 },
      { x: 34, z: -6, r: 18, w: 0.05 },
      { x: -16, z: -42, r: 18, w: 0.04 },
      { x: 1, z: -67, r: 20, w: 0.035 },
      { x: 31, z: 30, r: 15, w: 0.025 },
      { x: -36, z: -9, r: 15, w: 0.02 },
      { x: 49, z: -13, r: 18, w: 0.015 },
    ];
    const placements: Array<{ x: number; z: number; y: number; s: number; t: number }> = [];
    let tries = 0;
    while (placements.length < target && tries < 120000) {
      tries++;
      let x: number;
      let z: number;
      const roll = rnd();
      if (roll < 0.835) {
        let acc = 0;
        let chosen = anchors[0];
        for (const a of anchors) {
          acc += a.w;
          if (roll < acc) {
            chosen = a;
            break;
          }
        }
        const a = rnd() * TAU;
        const r = Math.sqrt(rnd()) * chosen.r;
        x = chosen.x + Math.cos(a) * r;
        z = chosen.z + Math.sin(a) * r;
      } else {
        x = (rnd() * 2 - 1) * 101;
        z = (rnd() * 2 - 1) * 101;
      }
      const edge = Math.max(Math.abs(x), Math.abs(z)) / 110;
      if (edge > 0.84) continue;
      const pathEdge = this.terrain.pathEdge(x, z);
      const clearing = Math.hypot(x, z - 10) < 13;
      if (!clearing && pathEdge < -0.1 && rnd() > 0.16) continue;
      if (this.terrain.waterMask(x, z, 0.4) > 0.02) continue;
      if (this.isNearStructure(x, z)) continue;
      const h = this.terrain.heightAt(x, z);
      if (h > 13.5) continue;
      const hx = this.terrain.heightAt(x + 0.8, z) - this.terrain.heightAt(x - 0.8, z);
      const hz = this.terrain.heightAt(x, z + 0.8) - this.terrain.heightAt(x, z - 0.8);
      if (Math.hypot(hx, hz) > 1.6) continue;
      const verge = pathEdge < 2.4 && pathEdge > 0;
      const tall = rnd() < (verge ? 0.34 : 0.12);
      placements.push({
        x,
        z,
        y: h,
        s: (0.74 + rnd() * 0.58) * (tall ? 1.22 : 1),
        t: rnd(),
      });
    }
    for (let i = 0; i < placements.length; i++) {
      const p = placements[i];
      _dummy.position.set(p.x, p.y - 0.03, p.z);
      _dummy.rotation.set(0, p.t * TAU, 0);
      _dummy.scale.set(p.s * (0.9 + ((p.t * 13) % 0.3)), p.s, p.s * (0.9 + ((p.t * 7) % 0.3)));
      _dummy.updateMatrix();
      mesh.setMatrixAt(i, _dummy.matrix);
      _color.setRGB(0.92 + p.t * 0.22, 1.0 + p.t * 0.18, 0.76 + p.t * 0.22);
      mesh.setColorAt(i, _color);
    }
    mesh.count = placements.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.group.add(mesh);
    this.trackDensity(mesh, 0.55);
  }

  private buildClover(): void {
    const geometry = makeCloverGeometry();
    const target = 6400;
    const mesh = new THREE.InstancedMesh(geometry, this.grassMaterial, target);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    const rnd = mulberry32(1993);
    let placed = 0;
    let tries = 0;
    while (placed < target && tries < 90000) {
      tries++;
      let x: number;
      let z: number;
      const roll = rnd();
      if (roll < 0.78) {
        let cx = 0;
        let cz = 10;
        let cr = 36;
        if (roll >= 0.42 && roll < 0.66) {
          cx = TREE_POS.x;
          cz = TREE_POS.z;
          cr = 24;
        } else if (roll >= 0.66) {
          const spots = [
            [-26, 12],
            [34, -6],
            [-16, -42],
          ];
          const s = spots[Math.floor(rnd() * spots.length)];
          cx = s[0];
          cz = s[1];
          cr = 16;
        }
        const a = rnd() * TAU;
        const r = Math.sqrt(rnd()) * cr;
        x = cx + Math.cos(a) * r;
        z = cz + Math.sin(a) * r;
      } else {
        x = (rnd() * 2 - 1) * 84;
        z = (rnd() * 2 - 1) * 84;
      }
      if (Math.max(Math.abs(x), Math.abs(z)) > 92) continue;
      const pathEdge = this.terrain.pathEdge(x, z);
      const clearing = Math.hypot(x, z - 10) < 13;
      if (!clearing && pathEdge < 0.05) continue;
      if (this.terrain.waterMask(x, z, 0.2) > 0.02) continue;
      if (this.terrain.heightAt(x, z) > 10) continue;
      const hx = this.terrain.heightAt(x + 0.8, z) - this.terrain.heightAt(x - 0.8, z);
      const hz = this.terrain.heightAt(x, z + 0.8) - this.terrain.heightAt(x, z - 0.8);
      if (Math.hypot(hx, hz) > 1.5) continue;
      const y = this.terrain.heightAt(x, z);
      const s = 0.8 + rnd() * 1.15;
      _dummy.position.set(x, y + 0.005, z);
      _dummy.rotation.set(0, rnd() * TAU, 0);
      _dummy.scale.set(s, 0.8 + rnd() * 0.5, s);
      _dummy.updateMatrix();
      mesh.setMatrixAt(placed, _dummy.matrix);
      const t = rnd();
      _color.setRGB(0.76 + t * 0.25, 0.92 + t * 0.2, 0.68 + t * 0.2);
      mesh.setColorAt(placed, _color);
      placed++;
    }
    mesh.count = placed;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.group.add(mesh);
    this.trackDensity(mesh, 0.5);
  }

  private buildFlowers(): void {
    const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.85,
      metalness: 0,
      side: THREE.DoubleSide,
      dithering: true,
    });
    withWind(material, this.wind, 'grass', 0.045);
    const geometries = [flowerGeometry(0), flowerGeometry(1), flowerGeometry(2)];
    const counts = [1120, 900, 720];
    const rnd = mulberry32(9907);
    for (let type = 0; type < 3; type++) {
      const mesh = new THREE.InstancedMesh(geometries[type], material, counts[type]);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.frustumCulled = false;
      const patches = FLOWER_PATCHES.filter((p) => p.type === type);
      let placed = 0;
      let tries = 0;
      while (placed < counts[type] && tries < counts[type] * 14) {
        tries++;
        const patch = patches[Math.floor(rnd() * patches.length)];
        if (!patch) break;
        const a = rnd() * TAU;
        const r = Math.sqrt(rnd()) * patch.r;
        const x = patch.x + Math.cos(a) * r;
        const z = patch.z + Math.sin(a) * r;
        const clearing = Math.hypot(x, z - 10) < 13;
        if (!clearing && this.terrain.pathEdge(x, z) < 0.1) continue;
        if (this.terrain.waterMask(x, z, 0.55) > 0.02) continue;
        if (this.isNearStructure(x, z)) continue;
        if (this.terrain.heightAt(x, z) > 11) continue;
        const hx = this.terrain.heightAt(x + 0.8, z) - this.terrain.heightAt(x - 0.8, z);
        const hz = this.terrain.heightAt(x, z + 0.8) - this.terrain.heightAt(x, z - 0.8);
        if (Math.hypot(hx, hz) > 1.4) continue;
        const y = this.terrain.heightAt(x, z);
        const s = 0.92 + rnd() * 0.95;
        _dummy.position.set(x, y, z);
        _dummy.rotation.set(0, rnd() * TAU, 0);
        _dummy.scale.set(s, s * (0.85 + rnd() * 0.3), s);
        _dummy.updateMatrix();
        mesh.setMatrixAt(placed, _dummy.matrix);
        const tint = rnd();
        _color.setRGB(0.88 + tint * 0.18, 0.86 + tint * 0.15, 0.84 + tint * 0.13);
        mesh.setColorAt(placed, _color);
        this.flowerPoints.push({ x, y, z });
        placed++;
      }
      mesh.count = placed;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      this.group.add(mesh);
      this.trackDensity(mesh, 0.55);
    }
  }

  private buildReeds(): void {
    const geometry = makeReedGeometry();
    const material = createReedMaterial(this.wind);
    const target = 400;
    const mesh = new THREE.InstancedMesh(geometry, material, target);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    const rnd = mulberry32(4471);
    const spots: Array<{ x: number; z: number }> = [];
    const main = { x: 49, z: -13, level: 0.72 };
    for (let i = 0; i < 260; i++) {
      const a = rnd() * TAU;
      const rr = main.level ? 9.8 * (0.98 + rnd() * 0.13) : 9.8;
      spots.push({ x: main.x + Math.cos(a) * rr * 0.86, z: main.z + Math.sin(a) * rr / 0.86 });
    }
    for (let i = 2; i < 10; i++) {
      const n = STREAM_NODES[i];
      const sideSign = rnd() > 0.5 ? 1 : -1;
      const d = 2.1 + rnd() * 1.2;
      spots.push({ x: n.x + sideSign * d * 0.45, z: n.z + sideSign * d * 0.35 });
    }
    // Explicit marsh fringe.
    for (let i = 0; i < 110; i++) {
      const a = rnd() * TAU;
      const r = 5.2 * (0.92 + rnd() * 0.3);
      spots.push({ x: 12.4 + Math.cos(a) * r * 0.74, z: 57 + Math.sin(a) * r / 0.74 });
    }
    let placed = 0;
    for (const spot of spots) {
      if (placed >= target) break;
      const x = spot.x;
      const z = spot.z;
      if (this.terrain.waterMask(x, z, 0.8) < 0.16) continue;
      if (this.terrain.waterMask(x, z, 0.8) > 0.93) continue;
      if (this.terrain.pathEdge(x, z) < 0.4) continue;
      const y = this.terrain.heightAt(x, z);
      const s = 0.65 + rnd() * 0.9;
      _dummy.position.set(x, y - 0.02, z);
      _dummy.rotation.set(0, rnd() * TAU, 0);
      _dummy.scale.set(s, s, s);
      _dummy.updateMatrix();
      mesh.setMatrixAt(placed, _dummy.matrix);
      _color.setRGB(0.85 + rnd() * 0.2, 0.92 + rnd() * 0.15, 0.78 + rnd() * 0.16);
      mesh.setColorAt(placed, _color);
      placed++;
    }
    mesh.count = placed;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.group.add(mesh);
    this.trackDensity(mesh, 0.55);
  }

  private trackDensity(mesh: THREE.InstancedMesh, floor: number): void {
    this.densityMeshes.push({
      mesh,
      full: mesh.count,
      floor: Math.max(1, Math.round(mesh.count * floor)),
      base: (mesh.instanceMatrix.array as Float32Array).slice(),
    });
  }

  /** Clear ground cover from a crater or ruin footprint. Restorable on reset. */
  scorchGround(x: number, z: number, radius: number): void {
    const r2 = radius * radius;
    for (const entry of this.densityMeshes) {
      const arr = entry.mesh.instanceMatrix.array as Float32Array;
      let changed = false;
      for (let i = 0; i < entry.full; i++) {
        const o = i * 16;
        const dx = arr[o + 12] - x;
        const dz = arr[o + 14] - z;
        if (dx * dx + dz * dz > r2) continue;
        for (let k = 0; k < 16; k++) arr[o + k] = 0;
        changed = true;
      }
      if (changed) entry.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /** Clear ground cover along a whole path (a Cleave trench), one pass per mesh (#22). */
  scorchPath(points: ReadonlyArray<{ x: number; z: number }>, radius: number): void {
    if (points.length === 0) return;
    let minX = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxZ = -Infinity;
    for (const p of points) {
      minX = Math.min(minX, p.x);
      minZ = Math.min(minZ, p.z);
      maxX = Math.max(maxX, p.x);
      maxZ = Math.max(maxZ, p.z);
    }
    minX -= radius;
    minZ -= radius;
    maxX += radius;
    maxZ += radius;
    const r2 = radius * radius;
    // Segment bounds, padded by the radius: most segments reject in 4 compares.
    const segs = Math.max(1, points.length - 1);
    const box = new Float32Array(segs * 4);
    for (let k = 0; k < segs; k++) {
      const a = points[k];
      const b = points[k + 1] ?? a;
      box[k * 4] = Math.min(a.x, b.x) - radius;
      box[k * 4 + 1] = Math.min(a.z, b.z) - radius;
      box[k * 4 + 2] = Math.max(a.x, b.x) + radius;
      box[k * 4 + 3] = Math.max(a.z, b.z) + radius;
    }
    for (const entry of this.densityMeshes) {
      const arr = entry.mesh.instanceMatrix.array as Float32Array;
      let changed = false;
      for (let i = 0; i < entry.full; i++) {
        const o = i * 16;
        const x = arr[o + 12];
        const z = arr[o + 14];
        if (x < minX || x > maxX || z < minZ || z > maxZ) continue;
        let hit = false;
        for (let k = 0; k < segs && !hit; k++) {
          if (x < box[k * 4] || z < box[k * 4 + 1] || x > box[k * 4 + 2] || z > box[k * 4 + 3]) continue;
          const a = points[k];
          const b = points[k + 1] ?? a;
          const dx = b.x - a.x;
          const dz = b.z - a.z;
          const l2 = dx * dx + dz * dz;
          let t = l2 > 1e-8 ? ((x - a.x) * dx + (z - a.z) * dz) / l2 : 0;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          const ex = a.x + dx * t - x;
          const ez = a.z + dz * t - z;
          hit = ex * ex + ez * ez <= r2;
        }
        if (!hit) continue;
        for (let k = 0; k < 16; k++) arr[o + k] = 0;
        changed = true;
      }
      if (changed) entry.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  restoreGround(): void {
    for (const entry of this.densityMeshes) {
      (entry.mesh.instanceMatrix.array as Float32Array).set(entry.base);
      entry.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  setQuality(scale: number): void {
    const density = clamp(scale, 0.6, 1);
    for (const entry of this.densityMeshes) {
      entry.mesh.count = Math.max(entry.floor, Math.round(entry.full * density));
    }
  }

  private buildShrubsAndStones(): void {
    const b = new MeshBuilder();
    const rnd = mulberry32(6329);
    // Pebbles and small meadow boulders break up the turf.
    for (let i = 0; i < 70; i++) {
      let x: number;
      let z: number;
      if (i < 40) {
        x = (rnd() * 2 - 1) * 95;
        z = (rnd() * 2 - 1) * 95;
      } else {
        x = -44 + rnd() * 80;
        z = -50 + rnd() * 95;
      }
      if (this.terrain.waterMask(x, z, 0.6) > 0.02) continue;
      if (this.terrain.pathEdge(x, z) < -0.5) continue;
      const s = i < 14 ? 0.38 + rnd() * 0.62 : 0.08 + rnd() * 0.34;
      let tooClose = false;
      for (const shrine of [SHRINE_POS.verdant, SHRINE_POS.tide, SHRINE_POS.sun]) {
        if (Math.hypot(x - shrine.x, z - shrine.z) < (i < 20 ? 14 : 5)) tooClose = true;
      }
      if (Math.hypot(x, z - 9) < (i < 20 ? 8 : 2)) tooClose = true;
      if (i < 20 && this.terrain.pathEdge(x, z) < 3.5) tooClose = true;
      if (tooClose) continue;
      const y = this.terrain.heightAt(x, z);
      b.add(rockGeometry(700 + i, i < 20 ? 1 : 0, 0.42), i % 4 === 0 ? PAL.stoneWarm : PAL.stone, {
        matrix: trs(x, y + s * 0.24, z, rnd() * TAU, rnd() * 0.4, rnd() * 0.3, s * (1.2 + rnd() * 0.4), s * 0.6, s),
        variation: 0.13,
        painter: (c, n, center) => {
          if (n.y > 0.25) c.lerp(new THREE.Color(PAL.moss), smoothstep(0.35, 0.85, noise2(center.x, center.z)) * 0.3);
          c.lerp(new THREE.Color(PAL.cliffLight), Math.max(0, n.x) * 0.12);
        },
      });
    }
    // Tiny pebbles along the trails.
    for (let i = 0; i < 120; i++) {
      let x = (rnd() * 2 - 1) * 80;
      let z = (rnd() * 2 - 1) * 80;
      let tries = 0;
      while (this.terrain.pathEdge(x, z) > 1.8 || this.terrain.pathEdge(x, z) < -1.4) {
        x = (rnd() * 2 - 1) * 80;
        z = (rnd() * 2 - 1) * 80;
        if (++tries > 20) break;
      }
      if (this.terrain.waterMask(x, z, 0.3) > 0.02) continue;
      const s = 0.035 + rnd() * 0.1;
      b.add(rockGeometry(900 + i, 0, 0.5), PAL.sandPale, {
        matrix: trs(x, this.terrain.heightAt(x, z) + s * 0.2, z, rnd() * TAU, 0, 0, s * 1.3, s, s),
        variation: 0.12,
      });
    }
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.94,
      metalness: 0,
      dithering: true,
    });
    const mesh = new THREE.Mesh(b.build(), mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  private buildMushrooms(): void {
    const normalGeo = makeMushroomGeometry(false);
    const glowGeo = makeMushroomGeometry(true);
    const normalMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.88,
      metalness: 0,
      dithering: true,
    });
    const glowMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.5,
      metalness: 0.05,
      emissive: new THREE.Color(PAL.aether),
      emissiveIntensity: 0.42,
      dithering: true,
    });
    const normal = new THREE.InstancedMesh(normalGeo, normalMat, 220);
    normal.frustumCulled = false;
    normal.castShadow = false;
    normal.receiveShadow = false;
    const glow = new THREE.InstancedMesh(glowGeo, glowMat, 64);
    glow.frustumCulled = false;
    glow.castShadow = false;
    const rnd = mulberry32(1187);
    const clusters = [
      { x: TREE_POS.x, z: TREE_POS.z, r: 13 },
      { x: -36, z: -9, r: 8 },
      { x: 23, z: 20, r: 7 },
      { x: 14, z: 43, r: 6 },
      { x: -16, z: -42, r: 8 },
      { x: 31, z: 30, r: 6 },
      { x: -26, z: 12, r: 7 },
    ];
    let ni = 0;
    let gi = 0;
    for (let i = 0; i < 310; i++) {
      const c = clusters[Math.floor(rnd() * clusters.length)];
      const a = rnd() * TAU;
      const r = Math.sqrt(rnd()) * c.r;
      const x = c.x + Math.cos(a) * r;
      const z = c.z + Math.sin(a) * r;
      if (this.terrain.pathEdge(x, z) < 0.3) continue;
      if (this.terrain.waterMask(x, z, 0.5) > 0.02 && rnd() > 0.2) continue;
      if (this.terrain.heightAt(x, z) > 11) continue;
      const isGlow = gi < 64 && (i % 7 === 0 || (c.x === TREE_POS.x && rnd() > 0.55));
      if (isGlow) {
        const y = this.terrain.heightAt(x, z);
        const s = 0.7 + rnd() * 1.5;
        _dummy.position.set(x, y, z);
        _dummy.rotation.set(0, rnd() * TAU, 0);
        _dummy.scale.set(s, s, s);
        _dummy.updateMatrix();
        glow.setMatrixAt(gi++, _dummy.matrix);
      } else if (ni < 220) {
        const y = this.terrain.heightAt(x, z);
        const s = 0.7 + rnd() * 1.3;
        _dummy.position.set(x, y, z);
        _dummy.rotation.set(0, rnd() * TAU, 0);
        _dummy.scale.set(s, s, s);
        _dummy.updateMatrix();
        normal.setMatrixAt(ni++, _dummy.matrix);
      }
    }
    normal.count = ni;
    glow.count = gi;
    normal.instanceMatrix.needsUpdate = true;
    glow.instanceMatrix.needsUpdate = true;
    this.group.add(normal);
    this.group.add(glow);
  }

  private buildLitter(): void {
    const b = new MeshBuilder();
    const rnd = mulberry32(377);
    const colors = [PAL.leafGold, PAL.leafAmber, PAL.blossomPale, PAL.blossomDeep, 0xb1834e];
    const treeSpots: Array<{ x: number; z: number; r: number }> = [
      { x: TREE_POS.x, z: TREE_POS.z, r: 16 },
      ...this.blossomTrees.map((t) => ({ x: t.x, z: t.z, r: 4.2 })),
      ...TREE_LIST.filter((t) => t.kind === 'golden').map((t) => ({ x: t.x, z: t.z, r: 4 })),
    ];
    for (let i = 0; i < 640; i++) {
      const spot = treeSpots[Math.floor(rnd() * treeSpots.length)];
      const a = rnd() * TAU;
      const r = Math.sqrt(rnd()) * spot.r;
      const x = spot.x + Math.cos(a) * r;
      const z = spot.z + Math.sin(a) * r;
      if (this.terrain.waterMask(x, z, 0.2) > 0.02) continue;
      const y = this.terrain.heightAt(x, z) + 0.018;
      const geo = leafTriangleGeometry(0.11 + rnd() * 0.16, i);
      b.add(geo, colors[Math.floor(rnd() * colors.length)], {
        matrix: trs(x, y, z, rnd() * TAU),
        variation: 0.14,
      });
    }
    // Sun-bleached petals around the shrine offerings.
    for (let i = 0; i < 60; i++) {
      const s = [SHRINE_POS.verdant, SHRINE_POS.tide, SHRINE_POS.sun][i % 3];
      const a = rnd() * TAU;
      const r = Math.sqrt(rnd()) * 4.5;
      const x = s.x + Math.cos(a) * r;
      const z = s.z + Math.sin(a) * r;
      const y = this.terrain.heightAt(x, z) + 0.02;
      b.add(leafTriangleGeometry(0.08 + rnd() * 0.12, i + 90), i % 2 ? PAL.ivory : PAL.blossom, {
        matrix: trs(x, y, z, rnd() * TAU),
        variation: 0.1,
      });
    }
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.95,
      metalness: 0,
      side: THREE.DoubleSide,
      dithering: true,
    });
    const mesh = new THREE.Mesh(b.build(), mat);
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  /* ---------------------------------------------------------------- */
  /* Particles                                                         */
  /* ---------------------------------------------------------------- */

  private makeOrbPoints(
    count: number,
    positions: Float32Array,
    phases: Float32Array,
    sizes: Float32Array,
    speeds: Float32Array,
    drifts: Float32Array,
    colors: Float32Array,
    texture: THREE.Texture,
    opacity: number,
    blending: THREE.Blending,
  ): THREE.Points {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    geo.setAttribute('aDrift', new THREE.BufferAttribute(drifts, 1));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeBoundingSphere();
    const uniforms: Record<string, THREE.IUniform> = {
      uTime: { value: 0 },
      uPixelScale: { value: this.pixelScale },
      uMap: { value: texture },
      uOpacity: { value: opacity },
    };
    this.particleUniforms.push(uniforms);
    const mat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform float uPixelScale;
        uniform float uOpacity;
        attribute float aPhase;
        attribute float aSize;
        attribute float aSpeed;
        attribute float aDrift;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          float t = uTime * aSpeed + aPhase * 6.2831;
          vec3 p = position;
          p.x += sin(t + position.z * 0.08) * aDrift;
          p.y += sin(t * 0.71 + position.x * 0.13) * aDrift * 0.5;
          p.z += cos(t * 0.83 + position.x * 0.11) * aDrift;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float pulse = 0.55 + 0.45 * sin(uTime * 1.6 + aPhase * 6.2831 + position.x * 0.4);
          vAlpha = uOpacity * pulse;
          vColor = color;
          gl_PointSize = clamp(aSize * uPixelScale / max(1.0, -mv.z), 1.0, 26.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vec4 tex = texture2D(uMap, gl_PointCoord);
          gl_FragColor = vec4(vColor, tex.a * vAlpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      vertexColors: true,
      blending,
      toneMapped: true,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    points.renderOrder = 6;
    return points;
  }

  private buildParticles(): void {
    const rnd = mulberry32(77831);

    /* Falling petals */
    const anchors: PetalAnchor[] = [];
    const gy = this.terrain.heightAt(TREE_POS.x, TREE_POS.z);
    anchors.push({ x: TREE_POS.x, y: gy + 0.6, z: TREE_POS.z, radius: 14, fall: 20, count: 210, warm: 1 });
    for (const t of this.blossomTrees) {
      anchors.push({ x: t.x, y: t.y + 1, z: t.z, radius: 4.2, fall: 6.5, count: 40, warm: 0.2 });
    }
    const petalCount = 450;
    const positions = new Float32Array(petalCount * 3);
    const phases = new Float32Array(petalCount);
    const speeds = new Float32Array(petalCount);
    const falls = new Float32Array(petalCount);
    const drifts = new Float32Array(petalCount);
    const sizes = new Float32Array(petalCount);
    const colors = new Float32Array(petalCount * 3);
    let pi = 0;
    while (pi < petalCount) {
      const a = anchors[Math.floor(rnd() * anchors.length)];
      const ang = rnd() * TAU;
      const r = Math.sqrt(rnd()) * a.radius;
      const x = a.x + Math.cos(ang) * r;
      const z = a.z + Math.sin(ang) * r;
      const canopy = a.x === TREE_POS.x ? 12 + rnd() * 10 : 3.5 + rnd() * 2.5;
      positions[pi * 3] = x;
      positions[pi * 3 + 1] = a.y + canopy;
      positions[pi * 3 + 2] = z;
      phases[pi] = rnd();
      speeds[pi] = 0.018 + rnd() * 0.022;
      falls[pi] = canopy + 1.5;
      drifts[pi] = 0.35 + rnd() * 0.8;
      sizes[pi] = 0.045 + rnd() * 0.06;
      if (a.warm > 0.7) {
        _color.setHex(PAL.gold).lerp(new THREE.Color(PAL.leafGold), rnd() * 0.6);
      } else {
        _color.setHex(PAL.blossom).lerp(new THREE.Color(PAL.blossomPale), rnd() * 0.7);
      }
      colors[pi * 3] = _color.r;
      colors[pi * 3 + 1] = _color.g;
      colors[pi * 3 + 2] = _color.b;
      pi++;
    }
    const petalGeo = new THREE.BufferGeometry();
    petalGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    petalGeo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    petalGeo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    petalGeo.setAttribute('aFall', new THREE.BufferAttribute(falls, 1));
    petalGeo.setAttribute('aDrift', new THREE.BufferAttribute(drifts, 1));
    petalGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    petalGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    petalGeo.computeBoundingSphere();
    const petalUniforms: Record<string, THREE.IUniform> = {
      uTime: { value: 0 },
      uPixelScale: { value: this.pixelScale },
      uMap: { value: petalTexture(64) },
      uOpacity: { value: 0.92 },
    };
    this.particleUniforms.push(petalUniforms);
    const petalMat = new THREE.ShaderMaterial({
      uniforms: petalUniforms,
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform float uPixelScale;
        attribute float aPhase;
        attribute float aSpeed;
        attribute float aFall;
        attribute float aDrift;
        attribute float aSize;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          float fall = fract(aPhase + uTime * aSpeed);
          vec3 p = position;
          p.y -= fall * aFall;
          p.x += sin(uTime * 0.55 + aPhase * 6.2831 + fall * 4.0) * aDrift * fall;
          p.z += cos(uTime * 0.47 + aPhase * 3.7 + fall * 3.0) * aDrift * fall * 0.8;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          vAlpha = smoothstep(0.0, 0.07, fall) * (1.0 - smoothstep(0.82, 1.0, fall));
          vColor = color;
          gl_PointSize = clamp(aSize * uPixelScale / max(1.0, -mv.z), 1.0, 34.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vec4 tex = texture2D(uMap, gl_PointCoord);
          gl_FragColor = vec4(vColor, tex.a * vAlpha * 0.95);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      vertexColors: true,
      blending: THREE.NormalBlending,
      toneMapped: true,
    });
    const petals = new THREE.Points(petalGeo, petalMat);
    petals.frustumCulled = false;
    petals.renderOrder = 6;
    this.group.add(petals);

    /* Seed motes over the meadow */
    const moteCount = 460;
    const mPos = new Float32Array(moteCount * 3);
    const mPh = new Float32Array(moteCount);
    const mSize = new Float32Array(moteCount);
    const mSpeed = new Float32Array(moteCount);
    const mDrift = new Float32Array(moteCount);
    const mCol = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      const a = rnd() * TAU;
      const r = Math.sqrt(rnd()) * 88;
      const x = Math.cos(a) * r;
      const z = 6 + Math.sin(a) * r;
      mPos[i * 3] = x;
      mPos[i * 3 + 1] = this.terrain.heightAt(x, z) + 0.25 + rnd() * 4.5;
      mPos[i * 3 + 2] = z;
      mPh[i] = rnd();
      mSize[i] = 0.016 + rnd() * 0.038;
      mSpeed[i] = 0.1 + rnd() * 0.35;
      mDrift[i] = 0.25 + rnd() * 0.7;
      _color.setHex(i % 5 === 0 ? PAL.aether : PAL.goldBright).lerp(new THREE.Color(PAL.ivory), rnd() * 0.3);
      mCol[i * 3] = _color.r;
      mCol[i * 3 + 1] = _color.g;
      mCol[i * 3 + 2] = _color.b;
    }
    this.group.add(
      this.makeOrbPoints(moteCount, mPos, mPh, mSize, mSpeed, mDrift, mCol, glowTexture(128, 0.32), 0.36, THREE.AdditiveBlending),
    );

    /* Fireflies near water and the great tree */
    const fireCount = 150;
    const fPos = new Float32Array(fireCount * 3);
    const fPh = new Float32Array(fireCount);
    const fSize = new Float32Array(fireCount);
    const fSpeed = new Float32Array(fireCount);
    const fDrift = new Float32Array(fireCount);
    const fCol = new Float32Array(fireCount * 3);
    for (let i = 0; i < fireCount; i++) {
      let x: number;
      let z: number;
      if (i < 80) {
        const a = rnd() * TAU;
        const rr = 8.2 + rnd() * 4.0;
        x = 49 + Math.cos(a) * rr * 0.86;
        z = -13 + Math.sin(a) * rr / 0.86;
      } else if (i < 125) {
        const a = rnd() * TAU;
        const rr = 3 + rnd() * 12;
        x = TREE_POS.x + Math.cos(a) * rr;
        z = TREE_POS.z + Math.sin(a) * rr;
      } else {
        const n = STREAM_NODES[Math.floor(rnd() * 8)];
        x = n.x + (rnd() - 0.5) * 4;
        z = n.z + (rnd() - 0.5) * 4;
      }
      fPos[i * 3] = x;
      fPos[i * 3 + 1] = this.terrain.heightAt(x, z) + 0.35 + rnd() * 1.8;
      fPos[i * 3 + 2] = z;
      fPh[i] = rnd();
      fSize[i] = 0.035 + rnd() * 0.06;
      fSpeed[i] = 0.4 + rnd() * 0.8;
      fDrift[i] = 0.35 + rnd() * 0.8;
      _color.setHex(i % 3 === 0 ? PAL.gold : PAL.aether).lerp(new THREE.Color(PAL.ivory), rnd() * 0.25);
      fCol[i * 3] = _color.r;
      fCol[i * 3 + 1] = _color.g;
      fCol[i * 3 + 2] = _color.b;
    }
    this.group.add(
      this.makeOrbPoints(fireCount, fPos, fPh, fSize, fSpeed, fDrift, fCol, glowTexture(128, 0.18), 0.68, THREE.AdditiveBlending),
    );

    /* Luminous leaf-motes in the great canopy */
    const glowCount = 150;
    const gPos = new Float32Array(glowCount * 3);
    const gPh = new Float32Array(glowCount);
    const gSize = new Float32Array(glowCount);
    const gSpeed = new Float32Array(glowCount);
    const gDrift = new Float32Array(glowCount);
    const gCol = new Float32Array(glowCount * 3);
    for (let i = 0; i < glowCount; i++) {
      const a = rnd() * TAU;
      const r = Math.sqrt(rnd()) * 12;
      gPos[i * 3] = TREE_POS.x + Math.cos(a) * r;
      gPos[i * 3 + 1] = this.terrain.heightAt(TREE_POS.x, TREE_POS.z) + 10 + rnd() * 14;
      gPos[i * 3 + 2] = TREE_POS.z + Math.sin(a) * r * 0.8;
      gPh[i] = rnd();
      gSize[i] = 0.07 + rnd() * 0.16;
      gSpeed[i] = 0.12 + rnd() * 0.3;
      gDrift[i] = 0.2 + rnd() * 0.6;
      _color.setHex(i % 4 === 0 ? PAL.leafGold : PAL.gold).lerp(new THREE.Color(PAL.ivory), rnd() * 0.35);
      gCol[i * 3] = _color.r;
      gCol[i * 3 + 1] = _color.g;
      gCol[i * 3 + 2] = _color.b;
    }
    this.group.add(
      this.makeOrbPoints(glowCount, gPos, gPh, gSize, gSpeed, gDrift, gCol, sparkleTexture(128), 0.6, THREE.AdditiveBlending),
    );

    /* Butterflies above the flower patches */
    if (this.flowerPoints.length > 0) {
      const count = 30;
      const bPos = new Float32Array(count * 3);
      const bPh = new Float32Array(count);
      const bSize = new Float32Array(count);
      const bRadius = new Float32Array(count);
      const bCol = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        const p = this.flowerPoints[Math.floor(rnd() * this.flowerPoints.length)];
        bPos[i * 3] = p.x;
        bPos[i * 3 + 1] = p.y + 0.35 + rnd() * 0.6;
        bPos[i * 3 + 2] = p.z;
        bPh[i] = rnd();
        bSize[i] = 0.12 + rnd() * 0.1;
        bRadius[i] = 0.7 + rnd() * 1.4;
        _color.setHex(i % 3 === 0 ? PAL.goldBright : PAL.ivory).lerp(new THREE.Color(PAL.blossom), rnd() * 0.4);
        bCol[i * 3] = _color.r;
        bCol[i * 3 + 1] = _color.g;
        bCol[i * 3 + 2] = _color.b;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(bPos, 3));
      geo.setAttribute('aPhase', new THREE.BufferAttribute(bPh, 1));
      geo.setAttribute('aSize', new THREE.BufferAttribute(bSize, 1));
      geo.setAttribute('aRadius', new THREE.BufferAttribute(bRadius, 1));
      geo.setAttribute('color', new THREE.BufferAttribute(bCol, 3));
      geo.computeBoundingSphere();
      const uniforms: Record<string, THREE.IUniform> = {
        uTime: { value: 0 },
        uPixelScale: { value: this.pixelScale },
        uMap: { value: butterflyTexture(64) },
      };
      this.particleUniforms.push(uniforms);
      const material = new THREE.ShaderMaterial({
        uniforms,
        vertexShader: /* glsl */ `
          uniform float uTime;
          uniform float uPixelScale;
          attribute float aPhase;
          attribute float aSize;
          attribute float aRadius;
          varying vec3 vColor;
          varying float vAlpha;
          void main() {
            float t = uTime * 0.7 + aPhase * 6.2831;
            vec3 p = position;
            p.x += sin(t) * aRadius;
            p.z += cos(t * 0.78) * aRadius * 0.8;
            p.y += sin(t * 2.2) * 0.22;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * mv;
            vAlpha = 0.55 + 0.35 * sin(t * 3.0 + 1.4);
            vColor = color;
            gl_PointSize = clamp(aSize * uPixelScale / max(1.0, -mv.z), 1.0, 26.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform sampler2D uMap;
          varying vec3 vColor;
          varying float vAlpha;
          void main() {
            vec4 tex = texture2D(uMap, gl_PointCoord);
            gl_FragColor = vec4(vColor, tex.a * vAlpha);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }
        `,
        transparent: true,
        depthWrite: false,
        vertexColors: true,
        blending: THREE.NormalBlending,
        toneMapped: true,
      });
      const points = new THREE.Points(geo, material);
      points.frustumCulled = false;
      points.renderOrder = 6;
      this.group.add(points);
    }
  }

  update(elapsed: number): void {
    this.wind.uTime.value = elapsed;
    foliageUniforms.uLeafTime.value = elapsed;
    this.wind.uWindStrength.value =
      0.86 + Math.sin(elapsed * 0.21) * 0.14 + Math.sin(elapsed * 0.073 + 1.7) * 0.08;
    for (const u of this.particleUniforms) {
      u.uTime.value = elapsed;
    }
  }
}
