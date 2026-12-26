/**
 * Builds check (#80, #85), production preview, real keys and clicks:
 *  - a v9 save written to localStorage loads through Continue with nothing lost
 *  - the start screen offers eight weapons (every journey carries a bow; it has only its shot); `?weapon=`, `?class=` and `__a.start` pick one
 *  - no class wording in the title, start screen, HUD, journal, Training panel, loadout or backpack
 *  - landed hits earn mastery, a one-school robe focuses, each family keeps its arts
 *  - H swaps two builds, but not within 5 s of a fight; a full bag refuses two hands
 *  - the held weapon decides the arts in a journey, the sandbox and the Training Grounds: a staff
 *    refuses blade arts and a katana spells (slot and cast), while the sandbox attunes every element
 *  - every weapon but the bow takes up a bar of usable arts; the bow shows only its shot and the evade
 *  - a two-handed weapon puts the off-hand back in the bag
 *  - shots at 1280×800 and 390×844 → docs/shots/85/
 *
 *   npm run builds:check    (BUILDS_PORT=4194, SMOKE_URL to test a deploy, BUILDS_SHOTS=0, BUILDS_ONLY=save,sandbox,start,shots)
 */
import { defaultLoadout } from '../src/game/loadout';
import { mkdirSync } from 'node:fs';
import type { Page } from '@playwright/test';
import sharp from 'sharp';
import { ART_REQUIREMENT, weaponAllows } from '../src/game/builds';
import type { SpellId } from '../src/game/types';
import { acceptLeavePrompts, closeBrowser, captureErrors, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

const OUT = 'docs/shots/85';
const FAMILIES = ['katana', 'longsword', 'twinblades', 'greataxe', 'spear', 'staff', 'wand', 'runehands', 'bow'];
const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };
const only = process.env.BUILDS_ONLY?.split(',');
const want = (name: string): boolean => !only || only.includes(name);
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
  loadout: Array<string | null>;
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
  // The harness's perf readout would cover the screen it is showing.
  await page.addStyleTag({ content: '#aurelith-perf { display: none !important; }' });
  await page.waitForTimeout(1500);
  await sharp(await page.screenshot({ type: 'png' })).jpeg({ quality: 80, mozjpeg: true }).toFile(`${OUT}/${name}.jpg`);
}

/** Every player-facing word on screen right now that names a class. */
const classWords = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const titles = [...document.querySelectorAll<HTMLElement>('[title]')].filter((el) => el.offsetParent !== null).map((el) => el.title);
    return `${document.body.innerText}\n${titles.join('\n')}`.match(/.{0,30}(dawnsworn|sunblade|veilrunner|\bclass(es)?\b).{0,30}/gi) ?? [];
  });
const noClassWords = async (page: Page, where: string): Promise<void> => {
  const found = await classWords(page);
  check(found.length === 0, `no class wording: ${where}`, found.join(', '));
};
const casts = (page: Page, art: string): Promise<boolean> => debug<boolean>(page, `(async () => { const ok = __a.cast('${art}'); await __a.step(4, { render: false }); return ok; })()`);
const openLoadout = async (page: Page): Promise<void> => {
  await press(page, 'k');
  await page.locator('[data-skills-tab="loadout"]').click();
  await step(page, 2);
};

/** A v9 Dawnsworn: staff slot, no schools, Moonfang kindled and slotted on Z, Hollow Purple (an Ultimate since #107) on R. */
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
    skills: ['ember', 'lance', 'moonfang'],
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
    loadout: ['starfall', 'zoltraak', 'purple', 'rasengan', 'moonfang', 'thunder', 'nova', 'ward', 'mend', 'breath'],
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
    if (want('save')) {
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
    check(s.bag.some((it) => it.id === 'spare-longsword'), 'v9 save: a spare blade is packed for the kindled Moonfang');
    check(s.needs.starfall === null && s.needs.nova === null && s.needs.purple !== null, 'v9 save: the raiment keeps its kindled spells; unkindled ones add no school', JSON.stringify(s.needs));
    check(s.shrinesLit.verdant === true && !s.shrinesLit.tide, 'v9 save: the lit Halo Stone stays lit', JSON.stringify(s.shrinesLit));
    check(OLD_SAVE.loadout.every((art, i) => (art === 'purple' ? s.loadout[i] !== null && s.loadout[i] !== 'purple' : s.loadout[i] === (art === 'ward' ? 'cloister' : art))), 'v9 save: the loadout keeps its keys, and the one that held Hollow Purple takes the next skill', s.loadout.join(','));
    const draughts = await debug<number>(page, `__a.inventory.state().entries.reduce((n, e) => n + (e.kind === 'consumable' ? e.count : 0), 0)`);
    check(draughts === 2, 'v9 save: the draughts survive', String(draughts));

    /* ---- refusals ------------------------------------------------------- */
    await press(page, 'z');
    let slot = await slotTitle(page, 'moonfang');
    check(!(await armed(page)) && slot.locked && slot.title.includes('Needs a blade'), 'a staff refuses Moonfang and the slot says why', slot.title);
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
    // #85: a weapon never held before brings its own bar.
    const own = (await build(page)).loadout.join(',');
    check(own === defaultLoadout('longsword').join(','), 'with a longsword the bar changes to its own', own);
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
    await debug(page, `(async () => { __a.builds.equip('${sword}'); __a.loadout.set(0, 'moonfang'); await __a.step(2); })()`);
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

    await press(page, 'k');
    await page.locator('[data-skills-tab="loadout"]').click();
    await step(page, 2);
    await page.locator('.lo-other summary').click();
    const text = await page.locator('#loadout-body').innerText();
    check(/needs another weapon/i.test(text) && /take up a blade/i.test(text), 'the Loadout tab folds away what needs another weapon, grouped', text.replace(/\n/g, ' ').slice(0, 300));
    await page.close();
    }

    if (want('sandbox')) {
    /* ---- the sandbox gives everything; the weapon still decides ----------- */
    const box = await open('play=1&sandbox=1&debug=1&mute=1&seed=80');
    await waitForPlaying(box, { timeout: 180_000 });
    await debug(box, `(async () => { __a.teleport(0, 12); __a.pause(); await __a.step(10); })()`);
    await press(box, 'b');
    await box.locator('#equipped-list [data-wield="runehands"]').click();
    await step(box, 4);
    let s = await build(box);
    check(s.family === 'runehands' && s.equipped.weapon === null, 'backpack weapon row: bare hands in one click', s.family);
    await box.locator('.armoury summary').click();
    await box.locator('[data-armoury="robe:light:none"]').click();
    await step(box, 4);
    s = await build(box);
    check(s.attunement.length === 0 && s.needs.rasengan === null, 'sandbox: elements do not limit a bare robe', JSON.stringify(s.needs));
    await noClassWords(box, 'backpack');
    await press(box, 'Escape');
    await noClassWords(box, 'HUD');
    await press(box, 'j');
    await noClassWords(box, 'journal');
    await press(box, 'Escape');

    const arts = Object.keys(s.cooldowns).filter((a) => !['bolt', 'step', 'sanctum', 'requiem'].includes(a));
    const blades = arts.filter((a) => ART_REQUIREMENT[a as SpellId].kind === 'blade');
    const spells = arts.filter((a) => !blades.includes(a));
    // #83: the katana has its own; the longsword's skills are refused like a spell.
    const known = arts.filter((a) => weaponAllows(a as SpellId, 'katana'));
    const unknown = arts.filter((a) => !known.includes(a));
    // A staff: the blade arts can neither be slotted nor cast.
    await openLoadout(box);
    await box.locator('#loadout-body [data-wield="staff"]').click();
    await step(box, 4);
    check((await build(box)).family === 'staff', 'Loadout tab weapon row: a staff in one click');
    check((await box.locator('[data-loadout-art="cleave"], [data-loadout-art="breath"]').count()) === 0, 'staff: no blade art is offered in the Loadout tab');
    await noClassWords(box, 'loadout');
    await press(box, 'Escape');
    await debug(box, `(async () => { __a.spawnEnemy('golem', __a.state().player.pos.x, __a.state().player.pos.z - 6); await __a.step(20, { render: false }); })()`);
    const wrong: string[] = [];
    for (const art of blades) {
      await debug(box, `(__a.loadout.set(0, '${art}'), __a.loadout.set(7, '${art}'))`);
      if ((await build(box)).loadout.includes(art)) wrong.push(`${art} slotted`);
      if (await casts(box, art)) wrong.push(`${art} cast`);
    }
    check(!(await debug<boolean>(box, '__a.castTidal(0)')), 'staff: no water form either');
    for (const art of spells) if (!(await casts(box, art))) wrong.push(`${art} refused`);
    check(wrong.length === 0, `staff: ${blades.length} blade arts refused, ${spells.length} spells cast`, wrong.join(', '));
    await debug(box, `(async () => { await __a.step(600, { render: false }); __a.builds.wield('katana'); await __a.step(4); })()`);
    wrong.length = 0;
    for (const art of unknown) {
      await debug(box, `(__a.loadout.set(0, '${art}'), __a.loadout.set(7, '${art}'))`);
      if ((await build(box)).loadout.includes(art)) wrong.push(`${art} slotted`);
      if (await casts(box, art)) wrong.push(`${art} cast`);
    }
    for (const art of known) {
      if (!(await casts(box, art))) wrong.push(`${art} refused`);
      await debug(box, `(async () => { if (__a.state().tidal > 0) __a.cast('breath'); await __a.step(150, { render: false }); })()`);
    }
    check(wrong.length === 0, `katana: ${unknown.length} spells and skills of other weapons refused, ${known.length} of its own cast`, wrong.join(', '));
    s = await build(box);
    check(s.mastery === 20, 'sandbox: mastery counts as full', String(s.mastery));
    for (const [ult, hand, other] of [['sanctum', 'staff', 'katana'], ['requiem', 'katana', 'staff']]) {
      const refused = await debug<boolean>(box, `(__a.builds.wield('${other}'), !__a.ultimate.set('${ult}') && __a.ultimate.state().ultimate !== '${ult}')`);
      await debug(box, `(async () => { __a.builds.wield('${hand}'); __a.ultimate.set('${ult}'); __a.ultimate.fill(); __a.ultimate.cast(); await __a.step(10, { render: false }); })()`);
      const answered = await debug<boolean>(box, `(() => { const u = __a.ultimate.state(); return u.lastUltimate === '${ult}'; })()`);
      check(refused && answered, `${ult} answers the ${hand} and not the ${other}`);
      await debug(box, `(async () => { await __a.step(900, { render: false }); })()`);
    }
    await box.close();

    /* ---- the Training Grounds: every weapon takes up usable arts --------- */
    const yard = await open('play=1&training=1&debug=1&mute=1&seed=80');
    await waitForPlaying(yard, { timeout: 180_000 });
    await debug(yard, `(async () => { __a.pause(); await __a.step(4); })()`);
    await noClassWords(yard, 'Training panel');
    const bare: string[] = [];
    for (const family of FAMILIES) {
      await yard.locator(`.tp-weapon[data-weapon="${family}"]`).click();
      await step(yard, 4);
      s = await build(yard);
      const held = s.loadout.filter((art) => art !== null);
      const bad = held.filter((art) => s.needs[art!] !== null);
      const chips = await yard.$$eval('.spell-slot[data-slot]', (els) => els.map((el) => (el as HTMLElement).dataset.spell || null));
      if (s.family !== family || (family === 'bow' ? held.length !== 0 : held.length < (family === 'greataxe' ? 3 : 4)) || bad.length || chips.join() !== s.loadout.join()) bare.push(`${family} (${s.family}): ${s.loadout.join(',')} · unusable ${bad.join(',')}`);
      for (const art of held) if (!(await casts(yard, art!))) bare.push(`${family}: ${art} did not cast`);
      await debug(yard, `(async () => { if (__a.state().tidal > 0) __a.cast('breath'); __a.training.reset(); await __a.step(60, { render: false }); })()`);
    }
    check(bare.length === 0, `Training Grounds: all ${FAMILIES.length} weapons take up usable arts on their keys`, bare.join(' | '));
    // A key the player left empty.
    await debug(yard, `(__a.builds.wield('greataxe'), __a.loadout.set(3, null))`);
    await step(yard, 2);
    await press(yard, 'f');
    check((await build(yard)).loadout[3] === null, 'an empty slot stays empty and its key does nothing');

    /* ---- the bow: its shot, and nothing else ----------------------------- */
    await debug(yard, `__a.builds.wield('bow')`);
    await step(yard, 4);
    const bowArts: string[] = [];
    for (const art of Object.keys((await build(yard)).cooldowns)) {
      if (art !== 'bolt' && art !== 'step' && (await casts(yard, art))) bowArts.push(art);
    }
    check(bowArts.length === 0, 'bow: no skill, buff or ultimate casts', bowArts.join(', '));
    // The shot needs something to shoot at.
    await debug(yard, `(async () => { __a.training.spawn('sentinel', __a.state().player.pos.x, __a.state().player.pos.z - 8); await __a.step(4); })()`);
    check(await casts(yard, 'bolt'), 'bow: the basic shot looses');
    const shown = await yard.$$eval('.hotbar-wrap .spell-slot', (els) => els.filter((el) => el.getClientRects().length > 0).map((el) => (el as HTMLElement).dataset.spell ?? el.id));
    check(shown.join() === 'bolt,btn-dash', 'bow: the HUD shows the basic attack and the evade', shown.join());
    await openLoadout(yard);
    const page85 = await yard.locator('#loadout-body').innerText();
    check(/only its shot/i.test(page85) && (await yard.locator('#loadout-body [data-loadout-slot], #loadout-body [data-loadout-art]').count()) === 0, 'bow: the Loadout tab says so, with no empty rows', page85.replace(/\n/g, ' '));
    await press(yard, 'Escape');
    await yard.close();
    }

    if (want('start')) {
    /* ---- `?weapon=` and `?class=` --------------------------------------- */
    for (const [query, family, shieldOn] of [['class=mage', 'staff', false], ['class=warrior', 'longsword', true], ['class=ranger', 'bow', false], ['weapon=katana', 'katana', false]] as const) {
      const kit = await open(`play=1&${query}&debug=1&mute=1&seed=80`);
      await waitForPlaying(kit, { timeout: 180_000 });
      const s = await build(kit);
      check(s.family === family && Boolean(s.equipped.offhand) === shieldOn, `?${query} takes up the ${family}`, `${s.family} ${s.equipped.offhand?.id ?? 'no off-hand'}`);
      if (query === 'weapon=katana') {
        await debug(kit, `(async () => { __a.start({ classId: 'ranger' }); await __a.step(2); })()`);
        check((await build(kit)).family === 'bow', '__a.start({ classId }) still works');
        await debug(kit, `(async () => { __a.start({ weapon: 'spear' }); await __a.step(2); })()`);
        check((await build(kit)).family === 'spear', '__a.start({ weapon })');
      }
      await kit.close();
    }

    const title = await open('debug=1&mute=1');
    await title.evaluate(() => localStorage.clear());
    await openGame(title, url, 'debug=1&mute=1');
    await noClassWords(title, 'title');
    await title.locator('#btn-begin').click({ timeout: 180_000 });
    await title.waitForTimeout(900);
    const offered = await title.$$eval('.weapon-card', (els) => els.map((el) => (el as HTMLElement).dataset.weapon));
    check(offered.join() === FAMILIES.filter((f) => f !== 'bow').join(), 'the start screen offers eight weapons, not the bow', offered.join());
    await noClassWords(title, 'start screen');
    await title.locator('.weapon-card[data-weapon="greataxe"]').click();
    await title.locator('#class-begin').click();
    await waitForPlaying(title, { timeout: 180_000 });
    const s = await build(title);
    check(s.family === 'greataxe' && !s.sandbox && s.equipped.weapon?.rarity === 'common' && s.loadout[0] === 'sunrend', 'a journey starts with a common greataxe and its arts', `${s.family} ${s.equipped.weapon?.rarity} ${s.loadout.join(',')}`);
    const bows = s.bag.filter((it) => it.family === 'bow');
    check(bows.length === 1 && bows[0].rarity === 'common', 'the journey carries a common bow in the backpack', JSON.stringify(bows));
    await title.close();
    }

    if (want('shots') && SHOTS) {
      for (const [tag, viewport] of [['desktop', DESKTOP], ['phone', PHONE]] as const) {
        const view = await open('debug=1&mute=1&seed=80');
        await view.setViewportSize(viewport);
        await view.evaluate(() => localStorage.clear());
        await openGame(view, url, 'debug=1&mute=1&seed=80');
        await view.locator('#btn-begin').click({ timeout: 180_000 });
        await view.waitForTimeout(900);
        await shot(view, `start-${tag}`);
        await openGame(view, url, 'play=1&sandbox=1&debug=1&mute=1&seed=80');
        await waitForPlaying(view, { timeout: 180_000 });
        await debug(view, `(async () => { __a.teleport(0, 12); __a.pause(); await __a.step(20); })()`);
        await openLoadout(view);
        for (const family of ['staff', 'katana', 'bow']) {
          await view.locator(`#loadout-body [data-wield="${family}"]`).click();
          await step(view, 4);
          await shot(view, `loadout-${family}-${tag}`);
        }
        await press(view, 'Escape');
        await shot(view, `hud-bow-${tag}`);
        await debug(view, `__a.builds.wield('longsword')`);
        await press(view, 'b');
        await view.locator('.armoury summary').click();
        await shot(view, `backpack-${tag}`);
        await view.close();
      }
    }

    const all = errors.flat();
    check(all.length === 0, 'no console errors', all.slice(0, 3).join(' | '));
  } finally {
    await closeBrowser(browser);
    await preview?.stop();
  }
  process.exit(failed ? 1 : 0);
}

void main();
