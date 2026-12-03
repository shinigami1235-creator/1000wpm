// Checks the combo rules (js/app/combat/combo.js, COMBAT.md): tiers, the protection floors a typo
// drops you to, the two-floor drop from an unblocked hit, and the perks and spells that change them.
// node tools/net/combo-test.js
const load = require('./load');
const { Combat } = load(['js/app/combat/specials.js']);
let pass = 0, fail = 0;
const ok = (c, msg) => { if (c) pass++; else { fail++; console.log('FAIL', msg); } };
const eq = (a, b, msg) => ok(a === b, `${msg}: got ${a}, want ${b}`);

// the floor list is one constant
eq(Combat.COMBO_FLOORS.join(','), '0,10,25,50,75,100,150,200', 'floors');

// a typo: the highest floor under the combo (Gid's examples, 28 Nov 2026)
for (const [from, to] of [[99, 75], [75, 50], [60, 50], [30, 25], [12, 10], [10, 0], [9, 0], [1, 0], [0, 0],
  [100, 75], [101, 100], [150, 100], [199, 150], [200, 150], [230, 200], [300, 200], [301, 300], [450, 400], [1000, 900]]) {
  const c = Combat.Combo();
  c.set(from);
  eq(c.drop().combo, to, `typo at ${from}`);
}

// an unblocked hit: two floors down
for (const [from, to] of [[99, 50], [75, 25], [60, 25], [26, 10], [12, 0], [5, 0], [0, 0], [230, 150], [350, 200]]) {
  const c = Combat.Combo();
  c.set(from);
  eq(c.hit().combo, to, `hit at ${from}`);
}

// tiers, and whether a drop crosses one
{
  const c = Combat.Combo();
  for (const [n, t] of [[0, 0], [9, 0], [10, 1], [24, 1], [25, 2], [49, 2], [50, 3], [99, 3], [100, 4], [199, 4], [200, 5], [999, 5]]) eq(c.tierOf(n), t, `tier of ${n}`);
  c.set(99); let r = c.drop(); ok(!r.down && r.tier === 3, '99 -> 75 stays Overdrive');
  r = c.drop(); ok(!r.down && r.tier === 3, '75 -> 50 stays Overdrive');
  r = c.drop(); ok(r.down && r.tier === 2, '50 -> 25 drops to Surge');
  ok(c.state().best === 99, 'best kept');
  c.set(5); r = c.break(); eq(r.combo, 0, 'break still goes to 0');
}

// the engine: typo, wrong word, fizzle and hurt
function eng(extra = {}) { let t = 0; const me = Combat.create({ now: () => t, rng: () => 0.5, ...extra }); return { me, at: v => { t = v; } }; }
{
  const { me } = eng();
  me.debug.setCombo(99);
  const ev = []; me.on('*', (n, p) => ev.push([n, p]));
  me.word({ letters: 5, clean: false, ms: 900 });
  eq(me.state().combo, 75, 'engine typo 99');
  const m = ev.find(e => e[0] === 'miss');
  ok(m && m[1].from === 99 && m[1].combo === 75 && m[1].tier === 3, 'miss event carries 99 -> 75');
  ok(!ev.some(e => e[0] === 'tierDown'), 'no tierDown for 99 -> 75');
  ev.length = 0;
  ok(!me.hurt('slam').blocked, 'hurt not blocked');
  eq(me.state().combo, 25, 'engine hurt 75 -> 25');
  const h = ev.find(e => e[0] === 'miss');
  ok(h && h[1].reason === 'hurt' && h[1].combo === 25 && h[1].from === 75 && h[1].tier === 2, 'hurt miss event carries the new combo');
  const d = ev.find(e => e[0] === 'tierDown');
  ok(d && d[1].tier === 2 && d[1].reason === 'hurt', 'tierDown on 75 -> 25');
  me.miss('wrong'); eq(me.state().combo, 10, 'wrong word 25 -> 10');
  me.miss('wrong'); eq(me.state().combo, 0, 'wrong word 10 -> 0');
}
// safe mode still blocks the hit and keeps the combo
{
  const { me } = eng();
  me.debug.setCombo(60);
  me.debug.offer(['safe-mode']);
  me.cast('safe mode', { clean: true });
  ok(me.hurt('slam').blocked, 'safe mode blocks');
  eq(me.state().combo, 61, 'combo kept through a ward (+1 for the cast)');
}
// quantum split takes the typo
{
  const { me } = eng();
  me.debug.setCombo(40);
  me.debug.offer(['quantum-split']);
  me.cast('quantum split', { clean: true });
  me.miss('typo');
  eq(me.state().combo, 41, 'quantum split keeps it');
  me.miss('typo'); me.miss('typo');
  eq(me.state().combo, 25, 'after the charges a typo drops a floor');
}
// a fizzle is a typo too
{
  const { me } = eng();
  me.debug.setCombo(80);
  me.debug.offer(['data-spike']);
  me.cast('data spike', { clean: false });
  eq(me.state().combo, 75, 'fizzle at 80 -> 75');
}
// Sentinel keeps one typo in its window, then the floor rule
{
  const { me, at } = eng({ perks: { division: 'sentinel', rank: 1 } });
  me.debug.setCombo(99);
  me.miss('typo'); eq(me.state().combo, 99, 'sentinel keeps the first typo');
  at(1000); me.miss('typo'); eq(me.state().combo, 75, 'sentinel second typo drops a floor');
  at(1000); me.hurt('slam'); eq(me.state().combo, 25, 'sentinel does not stop a hit');
}
// Ghost: tiers come sooner, floors stay where they are
{
  const { me } = eng({ perks: { division: 'ghost', rank: 1 } });
  eq(me.tiers.map(t => t.at).join(','), '0,9,21,43,85,170', 'ghost tiers');
  me.debug.setCombo(9); eq(me.state().tier, 1, 'ghost Pulse at 9');
  me.miss('typo'); eq(me.state().combo, 0, 'ghost typo at 9 -> 0');
  me.debug.setCombo(90); eq(me.state().tier, 4, 'ghost Meltdown at 90');
  me.miss('typo'); eq(me.state().combo, 75, 'ghost typo at 90 -> 75');
  eq(me.state().tier, 3, 'ghost back in Overdrive');
}
// a mode can pass its own floors
{
  const { me } = eng({ floors: [0, 10, 25, 50, 100, 200] });
  me.debug.setCombo(99); me.miss('typo'); eq(me.state().combo, 50, 'custom floors');
}

// combo rules (Combat.RULES, 30 Nov 2026): forgiving, strict and perfect
{
  eq(Combat.ruleOf('nope'), 'strict', 'unknown rule is strict');
  eq(Combat.wordClean('forgiving', false, true), true, 'forgiving: a fixed typo in a right word is clean');
  eq(Combat.wordClean('forgiving', true, false), false, 'forgiving: a wrong word is never clean');
  eq(Combat.wordClean('strict', false, true), false, 'strict: a fixed typo is not clean');
  eq(Combat.wordClean('perfect', true, true), true, 'perfect: no wrong key is clean');
  // strict (the default): a fixed typo drops a floor when the word is sent
  { const { me } = eng(); me.debug.setCombo(42); me.key(false); eq(me.state().combo, 42, 'strict: a wrong key alone keeps 42');
    me.word({ letters: 5, clean: false }); eq(me.state().combo, 25, 'strict: the fixed word drops 42 to 25'); eq(me.rule, 'strict', 'default rule'); }
  // forgiving: the same word costs nothing, a wrong word still drops a floor, accuracy still counts the key
  { const { me } = eng({ rule: 'forgiving' }); me.debug.setCombo(42); me.key(false); me.word({ letters: 5, clean: false });
    eq(me.state().combo, 43, 'forgiving: a fixed typo adds one'); ok(me.acc() < 1, 'forgiving: accuracy counts the wrong key');
    me.miss('wrong'); eq(me.state().combo, 25, 'forgiving: a wrong word drops 43 to 25'); }
  // perfect: the wrong key breaks it at once, the word adds nothing more, the next word starts again
  { const { me } = eng({ rule: 'perfect' }); me.debug.setCombo(42); me.key(true); me.key(false);
    eq(me.state().combo, 0, 'perfect: a wrong key breaks 42 to 0'); me.key(false); eq(me.state().combo, 0, 'perfect: one break per word');
    me.word({ letters: 5, clean: false }); eq(me.state().combo, 0, 'perfect: the fixed word adds nothing');
    me.key(true); me.word({ letters: 5, clean: true }); eq(me.state().combo, 1, 'perfect: the next clean word counts');
    me.debug.setCombo(30); me.miss('wrong'); eq(me.state().combo, 0, 'perfect: a wrong word breaks to 0');
    me.debug.setCombo(30); me.hurt('slam'); eq(me.state().combo, 10, 'perfect: a hit still drops two floors'); }
  // perfect with a combo shield on: the shield keeps it
  { const { me } = eng({ rule: 'perfect' }); me.debug.setCombo(42); me.start('cshield', { ms: 5000 }); me.key(false); eq(me.state().combo, 42, 'perfect: combo shield keeps it'); }
}
// score by rule (Gid, 1 Dec 2026): Forgiving x0.80 at 90% raw accuracy or less, easing to x0.95 at 100%
{
  eq(Combat.ruleScore('forgiving', 0.85), 0.8, 'forgiving 85%'); eq(Combat.ruleScore('forgiving', 90), 0.8, 'forgiving 90% (a percentage)');
  eq(Combat.ruleScore('forgiving', 0.95), 0.875, 'forgiving 95%'); eq(Combat.ruleScore('forgiving', 1), 0.95, 'forgiving 100%');
  ok(Combat.ruleScore('forgiving', 1) < Combat.ruleScore('strict', 1), 'a flawless forgiving run stays under strict');
  eq(Combat.ruleScore('strict', 0.9), 1, 'strict'); eq(Combat.ruleScore('perfect', 0.9), 1.15, 'perfect');
  // forgiving's tiers count for less (soft): Pulse x1.5 at soft 0.5 deals like x1.25
  const a = eng({ rule: 'forgiving', soft: 0.5 }).me, b = eng().me;
  a.debug.setCombo(15); b.debug.setCombo(15);
  eq(a.word({ letters: 10 }).amount, 13, 'soft 0.5 at Pulse'); eq(b.word({ letters: 10 }).amount, 15, 'strict at Pulse');
}
// party (1 Dec 2026): each player's own rule, and word effects placed on the rules side
{
  const G = load([]);
  const W = 'time year people way day man thing life child world school state family'.split(' ');
  const words = sd => { const r = G.NetCore.rng(sd); return Array.from({ length: 300 }, () => W[Math.floor(r() * W.length)]); };
  const players = [{ id: 'me', name: 'me', role: 'striker', rule: 'forgiving', fx: { ids: ['fog', 'mirror', 'vanish', 'scramble'], rate: 1 / 15 } }, { id: 'b', name: 'b', role: 'support' }];
  const run = G.PartyRules.run({ seed: 'fx', run: 'relay', difficulty: 'normal', players, words: (id, f) => words(id + f), counters: () => ['firewall', 'reboot'] });
  const bots = new Map(players.map(p => [p.id, G.NetBot.create({ wpm: 70, acc: 0.94, seed: 's' + p.id })]));
  let t = 0, close = 0, seenPos = new Set();
  while (!run.result() && t < 300000) {
    t += 25; run.advance(t); const st = run.state();
    for (const p of st.players) for (const k of bots.get(p.id).step(t, G.PartyRules.view(st, p.id, run.words(p.id)))) run.input(p.id, k.k, k.t);
    const me = st.players.find(p => p.id === 'me');
    for (const f of me.fx) { const k = st.fight + ':' + f.pos; if (!seenPos.has(k)) { seenPos.add(k); if (f.pos - me.idx < 3) close++; } }
  }
  const st = run.state(), me = st.players.find(p => p.id === 'me');
  eq(me.rule, 'forgiving', 'party: the player keeps their rule'); eq(st.players.find(p => p.id === 'b').rule, 'strict', 'party: a bot plays strict');
  ok(seenPos.size > 5, `party: effects placed (${seenPos.size})`); eq(close, 0, 'party: no effect lands closer than 3 words');
  ok((run.result() || { players: [] }).players.find(p => p.id === 'me').fxWords > 0, 'party: effect words typed clean hit harder');
}
// Hits drop your combo (Art via Gid, 3 Dec 2026): off keeps the combo, on (and left out) drops two floors
{
  const { me } = eng({ hitBreak: false });
  me.debug.setCombo(40);
  const r = me.hurt('slam');
  ok(!r.blocked && r.kept, 'hitBreak off: the hit lands and is marked kept'); eq(me.state().combo, 40, 'hitBreak off: combo stays');
  const b = eng({ hitBreak: true }); b.me.debug.setCombo(40); b.me.hurt('slam'); eq(b.me.state().combo, 10, 'hitBreak on: two floors');
  const d = eng(); d.me.debug.setCombo(40); d.me.hurt('slam'); eq(d.me.state().combo, 10, 'hitBreak left out: two floors');
  eq(Combat.hitScore(true), 1.1, 'score x1.10 with it on'); eq(Combat.hitScore(false), 1, 'score x1 with it off');
}
// the lead-in to the selector: 1.2 s where nothing hurts, then the cards; a hold keeps it back until the big attack is over
{
  let hold = false;
  const E = eng({ select: true, hitBreak: true, holdSelect: () => hold });
  const ev = []; for (const n of ['selectSoon', 'select', 'reorient']) E.me.on(n, e => ev.push(n));
  E.at(1000); E.me.debug.setCombo(9); E.me.word({ letters: 4, clean: true });
  eq(ev.join(','), 'selectSoon', 'combo 10: the lead-in starts, no cards yet');
  ok(E.me.reorienting(), 'reorienting in the lead-in');
  const r = E.me.hurt('slam'); ok(r.blocked && r.reorient, 'a hit in the lead-in is negated'); eq(E.me.state().combo, 10, 'and the combo stays');
  E.at(2100); E.me.tick(); ok(!E.me.state().select, 'still waiting at 1.1 s');
  E.at(2250); E.me.tick(); ok(!!E.me.state().select, 'cards open after 1.2 s'); ok(!E.me.reorienting(), 'lead-in over');
  E.me.skip('skip');
  hold = true; ev.length = 0;
  E.at(5000); E.me.debug.setCombo(24); E.me.word({ letters: 4, clean: true });
  eq(ev.length, 0, 'combo 25 during a big attack: nothing yet');
  E.at(7000); E.me.tick(); eq(ev.length, 0, 'still held');
  hold = false; E.at(7100); E.me.tick(); eq(ev.join(','), 'selectSoon', 'hold over: the lead-in starts');
  E.at(8400); E.me.tick(); eq(E.me.state().select && E.me.state().select.combo, 25, 'then the 25 cards');
  E.me.skip('skip'); ev.length = 0;
  // a big attack starting inside the lead-in sends it back to waiting
  E.at(9000); E.me.debug.setCombo(49); E.me.word({ letters: 4, clean: true });
  hold = true; E.at(9500); E.me.tick(); ok(!E.me.reorienting(), 'big attack in the lead-in: back to waiting');
  hold = false; E.at(9600); E.me.tick(); ok(E.me.reorienting(), 'and a fresh lead-in after it');
}
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
