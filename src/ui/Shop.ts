/**
 * The market's sheet (#236): what is for sale, what is taken in trade, and what
 * is in your backpack. The rules and prices are `src/game/market.ts`.
 */
import './shop.css';
import { iconFor, pictured } from './icons';
import { itemScore, itemTraits, RARITY_META, SLOT_META } from '../game/content';
import { CONSUMABLES, countOf, type BagEntry, type ConsumableId } from '../game/inventory';
import { nameOfGain, offerFor, PRICE, refusalOf, relicPrice, shelves, TRADES, type Refusal } from '../game/market';
import { STORES, type StoreId } from '../game/stores';
import { SUITS, type SuitId } from '../game/suits';
import type { Pilgrim } from '../game/Pilgrim';
import type { Item, Rarity } from '../game/types';

export type ShopWish = { what: 'relic' | 'stack' | 'trade' | 'gift' | 'serve' | 'suit'; id: string } | { what: 'sell'; id: string; all: boolean };

const WHY: Record<Refusal, string> = { money: 'Too little sunpence', room: 'Backpack full', things: 'Not enough yet', gone: 'Gone for now' };
const GOODS: readonly ConsumableId[] = ['draught'];
const share = (n: number): string => `${Math.round(n * 100)}%`;
const esc = (s: string): string => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const pence = (n: number): string => `<svg class="shop-coin" aria-hidden="true"><use href="#i-pence"></use></svg>${n.toLocaleString('en-US')}`;
const picture = (id: ConsumableId): string => pictured(`item-${id}`, CONSUMABLES[id].icon);

/** Its front as the smith's stand shows it (`scripts/armour-pictures.ts`); the glyph where the file is missing. */
export const suitPicture = (id: SuitId): string => `<span class="suit-picture" style="--suit:url('${import.meta.env.BASE_URL ?? '/'}assets/icons/suit-${id}.webp')"></span>`;

export class ShopView {
  private pilgrim: Pilgrim | null = null;

  constructor(private readonly body: HTMLElement, private readonly purse: HTMLElement, private readonly foot: HTMLElement, private readonly wish: (wish: ShopWish) => void) {
    body.addEventListener('click', (event) => {
      const { what, id, all } = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-what]:not([aria-disabled="true"])')?.dataset ?? {};
      if (!what || !id) return;
      if (what === 'sell') this.wish({ what, id, all: all === '1' });
      else this.wish({ what: what as Exclude<ShopWish['what'], 'sell'>, id });
    });
  }

  /** #284: which shop of Caldrath one stands in, and how often it was looked into; null: Lastlight's market. */
  private store: StoreId | null = null;
  private visits = 0;

  enter(store: StoreId | null): void {
    this.store = store;
    this.visits++;
    for (const e of this.body.querySelectorAll('.shop-list')) e.scrollTop = 0;
  }

  render(pilgrim: Pilgrim, gift: boolean): void {
    this.pilgrim = pilgrim;
    const store = this.store && STORES[this.store];
    const title = store ? store.name : 'Market of Lastlight';
    const sheet = this.body.closest('.sheet')!;
    sheet.setAttribute('aria-label', title);
    sheet.querySelector('h2')!.textContent = title;
    this.body.classList.toggle('is-store', store !== null);
    // The button pressed is made anew: the keyboard stays where it was.
    const { what, id, all } = (document.activeElement as HTMLElement | null)?.dataset ?? {};
    const scrolled = [...this.body.querySelectorAll('.shop-list')].map((e) => e.scrollTop);
    this.purse.innerHTML = `${pence(pilgrim.purse.pence)} <span>sunpence</span>`;
    const relics = shelves(pilgrim).map((item) => this.relic(item)).join('');
    if (store) {
      const wares = [...shelves(pilgrim, this.store).map((item) => this.relic(item)), ...store.goods.map((g) => this.good(g, store.served))].join('');
      const suits = store.suits?.map((id) => this.suit(id)).join('');
      const along = store.carry?.map((g) => this.good(g)).join('');
      this.body.innerHTML = `
      <section><p class="shop-says">${esc(store.says[this.visits % store.says.length])}</p><h3 class="column-label">${store.served ? 'On the card' : 'For sale'}</h3><div class="shop-list">${suits ?? ''}${wares || '<p class="shop-empty">Sold out. Come back a little later.</p>'}</div></section>
      ${along ? `<section><h3 class="column-label">To take along</h3><div class="shop-list">${along}</div></section>` : store.served ? '' : `<section><h3 class="column-label">Your backpack</h3><div class="shop-list">${this.mine()}</div></section>`}`;
      this.foot.textContent = along ? 'What is on the card is brought to your table. The rest is packed for you: a present, perhaps.' : store.served ? 'It is brought to your table and does you good at once.' : store.relics ? 'New pieces lie here every twenty minutes of your journey.' : 'Eat it from your backpack whenever you like.';
    } else this.body.innerHTML = `
      <section><h3 class="column-label">For sale</h3><div class="shop-list">${relics}${GOODS.map((g) => this.good(g)).join('')}
        ${this.row({ picture: picture('apple'), name: 'Food for animals', line: 'Fish, ham and apples. A gift of the town.', what: 'gift', id: 'food', label: 'Take', off: gift ? '' : 'You carry enough' })}</div></section>
      <section><h3 class="column-label">In trade</h3><div class="shop-list">${TRADES.map((t) => this.trade(t)).join('')}</div></section>
      <section><h3 class="column-label">Your backpack</h3><div class="shop-list">${this.mine()}</div></section>`;
    this.body.querySelectorAll('.shop-list').forEach((e, i) => (e.scrollTop = scrolled[i] ?? 0));
    if (what && id) this.body.querySelector<HTMLElement>(`[data-what="${CSS.escape(what)}"][data-id="${CSS.escape(id)}"]${all ? '[data-all]' : ''}`)?.focus({ preventScroll: true });
    if (!store) this.foot.textContent = 'New relics lie here every twenty minutes of your journey. What you wear is never for sale.';
  }

  private row(r: { picture: string; name: string; line: string; more?: string; rarity?: Rarity; what: string; id: string; label: string; off?: string }): string {
    return `<article class="shop-row" style="--rarity:${RARITY_META[r.rarity ?? 'common'].color}">
      <span class="shop-picture">${r.picture}</span>
      <div class="shop-words"><h4>${esc(r.name)}</h4><p>${esc(r.line)}</p>${r.more ?? ''}</div>
      <div class="shop-do"><button type="button" class="bag-btn" data-what="${r.what}" data-id="${esc(r.id)}"${r.off ? ' aria-disabled="true"' : ''} data-ui>${r.label}</button>${r.off ? `<small>${r.off}</small>` : ''}</div>
    </article>`;
  }

  private kind(item: Item): string {
    return `${RARITY_META[item.rarity].label} ${SLOT_META[item.slot].label.toLowerCase()}, ${itemScore(item)} power${itemTraits(item) ? `. ${itemTraits(item)}` : ''}`;
  }

  /** How it stands against what is worn. */
  private against(item: Item): string {
    const worn = this.pilgrim!.equipped[item.slot];
    const more = itemScore(item) - (worn ? itemScore(worn) : 0);
    return `<p class="shop-against ${more > 0 ? 'is-up' : ''}">${more > 0 ? `${more} stronger than` : more < 0 ? `${-more} weaker than` : 'As strong as'} ${worn ? 'what you wear' : 'nothing at all'}</p>`;
  }

  private relic(item: Item): string {
    const p = this.pilgrim!;
    const price = relicPrice(item);
    return this.row({ picture: pictured(iconFor(item), SLOT_META[item.slot].icon), name: item.name, line: this.kind(item), more: this.against(item), rarity: item.rarity, what: 'relic', id: item.id, label: pence(price), off: p.purse.pence < price ? WHY.money : p.bagFull ? WHY.room : '' });
  }

  /** #295: made to measure; once bought it is chosen in the backpack. */
  private suit(id: SuitId): string {
    const p = this.pilgrim!;
    const { name, line, price } = SUITS[id];
    const off = p.harness.owned.includes(id) ? 'Yours already' : p.purse.pence < price ? WHY.money : '';
    return this.row({ picture: suitPicture(id), name, line, more: '<p class="shop-against">Made to measure. Wear it from your backpack.</p>', rarity: 'rare', what: 'suit', id, label: pence(price), off });
  }

  private good(id: ConsumableId, served = false): string {
    const p = this.pilgrim!;
    const m = CONSUMABLES[id];
    return this.row({ picture: picture(id), name: m.name, line: !m.heal && !m.focus ? `${m.flavor} You carry ${countOf(p.bag, id)}.` : `Restores ${m.heal === m.focus ? `${share(m.heal)} Vitality and Focus` : [m.heal && `${share(m.heal)} Vitality`, m.focus && `${share(m.focus)} Focus`].filter(Boolean).join(', ')}. ${served ? m.flavor : `You carry ${countOf(p.bag, id)}.`}`, rarity: m.rarity, what: served ? 'serve' : 'stack', id, label: pence(PRICE[id].buy), off: p.purse.pence < PRICE[id].buy ? WHY.money : '' });
  }

  private trade(t: (typeof TRADES)[number]): string {
    const p = this.pilgrim!;
    const no = refusalOf(p, t);
    const give = t.give.map((g) => {
      const have = countOf(p.bag, g.id);
      return `<li class="${have >= g.count ? 'is-there' : ''}" title="${esc(CONSUMABLES[g.id].find ?? '')}">${picture(g.id)}<span><b>${Math.min(have, g.count)} / ${g.count}</b> ${esc(CONSUMABLES[g.id].name)}</span><small>${esc(CONSUMABLES[g.id].find ?? '')}</small></li>`;
    }).join('');
    return `<article class="shop-trade${no ? '' : ' is-ready'}"><h4>${esc(t.who)}</h4><p>${esc(t.line)}</p><ul>${give}</ul>
      <div class="shop-gain"><span>${esc(nameOfGain(t.get))}</span><button type="button" class="bag-btn${no ? '' : ' is-primary'}" data-what="trade" data-id="${t.id}"${no ? ' aria-disabled="true"' : ''} data-ui>Trade</button></div>${no ? `<small>${WHY[no]}</small>` : ''}</article>`;
  }

  private mine(): string {
    const wanted = this.pilgrim!.bag.filter((e) => offerFor(e) > 0);
    if (!wanted.length) return '<p class="shop-empty">Nothing here that anybody would buy. Relics you do not wear, Hollow Glass, Sunshells and Mooncaps are all wanted.</p>';
    return wanted.map((e) => this.sale(e)).join('');
  }

  private sale(e: BagEntry): string {
    const each = offerFor(e);
    if (e.kind === 'gear') return this.row({ picture: pictured(iconFor(e.item), SLOT_META[e.item.slot].icon), name: e.item.name, line: this.kind(e.item), more: this.against(e.item), rarity: e.item.rarity, what: 'sell', id: e.uid, label: `Sell ${pence(each)}` });
    const m = CONSUMABLES[e.id];
    return `<article class="shop-row" style="--rarity:${RARITY_META[m.rarity].color}"><span class="shop-picture">${picture(e.id)}<b class="bag-count">${e.count}</b></span>
      <div class="shop-words"><h4>${esc(m.name)}</h4><p>${each} sunpence each</p></div>
      <div class="shop-do"><button type="button" class="bag-btn" data-what="sell" data-id="${esc(e.uid)}" data-ui>One ${pence(each)}</button>${e.count > 1 ? `<button type="button" class="bag-btn" data-what="sell" data-id="${esc(e.uid)}" data-all="1" data-ui>All ${pence(each * e.count)}</button>` : ''}</div></article>`;
  }
}
