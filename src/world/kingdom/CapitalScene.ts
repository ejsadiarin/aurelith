import * as THREE from 'three';
import type { MeshShape, Physics } from '../../physics/Physics';
import { masonry } from '../anime/masonry';
import type { Piece } from '../anime/Places';
import { AXIS, onAxis } from './plan';

/** The first finished stretch of the King's Way (#265), metres from the castle: between the two outermost ring streets. */
export const FINISHED = { from: 367, to: 403, half: 11.2 } as const;

/** Houses by the street, in order from the castle outward: piece, its width, how deep it is. */
const NORTH = [['cd-common-a', 7, 7.6], ['cd-tavern', 15.7, 9], ['cd-common-a', 7, 7.6]] as const;
const SOUTH = [['cd-common-b', 9, 8], ['cd-common-a', 7, 7.6], ['cd-common-b', 9, 8]] as const;

/** Caldrath's real houses and streets, from assets-src/blender/world/caldrath.py. Every kind is one instanced draw. Solid. */
export class CapitalScene {
  readonly group = new THREE.Group();
  private readonly stone = masonry('town');
  private readonly glass = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, emissive: 0xffa94f, emissiveIntensity: 0.55 });
  private readonly stands = new Map<string, THREE.Matrix4[]>();

  constructor(private readonly pieces: ReadonlyMap<string, Piece>, private readonly physics: Physics, ground: (x: number, z: number) => number) {
    this.group.name = 'capital';
    const along = Math.atan2(AXIS.x, AXIS.z);
    for (let f = FINISHED.from + 3; f < FINISHED.to; f += 6) {
      const [x, z] = onAxis(f);
      this.stand('cd-street', x, ground(x, z) + 0.13, z, along);
    }
    for (const [side, row] of [[-1, NORTH], [1, SOUTH]] as const) {
      const long = row.reduce((sum, [, w]) => sum + w + 0.75, -0.75);
      let f = (FINISHED.from + FINISHED.to) / 2 - long / 2;
      // Turned to the street: a front looks along +z.
      const yaw = Math.atan2(AXIS.z * side, -AXIS.x * side);
      for (const [name, w, deep] of row) {
        // The tavern's corner of arches stands beside its middle.
        const middle = name === 'cd-tavern' ? (side < 0 ? 5.75 : w - 5.75) : w / 2;
        const [x, z] = onAxis(f + middle, side * (FINISHED.half + deep / 2));
        this.stand(name, x, ground(x, z) + 0.34, z, yaw);
        f += w + 0.75;
      }
      for (let i = 0; i < 4; i++) {
        const [x, z] = onAxis(FINISHED.from + 4 + i * 9.4, side * 7.95);
        this.stand('cd-lamp', x, ground(x, z) + 0.32, z, along);
      }
    }
    for (const [name, at] of this.stands) this.draw(name, at);
  }

  private stand(name: string, x: number, y: number, z: number, yaw: number): void {
    const m = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z);
    const list = this.stands.get(name);
    if (list) list.push(m);
    else this.stands.set(name, [m]);
  }

  private draw(name: string, at: THREE.Matrix4[]): void {
    for (const part of [name, `${name}-glass`]) {
      const piece = this.pieces.get(part);
      if (!piece) continue;
      const own = part === name;
      const mesh = new THREE.InstancedMesh(piece.geometry, own ? this.stone : this.glass, at.length);
      at.forEach((m, i) => {
        mesh.setMatrixAt(i, m);
        if (own) this.collide(piece.geometry, m);
      });
      mesh.name = part;
      mesh.castShadow = own;
      mesh.receiveShadow = own;
      mesh.computeBoundingSphere();
      this.group.add(mesh);
    }
  }

  private collide(g: THREE.BufferGeometry, m: THREE.Matrix4): void {
    if (!g.boundingSphere) g.computeBoundingSphere();
    const ball = g.boundingSphere!.clone().applyMatrix4(m);
    this.physics.addTrimeshLater({ x: ball.center.x, z: ball.center.z, r: ball.radius }, (): MeshShape => {
      const src = g.getAttribute('position');
      const p = new THREE.Vector3();
      const v = new Float32Array(src.count * 3);
      for (let i = 0; i < src.count; i++) p.fromBufferAttribute(src, i).applyMatrix4(m).toArray(v, i * 3);
      return { v, index: g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({ length: src.count }, (_, i) => i) };
    });
  }
}
