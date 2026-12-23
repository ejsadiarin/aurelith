/**
 * Raised cover in the world (#77): one instanced mesh per kind, a static
 * collider per block (walkers, debris, camera rays), and a slice-field source
 * per block, so walls are cut by blades and shatter into the same debris as
 * everything else. Pooled: raising a wall creates no GPU resources.
 */
import * as THREE from 'three';
import type { SliceField, SliceSource } from '../../destruction/SliceField';
import { wholeSoup } from '../../destruction/Slicer';
import { hash3 } from '../../world/noise';
import { LAYER, type Physics, type Rapier } from '../../physics/Physics';
import { COVER, type Cover, type CoverField, type CoverLook, type CoverSegment } from './CoverField';
import { buildGlacierBlock, buildIceSpike, buildPillar, buildRidge, buildStoneBlock, iceMaterial, shadowOnly, stoneMaterial } from './coverMesh';

/** Seconds the rubble of a wall stays. */
const RUBBLE_LIFE = 9;
/** A source parked out of every query's reach. */
const AWAY = 1e7;
/** Blocks reach this far into the ground. */
const ROOT = 0.35;

const LOOKS: readonly CoverLook[] = ['stone', 'ice', 'pillar', 'ridge', 'glacier'];

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _side = new THREE.Vector3(1, 0, 0);
const _ahead = new THREE.Vector3(0, 0, 1);
const _lean = new THREE.Quaternion();

interface BlockSource extends SliceSource {
  x: number;
  z: number;
  radius: number;
  height: number;
  baseY: number;
}

interface Block {
  collider: Rapier.Collider | null;
  physics: Physics | null;
  up: boolean;
  /** The rules already know it is going (a shatter), so `promote` must not report back. */
  leaving: boolean;
  /** Slice source per zone's field, made on first use. */
  sources: Map<SliceField, { index: number; source: BlockSource }>;
}

export interface CoverWorld {
  physics(): Physics;
  slices(): SliceField;
}

export class CoverBodies {
  readonly group = new THREE.Group();
  private readonly geometry: Record<CoverLook, THREE.BufferGeometry> = { stone: buildStoneBlock(), ice: buildIceSpike(), pillar: buildPillar(), ridge: buildRidge(), glacier: buildGlacierBlock() };
  private readonly rock = stoneMaterial();
  private readonly material: Record<CoverLook, THREE.Material> = { stone: this.rock, ice: iceMaterial(), pillar: this.rock, ridge: this.rock, glacier: shadowOnly() };
  private readonly mesh: Record<CoverLook, THREE.InstancedMesh>;
  private readonly blocks: Block[] = [];
  private moving = false;
  /** #101: blocks broken while this is set fly off with it (m/s). */
  push: { x: number; y: number; z: number } | null = null;

  constructor(
    private readonly field: CoverField,
    private readonly world: CoverWorld,
  ) {
    this.group.name = 'raised-cover';
    const make = (kind: CoverLook, count: number): THREE.InstancedMesh => {
      const mesh = new THREE.InstancedMesh(this.geometry[kind], this.material[kind], count);
      mesh.name = `cover-${kind}`;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.group.add(mesh);
      return mesh;
    };
    const blocks = COVER.maxStone * COVER.maxSegments;
    this.mesh = { stone: make('stone', blocks), ice: make('ice', COVER.maxIce * COVER.maxSegments), pillar: make('pillar', COVER.maxStone), ridge: make('ridge', blocks), glacier: make('glacier', COVER.maxIce * COVER.maxSegments) };
    for (let i = 0; i < field.covers.length * COVER.maxSegments; i++) this.blocks.push({ collider: null, physics: null, up: false, leaving: false, sources: new Map() });
  }

  /** #101: for the matter kit, which draws them as clear ice. */
  get glacier(): THREE.InstancedMesh {
    return this.mesh.glacier;
  }

  private matrixOf(s: CoverSegment, out: THREE.Matrix4, rise = s.rise): THREE.Matrix4 {
    const h = s.height + ROOT;
    // Slides up out of the ground whole; it doesn't stretch.
    _p.set(s.x, s.y - ROOT - (1 - rise) * h, s.z);
    _q.setFromAxisAngle(_up, s.yaw);
    if (s.look === 'stone') {
      // No two blocks alike: every other one is seen from behind, all lean a little.
      const h1 = hash3(s.index, Math.round(s.x * 10), 3, 17) - 0.5;
      if (s.index % 2) _q.multiply(_lean.setFromAxisAngle(_up, Math.PI));
      _q.multiply(_lean.setFromAxisAngle(_ahead, h1 * 0.2)).multiply(_lean.setFromAxisAngle(_side, (h1 > 0 ? 0.5 - h1 : -0.5 - h1) * 0.16));
    }
    _s.set(s.halfWidth * 2, h, s.halfThick * 2);
    return out.compose(_p, _q, _s);
  }

  /** The ground under a block was dug away: it settles onto what is left. */
  reseat(cover: Cover, s: CoverSegment, y: number): void {
    const block = this.blocks[s.index];
    if (!block.up || !block.physics) return;
    s.y = y;
    this.drop(block);
    block.collider = block.physics.addHull(this.hull(s), LAYER.MEMBER);
    const entry = block.sources.get(this.world.slices());
    if (entry) entry.source.baseY = y;
    this.moving = true;
  }

  private hull(s: CoverSegment): Float32Array {
    const points = new Float32Array(24);
    let o = 0;
    // Ice and a ridge's teeth are narrower at the tip.
    const tip = s.look === 'ice' ? 0.25 : s.look === 'ridge' ? 0.5 : 1;
    for (const y of [s.y - ROOT, s.y + s.height]) {
      const k = y > s.y ? tip : 1;
      for (const u of [-1, 1]) {
        for (const w of [-1, 1]) {
          points[o++] = s.x + (s.cos * u * s.halfWidth + s.sin * w * s.halfThick) * k;
          points[o++] = y;
          points[o++] = s.z + (-s.sin * u * s.halfWidth + s.cos * w * s.halfThick) * k;
        }
      }
    }
    return points;
  }

  raise(cover: Cover): void {
    const physics = this.world.physics();
    const slices = this.world.slices();
    for (let i = 0; i < cover.used; i++) {
      const s = cover.segments[i];
      const block = this.blocks[s.index];
      this.drop(block);
      block.up = true;
      block.leaving = false;
      block.physics = physics;
      if (cover.soft <= 0) block.collider = physics.addHull(this.hull(s), LAYER.MEMBER);
      const { index, source } = this.sourceFor(block, s, slices);
      source.x = s.x;
      source.z = s.z;
      source.radius = Math.max(s.halfWidth, s.halfThick);
      source.height = s.height;
      source.baseY = s.y;
      slices.renewSource(index);
    }
    this.moving = true;
  }

  /** #101: standing blocks grew: new colliders and cut heights. */
  lift(cover: Cover): void {
    for (let i = 0; i < cover.used; i++) {
      const s = cover.segments[i];
      const block = this.blocks[s.index];
      if (!s.standing || !block.up || !block.physics) continue;
      this.drop(block);
      if (cover.soft <= 0) block.collider = block.physics.addHull(this.hull(s), LAYER.MEMBER);
      const entry = block.sources.get(this.world.slices());
      if (entry) entry.source.height = s.height;
    }
    this.moving = true;
  }

  private sourceFor(block: Block, s: CoverSegment, slices: SliceField): { index: number; source: BlockSource } {
    const known = block.sources.get(slices);
    if (known) return known;
    const source: BlockSource = {
      id: `cover-${s.kind}-${s.index}`,
      x: AWAY,
      z: AWAY,
      radius: 1,
      height: 1,
      baseY: 0,
      // Bastion and its kin are ground: broken open they show soil, not grey rock.
      interior: s.kind === 'ice' ? 'ice' : 'earth',
      life: RUBBLE_LIFE,
      soup: () => {
        const g = this.geometry[s.look];
        return wholeSoup(
          (g.getAttribute('position') as THREE.BufferAttribute).array as Float32Array,
          (g.getAttribute('color') as THREE.BufferAttribute).array as Float32Array,
          g.userData.parts as Int32Array | undefined,
        );
      },
      matrix: (out) => this.matrixOf(s, out),
      available: () => block.up,
      promote: () => {
        // Cut in two by a blade: the rules hear of it here.
        if (!block.leaving) this.field.taken(s.index);
        this.lower(block, source);
      },
      restore: () => undefined,
    };
    const entry = { index: slices.register(source), source };
    block.sources.set(slices, entry);
    return entry;
  }

  private lower(block: Block, source: BlockSource): void {
    block.up = false;
    source.x = source.z = AWAY;
    this.drop(block);
    this.moving = true;
  }

  /** The rules took a block: `quiet` just removes it, otherwise it bursts away from the blow. */
  break(s: CoverSegment, fromX: number, fromZ: number, power: number, quiet: boolean): void {
    const block = this.blocks[s.index];
    if (!block.up) return;
    const slices = this.world.slices();
    const entry = block.sources.get(slices);
    block.leaving = true;
    this.drop(block);
    this.moving = true;
    if (quiet || !entry) {
      block.up = false;
      if (entry) entry.source.x = entry.source.z = AWAY;
      return;
    }
    // The blow lands on the near face, at chest height.
    const dx = s.x - fromX;
    const dz = s.z - fromZ;
    const d = Math.hypot(dx, dz) || 1;
    const at = { x: s.x - (dx / d) * s.halfThick, y: s.y + s.height * 0.45, z: s.z - (dz / d) * s.halfThick };
    const push = this.push;
    slices.defer(() => {
      if (!block.up || !block.leaving) return;
      if (slices.shatterSource(entry.index, at, 4 + Math.min(7, power), undefined, push) === 0) this.lower(block, entry.source);
    });
  }

  private drop(block: Block): void {
    if (block.collider) block.physics?.removeCollider(block.collider);
    block.collider = null;
  }

  /** Write the instances; only while something rises, sinks or just went. */
  update(): void {
    let moving = false;
    for (const c of this.field.covers) {
      if (!c.active) continue;
      // The hero has been set down on it: now it carries them.
      for (let i = 0; i < c.used && c.soft <= 0; i++) {
        const block = this.blocks[c.segments[i].index];
        if (block.up && !block.leaving && !block.collider && block.physics) block.collider = block.physics.addHull(this.hull(c.segments[i]), LAYER.MEMBER);
      }
      for (let i = 0; i < c.used; i++) if (c.segments[i].standing && c.segments[i].rise < 1) moving = true;
    }
    if (!moving && !this.moving) return;
    this.moving = moving;
    const { mesh } = this;
    for (const look of LOOKS) mesh[look].count = 0;
    for (const c of this.field.covers) {
      for (let i = 0; i < c.used; i++) {
        const s = c.segments[i];
        if (!this.blocks[s.index].up) continue;
        this.matrixOf(s, _m);
        const drawn = mesh[s.look];
        drawn.setMatrixAt(drawn.count++, _m);
      }
    }
    for (const look of LOOKS) mesh[look].instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    for (const block of this.blocks) this.drop(block);
    for (const kind of LOOKS) {
      this.mesh[kind].dispose();
      this.geometry[kind].dispose();
      this.material[kind].dispose();
    }
    this.group.removeFromParent();
  }
}
