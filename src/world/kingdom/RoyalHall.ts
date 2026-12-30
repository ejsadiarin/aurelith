import * as THREE from 'three';
import type { Piece } from '../anime/Places';
import { mood } from '../anime/moods';

/** Metres from the gate's veil at which it begins to clear, and at which it is gone. */
const VEIL = { from: 46, to: 17 } as const;
/** The gate's veil and the hall's middle in the castle's frame: +z looks out of the gate. */
const GATE_Z = 26.6;
/** From farther away nothing in the hall can be made out. */
const SEEN = 240;

const DRAGON_PARS = /* glsl */ `
varying vec3 vDrP;
varying float vDrA;
vec3 drHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
/** Scales: x the way to the nearest seam, y the scale's own number, z how far from its middle. */
vec3 drScales(vec3 q) {
  vec3 cell = floor(q), at = fract(q);
  float a = 9.0, b = 9.0, own = 0.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 o = vec3(float(x), float(y), float(z));
    vec3 h = drHash(cell + o);
    float d = length(o + 0.18 + h * 0.64 - at);
    if (d < a) { b = a; a = d; own = h.x; } else if (d < b) b = d;
  }
  return vec3(b - a, own, a);
}
`;

/** Pearl scales drawn in the model's own space; the flanks rise and fall with its breath. */
function dragonHide(time: { value: number }): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, color: new THREE.Color(1.12, 1, 0.84), roughness: 0.5, metalness: 0, emissive: new THREE.Color(1, 0.82, 0.6), emissiveIntensity: 0.42 });
  material.name = 'white-dragon';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.drTime = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDrP;\nvarying float vDrA;\nuniform float drTime;')
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
  vDrP = position;
  vDrA = color.a;
  {
    // One breath in seven seconds: in quickly, out slowly. By place alone, so that all parts move together.
    float drIn = sin(drTime * 0.9 + 0.5 * sin(drTime * 0.9));
    float drAt = smoothstep(6.5, 1.0, length((position - vec3(0.0, 2.6, 0.6)) * vec3(0.8, 1.0, 0.75)));
    transformed.xy += (position.xy - vec2(0.0, 1.4)) * vec2(0.03, 0.022) * drIn * drAt * smoothstep(0.2, 1.6, position.y);
    float drNeck = smoothstep(4.5, 9.5, position.y) * smoothstep(1.5, 4.0, position.z);
    transformed.y += drNeck * 0.07 * sin(drTime * 0.9 - 0.7);
  }`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${DRAGON_PARS}`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
  float drSeam = 0.0, drDome = 0.0;
  {
    float px = length(fwidth(vDrP));
    float near = vDrA * (1.0 - smoothstep(0.05, 0.16, px));
    if (near > 0.01) {
      // Small on the face, broad on the flanks.
      vec3 s = drScales(vDrP * mix(7.5, 4.3, smoothstep(0.4, 1.0, vDrA)));
      drSeam = (1.0 - smoothstep(0.03, 0.03 + 0.14 + px * 3.0, s.x)) * near;
      drDome = (0.55 - s.z) * near;
      diffuseColor.rgb *= 1.0 + (s.y - 0.5) * 0.16 * near + drDome * 0.18;
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.74, 0.68, 0.64), drSeam * 0.6);
    }
  }`)
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
  {
    vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
    float h = drDome * 0.12 - drSeam * 0.03;
    vec3 r1 = cross(dy, normal), r2 = cross(normal, dx);
    float det = dot(dx, r1);
    vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
    normal = normalize(abs(det) * normal - g);
  }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= diffuseColor.rgb;');
  };
  material.customProgramCacheKey = () => 'aurelith-dragon-1';
  return material;
}

/**
 * The royal hall inside Caldrath's castle and the white dragon in it (#265), from caldrath_hall.py and caldrath_dragon.py.
 * Its light lies in the colours: no lamp is added. From outside a warm veil in the gate hides what lives there; it clears
 * as one comes close.
 */
export class RoyalHall {
  readonly group = new THREE.Group();
  private readonly time = { value: 0 };
  private readonly pane = new THREE.MeshBasicMaterial({ vertexColors: true });
  private readonly shaft = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  private readonly veil = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false });
  private readonly inverse = new THREE.Matrix4();
  private readonly eye = new THREE.Vector3();
  private veilMesh: THREE.Mesh | null = null;

  /** Where the dragon lies: its bed's level and place in the castle's frame, y up. */
  static readonly DRAGON = new THREE.Vector3(-1.4, 0.92, -15.4);

  constructor(pieces: ReadonlyMap<string, Piece>, castle: THREE.Matrix4, stone: THREE.Material, ember: THREE.Material, solid: (g: THREE.BufferGeometry, m: THREE.Matrix4) => void) {
    this.group.name = 'royal-hall';
    this.inverse.copy(castle).invert();
    const lair = castle.clone().multiply(new THREE.Matrix4().makeTranslation(RoyalHall.DRAGON));
    const add = (name: string, material: THREE.Material, at: THREE.Matrix4, own = false): THREE.Mesh | null => {
      const piece = pieces.get(name);
      if (!piece) return null;
      const mesh = new THREE.Mesh(piece.geometry, material);
      mesh.name = name;
      mesh.matrixAutoUpdate = false;
      mesh.matrix.copy(at);
      mesh.castShadow = own;
      mesh.receiveShadow = own;
      if (own) solid(piece.geometry, at);
      this.group.add(mesh);
      return mesh;
    };
    add('cd-royal', stone, castle, true);
    add('cd-royal-ember', ember, castle);
    add('cd-royal-pane', this.pane, castle);
    add('cd-dragon', dragonHide(this.time), lair, true);
    add('cd-dragon-eyes', ember, lair);
    const shaft = add('cd-royal-shaft', this.shaft, castle);
    if (shaft) shaft.renderOrder = 3;
    this.veilMesh = add('cd-royal-veil', this.veil, castle);
    if (this.veilMesh) this.veilMesh.renderOrder = 4;
  }

  /** Before every frame, with the eye's place in the world. */
  update(eye: THREE.Vector3): void {
    this.eye.copy(eye).applyMatrix4(this.inverse);
    const { x, y, z } = this.eye;
    this.group.visible = Math.hypot(x, z) < SEEN && y > -30;
    if (!this.group.visible) return;
    this.time.value = (performance.now() / 1000) % 1396.26;
    const day = 1 - Math.min(1, mood.shares[2] * 0.45 + mood.shares[3]);
    // By night the coloured glass is dark and only the fires are left.
    this.pane.color.setRGB(0.1 + 1.1 * day, 0.11 + 1.05 * day, 0.2 + 0.95 * day);
    this.shaft.color.setScalar(day);
    const out = Math.hypot(x, y - 4, Math.max(0, z - GATE_Z));
    const shut = z < GATE_Z ? 0 : THREE.MathUtils.smoothstep(out, VEIL.to, VEIL.from);
    this.veil.opacity = shut * 0.97;
    if (this.veilMesh) this.veilMesh.visible = shut > 0.01;
  }
}
