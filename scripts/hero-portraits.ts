/**
 * Portraits of the heroes as they are in the game (#151): npx tsx
 * scripts/hero-portraits.ts (production preview, GPU). By the lake at Glasswater, blossoms behind: a bust
 * and a full figure per hero and weapon colours → src/assets/vrm/<hero>-<class>-{bust,full}.webp. One hero alone: … seraphine
 */
import sharp from 'sharp';
import { closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

const preview = process.env.SMOKE_URL ? null : await startPreview(4347);
const url = process.env.SMOKE_URL ?? preview!.url;
const WIELD = { mage: 'runehands', warrior: 'katana', ranger: 'bow' } as const;
async function hero(id: 'seraphine' | 'elian'): Promise<void> {
  const browser = await launchChromium();
  const page = await browser.newPage({ viewport: { width: 900, height: 1200 } });
  await openGame(page, url, `play=1&sandbox=1&seed=5&debug=1&mute=1&hero=${id}`);
  await waitForPlaying(page, { timeout: 120_000 });
  await page.addStyleTag({ content: 'body * { visibility: hidden !important; } #game-root canvas { visibility: visible !important; }' });
  await debug(page, "__a.settings.preset('high')");
  const eye = id === 'elian' ? 1.7 : 1.66;
  for (const [look, weapon] of Object.entries(WIELD)) {
    await debug(page, `(async () => { __a.pause(); __a.mood.hour(10); __a.clearCamera(); __a.teleport(-70, -536); __a.builds.wield('${weapon}'); __a.arts.face(0.35); await __a.step(420, { render: false }); __a.arts.face(0.35); await __a.step(40, { render: false }); })()`);
    await debug(page, `(async () => { const p = __a.state().player.pos; const a = 0.57; const y = ${eye - 0.32}; __a.camera({ x: p.x + Math.sin(a) * 1.35, y: p.y + y + 0.02, z: p.z + Math.cos(a) * 1.35 }, { x: p.x, y: p.y + y, z: p.z }); await __a.step(${look === 'ranger' && id === 'seraphine' ? 44 : 20}); })()`);  // she blinks at 20
    const shot = await page.screenshot();
    const save = (picture: sharp.Sharp, name: string): Promise<unknown> => picture.modulate({ brightness: 1.05, saturation: 1.05 }).webp({ quality: 84 }).toFile(`src/assets/vrm/${id}${id === 'seraphine' && look === 'mage' && name === 'bust' ? '' : `-${look}`}-${name}.webp`);
    await save(sharp(shot).extract({ left: (id === 'elian' ? { mage: 120, warrior: 206, ranger: 186 } : { mage: 112, warrior: 196, ranger: 180 })[look as keyof typeof WIELD], top: id === 'elian' ? 0 : 60, width: 440, height: 440 }).resize(256, 256), 'bust');
    await save(sharp(shot).resize(480, 640), 'full');
  }
  await closeBrowser(browser);
}
await Promise.all((['seraphine', 'elian'] as const).filter((id) => !process.argv[2] || process.argv[2] === id).map(hero));
await preview?.stop();
