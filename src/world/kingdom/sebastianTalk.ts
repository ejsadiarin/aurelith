import { ask, line, rota, type Choice, type Talk } from '../../game/talk';
import type { KingPlace } from './king';

/** What one can say to Sebastian (#281), who has served three kings and raised this one: dry, exact, and fonder of him than he admits. */
const ANYWHERE: readonly Choice[] = [
  ask('job', 'curious', 'What does an advisor do?', 'I advise. His Majesty then does something else. Later we find that it was the same thing.', 'It took me some years to see how he does that.'),
  ask('child', 'joking', 'What was he like as a child?', 'Loud. Kind. On the roof.', 'I had a ladder made. It is still in use.'),
  ask('three', 'curious', 'You have served three kings?', 'Three. The first was feared, the second was respected.', 'This one is greeted by name in the market. I had not known that this was allowed.'),
  ask('grave', 'curious', 'I have seen him when he is in earnest.', 'Then you know why I do not worry about the jokes.', 'The jokes are for us, you see. So that we need not think about the other thing all day.'),
  ask('tired', 'kind', 'Do you ever rest?', 'On the first day of the year, between the second and the third bell.', 'It was very pleasant. I have noted it down for next year.'),
  ask('list', 'joking', 'What is on that list?', 'One hundred and forty items. Item one: "get up". We reached item one at noon.'),
  ask('laugh', 'joking', 'The king says that you laughed once.', 'I had something in my throat.', 'It was a hedgehog. I mean, it was a cough.'),
  ask('dragon', 'curious', 'Are you not afraid of the dragon?', 'She eats, she sleeps, she listens when one speaks to her. In twenty years she has not lost a single document.', 'I have worked with worse.'),
  ask('advice', 'curious', 'Have you any advice for me?', 'Read what you sign. Eat before you argue. And stand a little to the left of anybody who says "watch this".', 'The last one I learned here.'),
  ask('friend', 'kind', 'He seems happy when I come.', 'He asks after you. He believes that he does it casually.', 'I have moved the audiences accordingly. There is now half an hour in every day that is called "maintenance".'),
  ask('own', 'kind', 'And who looks after you?', '...', 'Every evening there is a cup of tea at my door. Nobody has ever admitted to it. It is always a little too sweet.', 'I drink it, of course.'),
  ask('sun', 'blunt', 'Do you know who broke the sun?', 'I know who claims to know. It is a long list, sorted by how loudly.'),
  ask('sword', 'blunt', 'Can you fight?', 'I should hope that it will not come to that.', 'The hall has just been polished.'),
];
const HERE: Readonly<Record<KingPlace, readonly Choice[]>> = {
  throne: [
    ask('sit', 'joking', 'Has he ever sat on it properly?', 'At his coronation. For eleven minutes. I have a painting of it.', 'The painter was quick. I had chosen him for that.'),
    ask('hears', 'joking', 'He can hear us, you know.', 'Naturally. That is why I am speaking so clearly.'),
  ],
  dragon: [
    ask('meeting', 'curious', 'Is he in a meeting?', 'With the dragon. The minutes read: "Who is a good girl." It is unclear who said it, and to whom.'),
    ask('wait', 'blunt', 'I would wait for him here.', 'Do. There is a chair. If you hear singing, that is still the meeting.'),
  ],
  city: [
    ask('knows', 'curious', 'Do you know where he is?', 'By the great fountain, being ordinary. Four guards are being ordinary around him.', 'He has not noticed them. Please do not spoil it for them, they have practised.'),
    ask('letter', 'joking', 'You really sent the whole city a letter?', 'Nine thousand copies. "If you meet a very tall knight, you do not know him. Kindly overcharge him for bread, or he will become suspicious."'),
  ],
};
const BYES: readonly Choice[] = [
  ask('bye', 'kind', 'Thank you, Sebastian.', 'Not at all. The way out is the way in. Mind His Majesty\'s boots. They are usually on it.'),
  ask('bye', 'joking', 'Keep him out of trouble.', 'I have given up on that. I keep the trouble informed.'),
  ask('bye', 'kind', 'Get some sleep.', 'An unusual proposal. I shall put it on the list.'),
];
const AGAIN: readonly string[] = [
  'Welcome back. You are expected. You always are, lately.',
  'Ah. You are item seven. I am pleased to say that you are early.',
  'You again. Good. He has been asking what "that noise at the gate" was, in a hopeful tone.',
];

/** `lines`: what he has always said, once each for wherever the king is. */
export function sebastianTalk(place: KingPlace, lines: readonly string[], visit: number, old: number): Talk {
  return {
    open: visit < old ? lines.map(line) : [line(AGAIN[visit % AGAIN.length])],
    topics: rota([...HERE[place], ...ANYWHERE], visit),
    bye: { ...BYES[visit % BYES.length], bye: true },
  };
}
