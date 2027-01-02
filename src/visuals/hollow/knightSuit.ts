import * as THREE from 'three';
import type { MToonMaterial } from '@pixiv/three-vrm';
import { Drape } from '../armour/drape';
import { ARMOUR_BONES, WornSuit, type SuitModel } from '../armour/wear';
import { toneOfRank, type Rank } from './dye';
import { rankScales } from './rankScales';

/** #283: which of the smith's suits each rank wears up close. Its cloth takes the rank's colour. */
export const RANK_SUITS: Readonly<Record<Rank, string>> = { grey: 'grey', blue: 'plume', purple: 'plume', red: 'horns', black: 'black' };

const LIMBS: Readonly<Record<string, string>> = { Shoulder: 'clavicle', UpperArm: 'upperarm', LowerArm: 'lowerarm', Hand: 'hand', UpperLeg: 'thigh', LowerLeg: 'calf', Foot: 'foot', Toes: 'ball' };
const TRUNK: Readonly<Record<string, string>> = { hips: 'pelvis', spine: 'spine_01', chest: 'spine_02', upperChest: 'spine_03', neck: 'neck_01', head: 'Head' };
const JOINT: Readonly<Record<string, string>> = { Metacarpal: '01', Proximal: '01', Intermediate: '02', Distal: '03' };

/** The suits' names for bones (VRM's) in the crowd's skeleton. */
export function crowdBone(name: string): string {
  if (TRUNK[name]) return TRUNK[name];
  const [, side, part] = /^(left|right)(.+)$/.exec(name) as RegExpExecArray;
  const end = side === 'left' ? '_l' : '_r';
  if (LIMBS[part]) return LIMBS[part] + end;
  const [, finger, joint] = /^(Thumb|Index|Middle|Ring|Little)(.+)$/.exec(part) as RegExpExecArray;
  const at = finger === 'Thumb' && joint === 'Proximal' ? '02' : JOINT[joint];
  return `${finger === 'Little' ? 'pinky' : finger.toLowerCase()}_${at}${end}`;
}

/** The sheet's place for the cloak (`COAT_UV` in scripts/assets/lib/enemies.ts), in 1024 px. */
const CLOAK = { x: 194, y: 834, w: 828, h: 156 };
const keeps = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();

/** What a knight keeps of their painted body under a suit: the cloak in the rank's colour, and the sword at their side. */
function keptOf(body: THREE.BufferGeometry): THREE.BufferGeometry {
  const had = keeps.get(body);
  if (had) return had;
  const index = body.index as THREE.BufferAttribute;
  const [uv, skin, weight] = [body.getAttribute('uv'), body.getAttribute('skinIndex'), body.getAttribute('skinWeight')];
  const cloak = (v: number): boolean => {
    const [x, y] = [uv.getX(v) * 1024, uv.getY(v) * 1024];
    return x > CLOAK.x - 1 && x < CLOAK.x + CLOAK.w + 1 && y > CLOAK.y - 1 && y < CLOAK.y + CLOAK.h + 1;
  };
  // `sideSword` in scripts/assets/lib/caldrath.ts hangs the whole sword on hips and left thigh, 72 to 28, and nothing else so.
  const sword = (v: number): boolean => Math.abs(weight.getX(v) - 0.72) < 0.015 && Math.abs(weight.getY(v) - 0.28) < 0.015 && skin.getX(v) !== skin.getY(v);
  const kept: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const t = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    if (t.every(cloak) || t.every(sword)) kept.push(...t);
  }
  const out = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(body.attributes)) out.setAttribute(name, attribute);
  out.setIndex(kept);
  // A back plate stands out farther than the painted one: the cloak hangs over it, as far down as the shoulder blades reach.
  const at = body.getAttribute('position');
  const moved = new Float32Array(at.count * 3);
  for (let v = 0; v < at.count; v++) moved.set([at.getX(v), at.getY(v), at.getZ(v)], v * 3);
  const over = [...new Set(kept)].filter(cloak);
  const [low, high] = [Math.min(...over.map((v) => at.getY(v))), Math.max(...over.map((v) => at.getY(v)))];
  const back = Math.sign(over.reduce((sum, v) => sum + at.getZ(v), 0));
  for (const v of over) {
    const k = THREE.MathUtils.smoothstep(at.getY(v), low + (high - low) * 0.35, low + (high - low) * 0.75);
    moved[v * 3 + 1] += 0.02 * THREE.MathUtils.smoothstep(at.getY(v), high - 0.12, high);
    moved[v * 3 + 2] += back * 0.075 * k;
  }
  out.setAttribute('position', new THREE.BufferAttribute(moved, 3));
  out.addGroup(0, kept.length, 0);
  out.addGroup(0, kept.length, 1);
  out.boundingSphere = body.boundingSphere;
  keeps.set(body, out);
  return out;
}

/** Blue cloth of a suit takes another colour; steel, gold and leather stay. */
function livery(material: THREE.MeshStandardMaterial, tone: THREE.Color): void {
  const [compile, key] = [material.onBeforeCompile, material.customProgramCacheKey()];
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    shader.uniforms.uLivery = { value: tone };
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'uniform vec3 uLivery;\nvoid main() {')
      .replace('#include <alphamap_fragment>', `{
    vec3 c = diffuseColor.rgb;
    float blue = smoothstep( 0.35, 0.6, ( c.b - max( c.r, c.g ) ) / max( c.b, 0.02 ) );
    diffuseColor.rgb = mix( c, uLivery * ( c.b / 0.3 ), blue );
  }
  #include <alphamap_fragment>`);
  };
  material.customProgramCacheKey = () => `${key}-livery`;
}

/** Brighter than on a hero (1.6): among people painted in light colours a shaded plate read as black. */
const GAIN = 2.3;
/** The cloaks of bodies that have worn a suit before: their shaders are patched once. */
const drapes = new WeakMap<THREE.SkinnedMesh, Drape>();
/** The sword at the side is no cloth. */
const CLOTH = `uv.x * 1024.0 > ${CLOAK.x - 1}.0 && uv.y * 1024.0 > ${CLOAK.y - 1}.0 && uv.y * 1024.0 < ${CLOAK.y + CLOAK.h + 1}.0`;

/** A real suit of armour on a knight of the crowd, in place of the painted one. */
export class KnightSuit {
  private readonly worn: WornSuit;
  private readonly scales: WornSuit;
  private readonly painted: THREE.BufferGeometry;
  private readonly drape: Drape;
  private readonly before: THREE.Object3D['onBeforeRender'];

  constructor(readonly suit: SuitModel, readonly rank: Rank, private readonly body: THREE.SkinnedMesh<THREE.BufferGeometry, MToonMaterial[]>, bone: (name: string) => THREE.Object3D | undefined) {
    const bones = new Map(ARMOUR_BONES.flatMap((name) => {
      const found = bone(crowdBone(name));
      return found ? [[name, found] as const] : [];
    }));
    this.painted = body.geometry;
    // The cloak is the knight's own.
    this.worn = new WornSuit({ ...suit, cape: null }, bones, body, GAIN);
    this.scales = new WornSuit(rankScales(suit, rank), bones, body, 1.35);
    body.parent?.add(this.scales.mesh);
    if (rank === 'purple' || rank === 'red') {
      const { y, z, w } = toneOfRank(rank, new THREE.Vector4());
      livery(this.worn.materials[0], new THREE.Color(y, z, w));
    }
    body.geometry = keptOf(this.painted);
    const drape = drapes.get(body) ?? new Drape(0.05);
    if (!drapes.has(body)) {
      drapes.set(body, drape);
      for (const material of body.material) drape.layDrawn(material, CLOTH);
    }
    this.drape = drape;
    const leg = (side: string): { hip: THREE.Object3D; knee: THREE.Object3D; ankle: THREE.Object3D } => ({ hip: bones.get(`${side}UpperLeg`)!, knee: bones.get(`${side}LowerLeg`)!, ankle: bones.get(`${side}Foot`)! });
    const legs = [leg('left'), leg('right')];
    const [hips, spine] = [bones.get('hips')!, bones.get('spine')!];
    this.before = body.onBeforeRender;
    const { before } = this;
    body.onBeforeRender = (...all) => {
      before.apply(body, all);
      drape.follow(legs, hips, spine);
    };
    body.parent?.add(this.worn.mesh);
  }

  dispose(): void {
    this.body.geometry = this.painted;
    this.body.onBeforeRender = this.before;
    this.drape.rest();
    this.worn.dispose();
    this.scales.dispose();
  }
}
