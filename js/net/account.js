// Player accounts on Supabase (Gid, 5 Dec 2026). Every Supabase call in the game is in this file, so moving to
// another backend later means rewriting this file and copying the database (server/supabase/*.sql).
// Guests play as before with progress in this browser. The Supabase library (lib/supabase/supabase.js, 220 KB)
// loads only for players who are signed in or signing in.
//
// Progress: every localStorage key that starts with 'wpm-' is copied into the player's row in the saves table,
// except the ones in LOCAL. A sign-in on a new device loads the account's copy. A new account in a browser that
// holds real guest progress asks first (state.askKeep, answered with keepGuest), since on a shared computer that
// progress can be someone else's. Signing out clears the account's progress from this browser.
//
//   Account.state()                 { status: 'off' | 'loading' | 'in', email, profile, needsProfile, askKeep }
//                                   askKeep: { level, coins } while a new account waits to hear whether to take
//                                   the guest progress in this browser
//   Account.on(fn) -> off           fn(state) after every change
//   Account.sendLink(email, create) -> Promise<{ ok, why }>   emails a 6-digit code and a link; create false for existing accounts only
//   Account.verifyCode(email, code) -> Promise<{ ok, why }>   signs in with the code
//   Account.signInWith(provider)    'google' | 'discord', leaves the page; Account.PROVIDERS lists the ones set up
//   Account.setBirth(date)          'YYYY-MM-DD' typed before making an account; false when under 13
//   Account.createProfile(date)     -> Promise<{ ok, why }>   for a signed-in player with no profile yet
//   Account.keepGuest(keep)         answers askKeep: true puts the guest progress on the account, false starts fresh
//   Account.signOut()               saves, clears this browser's copy and reloads
//   Account.deleteAccount()         -> Promise<{ ok, why }>   deletes the login, profile and save, then clears this browser
//   Account.number()                '#000001' in sign-up order, or null for guests
//   Account.owner()                 true for Gid's and Art's accounts (owner column in profiles, set by hand)
//   Account.age(date)               whole years
//   Account.econ()                  { on, ready, pending } the server economy for this account (below)
//
// The economy (SECURITY.md phase 2, server/supabase/005_economy.sql): for a signed-in player, coins, XP, owned items
// and loot boxes live on the server. This file hands js/state.js a `server` (WPM.useServer) the moment the page
// loads with an account in it, using the last wallet the server sent (ECON) so the first paint is right, then asks
// the server for the real one. Calls that pay (a reward, a run, the daily streak, a gift, a spend) are kept in QUEUE
// with their own id until the server answers, so a reload or a lost connection sends them again and they pay once.
// A purchase or a box is never queued: the player waits for it, and a refusal puts the page back as the server has it.
window.Account = (() => {
  const URL_ = 'https://usbsqvozeamslyybdwie.supabase.co';
  // the publishable key is meant to be in the page; row level security on the tables does the protecting
  const KEY = 'sb_publishable_ruWjB6tn1qRebwgG0CJ35g_SZUFxOxQ';
  // switch a provider on here once its app is set up under Authentication > Sign In / Providers
  const PROVIDERS = [];
  const TOKEN = 'sb-usbsqvozeamslyybdwie-auth-token';
  const META = 'wpm-account';          // { id, rev, owner, name, number } for the account whose progress is in this browser
  const BIRTH = 'wpm-account-birth';   // the birth date typed before signing in for the first time
  const BLOCK = 'wpm-age-block';       // set when someone under 13 tries to make an account on this device
  const MIN_AGE = 13;
  const ECON = 'wpm-econ';             // { id, coins, xp, items, pity, opened } the last wallet the server sent this browser
  const QUEUE = 'wpm-econ-queue';      // [{ id, uid, fn, args }] paying calls the server hasn't answered yet
  // keys that stay on this device
  const LOCAL = new Set([META, BIRTH, BLOCK, ECON, QUEUE, 'wpm-dev', 'wpm-roomtest', 'wpm-battery-off', 'wpm-route', 'wpm-playing',
    'wpm-net-sim-v1', 'wpm-entry', 'wpm-skip-intro']);

  const ls = window.localStorage;
  const rawSet = Storage.prototype.setItem, rawDel = Storage.prototype.removeItem;
  const read = (k, d) => { try { const v = ls.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  const write = (k, v) => { try { rawSet.call(ls, k, JSON.stringify(v)); } catch (e) {} };
  const drop = k => { try { rawDel.call(ls, k); } catch (e) {} };
  const synced = k => typeof k === 'string' && k.startsWith('wpm-') && !LOCAL.has(k);

  let sb = null, booting = null, frozen = false, pushT = 0, pushing = null;
  let st = { status: 'off', email: '', profile: null, needsProfile: false, askKeep: null };
  let pendingKeep = null;   // { uid, owner, name, number, meta } while askKeep is out
  const subs = new Set();
  const set = patch => { st = { ...st, ...patch }; subs.forEach(fn => { try { fn(st); } catch (e) { console.error(e); } }); };

  function age(date) {
    const b = new Date(date + 'T00:00:00'), n = new Date();
    if (isNaN(b)) return -1;
    let y = n.getFullYear() - b.getFullYear();
    if (n.getMonth() < b.getMonth() || (n.getMonth() === b.getMonth() && n.getDate() < b.getDate())) y--;
    return y;
  }

  // ---- this browser's copy of the progress ----
  function snapshot() {
    const out = {};
    for (let i = 0; i < ls.length; i++) { const k = ls.key(i); if (synced(k)) out[k] = ls.getItem(k); }
    return out;
  }
  function wipe() {
    const ks = [];
    for (let i = 0; i < ls.length; i++) { const k = ls.key(i); if (synced(k)) ks.push(k); }
    ks.forEach(drop);
  }
  // replaces this browser's progress and reloads; pages that save on the way out are ignored from here on
  function apply(data, meta) {
    frozen = true;
    wipe();
    for (const [k, v] of Object.entries(data || {})) if (synced(k) && typeof v === 'string') { try { rawSet.call(ls, k, v); } catch (e) {} }
    meta ? write(META, meta) : drop(META);
    if (!meta || (read(ECON, {}) || {}).id !== meta.id) { drop(ECON); drop(QUEUE); }
    location.reload();
  }
  // any change to the progress queues a save to the account
  Storage.prototype.setItem = function (k, v) {
    if (this === ls && synced(k)) { if (frozen) return; rawSet.call(this, k, v); dirty(); return; }
    return rawSet.call(this, k, v);
  };
  Storage.prototype.removeItem = function (k) {
    if (this === ls && synced(k)) { if (frozen) return; rawDel.call(this, k); dirty(); return; }
    return rawDel.call(this, k);
  };
  function dirty() {
    if (st.status !== 'in' || !st.profile) return;
    clearTimeout(pushT); pushT = setTimeout(push, 4000);
  }

  // ---- the Supabase side ----
  function lib() {
    if (window.supabase && window.supabase.createClient) return Promise.resolve(window.supabase);
    return new Promise((ok, bad) => {
      const s = document.createElement('script');
      s.src = 'lib/supabase/supabase.js';
      s.onload = () => ok(window.supabase); s.onerror = () => bad(new Error('The sign-in code could not load.'));
      document.head.appendChild(s);
    });
  }

  function boot() {
    if (booting) return booting;
    set({ status: 'loading' });
    booting = lib().then(S => {
      sb = S.createClient(URL_, KEY, { auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true, autoRefreshToken: true } });
      // Supabase asks for no awaited Supabase calls inside this callback, so the work runs on the next tick
      sb.auth.onAuthStateChange((ev, session) => setTimeout(() => changed(ev, session), 0));
      return sb.auth.getSession();
    }).then(({ data }) => {
      clearCode();
      if (!data.session) { set({ status: 'off' }); econStop(); }
      return sb;
    }).catch(e => { console.error(e); set({ status: 'off' }); booting = null; throw e; });
    return booting;
  }

  // the ?code= the sign-in link or Google adds comes off the address once Supabase has used it
  function clearCode() {
    const q = new URLSearchParams(location.search);
    if (!q.has('code') && !q.has('error_description')) return;
    const why = q.get('error_description');
    if (why) set({ error: why });
    ['code', 'error', 'error_code', 'error_description'].forEach(k => q.delete(k));
    history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash);
  }

  let seenUser = '';
  async function changed(ev, session) {
    if (!session) {
      seenUser = '';
      if (st.status === 'in') {   // signed out somewhere else, or the session ran out
        const m = read(META, null);
        if (m) apply({}, null); else set({ status: 'off', email: '', profile: null, needsProfile: false });
      } else set({ status: 'off' });
      return;
    }
    const user = session.user;
    if (user.id === seenUser) return;   // the first-load and signed-in events both arrive, then token refreshes
    seenUser = user.id;
    set({ status: 'loading', email: user.email || '' });
    const { data: prof, error } = await sb.from('profiles').select('id, name, birth_date, owner, number').eq('id', user.id).maybeSingle();
    if (error) { console.error(error); set({ status: 'in', profile: null, needsProfile: false, error: 'Your account could not load. Reload the page to try again.' }); return; }
    if (!prof) {
      const birth = read(BIRTH, '');
      if (birth) { const r = await createProfile(birth); if (r.ok) return; }
      set({ status: 'in', profile: null, needsProfile: true });
      return;
    }
    set({ status: 'in', profile: prof, needsProfile: false });
    await load(user.id, prof);
    econStart(user.id);
  }

  async function createProfile(birth) {
    if (!sb) return { ok: false, why: 'Sign in first.' };
    if (age(birth) < MIN_AGE) {
      write(BLOCK, 1); drop(BIRTH);
      await sb.auth.signOut().catch(() => {});
      set({ status: 'off', email: '', profile: null, needsProfile: false });
      return { ok: false, why: 'young' };
    }
    const { data: { session } } = await sb.auth.getSession();
    const user = session && session.user;
    if (!user) return { ok: false, why: 'Sign in first.' };
    const name = (window.WPM ? WPM.profile().name : 'Guest').slice(0, 20) || 'Guest';
    const { data: prof, error } = await sb.from('profiles').insert({ id: user.id, name, birth_date: birth }).select('id, name, birth_date, owner, number').single();
    if (error) { console.error(error); return { ok: false, why: 'The account could not be made. Try again in a minute.' }; }
    drop(BIRTH);
    set({ status: 'in', profile: prof, needsProfile: false });
    await load(user.id, prof);
    econStart(user.id);
    return { ok: true };
  }

  // picks which copy wins when a player signs in
  async function load(uid, prof) {
    const meta = read(META, null);
    if ((meta && meta.number) !== prof.number) setTimeout(() => dispatchEvent(new Event('wpm-ops')), 0);   // repaints the Operator ID
    const { data: row, error } = await sb.from('saves').select('data, rev').eq('user_id', uid).maybeSingle();
    if (error) { console.error(error); return; }
    const owner = !!prof.owner, name = prof.name, number = prof.number || null;
    if (!row) {
      // another account's leftovers never carry over; real guest progress waits for the player's answer
      if (meta && meta.id && meta.id !== uid) wipe();
      const guest = guestProgress();
      if (guest) {
        pendingKeep = { uid, owner, name, number, meta };
        set({ askKeep: guest });
        if (!window.AccountUI && !/^#\/profile/.test(location.hash)) location.hash = '#/profile';   // the page that asks
        return;
      }
      return firstSave(uid, owner, name, number, meta);
    }
    if (meta && meta.id === uid && meta.rev >= row.rev) {
      write(META, { ...meta, owner, name, number });
      if (ownerCheck(meta, owner)) return;
      return push();
    }
    apply(row.data, { id: uid, rev: row.rev, owner, name, number });
  }

  // the guest progress in this browser worth asking about: a finished run or an item beyond the starting four
  function guestProgress() {
    const p = read('wpm-player-v1', null);
    if (!p) return null;
    const runs = Array.isArray(p.sessions) ? p.sessions.length : 0;
    const items = Array.isArray(p.owned) ? p.owned.length : 0;
    if (!runs && items <= 4) return null;
    // the live numbers when the game is running, since sign-in rewards may not be saved yet
    const live = window.WPM && WPM.levelInfo && WPM.coins;
    return { level: live ? WPM.levelInfo().level : 1, coins: live ? WPM.coins() : p.coins || 0, runs };
  }

  async function firstSave(uid, owner, name, number, meta) {
    write(META, { id: uid, rev: 0, owner, name, number });
    const { error: e2 } = await sb.from('saves').insert({ user_id: uid, data: snapshot(), rev: 1 });
    if (e2) { console.error(e2); return; }
    write(META, { id: uid, rev: 1, owner, name, number });
    return ownerCheck(meta, owner);
  }

  // the answer to askKeep; starting fresh clears the guest progress here and reloads into an empty account
  async function keepGuest(keep) {
    const k = pendingKeep;
    if (!k || !sb) return;
    pendingKeep = null;
    set({ askKeep: null });
    if (keep) { await firstSave(k.uid, k.owner, k.name, k.number, k.meta); return econStart(k.uid); }
    const { error } = await sb.from('saves').insert({ user_id: k.uid, data: {}, rev: 1 });
    if (error) console.error(error);
    apply({}, { id: k.uid, rev: 1, owner: k.owner, name: k.name, number: k.number });
  }

  // owner switches (js/app/dev.js) are read once at page load, so a change of owner status reloads the page.
  // Owners own every item on the server (economy_state), so there are no test coins to switch on any more.
  function ownerCheck(meta, owner) {
    if (!!(meta && meta.owner) === owner) return false;
    frozen = false;
    setTimeout(() => location.reload(), 200);
    return true;
  }

  async function push() {
    clearTimeout(pushT);
    if (!sb || st.status !== 'in' || !st.profile || frozen) return;
    if (pushing) { dirty(); return pushing; }
    const meta = read(META, null);
    if (!meta || meta.id !== st.profile.id) return;
    pushing = (async () => {
      const name = window.WPM ? WPM.profile().name.slice(0, 20) : '';
      if (name && name !== st.profile.name) {
        const { error } = await sb.from('profiles').update({ name, updated_at: new Date().toISOString() }).eq('id', meta.id);
        if (!error) { st.profile = { ...st.profile, name }; meta.name = name; }
      }
      // only writes over the copy this browser last saw; a newer save from another device wins and loads here
      const { data, error } = await sb.from('saves').update({ data: snapshot(), rev: meta.rev + 1, updated_at: new Date().toISOString() })
        .eq('user_id', meta.id).eq('rev', meta.rev).select('rev');
      if (error) { console.error(error); return; }
      if (data && data.length) { write(META, { ...meta, rev: data[0].rev }); return; }
      const { data: row } = await sb.from('saves').select('data, rev').eq('user_id', meta.id).maybeSingle();
      if (row) apply(row.data, { ...meta, rev: row.rev });
    })().finally(() => { pushing = null; });
    return pushing;
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && pushT) push(); });

  // ---- the economy on the server ----
  let econUid = null, econReady = null, econGo = null, chain = Promise.resolve(), inFlight = 0;
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));
  const queue = () => read(QUEUE, []) || [];
  function econBegin(uid, cached) {
    if (econUid === uid || !window.WPM || !WPM.useServer) return;
    econUid = uid;
    econReady = new Promise(ok => { econGo = ok; });
    WPM.useServer(server, cached && cached.id === uid ? cached : null);
  }
  // the account's wallet from the server, then anything left over from last time
  async function econStart(uid, tries = 0) {
    if (frozen || pendingKeep || !sb) return;
    econBegin(uid, read(ECON, null));
    const { data, error } = await sb.rpc('economy_state');
    if (error) {
      console.error(error);
      // calls wait (and stay in QUEUE) until the wallet loads; try again a few times before asking for a reload
      if (tries < 3) { setTimeout(() => econStart(uid, tries + 1), 5000 * (tries + 1)); return; }
      set({ econError: 'Your coins could not load. Reload the page to try again.' });
      return;
    }
    keepWallet(data);
    WPM.setWallet(data);
    set({ econError: null });
    econGo();
    for (const q of queue().filter(q => q.uid === uid)) send(q, false);
  }
  function keepWallet(w) {
    if (!w || !econUid) return;
    const c = read(ECON, null);
    const next = { ...(c && c.id === econUid ? c : {}), id: econUid };
    for (const k of ['coins', 'xp', 'items', 'pity', 'opened']) if (w[k] !== undefined && w[k] !== null) next[k] = w[k];
    write(ECON, next);
  }
  // one call at a time, in order; the wallet in the last answer is what the page shows
  function send(q, keep = true) {
    if (keep) write(QUEUE, [...queue(), q]);
    inFlight++;
    const p = chain.then(() => econReady).then(async () => {
      const { data, error } = await sb.rpc(q.fn, q.args);
      if (error) {
        console.error(error);
        // the network or the server is down: it stays in the queue and goes again next time; a refusal is dropped
        if (!error.code || /fetch|network/i.test(error.message || '')) return null;
      }
      write(QUEUE, queue().filter(x => x.id !== q.id));
      return data;
    }).catch(e => { console.error(e); return null; }).finally(() => { inFlight--; });
    chain = p.then(() => {}, () => {});
    return p.then(data => {
      if (data && data.coins !== undefined) { keepWallet(data); if (!inFlight) WPM.setWallet(data); }
      if (data && data.ok === false && q.undo) refresh();
      return data;
    });
  }
  const call = (fn, args, undo) => send({ id: uuid(), uid: econUid, fn, args, undo }, !undo);
  // the whole wallet again, after something the server refused
  function refresh() {
    return (chain = chain.then(() => econReady).then(async () => {
      const { data, error } = await sb.rpc('economy_state');
      if (!error && data) { keepWallet(data); WPM.setWallet(data); }
    }).catch(e => console.error(e)));
  }
  // no session after all: this browser plays on its own copy as before, and anything queued waits for the next sign-in
  function econStop() { if (econUid && window.WPM && WPM.useServer) { econUid = null; WPM.useServer(null); } }
  const econIdle = () => (econUid ? Promise.race([chain, new Promise(ok => setTimeout(ok, 3000))]) : Promise.resolve());
  // what js/state.js calls; every paying call carries its own id, which the server pays once
  const server = {
    earn(reason, coins, xp) { const ref = uuid(); return call('earn', { p_reason: reason, p_coins: Math.round(coins), p_xp: Math.round(xp || 0), p_ref: ref }); },
    daily(day, coins, xp) { return call('claim_daily', { p_day: day, p_coins: Math.round(coins), p_xp: Math.round(xp || 0) }); },
    run(r) {
      return call('finish_run', { p_run_id: uuid(), p_mode: String(r.mode).slice(0, 40), p_wpm: r.wpm, p_acc: r.acc, p_correct: r.correct,
        p_keys: r.keys, p_ms: r.ms, p_mult: r.mult, p_coins: r.coins, p_seed: r.seed, p_log: r.log });
    },
    gift(id) { return call('claim_gift', { p_item: id, p_ref: uuid() }); },
    spend(reason, n) { const ref = uuid(); call('spend_coins', { p_reason: reason, p_amount: n, p_ref: ref }); return ref; },
    refund(ref) { return call('refund_spend', { p_ref: ref }); },
    buy(id) { return call('buy_item', { p_item: id }, true); },
    box() { return call('open_box', { p_ref: uuid() }, true); },
    refresh,
  };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && econUid && st.status === 'in') refresh(); });

  async function sendLink(email, create) {
    email = String(email || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, why: 'That email address looks wrong.' };
    try { await boot(); } catch (e) { return { ok: false, why: e.message }; }
    const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: !!create, emailRedirectTo: location.origin + location.pathname + '#/profile' } });
    if (!error) return { ok: true };
    console.error(error);
    if (/signups? not allowed|not found/i.test(error.message)) return { ok: false, why: 'No account uses that email. Make one with Create account.' };
    if (error.status === 429 || /rate limit|security purposes/i.test(error.message)) return { ok: false, why: 'Too many codes asked for. Wait a minute and send again.' };
    return { ok: false, why: 'The email could not be sent. Try again in a minute.' };
  }

  // the code from the email; signs in on any device, unlike the link
  async function verifyCode(email, code) {
    code = String(code || '').replace(/\D/g, '');
    if (code.length < 6) return { ok: false, why: 'Type the 6-digit code from the email.' };
    try { await boot(); } catch (e) { return { ok: false, why: e.message }; }
    const { error } = await sb.auth.verifyOtp({ email: String(email).trim(), token: code, type: 'email' });
    if (!error) return { ok: true };
    console.error(error);
    if (error.status === 429) return { ok: false, why: 'Too many tries. Wait a few minutes and try again.' };
    return { ok: false, why: 'That code is wrong or has run out. Check the newest email.' };
  }

  async function signInWith(provider) {
    if (!PROVIDERS.includes(provider)) return;
    await boot();
    await sb.auth.signInWithOAuth({ provider, options: { redirectTo: location.origin + location.pathname + '#/profile' } });
  }

  function setBirth(date) {
    if (age(date) < MIN_AGE) { write(BLOCK, 1); return false; }
    write(BIRTH, date);
    return true;
  }

  // the account's progress leaves this browser with it; a player who never finished making an account keeps theirs
  async function signOut() {
    if (sb) { await econIdle(); await push(); await sb.auth.signOut().catch(() => {}); }
    drop(BIRTH);
    if (read(META, null)) apply({}, null);
    else set({ status: 'off', email: '', profile: null, needsProfile: false });
  }

  // the account goes for good: the database function removes the login, and the profile and save go with it
  async function deleteAccount() {
    if (!sb || st.status !== 'in') return { ok: false, why: 'Sign in first.' };
    clearTimeout(pushT);
    frozen = true;   // no save goes out for an account that's being deleted
    const { error } = await sb.rpc('delete_my_account');
    if (error) { console.error(error); frozen = false; return { ok: false, why: 'The account could not be deleted. Try again in a minute.' }; }
    await sb.auth.signOut({ scope: 'local' }).catch(() => {});
    drop(BIRTH); drop(ECON); drop(QUEUE);
    apply({}, null);
    return { ok: true };
  }

  const owner = () => !!(read(META, {}) || {}).owner;
  // the Operator number from the account: sign-up order, '#000001'; null for guests
  const number = () => { const n = (read(META, {}) || {}).number; return n ? '#' + String(n).padStart(6, '0') : null; };

  // a stored session or a sign-in coming back from the email link or Google: start Supabase now
  try {
    if (ls.getItem(TOKEN) || /[?&]code=/.test(location.search) || /[?&]error_description=/.test(location.search)) boot().catch(() => {});
    // an account's progress in this browser: its coins and items come from the server from the first paint
    const m = read(META, null);
    if (m && m.id && ls.getItem(TOKEN)) econBegin(m.id, read(ECON, null));
  } catch (e) {}

  return {
    PROVIDERS, MIN_AGE,
    state: () => st,
    on(fn) { subs.add(fn); return () => subs.delete(fn); },
    sendLink, verifyCode, signInWith, setBirth, createProfile, keepGuest, signOut, deleteAccount, owner, number, age, save: push,
    econ: () => ({ on: !!econUid, ready: !!econUid && !!econGo && st.status === 'in' && !st.econError, pending: queue().length }),
    blocked: () => !!read(BLOCK, 0),
    birth: () => read(BIRTH, ''),
  };
})();
