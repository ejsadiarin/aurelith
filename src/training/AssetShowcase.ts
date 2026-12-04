import * as THREE from 'three';

const SHOWCASE_CLIPS = [
  'Idle',
  'Spellcast_Shoot',
  'Spellcasting',
  '1H_Melee_Attack_Slice_Diagonal',
  'Dodge_Forward',
  'Cheer',
  'Jump_Full_Short',
];

/**
 * A loaded CC0 model on a plinth in the Training Grounds (#4): proves the
 * GLTF → meshopt → WebP path end to end, and cycles a few of its clips with
 * cross-fades so #10 can judge the rig in-game.
 */
export class AssetShowcase {
  readonly group = new THREE.Group();
  private readonly mixer: THREE.AnimationMixer;
  private readonly clips: THREE.AnimationClip[];
  private action: THREE.AnimationAction | null = null;
  private index = 0;
  private timer = 0;

  constructor(
    instance: { root: THREE.Object3D; animations: THREE.AnimationClip[] },
    position: THREE.Vector3,
    facing: number,
    height = 1.75,
  ) {
    this.group.name = 'asset-showcase';
    const root = instance.root;
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    const scale = size.y > 0.01 ? height / size.y : 1;
    root.scale.setScalar(scale);
    root.position.y = -box.min.y * scale;
    root.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
      }
    });
    this.group.add(root);
    this.group.position.copy(position);
    this.group.rotation.y = facing;
    this.mixer = new THREE.AnimationMixer(root);
    const byName = new Map(instance.animations.map((clip) => [clip.name, clip]));
    this.clips = SHOWCASE_CLIPS.map((name) => byName.get(name)).filter((clip): clip is THREE.AnimationClip => Boolean(clip));
    if (this.clips.length === 0 && instance.animations.length > 0) this.clips = [instance.animations[0]];
    this.play(0);
  }

  get clipName(): string {
    return this.clips[this.index]?.name ?? '';
  }

  private play(index: number): void {
    const clip = this.clips[index];
    if (!clip) return;
    const next = this.mixer.clipAction(clip);
    next.reset().setEffectiveWeight(1).fadeIn(0.3).play();
    this.action?.fadeOut(0.3);
    this.action = next;
    this.index = index;
    this.timer = 0;
  }

  update(dt: number): void {
    this.mixer.update(dt);
    this.timer += dt;
    const clip = this.clips[this.index];
    const hold = clip ? Math.max(2.4, clip.duration * (clip.name === 'Idle' ? 3 : 1.6)) : 3;
    if (this.clips.length > 1 && this.timer > hold) this.play((this.index + 1) % this.clips.length);
  }

  dispose(): void {
    this.mixer.stopAllAction();
    this.group.removeFromParent();
  }
}
