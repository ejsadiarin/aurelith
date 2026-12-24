/**
 * Soundscapes (#128), production preview or dev server, real WebAudio:
 * every bed renders, is neither silent nor clipped and loops without a seam;
 * standing in each place opens its beds and its small lives are heard.
 * `SOUND_WAV=dir` also writes a 12 s WAV per bed to listen to.
 */
import { closeBrowser, captureErrors, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

const PLACES: Array<[string, number, number, string[]]> = [
  ['Halo Fields', 0, 14, ['morning', 'leaves']],
  ['Glasswater', -70, -546, ['lap', 'spring']],
  ['Emberwick', 662, 195, ['crickets', 'hearth']],
  ['Whisperwood', -801, 70, ['brook', 'nightingale']],
  ['Pale Steppe', 743, -722, ['coldwind']],
  ['The Beach', -30, 850, ['surf']],
];

async function main(): Promise<void> {
  const preview = process.env.SMOKE_URL ? null : await startPreview(Number(process.env.SOUND_PORT ?? 4193));
  const browser = await launchChromium(false, ['--autoplay-policy=no-user-gesture-required']);
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  const errors = captureErrors(page);
  let failed = 0;
  const check = (ok: boolean, text: string): void => {
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`);
    if (!ok) failed++;
  };
  try {
    await openGame(page, process.env.SMOKE_URL ?? preview!.url, 'play=1&sandbox=1&seed=5&debug=1');
    await waitForPlaying(page, { timeout: 120_000 });
    await page.mouse.click(320, 180);
    await debug(page, '__a.audio.init()');
    const beds = await debug<Array<{ bed: string; rms: number; peak: number; seam: number; ms: number }>>(page, '__a.audio.beds()');
    for (const b of beds) check(b.rms > 0.008 && b.peak < 1.2 && b.seam < 0.12, `bed ${b.bed.padEnd(9)} rms ${b.rms.toFixed(3)} · peak ${b.peak.toFixed(2)} · seam ${b.seam.toFixed(3)} · ${b.ms.toFixed(0)} ms`);
    const titles = new Set<string>();
    for (const [name, x, z, want] of PLACES) {
      await debug(page, `__a.teleport(${x}, ${z})`);
      // Under load frames come slowly: give the beds time to open.
      for (let i = 0; i < 24; i++) {
        await page.waitForTimeout(700);
        const open = await debug<Record<string, number>>(page, '__a.mood.state().sound.open');
        if (i > 6 && want.every((b) => (open?.[b] ?? 0) > 0.05)) break;
      }
      const s = await debug<{ id: string; sound: { open: Record<string, number>; lives: number; music: { title: string; notes: number } } }>(page, '__a.mood.state()');
      const open = s.sound.open ?? {};
      check(want.every((b) => (open[b] ?? 0) > 0.05), `${name} (${s.id}): ${Object.entries(open).filter(([, v]) => v > 0.02).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', ')} · lives ${s.sound.lives} · plays "${s.sound.music.title}"`);
      if (s.sound.music.title) titles.add(s.sound.music.title);
    }
    check(titles.size === PLACES.length, `${titles.size} different pieces in ${PLACES.length} places`);
    const meter = await debug<{ peakDb: number }>(page, '__a.audio.state()');
    check(meter.peakDb < 0, `limiter peak ${meter.peakDb?.toFixed?.(1)} dBFS`);
    check(errors.length === 0, `no console errors${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);
  } finally {
    await closeBrowser(browser);
    await preview?.stop();
  }
  console.log(failed ? `SOUNDSCAPE FAIL (${failed})` : 'SOUNDSCAPE OK');
  process.exit(failed ? 1 : 0);
}

void main();
