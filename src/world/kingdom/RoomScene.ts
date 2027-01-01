import * as THREE from 'three';
import type * as Rapier from '@dimforge/rapier3d-compat';
import { damp } from '../../visuals/characters/ProceduralKit';
import type { Physics } from '../../physics/Physics';
import type { Piece } from '../anime/Places';
import { addShelter } from '../anime/shelter';
import { bloomMaterial, spraysOf } from './bloom';
import type { CityField, Thing } from './CityField';
import { carve, leafOf } from './cutting';
import { lightPanes, roomGlow, roomStone } from './roomLook';
import { doorBodies, doorOpens, hollowBodies, HOUSES, outline, placesOf, roomData, solidMesh, toRoom, toWorld, within, type House, type Place, type RoomKind } from './rooms';

/** So near its door swings out of the house it stood in (the café is open to the street: one looks in from across the square). */
const NEAR = { door: 15, open: 46 } as const;
const seenThrough = (h: House): boolean => !h.door || h.open === true;
/** Swung as far as it goes, radians, into the room. */
const WIDE = 1.75;
const THICK = 0.07;

/** One kind of room: there is one of each, set down in the house one stands before. */
interface Kind {
  house: House;
  group: THREE.Group;
  /** Closed: only the door is drawn, the room behind it is not. */
  inner: THREE.Group;
  leaf: THREE.Group;
  place: Place | null;
  swing: number;
  open: boolean;
}

export interface RoomsHost {
  physics: Physics;
  field: CityField;
  pieces: Map<string, Piece>;
  /** The glass of a house of this name, and its walls. */
  material(part: string): THREE.Material;
  /** The houses as `field` holds them, by name, in the order of their stands. */
  things: ReadonlyMap<string, readonly Thing[]>;
  collide(g: THREE.BufferGeometry, m: THREE.Matrix4): void;
}

/**
 * Houses of Caldrath one walks into (#286). A door opens as one comes and falls shut behind; there is no loading. The house is
 * the one that always stood there: its doorway is cut out of it (`cutting.ts`), and the leaf that opens is what was cut out. The
 * rooms come in a file of their own when somebody nears the kingdom; until then every door stays shut. Drawn is only the room one
 * looks into.
 */
export class Rooms {
  readonly group = new THREE.Group();
  readonly places: readonly Place[];
  private readonly kinds = new Map<RoomKind, Kind>();
  private readonly blockers = new Map<number, Rapier.Collider | null>();
  private readonly pane = new THREE.MeshBasicMaterial({ vertexColors: true });
  private readonly swapped = new Map<Place, [Thing, Thing]>();
  private furnished = false;
  private readonly hero = new THREE.Vector3(0, -1e4, 0);
  private time = 0;
  /** A door has begun to open or to close, there. */
  onDoor: ((at: THREE.Vector3, open: boolean) => void) | null = null;

  constructor(stands: Iterable<{ name: string; x: number; y: number; z: number; yaw: number }>, ground: (x: number, z: number) => number, private readonly host: RoomsHost) {
    this.group.name = 'rooms';
    this.places = placesOf(stands, ground);
    const solids = new Map<RoomKind, THREE.BufferGeometry>();
    for (const p of this.places) {
      const { kind } = p.house;
      let g = solids.get(kind);
      if (!g) {
        const { v, index } = solidMesh(kind);
        g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(v, 3)).setIndex(new THREE.BufferAttribute(index, 1));
        solids.set(kind, g);
      }
      host.collide(g, matrixOf(p));
      const [x0, y0, z0, x1, y1, z1] = roomData(kind).box;
      const [x, z] = toWorld(p, (x0 + x1) / 2, 0);
      addShelter({ x, z, yaw: p.yaw, half: (x1 - x0) / 2, from: z0, to: z1, floor: p.y + y0, top: p.y + y1 });
    }
  }

  /** The walls of a house one can enter as one walks against them: with its doorway open and its inside empty. */
  static opened(name: string, light: THREE.BufferGeometry): THREE.BufferGeometry {
    const house = HOUSES[name];
    let g = light;
    for (const body of [...hollowBodies(house), ...(house.door ? [doorBodies(house.door).whole] : [])]) g = carve(g, body).left;
    return g;
  }

  /** The rooms have arrived: doors can open now. Returns what is to be built ahead. */
  furnish(rooms: ReadonlyMap<string, Piece>): THREE.Group {
    const { host } = this;
    const glow = roomGlow();
    const bloom = bloomMaterial();
    this.pane.name = 'room-pane';
    for (const [name, house] of Object.entries(HOUSES)) {
      const mine = this.places.filter((p) => p.piece === name);
      const own = rooms.get(`cd-room-${house.kind}`);
      const shut = host.things.get(name);
      if (mine.length === 0 || !own || !shut) continue;
      const kind: Kind = { house, group: new THREE.Group(), inner: new THREE.Group(), leaf: new THREE.Group(), place: null, swing: 0, open: false };
      const bodies = house.door && doorBodies(house.door);
      for (const tag of ['', '-glass', '-warm', '-bloom']) {
        const piece = host.pieces.get(name + tag);
        if (!piece) continue;
        let g = piece.geometry;
        if (tag === '-bloom') g = outside(g, house);
        else {
          for (const body of hollowBodies(house)) g = carve(g, body).left;
          if (bodies) {
            const { left, taken } = carve(g, bodies.leaf);
            g = carve(left, bodies.wall).left;
            if (taken) kind.leaf.add(this.mesh(`${name}-door${tag}`, leafOf(taken, house.door!.x - house.door!.half, house.door!.back, THICK), host.material(name + tag), true));
          }
        }
        host.pieces.set(`${name}-open${tag}`, { geometry: g, extras: {} });
      }
      if (house.door) kind.leaf.add(this.mesh(`${name}-door-edge`, edgeOf(house), host.material(name), false));
      const opened = host.field.add(`${name}-open`, mine.map(matrixOf));
      opened.forEach((thing, i) => {
        thing.off = true;
        const { x, z } = mine[i];
        this.swapped.set(mine[i], [shut.find(({ at }) => at.elements[12] === x && at.elements[14] === z)!, thing]);
      });
      kind.inner.add(this.mesh(`cd-room-${house.kind}`, own.geometry, roomStone(house.kind), false));
      for (const [tag, material] of [['-glow', glow], ['-pane', this.pane], ['-bloom', bloom]] as const) {
        const piece = rooms.get(`cd-room-${house.kind}${tag}`);
        if (piece) kind.inner.add(this.mesh(`cd-room-${house.kind}${tag}`, tag === '-bloom' ? spraysOf(piece.geometry) : piece.geometry, material, false));
      }
      if (house.door) kind.leaf.position.set(house.door.x - house.door.half, 0, house.door.back);
      kind.group.add(kind.inner, kind.leaf);
      kind.group.visible = false;
      this.kinds.set(house.kind, kind);
      this.group.add(kind.group);
    }
    this.furnished = this.kinds.size > 0;
    return this.group;
  }

  private mesh(name: string, g: THREE.BufferGeometry, material: THREE.Material, shadow: boolean): THREE.Mesh {
    const mesh = new THREE.Mesh(g, material);
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = shadow;
    return mesh;
  }

  /** The place a house stands at, if it can be entered. */
  at(m: THREE.Matrix4): Place | undefined {
    return this.places.find((p) => p.x === m.elements[12] && p.z === m.elements[14]);
  }

  /** The place somebody is in. */
  holding(at: THREE.Vector3): Place | null {
    for (const p of this.places) if (Math.abs(p.x - at.x) < 13 && Math.abs(p.z - at.z) < 13 && within(p, at.x, at.y, at.z)) return p;
    return null;
  }

  /** Whether a room lies there, at any height. */
  over(x: number, z: number): boolean {
    return this.places.some((p) => Math.abs(p.x - x) < 11 && Math.abs(p.z - z) < 11 && within(p, x, p.y + 1, z));
  }

  /** Where the hero is, asked once a step. */
  inside: Place | null = null;

  /** #291: where a customer stands at the door (`Crowd.knocks`). */
  knocks: ReadonlySet<number> = new Set();

  /** The rooms in the picture, by their number: only their people are. */
  readonly seen = new Set<number>();

  update(dt: number, time: number, hero: THREE.Vector3): void {
    this.time = time;
    this.hero.copy(hero);
    this.inside = this.holding(hero);
    const near = new Set<Place>();
    for (const p of this.places) {
      const reach = seenThrough(p.house) ? NEAR.open : NEAR.door;
      if (Math.abs(p.x - hero.x) > reach + 9 || Math.abs(p.z - hero.z) > reach + 9) continue;
      near.add(p);
      // A door is a wall until it opens; so is the café while there is nothing in it.
      if (!this.blockers.has(p.id)) this.blockers.set(p.id, this.block(p));
    }
    for (const kind of this.kinds.values()) {
      let best: Place | null = null;
      let far: number = seenThrough(kind.house) ? NEAR.open : NEAR.door;
      for (const p of near) {
        if (p.house !== kind.house) continue;
        // Whoever is inside keeps their room, whatever stands next door.
        const d = p === this.inside ? -1 : doorway(p, hero) - (p === kind.place ? 1.5 : 0);
        if (d < far) [best, far] = [p, d];
      }
      if (best !== kind.place) this.move(kind, best);
      const { place } = kind;
      if (!place) continue;
      const blocker = this.blockers.get(place.id);
      const open = !kind.house.door || (Math.abs(hero.y - place.y) < 2.4 && doorOpens(doorway(place, hero), kind.open)) || this.knocks.has(place.id);
      if (open !== kind.open) {
        kind.open = open;
        blocker?.setEnabled(!open);
        if (kind.house.door) this.onDoor?.(_at.set(...at3(place, kind.house.way.x, 1.2, kind.house.way.z)), open);
      }
      if (!kind.house.door) continue;
      const goal = open ? WIDE : 0;
      kind.swing = Math.abs(goal - kind.swing) < 0.004 ? goal : damp(kind.swing, goal, open ? 7 : 4.6, dt);
      kind.leaf.rotation.y = kind.swing;
    }
  }

  private move(kind: Kind, to: Place | null): void {
    if (kind.place) {
      const [shut, open] = this.swapped.get(kind.place)!;
      [shut.off, open.off] = [false, true];
      this.blockers.get(kind.place.id)?.setEnabled(true);
    }
    kind.place = to;
    kind.open = false;
    kind.swing = 0;
    kind.group.visible = to !== null;
    if (!to) return;
    const [shut, open] = this.swapped.get(to)!;
    [shut.off, open.off] = [true, false];
    kind.group.position.set(to.x, to.y, to.z);
    kind.group.rotation.y = to.yaw;
    kind.group.updateMatrixWorld(true);
  }

  /** Before a frame is drawn: only a room one can look into is in it. */
  look(eye: THREE.Vector3): void {
    if (!this.furnished) return;
    this.seen.clear();
    for (const kind of this.kinds.values()) {
      const { place, inner, house } = kind;
      inner.visible = place !== null && (seenThrough(house) || kind.swing > 0.015 || place === this.inside || within(place, eye.x, eye.y, eye.z, 0.4));
      if (inner.visible) this.seen.add(place!.id);
    }
    if (this.seen.size > 0) lightPanes(this.pane, this.time);
  }

  private block(p: Place): Rapier.Collider | null {
    const { door } = p.house;
    const [x0, x1, y0, y1, z] = door ? [door.x - door.half, door.x + door.half, door.foot - 0.1, door.spring + door.rise, door.back] : [-6.9, 6.9, 0.2, 4, -4.4];
    const points = new Float32Array(24);
    for (let i = 0; i < 8; i++) points.set(at3(p, i & 1 ? x1 : x0, i & 2 ? y1 : y0, z + (i & 4 ? 0.05 : -0.09)), i * 3);
    return this.host.physics.addHull(points);
  }

  /** For checks: where the hero is, and which rooms are there. */
  state(): { ready: boolean; inside: { id: number; piece: string } | null; kinds: Array<{ kind: RoomKind; place: number | null; open: boolean; shown: boolean }> } {
    return { ready: this.furnished, inside: this.inside && { id: this.inside.id, piece: this.inside.piece }, kinds: [...this.kinds].map(([kind, k]) => ({ kind, place: k.place?.id ?? null, open: k.open, shown: k.inner.visible && k.place !== null })) };
  }
}

const _at = new THREE.Vector3();
const at3 = (p: Place, x: number, y: number, z: number): [number, number, number] => {
  const [wx, wz] = toWorld(p, x, z);
  return [wx, p.y + y, wz];
};
export const matrixOf = (p: Pick<Place, 'x' | 'y' | 'z' | 'yaw'>): THREE.Matrix4 => new THREE.Matrix4().makeRotationY(p.yaw).setPosition(p.x, p.y, p.z);

/** What climbs up a house, without the sprays that hang through its wall into the room. */
function outside(g: THREE.BufferGeometry, house: House): THREE.BufferGeometry {
  const at = g.getAttribute('position');
  const index = g.index;
  const kept: number[] = [];
  for (let i = 0; i < (index ? index.count : at.count); i += 3) {
    const v = [0, 1, 2].map((k) => (index ? index.getX(i + k) : i + k));
    const inside = (n: number): boolean => house.hollow.some(([x0, y0, z0, x1, y1, z1]) => at.getX(n) > x0 && at.getX(n) < x1 && at.getY(n) > y0 && at.getY(n) < y1 && at.getZ(n) > z0 && at.getZ(n) < z1);
    if (!v.some(inside)) kept.push(...v);
  }
  return g.clone().setIndex(kept);
}

/** Metres from somebody to a house's door. */
function doorway(p: Place, at: THREE.Vector3): number {
  const [x, z] = toRoom(p, at.x, at.z);
  return Math.hypot(Math.max(0, Math.abs(x - p.house.way.x) - 0.3), z - p.house.way.z);
}

/** The narrow side of a door, seen while it swings; in the leaf's own place. */
function edgeOf({ door }: House): THREE.BufferGeometry {
  const line = outline(door!).map(([x, y]) => [x - door!.x + door!.half, y] as const);
  const [position, normal, color]: number[][] = [[], [], []];
  line.forEach(([ax, ay], i) => {
    const [bx, by] = line[(i + 1) % line.length];
    const long = Math.hypot(bx - ax, by - ay) || 1;
    for (const [x, y, z] of [[ax, ay, 0], [ax, ay, -THICK], [bx, by, 0], [bx, by, 0], [ax, ay, -THICK], [bx, by, -THICK]]) {
      position.push(x, y, z);
      normal.push((by - ay) / long, -(bx - ax) / long, 0);
      color.push(0.07, 0.035, 0.018, 0);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 4));
  return g;
}
