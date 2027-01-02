import type * as Rapier from '@dimforge/rapier3d-compat';
import { Fires, flamesAt } from '../anime/fires';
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
import { GATE, gateOpens, inHall, leafCorners, SWING, turned } from './hall';
import { WhiteDragon } from './WhiteDragon';

/** From farther away nothing in the hall can be made out, and the dragon over the city no more. */
const SEEN = 240;
const SEEN_FLYING = 1300;
/** From higher than this one looks over the walls into the dragon's court (m over the floor). */
const OVER = 30;

const _leaf = new THREE.Matrix4();
const _mirror = new THREE.Matrix4().makeScale(-1, 1, 1);

/**
 * The royal hall inside Caldrath's castle and the white dragon in it (#265), from caldrath_hall.py, a file of its own. The dragon itself: `WhiteDragon`.
 * Its light lies in the colours: no lamp is added. Its gate is shut and swings open for whoever comes (#282, numbers in `hall.ts`); while it is shut the hall is not
 * drawn for an eye outside (`seen`), and the city not for an eye inside (`enclosed`, asked by `World`).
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
  /** Its own fires: they burn cold while the king is grave (#281). */
  private readonly flames: Fires | null = null;
  private readonly inverse = new THREE.Matrix4();
  private readonly eye = new THREE.Vector3();
  private readonly heroIn = new THREE.Vector3();
  /** What is only to be seen from inside or through the open gate; the rest of the group rises over the walls. */
  private readonly inner = new THREE.Group();
  private readonly leaves: THREE.Object3D[] = [];
  /** 0 the gate is shut, 1 it stands open; what it is on its way to. */
  private swing = 0;
  private open = false;
  /** Its bodies: shut, and its two leaves standing open. */
  private shutBody: Rapier.Collider | null = null;
  private openBodies: Array<Rapier.Collider | null> = [];
  private bodies: 'shut' | 'none' | 'open' = 'shut';
  /** The hall can be looked into: the gate is not shut, or the eye is inside or over its walls. */
  seen = false;
  /** The eye is inside and the gate is shut: nothing of the city is to be seen. */
  enclosed = false;
  /** The gate begins to move, or has fallen shut, there. */
  onGate: ((at: THREE.Vector3, what: 'open' | 'close' | 'shut') => void) | null = null;

  constructor(pieces: ReadonlyMap<string, Piece>, castle: THREE.Matrix4, stone: THREE.Material, private readonly ember: THREE.MeshBasicMaterial, solid: (g: THREE.BufferGeometry, m: THREE.Matrix4) => void, private readonly physics: Physics) {
    this.group.name = 'royal-hall';
    // One stands in a beam without being blinded by it: it thins out before the eye.
    this.shaft.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vAway;').replace('#include <project_vertex>', '#include <project_vertex>\n  vAway = length(mvPosition.xyz);');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vAway;').replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb *= smoothstep(3.0, 20.0, vAway);');
    };
    this.inverse.copy(castle).invert();
    this.outside.name = 'royal-dragon';
    castle.decompose(this.outside.position, this.outside.quaternion, this.outside.scale);
    const { x, y, z } = this.outside.position;
    const { y: yaw } = new THREE.Euler().setFromQuaternion(this.outside.quaternion, 'YXZ');
    addShelter({ x, z, yaw, half: 26, from: -33, to: 25, floor: y, top: y + 48 });
    // The two rooms beside the aisles.
    addShelter({ x, z, yaw, half: 43.5, from: 3.3, to: 15.2, floor: y, top: y + 12 });
    const add = (name: string, material: THREE.Material, to: THREE.Object3D = this.inner, at: THREE.Matrix4 = castle): THREE.Mesh | null => {
      const piece = pieces.get(name);
      if (!piece) return null;
      const mesh = new THREE.Mesh(piece.geometry, material);
      mesh.name = name;
      mesh.matrixAutoUpdate = false;
      mesh.matrix.copy(at);
      // The castle round it casts the sun's shadows; what shade it has of its own lies in its colours.
      mesh.receiveShadow = material === stone;
      to.add(mesh);
      return mesh;
    };
    add('cd-royal', stone);
    add('cd-royal-crown', stone, this.group);
    // Walls and roofs of the castle are drawn from outside and let the sun through here and there: these sheets do not.
    const lid = add('cd-royal-lid', new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }));
    if (lid) lid.castShadow = true;
    const walls = pieces.get('cd-royal-solid');
    if (walls) solid(walls.geometry, castle);
    const marks = pieces.get('cd-royal-fire');
    if (marks) {
      this.flames = new Fires(flamesAt(marks.geometry), 'royal-fires');
      this.flames.mesh.matrixAutoUpdate = false;
      this.flames.mesh.matrix.copy(castle);
      this.inner.add(this.flames.mesh);
    }
    add('cd-royal-pane', this.pane);
    const shaft = add('cd-royal-shaft', this.shaft);
    if (shaft) shaft.renderOrder = 3;
    for (const side of [-1, 1] as const) {
      const leaf = add('cd-royal-leaf', stone, this.group, this.leafAt(side));
      if (!leaf) continue;
      leaf.castShadow = true;
      this.leaves.push(leaf);
    }
    if (this.leaves.length) this.hang();
    this.group.add(this.inner);
    this.shield.mesh.matrixAutoUpdate = false;
    this.shield.mesh.matrix.copy(castle);
    this.group.add(this.shield.mesh);
  }

  /** A leaf where it stands now: hinged at ±`GATE.hinge`, the right one the left one's mirror. */
  private leafAt(side: -1 | 1, out = new THREE.Matrix4()): THREE.Matrix4 {
    const turn = turned(this.swing);
    _leaf.makeRotationY(turn).setPosition(-GATE.hinge, 0, GATE.z);
    if (side > 0) _leaf.premultiply(_mirror);
    return out.multiplyMatrices(this.outside.matrixWorld.compose(this.outside.position, this.outside.quaternion, this.outside.scale), _leaf);
  }

  private hang(): void {
    const body = (corners: ReadonlyArray<readonly [number, number]>): Rapier.Collider | null => {
      const points = new Float32Array(corners.length * 6);
      corners.forEach(([x, z], i) => [0, GATE.top].forEach((y, k) => this.within.set(x, y, z).applyMatrix4(this.outside.matrixWorld).toArray(points, (i * 2 + k) * 3)));
      return this.physics.addHull(points);
    };
    const [w, d] = [GATE.hinge + 0.3, GATE.thick];
    this.shutBody = body([[-w, GATE.z - d], [w, GATE.z - d], [w, GATE.z + d], [-w, GATE.z + d]]);
    this.openBodies = ([-1, 1] as const).map((side) => body(leafCorners(side, GATE.wide)));
    for (const b of this.openBodies) b?.setEnabled(false);
  }

  /** With the game's time: the gate opens for whoever comes. `hero` in the world. */
  tend(dt: number, hero: THREE.Vector3): void {
    if (!this.leaves.length) return;
    const { x, y, z } = this.within.copy(hero).applyMatrix4(this.inverse);
    const open = gateOpens(x, y, z, this.open);
    const at = (): THREE.Vector3 => this.within.set(0, 2, GATE.z).applyMatrix4(this.outside.matrixWorld);
    if (open !== this.open) {
      this.open = open;
      this.onGate?.(at(), open ? 'open' : 'close');
    }
    const was = this.swing;
    this.swing = THREE.MathUtils.clamp(was + (open ? dt / SWING.open : -dt / SWING.shut), 0, 1);
    if (this.swing !== was) {
      this.leaves.forEach((leaf, i) => {
        this.leafAt(i === 0 ? -1 : 1, leaf.matrix);
        leaf.matrixWorldNeedsUpdate = true;
      });
      if (this.swing === 0) this.onGate?.(at(), 'shut');
    }
    // A leaf is solid where it stands still, once nobody stands in it; on its way it pushes nobody about.
    const clear = this.bodies === 'open' || Math.abs(Math.abs(x) - 10.3) > 1.5 || z < 11 || z > 25;
    const now = this.swing < 0.3 ? 'shut' : this.swing > 0.95 && clear ? 'open' : 'none';
    // Nobody is shut into the gate itself.
    if (now === this.bodies || (now === 'shut' && Math.abs(z - GATE.z) < 1.2)) return;
    this.bodies = now;
    this.shutBody?.setEnabled(now === 'shut');
    for (const b of this.openBodies) b?.setEnabled(now === 'open');
  }

  /** For checks: how far the gate is open, and what is drawn. */
  state(): { swing: number; open: boolean; seen: boolean; enclosed: boolean } {
    return { swing: this.swing, open: this.open, seen: this.seen, enclosed: this.enclosed };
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

  /** Whether somebody stands inside: nave, aisles, the two rooms, the dragon's court. */
  holds(at: THREE.Vector3): boolean {
    const { x, y, z } = this.within.copy(at).applyMatrix4(this.inverse);
    return inHall(x, y, z);
  }

  private readonly within = new THREE.Vector3();

  /** Before every frame, with the eye's place in the world. */
  update(eye: THREE.Vector3): void {
    this.eye.copy(eye).applyMatrix4(this.inverse);
    const { x, y, z } = this.eye;
    const far = Math.hypot(x, z);
    const dt = Math.min(0.1, this.passed);
    this.passed = 0;
    const inside = inHall(x, y, z, 0.3);
    const shut = this.leaves.length > 0 && this.swing === 0;
    this.seen = far < SEEN && y > -30 && (!shut || inside || y > OVER);
    this.enclosed = inside && shut;
    this.outside.visible = this.dragon?.home ? this.seen : far < SEEN_FLYING;
    this.dragon?.update(dt, this.heroIn.copy(this.hero).applyMatrix4(this.inverse));
    this.shield.update(dt, this.dragon?.passing ?? false);
    this.group.visible = far < SEEN && y > -30;
    this.inner.visible = this.seen;
    waxed.value = inside ? 1 : (1 - THREE.MathUtils.smoothstep(z, GATE.z, 30)) * (1 - THREE.MathUtils.smoothstep(Math.abs(x), 15, 18)) * (z > 0 && y > -2 && y < 40 ? 1 : 0);
    if (!this.group.visible) return;
    const { dark } = gloom;
    const day = (1 - Math.min(1, mood.shares[2] * 0.45 + mood.shares[3])) * (1 - 0.9 * dark);
    if (this.flames) this.flames.cold.value = dark;
    daylight.value = day;
    // By night the coloured glass is dark and only the fires are left.
    this.pane.color.setRGB(0.1 + 1.1 * day, 0.11 + 1.05 * day, 0.2 + 0.95 * day);
    this.shaft.color.setScalar(day);
  }
}
