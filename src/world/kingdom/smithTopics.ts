import type { Friend, FriendStep } from '../../game/friends';
import type { WeaponFamily } from '../../game/builds';
import { ask, line, type Choice, type Line, type Tone } from '../../game/talk';

/**
 * Everything one can talk about with Borin Emberhand (#285), the smith of Caldrath. `{you}`: the name he has for the player.
 * His manner: loud, warm, blunt and proud; short sentences, dry jokes, and he knows steel as others know their children. He calls everybody
 * taller than an anvil "long". Of his people's fate he tells what he has seen himself; nothing big of the world is settled here.
 */
export type SmithKind = 'steel' | 'work' | 'knight' | 'people' | 'joke' | 'you';

export interface SmithKnows {
  name: string;
  /** What the hero carries. */
  family: WeaponFamily;
  /** Halo Stones lit. */
  stones: number;
  warden: boolean;
  /** How close they are to the king: 0 guest, 1 friend, 2 best friend. */
  king: number;
}

export interface SmithTopic extends Choice {
  kind: SmithKind;
  /** From this friendship on. */
  step?: FriendStep;
  /** A tale's next part: that one was heard, and not in this very talk. */
  needs?: string;
  when?(knows: SmithKnows, friend: Friend): boolean;
  /** The answer hangs on what he was told. */
  vary?: readonly [key: string, answers: Readonly<Record<string, readonly Line[]>>];
}

const tell = (key: string, value: string, tone: Tone, say: string, ...answer: string[]): Choice => ask(`${key}=${value}`, tone, say, ...answer);
type More = Omit<Partial<SmithTopic>, 'id' | 'say' | 'tone' | 'answer' | 'bye' | 'kind'>;
const of = (kind: SmithKind) => (choice: Choice, more: More = {}): SmithTopic => ({ ...choice, kind, ...more });
const steel = of('steel');
const work = of('work');
const knight = of('knight');
const people = of('people');
const joke = of('joke');
const you = of('you');

/** One for every family of weapons, then what lies under all of them. */
const STEEL: readonly SmithTopic[] = [
  steel(ask('katana', 'curious', 'What makes a good katana?',
    'Patience. Hard edge, soft back. You cover the back in clay, you quench it, and it bends by itself, like a cat getting up.',
    'Get it wrong and it goes "ping". I have a whole bucket of ping back there.')),
  steel(ask('longsword', 'curious', 'And a longsword?',
    'Balance! Everybody looks at the edge. Nobody looks at the pommel. The pommel is where the brains are.',
    'Lay it across one finger, a hand before the guard. If it lies still, buy it. If it falls on your foot, buy boots.')),
  steel(ask('twinblades', 'curious', 'How do you make two blades for one person?',
    'At the same time. Same bar, same fire, same day. Blades are like brothers: raise them apart and they hit each other.',
    'And never quite the same length. The left one is a thumb shorter. Nobody notices. The left hand notices.')),
  steel(ask('greataxe', 'joking', 'A greataxe is only a heavy axe, is it not?',
    '"Only"! A bad one is heavy. A good one is heavy in ONE place.',
    'My mother split logs with one until she was two hundred and six. Then she got a bigger one.')),
  steel(ask('spear', 'curious', 'What is there to a spear? A stick and a point?',
    'Ash, split and never sawn, or the grain runs out and so does your luck. And a point that goes in and, listen now, comes OUT again.',
    'Three hundred coppers\' worth of work, and it has stopped more horses than every pretty sword in this city.')),
  steel(ask('staff', 'curious', 'You make staves, too? For mages?',
    'I make the ferrules and the crown. The wood they bring themselves, and they talk to it. I leave the room for that.',
    'Copper wire under the leather, eleven turns. Ten and it hums. Twelve and it hums a tune.')),
  steel(ask('wand', 'joking', 'Have you ever made something as small as a wand?',
    'With THESE hands? Yes. It took me nine days, and I held my breath for seven of them.',
    'Silver core, thin as a hair. A mage came to fetch it, waved it once, and lit my beard. Best customer of that winter.')),
  steel(ask('runehands', 'curious', 'What does a smith do for somebody who fights with bare hands?',
    'Rings. Bracers. Rivets that sit where the bone does not mind.',
    'And I respect it! No blade to blunt, none to lose. If you forget your weapon at home, you have a much larger problem.')),
  steel(ask('bow', 'curious', 'A bow has no steel in it. Do you mind?',
    'The arrow has! Forty heads to a morning, and every one the same weight, or the archer blames the wind.',
    'It was never the wind. In a hundred years it has not once been the wind.')),
  steel(ask('mine', 'kind', 'Would you look at my weapon?'), { vary: ['family', {
    katana: [line('Give it here. Hm. HM. Somebody loved this one. See the line in the steel, like a shore in fog? That is not paint.'), line('Oil it at night. Breathe on it in the morning. And stop using it on rope, I can see that you did.')],
    longsword: [line('Ah, an honest sword. Straight, plain, does what it says. I like it better than half of the knights who carry one.'), line('The guard has a little play in it. There. Now it has none. That will be nothing, I had the hammer in my hand anyway.')],
    twinblades: [line('Both! Both, put both down. Hm. The right one is tired, you always start with it.'), line('Start with the left one now and then. It gets jealous. No, I am quite serious.')],
    greataxe: [line('HA! Now that is a tool. Look at that beard on the blade! Nearly as good as mine.'), line('The handle is dry. Linseed oil, a rag, a quiet evening. For the axe, too.')],
    spear: [line('Good straight grain. You have been leaning on it, though. It is a spear, not a fence.'), line('Keep the point covered when it rains, and it will outlive us both. Well. It will outlive you.')],
    staff: [line('Hm. It is looking at me. Tell it to stop looking at me.'), line('The iron at the foot is worn on one side. You walk like somebody in a hurry. Slow down, and it lasts a year longer.')],
    wand: [line('Tiny! No, no, I have it. I have it. I am holding it like an egg.'), line('Clean silver. Whoever drew this wire had better eyes than I have. And I am only telling you that because nobody is listening.')],
    runehands: [line('That is a hand.'), line('A good one. There is a callus here that comes from work. Whoever has that one does not need to tell me about themselves.')],
    bow: [line('Yew. Nice. Who strung it, you? A finger too tight. It will forgive you, yew is kind.'), line('Unstring it at night. You would not want to sleep bent, either.')],
  }] }),
  steel(ask('ore', 'curious', 'How do you know good ore from bad?',
    'You lick it.',
    'What? Everybody asks, and then everybody makes that face. Iron tastes of blood, sulphur tastes of regret. Done.')),
  steel(ask('quench', 'curious', 'Why do you quench it? It was hot and happy.',
    'Because hot steel is a crowd that runs in all directions. In the water they all stand still, at once, wherever they are.',
    'Too slow and it stays soft. Too quick and it cracks. In between there is one breath. I have been listening for that breath for a hundred and twenty years.')),
  steel(ask('fold', 'curious', 'Is it true that you fold the steel a thousand times?',
    'Who says that? Ten times makes a thousand layers. Count! Two, four, eight ... it is the only sum I ever liked.',
    'Fold it a thousand times and what you have is a very expensive spoon.')),
  steel(ask('rust', 'blunt', 'Is rust the worst enemy of a blade?',
    'Rust? No. Rust is honest, you see it coming. The worst enemy is a drawer.',
    'I made a knife for a duke once. Forty years later it came back. New! Never cut so much as a pear. I nearly wept.'), { step: 1 }),
  steel(ask('colour', 'curious', 'How hot is hot enough?',
    'Dark cherry: for bending. Bright cherry: for shaping. Straw: too late, have a drink.',
    'That is why I work in the shade. Not for my skin. In the sun you cannot see what colour it is, and then you are only guessing loudly.'), { step: 1 }),
  steel(ask('ear', 'curious', 'You always tap the anvil twice. Why?',
    'The first one is for the steel. The second one is for me. It tells me whether the anvil is still in one piece, and whether I am.',
    'My master did it as well. He was deaf on one side, so he tapped three times.'), { step: 2 }),
  steel(ask('soul', 'kind', 'Does a blade have a soul?',
    'No.',
    '... It has something. When you make a thing with all your care, a little of that care stays in it and goes on working after you have gone to bed.',
    'Call it what you like. But not when the priests are listening, they want a coin for it.'), { step: 3 }),
];

/** His own pieces, and why he is the best. */
const WORK: readonly SmithTopic[] = [
  work(ask('best', 'blunt', 'They say that you are the best smith on the continent.',
    'They are right! Next question.',
    '... Fine. I am the best because I have thrown away more swords than the others have made. Anybody can make a good one. Throw one away that is only good: that hurts.')),
  work(ask('first', 'curious', 'What was the first thing you ever made?',
    'A nail. My father looked at it for a long time and said: "That is a bent nail."',
    'I have it still. It hangs over my bed. It is a very useful thing for a smith who is called the best in the world every other week.')),
  work(ask('step1', 'joking', 'Why are you standing on a block?',
    'Because this anvil was built for tall people by a tall person, and I will not have it shortened. Somebody worked hard on that anvil.',
    'Besides, from up here I look customers in the eye. It confuses them. Then they pay.')),
  work(ask('master1', 'curious', 'Which of your works are you proudest of?',
    'Three. I have made eleven thousand pieces, and I am proud of three.',
    'One hangs at the hip of a king. One is under the sea. And one you have walked through. You didn\'t even look! Nobody does.')),
  work(ask('gate', 'curious', 'What of yours did I walk through?',
    'The hinges of the city gate! Two tons on each side, and a child can push it. With one finger. I tried it, with a child.',
    'No song about hinges, have you noticed? Swords, swords, swords. A sword keeps out one man. A hinge keeps out winter.'), { needs: 'master1' }),
  work(ask('sea', 'curious', 'And the one that lies under the sea?',
    'An anchor. For the "Grey Heron". The finest anchor ever made. Four flukes, not one seam.',
    'It held. That was the trouble. The storm took the ship, and the anchor stayed. I think about that more often than I let on.'), { step: 1, needs: 'master1' }),
  work(ask('crooked', 'joking', 'Has anything ever gone wrong in here?',
    'Never! ... The dent in that roof beam came with the building. The scorched patch, too. And the left wall.',
    'If you see an iron cat in the harbour that was meant to be a lion: I do not know it, and it does not know me.')),
  work(ask('refuse', 'blunt', 'Have you ever refused to sell?',
    'Twice this week. One wanted a sword "that looks dangerous". I sold him a mirror.',
    'Whoever wants a blade tells me what for. I don\'t need to like the answer. But I look at their feet while they say it. Feet cannot lie.')),
  work(ask('night', 'curious', 'Do you never stop working?',
    'At dusk! Hammer down, mug up. The steel sleeps, so I may.',
    'Come by in the evening. By day you talk to a smith. In the evening you talk to Borin. He is much worse, and much nicer.')),
  work(ask('unmade', 'kind', 'Is there something you have always wanted to make?',
    'A bell.',
    'Don\'t laugh. Every single thing I make is there to stop somebody. A bell only says: come here. I have the drawing. I never have the time.'), { step: 2 }),
  work(ask('bell2', 'kind', 'How is your bell coming along?',
    'It is not! I am out of excuses, that is how it is coming along.',
    'I have cast it twice, at night, when nobody could hear. The first one sounded like a bucket. The second one sounded like a bucket that has read a book.',
    'One of these days. And when it rings, {you}, you will be the first who knows what for.'), { step: 3, needs: 'unmade' }),
  work(ask('bell3', 'kind', 'I still think of your bell.',
    'It is done.',
    'Down in the cellar, under a blanket. I have not rung it. I am a hundred and forty years old, and I am scared of a bell!',
    'You ring it. Not today. On the day when this sky is right again. I have scratched your name on the inside, where only the sound can read it.'), { step: 4, needs: 'bell2' }),
  work(ask('heir', 'kind', 'Who will have the forge after you?',
    'After me? Where am I going?',
    'There is a girl in the third ring who steals my nails. She sorts them. By sound! I pretend not to see her. Next spring I will pretend not to see her at the bellows.'), { step: 2 }),
  work(ask('heir2', 'curious', 'How is the girl who steals your nails?',
    'Wil. She is called Wil, she is nine, and she told me that my bellows "wheeze in the wrong key".',
    'She was RIGHT! I have not slept since. I gave her a hammer. A small one. It took me longer than the king\'s.'), { step: 3, needs: 'heir' }),
];

/** The king's sword and the knights he has armed. */
const KNIGHTS: readonly SmithTopic[] = [
  knight(ask('king1', 'curious', 'You made the king\'s sword?',
    'I did. The white longsword. I could tell you what is in it. Then I would have to brick up the door.',
    'He came in himself, no guards, flour on his nose, and he said: "I need something that does not get tired before I do."',
    'So I said: sit down, long one, this will take a year. It took three.')),
  knight(ask('king2', 'curious', 'Why is the king\'s sword white?',
    'Because I got it wrong! It was meant to be grey, like a decent sword.',
    'I quenched it on the coldest night of that winter, in snow, because the barrel had frozen. It came out as white as milk. I sat there and stared at it until morning.',
    'He said: "It is perfect." I said: "It is a mistake." He said: "So am I, they made me king." Then we got drunk.'), { needs: 'king1' }),
  knight(ask('king3', 'curious', 'And the white fire on it? Did you make that, too?',
    'Not me.',
    'I make steel. What burns on that blade is his. I have asked him how he does it, and he told me a joke, so it must be something serious.',
    'I will tell you this: I checked it for cracks after his first war. The steel was cold. Stone cold. And my hands would not stop shaking for an hour.'), { step: 2, needs: 'king2' }),
  knight(ask('king4', 'kind', 'What is Darius like, when nobody is looking?',
    'The same! That is the frightening thing about him.',
    'He brings his sword in twice a year. It never needs anything. He sits on that keg there, eats my supper, and asks after my knee.',
    'A king who walks through half a city to ask after a knee. If you ever tell him that I told you, I will say it was the baker.'), { step: 3, needs: 'king1' }),
  knight(ask('king5', 'joking', 'The king says that he is my friend.',
    'I know! He told me. Four times. He drew me a chair on a napkin and wanted iron feet for it.',
    'I made them. Little dragon claws. If it wobbles, that is his floor and not my feet.'), { when: (k) => k.king > 0 }),
  knight(ask('grey', 'curious', 'Do all knights come to you for their first sword?',
    'All of the grey ones. They come in with their whole family. The mother cries, the father pretends to look at horseshoes.',
    'And the young one takes it into the hand, and goes quiet. Every time. I have seen it four thousand times, and I still turn round and rake the coals for a bit.')),
  knight(ask('blue', 'curious', 'Which knight was your hardest customer?',
    'Dame Hildreth the Blue. "Lighter," she said. I made it lighter. "Lighter." I made it lighter! In the end I gave her the handle.',
    'She laughed until she had to sit down. Then she bought the first one.')),
  knight(ask('red', 'curious', 'Have you armed any of the Red Knights?',
    'Two. You don\'t measure a red one. They stand there, and you know. It is like weighing a storm.',
    'One of them asked me for a sword that does not shine. No reason given. I blackened it with walnut and vinegar, and I didn\'t ask for a reason, either.'), { step: 1 }),
  knight(ask('black', 'curious', 'Do you know the Black Knights?',
    'I know their swords. That is a different thing, and I daresay a closer one.',
    'Six of the ten are mine. You can read a whole life in a notch. There is one I sharpened eleven times, and I have never once seen a face to go with it. A boy brings it. He is always polite.'), { step: 2 }),
  knight(ask('back1', 'kind', 'What happens to a sword when its knight does not come home?',
    'Somebody brings it back to me. Mostly a friend. They put it down there, on that bench, and then they don\'t know where to put their hands.',
    'I give them something to hold. A mug, a cat, a pair of tongs. It does not matter what.'), { step: 2 }),
  knight(ask('back2', 'kind', 'Those swords that come back. What do you do with them?',
    'I keep them for a year and a day. Clean, oiled, wrapped in wool. Then I melt them down, and there is a little of each in every sword that I make for a grey one.',
    'I never told the grey ones. They think that it is new.',
    'It is not new, {you}. Nobody in this city ever goes out alone. Now pass me that rag. No, the other one, that one is dry.'), { step: 4, needs: 'back1' }),
  knight(ask('hear', 'joking', 'Can you tell a knight by the sound of the armour?',
    'With my eyes shut! Grey ones rattle, blue ones creak, purple ones hum. The red ones you don\'t hear, and then they say "good morning", and you have hammered your thumb.')),
];

/** Where he comes from. */
const PEOPLE: readonly SmithTopic[] = [
  people(ask('dwarf', 'curious', 'I have not met many of your people.',
    'There aren\'t many to meet! Not above ground. Most of us find the ceiling too high up here.',
    'It took me a year to stop ducking under it. You laugh. YOU look up when you walk into a cellar.')),
  people(ask('home1', 'curious', 'Where is your home?',
    'Karn Dorrim. The Hall of Nine Forges, under the Greyback mountains. Six weeks from here, if your knees are good.',
    'Nine fires, and the oldest one was never out in two thousand years. We cooked eggs on it. You don\'t tell that part to visitors.')),
  people(ask('home2', 'kind', 'Why did you leave the Nine Forges?',
    'They went cold.',
    'When the light went wrong up here, the fires went wrong down there. One after another. We fed them, we sang to them, my aunt swore at them for a whole month. Nothing.',
    'A smith without a fire is a short man with an opinion. So I took a hammer and walked toward the smoke.'), { step: 1, needs: 'home1' }),
  people(ask('home3', 'kind', 'All nine fires? Is not one of them left?',
    'One. The smallest. I didn\'t say that to you before, because I did not know you before.',
    'I carried it out in a lantern. Six weeks, in the rain, under my coat. I did not sleep. I talked to it like a madman.',
    'There. Behind me. You have been warming your hands on it all this time.'), { step: 3, needs: 'home2' }),
  people(ask('home4', 'kind', 'Will you ever carry the fire back?',
    'When it is time. They are still down there, you know. My aunt writes. In the dark, one letter for each season, mostly complaints.',
    'I used to think that I would go alone. It is a long way for one lantern.',
    'You needn\'t say anything. But I have made a second lantern. It has a handle for somebody tall.'), { step: 4, needs: 'home3' }),
  people(ask('beard', 'joking', 'How long did it take to grow that beard?',
    'Ninety-one years! And I set fire to it only four times.',
    'Three plaits. The middle one for the forge, the left one for my father, the right one for whoever keeps the middle one from burning. That one is still free.')),
  people(ask('beard2', 'curious', 'What is written on the rings in your beard?',
    'My name, my master\'s name, and the best recipe for onion soup in the nine halls.',
    'You write down what must not be lost. Don\'t look at me like that. It is a VERY good soup.'), { step: 1, needs: 'beard' }),
  people(ask('beard3', 'joking', 'So who has the right plait now?',
    'Who has pulled me back from the coals by the collar, twice? Who else comes here only to sit on a keg and be rude about my singing?',
    'It has a new ring. Go on, read it. The spelling is a guess, you never wrote it down for me. "{you}." There. Now it cannot be lost.'), { step: 4, needs: 'beard2' }),
  people(ask('sing', 'curious', 'Do dwarves sing at work?',
    'All day long. It keeps the hammers together. One voice sings, eight hammers answer.',
    'Up here I am one voice and one hammer. It is a very short song. The jeweller has complained about it anyway.')),
  people(ask('master', 'curious', 'Who taught you?',
    'Old Grenna Coalbraid. Blind since she was ninety. She held her palm over the steel and told you to the breath when it was ready.',
    'On my last day she gave me her hammer and said: "You are the second best I ever had." I am still waiting to hear who the first one was!'), { step: 1 }),
  people(ask('emberhand', 'curious', 'Why Emberhand?',
    'I picked up a horseshoe when I was six. It was not a cold horseshoe.',
    'I didn\'t let go, because my father had said: "Whatever you do, do not drop it." So. Emberhand. It could have been worse. My cousin is called Mudbucket.')),
  people(ask('age', 'joking', 'How old are you?',
    'A hundred and forty! The best years. The knees go, the temper stays.',
    'And you? ... That is not an age. That is a cheese.')),
];

const JOKES: readonly SmithTopic[] = [
  joke(ask('joke1', 'joking', 'Do you know any smith\'s jokes?',
    'A knight brings me his helmet and says: "It is too small." I say: "Since when?" He says: "Since I was promoted."',
    'HA! ... It is a true story. That is the best thing about it.')),
  joke(ask('weather', 'joking', 'Warm in here, is it not?',
    'Warm? This is a draught! In Karn Dorrim we only took off the coat when the coat was on fire.')),
  joke(ask('tall', 'joking', 'How is the air down there?',
    'Clear, thank you! All the hot wind stays up where you are.',
    'That was not bad. Most people say "small world". I charge those double. In my head.')),
  joke(ask('cat', 'curious', 'Is that a cat behind the coal?',
    'What cat? I have no cat. She is called Cinder, and I don\'t have her.',
    'She was white when she came. I think. We have never found out.')),
  joke(ask('tailor', 'joking', 'How do you get on with your neighbours?',
    'The tailor says that I ruin his cloth with soot. I say that he ruins my iron with adjectives.',
    'On rest days we play stones. He cheats. I cheat better. Good man.')),
  joke(ask('horse', 'joking', 'Do you shoe horses as well?',
    'Once. It looked at me, I looked at it, and we both knew that one of us would have to stand on something.',
    'Now the farrier does it. She is as tall as a door. The horses call her "ma\'am".')),
  joke(ask('strong', 'joking', 'What is the heaviest thing you have ever lifted?',
    'That anvil there. With the tailor on it. It was a bet, and he had been told to sit still.',
    'He screamed in rhyme. Tailors!')),
  joke(ask('diet', 'joking', 'What does a dwarf eat for breakfast?',
    'Supper. The one from the evening before. Warmed up on the shovel.',
    'You wash the shovel first. I am not an animal.')),
  joke(ask('cider', 'joking', 'Is it true that you once drank the tavern dry?',
    'A lie! There was a full barrel of cider left.',
    'I don\'t count cider. Cider is what happens to an apple when nobody loves it.'), { step: 2 }),
  joke(ask('snore', 'joking', 'They say that one can hear you snore as far as the fountain.',
    'That is the bellows. I leave them running at night.',
    '... It is me. The bellows broke in spring. Nobody noticed the difference.'), { step: 2 }),
];

/** He asks, and he does not forget. */
const YOU: readonly SmithTopic[] = [
  you(ask('ask-why', 'blunt', 'You are looking at my hands.',
    'I look at everybody\'s hands. Faces tell you what people would like to be.',
    'So. What do you carry a weapon for, long one? The short answer.'), {
    then: [
      tell('why', 'guard', 'kind', 'For those who carry none.', 'Hm. Good. That is the heaviest one. Lift with the legs.', 'I will remember that. I forget faces, I forget debts. That I do not forget.'),
      tell('why', 'craft', 'curious', 'Because I want to master it.', 'HA! A colleague!', 'Then you know the worst of it already: every year you get better, and every year you see more that is wrong. Welcome. It does not stop.'),
      tell('why', 'fear', 'blunt', 'Because I am afraid without it.', 'That is the first honest answer this month.', 'Nothing wrong with fear. It has kept more fingers on more hands than courage ever did. Keep it. Only don\'t let it hold the hammer.'),
    ],
  }),
  you(ask('why-again', 'curious', 'Do you still know why I carry a weapon?'), { step: 1, needs: 'ask-why', vary: ['why', {
    guard: [line('For those who carry none. You see? Up here. Like a rivet.'), line('And who stands in front of you, while you do that? ... Thought so. Eat something. You cannot be a wall on an empty stomach.')],
    craft: [line('To master it. And? Seen anything new that you do badly?'), line('Good! The day when you see nothing any more, come and tell me. I will hit you with a ladle.')],
    fear: [line('Because you were afraid without it. You told me so to my face, and I have thought about it since.'), line('I sleep with a hammer beside my bed. A hundred and forty years old! So. That makes two of us. Don\'t tell the tailor.')],
  }] }),
  you(ask('ask-drink', 'kind', 'You look thirsty.',
    'I was born thirsty. But a man who drinks with strangers wants to know what they drink. It says more than a name.',
    'Well? What is in your mug?'), {
    then: [
      tell('drink', 'ale', 'joking', 'Ale. Dark. In something with a handle.', 'You could be one of us! If someone took a saw to your knees.', 'The Long Table has a black one in the back cellar. You didn\'t hear about it from me. Everybody hears about it from me.'),
      tell('drink', 'wine', 'kind', 'Wine, and time to drink it.', 'Ooh! Wine! With the little finger out?', 'I am joking. I like wine. It takes ten years and nobody shouts at it. It is what I would have become, if I had not become a smith.'),
      tell('drink', 'water', 'blunt', 'Water. I like to stay awake.', 'Water. I quench swords in that!', '... And they come out harder than they went in. Hm. All right. You may have a point there, long one.'),
    ],
  }),
  you(ask('drink-again', 'joking', 'What are we drinking today?'), { step: 2, needs: 'ask-drink', vary: ['drink', {
    ale: [line('Dark, with a handle! I made you a mug. It holds three pints. It has a dent on the left, that is for your thumb.'), line('And if anybody asks: it is a quenching bucket.')],
    wine: [line('I have a bottle here, wrapped in my second-best shirt. From the south slope. The wine, not the shirt.'), line('I bought two glasses for it. Glasses! Me! One of them is still alive.')],
    water: [line('Water. From the spring behind the wall, I fetched it myself. Cold as a tax collector.'), line('I had some, too. It is not bad. Tell nobody.')],
  }] }),
  you(ask('ask-family', 'kind', 'You have gone very quiet.',
    'It is my father\'s day today. We don\'t mourn, we polish his tools. I have done the tongs already.',
    'Who taught you to stand on your own feet, {you}?'), { step: 2,
    then: [
      tell('kin', 'parents', 'kind', 'My parents. I miss them.', 'Then polish something. Anything. A spoon will do. It is not about the spoon.', 'You sit on that keg and I say nothing, and we call it a holiday.'),
      tell('kin', 'nobody', 'blunt', 'Nobody. I taught myself.', 'Hm. That is steel that was never quenched by anybody. Tough. And a bit too proud of it.', 'You are not doing that any more, do you hear? The by-yourself part. It is bad for the edge.'),
      tell('kin', 'friends', 'kind', 'Friends, along the way.', 'The best kind. You can choose the alloy.', 'I hope that they were loud. The quiet ones leave you alone with your thoughts, and look where that gets people.'),
    ],
  }),
  you(ask('family-again', 'kind', 'How is your father\'s hammer?'), { step: 3, needs: 'ask-family', vary: ['kin', {
    parents: [line('Bright as a mirror. And beside it lies a spoon, look. I polish that one for yours.'), line('I don\'t know their names. I tell the spoon: you know who. It seems to work.')],
    nobody: [line('Well looked after. And how is the one who needs nobody?'), line('Here in my forge, for the fifteenth time. Needing nobody. With my best mug in hand. I say nothing! I only count.')],
    friends: [line('It says thank you. I drank to your friends last night, the ones along the way.'), line('It took a while. I did not know how many there were, so I drank to a round number.')],
  }] }),
  you(ask('ask-make', 'curious', 'You have that look. Go on, ask.',
    'If I made something for you. Not for sale, not for a fight. Something that only stands about and is yours.',
    'What would it be?'), { step: 3,
    then: [
      tell('wish', 'lamp', 'kind', 'A lamp for my window.', 'A lamp! Somebody comes home late, then. Or you want somebody to.', 'With a hood against the wind. I see it already. Leave me alone, I am thinking!'),
      tell('wish', 'kettle', 'joking', 'A kettle that whistles in tune.', 'In TUNE? Do you know how difficult ... which key?', 'No, don\'t say it. I will find it. Wil will find it. Oh, this is wonderful.'),
      tell('wish', 'horse', 'curious', 'A small iron horse.', '... My father made me one. It had three legs, he never got round to the fourth.', 'Yours will have four. That is a promise. Now I have soot in my eye.'),
    ],
  }),
  you(ask('make-again', 'kind', 'What are you hiding behind your back?'), { step: 4, needs: 'ask-make', vary: ['wish', {
    lamp: [line('Nothing! ... Your lamp. It is hanging in MY window for now, so that I can see whether it holds up in the wind.'), line('It has burned for nine nights. Whenever you are on the road, it is lit. So now you know. There is somebody who notices if you come home late.')],
    kettle: [line('A kettle! F sharp! Wil says that it is a little flat, and Wil is a tyrant.'), line('It stands on my hearth, and it is yours. Whoever wants to use it has to come here. I thought that through very cleverly.')],
    horse: [line('Four legs. Count them. The first one took me an evening, the last one took me a week. I kept starting again.'), line('He stands over my bed, beside the bent nail. He is yours. But he likes it here. So you will have to visit him.')],
  }] }),
  you(ask('stone', 'joking', 'I woke one of the Halo Stones.',
    'That was YOU? The whole forge drew breath that day! The coals went white, my beard stood up, the cat left the building!',
    'Which cat? No cat. But do it again.'), { when: (k) => k.stones > 0 }),
  you(ask('warden', 'blunt', 'The Warden beneath the Arch has fallen.',
    '... Put your weapon down on the anvil. No, gently.',
    'I want to see what a blade looks like after THAT. Hm. Hm! Two notches and a scorch. I won\'t touch them. You don\'t repair something like that. You frame it.',
    'Sit. Drink. And start from the beginning, and leave NOTHING out.'), { when: (k) => k.warden }),
  you(ask('tired', 'kind', 'It was a long road today.',
    'I can see that. You put your heels down like a cart horse. Keg. Sit. Boots toward the fire.',
    'You needn\'t talk. I hammer, you look into the coals. It is the oldest conversation there is.'), { step: 1 }),
  you(ask('friend', 'kind', 'I like it here.',
    'Of course you do! It is warm, it is loud, and nobody asks you for anything.',
    'Come whenever you like, {you}. If I shout, that is the hammer. If I don\'t shout, bring a physician.'), { step: 3 }),
];

/** What was given is still about. */
const GIVEN: readonly SmithTopic[] = [
  you(ask('g-wine', 'joking', 'Is there any of the wine left?',
    'Which wine? ... Ah. THAT wine. It has gone off. Down my throat, on a rainy evening.',
    'I kept the bottle. There is a candle in it now. On the whole it has made a career for itself.'), { step: 1, when: (_k, f) => (f.gifts.wine ?? 0) > 0 }),
  you(ask('g-ore', 'curious', 'What became of the star iron?',
    'Look at the wall. No, further up. The little hammer. I forged only the face of it, thin as a leaf.',
    'It rings a third higher than any other. I use it for the last stroke on each piece. Only for the last one.'), { step: 1, when: (_k, f) => (f.gifts.ore ?? 0) > 0 }),
  you(ask('g-posy', 'kind', 'You kept the flowers!',
    'Dried them. Over the forge. They hang on the nail beside the big tongs, and whoever laughs about it buys the next round.',
    'The tailor laughed. It was an expensive evening for him.'), { step: 1, when: (_k, f) => (f.gifts.posy ?? 0) > 0 }),
  you(ask('g-blade', 'kind', 'How do I look after the sword you made me?',
    'Wipe it, oil it, use it. In that order, then again from the top.',
    'And if there is ever a notch in it, you come here, and I put the kettle on. The notch stays. The notch is yours.'), { step: 4, when: (_k, f) => !!f.told.blade && f.told.blade !== 'forging' }),
  you(ask('g-gear', 'curious', 'What did you do with the piece that I gave you?',
    'Took it to bits! That is a compliment. I wanted to know how whoever made it was thinking.',
    'A left-hander, in a hurry, and happy. You can see it in the rivets. I put it back together. It is on the top shelf, and it is not for sale.'), { step: 1, when: (_k, f) => (f.gifts.gear ?? 0) > 0 }),
];

export const SMITH_TOPICS: readonly SmithTopic[] = [...STEEL, ...WORK, ...KNIGHTS, ...PEOPLE, ...JOKES, ...YOU, ...GIVEN];
