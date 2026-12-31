import * as THREE from 'three';
import { hash01 } from '../../visuals/characters/ProceduralKit';

/** Where tongues leave him: bone, and how far beside it (his left, up, ahead: m). */
const ROOTS: ReadonlyArray<readonly [bone: string, x: number, y: number, z: number]> = [
  ['upperarm_l', 0.06, 0.1, -0.02], ['upperarm_r', -0.06, 0.1, -0.02], ['clavicle_l', 0.08, 0.09, -0.1], ['clavicle_r', -0.08, 0.09, -0.1],
  ['spine_03', 0.16, 0.05, -0.2], ['spine_03', -0.16, 0.05, -0.2], ['spine_02', 0.24, 0, -0.18], ['spine_02', -0.24, 0, -0.18],
  ['spine_01', 0.27, 0.02, -0.18], ['spine_01', -0.27, 0.02, -0.18], ['upperarm_l', 0, 0.06, -0.12], ['upperarm_r', 0, 0.06, -0.12],
];
const EACH = 2;
/** Seconds one lives, how high it climbs (m). */
const LIFE = 2.6;
const RISE = 0.5;

const _p = new THREE.Vector3();
const _at = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _e = new THREE.Euler();

/** One tongue, a metre high about its foot: broad low down, drawn out to a bent point; pale blue at the foot, white above. */
function tongue(): THREE.BufferGeometry {
  const rows: ReadonlyArray<readonly [y: number, r: number, bend: number]> = [[0, 0.02, 0], [0.12, 0.18, 0.01], [0.27, 0.22, 0.05], [0.44, 0.16, 0.11], [0.62, 0.1, 0.1], [0.8, 0.05, 0.02], [1, 0, -0.1]];
  const sides = 6;
  const position: number[] = [];
  const colour: number[] = [];
  const index: number[] = [];
  const [low, high] = [new THREE.Color(0.2, 0.36, 0.8), new THREE.Color(0.88, 0.93, 1)];
  const c = new THREE.Color();
  rows.forEach(([y, r, bend], i) => {
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * Math.PI * 2;
      position.push(Math.cos(a) * r + bend, y, Math.sin(a) * r * 0.6);
      c.copy(low).lerp(high, THREE.MathUtils.smoothstep(y, 0, 0.62)).toArray(colour, colour.length);
      if (i === 0) continue;
      const [p, q, n] = [(i - 1) * sides + k, (i - 1) * sides + ((k + 1) % sides), sides];
      index.push(p, p + n, q, q, p + n, q + n);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  g.setIndex(index);
  return g;
}

/** #276: the white flame of the White Knight: slow solid tongues, no light and no glow. One draw, none while he jokes. */
export class WhiteFlame {
  readonly mesh = new THREE.InstancedMesh(tongue(), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }), ROOTS.length * EACH);
  private clock = 0;

  constructor(private readonly bones: ReadonlyMap<string, THREE.Bone>) {
    this.mesh.name = 'white-flame';
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  }

  /** After the pose. `turn`: the body's own, in the world; the mesh lies in the world's space. */
  update(dt: number, much: number, turn: THREE.Quaternion): void {
    this.mesh.visible = much > 0.01;
    if (!this.mesh.visible) return;
    this.clock += dt;
    for (let i = 0; i < this.mesh.count; i++) {
      const [name, x, y, z] = ROOTS[i % ROOTS.length];
      const own = this.clock / LIFE + hash01(i * 7.31);
      const age = own - Math.floor(own);
      const seed = hash01(i * 3.7 + Math.floor(own) * 1.93);
      const bone = this.bones.get(name);
      // Swells slowly, thins out as it leaves.
      const size = Math.sin(Math.PI * Math.min(1, age ** 0.7)) * much * (0.65 + 0.6 * seed);
      if (!bone || size < 0.01) {
        this.mesh.setMatrixAt(i, _m.makeScale(0, 0, 0));
        continue;
      }
      _p.setFromMatrixPosition(bone.matrixWorld).add(_at.set(x + (seed - 0.5) * 0.12, y, z).applyQuaternion(turn));
      _p.x += Math.sin(age * 4 + i) * 0.03;
      // It licks from where it is rooted, and only late lets go.
      _p.y += Math.max(0, age - 0.45) * RISE - 0.05;
      _p.z += Math.cos(age * 3.4 + i * 2) * 0.03;
      _q.setFromEuler(_e.set(Math.sin(this.clock * 1.6 + i) * 0.14, seed * 6.28, Math.sin(this.clock * 1.9 + i * 1.7) * 0.2));
      const wide = 0.52 * size * (1 - 0.55 * age);
      this.mesh.setMatrixAt(i, _m.compose(_p, _q, _s.set(wide, 0.62 * size * (0.7 + 0.5 * age), wide)));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}
