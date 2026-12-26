/**
 * Ability contact sheet (#12): one frame per ability, captured on the frame
 * its `release` marker fires (the moment gameplay spawns damage and VFX).
 *
 *   npm run dev            # in another shell (serves hero-lab.html)
 *   npx tsx scripts/ability-sheet.ts [--url http://127.0.0.1:5173] [--out docs/shots/12/ability-release-sheet.jpg]
 */
import { chromium } from '@playwright/test';
import sharp from 'sharp';

type ClassId = 'mage' | 'warrior' | 'ranger';

const ENTRIES: Array<[label: string, classId: ClassId, action: string]> = [
  ['Starbolt (palm)', 'mage', 'basic'],
  ['Starbolt (staff)', 'mage', 'basic'],
  ['Sunblade 1', 'warrior', 'basic'],
  ['Sunblade 2', 'warrior', 'basic'],
  ['Sunblade 3', 'warrior', 'basic'],
  ['Veilrunner shot', 'ranger', 'basic'],
  ['Starfall', 'mage', 'starfall'],
  ['Frost Nova', 'mage', 'nova'],
  ['Solar Lance', 'mage', 'beam'],
  ['Dawnmend', 'mage', 'mend'],
  ['Phase Step', 'mage', 'step'],
  ['Cloister', 'mage', 'cloister'],
  ['Hollow Purple', 'mage', 'purple'],
  ['Tidal Breathing', 'mage', 'breath'],
  ['Cleave', 'mage', 'cleave'],
  ['Zoltraak', 'mage', 'zoltraak'],
  ['Zoltraak (sniper)', 'mage', 'zoltraak_charged'],
  ['Rasengan', 'mage', 'rasengan'],
  ['Thunderclap', 'mage', 'thunder'],
  ['Honoikazuchi', 'mage', 'thunder_charged'],
  ...Array.from({ length: 11 }, (_, i): [string, ClassId, string] => [`Water Form ${i + 1}`, 'mage', `tidal${i}`]),
];

function arg(flag: string): string | undefined {
  const index = process.argv.indexOf(flag);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

async function main(): Promise<void> {
  const base = arg('--url') ?? 'http://127.0.0.1:5173';
  const out = arg('--out') ?? 'docs/shots/12/ability-release-sheet.jpg';
  const [w, h] = [240, 320];
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.goto(`${base}/hero-lab.html?hero=seraphine&class=mage`);
  await page.waitForFunction(() => (window as unknown as { __lab?: { ready: boolean } }).__lab?.ready === true, null, { timeout: 180_000 });
  const tiles: Buffer[] = [];
  let currentClass: ClassId | null = null;
  for (const [label, classId, action] of ENTRIES) {
    const at = await page.evaluate(
      async ({ classId, action, reset }) => {
        type Lab = Record<string, (...args: unknown[]) => unknown> & { releases: Array<{ id: string; at: number }> };
        const lab = (window as unknown as { __lab: Lab }).__lab;
        if (reset) await lab.setup({ hero: 'seraphine', classId, facing: 0.9 });
        lab.camera({ x: 0.2, y: 1.05, z: 4.4 }, { x: 0, y: 0.92, z: 0 }, 32);
        if (reset) lab.step(0.4);
        const before = lab.releases.length;
        lab.perform(action);
        for (let i = 0; i < 180 && lab.releases.length === before; i++) lab.step(1 / 60);
        return lab.releases[lab.releases.length - 1]?.at ?? -1;
      },
      { classId, action, reset: classId !== currentClass },
    );
    currentClass = classId;
    const png = await page.screenshot();
    const caption = `${label} · release ${(at * 1000).toFixed(0)} ms`;
    const svg = Buffer.from(
      `<svg width="${w}" height="24"><rect width="${w}" height="24" fill="#000a"/><text x="6" y="16" font-size="13" font-family="sans-serif" fill="#fff">${caption}</text></svg>`,
    );
    tiles.push(await sharp(png).composite([{ input: svg, top: 0, left: 0 }]).png().toBuffer());
    console.log(`ability-sheet: ${caption}`);
    // Let the action finish before the next one so poses don't overlap; the
    // Sunblade combo chains inside its window instead.
    const chain = label === 'Sunblade 1' || label === 'Sunblade 2';
    await page.evaluate((wait) => (window as unknown as { __lab: { step: (s: number) => void } }).__lab.step(wait), chain ? 0.2 : 1.2);
  }
  await browser.close();
  const cols = 8;
  const rows = Math.ceil(tiles.length / cols);
  await sharp({ create: { width: w * cols, height: h * rows, channels: 3, background: '#000' } })
    .composite(tiles.map((input, i) => ({ input, left: (i % cols) * w, top: Math.floor(i / cols) * h })))
    .jpeg({ quality: 72 })
    .toFile(out);
  console.log(`ability-sheet: ${out}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
