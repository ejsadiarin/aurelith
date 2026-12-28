/** #85: the one-click weapon row, shared by the Loadout tab and the backpack. */
import { pictured } from './icons';
import { WEAPON_INFO, FAMILY, besideName, canBeSecond, type Beside, type WeaponFamily } from '../game/builds';
import type { Pilgrim } from '../game/Pilgrim';

export function weaponIcon(family: Beside): string {
  if (family === 'shield') return pictured('item-offhand', 'i-tower');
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

/** #160: what may be carried beside the first weapon, and nothing; `data-second` on each. */
export function secondRow(pilgrim: Pilgrim): string {
  const pick = (family: Beside | null, label: string, picture: string, title: string): string => {
    const on = pilgrim.beside === family;
    return `<button type="button" class="weapon-pick${on ? ' is-held' : ''}" data-second="${family ?? ''}" data-ui aria-pressed="${on}" title="${title}">${picture}<span>${label}</span></button>`;
  };
  const others = pilgrim.ownedFamilies().filter((family) => family !== pilgrim.family && canBeSecond(family));
  return `<div class="weapon-row weapon-row-second" role="group" aria-label="Second weapon">
      ${pick(null, 'None', '<i class="weapon-none"></i>', 'One weapon only. Nothing is lost by it.')}
      ${pilgrim.canTakeShield ? pick('shield', besideName('shield'), weaponIcon('shield'), 'Parry on the guard key, and two of your five skills: rush, throw, slam, tower guard.') : ''}
      ${others.map((family) => pick(family, FAMILY[family].name, weaponIcon(family), `Lends one skill: ${WEAPON_INFO[family].line}`)).join('')}
    </div>`;
}

export const SECOND_NOTE = 'Lends one of your five skills. Basic attacks, guard and every stat stay with the first weapon. A shield goes with a one-handed weapon: it lends two skills and its Parry. Greataxe, spear and staff are too big to carry beside another.';
