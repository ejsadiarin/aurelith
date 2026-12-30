import * as THREE from 'three';
import type { MeshShape, Physics } from '../../physics/Physics';
import { masonry } from '../anime/masonry';
import { faceOf, FACE, kingdomPlan, TONE, type Block, type Paving, type Royal, type Shape, type Stand } from './plan';

const CELL = 128;

/** Unit shapes standing on y = 0, one metre each way. */
function unit(shape: Shape): THREE.BufferGeometry {
  if (shape === 'box') return new THREE.BoxGeometry(1, 1, 1).toNonIndexed().translate(0, 0.5, 0);
  if (shape === 'round') return new THREE.CylinderGeometry(0.5, 0.5, 1, 14).toNonIndexed().translate(0, 0.5, 0);
  if (shape === 'cone') return new THREE.ConeGeometry(0.5, 1, 12).toNonIndexed().translate(0, 0.5, 0);
  // A gable, its ridge along x.
  const [a, b, c, d, e, f] = [[-0.5, 0, -0.5], [0.5, 0, -0.5], [0.5, 0, 0.5], [-0.5, 0, 0.5], [-0.5, 1, 0], [0.5, 1, 0]];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([d, c, f, d, f, e, b, a, e, b, e, f, a, d, e, c, b, f, a, b, c, a, c, d].flat(), 3));
  return g;
}

/** The kingdom in grey blocks (#264): one solid mesh for every 90 m of it. Only a plan to walk through. */
export class KingdomBlocks {
  readonly group = new THREE.Group();
  /** What stands there for real, for `CapitalScene`. */
  readonly city: readonly Stand[];
  private readonly paving = masonry('town');
  private readonly water = new THREE.MeshStandardMaterial({ color: 0x3f9fc4, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.86 });
  private readonly material = masonry('castle');

  constructor(physics: Physics, ground: (x: number, z: number) => number, royal: Royal) {
    this.group.name = 'kingdom-blocks';
    this.paving.side = THREE.DoubleSide;
    this.paving.polygonOffset = true;
    this.paving.polygonOffsetFactor = -2;
    this.paving.polygonOffsetUnits = -4;
    const shapes = { box: unit('box'), roof: unit('roof'), round: unit('round'), cone: unit('cone') };
    const cells = new Map<string, Block[]>();
    const plan = kingdomPlan(ground, royal);
    this.city = plan.city;
    for (const b of plan.blocks) {
      const key = `${Math.floor(b.x / CELL)},${Math.floor(b.z / CELL)}`;
      const list = cells.get(key);
      if (list) list.push(b);
      else cells.set(key, [b]);
    }
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const v = new THREE.Vector3();
    const tone = new THREE.Color();
    for (const blocks of cells.values()) {
      const position: number[] = [];
      const color: number[] = [];
      for (const b of blocks) {
        m.compose(new THREE.Vector3(b.x, b.y, b.z), q.setFromAxisAngle(up, b.yaw), new THREE.Vector3(b.w, b.h, b.d));
        tone.setHex(b.tone);
        const face = faceOf(b.tone);
        const src = shapes[b.shape].getAttribute('position');
        for (let i = 0; i < src.count; i++) {
          v.fromBufferAttribute(src, i).applyMatrix4(m);
          position.push(v.x, v.y, v.z);
          color.push(tone.r, tone.g, tone.b, face);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(color, 4));
      g.computeVertexNormals();
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, this.material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      const { center, radius } = g.boundingSphere!;
      physics.addTrimeshLater({ x: center.x, z: center.z, r: radius }, (): MeshShape => ({ v: Float32Array.from(position), index: Uint32Array.from({ length: position.length / 3 }, (_, i) => i) }));
    }
    for (const s of Object.values(shapes)) s.dispose();
    this.pave(plan.paving, ground);
    for (const p of plan.pools) {
      const g = new THREE.RingGeometry(p.inner, p.r, p.inner ? 160 : 28).rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(g, this.water);
      mesh.position.set(p.x, p.y, p.z);
      this.group.add(mesh);
    }
  }

  /** Slabs laid on the land, a hand above it: only to look at. */
  private pave(paving: readonly Paving[], ground: (x: number, z: number) => number): void {
    const cells = new Map<string, number[]>();
    const quad = (a: number[], b: number[], c: number[], d: number[]): void => {
      const key = `${Math.floor(a[0] / (CELL * 2))},${Math.floor(a[1] / (CELL * 2))}`;
      let out = cells.get(key);
      if (!out) cells.set(key, (out = []));
      for (const [x, z] of [a, b, c, a, c, d]) out.push(x, ground(x, z) + 0.12, z);
    };
    for (const p of paving) {
      if ('r' in p) {
        const rings = Math.ceil(p.r / 4);
        const n = Math.ceil(p.r * 1.4);
        for (let k = Math.round(((p.hole ?? 0) / p.r) * rings); k < rings; k++) {
          for (let i = 0; i < n; i++) {
            const at = (r: number, j: number): number[] => [p.x + Math.cos((j / n) * Math.PI * 2) * r * (p.r / rings), p.z + Math.sin((j / n) * Math.PI * 2) * r * (p.r / rings)];
            quad(at(k, i), at(k, i + 1), at(k + 1, i + 1), at(k + 1, i));
          }
        }
        continue;
      }
      const across = p.half > 5 ? 6 : 2;
      for (let k = 1; k < p.pts.length; k++) {
        const [[ax, az], [bx, bz]] = [p.pts[k - 1], p.pts[k]];
        const len = Math.hypot(bx - ax, bz - az);
        const [tx, tz] = [(bx - ax) / len, (bz - az) / len];
        const n = Math.ceil(len / 2.5);
        for (let i = 0; i < n; i++) {
          for (let j = 0; j < across; j++) {
            const at = (u: number, v: number): number[] => {
              const [f, s] = [(u / n) * len, (v / across) * p.half * 2 - p.half];
              return [ax + tx * f - tz * s, az + tz * f + tx * s];
            };
            quad(at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j));
          }
        }
      }
    }
    const tone = new THREE.Color(0xb3a58c);
    for (const position of cells.values()) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(position.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: position.length / 3 }, () => [tone.r, tone.g, tone.b, FACE.slabs]).flat(), 4));
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, this.paving);
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
  }

  dispose(): void {
    this.group.traverse((o) => void (o instanceof THREE.Mesh && o.geometry.dispose()));
    this.material.dispose();
    this.paving.dispose();
    this.water.dispose();
  }
}
