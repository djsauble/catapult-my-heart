// Pictures of buttons, for the hint line, the badges, and anywhere else the screen says "press this".
//
//   import { drawGlyph, glyphWidth } from './ui/glyphs.js';
//   const w = drawGlyph(ctx, 'pad', 'rt', x, y, 24);   // x is the left edge, y the middle. Gives back the width used.
//   glyphWidth('kbm', 'a', 24)                          // the same width, without drawing
//
// deviceKind is 'pad' or 'kbm' (deviceKind() in src/input.js turns a device id into one), or a
// pad's own style: 'ps' (PlayStation) or 'switch' (Nintendo). 'pad' is the Xbox look. button is a
// name from src/input.js ('a', 'b', 'x', 'y', 'lb', 'rb', 'lt', 'rt', 'l3', 'r3', 'up', 'down',
// 'left', 'right', 'start', 'back', 'super'; super is the Back button on a pad, so it looks like
// one), or 'move' and 'aim' for the sticks, or 'dpad', 'leftright', and
// 'updown' for the D-pad with no arm, or two arms, lit. An unknown name draws a plain blank key,
// never throws. size is the height in CSS pixels.
//
// A gamepad gets round face buttons, bumper bars, trigger tabs, sticks, and a D-pad. An Xbox pad's
// face buttons wear their colored letters; a PlayStation pad's wear a cross, circle, square, and
// triangle; a Switch pad's are named by where they sit (its bottom button says B).
// A keyboard gets keycaps with the key's name. Clicks get a keycap that says which click.
//
//   buttonWord(deviceKind, button)   // the button's name for a sentence: 'RB', 'R1', 'E', ...
//   padStyle(gamepadId)              // 'ps', 'switch', or 'xbox', from a Gamepad's id string

import { LABELS, padStyle } from '../input.js';

const SERIF = 'Georgia, "Iowan Old Style", "Palatino Linotype", "Times New Roman", serif';
const INK = '#1d1b1a';        // outlines, so a glyph reads on dark panels and bright grass alike
const PAPER = '#faf9f6';
const KEY = '#ece7de';        // keycaps and bumpers
const KEY_EDGE = '#a9a196';   // the bottom lip of a keycap
const LIT = '#32cd32';        // the arm of a D-pad, or the mouse button, that is meant

// The face buttons wear the colors everyone knows. Yellow gets a dark letter so it can be read.
const FACE = {
  a: { fill: '#3fae3f', text: PAPER },
  b: { fill: '#e0453a', text: PAPER },
  x: { fill: '#2f7fe0', text: PAPER },
  y: { fill: '#f2c230', text: INK },
};

const ARROWS = { up: 'up', down: 'down', left: 'left', right: 'right' };

// Other pads. The standard mapping is by position, so the game's 'a' is always the bottom button.
const STYLES = {
  ps: {
    face: { a: 'cross', b: 'circle', x: 'square', y: 'triangle' },
    lb: 'L1', rb: 'R1', lt: 'L2', rt: 'R2', start: 'Options', back: 'Create', super: 'Create',
    words: { a: 'Cross', b: 'Circle', x: 'Square', y: 'Triangle' },
  },
  switch: {
    face: { a: 'B', b: 'A', x: 'Y', y: 'X' },
    lb: 'L', rb: 'R', lt: 'ZL', rt: 'ZR', start: '+', back: '-', super: '-',
    words: { a: 'B', b: 'A', x: 'Y', y: 'X' },
  },
};
const PAD_WORDS = { a: 'A', b: 'B', x: 'X', y: 'Y', lb: 'LB', rb: 'RB', lt: 'LT', rt: 'RT', l3: 'L3', r3: 'R3', start: 'Start', back: 'Back', super: 'Back' };
// The little pill buttons in the middle of a pad, and what an Xbox pad's say.
const PILLS = { start: 'Start', back: 'Back', super: 'Back' };

// A button's name, for a sentence: "Press RB", "Press R1", "Press E".
export function buttonWord(deviceKind, button) {
  if (deviceKind === 'kbm') return LABELS.kbm[button] || String(button).toUpperCase();
  const st = STYLES[deviceKind];
  if (st) return st.words[button] || st[button] || PAD_WORDS[button] || String(button).toUpperCase();
  return PAD_WORDS[button] || LABELS.pad[button] || String(button).toUpperCase();
}

// What a gamepad's buttons are called, from the id string the browser gives it. The rule lives in
// src/input.js, which reads the id and passes it on as state.style.
export { padStyle };

// How wide each picture is, as a share of its height.
function padShare(button) {
  if (FACE[button]) return 1;
  if (button === 'lb' || button === 'rb') return 1.8;
  if (button === 'lt' || button === 'rt') return 1.4;
  if (PILLS[button]) return 2.1;
  return 1; // sticks and the D-pad
}

function keyText(button) {
  const label = LABELS.kbm[button];
  if (!label || ARROWS[button]) return '';
  return label;
}

// One shared scratch context for measuring text, made only when someone asks.
let measurer = null;
function measure(text, font, ctx) {
  const g = ctx && ctx.measureText ? ctx : measurer || (measurer = makeMeasurer());
  if (!g) return text.length * Number((/(\d+(?:\.\d+)?)px/.exec(font) || [0, 12])[1]) * 0.55;
  const old = g.font;
  g.font = font;
  const w = g.measureText(text).width;
  g.font = old;
  return w;
}
function makeMeasurer() {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(4, 4).getContext('2d');
  if (typeof document !== 'undefined') return document.createElement('canvas').getContext('2d');
  return null;
}

// Letters on buttons are never under 10 px (unless the whole button is tiny).
const atLeast = (px, size) => Math.round(Math.max(Math.min(10, size * 0.7), px));
const keyFont = (size, text) => `bold ${atLeast(size * (text.length > 2 ? 0.5 : 0.58), size)}px ${SERIF}`;

function kbmWidth(button, size, ctx) {
  if (button === 'aim') return size * 0.74;
  if (ARROWS[button] || button === 'dpad' || button === 'leftright' || button === 'updown') return size;
  const text = keyText(button);
  if (!text) return size;
  return Math.max(size, measure(text, keyFont(size, text), ctx) + size * 0.5);
}

export function glyphWidth(deviceKind, button, size) {
  if (!(size > 0)) return 0;
  return deviceKind === 'kbm' ? kbmWidth(button, size, null) : size * padShare(button);
}

export function drawGlyph(ctx, deviceKind, button, x, y, size) {
  if (!ctx || !(size > 0) || !Number.isFinite(x) || !Number.isFinite(y)) return 0;
  ctx.save();
  let w;
  try {
    w = deviceKind === 'kbm' ? drawKey(ctx, button, x, y, size) : drawPad(ctx, button, x, y, size, STYLES[deviceKind] || null);
  } finally {
    ctx.restore();
  }
  return w;
}

// ------------------------------------------------------------------------------------------------
// Gamepad
// ------------------------------------------------------------------------------------------------

function drawPad(ctx, button, x, y, size, style) {
  const w = size * padShare(button);
  const lw = Math.max(1.5, size * 0.08);
  ctx.lineWidth = lw;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  const top = y - size / 2;
  const named = (b) => (style && style[b]) || b.toUpperCase();

  if (FACE[button]) {
    const r = size / 2 - lw / 2;
    ctx.beginPath();
    ctx.arc(x + size / 2, y, r, 0, Math.PI * 2);
    // Other pads have dark buttons with pale marks, as the real ones do.
    ctx.fillStyle = style ? '#3a3634' : FACE[button].fill;
    ctx.fill();
    ctx.stroke();
    // A little shine on the top left, so it looks like a button and not a sticker.
    ctx.beginPath();
    ctx.arc(x + size * 0.36, y - size * 0.2, size * 0.1, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fill();
    const mark = style && style.face[button];
    if (style === STYLES.ps) psMark(ctx, mark, x + size / 2, y, size);
    else letter(ctx, mark || button.toUpperCase(), x + size / 2, y + size * 0.03, size * 0.6, style ? PAPER : FACE[button].text);
    return w;
  }

  if (button === 'lb' || button === 'rb') {
    const h = size * 0.74;
    rounded(ctx, x + lw / 2, y - h / 2, w - lw, h, h * 0.42);
    ctx.fillStyle = KEY;
    ctx.fill();
    ctx.stroke();
    letter(ctx, named(button), x + w / 2, y + size * 0.03, size * 0.56, INK);
    return w;
  }

  if (button === 'lt' || button === 'rt') {
    // A trigger: tall and rounded on top, flat at the bottom, leaning outward.
    const l = x + lw / 2, r = x + w - lw / 2, t = top + lw / 2, b = top + size - lw / 2;
    const lean = button === 'lt' ? -1 : 1;
    ctx.beginPath();
    ctx.moveTo(l, b);
    ctx.lineTo(l + (lean < 0 ? 0 : w * 0.1), t + size * 0.34);
    ctx.quadraticCurveTo(l + w * 0.12, t, (l + r) / 2 + lean * w * 0.06, t);
    ctx.quadraticCurveTo(r - w * 0.12, t, r - (lean > 0 ? 0 : w * 0.1), t + size * 0.34);
    ctx.lineTo(r, b);
    ctx.closePath();
    ctx.fillStyle = KEY;
    ctx.fill();
    ctx.stroke();
    letter(ctx, named(button), x + w / 2, y + size * 0.12, size * 0.54, INK);
    return w;
  }

  if (button === 'move' || button === 'aim' || button === 'l3' || button === 'r3') {
    const cx = x + size / 2, r = size / 2 - lw / 2;
    ctx.beginPath();
    ctx.arc(cx, y, r, 0, Math.PI * 2);
    ctx.fillStyle = '#4a4644';
    ctx.fill();
    ctx.stroke();
    const pressed = button === 'l3' || button === 'r3';
    ctx.beginPath();
    ctx.arc(cx, y, r * (pressed ? 0.58 : 0.66), 0, Math.PI * 2);
    ctx.fillStyle = pressed ? LIT : KEY;
    ctx.fill();
    ctx.lineWidth = lw * 0.8;
    ctx.stroke();
    const side = button === 'move' || button === 'l3' ? 'L' : 'R';
    letter(ctx, side, cx, y + size * 0.02, size * 0.46, INK);
    return w;
  }

  if (PILLS[button]) {
    const h = size * 0.62;
    rounded(ctx, x + lw / 2, y - h / 2, w - lw, h, h / 2);
    ctx.fillStyle = '#4a4644';
    ctx.fill();
    ctx.stroke();
    const label = (style && style[button]) || PILLS[button];
    // As big as fits in the pill: 'Back' and 'Start' read at half the height, 'Options' smaller.
    let px = size * 0.5;
    const at = Math.max(10, Math.round(px));   // measured at a size letter() would draw, then scaled
    ctx.font = `bold ${at}px ${SERIF}`;
    const tw = (ctx.measureText ? ctx.measureText(label).width : 0) * (px / at);
    const room = w - size * 0.55;
    if (tw > room) px *= room / tw;
    letter(ctx, label, x + w / 2, y + size * 0.03, px, PAPER);
    return w;
  }

  if (ARROWS[button] || button === 'dpad' || button === 'leftright' || button === 'updown') {
    const lit = button === 'leftright' ? ['left', 'right'] : button === 'updown' ? ['up', 'down'] : ARROWS[button] ? [button] : [];
    dpad(ctx, x, y, size, lw, lit);
    return w;
  }

  blank(ctx, x, y, size, lw);
  return w;
}

function dpad(ctx, x, y, size, lw, lit) {
  const cx = x + size / 2, arm = size * 0.34, half = size / 2 - lw / 2;
  ctx.beginPath();
  ctx.moveTo(cx - arm / 2, y - half);
  ctx.lineTo(cx + arm / 2, y - half);
  ctx.lineTo(cx + arm / 2, y - arm / 2);
  ctx.lineTo(cx + half, y - arm / 2);
  ctx.lineTo(cx + half, y + arm / 2);
  ctx.lineTo(cx + arm / 2, y + arm / 2);
  ctx.lineTo(cx + arm / 2, y + half);
  ctx.lineTo(cx - arm / 2, y + half);
  ctx.lineTo(cx - arm / 2, y + arm / 2);
  ctx.lineTo(cx - half, y + arm / 2);
  ctx.lineTo(cx - half, y - arm / 2);
  ctx.lineTo(cx - arm / 2, y - arm / 2);
  ctx.closePath();
  ctx.fillStyle = '#4a4644';
  ctx.fill();
  const reach = half - arm / 2;
  const box = {
    up: [cx - arm / 2, y - half, arm, reach], down: [cx - arm / 2, y + arm / 2, arm, reach],
    left: [cx - half, y - arm / 2, reach, arm], right: [cx + arm / 2, y - arm / 2, reach, arm],
  };
  ctx.fillStyle = LIT;
  for (const dir of lit) ctx.fillRect(...box[dir]);
  ctx.stroke();
}

// ------------------------------------------------------------------------------------------------
// Keyboard and mouse
// ------------------------------------------------------------------------------------------------

function drawKey(ctx, button, x, y, size) {
  const lw = Math.max(1.5, size * 0.08);
  ctx.lineWidth = lw;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;

  // Clicks are keycaps that say "Click" and "Right click": two little mice with a different half
  // lit were too alike to tell apart from the couch. The plain mouse still stands for aiming.
  if (button === 'aim') {
    mouse(ctx, x, y, size, lw, null);
    return size * 0.74;
  }
  const w = kbmWidth(button, size, ctx);
  keycap(ctx, x, y, w, size, lw);
  if (ARROWS[button]) arrow(ctx, x + w / 2, y - size * 0.05, size * 0.42, button);
  else if (button === 'leftright' || button === 'updown') {
    const pair = button === 'leftright' ? ['left', 'right'] : ['up', 'down'];
    arrow(ctx, x + w / 2 - size * 0.16, y - size * 0.05, size * 0.3, pair[0]);
    arrow(ctx, x + w / 2 + size * 0.16, y - size * 0.05, size * 0.3, pair[1]);
  } else {
    const text = keyText(button);
    if (text) {
      ctx.font = keyFont(size, text);
      ctx.fillStyle = INK;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, x + w / 2, y - size * 0.04);
    }
  }
  return w;
}

// A keycap: pale, with a darker lip along the bottom so it looks pressable.
function keycap(ctx, x, y, w, size, lw) {
  const t = y - size / 2 + lw / 2, h = size - lw, r = size * 0.2;
  rounded(ctx, x + lw / 2, t, w - lw, h, r);
  ctx.fillStyle = KEY_EDGE;
  ctx.fill();
  rounded(ctx, x + lw / 2, t, w - lw, h * 0.86, r);
  ctx.fillStyle = KEY;
  ctx.fill();
  rounded(ctx, x + lw / 2, t, w - lw, h, r);
  ctx.stroke();
}

function arrow(ctx, cx, cy, len, dir) {
  const a = { right: 0, down: Math.PI / 2, left: Math.PI, up: -Math.PI / 2 }[dir];
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(a);
  ctx.beginPath();
  ctx.moveTo(len / 2, 0);
  ctx.lineTo(-len * 0.05, -len * 0.42);
  ctx.lineTo(-len * 0.05, -len * 0.16);
  ctx.lineTo(-len / 2, -len * 0.16);
  ctx.lineTo(-len / 2, len * 0.16);
  ctx.lineTo(-len * 0.05, len * 0.16);
  ctx.lineTo(-len * 0.05, len * 0.42);
  ctx.closePath();
  ctx.fillStyle = INK;
  ctx.fill();
  ctx.restore();
}

// A mouse, with the button that is meant lit up.
function mouse(ctx, x, y, size, lw, side) {
  const w = size * 0.74 - lw, h = size - lw, l = x + lw / 2, t = y - h / 2, r = w / 2;
  rounded(ctx, l, t, w, h, r);
  ctx.fillStyle = KEY;
  ctx.fill();
  if (side) {
    ctx.save();
    rounded(ctx, l, t, w, h, r);
    ctx.clip();
    ctx.fillStyle = LIT;
    ctx.fillRect(side === 'left' ? l : l + w / 2, t, w / 2, h * 0.42);
    ctx.restore();
  }
  rounded(ctx, l, t, w, h, r);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(l, t + h * 0.42);
  ctx.lineTo(l + w, t + h * 0.42);
  ctx.moveTo(l + w / 2, t);
  ctx.lineTo(l + w / 2, t + h * 0.42);
  ctx.lineWidth = lw * 0.8;
  ctx.stroke();
}

// ------------------------------------------------------------------------------------------------
// Bits
// ------------------------------------------------------------------------------------------------

function blank(ctx, x, y, size, lw) {
  rounded(ctx, x + lw / 2, y - size / 2 + lw / 2, size - lw, size - lw, size * 0.2);
  ctx.fillStyle = KEY;
  ctx.fill();
  ctx.stroke();
}

// A PlayStation face button's mark, in pale lines: cross, circle, square, or triangle.
function psMark(ctx, mark, cx, cy, size) {
  const r = size * 0.2;
  ctx.save();
  ctx.lineWidth = Math.max(1.5, size * 0.09);
  ctx.strokeStyle = PAPER;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  if (mark === 'cross') {
    ctx.moveTo(cx - r, cy - r); ctx.lineTo(cx + r, cy + r);
    ctx.moveTo(cx + r, cy - r); ctx.lineTo(cx - r, cy + r);
  } else if (mark === 'circle') {
    ctx.arc(cx, cy, r * 1.05, 0, Math.PI * 2);
  } else if (mark === 'square') {
    ctx.rect(cx - r * 0.9, cy - r * 0.9, r * 1.8, r * 1.8);
  } else {
    ctx.moveTo(cx, cy - r * 1.15);
    ctx.lineTo(cx + r * 1.1, cy + r * 0.8);
    ctx.lineTo(cx - r * 1.1, cy + r * 0.8);
    ctx.closePath();
  }
  ctx.stroke();
  ctx.restore();
}

function letter(ctx, text, cx, cy, px, color) {
  ctx.font = `bold ${Math.max(10, Math.round(px))}px ${SERIF}`;
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cx, cy);
}

function rounded(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
