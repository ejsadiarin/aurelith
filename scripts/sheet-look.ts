/**
 * A character beside the sheets it was built from: npx tsx scripts/sheet-look.ts <seraphine|elian|/path.vrm> [name] [views,by,name]
 * → .shots/look/<name>-<view>.png; scripts/sheet-look.py lays them out. LAB_URL: a vite that is up.
 */
import { mkdirSync } from 'node:fs';
import { closeBrowser, launchChromium } from './lib/harness';

const [who = 'seraphine', name = 'new', only = ''] = process.argv.slice(2);
mkdirSync('.shots/look', { recursive: true });
/** turn (0 the front, + her left), middle (m), height of the picture (m), width against height */
const VIEWS: Record<string, [number, number, number, number]> = {
  front: [0, 0.86, 1.8, 0.5], left: [90, 0.86, 1.8, 0.4], back: [180, 0.86, 1.8, 0.5], right: [-90, 0.86, 1.8, 0.4], front34: [35, 0.86, 1.8, 0.5], back34: [145, 0.86, 1.8, 0.5],
  face: [0, 1.54, 0.42, 1.05], face34: [35, 1.54, 0.42, 1.05], faceleft: [90, 1.54, 0.42, 1.05], faceback: [180, 1.54, 0.42, 1.05], face34r: [-35, 1.54, 0.42, 1.05],
  body: [0, 1.2, 0.72, 0.8], bodyleft: [90, 1.2, 0.72, 0.8], body34: [35, 1.2, 0.72, 0.8], bodyback: [180, 1.2, 0.72, 0.8],
  feet: [25, 0.12, 0.32, 1.1], feetleft: [90, 0.12, 0.32, 1.1], feetback: [180, 0.12, 0.32, 1.1], eyes: [0, 1.575, 0.12, 1.6], eyes34: [30, 1.575, 0.12, 1.6],
};
/** The views are set for a sheet 1.72 m tall; the heroine is 1.86 m. */
const K = Number(process.env.TALL ?? 1.86) / 1.72;
const browser = await launchChromium();
const file = who.startsWith('/');
const all = Object.entries(VIEWS).filter(([v]) => !only || only.split(',').includes(v));
const half = Math.ceil(all.length / 2);
await Promise.all([all.slice(0, half), all.slice(half)].filter((a) => a.length).map(async (views) => {
  const page = await browser.newPage({ viewport: { width: 800, height: 1100 } });
  page.on('pageerror', (e) => console.log(String(e).slice(0, 300)));
  await page.goto(`${process.env.LAB_URL ?? 'http://localhost:5181'}/hero-lab.html?hero=${file ? 'seraphine' : who}${file ? `&vrm=${who}` : ''}&bg=%23c4c8ce&hud=0`);
  await page.waitForFunction('window.__lab?.ready', null, { timeout: 40_000 });
  await page.evaluate(`(() => {
    const m = __lab.slots[0].mage, r = m.rig;
    r.face.update = () => {};
    for (const e of r.vrm.expressionManager.expressions) e.weight = 0;
    r.vrm.expressionManager.update();
    __lab.turn(0);
    m.setWeapon('runehands'); m.setStance('rest', true);
    __lab.step(3);
    let top = r.root; while (top.parent) top = top.parent;
    top.traverse((o) => {
      if (o.isLight) { o.intensity *= 0.82; o.color?.set(0xffffff); o.groundColor?.set(0xd8dae2); if (o.shadow) o.castShadow = false; }
      if (o.isMesh && /^runehands/.test(o.name)) o.layers.mask = 0;
      if (o.isMesh && o.geometry.type === 'CircleGeometry') o.visible = false;
    });
  })()`);
  for (const [view, [turn, mid, high, wide]] of views) {
    const [middle, tall] = [mid * K, high * K];
    const h = 1100;
    const w = Math.round(h * wide);
    await page.setViewportSize({ width: w, height: h });
    await page.waitForFunction(`innerWidth === ${w}`);
    const a = (turn * Math.PI) / 180;
    const far = 20;
    await page.evaluate(`__lab.camera({ x: ${Math.sin(a) * far}, y: ${middle}, z: ${Math.cos(a) * far} }, { x: 0, y: ${middle}, z: 0 }, ${(Math.atan(tall / 2 / far) * 360) / Math.PI})`);
    await page.screenshot({ path: `.shots/look/${name}-${view}.png` });
  }
  await page.close();
}));
await closeBrowser(browser);
process.exit(0);
