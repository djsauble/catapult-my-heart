// The silly prizes at the end of a game (pickAwards in src/ui/overlays.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { pickAwards } from '../src/ui/overlays.js';
import { TURNED_UP } from '../src/words.js';

// A finished game with six seats. Each bot is clearly best at something; the people are best at
// nothing, the way a child who mostly watched the fight would be.
function fakeGame(humans) {
  const stats = (o) => ({ kills: 1, razed: 1, built: 1, zones: 1, trained: 5, lost: 1, actions: 1, spent: 100, ...o });
  const best = [{ kills: 40 }, { razed: 9 }, { built: 12 }, { zones: 6 }, { trained: 30 }, { lost: 25 }];
  const players = best.map((o, id) => ({
    id, kind: humans.includes(id) ? 'human' : 'bot', gold: 10, exiled: false,
    stats: humans.includes(id) ? stats({}) : stats(o),
  }));
  return { seed: 2, players, buildings: [] };
}

test('every person gets a prize, even when bots could fill every slot', () => {
  for (const humans of [[0], [0, 1], [1, 3], [0, 2, 4], [0, 1, 2, 3]]) {
    const game = fakeGame(humans);
    const prizes = pickAwards(game, humans);
    for (const id of humans) assert.ok(prizes.some((r) => r.player === id), `person ${id} of ${humans} gets a prize`);
    assert.ok(prizes.length <= 4, 'four prizes at most');
  }
});

test('prizes for turning up come last, after the real ones', () => {
  const prizes = pickAwards(fakeGame([1, 3]), [1, 3]);
  const at = prizes.findIndex((r) => r.award === TURNED_UP);
  assert.ok(at >= 0, 'somebody turned up');
  assert.ok(prizes.slice(at).every((r) => r.award === TURNED_UP), 'none of the real prizes come after it');
});
