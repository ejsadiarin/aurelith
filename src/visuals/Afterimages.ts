import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

interface Ghost {
  root: THREE.Object3D;
  nodes: THREE.Object3D[];
  material: THREE.MeshBasicMaterial;
  age: number;
  active: boolean;
}

/**
 * Dash afterimages (#11): pooled copies of the hero that freeze the pose of
 * one frame and fade out. The pool is cloned once (SkeletonUtils keeps the
 * skinned hair bound to its own bones) and re-posed by copying local
 * transforms, so a dash allocates nothing.
 */
export class Afterimages {
  private readonly ghosts: Ghost[] = [];
  private sourceNodes: THREE.Object3D[] = [];
  private built = false;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly source: THREE.Object3D,
    private readonly size = 4,
    private readonly life = 0.25,
  ) {}

  private build(): void {
    this.built = true;
    this.sourceNodes = [];
    this.source.traverse((node) => this.sourceNodes.push(node));
    for (let i = 0; i < this.size; i++) {
      let root: THREE.Object3D;
      try {
        root = cloneSkinned(this.source);
      } catch {
        root = this.source.clone(true);
      }
      const nodes: THREE.Object3D[] = [];
      root.traverse((node) => nodes.push(node));
      if (nodes.length !== this.sourceNodes.length) {
        // A structural mismatch would mis-pose the ghost; skip the effect.
        this.ghosts.length = 0;
        return;
      }
      const material = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      });
      for (const node of nodes) {
        const mesh = node as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.material = material;
          mesh.castShadow = false;
          mesh.receiveShadow = false;
          mesh.renderOrder = 3;
          // Alpha-cut cards (a VRM's eyes and brows) would show as flat slabs (#75).
          if (mesh.userData.noGhost) {
            node.userData.ghostHidden = true;
            node.visible = false;
          }
        } else if (
          (node as THREE.Light).isLight ||
          (node as THREE.Points).isPoints ||
          (node as THREE.Sprite).isSprite ||
          (node as THREE.Line).isLine
        ) {
          node.userData.ghostHidden = true;
          node.visible = false;
        }
      }
      root.visible = false;
      root.matrixAutoUpdate = true;
      this.scene.add(root);
      this.ghosts.push({ root, nodes, material, age: 0, active: false });
    }
  }

  /** Freeze the hero's current pose into a fading ghost. */
  spawn(color: number, opacity = 0.2): void {
    if (!this.built) this.build();
    if (this.ghosts.length === 0) return;
    let ghost = this.ghosts.find((entry) => !entry.active);
    if (!ghost) {
      ghost = this.ghosts.reduce((oldest, entry) => (entry.age > oldest.age ? entry : oldest));
    }
    for (let i = 0; i < this.sourceNodes.length; i++) {
      const from = this.sourceNodes[i];
      const to = ghost.nodes[i];
      to.position.copy(from.position);
      to.quaternion.copy(from.quaternion);
      to.scale.copy(from.scale);
      if (!to.userData.ghostHidden) to.visible = from.visible;
    }
    ghost.root.visible = true;
    // Additive and below the bloom threshold: a tinted echo, not a white-out.
    ghost.material.color.set(color).multiplyScalar(0.6);
    ghost.material.opacity = opacity;
    ghost.material.userData.startOpacity = opacity;
    ghost.age = 0;
    ghost.active = true;
  }

  update(dt: number): void {
    for (const ghost of this.ghosts) {
      if (!ghost.active) continue;
      ghost.age += dt;
      const k = Math.min(1, ghost.age / this.life);
      const start = (ghost.material.userData.startOpacity as number | undefined) ?? 0.2;
      ghost.material.opacity = start * (1 - k) * (1 - k);
      if (k >= 1) {
        ghost.active = false;
        ghost.root.visible = false;
      }
    }
  }

  dispose(): void {
    for (const ghost of this.ghosts) {
      this.scene.remove(ghost.root);
      ghost.material.dispose();
    }
    this.ghosts.length = 0;
  }
}
