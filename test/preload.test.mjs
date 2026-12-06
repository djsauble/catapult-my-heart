// The page asks for every module the game needs at once (<link rel="modulepreload"> in
// index.html), instead of finding them a wave at a time. The list must match the import graph
// of the page's entry script exactly: a missing line is a slow first visit, and a stale one asks
// for a file that is not there, which the browser counts as an error (and so does the smoke test).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const page = readFileSync(join(ROOT, 'index.html'), 'utf8');
const rel = (file) => relative(ROOT, file).split('\\').join('/');

// The tags of one kind, as attribute maps.
function tags(name) {
  const out = [];
  for (const m of page.matchAll(new RegExp(`<${name}\\b([^>]*)>`, 'gi'))) {
    const attrs = {};
    for (const a of m[1].matchAll(/([\w-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) attrs[a[1].toLowerCase()] = a[3] ?? a[4] ?? a[5];
    out.push(attrs);
  }
  return out;
}

// Every module a file asks for: static imports, exports from, and import('...') with a plain
// string. Comments are left out first, since the headers show imports as examples.
function importsOf(file) {
  const code = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const found = new Set();
  for (const re of [
    /^\s*import\s[^;]*?\bfrom\s*['"]([^'"]+)['"]/gm,
    /^\s*export\s[^;]*?\bfrom\s*['"]([^'"]+)['"]/gm,
    /^\s*import\s*['"]([^'"]+)['"]/gm,
    /\bimport\(\s*['"]([^'"]+)['"]\s*\)/g,
  ]) for (const m of code.matchAll(re)) found.add(m[1]);
  return [...found];
}

// The whole graph from the entry, as paths from the repo's root, entry first.
function graph(entry) {
  const seen = new Map();   // path -> who asked for it
  const queue = [[entry, 'index.html']];
  const problems = [];
  while (queue.length) {
    const [file, from] = queue.shift();
    const key = rel(file);
    if (seen.has(key)) continue;
    seen.set(key, from);
    if (!existsSync(file)) { problems.push(`${key} (asked for by ${from}) is not there`); continue; }
    for (const spec of importsOf(file)) {
      if (!/^\.{1,2}\//.test(spec)) { problems.push(`${key} imports '${spec}', which is not a relative path`); continue; }
      queue.push([resolve(dirname(file), spec), key]);
    }
  }
  return { files: [...seen.keys()], problems };
}

const entries = tags('script').filter((t) => t.type === 'module' && t.src);
const preloads = tags('link').filter((t) => (t.rel || '').toLowerCase() === 'modulepreload');

test('index.html has one entry module, at a relative path', () => {
  assert.equal(entries.length, 1, 'index.html should have exactly one <script type="module" src="...">');
  assert.ok(!/^(\/|[a-z]+:)/i.test(entries[0].src), `the entry ${entries[0].src} must be relative: the game is hosted under a sub-path`);
});

test('every modulepreload is relative and listed once', () => {
  const twice = preloads.map((t) => t.href).filter((h, i, all) => all.indexOf(h) !== i);
  assert.deepEqual(twice, [], `listed more than once: ${twice.join(', ')}`);
  const absolute = preloads.map((t) => t.href).filter((h) => !h || /^(\/|[a-z]+:)/i.test(h));
  assert.deepEqual(absolute, [], `these must be relative paths: ${absolute.join(', ')}`);
});

test('the modulepreload list is the import graph of the entry module, no more and no less', () => {
  const entry = resolve(ROOT, entries[0].src);
  const { files, problems } = graph(entry);
  assert.deepEqual(problems, [], `the import graph has problems:\n  ${problems.join('\n  ')}`);
  // The entry itself is fetched by its own script tag.
  const want = new Set(files.filter((f) => f !== rel(entry)));
  const have = new Set(preloads.map((t) => rel(resolve(ROOT, t.href))));
  const missing = [...want].filter((f) => !have.has(f));
  const stale = [...have].filter((f) => !want.has(f));
  const line = (f) => `<link rel="modulepreload" href="${f}">`;
  assert.ok(!missing.length && !stale.length, [
    'index.html\'s modulepreload lines do not match the import graph of ' + rel(entry) + '.',
    missing.length ? `Add these (the game imports them):\n  ${missing.map(line).join('\n  ')}` : '',
    stale.length ? `Take these out (nothing imports them, or they are not there):\n  ${stale.map(line).join('\n  ')}` : '',
  ].filter(Boolean).join('\n'));
});
