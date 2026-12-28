/**
 * The second weapon (#160) in the real game: every pair casts every skill it knows with the right weapon in
 * the hand, the first one is back afterwards, a basic blow never comes from the second, the bodies carry both.
 *   npx tsx scripts/second-check.ts        SECOND_URL, SECOND_ONLY=cast,basic,keys,rest,ui, SECOND_SHARE=0/2 (a share of the casts)
 * Pictures → .shots/second/.
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { WEAPON_FAMILIES, canBeSecond, weaponAllows, type WeaponFamily } from '../src/game/builds';
import { freeHandCast } from '../src/combat/freeHand';
import { LOADOUT_ARTS, isUltimate } from '../src/game/loadout';
import { closeBrowser, debug, launchChromium, openGame, waitForPlaying } from './lib/harness';

const url = process.env.SECOND_URL ?? process.env.SMOKE_URL ?? 'http://127.0.0.1:4171';
const only = process.env.SECOND_ONLY?.split(',');
const wants = (part: string): boolean => !only || only.includes(part);
const OUT = '.shots/second';
mkdirSync(OUT, { recursive: true });
let failed = 0;
const check = (ok: boolean, what: string): void => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
};
const pairs = WEAPON_FAMILIES.flatMap((a) => WEAPON_FAMILIES.filter((b) => b !== a && canBeSecond(b)).map((b) => [a, b] as [WeaponFamily, WeaponFamily]));

const browser = await launchChromium();
const errors: string[] = [];
async function open(hero: string, width = 1280, height = 720) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  await openGame(page, url, `play=1&training=1&seed=1&debug=1&mute=1&hero=${hero}&weapon=katana`);
  await waitForPlaying(page, { timeout: 60000 });
  await debug(page, "(async () => { __a.training.clear(); __a.training.toggle('noCooldowns', true); __a.training.toggle('infiniteFocus', true); await __a.step(60, { render: false }); __a.pause(); })()");
  return page;
}
interface State { family: string; second: string | null; hand: string; casting: string; stats: Record<string, number>; loadout: (string | null)[] }
const state = '__a.builds.state()';

if (wants('cast') || wants('basic')) {
  const page = await open('seraphine', 480, 270);
  const wrong: string[] = [];
  let casts = 0;
  // Each borrowed skill once, from a different first weapon each time, so every weapon lends and every weapon waits.
  const [share, shares] = (process.env.SECOND_SHARE ?? '0/1').split('/').map(Number);
  for (const [n, [first, second]] of pairs.entries()) {
    if (n % shares !== share || !wants('cast')) continue;
    const lent = LOADOUT_ARTS.filter((art) => !isUltimate(art) && !weaponAllows(art, first) && weaponAllows(art, second));
    const mine = lent.filter((_, i) => i % 8 === n % 8);
    const got = await debug<Array<[string, string, string, boolean]>>(page, `(async () => {
      const out = [];
      __a.builds.wield('${first}'); __a.builds.second('${second}');
      for (const art of ${JSON.stringify(mine)}) {
        __a.teleport(0, 18); await __a.step(8, { render: false });
        // Chains need someone to bind.
        __a.training.clear(); if (art === 'chains') __a.training.spawn('sentinel', 0, 26);
        const went = __a.cast(art, { target: { x: 0, z: 26 }, charge: art === 'cannon' ? 0.6 : 0.3 });
        let hand = __a.builds.state().casting;
        for (let i = 0; i < 14 && hand !== '${second}'; i++) { await __a.step(1, { render: false }); hand = __a.builds.state().casting; }
        await __a.step(20, { render: false });
        // Elsewhere needs no pose, so its hand is back at the weapon by now: what counts is the one that was taken up.
        const during = hand + '/' + __a.builds.state().hand;
        let back = 0;
        while (__a.builds.state().casting !== '${first}' && back++ < 40) await __a.step(15, { render: false });
        await __a.step(4, { render: false });
        out.push([art, during, __a.builds.state().hand, went]);
      }
      return out;
    })()`);
    for (const [art, during, after, went] of got) {
      casts++;
      // #176: what the free hand casts leaves the first weapon in the hand.
      const holds = freeHandCast(first, second, art as Parameters<typeof freeHandCast>[2]) ? first : second;
      if (!went || during !== `${second}/${holds}` || after !== first) wrong.push(`${first}+${second} ${art}: went ${went}, hand ${during}, after ${after}`);
    }
  }
  if (wants('cast')) check(wrong.length === 0 && casts > 0, `${casts} borrowed casts over ${pairs.length / shares} pairs used the second weapon and gave the first one back`);
  for (const line of wrong.slice(0, 20)) console.log(`     ${line}`);

  const basics = !wants('basic') ? [] : await debug<string[]>(page, `(async () => {
    const out = [];
    for (const [first, second] of ${JSON.stringify(pairs.filter((_, i) => i % 3 === 0))}) {
      __a.builds.wield(first); __a.builds.second(second); await __a.step(4, { render: false });
      __a.cast('bolt'); await __a.step(6, { render: false });
      const s = __a.builds.state();
      if (s.hand !== first) out.push(first + '+' + second + ': ' + s.hand);
      await __a.step(60, { render: false });
    }
    return out;
  })()`);
  if (wants('basic')) check(basics.length === 0, `a basic attack is always the first weapon's ${basics.join(', ')}`);
  await page.close();
}

if (wants('keys')) {
  const page = await open('elian');
  await debug(page, "(async () => { __a.builds.wield('katana'); __a.builds.second('runehands'); __a.settings.set('controls.castMode', 'quick'); __a.training.spawn('sentinel', 0, 26); __a.teleport(0, 20); __a.loadout.set(0, 'recoil'); await __a.step(20); })()");
  const cool = await debug<string>(page, "document.querySelector('.spell-slot[data-slot=\"0\"]').dataset.lender");
  check(cool === 'runehands', `the hotbar marks the lent skill (${cool})`);
  await page.keyboard.press('q');
  const drawn = await debug<{ hand: string; held: string; action: string | null }>(page, "(async () => { await __a.step(2); return { hand: __a.builds.state().casting, held: __a.builds.state().hand, action: __a.state().hero.action.id }; })()");
  check(drawn.hand === 'runehands' && drawn.held === 'katana' && drawn.action === null, `the real key starts the free hand, the katana stays (${drawn.hand}, holds ${drawn.held}, action ${drawn.action})`);
  const frames = await debug<number>(page, "(async () => { let n = 2; while (__a.state().hero.action.id === null && n < 40) { await __a.step(1); n++; } return n; })()");
  const after = await debug<string[]>(page, "(async () => { __a.training.clear(); __a.training.spawn('sentinel', 0, 21.6); let n = 0; while (__a.state().hero.action.id !== 'basic' && n++ < 60) { __a.cast('bolt'); await __a.step(1); } const s = __a.builds.state(); return [s.casting, s.hand, __a.state().hero.action.id]; })()");
  check(after.join() === 'katana,katana,basic', `a basic blow after it is the katana's (${after})`);
  check(frames >= 8 && frames <= 12, `the skill starts ${frames} frames after the key (0.15 s = 9)`);
  await page.close();
}

if (wants('rest')) {
  for (const hero of ['seraphine', 'elian']) {
    const page = await open(hero, 520, 720);
    await page.addStyleTag({ content: '#ui,#aurelith-perf,.training-panel{opacity:0!important}' });
    const show: Array<[WeaponFamily, WeaponFamily]> = [['katana', 'runehands'], ['katana', 'twinblades'], ['katana', 'longsword'], ['katana', 'bow'], ['twinblades', 'wand'], ['greataxe', 'longsword'], ['staff', 'katana'], ['staff', 'bow'], ['longsword', 'bow'], ['wand', 'twinblades'], ['bow', 'katana']];
    const shots: Buffer[] = [];
    for (const angle of [2.6, 0.5]) for (const [first, second] of show) {
      await debug(page, `(async () => { __a.builds.wield('${first}'); __a.builds.second('${second}'); __a.arts.face(0); __a.stance.force('rest', true); document.querySelectorAll('body > *').forEach((e) => { if (!e.querySelector('canvas') && e.tagName !== 'CANVAS') e.style.opacity = 0; }); await __a.step(60, { render: false }); const p = __a.state().player.pos; __a.camera({ x: p.x + Math.sin(${angle}) * 3.1, y: p.y + 1.5, z: p.z + Math.cos(${angle}) * 3.1 }, { x: p.x, y: p.y + 1.02, z: p.z }); await __a.step(2); })()`);
      shots.push(await sharp(await page.screenshot({ type: 'png' })).resize(300, 415).toBuffer());
    }
    await sharp({ create: { width: 300 * show.length, height: 830, channels: 3, background: '#000' } })
      .composite(shots.map((input, i) => ({ input, left: (i % show.length) * 300, top: Math.floor(i / show.length) * 415 })))
      .jpeg({ quality: 88 }).toFile(`${OUT}/rest-${hero}.jpg`);
    console.log(`     ${OUT}/rest-${hero}.jpg: ${show.map((p) => p.join('+')).join(' · ')}`);
    await page.close();
  }
}

if (wants('ui')) {
  const page = await open('seraphine', 1440, 900);
  await debug(page, "(async () => { __a.builds.wield('katana'); __a.builds.second('runehands'); __a.loadout.set(4, 'recoil'); await __a.step(5); __a.loadout.open(); await __a.step(20); __a.resume(); })()");
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}/loadout.jpg`, type: 'jpeg', quality: 85 });
  check((await page.locator('[data-second="spear"], [data-second="greataxe"], [data-second="staff"]').count()) === 0, 'greataxe, spear and staff are not offered as the second (#215)');
  await page.click('[data-second="wand"]');
  check((await debug<State>(page, state)).second === 'wand', 'a click in the Loadout takes a second weapon');
  await page.click('[data-second=""]');
  check((await debug<State>(page, state)).second === null, 'None puts it down');
  await page.close();
}
check(errors.length === 0, `no console errors ${errors.slice(0, 3).join(' | ')}`);
console.log(failed ? `SECOND FAIL (${failed})` : 'SECOND PASS');
await closeBrowser(browser);
process.exit(failed ? 1 : 0);
