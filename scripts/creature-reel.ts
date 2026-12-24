/** Animals on film (#140): npx tsx scripts/creature-reel.ts <group> … → .shots/showcase/creatures/<group>.mp4. SMOKE_URL: a preview that is up. */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync } from 'node:fs';
import { closeBrowser, debug, launchChromium, openGame, waitForPlaying } from './lib/harness';

const SIZE: Record<string, number> = { 'meadow-horses': 3.4, 'peak-eagles': 3.4, 'village-cats': 1.1, 'pier-gulls': 1.7, 'field-rabbits': 1.0, 'field-birds': 0.6, 'wood-does': 2.6, 'pond-drake': 1, 'lake-cranes': 2.6, 'village-hens': 0.95, 'village-crows': 1.1, 'steppe-wolves': 2.1, 'steppe-herd': 3, 'beach-crabs': 0.62, 'beach-turtles': 1.6, 'sky-whale': 24 };
/** What the camera follows without the hero. */
const ALONE = /eagles|whale|cranes|drake|crows|turtles/;
const OUT = '.shots/showcase/creatures';
mkdirSync(OUT, { recursive: true });
const browser = await launchChromium();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await openGame(page, process.env.SMOKE_URL!, 'play=1&sandbox=1&seed=5&debug=1&mute=1');
await waitForPlaying(page, { timeout: 120_000 });
await page.addStyleTag({ content: 'body * { visibility: hidden !important; } #game-root canvas { visibility: visible !important; }' });
await debug(page, "__a.settings.preset('high')");
for (const group of process.argv.slice(2)) {
  const s = SIZE[group] ?? 1.5;
  await debug(page, `(async () => { __a.pause(); const c = __a.creatures().find((q) => q.group === '${group}'); __a.teleport(c.x + ${s > 9 ? 90 : 22}, c.z + ${s > 9 ? 90 : 22}); await __a.step(90); const list = __a.creatures(); globalThis.__i = list.findIndex((q) => q.group === '${group}' && !/fly|home/.test(q.state)); if (__i < 0) __i = list.findIndex((q) => q.group === '${group}'); globalThis.__c = null; })()`);
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-crf', '22', '-pix_fmt', 'yuv420p', `${OUT}/${group}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] });
  for (let f = 0; f < 200; f++) {
    // After four seconds the hero comes running.
    const come = f >= 110 && !ALONE.test(group) ? `if (${f} === 110) { __a.teleport(c.x - 13, c.z - 6); __a.physics.walkTo(c.x, c.z); }` : '';
    await debug(page, `(async () => { const c = __a.creatures()[__i]; ${come} const k = globalThis.__c ??= { x: c.x, y: c.y, z: c.z }; k.x += (c.x - k.x) * 0.08; k.y += (c.y - k.y) * 0.08; k.z += (c.z - k.z) * 0.08; const a = 0.7 + ${f} * 0.0022; const e = { x: k.x + Math.sin(a) * ${2.1 * s}, z: k.z + Math.cos(a) * ${2.1 * s} }; __a.camera({ x: e.x, y: Math.max(k.y + ${0.75 * s}, __a.terrain.heightAt(e.x, e.z) + 0.35), z: e.z }, { x: k.x, y: k.y + ${0.32 * s}, z: k.z }); await __a.step(2); })()`);
    if (!ff.stdin.write(await page.screenshot({ type: 'jpeg', quality: 92 }))) await once(ff.stdin, 'drain');
  }
  ff.stdin.end();
  await once(ff, 'close');
  await debug(page, '(() => { __a.clearCamera(); __a.pause(false); })()');
  console.log(`${group} filmed`);
}
await closeBrowser(browser);
