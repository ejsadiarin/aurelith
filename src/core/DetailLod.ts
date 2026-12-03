import * as THREE from 'three';

interface DetailEntry {
  mesh: THREE.Mesh;
  radius: number;
  enabled: boolean;
}

/**
 * Tiny character details (studs, fringe strands, cage pins, eyelids) are
 * authored as separate meshes for animation flexibility. At gameplay camera
 * distance many of them are barely one pixel wide, so we keep their draw calls
 * only when the camera can actually resolve them. Layers are used instead of
 * `visible` so blink/shimmer visibility owned by the character keepers is not
 * overwritten.
 */
export class DetailLod {
  private readonly entries: DetailEntry[] = [];
  private level = -1;

  constructor(root: THREE.Object3D, maxRadius = 0.085) {
    root.traverse((object) => {
      if (!(object instanceof THREE.Mesh) || object instanceof THREE.InstancedMesh) return;
      if (object instanceof THREE.SkinnedMesh) return;
      if (object.userData.noLod) return;
      if ((object.layers.mask & 1) === 0) return;
      const geometry = object.geometry;
      if (!geometry.boundingSphere) geometry.computeBoundingSphere();
      const radius = geometry.boundingSphere?.radius ?? 0;
      if (radius > maxRadius) return;
      this.entries.push({ mesh: object, radius, enabled: true });
    });
  }

  update(distance: number): void {
    let threshold: number;
    if (distance < 6.5) threshold = 0;
    else if (distance < 9.2) threshold = 0.018;
    else if (distance < 12.2) threshold = 0.032;
    else if (distance < 15.2) threshold = 0.05;
    else threshold = 0.08;

    if (threshold === 0) {
      if (this.level === 0) return;
      for (const entry of this.entries) {
        if (!entry.enabled) {
          entry.mesh.layers.enable(0);
          entry.enabled = true;
        }
      }
      this.level = 0;
      return;
    }

    if (this.level === threshold) return;
    for (const entry of this.entries) {
      const shouldEnable = entry.radius >= threshold;
      if (shouldEnable && !entry.enabled) {
        entry.mesh.layers.enable(0);
        entry.enabled = true;
      } else if (!shouldEnable && entry.enabled) {
        entry.mesh.layers.disable(0);
        entry.enabled = false;
      }
    }
    this.level = threshold;
  }
}

/**
 * A shadow pass triples the cost of every little costume piece. The readable
 * silhouette lives in the largest meshes; prune the rest from the shadow map.
 */
export function pruneShadowCasters(root: THREE.Object3D, keep: number): void {
  const casters: { mesh: THREE.Mesh; radius: number }[] = [];
  const scale = new THREE.Vector3();
  root.updateMatrixWorld(true);
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || !object.castShadow) return;
    const geometry = object.geometry;
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    object.getWorldScale(scale);
    const effective = (geometry.boundingSphere?.radius ?? 0) * Math.max(scale.x, scale.y, scale.z);
    casters.push({ mesh: object, radius: effective });
  });
  casters.sort((a, b) => b.radius - a.radius);
  for (let index = keep; index < casters.length; index += 1) {
    casters[index].mesh.castShadow = false;
  }
}
