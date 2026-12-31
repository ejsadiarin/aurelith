/**
 * Who has become a friend, and what they remember (#285): one record for everybody but the king (`kingMemory.ts`). Pure; saved with the
 * pilgrim (`SaveData.friends`). Friendship is worth nothing in a fight and nothing at a counter.
 */
import { DAY_MINUTES, FIRST_HOUR } from '../world/anime/hours';

export type FriendId = 'smith';

export interface Friend {
  /** Talks that are over. */
  talks: number;
  /** Grows with what is talked about, with evenings and with gifts; `BONDS` make steps of it. */
  bond: number;
  /** The step they have celebrated: 0 stranger, 1 customer, 2 drinking companion, 3 friend, 4 close friend. */
  step: number;
  /** Topics heard, the latest last. */
  heard: string[];
  /** What the player has told them: `<key>` → `<value>`. */
  told: Record<string, string>;
  /** How often each kind of gift was given. */
  gifts: Record<string, number>;
  /** The game day of the last gift, and of the last talk that counted; -1: never. */
  given: number;
  met: number;
}

export type Friends = Partial<Record<FriendId, Friend>>;
export type FriendStep = 0 | 1 | 2 | 3 | 4;

/** Bond from which each step begins. */
export const BONDS = [0, 5, 16, 34, 60] as const;
/** What talking can add in one visit: nobody becomes a friend in an afternoon. */
export const MOST_A_VISIT = 5;

export const newFriend = (): Friend => ({ talks: 0, bond: 0, step: 0, heard: [], told: {}, gifts: {}, given: -1, met: -1 });

export const friendStep = (bond: number): FriendStep => BONDS.reduce<number>((s, from, i) => (bond >= from ? i : s), 0) as FriendStep;

/** Which day of the journey it is, from midnight to midnight. */
export const dayOf = (playTime: number): number => Math.floor(Math.max(0, playTime) / 60 / DAY_MINUTES + FIRST_HOUR / 24);

/** What a gift worth `worth` adds now: the second of its kind half of it, the third a third … ; nothing on a day that has had its gift. */
export function giftCounts(friend: Friend, kind: string, worth: number, day: number): number {
  return friend.given === day ? 0 : Math.floor(worth / ((friend.gifts[kind] ?? 0) + 1));
}

/** It has changed hands. Returns what it added. */
export function takeGift(friend: Friend, kind: string, worth: number, day: number): number {
  const more = giftCounts(friend, kind, worth, day);
  friend.gifts[kind] = (friend.gifts[kind] ?? 0) + 1;
  friend.given = day;
  friend.bond += more;
  return more;
}

const count = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0);
const day = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(-1, Math.floor(v)) : -1);
const pairs = <T>(raw: unknown, ok: (v: unknown) => v is T, most: number): Record<string, T> =>
  raw && typeof raw === 'object' && !Array.isArray(raw) ? Object.fromEntries(Object.entries(raw).filter((e): e is [string, T] => ok(e[1])).slice(0, most)) : {};

export function readFriend(raw: unknown): Friend {
  if (!raw || typeof raw !== 'object') return newFriend();
  const f = raw as Partial<Record<keyof Friend, unknown>>;
  return {
    talks: count(f.talks), bond: count(f.bond), step: Math.min(BONDS.length - 1, count(f.step)),
    heard: Array.isArray(f.heard) ? [...new Set(f.heard.filter((id): id is string => typeof id === 'string'))].slice(-400) : [],
    told: pairs(f.told, (v): v is string => typeof v === 'string' && v.length < 60, 40),
    gifts: pairs(f.gifts, (v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0, 40),
    given: day(f.given), met: day(f.met),
  };
}

const FRIENDS: readonly FriendId[] = ['smith'];

/** Whatever a save holds, made whole; v23 and older knew nobody. */
export function readFriends(raw: unknown): Friends {
  const all = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return Object.fromEntries(FRIENDS.filter((id) => all[id]).map((id) => [id, readFriend(all[id])]));
}
