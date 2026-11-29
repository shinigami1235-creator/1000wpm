// node tools/boss/battery-test.js: the World Boss battery (js/app/battery.js) on a fake clock.
// Drain, recharge by the real clock, lockout, rush repair prices with the daily step and the midnight
// reset, the ad cap, exemptions, capacity, and the idle knockout never firing while the player types.
const B = require('../../js/app/battery.js');
const T = B.TUNE, MIN = 60000;
let fails = 0, n = 0;
const ok = (c, what) => { n++; if (!c) { fails++; console.log('FAIL', what); } };
const near = (a, b, e, what) => ok(Math.abs(a - b) <= e, `${what}: ${a} vs ${b}`);

function make(o = {}) {
  let t = o.t != null ? o.t : new Date(2026, 10, 29, 20, 0, 0).getTime(), saved = null, coins = o.coins != null ? o.coins : 100000;
  const env = {
    now: () => t, load: () => saved, save: s => { saved = JSON.parse(JSON.stringify(s)); },
    spend: x => { if (coins < x) return false; coins -= x; return true; },
    ad: o.ad || (() => Promise.resolve({ ok: true })), exempt: () => !!o.exempt, capacity: () => o.cap || 1,
  };
  const b = B.create(env);
  return { b, step: ms => { t += ms; }, at: v => { t = v; }, now: () => t, coins: () => coins, saved: () => saved };
}
// a raid of `mins` minutes, hits spread evenly; returns the minute the battery ran out, or null
function raid(k, id, mins, hitsPerMin) {
  k.b.start(id);
  let hitAcc = 0;
  for (let s = 0; s < mins * 60; s++) {
    k.step(1000);
    let r = k.b.drain(1000);
    hitAcc += hitsPerMin / 60;
    while (hitAcc >= 1) { hitAcc--; r = k.b.hit() || r; }
    if (r && r.empty) return (s + 1) / 60;
  }
  k.b.stop();
  return null;
}

(async () => {
  // drain: about 30 min for a normal raid, a bit less for a sloppy one
  // Gid: a full battery lasts 30 min of World Boss play and recharges by itself in 2 h
  ok(T.raidMin === 30 && T.rechargeMin === 120, `30 min / 2 h: ${T.raidMin} / ${T.rechargeMin}`);
  { const k = make(); ok(Math.round(k.b.info('pixel').minutes) === 30, `a full battery shows 30 min: ${k.b.info('pixel').minutes}`); }
  { const k = make(); const m = raid(k, 'pixel', 60, 0); near(m, 30, 0.05, 'no hits: empties at 30 min'); }
  { const k = make(); const m = raid(k, 'pixel', 60, 0.6); ok(m > 26.5 && m < 30, `a few hits (0.6 a min) cost a couple of minutes: ${m.toFixed(1)}`); console.log(`  0.6 hits/min: ${m.toFixed(1)} min`); }
  { const k = make(); const m = raid(k, 'pixel', 60, 3); ok(m > 18 && m < 26, `a lot of hits (3 a min) cost more: ${m.toFixed(1)}`); console.log(`  3 hits/min: ${m.toFixed(1)} min`); }
  // 0 to full in 2 h, half in 1 h, by the clock
  { const k = make(); k.b.knockout('nova'); near(k.b.info('nova').fullIn, 120 * MIN, 1000, 'empty: full in 2 h');
    k.step(60 * MIN); near(k.b.info('nova').level, 0.5, 1e-9, 'half after 1 h'); k.step(60 * MIN); ok(k.b.info('nova').level === 1, 'full after 2 h'); }
  { const k = make({ cap: 1.5 }); const m = raid(k, 'pixel', 90, 0); near(m, T.raidMin * 1.5, 0.05, 'capacity 1.5 lasts 1.5x'); }
  // warnings at 15% and 5%, once each
  { const k = make(); k.b.start('nova'); const seen = []; for (let s = 0; s < 40 * 60; s++) { k.step(1000); const r = k.b.drain(1000); if (r && r.warn) seen.push(r.warn); if (r && r.empty) break; }
    ok(seen.join() === '0.15,0.05', `warnings 0.15 then 0.05: ${seen}`); }

  // lockout and recharge by the clock
  { const k = make(); raid(k, 'kite', 60, 0);
    let i = k.b.info('kite'); ok(i.locked && i.level === 0, 'locked at 0');
    near(i.readyIn, T.unlock * T.rechargeMin * MIN, 1000, 'ready in 36 min');
    k.step(20 * MIN); i = k.b.info('kite'); ok(i.locked, 'still locked after 20 min'); near(i.level, 20 / T.rechargeMin, 1e-6, 'level after 20 min');
    k.step(17 * MIN); i = k.b.info('kite'); ok(!i.locked, 'usable after 37 min');
    k.step(200 * MIN); i = k.b.info('kite'); ok(i.level === 1 && i.fullIn === 0, 'full after 2 h');
    // the clock keeps going with the site closed: a new instance on the same save sees the same
    const k2 = make(); k2.b.knockout('beep'); const save = k2.saved(), t0 = k2.now();
    const k3 = make({ t: t0 + 60 * MIN }); k3.b._state(); // fresh instance
    const env3 = B.create({ now: () => t0 + 60 * MIN, load: () => save, save: () => {} });
    near(env3.info('beep').level, 0.5, 1e-6, 'recharges while closed (1 h = 50%)'); }
  // no recharge while raiding, and recharge again after stop
  { const k = make(); k.b.knockout('raze'); k.step(60 * MIN); k.b.start('raze'); const a = k.b.info('raze').level; k.step(10 * MIN); const b2 = k.b.info('raze').level; ok(Math.abs(a - b2) < 1e-9, 'no recharge while raiding'); k.b.stop(); k.step(12 * MIN); near(k.b.info('raze').level, a + 0.1, 1e-6, 'recharges after stop'); }
  // a bot that ran low but never flat is not locked
  { const k = make(); k.b.start('orbit'); k.step(1); k.b.drain(T.raidMin * MIN * 0.9); k.b.stop(); const i = k.b.info('orbit'); ok(!i.locked && i.level < 0.11, 'low but not locked'); }
  // a page reload mid-raid: the new page reads the save, the raid is over and the bot recharges from there
  { const k = make(); k.b.start('nova'); for (let s = 0; s < 10 * 60; s++) { k.step(1000); k.b.drain(1000); }
    const lv = k.b.info('nova').level, save = k.saved(), t0 = k.now();
    near(save.bots.nova.c, lv, 2 / (30 * 60), 'the save is at most 2 s behind the raid');
    const r1 = B.create({ now: () => t0, load: () => save, save: () => {} });
    near(r1.info('nova').level, lv, 0.002, `reload: same charge (${lv.toFixed(3)})`); ok(!r1.info('nova').raiding && !r1.live(), 'reload: not raiding any more');
    const r2 = B.create({ now: () => t0 + 12 * MIN, load: () => save, save: () => {} });
    near(r2.info('nova').level, lv + 0.1, 0.002, 'reload 12 min later: +10%'); }
  // drained flat mid-raid: out at once, under repair, recharging from that moment
  { const k = make(); k.b.start('kite'); k.step(1); let r = null; for (let s = 0; s < 31 * 60 && !(r && r.empty); s++) { k.step(1000); r = k.b.drain(1000); }
    ok(r && r.empty && !k.b.live() && k.b.info('kite').locked, 'flat mid-raid: out and locked');
    const save = k.saved(); ok(save.bots.kite.c === 0 && save.bots.kite.rep, 'flat mid-raid: saved at once');
    k.step(36 * MIN + 1000); ok(!k.b.info('kite').locked, 'flat mid-raid: usable 36 min later'); }
  // midnight during a lockout: the repair keeps counting, the price drops back to x1, the bot doesn't refill
  { const k = make({ t: new Date(2026, 10, 29, 23, 40).getTime() }); k.b.knockout('raze'); k.b.rush('raze'); k.b.knockout('raze');
    ok(k.b.price('raze').mult === 1.5, 'x1.5 at 23:40 after a repair');
    k.at(new Date(2026, 10, 30, 0, 10).getTime()); const i = k.b.info('raze'); near(i.level, 30 / 120, 1e-6, 'past midnight: 30 min of charge'); ok(i.locked, 'past midnight: still under repair');
    const p = k.b.price('raze'); ok(p.mult === 1 && p.price === 225, `past midnight: x1, 75% missing = 225: ${p.price}`);
    // a reload after midnight reads yesterday's count and resets it
    const save = { ...k.saved(), day: '2026-11-29', paid: 4 }; const r = B.create({ now: () => new Date(2026, 10, 30, 0, 10).getTime(), load: () => save, save: () => {} });
    ok(r.price('raze').mult === 1 && r.adsLeft() === T.adsPerDay, 'reload after midnight: x1 and 3 ads');
    // and a reload the same day keeps it
    const same = B.create({ now: () => new Date(2026, 10, 29, 23, 50).getTime(), load: () => ({ ...save, day: '2026-11-29', paid: 2 }), save: () => {} });
    ok(same.price('raze').mult === 2.25, 'reload the same day: still x2.25'); }
  // each bot has its own battery
  { const k = make(); k.b.knockout('pixel'); ok(k.b.info('nova').level === 1 && !k.b.info('nova').locked, 'other bots unaffected'); }

  // rush repair: price scales with what's missing and steps up each paid repair, resetting at midnight
  { const k = make({ t: new Date(2026, 10, 29, 22, 0).getTime() });
    k.b.knockout('pixel'); let p = k.b.price('pixel'); ok(p.price === 300 && p.mult === 1 && p.next === 1.5, `first full repair 300 x1: ${JSON.stringify(p)}`);
    let r = k.b.rush('pixel'); ok(r.ok && r.price === 300 && k.b.info('pixel').level === 1 && !k.b.info('pixel').locked, 'rush fills and unlocks');
    k.b.knockout('pixel'); p = k.b.price('pixel'); ok(p.price === 450 && p.mult === 1.5, `second repair x1.5 = 450: ${p.price}`); k.b.rush('pixel');
    k.b.knockout('pixel'); p = k.b.price('pixel'); ok(p.price === 675, `third x2.25 = 675: ${p.price}`);
    k.step(18 * MIN); p = k.b.price('pixel'); ok(p.price === 575, `less to repair costs less (85% missing at x2.25 = 573.75 -> 575): ${p.price}`);
    k.at(new Date(2026, 10, 29, 23, 59, 50).getTime()); k.b.knockout('pixel'); ok(k.b.price('pixel').price === 675, 'still x2.25 before midnight');
    k.at(new Date(2026, 10, 30, 0, 0, 5).getTime()); p = k.b.price('pixel'); ok(p.mult === 1 && p.paid === 0, 'midnight resets the step');
    ok(p.price === Math.max(T.minPrice, Math.ceil(T.repair * (1 - k.b.info('pixel').level) / 5) * 5), 'price after midnight is x1');
    // no coins, no repair
    const k2 = make({ coins: 100 }); k2.b.knockout('nova'); r = k2.b.rush('nova'); ok(!r.ok && r.reason === 'coins' && k2.b.info('nova').locked && k2.coins() === 100, 'short of coins: nothing happens');
    const k3 = make(); r = k3.b.rush('nova'); ok(!r.ok && r.reason === 'full', 'a full bot needs no repair');
    const k4 = make(); k4.b.start('nova'); k4.b.drain(T.raidMin * MIN * 0.005); k4.b.stop(); ok(k4.b.price('nova').price === T.minPrice, 'minimum price'); }

  // ads: +40%, three a day, resetting at midnight; a failed ad adds nothing
  { const k = make(); k.b.knockout('beep');
    let r = await k.b.watchAd('beep'); near(k.b.info('beep').level, 0.4, 1e-9, 'ad adds 40%'); ok(r.ok && !k.b.info('beep').locked, 'ad unlocks');
    await k.b.watchAd('beep'); r = await k.b.watchAd('beep'); ok(r.ok && k.b.info('beep').level === 1, 'third ad (capped at full)');
    k.b.knockout('beep'); r = await k.b.watchAd('beep'); ok(!r.ok && r.reason === 'cap' && k.b.adsLeft() === 0 && k.b.info('beep').level === 0, 'fourth ad refused');
    k.step(5 * 60 * MIN); ok(k.b.adsLeft() === 3, 'ads back after midnight');
    const kf = make({ ad: () => Promise.resolve({ ok: false }) }); kf.b.knockout('beep'); r = await kf.b.watchAd('beep'); ok(!r.ok && kf.b.info('beep').level === 0 && kf.b.adsLeft() === 3, 'failed ad: no charge, no count'); }

  // exemptions: Art and streamer mode never drain or lock
  { const k = make({ exempt: true }); const m = raid(k, 'pixel', 90, 5); ok(m === null && k.b.info('pixel').level === 1 && !k.b.info('pixel').locked, 'exempt: no drain'); }
  // the refill test switch
  { const k = make(); k.b.knockout('pixel'); k.b.knockout('nova'); k.b.refill(['kite']); ok(['pixel', 'nova', 'kite'].every(id => k.b.info(id).level === 1 && !k.b.info(id).locked), 'refill fills every bot'); }

  // idle: never fires while typing, warns at 45 s, knocks 10 s later, only while it counts, never during a face-off
  { const I = B.idle(); let got = [];
    for (let s = 0; s < 20 * 60 * 10; s++) { if (s % 30 === 0) I.key(); const r = I.step(100, true, false); if (r) got.push(r); }
    ok(!got.length, 'typing every 3 s for 20 min: nothing');
    // a typist who pauses 44 s between words: still nothing
    got = []; I.reset(); for (let s = 0; s < 6000; s++) { if (s % 440 === 0) I.key(); const r = I.step(100, true, false); if (r) got.push(r); } ok(!got.length, '44 s pauses: nothing');
    I.reset(); got = []; let at = 0; for (let s = 1; s <= 600; s++) { const r = I.step(100, true, false); if (r) { got.push(r); at = at || s; } }
    ok(got.join() === 'warn,knock', `idle: warn then knock: ${got}`);
    I.reset(); let w = 0; for (let s = 1; s <= 600; s++) { if (I.step(100, true, false) === 'warn') w = s; if (s === 500) I.key(); } ok(w === 450 && I.state() === 'ok', 'a key during the warning cancels it');
    I.reset(); got = []; for (let s = 0; s < 6000; s++) { const r = I.step(100, false, false); if (r) got.push(r); } ok(!got.length, 'menus and pauses never count');
    I.reset(); got = []; for (let s = 1; s <= 900; s++) { const r = I.step(100, true, s < 800); if (r) got.push([r, s]); }
    ok(got.length === 2 && got[1][0] === 'knock' && got[1][1] === 800, `face-off holds the shot until it ends: ${JSON.stringify(got)}`);
    // the full raid flow: a player who types at least every 40 s for an hour is never knocked
    I.reset(); let bad = 0; for (let s = 0; s < 36000; s++) { if (s % 400 === 0 || Math.random() < 0.002) I.key(); if (I.step(100, true, Math.random() < 0.1) === 'knock') bad++; } ok(!bad, 'never knocks a player who keeps typing'); }

  console.log(`${n - fails}/${n} battery checks passed`);
  process.exit(fails ? 1 : 0);
})();
