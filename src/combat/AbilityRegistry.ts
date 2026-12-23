/**
 * Data-driven ability registry (#3).
 *
 * `castSpell` is a lookup here instead of a switch. Balance values come from
 * the canonical SPELLS table; each entry declares its runtime cast and the
 * impact profile weight used by the FeedbackDirector (#6).
 */
import type { TempestId } from './tempest';
import type * as THREE from 'three';
import { SPELLS } from '../game/content';
import type { SpellId } from '../game/types';
import type { HitWeight } from '../game/Enemies';
import type { ActionId } from './abilityAnims';

export type ActiveAbilityId =
  | 'starfall'
  | 'nova'
  | 'beam'
  | 'mend'
  | 'step'
  | 'ward'
  | 'purple'
  | 'breath'
  | 'bastion'
  | 'upheaval'
  | 'boulder'
  | TempestId
  | 'riptide'
  | 'waterprison'
  | 'rainfall'
  | 'icespears'
  | 'glacier';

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
  /** #77: a curved stone wall. */
  castBastion(target: THREE.Vector3): void;
  /** #101. */
  castUpheaval(target: THREE.Vector3): void;
  castBoulder(target: THREE.Vector3): void;
  /** #101: Storm, Gale and Solar. */
  castTempest(id: TempestId, target: THREE.Vector3): void;
  castRiptide(target: THREE.Vector3): void;
  castWaterPrison(target: THREE.Vector3): void;
  castRainfall(target: THREE.Vector3): void;
  castIceSpears(target: THREE.Vector3): void;
  castGlacier(target: THREE.Vector3): void;
}

export interface AbilityDefinition {
  id: ActiveAbilityId;
  name: string;
  cost: number;
  cooldown: number;
  weight: HitWeight;
  /** Pose, when it isn't the ability's own id. */
  anim?: ActionId;
  cast: (runtime: AbilityRuntime, target: THREE.Vector3) => void;
}

const DEFINITIONS: Record<
  ActiveAbilityId,
  { weight: HitWeight; anim?: ActionId; cast: AbilityDefinition['cast'] }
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
  // The palm planted on the earth, as for Chains of Dawn.
  bastion: {
    weight: 'medium',
    anim: 'chains',
    cast: (runtime, target) => runtime.castBastion(target),
  },
  upheaval: {
    weight: 'heavy',
    cast: (runtime, target) => runtime.castUpheaval(target),
  },
  boulder: {
    weight: 'heavy',
    cast: (runtime, target) => runtime.castBoulder(target),
  },
  chainbolt: { weight: 'medium', cast: (runtime, target) => runtime.castTempest('chainbolt', target) },
  stormcloud: { weight: 'heavy', cast: (runtime, target) => runtime.castTempest('stormcloud', target) },
  cyclone: { weight: 'medium', cast: (runtime, target) => runtime.castTempest('cyclone', target) },
  updraft: { weight: 'medium', cast: (runtime, target) => runtime.castTempest('updraft', target) },
  wildfire: { weight: 'medium', cast: (runtime, target) => runtime.castTempest('wildfire', target) },
  riptide: {
    weight: 'heavy',
    cast: (runtime, target) => runtime.castRiptide(target),
  },
  waterprison: {
    weight: 'medium',
    cast: (runtime, target) => runtime.castWaterPrison(target),
  },
  rainfall: {
    weight: 'medium',
    cast: (runtime, target) => runtime.castRainfall(target),
  },
  icespears: {
    weight: 'medium',
    cast: (runtime, target) => runtime.castIceSpears(target),
  },
  glacier: {
    weight: 'heavy',
    cast: (runtime, target) => runtime.castGlacier(target),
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
        anim: definition.anim,
        cast: definition.cast,
      } satisfies AbilityDefinition,
    ];
  }),
) as Record<ActiveAbilityId, AbilityDefinition>;

export function isRegistryAbility(id: SpellId): id is ActiveAbilityId {
  return id in ABILITIES;
}
