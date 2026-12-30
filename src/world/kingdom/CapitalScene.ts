import * as THREE from 'three';
import type { MeshShape, Physics } from '../../physics/Physics';
import { masonry } from '../anime/masonry';
import type { Piece } from '../anime/Places';
import { mood } from '../anime/moods';
import { mulberry32, noise2 } from '../noise';
import { AXIS, CARRIAGE, HILL_FOOT, KINGDOM, lineDistance, onAxis } from './plan';

/** The first finished stretch of the King's Way (#265), metres from the castle: between the two outermost ring streets. */
export const FINISHED = { from: 367, to: 403, half: 11.2 } as const;

/** Houses by the street, in order from the castle outward: piece, its width, how deep it is. */
const NORTH = [['cd-common-a', 7, 7.6], ['cd-tavern', 15.7, 9], ['cd-craft', 9.4, 8.5]] as const;
const SOUTH = [['cd-common-b', 9, 8], ['cd-common-a', 7, 7.6], ['cd-common-b', 9, 8]] as const;

/** Bushes: walked through, and too small to throw a shadow of their own. */
const SOFT = new Set(['cd-bush-a', 'cd-bush-b']);

const CASTLE = new Set(['cd-hall', 'cd-gate', 'cd-ribs', 'cd-tower', 'cd-ranges', 'cd-landing', 'cd-rampart', 'cd-parapet']);

/** Caldrath's real houses and streets, from assets-src/blender/world/caldrath.py. Every kind is one instanced draw. Solid. */
export class CapitalScene {
  readonly group = new THREE.Group();
  private readonly stone = masonry('town');
  private readonly castleStone = masonry('castle');
  /** Panes: cool and dim by day, lit from inside when evening comes. */
  private readonly glass = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.22, emissive: 0xffa94f });
  /** What burns by day too: the light deep in the castle's gate. */
  private readonly ember = new THREE.MeshBasicMaterial({ vertexColors: true });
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
    const { capital } = KINGDOM;
    for (const part of ['hall', 'gate', 'ribs', 'tower', 'ranges', 'landing']) this.stand(`cd-${part}`, capital.x, capital.hillLevel + 0.16, capital.z, along);
    this.hill(ground);
    for (const [name, at] of this.stands) this.draw(name, at);
  }

  /** The castle's hill: a bastion round its top, a wall along the carriage road. */
  private hill(ground: (x: number, z: number) => number): void {
    const { hill, hillLevel } = KINGDOM.capital;
    const facing = (x: number, z: number): number => Math.atan2(x, z);
    const n = 46;
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * Math.PI * 2;
      const [f, s] = [Math.cos(a) * (hill + 0.4), Math.sin(a) * (hill + 0.4)];
      // Open where the stair and the carriage road come up.
      if (f > 0 && (Math.abs(s) < 20 || (s > 0 && Math.abs(a - 0.42) < 0.14))) continue;
      const [x, z] = onAxis(f, s);
      const [ox, oz] = onAxis(f * 2, s * 2);
      this.stand('cd-rampart', x, hillLevel + 0.1, z, facing(ox - x, oz - z));
    }
    const road = CARRIAGE.map((c) => c.at);
    for (let i = 1; i < CARRIAGE.length; i++) {
      const [a, b] = [CARRIAGE[i - 1], CARRIAGE[i]];
      const [dx, dz] = [b.at[0] - a.at[0], b.at[1] - a.at[1]];
      const long = Math.hypot(dx, dz);
      const [cx, cz] = onAxis(0);
      for (let k = 0; k < 2; k++) {
        const t = (k + 0.5) / 2;
        const [x, z] = [a.at[0] + dx * t, a.at[1] + dz * t];
        const out = Math.hypot(x - cx, z - cz);
        // On the valley side.
        const [px, pz] = [x + ((x - cx) / out) * 4.5, z + ((z - cz) / out) * 4.5];
        this.stand('cd-parapet', px, a.y + (b.y - a.y) * t, pz, facing(-dz / long, dx / long));
      }
    }
    this.plant(road, ground);
  }

  /** Rock, bushes and cypresses on the slopes, in drifts with open grass between them. */
  private plant(road: ReadonlyArray<readonly [number, number]>, ground: (x: number, z: number) => number): void {
    const { hill } = KINGDOM.capital;
    const rnd = mulberry32(58);
    /** What already stands: x, z, the room it takes. */
    const taken: Array<[number, number, number]> = [];
    const sow = (many: number, room: number, gap: number, drift: number, names: readonly string[], sink: number, size: [number, number], outward = false): void => {
      for (let i = 0, set = 0; i < many * 14 && set < many; i++) {
        const [a, r] = [rnd() * Math.PI * 2, hill + 3.5 + rnd() * (HILL_FOOT + 1 - hill - 3.5)];
        const [f, s] = [Math.cos(a) * r, Math.sin(a) * r];
        const [x, z] = onAxis(f, s);
        if (noise2(x * 0.07 + room * 9, z * 0.07) < drift || (f > 0 && Math.abs(s) < 11.5 + room) || lineDistance(road, x, z) < gap) continue;
        if (r > HILL_FOOT - 8 && Math.min(Math.abs(f), Math.abs(s)) < 11) continue;
        if (taken.some(([tx, tz, tr]) => Math.hypot(tx - x, tz - z) < tr + room)) continue;
        taken.push([x, z, room]);
        const [ox, oz] = onAxis(f * 2, s * 2);
        const k = size[0] + rnd() * (size[1] - size[0]);
        this.stand(names[Math.floor(rnd() * names.length)], x, ground(x, z) - sink * k, z, outward ? Math.atan2(ox - x, oz - z) : rnd() * 6, k);
        set++;
      }
    };
    sow(34, 3.2, 9.5, 0.42, ['cd-crag-a', 'cd-crag-b'], 0.9, [0.75, 1.25], true);
    sow(170, 1.1, 6.6, 0.3, ['cd-cypress-a', 'cd-cypress-b'], 0.2, [0.85, 1.25]);
    sow(520, 0.75, 6.4, 0.36, ['cd-bush-a', 'cd-bush-a', 'cd-bush-b'], 0.25, [0.7, 1.5]);
  }

  private readonly dusk = (): void => {
    const lit = Math.min(1, mood.shares[2] * 0.55 + mood.shares[3]);
    this.glass.emissiveIntensity = 0.06 + lit * 0.85;
    this.glass.color.setRGB(0.24 + lit * 0.76, 0.46 + lit * 0.54, 1.25 - lit * 0.25);
  };

  private stand(name: string, x: number, y: number, z: number, yaw: number, size = 1): void {
    const m = new THREE.Matrix4().makeRotationY(yaw).scale(new THREE.Vector3(size, size, size)).setPosition(x, y, z);
    const list = this.stands.get(name);
    if (list) list.push(m);
    else this.stands.set(name, [m]);
  }

  private draw(name: string, at: THREE.Matrix4[]): void {
    for (const part of [name, `${name}-glass`]) {
      const piece = this.pieces.get(part);
      if (!piece) continue;
      const own = part === name;
      const mesh = new THREE.InstancedMesh(piece.geometry, own ? (CASTLE.has(name) ? this.castleStone : this.stone) : name === 'cd-gate' ? this.ember : this.glass, at.length);
      if (mesh.material === this.glass) mesh.onBeforeRender = this.dusk;
      at.forEach((m, i) => {
        mesh.setMatrixAt(i, m);
        if (own && !SOFT.has(name)) this.collide(piece.geometry, m);
      });
      mesh.name = part;
      mesh.castShadow = own && !SOFT.has(name);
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
