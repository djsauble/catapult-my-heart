// Takes a picture of a page of the game, with no person at the screen.
//
//   node tools/shot.mjs <path> <out.png> [--size 1600x900] [--wait 1500] [--eval "js"] [--keys "Space,Enter"] [--scale 1]
//
//   node tools/shot.mjs "/index.html?demo=meadow&t=60" shots/meadow.png --wait 2000
//   node tools/shot.mjs /tools/gallery.html shots/gallery.png --size 1800x1400
//   node tools/shot.mjs /index.html shots/x.png --eval "JSON.stringify(Object.keys(window.app || {}))"
//
// --wait   milliseconds to wait after the page loads, before anything else
// --keys   key codes to press one after another once the wait is over, 150 ms apart
// --eval   JavaScript to run in the page after the keys. What it gives back is printed.
// Errors from the page are printed, and the exit code is 1 if there were any.
// For anything longer, write a script that imports tools/browser.mjs.
import { openPage } from './browser.mjs';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return fallback;
  const value = args[i + 1];
  args.splice(i, 2);
  return value;
};
const size = opt('size', '1600x900').split('x').map(Number);
const wait = Number(opt('wait', 1500));
const scale = Number(opt('scale', 1));
const js = opt('eval', '');
const keys = opt('keys', '');
const [path, out] = args;
if (!path || !out) {
  console.error('Usage: node tools/shot.mjs <path> <out.png> [--size 1600x900] [--wait 1500] [--eval "js"] [--keys "Space,Enter"]');
  process.exit(2);
}

const page = await openPage({ width: size[0], height: size[1], scale });
let failed = false;
try {
  await page.goto(path, { wait });
  for (const code of keys.split(',').map((k) => k.trim()).filter(Boolean)) {
    await page.key(code);
    await page.wait(150);
  }
  if (js) console.log('eval:', await page.eval(js));
  console.log('saved:', await page.screenshot(out));
} catch (err) {
  failed = true;
  console.error(String(err.message || err));
} finally {
  if (page.errors.length) {
    failed = true;
    console.error(`page errors (${page.errors.length}):`);
    for (const line of page.errors.slice(0, 30)) console.error('  ' + line);
  }
  await page.close();
}
process.exit(failed ? 1 : 0);
