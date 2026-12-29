import './pinSign.css';
import type { Pin } from './map/pin';
import { distanceText, onEdge } from './map/pin';

/** Room kept free at the sides, for the bars, the minimap and the skills, CSS px. */
const FREE = { side: 70, top: 120, foot: 190 } as const;

/**
 * The pin in the view (#253): a small mark over the pinned spot with the metres to it, on the edge of the picture and pointing the
 * way when the spot is out of sight. Moves by transform alone, and its text changes in steps of 5 m.
 */
export class PinSign {
  private root: HTMLElement | null = null;
  private text!: HTMLElement;
  private shown = '';
  private seen = false;

  /** `x`, `y`: the spot on the page from its middle, px; `behind`: it lies behind the eye. */
  update(pin: Readonly<Pin> | null, x: number, y: number, behind: boolean, metres: number): void {
    if (!pin) {
      if (this.seen) this.root!.hidden = true;
      this.seen = false;
      return;
    }
    const root = this.root ?? this.build();
    if (!this.seen) root.hidden = false;
    this.seen = true;
    const [w, h] = [window.innerWidth, window.innerHeight];
    // The free box is not in the middle: the skills take more at the foot than the bars at the top.
    const drop = (FREE.foot - FREE.top) / 2;
    const at = onEdge(x, y + drop, behind, w / 2 - FREE.side, (h - FREE.foot - FREE.top) / 2);
    root.style.transform = `translate(${(w / 2 + at.x).toFixed(1)}px, ${(h / 2 + at.y - drop).toFixed(1)}px)`;
    root.classList.toggle('is-out', at.out);
    root.classList.toggle('is-low', at.out && at.y > 0);
    if (at.out) root.style.setProperty('--way', `${Math.atan2(at.y, at.x).toFixed(2)}rad`);
    const text = distanceText(metres);
    if (text !== this.shown) this.text.textContent = this.shown = text;
  }

  private build(): HTMLElement {
    const root = document.createElement('div');
    root.className = 'pin-sign';
    root.setAttribute('aria-hidden', 'true');
    root.innerHTML = '<i></i><svg viewBox="-12 -24 24 26"><path d="M0 0C-3 -5 -8 -8.500 -8 -14A8 8 0 0 1 8 -14C8 -8.500 3 -5 0 0Z"/><circle cx="0" cy="-14" r="3"/></svg><b></b>';
    document.body.append(root);
    this.text = root.querySelector('b')!;
    this.root = root;
    return root;
  }

  dispose(): void {
    this.root?.remove();
    this.root = null;
    this.seen = false;
  }
}
