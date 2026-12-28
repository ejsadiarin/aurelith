/**
 * #82: a duel, pure: best of three, and the ledger that says which skills did the
 * damage. The game tells it what landed; it never touches the game.
 */
import { SPELLS } from './content';
import type { SpellId } from './types';

export type DuelSide = 'player' | 'rival';
export const otherSide = (side: DuelSide): DuelSide => (side === 'player' ? 'rival' : 'player');

export const ROUNDS = {
  /** Wins that end it. */
  wins: 2,
  /** Seconds before a round begins, and over the fallen after it. */
  ready: 1.6,
  fallen: 2.4,
  /** A round nobody ends goes to whoever has more of their health left. */
  longest: 120,
} as const;

/** What the blows of a skill are called on the bus, where it is not the skill's own name. */
const SOURCE_ART: Readonly<Record<string, SpellId>> = {
  basic: 'bolt',
  skyspear: 'skybolt',
  firestorm: 'cyclone',
  waterspout: 'cyclone',
};

/** The skill a blow belongs to: `tidal3` is the fourth water form. Reactions and fire keep a line of their own. */
export function artOf(source: string): string {
  const tidal = /^tidal(\d+)$/.exec(source);
  if (tidal) return `tide${Number(tidal[1]) + 1}`;
  return SOURCE_ART[source] ?? source;
}

const LOOSE_NAMES: Readonly<Record<string, string>> = { bolt: 'Basic attack', burning: 'Burning', seep: 'Rain and drowning', wardshock: 'Charged barrier', strike: 'Other' };

export function artName(art: string): string {
  if (LOOSE_NAMES[art]) return LOOSE_NAMES[art];
  const spell = SPELLS[art as SpellId];
  if (spell) return spell.name;
  const plain = art.replace(/^reaction:/, '');
  return plain.charAt(0).toUpperCase() + plain.slice(1);
}

export interface ArtTally {
  art: string;
  damage: number;
  hits: number;
  casts: number;
  /** Seconds it held the other one. */
  held: number;
}

/** What one fighter did over the whole duel. */
export class Ledger {
  private readonly arts = new Map<string, ArtTally>();
  /** Blows of the other one's that did nothing: guarded or evaded; and those met at the very moment. */
  defended = 0;
  perfect = 0;
  /** Blows taken in the middle of a skill of their own; plain attacks do not count. */
  caughtOpen = 0;
  taken = 0;

  private of(art: string): ArtTally {
    let tally = this.arts.get(art);
    if (!tally) this.arts.set(art, (tally = { art, damage: 0, hits: 0, casts: 0, held: 0 }));
    return tally;
  }

  cast(id: string): void {
    this.of(artOf(id)).casts++;
  }

  hit(source: string, damage: number, counts = true): void {
    const tally = this.of(artOf(source));
    tally.damage += damage;
    if (counts) tally.hits++;
  }

  /** The other one could do nothing (or not walk) for so long because of it (s). */
  hold(source: string, seconds: number): void {
    this.of(artOf(source)).held += seconds;
  }

  get damage(): number {
    let sum = 0;
    for (const tally of this.arts.values()) sum += tally.damage;
    return sum;
  }

  /** Most damage first; `share` of this fighter's own total. */
  rows(): Array<ArtTally & { name: string; share: number }> {
    const total = this.damage;
    return [...this.arts.values()]
      .map((t) => ({ ...t, name: artName(t.art), share: total > 0 ? t.damage / total : 0 }))
      .sort((a, b) => b.damage - a.damage || b.casts - a.casts);
  }

  clear(): void {
    this.arts.clear();
    this.defended = this.perfect = this.caughtOpen = this.taken = 0;
  }
}

export type DuelPhase = 'ready' | 'fight' | 'fallen' | 'over';
/** What just happened, for whoever shows it. */
export type DuelTurn = 'fight' | 'round' | 'over' | null;

export class Duel {
  phase: DuelPhase = 'ready';
  round = 1;
  /** Seconds in the phase. */
  clock = 0;
  readonly wins: Record<DuelSide, number> = { player: 0, rival: 0 };
  readonly ledgers: Record<DuelSide, Ledger> = { player: new Ledger(), rival: new Ledger() };
  /** Who took each round; null: neither. */
  readonly rounds: Array<DuelSide | null> = [];
  seconds = 0;

  /** The round is lost by `side`; null: both fell at once. */
  fell(side: DuelSide | null): void {
    if (this.phase !== 'fight') return;
    const winner = side === null ? null : otherSide(side);
    if (winner) this.wins[winner]++;
    this.rounds.push(winner);
    this.phase = 'fallen';
    this.clock = 0;
  }

  /** `left`: the share of health each has, for a round that runs out of time. */
  step(dt: number, left: Readonly<Record<DuelSide, number>>): DuelTurn {
    this.clock += dt;
    if (this.phase === 'ready' && this.clock >= ROUNDS.ready) {
      this.phase = 'fight';
      this.clock = 0;
      return 'fight';
    }
    if (this.phase === 'fight') {
      this.seconds += dt;
      if (this.clock >= ROUNDS.longest) this.fell(left.player === left.rival ? null : left.player < left.rival ? 'player' : 'rival');
      return null;
    }
    if (this.phase !== 'fallen' || this.clock < ROUNDS.fallen) return null;
    this.clock = 0;
    if (this.winner !== null) {
      this.phase = 'over';
      return 'over';
    }
    this.round++;
    this.phase = 'ready';
    return 'round';
  }

  get winner(): DuelSide | null {
    if (this.wins.player >= ROUNDS.wins) return 'player';
    return this.wins.rival >= ROUNDS.wins ? 'rival' : null;
  }
}
