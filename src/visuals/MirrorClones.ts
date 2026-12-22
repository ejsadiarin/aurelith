import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

/**
 * Mirror Legion clones (#26): translucent copies of the hero that hold the
 * hero's *live* pose (re-copied every frame, unlike the frozen dash
 * afterimages), each placed at its own spot. Built once on first use; a
 * structural mismatch (no hero rig yet) quietly disables the effect.
 */
interface Clone {
  root: THREE.Object3D;
  nodes: THREE.Object3D[];
  material: THREE.MeshBasicMaterial;
  visible: boolean;
}

export class MirrorClones {
  private readonly clones: Clone[] = [];
  private sourceNodes: THREE.Object3D[] = [];
  private built = false;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly source: THREE.Object3D,
    private readonly size = 3,
  ) {}

  /** True once the clones exist (false without a hero rig to copy). */
  get ready(): boolean {
    if (!this.built) this.build();
    return this.clones.length === this.size;
  }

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
        for (const c of this.clones) c.root.removeFromParent();
        this.clones.length = 0;
        root.removeFromParent();
        return;
      }
      const material = new THREE.MeshBasicMaterial({
        color: 0xcfe8ff,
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
            node.userData.cloneHidden = true;
            node.visible = false;
          }
        } else if ((node as THREE.Light).isLight || (node as THREE.Points).isPoints || (node as THREE.Sprite).isSprite || (node as THREE.Line).isLine) {
          node.userData.cloneHidden = true;
          node.visible = false;
        }
      }
      root.visible = false;
      this.scene.add(root);
      this.clones.push({ root, nodes, material, visible: false });
    }
  }

  /** Copy the hero's current pose into every visible clone (call once per frame). */
  sync(): void {
    for (const clone of this.clones) {
      if (!clone.visible) continue;
      // Index 0 is the root: its transform is the clone's own.
      for (let i = 1; i < this.sourceNodes.length; i++) {
        const from = this.sourceNodes[i];
        const to = clone.nodes[i];
        to.position.copy(from.position);
        to.quaternion.copy(from.quaternion);
        to.scale.copy(from.scale);
        if (!to.userData.cloneHidden) to.visible = from.visible;
      }
    }
  }

  /** Place clone `i` (feet at x, y, z, facing yaw) at an opacity; 0 hides it. */
  place(i: number, x: number, y: number, z: number, yaw: number, opacity: number, color?: number): void {
    const clone = this.clones[i];
    if (!clone) return;
    clone.visible = opacity > 0.002;
    clone.root.visible = clone.visible;
    if (!clone.visible) return;
    clone.root.position.set(x, y, z);
    clone.root.rotation.set(0, yaw, 0);
    clone.root.scale.copy(this.source.scale);
    clone.material.opacity = opacity;
    if (color !== undefined) clone.material.color.set(color);
  }

  /** World-space chest point of clone `i` (for echo ribbons). */
  chest(i: number, out: THREE.Vector3): THREE.Vector3 {
    const clone = this.clones[i];
    if (!clone) return out.set(0, 0, 0);
    return out.copy(clone.root.position).setY(clone.root.position.y + 1.25);
  }

  hideAll(): void {
    for (const clone of this.clones) {
      clone.visible = false;
      clone.root.visible = false;
    }
  }

  dispose(): void {
    for (const clone of this.clones) {
      clone.root.removeFromParent();
      clone.material.dispose();
    }
    this.clones.length = 0;
  }
}
