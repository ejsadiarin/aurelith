/**
 * The modelled weapons in the heroes' hands (#152): `public/assets/models/weapons`
 * (built by `scripts/assets/build-weapons.ts`) in the frames of `Gear.ts`, so only
 * the visuals of a weapon group change and grips, focus, tips and carry stay.
 *
 * A weapon is one vertex-coloured mesh; `aForge` says per vertex how much it
 * shines (steel, gold) and glows, so one cel material draws all nine. Cloth hangs
 * on a small pendulum and crystals bob, each a mesh of its own.
 */
import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { AssetLoader } from '../../../assets/AssetLoader';
import type { NamedFamily, NamedSteel } from './NamedBlade';
import { WEAPON_FAMILIES, type WeaponFamily } from '../../../game/builds';

/** Shine and glow by the material's name in the GLB. */
const FINISH: Readonly<Record<string, readonly [shine: number, glow: number]>> = {
  steel: [1, 0],
  gold: [0.72, 0],
  dark: [0.3, 0],
  ivory: [0.22, 0],
  grip: [0, 0],
  accent: [0, 0],
  glow: [0, 1],
};

/** GLSL for a material that wears `aForge`; the rig's own shader supplies the light. */
export const FORGE = {
  vertexHead: 'attribute vec2 aForge;\nvarying vec4 vForge;\n',
  vertexMain: 'vForge = vec4( aForge, position.xy );',
  fragmentHead: 'varying vec4 vForge;\nuniform float uForge;\n',
  /** `col` is the lit colour, `normal` and `forgeV` (to the eye) are in view space. */
  fragment: /* glsl */ `
    vec3 forgeR = normalize( reflect( - forgeV, normal ) * mat3( viewMatrix ) );
    // A painted sky in the metal: pale above, a dark horizon, and two hard bands that slide along the blade.
    float forgeH = forgeR.y + 0.2 * sin( vForge.w * 11.0 + vForge.z * 16.0 );
    float forgeSky = smoothstep( -0.12, 0.02, forgeH );
    float forgeBand = smoothstep( 0.3, 0.34, forgeH ) * smoothstep( 0.66, 0.62, forgeH ) + 0.6 * smoothstep( 0.74, 0.77, forgeH ) * smoothstep( 0.88, 0.85, forgeH );
    // The sun runs along it as a streak; a flat blade never goes white from end to end.
    float forgeSun = smoothstep( 0.8, 0.9, dot( forgeR, M_SUN_DIR ) ) * smoothstep( 0.15, 0.35, sin( vForge.w * 13.0 + vForge.z * 22.0 + forgeR.x * 9.0 ) );
    vec3 forgeC = diffuseColor.rgb;
    vec3 forgeM = col * mix( 0.5, 0.84, forgeSky ) + ( forgeC * 0.8 + 0.06 ) * ( M_SUN * 0.4 + 0.14 ) * ( 0.8 * forgeBand + 0.75 * forgeSun );
    col = mix( col, forgeM, vForge.x );
    // Light of its own, whiter where it faces the eye.
    float forgeFace = abs( dot( normal, forgeV ) );
    col = mix( col, ( pow( forgeC, vec3( 1.2 ) ) * 1.35 + 0.06 * forgeFace ) * uForge, vForge.y );`,
} as const;

/** What a rig draws its weapons with. */
export interface WeaponLook {
  surface: THREE.Material;
  /** The ink hull, on the rigs that draw one. */
  outline?: THREE.Material;
  /** How bright the glowing parts are (`uForge`). */
  glow: { value: number };
}

/** Worn beside a weapon, built and dressed like one (#152): the longsword's shield and the bow's quiver. */
export const WORN_MODELS = ['shield', 'quiver'] as const;
export type ModelId = WeaponFamily | (typeof WORN_MODELS)[number];
export const MODEL_IDS: readonly ModelId[] = [...WEAPON_FAMILIES, ...WORN_MODELS];

interface Piece {
  geometry: THREE.BufferGeometry;
  hull: THREE.BufferGeometry;
  /** Where it hangs or hovers, in the weapon's frame; the geometry is about it. */
  pivot: THREE.Vector3;
}
export interface Model {
  body: Piece;
  cloth?: Piece;
  float?: Piece;
}
export type ScabbardKind = 'katana' | 'longsword' | 'twinblades';

/** Metres. */
const HULL_GRAIN = 4e-3;

const hullOf = (geometry: THREE.BufferGeometry): THREE.BufferGeometry => {
  // The hull swells along smooth normals, or it would crack open at every edge.
  const bare = new THREE.BufferGeometry();
  bare.setAttribute('position', geometry.getAttribute('position'));
  bare.setAttribute('color', geometry.getAttribute('color'));
  bare.setIndex(geometry.getIndex());
  // Only its silhouette shows: details finer than this are folded away, a good part of its triangles.
  const smooth = mergeVertices(bare, HULL_GRAIN);
  const index = smooth.getIndex() as THREE.BufferAttribute;
  const kept: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    if (a !== b && b !== c && c !== a) kept.push(a, b, c);
  }
  smooth.setIndex(kept);
  smooth.computeVertexNormals();
  return smooth;
};

function piece(meshes: readonly THREE.Mesh[], mirrored: boolean, hang?: 'top' | 'middle'): Piece {
  const parts = meshes.map((mesh) => {
    const material = mesh.material as THREE.MeshStandardMaterial;
    const position = mesh.geometry.getAttribute('position');
    const normal = mesh.geometry.getAttribute('normal');
    const { count } = position;
    const [shine, glow] = FINISH[material.name] ?? [0, 0];
    const turn = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
    const out = { position: new Float32Array(count * 3), normal: new Float32Array(count * 3), color: new Float32Array(count * 3), aForge: new Float32Array(count * 2) };
    const v = new THREE.Vector3();
    const flip = mirrored ? -1 : 1;
    // Through floats: the file is quantized, and a merge would drop the nodes' scales.
    for (let i = 0; i < count; i++) {
      v.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      v.x *= flip;
      v.toArray(out.position, i * 3);
      v.fromBufferAttribute(normal, i).applyMatrix3(turn).normalize();
      v.x *= flip;
      v.toArray(out.normal, i * 3);
      material.color.toArray(out.color, i * 3);
      out.aForge.set([shine, glow], i * 2);
    }
    const geometry = new THREE.BufferGeometry();
    for (const [name, data] of Object.entries(out)) geometry.setAttribute(name, new THREE.BufferAttribute(data, name === 'aForge' ? 2 : 3));
    const from = mesh.geometry.getIndex();
    const index = Array.from({ length: from?.count ?? count }, (_, i) => from?.getX(i) ?? i);
    if (mirrored) for (let i = 0; i < index.length; i += 3) [index[i], index[i + 1]] = [index[i + 1], index[i]];
    geometry.setIndex(index);
    return geometry;
  });
  const geometry = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  const pivot = new THREE.Vector3();
  if (hang) {
    geometry.computeBoundingBox();
    const box = geometry.boundingBox as THREE.Box3;
    box.getCenter(pivot);
    if (hang === 'top') {
      const position = geometry.getAttribute('position');
      pivot.set(0, box.max.y, 0);
      let n = 0;
      for (let i = 0; i < position.count; i++) {
        if (position.getY(i) < box.max.y - 0.012) continue;
        pivot.x += position.getX(i);
        pivot.z += position.getZ(i);
        n++;
      }
      pivot.x /= n;
      pivot.z /= n;
    }
    geometry.translate(-pivot.x, -pivot.y, -pivot.z);
    geometry.computeBoundingBox();
  }
  return { geometry, hull: hullOf(geometry), pivot };
}

/** One GLB as merged, coloured pieces. The string is `BowString`'s to draw. */
export function readModel(scene: THREE.Object3D, family: string, mirrored = false): Model | null {
  scene.updateMatrixWorld(true);
  const found: Record<'body' | 'cloth' | 'float', THREE.Mesh[]> = { body: [], cloth: [], float: [] };
  scene.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    // Several materials make the loader split a node into a group of meshes.
    const names = [mesh.name, mesh.parent?.name ?? ''];
    const is = (suffix: string): boolean => names.some((name) => name.startsWith(`${family}-${suffix}`));
    if (names.some((name) => name.startsWith('bow-string'))) return;
    found[is('cloth') ? 'cloth' : is('float') ? 'float' : 'body'].push(mesh);
  });
  if (found.body.length === 0) return null;
  return {
    body: piece(found.body, mirrored),
    cloth: found.cloth.length > 0 ? piece(found.cloth, mirrored, 'top') : undefined,
    float: found.float.length > 0 ? piece(found.float, mirrored, 'middle') : undefined,
  };
}

/* ------------------------------------------------------------------ */
/* Scabbards cut to these blades                                        */
/* ------------------------------------------------------------------ */

/**
 * Outline (y, edge side, back side, half thickness), from the mouth down. The
 * blades carry fins and a sunburst, so each throat is as wide as what must pass it.
 */
export const SHEATHS: Readonly<Record<ScabbardKind, ReadonlyArray<readonly [y: number, left: number, right: number, thick: number]>>> = {
  katana: [
    [0.136, -0.032, 0.06, 0.017], [0.25, -0.032, 0.071, 0.016], [0.35, -0.031, 0.069, 0.016], [0.43, -0.029, 0.036, 0.0155], [0.56, -0.023, 0.038, 0.0155],
    [0.7, -0.005, 0.058, 0.0155], [0.8, 0.01, 0.073, 0.015], [0.89, 0.034, 0.09, 0.014], [0.975, 0.075, 0.104, 0.01],
  ],
  longsword: [
    [0.142, -0.0545, 0.0545, 0.0285], [0.33, -0.0545, 0.0545, 0.0285], [0.5, -0.064, 0.064, 0.0285], [0.68, -0.064, 0.064, 0.0285],
    [0.76, -0.053, 0.053, 0.018], [0.9, -0.05, 0.05, 0.017], [0.99, -0.034, 0.034, 0.014], [1.05, -0.01, 0.01, 0.008],
  ],
  twinblades: [
    [0.142, -0.042, 0.058, 0.0175], [0.33, -0.039, 0.066, 0.0155], [0.6, -0.043, 0.06, 0.015], [0.78, -0.041, 0.058, 0.0145],
    [0.86, -0.026, 0.05, 0.0125], [0.97, 0.002, 0.024, 0.008],
  ],
};
/** Where gold goes round it (from, to), the last one the chape. */
const BANDS: Readonly<Record<ScabbardKind, ReadonlyArray<readonly [number, number]>>> = {
  katana: [[0.136, 0.168], [0.395, 0.415], [0.905, 0.975]],
  longsword: [[0.142, 0.18], [0.42, 0.44], [0.7, 0.72], [0.93, 1.05]],
  twinblades: [[0.142, 0.172], [0.52, 0.535], [0.86, 0.97]],
};
const LACQUER: Readonly<Record<ScabbardKind, readonly [body: number, inlay: number]>> = {
  katana: [0x14363b, 0x2fe6cc],
  longsword: [0x3a2430, 0xffd24a],
  twinblades: [0x17352b, 0x6feb6a],
};
const GOLD = 0xe6c17c;

function sheathGeometry(kind: ScabbardKind, mirrored: boolean): THREE.BufferGeometry {
  const profile = SHEATHS[kind];
  const at = (y: number): [left: number, right: number, thick: number] => {
    let i = 1;
    while (i < profile.length - 1 && profile[i][0] < y) i++;
    const [a, b] = [profile[i - 1], profile[i]];
    const k = THREE.MathUtils.clamp((y - a[0]) / (b[0] - a[0]), 0, 1);
    return [1, 2, 3].map((n) => THREE.MathUtils.lerp(a[n], b[n], k)) as [number, number, number];
  };
  const positions: number[] = [];
  const colors: number[] = [];
  const forge: number[] = [];
  const color = new THREE.Color();
  const flip = mirrored ? -1 : 1;
  const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, hex: number, finish: readonly [number, number]): void => {
    color.setHex(hex);
    for (const v of mirrored ? [a, c, b, a, d, c] : [a, b, c, a, c, d]) {
      positions.push(v.x * flip, v.y, v.z);
      color.toArray(colors, colors.length);
      forge.push(...finish);
    }
  };
  /** A six-sided sleeve from y0 to y1, `grow` wider than the outline. */
  const sleeve = (y0: number, y1: number, grow: number, hex: number, finish: readonly [number, number], steps: number, caps: boolean): void => {
    const ring = (y: number): THREE.Vector3[] => {
      const [l, r, t] = at(y);
      const left = l - grow;
      const right = r + grow;
      const thick = t + grow;
      const mid = (left + right) / 2;
      const flat = (right - left) * 0.3;
      return [[left, 0], [mid - flat, thick], [mid + flat, thick], [right, 0], [mid + flat, -thick], [mid - flat, -thick]].map(([x, z]) => new THREE.Vector3(x, y, z));
    };
    let below = ring(y0);
    const cap = (points: THREE.Vector3[], down: boolean): void => {
      const [a, b, c, d, e, f] = down ? points : [...points].reverse();
      quad(a, b, c, d, hex, finish);
      quad(a, d, e, f, hex, finish);
    };
    if (caps) cap([...below].reverse(), true);
    for (let i = 1; i <= steps; i++) {
      const above = ring(y0 + ((y1 - y0) * i) / steps);
      for (let k = 0; k < 6; k++) quad(below[(k + 1) % 6], above[(k + 1) % 6], above[k], below[k], hex, finish);
      below = above;
    }
    if (caps) cap([...below].reverse(), false);
  };
  const [body, inlay] = LACQUER[kind];
  const y0 = profile[0][0];
  const y1 = profile[profile.length - 1][0];
  sleeve(y0 + 0.004, y1 - 0.004, 0, body, [0.42, 0], 18, true);
  for (const [from, to] of BANDS[kind]) sleeve(from, to, 0.0045, GOLD, FINISH.gold as [number, number], Math.max(1, Math.round((to - from) / 0.03)), true);
  // A thread of light down each face, from the throat to the chape.
  const [, second] = BANDS[kind];
  const end = BANDS[kind][BANDS[kind].length - 1][0] - 0.03;
  for (const side of [1, -1]) {
    let last: THREE.Vector3[] | null = null;
    for (let i = 0; i <= 12; i++) {
      const y = second[1] + 0.03 + ((end - second[1] - 0.03) * i) / 12;
      const [l, r, t] = at(y);
      const w = 0.0035 * Math.sin(Math.PI * Math.min(1, 0.08 + i / 12.5));
      const row = [new THREE.Vector3((l + r) / 2 - w, y, side * (t + 0.0012)), new THREE.Vector3((l + r) / 2 + w, y, side * (t + 0.0012))];
      if (last) {
        if (side > 0) quad(last[0], last[1], row[1], row[0], inlay, [0, 0.55]);
        else quad(last[1], last[0], row[0], row[1], inlay, [0, 0.55]);
      }
      last = row;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('aForge', new THREE.Float32BufferAttribute(forge, 2));
  geometry.computeVertexNormals();
  return geometry;
}

/* ------------------------------------------------------------------ */

/** The models, read once and shared by every rig; a missing file leaves its piece to `Gear.ts`. */
export class WeaponModels {
  private readonly built = new Map<string, Model | null>();

  constructor(private readonly scenes: Partial<Record<ModelId, THREE.Object3D>>) {}

  static async load(assets: AssetLoader): Promise<WeaponModels> {
    const files = await Promise.all(MODEL_IDS.map((id) => assets.load<GLTF>(`weapon-${id}`)));
    const scenes: Partial<Record<ModelId, THREE.Object3D>> = {};
    MODEL_IDS.forEach((id, i) => {
      const scene = files[i]?.scene;
      if (scene) scenes[id] = scene;
    });
    return new WeaponModels(scenes);
  }

  has(family: ModelId): boolean {
    return this.scenes[family] !== undefined;
  }

  get(family: ModelId, mirrored = false): Model | null {
    const key = `${family}:${mirrored}`;
    let model = this.built.get(key);
    if (model === undefined) {
      const scene = this.scenes[family];
      model = scene ? readModel(scene, family, mirrored) : null;
      this.built.set(key, model);
    }
    return model;
  }
}

interface Cloth {
  node: THREE.Object3D;
  rest: THREE.Vector3;
  /** Metres to the free end, and how far it may swing from its modelled place (rad). */
  length: number;
  limit: number;
  /** The free end in the world, now and one step ago. */
  at: THREE.Vector3;
  was: THREE.Vector3;
  live: boolean;
}
interface Float {
  node: THREE.Object3D;
  y: number;
  spin: boolean;
}

const _pivot = new THREE.Vector3();
const _next = new THREE.Vector3();
const _axis = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _swing = new THREE.Quaternion();
const _still = new THREE.Quaternion();
const STEP = 1 / 120;
const GRAVITY = 7;
const DRAG = 3.2;

/** A rig's copies of the models: puts them on, sways and lights them. */
export class WeaponDress {
  private readonly cloths = new Map<ModelId, Cloth[]>();
  private readonly floats = new Map<ModelId, Float[]>();
  private readonly own: THREE.BufferGeometry[] = [];
  private time = 0;

  constructor(
    private readonly models: WeaponModels,
    private readonly look: WeaponLook,
  ) {}

  has(family: WeaponFamily): boolean {
    return this.models.has(family);
  }

  private mesh(geometry: THREE.BufferGeometry, hull: THREE.BufferGeometry, name: string): THREE.Object3D[] {
    const body = new THREE.Mesh(geometry, this.look.surface);
    body.name = name;
    body.castShadow = true;
    body.receiveShadow = true;
    if (!this.look.outline) return [body];
    const ink = new THREE.Mesh(hull, this.look.outline);
    ink.name = `${name}-ink`;
    ink.userData.noGhost = true;
    ink.castShadow = false;
    return [body, ink];
  }

  /** A cloth on its pivot, swayed with the weapon of `family`. */
  private hang(cloth: Piece, family: ModelId, name: string): THREE.Group {
    const node = new THREE.Group();
    node.name = `${name}-cloth`;
    node.position.copy(cloth.pivot);
    node.add(...this.mesh(cloth.geometry, cloth.hull, `${name}-cloth-model`));
    const box = cloth.geometry.boundingBox as THREE.Box3;
    const rest = new THREE.Vector3((box.min.x + box.max.x) / 2, box.min.y, 0);
    const length = rest.length();
    // Off a pommel it hangs free; along a shaft it only stirs.
    const limit = cloth.pivot.y < 0 ? 2.3 : 0.32;
    const list = this.cloths.get(family) ?? [];
    list.push({ node, rest: rest.divideScalar(length), length, limit, at: new THREE.Vector3(), was: new THREE.Vector3(), live: false });
    this.cloths.set(family, list);
    return node;
  }

  /** Put a model in the place of what is drawn in `group`; its empties (focus, tip) stay. False: no model. */
  wear(group: THREE.Object3D, family: ModelId, mirrored = false): boolean {
    const model = this.models.get(family, mirrored);
    if (!model) return false;
    for (const child of [...group.children]) {
      let drawn = false;
      child.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (!mesh.isMesh) return;
        drawn = true;
        mesh.geometry.dispose();
      });
      if (drawn) child.removeFromParent();
    }
    group.add(...this.mesh(model.body.geometry, model.body.hull, `${family}-model`));
    const { cloth, float } = model;
    if (cloth) {
      group.add(this.hang(cloth, family, family));
    }
    if (float) {
      const node = new THREE.Group();
      node.name = `${family}-float`;
      node.position.copy(float.pivot);
      node.add(...this.mesh(float.geometry, float.hull, `${family}-float-model`).slice(0, 1));
      group.add(node);
      const list = this.floats.get(family) ?? [];
      // Only the staff's crystal hangs on its own axis and can turn in its ring.
      list.push({ node, y: float.pivot.y, spin: family === 'staff' });
      this.floats.set(family, list);
    }
    return true;
  }

  private named: { steel: NamedSteel; worn: Array<{ group: THREE.Object3D; mine: THREE.Object3D[]; hidden: THREE.Object3D[] }> } | null = null;

  /** #285: the smith's gift in place of the two swords, or (null) what was there before. Only what is drawn changes: grip, tip and focus stay. */
  name(steel: NamedSteel | null, groups: Readonly<Record<NamedFamily, THREE.Object3D>>): void {
    if (steel === (this.named?.steel ?? null)) return;
    for (const { group, mine, hidden } of this.named?.worn ?? []) {
      group.remove(...mine);
      for (const o of hidden) o.visible = true;
    }
    this.named = null;
    if (!steel) return;
    const worn = [];
    for (const family of ['longsword', 'katana'] as const) {
      const model = steel.models[family];
      if (!model || !this.models.has(family)) continue;
      const group = groups[family];
      const hidden = group.children.filter((child) => {
        let drawn = false;
        child.traverse((o) => (drawn ||= (o as THREE.Mesh).isMesh));
        return drawn && child.visible && !child.name.startsWith('scabbard');
      });
      for (const o of hidden) o.visible = false;
      const mine: THREE.Object3D[] = [...this.mesh(model.body.geometry, model.body.hull, `named-${family}`), steel.engraving(family)];
      if (model.cloth) mine.push(this.hang(model.cloth, family, 'named'));
      group.add(...mine);
      worn.push({ group, mine, hidden });
    }
    this.named = { steel, worn };
  }

  /** A scabbard for the modelled blade, in the sword's frame; null: use the procedural one. */
  scabbard(kind: ScabbardKind, mirrored = false): THREE.Object3D | null {
    if (!this.models.has(kind)) return null;
    const group = new THREE.Group();
    group.name = `scabbard-${kind}`;
    const geometry = sheathGeometry(kind, mirrored);
    const hull = hullOf(geometry);
    this.own.push(geometry, hull);
    group.add(...this.mesh(geometry, hull, `scabbard-${kind}-model`));
    return group;
  }

  /** After the pose is final and the group's world matrices are up to date. `glow`: 0..1 of a spell in hand. */
  update(dt: number, family: WeaponFamily, drawn: number, glow: number): void {
    this.time += dt;
    this.look.glow.value = 0.55 + 0.5 * drawn + 0.08 * Math.sin(this.time * 2.1) + 0.9 * glow;
    const floats = this.floats.get(family);
    if (floats) {
      for (let i = 0; i < floats.length; i++) {
        const { node, y, spin } = floats[i];
        node.position.y = y + Math.sin(this.time * 1.7 + i) * 0.006;
        if (spin) node.rotation.y = this.time * 0.6;
      }
    }
    const cloths = this.cloths.get(family);
    if (cloths) for (const cloth of cloths) this.sway(cloth, dt);
    // The quiver's tassel stirs with the bow that owns it.
    const worn = family === 'bow' ? this.cloths.get('quiver') : undefined;
    if (worn) for (const cloth of worn) this.sway(cloth, dt);
  }

  private sway(cloth: Cloth, dt: number): void {
    const { node, at, was } = cloth;
    const parent = node.parent;
    // Taken off with the look it belongs to.
    if (!parent) return;
    _pivot.copy(node.position).applyMatrix4(parent.matrixWorld);
    if (!cloth.live || at.distanceToSquared(_pivot) > 1) {
      at.copy(cloth.rest).multiplyScalar(cloth.length).add(node.position).applyMatrix4(parent.matrixWorld);
      was.copy(at);
      cloth.live = true;
    }
    // A weight on a string (Verlet), in even steps.
    const steps = Math.min(6, Math.max(1, Math.round(dt / STEP)));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      _next.copy(at).addScaledVector(_axis.subVectors(at, was), Math.exp(-DRAG * h));
      _next.y -= GRAVITY * h * h;
      was.copy(at);
      at.copy(_next).sub(_pivot).setLength(cloth.length).add(_pivot);
    }
    // Into the weapon's frame, no further than it may go.
    _axis.subVectors(at, _pivot).normalize();
    parent.matrixWorld.decompose(_next, _q, _next);
    _axis.applyQuaternion(_q.invert());
    _swing.setFromUnitVectors(cloth.rest, _axis);
    const angle = 2 * Math.acos(Math.min(1, Math.abs(_swing.w)));
    if (angle > cloth.limit) _swing.slerp(_still, 1 - cloth.limit / angle);
    node.quaternion.copy(_swing);
  }

  dispose(): void {
    for (const geometry of this.own) geometry.dispose();
  }
}
