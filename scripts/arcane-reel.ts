/**
 * A captioned film of Zoltraak's kit with the HUD in the picture, on real keys and clicks (a preview that is up: SMOKE_URL):
 * npx tsx scripts/arcane-reel.ts [stacks,barrage,skyfall,combo,run | pull,send,away,recoil | ride,quake,steps,flash | dome,hallow,rain,stun] → .shots/showcase/arcane.mp4 (REEL_OUT: another name)
 */
import { KEY } from './lib/keys';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync } from 'node:fs';
import { closeBrowser, debug, launchChromium, openGame, waitForPlaying } from './lib/harness';

const only = (process.argv[2] ?? '').split(',').filter(Boolean);
const browser = await launchChromium();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const d = <T,>(js: string): Promise<T> => debug<T>(page, js);
mkdirSync('.shots/showcase', { recursive: true });
const film = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '23', '-preset', 'veryfast', '-movflags', '+faststart', `.shots/showcase/${process.env.REEL_OUT ?? 'arcane'}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] });

type Beat = [number, () => Promise<unknown>];
const press = (code: string) => (): Promise<unknown> => page.keyboard.press(code);
const down = (code: string) => (): Promise<unknown> => page.keyboard.down(code);
const up = (code: string) => (): Promise<unknown> => page.keyboard.up(code);
const point = async (x: number, z: number, y = 1.05): Promise<void> => {
  const p = await d<{ clientX: number; clientY: number }>(`__a.aim.project(${x}, ${y}, ${z})`);
  await page.mouse.move(p.clientX, p.clientY);
};
/** The cursor on the hanging Lodestone. */
const onStone = async (): Promise<void> => {
  const s = await d<{ x: number; y: number; z: number } | null>('__a.aim.stone()');
  if (s) await point(s.x, s.z, s.y);
};
const click = async (): Promise<void> => {
  await page.mouse.down();
  await d('__a.step(1, { render: false })');
  await page.mouse.up();
};
/** A skill's key, then its click where it should go. */
const art = (at: number, code: string, x: number, z: number, y?: number): Beat[] => [[at, press(code)], [at + 0.07, () => point(x, z, y)], [at + 0.14, click]];

/** Rune Mirror's key as the nearest blow is on its way. */
const mirrorWhenStruck = async (): Promise<void> => {
  for (let i = 0; i < 200; i++) {
    if (await d<boolean>("__a.state().enemies.some((e) => (__a.verbs.enemy(e.id)?.windup ?? 9) <= 0.2 && __a.verbs.enemy(e.id).windup > 0)")) break;
    await frameOut();
  }
  await page.keyboard.press(KEY.skill4);
};
/** A guard's key as the next blow of a Hollow is about to land: a swing, an archer's bolt, an Ashwing's dive. */
const WINDUP: Record<string, number> = { husk: 0.55, vanguard: 0.95, golem: 0.85 };
interface Seen { kind: string; phase: string; phaseTime: number; x: number; z: number; elite: boolean }
const meet = (code: string) => async (): Promise<void> => {
  let loosed = -1;
  for (let i = 0; i < 260; i++) {
    const [list, me, arrows] = await d<[Seen[], { x: number; z: number }, number]>('[__a.hollow.list().filter((e) => !e.dying), __a.state().player.pos, __a.hollow.fx().arrows]');
    loosed = arrows > 0 ? loosed + 1 : -1;
    const now = list.some((e) => {
      const far = Math.hypot(e.x - me.x, e.z - me.z);
      if (e.kind === 'archer') return loosed >= 0 && loosed / 30 > far / 26 - 0.12;
      if (e.kind === 'flyer') return e.phase === 'attack' && far < 3.4;
      const windup = WINDUP[e.elite ? 'vanguard' : e.kind];
      return windup !== undefined && e.phase === 'windup' && e.phaseTime > windup - 0.11;
    });
    if (now) break;
    await frameOut();
  }
  await page.keyboard.press(code);
};
const frameOut = async (): Promise<void> => {
  await d('__a.step(2)');
  const frame = await page.screenshot({ type: 'jpeg', quality: 88 });
  if (!film.stdin.write(frame)) await once(film.stdin, 'drain');
};

async function scene(id: string, caption: string, mobs: number[][], seconds: number, beats: Beat[], style = 'plain', kind = 'vanguard', side = 0): Promise<void> {
  if (only.length && !only.includes(id)) return;
  await d(`(async () => { __a.training.playstyle('${style.replace('-foes', '')}'); __a.training.reset(); __a.training.clear(); __a.hollow.list().forEach((e) => __a.hollow.hit(e.id, 1e9)); __a.teleport(0, 24); ${side ? `__a.camera({ x: ${side}, y: 1.4 + ${side} * 0.16, z: 24 - ${side} * 0.32 }, { x: 0, y: 1.15, z: 24 - ${side} * 0.32 })` : '__a.clearCamera()'}; ${JSON.stringify(style !== 'plain' ? [] : mobs)}.forEach(([x, z]) => __a.training.spawn('${kind === 'striker' ? kind : 'sentinel'}', x, z)); __a.arts.face(Math.PI); await __a.step(700, { render: false }); ${style !== 'plain' ? `${JSON.stringify(mobs)}.forEach(([x, z]) => __a.spawnEnemy('${kind}', x, z)); await __a.step(20, { render: false });` : ''} document.getElementById('reel-caption').textContent = ${JSON.stringify(caption)}; await __a.step(2); })()`);
  const left = [...beats].sort((a, b) => a[0] - b[0]);
  for (let f = 0; f < seconds * 30; f++) {
    while (left.length && left[0][0] <= f / 30) await left.shift()![1]();
    await frameOut();
  }
}

await openGame(page, process.env.SMOKE_URL ?? 'http://127.0.0.1:4171', 'play=1&training=1&seed=17&debug=1&mute=1&hero=seraphine');
await waitForPlaying(page);
await page.addStyleTag({ content: `[style*="z-index: 9999"] { opacity: 0 !important } #tutorial, .tutorial, .zone-title, .region-banner, #banner, #toasts, .toasts, .toast, #toast-stack, .loot-compare, .loot-card, .hint, .perf-hud, #aurelith-perf { display: none !important }
#reel-caption { position: fixed; left: 50%; top: 18px; transform: translateX(-50%); z-index: 100000; padding: 7px 16px; background: rgba(12, 13, 15, .78); color: #fff; font: 600 19px system-ui; border-radius: 6px }` });
await d(`(() => { const c = document.createElement('div'); c.id = 'reel-caption'; document.body.append(c); __a.training.panel(false); __a.pause(); __a.settings.set('controls.castMode', 'click'); __a.training.playstyle('plain'); __a.training.toggle('noCooldowns', false); __a.training.toggle('infiniteFocus', true); __a.training.toggle('godMode', true); })()`);

await scene('stacks', 'Zoltraak: five stacks, each comes back by itself', [[0, 13]], 9, [0.3, 0.8, 1.3, 1.8, 2.3].flatMap((t) => art(t, 'KeyQ', 0, 13, 2.2)));
await scene('barrage', 'Barrage: three stacks, the beams one after another', [[1.7, 15.5], [-1.7, 14.5], [3, 12], [-3, 12]], 5.6, [0.3, 1.8, 3.3].flatMap((t) => art(t, 'KeyE', 0, 11)));
await scene('skyfall', 'Skyfall: three stacks', [[-2, 13], [2, 12]], 3.6, [...art(0.3, 'KeyR', -2, 13), ...art(0.9, 'KeyR', 2, 12), ...art(1.5, 'KeyR', 0, 12.5)]);
await scene('combo', 'The combination: write five runes, then Convergence (F)', [[0, 14], [2.6, 13]], 6.2, [...art(0.3, 'KeyR', 1, 13.6), ...[1.3, 1.8, 2.3].flatMap((t) => art(t, 'KeyQ', 0, 14, 2.2)), ...art(3.1, KEY.skill7, 1, 13.6)]);
await scene('run', 'WASD runs. The ring shows how far a skill reaches', [[4, 6]], 4.6, [[0.2, down('KeyD')], [1.2, up('KeyD')], [1.2, down('KeyW')], [1.8, press('KeyE')], [2, () => page.mouse.move(700, 300)], [3, up('KeyW')], [3, down('KeyA')], [4.4, up('KeyA')]]);
const crowd = [[4, 15], [-4.4, 14], [1, 10.5], [-2, 11]];
const heap: Beat[] = art(0.3, 'KeyQ', 0, 14);
await scene('pull', 'Lodestone (Q): it slows them, then draws them in', crowd, 4.8, heap, 'infinite');
await scene('send', 'Q again: it goes off towards the cursor, with them', crowd, 5, [...heap, [2, () => point(9, 13)], [2.6, press('KeyQ')]], 'infinite');
await scene('away', 'Elsewhere (R) on the ball, then Q: set down anywhere', [...crowd, [7, 11], [8, 14]], 6.6, [...heap, [1.6, press('KeyR')], [1.8, onStone], [2.1, click], ...art(3.1, 'KeyQ', 5, 13), ...art(4.4, 'KeyE', 5, 13)], 'infinite');
await scene('recoil', 'Recoil (E): farther and wider', [[0, 10], [7, 15], [-7, 15], [3, 9], [-3, 9]], 2.8, art(0.3, 'KeyE', 0, 14), 'infinite');
await scene('ride', 'Sunrend (1), then Gale Draw (R): the wind takes the fire along', [[-2, 13], [2, 12], [0, 8], [1.5, 3]], 5.4, [...art(0.3, KEY.skill4, 0, 12), ...art(2.2, 'KeyR', 0, 8)], 'wind-ember');
await scene('quake', 'Cinderquake (2): a far smaller crater', [[-3, 21], [3, 22]], 3.4, [[0.3, press(KEY.skill5)]], 'wind-ember');
await scene('steps', 'Thunderstep (E): back after a hit, three in a row', [[0, 19], [1, 14], [0, 9], [3, 9]], 6.4, [...art(0.3, 'KeyE', 0, 17), ...art(2.1, 'KeyE', 0.6, 11), ...art(3.9, 'KeyE', 0, 6)], 'wind-ember');
await scene('flash', 'Flashcut (Q): one step, deeper', [[0, 19], [0.8, 15]], 2.6, art(0.3, 'KeyQ', 0, 13), 'wind-ember');
const run4: Beat[] = [[1.2, down('KeyD')], [2.2, up('KeyD')], [2.2, down('KeyW')], [3.4, up('KeyW')], [3.4, down('KeyA')], [4.6, up('KeyA')]];
await scene('dome', 'Cloister (3): all round you, wherever you go, in the air too', [[1, 19], [5, 16], [-3, 14]], 6.6, [[0.4, press(KEY.buff1)], ...run4, [4.8, press('Space')], [5.2, press('Space')]], 'plain-foes');
await scene('hallow', 'Hallowed Ground (1): the ring goes with you', [[1, 19], [5, 16], [-3, 14]], 5.6, [...art(0.3, KEY.skill4, 0, 21), ...run4], 'oath');
await scene('rain', 'Rainfall (Q), then Ice Spears (R): soaked at once', [[-2, 13], [1, 12], [3, 14]], 4.2, [...art(0.4, 'KeyQ', 0.6, 13), ...art(1.3, 'KeyR', 0.6, 13)], 'winter');
await scene('winter', 'Winter Court: Rainfall (Q), Frostbreak (E), and E again', [[-1.4, 14], [1, 12], [0.4, 17]], 6, [...art(0.4, 'KeyQ', 0, 14), ...art(2, 'KeyE', 0, 14), [3.6, press('KeyE')]], 'winter-foes');
await scene('stun', 'Rune Mirror (F): whoever strikes it is stunned', [[0, 21]], 4.5, [[0.2, mirrorWhenStruck]], 'plain', 'striker');
const meets = (caption: string, id: string, kind: string, mobs: number[][], code: string, side = 5, seconds = 4): Promise<void> => scene(id, caption, mobs, seconds, [[0.1, meet(code)]], 'oath-foes', kind, side);
await meets("Parry (F): a vanguard's blow", 'parry-blow', 'vanguard', [[0, 20]], KEY.skill7);
await meets("Parry (F): an archer's bolt", 'parry-bolt', 'archer', [[0, 15]], KEY.skill7, 9);
await meets("Parry (F): an Ashwing's dive", 'parry-dive', 'flyer', [[0, 17]], KEY.skill7, 8);
await meets("Oath's Answer (E): take the blow, give it back", 'oath-answer', 'golem', [[0, 20]], 'KeyE');
await meets('Tower Guard (F): met as it goes up, the blow costs nothing', 'tower-meets', 'vanguard', [[0, 20]], KEY.skill7);
film.stdin.end();
await once(film, 'close');
await closeBrowser(browser);
process.exit(0);
