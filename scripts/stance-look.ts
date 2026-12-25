/**
 * How the heroes stand (#132): npx tsx scripts/stance-look.ts <tag> [seraphine|elian|/path.vrm ...] → .shots/stance/<tag>-<who>.jpg
 * Front, side, back and bust with empty hands, then front and side with the staff. LAB_URL: a vite that is up.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { closeBrowser, launchChromium } from './lib/harness';

const [tag = 'now', ...who] = process.argv.slice(2);
mkdirSync('.shots/stance', { recursive: true });
const browser = await launchChromium();
const VIEWS: Array<[string, number, number, number, number]> = [['front', 0, 0.88, 5.0, 24], ['side', 1.571, 0.88, 5.0, 24], ['back', 3.1416, 0.88, 5.0, 24], ['bust', 0, 1.36, 2.0, 24], ['bust34', 0.6, 1.36, 2.0, 24], ['bustback', 3.1416, 1.36, 2.0, 24]];
await Promise.all((who.length ? who : ['seraphine', 'elian', '/.cache/drawn.vrm']).map(async (one) => {
  const drawn = one.startsWith('/');
  const name = drawn ? 'drawn' : one;
  const page = await browser.newPage({ viewport: { width: 700, height: 1000 } });
  page.on('pageerror', (e) => console.log(name, String(e).slice(0, 400)));
  await page.goto(`${process.env.LAB_URL ?? 'http://localhost:5181'}/hero-lab.html?hero=${drawn ? 'seraphine' : one}${drawn ? `&vrm=${one}` : ''}&bg=%23c4c8ce&hud=0`);
  await page.waitForFunction('window.__lab?.ready', null, { timeout: 40_000 });
  await page.evaluate('(() => { const r = __lab.slots[0].mage.rig; r.face.update = () => {}; for (const e of r.vrm.expressionManager.expressions) e.weight = 0; r.vrm.expressionManager.update(); __lab.turn(0); })()');
  const files: string[] = [];
  for (const arms of ['runehands', 'staff'] as const) {
    await page.evaluate(`(() => { const m = __lab.slots[0].mage; m.setWeapon('${arms}'); m.setStance('${arms === 'staff' ? 'ready' : 'rest'}', true); __lab.step(3); m.rig.root.traverse((o) => { if (o.isMesh && !o.isSkinnedMesh && /^runehands/.test(o.name)) { o.layers.mask = '${arms}' === 'runehands' ? 0 : 1; } }); __lab.step(0.02); })()`);
    for (const [view, turn, y, far, fov] of arms === 'staff' ? VIEWS.slice(0, 2) : VIEWS) {
      await page.evaluate(`__lab.camera({ x: ${Math.sin(turn) * far}, y: ${y}, z: ${Math.cos(turn) * far} }, { x: 0, y: ${y}, z: 0 }, ${fov})`);
      const path = `.shots/stance/_${name}-${arms}-${view}.jpg`;
      await page.screenshot({ path, type: 'jpeg', quality: 92 });
      files.push(path);
    }
  }
  spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...files.flatMap((f) => ['-i', f]), '-filter_complex', `hstack=${files.length}`, `.shots/stance/${tag}-${name}.jpg`], { stdio: 'inherit' });
  await page.close();
}));
await closeBrowser(browser);
process.exit(0);
