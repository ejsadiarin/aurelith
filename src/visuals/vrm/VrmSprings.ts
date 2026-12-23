/**
 * three-vrm's spring bones, made to fit the game (#75). The stock simulation
 * runs in world space with per-frame constants: at 8 m/s a skirt would stream
 * out flat, and hair would hang differently at 60 and 160 fps. Here the
 * chains swing in the hero's own space, travel reaches them as air drag and
 * inertia, and stiffness, drag and forces are rescaled by the frame time.
 */
import * as THREE from 'three';
import { VRMSpringBoneLimitCone, type VRM, type VRMSpringBoneJoint } from '@pixiv/three-vrm';
import { clamp } from '../characters/ProceduralKit';

/** The rate the VRM constants assume. */
const REFERENCE = 60;
/** Caps the air's pull, in units of a joint's own stiffness. */
const MAX_AIR = 0.85;
/** Hard starts and landings tug the chains, up to this acceleration (m/s²). */
const MAX_TUG = 45;
/** Furthest a joint may swing from its rest direction, radians: a hard flinch must not bare the scalp. */
const HAIR_CONE = THREE.MathUtils.degToRad(17);
/** Long hair (#129) hangs straight down whichever way the head tilts. */
const LONG_CONE = THREE.MathUtils.degToRad(55);
const CLOTH_CONE = THREE.MathUtils.degToRad(48);

interface Joint {
  joint: VRMSpringBoneJoint;
  stiffness: number;
  drag: number;
  gravity: THREE.Vector3;
  air: number;
}

const _force = new THREE.Vector3();
const _at = new THREE.Vector3();
const _v = new THREE.Vector3();

export class VrmSprings {
  private readonly joints: Joint[] = [];
  private readonly last = new THREE.Vector3();
  private readonly velocity = new THREE.Vector3();
  private readonly tug = new THREE.Vector3();
  private fresh = true;
  private readonly toSpace = new THREE.Matrix4();
  lastMs = 0;

  constructor(
    private readonly vrm: VRM,
    private readonly space: THREE.Object3D,
  ) {
    const manager = vrm.springBoneManager;
    if (!manager) return;
    // Given a `center`, the library wraps its `matrixWorld.elements` in a Proxy to
    // notice writes. One proxied matrix makes every matrix multiply in the game
    // megamorphic (~3 ms a frame), so it gets an inverse we refresh ourselves.
    space.userData.inverseCacheProxy = { inverse: this.toSpace, revert: () => {} };
    for (const joint of manager.joints) {
      const s = joint.settings;
      const cloth = /skirt|sleeve|coat|hood|ribbon|tie/i.test(joint.bone.name);
      const bust = /bust/i.test(joint.bone.name);
      const long = /LongHair|FrontHair/.test(joint.bone.name);
      this.joints.push({
        joint,
        stiffness: bust ? s.stiffness * 1.4 : s.stiffness,
        // VRoid leaves cloth almost undamped; it would never settle.
        drag: Math.max(s.dragForce, cloth ? 0.22 : bust ? 0.4 : 0.3),
        gravity: s.gravityDir.clone().multiplyScalar(s.gravityPower).add(_v.set(0, cloth ? -0.05 : 0, 0)),
        air: bust ? 0 : cloth ? 0.55 : long ? 0.26 : 0.4,
      });
      joint.settings = { ...s, gravityDir: new THREE.Vector3(), gravityPower: 1 };
      joint.center = space;
      joint.limit ??= new VRMSpringBoneLimitCone({ angle: cloth || bust ? CLOTH_CONE : long ? LONG_CONE : HAIR_CONE });
    }
    this.reset();
  }

  /** `airflow`: wind minus body velocity (m/s², world), as the class cloths use it. */
  update(dt: number, airflow: THREE.Vector3, lift: number): void {
    const manager = this.vrm.springBoneManager;
    if (!manager || dt <= 0) return;
    const t0 = performance.now();
    this.space.getWorldPosition(_at);
    this.toSpace.copy(this.space.matrixWorld).invert();
    if (this.fresh) {
      this.last.copy(_at);
      this.velocity.set(0, 0, 0);
      this.tug.set(0, 0, 0);
      this.fresh = false;
    }
    // Inertia: the chains lag behind a change of speed.
    _v.subVectors(_at, this.last).divideScalar(dt);
    this.last.copy(_at);
    _force.subVectors(this.velocity, _v).divideScalar(dt).clampLength(0, MAX_TUG);
    this.velocity.copy(_v);
    this.tug.lerp(_force, 1 - Math.exp(-14 * dt));

    const k = clamp(dt * REFERENCE, 0.1, 3);
    for (const { joint, stiffness, drag, gravity, air } of this.joints) {
      const s = joint.settings;
      s.stiffness = stiffness * k;
      s.dragForce = 1 - Math.pow(1 - drag, k);
      _force.copy(airflow).add(this.tug).multiplyScalar(air / REFERENCE);
      _force.y += (lift * air) / REFERENCE;
      _force.clampLength(0, stiffness * MAX_AIR).add(gravity);
      s.gravityDir.copy(_force).multiplyScalar(k);
    }
    manager.update(dt);
    this.lastMs = this.lastMs * 0.9 + (performance.now() - t0) * 0.1;
  }

  /** Snap the chains onto the pose (teleport, respawn). */
  reset(): void {
    this.fresh = true;
    this.toSpace.copy(this.space.matrixWorld).invert();
    this.vrm.springBoneManager?.reset();
  }
}
