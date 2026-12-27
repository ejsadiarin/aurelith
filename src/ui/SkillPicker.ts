/** Click a key, take another skill for it (#176): one popup for the bar and the Training Grounds' key list. */
import './skillPicker.css';
import { besideName, pairAllows, weaponAllows, type Beside } from '../game/builds';
import { SPELLS } from '../game/content';
import { GUARD_SLOT, LOADOUT_ARTS, SLOT_NAME, ULTIMATES, fitsSlot, isLent, slotKind, type LoadoutArt } from '../game/loadout';
import type { Pilgrim } from '../game/Pilgrim';
import type { SpellId } from '../game/types';
import { pictured } from './icons';
import { weaponIcon } from './weapons';

/** One of the ten loadout slots, or the key of the Ultimate. */
export type PickSlot = number | 'ultimate';

export interface SkillPickerHooks {
  pilgrim: () => Pilgrim | null;
  keyOf: (slot: PickSlot) => string;
  choose: (slot: PickSlot, art: SpellId) => void;
}

/** Whatever opens the popup: a press on it is its own business, not a press beside the popup. */
const OPENERS = '.spell-slot, [data-pick]';
const GAP = 12;

export class SkillPicker {
  private readonly root = document.createElement('div');
  private slot: PickSlot | null = null;
  private anchor: HTMLElement | null = null;

  constructor(private readonly hooks: SkillPickerHooks) {
    this.root.className = 'skill-picker';
    this.root.setAttribute('role', 'dialog');
    this.root.hidden = true;
    document.body.append(this.root);
    this.root.addEventListener('click', this.onClick);
    window.addEventListener('keydown', this.onKey, true);
    window.addEventListener('pointerdown', this.onPress, true);
    window.addEventListener('resize', this.close);
  }

  isOpen(): boolean {
    return this.slot !== null;
  }

  /** Beside `anchor`; the key that is open already closes it. */
  toggle(slot: PickSlot, anchor: HTMLElement): void {
    if (this.slot === slot && this.anchor === anchor) return this.close();
    const pilgrim = this.hooks.pilgrim();
    if (!pilgrim) return this.close();
    this.anchor?.classList.remove('is-picking');
    this.slot = slot;
    this.anchor = anchor;
    anchor.classList.add('is-picking');
    this.render(pilgrim, slot);
    this.root.hidden = false;
    // The skill on the key is in sight, whichever weapon it comes from.
    this.root.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'center' });
    this.place(anchor);
  }

  readonly close = (): void => {
    this.anchor?.classList.remove('is-picking');
    this.slot = this.anchor = null;
    this.root.hidden = true;
  };

  private render(pilgrim: Pilgrim, slot: PickSlot): void {
    const pool: readonly SpellId[] = slot === 'ultimate' ? ULTIMATES : LOADOUT_ARTS.filter((art) => fitsSlot(art, slot));
    const known = pool.filter((art) => pairAllows(art, pilgrim.family, slot === GUARD_SLOT && pilgrim.beside !== 'shield' ? null : pilgrim.beside));
    const ready = known.filter((art) => pilgrim.abilityUnlocked(art));
    const now = slot === 'ultimate' ? pilgrim.ultimate : pilgrim.loadout[slot];
    const groups = ([pilgrim.family, pilgrim.beside] as Array<Beside | null>)
      .filter((family) => family !== null)
      .map((family) => ({ family, arts: ready.filter((art) => (pilgrim.beside === 'shield' && !weaponAllows(art, pilgrim.family) ? 'shield' : pilgrim.wielder(art)) === family) }))
      .filter(({ arts }) => arts.length > 0);
    const row = (art: SpellId, family: Beside): string => {
      const at = pilgrim.loadout.indexOf(art as LoadoutArt);
      const elsewhere = at >= 0 && at !== slot;
      return `<button type="button" class="sp-art" data-art="${art}" data-ui aria-pressed="${art === now}" title="${SPELLS[art].description}${elsewhere ? ' The two keys change places.' : ''}">
          ${pictured(art, SPELLS[art].glyph)}<b>${SPELLS[art].name}</b>${elsewhere ? `<kbd>${this.hooks.keyOf(at)}</kbd>` : ''}<i title="${besideName(family)}">${weaponIcon(family)}</i></button>`;
    };
    const what = slot === 'ultimate' ? 'Ultimate' : SLOT_NAME[slotKind(slot)];
    // #215: one key for the second weapon, two for a shield.
    const lent = typeof slot === 'number' ? pilgrim.loadout.find((art, i) => i !== slot && isLent(art, pilgrim.family)) : null;
    const asleep = known.length - ready.length;
    this.root.setAttribute('aria-label', `${what} for key ${this.hooks.keyOf(slot)}`);
    this.root.innerHTML = `
      <header><kbd>${this.hooks.keyOf(slot)}</kbd><b>${what}</b><small>${now ? SPELLS[now].name : 'Empty'}</small>${groups.length > 1 ? `<span>${groups.map(({ family }) => `<button type="button" data-jump="${family}" data-ui title="${besideName(family)}">${weaponIcon(family)}</button>`).join('')}</span>` : ''}</header>
      <div class="sp-list">
        ${groups.map(({ family, arts }) => `<h5 data-group="${family}">${weaponIcon(family)}${besideName(family)}${family === pilgrim.beside && slotKind(Number(slot)) === 'skill' ? `<small>${family === 'shield' ? 'two keys' : 'one key'}${lent ? `, now ${SPELLS[lent].name}` : ''}</small>` : ''}</h5><div class="sp-arts">${arts.map((art) => row(art, family)).join('')}</div>`).join('') || '<p>These weapons have none for this key.</p>'}
        ${asleep ? `<p>${asleep} more to kindle in the Constellation.</p>` : ''}
      </div>`;
  }

  /** Above a key of the bar; left of the Training panel. */
  private place(anchor: HTMLElement): void {
    const at = anchor.getBoundingClientRect();
    const panel = anchor.closest('#training-panel')?.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = this.root;
    const left = panel ? panel.left - width - GAP : at.left + at.width / 2 - width / 2;
    const top = panel ? at.top + at.height / 2 - height / 2 : at.top - height - GAP;
    const fit = (value: number, size: number, room: number): number => Math.round(Math.max(GAP, Math.min(room - size - GAP, value)));
    this.root.style.left = `${fit(left, width, window.innerWidth)}px`;
    this.root.style.top = `${fit(top, height, window.innerHeight)}px`;
  }

  private readonly onClick = (event: MouseEvent): void => {
    const jump = (event.target as HTMLElement).closest<HTMLElement>('[data-jump]')?.dataset.jump;
    if (jump) this.root.querySelector(`[data-group="${jump}"]`)?.scrollIntoView({ block: 'start' });
    const art = (event.target as HTMLElement).closest<HTMLElement>('[data-art]')?.dataset.art as SpellId | undefined;
    const { slot } = this;
    if (!art || slot === null) return;
    // Closed first: choosing draws the key list anew.
    this.close();
    this.hooks.choose(slot, art);
  };

  /** Esc closes the popup and nothing else. */
  private readonly onKey = (event: KeyboardEvent): void => {
    if (event.code !== 'Escape' || !this.isOpen()) return;
    event.preventDefault();
    event.stopPropagation();
    this.close();
  };

  /** A press beside it closes it, and does not also strike or walk. */
  private readonly onPress = (event: PointerEvent): void => {
    const target = event.target as Element;
    if (!this.isOpen() || this.root.contains(target) || target.closest(OPENERS)) return;
    this.close();
    if (target instanceof HTMLCanvasElement && event.button === 0) event.stopPropagation();
  };

  dispose(): void {
    this.close();
    window.removeEventListener('keydown', this.onKey, true);
    window.removeEventListener('pointerdown', this.onPress, true);
    window.removeEventListener('resize', this.close);
    this.root.remove();
  }
}
