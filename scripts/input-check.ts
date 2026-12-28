/**
 * In-game mouse/keyboard ownership check (#32). Real input from the title screen:
 *  - leave guard (beforeunload) off on the title, on in the run, off again after
 *  - immersive fullscreen + Keyboard Lock on the title click (Chromium), F9 toggles
 *  - right-click on the canvas, the HUD and an open panel: context menu cancelled
 *  - Ctrl+S/D/F/P, F5, Alt+←, Backspace, Tab in play: cancelled, still playing, same URL
 *  - text inputs and the settings sheet keep normal browser behaviour
 *  - a Ctrl chord binding (Ctrl+Q → the first buff) casts
 *
 * Browser-reserved shortcuts (Ctrl+W/T/N) never reach a page through CDP input,
 * so Keyboard Lock's effect on them is a manual check (see the close-out).
 *
 *   npm run input:check                 # previews dist/ (run `npm run build` first)
 */
import { KEY } from './lib/keys';
import { launchChromium, closeBrowser, captureErrors, debug, openGame, startPreview, waitForPlaying } from './lib/harness';

interface GuardState {
  contextMenuBlocked: number;
  keysCaptured: number;
  lastCaptured: string | null;
  leaveGuard: boolean;
  fullscreenSupported: boolean;
  keyboardLockSupported: boolean;
  fullscreen: boolean;
  locked: boolean;
}

async function main(): Promise<void> {
  const preview = process.env.SMOKE_URL ? null : await startPreview(Number(process.env.INPUT_PORT ?? 4194));
  const url = process.env.SMOKE_URL ?? preview!.url;
  const browser = await launchChromium(false);
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = captureErrors(page);
  let failed = false;
  const fail = (message: string): void => {
    failed = true;
    console.log(`FAIL ${message}`);
  };
  const ok = (message: string): void => console.log(`ok   ${message}`);
  const guards = (): Promise<GuardState> => debug<GuardState>(page, '__a.input.state()');
  const mode = (): Promise<string> => debug<string>(page, '__a.state().mode');

  /** Window bubble listeners run after every game listener: they see the final verdict. */
  const installProbe = (): Promise<void> =>
    page.evaluate(() => {
      const w = window as unknown as { __probe?: { key: Record<string, boolean>; menu: boolean[] } };
      if (w.__probe) return;
      const probe = { key: {} as Record<string, boolean>, menu: [] as boolean[] };
      w.__probe = probe;
      window.addEventListener('keydown', (event) => {
        const name = `${event.ctrlKey ? 'Ctrl+' : ''}${event.altKey ? 'Alt+' : ''}${event.code}`;
        probe.key[name] = event.defaultPrevented;
      });
      window.addEventListener('contextmenu', (event) => probe.menu.push(event.defaultPrevented));
    });
  const probe = (): Promise<{ key: Record<string, boolean>; menu: boolean[] }> =>
    page.evaluate(() => (window as unknown as { __probe: { key: Record<string, boolean>; menu: boolean[] } }).__probe);

  try {
    await openGame(page, url, 'seed=3&debug=1&mute=1');
    await page.waitForSelector('#btn-training', { state: 'visible', timeout: 30_000 });
    const title = await guards();
    await page.click('#btn-training');
    await waitForPlaying(page);
    await page.waitForTimeout(600);
    const run = await guards();
    if (title.leaveGuard || !run.leaveGuard) fail(`leave guard title ${title.leaveGuard} → run ${run.leaveGuard}`);
    else ok('beforeunload guard: off on the title, registered in the run');
    if (run.keyboardLockSupported) {
      if (!run.fullscreen || !run.locked) fail(`immersive: fullscreen ${run.fullscreen}, keyboard locked ${run.locked}`);
      else ok('title click → fullscreen + navigator.keyboard.lock() resolved');
    } else {
      ok(`Keyboard Lock unsupported here (fullscreen API ${run.fullscreenSupported}): option hidden`);
    }
    // Leave fullscreen for the rest so viewport coordinates stay stable.
    await page.keyboard.press('F9');
    // Leaving fullscreen resolves on a later frame; poll rather than guess.
    let toggled = await guards();
    for (let i = 0; i < 25 && run.keyboardLockSupported && (toggled.fullscreen || toggled.locked); i++) {
      await page.waitForTimeout(100);
      toggled = await guards();
    }
    if (run.keyboardLockSupported && (toggled.fullscreen || toggled.locked)) fail(`F9 did not leave immersive fullscreen (fullscreen ${toggled.fullscreen}, locked ${toggled.locked})`);
    else if (run.keyboardLockSupported) ok('F9 toggles immersive fullscreen off (lock released)');

    await installProbe();
    // ---- context menu: canvas, HUD, panel --------------------------------------------
    await page.mouse.click(640, 360, { button: 'right' });
    const slot = await page.locator('.spell-slot[data-spell="starfall"]').boundingBox();
    if (slot) await page.mouse.click(slot.x + slot.width / 2, slot.y + slot.height / 2, { button: 'right' });
    // That opened the skill popup (#176): its own Esc first, the journal's after it.
    if (await page.isVisible('.skill-picker')) await page.keyboard.press('Escape');
    else if (slot) fail('a right click on a skill key did not open the popup');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    const panelOpen = await debug<boolean>(page, `document.querySelector('.panel.open, .panel.visible, .panel:not([hidden])') !== null`);
    const inPanel = await page.evaluate(() => {
      const el = document.elementFromPoint(640, 360);
      return el ? (el.closest('[class*="panel"]') ? 'panel' : el.tagName.toLowerCase()) : 'none';
    });
    await page.mouse.click(640, 360, { button: 'right' });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    const menu = (await probe()).menu;
    if (menu.length !== 3 || menu.some((prevented) => !prevented)) fail(`context menu not cancelled everywhere: ${JSON.stringify(menu)}`);
    else ok(`right-click cancelled on canvas, HUD slot and open panel (${inPanel}, panel ${panelOpen})`);

    // ---- browser shortcuts in play -----------------------------------------------------
    const before = page.url();
    const combos = ['Control+KeyS', 'Control+KeyD', 'Control+KeyF', 'Control+KeyP', 'F5', 'Alt+ArrowLeft', 'Backspace', 'Tab'];
    for (const combo of combos) {
      await page.keyboard.press(combo);
      await page.waitForTimeout(40);
    }
    const keys = (await probe()).key;
    const names: Record<string, string> = {
      'Control+KeyS': 'Ctrl+KeyS',
      'Control+KeyD': 'Ctrl+KeyD',
      'Control+KeyF': 'Ctrl+KeyF',
      'Control+KeyP': 'Ctrl+KeyP',
      F5: 'F5',
      'Alt+ArrowLeft': 'Alt+ArrowLeft',
      Backspace: 'Backspace',
      Tab: 'Tab',
    };
    const missed = combos.filter((combo) => keys[names[combo]] !== true);
    const stillPlaying = (await mode()) === 'playing';
    if (missed.length || !stillPlaying || page.url() !== before) {
      fail(`shortcuts: missed ${missed.join(', ') || 'none'} · playing ${stillPlaying} · url ${page.url() === before ? 'same' : 'changed'}`);
    } else ok(`${combos.length} browser shortcuts cancelled in play; still playing, same URL`);

    // ---- text inputs and the settings sheet keep browser behaviour -----------------------
    await page.evaluate(() => {
      const input = document.createElement('input');
      input.id = '__probe-input';
      input.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99999';
      document.body.appendChild(input);
      input.focus();
    });
    await page.keyboard.type('hollow');
    await page.keyboard.press('Control+KeyA');
    await page.keyboard.press('Backspace');
    const inputKeys = (await probe()).key;
    const inputValue = await page.evaluate(() => (document.getElementById('__probe-input') as HTMLInputElement).value);
    await page.evaluate(() => document.getElementById('__probe-input')?.remove());
    if (inputKeys['Ctrl+KeyA'] || inputKeys.Backspace || inputValue !== '') {
      fail(`text input: Ctrl+A ${inputKeys['Ctrl+KeyA']}, Backspace ${inputKeys.Backspace}, value "${inputValue}"`);
    } else ok('a focused text input keeps Ctrl+A / Backspace (select-all + delete worked)');

    await page.keyboard.press('F10');
    await page.waitForTimeout(200);
    await page.keyboard.press('Control+KeyS');
    const sheetKeys = (await probe()).key;
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    if (sheetKeys['Ctrl+KeyS']) fail('settings sheet open: Ctrl+S was still captured');
    else ok('settings sheet open: keys go back to the browser');

    // ---- F3 shows and hides the stats window while playing (#238) ---------------------------
    const stats = (): Promise<boolean> => debug<boolean>(page, '__a.settings.get().graphics.stats');
    await page.keyboard.press('F3');
    const shown = await stats();
    await page.keyboard.press('F3');
    if (shown && !(await stats())) ok('F3 turns the stats window on and off while playing');
    else fail(`F3 while playing: stats window ${shown ? 'stays on' : 'does not come'}`);

    // ---- a Ctrl chord binding casts -------------------------------------------------------
    await debug(page, `(() => { const b = { ...__a.settings.get().controls.bindings, buff1: 'Ctrl+KeyQ' }; __a.settings.set('controls.bindings', b); })()`);
    await debug(page, `__a.training.toggle('noCooldowns', false)`);
    await page.mouse.move(640, 300);
    await page.keyboard.press('Control+KeyQ');
    await page.waitForTimeout(250);
    const buff = await debug<string>(page, '__a.loadout.get()[7]');
    const wardCd = await debug<number>(page, `__a.state().cooldowns.${buff}`);
    const label = await page.evaluate((id) => document.querySelector(`.spell-slot[data-spell="${id}"] .slot-key`)?.textContent ?? '', buff);
    await debug(page, `(() => { const b = { ...__a.settings.get().controls.bindings, buff1: '${KEY.buff1}' }; __a.settings.set('controls.bindings', b); })()`);
    if (!(wardCd > 0)) fail(`Ctrl+Q chord (buff slot 1) did not cast ${buff} (cooldown ${wardCd})`);
    else ok(`Ctrl+Q chord on buff slot 1 casts ${buff} over Q's skill (hotbar chip "${label}")`);

    // ---- back to the title: guard and fullscreen released ------------------------------------
    await page.getByRole('button', { name: /leave the grounds/i }).click();
    await page.waitForTimeout(500);
    const back = await guards();
    if ((await mode()) !== 'title' || back.leaveGuard || back.fullscreen) {
      fail(`title again: mode ${await mode()}, leave guard ${back.leaveGuard}, fullscreen ${back.fullscreen}`);
    } else ok('back on the title: leave guard removed, not fullscreen');

    if (errors.length) fail(`console errors: ${errors.join(' | ')}`);
    console.log(failed ? 'INPUT FAIL' : 'INPUT PASS');
    if (failed) process.exitCode = 1;
  } finally {
    await closeBrowser(browser);
    await preview?.stop();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
