// A player's numbers: everything that upgrades, static abilities, and special buildings change.
// They live in player.mods and are made fresh by refreshMods() whenever something that feeds them
// changes: an upgrade, a building finished, fallen, or wrapped in vines (or out of them), or
// anything the special rules care about.
import { RULES, FACTIONS, UPGRADES } from './config.js';
import { hooks } from './specials.js';

export function makeMods(game, p) {
  const lvl = (id) => p.upgrades[id] || 0;
  const U = UPGRADES;
  const mods = {
    unitDmg: 1 + U.b_blades.amount * lvl('b_blades'),     // harm units do
    unitHp: 1 + U.b_armor.amount * lvl('b_armor'),        // units' health
    unitSpeed: 1 + U.b_boots.amount * lvl('b_boots'),     // how fast units walk
    idle: 1 + U.b_income.amount * lvl('b_income'),        // idle income
    mine: 1 + U.b_mines.amount * lvl('b_mines'),          // what each mine digs
    towerRange: 1 + U.b_towers.amount * lvl('b_towers'),  // towers and the keep
    towerDmg: 1 + U.b_towers.amount * lvl('b_towers'),
    buildingHp: 1 + U.b_bricks.amount * lvl('b_bricks'),
    trainSpeed: 1 + U.b_bunks.amount * lvl('b_bunks'),    // barracks
    troopRoom: U.b_bunks.room * lvl('b_bunks'),           // more barracks troops alive at once
    popCap: RULES.popCap + U.b_muster.room * lvl('b_muster'),
    actionCd: Math.pow(1 - U.b_quick.amount, lvl('b_quick')),
    superCd: 1,       // the super's cooldown, as a share (Quick Thinking is for the action alone)
    shotDmg: 1,       // harm that shooters, towers, and the keep do, on top of the rest
    loot: 1 + U.b_loot.amount * lvl('b_loot'),            // bounties
    unitCost: Math.pow(1 - U.b_bulk.amount, lvl('b_bulk')),
    buildCost: 1,     // every building
    discount: 1,      // everything you buy
    costBy: {},       // a cost multiplier for one unit key or building kind
    rangeBy: {},      // a range multiplier for one unit key, a common base key, or a building kind
    income: 0,        // extra money a second, flat
    regrow: null,     // Regrowth: { calm, rate }, or null
    burst: null,      // Unstable: { dmg, radius }, or null
    buildingDmg: 1,   // harm units do to buildings, on top of the rest (Orange Teeth)
    biteBack: 0,      // the share of the harm a blow does up close that its unit gets back as health (Midnight Snack)
    believe: 0,       // the odds a blow or shot goes right through a unit (Hard to Believe)
  };
  hooks.mods(game, p, mods);
  return mods;
}

// Makes a player's mods fresh, and brings their units, buildings, and action up to date.
export function refreshMods(game, p) {
  const old = p.mods;
  const mods = makeMods(game, p);
  p.mods = mods;
  p.popCap = mods.popCap;
  const fa = FACTIONS[p.faction].action;
  p.action.max = fa.cooldown * mods.actionCd;
  if (p.action.cooldown > p.action.max) p.action.cooldown = p.action.max;
  // For the HUD: the ring to draw at the cursor, and how far Call to Arms can shout.
  p.action.strong = (p.upgrades.s_action || 0) > 0;
  p.action.radius = p.action.strong && fa.strongRadius ? fa.strongRadius : fa.radius;
  p.action.reach = fa.reach || 0;
  // The super, likewise.
  const fs = FACTIONS[p.faction].super;
  p.super.max = fs.cooldown * mods.superCd;
  if (p.super.cooldown > p.super.max) p.super.cooldown = p.super.max;
  p.super.radius = fs.radius;
  const unitRatio = old ? mods.unitHp / old.unitHp : 1;
  const buildingRatio = old ? mods.buildingHp / old.buildingHp : 1;
  for (const u of game.units) {
    if (u.dead || u.owner !== p.id) continue;
    if (unitRatio !== 1) { u.maxHp *= unitRatio; u.hp *= unitRatio; }
    refreshUnit(game, u);
  }
  // Units in a dungeon are records there (dungeons.js), and their health goes up or down alike.
  if (unitRatio !== 1 && game.dungeons) {
    for (const d of game.dungeons) {
      if (d.owner !== p.id) continue;
      for (const r of d.inside) { r.maxHp *= unitRatio; r.hp *= unitRatio; }
    }
  }
  if (buildingRatio !== 1) {
    for (const b of game.buildings) {
      if (b.dead || b.owner !== p.id) continue;
      b.maxHp *= buildingRatio;
      b.hp *= buildingRatio;
    }
  }
}

// A unit's numbers that depend on its owner's mods, and on the fog (game.fog, a terrain effect:
// a shooter sees and shoots only a share as far while it lasts, and effects.js makes every unit
// fresh when it comes and goes). Kept on the unit so the hot loops stay quick.
export function refreshUnit(game, u) {
  const def = u.def;
  const mods = game.players[u.owner].mods;
  const by = mods.rangeBy;
  const mul = by[u.type] ?? (def.base ? by[def.base] : undefined) ?? 1;
  const fog = game.fog > 0 ? RULES.effects.fog.range : 1;
  u.ranged = def.range > 0;
  u.range = def.range * mul * fog;
  u.reach = RULES.meleeReach + (def.traits.reach || 0);
  u.notice = u.ranged ? u.range + RULES.noticeRanged : RULES.noticeMelee;
  u.minRange = def.traits.minRange || 0;
  u.fights = def.dmg > 0 && !def.tags.includes('support');
  u.flies = !!def.traits.flies;   // over walls and buildings, as if they were not there
}
