import type { Rank } from '../../visuals/hollow/dye';
import { ask, line, NIGHT, offered, rota, shuffled, within, type Choice, type Talk } from '../../game/talk';
import type { Role } from './people';
import { ROOM_CHOICES } from './roomVoices';
import { PUPIL, TEACHER } from './topics/academy';
import { LASTLIGHT, VILLAGE, WREN } from './topics/lastlight';
import { HOUSES, NOBLE } from './topics/noble';
import { GUARD, RANKS, RELIEF } from './topics/ranks';
import { ROVER } from './topics/rover';
import { SELLER } from './topics/seller';
import { TOWN, TRADES } from './topics/town';

/**
 * How Caldrath's people and the folk of Lastlight are talked to (#281): which topics go with whom, what is added by trade, house or
 * duty, what is said only by night, and what to somebody who comes back. The words themselves are in `topics/`. Small talk only:
 * the kingdom's story is told elsewhere (#174).
 */
export type Circle = 'town' | 'seller' | 'guard' | 'knight' | 'pupil' | 'noble' | 'rover' | Rank;

export const CIRCLES: Readonly<Record<Circle, readonly Choice[]>> = { town: TOWN, seller: SELLER, guard: GUARD, knight: TEACHER, pupil: PUPIL, noble: NOBLE, rover: ROVER, ...RANKS };

/** When somebody is spoken to: the hour of the day, and how often one has talked with them before. */
export interface Meeting {
  hour: number;
  visit: number;
}

type Manner = 'plain' | 'watch' | 'young' | 'high' | 'home';
const BYES: Readonly<Record<Manner, readonly Choice[]>> = {
  plain: [ask('bye', 'kind', 'I must be going. Take care.', 'And you. Mind the carts.'), ask('bye', 'blunt', 'I have to go on.', 'So do I, really. I had only forgotten it.'), ask('bye', 'kind', 'It was nice to talk to you.', 'It was! Come by again. I am always here or nearly here.')],
  watch: [ask('bye', 'kind', 'Have a quiet watch.', 'The best wish there is. Safe steps.'), ask('bye', 'blunt', 'I will not keep you.', 'You did not. Go well.')],
  young: [ask('bye', 'joking', 'Back to work, future knight.', 'Yes! At once! ... In a moment!'), ask('bye', 'kind', 'Good luck with your training.', 'Thank you! I will wave from the wall when my name is on it!')],
  high: [ask('bye', 'kind', 'I wish you a pleasant day.', 'And you. Do use the great stair, the view is included.'), ask('bye', 'blunt', 'I must go.', 'Of course. One always must.')],
  home: [ask('bye', 'kind', 'See you around.', 'You will. It is a small ring.'), ask('bye', 'kind', 'I am off. Look after each other.', 'We do. The lamp stays on.')],
};
/** From the lighting of the lamps to dawn. */
const GOOD_NIGHTS: Readonly<Record<Exclude<Manner, 'home'>, readonly Choice[]>> = {
  plain: [ask('bye', 'kind', 'Good night.', 'Good night. Have you got a light? Good. Then go.'), ask('bye', 'kind', 'Sleep well.', 'And you. Mind the kerb.'), ask('bye', 'blunt', 'It is late. I must go.', 'It is only late for those who have to get up. ... I have to get up.')],
  watch: [ask('bye', 'kind', 'Have a quiet night.', 'We hold. Good night.'), ask('bye', 'blunt', 'I will leave you to your watch.', 'Keep to the lamps. If you hear somebody behind you, that is one of us.')],
  young: [ask('bye', 'joking', 'I have not seen you.', 'Seen whom? Exactly! Good night!'), ask('bye', 'kind', 'Off to bed, future knight.', 'In a moment! Only as far as the next lamp!')],
  high: [ask('bye', 'kind', 'I wish you a good night.', 'And you. Do look back from the corner. The stair is at its best when one is leaving.'), ask('bye', 'blunt', 'I must go to bed.', 'How sensible. In my house that is done by the clock, and nobody sleeps.')],
};
const MANNER: Readonly<Record<Circle, Exclude<Manner, 'home'>>> = { town: 'plain', seller: 'plain', rover: 'plain', guard: 'watch', knight: 'watch', grey: 'watch', blue: 'watch', purple: 'watch', red: 'watch', black: 'watch', pupil: 'young', noble: 'high' };

/** What somebody says first by night, at the first meeting. */
export const BY_NIGHT: Readonly<Record<Circle, readonly (readonly string[])[]>> = {
  town: [
    ['Good evening. You are out late, and you have picked a good night for it.', 'The lamps were lit early. The keeper is in love, they say.'],
    ['Oh! You gave me a start. I was listening to the fountain.', 'One forgets that it talks all day long.'],
    ['Evening. I only wanted to see whether the stars are out.', 'They are. Now I have no reason left to be standing here. Do not tell anybody.'],
  ],
  seller: [
    ['You are late! Or very early. I have some left either way.', 'By lamplight everything looks more delicious. I do not charge for the lamp.'],
    ['I was just about to put the cloth over it.', 'But for a face like that I shall fold it up again.'],
  ],
  guard: [
    ['Good evening. Have you got a light with you?', 'It is no order. One only asks.'],
    ['All quiet. You may walk as loudly as you like, as far as the eighth bell.', 'After that, think of her up there.'],
  ],
  knight: [
    ['Hush. Forty of them are asleep behind that wall, and four are pretending.', 'I can tell by the breathing.'],
    ['You are up late. So am I. It comes with the work.', 'By day I teach them. By night I count them.'],
  ],
  pupil: [
    ['You have not seen me! I have not seen you, either!', 'If anybody comes, I am a bush.'],
    ['Shh! They are all asleep. The teacher, too. I hope.', 'I only came out to look at the lamps. And to see if there are any buns.'],
  ],
  noble: [
    ['Good evening. How refreshing to meet somebody who was not at dinner.', 'I have said "how delightful" thirty-one times. I counted.'],
    ['You find me without my coat of arms. I let it sleep.', 'At night the upper ring is almost a place to live in.'],
  ],
  rover: [
    ['You, too? I always walk through a city once by night. Then I know whether I may trust it.', 'This one has a knight at every corner. One of them wished me sweet dreams.'],
    ['I have a bed up there, paid for, with a pillow. And here I am.', 'Old habit. I had to see where the road goes on.'],
  ],
  grey: [
    ['Good evening! All is well. I have just been all the way round to check.', 'Do you have a light? You may share mine. I am going that way. I am going every way.'],
    ['Halt! ... I mean, good evening. I am sorry. It is my third night watch.', 'I have not yet had anybody to say "halt" to.'],
    ['You are safe here. I have looked behind everything.', 'Behind some things I have looked twice.'],
  ],
  blue: [
    ['Evening. Nothing has happened. That is how it should be.', 'It takes forty of us to make sure that nothing happens.'],
    ['Walk in the middle, where the lamps are. The left gutter is deep.', 'I know it personally.'],
  ],
  purple: [
    ['You cannot sleep, either? Come, a few steps. It is easier with two.', 'I am not on watch. I only look whether the lamps are all still there.'],
    ['Good evening. Do you hear that? Nothing.', 'You have no idea how long I rode for that.'],
  ],
  red: [
    ['Good evening.', 'It is a fine night. I thought that somebody should see it.'],
    ['Do not be startled. I stand in the dark so that it has somebody in it.', 'The lamp is down there, behind my foot.'],
  ],
  black: [['It is late.', 'Go on looking at the lamps. I am looking at the rest.'], ['You saw me. Most people do not, at this hour.', 'Good eyes. Do not tell the grey one over there. He is trying so hard.']],
};

/** To somebody who comes back: not the same words again. */
const AGAIN: Readonly<Record<Manner, readonly string[]>> = {
  plain: ['You again! Good. I was just looking for a reason to stop working.', 'Back already? The city does that to people.', 'Ah, the face I know! What can I do for you?'],
  watch: ['You are back. All quiet since you left.', 'It is you. Still in one piece, I see.', 'Ah, it is you. At ease. I mean me.'],
  young: ['You came back! I told the others about you, and they did not believe me.', 'It is you! Quick, look as if we were talking about something important.', 'Again! Do you have a new story?'],
  high: ['Ah, our visitor. You are becoming a habit. A pleasant one.', 'Back again? Then you have good taste.', 'How nice. I was afraid that it would be the tax collector.'],
  home: ['Back from the road? Sit down first.', 'There you are. The kettle is still warm.', 'You have dust on you. Good dust. Where from?'],
};

/** Everything that somebody is talked to with; `ordered`: their topics, those nearest to them first. */
function talk(lines: readonly string[], ordered: readonly Choice[], manner: Exclude<Manner, 'home'>, seed: number, { hour, visit }: Meeting): Talk {
  const byes = (within(NIGHT, hour) ? GOOD_NIGHTS : BYES)[manner];
  const again = AGAIN[manner];
  return {
    open: visit === 0 ? lines.map(line) : [line(again[(seed + visit) % again.length])],
    topics: offered(ordered, hour, visit),
    bye: { ...byes[(seed + visit) % byes.length], bye: true },
  };
}

export interface Citizen {
  circle: Circle;
  trade: string;
  lines: readonly string[];
  seed: number;
  /** In the change of the guard (#283). */
  relief?: boolean;
}

/** One of Caldrath's people: what goes with their trade, house or duty first, then what one may ask anybody of their kind. */
export function citizenTalk({ circle, trade, lines, seed, relief }: Citizen, at: Meeting): Talk {
  const own = relief ? RELIEF : circle === 'town' ? (TRADES[trade] ?? []) : circle === 'noble' ? (HOUSES[trade] ?? []) : [];
  const first = within(NIGHT, at.hour) ? BY_NIGHT[circle][seed % BY_NIGHT[circle].length] : lines;
  return talk(first, [...shuffled(own, seed), ...shuffled(CIRCLES[circle], seed)], MANNER[circle], seed, at);
}

/** #286: those behind a door. Who keeps a shop always offers to show it, whatever else there is to say. */
export function roomTalk(role: Role, lines: readonly string[], seed: number, at: Meeting): Talk {
  const own = ROOM_CHOICES[role];
  const wares = own.filter((c) => c.store);
  // A few of the street's topics besides, none that is for old acquaintances or for the open sky at night.
  const more = shuffled(TOWN, seed).filter((c) => !c.hours && !c.since && !own.some((o) => o.id === c.id)).slice(0, wares.length > 0 ? 2 : 4);
  const said = talk(lines, [...shuffled(own.filter((c) => !c.store), seed), ...more], 'plain', seed, at);
  return { ...said, topics: (asked) => [...wares, ...said.topics(asked)] };
}

/** Lastlight's folk are eight, each with words of their own. */
export function villagerTalk(id: number, trade: string, lines: readonly string[], visit: number): Talk {
  const own = trade === 'Gardener' ? WREN : (LASTLIGHT[trade] ?? []);
  return {
    open: visit === 0 ? lines.map(line) : [line(AGAIN.home[(id + visit) % AGAIN.home.length])],
    topics: rota([...own, ...shuffled(VILLAGE, id + 1)], visit),
    bye: { ...BYES.home[(id + visit) % BYES.home.length], bye: true },
  };
}
