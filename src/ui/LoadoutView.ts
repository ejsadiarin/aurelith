/**
 * The Loadout tab (#85): the held weapon and a one-click weapon row, then the
 * keys, then the skills this weapon can use; the rest folded away under
 * "Needs another weapon". Pick a skill and a key, or drag it there.
 */
import { ART_REQUIREMENT, FAMILY, WEAPON_INFO, difficultyMark, hasArts, requirementLabel, weaponAllows, type WeaponFamily } from '../game/builds';
import { SPELLS } from '../game/content';
import { LOADOUT_ARTS, SKILL_ROLE, SKILL_SLOTS, SLOT_CATEGORY, ULTIMATES, fitsSlot, isLoadoutArt, isUltimate, roleMix, type LoadoutArt, type UltimateId } from '../game/loadout';
import type { Pilgrim } from '../game/Pilgrim';
import type { SpellId } from '../game/types';
import { weaponIcon, weaponRow } from './weapons';

export interface LoadoutViewCallbacks {
  onLoadout: (slot: number, art: SpellId) => void;
  onUltimate: (id: UltimateId) => void;
  onWield: (family: WeaponFamily) => void;
}

export interface LoadoutKeys {
  slot: (index: number) => string;
  ultimate: () => string;
}

const icon = (glyph: string): string => `<svg aria-hidden="true"><use href="#${glyph}"></use></svg>`;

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
      ${weaponRow(pilgrim)}`;
    if (!hasArts(family)) {
      this.pick = null;
      this.body.innerHTML = `${held}
      <p class="lo-shot">The bow has only its shot: no skills, buffs or Ultimate. Take up another weapon for those.</p>`;
      return;
    }
    if (this.pick && !weaponAllows(this.pick, family)) this.pick = null;
    const usable = LOADOUT_ARTS.filter((art) => weaponAllows(art, family));
    const others = [...LOADOUT_ARTS, ...ULTIMATES].filter((art) => !weaponAllows(art, family));
    // Ready arts first, then those still asleep or unattuned.
    const cards = [...usable].sort((a, b) => Number(pilgrim.abilityUnlocked(b)) - Number(pilgrim.abilityUnlocked(a)));
    const groups = new Map<string, SpellId[]>();
    for (const art of others) groups.set(weaponGroup(art), [...(groups.get(weaponGroup(art)) ?? []), art]);
    const scroll = this.body.scrollTop;
    this.body.innerHTML = `${held}
      <p class="lo-mix" data-loadout-mix>${roleMix(pilgrim.loadout)}</p>
      <h4 class="lo-label">Your keys <small>${this.pick ? `Now pick a ${SLOT_CATEGORY[this.pick]} key for ${SPELLS[this.pick].name}.` : 'Pick a skill below, then a key. Or drag it there.'}</small></h4>
      <div class="lo-slots">${pilgrim.loadout.slice(0, SKILL_SLOTS).map((_, i) => this.slot(pilgrim, i)).join('')}</div>
      <div class="lo-slots lo-second">
        ${pilgrim.loadout.slice(SKILL_SLOTS).map((_, i) => this.slot(pilgrim, i + SKILL_SLOTS)).join('')}
        ${ULTIMATES.filter((id) => weaponAllows(id, family)).map((id) => this.ultimate(pilgrim, id)).join('')}
      </div>
      <h4 class="lo-label">${FAMILY[family].name} skills <small>${usable.length} to choose from</small></h4>
      <div class="lo-cards">${cards.map((art) => this.card(pilgrim, art)).join('')}</div>
      <details class="lo-other"${this.otherOpen ? ' open' : ''}>
        <summary data-ui>Needs another weapon <small>${others.length}</small></summary>
        ${[...groups]
          .map(([label, arts]) => `<p class="lo-group">${label}</p><ul>${arts.map((art) => `<li data-other-art="${art}" title="${SPELLS[art].description}">${icon(SPELLS[art].glyph)}<span>${SPELLS[art].name}</span></li>`).join('')}</ul>`)
          .join('')}
      </details>`;
    this.body.scrollTop = scroll;
  }

  private slot(pilgrim: Pilgrim, index: number): string {
    const art = pilgrim.loadout[index];
    const key = this.keys.slot(index);
    const kind = index < SKILL_SLOTS ? 'Skill' : 'Buff';
    const open = this.pick && fitsSlot(this.pick, index) ? ' is-open' : '';
    if (!art) {
      return `<button type="button" class="lo-slot is-empty${open}" data-loadout-slot="${index}" data-ui title="${kind} key ${key}: empty">
        <b>${key}</b><i></i><span>${kind}</span></button>`;
    }
    const need = pilgrim.needFor(art);
    return `<button type="button" class="lo-slot${pilgrim.abilityUnlocked(art) ? '' : ' is-locked'}${open}" data-loadout-slot="${index}" data-ui title="${kind} key ${key}: ${SPELLS[art].name}${need ? ` (${need})` : ''}">
        <b>${key}</b>${icon(SPELLS[art].glyph)}<span>${SPELLS[art].name}</span>${role(art)}</button>`;
  }

  private ultimate(pilgrim: Pilgrim, id: UltimateId): string {
    const on = pilgrim.ultimate === id;
    const unlocked = pilgrim.abilityUnlocked(id);
    const why = unlocked ? SPELLS[id].description : (pilgrim.kindled(id) && pilgrim.needFor(id)) || 'Kindle it in the Stars view first.';
    return `<button type="button" class="lo-slot lo-ultimate${unlocked ? '' : ' is-locked'}${on ? ' is-on' : ''}" data-ultimate="${id}" data-ui title="Ultimate, at full Resonance. ${why}">
        <b>${this.keys.ultimate()}</b>${icon(SPELLS[id].glyph)}<span>${SPELLS[id].name}</span></button>`;
  }

  private card(pilgrim: Pilgrim, art: LoadoutArt): string {
    const meta = SPELLS[art];
    const unlocked = pilgrim.abilityUnlocked(art);
    const slot = pilgrim.loadout.indexOf(art);
    const why = unlocked ? '' : (pilgrim.kindled(art) && pilgrim.needFor(art)) || 'Kindle it in the Stars view';
    const kind = SLOT_CATEGORY[art] === 'buff' ? 'Buff' : 'Skill';
    return `<button type="button" class="lo-card${unlocked ? '' : ' is-locked'}${this.pick === art ? ' is-picked' : ''}${slot >= 0 ? ' is-slotted' : ''}" data-loadout-art="${art}" draggable="${unlocked}" data-ui>
        <span class="lo-card-icon">${icon(meta.glyph)}</span>
        <span class="lo-card-name">${meta.name}</span>
        ${slot >= 0 ? `<b>${this.keys.slot(slot)}</b>` : ''}
        <span class="lo-card-text">${meta.description}</span>
        <em>${role(art)}${why || `${kind} · ${requirementLabel(art)}`}</em>
      </button>`;
  }
}
