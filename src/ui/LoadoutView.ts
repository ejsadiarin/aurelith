/**
 * The Loadout tab (#85): the held weapon and a one-click weapon row, then the
 * keys, then the skills this weapon can use; the rest folded away under
 * "Needs another weapon". Pick a skill and a key, or drag it there.
 */
import { ART_REQUIREMENT, FAMILY, WEAPON_INFO, difficultyMark, pairAllows, requirementLabel, weaponAllows, besideName, type Beside, type WeaponFamily } from '../game/builds';
import { SPELLS } from '../game/content';
import { GEAR_SLOT, LOADOUT_ARTS, SKILL_ROLE, SKILL_SLOTS, SLOT_CATEGORY, SLOT_NAME, ULTIMATES, fitsSlot, guardAllows, isGuard, leavesFor, isLoadoutArt, isUltimate, roleMix, slotKind, type LoadoutArt, type UltimateId } from '../game/loadout';
import type { Pilgrim } from '../game/Pilgrim';
import type { SpellId } from '../game/types';
import { pictured } from './icons';
import { SECOND_NOTE, secondRow, weaponIcon, weaponRow } from './weapons';

export interface LoadoutViewCallbacks {
  onLoadout: (slot: number, art: SpellId) => void;
  onUltimate: (id: UltimateId) => void;
  onWield: (family: WeaponFamily) => void;
  onSecond: (family: Beside | null) => void;
}

export interface LoadoutKeys {
  slot: (index: number) => string;
  ultimate: () => string;
}

const icon = (art: SpellId): string => pictured(art, SPELLS[art].glyph);

/** #97: attack, defence, movement or support. */
const role = (art: SpellId): string => `<span class="lo-role" data-role="${SKILL_ROLE[art]}">${SKILL_ROLE[art]}</span>`;

/** What a weapon must be for `art`, as a group heading. */
function weaponGroup(art: SpellId): string {
  const need = ART_REQUIREMENT[art];
  if (need.kind === 'blade') return need.families ? `${requirementLabel(art)}` : 'Take up a blade';
  return 'A staff, wand or bare hands';
}

export class LoadoutView {
  private pick: LoadoutArt | null = null;
  private otherOpen = false;
  private pilgrim: Pilgrim | null = null;

  constructor(private readonly body: HTMLElement, private readonly callbacks: LoadoutViewCallbacks, private readonly keys: LoadoutKeys) {
    body.addEventListener('click', this.onClick);
    body.addEventListener('dragstart', (event) => {
      const art = (event.target as HTMLElement).closest<HTMLElement>('[data-loadout-art]')?.dataset.loadoutArt;
      if (!isLoadoutArt(art)) return;
      event.dataTransfer?.setData('text/plain', art);
      this.pick = art;
    });
    body.addEventListener('dragover', (event) => {
      if ((event.target as HTMLElement).closest('[data-loadout-slot]')) event.preventDefault();
    });
    body.addEventListener('drop', (event) => {
      const slot = (event.target as HTMLElement).closest<HTMLElement>('[data-loadout-slot]');
      if (!slot) return;
      event.preventDefault();
      const art = event.dataTransfer?.getData('text/plain') || this.pick;
      this.pick = null;
      if (isLoadoutArt(art)) this.callbacks.onLoadout(Number(slot.dataset.loadoutSlot), art);
    });
    // `toggle` does not bubble.
    body.addEventListener('toggle', (event) => {
      this.otherOpen = (event.target as HTMLDetailsElement).open;
    }, true);
  }

  private readonly onClick = (event: MouseEvent): void => {
    const target = event.target as HTMLElement;
    const wield = target.closest<HTMLElement>('[data-wield]');
    if (wield) {
      this.pick = null;
      this.callbacks.onWield(wield.dataset.wield as WeaponFamily);
      return;
    }
    const second = target.closest<HTMLElement>('[data-second]');
    if (second) {
      this.pick = null;
      this.callbacks.onSecond((second.dataset.second || null) as Beside | null);
      return;
    }
    const art = target.closest<HTMLElement>('[data-loadout-art]');
    if (art) {
      if (art.classList.contains('is-locked')) return;
      const id = art.dataset.loadoutArt as LoadoutArt;
      this.pick = this.pick === id ? null : id;
      this.redraw();
      return;
    }
    const ultimate = target.closest<HTMLElement>('[data-ultimate]');
    if (ultimate) {
      const id = ultimate.dataset.ultimate;
      if (!ultimate.classList.contains('is-locked') && isUltimate(id)) this.callbacks.onUltimate(id);
      return;
    }
    const slot = target.closest<HTMLElement>('[data-loadout-slot]');
    if (slot && this.pick) {
      const pick = this.pick;
      this.pick = null;
      this.callbacks.onLoadout(Number(slot.dataset.loadoutSlot), pick);
      this.redraw();
    }
  };

  private redraw(): void {
    if (this.pilgrim) this.render(this.pilgrim);
  }

  render(pilgrim: Pilgrim): void {
    this.pilgrim = pilgrim;
    const family = pilgrim.family;
    const held = `
      <div class="lo-held">
        <span class="lo-held-icon">${weaponIcon(family)}</span>
        <div>
          <h3>${FAMILY[family].name}</h3>
          <p>${WEAPON_INFO[family].line}</p>
          ${difficultyMark(WEAPON_INFO[family].difficulty)}
        </div>
      </div>
      ${weaponRow(pilgrim)}
      <h4 class="lo-label">Second weapon <small>${SECOND_NOTE}</small></h4>
      ${secondRow(pilgrim)}`;
    const second = pilgrim.beside;
    const allows = (art: SpellId): boolean => pairAllows(art, family, second);
    if (this.pick && !allows(this.pick)) this.pick = null;
    // The guard stays the first weapon's (or the shield's), so the second one's is not offered.
    const usable = LOADOUT_ARTS.filter((art) => allows(art) && !(isGuard(art) && !guardAllows(art, family, second)));
    const others = [...LOADOUT_ARTS, ...ULTIMATES].filter((art) => !allows(art));
    // Ready arts first, then those still asleep or unattuned.
    const cards = [...usable].sort((a, b) => Number(pilgrim.abilityUnlocked(b)) - Number(pilgrim.abilityUnlocked(a)));
    const groups = new Map<string, SpellId[]>();
    for (const art of others) groups.set(weaponGroup(art), [...(groups.get(weaponGroup(art)) ?? []), art]);
    const scroll = this.body.scrollTop;
    this.body.innerHTML = `${held}
      <p class="lo-mix" data-loadout-mix>${roleMix(pilgrim.loadout)}</p>
      <h4 class="lo-label">Your keys <small>${this.pick ? this.hint(this.pick, pilgrim) : 'Pick a skill below, then a key. Or drag it there.'}</small></h4>
      <div class="lo-slots">${pilgrim.loadout.slice(0, SKILL_SLOTS).map((_, i) => this.slot(pilgrim, i)).join('')}</div>
      <div class="lo-slots lo-second">
        ${pilgrim.loadout.slice(SKILL_SLOTS).map((_, i) => this.slot(pilgrim, i + SKILL_SLOTS)).join('')}
        ${ULTIMATES.filter(allows).map((id) => this.ultimate(pilgrim, id)).join('')}
      </div>
      <h4 class="lo-label">${FAMILY[family].name}${second ? ` and ${besideName(second)}` : ''} skills <small>${usable.length} to choose from</small></h4>
      <div class="lo-cards">${cards.map((art) => this.card(pilgrim, art)).join('')}</div>
      <details class="lo-other"${this.otherOpen ? ' open' : ''}>
        <summary data-ui>Needs another weapon <small>${others.length}</small></summary>
        ${[...groups]
          .map(([label, arts]) => `<p class="lo-group">${label}</p><ul>${arts.map((art) => `<li data-other-art="${art}" title="${SPELLS[art].description}">${icon(art)}<span>${SPELLS[art].name}</span></li>`).join('')}</ul>`)
          .join('')}
      </details>`;
    this.body.scrollTop = scroll;
  }

  /** #215: where the picked skill may go; one lent skill too many takes the place of the first. */
  private hint(art: LoadoutArt, pilgrim: Pilgrim): string {
    const kind = isGuard(art) ? 'guard' : SLOT_CATEGORY[art];
    const there = isGuard(art) ? null : leavesFor(pilgrim.loadout, -1, art, pilgrim.family, pilgrim.beside);
    return `Now pick a ${kind} key for ${SPELLS[art].name}.${there ? ` ${pilgrim.beside === 'shield' ? 'Two keys are' : 'One key is'} for the ${besideName(pilgrim.beside ?? pilgrim.family).toLowerCase()}: it replaces ${SPELLS[there].name}.` : ''}`;
  }

  /** #160: the second weapon's mark on what it lends. */
  private lender(pilgrim: Pilgrim, art: SpellId): string {
    const second = pilgrim.beside;
    if (!second || weaponAllows(art, pilgrim.family) || !pairAllows(art, pilgrim.family, second)) return '';
    return `<i class="lo-lender" title="From the ${besideName(second).toLowerCase()}">${weaponIcon(second)}</i>`;
  }

  private slot(pilgrim: Pilgrim, index: number): string {
    const art = pilgrim.loadout[index];
    const key = this.keys.slot(index);
    const kind = SLOT_NAME[slotKind(index)];
    if (index === GEAR_SLOT) return `<div class="lo-slot is-empty is-later" title="${key}: helmets, armour and boots will bring skills of their own"><b>${key}</b><i></i><span>Armour, later</span></div>`;
    const open = this.pick && fitsSlot(this.pick, index) ? ' is-open' : '';
    if (!art) {
      return `<button type="button" class="lo-slot is-empty${open}" data-loadout-slot="${index}" data-ui title="${kind} key ${key}: empty">
        <b>${key}</b><i></i><span>${kind}</span></button>`;
    }
    const need = pilgrim.needFor(art);
    return `<button type="button" class="lo-slot${pilgrim.abilityUnlocked(art) ? '' : ' is-locked'}${open}" data-loadout-slot="${index}" data-ui title="${kind} key ${key}: ${SPELLS[art].name}${need ? ` (${need})` : ''}">
        <b>${key}</b>${icon(art)}<span>${SPELLS[art].name}</span>${role(art)}${this.lender(pilgrim, art)}</button>`;
  }

  private ultimate(pilgrim: Pilgrim, id: UltimateId): string {
    const on = pilgrim.ultimate === id;
    const unlocked = pilgrim.abilityUnlocked(id);
    const why = unlocked ? SPELLS[id].description : (pilgrim.kindled(id) && pilgrim.needFor(id)) || 'Kindle it in the Stars view first.';
    return `<button type="button" class="lo-slot lo-ultimate${unlocked ? '' : ' is-locked'}${on ? ' is-on' : ''}" data-ultimate="${id}" data-ui title="Ultimate, at full Resonance. ${why}">
        <b>${this.keys.ultimate()}</b>${icon(id)}<span>${SPELLS[id].name}</span>${this.lender(pilgrim, id)}</button>`;
  }

  private card(pilgrim: Pilgrim, art: LoadoutArt): string {
    const meta = SPELLS[art];
    const unlocked = pilgrim.abilityUnlocked(art);
    const slot = pilgrim.loadout.indexOf(art);
    const why = unlocked ? '' : (pilgrim.kindled(art) && pilgrim.needFor(art)) || 'Kindle it in the Stars view';
    const kind = isGuard(art) ? 'Guard' : SLOT_CATEGORY[art] === 'buff' ? 'Buff' : 'Skill';
    return `<button type="button" class="lo-card${unlocked ? '' : ' is-locked'}${this.pick === art ? ' is-picked' : ''}${slot >= 0 ? ' is-slotted' : ''}" data-loadout-art="${art}" draggable="${unlocked}" data-ui>
        <span class="lo-card-icon">${icon(art)}</span>
        <span class="lo-card-name">${meta.name}</span>
        ${slot >= 0 ? `<b>${this.keys.slot(slot)}</b>` : ''}
        <span class="lo-card-text">${meta.description}</span>
        <em>${role(art)}${why || `${kind} · ${pilgrim.second ? `with the ${FAMILY[pilgrim.wielder(art) ?? pilgrim.family].name.toLowerCase()}` : requirementLabel(art)}`}</em>
        ${this.lender(pilgrim, art)}
      </button>`;
  }
}
