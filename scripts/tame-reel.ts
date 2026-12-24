/** Taming on film (#148): SMOKE_URL=… npx tsx scripts/tame-reel.ts <group> [friend groups already won] → .shots/showcase/creatures/tame-<group>.mp4: the meal, then a run together. */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync } from 'node:fs';
import { closeBrowser, debug, launchChromium, openGame, waitForPlaying } from './lib/harness';

const [group, ...friends] = process.argv.slice(2);
const big = /horse|wol/.test(group);
const OUT = '.shots/showcase/creatures';
mkdirSync(OUT, { recursive: true });
const browser = await launchChromium();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await openGame(page, process.env.SMOKE_URL!, `play=1&sandbox=1&seed=5&debug=1&mute=1&hero=${process.env.HERO ?? 'seraphine'}`);
await waitForPlaying(page, { timeout: 120_000 });
await page.addStyleTag({ content: 'body * { visibility: hidden !important; } #game-root canvas, #interaction-prompt, #interaction-prompt * { visibility: visible !important; }' });
const run = <T = unknown>(js: string): Promise<T> => debug<T>(page, `(async () => { ${js} })()`);
const offer = (): Promise<string> => page.evaluate(() => (document.getElementById('interaction-prompt')!.classList.contains('hidden') ? '' : (document.getElementById('interaction-second')!.children[1].textContent ?? '')));
await run("__a.settings.preset('high'); __a.pause(); __a.companions.food(5);");
/** Wait beside one until J would feed it. */
async function near(name: string): Promise<void> {
  await run(`const c = __a.creatures().find((q) => q.group === '${name}'); __a.teleport(c.x + 9, c.z); await __a.step(10, { render: false });`);
  for (let k = 0; k < 150 && !/^Give/.test(await offer()); k++) await run('await __a.step(24, { render: false });');
}
async function won(name: string, upTo: number): Promise<void> {
  await near(name);
  for (let k = 0; k < 8; k++) {
    const n = await run<number>('return __a.companions.list().length;');
    if (n > upTo) return;
    await page.keyboard.press('KeyJ');
    await run('await __a.step(300, { render: false });');
    for (let q = 0; q < 60 && !/^Give/.test(await offer()); q++) if ((await run<number>('return __a.companions.list().length;')) > upTo) return; else await run('await __a.step(24, { render: false });');
  }
}
for (const [i, f] of friends.entries()) await won(f, i);
await near(group);
const meals = /wol/.test(group) ? 3 : /cat|dog/.test(group) ? 1 : 2;
for (let m = 1; m < meals; m++) {
  await page.keyboard.press('KeyJ');
  await run('await __a.step(300, { render: false });');
  for (let q = 0; q < 80 && !/^Give/.test(await offer()); q++) await run('await __a.step(24, { render: false });');
}
const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-crf', '22', '-pix_fmt', 'yuv420p', `${OUT}/tame-${group}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] });
const frame = async (js: string): Promise<void> => {
  await run(`${js}; await __a.step(2);`);
  if (!ff.stdin.write(await page.screenshot({ type: 'jpeg', quality: 92 }))) await once(ff.stdin, 'drain');
};
const s = big ? 1.5 : 1;
for (let f = 0; f < 130; f++) {
  if (f === 22) await page.keyboard.press('KeyJ');
  await frame(`const h = __a.state().player.pos; let c = null, d = 1e9; for (const q of __a.creatures()) { if (q.group !== '${group}') continue; const g = Math.hypot(q.x - h.x, q.z - h.z); if (g < d) { d = g; c = q; } } const m = globalThis.__m ??= { x: (c.x + h.x) / 2, y: h.y, z: (c.z + h.z) / 2, a: Math.atan2(h.x - c.x, h.z - c.z) - 1.7 }; const r = ${2.9 * s}; const a = m.a + ${f} * 0.002; const e = { x: m.x + Math.sin(a) * r, z: m.z + Math.cos(a) * r }; __a.camera({ x: e.x, y: Math.max(m.y + ${1.1 * s}, __a.terrain.heightAt(e.x, e.z) + 0.4), z: e.z }, { x: m.x, y: m.y + ${0.62 * s}, z: m.z })`);
}
// Away over open ground, whichever way is freest.
await run(`const h = __a.state().player.pos; const trees = __a.scatter.near(h.x, h.z, 60).filter((q) => q.kind === 'tree' || q.kind === 'rock'); let best = 0, room = -1; for (let q = 0; q < 24; q++) { const a = q * Math.PI / 12; let r = 9; for (let d = 4; d < 44; d += 4) { const x = h.x + Math.sin(a) * d, z = h.z + Math.cos(a) * d; r = Math.min(r, ...trees.map((t) => Math.hypot(t.x - x, t.z - z)), 9 - 2 * Math.abs(__a.terrain.heightAt(x, z) - h.y) / Math.max(4, d) * 8); } if (r > room) { room = r; best = a; } } globalThis.__w = best; __a.physics.walkTo(h.x + Math.sin(best) * 46, h.z + Math.cos(best) * 46);`);
for (let f = 0; f < 210; f++) await frame(`const h = __a.state().player.pos; const k = globalThis.__k ??= { x: h.x, y: h.y, z: h.z }; for (const q of 'xyz') k[q] += (h[q] - k[q]) * 0.1; const a = __w + 0.55 + ${f} * 0.003; const r = 7.5; const e = { x: k.x + Math.sin(a) * r, z: k.z + Math.cos(a) * r }; __a.camera({ x: e.x, y: Math.max(k.y + 2.1, __a.terrain.heightAt(e.x, e.z) + 0.7), z: e.z }, { x: k.x, y: k.y + 0.8, z: k.z })`);
ff.stdin.end();
await once(ff, 'close');
console.log(`${group}: ${JSON.stringify((await run<Array<{ name: string; kind: string; x: number }>>('return __a.companions.list();')).map((c) => `${c.name} the ${c.kind}`))}`);
await closeBrowser(browser);
