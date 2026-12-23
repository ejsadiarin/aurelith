/**
 * What each reaction says and sounds like (#105). One row per `ReactionId`; the
 * looks are the matching rows of `REACTION_LOOKS` (visuals/vfx/matter/reactionLooks.ts).
 * The compiler asks for both when an id is added. How to add one: docs/COMBAT_DESIGN.md §3.
 */
import type { ReactionId } from './types';

export interface ReactionEntry {
  /** One or two words over the target, or over the ground where it happened. */
  callout: string;
  /** Its own cue in `audio/cues.ts`. */
  cue: string;
  /** The same reaction is heard again no sooner than this (s): a chain or a line is one event. */
  rest: number;
}

export const REACTIONS: Readonly<Record<ReactionId, ReactionEntry>> = {
  steam: { callout: 'STEAM', cue: 'reaction:steam', rest: 0.3 },
  freeze: { callout: 'FROZEN', cue: 'reaction:freeze', rest: 0.3 },
  shatter: { callout: 'SHATTER', cue: 'reaction:shatter', rest: 0.12 },
  conduct: { callout: 'CONDUCT', cue: 'reaction:conduct', rest: 0.14 },
  discharge: { callout: 'DISCHARGE', cue: 'reaction:discharge', rest: 0.1 },
  spread: { callout: 'WILDFIRE', cue: 'reaction:spread', rest: 0.4 },
  melt: { callout: 'MELT', cue: 'reaction:melt', rest: 0.4 },
  disperse: { callout: 'BLOWN AWAY', cue: 'reaction:disperse', rest: 0.5 },
  smother: { callout: 'SMOTHERED', cue: 'reaction:smother', rest: 0.5 },
  erase: { callout: 'DEVOURED', cue: 'reaction:erase', rest: 0.4 },
  firestorm: { callout: 'FIRE STORM', cue: 'reaction:firestorm', rest: 1 },
  waterspout: { callout: 'WATERSPOUT', cue: 'reaction:waterspout', rest: 1 },
  shock: { callout: 'SHOCK', cue: 'reaction:shock', rest: 0.3 },
  // #104: what the standing defences make of the elements.
  electrify: { callout: 'ELECTRIFIED', cue: 'reaction:electrify', rest: 0.4 },
  splinter: { callout: 'SPLINTERED', cue: 'reaction:splinter', rest: 0.25 },
  gather: { callout: 'SWEPT UP', cue: 'reaction:gather', rest: 0.5 },
};
