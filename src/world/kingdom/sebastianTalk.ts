import { ask, during, later, LATE, lead, line, NIGHT, offered, type Choice, type Talk } from '../../game/talk';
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
  lead(ask('letters', 'curious', 'Does the king truly write all those letters?', 'By his own hand. I am permitted to sharpen the quills. I am not permitted to say that it is late.', 'The first ones he wrote were long. Now they are short, and it takes him twice the time.'),
    ask('letters=read', 'kind', 'Do you read them?', 'I seal them. One can do that with one\'s eyes shut, if one has had practice.'),
    ask('letters=answer', 'curious', 'Do people write back?', 'All of them. There is a chest. He has asked me to save it first in case of fire.', 'I said: "Before the crown, Majesty?" He said: "Which crown?"')),
  ask('dragonpost', 'joking', 'You read letters to the dragon?', 'Children write to her. Somebody has to. On Fridays, after the accounts.', 'I do the voices. I had not intended to. She looked at me until I did.'),
  ask('houses', 'joking', 'How do you deal with the old houses?', 'I seat them by precedence. There are three books on the matter. I have written a fourth, and it agrees with everybody.', 'It is very short. It says: "You are quite right."'),
  ask('relief', 'curious', 'Did you order the change of the guard?', 'I ordered that the posts be relieved. The plumes, the two salutes and the crowd came about by themselves.', 'I have timed it. It is never late. In this castle that is something one goes and looks at.'),
  ask('knights', 'kind', 'You know every knight by name?', 'And by shoe size. One of the two is needed for the other.', 'When the riders are due, I have the boots put by the fire. A warm boot says what an address of welcome cannot.'),
  ask('pride', 'blunt', 'What are you proudest of?', 'Nobody has gone hungry in this city for twenty-six years. It makes no song. It is a column of figures.', 'On bad evenings I take it out and read it. It is a beautiful column.'),
  ask('mistake', 'blunt', 'Have you ever made a mistake?', 'In my fourth year here. I advised caution. It was sound advice, and it came an hour too late for somebody.', 'Since then I walk faster. People take it for zeal.'),
  ask('customs', 'curious', 'Which custom here do you like best?', 'The cups on the sills. No decree was ever needed for it. I have looked. I found nothing but cups.', 'There is one on my own sill. It is turned over more often than His Majesty suspects.'),
  ask('joke', 'joking', 'Do you know any jokes?', 'One. An ambassador, a treasurer and a goat enter the council. The minutes do not say which of them spoke first.', 'It is not, strictly speaking, a joke. I was there.'),
  ask('cushion', 'joking', 'Who stitched "Bread before banners" on that cushion?', 'It was delivered anonymously. The stitches are uneven, and there is honey on the thread.', 'I have placed it where ambassadors sit.'),
  ask('stadium', 'curious', 'What do you think of the new stadium?', 'I approved a roof, four gates and a sensible number of seats. I have now signed for two nostrils.', 'I went to see the left one. I stayed for an hour. I have approved the eyelids.'),
  ask('fear', 'kind', 'Is there anything you are afraid of?', 'Stairs, in wet weather. Poetry, in any. And the sound of one horse coming back where there ought to be forty.', 'The last one I have heard once. It was a messenger with good news. I sat down on the steps all the same.'),
  later(1, ask('again', 'joking', 'Am I on your list today?', 'In ink. Until last week you were in pencil.')),
  later(2, ask('tea', 'kind', 'Was there tea at your door yesterday?', 'There was. It had three sugars in it and a feather. White, and about as long as my arm.', 'I conclude that he had help carrying it.')),
  later(3, ask('trust', 'kind', 'You have stopped calling me "the visitor".', 'I have moved you to another page. It has no heading. His Majesty is on it, and a few others.', 'Kindly do not make anything of it. It is a matter of filing.')),
  during(NIGHT, lead(ask('n-window', 'curious', 'Which window is it that always stays lit?', 'The city has views on that. Letters, cheese. I have heard "a ghost" from a very sensible glazier.', 'It is a linen cupboard.'),
    ask('n-window=why', 'curious', 'A linen cupboard?', 'In a bad winter His Majesty worked there by the window, because the chimney passes behind it. Afterwards he moved. And people asked whether all was well.', 'So I go up each evening and light the lamp among the tablecloths. The city sleeps better. So do I.'),
    ask('n-window=keep', 'kind', 'I will not tell anybody.', 'I had assumed so. I have told nobody for nineteen years, and it was beginning to weigh on me.', 'It is a very good cupboard.'))),
  during(NIGHT, ask('n-late', 'kind', 'You are still at your post?', 'The day has one hundred and forty items and only twenty-four hours. I have raised it with the bell ringer.')),
  during(NIGHT, ask('n-sleep', 'joking', 'The dragon is snoring.', 'In four-four time. The night watch marches to it. We did try to have them march to something else.', 'When she is away I cannot sleep. I have reported this to nobody.')),
  during(LATE, ask('n-soup', 'curious', 'Do you know about the soup by the stair?', 'I know that it exists, who pays for it, and that he went there tonight in a cloak turned inside out.', 'I also know who stood beside him with the ladle. They greeted each other as strangers. They have done so for nine years.')),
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
export function sebastianTalk(place: KingPlace, lines: readonly string[], visit: number, old: number, hour: number): Talk {
  return {
    open: visit < old ? lines.map(line) : [line(AGAIN[visit % AGAIN.length])],
    topics: offered([...HERE[place], ...ANYWHERE], hour, visit),
    bye: { ...BYES[visit % BYES.length], bye: true },
  };
}
