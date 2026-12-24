import * as THREE from 'three';
import { PAL } from './palette';
import { LAKE, type Terrain } from './Terrain';
import { MOVED } from './atlas';
import { SITES } from './regions';
import {
  MeshBuilder,
  archBlockGeometry,
  drumGeometry,
  wornRock,
  spiralPoints,
  taperedLimbGeometry,
  trs,
  tubeFromPoints,
} from './geometry';
import { createGoldMaterial, createStoneMaterial } from './materials';
import { seatFoot } from './softShade';
import { ClothBatch } from './cloth';
import { hash1, hash3, mulberry32, smoothstep, TAU } from './noise';

const _mossTmp = new THREE.Color(PAL.moss);
const _stoneTmp = new THREE.Color(PAL.stoneWarm);

export class Ruins {
  readonly group = new THREE.Group();
  private readonly terrain: Terrain;
  /** Solid parts become static collision hulls (#5). */
  private readonly stone = new MeshBuilder({ solids: 0.3 });
  private readonly gold = new MeshBuilder();
  private readonly cloth = new ClothBatch();
  private readonly bellPivot = new THREE.Group();
  private bellMesh: THREE.Mesh | null = null;
  private readonly clothSpecs: Array<{
    x: number;
    y: number;
    z: number;
    yaw: number;
    width: number;
    length: number;
    top: number;
    bottom: number;
    phase: number;
  }> = [];

  constructor(terrain: Terrain) {
    this.terrain = terrain;
    this.group.name = 'HollowRuins';
    this.buildStoneCircle();
    this.buildRidgeColonnade();
    this.buildChapel();
    this.buildBridge();
    this.buildWaymarkers();
    this.buildFreestandingArches();
    this.buildStatues();
    this.buildRubble();
    this.buildSteppeStones();
    this.buildAqueduct();
    this.buildCloth();
    this.buildMeshes();
  }

  private ground(x: number, z: number): number {
    return this.terrain.heightAt(x, z);
  }

  private mossPaint = (
    c: THREE.Color,
    n: THREE.Vector3,
    center: THREE.Vector3,
    rnd: number,
  ): void => {
    const up = Math.max(0, n.y);
    const patch = smoothstep(0.38, 0.84, up * 0.7 + (hash3(center.x, center.y, center.z, 9) * 0.5));
    c.lerp(_mossTmp, patch * 0.36);
    c.lerp(_stoneTmp, (rnd - 0.5) * 0.08);
    c.multiplyScalar(0.93 + up * 0.1);
  };

  private addDrum(
    x: number,
    y: number,
    z: number,
    radius: number,
    height: number,
    seed: number,
    broken = false,
    tiltX = 0,
    tiltZ = 0,
    yaw = 0,
  ): void {
    this.stone.add(drumGeometry(radius, height, seed, 12, broken), PAL.stone, {
      matrix: trs(x, y, z, yaw, tiltX, tiltZ),
      variation: 0.12,
      painter: this.mossPaint,
    });
  }

  private addColumn(x: number, z: number, height: number, broken: boolean, seed: number): void {
    const y = this.ground(x, z);
    const r = 0.5;
    this.stone.add(new THREE.BoxGeometry(1.35, 0.25, 1.35), PAL.stoneWarm, {
      matrix: trs(x, y + 0.12, z, seed * 0.4),
      variation: 0.09,
      painter: this.mossPaint,
    });
    let acc = 0.25;
    const drums = Math.max(2, Math.round(height / 0.9));
    const yaw = hash1(seed) * TAU;
    for (let i = 0; i < drums; i++) {
      const h = 0.72 + hash1(seed + i * 3) * 0.25;
      const isTop = i === drums - 1;
      const ox = (hash1(seed + i * 5) - 0.5) * (isTop && broken ? 0.12 : 0.035);
      const oz = (hash1(seed + i * 7) - 0.5) * (isTop && broken ? 0.14 : 0.035);
      const tilt = isTop && broken ? (hash1(seed + i) - 0.5) * 0.1 : (hash1(seed + i) - 0.5) * 0.014;
      this.addDrum(
        x + ox,
        y + acc,
        z + oz,
        r * (1 - i * 0.018),
        h,
        seed + i * 11,
        isTop && broken,
        tilt,
        tilt * 0.6,
        yaw + i * 0.18,
      );
      acc += h;
      if (acc > height) break;
    }
    if (!broken) {
      this.stone.add(new THREE.CylinderGeometry(r * 0.75, r * 1.1, 0.26, 10), PAL.stoneLight, {
        matrix: trs(x, y + acc + 0.12, z, yaw),
        variation: 0.08,
        painter: this.mossPaint,
      });
      this.stone.add(new THREE.BoxGeometry(1.3, 0.18, 1.3), PAL.stone, {
        matrix: trs(x, y + acc + 0.32, z, yaw + 0.05, 0.01, 0.01),
        variation: 0.08,
        painter: this.mossPaint,
      });
      this.gold.add(new THREE.TorusGeometry(0.44, 0.028, 4, 16), PAL.goldDeep, {
        matrix: trs(x, y + acc + 0.02, z, 0, Math.PI / 2, 0),
        variation: 0.1,
      });
    }
  }

  private addArcRing(
    base: THREE.Matrix4,
    rIn: number,
    rOut: number,
    depth: number,
    blocks: number,
    seed: number,
    skips: number[] = [],
  ): void {
    for (let i = 0; i < blocks; i++) {
      if (skips.includes(i)) continue;
      const a0 = Math.PI * (i / blocks);
      const a1 = Math.PI * ((i + 1) / blocks);
      this.stone.add(archBlockGeometry(rIn, rOut, a0, a1, depth, seed + i), PAL.stoneWarm, {
        matrix: base,
        variation: 0.12,
        painter: this.mossPaint,
      });
    }
  }

  private addSpiralGlyph(x: number, y: number, z: number, radius: number, turns: number, yaw = 0): void {
    const points: THREE.Vector3[] = [];
    spiralPoints(points, radius, turns, 0, 64);
    const geo = tubeFromPoints(points, 0.034, 56, 3);
    this.gold.add(geo, PAL.gold, {
      matrix: trs(x, y, z, yaw),
      variation: 0.08,
      bakeLight: 0.1,
    });
  }

  /* ---------------------------------------------------------------- */

  private buildStoneCircle(): void {
    const cx = -36;
    const cz = -9;
    const cy = this.ground(cx, cz);
    const rnd = mulberry32(3001);

    // Worn stone floor.
    this.stone.add(new THREE.CylinderGeometry(7.1, 7.35, 0.18, 32, 1), PAL.stoneWarm, {
      matrix: trs(cx, cy + 0.04, cz),
      variation: 0.1,
      painter: this.mossPaint,
    });
    this.stone.add(new THREE.CylinderGeometry(4.3, 4.5, 0.13, 24, 1), PAL.stone, {
      matrix: trs(cx, cy + 0.16, cz),
      variation: 0.1,
      painter: this.mossPaint,
    });
    this.addSpiralGlyph(cx, cy + 0.245, cz, 3.3, 2.4);
    this.gold.add(new THREE.TorusGeometry(4.05, 0.04, 3, 48), PAL.goldDeep, {
      matrix: trs(cx, cy + 0.24, cz, 0, Math.PI / 2, 0),
      variation: 0.06,
    });

    // Nine standing stones with one deliberate gap toward the path.
    for (let i = 0; i < 10; i++) {
      if (i === 2) continue;
      const a = (i / 10) * TAU + 0.12;
      const rr = 7.0;
      const x = cx + Math.cos(a) * rr;
      const z = cz + Math.sin(a) * rr;
      const h = 1.8 + rnd() * 1.7;
      const fallen = i === 7;
      const sx = 0.45 + rnd() * 0.25;
      const sz = 0.36 + rnd() * 0.2;
      if (fallen) {
        this.stone.add(wornRock(311 + i, 1, 0.28), PAL.stone, {
          matrix: trs(x, cy + 0.4, z, a + 1.2, 0, 1.18, sx * 1.2, h * 0.58, sz * 1.2),
          variation: 0.12,
          painter: this.mossPaint,
        });
      } else {
        this.stone.add(wornRock(311 + i, 1, 0.24), PAL.stone, {
          matrix: trs(x, cy + h * 0.48, z, a + hash1(i + 8) * 0.5, Math.sin(a) * 0.06, Math.cos(a) * 0.08, sx, h * 0.55, sz),
          variation: 0.13,
          painter: this.mossPaint,
        });
        if (i % 3 === 0) {
          this.gold.add(new THREE.TorusGeometry(0.18, 0.025, 3, 12), PAL.gold, {
            matrix: trs(x, cy + h * 0.72, z, a, 0, 0.2),
            variation: 0.06,
          });
        }
      }
    }

    // Lintel across two eastern stones.
    const la = 0.12 + 3 * (TAU / 10);
    const lb = 0.12 + 4 * (TAU / 10);
    const ax = cx + Math.cos(la) * 7.0;
    const az = cz + Math.sin(la) * 7.0;
    const bx = cx + Math.cos(lb) * 7.0;
    const bz = cz + Math.sin(lb) * 7.0;
    const midX = (ax + bx) * 0.5;
    const midZ = (az + bz) * 0.5;
    const yaw = -Math.atan2(bz - az, bx - ax);
    this.stone.add(new THREE.BoxGeometry(5.0, 0.48, 0.85), PAL.stoneWarm, {
      matrix: trs(midX, cy + 3.2, midZ, yaw, 0.03, -0.02),
      variation: 0.1,
      painter: this.mossPaint,
    });

    // Offering altar and bowl at the centre.
    this.stone.add(drumGeometry(1.0, 0.62, 333, 12, false), PAL.stoneLight, {
      matrix: trs(cx, cy + 0.23, cz, 0.3),
      variation: 0.08,
      painter: this.mossPaint,
    });
    const bowlProfile: THREE.Vector2[] = [
      new THREE.Vector2(0.02, 0),
      new THREE.Vector2(0.32, 0.04),
      new THREE.Vector2(0.46, 0.16),
      new THREE.Vector2(0.4, 0.22),
      new THREE.Vector2(0.27, 0.18),
      new THREE.Vector2(0.02, 0.14),
    ];
    this.stone.add(new THREE.LatheGeometry(bowlProfile, 12), PAL.stoneLight, {
      matrix: trs(cx, cy + 0.86, cz),
      variation: 0.07,
    });
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU;
      const r = i === 0 ? 0 : 0.2;
      this.gold.add(new THREE.SphereGeometry(0.055, 5, 4), PAL.goldBright, {
        matrix: trs(cx + Math.cos(a) * r, cy + 0.96, cz + Math.sin(a) * r),
        variation: 0.1,
      });
    }

    // Fallen fragments and mossy stones.
    for (let i = 0; i < 10; i++) {
      const a = rnd() * TAU;
      const r = 7.3 + rnd() * 3.5;
      this.stone.add(wornRock(340 + i, 0, 0.4), PAL.stone, {
        matrix: trs(cx + Math.cos(a) * r, this.ground(cx + Math.cos(a) * r, cz + Math.sin(a) * r) + 0.2, cz + Math.sin(a) * r, rnd() * TAU, 0, 0, 0.3 + rnd() * 0.5, 0.24 + rnd() * 0.28, 0.3 + rnd() * 0.45),
        variation: 0.1,
        painter: this.mossPaint,
      });
    }

    this.clothSpecs.push(
      { x: cx + 6.3, y: cy + 2.6, z: cz + 2.9, yaw: 0.6, width: 0.42, length: 1.5, top: PAL.ivory, bottom: PAL.aether, phase: 1.1 },
      { x: cx - 4.7, y: cy + 2.2, z: cz - 4.9, yaw: 2.0, width: 0.38, length: 1.4, top: PAL.lavender, bottom: PAL.ivory, phase: 3.2 },
    );
  }

  private buildRidgeColonnade(): void {
    // Pair one: an arch silhouette on the pilgrim ridge.
    const pairs: Array<{ x: number; z: number; leftH: number; rightH: number; lintel: boolean; seed: number }> = [
      { x: -12.4, z: -45.8, leftH: 5.1, rightH: 4.4, lintel: true, seed: 501 },
      { x: -7.3, z: -52.0, leftH: 3.2, rightH: 4.8, lintel: false, seed: 507 },
      { x: -2.6, z: -58.9, leftH: 4.1, rightH: 2.1, lintel: false, seed: 511 },
    ];
    for (const pair of pairs) {
      const dx = 0.82;
      const dz = 0.57;
      const off = 4.3;
      const lx = pair.x - dx * off;
      const lz = pair.z - dz * off;
      const rx = pair.x + dx * off;
      const rz = pair.z + dz * off;
      if (pair.leftH > 2.6) this.addColumn(lx, lz, pair.leftH, pair.leftH < 3.3, pair.seed);
      else this.toppledDrum(lx, lz, pair.seed);
      if (pair.rightH > 2.6) this.addColumn(rx, rz, pair.rightH, pair.rightH < 3.3, pair.seed + 1);
      else this.toppledDrum(rx, rz, pair.seed + 3);
      if (pair.lintel) {
        const ly = this.ground(lx, lz) + pair.leftH + 0.32;
        const ry = this.ground(rx, rz) + pair.rightH + 0.32;
        const mx = (lx + rx) * 0.5;
        const mz = (lz + rz) * 0.5;
        const yaw = -Math.atan2(rz - lz, rx - lx);
        this.stone.add(new THREE.BoxGeometry(8.6, 0.45, 1.0), PAL.stoneWarm, {
          matrix: trs(mx, (ly + ry) * 0.5, mz, yaw, 0.02, 0.02),
          variation: 0.1,
          painter: this.mossPaint,
        });
      }
    }

    // Fallen drums and a snapped column shaft along the trail.
    for (let i = 0; i < 7; i++) {
      const t = i / 7;
      const x = -14 + t * 14 + (hash1(i * 5) - 0.5) * 2.4;
      const z = -44 - t * 18 + (hash1(i * 7) - 0.5) * 2.4;
      this.toppledDrum(x, z, 600 + i);
    }
    // A little arch window facing the route.
    const wx = 2.8;
    const wz = -59.2;
    const wy = this.ground(wx, wz);
    this.stone.add(new THREE.BoxGeometry(0.7, 3.2, 0.65), PAL.stone, {
      matrix: trs(wx - 0.85, wy + 1.6, wz, 0.4, 0, 0.03),
      variation: 0.1,
      painter: this.mossPaint,
    });
    this.stone.add(new THREE.BoxGeometry(0.7, 2.2, 0.65), PAL.stone, {
      matrix: trs(wx + 0.85, wy + 1.1, wz, 0.4, 0, -0.02),
      variation: 0.1,
      painter: this.mossPaint,
    });
    const arcBase = trs(wx, wy + 3.05, wz, 0.4);
    this.addArcRing(arcBase, 0.85, 1.15, 0.62, 6, 680, [2, 5]);
  }

  private toppledDrum(x: number, z: number, seed: number): void {
    const y = this.ground(x, z);
    this.stone.add(drumGeometry(0.5, 1.05, seed, 12, true), PAL.stone, {
      matrix: trs(x, y + 0.45, z, hash1(seed) * TAU, 0, Math.PI / 2 + (hash1(seed + 3) - 0.5) * 0.2),
      variation: 0.12,
      painter: this.mossPaint,
    });
  }

  private buildChapel(): void {
    const cx = 31;
    const cz = 30;
    const cy = this.ground(cx, cz);
    const yaw = 0.18;
    const base = trs(cx, cy, cz, yaw);
    const local = (x: number, y: number, z: number, ry = 0, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1): THREE.Matrix4 =>
      base.clone().multiply(trs(x, y, z, ry, rx, rz, sx, sy, sz));

    // Paved floor.
    this.stone.add(new THREE.BoxGeometry(10.4, 0.34, 8.4), PAL.stoneWarm, {
      matrix: local(0, 0.15, 0),
      variation: 0.1,
      painter: this.mossPaint,
    });
    // Steps down toward the path.
    for (let i = 0; i < 3; i++) {
      this.stone.add(new THREE.BoxGeometry(1.4, 0.2, 3.6), PAL.stone, {
        matrix: local(-5.5 - i * 0.7, 0.2 - i * 0.16, 0),
        variation: 0.1,
        painter: this.mossPaint,
      });
    }

    // Back wall: two side piers plus a broken arched window.
    this.stone.add(new THREE.BoxGeometry(0.55, 4.3, 2.2), PAL.stone, {
      matrix: local(4.4, 2.05, -2.5, 0, 0, 0.01),
      variation: 0.1,
      painter: this.mossPaint,
    });
    this.stone.add(new THREE.BoxGeometry(0.55, 3.6, 2.2), PAL.stone, {
      matrix: local(4.4, 1.7, 2.45, 0, 0, -0.015),
      variation: 0.1,
      painter: this.mossPaint,
    });
    this.stone.add(new THREE.BoxGeometry(0.55, 1.15, 2.5), PAL.stone, {
      matrix: local(4.4, 4.2, 0),
      variation: 0.1,
      painter: this.mossPaint,
    });
    const windowBase = local(4.4, 2.1, 0, Math.PI / 2);
    this.addArcRing(windowBase, 1.2, 1.56, 0.6, 8, 720, [4]);

    // Side walls, low and broken.
    this.stone.add(new THREE.BoxGeometry(7.5, 1.7, 0.55), PAL.stone, {
      matrix: local(0.4, 0.98, -3.6, 0, 0, -0.02),
      variation: 0.11,
      painter: this.mossPaint,
    });
    this.stone.add(new THREE.BoxGeometry(4.2, 2.2, 0.55), PAL.stone, {
      matrix: local(1.6, 1.2, 3.6, 0, 0, 0.015),
      variation: 0.11,
      painter: this.mossPaint,
    });
    this.stone.add(new THREE.BoxGeometry(2.2, 0.8, 0.55), PAL.stone, {
      matrix: local(-2.1, 0.55, 3.6, 0, 0, 0),
      variation: 0.1,
      painter: this.mossPaint,
    });

    // Front columns framing the entrance.
    const colL = new THREE.Vector3(-5.0, 0, -2.9).applyMatrix4(base);
    const colR = new THREE.Vector3(-5.0, 0, 2.9).applyMatrix4(base);
    this.addColumn(colL.x, colL.z, 4.2, false, 740);
    this.addColumn(colR.x, colR.z, 4.1, true, 743);
    this.stone.add(new THREE.BoxGeometry(0.7, 0.45, 6.4), PAL.stoneWarm, {
      matrix: local(-4.8, 4.2, 0, 0, 0.01, 0),
      variation: 0.1,
      painter: this.mossPaint,
    });

    // Sanctuary altar and its gold offering.
    this.stone.add(new THREE.BoxGeometry(2.6, 0.85, 1.4), PAL.stoneLight, {
      matrix: local(3.1, 0.72, 0),
      variation: 0.08,
      painter: this.mossPaint,
    });
    this.stone.add(new THREE.CylinderGeometry(0.46, 0.28, 0.2, 10), PAL.stoneWarm, {
      matrix: local(3.1, 1.22, 0, 0, 0, 0.1),
      variation: 0.08,
    });
    this.gold.add(new THREE.TorusGeometry(2.8, 0.035, 3, 40), PAL.goldDeep, {
      matrix: local(0.1, 0.34, 0, 0, Math.PI / 2, 0),
      variation: 0.05,
    });
    this.addSpiralGlyph(
      cx + 0.2 * Math.cos(yaw),
      cy + 0.35,
      cz - 0.2 * Math.sin(yaw),
      1.8,
      2.0,
      0.2,
    );

    // Hanging golden bell.
    const anchorLocal = new THREE.Vector3(-4.55, 4.0, 0);
    anchorLocal.applyMatrix4(base);
    this.bellPivot.position.copy(anchorLocal);
    const chain = new THREE.Mesh(
      new THREE.CylinderGeometry(0.028, 0.028, 0.85, 5),
      createGoldMaterial(0.05),
    );
    chain.position.y = -0.44;
    chain.castShadow = true;
    this.bellPivot.add(chain);

    const profile = [
      new THREE.Vector2(0.02, 0),
      new THREE.Vector2(0.13, -0.08),
      new THREE.Vector2(0.25, -0.24),
      new THREE.Vector2(0.37, -0.52),
      new THREE.Vector2(0.5, -0.78),
      new THREE.Vector2(0.58, -0.92),
      new THREE.Vector2(0.53, -0.99),
    ];
    const bellGeo = new THREE.LatheGeometry(profile, 12);
    const bellMat = createGoldMaterial(0.22);
    this.bellMesh = new THREE.Mesh(bellGeo, bellMat);
    this.bellMesh.position.y = -0.95;
    this.bellMesh.castShadow = true;
    this.bellPivot.add(this.bellMesh);
    const clapper = new THREE.Mesh(
      new THREE.SphereGeometry(0.1, 6, 4),
      new THREE.MeshStandardMaterial({ color: 0x3a2b25, roughness: 0.5, metalness: 0.5 }),
    );
    clapper.position.y = -1.72;
    this.bellPivot.add(clapper);
    this.group.add(this.bellPivot);

    // Fallen roof slabs and rubble.
    for (let i = 0; i < 7; i++) {
      const a = hash1(i * 7 + 1) * TAU;
      const r = 2 + hash1(i * 5 + 4) * 4.5;
      const x = cx + Math.cos(a) * r;
      const z = cz + Math.sin(a) * r;
      this.stone.add(wornRock(750 + i, 0, 0.38), PAL.stone, {
        matrix: trs(x, this.ground(x, z) + 0.18, z, hash1(i) * TAU, 0, 0.15, 0.4 + hash1(i + 3) * 0.7, 0.18, 0.35 + hash1(i + 9) * 0.5),
        variation: 0.12,
        painter: this.mossPaint,
      });
    }

    // Silk at the entrance.
    this.clothSpecs.push(
      { x: cx - 5.2, y: cy + 3.85, z: cz - 2.7, yaw: 0.15, width: 0.72, length: 2.8, top: 0x8a3d50, bottom: 0x4a2535, phase: 1.8 },
      { x: cx - 5.2, y: cy + 3.75, z: cz + 2.7, yaw: -0.15, width: 0.55, length: 2.3, top: PAL.gold, bottom: 0xa66c2d, phase: 3.9 },
    );
  }

  private buildBridge(): void {
    const cx = 20.3;
    const cz = 23.4;
    const yaw = -Math.atan2(3, 5);
    const dirX = Math.cos(yaw);
    const dirZ = -Math.sin(yaw);
    const endL = { x: cx - dirX * 3.6, z: cz - dirZ * 3.6 };
    const endR = { x: cx + dirX * 3.6, z: cz + dirZ * 3.6 };
    const deckY = Math.max(this.ground(endL.x, endL.z), this.ground(endR.x, endR.z)) + 0.48;
    const base = trs(cx, deckY, cz, yaw);

    // Deck and approach slabs.
    this.stone.add(new THREE.BoxGeometry(7.4, 0.42, 4.3), PAL.stoneWarm, {
      matrix: base.clone().multiply(trs(0, -0.21, 0)),
      variation: 0.08,
      painter: this.mossPaint,
    });
    for (let i = 0; i < 2; i++) {
      this.stone.add(new THREE.BoxGeometry(0.8, 0.18, 3.5), PAL.stone, {
        matrix: base.clone().multiply(trs(-4.0 - i * 0.6, -0.48 - i * 0.14, 0)),
        variation: 0.09,
        painter: this.mossPaint,
      });
      this.stone.add(new THREE.BoxGeometry(0.8, 0.18, 3.5), PAL.stone, {
        matrix: base.clone().multiply(trs(4.0 + i * 0.6, -0.48 - i * 0.14, 0)),
        variation: 0.09,
        painter: this.mossPaint,
      });
    }

    // Low parapets, deliberately broken.
    for (const side of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        if ((i === 1 || i === 3) && side === 1) continue;
        this.stone.add(new THREE.BoxGeometry(1.1, 0.62, 0.32), PAL.stone, {
          matrix: base.clone().multiply(trs(-2.7 + i * 1.35, 0.34, side * 1.95, 0, 0, (hash1(i + side) - 0.5) * 0.025)),
          variation: 0.1,
          painter: this.mossPaint,
        });
      }
      for (const end of [-3.9, 3.9]) {
        this.stone.add(new THREE.BoxGeometry(0.45, 1.25, 0.45), PAL.stoneWarm, {
          matrix: base.clone().multiply(trs(end, 0.6, side * 1.95)),
          variation: 0.1,
          painter: this.mossPaint,
        });
        this.gold.add(new THREE.SphereGeometry(0.09, 5, 4), PAL.goldBright, {
          matrix: base.clone().multiply(trs(end, 1.28, side * 1.95)),
          variation: 0.1,
        });
      }
    }

    // The arch under the deck.
    const archCenter = base.clone().multiply(trs(0, -2.15, 0));
    this.addArcRing(archCenter, 1.65, 2.0, 3.9, 10, 801, [4]);
    for (const x of [-2.15, 2.15]) {
      this.stone.add(wornRock(820 + Math.round(x), 1, 0.36), PAL.stone, {
        matrix: base.clone().multiply(trs(x, -1.55, 0, 0.2, 0, 0, 0.9, 1.7, 1.6)),
        variation: 0.12,
        painter: this.mossPaint,
      });
    }

    this.clothSpecs.push(
      { x: cx - 3.9 * dirX, y: deckY + 1.5, z: cz - 3.9 * dirZ, yaw, width: 0.38, length: 1.5, top: PAL.aether, bottom: PAL.aetherDeep, phase: 0.7 },
      { x: cx + 3.9 * dirX, y: deckY + 1.5, z: cz + 3.9 * dirZ, yaw: yaw + Math.PI, width: 0.38, length: 1.5, top: PAL.gold, bottom: PAL.goldDeep, phase: 2.2 },
    );
  }

  private buildWaymarkers(): void {
    const markers = [
      { x: -7.4, z: 19.2, h: 2.35, seed: 901, yaw: 0.4 },
      { x: -6.8, z: -28.6, h: 3.0, seed: 907, yaw: -0.8 },
      { x: 4.4, z: -57.5, h: 2.8, seed: 911, yaw: 0.1 },
      { x: 40.3, z: -4.0, h: 2.2, seed: 919, yaw: 1.3 },
    ];
    for (const m of markers) {
      const y = this.ground(m.x, m.z);
      const base = trs(m.x, y, m.z, m.yaw);
      this.stone.add(new THREE.CylinderGeometry(0.32, 0.62, m.h, 5, 3), PAL.stoneWarm, {
        matrix: base.clone().multiply(trs(0, m.h * 0.5, 0, 0, 0.035, -0.02)),
        variation: 0.1,
        painter: this.mossPaint,
      });
      this.stone.add(new THREE.BoxGeometry(0.9, 0.25, 0.9), PAL.stone, {
        matrix: base.clone().multiply(trs(0, 0.1, 0, 0.2)),
        variation: 0.09,
        painter: this.mossPaint,
      });
      // A worn gold ring and a sigil on the face.
      this.gold.add(new THREE.TorusGeometry(0.22, 0.025, 3, 14), PAL.goldDeep, {
        matrix: base.clone().multiply(trs(0, m.h * 0.66, 0.31, 0, 0, 0)),
        variation: 0.08,
      });
      this.gold.add(new THREE.BoxGeometry(0.025, 0.52, 0.035), PAL.goldDeep, {
        matrix: base.clone().multiply(trs(0, m.h * 0.52, 0.33, 0, 0, 0.25)),
        variation: 0.08,
      });
      this.gold.add(new THREE.BoxGeometry(0.36, 0.025, 0.035), PAL.goldDeep, {
        matrix: base.clone().multiply(trs(0, m.h * 0.78, 0.33, 0, 0, 0.25)),
        variation: 0.08,
      });
    }
  }

  private buildFreestandingArches(): void {
    const arches = [
      { x: -28.4, z: -3.4, yaw: 1.0, r: 1.45, seed: 950 },
      { x: 23.4, z: 33.0, yaw: 0.2, r: 1.05, seed: 957 },
    ];
    for (const a of arches) {
      const y = this.ground(a.x, a.z);
      const base = trs(a.x, y, a.z, a.yaw);
      this.stone.add(new THREE.BoxGeometry(0.65, 2.6, 0.8), PAL.stone, {
        matrix: base.clone().multiply(trs(-a.r, 1.3, 0)),
        variation: 0.1,
        painter: this.mossPaint,
      });
      this.stone.add(new THREE.BoxGeometry(0.65, 2.1, 0.8), PAL.stone, {
        matrix: base.clone().multiply(trs(a.r, 1.05, 0, 0, 0, -0.02)),
        variation: 0.1,
        painter: this.mossPaint,
      });
      this.addArcRing(base.clone().multiply(trs(0, 2.55, 0)), a.r * 0.84, a.r * 1.12, 0.75, 7, a.seed, [3]);
      this.stone.add(new THREE.BoxGeometry(1.0, 0.35, 1.0), PAL.stoneWarm, {
        matrix: base.clone().multiply(trs(-a.r, 0.15, 0)),
        variation: 0.09,
        painter: this.mossPaint,
      });
    }
  }

  /**
   * The Pale Steppe's stone ring (#20): sixteen weathered slabs with a gap
   * toward the road from the valley, two trilithons, two fallen stones, a
   * leaning gold-banded monolith at the centre and an outer scatter.
   */
  private buildSteppeStones(): void {
    const { x: cx, z: cz } = SITES.steppeStones;
    const cy = this.ground(cx, cz);
    const rnd = mulberry32(4711);
    const ring = 11;
    const count = 16;
    const angleOf = (i: number): number => (i / count) * TAU + 0.07;
    const heights: number[] = [];
    for (let i = 0; i < count; i++) {
      const a = angleOf(i);
      const x = cx + Math.cos(a) * ring;
      const z = cz + Math.sin(a) * ring;
      const y = this.ground(x, z);
      const h = 3.1 + rnd() * 1.8;
      heights.push(h);
      // The gap faces west, toward the road from the valley.
      if (i === 8) continue;
      if (i === 3 || i === 12) {
        this.stone.add(wornRock(4720 + i, 0, 0.18), PAL.stone, {
          matrix: trs(x, y + 0.45, z, a + 1.1, 0, 1.45, 0.95, h * 0.52, 0.5),
          variation: 0.12,
          painter: this.mossPaint,
        });
        continue;
      }
      const lean = (rnd() - 0.5) * 0.09;
      // Faceted slabs (detail 0): broad face to the centre, thin edge on.
      this.stone.add(wornRock(4720 + i, 0, 0.14), PAL.stone, {
        matrix: trs(x, y + h * 0.26, z, -a + Math.PI / 2, lean, (rnd() - 0.5) * 0.06, 1.05 + rnd() * 0.35, h * 0.74, 0.36 + rnd() * 0.1),
        variation: 0.13,
        painter: this.mossPaint,
      });
    }
    // Trilithons: lintels across (1, 2) and (14, 15).
    for (const [i, j] of [
      [1, 2],
      [14, 15],
    ]) {
      const a = angleOf(i);
      const b = angleOf(j);
      const ax = cx + Math.cos(a) * ring;
      const az = cz + Math.sin(a) * ring;
      const bx = cx + Math.cos(b) * ring;
      const bz = cz + Math.sin(b) * ring;
      const top = Math.min(this.ground(ax, az) + heights[i], this.ground(bx, bz) + heights[j]) * 0.5 + Math.max(this.ground(ax, az) + heights[i], this.ground(bx, bz) + heights[j]) * 0.5;
      const span = Math.hypot(bx - ax, bz - az);
      this.stone.add(new THREE.BoxGeometry(span + 1.6, 0.85, 1.0), PAL.stoneWarm, {
        matrix: trs((ax + bx) / 2, top + 0.05, (az + bz) / 2, Math.atan2(-(bz - az), bx - ax), 0, (rnd() - 0.5) * 0.04),
        variation: 0.1,
        painter: this.mossPaint,
      });
    }
    // The leaning heart stone, banded in gold, on a low altar.
    this.stone.add(new THREE.CylinderGeometry(2.6, 3.0, 0.5, 9), PAL.stoneWarm, {
      matrix: trs(cx, cy + 0.12, cz, 0.3),
      variation: 0.08,
      painter: this.mossPaint,
    });
    this.stone.add(wornRock(4799, 0, 0.12), PAL.stoneWarm, {
      matrix: trs(cx, cy + 3.6, cz, 0.6, 0.07, -0.05, 1.15, 3.9, 0.7),
      variation: 0.1,
      painter: this.mossPaint,
    });
    for (const [y, r] of [
      [2.4, 1.02],
      [4.9, 0.86],
    ]) {
      this.gold.add(new THREE.TorusGeometry(r, 0.06, 4, 18), PAL.gold, {
        matrix: trs(cx + 0.26 * (y / 4.9), cy + y, cz - 0.17 * (y / 4.9), 0, Math.PI / 2 + 0.07, -0.05),
        variation: 0.06,
      });
    }
    // Outer scatter: small stones and a broken outlier.
    for (let i = 0; i < 9; i++) {
      const a = rnd() * TAU;
      const d = 15 + rnd() * 4;
      const x = cx + Math.cos(a) * d;
      const z = cz + Math.sin(a) * d;
      const s = 0.5 + rnd() * 0.6;
      this.stone.add(wornRock(4740 + i, 1, 0.3), PAL.stone, {
        matrix: trs(x, this.ground(x, z) + s * 0.4, z, rnd() * TAU, 0, 0, s * 1.2, s, s),
        variation: 0.12,
        painter: this.mossPaint,
      });
    }
  }

  /**
   * Glasswater's broken aqueduct (#20): an arcade striding down from the
   * north-east bank and ending over the lake, its last spans fallen into the
   * shallows, "where the aqueduct drank the sky".
   */
  private buildAqueduct(): void {
    const { x: ox, z: oz } = MOVED.glasswater;
    const ax = 34 + ox;
    const az = -246 + oz;
    const bx = -26 + ox;
    const bz = -214 + oz;
    const piers = 10;
    const dx = (bx - ax) / (piers - 1);
    const dz = (bz - az) / (piers - 1);
    const span = Math.hypot(dx, dz);
    const yaw = Math.atan2(-dz, dx);
    const deck = LAKE.level + 8.6;
    const rIn = (span - 1.4) / 2;
    const rOut = rIn + 0.75;
    const spring = deck - 0.7 - rOut;
    const rnd = mulberry32(5150);
    for (let i = 0; i < piers; i++) {
      const x = ax + dx * i;
      const z = az + dz * i;
      const g = Math.min(this.ground(x, z), LAKE.level - 0.4);
      const last = i === piers - 1;
      // The last pier stands snapped off at half height, leaning toward the lake.
      const top = last ? spring - 1.6 : spring;
      const h = top - g + 0.6;
      this.stone.add(new THREE.BoxGeometry(1.4, h, 1.9), PAL.stoneWarm, {
        matrix: trs(x, g - 0.6 + h / 2, z, yaw, last ? 0.07 : 0, last ? -0.05 : 0),
        variation: 0.1,
        painter: this.mossPaint,
      });
      // Footing and impost.
      this.stone.add(new THREE.BoxGeometry(2.0, 0.6, 2.4), PAL.stone, {
        matrix: trs(x, g + 0.1, z, yaw),
        variation: 0.1,
        painter: this.mossPaint,
      });
      if (!last) {
        this.stone.add(new THREE.BoxGeometry(1.7, 0.32, 2.1), PAL.stoneLight, {
          matrix: trs(x, spring + 0.05, z, yaw),
          variation: 0.08,
          painter: this.mossPaint,
        });
      }
      if (i === piers - 1) continue;
      // Span i → i + 1: the last one has fallen, the one before is cracked open.
      const broken = i === piers - 2;
      const cracked = i === piers - 3;
      const mx = x + dx / 2;
      const mz = z + dz / 2;
      if (broken) continue;
      this.addArcRing(trs(mx, spring + 0.2, mz, yaw), rIn, rOut, 1.8, 7, 5160 + i * 9, cracked ? [5, 6] : []);
      // Deck and the channel's low walls.
      const deckLength = cracked ? span * 0.55 : span + 0.02;
      const shift = cracked ? -span * 0.22 : 0;
      const sx = mx + (dx / span) * shift;
      const sz = mz + (dz / span) * shift;
      this.stone.add(new THREE.BoxGeometry(deckLength, 0.7, 2.2), PAL.stoneWarm, {
        matrix: trs(sx, deck - 0.35, sz, yaw),
        variation: 0.1,
        painter: this.mossPaint,
      });
      for (const side of [-1, 1]) {
        const ox = Math.sin(yaw) * 0.95 * side;
        const oz = Math.cos(yaw) * 0.95 * side;
        this.stone.add(new THREE.BoxGeometry(deckLength * (0.96 - rnd() * 0.12), 0.55, 0.3), PAL.stone, {
          matrix: trs(sx + ox, deck + 0.27, sz + oz, yaw),
          variation: 0.1,
          painter: this.mossPaint,
        });
      }
    }
    // The fallen spans: arch blocks and deck slabs tumbled into the shallows.
    const fx = ax + dx * (piers - 1.5);
    const fz = az + dz * (piers - 1.5);
    for (let k = 0; k < 9; k++) {
      const x = fx + (rnd() - 0.5) * 7;
      const z = fz + (rnd() - 0.5) * 6;
      const y = Math.min(this.ground(x, z), LAKE.level - 0.3);
      if (k < 3) {
        this.stone.add(new THREE.BoxGeometry(2.4 + rnd() * 1.5, 0.7, 2.1), PAL.stoneWarm, {
          matrix: trs(x, y + 0.2, z, rnd() * TAU, (rnd() - 0.5) * 0.6, (rnd() - 0.5) * 0.5),
          variation: 0.1,
          painter: this.mossPaint,
        });
      } else {
        const s = 0.6 + rnd() * 0.5;
        this.stone.add(new THREE.BoxGeometry(0.9 * s, 0.75 * s, 1.6 * s), PAL.stoneWarm, {
          matrix: trs(x, y + 0.2, z, rnd() * TAU, rnd() * TAU, rnd() * TAU),
          variation: 0.12,
          painter: this.mossPaint,
        });
      }
    }
  }

  private buildStatues(): void {
    this.addStatue(26.0, 36.2, 2.5, 0.98, 1001, false);
    this.addStatue(39.0, -27.5, 0.2, 0.9, 1009, true);
  }

  private addStatue(
    x: number,
    z: number,
    yaw: number,
    scale: number,
    seed: number,
    brokenArm: boolean,
  ): void {
    const y = this.ground(x, z);
    const base = trs(x, y, z, yaw, 0, 0, scale, scale, scale);
    const local = (lx: number, ly: number, lz: number, ry = 0, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1): THREE.Matrix4 =>
      base.clone().multiply(trs(lx, ly, lz, ry, rx, rz, sx, sy, sz));
    this.stone.add(new THREE.BoxGeometry(1.65, 0.36, 1.3), PAL.stoneWarm, {
      matrix: local(0, 0.18, 0),
      variation: 0.08,
      painter: this.mossPaint,
    });
    this.stone.add(new THREE.CylinderGeometry(0.5, 0.7, 0.28, 8), PAL.stone, {
      matrix: local(0, 0.48, 0),
      variation: 0.08,
      painter: this.mossPaint,
    });
    const robeProfile = [
      new THREE.Vector2(0.06, 0.5),
      new THREE.Vector2(0.4, 0.54),
      new THREE.Vector2(0.48, 0.9),
      new THREE.Vector2(0.35, 1.38),
      new THREE.Vector2(0.3, 1.64),
      new THREE.Vector2(0.36, 1.86),
      new THREE.Vector2(0.18, 1.98),
      new THREE.Vector2(0.02, 2.0),
    ];
    this.stone.add(new THREE.LatheGeometry(robeProfile, 9), PAL.stoneLight, {
      matrix: local(0, 0, 0, 0.2),
      variation: 0.08,
      bakeLight: 0.09,
      painter: this.mossPaint,
    });
    // shoulders and head
    this.stone.add(new THREE.SphereGeometry(0.2, 7, 5), PAL.stoneLight, {
      matrix: local(0, 2.14, 0, 0, 0, 0, 0.88, 1.12, 0.9),
      variation: 0.08,
    });
    this.stone.add(new THREE.ConeGeometry(0.26, 0.52, 7), PAL.stoneWarm, {
      matrix: local(0, 2.29, 0, 0, 0.05, 0.02),
      variation: 0.08,
    });
    this.gold.add(new THREE.TorusGeometry(0.19, 0.018, 3, 16), PAL.goldDeep, {
      matrix: local(0, 2.19, 0, 0, Math.PI / 2, 0),
      variation: 0.05,
    });
    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.3, 1.82, 0),
      new THREE.Vector3(0.46, 1.66, 0.16),
      new THREE.Vector3(0.52, 1.42, 0.3),
    ]);
    this.stone.add(taperedLimbGeometry(armCurve, 0.1, 0.055, 5, 5), PAL.stoneLight, {
      matrix: base,
      variation: 0.08,
    });
    if (!brokenArm) {
      const staffCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.6, 0.3, 0.24),
        new THREE.Vector3(0.62, 1.5, 0.28),
        new THREE.Vector3(0.55, 2.8, 0.22),
      ]);
      this.stone.add(taperedLimbGeometry(staffCurve, 0.055, 0.035, 6, 5), PAL.goldDeep, {
        matrix: base,
        variation: 0.08,
      });
      this.gold.add(new THREE.TorusGeometry(0.16, 0.025, 3, 12), PAL.gold, {
        matrix: local(0.55, 2.85, 0.22, 0, Math.PI / 2, 0),
        variation: 0.05,
      });
    } else {
      // A severed forearm lying at the foot of the plinth.
      this.stone.add(new THREE.CylinderGeometry(0.07, 0.09, 0.7, 5), PAL.stoneLight, {
        matrix: local(0.9, 0.6, -0.7, 0.7, 0, 1.2),
        variation: 0.1,
      });
    }
    // Ivy gathering on the plinth.
    for (let i = 0; i < 4; i++) {
      const a = hash1(seed + i) * TAU;
      this.stone.add(wornRock(seed + i * 5, 0, 0.45), PAL.moss, {
        matrix: local(Math.cos(a) * 0.7, 0.42 + hash1(i) * 0.3, Math.sin(a) * 0.58, a, 0, 0, 0.3, 0.18, 0.25),
        variation: 0.1,
      });
    }
  }

  private buildRubble(): void {
    const rnd = mulberry32(6611);
    const sites = [
      { x: -12.4, z: -45.8, r: 7 },
      { x: 31, z: 30, r: 8 },
      { x: 20.3, z: 23.4, r: 5 },
      { x: -36, z: -9, r: 8 },
    ];
    for (let i = 0; i < 44; i++) {
      const s = sites[Math.floor(rnd() * sites.length)];
      const a = rnd() * TAU;
      const r = Math.sqrt(rnd()) * s.r;
      const x = s.x + Math.cos(a) * r;
      const z = s.z + Math.sin(a) * r;
      if (this.terrain.pathEdge(x, z) < -0.2) continue;
      if (this.terrain.waterMask(x, z, 0.4) > 0.02) continue;
      const y = this.ground(x, z);
      const sc = 0.16 + rnd() * 0.48;
      this.stone.add(wornRock(1100 + i, 0, 0.45), i % 5 === 0 ? PAL.stoneWarm : PAL.stone, {
        matrix: trs(x, y + sc * 0.24, z, rnd() * TAU, 0, 0, sc * (1.1 + rnd() * 0.5), sc * 0.5, sc),
        variation: 0.13,
        painter: this.mossPaint,
      });
    }
  }

  private buildCloth(): void {
    for (const spec of this.clothSpecs) {
      this.cloth.add({
        x: spec.x,
        y: spec.y,
        z: spec.z,
        yaw: spec.yaw,
        width: spec.width,
        length: spec.length,
        top: spec.top,
        bottom: spec.bottom,
        phase: spec.phase,
      });
    }
    this.group.add(this.cloth.build());
  }

  private buildMeshes(): void {
    const stoneMesh = new THREE.Mesh(this.stone.build(), createStoneMaterial());
    seatFoot(stoneMesh.geometry, null, (x, z) => this.terrain.heightAt(x, z));
    stoneMesh.castShadow = true;
    stoneMesh.receiveShadow = true;
    this.group.add(stoneMesh);

    const goldMat = createGoldMaterial(0.34);
    const goldMesh = new THREE.Mesh(this.gold.build(), goldMat);
    goldMesh.castShadow = false;
    goldMesh.receiveShadow = true;
    this.group.add(goldMesh);
  }

  update(elapsed: number): void {
    this.cloth.update(elapsed);
    this.bellPivot.rotation.z = Math.sin(elapsed * 0.63 + 1.1) * 0.028;
    this.bellPivot.rotation.x = Math.cos(elapsed * 0.51 + 0.4) * 0.018;
    if (this.bellMesh) {
      this.bellMesh.rotation.y = Math.sin(elapsed * 0.19) * 0.12;
    }
  }
}
