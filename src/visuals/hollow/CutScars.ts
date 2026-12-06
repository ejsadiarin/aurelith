/**
 * #60: the glowing scar a Cleave leaves across a Hollow it didn't kill. A thin
 * additive streak along the stroke's line through the body (the cut plane's
 * horizontal-ish axis at the body), turned to face the eye, riding the body
 * (parented to its root) and fading over a second. Pooled: no allocation per
 * scar; the pool exists from the start, so its program is compiled at warm-up.
 */
import * as THREE from 'three';

const POOL = 8;
const LIFE = 1.1;

interface Scar {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  age: number;
}

const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _c = new THREE.Vector3();
const _inv = new THREE.Matrix4();

export class CutScars {
  private readonly scars: Scar[] = [];
  private readonly geometry: THREE.PlaneGeometry;
  private next = 0;

  constructor(private readonly park: THREE.Object3D) {
    this.geometry = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < POOL; i++) {
      const material = new THREE.MeshBasicMaterial({
        color: 0xffc46a,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(this.geometry, material);
      mesh.name = 'hollow-cut-scar';
      mesh.renderOrder = 41;
      mesh.frustumCulled = false;
      mesh.visible = false;
      this.park.add(mesh);
      this.scars.push({ mesh, material, age: LIFE });
    }
  }

  /**
   * A scar on `root` (a body `width` wide around world point `center`) along
   * the plane with normal n, facing `eye`.
   */
  add(root: THREE.Object3D, center: THREE.Vector3, width: number, nx: number, ny: number, nz: number, eye: THREE.Vector3): void {
    const scar = this.scars[this.next];
    this.next = (this.next + 1) % POOL;
    // Long axis: in the plane, perpendicular to the eye direction (the drawn line on screen).
    _z.subVectors(eye, center).normalize();
    _x.set(nx, ny, nz).cross(_z);
    if (_x.lengthSq() < 1e-6) _x.set(1, 0, 0);
    _x.normalize();
    _y.crossVectors(_z, _x).normalize();
    _m.makeBasis(_x, _y, _z).setPosition(center);
    root.updateMatrixWorld(true);
    _inv.copy(root.matrixWorld).invert();
    _m.premultiply(_inv);
    root.add(scar.mesh);
    _m.decompose(scar.mesh.position, scar.mesh.quaternion, _c);
    // The root's own scale is undone so the streak keeps its world size.
    const s = _c.x || 1;
    scar.mesh.scale.set(width / s, (0.07 + width * 0.02) / s, 1 / s);
    scar.mesh.visible = true;
    scar.age = 0;
    scar.material.opacity = 1;
  }

  update(dt: number): void {
    for (const scar of this.scars) {
      if (scar.age >= LIFE) continue;
      scar.age += dt;
      const t = scar.age / LIFE;
      if (t >= 1 || !scar.mesh.parent || !isShown(scar.mesh.parent)) {
        this.retire(scar);
        continue;
      }
      // A white-hot flash, then an ember line that thins out.
      scar.material.opacity = (1 - t) * (1 - t);
      scar.material.color.setRGB(1, 0.78 - t * 0.35, 0.42 - t * 0.3);
    }
  }

  /** Drop every scar still riding `root` (a body that leaves). */
  detach(root: THREE.Object3D): void {
    for (const scar of this.scars) if (scar.mesh.parent === root) this.retire(scar);
  }

  get active(): number {
    return this.scars.filter((s) => s.age < LIFE).length;
  }

  dispose(): void {
    for (const scar of this.scars) {
      scar.mesh.removeFromParent();
      scar.material.dispose();
    }
    this.geometry.dispose();
  }

  private retire(scar: Scar): void {
    scar.age = LIFE;
    scar.mesh.visible = false;
    scar.material.opacity = 0;
    this.park.add(scar.mesh);
  }
}

function isShown(object: THREE.Object3D): boolean {
  for (let o: THREE.Object3D | null = object; o; o = o.parent) if (!o.visible) return false;
  return true;
}
