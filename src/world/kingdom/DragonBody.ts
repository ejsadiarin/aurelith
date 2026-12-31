import type * as Rapier from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { groups, LAYER, RAPIER, type Physics } from '../../physics/Physics';

/** Of a bone as it was modelled: the bone, how it is turned there (its own +y runs along it), and where it begins. */
export interface Bared {
  bone: THREE.Bone;
  turn: THREE.Quaternion;
  at: THREE.Vector3;
}

interface Part {
  bone: THREE.Bone;
  /** In the bone's own space: the capsule's middle; half its straight length; its radius (m). */
  middle: THREE.Vector3;
  half: number;
  radius: number;
  /** Its ends in the world now. */
  a: THREE.Vector3;
  b: THREE.Vector3;
  collider: Rapier.Collider | null;
}

/** Wings are cloth over fingers, toes a hand high: neither holds anybody. */
const LEFT_OUT = /^(arm|fore|f\d|toe)/;
/** Solid while somebody is this near its middle (m); beyond, nothing is moved. */
const NEAR = 42;
/** Whoever it lays its head upon is moved aside this fast at most (m/s). */
const ASIDE = 3.4;
/** The hero as it feels them: from the knee to the head, and how broad. */
const HERO = { low: 0.42, high: 1.5, radius: 0.37 } as const;
/** All but the ground's own question: nobody stands on it, or is lifted through it. */
const HOLDS = 0xffff & ~LAYER.FEET;

const _ab = new THREE.Vector3();
const _m = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _to = new THREE.Vector3();
const _was = new THREE.Vector3();

/**
 * The white dragon's body as one meets it (#282): a capsule for every bone of head, neck, trunk, legs and tail, fitted to the skin that hangs on it and moved with it,
 * whatever it does on its bed; none while it is out. A mesh laid down once it had settled let everybody walk through a head that had turned.
 */
export class DragonBody {
  readonly parts: Part[] = [];

  constructor(mesh: THREE.SkinnedMesh, bared: readonly Bared[]) {
    const { position, skinIndex, skinWeight, color } = mesh.geometry.attributes as Record<string, THREE.BufferAttribute>;
    const own = new Map(bared.map((b) => [b.bone, [] as THREE.Vector3[]]));
    const back = new Map(bared.map((b) => [b.bone, { turn: b.turn.clone().invert(), at: b.at }]));
    for (let i = 0; i < position.count; i++) {
      // Its alpha tells scales from horn.
      if (color.getW(i) < 0.2) continue;
      let best = 0;
      for (let k = 1; k < 4; k++) if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, best)) best = k;
      const bone = mesh.skeleton.bones[skinIndex.getComponent(i, best)];
      const b = back.get(bone);
      if (b) own.get(bone)!.push(new THREE.Vector3().fromBufferAttribute(position, i).sub(b.at).applyQuaternion(b.turn));
    }
    for (const [bone, points] of own) {
      if (LEFT_OUT.test(bone.name) || points.length < 12) continue;
      const ys = points.map((p) => p.y).sort((p, q) => p - q);
      const [low, high] = [ys[Math.floor(ys.length * 0.04)], ys[Math.floor(ys.length * 0.96)]];
      const box = new THREE.Box3().setFromPoints(points);
      const middle = box.getCenter(new THREE.Vector3()).setY((low + high) / 2);
      const wide = points.map((p) => Math.hypot(p.x - middle.x, p.z - middle.z)).sort((p, q) => p - q);
      const radius = wide[Math.floor(wide.length * 0.72)];
      this.parts.push({ bone, middle, half: Math.max(0.02, (high - low) / 2 - radius * 0.55), radius, a: new THREE.Vector3(), b: new THREE.Vector3(), collider: null });
    }
  }

  /** After its pose. `hero` and `middle` in one space; `home`: it lies on its bed. */
  follow(physics: Physics, near: boolean): void {
    for (const part of this.parts) {
      if (!near) {
        physics.removeCollider(part.collider);
        part.collider = null;
        continue;
      }
      part.bone.matrixWorld.decompose(_was, _q, _m);
      _to.copy(part.middle).applyQuaternion(_q).add(_was);
      _ab.set(0, part.half, 0).applyQuaternion(_q);
      part.a.copy(_to).sub(_ab);
      part.b.copy(_to).add(_ab);
      part.collider ??= physics.world.createCollider(RAPIER.ColliderDesc.capsule(part.half, part.radius).setCollisionGroups(groups(LAYER.STATIC, HOLDS)));
      part.collider.setTranslation(_to);
      part.collider.setRotation(_q);
    }
  }

  static near(hero: THREE.Vector3, middle: THREE.Vector3): boolean {
    return hero.distanceTo(middle) < NEAR;
  }

  /** Moves whoever stands inside it aside, along the ground; true if somebody did. `feet` is changed. */
  aside(dt: number, feet: THREE.Vector3, physics: Physics): boolean {
    if (!this.parts[0]?.collider) return false;
    _was.copy(feet);
    // It may press from two sides: a few rounds, the deepest first.
    for (let round = 0; round < 3; round++) {
      let deepest = 0.012;
      for (const { a, b, radius } of this.parts) {
        const deep = press(a, b, radius, feet, _m);
        if (deep <= deepest) continue;
        deepest = deep;
        _to.copy(_m);
      }
      if (deepest <= 0.012) break;
      feet.addScaledVector(_to, deepest);
    }
    _to.subVectors(feet, _was);
    const far = _to.length();
    if (far === 0) return false;
    feet.copy(_was).addScaledVector(_to, Math.min(1, (ASIDE * dt) / far));
    // Never into the throne or a wall.
    _ab.copy(_was).setY(_was.y + 0.9);
    _m.copy(feet).setY(feet.y + 0.9);
    if (physics.sphereCast(_ab, _m, 0.3, LAYER.STATIC, LAYER.FEET) < 1) feet.copy(_was);
    return true;
  }
}

/** How far along the ground, and which way, somebody at `feet` has to go to be clear of a capsule; 0 when they are. */
export function press(a: THREE.Vector3, b: THREE.Vector3, radius: number, feet: THREE.Vector3, way: THREE.Vector3): number {
  // The nearest point of its middle line to the hero's own upright line.
  const [dx, dy, dz] = [b.x - a.x, b.y - a.y, b.z - a.z];
  const flat = dx * dx + dz * dz;
  const [low, high] = [feet.y + HERO.low, feet.y + HERO.high];
  let t = flat > 1e-6 ? THREE.MathUtils.clamp(((feet.x - a.x) * dx + (feet.z - a.z) * dz) / flat, 0, 1) : 0.5;
  let y = THREE.MathUtils.clamp(a.y + dy * t, low, high);
  t = THREE.MathUtils.clamp(((feet.x - a.x) * dx + (y - a.y) * dy + (feet.z - a.z) * dz) / (flat + dy * dy), 0, 1);
  y = THREE.MathUtils.clamp(a.y + dy * t, low, high);
  const up = Math.abs(a.y + dy * t - y);
  const need = radius + HERO.radius;
  if (up >= need) return 0;
  way.set(feet.x - a.x - dx * t, 0, feet.z - a.z - dz * t);
  const now = way.length();
  const deep = Math.sqrt(need * need - up * up) - now;
  if (deep <= 0) return 0;
  // Right under its middle line: across it.
  if (now < 0.02) way.set(dz, 0, -dx).normalize();
  else way.divideScalar(now);
  if (way.lengthSq() < 0.5) way.set(1, 0, 0);
  return deep;
}
