// Reads gamepads, and one keyboard with its mouse. Each device drives one player.
// This is a controller game, so everything is named after the buttons of a gamepad,
// and the keyboard and mouse stand in for one:
//
//   name    gamepad             keyboard and mouse        what the game uses it for
//   move    left stick          W A S D                   move your view of the map
//   aim     right stick         the mouse                 move your cursor
//   rt      right trigger       left click, Enter         select
//   lt      left trigger        right click, Backspace    cancel, or put away
//   a       A                   Space                     your faction's action
//   b y x   B, Y, X             1, 2, 3                   your three war parties
//   lb rb   bumpers             Q, E                      the card before, the card after
//   up down left right  D-pad   arrow keys                zoom in and out, and cards too
//   l3      left stick click    H                         jump to your keep
//   r3      right stick click   G                         jump to the latest trouble
//   start   Start               Escape, P                 pause
//   back    Back / View         Tab                       show the controls, on the title page
//   super   Back / View         R                         your faction's super, at the cursor
//
// back and super are the same gamepad button (number 8, called Create on a PlayStation pad and
// minus on a Switch one): the menus read it as back, and a fight reads it as super, so a gamepad's
// Back does not pause a fight; Start does. On the keyboard they are two keys, and Tab still pauses.
//
//   const input = new Input();
//   for (const id of input.devices()) { const s = input.poll(id); if (s.pressed.rt) ... }
//   input.endFrame();   // once, after every device has been polled
//
// poll(id) gives { id, move: {x, y}, aim: {x, y}, pointer, held, pressed, released, nav, style }.
// style is what a gamepad's buttons are called ('xbox' | 'ps' | 'switch', see padStyle), or null
// for the keyboard.
// y is positive downward, like the screen. held, pressed, and released have one true or false for
// each button name. pressed is true only on the frame the button went down. nav is for menus:
// { left, right, up, down }, true for one frame when a stick or the D-pad is pushed that way, and
// again every so often while it is held. pointer is the mouse, { x, y, moved }, in CSS pixels on
// the page, and is null for a gamepad.

export const BUTTONS = ['a', 'b', 'x', 'y', 'lb', 'rb', 'lt', 'rt', 'back', 'start', 'l3', 'r3', 'up', 'down', 'left', 'right', 'super'];

// The standard gamepad layout: which button number each name is.
const PAD = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, back: 8, start: 9, l3: 10, r3: 11, up: 12, down: 13, left: 14, right: 15, super: 8 };

// Which keys stand in for each button.
export const KEYS = {
  a: ['Space'], b: ['Digit1'], y: ['Digit2'], x: ['Digit3'],
  lb: ['KeyQ'], rb: ['KeyE'], lt: ['Backspace'], rt: ['Enter'],
  back: ['Tab'], start: ['Escape', 'KeyP'], l3: ['KeyH'], r3: ['KeyG'],
  up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'],
  super: ['KeyR'],
};
const MOVE_KEYS = { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD' };
const GAME_CODES = new Set([...Object.values(KEYS).flat(), ...Object.values(MOVE_KEYS)]);

// What to call each button on screen, for a kind of device: 'pad' or 'kbm'.
export const LABELS = {
  pad: { move: 'Left stick', aim: 'Right stick', rt: 'RT', lt: 'LT', a: 'A', b: 'B', y: 'Y', x: 'X', lb: 'LB', rb: 'RB', up: 'D-pad up', down: 'D-pad down', left: 'D-pad left', right: 'D-pad right', l3: 'L3', r3: 'R3', start: 'Start', back: 'Back', super: 'Back' },
  kbm: { move: 'W A S D', aim: 'Mouse', rt: 'Click', lt: 'Right click', a: 'Space', b: '1', y: '2', x: '3', lb: 'Q', rb: 'E', up: 'Up arrow', down: 'Down arrow', left: 'Left arrow', right: 'Right arrow', l3: 'H', r3: 'G', start: 'Esc', back: 'Tab', super: 'R' },
};
export const deviceKind = (id) => (id.startsWith('pad') ? 'pad' : 'kbm');

// What a gamepad's buttons are called, from the id string the browser gives it, so a PlayStation
// or Switch pad is shown its own buttons. Sony is vendor 054c, Nintendo 057e. Anything else gets
// the Xbox names. poll() passes it on as state.style.
export function padStyle(id) {
  const s = String(id || '').toLowerCase();
  if (/054c|dualsense|dualshock|playstation/.test(s)) return 'ps';
  if (/057e|nintendo|joy-con|switch pro/.test(s)) return 'switch';
  return 'xbox';
}
export const deviceName = (id) => (id.startsWith('pad') ? `Gamepad ${Number(id.slice(3)) + 1}` : 'Keyboard and mouse');

const DEAD = 0.18;
// A stick's push, with the slack in the middle taken out. A light touch moves a little, and a full push moves a lot.
export function stick(x, y) {
  const len = Math.hypot(x, y);
  if (len < DEAD) return { x: 0, y: 0 };
  const k = Math.min(1, (len - DEAD) / (1 - DEAD)) / len;
  return { x: x * k, y: y * k };
}

const NAV_FIRST = 0.38, NAV_AGAIN = 0.14; // seconds before a held direction repeats, and between repeats

export class Input {
  // target is what to listen to for keys and the mouse. getGamepads and now can be swapped out in tests.
  constructor({ target = globalThis.window, getGamepads, now } = {}) {
    this.getGamepads = getGamepads || (() => (globalThis.navigator && navigator.getGamepads ? navigator.getGamepads() : []));
    this.now = now || (() => performance.now() / 1000);
    this.down = new Set(); // key codes held
    this.mouse = { x: 0, y: 0, left: false, right: false, moved: false, wheel: 0, seen: false };
    this.prev = new Map(); // device id -> the buttons held last frame
    this.navState = new Map(); // device id -> { dir, next }
    this.onGesture = null; // called on any key or click, so sound can start
    if (!target || !target.addEventListener) return;
    const typing = (e) => e.target && e.target.tagName && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
    target.addEventListener('keydown', (e) => {
      if (typing(e)) return;
      if (GAME_CODES.has(e.code) && !e.metaKey && !e.ctrlKey) e.preventDefault();
      this.down.add(e.code);
      if (this.onGesture) this.onGesture();
    });
    target.addEventListener('keyup', (e) => this.down.delete(e.code));
    target.addEventListener('blur', () => { this.down.clear(); this.mouse.left = this.mouse.right = false; });
    target.addEventListener('mousemove', (e) => { this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.moved = true; this.mouse.seen = true; });
    target.addEventListener('mousedown', (e) => {
      this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.seen = true;
      if (e.button === 0) this.mouse.left = true;
      if (e.button === 2) this.mouse.right = true;
      if (this.onGesture) this.onGesture();
    });
    target.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouse.left = false;
      if (e.button === 2) this.mouse.right = false;
    });
    // A TV browser's remote or a touch screen may send only these. Each counts as a gesture, so
    // the band can start.
    for (const type of ['pointerup', 'touchend']) target.addEventListener(type, () => { if (this.onGesture) this.onGesture(); }, { passive: true });
    target.addEventListener('contextmenu', (e) => { if (!typing(e)) e.preventDefault(); });
    target.addEventListener('wheel', (e) => { this.mouse.wheel += Math.sign(e.deltaY); }, { passive: true });
  }

  // Every device that could play right now: the keyboard and mouse, then each gamepad that is plugged in.
  devices() {
    const list = ['kbm'];
    const pads = this.getGamepads() || [];
    for (let i = 0; i < pads.length && i < 8; i++) if (pads[i] && pads[i].connected !== false) list.push(`pad${i}`);
    return list;
  }

  // What a device is doing right now, with no memory of the frame before.
  read(id) {
    const held = Object.fromEntries(BUTTONS.map((name) => [name, false]));
    let move = { x: 0, y: 0 }, aim = { x: 0, y: 0 }, pointer = null, style = null;
    if (id.startsWith('pad')) {
      const pad = (this.getGamepads() || [])[Number(id.slice(3))];
      if (pad) {
        for (const name of BUTTONS) {
          const btn = pad.buttons[PAD[name]];
          held[name] = !!btn && (btn.pressed || btn.value > 0.5);
        }
        move = stick(pad.axes[0] || 0, pad.axes[1] || 0);
        aim = stick(pad.axes[2] || 0, pad.axes[3] || 0);
        style = padStyle(pad.id);
      }
    } else {
      const d = (code) => this.down.has(code);
      for (const name of BUTTONS) held[name] = KEYS[name].some(d);
      held.rt = held.rt || this.mouse.left;
      held.lt = held.lt || this.mouse.right;
      if (this.mouse.wheel < 0) held.up = true; // rolling the wheel away from you zooms in
      if (this.mouse.wheel > 0) held.down = true;
      const x = (d(MOVE_KEYS.right) ? 1 : 0) - (d(MOVE_KEYS.left) ? 1 : 0), y = (d(MOVE_KEYS.down) ? 1 : 0) - (d(MOVE_KEYS.up) ? 1 : 0);
      const len = Math.hypot(x, y) || 1;
      move = { x: x / len, y: y / len };
      if (this.mouse.seen) pointer = { x: this.mouse.x, y: this.mouse.y, moved: this.mouse.moved };
    }
    return { id, move, aim, pointer, held, style };
  }

  // Like read, and also which buttons went down or came up since this device was last polled.
  poll(id) {
    const state = this.read(id);
    const before = this.prev.get(id) || {};
    state.pressed = {};
    state.released = {};
    for (const name of BUTTONS) {
      state.pressed[name] = state.held[name] && !before[name];
      state.released[name] = !state.held[name] && !!before[name];
    }
    this.prev.set(id, state.held);

    // Menu directions, from either stick or the D-pad. One at a time, and never a slant.
    const h = state.held;
    const sx = Math.abs(state.move.x) >= Math.abs(state.aim.x) ? state.move.x : state.aim.x;
    const sy = Math.abs(state.move.y) >= Math.abs(state.aim.y) ? state.move.y : state.aim.y;
    let dir = h.left ? 'left' : h.right ? 'right' : h.up ? 'up' : h.down ? 'down' : null;
    if (!dir && Math.max(Math.abs(sx), Math.abs(sy)) > 0.55) dir = Math.abs(sx) > Math.abs(sy) ? (sx < 0 ? 'left' : 'right') : (sy < 0 ? 'up' : 'down');
    const nav = this.navState.get(id) || { dir: null, next: 0 };
    const t = this.now();
    state.nav = { left: false, right: false, up: false, down: false };
    if (dir !== nav.dir) {
      nav.dir = dir;
      nav.next = t + NAV_FIRST;
      if (dir) state.nav[dir] = true;
    } else if (dir && t >= nav.next) {
      nav.next = t + NAV_AGAIN;
      state.nav[dir] = true;
    }
    this.navState.set(id, nav);
    return state;
  }

  // Call once a frame, after every device has been polled.
  endFrame() {
    this.mouse.moved = false;
    this.mouse.wheel = 0;
  }
}
