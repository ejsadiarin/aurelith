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
  ['Door painter', 'Do not lean on that one, please. It is still wet. It has been wet since this morning, it is a sulky green.', 'You can tell a street by its doors. This one is cheerful and owes me money.'],
  ['Bell ringer', 'You will have to speak up. No, a little more. There.', 'From my tower I see everybody who comes up the hill. You stopped twice. Most stop four times.'],
  ['Ferry keeper', 'You can take the bridge. Everybody takes the bridge. I am not offended.', 'But from the water the castle stands on its head, and then it looks as if it were thinking.'],
  ['Laundry keeper', 'Mind the lines. If I shout "Wings!", take hold of a sheet and do not let go.', 'That is a good shirt. What have you DONE to it?'],
];
const SELLER: readonly Talk[] = [
  ['Trader', 'Fresh today! Well, fresh this morning. Look as long as you like.', 'I sold to a knight of the black rank once. He counted out the coins twice, to be fair to me.'],
  ['Trader', 'You came by the long bridge? Then your feet have earned something sweet.', 'Everybody comes past here sooner or later. That is the best thing about a market.'],
  ['Trader', 'My stall stood by the left fountain for years. The right one has the better light.', 'Come back near closing. I am kinder then.'],
  ['Trader', 'Do not be shy, touch it. But if you have touched it, you have to smile at it as well.', 'I have been standing here since before the lamps went out. My feet have gone home already.'],
  ['Trader', 'Ah, a new face! Left or right? Everybody has one stall that is theirs. Say mine.', 'I shall not tell the others that you hesitated.'],
];
const GUARD: readonly Talk[] = [
  ['City guard', 'Welcome to Caldrath. Keep the peace, and it will keep you.', 'The great street leads straight to the castle. You cannot miss it.'],
  ['City guard', 'Quiet today. I like quiet.', 'If you see a shadow go over the roofs, do not be afraid. Look up.'],
  ['City guard', 'We stand here in sun and in rain. The stone ones out on the road never complain, so neither do we.', 'Safe steps.'],
  ['City guard', 'Two hundred and six have come in this morning. You are two hundred and seven.', 'I like to know whom I am looking after.'],
  ['City guard', 'Straight on for the market, left for the academy, and for the castle you simply go up until it stops.', 'If a goose comes towards you, step aside. It has the right of way.'],
];
const KNIGHT: readonly Talk[] = [
  ['Knight of the academy', 'Strength is the first thing we teach, and the least of them.', 'Watch their feet, not their swords. The feet tell you who will be a knight.'],
  ['Knight of the academy', 'Read the Oath Wall before you go. Every name on it once stood where these children stand.', 'You carry yourself well. Who taught you?'],
  ['Knight of the academy', 'Hear that? One of forty has stopped. Now he is looking whether I have noticed.', 'I have. I shall tell him tomorrow. Until then he will practise like a demon.'],
  ['Knight of the academy', 'They call me strict. I have seen the lists that we send to the mason. So yes.', 'Stay and watch. But do not clap. They start to bow.'],
];
const PUPIL: readonly Talk[] = [
  ['Pupil', 'Four hundred strokes before breakfast. My arms have stopped talking to me.', 'One day my name will be on the wall. In small letters is fine.'],
  ['Pupil', 'Is it true that you have been outside the kingdom? What is it like?', 'Do not tell the knight I was sitting down.'],
  ['Pupil', 'The library is warm, and nobody shouts there. I study a great deal.', 'They say it sleeps in the castle. The white one. I have never dared to go and look.'],
  ['Pupil', 'I drew against a second-year yesterday and lost. But I lost slowly!', 'When the Festival comes, the whole world sits in that stadium.'],
  ['Pupil', 'We had mucking out today. I have been promoted to the back end of the horse.', 'They say that every black knight began there. Nobody would tell me whether that is true.'],
  ['Pupil', 'Two fingers to the breast! Oh. You are not a knight. But you walk like one. Can I have mine back?', 'I have been greeting everybody, to be on the safe side. I have greeted a coat rack.'],
];
/** The trade names the house: each has topics of its own (`HOUSES`). */
const NOBLE: readonly Talk[] = [
  ['Of the House of Varrow', 'A visitor! Do forgive the bustle. The upper ring is usually calmer.', 'You are speaking with a Varrow. You need not do anything about it. One merely mentions it.'],
  ['Of the House of Ellimere', 'One does not own a house in Caldrath. One keeps it for the next.', 'You must see the hall. People lower their voices in there without being asked.'],
  ['Of the House of Tarrant', 'Do go first. We always go last. It is a long story, and the others tell it with such pleasure.', 'My house has sent a knight to the castle in every generation. My daughter says she will be the next.'],
  ['Of the House of Varrow', 'You came on foot? All the way up? How original.', 'I did it myself once, when I was young. One sees so many more people than one had expected.'],
  ['Of the House of Ellimere', 'Stand a little to the left, if you would. You are blocking the view of our lower bridge.', 'There. Now you may say something about it. Take your time.'],
  ['Of the House of Tarrant', 'Good day. Are you being looked after? Have you eaten?', 'Forgive me. It runs in the family.'],
];

const ROVER: readonly Talk[] = [
  ['Adventurer', 'Three weeks on the road for this view. Worth every blister.', 'My map ends at the harbour. That is where the good part starts.'],
  ['Adventurer', 'I came to sell one old sword and leave. That was four days ago.', 'The beds are soft here. Dangerous, that. One forgets to go on.'],
  ['Adventurer', 'They let me carry my blade in the city, as long as it stays asleep. Fair enough.', 'If you go south, fill your flask at the hot springs.'],
  ['Adventurer', 'I counted eleven kinds of bread. I am not leaving before I have tried them all.', 'Two moons ago I slept in a hollow tree. Tonight: a pillow!'],
  ['Adventurer', 'Everybody on the road has a story about the white dragon. Not one of them agrees with another.', 'You have seen the Halo Stones? Sit down some day and tell me.'],
  ['Adventurer', 'I asked for the cheapest inn. They took me to their grandmother.', 'I have been chopping her wood since. I am not sure who has hired whom.'],
];
const RANKED: Readonly<Record<Rank, readonly Talk[]>> = {
  grey: [
    ['Grey Knight', 'Grey is where everybody begins. I polish it as if it were gold.', 'My round goes from the fountains to the wall and back. Twice before supper.'],
    ['Grey Knight', 'Need a hand with something? That is what I am here for.', 'A blue one told me: first learn to stand still. I am still learning.'],
    ['Grey Knight', 'I carried a lost child home this morning. Best patrol so far.', 'Keep to the right on the great stair. The carpet is slippery when it rains.'],
    ['Grey Knight', 'May I carry that? No? That, then? I am allowed to carry anything.', 'I got the cloak in autumn. It has stopped smelling of the shop. I am a little sorry about it.'],
    ['Grey Knight', 'I stand here until somebody needs me. So far it was a cat, a ladder and the same cat.', 'Before this I drove a cart for nine years. Nobody saluted the cart.'],
  ],
  blue: [
    ['Blue Knight', 'Blue means that others may rely on you. It weighs more than the armour.', 'Seven years of grey, one night at the bridge, and then this cloak.'],
    ['Blue Knight', 'The road to the harbour is safe. We rode it at dawn.', 'You walk like somebody who has fought. Good. Stay kind with it.'],
    ['Blue Knight', 'If you are lost, ask. If you are not lost, enjoy it while it lasts. The fourth ring is round the corner.', 'I have lived here for thirty years. I still come out at the fish.'],
    ['Blue Knight', 'Two scales. People think that the second one is for being brave.', 'It is for having been there when somebody else was not.'],
  ],
  purple: [
    ['Purple Knight', 'You will not see many of this colour. We are mostly somewhere worse.', 'Peace is loud, have you noticed? Bells, children, hammers. I missed it.'],
    ['Purple Knight', 'I am only home for a few days. The city has grown again.', 'Whoever wants to become strong should first find out what for.'],
    ['Purple Knight', 'Let me stand with my back to the wall, and we can talk for as long as you like.', 'It is no mistrust. It is only so that I can see everybody coming whom I like.'],
    ['Purple Knight', 'Thirty-one rode out with me, and thirty-one are somewhere in this city, sleeping in.', 'I have been walking about since dawn. I find it hard to believe if I lie down.'],
  ],
  red: [
    ['Red Knight', 'People step aside when I come. I wish they would not.', 'Between me and the black there is only one step. I have been looking at it for nine years.'],
    ['Red Knight', 'You may stay. Most people remember just now that they have something to do.', 'That bird has been building there since Monday. I have been guarding it. Nobody has asked me to.'],
    ['Red Knight', 'You need not take off your hat. My head is cold as well.', 'They say that I have seen everything. I had never seen anybody put a bonnet on a goat. Until this morning.'],
  ],
  black: [
    ['Black Knight', 'Walk on. All is well.', 'All is well because I am here.'],
    ['Black Knight', 'You have stopped. Most people find that their feet go on by themselves.', 'So. You have my attention. It is a rare thing. Use it well.'],
  ],
};

const TALKS: Readonly<Record<Who, readonly Talk[]>> = { man: TOWN, man2: TOWN, woman: TOWN, woman2: TOWN, guard: GUARD, knight: KNIGHT, pupil: PUPIL, pupilf: PUPIL, noble: NOBLE, noblef: NOBLE, ranked: RANKED.grey, rover: ROVER, roverf: ROVER };
const SHE: ReadonlySet<Who> = new Set(['woman', 'woman2', 'knight', 'pupilf', 'noblef', 'roverf']);

/** #281: which list of answers goes with them; whoever is not in it is one of the townspeople. */
const CIRCLE: Partial<Record<Who, Circle>> = { guard: 'guard', knight: 'knight', pupil: 'pupil', pupilf: 'pupil', noble: 'noble', noblef: 'noble', rover: 'rover', roverf: 'rover', ranked: 'grey' };

/** The same person always has the same name and trade; `visit`: how often one has talked with them before; `hour`: by night they say other things. */
export function voiceOf(p: Person, visit = 0, hour = 11): Voice {
  const talks = p.role ? ROOM_WORDS[p.role] : p.rank ? RANKED[p.rank] : p.sells ? SELLER : TALKS[p.who];
  const names = SHE.has(p.who) ? WOMEN : MEN;
  const [trade, ...lines] = talks[(p.seed * 7) % talks.length];
  const circle = p.rank ?? (p.sells ? 'seller' : (CIRCLE[p.who] ?? 'town'));
  return {
    name: names[(p.seed * 5) % names.length], trade, lines,
    // Asked for a name each frame, for a talk only when one begins.
    get talk() {
      return p.role ? roomTalk(p.role, lines, p.seed, { hour, visit }) : citizenTalk({ circle, trade, lines, seed: p.seed, relief: p.duty !== undefined }, { hour, visit });
    },
  };
}
