// Combo tracker. Every clean word adds one. A typo drops the combo to the floor below it
// (Combat.COMBO_FLOORS: 99 -> 75, 60 -> 50, 12 -> 10, 10 -> 0), so one slip never throws a long
// run away (Gid, 28 Nov 2026). An attack you didn't block drops it two floors (99 -> 50).
//   const c = Combat.Combo({ tiers, floors });
//   c.add()    -> { combo, tier, from, up }     a clean word
//   c.drop()   -> { combo, tier, from, down }   a typo: one floor down
//   c.hit()    -> { combo, tier, from, down }   an unblocked hit: two floors down
//   c.break()  -> { combo, tier, from, down }   back to 0
//   c.set(n), c.state(), c.tierOf(n), c.floorBelow(n)
window.Combat = window.Combat || {};
// Art's combo levels (2026-11-25): names, colours and multipliers are his.
Combat.TIERS = [
  { at: 0, name: 'Bolt', mult: 1, color: null },
  { at: 10, name: 'Pulse', mult: 1.5, color: '#2fe07a' },
  { at: 25, name: 'Surge', mult: 2, color: '#38b6ff' },
  { at: 50, name: 'Overdrive', mult: 3, color: '#a35bff' },
  { at: 100, name: 'Meltdown', mult: 5, color: '#ffb020' },
  { at: 200, name: 'Zero Limit', mult: 8, color: '#ff4d5e' },
];
// Boss HP in each mode is multiplied by these, since Art's tiers (x1.5 to x8) and the combo floors
// (28 Nov 2026) deal more than the old game did. Each number came from its mode's balance tool,
// matched to the fight times before the floors (tools/superboss/balance.js: 1.1 -> 1.5;
// tools/net/party-balance.js and tools/rush/sim.js moved 3% or less, so those stay). The World Boss has
// no fight tool: tools/net/combo-walk.js gives 1.6x to 2.1x the combo damage over a 300 to 600 word
// session at 93% to 97% clean words, so it went from 1.5 to 2.6 (the middle, 1.75x).
Combat.HP_SCALE = { boss: 2.6, rush: 1.3, superboss: 1.5, party: 1 };
Combat.hpScale = mode => (Combat.HP_SCALE && Combat.HP_SCALE[mode]) || 1;
// Combo protection (Gid, 28 Nov 2026): where a typo drops you to. The highest floor under your
// combo, and above the last one every 100 more (300, 400, ...).
Combat.COMBO_FLOORS = [0, 10, 25, 50, 75, 100, 150, 200];
Combat.comboFloorBelow = (n, floors = Combat.COMBO_FLOORS) => {
  const top = floors[floors.length - 1];
  if (n > top) return Math.max(top, Math.ceil(n / 100) * 100 - 100);
  let f = 0;
  for (const x of floors) if (x < n) f = x;
  return f;
};
Combat.Combo = function Combo(opts = {}) {
  const tiers = opts.tiers || Combat.TIERS;
  const floors = opts.floors || Combat.COMBO_FLOORS;
  let combo = 0, best = 0;
  const tierOf = n => { let t = 0; for (let i = 0; i < tiers.length; i++) if (n >= tiers[i].at) t = i; return t; };
  const floorBelow = n => Combat.comboFloorBelow(n, floors);
  function move(n) {
    const from = combo, t0 = tierOf(from);
    combo = Math.max(0, n);
    best = Math.max(best, combo);
    const tier = tierOf(combo);
    return { combo, tier, from, up: tier > t0, down: tier < t0 };
  }
  return {
    add: () => move(combo + 1),
    drop: () => move(floorBelow(combo)),
    hit: () => move(floorBelow(floorBelow(combo))),
    break: () => move(0),
    set: n => move(n),
    state: () => {
      const tier = tierOf(combo), next = tiers[tier + 1];
      return {
        combo, best, tier, name: tiers[tier].name, mult: tiers[tier].mult,
        next: next ? next.at : null,
        progress: next ? (combo - tiers[tier].at) / (next.at - tiers[tier].at) : 1,
      };
    },
    tierOf,
    floorBelow,
    tiers,
    floors,
    reset() { combo = 0; best = 0; },
  };
};
