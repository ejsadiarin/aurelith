/**
 * Painted icons (#151): one sheet for arts and things, `scripts/assets/build-icons.ts`.
 * Until the sheet is here, and for whatever is not on it yet, the line glyph shows.
 */
import type { Item } from '../game/types';
import { ART_ICONS, ICON_COLS, ICON_ROWS } from './artIcons';

const place = (id: string): string | null => {
  const at = ART_ICONS[id];
  if (at === undefined) return null;
  const x = ((at % ICON_COLS) / (ICON_COLS - 1)) * 100;
  const y = (Math.floor(at / ICON_COLS) / Math.max(1, ICON_ROWS - 1)) * 100;
  return `${x.toFixed(3)}% ${y.toFixed(3)}%`;
};

export const hasPicture = (id: string): boolean => ART_ICONS[id] !== undefined;

/** Fetch the sheet; `has-painted-icons` on the body turns the pictures on. */
export function loadIcons(base: string): void {
  const url = `${base}assets/icons/arts.webp`;
  const image = new Image();
  image.onload = () => {
    const root = document.documentElement.style;
    root.setProperty('--icon-sheet', `url("${image.src}")`);
    root.setProperty('--icon-size', `${ICON_COLS * 100}% ${ICON_ROWS * 100}%`);
    document.body.classList.add('has-painted-icons');
  };
  image.src = url;
}

/** Show the picture of `id` in this element, over its glyph; null clears it. */
export function paintIcon(element: HTMLElement | null, id: string | null): void {
  if (!element) return;
  const at = id === null ? null : place(id);
  element.classList.toggle('is-painted', at !== null);
  element.style.backgroundPosition = at ?? '';
}

/** Which picture a relic has: a weapon its own family's, else that of its slot. */
export const iconFor = (item: Item): string => (item.slot === 'weapon' ? `item-${item.family ?? 'staff'}` : `item-${item.slot}`);

/** Markup: the picture, with the glyph for when there is none. */
export function pictured(id: string, glyph: string): string {
  const at = place(id);
  return `<span class="picture${at ? ' is-painted' : ''}"${at ? ` style="background-position:${at}"` : ''}><svg><use href="#${glyph}"></use></svg></span>`;
}
