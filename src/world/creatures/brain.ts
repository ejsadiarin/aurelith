/**
 * How the creatures behave (#140). Pure and seeded: a brain is told where the
 * hero is and what was loud, and says where its body is and what it does.
 * Nothing in the game can touch them; they only ever move away.
 */

export interface Land {
  ground(x: number, z: number): number;
  /** Free of water, trunks and walls for something this wide (m from its middle). */
  open(x: number, z: number, bulk: number): boolean;
  /** Trodden or paved: small pets are lost in the grass. */
  road(x: number, z: number): boolean;
  /** The water's level there; -Infinity on dry land. */
  water?(x: number, z: number): number;
  /** Roofs' ridges and chimneys. */
  roofs?(): ReadonlyArray<{ x: number; y: number; z: number }>;
}

/** How a kind takes to water: keeps out of it, stands in the shallows, or lives on it. */
export type Wet = 'dry' | 'wade' | 'swim';

/** Room for it there? */
export function room(land: Land, x: number, z: number, bulk: number, wet: Wet = 'dry'): boolean {
  if (wet === 'dry' || !land.water) return land.open(x, z, bulk);
  const deep = land.water(x, z) - land.ground(x, z);
  if (wet === 'wade') return deep > 0.02 && deep < 0.42;
  // A swimmer keeps its whole length off the bank.
  if (deep < 0.3) return false;
  for (let k = 0; k < 4; k++) if (land.water(x + Math.sin(k * 1.571) * bulk, z + Math.cos(k * 1.571) * bulk) - land.ground(x + Math.sin(k * 1.571) * bulk, z + Math.cos(k * 1.571) * bulk) < 0.12) return false;
  return true;
}

export interface Body {
  x: number;
  y: number;
  z: number;
  /** Facing: +z at 0. */
  yaw: number;
  /** Nose up, wing down (rad). */
  pitch: number;
  roll: number;
  clip: string;
  /** Playback rate of the clip. */
  pace: number;
}

/** What disturbs them: the hero's place and speed, and the last loud blow (`loud` s ago). */
export interface Stir {
  x: number;
  y: number;
  z: number;
  speed: number;
  bang: { x: number; z: number; age: number } | null;
  /** Night, as a share: birds stay on their perches. */
  dark?: number;
}

export interface Brain {
  readonly body: Body;
  update(dt: number, stir: Stir, land: Land): void;
}

const TAU = Math.PI * 2;
const turnTo = (from: number, to: number, most: number): number => {
  const d = ((((to - from + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
  return from + Math.max(-most, Math.min(most, d));
};
const ease = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);

/** Too close for comfort? Someone running is noticed from farther off. */
function fright(b: Body, stir: Stir, shy: number): boolean {
  if (stir.bang && stir.bang.age < 1.5 && Math.hypot(stir.bang.x - b.x, stir.bang.z - b.z) < 34) return true;
  if (Math.abs(stir.y - b.y) > 9) return false;
  return Math.hypot(stir.x - b.x, stir.z - b.z) < shy * (1 + Math.min(1, stir.speed / 11) * 0.8);
}

/* Birds -------------------------------------------------------------------- */

export interface Perch {
  x: number;
  z: number;
  /** Height of a post or roof; absent: the ground there. */
  y?: number;
}

export interface BirdWays {
  perches: readonly Perch[];
  /** Middle of the round it flies, its size and height over the ground there. */
  round: { x: number; z: number; r: number; y: number };
  shy: number;
  speed: number;
  /** Seconds in the air and on the ground (from, to). Never lands: ground [0, 0]. */
  air: [number, number];
  rest: [number, number];
  /** Metres a second the walk clip covers. */
  stroll: number;
  /** Seconds the take-off and landing clips last. */
  rise: number;
  settle: number;
  /** Clips it plays now and then while it stands. */
  habits?: readonly string[];
  wet?: Wet;
  /** It hops where others walk. */
  hops?: boolean;
  /** Works through the night too. */
  nightly?: boolean;
}

/** Perches taken, shared by a flock. */
export type Taken = Set<number>;

export class Bird implements Brain {
  readonly body: Body = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, clip: 'idle', pace: 1 };
  state: 'stand' | 'walk' | 'hop' | 'rise' | 'fly' | 'home' | 'land' = 'stand';
  private clock = 0;
  private seat = -1;
  private speed = 0;
  private climb = 0;
  private readonly lean: number;
  private readonly up: number;

  constructor(
    private readonly ways: BirdWays,
    private readonly taken: Taken,
    private readonly rnd: () => number,
    land: Land,
  ) {
    this.lean = rnd() < 0.5 ? -1 : 1;
    this.up = (rnd() - 0.5) * 7;
    this.body.yaw = rnd() * TAU;
    const at = ways.rest[1] > 0 && rnd() < 0.72 ? this.choose({ x: 1e6, y: 0, z: 1e6, speed: 0, bang: null }) : -1;
    if (at >= 0) {
      this.sit(at, land);
      return;
    }
    const a = rnd() * TAU;
    const { round } = ways;
    this.body.x = round.x + Math.cos(a) * round.r;
    this.body.z = round.z + Math.sin(a) * round.r;
    this.body.y = Math.max(0, land.ground(round.x, round.z)) + round.y + this.up;
    this.body.yaw = Math.atan2(-Math.sin(a) * this.lean, Math.cos(a) * this.lean);
    this.speed = ways.speed;
    this.enter('fly', this.between(ways.air));
  }

  get flying(): boolean {
    return this.state === 'fly' || this.state === 'home' || this.state === 'rise' || this.state === 'land';
  }

  private between([a, b]: [number, number]): number {
    return a + (b - a) * this.rnd();
  }

  private enter(state: Bird['state'], seconds: number): void {
    this.state = state;
    this.clock = seconds;
  }

  /** A free perch well away from the hero, near ones first by chance. */
  private choose(stir: Stir): number {
    const { perches, shy } = this.ways;
    for (let k = 0; k < 8 && perches.length > 0; k++) {
      const i = Math.floor(this.rnd() * perches.length);
      if (!this.taken.has(i) && Math.hypot(perches[i].x - stir.x, perches[i].z - stir.z) > shy * 2.6) return i;
    }
    return -1;
  }

  private height(i: number, land: Land): number {
    const p = this.ways.perches[i];
    return p.y ?? land.ground(p.x, p.z);
  }

  private sit(i: number, land: Land): void {
    this.take(i);
    const p = this.ways.perches[i];
    Object.assign(this.body, { x: p.x, z: p.z, y: this.height(i, land), pitch: 0, roll: 0 });
    this.speed = this.climb = 0;
    this.enter('stand', this.between([1, 6]));
  }

  private take(i: number): void {
    this.taken.delete(this.seat);
    this.seat = i;
    if (i >= 0) this.taken.add(i);
  }

  private stay = 0;
  private habit = 'idle';

  update(dt: number, stir: Stir, land: Land): void {
    const b = this.body;
    const { ways } = this;
    this.clock -= dt;
    if (!this.flying) {
      this.stay += dt;
      if (fright(b, stir, ways.shy) || (!(stir.dark! > 0.6 && !ways.nightly) && this.stay > ways.rest[0] + (ways.rest[1] - ways.rest[0]) * ((this.seat * 0.37) % 1))) {
        this.stay = 0;
        // Up and away from whoever comes.
        const away = Math.atan2(b.x - stir.x, b.z - stir.z);
        if (Math.hypot(b.x - stir.x, b.z - stir.z) < 30) b.yaw = turnTo(b.yaw, away, 1.9);
        this.take(-1);
        this.enter('rise', ways.rise);
        this.speed = 1.5;
      }
    }
    b.pace = 1;
    switch (this.state) {
      case 'stand':
        b.clip = this.habit;
        if (this.clock <= 0) {
          this.habit = ways.habits && this.rnd() < 0.55 ? ways.habits[Math.floor(this.rnd() * ways.habits.length)] : 'idle';
          // On a post there is nowhere to walk to.
          const still = ways.perches[this.seat]?.y !== undefined || this.rnd() < 0.35;
          if (still) this.enter('stand', this.between([2, 7]));
          else {
            this.habit = 'idle';
            this.enter(ways.hops || (!ways.wet && this.rnd() < 0.25) ? 'hop' : 'walk', this.between([0.9, 2.6]));
            b.yaw += (this.rnd() - 0.5) * 2.4;
          }
        }
        break;
      case 'walk':
      case 'hop': {
        b.clip = this.state;
        const step = ways.stroll * dt;
        const nx = b.x + Math.sin(b.yaw) * step;
        const nz = b.z + Math.cos(b.yaw) * step;
        const home = ways.perches[this.seat];
        if (!room(land, nx, nz, 0.3, ways.wet) || Math.hypot(nx - home.x, nz - home.z) > 5) b.yaw += 2.4 * dt * 4;
        else {
          b.x = nx;
          b.z = nz;
        }
        b.y = land.ground(b.x, b.z);
        if (this.clock <= 0) this.enter('stand', this.between([2, 8]));
        break;
      }
      case 'rise':
        b.clip = 'rise';
        this.wing(dt, b.yaw, ways.speed, 3.2);
        if (this.clock <= 0) this.enter('fly', this.between(ways.air));
        break;
      case 'fly': {
        const { round } = ways;
        const dx = b.x - round.x;
        const dz = b.z - round.z;
        const far = Math.hypot(dx, dz) || 1;
        // Round the middle, drawn in or out to its own ring.
        const ring = round.r * (0.65 + 0.5 * Math.abs(this.up / 3.5));
        const pull = Math.max(-1, Math.min(1, (far - ring) / 14));
        const aim = Math.atan2((-dz * this.lean) / far - (dx / far) * pull, (dx * this.lean) / far - (dz / far) * pull);
        const high = Math.max(0, land.ground(round.x, round.z)) + round.y + this.up + Math.sin(this.clock * 0.37) * 2;
        this.wing(dt, aim, ways.speed, Math.max(-1.6, Math.min(2.6, (high - b.y) * 0.5)));
        if (this.clock <= 0) {
          const i = ways.rest[1] > 0 ? this.choose(stir) : -1;
          if (i >= 0) {
            this.take(i);
            this.enter('home', 40);
          } else this.clock = this.between([5, 12]);
        }
        break;
      }
      case 'home': {
        const p = ways.perches[this.seat];
        const y = this.height(this.seat, land);
        const flat = Math.hypot(p.x - b.x, p.z - b.z);
        // Someone stands there now: think again.
        if (Math.hypot(p.x - stir.x, p.z - stir.z) < ways.shy * 1.6 || this.clock <= 0) {
          this.take(-1);
          this.enter('fly', this.between([6, 14]));
          break;
        }
        const reach = ways.settle * ways.speed * 0.42;
        if (flat < reach + 0.6) {
          this.from = { x: b.x, y: b.y, z: b.z, yaw: b.yaw };
          this.enter('land', ways.settle);
          break;
        }
        const speed = ways.speed * Math.min(1, 0.55 + flat / 40);
        this.wing(dt, Math.atan2(p.x - b.x, p.z - b.z), speed, ((y + 1.2 + Math.max(0, flat - reach) * 0.16 - b.y) * speed) / Math.max(3, flat), flat < 16 ? 4 : 1.6);
        break;
      }
      case 'land': {
        b.clip = 'land';
        const p = ways.perches[this.seat];
        const t = Math.min(1, 1 - this.clock / ways.settle);
        const k = 1 - (1 - t) ** 2;
        const f = this.from;
        b.x = f.x + (p.x - f.x) * k;
        b.z = f.z + (p.z - f.z) * k;
        b.y = f.y + (this.height(this.seat, land) - f.y) * t * t * (3 - 2 * t);
        b.pitch += (0 - b.pitch) * ease(5, dt);
        b.roll += (0 - b.roll) * ease(5, dt);
        if (this.clock <= 0) this.sit(this.seat, land);
        break;
      }
    }
  }

  private from = { x: 0, y: 0, z: 0, yaw: 0 };

  /** One moment of flight toward a heading; wings beat to climb and rest to glide. */
  private wing(dt: number, aim: number, speed: number, climb: number, agility = 1.1): void {
    const b = this.body;
    const before = b.yaw;
    b.yaw = turnTo(b.yaw, aim, agility * dt);
    this.speed += (speed - this.speed) * ease(1.4, dt);
    this.climb += (climb - this.climb) * ease(1.8, dt);
    b.x += Math.sin(b.yaw) * this.speed * dt;
    b.z += Math.cos(b.yaw) * this.speed * dt;
    b.y += this.climb * dt;
    const turn = dt > 0 ? (b.yaw - before) / dt : 0;
    b.roll += (Math.max(-0.75, Math.min(0.75, -turn * 0.8)) - b.roll) * ease(3, dt);
    b.pitch += (Math.atan2(this.climb, Math.max(1, this.speed)) * 0.7 - b.pitch) * ease(3, dt);
    if (this.state === 'rise') return;
    const beats = this.climb > 0.35 || (b.clip === 'flap' && this.climb > -0.1);
    b.clip = beats ? 'flap' : 'glide';
    b.pace = beats ? 0.9 + Math.min(0.5, this.climb * 0.16) : 1;
  }
}

/* On four legs -------------------------------------------------------------- */

export interface Gait {
  clip: string;
  /** Speed (m/s) at which its feet do not slide. */
  speed: number;
  /** Played this much faster than that asks for: bounding covers more ground than its feet do. */
  quick?: number;
}

export interface BeastWays {
  home: { x: number; z: number; r: number };
  shy: number;
  walk: Gait;
  run: Gait;
  /** What it does when nothing is wanted of it: clip, seconds (from, to), how often. */
  rests: ReadonlyArray<{ clip: string; for: [number, number]; often: number }>;
  /** Metres it runs before it stops to look back. */
  flight: number;
  /** Stops and watches from this far, × shy (0: never). */
  wary: number;
  watch: string;
  /** Half its length: how far it keeps from trunks and walls (m). */
  bulk: number;
  /** Lets itself be petted (#148): village pets trust anyone, wild ones whoever stood still a while. */
  pet?: { tame: boolean; reach: number; clip: string };
  /** Rests and strolls on streets and paths only. */
  onRoads?: boolean;
  wet?: Wet;
}

/** Who a tamed one belongs to (#148): it walks beside them, or waits at its home. */
export interface Master {
  order: 'follow' | 'home';
  home: { x: number; z: number; r: number };
  /** Its place beside them: first, second, third. */
  place: number;
}
/** Farther than this (m) it turns up again behind them. */
const LOST = 42;

export class Beast implements Brain {
  readonly body: Body;
  state: 'rest' | 'walk' | 'watch' | 'run' | 'come' | 'pet' | 'heel' = 'rest';
  /** Tamed: whose it is. */
  master: Master | null = null;
  private stuck = 0;
  /** As it was before anyone tamed it. */
  private readonly born: BeastWays;
  private clock: number;
  private rest: string;
  private speed = 0;
  private toX = 0;
  private toZ = 0;
  private slope = 0;
  /** Seconds someone has stood quietly near, and seconds it still remembers a kind hand. */
  private calm = 0;
  private fond = 0;
  private came = false;
  /** Another of its kind is with them already: it keeps its distance. */
  held = false;
  private side = 1;

  constructor(
    private ways: BeastWays,
    private readonly rnd: () => number,
    land: Land,
  ) {
    let x = ways.home.x;
    let z = ways.home.z;
    for (let k = 0; k < 60; k++) {
      const a = rnd() * TAU;
      const r = Math.sqrt(rnd()) * ways.home.r;
      x = ways.home.x + Math.cos(a) * r;
      z = ways.home.z + Math.sin(a) * r;
      if (this.room(land, x, z) && (!ways.onRoads || land.road(x, z))) break;
    }
    this.body = { x, y: this.ground(land, x, z), z, yaw: rnd() * TAU, pitch: 0, roll: 0, clip: 'idle', pace: 1 };
    this.born = ways;
    this.rest = ways.rests[0].clip;
    this.clock = rnd() * 4;
    this.pick();
  }

  private room(land: Land, x: number, z: number): boolean {
    // Beside someone it swims where it must.
    if (this.master?.order === 'follow' && land.water && land.water(x, z) > -Infinity) return true;
    return room(land, x, z, this.ways.bulk, this.ways.wet);
  }

  private ground(land: Land, x: number, z: number): number {
    if (this.master && land.water) return Math.max(land.ground(x, z), land.water(x, z) - this.ways.bulk * 0.42);
    return this.ways.wet === 'swim' && land.water ? Math.max(land.ground(x, z), land.water(x, z)) : land.ground(x, z);
  }

  private pick(): void {
    let r = this.rnd() * this.ways.rests.reduce((n, q) => n + q.often, 0);
    const kind = this.ways.rests.find((q) => (r -= q.often) <= 0) ?? this.ways.rests[0];
    this.rest = kind.clip;
    this.clock = kind.for[0] + (kind.for[1] - kind.for[0]) * this.rnd();
  }

  /** Somewhere free to go: about home, or away from (ax, az). */
  private aim(land: Land, away: { x: number; z: number } | null): boolean {
    const b = this.body;
    const { home, flight } = this.ways;
    for (let k = 0; k < (away || !this.ways.onRoads ? 14 : 40); k++) {
      let x: number;
      let z: number;
      if (away) {
        const a = Math.atan2(b.x - away.x, b.z - away.z) + (this.rnd() - 0.5) * (0.5 + k * 0.3);
        x = b.x + Math.sin(a) * flight;
        z = b.z + Math.cos(a) * flight;
      } else {
        const a = this.rnd() * TAU;
        const r = Math.sqrt(this.rnd()) * home.r;
        x = home.x + Math.cos(a) * r;
        z = home.z + Math.sin(a) * r;
      }
      let free = this.room(land, x, z) && (away !== null || !this.ways.onRoads || land.road(x, z));
      const n = Math.max(2, Math.ceil(Math.hypot(x - b.x, z - b.z) / 1.5));
      for (let i = 1; i < n && free; i++) free = this.room(land, b.x + ((x - b.x) * i) / n, b.z + ((z - b.z) * i) / n);
      if (!free) continue;
      this.toX = x;
      this.toZ = z;
      return true;
    }
    return false;
  }

  /** Toward someone, round whatever stands between: the least turn that is free, on the side it took before. */
  private around(to: { x: number; z: number }, land: Land): void {
    const b = this.body;
    const aim = Math.atan2(to.x - b.x, to.z - b.z);
    const free = (a: number): boolean => [0.06, 0.3, 0.7, 1.2].every((d) => this.room(land, b.x + Math.sin(a) * d, b.z + Math.cos(a) * d));
    let way = aim;
    for (let k = 0; k < 13; k++) {
      const turn = Math.ceil(k / 2) * 0.35 * (k % 2 ? this.side : -this.side);
      if (!free(aim + turn)) continue;
      way = aim + turn;
      if (Math.abs(turn) > 0.3) this.side = Math.sign(turn);
      break;
    }
    this.toX = b.x + Math.sin(way) * 2;
    this.toZ = b.z + Math.cos(way) * 2;
  }

  /** Went up to whoever stands there. */
  get visiting(): boolean {
    return this.came || this.state === 'pet';
  }

  /** Wild again, and back where it lives. */
  free(land: Land): void {
    if (!this.master) return;
    this.master = null;
    this.ways = this.born;
    this.fond = this.calm = 0;
    this.place(this.ways.home.x, this.ways.home.z, land);
    this.state = 'rest';
    this.pick();
  }

  /** From now on it is someone's: at ease with them for good. */
  tame(master: Master): void {
    this.master = master;
    this.ways = { ...this.ways, home: master.home, onRoads: false, pet: this.ways.pet && { ...this.ways.pet, tame: true } };
    if (this.state !== 'pet') this.obey(master.order);
  }

  obey(order: Master['order']): void {
    if (!this.master) return;
    this.master.order = order;
    this.stuck = 0;
    if (order === 'follow') this.state = 'heel';
    else {
      this.state = 'rest';
      this.pick();
    }
  }

  /** Sent off: it runs from where they stand, toward home. */
  depart(land: Land, from: { x: number; z: number }): void {
    if (!this.aim(land, from)) return;
    this.state = 'run';
    this.clock = 7;
  }

  /** Put down somewhere, standing. */
  place(x: number, z: number, land: Land): void {
    Object.assign(this.body, { x, z, y: this.ground(land, x, z) });
    this.speed = this.stuck = 0;
  }

  /** Beside whoever it follows: at their pace, round what stands between, and close by when they stop. */
  private heel(dt: number, stir: Stir, land: Land): void {
    const b = this.body;
    const { ways, master } = this;
    const gap = Math.hypot(stir.x - b.x, stir.z - b.z);
    const flying = stir.y - Math.max(land.ground(stir.x, stir.z), land.water?.(stir.x, stir.z) ?? -Infinity) > 5;
    if (gap > LOST || this.stuck > 2.5) {
      if (flying) {
        b.clip = 'idle';
        return;
      }
      // Up from behind, out of their sight.
      for (let k = 0; k < 24; k++) {
        const a = Math.atan2(stir.x - this.toX, stir.z - this.toZ) + Math.PI + (this.rnd() - 0.5) * (0.6 + k * 0.25);
        const d = 11 + this.rnd() * 4;
        const [x, z] = [stir.x + Math.sin(a) * d, stir.z + Math.cos(a) * d];
        if (!this.room(land, x, z)) continue;
        this.place(x, z, land);
        b.yaw = a + Math.PI;
        break;
      }
      this.stuck = 0;
      return;
    }
    const near = (ways.pet?.reach ?? 1) + 0.9 + master!.place * 0.7;
    const going = this.speed > 0.25;
    let want = 0;
    if (gap > near + (going ? 0 : 1.1)) {
      // A place of its own at their side, not all on one line.
      const side = Math.atan2(b.x - stir.x, b.z - stir.z) + (master!.place % 2 ? 0.5 : -0.5) * Math.min(1, gap / 6);
      this.around({ x: stir.x + Math.sin(side) * near * 0.8, z: stir.z + Math.cos(side) * near * 0.8 }, land);
      const walk = ways.walk.speed;
      want = gap > 5 || stir.speed > walk * 2 ? Math.max(walk, Math.min(Math.max(ways.run.speed, stir.speed * 1.25), stir.speed + (gap - near) * 1.1)) : walk * Math.min(1.6, 0.8 + (gap - near) * 0.4);
      b.yaw = turnTo(b.yaw, Math.atan2(this.toX - b.x, this.toZ - b.z), (3 + this.speed * 0.5) * dt);
      this.rest = 'idle';
      this.clock = 1.5 + this.rnd() * 2;
    } else {
      // Stopped: it looks up at them, then settles.
      if (this.clock > 0 && this.rest === 'idle') b.yaw = turnTo(b.yaw, Math.atan2(stir.x - b.x, stir.z - b.z), 2 * dt);
      if (this.clock <= 0) this.pick();
      b.clip = this.rest;
      b.pace = 1;
    }
    const was = [b.x, b.z];
    this.move(dt, want, land);
    if (want > 0) this.stuck = Math.hypot(b.x - was[0], b.z - was[1]) < want * dt * 0.2 ? this.stuck + dt : Math.max(0, this.stuck - dt * 2);
  }

  /** At ease with whoever stands there. */
  get easy(): boolean {
    const { pet } = this.ways;
    return pet !== undefined && (pet.tame || this.fond > 0 || this.calm > 4);
  }

  /** Near enough, and willing, to be petted. */
  willing(stir: Stir): boolean {
    const { pet } = this.ways;
    if (!pet || !this.easy || this.state === 'run' || (this.state === 'pet' && this.clock > 1)) return false;
    return stir.speed < 3 && Math.abs(stir.y - this.body.y) < 1.5 && Math.hypot(stir.x - this.body.x, stir.z - this.body.z) < pet.reach + (this.state === 'rest' && this.rest === 'sleep' ? 0.35 : 0.9);
  }

  /** Under the hand: petted, and done stepping up to it. */
  get settled(): boolean {
    return this.state === 'pet' && this.speed < 0.15 && this.clock > 0.5;
  }

  /** How near whoever strokes it kneels, m. */
  get armsLength(): number {
    return this.ways.pet?.reach ?? 0;
  }

  /** A kind hand: it turns to it, leans in and stays a while. */
  pet(): void {
    // One that lies asleep wakes and sits up into the hand: down there no hand comes to rest on it (#235).
    this.rest = 'idle';
    this.state = 'pet';
    this.clock = 4.2;
    this.fond = 120;
  }

  update(dt: number, stir: Stir, land: Land): void {
    const b = this.body;
    const { ways } = this;
    this.clock -= dt;
    const gap = Math.hypot(stir.x - b.x, stir.z - b.z);
    this.fond = Math.max(0, this.fond - dt);
    if (gap > 16 || stir.speed > 3) {
      this.calm = 0;
      this.came = false;
    } else if (stir.speed < 0.5) this.calm += dt;
    // At ease, only a loud blow or someone dashing at it drives it off.
    const loud = stir.bang !== null && stir.bang.age < 1.5 && Math.hypot(stir.bang.x - b.x, stir.bang.z - b.z) < 34;
    if (loud && !this.master) this.fond = this.calm = 0;
    // Its own person's fights don't drive a companion off.
    const scared = this.master === null && (loud || (this.easy ? stir.speed > 10 && gap < Math.min(3, ways.shy) : fright(b, stir, ways.shy)));
    if (scared && this.state !== 'run') {
      const from = stir.bang && stir.bang.age < 1.5 ? stir.bang : stir;
      if (this.aim(land, from)) {
        this.state = 'run';
        this.clock = 9;
      }
    }
    if (this.master?.order === 'follow' && this.state !== 'pet') {
      this.state = 'heel';
      this.heel(dt, stir, land);
      b.roll += (0 - b.roll) * ease(7, dt);
      return;
    }
    const near = gap;
    let want = 0;
    let lean = 0;
    b.pace = 1;
    // Someone stands there quietly: it comes to see, once.
    if (ways.pet && !this.came && !this.held && this.easy && this.calm > 1.5 && near < 11 && near > ways.pet.reach + 0.3 && (this.state === 'watch' || (this.state === 'rest' && this.rest !== 'sleep'))) {
      this.came = true;
      this.state = 'come';
      this.clock = 24;
    }
    switch (this.state) {
      case 'rest':
        b.clip = this.rest;
        if (ways.wary > 0 && near < ways.shy * ways.wary && this.rest !== 'sleep') {
          this.state = 'watch';
          this.clock = 3 + this.rnd() * 4;
        } else if (this.clock <= 0) {
          if (this.rnd() < 0.45 && this.aim(land, null)) {
            this.state = 'walk';
            this.clock = 25;
          } else this.pick();
        }
        break;
      case 'watch':
        b.clip = ways.watch;
        b.yaw = turnTo(b.yaw, Math.atan2(stir.x - b.x, stir.z - b.z), 1.6 * dt);
        if (this.clock <= 0) {
          this.state = 'rest';
          this.pick();
        }
        break;
      case 'come':
        // Up to whoever waits there, and no nearer than a hand reaches.
        this.around(stir, land);
        want = ways.walk.speed;
        if (near < ways.pet!.reach || stir.speed > 3) {
          want = 0;
          this.state = 'watch';
          this.clock = 9;
        }
        break;
      case 'pet': {
        if (near > ways.pet!.reach + 0.08 && this.clock > 2.2) {
          // The last step into the hand is its own.
          this.around(stir, land);
          want = ways.walk.speed;
        } else {
          b.clip = ways.pet!.clip;
          b.yaw = turnTo(b.yaw, Math.atan2(stir.x - b.x, stir.z - b.z), 2.6 * dt);
          lean = Math.sin(this.clock * 2.6) * 0.075 * Math.min(1, this.clock, 4.2 - this.clock);
        }
        if (this.clock <= 0 || near > ways.pet!.reach + 1.6) {
          this.state = this.master?.order === 'follow' ? 'heel' : 'watch';
          this.clock = 5;
        }
        break;
      }
      case 'walk':
        want = ways.walk.speed;
        break;
      case 'run':
        want = ways.run.speed;
        break;
    }
    if (want > 0) {
      const left = Math.hypot(this.toX - b.x, this.toZ - b.z);
      if ((left < 0.7 && this.state !== 'come' && this.state !== 'pet') || this.clock <= 0) {
        // Ran far enough: turn round and look.
        this.state = this.state === 'run' ? 'watch' : 'rest';
        this.clock = 2 + this.rnd() * 3;
        if (this.state === 'rest') this.pick();
      }
      b.yaw = turnTo(b.yaw, Math.atan2(this.toX - b.x, this.toZ - b.z), (this.state === 'run' ? 5 : 2.4) * dt);
    }
    this.move(dt, want, land);
    b.roll += (lean - b.roll) * ease(7, dt);
  }

  /** One moment on its feet: up to the speed wanted, over the ground, at the gait that fits. */
  private move(dt: number, want: number, land: Land): void {
    const b = this.body;
    const { ways } = this;
    this.speed += (want - this.speed) * ease(want > this.speed ? 4 : 7, dt);
    if (this.speed > 0.05) {
      const nx = b.x + Math.sin(b.yaw) * this.speed * dt;
      const nz = b.z + Math.cos(b.yaw) * this.speed * dt;
      if (this.room(land, nx, nz)) {
        b.x = nx;
        b.z = nz;
      } else if (this.state !== 'come' && this.state !== 'pet' && this.state !== 'heel') this.clock = 0;
      const gait = this.speed > (ways.walk.speed + ways.run.speed) / 2 ? ways.run : ways.walk;
      if (want > 0 || this.speed > ways.walk.speed * 0.4) {
        b.clip = gait.clip;
        b.pace = Math.max(0.5, this.speed / gait.speed) * (gait.quick ?? 1);
      }
    }
    b.y = this.ground(land, b.x, b.z);
    const ahead = this.ground(land, b.x + Math.sin(b.yaw) * 0.6, b.z + Math.cos(b.yaw) * 0.6);
    const behind = this.ground(land, b.x - Math.sin(b.yaw) * 0.6, b.z - Math.cos(b.yaw) * 0.6);
    this.slope += (Math.atan2(ahead - behind, 1.2) - this.slope) * ease(6, dt);
    b.pitch = this.slope;
  }
}

/* Passing by --------------------------------------------------------------- */

/** One flight of birds, shared by all in it. */
export interface Skein {
  on: boolean;
  /** Seconds until the next, or how long this one has been there. */
  clock: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  /** Beside someone who flies; else high over whoever walks below. */
  beside: boolean;
  side: number;
}
export const newSkein = (): Skein => ({ on: false, clock: 12, x: 0, y: -500, z: 0, yaw: 0, speed: 0, beside: false, side: 1 });

/** Seconds a skein keeps company, and between two. */
const COMPANY = 26;
const APART: [number, number] = [35, 90];

/**
 * A bird of a skein (#140): they come from behind and fly beside whoever flies,
 * a wing's breadth off, then draw away; over a walker they pass high above. The
 * first of them leads.
 */
export class Passing implements Brain {
  readonly body: Body = { x: 0, y: -500, z: 0, yaw: 0, pitch: 0, roll: 0, clip: 'glide', pace: 1 };
  state: 'away' | 'pass' = 'away';
  private beat: number;
  private lastX = 0;
  private lastZ = 0;
  private way = 0;

  constructor(private readonly i: number, private readonly skein: Skein, private readonly rnd: () => number) {
    this.beat = i * 0.6;
  }

  private lead(dt: number, stir: Stir, land: Land): void {
    const s = this.skein;
    if (Math.hypot(stir.x - this.lastX, stir.z - this.lastZ) > 0.02) this.way = Math.atan2(stir.x - this.lastX, stir.z - this.lastZ);
    this.lastX = stir.x;
    this.lastZ = stir.z;
    const flies = stir.y - Math.max(0, land.ground(stir.x, stir.z)) > 9 && stir.speed > 4;
    if (!s.on) {
      s.clock -= dt * (flies ? 5 : 1);
      if (s.clock > 0 || (stir.dark ?? 0) > 0.6) return;
      s.on = true;
      s.beside = flies;
      s.clock = 0;
      s.side = this.rnd() < 0.5 ? -1 : 1;
      s.yaw = flies ? this.way : this.rnd() * TAU;
      const back = flies ? 55 : 170;
      const out = (flies ? 24 : 20 + this.rnd() * 40) * s.side;
      s.x = stir.x - Math.sin(s.yaw) * back + Math.cos(s.yaw) * out;
      s.z = stir.z - Math.cos(s.yaw) * back - Math.sin(s.yaw) * out;
      s.y = flies ? stir.y + 5 : Math.max(stir.y, land.ground(stir.x, stir.z)) + 34 + this.rnd() * 14;
      s.speed = flies ? stir.speed + 8 : 10;
      return;
    }
    s.clock += dt;
    if (s.beside && !flies && s.clock < COMPANY) s.clock = COMPANY;
    if (s.beside && s.clock < COMPANY) {
      // Beside and a little ahead, where they are seen.
      const tx = stir.x + Math.sin(this.way) * 25 + Math.cos(this.way) * 10 * s.side;
      const tz = stir.z + Math.cos(this.way) * 25 - Math.sin(this.way) * 10 * s.side;
      const gap = (tx - s.x) * Math.sin(this.way) + (tz - s.z) * Math.cos(this.way);
      const off = (tx - s.x) * Math.cos(this.way) - (tz - s.z) * Math.sin(this.way);
      s.yaw = turnTo(s.yaw, this.way + Math.max(-0.7, Math.min(0.7, off * 0.045)), 0.9 * dt);
      s.speed += (Math.max(6, stir.speed + Math.max(-6, Math.min(12, gap * 0.35))) - s.speed) * ease(1.6, dt);
      s.y += (stir.y + 3.2 - s.y) * ease(0.7, dt);
    } else if (s.beside) {
      s.yaw += 0.12 * s.side * dt;
      s.speed += (13 - s.speed) * ease(0.6, dt);
      s.y += 2.4 * dt;
    }
    // Over whatever rises in their way.
    s.y = Math.max(s.y, land.ground(s.x, s.z) + 7);
    s.x += Math.sin(s.yaw) * s.speed * dt;
    s.z += Math.cos(s.yaw) * s.speed * dt;
    if (Math.hypot(s.x - stir.x, s.z - stir.z) > 230 || s.clock > 90) {
      s.on = false;
      s.clock = APART[0] + (APART[1] - APART[0]) * this.rnd();
    }
  }

  update(dt: number, stir: Stir, land: Land): void {
    const { body: b, skein: s, i } = this;
    if (i === 0) this.lead(dt, stir, land);
    if (!s.on) {
      this.state = 'away';
      b.y = -500;
      return;
    }
    this.beat += dt;
    // A wedge: every second one on the other arm, each off the wing before it.
    const arm = i % 2 ? 1 : -1;
    const row = Math.ceil(i / 2);
    const out = arm * row * 2.3 + 0.3 * Math.sin(this.beat * 0.5 + i);
    const back = row * 2.1 + 0.4 * Math.sin(this.beat * 0.37 + i * 2);
    const x = s.x - Math.sin(s.yaw) * back + Math.cos(s.yaw) * out;
    const z = s.z - Math.cos(s.yaw) * back - Math.sin(s.yaw) * out;
    const y = s.y + 0.35 * Math.sin(this.beat * 0.6 + i * 1.3);
    const fresh = this.state === 'away';
    this.state = 'pass';
    const k = fresh ? 1 : ease(3, dt);
    b.x += Math.sin(s.yaw) * s.speed * dt;
    b.z += Math.cos(s.yaw) * s.speed * dt;
    b.x += (x - b.x) * k;
    b.z += (z - b.z) * k;
    b.y += (y - b.y) * k;
    const before = b.yaw;
    b.yaw = fresh ? s.yaw : turnTo(b.yaw, s.yaw, 1.4 * dt);
    b.roll += (Math.max(-0.5, Math.min(0.5, (-(b.yaw - before) / Math.max(dt, 1e-3)) * 0.8)) - b.roll) * ease(2, dt);
    // Some strokes, then a rest on the wing, one after the other down the line.
    b.clip = Math.sin(this.beat * 0.8) > -0.25 ? 'flap' : 'glide';
  }
}
