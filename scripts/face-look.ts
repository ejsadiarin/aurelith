/**
 * #154: faces from every side in the real game, as modelled (0) over as drawn (1).
 *   npx tsx scripts/face-look.ts seraphine elian husk woman   → .shots/faces/<name>.jpg
 * Rows: near before, near after, far before, far after. LOOK_URL (a running preview or dev server).
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { closeBrowser, debug, launchChromium, openGame, waitForPlaying } from './lib/harness';

/** [yaw, elevation], radians round the head. */
const VIEWS: Array<[number, number]> = [[0, 0], [0.45, 0], [0.8, 0], [1.15, 0], [1.57, 0], [-1.35, 0], [0.4, 0.6], [0.9, 0.5], [0.5, -0.45]];
const SIZE = 300;
const HEROES = ['seraphine', 'elian'];
const FOLK = ['man', 'man2', 'woman', 'woman2'];
const names = process.argv.slice(2).length > 0 ? process.argv.slice(2) : HEROES;
const url = process.env.LOOK_URL ?? 'http://127.0.0.1:4171';
mkdirSync('.shots/faces', { recursive: true });

const browser = await launchChromium();
for (const name of names) {
  const hero = HEROES.includes(name);
  const folk = FOLK.includes(name);
  const page = await browser.newPage({ viewport: { width: 900, height: 900 } });
  await openGame(page, url, `play=1&${folk ? 'sandbox=1' : 'training=1'}&seed=1&debug=1&mute=1&hero=${hero ? name : 'elian'}${process.env.LOOK_QUERY ?? ''}`);
  await waitForPlaying(page, { timeout: 60000 });
  await page.addStyleTag({ content: 'body > *:not(:has(canvas)):not(canvas), #ui, #aurelith-perf, .training-panel { opacity: 0 !important }' });
  await debug(page, "(async () => { __a.settings.preset('high'); __a.training.clear(); await __a.step(60); })()");
  if (folk) await debug(page, '(async () => { const v = __a.village.villagers()[0]; __a.teleport(v.x + 6, v.z); await __a.step(120); })()');
  else if (!hero) await debug(page, `(async () => { const p = __a.state().player.pos; __a.hollow.hold(true); for (let i = 0; i < ${name.startsWith('husk') ? 6 : 1}; i++) __a.spawnEnemy('${name === 'huskf' ? 'husk' : name}', p.x + 5 + i * 3, p.z); await __a.step(150); })()`);
  await debug(page, '__a.pause()');
  const find = (): Promise<{ x: number; y: number; z: number; yaw: number; size: number } | null> => debug(page, `__a.faces.at(${hero ? '' : `'enemy-${name}'`})`);
  let head = await find();
  if (!head) {
    console.log(`${name}: no such body in sight`);
    continue;
  }
  const shots: Buffer[] = [];
  for (const [distance, crop] of [[0.8, 640], [2.8, 200]]) for (const bend of [0, 1]) for (const [yaw, up] of VIEWS) {
    // Villagers walk on between two pictures.
    head = (await find()) ?? head;
    const d = distance * head.size;
    const a = head.yaw + yaw;
    await debug(page, `(async () => { __a.faces.bend(${bend}); __a.camera({ x: ${head.x + Math.sin(a) * Math.cos(up) * d}, y: ${head.y + Math.sin(up) * d}, z: ${head.z + Math.cos(a) * Math.cos(up) * d} }, { x: ${head.x}, y: ${head.y}, z: ${head.z} }); await __a.step(1); })()`);
    const off = Math.round((900 - crop) / 2);
    shots.push(await sharp(await page.screenshot({ type: 'png' })).extract({ left: off, top: off, width: crop, height: crop }).resize(SIZE, SIZE).png().toBuffer());
  }
  await page.close();
  await sharp({ create: { width: SIZE * VIEWS.length, height: SIZE * 4, channels: 3, background: '#000' } })
    .composite(shots.map((input, i) => ({ input, left: (i % VIEWS.length) * SIZE, top: Math.floor(i / VIEWS.length) * SIZE })))
    .jpeg({ quality: 88 })
    .toFile(`.shots/faces/${name}.jpg`);
  console.log(`.shots/faces/${name}.jpg`);
}
await closeBrowser(browser);
process.exit(0);
