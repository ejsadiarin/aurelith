import { Fires, fireTime, type Flame, liftFlames } from '../anime/fires';
import * as THREE from 'three';
import type { MeshShape, Physics } from '../../physics/Physics';
import { masonry } from '../anime/masonry';
import { glowMap } from '../anime/AirPass';
import type { Piece } from '../anime/Places';
import { mood } from '../anime/moods';
import { addShelter } from '../anime/shelter';
import { mulberry32, noise2 } from '../noise';
import { CityField, type Thing } from './CityField';
import { fallingWater } from './fallingWater';
import { bloomMaterial } from './bloom';
import { houseGlass, SHOP_LIGHTS, shopGlass, shopLight } from './shopLight';
import { HarbourBoats } from './HarbourBoats';
import { Rooms } from './RoomScene';
import { HOUSES, roomData } from './rooms';
import { RoyalHall } from './RoyalHall';
import { Seats } from './seats';
import { STORE_AT, type StoreId } from '../../game/stores';
import { ASCENT, AXIS, CARRIAGE, FINISHED, HILL_FOOT, KINGDOM, LAID, lineDistance, onAxis, STAIR, type Stand } from './plan';

/** Houses by the street, in order from the castle outward: piece, its width, how deep it is. */
const NORTH = [['cd-common-a', 7, 7.6], ['cd-tavern', 15.7, 9], ['cd-craft', 9.4, 8.5]] as const;
const SOUTH = [['cd-common-b', 9, 8], ['cd-common-e', 7, 7.6], ['cd-common-h', 9, 8]] as const;

/** Between the last ring street and the city's gate. */
const LAST = [['cd-common-d', 10.4, 8.2]] as const;

/** Stands once, or needs no far version: drawn by itself. The rest is `CityField`'s. */
const ALONE = /^cd-(street|inlay|hall|gate|ribs|tower|ranges|landing|rampart|parapet)$/;

const CASTLE = new Set(['cd-hall', 'cd-gate', 'cd-ribs', 'cd-tower', 'cd-ranges', 'cd-landing', 'cd-rampart', 'cd-parapet']);

const KEEP = /^cd-(hall|gate|ribs|tower|ranges)$/;

/** One walks into these, up their rows and through their arches: solid as they look. */
const WHOLE = /academy|campus|stadium/;

const HALF = Math.PI / 2;

const STEM = new THREE.CylinderGeometry(0.2, 0.26, 3, 6).translate(0, 1.4, 0);

/** Halls of the academy one walks into (caldrath_campus.py, caldrath_lodge.py): x from and to, y from and to, the ridge; metres in their file. */
const SCHOOL_HALLS = [[-114, -78, 11.5, 69.5, 23.3], [77, 101, 44, 72.5, 17.6], [101, 114, 42, 69, 9], [98.5, 113, -36, -5, 9]] as const;

/** The lantern beside a common house's door (caldrath.py `common`): to the side, before the middle; metres. */
const DOOR_LAMPS: Readonly<Record<string, readonly [number, number]>> = { 'cd-common-a': [-0.46, 4.1], 'cd-common-b': [0.92, 4.3], 'cd-common-c': [0.69, 4.5], 'cd-common-d': [-1.24, 4.4], 'cd-common-e': [0.42, 4.1], 'cd-common-f': [-0.75, 4.9], 'cd-common-g': [-0.95, 3.8], 'cd-common-h': [-1.2, 4.3] };
/** Under the board of the open shops in two of them (`shopfront`): the same, and how far its lamps reach. */
const SHOP_LAMPS: Readonly<Record<string, readonly [number, number]>> = { 'cd-common-b': [-1.9, 4.1], 'cd-common-d': [2.05, 4.2], 'cd-common-g': [3.2, 3.6] };

/** Caldrath's real houses and streets, from assets-src/blender/world/caldrath.py. Every kind is one instanced draw. Solid. */
export class CapitalScene {
  readonly group = new THREE.Group();
  private readonly stone = masonry('town');
  private readonly castleStone = masonry('castle');
  private readonly ways = masonry('ways');
  /** The castle itself, lit by its fires from the evening on: the goal one walks toward. */
  private readonly keep = masonry('castle', true);
  /** Panes: cool and dim by day, lit from inside when evening comes. */
  private readonly glass = houseGlass();
  /** The lighthouse: stained glass like the castle's, and the fire in the dragon's mouth. */
  private readonly beacon = houseGlass(true);
  /** The market's shops: panes, fires and coloured wares in one piece (caldrath_shops.py says which is which). */
  private readonly shopGlass = shopGlass();
  /** Blossoms and leaves that turn to the eye (caldrath_bloom.py). */
  private readonly bloom = bloomMaterial();
  /** What burns by day too: the hall's fires, the Oath Wall's flame. */
  private readonly ember = new THREE.MeshBasicMaterial({ vertexColors: true });
  private readonly water = fallingWater();
  /** Stone under a house's own lamps: by night it is lit from the other side of the street, where no lamp of ours reaches it. */
  private readonly warmStone = masonry('town');
  /** What stands on the shelves of the open shops: in full lamplight. */
  private readonly shopWares = masonry('town');
  /** The same on the market's stalls, which stand in more light of their own. */
  private readonly stallWares = masonry('town');
  private readonly stands = new Map<string, THREE.Matrix4[]>();
  /** Houses, trees, stalls, lamps and what grows on the hill; `World.cullScatter` fills it before each frame. */
  readonly field: CityField;
  /** Out in the morning, home at dusk; from `World.cullScatter` too. */
  readonly boats: HarbourBoats;
  /** Where one can sit, and which shop one stands before (#284). */
  readonly seats: Seats;
  readonly stores: ReadonlyArray<{ store: StoreId; x: number; y: number; z: number; reach: number }>;
  /** Inside the castle: `World.cullScatter` tells it where the eye is. */
  readonly royal: RoyalHall;
  /** The houses one walks into (#286); `World.cullScatter` tells them where the eye is, too. */
  readonly rooms: Rooms;
  private readonly pieces: Map<string, Piece>;

  constructor(pieces: ReadonlyMap<string, Piece>, private readonly physics: Physics, ground: (x: number, z: number) => number, city: readonly Stand[]) {
    this.group.name = 'capital';
    this.pieces = new Map(pieces);
    const burning = this.liftAll();
    const material = (part: string): THREE.Material => (part === 'cd-oath-glass' ? this.ember : /^cd-lighthouse.*-glass$/.test(part) ? this.beacon : part.endsWith('-water') ? this.water : part.endsWith('-bloom') ? this.bloom : part.endsWith('-warm') ? (/^cd-(stall|fishstall)/.test(part) ? this.stallWares : part.startsWith('cd-common') ? this.shopWares : this.warmStone) : part.startsWith('cd-shop') && part.endsWith('-glass') ? this.shopGlass : part.endsWith('-glass') ? this.glass : /turret|crag|wall|gate|bridge|knight|giant|academy|campus|stadium|armoury|feast|regalia|oath|column|standard|fountain|ascent|lighthouse|pier|quay/.test(part) ? this.castleStone : this.stone);
    this.field = new CityField(this.pieces, material);
    // Over the paving, which is itself drawn a little toward the eye.
    this.ways.polygonOffset = true;
    this.ways.polygonOffsetFactor = -3;
    this.ways.polygonOffsetUnits = -10;
    const along = Math.atan2(AXIS.x, AXIS.z);
    const [mx, mz] = onAxis(330);
    this.stand('cd-inlay', mx, ground(mx, mz) + LAID + 0.015, mz, along);
    for (let f = FINISHED.from + 3; f < FINISHED.to; f += 6) {
      const [x, z] = onAxis(f);
      this.stand('cd-street', x, ground(x, z) + LAID + 0.01, z, along);
    }
    for (const [side, row, from, to] of [[-1, NORTH, 367, 399.5], [1, SOUTH, 367, 399.5], [-1, LAST, 407, 419], [1, LAST, 407, 419]] as const) {
      const long = row.reduce((sum, [, w]) => sum + w + 0.75, -0.75);
      let f = (from + to) / 2 - long / 2;
      // Turned to the street: a front looks along +z.
      const yaw = Math.atan2(AXIS.z * side, -AXIS.x * side);
      for (const [name, w, deep] of row) {
        // The tavern's corner of arches stands beside its middle.
        const middle = name === 'cd-tavern' ? (side < 0 ? 5.75 : w - 5.75) : w / 2;
        const [x, z] = onAxis(f + middle, side * (FINISHED.half + deep / 2));
        this.stand(name, x, ground(x, z) + LAID + 0.22, z, yaw);
        f += w + 0.75;
      }
      for (let i = 0; i < (from < 400 ? 4 : 1); i++) {
        const [x, z] = onAxis(from + 4 + i * 9.4, side * 7.95);
        this.stand('cd-lamp', x, ground(x, z) + LAID + 0.2, z, along);
      }
    }
    const { capital } = KINGDOM;
    for (const part of ['hall', 'gate', 'ribs', 'tower', 'ranges', 'landing']) this.stand(`cd-${part}`, capital.x, capital.hillLevel + 0.16, capital.z, along);
    const castle = new THREE.Matrix4().makeRotationY(along).setPosition(capital.x, capital.hillLevel + 0.16, capital.z);
    this.royal = new RoyalHall(this.pieces, castle, masonry('hall'), this.ember, (g, m) => this.collide(g, m), physics);
    this.group.add(this.royal.group, this.royal.outside);
    this.stand('cd-wallstair', capital.x, capital.hillLevel + 0.16, capital.z, along);
    this.stand('cd-ascent', capital.x, capital.hillLevel + 0.16, capital.z, along);
    this.hill(ground);
    for (const { name, x, y, z, yaw, size } of city) if (name !== 'cd-light') this.stand(name, x, y, z, yaw, size);
    this.lights(city);
    this.seats = new Seats(this.stands, new Map(Object.entries(HOUSES).map(([name, { kind }]) => [name, roomData(kind).seats])));
    const spot = new THREE.Vector3();
    this.stores = Object.entries(STORE_AT).flatMap(([piece, [store, ahead, reach]]) => (reach ? (this.stands.get(piece) ?? []) : []).map((m) => {
      const { x, y, z } = spot.set(0, 0, ahead).applyMatrix4(m);
      return { store, x, y, z, reach };
    }));
    const things = new Map<string, Thing[]>();
    for (const [name, at] of this.stands) {
      if (ALONE.test(name)) this.draw(name, at);
      else {
        things.set(name, this.field.add(name, at));
      }
    }
    this.tellPanes();
    this.boats = new HarbourBoats(this.pieces, this.stone, this.glass);
    const turn = new THREE.Euler();
    this.rooms = new Rooms(Object.keys(HOUSES).flatMap((name) => (this.stands.get(name) ?? []).map((m) => {
      const { x, y, z } = spot.setFromMatrixPosition(m);
      return { name, x, y, z, yaw: turn.setFromRotationMatrix(m, 'YXZ').y };
    })), ground, { physics, field: this.field, pieces: this.pieces, material, things, collide: (g, m) => this.collide(g, m) });
    for (const [name, at] of this.stands) if (!ALONE.test(name)) this.solid(name, at);
    this.group.add(this.field.group, this.boats.group);
    const where = new THREE.Vector3();
    const fires = (names: RegExp, name: string): Fires => new Fires([...burning].filter(([piece]) => names.test(piece)).flatMap(([piece, flames]) => (this.stands.get(piece) ?? []).flatMap((m) => flames.map((f) => {
      const { x, y, z } = where.set(f.x, f.y, f.z).applyMatrix4(m);
      const k = m.getMaxScaleOnAxis();
      return { x, y, z, w: f.w * k, h: f.h * k };
    }))), name);
    this.forge = fires(/shop-smith/, 'forge-fire');
    this.group.add(this.forge.mesh, fires(/oath/, 'oath-fire').mesh, fires(/lighthouse/, 'beacon-fire').mesh);
  }

  private forge!: Fires;

  /** #282: the flames of what stands in the open are taken out of the models before anything is built from them, by piece. */
  private liftAll(): Map<string, Flame[]> {
    const out = new Map<string, Flame[]>();
    for (const [name, piece] of this.pieces) {
      if (!/^cd-(oath|shop-smith|lighthouse).*-glass$/.test(name)) continue;
      const { left, flames } = liftFlames(piece.geometry);
      if (!flames.length) continue;
      this.pieces.set(name, { ...piece, geometry: left });
      if (!/-lite/.test(name)) out.set(name.replace('-glass', ''), flames);
    }
    return out;
  }

  /** Before every frame: where the smith's own room is drawn, its fire burns in there. */
  tend(elapsed: number): void {
    fireTime.value = elapsed % 1000;
    this.forge.mesh.visible = !this.rooms.shows('smith');
  }

  /** Whichever pane is drawn first tells all of them the time of day. */
  private tellPanes(): void {
    for (const o of this.field.group.children) if (o instanceof THREE.Mesh && (o.material === this.glass || o.material === this.shopGlass)) o.onBeforeRender = this.dusk;
  }

  /** The rooms' own file has come (#286): what is to be built ahead of them. */
  furnish(rooms: ReadonlyMap<string, Piece>): THREE.Group {
    const group = this.rooms.furnish(rooms);
    this.tellPanes();
    return group;
  }

  /** The castle's hill: a bastion round its top, a wall along the carriage road. */
  private hill(ground: (x: number, z: number) => number): void {
    const { hill, hillLevel } = KINGDOM.capital;
    const facing = (x: number, z: number): number => Math.atan2(x, z);
    const n = 46;
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * Math.PI * 2;
      const [f, s] = [Math.cos(a) * (hill + 0.4), Math.sin(a) * (hill + 0.4)];
      // Open where the great way, the people's stair and the carriage road come up.
      if (f > 0 && (Math.abs(s) < 20 || (s < 0 && s > -30) || (s > 0 && Math.abs(a - 0.42) < 0.14))) continue;
      const [x, z] = onAxis(f, s);
      const [ox, oz] = onAxis(f * 2, s * 2);
      this.stand('cd-rampart', x, hillLevel + 0.1, z, facing(ox - x, oz - z));
    }
    const road = CARRIAGE.map((c) => c.at);
    for (let i = 1; i < CARRIAGE.length; i++) {
      const [a, b] = [CARRIAGE[i - 1], CARRIAGE[i]];
      const [dx, dz] = [b.at[0] - a.at[0], b.at[1] - a.at[1]];
      const long = Math.hypot(dx, dz);
      const [cx, cz] = onAxis(0);
      for (let k = 0; k < 2; k++) {
        const t = (k + 0.5) / 2;
        const [x, z] = [a.at[0] + dx * t, a.at[1] + dz * t];
        const out = Math.hypot(x - cx, z - cz);
        // On the valley side.
        const [px, pz] = [x + ((x - cx) / out) * 4.5, z + ((z - cz) / out) * 4.5];
        this.stand('cd-parapet', px, a.y + (b.y - a.y) * t, pz, facing(-dz / long, dx / long));
      }
    }
    // The castle's tail: watchtowers down the road's wall, each a little smaller.
    for (const [n, i] of [[0, 28], [1, 21], [2, 14], [3, 7], [4, 1]]) {
      const { at: [x, z], y } = CARRIAGE[i];
      const [cx, cz] = onAxis(0);
      const out = Math.hypot(x - cx, z - cz);
      this.stand('cd-turret', x + ((x - cx) / out) * 5.4, y, z + ((z - cz) / out) * 5.4, facing(x - cx, z - cz), 1.15 - n * 0.08);
    }
    this.plant(road, ground);
  }

  /** Rock, bushes and cypresses on the slopes, in drifts with open grass between them. */
  private plant(road: ReadonlyArray<readonly [number, number]>, ground: (x: number, z: number) => number): void {
    const { hill } = KINGDOM.capital;
    const rnd = mulberry32(58);
    /** What already stands: x, z, the room it takes. */
    const taken: Array<[number, number, number]> = [];
    const sow = (many: number, room: number, gap: number, drift: number, names: readonly string[], sink: number, size: [number, number], outward = false): void => {
      for (let i = 0, set = 0; i < many * 14 && set < many; i++) {
        const [a, r] = [rnd() * Math.PI * 2, hill + 3.5 + rnd() * (HILL_FOOT + 1 - hill - 3.5)];
        const [f, s] = [Math.cos(a) * r, Math.sin(a) * r];
        const [x, z] = onAxis(f, s);
        if (noise2(x * 0.07 + room * 9, z * 0.07) < drift || (f > 0 && Math.abs(s) < (s > 0 ? ASCENT.side + 0.6 : 11.5) + room) || lineDistance(road, x, z) < gap || (f > 0 && lineDistance(STAIR, x, z) < 4 + room)) continue;
        if (r > HILL_FOOT - 8 && Math.min(Math.abs(f), Math.abs(s)) < 11) continue;
        if (taken.some(([tx, tz, tr]) => Math.hypot(tx - x, tz - z) < tr + room)) continue;
        taken.push([x, z, room]);
        const [ox, oz] = onAxis(f * 2, s * 2);
        const k = size[0] + rnd() * (size[1] - size[0]);
        this.stand(names[Math.floor(rnd() * names.length)], x, ground(x, z) - sink * k, z, outward ? Math.atan2(ox - x, oz - z) : rnd() * 6, k);
        set++;
      }
    };
    sow(34, 3.2, 9.5, 0.42, ['cd-crag-a', 'cd-crag-b'], 0.9, [0.75, 1.25], true);
    sow(210, 1.1, 6.6, 0.2, ['cd-cypress-a', 'cd-cypress-b'], 0.2, [0.85, 1.25]);
    sow(900, 0.75, 6.4, 0.22, ['cd-bush-a', 'cd-bush-a', 'cd-bush-b'], 0.25, [0.7, 1.5]);
  }

  /** Every lamp a warm island on the stones by night; taverns, shops and gates have theirs. No light of three's: `GlowMap`. */
  private lights(city: readonly Stand[]): void {
    const warm = new THREE.Color(1, 0.6, 0.26);
    const cool = new THREE.Color(0.1, 0.72, 0.78);
    const glow = (x: number, y: number, z: number, reach: number, power: number): void => void glowMap.glows.push({ x, y, z, reach, color: warm, power });
    const p = new THREE.Vector3();
    for (const m of this.stands.get('cd-lamp') ?? []) {
      p.setFromMatrixPosition(m);
      glow(p.x, p.y + 1, p.z, 9.5, 1.25);
    }
    // Up the great stair: a lantern on every pier, two lamps in the niches of each garden's wall.
    for (const side of [-1, 1]) {
      const [fx, fz] = onAxis(156, side * 7);
      glow(fx, 25.6, fz, 9, 1.7);
      for (const [f, y] of ASCENT.line.slice(1)) {
        const [x, z] = onAxis(Math.max(f, 62.8), side * 5.4);
        glow(x, y + 0.9, z, 8, 1.5);
      }
    }
    for (const [side, f, , y] of ASCENT.gardens) {
      const [x, z] = onAxis(f + 1.2, side * 13);
      glow(x, y - 2.4, z, 6.5, 1.2);
    }
    for (const { name, x, y, z, yaw, size, power } of city) {
      const [fx, fz] = [Math.sin(yaw), Math.cos(yaw)];
      if (name === 'cd-light') glow(x, y, z, size, power ?? 1);
      // Its file's x is `(fz, -fx)` here, its y runs away from the front.
      if (name === 'cd-campus') for (const [x0, x1, y0, y1, top] of SCHOOL_HALLS) addShelter({ x: x + (fz * (x0 + x1)) / 2, z: z - (fx * (x0 + x1)) / 2, yaw, half: (x1 - x0) / 2, from: -y1, to: -y0, floor: y, top: y + top });
      if (name === 'cd-court') {
        // Under the portal's crystal light, in both arcades, before the steps.
        for (const [side, ahead, reach, power] of [[0, 1.2, 4.5, 0.8], [7.6, 1.8, 4.6, 1], [-7.6, 1.8, 4.6, 1], [0, 11, 5, 0.5]]) glow(x + fx * ahead + fz * side, y + 1.2, z + fz * ahead - fx * side, reach, power);
      } else if (name === 'cd-tavern') glow(x + fx * 5.5, y + 1.4, z + fz * 5.5, 10, 2.2);
      else if (name.startsWith('cd-shop')) for (const [side, up, ahead, reach, power] of SHOP_LIGHTS[name.slice(8)] ?? []) glow(x + fx * ahead + fz * side, y + up, z + fz * ahead - fx * side, reach, power);
      else if (name === 'cd-fishstall') glow(x + fx * 1.2, y + 1.5, z + fz * 1.2, 7, 1.4);
      else if (name === 'cd-pier-end') mood.lamps.push({ x: x + fx * 5, y: y + 4, z: z + fz * 5, reach: 14, color: warm, power: 1.5 });
      else if (name === 'cd-crane') glow(x + fx * 0.7 + fz * 1.4, y + 2.2, z + fz * 0.7 - fx * 1.4, 7, 1.3);
      else if (name === 'cd-lighthouse') {
        // The fire in the dragon's mouth is seen from far over the sea; its door has two lamps.
        mood.lamps.push({ x: x + fx * 3, y: y + 30.5, z: z + fz * 3, reach: 34, color: new THREE.Color(1, 0.62, 0.26), power: 1.6 });
        glow(x - fx * 6, y + 5.6, z - fz * 6, 9, 1.8);
        glow(x - fx * 12, y + 1.2, z - fz * 12, 8, 1);
      }
      else if (/^cd-stall/.test(name)) glow(x + fx * 0.9, y + 1.3, z + fz * 0.9, 7.5, 1.1);
      else if (/armoury|feast|regalia/.test(name)) glow(x + fx * 3, y + 1.6, z + fz * 3, 9.5, 2.2);
      else if (/gate$/.test(name)) for (const s of [-1, 1]) glow(x + fx * 9 - fz * 6 * s, y + 2, z + fz * 9 + fx * 6 * s, 13, 2.4);
      else if (name === 'cd-fountain-great') {
        // The water's own light on the stones, wide and cool; round it the lanterns on the kerb, warm and close.
        glowMap.glows.push({ x, y: y + 0.6, z, reach: 19, color: cool, power: 1.25 });
        for (let i = 0; i < 4; i++) for (const a of [0.36, 0.89, 1.24]) glow(x + Math.cos(a + yaw + i * HALF) * 7.8, y + 0.8, z - Math.sin(a + yaw + i * HALF) * 7.8, 3.4, 1.1);
      } else if (name === 'cd-fountain') glow(x, y + 1.5, z, 15, 0.8);
      else if (name === 'cd-bridge') for (const a of [-10, 10]) for (const b of [-12, 0, 12]) glow(x + (fx * b + fz * a) * size, y + 2 * size, z + (fz * b - fx * a) * size, 8.5, 1.5);
      else if (name === 'cd-oath') glow(x + fx * 3, y + 1.5, z + fz * 3, 11, 2.4);
    }
    // The lantern beside every house's door lights its wall and the step. Last: where there are too many, these go first.
    for (const [name, [side, ahead]] of Object.entries(DOOR_LAMPS)) {
      for (const m of this.stands.get(name) ?? []) {
        p.set(side, 1.7, ahead).applyMatrix4(m);
        glow(p.x, p.y, p.z, 3.8, 1.25);
      }
    }
    for (const [name, [side, ahead]] of Object.entries(SHOP_LAMPS)) {
      for (const m of this.stands.get(name) ?? []) {
        p.set(side, 1.4, ahead).applyMatrix4(m);
        glow(p.x, p.y, p.z, 3.8, 0.6);
      }
    }
  }

  private readonly dusk = (): void => {
    const lit = Math.min(1, mood.shares[2] * 0.55 + mood.shares[3]);
    this.glass.emissiveIntensity = 0.06 + lit * 0.85;
    this.warmStone.emissive.setRGB(0.44 * lit, 0.25 * lit, 0.09 * lit);
    this.stallWares.emissive.setRGB(0.14 * lit, 0.11 * lit, 0.075 * lit);
    this.shopWares.emissive.setRGB(0.52 * lit, 0.4 * lit, 0.26 * lit);
    this.keep.emissive.setRGB(1, 0.66, 0.24).multiplyScalar(lit * 1.05);
    shopLight.value.set(lit, 0.93 + 0.07 * Math.sin(performance.now() * 0.011) * Math.sin(performance.now() * 0.0047));
    this.glass.color.setRGB(0.24 + lit * 0.76, 0.46 + lit * 0.54, 1.25 - lit * 0.25);
  };

  private stand(name: string, x: number, y: number, z: number, yaw: number, size = 1): void {
    const m = new THREE.Matrix4().makeRotationY(yaw).scale(new THREE.Vector3(size, size, size)).setPosition(x, y, z);
    const list = this.stands.get(name);
    if (list) list.push(m);
    else this.stands.set(name, [m]);
  }

  private draw(name: string, at: THREE.Matrix4[]): void {
    for (const part of [name, `${name}-glass`]) {
      const piece = this.pieces.get(part);
      if (!piece) continue;
      const own = part === name;
      const mesh = new THREE.InstancedMesh(piece.geometry, own ? (KEEP.test(name) ? this.keep : CASTLE.has(name) ? this.castleStone : name === 'cd-street' || name === 'cd-inlay' ? this.ways : this.stone) : this.glass, at.length);
      if (mesh.material === this.glass) mesh.onBeforeRender = this.dusk;
      at.forEach((m, i) => {
        mesh.setMatrixAt(i, m);
        if (own && name !== 'cd-inlay') this.collide(piece.geometry, m);
      });
      mesh.name = part;
      mesh.castShadow = own;
      mesh.receiveShadow = own;
      mesh.computeBoundingSphere();
      this.group.add(mesh);
    }
  }

  /** Houses are walked against in their light version, trees by their stem, bushes not at all. */
  private solid(name: string, at: readonly THREE.Matrix4[]): void {
    if (name.startsWith('cd-bush')) return;
    const g = name.startsWith('cd-tree') ? STEM : (WHOLE.test(name) ? this.pieces.get(name) : (this.pieces.get(`${name}-lite`) ?? this.pieces.get(name)))?.geometry;
    // Chairs, stands and barrels: too small for the light version, but nobody walks through them.
    const about = this.pieces.get(`${name}-solid`)?.geometry;
    const opened = g && HOUSES[name] ? Rooms.opened(name, g) : g;
    for (const m of at) for (const shape of [opened !== g && this.rooms.at(m) ? opened : g, about]) if (shape) this.collide(shape, m);
  }

  private collide(g: THREE.BufferGeometry, m: THREE.Matrix4): void {
    if (!g.boundingSphere) g.computeBoundingSphere();
    const ball = g.boundingSphere!.clone().applyMatrix4(m);
    this.physics.addTrimeshLater({ x: ball.center.x, z: ball.center.z, r: ball.radius }, (): MeshShape => {
      const src = g.getAttribute('position');
      const p = new THREE.Vector3();
      const v = new Float32Array(src.count * 3);
      for (let i = 0; i < src.count; i++) p.fromBufferAttribute(src, i).applyMatrix4(m).toArray(v, i * 3);
      return { v, index: g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({ length: src.count }, (_, i) => i) };
    });
  }
}
