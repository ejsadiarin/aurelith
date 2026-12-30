/**
 * The white dragon of Caldrath with its own sounds (#265), in real time through the game's own mixer; music and ambience off.
 * SMOKE_URL=… npx tsx scripts/dragon-film.ts [first-last scene] → .shots/dragon/heard-<part>.mp4, and what was heard when.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { KINGDOM, onAxis } from '../src/world/kingdom/plan';
import { closeBrowser, debug, launchChromium, openGame, waitForPlaying } from './lib/harness';

type P = [number, number, number];
/** In the castle's space (as in dragon-look.ts). `by`: the eye flies along with it; without `look` it follows its middle, `up` metres over it. */
interface Scene { title: string; hour: number; doing: string; into: number; s: number; a: P; b: P; look?: P; up?: number; by?: boolean; wait?: number }
const SCENES: Scene[] = [
  { title: 'Night: it sleeps', hour: 23, doing: 'rest', into: 0, s: 11, a: [6.5, 2.6, 1], b: [5.5, 2.4, -1], look: [-0.8, 1.6, -6], wait: 14 },
  { title: 'Morning: awake', hour: 11, doing: 'rest', into: 0, s: 8, a: [6, 3, 1], b: [5, 3, 0], look: [-1, 5, -9], wait: 14 },
  { title: 'It gathers itself and climbs', hour: 11, doing: 'crouch', into: 0, s: 8, a: [9, 2.4, 10], b: [8, 2.4, 6], up: 3 },
  { title: 'From the city: its call over the arches', hour: 11, doing: 'climb', into: 5.2, s: 11, a: [-150, 6, 92], b: [-150, 6, 92], look: [-10, 96, -12] },
  { title: 'On the wing', hour: 11, doing: 'round', into: 30, s: 9, a: [22, 6, 22], b: [24, 5, 10], up: 0, by: true },
  { title: 'It lands on the keep', hour: 11, doing: 'settle', into: 12.6, s: 11.5, a: [-52, 92, -12], b: [-40, 93, -24], up: 3 },
  { title: 'And leaps off again', hour: 11, doing: 'perch', into: 43, s: 9, a: [-44, 91, -16], b: [-48, 91, -20], up: 3 },
  { title: 'Home', hour: 11, doing: 'down', into: 5.2, s: 10.5, a: [11, 3, 7], b: [9, 3, 7], up: 2 },
];
const [first, last] = (process.argv[2] ?? `0-${SCENES.length}`).split('-').map(Number);
const [cx, cz] = onAxis(0);
const [ax, az] = onAxis(1).map((v, i) => v - [cx, cz][i]);
const floor = KINGDOM.capital.hillLevel + 0.16;
const out = '.shots/dragon';
const raw = `${out}/raw-${first}`;
rmSync(raw, { recursive: true, force: true });
mkdirSync(raw, { recursive: true });
const size = { width: 960, height: 540 };
const browser = await launchChromium(false);
const context = await browser.newContext({ viewport: size, recordVideo: { dir: raw, size } });
const page = await context.newPage();
// A second listener on whatever the game sends to the speakers.
await page.addInitScript("(() => { const old = AudioNode.prototype.connect; AudioNode.prototype.connect = function (to, ...rest) { if (to === this.context.destination && this.context instanceof AudioContext && !window.__tap) { const d = this.context.createMediaStreamDestination(); window.__tap = d; old.call(this, d); } return old.call(this, to, ...rest); }; })()");
await openGame(page, process.env.SMOKE_URL!, 'play=1&sandbox=1&seed=5&debug=1&quality=high');
await waitForPlaying(page, { timeout: 90_000 });
await page.addStyleTag({ content: 'body>*:not(#game-root):not(.cap):not(.flash),#game-root>*:not(canvas){visibility:hidden!important}body>*:not(#game-root):not(.cap):not(.flash) *,#game-root>*:not(canvas) *{visibility:hidden!important}.cap{position:fixed;left:0;right:0;bottom:28px;text-align:center;z-index:9;font:600 24px sans-serif;color:#fff;text-shadow:0 2px 6px #000,0 0 2px #000}.flash{position:fixed;inset:0;background:#0f0;z-index:99}' });
await page.mouse.click(480, 300);
const [hx, hz] = onAxis(28, 12);
await debug(page, `(() => { __a.settings.set('audio.music', 0); __a.settings.set('audio.ambience', 0); __a.settings.set('graphics.fpsCap', 60); __a.teleport(${hx}, ${hz}, 60); const c = document.createElement('div'); c.className = 'cap'; document.body.append(c); window.__cap = c; })()`);
// The eye on its way, every frame.
await page.evaluate(`(() => {
  const at = ([x, y, z]) => ({ x: ${cx} + ${ax} * z + ${az} * x, y: ${floor} + y, z: ${cz} + ${az} * z - ${ax} * x });
  const f = () => {
    const c = window.__scene;
    if (c) {
      const __a = window.__aurelith, d = __a.dragon().at, k = Math.min(1, (performance.now() - c.t0) / 1000 / c.s);
      __a.camera(at(c.a.map((q, j) => q + (c.b[j] - q) * k + (c.by ? d[j] : 0))), at(c.look ?? [d[0], d[1] + 2.9 + (c.up ?? 0), d[2]]));
    }
    requestAnimationFrame(f);
  };
  f();
})()`);
await page.waitForFunction("window.__tap && window.__aurelith.audio.state().samples.state === 'ready'", null, { timeout: 60_000 });
// Picture and sound start together: a green flash marks the moment in the picture.
await page.evaluate("(() => { const r = new MediaRecorder(window.__tap.stream, { audioBitsPerSecond: 256000 }); window.__chunks = []; r.ondataavailable = (e) => window.__chunks.push(e.data); r.onstart = () => { window.__t0 = performance.now(); const f = document.createElement('div'); f.className = 'flash'; document.body.append(f); setTimeout(() => f.remove(), 400); }; r.start(); window.__rec = r; })()");
await page.waitForTimeout(700);
const clock = (): Promise<number> => page.evaluate('(performance.now() - window.__t0) / 1000');
const cuts: Array<[number, number]> = [];
for (const c of SCENES.slice(first, last)) {
  const set = (): Promise<unknown> => page.evaluate(`window.__scene = { ...${JSON.stringify(c)}, t0: performance.now() }`);
  await debug(page, `(() => { window.__cap.textContent = ${JSON.stringify(c.title)}; __a.mood.hour(${c.hour}); __a.dragon('rest', 0); })()`);
  await set();
  await page.waitForTimeout((c.wait ?? 2.5) * 1000);
  await debug(page, `__a.dragon('${c.doing}', ${c.into})`);
  await set();
  await page.waitForTimeout(250);
  const t0 = await page.evaluate<number>('window.__tap.context.currentTime');
  const from = await clock();
  await page.waitForTimeout(c.s * 1000);
  cuts.push([from, await clock()]);
  const heard = (await debug<{ heard: Array<{ t: number; id: string }> }>(page, '__a.audio.state()')).heard;
  console.log(`${c.title}: ${heard.filter((h) => h.t >= t0 && h.id.startsWith('dragon')).map((h) => `${h.id.replace(' release', '').slice(7)}@${(h.t - t0).toFixed(1)}`).join(' ')}`);
}
const audio = (await page.evaluate("new Promise((done) => { window.__rec.onstop = () => { const f = new FileReader(); f.onload = () => done(f.result.split(',')[1]); f.readAsDataURL(new Blob(window.__chunks)); }; window.__rec.stop(); })")) as string;
writeFileSync(`${raw}/sound.webm`, Buffer.from(audio, 'base64'));
await context.close();
await closeBrowser(browser);
const video = `${raw}/${readdirSync(raw).find((f) => f.endsWith('.webm') && f !== 'sound.webm')}`;
const pixels = execFileSync('ffmpeg', ['-v', 'error', '-i', video, '-vf', 'fps=25,scale=1:1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 28 });
let zero = -1;
for (let i = 0; i + 2 < pixels.length && zero < 0; i += 3) if (pixels[i + 1] > 180 && pixels[i] < 90 && pixels[i + 2] < 90) zero = i / 3 / 25;
if (zero < 0) throw new Error('no flash in the picture');
const parts = cuts.map(([a, b], i) => `[0:v]trim=${(zero + a).toFixed(3)}:${(zero + b).toFixed(3)},setpts=PTS-STARTPTS,fps=30[v${i}];[1:a]atrim=${a.toFixed(3)}:${b.toFixed(3)},asetpts=PTS-STARTPTS,afade=t=in:d=0.05,afade=t=out:st=${(b - a - 0.25).toFixed(3)}:d=0.25[a${i}]`);
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', video, '-i', `${raw}/sound.webm`, '-filter_complex', `${parts.join(';')};${cuts.map((_, i) => `[v${i}][a${i}]`).join('')}concat=n=${cuts.length}:v=1:a=1[v][a]`, '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-crf', '23', '-preset', 'fast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', `${out}/heard-${first}.mp4`]);
rmSync(raw, { recursive: true, force: true });
process.exit(0);
