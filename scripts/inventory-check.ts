/**
 * Backpack check (#58), production preview, sandbox, real keys and mouse:
 *  - keys: B opens and closes the backpack; Esc closes it; I opens the same
 *    sheet; while open, W does not move the hero
 *  - equip: a relic equips from the bag by click + Equip, by right-click and by
 *    dragging it onto its gear slot; the worn relic takes its place in the bag
 *  - use: right-clicking a Sunwell Draught restores Vitality, the stack shrinks
 *  - discard: Discard asks first (Keep keeps it), the confirmation removes it; Sort
 *  - full: a full bag (30) leaves new loot on the ground with a toast; E beside it
 *    is refused while full and takes it once there is room
 *  - save: the bag survives save + reload + Continue (save v8)
 *  - shot: docs/shots/58/backpack.jpg (tooltip open)
 *
 *   npm run inventory:check    (INVENTORY_PORT=4193, SMOKE_URL to test a deploy, INVENTORY_SHOTS=0)
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { closeBrowser, captureErrors, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

const OUT = 'docs/shots/58';
const SHOTS = process.env.INVENTORY_SHOTS !== '0';
let failed = false;
const ok = (m: string): void => console.log(`ok   ${m}`);
const fail = (m: string): void => {
  failed = true;
  console.log(`FAIL ${m}`);
};
const check = (cond: boolean, m: string, detail = ''): void => (cond ? ok(m) : fail(`${m}${detail ? ` — ${detail}` : ''}`));

interface Entry {
  uid: string;
  kind: 'gear' | 'consumable';
  name: string;
  rarity: string;
  slot?: string;
  count: number;
}
interface BagState {
  capacity: number;
  count: number;
  full: boolean;
  entries: Entry[];
  equipped: Record<string, { id: string; name: string } | null>;
  hp: number;
  maxHp: number;
  open: boolean;
  panelOpen: boolean;
  selected: string | null;
  confirming: string | null;
  ground: Array<{ id: number; name: string; x: number; z: number }>;
  prompt: string | null;
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const preview = process.env.SMOKE_URL ? null : await startPreview(Number(process.env.INVENTORY_PORT ?? 4193));
  const url = process.env.SMOKE_URL ?? preview!.url;
  const browser = await launchChromium(false);
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = captureErrors(page);
  const bag = (): Promise<BagState> => debug<BagState>(page, '__a.inventory.state()');
  const step = (n: number): Promise<unknown> => debug(page, `(async () => { await __a.step(${n}); })()`);
  const press = async (key: string): Promise<void> => {
    await page.keyboard.press(key);
    await step(2);
  };
  const cell = (uid: string): string => `#inventory-grid .bag-cell[data-uid="${uid}"]`;

  try {
    await openGame(page, url, 'play=1&sandbox=1&seed=58&debug=1&mute=1');
    await waitForPlaying(page, { timeout: 180_000 });
    await debug(page, `(async () => { __a.teleport(0, 12); __a.pause(); await __a.step(10); })()`);
    await page.mouse.move(720, 40);

    /* ---- keys -------------------------------------------------------- */
    await press('b');
    check((await bag()).open, 'B opens the backpack');
    await press('b');
    check(!(await bag()).open, 'B closes the backpack');
    await press('b');
    await press('Escape');
    let s = await bag();
    check(!s.open && !s.panelOpen, 'Esc closes the backpack');
    await press('i');
    check((await bag()).open, 'I opens the same sheet');
    const before = (await debug<{ player: { pos: { x: number; z: number } } }>(page, '__a.state()')).player.pos;
    await page.keyboard.down('w');
    await step(30);
    await page.keyboard.up('w');
    const after = (await debug<{ player: { pos: { x: number; z: number } } }>(page, '__a.state()')).player.pos;
    check(Math.hypot(after.x - before.x, after.z - before.z) < 0.01, 'world input is paused while it is open (W)', `moved ${Math.hypot(after.x - before.x, after.z - before.z).toFixed(3)} m`);
    await press('b');

    /* ---- equip ------------------------------------------------------- */
    await debug(page, `(() => { __a.inventory.autoEquip(false); __a.inventory.clear(); })()`);
    const staff = await debug<string>(page, `__a.inventory.award('legendary', 'weapon')`);
    const robe = await debug<string>(page, `__a.inventory.award('legendary', 'robe')`);
    const circlet = await debug<string>(page, `__a.inventory.award('legendary', 'circlet')`);
    await debug(page, `__a.inventory.draught(3)`);
    s = await bag();
    check(s.count === 4 && s.entries.every((e) => e.kind === 'consumable' || [staff, robe, circlet].includes(e.uid)), 'loot goes into the bag (3 relics + a draught stack)', JSON.stringify(s.entries.map((e) => e.name)));
    await press('b');
    const wornStaff = s.equipped.weapon?.id;
    await page.click(cell(staff));
    await step(1);
    check((await bag()).selected === staff, 'click selects a relic (detail card)');
    await page.click('#bag-detail [data-bag-action="equip"]');
    await step(2);
    s = await bag();
    check(s.equipped.weapon?.id === staff && s.entries.some((e) => e.uid === wornStaff), 'Equip button wears it; the old weapon returns to the bag');

    await page.click(cell(robe), { button: 'right' });
    await step(2);
    s = await bag();
    check(s.equipped.robe?.id === robe, 'right-click equips a relic');

    await page.dragAndDrop(cell(circlet), '#equipped-list [data-slot="circlet"]');
    await step(2);
    s = await bag();
    check(s.equipped.circlet?.id === circlet, 'dragging a relic onto its gear slot equips it');

    /* ---- use --------------------------------------------------------- */
    await debug(page, `__a.inventory.hurt(10)`);
    const draught = s.entries.find((e) => e.kind === 'consumable')!;
    await page.click(cell(draught.uid), { button: 'right' });
    await step(2);
    s = await bag();
    const left = s.entries.find((e) => e.uid === draught.uid)?.count ?? 0;
    check(s.hp > 10 && left === draught.count - 1, 'right-click drinks a Sunwell Draught (Vitality restored, stack shrinks)', `hp ${s.hp}, stack ${left}`);

    /* ---- discard + sort ---------------------------------------------- */
    const victim = s.entries.find((e) => e.kind === 'gear')!;
    await page.click(cell(victim.uid));
    await page.click('#bag-detail [data-bag-action="discard"]');
    await step(1);
    s = await bag();
    check(s.confirming === victim.uid && (await page.isVisible('#bag-detail .bag-confirm')), 'Discard asks for confirmation first');
    await page.click('#bag-detail [data-bag-action="keep"]');
    await step(1);
    check((await bag()).entries.some((e) => e.uid === victim.uid), 'Keep cancels the discard');
    await page.click('#bag-detail [data-bag-action="discard"]');
    await page.click('#bag-detail [data-bag-action="confirm-discard"]');
    await step(2);
    check(!(await bag()).entries.some((e) => e.uid === victim.uid), 'confirming discards the relic');
    await debug(page, `(() => { __a.inventory.award('rare', 'charm'); __a.inventory.draught(1); __a.inventory.award('epic', 'weapon'); })()`);
    await page.click('#btn-bag-sort');
    await step(2);
    s = await bag();
    const kinds = s.entries.map((e) => e.kind);
    const order = ['weapon', 'offhand', 'robe', 'circlet', 'charm'];
    const gearSlots = s.entries.filter((e) => e.kind === 'gear').map((e) => order.indexOf(e.slot!));
    check(kinds.lastIndexOf('gear') < kinds.indexOf('consumable') && gearSlots.every((v, i) => i === 0 || v >= gearSlots[i - 1]), 'Sort puts relics first by slot, draughts merged after', kinds.join(','));
    await press('b');

    /* ---- full bag ---------------------------------------------------- */
    await debug(page, `__a.inventory.fill()`);
    s = await bag();
    check(s.full && s.count === s.capacity && s.capacity === 30, `the bag holds ${s.capacity}`);
    const lost = await debug<string>(page, `__a.inventory.award('rare', 'charm')`);
    await step(3);
    s = await bag();
    const toast = await page.$$eval('.toast .toast-eyebrow', (els) => els.map((el) => el.textContent ?? ''));
    check(s.ground.length === 1 && !s.entries.some((e) => e.uid === lost) && toast.includes('BACKPACK FULL'), 'a full bag leaves the loot on the ground with a toast', `ground ${s.ground.length}, toasts ${toast.join('|')}`);
    check(Boolean(s.prompt?.startsWith('Take ')), 'standing beside it offers "Take …" (Interact)', String(s.prompt));
    await press('g');
    s = await bag();
    check(s.ground.length === 1 && s.count === 30, 'interact (G) is refused while the bag is full');
    await debug(page, `__a.inventory.discard(__a.inventory.state().entries[0].uid)`);
    await press('g');
    s = await bag();
    check(s.ground.length === 0 && s.entries.some((e) => e.uid === lost) && s.full, 'interact (G) takes it once there is room');

    /* ---- save + reload + Continue ------------------------------------ */
    await debug(page, `(() => {
      __a.inventory.clear();
      __a.inventory.award('legendary', 'weapon'); __a.inventory.award('epic', 'robe'); __a.inventory.award('rare', 'circlet');
      __a.inventory.award('epic', 'charm'); __a.inventory.award('common', 'weapon'); __a.inventory.award('rare', 'robe');
      __a.inventory.award('legendary', 'charm'); __a.inventory.award('common', 'circlet');
      __a.inventory.draught(7);
      __a.save();
    })()`);
    const saved = (await bag()).entries.map((e) => `${e.uid}:${e.name}:${e.count}`);
    const raw = await page.evaluate(() => JSON.parse(localStorage.getItem('aurelith.save.v1') ?? '{}') as { version: number; bag?: unknown[] });
    check((raw.version ?? 0) >= 8 && Array.isArray(raw.bag) && raw.bag.length === saved.length, 'the save is v8+ with a bag', `v${raw.version}`);
    await openGame(page, url, 'debug=1&mute=1');
    await page.waitForSelector('#btn-continue', { state: 'visible', timeout: 60_000 });
    await page.click('#btn-continue');
    await waitForPlaying(page, { timeout: 180_000 });
    // #290: the wind scale, thrown away with the rest, lies in the bag again with the next journey.
    const all = (await bag()).entries;
    check(all.filter((e) => e.uid === 'wind-scale').length === 1, 'the wind scale is back, once');
    const restored = all.filter((e) => e.uid !== 'wind-scale').map((e) => `${e.kind === 'gear' ? e.uid : 'stack'}:${e.name}:${e.count}`);
    const expected = saved.map((line) => (line.startsWith('stack-') ? `stack:${line.split(':').slice(1).join(':')}` : line));
    check(JSON.stringify(restored) === JSON.stringify(expected), `the bag survives save + reload + Continue (${restored.length} entries)`, `${restored.join(',')} vs ${expected.join(',')}`);

    /* ---- shot -------------------------------------------------------- */
    await debug(page, `(async () => { __a.pause(); await __a.step(30); })()`);
    await page.mouse.move(720, 40);
    await press('b');
    await step(20);
    const first = (await bag()).entries[0];
    await page.hover(cell(first.uid));
    await step(2);
    if (SHOTS) {
      await sharp(await page.screenshot({ type: 'png' })).resize(1280).jpeg({ quality: 70, mozjpeg: true }).toFile(`${OUT}/backpack.jpg`);
      ok(`shot → ${OUT}/backpack.jpg`);
    }
    await press('Escape');

    const real = errors.filter((e) => !/favicon|net::ERR/.test(e));
    check(real.length === 0, 'no console errors', real.slice(0, 5).join(' | '));
  } catch (error) {
    fail(String(error));
    if (errors.length) console.log(errors.slice(0, 5).join('\n'));
  } finally {
    await closeBrowser(browser);
    await preview?.stop();
  }
  console.log(failed ? 'inventory:check FAILED' : 'inventory:check PASS');
  process.exit(failed ? 1 : 0);
}

void main();
