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

export interface SurfaceView {
  /** Grid changed inside this world rect; `sample` gives 0..1 per kind at a point. */
  onChanged(minX: number, minZ: number, maxX: number, maxZ: number, field: SurfaceSampler): void;
  /** A reaction happened: draw it. */
  onReaction(kind: ReactionId, at: { x: number; y: number; z: number }, radius: number): void;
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
