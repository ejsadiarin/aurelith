/**
 * #85: the held weapon decides the arts, in sandbox and Training too. Checks
 * that cast arts of every kind take up a fitting weapon first, through the same
 * call the Loadout tab makes. Call it before `__a.loadout.set`: every weapon
 * keeps its own bar.
 */
import type { Page } from '@playwright/test';
import { ART_REQUIREMENT, WEAPON_FAMILIES, weaponAllows, type WeaponFamily } from '../../src/game/builds';
import type { SpellId } from '../../src/game/types';

/** A katana for blade arts, a staff for spells; the longsword for its own (#83). */
const fittingFamily = (id: SpellId): WeaponFamily =>
  // #221: a longsword comes with its shield.
  ART_REQUIREMENT[id].kind === 'shield' ? 'longsword' : ART_REQUIREMENT[id].kind !== 'blade' && weaponAllows(id, 'staff') ? 'staff' : weaponAllows(id, 'katana') ? 'katana' : WEAPON_FAMILIES.find((family) => weaponAllows(id, family))!;

export async function wield(page: Page, art: string): Promise<void> {
  const id = (art.startsWith('tidal') ? `tide${Number(art.slice(5)) + 1}` : art) as SpellId;
  const held = await page.evaluate(() => (window as unknown as { __aurelith: { builds: { state: () => { family: WeaponFamily } } } }).__aurelith.builds.state().family);
  if (weaponAllows(id, held)) return;
  const family = fittingFamily(id);
  const ok = await page.evaluate((f) => {
    const { builds } = (window as unknown as { __aurelith: { builds: { wield: (family: string) => boolean; give: (slot: string, family: string) => string } } }).__aurelith;
    if (builds.wield(f)) return true;
    // A real journey owns only what it found: find one, then take it up by the same rules.
    // What is found is random, and may ask for a higher level than the hero has.
    for (let i = 0; i < 8; i++) {
      builds.give('weapon', f);
      if (builds.wield(f)) return true;
    }
    return false;
  }, family);
  if (ok) return;
  // Gear is locked for a few seconds after a fight, and the outer lands start fights.
  const calm = await page
    .waitForFunction((f) => (window as unknown as { __aurelith: { builds: { wield: (family: string) => boolean } } }).__aurelith.builds.wield(f), family, { timeout: 20_000, polling: 500 })
    .catch(() => null);
  if (!calm) throw new Error(`cannot take up a ${family} for ${art}`);
}

/** The same as a page expression, for checks that script a scene as one string: keeps the weapon when it already can. */
export function holding(art: string): string {
  const id = (art.startsWith('tidal') ? `tide${Number(art.slice(5)) + 1}` : art) as SpellId;
  const families = WEAPON_FAMILIES.filter((family) => weaponAllows(id, family));
  const fallback = fittingFamily(id);
  return `${JSON.stringify(families)}.includes(__a.builds.state().family) || __a.builds.wield('${fallback}')`;
}
