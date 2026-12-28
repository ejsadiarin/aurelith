/**
 * The keys a check presses, from the game's own table: a new layout never leaves a check on the old keys.
 * `KEY.skill4`, `KEY.skill7` (the guard), `KEY.buff1`, `KEY.attack` … ; `SLOT_CODES` in the order of the loadout.
 */
import { DEFAULT_BINDINGS, keyLabel } from '../../src/core/bindings';
import { SLOT_ACTIONS } from '../../src/game/loadout';

export const KEY = DEFAULT_BINDINGS;
export const SLOT_CODES: readonly string[] = SLOT_ACTIONS.map((action) => KEY[action]);
/** What stands on a slot of the bar. */
export const slotLabel = (slot: number): string => keyLabel(SLOT_CODES[slot]);
