/**
 * Hollow attack props (#14), all pooled:
 * - arrows: Hollow Archer bolts that fly at the hero's position at release;
 *   a hit lands only if the hero is still there when one passes;
 * - aim lines: the archer's windup telegraph, a thin ground streak that
 *   brightens toward release;
 * - glints: the anime "!" over an elite before its big attack.
 */
import * as THREE from 'three';
import type { ElementSystem } from '../../combat/elements/ElementSystem';
import type { Shot } from '../../combat/elements/clash';

const ARROWS = 24;
const LINES = 12;
const GLINTS = 12;

interface Arrow {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  damage: number;
  active: boolean;
  /** #77: the bolt as the clash rules see it: walls and skills can stop it. */
  shot: Shot | null;
  owner: number;
}

const _q = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 0, 1);
const _d = new THREE.Vector3();

function glintTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#fff4d6';
    ctx.strokeStyle = '#2a1a10';
    ctx.lineWidth = 6;
    ctx.font = 'bold 54px serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeText('!', 32, 34);
    ctx.fillText('!', 32, 34);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class HollowProjectiles {
  readonly group = new THREE.Group();
  private readonly arrows: Arrow[] = [];
  private readonly arrowGeo: THREE.BufferGeometry;
  private readonly arrowMat = new THREE.MeshBasicMaterial({ color: 0xffd9a0, toneMapped: false });
  private readonly lineGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5);
  private readonly lines: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; owner: number }> = [];
  private readonly glintTex = glintTexture();
  private readonly glints: Array<{ sprite: THREE.Sprite; owner: number; age: number }> = [];

  constructor() {
    this.group.name = 'HollowProjectiles';
    const shaft = new THREE.CylinderGeometry(0.025, 0.025, 0.9, 5).rotateX(Math.PI / 2);
    const head = new THREE.ConeGeometry(0.07, 0.2, 5).rotateX(Math.PI / 2).translate(0, 0, 0.55);
    this.arrowGeo = mergeTwo(shaft, head);
    for (let i = 0; i < ARROWS; i++) {
      const mesh = new THREE.Mesh(this.arrowGeo, this.arrowMat);
      mesh.visible = false;
      this.group.add(mesh);
      this.arrows.push({ mesh, vel: new THREE.Vector3(), life: 0, damage: 0, active: false, shot: null, owner: 0 });
    }
    for (let i = 0; i < LINES; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xff7a4a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
      const mesh = new THREE.Mesh(this.lineGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 7;
      this.group.add(mesh);
      this.lines.push({ mesh, mat, owner: -1 });
    }
    for (let i = 0; i < GLINTS; i++) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glintTex, depthTest: false, transparent: true, toneMapped: false }));
      sprite.visible = false;
      sprite.renderOrder = 20;
      this.group.add(sprite);
      this.glints.push({ sprite, owner: -1, age: 0 });
    }
  }

  fire(from: THREE.Vector3, to: THREE.Vector3, speed: number, damage: number, elements: ElementSystem | null = null, owner = 1): void {
    const arrow = this.arrows.find((a) => !a.active) ?? this.arrows[0];
    elements?.end(arrow.shot);
    arrow.shot = elements?.launchHostile('archer', owner, from) ?? null;
    _d.subVectors(to, from);
    const distance = Math.max(0.01, _d.length());
    arrow.vel.copy(_d).multiplyScalar(speed / distance);
    arrow.life = distance / speed + 0.6;
    arrow.damage = damage;
    arrow.owner = owner;
    arrow.active = true;
    arrow.mesh.position.copy(from);
    arrow.mesh.quaternion.setFromUnitVectors(_up, _d.normalize());
    arrow.mesh.visible = true;
  }

  get flying(): number {
    let n = 0;
    for (const a of this.arrows) if (a.active) n++;
    return n;
  }

  /** Move the arrows; `hit(damage)` when one passes through the hero (chest). */
  update(dt: number, hero: THREE.Vector3, heroAlive: boolean, groundAt: (x: number, z: number) => number, hit: (damage: number, at: THREE.Vector3, owner: number) => void, elements: ElementSystem | null = null): void {
    for (const a of this.arrows) {
      if (!a.active) continue;
      // #104: a veil slows it.
      const pace = a.shot?.pace ?? 1;
      a.life -= dt * pace;
      a.mesh.position.addScaledVector(a.vel, dt * pace);
      if (a.shot && elements && !elements.carry(a.shot, a.mesh.position)) {
        // Stopped by a wall, or met in the air last frame.
        this.stop(a, elements);
        continue;
      }
      if (a.shot?.turned) {
        // #104: the wind has it now.
        const speed = a.vel.length();
        _d.copy(a.shot.turned).normalize();
        a.vel.copy(_d).multiplyScalar(speed);
        a.mesh.quaternion.setFromUnitVectors(_up, _d);
        a.life = 0.7;
        a.shot.turned = null;
      }
      const p = a.mesh.position;
      const dx = p.x - hero.x;
      const dy = p.y - (hero.y + 1.1);
      const dz = p.z - hero.z;
      if (heroAlive && a.damage > 0 && dx * dx + dy * dy * 0.5 + dz * dz < 0.7 * 0.7) {
        const carried = elements && a.shot ? elements.strengthOf(a.shot) : 1;
        this.stop(a, elements);
        hit(a.damage * carried, p, a.owner);
        continue;
      }
      if (a.life <= 0 || p.y < groundAt(p.x, p.z)) this.stop(a, elements);
    }
    for (const g of this.glints) {
      if (g.owner < 0) continue;
      g.age += dt;
      const pop = g.age < 0.12 ? 0.2 + (g.age / 0.12) * 0.9 : 1.1 - Math.min(0.2, (g.age - 0.12) * 0.8);
      g.sprite.scale.setScalar(0.62 * pop);
    }
  }

  /**
   * #101: a column of wind at (x, z) takes the arrows inside `radius`: they are
   * nobody's any more, go round and up with it and fall away. Returns how many it took.
   */
  sweep(x: number, z: number, radius: number, base: number, top: number, spin: number, rise: number, dt: number, elements: ElementSystem | null): number {
    let taken = 0;
    for (const a of this.arrows) {
      if (!a.active) continue;
      const p = a.mesh.position;
      const dx = p.x - x;
      const dz = p.z - z;
      const d = Math.hypot(dx, dz);
      if (d > radius || p.y < base - 1 || p.y > top) continue;
      if (a.damage > 0) {
        taken++;
        a.damage = 0;
        a.life = 1.6;
        elements?.end(a.shot);
        a.shot = null;
      }
      const k = 1 - Math.exp(-7 * dt);
      const inv = 1 / Math.max(0.3, d);
      a.vel.x += (-dz * inv * spin - dx * 1.2 - a.vel.x) * k;
      a.vel.z += (dx * inv * spin - dz * 1.2 - a.vel.z) * k;
      a.vel.y += (rise - a.vel.y) * k;
      a.mesh.quaternion.setFromUnitVectors(_up, _d.copy(a.vel).normalize());
    }
    return taken;
  }

  private stop(a: Arrow, elements: ElementSystem | null): void {
    a.active = false;
    a.mesh.visible = false;
    elements?.end(a.shot);
    a.shot = null;
  }

  /** The archer's aim streak from `from` to `to`, brightening with `k` (0..1). */
  aim(owner: number, from: THREE.Vector3, to: THREE.Vector3, k: number): void {
    let line = this.lines.find((l) => l.owner === owner);
    if (!line) {
      line = this.lines.find((l) => l.owner < 0);
      if (!line) return;
      line.owner = owner;
    }
    _d.subVectors(to, from);
    const length = Math.hypot(_d.x, _d.z);
    line.mesh.position.set(from.x, Math.min(from.y, to.y) + 0.06, from.z);
    line.mesh.rotation.set(0, Math.atan2(_d.x, _d.z), 0);
    line.mesh.scale.set(0.08 + k * 0.1, 1, length);
    line.mat.opacity = 0.15 + k * 0.6;
    line.mat.color.setHex(k > 0.85 ? 0xffe2a0 : 0xff7a4a);
    line.mesh.visible = true;
  }

  clearAim(owner: number): void {
    for (const l of this.lines) {
      if (l.owner !== owner) continue;
      l.owner = -1;
      l.mesh.visible = false;
    }
  }

  /** Show (or move) the "!" over an elite's head. */
  glint(owner: number, at: THREE.Vector3): void {
    let g = this.glints.find((x) => x.owner === owner);
    if (!g) {
      g = this.glints.find((x) => x.owner < 0);
      if (!g) return;
      g.owner = owner;
      g.age = 0;
    }
    g.sprite.position.copy(at);
    g.sprite.visible = true;
  }

  clearGlint(owner: number): void {
    for (const g of this.glints) {
      if (g.owner !== owner) continue;
      g.owner = -1;
      g.sprite.visible = false;
    }
  }

  get glinting(): number {
    let n = 0;
    for (const g of this.glints) if (g.owner >= 0) n++;
    return n;
  }

  clear(): void {
    for (const a of this.arrows) {
      a.active = false;
      a.mesh.visible = false;
      if (a.shot) a.shot.dead = true;
      a.shot = null;
    }
    for (const l of this.lines) {
      l.owner = -1;
      l.mesh.visible = false;
    }
    for (const g of this.glints) {
      g.owner = -1;
      g.sprite.visible = false;
    }
  }

  dispose(): void {
    this.arrowGeo.dispose();
    this.arrowMat.dispose();
    this.lineGeo.dispose();
    for (const l of this.lines) l.mat.dispose();
    for (const g of this.glints) g.sprite.material.dispose();
    this.glintTex.dispose();
    this.group.removeFromParent();
  }
}

function mergeTwo(a: THREE.BufferGeometry, b: THREE.BufferGeometry): THREE.BufferGeometry {
  const pa = a.toNonIndexed().getAttribute('position') as THREE.BufferAttribute;
  const pb = b.toNonIndexed().getAttribute('position') as THREE.BufferAttribute;
  const out = new Float32Array(pa.array.length + pb.array.length);
  out.set(pa.array as Float32Array, 0);
  out.set(pb.array as Float32Array, pa.array.length);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(out, 3));
  a.dispose();
  b.dispose();
  void _q;
  return g;
}
