// Looks at the game with no person at the screen. It starts the file server on a free port,
// starts Google Chrome with no window, and drives one page over the DevTools protocol.
// There is nothing to install: Node 22 or newer has WebSocket and fetch built in.
//
//   import { openPage } from './browser.mjs';
//   const page = await openPage({ width: 1600, height: 900 });
//   await page.goto('/index.html?demo=meadow');     // a path in this repo, or a full URL
//   await page.wait(1500);
//   console.log(await page.eval('document.title')); // runs in the page. A promise is waited for.
//   await page.key('Space');                        // press and let go. key(code, 'down') holds it.
//   await page.mouse(400, 300, 'click');            // 'move', 'down', 'up', or 'click'
//   await page.screenshot('shots/title.png');
//   console.log(page.errors);                       // exceptions and console.error lines so far
//   await page.close();
//
// Many copies can run at once: each has its own server port, Chrome port, and Chrome profile.
// By default Chrome lets sound start with no key press, and page.eval counts as a press, so tests
// can hear the band. To see what a family sees, where sound waits for a real key or click:
//   openPage({ autoplay: false, gesture: false })
// A fake gamepad: page.eval(`navigator.getGamepads = () => [{ connected: true, index: 0, id: 'fake',
//   mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }]`)

import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { serve } from '../server.mjs';

const CHROME = process.env.CHROME || [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find((p) => existsSync(p));

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

// Windows key codes for the keys the game uses, so that e.keyCode is right as well as e.code.
function keyInfo(code) {
  const named = { Space: [' ', 32], Enter: ['Enter', 13], Escape: ['Escape', 27], Backspace: ['Backspace', 8], Tab: ['Tab', 9],
    ArrowLeft: ['ArrowLeft', 37], ArrowUp: ['ArrowUp', 38], ArrowRight: ['ArrowRight', 39], ArrowDown: ['ArrowDown', 40],
    ShiftLeft: ['Shift', 16], ShiftRight: ['Shift', 16], Minus: ['-', 189], Equal: ['=', 187], Comma: [',', 188], Period: ['.', 190], Slash: ['/', 191] };
  if (named[code]) return { key: named[code][0], vk: named[code][1] };
  if (/^Key[A-Z]$/.test(code)) return { key: code[3].toLowerCase(), vk: code.charCodeAt(3) };
  if (/^Digit[0-9]$/.test(code)) return { key: code[5], vk: code.charCodeAt(5) };
  return { key: code, vk: 0 };
}

// autoplay: false keeps Chrome's own rule that sound waits for a key press or a click.
// gesture: false stops page.eval from counting as one.
export async function openPage({ width = 1600, height = 900, mute = true, scale = 1, autoplay = true, gesture = true } = {}) {
  if (!CHROME) throw new Error('Cannot find Google Chrome. Set CHROME to its path.');
  const { server, port } = await serve(0);
  const profile = await mkdtemp(join(tmpdir(), 'catapult-chrome-'));
  const chrome = spawn(CHROME, [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `--window-size=${width},${height}`,
    '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--hide-scrollbars',
    ...(autoplay ? ['--autoplay-policy=no-user-gesture-required'] : []), ...(mute ? ['--mute-audio'] : []), 'about:blank',
  ], { stdio: 'ignore' });

  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    try { chrome.kill('SIGKILL'); } catch { /* already gone */ }
    await new Promise((ok) => server.close(ok));
    await sleep(100);
    // The profile folder was made by mkdtemp above, so it is ours to remove.
    if (profile.startsWith(join(tmpdir(), 'catapult-chrome-'))) await rm(profile, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
  };

  try {
    // Chrome writes the port it picked into its profile folder.
    let debugPort = 0;
    for (let i = 0; i < 200 && !debugPort; i++) {
      await sleep(50);
      try { debugPort = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { /* not yet */ }
    }
    if (!debugPort) throw new Error('Chrome did not start');
    let target = null;
    for (let i = 0; i < 100 && !target; i++) {
      const list = await fetch(`http://127.0.0.1:${debugPort}/json/list`).then((r) => r.json()).catch(() => []);
      target = list.find((t) => t.type === 'page');
      if (!target) await sleep(50);
    }
    if (!target) throw new Error('Chrome has no page');

    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = () => fail(new Error('Cannot reach Chrome')); });
    let nextId = 1;
    const waiting = new Map();
    const errors = [], logs = [];
    ws.onmessage = (msg) => {
      const data = JSON.parse(msg.data);
      if (data.id && waiting.has(data.id)) {
        const { ok, fail } = waiting.get(data.id);
        waiting.delete(data.id);
        if (data.error) fail(new Error(data.error.message)); else ok(data.result);
        return;
      }
      if (data.method === 'Runtime.exceptionThrown') {
        const d = data.params.exceptionDetails;
        const where = d.url ? ` (${d.url.replace(/^https?:\/\/[^/]+/, '')}:${d.lineNumber + 1})` : '';
        errors.push(`${(d.exception && (d.exception.description || d.exception.value)) || d.text}${where}`);
      } else if (data.method === 'Runtime.consoleAPICalled') {
        const text = data.params.args.map((a) => (a.value !== undefined ? String(a.value) : a.description || a.type)).join(' ');
        logs.push(`${data.params.type}: ${text}`);
        if (data.params.type === 'error' || data.params.type === 'assert') errors.push(`console.${data.params.type}: ${text}`);
      } else if (data.method === 'Log.entryAdded' && data.params.entry.level === 'error' && !/favicon\.ico/.test(data.params.entry.url || '')) {
        errors.push(`${data.params.entry.source}: ${data.params.entry.text} ${data.params.entry.url || ''}`.trim());
      }
    };
    const send = (method, params = {}) => new Promise((ok, fail) => {
      const id = nextId++;
      waiting.set(id, { ok, fail });
      ws.send(JSON.stringify({ id, method, params }));
    });
    await send('Runtime.enable');
    await send('Log.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });

    const base = `http://127.0.0.1:${port}`;
    const page = {
      base, errors, logs, send, close,
      wait: sleep,
      async goto(path, { wait = 400 } = {}) {
        const url = /^https?:/.test(path) ? path : base + (path.startsWith('/') ? path : `/${path}`);
        await send('Page.navigate', { url });
        for (let i = 0; i < 200; i++) {
          await sleep(50);
          const state = await send('Runtime.evaluate', { expression: 'document.readyState', returnByValue: true }).catch(() => null);
          if (state && state.result.value === 'complete') break;
        }
        await sleep(wait);
      },
      async eval(expression) {
        const out = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: gesture });
        if (out.exceptionDetails) {
          const e = out.exceptionDetails;
          throw new Error(`In the page: ${(e.exception && (e.exception.description || e.exception.value)) || e.text}`);
        }
        return out.result.value;
      },
      async key(code, type = 'press') {
        const { key, vk } = keyInfo(code);
        const text = key.length === 1 ? key : code === 'Enter' ? '\r' : undefined;
        const event = { code, key, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk };
        if (type === 'down' || type === 'press') await send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', text, ...event });
        if (type === 'press') await sleep(40);
        if (type === 'up' || type === 'press') await send('Input.dispatchKeyEvent', { type: 'keyUp', ...event });
      },
      async mouse(x, y, type = 'move', button = 'left') {
        const one = (t, extra = {}) => send('Input.dispatchMouseEvent', { type: t, x, y, ...extra });
        if (type === 'move') return one('mouseMoved');
        const held = { button, buttons: button === 'left' ? 1 : 2, clickCount: 1 };
        if (type === 'down' || type === 'click') { await one('mouseMoved'); await one('mousePressed', held); }
        if (type === 'click') await sleep(40);
        if (type === 'up' || type === 'click') await one('mouseReleased', held);
      },
      async screenshot(file) {
        const shot = await send('Page.captureScreenshot', { format: 'png' });
        const out = resolve(file);
        await mkdir(dirname(out), { recursive: true });
        await writeFile(out, Buffer.from(shot.data, 'base64'));
        return out;
      },
    };
    return page;
  } catch (err) {
    await close();
    throw err;
  }
}
