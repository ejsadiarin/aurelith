import { leafyKit } from '../foliage';
import * as THREE from 'three';
import { mulberry32 } from '../noise';
import { CREASE, roundSoup, seatFoot, soften } from '../softShade';
import { decodeKit, KIT_PATH, RAMP_BARK, RAMP_FOLIAGE, RAMP_STONE, type KitAsset, type KitKind } from './kitFormat';

/**
 * The nature kit (#20) as GPU-ready geometry: every asset's LODs as
 * non-indexed `position` + `aPaint` geometries (see kitFormat.ts), grouped by
 * family (`tree-3` ← `tree-3-a`, `tree-3-b`, …).
 *
 * `load()` reads the baked KayKit kit; without `public/assets` it falls back
 * to procedural stand-ins with the same families, so the world still grows.
 * Mushrooms are always procedural (the kit has none).
 */

export interface KitModel {
  asset: KitAsset;
  /** LOD0, LOD1, LOD2 (and, for trees, a stump; for rocks, rubble). */
  lods: THREE.BufferGeometry[];
  /** CPU copy of LOD0 for slicing (positions, paint). */
  positions: Float32Array;
  paint: Uint8Array;
}

export class NatureKit {
  readonly models: KitModel[] = [];
  readonly families = new Map<string, KitModel[]>();
  readonly source: 'kaykit' | 'procedural';

  private constructor(source: 'kaykit' | 'procedural') {
    this.source = source;
  }

  static async load(base: string): Promise<NatureKit> {
    try {
      const response = await fetch(`${base}${KIT_PATH}`);
      if (!response.ok) throw new Error(String(response.status));
      const data = decodeKit(await response.arrayBuffer());
      const kit = new NatureKit('kaykit');
      for (const asset of data.header.assets) {
        // Up close, crowns, hedges and rocks are rounded; bark and far models are only shaded soft.
        const near = asset.lods.map((lod, i) => rounded(data.positions, data.paint, lod.start, lod.count, i === 0));
        const lods = near.map((l) => geometryOf(l.positions, l.paint, 0, l.positions.length / 3));
        kit.add({
          asset,
          lods,
          positions: near[0].positions,
          paint: near[0].paint,
        });
      }
      kit.addProcedural(true);
      return kit;
    } catch {
      const kit = new NatureKit('procedural');
      kit.addProcedural(false);
      return kit;
    }
  }

  /** Procedural kit only (tests, no assets). */
  static procedural(): NatureKit {
    const kit = new NatureKit('procedural');
    kit.addProcedural(false);
    return kit;
  }

  /** A member of a family, chosen by a stable 0–1023 pick. */
  pick(family: string, pick: number): KitModel | null {
    const list = this.families.get(family) ?? this.families.get(fallbackFamily(family));
    return list && list.length > 0 ? list[pick % list.length] : null;
  }

  dispose(): void {
    for (const model of this.models) for (const g of model.lods) g.dispose();
  }

  private add(model: KitModel): void {
    const { id, kind } = model.asset;
    if ((kind === 'tree' || kind === 'bush') && !/bare|mushroom/.test(id)) {
      const counts = kind === 'tree' ? [440, 130, 0] : [90, 30, 0];
      const sizes = [0.125, 0.21, 0];
      model.lods = model.lods.map((g, i) => (counts[i] > 0 ? leafyKit(g, counts[i], kind === 'bush' ? sizes[i] * 1.7 : sizes[i], 40 + this.models.length * 3 + i) : g));
    }
    this.models.push(model);
    const family = model.asset.id.replace(/-[a-z]$/, '');
    let list = this.families.get(family);
    if (!list) this.families.set(family, (list = []));
    list.push(model);
  }

  private addProcedural(mushroomsOnly: boolean): void {
    const rnd = mulberry32(2026);
    const make = (id: string, kind: KitKind, build: (b: PaintBuilder) => void): void => {
      const b = new PaintBuilder();
      build(b);
      const { positions, paint, height, radius } = b.finish();
      const lod = geometryOf(positions, paint, 0, positions.length / 3);
      this.add({ asset: { id, kind, height, radius, lods: [] }, lods: [lod, lod, lod], positions, paint });
    };
    for (let i = 0; i < 3; i++) {
      make(`mushroom-${'abc'[i]}`, 'bush', (b) => {
        const caps = 1 + i;
        for (let k = 0; k < caps; k++) {
          const a = rnd() * Math.PI * 2;
          const d = k === 0 ? 0 : 0.18 + rnd() * 0.16;
          const h = 0.18 + rnd() * 0.28;
          b.cylinder(Math.cos(a) * d, Math.sin(a) * d, 0.035, 0.05, h, 5, RAMP_BARK, 0.15, 0);
          b.cone(Math.cos(a) * d, h, Math.sin(a) * d, 0.12 + rnd() * 0.1, 0.1, 7, RAMP_FOLIAGE, 0.35, 0.1);
        }
      });
    }
    if (mushroomsOnly) return;
    // Stand-ins for the KayKit families: same names, simple faceted shapes.
    const trees: Array<[string, number, number, number]> = [
      ['tree-1', 6, 1.4, 3],
      ['tree-2', 7.5, 1.2, 4],
      ['tree-3', 5, 2.2, 2],
      ['tree-4', 6.5, 2.4, 1],
    ];
    for (const [family, height, crown, tiers] of trees) {
      for (const letter of 'ab') {
        make(`${family}-${letter}`, 'tree', (b) => {
          const trunk = height * (family === 'tree-4' ? 0.7 : 0.45);
          b.cylinder(0, 0, 0.22, 0.32, trunk, 6, RAMP_BARK, 0.45, 0.1);
          for (let t = 0; t < tiers; t++) {
            const y = trunk * 0.8 + (t * (height - trunk)) / Math.max(1, tiers);
            const r = crown * (1 - t * 0.22) * (0.9 + rnd() * 0.2);
            if (family === 'tree-1') b.cone(0, y, 0, r, (height - trunk) / tiers + 0.6, 7, RAMP_FOLIAGE, 0.3 + t * 0.1, 1);
            else b.blob(0, y + r * 0.4, 0, r, family === 'tree-4' ? 0.45 : 0.8, RAMP_FOLIAGE, 0.25 + t * 0.12, rnd);
          }
        });
      }
    }
    for (const family of ['tree-bare-1', 'tree-bare-2']) {
      make(`${family}-a`, 'tree', (b) => {
        b.cylinder(0, 0, 0.16, 0.26, 4.2, 5, RAMP_BARK, 0.5, 0.2);
        b.cylinder(0.3, 0, 0.06, 0.1, 2.6, 4, RAMP_BARK, 0.6, 0.3);
      });
    }
    for (const family of ['bush-1', 'bush-2', 'bush-3', 'bush-4']) {
      make(`${family}-a`, 'bush', (b) => b.blob(0, 0.35, 0, 0.55, 0.7, RAMP_FOLIAGE, 0.35, rnd));
    }
    for (const family of ['rock-1', 'rock-2', 'rock-3']) {
      for (const letter of 'ab') make(`${family}-${letter}`, 'rock', (b) => b.blob(0, 0.45, 0, 0.8, 0.6, RAMP_STONE, 0.4, rnd));
    }
  }
}

/** The procedural kit only has a few families; map the rest onto them. */
function fallbackFamily(family: string): string {
  if (family.startsWith('tree-bare')) return 'tree-bare-1';
  if (family.startsWith('bush')) return 'bush-1';
  if (family.startsWith('rock')) return 'rock-1';
  return 'tree-3';
}

function rounded(positions: Float32Array, paint: Uint8Array, start: number, count: number, round: boolean): { positions: Float32Array; paint: Uint8Array } {
  const P = positions.slice(start * 3, (start + count) * 3);
  const A = paint.slice(start * 4, (start + count) * 4);
  if (!round) return { positions: P, paint: A };
  const isBark = (t: number): boolean => A[t * 12 + 1] >= 64 && A[t * 12 + 1] < 192;
  const out = roundSoup(P, 0.8, (t) => !isBark(t));
  const mixed = new Uint8Array((out.carry.length / 2) * 4);
  for (let i = 0; i < mixed.length; i++) {
    const v = i >> 2;
    mixed[i] = (A[out.carry[v * 2] * 4 + (i & 3)] + A[out.carry[v * 2 + 1] * 4 + (i & 3)]) >> 1;
  }
  return { positions: out.positions, paint: mixed };
}

function geometryOf(positions: Float32Array, paint: Uint8Array, start: number, count: number): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(positions.slice(start * 3, (start + count) * 3), 3));
  const own = paint.slice(start * 4, (start + count) * 4);
  soften(g, { crease: CREASE.rock, paint: own });
  seatFoot(g, null, () => 0);
  g.setAttribute('aPaint', new THREE.BufferAttribute(own, 4, true));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

/** Faceted procedural shapes with kit paint (for the no-assets fallback). */
class PaintBuilder {
  private readonly pos: number[] = [];
  private readonly paint: number[] = [];

  private tri(a: number[], b: number[], c: number[], ramp: number, shade: number, sway: number): void {
    for (const p of [a, b, c]) {
      this.pos.push(p[0], p[1], p[2]);
      this.paint.push(Math.round(Math.min(1, Math.max(0, shade)) * 255), ramp, Math.round(Math.min(1, sway * Math.max(0, p[1]) / 6) * 255), 255);
    }
  }

  cylinder(x: number, z: number, top: number, bottom: number, height: number, sides: number, ramp: number, shade: number, sway: number): void {
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2;
      const a1 = ((i + 1) / sides) * Math.PI * 2;
      const b0 = [x + Math.cos(a0) * bottom, 0, z + Math.sin(a0) * bottom];
      const b1 = [x + Math.cos(a1) * bottom, 0, z + Math.sin(a1) * bottom];
      const t0 = [x + Math.cos(a0) * top, height, z + Math.sin(a0) * top];
      const t1 = [x + Math.cos(a1) * top, height, z + Math.sin(a1) * top];
      this.tri(b0, t1, b1, ramp, shade + (i % 2) * 0.08, sway);
      this.tri(b0, t0, t1, ramp, shade + (i % 2) * 0.08, sway);
      this.tri([x, height, z], t1, t0, ramp, shade - 0.1, sway);
    }
  }

  cone(x: number, y: number, z: number, radius: number, height: number, sides: number, ramp: number, shade: number, sway: number): void {
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2;
      const a1 = ((i + 1) / sides) * Math.PI * 2;
      const p0 = [x + Math.cos(a0) * radius, y, z + Math.sin(a0) * radius];
      const p1 = [x + Math.cos(a1) * radius, y, z + Math.sin(a1) * radius];
      this.tri(p0, [x, y + height, z], p1, ramp, shade + (i % 2) * 0.1, sway);
      this.tri(p1, [x, y, z], p0, ramp, shade + 0.3, sway);
    }
  }

  /** A lumpy icosahedron, squashed vertically by `squash`. */
  blob(x: number, y: number, z: number, radius: number, squash: number, ramp: number, shade: number, rnd: () => number): void {
    const g = new THREE.IcosahedronGeometry(radius, 0).toNonIndexed();
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    const jitter = new Map<string, number>();
    const v: number[][] = [];
    for (let i = 0; i < p.count; i++) {
      const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
      let j = jitter.get(key);
      if (j === undefined) jitter.set(key, (j = 0.82 + rnd() * 0.32));
      v.push([x + p.getX(i) * j, Math.max(0, y + p.getY(i) * j * squash), z + p.getZ(i) * j]);
    }
    for (let i = 0; i < v.length; i += 3) this.tri(v[i], v[i + 1], v[i + 2], ramp, shade + (v[i][1] < y ? 0.25 : 0), 1);
    g.dispose();
  }

  finish(): { positions: Float32Array; paint: Uint8Array; height: number; radius: number } {
    let height = 0;
    let radius = 0;
    for (let i = 0; i < this.pos.length; i += 3) {
      height = Math.max(height, this.pos[i + 1]);
      radius = Math.max(radius, Math.hypot(this.pos[i], this.pos[i + 2]));
    }
    return { positions: new Float32Array(this.pos), paint: new Uint8Array(this.paint), height, radius };
  }
}
