/**
 * Petting on film and checked (#148): npx tsx scripts/pet-reel.ts <group> → .shots/showcase/creatures/pet-<group>.mp4.
 * The hero stands still, the animal comes, G is pressed for real. SMOKE_URL: a preview that is up.
 */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync } from 'node:fs';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, waitForPlaying } from './lib/harness';

interface One { group: string; x: number; y: number; z: number; clip: string; state: string }
const group = process.argv[2] ?? 'village-dog';
const film = process.env.FILM !== '0';
const s = /horse/.test(group) ? 1.45 : 0.85;
const OUT = '.shots/showcase/creatures';
mkdirSync(OUT, { recursive: true });
const browser = await launchChromium();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = captureErrors(page);
await openGame(page, process.env.SMOKE_URL!, `play=1&sandbox=1&seed=5&debug=1&mute=1&hero=${process.env.HERO ?? 'seraphine'}`);
await waitForPlaying(page, { timeout: 120_000 });
await debug(page, "__a.settings.preset('high')");
// The first arrival brings the raid: beat it, then let the village calm down.
if (/village/.test(group)) await debug(page, `(async () => { __a.pause(); __a.training?.toggle?.('godMode', true); __a.teleport(676, 196); await __a.step(20, { render: false }); for (let k = 0; k < 40; k++) { const r = __a.village.raid(); if (r.state !== 'active' || !r.raiders.length) break; const q = r.raiders[0]; __a.teleport(q.x + 5, q.z + 5); __a.cast('starfall', { target: { x: q.x, z: q.z }, charge: 1 }); await __a.step(70, { render: false }); } __a.teleport(676, 210); await __a.step(700, { render: false }); return __a.village.raid().state; })()`).then((r) => console.log(`raid: ${r}`));
// Stand before one that is awake.
await debug(page, `(async () => { __a.pause(); const all = () => __a.creatures(); let i = all().findIndex((q) => q.group === '${group}'); let c = all()[i]; __a.teleport(c.x + 13, c.z); for (let k = 0; k < 60; k++) { await __a.step(30, { render: false }); i = all().findIndex((q) => q.group === '${group}' && /rest|watch/.test(q.state) && q.clip !== 'sleep'); if (i >= 0 && k > 12) break; } if (i < 0) i = all().findIndex((q) => q.group === '${group}'); c = all()[i]; const d = ${/horse|fox/.test(group) ? 9.5 : 3.6}; const props = ${/village/.test(group)} ? __a.village.props() : []; let best = c.yaw, room = -1; for (let q = 0; q < 16; q++) { const a = c.yaw + q * Math.PI / 8; const x = c.x + Math.sin(a) * d, z = c.z + Math.cos(a) * d; const r = Math.min(9, ...props.map((e) => Math.hypot((e.x ?? e.pos?.x) - x, (e.z ?? e.pos?.z) - z))); if (r > room + 0.3) { room = r; best = a; } } __a.teleport(c.x + Math.sin(best) * d, c.z + Math.cos(best) * d); await __a.step(10, { render: false }); })()`);
const prompt = (): Promise<string> => page.evaluate(() => { return (window as unknown as { __aurelith: { inventory: { state(): { prompt: string | null } } } }).__aurelith.inventory.state().prompt ?? ''; });
await page.addStyleTag({ content: 'body * { visibility: hidden !important; } #game-root canvas, #interaction-prompt, #interaction-prompt * { visibility: visible !important; }' });
/** The second press: the other way of petting. */
const SECOND = 165;
let label = '';
for (let k = 0; k < 90 && !/Pet|Stroke/.test(label); k++) {
  await debug(page, '__a.step(20, { render: false })');
  label = await prompt();
}
const one = (): Promise<One> => debug<One>(page, '(() => { const s = __a.state().player.pos; const list = __a.creatures(); let b = 0, d = 1e9; list.forEach((q, i) => { const g = Math.hypot(q.x - s.x, q.z - s.z); if (g < d) { d = g; b = i; } }); globalThis.__i = b; return list[b]; })()');
console.log(`prompt: ${label || 'none'}; ${JSON.stringify(await one())}`);
let good = /Pet|Stroke/.test(label);
const ff = film ? spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-crf', '21', '-pix_fmt', 'yuv420p', `${OUT}/pet-${group}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] }) : null;
for (let f = 0; f < 330; f++) {
  if (f === 25 || f === SECOND) await page.keyboard.press('KeyG');
  await debug(page, `(async () => { const c = __a.creatures()[__i]; const h = __a.state().player.pos; const m = { x: (c.x + h.x) / 2, z: (c.z + h.z) / 2 }; const a = globalThis.__side ??= Math.atan2(h.x - c.x, h.z - c.z) - 1.85; const r = ${2.5 * s}; const e = { x: m.x + Math.sin(a + ${f} * 0.002) * r, z: m.z + Math.cos(a + ${f} * 0.002) * r }; __a.camera({ x: e.x, y: Math.max(c.y + ${0.95 * s}, __a.terrain.heightAt(e.x, e.z) + 0.4), z: e.z }, { x: m.x, y: c.y + ${/horse/.test(group) ? 1.3 : 0.5 * s}, z: m.z }); await __a.step(2, ${film || [85, 100, SECOND + 60].includes(f) ? '{}' : '{ render: false }'}); })()`);
  if (f === 60) {
    const now = await one();
    console.log(`after G: ${now.state} ${now.clip}`);
    good &&= now.state === 'pet';
  }
  if (f === 85 || f === 100 || f === SECOND + 60) await page.screenshot({ path: `${OUT}/pet-${group}-${f}.jpg`, type: 'jpeg', quality: 90 });
  if (ff && !ff.stdin.write(await page.screenshot({ type: 'jpeg', quality: 92 }))) await once(ff.stdin, 'drain');
}
if (ff) {
  ff.stdin.end();
  await once(ff, 'close');
}
console.log(errors.length ? errors[0].slice(0, 300) : 'no console errors');
await closeBrowser(browser);
process.exit(good && !errors.length ? 0 : 1);
