/**
 * Eyes, nose and mouth of a created hero (#155). A drawn face is one mesh with its paint; a feature is a small, smooth move of the
 * places round it, so lids, lashes, iris, white and paint go together, every eye goes with every nose and mouth, and blinks, moods and
 * the drawn profile (drawnFace.ts) keep working: each expression is bent by the same move, or a larger eye would not close.
 *
 * Lengths are in units of the way from the middle of the face to an eye; out is away from the nose, up is up, ahead is out of the face.
 */
import * as THREE from 'three';
import type { EyesId, FaceChoice, Gender, MouthId, NoseId } from '../../game/looks';

interface EyeShape {
  wide: number;
  high: number;
  /** How far the outer corner stands above the inner one, as a slope. */
  tilt: number;
  /** The upper lid's arch: lifts its middle, or lets it hang. */
  arch: number;
  iris: number;
  apart: number;
  brow: { up: number; tilt: number };
}
interface NoseShape {
  /** The bridge and the tip ahead, the tip up, the whole broader. */
  bridge: number;
  tip: number;
  up: number;
  wide: number;
}
interface MouthShape {
  wide: number;
  full: number;
  /** The corners up. */
  lift: number;
  up: number;
  /** The lips ahead. */
  out: number;
}

const EYE_SHAPES: Record<Gender, Record<EyesId, EyeShape>> = {
  female: {
    clear: { wide: 1, high: 1, tilt: 0, arch: 0, iris: 1, apart: 0, brow: { up: 0, tilt: 0 } },
    gentle: { wide: 0.97, high: 1.2, tilt: -0.13, arch: 0.03, iris: 1.1, apart: 0.01, brow: { up: 0.07, tilt: -0.12 } },
    keen: { wide: 1.1, high: 0.78, tilt: 0.13, arch: -0.02, iris: 0.94, apart: 0.02, brow: { up: -0.05, tilt: 0.1 } },
    dreamy: { wide: 1.06, high: 0.91, tilt: -0.2, arch: -0.025, iris: 0.99, apart: 0.02, brow: { up: 0.05, tilt: -0.2 } },
  },
  male: {
    clear: { wide: 1, high: 1, tilt: 0, arch: 0, iris: 1, apart: 0, brow: { up: 0, tilt: 0 } },
    gentle: { wide: 0.98, high: 1.26, tilt: -0.12, arch: 0.02, iris: 1.12, apart: 0, brow: { up: 0.08, tilt: -0.16 } },
    keen: { wide: 1.08, high: 0.8, tilt: 0.12, arch: -0.015, iris: 0.92, apart: 0.02, brow: { up: -0.03, tilt: 0.08 } },
    dreamy: { wide: 1.05, high: 0.9, tilt: -0.18, arch: -0.03, iris: 1.02, apart: 0.01, brow: { up: 0.05, tilt: -0.22 } },
  },
};
const NOSE_SHAPES: Record<Gender, Record<NoseId, NoseShape>> = {
  female: {
    fine: { bridge: 0, tip: 0, up: 0, wide: 1 },
    straight: { bridge: 0.1, tip: 0.05, up: -0.07, wide: 1.1 },
    button: { bridge: -0.05, tip: -0.03, up: 0.13, wide: 1.2 },
  },
  male: {
    fine: { bridge: 0, tip: 0, up: 0, wide: 1 },
    straight: { bridge: 0.13, tip: 0.05, up: -0.08, wide: 1.15 },
    button: { bridge: -0.07, tip: -0.06, up: 0.13, wide: 1.15 },
  },
};
const MOUTH_SHAPES: Record<Gender, Record<MouthId, MouthShape>> = {
  female: {
    small: { wide: 1, full: 1, lift: 0, up: 0, out: 0 },
    smiling: { wide: 1.4, full: 1, lift: 0.075, up: 0, out: 0 },
    full: { wide: 1.22, full: 1.75, lift: 0.055, up: -0.01, out: 0.04 },
  },
  male: {
    small: { wide: 1, full: 1, lift: 0, up: 0, out: 0 },
    smiling: { wide: 1.15, full: 1, lift: 0.075, up: -0.01, out: 0 },
    full: { wide: 0.96, full: 1.5, lift: 0.03, up: 0, out: 0.035 },
  },
};

/** Where a face's features are, m, in its bind pose (it looks to −Z). */
export interface FaceMarks {
  /** The middle of the face. */
  x: number;
  /** From there to an eye's middle: the unit of every length above. */
  unit: number;
  eye: number;
  /** The tip of the nose and the closed lips: heights. */
  nose: number;
  lips: number;
}

const bell = (x: number, flat = 2): number => Math.exp(-(Math.abs(x) ** flat));

/** What kind of piece a point belongs to: lids and skin bend, an iris stays round, a brow has moves of its own. */
export type FacePiece = 'face' | 'iris' | 'brow';

/** The move of one place of the face. A pure function of the place, so it also tells where an expression's end goes. */
export function moveFeature(p: THREE.Vector3, piece: FacePiece, marks: FaceMarks, gender: Gender, choice: FaceChoice, out = new THREE.Vector3()): THREE.Vector3 {
  const { unit } = marks;
  const eye = EYE_SHAPES[gender][choice.eyes];
  const nose = NOSE_SHAPES[gender][choice.nose];
  const mouth = MOUTH_SHAPES[gender][choice.mouth];
  const x = (p.x - marks.x) / unit;
  const side = x < 0 ? -1 : 1;
  const e = Math.abs(x) - 1;
  const r = (p.y - marks.eye) / unit;
  let dx = 0;
  let dy = 0;
  let dz = 0;
  if (piece === 'iris') {
    dx = side * (e * (eye.iris - 1) + eye.apart);
    // In a narrower eye it is a little lower than round, or it shows over the closed lid.
    dy = r * (eye.iris * Math.min(1, 0.45 + 0.55 * eye.high) - 1) + eye.arch * 0.4 - Math.max(1 - eye.high, 0) * 0.06;
  } else if (piece === 'brow') {
    dx = side * (e * (eye.wide - 1) * 0.6 + eye.apart);
    dy = eye.brow.up + eye.brow.tilt * e;
  } else {
    const k = bell(e / 0.84, 6) * bell(r / 0.56, 4);
    const corner = e * (0.6 + 0.4 * Math.abs(Math.min(Math.max(e, -1), 1)));
    dx = side * (e * (eye.wide - 1) + eye.apart) * k;
    dy = (r * (eye.high - 1) + eye.tilt * corner + eye.arch * bell(e / 0.45) * (r > 0 ? 1 : 0.2)) * k;
    // The nose: from between the eyes to its tip.
    const n = (p.y - marks.nose) / unit;
    const across = bell(x / 0.3);
    const low = across * bell(n / 0.24);
    dz -= nose.bridge * bell(x / 0.17) * bell((n - 0.42) / 0.36);
    dz -= nose.tip * low;
    dy += nose.up * low;
    dx += x * (nose.wide - 1) * low;
    // The mouth: its line, its lips, its corners.
    const m = (p.y - marks.lips) / unit;
    const over = bell(x / 0.8, 4) * bell(m / 0.42, 4);
    dx += x * (mouth.wide - 1) * over;
    dy += (m * (mouth.full - 1) * bell(m / 0.24) + mouth.lift * Math.min((x / (gender === 'male' ? 0.36 : 0.26)) ** 2, 2) + mouth.up) * over;
    dz -= mouth.out * bell(x / 0.26) * bell(m / 0.16);
  }
  return out.set(p.x + dx * unit, p.y + dy * unit, p.z + dz * unit);
}

interface Kept {
  position: THREE.BufferAttribute;
  morphs: THREE.BufferAttribute[];
  pieces: FacePiece[];
}

/** Which points of the lashes' mesh are the iris with its spark, which the brow: pieces joined by triangles and shared places. */
function piecesOf(geometry: THREE.BufferGeometry, marks: FaceMarks): FacePiece[] {
  const position = geometry.getAttribute('position');
  const index = geometry.index as THREE.BufferAttribute;
  const parent = new Int32Array(position.count).map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  const places = new Map<string, number>();
  for (let i = 0; i < index.count; i++) {
    const v = index.getX(i);
    const key = [position.getX(v), position.getY(v), position.getZ(v)].map((n) => Math.round(n * 1e4)).join();
    const same = places.get(key);
    if (same === undefined) places.set(key, v);
    else parent[find(v)] = find(same);
    parent[find(v)] = find(index.getX(i - (i % 3)));
  }
  const boxes = new Map<number, THREE.Box3>();
  const p = new THREE.Vector3();
  for (const v of new Set(Array.from(index.array))) {
    const root = find(v);
    const box = boxes.get(root) ?? boxes.set(root, new THREE.Box3()).get(root)!;
    box.expandByPoint(p.fromBufferAttribute(position, v));
  }
  return Array.from({ length: position.count }, (_, v) => {
    const box = boxes.get(find(v));
    if (!box) return 'face';
    if ((box.min.y + box.max.y) / 2 > marks.eye + 0.38 * marks.unit) return 'brow';
    return box.max.x - box.min.x < marks.unit * 0.85 ? 'iris' : 'face';
  });
}

/** The face's meshes (skin; whites and mouth; lashes, brows, iris) as built, to be shaped again and again. */
export class FaceFeatures {
  private readonly kept = new Map<THREE.BufferGeometry, Kept>();

  constructor(private readonly gender: Gender, private readonly marks: FaceMarks, geometries: readonly THREE.BufferGeometry[], lashes: THREE.BufferGeometry) {
    for (const geometry of geometries) {
      const position = geometry.getAttribute('position') as THREE.BufferAttribute;
      this.kept.set(geometry, {
        position: position.clone(),
        morphs: (geometry.morphAttributes.position ?? []).map((m) => (m as THREE.BufferAttribute).clone()),
        pieces: geometry === lashes ? piecesOf(geometry, marks) : new Array<FacePiece>(position.count).fill('face'),
      });
    }
  }

  shape(choice: FaceChoice): void {
    const p = new THREE.Vector3();
    const at = new THREE.Vector3();
    const end = new THREE.Vector3();
    for (const [geometry, kept] of this.kept) {
      const count = kept.position.count;
      const own = new Float32Array(count * 3);
      const morphs = kept.morphs.map(() => new Float32Array(count * 3));
      for (let v = 0; v < count; v++) {
        p.fromBufferAttribute(kept.position, v);
        moveFeature(p, kept.pieces[v], this.marks, this.gender, choice, at).toArray(own, v * 3);
        kept.morphs.forEach((morph, k) => {
          const [x, y, z] = [morph.getX(v), morph.getY(v), morph.getZ(v)];
          if (x === 0 && y === 0 && z === 0) return;
          moveFeature(end.set(p.x + x, p.y + y, p.z + z), kept.pieces[v], this.marks, this.gender, choice, end).sub(at).toArray(morphs[k], v * 3);
        });
      }
      // The renderer keeps expressions in a texture of the geometry's: it is made anew.
      geometry.dispose();
      geometry.setAttribute('position', new THREE.BufferAttribute(own, 3));
      if (morphs.length) geometry.morphAttributes.position = morphs.map((m) => new THREE.BufferAttribute(m, 3));
    }
  }
}

/** Find a drawn face's marks: the skin's foremost point between eyes and lips is the nose's tip. */
export function markFace(skin: THREE.BufferGeometry, mid: THREE.Vector3, iris: THREE.Vector3, lips: number): FaceMarks {
  const position = skin.getAttribute('position');
  const eye = mid.y + iris.y;
  const mouth = mid.y + lips;
  let nose = (eye + mouth) / 2;
  let front = Infinity;
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    if (Math.abs(position.getX(i) - mid.x) > 0.004 || y > eye - 0.012 || y < mouth + 0.008 || position.getZ(i) >= front) continue;
    front = position.getZ(i);
    nose = y;
  }
  return { x: mid.x, unit: iris.x, eye, nose, lips: mouth };
}
