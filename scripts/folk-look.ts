/**
 * #264: the people of Caldrath (or any body of `AnimeKit`) all round, standing and walking, in the game's own light.
 *   npx tsx scripts/folk-look.ts guard knight …   → .shots/folk/<name>.jpg, and .shots/folk/all.jpg with everybody
 * LOOK_URL a dev server (vite, not a preview: the page imports the kit's own modules). The bodies are read from `public/` at every run, so a
 * rebuilt one needs no restart. ONLY=faces|bodies|all. Rows: standing and mid-walk (front, three-quarter, side, back three-quarter, back); then the face.
 * `<name>-drill.jpg`: twelve moments of the practice stroke, for who has one.
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, waitForPlaying } from './lib/harness';

const names = process.argv.slice(2).length > 0 ? process.argv.slice(2) : ['guard', 'knight', 'pupil', 'pupilf', 'noble', 'noblef'];
const only = process.env.ONLY;
const out = '.shots/folk';
mkdirSync(out, { recursive: true });
const TURNS = [0, 0.7, 1.57, 2.45, 3.14, -0.9];
const [W, H] = [400, 720];
const FACE = 400;

const browser = await launchChromium();
const page = await browser.newPage({ viewport: { width: 900, height: 900 } });
// tsx names the functions it hands to the page.
await page.addInitScript('window.__name = (f) => f');
const errors = captureErrors(page);
page.on('console', (m) => { if (/can't be used|could not load/.test(m.text())) console.log(m.text().slice(0, 400)); });
try {
  await openGame(page, process.env.LOOK_URL ?? 'http://127.0.0.1:4393', 'play=1&sandbox=1&seed=1&debug=1&mute=1&hero=elian');
  await waitForPlaying(page, { timeout: 60_000 });
  await page.addStyleTag({ content: 'body > *:not(:has(canvas)):not(canvas), #ui, #aurelith-perf, .training-panel { opacity: 0 !important }' });
  await debug(page, "(async () => { __a.settings.preset('high'); await __a.step(60); })()");
  const longest = await page.evaluate(async (list) => {
    /* eslint-disable @typescript-eslint/no-explicit-any */
    const w = window as any;
    const load = (path: string): Promise<any> => import(/* @vite-ignore */ path);
    const [{ prepareFolk, animeKit }, { AnimeHollow }, { AssetLoader }] = await Promise.all([load('/src/visuals/hollow/AnimeKit.ts'), load('/src/visuals/hollow/AnimeHollow.ts'), load('/src/assets/AssetLoader.ts')]);
    // The scene is wherever a villager stands.
    const update = AnimeHollow.prototype.update;
    const scene = await new Promise<any>((resolve) => {
      AnimeHollow.prototype.update = function (...args: unknown[]) {
        let top = this.root;
        while (top.parent) top = top.parent;
        AnimeHollow.prototype.update = update;
        resolve(top);
        return update.apply(this, args);
      };
      w.__aurelith.step(5);
    });
    let last = performance.now();
    let worst = 0;
    let on = true;
    const tick = (): void => {
      const now = performance.now();
      worst = Math.max(worst, now - last);
      last = now;
      if (on) setTimeout(tick, 0);
    };
    tick();
    const t0 = performance.now();
    await prepareFolk(new AssetLoader({ extensions: { has: () => false }, capabilities: {} }), list);
    on = false;
    const kit = animeKit();
    const p = w.__aurelith.state().player.pos;
    w.__folk = new Map(list.map((name: string, i: number) => {
      const template = kit.templates[name];
      if (!template) throw new Error(`no body ${name}: is the server older than its file?`);
      const body = new AnimeHollow(scene, template, 3);
      body.root.position.set(p.x + 5, 0, p.z + 2);
      return [name, body];
    }));
    return { worst: Math.round(worst), all: Math.round(performance.now() - t0) };
  }, names);
  console.log(`prepared in ${longest.all} ms, longest task ${longest.worst} ms`);
  // Away from his own shadow.
  await debug(page, '(async () => { const p = __a.state().player.pos; window.__spot = { x: p.x, z: p.z }; for (const b of window.__folk.values()) b.root.position.y = __a.terrain.heightAt(b.root.position.x, b.root.position.z); __a.teleport(p.x + 16, p.z - 12); await __a.step(90); __a.pause(); })()');

  /** Everybody `seconds` into standing or walking; only `name` is seen (or all). */
  const pose = (name: string | null, walking: boolean, seconds: number, yaw = 0): Promise<void> => page.evaluate(([who, walk, s, turn]) => {
    const w = window as any;
    // Whoever walks through the picture is sent away.
    const mine = new Set([...w.__folk.values()].map((b: any) => b.root));
    for (const o of [...w.__folk.values()][0].root.parent.children) if (o.name.startsWith('enemy-') && !mine.has(o)) o.position.y = -50;
    for (const [id, body] of w.__folk) {
      body.root.visible = who === null || who === id;
      if (!body.root.visible) continue;
      body.root.rotation.y = turn;
      for (let t = 0; t < (s as number); t += 1 / 60) body.update(1 / 60, t, { moving: walk, speed: walk ? 1.35 : 0, distance: 3, state: walk ? 'move' : 'idle' });
    }
  }, [name, walking, seconds, yaw] as const);
  const spot = (name: string): Promise<{ x: number; y: number; z: number; h: number; head: { x: number; y: number; z: number } }> => page.evaluate((id) => {
    const body = (window as any).__folk.get(id);
    body.root.updateMatrixWorld(true);
    const e = body.root.getObjectByName('Head').matrixWorld.elements;
    return { ...{ x: body.root.position.x, y: body.root.position.y, z: body.root.position.z }, h: body.height, head: { x: e[12], y: e[13], z: e[14] } };
  }, name);
  const shoot = async (eye: number[], at: number[], w: number, h: number, crop: number): Promise<Buffer> => {
    const v = (p: number[]): string => `{ x: ${p[0]}, y: ${p[1]}, z: ${p[2]} }`;
    await debug(page, `(async () => { __a.camera(${v(eye)}, ${v(at)}); await __a.step(1); })()`);
    const cw = Math.round((crop * w) / h);
    return sharp(await page.screenshot({ type: 'png' })).extract({ left: Math.round((900 - cw) / 2), top: Math.round((900 - crop) / 2), width: cw, height: crop }).resize(w, h).png().toBuffer();
  };

  if (only !== 'all') for (const name of names) {
    const shots: sharp.OverlayOptions[] = [];
    if (only !== 'faces') for (const [row, walk] of [false, true].entries()) for (const [i, turn] of TURNS.entries()) {
      await pose(name, walk, i === 0 ? (walk ? 1.1 : 2) : 0.13);
      const p = await spot(name);
      const d = 3.3;
      shots.push({ input: await shoot([p.x + Math.sin(turn) * d, p.y + p.h * 0.62, p.z + Math.cos(turn) * d], [p.x, p.y + p.h * 0.5, p.z], W, H, 620), left: i * W, top: row * H });
    }
    if (only !== 'faces' && await page.evaluate((id) => Boolean((window as any).__folk.get(id).template.spec.moves.drill), name)) {
      const drill: sharp.OverlayOptions[] = [];
      for (let i = 0; i < 12; i++) {
        await pose(name, false, 0);
        await page.evaluate(([id, k]) => {
          const body = (window as any).__folk.get(id);
          const clip = body.template.spec.moves.drill;
          body.present(clip, body.template.clips.get(clip).duration * (k as number), 0);
          for (let t = 0; t < 0.2; t += 1 / 60) body.update(1 / 60, t, { moving: false, speed: 0, distance: 3, state: 'idle' });
        }, [name, i / 12] as const);
        const p = await spot(name);
        drill.push({ input: await shoot([p.x + 2.3, p.y + p.h * 0.62, p.z + 2.5], [p.x, p.y + p.h * 0.5, p.z], W, H, 860), left: (i % 6) * W, top: Math.floor(i / 6) * H });
      }
      await page.evaluate((id) => (window as any).__folk.get(id).present(null), name);
      await sharp({ create: { width: W * 6, height: 2 * H, channels: 3, background: '#000' } }).composite(drill).jpeg({ quality: 88 }).toFile(`${out}/${name}-drill.jpg`);
    }
    await pose(name, false, 1.5);
    for (const [i, turn] of TURNS.entries()) {
      const p = await spot(name);
      const y = p.head.y + 0.07;
      shots.push({ input: await shoot([p.head.x + Math.sin(turn) * 1.05, y + 0.03, p.head.z + Math.cos(turn) * 1.05], [p.head.x, y, p.head.z], FACE, FACE, 640), left: i * W, top: only === 'faces' ? 0 : 2 * H });
    }
    await sharp({ create: { width: W * TURNS.length, height: only === 'faces' ? FACE : 2 * H + FACE, channels: 3, background: '#000' } }).composite(shots).jpeg({ quality: 88 }).toFile(`${out}/${name}.jpg`);
    console.log(`${out}/${name}.jpg`);
  }
  if (!only || only === 'all') {
    const shots: sharp.OverlayOptions[] = [];
    for (const [i, name] of names.entries()) for (const [row, turn] of [0.35, 2.7].entries()) {
      await pose(name, false, 1.5);
      const p = await spot(name);
      shots.push({ input: await shoot([p.x + Math.sin(turn) * 3.3, p.y + 1.1, p.z + Math.cos(turn) * 3.3], [p.x, p.y + 0.93, p.z], W, H, 620), left: i * W, top: row * H });
    }
    await sharp({ create: { width: W * names.length, height: 2 * H, channels: 3, background: '#000' } }).composite(shots).jpeg({ quality: 88 }).toFile(`${out}/all.jpg`);
    console.log(`${out}/all.jpg`);
  }
  if (errors.length) console.log('ERRORS', errors.slice(0, 4).join('\n').slice(0, 1600));
} finally {
  await closeBrowser(browser);
}
process.exit(0);
