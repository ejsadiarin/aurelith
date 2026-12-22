/**
 * What raised cover looks like (#77). One block of Bastion and one ice spike,
 * authored in a unit box (x −0.5…0.5 along the wall, y 0…1 up, z −0.5…0.5
 * through it) and scaled per block. The same geometry is sliced and shattered,
 * so every part must stay closed. Art pass (#78): replace these two builders
 * and materials; nothing else needs to change.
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

export function buildStoneBlock(): THREE.BufferGeometry {
  const b = new MeshBuilder();
  const dark = new THREE.Color(0x6e5f4c);
  // Torn out of the ground: darker, earthier at the foot, pale where it broke.
  const painter = (c: THREE.Color, n: THREE.Vector3, centre: THREE.Vector3): void => {
    c.lerp(dark, Math.max(0, 0.55 - centre.y) * 0.9);
    c.multiplyScalar(0.94 + Math.max(0, n.y) * 0.14);
  };
  b.add(rough(new THREE.BoxGeometry(1.02, 0.56, 1), 0.09, 3), PAL.stoneWarm, { matrix: trs(0, 0.16, 0), variation: 0.12, painter });
  b.add(rough(new THREE.BoxGeometry(0.98, 0.34, 0.88), 0.1, 11), PAL.stone, { matrix: trs(0.01, 0.56, 0.02), variation: 0.12, painter });
  b.add(rough(new THREE.BoxGeometry(0.62, 0.32, 0.76), 0.12, 23), PAL.stoneWarm, { matrix: trs(-0.17, 0.84, -0.02), variation: 0.12, painter });
  b.add(rough(new THREE.BoxGeometry(0.4, 0.24, 0.72), 0.12, 31), PAL.stoneLight, { matrix: trs(0.29, 0.8, 0.03), variation: 0.12, painter });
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
