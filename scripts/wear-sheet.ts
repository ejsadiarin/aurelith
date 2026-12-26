/**
 * Several dressed heroes, all round, in one browser (#155): LAB_URL=… npx tsx scripts/wear-sheet.ts <her|him>:<name>… → .shots/look/<name>-g.jpg from /.cache/<name>.vrm
 * Front, three quarters, side, back three quarters, back, and near from before and behind. One page after the other: the GPU does one thing at a time.
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { closeBrowser, launchChromium } from './lib/harness';

/** turn, middle and height of the picture (m), width against height */
const VIEWS: [number, number, number, number][] = [[0, 0.98, 2.04, 0.42], [35, 0.98, 2.04, 0.42], [90, 0.98, 2.04, 0.42], [145, 0.98, 2.04, 0.42], [180, 0.98, 2.04, 0.42], [35, 1.34, 0.86, 0.7], [150, 1.34, 0.86, 0.7]];
const H = 900;
mkdirSync('.shots/look', { recursive: true });
const browser = await launchChromium();
for (const entry of process.argv.slice(2)) {
  const [who, name] = entry.split(':');
  const page = await browser.newPage({ viewport: { width: 400, height: H } });
  page.on('pageerror', (e) => console.log(name, 'page error', String(e).slice(0, 300)));
  await page.goto(`${process.env.LAB_URL ?? 'http://localhost:5181'}/hero-lab.html?hero=${who === 'him' ? 'elian' : 'seraphine'}&vrm=/.cache/${name}.vrm&bg=%23c4c8ce&hud=0`);
  await page.waitForFunction('window.__lab?.ready', null, { timeout: 40_000 });
  await page.evaluate(`(() => {
    const m = __lab.slots[0].mage, r = m.rig;
    r.face.update = () => {};
    __lab.tone(1.05); __lab.turn(0);
    m.setWeapon('runehands'); m.setStance('rest', true); __lab.step(1);
    let top = r.root; while (top.parent) top = top.parent;
    top.traverse((o) => {
      if (o.isLight) { o.intensity *= 0.82; o.color?.set(0xffffff); o.groundColor?.set(0xd8dae2); if (o.shadow) o.castShadow = false; }
      if (o.isMesh && /^runehands/.test(o.name)) o.layers.mask = 0;
      if (o.isMesh && o.geometry.type === 'CircleGeometry') o.visible = false;
    });
  })()`);
  const tiles: sharp.OverlayOptions[] = [];
  let left = 0;
  for (const [turn, middle, tall, wide] of VIEWS) {
    const w = Math.round(H * wide);
    await page.setViewportSize({ width: w, height: H });
    await page.waitForFunction(`innerWidth === ${w}`);
    const a = (turn * Math.PI) / 180;
    await page.evaluate(`__lab.camera({ x: ${Math.sin(a) * 20}, y: ${middle}, z: ${Math.cos(a) * 20} }, { x: 0, y: ${middle}, z: 0 }, ${(Math.atan(tall / 40) * 360) / Math.PI})`);
    tiles.push({ input: await page.screenshot(), left, top: 0 });
    left += w;
  }
  await sharp({ create: { width: left, height: H, channels: 3, background: '#000' } }).composite(tiles).jpeg({ quality: 88 }).toFile(`.shots/look/${name}-g.jpg`);
  await page.close();
}
await closeBrowser(browser);
process.exit(0);
