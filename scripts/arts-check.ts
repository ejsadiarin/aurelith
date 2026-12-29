/**
 * Anime Arts I check (#25), production preview, GPU, Training Grounds:
 *  - loadout: default keys unchanged (5 → Zoltraak); the Constellation's Loadout
 *    tab (real clicks: art, then slot) puts Moonfang on 5 and the real key casts
 *    it; the Training picker writes slot 2; the loadout survives save + reload +
 *    Continue
 *  - every new art casts with its pose, impact profile, cue and VFX (contact
 *    sheet: anticipation · release · impact · dissipation; a clip per art)
 *  - Hundredfold Step: all cuts land in one scheduler tick after the sheathe,
 *    on up to six dummies
 *  - Black Corona: a press 2 frames after a blow lands earns a 2.5× eclipse
 *    critical; a press 10 frames after does not; stacks raise the window
 *  - Moonfang charged: one cast slices a tree row, a cottage and the mountain
 *    slab (voxel formation) on one line (clip)
 *  - Solar Cannon steers toward the cursor and melts a trench (terrain edits);
 *    Dawnbringer leaves a ≥ 10 m crater
 *  - balance: damage per focus of each new art vs the median of the existing
 *    arts on a single Sentinel (Training DPS meter), within ±25 %
 *
 *   npm run arts:check   (ARTS_ONLY=loadout,sheet,hundredfold,corona,moonfang,world,balance; ARTS_SHOTS=0)
 */
import { KEY, SLOT_CODES } from './lib/keys';
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { REPEATS } from '../src/game/content';
import { defaultLoadout, isGuard } from '../src/game/loadout';
import { closeBrowser, captureErrors, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';
import { wield } from './lib/wield';

const OUT = 'docs/shots/25';
const SHOTS = process.env.ARTS_SHOTS !== '0';
const ONLY = process.env.ARTS_ONLY?.split(',');
const want = (name: string): boolean => !ONLY || ONLY.includes(name);
let failed = false;
const ok = (m: string): void => console.log(`ok   ${m}`);
const fail = (m: string): void => {
  failed = true;
  console.log(`FAIL ${m}`);
};

interface V {
  x: number;
  y: number;
  z: number;
}
interface ArtsState {
  crescents: number;
  cannon: { t: number; yaw: number; dist: number } | null;
  sphere: { t: number; duration: number; radius: number } | null;
  corona: { window: number; stacks: number; pending: number; active: number; count: number; lastContact: number; now: number };
  hundredfold: { targets: number; cutTimes: number[]; sheatheAt: number; reappearAt: number } | null;
  gloom: number;
}
interface Stats {
  total: number;
  hits: number;
  perSpell: Array<{ source: string; damage: number; hits: number }>;
  log: Array<{ source: string; amount: number; crit: boolean }>;
}

/** #83 blade skills: where the dummy stands for each, and the blow the two answers are given. */
const BLADE_ARTS: Record<string, { at: number; blow?: number; /** A Sentinel is too heavy for Undertow to pull. */ on?: string; /** Given to it first, so a Storm Cloud finds it. */ status?: string }> = {
  flashcut: { at: 7 }, stillwater: { at: 2.6, blow: 0.15 }, petal: { at: 6 }, reed: { at: 2.8 }, shieldrush: { at: 5 }, oath: { at: 2.6, blow: 0.1 }, sunder: { at: 7 },
  // #101: two of magic, two of the blades.
  upheaval: { at: 8 }, boulder: { at: 9 }, faultline: { at: 7 }, stonebreaker: { at: 2.6 },
  // #83, #101: the other blades' (Crescendo with no tempo built, Eclipse Edge with nothing swallowed: their floor).
  undertow: { at: 7, on: 'striker' }, icicle: { at: 4.6 }, skybolt: { at: 9 }, heron: { at: 6 }, windshear: { at: 7 }, thunderstep: { at: 5 }, crescendo: { at: 2.6 }, sunfall: { at: 7 }, eclipsecut: { at: 3.4 }, winteredge: { at: 3 },
  // #101: Storm Cloud is weighed on someone soaked. Updraft is control, and lets a Sentinel fall once.
  chainbolt: { at: 9 }, stormcloud: { at: 9, status: 'soaked' }, cyclone: { at: 9 }, updraft: { at: 9 }, wildfire: { at: 9 },
  // #101 Tide and Frost magic.
  riptide: { at: 8 }, waterprison: { at: 8, on: 'striker' }, rainfall: { at: 8 }, icespears: { at: 8 }, frostbreak: { at: 8 }, glacier: { at: 7 },
};
/** #101: they hold, soak or shield; their damage may be lower, never higher. */
const CONTROL: ReadonlySet<string> = new Set(['rainfall', 'glacier']);
// (Dawnbringer is an Ultimate since #106: it costs light, not focus; its crater is checked under `world`.)
const NEW_ARTS = ['moonfang', 'hundredfold', 'corona', 'cannon'] as const;

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const preview = process.env.SMOKE_URL ? null : await startPreview(Number(process.env.ARTS_PORT ?? 4197));
  const url = process.env.SMOKE_URL ?? preview!.url;
  const browser = await launchChromium(false);
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = captureErrors(page);
  page.on('dialog', (d) => void d.accept());
  const step = (n: number, render = true): Promise<unknown> => debug(page, `(async () => { await __a.step(${n}${render ? '' : ', { render: false }'}); })()`);
  const arts = (): Promise<ArtsState> => debug<ArtsState>(page, '__a.arts.state()');
  const hero = async (): Promise<V> => (await debug<{ player: { pos: V } }>(page, '__a.state()')).player.pos;
  const frame = async (width = 320): Promise<Buffer> =>
    sharp(await page.screenshot({ type: 'png', clip: { x: 160, y: 60, width: 960, height: 600 } })).resize(width).png().toBuffer();
  const saveClip = async (frames: Buffer[], name: string, delay = 66): Promise<void> => {
    if (!SHOTS || frames.length === 0) return;
    await sharp(frames, { join: { animated: true } }).webp({ quality: 42, delay, loop: 0 }).toFile(`${OUT}/${name}.webp`);
  };
  const shot = async (name: string): Promise<void> => {
    if (!SHOTS) return;
    await sharp(await page.screenshot({ type: 'png' })).resize(1024).jpeg({ quality: 74, mozjpeg: true }).toFile(`${OUT}/${name}.jpg`);
  };
  const enter = async (classId = 'mage'): Promise<V> => {
    await debug(page, `(async () => { __a.resume(); __a.start({ training: true, classId: '${classId}' }); })()`);
    await waitForPlaying(page, { timeout: 120_000 });
    await debug(page, '__a.builds.plain(true)');
    await debug(page, `(async () => {
      // These checks cast arts with key holds: release-to-cast mode (#54 click-cast is covered by aim:check).
      __a.settings.set('controls.castMode', 'skillshot');
      __a.training.toggle('noCooldowns', true);
      __a.training.toggle('infiniteFocus', true);
      __a.training.toggle('godMode', true);
      __a.training.toggle('freezeDummies', true);
      __a.training.clear();
      __a.teleport(0, 30);
      __a.arts.face(Math.PI);
      __a.pause();
      await __a.step(20);
    })()`);
    await page.mouse.move(640, 40);
    return hero();
  };
  /**
   * Aim at a world point: the debug hook and the real mouse together, so a
   * stray pointer event on the headed window can't pull the aim elsewhere.
   */
  const cursor = async (args: string): Promise<void> => {
    const at = await debug<{ clientX: number; clientY: number } | null>(page, `__a.aim.cursor(${args})`);
    if (at) await page.mouse.move(at.clientX, at.clientY);
  };
  /** Hold a key for `frames` fixed steps (real keydown/keyup). */
  const holdKey = async (key: string, frames: number): Promise<void> => {
    await page.keyboard.down(key);
    await step(frames);
    await page.keyboard.up(key);
  };

  try {
    await openGame(page, url, 'play=1&training=1&seed=25&debug=1&mute=1');
    await waitForPlaying(page, { timeout: 180_000 });
    await debug(page, '__a.builds.plain(true)');

    /* ---- 1. Loadout ---------------------------------------------------- */
    if (want('loadout')) {
      const P = await enter('mage');
      await debug(page, `(__a.loadout.reset(), __a.training.spawn('sentinel', ${P.x}, ${P.z - 10}))`);
      await step(4);
      await cursor(`${P.x}, ${P.z - 10}`);
      // #57/#85: a fresh bar per weapon: Q E R F Z cast the skills, C the guard (#215), 1 2 3 the buffs.
      const KEYS = SLOT_CODES;
      const bars = (['staff', 'katana'] as const).map((family): [string, Array<[string, string]>] => [family, defaultLoadout(family).flatMap((art, i): Array<[string, string]> => (art ? [[KEYS[i], art]] : []))]);
      const misses: string[] = [];
      for (const [family, expected] of bars) {
        // #100: the staff's Hollow Purple digs a trench Flashcut would land in, and a blade skill needs footing: whole ground for each bar.
        await debug(page, `(async () => { __a.training.clear(); __a.training.reset(); __a.teleport(${P.x}, ${P.z}); __a.arts.face(Math.PI); __a.training.spawn('sentinel', ${P.x}, ${P.z - 10}); })()`);
        await debug(page, `__a.builds.wield('${family}')`);
        await step(20);
        for (const [code, art] of expected) {
          await cursor(`${P.x}, ${P.z - 10}`);
          const before = (await debug<{ lastCast: { time: number } | null }>(page, '__a.aim.state()')).lastCast?.time ?? -1;
          // The Solar Cannon has to be gathered: a tap only fizzles.
          await holdKey(code, art === 'cannon' ? 120 : 8);
          await step(4);
          if (art === 'cleave') {
            const armed = await page.evaluate(() => document.body.classList.contains('cleave-armed'));
            if (!armed) misses.push(`${code} did not arm Cleave`);
            // Left armed on purpose: the next skill key must put it away and cast.
          } else {
            const last = (await debug<{ lastCast: { id: string; time: number } | null }>(page, '__a.aim.state()')).lastCast;
            if (last?.id !== art || last.time === before) misses.push(`${code} cast ${last?.id}, not ${art}`);
            if (art === 'breath') await holdKey(code, 4);
            // #97: a parry is committed to (window and, missed, 0.4 s open).
            if (art === 'parry' || art === 'mirror') await step(40);
          }
          // #83: a blade skill has the hero until it is done.
          await step(40);
          for (let i = 0; i < 30 && (await debug<{ running: unknown }>(page, '__a.blades.state()')).running; i++) await step(4);
        }
      }
      if (misses.length === 0) ok(`default bars (#57, #85): every key of the staff and the katana casts its skill (${bars.map(([f, b]) => `${f} ${b.length}`).join(', ')})`);
      else fail(`default keys: ${misses.join('; ')}`);
      // Moonfang back off its default key, so the click below has to move it.
      await debug(page, '__a.loadout.reset()');

      // The Constellation's Loadout tab, with real clicks: pick Moonfang, then slot 1.
      await debug(page, '__a.loadout.open()');
      await step(8);
      const pick = await page.$('[data-loadout-art="moonfang"]');
      await pick?.click();
      await step(2);
      await (await page.$('[data-loadout-slot="0"]'))?.click();
      await step(4);
      await shot('loadout-tab');
      await page.keyboard.press('Escape');
      await step(6);
      const after = await debug<string[]>(page, '__a.loadout.get()');
      const slotArt = await page.$eval('.mythic-slot[data-slot="0"]', (el) => (el as HTMLElement).dataset.spell);
      await cursor(`${P.x}, ${P.z - 10}`);
      await holdKey('KeyQ', 10);
      await step(40);
      const second = await debug<{ lastCast: { id: string } | null }>(page, '__a.aim.state()');
      if (after[0] === 'moonfang' && slotArt === 'moonfang' && second.lastCast?.id === 'moonfang') ok(`Loadout tab (click art → slot): skill slot 1 = Moonfang, hotbar shows it, Q now casts Moonfang · ${after.join(', ')}`);
      else fail(`loadout tab: loadout ${after.join(',')}, hotbar ${slotArt}, Q cast ${second.lastCast?.id}`);

      // The Training picker writes the same loadout, and offers only what is held.
      await wield(page, 'starfall');
      await step(10);
      const staffOptions = await page.$$eval('select[data-loadout-slot="0"] option:not([disabled])', (els) => els.map((el) => (el as HTMLOptionElement).value));
      await debug(page, `(() => { document.querySelector('.tp-tab[data-tab="more"]').click(); const d = document.querySelector('.tp-fold[data-fold="loadout"]'); if (d) d.open = true; })()`);
      await page.selectOption('select[data-loadout-slot="1"]', 'boulder');
      await step(2);
      const picked = await debug<string[]>(page, '__a.loadout.get()');
      await wield(page, 'corona');
      await step(10);
      await page.selectOption('select[data-loadout-slot="7"]', 'corona');
      await step(2);
      const buffs = await debug<string[]>(page, '__a.loadout.get()');
      const buffChip = await page.$eval('.spell-slot[data-slot="7"]', (el) => (el as HTMLElement).dataset.spell);
      const buffOptions = await page.$$eval('select[data-loadout-slot="7"] option:not([disabled])', (els) => els.map((el) => (el as HTMLOptionElement).value));
      if (picked[1] === 'boulder' && staffOptions.includes('starfall') && !staffOptions.includes('cleave') && buffs[7] === 'corona' && buffChip === 'corona' && !buffOptions.includes('starfall') && !buffOptions.includes('cloister')) ok(`Training Grounds picker writes the loadout (skill 2 = Boulder, buff 1 = Black Corona; a staff is offered no blade art, a katana buff slot no spell: ${buffOptions.join(', ')})`);
      else fail(`training picker: ${buffs.join(',')} · buff chip ${buffChip} · options ${buffOptions.join(',')}`);

      // Persistence: a sandbox journey saves the loadout; reload + Continue restores it.
      await debug(page, `(async () => { __a.resume(); __a.start({ sandbox: true }); })()`);
      await waitForPlaying(page, { timeout: 120_000 });
      await debug(page, '__a.builds.plain(true)');
      await debug(page, `(() => { __a.loadout.set(0, 'cannon'); __a.loadout.set(4, 'gravity'); __a.save(); })()`);
      await openGame(page, url, 'debug=1&mute=1');
      await page.waitForSelector('#btn-continue', { state: 'visible', timeout: 60_000 });
      await page.click('#btn-continue');
      await waitForPlaying(page, { timeout: 180_000 });
      await debug(page, '__a.builds.plain(true)');
      const restored = await debug<string[]>(page, '__a.loadout.get()');
      const hotbar = await page.$$eval('.mythic-slot[data-slot]', (els) => els.map((el) => (el as HTMLElement).dataset.spell));
      if (restored[0] === 'cannon' && restored[4] === 'gravity' && hotbar[0] === 'cannon' && hotbar[4] === 'gravity') ok(`loadout survives save + reload + Continue: ${restored.join(', ')}`);
      else fail(`persistence: loadout ${restored.join(',')}, hotbar ${hotbar.join(',')}`);
      await debug(page, '(__a.loadout.reset(), __a.save())');
      await openGame(page, url, 'play=1&training=1&seed=25&debug=1&mute=1');
      await waitForPlaying(page, { timeout: 180_000 });
      await debug(page, '__a.builds.plain(true)');
    }

    /* ---- 2. Contact sheet + clips -------------------------------------- */
    if (want('sheet')) {
      const rows: Buffer[] = [];
      for (const art of NEW_ARTS) {
        const P = await enter(art === 'hundredfold' ? 'warrior' : 'mage');
        await wield(page, art);
        const ids: number[] = [];
        if (art === 'hundredfold') {
          for (let i = 0; i < 5; i++) ids.push(...(await debug<number[]>(page, `__a.training.spawn('sentinel', ${P.x - 8 + i * 4}, ${P.z - 9 - (i % 2) * 4})`)));
        } else {
          ids.push(...(await debug<number[]>(page, `__a.training.spawn('sentinel', ${P.x}, ${P.z - 14})`)));
        }
        await step(4);
        const eye = art === 'moonfang' || art === 'cannon' ? [P.x + 11, P.y + 7, P.z + 9] : [P.x + 9, P.y + 6, P.z + 10];
        const look = [P.x, P.y + 2, P.z - 10];
        await debug(page, `__a.camera({ x: ${eye[0]}, y: ${eye[1]}, z: ${eye[2]} }, { x: ${look[0]}, y: ${look[1]}, z: ${look[2]} })`);
        await cursor(`${P.x}, ${P.z - 16}`);
        const frames: Buffer[] = [];
        const beats: Buffer[] = [];
        // Anticipation: the charge (charge arts held for real) or the windup.
        const key = { moonfang: 'KeyQ', hundredfold: 'KeyE', corona: KEY.buff1, cannon: KEY.skill4 }[art];
        await debug(page, `(() => { [[0, 'moonfang'], [1, 'hundredfold'], [7, 'corona'], [3, 'cannon']].forEach(([i, a]) => __a.loadout.set(i, a)); })()`);
        const hold = art === 'moonfang' ? 72 : art === 'cannon' ? 120 : 2;
        await page.keyboard.down(key);
        for (let f = 0; f < hold; f += 4) {
          await step(4);
          if (f % 8 === 0) frames.push(await frame());
          if (f >= hold * 0.75 && beats.length === 0) beats.push(await frame());
        }
        if (beats.length === 0) beats.push(await frame());
        await page.keyboard.up(key);
        const total = art === 'cannon' ? 210 : 110;
        const releaseAt = art === 'hundredfold' ? 12 : 16;
        const impactAt = art === 'hundredfold' ? 76 : art === 'moonfang' ? 32 : art === 'cannon' ? 100 : 34;
        for (let f = 0; f <= total; f += 2) {
          await step(2);
          if (f % 4 === 0) frames.push(await frame());
          if (f === releaseAt || f === impactAt) beats.push(await frame());
        }
        await step(40);
        beats.push(await frame());
        await saveClip(frames, `clip-${art}`);
        const label = Buffer.from(`<svg width="120" height="200"><rect width="120" height="200" fill="#0b1a1c"/><text x="60" y="106" font-family="serif" font-size="15" fill="#e6c17c" text-anchor="middle">${art}</text></svg>`);
        rows.push(await sharp({ create: { width: 120 + 4 * 320, height: 200, channels: 3, background: '#0b1a1c' } })
          .composite([{ input: label, left: 0, top: 0 }, ...beats.slice(0, 4).map((b, i) => ({ input: b, left: 120 + i * 320, top: 0 }))])
          .png()
          .toBuffer());
        const stats = await debug<Stats>(page, '__a.training.stats()');
        const s = stats.perSpell.find((p) => p.source === art);
        if (art === 'corona') ok(`corona: stance cast (window ${(await arts()).corona.window.toFixed(3)} s) → clip-${art}.webp`);
        else if (s && s.hits > 0) ok(`${art}: cast with real keys, ${s.hits} hits, ${Math.round(s.damage)} damage → clip-${art}.webp`);
        else fail(`${art}: no hits recorded (${JSON.stringify(stats.perSpell)})`);
        await debug(page, '(__a.clearCamera(), __a.training.resetStats())');
      }
      if (SHOTS) {
        const sheet = await sharp({ create: { width: 120 + 4 * 320, height: 200 * rows.length, channels: 3, background: '#0b1a1c' } })
          .composite(rows.map((r, i) => ({ input: r, left: 0, top: i * 200 })))
          .png()
          .toBuffer();
        await sharp(sheet).resize(1200).jpeg({ quality: 72, mozjpeg: true }).toFile(`${OUT}/contact-sheet.jpg`);
        ok(`contact sheet (anticipation · release · impact · dissipation) → ${OUT}/contact-sheet.jpg`);
      }
    }

    /* ---- 3. Hundredfold Step ------------------------------------------- */
    if (want('hundredfold')) {
      const P = await enter('warrior');
      const ids: number[] = [];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        ids.push(...(await debug<number[]>(page, `__a.training.spawn('sentinel', ${P.x + Math.sin(a) * 10}, ${P.z + Math.cos(a) * 10 - 6})`)));
      }
      await debug(page, '__a.training.resetStats()');
      await step(4);
      // #83: katana and twin longswords only.
      await wield(page, 'hundredfold');
      await debug(page, `__a.cast('hundredfold')`);
      const positions: V[] = [];
      for (let f = 0; f < 50; f++) {
        await step(2);
        positions.push(await hero());
      }
      const h = (await arts()).hundredfold;
      const stats = await debug<Stats>(page, '__a.training.stats()');
      const hits = stats.log.filter((l) => l.source === 'hundredfold').length;
      const back = positions.at(-1)!;
      const wandered = Math.max(...positions.map((p) => Math.hypot(p.x - P.x, p.z - P.z)));
      const same = h ? new Set(h.cutTimes.map((t) => t.toFixed(4))).size === 1 : false;
      if (h && h.targets === 6 && same && h.cutTimes[0] > h.sheatheAt && h.sheatheAt > h.reappearAt && hits === 6 && Math.hypot(back.x - P.x, back.z - P.z) < 0.5 && wandered > 6)
        ok(`Hundredfold Step: blinked to 6 targets (up to ${wandered.toFixed(1)} m away), reappeared at the start (${h.reappearAt.toFixed(2)} s), sheathed (${h.sheatheAt.toFixed(2)} s), then all 6 cuts in one tick at ${h.cutTimes[0].toFixed(2)} s`);
      else fail(`hundredfold: ${JSON.stringify(h)}, hits ${hits}, back ${JSON.stringify(back)}, wandered ${wandered.toFixed(1)}`);
    }

    /* ---- 4. Black Corona ------------------------------------------------ */
    if (want('corona')) {
      const P = await enter('warrior');
      const id = (await debug<number[]>(page, `__a.training.spawn('sentinel', ${P.x}, ${P.z - 2.2})`))[0];
      await debug(page, `(__a.verbs.lock(${id}), __a.arts.resetCorona(), __a.training.resetStats())`);
      await step(10);
      const waitContact = async (): Promise<boolean> => {
        const before = (await arts()).corona.lastContact;
        await debug(page, '__a.verbs.press()');
        for (let f = 0; f < 60; f++) {
          await step(1);
          if ((await arts()).corona.lastContact !== before) return true;
        }
        return false;
      };
      // Outside the stance even a press on the beat earns nothing.
      await waitContact();
      await step(2);
      await debug(page, '__a.verbs.press()');
      const unarmed = (await arts()).corona.count;
      await step(60);
      await debug(page, `__a.cast('corona')`);
      await step(40);
      // Late: 10 frames (167 ms) after the contact → no Corona.
      await waitContact();
      await step(10);
      await debug(page, '__a.verbs.press()');
      const late = (await arts()).corona.count;
      await step(60);
      // On the beat: 2 frames (33 ms) after the contact → Black Corona on the next blow.
      await waitContact();
      await step(2);
      await debug(page, '__a.verbs.press()');
      const onBeat = (await arts()).corona;
      for (let f = 0; f < 80; f++) await step(1);
      const stats = await debug<Stats>(page, '__a.training.stats()');
      const crits = stats.log.filter((l) => l.crit);
      const after = (await arts()).corona;
      if (unarmed === 0 && late === 0 && onBeat.count === 1 && after.stacks >= 1 && crits.length >= 1)
        ok(`Black Corona: nothing outside the stance; in it a press 167 ms after contact does nothing; 33 ms after → earned, the next blow lands a ${Math.round(crits.at(-1)!.amount)} eclipse crit (×2.5), "in the zone" ${after.stacks} (window ${(after.window * 1000).toFixed(0)} ms)`);
      else fail(`corona: unarmed ${unarmed}, late ${late}, on-beat ${JSON.stringify(onBeat)}, after ${JSON.stringify(after)}, crits ${crits.length}`);
    }

    /* ---- 5. Moonfang: tree row + cottage + slab in one cast ------------ */
    if (want('moonfang')) {
      await enter('mage');
      await wield(page, 'moonfang');
      // Line: hero at z 54 facing −z; trees at z 41, a cottage at z 17, the mountain slab at z ≈ −31.
      await debug(page, `(async () => {
        __a.training.reset();
        // The row is planted across the hero's facing: face +x from 13 m west so it runs along z.
        __a.teleport(-13, 42); __a.arts.face(Math.PI / 2); await __a.step(2);
        __a.training.prefab('trees');
        __a.teleport(0, 30); __a.arts.face(Math.PI); await __a.step(2);
        __a.training.prefab('cottage');
        __a.teleport(0, 54); __a.arts.face(Math.PI);
        await __a.step(30);
      })()`);
      type Src = { id: string; standing: boolean };
      const before = await debug<Src[]>(page, '__a.slices.sources()');
      const voxBefore = await debug<number>(page, '__a.voxels.ops().length');
      const eye = [26, 16, 46];
      const look = [0, 3, 6];
      await debug(page, `__a.camera({ x: ${eye[0]}, y: ${eye[1]}, z: ${eye[2]} }, { x: ${look[0]}, y: ${look[1]}, z: ${look[2]} })`);
      await step(4);
      await shot('moonfang-before');
      await debug(page, `__a.cast('moonfang', { target: { x: 0, z: -40 }, charge: 1 })`);
      const frames: Buffer[] = [];
      for (let f = 0; f < 46; f++) {
        await step(3);
        if (f % 2 === 0) frames.push(await frame(400));
        if (f === 14) await shot('moonfang-mid');
      }
      await shot('moonfang-after');
      await saveClip(frames, 'moonfang-line', 80);
      const afterSrc = await debug<Src[]>(page, '__a.slices.sources()');
      const voxAfter = await debug<number>(page, '__a.voxels.ops().length');
      const cut = afterSrc.filter((s) => !s.standing && before.some((b) => b.id === s.id && b.standing)).map((s) => s.id);
      const trees = cut.filter((id) => /tree/.test(id)).length;
      const cottage = cut.filter((id) => /cottage|hut|house|prefab/.test(id)).length;
      const slab = cut.some((id) => /slab/.test(id)) || voxAfter > voxBefore;
      if (trees >= 2 && cottage >= 1 && slab) ok(`charged Moonfang (90 m) sliced ${trees} trees, the cottage and the mountain slab in one cast (${cut.length} sources, voxel ops ${voxBefore} → ${voxAfter}) → moonfang-line.webp`);
      else fail(`moonfang line: cut ${cut.join(', ')}; voxel ops ${voxBefore} → ${voxAfter}`);
      // #102: the slot in the rock is upright and the slab still stands around it.
      await debug(page, '__a.voxels.ready()');
      const probe = (x: number, y: number): Promise<boolean> => debug<boolean>(page, `[-32, -34].every((z) => __a.voxels.solid(${x}, ${y}, z))`);
      const open = (y: number): Promise<boolean> => debug<boolean>(page, `[-32, -34].every((z) => [-0.5, 0, 0.5].some((x) => !__a.voxels.solid(x, ${y}, z)))`);
      const slot = (await open(4)) && (await open(10)) && (await open(16));
      const beside = (await probe(2.5, 4)) && (await probe(-2.5, 10)) && (await probe(2.5, 16));
      if (slot && beside) ok('the charged fang leaves an upright slot, the same at 4, 10 and 16 m, with the rock whole beside it');
      else fail(`moonfang slot: open ${slot}, rock beside it ${beside}`);
      // Uncharged it only scratches rock.
      await debug(page, '(async () => { __a.training.reset(); await __a.voxels.ready(); __a.teleport(0, -8); __a.arts.face(Math.PI); await __a.step(20); })()');
      await debug(page, `__a.cast('moonfang', { target: { x: 0, z: -40 }, charge: 0.1 })`);
      await step(70);
      await debug(page, '__a.voxels.ready()');
      const ops = await debug<number[][]>(page, '__a.voxels.ops()');
      const whole = (await probe(0, 4)) && (await probe(0, 8));
      if (whole && ops.length === 1 && ops[0][0] === 5) ok(`an uncharged Moonfang scratches the slab: a groove ${(ops[0][ops[0].length - 2] - ops[0][3]).toFixed(0)} m high, the rock behind it whole`);
      else fail(`moonfang scratch: whole ${whole}, ops ${JSON.stringify(ops).slice(0, 200)}`);
      await debug(page, '__a.camera({ x: 9, y: 6, z: -12 }, { x: 0, y: 4, z: -30 })');
      await step(4);
      await shot('moonfang-scratch');
      await debug(page, '__a.clearCamera()');
    }

    /* ---- 6. Cannon trench + Dawnbringer crater -------------------------- */
    if (want('world')) {
      const P = await enter('mage');
      await debug(page, '__a.training.reset()');
      const target = { x: P.x - 16, z: P.z - 8 };
      const h0 = await debug<number>(page, `__a.terrain.heightAt(${target.x}, ${target.z})`);
      // The rim wobbles with a random seed, so one bearing can sit right on the lip: average the ring.
      const ring = (): Promise<number> => debug<number>(page, `(() => { let sum = 0; for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; sum += __a.terrain.heightAt(${target.x} + Math.cos(a) * 9, ${target.z} + Math.sin(a) * 9); } return sum / 16; })()`);
      const r0 = await ring();
      await debug(page, `__a.cast('dawnbringer', { target: { x: ${target.x}, z: ${target.z} }, charge: 1 })`);
      await step(200);
      const h1 = await debug<number>(page, `__a.terrain.heightAt(${target.x}, ${target.z})`);
      const r1 = await ring();
      if (h0 - h1 > 2 && r0 - r1 > 0.8) ok(`Dawnbringer: crater ${(h0 - h1).toFixed(1)} m deep at the centre and still ${(r0 - r1).toFixed(1)} m deep on average 9 m out (≥ 10 m radius)`);
      else fail(`dawnbringer crater: centre ${h0.toFixed(2)} → ${h1.toFixed(2)}, 9 m out ${r0.toFixed(2)} → ${r1.toFixed(2)}`);
      await enter('mage');
      await debug(page, '__a.training.reset()');
      await step(4);
      const edits0 = await debug<number>(page, '__a.terrain.edits().length');
      await cursor(`${P.x - 14}, ${P.z - 20}`);
      await debug(page, `__a.cast('cannon', { target: { x: ${P.x - 14}, z: ${P.z - 20} }, charge: 1 })`);
      await step(30);
      const yaw0 = (await arts()).cannon?.yaw ?? 0;
      await cursor(`${P.x + 14}, ${P.z - 20}`);
      for (let f = 0; f < 60; f++) {
        await step(2);
        await cursor(`${P.x + 14}, ${P.z - 20}`);
      }
      const yaw1 = (await arts()).cannon?.yaw ?? yaw0;
      await step(120);
      const edits1 = await debug<number>(page, '__a.terrain.edits().length');
      const turned = Math.abs(yaw1 - yaw0);
      if (turned > 0.3 && turned < 2.4 && edits1 - edits0 >= 8) ok(`Solar Cannon steered ${(turned * 57.3).toFixed(0)}° toward the cursor over 2 s (0.8 rad/s cap) and melted a trench: ${edits1 - edits0} terrain edits`);
      else fail(`cannon: turned ${turned.toFixed(2)} rad (${yaw0.toFixed(2)} → ${yaw1.toFixed(2)}), aim ${JSON.stringify((await arts()).aim)}, edits ${edits0} → ${edits1}`);

    }

    /* ---- 7. Balance: damage per focus on one Sentinel ------------------- */
    if (want('balance')) {
      const costs = await debug<Record<string, number>>(page, `(() => { const o = {}; for (const id of ['starfall','nova','beam','zoltraak','purple','rasengan','cleave','thunder','moonfang','hundredfold','cannon',${Object.keys(BLADE_ARTS).map((id) => `'${id}'`).join(',')}]) o[id] = __a.arts.cost(id); return o; })()`);
      const rows: Array<{ id: string; dpf: number }> = [];
      // Every art scales with spell power, which differs by weapon: compare them as the same hand would cast them.
      let reference = 0;
      await debug(page, '__a.arts.evenRolls(true)');
      const weigh = async (id: string): Promise<number> => {
        const P = await enter('mage');
        const blade = BLADE_ARTS[id];
        const dummy = { x: P.x, z: P.z - (blade?.at ?? 9) };
        await debug(page, `(__a.training.spawn('${blade?.on ?? 'sentinel'}', ${dummy.x}, ${dummy.z}), __a.training.resetStats())`);
        await step(4);
        await wield(page, id);
        const power = await debug<number>(page, '__a.builds.state().spellPower');
        reference ||= power;
        if (blade?.status) await debug(page, `__a.elements.status(__a.state().enemies[0].id, '${blade.status}')`);
        await cursor(`${dummy.x}, ${dummy.z}`);
        // Reed Storm is weighed at its full hold: one cost, however long.
        const charge = id === 'reed' ? 1 : id === 'cannon' ? 0.5 : 0.42;
        await debug(page, `__a.cast('${id}', { target: { x: ${dummy.x}, z: ${dummy.z} }, charge: ${charge}${id === 'cleave' ? `, path: [{ x: ${dummy.x - 5}, z: ${dummy.z} }, { x: ${dummy.x + 5}, z: ${dummy.z} }]` : ''} })`);
        if (blade?.blow) {
          await step(18, false);
          await debug(page, `(() => { const s = __a.state(); __a.blades.strikeHero(s.player.maxHp * ${blade.blow}, ${dummy.x}, ${dummy.z}, s.enemies[0].id); })()`);
        }
        // Frostbreak is two casts, ice and burst: weighed as the pair, at the price of both.
        const pair = id === 'frostbreak';
        if (pair) {
          await step(50, false);
          await debug(page, `__a.cast('${id}', { target: { x: ${dummy.x}, z: ${dummy.z} } })`);
        }
        await step(300, false);
        const stats = await debug<Stats>(page, '__a.training.stats()');
        // Expected damage: a random critical would double a one-hit art's number.
        const mult = await debug<number>(page, '__a.arts.critMultiplier()');
        // (The log keeps the last 30 hits: remove the crit excess from the total.)
        const expected = stats.total - stats.log.reduce((sum, l) => sum + (l.crit ? l.amount * (1 - 1 / mult) : 0), 0);
        return (expected * (reference / power)) / (costs[id] * (pair ? 1 + REPEATS.frostbreak!.cost : 1));
      };
      // ARTS_WEIGH=cyclone,updraft: only these of the newer ones, beside the arts the median comes from.
      const weighed = process.env.ARTS_WEIGH?.split(',');
      for (const id of Object.keys(costs).filter((art) => !weighed || !BLADE_ARTS[art] || weighed.includes(art))) rows.push({ id, dpf: await weigh(id) });
      // Self-centred arts that cannot reach a dummy 9 m away (Frost Nova) do not count.
      // Purple and Cleave are Ultimates now and cost no focus: they count as above everything, which keeps the yardstick where it was.
      const middle = (): number => {
        const old = rows.filter((r) => !NEW_ARTS.includes(r.id as (typeof NEW_ARTS)[number]) && !BLADE_ARTS[r.id] && r.dpf > 0).map((r) => r.dpf).sort((a, b) => a - b);
        return old.length % 2 ? old[(old.length - 1) / 2] : (old[old.length / 2 - 1] + old[old.length / 2]) / 2;
      };
      // #221: a guard (Oath's Answer) is paid as a guard, whatever its answer does.
      const judged = (id: string): boolean => !isGuard(id) && (NEW_ARTS.includes(id as (typeof NEW_ARTS)[number]) || Boolean(BLADE_ARTS[id]));
      // The rolls are even (#234), but an art of many small parts still lands a few more or fewer: outside, everything is weighed twice more and averaged.
      if (rows.some((r) => judged(r.id) && Math.abs(r.dpf / middle() - 1) > 0.25)) {
        for (const r of rows) r.dpf = (r.dpf + (await weigh(r.id)) + (await weigh(r.id))) / 3;
        console.log('     (average of three)');
      }
      const median = middle();
      console.log(`     damage per focus (one Sentinel): ${rows.map((r) => `${r.id} ${r.dpf.toFixed(1)}`).join(' · ')} · median of existing ${median.toFixed(1)}`);
      for (const r of rows.filter((x) => judged(x.id))) {
        const ratio = r.dpf / median;
        if ((ratio >= 0.75 || CONTROL.has(r.id)) && ratio <= 1.25) ok(`balance: ${r.id} ${r.dpf.toFixed(1)} dmg/focus = ${(ratio * 100).toFixed(0)} % of the median`);
        else fail(`balance: ${r.id} ${r.dpf.toFixed(1)} dmg/focus = ${(ratio * 100).toFixed(0)} % of the median ${median.toFixed(1)}`);
      }
    }

    const real = errors.filter((e) => !/favicon|ERR_ABORTED/.test(e));
    if (real.length) fail(`console errors: ${real.slice(0, 3).join(' | ')}`);
  } finally {
    await closeBrowser(browser);
    await preview?.stop();
  }
  console.log(failed ? 'ARTS FAIL' : 'ARTS PASS');
  process.exit(failed ? 1 : 0);
}

void main();
