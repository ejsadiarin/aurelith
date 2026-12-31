import * as THREE from 'three';
import { withLeaves } from '../foliage';
import { shopLight } from './shopLight';

/** The short leg of a spray's triangle, as a share of the long one: leaves (0.75), blossoms (0.45), twigs (0.25; the atlas's cell 7). */
const kindOf = (share: number): number => (share > 0.6 ? 0 : share > 0.35 ? 1 : 7);

const _p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();

/**
 * Blossoms and leaves of the kingdom (#274) from their `-bloom` piece (caldrath_bloom.py): one right-angled triangle a
 * spray becomes the four corners `withLeaves` opens toward the eye.
 */
export function spraysOf(piece: THREE.BufferGeometry): THREE.BufferGeometry {
  const [at, normal, color] = ['position', 'normal', 'color'].map((name) => piece.getAttribute(name));
  const index = piece.index;
  const many = (index ? index.count : at.count) / 3;
  const position = new Float32Array(many * 12);
  const up = new Float32Array(many * 12);
  const leafN = new Float32Array(many * 12);
  const tint = new Float32Array(many * 16);
  const leaf = new Float32Array(many * 16);
  const faces = new Uint32Array(many * 6);
  for (let i = 0; i < many; i++) {
    const v = [0, 1, 2].map((k) => (index ? index.getX(i * 3 + k) : i * 3 + k));
    v.forEach((n, k) => _p[k].fromBufferAttribute(at, n));
    // Its middle is where the right angle is: the packer may have turned the triangle.
    let mid = 0;
    let least = Infinity;
    for (let k = 0; k < 3; k++) {
      const cos = Math.abs(_a.subVectors(_p[(k + 1) % 3], _p[k]).normalize().dot(_b.subVectors(_p[(k + 2) % 3], _p[k]).normalize()));
      if (cos < least) [least, mid] = [cos, k];
    }
    const legs = [_p[(mid + 1) % 3].distanceTo(_p[mid]), _p[(mid + 2) % 3].distanceTo(_p[mid])];
    const size = Math.max(...legs);
    const kind = kindOf(Math.min(...legs) / size);
    const seed = ((i * 0.618034) % 1) * 0.98 + 0.01;
    for (let c = 0; c < 4; c++) {
      const n = i * 4 + c;
      _p[mid].toArray(position, n * 3);
      for (let k = 0; k < 3; k++) up[n * 3 + k] = leafN[n * 3 + k] = normal.getComponent(v[mid], k);
      for (let k = 0; k < 4; k++) tint[n * 4 + k] = color.getComponent(v[mid], k);
      leaf.set([c === 0 || c === 3 ? -1 : 1, c < 2 ? -1 : 1, size, kind + seed], n * 4);
    }
    faces.set([0, 1, 2, 0, 2, 3].map((k) => i * 4 + k), i * 6);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(up, 3));
  g.setAttribute('aLeafN', new THREE.BufferAttribute(leafN, 3));
  g.setAttribute('color', new THREE.BufferAttribute(tint, 4));
  g.setAttribute('aLeaf', new THREE.BufferAttribute(leaf, 4));
  g.setIndex(new THREE.BufferAttribute(faces, 1));
  g.boundingSphere = piece.boundingSphere?.clone() ?? null;
  return g;
}

/** Vertex alpha: how much lamplight a spray stands in once evening has come. */
export function bloomMaterial(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
  material.name = 'bloom';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.shopLight = shopLight;
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec2 shopLight;').replace(
      '#include <emissivemap_fragment>',
      /* glsl */ `
      totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.82, 0.62) * vColor.a * (0.08 + shopLight.x * 0.72);
      diffuseColor.a = 1.0;`,
    );
  };
  material.customProgramCacheKey = () => 'aurelith-bloom-1';
  return withLeaves(material);
}
