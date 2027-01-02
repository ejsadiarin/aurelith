import * as THREE from 'three';
import { armourTexture, type ArmourMaps } from '../armour/armourLook';
import type { SuitModel } from '../armour/wear';
import { toneOfRank, type Rank } from './dye';

/** #283: the sign of rank is dragon scales, one for the least. */
export const SCALES: Readonly<Record<Rank, number>> = { grey: 1, blue: 2, purple: 3, red: 4, black: 5 };

const WIDE = 0.056;
const TALL = 0.068;
const STEP = 0.036;
/** Top of the row (m over the soles of the 1.9 m suit), on the side of the breast without the crest. Shoulder plates move against each other and would pull a row apart. */
const TOP = 1.475;
/** Golden wings lie over the breast of the black harness: below them. */
const LOWER: Partial<Record<Rank, number>> = { black: 0.064 };
/** From where the breast is looked at. */
const FROM = new THREE.Vector3(-0.15, 0, 1).normalize();
const SIDE = new THREE.Vector3(FROM.z, 0, -FROM.x);
const BREAST = new THREE.Vector3(-0.07, 0, 0);
const [COLS, ROWS] = [6, 10];

const SIZE = 64;
/** How far inside a scale's outline, 0 at its rim: round above, a point below. `u` -1…1, `v` 0 top … 1 point. */
const within = (u: number, v: number): number => {
  const half = v < 0.4 ? Math.sqrt(Math.max(0, 1 - ((0.4 - v) / 0.4) ** 2)) : 1 - ((v - 0.4) / 0.6) ** 1.7;
  return half - Math.abs(u);
};

/** Share of a scale's half width that is its gold rim. */
const RIM = 0.22;

const pictures = new Map<Rank, ArmourMaps>();

/** Enamel in the rank's colour with a keel, in a gold rim. */
function mapsOf(rank: Rank): ArmourMaps {
  const had = pictures.get(rank);
  if (had) return had;
  const { y, z, w } = toneOfRank(rank, new THREE.Vector4());
  const tone = new THREE.Color(y, z, w).lerp(new THREE.Color(1, 1, 1), rank === 'grey' ? 0.1 : 0).multiplyScalar(0.5).convertLinearToSRGB();
  // Black enamel still has a sheen.
  tone.setRGB(Math.max(tone.r, 0.13), Math.max(tone.g, 0.13), Math.max(tone.b, 0.17));
  const gold = new THREE.Color(0.86, 0.63, 0.25);
  const [color, normal, orm] = [0, 1, 2].map(() => new Uint8Array(SIZE * SIZE * 4));
  for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) {
    const [u, v] = [((i + 0.5) / SIZE) * 2 - 1, (j + 0.5) / SIZE];
    const edge = Math.min(within(u, v), v * 1.5, (1 - v - Math.abs(u) * 0.3) * 1.3);
    const rim = edge < RIM;
    const k = (j * SIZE + i) * 4;
    const c = rim ? gold : tone;
    // Enamel deep at its root, where the next one lies over it, and lit along the keel; the rim is a rounded wire with a dark line inside.
    const wire = THREE.MathUtils.clamp(edge / RIM, 0, 1);
    const light = rim ? 0.7 + 0.45 * Math.sin(wire * Math.PI) : THREE.MathUtils.lerp(0.5, 1.05, THREE.MathUtils.smoothstep(v, 0.3, 0.9)) * (Math.abs(u) < 0.06 ? 1.3 : 1) * THREE.MathUtils.smoothstep(edge, RIM - 0.06, RIM + 0.1);
    color.set([c.r, c.g, c.b].map((x) => Math.min(255, Math.round(x * light * 255))), k);
    color[k + 3] = normal[k + 3] = orm[k + 3] = 255;
    normal.set([128 + Math.sign(u) * (rim ? Math.cos(wire * Math.PI) * 70 : 26), 128, 235], k);
    orm.set([255, rim ? 80 : 95, rim ? 255 : 90], k);
  }
  const texture = (data: Uint8Array, seen: boolean): THREE.Texture => {
    const t = armourTexture(new THREE.DataTexture(data, SIZE, SIZE), seen);
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    return t;
  };
  const maps = { color: texture(color, true), normal: texture(normal, false), orm: texture(orm, false) };
  pictures.set(rank, maps);
  return maps;
}

const made = new WeakMap<THREE.BufferGeometry, Map<Rank, THREE.BufferGeometry>>();

/** The front of the suit where the scales lie: a few hundred triangles instead of all, so that many rays cost nothing. */
function breastOf(suit: THREE.BufferGeometry): THREE.BufferGeometry {
  const at = suit.getAttribute('position');
  const index = suit.index as THREE.BufferAttribute;
  const corner = new THREE.Vector3();
  const box = new THREE.Box3();
  const near = new THREE.Box3(new THREE.Vector3(BREAST.x - 0.08, TOP - 0.34, 0), new THREE.Vector3(BREAST.x + 0.08, TOP + 0.04, 1));
  const kept: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    box.makeEmpty();
    for (let k = 0; k < 3; k++) box.expandByPoint(corner.fromBufferAttribute(at, index.getX(i + k)));
    if (box.intersectsBox(near)) kept.push(index.getX(i), index.getX(i + 1), index.getX(i + 2));
  }
  const out = new THREE.BufferGeometry().setAttribute('position', at);
  out.setIndex(kept);
  return out;
}

/** The scales laid on the breast of a suit, one below the other, in the suit's own space and on its bones. Found once by looking at it from outside. */
function layOn(suit: THREE.BufferGeometry, rank: Rank): THREE.BufferGeometry {
  const ray = new THREE.Raycaster();
  const breast = breastOf(suit);
  const target = new THREE.Mesh(breast, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const back = FROM.clone().negate();
  const hit = (across: number, y: number): THREE.Intersection | undefined => {
    ray.set(BREAST.clone().addScaledVector(SIDE, across).addScaledVector(FROM, 0.6).setY(y), back);
    return ray.intersectObject(target)[0];
  };
  const [position, uv, skinIndex, skinWeight, index]: number[][] = [[], [], [], [], []];
  const [bones, shares] = [suit.getAttribute('skinIndex'), suit.getAttribute('skinWeight')];
  for (let n = SCALES[rank] - 1; n >= 0; n--) {
    const top = TOP - (LOWER[rank] ?? 0) - n * STEP;
    const middle = hit(0, top - TALL / 2);
    if (!middle?.face) continue;
    // The plate under it, a step wider all round; then its highest parts, smoothed: no dent, no rivet, no rim of gold comes through.
    const [wide, tall] = [COLS + 3, ROWS + 3];
    const plate: number[] = [];
    for (let r = 0; r < tall; r++) for (let c = 0; c < wide; c++) {
      const h = hit((((c - 1) / COLS) * 2 - 1) * (WIDE / 2), top - ((r - 1) / ROWS) * TALL) ?? middle;
      plate.push(h.point.dot(FROM));
    }
    const around = (of: number[], r: number, c: number): number[] => [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((k) => of[THREE.MathUtils.clamp(r + i, 0, tall - 1) * wide + THREE.MathUtils.clamp(c + k, 0, wide - 1)]));
    const high = plate.map((_, i) => Math.max(...around(plate, Math.floor(i / wide), i % wide)));
    const smooth = high.map((_, i) => around(high, Math.floor(i / wide), i % wide).reduce((a, b) => a + b, 0) / 9);
    const under = (u: number, r: number): number => {
      const c = ((u + 1) / 2) * COLS + 1;
      const low = Math.min(Math.floor(c), wide - 2);
      return THREE.MathUtils.lerp(smooth[(r + 1) * wide + low], smooth[(r + 1) * wide + low + 1], c - low);
    };
    const { a } = middle.face;
    const first = position.length / 3;
    for (let r = 0; r <= ROWS; r++) for (let c = 0; c <= COLS; c++) {
      const v = r / ROWS;
      const x = ((c / COLS) * 2 - 1) * Math.max(0, within(0, v));
      // Flat at its root under the one above, standing off at its point, higher along its keel.
      const out = under(x, r) + 0.003 + 0.008 * v + 0.004 * (1 - Math.abs(x));
      const at = BREAST.clone().addScaledVector(SIDE, x * (WIDE / 2));
      at.addScaledVector(FROM, out - at.dot(FROM)).setY(top - v * TALL);
      position.push(at.x, at.y, at.z);
      uv.push((x + 1) / 2, v);
      for (let k = 0; k < 4; k++) {
        skinIndex.push(bones.getComponent(a, k));
        skinWeight.push(shares.getComponent(a, k));
      }
      if (r < ROWS && c < COLS) {
        const i = first + r * (COLS + 1) + c;
        index.push(i, i + COLS + 1, i + 1, i + 1, i + COLS + 1, i + COLS + 2);
      }
    }
  }
  target.material.dispose();
  breast.dispose();
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(skinIndex, 4));
  out.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
  out.setIndex(index);
  out.computeVertexNormals();
  return out;
}

/** What marks a knight of this rank in this suit. Made once, worn by many. */
export function rankScales(suit: SuitModel, rank: Rank): SuitModel {
  const of = made.get(suit.geometry) ?? new Map<Rank, THREE.BufferGeometry>();
  made.set(suit.geometry, of);
  let geometry = of.get(rank);
  if (!geometry) of.set(rank, (geometry = layOn(suit.geometry, rank)));
  return { geometry, maps: mapsOf(rank), cape: null };
}
