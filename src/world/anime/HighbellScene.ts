import * as THREE from 'three';
import { LAYER, type MeshShape, type Physics } from '../../physics/Physics';
import { BELL, OUTCROPS } from '../highbell';
import { KINGDOM } from '../kingdom/plan';
import { addShelter } from './shelter';
import { weathered } from './weathered';
import { mulberry32 } from '../noise';
import { masonry } from './masonry';
import { mood } from './moods';
import type { Piece } from './Places';

type At = [x: number, y: number, z: number, yaw: number, scale?: number];

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _v = new THREE.Vector3();
const _ball = new THREE.Sphere();

/** Models face +z; this turn makes them look along (x, z). */
const facing = (x: number, z: number): number => Math.atan2(x, z);

export interface HighbellHost {
  ground(x: number, z: number): number;
  physics: Physics;
  /** Lit things: lantern panes. */
  glow: THREE.Material;
  /** Falling water: uv x across, uv y metres down. */
  fall: THREE.Material;
  waterScene: THREE.Object3D;
  /** A piece of another pack, by name, with its collider. */
  stand(name: string, x: number, y: number, z: number, yaw: number, scale: number): void;
}

/**
 * Highbell and what lines the road to it (#239). Models:
 * assets-src/blender/world/highbell.py; where the land lies: `highbell.ts`.
 * Every kind is one instanced draw. Solid, never broken.
 */
export class HighbellScene {
  readonly group = new THREE.Group();
  private readonly castleStone = masonry('castle');
  private readonly coastStone = masonry('coast');
  private readonly hallStone = masonry('hall');
  /** What the pieces placed right now are built of. */
  private stone = this.castleStone;
  private readonly cliff = weathered('coast');
  private readonly glass = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0.1, emissive: 0x2b6f93, emissiveIntensity: 0.22 });

  constructor(private readonly pieces: ReadonlyMap<string, Piece>, private readonly host: HighbellHost) {
    this.group.name = 'highbell';
    // The glass and columns in the gate would bar the way (#264, plan).
    (this.pieces as Map<string, Piece>).delete('hb-gate-glass');
    this.crossing();
    this.court();
    this.castle();
    this.road();
    this.falls();
    this.stone = this.coastStone;
    this.seaward();
  }

  private many(name: string, at: At[], solid: boolean | 'round' = true, shadow = true, into: THREE.Object3D = this.group): void {
    if (at.length === 0) return;
    for (const part of [name, `${name}-rock`, `${name}-glow`, `${name}-glass`]) {
      const piece = this.pieces.get(part);
      if (!piece) continue;
      const rock = part.endsWith('-rock');
      const own = part === name || rock;
      const mesh = new THREE.InstancedMesh(piece.geometry, rock ? this.cliff : own ? this.stone : part.endsWith('-glass') ? this.glass : this.host.glow, at.length);
      at.forEach(([x, y, z, yaw, k = 1], i) => {
        _m.compose(_p.set(x, y, z), _q.setFromAxisAngle(_up, yaw), _s.set(k, k, k));
        mesh.setMatrixAt(i, _m);
        if (own && solid === true) this.collide(piece.geometry, _m.clone());
      });
      mesh.name = part;
      mesh.castShadow = own && shadow;
      mesh.receiveShadow = own;
      mesh.computeBoundingSphere();
      if (mesh.material === this.hallStone) mesh.onBeforeRender = this.dusk;
      into.add(mesh);
    }
  }

  private collide(g: THREE.BufferGeometry, matrix: THREE.Matrix4): void {
    if (!g.boundingSphere) g.computeBoundingSphere();
    const ball = _ball.copy(g.boundingSphere!).applyMatrix4(matrix);
    this.host.physics.addTrimeshLater({ x: ball.center.x, z: ball.center.z, r: ball.radius }, (): MeshShape => {
      const src = g.getAttribute('position').array as Float32Array;
      const v = new Float32Array(src.length);
      for (let i = 0; i < v.length; i += 3) _v.fromArray(src, i).applyMatrix4(matrix).toArray(v, i);
      return { v, index: g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({ length: v.length / 3 }, (_, i) => i) };
    });
  }

  private lamp(x: number, y: number, z: number, reach = 13): void {
    mood.lamps.push({ x, y, z, reach, color: new THREE.Color(0xffc274), power: 1.2 });
  }

  /** Pieces with a light version (`-lite`): that one is drawn beyond `reach` metres, and it is what one walks against. */
  private near(name: string, at: At[], reach: number): void {
    const lod = new THREE.LOD();
    lod.name = name;
    const mid = at.reduce((sum, [x, y, z]) => sum.add(_p.set(x, y, z)), new THREE.Vector3()).divideScalar(at.length);
    lod.position.copy(mid);
    const here = at.map(([x, y, z, yaw, k]): At => [x - mid.x, y - mid.y, z - mid.z, yaw, k]);
    for (const [tag, from] of [['', 0], ['-lite', reach]] as const) {
      const level = new THREE.Group();
      this.many(name + tag, here, false, true, level);
      lod.addLevel(level, from, 0.04);
    }
    this.group.add(lod);
    const solid = this.pieces.get(`${name}-lite`);
    if (solid) for (const [x, y, z, yaw, k = 1] of at) this.collide(solid.geometry, new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromAxisAngle(_up, yaw), _s.set(k, k, k)));
  }

  /** The bridge over the arm of the sea, an aqueduct behind it. */
  private crossing(): void {
    this.gateway();
    const high: At[] = [];
    for (let i = 0; i < 20; i++) high.push([-515 - i * 13, 24, 452, 0]);
    // The castle's long wall, north and south of the gate.
    for (let i = 0; i < 4; i++) high.push([-771, 24, 494 - i * 13 + 4, Math.PI / 2]);
    for (let i = 0; i < 6; i++) high.push([-771, 24, 624 + i * 13, Math.PI / 2]);
    // The one behind the dunes, broadside to the hill, closed at both ends.
    const [ax, az] = [0.9, 0.436];
    const from_ = { x: -428, z: 752 };
    for (let i = 0; i < 4; i++) high.push([from_.x + ax * 13 * (i + 0.5), 16.5, from_.z + az * 13 * (i + 0.5), Math.atan2(-az, ax)]);
    this.many('hb-aqueduct', high);
    const along = Math.atan2(-az, ax);
    this.many('hb-aqueduct-end', [[from_.x + ax * 52, 16.5, from_.z + az * 52, along], [from_.x, 16.5, from_.z, along + Math.PI], [-515 - 19.5 * 13, 24, 452, Math.PI]]);
    this.many('hb-tower', [[-506, 24 - 18.6, 452, 0], [-771, 24 - 12, 452, 0.4, 1.1], [-771, 24 - 12, 704, 1, 1.1]]);
  }

  /**
   * #264: Highbell is the way into Caldrath. A great bridge with the country's colours, a gatehouse at its near end, over its
   * middle an arch with a bell; behind Highbell's front the hall through the rock, whose west gate opens on the first view.
   */
  private gateway(): void {
    const { from, to, z } = BELL.bridge;
    const y = BELL.court.level;
    const bays = Math.round((to - from) / 20);
    const step = (to - from) / bays;
    const spans = Array.from({ length: bays }, (_, i): At => [from + (i + 0.5) * step, y, z, 0]);
    this.near('hb-span', spans.slice(0, bays / 2), 230);
    this.near('hb-span', spans.slice(bays / 2), 230);
    const masts: At[] = [];
    for (let i = 1; i < bays; i++) {
      if (i === bays / 2) continue;
      const x = from + i * step;
      for (const s of [-1, 1]) {
        masts.push([x, y, z + s * 10.4, s > 0 ? 0 : Math.PI]);
        this.lamp(x, y + 6, z + s * 8.6);
      }
    }
    this.near('hb-mast', masts.filter(([x]) => x < from + 80), 170);
    this.near('hb-mast', masts.filter(([x]) => x > from + 80), 170);
    const east = Math.PI / 2;
    // The hall through the rock behind the front.
    addShelter({ x: KINGDOM.hall.from, z, yaw: -east, half: KINGDOM.hall.half + 3, from: 0.5, to: KINGDOM.hall.from - KINGDOM.hall.to - 0.5, floor: KINGDOM.hall.low, top: KINGDOM.hall.roof });
    this.near('hb-end', [-1, 1].flatMap((s): At[] => [[to + 0.6, y, z + s * 12, east], [from - 0.4, y, z + s * 12.1, east]]), 200);
    this.near('hb-barbican', [[to - 9, y, z, east]], 230);
    this.lamp(to - 9, y + 7, z, 16);
    this.near('hb-bellarch', [[from + 80, y, z, east]], 260);
    this.many('hb-bell', [[from + 80, y + 24.1, z, east, 1.65]], false);
    this.many('hb-toll', [[to + 1.2, y - 0.1, z - 8.4, 0]]);
    this.lamp(to + 1.2, y + 2, z - 7.4, 7);

    const { hall, view } = KINGDOM;
    const start = hall.from + 1;
    const stone = this.stone;
    this.stone = this.hallStone;
    this.near('hb-hall', [[start, y, hall.z, east]], 330);
    this.stone = stone;
    for (let i = 1; i < 10; i += 2) for (const s of [-1, 1]) this.lamp(start - i * 9.9, this.host.ground(start - i * 9.9, hall.z) + 4.7, hall.z + s * 5.4, 9);
    this.near('hb-westgate', [[start, y, hall.z, east]], 300);
    // The towers' crowns: over the gatehouse and over the west gate (`drum` in highbell_gateway.py: side, height, size).
    this.near('hb-cupola', [[to - 9, y + 25, z + 13.5, 0], [to - 9, y + 28, z - 13.5, 0.4]], 230);
    const west = start - 98.4;
    this.near('hb-cupola', [[west, y + 45, hall.z + 15.6, 0, 1.17], [west, y + 41, hall.z - 15.6, 0.4, 1.17]], 300);
    this.near('hb-terrace', [[view.x, view.level, view.z, 0]], 150);
  }

  /** The hall's light lies in its colours; as the day goes it goes with it, and the lanterns are left. */
  private readonly dusk = (): void => {
    const night = Math.min(1, mood.shares[2] * 0.4 + mood.shares[3]);
    this.hallStone.emissive.setRGB(0.7 - night * 0.46, 0.68 - night * 0.5, 0.64 - night * 0.46);
  };

  private court(): void {
    const { x, z, r, level } = BELL.court;
    this.many('hb-court', [[x, level, z, 0]]);
    const rail: At[] = [];
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2;
      const off = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
      // Open as wide as the bridge is.
      if (off < 0.27 || off > Math.PI - 0.62) continue;
      rail.push([x, level, z, a]);
    }
    this.many('hb-rail', rail);
    const lamps: At[] = [];
    const urns: At[] = [];
    for (let i = 0; i < 24; i++) {
      const a = ((i + 0.5) / 24) * Math.PI * 2;
      const off = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
      if (off < 0.25 || off > Math.PI - 0.6) continue;
      const px = x + Math.cos(a) * (r - 2.4);
      const pz = z - Math.sin(a) * (r - 2.4);
      if (i % 2) urns.push([px, level, pz, a, 1.15]);
      else {
        lamps.push([px, level, pz, a, 0.95]);
        this.lamp(px, level + 4, pz);
      }
    }
    this.many('hb-lamp', lamps);
    this.many('hb-urn', urns);
    this.many('hb-wheel', [[x + 36, level, z - 20, facing(1, 0.3)], [x + 36, level, z + 20, facing(1, -0.3)]]);
    this.many('hb-pavilion', [[x + 14, level + 0.4, z - 60, 0], [x + 14, level + 0.4, z + 60, 0]]);
  }

  private castle(): void {
    const { gate, court } = BELL;
    const g = this.host.ground;
    this.many('hb-gate', [[gate.x, court.level, gate.z, Math.PI / 2]]);
    this.lamp(gate.x + 6, court.level + 9, gate.z, 26);
    // The town climbs the rock behind the wall.
    const rnd = mulberry32(2391);
    const by: Record<string, At[]> = { a: [], b: [], c: [] };
    const taken: Array<[number, number, number]> = [[-806, 560, 15], [-800, 505, 9], [-812, 622, 9], [-836, 590, 9]];
    for (let n = 0; n < 900 && taken.length < 40; n++) {
      const x = -784 - rnd() * 66;
      const z = 432 + rnd() * 256;
      const y = g(x, z);
      if (y < 17 || Math.abs(z - 560) < 17 || taken.some(([a, b, r]) => Math.hypot(a - x, b - z) < r + 6)) continue;
      taken.push([x, z, 6]);
      by['abc'[Math.floor(rnd() * 3)]].push([x, y - 0.4, z, Math.PI / 2 + (rnd() - 0.5) * 0.5, 0.85 + rnd() * 0.35]);
    }
    for (const [kind, at] of Object.entries(by)) this.many(`hb-house-${kind}`, at);
    // The great one stands on the roof of the hall through the rock: without the foot it would need on a slope.
    const keep = this.pieces.get('hb-keep');
    if (keep) {
      const geometry = keep.geometry.clone();
      const at = geometry.getAttribute('position');
      for (let i = 0; i < at.count; i++) at.setY(i, Math.max(at.getY(i), -1.2));
      geometry.computeBoundingSphere();
      (this.pieces as Map<string, Piece>).set('hb-keep-high', { geometry, extras: keep.extras });
      this.many('hb-keep-high', [[-806, 38, 560, Math.PI / 2, 1.55]]);
    }
    this.many('hb-keep', [[-836, g(-836, 590) + 2, 590, Math.PI / 2, 1.1]]);
    this.many('hb-tower', [[-800, g(-800, 505) + 1, 505, 0, 1.25], [-812, g(-812, 622) + 1, 622, 0, 1.3], [-790, g(-790, 668), 668, 0], [-792, g(-792, 452), 452, 0, 0.9]]);
  }

  /** What one passes on the way: the ruin, an arch with its bell, lamps at the crossroads, the trader's tent. */
  private road(): void {
    const g = this.host.ground;
    const arches: At[] = [[-478, g(-478, 484) + 0.2, 484, facing(0.55, 0.83)], [-722, BELL.court.level, 502, 0]];
    this.stone = this.coastStone;
    this.many('hb-ruin', [[-497, g(-497, 652) + 0.5, 652, facing(0.73, -0.45)]]);
    this.many('hb-arch', arches.slice(0, 1));
    this.stone = this.castleStone;
    this.many('hb-arch', arches.slice(1));
    this.many('hb-bell', arches.map(([x, y, z, yaw]): At => [x, y + 11.9, z, yaw, 1.15]), false);
    const lamps: At[] = [];
    for (const [x, z] of [[-385, 670], [-396, 684], [-443, 602], [-490, 548], [-490, 572], [-300, 703], [-222, 640]] as const) {
      lamps.push([x, g(x, z) - 0.1, z, 0.6, 0.95]);
      this.lamp(x, g(x, z) + 4, z);
    }
    this.many('hb-lamp', lamps);
    this.many('hb-tent', [[-428, g(-428, 586), 586, facing(-0.5, 0.85), 1.15]]);
    this.many('hb-millstone', [[-431, g(-431, 648) - 0.1, 648, 0]]);
    for (const kind of ['a', 'b', 'c', 'd'] as const) this.many(`hb-outcrop-${kind}`, OUTCROPS.flatMap(([x, z, k, is], i): At[] => (is === kind ? [[x, g(x, z) - 0.12 * k, z, kind === 'd' ? -0.3 : i * 2.3, k]] : [])));
  }

  /**
   * #240: what one sees from the Bell Tree out to sea: a garden on an arch of rock, a causeway over the inlet's mouth
   * to pale cliffs, spires in the surf, isles on the horizon. Nothing broken about the land.
   */
  private seaward(): void {
    this.many('hb-garden', [[-494, -0.6, 836, -0.88, 1.25]]);
    this.many('hb-causeway', Array.from({ length: 11 }, (_, i): At => [-541 - i * 15, 3.2, 802 + Math.sin(i * 0.5) * 1.2, 0]));
    this.many('hb-spires', [[-640, -2, 940, 0.4, 1.75], [-430, -1, 950, 2.2, 0.8], [-330, -1.5, 1010, 4.1, 0.62]]);
    this.many('hb-cliff', [[-200, 5, 850, 1.5, 1], [-176, 4, 806, 0.4, 0.62], [-790, -3, 850, 0.5, 1.9], [-140, -2, 905, -0.5, 0.95], [-560, -1, 1010, 2.8, 0.7]]);
    this.many('hb-isle', [[-1000, -3, 1650, 0.3, 1.2], [-520, -3, 1900, -0.1, 1.5], [-40, -3, 1720, 0.1, 1.1], [420, -3, 1880, -0.2, 1.4], [900, -3, 1650, -0.4, 1.1]], false, false);
  }

  /** Water off the rock beside the gate and from the aqueduct into the inlet. */
  private falls(): void {
    const sheets: Array<[number, number, number, number, number, number]> = [
      // x, z, top, foot, width, yaw
      [-773.5, 497, 33, 7, 7, Math.PI / 2],
      [-773.5, 626, 33, 7, 8, Math.PI / 2],
      [-773.5, 645, 30, 7, 4.5, Math.PI / 2],
      [-596, 454, 22.6, 0, 5, 0],
      [-622, 454, 22.6, 0, 5, 0],
    ];
    for (const [x, z, top, foot, wide, yaw] of sheets) {
      const tall = top - foot;
      const shape = new THREE.PlaneGeometry(wide, tall, 6, 10);
      const pos = shape.getAttribute('position');
      const uv = shape.getAttribute('uv');
      for (let i = 0; i < pos.count; i++) {
        const down = tall / 2 - pos.getY(i);
        uv.setY(i, down);
        pos.setZ(i, Math.sqrt(Math.max(0, down)) * 0.45 + Math.cos((pos.getX(i) / wide) * 3) * 0.35);
        pos.setX(i, pos.getX(i) * (1 + down * 0.008));
      }
      const mesh = new THREE.Mesh(shape, this.host.fall);
      mesh.position.set(x, (top + foot) / 2, z);
      mesh.rotation.y = yaw;
      mesh.name = 'hb-fall';
      this.host.waterScene.add(mesh);
    }
  }
}
