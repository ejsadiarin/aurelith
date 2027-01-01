import { Fires, liftFlames } from '../anime/fires';
import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { Physics } from '../../physics/Physics';
import type { Piece } from '../anime/Places';
import { mood } from '../anime/moods';
import { addShelter } from '../anime/shelter';
import { daylight } from '../anime/royal';
import { gloom } from '../anime/gloom';
import { waxed } from '../anime/AirPass';
import { CourtShield, vaultAt } from './CourtShield';
import { WhiteDragon } from './WhiteDragon';

/** Metres from the gate's veil at which it begins to clear, and at which it is gone. */
const VEIL = { from: 46, to: 17 } as const;
/** The gate's veil and the hall's middle in the castle's frame: +z looks out of the gate. */
const GATE_Z = 26.6;
/** From farther away nothing in the hall can be made out, and the dragon over the city no more. */
const SEEN = 240;
const SEEN_FLYING = 1300;

/**
 * The royal hall inside Caldrath's castle and the white dragon in it (#265), from caldrath_hall.py. The dragon itself: `WhiteDragon`.
 * Its light lies in the colours: no lamp is added. From outside a warm veil in the gate hides what lives there; it clears
 * as one comes close.
 */
export class RoyalHall {
  readonly group = new THREE.Group();
  /** Everything in the castle's space that outlives the hall's own sight: the dragon. */
  readonly outside = new THREE.Group();
  dragon: WhiteDragon | null = null;
  /** The roof of its court. */
  readonly shield = new CourtShield();
  /** World time since the last frame: it stands still when the game does. */
  passed = 0;
  /** Where the player stands, in the world: the dragon watches them, not the camera. */
  readonly hero = new THREE.Vector3(0, -1e4, 0);
  private readonly pane = new THREE.MeshBasicMaterial({ vertexColors: true });
  private readonly shaft = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  private readonly veil = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false });
  /** Its own fires: they burn cold while the king is grave (#281). */
  private readonly fires: THREE.MeshBasicMaterial;
  private readonly flames: Fires | null = null;
  private readonly inverse = new THREE.Matrix4();
  private readonly eye = new THREE.Vector3();
  private readonly heroIn = new THREE.Vector3();
  private veilMesh: THREE.Mesh | null = null;

  constructor(pieces: ReadonlyMap<string, Piece>, castle: THREE.Matrix4, stone: THREE.Material, private readonly ember: THREE.MeshBasicMaterial, solid: (g: THREE.BufferGeometry, m: THREE.Matrix4) => void) {
    this.group.name = 'royal-hall';
    this.fires = ember.clone();
    this.inverse.copy(castle).invert();
    this.outside.name = 'royal-dragon';
    castle.decompose(this.outside.position, this.outside.quaternion, this.outside.scale);
    const { x, y, z } = this.outside.position;
    addShelter({ x, z, yaw: new THREE.Euler().setFromQuaternion(this.outside.quaternion, 'YXZ').y, half: 16.5, from: -33, to: 25, floor: y, top: y + 48 });
    const add = (name: string, material: THREE.Material, at: THREE.Matrix4, own = false): THREE.Mesh | null => {
      const piece = pieces.get(name);
      if (!piece) return null;
      const mesh = new THREE.Mesh(piece.geometry, material);
      mesh.name = name;
      mesh.matrixAutoUpdate = false;
      mesh.matrix.copy(at);
      mesh.castShadow = own;
      mesh.receiveShadow = own;
      if (own) solid(piece.geometry, at);
      this.group.add(mesh);
      return mesh;
    };
    add('cd-royal', stone, castle, true);
    const bed = add('cd-royal-ember', this.fires, castle);
    if (bed) {
      const { left, flames } = liftFlames(bed.geometry);
      bed.geometry = left;
      this.flames = new Fires(flames, 'royal-fires');
      this.flames.mesh.matrixAutoUpdate = false;
      this.flames.mesh.matrix.copy(castle);
      this.group.add(this.flames.mesh);
    }
    add('cd-royal-pane', this.pane, castle);
    const shaft = add('cd-royal-shaft', this.shaft, castle);
    if (shaft) shaft.renderOrder = 3;
    this.veilMesh = add('cd-royal-veil', this.veil, castle);
    if (this.veilMesh) this.veilMesh.renderOrder = 4;
    this.shield.mesh.matrixAutoUpdate = false;
    this.shield.mesh.matrix.copy(castle);
    this.group.add(this.shield.mesh);
  }

  /** Height of the shield over a point of the world: there the rain stops. */
  vault(x: number, z: number): number {
    const p = this.within.set(x, 0, z).applyMatrix4(this.inverse);
    return vaultAt(p.x, p.z) + this.outside.position.y;
  }

  /** The dragon moves in. */
  raiseDragon(gltf: GLTF, physics: Physics): WhiteDragon {
    const dragon = new WhiteDragon(gltf, this.ember.clone());
    dragon.physics = physics;
    this.outside.add(dragon.group);
    return (this.dragon = dragon);
  }

  /** Whether somebody stands inside: between the gate and the far wall, on the hall's floor. */
  holds(at: THREE.Vector3): boolean {
    const { x, y, z } = this.within.copy(at).applyMatrix4(this.inverse);
    return Math.abs(x) < 16 && z < 23.6 && z > -31 && y > -1.5 && y < 28;
  }

  private readonly within = new THREE.Vector3();

  /** Before every frame, with the eye's place in the world. */
  update(eye: THREE.Vector3): void {
    this.eye.copy(eye).applyMatrix4(this.inverse);
    const { x, y, z } = this.eye;
    const far = Math.hypot(x, z);
    const dt = Math.min(0.1, this.passed);
    this.passed = 0;
    this.outside.visible = far < (this.dragon?.home ? SEEN : SEEN_FLYING);
    this.dragon?.update(dt, this.heroIn.copy(this.hero).applyMatrix4(this.inverse));
    this.shield.update(dt, this.dragon?.passing ?? false);
    this.group.visible = far < SEEN && y > -30;
    waxed.value = (1 - THREE.MathUtils.smoothstep(z, 20, 30)) * (1 - THREE.MathUtils.smoothstep(Math.abs(x), 15, 18)) * (z > -32 && y > -2 && y < 40 ? 1 : 0);
    if (!this.group.visible) return;
    const { dark } = gloom;
    const day = (1 - Math.min(1, mood.shares[2] * 0.45 + mood.shares[3])) * (1 - 0.9 * dark);
    this.fires.color.setRGB(1 - 0.8 * dark, 1 - 0.1 * dark, 1 + 4 * dark);
    if (this.flames) this.flames.cold.value = dark;
    daylight.value = day;
    // By night the coloured glass is dark and only the fires are left.
    this.pane.color.setRGB(0.1 + 1.1 * day, 0.11 + 1.05 * day, 0.2 + 0.95 * day);
    this.shaft.color.setScalar(day);
    const out = Math.hypot(x, y - 4, Math.max(0, z - GATE_Z));
    const shut = z < GATE_Z ? 0 : THREE.MathUtils.smoothstep(out, VEIL.to, VEIL.from);
    this.veil.opacity = shut * 0.97;
    if (this.veilMesh) this.veilMesh.visible = shut > 0.01;
  }
}
