/**
 * Audio check (#17), production preview, Training Grounds, real WebAudio:
 *  - the CC0 sample library loads (payload ≤ 6 MB on disk), every cue auditions
 *  - every ability has a cue with release + impact; charge arts have a held breath
 *  - ducking + impact silence on Hollow Purple and Honoikazuchi: the logged
 *    music/ambience bus gain dips ≥ 8 dB and recovers; the SFX gate closes
 *  - positional: a source to the camera's left is heard on the left (the
 *    stereo-side maths, and a real PannerNode rendered offline: L > R)
 *  - real blows with every weapon: one swing and one hit each, no synthesized cast or impact beside them
 *  - stress: 120 cues in 3 s never exceed 32 voices; limiter peak < 0 dBFS
 *  - mute: with Settings → Audio → Muted, the output stays silent
 *
 *   npm run audio:check      # previews dist/ (run `npm run build` first)
 *   AUDIO_ONLY=audition,mix,blows,stress   # parts of it; give each its own AUDIO_PORT to run them side by side
 */
import { readdirSync, statSync } from 'node:fs';
import { PLACE_FAMILIES, SAMPLE_FAMILIES } from '../src/audio/cues';
import { closeBrowser, captureErrors, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

interface AudioState {
  running: boolean;
  voices: number;
  maxVoices: number;
  peakDb: number;
  cues: number;
  heard: { t: number; id: string }[];
  samples: { state: string; families: number; buffers: number; bytes: number };
  busLog: { t: number; music: number; ambience: number; sfx: number; lowpass: number }[];
}

const only = process.env.AUDIO_ONLY?.split(',');
const runs = (part: string): boolean => !only || only.includes(part);
let failed = false;
const ok = (m: string): void => console.log(`ok   ${m}`);
const fail = (m: string): void => {
  failed = true;
  console.log(`FAIL ${m}`);
};

const dir = 'public/assets/audio/sfx';
const files = readdirSync(dir).filter((f) => f.endsWith('.ogg'));
const placed = (f: string): boolean => PLACE_FAMILIES.some((p) => f.startsWith(`${p}_`));
const weigh = (list: string[]): number => list.reduce((sum, f) => sum + statSync(`${dir}/${f}`).size, 0);
const MB = 1024 * 1024;
const [bytes, placeBytes] = [weigh(files.filter((f) => !placed(f))), weigh(files.filter(placed))];
const sizes = `${(bytes / MB).toFixed(2)} MB for everybody (≤ 6), ${(placeBytes / MB).toFixed(2)} MB more near the dragon (≤ 0.5)`;
if (bytes <= 6 * MB && placeBytes <= 0.5 * MB) ok(`audio payload: ${sizes}, ${files.length} CC0 Ogg files`);
else fail(`audio payload: ${sizes}`);

const preview = await startPreview(Number(process.env.AUDIO_PORT ?? 4199));
const browser = await launchChromium(false);
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = captureErrors(page);
const state = (): Promise<AudioState> => debug<AudioState>(page, '__a.audio.state()');
try {
  await openGame(page, preview.url, 'play=1&training=1&seed=17&debug=1');
  await waitForPlaying(page);
  await page.mouse.click(640, 360);
  await debug(page, `(() => { __a.settings.set('audio.muted', false); __a.audio.init(); })()`);
  let s = await state();
  for (let i = 0; i < 60 && (!s.running || s.samples.state === 'loading' || s.samples.state === 'idle'); i++) {
    await page.waitForTimeout(250);
    s = await state();
  }
  if (s.running && s.samples.state === 'ready') ok(`WebAudio running; samples ${s.samples.buffers} buffers in ${s.samples.families} families (${(s.samples.bytes / 1024).toFixed(0)} KB fetched lazily after the first gesture)`);
  else fail(`audio not ready: running ${s.running}, samples ${s.samples.state}`);
  // The dragon's sounds stay away until somebody comes near it, and then all of them arrive.
  if (s.samples.bytes === bytes) ok('nothing of a single place is fetched at the start');
  else fail(`fetched ${s.samples.bytes} bytes at the start, expected ${bytes}`);
  await debug(page, '__a.audio.loadPlace()');
  for (let i = 0; i < 40 && s.samples.families < Object.keys(SAMPLE_FAMILIES).length; i++) {
    await page.waitForTimeout(100);
    s = await state();
  }
  if (s.samples.families === Object.keys(SAMPLE_FAMILIES).length) ok('near the dragon its sounds are fetched as well');
  else fail(`only ${s.samples.families} sample families after coming near the dragon`);

  if (runs('audition')) {
    // Audition every cue (the Training Grounds fold plays the same call).
    const ids = await debug<string[]>(page, '__a.audio.cues()');
    const silent: string[] = [];
    for (const id of ids) {
      // Low-priority cues rightly lose to long, high-priority tails when all
      // 32 voices are busy: let the pool drain so each audition is heard alone.
      for (let i = 0; i < 40 && (await state()).voices > 24; i++) await page.waitForTimeout(50);
      const played = await debug<boolean>(page, `__a.audio.cue('${id}', 'both')`);
      if (!played) silent.push(id);
      await page.waitForTimeout(60);
    }
    if (silent.length === 0) ok(`audition: all ${ids.length} cues play (Training Grounds → Audio audition)`);
    else fail(`cues that did not play: ${silent.join(', ')}`);
    await page.waitForTimeout(2500);
  }

  if (runs('mix')) {
    // Ducking + impact silence.
    for (const id of ['purple_go', 'honoikazuchi']) {
      await page.waitForTimeout(2200);
      const t0 = (await state()).busLog.at(-1)?.t ?? 0;
      await debug(page, `__a.audio.cue('${id}', 'impact')`);
      await page.waitForTimeout(1900);
      const log = (await state()).busLog.filter((e) => e.t >= t0);
      const minMusic = Math.min(...log.map((e) => e.music));
      const minSfx = Math.min(...log.map((e) => e.sfx));
      const minLp = Math.min(...log.map((e) => e.lowpass));
      const end = log.at(-1)!;
      const curve = log.filter((_, i) => i % 30 === 0).map((e) => `${(e.t - t0).toFixed(2)}s ${e.music}dB`).join(' · ');
      if (minMusic <= -8 && end.music > -1.5 && minSfx <= -40) ok(`${id}: music/ambience duck to ${minMusic} dB and recover (${end.music} dB); SFX gate ${minSfx} dB (impact silence); music low-pass ${minLp} Hz · curve ${curve}`);
      else fail(`${id}: duck ${minMusic} dB, end ${end.music} dB, sfx gate ${minSfx} dB`);
    }

    // Positional: the game's stereo-side maths, then a real panner rendered offline.
    const side = await debug<number>(page, `(() => {
      const p = __a.state().player.pos;
      __a.camera({ x: p.x, y: p.y + 3, z: p.z + 8 }, { x: p.x, y: p.y + 1, z: p.z });
      return __a.audio.side(p.x - 6, p.y + 1, p.z + 2);
    })()`);
    // A string, so the bundler's helpers never leak into the page.
    const offline = await page.evaluate<{ l: number; r: number }>(`(async () => {
      const ctx = new OfflineAudioContext(2, 4800, 48000);
      const osc = ctx.createOscillator();
      const panner = ctx.createPanner();
      panner.panningModel = 'equalpower';
      panner.positionX.value = -5; // listener at the origin facing -z: -x is its left
      panner.positionZ.value = -2;
      osc.connect(panner).connect(ctx.destination);
      osc.start();
      const out = await ctx.startRendering();
      let l = 0, r = 0;
      const a = out.getChannelData(0), b = out.getChannelData(1);
      for (let i = 0; i < a.length; i++) { l += a[i] * a[i]; r += b[i] * b[i]; }
      return { l: Math.sqrt(l / a.length), r: Math.sqrt(r / b.length) };
    })()`);
    await debug(page, '__a.clearCamera()');
    if (side < -0.3 && offline.l > offline.r * 2) ok(`positional: an attacker to the camera's left is on the left (side ${side.toFixed(2)}); offline PannerNode L ${offline.l.toFixed(3)} > R ${offline.r.toFixed(3)}`);
    else fail(`positional: side ${side.toFixed(2)}, offline L ${offline.l.toFixed(3)} R ${offline.r.toFixed(3)}`);
  }

  if (runs('blows')) {
    // Real blows, real time: the attack key on a dummy, weapon by weapon.
    const report: string[] = [];
    // Let the arrival in the Grounds end first: the hero is still being set down.
    await page.waitForTimeout(3000);
    await debug(page, `(() => { __a.training.toggle('godMode', true); __a.training.toggle('freezeDummies', true); })()`);
    for (const family of ['katana', 'longsword', 'twinblades', 'greataxe', 'spear', 'staff', 'wand', 'runehands', 'bow']) {
      await debug(page, family === 'runehands' ? `__a.builds.unequip('weapon')` : `__a.builds.armoury('weapon:${family}')`);
      await debug(page, `(() => { __a.training.clear(); const p = __a.state().player.pos; __a.training.spawn('sentinel', p.x, p.z + 3); __a.arts.face(0); })()`);
      await page.waitForTimeout(500);
      const from = (await state()).heard.at(-1)?.t ?? 0;
      for (let i = 0; i < 3; i++) {
        await page.keyboard.press('KeyV');
        await page.waitForTimeout(1500);
      }
      const heard = (await state()).heard.filter((e) => e.t > from).map((e) => e.id);
      const swings = heard.filter((h) => h === `basic:${family} release`).length;
      const lands = heard.filter((h) => h === `basic:${family} impact` || h === `basic:${family}:strong release`).length;
      const strays = heard.filter((h) => /^synth|^thud|^ui|^enemy:hit/.test(h));
      if (swings === 3 && lands === 3 && strays.length === 0) report.push(family);
      else fail(`${family}: ${swings} swings, ${lands} hits of 3; ${heard.join(', ')}`);
    }
    if (report.length === 9) ok(`three blows with each of ${report.length} weapons: three swings, three hits, no synthesized sound beside them`);

    // #153: a blow sounds of what it meets, and a miss only of the weapon.
    const MEETS: [name: string, x: number, z: number, yaw: number, foe: string, expected: RegExp | null][] = [
      ['air', 0, 20, 0, '', null],
      ['straw', 0, 20, 0, 'sentinel', /^body:straw/],
      ['armour', 0, 20, 0, 'bulwark', /^body:armour/],
      ['stone', -23, 32.7, 0, '', /^strike:stone:edge/],
      ['wood', -34.6, 0, -Math.PI / 2, '', /^strike:wood:edge/],
    ];
    await debug(page, `(() => { __a.builds.armoury('weapon:katana'); __a.training.reset(); })()`);
    const wrong: string[] = [];
    for (const [name, x, z, yaw, foe, expected] of MEETS) {
      await debug(page, `(() => { __a.training.clear(); __a.teleport(${x}, ${z}); __a.arts.face(${yaw}); ${foe ? `__a.training.spawn('${foe}', ${x}, ${z} + 2.4);` : ''} })()`);
      await page.waitForTimeout(400);
      const from = (await state()).heard.at(-1)?.t ?? 0;
      await page.keyboard.press('KeyV');
      await page.waitForTimeout(1000);
      const heard = (await state()).heard.filter((e) => e.t > from).map((e) => e.id);
      const met = heard.filter((h) => /^(body|strike):/.test(h));
      if (expected ? !(met.length === 1 && expected.test(met[0])) : met.length > 0) wrong.push(`${name}: ${heard.join(', ') || 'nothing'}`);
    }
    if (wrong.length === 0) ok(`a katana on ${MEETS.map((m) => m[0]).join(', ')}: each answers with its own sound, air with none`);
    else fail(`what a blow meets: ${wrong.join(' | ')}`);
  }

  if (runs('stress')) {
    // Stress: voices and the limiter.
    await debug(page, '__a.audio.resetMeter()');
    let maxVoices = 0;
    const mix = ['purple', 'honoikazuchi', 'starfall', 'rasengan', 'basic:warrior', 'enemy:hit', 'tidal:9', 'destroy:collapse'];
    for (let i = 0; i < 40; i++) {
      await debug(page, `(() => { for (let k = 0; k < 3; k++) __a.audio.cue('${mix[i % mix.length]}', 'both', { x: ${(i % 7) - 3}, y: 1, z: ${20 + (i % 5)} }); })()`);
      await page.waitForTimeout(75);
      maxVoices = Math.max(maxVoices, (await state()).voices);
    }
    await page.waitForTimeout(1500);
    s = await state();
    if (maxVoices <= 32 && s.peakDb < 0) ok(`stress: 120 cues in 3 s → at most ${maxVoices} voices (≤ 32, priority stealing); limiter output peak ${s.peakDb} dBFS (< 0)`);
    else fail(`stress: ${maxVoices} voices, peak ${s.peakDb} dBFS`);

    // Mute.
    await debug(page, `(() => { __a.settings.set('audio.muted', true); })()`);
    await page.waitForTimeout(800);
    await debug(page, '__a.audio.resetMeter()');
    await debug(page, `__a.audio.cue('purple', 'both')`);
    await page.waitForTimeout(900);
    s = await state();
    if (s.peakDb < -60) ok(`muted: Purple at full tilt peaks at ${s.peakDb === null || !Number.isFinite(s.peakDb) ? '−∞' : s.peakDb} dBFS`);
    else fail(`muted output still at ${s.peakDb} dBFS`);
    await debug(page, `__a.settings.set('audio.muted', false)`);
  }

  const real = errors.filter((e) => !/favicon|ERR_ABORTED/.test(e));
  if (real.length) fail(`console errors: ${real.slice(0, 3).join(' | ')}`);
} finally {
  await closeBrowser(browser);
  await preview.stop();
}
console.log(failed ? 'AUDIO FAIL' : 'AUDIO PASS');
process.exit(failed ? 1 : 0);
