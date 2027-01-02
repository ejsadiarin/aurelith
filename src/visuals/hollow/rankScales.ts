import * as THREE from 'three';
import { armourTexture, type ArmourMaps } from '../armour/armourLook';
import type { SuitModel } from '../armour/wear';
import { toneOfRank, type Rank } from './dye';

/** #283: the sign of rank is dragon scales, one for the least. */
export const SCALES: Readonly<Record<Rank, number>> = { grey: 1, blue: 2, purple: 3, red: 4, black: 5 };

const WIDE = 0.056;
const TALL = 0.06;
const STEP = 0.036;
/** Top of the row (m over the soles of the 1.9 m suit), and from where it is looked for: before the breast, on the side without the crest. Shoulder plates move against each other and would pull a row apart. */
const TOP = 1.475;
const FROM = new THREE.Vector3(-0.15, 0, 1).normalize();
const BREAST = new THREE.Vector3(-0.07, 0, 0);
const [COLS, ROWS] = [6, 7];

const SIZE = 64;
/** How far inside a scale's outline, 0 at its rim: round shoulders, a point below. `u` -1…1, `v` 0 top … 1 point. */
const within = (u: number, v: number): number => {
  const half = v < 0.45 ? Math.sqrt(Math.max(0, 1 - ((0.45 - v) / 0.55) ** 2)) : Math.sqrt(Math.max(0, 1 - ((v - 0.45) / 0.55) ** 1.7));
  return half - Math.abs(u);
};

const pictures = new Map<Rank, ArmourMaps>();

/** Enamel in the rank's colour with a keel, in a gold rim. */
function mapsOf(rank: Rank): ArmourMaps {
  const had = pictures.get(rank);
  if (had) return had;
  const { y, z, w } = toneOfRank(rank, new THREE.Vector4());
  const tone = new THREE.Color(y, z, w).lerp(new THREE.Color(1, 1, 1), rank === 'grey' ? 0.1 : 0).multiplyScalar(0.5).convertLinearToSRGB();
  const gold = new THREE.Color(0.86, 0.63, 0.25);
  const [color, normal, orm] = [0, 1, 2].map(() => new Uint8Array(SIZE * SIZE * 4));
  for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) {
    const [u, v] = [((i + 0.5) / SIZE) * 2 - 1, (j + 0.5) / SIZE];
    const rim = within(u, v) < 0.24;
    const k = (j * SIZE + i) * 4;
    const c = rim ? gold : tone;
    const light = rim ? 1 : Math.abs(u) < 0.07 ? 1.25 : 0.95;
    color.set([c.r, c.g, c.b].map((x) => Math.min(255, Math.round(x * light * 255))), k);
    color[k + 3] = normal[k + 3] = orm[k + 3] = 255;
    normal.set([128 + (rim ? 0 : Math.sign(u) * 22), 128, 250], k);
    orm.set([255, rim ? 90 : 120, rim ? 255 : 150], k);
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

/** The scales laid on the breast of a suit, one below the other, in the suit's own space and on its bones. Found once by looking at it from outside. */
function layOn(suit: THREE.BufferGeometry, rank: Rank): THREE.BufferGeometry {
  const ray = new THREE.Raycaster();
  const target = new THREE.Mesh(suit, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const side = new THREE.Vector3(FROM.z, 0, -FROM.x);
  const hit = (across: number, y: number): THREE.Intersection | undefined => {
    ray.set(BREAST.clone().addScaledVector(side, across).addScaledVector(FROM, 0.6).setY(y), FROM.clone().negate());
    return ray.intersectObject(target)[0];
  };
  const [position, normal, uv, skinIndex, skinWeight, index]: number[][] = [[], [], [], [], [], []];
  const [bones, shares] = [suit.getAttribute('skinIndex'), suit.getAttribute('skinWeight')];
  const depth = (p: THREE.Vector3): number => p.dot(FROM);
  for (let n = SCALES[rank] - 1; n >= 0; n--) {
    const top = TOP - n * STEP;
    const middle = hit(0, top - TALL / 2);
    if (!middle?.face) continue;
    // The plate under it, smoothed: where its outermost parts are, no dent and no rivet.
    const [high, low] = [hit(0, top - 0.006), hit(0, top - TALL + 0.006)].map((h) => depth((h ?? middle).point));
    const { a } = middle.face;
    const first = position.length / 3;
    for (let r = 0; r <= ROWS; r++) for (let c = 0; c <= COLS; c++) {
      const v = r / ROWS;
      const u = (c / COLS) * 2 - 1;
      const half = Math.max(0, within(0, v));
      const x = u * half;
      const out = Math.max(depth(middle.point), high + (low - high) * v) + 0.008 + 0.009 * v - 0.011 * x * x - 0.002 * n;
      const at = BREAST.clone().addScaledVector(side, x * (WIDE / 2));
      at.addScaledVector(FROM, out - depth(at)).setY(top - v * TALL);
      position.push(at.x, at.y, at.z);
      const way = FROM.clone().addScaledVector(side, x * 0.55).setY(0.12).normalize();
      normal.push(way.x, way.y, way.z);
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
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(skinIndex, 4));
  out.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
  out.setIndex(index);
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
