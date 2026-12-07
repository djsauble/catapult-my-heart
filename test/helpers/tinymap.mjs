// A small map for tests: two keeps, a straight road through a middle zone, and a longer road around the side.
// It follows the same shape as the real maps in src/sim/maps.js.
export const TINY = {
  id: 'tiny', name: 'Tiny Test Field', mode: '1v1', theme: 'meadow', blurb: 'For tests.',
  width: 1400, height: 1800,
  slots: [
    { team: 0, kind: 'human', node: 'k0', keep: { x: 700, y: 1640 } },
    { team: 1, kind: 'bot', node: 'k1', keep: { x: 700, y: 160 } },
  ],
  nodes: {
    k0: { x: 700, y: 1500 },
    k1: { x: 700, y: 300 },
    mid: { x: 700, y: 900, name: 'the Middle' },
    side: { x: 220, y: 900, name: 'the Long Way' },
  },
  edges: [
    { a: 'k0', b: 'mid' },
    { a: 'mid', b: 'k1' },
    { a: 'k0', b: 'side', via: [{ x: 300, y: 1350 }] },
    { a: 'side', b: 'k1', via: [{ x: 300, y: 450 }] },
  ],
  zones: [
    { id: 'home0', name: 'South Yard', x: 700, y: 1500, r: 330, home: 0, spots: [{ x: 500, y: 1560 }, { x: 900, y: 1560 }, { x: 520, y: 1690 }, { x: 880, y: 1690 }] },
    { id: 'home1', name: 'North Yard', x: 700, y: 300, r: 330, home: 1, spots: [{ x: 500, y: 240 }, { x: 900, y: 240 }, { x: 520, y: 110 }, { x: 880, y: 110 }] },
    { id: 'mid', name: 'The Middle', x: 700, y: 900, r: 260, spots: [{ x: 540, y: 900 }, { x: 860, y: 900 }, { x: 860, y: 1040 }] },
  ],
  features: [],
};

// TINY with a dungeon's door out east of the middle, as far from one keep as from the other, for
// the dungeon tests. TINY itself has none, so it plays as it always did.
export const TINY_DEN = {
  ...TINY, id: 'tinyden', name: 'Tiny Test Field, with a Cellar',
  dungeons: [{ id: 'cellar', name: 'the Test Cellar', x: 1100, y: 900 }],
};

// TINY stretched out to twice the walk, for the terrain effects (src/sim/effects.js): a long straight
// road from gate to gate through a middle zone at (700, 1600), and a longer road round the west side.
// Its halves are TINY's, more or less, mirrored. Room for a sandstorm, and a long enough road for
// pigs. It has no effect of its own: tests give it one ({ ...LONG, effect }).
export const LONG = {
  id: 'long', name: 'Long Test Field', mode: '1v1', theme: 'meadow', blurb: 'For tests.',
  width: 1400, height: 3200,
  slots: [
    { team: 0, kind: 'human', node: 'k0', keep: { x: 700, y: 3040 } },
    { team: 1, kind: 'bot', node: 'k1', keep: { x: 700, y: 160 } },
  ],
  nodes: {
    k0: { x: 700, y: 2900 },
    k1: { x: 700, y: 300 },
    mid: { x: 700, y: 1600, name: 'the Middle' },
    side: { x: 220, y: 1600, name: 'the Long Way' },
  },
  edges: [
    { a: 'k0', b: 'mid' },
    { a: 'mid', b: 'k1' },
    { a: 'k0', b: 'side', via: [{ x: 300, y: 2750 }, { x: 220, y: 2200 }] },
    { a: 'side', b: 'k1', via: [{ x: 220, y: 1000 }, { x: 300, y: 450 }] },
  ],
  zones: [
    { id: 'home0', name: 'South Yard', x: 700, y: 2900, r: 330, home: 0, spots: [{ x: 510, y: 2975 }, { x: 900, y: 2960 }, { x: 520, y: 3090 }, { x: 880, y: 3090 }] },
    { id: 'home1', name: 'North Yard', x: 700, y: 300, r: 330, home: 1, spots: [{ x: 510, y: 225 }, { x: 900, y: 240 }, { x: 520, y: 110 }, { x: 880, y: 110 }] },
    { id: 'mid', name: 'The Middle', x: 700, y: 1600, r: 260, spots: [{ x: 540, y: 1600 }, { x: 860, y: 1600 }, { x: 860, y: 1740 }] },
  ],
  features: [],
};
