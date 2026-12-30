/** Does one stand and walk safely along the kingdom's main way (#264)? SMOKE_URL= a running server. */
import { closeBrowser, debug, launchChromium, openGame, waitForPlaying } from './lib/harness';
import { onAxis, SQUARES, KINGDOM } from '../src/world/kingdom/plan';

const browser = await launchChromium(false);
let bad = 0;
try {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  await openGame(page, process.env.SMOKE_URL!, 'play=1&sandbox=1&seed=5&debug=1&mute=1&quality=low');
  await waitForPlaying(page, { timeout: 90_000 });
  const at = (): Promise<{ x: number; y: number; z: number }> => debug(page, '(() => { const q = __a.state().player.pos; return { x: q.x, y: q.y, z: q.z }; })()');
  const spots: Array<[string, number, number]> = [['bridge', -580, 560], ['gate', -752, 560], ['hall', -815, 560], ['terrace', -880, 560], ...([950, 760, 660, 540, 432, 330, 270, 228, 200, 160, 120, 90, 50] as const).map((f): [string, number, number] => [`way ${f}`, ...onAxis(f, 2)])];
  // The academy and the stadium, by metres toward the castle and to the side of their middle.
  const near = (id: string, f: number, q: number): [number, number] => {
    const [cx, cz] = SQUARES.find((s) => s.id === id)!.at;
    const { x, z } = KINGDOM.capital;
    const long = Math.hypot(x - cx, z - cz);
    const [c, s] = [(x - cx) / long, (z - cz) / long];
    return [cx + c * f - s * q, cz + s * f + c * q];
  };
  const low: Array<[string, number, number]> = [['school gate', ...near('school', 36, 0)], ['park', ...near('school', 12, 12)], ['Oath Wall', ...near('school', -30, 0)], ['arcade', ...near('school', -20, 42)], ['training hall', ...near('school', -36, 77)], ['drill ground', ...near('school', 10, 80)], ['library', ...near('school', -8, -70)], ['stadium field', ...near('lists', 8, 0)], ['stadium gate', ...near('lists', 0, 53)], ['stadium rows', ...near('lists', -30, 6)]];
  const inside = new Set(low.map(([name]) => name));
  if (process.env.ONLY === 'new') spots.length = 0;
  spots.push(...low);
  for (const [name, x, z] of spots) {
    await debug(page, `__a.teleport(${x}, ${z}, ${name === 'way 432' ? 18 : inside.has(name) ? 19.5 + (name === 'stadium rows' ? 4 : 0) : 70})`);
    await page.waitForTimeout(300);
    const a = await at();
    await page.waitForTimeout(1200);
    const b = await at();
    const ok = Math.abs(a.y - b.y) < 1.5 && Math.hypot(x - b.x, z - b.z) < 3;
    if (!ok) bad++;
    console.log(`${ok ? '✓' : '✗'} ${name}: y ${a.y?.toFixed(1)} → ${b.y?.toFixed(1)}, ground ${(await debug<number>(page, `__a.terrain.heightAt(${b.x}, ${b.z})`)).toFixed(1)}, now at ${b.x.toFixed(0)}, ${b.z.toFixed(0)} (put at ${x.toFixed(0)}, ${z.toFixed(0)})`);
  }
} finally {
  await closeBrowser(browser);
}
process.exit(bad ? 1 : 0);
