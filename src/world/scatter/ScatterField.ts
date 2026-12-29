import { crownColor, leafShadow, withLeaves } from '../foliage';
import { seatFoot, soften, withSoftEdges } from '../softShade';
import { mood } from '../anime/moods';
import { GUST_GLSL, gustUniforms } from '../anime/gust';
import { connectedParts } from './parts';
import * as THREE from 'three';
import { WAKE_GLSL, wakeUniforms } from '../anime/breeze';
import { LAYER, type Physics, type Rapier } from '../../physics/Physics';
import type { Interior, SliceField } from '../../destruction/SliceField';
import type { Soup } from '../../destruction/Slicer';
import type { WindUniforms } from '../materials';
import { PAL } from '../palette';
import { RAMP_BARK, RAMP_FOLIAGE } from './kitFormat';
import { glowMap } from '../anime/AirPass';
import { RAMP_GLOW } from './floraFormat';
import { LOOKS, lookRow, looksTexture, REGION_LOOKS, type Look, type LookId } from './looks';
import { landDistance } from '../atlas';
import { FarWoods, type FarTree } from './FarWoods';
import type { KitModel, NatureKit } from './NatureKit';
import type { Placement, ScatterKind } from './rules';

/**
 * The scattered landscape (#20): every tree, bush, rock and mushroom from
 * `rules.ts`, drawn as one `InstancedMesh` per geometry (model × LOD, plus
 * the stump) and repainted in the ART_BIBLE palette by one shared material.
 * (A `BatchedMesh` was tried first: ANGLE on D3D12 has no multi-draw, so it
 * issued one draw per instance, ~2.4 ms at the start view.)
 *
 * - Only the blocks round the eye take part (`BLOCK`, #136); trees farther out
 *   are the painted cards of `FarWoods`. Colliders and slice sources come with
 *   the blocks near by.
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

/** Damage needed to break, matching the valley's props (tree 34, boulder 56); see `hpOf`. */
const HP: Record<ScatterKind, number> = { tree: 34, rock: 56, bush: 1, mushroom: 1 };

/** Bigger things hold a little longer: ×1 at scale 1, ×1.8 at scale 3. */
function hpOf(kind: ScatterKind, scale: number): number {
  return HP[kind] * (0.6 + 0.4 * scale);
}

/** LOD distances (m, × sqrt(scale)): LOD0 until near, LOD1 until mid, LOD2 until far, then hidden. */
const LOD: Record<ScatterKind, [number, number, number]> = {
  tree: [52, 140, 270],
  rock: [22, 70, 260],
  bush: [18, 42, 85],
  mushroom: [14, 28, 40],
};

/** Instances re-ranked per frame (a full pass on a camera jump). */
const LOD_SLICE = 2400;
/** Seconds one stand-in takes to give way to the next (#238). */
const CROSS = 0.7;
const GRID = 16;
/** Blocks of placements, the distance within which they are drawn, and stand solid (m). */
const BLOCK = 64;
const DRAWN = 300;
const SOLID = 120;

interface Block {
  x: number;
  z: number;
  list: number[];
  drawn: boolean;
  solid: boolean;
  met: boolean;
}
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
const _ball = new THREE.Sphere();

/** A stable 0–1 hash of a placement id. */
function hash01(n: number): number {
  let h = Math.imul((n % 0x7fffffff) ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** The look a placement wears. */
function lookOf(p: Placement): LookId {
  if (p.look && p.look in LOOKS) return p.look as LookId;
  if (p.family === 'umbrella' || p.family === 'birch' || p.family === 'parasol') return p.family;
  if (p.family === 'bent') return 'parasol';
  const list = REGION_LOOKS[p.region][p.family === 'glowcap' || p.family === 'glowtree' ? 'mushroom' : p.kind];
  if (p.family.startsWith('pine') && LOOKS[list[p.tint % list.length]].spray !== 3) return 'pine-green';
  return list[p.tint % list.length];
}

const scatterUniforms = { uCross: { value: 0 }, uHeroAt: { value: new THREE.Vector4(0, -1e4, 0, 0) } };

/** #240: bark: long cracks that wander and join, paler ridges between them. */
const BARK_GLSL = /* glsl */ `
  float bHash(vec3 p) { p = fract(p * vec3(0.1031, 0.11369, 0.13787)); p += dot(p, p.yzx + 19.19); return fract((p.x + p.y) * p.z); }
  float bNoise(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(bHash(i), bHash(i + vec3(1, 0, 0)), f.x), mix(bHash(i + vec3(0, 1, 0)), bHash(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(bHash(i + vec3(0, 0, 1)), bHash(i + vec3(1, 0, 1)), f.x), mix(bHash(i + vec3(0, 1, 1)), bHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  vec3 barkAt(vec3 p, float far) {
    float near_ = 1.0 - smoothstep(18.0, 60.0, far);
    if (near_ < 0.01) return vec3(1.0);
    // Along the trunk upward, along a limb outward.
    float out_ = length(p.xz);
    if (out_ > 0.12 * p.y + 3.2) p = vec3(p.y, out_, atan(p.z, p.x) * min(out_, 5.0));
    float warp = bNoise(p * vec3(2.0, 0.8, 2.0)) * 2.4;
    float ridge = abs(bNoise(vec3(p.x * 7.0 + warp, p.y * 0.7, p.z * 7.0 - warp)) - 0.5) * 2.0;
    float fine = bNoise(p * vec3(34.0, 5.0, 34.0));
    float crack = smoothstep(0.0, 0.3, ridge);
    return mix(vec3(1.0), mix(vec3(0.6, 0.57, 0.6), vec3(1.14, 1.1, 1.03), crack) * (0.84 + 0.32 * fine), near_);
  }
`;

/** One material for the whole kit: a row of colours per look, wind, moss or snow on top. */
export function natureMaterial(wind: WindUniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, dithering: true, side: THREE.DoubleSide });
  const looks = { value: looksTexture() };
  m.defines = { ...m.defines, LEAF_SPRAY: 'texelFetch(uLooks, ivec2(0, int(aTint.x + 0.5)), 0).a' };
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = wind.uTime;
    shader.uniforms.uWindStrength = wind.uWindStrength;
    shader.uniforms.uLooks = looks;
    Object.assign(shader.uniforms, gustUniforms, wakeUniforms, scatterUniforms);
    shader.vertexShader = `uniform float uTime;\nuniform float uWindStrength;\nuniform highp sampler2D uLooks;\nattribute vec4 aPaint;\nattribute vec4 aTint;\nuniform float uCross;\nvarying float vCross;\n${WAKE_GLSL}\nuniform vec4 uHeroAt;\nvarying vec3 vPaint;\nvarying vec4 vTop;\nvarying vec3 vGlowC;\nvarying float vUpN;\nvarying vec4 vBark;\n${GUST_GLSL}\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 swayOrigin = instanceMatrix[3].xyz;
        vUpN = normalize(mat3(instanceMatrix) * objectNormal).y;
      #else
        vec3 swayOrigin = vec3(0.0);
        vUpN = objectNormal.y;
      #endif
      float sphase = uTime * 0.95 + swayOrigin.x * 0.13 + swayOrigin.z * 0.11;
      float sgust = (sin(sphase) * 0.7 + sin(sphase * 1.73 + 1.3) * 0.3) * uWindStrength;
      vec2 blown = gustAt(swayOrigin.xz) * aPaint.b * 2.6;
      #ifdef USE_INSTANCING
        // Into the model's own turn and size.
        blown = vec2(dot(instanceMatrix[0].xz, blown), dot(instanceMatrix[2].xz, blown)) / dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz);
      #endif
      // Bushes and low boughs give way to who walks by.
      vec3 standsAt = swayOrigin;
      #ifdef USE_INSTANCING
        standsAt = (instanceMatrix * vec4(position, 1.0)).xyz;
      #endif
      vec2 parted = wakeAt(standsAt.xz, uHeroAt.xz) * min(1.0, aPaint.b * 5.0) * (1.0 - smoothstep(1.4, 2.6, standsAt.y - uHeroAt.y)) * 0.42;
      #ifdef USE_INSTANCING
        parted = vec2(dot(instanceMatrix[0].xz, parted), dot(instanceMatrix[2].xz, parted)) / dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz);
      #endif
      transformed.xz += parted;
      transformed.xz += blown;
      // 1: here. Over 1: it came at (w - 2); under 0: it goes since (-w - 2).
      vCross = aTint.w == 1.0 ? 1.0 : aTint.w > 0.0 ? clamp((uCross - aTint.w + 2.0) / ${CROSS.toFixed(2)}, 0.001, 1.0) : -clamp((uCross + aTint.w + 2.0) / ${CROSS.toFixed(2)}, 0.001, 0.999);
      transformed.x += sgust * aPaint.b * 0.2;
      transformed.z += cos(sphase * 0.81 + 0.4) * aPaint.b * 0.12 * uWindStrength;
      int look = int(aTint.x + 0.5);
      vec4 lo = texelFetch(uLooks, ivec2(0, look), 0);
      vec3 mid = texelFetch(uLooks, ivec2(1, look), 0).rgb;
      vec3 hi = texelFetch(uLooks, ivec2(2, look), 0).rgb;
      vTop = texelFetch(uLooks, ivec2(3, look), 0);
      float lit = 1.0 - aPaint.r;
      vec3 ramp = lit < 0.5 ? mix(lo.rgb, mid, lit * 2.0) : mix(mid, hi, lit * 2.0 - 1.0);
      vGlowC = vec3(0.0);
      vBark = vec4(position, aPaint.g > 0.45 && aPaint.g < 0.6 ? 1.0 : 0.0);
      if (aPaint.g < 0.12) {
        // Leaves; the inside of the crown is their deepest tone.
        vPaint = aLeaf.z == 0.0 ? aPaint.r > 0.9 ? lo.rgb * 0.62 : aPaint.r > 0.82 ? mix(lo.rgb, mid, 0.5) : mix(mid, hi, 0.35) : ramp;
        vTop.a *= 0.8;
      } else if (aPaint.g < 0.38) {
        vPaint = vec3(0.02);
        vGlowC = texelFetch(uLooks, ivec2(6, look), 0).rgb * (0.25 + lit * 1.15) * (1.0 + 0.9 * smoothstep(7.5, 1.5, distance(swayOrigin.xz, uMood[14].yz)) + 0.16 * sin(M_TIME * 1.1 + swayOrigin.x * 1.7 + swayOrigin.z));
        vTop.a = 0.0;
      } else if (aPaint.g < 0.63) {
        vPaint = mix(texelFetch(uLooks, ivec2(5, look), 0).rgb, texelFetch(uLooks, ivec2(4, look), 0).rgb, lit);
        vTop.a *= 0.35;
      } else {
        vPaint = ramp;
      }
      vPaint *= vec3(1.0 + aTint.y * 0.12, 1.0, 1.0 - aTint.y * 0.12) * (1.0 + aTint.z * 0.1);`,
    );
    shader.fragmentShader = `varying vec4 vBark;\n${BARK_GLSL}\nvarying vec3 vPaint;\nvarying vec4 vTop;\nvarying vec3 vGlowC;\nvarying float vUpN;\nvarying float vCross;\n${shader.fragmentShader}`
      .replace('#include <color_fragment>', '#include <color_fragment>\n  // What stands right before the eye thins out instead of filling the picture.\n  float nearK = smoothstep(2.2, 4.8, length(vViewPosition));\n  float grainK = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));\n  if (nearK < 1.0 && grainK >= nearK) discard;\n  // Two stand-ins of one tree share the pixels while one gives way to the other.\n  if (vCross < 1.0 && (vCross > 0.0 ? grainK >= vCross : grainK < -vCross)) discard;\n  diffuseColor.rgb *= mix(vPaint, vTop.rgb, smoothstep(0.5, 0.72, vUpN) * vTop.a);\n  if (vBark.w > 0.5) diffuseColor.rgb *= barkAt(vBark.xyz, length(vViewPosition));')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += vGlowC;');
  };
  m.customProgramCacheKey = () => 'aurelith-nature-11';
  return m;
}

/**
 * #238: crowns are layer over layer of leaves, and lighting each of them was half of a frame in the woods. Everything
 * is drawn twice instead: `first` lays down only its shape in the depth, `then` lights the one leaf per pixel that is
 * seen. Both run the very same vertex code, so the depths agree to the bit.
 */
function depthFirst(make: () => THREE.MeshStandardMaterial): { first: THREE.MeshStandardMaterial; then: THREE.MeshStandardMaterial } {
  const turn = (material: THREE.MeshStandardMaterial, name: string, change: (fragment: string) => string): THREE.MeshStandardMaterial => {
    const before = material.onBeforeCompile;
    const key = material.customProgramCacheKey();
    material.onBeforeCompile = (shader, renderer) => {
      before.call(material, shader, renderer);
      shader.vertexShader = `invariant gl_Position;\n${shader.vertexShader}`;
      shader.fragmentShader = change(shader.fragmentShader);
    };
    material.customProgramCacheKey = () => `${key}|${name}`;
    return material;
  };
  const first = turn(make(), 'first', (f) => f.replace('#include <roughnessmap_fragment>', 'gl_FragColor = vec4(0.0);\n  return;\n  #include <roughnessmap_fragment>'));
  first.colorWrite = false;
  const then = turn(make(), 'then', (f) => f.replaceAll('discard;', '{}'));
  then.depthFunc = THREE.EqualDepth;
  then.depthWrite = false;
  return { first, then };
}

/** A stump for felled trees on reload (bark, 0.7 m, unit radius ≈ 0.3 m). */
function stumpGeometry(): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(0.26, 0.34, 0.7, 7, 1).toNonIndexed();
  g.translate(0, 0.25, 0);
  const n = g.getAttribute('position').count;
  const paint = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) paint.set([110 + (i % 6) * 12, RAMP_BARK, 0, 255], i * 4);
  g.setAttribute('aPaint', new THREE.BufferAttribute(paint, 4, true));
  g.deleteAttribute('uv');
  soften(g);
  seatFoot(g, null, () => 0);
  return g;
}

/** One geometry's instances: a dense array of slots, swap-removed. */
interface Bucket {
  mesh: THREE.InstancedMesh;
  /** The same, drawn before it into the depth alone. */
  first: THREE.InstancedMesh;
  /** Slot → placement index. */
  owner: Int32Array;
  tint: THREE.InstancedBufferAttribute;
  count: number;
  dirty: boolean;
  /** Slots written since the last upload. */
  from: number;
  to: number;
  /** Instances the camera sees, and those the sun's shadow map needs (`cull`): both count from slot 0. */
  seen: number;
  shade: number;
}

/** The healing world: small growth is back after this long (s); trees and rocks follow the slice field's clock. */
const REGROW_SMALL = 45;
/** Seconds a new tree takes to grow up. */
const GROW = 2.6;

export class ScatterField implements ScatterDamage {
  /** The open world heals: what was broken grows back. */
  heals = false;
  private clock = 0;
  private readonly regrow: Array<{ i: number; at: number }> = [];
  private readonly growing: Array<{ i: number; t: number }> = [];
  /** Every bucket's mesh (added to the world by `World.growScatter`). */
  readonly group = new THREE.Group();
  readonly placements: readonly Placement[];
  readonly material: THREE.MeshStandardMaterial;
  /** Shape first, then light (`depthFirst`). */
  private readonly passes: THREE.MeshStandardMaterial[];
  private readonly shade: THREE.MeshDepthMaterial;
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
  private readonly blocks: Block[] = [];
  /** Placements of the drawn blocks. */
  private active: number[] = [];
  private readonly seated: Uint8Array;
  private blockAtX = Infinity;
  private blockAtZ = Infinity;
  private listed = false;
  private woods: FarWoods | null = null;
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
    const make = (): THREE.MeshStandardMaterial => withLeaves(withSoftEdges(natureMaterial(wind), { radius: 0.05, wear: 0.1, foot: 0.75, climb: 0.5 }));
    this.material = make();
    const { first, then } = depthFirst(make);
    this.passes = [first, then];
    const shade = leafShadow('texelFetch(uLooks, ivec2(0, int(aTint.x + 0.5)), 0).a', 'attribute vec4 aTint;\nuniform highp sampler2D uLooks;', { uLooks: { value: looksTexture() } });
    this.shade = shade;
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
      const cap = Math.max(1, Math.min(256, capacity[b]));
      const tint = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
      tint.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('aTint', tint);
      const mesh = new THREE.InstancedMesh(g, then, cap);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      const ahead = new THREE.InstancedMesh(g, first, 0);
      ahead.instanceMatrix = mesh.instanceMatrix;
      ahead.renderOrder = -2;
      ahead.name = 'scatter-first';
      mesh.renderOrder = -1;
      mesh.name = 'scatter';
      mesh.castShadow = !lodOnly[b];
      mesh.customDepthMaterial = shade;
      mesh.receiveShadow = true;
      for (const m of [ahead, mesh]) {
        m.count = 0;
        m.visible = false;
        m.matrixAutoUpdate = false;
        // Every kind stands all round the viewer, so a sphere over all of them never leaves the picture: `cull` goes one by one.
        m.frustumCulled = false;
        this.group.add(m);
      }
      if (lodOnly[b]) this.lod2Buckets.add(b);
      this.buckets.push({ mesh, first: ahead, owner: new Int32Array(cap), tint, count: 0, dirty: false, from: Infinity, to: 0, seen: 0, shade: 0 });
      const bucket = this.buckets[b];
      mesh.onBeforeShadow = () => void (mesh.count = bucket.shade);
      mesh.onAfterShadow = () => void (mesh.count = bucket.seen);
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
    // The second half: what a placement was drawn as until a moment ago.
    this.bucketOf = new Int16Array(n * 2).fill(-1);
    this.slotOf = new Int32Array(n * 2).fill(-1);
    this.cross = new Float32Array(n * 2).fill(1);
    this.matrices = new Float32Array(n * 16);
    this.tints = new Float32Array(n * 3);
    this.sliceIndex = new Int32Array(n).fill(-1);
    this.colliders = new Array<Rapier.Collider | null>(n).fill(null);
    this.seated = new Uint8Array(n);
    const byBlock = new Map<number, Block>();
    const kinds: ScatterKind[] = ['tree', 'bush', 'rock', 'mushroom'];
    for (let i = 0; i < n; i++) {
      const p = kept[i];
      this.px[i] = p.x;
      this.pz[i] = p.z;
      this.kind[i] = kinds.indexOf(p.kind);
      this.reach[i] = Math.sqrt(p.scale) * (p.family === 'elder' ? 2.4 : 1);
      this.hp[i] = hpOf(p.kind, p.scale);
      // Look row, warmth, brightness.
      this.tints[i * 3] = lookRow(lookOf(p));
      this.tints[i * 3 + 1] = hash01(p.id * 3 + 1) * 2 - 1;
      this.tints[i * 3 + 2] = hash01(p.id * 5 + 2) * 2 - 1;
      const bx = Math.floor(p.x / BLOCK);
      const bz = Math.floor(p.z / BLOCK);
      let block = byBlock.get(bx * 4096 + bz);
      if (!block) {
        block = { x: (bx + 0.5) * BLOCK, z: (bz + 0.5) * BLOCK, list: [], drawn: false, solid: false, met: false };
        byBlock.set(bx * 4096 + bz, block);
        this.blocks.push(block);
      }
      block.list.push(i);
      const key = this.cellKey(p.x, p.z);
      let list = this.grid.get(key);
      if (!list) this.grid.set(key, (list = []));
      list.push(i);
    }
    this.plantFarWoods();
    this.stats.instances = n;
    this.stats.buildMs = performance.now() - t0;
  }

  /** All trees as cards for the long views. */
  private plantFarWoods(): void {
    const trees: FarTree[] = [];
    const colors = new Map<LookId, [THREE.Color, THREE.Color, THREE.Color]>();
    for (let i = 0; i < this.count; i++) {
      const p = this.placements[i];
      if (p.kind !== 'tree') continue;
      const look = lookOf(p);
      let c = colors.get(look);
      if (!c) colors.set(look, (c = [new THREE.Color(LOOKS[look].lo), new THREE.Color(LOOKS[look].mid), new THREE.Color(LOOKS[look].hi)]));
      const { height, radius } = this.models[i].asset;
      const y = this.host.heightAt(p.x, p.z);
      trees.push({ x: p.x, y: y - 0.3, z: p.z, slope: [(this.host.heightAt(p.x + 3, p.z) - y) / 3, (this.host.heightAt(p.x, p.z + 3) - y) / 3], height: height * p.scale, width: radius * p.scale * (p.family.startsWith('pine') ? 3 : 2.1), reach: this.reach[i], shape: p.family.startsWith('pine') ? 1 : p.family === 'palm' ? 2 : 0, lo: c[0], mid: c[1], hi: c[2] });
    }
    this.woods = new FarWoods(trees);
    this.woods.from = LOD.tree[2] - 6;
    this.group.add(this.woods.mesh, this.woods.pools);
  }

  /** The eye went on: which blocks are drawn, which stand solid. */
  private stir(x: number, z: number): void {
    this.blockAtX = x;
    this.blockAtZ = z;
    let changed = false;
    for (const block of this.blocks) {
      const d = Math.max(0, Math.hypot(block.x - x, block.z - z) - BLOCK * 0.71);
      const drawn = d < DRAWN + (block.drawn ? 16 : 0);
      const solid = d < SOLID + (block.solid ? 16 : 0);
      if (drawn !== block.drawn) {
        block.drawn = changed = true;
        if (!drawn) {
          block.drawn = false;
          for (const i of block.list) {
            if (this.state[i] !== 0) continue;
            this.place(i, -1);
            this.lodNow[i] = -1;
          }
        }
      }
      if (solid !== block.solid) {
        block.solid = solid;
        for (const i of block.list) {
          if (!solid) this.removeCollider(i);
          else if (this.state[i] === 0) this.addCollider(i);
        }
      }
      if (solid && this.listed && !block.met) {
        block.met = true;
        for (const i of block.list) this.registerSource(i);
      }
    }
    if (!changed) return;
    this.active = [];
    for (const block of this.blocks) if (block.drawn) for (const i of block.list) this.active.push(i);
    this.cursor = 0;
  }

  /** Shadows on or off for every bucket that may cast (perf checks). */
  setShadows(on: boolean): void {
    for (let b = 0; b < this.buckets.length; b++) this.buckets[b].mesh.castShadow = on && !this.lod2Buckets.has(b);
  }

  /* Buckets -------------------------------------------------------------- */

  /** Room for more: twice the slots. The old buffers are let go. */
  private grow(bucket: Bucket): void {
    const { mesh } = bucket;
    const cap = bucket.owner.length * 2;
    const wider = (from: THREE.BufferAttribute, size: number): THREE.InstancedBufferAttribute => {
      const data = new Float32Array(cap * size);
      data.set(from.array as Float32Array);
      const a = new THREE.InstancedBufferAttribute(data, size);
      a.setUsage(THREE.DynamicDrawUsage);
      return a;
    };
    const owner = new Int32Array(cap);
    owner.set(bucket.owner);
    bucket.owner = owner;
    mesh.dispose();
    mesh.geometry.dispose();
    mesh.instanceMatrix = bucket.first.instanceMatrix = wider(mesh.instanceMatrix, 16);
    bucket.from = 0;
    bucket.to = bucket.count;
    bucket.tint = wider(bucket.tint, 4);
    mesh.geometry.setAttribute('aTint', bucket.tint);
  }

  /** Draw placement `i` from bucket `b` (or nothing, with -1). */
  private place(i: number, b: number): void {
    const from = this.bucketOf[i];
    if (from === b) return;
    if (b >= 0 && i < this.count && !this.seated[i]) this.seat(i);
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
    if (bucket.count >= bucket.owner.length) this.grow(bucket);
    const slot = bucket.count++;
    bucket.owner[slot] = i;
    this.slotOf[i] = slot;
    this.writeSlot(bucket, slot, i);
    bucket.dirty = true;
  }

  private writeSlot(bucket: Bucket, slot: number, id: number): void {
    const i = id % this.count;
    (bucket.mesh.instanceMatrix.array as Float32Array).set(this.matrices.subarray(i * 16, i * 16 + 16), slot * 16);
    const tint = bucket.tint.array as Float32Array;
    tint.set(this.tints.subarray(i * 3, i * 3 + 3), slot * 4);
    tint[slot * 4 + 3] = this.cross[id];
    bucket.from = Math.min(bucket.from, slot);
    bucket.to = Math.max(bucket.to, slot + 1);
  }

  /** Placement `i` goes over to bucket `b`: the old stand-in thins out while the new one fills in. */
  private turnInto(i: number, b: number): void {
    const from = this.bucketOf[i];
    if (from === b) return;
    const ghost = i + this.count;
    this.place(ghost, -1);
    this.cross[ghost] = -2 - this.now;
    this.place(ghost, from);
    this.cross[i] = 2 + this.now;
    this.place(i, b);
    this.crossing.push({ i, until: this.now + CROSS });
  }

  /** Those that have changed over are whole again. */
  private settle(): void {
    while (this.crossing.length > 0 && this.crossing[0].until <= this.now) {
      const { i, until } = this.crossing.shift()!;
      // Changed again in the meantime: its later entry counts.
      if (this.cross[i] !== 1 && this.cross[i] - 2 + CROSS > until + 1e-3) continue;
      this.place(i + this.count, -1);
      this.whole(i);
    }
  }

  private whole(i: number): void {
    if (this.cross[i] === 1) return;
    this.cross[i] = 1;
    const b = this.bucketOf[i];
    if (b < 0) return;
    this.writeSlot(this.buckets[b], this.slotOf[i], i);
    this.buckets[b].dirty = true;
  }

  /** Upload what changed this frame. */
  private flush(): void {
    for (const bucket of this.buckets) if (bucket.dirty) this.flushOne(bucket);
  }

  private flushOne(bucket: Bucket): void {
    bucket.dirty = false;
    const mesh = bucket.mesh;
    mesh.count = bucket.first.count = bucket.seen = bucket.shade = bucket.count;
    mesh.visible = bucket.first.visible = bucket.count > 0;
    const { from } = bucket;
    const many = Math.min(bucket.to, bucket.count) - from;
    bucket.from = Infinity;
    bucket.to = 0;
    if (many <= 0) return;
    // Added to what a frame that was not drawn left behind; three clears the ranges once they are sent.
    mesh.instanceMatrix.addUpdateRange(from * 16, many * 16);
    mesh.instanceMatrix.needsUpdate = true;
    bucket.tint.addUpdateRange(from * 4, many * 4);
    bucket.tint.needsUpdate = true;
  }

  /**
   * #240: right before a frame is drawn: only what the camera sees is drawn, only what the shadow map holds casts.
   * In every bucket those in view come first, then those that only cast a shadow into it, then the rest.
   */
  cull(view: THREE.Frustum, sun: THREE.Frustum): void {
    for (const bucket of this.buckets) {
      if (bucket.count === 0) continue;
      const { mesh, owner } = bucket;
      const casts = mesh.castShadow;
      let seen = 0;
      let end = bucket.count;
      let shaded = false;
      for (let k = 0; k < end; ) {
        const i = owner[k] % this.count;
        this.sphereOf(i, _ball);
        const cast = casts && sun.intersectsSphere(_ball);
        if (view.intersectsSphere(_ball)) {
          shaded ||= cast;
          this.swap(bucket, k++, seen++);
        } else if (cast) k++;
        else {
          // One from the back that is needed takes its place. Those that are not stay where they are: with a still
          // camera nothing moves and nothing is sent (#245: 80 uploads a frame before).
          while (--end > k) {
            this.sphereOf(owner[end] % this.count, _ball);
            if (view.intersectsSphere(_ball) || (casts && sun.intersectsSphere(_ball))) break;
          }
          this.swap(bucket, k, end);
        }
      }
      // Of those in view the ones that cast come first, so a wood far off is not sent to the shadow map.
      let lit = 0;
      if (shaded && end === seen) {
        for (let k = 0; k < seen; k++) {
          this.sphereOf(owner[k] % this.count, _ball);
          if (sun.intersectsSphere(_ball)) this.swap(bucket, k, lit++);
        }
      }
      if (bucket.dirty) this.flushOne(bucket);
      bucket.seen = mesh.count = bucket.first.count = seen;
      bucket.shade = end > seen ? end : lit;
      bucket.first.visible = seen > 0;
      mesh.visible = seen > 0 || bucket.shade > 0;
    }
  }

  private swap(bucket: Bucket, a: number, b: number): void {
    if (a === b) return;
    const { owner } = bucket;
    const i = owner[a];
    const k = owner[b];
    owner[a] = k;
    owner[b] = i;
    this.slotOf[k] = a;
    this.slotOf[i] = b;
    this.writeSlot(bucket, a, k);
    this.writeSlot(bucket, b, i);
    bucket.dirty = true;
  }

  /** The ball round placement `i` as it stands, with room for wind and the leaves' own size. */
  private sphereOf(i: number, out: THREE.Sphere): void {
    const near = this.models[i].lods[0].boundingSphere!;
    const m = this.matrices;
    const o = i * 16;
    const { x, y, z } = near.center;
    out.center.set(m[o] * x + m[o + 4] * y + m[o + 8] * z + m[o + 12], m[o + 1] * x + m[o + 5] * y + m[o + 9] * z + m[o + 13], m[o + 2] * x + m[o + 6] * y + m[o + 10] * z + m[o + 14]);
    out.radius = near.radius * 1.12 * Math.hypot(m[o], m[o + 1], m[o + 2]) + 1;
  }

  /** #128: trees for the isles, lights in the forest: what needs both the kit and the set-pieces. */
  /** #137: every tree this field holds, with the look it wears, for the world map. */
  mapTrees(): Array<{ x: number; z: number; look: LookId; scale: number }> {
    return this.placements.filter((p) => p.kind === 'tree').map((p) => ({ x: p.x, z: p.z, look: lookOf(p), scale: p.scale }));
  }

  dress(places: { isleTrees: ReadonlyArray<readonly [number, number, number, number, number?]>; hang(giants: Array<{ x: number; y: number; z: number; scale: number }>): void }): void {
    const giants: Array<{ x: number; y: number; z: number; scale: number }> = [];
    const caps = { 'cap-blue': 0x3fa8ff, 'cap-teal': 0x46ffbe, 'cap-violet': 0xd45cff } as Record<string, number>;
    for (let i = 0; i < this.count; i++) {
      const p = this.placements[i];
      if (p.family === 'giant' && landDistance('whisper', p.x, p.z) < 0.4) giants.push({ x: p.x, y: this.yOf(i), z: p.z, scale: p.scale });
      if (p.family === 'glowcap' && caps[lookOf(p)]) glowMap.glows.push({ x: p.x, y: this.yOf(i) + 0.55 * p.scale, z: p.z, reach: 1.5 + 1.9 * p.scale, color: new THREE.Color(caps[lookOf(p)]), power: lookOf(p) === 'cap-violet' ? 1.5 : lookOf(p) === 'cap-blue' ? 1.05 : 0.6 });
      if (p.family !== 'glowtree') continue;
      const h = this.models[i].asset.height * p.scale;
      mood.lamps.push({ x: p.x, y: this.yOf(i) + h * 0.72, z: p.z, reach: 5 + 6 * p.scale, color: new THREE.Color(caps[lookOf(p)] ?? 0x54dcff), power: lookOf(p) === 'cap-violet' ? 2.1 : lookOf(p) === 'cap-blue' ? 1.6 : 1.05 });
    }
    places.hang(giants);
    const looks: LookId[] = ['green', 'lime', 'cherry', 'deep', 'cherry-pale'];
    const autumn: LookId[] = ['amber', 'maple', 'gold'];
    const families = ['cloud', 'round', 'cloud'];
    const byModel = new Map<KitModel, number[]>();
    places.isleTrees.forEach((_, i) => {
      const model = this.kit.pick(families[i % 3], i * 7);
      if (model) byModel.set(model, [...(byModel.get(model) ?? []), i]);
    });
    for (const [model, list] of byModel) {
      const g = model.lods[1].clone();
      const tint = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 3), 3);
      g.setAttribute('aTint', tint);
      const mesh = new THREE.InstancedMesh(g, this.material, list.length);
      list.forEach((t, k) => {
        const [x, y, z, scale] = places.isleTrees[t];
        mesh.setMatrixAt(k, _m.compose(_p.set(x, y, z), _q.setFromAxisAngle(_up, t * 2.4), _s.setScalar(scale)));
        tint.setXYZ(k, lookRow(places.isleTrees[t][4] ? autumn[t % 3] : looks[t % looks.length]), Math.sin(t * 3), Math.cos(t * 5));
      });
      mesh.name = 'isle-trees';
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      this.group.add(mesh);
    }
  }

  /** From now on trees and big rocks near by join the slice field (#21/#22). */
  registerSources(): void {
    this.listed = true;
    this.blockAtX = Infinity;
  }

  private registerSource(i: number): void {
    const p = this.placements[i];
    if (!p.destructible || this.sliceIndex[i] >= 0) return;
    const model = this.models[i];
    const height = model.asset.height * p.scale;
    if (p.kind === 'rock' && height < 0.9) return;
    this.sliceIndex[i] = this.host.slices.register({
      id: `scatter-${p.id}`,
      soup: () => this.soupOf(i),
      matrix: (out) => this.matrixOf(i, out),
      x: p.x,
      z: p.z,
      radius: Math.max(0.6, model.asset.radius * p.scale * (p.kind === 'tree' ? 0.55 : 0.9)),
      height,
      interior: (p.kind === 'tree' ? 'wood' : 'stone') as Interior,
      available: () => this.state[i] === 0,
      promote: () => this.breakInstance(i, 2),
      restore: () => (this.heals ? this.growBack(i) : this.restoreInstance(i)),
    });
    this.stats.sources++;
  }

  /* LOD ------------------------------------------------------------------ */

  /** Up from a sapling, with a little overshoot. */
  private growBack(i: number): void {
    this.restoreInstance(i);
    const d = Math.hypot(this.px[i] - this.eyeX, this.pz[i] - this.eyeZ) / (this.reach[i] * this.lodScale);
    const band = LOD[KINDS[this.kind[i]]];
    const lod = d < band[0] ? 0 : d < band[1] ? 1 : d < band[2] ? 2 : -1;
    this.growing.push({ i, t: 0 });
    this.sizeOf(i, 0.04);
    this.place(i, lod < 0 ? -1 : this.lodBucket[i * 3 + lod]);
    this.lodNow[i] = lod;
  }

  private sizeOf(i: number, k: number): void {
    this.matrixOf(i, _m);
    _m.scale(_s.setScalar(k));
    _m.toArray(this.matrices, i * 16);
    const b = this.bucketOf[i];
    if (b < 0) return;
    this.writeSlot(this.buckets[b], this.slotOf[i], i);
    this.buckets[b].dirty = true;
  }

  private heal(dt: number): void {
    this.clock += dt;
    while (this.regrow.length > 0 && this.regrow[0].at <= this.clock) {
      const { i } = this.regrow.shift()!;
      if (this.state[i] === 1) this.growBack(i);
    }
    for (let k = this.growing.length - 1; k >= 0; k--) {
      const g = this.growing[k];
      g.t += dt / GROW;
      const u = Math.min(1, g.t) - 1;
      this.sizeOf(g.i, g.t >= 1 ? 1 : Math.max(0.04, 1 + 2.2 * u * u * u + 1.2 * u * u));
      if (g.t >= 1) this.growing.splice(k, 1);
    }
  }

  /** Its own clock, for the change from one stand-in to the next. */
  private now = 0;
  private readonly crossing: Array<{ i: number; until: number }> = [];
  private readonly cross: Float32Array;
  private eyeX = 0;
  private eyeZ = 0;

  update(eye: THREE.Vector3, dt = 0, hero: THREE.Vector3 = eye): void {
    this.now += dt;
    scatterUniforms.uCross.value = this.now;
    scatterUniforms.uHeroAt.value.set(hero.x, hero.y, hero.z, 0);
    this.settle();
    this.eyeX = eye.x;
    this.eyeZ = eye.z;
    if (this.heals) this.heal(dt);
    const jump = Math.hypot(eye.x - this.lastEye.x, eye.z - this.lastEye.z) > 40;
    this.lastEye.copy(eye);
    if (this.count === 0) return;
    if (Math.hypot(eye.x - this.blockAtX, eye.z - this.blockAtZ) > 12) this.stir(eye.x, eye.z);
    if (this.woods) {
      this.woods.from = LOD.tree[2] * this.lodScale - 6;
      this.woods.hero = hero;
    }
    const n = this.active.length;
    this.flush();
    if (n === 0) return;
    const steps = jump ? n : Math.min(n, LOD_SLICE);
    for (let k = 0; k < steps; k++) {
      const i = this.active[this.cursor];
      this.cursor = (this.cursor + 1) % n;
      if (this.state[i] !== 0) continue;
      const dx = this.px[i] - eye.x;
      const dz = this.pz[i] - eye.z;
      const d = Math.sqrt(dx * dx + dz * dz) / (this.reach[i] * this.lodScale);
      const band = LOD[KINDS[this.kind[i]]];
      const lod = d < band[0] ? 0 : d < band[1] ? 1 : d < band[2] ? 2 : -1;
      // On the line between two it does not go to and fro.
      if (!jump && lod !== this.lodNow[i] && this.lodNow[i] >= 0 && Math.abs(d - band[lod < 0 ? 2 : Math.min(lod, this.lodNow[i])]) < 1.5) continue;
      if (lod === this.lodNow[i]) continue;
      const b = lod < 0 ? -1 : this.lodBucket[i * 3 + lod];
      if (jump) this.place(i, b);
      else this.turnInto(i, b);
      this.lodNow[i] = lod;
    }
    if (jump || this.cursor < LOD_SLICE) this.countLods();
    this.flush();
  }

  private countLods(): void {
    const lod = this.stats.lod;
    lod[0] = lod[1] = lod[2] = 0;
    let visible = 0;
    for (const i of this.active) {
      const l = this.lodNow[i];
      if (l >= 0 && this.state[i] === 0) {
        lod[l]++;
        visible++;
      }
    }
    this.stats.visible = visible;
  }

  /* Ground --------------------------------------------------------------- */

  private yOf(i: number): number {
    return this.seated[i] ? this.py[i] : this.host.heightAt(this.px[i], this.pz[i]);
  }

  private seat(i: number): void {
    this.seated[i] = 1;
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
          if (this.seated[i]) this.seat(i);
        }
      }
    }
  }

  private cellKey(x: number, z: number): number {
    return Math.floor(x / GRID) * 4096 + Math.floor(z / GRID);
  }

  /* Colliders ------------------------------------------------------------ */

  private addCollider(i: number): void {
    if (this.colliders[i]) return;
    if (!this.seated[i]) this.seat(i);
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
    const look: Look = LOOKS[lookOf(p)];
    const [lo, mid, hi, bark0, bark1] = [look.lo, look.mid, look.hi, look.bark?.[0] ?? PAL.barkLight, look.bark?.[1] ?? PAL.barkDeep].map((h) => new THREE.Color(h));
    const pos = model.positions;
    const paint = model.paint;
    const { order, parts } = connectedParts(pos);
    const positions = new Float32Array(pos.length);
    const colors = new Float32Array(pos.length);
    let v = 0;
    for (const t of order) {
      for (let k = 0; k < 3; k++) {
        const src = t * 3 + k;
        positions.set(pos.subarray(src * 3, src * 3 + 3), v * 3);
        const shade = paint[src * 4] / 255;
        const ramp = paint[src * 4 + 1];
        if (ramp === RAMP_BARK) _c.copy(bark0).lerp(bark1, shade);
        else if (ramp === RAMP_GLOW) _c.set(look.glow ?? 0xffffff);
        // The inside of the crown: the falling piece grows its leaves over it.
        else if (ramp === RAMP_FOLIAGE && look.spray !== undefined && p.kind === 'tree') crownColor(look, _c);
        else if (shade > 0.5) _c.copy(mid).lerp(lo, shade * 2 - 1);
        else _c.copy(hi).lerp(mid, shade * 2);
        colors[v * 3] = _c.r;
        colors[v * 3 + 1] = _c.g;
        colors[v * 3 + 2] = _c.b;
        v++;
      }
    }
    return { positions, colors, parts };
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
    } else {
      this.breakInstance(i, 1);
      if (this.heals) this.regrow.push({ i, at: this.clock + REGROW_SMALL });
    }
  }

  private colorOf(i: number): number {
    return LOOKS[lookOf(this.placements[i])].mid;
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
    if (Math.hypot(this.px[i] - this.eyeX, this.pz[i] - this.eyeZ) < SOLID) this.addCollider(i);
    if (!this.heals) this.lastEye.set(Infinity, 0, Infinity);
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
    this.regrow.length = this.growing.length = 0;
    for (let i = 0; i < this.count; i++) if (this.state[i] !== 0) this.restoreInstance(i);
    this.lastEye.set(Infinity, 0, Infinity);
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

  /** #139: how high the crown over this spot begins; -Infinity under open sky. */
  crownOver(x: number, z: number): number {
    let low = -Infinity;
    for (let c = Math.floor((x - 7) / GRID); c <= Math.floor((x + 7) / GRID); c++) {
      for (let r = Math.floor((z - 7) / GRID); r <= Math.floor((z + 7) / GRID); r++) {
        const list = this.grid.get(c * 4096 + r);
        if (!list) continue;
        for (const i of list) {
          const p = this.placements[i];
          if (this.state[i] !== 0 || p.kind !== 'tree') continue;
          const a = this.models[i].asset;
          if (Math.hypot(this.px[i] - x, this.pz[i] - z) > a.radius * p.scale * 0.85) continue;
          low = Math.max(low, this.yOf(i) + a.height * p.scale * (p.family.startsWith('pine') ? 0.3 : 0.5));
        }
      }
    }
    return low;
  }

  /** Does a standing trunk or rock take up this spot (#140)? */
  trunkAt(x: number, z: number, spare: number): boolean {
    const c0 = Math.floor((x - 3) / GRID);
    const r0 = Math.floor((z - 3) / GRID);
    for (let c = c0; c <= Math.floor((x + 3) / GRID); c++) {
      for (let r = r0; r <= Math.floor((z + 3) / GRID); r++) {
        const list = this.grid.get(c * 4096 + r);
        if (!list) continue;
        for (const i of list) {
          const p = this.placements[i];
          if (this.state[i] !== 0 || p.kind === 'bush' || (p.kind === 'mushroom' && p.scale < 1.6)) continue;
          if (Math.hypot(this.px[i] - x, this.pz[i] - z) < spare + (p.kind === 'rock' ? this.models[i].asset.radius * p.scale * 0.8 : 0.3 * p.scale)) return true;
        }
      }
    }
    return false;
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
    this.woods?.dispose();
    for (let i = 0; i < this.count; i++) this.removeCollider(i);
    for (const bucket of this.buckets) {
      bucket.mesh.geometry.dispose();
      bucket.mesh.dispose();
    }
    this.group.clear();
    this.material.dispose();
    for (const m of this.passes) m.dispose();
    this.shade.dispose();
  }
}

const KINDS: ScatterKind[] = ['tree', 'bush', 'rock', 'mushroom'];
