/**
 * What raised cover looks like (#77). One block of Bastion and one ice spike,
 * authored in a unit box (x −0.5…0.5 along the wall, y 0…1 up, z −0.5…0.5
 * through it) and scaled per block. The same geometry is sliced and shattered,
 * so every part must stay closed. `CoverBodies` turns and leans
 * every block a little differently.
 */
import * as THREE from 'three';
import { MeshBuilder, trs } from '../../world/geometry';
import { hash3 } from '../../world/noise';
import { PAL } from '../../world/palette';
import { withRockGrain } from '../../world/rockGrain';

/** Pull a box's corners about, the same for every copy of a corner (it stays closed). */
function rough(geometry: THREE.BufferGeometry, amount: number, seed: number): THREE.BufferGeometry {
  const p = geometry.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    p.setXYZ(i, x + (hash3(x, y, z, seed) - 0.5) * amount, y + (hash3(x, y, z, seed + 7) - 0.5) * amount, z + (hash3(x, y, z, seed + 13) - 0.5) * amount * 1.4);
  }
  return geometry;
}

/** Earth and rock in the order they lie in the ground: dark soil at the foot, paler rock above. */
const STRATA = [0x86694a, 0xa58763, 0xb79c74, 0x9a8362, 0xc6ad84, 0xae9670, 0xd2bb92] as const;

/**
 * One slab of ground pushed up on end (#101): courses of rock and soil, each a
 * little askew on the last, tilted as a whole and broken off at the top.
 */
function pushedSlab(b: MeshBuilder, o: { x: number; z: number; half: number; top: number; depth: number; tilt: number; courses: number; seed: number }): void {
  const base = -0.12;
  const step = (o.top - base) / o.courses;
  const lean = new THREE.Matrix4().makeRotationZ(o.tilt);
  // One outline from foot to crest: every course starts as wide as the last one ended.
  const wide = (k: number): number => {
    const t = k / o.courses;
    return (1 - 0.4 * t * t - (t > 0.99 ? 0.38 : 0)) * (1 + (hash3(k, o.seed, 1, 41) - 0.5) * 0.14);
  };
  for (let i = 0; i < o.courses; i++) {
    const h = (k: number): number => hash3(i * 1.7, o.seed, k, 41) - 0.5;
    const last = i === o.courses - 1;
    const box = new THREE.BoxGeometry(o.half * 2 * wide(i), step * (last ? 1.5 : 1.08), o.depth * wide(i));
    // Narrower on top; the last course breaks off to a ragged edge on one side.
    const p = box.getAttribute('position') as THREE.BufferAttribute;
    const k = wide(i + 1) / wide(i);
    const cut = last ? step * 0.9 : 0;
    for (let v = 0; v < p.count; v++) {
      if (p.getY(v) <= 0) continue;
      const right = p.getX(v) > 0;
      p.setX(v, p.getX(v) * k);
      p.setZ(v, p.getZ(v) * k);
      if (right === o.seed % 2 > 0) p.setY(v, p.getY(v) - cut);
    }
    const m = lean.clone().multiply(trs(h(3) * 0.035, base + step * (i + (last ? 0.72 : 0.5)), h(4) * 0.05, 0, h(5) * 0.08));
    m.premultiply(new THREE.Matrix4().makeTranslation(o.x, 0, o.z));
    b.add(rough(box, 0.06, o.seed * 10 + i), STRATA[(i * 2 + o.seed) % STRATA.length], {
      matrix: m,
      variation: 0.1,
      painter: (c, n) => c.multiplyScalar(0.92 + Math.max(0, n.y) * 0.2),
    });
  }
}

/** A stretch of earth wall: two slabs of different height, a third behind, clods torn up at the foot. */
export function buildStoneBlock(): THREE.BufferGeometry {
  const b = new MeshBuilder();
  pushedSlab(b, { x: -0.22, z: -0.04, half: 0.42, top: 1.02, depth: 0.86, tilt: 0.09, courses: 5, seed: 3 });
  pushedSlab(b, { x: 0.3, z: 0.05, half: 0.36, top: 0.84, depth: 0.92, tilt: -0.12, courses: 4, seed: 5 });
  pushedSlab(b, { x: 0.05, z: 0.3, half: 0.4, top: 0.56, depth: 0.42, tilt: 0.05, courses: 3, seed: 8 });
  for (const [x, z, r, seed] of [[-0.4, -0.52, 0.13, 1], [0.14, -0.58, 0.17, 2], [0.42, -0.5, 0.1, 3], [-0.1, 0.56, 0.15, 4], [0.38, 0.54, 0.12, 5]] as const) {
    b.add(rough(new THREE.DodecahedronGeometry(r, 0), 0.05, 60 + seed), seed % 2 ? STRATA[0] : STRATA[1], { matrix: trs(x, 0.13, z, seed), variation: 0.16 });
  }
  return b.build();
}

export function buildIceSpike(): THREE.BufferGeometry {
  const b = new MeshBuilder();
  const core = new THREE.Color(0xf2fcff);
  const painter = (c: THREE.Color, _n: THREE.Vector3, centre: THREE.Vector3): void => {
    c.lerp(core, Math.min(1, Math.max(0, centre.y)) * 0.55);
  };
  b.add(new THREE.ConeGeometry(0.42, 1.12, 6, 1), 0x9fdcf2, { matrix: trs(0, 0.46, 0, 0.3, 0.08, 0), variation: 0.16, painter });
  b.add(new THREE.ConeGeometry(0.24, 0.74, 5, 1), 0x86cfea, { matrix: trs(0.26, 0.28, 0.1, 1.1, 0.1, -0.42), variation: 0.16, painter });
  b.add(new THREE.ConeGeometry(0.2, 0.56, 5, 1), 0xb4e6f6, { matrix: trs(-0.27, 0.2, -0.06, 2.0, -0.12, 0.5), variation: 0.16, painter });
  return b.build();
}

export function stoneMaterial(): THREE.Material {
  return withRockGrain(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.92, metalness: 0.01 }), { scale: 0.9, strength: 0.75, bump: 0.8 });
}

export function iceMaterial(): THREE.Material {
  return new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.16, metalness: 0.02, emissive: 0x2a6f8a, emissiveIntensity: 0.22 });
}
