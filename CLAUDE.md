# Working on Catapult My Heart

## Shipping changes

When a change the user asked for is finished, commit it to `main` and push it to `origin` right away. Do not ask first. A push to `main` is what publishes the game.

- Run `npm test` before committing. For a change to anything a player sees, hears, or presses, run `npm run check` instead: the tests, then the smoke test in headless Chrome. If either fails, do not commit or push. Say what failed.
- Make one commit for each piece of work, with a message in the style of the log: "Add ...", "Fix ...".
- Never force-push. If the push is rejected, stop and say so.

## Looking at the game

Tests cannot see. For anything a player looks at or presses, check it in a real browser too.

- `npm run smoke` walks the whole game in headless Chrome and saves a screenshot of each step in `shots/`.
- `node tools/shot.mjs "<path>" out.png --size 1600x900 --wait 1500` takes one screenshot of any page. It exits 1 if the page had an error.
- `tools/browser.mjs` drives a page with keys, clicks, and a fake gamepad. Its header says how.
- The pages in `tools/` show one piece at a time: `gallery.html` (the art), `terrainview.html` and `mapview.html` (the maps), `worldview.html` (a battle), `hudview.html` (the controls), `lobbyview.html` (the menus), and `jukebox.html` (the music).

## Changing the rules

Every number a player can feel lives in `src/sim/config.js`. After changing one, run `npm run balance` and read what it says before shipping. It plays every probe at a modest size, in two or three minutes. Bots playing bots are a poor guide to how people play, so the balance tool also plays scripted people (`tools/strategies.mjs`): a rusher, a turtle, a small child, a first-time parent, the cheap tricks, and others.

- `npm run balance -- <probe>` plays one probe at full size, or a list: `npm run balance -- styles,couch`. Add `--games 2` for a quick look. `--help` lists the probes and options, and the top of `tools/balance.mjs` says what each does.
- The probes that matter most: `styles` and `couch` play scripted people against bots, one alone and two or three side by side. `factions`, `mirror`, `teams`, and `pacing` play bots alone.
- Bots play differently in a game of bots alone (`DIFFICULTY.<level>.bots`) and on the couch, which means two or more people on one side (`DIFFICULTY.<level>.couch`). A bot earns a set share of what it digs (`income`), however rich the people against it get. So the bots-alone probes measure bots that no person meets, and only `styles` and `couch` show what a family meets.
- Bot against bot faction balance is fragile: a small change to the bots has swung a faction by 20 points. Run `npm run balance -- factions` after any change to `src/sim/bots.js` or `DIFFICULTY`. The bots-alone probes play normal bots unless told otherwise, so after a change to hard add `--difficulty hard`: the usual pass shows such a change only in `ladder`, `styles`, and `couch`.
- `--patch /full/path/try.mjs` tries numbers without editing `src/sim`. The file's default export changes the config it is given, such as `export default ({ RULES }) => { RULES.popCap = 60; };`. `FACTIONS` holds final numbers, so a change to a common unit or the keep must change each faction's copy too. Give a full path: `npm run` starts in the repo folder. A path with no file stops the run at once, and a patch that fails to load fails every game.

## How it is written

- No framework, no build step, no dependencies. Plain ES modules, served as files.
- Every URL in the page is relative. The game is hosted under a sub-path.
- Every module `src/main.js` imports has a `<link rel="modulepreload">` line in `index.html`. Add one with each new module. `npm test` says which lines to add or take out.
- `src/sim/` is the rules. It runs in Node with no browser. No `Math.random`, no clock: the same seed and the same commands give the same game.
- All art and sound is made by code. There are no image or audio files.
- Words a player can read are short and plain, with Oxford commas. Nobody dies: a beaten unit goes home for a snack.
- Words that quote a number are checked against the rules by `test/words.test.mjs`. When a number changes, change its words. Keep `README.md` in step when controls, rules, or tools change.
