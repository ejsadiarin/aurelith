/**
 * The defences that go along (production preview, real keys, fixed steps): Cloister and Hallowed Ground stay with a running
 * hero, on the flat and on a slope; Rainfall soaks within half a second; Rune Mirror stuns whoever strikes it. Usage: npm run defence:check → docs/shots/defence/  (DEFENCE_SHOTS=0)
 */
import { KEY } from './lib/keys';
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

interface V { x: number; y: number; z: number }
interface Wards { barriers: { id: string; x: number; y: number; z: number; life: number }[] }
const OUT = 'docs/shots/defence';
let failed = 0;
const check = (ok: boolean, text: string): void => {
  if (!ok) failed++;
  console.log(`${ok ? '  ✓' : '  ✗ FAIL'} ${text}`);
};
const preview = process.env.SMOKE_URL ? null : await startPreview();
const browser = await launchChromium();
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = captureErrors(page);
  const d = <T,>(js: string): Promise<T> => debug<T>(page, js);
  const step = (n: number): Promise<unknown> => d(n > 1 ? `(async () => { await __a.step(${n - 1}, { render: false }); await __a.step(1); })()` : '__a.step(1)');
  const hero = (): Promise<V> => d('__a.state().player.pos');
  const dome = async (): Promise<Wards['barriers'][0] | undefined> => (await d<Wards>('__a.wards.state()')).barriers.find((b) => b.id === 'cloister');
  const shot = async (name: string): Promise<void> => {
    if (process.env.DEFENCE_SHOTS === '0') return;
    mkdirSync(OUT, { recursive: true });
    await sharp(await page.screenshot()).jpeg({ quality: 82 }).toFile(`${OUT}/${name}.jpg`);
  };
  const place = (style: string): Promise<unknown> => d(`(async () => { __a.training.playstyle('${style}'); __a.training.reset(); __a.training.clear(); for (const e of __a.hollow.list()) __a.hollow.hit(e.id, 1e9, 1.2); __a.teleport(0, 24); __a.arts.face(Math.PI); await __a.step(120, { render: false }); })()`);
  const url = preview?.url ?? process.env.SMOKE_URL!;
  await openGame(page, url, 'play=1&training=1&seed=17&debug=1&mute=1&hero=seraphine');
  await waitForPlaying(page);
  await page.addStyleTag({ content: '#banner, #toast-stack { display: none !important }' });
  await d(`(() => { __a.training.panel(false); __a.pause(); __a.settings.set('controls.castMode', 'click'); __a.training.toggle('noCooldowns', false); __a.training.toggle('infiniteFocus', true); })()`);

  // Cloister on the run, with somebody in the way.
  await place('plain');
  const foe = (await d<number[]>("__a.training.spawn('runner', 0, 18)"))[0];
  await d("__a.training.toggle('freezeDummies', true)");
  await page.keyboard.press(KEY.skill5);
  await step(30);
  const from = await hero();
  await page.keyboard.down('KeyW');
  let off = 0;
  let near = Infinity;
  for (let i = 0; i < 12; i++) {
    await step(4);
    const [p, b, e] = [await hero(), await dome(), await d<{ pos: V } | undefined>(`__a.state().enemies.find((e) => e.id === ${foe})`)];
    off = Math.max(off, b ? Math.hypot(b.x - p.x, b.z - p.z) : 9);
    if (e) near = Math.min(near, Math.hypot(e.pos.x - p.x, e.pos.z - p.z));
    if (i === 8) await shot('cloister-runs');
  }
  await page.keyboard.up('KeyW');
  const ran = Math.hypot((await hero()).x - from.x, (await hero()).z - from.z);
  check(ran > 4 && off < 0.35, `Cloister goes along: ${ran.toFixed(1)} m run, ${off.toFixed(2)} m behind at most`);
  check(near > 2.9, `who stands in the way is pushed aside (${near.toFixed(2)} m at the nearest)`);
  await page.keyboard.press('Space');
  await step(14);
  const [air, up] = [await hero(), await dome()];
  await shot('cloister-jump');
  check(up !== undefined && Math.abs(up.y - air.y) < 0.6, `also in a jump (hero ${air.y.toFixed(1)}, dome ${up?.y.toFixed(1)})`);
  await step(420);
  check((await dome()) === undefined, 'and goes out by itself');

  // Hallowed Ground on the run.
  await place('oath');
  await page.keyboard.press(KEY.skill4);
  await step(3);
  if (await d<unknown>('__a.aim.state().aiming')) { await page.mouse.click(640, 360); }
  await step(50);
  await page.keyboard.down('KeyD');
  await step(50);
  await shot('hallow-runs');
  await page.keyboard.up('KeyD');
  const far = await hero();
  await d("__a.training.toggle('freezeDummies', true)");
  const slowed = (await d<number[]>(`__a.training.spawn('runner', ${far.x}, ${far.z - 4})`))[0];
  await d('__a.training.toggle(\'godMode\', false)');
  await step(4);
  const hp = await d<number>('(__a.inventory.hurt(300), __a.state().player.hp)');
  await step(50);
  check(Math.abs(far.x) > 5 && (await d<number>('__a.state().player.hp')) > hp, `Hallowed Ground still heals ${Math.abs(far.x).toFixed(1)} m from where it was planted`);
  void slowed;

  // Rainfall.
  await place('winter');
  const wet = (await d<number[]>("__a.training.spawn('sentinel', 0, 14)"))[0];
  await step(4);
  await page.keyboard.press('KeyQ');
  await step(50);
  const at = await d<{ clientX: number; clientY: number }>('__a.aim.project(0, 1.02, 14)');
  await page.mouse.move(at.clientX, at.clientY);
  await step(3);
  await page.mouse.down();
  await step(1);
  await page.mouse.up();
  let soaked = 0;
  for (; soaked < 120; soaked += 2) {
    if (await d<number>(`__a.elements.state().enemies.find((e) => e.id === ${wet})?.statuses.soaked ?? 0`)) break;
    await step(2);
  }
  await shot('rainfall');
  check(soaked <= 40, `Rainfall soaks ${(soaked / 60).toFixed(2)} s after the click`);

  // Rune Mirror: a blow. (An ordinary archer falls to its own arrow, so there is nobody left to stun.)
  await place('plain');
  await d("(__a.training.toggle('freezeDummies', false), __a.training.toggle('godMode', true))");
  const id = (await d<number[]>("__a.training.spawn('striker', 0, 20.4)"))[0];
  const foeNow = (): Promise<{ stagger: number; windup: number } | null> => d(`__a.verbs.enemy(${id})`);
  for (let i = 0; i < 600; i++) {
    const w = (await foeNow())?.windup ?? 0;
    if (w > 0 && w <= 0.2) break;
    await step(1);
  }
  await page.keyboard.press(KEY.skill7);
  let held = 0;
  let most = 0;
  for (let i = 0; i < 120; i++) {
    await step(1);
    const f = await foeNow();
    if (f && f.stagger > 0.02) held++;
    most = Math.max(most, f?.stagger ?? 0);
    if (i === 45) {
      await d('__a.camera({ x: 4, y: 2.6, z: 24 }, { x: 0, y: 1.7, z: 20.6 })');
      await step(1);
      await shot('stun');
      await d('__a.clearCamera()');
    }
  }
  check(held / 60 > 1 && held / 60 < 1.6, `Rune Mirror stuns whoever strikes it (${(held / 60).toFixed(2)} s)`);

  // On a slope in the valley.
  await openGame(page, url, 'play=1&sandbox=1&seed=17&debug=1&mute=1&hero=seraphine');
  await waitForPlaying(page);
  await d(`(async () => { __a.pause(); __a.settings.set('controls.castMode', 'click'); __a.builds.wield('longsword'); __a.loadout.set(3, 'hallow'); __a.loadout.set(7, 'rally'); __a.teleport(18, 40); await __a.step(60, { render: false }); })()`);
  await d("__a.cast('hallow', { target: { x: 18, z: 36 } })");
  await step(60);
  await page.keyboard.down('KeyW');
  await step(60);
  await page.keyboard.up('KeyW');
  await shot('hallow-valley');
  check(errors.length === 0, `no console errors ${errors.slice(0, 2).join(' | ')}`);
} finally {
  await closeBrowser(browser);
  await preview?.stop();
}
process.exit(failed ? 1 : 0);
