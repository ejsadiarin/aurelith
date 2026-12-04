/**
 * Data-driven ability registry (#3).
 *
 * `castSpell` is a lookup here instead of a switch. Balance values come from
 * the canonical SPELLS table; each entry declares its runtime cast and the
 * impact profile weight used by the FeedbackDirector (#6).
 */
import type * as THREE from 'three';
import { SPELLS } from '../game/content';
import type { SpellId } from '../game/types';
import type { HitWeight } from '../game/Enemies';

export type ActiveAbilityId =
  | 'starfall'
  | 'nova'
  | 'beam'
  | 'mend'
  | 'step'
  | 'ward'
  | 'purple'
  | 'breath';

/** The cast implementations an ability may call. */
export interface AbilityRuntime {
  castStarfall(target: THREE.Vector3): void;
  castNova(): void;
  castBeam(target: THREE.Vector3): void;
  castMend(): void;
  castStep(target: THREE.Vector3): void;
  castWard(): void;
  castHollowPurple(target: THREE.Vector3): void;
  enterTidalBreathing(): void;
}

export interface AbilityDefinition {
  id: ActiveAbilityId;
  name: string;
  cost: number;
  cooldown: number;
  weight: HitWeight;
  cast: (runtime: AbilityRuntime, target: THREE.Vector3) => void;
}

const DEFINITIONS: Record<
  ActiveAbilityId,
  { weight: HitWeight; cast: AbilityDefinition['cast'] }
> = {
  starfall: {
    weight: 'heavy',
    cast: (runtime, target) => runtime.castStarfall(target),
  },
  nova: {
    weight: 'medium',
    cast: (runtime) => runtime.castNova(),
  },
  beam: {
    weight: 'heavy',
    cast: (runtime, target) => runtime.castBeam(target),
  },
  mend: {
    weight: 'light',
    cast: (runtime) => runtime.castMend(),
  },
  step: {
    weight: 'light',
    cast: (runtime, target) => runtime.castStep(target),
  },
  ward: {
    weight: 'light',
    cast: (runtime) => runtime.castWard(),
  },
  purple: {
    weight: 'cataclysm',
    cast: (runtime, target) => runtime.castHollowPurple(target),
  },
  breath: {
    weight: 'light',
    cast: (runtime) => runtime.enterTidalBreathing(),
  },
};

export const ABILITIES: Record<ActiveAbilityId, AbilityDefinition> = Object.fromEntries(
  (Object.keys(DEFINITIONS) as ActiveAbilityId[]).map((id) => {
    const definition = DEFINITIONS[id];
    return [
      id,
      {
        id,
        name: SPELLS[id as SpellId].name,
        cost: SPELLS[id as SpellId].cost,
        cooldown: SPELLS[id as SpellId].cooldown,
        weight: definition.weight,
        cast: definition.cast,
      } satisfies AbilityDefinition,
    ];
  }),
) as Record<ActiveAbilityId, AbilityDefinition>;

export function isRegistryAbility(id: SpellId): id is ActiveAbilityId {
  return id in ABILITIES;
}
