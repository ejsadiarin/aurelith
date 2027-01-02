import { kingdomAir } from '../kingdom/plan';
import * as THREE from 'three';
import { DAY_MINUTES, FIRST_HOUR, HOURS, lightAt, type Light, PHASES, phaseShares, wrapHour } from './hours';
import { rainLight } from './rainLight';
import { outerness, sectorAt, type RegionId } from '../regions';

/**
 * The moods of the world: light, air and sky per place. They mirror the moods
 * of the Blender scenes (assets-src/blender/world/scenes.py), so a place in
 * the game is lit like its picture. `MoodState` blends them by where the eye
 * is and writes one small block of numbers (`MOOD`) every shader reads.
 *
 * Colours are 0xRRGGBB. `shade` is what a surface is multiplied by out of the
 * sun: shadows are a colour here, never a darkness.
 */
export interface Mood {
  /** Toward the sun (or moon). */
  sunDir: [number, number, number];
  sun: number;
  sunPower: number;
  shade: number;
  bounce: number;
  bouncePower: number;
  zenith: number;
  sky: number;
  horizon: number;
  haze: number;
  hazeSun: number;
  /** Metres to 63 % haze, and where it starts. */
  hazeFar: number;
  hazeStart: number;
  hazeMax: number;
  /** Ground mist: density, and the height it thins out over (m). */
  low: number;
  lowHeight: number;
  /** Clouds: belly, body, sunlit. */
  cloud: [number, number, number];
  cloudAmount: number;
  cirrus: number;
  stars: number;
  aurora: number;
  /** Sun disc and halo. */
  glow: number;
  waterBody: number;
  /** Metres of water to 63 % of its own colour. */
  waterClear: number;
  caustic: number;
  /** How strongly lamps light the ground (day 0.35 … night 1). */
  lamps: number;
}

export type MoodId = 'skyfall' | 'beach' | 'sakura' | 'hearth' | 'glowcap' | 'aurora' | 'cloudsea' | 'grounds' | 'coast' | 'amber';

export const MOODS: Record<MoodId, Mood> = {
  /** Halo Fields: a bright morning over the valley. */
  skyfall: {
    sunDir: [-0.58, 0.62, 0.42], sun: 0xfff6dd, sunPower: 1.2, shade: 0x9ab6e6, bounce: 0xb6cc84, bouncePower: 0.3,
    zenith: 0x1650b4, sky: 0x4a93dc, horizon: 0xcbe6f6, haze: 0xa2cbee, hazeSun: 0xf6f6e6, hazeFar: 720, hazeStart: 40, hazeMax: 0.94, low: 0, lowHeight: 20,
    cloud: [0x8a94d8, 0xc6cff2, 0xfffdf6], cloudAmount: 1, cirrus: 0.8, stars: 0, aurora: 0, glow: 0.4, waterBody: 0x1b86b8, waterClear: 4.5, caustic: 0.5, lamps: 0.35,
  },
  /** The Beach: high noon over white sand and a clear turquoise sea. */
  beach: {
    sunDir: [-0.42, 0.8, 0.34], sun: 0xfff9e8, sunPower: 1.12, shade: 0x8fb6e4, bounce: 0xffe6b0, bouncePower: 0.26,
    zenith: 0x1668d8, sky: 0x57b6f4, horizon: 0xd6f6fb, haze: 0xb4e6f6, hazeSun: 0xfdf8e2, hazeFar: 900, hazeStart: 60, hazeMax: 0.92, low: 0, lowHeight: 10,
    cloud: [0x94b2e8, 0xd8e8fb, 0xffffff], cloudAmount: 1, cirrus: 0.5, stars: 0, aurora: 0, glow: 0.35, waterBody: 0x0fa3bd, waterClear: 7, caustic: 0.8, lamps: 0.3,
  },
  /** Glasswater: cherry blossoms round a clear lake. */
  sakura: {
    sunDir: [-0.6, 0.6, 0.5], sun: 0xfff5e4, sunPower: 1.06, shade: 0xb7b6f0, bounce: 0xf7b8d0, bouncePower: 0.24,
    zenith: 0x3e8fe6, sky: 0x8ccbf5, horizon: 0xfde9f0, haze: 0xe3ddf6, hazeSun: 0xffe6e0, hazeFar: 640, hazeStart: 30, hazeMax: 0.94, low: 0, lowHeight: 10,
    cloud: [0xb6a6e6, 0xe9ddf8, 0xfffbf7], cloudAmount: 1, cirrus: 0.7, stars: 0, aurora: 0, glow: 0.4, waterBody: 0x2c8e9e, waterClear: 5.5, caustic: 0.55, lamps: 0.45,
  },
  /** Emberwick: autumn dusk, every window lit. */
  hearth: {
    sunDir: [-0.7, 0.34, 0.34], sun: 0xffc09a, sunPower: 1.02, shade: 0x9484d2, bounce: 0xe58a6a, bouncePower: 0.24,
    zenith: 0x3a3f92, sky: 0x8a6bbe, horizon: 0xffb27a, haze: 0xb98cc0, hazeSun: 0xffb079, hazeFar: 340, hazeStart: 18, hazeMax: 0.93, low: 0.004, lowHeight: 3,
    cloud: [0x6a58a8, 0xc98ab4, 0xffc38a], cloudAmount: 1, cirrus: 0.8, stars: 0.45, aurora: 0, glow: 0.45, waterBody: 0x3a4f8e, waterClear: 3, caustic: 0.2, lamps: 1,
  },
  /** Whisperwood: the glowcap forest, always just after nightfall. */
  glowcap: {
    sunDir: [-0.35, 0.8, 0.4], sun: 0x8fe0f4, sunPower: 0.5, shade: 0x263f86, bounce: 0x1f7f9a, bouncePower: 0.22,
    zenith: 0x0a1f48, sky: 0x103f66, horizon: 0x1f7a8c, haze: 0x12425f, hazeSun: 0x3fa8b4, hazeFar: 52, hazeStart: 9, hazeMax: 0.9, low: 0.01, lowHeight: 2.2,
    cloud: [0x0c2448, 0x16405c, 0x3a8c98], cloudAmount: 0.35, cirrus: 0.1, stars: 0.7, aurora: 0, glow: 0.05, waterBody: 0x0a3f74, waterClear: 3.6, caustic: 1.7, lamps: 1.3,
  },
  /** Pale Steppe: snow and crystal under the northern lights. */
  aurora: {
    sunDir: [-0.5, 0.64, 0.42], sun: 0xb4ccff, sunPower: 0.6, shade: 0x3650a4, bounce: 0x58a8d8, bouncePower: 0.3,
    zenith: 0x070e3e, sky: 0x122c78, horizon: 0x3a8cc0, haze: 0x3f78be, hazeSun: 0x8fc4f0, hazeFar: 430, hazeStart: 20, hazeMax: 0.92, low: 0.0015, lowHeight: 5,
    cloud: [0x23408e, 0x4b78c0, 0xa8d4f2], cloudAmount: 0.3, cirrus: 0, stars: 1, aurora: 1, glow: 0.1, waterBody: 0x0b3f86, waterClear: 3.6, caustic: 0.35, lamps: 1.1,
  },
  /** High over the valley: the last gold light above the clouds. */
  cloudsea: {
    sunDir: [-0.82, 0.24, 0.42], sun: 0xffc98a, sunPower: 1.12, shade: 0x8e78be, bounce: 0xffb59a, bouncePower: 0.34,
    zenith: 0x4a62c4, sky: 0xec9a94, horizon: 0xffe3a0, haze: 0xf7bfa0, hazeSun: 0xffe7ae, hazeFar: 760, hazeStart: 40, hazeMax: 0.9, low: 0, lowHeight: 10,
    cloud: [0x8a66b4, 0xf09a96, 0xffe2b4], cloudAmount: 1, cirrus: 0.9, stars: 0, aurora: 0, glow: 1, waterBody: 0x4f7fa8, waterClear: 4, caustic: 0.3, lamps: 0.7,
  },
  /** Training Grounds: plain clear daylight, so skills read. */
  grounds: {
    sunDir: [-0.54, 0.66, 0.44], sun: 0xfff4de, sunPower: 1.05, shade: 0x93a6d8, bounce: 0xe9c79a, bouncePower: 0.22,
    zenith: 0x2a7bdc, sky: 0x7cc3f3, horizon: 0xf3f0e6, haze: 0xcfe2f4, hazeSun: 0xfff0d8, hazeFar: 520, hazeStart: 40, hazeMax: 0.92, low: 0, lowHeight: 10,
    cloud: [0x9aa6e0, 0xd8e0f8, 0xfffdf6], cloudAmount: 1, cirrus: 0.6, stars: 0, aurora: 0, glow: 0.4, waterBody: 0x1b86b8, waterClear: 4, caustic: 0.4, lamps: 0.4,
  },
  /** The Bell Coast (#240): a clear forenoon, everything far away blue, the sea turquoise to the horizon. */
  coast: {
    sunDir: [-0.5, 0.72, 0.36], sun: 0xfff0cc, sunPower: 1.27, shade: 0x7f9cbe, bounce: 0xf2e6b8, bouncePower: 0.2,
    zenith: 0x1b4eae, sky: 0x3d86d6, horizon: 0xaed8f0, haze: 0x8fc0ec, hazeSun: 0xe6eef0, hazeFar: 640, hazeStart: 70, hazeMax: 0.86, low: 0, lowHeight: 10,
    cloud: [0x7f92d0, 0xa0b6e8, 0xf6f9ff], cloudAmount: 1, cirrus: 0.25, stars: 0, aurora: 0, glow: 0.36, waterBody: 0x10a0c0, waterClear: 6, caustic: 0.7, lamps: 0.35,
  },
  /** Amberfall (#299): warm light falling through a high wood into lit haze; its shade is deep green, never grey. */
  amber: {
    sunDir: [-0.5, 0.72, 0.36], sun: 0xffe9bc, sunPower: 1.55, shade: 0x4c5c50, bounce: 0x8a7a3c, bouncePower: 0.16,
    zenith: 0x3a78b4, sky: 0x86b4c8, horizon: 0xe8ecd2, haze: 0x66765a, hazeSun: 0xf6e6b4, hazeFar: 120, hazeStart: 16, hazeMax: 0.84, low: 0.003, lowHeight: 6,
    cloud: [0x9aa6b8, 0xd8dcd8, 0xfffbee], cloudAmount: 0.8, cirrus: 0.5, stars: 0, aurora: 0, glow: 0.7, waterBody: 0x2a6a66, waterClear: 3, caustic: 0.6, lamps: 0.9,
  },
};

export const REGION_MOOD: Record<RegionId, MoodId> = {
  amberfall: 'amber',
  'halo-fields': 'skyfall',
  'long-green': 'skyfall',
  'sundered-spires': 'skyfall',
  glasswater: 'sakura',
  emberwick: 'hearth',
  whisperwood: 'glowcap',
  'pale-steppe': 'aurora',
  beach: 'beach',
  'flower-hills': 'coast',
  'hot-springs': 'sakura',
  'cloudsea-peaks': 'skyfall',
  mountains: 'skyfall',
};

const IDS = Object.keys(MOODS) as MoodId[];

/** Where the sea of clouds lies (m), and the band over which its mood takes over. */
export const CLOUD_SEA = { level: 33, from: 30, to: 44 };

/** How much of each mood is felt at a point (0–1, sums to 1). Pure. */
export function moodWeights(x: number, z: number, y: number, zone: 'valley' | 'training', out: Record<MoodId, number>): Record<MoodId, number> {
  for (const id of IDS) out[id] = 0;
  if (zone === 'training') {
    out.grounds = 1;
    return out;
  }
  // The valley's light reaches through the passes; the lands beyond blend over some 90 m.
  const outer = outerness(x, z);
  if (outer > 0) {
    let n = 0;
    for (const [dx, dz] of SPOTS) {
      out[REGION_MOOD[sectorAt(x + dx, z + dz)]] += 1;
      n++;
    }
    for (const id of IDS) out[id] *= outer / n;
  }
  out.skyfall += 1 - outer;
  const t = Math.min(1, Math.max(0, (y - CLOUD_SEA.from) / (CLOUD_SEA.to - CLOUD_SEA.from)));
  const high = t * t * (3 - 2 * t) * (1 - kingdomAir(x, z));
  if (high > 0) {
    for (const id of IDS) out[id] *= 1 - high;
    out.cloudsea += high;
  }
  return out;
}

const SPOTS: Array<[number, number]> = [[0, 0]];
for (const r of [20, 45]) for (let i = 0; i < 8; i++) SPOTS.push([Math.cos((i * Math.PI) / 4) * r, Math.sin((i * Math.PI) / 4) * r]);

/** vec4s in the block; see `MOOD_GLSL` for what each holds. */
export const MOOD_SIZE = 18;
export const LAMP_MAX = 14;

/** The live numbers, shared by reference by every material (uniform `uMood`). */
export const MOOD = new Float32Array(MOOD_SIZE * 4);
/** Nearest lamps: xyz + reach, then rgb + spare (uniform `uLamp`). */
export const LAMPS = new Float32Array(LAMP_MAX * 8);

const _a = new THREE.Color();

type Row = number[];
/** A mood as it lies in the block (linear colours). */
function pack(m: Mood): Row {
  const c = (hex: number, k = 1): [number, number, number] => {
    _a.set(hex);
    return [_a.r * k, _a.g * k, _a.b * k];
  };
  const d = Math.hypot(...m.sunDir);
  return [
    ...c(m.sun, m.sunPower), m.glow,
    ...c(m.shade), m.bouncePower,
    ...c(m.bounce), m.hazeMax,
    ...c(m.haze), 1 / m.hazeFar,
    ...c(m.hazeSun), m.hazeStart,
    m.sunDir[0] / d, m.sunDir[1] / d, m.sunDir[2] / d, m.low,
    0, 1 / m.lowHeight, 0, 0,
    ...c(m.zenith), m.stars,
    ...c(m.sky), m.cirrus,
    ...c(m.horizon), m.aurora,
    ...c(m.cloud[0]), m.cloudAmount,
    ...c(m.cloud[1]), 0,
    ...c(m.cloud[2]), m.lamps,
    ...c(m.waterBody), 1 / m.waterClear,
    m.caustic, 0, 0, 0,
    0, 0, 0, 0,
  ];
}

/** Each mood at dawn, by day, in the golden hour and at night (#138). */
const PACKED = Object.fromEntries(IDS.map((id) => [id, PHASES.map((p) => pack({ ...MOODS[id], ...HOURS[id][p] }))])) as Record<MoodId, Row[]>;

/** The canopy of the great golden tree: its middle, and how strongly it glows (vec4 15 of the block). */
export const ELDER = { x: -52, y: 0, z: 28 };

export interface Lamp {
  x: number;
  y: number;
  z: number;
  /** Reach (m). */
  reach: number;
  color: THREE.Color;
  power: number;
  /** #236: indoors: burns as strongly as this whatever the hour. */
  steady?: number;
  /** #279: a boat's lantern goes with the boat. */
  moves?: true;
}

/** The sky over the Hollow Court while the Warden stands (#152), linear, by its place in the block. */
const COURT_SKY: ReadonlyArray<readonly [at: number, r: number, g: number, b: number]> = [
  [0, 1.5, 0.84, 0.58], // sun
  [4, 0.4, 0.27, 0.33], // shade
  [8, 0.3, 0.12, 0.07], // bounce
  [12, 0.17, 0.045, 0.032], // haze
  [16, 0.42, 0.12, 0.05], // haze toward the sun
  [28, 0.012, 0.005, 0.01], // zenith
  [32, 0.075, 0.018, 0.018], // sky
  [36, 0.42, 0.105, 0.04], // horizon
  [40, 0.016, 0.007, 0.01], // clouds: belly, body, lit edge
  [44, 0.06, 0.018, 0.018],
  [48, 0.36, 0.085, 0.035],
];

/** What lightning lights (place in the block, how much): shade, haze, sky, clouds most of all; and its colour. */
const FLASHED: ReadonlyArray<readonly [at: number, k: number]> = [[4, 0.14], [12, 0.12], [28, 0.05], [32, 0.12], [36, 0.16], [40, 0.12], [44, 0.4], [48, 0.5]];
const FLASH = [1, 0.56, 0.44] as const;

/** How much red, green and blue a boss's dusk takes. */
const DUSK = [0, 0.3, 0.42] as const;

/** Blends the moods, eases between them and fills the shared block. */
export class MoodState {
  readonly weights = Object.fromEntries(IDS.map((id) => [id, 0])) as Record<MoodId, number>;
  readonly sunDir = new THREE.Vector3(...MOODS.skyfall.sunDir).normalize();
  readonly sun = new THREE.Color();
  readonly shade = new THREE.Color();
  readonly haze = new THREE.Color();
  /** Settings → View distance: haze thins as this grows. */
  viewScale = 1;
  shine = 1;
  /** #25 Dawnbringer: light drains away (0–1). */
  gloom = 0;
  /** #152: a boss's dusk: what light is left turns to embers. */
  dread = 0;
  /** #152: how much of the Hollow Court's own sky stands overhead, and where it is going. */
  court = 0;
  courtTo = 0;
  /** #152: lightning in the sky: it is there at once and gone in a breath (0–1). */
  flash = 0;
  /** #139: how much rain falls where the eye is, and how wet things are (0–1; `World` sets them from `weather`). */
  rain = 0;
  wet = 0;
  /** The time of day, 0–24, and whether it passes. A held hour is walked to, never jumped to. */
  hour = FIRST_HOUR;
  held: number | null = null;
  /** Dawn, day, golden hour, night. */
  readonly shares = new Float32Array([0, 1, 0, 0]);
  /** How much of sun or moon shines (0 while they change places). */
  private readonly light: Light = { x: 0, y: 1, z: 0, k: 1 };
  /** Debug and pictures: hold one mood whatever the place. */
  forced: MoodId | null = null;
  private readonly target = Object.fromEntries(IDS.map((id) => [id, 0])) as Record<MoodId, number>;
  private started = false;
  readonly lamps: Lamp[] = [];
  private lampClock = 0;
  private readonly near: Lamp[] = [];

  /** The strongest mood now. */
  get id(): MoodId {
    let best: MoodId = 'skyfall';
    for (const id of IDS) if (this.weights[id] > this.weights[best]) best = id;
    return best;
  }

  /** Night, as a share; the Training Grounds have none. */
  get night(): number {
    return this.shares[3] * (1 - this.weights.grounds);
  }

  private pass(dt: number): void {
    if (this.held === null) this.hour = wrapHour(this.hour + (dt * 24) / (DAY_MINUTES * 60));
    else {
      const left = wrapHour(this.held - this.hour);
      this.hour = left < 1e-3 ? this.held : wrapHour(this.hour + Math.min(left, dt * 3.5));
    }
    phaseShares(this.hour, this.shares);
    // In small steps: shadows stand still between them instead of shimmering.
    lightAt(Math.round(this.hour * 120) / 120, this.light);
  }

  update(dt: number, time: number, x: number, y: number, z: number, zone: 'valley' | 'training', jump = false): void {
    if (this.forced) for (const id of IDS) this.target[id] = id === this.forced ? 1 : 0;
    else moodWeights(x, z, y, zone, this.target);
    if (zone === 'valley') this.pass(dt);
    let gap = 0;
    for (const id of IDS) gap = Math.max(gap, Math.abs(this.target[id] - this.weights[id]));
    const k = !this.started || jump || gap > 0.9 ? 1 : 1 - Math.exp(-dt * 1.6);
    this.started = true;
    for (const id of IDS) this.weights[id] += (this.target[id] - this.weights[id]) * k;
    const M = MOOD;
    M.fill(0);
    for (const id of IDS) {
      const w = this.weights[id];
      if (w < 1e-4) continue;
      if (id === 'grounds') {
        const row = PACKED.grounds[1];
        for (let i = 0; i < row.length; i++) M[i] += row[i] * w;
        continue;
      }
      for (let p = 0; p < 4; p++) {
        const share = w * this.shares[p];
        if (share < 1e-4) continue;
        const row = PACKED[id][p];
        for (let i = 0; i < row.length; i++) M[i] += row[i] * share;
      }
    }
    // One sun and one moon over every place; the Training Grounds keep their own.
    const { light } = this;
    const own = this.weights.grounds;
    M[20] = light.x * (1 - own) + PACKED.grounds[1][20] * own;
    M[21] = light.y * (1 - own) + PACKED.grounds[1][21] * own;
    M[22] = light.z * (1 - own) + PACKED.grounds[1][22] * own;
    const shine = light.k + (1 - light.k) * own;
    if (shine < 1) {
      // Between the two the sky itself is the light: brighter shade, no disc, no side.
      for (let i = 0; i < 3; i++) {
        M[4 + i] *= 1 + 0.42 * (1 - shine);
        // The side toward it takes the sky's colour, never black.
        M[i] = M[4 + i] * 1.12 + (M[i] - M[4 + i] * 1.12) * shine;
        M[16 + i] = M[12 + i] + (M[16 + i] - M[12 + i]) * shine;
      }
      M[3] *= shine;
    }
    this.shine = shine;
    M[60] = ELDER.x;
    M[61] = ELDER.y;
    M[62] = ELDER.z;
    M[63] = (1 - own) * (this.shares[3] + 0.3 * this.shares[2] + 0.2 * this.shares[0]);
    const l = Math.hypot(M[20], M[21], M[22]) || 1;
    M[20] /= l;
    M[21] /= l;
    M[22] /= l;
    M[15] /= Math.max(0.3, this.viewScale) * (1 + 1.5 * kingdomAir(x, z));
    M[26] = time;
    M[57] = x;
    M[58] = z;
    rainLight(M, this.rain, this.wet, this.night);
    if (this.gloom > 0) {
      const dark = 1 - 0.72 * this.gloom;
      for (const at of [0, 4, 8, 12, 16, 28, 32, 36, 40, 44, 48]) for (let i = 0; i < 3; i++) M[at + i] *= dark * (1 - this.dread * DUSK[i]);
    }
    if (this.court !== this.courtTo) {
      this.court += (this.courtTo - this.court) * (1 - Math.exp(-dt * (this.courtTo > this.court ? 3 : 0.9)));
      if (Math.abs(this.court - this.courtTo) < 0.004) this.court = this.courtTo;
    }
    if (this.court > 0) for (const [at, r, g, b] of COURT_SKY) {
      M[at] += (r - M[at]) * this.court;
      M[at + 1] += (g - M[at + 1]) * this.court;
      M[at + 2] += (b - M[at + 2]) * this.court;
    }
    if (this.flash > 0) {
      for (const [at, k] of FLASHED) for (let i = 0; i < 3; i++) M[at + i] += FLASH[i] * k * this.flash;
      this.flash = this.flash < 0.01 ? 0 : this.flash * Math.exp(-dt * 8.5);
    }
    this.sunDir.set(M[20], M[21], M[22]);
    this.sun.setRGB(M[0], M[1], M[2]);
    this.shade.setRGB(M[4], M[5], M[6]);
    this.haze.setRGB(M[12], M[13], M[14]);
    this.lampClock -= dt;
    if (this.lampClock <= 0 || jump) {
      this.lampClock = 0.2;
      this.pickLamps(x, y, z);
    }
    this.writeLamps(time, x, y, z);
  }

  private pickLamps(x: number, y: number, z: number): void {
    const near = this.near;
    near.length = 0;
    const score = (l: Lamp): number => Math.max(0, Math.hypot(l.x - x, l.y - y, l.z - z) - l.reach) / l.reach;
    for (const l of this.lamps) {
      if (Math.abs(l.x - x) > 70 || Math.abs(l.z - z) > 70) continue;
      near.push(l);
    }
    near.sort((a, b) => score(a) - score(b));
    near.length = Math.min(near.length, LAMP_MAX);
  }

  private writeLamps(time: number, x: number, y: number, z: number): void {
    const strength = MOOD[51];
    MOOD[27] = this.near.length;
    for (let i = 0; i < this.near.length; i++) {
      const l = this.near[i];
      const flicker = 0.94 + 0.06 * Math.sin(time * 7.3 + i * 2.1) * Math.sin(time * 3.1 + i);
      // The last in line fades rather than pops.
      const d = Math.hypot(l.x - x, l.y - y, l.z - z);
      const fade = Math.min(1, Math.max(0, (62 - d) / 14)) * (this.near.length === LAMP_MAX && i >= LAMP_MAX - 2 ? 0.6 : 1);
      const k = l.power * (l.steady ?? strength) * flicker * fade;
      const o = i * 8;
      LAMPS[o] = l.x;
      LAMPS[o + 1] = l.y;
      LAMPS[o + 2] = l.z;
      LAMPS[o + 3] = l.reach;
      LAMPS[o + 4] = l.color.r * k;
      LAMPS[o + 5] = l.color.g * k;
      LAMPS[o + 6] = l.color.b * k;
    }
  }
}

export const mood = new MoodState();
