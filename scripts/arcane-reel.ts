/**
 * A captioned film of Zoltraak's kit with the HUD in the picture, on real keys and clicks (a preview that is up: SMOKE_URL):
 * npx tsx scripts/arcane-reel.ts [stacks,barrage,skyfall,combo,run] → .shots/showcase/arcane.mp4
 */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync } from 'node:fs';
import { closeBrowser, debug, launchChromium, openGame, waitForPlaying } from './lib/harness';

const only = (process.argv[2] ?? '').split(',').filter(Boolean);
const browser = await launchChromium();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const d = <T,>(js: string): Promise<T> => debug<T>(page, js);
mkdirSync('.shots/showcase', { recursive: true });
const film = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '23', '-preset', 'veryfast', '-movflags', '+faststart', '.shots/showcase/arcane.mp4'], { stdio: ['pipe', 'inherit', 'inherit'] });

type Beat = [number, () => Promise<unknown>];
const press = (code: string) => (): Promise<unknown> => page.keyboard.press(code);
const down = (code: string) => (): Promise<unknown> => page.keyboard.down(code);
const up = (code: string) => (): Promise<unknown> => page.keyboard.up(code);
const point = async (x: number, z: number, y = 1.05): Promise<void> => {
  const p = await d<{ clientX: number; clientY: number }>(`__a.aim.project(${x}, ${y}, ${z})`);
  await page.mouse.move(p.clientX, p.clientY);
};
const click = async (): Promise<void> => {
  await page.mouse.down();
  await d('__a.step(1, { render: false })');
  await page.mouse.up();
};
/** A skill's key, then its click where it should go. */
const art = (at: number, code: string, x: number, z: number, y?: number): Beat[] => [[at, press(code)], [at + 0.07, () => point(x, z, y)], [at + 0.14, click]];

async function scene(id: string, caption: string, mobs: number[][], seconds: number, beats: Beat[]): Promise<void> {
  if (only.length && !only.includes(id)) return;
  await d(`(async () => { __a.training.reset(); __a.training.clear(); __a.teleport(0, 24); ${JSON.stringify(mobs)}.forEach(([x, z]) => __a.training.spawn('sentinel', x, z)); __a.arts.face(Math.PI); await __a.step(560, { render: false }); document.getElementById('reel-caption').textContent = ${JSON.stringify(caption)}; await __a.step(2); })()`);
  const left = [...beats].sort((a, b) => a[0] - b[0]);
  for (let f = 0; f < seconds * 30; f++) {
    while (left.length && left[0][0] <= f / 30) await left.shift()![1]();
    await d('__a.step(2)');
    const frame = await page.screenshot({ type: 'jpeg', quality: 88 });
    if (!film.stdin.write(frame)) await once(film.stdin, 'drain');
  }
}

await openGame(page, process.env.SMOKE_URL ?? 'http://127.0.0.1:4171', 'play=1&training=1&seed=17&debug=1&mute=1&hero=seraphine');
await waitForPlaying(page);
await page.addStyleTag({ content: `[style*="z-index: 9999"] { opacity: 0 !important } #tutorial, .tutorial, .zone-title, .region-banner { display: none !important }
#reel-caption { position: fixed; left: 50%; top: 18px; transform: translateX(-50%); z-index: 100000; padding: 7px 16px; background: rgba(12, 13, 15, .78); color: #fff; font: 600 19px system-ui; border-radius: 6px }` });
await d(`(() => { const c = document.createElement('div'); c.id = 'reel-caption'; document.body.append(c); __a.training.panel(false); __a.pause(); __a.settings.set('controls.castMode', 'click'); __a.training.playstyle('plain'); __a.training.toggle('noCooldowns', false); __a.training.toggle('infiniteFocus', true); })()`);

await scene('stacks', 'Zoltraak: five stacks, each comes back by itself', [[0, 13]], 9, [0.3, 0.8, 1.3, 1.8, 2.3].flatMap((t) => art(t, 'KeyQ', 0, 13, 2.2)));
await scene('barrage', 'Barrage: one key, five clicks, everyone in the fan', [[1.7, 15.5], [-1.7, 14.5], [3, 12], [-3, 12]], 4, [[0.3, press('KeyE')], [0.7, () => point(0, 11)], ...[1, 1.4, 1.8, 2.2, 2.6].map((t): Beat => [t, click])]);
await scene('skyfall', 'Skyfall: three stacks', [[-2, 13], [2, 12]], 3.6, [...art(0.3, 'KeyR', -2, 13), ...art(0.9, 'KeyR', 2, 12), ...art(1.5, 'KeyR', 0, 12.5)]);
await scene('combo', 'The combination: write five runes, then Convergence (C)', [[0, 14], [2.6, 13]], 6.2, [...art(0.3, 'KeyR', 1, 13.6), ...[1.3, 1.8, 2.3].flatMap((t) => art(t, 'KeyQ', 0, 14, 2.2)), ...art(3.1, 'KeyC', 1, 13.6)]);
await scene('run', 'WASD runs. The ring shows how far a skill reaches', [[4, 6]], 4.6, [[0.2, down('KeyD')], [1.2, up('KeyD')], [1.2, down('KeyW')], [1.8, press('KeyE')], [2, () => page.mouse.move(700, 300)], [3, up('KeyW')], [3, down('KeyA')], [4.4, up('KeyA')]]);
film.stdin.end();
await once(film, 'close');
await closeBrowser(browser);
process.exit(0);
