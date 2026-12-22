import { withLeaves } from '../foliage';
import * as THREE from 'three';
import { LAYER, type Physics, type Rapier } from '../../physics/Physics';
import type { Interior, SliceField } from '../../destruction/SliceField';
import type { Soup } from '../../destruction/Slicer';
import type { WindUniforms } from '../materials';
import { PAL } from '../palette';
import type { RegionId } from '../regions';
import { RAMP_BARK, RAMP_FOLIAGE } from './kitFormat';
import type { KitModel, NatureKit } from './NatureKit';
import type { Placement, ScatterKind } from './rules';

/**
 * The scattered landscape (#20): every tree, bush, rock and mushroom from
 * `rules.ts`, drawn as one `InstancedMesh` per geometry (model × LOD, plus
 * the stump) and repainted in the ART_BIBLE palette by one shared material.
 * (A `BatchedMesh` was tried first: ANGLE on D3D12 has no multi-draw, so it
 * issued one draw per instance, ~2.4 ms at the start view.)
 *
 * - LOD: a slice of instances is re-ranked every frame by camera distance
 *   (LOD0 → LOD1 → LOD2 proxy → hidden for small things far away); a change
 *   swap-removes the instance from one bucket and appends it to another.
 *   LOD2 buckets cast no shadows (they lie far beyond the shadow range).
 * - Destruction: trees and big rocks are #21/#22 slice sources (Cleave cuts
 *   them, blasts fell trees and shatter rocks); bushes and mushrooms burst.
 *   Damage arrives through `ScatterDamage` from `Destruction`.
 * - Persistence: broken placements' ids are saved; on load a felled tree is
 *   a stump and a broken rock or bush is gone.
 */

/** Per-region tints: foliage for plants, stone for rocks (sRGB hex). */
const TINTS: Record<RegionId, { foliage: number[]; stone: number[] }> = {
  'halo-fields': { foliage: [0x7fa046, 0x93ab4a, 0x6c9a48, 0xe3a7b4], stone: [0xd0bc99, 0xc4ad8b] },
  'sundered-spires': { foliage: [0x8c9a52, 0xa29a4e], stone: [0xc9a98a, 0xb39578] },
  whisperwood: { foliage: [0x4f7d3f, 0x5f8a3c, 0x3f6e45, 0x6b8f3a, 0xc9a43b], stone: [0x8f938c, 0x9d958c] },
  glasswater: { foliage: [0x8fae6a, 0xa7b86c, 0x7c9f63], stone: [0xa7a59b, 0x9e988d] },
  'pale-steppe': { foliage: [0x9c9a4a, 0xb5a14d, 0x8f9a4f], stone: [0xc8b89a, 0xb9ab92] },
  emberwick: { foliage: [0xd08a3a, 0xc4652f, 0xe0b24a, 0x8fa04a, 0xb8a04a], stone: [0xc9a98a] },
  mountains: { foliage: [0x4f7a54, 0x5f7f4a], stone: [0x9a9487, 0x9b9285, 0xa7a091] },
};

const MUSHROOM_TINTS = [0xd8573f, 0xe8c27a, 0xf1e2c4, 0xc2703f];

/** Damage needed to break, matching the valley's props (tree 34, boulder 56); see `hpOf`. */
const HP: Record<ScatterKind, number> = { tree: 34, rock: 56, bush: 1, mushroom: 1 };

/** Bigger things hold a little longer: ×1 at scale 1, ×1.8 at scale 3. */
function hpOf(kind: ScatterKind, scale: number): number {
  return HP[kind] * (0.6 + 0.4 * scale);
}

/** LOD distances (m, × sqrt(scale)): LOD0 until near, LOD1 until mid, LOD2 until far, then hidden. */
const LOD: Record<ScatterKind, [number, number, number]> = {
  tree: [34, 95, 420],
  rock: [22, 70, 260],
  bush: [18, 42, 85],
  mushroom: [14, 28, 40],
};

/** Instances re-ranked per frame (a full pass on a camera jump). */
const LOD_SLICE = 2400;
const GRID = 16;
const STUMP = -2;

export interface ScatterHost {
  physics: Physics;
  slices: SliceField;
  heightAt(x: number, z: number): number;
  /** A hit landed (sparks, leaves, sound); `broke` when it gave way. */
  hit(x: number, y: number, z: number, kind: ScatterKind, broke: boolean, color: number): void;
}

/** What `Destruction` calls for every blast, line and cone (#20). */
export interface ScatterDamage {
  damageCircle(x: number, z: number, radius: number, amount: number, heavy: boolean, y: number): number;
  damageSegment(ax: number, az: number, bx: number, bz: number, width: number, amount: number, heavy: boolean): number;
  damageCone(x: number, z: number, fx: number, fz: number, radius: number, amount: number): number;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const _up = new THREE.Vector3(0, 1, 0);
const _q2 = new THREE.Quaternion();
const _e = new THREE.Euler();

/** A stable 0–1 hash of a placement id. */
function hash01(n: number): number {
  let h = Math.imul((n % 0x7fffffff) ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function linear(hex: number): string {
  _c.set(hex);
  return `vec3(${_c.r.toFixed(4)}, ${_c.g.toFixed(4)}, ${_c.b.toFixed(4)})`;
}

/** One material for the whole kit: palette ramps, instance tint, wind sway, back-lit leaves. */
export function natureMaterial(wind: WindUniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.86, metalness: 0, dithering: true });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = wind.uTime;
    shader.uniforms.uWindStrength = wind.uWindStrength;
    shader.vertexShader = `uniform float uTime;\nuniform float uWindStrength;\nattribute vec4 aPaint;\nattribute vec3 aTint;\nvarying vec3 vPaint;\nvarying float vFoliage;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 swayOrigin = instanceMatrix[3].xyz;
      #else
        vec3 swayOrigin = vec3(0.0);
      #endif
      float sphase = uTime * 0.95 + swayOrigin.x * 0.13 + swayOrigin.z * 0.11;
      float sgust = (sin(sphase) * 0.7 + sin(sphase * 1.73 + 1.3) * 0.3) * uWindStrength;
      transformed.x += sgust * aPaint.b * 0.2;
      transformed.z += cos(sphase * 0.81 + 0.4) * aPaint.b * 0.12 * uWindStrength;
      vec3 tintC = aTint;
      float shade = aPaint.r;
      vec3 leafC = mix(tintC * 1.3 + vec3(0.05, 0.045, 0.0), tintC * 0.56 + vec3(0.0, 0.03, 0.045), shade);
      vec3 barkC = mix(${linear(PAL.barkLight)}, ${linear(PAL.barkDeep)}, shade);
      vec3 stoneC = mix(tintC * 1.16, tintC * 0.6 + vec3(0.02, 0.03, 0.06), shade);
      vPaint = aPaint.g < 0.25 ? leafC : aPaint.g < 0.75 ? barkC : stoneC;
      vFoliage = aPaint.g < 0.25 ? 1.0 : 0.0;`,
    );
    shader.fragmentShader = `varying vec3 vPaint;\nvarying float vFoliage;\n${shader.fragmentShader}`
      .replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb *= vPaint;')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        #if NUM_DIR_LIGHTS > 0
          float backlit = clamp(dot(normalize(-vViewPosition), directionalLights[0].direction), 0.0, 1.0);
          totalEmissiveRadiance += diffuseColor.rgb * directionalLights[0].color * pow(backlit, 3.0) * 0.12 * vFoliage;
        #endif`,
      );
  };
  m.customProgramCacheKey = () => 'aurelith-nature';
  return m;
}

/** A stump for felled trees on reload (bark, 0.7 m, unit radius ≈ 0.3 m). */
function stumpGeometry(): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(0.26, 0.34, 0.7, 7, 1).toNonIndexed();
  g.translate(0, 0.25, 0);
  const n = g.getAttribute('position').count;
  const paint = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) paint.set([110 + (i % 6) * 12, RAMP_BARK, 0, 255], i * 4);
  g.setAttribute('aPaint', new THREE.BufferAttribute(paint, 4, true));
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  return g;
}

/** One geometry's instances: a dense array of slots, swap-removed. */
interface Bucket {
  mesh: THREE.InstancedMesh;
  /** Slot → placement index. */
  owner: Int32Array;
  tint: THREE.InstancedBufferAttribute;
  count: number;
  dirty: boolean;
}

export class ScatterField implements ScatterDamage {
  /** Every bucket's mesh (added to the world by `World.growScatter`). */
  readonly group = new THREE.Group();
  readonly placements: readonly Placement[];
  readonly material: THREE.MeshStandardMaterial;
  readonly stats = { instances: 0, visible: 0, lod: [0, 0, 0], broken: 0, colliders: 0, sources: 0, buildMs: 0, buckets: 0 };

  private readonly count: number;
  private readonly px: Float32Array;
  private readonly py: Float32Array;
  private readonly pz: Float32Array;
  private readonly kind: Uint8Array;
  /** Bucket per LOD (3 per placement). */
  private readonly lodBucket: Int16Array;
  private readonly lodNow: Int8Array;
  private readonly reach: Float32Array;
  private readonly hp: Float32Array;
  /** 0 standing, 1 broken (hidden or stump), 2 taken by the slice field. */
  private readonly state: Uint8Array;
  /** Current bucket and slot (-1 when not drawn). */
  private readonly bucketOf: Int16Array;
  private readonly slotOf: Int32Array;
  private readonly matrices: Float32Array;
  private readonly tints: Float32Array;
  private readonly sliceIndex: Int32Array;
  private readonly models: KitModel[];
  private readonly colliders: Array<Rapier.Collider | null>;
  private readonly grid = new Map<number, number[]>();
  private readonly buckets: Bucket[] = [];
  private readonly lod2Buckets = new Set<number>();
  private readonly stumpBucket: number;
  private cursor = 0;
  /** Multiplies every LOD distance (Settings → draw distance, perf checks). */
  lodScale = 1;
  private readonly lastEye = new THREE.Vector3(Infinity, 0, Infinity);

  constructor(
    private readonly host: ScatterHost,
    private readonly kit: NatureKit,
    placements: readonly Placement[],
    wind: WindUniforms,
  ) {
    const t0 = performance.now();
    this.group.name = 'scatter-field';
    this.material = withLeaves(natureMaterial(wind));
    // Pick a model per placement; count how many placements can use each geometry.
    const models: KitModel[] = [];
    const kept: Placement[] = [];
    const geoIndex = new Map<THREE.BufferGeometry, number>();
    const geos: THREE.BufferGeometry[] = [];
    const capacity: number[] = [];
    const lodOnly: boolean[] = [];
    const bucketFor = (g: THREE.BufferGeometry, lod: number): number => {
      let id = geoIndex.get(g);
      if (id === undefined) {
        id = geos.length;
        geoIndex.set(g, id);
        geos.push(g);
        capacity.push(0);
        lodOnly.push(lod === 2);
      } else if (lod !== 2) lodOnly[id] = false;
      return id;
    };
    const lodTable: number[] = [];
    let trees = 0;
    for (const p of placements) {
      const model = kit.pick(p.family, p.tint);
      if (!model) continue;
      kept.push(p);
      models.push(model);
      if (p.kind === 'tree') trees++;
      const seen = new Set<number>();
      for (let l = 0; l < 3; l++) {
        const id = bucketFor(model.lods[Math.min(l, model.lods.length - 1)], l);
        lodTable.push(id);
        if (!seen.has(id)) capacity[id]++;
        seen.add(id);
      }
    }
    const stump = stumpGeometry();
    this.stumpBucket = geos.length;
    geos.push(stump);
    capacity.push(Math.max(1, trees));
    lodOnly.push(false);
    this.placements = kept;
    this.models = models;
    const n = kept.length;
    this.count = n;
    for (let b = 0; b < geos.length; b++) {
      // Each bucket owns a shallow clone so its instanced tint can hang off it.
      const g = b === this.stumpBucket ? geos[b] : geos[b].clone();
      const cap = Math.max(1, capacity[b]);
      const tint = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
      tint.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('aTint', tint);
      const mesh = new THREE.InstancedMesh(g, this.material, cap);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.name = 'scatter';
      mesh.count = 0;
      mesh.visible = false;
      mesh.castShadow = !lodOnly[b];
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      if (lodOnly[b]) this.lod2Buckets.add(b);
      this.group.add(mesh);
      this.buckets.push({ mesh, owner: new Int32Array(cap), tint, count: 0, dirty: false });
    }
    this.stats.buckets = this.buckets.length;

    this.px = new Float32Array(n);
    this.py = new Float32Array(n);
    this.pz = new Float32Array(n);
    this.kind = new Uint8Array(n);
    this.lodBucket = Int16Array.from(lodTable);
    this.lodNow = new Int8Array(n).fill(-1);
    this.reach = new Float32Array(n);
    this.hp = new Float32Array(n);
    this.state = new Uint8Array(n);
    this.bucketOf = new Int16Array(n).fill(-1);
    this.slotOf = new Int32Array(n).fill(-1);
    this.matrices = new Float32Array(n * 16);
    this.tints = new Float32Array(n * 3);
    this.sliceIndex = new Int32Array(n).fill(-1);
    this.colliders = new Array<Rapier.Collider | null>(n).fill(null);
    const kinds: ScatterKind[] = ['tree', 'bush', 'rock', 'mushroom'];
    for (let i = 0; i < n; i++) {
      const p = kept[i];
      this.px[i] = p.x;
      this.pz[i] = p.z;
      this.kind[i] = kinds.indexOf(p.kind);
      this.reach[i] = Math.sqrt(p.scale);
      this.hp[i] = hpOf(p.kind, p.scale);
      // Linear tint (the shader works in linear space).
      _c.set(this.colorOf(i));
      this.tints[i * 3] = _c.r;
      this.tints[i * 3 + 1] = _c.g;
      this.tints[i * 3 + 2] = _c.b;
      this.seat(i);
      const key = this.cellKey(p.x, p.z);
      let list = this.grid.get(key);
      if (!list) this.grid.set(key, (list = []));
      list.push(i);
    }
    this.addAllColliders();
    this.stats.instances = n;
    this.stats.buildMs = performance.now() - t0;
  }

  /** Shadows on or off for every bucket that may cast (perf checks). */
  setShadows(on: boolean): void {
    for (let b = 0; b < this.buckets.length; b++) this.buckets[b].mesh.castShadow = on && !this.lod2Buckets.has(b);
  }

  /* Buckets -------------------------------------------------------------- */

  /** Draw placement `i` from bucket `b` (or nothing, with -1). */
  private place(i: number, b: number): void {
    const from = this.bucketOf[i];
    if (from === b) return;
    if (from >= 0) {
      const bucket = this.buckets[from];
      const slot = this.slotOf[i];
      const last = --bucket.count;
      if (slot !== last) {
        const moved = bucket.owner[last];
        bucket.owner[slot] = moved;
        this.slotOf[moved] = slot;
        this.writeSlot(bucket, slot, moved);
      }
      bucket.dirty = true;
    }
    this.bucketOf[i] = b;
    this.slotOf[i] = -1;
    if (b < 0) return;
    const bucket = this.buckets[b];
    const slot = bucket.count++;
    bucket.owner[slot] = i;
    this.slotOf[i] = slot;
    this.writeSlot(bucket, slot, i);
    bucket.dirty = true;
  }

  private writeSlot(bucket: Bucket, slot: number, i: number): void {
    (bucket.mesh.instanceMatrix.array as Float32Array).set(this.matrices.subarray(i * 16, i * 16 + 16), slot * 16);
    (bucket.tint.array as Float32Array).set(this.tints.subarray(i * 3, i * 3 + 3), slot * 3);
  }

  /** Upload what changed this frame. */
  private flush(): void {
    for (const bucket of this.buckets) {
      if (!bucket.dirty) continue;
      bucket.dirty = false;
      const mesh = bucket.mesh;
      mesh.count = bucket.count;
      mesh.visible = bucket.count > 0;
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, bucket.count * 16);
      mesh.instanceMatrix.needsUpdate = true;
      bucket.tint.clearUpdateRanges();
      bucket.tint.addUpdateRange(0, bucket.count * 3);
      bucket.tint.needsUpdate = true;
      if (bucket.count > 0) mesh.computeBoundingSphere();
    }
  }

  /** Register trees and big rocks with the slice field (#21/#22). */
  registerSources(): void {
    for (let i = 0; i < this.count; i++) {
      const p = this.placements[i];
      if (!p.destructible) continue;
      const model = this.models[i];
      const height = model.asset.height * p.scale;
      if (p.kind === 'rock' && height < 0.9) continue;
      const index = i;
      this.sliceIndex[i] = this.host.slices.register({
        id: `scatter-${p.id}`,
        soup: () => this.soupOf(index),
        matrix: (out) => this.matrixOf(index, out),
        x: p.x,
        z: p.z,
        radius: Math.max(0.6, model.asset.radius * p.scale * (p.kind === 'tree' ? 0.55 : 0.9)),
        height,
        interior: (p.kind === 'tree' ? 'wood' : 'stone') as Interior,
        available: () => this.state[index] === 0,
        promote: () => this.breakInstance(index, 2),
        restore: () => this.restoreInstance(index),
      });
      this.stats.sources++;
    }
  }

  /* LOD ------------------------------------------------------------------ */

  update(eye: THREE.Vector3): void {
    const jump = Math.hypot(eye.x - this.lastEye.x, eye.z - this.lastEye.z) > 40;
    this.lastEye.copy(eye);
    const n = this.count;
    if (n === 0) return;
    this.flush();
    const steps = jump ? n : Math.min(n, LOD_SLICE);
    for (let k = 0; k < steps; k++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % n;
      if (this.state[i] !== 0) continue;
      const dx = this.px[i] - eye.x;
      const dz = this.pz[i] - eye.z;
      const d = Math.sqrt(dx * dx + dz * dz) / (this.reach[i] * this.lodScale);
      const band = LOD[KINDS[this.kind[i]]];
      const lod = d < band[0] ? 0 : d < band[1] ? 1 : d < band[2] ? 2 : -1;
      if (lod === this.lodNow[i]) continue;
      this.place(i, lod < 0 ? -1 : this.lodBucket[i * 3 + lod]);
      this.lodNow[i] = lod;
    }
    if (jump || this.cursor < LOD_SLICE) this.countLods();
    this.flush();
  }

  private countLods(): void {
    const lod = this.stats.lod;
    lod[0] = lod[1] = lod[2] = 0;
    let visible = 0;
    for (let i = 0; i < this.count; i++) {
      const l = this.lodNow[i];
      if (l >= 0 && this.state[i] === 0) {
        lod[l]++;
        visible++;
      }
    }
    this.stats.visible = visible;
  }

  /* Ground --------------------------------------------------------------- */

  private seat(i: number): void {
    const p = this.placements[i];
    const kind = p.kind;
    // Trunks and rocks sink a little so the far terrain LODs never show a gap.
    const sink = kind === 'rock' ? 0.18 * p.scale : kind === 'tree' ? 0.22 : 0.05;
    this.py[i] = this.host.heightAt(p.x, p.z) - sink;
    this.matrixOf(i, _m).toArray(this.matrices, i * 16);
    const b = this.bucketOf[i];
    if (b >= 0) {
      const bucket = this.buckets[b];
      this.writeSlot(bucket, this.slotOf[i], i);
      bucket.dirty = true;
    }
  }

  /** Terrain reshaped (craters, cuts): re-seat everything in the box. */
  reseat(minX: number, minZ: number, maxX: number, maxZ: number): void {
    const c0 = Math.floor(minX / GRID);
    const c1 = Math.floor(maxX / GRID);
    const r0 = Math.floor(minZ / GRID);
    const r1 = Math.floor(maxZ / GRID);
    for (let c = c0; c <= c1; c++) {
      for (let r = r0; r <= r1; r++) {
        const list = this.grid.get(c * 4096 + r);
        if (!list) continue;
        for (const i of list) {
          if (this.px[i] < minX || this.px[i] > maxX || this.pz[i] < minZ || this.pz[i] > maxZ) continue;
          this.seat(i);
        }
      }
    }
  }

  private cellKey(x: number, z: number): number {
    return Math.floor(x / GRID) * 4096 + Math.floor(z / GRID);
  }

  /* Colliders ------------------------------------------------------------ */

  private addCollider(i: number): void {
    const p = this.placements[i];
    const model = this.models[i];
    const h = model.asset.height * p.scale;
    if (p.kind === 'tree') {
      this.colliders[i] = this.host.physics.addCylinder(p.x, this.py[i] - 0.3, p.z, 0.3 * Math.min(2.2, p.scale), Math.min(4, h * 0.6), LAYER.STATIC);
    } else if (p.kind === 'rock' && h > 0.8) {
      const squash = 0.62 + hash01(p.id * 7 + 3) * 0.38;
      this.colliders[i] = this.host.physics.addCylinder(p.x, this.py[i] - 0.2, p.z, model.asset.radius * p.scale * 0.8, h * squash, LAYER.STATIC);
    }
  }

  private addAllColliders(): void {
    let n = 0;
    for (let i = 0; i < this.count; i++) {
      this.addCollider(i);
      if (this.colliders[i]) n++;
    }
    this.stats.colliders = n;
  }

  private removeCollider(i: number): void {
    if (!this.colliders[i]) return;
    this.host.physics.removeCollider(this.colliders[i]);
    this.colliders[i] = null;
  }

  /* Slicing ------------------------------------------------------------- */

  /**
   * Placement transform. Rocks are tilted up to ~14° and squashed or
   * stretched per axis (from the stable id) so the faceted kit stones
   * never read as repeated boxes.
   */
  private matrixOf(i: number, out: THREE.Matrix4): THREE.Matrix4 {
    const p = this.placements[i];
    _p.set(p.x, this.py[i], p.z);
    _q.setFromAxisAngle(_up, p.yaw);
    _s.setScalar(p.scale);
    if (p.kind === 'rock') {
      const h = hash01(p.id);
      const k = hash01(p.id * 7 + 3);
      _e.set((h - 0.5) * 0.5, 0, (k - 0.5) * 0.5);
      _q.multiply(_q2.setFromEuler(_e));
      _s.set(p.scale * (0.9 + h * 0.45), p.scale * (0.62 + k * 0.38), p.scale * (1.05 + (1 - h) * 0.3));
    }
    return out.compose(_p, _q, _s);
  }

  /**
   * Local soup of LOD0 painted like the shader, triangles grouped by
   * connected piece (canopy lobes, trunk, branches) so each is capped alone.
   */
  private soupOf(i: number): Soup {
    const p = this.placements[i];
    const model = this.models[i];
    const tints = p.kind === 'rock' ? TINTS[p.region].stone : TINTS[p.region].foliage;
    const tint = new THREE.Color(tints[p.tint % tints.length]);
    const bark0 = new THREE.Color(PAL.barkLight);
    const bark1 = new THREE.Color(PAL.barkDeep);
    const pos = model.positions;
    const paint = model.paint;
    const tris = pos.length / 9;
    // Union triangles that share a vertex position.
    const parent = new Int32Array(tris);
    for (let t = 0; t < tris; t++) parent[t] = t;
    const find = (a: number): number => {
      while (parent[a] !== a) a = parent[a] = parent[parent[a]];
      return a;
    };
    const owner = new Map<string, number>();
    for (let t = 0; t < tris; t++) {
      for (let k = 0; k < 3; k++) {
        const o = (t * 3 + k) * 3;
        const key = `${Math.round(pos[o] * 500)},${Math.round(pos[o + 1] * 500)},${Math.round(pos[o + 2] * 500)}`;
        const other = owner.get(key);
        if (other === undefined) owner.set(key, t);
        else parent[find(t)] = find(other);
      }
    }
    const groups = new Map<number, number[]>();
    for (let t = 0; t < tris; t++) {
      const root = find(t);
      let list = groups.get(root);
      if (!list) groups.set(root, (list = []));
      list.push(t);
    }
    const positions = new Float32Array(pos.length);
    const colors = new Float32Array(pos.length);
    const parts: number[] = [0];
    let v = 0;
    for (const list of groups.values()) {
      for (const t of list) {
        for (let k = 0; k < 3; k++) {
          const src = t * 3 + k;
          positions.set(pos.subarray(src * 3, src * 3 + 3), v * 3);
          const shade = paint[src * 4] / 255;
          const ramp = paint[src * 4 + 1];
          if (ramp === RAMP_FOLIAGE) _c.copy(tint).multiplyScalar(1.3 - shade * 0.84);
          else if (ramp === RAMP_BARK) _c.copy(bark0).lerp(bark1, shade);
          else _c.copy(tint).multiplyScalar(1.16 - shade * 0.56);
          colors[v * 3] = _c.r;
          colors[v * 3 + 1] = _c.g;
          colors[v * 3 + 2] = _c.b;
          v++;
        }
      }
      parts.push(v);
    }
    return { positions, colors, parts: Int32Array.from(parts) };
  }

  /* Damage ---------------------------------------------------------------- */

  damageCircle(x: number, z: number, radius: number, amount: number, heavy: boolean, y: number): number {
    return this.visit(x - radius - 4, z - radius - 4, x + radius + 4, z + radius + 4, (i) => {
      const d = Math.hypot(this.px[i] - x, this.pz[i] - z);
      const r = this.footprint(i);
      if (d > radius + r) return;
      this.damage(i, amount * (1 - 0.35 * Math.min(1, d / (radius + r))), heavy, x, Number.isFinite(y) ? y : this.py[i] + 1, z);
    });
  }

  damageSegment(ax: number, az: number, bx: number, bz: number, width: number, amount: number, heavy: boolean): number {
    const dx = bx - ax;
    const dz = bz - az;
    const len2 = dx * dx + dz * dz;
    return this.visit(Math.min(ax, bx) - width - 4, Math.min(az, bz) - width - 4, Math.max(ax, bx) + width + 4, Math.max(az, bz) + width + 4, (i) => {
      let t = len2 > 1e-6 ? ((this.px[i] - ax) * dx + (this.pz[i] - az) * dz) / len2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = ax + dx * t;
      const qz = az + dz * t;
      if (Math.hypot(this.px[i] - qx, this.pz[i] - qz) > width + this.footprint(i)) return;
      this.damage(i, amount, heavy, qx, this.py[i] + 1.2, qz);
    });
  }

  damageCone(x: number, z: number, fx: number, fz: number, radius: number, amount: number): number {
    return this.visit(x - radius - 4, z - radius - 4, x + radius + 4, z + radius + 4, (i) => {
      const dx = this.px[i] - x;
      const dz = this.pz[i] - z;
      const d = Math.hypot(dx, dz);
      if (d > radius + this.footprint(i)) return;
      if (d > 0.001 && (dx * fx + dz * fz) / d < 0.22) return;
      this.damage(i, amount, true, x + dx * 0.7, this.py[i] + 1, z + dz * 0.7);
    });
  }

  private footprint(i: number): number {
    const p = this.placements[i];
    return this.models[i].asset.radius * p.scale * (p.kind === 'tree' ? 0.35 : 0.8);
  }

  private visit(minX: number, minZ: number, maxX: number, maxZ: number, fn: (i: number) => void): number {
    let hits = 0;
    for (let c = Math.floor(minX / GRID); c <= Math.floor(maxX / GRID); c++) {
      for (let r = Math.floor(minZ / GRID); r <= Math.floor(maxZ / GRID); r++) {
        const list = this.grid.get(c * 4096 + r);
        if (!list) continue;
        for (const i of list) {
          if (this.state[i] !== 0) continue;
          const hp = this.hp[i];
          fn(i);
          if (this.hp[i] !== hp) hits++;
        }
      }
    }
    return hits;
  }

  private damage(i: number, amount: number, heavy: boolean, ax: number, ay: number, az: number): void {
    const p = this.placements[i];
    // Already giving way (a fell or shatter is queued).
    if (this.hp[i] <= 0) return;
    this.hp[i] -= amount * (heavy ? 1.6 : 1);
    const broke = this.hp[i] <= 0;
    this.host.hit(p.x, this.py[i] + this.models[i].asset.height * p.scale * 0.4, p.z, p.kind, broke, this.colorOf(i));
    if (!broke) return;
    const index = this.sliceIndex[i];
    if (index >= 0) {
      const slices = this.host.slices;
      this.hp[i] = 0;
      slices.defer(() => {
        if (this.state[i] !== 0) return;
        const done =
          p.kind === 'tree'
            ? slices.fell(index, p.x - ax || Math.sin(p.yaw), p.z - az || Math.cos(p.yaw))
            : slices.shatterSource(index, { x: ax, y: ay, z: az }, heavy ? 1.6 : 1) > 0;
        if (!done) this.breakInstance(i, 1);
      });
    } else this.breakInstance(i, 1);
  }

  private colorOf(i: number): number {
    const p = this.placements[i];
    const tints = p.kind === 'mushroom' ? MUSHROOM_TINTS : p.kind === 'rock' ? TINTS[p.region].stone : TINTS[p.region].foliage;
    return tints[p.tint % tints.length];
  }

  /** Hide it (or stand a stump) and drop its collider. `how` 2 = the slice field owns it now. */
  private breakInstance(i: number, how: 1 | 2, stump = false): void {
    if (this.state[i] !== 0) return;
    this.state[i] = how;
    this.stats.broken++;
    this.removeCollider(i);
    if (stump && this.placements[i].kind === 'tree') {
      this.place(i, this.stumpBucket);
      this.lodNow[i] = STUMP;
    } else {
      this.place(i, -1);
      this.lodNow[i] = -1;
    }
    this.flush();
  }

  private restoreInstance(i: number): void {
    if (this.state[i] === 0) return;
    this.state[i] = 0;
    this.stats.broken--;
    this.hp[i] = hpOf(this.placements[i].kind, this.placements[i].scale);
    this.lodNow[i] = -1;
    this.place(i, -1);
    this.seat(i);
    this.addCollider(i);
    this.lastEye.set(Infinity, 0, Infinity);
  }

  /* Persistence ------------------------------------------------------------- */

  /** Placement ids of everything broken (save v5 `world.felled`). */
  brokenIds(): number[] {
    const out: number[] = [];
    for (let i = 0; i < this.count; i++) if (this.state[i] !== 0) out.push(this.placements[i].id);
    return out;
  }

  /** Re-break saved placements: felled trees stand as stumps. */
  restoreBroken(ids: readonly number[]): number {
    const wanted = new Set(ids);
    let n = 0;
    for (let i = 0; i < this.count; i++) {
      if (!wanted.has(this.placements[i].id) || this.state[i] !== 0) continue;
      this.breakInstance(i, 1, true);
      n++;
    }
    return n;
  }

  /** Reset world: everything stands again. */
  reset(): void {
    for (let i = 0; i < this.count; i++) if (this.state[i] !== 0) this.restoreInstance(i);
  }

  /** Placements within `radius` of a point (debug API, checks). */
  near(x: number, z: number, radius: number): Array<{ id: number; family: string; kind: ScatterKind; x: number; z: number; standing: boolean; source: number }> {
    const out: Array<{ id: number; family: string; kind: ScatterKind; x: number; z: number; standing: boolean; source: number }> = [];
    this.visitAll(x - radius, z - radius, x + radius, z + radius, (i) => {
      if (Math.hypot(this.px[i] - x, this.pz[i] - z) > radius) return;
      const p = this.placements[i];
      out.push({ id: p.id, family: this.models[i].asset.id, kind: p.kind, x: p.x, z: p.z, standing: this.state[i] === 0, source: this.sliceIndex[i] });
    });
    return out;
  }

  private visitAll(minX: number, minZ: number, maxX: number, maxZ: number, fn: (i: number) => void): void {
    for (let c = Math.floor(minX / GRID); c <= Math.floor(maxX / GRID); c++) {
      for (let r = Math.floor(minZ / GRID); r <= Math.floor(maxZ / GRID); r++) {
        const list = this.grid.get(c * 4096 + r);
        if (list) for (const i of list) fn(i);
      }
    }
  }

  dispose(): void {
    for (let i = 0; i < this.count; i++) this.removeCollider(i);
    for (const bucket of this.buckets) {
      bucket.mesh.geometry.dispose();
      bucket.mesh.dispose();
    }
    this.group.clear();
    this.material.dispose();
  }
}

const KINDS: ScatterKind[] = ['tree', 'bush', 'rock', 'mushroom'];
