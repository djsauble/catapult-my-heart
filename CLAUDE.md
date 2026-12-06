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

Every number a player can feel lives in `src/sim/config.js`. After changing one, run `npm run balance` and read what it says before shipping. Bots playing bots are a poor guide to how people play, so the balance tool also plays scripted people: a rusher, a turtle, a small child, and others.

## How it is written

- No framework, no build step, no dependencies. Plain ES modules, served as files.
- Every URL in the page is relative. The game is hosted under a sub-path.
- `src/sim/` is the rules. It runs in Node with no browser. No `Math.random`, no clock: the same seed and the same commands give the same game.
- All art and sound is made by code. There are no image or audio files.
- Words a player can read are short and plain, with Oxford commas. Nobody dies: a beaten unit goes home for a snack.
