import * as THREE from 'three';
import type * as Rapier from '@dimforge/rapier3d-compat';
import { damp } from '../../visuals/characters/ProceduralKit';
import { LAYER, type Physics } from '../../physics/Physics';
import type { Piece } from '../anime/Places';
import { roomUniforms } from '../anime/made';
import { mood } from '../anime/moods';
import { HOME, homeMesh, homeToWorld, inDoorway } from './home';

export interface HomeHost {
  ground(x: number, z: number): number;
  physics: Physics;
  made: THREE.Material;
  glow: THREE.Material;
}

/** Further off than this neither the fire nor the door is looked at, m. */
const NEAR = 70;

/** #236: the house one can walk into: its model, its walls, its door, its lamps. Measures: `home.ts`. */
export class HomeScene {
  readonly group = new THREE.Group();
  /** The ground it stands on; the floor is `HOME.floor` over it. */
  readonly level: number;
  open = false;
  private swing = 0;
  private readonly door: THREE.Mesh | null;
  private readonly fire: THREE.Mesh | null;
  private readonly leaf: Rapier.Collider | null;

  constructor(pieces: ReadonlyMap<string, Piece>, host: HomeHost) {
    this.group.name = 'home';
    // On its highest corner, less a hand's breadth: the land under it never comes through the floor.
    let level = -Infinity;
    for (const x of [-1, 0, 1]) for (const z of [-1, 0, 1]) {
      const at = homeToWorld(x * HOME.halfX, z * HOME.halfZ);
      level = Math.max(level, host.ground(at.x, at.z) - 0.1);
    }
    this.level = level;
    this.group.position.set(HOME.x, level, HOME.z);
    this.group.rotation.y = HOME.yaw;
    const add = (name: string, material: THREE.Material, shadow: boolean): THREE.Mesh | null => {
      const piece = pieces.get(name);
      if (!piece) return null;
      const mesh = new THREE.Mesh(piece.geometry, material);
      mesh.name = name;
      mesh.castShadow = mesh.receiveShadow = shadow;
      this.group.add(mesh);
      return mesh;
    };
    add('home', host.made, true);
    add('home-glow', host.glow, false);
    this.door = add('home-door', host.made, true);
    this.fire = add('home-fire', host.glow, false);
    const hinge = HOME.door.x - HOME.door.wide / 2 + 0.015;
    this.door?.position.set(hinge, HOME.floor + 0.02, HOME.halfZ - HOME.wall / 2);
    this.fire?.position.set(HOME.halfX - HOME.wall - 0.3, HOME.floor + 0.24, 0.5);
    this.group.updateMatrixWorld(true);
    roomUniforms.uRoom.value.set(level + HOME.floor - 0.1, level + HOME.ceiling + 0.08);

    const p = new THREE.Vector3();
    const { v, index } = homeMesh();
    for (let i = 0; i < v.length; i += 3) p.fromArray(v, i).applyMatrix4(this.group.matrixWorld).toArray(v, i);
    host.physics.addTrimesh(v, index, LAYER.STATIC);
    const corners = new Float32Array(24);
    for (let i = 0; i < 8; i++) {
      p.set(HOME.door.x + (i & 1 ? 0.5 : -0.5) * HOME.door.wide, HOME.floor + (i & 2 ? HOME.door.high : 0), HOME.halfZ - HOME.wall / 2 + (i & 4 ? 0.06 : -0.06));
      p.applyMatrix4(this.group.matrixWorld).toArray(corners, i * 3);
    }
    this.leaf = host.physics.addHull(corners, LAYER.STATIC);

    const lamp = (x: number, y: number, z: number, reach: number, color: number, power: number, steady?: number): void => {
      p.set(x, y, z).applyMatrix4(this.group.matrixWorld);
      mood.lamps.push({ x: p.x, y: p.y, z: p.z, reach, color: new THREE.Color(color), power, steady });
    };
    lamp(-0.2, 2.62, -0.1, 6.6, 0xffe0b8, 1.15, 0.8);
    lamp(2.75, 0.95, 0.5, 4.6, 0xffbe88, 1.3, 0.8);
    lamp(-3.1, 1.3, -0.98, 2.8, 0xffd09a, 0.8, 0.7);
    lamp(1.3, 2.35, HOME.halfZ + 0.45, 6, 0xffb868, 0.9);
  }

  /** The middle of the doorway in the world, at the height of a hand. */
  doorAt(out: THREE.Vector3): THREE.Vector3 {
    return out.set(HOME.door.x, HOME.floor + 1.1, HOME.halfZ).applyMatrix4(this.group.matrixWorld);
  }

  /** Where its smoke comes from. */
  get chimney(): THREE.Vector3 {
    return new THREE.Vector3(HOME.halfX + 0.34, 7.45, 0.5).applyMatrix4(this.group.matrixWorld);
  }

  /** A place in it as the world has it; `y` over the floor. */
  spot(x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3 {
    return out.set(x, HOME.floor + y, z).applyMatrix4(this.group.matrixWorld);
  }

  /** Opens or shuts it; false while somebody stands in the way. */
  turnDoor(open: boolean, who: { x: number; z: number }): boolean {
    if (!open && inDoorway(who.x, who.z)) return false;
    this.open = open;
    // An open door is no wall: nobody is ever pinned behind it.
    this.leaf?.setEnabled(!open);
    return true;
  }

  update(dt: number, time: number, eye: THREE.Vector3): void {
    if (Math.abs(eye.x - HOME.x) > NEAR || Math.abs(eye.z - HOME.z) > NEAR) return;
    const goal = this.open ? HOME.door.swing : 0;
    if (this.door && Math.abs(goal - this.swing) > 1e-4) {
      this.swing = damp(this.swing, goal, 5.5, dt);
      this.door.rotation.y = this.swing;
    }
    if (this.fire) {
      const k = Math.sin(time * 9.1) * 0.07 + Math.sin(time * 14.7 + 1.3) * 0.06;
      this.fire.scale.set(1 - k * 0.4, 1 + k + 0.05 * Math.sin(time * 23), 1 + k * 0.3);
      this.fire.rotation.y = Math.sin(time * 1.7) * 0.25;
    }
  }
}
