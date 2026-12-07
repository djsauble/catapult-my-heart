// What must always be true of the dungeons (src/sim/dungeons.js), for the invariants of the rules'
// tests: test/sim.test.mjs and test/content.test.mjs both check it after every few steps.
import assert from 'node:assert/strict';
import { RULES, FACTIONS } from '../../src/sim/config.js';

// The room a player's units in dungeons take.
export function insidePop(g, p) {
  const units = FACTIONS[p.faction].units;
  let pop = 0;
  for (const d of g.dungeons) if (d.owner === p.id) for (const r of d.inside) pop += units[r.key].pop;
  return pop;
}

// The dungeons are all in order, and every party counts its units in them.
export function dungeonsHold(g, at = '') {
  const D = RULES.dungeon;
  g.dungeons.forEach((d, i) => {
    const where = `dungeon ${i} (${d.state}) ${at}`;
    assert.equal(d.index, i);
    assert.ok(['open', 'busy', 'shut'].includes(d.state), where);
    assert.ok(Number.isInteger(d.level) && d.level >= 1 && d.level <= D.maxLevel, `${where}: level ${d.level}`);
    assert.ok(Number.isFinite(d.hp) && d.hp >= 0 && d.hp <= d.maxHp + 1e-6, `${where}: monster ${d.hp}/${d.maxHp}`);
    assert.ok(Number.isFinite(d.fightT) && d.fightT >= 0 && d.fightT < D.tick, `${where}: fight clock ${d.fightT}`);
    if (d.state === 'busy') {
      assert.ok(d.inside.length > 0 && d.owner !== null && g.players[d.owner].alive, `${where}: busy with nobody`);
    } else {
      assert.deepEqual([d.inside.length, d.owner], [0, null], `${where}: nobody is in an open or shut dungeon`);
    }
    if (d.state === 'shut') assert.ok(d.shutLeft > 0 && d.shutLeft <= D.restock, `${where}: shut for ${d.shutLeft}`);
    else assert.equal(d.shutLeft, 0, where);
    let rank = 0;
    for (const r of d.inside) {
      const def = FACTIONS[g.players[d.owner].faction].units[r.key];
      assert.ok(def && def.buyable && !def.tags.includes('summon'), `${where}: a ${r.key} went in`);
      assert.ok(Number.isFinite(r.hp) && r.hp > 0 && r.hp <= r.maxHp + 1e-6, `${where}: ${r.key} ${r.hp}/${r.maxHp}`);
      assert.ok([0, 1, 2].includes(r.party) && typeof r.armored === 'boolean', where);
      // Front first: melee, then shooters, then siege.
      const k = def.tags.includes('siege') ? 2 : def.range > 0 || def.tags.includes('support') ? 1 : 0;
      assert.ok(k >= rank, `${where}: ${r.key} is in front of something that should be in front of it`);
      rank = k;
    }
  });
  for (const p of g.players) {
    p.parties.forEach((party, i) => {
      let inside = 0;
      for (const d of g.dungeons) if (d.owner === p.id) for (const r of d.inside) if (r.party === i) inside++;
      const out = g.units.filter((u) => u.owner === p.id && u.party === i).length;
      assert.equal(party.inside, inside, `player ${p.id} party ${i} has ${inside} in a dungeon ${at}`);
      assert.equal(party.count, out + inside, `player ${p.id} party ${i} counts ${party.count} of ${out} out and ${inside} in ${at}`);
      assert.equal(party.state === 'delving', inside > 0, `player ${p.id} party ${i} is ${party.state} with ${inside} in ${at}`);
      const den = party.order && party.order.dungeon !== undefined ? g.dungeons[party.order.dungeon] : null;
      if (den) assert.deepEqual([party.order.x, party.order.y], [den.x, den.y], `an order into a dungeon is to its door ${at}`);
    });
  }
}
