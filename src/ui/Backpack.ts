/**
 * The backpack grid (#58) inside the Reliquary sheet: 30 slots in grid order,
 * rarity frames, stack counts, a hover tooltip that compares with what is worn,
 * a detail card (equip / drink, discard with confirmation), sort, drag onto a
 * gear slot, right-click or double-click to equip or drink. Keepsakes (the
 * kindled Halo Stones) are shown below and never take a slot.
 */
import { iconFor, pictured } from './icons';
import { RARITY_META, SLOT_META, itemScore, itemTraits, statLines } from '../game/content';
import { BAG_CAPACITY, CONSUMABLES, type BagEntry } from '../game/inventory';
import type { Pilgrim } from '../game/Pilgrim';
import type { Item, ShrineId } from '../game/types';

export interface BackpackCallbacks {
  onEquip: (uid: string) => void;
  onUse: (uid: string) => void;
  onDiscard: (uid: string) => void;
  onSort: () => void;
}

const KEEPSAKES: { id: ShrineId; name: string; lore: string }[] = [
  { id: 'verdant', name: 'Ember of the Stone of Moss', lore: 'A warm green seed of light, given when the first Halo Stone sang.' },
  { id: 'tide', name: 'Ember of the Stone of Tide', lore: 'It sloshes like water but never spills. The Tide Stone remembers.' },
  { id: 'sun', name: 'Ember of the Stone of Embers', lore: 'Hot to hold. The last ember of a sun that refused to go out.' },
];

const DRAG_TYPE = 'application/x-aurelith-bag';

function escapeHtml(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

function entryIcon(entry: BagEntry): string {
  return entry.kind === 'gear' ? SLOT_META[entry.item.slot].icon : CONSUMABLES[entry.id].icon;
}

function compareLines(item: Item, current: Item | null): string {
  const figure = (value: string): number => Number(value.replace('+', '').replace('%', ''));
  const worn = new Map(current ? statLines(current).map((line) => [line.key, figure(line.value)]) : []);
  return statLines(item)
    .map((line) => {
      const delta = figure(line.value) - (worn.get(line.key) ?? 0);
      return `<span class="${delta > 0 ? 'up' : delta < 0 ? 'down' : 'same'}">${line.label} <strong>${line.value}</strong></span>`;
    })
    .join('');
}

export class BackpackView {
  private pilgrim: Pilgrim | null = null;
  private selected: string | null = null;
  private confirming: string | null = null;
  private dragging: string | null = null;
  private keyLabel = 'B';
  private readonly tooltip: HTMLElement;

  constructor(
    private readonly grid: HTMLElement,
    private readonly keepsakes: HTMLElement,
    private readonly detail: HTMLElement,
    private readonly count: HTMLElement,
    private readonly equippedList: HTMLElement,
    private readonly pence: HTMLElement,
    sortButton: HTMLElement,
    private readonly callbacks: BackpackCallbacks,
  ) {
    this.tooltip = document.createElement('div');
    this.tooltip.className = 'bag-tooltip hidden';
    this.tooltip.setAttribute('role', 'tooltip');
    document.body.appendChild(this.tooltip);

    sortButton.addEventListener('click', () => {
      this.confirming = null;
      this.callbacks.onSort();
    });
    this.grid.addEventListener('click', (event) => {
      const uid = this.cellUid(event.target);
      if (!uid) return;
      this.selected = uid;
      this.confirming = null;
      this.refresh();
    });
    this.grid.addEventListener('dblclick', (event) => {
      const uid = this.cellUid(event.target);
      if (uid) this.activate(uid);
    });
    this.grid.addEventListener('contextmenu', (event) => {
      const uid = this.cellUid(event.target);
      event.preventDefault();
      if (uid) this.activate(uid);
    });
    this.grid.addEventListener('mouseover', (event) => {
      const cell = (event.target as HTMLElement).closest<HTMLElement>('.bag-cell[data-uid]');
      if (cell && !this.dragging) this.showTooltip(cell);
    });
    this.grid.addEventListener('mouseleave', () => this.hideTooltip());
    this.grid.addEventListener('mouseout', (event) => {
      const to = event.relatedTarget as HTMLElement | null;
      if (!to || !to.closest('.bag-cell[data-uid]')) this.hideTooltip();
    });
    this.keepsakes.addEventListener('mouseover', (event) => {
      const cell = (event.target as HTMLElement).closest<HTMLElement>('.bag-cell[data-keepsake]');
      if (cell) this.showTooltip(cell);
    });
    this.keepsakes.addEventListener('mouseleave', () => this.hideTooltip());

    // Drag a relic onto a gear slot (or anywhere on the worn column) to equip it.
    this.grid.addEventListener('dragstart', (event) => {
      const uid = this.cellUid(event.target);
      if (!uid || !event.dataTransfer) return;
      this.dragging = uid;
      this.hideTooltip();
      event.dataTransfer.setData(DRAG_TYPE, uid);
      event.dataTransfer.setData('text/plain', uid);
      event.dataTransfer.effectAllowed = 'move';
      const entry = this.entry(uid);
      if (entry?.kind === 'gear') {
        this.equippedList.querySelector(`[data-slot="${entry.item.slot}"]`)?.classList.add('is-drop-target');
      }
    });
    this.grid.addEventListener('dragend', () => this.endDrag());
    this.equippedList.addEventListener('dragover', (event) => {
      const entry = this.dragging ? this.entry(this.dragging) : undefined;
      if (entry?.kind !== 'gear') return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    });
    this.equippedList.addEventListener('drop', (event) => {
      const uid = event.dataTransfer?.getData(DRAG_TYPE) || this.dragging;
      event.preventDefault();
      this.endDrag();
      const entry = uid ? this.entry(uid) : undefined;
      if (entry?.kind !== 'gear') return;
      this.callbacks.onEquip(entry.uid);
    });

    this.detail.addEventListener('click', (event) => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-bag-action]');
      if (!button || !this.selected) return;
      const uid = this.selected;
      switch (button.dataset.bagAction) {
        case 'equip':
        case 'use':
          this.activate(uid);
          break;
        case 'discard':
          this.confirming = uid;
          this.refresh();
          break;
        case 'confirm-discard':
          this.confirming = null;
          this.selected = null;
          this.callbacks.onDiscard(uid);
          break;
        case 'keep':
          this.confirming = null;
          this.refresh();
          break;
      }
    });
  }

  setKeyLabel(label: string): void {
    this.keyLabel = label;
  }

  get selection(): string | null {
    return this.selected;
  }

  select(uid: string | null): void {
    this.selected = uid;
    this.confirming = null;
    this.refresh();
  }

  /** The discard confirmation for the selected entry (debug / check surface). */
  get confirmingDiscard(): string | null {
    return this.confirming;
  }

  render(pilgrim: Pilgrim): void {
    this.pilgrim = pilgrim;
    this.refresh();
  }

  close(): void {
    this.hideTooltip();
    this.confirming = null;
    this.endDrag();
  }

  dispose(): void {
    this.tooltip.remove();
  }

  private entry(uid: string): BagEntry | undefined {
    return this.pilgrim?.bag.find((entry) => entry.uid === uid);
  }

  private cellUid(target: EventTarget | null): string | null {
    return (target as HTMLElement | null)?.closest<HTMLElement>('.bag-cell[data-uid]')?.dataset.uid ?? null;
  }

  private activate(uid: string): void {
    const entry = this.entry(uid);
    if (!entry) return;
    this.hideTooltip();
    this.confirming = null;
    if (entry.kind === 'gear') this.callbacks.onEquip(uid);
    else this.callbacks.onUse(uid);
  }

  private endDrag(): void {
    this.dragging = null;
    this.equippedList.querySelectorAll('.is-drop-target').forEach((el) => el.classList.remove('is-drop-target'));
  }

  private refresh(): void {
    const pilgrim = this.pilgrim;
    if (!pilgrim) return;
    if (this.selected && !this.entry(this.selected)) this.selected = null;
    const cells: string[] = [];
    for (let i = 0; i < Math.max(BAG_CAPACITY, pilgrim.bag.length); i += 1) {
      const entry = pilgrim.bag[i];
      if (!entry) {
        cells.push('<div class="bag-cell is-empty" aria-hidden="true"></div>');
        continue;
      }
      const rarity = entry.kind === 'gear' ? entry.item.rarity : CONSUMABLES[entry.id].rarity;
      const meta = RARITY_META[rarity];
      let badge = '';
      if (entry.kind === 'consumable') badge = `<span class="bag-count">${entry.count}</span>`;
      else {
        const worn = pilgrim.equipped[entry.item.slot];
        if (!worn || itemScore(entry.item) > itemScore(worn)) badge = '<span class="bag-up" title="Stronger than what you wear">▲</span>';
      }
      const name = entry.kind === 'gear' ? entry.item.name : CONSUMABLES[entry.id].name;
      cells.push(`<button type="button" class="bag-cell rarity-${rarity}${entry.uid === this.selected ? ' is-selected' : ''}" style="--rarity:${meta.color}" data-uid="${escapeHtml(entry.uid)}" data-kind="${entry.kind}" draggable="${entry.kind === 'gear'}" aria-label="${escapeHtml(name)}" data-ui>
        ${pictured(entry.kind === 'gear' ? iconFor(entry.item) : `item-${entry.id}`, entryIcon(entry))}${badge}
      </button>`);
    }
    this.grid.innerHTML = cells.join('');
    this.count.textContent = `${pilgrim.bag.length} / ${BAG_CAPACITY}`;
    this.pence.textContent = `${pilgrim.purse.pence.toLocaleString('en-US')} sunpence`;
    this.count.classList.toggle('is-full', pilgrim.bag.length >= BAG_CAPACITY);

    this.keepsakes.innerHTML = KEEPSAKES.map((keepsake) => {
      const lit = pilgrim.litShrines[keepsake.id];
      return `<div class="bag-cell keepsake${lit ? ' is-lit' : ' is-dim'}" data-keepsake="${keepsake.id}" style="--rarity:${RARITY_META.legendary.color}">
        <svg><use href="#i-halo"></use></svg>${lit ? '<span class="bag-count">1</span>' : ''}
      </div>`;
    }).join('');

    this.renderDetail();
  }

  private renderDetail(): void {
    const pilgrim = this.pilgrim;
    const entry = this.selected ? this.entry(this.selected) : undefined;
    if (!pilgrim || !entry) {
      this.detail.innerHTML = `<p class="bag-hint">Click a relic to inspect it. Double-click or right-click to equip or drink; drag a relic onto its slot to wear it. ${escapeHtml(this.keyLabel)} or Esc closes the backpack.</p>`;
      return;
    }
    const body = this.describe(entry, pilgrim);
    const name = entry.kind === 'gear' ? entry.item.name : CONSUMABLES[entry.id].name;
    const actions =
      this.confirming === entry.uid
        ? `<p class="bag-confirm">Discard ${escapeHtml(name)}${entry.kind === 'consumable' && entry.count > 1 ? ` ×${entry.count}` : ''} for good?</p>
           <div class="bag-actions">
             <button type="button" class="bag-btn is-danger" data-bag-action="confirm-discard" data-ui>Discard</button>
             <button type="button" class="bag-btn" data-bag-action="keep" data-ui>Keep</button>
           </div>`
        : `<div class="bag-actions">
             ${entry.kind === 'consumable' && !CONSUMABLES[entry.id].heal ? '' : `<button type="button" class="bag-btn is-primary" data-bag-action="${entry.kind === 'gear' ? 'equip' : 'use'}" data-ui>${entry.kind === 'gear' ? 'Equip' : 'Drink'}</button>`}
             <button type="button" class="bag-btn" data-bag-action="discard" data-ui>Discard</button>
           </div>`;
    const rarity = entry.kind === 'gear' ? entry.item.rarity : CONSUMABLES[entry.id].rarity;
    this.detail.innerHTML = `<article class="bag-card" style="--rarity:${RARITY_META[rarity].color}">${body}${actions}</article>`;
  }

  private describe(entry: BagEntry, pilgrim: Pilgrim): string {
    if (entry.kind === 'gear') {
      const item = entry.item;
      const meta = RARITY_META[item.rarity];
      const worn = pilgrim.equipped[item.slot];
      const wornLine = worn ? `Worn: ${escapeHtml(worn.name)} · ${itemScore(worn)}` : 'Nothing worn in this slot';
      return `<p class="bag-kind">${meta.label} ${SLOT_META[item.slot].label} · level ${item.level}</p>
             ${itemTraits(item) ? `<p class="bag-kind">${itemTraits(item)}</p>` : ''}
        <h4 class="bag-name">${escapeHtml(item.name)} <span class="bag-score">${itemScore(item)}</span></h4>
        <div class="bag-stats">${compareLines(item, worn)}</div>
        <p class="bag-worn">${wornLine}</p>
        <p class="bag-flavor">${escapeHtml(item.flavor)}</p>`;
    }
    const meta = CONSUMABLES[entry.id];
    return `<p class="bag-kind">${RARITY_META[meta.rarity].label} ${meta.find ? 'find' : 'consumable'} · stack ${entry.count} / ${meta.maxStack}</p>
      <h4 class="bag-name">${escapeHtml(meta.name)}</h4>
      ${meta.food ? `<div class="bag-stats"><span class="up">${escapeHtml(meta.food)} <strong>love it</strong></span></div>` : meta.find ? `<div class="bag-stats"><span>Found: <strong>${escapeHtml(meta.find)}</strong></span></div>` : `<div class="bag-stats"><span class="up">Restores <strong>${Math.round(meta.heal * 100)}%</strong> Vitality</span><span class="up">and <strong>${Math.round(meta.focus * 100)}%</strong> Focus</span></div>`}
      <p class="bag-flavor">${escapeHtml(meta.flavor)}</p>`;
  }

  private showTooltip(cell: HTMLElement): void {
    const pilgrim = this.pilgrim;
    if (!pilgrim) return;
    let html = '';
    let color = RARITY_META.common.color;
    if (cell.dataset.uid) {
      const entry = this.entry(cell.dataset.uid);
      if (!entry) return;
      const rarity = entry.kind === 'gear' ? entry.item.rarity : CONSUMABLES[entry.id].rarity;
      color = RARITY_META[rarity].color;
      const hint = entry.kind === 'gear' ? 'Right-click or drag onto its slot to equip' : CONSUMABLES[entry.id].food ? 'Stand still near an animal to feed it' : CONSUMABLES[entry.id].find ? 'Lastlight’s market wants it' : 'Right-click to drink';
      html = `${this.describe(entry, pilgrim)}<p class="bag-tip-hint">${hint}</p>`;
    } else if (cell.dataset.keepsake) {
      const keepsake = KEEPSAKES.find((k) => k.id === cell.dataset.keepsake);
      if (!keepsake) return;
      const lit = pilgrim.litShrines[keepsake.id];
      color = RARITY_META.legendary.color;
      html = `<p class="bag-kind">Keepsake · quest</p>
        <h4 class="bag-name">${escapeHtml(lit ? keepsake.name : 'An unkindled Halo Stone')}</h4>
        <p class="bag-flavor">${escapeHtml(lit ? keepsake.lore : 'Awaken this Halo Stone to carry its ember.')}</p>`;
    }
    this.tooltip.innerHTML = html;
    this.tooltip.style.setProperty('--rarity', color);
    this.tooltip.classList.remove('hidden');
    const rect = cell.getBoundingClientRect();
    const tip = this.tooltip.getBoundingClientRect();
    let left = rect.right + 10;
    if (left + tip.width > window.innerWidth - 8) left = rect.left - tip.width - 10;
    const top = Math.min(Math.max(8, rect.top), window.innerHeight - tip.height - 8);
    this.tooltip.style.left = `${Math.max(8, left)}px`;
    this.tooltip.style.top = `${top}px`;
  }

  hideTooltip(): void {
    this.tooltip.classList.add('hidden');
  }
}
