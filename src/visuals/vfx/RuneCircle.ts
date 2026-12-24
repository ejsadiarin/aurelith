import * as THREE from 'three';
import { damp } from '../characters/ProceduralKit';

/**
 * Zoltraak's magic circle. A tap draws it in front of the staff and it stays
 * until its beam is gone: six petals with a disc of light in each, inside a band
 * of runes. Held, it is written line by line as the charge fills,
 * a wider circle turning round it and, past the mark of the long shot, a small
 * one ahead. One quad per circle, built once: nothing is allocated per cast.
 */
interface Layer { size: number; ahead: number; spin: number; from: number; light: number; /** Only the runes round the rim. */ band?: boolean }
const LAYERS: readonly Layer[] = [
  { size: 1, ahead: 0, spin: 0.5, from: 0, light: 1 },
  { size: 1.36, ahead: -0.1, spin: -0.4, from: 0.22, light: 0.9, band: true },
  { size: 0.6, ahead: 0.7, spin: 1.5, from: 0.55, light: 0.4, band: true },
];
/** One of many: Barrage's and Skyfall's. */
export const SHOT_LAYERS: readonly Layer[] = [{ size: 1, ahead: 0, spin: 0.8, from: 0, light: 1 }];
/** The Grand Circle: one, larger than whoever casts it, and a small one far ahead where the beam gathers. */
export const GRAND_LAYERS: readonly Layer[] = [
  { size: 2.45, ahead: 0, spin: 0.22, from: 0, light: 1 },
  { size: 0.8, ahead: 1.6, spin: -0.9, from: 0.6, light: 0.7 },
];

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
uniform float uBand;
uniform float uPour; // 1 while its beam runs: the middle is where the light comes through
const float TAU = 6.2831853;
float hash(float n) { return fract(sin(n * 78.233) * 43758.5453); }
float line(float d, float w) { float a = fwidth(d) * 1.2; return 1.0 - smoothstep(w, w + a, abs(d)); }
/** A circle written from its own starting angle. */
float ringAt(float r, float a, float radius, float w, float start) {
  float on = step(fract(a / TAU + start), uDraw * 1.02);
  return line(r - radius, w) * on;
}
/** A point turned into the nearest of six wedges, x pointing out along its middle. */
vec2 sixth(float r, float a) { float w = TAU / 6.0, t = mod(a + w * 0.5, w) - w * 0.5; return r * vec2(cos(t), sin(t)); }
void main() {
  float r = length(vP);
  if (r > 1.0 || r < 0.70 * uBand) discard;
  float a = atan(vP.y, vP.x);
  float lit = 0.0;
  lit += ringAt(r, a, 0.96, 0.013, 0.0);
  lit += ringAt(r, a, 0.775, 0.008, 0.37);
  lit += ringAt(r, a, 0.735, 0.005, 0.62) * 0.8;
  lit += ringAt(r, a, 0.15, 0.009, 0.18);
  // Runes in the band between: short strokes, no two cells alike.
  float cells = 28.0, k = floor((a / TAU + 0.5) * cells), u = fract((a / TAU + 0.5) * cells) - 0.5, v = (r - 0.868) / 0.075;
  float h = hash(k), g = hash(k + 31.0);
  float rune = line(u * 0.2 + v * 0.05 * (h - 0.5), 0.006) * step(abs(v), 0.75);
  rune = max(rune, line(v * 0.075 - (g - 0.5) * 0.06, 0.006) * step(abs(u), 0.3));
  if (h > 0.45) rune = max(rune, line(length(vec2(u * 0.16, v * 0.07 + (g - 0.5) * 0.04)) - 0.024, 0.005));
  lit += rune * smoothstep(k / cells, k / cells + 0.06, uDraw * 1.1) * step(0.79, r) * step(r, 0.945);
  // Six petals, each holding a disc of light; small rings in the gaps between them.
  float grown = smoothstep(0.3, 0.85, uDraw), turn = uTime * 0.25;
  vec2 q = sixth(r, a + turn), g6 = sixth(r, a + turn + TAU / 12.0);
  float petal = max(length(q - vec2(0.445, 0.150)), length(q - vec2(0.445, -0.150))) - 0.325;
  float disc = length(q - vec2(0.475, 0.0));
  lit += line(petal, 0.009) * grown;
  lit += line(disc - 0.128, 0.006) * grown * 0.9;
  lit += (1.0 - smoothstep(0.075, 0.1, disc)) * grown * (0.55 + 0.45 * uCharge + uFlash * 0.4);
  lit += line(length(g6 - vec2(0.60, 0.0)) - 0.075, 0.006) * grown * 0.8;
  lit += (1.0 - smoothstep(0.11, 0.17, r)) * uPour * 1.4;
  // The charge runs round the rune band; full, the whole band burns.
  float rim = smoothstep(0.775, 0.80, r) * (1.0 - smoothstep(0.93, 0.955, r)) * step(fract(a / TAU + 0.25), uCharge) * uDraw;
  float heart = exp(-r * r * 60.0) * (0.12 + uCharge * 0.4 + uFlash * 0.6) + exp(-max(r - 0.15, 0.0) * 11.0) * uPour * 0.8;
  float near = exp(-abs(r - 0.96) * 26.0) + exp(-abs(petal) * 22.0) * grown * 0.6 + exp(-max(disc - 0.09, 0.0) * 18.0) * grown * 0.7;
  float glow = near * 0.42 * uDraw + rim * 0.3 + heart;
  // White lines, deep blue light round them, and a dark veil behind so they read against a bright sky.
  vec3 deep = vec3(0.10, 0.07, 1.0), white = vec3(0.86, 0.90, 1.25);
  vec3 c = deep * glow * 1.15 + mix(deep, white, 0.85) * min(lit, 1.0 + uPour * step(r, 0.17)) * (1.15 + uCharge * 0.35 + uFlash * 1.1);
  float alpha = clamp(lit + glow * 0.75 + 0.42 * uDraw * (1.0 - smoothstep(0.93, 0.97, r)), 0.0, 1.0);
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
  /** Open, its shot still to come. */
  private waiting = false;
  /** Seconds since its shot left. */
  private since = 0;
  /** Seconds since it was last held: a hold nobody keeps up goes out by itself. */
  private idle = 0;

  constructor(scene: THREE.Scene, private readonly layers: readonly Layer[] = LAYERS) {
    this.root.name = 'rune-circle';
    this.root.visible = false;
    for (const layer of layers) {
      const material = new THREE.ShaderMaterial({
        uniforms: { uDraw: { value: 0 }, uCharge: { value: 0 }, uFlash: { value: 0 }, uFade: { value: 0 }, uTime: { value: 0 }, uBand: { value: layer.band ? 1 : 0 }, uPour: { value: 0 } },
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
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

  /** Written at once, and waiting `seconds` for its shot. */
  open(at: THREE.Vector3, dir: THREE.Vector3, size: number, seconds: number): void {
    this.begin();
    this.held = false;
    this.at.copy(at);
    this.dir.copy(dir);
    this.wantSize = size;
    this.size = size * 0.4;
    this.left = seconds + 0.3;
    this.waiting = true;
  }

  /** An `open` circle goes with its caster until its shot leaves. */
  carry(at: THREE.Vector3): void {
    if (this.waiting) this.at.copy(at);
  }

  /** Its beam is over and whoever cast it has moved on: it does not hang there alone. */
  leaveBehind(who: THREE.Vector3): void {
    if (this.held || this.waiting || !this.shown || this.left < 0.28 || this.since < (this.charge > 0.5 ? 0.95 : 0.34)) return;
    if (Math.hypot(who.x - this.at.x, who.z - this.at.z) > 2) this.left = 0.28;
  }

  /** The shot of an `open` circle leaves. */
  flare(): void {
    if (!this.waiting) return;
    this.waiting = false;
    this.draw = 1;
    this.flash = 1;
    this.left = 0.42;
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
    this.since = 0;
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
    this.since += dt;
    if (this.idle > 0.7) this.cancel();
    if (!this.held) {
      this.left -= dt;
      if (this.left <= 0) {
        this.shown = this.root.visible = false;
        return;
      }
    }
    this.draw = this.held || this.waiting ? Math.min(1, this.draw + dt * (this.waiting ? 5 : 3.2)) : this.draw;
    this.flash = damp(this.flash, 0, 7, dt);
    this.size = damp(this.size, this.wantSize, 14, dt);
    this.spin += dt * (0.8 + this.charge * 2.2 + this.flash * 5);
    const fade = this.held ? 1 : Math.min(1, this.left / 0.28);
    this.root.position.copy(this.at);
    this.root.quaternion.setFromUnitVectors(_z, this.dir);
    for (let i = 0; i < this.layers.length; i++) {
      const layer = this.layers[i];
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
      u.uPour.value = this.held || this.waiting || layer.band ? 0 : fade;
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
    this.waiting = false;
  }

  dispose(): void {
    this.geometry.dispose();
    for (const mesh of this.meshes) mesh.material.dispose();
    this.root.removeFromParent();
  }
}
