import * as THREE from 'three';
import type { Piece } from '../anime/Places';
import { MOOD, mood, type Lamp } from '../anime/moods';
import { seaHeight } from '../anime/swash';
import { inland } from '../atlas';
import { boatAt, BOATS, ROWERS, type Afloat } from './boats';
import { HARBOUR } from './harbour';

/** Beyond this the light version, beyond the other nothing, metres. */
const [NEAR, FAR] = [55, 1200];
/** A sail is set or taken in only where nobody stands beside it. */
const UNWATCHED = 45;

interface Afloats {
  o: THREE.Group;
  /** Sail up; furled. Each: near, light. */
  looks: ReadonlyArray<readonly [THREE.Object3D, THREE.Object3D]>;
  look: number;
  /** -1: a rowing boat that stays. */
  trip: number;
  half: number;
  /** Its lantern at the stern. */
  lamp?: Lamp;
}

/** The boats of Caldrath's harbour (#279): `boats.ts` says where, the sea how high. Nobody boards them; no colliders. */
export class HarbourBoats {
  readonly group = new THREE.Group();
  private readonly all: Afloats[] = [];
  private readonly at: Afloat = { x: 0, z: 0, yaw: 0, speed: 0, berthed: true };
  private readonly ball = new THREE.Sphere(new THREE.Vector3(), 9);

  constructor(pieces: ReadonlyMap<string, Piece>, wood: THREE.Material, glass: THREE.Material) {
    this.group.name = 'harbour-boats';
    if (!pieces.has('cd-boat-a')) return;
    const look = (name: string): THREE.Object3D => {
      const o = new THREE.Group();
      for (const part of [name, `${name}-glass`]) {
        const piece = pieces.get(part);
        if (!piece) continue;
        const mesh = new THREE.Mesh(piece.geometry, part === name ? wood : glass);
        mesh.castShadow = mesh.receiveShadow = part === name;
        o.add(mesh);
      }
      return o;
    };
    const boat = (names: readonly string[], trip: number, half: number): Afloats => {
      const o = new THREE.Group();
      o.rotation.order = 'YXZ';
      const looks = names.map((n) => [look(n), look(`${n}-lite`)] as const);
      for (const pair of looks) o.add(...pair);
      this.group.add(o);
      return { o, looks, look: 0, trip, half };
    };
    for (let i = 0; i < BOATS; i++) {
      const lamp: Lamp = { x: HARBOUR.x, y: 2.1, z: HARBOUR.z + 140, reach: 9, color: new THREE.Color(1, 0.6, 0.26), power: 1, moves: true };
      mood.lamps.push(lamp);
      this.all.push({ ...boat(['cd-boat-b', 'cd-boat-sail'], i, 4), lamp });
    }
    ROWERS.forEach(([dx, dz, yaw]) => {
      const rower = boat(['cd-boat-a'], -1, 2.8);
      rower.o.position.set(HARBOUR.x + dx, 0, HARBOUR.z + dz);
      rower.o.rotation.y = yaw;
      this.all.push(rower);
    });
  }

  /** Right before a frame is drawn. */
  update(eye: THREE.Vector3, seen: THREE.Frustum, hour: number): void {
    const near = Math.hypot(eye.x - HARBOUR.x, eye.z - HARBOUR.z - 200) < FAR + 400;
    this.group.visible = near;
    if (!near) return;
    const t = MOOD[26];
    for (let i = 0; i < this.all.length; i++) {
      const b = this.all[i];
      const { o } = b;
      let want = 0;
      if (b.trip >= 0) {
        const at = boatAt(b.trip, hour, this.at);
        o.position.x = at.x;
        o.position.z = at.z;
        o.rotation.y = at.yaw;
        want = at.berthed ? 0 : 1;
      }
      const { x, z } = o.position;
      this.ball.center.set(x, 3, z);
      const d = eye.distanceTo(this.ball.center);
      const inView = seen.intersectsSphere(this.ball);
      if (b.look !== want && (!inView || d > UNWATCHED)) b.look = want;
      o.visible = d < FAR;
      if (!o.visible) continue;
      // The water under bow, stern and both sides carries it.
      const [s, c] = [Math.sin(o.rotation.y), Math.cos(o.rotation.y)];
      const sea = (px: number, pz: number): number => seaHeight(px, -inland(px, pz), t);
      const [bow, stern] = [sea(x + s * b.half, z + c * b.half), sea(x - s * b.half, z - c * b.half)];
      o.position.y = (bow + stern) / 2 + 0.03 * Math.sin(t * 0.05) + 0.025 * Math.sin(t * 0.9 + i * 2);
      o.rotation.x = Math.atan2(stern - bow, b.half * 2) + 0.012 * Math.sin(t * 0.8 + i);
      o.rotation.z = (want ? 0.05 : 0.02) * Math.sin(t * 0.67 + i * 3) + (want ? 0.05 : 0);
      if (b.lamp) {
        b.lamp.x = x - s * 4.7;
        b.lamp.y = o.position.y + 2.1;
        b.lamp.z = z - c * 4.7;
      }
      for (let k = 0; k < b.looks.length; k++) {
        b.looks[k][0].visible = k === b.look && d < NEAR;
        b.looks[k][1].visible = k === b.look && d >= NEAR;
      }
    }
  }
}
