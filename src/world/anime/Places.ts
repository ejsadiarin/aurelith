import { seaLife, weathered } from './weathered';
import * as THREE from 'three';
import type * as Rapier from '@dimforge/rapier3d-compat';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { mulberry32 } from '../noise';
import { LAYER, type MeshShape, type Physics } from '../../physics/Physics';
import { withRockGrain } from '../rockGrain';
import { CloudTowers, RingBreath } from './Wonders';
import { GLOW_BROOK, ISLE_POOL, LAKE, MERE, TREE_POS } from '../Terrain';
import { TOWN } from '../town';
import { TOWN_LAMPS } from '../village/Lastlight';
import { HOME_WAY, homeToWorld } from '../village/home';
import { EMBERWICK } from '../village/Emberwick';
import { MOVED } from '../atlas';
import { inland } from '../atlas';
import { LIGHTHOUSE, PIER, PILLARS, SKY_TEMPLE } from './sites';
import { Bearer } from './Bearer';
import { CloudSea, FarRanges } from './Far';
import { MOOD_GLSL } from './light';
import { hang, withMarks, withRoom, withSwing } from './made';
import { YARD_PATHS, YARD_THINGS } from '../village/yards';
import { kingdomAir } from '../kingdom/plan';
import { CLOUD_SEA, LAMPS, MOOD, mood } from './moods';
import { hullUniforms, OVERLAY_GLSL, overlayUniforms, waterScene } from './WaterPass';
import { carry, floatStep, floorAt, onBoard, ROWBOAT, SAILBOAT, type Hull, type Mooring, type Pose } from './floating';
import { seaHeight } from './swash';
import { ChimneySmoke, IsleMotes } from './Ambience';

/**
 * The set-pieces of the anime world (#128), modelled in Blender
 * (assets-src/blender/world/export_places.py) and stood in the land here:
 *
 * - Halo Fields: isles adrift in the sky, one with a tower and waterfalls;
 * - Glasswater: a torii in the water, the lakeside shrine, stone lanterns;
 * - Emberwick: street lamps, string lights, pumpkins, smoke from chimneys;
 * - Whisperwood: a red bridge over the Glowbrook, hanging lights;
 * - Pale Steppe: the Hollow Ring on the Frost Mere, crystals, drifting ice;
 * - over it all: pagodas on the high buttes above the sea of clouds.
 *
 * They are scenery: solid, but arts don't break them.
 */

/** Ground the scatter leaves open for them. */
/** The Fallen Halo: x along the coast, and its turn. */
export const COVE = { x: 138, yaw: 0.35 } as const;

export const PLACE_SITES = {
  shrine: { x: -46 + MOVED.glasswater.x, z: -193 + MOVED.glasswater.z, r: 13 },
  toriiShore: { x: -38 + MOVED.glasswater.x, z: -143 + MOVED.glasswater.z, r: 6 },
  ring: { x: 230 + MOVED.steppe.x, z: -92 + MOVED.steppe.z, r: 15 },
  redBridge: { x: -798, z: 74, r: 6 },
} as const;

export interface PlacesHost {
  ground(x: number, z: number): number;
  /** Highest static surface at a point (buttes, spires). */
  top(x: number, z: number): number;
  physics: Physics;
  wind: { uTime: { value: number } };
}

export interface Piece {
  geometry: THREE.BufferGeometry;
  extras: Record<string, unknown>;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3();
const _ball = new THREE.Sphere();

/** Every named mesh of the pack, its node transform baked in. `metres`: with its texture coordinates, v counted upward but on leaves (`-leaf`). */
export function unpack(gltf: GLTF, metres = false): Map<string, Piece> {
  const out = new Map<string, Piece>();
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const src = o.geometry as THREE.BufferGeometry;
    const g = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'color'] as const) {
      const a = src.getAttribute(name);
      if (!a) continue;
      const n = a.itemSize;
      const data = new Float32Array(a.count * n);
      for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) data[i * n + k] = a.getComponent(i, k);
      g.setAttribute(name, new THREE.BufferAttribute(data, n));
    }
    const uv = metres ? src.getAttribute('uv') : null;
    if (uv) {
      const leaf = (o.name || o.parent?.name || '').endsWith('-leaf');
      const at = new Float32Array(uv.count * 2);
      for (let i = 0; i < uv.count; i++) at.set([uv.getX(i), leaf ? uv.getY(i) : 1 - uv.getY(i)], i * 2);
      const a = new THREE.BufferAttribute(at, 2);
      g.setAttribute('aMetres', a);
      // What casts a leaf's shadow reads it as any texture's.
      if (leaf) g.setAttribute('uv', a);
    }
    if (src.index) g.setIndex(new THREE.BufferAttribute(Uint32Array.from(src.index.array), 1));
    g.applyMatrix4(o.matrixWorld);
    g.computeBoundingSphere();
    g.computeBoundingBox();
    const named = o.name || o.parent?.name || '';
    out.set(named.replace(/\./g, ''), { geometry: g, extras: { ...o.parent?.userData, ...o.userData } });
  });
  return out;
}

interface Moored {
  o: THREE.Object3D;
  hull: Hull;
  mooring: Mooring;
  pose: Pose;
  was: Pose;
  collider: Rapier.Collider | null;
}

/** The sea as it is drawn (`World.waterTop` out there, with the tide of the sheet). */
const seaAt = (x: number, z: number, t: number): number => seaHeight(x, -inland(x, z), t) + 0.03 * Math.sin(t * 0.05);

/** #233: the small sun in the monument: white-hot in the middle, amber to its limb, slowly boiling. */
function sunlet(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'sunlet',
    uniforms: { uMood: { value: MOOD }, uLamp: { value: LAMPS } },
    vertexShader: 'varying vec3 vN; varying vec3 vV; varying vec3 vO; void main() { vO = position; vec4 v = modelViewMatrix * vec4(position, 1.0); vV = -v.xyz; vN = normalMatrix * normalize(position - vec3(0.0, 4.25, 0.0)); gl_Position = projectionMatrix * v; }',
    fragmentShader: /* glsl */ `
      ${MOOD_GLSL}
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vO;
      void main() {
        float k = max(dot(normalize(vN), normalize(vV)), 0.0);
        vec3 p = vO * 7.0;
        float boil = sin(p.x + 1.7 * sin(p.y * 1.3 + M_TIME * 0.5)) * sin(p.y * 1.1 + 1.4 * sin(p.z * 1.2 - M_TIME * 0.4)) * sin(p.z + M_TIME * 0.3);
        vec3 c = mix(vec3(1.5, 0.42, 0.06), vec3(2.0, 1.05, 0.34), smoothstep(0.0, 0.55, k + boil * 0.16));
        c = mix(c, vec3(2.5, 1.95, 1.15), smoothstep(0.55, 1.0, k + boil * 0.2));
        gl_FragColor = vec4(c, 1.0);
      }`,
    toneMapped: false,
  });
}

export class Places {
  readonly group = new THREE.Group();
  readonly sea = new CloudSea();
  /** Trees the flora kit should grow on the isles: x, y, z, scale. */
  readonly isleTrees: Array<[x: number, y: number, z: number, scale: number, autumn?: number]> = [];
  /** The ones out at sea, going round. */
  private readonly boats: Array<{ o: THREE.Object3D; x: number; z: number; yaw: number; sails: number }> = [];
  /** The ones tied up by the pier (#175): they ride the water, with a floor and a hull that move with them. */
  private readonly moored: Moored[] = [];
  private floated = -Infinity;
  private readonly farIsles: THREE.Object3D[] = [];
  private readonly towers = new CloudTowers();
  private far: FarRanges | null = null;
  private bearer: Bearer | null = null;
  private readonly pieces: Map<string, Piece>;
  readonly made: THREE.MeshStandardMaterial;
  private readonly cliff: THREE.MeshStandardMaterial;
  readonly glow: THREE.MeshBasicMaterial;
  private readonly sunlet = sunlet();
  private readonly rock = weathered('rock');
  private readonly ring = weathered('ring');
  private readonly weed = seaLife(0.16);
  private readonly coral = seaLife(0.02);
  private readonly crystal: THREE.MeshStandardMaterial;
  private readonly fallUniforms: Record<string, THREE.IUniform>;
  /** What of it is drawn over the frame (falls, smoke): shown with the valley. */
  private readonly overlay: THREE.Object3D[] = [];

  constructor(gltf: GLTF, private readonly host: PlacesHost, village: ReadonlyMap<string, Piece> = new Map(), cove: ReadonlyMap<string, Piece> = new Map()) {
    this.group.name = 'places';
    this.pieces = unpack(gltf);
    for (const [name, piece] of [...village, ...cove]) this.pieces.set(name, piece);
    for (const [name, of] of Object.entries(HANGS)) for (const part of [name, `${name}-glow`]) if (this.pieces.has(part)) hang(this.pieces.get(part)!.geometry, of);
    const paint = (roughness: number, grain: Parameters<typeof withRockGrain>[1]): THREE.MeshStandardMaterial =>
      withRockGrain(new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness: 0, dithering: true }), grain);
    this.made = withSwing(withRoom(withMarks(paint(0.72, { scale: 2.2, strength: 0.18, built: true }))));
    this.cliff = paint(0.95, { scale: 13, strength: 0.28, hew: 0.55 });
    this.glow = withSwing(new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(1.5, 1.5, 1.5), toneMapped: false }));
    this.crystal = this.crystalMaterial();
    this.fallUniforms = { ...overlayUniforms, uMood: { value: MOOD }, uLamp: { value: LAMPS }, uTime: host.wind.uTime };
    this.group.add(this.sea.mesh);
    this.skyIsles();
    this.glasswater();
    this.steppe();
    this.whisperwood();
    this.emberwick();
    this.lastlight();
    this.elder();
    this.heights();
    this.seaside();
    this.cove();
    this.peaks();
    const alps = this.pieces.get('alps');
    const peak = this.pieces.get('peak');
    if (alps && peak) {
      this.far = new FarRanges({ alps: alps.geometry, peak: peak.geometry });
      this.group.add(this.far.group);
    }
    const [stone, sun, falls] = ['bearer', 'bearer-sun', 'bearer-falls'].map((name) => this.pieces.get(name)?.geometry);
    if (stone && sun && falls) {
      this.bearer = new Bearer({ stone, sun, falls });
      this.group.add(this.bearer.group);
    }
  }

  /* Tools --------------------------------------------------------------- */

  private crystalMaterial(): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0 });
    // Lit from inside: brighter to the tip, a cold rim, slow breath.
    m.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float cRim = 1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition)));
        totalEmissiveRadiance += diffuseColor.rgb * (0.16 + 0.05 * sin(M_TIME * 0.8)) + vec3(0.7, 0.93, 1.0) * smoothstep(0.55, 1.0, cRim) * 0.42;`,
      );
    };
    m.customProgramCacheKey = () => 'aurelith-crystal-set';
    return m;
  }

  private materialOf(name: string): THREE.Material {
    if (name === 'monument-glow') return this.sunlet;
    if (name.endsWith('-glow')) return this.glow;
    if (name.startsWith('isle') || name.startsWith('pillar')) return this.cliff;
    if (name.startsWith('crystal')) return this.crystal;
    if (name.startsWith('halo')) return this.ring;
    if (/^(headland|sea-arch|sea-stack|cove-rock)/.test(name)) return this.rock;
    if (name.startsWith('seagrass')) return this.weed;
    if (name.startsWith('coral')) return this.coral;
    return this.made;
  }

  /** One standing copy, with its lit part and a collider of its own triangles. */
  stand(name: string, x: number, y: number, z: number, yaw = 0, scale = 1, solid = true): THREE.Group | null {
    const group = new THREE.Group();
    group.name = `place-${name}`;
    for (const part of [name, `${name}-glow`]) {
      const piece = this.pieces.get(part);
      if (!piece) {
        if (part === name) return null;
        continue;
      }
      const mesh = new THREE.Mesh(piece.geometry, this.materialOf(part));
      mesh.castShadow = part === name;
      mesh.receiveShadow = part === name;
      group.add(mesh);
    }
    group.position.set(x, y, z);
    group.rotation.y = yaw;
    group.scale.setScalar(scale);
    group.updateMatrixWorld(true);
    this.group.add(group);
    if (solid) this.collide(name, group.matrixWorld.clone());
    return group;
  }

  private moor(name: string, hull: Hull, mooring: Mooring): void {
    const o = this.stand(name, mooring.x, 0, mooring.z, mooring.yaw, 1, false);
    if (!o) return;
    o.rotation.order = 'YZX';
    const hullShape = this.shapeOf(name, new THREE.Matrix4());
    const collider = this.host.physics.addTrimesh(hullShape.v, hullShape.index, LAYER.STATIC);
    const pose: Pose = { x: mooring.x, y: 0, z: mooring.z, yaw: mooring.yaw, pitch: 0, roll: 0 };
    const i = this.moored.length;
    hullUniforms.uHullSize.value[i].set(hull.halfLength, hull.halfBeam, hull.gunwale, 0);
    this.moored.push({ o, hull, mooring, pose, was: { ...pose }, collider });
  }

  /** Moves the moored boats to where the water has them now. Once a moment of the shared clock. */
  float(): void {
    const t = MOOD[26];
    const dt = t - this.floated;
    if (dt === 0) return;
    this.floated = t;
    for (let i = 0; i < this.moored.length; i++) {
      const { o, hull, mooring, pose, was, collider } = this.moored[i];
      Object.assign(was, pose);
      // After a jump of the clock or a long way off, straight onto the water.
      floatStep(pose, hull, mooring, seaAt, t, dt > 0 && dt < 0.5 ? dt : 0);
      o.position.set(pose.x, pose.y, pose.z);
      o.rotation.set(pose.roll, pose.yaw, pose.pitch, 'YZX');
      o.updateMatrixWorld(true);
      collider?.setTranslation(o.position);
      collider?.setRotation(o.quaternion);
      hullUniforms.uHull.value[i].copy(o.matrixWorld).invert();
    }
  }

  /** Feet that stand in a boat go with it, from where it was before the last `float`. */
  carry(feet: THREE.Vector3): void {
    for (const b of this.moored) if (carry(b.was, b.pose, b.hull, feet)) break;
    // Each move of a boat carries only once.
    for (const b of this.moored) Object.assign(b.was, b.pose);
  }

  /** The floor of a moored boat at (x, z) not above `fromY`, or -Infinity. */
  boatFloor(x: number, z: number, fromY: number): number {
    for (let i = 0; i < this.moored.length; i++) {
      const { pose, hull } = this.moored[i];
      const spot = onBoard(pose, hull, x, z);
      if (!spot) continue;
      const y = floorAt(pose, hull, spot);
      if (y <= fromY) return y;
    }
    return -Infinity;
  }

  private collide(name: string, matrix: THREE.Matrix4): void {
    const g = this.pieces.get(name)!.geometry;
    if (!g.boundingSphere) g.computeBoundingSphere();
    const ball = _ball.copy(g.boundingSphere!).applyMatrix4(matrix);
    this.host.physics.addTrimeshLater({ x: ball.center.x, z: ball.center.z, r: ball.radius }, () => this.shapeOf(name, matrix));
  }

  private shapeOf(name: string, matrix: THREE.Matrix4): MeshShape {
    const g = this.pieces.get(name)!.geometry;
    const src = g.getAttribute('position').array as Float32Array;
    const v = new Float32Array(src.length);
    for (let i = 0; i < v.length; i += 3) _v.fromArray(src, i).applyMatrix4(matrix).toArray(v, i);
    return { v, index: g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({ length: v.length / 3 }, (_, i) => i) };
  }

  /** Many small copies in one draw: x, y, z, yaw, scale. */
  private many(name: string, at: Array<[number, number, number, number, number]>, shadow = true): void {
    if (at.length === 0) return;
    for (const part of [name, `${name}-glow`]) {
      const piece = this.pieces.get(part);
      if (!piece) continue;
      const mesh = new THREE.InstancedMesh(piece.geometry, this.materialOf(part), at.length);
      at.forEach(([x, y, z, yaw, scale], i) => mesh.setMatrixAt(i, _m.compose(_v.set(x, y, z), _q.setFromAxisAngle(_up, yaw), new THREE.Vector3(scale, scale, scale))));
      mesh.name = `places-${part}`;
      mesh.castShadow = shadow && part === name;
      mesh.receiveShadow = part === name;
      mesh.computeBoundingSphere();
      this.group.add(mesh);
    }
  }

  private lamp(x: number, y: number, z: number, reach: number, color: number, power: number): void {
    mood.lamps.push({ x, y, z, reach, color: new THREE.Color(color), power });
  }

  private lanterns(at: Array<[number, number]>, scale = 1): void {
    const g = this.host.ground;
    this.many('lantern', at.map(([x, z], i) => [x, g(x, z) - 0.03, z, i * 0.7, scale]));
    for (const [x, z] of at) {
      this.lamp(x, g(x, z) + 1.35 * scale, z, 7, 0xffb45e, 1.1);
      this.host.physics.addCylinder(x, g(x, z), z, 0.36 * scale, 2 * scale, LAYER.STATIC);
    }
  }

  /** Stepping stones along a line. */
  private paving(points: Array<[number, number]>, wide: number, seed: number, rows = 2, keep = 1, tone: number | null = null): void {
    const rnd = mulberry32(seed);
    const kinds: Array<Array<[number, number, number, number, number]>> = [[], [], []];
    const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0, z)));
    const n = Math.round(curve.getLength() / 0.72);
    for (let i = 0; i <= n; i++) {
      const p = curve.getPointAt(i / n);
      const t = curve.getTangentAt(i / n);
      for (let r = 0; r < rows; r++) {
        const side = r / (rows - 1) - 0.5;
        // Stones go missing toward the edges of a street.
        if (keep < 1 && rnd() > (Math.abs(side) > 0.4 ? keep * 0.7 : keep)) continue;
        const x = p.x - t.z * side * wide + (rnd() - 0.5) * 0.2;
        const z = p.z + t.x * side * wide + (rnd() - 0.5) * 0.2;
        kinds[Math.floor(rnd() * 3)].push([x, this.host.ground(x, z) + 0.01, z, rnd() * 6.28, 0.92 + rnd() * 0.2]);
      }
    }
    kinds.forEach((list, i) => {
      this.many(`flag-${'abc'[i]}`, list, false);
      const mesh = this.group.children[this.group.children.length - 1];
      if (tone === null || !(mesh instanceof THREE.InstancedMesh)) return;
      // Every stone its own: worn, some rosy, some slate.
      const c = new THREE.Color();
      for (let k = 0; k < list.length; k++) mesh.setColorAt(k, c.set(tone).offsetHSL((rnd() - 0.5) * 0.09, (rnd() - 0.5) * 0.14, (rnd() - 0.5) * 0.17));
    });
  }

  /* Places --------------------------------------------------------------- */

  private skyIsles(): void {
    // kind, x, y, z, yaw, scale
    const list: Array<[string, number, number, number, number, number]> = [
      ['isle-a', -94, 64, -206, 0.3, 1],
      ['isle-b', 52, 84, -196, 1.2, 1],
      ['isle-c', -36, 58, -176, 2.1, 1],
      ['isle-b', -156, 80, -140, 4.0, 0.9],
      ['isle-c', 34, 52, -160, 0.4, 0.8],
      ['isle-b', 128, 72, -58, 2.6, 1.15],
      ['isle-c', 150, 58, 44, 5.0, 1.1],
      ['isle-b', -150, 76, 12, 0.9, 1.1],
      ['isle-c', -128, 60, 112, 3.0, 1],
      ['isle-b', 38, 80, 168, 5.6, 1.05],
      ['isle-c', 74, 62, 132, 1.7, 0.9],
    ];
    for (const [name, x, y, z, yaw, scale] of list) {
      const isle = this.stand(name, x, y, z, yaw, scale);
      if (!isle) continue;
      const trees = (this.pieces.get(name)!.extras.trees as number[] | undefined) ?? [];
      for (let i = 0; i < trees.length; i += 4) {
        // Blender (x, y, z up) → here (x, z up, −y).
        _v.set(trees[i], trees[i + 2], -trees[i + 1]).applyMatrix4(isle.matrixWorld);
        this.isleTrees.push([_v.x, _v.y, _v.z, trees[i + 3] * scale]);
      }
    }
    const motes = new IsleMotes(list.map(([, x, y, z, , scale]) => ({ x, y, z, scale })));
    this.overlay.push(motes.mesh);
    waterScene.add(motes.mesh);
    // Isles far out, rank behind rank: out of reach, seen only from above the clouds.
    const rnd = mulberry32(640);
    const far: Record<string, Array<[number, number, number, number, number]>> = { 'isle-a': [], 'isle-b': [], 'isle-c': [] };
    for (let i = 0; i < 22; i++) {
      const a = ((i + rnd() * 0.7) / 22) * Math.PI * 2;
      const r = 330 + rnd() * 330;
      far[`isle-${'bcbca'[i % 5]}`].push([Math.cos(a) * r, 30 + rnd() * 62 + (i % 4 === 0 ? 45 : 0), Math.sin(a) * r, rnd() * 6.28, 1.3 + rnd() * 1.7]);
    }
    for (const [name, at] of Object.entries(far)) {
      const from = this.group.children.length;
      this.many(name, at, false);
      this.farIsles.push(...this.group.children.slice(from));
    }
    const top = Number(this.pieces.get('isle-a')?.extras.top ?? 2);
    this.stand('tower', -92, 64 + top - 0.8, -212, 0.6);
    const falls: THREE.BufferGeometry[] = [];
    const surf = ISLE_POOL.level;
    falls.push(ribbon(-104, 64.6, -182.6, 63.4 - surf, 4, [-0.12, 1], 5.5));
    falls.push(ribbon(-83, 64.2, -183.6, 63 - surf, 2, [0.2, 1], 4.5));
    falls.push(ribbon(50, 84.6, -184.4, 82, 2.2, [0, 1], 3));
    for (const g of falls) {
      const mesh = new THREE.Mesh(g, this.fallMaterial());
      mesh.name = 'isle-fall';
      mesh.renderOrder = 3;
      this.overlay.push(mesh);
      waterScene.add(mesh);
    }
  }

  private fallCache: THREE.ShaderMaterial | null = null;

  fallMaterial(): THREE.ShaderMaterial {
    return (this.fallCache ??= new THREE.ShaderMaterial({
      name: 'isle-fall',
      uniforms: this.fallUniforms,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vP;
        void main() {
          vUv = uv;
          vP = position;
          gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${MOOD_GLSL}
        ${OVERLAY_GLSL}
        uniform float uTime;
        varying vec2 vUv;
        varying vec3 vP;
        float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float vnoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        void main() {
          if (overlayHidden()) discard;
          float a = vnoise(vec2(vUv.x * 9.0, vUv.y * 0.085 - uTime * 0.62));
          float b = vnoise(vec2(vUv.x * 26.0, vUv.y * 0.2 - uTime * 1.35 + 4.0));
          float s = smoothstep(0.38, 0.62, a * 0.65 + b * 0.35);
          vec3 light = mix(M_SHADE * 1.1, M_SUN, 0.75);
          vec3 col = mix(mix(M_SKY, vec3(0.75, 0.93, 1.0), 0.55), vec3(1.0), s) * light;
          vec3 ray = vP - cameraPosition;
          vec4 air = moodHaze(ray, cameraPosition.y);
          col = mix(col, air.rgb, air.a);
          float edge = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
          // It frays into mist on its long way down.
          float fray = smoothstep(82.0, 30.0, vUv.y * (0.75 + 0.5 * a));
          gl_FragColor = vec4(col, edge * (0.6 + s * 0.4) * mix(0.25, 1.0, fray));
        }`,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
      toneMapped: false,
    }));
  }

  private glasswater(): void {
    const g = this.host.ground;
    const s = PLACE_SITES.shrine;
    // Laid out in the first world's metres.
    const { x: ox, z: oz } = MOVED.glasswater;
    const here = (at: Array<[number, number]>): Array<[number, number]> => at.map(([x, z]) => [x + ox, z + oz]);
    const torii = (x: number, z: number, y: number | null, down: number, yaw: number, scale: number): void => void this.stand('torii', x + ox, (y ?? g(x + ox, z + oz)) - down, z + oz, yaw, scale);
    this.stand('shrine', s.x, g(s.x, s.z) - 0.35, s.z - 1.5, 0.06, 0.92);
    for (const dx of [-3, 0, 3]) this.lamp(s.x + dx, g(s.x, s.z) + 2.4, s.z + 3.2, 8, 0xffb45e, 0.9);
    // The great gate stands in the water, the causeway runs through it.
    torii(-41.2, -165, LAKE.level, 0.75, 0.17, 1.55);
    torii(-37.8, -143.6, null, 0.1, 0.35, 1.05);
    torii(-44.6, -183.2, null, 0.05, 0.12, 0.95);
    this.lanterns(here([[-40.6, -141.6], [-35.4, -142.8], [-46.6, -138.2], [-43.4, -134.6], [-55.2, -131.6], [-52.6, -127.8], [-47.6, -184.6], [-41.8, -184.2], [-50.8, -187.4], [-39.6, -187.6]]));
    this.paving(here([[-63, -126], [-57, -130.4], [-52, -134], [-46, -138], [-41.6, -141], [-38.4, -144.4]]), 1.05, 5);
    this.paving(here([[-44.3, -182], [-45, -185], [-45.8, -188]]), 1.05, 6);
  }

  private steppe(): void {
    const g = this.host.ground;
    const site = PLACE_SITES.ring;
    // Its face looks back over the mere.
    const yaw = Math.atan2(MERE.x - site.x, MERE.z - site.z);
    const y = g(site.x, site.z) - 0.15;
    const ring = this.stand('ring', site.x, y, site.z, yaw);
    const portal = this.pieces.get('ring')?.extras.portal as number[] | undefined;
    if (ring && portal) {
      const disc = new THREE.Mesh(new THREE.CircleGeometry(portal[3], 72), this.portalMaterial());
      disc.position.set(0, portal[2], 0);
      disc.name = 'hollow-ring-veil';
      ring.add(disc);
      const breath = new RingBreath(new THREE.Vector3(site.x, y + portal[2], site.z), yaw, portal[3]);
      this.overlay.push(breath.mesh);
      this.lamp(site.x + Math.sin(yaw) * 3, y + portal[2], site.z + Math.cos(yaw) * 3, 24, 0x4de8ff, 1.5);
    }
    const rnd = mulberry32(91);
    const kinds: Array<Array<[number, number, number, number, number]>> = [[], [], []];
    const put = (x: number, z: number, scale: number): void => {
      const h = Math.max(g(x, z), MERE.level - 0.3) - 0.1;
      kinds[Math.floor(rnd() * 3)].push([x, h, z, rnd() * 6.28, scale]);
      this.lamp(x, h + 1.4 * scale, z, 5 + 4 * scale, 0x4de8ff, 0.75);
      if (scale > 0.7) this.host.physics.addCylinder(x, h, z, 0.7 * scale, 2.6 * scale, LAYER.STATIC);
    };
    for (let i = 0; i < 17; i++) {
      const a = (i / 17) * Math.PI * 2 + rnd() * 0.25;
      const r = MERE.radius * (0.96 + rnd() * 0.24);
      const x = MERE.x + Math.cos(a) * r * MERE.squash;
      const z = MERE.z + (Math.sin(a) * r) / MERE.squash;
      if (Math.hypot(x - site.x, z - site.z) > 9) put(x, z, 0.6 + rnd() * 1.1);
    }
    // A trail of them from the road, so the mere is found.
    for (const [x, z, k] of [[180, -30, 0.7], [186, -42, 1], [193, -40, 0.6], [196, -52, 1.3], [174, -10, 0.55], [205, -34, 0.8], [168, -28, 0.9], [150, 6, 0.6]] as const) put(x + MOVED.steppe.x, z + MOVED.steppe.z, k);
    kinds.forEach((list, i) => this.many(`crystal-${'abc'[i]}`, list));
    const ice: Array<Array<[number, number, number, number, number]>> = [[], [], []];
    for (let i = 0; i < 60; i++) {
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd()) * MERE.radius * 0.95;
      const x = MERE.x + Math.cos(a) * r * MERE.squash;
      const z = MERE.z + (Math.sin(a) * r) / MERE.squash;
      if (g(x, z) > MERE.level - 0.35 || ice.flat().some((p) => Math.hypot(p[0] - x, p[2] - z) < 1.9 * p[4])) continue;
      ice[i % 3].push([x, MERE.level, z, rnd() * 6.28, 0.6 + rnd() * 1.1]);
    }
    ice.forEach((list, i) => this.many(`ice-${'abc'[i]}`, list, false));
  }

  private portalMaterial(): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      name: 'hollow-ring',
      uniforms: this.fallUniforms,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform float uTime;
        varying vec2 vUv;
        float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float vnoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        void main() {
          float r = length(vUv);
          float turn = uTime * 0.3 + (1.0 - r) * (2.6 + 0.5 * sin(uTime * 0.7));
          vec2 p = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * vUv;
          float arms = atan(p.y, p.x) * 3.0 + log(r + 0.08) * 5.0;
          float n = vnoise(vec2(sin(arms), cos(arms)) * r * 2.2 + 3.0) * 0.6 + vnoise(p * 6.0 + 9.0) * 0.25 + vnoise(p * 13.0) * 0.15;
          float k = smoothstep(0.34, 0.66, n);
          vec3 col = mix(vec3(0.01, 0.07, 0.4), vec3(0.04, 0.72, 0.66), k);
          col = mix(col, vec3(0.78, 1.0, 0.96), max(smoothstep(0.62, 0.78, n) * 0.7, smoothstep(0.3, 0.0, r)));
          col += vec3(0.2, 0.9, 1.0) * smoothstep(0.86, 1.0, r) * 0.9;
          gl_FragColor = vec4(col * (1.15 + 0.25 * sin(uTime * 0.7)), 0.62 + k * 0.32);
        }`,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
  }

  private whisperwood(): void {
    const g = this.host.ground;
    const b = PLACE_SITES.redBridge;
    // Square to the brook where the wood path ends.
    const i = GLOW_BROOK.reduce((best, n, k) => (Math.hypot(n.x - b.x, n.z - b.z) < Math.hypot(GLOW_BROOK[best].x - b.x, GLOW_BROOK[best].z - b.z) ? k : best), 0);
    const [a, c] = [GLOW_BROOK[i - 1], GLOW_BROOK[i + 1]];
    const across = Math.atan2(c.x - a.x, c.z - a.z);
    const bank = Math.max(g(b.x + Math.cos(across) * 3.6, b.z - Math.sin(across) * 3.6), g(b.x - Math.cos(across) * 3.6, b.z + Math.sin(across) * 3.6));
    this.stand('bridge', b.x, Math.max(bank, GLOW_BROOK[i].level + 0.35), b.z, across, 1.12);
    this.lanterns([[2.6, -5.4], [-1.6, -6.6], [1.8, 6.6], [-2.6, 5.6]].map(([x, z]): [number, number] => [b.x + x, b.z + z]), 0.9);
  }

  /** Hanging lights under the great trees: call once the forest stands. */
  hang(giants: ReadonlyArray<{ x: number; y: number; z: number; scale: number }>): void {
    const rnd = mulberry32(415);
    const at: Array<[number, number, number, number, number]> = [];
    for (const t of giants) {
      for (let i = 0; i < 9; i++) {
        const a = rnd() * Math.PI * 2;
        const r = (2.5 + rnd() * 4.5) * t.scale;
        at.push([t.x + Math.cos(a) * r, t.y + (9.4 + rnd() * 1.6) * t.scale, t.z + Math.sin(a) * r, rnd() * 6, 0.7 + rnd() * 0.6]);
      }
    }
    this.many('vine', at, false);
  }

  private emberwick(): void {
    const g = this.host.ground;
    const { x: ex, z: ez } = EMBERWICK;
    const light = (this.pieces.get('lamp')?.extras.light as number[] | undefined) ?? [0.72, 0, 2.3];
    const posts: Array<[number, number, number]> = [
      [-9, -3.4, 0.2], [9.4, -3.6, 3.2], [-9.6, 4.2, 0.1], [10.6, 4.8, 3.0], [-21, 3.6, 1.6], [21.5, -4.2, 4.6], [-28.5, -3.8, 4.8], [31, 4.4, 1.5], [-3.4, -9.2, 0.8], [4.6, 9.6, 3.9],
    ];
    this.many('lamp', posts.map(([x, z, yaw]) => [ex + x, g(ex + x, ez + z), ez + z, yaw, 1.08]));
    const heads: THREE.Vector3[] = [];
    for (const [x, z, yaw] of posts) {
      const h = new THREE.Vector3(ex + x + Math.cos(yaw) * light[0] * 1.08, g(ex + x, ez + z) + light[2] * 1.08, ez + z - Math.sin(yaw) * light[0] * 1.08);
      heads.push(h);
      this.lamp(h.x, h.y, h.z, 11, 0xffb868, 1.15);
    }
    // String lights from lamp to lamp over the square.
    const top = (i: number): THREE.Vector3 => new THREE.Vector3(ex + posts[i][0], g(ex + posts[i][0], ez + posts[i][1]) + 2.95, ez + posts[i][1]);
    const pairs: Array<[number, number, number]> = [[0, 8, 0.5], [8, 1, 0.9], [2, 9, 1.1], [9, 3, 0.5], [0, 2, 0.6], [1, 3, 0.7], [0, 6, 1.4], [2, 4, 0.9], [1, 5, 1.0], [3, 7, 1.4]];
    const bulbs: THREE.Matrix4[] = [];
    const cord: number[] = [];
    for (const [i, j, sag] of pairs) {
      const [a, b] = [top(i), top(j)];
      const n = Math.max(8, Math.round(a.distanceTo(b) / 0.62));
      let last: THREE.Vector3 | null = null;
      for (let k = 0; k <= n; k++) {
        const t = k / n;
        const p = a.clone().lerp(b, t);
        p.y -= sag * 4 * t * (1 - t);
        if (last) cord.push(last.x, last.y, last.z, p.x, p.y, p.z);
        last = p;
        if (k > 0 && k < n) bulbs.push(new THREE.Matrix4().makeTranslation(p.x, p.y - 0.1, p.z));
        if (k > 0 && k % 7 === 3) this.lamp(p.x, p.y - 0.1, p.z, 6, 0xffc07a, 0.5);
      }
    }
    const lines = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(cord, 3)), new THREE.LineBasicMaterial({ color: 0x3a2530 }));
    lines.name = 'string-lights-cord';
    this.group.add(lines);
    const bulb = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.085, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.75, 0.8), toneMapped: false }), bulbs.length);
    bulbs.forEach((m, i) => bulb.setMatrixAt(i, m));
    bulb.name = 'string-lights';
    bulb.computeBoundingSphere();
    this.group.add(bulb);
    const rnd = mulberry32(77);
    const pumpkins: Array<Array<[number, number, number, number, number]>> = [[], []];
    for (const [x, z] of [[-24, -6.4], [-13.6, -7.4], [-22.5, 7.6], [-10.4, 8.4], [2.2, 10.6], [14.6, 9.4], [25, 8.6], [-3.8, -10.4], [5.4, -10.6], [-7.6, -4.6], [7.6, 7.2], [23.6, -8]] as const) {
      const n = 2 + Math.floor(rnd() * 2);
      for (let i = 0; i < n; i++) {
        const px = ex + x + (rnd() - 0.5) * 1.5;
        const pz = ez + z + (rnd() - 0.5) * 1.1;
        pumpkins[Math.floor(rnd() * 2)].push([px, g(px, pz) - 0.03, pz, rnd() * 6, 0.75 + rnd() * 0.5]);
      }
    }
    this.many('pumpkin', pumpkins[0]);
    this.many('pumpkin-b', pumpkins[1]);
    this.paving([[-34, 0], [-22, 0.4], [-10, -0.3], [-2.6, 0]].map(([x, z]) => [ex + x, ez + z] as [number, number]), 2.7, 8, 5, 0.9, STREET_STONE);
    this.paving([[2.6, 0], [12, 0.4], [24, -0.3], [36, 0.2]].map(([x, z]) => [ex + x, ez + z] as [number, number]), 2.7, 9, 5, 0.9, STREET_STONE);
    // Round the well.
    this.paving(Array.from({ length: 13 }, (_, i): [number, number] => [ex + Math.cos((i * Math.PI) / 6) * 2.5, ez + Math.sin((i * Math.PI) / 6) * 2.5]), 1.5, 10, 3, 0.92, STREET_STONE);
    // A path to every door, and what stands in the yards.
    YARD_PATHS.forEach((line, i) => this.paving(line.map(([x, z]): [number, number] => [ex + x, ez + z]), 0.62, 30 + i, 2, 0.88, STREET_STONE));
    for (const [name, at] of Object.entries(YARD_THINGS)) {
      const spots = at.map(([x, z, yaw]): [number, number, number, number, number] => [ex + x, g(ex + x, ez + z) - 0.02, ez + z, yaw, 1]);
      this.many(name, spots);
      if (name === 'laundry') this.many('laundry-cloth', spots);
      if (name === 'hay') for (const [x, y, z] of spots) this.host.physics.addCylinder(x, y, z, 0.95, 1.35, LAYER.STATIC);
    }
  }

  /** #233: the monument on the stone circle, and the lamps of the town. */
  private lastlight(): void {
    const g = this.host.ground;
    const y = g(TOWN.x, TOWN.z);
    this.stand('monument', TOWN.x, y, TOWN.z);
    this.lamp(TOWN.x, y + 4.2, TOWN.z, 16, 0xffbf6a, 1.5);
    const light = (this.pieces.get('lamp')?.extras.light as number[] | undefined) ?? [0.72, 0, 2.3];
    const k = 1.15;
    this.many('lamp', TOWN_LAMPS.map(([x, z, yaw]) => [TOWN.x + x, g(TOWN.x + x, TOWN.z + z), TOWN.z + z, yaw, k]));
    if (this.pieces.has('flag-a')) this.paving(HOME_WAY.map(([x, z]) => { const at = homeToWorld(x, z); return [at.x, at.z]; }), 1.1, 236, 2, 0.92);
    for (const [x, z, yaw] of TOWN_LAMPS) this.lamp(TOWN.x + x + Math.cos(yaw) * light[0] * k, g(TOWN.x + x, TOWN.z + z) + light[2] * k, TOWN.z + z - Math.sin(yaw) * light[0] * k, 11, 0xffb868, 1.1);
  }

  /** The great golden tree: its rope, its lanterns, the ring of stone lights round its knoll. */
  private elder(): void {
    const g = this.host.ground;
    const { x, z } = TREE_POS;
    const y = g(x, z);
    this.many('rope', [[x + 0.47, y + 2.7, z - 0.78, 0.4, 1]]);
    const rnd = mulberry32(52);
    const hung: Array<Array<[number, number, number, number, number]>> = [[], []];
    for (let i = 0; i < 20; i++) {
      const a = i * 2.4 + rnd() * 0.5;
      const r = 5 + 6.6 * Math.sqrt((i + 0.5) / 20);
      const at: [number, number, number, number, number] = [x + Math.cos(a) * r, y + 11.4 + rnd() * 1.6, z + Math.sin(a) * r, rnd() * 6, 1.05 + rnd() * 0.4];
      hung[i % 2].push(at);
      if (i % 3 === 0) this.lamp(at[0], at[1] - 3, at[2], 9, 0xffc26e, 1.3);
    }
    this.many('hanglamp-a', hung[0], false);
    this.many('hanglamp-b', hung[1], false);
    this.lanterns(Array.from({ length: 6 }, (_, i): [number, number] => [x + Math.cos(i * 1.047 + 0.4) * 9.4, z + Math.sin(i * 1.047 + 0.4) * 9.4]), 0.85);
  }

  /** What stands above the clouds. */
  private heights(): void {
    const spots: Array<[string, number, number, number, number]> = [
      ['pagoda', 66, -98, 0.4, 1.15],
      ['pavilion', 22, -92, 0.1, 1],
      ['pagoda', -58, -90, 0.9, 0.95],
      ['pavilion', -100, 30, 1.2, 1.05],
      ['pavilion', -74, 86, 0.6, 0.95],
      ['pagoda', -8, 94, 0.2, 0.95],
      ['pavilion', 95, 30, 0.5, 0.95],
    ];
    for (const [name, x, z, yaw, scale] of spots) {
      let y = this.host.top(x, z);
      // The lowest of its corners, sunk a little: no foot hangs in the air.
      for (const [dx, dz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) y = Math.min(y, Math.max(this.host.top(x + dx, z + dz), y - 2.4));
      if (y < 26) continue;
      this.stand(name, x, y - 0.35, z, yaw, scale);
      const lamps = (this.pieces.get(name)?.extras.lamps as number[] | undefined) ?? [];
      for (let i = 0; i < lamps.length; i += 6) {
        const c = Math.cos(yaw);
        const s = Math.sin(yaw);
        const [px, pz] = [lamps[i], -lamps[i + 1]];
        this.lamp(x + (px * c + pz * s) * scale, y + lamps[i + 2] * scale, z + (-px * s + pz * c) * scale, 7, 0xffb45e, 0.9);
      }
    }
  }

  /** The Long Beach (#136): pier and boats, the lighthouse, what the tide leaves. */
  private seaside(): void {
    const g = this.host.ground;
    this.stand('pier', PIER.x, PIER.deck, PIER.z);
    this.lampsOf('pier', PIER.x, PIER.deck, PIER.z, 0, 1, 9);
    const { x, z } = LIGHTHOUSE;
    const foot = g(x, z);
    this.stand('lighthouse', x, foot, z, -2.2);
    this.lamp(x, foot + Number(this.pieces.get('lighthouse')?.extras.light ?? 22), z, 34, 0xffe2a0, 2);
    const boat = (name: string, bx: number, bz: number, yaw: number, sails: number): void => {
      const o = this.stand(name, bx, 0, bz, yaw, 1, false);
      if (o) this.boats.push({ o, x: bx, z: bz, yaw, sails });
    };
    const head = PIER.z + PIER.length;
    // Out where the bed leaves water under its keel.
    this.moor('sailboat', SAILBOAT, { x: PIER.x + 6.4, z: head + 1.5, yaw: 1.72, rope: 0.3 });
    this.moor('rowboat', ROWBOAT, { x: PIER.x - 5.6, z: head + 1.5, yaw: 0.5, rope: 0.22 });
    // Onto the water at once: their hulls must not stand where they were made.
    this.float();
    for (const [bx, bz, yaw, r] of [[-120, 1120, 0.4, 120], [330, 1210, 2.6, 150], [-420, 1230, 4.4, 130]] as const) boat('sailboat', bx, bz, yaw, r);
    const shoreAt = (px: number, d: number): number => {
      let pz = PIER.z - 140;
      while (inland(px, pz) > d && pz < 1100) pz += 0.7;
      return pz;
    };
    // One boat is drawn up on the sand.
    const row = shoreAt(PIER.x - 34, 13);
    this.stand('rowboat', PIER.x - 34, g(PIER.x - 34, row) + 0.22, row, 1.2);
    const rnd = mulberry32(1360);
    const left: Record<string, Array<[number, number, number, number, number]>> = { 'shell-a': [], 'shell-b': [], 'shell-c': [], starfish: [], 'driftwood-a': [], 'driftwood-b': [] };
    const names = ['shell-a', 'shell-b', 'shell-c', 'shell-a', 'shell-b', 'starfish'];
    for (let i = 0; i < 420; i++) {
      // Thick near the pier, thinner along the coast.
      const px = PIER.x + (rnd() - 0.5) * 2 * (30 + 480 * rnd() ** 2);
      const pz = shoreAt(px, 1.5 + 17 * rnd() ** 1.7);
      left[names[Math.floor(rnd() * 6)]].push([px, g(px, pz) + 0.005, pz, rnd() * 6.28, 0.6 + rnd() * 0.7]);
    }
    for (let i = 0; i < 26; i++) {
      const px = PIER.x + (rnd() - 0.5) * 1000;
      if (Math.abs(px - PIER.x) < 9) continue;
      const pz = shoreAt(px, 9 + rnd() * 16);
      left[`driftwood-${'ab'[i % 2]}`].push([px, g(px, pz) - 0.03, pz, rnd() * 6.28, 0.7 + rnd() * 0.8]);
    }
    for (const [name, at] of Object.entries(left)) this.many(name, at, name.startsWith('drift'));
  }

  /** The Fallen Halo (#153): a ring of the old sun's machinery, drowned in a bay under sandstone. */
  private cove(): void {
    if (!this.pieces.has('halo')) return;
    const g = this.host.ground;
    const bed = (x: number, z: number): number => Math.min(g(x, z), 0);
    const shore = (x: number): number => {
      let z = 790;
      while (inland(x, z) > 0 && z < 1000) z += 0.5;
      return z;
    };
    const { x, yaw: turn } = COVE;
    const edge = shore(x);
    this.stand('halo', x, bed(x, edge + 15) + 0.2, edge + 15, turn);
    this.lamp(x, 3, edge + 13, 26, 0x7ff5e0, 1.1);
    this.stand('halo-shard', x - 34, g(x - 34, shore(x - 34) - 9) - 0.35, shore(x - 34) - 9, 0.5);
    this.stand('headland', x + 52, g(x + 52, shore(x + 52) - 14), shore(x + 52) - 10, 0.16);
    const out = shore(x + 34);
    this.stand('sea-arch', x + 36, bed(x + 36, out + 30), out + 30, 0.5);
    for (const [dx, dz, s, yaw] of [[54, 46, 1, 0], [66, 62, 0.72, 1.9], [44, 64, 0.5, 3.1]] as const) this.stand('sea-stack', x + dx, bed(x + dx, out + dz), out + dz, yaw, s);
    // Fallen stone: thick under the cliff, a few in the surf.
    const rnd = mulberry32(1530);
    const rocks: Array<Array<[number, number, number, number, number]>> = [[], [], []];
    const rock = (kind: number, px: number, pz: number, s: number): void => {
      const y = g(px, pz) - 0.28 * s;
      const yaw = rnd() * 6.28;
      rocks[kind].push([px, y, pz, yaw, s]);
      if (kind === 2 || s < 0.6) return;
      _m.compose(_v.set(px, y, pz), _q.setFromAxisAngle(_up, yaw), new THREE.Vector3(s, s, s));
      this.collide(`cove-rock-${'abc'[kind]}`, _m.clone());
    };
    for (let i = 0; i < 74; i++) {
      const px = x + 40 - 34 * rnd() ** 1.6 + rnd() * 4;
      const pz = shore(px) - 13 + rnd() * 30;
      if (Math.hypot(px - x, pz - edge - 15) < 15) continue;
      rock(i % 9 === 0 ? 0 : i % 3 === 0 ? 1 : 2, px, pz, 0.5 + rnd() * 1.1);
    }
    for (const [dx, dz, k, s] of [[-19, 4, 0, 1.15], [-22, 7, 1, 1.3], [-16, 8, 2, 1.4], [-24, 1, 2, 1.1], [15, 2, 0, 0.9], [-46, -6, 1, 1.1], [-49, -4, 2, 1.3]] as const) rock(k, x + dx, edge + dz, s);
    rocks.forEach((list, i) => this.many(`cove-rock-${'abc'[i]}`, list));
    // Under the clear water: coral on the stones' lee, meadows of sea grass.
    const life: Record<string, Array<[number, number, number, number, number]>> = { 'coral-a': [], 'coral-b': [], 'coral-c': [], 'seagrass-a': [], 'seagrass-b': [] };
    const names = Object.keys(life);
    for (let i = 0; i < 760; i++) {
      const px = x - 78 + rnd() * 140;
      const pz = shore(px) + 9 + rnd() ** 1.3 * 46;
      const y = g(px, pz);
      if (y > -0.75) continue;
      // In drifts, each of one kind.
      const drift = Math.sin(px * 0.16 + 1.3) + Math.sin(pz * 0.21 + px * 0.05) + rnd() * 0.7;
      if (drift < 0.35) continue;
      const kind = drift > 1.55 ? Math.floor(rnd() * 3) : 3 + (Math.sin(px * 0.09) > 0 ? 1 : 0);
      const s = (0.7 + rnd() * 0.9) * Math.min(1, -y / 1.3);
      life[names[kind]].push([px, y - 0.04, pz, rnd() * 6.28, s]);
    }
    for (const [name, at] of Object.entries(life)) this.many(name, at, false);
  }

  /** Where the road comes out above the clouds: columns of rock with maples on top, the sky temple. */
  private peaks(): void {
    const g = this.host.ground;
    const rnd = mulberry32(808);
    const by: Array<Array<[number, number, number, number, number]>> = [[], [], []];
    PILLARS.forEach((p, i) => {
      const y = g(p.x, p.z) - 3;
      by[p.kind].push([p.x, y, p.z, p.yaw, p.scale]);
      const name = `pillar-${'abc'[p.kind]}`;
      if (!this.pieces.has(name)) return;
      _m.compose(_v.set(p.x, y, p.z), _q.setFromAxisAngle(_up, p.yaw), new THREE.Vector3(p.scale, p.scale, p.scale));
      this.collide(name, _m.clone());
      const crown = this.crownOf(name);
      const own = i % 6 === 2 ? 1 : 0;
      if (own) this.stand('pavilion', p.x, y + crown(0, 0) * p.scale - 0.4, p.z, p.yaw, 0.9);
      const n = 3 + Math.floor(rnd() * 4);
      for (let k = 0; k < n; k++) {
        const a = (k / n) * 6.28 + rnd();
        const r = (own ? 0.5 : 0.18 + 0.34 * rnd()) * p.r;
        const [dx, dz] = [Math.cos(a) * r, Math.sin(a) * r];
        // Back into the piece's own turn.
        const c = Math.cos(p.yaw);
        const s = Math.sin(p.yaw);
        const top = crown((dx * c - dz * s) / p.scale, (dx * s + dz * c) / p.scale);
        this.isleTrees.push([p.x + dx, y + top * p.scale - 0.3, p.z + dz, 0.55 + rnd() * 0.45, 1]);
      }
    });
    by.forEach((list, i) => this.many(`pillar-${'abc'[i]}`, list));
    const t = SKY_TEMPLE;
    const y = g(t.x, t.z) - 0.3;
    this.stand('pagoda', t.x, y, t.z, 1.1, 1.9);
    this.lampsOf('pagoda', t.x, y, t.z, 1.1, 1.9, 12);
    this.stand('torii', -752, g(-752, -747) - 0.1, -747, 1.12, 1.4);
    this.lanterns([[-700, -716], [-694, -728], [-722, -728], [-716, -739], [-764, -743], [-758, -757], [-786, -748], [-778, -768]]);
  }

  /** Height of a piece's surface over a point of its own, from its corners near by. */
  private crownOf(name: string): (x: number, z: number) => number {
    const p = this.pieces.get(name)!.geometry.getAttribute('position');
    return (x, z) => {
      let best = -Infinity;
      let sum = 0;
      let n = 0;
      for (let i = 0; i < p.count; i++) {
        const d = Math.hypot(p.getX(i) - x, p.getZ(i) - z);
        if (d > 3.2) continue;
        const h = p.getY(i);
        if (h > best + 3) {
          best = h;
          sum = n = 0;
        }
        if (h < best - 3) continue;
        best = Math.max(best, h);
        const w = 1 / (0.2 + d * d);
        sum += h * w;
        n += w;
      }
      return n > 0 ? sum / n : (this.pieces.get(name)!.geometry.boundingBox?.max.y ?? 0) - 2;
    };
  }

  private lampsOf(name: string, x: number, y: number, z: number, yaw: number, scale: number, reach: number): void {
    const lamps = (this.pieces.get(name)?.extras.lamps as number[] | undefined) ?? [];
    const step = name === 'pier' ? 3 : 6;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    for (let i = 0; i + 2 < lamps.length; i += step) this.lamp(x + (lamps[i] * c - lamps[i + 1] * s) * scale, y + lamps[i + 2] * scale, z + (-lamps[i] * s - lamps[i + 1] * c) * scale, reach, 0xffb45e, 0.9);
  }

  /** Chimneys of Emberwick, from its houses. */
  smoke(chimneys: ReadonlyArray<{ x: number; y: number; z: number }>): void {
    const smoke = new ChimneySmoke(chimneys);
    this.overlay.push(smoke.mesh);
    waterScene.add(smoke.mesh);
  }

  update(eye: THREE.Vector3, valley: boolean): void {
    for (const o of this.overlay) o.visible = valley;
    if (valley && eye.z > 200) {
      const t = this.host.wind.uTime.value;
      this.boats.forEach(({ o, x, z, yaw, sails }, i) => {
        // The ones out at sea go round slowly in wide rings.
        const a = yaw + (t * 1.6) / sails;
        o.position.set(x + Math.cos(a) * sails, 0.05 + 0.09 * Math.sin(t * 0.9 + i * 2), z + Math.sin(a) * sails * 0.5);
        o.rotation.set(0.035 * Math.sin(t * 0.8 + i), -Math.atan2(Math.cos(a) * 0.5, -Math.sin(a)), 0.05 * Math.sin(t * 0.67 + i * 3));
      });
      this.float();
    }
    this.far?.update(eye);
    this.bearer?.update(eye);
    this.sea.update(eye, valley);
    this.towers.update(eye, valley);
    // The sea of clouds closes over them on the way down.
    const high = valley && eye.y > CLOUD_SEA.level + 5 && kingdomAir(eye.x, eye.z) < 0.5;
    for (const o of this.farIsles) o.visible = high;
  }
}

const STREET_STONE = 0xb7a6ac;

/** What of a piece hangs, and from which height: lantern heads, banners, washing. */
const HANGS: Record<string, (x: number, y: number, z: number) => [number, number, number] | null> = {
  lamp: (x, y) => (x > 0.42 && y < 2.72 && y > 1.9 ? [2.73, 1, 0] : null),
  'lantern-0': (x, y) => (y > 1 && y < 2.53 && x > 0.24 ? [2.54, 1, 0] : y > 1.25 && y < 2.53 && x < -0.1 ? [2.54, 0.7, 1.4] : null),
  'laundry-cloth': (x) => [1.98, 0.9, x * 1.6],
  vine: () => [0, 0.5, 0],
  'hanglamp-a': () => [0, 0.55, 0],
  'hanglamp-b': () => [0, 0.8, 0],
};

/** A ribbon of falling water; uv.y runs down in metres. */
function ribbon(x: number, y: number, z: number, drop: number, wide: number, out: [number, number], throw_: number): THREE.BufferGeometry {
  const n = 8;
  const m = 40;
  const l = Math.hypot(out[0], out[1]);
  const [ox, oz] = [out[0] / l, out[1] / l];
  const pos: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (let j = 0; j <= m; j++) {
    const t = j / m;
    for (let i = 0; i <= n; i++) {
      const u = i / n - 0.5;
      const w = wide * (1 + 0.55 * t);
      const f = throw_ * Math.sqrt(t) + Math.sin(i * 1.7 + t * 5) * 0.12;
      pos.push(x - oz * u * w + ox * f, y - drop * t ** 1.15 + 0.2 * (1 - 4 * u * u) * (1 - t), z + ox * u * w + oz * f);
      uv.push(i / n, t * drop);
      if (i < n && j < m) {
        const a = j * (n + 1) + i;
        index.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeBoundingSphere();
  return g;
}
