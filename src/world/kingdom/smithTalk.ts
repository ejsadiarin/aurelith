import { friendStep, MOST_A_VISIT, takeGift, type Friend, type FriendStep } from '../../game/friends';
import { isArmouryItem, itemScore } from '../../game/content';
import type { BagEntry, ConsumableId } from '../../game/inventory';
import { ask, line, type Choice, type Line, type Talk } from '../../game/talk';
import { SMITH_TOPICS, type SmithKind, type SmithKnows, type SmithTopic } from './smithTopics';

/**
 * A talk with Borin Emberhand (#285): how he greets, which three topics are up, the gifts, and what he keeps of it. Pure.
 * A gift is one of the topics while there is something in the bag for him; its answers hang on what it is and how often he has had it.
 */
export type SmithGift = 'wine' | 'ale' | 'roast' | 'posy' | 'ore' | 'gear';

/** Something in the hero's bag that he would like; `id` is the bag's own. */
export interface Offered {
  id: string;
  kind: SmithGift;
  name: string;
}

/** What each is worth to him the first time, best first; the bag's things that make them. */
export const GIFTS: Readonly<Record<SmithGift, { worth: number; say: string }>> = {
  ore: { worth: 9, say: 'Star iron. I thought of you.' },
  gear: { worth: 7, say: '{name}. You should have it.' },
  wine: { worth: 6, say: 'A bottle of red, from the south slope.' },
  ale: { worth: 5, say: 'A jug of black ale.' },
  roast: { worth: 5, say: 'A roast, still hot.' },
  posy: { worth: 4, say: 'Flowers.' },
};

const THINGS: Partial<Record<ConsumableId, SmithGift>> = { wine: 'wine', ale: 'ale', roast: 'roast', posy: 'posy', starore: 'ore' };

/** What in the bag is for him: one of each, and of gear the least of the good pieces; `kept`: worn in a build, never offered. */
export function forTheSmith(bag: readonly BagEntry[], kept: (id: string, family?: string) => boolean): Offered[] {
  const out: Offered[] = [];
  let gear: Extract<BagEntry, { kind: 'gear' }> | null = null;
  for (const e of bag) {
    if (e.kind === 'consumable') {
      const kind = THINGS[e.id];
      if (kind && !out.some((o) => o.kind === kind)) out.push({ id: kind, kind, name: e.id });
    } else if (e.item.rarity !== 'common' && !isArmouryItem(e.item) && !kept(e.item.id, e.item.family) && (!gear || itemScore(e.item) < itemScore(gear.item))) gear = e;
  }
  if (gear) out.push({ id: gear.uid, kind: 'gear', name: gear.item.name });
  return out;
}
/** What leaves the bag for a gift that is no gear. */
export const thingOf = (kind: SmithGift): ConsumableId | null => (Object.keys(THINGS) as ConsumableId[]).find((id) => THINGS[id] === kind) ?? null;

/** The first time, the second, and from then on by turns. */
const THANKS: Readonly<Record<SmithGift, readonly (readonly string[])[]>> = {
  wine: [
    ['Wine? For me? Do I look like ... give it here. Quickly, before you think better of it.', 'South slope. The old vines. Somebody told you! Or you have a nose. We are going to get along, long one.'],
    ['Again the good one! You remembered.', 'This one I will not drink alone. That is a threat.'],
    ['You know, a cellar is only a room until somebody keeps bringing you bottles.', 'Now it is a cellar. I have put up a shelf. It has a little sign, and the sign says "hands off".'],
    ['Red like cherry heat. That is the only wine list I understand.', 'Thank you, {you}. Put it in the shade. No, further. Further. The tailor has long arms.'],
  ],
  ale: [
    ['Black ale! From the Long Table, from the back cellar!', 'Do you know what they told me about you? Nothing. And now I know that you are a person of quality.'],
    ['Is that ... it is! And it is still cold! Did you run?', 'You ran. With a jug. Through the whole market. Now THAT is what I call craft.'],
    ['Put it down there, beside the other one. What other one? Exactly. It is empty. That is why I am so glad.', 'To short legs and long evenings!'],
    ['If you keep this up, I will need a bigger belt. I shall have to make one. I know a smith.'],
  ],
  roast: [
    ['Meat! With the crust on! And who told you that I had forgotten to eat?', 'I had not forgotten. I had postponed it. Since yesterday.'],
    ['Come here, you beautiful thing. Not you. The roast. You as well.', 'There are two plates here. One of them is yours. That is not a question.'],
    ['You feed me like a prize pig. I notice that. I am not saying stop.'],
    ['Crackling! Hear that? That is the second-best sound in the world, after a clean strike.', 'Third best. There is also the last nail on a Friday.'],
  ],
  posy: [
    ['Flowers.', '... In a hundred and forty years nobody has given me flowers. Swords, yes. Bills. Once a goat.', 'I don\'t have a vase. I will make a vase. Go away for a moment. It is the smoke.'],
    ['More of them? They will say that I have gone soft.', 'Let them say it! Violets go very well with soot. Look at that. LOOK at that!'],
    ['The vase is on the windowsill now, where the sun was. I turn it round in the mornings.', 'If you tell the knights, I will shoe your boots.'],
    ['Do you know what the farrier said? "Somebody likes you, Borin." I had to go and hit something. Thank you, {you}.'],
  ],
  ore: [
    ['Is that ... don\'t move. Don\'t breathe. Put it down on the cloth.', 'STAR IRON! From up there! It fell out of the sky, and you carry it about in a bag, between the apples!', 'I last saw a piece when I still had my first beard. You don\'t know what you are giving away. No, no, too late, it is mine!'],
    ['Another one? Where do you find them? No, don\'t tell me. I would go there myself, and I have the wrong legs for it.', 'Hear it? It hums. It knows that it is home.'],
    ['Star iron. I should have got used to it by now. Look at my hands. I have not got used to it.', 'I am laying these aside for something. You will hear of it. In the truest sense of the word.'],
    ['Do you know what I tell the others? That I have a supplier. "Very tall," I say. "Very secretive. No manners." They are green with envy.'],
  ],
  gear: [
    ['For me? This is good work. This is somebody\'s good work.', 'Most people bring me such things so that I tell them what they are worth. You put it down and say: have it. Hm.', 'It goes on the shelf up there. Where I see it when I look up.'],
    ['Look at the seam on that! No, look! I could kiss whoever did that. I could also hit them, for not leaving a name.'],
    ['You bring me the work of others, and I learn something each time. At my age! It is outrageous.', 'I will tell you a secret, {you}: that is the best gift for a master. Something that he did not know yet.'],
    ['Oh, that is clever. That is a VERY clever rivet. I am going to steal that.', 'Steal the idea! The rivet stays where it is. I am a smith and no barbarian.'],
  ],
};
const ENOUGH: readonly Line[] = [line('Twice in one day? Put that away. I am a smith and not a church.'), line('Tomorrow. If you still want to be rid of it tomorrow, I shall be standing here. I am always standing here.')];

const BY_ID = new Map(SMITH_TOPICS.map((t) => [t.id, t]));
const TURNS: readonly SmithKind[] = ['steel', 'joke', 'work', 'you', 'knight', 'people'];

const FIRST: readonly string[] = ['Mind the sparks! They don\'t know you yet.', 'Borin Emberhand. Yes, THE Borin Emberhand. No, I don\'t do horseshoes. What do you want to know, long one?'];
const GREETINGS: Readonly<Record<FriendStep, readonly (readonly string[])[]>> = {
  0: [
    ['You again! Looking, or buying? Looking is free. Breathing on the blades is extra.'],
    ['Stand over there, long one, you are in the light. In the fire\'s light! The other one doesn\'t count any more.'],
    ['Wait. Two more strokes. ... There. Now I have ears.'],
  ],
  1: [
    ['Ha! The one with the questions. Come in, come in, the iron is patient. No, it isn\'t. Be quick!'],
    ['Back in one piece? Good. Dead customers never come back, and then where would I be?'],
    ['Long one! Tell me something, but tell it loudly. I have been hammering since six.'],
    ['Ah, a face that I know. And nothing is broken on you? Then you are not here for work. Even better.'],
  ],
  2: [
    ['There you are! I have saved you a keg. It is empty. That is why it is a seat.'],
    ['I said to the coals this morning: if that long one doesn\'t come by today, I will be unbearable. Well! Lucky coals.'],
    ['Two mugs on the bench. I thought to myself: one of them looks lonely.'],
    ['Oho! Don\'t say anything, I can hear it by the walk. You are hungry, you are tired, and you have something to tell me.'],
  ],
  3: [
    ['{you}! Get in here! The cat has been asking after you. What cat? Never mind the cat!'],
    ['You were away for long. I am not counting. Four days. I am NOT counting.'],
    ['Good! Hold this. No, by the cold end. There, now you are working here.'],
    ['{you}. I was telling Wil about you just now. I may have made you a bit taller.'],
  ],
  4: [
    ['The lantern has been burning since noon. I said to it: calm down, {you} is only late.'],
    ['Ha! I knew it! The fire leaned over toward the door. It only does that for you, and for draughts.'],
    ['Come here, {you}. Let me look at you. Two arms, two legs, stupid grin. Everything is there. Now sit down.'],
    ['You don\'t knock any more. Good! Family doesn\'t knock. Family says "what is there to eat?"'],
  ],
};
/** After the hammer is down. */
const EVENING: Readonly<Record<FriendStep, readonly (readonly string[])[]>> = {
  0: [['The forge is closed, long one. The mouth is still open. What is it?']],
  1: [['Hammer down, mug up. You have good timing, I will say that for you.']],
  2: [['Sit! It is evening. In the evening nobody here is a customer.'], ['Hear that? That is the sound of nobody hammering. It took me a lifetime to learn it.']],
  3: [['{you}! Just the one I need. The day is done, and it was a day that wants to be told to somebody.']],
  4: [['Ah, {you}. Pull up the keg. We look into the coals, and whoever speaks first fetches the bread.']],
};

/** Once each: the talk in which it is noticed that something has changed. */
export const SMITH_SCENES: Readonly<Record<1 | 2 | 3 | 4, { open: readonly string[]; choices: readonly Choice[] }>> = {
  1: {
    open: ['Stop. Stay there.', 'You come in, you ask, you listen to the answer. Do you know how rare that is? People ask me about steel and look at the price.', 'So you are no passer-by. From today you are a customer. That is a title! What should I know about my customers?'],
    choices: [
      ask('cust=honest', 'blunt', 'That I say what I think.', 'Good. Then say it when I have made something ugly.', 'I never have. But if I ever do.'),
      ask('cust=curious', 'curious', 'That I want to know how it is made.', 'HA! That one stands at the front, then. Right there, by the anvil. There is a better view, and more burns.'),
      ask('cust=broke', 'joking', 'That I have hardly any money.', 'You are honest AND poor! You would have made a wonderful smith.', 'The price stays the price. But looking costs nothing, and the fire warms everybody.'),
    ],
  },
  2: {
    open: ['Well, well. I have just noticed something.', 'I looked up at the door today. At the DOOR. In the middle of work. I never do that, that is how you lose a thumb.', 'So this is what we do: I put a second mug beside mine. It has no name on it. What do we drink the first one to?'],
    choices: [
      ask('toast=steel', 'joking', 'To good steel!', 'To good steel! And to bad steel, without which nobody would know the difference!', '... Ahh. Now you are a drinking companion. That cannot be undone. I have tried, with the tailor.'),
      ask('toast=absent', 'kind', 'To those who can\'t be here.', '...', 'You don\'t make it easy for someone with a beard full of smoke. To those who can\'t be here.', 'One more. That one was for them. This one is for us.'),
      ask('toast=thumbs', 'joking', 'To your thumbs.', 'My thumbs! Both of them! May they stay two!', 'Nobody has ever drunk to them. They are quite red. Well. They always are.'),
    ],
  },
  3: {
    open: ['Sit down. I have to say something, and I am no good at it, so don\'t interrupt.', 'I had a sword on the anvil this morning, and it was not going to be anything. And I thought: I must tell that one about it. Not the tailor, not the king. You.', 'With us that is called a friend. We have eleven words for iron and only one for that. So "long one" won\'t do any more. What do I call you?'],
    choices: [
      ask('nick=Anvil', 'joking', 'You decide. You name things for a living.', 'I name SWORDS. Hm. Hm! You stay where you are put, you take a good deal, and you ring true.', 'Anvil! It is the highest thing that I have to give. I say that to no one. Not even to the anvil.'),
      ask('nick', 'kind', 'By my name.', '{name}. {name}. Yes. It is well made. Nothing sticks out.', 'I will scratch it into the bench there. What is on that bench stays. The bench has survived two fires and my cousin.'),
      ask('nick=Longshanks', 'blunt', 'I have grown used to "long one".', 'HA! Longshanks, then! With a capital letter! That makes it a title.', 'And if anybody else calls you that, they have to deal with me. From below.'),
    ],
  },
  4: {
    open: ['There is something here for you. Don\'t get excited, it is small and it is made of iron.', 'It is a key. To this door. I had to put in a lock first, there has never been one. Who would steal from me?', 'I thought: somebody who has a key belongs here even when nobody is at home. So. Do you want it or not? The arm is getting heavy.'],
    choices: [
      ask('key=neck', 'kind', 'I will wear it round my neck.', 'Round ... you can\'t say things like that to an old man! In front of the fire!', 'Family, then. It is settled. Don\'t cry, {you}, or I will start, and then the whole barrel is salt.'),
      ask('key=soup', 'joking', 'Does the onion soup come with it?', 'The SOUP! You read the ring! You read my beard!', 'Pot is on the left, bowls are above it. The big one is yours. It has been yours for weeks, I only hadn\'t told you.'),
      ask('key=back', 'blunt', 'Then I will always have to come back.', 'That is the idea! Did you think that it was about the door?', 'You go wherever you have to go, {you}. But now there is a place that waits for you, and it is loud, and it has a beard.'),
    ],
  },
};

const BYES: Readonly<Record<FriendStep, readonly Choice[]>> = {
  0: [ask('bye', 'kind', 'I will leave you to it.', 'Do that. And close the ... ah. There is no door. Well, then simply go.'), ask('bye', 'blunt', 'I have to go.', 'And I have to hammer. A good division of labour.')],
  1: [ask('bye', 'kind', 'Until next time, master smith.', '"Master smith"! Did you hear that, Cinder? ... I was talking to nobody.'), ask('bye', 'joking', 'Mind your thumbs.', 'Mind your head! There is a sign over the way, everybody your size walks into it.')],
  2: [ask('bye', 'joking', 'Don\'t burn the beard down.', 'Four times! In ninety-one years! That is a very good average!'), ask('bye', 'kind', 'Good evening, Borin.', 'It was, yes. Now it will only be an evening.')],
  3: [ask('bye', 'kind', 'Take care of yourself, Borin.', 'I have a hammer. Take care of YOURSELF.', 'And come back with all your fingers, {you}. I count them!'), ask('bye', 'joking', 'Try to be nice to a customer.', 'I was! Last spring! He has never come back, it frightened him.')],
  4: [ask('bye', 'kind', 'I will be back.', 'I know. You have the key.', 'Go on, {you}. The lantern stays lit. Somebody has to use up all that oil.'), ask('bye', 'joking', 'Leave me some of the soup.', 'There is always some left. I put your bowl over it. The cat has learned to respect that.')],
};

const round = <T>(list: readonly T[], n: number): T => list[((n % list.length) + list.length) % list.length];

/** What he calls the player. */
export const smithName = (friend: Friend, knows: SmithKnows): string => (friend.step >= 3 ? friend.told.nick || knows.name : 'long one');

function called(choice: Choice, you: string, own: string): Choice {
  const fill = (l: Line): Line => {
    if (!/\{(you|name)\}/.test(l.text)) return l;
    const text = l.text.replaceAll('{you}', you).replaceAll('{name}', own);
    return { ...l, text: text.replace(/(^|[.!?] )([a-z])/g, (_m, gap: string, c: string) => gap + c.toUpperCase()) };
  };
  return { ...choice, answer: choice.answer.map(fill), ...(choice.then && { then: choice.then.map((c) => called(c, you, own)) }) };
}

function told(topic: SmithTopic, friend: Friend, knows: SmithKnows): Choice {
  if (!topic.vary) return topic;
  const [key, answers] = topic.vary;
  return { ...topic, answer: answers[key === 'family' ? knows.family : friend.told[key]] ?? [] };
}

function open(topic: SmithTopic, step: FriendStep, friend: Friend, knows: SmithKnows, asked: ReadonlySet<string>): boolean {
  if ((topic.step ?? 0) > step || asked.has(topic.id)) return false;
  if (topic.needs && (!friend.heard.includes(topic.needs) || asked.has(topic.needs))) return false;
  if (topic.vary && topic.vary[0] !== 'family' && !(friend.told[topic.vary[0]] in topic.vary[1])) return false;
  return !topic.when || topic.when(knows, friend);
}

/** Up to `most`: one a kind by turns, new ones first; where all has been heard, what is longest ago. His questions come once. */
export function smithTopics(friend: Friend, knows: SmithKnows, asked: ReadonlySet<string>, step: FriendStep, most = 3): readonly Choice[] {
  const free = SMITH_TOPICS.filter((t) => open(t, step, friend, knows, asked));
  const unanswered = (t: SmithTopic): boolean => !!t.then && !(t.then[0].id.split('=')[0] in friend.told);
  const fresh = free.filter((t) => (t.then ? unanswered(t) : !friend.heard.includes(t.id)));
  const known = free.filter((t) => !t.then && friend.heard.includes(t.id)).sort((a, b) => friend.heard.indexOf(a.id) - friend.heard.indexOf(b.id));
  const from = friend.talks + [...asked].filter((id) => BY_ID.has(id)).length;
  const out: SmithTopic[] = [];
  for (const list of [fresh, known]) for (let i = 0; i < TURNS.length && out.length < most; i++) {
    const kind = round(TURNS, from + i);
    const next = list.find((t) => t.kind === kind);
    if (next && !out.some((t) => t.kind === kind)) out.push(next);
  }
  return out.map((t) => told(t, friend, knows));
}

const dawning = (friend: Friend): 1 | 2 | 3 | 4 | null => (friend.talks > 0 && friendStep(friend.bond) > friend.step ? ((friend.step + 1) as 1 | 2 | 3 | 4) : null);

/** How he takes it, by what it is and how many of them he has had. */
export function thanksFor(kind: SmithGift, before: number): readonly string[] {
  const list = THANKS[kind];
  return before < 2 ? list[before] : list[2 + ((before - 2) % (list.length - 2))];
}

/** "I have something for you", and what of it; null with nothing in the bag. */
function giving(friend: Friend, offered: readonly Offered[], day: number): Choice | null {
  if (offered.length === 0) return null;
  const say = 'I have brought you something.';
  if (friend.given === day) return { ...ask('gift', 'kind', say), answer: ENOUGH };
  const best = [...offered].sort((a, b) => GIFTS[b.kind].worth - GIFTS[a.kind].worth);
  return {
    ...ask('gift', 'kind', say, friend.talks > 2 ? 'Oh? Show me. I am not curious at all. SHOW me!' : 'Me? What for? ... Well, show me.'),
    then: [
      ...best.slice(0, best.length > 3 ? 3 : 4).map((o) => ask(`gift=${o.id}`, 'kind', GIFTS[o.kind].say.replace('{name}', o.name), ...thanksFor(o.kind, friend.gifts[o.kind] ?? 0))),
      ...(best.length > 3 ? [ask('gift-no', 'joking', 'No, another time.', 'You cannot do that! Announce something and then ... that is CRUELTY!')] : []),
    ],
  };
}

export function smithTalk(friend: Friend, knows: SmithKnows, offered: readonly Offered[], day: number, hour: number): Talk {
  const fill = (c: Choice): Choice => called(c, smithName(friend, knows), knows.name);
  const step = Math.min(friend.step, friendStep(friend.bond)) as FriendStep;
  const news = dawning(friend);
  const late = hour >= REST.from || hour < REST.to;
  const list = late && friend.talks % 2 === 1 ? EVENING[step] : GREETINGS[step];
  const first = news ? SMITH_SCENES[news].open : friend.talks <= 0 ? FIRST : round(list, friend.talks);
  const bye = round(BYES[step], friend.talks);
  const gift = giving(friend, offered, day);
  return {
    open: fill({ ...bye, answer: first.map(line) }).answer,
    topics: (asked) => {
      if (news && !SMITH_SCENES[news].choices.some((c) => asked.has(c.id))) return SMITH_SCENES[news].choices.map(fill);
      const brought = gift && !asked.has('gift') ? [gift] : [];
      return [...brought, ...smithTopics(friend, knows, asked, news ?? step, 3 - brought.length)].map(fill);
    },
    bye: { ...fill(bye), bye: true },
  };
}

/** His evening: hammer down from … to (hours). */
export const REST = { from: 18.5, to: 6.5 };

/** Something was said to him. Returns 1 if it was a topic, which counts for the evening's bond (`smithParts`). */
export function smithHears(friend: Friend, choice: Choice, knows: SmithKnows): number {
  const { id } = choice;
  if (choice.bye || id.startsWith('gift')) return 0;
  const cut = id.indexOf('=');
  if (id === 'nick') friend.told.nick = knows.name;
  else if (cut > 0) friend.told[id.slice(0, cut)] = id.slice(cut + 1);
  if (BY_ID.has(id)) {
    friend.heard = friend.heard.filter((h) => h !== id);
    friend.heard.push(id);
  }
  return cut > 0 || BY_ID.has(id) ? 1 : 0;
}

/** It is his now: the bag has let go of it. */
export const smithTakes = (friend: Friend, kind: SmithGift, day: number): number => takeGift(friend, kind, GIFTS[kind].worth, day);

/** They part; `before`: how it stood when they met, `said`: topics of this talk. The first talk of a day brings them nearer, the others are only good company. */
export function smithParts(friend: Friend, before: Pick<Friend, 'bond' | 'step' | 'talks'>, said: number, day: number): void {
  const news = dawning({ ...friend, ...before });
  if (news && SMITH_SCENES[news].choices.some((c) => c.id.split('=')[0] in friend.told)) friend.step = news;
  friend.talks++;
  if (friend.met === day) return;
  friend.met = day;
  friend.bond += Math.min(MOST_A_VISIT, 1 + said);
}
