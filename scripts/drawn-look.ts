/** The drawn character in the hero lab: npx tsx scripts/drawn-look.ts [/path.vrm] → .shots/drawn/look.jpg. LAB_URL: a vite that is up. */
import { mkdirSync } from 'node:fs';
import { closeBrowser, launchChromium } from './lib/harness';

mkdirSync('.shots/drawn', { recursive: true });
const browser = await launchChromium();
const page = await browser.newPage({ viewport: { width: 2000, height: 1100 } });
page.on('console', (m) => { if (/error|warn/i.test(m.type())) console.log(m.text().slice(0, 300)); });
page.on('pageerror', (e) => console.log('page error', String(e).slice(0, 400)));
await page.goto(`${process.env.LAB_URL ?? 'http://localhost:5181'}/hero-lab.html?vrm=${process.argv[2] ?? '/.cache/drawn.vrm'}&hero=seraphine&bg=%23c4c8ce&hud=0`);
await page.waitForFunction('window.__lab?.ready', null, { timeout: 30_000 });
// Eyes open: no blink, no shy look for the picture.
await page.evaluate(`(() => { const r = __lab.slots[0].mage.rig; r.face.update = () => {}; for (const e of r.vrm.expressionManager.expressions) e.weight = 0; r.vrm.expressionManager.update(); })()`);
const shots: Array<[string, number, number, number, number]> = [['front', 0, 0.9, 5.4, 24], ['three', 0.7, 0.9, 5.4, 24], ['side', 1.571, 0.9, 5.4, 24], ['back', 3.1416, 0.9, 5.4, 24], ['bust', 0, 1.42, 1.9, 24], ['bust34', 0.6, 1.42, 1.9, 24], ['bustside', 1.571, 1.42, 1.9, 24], ['bustback', 3.1416, 1.42, 1.9, 24]];
for (const [name, turn, y, far, fov] of shots) {
  await page.evaluate(`(async () => { for (let i = 0; i < ${name === 'front' ? 60 : 1}; i++) await __lab.step(1/60, 1); __lab.camera({ x: ${Math.sin(turn) * far}, y: ${y}, z: ${Math.cos(turn) * far} }, { x: 0, y: ${y}, z: 0 }, ${fov}); await __lab.step(1/60, 1); })()`);
  await page.screenshot({ path: `.shots/drawn/${name}.jpg`, type: 'jpeg', quality: 92, clip: { x: 600, y: 0, width: 800, height: 1100 } });
}
await closeBrowser(browser);
process.exit(0);
