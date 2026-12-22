/**
 * Builds check (#80), production preview, real keys:
 *  - a v9 save written to localStorage loads through Continue with nothing lost
 *  - `?class=` puts on the three starting outfits
 *  - landed hits earn mastery, a one-school robe focuses, each family keeps its arts
 *  - H swaps two builds, but not within 5 s of a fight; a full bag refuses two hands
 *  - the Training Grounds, like the sandbox, lock nothing
 *  - outside the sandbox a blade art is refused with a staff and a frost spell
 *    without frost; a longsword unlocks the blade art
 *  - a two-handed weapon puts the off-hand back in the bag
 *  - in the sandbox every art casts bare-handed, and the armoury is offered
 *  - shots → docs/shots/80/
 *
 *   npm run builds:check    (BUILDS_PORT=4194, SMOKE_URL to test a deploy, BUILDS_SHOTS=0)
 */
import { mkdirSync } from 'node:fs';
import type { Page } from '@playwright/test';
import sharp from 'sharp';
import { acceptLeavePrompts, closeBrowser, captureErrors, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

const OUT = 'docs/shots/80';
const SHOTS = process.env.BUILDS_SHOTS !== '0';
let failed = false;
const check = (cond: boolean, m: string, detail = ''): void => {
  if (cond) console.log(`ok   ${m}`);
  else {
    failed = true;
    console.log(`FAIL ${m}${detail ? ` — ${detail}` : ''}`);
  }
};

interface Relic {
  id: string;
  family?: string;
  rarity: string;
  level: number;
  power: number;
  slot: string;
}
interface Build {
  family: string;
  sandbox: boolean;
  level: number;
  loadout: string[];
  needs: Record<string, string | null>;
  equipped: Record<string, Relic | null>;
  bag: Relic[];
  activeBuild: number;
  attunement: string[];
  focus: string | null;
  mastery: number;
  masteryXp: Record<string, number>;
  shrinesLit: Record<string, boolean>;
  cooldowns: Record<string, number>;
}

const step = (page: Page, n: number): Promise<unknown> => debug(page, `(async () => { await __a.step(${n}); })()`);
const build = (page: Page): Promise<Build> => debug<Build>(page, '__a.builds.state()');
const press = async (page: Page, key: string): Promise<void> => {
  await page.keyboard.press(key);
  await step(page, 2);
};
const said = (page: Page): Promise<string> => page.evaluate(() => document.getElementById('tutorial-text')?.textContent ?? '');
const slotTitle = (page: Page, art: string): Promise<{ locked: boolean; title: string }> =>
  page.evaluate((id) => {
    const el = document.querySelector<HTMLElement>(`.spell-slot[data-spell="${id}"]`);
    return { locked: Boolean(el?.classList.contains('locked')), title: el?.title ?? '' };
  }, art);
const armed = (page: Page): Promise<boolean> => page.evaluate(() => document.body.classList.contains('cleave-armed'));

async function shot(page: Page, name: string): Promise<void> {
  if (!SHOTS) return;
  // Sheets and the boot veil fade in on wall time, not game frames.
  await page.waitForTimeout(1500);
  await sharp(await page.screenshot({ type: 'png' })).resize(1200).jpeg({ quality: 78 }).toFile(`${OUT}/${name}.jpg`);
}

/** A v9 Dawnsworn: staff slot, no schools, Cleave kindled and slotted on Z. */
const OLD_SAVE = (() => {
  const relic = (slot: string, id: string, name: string) => ({
    id, name, slot, rarity: 'epic', level: 6, power: 30, hp: 10, mana: 10, crit: 4, haste: 3, move: 0, flavor: 'Old.',
  });
  return {
    version: 9,
    classId: 'mage',
    heroId: 'seraphine',
    level: 6,
    xp: 40,
    skillPoints: 0,
    skills: ['ember', 'lance', 'cleave'],
    bag: [{ kind: 'gear', item: relic('staff', 'old-bag-staff', 'Vesper Crook') }, { kind: 'consumable', id: 'draught', count: 2 }],
    equipped: {
      staff: relic('staff', 'old-staff', 'Starfall Scepter'),
      robe: relic('robe', 'old-robe', 'Halo-Spun Vestment'),
      circlet: relic('circlet', 'old-circlet', 'Sun-Touched Diadem'),
      charm: relic('charm', 'old-charm', 'Prism of Falling Stars'),
    },
    autoEquip: true,
    shrinesLit: { verdant: true, tide: false, sun: false },
    bossDefeated: false,
    itemsFound: 4,
    playTime: 600,
    muted: true,
    savedAt: 1,
    loadout: ['starfall', 'zoltraak', 'purple', 'rasengan', 'cleave', 'thunder', 'nova', 'ward', 'mend', 'breath'],
    ultimate: 'sanctum',
    world: { version: 1, edits: [], ruins: [], voxel: [], felled: [] },
  };
})();

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const preview = process.env.SMOKE_URL ? null : await startPreview(Number(process.env.BUILDS_PORT ?? 4194));
  const url = process.env.SMOKE_URL ?? preview!.url;
  const browser = await launchChromium(false);
  const errors: string[][] = [];
  const open = async (query: string): Promise<Page> => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    errors.push(captureErrors(page));
    acceptLeavePrompts(page);
    await openGame(page, url, query);
    return page;
  };

  try {
    /* ---- an old save ---------------------------------------------------- */
    const page = await open('debug=1&mute=1&seed=80');
    await page.evaluate((save) => localStorage.setItem('aurelith.save.v1', save), JSON.stringify(OLD_SAVE));
    await openGame(page, url, 'debug=1&mute=1&seed=80');
    await page.locator('#btn-continue').click({ timeout: 180_000 });
    await waitForPlaying(page, { timeout: 180_000 });
    await debug(page, `(async () => { __a.pause(); await __a.step(240, { render: false }); await __a.step(2); })()`);
    let s = await build(page);
    const ids = [...Object.values(s.equipped), ...s.bag].flatMap((it) => (it ? [it.id] : []));
    const lost = ['old-staff', 'old-robe', 'old-circlet', 'old-charm', 'old-bag-staff'].filter((id) => !ids.includes(id));
    check(lost.length === 0 && s.level === 6, 'v9 save: every relic and the level survive', lost.join(', '));
    const staff = s.equipped.weapon;
    check(staff?.family === 'staff' && staff.rarity === 'epic' && staff.level === 6 && staff.power === 30, 'v9 save: the staff is now a staff weapon with its stats', JSON.stringify(staff));
    check(s.bag.some((it) => it.id === 'spare-longsword'), 'v9 save: a spare blade is packed for the kindled Cleave');
    check(s.needs.starfall === null && s.needs.nova === null && s.needs.purple !== null, 'v9 save: the raiment keeps its kindled spells; unkindled ones add no school', JSON.stringify(s.needs));
    check(s.shrinesLit.verdant === true && !s.shrinesLit.tide, 'v9 save: the lit Halo Stone stays lit', JSON.stringify(s.shrinesLit));
    check(OLD_SAVE.loadout.every((art, i) => s.loadout[i] === art), 'v9 save: the loadout keeps its keys', s.loadout.join(','));
    const draughts = await debug<number>(page, `__a.inventory.state().entries.reduce((n, e) => n + (e.kind === 'consumable' ? e.count : 0), 0)`);
    check(draughts === 2, 'v9 save: the draughts survive', String(draughts));

    /* ---- refusals ------------------------------------------------------- */
    await press(page, 'z');
    let slot = await slotTitle(page, 'cleave');
    check(!(await armed(page)) && slot.locked && slot.title.includes('Needs a blade'), 'a staff refuses Cleave and the slot says why', slot.title);
    check((await said(page)).includes('needs a blade'), 'pressing it says why');

    const frostless = await debug<string>(page, `__a.builds.give('robe', undefined, ['solar'])`);
    await debug(page, `__a.builds.equip('${frostless}')`);
    await step(page, 4);
    await press(page, 'c');
    s = await build(page);
    slot = await slotTitle(page, 'nova');
    check(s.cooldowns.nova === 0 && slot.locked && slot.title.includes('Frost'), 'Frost Nova is refused without frost', slot.title);

    /* ---- a longsword unlocks blade arts; two hands stow the off-hand ----- */
    await debug(page, `__a.builds.equip('spare-longsword')`);
    await step(page, 4);
    check((await build(page)).family === 'longsword', 'the longsword equips from the bag');
    await press(page, 'z');
    check(await armed(page), 'with a longsword Z arms Cleave');
    await press(page, 'z');
    const shield = await debug<string>(page, `__a.builds.give('offhand')`);
    await debug(page, `__a.builds.equip('${shield}')`);
    check((await build(page)).equipped.offhand?.id === shield, 'a shield goes on beside a longsword');
    const axe = await debug<string>(page, `__a.builds.give('weapon', 'greataxe')`);
    await debug(page, `__a.builds.equip('${axe}')`);
    await step(page, 4);
    s = await build(page);
    const refused = s.family !== 'greataxe';
    if (refused) {
      // A found greataxe may ask for more mastery than a new hand has.
      console.log('     (the greataxe asks for mastery; trying a two-handed staff instead)');
      await debug(page, `__a.builds.equip('old-bag-staff')`);
      await step(page, 4);
      s = await build(page);
    }
    check(s.equipped.offhand === null && s.bag.some((it) => it.id === shield), 'a two-handed weapon returns the off-hand to the bag', s.family);
    await shot(page, 'mastery-gate');

    /* ---- a full bag refuses the second hand ------------------------------ */
    await debug(page, `__a.builds.equip('spare-longsword')`);
    const buckler = await debug<string>(page, `__a.builds.give('offhand')`);
    await debug(page, `(async () => { __a.builds.equip('${buckler}'); __a.inventory.fill(); await __a.step(2); })()`);
    await debug(page, `__a.builds.equip('old-bag-staff')`);
    s = await build(page);
    check(s.family === 'longsword' && s.equipped.offhand?.id === buckler, 'a full bag refuses a two-handed weapon over a shield', s.family);
    await debug(page, `(async () => { __a.inventory.clear(); await __a.step(2); })()`);

    /* ---- mastery, two builds, arts remembered per family ----------------- */
    const rod = await debug<string>(page, `__a.builds.give('weapon', 'staff')`);
    const sword = await debug<string>(page, `__a.builds.give('weapon', 'longsword')`);
    const frostRobe = await debug<string>(page, `__a.builds.give('robe', undefined, ['frost'])`);
    await debug(page, `__a.builds.equip('${rod}')`);
    await debug(page, `(async () => { __a.builds.equip('${frostRobe}'); await __a.step(2); })()`);
    s = await build(page);
    check(s.focus === 'frost' && s.attunement.includes('frost'), 'a one-school robe focuses that school', `${s.focus} ${s.attunement.join(',')}`);
    // A found staff may ask for mastery: the rest does not care which staff is held.
    check(s.family === 'staff', 'a staff is in hand', s.family);
    const before = s.masteryXp.staff ?? 0;
    // Out of any earlier fight: the swap puts the staff build away.
    await debug(page, `(async () => { await __a.step(360, { render: false }); })()`);
    await press(page, 'h');
    s = await build(page);
    check(s.activeBuild === 1, 'out of combat H swaps to the second build', String(s.activeBuild));
    await debug(page, `(async () => { __a.builds.equip('${sword}'); __a.loadout.set(0, 'cleave'); await __a.step(2); })()`);
    s = await build(page);
    const swordArts = s.loadout.join(',');
    check(s.family === 'longsword', 'the second build takes a longsword', s.family);
    await press(page, 'h');
    s = await build(page);
    check(s.activeBuild === 0 && s.family === 'staff' && s.loadout.join(',') !== swordArts, 'H returns to the staff build and its arts', `${s.family} ${s.loadout.join(',')}`);
    await press(page, 'h');
    s = await build(page);
    check(s.family === 'longsword' && s.loadout.join(',') === swordArts, 'the longsword build kept its arts', s.loadout.join(','));
    await press(page, 'h');

    await debug(page, `(async () => { __a.spawnEnemy('golem', __a.state().player.pos.x, __a.state().player.pos.z - 6); await __a.step(20, { render: false }); __a.cast('nova'); await __a.step(60, { render: false }); })()`);
    s = await build(page);
    check((s.masteryXp.staff ?? 0) > before, 'a landed hit earns staff mastery', `${before} → ${s.masteryXp.staff}`);
    await press(page, 'h');
    check((await build(page)).activeBuild === 0, 'H is refused right after a fight');
    const held = (await build(page)).family;
    await debug(page, `(async () => { __a.builds.unequip('weapon'); await __a.step(2); })()`);
    check((await build(page)).family === held, 'so is changing the weapon in the backpack', held);

    await press(page, 'b');
    await shot(page, 'reliquary');
    await press(page, 'Escape');
    await press(page, 'k');
    await page.locator('[data-skills-tab="loadout"]').click();
    await step(page, 2);
    const cards = await page.locator('[data-loadout-art]').allInnerTexts();
    check(cards.some((t) => /needs a blade/i.test(t)) && cards.some((t) => /void spell/i.test(t)), 'the Loadout tab names what each art needs', cards.join(' | ').replace(/\n/g, ' ').slice(0, 300));
    await shot(page, 'loadout');
    await page.close();

    /* ---- the sandbox locks nothing -------------------------------------- */
    const box = await open('play=1&sandbox=1&debug=1&mute=1&seed=80');
    await waitForPlaying(box, { timeout: 180_000 });
    await debug(box, `(async () => { __a.teleport(0, 12); __a.pause(); await __a.step(10); })()`);
    await press(box, 'b');
    await box.locator('select[data-armoury="weapon"]').selectOption('bare:weapon');
    await step(box, 4);
    s = await build(box);
    check(s.family === 'runehands' && s.equipped.weapon === null, 'armoury: bare hands', s.family);
    await shot(box, 'armoury');
    await press(box, 'Escape');
    const arts = await debug<string[]>(box, `Object.keys(__a.builds.state().cooldowns).filter((a) => !['bolt', 'step', 'breath', 'sanctum', 'requiem'].includes(a))`);
    const silent: string[] = [];
    for (const art of arts) {
      // Hundredfold only answers with something to blink to.
      if (art === 'hundredfold') await debug(box, `(async () => { __a.spawnEnemy('golem', __a.state().player.pos.x, __a.state().player.pos.z - 6); await __a.step(20, { render: false }); })()`);
      await debug(box, `(async () => { __a.cast('${art}'); await __a.step(4, { render: false }); })()`);
      if (!((await build(box)).cooldowns[art] > 0)) silent.push(art);
      await debug(box, `(async () => { await __a.step(150, { render: false }); })()`);
    }
    check(silent.length === 0, `sandbox: ${arts.length} arts cast bare-handed`, silent.join(', '));
    s = await build(box);
    check(s.mastery === 20, 'sandbox: mastery counts as full', String(s.mastery));
    await debug(box, `(async () => { __a.loadout.set(0, 'cleave'); await __a.step(2); })()`);
    s = await build(box);
    check(s.loadout[0] === 'cleave' && s.needs.cleave === null, 'sandbox: a blade art slots bare-handed', s.loadout[0]);
    await debug(box, `(async () => { __a.spawnEnemy('golem', __a.state().player.pos.x, __a.state().player.pos.z - 6); await __a.step(20, { render: false }); __a.cast('nova'); await __a.step(30, { render: false }); })()`);
    await press(box, 'h');
    check((await build(box)).activeBuild === 1, 'sandbox: builds swap in the middle of a fight');
    await debug(box, `(async () => { __a.cast('breath'); await __a.step(4, { render: false }); })()`);
    check((await debug<number>(box, '__a.state().tidal')) > 0, 'sandbox: Tidal Breathing without a blade');
    await debug(box, `(async () => { __a.cast('breath'); await __a.step(4, { render: false }); })()`);
    for (const ult of ['sanctum', 'requiem']) {
      await debug(box, `(async () => { __a.ultimate.set('${ult}'); __a.ultimate.fill(); __a.ultimate.cast(); await __a.step(10, { render: false }); })()`);
      const answered = await debug<boolean>(box, `(() => { const u = __a.ultimate.state(); return u.cutIn.active || u.lastUltimate === '${ult}'; })()`);
      check(answered, `sandbox: ${ult} answers bare-handed`);
      await debug(box, `(async () => { __a.ultimate.skip(); await __a.step(900, { render: false }); })()`);
    }

    await box.close();

    /* ---- the Training Grounds lock nothing either ------------------------ */
    const yard = await open('play=1&training=1&debug=1&mute=1&seed=80');
    await waitForPlaying(yard, { timeout: 180_000 });
    await debug(yard, `(async () => { __a.pause(); __a.builds.unequip('weapon'); await __a.step(4); })()`);
    s = await build(yard);
    check(s.sandbox && s.family === 'runehands' && s.mastery === 20 && Object.values(s.needs).every((need) => need === null), 'Training Grounds: nothing is locked bare-handed', JSON.stringify(s.needs));
    await yard.close();

    /* ---- `?class=` picks the outfit -------------------------------------- */
    for (const [id, family, shieldOn] of [['mage', 'staff', false], ['warrior', 'longsword', true], ['ranger', 'bow', false]] as const) {
      const kit = await open(`play=1&class=${id}&debug=1&mute=1&seed=80`);
      await waitForPlaying(kit, { timeout: 180_000 });
      s = await build(kit);
      check(s.family === family && Boolean(s.equipped.offhand) === shieldOn, `?class=${id} wears the ${family} outfit`, `${s.family} ${s.equipped.offhand?.id ?? 'no off-hand'}`);
      await kit.close();
    }

    const title = await open('debug=1&mute=1');
    await title.evaluate(() => localStorage.clear());
    await openGame(title, url, 'debug=1&mute=1');
    await title.locator('#btn-begin').click({ timeout: 180_000 });
    await title.waitForTimeout(900);
    await shot(title, 'outfits');

    const all = errors.flat();
    check(all.length === 0, 'no console errors', all.slice(0, 3).join(' | '));
  } finally {
    await closeBrowser(browser);
    await preview?.stop();
  }
  process.exit(failed ? 1 : 0);
}

void main();
