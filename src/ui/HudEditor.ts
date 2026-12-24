import { HUD_PARTS, HUD_PART_RANGE, HUD_SCALE_RANGE, type HudPart, type SettingsStore } from '../core/settings';
import { STRINGS } from './strings';

const T = STRINGS.settings.hudEditor;

/** Where each part grows from (the fixed corner of its CSS scale); its handle sits on the far side. */
const GRIPS: Record<HudPart, { selector: string; anchor: readonly [number, number]; grip: readonly [number, number] }> = {
  bar: { selector: '.hotbar-wrap', anchor: [0.5, 1], grip: [1, 0] },
  map: { selector: '.side-left', anchor: [1, 0], grip: [0, 1] },
  vitals: { selector: '#hud-vitals', anchor: [0, 0], grip: [1, 1] },
  objective: { selector: '.objective-card', anchor: [1, 0], grip: [0, 1] },
  buttons: { selector: '.utility-rail', anchor: [1, 0], grip: [0, 1] },
  target: { selector: '#target-ui', anchor: [0.5, 0], grip: [1, 1] },
};

const pct = (value: number): string => `${Math.round(value * 100)}%`;

interface Drag {
  part: HudPart;
  pointer: number;
  x: number;
  y: number;
  /** Pointer to anchor when the drag began, in pixels. */
  reach: number;
  size: number;
}

/**
 * The HUD editor (#151): a layer over the live HUD with a frame round each part.
 * Dragging a frame's corner, or the sliders, resizes that part; sizes go straight
 * into the settings store, so the HUD follows and they are saved.
 */
export class HudEditor {
  private readonly root: HTMLElement;
  private readonly frames = new Map<HudPart, HTMLElement>();
  private readonly partLabel: HTMLElement;
  private readonly partRange: HTMLInputElement;
  private readonly wholeRange: HTMLInputElement;
  private readonly unsubscribe: () => void;
  private selected: HudPart = 'bar';
  private drag: Drag | null = null;
  private raf = 0;

  constructor(
    private readonly store: SettingsStore,
    private readonly limit: (part: HudPart) => number,
  ) {
    const root = document.createElement('div');
    root.id = 'hud-editor';
    root.className = 'hud-editor hidden';
    root.innerHTML = `
      ${HUD_PARTS.map((part) => `<div class="hud-frame" data-part="${part}" data-grip="${GRIPS[part].grip.join('')}"><button type="button" class="hud-frame-name" data-pick="${part}">${T.parts[part]}</button><i class="hud-grip" data-drag="${part}"></i></div>`).join('')}
      <section class="hud-editor-card" role="dialog" aria-labelledby="hud-editor-title">
        <h2 id="hud-editor-title">${T.title}</h2>
        <p>${T.hint}</p>
        <label><span data-el="part"></span><input type="range" data-range="part" min="${HUD_PART_RANGE.min}" max="${HUD_PART_RANGE.max}" step="0.01" /><output></output></label>
        <label><span>${T.whole}</span><input type="range" data-range="whole" min="${HUD_SCALE_RANGE.min}" max="${HUD_SCALE_RANGE.max}" step="0.01" /><output></output></label>
        <footer>
          <button type="button" data-act="reset">${T.reset}</button>
          <button type="button" class="is-primary" data-act="done">${T.done}</button>
        </footer>
      </section>`;
    document.body.appendChild(root);
    this.root = root;
    for (const part of HUD_PARTS) this.frames.set(part, root.querySelector<HTMLElement>(`.hud-frame[data-part="${part}"]`)!);
    this.partLabel = root.querySelector<HTMLElement>('[data-el="part"]')!;
    this.partRange = root.querySelector<HTMLInputElement>('[data-range="part"]')!;
    this.wholeRange = root.querySelector<HTMLInputElement>('[data-range="whole"]')!;
    root.addEventListener('pointerdown', this.onDown);
    root.addEventListener('pointermove', this.onMove);
    root.addEventListener('pointerup', this.onUp);
    root.addEventListener('pointercancel', this.onUp);
    root.addEventListener('click', this.onClick);
    root.addEventListener('input', this.onInput);
    window.addEventListener('keydown', this.onKey, true);
    this.unsubscribe = store.on('interface', () => this.sync());
  }

  get isOpen(): boolean {
    return !this.root.classList.contains('hidden');
  }

  open(): void {
    if (this.isOpen) return;
    this.root.classList.remove('hidden');
    document.body.classList.add('hud-editing');
    this.select('bar');
    this.partRange.focus({ preventScroll: true });
    const follow = (): void => {
      this.place();
      this.raf = requestAnimationFrame(follow);
    };
    follow();
  }

  close(): void {
    if (!this.isOpen) return;
    cancelAnimationFrame(this.raf);
    this.drag = null;
    this.root.classList.add('hidden');
    document.body.classList.remove('hud-editing');
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }

  private size(part: HudPart): number {
    return Math.min(this.store.get().interface[`${part}Scale`], this.limit(part));
  }

  private resize(part: HudPart, size: number): void {
    const wanted = Math.min(this.limit(part), Math.max(HUD_PART_RANGE.min, size));
    this.store.set(`interface.${part}Scale`, Math.floor(wanted * 100) / 100);
  }

  private select(part: HudPart): void {
    this.selected = part;
    for (const [id, frame] of this.frames) frame.classList.toggle('is-selected', id === part);
    this.sync();
  }

  private sync(): void {
    if (!this.isOpen) return;
    const show = (range: HTMLInputElement, value: number): void => {
      range.value = String(value);
      (range.nextElementSibling as HTMLOutputElement).value = pct(value);
    };
    this.partLabel.textContent = T.parts[this.selected];
    show(this.partRange, this.size(this.selected));
    show(this.wholeRange, this.store.get().interface.hudScale);
  }

  /** What is on the screen for a part; the boss's bar stands in for the target's during its fight. */
  private element(part: HudPart): HTMLElement | null {
    const boss = part === 'target' && document.body.classList.contains('boss-fight');
    return document.querySelector<HTMLElement>(boss ? '#boss-ui' : GRIPS[part].selector);
  }

  /** Keep every frame round its part. */
  private place(): void {
    for (const [part, frame] of this.frames) {
      const box = this.element(part)?.getBoundingClientRect();
      const shown = box !== undefined && box.width > 0;
      frame.classList.toggle('hidden', !shown);
      if (!shown) continue;
      frame.style.transform = `translate(${box.left - 4}px, ${box.top - 4}px)`;
      frame.style.width = `${box.width + 8}px`;
      frame.style.height = `${box.height + 8}px`;
    }
  }

  private readonly onDown = (event: PointerEvent): void => {
    const at = event.target as HTMLElement;
    const part = (at.closest<HTMLElement>('[data-part]')?.dataset.part ?? null) as HudPart | null;
    if (!part || event.button !== 0) return;
    this.select(part);
    const box = this.element(part)?.getBoundingClientRect();
    if (!at.dataset.drag || !box) return;
    event.preventDefault();
    const [ax, ay] = GRIPS[part].anchor;
    const x = box.left + box.width * ax;
    const y = box.top + box.height * ay;
    this.drag = { part, pointer: event.pointerId, x, y, reach: Math.max(8, Math.hypot(event.clientX - x, event.clientY - y)), size: this.size(part) };
    this.root.setPointerCapture(event.pointerId);
  };

  private readonly onMove = (event: PointerEvent): void => {
    const drag = this.drag;
    if (!drag || drag.pointer !== event.pointerId) return;
    this.resize(drag.part, (drag.size * Math.hypot(event.clientX - drag.x, event.clientY - drag.y)) / drag.reach);
  };

  private readonly onUp = (event: PointerEvent): void => {
    if (this.drag?.pointer === event.pointerId) this.drag = null;
  };

  private readonly onClick = (event: MouseEvent): void => {
    const button = (event.target as HTMLElement).closest<HTMLElement>('[data-pick], [data-act]');
    if (!button) return;
    if (button.dataset.pick) this.select(button.dataset.pick as HudPart);
    else if (button.dataset.act === 'done') this.close();
    else {
      const next = this.store.snapshot();
      next.interface.hudScale = 1;
      for (const part of HUD_PARTS) next.interface[`${part}Scale`] = 1;
      this.store.replace(next);
      this.sync();
    }
  };

  private readonly onInput = (event: Event): void => {
    const range = event.target as HTMLInputElement;
    if (range.dataset.range === 'whole') this.store.set('interface.hudScale', Number(range.value));
    else this.resize(this.selected, Number(range.value));
    this.sync();
  };

  /** The editor owns the keyboard: Esc leaves, nothing reaches the game. */
  private readonly onKey = (event: KeyboardEvent): void => {
    if (!this.isOpen) return;
    event.stopPropagation();
    if (event.code !== 'Escape') return;
    event.preventDefault();
    this.close();
  };

  dispose(): void {
    this.close();
    this.unsubscribe();
    window.removeEventListener('keydown', this.onKey, true);
    this.root.remove();
  }
}
