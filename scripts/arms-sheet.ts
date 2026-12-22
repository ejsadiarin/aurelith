/**
 * Weapon sheets (#88), on a production preview and the GPU: all nine families
 * (bare hands = runehands) idle from the front and side, running and mid-attack,
 * on the anime and the classic rig → docs/shots/88/<rig>-{blades,others}.jpg.
 * `motion` adds sprint, jump, cast, flight and death → <rig>-motion-*.jpg.
 *
 *   npm run arms:sheet      (ARMS_RIG=vrm,classic, ARMS_ONLY=katana,spear, ARMS_MOTION=1, ARMS_PORT=4388, ARMS_OUT=dir)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import sharp from 'sharp';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

const OUT = process.env.ARMS_OUT ?? 'docs/shots/88';
const FAMILIES = ['katana', 'longsword', 'twinblades', 'greataxe', 'spear', 'staff', 'wand', 'runehands', 'bow'];
const ONLY = process.env.ARMS_ONLY?.split(',') ?? FAMILIES;
const RIGS = (process.env.ARMS_RIG ?? 'vrm,classic').split(',');
const MOTION = process.env.ARMS_MOTION === '1';
const W = 340;
const H = 400;

const step = (page: Page, n: number): Promise<unknown> => debug(page, `(async () => { await __a.step(${n}); })()`);

/** Camera on the hero: angle 0 looks at the face. */
async function shoot(page: Page, label: string, angle: number, distance = 2.5, eye = 1.55, look = 1.05): Promise<Buffer> {
  await debug(page, `(() => {
    const p = __a.state().player.pos;
    const a = ${Math.PI} + ${(angle * Math.PI) / 180};
    __a.camera({ x: p.x + Math.sin(a) * ${distance}, y: p.y + ${eye}, z: p.z + Math.cos(a) * ${distance} }, { x: p.x, y: p.y + ${look}, z: p.z });
  })()`);
  await step(page, 0);
  await debug(page, '__a.screenshotReady(1)');
  const tag = Buffer.from(`<svg width="${W}" height="22"><rect width="${W}" height="22" fill="#000b"/><text x="7" y="15" font-size="13" font-family="sans-serif" fill="#fff">${label}</text></svg>`);
  const full = await page.screenshot();
  return sharp(full).resize(W, H).composite([{ input: tag, left: 0, top: 0 }]).png().toBuffer();
}

async function grid(tiles: Buffer[], columns: number, file: string): Promise<void> {
  const rows = Math.ceil(tiles.length / columns);
  const image = await sharp({ create: { width: W * columns, height: H * rows, channels: 3, background: '#0c1a1b' } })
    .composite(tiles.map((input, i) => ({ input, left: (i % columns) * W, top: Math.floor(i / columns) * H })))
    .png()
    .toBuffer();
  let quality = 86;
  let out = await sharp(image).jpeg({ quality, mozjpeg: true }).toBuffer();
  while (out.length > 295_000 && quality > 40) out = await sharp(image).jpeg({ quality: (quality -= 5), mozjpeg: true }).toBuffer();
  // The bytes as sized above: re-encoding through sharp would grow them again.
  writeFileSync(file, out);
  console.log(`arms: ${file} (${(out.length / 1024).toFixed(0)} KB, q${quality})`);
}

/** Everyone at the same spot, settled, facing the camera side. */
async function settle(page: Page): Promise<void> {
  await debug(page, '(() => { __a.teleport(0, 30); __a.arts.face(Math.PI); })()');
  await step(page, 90);
}

async function wear(page: Page, family: string): Promise<void> {
  await debug(page, `(() => {
    __a.builds.unequip('offhand');
    ${family === 'runehands' ? "__a.builds.unequip('weapon')" : `__a.builds.armoury('weapon:${family}')`};
    ${family === 'longsword' ? "__a.builds.armoury('offhand:shield')" : ''};
  })()`);
  await settle(page);
}

async function poses(page: Page, family: string): Promise<Buffer[]> {
  await wear(page, family);
  const tiles = [await shoot(page, `${family} · idle`, 20), await shoot(page, `${family} · idle side`, -75)];
  await page.keyboard.down('KeyW');
  await step(page, 50);
  tiles.push(await shoot(page, `${family} · run`, -70, 2.9));
  await page.keyboard.up('KeyW');
  await settle(page);
  // A dummy in reach, or the basic attack has nothing to swing at.
  await debug(page, "__a.training.spawn('sentinel', 0, 27.9)");
  await step(page, 30);
  await debug(page, '__a.verbs.press()');
  await step(page, 2);
  await debug(page, '__a.verbs.release()');
  await step(page, 8);
  tiles.push(await shoot(page, `${family} · attack`, -55, 3));
  await step(page, 90);
  // The blows carve the arena: level it again for the next family.
  await debug(page, '(() => { __a.training.clear(); __a.training.reset(); })()');
  return tiles;
}

async function motion(page: Page, family: string): Promise<Buffer[]> {
  await wear(page, family);
  await page.keyboard.down('ShiftLeft');
  await page.keyboard.down('KeyW');
  await step(page, 70);
  const tiles = [await shoot(page, `${family} · sprint`, -80, 3)];
  await page.keyboard.up('KeyW');
  await page.keyboard.up('ShiftLeft');
  await settle(page);
  await page.keyboard.down('Space');
  await step(page, 20);
  tiles.push(await shoot(page, `${family} · jump`, -60, 3.2));
  await page.keyboard.up('Space');
  await settle(page);
  await debug(page, "__a.cast('nova')");
  await step(page, 14);
  tiles.push(await shoot(page, `${family} · cast`, -30, 3));
  await settle(page);
  await page.keyboard.press('Backquote');
  await page.keyboard.down('KeyW');
  await step(page, 80);
  tiles.push(await shoot(page, `${family} · flight`, -80, 3.4));
  await page.keyboard.up('KeyW');
  await page.keyboard.press('Backquote');
  await step(page, 120);
  await settle(page);
  // A husk finishes a hero left at 1 hp, on level ground again.
  await debug(page, '__a.training.reset()');
  await settle(page);
  await debug(page, `(() => {
    __a.training.toggle('godMode', false);
    __a.inventory.hurt(1);
    __a.spawnEnemy('husk', 0, 28.6);
  })()`);
  for (let i = 0; i < 40 && (await debug<string>(page, '__a.state().hero.state')) !== 'death'; i++) await step(page, 15);
  await step(page, 120);
  await debug(page, '__a.training.clear()');
  tiles.push(await shoot(page, `${family} · death`, -60, 2.8, 2.4, 0.2));
  return tiles;
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const preview = process.env.SMOKE_URL ? null : await startPreview(Number(process.env.ARMS_PORT ?? 4388));
  const url = process.env.SMOKE_URL ?? preview!.url;
  const browser = await launchChromium(false);
  let failed = false;
  try {
    const families = FAMILIES.filter((family) => ONLY.includes(family));
    for (const rig of RIGS) {
      // Death ends a session's footing, so a motion sheet takes a page per family.
      const runs = MOTION ? families.map((family) => [family]) : [families];
      for (const run of runs) {
        const page = await browser.newPage({ viewport: { width: 680, height: 800 } });
        const errors = captureErrors(page);
        await openGame(page, url, `play=1&training=1&seed=5&debug=1&mute=1${rig === 'classic' ? '&rig=classic' : ''}`);
        await waitForPlaying(page, { timeout: 120_000 });
        await debug(page, `(async () => {
          for (const t of ['noCooldowns', 'infiniteFocus', 'godMode', 'freezeDummies']) __a.training.toggle(t, true);
          __a.training.clear();
          // Ink frames would black out the mid-attack shot.
          __a.settings.set('accessibility.reduceFlashing', true);
          __a.pause();
          await __a.step(30);
        })()`);
        await page.addStyleTag({ content: 'body * { visibility: hidden !important; } #game-root canvas { visibility: visible !important; }' });
        if (MOTION) await grid(await motion(page, run[0]), 5, `${OUT}/${rig}-motion-${run[0]}.jpg`);
        else {
          for (const [name, group] of [['blades', run.slice(0, 5)], ['others', run.slice(5)]] as const) {
            const tiles: Buffer[] = [];
            for (const family of group) tiles.push(...(await poses(page, family)));
            if (tiles.length > 0) await grid(tiles, 4, `${OUT}/${rig}-${name}.jpg`);
          }
        }
        if (errors.length > 0) {
          failed = true;
          console.log(`FAIL ${rig}: ${errors.join('\n')}`);
        }
        await page.close();
      }
    }
  } finally {
    await closeBrowser(browser);
    await preview?.stop();
  }
  process.exitCode = failed ? 1 : 0;
}

await main();
