import type { Lesson } from './types'

/** Aulas por líder, em inglês: um Líder de deck pronto por entrada. */
export default {
  'OP18-060': {
    style: 'Playing from the trash', hard: 2,
    idea: 'Your trash is your second hand. Once per turn, when one of your Characters enters the field from the trash, you draw 2 and trash 1, and the card you trash can be the next one to come back. With a Character of 8000 base power or more on the field, the Leader also turns 1 card from your hand into 1 active DON!!.',
    plan: [
      'Fill your trash and look for pieces: the 1-cost Saint Gunko and Abyss Pentagram do both, and I\'m Late, I\'m Very Late!! finds a Holy Knights card.',
      'With 4 DON!!, I\'ll Make the Call or the 1-cost Saint Gunko bring back a Holy Knights Character with a cost of 6 or less from the trash. From here on the Leader draws cards every turn.',
      'Play Saint Shamrock: on the turn he enters, he brings another Holy Knights Character from the trash. Cerberus gives him [Rush] or [Unblockable] for the finishing blow.',
    ],
    keys: [
      ['OP18-084', 'For 4 DON!!, plays a Holy Knights Character with a cost of up to 6 from the trash. She stays on the field and repeats it every turn.'],
      ['OP18-119', 'Arrives with another body from the trash and, if K.O.\'d, returns by trashing 1 card. His 9000 power turns on the Leader\'s DON!!.'],
      ['OP18-088', 'With 6 or more DON!! on the field, K.O.\'s a Character with a cost of 4 or less when played.'],
      ['OP18-093', 'A Blocker that is also a 2000 counter. The black Saint Killingham brings it back from the trash for free.'],
    ],
    care: ['The Leader draws once per turn: don\'t spend two returns from the trash in the same turn if one is enough.', 'Trash what you want to play from the trash. Keep counters and Saint Shamrock in hand: the trash won\'t give those back.'],
    why: {
      hand: 'Keep it. Abyss Pentagram and the 1-cost Saint Gunko already fill the trash in the first turns and find the missing pieces. Killingham and Shamrock are your middle and late game, and Cerberus is a 2000 counter in the meantime.',
      turn: 'Saint Gunko\'s effect brings a Holy Knights Character with a cost of up to 6 from the trash for 4 DON!!, and since it comes from the trash your Leader draws 2 cards. Playing the same Character from your hand costs more and doesn\'t turn the Leader on. You still have 3 DON!! left.',
      win: [
        'You have two attacks against one blocker and 4000 of counter in hand. With 3 DON!! on Killingham and 4 on the Leader, both reach 9000, which is 5000 + 4000. They can only stop one.',
        'You need two hits. Sommers with 1 DON!! reaches 7000 and gets past the 2000 counter in hand. The last attack also has to beat the card they take from their Life, a +3000 event: that\'s why 5 DON!! go to the Leader, 10000 = 5000 + 2000 + 3000.',
      ],
    },
  },
  'OP09-042': {
    style: 'Big Characters', hard: 2,
    idea: 'By resting 5 DON!! and trashing 1 card, the Leader plays a Cross Guild Character of any cost from your hand. In practice, from 5 DON!! on, every big Character in the deck costs 5 and a card.',
    plan: [
      'Build your hand: the 1-cost Mr.3, the Cross Guild event and the 4-cost Alvida turn weak cards into big pieces.',
      'On your 5 or 6 DON!! turn, use the Leader to play the 9-cost Alvida: she draws 2 and also plays another Cross Guild Character with a cost of up to 8 from your hand.',
      'With a full field, use the Leader for 5 DON!! and pay for another card with the rest. The 10-cost Buggy tops the field off and removes an opposing Character.',
    ],
    keys: [
      ['EB05-021', 'The Leader\'s best target: two big Characters for 5 DON!!.'],
      ['ST25-003', 'Draws 2, trashes 1, plays another one with a cost of up to 4 and protects your Cross Guild from effects.'],
      ['OP09-048', 'A 7000 Blocker that draws 2 and trashes 1.'],
      ['OP18-047', 'Gives the Leader [Unblockable] for the turn: use it to finish the game.'],
    ],
    care: ['After the 9-cost Alvida\'s effect you can\'t play any more Characters that turn. Play the small ones first.', 'The 10-cost Buggy goes to the bottom of the deck unless you have 5 Characters with a cost of 5 or more. With two big ones on the field, Cabaji, Mohji and the 4-cost Alvida start to count.'],
    why: {
      hand: 'Keep it. With the 9-cost Alvida in hand, the Leader\'s effect at 5 DON!! already puts two big Characters on the field. Mr.3 looks for more pieces on the first turn, and Mohji and Cabaji are 2000 counters.',
      turn: 'Alvida leaves a 5000 body and also draws 3 and trashes 2. Next turn the Leader\'s effect will ask for a big piece and a card to trash, and she looks for both. Mr.3 only helps if he leaves the field, and Mr.1 solves nothing right now.',
      win: [
        'Mr.1 attacks first with 2 DON!!. If they block, the Leader with 4 DON!! reaches 9000, which is 5000 + the 4000 of counter in hand. If they spend a counter on Mr.1, use the Leader\'s effect: the 10-cost Buggy removes the blocker, and the Leader attacks with what is left.',
        'You need two hits. Mr.1 with 3 DON!! reaches 6000 and beats the 1000 counter. The Life card is another 1000 counter: the Leader needs 7000, so save 2 DON!! for him.',
      ],
    },
  },
  'OP18-079': {
    style: 'Defending with Life', hard: 3,
    idea: 'The Leader rests along with 2 DON!!, trashes a CP card and adds the top card of your deck to your Life. Almost every CP9 card has a [Trigger], so attacking your Life can cost the opponent dearly.',
    plan: [
      'Use the Leader on turns when a 5000 attack wouldn\'t matter. Charlotte Pudding trades a card with a [Trigger] for 3.',
      'Kalifa and Kaku put a CP card from your hand into your Life face-up: you choose which [Trigger] is waiting for the opponent.',
      'Rob Lucci and Jabra take Life directly from the opponent. With 10 DON!!, Buster Call removes every Character from the field, yours and theirs, and plays up to 3 different Vice Admirals from this deck, one of them with [Rush].',
    ],
    keys: [
      ['OP18-100', '7000 power, draws 1 and sets up a [Trigger] in your Life.'],
      ['OP18-113', 'Removes 1 Life when played and another if K.O.\'d, without activating any [Trigger].'],
      ['OP18-105', 'A 2000 counter. In your Life, it activates the [Trigger] of another CP card in your hand.'],
      ['OP18-117', 'Turns the game around late, but throws away all your Life: use it to win right away.'],
    ],
    care: ['Using the Leader rests it: it won\'t attack that turn.', 'Face-up Life is information: the opponent sees which [Trigger] is coming. Kalifa and Kaku can also put the card at the bottom of your Life, for later.'],
    why: {
      hand: 'Swap it. Every card costs 6 or more: you would spend the first turns playing nothing, and only Kalifa works as a counter. The deck needs Spandam, Pudding or Fukurou early.',
      turn: 'With 2 Life, the priority is staying alive. Kalifa leaves a 7000 body, draws 1 and adds a CP card from your hand to your Life, all at once. The Leader\'s effect gives the same Life, but it costs 2 DON!!, 1 card and resting the Leader, and leaves nobody on the field.',
      win: [
        'Start with Kalifa at 7000. If they spend the 4000 of counter on her, the Leader\'s attack lands and Momonga, who has [Rush], finishes. If they let it through, forget Momonga: with all 7 DON!!, the Leader reaches 12000, more than everything in their hand plus the Life card.',
        'The Leader with 1 DON!! reaches 6000 and beats the 1000 counter. Then play Rob Lucci: when he enters, he trashes the last Life card. Jabra attacks with 8000, exactly 5000 + 1000 + the 2000 of the card they took from their Life.',
      ],
    },
  },
  'OP17-039': {
    style: 'Attacks that draw cards', hard: 2,
    idea: 'When you attack with the Leader, trash 1 card and reveal the top card of your deck: if it is a Rocks Pirates card, draw 2. Almost the whole deck is Rocks Pirates, so each Leader attack usually nets you a card and lets you choose what stays in your hand.',
    plan: [
      'Attack with the Leader every turn you can, even if it won\'t get through: the draw is worth the attack. Kyo and Don Marlon are good bodies in the meantime.',
      'Edward.Newgate, for 6 DON!!, means +3000 for the Leader once per turn, on attack or defense.',
      'The 10-cost Rocks.D.Xebec plays up to two Rocks Pirates cards from your hand with a total cost of up to 9. After that, the 0-cost events protect your lead.',
    ],
    keys: [
      ['OP17-118', 'Up to three Characters in a single turn. In hand, he is worth a 2000 counter if none of your Characters has a counter.'],
      ['OP17-040', '8000 power for 6 DON!!, draws 1 and powers up the Leader.'],
      ['OP17-044', 'While rested, forces the opponent to attack only him: protects your Leader and field.'],
      ['OP17-055', 'A 0-cost event: +2000 on defense or, for 1 DON!!, an unblockable Rocks on your turn.'],
    ],
    care: ['Few cards have a printed counter: your defense is the 0-cost events. Keep one or two.', 'For the Leader, trash a duplicate or a card that is too expensive right now, never the event you will need on defense.'],
    why: {
      hand: 'Swap it. That\'s three 7-cost Shikis and a 6-cost Newgate: before them, only Kaido can enter the field. None of these cards has a counter, so you would take the first attacks with no defense.',
      turn: 'Captain John is a 6000 body and, while he is rested, the opponent can only attack him. Rest John himself to draw 1 and trash 1: the protection is already on. Kyo and Gloriosa also fit, but the Leader stays exposed.',
      win: [
        'You need two hits. Captain John attacks with 6000 and beats the 1000 counter. The Life card is a +3000 event, so all 4 DON!! go to the Leader: 9000 = 5000 + 1000 + 3000.',
        'Gloriosa puts Yamato, a blocker, at the bottom of the deck. Newgate hits with 8000. With 1 DON!! and Newgate\'s effect (trash 1 card: the Leader gains +3000), the Leader reaches 9000 and gets past the 2000 counter of the Life card.',
      ],
    },
  },
  'OP18-021': {
    style: 'Stages', hard: 2,
    idea: 'Once per turn, the Leader returns 1 DON!! and plays a Stage with a cost of up to 5 from your hand. The Stages in this deck draw 1 card and give the DON!! back when played, so the trade is almost free. And each Stage in your hand is worth a 3000 counter.',
    plan: [
      'Iceburg finds up to two Stages or Water Seven cards. Use the Leader from the first turn you have a Stage in hand.',
      'The 6-cost Franky plays another Character or Stage from your hand and, with a 5-cost Stage on the field, rests an opposing Character.',
      'The 6-cost Monkey.D.Luffy has [Rush] when the opponent has 5 or more DON!!, and can return 2 active DON!! to attack again.',
    ],
    keys: [
      ['OP18-034', 'Two cards for 6 DON!!, and he clears the way for your attacks.'],
      ['EB02-061', 'Attacks on the turn he is played and can attack twice, at the cost of taking 1 Life into your hand.'],
      ['OP18-076', 'On defense, rest the Stage: +1000 to the Leader and up to two Characters.'],
      ['OP18-027', '6000 power that sets 2 DON!! active: in practice it costs 3.'],
    ],
    care: ['You can only have one Stage on the field: use the current one\'s effect before replacing it.', 'Don\'t play every Stage: in hand, each one stops a 7000 attack on the Leader.'],
    why: {
      hand: 'Keep it. Iceburg looks for two cards on the second turn, and the Leader plays one of these Stages per turn returning only 1 DON!!. While they wait in your hand, each Stage is worth 3000 of counter.',
      turn: 'Use the Leader before spending DON!!: for 1 returned DON!! he plays a 5-cost Stage from your hand, which draws 1 card and puts 1 DON!! back rested. You still have 6 active DON!!, enough to play the 6-cost Luffy or Franky in the same turn.',
      win: [
        'One hit is enough. Zoro & Sogeking with 6000 forces the opponent to spend at least 2000 of counter. The Leader with all 4 DON!! reaches 9000, and what is left in their hand only adds up to 4000.',
        'You need two hits. Zoro & Sogeking with 1 DON!! reaches 7000 and beats the 2000 counter. The Life card is another 2000 counter: the Leader needs the other 4 DON!!, 9000 = 5000 + 2000 + 2000.',
      ],
    },
  },
  'ST10-002': {
    style: 'Extra turn', hard: 3,
    idea: 'The Leader has 6000 power and only 3 Life. It gains 1 active DON!! if you have 0 or at least 8 on the field: it reaches 10 DON!! first and recovers quickly after spending everything on the extra turn.',
    plan: [
      'Ramp: Yamato, Bon Kurei and Zoro-Juurou add extra DON!! while the Namis look for pieces.',
      'With 8 or more DON!!, use the Leader at the start of every turn. Zoro and Gol.D.Roger give the Leader +2000 on defense too.',
      'The 10-cost Monkey.D.Luffy returns 10 DON!! and gives you an extra turn. With 0 DON!!, the Leader adds 1 active, and with it Nico Robin draws 3 and gives back 4 more.',
    ],
    keys: [
      ['OP05-119', 'The deck\'s plan: 12000 power and one more turn.'],
      ['EB05-033', 'After the extra turn, she rebuilds your hand and DON!!. Before that, she is a 2000 counter.'],
      ['EB04-007', '9000 power and +2000 to the Leader until the end of the opponent\'s turn.'],
      ['OP17-074', 'A Blocker that ramps 1 DON!!.'],
    ],
    care: ['The 10-cost Luffy sends your other Characters to the bottom of the deck: attack with them first.', 'The Leader\'s effect is once per turn: on the Luffy turn, use it only after returning the 10 DON!!.'],
    why: {
      hand: 'Swap it. Only Nico Robin can be played before the 7 DON!! turn, and she is also the only counter. The other four are late-game cards: one is enough, four of them clog your hand.',
      turn: 'The Leader has to come first: with 8 or more DON!! on the field he adds 1 active DON!!, taking you from 9 to 10. That pays for the 10-cost Luffy, who returns the 10 DON!! and gives you another turn. Playing Roger or attacking first gets in the way of that.',
      win: [
        'You have two 6000 attacks against one blocker and one 1000 counter. All 5 DON!! go to Yamato, who has 1000 power, and the Leader already attacks with 6000 alone. They can only stop one.',
        'Zoro at 9000 already beats the 4000 of counter in hand, so he needs no DON!!. The Leader takes all 4 and reaches 10000, which beats the 4000 in hand plus the 1000 of the Life card.',
      ],
    },
  },
  'OP14-001': {
    style: 'Swapping power', hard: 3,
    idea: 'Once per turn, the Leader swaps the base power of two Supernovas or Heart Pirates Characters. A big one that has already attacked or was just played lends its power to a small one, which becomes an attacker.',
    plan: [
      'Put cheap Supernovas on the field: the 1-cost Luffy, Basil Hawkins and Urouge. They are the ones that receive the power.',
      'The 5-cost Jewelry Bonney is the best midgame play: 7000 power, draws 2 and plays up to two Characters with 2000 power or less.',
      'Trafalgar Law and Zoro have [Rush]. Attack with the big one, swap the power and attack again with the small one.',
    ],
    keys: [
      ['EB05-001', 'Draws 2, fills the field and serves as a source of power for the swap.'],
      ['OP14-004', 'With 5000 or more he gains [Rush]: play him, give him the power in the swap and attack.'],
      ['OP14-002', 'With 5000 or more, when attacking he draws 1 and K.O.\'s a Character with 3000 base power or less.'],
      ['OP14-009', '10000 with [Rush]. On defense, trash 2 to lend his power to the Leader.'],
    ],
    care: ['The swap only lasts this turn and changes base power: DON!! and bonuses stay with whoever had them.', 'Lucky.Roux, Koby and Edward.Newgate are neither Supernovas nor Heart Pirates: they can\'t be part of the Leader\'s swap.'],
    why: {
      hand: 'Swap it. Luffy looks for a piece and Koby is a counter, but the other three cost 9 and 10 and sit there for almost the whole match. Law\'s plan needs small Characters and the 5-cost Jewelry Bonney.',
      turn: 'Attack with Bonney first, using her 7000. Once she is rested, use the Leader to swap her base power with a small Supernova, like Urouge: that makes two 7000 attacks, and Urouge also draws 1 when attacking. Swapping earlier wastes Bonney\'s attack.',
      win: [
        'You have two 6000 attacks against one blocker and one 1000 counter: 4 DON!! on Hawkins and 1 on the Leader. They can only stop one. You don\'t even need the Leader\'s effect here.',
        'You need two hits out of three attacks, and they have one blocker. Lucky.Roux and Koby with 3 DON!! each reach 5000. The Leader with 1 DON!! attacks last with 6000, because the Life card is a 1000 counter.',
      ],
    },
  },
  'EB05-010': {
    style: 'Life and double attacks', hard: 2,
    idea: 'Once per turn, the Leader sets a Character with the Wisdom attribute and 6000 power or less as active again: it attacks twice, or attacks and stays standing. And when one of them without [Blocker] is K.O.\'d, you gain 1 Life (once per turn).',
    plan: [
      'Atlas and Lilith look for pieces. The 3-cost Charlotte Pudding trades a card with a [Trigger] for 3.',
      'The 6-cost Nico Robin plays another Wisdom Character with a cost of up to 5 from your hand: with Nami, that\'s two 6000 bodies and 1 Life.',
      'Attack with a 6000 Character, set it active with the Leader and attack again. The 10-cost Shanks rests all opposing Characters and attacks the same turn.',
    ],
    keys: [
      ['EB05-016', 'Two Characters for 6 DON!!. The best midgame turn.'],
      ['EB05-055', '6000 power and 1 Life. She has Wisdom, so the Leader can set her active.'],
      ['EB05-052', 'Can go to the trash instead of you taking the damage.'],
      ['OP17-022', '[Rush] with 12000, and no Blocker left standing.'],
    ],
    care: ['The Leader only works on Wisdom Characters with up to 6000 power: giving DON!! first goes over the limit. Attack, set active, and only then give the DON!!.', 'Trafalgar Law, Shanks and Sweet 3 Generals don\'t have Wisdom.'],
    why: {
      hand: 'Swap it. Olvia and Nojiko have no power, and the two Shanks only come down with 10 DON!!. You\'re missing Charlotte Pudding, who draws cards, and the 6-cost Nico Robin, who puts two bodies on the field.',
      turn: 'The 6-cost Nico Robin, played on your turn, brings another Wisdom Character with a cost of up to 5 from your hand for free: Pudding. And Pudding, when played, can still turn a card with a [Trigger] into 3 new ones. You get both plays for the price of one.',
      win: [
        'The Leader\'s effect lets Lilith attack twice. Lilith and the Leader hit for 5000 each: they only have one 1000 counter to stop one of them. Then set Lilith as active and give her the 2 remaining DON!!: 7000 beats the 2000 of the Life card.',
        'You have four attacks, because the Leader sets Olvia as active again, and three must land. The Stage in Franky\'s hand is a 3000 counter and stops one of them. Save 1 DON!! for Olvia\'s second attack: 6000 beats the 1000 of the Life card.',
      ],
    },
  },
  'OP18-022': {
    style: 'Multiple Leader attacks', hard: 3,
    idea: 'With 3 DON!! on the Leader, it can become active again when it attacks and attack once more. The price: it doesn\'t refresh in your next Refresh Phase. The deck is built to pay that price, with cards that set the Leader active.',
    plan: [
      'Find Gonbe and Chimney with Nami and the Shoot Down That Flag event. Together, they rest to set the Leader active for one more attack.',
      'The 4-cost Nico Robin sets a Water Seven card and 1 DON!! active at the end of your turn. The Leader is Water Seven: she leaves it standing for defense and for attacking next turn.',
      'Put it all in one turn: the Leader with 3 DON!! attacks, becomes active, attacks again, Chimney sets it active and it attacks a third time.',
    ],
    keys: [
      ['OP18-028', 'With Gonbe on the field, one more Leader attack.'],
      ['OP18-025', 'Half of the combo. If rested at the end of your turn, sets the Leader active.'],
      ['OP18-031', 'Sets the Leader and 1 DON!! active at the end of every turn of yours.'],
      ['OP18-036', 'Goes to the trash at the end of your turn: draws 1 and sets the Leader active. In hand, it\'s a 2000 counter.'],
    ],
    care: ['Only use the Leader\'s effect if you will win or can set it active at the end of the turn. Otherwise it spends your next turn rested.', 'The DON!! bonus only counts on your turn: on defense, rely on counters.'],
    why: {
      hand: 'Swap it. That\'s four events and a Luffy with no power: nobody to attack or defend. The deck wins with a field of Nami, Nico Robin and Zoro & Sogeking, and the events come later.',
      turn: 'Nico Robin is the biggest body you can play and, at the end of your turn, she sets 1 Water Seven card and 1 DON!! as active. Your Leader is Water Seven: attack with him and he becomes active again for defense. Gonbe and Sanji alone don\'t change the field.',
      win: [
        'The Leader attacks, and they block or lose their Life card. Chimney sets the Leader as active. With 3 DON!!, he reaches 8000 and his own effect sets him as active once more: the two final attacks beat the 2000 of counter they may have.',
        'You need three hits, with no blocker on the other side. Zoro & Sogeking with 1 DON!! attacks with 7000 and the Leader with 3 attacks with 8000. The Leader\'s effect sets him as active, and the last DON!! makes 9000: it beats the 2000 in hand plus both Life cards.',
      ],
    },
  },
  'OP13-004': {
    style: 'High-cost Characters', hard: 1,
    idea: 'With 1 DON!! on the Leader and a Character with a cost of 8 or more on the field, your Leader and all your Characters gain +1000. Jaguar.D.Saul, Ripley and Loki gain +12 cost on their own: just one of them turns everything on.',
    plan: [
      'Usopp and Sanji set up your hand and trash. With 4 or 5 Life the Leader has only 4000 power: don\'t panic about losing the first or second Life.',
      'On your 4 DON!! turn, play Jaguar.D.Saul or Ripley. With a cost of 12 on the field, your 2-cost Characters gain +3000 and become 5000 attackers.',
      'The 8-cost Monkey.D.Luffy enters with [Rush] and brings a small one from the trash. With 1 DON!! on the Leader, the whole field goes up another 1000.',
    ],
    keys: [
      ['OP17-089', 'For 4 DON!!, turns on the whole field and also looks for an Elbaph card.'],
      ['EB05-047', 'Turns on the field and, by trashing 1, brings back a 2-cost from the trash. In hand, it\'s a 2000 counter.'],
      ['OP17-119', '8000 (11000 on the opponent\'s turn), hard to K.O.'],
      ['OP17-084', 'With a cost of 12 on the field, gives an attacker [Unblockable] this turn.'],
    ],
    care: ['Everything depends on the 12-cost Character. When you can, have two on the field.', 'The Leader\'s bonus needs 1 DON!! on it: give that DON!! before the first attack of the turn.'],
    why: {
      hand: 'Keep it. Saul and Ripley count as cost 16 on the field: with 1 DON!! on the Leader, everyone gains +1000 as early as the 4 DON!! turn. Usopp looks for more Elbaph cards, and Docking Six follows on the turn of 5.',
      turn: 'Docking Six is a 7000 body that also plays a Straw Hat Character with a cost of 2 or less from the trash for free, like Nico Robin or Usopp, who gain +3000 with Saul on the field. That\'s two more attackers for 5 DON!!. Loki costs 6 and comes alone.',
      win: [
        'You need three hits out of four attacks, and they only have one 1000 counter in hand. Saul hits first with 6000. Then 1 DON!! on the Leader gives everyone +1000: Chopper and Brook attack with 5000, and the Leader finishes with 7000, which beats the +2000 of the event in their Life.',
        'With 1 DON!! on the Leader everyone gains +1000 and you have four attacks of 6000 or more. Cabaji stops one with a 2000 counter and Mihawk blocks another. The two that are left are the two you needed.',
      ],
    },
  },
  'OP15-058': {
    style: 'Few DON!!, many cards', hard: 3,
    idea: 'Your DON!! deck has only 6 cards, but from your second turn on the Leader puts up to 5 back on the field each turn: 1 active and 4 rested, which go to a Character. Every DON!! you spend on DON!! −1 comes back next turn.',
    plan: [
      'Use the Leader every single turn from the second one on. By your third turn you are already playing with 6 DON!!.',
      'Spend DON!! freely: Ohm, Satori and Shura draw 1 for DON!! −1, and the 0-cost events draw cards or remove Characters from the field.',
      'The 6-cost Enel is what wins: 10000 power while you have 6 or fewer DON!!, and the opponent\'s effects can\'t remove him from the field.',
    ],
    keys: [
      ['OP15-118', 'Comes down on your third turn. From then on, the Leader\'s rested DON!! go to him.'],
      ['OP15-067', 'A 1-cost with [Rush]: attacks with the DON!! the Leader gives.'],
      ['OP05-077', '−5000 to a Character: clears the way or leaves it weak to an attack.'],
      ['OP15-075', '0-cost removal on your turn, +2000 on defense.'],
    ],
    care: ['Use the DON!! −1 effects before the Leader\'s effect: it only gives back what is in the DON!! deck.', 'The 4 rested DON!! need a Character on the field: play one before using the Leader.'],
    why: {
      hand: 'Swap it. Only Ohm is a Character, and with 2000 power. The events spend DON!! and don\'t hold the field, and the Leader\'s 4 rested DON!! need a Character worth powering up. Look for the 6-cost Enel or Trafalgar Law.',
      turn: 'Use the Leader every turn: he gives back 1 active DON!! and gives up to 4 rested ones to a Character, who attacks much harder. Here you go up to 5 active DON!!, enough to play the 5-cost Senor Pink. Law and Varie spend DON!! before the Leader has done his work.',
      win: [
        'One hit is enough, and they have one blocker and one 2000 counter. You have three 5000 attacks: your Leader, Shura with the 3 rested DON!! the Leader\'s effect gives, and Ohm with the active DON!! you have left. They stop two.',
        'You need two hits. The Leader with 1 DON!! reaches 6000 and beats the 1000 counter. Then use his effect on Shura: 3 rested DON!! plus the 2 active ones make 7000, which beats the 1000 in hand and the 1000 in their Life.',
      ],
    },
  },
  'OP13-001': {
    style: 'Defending with DON!!', hard: 2,
    idea: 'With 1 DON!! on the Leader, when the opponent attacks you can rest active DON!!: each one gives +2000 to the Leader or a Straw Hat Crew Character. It only works with 5 or fewer active DON!!. DON!! left over on your turn become defense.',
    plan: [
      'The 1-cost Namis and Thousand Sunny look for pieces. From the first turns, leave 1 DON!! on the Leader and 1 or 2 active.',
      'The 5-cost Sanji sets 2 DON!! active when played and 1 more at the end of the turn. The 6-cost Franky puts another Character on the field with him.',
      'The 4-cost Nami sets up to 5 DON!! active at the end of the turn, and the 9-cost Luffy sets 3 active right away: you play expensive cards and still defend with everything.',
    ],
    keys: [
      ['OP13-027', '7000 power that in practice costs 2 and leaves your defense ready.'],
      ['OP14-031', 'Rests two opposing Characters and gives back up to 5 DON!! for defense.'],
      ['OP18-118', 'The endgame: 10000 power, with 3 active DON!! back.'],
      ['OP05-038', '+4000 and, by trashing 1, sets up to 3 DON!! active, which become more defense in the same turn.'],
    ],
    care: ['Without a DON!! given to the Leader there is no defense: set that one aside first each turn.', 'With 6 or more active DON!! the effect doesn\'t work. Late in the game, spend until you have 5 left.'],
    why: {
      hand: 'Keep it. Thousand Sunny looks for a piece on the first turn, Nico Robin comes down with 4 DON!! and the two 5-cost Sanjis give DON!! back for the Leader\'s defense. One 9-cost Luffy is all the late game you need.',
      turn: 'Franky plays the 5-cost Sanji from your hand for free. Sanji sets 2 DON!! as active when he enters and 1 more at the end of the turn: that\'s two 7000 bodies plus active DON!! for the Leader\'s effect. Give 1 of them to the Leader, or the defense won\'t turn on. Playing Sanji or Brook directly gives you only half of that.',
      win: [
        'You need two hits out of three attacks, against one blocker. Nami with 3 DON!! reaches 5000, and Sanji already has 7000. The Leader with 1 DON!! goes last with 6000, because the Life card is a 1000 counter.',
        'You need three hits, and they have no counter in hand: only the cards they take from their Life. Attack from smallest to biggest: Sanji 5000, Leader 6000 (beats 1000) and Franky 8000 (beats 1000 + 2000).',
      ],
    },
  },
  'OP18-041': {
    style: 'Trades in your favor', hard: 1,
    idea: 'When one of your Baroque Works Characters with 3000 base power or more is K.O.\'d, you draw 1 card and the opponent trashes 1. Trading Character for Character always puts you ahead, so attack without fear.',
    plan: [
      'Play cheap 3000 bodies and attack. They don\'t have [Blocker]: they are there to apply pressure and earn cards when they fall.',
      'The 5- and 6-cost Characters bring another one from your hand: Mr.5 plays one with a cost of up to 3, Mr.1 & Miss Doublefinger plays one with a cost of up to 5 and has [Rush].',
      'Mr.0 & Ms. All Sunday draws 2 and gives up to 2 rested DON!! to the Leader and to each Character: the whole field hits harder that same turn.',
    ],
    keys: [
      ['OP18-048', '[Rush] and another body with a cost of up to 5.'],
      ['OP18-050', 'A 6000 Blocker that stops a Character with a cost of up to 7 from attacking.'],
      ['OP18-046', 'Draws 2 and powers up the whole field. On defense, sets the Leader to 7000.'],
      ['OP18-054', 'Protects your Baroque Works from effects by trashing 1. In hand, it\'s a 2000 counter.'],
    ],
    care: ['The effect only counts K.O.s. Returning to hand, going to the bottom of the deck or being trashed by an effect doesn\'t count.', 'Characters with less than 3000 base power, like the 1-cost Mr.3, don\'t trigger the Leader.'],
    why: {
      hand: 'Keep it. There is a play for almost every turn: Mr.4 on 2, Mr.3 on 4, Goldenweek or Mr.2 on 5 and Mr.0 & Ms. All Sunday on 9. Four of the five cards also work as counters.',
      turn: 'Mr.2 uses the turn\'s 5 DON!!, leaves a 6000 body and looks at 5 cards to take another Baroque Works card. The rested DON!! he gives also makes the Leader\'s attack bigger. The other options leave bodies that fall to any attack.',
      win: [
        'One hit out of three is enough. Mr.1 with 3 DON!!, Mr.2 and the Leader with 1 all attack with 6000. To stop a 6000 attack they need two 1000 counters, and they have three: they defend one, block another, and the third lands.',
        'Mr.2 with 1 DON!! attacks with 7000. If they block, the Leader with 3 DON!! reaches 8000 and beats the 3000 of counter. If they spend the counters on Mr.2, split: Mr.3 with 3 DON!! and the Leader attack with 5000 each, and the blocker only stops one.',
      ],
    },
  },
  'OP18-001': {
    style: 'Fast attack', hard: 1,
    idea: 'Your Characters that are both Animal and Alabasta have [Rush] and +1000 power. Each one you play attacks right away. And once per turn, when one of your Alabasta Characters is K.O.\'d, you draw 1.',
    plan: [
      'The 1-cost Vivi looks for pieces. On your 3 DON!! turn, Karoo already comes in attacking with 5000.',
      'Every turn, play an Animal with [Rush] and attack the Leader. The 2-cost Vivi gives them all another +1000.',
      'Pell and Chaka also have [Rush] and draw 2 by trashing a small Character: your hand doesn\'t run out and the attacks don\'t stop.',
    ],
    keys: [
      ['OP18-004', 'Gains [Banish] at 6000 and [Unblockable] at 7000. With the 2-cost Vivi and 1 DON!!, it can\'t be blocked.'],
      ['OP18-011', '+1000 to all Animals and, on the opponent\'s turn, a 6000 Blocker.'],
      ['EB02-001', '8000 with [Rush] for 5 DON!!.'],
      ['OP18-009', 'With 9 DON!!, goes to the trash and brings a Karoo from your hand: one more attack.'],
    ],
    care: ['Vivi, Igaram, Pell and Chaka are not Animals: they don\'t get the Leader\'s bonus.', 'Don\'t hold Characters back for later: in this deck, a turn without a new attacker is a wasted turn.'],
    why: {
      hand: 'Swap it. All five cards cost 5: you would spend four turns just watching. The deck is fast and wants to start with the 1 or 2-cost Vivi and Igaram, so the Super Spot-Billed Duck Troops already attack with 6000 or more on the 4 DON!! turn.',
      turn: 'Miss Buckingham Stussy is rested with 5000, and Accelegator already attacks with 7000 thanks to the Leader. Attacking costs no DON!!: you remove a Character from the field and can still play Chaka or another animal, which enter ready to attack.',
      win: [
        'You have two 6000 attacks against one blocker and one 1000 counter. The Leader uses 1 DON!!. The 3-cost Karoo enters with [Rush] and +1000 from your Leader, and 1 more DON!! completes the 6000.',
        'You need two hits out of four attacks. Each Stage in Franky\'s hand is a 3000 counter: they have one, and the Life card is another. Vivi and the Leader with 5000 use up the defenses, and Karoo and Chopper with 8000 get through even over a Stage.',
      ],
    },
  },
  'OP17-058': {
    style: 'Control with DON!!', hard: 2,
    idea: 'Once per turn, on your attack or the opponent\'s, the Leader returns 1 DON!! and gives −2000 to an opposing Character. A 7000 attacker becomes 5000, and a rested Character becomes easy to K.O. The deck ramps DON!! to pay for it.',
    plan: [
      'Ramp: the 1-cost Queen, Yamato and Basil Hawkins. The goal is to reach the 9- and 10-cost Characters first.',
      'The 6-cost King is the engine: 2 DON!! per turn (only one King on the field). With him, the Leader\'s effect is free.',
      'Play one big Character per turn: Lead Performers gives 1 Life, Queen holds back two attackers, and Kaido blocks and recovers DON!!.',
    ],
    keys: [
      ['EB04-031', 'Gives 2 DON!! every turn and doesn\'t fall easily: returns 1 DON!! instead of being K.O.\'d.'],
      ['OP17-061', '11000 power and 1 Life. Later it can go to the trash and bring King or Queen from your hand.'],
      ['OP17-062', 'A 12000 Blocker. On your turn, the DON!! you return comes back active, plus one more.'],
      ['OP17-065', '[Banish] with 10000 power, and locks two Characters with a cost of up to 5.'],
    ],
    care: ['On defense, the −2000 is for attacking Characters. It does nothing against the opponent\'s Leader.', 'The first turns are slow: keep Black Maria and Basil Hawkins as counters if your Life gets low.'],
    why: {
      hand: 'Keep it. Yamato blocks and adds 1 DON!! as early as the turn of 3, and King adds 2 more on the turn of 6. With that head start, the 7-cost Kaido and the Lead Performers come down ahead of schedule.',
      turn: 'For 1 DON!!, Black Maria looks at 3 cards, takes an Animal Kingdom card and still leaves a body on the field. The 3 DON!! left pay for Basil Hawkins afterwards, once you know which card you can trash. The event looks at more cards, but leaves nobody on the field.',
      win: [
        'They have no blocker and no Life: one hit is enough. The two Kobys add up to 4000 of counter, so all 4 DON!! go to the Leader: 9000 = 5000 + 4000. Sharing with Black Maria would leave both attacks weak.',
        'You need two 9000 attacks, against one blocker and 4000 of counter, and you\'re 1 DON!! short. King with 2 DON!! attacks first. Then his effect adds 1 active DON!!, and the Leader takes 4.',
      ],
    },
  },
  'ST30-001': {
    style: 'Attacking with [Rush]', hard: 1,
    idea: 'Your Leader already attacks with 6000: every attack of its demands a counter. On the opponent\'s turn, your Monkey.D.Luffy and Portgas.D.Ace gain +3000: a 6000 Luffy defends with 9000 and is almost never K.O.\'d after attacking.',
    plan: [
      'Nami, Bonney and Thousand Sunny look for the Luffys. The Leader attacks from the first turn allowed.',
      'With 5 DON!!, the 4-cost Luffy enters with [Rush] by paying 1 more, or Sanji draws 1 and puts a Luffy on the field with him.',
      'Attack with everything: the 4-cost Luffy rests a Blocker when attacking, and the 5-cost one passes 1 rested DON!! to another attacker.',
    ],
    keys: [
      ['ST30-012', '[Rush] for 5 DON!! in total, and gets a Blocker out of the way.'],
      ['ST21-014', 'A 6000 with [Rush] that gives 1 DON!! on every attack.'],
      ['ST31-001', 'Draws 1 and plays a Straw Hat Crew Character with a cost of up to 5: two bodies for 5 DON!!.'],
      ['OP12-037', 'On offense, rests two Characters. On defense, +3000 to the Leader.'],
    ],
    care: ['Don\'t put Characters with 7000 base power or more in the deck: with one on the field, the Leader loses 2000.', 'Your Luffys can stay rested without fear, but Sanji and the Namis can\'t: only Luffy and Ace get the +3000.'],
    why: {
      hand: 'Swap it. Four of the five cards only support an attack or a defense, and each Bad Manners asks for 1 more card. Sanji alone, on the 5 DON!! turn, is not enough: you\'re missing the 4-cost Luffys.',
      turn: 'The 4000 power Luffy reveals the 2 events in your hand and plays a red Character with up to 3000 power for free: Sanji. Sanji draws 1 and plays another Straw Hat with a cost of up to 5, the other Luffy. Three bodies for 4 DON!!, with 3 DON!! left.',
      win: [
        'The Leader attacks with 6000. They have no counter and no Life, so they must use the blocker. Now play the 4-cost Luffy and rest the last DON!! to give him [Rush]: nobody is left to defend.',
        'You need two hits. Demon Aura (1 DON!! plus 3 rested) rests the blocker Trafalgar Law. Luffy attacks with 6000 and, when attacking, gives 1 rested DON!! to the Leader: 7000 beats the 1000 in hand and the 1000 in their Life.',
      ],
    },
  },
  'OP17-020': {
    style: 'Locking the field', hard: 2,
    idea: 'Once per turn, by resting 1 DON!! or trashing 1 card, the Leader stops a rested opposing Character from becoming active next turn. Rest their best one, lock it, and it misses the whole next turn: it can\'t attack or block.',
    plan: [
      'Limejuice and the search event find your pieces. Lock whoever attacked you early on: it is already rested.',
      'Yasopp rests a Character with a cost of up to 8 and draws 1; the Leader locks that same target. Benn.Beckman rests two and can also attack Characters when played.',
      'The 10-cost Shanks sets 2 DON!! active, rests all opposing Characters and attacks right away, with no Blocker standing.',
    ],
    keys: [
      ['OP17-031', '6000 power, draws 1 and sets up the Leader\'s target.'],
      ['OP17-027', 'Rests two and attacks one of them the same turn, with 9000.'],
      ['OP17-022', 'The deck\'s finishing blow.'],
      ['OP17-036', 'With 7 DON!!, rests one and K.O.\'s up to two rested Characters with a cost of up to 6. On defense, +4000 to the Leader.'],
    ],
    care: ['The Leader\'s target must already be rested: rest it with a Character first, then lock it.', 'Locking a rested Blocker is just as good as locking an attacker.'],
    why: {
      hand: 'Swap it. Only Limejuice can enter the field before the 9 DON!! turn. Two 9-cost Luffys and a 10-cost Shanks clog your hand. The deck needs Hongo, Lucky.Roux and Yasopp to reach the late game alive.',
      turn: 'Beckman draws 1, rests the opponent\'s 2 Characters and attacks one of them on the turn he enters, with 9000 power. Only after that is the Leader\'s effect useful: right now nobody on the other side is rested, so it would have no target.',
      win: [
        'Start with Hongo at 6000. If they block, the Leader with 2 DON!! reaches 7000 and beats the 2000 of counter. If they spend both counters, you have two 5000 attacks left, the Leader and Limejuice with 3 DON!!, against one blocker.',
        'You need two hits, and their Leader has 6000. Oden with 2 DON!! reaches 8000 and beats the 2000 of counter in hand. The Leader takes 4 DON!! and reaches 9000, which also beats the 1000 of the Life card.',
      ],
    },
  },
  'OP09-081': {
    style: 'Negating effects', hard: 3,
    idea: 'Your [On Play] effects don\'t work, but the deck was built not to depend on them. In return, by trashing 1 card, the Leader turns off the opponent\'s [On Play] effects until the end of their next turn. Use it right before their big turn.',
    plan: [
      'Laffitte, Fullalead and My Era...Begins!! look for pieces and fill the trash.',
      'The 5-cost Catarina Devon chooses each turn: [Double Attack], [Banish] or [Blocker]. Jesus Burgess grows with the trash.',
      'Negate [On Play] effects on the turn the opponent would play their key card. The 10-cost Teach finishes: he blocks and, on the turn he is played, also negates their Leader and one Character.',
    ],
    keys: [
      ['OP09-093', 'His effect is [Activate: Main], not [On Play]: it works with this Leader.'],
      ['OP09-084', 'Applies pressure or defends, depending on the turn.'],
      ['OP09-086', '+1000 for every 4 cards in your trash, and effects can\'t K.O. him.'],
      ['ST27-003', 'A Blocker that, when K.O.\'d, brings another Blackbeard Pirates Character from the trash.'],
    ],
    care: ['Before adding a card to this deck, check whether its effect is [On Play]: here it enters without it.', 'Caribou is the good case: his [On Play] would make you trash 2, and here it doesn\'t happen.', 'Don\'t spend a card negating on a safe turn: against decks that don\'t rely on [On Play], attack.'],
    why: {
      hand: 'Keep it. With this Leader your On Play effects don\'t work, so Caribou blocks without trashing 2 cards. Yamato, Black Hole and Catarina Devon cover the turns of 4 and 5, and the 10-cost Teach is your finisher.',
      turn: 'Catarina Devon has 6000 power and gains [Double Attack], [Banish] or [Blocker] until the end of the opponent\'s next turn: she attacks when you need it and defends when they come. Kuzan is a smaller body. The Leader\'s effect costs 1 card and puts nobody on the field.',
      win: [
        'Their Leader has 6000 and there is no blocker: you need two hits. With 2 DON!! on Kuzan and 3 on your Leader, both attack with 8000, which beats 6000 + the 2000 of counter in hand. The Life card has no counter.',
        'You need two hits, and they have one 1000 counter. Stronger has no power, so it takes 6 DON!! and reaches 6000. The Leader with 1 DON!! also makes 6000. Both get through.',
      ],
    },
  },
  'ST38-001': {
    style: 'K.O.\'ing your own', hard: 2,
    idea: 'The Leader K.O.\'s one of your Baroque Works Characters with a base cost of 3 or more and draws 1 card. Your Characters do more when they fall: Mr.2 and Crocodile bring another one to the field. Each K.O. trades a used body for a new one and a card.',
    plan: [
      'Miss.Valentine and Disappointed? look for pieces and send the rest to the trash, where they come back from.',
      'Attack with the 4-cost Mr.2, then K.O. him with the Leader: you draw 1 and play a Baroque Works Character with a cost of up to 5 from your hand or trash.',
      'The 7-cost Crocodile brings back a body from the trash or K.O.\'s one with a cost of up to 5, both when played and when he falls. The 8-cost one holds back an attacker and returns from the trash.',
    ],
    keys: [
      ['OP14-091', 'The Leader\'s favorite target: he leaves, draws 1 and puts another in his place.'],
      ['ST38-008', 'His effect happens twice, when played and when K.O.\'d.'],
      ['OP14-120', 'Holds back a Character with a cost of up to 9 and, if K.O.\'d, returns by trashing 1.'],
      ['EB01-027', 'Draws 2, trashes 1 and grows with the events in your trash.'],
    ],
    care: ['Attack first, K.O. later: the rested Character has already done its job.', 'The 2-cost Zoro, Shirahoshi and Miss.Valentine can\'t be K.O.\'d by the Leader. The 4-cost Mr.3 can, and he already turns into 2 cards on his own if he goes to the trash.'],
    why: {
      hand: 'Keep it. Disappointed? looks for a Baroque Works card on the first turn, Zoro comes down on the second and Mr.2, when K.O.\'d, brings another Character. The 7-cost Crocodile is your late-game piece. This hand has a play on almost every turn.',
      turn: 'With 2 Life, you need to survive the next turn. Goldenweek is a 6000 blocker and also keeps a Character with a cost of 7 or less from attacking: choose Saint Killingham. Mr.1 draws cards, but doesn\'t stop any attack.',
      win: [
        'You have two attacks against one blocker and one 1000 counter. Zoro with 4 DON!! and the Leader with 1 both reach 6000: they stop one, and the other lands.',
        'You need two hits, and they have no counter in hand. Zoro needs exactly 3 DON!! to match their Leader\'s 5000. The last DON!! goes to your Leader: 6000 beats the 1000 counter they take from their Life.',
      ],
    },
  },
  'OP14-041': {
    style: 'Characters from Life', hard: 2,
    idea: 'Almost every Kuja in this deck has the [Trigger] "play this card". On the opponent\'s turn, each Character you play draws 1. With 1 DON!! on the Leader, when one of your Kuja or Amazon Lily Characters with 5000 base power or more is K.O.\'d, the opponent loses 1 Life (once per turn).',
    plan: [
      'Let the first attacks through: Life becomes field and cards. Charlotte Pudding trades a card with a [Trigger] for 3.',
      'Attack with the 5000 Kuja and leave 1 DON!! on the Leader when you end your turn: K.O.\'ing them now costs the opponent 1 Life.',
      'The 9-cost Boa Hancock gives you 1 Life and takes 1 of theirs. Perfume Femur prevents blocking on the final attack.',
    ],
    keys: [
      ['OP14-112', '10000 power and a 2-Life swing.'],
      ['OP16-113', 'Goes straight from Life to the field and becomes a Blocker with 2 or less Life.'],
      ['EB04-058', 'A 6000 Blocker that gives back 1 Life when you have 2 or less.'],
      ['OP07-057', '+2000, and the target can\'t be blocked this turn.'],
    ],
    care: ['The Life taken by the Leader goes to the opponent\'s hand: they are closer to losing, but with more counter.', 'Don\'t spend counters to protect your first Life cards: they are your best resource.'],
    why: {
      hand: 'Swap it. The two Gecko Morias cost 8 and sit in your hand until the late game. That leaves Pudding and Marigold, too little for the first turns. Look for Boa Hancock, Zoro or Rayleigh.',
      turn: 'Pudding turns a card with a [Trigger] into 3 new ones and still leaves 4 DON!! to play Zoro or Hancock afterwards, with more options. Hancock does nothing right now: her effect needs 9 cards in the opponent\'s hand, and they have 7.',
      win: [
        'You have three attacks against one blocker, and two must land. Both Gorgon Sisters hit with 5000. The Life card is a 2000 counter: save 2 DON!! so the Leader attacks last with 7000.',
        'One hit is enough, and they have no blocker. Put all 4 DON!! on Zoro: 10000 forces the opponent to spend their whole hand to defend. Then the Leader attacks with 5000 with nobody to stop him.',
      ],
    },
  },
} as Record<string, Lesson>
