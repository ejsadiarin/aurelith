/**
 * The no-assets hero (#10): a few toon primitives in the hero's colours with
 * a walk bob, shown until the skinned rig loads and whenever
 * `public/assets/` is missing, so the game always boots playable.
 */
import * as THREE from 'three';
import type { ClassId, HeroId } from '../../../game/types';
import { damp, toon } from '../../characters/ProceduralKit';
import type { HeroMaterials } from '../heroMaterials';
import type { WeaponFamily } from '../../../game/builds';
import { buildFallbackArms, showArms, type Arms } from './Arms';

const COAT: Record<ClassId, number> = { mage: 0x4a2147, warrior: 0xa3242c, ranger: 0x2f5a45 };
const HAIR: Record<HeroId, number> = { seraphine: 0xf0d79c, elian: 0xb5653a };

export class FallbackHero {
  readonly root = new THREE.Group();
  /** Where the orb sits: on the held weapon (#88). */
  focus: THREE.Object3D;
  readonly palm = new THREE.Object3D();
  private readonly body = new THREE.Group();
  private readonly arms: Arms;
  private readonly coat: THREE.MeshToonMaterial;
  private readonly hair: THREE.MeshToonMaterial;
  private readonly skin: THREE.MeshToonMaterial;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private phase = 0;
  private bob = 0;

  constructor(m: HeroMaterials) {
    this.root.name = 'hero-fallback';
    this.coat = toon(m.gradient, COAT.mage);
    this.hair = toon(m.gradient, HAIR.seraphine);
    this.skin = toon(m.skinGradient, 0xf3d6c0);
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number): THREE.Mesh => {
      this.geometries.push(geometry);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.body.add(mesh);
      return mesh;
    };
    add(new THREE.ConeGeometry(0.34, 0.95, 12, 1, true), this.coat, 0, 0.5, 0);
    add(new THREE.CapsuleGeometry(0.16, 0.36, 4, 10), this.coat, 0, 1.18, 0);
    add(new THREE.SphereGeometry(0.12, 14, 10), this.skin, 0, 1.6, 0.01);
    add(new THREE.SphereGeometry(0.13, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.6), this.hair, 0, 1.63, -0.01);
    add(new THREE.PlaneGeometry(0.42, 0.85), m.wine, 0, 1.0, -0.17).rotation.x = 0.12;
    this.palm.position.set(0.3, 0.95, 0.08);
    this.body.add(this.palm);
    this.arms = buildFallbackArms(m, this.body);
    this.focus = this.arms.families.staff.focus;
    this.root.add(this.body);
  }

  setLook(hero: HeroId, classId: ClassId, family: WeaponFamily, shield: boolean): void {
    showArms(this.arms, family, shield);
    this.focus = this.arms.families[family].focus;
    this.coat.color.setHex(COAT[classId]);
    this.hair.color.setHex(HAIR[hero]);
  }

  update(dt: number, speed: number): void {
    this.phase += dt * (2 + speed * 1.6);
    this.bob = damp(this.bob, Math.min(1, speed / 3), 8, dt);
    this.body.position.y = Math.abs(Math.sin(this.phase)) * 0.05 * this.bob;
    this.body.rotation.x = 0.08 * this.bob;
  }

  dispose(): void {
    for (const geometry of this.geometries) geometry.dispose();
    for (const object of [...Object.values(this.arms.families).flatMap((arm) => arm.objects), this.arms.shield]) {
      object.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    }
    this.coat.dispose();
    this.hair.dispose();
    this.skin.dispose();
    this.root.removeFromParent();
  }
}
