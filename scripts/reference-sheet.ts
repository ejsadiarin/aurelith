/**
 * #239: the best reference and the game, the same scene, one above the other.
 *   npx tsx scripts/reference-sheet.ts            → .shots/reference/sheet.jpg and one picture per scene
 *   ONLY=hill,road  HOUR=day  Q=high  U=http://127.0.0.1:5191  OUT=dir  W=1600
 * The video is private (REF=path); without it only the game's half is taken.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { closeBrowser, debug, launchChromium, openGame, waitForPlaying } from './lib/harness';

interface Scene {
  name: string;
  /** Second of the video. */
  t: number;
  /** Where the hero stands, the way the camera looks (x, z), its tilt down (rad), distance, and how far it looks past the hero's side. */
  at: [number, number];
  look: [number, number];
  down: number;
  dist: number;
  side?: number;
  hour?: string;
  /** Height to be set down at (decks). */
  y?: number;
}

const SCENES: Scene[] = [
  { name: 'hill', t: 3, at: [-281, 617], look: [0.28, 1], down: 0.24, dist: 6 },
  { name: 'bay', t: 9, at: [-292, 640], look: [-0.25, 1], down: 0.2, dist: 5.4 },
  { name: 'coast', t: 12.5, at: [-300, 634], look: [-0.72, 0.8], down: 0.24, dist: 5.8 },
  { name: 'ruin', t: 21, at: [-425, 641], look: [-0.98, 0.12], down: 0.03, dist: 5 },
  { name: 'lavender', t: 33, at: [-318, 704], look: [-1, 0.1], down: 0.03, dist: 5 },
  { name: 'road', t: 45, at: [-400, 664], look: [-0.9, -0.3], down: 0.06, dist: 5 },
  { name: 'cross', t: 57, at: [-440, 622], look: [-0.45, -1], down: 0.12, dist: 7 },
  { name: 'approach', t: 76, at: [-520, 577], look: [-1, -0.1], down: 0.08, dist: 6.5 },
  { name: 'bridge', t: 79, at: [-572, 560], look: [-1, 0], down: 0.13, dist: 6.5, y: 7.3 },
  { name: 'bridge-near', t: 85, at: [-612, 561], look: [-1, -0.08], down: 0.1, dist: 6, y: 7.3 },
  { name: 'court', t: 90, at: [-668, 560], look: [-1, 0], down: 0.12, dist: 6.5 },
  { name: 'star', t: 104, at: [-742, 545], look: [1, -0.25], down: 0.3, dist: 8 },
];

const out = process.env.OUT ?? '.shots/reference';
const only = process.env.ONLY?.split(',');
const ref = process.env.REF ?? `${homedir()}/personal/aurelith-notes/references/stylized-realism-best-reference.mp4`;
const W = Number(process.env.W ?? 1600);
const H = Math.round((W * 9) / 16);

async function main(): Promise<void> {
  mkdirSync(out, { recursive: true });
  const scenes = SCENES.filter((s) => !only || only.includes(s.name));
  const browser = await launchChromium(false);
  const bad: string[] = [];
  try {
    const page = await browser.newPage({ viewport: { width: W, height: H } });
    page.on('pageerror', (e) => bad.push(e.message));
    page.on('console', (m) => m.type() === 'error' && !/403|Failed to load/.test(m.text()) && bad.push(m.text().slice(0, 900)));
    await openGame(page, process.env.U ?? 'http://127.0.0.1:5191', `play=1&seed=5&debug=1&mute=1&quality=${process.env.Q ?? 'high'}&hero=seraphine`);
    await waitForPlaying(page, { timeout: 120_000 });
    await debug(page, "__a.settings.set('graphics.adaptive', false)");
    await page.addStyleTag({ content: 'body *{visibility:hidden!important}#game-root canvas{visibility:visible!important}' });
    for (const s of scenes) {
      const l = Math.hypot(...s.look);
      const [dx, dz] = [s.look[0] / l, s.look[1] / l];
      await debug(page, `__a.settings.set('graphics.timeOfDay', '${s.hour ?? process.env.HOUR ?? 'day'}')`);
      await debug(page, '__a.pause(false)');
      await debug(page, `__a.teleport(${s.at[0]}, ${s.at[1]}${s.y ? `, ${s.y}` : ''})`);
      await page.waitForTimeout(s.y ? 1500 : 3500);
      // The deck's collider is made once somebody is near: then up onto it.
      if (process.env.RIDE) { await page.keyboard.press('KeyM'); await page.waitForTimeout(900); }
      if (s.y) {
        await debug(page, `__a.teleport(${s.at[0]}, ${s.at[1]}, ${s.y})`);
        await page.waitForTimeout(2000);
      }
      await debug(page, `(() => { const y = ${s.y ?? `__a.terrain.heightAt(${s.at[0]}, ${s.at[1]})`} + 1.5;
        const f = Math.cos(${s.down}) * ${s.dist}; __a.camera({ x: ${s.at[0]} - ${dx} * f, y: y + Math.sin(${s.down}) * ${s.dist}, z: ${s.at[1]} - ${dz} * f }, { x: ${s.at[0]}, y, z: ${s.at[1]} }); })()`);
      await page.waitForTimeout(900);
      await page.screenshot({ path: `${out}/${s.name}-game.jpg`, quality: 90, type: 'jpeg' });
    }
  } finally {
    await closeBrowser(browser);
  }
  const pairs: string[] = [];
  for (const s of scenes) {
    if (!existsSync(ref)) break;
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(s.t), '-i', ref, '-frames:v', '1', '-vf', `scale=${W}:${H}`, '-q:v', '2', `${out}/${s.name}-video.jpg`]);
    execFileSync('magick', ['montage', '-label', `video ${s.t} s`, `${out}/${s.name}-video.jpg`, '-label', 'game', `${out}/${s.name}-game.jpg`, '-tile', '1x2', '-geometry', '1200x675+4+4', '-pointsize', '22', `${out}/${s.name}.jpg`]);
    pairs.push(`${out}/${s.name}.jpg`);
  }
  if (pairs.length) execFileSync('magick', ['montage', ...pairs, '-tile', '4x', '-geometry', '900x+6+6', '-quality', '86', `${out}/sheet.jpg`]);
  console.log(`${scenes.length} scenes → ${out}`, bad.length ? bad.slice(0, 3) : 'no errors');
}

void main();
