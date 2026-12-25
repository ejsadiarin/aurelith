/**
 * Every weapon drawn and carried on the run (#176), from the side and from behind.
 *   LOOK_URL=http://127.0.0.1:5181 npx tsx scripts/run-look.ts <tag> [katana,spear…] [seraphine|elian]  → .shots/run/<tag>.jpg
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { closeBrowser, debug, launchChromium, openGame, waitForPlaying } from './lib/harness';
const [tag = 'now', list = 'katana,longsword,twinblades,greataxe,spear,staff,wand,bow', hero = 'seraphine'] = process.argv.slice(2);
mkdirSync('.shots/run', { recursive: true });
const families = list.split(',');
const key = (down: boolean): string => `window.dispatchEvent(new KeyboardEvent('key${down ? 'down' : 'up'}', { code: 'KeyD', key: 'd', bubbles: true }))`;
const browser = await launchChromium();
const page = await browser.newPage({ viewport: { width: 420, height: 420 } });
await openGame(page, process.env.LOOK_URL ?? 'http://127.0.0.1:4171', `play=1&training=1&seed=1&debug=1&mute=1&hero=${hero}&weapon=katana`);
await waitForPlaying(page, { timeout: 90000 });
await debug(page, "(async () => { __a.training.clear(); __a.pause(); document.querySelectorAll('body > *').forEach((e) => { if (!e.querySelector('canvas') && e.tagName !== 'CANVAS') e.style.opacity = 0; }); })()");
const tiles: sharp.OverlayOptions[] = [];
for (const [row, family] of families.entries()) {
  await debug(page, `(async () => { __a.clearCamera(); __a.builds.wield('${family}'); __a.teleport(-8, 24); __a.stance.force('ready', true); await __a.step(40, { render: false }); ${key(true)}; await __a.step(60, { render: false }); })()`);
  for (let i = 0; i < 6; i++) {
    const [side, up, back] = i < 4 ? [2.6, 1.2, 0.2] : [0.5, 1.7, -2.8];
    await debug(page, `(async () => { await __a.step(6, { render: false }); const p = __a.state().player.pos; const v = [${side}, ${back}]; __a.camera({ x: p.x + v[1], y: p.y + ${up}, z: p.z + v[0] }, { x: p.x, y: p.y + 0.95, z: p.z }); await __a.step(1); })()`);
    tiles.push({ input: await sharp(await page.screenshot({ type: 'jpeg', quality: 90 })).resize(300, 300).toBuffer(), left: i * 300, top: row * 300 });
  }
  await debug(page, `(async () => { ${key(false)}; await __a.step(30, { render: false }); })()`);
}
await sharp({ create: { width: 1800, height: 300 * families.length, channels: 3, background: '#000' } }).composite(tiles).jpeg({ quality: 88 }).toFile(`.shots/run/${tag}.jpg`);
await closeBrowser(browser);
process.exit(0);
