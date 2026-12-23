/**
 * Recorded sound effects (#108): cut, clean, shape and level the CC0 and
 * public-domain recordings into `public/assets/audio/sfx/<family>_<n>.ogg`.
 *
 *   npx tsx scripts/assets/build-sfx.ts [family…]
 *
 * Sources live in `.cache/assets-src/audio/<source>/` (gitignored; URLs in
 * ASSETS.md). Every member of a family ends at the same loudness (the loudest
 * 400 ms, K-weighted), mono, 44.1 kHz, Ogg Vorbis. ffmpeg only decodes them.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { measure } from '../lib/loudness';

const SRC = '.cache/assets-src/audio';
const OUT = 'public/assets/audio/sfx';
const RATE = 44100;

interface Take {
  /** Path under `.cache/assets-src/audio`. */
  src: string;
  /** Cut: start and length in seconds of the source. */
  ss?: number;
  t?: number;
  /** Playback speed (pitch and time together, as a tape). */
  rate?: number;
  /** ffmpeg filters after the cut. */
  af?: string;
  /** Fades of the result, seconds; `rise` is a long swell. */
  in?: number;
  out?: number;
  reverse?: boolean;
  /** Seamless loop: the last `loop` seconds are crossfaded into the first. */
  loop?: number;
  /** Mixed on top, with a gain. */
  with?: Take & { gain: number; at?: number };
}

const STORM = 'commons/Storm_thunderbolts.ogg';
const ARWEN = 'oga-storm-arwen-2022/storm_arwen_2022.flac';
const GRAVEL = 'commons/Assorted_gravel_rock_and_stones.ogg';
const SNAPS = 'commons/Bones_breaking_wood_fire_ice_crackling.ogg';
const SFX2 = 'oga-100-cc0-sfx-2/sfx_100_v2.x/sfx100v2_';
const WATER = 'oga-40-cc0-water/water-splash-slime-sfx.x/';
const BAMBOO = 'oga-swish-bamboo/swoshes.x/swosh-';
const RPG = 'oga-80rpg/80-CC0-RPG-SFX_0.x/';
const BREAK = 'oga-breaking75/sfx_breaking_and_falling.x/bfh1_';
const KNIVES = 'oga-fantasy-weapons/weapons-apparel.x/sfx/sword-knife-clash-';
const LEATHER = 'oga-fantasy-weapons/weapons-apparel.x/sfx/quiver-leather-squeeze-';
const BOW = 'oga-battle-sfx/battle_sound_effects_0.x/battle_sound_effects/Bow.wav';
const SWISH = 'oga-battle-sfx/battle_sound_effects_0.x/battle_sound_effects/swish_';
const ICE = 'oga-ice-shatter/IceShatters_0.x/IceShatters/LedasLuzta';
const BEACH = (n: number): string => `oga-beach-ocean-waves/wave_0${n}_cc0-18363__jasinski__alkaibeach.flac`;
const CANNON = 'oga-battle-at-sea/';

/** The storm's microphone is mostly rumble: take the rumble down and lift the air. */
const WIND_EQ = 'highpass=f=140,equalizer=f=250:t=q:w=0.8:g=-5,treble=g=16:f=2200';
/** A swing: its low thump is the stick, not the air. */
const SWING_EQ = 'highpass=f=520,highpass=f=420,treble=g=12:f=2200';
const HEAVY_EQ = 'highpass=f=300,highpass=f=240,treble=g=10:f=1600';

const gust = (ss: number, t: number, rate = 1): Take => ({ src: ARWEN, ss, t, rate, af: WIND_EQ, in: (t / rate) * 0.38, out: (t / rate) * 0.55 });
const swing = (n: string, rate: number, af = SWING_EQ): Take => ({ src: `${BAMBOO}${n}.flac`, rate, af, in: 0.015, out: 0.12 });

/** Family → loudness of its loudest 400 ms (LUFS) and its takes. */
const FAMILIES: Record<string, { lufs: number; takes: Take[] }> = {
  // Storm.
  thunder_crack: {
    lufs: -14,
    takes: [
      { src: STORM, ss: 88.42, t: 1.9, af: 'highpass=f=45', out: 1.2 },
      { src: STORM, ss: 67.93, t: 1.9, af: 'highpass=f=45', out: 1.2 },
      { src: STORM, ss: 91.95, t: 1.7, af: 'highpass=f=45,treble=g=4:f=2500', in: 0.01, out: 1 },
      { src: STORM, ss: 88.42, t: 1.5, rate: 1.22, af: 'highpass=f=60', out: 0.8 },
    ],
  },
  thunder_roll: {
    lufs: -18,
    takes: [
      { src: STORM, ss: 89.2, t: 4.6, af: 'highpass=f=40', in: 0.25, out: 2.6 },
      { src: STORM, ss: 35.2, t: 4.2, af: 'highpass=f=40', in: 0.2, out: 2.6 },
      { src: `${SFX2}thunder_01.ogg`, ss: 0.4, t: 4.4, af: 'highpass=f=40', in: 0.15, out: 2 },
    ],
  },
  spark: {
    lufs: -24,
    takes: [
      { src: 'oga-electricity/spark.wav', ss: 0.13, af: 'highpass=f=500', out: 0.1 },
      { src: 'oga-electricity/continuousspark.wav', af: 'highpass=f=500', out: 0.05 },
      { src: 'oga-electricity/continuousspark.wav', rate: 1.3, af: 'highpass=f=500', out: 0.05 },
    ],
  },
  // Gale.
  wind_gust: { lufs: -20, takes: [gust(41, 1.9), gust(52, 2.1), gust(75, 1.8), gust(120, 2)] },
  wind_rush: { lufs: -19, takes: [gust(51.6, 1.7, 2.1), gust(76, 1.6, 2.1), gust(121, 1.8, 2.3)] },
  wind_loop: { lufs: -22, takes: [{ src: ARWEN, ss: 48, t: 7, af: WIND_EQ, loop: 1.5 }] },
  wind_howl: { lufs: -24, takes: [{ src: 'commons/Howling_wind.ogg', ss: 62, t: 3.6, rate: 0.62, af: 'highpass=f=120,lowpass=f=1400', in: 1.4, out: 2.4 }] },
  air: {
    lufs: -20,
    takes: [
      { src: `${SFX2}air_02.ogg`, af: 'treble=g=-5:f=5000', in: 0.12, out: 0.4 },
      { src: `${SFX2}air_01.ogg`, t: 1.4, af: 'treble=g=-5:f=5000', in: 0.12, out: 0.6 },
      { src: `${SFX2}air_03.ogg`, rate: 0.72, af: 'treble=g=-3:f=5000', in: 0.04, out: 0.15 },
    ],
  },
  // Tide.
  splash: {
    lufs: -18,
    takes: [
      { src: `${WATER}splash_04.ogg`, out: 0.3 },
      { src: `${WATER}splash_08.ogg`, out: 0.2 },
      { src: `${WATER}splash_07.ogg`, out: 0.3 },
      { src: 'oga-avalanche25/25_sounds_from_avalanche_minigame.x/Misc/splash.ogg', out: 0.2 },
    ],
  },
  splash_big: {
    lufs: -16,
    takes: [
      { src: `${CANNON}cannon_miss_1.ogg`, af: 'highpass=f=50', out: 0.7 },
      { src: `${CANNON}cannon_miss_1.ogg`, rate: 0.78, af: 'highpass=f=45,treble=g=4:f=3000', out: 0.9, with: { src: `${WATER}splash_08.ogg`, gain: 0.35 } },
    ],
  },
  wave: {
    lufs: -20,
    takes: [
      { src: BEACH(3), af: 'highpass=f=70', in: 0.25, out: 0.9 },
      { src: BEACH(1), ss: 0.4, t: 2.4, af: 'highpass=f=70', in: 0.3, out: 1.1 },
      { src: BEACH(2), af: 'highpass=f=70', in: 0.2, out: 0.9 },
    ],
  },
  water_loop: { lufs: -24, takes: [{ src: `${WATER}loop_water_02.ogg`, t: 6.4, af: 'highpass=f=90', loop: 0.8 }] },
  rain_loop: { lufs: -24, takes: [{ src: 'oga-rain-loopable/Rain_OGG.x/1.ogg', ss: 4, t: 7, af: 'highpass=f=200', loop: 1 }] },
  drip: { lufs: -24, takes: [1, 2, 3].map((n) => ({ src: `oga-tinysized/tinysized.x/sfx-cc0/water-drop-0${n}.wav`, t: 0.35, out: 0.15 })) },
  bubble: { lufs: -22, takes: [{ src: `${WATER}bubble_01.ogg`, out: 0.2 }, { src: `${WATER}bubble_02.ogg`, out: 0.1 }] },
  // Solar.
  fire_whoosh: {
    lufs: -18,
    takes: [
      { src: 'oga-flare-ignition/ignition.flac', t: 0.95, af: 'highpass=f=70,treble=g=-4:f=5000', in: 0.05, out: 0.4 },
      { src: `${RPG}spell_fire_06.ogg`, af: 'highpass=f=60,bass=g=4:f=180', out: 0.3 },
      { src: `${RPG}spell_fire_07.ogg`, rate: 0.85, af: 'highpass=f=60', out: 0.25 },
      { src: `${RPG}spell_fire_05.ogg`, af: 'highpass=f=60,bass=g=4:f=180', out: 0.3 },
    ],
  },
  fire_roar: {
    lufs: -17,
    takes: [
      { src: 'oga-flare-ignition/ignition.flac', t: 0.95, rate: 0.5, af: 'highpass=f=45,bass=g=4:f=140,treble=g=-6:f=4000', in: 0.18, out: 0.9, with: { src: 'oga-catching-fire/flame_0.ogg', rate: 0.35, gain: 0.45, af: 'highpass=f=50', in: 0.2, out: 0.6 } },
      { src: 'oga-flare-ignition/ignition.flac', ss: 0.15, t: 0.8, rate: 0.4, af: 'highpass=f=45,treble=g=-5:f=4000', in: 0.25, out: 1, with: { src: 'oga-catching-fire/flame_0.ogg', rate: 0.3, gain: 0.5, af: 'highpass=f=50', in: 0.2, out: 0.8 } },
    ],
  },
  fire_loop: { lufs: -24, takes: [{ src: 'oga-fire-crackling/fire-1.wav', af: 'highpass=f=110,treble=g=7:f=2000', loop: 0.35 }] },
  // Frost.
  ice_crack: {
    lufs: -21,
    takes: [
      { src: 'oga-ice-spells/icespells.x/ice.wav', t: 0.8, out: 0.3 },
      { src: SNAPS, ss: 24.45, t: 0.5, af: 'highpass=f=300', out: 0.3 },
      { src: SNAPS, ss: 44.25, t: 0.5, af: 'highpass=f=300', out: 0.3 },
      { src: `${ICE}.ogg`, out: 0.2 },
    ],
  },
  ice_shatter: { lufs: -18, takes: [{ src: `${ICE}33.ogg`, out: 0.4 }, { src: `${ICE}4.ogg`, out: 0.3 }, { src: `${ICE}5.ogg`, out: 0.2 }] },
  ice_freeze: {
    lufs: -22,
    takes: [
      { src: 'oga-freeze-spell/freeze.wav', ss: 0.35, t: 1.5, af: 'highpass=f=250', in: 0.15, out: 0.7 },
      { src: 'oga-freeze-spell/freeze.wav', ss: 0.8, t: 1.1, rate: 1.25, af: 'highpass=f=300', in: 0.1, out: 0.5, with: { src: 'oga-ice-spells/icespells.x/coldsnap.wav', t: 0.8, gain: 0.6, out: 0.3 } },
    ],
  },
  // Stone.
  rock_hit: {
    lufs: -17,
    takes: [
      { src: GRAVEL, ss: 48.38, t: 0.55, af: 'highpass=f=50,bass=g=5:f=160', out: 0.35 },
      { src: GRAVEL, ss: 42.28, t: 0.7, af: 'highpass=f=50,bass=g=5:f=160', out: 0.4 },
      { src: GRAVEL, ss: 55.02, t: 0.6, af: 'highpass=f=50,bass=g=5:f=160', out: 0.35 },
      { src: `${RPG}stones_04.ogg`, rate: 0.6, af: 'highpass=f=50,bass=g=5:f=160', out: 0.2 },
    ],
  },
  rock_crumble: {
    lufs: -20,
    takes: [
      { src: GRAVEL, ss: 16.75, t: 1.6, af: 'highpass=f=60', in: 0.02, out: 0.8 },
      { src: GRAVEL, ss: 41.5, t: 1.7, af: 'highpass=f=60', in: 0.05, out: 0.8 },
      { src: `${RPG}stones_03.ogg`, rate: 0.75, af: 'highpass=f=60,bass=g=4:f=200', out: 0.4 },
    ],
  },
  rock_burst: {
    lufs: -16,
    takes: [
      { src: `${CANNON}cannon_hit_wall_no_splash.ogg`, af: 'highpass=f=45', out: 0.8 },
      { src: `${CANNON}cannon_hit_wall_no_splash.ogg`, rate: 0.82, af: 'highpass=f=40', out: 1 },
    ],
  },
  rock_slide: { lufs: -21, takes: [{ src: 'oga-cave-in/cave_in_-_starninjas_0.ogg', ss: 0.2, t: 3, rate: 0.85, af: 'highpass=f=60,treble=g=-8:f=3000,bass=g=5:f=200', in: 0.2, out: 1.8 }] },
  // Blasts.
  blast: {
    lufs: -14,
    takes: [
      { src: `${CANNON}cannon_fire_1.ogg`, t: 2.6, af: 'highpass=f=32,treble=g=5:f=1500', out: 1.6 },
      { src: `${CANNON}cannon_fire_1.ogg`, t: 2.2, rate: 0.84, af: 'highpass=f=30,treble=g=7:f=1500', out: 1.6 },
    ],
  },
  // Void: the same storm and blast heard backwards, drawn in instead of thrown out.
  void_in: {
    lufs: -20,
    takes: [
      { src: STORM, ss: 88.42, t: 1.2, rate: 0.9, af: 'highpass=f=40,lowpass=f=1500', reverse: true, in: 0.7, out: 0.04 },
      { src: `${CANNON}cannon_fire_1.ogg`, t: 1.3, af: 'highpass=f=35,treble=g=4:f=900,lowpass=f=1800', reverse: true, in: 0.8, out: 0.04 },
    ],
  },
  // Steel and bow.
  swish: { lufs: -20, takes: [swing('16', 1.3), swing('17', 1.25), swing('22', 1.2), swing('15', 1.25), swing('12', 1.3)] },
  swish_heavy: { lufs: -18, takes: [swing('43', 0.9, HEAVY_EQ), swing('08', 0.85, HEAVY_EQ), swing('14', 0.85, HEAVY_EQ), { src: `${SWISH}3.wav`, rate: 0.95, af: HEAVY_EQ, in: 0.03, out: 0.15 }] },
  draw: { lufs: -24, takes: ['22', '20', '24'].map((n) => ({ src: `${KNIVES}${n}.wav`, t: 0.6, af: 'treble=g=-6:f=6000', in: 0.03, out: 0.25 })) },
  clang: { lufs: -19, takes: ['09', '14', '16', '28'].map((n) => ({ src: `${KNIVES}${n}.wav`, t: 1.1, af: 'treble=g=-5:f=7000', out: 0.7 })) },
  bow_shot: {
    lufs: -21,
    takes: [
      { src: BOW, ss: 0.09, t: 0.4, out: 0.2 },
      { src: BOW, ss: 0.09, t: 0.4, rate: 0.92, out: 0.2 },
      { src: BOW, ss: 0.09, t: 0.4, rate: 1.08, out: 0.2 },
    ],
  },
  arrow_fly: { lufs: -24, takes: ['16', '22', '17'].map((n) => ({ src: `${BAMBOO}${n}.flac`, rate: 1.7, af: 'highpass=f=700,treble=g=8:f=3000', in: 0.01, out: 0.12 })) },
  arrow_thud: { lufs: -20, takes: [1, 2, 3].map((n) => ({ src: `${BREAK}wood_hit_0${n}.ogg`, t: 0.3, af: 'highpass=f=70', out: 0.12 })) },
};

function chain(take: Take): string {
  const f = ['aformat=channel_layouts=mono', `aresample=${RATE}`];
  if (take.rate && take.rate !== 1) f.push(`asetrate=${Math.round(RATE * take.rate)}`, `aresample=${RATE}`);
  if (take.af) f.push(take.af);
  if (take.reverse) f.push('areverse');
  return f.join(',');
}

function decode(take: Take): Float32Array {
  const path = `${SRC}/${take.src}`;
  if (!existsSync(path)) throw new Error(`missing source ${path} (see ASSETS.md)`);
  const cut = [...(take.ss ? ['-ss', String(take.ss)] : []), ...(take.t ? ['-t', String(take.t)] : [])];
  const raw = execFileSync('ffmpeg', ['-v', 'error', ...cut, '-i', path, '-af', chain(take), '-f', 'f32le', '-ar', String(RATE), '-ac', '1', '-'], { maxBuffer: 1 << 28 });
  let x = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + (raw.byteLength & ~3)));
  if (take.loop) {
    const n = Math.round(take.loop * RATE);
    const len = x.length - n;
    const y = x.slice(0, len);
    // Equal power: the two ends are unrelated noise.
    for (let i = 0; i < n; i++) y[i] = x[i] * Math.sin((i / n) * Math.PI * 0.5) + x[len + i] * Math.cos((i / n) * Math.PI * 0.5);
    return y;
  }
  const fi = Math.round((take.in ?? 0.002) * RATE);
  const fo = Math.round((take.out ?? 0.02) * RATE);
  for (let i = 0; i < Math.min(fi, x.length); i++) x[i] *= Math.sin((i / fi) * Math.PI * 0.5) ** 2;
  for (let i = 0; i < Math.min(fo, x.length); i++) x[x.length - 1 - i] *= Math.sin((i / fo) * Math.PI * 0.5) ** 2;
  if (take.with) {
    const b = decode(take.with);
    const at = Math.round((take.with.at ?? 0) * RATE);
    if (at + b.length > x.length) {
      const longer = new Float32Array(at + b.length);
      longer.set(x);
      x = longer;
    }
    for (let i = 0; i < b.length; i++) x[at + i] += b[i] * take.with.gain;
  }
  return x;
}

const only = process.argv.slice(2);
mkdirSync(OUT, { recursive: true });
for (const [family, { lufs, takes }] of Object.entries(FAMILIES)) {
  if (only.length && !only.includes(family)) continue;
  takes.forEach((take, i) => {
    const x = decode(take);
    const m = measure(x, RATE);
    let gain = 10 ** ((lufs - m.momentary) / 20);
    // A sharp transient may round off softly above −3 dBFS, but never by more than 6 dB.
    gain = Math.min(gain, 10 ** ((3 - m.peak) / 20));
    const knee = 0.7;
    for (let j = 0; j < x.length; j++) {
      const v = x[j] * gain;
      const a = Math.abs(v);
      x[j] = a <= knee ? v : Math.sign(v) * (knee + (0.93 - knee) * Math.tanh((a - knee) / (0.93 - knee)));
    }
    const file = `${OUT}/${family}_${i}.ogg`;
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(RATE), '-ac', '1', '-i', '-', '-map_metadata', '-1', '-fflags', '+bitexact', '-c:a', 'libvorbis', '-q:a', '3', file], { input: Buffer.from(x.buffer, x.byteOffset, x.byteLength) });
    const r = measure(x, RATE);
    console.log(`${`${family}_${i}`.padEnd(16)} ${(x.length / RATE).toFixed(2)}s  peak ${r.peak.toFixed(1)}  ${r.momentary.toFixed(1)} LUFS  ${r.centroid.toFixed(0).padStart(5)} Hz  tonal ${r.tonal.toFixed(2)}  ${(statSync(file).size / 1024).toFixed(0)} KB`);
  });
}
const files = readdirSync(OUT).filter((f) => f.endsWith('.ogg'));
console.log(`${files.length} files, ${(files.reduce((s, f) => s + statSync(`${OUT}/${f}`).size, 0) / 1024 / 1024).toFixed(2)} MB in ${OUT}`);
