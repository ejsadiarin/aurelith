/**
 * The world, filmed (#128): each place with a slow camera, its own sound and a
 * caption, for the owner to judge the vibe on a phone.
 *
 *   npx tsx scripts/world-reel.ts               → .shots/showcase/world.mp4 + world.jpg
 *   npx tsx scripts/world-reel.ts halo steppe   films only those (several at once save time), then
 *   npx tsx scripts/world-reel.ts join          joins what was filmed
 *
 * Pictures are stepped at a fixed 30 fps; the sound of each place is recorded
 * live beside them (what the game's mixer puts out) and laid under.
 */
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

type V3 = [number, number, number];
interface Place {
  id: string;
  caption: string;
  hero: [number, number];
  /** Eye and look, from → to, as offsets from the hero's ground. */
  eye: [V3, V3];
  look: [V3, V3];
  /** Fly up first (s held). */
  fly?: number;
  /** Seconds, when not the usual. */
  seconds?: number;
  /** Fly over the land instead: x, height over ground, z of the eye along the way; the look runs ahead. */
  over?: V3[];
  /** Something happens: run when the film starts. */
  act?: string;
}

const PLACES: Place[] = [
  { id: 'lastlight', caption: 'Lastlight · where every journey begins', hero: [-18.5, 466.6], seconds: 10, eye: [[1.5, 0.7, 9.5], [-2.5, 2.4, 5]], look: [[-1.5, 2.6, -8], [-3, 11, -34]] },
  { id: 'longgreen', caption: 'The Long Green · grass to the edge of the sky', hero: [30, 385], seconds: 8, eye: [[0, 1.2, 8], [-8, 2.6, 4]], look: [[-10, 3, -20], [-24, 11, -40]] },
  { id: 'mirror', caption: 'The mirror lake at golden hour', hero: [-82, 376], seconds: 8, eye: [[2, 1.6, 6], [-3, 2.4, 0]], look: [[-10, 3, -30], [-14, 7, -40]], act: '__a.mood.hour(18.7)' },
  { id: 'lastnight', caption: 'Lastlight by night', hero: [-18.5, 466.6], seconds: 9, eye: [[7, 1.4, 8], [2, 2.2, 9]], look: [[-3, 3, -8], [-3, 8, -30]], act: '__a.mood.hour(22.8)' },
  { id: 'bearer', caption: 'The Sunbearer', hero: [2, 4], seconds: 10, eye: [[1.5, 1.1, 24], [-1, 2.6, 6]], look: [[-1, 3.4, -10], [-3, 9.5, -24]] },
  { id: 'meadow', caption: 'Grass by place · tufts, turf and a slab road', hero: [4, 0], seconds: 7, eye: [[5, 0.9, 12], [-3, 1.3, 8]], look: [[-2, 0.8, -4], [-4, 2.2, -10]] },
  { id: 'cliffs', caption: 'Weathered stone and firs', hero: [-30, -36], seconds: 7, eye: [[0, 1.4, 4], [5, 2.6, 1]], look: [[-14, 9, -18], [-10, 15, -24]] },
  { id: 'halo', caption: 'Halo Fields', hero: [-6, 26], eye: [[5, 1.9, 9], [-1, 3.0, 10]], look: [[1, 4, -20], [3, 11, -30]] },
  { id: 'elder', caption: 'The great golden tree', hero: [-47, 44], eye: [[8, 2.0, 13], [2, 3.4, 11]], look: [[-6, 8, -16], [-5, 9.5, -16]] },
  { id: 'glasswater', caption: 'Glasswater · the lake shrine', hero: [-69.4, -552], eye: [[4.6, 1.7, 8.6], [1.6, 2.6, 7.0]], look: [[-2.6, 2.0, -14], [-3.4, 3.0, -20]] },
  { id: 'emberwick', caption: 'Emberwick · always just after sunset', hero: [660, 196], eye: [[-7, 2.0, 2.2], [-4, 2.9, 4.4]], look: [[10, 2.2, -5], [10, 2.4, -6]] },
  { id: 'healing', caption: 'The world heals', hero: [656, 197], seconds: 14, eye: [[-6, 3.6, -1.4], [-4.6, 3.9, -2.4]], look: [[2, 1.6, 9], [2.4, 1.6, 9]], act: "__a.cast('starfall', { target: { x: 658.5, z: 202.4 }, charge: 1 })" },
  { id: 'whisperwood', caption: 'Whisperwood · the glowcap brook', hero: [-814, 60], eye: [[7, 1.5, 7.5], [5, 2.5, 8.6]], look: [[-9, 1.4, -5], [-9, 2.2, -4]] },
  { id: 'steppe', caption: 'Pale Steppe · the Hollow Ring', hero: [756, -720], eye: [[-4, 2.2, 8], [0, 3.6, 9]], look: [[8, 3, -20], [9, 5, -26]] },
  { id: 'journey', caption: 'From the valley down to the sea · 2 min 45 s on foot', hero: [12, 200], eye: [[0, 0, 0], [0, 0, 0]], look: [[0, 0, 0], [0, 0, 0]], seconds: 15, over: [[4, 7, 60], [10, 13, 118], [34, 15, 220], [-20, 13, 340], [-38, 12, 420], [10, 13, 560], [34, 12, 700], [-6, 8, 790], [-36, 4.5, 838], [-38, 3.2, 872]] },
  { id: 'lake', caption: 'Glasswater, grown wide', hero: [-60, -500], eye: [[0, 0, 0], [0, 0, 0]], look: [[0, 0, 0], [0, 0, 0]], seconds: 9, over: [[-40, 14, -400], [-66, 10, -490], [-80, 9, -560], [-86, 14, -620], [-60, 26, -720]] },
  { id: 'climb', caption: 'The road up through the clouds', hero: [-560, -640], eye: [[0, 0, 0], [0, 0, 0]], look: [[0, 0, 0], [0, 0, 0]], seconds: 11, over: [[-400, 7, -565], [-500, 6, -612], [-600, 6, -668], [-690, 7, -716], [-760, 16, -770], [-740, 40, -860]] },
  { id: 'river', caption: 'The river, from the lake to the sea', hero: [205, -60], eye: [[0, 0, 0], [0, 0, 0]], look: [[0, 0, 0], [0, 0, 0]], seconds: 10, over: [[205, 9, -60], [218, 8, 90], [290, 9, 240], [388, 10, 400], [340, 10, 590], [235, 10, 740], [190, 14, 880]] },
  { id: 'beach', caption: 'The Long Beach', hero: [-41, 851], eye: [[-7, 2.2, -13], [-2.5, 3.0, -9]], look: [[4, 1.4, 14], [3, 1.2, 24]] },
  { id: 'peaks', caption: 'Cloudsea Peaks · the sky temple', hero: [-716, -731], eye: [[8, 2.4, 6], [6, 6, 7]], look: [[-20, 6, -9], [-20, 9, -9]] },
  { id: 'cloudsea', caption: 'Above the valley · fly through the clouds', hero: [20, -30], fly: 9, eye: [[-20, 4, 22], [16, 9, 30]], look: [[16, 4, -40], [-6, 6, -50]] },
];
const SECONDS = 7;
const FPS = 30;
const OUT = '.shots/showcase';

const caption = (text: string): Buffer =>
  Buffer.from(`<svg width="1280" height="720"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.45"/></linearGradient></defs><rect y="600" width="1280" height="120" fill="url(#g)"/><text x="40" y="684" font-family="Cormorant Garamond, Georgia, serif" font-size="38" fill="#fff8ea">${text}</text></svg>`);

async function join(ids: string[]): Promise<void> {
  writeFileSync(`${OUT}/world/list.txt`, ids.map((id) => `file '${id}.mp4'`).join('\n'));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', `${OUT}/world/list.txt`, '-c', 'copy', `${OUT}/world.mp4`]);
  const h = 540;
  await sharp({ create: { width: 1920, height: h * Math.ceil(ids.length / 2), channels: 3, background: '#000' } })
    .composite(ids.map((id, i) => ({ input: `${OUT}/world/${id}.jpg`, left: (i % 2) * 960, top: Math.floor(i / 2) * h })))
    .jpeg({ quality: 88 })
    .toFile(`${OUT}/world.jpg`);
}

async function main(): Promise<void> {
  if (process.argv[2] === 'join') return join(PLACES.map((p) => p.id));
  const only = process.argv.slice(2);
  const places = only.length ? PLACES.filter((p) => only.includes(p.id)) : PLACES;
  mkdirSync(`${OUT}/world`, { recursive: true });
  const preview = process.env.SMOKE_URL ? null : await startPreview(4194);
  const browser = await launchChromium();
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = captureErrors(page);
  // Tap whatever goes to the speakers.
  await page.addInitScript(`(() => {
    const plug = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (to, ...rest) {
      if (to instanceof AudioDestinationNode && !(this.context instanceof OfflineAudioContext)) {
        globalThis.__tap ??= this.context.createMediaStreamDestination();
        plug.call(this, globalThis.__tap);
      }
      return plug.call(this, to, ...rest);
    };
  })()`);
  try {
    await openGame(page, process.env.SMOKE_URL ?? preview!.url, 'play=1&sandbox=1&seed=5&debug=1');
    await waitForPlaying(page, { timeout: 120_000 });
    await page.mouse.click(640, 200);
    await debug(page, '__a.audio.init()');
    if (places.some((q) => q.over)) await debug(page, "__a.hide('Seraphine', true)");
    await page.addStyleTag({ content: 'body * { visibility: hidden !important; } #game-root canvas { visibility: visible !important; }' });
    await debug(page, "__a.settings.preset('high')");
    for (const p of places) {
      const seconds = p.seconds ?? SECONDS;
      await debug(page, `__a.teleport(${p.hero[0]}, ${p.hero[1]})`);
      if (p.fly) {
        await page.keyboard.press('KeyO');
        await page.keyboard.down('Space');
        await page.waitForTimeout(p.fly * 1000);
        await page.keyboard.up('Space');
      }
      // Live first: the place's sound settles in, then is recorded.
      await page.waitForTimeout(5000);
      if (p.act) await debug(page, `(() => { ${p.act}; })()`);
      const sound = await page.evaluate(
        `new Promise((done) => { const r = new MediaRecorder(globalThis.__tap.stream, { audioBitsPerSecond: 160000 }); const bits = []; r.ondataavailable = (e) => bits.push(e.data); r.onstop = async () => { const b = new Uint8Array(await new Blob(bits).arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); done(btoa(s)); }; r.start(); setTimeout(() => r.stop(), ${seconds * 1000 + 200}); })`,
      );
      writeFileSync(`${OUT}/world/${p.id}.webm`, Buffer.from(sound as string, 'base64'));
      if (p.act) await page.waitForTimeout(3000);
      const at = await debug<{ x: number; y: number; z: number }>(page, '(() => { __a.pause(); const q = __a.state().player.pos; return { x: q.x, y: q.y, z: q.z }; })()');
      const file = `${OUT}/world/${p.id}.mp4`;
      const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-i', `${OUT}/world/${p.id}.webm`, '-map', '0:v', '-map', '1:a', '-af', `afade=t=in:d=0.6,afade=t=out:st=${seconds - 0.7}:d=0.7`, '-vf', `fade=t=in:d=0.4,fade=t=out:st=${seconds - 0.4}:d=0.4`, '-c:v', 'libx264', '-crf', '20', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-t', String(seconds), file], { stdio: ['pipe', 'inherit', 'inherit'] });
      const label = await sharp(caption(p.caption)).png().toBuffer();
      const frames = seconds * FPS;
      if (p.act) await debug(page, `(() => { ${p.act}; })()`);
      for (let f = 0; f < frames; f++) {
        const t = f / (frames - 1);
        const k = t * t * (3 - 2 * t);
        if (p.over) {
          // The hero goes along unseen, so light, sound and plants are those of the place.
          const way = (u: number): V3 => {
            const q = Math.min(0.9999, Math.max(0, u)) * (p.over!.length - 1);
            const i = Math.floor(q);
            const w = q - i;
            const at = (j: number): V3 => p.over![Math.min(p.over!.length - 1, Math.max(0, j))];
            return [0, 1, 2].map((c) => { const [a, b, d, e] = [at(i - 1)[c], at(i)[c], at(i + 1)[c], at(i + 2)[c]]; return 0.5 * (2 * b + (d - a) * w + (2 * a - 5 * b + 4 * d - e) * w * w + (3 * b - a - 3 * d + e) * w ** 3); }) as V3;
          };
          const [e, l] = [way(t * 0.9), way(t * 0.9 + 0.1)];
          await debug(page, `(async () => { const g = (x, z) => Math.max(0, __a.terrain.heightAt(x, z)); const T = (globalThis.__soft ??= {}); const want = Math.max(g(${e[0]}, ${e[2]}), g(${l[0]}, ${l[2]}) - 4); if (${f} === 0) T.y = want; T.y += (want - T.y) * 0.06; const y = Math.max(T.y + ${e[1]}, g(${e[0]}, ${e[2]}) + 2); __a.teleport(${e[0]}, ${e[2]}); __a.camera({ x: ${e[0]}, y, z: ${e[2]} }, { x: ${l[0]}, y: y - 4, z: ${l[2]} }); await __a.step(2); })()`);
        } else {
        const mix = (a: V3, b: V3): string => `{ x: ${at.x + a[0] + (b[0] - a[0]) * k}, y: ${at.y + a[1] + (b[1] - a[1]) * k}, z: ${at.z + a[2] + (b[2] - a[2]) * k} }`;
        await debug(page, `(async () => { __a.camera(${mix(...p.eye)}, ${mix(...p.look)}); await __a.step(2); })()`);
        }
        const shot = await page.screenshot({ type: 'jpeg', quality: 93 });
        const framed = await sharp(shot).composite([{ input: label }]).jpeg({ quality: 93 }).toBuffer();
        if (f === Math.round(frames * (p.act ? 0.12 : 0.6))) await sharp(framed).resize(960).toFile(`${OUT}/world/${p.id}.jpg`);
        if (!ff.stdin.write(framed)) await once(ff.stdin, 'drain');
      }
      ff.stdin.end();
      await once(ff, 'close');
      await debug(page, '(() => { __a.clearCamera(); __a.pause(false); })()');
      if (p.fly) await page.keyboard.press('KeyO');
      console.log(`${p.id} filmed`);
    }
  } finally {
    await closeBrowser(browser);
    await preview?.stop();
  }
  if (!only.length) await join(places.map((p) => p.id));
  console.log(errors.length ? `errors: ${errors.slice(0, 3).join(' | ')}` : 'world.mp4');
}

void main();
