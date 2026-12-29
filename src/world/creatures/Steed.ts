import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { horseGait, RIDE } from '../../game/ride';
import type { Body } from './brain';
import { Herd } from './Herd';
import { HAIR_BONES, SteedHair, type HairBone } from './SteedHair';
import { BIT, bridleGeometry, clothPicture, saddleGeometry } from './steedTack';

/** On the body at rest: the middle of the back, just behind the withers. */
const SEAT = new THREE.Vector3(0, 1.5, 0.02);
const SIZE = 1.06;

const _seat = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _bit = new THREE.Vector3();
const _hand = new THREE.Vector3();
const _side = new THREE.Vector3();
/** Points along one rein. */
const REIN = 9;

/**
 * The hero's own horse (#239): moon white, violet in the shade, with a long
 * mane and tail, under a blue cloth with a gold hem. A herd of one, so it wears the animals' coat, clips
 * and shadow; the rider's keys are its brain (`game/ride.ts`).
 */
export class Steed {
  readonly group = new THREE.Group();
  private readonly herd: Herd;
  private readonly body = { x: 0, y: -500, z: 0, yaw: 0, pitch: 0, roll: 0, clip: 'idle', pace: 1 } as Body;
  private readonly tack: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly bridle: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly reins: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly hair = new SteedHair();
  private readonly frames = Object.fromEntries(HAIR_BONES.map((b) => [b, new THREE.Matrix4()])) as Record<HairBone, THREE.Matrix4>;
  /** Where the rider holds the reins, in the world; null: they lie on the neck. */
  private hands: readonly [THREE.Vector3, THREE.Vector3] | null = null;
  /** Seconds left of walking off; 0: gone. */
  private leaving = 0;
  private speed = 0;
  private shown = 0;
  private ridden = false;

  constructor(model: GLTF) {
    this.group.name = 'steed';
    this.herd = new Herd('steed', model, { base: 0xf8f2f6, dark: 0xdccfe6, light: 0xffffff, mark: 0xf2eaf6, iris: 0x4a58c8, parts: { 9: 0xf0e8fb, 10: 0xfbf6ff }, fur: 0, sleek: 1 }, [SIZE]);
    this.herd.show(0);
    this.group.add(this.herd.mesh);
    // Only the forelock and the dock of the tail stay: the rest is `SteedHair`.
    this.herd.strip(10, (at) => at.z < 1.12 && (at.z > 0 || at.z < -0.9));
    const body = this.herd.bare();
    this.tack = new THREE.Mesh(saddleGeometry(body), new THREE.MeshStandardMaterial({ map: clothPicture(), vertexColors: true, roughness: 0.7, side: THREE.DoubleSide }));
    this.bridle = new THREE.Mesh(bridleGeometry(body), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, side: THREE.DoubleSide }));
    this.reins = new THREE.Mesh(reinGeometry(), new THREE.MeshStandardMaterial({ color: 0xb98a3c, roughness: 0.6, side: THREE.DoubleSide }));
    this.tack.name = 'saddle-cloth';
    this.bridle.name = 'bridle';
    this.reins.name = 'reins';
    for (const part of [this.tack, this.bridle, this.reins]) {
      part.castShadow = part.receiveShadow = true;
      part.frustumCulled = false;
      part.matrixAutoUpdate = false;
      this.group.add(part);
    }
    this.group.add(this.hair.mesh);
    this.dress(false);
  }

  get here(): boolean {
    return this.ridden || this.leaving > 0;
  }

  get at(): Readonly<Body> {
    return this.body;
  }

  /** Under the rider now. Returns the saddle's place in `out`. */
  carry(feet: THREE.Vector3, heading: number, speed: number, pitch: number, roll: number, hands: readonly [THREE.Vector3, THREE.Vector3] | null, dt: number, out: THREE.Vector3): THREE.Vector3 {
    if (!this.ridden) {
      this.shown = 0;
      this.hair.reset();
    }
    this.hands = hands;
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
    this.hands = null;
    this.leaving = RIDE.leaves;
  }

  hide(): void {
    this.ridden = false;
    this.leaving = 0;
    this.herd.show(0);
    this.dress(false);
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
    const size = SIZE * (0.72 + 0.28 * this.shown * (2 - this.shown));
    this.herd.scale(0, size);
    this.herd.set(0, body, dt);
    this.herd.locate(0, 'spine_3', SEAT, _seat);
    this.dress(true);
    const { frames } = this;
    for (const bone of HAIR_BONES) this.herd.frame(0, bone, frames[bone]);
    this.tack.matrix.copy(frames.spine_3);
    this.bridle.matrix.copy(frames.head);
    _q.setFromEuler(_e.set(-body.pitch, body.yaw, body.roll, 'YXZ'));
    this.hair.update(dt, frames, _q, size, Math.min(1, this.speed / RIDE.gallop), _seat);
    this.holdReins(size);
  }

  private dress(on: boolean): void {
    this.tack.visible = this.bridle.visible = this.reins.visible = this.hair.mesh.visible = on;
  }

  /** From the bit to the rider's hands, sagging a little; without a rider to the saddle's pommel. */
  private holdReins(size: number): void {
    const at = this.reins.geometry.getAttribute('position') as THREE.BufferAttribute;
    this.reins.matrix.makeTranslation(_seat);
    _side.set(0, 0.011 * size, 0);
    for (const s of [0, 1]) {
      const x = s ? -1 : 1;
      _bit.set(BIT.x * x, BIT.y, BIT.z).applyMatrix4(this.frames.head);
      if (this.hands) _hand.copy(this.hands[s]);
      else _hand.set(0.1 * x, 1.58, 0.3).applyMatrix4(this.frames.spine_3);
      for (let i = 0; i < REIN; i++) {
        const t = i / (REIN - 1);
        _side.y = 0.011 * size;
        // Out round the neck, and down by their own weight.
        const [wide, sag] = [Math.sin(t * Math.PI) * 0.075 * x, Math.sin(t * Math.PI) * 0.07];
        const [cx, cz] = [Math.cos(this.body.yaw) * wide, -Math.sin(this.body.yaw) * wide];
        const [px, py, pz] = [_bit.x + (_hand.x - _bit.x) * t + cx - _seat.x, _bit.y + (_hand.y - _bit.y) * t - sag - _seat.y, _bit.z + (_hand.z - _bit.z) * t + cz - _seat.z];
        const k = (s * REIN + i) * 2;
        at.setXYZ(k, px, py - _side.y, pz);
        at.setXYZ(k + 1, px, py + _side.y, pz);
      }
    }
    at.needsUpdate = true;
  }

  draw(eye: THREE.Vector3, inView: (x: number, y: number, z: number, radius: number) => boolean): void {
    if (this.here) this.herd.draw(eye, inView);
  }

  dispose(): void {
    this.herd.dispose();
    this.hair.dispose();
    this.tack.material.map?.dispose();
    for (const part of [this.tack, this.bridle, this.reins]) {
      part.geometry.dispose();
      part.material.dispose();
    }
  }
}

/** Two flat straps; `holdReins` moves their points. */
function reinGeometry(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const normal = new Float32Array(REIN * 4 * 3);
  const index: number[] = [];
  for (const s of [0, 1]) for (let i = 0; i < REIN; i++) {
    const k = (s * REIN + i) * 2;
    for (const v of [k, k + 1]) normal.set([s ? -0.8 : 0.8, 0.6, 0], v * 3);
    if (i > 0) index.push(k - 2, k - 1, k, k - 1, k + 1, k);
  }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(REIN * 4 * 3), 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  g.setIndex(index);
  return g;
}
