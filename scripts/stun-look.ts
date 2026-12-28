/**
 * Stills of the Cloister (standing, struck, in a jump) and of everybody who can be stunned (a preview that is up: SMOKE_URL):
 * npx tsx scripts/stun-look.ts [cloister,foes,heroes,bar] → .shots/stun/
 */
import { KEY } from './lib/keys';
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { closeBrowser, debug, launchChromium, openGame, waitForPlaying } from './lib/harness';

const only = (process.argv[2] ?? '').split(',').filter(Boolean);
const wants = (name: string): boolean => only.length === 0 || only.includes(name);
const browser = await launchChromium();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const d = <T,>(js: string): Promise<T> => debug<T>(page, js);
mkdirSync('.shots/stun', { recursive: true });
const url = process.env.SMOKE_URL ?? 'http://127.0.0.1:4171';
const shots: Buffer[] = [];
const shot = async (): Promise<void> => void shots.push(await sharp(await page.screenshot()).resize(960).toBuffer());
const sheet = async (name: string, columns = 2): Promise<void> => {
  const rows = Math.ceil(shots.length / columns);
  await sharp({ create: { width: 960 * columns, height: 540 * rows, channels: 3, background: '#111' } })
    .composite(shots.map((input, i) => ({ input, left: (i % columns) * 960, top: Math.floor(i / columns) * 540 })))
    .jpeg({ quality: 86 })
    .toFile(`.shots/stun/${name}.jpg`);
  shots.length = 0;
};
const open = async (hero: string): Promise<void> => {
  await openGame(page, url, `play=1&training=1&seed=17&debug=1&mute=1&hero=${hero}`);
  await waitForPlaying(page);
  await page.addStyleTag({ content: '#banner, #toast-stack, #tutorial, .tutorial, .perf-hud { display: none !important }' });
  await d("(() => { __a.training.panel(false); __a.pause(); __a.settings.set('controls.castMode', 'click'); __a.training.toggle('noCooldowns', true); __a.training.toggle('infiniteFocus', true); })()");
};
const place = (style: string): Promise<unknown> => d(`(async () => { __a.training.playstyle('${style}'); __a.training.reset(); __a.training.clear(); for (const e of __a.hollow.list()) __a.hollow.hit(e.id, 1e9, 1.2); __a.teleport(0, 24); __a.arts.face(Math.PI); await __a.step(200, { render: false }); })()`);
const step = (n: number): Promise<unknown> => d(`(async () => { await __a.step(${n}); })()`);

await open('seraphine');
if (wants('cloister')) {
  await place('plain');
  await d("(__a.spawnEnemy('husk', 1, 22.6), __a.spawnEnemy('vanguard', -3, 20), __a.training.toggle('godMode', true))");
  await step(4);
  await page.keyboard.press(KEY.buff1);
  await step(22);
  await shot();
  await step(40);
  await shot();
  await d("__a.wards.strike(-3, 18, 3, 'aether')");
  await step(5);
  await shot();
  await page.keyboard.press('Space');
  await step(20);
  await shot();
  await sheet('cloister');
}
if (wants('foes')) {
  await place('plain');
  const kinds = ['husk', 'vanguard', 'archer', 'golem', 'wisp', 'flyer'];
  for (const kind of kinds) {
    const id = await d<number>(`__a.spawnEnemy('${kind}', 0, 17)`);
    await d(`(async () => { await __a.step(60, { render: false }); __a.guards.stun(${id}, 3); await __a.step(48, { render: false }); const e = __a.state().enemies.find((e) => e.id === ${id}); const k = ${kind === 'golem' ? 1.9 : 1}; __a.camera({ x: e.pos.x + 1.4 * k, y: e.pos.y + 1.7 * k, z: e.pos.z + 3 * k }, { x: e.pos.x, y: e.pos.y + 1.25 * k, z: e.pos.z }); await __a.step(2); })()`);
    await shot();
    await d(`(__a.clearCamera(), __a.hollow.hit(${id}, 1e9, 1.2), __a.step(150, { render: false }))`);
  }
  await sheet('foes', 3);
}
if (wants('heroes')) {
  for (const hero of ['seraphine', 'elian']) {
    if (hero === 'elian') await open(hero);
    for (const style of ['plain', 'infinite', 'oath']) {
      await place(style);
      await d("(async () => { __a.guards.stunHero(3); await __a.step(50); const p = __a.state().player.pos; __a.camera({ x: p.x + 1, y: p.y + 1.7, z: p.z - 2.8 }, { x: p.x, y: p.y + 1.25, z: p.z }); await __a.step(2); })()");
      await shot();
      await d('__a.clearCamera()');
    }
  }
  await sheet('heroes', 3);
}
if (wants('bar')) {
  // The row above the bar and the ticks on the dashes, as large as they really are.
  const crop = async (): Promise<void> => void shots.push(await sharp(await page.screenshot({ clip: { x: 150, y: 540, width: 800, height: 180 } })).resize(960, 540, { fit: 'contain' }).toBuffer());
  await open('seraphine');
  await d("__a.training.toggle('noCooldowns', false)");
  await place('thousand');
  await d("(__a.training.toggle('freezeDummies', true), __a.training.spawn('bulwark', 0, 22))");
  await step(10);
  await crop();
  await page.keyboard.press(KEY.buff1);
  await step(50);
  await d("__a.cast('thunderstep', { target: { x: 0, z: 16 }, charge: 1 })");
  await step(45);
  await crop();
  await step(60);
  await crop();
  await d("(async () => { for (let i = 0; i < 7; i++) { __a.teleport(0, 24); __a.arts.face(Math.PI); __a.verbs.press(); await __a.step(26); } })()");
  await crop();
  await place('infinite');
  await page.keyboard.press('KeyQ');
  await step(45);
  await page.mouse.click(640, 330);
  await step(24);
  await d("(async () => { const s = __a.aim.stone(); const p = __a.aim.project(s.x, s.y, s.z); window.__ball = [p.clientX, p.clientY]; })()");
  const [bx, by] = await d<number[]>('window.__ball');
  await page.mouse.move(bx, by);
  await step(3);
  await crop();
  await page.keyboard.press('KeyR');
  await step(20);
  await crop();
  await sheet('bar');
}
await closeBrowser(browser);
process.exit(0);
