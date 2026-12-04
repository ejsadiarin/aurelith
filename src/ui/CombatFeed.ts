import type { CombatEventBus, HitEvent } from '../core/events';

const LINES = 6;
const LIFE_MS = 6000;

/**
 * Settings → Combat log (#9): a compact feed of the last few hits under the
 * vitals. Pooled DOM lines, fed by the `hit` bus.
 */
export class CombatFeed {
  private readonly root: HTMLOListElement;
  private readonly lines: HTMLLIElement[] = [];
  private readonly stamps: number[] = [];
  private enabled = false;
  private unsubscribe: (() => void) | null = null;
  private timer = 0;

  constructor(
    private readonly events: CombatEventBus,
    private readonly nameOf: (hit: HitEvent) => string,
  ) {
    this.root = document.createElement('ol');
    this.root.className = 'combat-feed hidden';
    this.root.setAttribute('aria-label', 'Combat log');
    for (let i = 0; i < LINES; i++) {
      const line = document.createElement('li');
      this.root.appendChild(line);
      this.lines.push(line);
      this.stamps.push(0);
    }
    document.getElementById('ui')?.appendChild(this.root);
  }

  setEnabled(enabled: boolean): void {
    if (enabled === this.enabled) return;
    this.enabled = enabled;
    this.root.classList.toggle('hidden', !enabled);
    if (enabled) {
      this.unsubscribe = this.events.on('hit', (hit) => this.push(hit));
      this.timer = window.setInterval(() => this.fade(), 500);
    } else {
      this.unsubscribe?.();
      this.unsubscribe = null;
      window.clearInterval(this.timer);
    }
  }

  private push(hit: HitEvent): void {
    // Shift lines down; newest on top.
    for (let i = LINES - 1; i > 0; i--) {
      this.lines[i].textContent = this.lines[i - 1].textContent;
      this.lines[i].className = this.lines[i - 1].className;
      this.stamps[i] = this.stamps[i - 1];
    }
    const source = hit.source.replace(/^tidal(\d+)$/, 'water form $1');
    this.lines[0].textContent = `${source} → ${this.nameOf(hit)}  ${hit.amount}${hit.crit ? '!' : ''}`;
    this.lines[0].className = hit.crit ? 'is-crit' : '';
    this.stamps[0] = performance.now();
  }

  private fade(): void {
    const now = performance.now();
    for (let i = 0; i < LINES; i++) {
      this.lines[i].classList.toggle('is-old', now - this.stamps[i] > LIFE_MS);
    }
  }

  dispose(): void {
    this.setEnabled(false);
    this.root.remove();
  }
}
