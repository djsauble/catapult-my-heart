# Catapult My Heart

The Catapults are the worst band in the land. Everybody loves them anyway. They play one show a year, and they play it for whoever wins the war. Nine factions want the show, so there is a war.

Nobody dies in it. A beaten unit goes home for a snack.

This is a split-screen strategy game for the couch, for one to four people plus bots. It runs in a browser, and there is nothing to install. One person gets the whole screen. Two get half each, side by side. Three and four get a quarter each, and with three, the spare quarter shows the whole map, live.

You have a keep, some money that grows by itself, and three war parties. You buy units, put them in a party, pick a road, and march. You build mines, towers, and barracks in the zones you hold, and a wall around any of them. Every map has dungeons to send a party into for loot, and a trick of its own, such as geese, fog, or pigs. Every two minutes the fighting stops, and everyone picks an upgrade card. After round 3 one of them is your faction's super. Knock down the other side's keeps, or have the most keep left when the last round ends.

## Play

The game is live at <https://djsauble.github.io/catapult-my-heart/>.

To run it from this folder:

```sh
npm start
```

Then open the address it prints, <http://localhost:5173>. Any static file server works too.

Gamepads are best. A keyboard and mouse work too, and count as one player. Each gamepad is one more.

Browsers will not start sound until somebody presses a key or clicks, and a gamepad does not count. So press any key or click once, and the band comes in. The game says so when it is waiting.

### Getting started

1. **Pick a map.** Left and right to look, then A, Space, or Enter to choose. Or click one.
2. **Sit down.** Press A (Space on the keyboard) to take a seat. Left and right change your faction, and up and down change your seat. Seats nobody takes are played by bots. LB and RB (Q and E) set how hard the bots are. Press A again when you are ready. When everybody is ready, a count of three starts the game. If nobody sits down, Y (or 2) lets you watch the bots play by themselves.
3. **Recruit.** Your money grows by itself. Press RB (E) to step to a unit card, then B, Y, or X (1, 2, or 3) to add one of that unit to a war party. Nobody leaves home yet.
4. **March.** Press the party's button once to pick a road, and again to send them off. They walk the road and fight whatever they meet.
5. **Build.** Step to a building card, point at a glowing spot in a zone you own, and press RT (or click). A mine first is never a bad idea. The Wall card is the odd one: point anywhere in a zone you own, and RT puts a wall around all of it.

In a first game, three short lessons pop up, one at a time, until you have recruited and marched once. A little later, the hint line points out the dungeons, once.

You never have to remember the buttons. The line at the bottom of each window always says what your buttons do right now, and it changes as you go. Back (or Tab) on the title page shows the whole table, and the music and sound settings. The game remembers your settings, and the faction each gamepad picked last.

### Controls

| What it does | Gamepad | Keyboard and mouse |
| --- | --- | --- |
| Slide your window around the map | Left stick | W A S D |
| Move your cursor | Right stick | Mouse |
| Pick a card, build on a spot, wall a zone, or send your parties to the cursor, even into a dungeon | RT | Click, or Enter |
| Put it back. Never mind. | LT | Right click, or Backspace |
| Step through your cards | LB and RB, or D-pad left and right | Q and E, or Left and Right |
| Your three war parties. Press once to pick a road, and again to march. | B, Y, and X | 1, 2, and 3 |
| With a unit card in hand: add one to that party | B, Y, or X | 1, 2, or 3 |
| Your faction's action, at the cursor | A | Space |
| Your faction's super, at the cursor. Its card comes after round 3. | Back | R |
| Zoom in and out | D-pad up and down | Up and Down, or the wheel |
| Jump to your keep | L3 (press the left stick) | H |
| Jump to the latest trouble | R3 (press the right stick) | G |
| Pause | Start | Esc or P |
| Controls and settings, on the title page | Back | Tab |

A few more:

- While you pick a road, LB and RB (Q and E) show you the other roads.
- Press a party's button once, and RT sends only that party to the cursor.
- Point at a dungeon's door with nothing in hand, and RT sends your parties in. If the door is shut, or somebody else is in there, they wait by it, and go in when they can.
- In a fight, Back is the super, so it does not pause. Start does. On the keyboard, Tab still pauses and shows the controls.
- RT on the action or the super's badge picks it up, and the next RT sets it off at the cursor. A super that works anywhere goes off at once.
- Overgrowth and Gerald land at the cursor, and are never spent where they would find no enemy building. The hint line says where to point them, and the gold circle shows Overgrowth's reach.
- Call Mom flies from your keep over the cursor and on past it. A dashed gold line shows her way, and she is never spent where it crosses no enemy.
- Push the cursor past the edge of your window, and the window scrolls. The mouse does the same at the edge.
- The little map is in the top right. Point at it and press RT, or click it, to jump there.
- Between rounds, left and right choose a card, and A takes it. On the keyboard, Space or Enter takes it, or click one.
- F switches full screen.

A PlayStation or Switch pad is shown its own buttons. This page uses the Xbox names.

## The factions

There are nine. Every faction has its own money, its own keep, and the same seven common units under its own names: a fighter, a shooter, a veteran who hits hard, a mage who throws hexes, a rider, a ram, and a catapult. A hex may set its target alight, slow it down, or make it hit softer, and one time in ten it turns it into a frog for two seconds. It gets better. It has the same four common buildings, too: a barracks, a tower, a mine, and a wall. What makes each one different is a gift that is always on, an action on the A button, a super on the Back button, three special units, and two special buildings. The action comes back after a while. The super comes back after a long while.

| Faction | Money | Always | A button | Special units | Special building |
| --- | --- | --- | --- | --- | --- |
| Elves | Moonpetals | **Keen Eyes.** Longbows, Longshots, and towers shoot farther. | **Arrow Storm.** Arrows rain on a circle for a few seconds. | Blade Dancer, who dodges a lot. Longshot, who shoots very far and not very often. Treesinger, who does not fight, and hums friends back to health. | **Moonwell.** Friends near it heal. |
| Dwarves | Nuggets | **Deep Veins.** Mines dig more. | **Earthshaker.** A great stamp. Enemies in a circle are stunned, and buildings crack. | Shieldbeard, who shrugs off half of what is shot or thrown. Keg Runner, who runs at a building, goes boom, and retires. Clanker, a steam-powered suit of armor. | **Bombard.** A cannon. Big, wide hits, but not up close. |
| Men | Crowns | **Drill Sergeant.** Barracks train faster, and Militia cost less. | **Call to Arms.** Six Militia rush in at the cursor and hold it. | Pikeman, very bad news for riders. Knight, whose first blow after a long run hurts a lot. Bard, who knows one song. Friends near him attack faster. | **Market.** Earns Crowns, and makes everything cheaper. |
| Orcs | Teeth | **Horde.** Units cost less, and there is room for more. | **Frenzy.** Your units, and your friends' units, go fast for a while. | Berserker, who hits faster as he gets hurt. Three Goblins in a Coat, who hop out when the coat falls. Ogre, who hits everything near what he hits. | **War Drums.** Your units near it walk and attack faster. |
| Woodland Creatures | Acorns | **Regrowth.** Units heal when they have not fought for a moment. | **Tangle.** Roots grab and squeeze enemies in a circle, and they hit softer. | Bear, who swipes everything near what she swipes. Skunk, whose stink cloud makes enemies hit softer. Old Mossy, a walking tree. | **Beehive.** Bees sting and slow every enemy near it. |
| Elementals | Sparks | **Unstable.** A unit sent home goes off bang on the way, and hurts enemies near it. | **Meteor.** A moment later, a meteor lands at the cursor. | Frostling, whose ice slows. Magma Brute, who sets enemies near it alight. Stormcaller, whose spark jumps to two more. | **Storm Spire.** Zaps enemies, and the spark jumps on. |
| Nutria Tamers | Carrots | **Orange Teeth.** Your units are extra hard on buildings. | **Nutria Swarm.** A crowd of wild nutria pops up at the cursor, bites whatever is near, and wanders off. Anywhere but inside an enemy wall. | Wrangler, whose net holds what it hits still. Mama Nutria, who has Pups as she goes. Capybara, very calm, who mends friends near it. | **Nutria Hutch.** Four nutria keep guard round it, and bite whoever comes near. |
| Werewolves | Biscuits | **Midnight Snack.** Units get back some health from the harm their blows do. | **Howl.** Enemies in a circle run away from it for a few seconds. | Alpha, who leads the pack. Your other units near it hit harder. Wolf in Sheep's Clothing, whom nobody notices till its first bite. Big Bad, who huffs, puffs, and blows over everything near what it hits. | **Moon Dial.** Your units near it hit harder. |
| Mythical Creatures | Wishes | **Hard to Believe.** Some blows and shots go right through your units, as if they were not there. | **Rainbow.** For a few seconds, friends under it mend, and enemies under it hit softer. | Phoenix, who comes straight back the first time it is beaten. Griffin, who flies over walls and buildings. Baby Dragon, whose fire sets things alight. | **Wishing Well.** Earns Wishes, and friends near it mend. |

And the rest of each one's kit:

| Faction | Veteran and mage | Wall | Second special building | Super |
| --- | --- | --- | --- | --- |
| Elves | Oakshield and Moonweaver | Thorn Hedge | **Fletchery.** Shooters, towers, and the keep do more harm. | **Moonrise.** Every unit on your side, wherever it is, is mended all the way. |
| Dwarves | Graybeard and Runebeard | Stone Wall | **Mason's Hut.** Mends your other buildings near it. | **Gerald.** Gerald the mole pops up at the cursor and knocks buildings about for a while, then tunnels home. |
| Men | Veteran and Wizard | Castle Wall | **Snack Bar.** Now and then, a unit sent home grabs a snack here and pops back into its party. One is plenty. | **Packed Lunch.** For a few seconds, none of your units can be sent home. |
| Orcs | Bruiser and Shaman | Spiky Fence | **Rude Totem.** Enemies near it hit softer. It makes faces at them. | **The Whole Family.** Four free Grunts pour out of your gate and march on the nearest enemy keep. |
| Woodland Creatures | Badger and Wise Toad | Bramble Ring | **Scarecrow.** Very sturdy. Enemies near it go for it first, unless they are busy fighting. | **Overgrowth.** Vines wrap the enemy buildings in a big circle, and they do nothing for a while. Mines dig on. |
| Elementals | Crag and Wisp | Ring of Rocks | **Humming Crystal.** Your action and your super come back sooner. | **Static Shock.** Every enemy unit on the map gets a jolt, and stands there stunned. |
| Nutria Tamers | Head Tamer and Bog Witch | Reed Fence | **Mud Wallow.** Enemies near it slog through the mud, and walk slower. | **The Big Chew.** For a few seconds, your units chew through buildings at four times the usual rate. |
| Werewolves | Graymuzzle and Moon Gazer | Picket Fence | **Dog Groomer.** Your units walk faster, fresh from a bath. One is plenty. | **Full Moon.** Night falls for a while. All your units, everywhere, hit harder, walk faster, and heal twice as much from their bites. |
| Mythical Creatures | Bigfoot and Fairy Godmother | Storybook Wall | **Sphinx.** Now and then it asks a riddle, and enemies near it stop to think. | **Call Mom.** A very large dragon flies from your keep over the cursor and on, scorching every enemy she passes over. |

The title page shows each faction's gift, action, super, and specials as you pick, and the pause card reminds you.

## The maps

| Map | Who | People | What is there | The land | Dungeons |
| --- | --- | --- | --- | --- | --- |
| Buttercup Crossing | 2 against 2 | Up to 4 | Two roads cross in the middle, at Goose Corner, and a scenic route loops around each side. The geese were here first. | **Geese** land on somebody out in the open, and peck everyone near. | The Rabbit Hole and the Cheese Cellar |
| The Long Way Round | 1 against 1 | Up to 2 | One road wiggles through the middle, past the only zone out there. Two that do not wiggle go around the outside. Somewhere out there is a very large skeleton of a fish. | **Sandstorms** sit on a stretch of road. Units in one are slow and weak. | The Echo Echo Cave and the Lizard Burrow |
| Three Cold Corners | Everyone for themselves | Up to 3 | Three keeps, joined by a ring road, with three roads that swirl into Snowball Junction. There is a giant snowman. | The snowman throws giant **snowballs**. Everyone they land on freezes stiff for a moment. | The Penguin Burrow, the Yeti Cave, and the Ice Cream Cellar |
| Mount Kaboom | 3 against 3 | Up to 4 | Six keeps, and every road runs into one roundabout in the middle. Off to one side, a volcano will not stop grumbling. | The volcano throws **fireballs** at the roads and zones, with a moment's warning. | The Toasty Cave and the Marshmallow Cellar |
| Siege the Castle | 1 against 1 | Up to 2 | One side is a castle, walled from the start, with a gate on each road in. The other is a camp at the top, with a field out on each flank. A long road loops round each side. Somewhere in between are a very old well and a royal picnic. | **Fog** rolls in now and then. While it lasts, nobody can see or shoot far. | The Royal Jam Cellar and the Dragon's Spare Room, on the roads out of the castle |
| Piggy in the Middle | Everyone for themselves | Up to 3 | Three keeps in a row. A winding road joins each end to the middle, and long roads round the outside join the two ends. The middle keep has a field on each side, and starts with both. There is a pigsty, and the biggest puddle in the land. | A **stampede** of pigs runs the length of a road, and tramples everyone in its way. | The Truffle Cellar and the Big Mud Cave, one beside each road to the middle |

People can sit on either side, so two people can play each other as well as play together. Bots take every seat nobody sits in. On Siege the Castle, the bottom seat is the castle, and the top seat is the camp that has come to knock it down.

## How a game goes

- **Rounds.** A game is twelve rounds of two minutes of fighting.
- **Cards.** After each round the world stands still, and everyone picks one of three cards. Unlock cards bring a new unit, or one of your two special buildings. Boost cards make what you have better: sharper, tougher, faster, cheaper, or richer. One card makes your always-on gift stronger, and one does the same for your action. After round 3, everyone who has not got their super is offered it as the first card, and it is the first card after every round until it is taken. Bots pick at once. People get half a minute, and anyone who has not picked by then gets the first card.
- **Money.** It grows by itself, for everyone. Mines dig more. Knocking down a building pays a bounty, and knocking down a keep pays a big one.
- **War parties.** You have three, on B, Y, and X. A unit you buy waits in a party at home until that party marches. Then the party follows its road and fights what it meets on the way. RT sends your parties to the cursor instead.
- **Barracks.** A barracks sends out a free soldier every few seconds. It sends them down a road at an enemy, or into one of your parties to wait. Point at it and press RT to change which.
- **Zones.** You can only build on a spot in a zone you own. The zone around your keep is always yours. Stand in any other zone with no enemies about, and in a few seconds it is yours. To take one from somebody, knock down what they built in it first.
- **Walls.** A wall goes around a whole zone you own, with a gate wherever a road comes in, and the builders clear the trees and rocks in its way. Each wall costs more than the last. Your units walk through the gates. Enemies cannot get in until they knock a gate down, and when one gate falls, the whole wall falls over. Only a Griffin flies over. Arrows, rocks, and hexes fly over the top, and a unit with a sword goes for a gate.
- **Dungeons.** Every map has doors to dungeons. Point at one and press RT, and your parties walk there and go in, off the map, to fight a monster nobody ever sees. Win, and they come out with money, armor that makes each of them tougher for good, or a free card. Then the door shuts while the next monster moves in, a tougher one with better loot. Lose, and the monster is left hurt, though it mends a little every second while nobody is in, so a second party sent soon, or the other side, may finish it off. Only one player can be in a dungeon at a time, and a healer cannot do it alone. Whoever wins the most is The Spelunker at the end.
- **The land.** Every map has a trick of its own (see the maps table), which comes every so often once the first minute or so is over. It treats every side alike, it never harms a keep, and only the fog ever reaches into a home zone. The first time it comes, R3 (G on the keyboard) goes to see it.
- **The castle.** On Siege the Castle, the castle starts behind a finished wall, and the camp starts with both flank fields.
- **Supers.** Once its card is taken, a super is ready a little later. Back (R on the keyboard) sets it off at the cursor. Then it needs a long rest. One with nothing to work on, such as Full Moon with nobody out, or Overgrowth with no enemy buildings near the cursor, is not spent: the bottom line says what it waits for.
- **Keeps.** Every player has one, and it shoots back. Siege is slow, but buildings do not like it one bit.
- **Sleeping on a friend's couch.** If your keep falls but a friend's still stands, you are not out. You sleep on their couch. Your parties leave from their keep now, and your money comes a bit slower. Whatever you built at home falls with your keep. A side with no keep standing is out.
- **The end.** When only one side has a keep standing, it wins. If the twelve rounds run out first, the side whose keeps have the most health left wins. A draw is possible, and then nobody gets the concert. The ending says who did what, and hands out silly prizes. Every person gets one, even if it is only for showing up.

## The bots

There are three levels. The first visit starts on easy. After that, the game remembers what you picked last.

| Level | Made for |
| --- | --- |
| Easy | A small child to beat. It thinks slowly, earns less, sends small parties, and is slow to notice trouble at home. Its keep is a little weaker, and shoots a little softer. |
| Normal | A first-time grown-up to win a little more than half the time. It gives a new player three minutes before its first war party, puts two towers where the roads come in, builds barracks early, and gathers bigger waves as the game goes on. Once trouble has come home twice, or from round 6, it walls its home. |
| Hard | Somebody who knows the game. It thinks fast, plays well, and misses very little. It walls home at the first sign of trouble, or from round 4, and then a zone it holds. |

Bots give the same orders a person's buttons give, and their units are no better than yours. A bot earns only from its own keep and its own mines, and less than a person would: a set share, which stays the same however rich you get. A bot never forgets anything, so it needs the handicap. Hard has the smallest one: it earns 85% of what a person would. Normal and hard once earned more against a player who got rich. That was taken out, and no level was paid more to make up for it. Normal and hard play sharper instead: they build barracks early, visit a player who digs mines with nobody to guard them, put up towers against a flood of barracks troops, and keep their army home beside the keep when a much bigger crowd is about.

Bots take their super's card too. Normal and hard wait for a moment worth it, a big fight or a crowd of buildings, and hard seldom misses one. Easy hardly ever remembers its super, and when it does, any moment will do. Easy bots never build walls, and a bot that marches on a walled keep brings more rams and catapults.

Normal and hard bots send a full wave into a dungeon when home is quiet, the way there is clear, and their sums say it is plainly worth it. Hard also sets off for a shut door in time to get there as it opens, and waits at a door somebody else is in, for whoever comes out. Easy hardly ever thinks of a dungeon, and its sums are rough. On Siege the Castle, normal and hard put the castle's wall back up when it falls, and call their waves home when a gate is badly knocked about.

On the couch, which means two or more people on one side, easy bots play a little sharper, and earn a little less. A parent and a child together are more than one easy bot can stand otherwise. In a game of bots alone, normal and hard bots skip the towers at home and do not run to help a friend, which keeps the factions fair against each other. And easy bots are too polite to finish each other off, so a game with nobody playing is played at normal.

## The soundtrack

Every song is by The Catapults. It is really bad pop music, on purpose, and all of it is made by code as it plays. There are no audio files.

| Song | When it plays |
| --- | --- |
| Catapult My Heart | On the title page. It is their one hit. |
| Buttercup, Butter Me Up | On Buttercup Crossing |
| Sand in My Armor | On The Long Way Round |
| Thaw My Drawbridge | On Three Cold Corners |
| The Floor Is Lava (So Dance) | On Mount Kaboom |
| Siege the Day | On Siege the Castle |
| Mud About You | On Piggy in the Middle |
| Please Hold (Your Siege Is Important to Us) | While everyone picks a card |
| Catapult My Heart (Victory Lap) | When you win |
| Better Luck Next Siege | When you do not |

The hotter the fight in your windows, the more of the band joins in. The cowbell comes in last. Nobody asked for it. The singer is a buzz pushed through filters shaped like vowels, and the title page shows the words as they are sung. The map songs pick up where they left off after each round of cards.

## How it works

- **No framework, no build step, no dependencies.** The game is plain ES modules, served as files. Every URL in the page is relative, so it works from a sub-path.
- **Pictures are drawn by code** on a 2D canvas: every unit, building, map, and crest. Each one is drawn once and kept. There are no image files.
- **Sound is made by code**, with the Web Audio API, as it plays.
- **The rules run anywhere.** `src/sim/` is the rules engine. It runs the same in Node as in the page, with no screen, no clock, and no `Math.random`. All chance comes from one seeded random number maker, so the same seed and the same commands give the same game, every time. That is what lets the tests and the balance tool play the real game with nobody watching.

## Tinker

You need Node. The game was built on Node 26, and the headless Chrome tools need 22 or newer. The smoke test and the screenshots also need Google Chrome or Chromium. Set `CHROME` to point at one the tools cannot find.

```sh
npm test                       # the tests, in Node
npm run smoke                  # walks the whole game in headless Chrome, with a screenshot of each step in shots/
npm run check                  # both: the tests, then the smoke test
npm run balance                # every balance probe, at a modest size
npm run balance -- styles      # one probe, at full size
npm run balance -- factions --games 2   # a quick look, with fewer games
```

`npm run smoke -- --only keys,pad` walks only some of it: `title`, `seats`, `keys`, `pad`, `four`, `three`, `cards`, `super`, `couch`, `newest` (a game as each of the three newest factions, picked on the title page), `dungeon` (a party sent into a dungeon with the keyboard, and one with a gamepad, out again with loot), `land` (each map's terrain effect, on time), `castle` (Siege the Castle starts walled), `piggy` (Piggy in the Middle in three windows), and `demos` (bots alone on every map, to the end).

The balance tool plays the game thousands of times with no screen, and says what looks lopsided. Its probes:

| Probe | What it plays |
| --- | --- |
| `factions` | Every faction against every other, one on one, bots in both seats |
| `mirror` | The same faction in every seat, on each map, to see if a seat or a side is favored |
| `teams` | The bigger maps, with random factions |
| `ladder` | Hard against normal, normal against easy, and hard against easy |
| `styles` | Scripted people against a bot at each level: a rusher, a turtle, a small child, a first-time parent, somebody who walls everything, somebody who lives on dungeon loot, a cheap trick or two, and more |
| `couch` | Scripted people side by side on the team maps, against bots |
| `pacing` | How long games last, how they end, and when things happen, and on each map how often parties go into its dungeons, what they bring out, and how many units the land sends home |
| `usage` | What gets bought, built, walled, and picked, which supers go off, trips into the dungeons and their loot, and anything never used |
| `units` | Staged fights, equal money's worth of one unit against another |
| `siege` | How long it takes to knock down a tower and a keep |
| `cards` | Whether each upgrade card is worth taking |

`npm run balance -- --help` lists the options, and the top of `tools/balance.mjs` says more. `--patch` tries new numbers without changing `src/sim/`.

### Test links

These work on the live game and on `npm start`. Add them to the address.

- `?demo=meadow` starts a game of bots, with one window that drifts to the fight. The maps are `meadow`, `desert`, `snow`, `volcano`, `castle`, and `piggy`.
- `?play=volcano&humans=4` skips the title page. The keyboard is player one, and gamepads are the rest.
- Add `&factions=men,orcs` to pick factions in seat order, `&difficulty=hard` for the bots, `&seed=7` for the game, and `&mute=1` for quiet.
- Add `&t=90` to play 90 seconds ahead first, `&round=3` to start at the cards before round 3, `&speed=20` to run the world twenty times as fast, and `&rich=1` to give everybody plenty of money and every unlock, the super included.
- `&round=4` starts at the cards after round 3, where the super is the first card.

### One piece at a time

The pages in `tools/` show one piece of the game at a time. Open them on `npm start`, as `/tools/gallery.html` and so on. The top of each page's script says what it takes.

| Page | What it shows |
| --- | --- |
| `gallery.html` | The art: every unit and building of a faction, standing, walking, and swinging. `?faction=kit` shows the wall pieces and the frog, and `&check=1` checks that every picture fits its box. |
| `terrainview.html` | A map's ground, roads, and scenery. `&marks=1` draws where each zone's wall would stand, and a stand-in at each dungeon door. |
| `mapview.html` | A map as a plain diagram: roads, zones, each seat's routes, where each zone's wall and gates would go, a wall the map starts with, the dungeon doors, and the places its terrain effect may strike (`&land=0` hides them) |
| `worldview.html` | A battle, as the renderer draws it, with no buttons on top. It can wall every zone (`&wall=1`), knock a wall down (`&breach=1`), set off supers (`&super=all`), hold the Wall card (`&armed=wall`), and show one of each of the three newest factions' special things (`&newest=1`). For the dungeons: every door open, busy, or shut (`&dungeon=open`, `busy`, `shut`, or `all`), which door to look at (`&door=1`), a hurt monster (`&hurt=1`) or a tougher one (`&level=3`), what comes out (`&loot=gold`, `armor`, `upgrade`, `fail`, and the rest, or `all`), and a row of units in dungeon armor (`&armored=1`). For the land: any map with any terrain effect (`&effect=fog`), and the effect now, followed by window 1 (`&hazard=1&hazardT=2`). |
| `hudview.html` | The buttons and panels on top, with a small game to try them in. `&armed=wall`, `&hover=super`, and `&ready=1` show the new bits, and `&door=open`, `busy`, or `shut`, `&news=dungeon` or `land`, and `&fog=1` the newest. |
| `lobbyview.html` | The title page, the pause card, and the ending. `&factions=nutria,mythical` sits the devices down as those factions. `&faction=orcs&super=1` shows the pause card's super line, and `&super=next` the line for one not yet taken after round 3. |
| `jukebox.html` | Every song and sound. `?check=1` checks the whole mix, and `?check=sfx` only the sound effects. |

For a picture of any page, `node tools/shot.mjs "/index.html?demo=snow&t=60" out.png` takes a screenshot in headless Chrome. `tools/browser.mjs` drives a page with keys, clicks, and a fake gamepad, and `tools/match.mjs` plays one whole game in Node and says how it went.

## Balance, honestly

The numbers were tuned over many thousands of games with no screen. Bots playing bots are a poor guide to how people play, so the balance tool also plays scripted people: a rusher, a turtle, a small child, a first-time parent, a player who saves everything for one big crowd, and more. None of them is clever. That is the point.

On fresh seeds:

- With normal bots in both seats, the nine factions each win 45% to 57% of their games one on one.
- The scripted child beats easy about three games in four.
- The scripted parent beats easy every time, normal a little more than half the time, and hard hardly ever.
- A parent and a child together beat two easy bots about nine games in ten, and two normal bots about one game in three.
- With the same faction in every seat, each side of the 1 against 1, 2 against 2, and 3 against 3 maps wins 44% to 56% of its games, with normal bots or hard ones. On the two maps where it is everyone for themselves, each seat wins 25% to 39%.
- Siege the Castle is lopsided on purpose. With the same faction on both sides, the castle wins about 53% of its games against normal bots, and about half against hard ones.
- With normal bots, at least four games in five end by conquest on every map, after 10 to 17 minutes of fighting.
- Bots go into a dungeon in nearly every game, and almost never come out beaten, because they only go in when they are sure. Where one side won more trips than the other, it won about two games in three. Worth a detour, not the whole war.
- The land sends home at most one unit in fifty, on Mount Kaboom. The sandstorm and the fog send nobody home. They just get in the way.
- Hard bots put up a wall in nearly every game, and in most of those games one falls.

What is known to be rough:

- Bots are a poor guide to how people play, and scripts are only a little better. The real test is a family on a couch.
- A child who only builds towers loses. Towers guard home. War parties win the war.
- Two people who send everything at one normal bot usually win. Its friends come to help, but early on they have little to bring.
- Bots earn less than people, and when normal and hard stopped earning more against a rich player, no level was paid more to make up for it. So normal and hard are easier than they used to be, and that is on purpose. Hard has since gone from 80% of a person's money to 85%, because a family on a couch found it no great challenge. A little more money goes a long way: at 100%, even the greedy digger below won only one game in four.
- A player who puts a mine on every home spot first and then sends one huge army beats hard about half the time. A barracks on every spot beats it about one game in three.
- Most one-trick ways of playing beat normal most of the time. Normal is for a first game, not for tricks.
- Orcs do best against normal bots, and dwarves against hard ones. With hard bots in both seats, dwarves win about two games in three, and orcs about three in ten.
- Piggy in the Middle is slow. Its roads are half as long again as the others', so its games run about 16 minutes with normal bots, and between hard bots nearly half the games run out the clock.
- A scripted parent sitting in the castle beats a normal bot camp nine games in ten. The castle is easy to hold for anyone who minds the gates.
- Scripted people have played only the six older factions. The three newest have been balanced with bots in both seats.

## Where things live

```
index.html, styles.css   the page, and the look of the menus
server.mjs               a tiny static file server, for npm start
src/main.js              the loop: the title page, play, pause, and the ending, and the test links
src/input.js             gamepads, and one keyboard with its mouse
src/words.js             the words a player reads that are not rules: tips, toasts, the controls, the prizes
src/sim/                 the rules, with no screen, so tests and the balance tool can run them
src/sim/config.js        every number a player can feel, every faction, every card, and the bot levels
src/sim/maps.js          the six maps
src/sim/dungeons.js      the dungeons: who goes in, the fight nobody sees, and the loot
src/sim/effects.js       the land: each map's terrain effect
src/sim/bots.js          the computer players
src/gfx/                 the pictures: the ground, the units, the buildings, the effects, and the little map
src/gfx/art/             how each faction looks, drawn by code
src/audio/               the band and the sound effects, with the songs as data in songs.js
src/ui/                  what the buttons do, the panels on screen, the title page, and the pause and ending cards
test/                    the tests
tools/                   the balance tool, the scripted people, the smoke test, screenshots, and the one-piece pages
```

## What has not been checked

The game was built and checked in headless Chrome, with fake gamepads. Nobody has tried it yet with real gamepads, through real speakers, in Safari or Firefox, or on a TV.

If something goes wrong while you play, the game says what in a small box in a corner, and carries on if it can. A photo of that box is a fine bug report.
