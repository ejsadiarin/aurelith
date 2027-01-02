import { ask, during, later, lead, NIGHT, type Choice } from '../../../game/talk';

/**
 * The old houses (#281): prouder than anybody, and each with something it still does for the city. Which house one speaks with
 * goes by the trade in `voices.ts`; the winter of the bridges is told by each of them in its own way.
 */
export const NOBLE: readonly Choice[] = [
    ask('house', 'curious', 'Which house are you from?', 'An old one. We have a crest, a ghost and a leak in the roof. In that order of age.'),
    ask('duty', 'curious', 'What does a noble house do all day?', 'We keep a road, a bridge and a school for smiths. If we stop, people stop bowing.', 'It is a fair arrangement. My brother never understood it.'),
    ask('rich', 'blunt', 'It must be easy, up here.', 'The bed is soft, I grant you that. But my mother went to the front at nineteen, as every eldest of us does.', 'Nobody gets the big window for nothing.'),
    ask('fashion', 'joking', 'I feel underdressed.', 'Oh, you are. Dreadfully. Do not change a thing.', 'By next week half of the upper ring will be wearing dust.'),
    ask('king', 'curious', 'What is the king like at dinner?', 'He once served us himself, because the staff were tired. He had an apron on. Then he forgot that he had it on.', 'The ambassador of who knows where still believes that it is our order of merit.'),
    ask('festival', 'curious', 'Will you be at the Knights\' Festival?', 'One has a box there. One leaves it after the first duel and stands with everybody else, shouting.', 'I shall deny that.'),
    ask('garden', 'kind', 'Your gardens are beautiful.', 'My grandmother planted them for people who look over walls. So do look.'),
    ask('lonely', 'kind', 'You looked a little lost in thought.', 'Did I? My eldest rode out this morning. For the first time.', 'It is kind of you to ask. People up here usually ask about the weather.'),
    lead(ask('first', 'curious', 'Who goes down the great stair first?', 'The house with the oldest duty. It is all written down. In three books, which do not agree.', 'Last spring we stood at the top for an hour, each bowing to the other. Then a cat went first.'),
      ask('first=cat', 'joking', 'So the cat has precedence?', 'For this year. We voted. There were two abstentions, both of them dogs.', 'One must have rules. Without them we would only be people in expensive coats.'),
      ask('first=why', 'blunt', 'Does it truly matter?', 'Of course not. But if we argued about something that matters, there would be no end to it.', 'My grandfather told me that. He had been in a feud for fifty years, and wept at the other man\'s grave.')),
    ask('dust', 'joking', 'You are looking at my boots.', 'I am looking past them. It takes some effort.', 'That is the dust of the western road, is it not? I rode it, once. Do not clean them in front of me. I might ask to hold one.'),
    ask('knighted', 'curious', 'Is a knight above a noble here?', 'We greet first. Any knight, any cloak. My cousin does it with one finger, and thinks that it does not show.', 'I use both. My daughter is out there. I like to think that somebody greets her properly.'),
    ask('cup', 'kind', 'There is a cup on your window sill.', 'Porcelain. Four hundred years old. Upside down, like everybody\'s.', 'The footman offered to dust it. I have never raised my voice to a servant before. We have both apologised.'),
    ask('tailor', 'joking', 'That coat must be very old.', 'How kind of you to notice. It is from last month. One has it chewed by a goat.', 'New things are for people who have something to prove. I have merely something to hide.'),
    ask('money', 'blunt', 'What does all this silver cost?', 'One does not ask that. One says: "How long have you had it?"', 'Since before the soup, in our case. After that, we ate from it in the kitchen, and it has never recovered its pride. Neither have we, thank goodness.'),
    ask('names', 'joking', 'How many names do you have?', 'Nine. Two are of saints, three are of aunts, one is a spelling mistake that inherited a vineyard.'),
    ask('portrait', 'curious', 'Who is on your family portraits?', 'People who stood still. The interesting ones are in the corridor to the kitchen, because they would not.', 'I had mine painted there. I am blurred. I have rarely been so flattered.'),
    ask('marry', 'curious', 'Would you let your child marry a baker?', 'Is he a GOOD baker?', 'You laugh. Two houses have fought over the one in the third ring. He did not notice. He thought we liked rolls.'),
    lead(ask('front', 'kind', 'Were you at the front yourself?', 'At nineteen, like every eldest. I had packed eleven shirts. I came home in one, and it was not mine.', 'I know how to dig a ditch. I know it better than how to dance. One does not mention that upstairs.'),
      ask('front=shirt', 'kind', 'Whose shirt was it?', 'A carter\'s son. He said that I should bring it back some time.', 'It is in the cabinet with the silver. Washed, pressed. I read his name on the wall every autumn. I do not let anybody else read it.'),
      ask('front=again', 'blunt', 'Would you go again?', 'My knee would not. I should have to argue with it on the way.', 'But yes. One complains until the gate. After that one goes.')),
    ask('servants', 'blunt', 'Do you do anything by yourself?', 'I lace my own boots. At the front there was nobody to do it, and I grew to like it.', 'My valet stands beside me and suffers. I let him do the left one on his birthday.'),
    ask('theatre', 'curious', 'What do nobles do for fun?', 'We visit one another and are appalled by the curtains.', 'After the third glass somebody takes off their shoes. After the fifth we sing the marching songs, and the children find out which words we know.'),
    ask('stadium', 'joking', 'What do you think of the new stadium?', 'A sleeping dragon. One will walk in through the tail. My aunt has asked whether there is another entrance.', 'I go and look at it every week. Somebody is carving a nostril. It is magnificent. I shall complain about the dust.'),
    later(1, ask('again', 'joking', 'We meet again. I have cleaned my boots.', 'What a pity. I had been telling everybody about the dust.', 'The whole table was envious. Lady Ellimere has sent her son out to walk in a field.')),
    later(2, ask('invite', 'kind', 'Am I still a stranger to you?', 'A stranger uses the front door. Come in through the kitchen some day.', 'It is the highest honour that we have to give. The king has it, too. We cannot get rid of him.')),
    during(NIGHT, ask('n-stroll', 'curious', 'You walk without servants at night?', 'I have a lamp. Nobody walks dark here, and that includes the upper ring.', 'I trimmed the wick by myself. It smokes. I would ask you to admire it nevertheless.')),
    during(NIGHT, ask('n-window', 'curious', 'The king seems to be awake still.', 'That window? One says that he works. One also says that it is the cheese.', 'Once, when my house was in trouble, a letter came at dawn. The ink was still wet. So I know what I think.')),
    during(NIGHT, ask('n-nobles', 'joking', 'Is there a ball tonight?', 'There was. I have danced with a treasurer, two cousins and a potted palm. The palm led very well.', 'Now I walk until my face belongs to me again.')),
    during(NIGHT, ask('n-street', 'kind', 'It is beautiful with all the lamps.', 'I grew up over there, behind the big window. I thought that they lit them for me.', 'I was seven when I found out that they do it for everybody. I was outraged. Then I was not alone any more.')),
];

/** By house. */
export const HOUSES: Readonly<Record<string, readonly Choice[]>> = {
  'Of the House of Varrow': [
    lead(ask('h-varrow', 'curious', 'The House of Varrow? I do not know it.', 'You do not ... I see. You have only just arrived. That explains it. Poor thing.', 'In the winter of the bridges my grandmother held the upper bridge. For three nights. With a broken arm.'),
      ask('h-varrow=others', 'curious', 'And who held the lower one?', 'Some Ellimere or other. It is a smaller bridge. I believe that one could jump over it.', 'My grandmother sent hers a fur coat when it was over. We have never spoken of it. It was the good one.'),
      ask('h-varrow=arm', 'kind', 'Three nights, with a broken arm?', 'She said that it had only hurt on the second one. Then there was soup.', 'I have her splint. It is a table leg. It stands in the hall under glass, and every guest asks where the table is.')),
    ask('h-motto', 'curious', 'Does your house have a motto?', '"We were there first." It looks very fine over a door.', 'My niece has written underneath it: "And who left last?" I have had it gilded.'),
    ask('h-duty', 'curious', 'What does a Varrow do today?', 'We keep the upper bridge. Each of us stands watch on it for one night of the year, in the old coat.', 'Nothing ever comes. I tell my friends that it is a formality. I have never once sat down.'),
    ask('h-finger', 'joking', 'Who greets knights with one finger?', 'My father. His other fingers do not bend. It was cold, on a wall, long ago.', 'He prefers it if they think that he is arrogant. Please leave it at that.'),
  ],
  'Of the House of Ellimere': [
    lead(ask('h-ellimere', 'curious', 'What is the House of Ellimere known for?', 'For modesty. Nobody in this city is as modest as we are. You may ask anyone.', 'And for the lower bridge, which my grandmother held in the winter of the bridges. The WIDER one.'),
      ask('h-ellimere=varrow', 'joking', 'The Varrows call it the smaller one.', 'The Varrows! They had a wall behind them. We had a duck pond.', 'I grant them this: when our lamp went out they threw one over. Two hundred feet. Nobody knows how. We still have it. It is hideous.'),
      ask('h-ellimere=how', 'curious', 'How does one hold a bridge?', 'One stands in the middle and does not go away. That is all. My grandmother said that it was mostly a matter of shoes.')),
    ask('h-gardens', 'curious', 'The gardens by the moat are yours?', 'We plant them. They belong to whoever walks there. That is a very fine difference, and it costs us a fortune.', 'In the third bed there are cabbages. That was my brother. He was asked to plant "something that people need".'),
    ask('h-rival', 'joking', 'So you and the Varrows are enemies?', 'Since the day of the bridge. My son dines there on Mondays, and hers dines with us on Thursdays. It is a bitter feud.', 'When her husband was ill, I sat there for nine nights. I criticised the wallpaper throughout.'),
    ask('h-piano', 'kind', 'You look tired, if I may say so.', 'You may not. ... I read to the wounded, in the long ward, in the mornings. They prefer bad novels.', 'Somebody has to do the voices. I am a very good villain.'),
  ],
  'Of the House of Tarrant': [
    lead(ask('h-tarrant', 'curious', 'And which bridge did your house hold?', '... We were late.', 'In the winter of the bridges. The others had been standing there for two nights. And then the Tarrants came, with forty horses. And soup.'),
      ask('h-tarrant=soup', 'kind', 'Soup on the second night sounds wonderful.', 'Does it? You are the first to say so.', 'It was leek. My grandfather had turned back to fetch it. He never explained himself. He only said: "They looked cold."'),
      ask('h-tarrant=tease', 'joking', 'Do they still tease you about it?', 'On every stair, for sixty years. We go last. Each year the Varrows ask whether we have brought a spoon.', 'We have. It is silver. We hand it round.')),
    ask('h-night', 'curious', 'Who pays for the soup by the stair?', 'I have no idea what you mean.', 'It is a private matter. Of a house that prefers not to be named. Is there enough salt in it? One hears things. I am only asking.'),
    ask('h-horses', 'curious', 'You keep horses?', 'For the riders, out at the horse village. Every knight here has sat on a Tarrant. I beg your pardon. On a Tarrant horse.', 'When one comes back without its rider, we do not sell it again. It has a meadow. There are nine in it now.'),
    ask('h-pride', 'blunt', 'You seem less proud than the others.', 'Oh, I am dreadfully proud. I only have to do it quietly.', 'There were four hundred people on those bridges. They had all eaten. I have done the sums. That is my whole coat of arms.'),
  ],
};
