/** The gestures and moods of the emote wheel on film (#207): SMOKE_URL=… npx tsx scripts/emote-reel.ts <hero> [attire] → .shots/emotes/<hero>.mp4 */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync } from 'node:fs';
import { FEELINGS, GESTURES } from '../src/game/emotes';
import { closeBrowser, debug, launchChromium, openGame, waitForPlaying } from './lib/harness';

const [hero = 'seraphine', attire = 'traveller'] = process.argv.slice(2);
mkdirSync('.shots/emotes', { recursive: true });
const browser = await launchChromium();
const page = await browser.newPage({ viewport: { width: 720, height: 720 } });
await openGame(page, process.env.SMOKE_URL!, `play=1&training=1&seed=5&debug=1&mute=1&hero=${hero}&weapon=runehands`);
await waitForPlaying(page, { timeout: 60_000 });
await page.addStyleTag({ content: 'body * { visibility: hidden !important; } #game-root canvas, #say { visibility: visible !important; } #say { position: fixed; bottom: 28px; width: 100%; text-align: center; font: 600 30px sans-serif; color: #fff; text-shadow: 0 2px 6px #000; z-index: 99; }' });
await page.evaluate("document.body.append(Object.assign(document.createElement('div'), { id: 'say' }))");
if (attire !== 'traveller') await debug(page, `__a.mood.wear('${attire}')`);
await debug(page, "(async () => { __a.pause(); __a.stance.force('rest', true); __a.arts.face(0); await __a.step(120, { render: false }); })()");
const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-crf', '23', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', `.shots/emotes/${hero}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] });
const film = async (frames: number, far: number, high: number, look: number, side: number): Promise<void> => {
  await debug(page, `(() => { const h = __a.state().player.pos; __a.camera({ x: h.x + ${side}, y: h.y + ${high}, z: h.z + ${far} }, { x: h.x, y: h.y + ${look}, z: h.z }); })()`);
  for (let f = 0; f < frames; f++) {
    await debug(page, '__a.step(2)');
    if (!ff.stdin.write(await page.screenshot({ type: 'jpeg', quality: 88 }))) await once(ff.stdin, 'drain');
  }
};
const say = (text: string): Promise<unknown> => page.evaluate(`document.getElementById('say').textContent = ${JSON.stringify(text)}`);
for (const g of GESTURES) {
  await say(g.name);
  await debug(page, `__a.emotes.gesture('${g.id}')`);
  await film(62, 3.2, 1.35, 0.98, 0.7);
}
await debug(page, '__a.step(260, { render: false })');
const eyes = hero === 'elian' ? 1.7 : 1.58;
for (const f of FEELINGS) {
  await say(f.name);
  await debug(page, `__a.emotes.feel('${f.id}')`);
  await film(34, 0.95, eyes, eyes - 0.03, 0.2);
}
ff.stdin.end();
await once(ff, 'close');
await closeBrowser(browser);
