/**
 * In-game ownership of the mouse and keyboard (#32):
 *  - `shouldCaptureKey`: which keydowns a page may (and should) cancel while
 *    playing, so browser shortcuts don't fire mid-run (pure, unit-tested)
 *  - `InputGuards`: document-wide context-menu suppression, the post-game
 *    keydown capture, immersive fullscreen + Keyboard Lock (Chromium: delivers
 *    Ctrl+W/T/N/Tab to the page), and a `beforeunload` leave prompt during a run.
 *
 * Browser-reserved shortcuts (Ctrl+W/T/N/Tab outside Keyboard Lock) and OS keys
 * (Alt+Tab, Win, Cmd+Q, Alt+F4) can't be intercepted by any page.
 */

export interface KeyLike {
  code: string;
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
}

/** F-keys left to the browser: F11 (its own fullscreen); F12 (devtools) in dev builds. */
export function shouldCaptureKey(event: KeyLike, options: { bound: boolean; dev: boolean }): boolean {
  const { code } = event;
  if (code === 'F11') return false;
  if (code === 'F12') return !options.dev;
  // Cmd shortcuts belong to macOS; the page can't stop the dangerous ones anyway.
  if (event.metaKey) return false;
  if (options.bound) return true;
  if (/^F([1-9]|1[0-2])$/.test(code)) return true;
  // Ctrl/Alt are game modifiers (walk, chords): no browser action fires off them in play.
  if (event.ctrlKey || event.altKey) return true;
  if (code === 'AltLeft' || code === 'AltRight') return true;
  return (
    code === 'Backspace' ||
    code === 'Tab' ||
    code === 'Space' ||
    code === 'ArrowUp' ||
    code === 'ArrowDown' ||
    code === 'ArrowLeft' ||
    code === 'ArrowRight' ||
    code === 'PageUp' ||
    code === 'PageDown' ||
    code === 'Home' ||
    code === 'End'
  );
}

/** Text fields and contenteditable keep normal browser behaviour. */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag !== 'INPUT') return false;
  const type = (target as HTMLInputElement).type;
  return !['button', 'checkbox', 'radio', 'range', 'submit', 'reset', 'color', 'file', 'image'].includes(type);
}

/** Keyboard Lock (Chromium) — not in TS's DOM lib yet. */
interface KeyboardLockApi {
  lock(keyCodes?: string[]): Promise<void>;
  unlock(): void;
}

function keyboardApi(): KeyboardLockApi | null {
  const nav = navigator as Navigator & { keyboard?: Partial<KeyboardLockApi> };
  const api = nav.keyboard;
  return api && typeof api.lock === 'function' && typeof api.unlock === 'function' ? (api as KeyboardLockApi) : null;
}

export interface InputGuardHost {
  /** A run exists and the title screen is not up. */
  inRun(): boolean;
  /** Playing with no panel, sheet or overlay owning the keyboard. */
  ownsKeyboard(): boolean;
  /** Is this keydown bound to a game action? */
  isBound(event: KeyboardEvent): boolean;
  /** Autosave before the leave prompt. */
  save(): void;
  /** Keyboard Lock just engaged (first time: show the "hold Esc" toast). */
  onLocked(): void;
  dev: boolean;
}

export interface InputGuardState {
  contextMenuBlocked: number;
  keysCaptured: number;
  lastCaptured: string | null;
  leaveGuard: boolean;
  fullscreenSupported: boolean;
  keyboardLockSupported: boolean;
  fullscreen: boolean;
  locked: boolean;
}

export class InputGuards {
  readonly fullscreenSupported: boolean;
  readonly keyboardLockSupported: boolean;
  private locked = false;
  private leaveGuard = false;
  private contextMenuBlocked = 0;
  private keysCaptured = 0;
  private lastCaptured: string | null = null;
  /** Settings → Controls → Immersive fullscreen. */
  immersive = true;

  constructor(private readonly host: InputGuardHost) {
    this.fullscreenSupported = typeof document !== 'undefined' && Boolean(document.fullscreenEnabled);
    this.keyboardLockSupported = this.fullscreenSupported && keyboardApi() !== null;
    document.addEventListener('contextmenu', this.onContextMenu);
    for (const type of ['mousedown', 'mouseup', 'auxclick'] as const) window.addEventListener(type, this.onSideButton);
    // Registered after the game's keydown listener: it cancels what the game
    // didn't, without hiding the event from the game (no capture phase).
    window.addEventListener('keydown', this.onKeyDown);
    document.addEventListener('fullscreenchange', this.onFullscreenChange);
  }

  /** Immersive mode is offered (both APIs present and the setting on). */
  get immersiveAvailable(): boolean {
    return this.keyboardLockSupported;
  }

  get isFullscreen(): boolean {
    return Boolean(document.fullscreenElement);
  }

  /**
   * Enter immersive fullscreen and lock the keyboard. Must run inside a user
   * gesture (title button click, key press); rejected requests are ignored.
   */
  enterImmersive(force = false): void {
    if (!this.keyboardLockSupported || (!this.immersive && !force)) return;
    if (this.isFullscreen) {
      void this.lock();
      return;
    }
    document.documentElement
      .requestFullscreen({ navigationUI: 'hide' })
      .then(() => this.lock())
      .catch(() => {
        /* no gesture (e.g. ?play=1 boot) or the user agent said no */
      });
  }

  exitImmersive(): void {
    this.unlock();
    if (this.isFullscreen) void document.exitFullscreen().catch(() => undefined);
  }

  /** F9: toggle immersive fullscreen in play. */
  toggleImmersive(): void {
    if (this.isFullscreen) this.exitImmersive();
    else this.enterImmersive(true);
  }

  /** Panels hand the keyboard back to the browser; closing one locks again. */
  setPanelOpen(open: boolean): void {
    if (open) this.unlock();
    else if (this.isFullscreen) void this.lock();
  }

  /** Register the leave prompt while a run is active (cheap to call per frame). */
  syncLeaveGuard(active: boolean): void {
    if (active === this.leaveGuard) return;
    this.leaveGuard = active;
    if (active) window.addEventListener('beforeunload', this.onBeforeUnload);
    else window.removeEventListener('beforeunload', this.onBeforeUnload);
  }

  state(): InputGuardState {
    return {
      contextMenuBlocked: this.contextMenuBlocked,
      keysCaptured: this.keysCaptured,
      lastCaptured: this.lastCaptured,
      leaveGuard: this.leaveGuard,
      fullscreenSupported: this.fullscreenSupported,
      keyboardLockSupported: this.keyboardLockSupported,
      fullscreen: this.isFullscreen,
      locked: this.locked,
    };
  }

  dispose(): void {
    this.syncLeaveGuard(false);
    this.unlock();
    document.removeEventListener('contextmenu', this.onContextMenu);
    for (const type of ['mousedown', 'mouseup', 'auxclick'] as const) window.removeEventListener(type, this.onSideButton);
    window.removeEventListener('keydown', this.onKeyDown);
    document.removeEventListener('fullscreenchange', this.onFullscreenChange);
  }

  private async lock(): Promise<void> {
    const api = keyboardApi();
    if (!api || !this.isFullscreen) return;
    try {
      await api.lock();
      const first = !this.locked;
      this.locked = true;
      if (first) this.host.onLocked();
    } catch {
      this.locked = false;
    }
  }

  private unlock(): void {
    if (!this.locked) return;
    keyboardApi()?.unlock();
    this.locked = false;
  }

  private readonly onContextMenu = (event: MouseEvent): void => {
    if (!this.host.inRun() || isEditableTarget(event.target)) return;
    event.preventDefault();
    this.contextMenuBlocked += 1;
  };

  /** #228: back and forward on the mouse are game keys in a run; they must not leave the page. */
  private readonly onSideButton = (event: MouseEvent): void => {
    if ((event.button === 3 || event.button === 4) && this.host.inRun()) event.preventDefault();
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented) {
      // The game (or the settings sheet) already handled it.
      if (this.host.ownsKeyboard()) this.count(event);
      return;
    }
    if (!this.host.ownsKeyboard() || isEditableTarget(event.target)) return;
    if (!shouldCaptureKey(event, { bound: this.host.isBound(event), dev: this.host.dev })) return;
    event.preventDefault();
    this.count(event);
  };

  private count(event: KeyboardEvent): void {
    this.keysCaptured += 1;
    this.lastCaptured = `${event.ctrlKey ? 'Ctrl+' : ''}${event.altKey ? 'Alt+' : ''}${event.shiftKey ? 'Shift+' : ''}${event.code}`;
  }

  private readonly onFullscreenChange = (): void => {
    // The user left fullscreen (long Esc, F11): the lock is gone with it.
    if (!this.isFullscreen) this.locked = false;
  };

  private readonly onBeforeUnload = (event: BeforeUnloadEvent): void => {
    if (!this.host.inRun()) return;
    try {
      this.host.save();
    } catch {
      /* never block the prompt on a save error */
    }
    event.preventDefault();
    // Legacy browsers need returnValue set to show the prompt.
    event.returnValue = '';
  };
}

/**
 * #305: the mouse held by the game (Pointer Lock), so that it turns the camera without end. The browser only gives it
 * right after a key or a click, and the player takes it back with Esc or by leaving the window; a phone never gives it.
 */
export class MouseCapture {
  private letGo = false;
  private pretended = false;
  /** Checks have no hand at the mouse: asked for, it is simply there. */
  pretend = false;

  constructor(
    private readonly target: HTMLElement,
    /** `taken`: the player or the browser took it back, not the game. */
    private readonly changed: (on: boolean, taken: boolean) => void,
  ) {
    document.addEventListener('pointerlockchange', this.onChange);
  }

  get on(): boolean {
    return this.pretended || document.pointerLockElement === this.target;
  }

  /** Refused or not there: nothing happens, and the mouse stays as it was. */
  ask(): void {
    if (this.on) return;
    if (this.pretend) {
      this.pretended = true;
      this.changed(true, false);
      return;
    }
    if (typeof this.target.requestPointerLock !== 'function') return;
    // Older browsers answer with nothing, newer ones with a promise.
    const asked = this.target.requestPointerLock() as Promise<void> | undefined;
    asked?.catch(() => undefined);
  }

  release(): void {
    if (this.pretended) {
      this.pretended = false;
      this.changed(false, false);
      return;
    }
    if (!this.on) return;
    this.letGo = true;
    document.exitPointerLock();
  }

  dispose(): void {
    this.release();
    document.removeEventListener('pointerlockchange', this.onChange);
  }

  private readonly onChange = (): void => {
    const { on } = this;
    const taken = !on && !this.letGo;
    this.letGo = false;
    this.changed(on, taken);
  };
}

/** #306: a text for the clipboard. Over plain http the browser has no clipboard of its own, so the old way is tried too. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* refused: the old way */
  }
  const field = document.createElement('textarea');
  field.value = text;
  field.style.position = 'fixed';
  field.style.opacity = '0';
  document.body.appendChild(field);
  field.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    field.remove();
  }
}
