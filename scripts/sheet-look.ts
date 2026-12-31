/**
 * A character beside the sheets it was built from: npx tsx scripts/sheet-look.ts <seraphine|elian|/path.vrm> [name] [views,by,name]
 * → .shots/look/<name>-<view>.png; scripts/sheet-look.py lays them out. LAB_URL: a vite that is up.
 * A model that brings its drawing's stance (<file>.pose.json, from kit.py) stands in it; STANCE=game: as the game has her stand; POSE: the stance file of a packed one.
 * SKIN: a skin colour of the creator, for its base bodies; COLOUR, UNDER: colours of their hair (c2602f); FACE: eyes,nose,mouth (keen,straight,full); MOOD: expressions (happy=1,aa=0.4). HERO: whose rig wears the file (seraphine). TALL: his or her height, m.
 * HIDE: materials left out, by a part of their name (RegalCrown,RegalRobe).
 * WEAPON: a family in hand, drawn (longsword); BLADE: a .glb that is shown in that weapon's place.
 */
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { closeBrowser, launchChromium } from './lib/harness';

const [who = 'seraphine', name = 'new', only = ''] = process.argv.slice(2);
mkdirSync('.shots/look', { recursive: true });
/** turn (0 the front, + her left), middle (m), height of the picture (m), width against height */
const VIEWS: Record<string, [number, number, number, number]> = {
  front: [0, 0.86, 1.8, 0.5], left: [90, 0.86, 1.8, 0.4], back: [180, 0.86, 1.8, 0.5], right: [-90, 0.86, 1.8, 0.4], front34: [35, 0.86, 1.8, 0.5], back34: [145, 0.86, 1.8, 0.5],
  wide: [15, 0.92, 1.95, 1.15], wide34: [-40, 0.92, 1.95, 1.15],
  face: [0, 1.54, 0.42, 1.05], face34: [35, 1.54, 0.42, 1.05], faceleft: [90, 1.54, 0.42, 1.05], faceback: [180, 1.54, 0.42, 1.05], face34r: [-35, 1.54, 0.42, 1.05],
  body: [0, 1.2, 0.72, 0.8], bodyleft: [90, 1.2, 0.72, 0.8], body34: [35, 1.2, 0.72, 0.8], bodyback: [180, 1.2, 0.72, 0.8],
  hips: [0, 0.93, 0.62, 1], hips45: [45, 0.93, 0.62, 1], hipsleft: [90, 0.93, 0.62, 1], hips135: [135, 0.93, 0.62, 1], hipsback: [180, 0.93, 0.62, 1],
  feet: [25, 0.12, 0.32, 1.1], feetleft: [90, 0.12, 0.32, 1.1], feetback: [180, 0.12, 0.32, 1.1], eyes: [0, 1.575, 0.12, 1.6], eyes34: [30, 1.575, 0.12, 1.6], earleft: [90, 1.575, 0.13, 1.4], ear34: [40, 1.575, 0.2, 1.4],
  toes: [12, 0.05, 0.16, 1.6], toestop: [50, 0.05, 0.16, 1.6],
  hand: [0, 0.94, 0.3, 2.4], handleft: [90, 0.94, 0.3, 1.2], handin: [-90, 0.94, 0.3, 1.2],
};
// The head all the way round, in steps: turn0 … turn90.
for (let a = 0; a <= 90; a += 15) VIEWS[`turn${a}`] = [a, 1.54, 0.42, 1.05];
// And with all of the hair, right round: round0 … round330 (the angles anime heads fail at).
for (let a = 0; a < 360; a += 30) VIEWS[`round${a}`] = [a, 1.56, 0.6, 1];
// A film of one turn, as the owner's reference is: SPIN=1 → spin000 … spin355, for ffmpeg.
if (process.env.SPIN) for (let a = 0; a < 360; a += 5) VIEWS[`spin${String(a).padStart(3, '0')}`] = [a, 1.55, 0.5, 1];
// The whole figure on one turn: WHOLE=1 → whole000 … whole350.
if (process.env.WHOLE) for (let a = 0; a < 360; a += 10) VIEWS[`whole${String(a).padStart(3, '0')}`] = [a, 0.88, 1.84, 0.62];
/** The views are set for a sheet 1.72 m tall; the heroine is 1.86 m. */
const K = Number(process.env.TALL ?? 1.86) / 1.72;
const browser = await launchChromium();
const file = who.startsWith('/');
const stance = file && process.env.STANCE !== 'game' && existsSync(process.env.POSE ?? `.${who}.pose.json`) ? readFileSync(process.env.POSE ?? `.${who}.pose.json`, 'utf8') : 'null';
const all = Object.entries(VIEWS).filter(([v]) => (!only && (process.env.SPIN || process.env.WHOLE ? /^(spin|whole)/ : /^(?!turn|round)/).test(v)) || only?.split(',').includes(v));
const half = Math.ceil(all.length / 2);
await Promise.all([all.slice(0, half), all.slice(half)].filter((a) => a.length).map(async (views) => {
  const page = await browser.newPage({ viewport: { width: 800, height: 1100 } });
  page.on('console', (m) => /no bone/.test(m.text()) && console.log(m.text()));
  page.on('pageerror', (e) => console.log(String(e).slice(0, 300)));
  if (process.env.BLADE) await page.route(`**/weapons/${process.env.WEAPON}.glb*`, (route) => route.fulfill({ body: readFileSync(process.env.BLADE!), contentType: 'model/gltf-binary' }));
  await page.goto(`${process.env.LAB_URL ?? 'http://localhost:5181'}/hero-lab.html?hero=${file ? (process.env.HERO ?? 'seraphine') : who}${file ? `&vrm=${who}` : ''}&bg=%23c4c8ce&hud=0`);
  await page.waitForFunction('window.__lab?.ready', null, { timeout: 40_000 });
  await page.evaluate(`(async () => {
    const skinTone = ${process.env.SKIN ? "await import('/src/visuals/vrm/skin.ts')" : 'null'};
    const hairColour = ${process.env.COLOUR ? "await import('/src/visuals/vrm/hair.ts')" : 'null'};
    const m = __lab.slots[0].mage, r = m.rig;
    r.face.update = () => {};
    for (const e of r.vrm.expressionManager.expressions) e.weight = 0;
    r.vrm.expressionManager.update();
    __lab.tone(${process.env.TONE ?? 1.05});
    __lab.turn(0);
    ${process.env.BEND ? `r.vrm.scene.traverse((o) => { for (const x of [o.material].flat()) if (x?.uniforms?.uFaceBend) x.uniforms.uFaceBend.value = ${process.env.BEND}; });` : ''}
    m.setWeapon('${process.env.WEAPON ?? 'runehands'}'); m.setStance('${process.env.WEAPON ? 'ready' : 'rest'}', true);
    __lab.step(3);
    const hide = ${JSON.stringify((process.env.HIDE ?? '').split(',').filter(Boolean))};
    r.vrm.scene.traverse((o) => { if (o.isMesh && hide.some((h) => [o.material].flat().some((q) => q.name.includes(h)))) o.visible = false; });
    let top = r.root; while (top.parent) top = top.parent;
    top.traverse((o) => {
      if (o.isLight) { o.intensity *= 0.82; o.color?.set(0xffffff); o.groundColor?.set(0xd8dae2); if (o.shadow) o.castShadow = false; }
      if (o.isMesh && /^runehands/.test(o.name)) o.layers.mask = 0;
      if (o.isMesh && o.geometry.type === 'CircleGeometry') o.visible = false;
    });
    // SKIN: one of the creator's tones (src/game/looks.ts).
    ${process.env.FACE ? `r.setFace({ eyes: '${process.env.FACE.split(',')[0]}', nose: '${process.env.FACE.split(',')[1]}', mouth: '${process.env.FACE.split(',')[2]}' });` : ''}
    for (const [mood, weight] of ${JSON.stringify((process.env.MOOD ?? '').split(',').filter(Boolean).map((m) => [m.split('=')[0], Number(m.split('=')[1] ?? 1)]))}) r.vrm.expressionManager.setValue(mood, weight);
    r.vrm.expressionManager.update();
    if (hairColour) hairColour.setHair(r.vrm.scene, { colour: 0x${process.env.COLOUR || '0'}, under: ${process.env.UNDER ? `0x${process.env.UNDER}` : 'null'} });
    if (skinTone) skinTone.setSkin(r.vrm.scene, '${process.env.SKIN ?? ''}', '${process.env.HERO === 'elian' ? 'male' : 'female'}');
    // The drawing's stance: every bone as built, then the turns it was built with.
    const pose = ${stance};
    if (pose) {
      const M = r.root.matrixWorld.constructor;
      const parts = { Thumb: ['Metacarpal', 'Proximal', 'Distal'], other: ['Proximal', 'Intermediate', 'Distal'] };
      r.vrm.humanoid.resetRawPose();
      r.vrm.springBoneManager?.reset();
      for (const [n, m] of Object.entries(pose)) {
        const [, s, rest] = n.split('_');
        const f = /^(Thumb|Index|Middle|Ring|Little)([123])$/.exec(rest);
        const b = r.vrm.humanoid.getRawBoneNode((s === 'L' ? 'left' : 'right') + (f ? f[1] + (parts[f[1]] ?? parts.other)[f[2] - 1] : rest));
        if (!b) { console.log('no bone', n); continue; }
        const q = new M().set(m[0], m[3], m[6], 0, m[1], m[4], m[7], 0, m[2], m[5], m[8], 0, 0, 0, 0, 1);
        b.quaternion.setFromRotationMatrix(q);
      }
      // The game leaves bones alone that it did not move itself: each is told its new place.
      r.vrm.scene.traverse((o) => { o.updateMatrix(); o.updateWorldMatrix(false, false); });
    }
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
