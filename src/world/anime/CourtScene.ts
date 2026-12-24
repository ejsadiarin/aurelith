import * as THREE from 'three';
import { LAYER, type Physics } from '../../physics/Physics';
import { COURT, courtDistance } from '../court';
import { mulberry32 } from '../noise';
import { MOOD_GLSL } from './light';
import { LAMPS, MOOD, mood } from './moods';
import type { Piece } from './Places';
import { weathered } from './weathered';

/** The dead sun's ring stands north of the floor, behind the Warden. */
export const COURT_RING = { x: COURT.x, z: COURT.z - 64, sink: 3.5, scale: 1.3, radius: 19, middle: 13.7 } as const;
/** Drawn only this near (m): it is a hollow in the land, unseen from farther off. */
const SEEN = 620;

type At = [x: number, y: number, z: number, yaw: number, scale: number];

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

export interface CourtHost {
  ground(x: number, z: number): number;
  physics: Physics;
  glow: THREE.Material;
}

/**
 * What stands round the Hollow Court (#152): the fallen champions kneeling on
 * their swords, what is left of a colonnade, teeth of black rock, and the ring
 * with the black sun in it. Models: assets-src/blender/world/court.py.
 */
export class CourtScene {
  readonly group = new THREE.Group();
  /** The middle of the black sun. */
  readonly sun = new THREE.Vector3();
  private readonly power = { value: 0.3 };
  private readonly stone = weathered('basalt');
  private readonly ring = weathered('ring');
  private readonly corona: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

  constructor(private readonly pieces: ReadonlyMap<string, Piece>, private readonly host: CourtHost) {
    this.group.name = 'hollow-court';
    this.champions();
    this.colonnade();
    this.teeth();
    const r = COURT_RING;
    const y = host.ground(r.x, r.z) - r.sink;
    this.many('court-ring', [[r.x, y, r.z, 0, r.scale]], this.ring);
    this.many('court-ring-glow', [[r.x, y, r.z, 0, r.scale]], host.glow, false);
    this.sun.set(r.x, y + r.middle * r.scale, r.z);
    for (let dx = -14; dx <= 14; dx += 4) host.physics.addCylinder(r.x + dx, y - 2, r.z, 2.4, 9, LAYER.STATIC);
    this.corona = this.blackSun();
    this.group.add(this.corona);
    mood.lamps.push({ x: r.x, y: this.sun.y - 6, z: r.z + 12, reach: 46, color: new THREE.Color(0xff5a24), power: 1.4 });
  }

  private many(name: string, at: At[], material: THREE.Material, shadow = true): void {
    const piece = this.pieces.get(name);
    if (!piece || at.length === 0) return;
    const mesh = new THREE.InstancedMesh(piece.geometry, material, at.length);
    at.forEach(([x, y, z, yaw, k], i) => mesh.setMatrixAt(i, _m.compose(_p.set(x, y, z), _q.setFromAxisAngle(_up, yaw), _s.set(k, k, k))));
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = shadow;
    mesh.computeBoundingSphere();
    this.group.add(mesh);
  }

  /** Twelve of them, all turned to the middle; the way in and the ring stay open. */
  private champions(): void {
    const by: Record<string, At[]> = { a: [], b: [], c: [] };
    const order = 'abcabaacbabc';
    for (let i = 0; i < 12; i++) {
      const side = i < 6 ? 1 : -1;
      const a = (side * (30 + (i % 6) * 24.5) * Math.PI) / 180;
      const x = COURT.x + Math.sin(a) * 50.5;
      const z = COURT.z - Math.cos(a) * 50.5;
      const y = this.host.ground(x, z) + 0.45;
      const k = 1 + ((i * 7) % 5) * 0.025;
      by[order[i]].push([x, y, z, Math.atan2(COURT.x - x, COURT.z - z), k]);
      this.host.physics.addCylinder(x, y - 1.5, z, 3.3, 10, LAYER.STATIC);
    }
    for (const [kind, at] of Object.entries(by)) this.many(`court-knight-${kind}`, at, this.stone);
  }

  private colonnade(): void {
    const rnd = mulberry32(1521);
    const whole: At[] = [];
    const broken: At[] = [];
    const fallen: At[] = [];
    for (let i = 0; i < 22; i++) {
      const a = ((i + 0.5) / 22) * Math.PI * 2;
      // Open to the south, and before the ring.
      if (Math.abs(Math.sin(a)) < 0.3) continue;
      const roll = rnd();
      const r = 58.5;
      const x = COURT.x + Math.sin(a) * r;
      const z = COURT.z - Math.cos(a) * r;
      const y = this.host.ground(x, z) - 0.8;
      if (roll < 0.36) whole.push([x, y, z, a, 1]);
      else if (roll < 0.82) broken.push([x, y, z, a + rnd() * 6, 0.85 + rnd() * 0.4]);
      if (roll < 0.82) this.host.physics.addCylinder(x, y, z, 1.6, roll < 0.36 ? 13 : 6, LAYER.STATIC);
      if (roll > 0.55) {
        const fx = COURT.x + Math.sin(a + 0.09) * (r - 8);
        const fz = COURT.z - Math.cos(a + 0.09) * (r - 8);
        if (courtDistance(fx, fz) > COURT.fight + 4 && Math.abs(((a * 180) / Math.PI) % 24.5) > 0) fallen.push([fx, this.host.ground(fx, fz) - 0.25, fz, a + rnd() * 2, 0.9]);
      }
    }
    this.many('court-column-a', whole, this.stone);
    this.many('court-column-b', broken, this.stone);
    this.many('court-drums', fallen, this.stone);
  }

  /** They lean in over the lip like the fingers of a hand. */
  private teeth(): void {
    const rnd = mulberry32(1522);
    const by: Record<string, At[]> = { a: [], b: [], c: [] };
    for (let i = 0; i < 34; i++) {
      const a = ((i + (rnd() - 0.5) * 0.7) / 34) * Math.PI * 2;
      const south = Math.cos(a) < -0.94;
      if (south) continue;
      const north = Math.cos(a) > 0.86;
      const r = 80 + rnd() * 24 + (north ? 14 : 0);
      const x = COURT.x + Math.sin(a) * r;
      const z = COURT.z - Math.cos(a) * r;
      const kind = 'bababbc'[Math.floor(rnd() * 7)];
      const k = 0.62 + rnd() * 0.6;
      by[kind].push([x, this.host.ground(x, z) - 1, z, Math.atan2(COURT.x - x, COURT.z - z) + (rnd() - 0.5) * 0.9, k]);
      this.host.physics.addCylinder(x, this.host.ground(x, z) - 2, z, { a: 4.6, b: 3.6, c: 6 }[kind]! * k, 14 * k, LAYER.STATIC);
    }
    for (const [kind, at] of Object.entries(by)) this.many(`court-tooth-${kind}`, at, this.stone);
  }

  /** A hole where the sun was, and what still burns round it. */
  private blackSun(): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
    const size = COURT_RING.radius * COURT_RING.scale;
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(size * 3.4, size * 3.4),
      new THREE.ShaderMaterial({
        name: 'black-sun',
        uniforms: { uMood: { value: MOOD }, uLamp: { value: LAMPS }, uPower: this.power },
        vertexShader: 'varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: /* glsl */ `
          ${MOOD_GLSL}
          varying vec2 vP;
          uniform float uPower;
          float bsHash(vec3 p) { p = fract(p * vec3(0.1031, 0.103, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
          float bsNoise(vec3 p) {
            vec3 i = floor(p), f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(mix(mix(bsHash(i), bsHash(i + vec3(1, 0, 0)), f.x), mix(bsHash(i + vec3(0, 1, 0)), bsHash(i + vec3(1, 1, 0)), f.x), f.y),
                       mix(mix(bsHash(i + vec3(0, 0, 1)), bsHash(i + vec3(1, 0, 1)), f.x), mix(bsHash(i + vec3(0, 1, 1)), bsHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
          }
          float bsFbm(vec3 p) { return bsNoise(p) * 0.52 + bsNoise(p * 2.1 + 4.0) * 0.29 + bsNoise(p * 4.3 + 9.0) * 0.19; }
          void main() {
            vec2 p = vP / ${size.toFixed(2)};
            float r = length(p);
            vec2 d = p / max(r, 1e-4);
            const float R = 0.6;
            float t = M_TIME;
            // The rim itself is eaten at, slowly.
            float edge = R * (1.0 + 0.012 * (bsNoise(vec3(d * 5.0, t * 0.25)) - 0.5));
            float out_ = max(r - edge, 0.0);
            // Streamers: noise drawn along the radius, running outwards.
            float s1 = bsFbm(vec3(d * 3.1, r * 1.3 - t * 0.16));
            float s2 = bsFbm(vec3(d * 9.0, r * 2.4 - t * 0.34));
            float reach = mix(0.1, 0.5, uPower) * (0.35 + 1.3 * s1 * s1 + 0.25 * s2);
            float flame = exp(-out_ / max(reach * 0.42, 0.01)) * smoothstep(0.18, 0.62, s1 * 0.6 + s2 * 0.55 + 0.16);
            float rim = exp(-abs(r - edge) * 62.0);
            float halo = exp(-out_ * 3.4) * 0.3;
            float fire = (flame * 1.5 + halo) * (0.3 + uPower);
            vec3 col = mix(vec3(0.85, 0.05, 0.015), vec3(1.0, 0.36, 0.07), smoothstep(0.1, 0.9, fire));
            col = mix(col, vec3(1.0, 0.86, 0.6), smoothstep(0.75, 1.7, fire + rim * 1.2));
            vec3 light = col * fire * 1.7 + vec3(1.0, 0.66, 0.34) * rim * (1.0 + 2.6 * uPower);
            float disc = 1.0 - smoothstep(edge - 0.012, edge + 0.004, r);
            // Inside: nothing, with something turning in it.
            float deep = bsFbm(vec3(p * 3.0 + vec2(cos(t * 0.05), sin(t * 0.05)), t * 0.06));
            light = mix(light, vec3(0.02, 0.004, 0.004) * deep + vec3(0.3, 0.03, 0.01) * smoothstep(0.42, 0.6, r) * deep * deep * uPower, disc);
            float a = max(disc, clamp(fire * 0.55 + rim, 0.0, 0.85));
            float fade = 1.0 - smoothstep(1.25, 1.65, r);
            vec4 air = moodHaze(vec3(0.0, 0.0, 90.0), cameraPosition.y);
            gl_FragColor = vec4(mix(light, air.rgb * disc, air.a * 0.35) * fade, a * fade);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
        transparent: true,
        depthWrite: false,
        premultipliedAlpha: true,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        fog: false,
        side: THREE.DoubleSide,
      }),
    );
    mesh.name = 'black-sun';
    mesh.position.copy(this.sun);
    mesh.position.z -= 0.6;
    return mesh;
  }

  /** How hard the black sun burns (0–1). */
  set light(value: number) {
    this.power.value = value;
  }

  get light(): number {
    return this.power.value;
  }

  update(eye: THREE.Vector3): void {
    this.group.visible = courtDistance(eye.x, eye.z) < SEEN;
  }
}
