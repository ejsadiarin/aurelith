/**
 * Re-render the HUD/class-select portraits from the skinned hero rig (#10).
 *
 *   npm run dev            # in another shell (serves hero-lab.html)
 *   npx tsx scripts/render-portraits.ts [--url http://127.0.0.1:5173] [--only seraphine-bust] [--rig vrm]
 *
 * Writes src/assets/<hero>[-<class>]-bust.webp (640×640) and
 * src/assets/<hero>-full.webp (480×780) on the dark teal portrait backdrop.
 * `--rig vrm` renders the anime heroes (#75) into src/assets/vrm/ instead.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import sharp from 'sharp';

type HeroId = 'seraphine' | 'elian';
type ClassId = 'mage' | 'warrior' | 'ranger';

interface Shot {
  file: string;
  hero: HeroId;
  classId: ClassId;
  kind: 'bust' | 'full';
}

const SHOTS: Shot[] = [
  { file: 'seraphine-bust', hero: 'seraphine', classId: 'mage', kind: 'bust' },
  { file: 'seraphine-warrior-bust', hero: 'seraphine', classId: 'warrior', kind: 'bust' },
  { file: 'seraphine-ranger-bust', hero: 'seraphine', classId: 'ranger', kind: 'bust' },
  { file: 'elian-mage-bust', hero: 'elian', classId: 'mage', kind: 'bust' },
  { file: 'elian-warrior-bust', hero: 'elian', classId: 'warrior', kind: 'bust' },
  { file: 'elian-ranger-bust', hero: 'elian', classId: 'ranger', kind: 'bust' },
  { file: 'seraphine-full', hero: 'seraphine', classId: 'mage', kind: 'full' },
  { file: 'elian-full', hero: 'elian', classId: 'mage', kind: 'full' },
];

const BACKDROP = '#031312';

function arg(flag: string): string | undefined {
  const index = process.argv.indexOf(flag);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

async function main(): Promise<void> {
  const base = arg('--url') ?? 'http://127.0.0.1:5173';
  const only = arg('--only');
  const vrm = arg('--rig') === 'vrm';
  const dir = vrm ? 'src/assets/vrm' : 'src/assets';
  await mkdir(dir, { recursive: true });
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    for (const shot of SHOTS.filter((s) => !only || s.file === only)) {
      const [w, h] = shot.kind === 'bust' ? [640, 640] : [480, 780];
      const page = await browser.newPage({ viewport: { width: w, height: h } });
      await page.goto(`${base}/hero-lab.html?hero=${shot.hero}&class=${shot.classId}&bg=${encodeURIComponent(BACKDROP)}${vrm ? '&rig=vrm' : '&rig=classic'}`);
      await page.waitForFunction(() => (window as unknown as { __lab?: { ready: boolean } }).__lab?.ready === true, null, {
        timeout: 180_000,
      });
      const png = await page.evaluate(
        ({ kind, hero }) => {
          const lab = (window as unknown as { __lab: Record<string, (...args: unknown[]) => unknown> }).__lab;
          lab.drive({ speed: 0 });
          lab.step(1.6);
          lab.portrait(kind, '#031312', hero);
          return (document.querySelector('canvas') as HTMLCanvasElement).toDataURL('image/png');
        },
        { kind: shot.kind, hero: shot.hero },
      );
      // Soft teal vignette like the original portraits.
      const image = Buffer.from(png.split(',')[1], 'base64');
      const vignette = Buffer.from(
        `<svg width="${w}" height="${h}"><defs><radialGradient id="g" cx="50%" cy="42%" r="70%"><stop offset="55%" stop-color="#000" stop-opacity="0"/><stop offset="100%" stop-color="#000" stop-opacity="0.55"/></radialGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/></svg>`,
      );
      const out = `${dir}/${shot.file}.webp`;
      const webp = await sharp(image).composite([{ input: vignette }]).webp({ quality: 82 }).toBuffer();
      await writeFile(out, webp);
      console.log(`portraits: ${out} ${(webp.length / 1024).toFixed(0)} KB`);
      await page.close();
    }
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
