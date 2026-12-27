import * as THREE from 'three';
import { PAL } from './palette';
import { CROWN_POS, type Terrain } from './Terrain';
import {
  MeshBuilder,
  archBlockGeometry,
  drumGeometry,
  rockGeometry,
  spiralPoints,
  taperedLimbGeometry,
  trs,
  tubeFromPoints,
} from './geometry';
import { createGoldMaterial, createStoneMaterial } from './materials';
import { seatFoot } from './softShade';
import { ClothBatch } from './cloth';
import { clamp, damp, hash1, hash3, mulberry32, smoothstep, TAU } from './noise';
import { beamTexture, glowTexture, sparkleTexture } from './textures';

interface ShardData {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
  sx: number;
  sy: number;
  sz: number;
  phase: number;
  bob: number;
  spin: number;
  tilt: number;
}

const _dummy = new THREE.Object3D();
const _p = new THREE.Vector3();
const _color = new THREE.Color();
const _moss = new THREE.Color(PAL.moss);
const _cliffLight = new THREE.Color(PAL.cliffLight);

export class Arch {
  readonly group = new THREE.Group();
  private readonly terrain: Terrain;
  private readonly baseX = CROWN_POS.x;
  private readonly baseZ = CROWN_POS.z;
  private readonly baseY: number;
  private readonly base: THREE.Matrix4;
  /** Solid parts become static collision hulls (#5). */
  private readonly stone = new MeshBuilder({ solids: 0.3 });
  private readonly gold = new MeshBuilder();
  private readonly goldMaterial: THREE.MeshStandardMaterial;
  private readonly cloth = new ClothBatch();
  private readonly shards: InstancedMeshInfo;
  private readonly goldShards: InstancedMeshInfo;
  private readonly emberUniforms: Record<string, THREE.IUniform>;
  private readonly beamUniforms: Record<string, THREE.IUniform>;
  private readonly halo: THREE.Sprite;
  private readonly glowSpriteMaterial: THREE.SpriteMaterial;
  private readonly crownLight: THREE.PointLight;
  get light(): THREE.PointLight {
    return this.crownLight;
  }
  private readonly crownBeamSprite: THREE.Sprite;
  private readonly crownBeamMaterial: THREE.SpriteMaterial;
  private crownGlow = 0;
  private crownTarget = 0;
  private readonly shardPieces: ShardData[] = [];
  private readonly goldShardPieces: ShardData[] = [];

  constructor(terrain: Terrain) {
    this.terrain = terrain;
    this.group.name = 'CrownlessArch';
    this.baseY = terrain.heightAt(this.baseX, this.baseZ);
    this.base = trs(this.baseX, this.baseY, this.baseZ, 0.09, 0, 0);
    this.goldMaterial = createGoldMaterial(0.32);

    this.buildDais();
    this.buildArch();
    this.buildRunes();
    this.buildBanners();
    this.shards = this.buildShards(false);
    this.goldShards = this.buildShards(true);

    const stoneMesh = new THREE.Mesh(this.stone.build(), createStoneMaterial());
    seatFoot(stoneMesh.geometry, null, (x, z) => this.terrain.heightAt(x, z));
    stoneMesh.castShadow = true;
    stoneMesh.receiveShadow = true;
    this.group.add(stoneMesh);

    const goldMesh = new THREE.Mesh(this.gold.build(), this.goldMaterial);
    goldMesh.castShadow = false;
    goldMesh.receiveShadow = true;
    this.group.add(goldMesh);

    this.group.add(this.cloth.build());
    this.group.add(this.shards.mesh);
    this.group.add(this.goldShards.mesh);

    const beam = this.buildBeam();
    this.beamUniforms = beam.material.uniforms;
    this.group.add(beam.mesh);

    const embers = this.buildEmbers();
    this.emberUniforms = embers.material.uniforms;
    this.group.add(embers.mesh);

    this.glowSpriteMaterial = new THREE.SpriteMaterial({
      map: glowTexture(128, 0.15),
      color: PAL.goldBright,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      fog: false,
    });
    this.halo = new THREE.Sprite(this.glowSpriteMaterial);
    this.halo.position.set(this.baseX, this.baseY + 23, this.baseZ);
    this.halo.scale.set(24, 24, 1);
    this.group.add(this.halo);

    this.crownLight = new THREE.PointLight(0xffc47c, 5, 36, 2);
    this.crownLight.position.set(this.baseX, this.baseY + 6.5, this.baseZ + 9);
    this.crownLight.castShadow = false;
    this.group.add(this.crownLight);

    this.crownBeamMaterial = new THREE.SpriteMaterial({
      map: beamTexture(128, 512),
      color: PAL.goldBright,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      fog: false,
    });
    this.crownBeamSprite = new THREE.Sprite(this.crownBeamMaterial);
    this.crownBeamSprite.position.set(this.baseX, this.baseY + 48, this.baseZ);
    this.crownBeamSprite.scale.set(9, 96, 1);
    this.crownBeamSprite.renderOrder = 6;
    this.group.add(this.crownBeamSprite);

    this.updateShards(this.shards, 0, false);
    this.updateShards(this.goldShards, 0, true);
  }

  private local(lx: number, ly: number, lz: number, ry = 0, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1): THREE.Matrix4 {
    return this.base.clone().multiply(trs(lx, ly, lz, ry, rx, rz, sx, sy, sz));
  }

  private paintStone = (
    c: THREE.Color,
    n: THREE.Vector3,
    center: THREE.Vector3,
    rnd: number,
  ): void => {
    const localY = center.y - this.baseY;
    const up = Math.max(0, n.y);
    const moss = smoothstep(0.25, 0.92, up * 0.65 + hash3(center.x, center.y, center.z, 17) * 0.42);
    if (localY < 4.5) c.lerp(_moss, moss * (1 - localY / 5) * 0.4);
    c.lerp(_cliffLight, Math.max(0, n.x * -0.6) * 0.1);
    c.multiplyScalar(0.94 + up * 0.08 + (rnd - 0.5) * 0.07);
  };

  private addStone(geo: THREE.BufferGeometry, color: number, localMatrix: THREE.Matrix4, variation = 0.11): void {
    this.stone.add(geo, color, {
      matrix: this.base.clone().multiply(localMatrix),
      variation,
      bakeLight: 0.04,
      painter: this.paintStone,
    });
  }

  private addGold(geo: THREE.BufferGeometry, color: number, localMatrix: THREE.Matrix4, variation = 0.08): void {
    this.gold.add(geo, color, {
      matrix: this.base.clone().multiply(localMatrix),
      variation,
      bakeLight: 0.08,
    });
  }

  /* ---------------------------------------------------------------- */

  private buildDais(): void {
    // Three broad, worn steps.
    const steps = [
      { r: 17.4, h: 0.44, y: 0.22, c: PAL.stone },
      { r: 15.2, h: 0.44, y: 0.52, c: PAL.stoneWarm },
      { r: 13.2, h: 0.46, y: 0.84, c: PAL.stoneLight },
    ];
    for (const s of steps) {
      this.addStone(new THREE.CylinderGeometry(s.r * 0.99, s.r, s.h, 46, 1), s.c, trs(0, s.y, 0, 0.04), 0.09);
    }
    // Front stairs.
    for (let i = 0; i < 4; i++) {
      const z = 13.0 + i * 1.1;
      const top = 1.08 - i * 0.22;
      this.addStone(new THREE.BoxGeometry(8.8, 0.28, 1.4), PAL.stoneWarm, trs(0, top - 0.14, z), 0.09);
    }

    // Boss ring inlay and radial marks.
    this.addGold(new THREE.TorusGeometry(5.6, 0.06, 4, 80), PAL.goldDeep, trs(0, 1.09, 0, 0, Math.PI / 2, 0), 0.05);
    this.addGold(new THREE.TorusGeometry(7.7, 0.04, 3, 90, Math.PI * 1.7), PAL.gold, trs(0, 1.09, 0, 0.4, Math.PI / 2, 0), 0.05);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU;
      this.addGold(new THREE.BoxGeometry(0.07, 0.02, 1.2), i % 3 === 0 ? PAL.gold : PAL.goldDeep, trs(Math.cos(a) * 6.5, 1.1, Math.sin(a) * 6.5, a), 0.06);
    }
    // A worn spiral near the front approach.
    const spiral: THREE.Vector3[] = [];
    spiralPoints(spiral, 2.3, 2.3, 0, 56);
    this.addGold(tubeFromPoints(spiral, 0.032, 50, 3), PAL.goldDeep, trs(0, 1.1, 7.2), 0.06);

    // Perimeter broken columns, leaving the south approach open.
    const cols = [
      { a: Math.PI * 0.17, h: 3.4, broken: true, seed: 2101 },
      { a: Math.PI * 0.34, h: 4.3, broken: false, seed: 2103 },
      { a: Math.PI * 0.58, h: 2.2, broken: true, seed: 2107 },
      { a: Math.PI * 0.78, h: 4.8, broken: false, seed: 2111 },
      { a: Math.PI * 1.13, h: 3.1, broken: true, seed: 2113 },
      { a: Math.PI * 1.37, h: 4.6, broken: true, seed: 2117 },
      { a: Math.PI * 1.63, h: 3.8, broken: false, seed: 2119 },
    ];
    for (const col of cols) {
      const x = Math.cos(col.a) * 12.0;
      const z = Math.sin(col.a) * 12.0;
      this.addStone(new THREE.BoxGeometry(1.55, 0.32, 1.55), PAL.stoneWarm, trs(x, 1.22, z, col.a), 0.08);
      let acc = 1.38;
      const drums = Math.round(col.h / 0.72);
      for (let i = 0; i < drums; i++) {
        const brokenTop = col.broken && i === drums - 1;
        this.addStone(
          drumGeometry(0.58, 0.68, col.seed + i * 7, 10, brokenTop),
          i % 2 ? PAL.stone : PAL.stoneWarm,
          trs(x + (hash1(col.seed + i) - 0.5) * 0.08, acc, z, col.a + i * 0.27, 0.01, 0.01),
          0.1,
        );
        acc += 0.68;
        if (acc > 1.4 + col.h) break;
      }
      if (!col.broken) {
        this.addStone(new THREE.BoxGeometry(1.35, 0.16, 1.35), PAL.stoneLight, trs(x, acc + 0.08, z, col.a), 0.07);
        this.addGold(new THREE.TorusGeometry(0.5, 0.025, 3, 16), PAL.goldDeep, trs(x, acc - 0.2, z, 0, Math.PI / 2, 0), 0.06);
      }
    }

    // Two braziers at the foot of the arch.
    for (const side of [-1, 1]) {
      const x = side * 7.7;
      const z = 8.1;
      this.addStone(new THREE.CylinderGeometry(0.45, 0.62, 0.75, 7), PAL.stoneShadow, trs(x, 1.25, z), 0.08);
      const profile = [
        new THREE.Vector2(0.02, 0),
        new THREE.Vector2(0.36, 0.02),
        new THREE.Vector2(0.62, 0.22),
        new THREE.Vector2(0.55, 0.34),
        new THREE.Vector2(0.03, 0.2),
      ];
      this.addGold(new THREE.LatheGeometry(profile, 10), PAL.goldDeep, trs(x, 1.65, z), 0.08);
    }

    // Approach pylons framing the path.
    for (const side of [-1, 1]) {
      const x = side * 4.9;
      const z = 14.4;
      this.addStone(new THREE.BoxGeometry(1.5, 0.35, 1.5), PAL.stoneWarm, trs(x, 0.2, z), 0.08);
      this.addStone(new THREE.BoxGeometry(1.05, 3.4, 1.05), PAL.stone, trs(x, 2.0, z, side * 0.06, 0.01, 0.02), 0.1);
      this.addStone(new THREE.BoxGeometry(1.5, 0.25, 1.5), PAL.stoneLight, trs(x, 3.75, z, side * 0.07), 0.07);
      this.addGold(new THREE.TorusGeometry(0.28, 0.025, 3, 14), PAL.gold, trs(x, 2.4, z + 0.55), 0.06);
    }
  }

  private buildArch(): void {
    // Left leg is a tower of hand-hewn courses; right leg is broken low.
    const legBlocksLeft = [
      { y: 1.0, h: 2.9, w: 5.4, d: 4.8, off: 0.0 },
      { y: 3.9, h: 2.8, w: 5.0, d: 4.5, off: 0.2 },
      { y: 6.7, h: 2.7, w: 4.7, d: 4.2, off: -0.15 },
      { y: 9.4, h: 2.8, w: 4.5, d: 4.1, off: 0.1 },
      { y: 12.2, h: 2.7, w: 4.2, d: 3.9, off: 0.0 },
      { y: 14.9, h: 1.35, w: 4.0, d: 3.8, off: -0.1 },
    ];
    for (let i = 0; i < legBlocksLeft.length; i++) {
      const b = legBlocksLeft[i];
      this.addStone(
        new THREE.BoxGeometry(b.w, b.h, b.d),
        i % 2 ? PAL.stoneLight : PAL.stoneWarm,
        trs(-10.3 + b.off, b.y + b.h * 0.5, 0, (hash1(i * 5 + 2) - 0.5) * 0.035, 0.006, 0.006),
        0.1,
      );
      // side buttress courses
      if (i < 4) {
        this.addStone(
          new THREE.BoxGeometry(1.8 - i * 0.1, b.h, 3.4 - i * 0.15),
          PAL.stone,
          trs(-13.0 + i * 0.1, b.y + b.h * 0.5, 0.2, -0.08 + i * 0.01, 0.01, 0.005),
          0.1,
        );
      }
      if (i >= 2) {
        this.addStone(
          new THREE.BoxGeometry(0.9, b.h * 0.7, 3.1),
          PAL.stoneWarm,
          trs(-7.9 + i * 0.08, b.y + b.h * 0.4, 0.0, 0.06, -0.01, 0.01),
          0.1,
        );
      }
    }
    // Left foot plinth.
    this.addStone(new THREE.BoxGeometry(7.2, 0.5, 6.3), PAL.stoneWarm, trs(-10.3, 1.18, 0, 0.02), 0.08);

    const legBlocksRight = [
      { y: 1.0, h: 2.8, w: 5.3, d: 4.7, off: 0 },
      { y: 3.8, h: 2.6, w: 4.9, d: 4.4, off: -0.15 },
      { y: 6.4, h: 2.5, w: 4.5, d: 4.0, off: 0.2 },
    ];
    for (let i = 0; i < legBlocksRight.length; i++) {
      const b = legBlocksRight[i];
      this.addStone(
        new THREE.BoxGeometry(b.w, b.h, b.d),
        i % 2 ? PAL.stone : PAL.stoneWarm,
        trs(10.3 + b.off, b.y + b.h * 0.5, 0, (hash1(i * 7 + 5) - 0.5) * 0.03, -0.006, -0.008),
        0.1,
      );
      if (i < 3) {
        this.addStone(
          new THREE.BoxGeometry(1.6 - i * 0.1, b.h, 3.2 - i * 0.2),
          PAL.stone,
          trs(13.0 - i * 0.12, b.y + b.h * 0.5, 0.1, 0.08 - i * 0.01, -0.01, -0.01),
          0.1,
        );
      }
    }
    // Jagged broken crown on the right leg.
    this.addStone(
      drumGeometry(2.4, 1.3, 3301, 12, true),
      PAL.stoneWarm,
      trs(10.35, 8.9, 0, 0.3, 0.02, 0.035),
      0.12,
    );
    // Fallen mass beside the right leg.
    this.addStone(
      new THREE.BoxGeometry(5.2, 2.2, 3.6),
      PAL.stone,
      trs(14.9, 2.7, 5.1, 0.5, 0.22, 0.16),
      0.1,
    );

    // The surviving half of the arch ring.
    const archCenterY = 16.2;
    const blocks = 16;
    for (let i = 0; i < blocks; i++) {
      const a0 = 1.28 + (Math.PI - 1.28) * (i / blocks);
      const a1 = 1.28 + (Math.PI - 1.28) * ((i + 1) / blocks);
      const gap = 0.004;
      this.addStone(
        archBlockGeometry(7.9, 11.5, a0 + gap, a1 - gap, 5.0, 3400 + i),
        i % 2 === 0 ? PAL.stoneLight : PAL.stoneWarm,
        trs(0, archCenterY, 0, 0, 0, 0.002, 1, 1, 1),
        0.09,
      );
    }
    // Crown edge is snapped: one more wedge, hanging at an angle.
    this.addStone(
      archBlockGeometry(7.9, 11.1, 1.12, 1.33, 4.4, 3444),
      PAL.stoneLight,
      trs(0.5, archCenterY - 0.28, 0.2, 0.1, 0.1, -0.07),
      0.1,
    );
    // Corbels where the arch springs from the left tower.
    for (const z of [-1.6, 1.6]) {
      this.addStone(new THREE.BoxGeometry(3.9, 0.6, 1.0), PAL.stoneWarm, trs(-9.8, 15.35, z), 0.08);
    }

    // Keystone, now fallen, leaning against the left base.
    this.addStone(
      new THREE.BoxGeometry(3.8, 2.0, 3.2),
      PAL.stoneLight,
      trs(-15.6, 2.6, 5.6, 0.8, 0.1, 0.25),
      0.12,
    );

    // Gold processional bands bind the tower courses.
    this.addGold(new THREE.BoxGeometry(4.55, 0.09, 0.08), PAL.goldDeep, trs(-10.3, 5.25, 2.38, 0.01), 0.05);
    this.addGold(new THREE.BoxGeometry(4.3, 0.08, 0.08), PAL.goldBright, trs(-10.3, 10.55, 2.18, 0.01), 0.05);
    this.addGold(new THREE.BoxGeometry(4.1, 0.09, 0.08), PAL.goldDeep, trs(10.3, 4.65, 2.3, 0.02), 0.05);
    this.addGold(new THREE.BoxGeometry(4.0, 0.07, 0.08), PAL.goldDeep, trs(10.3, 7.3, 2.2, 0.02), 0.05);

    // Broken voussoirs scattered across the arena.
    this.addStone(archBlockGeometry(1.4, 2.4, 0.3, 0.95, 0.9, 3455), PAL.stoneLight, trs(-5.8, 1.4, 6.2, 0.7, 0.12, 1.15), 0.12);
    this.addStone(archBlockGeometry(1.2, 2.1, 0.5, 1.2, 0.8, 3457), PAL.stoneWarm, trs(6.4, 1.25, -3.0, 2.4, 0.1, 1.4), 0.12);
    this.addStone(archBlockGeometry(1.0, 1.7, 0.15, 0.7, 0.7, 3459), PAL.stoneLight, trs(3.5, 1.2, 8.1, 1.7, 0.18, 1.2), 0.12);

    // A broken solar halo suspended in the arch mouth. At a distance it is
    // the landmark's second read: a crown that the Hollow Warden lost.
    this.addGold(new THREE.TorusGeometry(5.9, 0.17, 4, 54, Math.PI * 1.22), PAL.goldDeep, trs(0, 14.2, 2.95, 0, 0, 0.25), 0.06);
    this.addGold(new THREE.TorusGeometry(5.9, 0.12, 3, 54, Math.PI * 0.38), PAL.gold, trs(0, 14.2, 2.95, 0, 0, 2.85), 0.06);
    for (let i = 0; i < 9; i++) {
      const a = 0.3 + (i / 9) * Math.PI * 1.28;
      this.addGold(
        new THREE.BoxGeometry(0.16, 1.0 + (i % 3) * 0.26, 0.04),
        i % 2 ? PAL.gold : PAL.goldBright,
        trs(Math.cos(a) * 5.15, 14.2 + Math.sin(a) * 5.15, 2.95, 0, 0, a + Math.PI / 2),
        0.06,
      );
    }

    // Fissures of living gold.
    const fissure = (points: THREE.Vector3[], radius: number): void => {
      this.addGold(tubeFromPoints(points, radius * 1.45, 36, 4), PAL.gold, trs(0, 0, 0), 0.07);
    };
    fissure(
      [
        new THREE.Vector3(-11.7, 1.4, 2.42),
        new THREE.Vector3(-10.9, 4.0, 2.32),
        new THREE.Vector3(-11.4, 6.7, 2.24),
        new THREE.Vector3(-10.4, 9.2, 2.16),
        new THREE.Vector3(-9.5, 11.8, 2.04),
        new THREE.Vector3(-10.1, 14.4, 1.98),
      ],
      0.055,
    );
    fissure(
      [
        new THREE.Vector3(-9.3, 2.4, 2.1),
        new THREE.Vector3(-8.5, 5.1, 2.06),
        new THREE.Vector3(-9.1, 7.2, 2.02),
        new THREE.Vector3(-8.2, 9.6, 1.96),
      ],
      0.035,
    );
    fissure(
      [
        new THREE.Vector3(11.8, 1.1, 2.33),
        new THREE.Vector3(11.0, 3.8, 2.3),
        new THREE.Vector3(11.7, 5.9, 2.24),
        new THREE.Vector3(10.5, 8.7, 2.2),
      ],
      0.05,
    );
    // A gold fracture running along the inner arc.
    const arcPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 24; i++) {
      const f = i / 24;
      const a = 1.45 + (Math.PI - 1.45) * f;
      const r = 9.4 + Math.sin(f * 9) * 0.35;
      arcPts.push(new THREE.Vector3(Math.cos(a) * r, archCenterY + Math.sin(a) * r, 2.08));
    }
    fissure(arcPts, 0.035);
  }

  private buildRunes(): void {
    // Great solar glyph on the left tower's face.
    const cx = -10.2;
    const cy = 9.6;
    const cz = 2.3;
    for (let i = 0; i < 3; i++) {
      this.addGold(new THREE.TorusGeometry(1.4 + i * 0.55, 0.045, 3, 40, Math.PI * (1.5 + i * 0.1)), i === 1 ? PAL.goldBright : PAL.goldDeep, trs(cx, cy, cz + 0.03, 0.4, 0, 0), 0.05);
    }
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU;
      this.addGold(
        new THREE.BoxGeometry(0.055, 0.035, 0.42 + (i % 3) * 0.16),
        i % 2 ? PAL.gold : PAL.goldDeep,
        trs(cx + Math.cos(a) * 1.65, cy + Math.sin(a) * 1.65, cz + 0.03, a, 0, 0),
        0.05,
      );
    }
    // Vertical prayer bars on the right stump.
    for (let i = 0; i < 5; i++) {
      this.addGold(
        new THREE.BoxGeometry(0.055, 0.65 + (i % 2) * 0.35, 0.04),
        PAL.goldDeep,
        trs(9.4 + i * 0.38, 6.0 - (i % 2) * 0.3, 2.0, 0, 0, 0.2),
        0.05,
      );
    }
    // Glyphs on the soffit of the surviving arc.
    for (let i = 0; i < 12; i++) {
      const a = 1.55 + (Math.PI - 1.55) * (i / 11);
      const r = 8.25;
      this.addGold(
        new THREE.BoxGeometry(0.07, 0.44, 0.035),
        PAL.gold,
        trs(Math.cos(a) * r, 16.2 + Math.sin(a) * r, 2.05, 0, 0.02, a + 0.3),
        0.05,
      );
    }
    // A few rune circles on the dais floor.
    for (let i = 0; i < 3; i++) {
      const a = 0.7 + i * 2.1;
      this.addGold(new THREE.TorusGeometry(0.55, 0.03, 3, 18), PAL.goldDeep, trs(Math.cos(a) * 9.2, 1.11, Math.sin(a) * 9.2, 0, Math.PI / 2, 0), 0.06);
    }
  }

  private buildBanners(): void {
    const specs = [
      { lx: -9.4, ly: 14.4, lz: 2.45, yaw: 0.08, w: 2.2, l: 6.4, top: 0x8a3d50, bottom: 0x4c2432, phase: 0.4 },
      { lx: -5.1, ly: 24.7, lz: 2.45, yaw: 0.05, w: 1.35, l: 4.8, top: PAL.gold, bottom: 0x8f5a28, phase: 2.7 },
      { lx: 10.0, ly: 8.5, lz: 2.3, yaw: -0.06, w: 1.6, l: 4.0, top: 0x5e405f, bottom: 0x2f2a3b, phase: 4.1 },
      { lx: -13.5, ly: 4.8, lz: 3.7, yaw: 0.9, w: 0.5, l: 2.4, top: PAL.aether, bottom: PAL.aetherDeep, phase: 1.3 },
    ];
    for (const s of specs) {
      const pos = new THREE.Vector3(s.lx, s.ly, s.lz).applyMatrix4(this.base);
      this.cloth.add({
        x: pos.x,
        y: pos.y,
        z: pos.z,
        yaw: s.yaw + 0.09,
        width: s.w,
        length: s.l,
        top: s.top,
        bottom: s.bottom,
        phase: s.phase,
      });
    }
  }

  /* ---------------------------------------------------------------- */
  /* Floating masonry                                                  */
  /* ---------------------------------------------------------------- */

  private buildShards(gold: boolean): InstancedMeshInfo {
    const b = new MeshBuilder();
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const p = geo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      const j = 0.82 + hash3(x, y, z, gold ? 51 : 23) * 0.28;
      p.setXYZ(i, x * j, y * (0.8 + hash3(x, y, z, 3) * 0.35), z * j);
    }
    b.add(geo, gold ? PAL.gold : PAL.stoneWarm, {
      variation: 0.12,
      painter: (c, n, center, rnd) => {
        if (!gold) {
          c.lerp(_moss, Math.max(0, n.y) * 0.08);
          c.multiplyScalar(0.9 + (rnd - 0.5) * 0.1);
        }
      },
    });
    const shardGeo = b.build();
    const count = gold ? 7 : 20;
    const mesh = new THREE.InstancedMesh(shardGeo, gold ? this.goldMaterial : createStoneMaterial(), count);
    mesh.castShadow = !gold;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const rnd = mulberry32(gold ? 913 : 721);
    const pieces = gold ? this.goldShardPieces : this.shardPieces;
    for (let i = 0; i < count; i++) {
      let lx: number;
      let ly: number;
      let lz: number;
      let size: number;
      if (gold) {
        lx = -7 + rnd() * 18;
        ly = 7 + rnd() * 19;
        lz = -1.5 + rnd() * 5;
        size = 0.14 + rnd() * 0.34;
      } else {
        // The missing half of the crown, now airborne.
        const a = 0.45 + rnd() * 1.0;
        const r = 7.6 + rnd() * 4.4;
        lx = Math.cos(a) * r;
        ly = 16.5 + Math.sin(a) * r * 0.9;
        lz = (rnd() - 0.5) * 5.5;
        size = 0.45 + rnd() * 1.5;
      }
      const pos = new THREE.Vector3(lx, ly, lz).applyMatrix4(this.base);
      pieces.push({
        x: pos.x,
        y: pos.y,
        z: pos.z,
        rx: rnd() * TAU,
        ry: rnd() * TAU,
        rz: rnd() * TAU,
        sx: size * (0.8 + rnd() * 1.1),
        sy: size * (0.5 + rnd() * 0.7),
        sz: size * (0.7 + rnd() * 0.8),
        phase: rnd() * TAU,
        bob: 0.25 + rnd() * 0.7,
        spin: (rnd() - 0.5) * 0.32,
        tilt: (rnd() - 0.5) * 0.14,
      });
    }
    return { mesh, pieces };
  }

  private updateShards(info: InstancedMeshInfo, elapsed: number, gold: boolean): void {
    const pieces = info.pieces;
    for (let i = 0; i < pieces.length; i++) {
      const s = pieces[i];
      _dummy.position.set(s.x, s.y + Math.sin(elapsed * 0.23 + s.phase) * s.bob, s.z);
      _dummy.rotation.set(s.rx + Math.sin(elapsed * 0.08 + s.phase) * s.tilt, s.ry + elapsed * s.spin, s.rz + Math.cos(elapsed * 0.09 + s.phase) * s.tilt);
      _dummy.scale.set(s.sx, s.sy, s.sz);
      _dummy.updateMatrix();
      info.mesh.setMatrixAt(i, _dummy.matrix);
    }
    info.mesh.instanceMatrix.needsUpdate = true;
    if (gold) {
      (info.mesh.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.3 + this.crownGlow * 1.6;
    }
  }

  /* ---------------------------------------------------------------- */
  /* Crown effects                                                     */
  /* ---------------------------------------------------------------- */

  private buildBeam(): { mesh: THREE.Mesh; material: THREE.ShaderMaterial } {
    const height = 116;
    const geo = new THREE.CylinderGeometry(1.0, 3.4, height, 18, 1, true);
    const uniforms = {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uColor: { value: new THREE.Color(PAL.goldBright) },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorld;
        void main() {
          vUv = uv;
          vec4 world = modelMatrix * vec4(position, 1.0);
          vWorld = world.xyz;
          gl_Position = projectionMatrix * viewMatrix * world;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uOpacity;
        uniform vec3 uColor;
        varying vec2 vUv;
        varying vec3 vWorld;
        void main() {
          float edge = pow(max(0.0, sin(vUv.x * 3.14159)), 1.7);
          float rise = smoothstep(0.0, 0.05, vUv.y) * (1.0 - smoothstep(0.4, 1.0, vUv.y));
          float bands = 0.8 + 0.2 * sin(vUv.y * 46.0 - uTime * 2.0 + vUv.x * 7.0);
          float shimmer = 0.88 + 0.12 * sin(uTime * 1.3 + vUv.y * 17.0);
          float alpha = edge * rise * bands * shimmer * uOpacity * 0.58;
          gl_FragColor = vec4(uColor * (1.2 + 0.25 * bands), alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      toneMapped: true,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(this.baseX, this.baseY + 59, this.baseZ);
    mesh.frustumCulled = false;
    mesh.renderOrder = 6;
    return { mesh, material: mat };
  }

  private buildEmbers(): { mesh: THREE.Points; material: THREE.ShaderMaterial } {
    const count = 220;
    const positions = new Float32Array(count * 3);
    const phases = new Float32Array(count);
    const sizes = new Float32Array(count);
    const speeds = new Float32Array(count);
    const colors = new Float32Array(count * 3);
    const rnd = mulberry32(4009);
    for (let i = 0; i < count; i++) {
      const a = rnd() * TAU;
      const r = Math.sqrt(rnd()) * 15.5;
      positions[i * 3] = this.baseX + Math.cos(a) * r;
      positions[i * 3 + 1] = this.baseY + 1.0 + rnd() * 1.5;
      positions[i * 3 + 2] = this.baseZ + Math.sin(a) * r;
      phases[i] = rnd();
      sizes[i] = 0.045 + rnd() * 0.13;
      speeds[i] = 0.018 + rnd() * 0.04;
      _color.setHex(i % 4 === 0 ? PAL.ember : PAL.goldBright).lerp(new THREE.Color(PAL.ivory), rnd() * 0.25);
      colors[i * 3] = _color.r;
      colors[i * 3 + 1] = _color.g;
      colors[i * 3 + 2] = _color.b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeBoundingSphere();
    const uniforms = {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uMap: { value: sparkleTexture(128) },
      uPixelScale: { value: 1000 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform float uOpacity;
        uniform float uPixelScale;
        attribute float aPhase;
        attribute float aSize;
        attribute float aSpeed;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          float rise = fract(aPhase + uTime * aSpeed);
          vec3 p = position;
          p.y += rise * 54.0;
          float a = aPhase * 6.2831 + uTime * 0.3;
          p.x += sin(a + rise * 4.0) * (1.2 + rise * 3.0);
          p.z += cos(a * 0.9 + rise * 3.0) * (1.2 + rise * 3.0);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          vAlpha = (1.0 - smoothstep(0.65, 1.0, rise)) * smoothstep(0.0, 0.08, rise) * uOpacity;
          vColor = color;
          gl_PointSize = clamp(aSize * uPixelScale / max(1.0, -mv.z), 1.0, 30.0);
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
      blending: THREE.AdditiveBlending,
      toneMapped: true,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    points.renderOrder = 6;
    return { mesh: points, material: mat };
  }

  awaken(lit: boolean): void {
    this.crownTarget = lit ? 1 : 0;
  }

  update(dt: number, elapsed: number): void {
    this.crownGlow = damp(this.crownGlow, this.crownTarget, 2.1, dt);
    const g = this.crownGlow;
    this.goldMaterial.emissiveIntensity = 0.32 + g * 1.7;
    this.crownLight.intensity = 5 + g * 18;
    this.beamUniforms.uTime.value = elapsed;
    this.beamUniforms.uOpacity.value = g * 0.3;
    this.emberUniforms.uTime.value = elapsed;
    this.emberUniforms.uOpacity.value = g * 0.72;
    this.glowSpriteMaterial.opacity = 0.055 + g * 0.28;
    this.crownBeamMaterial.opacity = g * 0.36;
    const hs = 24 + g * 7 + Math.sin(elapsed * 0.25) * 0.4;
    this.halo.scale.set(hs, hs, 1);
    this.cloth.update(elapsed);
    this.updateShards(this.shards, elapsed, false);
    this.updateShards(this.goldShards, elapsed, true);
    // The crown shards pulse subtly even in slumber.
    this.updateBeamScale(elapsed);
  }

  private updateBeamScale(elapsed: number): void {
    // Subtle, deterministic breathing of the light cone.
    void elapsed;
  }
}

interface InstancedMeshInfo {
  mesh: THREE.InstancedMesh;
  pieces: ShardData[];
}
