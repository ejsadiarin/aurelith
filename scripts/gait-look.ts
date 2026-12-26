/**
 * One hero beside themselves, each column another clip (#143), at the same ground speed.
 *   npx tsx scripts/gait-look.ts <name> <hero> <speed> [--strip] "<ours>=<theirs>:<much>[:<stride>][,…]" …     ("-" = as in the game)
 * → .shots/gait/<name>.jpg (rows: side and front, six moments, a tenth of a second apart) and <name>.mp4
 * LIB=<glb>: a clip library under review instead of the game's. SMOKE_URL: a dev server that is up.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { closeBrowser, launchChromium } from './lib/harness';

const [name, hero, speed, ...columns] = process.argv.slice(2);
const out = `.shots/gait/${name}`;
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const rows = columns.map((c) => ({
  hero: hero === 'both' ? (c.startsWith('elian') ? 'elian' : 'seraphine') : hero,
  takes: c === '-' ? undefined as never : Object.fromEntries(c.replace(/^(elian|seraphine)\/?/, '').split(',').filter((t) => t.includes('=')).map((t) => {
    const [ours, rest] = t.split('=');
    const [from, much, stride] = rest.split(':');
    return [ours, { from, much: Number(much ?? 0), stride: Number(stride ?? 1) }];
  })),
}));
const browser = await launchChromium();
const page = await browser.newPage({ viewport: { width: Math.max(900, 300 * rows.length), height: 440 } });
page.on('pageerror', (e) => console.log('page error', e.message));
if (process.env.LIB) await page.route('**/hero/anims.glb*', (route) => route.fulfill({ body: readFileSync(process.env.LIB as string), contentType: 'model/gltf-binary' }));
await page.goto(`${process.env.SMOKE_URL ?? 'http://localhost:5181'}/hero-lab.html?rig=vrm&bg=%23c4c8ce&hud=0`);
await page.waitForFunction('window.__lab?.ready', null, { timeout: 40_000 });
// Side view in a column of their own, front view below: two passes over the same seconds.
const frames = Number(process.env.FRAMES ?? 48);
for (const view of ['front', 'side'] as const) {
  await page.evaluate(`(async () => { __lab.follow(null); await __lab.lineup(${JSON.stringify(rows)}, 1.25);
    for (const s of __lab.slots) { s.mage.setWeapon('runehands'); s.mage.setStance('rest', true); s.mage.setFacing(${view === 'side' ? Math.PI / 2 : 0}, true); }
    __lab.drive({ speed: ${Number(speed)}, travel: false }); __lab.step(1.5);
    __lab.camera({ x: 0, y: 0.98, z: 5.6 }, { x: 0, y: 0.93, z: 0 }, 24); })()`);
  for (let f = 0; f < frames; f++) {
    await page.evaluate('__lab.step(1 / 30)');
    await page.screenshot({ path: `${out}/${view}-${String(f).padStart(3, '0')}.jpg`, type: 'jpeg', quality: 88 });
  }
}
await closeBrowser(browser);
const run = (...args: string[]): void => void spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...args], { stdio: 'inherit' });
run('-framerate', '30', '-i', `${out}/front-%03d.jpg`, '-framerate', '30', '-i', `${out}/side-%03d.jpg`, '-filter_complex', '[0][1]vstack,scale=trunc(iw/2)*2:trunc(ih/2)*2', '-pix_fmt', 'yuv420p', `${out}.mp4`);
// Each column cut out of six moments, the side views over the front views.
const w = Math.max(900, 300 * rows.length);
for (const view of ['side', 'front']) run('-i', `${out}/${view}-%03d.jpg`, '-vf', `select='not(mod(n,3))',scale=${Math.round(w / 1.5)}:-1,tile=1x6`, '-frames:v', '1', `${out}-${view}.jpg`);
process.exit(0);
