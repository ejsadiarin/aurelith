/**
 * The Dawnsworn staff's living crystal and the casting palm rune (#10, moved
 * from the old procedural Mage): `orb` is `Mage.staffOrb`, the spell origin
 * every caller reads with getWorldPosition().
 */
import * as THREE from 'three';
import type { WeaponFamily } from '../../../game/builds';
import { TAU } from '../../characters/ProceduralKit';
import type { HeroMaterials } from '../heroMaterials';

interface Shard {
  pivot: THREE.Object3D;
  mesh: THREE.Mesh;
  phase: number;
}

export class StaffFx {
  readonly orb: THREE.Mesh;
  /** Glow, halos and orbiting shards; shown on the Dawnsworn staff only. */
  readonly effects = new THREE.Group();
  readonly palmGlow = new THREE.Group();
  private readonly glow: THREE.Mesh;
  private readonly halo: THREE.Mesh;
  private readonly shards: Shard[] = [];
  private readonly orbBaseScale = new THREE.Vector3(0.82, 1.9, 0.82);
  private shardPhase = 0;
  /** #95: the rune bands go dim at rest; their light is the shared crystal's. */
  private bands = false;
  private readonly lit: THREE.Color;
  private readonly softGlow: number;
  private wasDim = false;

  constructor(private readonly m: HeroMaterials) {
    this.lit = m.aether.color.clone();
    this.softGlow = m.aetherGlowSoft.opacity;
    this.effects.name = 'staff-effects';
    const inner = new THREE.Mesh(new THREE.OctahedronGeometry(0.022, 0), m.aetherGlowSoft);
    inner.scale.set(0.7, 1.8, 0.7);
    this.effects.add(inner);
    this.glow = new THREE.Mesh(new THREE.SphereGeometry(0.105, 14, 10), m.aetherGlow);
    this.glow.scale.set(0.95, 1.3, 0.95);
    this.effects.add(this.glow);
    this.halo = new THREE.Mesh(new THREE.TorusGeometry(0.092, 0.0026, 4, 24), m.goldBright);
    this.halo.rotation.set(Math.PI / 2, 0, 0.25);
    this.effects.add(this.halo);
    const halo2 = new THREE.Mesh(new THREE.TorusGeometry(0.074, 0.002, 3, 20), m.aetherGlowSoft);
    halo2.rotation.set(0.4, Math.PI / 2, 0);
    this.effects.add(halo2);
    for (let i = 0; i < 6; i++) {
      const pivot = new THREE.Object3D();
      pivot.rotation.y = (i / 6) * TAU;
      this.effects.add(pivot);
      const shard = new THREE.Mesh(
        i % 2 === 0 ? new THREE.OctahedronGeometry(0.0125, 0) : new THREE.TetrahedronGeometry(0.012, 0),
        i % 3 === 0 ? m.goldBright : m.aether,
      );
      shard.position.set(0.12 + (i % 2) * 0.012, (i - 2.5) * 0.014, 0);
      shard.scale.set(0.7, 1.4, 0.7);
      pivot.add(shard);
      this.shards.push({ pivot, mesh: shard, phase: (i / 6) * TAU });
    }
    for (const object of [this.effects]) {
      object.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) mesh.castShadow = false;
      });
    }
    this.orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.052, 0), m.aether);
    this.orb.scale.copy(this.orbBaseScale);
    this.orb.castShadow = false;
    this.orb.name = 'staffOrb';

    const core = new THREE.Mesh(new THREE.SphereGeometry(0.0115, 9, 6), m.palmRune);
    this.palmGlow.add(core);
    const rune = new THREE.Mesh(new THREE.TorusGeometry(0.019, 0.0021, 3, 16), m.palmRune);
    rune.position.z = 0.006;
    this.palmGlow.add(rune);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + Math.PI / 4;
      const dot = new THREE.Mesh(new THREE.OctahedronGeometry(0.0028, 0), m.palmRune);
      dot.position.set(Math.cos(a) * 0.023, Math.sin(a) * 0.023, 0.005);
      this.palmGlow.add(dot);
    }
    this.palmGlow.visible = false;
  }

  /**
   * Re-home the orb on the held weapon's focus: the staff's living crystal, a
   * small one on the wand, a hidden spell origin in a bare palm (#88).
   * A modelled weapon (`dressed`, #152) brings its own crystal and light.
   */
  mount(focus: THREE.Object3D, family: WeaponFamily, dressed = false): void {
    focus.add(this.orb);
    this.bands = family === 'runehands';
    this.orb.position.set(0, 0, 0);
    if (family === 'staff') this.orbBaseScale.set(0.82, 1.9, 0.82);
    else if (family === 'wand') this.orbBaseScale.set(0.55, 1.15, 0.55);
    else if (family === 'bow') this.orbBaseScale.set(0.28, 0.42, 0.28);
    else this.orbBaseScale.set(0.34, 0.5, 0.34);
    this.orb.scale.copy(this.orbBaseScale);
    // #109: a bow is wood and string; its shots leave the arrow's point.
    this.orb.visible = !dressed && family !== 'runehands' && family !== 'bow';
    const crowned = !dressed && (family === 'staff' || family === 'wand');
    if (crowned) {
      focus.add(this.effects);
      this.effects.scale.setScalar(family === 'staff' ? 1 : 0.42);
    }
    this.effects.visible = crowned;
  }

  update(dt: number, elapsed: number, spell: number, palm: number, fade: number, drawn = 1): void {
    const m = this.m;
    const dim = this.bands ? 0.12 + 0.88 * drawn : 1;
    m.aether.color.copy(this.lit).multiplyScalar(dim);
    this.shardPhase += dt * (0.9 + spell * 3);
    const pulse = 0.62 + 0.38 * Math.sin(elapsed * 1.6) + 0.08 * Math.sin(elapsed * 4.1);
    m.aether.emissiveIntensity = 0.82 + 0.36 * pulse + 2.8 * spell;
    m.aether.emissiveIntensity *= dim;
    m.aetherGlow.opacity = (0.07 + 0.055 * pulse + 0.14 * spell) * fade;
    // Set from the built value: `applyFade` owns the material, this only scales it.
    if (this.bands) m.aetherGlowSoft.opacity = this.softGlow * dim * fade;
    else if (this.wasDim) m.aetherGlowSoft.opacity = this.softGlow * fade;
    this.wasDim = this.bands;
    this.glow.scale.setScalar(0.86 + 0.08 * pulse + 0.5 * spell);
    this.halo.rotation.z = 0.25 + this.shardPhase * 0.4;
    this.halo.rotation.x = Math.PI / 2 + 0.2 * Math.sin(elapsed * 0.7);
    this.halo.scale.setScalar(1 + 0.06 * spell + 0.02 * Math.sin(elapsed * 2.2));
    this.orb.rotation.y = elapsed * 0.55;
    this.orb.rotation.x = 0.18 * Math.sin(elapsed * 0.9);
    const orbPulse = 1 + 0.025 * Math.sin(elapsed * 1.7) + 0.12 * spell;
    this.orb.scale.set(this.orbBaseScale.x * orbPulse, this.orbBaseScale.y * orbPulse, this.orbBaseScale.z * orbPulse);
    for (let i = 0; i < this.shards.length; i++) {
      const s = this.shards[i];
      s.pivot.rotation.y = s.phase + this.shardPhase * (1.0 + (i % 3) * 0.18);
      s.pivot.position.y = Math.sin(elapsed * 1.7 + s.phase) * 0.008;
      s.mesh.rotation.x = elapsed * 0.8 + s.phase;
      s.mesh.rotation.z = elapsed * 0.45 + s.phase;
    }
    this.palmGlow.visible = palm > 0.01;
    m.palmRune.opacity = (0.12 + 0.55 * palm) * fade;
    this.palmGlow.scale.setScalar(0.82 + 0.32 * palm);
  }

  dispose(): void {
    for (const root of [this.effects, this.palmGlow, this.orb]) {
      root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) mesh.geometry.dispose();
      });
    }
  }
}
