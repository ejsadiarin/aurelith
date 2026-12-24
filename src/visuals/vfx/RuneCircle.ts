import * as THREE from 'three';
import { damp } from '../characters/ProceduralKit';

/**
 * Zoltraak's magic circle. A tap draws it in front of the staff and it stays
 * until its beam is gone; held, it is written line by line as the charge fills,
 * a wider circle turning round it and, past the mark of the long shot, a small
 * one ahead. One quad per circle, built once: nothing is allocated per cast.
 */
const LAYERS = [
  { size: 1, ahead: 0, spin: 0.7, from: 0, light: 0.85 },
  { size: 1.55, ahead: -0.16, spin: -0.4, from: 0.22, light: 0.7 },
  { size: 0.6, ahead: 0.7, spin: 1.5, from: 0.55, light: 0.3 },
] as const;

/** Seconds a circle stays after its shot: the beam's own time and a breath. */
export const CIRCLE_STAYS = { tap: 0.85, long: 1.7 } as const;

const VERTEX = /* glsl */ `
varying vec2 vP;
void main() { vP = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const FRAGMENT = /* glsl */ `
varying vec2 vP;
uniform float uDraw;   // 0…1 how much of it is written
uniform float uCharge; // 0…1 the outer band filling
uniform float uFlash;
uniform float uFade;
uniform float uTime;
const float TAU = 6.2831853;
float hash(float n) { return fract(sin(n * 78.233) * 43758.5453); }
float line(float d, float w) { float a = fwidth(d) * 1.2; return 1.0 - smoothstep(w, w + a, abs(d)); }
/** A circle written from its own starting angle. */
float ringAt(float r, float a, float radius, float w, float start) {
  float on = step(fract(a / TAU + start), uDraw * 1.02);
  return line(r - radius, w) * on;
}
/** Outline of a triangle with its points on a circle. */
float triangle(vec2 p, float radius, float turn, float w) {
  float d = -1.0;
  for (int i = 0; i < 3; i++) { float t = turn + float(i) * TAU / 3.0; d = max(d, dot(p, vec2(cos(t), sin(t))) - radius * 0.5); }
  return line(d, w);
}
void main() {
  float r = length(vP);
  if (r > 1.0) discard;
  float a = atan(vP.y, vP.x);
  float lit = 0.0;
  lit += ringAt(r, a, 0.955, 0.011, 0.0);
  lit += ringAt(r, a, 0.80, 0.007, 0.37) * 0.9;
  lit += ringAt(r, a, 0.60, 0.009, 0.62);
  lit += ringAt(r, a, 0.27, 0.008, 0.18);
  // Runes in the band between: short strokes, no two cells alike.
  float cells = 28.0, k = floor((a / TAU + 0.5) * cells), u = fract((a / TAU + 0.5) * cells) - 0.5, v = (r - 0.70) / 0.075;
  float h = hash(k), g = hash(k + 31.0);
  float rune = line(u * 0.2 + v * 0.05 * (h - 0.5), 0.006) * step(abs(v), 0.75);
  rune = max(rune, line(v * 0.075 - (g - 0.5) * 0.06, 0.006) * step(abs(u), 0.3));
  if (h > 0.45) rune = max(rune, line(length(vec2(u * 0.16, v * 0.07 + (g - 0.5) * 0.04)) - 0.024, 0.005));
  lit += rune * smoothstep(k / cells, k / cells + 0.06, uDraw * 1.1) * step(0.62, r) * step(r, 0.785) * 0.85;
  // Two triangles, turning against the runes.
  float star = max(triangle(vP, 0.60, uTime * 0.5, 0.007), triangle(vP, 0.60, uTime * 0.5 + 3.14159, 0.007));
  lit += star * step(r, 0.605) * step(0.27, r) * smoothstep(0.35, 0.8, uDraw);
  // The charge runs round the rim; full, the whole band burns.
  float rim = smoothstep(0.80, 0.83, r) * (1.0 - smoothstep(0.92, 0.95, r)) * step(fract(a / TAU + 0.25), uCharge) * uDraw;
  float heart = exp(-r * r * 60.0) * (0.12 + uCharge * 0.3 + uFlash * 0.5);
  float glow = exp(-abs(r - 0.7) * 7.0) * 0.006 * uDraw + rim * 0.05 + heart;
  vec3 violet = vec3(0.50, 0.24, 1.0), pale = vec3(0.93, 0.82, 1.0);
  vec3 c = violet * glow * 1.5 + mix(violet, pale, 0.34 + 0.4 * uFlash) * lit * (0.95 + uCharge * 0.2 + uFlash * 1.1);
  float alpha = clamp(lit + glow * 0.6, 0.0, 1.0);
  gl_FragColor = vec4(c * uFade, alpha * uFade);
}`;

const _z = new THREE.Vector3(0, 0, 1);
const _turn = new THREE.Quaternion();

export class RuneCircle {
  readonly root = new THREE.Group();
  private readonly meshes: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>[] = [];
  private readonly geometry = new THREE.PlaneGeometry(2, 2);
  private readonly at = new THREE.Vector3();
  private readonly dir = new THREE.Vector3(0, 0, 1);
  private held = false;
  private shown = false;
  /** Seconds left once it has fired; it unwrites itself in the last quarter second. */
  private left = 0;
  private draw = 0;
  private charge = 0;
  private flash = 0;
  private size = 1;
  private wantSize = 1;
  private spin = 0;
  private marked = false;
  /** Seconds since it was last held: a hold nobody keeps up goes out by itself. */
  private idle = 0;

  constructor(scene: THREE.Scene) {
    this.root.name = 'rune-circle';
    this.root.visible = false;
    for (const _ of LAYERS) {
      const material = new THREE.ShaderMaterial({
        uniforms: { uDraw: { value: 0 }, uCharge: { value: 0 }, uFlash: { value: 0 }, uFade: { value: 0 }, uTime: { value: 0 } },
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(this.geometry, material);
      mesh.renderOrder = 24;
      mesh.frustumCulled = false;
      this.meshes.push(mesh);
      this.root.add(mesh);
    }
    scene.add(this.root);
  }

  get state(): { shown: boolean; held: boolean; charge: number; size: number; left: number } {
    return { shown: this.shown, held: this.held, charge: this.charge, size: this.size, left: this.left };
  }

  /** Held: at the staff, facing the aim, as far written as the charge is full. */
  hold(at: THREE.Vector3, dir: THREE.Vector3, ratio: number, mark: number): void {
    if (!this.held) this.begin();
    this.held = true;
    this.idle = 0;
    this.at.copy(at);
    this.dir.copy(dir);
    this.charge = ratio;
    this.wantSize = 0.72 + 0.5 * ratio;
    if (ratio >= mark && !this.marked) {
      this.marked = true;
      this.flash = 1;
    }
  }

  /** The shot leaves through it: it flares, and stays while the beam does. */
  fire(at: THREE.Vector3, dir: THREE.Vector3, long: boolean): void {
    if (!this.held) this.begin();
    this.held = false;
    this.at.copy(at);
    this.dir.copy(dir);
    this.charge = long ? 1 : 0;
    this.draw = 1;
    this.flash = 1.3;
    this.wantSize = long ? 1.35 : 0.92;
    if (!long) this.size = Math.max(this.size, 0.5);
    this.left = long ? CIRCLE_STAYS.long : CIRCLE_STAYS.tap;
  }

  /** Let go without a shot. */
  cancel(): void {
    if (!this.held) return;
    this.held = false;
    this.left = 0.2;
  }

  update(dt: number, elapsed: number): void {
    if (!this.shown) return;
    this.idle += dt;
    if (this.idle > 0.7) this.cancel();
    if (!this.held) {
      this.left -= dt;
      if (this.left <= 0) {
        this.shown = this.root.visible = false;
        return;
      }
    }
    this.draw = this.held ? Math.min(1, this.draw + dt * 3.2) : this.draw;
    this.flash = damp(this.flash, 0, 7, dt);
    this.size = damp(this.size, this.wantSize, 14, dt);
    this.spin += dt * (0.8 + this.charge * 2.2 + this.flash * 5);
    const fade = this.held ? 1 : Math.min(1, this.left / 0.28);
    this.root.position.copy(this.at);
    this.root.quaternion.setFromUnitVectors(_z, this.dir);
    for (let i = 0; i < LAYERS.length; i++) {
      const layer = LAYERS[i];
      const mesh = this.meshes[i];
      const open = i === 0 ? 1 : Math.min(1, Math.max(0, (this.charge - layer.from) / 0.16));
      mesh.visible = open > 0;
      if (!mesh.visible) continue;
      mesh.position.z = layer.ahead * this.size;
      mesh.quaternion.copy(_turn.setFromAxisAngle(_z, this.spin * layer.spin));
      mesh.scale.setScalar(this.size * layer.size * (1 + this.flash * 0.05));
      const u = mesh.material.uniforms;
      u.uDraw.value = this.draw * open * (this.held ? 1 : 0.35 + 0.65 * fade);
      u.uCharge.value = this.charge;
      u.uFlash.value = this.flash;
      u.uFade.value = fade * layer.light;
      u.uTime.value = elapsed;
    }
  }

  private begin(): void {
    this.shown = this.root.visible = true;
    this.draw = 0;
    this.charge = 0;
    this.flash = 0;
    this.size = 0.35;
    this.marked = false;
  }

  dispose(): void {
    this.geometry.dispose();
    for (const mesh of this.meshes) mesh.material.dispose();
    this.root.removeFromParent();
  }
}
