/**
 * Spring bones (#13): VRM-style Verlet chains for hair, capes and cloth
 * accessories (algorithm after @pixiv/three-vrm's VRMSpringBone, MIT).
 *
 * Each simulated joint keeps a world-space tail point. Per fixed substep the
 * tail moves by its own inertia (damped by drag), a stiffness pull back
 * toward the animated rest direction, gravity and external forces (wind and
 * the relative airflow of a moving body); it is then held at bone length
 * from the joint and pushed out of sphere/capsule colliders. The bone is
 * rotated to point at its tail. Fixed 1/120 s substeps make it
 * framerate-independent; a teleport resets the chains to the pose.
 */
import * as THREE from 'three';

export interface SpringChainSettings {
  /** Pull back toward the animated rest direction (VRM stiffnessForce). */
  stiffness: number;
  /** 0..1 velocity loss per substep. */
  drag: number;
  /** Gravity strength (VRM gravityPower); direction is world −Y. */
  gravity: number;
  /** Tail radius for collisions, m. */
  hitRadius: number;
  /** Scale on external forces (wind, airflow). */
  windScale?: number;
}

export interface SpringCollider {
  bone: THREE.Object3D;
  /** Centre in the bone's local space. */
  offset: THREE.Vector3;
  radius: number;
  /** Capsule end in the bone's local space (sphere when absent). */
  tail?: THREE.Vector3;
}

interface Joint {
  bone: THREE.Object3D;
  /** Tail in the bone's local space at rest (next bone, or an extension). */
  tailLocal: THREE.Vector3;
  boneAxis: THREE.Vector3;
  length: number;
  restLocal: THREE.Quaternion;
  current: THREE.Vector3;
  prev: THREE.Vector3;
  settings: SpringChainSettings;
}

const STEP = 1 / 120;
const MAX_STEPS = 12;

const _head = new THREE.Vector3();
const _next = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _qParent = new THREE.Quaternion();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _p = new THREE.Vector3();
const _seg = new THREE.Vector3();
const _gravity = new THREE.Vector3(0, -1, 0);
const _force = new THREE.Vector3();
const _m = new THREE.Matrix4();

export class SpringBones {
  private readonly joints: Joint[] = [];
  private readonly colliders: SpringCollider[] = [];
  private acc = 0;
  private cacheA = new Float32Array(0);
  private cacheB = new Float32Array(0);
  /** External acceleration on every tail (wind and body airflow, m/s²), set each frame. */
  readonly force = new THREE.Vector3();
  /** Extra upward acceleration (charged energy), m/s². */
  lift = 0;
  /** Debug/metrics: last update cost in ms. */
  lastMs = 0;

  /**
   * Add a chain. `bones[0]` is the fixed root (not simulated); every later
   * bone swings. The last bone's tail extends `tailLength` along its rest
   * direction from its parent.
   */
  addChain(bones: THREE.Object3D[], settings: SpringChainSettings, tailLength = 0.08): void {
    for (let i = 1; i < bones.length; i++) {
      const bone = bones[i];
      const child = bones[i + 1];
      const tailLocal = child ? child.position.clone() : bone.position.clone().normalize().multiplyScalar(tailLength);
      if (tailLocal.lengthSq() < 1e-10) tailLocal.set(0, -tailLength, 0);
      this.joints.push({
        bone,
        tailLocal,
        boneAxis: tailLocal.clone().normalize(),
        length: tailLocal.length(),
        restLocal: bone.quaternion.clone(),
        current: new THREE.Vector3(),
        prev: new THREE.Vector3(),
        settings,
      });
    }
    this.reset();
  }

  addCollider(collider: SpringCollider): void {
    this.colliders.push(collider);
  }

  /** Snap every tail back to the animated pose (teleport, respawn, class swap). */
  reset(): void {
    for (const joint of this.joints) {
      joint.bone.quaternion.copy(joint.restLocal);
      joint.bone.updateMatrixWorld(true);
      joint.current.copy(joint.tailLocal).applyMatrix4(joint.bone.matrixWorld);
      joint.prev.copy(joint.current);
    }
    this.acc = 0;
  }

  /**
   * Advance the chains. The caller refreshes the skeleton's world matrices
   * first (HeroRig does once per frame); within the substeps each joint only
   * recomputes its own matrix as the chain is walked root → tip.
   */
  update(dt: number): void {
    const t0 = performance.now();
    this.acc = Math.min(this.acc + Math.max(0, dt), STEP * MAX_STEPS);
    if (this.acc >= STEP) this.cacheColliders();
    let steps = 0;
    while (this.acc >= STEP && steps < MAX_STEPS) {
      this.step(STEP);
      this.acc -= STEP;
      steps++;
    }
    this.lastMs = performance.now() - t0;
  }

  /** Collider centres and capsule ends in world space, once per frame (the body is still within a frame). */
  private cacheColliders(): void {
    const n = this.colliders.length;
    if (this.cacheA.length < n * 3) {
      this.cacheA = new Float32Array(n * 3);
      this.cacheB = new Float32Array(n * 3);
    }
    for (let i = 0; i < n; i++) {
      const collider = this.colliders[i];
      _a.copy(collider.offset).applyMatrix4(collider.bone.matrixWorld).toArray(this.cacheA, i * 3);
      if (collider.tail) _b.copy(collider.tail).applyMatrix4(collider.bone.matrixWorld).toArray(this.cacheB, i * 3);
    }
  }

  private step(h: number): void {
    for (const joint of this.joints) {
      const s = joint.settings;
      const bone = joint.bone;
      const parent = bone.parent;
      if (!parent) continue;
      // Own matrix only: the parent is fresh (rig, or the previous joint).
      bone.matrixWorld.multiplyMatrices(parent.matrixWorld, bone.matrix);
      _head.setFromMatrixPosition(bone.matrixWorld);
      _qParent.setFromRotationMatrix(_m.extractRotation(parent.matrixWorld));

      // Rest direction in world: the animated parent times the bone's rest rotation.
      _dir.copy(joint.boneAxis).applyQuaternion(joint.restLocal).applyQuaternion(_qParent);
      _force.copy(this.force).multiplyScalar(s.windScale ?? 1);
      _force.y += this.lift;

      _next
        .copy(joint.current)
        // VRM drag is per 60 Hz frame; convert so substeps keep the same feel.
        .addScaledVector(_a.subVectors(joint.current, joint.prev), Math.pow(1 - s.drag, h * 60))
        .addScaledVector(_dir, s.stiffness * h)
        .addScaledVector(_gravity, s.gravity * h)
        .addScaledVector(_force, h * h);
      this.constrain(_head, _next, joint.length);
      this.collide(_head, _next, joint);

      joint.prev.copy(joint.current);
      joint.current.copy(_next);

      // Point the bone at its tail: rotation from the rest axis to the new
      // direction, expressed in the bone's rest frame.
      _q.copy(_qParent).multiply(joint.restLocal).invert();
      _b.subVectors(_next, _head).applyQuaternion(_q).normalize();
      _q.setFromUnitVectors(joint.boneAxis, _b);
      bone.quaternion.copy(joint.restLocal).multiply(_q);
      bone.updateMatrix();
      bone.matrixWorld.multiplyMatrices(parent.matrixWorld, bone.matrix);
    }
  }

  private constrain(head: THREE.Vector3, tail: THREE.Vector3, length: number): void {
    _p.subVectors(tail, head);
    const d = _p.length();
    if (d < 1e-6) _p.set(0, -1, 0);
    else _p.multiplyScalar(1 / d);
    tail.copy(head).addScaledVector(_p, length);
  }

  private collide(head: THREE.Vector3, tail: THREE.Vector3, joint: Joint): void {
    for (let i = 0; i < this.colliders.length; i++) {
      const collider = this.colliders[i];
      _a.fromArray(this.cacheA, i * 3);
      // Closest point on the capsule segment (or the sphere centre).
      if (collider.tail) {
        _b.fromArray(this.cacheB, i * 3);
        _seg.subVectors(_b, _a);
        const lenSq = _seg.lengthSq();
        const t = lenSq > 1e-8 ? THREE.MathUtils.clamp(_p.subVectors(tail, _a).dot(_seg) / lenSq, 0, 1) : 0;
        _a.addScaledVector(_seg, t);
      }
      const reach = collider.radius + joint.settings.hitRadius;
      _p.subVectors(tail, _a);
      const d = _p.length();
      if (d >= reach) continue;
      if (d < 1e-6) _p.set(0, 0, -1);
      else _p.multiplyScalar(1 / d);
      tail.copy(_a).addScaledVector(_p, reach);
      this.constrain(head, tail, joint.length);
    }
  }
}
