# Catapult My Heart

The Catapults are the worst band in the land. Everybody loves them anyway. They play one show a year, and they play it for whoever wins the war. Six factions want the show, so there is a war.

Nobody dies in it. A beaten unit goes home for a snack.

This is a split-screen strategy game for the couch, for one to four people plus bots. It runs in a browser, and there is nothing to install. One person gets the whole screen. Two get half each, side by side. Three and four get a quarter each, and with three, the spare quarter shows the whole map, live.

You have a keep, some money that grows by itself, and three war parties. You buy units, put them in a party, pick a road, and march. You build mines, towers, and barracks in the zones you hold. Every two minutes the fighting stops, and everyone picks an upgrade card. Knock down the other side's keeps, or have the most keep left when the last round ends.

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
5. **Build.** Step to a building card, point at a glowing spot in a zone you own, and press RT (or click). A mine first is never a bad idea.

In a first game, three short lessons pop up, one at a time, until you have recruited and marched once.

You never have to remember the buttons. The line at the bottom of each window always says what your buttons do right now, and it changes as you go. Back (or Tab) on the title page shows the whole table, and the music and sound settings. The game remembers your settings, and the faction each gamepad picked last.

### Controls

| What it does | Gamepad | Keyboard and mouse |
| --- | --- | --- |
| Slide your window around the map | Left stick | W A S D |
| Move your cursor | Right stick | Mouse |
| Pick a card, build on a spot, or send your parties to the cursor | RT | Click, or Enter |
| Put it back. Never mind. | LT | Right click, or Backspace |
| Step through your cards | LB and RB, or D-pad left and right | Q and E, or Left and Right |
| Your three war parties. Press once to pick a road, and again to march. | B, Y, and X | 1, 2, and 3 |
| With a unit card in hand: add one to that party | B, Y, or X | 1, 2, or 3 |
| Your faction's action, at the cursor | A | Space |
| Zoom in and out | D-pad up and down | Up and Down, or the wheel |
| Jump to your keep | L3 (press the left stick) | H |
| Jump to the latest trouble | R3 (press the right stick) | G |
| Pause | Start | Esc or P |
| Controls and settings, on the title page | Back | Tab |

A few more:

- While you pick a road, LB and RB (Q and E) show you the other roads.
- Press a party's button once, and RT sends only that party to the cursor.
- Push the cursor past the edge of your window, and the window scrolls. The mouse does the same at the edge.
- The little map is in the top right. Point at it and press RT, or click it, to jump there.
- Between rounds, left and right choose a card, and A takes it. On the keyboard, Space or Enter takes it, or click one.
- F switches full screen.

A PlayStation or Switch pad is shown its own buttons. This page uses the Xbox names.

## The factions

Every faction has its own money, and the same five common units under its own names: a fighter, a shooter, a rider, a ram, and a catapult. It has the same three common buildings, too: a barracks, a tower, and a mine. What makes each one different is a gift that is always on, an action on the A button, three special units, and one special building. The action comes back after a while.

| Faction | Money | Always | A button | Special units | Special building |
| --- | --- | --- | --- | --- | --- |
| Elves | Moonpetals | **Keen Eyes.** Longbows, Longshots, and towers shoot farther. | **Arrow Storm.** Arrows rain on a circle for a few seconds. | Blade Dancer, who dodges a lot. Longshot, who shoots very far and not very often. Treesinger, who does not fight, and hums friends back to health. | **Moonwell.** Friends near it heal. |
| Dwarves | Nuggets | **Deep Veins.** Mines dig more. | **Earthshaker.** A great stamp. Enemies in a circle are stunned, and buildings crack. | Shieldbeard, who shrugs off half of what is shot or thrown. Keg Runner, who runs at a building, goes boom, and retires. Clanker, a steam-powered suit of armor. | **Bombard.** A cannon. Big, wide hits, but not up close. |
| Men | Crowns | **Drill Sergeant.** Barracks train faster, and Militia cost less. | **Call to Arms.** Five Militia rush in at the cursor and hold it. | Pikeman, very bad news for riders. Knight, whose first blow after a long run hurts a lot. Bard, who knows one song. Friends near him attack faster. | **Market.** Earns Crowns, and makes everything cheaper. |
| Orcs | Teeth | **Horde.** Units cost less, and there is room for more. | **Frenzy.** Your units, and your friends' units, go fast for a while. | Berserker, who hits faster as he gets hurt. Three Goblins in a Coat, who hop out when the coat falls. Ogre, who hits everything near what he hits. | **War Drums.** Your units near it walk and attack faster. |
| Woodland Creatures | Acorns | **Regrowth.** Units heal when they have not fought for a moment. | **Tangle.** Roots grab and squeeze enemies in a circle, and they hit softer. | Bear, who swipes everything near what she swipes. Skunk, whose stink cloud makes enemies hit softer. Old Mossy, a walking tree. | **Beehive.** Bees sting and slow every enemy near it. |
| Elementals | Sparks | **Unstable.** A unit sent home goes off bang on the way, and hurts enemies near it. | **Meteor.** A moment later, a meteor lands at the cursor. | Frostling, whose ice slows. Magma Brute, who sets enemies near it alight. Stormcaller, whose spark jumps to two more. | **Storm Spire.** Zaps enemies, and the spark jumps on. |

The title page shows each faction's gift, action, and specials as you pick, and the pause card reminds you.

## The maps

| Map | Who | People | What is there |
| --- | --- | --- | --- |
| Buttercup Crossing | 2 against 2 | Up to 4 | Two roads cross in the middle, at Goose Corner, and a scenic route loops around each side. The geese were here first. |
| The Long Way Round | 1 against 1 | Up to 2 | One road wiggles through the middle, past the only zone out there. Two that do not wiggle go around the outside. Somewhere out there is a very large skeleton of a fish. |
| Three Cold Corners | Everyone for themselves | Up to 3 | Three keeps, joined by a ring road, with three roads that swirl into Snowball Junction. There is a giant snowman. |
| Mount Kaboom | 3 against 3 | Up to 4 | Six keeps, and every road runs into one roundabout in the middle. Off to one side, a volcano will not stop grumbling. |

People can sit on either side, so two people can play each other as well as play together. Bots take every seat nobody sits in.

## How a game goes

- **Rounds.** A game is twelve rounds of two minutes of fighting.
- **Cards.** After each round the world stands still, and everyone picks one of three cards. Unlock cards bring a new unit, or your special building. Boost cards make what you have better: sharper, tougher, faster, cheaper, or richer. One card makes your always-on gift stronger, and one does the same for your action. Bots pick at once. People get half a minute, and anyone who has not picked by then gets the first card.
- **Money.** It grows by itself, for everyone. Mines dig more. Knocking down a building pays a bounty, and knocking down a keep pays a big one.
- **War parties.** You have three, on B, Y, and X. A unit you buy waits in a party at home until that party marches. Then the party follows its road and fights what it meets on the way. RT sends your parties to the cursor instead.
- **Barracks.** A barracks sends out a free soldier every few seconds. It sends them down a road at an enemy, or into one of your parties to wait. Point at it and press RT to change which.
- **Zones.** You can only build on a spot in a zone you own. The zone around your keep is always yours. Stand in any other zone with no enemies about, and in a few seconds it is yours. To take one from somebody, knock down what they built in it first.
- **Keeps.** Every player has one, and it shoots back. Siege is slow, but buildings do not like it one bit.
- **Sleeping on a friend's couch.** If your keep falls but a friend's still stands, you are not out. You sleep on their couch. Your parties leave from their keep now, and your money comes a bit slower. Whatever you built at home falls with your keep. A side with no keep standing is out.
- **The end.** When only one side has a keep standing, it wins. If the twelve rounds run out first, the side whose keeps have the most health left wins. A draw is possible, and then nobody gets the concert. The ending says who did what, and hands out silly prizes. Every person gets one, even if it is only for showing up.

## The bots

There are three levels. The first visit starts on easy. After that, the game remembers what you picked last.

| Level | Made for |
| --- | --- |
| Easy | A small child to beat. It thinks slowly, earns less, sends small parties, and is slow to notice trouble at home. Its keep is a little weaker, and shoots a little softer. |
| Normal | A first-time grown-up to win about half the time. It gives a new player three minutes before its first war party, puts two towers where the roads come in, and gathers bigger waves as the game goes on. |
| Hard | Somebody who knows the game. It thinks fast, plays well, and misses very little. |

Bots give the same orders a person's buttons give, and their units are no better than yours. But they do not earn what a person earns: every bot earns a share of what a person would. A bot never forgets anything, so it needs the handicap.

A share alone would make a bot easy to rob, so normal and hard bots also keep up. If a player gets rich, with a mine on every spot, a barracks on every spot, or a big crowd saved up at home, those bots get richer too, up to a point. Easy bots never do.

On the couch, which means two or more people on one side, easy bots play a little sharper. A parent and a child together are more than one easy bot can stand otherwise. In a game of bots alone, normal and hard bots skip the towers at home and do not run to help a friend, which keeps the factions fair against each other. And easy bots are too polite to finish each other off, so a game with nobody playing is played at normal.

## The soundtrack

Every song is by The Catapults. It is really bad pop music, on purpose, and all of it is made by code as it plays. There are no audio files.

| Song | When it plays |
| --- | --- |
| Catapult My Heart | On the title page. It is their one hit. |
| Buttercup, Butter Me Up | On Buttercup Crossing |
| Sand in My Armor | On The Long Way Round |
| Thaw My Drawbridge | On Three Cold Corners |
| The Floor Is Lava (So Dance) | On Mount Kaboom |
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

`npm run smoke -- --only keys,pad` walks only some of it: `title`, `keys`, `pad`, `four`, `three`, `cards`, `couch`, and `demos`.

The balance tool plays the game thousands of times with no screen, and says what looks lopsided. Its probes:

| Probe | What it plays |
| --- | --- |
| `factions` | Every faction against every other, one on one, bots in both seats |
| `mirror` | The same faction in every seat, on each map, to see if a seat or a side is favored |
| `teams` | The bigger maps, with random factions |
| `ladder` | Hard against normal, normal against easy, and hard against easy |
| `styles` | Scripted people against a bot at each level: a rusher, a turtle, a small child, a first-time parent, a cheap trick or two, and more |
| `couch` | Scripted people side by side on the team maps, against bots |
| `pacing` | How long games last, how they end, and when things happen |
| `usage` | What gets bought, built, and picked, and anything never used |
| `units` | Staged fights, equal money's worth of one unit against another |
| `siege` | How long it takes to knock down a tower and a keep |
| `cards` | Whether each upgrade card is worth taking |

`npm run balance -- --help` lists the options, and the top of `tools/balance.mjs` says more. `--patch` tries new numbers without changing `src/sim/`.

### Test links

These work on the live game and on `npm start`. Add them to the address.

- `?demo=meadow` starts a game of bots, with one window that drifts to the fight. The maps are `meadow`, `desert`, `snow`, and `volcano`.
- `?play=volcano&humans=4` skips the title page. The keyboard is player one, and gamepads are the rest.
- Add `&factions=men,orcs` to pick factions in seat order, `&difficulty=hard` for the bots, `&seed=7` for the game, and `&mute=1` for quiet.
- Add `&t=90` to play 90 seconds ahead first, `&round=3` to start at the cards before round 3, `&speed=20` to run the world twenty times as fast, and `&rich=1` to give everybody plenty of money and every unlock.

### One piece at a time

The pages in `tools/` show one piece of the game at a time. Open them on `npm start`, as `/tools/gallery.html` and so on. The top of each page's script says what it takes.

| Page | What it shows |
| --- | --- |
| `gallery.html` | The art: every unit and building of a faction, standing, walking, and swinging |
| `terrainview.html` | A map's ground, roads, and scenery |
| `mapview.html` | A map as a plain diagram: roads, zones, and each seat's routes |
| `worldview.html` | A battle, as the renderer draws it, with no buttons on top |
| `hudview.html` | The buttons and panels on top, with a small game to try them in |
| `lobbyview.html` | The title page, the pause card, and the ending |
| `jukebox.html` | Every song and sound |

For a picture of any page, `node tools/shot.mjs "/index.html?demo=snow&t=60" out.png` takes a screenshot in headless Chrome. `tools/browser.mjs` drives a page with keys, clicks, and a fake gamepad, and `tools/match.mjs` plays one whole game in Node and says how it went.

## Balance, honestly

The numbers were tuned over many thousands of games with no screen. Bots playing bots are a poor guide to how people play, so the balance tool also plays scripted people: a rusher, a turtle, a small child, a first-time parent, a player who saves everything for one big crowd, and more. None of them is clever. That is the point.

On fresh seeds:

- The six factions each win 47% to 56% of their games one on one, with bots in both seats.
- The scripted child beats easy about two games in three.
- The scripted parent beats easy every time, normal about half the time, and hard about one game in fourteen.
- A parent and a child together beat two easy bots about four games in five, and two normal bots about half the time.

What is known to be rough:

- Bots are a poor guide to how people play, and scripts are only a little better. The real test is a family on a couch.
- A child who only builds towers loses. Towers guard home. War parties win the war.
- Two people who send everything at one normal bot usually win. Its friends come to help, but early on they have little to bring.
- Games of bots alone on the 2 against 2 map run long. About one in six ends on the clock.

## Where things live

```
index.html, styles.css   the page, and the look of the menus
server.mjs               a tiny static file server, for npm start
src/main.js              the loop: the title page, play, pause, and the ending, and the test links
src/input.js             gamepads, and one keyboard with its mouse
src/words.js             the words a player reads that are not rules: tips, toasts, the controls, the prizes
src/sim/                 the rules, with no screen, so tests and the balance tool can run them
src/sim/config.js        every number a player can feel, every faction, every card, and the bot levels
src/sim/maps.js          the four maps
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
