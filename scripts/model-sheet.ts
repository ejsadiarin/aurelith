/**
 * Every side of the characters for an artist or an image model: npx tsx scripts/model-sheet.ts [seraphine|elian|/path.vrm ...]
 * → .shots/sheet/<who>-<view>.png and <who>.json (where the joints lie). White light, plain grey, a long lens, one scale. LAB_URL: a vite that is up.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { closeBrowser, launchChromium } from './lib/harness';

const who = process.argv.slice(2);
mkdirSync('.shots/sheet', { recursive: true });
/** view: turn (0 the front, + her left), middle and height of the picture (of the body's height), its width against its height. */
const VIEWS: Record<string, [turn: number, middle: number, tall: number, wide: number]> = {
  front: [0, 0.5, 1.1, 0.5], back: [180, 0.5, 1.1, 0.5], left: [90, 0.5, 1.1, 0.5], right: [-90, 0.5, 1.1, 0.5], front34l: [35, 0.5, 1.1, 0.5], front34r: [-35, 0.5, 1.1, 0.5], back34: [145, 0.5, 1.1, 0.5],
  face: [0, 0.89, 0.25, 0.9], face34: [35, 0.89, 0.25, 0.9], faceleft: [90, 0.89, 0.25, 0.9], faceback: [180, 0.89, 0.25, 0.9],
  body: [0, 0.68, 0.44, 0.8], body34: [35, 0.68, 0.44, 0.8], bodyleft: [90, 0.68, 0.44, 0.8], bodyback: [180, 0.68, 0.44, 0.8],
  legs: [0, 0.25, 0.54, 0.6], legs34: [35, 0.25, 0.54, 0.6], legsleft: [90, 0.25, 0.54, 0.6], legsback: [180, 0.25, 0.54, 0.6],
};
const TALL = 1400;
const browser = await launchChromium();
for (const one of who.length ? who : ['/.cache/drawn.vrm', 'seraphine', 'elian']) {
  const drawn = one.startsWith('/');
  const name = drawn ? 'drawn' : one;
  const page = await browser.newPage({ viewport: { width: 800, height: TALL } });
  page.on('pageerror', (e) => console.log(name, String(e).slice(0, 300)));
  await page.goto(`${process.env.LAB_URL ?? 'http://localhost:5181'}/hero-lab.html?hero=${drawn ? 'seraphine' : one}${drawn ? `&vrm=${one}` : ''}&bg=%23c4c8ce&hud=0`);
  await page.waitForFunction('window.__lab?.ready', null, { timeout: 40_000 });
  const info = (await page.evaluate(`(() => {
    const m = __lab.slots[0].mage, r = m.rig;
    r.face.update = () => {};
    for (const e of r.vrm.expressionManager.expressions) e.weight = 0;
    r.vrm.expressionManager.update();
    __lab.turn(0);
    m.setWeapon('runehands'); m.setStance('rest', true);
    __lab.step(3);
    let top = r.root; while (top.parent) top = top.parent;
    top.traverse((o) => {
      if (o.isLight) { o.intensity *= 0.7; o.color?.set(0xffffff); o.groundColor?.set(0xd8dae2); if (o.shadow) o.castShadow = false; }
      if (o.isMesh && /^runehands/.test(o.name)) o.layers.mask = 0;
      if (o.isMesh && o.geometry.type === 'CircleGeometry') o.visible = false;
    });
    const v = r.root.position.clone(), out = {};
    for (const [n, b] of r.bones) if (!/index|middle|ring|pinky|thumb/.test(n)) out[n] = b.getWorldPosition(v).toArray().map((x) => +x.toFixed(4));
    return out;
  })()`)) as Record<string, number[]>;
  // The body's height with its hair, by the head's own joint.
  const height = drawn ? 1.72 : info.Head[1] + 0.245;
  writeFileSync(`.shots/sheet/${name}.json`, JSON.stringify({ height, joints: info }));
  for (const [view, [turn, middle, tall, wide]] of Object.entries(VIEWS)) {
    await page.setViewportSize({ width: Math.round(TALL * wide), height: TALL });
    await page.waitForFunction(`innerWidth === ${Math.round(TALL * wide)}`);
    const a = (turn * Math.PI) / 180;
    const far = 24;
    const fov = (Math.atan((tall * height) / 2 / far) * 360) / Math.PI;
    await page.evaluate(`__lab.camera({ x: ${Math.sin(a) * far}, y: ${middle * height}, z: ${Math.cos(a) * far} }, { x: 0, y: ${middle * height}, z: 0 }, ${fov})`);
    await page.screenshot({ path: `.shots/sheet/${name}-${view}.png` });
  }
  await page.close();
  console.log(name, height.toFixed(3));
}
await closeBrowser(browser);
process.exit(0);
