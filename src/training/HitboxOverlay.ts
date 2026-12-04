import * as THREE from 'three';
import { hitProbe, type ProbeShape } from '../combat/HitProbe';
import type { Enemy } from '../game/Enemies';

/**
 * "Show hitboxes" (#7): draws every hit query's true shape on the ground for
 * 1.2 s (gold circles for Starfall/Frost Nova, pink paths for Cleave, blue
 * lines for Solar Lance, teal cones for melee) plus each enemy's hit radius.
 */
const SHAPE_LIFE = 1.2;
const COLORS: Record<ProbeShape['kind'], number> = {
  circle: 0xffd27a,
  path: 0xf2a8d2,
  cone: 0x8ef3e2,
};
/** Straight two-point queries (Solar Lance, Zoltraak) read apart from Cleave paths. */
const LINE_COLOR = 0x9fc8ff;
const SEGMENTS = 48;

interface LiveShape {
  line: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  age: number;
}

/** Half-width of a drawn outline, in metres: readable through spell VFX. */
const RIBBON = 0.075;

export class HitboxOverlay {
  readonly group = new THREE.Group();
  private readonly live: LiveShape[] = [];
  private readonly ringGeometry: THREE.BufferGeometry;
  private readonly ringMaterial: THREE.MeshBasicMaterial;
  private readonly rings: THREE.Mesh[] = [];
  private enabled = false;

  constructor(private readonly heightAt: (x: number, z: number) => number) {
    this.group.name = 'training-hitboxes';
    this.group.renderOrder = 20;
    // Unit ring, 6 cm thick at radius 1; scaled per enemy.
    this.ringGeometry = new THREE.RingGeometry(0.94, 1, SEGMENTS, 1);
    this.ringGeometry.rotateX(-Math.PI / 2);
    this.ringMaterial = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.6,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    hitProbe.enabled = on;
    this.group.visible = on;
    if (!on) {
      hitProbe.drain();
      this.clearShapes();
    }
  }

  get isEnabled(): boolean {
    return this.enabled;
  }

  /** Ability shapes currently drawn (for the harness). */
  get shapeCount(): number {
    return this.live.length;
  }

  /** Kinds of the ability shapes currently drawn (for the harness). */
  get shapeKinds(): string[] {
    return this.live.map((entry) => String(entry.line.userData.kind));
  }

  update(dt: number, enemies: readonly Enemy[]): void {
    if (!this.enabled) return;
    for (const shape of hitProbe.drain()) this.spawn(shape);
    for (let i = this.live.length - 1; i >= 0; i--) {
      const entry = this.live[i];
      entry.age += dt;
      entry.material.opacity = 0.95 * (1 - Math.min(1, entry.age / SHAPE_LIFE) ** 2);
      if (entry.age >= SHAPE_LIFE) {
        this.disposeShape(entry);
        this.live.splice(i, 1);
      }
    }

    // Enemy hit radii, pooled.
    let index = 0;
    for (const enemy of enemies) {
      if (!enemy.alive) continue;
      let ring = this.rings[index];
      if (!ring) {
        ring = new THREE.Mesh(this.ringGeometry, this.ringMaterial);
        ring.renderOrder = 21;
        this.rings.push(ring);
        this.group.add(ring);
      }
      ring.visible = true;
      ring.position.set(enemy.pos.x, enemy.pos.y + 0.08, enemy.pos.z);
      ring.scale.setScalar(enemy.radius);
      index += 1;
    }
    for (let i = index; i < this.rings.length; i++) this.rings[i].visible = false;
  }

  private spawn(shape: ProbeShape): void {
    const points: number[] = [];
    // Each outline segment becomes a flat ribbon quad hugging the ground.
    const push = (ax: number, az: number, bx: number, bz: number): void => {
      const dx = bx - ax;
      const dz = bz - az;
      const len = Math.hypot(dx, dz);
      if (len < 1e-5) return;
      const nx = (-dz / len) * RIBBON;
      const nz = (dx / len) * RIBBON;
      const ay = this.heightAt(ax, az) + 0.1;
      const by = this.heightAt(bx, bz) + 0.1;
      points.push(
        ax + nx, ay, az + nz, bx + nx, by, bz + nz, bx - nx, by, bz - nz,
        ax + nx, ay, az + nz, bx - nx, by, bz - nz, ax - nx, ay, az - nz,
      );
    };
    const circle = (x: number, z: number, r: number, from = 0, to = Math.PI * 2): void => {
      const steps = Math.max(8, Math.ceil((SEGMENTS * (to - from)) / (Math.PI * 2)));
      for (let i = 0; i < steps; i++) {
        const a0 = from + ((to - from) * i) / steps;
        const a1 = from + ((to - from) * (i + 1)) / steps;
        push(x + Math.sin(a0) * r, z + Math.cos(a0) * r, x + Math.sin(a1) * r, z + Math.cos(a1) * r);
      }
    };

    if (shape.kind === 'circle') {
      circle(shape.x, shape.z, shape.radius);
      // A cross marks the centre so offsets are readable.
      push(shape.x - 0.4, shape.z, shape.x + 0.4, shape.z);
      push(shape.x, shape.z - 0.4, shape.x, shape.z + 0.4);
    } else if (shape.kind === 'cone') {
      const from = shape.facing - shape.halfAngle;
      const to = shape.facing + shape.halfAngle;
      circle(shape.x, shape.z, shape.radius, from, to);
      push(shape.x, shape.z, shape.x + Math.sin(from) * shape.radius, shape.z + Math.cos(from) * shape.radius);
      push(shape.x, shape.z, shape.x + Math.sin(to) * shape.radius, shape.z + Math.cos(to) * shape.radius);
    } else {
      // Capsule outline: offset rails on both sides plus round end caps.
      const pts = shape.points;
      const w = shape.width;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1];
        const b = pts[i];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const len = Math.hypot(dx, dz);
        if (len < 1e-4) continue;
        const nx = (-dz / len) * w;
        const nz = (dx / len) * w;
        push(a.x + nx, a.z + nz, b.x + nx, b.z + nz);
        push(a.x - nx, a.z - nz, b.x - nx, b.z - nz);
        push(a.x, a.z, b.x, b.z);
      }
      const first = pts[0];
      const last = pts[pts.length - 1];
      circle(first.x, first.z, w);
      if (pts.length > 1) circle(last.x, last.z, w);
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    const straight = shape.kind === 'path' && shape.points.length === 2;
    const material = new THREE.MeshBasicMaterial({
      color: straight ? LINE_COLOR : COLORS[shape.kind],
      transparent: true,
      opacity: 0.95,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const line = new THREE.Mesh(geometry, material);
    line.renderOrder = 22;
    line.frustumCulled = false;
    line.userData.kind = straight ? 'line' : shape.kind;
    this.group.add(line);
    this.live.push({ line, material, age: 0 });
  }

  private disposeShape(entry: LiveShape): void {
    this.group.remove(entry.line);
    entry.line.geometry.dispose();
    entry.material.dispose();
  }

  private clearShapes(): void {
    for (const entry of this.live) this.disposeShape(entry);
    this.live.length = 0;
  }

  dispose(): void {
    this.setEnabled(false);
    for (const ring of this.rings) this.group.remove(ring);
    this.rings.length = 0;
    this.ringGeometry.dispose();
    this.ringMaterial.dispose();
    this.group.removeFromParent();
  }
}
