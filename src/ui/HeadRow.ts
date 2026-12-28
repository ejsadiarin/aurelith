/**
 * #227: what a fighter has running and what they suffer from, as round icons over their head: troubles first, rimmed in
 * red, then what helps them, rimmed in gold, each with a ring that runs down. One row for the hero, one for a rival.
 */
import { chipPicture, type ChipId } from '../combat/elements/StatusChips';
import type { SpellId } from '../game/types';
import { paintIcon } from './icons';

export interface HeadSign {
  id: ChipId | SpellId;
  /** A trouble has a chip's picture, a help its skill's. */
  bad: boolean;
  /** Share of its time left, 0…1. */
  left: number;
}

const MOST = 7;

interface Slot {
  root: HTMLElement;
  icon: HTMLElement;
  key: string;
  left: number;
}

export class HeadRow {
  private readonly root = document.createElement('div');
  private readonly slots: Slot[] = [];
  private shown = false;

  constructor(layer: HTMLElement) {
    this.root.className = 'head-row';
    this.root.hidden = true;
    this.root.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < MOST; i++) {
      const root = document.createElement('span');
      root.className = 'head-sign';
      root.hidden = true;
      const icon = document.createElement('i');
      root.append(icon);
      this.root.append(root);
      this.slots.push({ root, icon, key: '', left: -1 });
    }
    layer.append(this.root);
  }

  /** Which signs stand there; a few times a second is enough. */
  fill(signs: readonly HeadSign[]): void {
    for (let i = 0; i < MOST; i++) {
      const slot = this.slots[i];
      const sign = signs[i];
      const key = sign ? `${sign.bad ? '-' : '+'}${sign.id}` : '';
      if (slot.key !== key) {
        slot.key = key;
        slot.root.hidden = !sign;
        if (sign) {
          slot.root.classList.toggle('is-bad', sign.bad);
          slot.icon.classList.remove('is-painted');
          slot.icon.style.cssText = sign.bad ? `background:center/82% no-repeat url(${chipPicture(sign.id as ChipId)})` : '';
          if (!sign.bad) paintIcon(slot.icon, sign.id);
          // It drops in, so a new one is noticed.
          slot.root.style.animation = 'none';
          void slot.root.offsetWidth;
          slot.root.style.animation = '';
        }
      }
      if (!sign) continue;
      const left = Math.round(Math.max(0, Math.min(1, sign.left)) * 60) / 60;
      if (left !== slot.left) {
        slot.left = left;
        slot.root.style.setProperty('--left', String(left));
      }
    }
    this.shown = signs.length > 0;
  }

  /** Where the head is on the screen; null hides the row. */
  place(at: { x: number; y: number } | null): void {
    const show = this.shown && at !== null;
    if (this.root.hidden === show) this.root.hidden = !show;
    if (show) this.root.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px) translate(-50%, -100%)`;
  }
}
