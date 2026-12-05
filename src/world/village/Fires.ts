import * as THREE from 'three';

const POOL = 8;
const LIFE = 11;

interface Flame {
  group: THREE.Group;
  tongues: THREE.Mesh[];
  age: number;
  seed: number;
}

/**
 * Small cosmetic fires (#24): a fallen Emberwick lantern sets the ground
 * alight for ~11 s. Three additive flame tongues flicker, then shrink and go
 * out. Pooled; no light sources, no damage.
 */
export class Fires {
  readonly group = new THREE.Group();
  private readonly flames: Flame[] = [];
  private readonly geometry = new THREE.ConeGeometry(0.22, 0.8, 6, 1, true).translate(0, 0.4, 0);
  private readonly outer = new THREE.MeshBasicMaterial({ color: 0xff7a2e, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: true });
  private readonly inner = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: true });
  private next = 0;

  constructor() {
    this.group.name = 'VillageFires';
    for (let i = 0; i < POOL; i++) {
      const group = new THREE.Group();
      const tongues: THREE.Mesh[] = [];
      for (let k = 0; k < 3; k++) {
        const mesh = new THREE.Mesh(this.geometry, k === 0 ? this.inner : this.outer);
        mesh.position.set(Math.cos(k * 2.1) * 0.16 * (k ? 1 : 0), 0, Math.sin(k * 2.1) * 0.16 * (k ? 1 : 0));
        mesh.frustumCulled = false;
        group.add(mesh);
        tongues.push(mesh);
      }
      group.visible = false;
      this.group.add(group);
      this.flames.push({ group, tongues, age: LIFE, seed: i * 1.7 });
    }
  }

  light(x: number, y: number, z: number): void {
    const flame = this.flames[this.next];
    this.next = (this.next + 1) % POOL;
    flame.group.position.set(x, y, z);
    flame.age = 0;
    flame.group.visible = true;
  }

  get burning(): number {
    let n = 0;
    for (const f of this.flames) if (f.age < LIFE) n++;
    return n;
  }

  update(dt: number, elapsed: number): void {
    for (const f of this.flames) {
      if (f.age >= LIFE) continue;
      f.age += dt;
      if (f.age >= LIFE) {
        f.group.visible = false;
        continue;
      }
      // Catch (0.4 s), burn, then gutter out over the last 4 s.
      const life = Math.min(1, f.age / 0.4) * Math.min(1, (LIFE - f.age) / 4);
      f.tongues.forEach((mesh, k) => {
        const flicker = 0.78 + Math.sin(elapsed * (11 + k * 3) + f.seed + k) * 0.14 + Math.sin(elapsed * 23 + k * 5) * 0.08;
        const h = (k === 0 ? 1.25 : 0.9) * life * flicker;
        mesh.scale.set(life * (k === 0 ? 0.8 : 1), h, life * (k === 0 ? 0.8 : 1));
        mesh.rotation.y = elapsed * (0.6 + k * 0.3) + f.seed;
      });
    }
  }

  reset(): void {
    for (const f of this.flames) {
      f.age = LIFE;
      f.group.visible = false;
    }
  }

  dispose(): void {
    this.geometry.dispose();
    this.outer.dispose();
    this.inner.dispose();
    this.group.removeFromParent();
  }
}
