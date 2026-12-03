import * as THREE from 'three';
import { mergeRibbonGeometries, ribbonStrip, type RibbonSpec } from './geometry';
import { createClothMaterial } from './materials';

/** One merged draw call for every silk ribbon and torn banner in a place. */
export class ClothBatch {
  private readonly parts: THREE.BufferGeometry[] = [];
  private readonly material = createClothMaterial();
  private mesh: THREE.Mesh | null = null;

  add(spec: RibbonSpec): void {
    this.parts.push(ribbonStrip(spec, 8));
  }

  build(): THREE.Mesh {
    const geo = mergeRibbonGeometries(this.parts);
    const mesh = new THREE.Mesh(geo, this.material);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    this.mesh = mesh;
    return mesh;
  }

  update(elapsed: number): void {
    this.material.uniforms.uTime.value = elapsed;
    if (this.mesh) this.mesh.visible = true;
  }
}
