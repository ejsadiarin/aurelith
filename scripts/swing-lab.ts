/**
 * Swing sheets (#89): every basic attack of a weapon frame by frame, pressed at its own rhythm,
 * from the side and from the front quarter, on the GPU.
 *
 *   npm run swing:lab -- katana,spear [--query rig=classic] [--every 2] [--cam side|front|both|left|back|top|close|wide] [--tag x] [--swings 4] [--real] [--run]
 *   npm run swing:lab -- katana --actions flashcut,petal   # skills posed in place instead of the basics (#83)
 *   npm run swing:lab -- longsword --measure   # hips, chest, head and blade in numbers, no pictures (#99); --verbose: hips/chest/blade/head and both feet every frame
 *   SMOKE_URL=http://127.0.0.1:5173 …     # a running dev server or preview (else dist/ is served)
 *
 * Writes .shots/swings/<family><-tag>.jpg, one row of frames per swing and camera.
 */
import { mkdirSync } from 'node:fs';
import type { Page } from '@playwright/test';
import sharp from 'sharp';
import { Quaternion, Vector3 } from 'three';
import { ACTION_ANIMS, BASIC_ANIMS } from '../src/combat/abilityAnims';
import { actionLength } from '../src/combat/AnimEvents';
import { FAMILY, type WeaponFamily } from '../src/game/builds';
import type { MotionSample } from '../src/debug/MotionProbe';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

const argv = process.argv.slice(2);
const flag = (name: string, fallback: string): string => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : fallback;
};
const families = (argv[0] ?? 'katana').split(',') as WeaponFamily[];
const every = Number(flag('every', '2'));
const cams = flag('cam', 'both') === 'both' ? ['side', 'front'] : [flag('cam', 'both')];
const tag = flag('tag', '') && `-${flag('tag', '')}`;
const size = Number(flag('size', '260'));
/** Poses only: no target, no VFX in the way. */
const bare = !argv.includes('--real');
const measure = argv.includes('--measure');
const actions = flag('actions', '').split(',').filter(Boolean) as Array<keyof typeof ACTION_ANIMS>;
const OUT = '.shots/swings';
/** Eye and look-at offsets from the hero, who faces −z; the weapon hand is on +x. */
const CAMERA: Record<string, [number[], number[]]> = {
  side: [[2.35, 1.25, -0.5], [0, 0.95, -0.5]],
  front: [[1.0, 1.4, -2.2], [0, 0.95, -0.2]],
  back: [[0.9, 2.2, 3.8], [0, 1.0, -0.8]],
  top: [[0, 5.2, -0.6], [0, 0.9, -0.65]],
  left: [[-3, 1.35, -0.55], [0, 0.95, -0.55]],
  close: [[1.0, 1.35, -1.15], [0, 1.12, -0.25]],
  wide: [[5, 2, 0.5], [0, 1.05, -2]],
};

/** #99: how far, and in what order, the body turns through each swing, chained at the weapon's own rhythm. */
async function measureTurns(page: Page, family: WeaponFamily): Promise<void> {
  const set = BASIC_ANIMS[family];
  const step = Math.round(FAMILY[family].basicCooldown * 60);
  const samples = await debug<MotionSample[]>(page, `(async () => {
    __a.motion.clear(); __a.motion.sample();
    for (let s = 0; s < ${set.length}; s++) {
      __a.motion.perform('basic'); __a.motion.mark('swing');
      for (let f = 0; f < ${step}; f++) { await __a.step(1, { render: false }); __a.motion.sample(); }
    }
    for (let f = 0; f < 40; f++) { await __a.step(1, { render: false }); __a.motion.sample(); }
    return __a.motion.take();
  })()`);
  const deg = 180 / Math.PI;
  const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
  const still = new Quaternion().fromArray(samples[0].head).invert();
  const face = (s: MotionSample): number => {
    const v = new Vector3(0, 0, 1).applyQuaternion(new Quaternion().fromArray(s.head).multiply(still));
    return Math.atan2(v.x, v.z) * deg;
  };
  /** Where the point of the blade is round the body. */
  const blade = (s: MotionSample): number => wrap(Math.atan2(s.p[18] - s.root[0], s.p[20] - s.root[2]) - s.yaw) * deg;
  /** Toe-balls in hero space, left and right: cm to the left, cm ahead. */
  const feet = (s: MotionSample): string =>
    [12, 15]
      .map((k) => {
        const x = s.p[k] - s.root[0];
        const z = s.p[k + 2] - s.root[2];
        return `${((x * Math.cos(s.yaw) - z * Math.sin(s.yaw)) * 100).toFixed(0)},${((x * Math.sin(s.yaw) + z * Math.cos(s.yaw)) * 100).toFixed(0)}`;
      })
      .join(' ');
  for (let i = 0; i < set.length; i++) {
    const anim = set[i];
    const run = samples.slice(1 + i * step, 1 + (i + 1) * step);
    const at = Math.round(anim.windup * 60);
    // The cut: from the coil to the end of the follow-through.
    const cut = run.slice(Math.max(0, at - 7), at + 9);
    const span = (xs: number[]): number => Math.max(...xs) - Math.min(...xs);
    /** Frame (from the release) by which half of the turn is done. */
    const half = (pick: (s: MotionSample) => number): number => {
      const xs = cut.map(pick);
      const mid = (Math.max(...xs) + Math.min(...xs)) / 2;
      const up = xs[xs.length - 1] > mid;
      for (let f = xs.length - 1; f > 0; f--) if (xs[f - 1] > mid !== up) return +(f - 1 + (mid - xs[f - 1]) / (xs[f] - xs[f - 1]) + Math.max(0, at - 7) + 1 - at).toFixed(1);
      return NaN;
    };
    const hips = (s: MotionSample): number => s.turn[0] * deg;
    const chest = (s: MotionSample): number => s.turn[1] * deg;
    const drop = run.map((s) => s.p[1] - s.root[1]);
    const foot = (k: number): number => Math.max(...run.map((s) => Math.hypot(s.p[k] - run[0].p[k], s.p[k + 2] - run[0].p[k + 2])));
    console.log(
      `${anim.swing?.id ?? anim.clip}: hips ${span(cut.map(hips)).toFixed(0)}° chest ${span(cut.map(chest)).toFixed(0)}° · halfway at frame hips ${half(hips)} chest ${half(chest)} blade ${half(blade)} (0 = release)` +
        ` · head off by ≤ ${Math.max(...run.map((s) => Math.abs(face(s)))).toFixed(0)}° · hips rise and fall ${(span(drop) * 100).toFixed(0)} cm · feet travel ${(foot(12) * 100).toFixed(0)} / ${(foot(15) * 100).toFixed(0)} cm`,
    );
    if (argv.includes('--verbose')) console.log(run.map((s, f) => `${f + 1 - at}: ${hips(s).toFixed(0)}/${chest(s).toFixed(0)}/${blade(s).toFixed(0)}/${face(s).toFixed(0)} ${feet(s)}`).join('  '));
  }
}

mkdirSync(OUT, { recursive: true });
const preview = process.env.SMOKE_URL ? null : await startPreview(4411);
const browser = await launchChromium(false);
try {
  const page = await browser.newPage({ viewport: { width: 640, height: 640 } });
  const errors = captureErrors(page);
  await openGame(page, process.env.SMOKE_URL ?? preview!.url, `play=1&training=1&seed=7&debug=1&mute=1&class=warrior&${flag('query', '')}`);
  await waitForPlaying(page, { timeout: 120_000 });
  await debug(page, `(async () => {
    const game = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0];
    const film = Object.assign(document.createElement('canvas'), { width: ${size}, height: ${size} });
    const g = film.getContext('2d', { willReadFrequently: true });
    globalThis.__tile = async (cam, text) => {
      const p = __a.state().player.pos;
      __a.camera({ x: p.x + cam[0][0], y: p.y + cam[0][1], z: p.z + cam[0][2] }, { x: p.x + cam[1][0], y: p.y + cam[1][1], z: p.z + cam[1][2] });
      await __a.step(1);
      g.drawImage(game, 0, 0, ${size}, ${size});
      g.font = '600 13px sans-serif'; g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 3;
      g.strokeText(text, 5, 15); g.fillText(text, 5, 15);
      return film.toDataURL('image/jpeg', 0.9).slice(23);
    };
    for (const t of ['noCooldowns', 'infiniteFocus', 'godMode', 'freezeDummies']) __a.training.toggle(t, true);
    __a.training.panel(false); __a.settings.set('graphics.fpsCap', 0); __a.pause(); await __a.step(60);
  })()`);
  for (const family of families) {
    const melee = FAMILY[family].blade;
    const reach = Number(flag('distance', family === 'spear' ? '3.4' : melee ? '2.6' : '5'));
    await debug(page, `(async () => {
      __a.training.clear(); __a.teleport(0, 30); __a.arts.face(Math.PI);
      ${family === 'runehands' ? "__a.builds.unequip('weapon')" : `__a.builds.armoury('weapon:${family}')`};
      ${bare ? '' : `__a.training.spawn('sentinel', 0, 30 - ${reach});`}
      await __a.step(150, { render: false });
    })()`);
    if (argv.includes('--run')) {
      await page.keyboard.down('KeyW');
      await debug(page, '__a.step(50, { render: false }).then(() => 0)');
    }
    if (measure) {
      await measureTurns(page, family);
      if (argv.includes('--run')) await page.keyboard.up('KeyW');
      continue;
    }
    const swings = actions.length || Number(flag('swings', String(BASIC_ANIMS[family].length)));
    const frames = Math.round((FAMILY[family].basicCooldown * 60) / every);
    const rows: Buffer[][] = [];
    const camera = (cam: string): string => JSON.stringify(CAMERA[cam]);
    for (let s = 0; s < swings; s++) {
      const strips: Buffer[][] = cams.map(() => []);
      const action = actions[s];
      if (action) await debug(page, '__a.step(40, { render: false }).then(() => 0)');
      await debug(page, action ? `__a.motion.perform('${action}')` : bare ? "__a.motion.perform('basic')" : "__a.cast('bolt')");
      // The last one also shows how the hero settles.
      const n = action ? Math.round((actionLength(ACTION_ANIMS[action]) * 60) / every) : s === swings - 1 ? frames + Math.round(24 / every) : frames;
      for (let f = 0; f < n; f++) {
        // A drawn tile is a step of its own.
        if (every > cams.length) await debug(page, `__a.step(${every - cams.length}, { render: false }).then(() => 0)`);
        for (let c = 0; c < cams.length; c++) {
          const text = `${action ?? s + 1} · ${(((f + 1) * every) / 60).toFixed(2)}`;
          strips[c].push(Buffer.from(await debug<string>(page, `__tile(${camera(cams[c])}, '${text}')`), 'base64'));
        }
      }
      rows.push(...strips);
    }
    if (argv.includes('--run')) await page.keyboard.up('KeyW');
    const columns = Math.min(Number(flag('columns', '10')), Math.max(...rows.map((r) => r.length)));
    const tiles = rows.flatMap((row) => Array.from({ length: Math.ceil(row.length / columns) }, (_, i) => row.slice(i * columns, (i + 1) * columns)));
    const file = `${OUT}/${family}${tag}.jpg`;
    await sharp({ create: { width: columns * size, height: tiles.length * size, channels: 3, background: '#17302f' } })
      .composite(tiles.flatMap((row, y) => row.map((input, x) => ({ input, left: x * size, top: y * size }))))
      .jpeg({ quality: 84 })
      .toFile(file);
    console.log(file);
  }
  const extra = flag('eval', '');
  if (extra) console.log(JSON.stringify(await debug(page, extra)));
  if (errors.length) console.log(`console errors: ${errors.slice(0, 4).join(' | ').slice(0, 900)}`);
} finally {
  await closeBrowser(browser);
  await preview?.stop();
}
process.exit(0);
