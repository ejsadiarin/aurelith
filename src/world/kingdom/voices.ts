import type { Rank } from '../../visuals/hollow/dye';
import type { Talk as TalkBack } from '../../game/talk';
import { citizenTalk, roomTalk, type Circle } from './chatter';
import type { Person, Who } from './people';
import { ROOM_WORDS } from './roomVoices';

/** What Caldrath's people say to a stranger (#266). Small talk of a proud, rich city; its story comes later (#174). */
export interface Voice {
  name: string;
  trade: string;
  lines: readonly string[];
  /** #281: what one can say to them; without it they only say their lines. */
  talk?: TalkBack;
}

const MEN = ['Aldric', 'Bennet', 'Corvin', 'Dorian', 'Edric', 'Faren', 'Garrick', 'Halden', 'Ivor', 'Jory', 'Leoric', 'Merrin', 'Osric', 'Perrin', 'Rowan', 'Ulric', 'Wystan'] as const;
const WOMEN = ['Adela', 'Brenna', 'Cateryn', 'Delia', 'Elspeth', 'Fiora', 'Gwenna', 'Helis', 'Isolde', 'Jessamy', 'Liora', 'Maud', 'Nerys', 'Odette', 'Rosalind', 'Sabine', 'Theda', 'Winifred'] as const;

type Talk = readonly [trade: string, ...lines: string[]];

const TOWN: readonly Talk[] = [
  ['Mason', 'See that wall? My grandfather set the lowest stones. I set the top ones.', 'White stone shows every speck of dirt. That is why we keep it clean.'],
  ['Tailor', 'Crimson for the crown, pine for the academy. I dream in those two colours.', 'A cloak should move like a wing. Otherwise it is only a blanket.'],
  ['Lamp keeper', 'At dusk I start at the gate. By the time I reach the castle, the stars are out.', 'Stay for the evening. The whole hill lights up, window by window.'],
  ['Cook', 'The knights eat like horses and thank you like princes.', 'Try the honey bread by the fountains. Then thank me.'],
  ['Courier', 'Seven rings of streets, and I know every shortcut between them.', 'Lost? Look for the great arches. Wherever you stand, they show you the middle.'],
  ['Glazier', 'The windows in the royal hall are ours. Go in the morning, when the sun is in them.', 'Blue is the hard one. It took my mother nine years to get that blue.'],
  ['Gardener', 'The pink trees by the moat bloom longer than anywhere else. Nobody knows why.', 'I like the hour before the market opens. Only me, the birds and the water.'],
  ['Armourer', 'A good breastplate sings when you tap it. A bad one only knocks.', 'Every child here wants to be a knight. Somebody has to make the armour, I tell them.'],
];
const SELLER: readonly Talk[] = [
  ['Trader', 'Fresh today! Well, fresh this morning. Look as long as you like.', 'I sold to a knight of the black rank once. He counted out the coins twice, to be fair to me.'],
  ['Trader', 'You came by the long bridge? Then your feet have earned something sweet.', 'Everybody comes past here sooner or later. That is the best thing about a market.'],
  ['Trader', 'My stall stood by the left fountain for years. The right one has the better light.', 'Come back near closing. I am kinder then.'],
];
const GUARD: readonly Talk[] = [
  ['City guard', 'Welcome to Caldrath, traveller. Keep the peace, and it will keep you.', 'The great street leads straight to the castle. You cannot miss it.'],
  ['City guard', 'Quiet today. I like quiet.', 'If you see a shadow go over the roofs, do not be afraid. Look up.'],
  ['City guard', 'We stand here in sun and in rain. The stone ones out on the road never complain, so neither do we.', 'Safe steps.'],
];
const KNIGHT: readonly Talk[] = [
  ['Knight of the academy', 'Strength is the first thing we teach, and the least of them.', 'Watch their feet, not their swords. The feet tell you who will be a knight.'],
  ['Knight of the academy', 'Read the Oath Wall before you go. Every name on it once stood where these children stand.', 'You carry yourself well. Who taught you?'],
];
const PUPIL: readonly Talk[] = [
  ['Pupil', 'Four hundred strokes before breakfast. My arms have stopped talking to me.', 'One day my name will be on the wall. In small letters is fine.'],
  ['Pupil', 'Is it true that you have been outside the kingdom? What is it like?', 'Do not tell the knight I was sitting down.'],
  ['Pupil', 'The library is warm, and nobody shouts there. I study a great deal.', 'They say it sleeps in the castle. The white one. I have never dared to go and look.'],
  ['Pupil', 'I drew against a second-year yesterday and lost. But I lost slowly!', 'When the Festival comes, the whole world sits in that stadium.'],
];
const NOBLE: readonly Talk[] = [
  ['Of an old house', 'A visitor! Do forgive the bustle. The upper ring is usually calmer.', 'My house has sent a knight to the castle in every generation. My daughter says she will be the next.'],
  ['Of an old house', 'One does not own a house in Caldrath. One keeps it for the next.', 'You must see the hall. People lower their voices in there without being asked.'],
];

const ROVER: readonly Talk[] = [
  ['Adventurer', 'Three weeks on the road for this view. Worth every blister.', 'My map ends at the harbour. That is where the good part starts.'],
  ['Adventurer', 'I came to sell one old sword and leave. That was four days ago.', 'The beds are soft here. Dangerous, that. One forgets to go on.'],
  ['Adventurer', 'They let me carry my blade in the city, as long as it stays asleep. Fair enough.', 'If you go south, fill your flask at the hot springs.'],
  ['Adventurer', 'I counted eleven kinds of bread. I am not leaving before I have tried them all.', 'Two moons ago I slept in a hollow tree. Tonight: a pillow!'],
  ['Adventurer', 'Everybody on the road has a story about the white dragon. Not one of them agrees with another.', 'You have seen the Halo Stones? Sit down some day and tell me.'],
];
const RANKED: Readonly<Record<Rank, readonly Talk[]>> = {
  grey: [
    ['Grey Knight', 'Grey is where everybody begins. I polish it as if it were gold.', 'My round goes from the fountains to the wall and back. Twice before supper.'],
    ['Grey Knight', 'Need a hand with something? That is what I am here for.', 'A blue one told me: first learn to stand still. I am still learning.'],
    ['Grey Knight', 'I carried a lost child home this morning. Best patrol so far.', 'Keep to the right on the great stair. The carpet is slippery when it rains.'],
  ],
  blue: [
    ['Blue Knight', 'Blue means that others may rely on you. It weighs more than the armour.', 'Seven years of grey, one night at the bridge, and then this cloak.'],
    ['Blue Knight', 'The road to the harbour is safe. We rode it at dawn.', 'You walk like somebody who has fought. Good. Stay kind with it.'],
  ],
  purple: [
    ['Purple Knight', 'You will not see many of this colour. We are mostly somewhere worse.', 'Peace is loud, have you noticed? Bells, children, hammers. I missed it.'],
    ['Purple Knight', 'I am only home for a few days. The city has grown again.', 'Whoever wants to become strong should first find out what for.'],
  ],
  red: [
    ['Red Knight', 'People step aside when I come. I wish they would not.', 'Between me and the black there is only one step. I have been looking at it for nine years.'],
  ],
  black: [['Black Knight', 'Walk on, traveller. All is well.', 'All is well because I am here.']],
};

const TALKS: Readonly<Record<Who, readonly Talk[]>> = { man: TOWN, man2: TOWN, woman: TOWN, woman2: TOWN, guard: GUARD, knight: KNIGHT, pupil: PUPIL, pupilf: PUPIL, noble: NOBLE, noblef: NOBLE, ranked: RANKED.grey, rover: ROVER, roverf: ROVER };
const SHE: ReadonlySet<Who> = new Set(['woman', 'woman2', 'knight', 'pupilf', 'noblef', 'roverf']);

/** #281: which list of answers goes with them; whoever is not in it is one of the townspeople. */
const CIRCLE: Partial<Record<Who, Circle>> = { guard: 'guard', knight: 'knight', pupil: 'pupil', pupilf: 'pupil', noble: 'noble', noblef: 'noble', rover: 'rover', roverf: 'rover', ranked: 'grey' };

/** The same person always has the same name and trade; `visit`: how often one has talked with them before. */
export function voiceOf(p: Person, visit = 0): Voice {
  const talks = p.role ? ROOM_WORDS[p.role] : p.rank ? RANKED[p.rank] : p.sells ? SELLER : TALKS[p.who];
  const names = SHE.has(p.who) ? WOMEN : MEN;
  const [trade, ...lines] = talks[(p.seed * 7) % talks.length];
  const circle = p.rank ?? (p.sells ? 'seller' : (CIRCLE[p.who] ?? 'town'));
  return {
    name: names[(p.seed * 5) % names.length], trade, lines,
    // Asked for a name each frame, for a talk only when one begins.
    get talk() {
      return p.role ? roomTalk(p.role, lines, p.seed, visit) : citizenTalk(circle, trade, lines, p.seed, visit);
    },
  };
}
