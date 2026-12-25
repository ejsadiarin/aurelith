/**
 * #163: a film of the glide and of flight as it is earned: off a spire on the
 * wind, the third Halo Stone lit, flying, and a fight that brings the hero down.
 *
 *   SMOKE_URL=http://localhost:4181 npx tsx scripts/flight-film.ts   (FILM_ONLY=glide,stone,fly,fight)
 *
 * → .shots/flight/flight.mp4 and a contact sheet flight.jpg.
 */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

const OUT = '.shots/flight';
const FPS = 30;
const only = process.env.FILM_ONLY?.split(',');
mkdirSync(OUT, { recursive: true });
const preview = process.env.SMOKE_URL ? null : await startPreview(4352);
const browser = await launchChromium(false);
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = captureErrors(page);
// Filming runs slower than life: messages stay up as long as the film needs them.
await page.addInitScript('(() => { const real = globalThis.setTimeout; globalThis.setTimeout = (f, ms = 0, ...a) => real(f, ms > 1500 ? ms * 1.7 : ms, ...a); })()');
const video = `${OUT}/flight${only ? `-${only.join('-')}` : ''}`;
const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(FPS), '-i', '-', '-c:v', 'libx264', '-preset', 'medium', '-crf', '22', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', `${video}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] });
const tiles: Buffer[] = [];
let frames = 0;

/** Film `seconds`; `at` holds what happens when, `each` runs before every frame. */
async function film(name: string, seconds: number, at: Array<[number, () => Promise<unknown>]>, each?: string): Promise<void> {
  const beats = [...at];
  const total = Math.round(seconds * FPS);
  for (let f = 0; f < total; f++) {
    while (beats.length && beats[0][0] * FPS <= f) await beats.shift()![1]();
    await debug(page, `(async () => { ${each ?? ''}; await __a.step(2); })()`);
    const jpg = await page.screenshot({ type: 'jpeg', quality: 90, style: '#aurelith-perf, #loot-compare, #toast-stack { display: none !important; }' });
    if (!ff.stdin.write(jpg)) await once(ff.stdin, 'drain');
    if (f % Math.round(FPS * 0.75) === 0) tiles.push(await sharp(jpg).resize(480).toBuffer());
    frames++;
  }
  const s = await debug<Record<string, unknown>>(page, '(() => { const s = __a.state(); return { y: s.player.pos.y, ground: __a.terrain.heightAt(s.player.pos.x, s.player.pos.z), gliding: s.locomotion.gliding, flying: s.locomotion.flying, airborne: s.locomotion.airborne, enemies: s.enemies.length }; })()');
  console.log(`${name}: ${total} frames`, JSON.stringify(s));
}
const down = (k: string) => () => page.keyboard.down(k);
const up = (k: string) => () => page.keyboard.up(k);
const press = (k: string) => () => page.keyboard.press(k);
const want = (name: string): boolean => !only || only.includes(name);

try {
  await openGame(page, process.env.SMOKE_URL ?? preview!.url, 'play=1&seed=7&debug=1&mute=1&class=mage&hero=seraphine');
  await waitForPlaying(page, { timeout: 180_000 });
  await page.mouse.move(640, 40);
  await debug(page, "(async () => { __a.settings.preset('high'); await __a.voxels.ready(); __a.pause(); await __a.step(60); })()");

  if (want('glide')) {
    // The southern spire, looking north over the valley to the Arch.
    await debug(page, '(async () => { __a.teleport(11, 84, 60); await __a.step(90); })()');
    await film('glide', 8.5, [
      [0.2, press('KeyO')],
      [1.6, down('KeyW')],
      [2.9, down('Space')],
      [5, down('KeyD')],
      [6, up('KeyD')],
      [6.3, down('KeyA')],
      [7.4, up('KeyA')],
    ]);
    await page.keyboard.up('KeyW');
    await page.keyboard.up('Space');
  }

  if (want('stone') || want('fly') || want('fight')) {
    const light = async (id: string): Promise<void> => {
      await debug(page, `(async () => {
        const at = __a.siege.at('${id}'); __a.teleport(at.x + 1.5, at.z + 5); await __a.step(60); __a.siege.begin('${id}'); await __a.step(20);
        for (let i = 0; i < 40 && __a.siege.state().active && ${id === 'sun' ? 'false' : 'true'}; i++) { for (const e of __a.hollow.list()) __a.hollow.hit(e.id, 1e6, 1); await __a.step(20); }
      })()`);
    };
    await light('verdant');
    await light('tide');
    await page.waitForTimeout(9_000);
    await light('sun');
    console.log('stones', JSON.stringify(await debug(page, '__a.siege.state()')));
    const slay = (): Promise<unknown> => debug(page, '(() => { for (const e of __a.hollow.list()) __a.hollow.hit(e.id, 1e6, 1); })()');
    if (want('stone')) await film('stone', 5, [[0.5, slay], [1.2, slay], [1.8, slay]]);
    else for (let i = 0; i < 20; i++) { await slay(); await debug(page, '__a.step(20)'); }
    // The fight is over, and so is its grace.
    await debug(page, '__a.step(180)');
  }

  if (want('fly')) {
    await film('fly', 6, [
      [0.2, press('KeyO')],
      [0.4, down('Space')],
      [1.2, down('KeyW')],
      [2.2, up('Space')],
      [2.4, down('ShiftLeft')],
      [3.6, down('KeyD')],
      [4.8, up('KeyD')],
      [5, up('ShiftLeft')],
    ]);
    await page.keyboard.up('KeyW');
  }

  if (want('fight')) {
    if (!want('fly')) { await page.keyboard.press('KeyO'); await page.keyboard.down('Space'); await debug(page, '__a.step(110)'); await page.keyboard.up('Space'); }
    await debug(page, `(async () => { __a.teleport(8, 34); await __a.step(30); })()`);
    if (!(await debug<boolean>(page, '__a.state().locomotion.flying'))) await page.keyboard.press('KeyO');
    await page.keyboard.down('Space');
    await debug(page, '__a.step(80)');
    await page.keyboard.up('Space');
    await debug(page, '__a.step(40)');
    await film('fight', 7.5, [
      [0, down('KeyW')],
      [0.7, () => debug(page, `(() => { const p = __a.state().player.pos; for (const [dx, dz] of [[-2, -13], [2.5, -15], [0, -18]]) __a.spawnEnemy('husk', p.x + dx, p.z + dz); })()`)],
      [3.3, up('KeyW')],
      [4.3, press('KeyV')],
    ]);
  }
} finally {
  ff.stdin.end();
  await once(ff, 'close');
  const rows = Math.ceil(tiles.length / 5);
  if (rows) await sharp({ create: { width: 2400, height: rows * 270, channels: 3, background: '#000' } }).composite(tiles.map((input, i) => ({ input, left: (i % 5) * 480, top: Math.floor(i / 5) * 270 }))).jpeg({ quality: 84 }).toFile(`${video}.jpg`);
  console.log(`${video}.mp4 · ${(frames / FPS).toFixed(1)} s${errors.length ? ` · ERRORS ${errors.slice(0, 3).join(' | ')}` : ''}`);
  await closeBrowser(browser);
  await preview?.stop();
}
process.exit(0);
