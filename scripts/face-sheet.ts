/**
 * The creator's faces, side by side in one page: npx tsx scripts/face-sheet.ts <her|him> </file.vrm> <out> <turns> <mood…> -- <eyes,nose,mouth…>
 * Faces in columns, turns and moods in rows; `none` for no mood, else expressions (happy=0.85,Surprised=0.2). → .shots/look/<out>.png
 * LAB_URL: a vite that is up. COLOUR: hair (c2602f). MID, HIGH: the middle and the height of the picture, m.
 */
import { mkdirSync } from 'node:fs';
import { closeBrowser, launchChromium } from './lib/harness';

const [who, file, out, turns, ...rest] = process.argv.slice(2);
const cut = rest.indexOf('--');
const moods = rest.slice(0, cut);
const faces = rest.slice(cut + 1).map((face) => face.split(','));
const rows = turns.split(',').flatMap((turn) => moods.map((mood) => ({ turn: Number(turn), mood: mood === 'none' ? [] : mood.split(',').map((m) => [m.split('=')[0], Number(m.split('=')[1] ?? 1)]) })));
const SIZE = Math.min(420, Math.floor(2000 / faces.length));
const [middle, tall] = [Number(process.env.MID ?? (who === 'him' ? 1.765 : 1.755)), Number(process.env.HIGH ?? 0.25)];
mkdirSync('.shots/look', { recursive: true });
const browser = await launchChromium();
const page = await browser.newPage({ viewport: { width: SIZE, height: SIZE } });
page.on('pageerror', (e) => console.log('page error', String(e)));
await page.goto(`${process.env.LAB_URL ?? 'http://localhost:5181'}/hero-lab.html?hero=${who === 'him' ? 'elian' : 'seraphine'}&vrm=${file}&bg=%23c4c8ce&hud=0`);
await page.waitForFunction('window.__lab?.ready', null, { timeout: 40_000 });
await page.evaluate(`(async () => {
  const m = __lab.slots[0].mage, r = m.rig;
  r.face.update = () => {};
  __lab.tone(1.05); __lab.turn(0);
  m.setWeapon('runehands'); m.setStance('rest', true);
  __lab.step(3);
  let top = r.root; while (top.parent) top = top.parent;
  top.traverse((o) => {
    if (o.isLight) { o.intensity *= 0.82; o.color?.set(0xffffff); o.groundColor?.set(0xd8dae2); if (o.shadow) o.castShadow = false; }
    if (o.isMesh && /^runehands/.test(o.name)) o.layers.mask = 0;
    if (o.isMesh && o.geometry.type === 'CircleGeometry') o.visible = false;
  });
  ${process.env.COLOUR ? `(await import('/src/visuals/vrm/hair.ts')).setHair(r.vrm.scene, { colour: 0x${process.env.COLOUR} });` : ''}
})()`);
const shots: string[] = [];
for (const { turn, mood } of rows) {
  for (const [eyes, nose, mouth] of faces) {
    const a = (turn * Math.PI) / 180;
    await page.evaluate(`(() => {
      const r = __lab.slots[0].mage.rig, x = r.vrm.expressionManager;
      r.setFace(${JSON.stringify({ eyes, nose, mouth })});
      for (const e of x.expressions) e.weight = 0;
      for (const [name, weight] of ${JSON.stringify(mood)}) x.setValue(name, weight);
      x.update();
      const shut = (n) => x.getValue(n) ?? 0;
      r.faceBend.uFaceShut.value = Math.max(Math.min(shut('blink') + shut('happy'), 1), shut('angry') * 0.35, shut('sad') * 0.4);
      __lab.camera({ x: ${Math.sin(a) * 20}, y: ${middle}, z: ${Math.cos(a) * 20} }, { x: 0, y: ${middle}, z: 0 }, ${(Math.atan(tall / 2 / 20) * 360) / Math.PI});
    })()`);
    shots.push((await page.screenshot()).toString('base64'));
  }
}
const sheet = await browser.newPage({ viewport: { width: SIZE * faces.length, height: SIZE * rows.length } });
await sheet.setContent(`<body style="margin:0;line-height:0;font-size:0">${shots.map((s) => `<img width=${SIZE} height=${SIZE} src="data:image/png;base64,${s}">`).join('')}</body>`);
await sheet.screenshot({ path: `.shots/look/${out}.png` });
await closeBrowser(browser);
process.exit(0);
