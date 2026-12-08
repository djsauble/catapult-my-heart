// Words that are not rules: what the screen says when you may not do a thing, what the little
// people shout, what pops up when something happens, and every word on the menus. Rules and
// their names live in src/sim/config.js. Short sentences. Oxford commas. Nobody dies in here:
// they go home for a snack.
//
// What is in here:
//   refusal(reason, info)   REFUSALS   the line for a command the rules said no to
//   bark(kind, faction, n)  BARKS, FACTION_BARKS   what units shout, in speech bubbles
//   toast(kind, info)       TOASTS     short news for one player
//   floater(kind, n)        FLOATERS   words that float up over the map
//   HAZARDS                 each map's terrain effect: its name on the map cards, and its first toast
//   TITLE, TEASE, PREMISE   the name of the game, and why anyone is fighting
//   TIPS, tip(n)            short lessons for the title page
//   MODE_WORDS              '2v2' and friends, in words
//   SEAT_ROLES              who each seat is on the maps where that matters ('The castle')
//   CONTROLS                the rows of the controls table, in a child's words
//   LOBBY                   the title page's own words
//   PAUSE                   the pause card's words
//   ENDINGS, AWARDS         the last screen: who won, how, and silly prizes
//   CREDITS                 the songs, with a dry line each
//   listOf(names)           'Blue, Red, and Gold'

import { FACTIONS, PARTIES, RULES } from './sim/config.js';
import { MAPS } from './sim/maps.js';
import { TRACKS, TRACK_ORDER } from './audio/songs.js';

const pickFrom = (list, n) => list[Math.floor((((n % 1) + 1) % 1) * list.length) % list.length];
// A map's name, from the map itself, so the words follow a renamed map.
const mapName = (id) => (MAPS[id] ? MAPS[id].name : 'one of the maps');

// 'Blue', 'Blue and Red', 'Blue, Red, and Gold'. Oxford comma, always.
export function listOf(names) {
  const list = names.filter(Boolean);
  if (list.length <= 1) return list[0] || '';
  if (list.length === 2) return `${list[0]} and ${list[1]}`;
  return `${list.slice(0, -1).join(', ')}, and ${list[list.length - 1]}`;
}

// ------------------------------------------------------------------------------------------------
// Refusals
// ------------------------------------------------------------------------------------------------

// What to say when a command is refused. Each takes { faction, party, key } and gives one line.
// faction is a faction id, party is 0, 1, or 2, and key is the unit or building asked for.
// partyLabel, if given, is what the player's pad calls that party ('Circle' on a PlayStation pad).
export const REFUSALS = {
  phase: () => 'Not now. Everyone is picking a card.',
  dead: () => 'You are out of this one. Cheer loudly.',
  locked: ({ faction, key } = {}) => `${nameOf(faction, key) || 'That'} is still locked. Look for it on a card.`,
  gold: ({ faction } = {}) => `Not enough ${moneyOf(faction)}.`,
  spot: () => 'That spot is not yours.',
  pop: () => 'No room for more. Some cards make room.',
  full: ({ party, partyLabel } = {}) => `Party ${partyLabel || partyName(party)} is full. Send it out.`,
  empty: ({ party, partyLabel } = {}) => (party === null || party === undefined ? 'Nobody to send. Recruit somebody first.' : `Party ${partyLabel || partyName(party)} has nobody in it.`),
  cooldown: () => 'Not ready yet.',
  range: () => 'Too far from your stuff to shout.',
  // Walls: a wall goes around a zone you own, and only one to a zone.
  zone: () => 'You can only wall a zone you own.',
  walled: () => 'That zone has a wall already.',
  // Call to Arms or the Nutria Swarm, pointed inside somebody else's wall.
  wall: () => 'Their wall is in the way. Try outside it.',
  bad: () => 'That did not work.',
};

// The line for a refusal. reason is one of the keys above.
export function refusal(reason, info = {}) {
  const say = REFUSALS[reason] || REFUSALS.bad;
  return say(info);
}

const moneyOf = (faction) => (FACTIONS[faction] ? FACTIONS[faction].currency.name : 'money');
const partyName = (party) => (PARTIES[party] ? PARTIES[party].name : '?');
function nameOf(faction, key) {
  const f = FACTIONS[faction];
  if (!f || !key) return '';
  const thing = f.units[key] || f.buildings[key];
  return thing ? thing.name : '';
}

// ------------------------------------------------------------------------------------------------
// Barks
// ------------------------------------------------------------------------------------------------

// What units shout, in speech bubbles. Any faction may say these.
//   march    setting off down a road
//   fight    swinging at someone
//   hurt     being swung at
//   poof     going home for a snack
//   capture  taking a zone
//   win      the game is won
//   couch    sleeping on a friend's couch (their keep fell)
//   idle     standing about
export const BARKS = {
  march: ['Off we go.', 'Left, right, left.', 'Did anyone bring snacks?', 'Are we there yet?', 'I call the front.', 'Watch out for geese.', 'Nobody step on the map.'],
  fight: ['Have at you.', 'Hey.', 'Rude.', 'Take that, politely.', 'My hat.', 'No biting.', 'Sorry. Not sorry.'],
  hurt: ['Ow.', 'I felt that.', 'Mother warned me.', 'Not the face.', 'Oof.'],
  poof: ['Snack time.', 'I am going home.', 'Tell them I was brave. And hungry.', 'Poof.', 'Back after lunch.'],
  capture: ['Ours now.', 'Finders keepers.', 'Nice spot.', 'We live here now.', 'Lovely view.'],
  win: ['We get the concert.', 'Front row seats.', 'Play the hit.', 'Hooray, and so on.', 'Encore. Actually, no.'],
  couch: ['Nice couch.', 'We brought our own pillows.', 'Thanks for having us.', 'Where is the remote?'],
  idle: ['Lovely weather.', 'Is it lunch?', 'I spy a cloud.', 'Hum de hum.', 'Anyone got a deck of cards?'],
  family: ['Everybody out.', 'Grandma first.', 'Mind the gate, Grandma.', 'The whole lot of us.'],
};

// Lines for one faction, said as well as the ones above. A kind that is missing here falls back to BARKS.
export const FACTION_BARKS = {
  elves: {
    march: ['Gracefully, now.', 'Careful of the hair.', 'Single file. Elegantly.', 'We walk softly. We arrive smugly.'],
    fight: ['How uncouth.', 'Have you considered leaving?', 'A thousand pardons. Thwack.', 'On guard, darling.'],
    hurt: ['My cloak.', 'That will leave a mark. On the cloak.', 'How common.'],
    poof: ['I shall return, after tea.', 'Off to the glade.', 'Farewell, briefly.'],
    capture: ['This will do nicely.', 'We shall plant a tree here.', 'Lovely acoustics.'],
    win: ['Naturally.', 'Front row, by the Moonwell.', 'We knew all along.'],
    couch: ['Your couch is adequate.', 'Have you a softer cushion?', 'We will dust.'],
    idle: ['The leaves are lovely today.', 'Is my hair right?', 'Hmm, hmm, hmm.'],
  },
  dwarves: {
    march: ['Short legs, long road.', 'Beards forward.', 'Are we there? We are not.', 'Watch the beard.'],
    fight: ['For the Hall.', 'Axe first, questions later.', 'Hold still, please. I am aiming.', 'Clang.'],
    hurt: ['Only a flesh beard.', 'Grumble.', 'I have had worse. At breakfast.'],
    poof: ['Back to the mine.', 'Save me a pie.', 'Time to sit down.'],
    capture: ['There is gold under here. Probably.', 'Dig here.', 'Mine. As in, a mine.'],
    win: ['Pies for everyone.', 'Someone fetch the big mug.', 'Told you so. Several times.'],
    couch: ['Your couch is too tall.', 'We brought our own stools.', 'Is there a cellar?'],
    idle: ['Polishing the axe.', 'Counting nuggets.', 'Hmph.'],
  },
  men: {
    march: ['Pots on heads.', 'For the Castle, probably.', 'Left, right. Other left.', 'Who has the map?'],
    fight: ['Pitchforks up.', 'In the name of the King, I suppose.', 'Take that. And that.', 'Have at thee.'],
    hurt: ['My pot.', 'Ow, my everything.', 'I need a better hat.'],
    poof: ['Off to the inn.', 'Tell my mom I will be home for supper.', 'Shift is over.'],
    capture: ['Plant the flag.', 'Ours now. It says so on the flag.', 'Somebody write this down.'],
    win: ['Huzzah, and so on.', 'Long live us.', 'Somebody fetch the band.'],
    couch: ['Lovely couch. Is it new?', 'We will be no trouble.', 'Where do the pots go?'],
    idle: ['Lovely day for it.', 'Is it lunch yet?', 'Pot needs a polish.'],
  },
  orcs: {
    march: ['Smash now?', 'Loud is good.', 'Walk walk walk walk.', 'Which way is smashing?'],
    fight: ['Bonk.', 'More bonk.', 'Bonk them gently.', 'Me first.'],
    hurt: ['Ow. Again.', 'Ow. Rude.', 'That one was mine.'],
    poof: ['Snack.', 'Me go home now.', 'Back soon. Louder.'],
    capture: ['Our dirt now.', 'Smells good here.', 'Mine. Ours. Mine.'],
    win: ['Biggest bonk wins.', 'Concert now?', 'We are the loudest.'],
    couch: ['Couch is squishy.', 'We broke it a bit.', 'Sorry about couch.'],
    idle: ['Hungry.', 'Bored. Smash?', 'Picking teeth.'],
  },
  woodland: {
    march: ['Scurry.', 'Tails up.', 'Follow the nose.', 'Is it far? It feels far.'],
    fight: ['Squeak.', 'Nibble them.', 'Prickles out.', 'Have an acorn. Hard.'],
    hurt: ['Eep.', 'My tail.', 'Not the whiskers.'],
    poof: ['Back to the burrow.', 'Nap time.', 'Save me a nut.'],
    capture: ['New nest.', 'Bury the acorns here.', 'Smells like home.'],
    win: ['Nuts for everyone.', 'Big bear hug.', 'Squeak of victory.'],
    couch: ['Can we nest in it?', 'So many crumbs.', 'Cozy.'],
    idle: ['Sniff, sniff.', 'Was that a hawk?', 'Grooming.'],
  },
  elementals: {
    march: ['Rumble.', 'Fizz.', 'Crackle along.', 'Onward. Glowingly.'],
    fight: ['Crackle.', 'Watch the sparks.', 'Feel the heat.', 'Zap.'],
    hurt: ['Chipped.', 'Fizzle.', 'Cracked a bit.'],
    poof: ['Back to the volcano.', 'Back to being a rock.', 'Fizzling out.'],
    capture: ['Warm here now.', 'Plant a rock.', 'Charged up.'],
    win: ['Glowing with pride.', 'Hot stuff.', 'Rock on.'],
    couch: ['Sorry about the scorch mark.', 'Is it fireproof?', 'Comfy rock.'],
    idle: ['Hum.', 'Glow.', 'Smolder.'],
  },
  // Folksy, and very proud of their rodents.
  nutria: {
    march: ['Mind the mud.', 'This way, nutria. This way.', 'Squelch, squelch.', 'Finest rodents in the county.'],
    fight: ['Sic them, Doris.', 'Mind the teeth.', 'They bite. I raised them right.', 'Have a nibble.'],
    hurt: ['Well, shoot.', 'My good waders.', 'That smarts.'],
    poof: ['Back to the bayou.', 'Gone fishing.', 'Somebody feed the nutria.'],
    capture: ['Good mud here.', 'The nutria like it. We stay.', 'Dig a pond right there.'],
    win: ['Carrots for everybody.', 'Proudest day of my life. Almost.', 'The nutria knew all along.'],
    couch: ['The nutria are on your couch. Sorry.', 'We wiped our feet. Mostly.', 'Got a bathtub?'],
    idle: ['Whittling.', 'Fine day for a swamp.', 'Who counted the nutria? Count again.'],
  },
  // Polite, and easily distracted by sticks. Big dogs at heart.
  werewolves: {
    march: ['Pardon us. Coming through.', 'Is that a stick?', 'Is it time for a walk?', 'Heel. Please.'],
    fight: ['Terribly sorry about this.', 'Grr. Politely.', 'Woof. Pardon me.', 'I do beg your pardon.'],
    hurt: ['Yelp.', 'Oh, how rude.', 'Not the ears.'],
    poof: ['Back to my rug by the fire.', 'Wake me for biscuits.', 'Good night, everyone.'],
    capture: ['Lovely spot for a nap.', 'I shall dig a hole here.', 'Smells like home. And squirrels.'],
    win: ['Good dogs, all of us.', 'Biscuits for everyone.', 'Who is a good pack? We are.'],
    couch: ['We are not allowed on the couch.', 'Just this once.', 'Sorry about the fur.'],
    idle: ['Was that a stick?', 'Was that a squirrel?', 'Did someone say walk?'],
  },
  // Faintly offended that anyone doubts them.
  mythical: {
    march: ['Yes, we are real.', 'Stop staring.', 'No pictures, please.', 'We exist. Write it down.'],
    fight: ['Believe this.', 'Real enough for you?', 'How dare you doubt us.', 'Sparkle.'],
    hurt: ['That was uncalled for.', 'I felt that. Because I am real.', 'Mind the sparkles.'],
    poof: ['Back to the storybook.', 'Off to the end of the rainbow.', 'I was never here.'],
    capture: ['Mark it on the map. In ink.', 'A real place, for real creatures.', 'Ours. Believe it.'],
    win: ['Told you we were real.', 'Happily ever after.', 'Now do you believe us?'],
    couch: ['Your couch is very ordinary.', 'Mind the horn.', 'Is there a softer cloud?'],
    idle: ['Nobody believes me.', 'Polishing my horn.', 'I am not a myth. I am a creature.'],
  },
};

// One line for a unit to shout. kind is a key of BARKS. n is any number from 0 to 1 that picks the line.
export function bark(kind, faction, n = 0) {
  const own = (FACTION_BARKS[faction] && FACTION_BARKS[faction][kind]) || [];
  const list = [...own, ...(BARKS[kind] || [])];
  return list.length ? pickFrom(list, n) : '';
}

// ------------------------------------------------------------------------------------------------
// Toasts and floaters
// ------------------------------------------------------------------------------------------------

// Short messages for a player when something happens. Each gives one line.
export const TOASTS = {
  roundStart: ({ round, rounds } = {}) => (round === rounds ? 'Last round. Make it count.' : `Round ${round}. Off you go.`),
  roundEnd: () => 'Time. Pick a card.',
  // Some zones are called 'the Hay Bales', so the zone goes after the verb: 'You took the Hay Bales.'
  captured: ({ zone } = {}) => `You took ${zone || 'a zone'}.`,
  lostZone: ({ zone } = {}) => `You lost ${zone || 'a zone'}.`,
  keep: () => 'Your keep is under attack.',
  building: () => 'One of your buildings is in trouble.',
  zone: () => 'Somebody is on your lawn.',
  razed: ({ name } = {}) => `Your ${name || 'building'} fell down.`,
  bounty: ({ amount, faction } = {}) => `Plus ${Number.isFinite(amount) ? amount : 'some'} ${moneyOf(faction)}.`,
  exiled: () => 'Your keep fell. You are sleeping on a friend\'s couch.',
  host: ({ name } = {}) => `${name || 'A friend'} is sleeping on your couch.`,
  eliminated: () => 'You are out. Everyone went home for a snack.',
  unlocked: ({ name } = {}) => `${name || 'Something new'} is unlocked.`,
  ready: ({ name } = {}) => `${name || 'Your action'} is ready.`,
  // Walls. One gate down and the whole wall falls over: yours, or somebody else's.
  wallDown: ({ zone } = {}) => `Your wall around ${zone || 'a zone'} fell over.`,
  breach: ({ color } = {}) => `You knocked down ${color ? `${color}'s` : 'a'} wall. All of it.`,
  // Somebody else set off their super. color is who, by their color, and name is the super.
  super: ({ color, name } = {}) => `${color || 'Somebody'} used ${name || 'their super'}.`,
  welcomeBack: () => 'Welcome back. Your army missed you.',
  // In a fight while the browser still keeps the band quiet (see LOBBY.bandAsleep).
  bandWaiting: () => 'No sound yet. Press a key or click once to let the band in.',
  // In the window of a seat whose gamepad went missing, now and then, until one claims it.
  padMissing: ({ device } = {}) => `${device || 'Your gamepad'} wandered off. Press a button on any gamepad to play here.`,
  // Dungeons. party is who went in, by this window's names for them ('B', or 'B and Y' with many:
  // true), name is the dungeon's ('the Rabbit Hole'), and card is a free card's name. Each fits the
  // news column of two people side by side on a 720p screen, about fifty letters.
  delveIn: ({ party, many, name } = {}) => `${whoWent(party, many)} went into ${name || 'a dungeon'}.`,
  lootGold: ({ party, many, amount, faction } = {}) => `${whoWent(party, many)} found ${Number.isFinite(amount) ? amount : 'some'} ${moneyOf(faction)}.`,
  lootArmor: ({ party, many, amount } = {}) => `${whoWent(party, many)} found ${amount === 1 ? 'a suit' : `${Number.isFinite(amount) ? amount : 'some'} suits`} of armor.`,
  lootCard: ({ party, many, card } = {}) => `${whoWent(party, many)} found a card: ${card || 'a surprise'}.`,
  // Everyone in there went home for a snack. The monster is left hurt, and mends slowly.
  delveLost: ({ party, many } = {}) => `${whoWent(party, many)} lost. The monster is tired now.`,
  // Only healers were left in there, and they walked out: they cannot hurt a monster.
  delveGaveUp: ({ party, many } = {}) => `${whoWent(party, many)} gave up. Healers need a fighter.`,
  // A Phoenix beaten in there is straight back up, in there. unit is its name.
  delveRise: ({ unit } = {}) => `Your ${unit || 'Phoenix'} got back up. Not done yet.`,
  // A dungeon somebody won has restocked, one level tougher. For everyone.
  delveOpen: ({ name } = {}) => `${name ? capital(name) : 'A dungeon'} is open again.`,
  // The first time the map's terrain effect goes off in a game: what it is, and what to do.
  hazard: ({ kind } = {}) => (HAZARDS[kind] ? HAZARDS[kind].first : 'The land is up to something. Watch your step.'),
};

// 'Party B', 'Parties B and Y', or 'Your party'.
const whoWent = (party, many = false) => (party ? `${many ? 'Parties' : 'Party'} ${party}` : 'Your party');
// 'the Rabbit Hole' at the start of a line.
const capital = (s) => String(s).charAt(0).toUpperCase() + String(s).slice(1);

// The line for a toast. kind is a key of TOASTS.
export function toast(kind, info = {}) {
  return TOASTS[kind] ? TOASTS[kind](info) : '';
}

// The land joining in (src/sim/effects.js). Keys are map.effect. name: what the map cards call it.
// first: the line every player gets the first time it goes off in a game, what it is and what to
// do about it. About fifty letters at most, because it hangs in a narrow column.
export const HAZARDS = {
  fireballs: { name: 'Fireballs', first: 'The volcano is throwing fireballs. Step aside.' },
  geese: { name: 'Geese', first: 'Geese. They peck. Walk away from the honking.' },
  sandstorm: { name: 'Sandstorms', first: 'Sandstorm. Stay out of it, or be slow and weak.' },
  snowballs: { name: 'Snowballs', first: 'Snowballs. Step aside, or freeze stiff.' },
  fog: { name: 'Fog', first: 'Fog. Nobody can shoot far. Sneak up on them.' },
  stampede: { name: 'Stampedes', first: 'Pig stampede. Get off the road.' },
};

// Words that float up over the map.
export const FLOATERS = {
  death: ['Poof.', 'Snack time.', 'Home.', 'Bye.'],
  dodge: ['Missed.', 'Nope.', 'Ha.', 'Swish.'],
  captured: ['Ours.', 'Mine.'],
  razed: ['Timber.', 'Oops.', 'Crumble.'],
  built: ['Done.', 'Ta-da.'],
  breach: ['So much for the wall.', 'Who left this open?', 'Wall, gone.'],
  frog: ['Ribbit.', 'Croak.', 'Oh no. Ribbit.'],
  gerald: ['Gerald.', 'Hello, Gerald.'],
  lunch: ['Nom.', 'Crunch.', 'Saved by a sandwich.'],
  // The three newest factions: their actions and supers going off, a unit running from a Howl, a
  // Phoenix back for a second go, units stopped by the Sphinx's riddle, Call Mom flying over, and a
  // Wolf in Sheep's Clothing found out.
  swarm: ['Nutria.', 'So many nutria.', 'Who left the pond open?'],
  howl: ['Awoo.', 'Awoooo.', 'Aroo?'],
  rainbow: ['Ooh.', 'Pretty.', 'Double rainbow.'],
  chew: ['Chomp.', 'Nom nom nom.', 'Crunch time.'],
  moon: ['Night o\'clock.', 'Big moon.', 'Awoo.'],
  fear: ['Eep.', 'Nope.', 'Not today.'],
  reborn: ['Ta-da.', 'Back again.', 'Not done yet.'],
  riddle: ['Hmm.', 'Wait, what?', 'Is it a towel?'],
  mom: ['Hi, Mom.', 'Mom.', 'Is that Mom?'],
  unmasked: ['Baa?', 'Surprise.', 'Not a sheep.'],
  // Dungeons: a fight going on behind the door, the monster's opinion of a party that lost, and
  // armor for the winners.
  bonk: ['Bonk.', 'Clang.', 'Oof.', 'Thud.'],
  raspberry: ['Pbbbt.', 'Pfft.', 'Thbbt.'],
  shiny: ['Shiny.', 'Ooh, shiny.', 'Fancy.'],
  // The land: geese, snowballs, and pigs.
  honk: ['Honk.', 'Honk honk.', 'Hiss.'],
  brr: ['Brr.', 'Chilly.', 'Nippy.'],
  oink: ['Oink.', 'Snort.', 'Oink oink.'],
};

// One floating word. n is any number from 0 to 1.
export function floater(kind, n = 0) {
  return FLOATERS[kind] ? pickFrom(FLOATERS[kind], n) : '';
}

// ------------------------------------------------------------------------------------------------
// The title page
// ------------------------------------------------------------------------------------------------

export const TITLE = 'Catapult My Heart';

// One line, under the title.
export const TEASE = 'Nine factions want the concert. Only one gets it. The band is terrible.';

// Why anyone is fighting at all.
export const PREMISE = 'The Catapults are the worst band in the land. Everybody loves them anyway. '
  + 'They play one show a year, and they play it for whoever wins the war.';

// The four kinds of map, in words. Keys are map.mode.
export const MODE_WORDS = {
  '1v1': '1 against 1',
  '2v2': '2 against 2',
  '3v3': '3 against 3',
  '1v1v1': 'Everyone for themselves',
};

// Who each seat is, on the maps where the seats are not alike, by map id and then slot. The title
// page shows it on each seat, after where its keep is ('Red, middle'). A slot with null is just its
// place. On Piggy in the Middle, the one in the middle is the piggy, as in the game.
export const SEAT_ROLES = {
  castle: ['The castle', 'The camp'],
  piggy: [null, 'The piggy', null],
};

// Short lessons for the title page. One shows at a time, and it changes each visit.
// [X] marks a button, as in the menus. A tip that names a gamepad button names the key too,
// because a grown-up on the keyboard reads them as well. Every number comes from RULES, so a
// tip changes when the rules do. A child who builds only towers wins one game in ten against
// easy bots, so the tower tip says towers guard home and war parties win.
export const TIPS = [
  'Buying a unit puts it in a war party\'s reserve. Nobody leaves home until that party marches.',
  'Press [B], [Y], or [X] (or [1], [2], or [3]) once to pick a road for that party. Press it again to march.',
  'Each war party can take a different road. Three roads make three headaches for the enemy.',
  // 'Or so', because the Men's Drill Sergeant makes theirs sooner.
  `A barracks sends out a free soldier every ${RULES.barracks.every} seconds or so. Each new one costs ${RULES.costStep.barracks} more than the last.`,
  'Point a barracks at one of your war parties, and its troops wait in that party\'s reserve.',
  `You can only build in a zone you own. Stand in one for ${RULES.captureTime} seconds with no enemies around, and it is yours.`,
  'To take a zone from someone, knock down what they built in it first.',
  'Mines dig more money. Build one early, and thank yourself later.',
  '[A] or [Space] uses your faction\'s big trick. It comes back after a while, so do not save it for a rainy day.',
  'After each round, pick a card. Unlocks bring new units. Boosts make old ones better.',
  'Rams and catapults are slow. Buildings do not like them one bit.',
  'Riders are hard on archers and siege. Pikes are hard on riders. Everything is hard on something.',
  '[RT] or a click on the map sends all your parties there. Pick a party first to send only that one.',
  '[LT] or [Backspace] puts away whatever is in your hand. It is the never-mind button.',
  '[L3] or [H] takes your window home. [R3] or [G] takes it to the latest trouble.',
  'If your keep falls but a friend\'s still stands, you sleep on their couch and keep playing.',
  'Beaten units are fine. They went home for a snack.',
  'The bottom of your window always says what your buttons do right now.',
  'Towers guard home. War parties win the war.',
  'Help your teammate. Two parties on one road is a parade.',
  `After ${RULES.rounds} rounds, the side whose keeps have the most health left wins.`,
  'Money in your pocket does nothing. Spend it. The band is watching.',
  'Your cards are in the lower left. [LB] and [RB], or [Q] and [E], step through them.',
  'The little map is top right. Point at it and press [RT], or click it, to jump there.',
  'Up to four people can play at once. Bring snacks for all of them.',
  'Peeking at someone else\'s window is allowed. Everyone does it.',
  'A wall goes around a zone you own. Enemies have to knock down a gate to get in, and then the whole wall falls over. Only a Griffin flies over.',
  'Arrows and rocks fly over walls. Anyone with a sword has to knock on a gate.',
  `After round ${RULES.superRound}, the first card is a super, till you take it. [Back] or [R] sets it off at the cursor. Then it needs a long rest.`,
  'Mages throw hexes. Anyone they hit may burn, slow down, hit softer, or turn into a frog.',
  'A frog cannot walk, fight, or dodge. It gets better soon. It is mostly embarrassed.',
  // One each for the three newest factions.
  'The Nutria Swarm pops up wherever you point, except inside somebody else\'s wall. The nutria bite, then wander off.',
  'A Howl sends enemies running away for a moment. They walk back once they calm down.',
  'Nobody notices a Wolf in Sheep\'s Clothing till it bites. After that, everybody does.',
  'Call Mom flies from your keep over the cursor and on past it. Point her where the enemy is thickest.',
  // Dungeons: the doors on every map.
  'Every map has dungeons. Point at a door and press [RT], or click it, to send your parties in for loot.',
  'Dungeon loot is money, armor for everyone who went in, or a free card. Then the door shuts, and something bigger moves in.',
  'A party that loses in a dungeon leaves the monster tired. Somebody else may finish it off. Make sure it is you.',
  'Healers cannot beat a dungeon monster alone. Send a fighter in with them.',
  // The land: one for each map's terrain effect.
  `On ${mapName('volcano')}, the volcano throws fireballs. Step aside before they land.`,
  `On ${mapName('meadow')}, the geese peck anyone who comes near. They were here first.`,
  `On ${mapName('desert')}, sandstorms make everyone slow and weak. Go around them, or wait.`,
  `On ${mapName('snow')}, the giant snowman throws snowballs. Anyone they hit freezes for a moment.`,
  `On ${mapName('castle')}, fog rolls in now and then. Nobody can shoot far in it.`,
  `On ${mapName('piggy')}, pigs stampede down the roads. Get off the road when they come.`,
];

// A tip for a whole number n. The same n gives the same tip.
export function tip(n = 0) {
  const i = ((Math.floor(n) % TIPS.length) + TIPS.length) % TIPS.length;
  return TIPS[i];
}

// What every button does in a fight, in a child's words. One row each. pad and kbm say which
// buttons, for a gamepad and for the keyboard and mouse (they match the header of src/input.js).
// menu: true rows only matter on the title page, so the pause card leaves them out.
export const CONTROLS = [
  { id: 'move', buttons: ['move'], pad: 'Left stick', kbm: 'W A S D', does: 'Slide your window around the map.' },
  { id: 'aim', buttons: ['aim'], pad: 'Right stick', kbm: 'Mouse', does: 'Move your cursor.' },
  { id: 'rt', buttons: ['rt'], pad: 'RT', kbm: 'Click, or Enter', does: 'Pick a card, build on a spot, wall a zone, or send your parties to the cursor, even into a dungeon.' },
  { id: 'lt', buttons: ['lt'], pad: 'LT', kbm: 'Right click, or Backspace', does: 'Put it back. Never mind.' },
  { id: 'cards', buttons: ['lb', 'rb', 'left', 'right'], pad: 'LB and RB, or D-pad left and right', kbm: 'Q and E, or Left and Right', does: 'Step through your cards.' },
  { id: 'parties', buttons: ['b', 'y', 'x'], pad: 'B, Y, and X', kbm: '1, 2, and 3', does: 'Your three war parties. Press once to pick a road. Press again to march.' },
  { id: 'recruit', buttons: ['b', 'y', 'x'], pad: 'B, Y, or X with a unit card', kbm: '1, 2, or 3 with a unit card', does: 'Add one of that unit to that party.' },
  { id: 'action', buttons: ['a'], pad: 'A', kbm: 'Space', does: 'Your faction\'s big trick, at the cursor.' },
  { id: 'super', buttons: ['super'], pad: 'Back', kbm: 'R', does: `Your faction's super, at the cursor. Its card comes after round ${RULES.superRound}.` },
  { id: 'zoom', buttons: ['up', 'down'], pad: 'D-pad up and down', kbm: 'Up and Down, or the wheel', does: 'Zoom in and out.' },
  { id: 'home', buttons: ['l3'], pad: 'L3 (press the left stick)', kbm: 'H', does: 'Jump to your keep.' },
  { id: 'trouble', buttons: ['r3'], pad: 'R3 (press the right stick)', kbm: 'G', does: 'Jump to the latest trouble.' },
  { id: 'pause', buttons: ['start'], pad: 'Start', kbm: 'Esc or P', does: 'Pause.' },
  { id: 'controls', buttons: ['back'], pad: 'Back', kbm: 'Tab', does: 'Controls and settings, on the title page.', menu: true },
];

// The title page's own words. [X] marks a key or a button: the menus draw it as a little box.
export const LOBBY = {
  // Step 1: where
  whereHint: 'Left and right to look. [A], [Space], or [Enter] to choose. Or click one.',
  // On the map card in focus, which is narrow: six of them share a row.
  choose: '[A] or [Enter] to choose',
  // On each map card, beside its terrain effect's name (HAZARDS): how many dungeons it has.
  dungeons: (n) => (n === 1 ? 'A dungeon' : `${['No', 'One', 'Two', 'Three', 'Four'][n] || n} dungeons`),
  controlsLink: 'Controls and settings',
  controlsKeys: '[Back] or [Tab]',
  tipLabel: 'Tip.',
  nowPlaying: 'Now playing',
  by: (artist) => `by ${artist || 'The Catapults'}`,
  // Browsers only let sound start after a key or a click. A gamepad does not count, so this
  // never promises that one will.
  bandAsleep: 'The band is waiting at the door. Press a key or click once to let them in.',
  instrumental: '(a bit with no words, thankfully)',
  noBand: 'The band is not here today. Nobody minds.',
  musicOff: 'The music is off. The band is playing to an empty room.',

  // Step 2: who
  teams: ['Team one', 'Team two', 'Team three'],
  alone: 'On their own',
  bot: 'Bot',
  // A or Space sits you in the next free seat, so only that seat says so.
  sitHere: 'Press [A] or [Space] to sit here.',
  free: 'A bot plays here.',
  ready: 'Ready',
  notReady: 'Not ready',
  leave: 'Leave',
  prev: 'Previous faction',
  next: 'Next faction',
  money: 'Money:',
  always: 'Always:',
  action: 'A button:',
  // The super comes on a card later in the game, so its line says what it is, not which button.
  super: 'Super:',
  specials: 'Specials:',
  // Under each seat. When the seats are packed tight (three on a team), one line for everyone
  // seated instead: 'both' when gamepads and the keyboard are sitting down together.
  seatHint: {
    pad: 'Left and right: faction. Up and down: seat. [A]: ready. [B]: leave.',
    kbm: 'Left and right: faction. Up and down: seat. [Space]: ready. [Backspace]: leave.',
    both: 'Left and right: faction. Up and down: seat. [A] or [Space]: ready. [B] or [Backspace]: leave.',
  },
  readyHint: { pad: 'Ready. [B] if you change your mind.', kbm: 'Ready. [Backspace] if you change your mind.' },
  backToMaps: 'Back to the maps',
  whoHint: '[A] or [Space] to sit down. [B] or [Backspace] to go back.',
  difficulty: 'Bots',
  difficultyKeys: '[LB] [RB] or [Q] [E]',
  difficultyQuips: { easy: 'They brought a picnic.', normal: 'They brought a plan.', hard: 'They brought a second plan.' },
  watch: 'Watch the bots',
  watchKeys: '[Y] or [2]',
  watchHint: 'Nobody is sitting down. The bots can play by themselves while you watch.',
  // With nobody sitting down, easy bots play at normal (watchedAt in src/ui/lobby.js). asked and played are level names.
  watchLevel: (asked, played) => `${asked} bots are too polite to finish a game on their own. The bots you watch play at ${played}.`,
  waiting: (n) => (n === 1 ? 'Waiting for 1 player to press ready.' : `Waiting for ${n} players to press ready.`),
  counting: (n) => `Starting in ${n}`,
  countQuip: 'Tune your catapults.',
  stopped: 'Stopped. Wait for everyone to press ready.',
  // Little notes that show for a moment
  full: 'Every seat is taken. You can cheer.',
  tooMany: 'Four players is the most. The rest of you can heckle.',
  taken: (who) => `That seat is taken by ${who}.`,
  noOther: 'There is no free seat that way.',
  wandered: (who) => `${who} wandered off. Their seat is free again.`,

  // Step 3: controls and settings
  controls: 'Controls and settings',
  whatItDoes: 'What it does',
  gamepad: 'Gamepad',
  keyboard: 'Keyboard and mouse',
  settings: 'Settings',
  music: 'Music',
  sound: 'Sound',
  fullScreen: 'Full screen',
  fullKeys: '[F]',
  // Browsers only go full screen right after a key press or a click. A gamepad does not count.
  fullRefused: 'Full screen needs a key or a click. Press F, or click the button.',
  on: 'On',
  off: 'Off',
  back: 'Back',
  credits: 'The songs',
  creditsBy: 'All songs by The Catapults. Every wrong note is on purpose. Most of them.',
  controlsHint: 'Up and down to move. [A] or [Space] to switch. [Back], [Tab], [B], or [Esc] to go back.',
  menuButtons: 'In the menus, [A] or [Space] says yes, and [B] or [Backspace] goes back.',
};

// Where a seat's keep is on the map, in words: 'Bottom left', 'Top', and so on.
export function placeWords(x, y, width, height) {
  const col = x < width * 0.36 ? 'left' : x > width * 0.64 ? 'right' : '';
  const row = y < height * 0.4 ? 'Top' : y > height * 0.6 ? 'Bottom' : 'Middle';
  if (col) return `${row} ${col}`;
  return row === 'Middle' ? row : `${row} middle`;
}

// ------------------------------------------------------------------------------------------------
// Pause
// ------------------------------------------------------------------------------------------------

// who and lost take the device's name ('Gamepad 1') and its kind ('pad' or 'kbm'). lost may also
// take the color of the seat that lost it: any gamepad with no seat claims that seat with a press.
export const PAUSE = {
  title: 'Paused',
  who: (device, kind) => (kind === 'kbm' ? 'The keyboard pressed pause.' : `${device} pressed pause.`),
  // A child knows they are Red. They may not know they are Gamepad 2.
  whoColor: (color) => `${color} pressed pause.`,
  lost: (device, kind, color) => (color
    ? `${color}'s gamepad wandered off. Press a button on any gamepad to play ${color}.`
    : `${device} wandered off. Press a button on any gamepad to play again.`),
  // More than one seat lost its gamepad: the others wait their turn.
  alsoWaiting: (colors, count = 2) => `${colors} ${count === 1 ? 'is' : 'are'} waiting too.`,
  // Only the keyboard may carry on while a seat has no gamepad.
  lostKeys: '[Esc]',
  hidden: 'The game paused while nobody was looking.',
  quip: 'The war will wait. It is very patient.',
  resume: 'Carry on',
  resumeKeys: { pad: '[Start]', kbm: '[Esc]' },
  quit: 'Give up',
  quitKeys: { pad: '[B]', kbm: '[Backspace]' },
  // In a game with nobody playing, there is nothing to give up.
  stop: 'Stop watching',
  watchingWho: 'Nobody is playing. You are watching the bots.',
  really: 'Really give up?',
  // A presses the lit button, as it does everywhere else. No is lit first.
  reallyKeys: {
    pad: 'Left and right to choose. [A] picks the lit one. [B] for no.',
    kbm: 'Left and right to choose. [Space] or [Enter] picks the lit one. [Backspace] for no.',
  },
  yes: 'Yes, give up',
  no: 'No, keep playing',
  controls: 'Controls',
  settings: 'Settings',
  moveHint: { pad: 'Up and down to move. [A] to press.', kbm: 'Up and down to move. [Space] to press. Or click.' },
  // Whoever paused: their side, its always-on knack, its big trick, and its super, in case they
  // forgot. The super says its button once its card is taken, and when its card comes before that:
  // after round 3, or once round 3 has come, on the next cards (it is card 1 till it is taken).
  yours: (color, faction) => `${color} plays the ${faction}`,
  always: 'Always:',
  action: { pad: 'A button:', kbm: 'Space:' },
  super: { pad: 'Back button:', kbm: 'R:' },
  superLater: `Super, after round ${RULES.superRound}:`,
  superNext: 'Super, on the next cards:',
};

// ------------------------------------------------------------------------------------------------
// The ending
// ------------------------------------------------------------------------------------------------

// The big line at the top, and the smaller lines under it. The overlay decides which applies:
//   you      every human is on the winning side (one human)
//   youAll   every human is on the winning side (more than one)
//   named    some humans won and some did not: names is 'Blue and Red'
//   bots     no human is on the winning side
//   draw     nobody won
//   watched  nobody was playing: names is the winning side
export const ENDINGS = {
  you: 'You win.',
  youAll: 'You win. All of you.',
  named: (names, count = 2) => `${names} ${count === 1 ? 'wins' : 'win'}.`,
  bots: 'The bots win. They will be unbearable.',
  draw: 'A draw. Nobody gets the concert.',
  watched: (names, count = 2) => `${names} ${count === 1 ? 'wins' : 'win'}. You watched every minute.`,
  how: {
    conquest: 'Only the winners\' keeps are still standing.',
    time: (rounds) => `${rounds} rounds went by. The keeps with the most health left won.`,
    even: (rounds) => `${rounds} rounds went by, and the keeps came out exactly even.`,
    allFell: 'Every keep fell at once. That is quite hard to do.',
  },
  // rounds is left out when the line before already said how many.
  took: (minutes, rounds = null) => {
    const m = minutes === 1 ? '1 minute' : `${minutes} minutes`;
    if (!rounds) return `That was ${m} of fighting.`;
    return `It took ${m} of fighting, over ${rounds === 1 ? '1 round' : `${rounds} rounds`}.`;
  },
  band: {
    win: 'The Catapults will now play for you. There is no way to stop them.',
    lose: 'The Catapults are playing for the bots. The bots are dancing badly.',
    mixed: 'The Catapults are tuning up for the winners. Everyone else may hum along.',
    draw: 'The band went home. They took the snacks.',
    watched: 'The band played for the bots. The bots requested the hit, twice.',
  },
  won: 'Won',
  keyboard: 'Keyboard',   // under a player's color, for whoever played on the keyboard
  stats: [
    { id: 'trained', label: 'Trained', get: (p) => p.stats.trained },
    { id: 'kills', label: 'Sent home for a snack', get: (p) => p.stats.kills },
    { id: 'built', label: 'Built', get: (p) => p.stats.built },
    { id: 'razed', label: 'Knocked down', get: (p) => p.stats.razed },
    { id: 'zones', label: 'Zones taken', get: (p) => p.stats.zones },
    { id: 'earned', label: 'Money earned', get: (p) => Math.floor(p.stats.earned) },
  ],
  player: 'Player',
  faction: 'Faction',
  awards: 'Prizes',
  again: 'Play again',
  // A, RT, Space, and Enter press whichever button is lit, so these keys show on the lit one.
  againKeys: '[A] or [Enter]',
  title: 'Back to the title page',
  titleKeys: '[B] or [Backspace]',
  moveHint: 'Left and right to choose. [A], [Space], or [Enter] picks the lit one.',
};

// Silly prizes, worked out from the players' stats. Never mean: every prize is a compliment, if
// you squint. Each has:
//   name, line      what it is called, and what it says about the winner
//   score(p, game)  a number for each player
//   want            'most' or 'fewest': who gets it
//   when(value)     optional: the winning number must pass this (no prize for the most of nothing)
// The overlay gives a prize only when one player is clearly best, and tries to give every human one.
// A wall counts once, as the ending's Built column counts it, though each of its gates is a building.
const standing = (p, game) => game.buildings.filter((b) => b.owner === p.id && !b.dead && b.kind !== 'keep' && b.kind !== 'wall').length
  + (game.walls || []).filter((w) => w.owner === p.id && !w.dead).length;
export const AWARDS = [
  { id: 'snacks', name: 'The Snack Delivery Service', line: 'Sent the most enemies home for a snack.',
    score: (p) => p.stats.kills, want: 'most', when: (v) => v > 0 },
  { id: 'wrecker', name: 'The Wrecking Ball', line: 'Knocked down the most buildings. Said sorry to none of them.',
    score: (p) => p.stats.razed, want: 'most', when: (v) => v > 0 },
  { id: 'builder', name: 'Builder of Things', line: 'Built the most. Some of it is still standing.',
    score: (p) => p.stats.built, want: 'most', when: (v) => v > 0 },
  { id: 'piggy', name: 'The Piggy Bank', line: 'Finished with the most money never spent. Saving up for a pony.',
    score: (p) => Math.floor(p.gold), want: 'most', when: (v) => v >= 50 },
  { id: 'estate', name: 'The Real Estate Agent', line: 'Took the most zones. Every one has a lovely view.',
    score: (p) => p.stats.zones, want: 'most', when: (v) => v > 0 },
  { id: 'busy', name: 'Busy Hands', line: 'Trained the most units. Every one of them needed a hat.',
    score: (p) => p.stats.trained, want: 'most', when: (v) => v > 0 },
  // Not 'host': in this game a host is who you sleep on when your keep falls.
  { id: 'host', name: 'The Busy Kitchen', line: 'Their own side went home for the most snacks. Somebody has to make them.',
    score: (p) => p.stats.lost, want: 'most', when: (v) => v > 0 },
  { id: 'masher', name: 'The Button Masher', line: 'Used their big trick the most. The A button is worn smooth.',
    score: (p) => p.stats.actions, want: 'most', when: (v) => v > 1 },
  { id: 'saver', name: 'Saving It for Later', line: 'Never used their big trick once. Saving it for a special occasion.',
    score: (p) => p.stats.actions, want: 'fewest', when: (v) => v === 0 },
  { id: 'spender', name: 'The Big Spender', line: 'Spent the most money. The shopkeepers send their thanks.',
    score: (p) => Math.floor(p.stats.spent), want: 'most', when: (v) => v > 0 },
  { id: 'few', name: 'Quality, Not Quantity', line: 'Trained the fewest units. Each one is very special.',
    score: (p) => p.stats.trained, want: 'fewest' },
  { id: 'garden', name: 'Open-Plan Living', line: 'Has the fewest buildings left standing. Plenty of room for a garden.',
    score: standing, want: 'fewest' },
  { id: 'guest', name: 'Best Houseguest', line: 'Slept on a friend\'s couch and never once complained.',
    score: (p) => (p.exiled ? 1 : 0), want: 'most', when: (v) => v > 0 },
  { id: 'calm', name: 'The Pacifist, Nearly', line: 'Sent the fewest enemies home. They seemed nice.',
    score: (p) => p.stats.kills, want: 'fewest' },
  { id: 'delver', name: 'The Spelunker', line: 'Won the most dungeons. Smells faintly of cellar.',
    score: (p) => p.stats.dungeons || 0, want: 'most', when: (v) => v > 0 },
];

// For a person who won none of the prizes above. Everybody goes home with something.
export const TURNED_UP = { id: 'turnedup', name: 'Showed Up', line: 'Sat down, picked a side, and pressed the buttons. That is most of it.' };

// ------------------------------------------------------------------------------------------------
// The songs
// ------------------------------------------------------------------------------------------------

// Where each song plays, in words.
const PLAYS_ON = {
  title: 'On the title page.',
  meadow: 'On Buttercup Crossing.',
  desert: 'On The Long Way Round.',
  snow: 'On Three Cold Corners.',
  volcano: 'On Mount Kaboom.',
  castle: 'On Siege the Castle.',
  piggy: 'On Piggy in the Middle.',
  shop: 'While everyone picks a card.',
  win: 'When you win.',
  lose: 'When you do not.',
};

// The songs, in the order the band would rather you heard them. Titles and lines come straight
// from the songs themselves (src/audio/songs.js), so the names match what plays.
export const CREDITS = TRACK_ORDER.filter((id) => TRACKS[id]).map((id) => ({
  id,
  title: TRACKS[id].title,
  artist: TRACKS[id].artist || 'The Catapults',
  where: PLAYS_ON[id] || '',
  line: TRACKS[id].blurb || 'Nobody remembers writing this one.',
}));
