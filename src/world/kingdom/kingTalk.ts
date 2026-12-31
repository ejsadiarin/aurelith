import { ask, line, type Choice, type Line, type Talk } from '../../game/talk';
import { kingSays, type KingPlace } from './king';
import { PER_VISIT, stepOf, type KingMemory, type Step } from './kingMemory';
import { TOPICS, type KingKnows, type Kind, type Topic } from './kingTopics';

/**
 * A talk with Darius (#281): how he greets, which three topics are up, how one parts, and what is remembered of it. Pure.
 * The first visits at each place keep the words of `king.ts`; after them he greets by how close they are.
 */

const BY_ID = new Map(TOPICS.map((t) => [t.id, t]));
/** One of each kind by turns, so that a battle, a joke and something to use stand side by side. */
const TURNS: readonly Kind[] = ['battle', 'joke', 'tactic', 'you', 'world', 'home'];

const GREETINGS: Readonly<Record<Step, readonly (readonly string[])[]>> = {
  0: [
    ['Ah, the one with the good shoes! Come in, come in. Mind the step. I never do.'],
    ['A visitor! Sebastian, look busy. I will look busy too. ... That is enough.'],
    ['You again! I had hoped so. I had also hoped for lunch, but one cannot have everything.'],
  ],
  1: [
    ['{you}! At last somebody who does not want a signature.', 'Quick, sit down, before one of them comes in.'],
    ['There you are, {you}. I told the dragon that you would come today. I tell her that every day. Today I was right!'],
    ['Do not say anything. You walked. You are tired. You want bread. I know people, {you}.'],
    ['{you}! Settle something. Is a pie a kind of bread? Think carefully. A minister is in tears.'],
    ['I had a speech ready for you. It was wonderful. I sat on it.', 'So: hello, {you}.'],
  ],
  2: [
    ['{you}! My favourite noise in this castle: your boots. Then the kitchen bell. Then nothing for a long while.'],
    ['I kept your place warm. The dragon kept my place warm. It has been a slow day.', 'Tell me everything, {you}. Leave out the weather.'],
    ['Finally! I have been king all morning without a single witness.', 'What do you need, {you}? A joke, a sword, a sandwich? I have two of those.'],
    ['Sebastian asked for whom I had set the second cup. I said: wait. And here you are.'],
    ['Halt! Who goes there? ... I know that it is you, {you}. I never get to say it any more.'],
    ['You look tired, {you}. No, do not argue, I have mirrors, I know what tired looks like.', 'Sit. The realm can wait. It is good at that.'],
  ],
};

/** Once each: the talk in which they notice that they have become friends. */
const AS_FRIENDS: Readonly<Record<1 | 2, { open: readonly string[]; choices: readonly Choice[] }>> = {
  1: {
    open: ['There you are! I have been thinking. Sebastian says that I should not do it alone, so I waited for you.', 'You come here, you ask for nothing, you laugh in the right places. I believe that this is what people call a friend.', 'So I need something to call you. "Traveller" is what I call people who owe me money. What will it be?'],
    choices: [
      ask('nick=Sparrow', 'kind', 'You choose.', 'Hm. Small thing, comes back every time, steals bread ... Sparrow!', 'Sparrow it is. Sebastian, write it down. No, in the GOOD book.'),
      ask('nick=Trouble', 'joking', 'Most people call me trouble.', 'Trouble! Ha! "Your Majesty, Trouble is at the gate." I cannot wait for that.', 'Two guards will faint. It will be wonderful.'),
      ask('nick', 'blunt', 'My name will do.', '{name}. {name}! It is a good one, too. One can shout it across a yard. I have tried.', 'And you call me Darius. Not in front of the ambassadors. Or do. Yes. Please do.'),
    ],
  },
  2: {
    open: ['Ah, {you}. Sit down. No, not there, that is for guests.', 'I have had a chair made. It is by the wall. It has your sign on the back. I drew it myself, so it looks a little like a potato.', 'I have ten thousand people who would die for me. I have about two who tell me when I have flour on my nose. That chair is for the second kind.'],
    choices: [
      ask('chair=moved', 'kind', 'Nobody ever made me a chair.', 'Then nobody was paying attention.', 'You are my best friend, {you}. The dragon knows. She took it well. She only ate the first chair.'),
      ask('chair=potato', 'joking', 'It looks a lot like a potato.', 'It is a NOBLE potato!', 'You see? That is why you have a chair. Best friend I ever had, and not a drop of respect.'),
      ask('chair=flour', 'blunt', 'You have flour on your nose.', '... Since when?', 'Since this MORNING? I received two embassies! Nobody said a word! You see, {you}? You see why I need you?'),
    ],
  },
};

const BYES: Readonly<Record<Step, readonly Choice[]>> = {
  0: [
    ask('bye', 'blunt', 'I should go.', 'Already? Take some bread. Take two. Nobody counts them. ... Sebastian counts them. Take one.'),
    ask('bye', 'kind', 'Thank you for your time.', 'I have plenty of it! Too much, says everybody who works. Come back.'),
  ],
  1: [
    ask('bye', 'kind', 'See you soon, Darius.', 'You had better! I have started three stories and finished none.'),
    ask('bye', 'blunt', 'I have to move on.', 'Go, go. Knees soft, eyes open, eat something. That was the whole academy in one breath.'),
    ask('bye', 'joking', 'Try to do some work today.', 'Slander! ... Leave quietly. If they hear you go, they will come in.'),
  ],
  2: [
    ask('bye', 'kind', 'Take care of yourself, old friend.', 'Old? OLD? ... Come here. There. Now go, before I get your cloak wet.'),
    ask('bye', 'joking', 'Do not burn the castle down.', 'That was one time! And it was mostly the stove!', 'Come back in one piece, {you}.'),
    ask('bye', 'blunt', 'I am off. Something out there needs hitting.', 'Then hit it once from me. On the left. They never expect the left.', 'And come back, {you}. I mean that in the nicest and most royal way.'),
  ],
};
const BYE_DARREN = ask('bye', 'joking', 'Carry on, Sir Darren.', 'I shall! Normally! As always!');

const round = <T>(list: readonly T[], n: number): T => list[((n % list.length) + list.length) % list.length];

/** What he calls the player. */
export const nameFor = (memory: KingMemory, knows: KingKnows): string => memory.told.nick || (memory.step > 0 ? knows.name : 'traveller');

/** The words with the player's name in them; a name that opens a line keeps its capital. */
function called(choice: Choice, name: string, own: string): Choice {
  const fill = (l: Line): Line => {
    if (!/\{(you|name)\}/.test(l.text)) return l;
    const text = l.text.replaceAll('{you}', name).replaceAll('{name}', own);
    return { ...l, text: text[0].toUpperCase() + text.slice(1) };
  };
  return { ...choice, answer: choice.answer.map(fill), ...(choice.then && { then: choice.then.map((c) => called(c, name, own)) }) };
}

/** What the words of a topic are for this player. */
function told(topic: Topic, memory: KingMemory): Choice {
  if (!topic.vary) return topic;
  const [key, answers] = topic.vary;
  return { ...topic, answer: answers[memory.told[key]] ?? [] };
}

/** Whether it can come up at all now, heard or not. */
function open(topic: Topic, place: KingPlace, step: Step, memory: KingMemory, knows: KingKnows, asked: ReadonlySet<string>): boolean {
  if ((topic.step ?? 0) > step || asked.has(topic.id)) return false;
  // A disguise is a disguise: down there he only talks as Sir Darren.
  if ((topic.kind === 'darren') !== (place === 'city')) return false;
  if (topic.place && topic.place !== place) return false;
  if (topic.needs && (!memory.heard.includes(topic.needs) || asked.has(topic.needs))) return false;
  if (topic.vary && !(memory.told[topic.vary[0]] in topic.vary[1])) return false;
  return !topic.when || topic.when(knows, memory);
}

/** Up to three of them: one a kind by turns, new ones first; where all has been heard, what is longest ago. Questions about the player come once. */
export function kingTopics(place: KingPlace, memory: KingMemory, knows: KingKnows, asked: ReadonlySet<string>, step: Step = stepOf(memory.bond)): readonly Choice[] {
  const free = TOPICS.filter((t) => open(t, place, step, memory, knows, asked));
  // A question the player has walked away from is asked again.
  const unanswered = (t: Topic): boolean => t.kind === 'you' && !!t.then && !(t.then[0].id.split('=')[0] in memory.told);
  const fresh = free.filter((t) => !memory.heard.includes(t.id) || unanswered(t));
  const known = free.filter((t) => t.kind !== 'you' && memory.heard.includes(t.id)).sort((a, b) => memory.heard.indexOf(a.id) - memory.heard.indexOf(b.id));
  if (place === 'city') return [...fresh, ...known].slice(0, 3).map((t) => told(t, memory));
  const from = memory.talks + [...asked].filter((id) => BY_ID.has(id)).length;
  const out: Topic[] = [];
  for (const list of [fresh, known]) {
    for (let i = 0; i < TURNS.length && out.length < 3; i++) {
      const kind = round(TURNS, from + i);
      const next = list.find((t) => t.kind === kind);
      if (next && !out.some((t) => t.kind === kind)) out.push(next);
    }
  }
  return out.map((t) => told(t, memory));
}

/** The friendship step to be celebrated in this talk, if there is one. */
const dawning = (place: KingPlace, memory: KingMemory): 1 | 2 | null => {
  const now = stepOf(memory.bond);
  return place !== 'city' && memory.talks > 0 && now > memory.step ? ((memory.step + 1) as 1 | 2) : null;
};

/** Which of the three openings he has at each place has not been heard yet. */
const oldWords = (place: KingPlace, memory: KingMemory): number | null => [0, 1, 2].find((i) => !memory.heard.includes(`${place}${i}`)) ?? null;

export function kingTalk(place: KingPlace, memory: KingMemory, knows: KingKnows): Talk {
  const fill = (c: Choice): Choice => called(c, nameFor(memory, knows), knows.name);
  const step = Math.min(memory.step, stepOf(memory.bond)) as Step;
  const news = dawning(place, memory);
  const old = oldWords(place, memory);
  let first: readonly Line[];
  if (news) first = AS_FRIENDS[news].open.map(line);
  // His old words once at each place, in the order they were written; as Sir Darren he has no others.
  else if (memory.talks <= 0) first = kingSays(place, 0);
  else if (old !== null || place === 'city') first = kingSays(place, (old ?? memory.talks) * 3 + 1);
  else first = round(GREETINGS[step], memory.talks).map(line);
  const bye = place === 'city' ? BYE_DARREN : round(BYES[step], memory.talks);
  return {
    open: fill({ ...bye, answer: first }).answer,
    topics: (asked) => {
      const met = news && !AS_FRIENDS[news].choices.some((c) => asked.has(c.id));
      return (met ? AS_FRIENDS[news].choices : kingTopics(place, memory, knows, asked, news ?? step)).map(fill);
    },
    bye: { ...fill(bye), bye: true },
  };
}

/** Something was said to him. `gained`: the bond this visit has brought so far; returns what it adds. */
export function kingHears(memory: KingMemory, choice: Choice, knows: KingKnows, gained: number): number {
  const { id } = choice;
  if (choice.bye) return 0;
  const cut = id.indexOf('=');
  let more = 0;
  if (id === 'nick') memory.told.nick = knows.name;
  else if (cut > 0) {
    memory.told[id.slice(0, cut)] = id.slice(cut + 1);
    more = 1;
  } else if (!memory.heard.includes(id)) more = 1;
  if (BY_ID.has(id)) {
    memory.heard = memory.heard.filter((h) => h !== id);
    memory.heard.push(id);
  }
  more = Math.max(0, Math.min(more, PER_VISIT - 2 - gained));
  memory.bond += more;
  return more;
}

/** They part. */
export function kingParts(memory: KingMemory, place: KingPlace, before: Pick<KingMemory, 'bond' | 'step' | 'talks'>): void {
  const news = dawning(place, { ...memory, ...before });
  const old = oldWords(place, memory);
  if (news) memory.step = news;
  else if (memory.talks > 0 && old !== null) memory.heard.push(`${place}${old}`);
  memory.talks++;
  memory.bond += 2;
}
