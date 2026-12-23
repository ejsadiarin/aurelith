import * as THREE from 'three';
import { ARROW_LENGTH, arrowGeometry, arrowMaterial } from '../../vfx/Arrows';
import { clamp, damp } from '../../characters/ProceduralKit';

/**
 * The living part of the bow (#109): the string follows the hand that draws it,
 * the limbs bend with it, an arrow lies on it, and when it is let go it snaps
 * home and hums. Runs after the arms are solved; the bow turns in the hand so
 * the arrow lies along the way it will fly.
 */
/** Where the string is tied, in the bow's own space (`Gear.buildBow`). */
const TIP_Y = 0.68;
const TIP_Z = -0.202;
const REST = new THREE.Vector3(0, 0.03, TIP_Z);
/** Above the hand: the arrow passes over the knuckles. */
const SHELF = new THREE.Vector3(0, 0.055, 0.03);
/** How far the limbs give at a full draw. */
const FULL = 0.45;

const UP = new THREE.Vector3(0, 1, 0);
const AHEAD = new THREE.Vector3(0, 0, 1);
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _hand = new THREE.Quaternion();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _basis = new THREE.Matrix4();

export class BowString {
  /** Nocked and drawn, 0..1 (harness). */
  drawn = 0;
  private readonly halves: THREE.Mesh[] = [];
  private readonly arrow: THREE.Mesh;
  /** The nock, in the bow's space. */
  private readonly nock = REST.clone();
  private hum = 0;
  private humT = 0;
  private hold = 0;
  private armed = 0;
  private wasNocked = false;

  /** `limbs` is the welded bow inside `bow`; it is bent by scale, its grip staying put. */
  constructor(
    private readonly bow: THREE.Object3D,
    private readonly limbs: readonly THREE.Object3D[],
    string: THREE.Material,
  ) {
    const thread = new THREE.CylinderGeometry(0.0034, 0.0034, 1, 4).translate(0, 0.5, 0);
    for (let i = 0; i < 2; i++) {
      const half = new THREE.Mesh(thread, string);
      half.userData.noGhost = true;
      half.name = 'bow-string';
      this.halves.push(half);
      bow.add(half);
    }
    this.arrow = new THREE.Mesh(arrowGeometry(), arrowMaterial());
    this.arrow.name = 'nocked-arrow';
    this.arrow.castShadow = true;
    this.arrow.userData.noGhost = true;
    this.arrow.visible = false;
    bow.add(this.arrow);
    this.lay(0);
  }

  /** The point of the arrow on the string (world); false when there is none. */
  point(out: THREE.Vector3): boolean {
    if (!this.arrow.visible) return false;
    this.arrow.updateWorldMatrix(true, false);
    out.setFromMatrixPosition(this.arrow.matrixWorld);
    return true;
  }

  /**
   * `nocked`: the hand has the string. `hand`: its grip (world). `aimed`
   * 0..1: how much the bow is turned to the arrow.
   */
  update(dt: number, nocked: boolean, hand: THREE.Vector3 | null, aimed: boolean, root: THREE.Object3D): void {
    const loosed = this.wasNocked && !nocked;
    this.wasNocked = nocked;
    this.armed = nocked ? Math.min(1, this.armed + dt / 0.05) : 0;
    this.hold = damp(this.hold, aimed ? 1 : 0, aimed ? 26 : 7, dt);
    const { bow } = this;
    bow.parent?.updateWorldMatrix(true, false);
    if (this.hold > 0.01 && hand && bow.parent) {
      // Along the arrow: from the drawing hand to the shelf; before there is a draw, where the hero faces.
      bow.getWorldPosition(_p);
      root.getWorldQuaternion(_q);
      _z.set(0, 0, 1).applyQuaternion(_q);
      _a.subVectors(_p, hand);
      const reach = _a.length();
      if (nocked) _z.lerp(_a.normalize(), clamp((reach - 0.24) / 0.16, 0, 1)).normalize();
      // Canted a little, as archers do.
      _y.set(-0.16, 1, 0).applyQuaternion(_q);
      _x.crossVectors(_y, _z).normalize();
      _y.crossVectors(_z, _x);
      _q.setFromRotationMatrix(_basis.makeBasis(_x, _y, _z));
      bow.parent.getWorldQuaternion(_hand).invert();
      bow.quaternion.slerp(_q.premultiply(_hand), this.hold);
    }
    bow.updateWorldMatrix(false, false);
    if (nocked && hand) {
      bow.worldToLocal(_p.copy(hand));
      _p.z = Math.min(TIP_Z, _p.z);
      this.nock.lerpVectors(REST, _p, this.armed);
      this.hum = 0;
    } else {
      if (loosed) {
        this.hum = clamp((TIP_Z - this.nock.z) / FULL, 0.2, 1);
        this.humT = 0;
      }
      this.humT += dt;
      this.hum *= Math.exp(-9 * dt);
      // Past its rest and back, too fast to follow.
      this.nock.copy(REST);
      this.nock.z += Math.cos(this.humT * 130) * 0.055 * this.hum;
    }
    this.lay(clamp((TIP_Z - this.nock.z) / FULL, 0, 1));
    this.arrow.visible = nocked;
    if (!nocked) return;
    _a.subVectors(SHELF, this.nock).normalize();
    this.arrow.quaternion.setFromUnitVectors(AHEAD, _a);
    // The nock sits on the string; it slides out of the quiver hand as it is laid on.
    this.arrow.position.copy(this.nock).addScaledVector(_a, ARROW_LENGTH);
    this.arrow.scale.setScalar(0.5 + 0.5 * this.armed);
  }

  private lay(draw: number): void {
    this.drawn = draw;
    // Drawn, the tips come in and back.
    const sy = 1 - 0.1 * draw;
    const sz = 1 + 0.75 * draw;
    for (const limb of this.limbs) limb.scale.set(1, sy, sz);
    for (let i = 0; i < 2; i++) {
      const half = this.halves[i];
      _a.set(0, (i ? -1 : 1) * TIP_Y * sy, TIP_Z * sz);
      _b.subVectors(this.nock, _a);
      const l = Math.max(1e-3, _b.length());
      half.position.copy(_a);
      half.scale.set(1, l, 1);
      half.quaternion.setFromUnitVectors(UP, _b.divideScalar(l));
    }
  }

  dispose(): void {
    this.halves[0].geometry.dispose();
    this.arrow.geometry.dispose();
    (this.arrow.material as THREE.Material).dispose();
  }
}
