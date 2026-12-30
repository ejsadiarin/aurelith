import * as THREE from 'three';
import type { MeshShape, Physics } from '../../physics/Physics';
import { kingdomBlocks, type Block, type Royal, type Shape } from './plan';

const CELL = 90;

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
  private readonly material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true });

  constructor(physics: Physics, ground: (x: number, z: number) => number, brook: (x: number, z: number) => number, royal: Royal) {
    this.group.name = 'kingdom-blocks';
    const shapes = { box: unit('box'), roof: unit('roof'), round: unit('round'), cone: unit('cone') };
    const cells = new Map<string, Block[]>();
    for (const b of kingdomBlocks(ground, brook, royal)) {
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
        const src = shapes[b.shape].getAttribute('position');
        for (let i = 0; i < src.count; i++) {
          v.fromBufferAttribute(src, i).applyMatrix4(m);
          position.push(v.x, v.y, v.z);
          color.push(tone.r, tone.g, tone.b);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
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
  }

  dispose(): void {
    this.group.traverse((o) => void (o instanceof THREE.Mesh && o.geometry.dispose()));
    this.material.dispose();
  }
}
