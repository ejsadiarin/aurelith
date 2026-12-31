import type { Rank } from '../../visuals/hollow/dye';
import { ask, line, rota, shuffled, type Choice, type Talk } from '../../game/talk';
import type { Role } from './people';
import { ROOM_CHOICES } from './roomVoices';

/**
 * What one can say to Caldrath's people and to the folk of Lastlight, and what they answer (#281). Each kind of person has
 * its own list; a seller also talks shop, a mason of stone. Small talk only: the kingdom's story is told elsewhere (#174).
 */
export type Circle = 'town' | 'seller' | 'guard' | 'knight' | 'pupil' | 'noble' | 'rover' | Rank;

const KING: Choice = ask('king', 'curious', 'Have you ever seen the king up close?',
  'The king? No, no. Only a very tall, very ordinary knight, who buys a great deal of bread.',
  'We have all had a letter about it.');

const CIRCLES: Readonly<Record<Circle, readonly Choice[]>> = {
  town: [
    KING,
    ask('where', 'curious', 'What should I see while I am here?', 'The market in the morning, the great stair at noon, the lamps at night.', 'And if you have only one hour: sit by the fountain. The city walks past you by itself.'),
    ask('home', 'kind', 'You seem fond of this place.', 'I grumble about it all day. That is how you can tell.'),
    ask('dragon', 'curious', 'Do you not mind living under a dragon?', 'My washing minds. She flies low on windy days.', 'But I sleep better than anybody in the world.'),
    ask('gossip', 'joking', 'What is the latest gossip?', 'The baker in the third ring and the baker in the fourth ring are not speaking. It is about raisins.', 'Do not take sides. I took a side. I have not had a decent bun since.'),
    ask('eat', 'curious', 'Where does one eat well here?', 'Where the masons eat. Follow the dust on the boots.'),
    ask('hollow', 'blunt', 'Are you not afraid of the Hollow?', 'I was a child when I last lay awake over it. Then I saw the knights ride out, and I saw them come back.', 'All of them, that time. I still count them when they pass.'),
    ask('work', 'kind', 'Long day?', 'Long, but a good one. Nobody shouted, nothing fell down.'),
    ask('compliment', 'joking', 'You have the look of somebody important.', 'I do? Wait, say that again. Louder. My neighbour is over there.'),
  ],
  seller: [
    ask('fresh', 'blunt', 'Is this really fresh?', 'Smell it. Go on. ... You see? You are smiling.', 'Yesterday\'s goes to the pigs, and the pigs in this city are spoilt.'),
    ask('price', 'joking', 'That price is robbery.', 'It is! I rob myself every day. Look at my shoes.', 'For you I would add a second one. For free. If you carry it past the stall across, slowly.'),
    ask('best', 'curious', 'What sells best?', 'Whatever the child points at. Never talk to the parents first.'),
    KING,
    ask('knights', 'curious', 'Do the knights buy from you?', 'The grey ones buy with their eyes. The blue ones buy for the grey ones.', 'And once a red one stood here and could not choose between two apples. That made my week.'),
    ask('early', 'kind', 'When does your day begin?', 'When the lamps go out. We put up the poles in the dark, by hand and by swearing.', 'Then the sun comes over the wall, and all the colours are there at once. I have never got tired of it.'),
    ask('trade', 'curious', 'Where do your wares come from?', 'Up from the harbour, most of it. The rest from people who know somebody.', 'I am people who know somebody.'),
    ask('neighbour', 'joking', 'The stall over there says that yours is worse.', 'Of course they do! We have been married for nineteen years.'),
  ],
  guard: [
    ask('way', 'curious', 'How do I get to the castle?', 'Up the great street, up the great stair, and then stop, because you will want to look back.', 'Everybody does. We leave room for it.'),
    ask('trouble', 'curious', 'Is there ever trouble here?', 'A goose, last month. It took four of us.', 'It is written down as "an incident at the east gate".'),
    ask('boring', 'joking', 'Is it not dull, just standing there?', 'I know every face that comes through here. I know who is late, who is in love and who has been crying.', 'It is the best seat in the city. It only lacks the seat.'),
    ask('blade', 'blunt', 'Do you want to see my weapon?', 'I have seen it. I saw it when you were still forty steps away.', 'It is asleep. Let it sleep, and we are friends.'),
    ask('night', 'curious', 'What is the city like at night?', 'Warm. Every window has a light in it, and the fountains get louder.', 'About the second bell the castle goes dark, all but one window. We like that window.'),
    ask('thanks', 'kind', 'Thank you for keeping watch.', '...', 'Nobody says that. I will tell the others. Mind the kerb.'),
    ask('dragon', 'curious', 'What was that shadow over the roofs?', 'That was herself, stretching her wings. She does it before supper.', 'You will know the new ones by how they duck.'),
    ask('helmet', 'joking', 'Can you see anything in that helmet?', 'A strip, about so high. You have very clean boots.'),
    KING,
  ],
  knight: [
    ask('teach', 'curious', 'What do you teach them first?', 'To fall. Then to get up. The sword comes in the second month.', 'Those who complain about it are the ones who need the third.'),
    ask('good', 'curious', 'How do you know who will be a good knight?', 'Not by the best stroke. By who picks up the swords of the others after the lesson.'),
    ask('join', 'joking', 'Would you take me as a pupil?', 'You? I would have to unteach you first. That takes longer.', 'Come and watch, though. They fight better when a stranger looks on.'),
    ask('wall', 'curious', 'What is the Oath Wall?', 'Every knight who leaves us has a name carved into it. With no rank beside it.', 'On that wall a grey one and a black one are the same size. That is the lesson.'),
    ask('strict', 'blunt', 'You are hard on them.', 'Yes. The Hollow will not say "once more, and mind your left foot".', 'I would rather be cursed at breakfast than write to a mother.'),
    ask('proud', 'kind', 'They look up to you.', 'Do not tell them that I heard that. They would want longer breaks.'),
    ask('king', 'joking', 'Was the king really such a bad pupil?', 'I was not there. But there is a dent in the ceiling of the great hall, and nobody will tell me how it got there.'),
  ],
  pupil: [
    ask('secret', 'joking', 'You are supposed to be training.', 'I AM training. This is, um. Endurance.', 'You did not see me. I will owe you a biscuit.'),
    ask('outside', 'kind', 'Do you want to hear about the world out there?', 'Yes! Is it true that there is a lake with a giant in it, upside down? And grass as far as one can see?', 'I am going there. As soon as I can do the turn without falling over.'),
    ask('hard', 'curious', 'What is the hardest part?', 'The mornings. And the turn. And the stew. In that order.'),
    ask('why', 'curious', 'Why do you want to be a knight?', 'Everybody says "for honour". I just want to be the one who comes when somebody shouts for help.', '... And the cloak. The cloak is part of it.'),
    ask('tip', 'kind', 'Shall I show you something?', 'Really? Wait. Slower. Do your feet always do that?', 'Oh! OH. Nobody ever told me that it starts in the feet. Well. They did. Every day. But now I SAW it.'),
    ask('friend', 'joking', 'Who is the best in your year?', 'Not me! Well. On Thursdays, perhaps.', 'There is somebody who practises by the pond every evening. I only go there because of the ... pond.'),
    ask('tower', 'joking', 'Has anybody ever climbed the clock tower?', 'Nobody. It is forbidden. There is a bun on the dragon\'s nose up there, and nobody knows how it came to be there.', 'It is a very old bun.'),
    ask('exam', 'curious', 'When is your trial for the grey?', 'In spring. I do not sleep any more. I just lie there and do footwork.'),
    ask('dragon', 'curious', 'Would you like to see the white dragon?', 'I dream about it. In the dream it asks me my name, and I have forgotten it.', 'Is it true that she likes having her chin scratched? You are making that up. You are NOT making that up?'),
    ask('strict', 'blunt', 'Your teacher is looking this way.', 'Where? Do not turn round! Look as if you were teaching me something.', 'And one, and two ... Is it over? You are a hero.'),
    ask('homesick', 'kind', 'Do you miss home?', 'Only when it rains. At home we have a tin roof.', 'I wrote that in a letter, and my father sent me a piece of tin.'),
  ],
  noble: [
    ask('house', 'curious', 'Which house are you from?', 'An old one. We have a crest, a ghost and a leak in the roof. In that order of age.'),
    ask('duty', 'curious', 'What does a noble house do all day?', 'We keep a road, a bridge and a school for smiths. If we stop, people stop bowing.', 'It is a fair arrangement. My brother never understood it.'),
    ask('rich', 'blunt', 'It must be easy, up here.', 'The bed is soft, I grant you that. But my mother went to the front at nineteen, as every eldest of us does.', 'Nobody gets the big window for nothing.'),
    ask('fashion', 'joking', 'I feel underdressed.', 'Oh, you are. Dreadfully. Do not change a thing.', 'By next week half of the upper ring will be wearing dust.'),
    ask('king', 'curious', 'What is the king like at dinner?', 'He once served us himself, because the staff were tired. He had an apron on. Then he forgot that he had it on.', 'The ambassador of who knows where still believes that it is our order of merit.'),
    ask('festival', 'curious', 'Will you be at the Knights\' Festival?', 'One has a box there. One leaves it after the first duel and stands with everybody else, shouting.', 'I shall deny that.'),
    ask('garden', 'kind', 'Your gardens are beautiful.', 'My grandmother planted them for people who look over walls. So do look.'),
    ask('lonely', 'kind', 'You looked a little lost in thought.', 'Did I? My eldest rode out this morning. For the first time.', 'It is kind of you to ask. People up here usually ask about the weather.'),
  ],
  rover: [
    ask('road', 'curious', 'Where do you come from?', 'From wherever the last inn threw me out.', 'No: from the far side of the long grass. It took me a whole boot and a half.'),
    ask('advice', 'curious', 'Any advice for the road?', 'Dry socks. Everything else you can borrow, steal or do without.'),
    ask('fight', 'curious', 'What is the worst thing you have met out there?', 'Something with too many arms, by the old columns. I went round.', 'That is the trick, by the way. Going round. Nobody sings about it, and I am still here.'),
    ask('together', 'kind', 'Shall we travel together some day?', 'You? You look as if you walk towards the noise. I walk away from it.', '... We might meet in the middle. I will bring the cheese.'),
    ask('treasure', 'joking', 'Found any treasure yet?', 'A spoon. Silver! Well. Silver-coloured. It is a good spoon.'),
    ask('why', 'blunt', 'Why do you do it?', 'I had a house once. I knew what every day would look like.', 'Now I do not know what is behind that corner. Do you? No! Wonderful.'),
    ask('stones', 'curious', 'What do they say on the road about the Halo Stones?', 'That somebody is waking them. Some say a giant, some say a queen. One said: somebody about your size.', 'I did not believe that one. ... Why are you grinning?'),
    ask('inn', 'curious', 'Can you recommend an inn?', 'The one with the crooked sign. The beds are short, but the soup knows what it is doing.'),
    ask('blade', 'curious', 'Is that a good blade you have there?', 'It cuts bread, rope and conversations short. I ask no more of it.'),
  ],
  grey: [
    ask('new', 'curious', 'How long have you been a knight?', 'Forty-one days. I still look round when somebody says "Sir".'),
    ask('scale', 'curious', 'What does the grey mean?', 'That I may help. It is the best thing anybody ever allowed me to do.', 'Mostly I carry baskets. You would not believe how many baskets there are.'),
    ask('scared', 'kind', 'Were you nervous on your first day?', 'I saluted a statue. Twice. It has very good armour!'),
    ask('fight', 'blunt', 'Have you fought the Hollow yet?', 'Once, at the back. I held a horse.', 'It was a frightened horse. I was a frightened knight. We got on well.'),
    ask('tip', 'joking', 'You missed a spot on your armour.', 'WHERE? ... You are joking. Please say that you are joking. The blue one is looking.'),
    ask('dream', 'curious', 'Which colour do you want to reach?', 'Blue. Then I could tell somebody what the blue ones told me. "First learn to stand still." I would say it with a pause.'),
    KING,
  ],
  blue: [
    ask('bridge', 'curious', 'What happened that night, when you earned the blue?', 'It was dark, it was cold, and nobody went home. That is the long version as well.', 'Buy a purple one a drink, they tell it better. They were not there.'),
    ask('grey', 'joking', 'Are the grey ones a handful?', 'One of them asked me yesterday whether the moat has a front and a back.', 'I have thought about it ever since.'),
    ask('road', 'curious', 'What is it like beyond the walls?', 'Safe, as far as the harbour. After that it is only as safe as the people you ride with.', 'I ride with good people.'),
    ask('spar', 'blunt', 'How would you fight me?', 'I would wait. You look quick. Quick people get bored first.', 'And if you did not get bored, I would have a problem.'),
    ask('rest', 'kind', 'You should rest a little.', 'My sergeant says that, too. And then she looks at the list.', 'But I will sit down for you. In spirit.'),
    ask('red', 'curious', 'Have you ever met a black knight?', 'Seen, not met. The yard went quiet, and I did not know why. Then I turned round.'),
  ],
  purple: [
    ask('where', 'curious', 'Where do they send somebody like you?', 'To the places that will be on the map again next year. If we did it right.'),
    ask('rest', 'kind', 'Then rest while you are here.', 'I sat on a bench this morning for a full hour. A child asked me whether I was broken.', 'I said: not any more.'),
    ask('strong', 'curious', 'How does one get as strong as you?', 'One loses. Properly, and in front of others. Then one asks the winner how it was done.', 'Most people leave out the second part.'),
    ask('miss', 'curious', 'What do you miss out there?', 'Doors. Out there nothing closes behind you.'),
    ask('stare', 'joking', 'People are staring at you.', 'They are staring at the cloak. I once sent it to the market on a broomstick. It got a discount.'),
  ],
  red: [
    ask('step', 'curious', 'What is that last step?', 'If I knew that, I would have taken it.', 'I used to think that it was strength. Then I thought it was courage. Now I water my plants and wait.'),
    ask('aside', 'kind', 'I did not step aside.', 'No. I noticed. Thank you.', 'Stay a moment. It is good to stand beside somebody.'),
    ask('fight', 'blunt', 'How many have you beaten?', 'I stopped counting when I began to remember their faces.', 'Ask me instead how many I taught. That number I know. It is two hundred and six.'),
    ask('armour', 'joking', 'That armour must be terrible in summer.', 'You have no idea. There is a frog in the moat that I envy.'),
  ],
  black: [
    ask('who', 'curious', 'Who are you?', 'Somebody who was passing by. So are you. Let us leave it at that.'),
    ask('teach', 'curious', 'Is there anything I should know?', 'You shift your weight before you move. It is only a finger\'s breadth. I would have seen it. Now you know.', 'That was a gift. I do not give many.'),
    ask('afraid', 'blunt', 'I am not afraid of you.', 'Good. There is no need.', '... I do believe that you mean it. How refreshing.'),
    ask('king', 'joking', 'Is it true about the horse?', 'He owes me that horse.'),
  ],
};

/** By the trade that `voices.ts` gives them. */
const TRADES: Readonly<Record<string, readonly Choice[]>> = {
  Mason: [
    ask('m1', 'curious', 'How do you get the walls so straight?', 'A string, a stone and a bad temper.', 'The string does most of it.'),
    ask('m2', 'joking', 'I think I saw a crooked one.', 'Third ring, by the well, waist-high. I was in love that week.', 'Everybody finds it sooner or later.'),
    ask('m3', 'kind', 'Your grandfather would be proud.', 'He would say: "the joint is too wide". And then he would come back at night and look at it again.'),
  ],
  Tailor: [
    ask('t1', 'blunt', 'What do you think of my clothes?', 'They have travelled. The seam on the left has travelled further than you have.', 'But they hang right, and that cannot be learned.'),
    ask('t2', 'curious', 'Who wears the crimson?', 'Those who serve the crown. I dye it four times. After three it is only red.'),
    ask('t3', 'joking', 'Could you make me a cape that flutters without wind?', 'I made one for the king. It is not the cape. He runs a little when he thinks that nobody looks.'),
  ],
  'Lamp keeper': [
    ask('l1', 'curious', 'How many lamps are there?', 'Nine hundred and twelve, and one that I do not light. It belonged to my teacher.', 'Somebody lights it anyway. Every evening. I have never found out who.'),
    ask('l2', 'kind', 'It must be a beautiful walk.', 'Behind me it is light and before me it is dark. All evening long I am the edge of it.'),
    ask('l3', 'joking', 'What if you oversleep?', 'Then the whole city oversleeps. It has happened once. They thanked me.'),
  ],
  Cook: [
    ask('c1', 'curious', 'What is in the honey bread?', 'Flour, honey, salt and a secret.', 'The secret is more honey.'),
    ask('c2', 'joking', 'Would you cook for me?', 'For you? Sit down, hold this, stir. ... Now you are cooking for me. That is how it starts.'),
    ask('c3', 'curious', 'Who eats the most?', 'A very tall, very ordinary knight. We bake a tray for him and call it "breakage".'),
  ],
  Courier: [
    ask('o1', 'curious', 'What is the fastest way up the hill?', 'Behind the dyers, through the yard with the angry dog, over the low wall. The dog is called Biscuit. Say it nicely.'),
    ask('o2', 'joking', 'What was the strangest thing you ever carried?', 'A letter from the castle to the castle. One floor up. It said: "Lunch?"'),
    ask('o3', 'kind', 'Your feet must hurt.', 'Not while I run. Only when I stop. So I do not stop!'),
  ],
  Glazier: [
    ask('g1', 'curious', 'How does one make blue glass?', 'With patience, and with something that I will not tell you.', 'My mother told me on the day I stopped asking.'),
    ask('g2', 'joking', 'And if somebody throws a stone?', 'Then I look at how it breaks. Good glass breaks like a star. I am nearly glad about it. Nearly.'),
    ask('g3', 'kind', 'I have seen the windows in the hall. They are wonderful.', 'In the morning? With the floor all blue?', 'Then you have met my mother.'),
  ],
  Gardener: [
    ask('a1', 'curious', 'What is your secret?', 'I talk to them. Not about flowers. They hear enough about flowers.'),
    ask('a2', 'joking', 'A petal fell on your head.', 'Leave it. It took its time choosing.'),
    ask('a3', 'kind', 'It smells lovely here.', 'That is the lime tree. In an hour it will be the roses, and at night the wet stone.', 'I plant by the clock.'),
  ],
  Armourer: [
    ask('r1', 'curious', 'What makes good armour?', 'That one forgets it. If you think about your shoulder, I have done it wrong.'),
    ask('r2', 'blunt', 'Would it stop a Hollow?', 'Once. A good one gives you one mistake. What you do after that is your own affair.'),
    ask('r3', 'joking', 'Do you make armour for cats?', 'One. It was a commission. I may not say for whom, but the cat was furious and the client was very tall.'),
  ],
  // Lastlight.
  Baker: [
    ask('b1', 'curious', 'Who got the first loaf today?', 'Tobin. He always says he was only passing by with the sheep. The sheep looked embarrassed.'),
    ask('b2', 'kind', 'It smells like home here.', 'Then it is one, for as long as it smells. I bake twice a day, so you are safe until evening.'),
    ask('b3', 'joking', 'A tall stranger once praised your crust, I hear.', 'That one! He washed my dishes for two evenings and broke five plates.', 'He sent me a hundred new ones. They have little dragons on them. I never understood why.'),
  ],
  Shepherd: [
    ask('s1', 'curious', 'Do the sheep have names?', 'All of them. That is Button, that is Other Button, and that one is called No.'),
    ask('s2', 'curious', 'What did you see, four days out?', 'Grass. And on the third evening another shepherd, far off, who waved.', 'I have wondered ever since whether it was a tree.'),
    ask('s3', 'kind', 'Is it not lonely?', 'It is quiet. People often mix the two up.'),
  ],
  Weaver: [
    ask('w1', 'curious', 'Where do you get your colours?', 'Green from nettles, yellow from onions, and the red I trade for. The blue of the evening I have not got yet. I am working on it.'),
    ask('w2', 'joking', 'What colour am I?', 'Hm. Road-dust, with a bright thread in it. No, do not wash it out. The thread is the best part.'),
    ask('w3', 'kind', 'What are you weaving now?', 'A blanket for somebody who has not arrived yet. There is always somebody.'),
  ],
  Smith: [
    ask('i1', 'curious', 'Why is your forge cold?', 'I am waiting for good coal. And for my shoulder. Mostly for my shoulder.'),
    ask('i2', 'blunt', 'Can you look at my weapon?', 'Turn it. ... You strike with the outer third. Good. And you wipe it, but not at the grip. Do that as well.'),
    ask('i3', 'curious', 'What is waiting in the north?', 'Hills, then trees, then the kind of quiet in which birds are missing.', 'When the birds stop, draw. Not later.'),
  ],
  Lamplighter: [
    ask('h1', 'curious', 'The sun is being held? By whom?', 'Look up. Do you see the Bearer? Somebody made that statue, and they made the arms tired.', 'One does not carve tired arms for something that is over.'),
    ask('h2', 'kind', 'Who is the last lamp for?', 'For whoever is still out there. Last week that was you.'),
    ask('h3', 'joking', 'And if nobody is out there?', 'Then the moths are pleased.'),
  ],
  'Old traveller': [
    ask('p1', 'curious', 'Why did you stay?', 'It rained in the morning. Then there was soup. Then it was thirty years.'),
    ask('p2', 'curious', 'What is the best thing you ever saw?', 'A valley, from above, with the light just coming in. I will not tell you where. You will know it.'),
    ask('p3', 'joking', 'Any wisdom for a young traveller?', 'Never leave a place while you are angry with it. It follows you.', 'And change your socks.'),
  ],
  Fisher: [
    ask('f1', 'curious', 'Do you ever catch anything?', 'Once. It looked at me, and I looked at it. We agreed that it had been a misunderstanding.'),
    ask('f2', 'kind', 'May I sit with you for a while?', 'Sit. Not on the worms.', '... You sit well. Most people start to talk.'),
    ask('f3', 'curious', 'Why does the Bearer look different in the water?', 'Because down there it is not holding anything up. I like to think that it rests.'),
  ],
};
/** Wren gardens in Lastlight, not by the moat. */
const WREN: readonly Choice[] = [
  ask('v1', 'curious', 'Which tuft is the cat in?', 'If I told you, it would move. It listens.'),
  ask('v2', 'curious', 'How old are the oaks?', 'Old enough that they do not hurry in spring. I have learned a good deal from them.'),
  ask('v3', 'kind', 'Do you need any help?', 'You could stand there for a while. You give nice shade.'),
];
const VILLAGE: readonly Choice[] = [
  ask('town', 'curious', 'What is this place?', 'Lastlight. A ring of stones, a ring of houses and people who had meant to go further.'),
  ask('stones', 'curious', 'What are the great stones for?', 'We hang the washing on the small ones. The great ones we leave in peace.', 'On some evenings they are warm. Go on, put your hand on one.'),
  ask('next', 'curious', 'Where should I go from here?', 'North, along the road, until the hills open. And come back and tell us about it.'),
  ask('safe', 'blunt', 'Does the Hollow come here?', 'It never has. Do not ask why, or somebody will start wondering.'),
];

const BYES: Readonly<Record<'plain' | 'watch' | 'young' | 'high' | 'home', readonly Choice[]>> = {
  plain: [ask('bye', 'kind', 'I must be going. Take care.', 'And you. Mind the carts.'), ask('bye', 'blunt', 'I have to go on.', 'So do I, really. I had only forgotten it.'), ask('bye', 'kind', 'It was nice to talk to you.', 'It was! Come by again. I am always here or nearly here.')],
  watch: [ask('bye', 'kind', 'Have a quiet watch.', 'The best wish there is. Safe steps.'), ask('bye', 'blunt', 'I will not keep you.', 'You did not. Go well.')],
  young: [ask('bye', 'joking', 'Back to work, future knight.', 'Yes! At once! ... In a moment!'), ask('bye', 'kind', 'Good luck with your training.', 'Thank you! I will wave from the wall when my name is on it!')],
  high: [ask('bye', 'kind', 'I wish you a pleasant day.', 'And you. Do use the great stair, the view is included.'), ask('bye', 'blunt', 'I must go.', 'Of course. One always must.')],
  home: [ask('bye', 'kind', 'See you around.', 'You will. It is a small ring.'), ask('bye', 'kind', 'I am off. Look after each other.', 'We do. The lamp stays on.')],
};
const MANNER: Readonly<Record<Circle, keyof typeof BYES>> = { town: 'plain', seller: 'plain', rover: 'plain', guard: 'watch', knight: 'watch', grey: 'watch', blue: 'watch', purple: 'watch', red: 'watch', black: 'watch', pupil: 'young', noble: 'high' };

/** To somebody who comes back: not the same words again. */
const AGAIN: Readonly<Record<keyof typeof BYES, readonly string[]>> = {
  plain: ['You again! Good. I was just looking for a reason to stop working.', 'Back already? The city does that to people.', 'Ah, the face I know! What can I do for you?'],
  watch: ['You are back. All quiet since you left.', 'Traveller. Still in one piece, I see.', 'Ah, it is you. At ease. I mean me.'],
  young: ['You came back! I told the others about you, and they did not believe me.', 'It is you! Quick, look as if we were talking about something important.', 'Again! Do you have a new story?'],
  high: ['Ah, our visitor. You are becoming a habit. A pleasant one.', 'Back again? Then you have good taste.', 'How nice. I was afraid that it would be the tax collector.'],
  home: ['Back from the road? Sit down first.', 'There you are. The kettle is still warm.', 'You have dust on you. Good dust. Where from?'],
};

function talk(lines: readonly string[], pool: readonly Choice[], byes: keyof typeof BYES, seed: number, visit: number): Talk {
  const again = AGAIN[byes];
  return {
    open: visit === 0 ? lines.map(line) : [line(again[(seed + visit) % again.length])],
    topics: rota(pool, visit),
    bye: { ...BYES[byes][(seed + visit) % BYES[byes].length], bye: true },
  };
}

/** One of Caldrath's people: what goes with their trade first, then what one may ask anybody of their kind. */
export function citizenTalk(circle: Circle, trade: string, lines: readonly string[], seed: number, visit: number): Talk {
  const own = circle === 'town' ? (TRADES[trade] ?? []) : [];
  return talk(lines, [...shuffled(own, seed), ...shuffled(CIRCLES[circle], seed)], MANNER[circle], seed, visit);
}

/** #286: those behind a door. Who keeps a shop always offers to show it, whatever else there is to say. */
export function roomTalk(role: Role, lines: readonly string[], seed: number, visit: number): Talk {
  const own = ROOM_CHOICES[role];
  const wares = own.filter((c) => c.store);
  const more = shuffled(CIRCLES.town, seed).filter((c) => !own.some((o) => o.id === c.id)).slice(0, wares.length > 0 ? 2 : 4);
  const said = talk(lines, [...shuffled(own.filter((c) => !c.store), seed), ...more], 'plain', seed, visit);
  return { ...said, topics: (asked) => [...wares, ...said.topics(asked)] };
}

/** Lastlight's folk are eight, each with words of their own. */
export function villagerTalk(id: number, trade: string, lines: readonly string[], visit: number): Talk {
  const own = trade === 'Gardener' ? WREN : (TRADES[trade] ?? []);
  return talk(lines, [...own, ...shuffled(VILLAGE, id + 1)], 'home', id, visit);
}
