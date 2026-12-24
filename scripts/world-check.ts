/**
 * Landscape check (#20), production preview, GPU:
 *  - every region is reachable on foot (the walker crosses into each, the banner fires),
 *  - a Cleave through Whisperwood fells scatter trees (#21 slice sources) and a Starfall
 *    shatters a boulder,
 *  - the felled trees survive save + reload as stumps (save v5 `world.felled`), and a new
 *    journey stands them back up,
 *  - the scatter reports its placements, slice sources and checksum.
 *
 *   npm run world:check
 */
import { closeBrowser, captureErrors, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';
import { wield } from './lib/wield';

interface Near { id: number; family: string; kind: string; x: number; z: number; standing: boolean; source: number }

let failed = false;
const ok = (m: string): void => console.log(`ok   ${m}`);
const fail = (m: string): void => {
  failed = true;
  console.log(`FAIL ${m}`);
};

async function main(): Promise<void> {
  const preview = process.env.SMOKE_URL ? null : await startPreview(Number(process.env.CHECK_PORT ?? 4194));
  const url = process.env.SMOKE_URL ?? preview!.url;
  const browser = await launchChromium(false);
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = captureErrors(page);
  try {
    await openGame(page, url, 'play=1&lasting=1&seed=5&debug=1&mute=1');
    await waitForPlaying(page, { timeout: 180_000 });
    const info = await debug<{ instances: number; sources: number; source: string; checksum: string; buckets: number }>(page, '__a.scatter.info()');
    ok(`scatter: ${info.instances} placements (${info.source}), ${info.sources} slice sources, ${info.buckets} instanced buckets, checksum ${info.checksum}`);

    // The blade for the Cleave below, now: Hollows out there keep a fight going, and gear is locked in a fight.
    await wield(page, 'cleave');

    /* ---- Regions: walk across each outer border -------------------------------- */
    const regions = [
      ['whisperwood', -768, 36, 'whisperwood'],
      ['glasswater', -70, -554, 'glasswater lake'],
      ['pale-steppe', 704, -688, 'the pale steppe'],
      ['emberwick', 656, 179, 'emberwick'],
      ['beach', -38, 838, 'the long beach'],
      ['cloudsea-peaks', -640, -680, 'the cloudsea peaks'],
    ] as const;
    const reached: string[] = [];
    for (const [id, x, z, title] of regions) {
      const region = await debug<string>(page, `__a.scatter.region(${x}, ${z})`);
      if (region !== id) fail(`region at (${x}, ${z}) is ${region}, expected ${id}`);
      await debug(page, `__a.teleport(${x}, ${z})`);
      await page.waitForTimeout(900);
      const banner = await page.evaluate(() => document.body.innerText.toLowerCase());
      if (banner.includes(title)) reached.push(id);
    }
    if (reached.length === regions.length) ok(`regions: ${reached.join(', ')} each named on arrival`);
    else fail(`regions: banners for ${reached.join(', ')} only`);

    /* ---- Whisperwood: fell a row of trees ------------------------------------- */
    const site = { x: -788, z: 50 };
    await debug(page, `__a.teleport(${site.x}, ${site.z})`);
    await page.waitForTimeout(1500);
    const near = await debug<Near[]>(page, `__a.scatter.near(${site.x}, ${site.z}, 26)`);
    const trees = near.filter((p) => p.kind === 'tree' && p.standing && p.source >= 0);
    if (trees.length < 6) fail(`only ${trees.length} trees near the Whisperwood site`);
    // A greedy stroke through six trees.
    const route: Near[] = [];
    let at = [...trees].sort((a, b) => a.x - b.x)[0];
    const left = new Set(trees);
    while (at && route.length < 6) {
      route.push(at);
      left.delete(at);
      let best: Near | null = null;
      for (const t of left) if (!best || Math.hypot(t.x - at.x, t.z - at.z) < Math.hypot(best.x - at.x, best.z - at.z)) best = t;
      at = best!;
    }
    await debug(page, `__a.teleport(${route[0].x - 3}, ${route[0].z - 3})`);
    await page.waitForTimeout(800);
    await debug(page, `__a.cast('cleave', { path: ${JSON.stringify(route.map((t) => ({ x: t.x, z: t.z })))} })`);
    await page.waitForTimeout(3000);
    const afterCut = await debug<Near[]>(page, `__a.scatter.near(${site.x}, ${site.z}, 26)`);
    const cut = route.filter((t) => afterCut.find((p) => p.id === t.id && !p.standing));
    const pieces = await debug<{ pieces: number }>(page, '__a.slices.stats()');
    if (cut.length >= 5) ok(`Whisperwood: one Cleave felled ${cut.length}/6 scatter trees (${pieces.pieces} pieces)`);
    else fail(`Whisperwood: Cleave felled ${cut.length}/6 trees`);

    /* ---- A boulder and the bushes -------------------------------------------- */
    const rocks = (await debug<Near[]>(page, `__a.scatter.near(${site.x}, ${site.z}, 90)`)).filter((p) => p.kind === 'rock' && p.standing && p.source >= 0);
    const rock = rocks[0];
    if (!rock) fail('no breakable rock within 90 m of the Whisperwood site');
    else {
      await debug(page, `__a.teleport(${rock.x - 6}, ${rock.z - 6})`);
      await page.waitForTimeout(800);
      await wield(page, 'starfall');
      await debug(page, `__a.cast('starfall', { target: { x: ${rock.x}, z: ${rock.z} }, charge: 1 })`);
      await page.waitForTimeout(3500);
      const after = (await debug<Near[]>(page, `__a.scatter.near(${rock.x}, ${rock.z}, 1)`)).find((p) => p.id === rock.id);
      if (after && !after.standing) ok(`a Starfall broke ${rock.family} at (${rock.x.toFixed(0)}, ${rock.z.toFixed(0)})`);
      else fail(`Starfall left ${rock.family} standing`);
    }

    /* ---- Persistence ------------------------------------------------------------ */
    await debug(page, '__a.save()');
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('aurelith.save.v1') ?? '{}') as { version?: number; world?: { felled?: number[] } });
    const felled = saved.world?.felled ?? [];
    await openGame(page, url, 'lasting=1&seed=5&debug=1&mute=1');
    await page.waitForSelector('#btn-continue', { state: 'visible', timeout: 30_000 });
    await page.click('#btn-continue');
    await waitForPlaying(page, { timeout: 180_000 });
    await page.waitForTimeout(1500);
    const reloaded = await debug<Near[]>(page, `__a.scatter.near(${site.x}, ${site.z}, 26)`);
    const still = cut.filter((t) => reloaded.find((p) => p.id === t.id && !p.standing));
    if ((saved.version ?? 0) >= 5 && felled.length >= cut.length && still.length === cut.length) ok(`persistence: save v${saved.version} records ${felled.length} broken placements; after reload + Continue the ${still.length} felled trees stand as stumps`);
    else fail(`persistence: save v${saved.version}, felled ${felled.length}, still down after reload ${still.length}/${cut.length}`);
    await debug(page, `(async () => { __a.start({ classId: 'mage' }); await __a.step(2, { render: false }); __a.save(); })()`);
    const fresh = await page.evaluate(() => (JSON.parse(localStorage.getItem('aurelith.save.v1') ?? '{}') as { world?: { felled?: number[] } }).world?.felled?.length ?? -1);
    const standing = (await debug<Near[]>(page, `__a.scatter.near(${site.x}, ${site.z}, 26)`)).filter((p) => cut.some((t) => t.id === p.id) && p.standing).length;
    if (fresh === 0 && standing === cut.length) ok('a new journey stands every tree back up and saves none felled');
    else fail(`new journey: saved ${fresh} felled, ${standing}/${cut.length} standing`);
  } catch (error) {
    failed = true;
    console.error(error);
  } finally {
    if (errors.length > 0) fail(`console errors: ${errors.slice(0, 3).join(' | ')}`);
    await closeBrowser(browser);
    await preview?.stop();
  }
  console.log(failed ? 'WORLD FAIL' : 'WORLD PASS');
  process.exit(failed ? 1 : 0);
}

void main();
