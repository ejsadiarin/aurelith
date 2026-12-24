/**
 * Recorded sound effects (#108; the crisp ones are designed in `forge/`, #153): cut, clean, shape and level the CC0 and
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
  /** Cut the silence before the sound, so a hit speaks with its contact. */
  snap?: boolean;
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
const LEATHER = 'oga-fantasy-weapons/weapons-apparel.x/sfx/quiver-leather-squeeze-';
const BOW = 'oga-battle-sfx/battle_sound_effects_0.x/battle_sound_effects/Bow.wav';
const ICE = 'oga-ice-shatter/IceShatters_0.x/IceShatters/LedasLuzta';
const BEACH = (n: number): string => `oga-beach-ocean-waves/wave_0${n}_cc0-18363__jasinski__alkaibeach.flac`;
const CANNON = 'oga-battle-at-sea/';
const WM = 'oga-100-metal-wood/100-CC0-wood-metal-SFX.x/';
const MEAT = 'oga-impact/qubodupImpact.x/qubodupImpact/qubodupImpact';
const PUNCH = 'oga-punch/qubodupPunch.x/qubodupPunch/qubodupPunch';
const WEAR = 'oga-fantasy-weapons/weapons-apparel.x/sfx/';

/** The storm's microphone is mostly rumble: take the rumble down and lift the air. */
const WIND_EQ = 'highpass=f=140,equalizer=f=250:t=q:w=0.8:g=-5,treble=g=16:f=2200';
/** A swing: its low thump is the stick, not the air. */
const SWING_EQ = 'highpass=f=520,highpass=f=420,equalizer=f=900:t=o:w=1:g=-6,treble=g=12:f=2200';
const HEAVY_EQ = 'highpass=f=300,highpass=f=240,equalizer=f=600:t=o:w=1:g=-9,treble=g=11:f=1600';

const gust = (ss: number, t: number, rate = 1): Take => ({ src: ARWEN, ss, t, rate, af: WIND_EQ, in: (t / rate) * 0.38, out: (t / rate) * 0.55 });
const swing = (n: string, rate: number, af = SWING_EQ): Take => ({ src: `${BAMBOO}${n}.flac`, rate, af, in: 0.015, out: 0.12 });

/** One layer of a landed hit: `t` seconds from the contact, gone by its end. */
const hit = (src: string, t: number, af: string, o: Partial<Take> = {}): Take => ({ src, t, af, in: 0.0005, out: t * 0.7, snap: true, ...o });

/** Family → loudness of its loudest 400 ms (LUFS) and its takes. */
const FAMILIES: Record<string, { lufs: number; takes: Take[] }> = {
  wind_howl: { lufs: -24, takes: [{ src: 'commons/Howling_wind.ogg', ss: 62, t: 3.6, rate: 0.62, af: 'highpass=f=120,lowpass=f=1400', in: 1.4, out: 2.4 }] },
  air: {
    lufs: -20,
    takes: [
      { src: `${SFX2}air_02.ogg`, af: 'treble=g=-5:f=5000', in: 0.12, out: 0.4 },
      { src: `${SFX2}air_01.ogg`, t: 1.4, af: 'treble=g=-5:f=5000', in: 0.12, out: 0.6 },
      { src: `${SFX2}air_03.ogg`, rate: 0.72, af: 'treble=g=-3:f=5000', in: 0.04, out: 0.15 },
    ],
  },
  rain_loop: { lufs: -24, takes: [{ src: 'oga-rain-loopable/Rain_OGG.x/1.ogg', ss: 4, t: 7, af: 'highpass=f=200', loop: 1 }] },
  drip: { lufs: -24, takes: [1, 2, 3].map((n) => ({ src: `oga-tinysized/tinysized.x/sfx-cc0/water-drop-0${n}.wav`, t: 0.35, out: 0.15 })) },
  bubble: { lufs: -22, takes: [{ src: `${WATER}bubble_01.ogg`, out: 0.2 }, { src: `${WATER}bubble_02.ogg`, out: 0.1 }] },
  // Leather and steel, no whistle: the edge of the sound stops at about 4 kHz.
  draw: {
    lufs: -24,
    takes: [
      { src: `${WEAR}seax-unsheathe-01.wav`, af: 'highpass=f=90,lowpass=f=7500', in: 0.02, out: 0.12, snap: true },
      { src: `${WEAR}seax-unsheathe-03.wav`, af: 'highpass=f=90,lowpass=f=7500', in: 0.02, out: 0.12, snap: true },
      { src: `${WEAR}knife-sheathe-04.wav`, rate: 0.9, af: 'highpass=f=90,lowpass=f=6500', in: 0.02, out: 0.15, snap: true },
    ],
  },
  // Blade on blade, without the bell that hung over it.
  clang: {
    lufs: -19,
    takes: [
      hit(`${WM}metal_hit_03.ogg`, 0.45, 'highpass=f=90,lowpass=f=6000', { rate: 0.85 }),
      hit(`${BREAK}metal_hit_03.ogg`, 0.4, 'highpass=f=90,lowpass=f=2400,lowpass=f=6500', { rate: 0.85 }),
      hit(`${MEAT}Metal.flac`, 0.35, 'highpass=f=70,lowpass=f=2800,lowpass=f=3600'),
      hit(`${WM}metal_hit_01.ogg`, 0.35, 'highpass=f=90,lowpass=f=2400,lowpass=f=6500', { rate: 0.85, with: { ...hit(`${BREAK}metal_hit_05.ogg`, 0.16, 'highpass=f=60'), gain: 0.4 } }),
    ],
  },
  bow_shot: {
    lufs: -21,
    takes: [
      { src: BOW, ss: 0.09, t: 0.4, out: 0.2 },
      { src: BOW, ss: 0.09, t: 0.4, rate: 0.92, out: 0.2 },
      { src: BOW, ss: 0.09, t: 0.4, rate: 1.08, out: 0.2 },
    ],
  },
  arrow_fly: { lufs: -24, takes: ['16', '22', '17'].map((n) => ({ src: `${BAMBOO}${n}.flac`, rate: 1.7, af: 'highpass=f=700,treble=g=8:f=3000', in: 0.01, out: 0.12 })) },
  // A smack on something that gives.
  hit_flesh: {
    lufs: -20,
    takes: [
      hit(`${PUNCH}01.flac`, 0.2, 'highpass=f=80,lowpass=f=7500'),
      hit(`${PUNCH}05.flac`, 0.2, 'highpass=f=80,lowpass=f=7500'),
      hit(`${PUNCH}04.flac`, 0.2, 'highpass=f=80,lowpass=f=7500'),
      hit(`${WM}wood_hit_08.ogg`, 0.14, 'highpass=f=80,lowpass=f=6500', { rate: 0.9 }),
      hit(`${PUNCH}01.flac`, 0.2, 'highpass=f=80,lowpass=f=7500', { rate: 0.88 }),
    ],
  },
  // The weight behind it, 70–180 Hz, gone in a sixth of a second.
  hit_body: {
    lufs: -22,
    takes: [
      hit(`${BREAK}metal_hit_05.ogg`, 0.16, 'highpass=f=55,lowpass=f=700,bass=g=3:f=120'),
      hit(`${PUNCH}03.flac`, 0.2, 'highpass=f=55,lowpass=f=900,equalizer=f=115:t=o:w=1:g=5'),
      hit(`${PUNCH}02.flac`, 0.2, 'highpass=f=55,lowpass=f=900,equalizer=f=115:t=o:w=1:g=5'),
      hit(`${MEAT}Stone.flac`, 0.12, 'highpass=f=55,lowpass=f=700,equalizer=f=115:t=o:w=1:g=4'),
    ],
  },
  // An axe into bone and timber.
  hit_chop: {
    lufs: -20,
    takes: [
      hit(`${MEAT}Wood.flac`, 0.24, 'highpass=f=60,lowpass=f=7500', { rate: 0.85 }),
      hit(`${WM}wood_slam_01.ogg`, 0.16, 'highpass=f=60,lowpass=f=3600', { rate: 0.85 }),
      hit(`${WM}metal_slam_01.ogg`, 0.26, 'highpass=f=60,lowpass=f=6500', { rate: 0.9 }),
      hit(`${BREAK}hit_08.ogg`, 0.18, 'highpass=f=60,lowpass=f=3600', { rate: 0.8 }),
    ],
  },
  // Dull armour: steel that is worn, not hung up.
  hit_plate: {
    lufs: -24,
    takes: [
      hit(`${BREAK}metal_hit_04.ogg`, 0.12, 'highpass=f=150,lowpass=f=6500'),
      hit(`${BREAK}metal_hit_02.ogg`, 0.13, 'highpass=f=150,lowpass=f=3200'),
      hit(`${BREAK}metal_hit_06.ogg`, 0.11, 'highpass=f=150,lowpass=f=2800'),
      hit(`${SFX2}metal_hit_01.ogg`, 0.13, 'highpass=f=150,lowpass=f=2800', { rate: 0.85 }),
    ],
  },
  // What comes off it: grit, cloth, splinters settling.
  hit_dust: {
    lufs: -26,
    takes: [
      { src: `${BREAK}rock_falling_02.ogg`, af: 'highpass=f=150,lowpass=f=6000', in: 0.02, out: 0.15 },
      { src: `${WM}wood_falling_04.ogg`, rate: 0.8, af: 'highpass=f=150,lowpass=f=2400', in: 0.02, out: 0.15 },
      { src: `${BREAK}rock_falling_01.ogg`, t: 0.5, rate: 0.85, af: 'highpass=f=150,lowpass=f=2400', in: 0.02, out: 0.3 },
      { src: `${WEAR}quiver-leather-squeeze-08.wav`, af: 'highpass=f=150,lowpass=f=2600', in: 0.01, out: 0.15 },
    ],
  },
  // A wall of pressed air: a soft front, a low body, a breath after it.
  hit_force: {
    lufs: -20,
    takes: [
      hit(`${PUNCH}02.flac`, 0.28, 'highpass=f=50,lowpass=f=3000,equalizer=f=110:t=o:w=1:g=4', { with: { src: `${SFX2}air_03.ogg`, ss: 0.03, t: 0.3, rate: 0.7, gain: 0.6, af: 'highpass=f=300,lowpass=f=7000', in: 0.004, out: 0.3 } }),
      hit(`${BREAK}hit_07.ogg`, 0.32, 'highpass=f=50,lowpass=f=6000', { with: { src: `${SFX2}air_03.ogg`, ss: 0.05, t: 0.25, rate: 0.6, gain: 0.6, af: 'highpass=f=300,lowpass=f=7000', in: 0.004, out: 0.3 } }),
      hit(`${PUNCH}03.flac`, 0.28, 'highpass=f=50,lowpass=f=3000,equalizer=f=110:t=o:w=1:g=4', { rate: 0.92, with: { src: `${SFX2}air_01.ogg`, ss: 0.35, t: 0.28, rate: 0.75, gain: 0.6, af: 'highpass=f=300,lowpass=f=7000', in: 0.004, out: 0.3 } }),
      hit(`${PUNCH}04.flac`, 0.26, 'highpass=f=50,lowpass=f=6000', { rate: 0.85, with: { src: `${SFX2}air_03.ogg`, ss: 0.02, t: 0.3, rate: 0.62, gain: 0.6, af: 'highpass=f=300,lowpass=f=2400,lowpass=f=6500', in: 0.004, out: 0.3 } }),
    ],
  },
  // An enemy draws itself up: leather and harness taking the strain.
  strain: {
    lufs: -24,
    takes: [
      { src: `${LEATHER}07.wav`, rate: 0.72, af: 'highpass=f=110,lowpass=f=2200', in: 0.02, out: 0.15, snap: true },
      { src: `${LEATHER}08.wav`, rate: 0.68, af: 'highpass=f=110,lowpass=f=2200', in: 0.02, out: 0.15, snap: true },
      { src: `${LEATHER}05.wav`, rate: 0.72, af: 'highpass=f=110,lowpass=f=2200', in: 0.02, out: 0.2, snap: true },
    ],
  },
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
  const cut = [...(take.ss ? ['-ss', String(take.ss)] : []), ...(take.t && !take.snap ? ['-t', String(take.t)] : [])];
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
  if (take.snap) {
    let peak = 0;
    for (const v of x) peak = Math.max(peak, Math.abs(v));
    let first = 0;
    while (Math.abs(x[first]) < peak * 0.06) first++;
    x = x.slice(Math.max(0, first - 20), take.t ? Math.min(x.length, first + Math.round((take.t / (take.rate ?? 1)) * RATE)) : undefined);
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
