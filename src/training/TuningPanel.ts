import { copyText } from '../core/KeyboardCapture';
import { DIALS, DIAL_GROUPS, PRESETS, TuningBoard, dialText, type Dial } from './dials';

export interface TuningKeys {
  hub: string;
  flip: string;
}

/**
 * #306: the tuning hub, at the right edge while the fight goes on. It holds no numbers itself: `TuningBoard` does.
 */
export class TuningPanel {
  readonly board = new TuningBoard();
  private readonly root: HTMLElement;
  private readonly note: HTMLElement;
  private readonly rows = new Map<string, { dial: Dial; row: HTMLElement; input: HTMLInputElement; out: HTMLElement }>();
  private noteTimer = 0;

  constructor(private readonly closed: () => void) {
    const root = document.createElement('aside');
    root.id = 'tuning-panel';
    root.className = 'training-panel tuning-panel hidden';
    root.setAttribute('aria-label', 'Tuning hub');
    root.innerHTML = `
      <header class="tp-head">
        <span class="tp-title">Tuning hub</span>
        <span class="tp-key"><kbd data-el="hub-key"></kbd></span>
        <button class="tp-icon tu-close" type="button" data-act="close" title="Close; what you turned stays until you leave the Grounds" aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
      </header>
      <p class="tu-hint">Click into the view to fight on, hold <kbd>Alt</kbd> for the mouse. The light mark is the game’s own value.</p>
      <div class="tu-sets">
        <button type="button" class="tp-seg-btn" data-set="A">Set A</button>
        <button type="button" class="tp-seg-btn" data-set="B">Set B</button>
        <span>flip <kbd data-el="flip-key"></kbd></span>
      </div>
      <div class="tu-presets">${PRESETS.map((p, i) => `<button type="button" class="tp-seg-btn" data-preset="${i}" title="${p.line}">${p.name}</button>`).join('')}</div>
      <div class="tu-dials">${DIAL_GROUPS.map((group) => `<h4>${group}</h4>${DIALS.filter((d) => d.group === group).map((d) => this.markup(d)).join('')}`).join('')}</div>
      <p class="tu-note" role="status" hidden></p>
      <div class="tu-foot">
        <button type="button" class="tp-btn" data-act="reset">Reset all</button>
        <button type="button" class="tp-btn" data-act="copy">Copy changes</button>
      </div>`;
    document.body.appendChild(root);
    this.root = root;
    this.note = root.querySelector<HTMLElement>('.tu-note')!;
    for (const dial of DIALS) {
      const row = root.querySelector<HTMLElement>(`[data-dial="${dial.id}"]`)!;
      this.rows.set(dial.id, { dial, row, input: row.querySelector('input')!, out: row.querySelector('output')! });
    }
    root.addEventListener('input', this.onInput);
    root.addEventListener('click', this.onClick);
    // The keys belong to the fight: a slider let go keeps none of them.
    root.addEventListener('change', (event) => (event.target as HTMLElement).blur());
    this.sync();
  }

  private markup(d: Dial): string {
    const own = this.board.originals.get(d.id)!;
    const at = (own - d.min) / (d.max - d.min);
    return `<div class="tu-dial" data-dial="${d.id}" title="${d.constant}, ${d.file}">
        <label for="tu-${d.id}">${d.name}</label><output></output>
        <button type="button" class="tu-back" data-reset="${d.id}" title="Back to the game’s own: ${dialText(d, own)}" aria-label="Reset ${d.name}">↺</button>
        <span class="tu-track" style="--own:${at.toFixed(4)}"><input id="tu-${d.id}" type="range" min="${d.min}" max="${d.max}" step="${d.step}" /></span>
      </div>`;
  }

  get visible(): boolean {
    return !this.root.classList.contains('hidden');
  }

  setVisible(visible: boolean, keys?: TuningKeys): void {
    if (keys) {
      this.root.querySelector('[data-el="hub-key"]')!.textContent = keys.hub;
      this.root.querySelector('[data-el="flip-key"]')!.textContent = keys.flip;
    }
    this.root.classList.toggle('hidden', !visible);
  }

  flip(): string {
    const set = this.board.flip();
    this.sync();
    return set;
  }

  /** Out of the Grounds. */
  restore(): void {
    this.board.restore();
    this.sync();
    this.setVisible(false);
  }

  sync(): void {
    for (const { dial, row, input, out } of this.rows.values()) {
      const value = dial.read();
      if (Number(input.value) !== value) input.value = String(value);
      out.textContent = dialText(dial, value);
      row.classList.toggle('is-turned', this.board.changed(dial.id));
    }
    this.root.querySelectorAll<HTMLElement>('[data-set]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.set === this.board.set)));
  }

  private readonly onInput = (event: Event): void => {
    const input = event.target as HTMLInputElement;
    const id = input.closest<HTMLElement>('[data-dial]')?.dataset.dial;
    if (!id) return;
    this.board.turn(id, Number(input.value));
    this.sync();
  };

  private readonly onClick = (event: MouseEvent): void => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!button) return;
    const { act, set, preset, reset } = button.dataset;
    if (reset) this.board.reset(reset);
    else if (set === 'A' || set === 'B') this.board.use(set);
    else if (preset) this.board.take(PRESETS[Number(preset)]);
    else if (act === 'reset') this.board.resetAll();
    else if (act === 'copy') void this.copy();
    else if (act === 'close') {
      this.setVisible(false);
      this.closed();
    }
    button.blur();
    this.sync();
  };

  private async copy(): Promise<void> {
    const text = this.board.report();
    const copied = await copyText(text);
    // Refused, it can still be read and marked by hand.
    this.say(copied ? `Copied.\n${text}` : text, copied ? 4000 : 20000);
  }

  private say(text: string, ms: number): void {
    this.note.textContent = text;
    this.note.hidden = false;
    window.clearTimeout(this.noteTimer);
    this.noteTimer = window.setTimeout(() => {
      this.note.hidden = true;
    }, ms);
  }

  dispose(): void {
    window.clearTimeout(this.noteTimer);
    this.board.restore();
    this.root.remove();
  }
}
