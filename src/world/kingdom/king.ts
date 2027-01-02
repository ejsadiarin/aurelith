import { grave, line as say, type Line } from '../../game/talk';
import type { KingMemory } from './kingMemory';
import { kingTalk } from './kingTalk';
import type { KingKnows } from './kingTopics';
import { sebastianTalk } from './sebastianTalk';
import type { Voice } from './voices';

/**
 * Darius Dragonheart, the White Knight of Caldrath (#276): where he is and how he opens a talk; what comes after is `kingTalk.ts` (#281).
 * Pure: his body is `KingBody.ts`.
 * By nature he jokes; a grave line turns him into the man the world knows him for.
 */
export type KingPlace = 'throne' | 'dragon' | 'city';

const DAY = { dragon: [6.6, 19.2], city: [8, 19] } as const;
const TURN: readonly KingPlace[] = ['dragon', 'city', 'throne'];

/** Where he would like to be. `talks`: how often the player has talked with him; the first time he always sits on his throne. */
export function kingWish(talks: number, hour: number): KingPlace {
  if (talks <= 0) return 'throne';
  const wish = TURN[(talks - 1) % TURN.length];
  if (wish === 'throne') return wish;
  const [from, to] = DAY[wish];
  return hour >= from && hour < to ? wish : 'throne';
}

/** Where he is: he does not wait beside an empty bed. */
export function kingPlace(talks: number, hour: number, dragonHome: boolean): KingPlace {
  const wish = kingWish(talks, hour);
  return wish === 'dragon' && !dragonHome ? 'throne' : wish;
}

/** Metres: nobody sees him come or go. */
export const UNSEEN = 75;

/** Whether he may go from one place to the other: only while the hero is far from both. */
export function mayMove(hero: readonly [number, number], from: readonly [number, number], to: readonly [number, number]): boolean {
  return Math.min(Math.hypot(hero[0] - from[0], hero[1] - from[1]), Math.hypot(hero[0] - to[0], hero[1] - to[1])) > UNSEEN;
}

const FIRST: readonly Line[] = [
  say('Oh! A visitor. Quick, do I look like a king? Be honest. No, be kind.'),
  say('Darius Dragonheart. Out there they call me the White Knight. In here they call me late for dinner.'),
  say('You came past the dragon and did not run. I like you already. I ran, my first time.'),
  grave('You have fought the Hollow. I can see it in how you stand.'),
  grave('Then hear me. While I sit here, it will not take one stone of this city. Not one.'),
  say('Good! That is the serious part done. Did they show you where the honey bread is?'),
];

const THRONE: readonly (readonly Line[])[] = [
  [
    say('You again! Good. Everybody else in here wants something signed.'),
    say('Do you know why I lie like this? The thing is made of stone. Try it for nine hours.'),
    say('Ten Black Knights in the whole world, and one of them has a numb leg.'),
  ],
  [
    say('How old do I look? Careful. The dragon is listening, and she thinks I am a baby.'),
    say('Whoever the White Dragon blesses grows old slowly. My jokes, sadly, do not.'),
    grave('It also means I have buried more friends than most. So come back alive. That is an order.'),
    say('Was that too much? That was too much. Forget it. Do come back, though.'),
  ],
  [
    say('This scar? I tell every guest a different story. Today it was a goose.'),
    grave('It was not a goose.'),
    say('It was a very large goose.'),
  ],
];

const DRAGON: readonly (readonly Line[])[] = [
  [
    say('Who is a good dragon? Who is the terror of the skies? You are! Yes, you are!'),
    say('Ah. How long have you been standing there?'),
    say('You heard nothing. I was discussing matters of state.'),
  ],
  [
    say('Left of the jaw. No, further left. She leans on you when you find the right spot, so mind your feet.'),
    say('The bards sing that she chose me for my courage. I had a sandwich.'),
  ],
  [
    say('Shh. She is almost asleep.'),
    grave('If anyone ever comes here to harm her, there will be nothing left of them to bury.'),
    say('Would you like to scratch her too? No? More for me.'),
  ],
];

const CITY: readonly (readonly Line[])[] = [
  [
    say('Good day, citizen! I am a normal knight. I do normal knight things. Such as standing.'),
    say('The king? Never met him. Tall, I hear. Very handsome. Terribly funny.'),
    say('Why is everybody bowing? They must be bowing to you. Wave to them.'),
  ],
  [
    say('Sir Darren, at your service. Ordinary knight. Ordinary hair.'),
    say('The baker gave me four loaves and called me Your Maj... Your Magnificent Ordinariness.'),
    say('If a steward with a long list comes by, you have not seen me.'),
  ],
  [
    say('Lovely day for guarding a... what am I guarding? A fountain. It is safe. You are welcome.'),
    grave('I walk here so that I know what I am fighting for.'),
    say('And for the honey bread. Mostly the honey bread.'),
  ],
];

/** What he says there this time. The very first meeting has words of its own. */
export function kingSays(place: KingPlace, talks: number): readonly Line[] {
  if (talks <= 0) return FIRST;
  const all = { throne: THRONE, dragon: DRAGON, city: CITY }[place];
  return all[Math.floor((talks - 1) / TURN.length) % all.length];
}

/** Without his crown he goes by another name, the dragon on his back and all. Nobody believes it. */
export function kingVoice(place: KingPlace, memory: KingMemory, knows: KingKnows): Voice {
  const who = place === 'city' ? { name: 'Sir Darren', trade: 'A perfectly normal knight' } : { name: 'Darius Dragonheart', trade: 'King of Caldrath, the White Knight' };
  return {
    ...who,
    lines: [],
    get talk() {
      return kingTalk(place, memory, knows);
    },
  };
}

// ---- Sebastian, who has served three kings and raised this one ----------------

const aside = (...lines: string[]): readonly string[] => lines;

const ADVICE: Record<KingPlace, readonly (readonly string[])[]> = {
  throne: [
    aside('Welcome to the royal hall. I am Sebastian, advisor to His Majesty.', 'The gentleman lying across the throne is His Majesty.', 'I have asked him to sit up. I have been asking since he was six.', 'Do not be misled. When it matters, there is no one in the world I would rather stand beside.'),
    aside('His Majesty calls this posture "listening with the whole body".', 'I have written it into the protocol. It was easier than winning.'),
    aside('You will find the honey bread in the left cabinet. His Majesty believes that I do not know about the left cabinet.', 'One allows a king his secrets. One also counts the loaves.'),
  ],
  dragon: [
    aside('His Majesty is in a meeting of the highest importance. With the dragon. About her chin.', 'I have moved the ambassadors to four o\'clock.'),
    aside('She let me polish one of her claws, once. I still have the cloth.', 'Please do not tell His Majesty. He would want to come along.'),
  ],
  city: [
    aside('His Majesty is not here. Officially, he is resting. The crown on the seat is resting too.', 'Should you meet a very tall, very cheerful knight in the market, kindly remind him of the treaty. It has a hundred and twelve pages.'),
    aside('He thinks that nobody knows him without the crown.', 'The whole city plays along. I sent them a letter.'),
  ],
};

/** What the advisor says, by where his king is; `talks`: how often one has spoken with him this time in the world. */
export function advisorVoice(place: KingPlace, talks: number, hour: number): Voice {
  const all = ADVICE[place];
  const lines = all[talks % all.length];
  return {
    name: 'Sebastian', trade: 'Advisor to the King', lines,
    get talk() {
      return sebastianTalk(place, lines, talks, all.length, hour);
    },
  };
}
