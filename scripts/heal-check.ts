/**
 * The healing world (docs/WORLD_ART.md), production preview, GPU, sandbox:
 *  - Hollow Purple and a charged Starfall open the ground for the eye only: no terrain edit, heights as before, closed after 6 s
 *  - a Starfall on a cottage leaves it standing; a barrel breaks and is back after 90 s
 *  - a tree falls to a Cleave and grows back; not while the hero stands on its spot
 *  - rock stands, and the save has nothing to remember
 *
 *   npm run heal:check     # previews dist/ (run `npm run build` first)
 */
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

let failed = false;
const check = (good: boolean, message: string): void => {
  if (!good) failed = true;
  console.log(`${good ? 'ok  ' : 'FAIL'} ${message}`);
};

async function main(): Promise<void> {
  const preview = process.env.SMOKE_URL ? null : await startPreview(Number(process.env.HEAL_PORT ?? 4196));
  const url = process.env.SMOKE_URL ?? preview!.url;
  const browser = await launchChromium(false);
  try {
    const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
    const errors = captureErrors(page);
    await openGame(page, url, 'play=1&sandbox=1&seed=5&debug=1&mute=1');
    await waitForPlaying(page, { timeout: 60_000 });
    const run = <T>(js: string): Promise<T> => debug<T>(page, js);
    const wait = async (seconds: number): Promise<void> => {
      for (let left = Math.round(seconds * 60); left > 0; left -= 600) await run(`__a.step(${Math.min(600, left)}, { render: false })`);
    };
    const go = async (x: number, z: number): Promise<void> => {
      await run(`__a.teleport(${x}, ${z})`);
      await wait(0.3);
    };
    await run('__a.pause()');

    // The ground.
    await go(0, 14);
    const row = '[4, 7, 10, 13].map((d) => __a.terrain.heightAt(0, 14 - d))';
    const before = await run<number[]>(row);
    await run(`__a.cast('purple', { target: { x: 0, z: 0 } })`);
    let deepest = 0;
    for (let k = 0; k < 20; k++) {
      await wait(0.15);
      deepest = Math.max(deepest, ...(await run<number[]>('[4, 7, 10, 13].map((d) => __a.scar(0, 14 - d))')));
    }
    const after = await run<number[]>(row);
    check(deepest > 0.3 && deepest < 1, `Hollow Purple opens a trench for the eye (${deepest.toFixed(2)} m)`);
    check(before.every((h, i) => Math.abs(h - after[i]) < 1e-6), 'the ground characters walk on never moved');
    await wait(7);
    check((await run<number[]>('[4, 7, 10, 13].map((d) => __a.scar(0, 14 - d))')).every((d) => d === 0), 'the trench has closed');
    check((await run<unknown[]>('__a.terrain.edits()')).length === 0, 'no terrain edit is kept');

    // The village.
    interface Prop { name: string; kind: string; x: number; z: number; alive: boolean }
    const props = await run<Prop[]>('__a.village.props()');
    const alive = async (p: Prop): Promise<boolean> => (await run<Prop[]>('__a.village.props()')).some((q) => q.kind === p.kind && Math.hypot(q.x - p.x, q.z - p.z) < 0.1 && q.alive);
    const house = props.find((p) => p.kind === 'cottage')!;
    const barrel = props.find((p) => p.kind === 'barrel')!;
    await go(house.x + 9, house.z + 9);
    for (let i = 0; i < 2; i++) {
      await run(`__a.cast('starfall', { target: { x: ${house.x}, z: ${house.z} }, charge: 1 })`);
      await wait(3);
    }
    check(await alive(house), 'a cottage stands after two charged Starfalls');
    await go(barrel.x + 7, barrel.z + 5);
    await run(`__a.damageWorld('crater', { x: ${barrel.x}, z: ${barrel.z}, radius: 2 })`);
    await wait(0.5);
    check(!(await alive(barrel)), 'a barrel breaks');

    // A tree.
    interface Tree { id: number; kind: string; x: number; z: number; standing: boolean }
    const near = (x: number, z: number, r: number): Promise<Tree[]> => run(`__a.scatter.near(${x}, ${z}, ${r})`);
    await go(-150, 58);
    const tree = (await near(-150, 58, 26)).filter((t) => t.kind === 'tree').sort((a, b) => Math.hypot(a.x + 150, a.z - 58) - Math.hypot(b.x + 150, b.z - 58))[0];
    const standing = async (): Promise<boolean> => (await near(tree.x, tree.z, 0.5)).some((t) => t.id === tree.id && t.standing);
    await run(`__a.slices.cut([{ x: ${tree.x - 3}, z: ${tree.z} }, { x: ${tree.x + 3}, z: ${tree.z} }])`);
    await wait(1.5);
    check(!(await standing()), 'a tree falls to a cut');
    await go(tree.x + 0.6, tree.z + 0.6);
    await wait(92);
    check(!(await standing()), 'it does not grow back under the hero');
    await go(tree.x + 12, tree.z + 12);
    await wait(9);
    check(await standing(), 'it grows back once the hero has gone');
    check(await alive(barrel), 'the barrel is back too');
    check((await run<{ pieces: number }>('__a.slices.stats()')).pieces === 0, 'the rubble is gone');

    check((await run<unknown[]>('__a.voxels.ops()')).length === 0, 'rock stands');
    check(errors.length === 0, `no console errors${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);
  } finally {
    await closeBrowser(browser);
    await preview?.stop();
  }
  if (failed) process.exitCode = 1;
}

void main();
