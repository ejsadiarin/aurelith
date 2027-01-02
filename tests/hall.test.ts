import { readFileSync } from 'node:fs';
import { MeshoptDecoder } from 'meshoptimizer';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { CharacterMover, initPhysics, LAYER, Physics } from '../src/physics/Physics';
import type { Piece } from '../src/world/anime/Places';
import { flamesAt } from '../src/world/anime/fires';
import { BESIDE } from '../src/world/kingdom/Advisor';
import { GATE, gateOpens, inHall, leafCorners } from '../src/world/kingdom/hall';
import { RoyalHall } from '../src/world/kingdom/RoyalHall';

const DT = 1 / 60;
const pieces = new Map<string, Piece>();
let physics: Physics;
let hall: RoyalHall;
const gone = new THREE.Vector3(0, 0, 200);

/** Walks from place to place at a run; where it got to. */
function walk(from: [number, number, number], ...to: Array<[number, number]>): THREE.Vector3 {
  const at = new THREE.Vector3(...from);
  const mover = new CharacterMover(physics, 0.38, 1.75, 0.36, LAYER.PLAYER, 0);
  const out = new THREE.Vector3();
  physics.step(DT);
  for (const [x, z] of to) for (let i = 0; i < 1200 && Math.hypot(x - at.x, z - at.z) > 0.25; i++) {
    const [dx, dz] = [x - at.x, z - at.z];
    const k = (6 * DT) / Math.hypot(dx, dz);
    mover.move(at, dx * k, dz * k, out);
    at.set(out.x, Math.max(0, physics.surfaceBelow(out.x, out.z, at.y + 0.45, 3)), out.z);
    physics.step(DT);
  }
  mover.dispose();
  return at;
}

/** The gate after `s` seconds with somebody there. */
const wait = (at: THREE.Vector3, s: number): void => {
  for (let t = 0; t < s; t += DT) hall.tend(DT, at);
};

describe('the royal hall of Caldrath (#282)', () => {
  beforeAll(async () => {
    await initPhysics();
    await MeshoptDecoder.ready;
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    const b = readFileSync('public/assets/world/caldrath-hall.glb');
    const gltf = await loader.parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, '');
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const p = o.geometry.getAttribute('position');
      const v = new Float32Array(p.count * 3);
      const at = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) at.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).toArray(v, i * 3);
      const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(v, 3));
      g.setIndex(o.geometry.index);
      pieces.set(o.name, { geometry: g } as unknown as Piece);
    });
    physics = new Physics();
    hall = new RoyalHall(pieces, new THREE.Matrix4(), new THREE.MeshBasicMaterial(), new THREE.MeshBasicMaterial(), (g) => {
      physics.addTrimesh(g.getAttribute('position').array as Float32Array, Uint32Array.from(g.index!.array));
    }, physics);
  }, 60_000);

  it('is walked from the gate up to the throne, through the aisles and into both rooms', () => {
    wait(gone, 5);
    const throne = walk([0, 1, 20], [0, 10], [0, 2.9]);
    expect(throne.z).toBeLessThan(3.6);
    expect(throne.y).toBeGreaterThan(1.7);
    for (const side of [-1, 1]) {
      expect(Math.abs(walk([0, 1, 16], [side * 14, 16.8], [side * 21, 16.8], [side * 21, -24]).z + 24)).toBeLessThan(0.4);
      const room = walk([side * 21, 1, 9.25], [side * 29, 9.25], [side * 30, 12.3]);
      expect(Math.abs(room.x)).toBeGreaterThan(29.5);
      expect(room.y).toBeLessThan(0.3);
    }
    // Round the dais to the dragon.
    expect(walk([9.5, 1, 14], [12.7, 11], [12.7, -4]).z).toBeLessThan(-3.5);
  }, 60_000);

  it('carries king and advisor on the throne\'s own step', () => {
    const under = (x: number, z: number): number => physics.surfaceBelow(x, z, 4.5, 6);
    expect(under(BESIDE.at.x, BESIDE.at.z)).toBeCloseTo(BESIDE.at.y, 1);
  });

  it('has a gate that is a wall while it is shut, opens for whoever comes and falls shut behind them', () => {
    wait(gone, 6);
    expect(hall.state().swing).toBe(0);
    expect(walk([0, 1, 27], [0, 20]).z).toBeGreaterThan(GATE.z);
    const comes = new THREE.Vector3(0, 0, GATE.z + 20);
    wait(comes, 4);
    expect(hall.state().swing).toBe(1);
    expect(walk([0, 1, 27], [0, 12]).z).toBeLessThan(12.5);
    // An open leaf is as solid as a shut one.
    expect(walk([7, 1, 18], [13, 18]).x).toBeLessThan(10.4);
    wait(new THREE.Vector3(0, 0, -20), 6);
    expect(hall.state().swing).toBe(0);
  }, 60_000);

  it('says what is drawn: the hall not from before the shut gate, the city not from within', () => {
    wait(gone, 6);
    const look = (x: number, y: number, z: number): boolean[] => {
      hall.update(new THREE.Vector3(x, y, z));
      const { seen, enclosed } = hall.state();
      return [seen, enclosed];
    };
    expect(look(0, 3, 60)).toEqual([false, false]);
    expect(look(0, 3, 10)).toEqual([true, true]);
    expect(look(-35, 2, 9)).toEqual([true, true]);
    expect(look(60, 70, -40)).toEqual([true, false]);
  });

  it('knows its own space', () => {
    expect(gateOpens(0, 0, 40, false)).toBe(true);
    expect(gateOpens(0, 0, 60, false)).toBe(false);
    expect(gateOpens(0, 0, 0, false)).toBe(false);
    expect(gateOpens(0, -14, 40, false)).toBe(false);
    expect(inHall(21, 1, 0)).toBe(true);
    expect(inHall(35, 1, 0)).toBe(false);
    for (const side of [-1, 1] as const) for (const [x, z] of leafCorners(side, GATE.wide)) {
      expect(Math.sign(x)).toBe(side);
      expect(z).toBeLessThan(GATE.z + 1);
    }
  });

  it('marks its flames upright', () => {
    const flames = flamesAt(pieces.get('cd-royal-fire')!.geometry);
    expect(flames.length).toBeGreaterThan(60);
    for (const f of flames) {
      expect(f.h).toBeGreaterThan(0.2);
      expect(f.w).toBeGreaterThan(f.h * 0.3);
      expect(f.w).toBeLessThan(f.h);
    }
  });
});
