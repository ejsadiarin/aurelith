import { ask, type Choice } from '../../../game/talk';

/** What the folk of Lastlight answer (#281), by trade. */
export const LASTLIGHT: Readonly<Record<string, readonly Choice[]>> = {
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
export const WREN: readonly Choice[] = [
  ask('v1', 'curious', 'Which tuft is the cat in?', 'If I told you, it would move. It listens.'),
  ask('v2', 'curious', 'How old are the oaks?', 'Old enough that they do not hurry in spring. I have learned a good deal from them.'),
  ask('v3', 'kind', 'Do you need any help?', 'You could stand there for a while. You give nice shade.'),
];
export const VILLAGE: readonly Choice[] = [
  ask('town', 'curious', 'What is this place?', 'Lastlight. A ring of stones, a ring of houses and people who had meant to go further.'),
  ask('stones', 'curious', 'What are the great stones for?', 'We hang the washing on the small ones. The great ones we leave in peace.', 'On some evenings they are warm. Go on, put your hand on one.'),
  ask('next', 'curious', 'Where should I go from here?', 'North, along the road, until the hills open. And come back and tell us about it.'),
  ask('safe', 'blunt', 'Does the Hollow come here?', 'It never has. Do not ask why, or somebody will start wondering.'),
];
