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

/**
 * #101 Upheaval's pillar: a shaft of ground pushed straight up, courses of rock
 * and soil with slabs torn up against its sides, and a level top of turned
 * earth at y = 1 that carries whoever stands on it.
 */
export function buildPillar(): THREE.BufferGeometry {
  const b = new MeshBuilder();
  const base = -0.06;
  const courses = 7;
  const step = (0.95 - base) / courses;
  for (let i = 0; i < courses; i++) {
    const h = (k: number): number => hash3(i * 2.3, k, 5, 71) - 0.5;
    const r = 0.45 * (1 - 0.1 * (i / courses)) * (1 + h(1) * 0.16);
    const drum = new THREE.CylinderGeometry(r * (0.97 + h(2) * 0.08), r, step * 1.1, 8, 1);
    b.add(rough(drum, 0.05, 700 + i), STRATA[(i * 3 + 1) % STRATA.length], {
      matrix: trs(h(3) * 0.05, base + step * (i + 0.5), h(4) * 0.05, h(5) * 1.4),
      variation: 0.12,
      painter: (c, n) => c.multiplyScalar(0.9 + Math.max(0, n.y) * 0.2),
    });
  }
  // The top it was lifted with: flat, a little wider than the shaft.
  b.add(new THREE.CylinderGeometry(0.5, 0.46, 0.07, 9, 1), STRATA[0], { matrix: trs(0, 0.965, 0, 0.3), variation: 0.1 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.35;
    const top = 0.34 + (hash3(i, 3, 9, 71) + (i % 2)) * 0.2;
    const slab = new THREE.BoxGeometry(0.3 + hash3(i, 1, 1, 72) * 0.14, top + 0.1, 0.12);
    b.add(rough(slab, 0.05, 740 + i), STRATA[(i * 2 + 2) % STRATA.length], {
      matrix: trs(Math.sin(a) * 0.46, top / 2 - 0.05, Math.cos(a) * 0.46, a, 0.1 + hash3(i, 2, 2, 73) * 0.12, (hash3(i, 5, 2, 74) - 0.5) * 0.3),
      variation: 0.14,
    });
  }
  return b.build();
}

/** #101 a stretch of Faultline's ridge: broken plates of rock on edge, driven up and away from the blow (−x). */
export function buildRidge(): THREE.BufferGeometry {
  const b = new MeshBuilder();
  const plates = [
    { x: 0.2, z: -0.06, w: 0.52, top: 1, thick: 0.62, lean: 0.34, seed: 2 },
    { x: -0.22, z: 0.1, w: 0.46, top: 0.82, thick: 0.56, lean: 0.42, seed: 5 },
    { x: 0.4, z: 0.22, w: 0.32, top: 0.55, thick: 0.4, lean: 0.24, seed: 7 },
    { x: -0.02, z: -0.34, w: 0.38, top: 0.48, thick: 0.34, lean: 0.5, seed: 9 },
  ];
  for (const p of plates) {
    const box = new THREE.BoxGeometry(p.w, p.top + 0.16, p.thick, 1, 2, 1);
    const q = box.getAttribute('position') as THREE.BufferAttribute;
    const half = (p.top + 0.16) / 2;
    for (let i = 0; i < q.count; i++) {
      const u = (q.getY(i) + half) / (half * 2);
      // To an edge at the top, and leaning.
      const k = 1 - 0.72 * u * u;
      q.setX(i, q.getX(i) * k - p.lean * u * u * p.top * 0.6);
      q.setZ(i, q.getZ(i) * (1 - 0.6 * u));
      if (u > 0.9 && q.getX(i) > -p.lean * p.top * 0.6) q.setY(i, q.getY(i) - 0.1 * p.top);
    }
    b.add(rough(box, 0.05, 800 + p.seed), STRATA[p.seed % STRATA.length], {
      matrix: trs(p.x, half - 0.12, p.z, (hash3(p.seed, 1, 2, 81) - 0.5) * 0.5),
      variation: 0.14,
      painter: (c, n) => c.multiplyScalar(0.92 + Math.max(0, n.y) * 0.22),
    });
  }
  for (const [x, z, r] of [[-0.4, -0.5, 0.12], [0.1, 0.56, 0.15], [0.42, -0.42, 0.1], [-0.36, 0.48, 0.1]] as const) {
    b.add(rough(new THREE.DodecahedronGeometry(r, 0), 0.05, 830 + Math.round(x * 10)), STRATA[0], { matrix: trs(x, 0.07, z, x * 5), variation: 0.16 });
  }
  return b.build();
}

/** #101 the rock Boulder throws, about 1 m across: one lump of the same ground, soil still on it. */
export function buildBoulder(): THREE.BufferGeometry {
  const b = new MeshBuilder();
  b.add(rough(new THREE.IcosahedronGeometry(0.5, 1), 0.13, 901), STRATA[3], { variation: 0.16, painter: (c, n) => c.multiplyScalar(0.86 + Math.max(0, n.y) * 0.24) });
  b.add(rough(new THREE.DodecahedronGeometry(0.3, 0), 0.08, 902), STRATA[5], { matrix: trs(0.28, 0.16, 0.12, 1.1, 0.4, 0.2), variation: 0.16 });
  b.add(rough(new THREE.DodecahedronGeometry(0.27, 0), 0.08, 903), STRATA[0], { matrix: trs(-0.26, -0.2, 0.16, 0.6, 1.2, 0.5), variation: 0.16 });
  b.add(rough(new THREE.DodecahedronGeometry(0.24, 0), 0.08, 904), STRATA[1], { matrix: trs(0.02, 0.14, -0.34, 2.1, 0.3, 0.9), variation: 0.16 });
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
