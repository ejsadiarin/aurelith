/**
 * What each pass of a frame costs the graphics card (#238), by timer queries: `npx tsx scripts/gpu-passes.ts`.
 * GPU_URL: a running preview; GPU_AT='name:x,z;…'; GPU_W, GPU_H (2560 × 1440); GPU_SET: settings, 'graphics.shadows=off;…'.
 * GPU_SPLIT=1 splits a pass by program too (three's own materials are named by their first `// name:` or key words).
 * A pass is what is drawn between two changes of the render target; it is named by the last program drawn in it.
 */
import { closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

const preview = process.env.GPU_URL ? null : await startPreview(4344);
const browser = await launchChromium(false);
const page = await browser.newPage({ viewport: { width: Number(process.env.GPU_W ?? 2560), height: Number(process.env.GPU_H ?? 1440) } });
const WATCH = `(() => {
  const gl = document.getElementById('game-canvas').getContext('webgl2');
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  if (!ext) return false;
  const names = new WeakMap(); let program = null, open = null, on = false, frame = []; const done = [];
  const nameOf = (p) => { if (!p) return ''; let n = names.get(p); if (n === undefined) { n = 'program'; for (const s of gl.getAttachedShaders(p) ?? []) { const src = gl.getShaderSource(s) ?? ''; const m = /#define SHADER_NAME (.+)/.exec(src); if (m) n = m[1]; else n = n === 'program' ? '' : n; for (const k of ['vGrass','vPetal','vCross','vTuft','vGroom','vShell','vSplat','uFacet','vRest','uLand','uGrassData','uCloud','uToon','uSea','uSwash']) if (src.includes(k) && !n.includes(k)) n += ' ' + k; } names.set(p, n); } return n; };
  const shut = () => { if (!open) return; gl.endQuery(ext.TIME_ELAPSED_EXT); frame.push(open); open = null; };
  const bind = gl.bindFramebuffer.bind(gl), use = gl.useProgram.bind(gl), port = gl.viewport.bind(gl); let size = '';
  gl.useProgram = (p) => { if (on && SPLIT && p !== program) shut(); program = p; use(p); };
  gl.viewport = (x, y, w, h) => { size = w + 'x' + h; port(x, y, w, h); };
  gl.bindFramebuffer = (t, f) => { if (on && t !== gl.READ_FRAMEBUFFER) shut(); bind(t, f); };
  for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) { const own = gl[k].bind(gl); gl[k] = (...a) => { if (on) { if (!open) { open = { q: gl.createQuery(), draws: 0 }; gl.beginQuery(ext.TIME_ELAPSED_EXT, open.q); } open.draws++; open.name = nameOf(program); open.size = size; } own(...a); }; }
  window.__gpu = { start() { on = true; const f = () => { shut(); if (frame.length) done.push(frame); frame = []; if (on) requestAnimationFrame(f); }; requestAnimationFrame(f); }, stop() { on = false; shut(); },
    read() { const out = []; for (const f of done) { const row = []; for (const o of f) { if (!gl.getQueryParameter(o.q, gl.QUERY_RESULT_AVAILABLE)) { row.length = 0; break; } row.push([o.name, o.size, o.draws, gl.getQueryParameter(o.q, gl.QUERY_RESULT) / 1e6]); } if (row.length) out.push(row); } done.length = 0; return out; } };
  return true;
})()`;
try {
  await openGame(page, process.env.GPU_URL ?? preview!.url, 'play=1&seed=5&debug=1&mute=1&quality=high');
  await waitForPlaying(page, { timeout: 120_000 });
  await debug(page, "(() => { __a.settings.set('graphics.adaptive', false); __a.settings.set('graphics.timeOfDay', 'day'); })()");
  for (const pair of (process.env.GPU_SET ?? '').split(';').filter(Boolean)) {
    const [path, v] = pair.split('=');
    await debug(page, `__a.settings.set('${path}', ${/^(true|false|[\d.]+)$/.test(v) ? v : `'${v}'`})`);
  }
  if (!(await page.evaluate(WATCH.replace('SPLIT', process.env.GPU_SPLIT ? 'true' : 'false')))) throw new Error('no timer queries in this browser');
  for (const place of (process.env.GPU_AT ?? 'town:-17,430;fields:30,90;whisper:-760,90').split(';')) {
    const [name, at] = place.split(':');
    await debug(page, `__a.teleport(${at})`);
    for (const part of (process.env.GPU_HIDE ?? '').split(',').filter(Boolean)) await debug(page, `__a.hide('${part}', true)`);
    await page.waitForTimeout(3000);
    await page.evaluate('__gpu.start()');
    await page.waitForTimeout(1500);
    await page.evaluate('__gpu.stop()');
    await page.waitForTimeout(400);
    const frames = (await page.evaluate('__gpu.read()')) as Array<Array<[string, string, number, number]>>;
    const sum = new Map<string, { ms: number; draws: number; n: number }>();
    for (const f of frames) for (const [n, size, draws, ms] of f) {
      const key = `${n} ${size}`;
      const s = sum.get(key) ?? { ms: 0, draws: 0, n: 0 };
      sum.set(key, { ms: s.ms + ms, draws: s.draws + draws, n: s.n + 1 });
    }
    const total = frames.reduce((a, f) => a + f.reduce((b, r) => b + r[3], 0), 0) / frames.length;
    console.log(`\n${name}: ${total.toFixed(2)} ms on the card (${frames.length} frames)`);
    for (const [key, s] of [...sum].sort((a, b) => b[1].ms - a[1].ms)) if (s.ms / frames.length > 0.12) console.log(`  ${(s.ms / frames.length).toFixed(2).padStart(6)} ms  ${key}  ×${(s.n / frames.length).toFixed(0)} passes, ${(s.draws / frames.length).toFixed(0)} draws`);
  }
} finally {
  await closeBrowser(browser);
  await preview?.stop();
}
process.exit(0);
