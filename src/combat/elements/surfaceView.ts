/**
 * The seam between the element rules and their looks (#77 / #78). The rules
 * call a `SurfaceView`; whoever draws implements it and hands it to
 * `ElementSystem.setView`. Nothing here may change the rules.
 */
import type { CoverInfo } from './CoverField';
import type { SurfaceKind, SurfaceSample, SurfaceSampler } from './SurfaceField';
import type { ClashOutcome, ElementId, ReactionId } from './types';

export type { CoverInfo, CoverKind, CoverSegmentInfo } from './CoverField';
export type { SurfaceKind, SurfaceSample, SurfaceSampler };
export type { ClashOutcome, ElementId, ReactionId } from './types';

/** How a reaction came about, for its look. Reused between calls: copy what must last. */
export interface ReactionHow {
  /** What was thrown into it. */
  element: ElementId;
  /** The way it was going (unit, on the ground). */
  dx: number;
  dz: number;
  /** On a body, rather than on the ground or in the air. */
  target: boolean;
  /** A line passed through; otherwise something went off here. */
  line: boolean;
  /** Where a chain jumped from (`chained`). */
  chained: boolean;
  fromX: number;
  fromY: number;
  fromZ: number;
}

/** The hole a flying skill leaves in what hangs in the air: a blade's upright slit, an orb's tunnel. */
export type WakeShape = 'slit' | 'bore';

export interface SurfaceView {
  /** Grid changed inside this world rect; `sample` gives 0..1 per kind at a point. */
  onChanged(minX: number, minZ: number, maxX: number, maxZ: number, field: SurfaceSampler): void;
  /** A reaction happened: draw it. */
  onReaction(kind: ReactionId, at: { x: number; y: number; z: number }, radius: number, how: ReactionHow): void;
  /**
   * Wind or void flew from `a` to `b` this frame (`id`: the same flight). Whatever
   * hangs in the air there gives way. Looks only.
   */
  onPass?(element: 'gale' | 'void', id: number, a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }, radius: number, shape: WakeShape): void;
  /** Skill met skill, or a skill met cover. */
  onClash(kind: ClashOutcome, at: { x: number; y: number; z: number }, a: ElementId, b: ElementId | 'stone' | 'iceWall', power: number): void;
  onCover(event: 'raise' | 'hit' | 'break', cover: CoverInfo): void;
}

/** Draws nothing. */
export const NO_VIEW: SurfaceView = {
  onChanged: () => undefined,
  onReaction: () => undefined,
  onClash: () => undefined,
  onCover: () => undefined,
};
