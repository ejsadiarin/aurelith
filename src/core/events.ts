/**
 * Typed combat event bus (#3).
 *
 * Audio, VFX, UI, the FeedbackDirector (#6) and the Training Grounds (#7)
 * subscribe here instead of being called inline by ability code. Every damage
 * instance emits `hit` with its direction, point, weight and source.
 */
import type * as THREE from 'three';
import type { Matter } from '../audio/matter';
import type { Enemy, HitWeight } from '../game/Enemies';

export type { HitWeight } from '../game/Enemies';

export interface HitEvent {
  target: Enemy;
  amount: number;
  crit: boolean;
  /** Unit vector from the attacker to the target, horizontal. */
  dir: THREE.Vector3;
  /** World-space contact point. */
  point: THREE.Vector3;
  weight: HitWeight;
  /** Ability id, `basic`, or a system name. */
  source: string;
  /** #109: no full-screen frame for it (an arrow going in). */
  frameless?: boolean;
}

export interface KillEvent {
  target: Enemy;
  dir: THREE.Vector3;
  weight: HitWeight;
}

export interface CastEvent {
  id: string;
  source: 'player' | 'enemy';
  point: THREE.Vector3;
}

export interface WorldDamageEvent {
  kind: 'crater' | 'cut' | 'prop';
  point: THREE.Vector3;
  radius: number;
  amount: number;
  /** What broke, for the ear. */
  matter?: Matter;
  /** Opened by a slash, a stretch at a time: no full-screen frame. */
  frameless?: boolean;
}

/** #153: a basic attack met the world: a wall, a trunk, the ground, water. Heard, nothing else. */
export interface MeetEvent {
  matter: Matter;
  point: THREE.Vector3;
  /** A body took the blow as well: the world answers under it. */
  under: boolean;
}

/** #153: a skill went off and struck nobody: it sounds where it came down all the same. */
export interface LandEvent {
  source: string;
  point: THREE.Vector3;
}

export interface PlayerHurtEvent {
  amount: number;
  heavy: boolean;
  source: THREE.Vector3;
}

/** #77: damage over time (Burning). Not a `hit`: no feedback, no knockback, no number. */
export interface StatusDamageEvent {
  target: Enemy;
  amount: number;
  status: string;
}

export interface CombatEventMap {
  hit: HitEvent;
  kill: KillEvent;
  cast: CastEvent;
  worldDamage: WorldDamageEvent;
  meet: MeetEvent;
  land: LandEvent;
  playerHurt: PlayerHurtEvent;
  statusDamage: StatusDamageEvent;
  [key: string]: unknown;
}

type Listener<T> = (event: T) => void;

export class TypedEventBus<Events extends Record<string, unknown>> {
  private readonly listeners = new Map<keyof Events, Set<Listener<never>>>();

  on<K extends keyof Events>(event: K, listener: Listener<Events[K]>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(listener as Listener<never>);
    return () => this.off(event, listener);
  }

  off<K extends keyof Events>(event: K, listener: Listener<Events[K]>): void {
    this.listeners.get(event)?.delete(listener as Listener<never>);
  }

  emit<K extends keyof Events>(event: K, payload: Events[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const listener of set) (listener as Listener<Events[K]>)(payload);
  }

  clear(): void {
    this.listeners.clear();
  }
}

export type CombatEventBus = TypedEventBus<CombatEventMap>;
