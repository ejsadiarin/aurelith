import { boxBody, prism, type Body } from './cutting';
import ROOMS from './rooms.json';

/**
 * The rooms behind Caldrath's doors (#286): which houses can be entered, where their doors are, and what is within. Pure.
 * Everything in the house's own frame as the game has it: x to the side, y up, +z out of the front. What stands in a room is
 * read out of its model's builder (`caldrath_rooms.py` → `rooms.json`: run it after a table has moved).
 */
export type RoomKind = keyof typeof ROOMS;

export interface RoomData {
  /** The air in it: x, y, z from; x, y, z to. */
  box: number[];
  /** Boxes one walks against, like `box`. */
  solids: number[][];
  /** Slopes one walks up: x from, x to, z and height at the foot, z and height at the top, how thick. */
  ramps: number[][];
  /** Side, height of the board, ahead, which way one looks. */
  seats: number[][];
  /** Where somebody of the house stands, by what they do; as the seats, with the floor's height. */
  spots: Record<string, number[][]>;
  /** x, y, z, reach, red, green, blue, kind: 0 a lamp, 1 a fire that flickers, 2 a window by day. */
  lamps: number[][];
}
export const roomData = (kind: RoomKind): RoomData => ROOMS[kind] as unknown as RoomData;

/** A door that swings, its outline seen from the street. */
interface Door {
  x: number;
  half: number;
  /** Its foot, where its sides end, and how much higher its middle is (round: as much as it is wide). */
  foot: number;
  spring: number;
  rise: number;
  /** Its own parts lie between these two depths; behind it the wall goes to `through`. */
  front: number;
  back: number;
  through: number;
}

export interface House {
  kind: RoomKind;
  /** None: the way in is always open (the café's arches). */
  door: Door | null;
  /** Where one goes in, for whoever goes by foot and for the door's own eye. */
  way: { x: number; z: number };
  /** What the shut house has where the room is, or before its door: taken out. */
  hollow: ReadonlyArray<readonly [number, number, number, number, number, number]>;
  /** One looks into it from across the square, whatever its door does (the smith's hall). */
  open?: true;
  /** How far the camera may stand off within. */
  boom: number;
}

const shop = (kind: RoomKind, x: number, half = 0.71): House => ({ kind, door: { x, half, foot: 0.345, spring: 2.06, rise: 0.55, front: -0.6, back: -0.945, through: -1.46 }, way: { x, z: -1 }, hollow: [[-5.25, 0.3, -7.83, 5.25, 3.95, -1.41]], boom: 3.3 });

export const HOUSES: Readonly<Record<string, House>> = {
  'cd-tavern': {
    kind: 'tavern', door: { x: 0.2, half: 0.745, foot: 0.1, spring: 1.85, rise: 0.745, front: 4.4, back: 4.104, through: 3.6 }, way: { x: 0.2, z: 3.9 },
    // The room; and the wall's foot, which ran on before the door.
    hollow: [[-5.6, 0.13, -4.4, 5.6, 6.42, 4], [-0.545, 0.1, 4.176, 0.945, 0.452, 4.4]], boom: 4.6,
  },
  'cd-shop-cafe': { kind: 'cafe', door: null, way: { x: 0, z: -4.3 }, hollow: [[-6.95, 0.28, -7.97, 6.95, 4.098, -4.7], [-1.4, 0.345, -4.72, 1.4, 4.098, -4.56]], boom: 3.6 },
  'cd-shop-baker': shop('baker', 0),
  'cd-shop-flowers': shop('flowers', -4.4),
  'cd-shop-tailor': shop('tailor', 0.5),
  'cd-shop-jeweller': shop('jeweller', -2),
  // The hall with the forge, and the shop beside it.
  'cd-shop-smith': { ...shop('smith', 5.2, 0.62), open: true, hollow: [[-6.849, 0.3, -6.099, 1.849, 4.049, -0.56], [2.05, 0.3, -6.45, 7.22, 3.95, -1.41],
    // The plain suits in the street: who is near sees real ones on their plinths (armourStand.ts).
    [0.8, 0.272, 0.6, 1.9, 2.5, 1.5], [6.4, 0.272, 0.75, 7.5, 2.5, 1.7]], boom: 4.2 },
};

/** The outline of a doorway, against the clock from its left foot. */
export function outline({ x, half, foot, spring, rise }: Pick<Door, 'x' | 'half' | 'foot' | 'spring' | 'rise'>, n = 7): Array<[number, number]> {
  const line: Array<[number, number]> = [[x - half, foot], [x + half, foot]];
  for (let i = 0; i <= n; i++) {
    const a = (Math.PI * i) / n;
    line.push([x + half * Math.cos(a), spring + rise * Math.sin(a)]);
  }
  return line;
}

/** What is cut out of a house for its door: the door itself, and the wall behind it. */
export function doorBodies(d: Door): { leaf: Body; wall: Body; whole: Body } {
  const line = outline(d);
  return { leaf: prism(line, d.back, d.front), wall: prism(line, d.through, d.back), whole: prism([[d.x - d.half, d.foot - 0.05], [d.x + d.half, d.foot - 0.05], [d.x + d.half, d.spring + d.rise], [d.x - d.half, d.spring + d.rise]], d.through - 0.2, d.front + 0.1) };
}
export const hollowBodies = (h: House): Body[] => h.hollow.map((b) => boxBody(...b));

/** One house one can enter, where it stands. */
export interface Place {
  /** Its number among all of them. */
  id: number;
  piece: string;
  house: House;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

/** Every one of them, in an order that never changes. A house on a slope, where the land would stand in its room, stays shut. */
export function placesOf(stands: Iterable<{ name: string; x: number; y: number; z: number; yaw: number }>, ground: (x: number, z: number) => number): Place[] {
  const out: Place[] = [];
  for (const { name, x, y, z, yaw } of stands) {
    if (!HOUSES[name]) continue;
    const p: Place = { id: out.length, piece: name, house: HOUSES[name], x, y, z, yaw };
    if (landIn(p, ground) < -0.02) out.push(p);
  }
  return out;
}

/** How far the land comes up over the room's floor, m; less than nothing: it stays under it. */
export function landIn(p: Place, ground: (x: number, z: number) => number): number {
  const [x0, y0, z0, x1, , z1] = roomData(p.house.kind).box;
  let most = -Infinity;
  for (let i = 0; i <= 5; i++) for (let k = 0; k <= 5; k++) {
    const [x, z] = toWorld(p, x0 + ((x1 - x0) * i) / 5, z0 + ((z1 - z0) * k) / 5);
    most = Math.max(most, ground(x, z) - (p.y + y0));
  }
  return most;
}

export function toWorld(p: Pick<Place, 'x' | 'z' | 'yaw'>, x: number, z: number): [number, number] {
  const [c, s] = [Math.cos(p.yaw), Math.sin(p.yaw)];
  return [p.x + x * c + z * s, p.z - x * s + z * c];
}

export function toRoom(p: Pick<Place, 'x' | 'z' | 'yaw'>, x: number, z: number): [number, number] {
  const [c, s] = [Math.cos(p.yaw), Math.sin(p.yaw)];
  return [(x - p.x) * c - (z - p.z) * s, (x - p.x) * s + (z - p.z) * c];
}

/** Within its walls, `spare` metres into them. */
export function within(p: Place, x: number, y: number, z: number, spare = 0): boolean {
  const [x0, y0, z0, x1, y1, z1] = roomData(p.house.kind).box;
  const [u, v] = toRoom(p, x, z);
  return u > x0 - spare && u < x1 + spare && v > z0 - spare && v < z1 + spare && y - p.y > y0 - 0.6 && y - p.y < y1 + 0.2;
}

const OPEN = { at: 2.9, till: 3.7 } as const;
/** Whether a door stands open for somebody `far` metres from it; it does not flutter at the edge. */
export const doorOpens = (far: number, open: boolean): boolean => far < (open ? OPEN.till : OPEN.at);

const QUADS = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]] as const;

/** All that is solid in a room as one mesh. */
export function solidMesh(kind: RoomKind): { v: Float32Array; index: Uint32Array } {
  const v: number[] = [];
  const index: number[] = [];
  const hexa = (corner: (i: number) => [number, number, number]): void => {
    const n = v.length / 3;
    for (let i = 0; i < 8; i++) v.push(...corner(i));
    for (const [a, b, c, d] of QUADS) index.push(n + a, n + b, n + c, n + a, n + c, n + d);
  };
  const { solids, ramps } = roomData(kind);
  for (const [x0, y0, z0, x1, y1, z1] of solids) hexa((i) => [i & 4 ? x1 : x0, i & 2 ? y1 : y0, i & 1 ? z1 : z0]);
  for (const [x0, x1, z0, y0, z1, y1, thick] of ramps) hexa((i) => [i & 4 ? x1 : x0, (i & 1 ? y1 : y0) - (i & 2 ? 0 : thick), i & 1 ? z1 : z0]);
  return { v: Float32Array.from(v), index: Uint32Array.from(index) };
}

/** Whether somebody `r` wide has room to stand there, with a floor at `y` (the room's own frame). */
export function roomFor(kind: RoomKind, x: number, y: number, z: number, r = 0.2): boolean {
  return !roomData(kind).solids.some(([x0, y0, z0, x1, y1, z1]) => y1 > y + 0.12 && y0 < y + 1.6 && x > x0 - r && x < x1 + r && z > z0 - r && z < z1 + r);
}
