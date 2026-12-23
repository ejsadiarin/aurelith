/**
 * Loudness of every cue (#108), rendered offline in Chromium from the real cue
 * table and player: no speakers, no game.
 *
 *   npx tsx scripts/audio-levels.ts            # measure, and check src/audio/levels.ts still fits
 *   npx tsx scripts/audio-levels.ts --write    # fill src/audio/levels.ts
 *   npx tsx scripts/audio-levels.ts --wav      # also write .shots/cues/<id>.<part>.wav to look at
 *   npx tsx scripts/audio-levels.ts --against 44341ef   # held charges, that commit against now
 *   npx tsx scripts/audio-levels.ts --audition # .shots/audition.mp3 (needs ffmpeg), with its list
 *
 * `--against` and `--audition` run the whole AudioDirector (buses, reverb,
 * compressor, limiter) of each commit on an OfflineAudioContext, music off.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { build } from 'esbuild';
import type { Page } from 'playwright';
import { CUES, cueTier, targetLufs, type AudioCue } from '../src/audio/cues';
import { CUE_TRIM } from '../src/audio/levels';
import { CHARGE_MAX, type ChargeSpell } from '../src/game/aimShapes';
import { closeBrowser, launchChromium } from './lib/harness';
import { measure, type Levels } from './lib/loudness';

const RATE = 44100;
const SFX = 'public/assets/audio/sfx';
const OLD = '44341ef';
/** Renders per part: random takes, pitches and gains, so one lucky take does not set the level. */
const TAKES = 5;
/** A sound this soft is meant to be: never lifted by more, dB. */
const MAX_LIFT = 6;
type Part = 'release' | 'impact';

const flag = (name: string): boolean => process.argv.includes(name);
const option = (name: string): string | undefined => process.argv[process.argv.indexOf(name) + 1 || Infinity];

async function bundle(entry: string, dir: string): Promise<string> {
  const out = await build({
    stdin: { contents: entry, resolveDir: resolve(dir), loader: 'ts' },
    bundle: true,
    write: false,
    format: 'iife',
    target: 'es2022',
    define: { 'import.meta.env': '{"BASE_URL":"/"}' },
  });
  return out.outputFiles[0].text;
}

function wav(pcm: Float32Array, channels: number): Buffer {
  const b = Buffer.alloc(44 + pcm.length * 4);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + pcm.length * 4, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(3, 20);
  b.writeUInt16LE(channels, 22);
  b.writeUInt32LE(RATE, 24);
  b.writeUInt32LE(RATE * 4 * channels, 28);
  b.writeUInt16LE(4 * channels, 32);
  b.writeUInt16LE(32, 34);
  b.write('data', 36);
  b.writeUInt32LE(pcm.length * 4, 40);
  Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength).copy(b, 44);
  return b;
}

const floats = (base64: string): Float32Array => {
  const b = Buffer.from(base64, 'base64');
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
};

/** In the page: a seeded Math.random, the samples behind `fetch`, and floats out as base64. */
const PRELUDE = `
  let seed = 1;
  window.__seed = (n) => { seed = n | 0; };
  Math.random = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  window.__files = {};
  window.__bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer;
  window.fetch = async (url) => { const f = window.__files[String(url).split('/').pop()]; return { ok: !!f, arrayBuffer: async () => window.__bytes(f) }; };
  window.__base64 = (f32) => { const u = new Uint8Array(f32.buffer, f32.byteOffset, f32.byteLength); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
`;

async function openPage(newPage: () => Promise<Page>, files: Record<string, string>, code: string): Promise<Page> {
  const page = await newPage();
  page.on('pageerror', (e) => console.log(`page: ${e.message}`));
  await page.evaluate(PRELUDE);
  const names = Object.keys(files);
  for (let i = 0; i < names.length; i += 20) {
    await page.evaluate((some) => Object.assign((window as unknown as { __files: object }).__files, some), Object.fromEntries(names.slice(i, i + 20).map((n) => [n, files[n]])));
  }
  await page.evaluate(code);
  return page;
}

// ---- cues, one by one -------------------------------------------------------------

const CUE_ENTRY = `
  import { CUES, SAMPLE_FAMILIES } from './cues';
  import { layerSeconds, playLayer } from './cuePlayer';
  import { makeSynthCtx } from './synth';
  const samples = new Map();
  window.__load = async () => {
    const ctx = new OfflineAudioContext(1, 1, ${RATE});
    for (const family of Object.keys(SAMPLE_FAMILIES)) {
      const list = [];
      for (let i = 0; i < SAMPLE_FAMILIES[family]; i++) list.push(await ctx.decodeAudioData(await (await fetch(family + '_' + i + '.ogg')).arrayBuffer()));
      samples.set(family, list);
    }
  };
  window.__render = async (id, part, seed) => {
    window.__seed(seed * 7919);
    const cue = CUES[id];
    const silence = cue.weight === 'cataclysm' ? 0.075 : 0;
    const layers = part === 'release' ? [[cue.release, 0]] : [[cue.impact, 0], [cue.tail, 0.04 + silence]];
    const seconds = Math.max(...layers.map(([l, at]) => layerSeconds(l, samples) + at));
    const ctx = new OfflineAudioContext(1, Math.ceil((seconds + 0.5) * ${RATE}), ${RATE});
    const noise = ctx.createBuffer(2, ${RATE} * 3, ${RATE});
    for (let c = 0; c < 2; c++) { const d = noise.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * 0.6; }
    const src = { synth: makeSynthCtx(ctx, noise), samples, lastPick: new Map(), rand: Math.random };
    for (const [layer, at] of layers) if (layer) playLayer(src, layer, ctx.destination, 0.005 + at, 1);
    return window.__base64((await ctx.startRendering()).getChannelData(0));
  };
`;

interface Row {
  id: string;
  part: Part;
  /** Of the untrimmed takes: mean loudness, highest peak and whine share. */
  lufs: number;
  peak: number;
  tonal: number;
  centroid: number;
  seconds: number;
  /** Highest level of the last 5 ms, dBFS: a sound that is cut off. */
  end: number;
  target: number;
}

const partsOf = (cue: AudioCue): Part[] => (cue.impact || cue.tail ? ['release', 'impact'] : ['release']);

async function cueRows(newPage: () => Promise<Page>, dir?: string): Promise<Row[]> {
  const files = Object.fromEntries(readdirSync(SFX).map((f) => [f, readFileSync(join(SFX, f)).toString('base64')]));
  const page = await openPage(newPage, files, await bundle(CUE_ENTRY, 'src/audio'));
  await page.evaluate('window.__load()');
  const rows: Row[] = [];
  for (const [id, cue] of Object.entries(CUES)) {
    for (const part of partsOf(cue)) {
      const takes: Levels[] = [];
      let end = -Infinity;
      for (let seed = 1; seed <= TAKES; seed++) {
        const pcm = floats(await page.evaluate<string>(`window.__render(${JSON.stringify(id)}, '${part}', ${seed})`));
        takes.push(measure(pcm, RATE));
        for (const v of pcm.subarray(-RATE * 0.005)) end = Math.max(end, 20 * Math.log10(Math.abs(v) + 1e-9));
        if (dir && seed === 1) {
          const trim = 10 ** ((CUE_TRIM[id]?.[part === 'release' ? 0 : 1] ?? 0) / 20);
          writeFileSync(join(dir, `${id.replace(':', '_')}.${part}.wav`), wav(pcm.map((v) => v * trim), 1));
        }
      }
      const mean = (f: (l: Levels) => number): number => takes.reduce((sum, l) => sum + f(l), 0) / TAKES;
      const seconds = mean((l) => l.length);
      rows.push({
        id,
        part,
        lufs: 10 * Math.log10(mean((l) => 10 ** (l.momentary / 10))),
        peak: Math.max(...takes.map((l) => l.peak)),
        tonal: mean((l) => l.tonal),
        centroid: mean((l) => l.centroid),
        seconds,
        end,
        target: targetLufs(cue, part, seconds),
      });
    }
  }
  await page.close();
  return rows;
}

// ---- the whole director, now or at a commit --------------------------------------------

const DIRECTOR_ENTRY = `
  import { AudioDirector } from './Audio';
  window.setTimeout = () => 0;
  window.setInterval = () => 0;
  /** events: [seconds, method, ...args] */
  window.__play = async (seconds, events, music) => {
    window.__seed(4242);
    const ctx = new OfflineAudioContext(2, Math.ceil(seconds * ${RATE}), ${RATE});
    const resume = ctx.resume.bind(ctx);
    Object.defineProperty(ctx, 'state', { get: () => 'running' });
    ctx.resume = async () => {};
    window.AudioContext = function () { return ctx; };
    const director = new AudioDirector();
    director.setVolumes({ master: 0.9, music, sfx: 0.9, ambience: music, voice: 1 });
    director.init();
    while (director.debugState().samples.state === 'loading') await new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
    const at = new Map();
    for (const [t, method, ...args] of events) {
      const frame = Math.max(128, Math.round((t * ${RATE}) / 128) * 128);
      at.set(frame, [...(at.get(frame) ?? []), [method, args]]);
    }
    for (const [frame, calls] of at) ctx.suspend(frame / ${RATE}).then(() => { for (const [m, a] of calls) director[m](...a); resume(); });
    const out = await ctx.startRendering();
    const l = out.getChannelData(0), r = out.getChannelData(1), both = new Float32Array(l.length * 2);
    for (let i = 0; i < l.length; i++) { both[i * 2] = l[i]; both[i * 2 + 1] = r[i]; }
    return window.__base64(both);
  };
`;

type Event = [number, string, ...unknown[]];

/** Plays `events` through the AudioDirector of `commit` (or of the working tree); interleaved stereo. */
async function play(newPage: () => Promise<Page>, commit: string | null, seconds: number, events: Event[], music = 0): Promise<Float32Array> {
  const git = (path: string): Buffer => execFileSync('git', ['show', `${commit}:${path}`], { maxBuffer: 1 << 26 });
  const files: Record<string, string> = {};
  let dir = 'src/audio';
  let temp: string | null = null;
  if (commit) {
    temp = dir = mkdtempSync(join(tmpdir(), 'audio-'));
    const ls = (path: string): string[] => execFileSync('git', ['ls-tree', '-r', '--name-only', commit, path]).toString().trim().split('\n');
    for (const f of ls('src/audio')) writeFileSync(join(dir, f.split('/').pop()!), git(f));
    for (const f of ls(SFX)) files[f.split('/').pop()!] = git(f).toString('base64');
  } else for (const f of readdirSync(SFX)) files[f] = readFileSync(join(SFX, f)).toString('base64');
  try {
    const page = await openPage(newPage, files, await bundle(DIRECTOR_ENTRY, dir));
    const pcm = floats(await page.evaluate<string>(`window.__play(${seconds}, ${JSON.stringify(events)}, ${music})`));
    await page.close();
    return pcm;
  } finally {
    if (temp) rmSync(temp, { recursive: true, force: true });
  }
}

const mono = (stereo: Float32Array): Float32Array => Float32Array.from({ length: stereo.length / 2 }, (_, i) => (stereo[i * 2] + stereo[i * 2 + 1]) / 2);

/** A key held for `hold` seconds, as the game reports it: a ratio every frame. */
function held(id: string, from: number, hold: number): Event[] {
  const events: Event[] = [[from, 'chargeStart', id]];
  for (let t = 1 / 60; t < hold; t += 1 / 60) events.push([from + t, 'chargeLevel', Math.min(1, t / (CHARGE_MAX[id as ChargeSpell] ?? 1.6))]);
  events.push([from + hold, 'chargeStop', true]);
  return events;
}

async function compareCharges(newPage: () => Promise<Page>, commit: string): Promise<boolean> {
  console.log(`held 4 s, ${commit} → now (after the mixer, no music)`);
  const score = measure(mono(await play(newPage, null, 12, [], 0.8)).subarray(RATE * 6), RATE);
  console.log(`  (the score and the wind alone, at their default volume: ${score.integrated.toFixed(1)} LUFS)`);
  let fine = true;
  for (const id of Object.keys(CUES).filter((k) => CUES[k].charge)) {
    const [was, now] = [await play(newPage, commit, 4, held(id, 0, 4)), await play(newPage, null, 4, held(id, 0, 4))].map((pcm) => measure(mono(pcm), RATE));
    const quieter = was.integrated - now.integrated;
    const loudest = was.momentary - now.momentary;
    console.log(
      `  ${id.padEnd(12)} ${was.integrated.toFixed(1)} → ${now.integrated.toFixed(1)} LUFS (${quieter.toFixed(1)} dB quieter; loudest 400 ms ${was.momentary.toFixed(1)} → ${now.momentary.toFixed(1)}, ${loudest.toFixed(1)} dB)` +
        `  centroid ${was.centroid.toFixed(0)} → ${now.centroid.toFixed(0)} Hz  whine ${was.tonal.toFixed(2)} → ${now.tonal.toFixed(2)}`,
    );
    if (id === 'zoltraak' && Math.min(quieter, loudest) < 12) fine = false;
  }
  // The mix as a whole: the same cues, 4 s apart, release then impact.
  const ids = ['basic:warrior', 'basic:ranger', 'basic:mage', 'zoltraak', 'thunder', 'starfall', 'tidal:0', 'nova', 'cleave', 'purple', 'dash', 'enemy:hit', 'step:grass'];
  const events = ids.map((id, i): Event => [i * 4, 'cue', id, { part: 'both' }]);
  const [was, now] = [await play(newPage, commit, ids.length * 4, events), await play(newPage, null, ids.length * 4, events)].map(mono);
  console.log('cues, loudest 400 ms');
  ids.forEach((id, i) => {
    const [a, b] = [was, now].map((pcm) => measure(pcm.subarray(i * 4 * RATE, (i + 1) * 4 * RATE), RATE).momentary);
    console.log(`  ${id.padEnd(14)} ${a.toFixed(1)} → ${b.toFixed(1)} LUFS`);
  });
  console.log(fine ? 'ok   the held Zoltraak is at least 12 dB quieter' : 'FAIL the held Zoltraak is not 12 dB quieter');
  return fine;
}

// ---- audition -----------------------------------------------------------------------------

/** [label, cue ids; an id with "+" plays release then impact]. */
const AUDITION: [string, string[], number][] = [
  ['Basic: katana', ['basic:katana', 'basic:katana'], 0.75],
  ['Basic: longsword', ['basic:longsword', 'basic:longsword'], 0.75],
  ['Basic: twin blades', ['basic:twinblades', 'basic:twinblades'], 0.6],
  ['Basic: greataxe', ['basic:greataxe', 'basic:greataxe'], 0.9],
  ['Basic: spear', ['basic:spear', 'basic:spear'], 0.75],
  ['Basic: bow', ['basic:bow', 'basic:bow'], 0.85],
  ['Basic: staff', ['basic:staff', 'basic:staff'], 0.8],
  ['Basic: wand', ['basic:wand', 'basic:wand'], 0.7],
  ['Basic: runehands', ['basic:runehands', 'basic:runehands'], 0.7],
  ['Arcane: Zoltraak Barrage', ['zoltrain'], 2],
  ['Storm: Thunderstep', ['thunderstep_go'], 3],
  ['Storm: Thunderclap', ['thunder'], 3],
  ['Storm: Skyclap', ['skyclap'], 3.6],
  ['Wind: Flashcut', ['flashcut_dash'], 1.5],
  ['Wind: Cyclone', ['cyclone'], 3],
  ['Wind: Gale Draw', ['galedraw'], 1.8],
  ['Water: First Form', ['tide1'], 1.8],
  ['Water: Constant Flux (dragon)', ['tide10'], 3.4],
  ['Water: Riptide', ['riptide_run'], 3],
  ['Fire: Wildfire', ['wildfire'], 2.8],
  ['Fire: Cinderquake', ['cinderquake'], 3],
  ['Fire: Starfall', ['starfall'], 3.4],
  ['Ice: Frost Nova', ['nova'], 2.6],
  ['Ice: Glacier', ['glacier_rise'], 2.8],
  ['Stone: Faultline', ['faultline_split'], 2.8],
  ['Light: Mend', ['mend'], 2.8],
  ['Void: Hollow Purple', ['purple'], 4.4],
  ['Ultimate: Rising Sun', ['risingsun'], 5.6],
];

async function audition(newPage: () => Promise<Page>): Promise<void> {
  const list: [number, string][] = [
    [0, `Zoltraak held 4 s, BEFORE (${OLD})`],
    [5, 'Zoltraak held 4 s, NOW, at the same volume setting'],
  ];
  const events: Event[] = [...held('zoltraak', 0, 4), [4.02, 'cue', 'zoltraak_charged', { part: 'both' }]];
  let t = 7;
  for (const [label, ids, gap] of AUDITION) {
    list.push([5 + t, label]);
    for (const id of ids) {
      events.push([t, 'cue', id, { part: 'both' }]);
      t += gap;
    }
    t += 0.35;
  }
  const was = await play(newPage, OLD, 5, held('zoltraak', 0, 4));
  const now = await play(newPage, null, t + 1.5, events);
  const all = new Float32Array(was.length + now.length);
  all.set(was);
  all.set(now, was.length);
  const file = '.shots/audition.wav';
  writeFileSync(file, wav(all, 2));
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', file, '-b:a', '192k', '.shots/audition.mp3']);
  const stamp = (s: number): string => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
  const text = list.map(([s, label]) => `${stamp(s)}  ${label}`).join('\n');
  writeFileSync('.shots/audition.txt', `${text}\n`);
  console.log(`${text}\n${resolve('.shots/audition.mp3')} (${(all.length / 2 / RATE).toFixed(1)} s)`);
}

// ---- run -------------------------------------------------------------------------------------

const browser = await launchChromium(true);
const newPage = (): Promise<Page> => browser.newPage();
let failed = false;
try {
  mkdirSync('.shots/cues', { recursive: true });
  if (flag('--against')) failed = !(await compareCharges(newPage, option('--against') ?? OLD));
  else if (flag('--audition')) await audition(newPage);
  else {
    const rows = await cueRows(newPage, flag('--wav') ? '.shots/cues' : undefined);
    const trims = new Map<string, [number, number]>();
    console.log('cue                       part     tier      raw    trim  result  target   peak  whine  centroid  length');
    for (const r of rows) {
      const wanted = Math.min(MAX_LIFT, Math.round((r.target - r.lufs) * 10) / 10);
      const pair = trims.get(r.id) ?? [0, 0];
      pair[r.part === 'release' ? 0 : 1] = wanted;
      trims.set(r.id, pair);
      const trim = flag('--write') ? wanted : (CUE_TRIM[r.id]?.[r.part === 'release' ? 0 : 1] ?? 0);
      const result = r.lufs + trim;
      const notes = [
        r.lufs < -60 ? 'SILENT' : '',
        Math.abs(trim - wanted) > 1.5 ? 'OFF TARGET' : '',
        r.peak + trim > 6 ? 'HOT' : '',
        r.end + trim > -50 ? `CUT OFF (${(r.end + trim).toFixed(0)} dB)` : '',
      ].filter(Boolean);
      if (notes.length) failed = true;
      console.log(
        `${r.id.padEnd(25)} ${r.part.padEnd(8)} ${cueTier(CUES[r.id]).padEnd(8)} ${r.lufs.toFixed(1).padStart(5)} ${trim.toFixed(1).padStart(7)} ${result.toFixed(1).padStart(7)} ${r.target.toFixed(1).padStart(7)} ${(r.peak + trim).toFixed(1).padStart(6)} ${r.tonal.toFixed(2).padStart(6)} ${r.centroid.toFixed(0).padStart(9)} ${r.seconds.toFixed(2).padStart(7)}  ${notes.join(', ')}`,
      );
    }
    if (flag('--write')) {
      const file = 'src/audio/levels.ts';
      mkdirSync(dirname(file), { recursive: true });
      const lines = [...trims].map(([id, [a, b]]) => `  ${/^[a-z_0-9]+$/.test(id) ? id : `'${id}'`}: [${a}, ${b}],`);
      writeFileSync(file, `/** Trims in dB, measured and written by \`scripts/audio-levels.ts --write\`: run it after changing a cue. */\nexport const CUE_TRIM: Readonly<Record<string, readonly [release: number, impact: number]>> = {\n${lines.join('\n')}\n};\n`);
      console.log(`wrote ${file}: ${lines.length} cues`);
    }
  }
} finally {
  await closeBrowser(browser);
}
console.log(failed ? 'LEVELS FAIL' : 'LEVELS PASS');
process.exit(failed ? 1 : 0);
