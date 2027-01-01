import { ask, type Choice } from '../../game/talk';
import type { StoreId } from '../../game/stores';
import type { Role } from './people';

/**
 * What is said behind Caldrath's doors (#286): by those who keep a house, and by those who sit in it. The keepers show what they
 * have when one asks (`Choice.store`); at the tables of the café and the tavern one orders from one's seat.
 */
type Words = readonly [trade: string, ...lines: string[]];

export const ROOM_WORDS: Readonly<Record<Role, readonly Words[]>> = {
  innkeeper: [
    ['Innkeeper', 'Come in, come in, and shut the cold out. Sit anywhere that has a table in front of it.', 'The roast came off the fire just now. The bone is for whoever sings best.'],
    ['Innkeeper', 'Welcome to the Long Table. We have eleven rules here, and I have forgotten nine of them.', 'The other two: pay, and be kind to the girl with the mugs.'],
    ['Innkeeper', 'You look as if you had come a long way. The stools at the bar are for that.', 'Tell me about it or do not. Both are fine with me.'],
  ],
  apprentice: [
    ['Borin\'s apprentice', 'Welcome! The master is at the fire. I sell, he shouts. It works.', 'Everything here has his mark on it. If it ever breaks, he comes to your house and apologises to the sword.'],
    ['Borin\'s apprentice', 'Hands off the waved blade, please. Nineteen tries, that one took. I counted the swear words as well.', 'The white harness is not for sale. People have offered him a ship for it.'],
  ],
  maid: [
    ['Tavern maid', 'Mind your elbows! Four mugs, coming through!', 'I walk to the harbour and back every evening. Without leaving this room.'],
    ['Tavern maid', 'Find yourself a seat, I will be with you before the candle is a finger shorter.', 'By the hearth it is warmest. Up on the gallery one hears everything.'],
  ],
  cafekeeper: [
    ['Keeper of the café', 'Good day! The window seats are free now and then. You have luck.', 'My grandmother bought that boiler from a sea captain. It has sulked ever since, but it makes the best tea in the city.'],
    ['Keeper of the café', 'Do not look at the cakes for too long. They look back.', 'Under the wisteria or in here, it is the same cup. In here nobody drops petals into it.'],
  ],
  baker: [
    ['Baker', 'Careful, the tray is hot. Everything here is hot. I am hot.', 'I get up when the drunkards go to bed. We say good morning and good night to each other.'],
    ['Baker', 'That smell? Rye, honey and a little bit of burnt sleeve.', 'The king\'s bread goes out by the back door. He says that nobody is to make a fuss about it.'],
  ],
  florist: [
    ['Florist', 'Come in, but watch your step, the buckets are everywhere. They multiply at night.', 'I talk to them all day. You are the first one today who might answer.'],
    ['Florist', 'Breathe in. Lavender is on the left, and trouble is on the right. Those are the lilies.', 'The dried ones over your head are from last summer. I cannot throw a summer away.'],
  ],
  tailor: [
    ['Tailor', 'Stand still. No, do not mind me, I always measure people when they come in. It is an illness.', 'Every bolt on that wall was somebody\'s idea of a good day.'],
    ['Tailor', 'Crimson belongs to the crown, and pine to the academy. That leaves four hundred colours for you.', 'The mirror is kind before noon. After that it is only honest.'],
  ],
  jeweller: [
    ['Jeweller', 'Good day. Do look. With the eyes, please, the eyes.', 'The great crystal is not for sale. It was here before the house, so the house is really its box.'],
    ['Jeweller', 'Each of these waited under a mountain for longer than there have been kings. It can wait until you have decided.', 'I cut stones by candlelight. By day they only show off.'],
  ],
  drinker: [
    ['Regular', 'That is my seat. ... I am in it, so all is well. The one beside it is free.', 'I come for the stew and stay for the arguments.'],
    ['Off-duty mason', 'Eleven hours on a scaffold. Now the only thing that I lift is this.', 'Look at that beam. My uncle put it up. He said it would hold for a hundred years, and so far he is right about sixty of them.'],
    ['Carter', 'If you hear snoring from the gallery, that is my partner. We take turns.', 'Three loads of apples today. I never want to see an apple again. Is that cider?'],
    ['Storyteller', 'So there I was, on the bridge, no lantern, and behind me something breathes ... Oh! Sit down, I will begin again.', 'It is a true story. Every time I tell it, it gets truer.'],
    ['Caravan guard', 'Nine days with a caravan, and the most dangerous thing was the cook.', 'Here they put the plate down in front of you, and nobody asks whether you have washed. A great city.'],
    ['Card player', 'Do not play with the one in the corner. She has no luck at all. She does not need any.', 'I am one spoon and a hat behind. It is still early.'],
  ],
  guest: [
    ['Guest', 'I only wanted to stay for one cup. That was two cups ago.', 'From here one sees everybody who crosses the market. It is better than the theatre.'],
    ['Letter writer', 'I have written "Dear Mother" and nothing since. The cake is to blame.', 'What would you tell somebody who worries about you?'],
    ['Reader', 'Shh. Somebody is about to be betrayed. Page two hundred and twelve.', '... I knew that it was the gardener.'],
    ['Guest', 'They say that the steam makes a dragon if you wait for it. I have seen a duck so far.', 'It was a very good duck.'],
  ],
  buyer: [
    ['Customer', 'I am only looking. I have been only looking since the shop opened.', 'After you. Really. I need to think about it once more.'],
    ['Customer', 'Is it for a gift? Mine is. If you know what one gives to somebody who has everything, say it now.', 'He says he wants nothing. That is a trap.'],
    ['Customer', 'I always come at this hour. By then the pushing is over.', 'Everybody says that the other shop is cheaper. There is no other shop.'],
  ],
};

const wares = (say: string, store: StoreId, ...answer: string[]): Choice => ({ ...ask('wares', 'curious', say, ...answer), bye: true, store });

export const ROOM_CHOICES: Readonly<Record<Role, readonly Choice[]>> = {
  innkeeper: [
    wares('What do you have today?', 'tavern', 'Stew, a roast, cheese and cider. In that order, if you ask me.'),
    ask('song', 'joking', 'Who sings best in here?', 'At the eighth bell, everybody. At the tenth, nobody. I would come between the two.'),
    ask('old', 'curious', 'How old is this house?', 'Older than the paving outside. The hearth was here first, and somebody built a room round it so that the fire would not be alone.'),
    ask('quiet', 'kind', 'Is it always this lively?', 'Come in the morning. Then it is me, two early birds and the broom.'),
    ask('knights', 'curious', 'Do the knights drink here?', 'They do, at the back, without their helmets. You would not know them. They like that.'),
  ],
  apprentice: [
    wares('What can I buy?', 'smith', 'Whatever fits your hand. Try before you pay, and mind the lamp when you swing.'),
    ask('white', 'curious', 'Who is the white armour for?', 'Nobody knows. He works on it at night, one scale for every knight who came home. He does not like to be asked.'),
    ask('grey', 'curious', 'And the grey one by the wall?', 'That is what a knight gets with the first scale. Plain, they say. Look at the edges! He spends a month on each. "The first one has to be worth the oath," he says.'),
    ask('master', 'joking', 'Is he a strict master?', 'He threw a hammer, once. At a bad hammer.'),
    ask('learn', 'kind', 'What are you learning now?', 'Nails. Four years of nails. Next spring I may look at a dagger.'),
  ],
  maid: [
    ask('busy', 'kind', 'Busy evening?', 'This? This is a gentle one. On the night of the Festival we carried people out by the windows.'),
    ask('carry', 'joking', 'How many mugs can you carry?', 'Nine. Ten, if I am angry.'),
    ask('best', 'curious', 'Which table is the best?', 'The round one under the gallery. It has heard more secrets than the priest.'),
  ],
  cafekeeper: [
    wares('What can I have?', 'cafe', 'Tea from the hills, honey cake, the berry tart. Sit down with it, it tastes better so.'),
    ask('boiler', 'curious', 'Why does the boiler have horns?', 'So that nobody touches it. It works on everybody but the pupils.'),
    ask('recipe', 'joking', 'May I have the recipe for that cake?', 'Of course! Butter, eggs, flour and thirty years.'),
    ask('calm', 'kind', 'It is peaceful in here.', 'Is it not? I tell people that it is the wood. It is the cake.'),
  ],
  baker: [
    wares('What is fresh?', 'baker', 'All of it. If it could be fresher, it would still be dough.'),
    ask('early', 'curious', 'When do you get up?', 'When the owls go home. The city is mine for three hours, and it smells of me.'),
    ask('rival', 'joking', 'Is this the raisin quarrel?', 'We do not say that word in here. ... He puts them in WET. There. Now you know.'),
    ask('king', 'curious', 'You bake for the king?', 'A tall knight fetches it, and he says it is for the king. He eats the first loaf on the way out. I have never said anything.'),
  ],
  florist: [
    wares('Which flowers do you have?', 'florist', 'Whatever opened its eyes this morning. Look round.'),
    ask('gift', 'kind', 'What does one give to a friend?', 'Something that lasts for a week. By then you should be visiting them again.'),
    ask('wall', 'curious', 'What are the dried ones for?', 'For winter. One bunch in a cold room, and it is August for a moment.'),
    ask('sneeze', 'joking', 'Do you ever sneeze in here?', 'Never! ... Now I have to. Look what you have done.'),
  ],
  tailor: [
    wares('Show me your clothes.', 'tailor', 'With pleasure. Arms up. Oh, only to look? Arms down.'),
    ask('size', 'joking', 'What would suit me?', 'Something with pockets. You are somebody who picks things up.'),
    ask('gown', 'curious', 'Who are the gowns for?', 'Three for a wedding and one for whoever loses the bet at that wedding.'),
    ask('knight', 'curious', 'Do you make the knights\' cloaks?', 'Every one, up to purple. The black ones bring their own cloth, and they never say where it is from.'),
  ],
  jeweller: [
    wares('May I see your jewels?', 'jeweller', 'You may. Slowly, from left to right. The left ones are shy.'),
    ask('crystal', 'curious', 'What is the great crystal?', 'It hums before a storm. Quietly. My cat hears it before I do.'),
    ask('fake', 'blunt', 'Are they all real?', 'All but one. If you find it, you get tea.'),
    ask('love', 'kind', 'Which one do you like best?', 'The small dull one at the back. My wife found it on a beach. I never sold it, and she never asked why.'),
  ],
  drinker: [
    ask('toast', 'joking', 'What are we drinking to?', 'To Thursday! ... It is not Thursday? Then to whatever it is.'),
    ask('food', 'curious', 'What should I order?', 'The roast on the bone. You will need both hands and a friend.'),
    ask('news', 'curious', 'Any news from the road?', 'The bridge is mended, the inn at the river has fleas again, and somebody saw lights in the old ruins. In that order of importance.'),
    ask('seat', 'kind', 'Is this place free?', 'It is now. Sit. We were only arguing about whether a pie is a kind of stew.'),
    ask('dragon', 'joking', 'Has the dragon ever come in here?', 'Her nose, once. We gave the nose a sausage, and it went away again.'),
  ],
  guest: [
    ask('cake', 'curious', 'Which cake is the best one?', 'The pink one. No, the one with the honey. ... I had better try both again, for you.'),
    ask('sit', 'kind', 'Do you come here often?', 'Whenever it rains, and whenever it does not.'),
    ask('watch', 'joking', 'What are you looking at?', 'The knight over there has walked past the shop for flowers three times now. I have bet a tart on the fourth.'),
  ],
  buyer: [
    ask('help', 'kind', 'Shall I help you choose?', 'The left one? I was afraid that you would say the left one. ... You are right, though.'),
    ask('long', 'joking', 'Have you been here all day?', 'Not all day! I went home for lunch.'),
    ask('good', 'curious', 'Is this a good shop?', 'My mother bought here, and she complained every time. She never went anywhere else.'),
  ],
};
