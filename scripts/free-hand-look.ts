/**
 * Every gesture of the free hand with every weapon (#176), at the gathering and at the cast, effects cleared.
 *   npx tsx scripts/free-hand-look.ts <seraphine|elian> [front|side]        LOOK_URL or a preview on 4171
 * Pictures → .shots/freehand/<hero>-<view>-{gather,cast}.jpg: a row per weapon, a column per gesture.
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { freeHandCast } from '../src/combat/freeHand';
import type { WeaponFamily } from '../src/game/builds';
import type { SpellId } from '../src/game/types';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, waitForPlaying } from './lib/harness';

const [hero = 'seraphine', view = 'front'] = process.argv.slice(2);
const url = process.env.LOOK_URL ?? process.env.SMOKE_URL ?? 'http://127.0.0.1:4171';
const OUT = '.shots/freehand';
mkdirSync(OUT, { recursive: true });
const FIRST: WeaponFamily[] = ['katana', 'longsword', 'twinblades', 'greataxe', 'spear', 'bow'];
/** One spell for each gesture. */
const ARTS: SpellId[] = ['chainbolt', 'boulder', 'riptide', 'zoltraak', 'updraft', 'nova', 'waterprison', 'wildfire', 'lattice', 'zolring', 'mend'];
const W = 200;
const H = 250;

const browser = await launchChromium();
const page = await browser.newPage({ viewport: { width: 400, height: 500 } });
const errors = captureErrors(page);
await openGame(page, url, `play=1&training=1&seed=1&debug=1&mute=1&hero=${hero}&weapon=katana`);
await waitForPlaying(page, { timeout: 60000 });
await page.addStyleTag({ content: '#ui,#aurelith-perf,.training-panel{opacity:0!important}' });
await debug(page, "(async () => { __a.training.clear(); for (const t of ['noCooldowns', 'infiniteFocus', 'godMode']) __a.training.toggle(t, true); await __a.step(60, { render: false }); __a.pause(); document.querySelectorAll('body > *').forEach((e) => { if (!e.querySelector('canvas') && e.tagName !== 'CANVAS') e.style.opacity = 0; }); })()");
const eye = view === 'side' ? [2.9, 1.3, 0.5] : [1.0, 1.5, 2.7];
const sheets = { gather: [] as sharp.OverlayOptions[], cast: [] as sharp.OverlayOptions[] };
for (const [row, first] of FIRST.entries()) {
  await debug(page, `(async () => { __a.builds.wield('${first}'); __a.builds.second('runehands'); await __a.step(90, { render: false }); })()`);
  for (const [col, art] of ARTS.entries()) {
    const cast = freeHandCast(first, 'runehands', art)!;
    const swing = [...cast.actions.values()][0].swing!;
    await debug(page, `(async () => { __a.training.reset(); __a.teleport(0, 18); __a.arts.face(0); await __a.step(50, { render: false }); __a.vfx.clear(); __a.vfx.matter.clear();
      const p = __a.state().player.pos; __a.camera({ x: p.x + ${eye[0]}, y: p.y + ${eye[1]}, z: p.z + ${eye[2]} }, { x: p.x, y: p.y + 0.98, z: p.z });
      __a.cast('${art}', { target: { x: 0, z: 27 }, charge: 0 }); })()`);
    let at = 0;
    for (const [beat, t] of [['gather', 0.17], ['cast', swing.release + 0.05]] as const) {
      const frames = Math.round(t * 60) - at;
      at += frames;
      await debug(page, `(async () => { await __a.step(${frames}, { render: false }); __a.vfx.clear(); __a.vfx.matter.clear(); await __a.step(1); })()`);
      at++;
      const shot = await sharp(await page.screenshot({ type: 'jpeg', quality: 90 })).resize(W, H).toBuffer();
      sheets[beat].push({ input: shot, left: col * W, top: row * H });
    }
    await debug(page, '__a.step(60, { render: false })');
  }
}
for (const [beat, tiles] of Object.entries(sheets)) {
  await sharp({ create: { width: W * ARTS.length, height: H * FIRST.length, channels: 3, background: '#000' } }).composite(tiles).jpeg({ quality: 88 }).toFile(`${OUT}/${hero}-${view}-${beat}.jpg`);
}
console.log(`${OUT}/${hero}-${view}-*.jpg · rows ${FIRST.join(', ')} · columns ${ARTS.join(', ')}${errors.length ? ` · ERRORS ${errors.slice(0, 3).join(' | ')}` : ''}`);
await closeBrowser(browser);
process.exit(0);
