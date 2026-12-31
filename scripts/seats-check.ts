/**
 * Sitting and shopping in Caldrath (#284), by the same key a player presses: sits on a bench by the fountain, at the café,
 * orders and pays, gets up by walking, looks into a shop and a stall. SMOKE_URL= a running server; pictures in .shots/seats/.
 */
import { mkdirSync } from 'node:fs';
import * as THREE from 'three';
import { closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';
import { kingdomPlan, KINGDOM } from '../src/world/kingdom/plan';
import { Seats } from '../src/world/kingdom/seats';

const own = process.env.SMOKE_URL ? null : await startPreview(4351);
const { city } = kingdomPlan(() => KINGDOM.capital.level, 'built');
const place = (name: string): THREE.Matrix4 => {
  const s = city.find((c) => c.name === name)!;
  return new THREE.Matrix4().makeRotationY(s.yaw).setPosition(s.x, s.y, s.z);
};
const seatOf = (name: string, i = 0): { x: number; z: number; yaw: number } => new Seats(new Map([[name, [place(name)]]])).all[i];
const browser = await launchChromium(false);
let bad = 0;
const check = (name: string, ok: boolean, more = ''): void => {
  if (!ok) bad++;
  console.log(`${ok ? '✓' : '✗'} ${name}${more ? `   ${more}` : ''}`);
};
try {
  mkdirSync('.shots/seats', { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await openGame(page, process.env.SMOKE_URL ?? own!.url, 'play=1&sandbox=1&seed=5&debug=1&mute=1');
  await waitForPlaying(page, { timeout: 120_000 });
  await debug(page, '__a.mood.hour(11)');
  const prompt = (): Promise<string> => page.evaluate(() => document.querySelector('#interaction-prompt:not(.hidden), .interaction:not(.hidden)')?.textContent?.replace(/\s+/g, ' ').trim() ?? '');
  const pos = (): Promise<{ x: number; z: number }> => debug(page, '(() => { const p = __a.state().player.pos; return { x: p.x, z: p.z }; })()');
  const shot = (name: string): Promise<unknown> => page.screenshot({ path: `.shots/seats/${name}.jpg`, type: 'jpeg', quality: 88 });
  /** Before a seat, looking at it. */
  const before = async (s: { x: number; z: number; yaw: number }, off = 0.7): Promise<void> => {
    await debug(page, `__a.teleport(${s.x + Math.sin(s.yaw) * off}, ${s.z + Math.cos(s.yaw) * off})`);
    await page.waitForTimeout(1500);
  };
  for (const [name, piece, i] of [['bench', 'cd-yard-seat', 0], ['café', 'cd-shop-cafe', 8]] as const) {
    await before(seatOf(piece, i));
    const said = await prompt();
    check(`${name}: a place to sit is offered`, /Sit down/.test(said), said);
    await page.keyboard.press('KeyG');
    await page.waitForTimeout(2200);
    await shot(`${name}-sitting`);
    const then = await prompt();
    check(`${name}: seated`, name === 'café' ? /Order/.test(then) : /Get up/.test(then), then);
    if (name === 'café') {
      const pence = (): Promise<string> => page.evaluate(() => document.getElementById('shop-purse')?.textContent ?? '');
      await page.keyboard.press('KeyG');
      await page.waitForTimeout(700);
      await shot('café-card');
      const had = await pence();
      await page.click('#panel-shop button[data-what="serve"]');
      await page.waitForTimeout(300);
      check('café: what is served is paid', (await pence()) !== had, `${had} → ${await pence()}`);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(500);
      check('café: still at the table', /Order/.test(await prompt()), await prompt());
      await shot('café-served');
    }
    const from = await pos();
    await page.keyboard.down('KeyS');
    await page.waitForTimeout(900);
    await page.keyboard.up('KeyS');
    const to = await pos();
    check(`${name}: a step gets one up`, Math.hypot(to.x - from.x, to.z - from.z) > 0.5);
  }
  for (const [piece, ahead, want] of [['cd-shop-smith', 3, 'weapons'], ['cd-shop-baker', 3.4, 'bread'], ['cd-stall-a', 1.9, 'fruit']] as const) {
    const s = city.find((c) => c.name === piece)!;
    await debug(page, `__a.teleport(${s.x + Math.sin(s.yaw) * ahead}, ${s.z + Math.cos(s.yaw) * ahead})`);
    await page.waitForTimeout(1300);
    const said = await prompt();
    check(`${piece}: its wares are offered`, said.includes(want) || /Talk to/.test(said), said);
    if (!said.includes(want)) continue;
    await page.keyboard.press('KeyG');
    await page.waitForTimeout(600);
    await shot(piece);
    check(`${piece}: the shelf is filled`, (await page.locator('#panel-shop .shop-row').count()) > 1);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  }
} finally {
  await closeBrowser(browser);
  await own?.stop();
}
process.exit(bad ? 1 : 0);
