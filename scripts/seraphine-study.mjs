import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
// With Vite running: node scripts/seraphine-study.mjs [orbit|baseline|breath]
// Each process captures one take in a fresh browser. No changes to game assets.
const mode = process.argv[2] ?? 'orbit';
if (!['orbit', 'baseline', 'breath'].includes(mode)) throw new Error('Expected orbit, baseline or breath');
const orbit = mode === 'orbit';
const hero = process.argv[3] ?? 'seraphine';
if (!['seraphine', 'elian'].includes(hero) || (!orbit && hero !== 'seraphine')) {
  throw new Error('Orbit supports seraphine and elian. Idle studies require seraphine.');
}
const query = new URLSearchParams({ hero, class: 'mage', bg: '#233e49' });
if (process.env.VRM) {
  if (!orbit || !/^\/(?!\/).+\.vrm$/i.test(process.env.VRM)) throw new Error('Use a local /path/model.vrm in orbit mode');
  query.set('vrm', process.env.VRM);
}
const out = '.shots/' + (process.env.VRM ? 'custom' : hero) + '/' + mode;
const frames = orbit ? 120 : 60;
const fps = orbit ? 20 : 15;
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN,
  args: ['--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage({ viewport: orbit ? { width: 512, height: 688 } : { width: 360, height: 448 } });
  page.on('pageerror', console.error);
  // Optional software-renderer shortcut, scoped to this browser. The camera
  // already redraws immediately after step(), so omit the redundant render.
  if (process.env.DRAFT)
    await page.route('**/heroLab.ts', async (route) => {
      const response = await route.fetch();
      const body = (await response.text())
        .replace('set(2048, 2048)', 'set(768, 768)')
        .replace(/(function step\(seconds\)[\s\S]*?)renderer.render\(scene, camera\);/, '$1');
      await route.fulfill({ response, body });
    });
  // Preview the proposed rig change in the Vite response only. Keep both
  // takes on the same hero, clip, time step, camera and lighting.
  if (mode === 'breath') {
    // The VRM retargeter bakes all keys before the first frame. Set period
    // there so interpolation, clip sampling and playback share one clock.
    await page.route('**/retarget.ts', async (route) => {
      const response = await route.fetch();
      const body = (await response.text()).replace('sampler.bind(clip);', `
        if (clipName === 'Idle_Rest' || clipName === 'Idle_Loop') duration = 4;
        sampler.bind(clip);`);
      await route.fulfill({ response, body });
    });
    await page.route('**/manner.ts', async (route) => {
      const response = await route.fetch();
      const body = (await response.text()).replace(
        'const breath = wave(f.u);',
        `
      const idle = f.clip === 'Idle_Rest' || f.clip === 'Idle_Loop';
      const phase = f.u;
      const air = t => {
        const p = (t+1)%1;
        return p < .4 ? -Math.cos(Math.PI*p/.4) : Math.cos(Math.PI*(p-.4)/.6);
      };
      const breath = idle ? air(phase) : wave(phase);
      if (idle) {
      (globalThis.studyKeys ??= []).push([f.clip, f.time, breath]);
      f.turn("chest", "x", -.022 * breath);
      f.turn("neck", "x", .018 * air(phase-.025));
      f.turn("shoulder_l", "z", .009 * air(phase-.035));
      f.turn("shoulder_r", "z", -.009 * air(phase-.035));
      }
    `,
      );
      await route.fulfill({ response, body });
    });
  }
  await page.goto(
    (process.env.SMOKE_URL || 'http://127.0.0.1:5173') + '/hero-lab.html?' + query,
  );
  await page.waitForFunction(() => window.__lab?.ready, null, { timeout: 60000 });
  await page.evaluate(() => {
    __lab.turn(0);
    __lab.step(1.5);
  });
  for (let i = 0; i < frames; i++) {
    const jpeg = await page.evaluate(
      ({ i, orbit, frames, fps }) => {
        const a = orbit ? (Math.PI * 2 * i) / frames : 0.68;
        const r = orbit ? 4.48 : 1.57;
        __lab.step(1 / fps);
        __lab.camera(
          { x: r * Math.sin(a), y: orbit ? 1.14 : 1.46, z: r * Math.cos(a) },
          { x: 0, y: orbit ? 1.045 : 1.43, z: 0 },
          30,
        );
        return document.querySelector('canvas').toDataURL('image/jpeg', 0.96).split(',')[1];
      },
      { i, orbit, frames, fps },
    );
    if (i === 0 && mode === 'breath') {
      const valid = await page.evaluate(() => ['Idle_Loop', 'Idle_Rest'].every(name => {
        const keys = (globalThis.studyKeys ?? []).filter(([clip]) => clip === name);
        return [[0,-1], [1.6,1], [4,-1]].every(([t,y]) =>
          keys.some(([,time,value]) => Math.abs(time-t) < .025 && Math.abs(value-y) < .002));
      }));
      if (!valid) throw Error('Missing or mistimed breathing keys. Check Vite transforms.');
      console.log('Verified 4 s idle keys', await page.evaluate(() => __lab.stats().anim[0]));
    }
    writeFileSync(out + '/' + String(i).padStart(3, '0') + '.jpg', Buffer.from(jpeg, 'base64'));
  }
} finally {
  await browser.close();
}
execFileSync('ffmpeg', [
  '-y',
  '-loglevel',
  'error',
  '-framerate',
  String(fps),
  '-i',
  out + '/%03d.jpg',
  '-frames:v',
  String(frames),
  '-c:v',
  'libx264',
  '-pix_fmt',
  'yuv420p',
  '-crf',
  '16',
  '-movflags',
  '+faststart',
  out + '.mp4',
]);
