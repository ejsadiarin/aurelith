/**
 * #287: the knees, seen from ahead, with real keys: when a run ends, short or long, weapon in hand and away, on both heroes and made ones.
 * A staff is never put away: one row. Four pages at once take about 3 GB.
 *   npx tsx scripts/knees-check.ts [tag]     KNEES_HERO=seraphine,male-fighter  KNEES_ONLY=katana  SMOKE_URL=<server that is up>
 * → a line for each: the most a knee stands outside hip and ankle after letting go, and standing (cm); .shots/knees/<tag>-<hero>.jpg
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

const tag = process.argv[2] ?? 'check';
const heroes = (process.env.KNEES_HERO ?? 'seraphine,elian,female-mage,male-fighter').split(',');
const families = (process.env.KNEES_ONLY ?? 'katana,staff').split(',');
/** Most a knee may stand out while a run ends, cm: of the stance the body settles into, and beside it. */
const MOST = 7;
const given = process.env.SMOKE_URL;
const server = given ? null : await startPreview(Number(process.env.KNEES_PORT ?? 4217));
const url = given ?? (server as { url: string }).url;
const browser = await launchChromium();
mkdirSync('.shots/knees', { recursive: true });
let bad = 0;
const held = process.env.KNEES_HELD ? [true] : null;
const SHOTS = [0, 9, 9, 12, 20, 70];
async function check(hero: string): Promise<void> {
  const page = await browser.newPage({ viewport: { width: 300, height: 380 } });
  const male = /^(male|elian)/.test(hero);
  await openGame(page, url, `play=1&training=1&seed=1&debug=1&mute=1&quality=low&hero=${male ? 'elian' : 'seraphine'}&weapon=katana`);
  await waitForPlaying(page, { timeout: 90_000 });
  await page.addStyleTag({ content: 'body * { visibility: hidden !important; } #game-root canvas { visibility: visible !important; }' });
  await debug(page, '(async () => { __a.training.clear(); __a.pause(); })()');
  const [gender, outfit] = hero.split('-');
  if (outfit) await debug(page, `__a.creator.wear({ gender: '${gender}', outfit: '${outfit}' }, 'Test')`);
  const tiles: sharp.OverlayOptions[] = [];
  let row = 0;
  for (const family of families) for (const drawn of held ?? (family === 'staff' ? [true] : [true, false])) for (const frames of [40, 47, 54, 62, 240, 248]) {
    await debug(page, `(async () => { __a.builds.wield('${family}'); __a.teleport(0, 26); __a.stance.force('${drawn ? 'ready' : 'rest'}', true); await __a.step(40, { render: false }); })()`);
    await page.keyboard.down('KeyW');
    await debug(page, `__a.step(${frames}, { render: false })`);
    await page.keyboard.up('KeyW');
    const ways: number[][] = [];
    for (const [col, n] of SHOTS.entries()) {
      if (n) ways.push(...(await debug(page, `(async () => { const out = []; for (let i = 0; i < ${n}; i++) { await __a.step(1, { render: false }); out.push(__a.motion.knees()); } return out; })()`) as number[][]));
      if (frames !== 240) continue;
      await debug(page, `(async () => { const p = __a.state().player.pos; const m = __a.motion; m.clear(); m.sample(); const yaw = m.take()[0].yaw; const f = [Math.sin(yaw), Math.cos(yaw)]; __a.camera({ x: p.x + f[0] * 3.4, y: p.y + 0.9, z: p.z + f[1] * 3.4 }, { x: p.x, y: p.y + 0.85, z: p.z }); await __a.step(1); })()`);
      tiles.push({ input: await page.screenshot({ type: 'jpeg', quality: 90 }), left: col * 300, top: row * 380 });
    }
    if (frames === 240) {
      row++;
      await debug(page, '__a.clearCamera()');
    }
    const end = ways[ways.length - 1];
    const most = [0, 1].map((k) => Math.max(...ways.map((w) => w[k])));
    const ok = most.every((m, k) => m <= Math.max(MOST, end[k] + 1.5));
    if (!ok) bad++;
    console.log(`${ok ? 'ok ' : 'BAD'} ${hero.padEnd(12)} ${family.padEnd(8)} ${drawn ? 'in hand' : 'away   '} ${(frames / 60).toFixed(2)} s  most ${most.map((v) => v.toFixed(1)).join(' / ')}  standing ${end.map((v) => v.toFixed(1)).join(' / ')}`);
  }
  await sharp({ create: { width: 300 * SHOTS.length, height: 380 * row, channels: 3, background: '#000' } }).composite(tiles).jpeg({ quality: 86 }).toFile(`.shots/knees/${tag}-${hero}.jpg`);
  await page.close();
}
await Promise.all(heroes.map(check));
await closeBrowser(browser);
await (server as { stop?: () => Promise<void> | void } | null)?.stop?.();
process.exit(bad ? 1 : 0);
