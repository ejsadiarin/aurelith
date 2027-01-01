import { readFileSync } from 'node:fs';
import { MeshoptDecoder } from 'meshoptimizer';
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { distanceGain, DRAGON_REACH, dragonGain, type DragonSays } from '../src/audio/spatial';
import { mood } from '../src/world/anime/moods';
import { CharacterMover, initPhysics, LAYER, Physics } from '../src/physics/Physics';
import { LAIR, WhiteDragon } from '../src/world/kingdom/WhiteDragon';

const DT = 1 / 60;
const nobody = new THREE.Vector3(0, 0, 500);

async function glb(name: string): Promise<GLTF> {
  await MeshoptDecoder.ready;
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const b = readFileSync(`public/assets/world/${name}.glb`);
  return loader.parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, '');
}

/** The castle's stones above the roofs, sorted into cells: does a line run into one? */
class Stones {
  private readonly cells = new Map<string, number[]>();
  private readonly tris: Float32Array[] = [];
  private readonly ray = new THREE.Ray();
  private readonly t = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] as const;
  private readonly hit = new THREE.Vector3();
  constructor(root: THREE.Object3D, only: RegExp, private readonly size = 1.5) {
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || !only.test(o.name)) return;
      const p = o.geometry.getAttribute('position') as THREE.BufferAttribute;
      const index = o.geometry.index!.array;
      for (let i = 0; i < index.length; i += 3) {
        const q = new Float32Array(9);
        for (let j = 0; j < 3; j++) this.hit.fromBufferAttribute(p, index[i + j]).applyMatrix4(o.matrixWorld).toArray(q, j * 3);
        if (Math.max(q[1], q[4], q[7]) < 56) continue;
        const n = this.tris.push(q) - 1;
        const lo = [0, 1, 2].map((k) => Math.floor(Math.min(q[k], q[3 + k], q[6 + k]) / size));
        const hi = [0, 1, 2].map((k) => Math.floor(Math.max(q[k], q[3 + k], q[6 + k]) / size));
        for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) {
          const key = `${x},${y},${z}`;
          const cell = this.cells.get(key);
          if (cell) cell.push(n);
          else this.cells.set(key, [n]);
        }
      }
    });
  }
  /** For edges shorter than a cell: looks only where `a` is. */
  cut(a: THREE.Vector3, b: THREE.Vector3): boolean {
    const { size, ray, hit, t } = this;
    const cell = this.cells.get(`${Math.floor(a.x / size)},${Math.floor(a.y / size)},${Math.floor(a.z / size)}`);
    if (!cell) return false;
    const long = a.distanceTo(b);
    ray.origin.copy(a);
    ray.direction.subVectors(b, a).divideScalar(long || 1);
    return cell.some((n) => {
      t.forEach((v, j) => v.fromArray(this.tris[n], j * 3));
      return ray.intersectTriangle(...t, false, hit) !== null && hit.distanceTo(a) < long;
    });
  }
  /** The height of the stone under a point. */
  under(x: number, y: number, z: number): number {
    const a = new THREE.Vector3(x, y, z);
    const down = new THREE.Vector3(x, y - 40, z);
    let top = -Infinity;
    this.ray.origin.copy(a);
    this.ray.direction.subVectors(down, a).normalize();
    for (const q of this.tris) {
      this.t.forEach((v, j) => v.fromArray(q, j * 3));
      if (this.ray.intersectTriangle(...this.t, false, this.hit)) top = Math.max(top, this.hit.y);
    }
    return top;
  }
}

let stones: Stones;
let dragon: WhiteDragon;
let model: GLTF;
const fresh = async (): Promise<WhiteDragon> => new WhiteDragon((model = await glb('caldrath-dragon')), new THREE.MeshBasicMaterial());
const body = (): THREE.SkinnedMesh => {
  let found: THREE.SkinnedMesh | null = null;
  model.scene.traverse((o) => void (o instanceof THREE.SkinnedMesh && !/eyes|lids/.test(o.name) && (found = o)));
  return found!;
};
/** Its skin now, in the castle's space. */
const skin = (): Float32Array => {
  dragon.group.updateMatrixWorld(true);
  const mesh = body();
  mesh.skeleton.update();
  const n = mesh.geometry.getAttribute('position').count;
  const out = new Float32Array(n * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld).toArray(out, i * 3);
  return out;
};
/** How many of its edges run through stone. */
const cuts = (): number => {
  const v = skin();
  const index = body().geometry.index!.array;
  const [a, b] = [new THREE.Vector3(), new THREE.Vector3()];
  let n = 0;
  for (let i = 0; i < index.length; i += 3) for (let j = 0; j < 3; j++) {
    const [p, q] = [index[i + j], index[i + ((j + 1) % 3)]];
    if (p < q && stones.cut(a.fromArray(v, p * 3), b.fromArray(v, q * 3))) n++;
  }
  return n;
};

describe('the white dragon of Caldrath (#265)', () => {
  beforeAll(async () => {
    stones = new Stones((await glb('caldrath-castle')).scene, /^cd-(tower|ribs|gate|hall|ranges)$/);
  });
  beforeEach(async () => {
    mood.hour = 11;
    dragon = await fresh();
    dragon.met = true;
  });

  it('flies out, rests on the keep, flies on and comes home, without a jump in place or pose', () => {
    const bones = body().skeleton.bones;
    const was = bones.map(() => new THREE.Vector3());
    const now = new THREE.Vector3();
    const spot = new THREE.Vector3().fromArray(dragon.state().at);
    const before = spot.clone();
    const speed = new THREE.Vector3();
    const seen: string[] = [];
    let [step, jerk] = [0, 0];
    dragon.begin('rest', 74);
    for (let t = 0; t < 330; t += DT) {
      dragon.update(DT, nobody);
      const { doing, at } = dragon.state();
      if (seen[seen.length - 1] !== doing) seen.push(doing);
      spot.fromArray(at);
      const v = now.subVectors(spot, before).divideScalar(DT);
      if (t > 0) jerk = Math.max(jerk, v.distanceTo(speed));
      speed.copy(v);
      before.copy(spot);
      dragon.group.updateMatrixWorld(true);
      bones.forEach((bone, i) => {
        bone.getWorldPosition(now);
        if (t > 0) step = Math.max(step, now.distanceTo(was[i]));
        was[i].copy(now);
      });
      if (seen.length > 1 && doing === 'rest') break;
    }
    expect(seen).toEqual(['rest', 'crouch', 'climb', 'round', 'settle', 'perch', 'leave', 'round', 'down', 'fold', 'rest']);
    // Metres a joint moves within one frame, and by how much its speed changes in one (m/s).
    expect(step).toBeLessThan(0.95);
    expect(jerk).toBeLessThan(8);
    expect(spot.distanceTo(LAIR)).toBeLessThan(0.01);
  }, 60_000);

  it('sits with its claws on the stone: the forefeet on two merlons, the hind feet on the roof', () => {
    dragon.begin('perch', 5);
    for (let t = 0; t < 6; t += DT) dragon.update(DT, nobody);
    const v = skin();
    const mesh = body();
    const [who, much] = [mesh.geometry.getAttribute('skinIndex'), mesh.geometry.getAttribute('skinWeight')];
    for (const [name, height] of [['pawFL', 88.3], ['pawFR', 88.3], ['toeBL', 84.2], ['toeBR', 84.2]] as const) {
      const own = mesh.skeleton.bones.findIndex((b) => b.name === name);
      const low = new THREE.Vector3(0, Infinity, 0);
      for (let i = 0; i < who.count; i++) for (let j = 0; j < 4; j++) if (who.getComponent(i, j) === own && much.getComponent(i, j) > 0.9 && v[i * 3 + 1] < low.y && (name.startsWith('toe') || v[i * 3] < -14.6)) low.fromArray(v, i * 3);
      const stone = stones.under(low.x, low.y + 1, low.z);
      expect(stone, name).toBeCloseTo(height, 0);
      expect(low.y - stone, name).toBeGreaterThan(-0.03);
      expect(low.y - stone, name).toBeLessThan(0.12);
    }
    expect(cuts()).toBe(0);
  }, 60_000);

  it('passes clear of towers and arches on its way there and on, and between the arches up and home', async () => {
    const worst: Record<string, number> = {};
    const fly = (doing: Parameters<WhiteDragon['begin']>[0], into: number, seconds: number, every: number): void => {
      dragon.begin(doing, into);
      let next = 0;
      for (let t = 0; t < seconds; t += DT) {
        dragon.update(DT, nobody);
        if (t < next) continue;
        next += every;
        const now = dragon.state().doing;
        worst[now] = Math.max(worst[now] ?? 0, cuts());
      }
    };
    // Lets the round bring it, so that it has its true speed and beat.
    dragon.begin('round', 52);
    while (dragon.state().doing !== 'settle' || dragon.state().along < 215) dragon.update(DT, nobody);
    fly('settle', dragon.state().along / 17, 13, 0.35);
    fly('perch', 13, 38, 0.5);
    dragon = await fresh();
    fly('crouch', 0, 11.4, 0.2);
    dragon = await fresh();
    fly('down', 0, 12, 0.2);
    // Of some 60 000 edges: on the crown at most the tip of a wing at a claw's tip; between the arches wing tips may graze.
    expect(worst.settle).toBeLessThan(40);
    expect(worst.perch).toBeLessThan(40);
    expect(worst.leave).toBeLessThan(40);
    expect(worst.climb).toBeLessThan(60);
    expect(worst.down).toBeLessThan(60);
  }, 120_000);

  it('goes home in the evening from wherever it is, and sleeps', async () => {
    for (const [doing, into, hour] of [['round', 20, 18.1], ['settle', 5, 18.3], ['perch', 3, 18.3], ['leave', 2, 19], ['round', 90, 19], ['down', 2, 20.5], ['perch', 10, 23]] as const) {
      mood.hour = hour;
      dragon = await fresh();
      dragon.met = true;
      dragon.begin(doing, into);
      let t = 0;
      for (; t < 240 && dragon.state().asleep < 1; t += 0.05) {
        // A game hour is a minute.
        mood.hour = Math.min(23.5, mood.hour + 0.05 / 60);
        dragon.update(0.05, nobody);
      }
      expect(dragon.state().doing, doing).toBe('rest');
      expect(dragon.state().asleep, doing).toBe(1);
      if (hour < 19.5) expect(mood.hour, doing).toBeLessThan(21);
    }
  }, 60_000);

  it('takes any state from the debug call, and has a body to walk against only at home', async () => {
    await initPhysics();
    const physics = (dragon.physics = new Physics());
    const count = (): number => physics.world.colliders.len();
    const visitor = new THREE.Vector3(6, 0, 4);
    for (const doing of ['rest', 'crouch', 'climb', 'round', 'settle', 'perch', 'leave', 'down', 'fold'] as const) for (const into of [0, 3, 40, 1000]) {
      dragon.begin(doing, into);
      for (let i = 0; i < 40; i++) dragon.update(DT, visitor);
      const s = skin();
      expect(s.every(Number.isFinite), `${doing} ${into}`).toBe(true);
      const out = !['rest', 'crouch', 'fold'].includes(dragon.state().doing);
      expect(count() > 0, `${doing} ${into}`).toBe(!out);
    }
    // Nor for somebody far off.
    dragon.begin('rest');
    dragon.update(DT, nobody);
    expect(count()).toBe(0);
  }, 60_000);

  it('lies down for good after it was roused, and does not hold its chin out to nobody (#288)', async () => {
    const dragon = new WhiteDragon(await glb('caldrath-dragon'), new THREE.MeshBasicMaterial());
    const head = new THREE.Vector3();
    const high = (): number => dragon.headOf(head).y - LAIR.y;
    const live = (seconds: number): void => {
      for (let t = 0; t < seconds; t += DT) dragon.update(DT, nobody);
      dragon.group.updateMatrixWorld(true);
    };
    let lids: THREE.Object3D | null = null;
    dragon.group.traverse((o) => void (o.name.includes('lids') && (lids = o)));
    mood.hour = 12;
    dragon.met = true;
    // The king means to come and is not there yet.
    dragon.awaited = true;
    live(5);
    // Awake, its head is up: not at a man's chest, where the king scratches it.
    expect(high()).toBeGreaterThan(5);
    dragon.roused = true;
    live(4);
    expect(dragon.alert).toBe(1);
    dragon.roused = false;
    // Its eyes stay open until its head is down; a blink is over in ten frames.
    let shut = 0;
    for (let i = 0; i < 20 / DT; i++) {
      dragon.update(DT, nobody);
      shut = lids!.visible ? shut + 1 : 0;
      if (shut !== 12) continue;
      dragon.group.updateMatrixWorld(true);
      expect(high()).toBeLessThan(1.6);
    }
    dragon.group.updateMatrixWorld(true);
    expect(dragon.state().asleep).toBe(1);
    expect(high()).toBeLessThan(1);
    // By day it wakes again.
    live(70);
    expect(dragon.state()).toMatchObject({ doing: 'rest', asleep: 0 });
  });

  it('stops whoever walks at it in every pose, and moves aside whom it lays its head upon (#282)', async () => {
    await initPhysics();
    const physics = (dragon.physics = new Physics());
    const mover = new CharacterMover(physics, 0.38, 1.75, 0.36, LAYER.PLAYER, 0);
    const feet = new THREE.Vector3();
    const out = new THREE.Vector3();
    /** Skin at the height of a man that is inside him; the thin fan at the end of its tail has no body. */
    const within = (v = skin()): number => {
      let n = 0;
      for (let i = 0; i < v.length; i += 3) if (v[i + 1] > feet.y + 0.5 && v[i + 1] < feet.y + 1.5 && Math.hypot(v[i] - feet.x, v[i + 2] - feet.z) < 0.16) n++;
      return n;
    };
    const poses: Array<[string, () => void]> = [
      ['watching', () => void (dragon.met = true)],
      ['greeting', () => void (dragon.met = false)],
      ['with the king', () => void (dragon.attended = true)],
      ['asleep', () => void ((dragon.attended = false), (mood.hour = 23))],
    ];
    for (const [name, set] of poses) {
      set();
      dragon.begin('rest');
      feet.set(9, LAIR.y, 2);
      for (let i = 0; i < 700; i++) dragon.update(DT, feet);
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2;
        feet.set(LAIR.x + Math.sin(a) * 15, LAIR.y, LAIR.z + 1 + Math.cos(a) * 15);
        for (let i = 0; i < 260; i++) {
          dragon.update(DT, feet);
          physics.step(DT);
          const to = new THREE.Vector3(LAIR.x - feet.x, 0, LAIR.z + 1 - feet.z);
          if (to.length() < 0.2) break;
          to.setLength(5 * DT);
          mover.move(feet, to.x, to.z, out);
          feet.set(out.x, LAIR.y, out.z);
          dragon.makeRoom(DT, feet);
        }
        expect(within(), `${name}, from ${Math.round((a * 180) / Math.PI)}°`).toBeLessThan(8);
      }
    }
    // Asleep from the last round: where its head lies somebody stands the next evening.
    // Where there is most of its neck and head at the height of a man.
    const spot = new THREE.Vector3();
    const asleep = skin();
    for (let most = 0, x = -12; x < 12; x += 0.4) for (let z = LAIR.z + 5; z < 2; z += 0.4) {
      feet.set(x, LAIR.y, z);
      const n = within(asleep);
      if (n > most) [most] = [n, spot.copy(feet)];
    }
    mood.hour = 11;
    dragon.begin('rest');
    for (let i = 0; i < 700; i++) dragon.update(DT, nobody);
    feet.copy(spot);
    const stood = feet.clone();
    mood.hour = 23;
    let step = 0;
    const was = feet.clone();
    for (let i = 0; i < 700; i++) {
      dragon.update(DT, feet);
      physics.step(DT);
      dragon.makeRoom(DT, was.copy(feet) && feet);
      step = Math.max(step, was.distanceTo(feet));
    }
    expect(stood.distanceTo(feet)).toBeGreaterThan(0.3);
    expect(stood.distanceTo(feet)).toBeLessThan(5);
    // Pushed, not thrown.
    expect(step).toBeLessThan(0.08);
    expect(within()).toBeLessThan(4);
  }, 60_000);
});

describe('what one hears of the white dragon (#265)', () => {
  const listen = (d: WhiteDragon): Array<{ t: number; says: DragonSays; strength: number; at: THREE.Vector3 }> => {
    const heard: Array<{ t: number; says: DragonSays; strength: number; at: THREE.Vector3 }> = [];
    d.onSound = (says, strength, at) => void heard.push({ t: clock, says, strength, at: at.clone() });
    return heard;
  };
  let clock = 0;
  const run = (d: WhiteDragon, seconds: number): void => {
    for (let t = 0; t < seconds; t += DT) {
      clock += DT;
      d.update(DT, nobody);
    }
  };
  beforeEach(async () => {
    clock = 0;
    mood.hour = 11;
    dragon = await fresh();
    dragon.met = true;
  });

  it('breathes in and out by turns, slower asleep, and does not pant when it falls asleep', () => {
    const heard = listen(dragon);
    run(dragon, 60);
    const awake = heard.filter((h) => h.says === 'in').length;
    expect(heard.every((h, i) => h.says === (i % 2 === Number(heard[0].says === 'in') ? 'out' : 'in'))).toBe(true);
    expect(awake).toBeGreaterThanOrEqual(7);
    expect(awake).toBeLessThanOrEqual(10);
    mood.hour = 23;
    run(dragon, 8);
    heard.length = 0;
    run(dragon, 60);
    expect(heard.filter((h) => h.says === 'in').length).toBeLessThan(awake);
    expect(heard.slice(1).every((h, i) => h.t - heard[i].t > 1.2)).toBe(true);
  });

  it('beats its wings aloud when it climbs, glides in silence, calls once a flight, and sets down on stone', () => {
    const heard = listen(dragon);
    dragon.begin('rest', 74.9);
    run(dragon, 250);
    const of = (says: DragonSays): typeof heard => heard.filter((h) => h.says === says);
    expect(of('call')).toHaveLength(1);
    expect(of('call')[0].at.y).toBeGreaterThan(100);
    // Off its bed, onto the crown, onto its bed.
    expect(of('land').map((h) => Math.round(h.at.y / 40))).toEqual([0, 2, 0]);
    expect(of('claw').length).toBeGreaterThanOrEqual(3);
    const strokes = of('wing');
    expect(strokes.length).toBeGreaterThan(40);
    // Never closer than a true beat, never through the long glides, nor while it sits.
    const waits = strokes.slice(1).map((h, i) => h.t - strokes[i].t);
    expect(Math.min(...waits)).toBeGreaterThan(0.8);
    expect(waits.filter((w) => w > 4).length).toBeGreaterThan(3);
  }, 60_000);

  it('carries as far as it should and is silent beyond', () => {
    const heardAt = (says: DragonSays, d: number): number => dragonGain(says, d) * distanceGain(d);
    for (const says of Object.keys(DRAGON_REACH) as DragonSays[]) {
      const [, gone] = DRAGON_REACH[says];
      expect(dragonGain(says, gone)).toBe(0);
      for (let d = 2; d < gone; d += 5) expect(heardAt(says, d), `${says} ${d}`).toBeGreaterThanOrEqual(heardAt(says, d + 5));
      expect(heardAt(says, 1)).toBeLessThanOrEqual(1);
    }
    // The call over the whole city; the breath only for whoever stands before it.
    expect(heardAt('call', 400)).toBeGreaterThan(0.15);
    expect(heardAt('out', 27)).toBeLessThan(0.15);
  });
});
