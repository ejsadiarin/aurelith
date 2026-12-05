/**
 * Procedural Hollows (#14):
 * - `flyer`: the Ashwing, a tattered ink-winged bat-thing with an ember heart.
 *   It is always procedural.
 * - `husk` / `vanguard` / `archer` stand-ins, for when the KayKit assets are
 *   absent (the game must boot without `public/assets/`).
 *
 * Same v2 contract as `SkinnedHollow`: state-driven poses, `react`, a
 * directional fall, then a fade.
 */
import * as THREE from 'three';
import { TAU, createToonGradient, damp, hash01, toon } from '../characters/ProceduralKit';
import type { EnemyMotion } from '../EnemyModels';
import { HOLLOW_EMBER, HOLLOW_TINT } from './HollowKit';

export type ProceduralVariant = 'husk' | 'vanguard' | 'archer' | 'flyer';

/** The Ashwing reads at combat distance: a 3.7 m wingspan. */
const FLYER_SCALE = 1.5;
const _dir = new THREE.Vector3();
const _fwd = new THREE.Vector3();

export class ProceduralHollow {
  readonly root = new THREE.Group();
  readonly height: number;
  readonly variant: ProceduralVariant;

  private readonly body = new THREE.Group();
  private readonly gradient: THREE.DataTexture;
  private readonly ink: THREE.MeshToonMaterial;
  private readonly dark: THREE.MeshToonMaterial;
  private readonly ember: THREE.MeshBasicMaterial;
  private readonly wing: THREE.MeshToonMaterial;
  private readonly materials: THREE.Material[];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly limbs: Record<string, THREE.Group> = {};
  private readonly feet: THREE.Object3D[] = [];
  private readonly phase0: number;
  private phase = 0;
  private windup = 0;
  private strike = 0;
  private flinch = 0;
  private flinchSign = 1;
  private air = 0;
  private flashLevel = 0;
  private dying = false;
  private deathTime = 0;
  private fallSign = 1;
  private disposed = false;
  private hipY = 0.92;
  private state = 'idle';
  private stateTime = 0;

  constructor(scene: THREE.Scene, variant: ProceduralVariant, seed: number) {
    this.variant = variant;
    this.phase0 = hash01(seed * 4.1) * TAU;
    this.gradient = createToonGradient([70, 150, 236]);
    const tint = variant === 'flyer' ? 0x4a3f55 : HOLLOW_TINT[variant];
    this.ink = toon(this.gradient, tint);
    this.dark = toon(this.gradient, 0x2c2633);
    this.ember = new THREE.MeshBasicMaterial({ color: HOLLOW_EMBER, toneMapped: false, transparent: true });
    // Dusk-violet membranes with a faint ember sheen, so the silhouette reads against the sky.
    this.wing = toon(this.gradient, 0x6a5280);
    this.wing.side = THREE.DoubleSide;
    this.wing.emissive.setHex(0x3a1608);
    this.materials = [this.ink, this.dark, this.ember, this.wing];
    this.root.name = `enemy-${variant}`;
    this.root.add(this.body);
    const size = 0.95 + hash01(seed * 3.17) * 0.1;
    if (variant === 'flyer') {
      this.buildFlyer();
      this.height = 1.2 * FLYER_SCALE;
    } else {
      const h = variant === 'vanguard' ? 2.12 : 1.78;
      this.buildHumanoid(h, variant);
      this.height = h * size;
    }
    this.body.scale.setScalar(variant === 'flyer' ? size * FLYER_SCALE : size);
    this.body.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh && mesh.material !== this.ember) mesh.castShadow = true;
    });
    scene.add(this.root);
  }

  private mesh(geometry: THREE.BufferGeometry, material: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0): THREE.Mesh {
    this.geometries.push(geometry);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }

  private pivot(name: string, parent: THREE.Object3D, x: number, y: number, z: number): THREE.Group {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    this.limbs[name] = g;
    return g;
  }

  private buildHumanoid(h: number, variant: ProceduralVariant): void {
    const s = h / 1.78;
    this.hipY = 0.92 * s;
    const hips = this.pivot('hips', this.body, 0, this.hipY, 0);
    const chest = this.pivot('chest', hips, 0, 0.12 * s, 0);
    this.mesh(new THREE.BoxGeometry(0.42 * s, 0.5 * s, 0.24 * s), this.ink, chest, 0, 0.25 * s, 0);
    this.mesh(new THREE.BoxGeometry(0.5 * s, 0.12 * s, 0.3 * s), this.dark, chest, 0, 0.46 * s, 0);
    const head = this.pivot('head', chest, 0, 0.56 * s, 0);
    this.mesh(new THREE.IcosahedronGeometry(0.17 * s, 0), this.ink, head, 0, 0.14 * s, 0);
    this.mesh(new THREE.BoxGeometry(0.06 * s, 0.03 * s, 0.02 * s), this.ember, head, -0.06 * s, 0.15 * s, 0.15 * s);
    this.mesh(new THREE.BoxGeometry(0.06 * s, 0.03 * s, 0.02 * s), this.ember, head, 0.06 * s, 0.15 * s, 0.15 * s);
    for (const side of [-1, 1]) {
      const key = side < 0 ? 'l' : 'r';
      const arm = this.pivot(`arm.${key}`, chest, side * 0.27 * s, 0.44 * s, 0);
      this.mesh(new THREE.BoxGeometry(0.09 * s, 0.62 * s, 0.09 * s), this.ink, arm, 0, -0.31 * s, 0);
      if (key === 'r' && variant !== 'archer') this.mesh(new THREE.BoxGeometry(0.05 * s, 0.05 * s, 0.85 * s), this.dark, arm, 0, -0.62 * s, 0.36 * s);
      if (key === 'l' && variant === 'archer') this.mesh(new THREE.BoxGeometry(0.5 * s, 0.06 * s, 0.08 * s), this.dark, arm, 0, -0.62 * s, 0.1 * s);
      if (key === 'l' && variant === 'vanguard') this.mesh(new THREE.BoxGeometry(0.06 * s, 0.55 * s, 0.42 * s), this.dark, arm, side * 0.08 * s, -0.42 * s, 0.05 * s);
      const leg = this.pivot(`leg.${key}`, hips, side * 0.12 * s, 0, 0);
      this.mesh(new THREE.BoxGeometry(0.11 * s, 0.9 * s, 0.11 * s), this.ink, leg, 0, -0.45 * s, 0);
      const foot = new THREE.Object3D();
      foot.position.set(0, -0.9 * s, 0.04 * s);
      leg.add(foot);
      this.feet.push(foot);
    }
  }

  private buildFlyer(): void {
    const core = this.pivot('core', this.body, 0, 0, 0);
    this.mesh(new THREE.IcosahedronGeometry(0.34, 0), this.ink, core, 0, 0, 0).scale.set(1, 0.8, 1.35);
    this.mesh(new THREE.IcosahedronGeometry(0.13, 0), this.ember, core, 0, 0.02, 0.18);
    const head = this.pivot('head', core, 0, 0.12, 0.42);
    this.mesh(new THREE.ConeGeometry(0.16, 0.36, 5), this.dark, head, 0, 0, 0.12).rotation.x = Math.PI / 2;
    for (const side of [-1, 1]) {
      const key = side < 0 ? 'l' : 'r';
      const wing = this.pivot(`wing.${key}`, core, side * 0.26, 0.08, 0);
      const shape = new THREE.Shape();
      shape.moveTo(0, 0);
      shape.lineTo(side * 1.25, 0.25);
      shape.lineTo(side * 1.05, -0.18);
      shape.lineTo(side * 0.72, -0.05);
      shape.lineTo(side * 0.5, -0.32);
      shape.lineTo(side * 0.25, -0.12);
      shape.lineTo(0, -0.28);
      const geometry = new THREE.ShapeGeometry(shape);
      geometry.rotateX(-Math.PI / 2);
      this.mesh(geometry, this.wing, wing, 0, 0, 0);
    }
    const tail = this.pivot('tail', core, 0, 0, -0.42);
    this.mesh(new THREE.ConeGeometry(0.09, 0.7, 4), this.ink, tail, 0, 0, -0.32).rotation.x = -Math.PI / 2;
  }

  update(dt: number, elapsed: number, motion: EnemyMotion): void {
    if (this.disposed) return;
    if (this.flashLevel > 0) {
      this.flashLevel = Math.max(0, this.flashLevel - dt * 6);
      this.ink.emissive.setRGB(this.flashLevel * 0.6, this.flashLevel * 0.5, this.flashLevel * 0.4);
    }
    if (this.dying) {
      this.deathTime += dt;
      const k = Math.min(1, this.deathTime / 1.3);
      this.body.rotation.x = damp(this.body.rotation.x, this.fallSign * (this.variant === 'flyer' ? 0.6 : 1.45), 7, dt);
      if (this.variant === 'flyer') this.body.position.y = damp(this.body.position.y, -0.5, 4, dt);
      const fade = 1 - Math.max(0, (k - 0.35) / 0.65);
      for (const m of this.materials) {
        m.transparent = true;
        m.opacity = fade;
      }
      return;
    }
    const state = motion.state ?? (motion.moving ? 'move' : 'idle');
    if (state !== this.state) this.stateTime = 0;
    this.state = state;
    this.stateTime += dt;
    this.windup = damp(this.windup, state === 'windup' ? 1 : 0, 9, dt);
    this.strike = damp(this.strike, state === 'attack' ? 1 : 0, state === 'attack' ? 22 : 6, dt);
    this.flinch = damp(this.flinch, 0, 7, dt);
    this.air = damp(this.air, state === 'airborne' || state === 'knockdown' ? 1 : 0, 8, dt);
    const t = elapsed + this.phase0;
    if (this.variant === 'flyer') this.updateFlyer(dt, t, motion);
    else this.updateHumanoid(dt, t, motion);
  }

  private updateHumanoid(dt: number, t: number, motion: EnemyMotion): void {
    const L = this.limbs;
    const speed = motion.moving ? motion.speed : 0;
    // Stride matched to speed: one stride (two steps) covers 1.5 m.
    this.phase = (this.phase + (dt * speed * TAU) / 1.5) % TAU;
    const swing = Math.min(1, speed / 2) * 0.55;
    const breath = Math.sin(t * 1.6) * 0.03;
    L['leg.l'].rotation.x = Math.sin(this.phase) * swing;
    L['leg.r'].rotation.x = -Math.sin(this.phase) * swing;
    L['arm.l'].rotation.x = -Math.sin(this.phase) * swing * 0.8 + breath;
    L['arm.r'].rotation.x = Math.sin(this.phase) * swing * 0.8 - this.windup * 2.4 + this.strike * 1.2;
    if (this.variant === 'archer') {
      L['arm.l'].rotation.x = -this.windup * 1.5 - this.strike * 1.5 + breath;
      L['arm.r'].rotation.x = -this.windup * 1.4 - this.strike * 1.2;
    }
    L.chest.rotation.x = 0.08 + this.windup * -0.25 + this.strike * 0.35 - this.flinch * this.flinchSign * 0.4 + breath;
    L.head.rotation.y = Math.sin(t * 0.4) * 0.2;
    L.hips.position.y = this.hipY + Math.abs(Math.sin(this.phase)) * 0.04 * swing;
    this.body.rotation.x = -this.air * 0.9;
  }

  private updateFlyer(_dt: number, t: number, motion: EnemyMotion): void {
    const L = this.limbs;
    const beat = this.state === 'attack' ? 0.15 : 1;
    const flap = Math.sin(t * (9 + (motion.moving ? 3 : 0)) * beat);
    L['wing.l'].rotation.z = -0.25 + flap * 0.75 - this.windup * 0.6;
    L['wing.r'].rotation.z = 0.25 - flap * 0.75 + this.windup * 0.6;
    L.core.position.y = Math.sin(t * 9) * 0.06;
    L.core.rotation.x = -this.windup * 0.7 + this.strike * 0.9 - this.flinch * this.flinchSign * 0.5;
    L.tail.rotation.x = Math.sin(t * 4) * 0.25;
    L.head.rotation.x = -this.windup * 0.3;
  }

  react(dir: THREE.Vector3): void {
    _fwd.set(0, 0, 1).applyQuaternion(this.root.quaternion);
    this.flinchSign = _dir.copy(dir).setY(0).normalize().dot(_fwd) < 0 ? 1 : -1;
    this.flinch = 1;
  }

  flash(): void {
    this.flashLevel = 1;
  }

  playDeath(dir?: THREE.Vector3): void {
    if (this.dying) return;
    this.dying = true;
    _fwd.set(0, 0, 1).applyQuaternion(this.root.quaternion);
    this.fallSign = !dir || _dir.copy(dir).setY(0).normalize().dot(_fwd) < 0 ? -1 : 1;
  }

  get gone(): boolean {
    return this.dying && this.deathTime >= 1.3;
  }

  footPositions(out: THREE.Vector3[]): void {
    for (let i = 0; i < this.feet.length && i < out.length; i++) this.feet[i].getWorldPosition(out[i]);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    this.gradient.dispose();
    this.root.removeFromParent();
    this.root.clear();
  }
}
