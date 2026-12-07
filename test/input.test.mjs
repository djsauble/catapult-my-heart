// Tests for reading gamepads, the keyboard, and the mouse. Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Input, stick, BUTTONS, LABELS, deviceKind, deviceName } from '../src/input.js';

// A pretend page to listen to, and a pretend gamepad.
function rig() {
  const handlers = {};
  const target = { addEventListener: (type, fn) => { (handlers[type] ||= []).push(fn); } };
  const fire = (type, e = {}) => (handlers[type] || []).forEach((fn) => fn({ preventDefault() {}, ...e }));
  const pad = { connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
  const clock = { t: 0 };
  const input = new Input({ target, getGamepads: () => [pad], now: () => clock.t });
  return { input, fire, pad, clock };
}

test('a stick has slack in the middle and never pushes harder than 1', () => {
  assert.deepEqual(stick(0.1, 0.1), { x: 0, y: 0 });
  const full = stick(1, 0);
  assert.ok(Math.abs(full.x - 1) < 1e-9 && full.y === 0);
  const slant = stick(1, 1);
  assert.ok(Math.hypot(slant.x, slant.y) <= 1 + 1e-9);
  const light = stick(0.3, 0);
  assert.ok(light.x > 0 && light.x < 0.3);
});

test('the keyboard and each gamepad are devices', () => {
  const { input } = rig();
  assert.deepEqual(input.devices(), ['kbm', 'pad0']);
  assert.equal(deviceKind('pad0'), 'pad');
  assert.equal(deviceKind('kbm'), 'kbm');
  assert.equal(deviceName('pad1'), 'Gamepad 2');
  for (const name of BUTTONS) assert.ok(LABELS.pad[name] && LABELS.kbm[name], name);
});

test('a gamepad says what its buttons are called, so a PlayStation pad sees its own', () => {
  const { input, pad } = rig();
  assert.equal(input.poll('pad0').style, 'xbox', 'a pad with no name gets the Xbox names');
  pad.id = 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)';
  assert.equal(input.poll('pad0').style, 'ps');
  pad.id = 'Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)';
  assert.equal(input.poll('pad0').style, 'switch');
  assert.equal(input.poll('kbm').style, null, 'the keyboard has no pad style');
});

test('a tap or a pointer lifting counts as a gesture, so the band can start', () => {
  const { input, fire } = rig();
  let n = 0;
  input.onGesture = () => { n++; };
  fire('pointerup');
  fire('touchend');
  assert.equal(n, 2);
});

test('a gamepad button is pressed for one frame, held after, and released once', () => {
  const { input, pad } = rig();
  pad.buttons[7] = { pressed: false, value: 0.9 }; // the right trigger, squeezed
  pad.buttons[1] = { pressed: true, value: 1 };
  let s = input.poll('pad0');
  assert.ok(s.pressed.rt && s.held.rt && s.pressed.b && !s.pressed.a);
  s = input.poll('pad0');
  assert.ok(!s.pressed.rt && s.held.rt);
  pad.buttons[7] = { pressed: false, value: 0 };
  s = input.poll('pad0');
  assert.ok(s.released.rt && !s.held.rt);
  assert.equal(s.pointer, null);
});

test('sticks move the view and the cursor', () => {
  const { input, pad } = rig();
  pad.axes = [1, 0, 0, -1];
  const s = input.poll('pad0');
  assert.ok(s.move.x > 0.99 && s.move.y === 0);
  assert.ok(s.aim.y < -0.99 && s.aim.x === 0);
});

test('keys and the mouse stand in for a gamepad', () => {
  const { input, fire } = rig();
  fire('keydown', { code: 'KeyW' });
  fire('keydown', { code: 'KeyD' });
  fire('keydown', { code: 'Digit2' });
  fire('mousemove', { clientX: 300, clientY: 200 });
  fire('mousedown', { button: 0, clientX: 300, clientY: 200 });
  let s = input.poll('kbm');
  assert.ok(s.move.x > 0.7 && s.move.y < -0.7 && Math.hypot(s.move.x, s.move.y) <= 1 + 1e-9);
  assert.ok(s.pressed.y && s.pressed.rt && !s.pressed.b);
  assert.deepEqual(s.pointer, { x: 300, y: 200, moved: true });
  input.endFrame();
  fire('mouseup', { button: 0 });
  fire('mousedown', { button: 2, clientX: 300, clientY: 200 });
  fire('keyup', { code: 'Digit2' });
  s = input.poll('kbm');
  assert.ok(s.released.rt && s.pressed.lt && s.released.y);
  assert.equal(s.pointer.moved, false);
});

test('the super is the Back button on a gamepad and R on the keyboard; Tab is only back', () => {
  const { input, pad, fire } = rig();
  pad.buttons[8] = { pressed: true, value: 1 };
  let s = input.poll('pad0');
  assert.ok(s.pressed.super && s.pressed.back, 'one pad button: back in the menus, the super in a fight');
  assert.equal(LABELS.pad.super, 'Back');
  fire('keydown', { code: 'KeyR' });
  s = input.poll('kbm');
  assert.ok(s.pressed.super && !s.pressed.back);
  assert.equal(LABELS.kbm.super, 'R');
  input.endFrame();
  fire('keyup', { code: 'KeyR' });
  fire('keydown', { code: 'Tab' });
  s = input.poll('kbm');
  assert.ok(s.pressed.back && !s.held.super);
  assert.ok(BUTTONS.includes('super'));
});

test('the mouse wheel zooms, one notch a frame', () => {
  const { input, fire } = rig();
  fire('wheel', { deltaY: -120 });
  let s = input.poll('kbm');
  assert.ok(s.pressed.up && !s.pressed.down);
  input.endFrame();
  s = input.poll('kbm');
  assert.ok(!s.held.up);
});

test('a held direction steps a menu once, then again after a pause', () => {
  const { input, pad, clock } = rig();
  pad.axes = [0, 0.9, 0, 0];
  assert.ok(input.poll('pad0').nav.down);
  clock.t = 0.2;
  assert.ok(!input.poll('pad0').nav.down);
  clock.t = 0.4;
  assert.ok(input.poll('pad0').nav.down);
  clock.t = 0.45;
  assert.ok(!input.poll('pad0').nav.down);
  clock.t = 0.56;
  assert.ok(input.poll('pad0').nav.down);
  pad.axes = [0, 0, 0, 0];
  pad.buttons[14] = { pressed: true, value: 1 };
  clock.t = 0.6;
  const s = input.poll('pad0');
  assert.ok(s.nav.left && !s.nav.down);
});

test('typing in a text box is left alone, and losing focus lets go of every key', () => {
  const { input, fire } = rig();
  fire('keydown', { code: 'Space', target: { tagName: 'INPUT' } });
  assert.ok(!input.poll('kbm').held.a);
  fire('keydown', { code: 'Space' });
  assert.ok(input.poll('kbm').held.a);
  fire('blur');
  assert.ok(!input.poll('kbm').held.a);
});
