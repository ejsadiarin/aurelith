import type { Mood, MoodId } from './moods';

/**
 * The hours of the day (#138). Pure: one clock for the whole world says where
 * sun and moon stand and how much of dawn, day, golden hour and night is felt;
 * `HOURS` holds what each place changes at each of them. What a place doesn't
 * name stays as its own mood has it, so Whisperwood stays a glowing wood at
 * noon and Emberwick's dusk is simply its evening.
 */
export type Phase = 'dawn' | 'day' | 'gold' | 'night';
export const PHASES: readonly Phase[] = ['dawn', 'day', 'gold', 'night'];

/** Real minutes a whole day takes. */
export const DAY_MINUTES = 24;
/** A new journey begins in the morning. */
export const FIRST_HOUR = 9;

/** Hours to hold, for the setting. */
export const HELD: Record<Phase, number> = { dawn: 6.6, day: 11, gold: 18.4, night: 22.5 };

const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const wrapHour = (h: number): number => ((h % 24) + 24) % 24;

/** Shares of dawn, day, golden hour and night; they sum to 1. */
export function phaseShares(hour: number, out: Float32Array | number[]): void {
  const h = wrapHour(hour);
  const toDawn = smooth(4.7, 6.3, h);
  const toDay = smooth(7, 8.8, h);
  const toGold = smooth(16, 18, h);
  const toNight = smooth(19, 20.6, h);
  out[0] = toDawn * (1 - toDay);
  out[1] = toDay * (1 - toGold);
  out[2] = toGold * (1 - toNight);
  out[3] = 1 - toDawn + toNight;
}

export interface Light {
  /** Toward the sun or the moon, unit length. */
  x: number;
  y: number;
  z: number;
  /** How much of it shines: 0 while the one goes and the other comes. */
  k: number;
}

const DEG = Math.PI / 180;
/** Azimuth from +z toward +x, and height. */
const point = (az: number, el: number, out: Light): void => {
  const c = Math.cos(el * DEG);
  out.x = Math.sin(az * DEG) * c;
  out.y = Math.sin(el * DEG);
  out.z = Math.cos(az * DEG) * c;
};
const arc = (t: number, from: number, to: number, high: number, low: number, out: Light): void => {
  const p = Math.min(1, Math.max(0, t));
  point(from + (to - from) * p, low + (high - low) * Math.sin(Math.PI * p) ** 1.25, out);
};

const SUN = { up: 5, down: 19.7, from: 14, to: -116, high: 60, low: 9 };
const MOON = { up: 20.1, down: 28.35, from: -8, to: -112, high: 52, low: 24 };
const _a: Light = { x: 0, y: 1, z: 0, k: 1 };
const _b: Light = { x: 0, y: 1, z: 0, k: 1 };

/** From one to the other by `t`, on the sphere near enough. */
function between(t: number, out: Light): void {
  const s = t * t * (3 - 2 * t);
  const x = _a.x + (_b.x - _a.x) * s;
  const y = _a.y + (_b.y - _a.y) * s;
  const z = _a.z + (_b.z - _a.z) * s;
  const l = Math.hypot(x, y, z) || 1;
  out.x = x / l;
  out.y = y / l;
  out.z = z / l;
}

/**
 * The one light that casts shadows. It turns from the setting sun to the
 * rising moon while neither shines, so no shadow ever jumps.
 */
export function lightAt(hour: number, out: Light): Light {
  const h = wrapHour(hour);
  const n = h < 12 ? h + 24 : h;
  arc((h - SUN.up) / (SUN.down - SUN.up), SUN.from, SUN.to, SUN.high, SUN.low, _a);
  arc((n - MOON.up) / (MOON.down - MOON.up), MOON.from, MOON.to, MOON.high, MOON.low, _b);
  if (h >= SUN.up && h <= SUN.down) {
    out.x = _a.x;
    out.y = _a.y;
    out.z = _a.z;
    out.k = Math.min(smooth(SUN.up, SUN.up + 0.5, h), smooth(SUN.down, SUN.down - 0.5, h));
  } else if (n >= MOON.up && n <= MOON.down) {
    out.x = _b.x;
    out.y = _b.y;
    out.z = _b.z;
    out.k = Math.min(smooth(MOON.up, MOON.up + 0.5, n), smooth(MOON.down, MOON.down - 0.5, n));
  } else {
    out.k = 0;
    if (h > 12) between((h - SUN.down) / (MOON.up - SUN.down), out);
    else {
      // Morning: from the moon back to the sun.
      const t = (n - MOON.down) / (SUN.up + 24 - MOON.down);
      between(1 - t, out);
    }
  }
  return out;
}

type Shift = Partial<Omit<Mood, 'sunDir'>>;

export const HOURS: Record<MoodId, Partial<Record<Phase, Shift>>> = {
  /** The valley: rose mist at dawn, a blazing gold evening, a deep blue night full of fireflies. */
  skyfall: {
    dawn: {
      sun: 0xffd9b8, sunPower: 1.0, shade: 0x8f9ce0, bounce: 0xf0b8a0, bouncePower: 0.22, zenith: 0x4a7fd0, sky: 0xa6b8ee, horizon: 0xffdcc4, haze: 0xdcc8ea, hazeSun: 0xffd6b0,
      hazeFar: 520, hazeStart: 22, low: 0.006, lowHeight: 5, cloud: [0x9a8cd4, 0xf0bccb, 0xffe9cf], glow: 0.6, waterBody: 0x4a86b4, caustic: 0.3, lamps: 0.6,
    },
    gold: {
      sun: 0xffb866, sunPower: 1.16, shade: 0x8f78c4, bounce: 0xffa45c, bouncePower: 0.32, zenith: 0x4462bc, sky: 0xe39a8e, horizon: 0xffd37a, haze: 0xf2b088, hazeSun: 0xffd07a,
      hazeFar: 640, hazeStart: 30, cloud: [0x8660ae, 0xf08f7c, 0xffdc98], cirrus: 0.9, glow: 1, waterBody: 0x4a78a0, caustic: 0.3, lamps: 0.75,
    },
    night: {
      sun: 0x7ca6ff, sunPower: 0.47, shade: 0x263675, bounce: 0x2c5879, bouncePower: 0.24, zenith: 0x060d31, sky: 0x0f2259, horizon: 0x274c76, haze: 0x1a305b, hazeSun: 0x587cb0,
      hazeFar: 620, hazeStart: 30, hazeMax: 0.9, low: 0.002, lowHeight: 3, cloud: [0x101c4b, 0x23386d, 0x5d759e], cloudAmount: 0.55, cirrus: 0.12, stars: 1, glow: 0.3, waterBody: 0x092e60, waterClear: 3.6, caustic: 0.25, lamps: 1.2,
    },
  },
  /** The beach: the sun goes down over the water; at night the sea keeps a little of the light. */
  beach: {
    dawn: {
      sun: 0xffe0c4, sunPower: 1.02, shade: 0x9aaee6, bounce: 0xffc8b4, bouncePower: 0.26, zenith: 0x4c8ad8, sky: 0x9fc6f0, horizon: 0xffe2cf, haze: 0xd8d4f0, hazeSun: 0xffdcc0,
      hazeFar: 620, hazeStart: 40, cloud: [0xa294dc, 0xf4c8d2, 0xfff0dc], glow: 0.6, waterBody: 0x2f9cba, caustic: 0.5, lamps: 0.5,
    },
    gold: {
      sun: 0xffb070, sunPower: 1.14, shade: 0x9a7cc4, bounce: 0xffa878, bouncePower: 0.34, zenith: 0x4a5cb8, sky: 0xee9088, horizon: 0xffcf7c, haze: 0xf4a88e, hazeSun: 0xffc878,
      hazeFar: 760, hazeStart: 40, cloud: [0x8c5eac, 0xf48a7e, 0xffd592], cirrus: 0.95, glow: 1, waterBody: 0x4f86a4, waterClear: 5, caustic: 0.4, lamps: 0.75,
    },
    night: {
      sun: 0xb4d0ff, sunPower: 0.50, shade: 0x273c76, bounce: 0x3e6280, bouncePower: 0.26, zenith: 0x050d2f, sky: 0x0e2556, horizon: 0x2b587c, haze: 0x1b375e, hazeSun: 0x668cb6,
      hazeFar: 720, hazeStart: 40, hazeMax: 0.9, cloud: [0x101e4b, 0x243d6e, 0x647fa1], cloudAmount: 0.5, cirrus: 0.1, stars: 1, glow: 0.34, waterBody: 0x094969, waterClear: 5, caustic: 0.5, lamps: 1.2,
    },
  },
  /** Glasswater: blossoms under a pink dawn, lanterns on a violet night. */
  sakura: {
    dawn: {
      sun: 0xffdccb, sunPower: 1.0, shade: 0xb4a2ea, bounce: 0xffb4c8, bouncePower: 0.26, zenith: 0x6a8ade, sky: 0xc4b8f0, horizon: 0xffd8dc, haze: 0xe8cdec, hazeSun: 0xffd4cc,
      hazeFar: 380, hazeStart: 18, low: 0.008, lowHeight: 3.5, cloud: [0xac90dc, 0xf6bed2, 0xffeade], glow: 0.55, waterBody: 0x5a90b0, caustic: 0.35, lamps: 0.75,
    },
    gold: {
      sun: 0xffbc88, sunPower: 1.12, shade: 0xa27cc6, bounce: 0xff9e94, bouncePower: 0.3, zenith: 0x5a62bc, sky: 0xe894a8, horizon: 0xffd094, haze: 0xf0aab0, hazeSun: 0xffc890,
      hazeFar: 460, hazeStart: 22, cloud: [0x8a60b0, 0xf28c9c, 0xffd8a8], glow: 0.95, waterBody: 0x5a789e, caustic: 0.35, lamps: 0.9,
    },
    night: {
      sun: 0xbcc4ff, sunPower: 0.46, shade: 0x373676, bounce: 0x6b4e7d, bouncePower: 0.26, zenith: 0x0c0b31, sky: 0x1e1f56, horizon: 0x474476, haze: 0x2c2d5a, hazeSun: 0x7b76b0,
      hazeFar: 420, hazeStart: 20, hazeMax: 0.9, low: 0.004, lowHeight: 3, cloud: [0x1d1948, 0x35336b, 0x72709e], cloudAmount: 0.5, cirrus: 0.1, stars: 1, glow: 0.3, waterBody: 0x163060, waterClear: 4, caustic: 0.4, lamps: 1.25,
    },
  },
  /** Emberwick: warm all day long; its own dusk is the golden hour. */
  hearth: {
    dawn: {
      sun: 0xffd2b0, sunPower: 0.98, shade: 0xa294dc, bounce: 0xf0a488, bouncePower: 0.24, zenith: 0x5c70c0, sky: 0xc0a4d8, horizon: 0xffd2a8, haze: 0xdcb4cc, hazeSun: 0xffcca0,
      hazeFar: 280, low: 0.01, lowHeight: 4, cloud: [0x8c78c4, 0xeaaebc, 0xffdcb4], stars: 0.1, waterBody: 0x4c6a9c, lamps: 0.8,
    },
    day: {
      sun: 0xffe6c0, sunPower: 1.08, shade: 0x9a94d6, bounce: 0xf0a870, bouncePower: 0.26, zenith: 0x3a78cc, sky: 0x8fb4e8, horizon: 0xffe4c0, haze: 0xdcc8dc, hazeSun: 0xffe0b4,
      hazeFar: 460, hazeStart: 24, low: 0, cloud: [0x9a8cd2, 0xecd0d8, 0xfff2dc], cirrus: 0.7, stars: 0, glow: 0.4, waterBody: 0x3a76a8, caustic: 0.4, lamps: 0.5,
    },
    night: {
      sun: 0xb4bcff, sunPower: 0.48, shade: 0x39377f, bounce: 0x623e66, bouncePower: 0.22, zenith: 0x090b2d, sky: 0x1b1c4d, horizon: 0x453c6c, haze: 0x27274e, hazeSun: 0x7069a3,
      hazeFar: 330, cloud: [0x171540, 0x2f2c5f, 0x625d8e], cloudAmount: 0.6, cirrus: 0.15, stars: 1, glow: 0.28, waterBody: 0x162556, lamps: 1.3,
    },
  },
  /** Whisperwood: its crowns let little of the day in; the glow never goes out. */
  glowcap: {
    dawn: { sun: 0xc8d4ee, sunPower: 0.62, shade: 0x3a4c96, zenith: 0x2a3c80, sky: 0x3c6490, horizon: 0x7e9ab0, haze: 0x2f5478, hazeSun: 0x8ab4c0, hazeFar: 58, low: 0.016, stars: 0.2, lamps: 1.15 },
    day: { sun: 0xd4f4d8, sunPower: 0.78, shade: 0x31588e, bounce: 0x2f9a94, zenith: 0x1c5a86, sky: 0x2c7f94, horizon: 0x6cc0b0, haze: 0x22687a, hazeSun: 0x90e0c0, hazeFar: 72, cloud: [0x1c5470, 0x3a8c98, 0x90d4cc], stars: 0, glow: 0.1, waterBody: 0x0c5c84, lamps: 1.0 },
    gold: { sun: 0xffc890, sunPower: 0.7, shade: 0x43479a, bounce: 0x6a6a9a, zenith: 0x1c2a66, sky: 0x4a4a80, horizon: 0xb07c84, haze: 0x3c4672, hazeSun: 0xe0a080, hazeFar: 60, stars: 0.3, lamps: 1.2 },
  },
  /** The Steppe: a polar sky. Pale and pearly by day, and the lights never quite leave it. */
  aurora: {
    dawn: {
      sun: 0xffd4dc, sunPower: 0.84, shade: 0x5c70c4, bounce: 0xa8a8e0, zenith: 0x2c4a9c, sky: 0x7c8cd0, horizon: 0xf4c4d4, haze: 0xa0a8dc, hazeSun: 0xf8ccd4, hazeFar: 420,
      cloud: [0x6a78c0, 0xb8a8d8, 0xffdcdc], cloudAmount: 0.5, stars: 0.25, aurora: 0.35, glow: 0.4, waterBody: 0x2c60a0, lamps: 0.85,
    },
    day: {
      sun: 0xf4f8ff, sunPower: 0.98, shade: 0x7c98e0, bounce: 0xb0dcf4, zenith: 0x2c68c4, sky: 0x86b4ec, horizon: 0xe4f2fb, haze: 0xb8d4f2, hazeSun: 0xf0f6fc, hazeFar: 560, hazeStart: 30,
      cloud: [0x8ca4dc, 0xccdcf4, 0xffffff], cloudAmount: 0.8, cirrus: 0.5, stars: 0, aurora: 0.12, glow: 0.35, waterBody: 0x2c80bc, lamps: 0.6,
    },
    gold: {
      sun: 0xffc4a0, sunPower: 0.96, shade: 0x6c68bc, bounce: 0xd8a0bc, zenith: 0x28388c, sky: 0x8c78bc, horizon: 0xffc4a4, haze: 0xb898c8, hazeSun: 0xffc8a8, hazeFar: 460,
      cloud: [0x685aa8, 0xc88cac, 0xffd0ac], cloudAmount: 0.5, cirrus: 0.4, stars: 0.35, aurora: 0.4, glow: 0.7, waterBody: 0x34609c, lamps: 0.95,
    },
  },
  /** Above the clouds: its gold is the evening's; the moon makes a silver sea of it. */
  cloudsea: {
    dawn: {
      sun: 0xffd4c0, sunPower: 1.06, shade: 0x9a90d8, zenith: 0x4c78cc, sky: 0xc4a8dc, horizon: 0xffdcc8, haze: 0xeac0d4, hazeSun: 0xffdcc4, cloud: [0x9280cc, 0xf0b0c4, 0xffe8d4], glow: 0.8, lamps: 0.6,
    },
    day: {
      sun: 0xfff2d4, sunPower: 1.1, shade: 0x90a4e0, bounce: 0xffe4c8, bouncePower: 0.26, zenith: 0x2468d0, sky: 0x84bcf2, horizon: 0xf6f0e0, haze: 0xd4e2f6, hazeSun: 0xfff2d4, hazeFar: 900,
      cloud: [0x98a6e2, 0xdce2fa, 0xfffcf0], glow: 0.5, waterBody: 0x2c88b8, lamps: 0.45,
    },
    night: {
      sun: 0xb8ccff, sunPower: 0.53, shade: 0x2e3c76, bounce: 0x546a97, bouncePower: 0.3, zenith: 0x050b2d, sky: 0x111f56, horizon: 0x3c5481, haze: 0x253965, hazeSun: 0x738cbc,
      cloud: [0x172554, 0x354b7d, 0x7d8eac], cirrus: 0.2, stars: 1, glow: 0.36, waterBody: 0x163666, lamps: 1.15,
    },
  },
  /** The Training Grounds keep their plain daylight: skills are judged there. */
  grounds: {},
  /** The Bell Coast wakes with the valley and goes to bed with the beach (below). */
  coast: {},
  /** Amberfall: copper in the evening; by night its mushrooms are the light. */
  amber: {
    dawn: { sun: 0xffdcb4, sunPower: 1.2, shade: 0x667a78, haze: 0xbcc0b0, hazeSun: 0xffe2bc, hazeFar: 80, low: 0.01, glow: 0.7 },
    gold: { sun: 0xffb864, sunPower: 1.5, shade: 0x6a5c62, bounce: 0xc07a34, bouncePower: 0.26, zenith: 0x4462a4, sky: 0xd8a088, horizon: 0xffd48a, haze: 0xc8987a, hazeSun: 0xffd088, hazeFar: 95, glow: 1 },
    night: {
      sun: 0x8ab4e8, sunPower: 0.4, shade: 0x22394e, bounce: 0x7a4a1c, bouncePower: 0.2, zenith: 0x060e2c, sky: 0x10284e, horizon: 0x24486a, haze: 0x1a3646, hazeSun: 0x5a90a8, hazeFar: 70, hazeStart: 10,
      low: 0.01, lowHeight: 3, cloud: [0x101c40, 0x22365e, 0x54708e], cloudAmount: 0.5, cirrus: 0.1, stars: 1, glow: 0.3, waterBody: 0x0a3848, caustic: 1, lamps: 1.5,
    },
  },
};
/** Its evening is peach on the clouds and the crests only (#240): shade turns to cool violet, grass stays green. */
const COAST_GOLD: Shift = {
  sun: 0xffcf9c, sunPower: 1.12, shade: 0x7680c4, bounce: 0xc8b0c8, bouncePower: 0.26, zenith: 0x43549f, sky: 0xc09cc4, horizon: 0xffc994, haze: 0xb8a4d2, hazeSun: 0xffcc9c,
  hazeFar: 640, hazeStart: 40, cloud: [0x6c62b0, 0xc692b8, 0xffd4a8], cirrus: 0.7, glow: 0.9, waterBody: 0x4c80ac, waterClear: 5, caustic: 0.4, lamps: 0.75,
};
HOURS.coast = { dawn: HOURS.skyfall.dawn, gold: COAST_GOLD, night: HOURS.beach.night };
