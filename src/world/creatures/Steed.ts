import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { horseGait, RIDE } from '../../game/ride';
import type { Body } from './brain';
import { Herd } from './Herd';

/** On the body at rest: the middle of the back, just behind the withers. */
const SEAT = new THREE.Vector3(0, 1.5, 0.02);
const SIZE = 1.06;

const _seat = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();

/**
 * The hero's own horse (#239): moon white, violet in the shade, under a blue
 * cloth with a gold hem. A herd of one, so it wears the animals' coat, clips
 * and shadow; the rider's keys are its brain (`game/ride.ts`).
 */
export class Steed {
  readonly group = new THREE.Group();
  private readonly herd: Herd;
  private readonly body = { x: 0, y: -500, z: 0, yaw: 0, pitch: 0, roll: 0, clip: 'idle', pace: 1 } as Body;
  private readonly tack: THREE.Mesh;
  /** Seconds left of walking off; 0: gone. */
  private leaving = 0;
  private speed = 0;
  private shown = 0;
  private ridden = false;

  constructor(model: GLTF) {
    this.group.name = 'steed';
    this.herd = new Herd('steed', model, { base: 0xf3eefa, dark: 0xc9bfe0, light: 0xffffff, mark: 0xe6def4, iris: 0x4a58c8, parts: { 9: 0xf0e8fb, 10: 0xe9ddf8 }, fur: 0 }, [SIZE]);
    this.herd.show(0);
    this.group.add(this.herd.mesh);
    this.tack = new THREE.Mesh(saddleCloth(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }));
    this.tack.name = 'saddle-cloth';
    this.tack.castShadow = this.tack.receiveShadow = true;
    this.tack.visible = false;
    this.group.add(this.tack);
  }

  get here(): boolean {
    return this.ridden || this.leaving > 0;
  }

  get at(): Readonly<Body> {
    return this.body;
  }

  /** Under the rider now. Returns the saddle's place in `out`. */
  carry(feet: THREE.Vector3, heading: number, speed: number, pitch: number, roll: number, dt: number, out: THREE.Vector3): THREE.Vector3 {
    if (!this.ridden) this.shown = 0;
    this.ridden = true;
    this.leaving = 0;
    this.speed = speed;
    const { body } = this;
    Object.assign(body, { x: feet.x, y: feet.y, z: feet.z, yaw: heading });
    // On springs of a sort: a horse's back does not snap to the slope.
    const k = 1 - Math.exp(-7 * dt);
    body.pitch += (pitch - body.pitch) * k;
    body.roll += (roll - body.roll) * k;
    this.pose(dt);
    return out.copy(_seat);
  }

  /** Let go: it walks on a little and is gone. */
  release(): void {
    if (!this.ridden) return;
    this.ridden = false;
    this.leaving = RIDE.leaves;
  }

  hide(): void {
    this.ridden = false;
    this.leaving = 0;
    this.herd.show(0);
    this.tack.visible = false;
  }

  /** Every frame; `ground` for the way it walks off. True when it has just gone. */
  update(dt: number, ground: (x: number, z: number, y: number) => number): boolean {
    if (this.ridden || this.leaving <= 0) return false;
    this.leaving -= dt;
    const { body } = this;
    this.speed += (3.6 - this.speed) * (1 - Math.exp(-2.5 * dt));
    body.x += Math.sin(body.yaw) * this.speed * dt;
    body.z += Math.cos(body.yaw) * this.speed * dt;
    const y = ground(body.x, body.z, body.y);
    body.y += (y - body.y) * (1 - Math.exp(-10 * dt));
    this.pose(dt);
    if (this.leaving > 0) return false;
    this.hide();
    return true;
  }

  private pose(dt: number): void {
    const { body } = this;
    const gait = horseGait(this.speed);
    body.clip = gait.clip;
    body.pace = gait.pace;
    // It steps out of the light and back into it.
    this.shown = this.ridden ? Math.min(1, this.shown + dt / 0.3) : Math.min(this.shown, Math.max(0, this.leaving / 0.3));
    this.herd.show(1);
    this.herd.scale(0, SIZE * (0.72 + 0.28 * this.shown * (2 - this.shown)));
    this.herd.set(0, body, dt);
    this.herd.locate(0, 'spine_3', SEAT, _seat);
    this.tack.visible = this.shown > 0.35;
    this.tack.position.copy(_seat);
    this.tack.quaternion.copy(_q.setFromEuler(_e.set(-body.pitch, body.yaw, body.roll, 'YXZ')));
    this.tack.scale.setScalar(SIZE * (0.72 + 0.28 * this.shown * (2 - this.shown)));
  }

  draw(eye: THREE.Vector3, inView: (x: number, y: number, z: number, radius: number) => boolean): void {
    if (this.here) this.herd.draw(eye, inView);
  }

  dispose(): void {
    this.herd.dispose();
    this.tack.geometry.dispose();
    (this.tack.material as THREE.Material).dispose();
  }
}

/** A cloth over the back, pointed at its lower corners, hemmed in gold, and a saddle on it. Its middle is the seat. */
function saddleCloth(): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const index: number[] = [];
  const blue = new THREE.Color(0x2a2fae);
  const deep = new THREE.Color(0x1d2080);
  const gold = new THREE.Color(0xe8b64a);
  const [nu, nv] = [26, 18];
  // Round the barrel: a little wider than the horse.
  for (let j = 0; j <= nv; j++) {
    const v = j / nv;
    for (let i = 0; i <= nu; i++) {
      const u = (i / nu) * 2 - 1;
      const a = u * 1.62;
      const long = 0.46 + 0.1 * Math.abs(u) ** 2;
      const z = (v * 2 - 1) * long - 0.03;
      const down = Math.max(0, Math.abs(a) - 1.35);
      const x = Math.sin(a) * 0.36 * (1 - down * 0.1);
      const point = Math.abs(u) > 0.86 ? (1 - Math.abs(v * 2 - 1)) * 0.0 : 0;
      const y = -0.36 + Math.cos(a) * 0.37 - (Math.abs(u) > 0.7 ? (Math.abs(u) - 0.7) * 1.25 : 0) - point;
      pos.push(x, y + 0.02, z);
      const hem = Math.abs(u) > 0.93 || v < 0.055 || v > 0.945;
      const line = Math.abs(Math.abs(u) - 0.86) < 0.02;
      const c = hem || line ? gold : Math.abs(u) > 0.55 ? blue : deep;
      col.push(c.r, c.g, c.b);
      if (i && j) {
        const k = j * (nu + 1) + i;
        index.push(k - nu - 2, k - nu - 1, k, k - nu - 2, k, k - 1);
      }
    }
  }
  // The saddle: a low shell, higher before and behind.
  const leather = new THREE.Color(0xf0e9f8);
  const from = pos.length / 3;
  const [mu, mv] = [12, 14];
  for (let j = 0; j <= mv; j++) {
    const v = (j / mv) * 2 - 1;
    for (let i = 0; i <= mu; i++) {
      const u = (i / mu) * 2 - 1;
      const w = 0.2 - 0.05 * v;
      pos.push(u * w, 0.075 - u * u * 0.13 + Math.max(0, Math.abs(v) - 0.45) ** 2 * 0.42, v * 0.27 - 0.02);
      const c = Math.abs(v) > 0.88 || Math.abs(u) > 0.86 ? gold : leather;
      col.push(c.r, c.g, c.b);
      if (i && j) {
        const k = from + j * (mu + 1) + i;
        index.push(k - mu - 2, k, k - mu - 1, k - mu - 2, k - 1, k);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
