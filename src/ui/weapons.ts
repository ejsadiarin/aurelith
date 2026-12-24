/** #85: the one-click weapon row, shared by the Loadout tab and the backpack. */
import { pictured } from './icons';
import { FAMILY, WEAPON_INFO, type WeaponFamily } from '../game/builds';
import type { Pilgrim } from '../game/Pilgrim';

export function weaponIcon(family: WeaponFamily): string {
  return pictured(`item-${family}`, WEAPON_INFO[family].icon);
}

/** Every family in the sandbox, else the ones carried; `data-wield` on each. */
export function weaponRow(pilgrim: Pilgrim): string {
  const buttons = pilgrim.ownedFamilies().map((family) => {
    const held = pilgrim.family === family;
    return `<button type="button" class="weapon-pick${held ? ' is-held' : ''}" data-wield="${family}" data-ui aria-pressed="${held}" title="${FAMILY[family].name}: ${WEAPON_INFO[family].line}">${weaponIcon(family)}<span>${FAMILY[family].name}</span></button>`;
  });
  return `<div class="weapon-row" role="group" aria-label="Weapon">${buttons.join('')}</div>`;
}
