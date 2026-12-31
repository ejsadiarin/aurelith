import * as THREE from 'three';
import type { Piece } from '../anime/Places';
import { spraysOf } from './bloom';

/** How far each version of a thing is drawn, metres: near, light, block. Past the last one it is gone. */
interface Reach {
  /** Endings of the piece's name, nearest first. */
  tags: readonly string[];
  to: readonly number[];
}

const HOUSE: Reach = { tags: ['', '-lite', '-block'], to: [58, 230, Infinity] };
const TREE: Reach = { tags: ['', '-lite'], to: [70, Infinity] };
const STALL: Reach = { tags: ['', '-lite'], to: [38, 420] };
const SMALL: Reach = { tags: [''], to: [260] };
const LAMP: Reach = { tags: [''], to: [210] };
const WALL: Reach = { tags: ['', '-lite'], to: [190, Infinity] };
const GATE: Reach = { tags: [''], to: [Infinity] };
const SCHOOL: Reach = { tags: ['', '-lite'], to: [210, Infinity] };
const KNIGHT: Reach = { tags: ['', '-lite'], to: [90, 1100] };
/** Near with every leaf, light from across a square. */
const GREAT: Reach = { tags: ['', '-lite'], to: [95, 1100] };
/** The great stair is 92 m long, and every way up to the castle looks at it. */
const ASCENT_REACH: Reach = { tags: ['', '-lite'], to: [150, Infinity] };
/** Benches, crates and flower beds between the shops. */
const YARD: Reach = { tags: ['', '-lite'], to: [48, 260] };
/** The harbour's wall and piers: what one walks on, and what is seen from across the bay. */
const WATERSIDE: Reach = { tags: ['', '-lite'], to: [62, 1100] };
/** It is seen from the castle's hill. */
const BEACON: Reach = { tags: ['', '-lite', '-block'], to: [120, 620, Infinity] };
const TALL: Reach = { tags: [''], to: [1100] };

export const reachOf = (name: string): Reach =>
  name === 'cd-lighthouse' ? BEACON : /^cd-(quay|pier)/.test(name) ? WATERSIDE : /^cd-(nets|cargo)/.test(name) ? YARD : name === 'cd-crane' ? GREAT : name.startsWith('cd-tree') ? TREE : name.startsWith('cd-yard') ? YARD : name === 'cd-fountain-great' || name === 'cd-court' ? GREAT : name === 'cd-ascent' ? ASCENT_REACH : /stall|armoury|feast|regalia/.test(name) ? STALL : name.startsWith('cd-bush') ? SMALL : name.startsWith('cd-wall') ? WALL : /academy|campus|stadium/.test(name) ? SCHOOL : name.startsWith('cd-knight') ? KNIGHT : /gate$|bridge$|giant|oath/.test(name) ? GATE : name === 'cd-lamp' ? LAMP : /cypress|crag|turret|column|standard|fountain|tent/.test(name) ? TALL : HOUSE;

interface Bucket {
  mesh: THREE.InstancedMesh;
  used: number;
  /** Whether this kind throws shadows, and whether one of those drawn now can throw one into the picture. */
  readonly casts: boolean;
  shade: boolean;
}

/** Things that stand together, seen or unseen as one. */
interface Quarter {
  ball: THREE.Sphere;
  things: Thing[];
}
const QUARTER = 70;

/** One of them where it stands. `off`: it is not drawn, something else stands for it (`Rooms`). */
export interface Thing {
  off?: boolean;
  at: THREE.Matrix4;
  ball: THREE.Sphere;
  /** One entry for each version: what is drawn, solid and panes. */
  versions: ReadonlyArray<readonly Bucket[]>;
  to: readonly number[];
}

/**
 * The hundreds of like things a capital is made of (#265). One instanced draw for each version of a piece; before every
 * frame it is filled with those one sees, or whose shadow falls into the picture. (Not a `BatchedMesh`: see
 * `ScatterField` for why.)
 */
export class CityField {
  readonly group = new THREE.Group();
  private readonly quarters = new Map<string, Quarter>();
  private readonly buckets = new Map<string, Bucket>();

  constructor(private readonly pieces: ReadonlyMap<string, Piece>, private readonly material: (part: string) => THREE.Material) {
    this.group.name = 'city';
  }

  /** Every place of one piece. */
  add(name: string, places: readonly THREE.Matrix4[]): Thing[] {
    const whole = this.pieces.get(name);
    if (!whole || places.length === 0) return [];
    const made: Thing[] = [];
    const reach = reachOf(name);
    const versions = reach.tags.map((tag) => {
      // A block has no panes of its own: it borrows the light version's, so that the city is lit at night from afar.
      const glass = tag === '-block' ? `${name}-lite-glass` : `${name}${tag}-glass`;
      return [`${name}${tag}`, glass, `${name}${tag}-water`, `${name}${tag}-warm`, `${name}${tag}-bloom`].flatMap((part) => {
        const piece = this.pieces.get(part);
        return piece ? [this.bucket(`${name}${tag}>${part}`, part, piece, places.length)] : [];
      });
    });
    const ball = whole.geometry.boundingSphere!;
    for (const at of places) {
      const thing: Thing = { at, ball: ball.clone().applyMatrix4(at), versions, to: reach.to };
      made.push(thing);
      const { x, z } = thing.ball.center;
      const key = `${Math.floor(x / QUARTER)},${Math.floor(z / QUARTER)}`;
      const quarter = this.quarters.get(key);
      if (quarter) {
        quarter.things.push(thing);
        quarter.ball.union(thing.ball);
      } else this.quarters.set(key, { ball: thing.ball.clone(), things: [thing] });
    }
    return made;
  }

  private bucket(key: string, part: string, piece: Piece, most: number): Bucket {
    const bloom = part.endsWith('-bloom');
    const mesh = new THREE.InstancedMesh(bloom ? spraysOf(piece.geometry) : piece.geometry, this.material(part), most);
    mesh.name = part;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    const solid = !/-(glass|water)$/.test(part);
    // Wares lie under a cloth or behind a counter, in shade already.
    mesh.castShadow = solid && !bloom && !part.startsWith('cd-bush') && !/^cd-(stall|fishstall|common).*-warm$/.test(part);
    mesh.receiveShadow = solid;
    mesh.count = 0;
    mesh.visible = false;
    this.group.add(mesh);
    const made: Bucket = { mesh, used: 0, casts: mesh.castShadow, shade: false };
    this.buckets.set(key, made);
    return made;
  }

  cull(eye: THREE.Vector3, seen: THREE.Frustum, shade: THREE.Frustum): void {
    for (const b of this.buckets.values()) {
      b.used = 0;
      b.shade = false;
    }
    for (const quarter of this.quarters.values()) {
      const inView = seen.intersectsSphere(quarter.ball);
      const inShade = shade.intersectsSphere(quarter.ball);
      if (!inView && !inShade) continue;
      for (const thing of quarter.things) {
        if (thing.off) continue;
        const { ball, to } = thing;
        const shades = inShade && shade.intersectsSphere(ball);
        if (!shades && !(inView && seen.intersectsSphere(ball))) continue;
        const d = eye.distanceTo(ball.center);
        let k = 0;
        while (k < to.length && d > to[k]) k++;
        if (k === to.length) continue;
        for (const b of thing.versions[k]) {
          thing.at.toArray(b.mesh.instanceMatrix.array, b.used++ * 16);
          if (shades) b.shade = true;
        }
      }
    }
    for (const { mesh, used, casts, shade: shades } of this.buckets.values()) {
      mesh.count = used;
      mesh.visible = used > 0;
      // Far houses alone in their bucket cost no draw in the shadow map.
      mesh.castShadow = casts && shades;
      if (used === 0) continue;
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, used * 16);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
