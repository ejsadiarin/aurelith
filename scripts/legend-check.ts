/**
 * The boss's arrival, dusk and fall, and the weapon stage (#152), production preview:
 *  - the Warden arrives with its line and its name, the HUD away and the hero safe and still
 *  - any key goes straight to the fight; then the hero answers to the keys again
 *  - the dusk deepens with each phase and is gone after the fall and on the title
 *  - all eight weapons stand on the stage, each with its story; Begin takes the chosen one
 *
 *   npm run legend:check    (LEGEND_PORT=4195, SMOKE_URL to test a deploy)
 */
import type { Browser } from '@playwright/test';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

let failed = false;
const check = (cond: boolean, m: string, detail: unknown = ''): void => {
  if (!cond) failed = true;
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${m}${cond ? '' : ` — ${JSON.stringify(detail)}`}`);
};
interface State {
  arriving: boolean;
  time: number;
  dread: number;
  phase: number;
  hp: number | null;
  mode: string;
}

async function boss(browser: Browser, url: string): Promise<void> {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  const errors = captureErrors(page);
  await openGame(page, url, 'play=1&sandbox=1&seed=1&debug=1&mute=1&quality=low');
  await waitForPlaying(page, { timeout: 90_000 });
  const state = (): Promise<State> => debug<State>(page, '__a.boss.state()');
  const step = (n: number): Promise<unknown> => debug(page, `(async () => { await __a.step(${n}); })()`);
  const text = (selector: string): Promise<string | null> => page.locator(selector).getAttribute('aria-label');
  await debug(page, '(() => { __a.pause(); __a.boss.begin(); })()');
  await step(30);
  let s = await state();
  check(s.mode === 'arrival' && s.arriving && s.phase === 1, 'the Warden arrives', s);
  check((await page.locator('.bp-line').textContent())!.length > 10, 'with a line of its legend');
  await page.waitForTimeout(600);
  check((await page.locator('#hud-vitals').evaluate((el) => getComputedStyle(el.closest('.hud-top')!).opacity)) === '0', 'the HUD makes way');
  const at = (): Promise<{ x: number; z: number }> => debug(page, '__a.state().player.pos');
  const warden = (): Promise<{ x: number; z: number }> => debug(page, "__a.state().enemies.find((e) => e.kind === 'warden').pos");
  const middle = (p: { x: number; z: number }): number => Math.hypot(p.x - 400, p.z + 300);
  const foe = await warden();
  const hero = await at();
  check(middle(foe) < 10 && middle(hero) < 40 && hero.z - foe.z > 25, 'in the Hollow Court, the whole floor between them', { hero, foe });
  const hp = await debug<number>(page, '__a.state().player.hp');
  await step(330);
  check((await page.locator('.boss-presence.is-named').count()) === 0, 'it rises before it is named');
  await step(240);
  check((await text('.bp-name')) === 'The Hollow Warden' && (await page.locator('.boss-presence.is-named').count()) === 1, 'then its name');
  await page.keyboard.press('Space');
  await step(70);
  s = await state();
  check(s.mode === 'playing' && !s.arriving, 'a key goes straight to the fight', s);
  check((await debug<number>(page, '__a.state().player.hp')) >= hp, 'nothing hurts the hero meanwhile');
  const from = await at();
  await page.keyboard.down('s');
  await step(30);
  await page.keyboard.up('s');
  const to = await at();
  check(Math.hypot(to.x - from.x, to.z - from.z) > 0.5, 'and the hero answers to the keys', { from, to });
  // It crosses the floor in a leap to whoever stays away, and nobody leaves the floor.
  await debug(page, "__a.teleport(400, -262)");
  let best = 0;
  let was = await warden();
  for (let i = 0; i < 30 && best < 10; i++) {
    await step(30);
    const now = await warden();
    best = Math.max(best, Math.hypot(now.x - was.x, now.z - was.z) * 2);
    was = now;
  }
  check(best >= 10, 'the Warden leaps to a hero who keeps away', best);
  await debug(page, '__a.teleport(452, -300)');
  await step(90);
  check(middle(await at()) < 44.5, 'the Court holds the hero in while it stands', await at());
  const dusk: number[] = [];
  for (const ratio of [0.9, 0.5, 0.2]) {
    await debug(page, `__a.boss.wound(${ratio})`);
    await step(200);
    dusk.push((await state()).dread);
  }
  check(dusk[0] > 0.3 && dusk[1] > dusk[0] && dusk[2] > dusk[1], 'the dusk deepens with each phase', dusk);
  check((await page.locator('#boss-sub').textContent()) === 'It has nothing left to guard', 'the last phase says so');
  await debug(page, '__a.boss.slay()');
  await step(20);
  check((await text('.bp-name')) === 'Hollow Warden Fallen', 'its fall is written');
  await step(170);
  s = await state();
  check(s.phase === 0 && s.dread < 0.1, 'and the light comes back', s);
  check(errors.length === 0, 'boss: no console errors', errors.slice(0, 3));
}

async function stage(browser: Browser, url: string): Promise<void> {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  const errors = captureErrors(page);
  await openGame(page, url, 'debug=1&mute=1&quality=low');
  await page.waitForSelector('#btn-begin', { state: 'visible', timeout: 90_000 });
  await page.waitForTimeout(1500);
  await page.click('#btn-begin');
  const families = await page.$$eval('.weapon-card', (cards) => cards.map((card) => (card as HTMLElement).dataset.weapon!));
  const empty: string[] = [];
  const untold: string[] = [];
  for (const family of families) {
    const loaded = page.waitForResponse((r) => r.url().includes(`/weapons/${family}.glb`), { timeout: 8000 }).catch(() => null);
    await page.click(`.weapon-card[data-weapon="${family}"]`);
    if (family !== families[0]) await loaded;
    await page.waitForTimeout(250);
    if (await page.locator('#weapon-stage.is-missing').count()) empty.push(family);
    if ((await page.locator('#weapon-story li').count()) !== 4) untold.push(family);
  }
  check(families.length === 8 && empty.length === 0, 'eight weapons stand on the stage', { families, empty });
  check(untold.length === 0, 'each tells what it does', untold);
  await page.click('.weapon-card[data-weapon="spear"]');
  await page.click('#class-begin');
  await page.waitForFunction('__aurelith.state().player', null, { timeout: 20_000 });
  await page.waitForTimeout(700);
  check((await page.locator('#weapon-stage canvas').evaluate((c) => (c as HTMLCanvasElement).getContext('webgl2')?.isContextLost() ?? true)) === true, 'the stage gives its graphics context back');
  check((await page.locator('.basic-slot').getAttribute('data-spell')) === 'bolt' && (await page.locator('#hud-title').textContent())!.includes('Spear'), 'Begin takes the chosen weapon', await page.locator('#hud-title').textContent());
  check(errors.length === 0, 'stage: no console errors', errors.slice(0, 3));
}

async function main(): Promise<void> {
  const preview = process.env.SMOKE_URL ? null : await startPreview(Number(process.env.LEGEND_PORT ?? 4195));
  const url = process.env.SMOKE_URL ?? preview!.url;
  const browser = await launchChromium();
  try {
    for (const run of await Promise.allSettled([boss(browser, url), stage(browser, url)])) if (run.status === 'rejected') check(false, 'ran to the end', String(run.reason).slice(0, 500));
  } finally {
    await closeBrowser(browser);
    await preview?.stop();
  }
  console.log(failed ? 'LEGEND FAIL' : 'LEGEND PASS');
  process.exitCode = failed ? 1 : 0;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
