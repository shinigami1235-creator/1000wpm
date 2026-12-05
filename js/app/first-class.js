// The division a new player joins (Gid, 4 Dec 2026: "the new player get to choose class when they first get into
// the game"). It opens once the way in (js/app/entry.js) has dived into the map, before the Typemaster's welcome, and on the
// home or play page for anyone who still has no division. Every division shows its perk and its bot, since the
// bot of the first division joined is the only one a new player owns (js/app/ops.js); the others are bought in
// the hangar. There's no way to close it without picking, and the suggested division (Ops.suggest) starts
// selected, so it takes two clicks.
//
//   FirstClass.needed()    true while the player has no division
//   FirstClass.open()      the picker; resolves with the division id once it's picked
// This file is small and loads with every page so it can watch the routes; the picker's styles and
// js/app/ops-ui.js load when it opens (Lazy 'firstClass').
window.FirstClass = (() => {
  const e = s => UI.esc(s);
  const P = () => Combat.Perks;
  let cur = null;

  const needed = () => !!(window.Ops && window.Combat && Combat.Perks && !Ops.division());

  function open() {
    if (cur) return cur.done;
    if (!needed()) return Promise.resolve(null);
    // a new player picks an account or guest play first (Gid, 5 Dec 2026); the division waits for a guest, and for
    // an account it comes after the sign-in reloads the page
    const pick = () => Lazy.need('firstClass').then(build, () => null);
    cur = { done: gateNeeded() ? gate().then(c => { if (c === 'guest') return pick(); cur = null; return null; }) : pick() };
    return cur.done;
  }

  // ---------- account or guest ----------
  const gateNeeded = () => {
    try { return !localStorage.getItem('wpm-guest') && !localStorage.getItem('wpm-account') && !localStorage.getItem('sb-usbsqvozeamslyybdwie-auth-token'); }
    catch (x) { return false; }
  };
  function gate() {
    return Lazy.need('account').then(() => new Promise(done => {
      const dlg = document.createElement('dialog');
      dlg.className = 'confirm acct-dlg acct-gate';
      dlg.setAttribute('aria-labelledby', 'gate-h');
      dlg.innerHTML = `
        <h2 id="gate-h">Operator access</h2>
        <div class="acct-providers">
          <button type="button" class="btn" data-g="create">Create account</button>
          <button type="button" class="btn out" data-g="signin">Sign in</button>
          <button type="button" class="btn out" data-g="guest">Play as guest</button>
        </div>
        <p class="dim acct-gate-note">Progress isn't saved until you sign in.</p>`;
      dlg.addEventListener('cancel', ev => ev.preventDefault());   // it needs an answer
      dlg.addEventListener('click', ev => {
        const b = ev.target.closest('[data-g]'); if (!b) return;
        dlg.close(); dlg.remove();
        if (b.dataset.g === 'guest') { try { localStorage.setItem('wpm-guest', '1'); } catch (x) {} done('guest'); return; }
        AccountUI.open(b.dataset.g);
        done('account');
      });
      document.body.append(dlg);
      dlg.showModal();
    }), () => 'guest');
  }
  function build() {
    let finish;
    const done = new Promise(ok => { finish = ok; });
    const sug = Ops.suggest().id;
    let sel = sug;
    const dlg = document.createElement('dialog');
    dlg.className = 'fc';
    dlg.setAttribute('aria-labelledby', 'fc-h');
    const bot = id => BOT_INFO[Ops.BOT[id]] || { name: Ops.BOT[id], role: '' };
    dlg.innerHTML = `
      <div class="fc-in">
        <div class="fc-head"><span>CTRL // Division</span><span>Operator ${e(Ops.number())}</span></div>
        <h2 id="fc-h">Choose your division</h2>
        <p class="fc-lead">Your division gives you a perk in the World Boss, Boss Rush and Outbreaks. Its bot is the first one you own and fights beside you.</p>
        <div class="fc-grid" role="radiogroup" aria-labelledby="fc-h">
          ${P().DIVISIONS.map(d => `
            <button type="button" class="fc-card" role="radio" data-div="${d.id}" aria-checked="${d.id === sel}">
              <img src="assets/room/items/pet-${Ops.BOT[d.id]}.webp" alt="" width="160" height="180" decoding="async">
              <span class="fc-name">${OpsUI.patch(d.id, 24)}<b>${e(d.name)}</b><small>${e(d.good)}</small>${d.id === sug ? '<em class="fc-sug">Suggested</em>' : ''}</span>
              <span class="fc-perk"><i>${e(d.perk)}.</i> ${e(P().text(d.id, 1))}</span>
              <span class="fc-bot">Bot: <b>${e(bot(d.id).name)}</b>, ${e(bot(d.id).role)}</span>
            </button>`).join('')}
        </div>
        <div class="fc-foot">
          <p class="fc-note">You can switch division once a day and keep your bot. More bots are sold in the hangar.</p>
          <button type="button" class="btn" data-join></button>
        </div>
      </div>`;
    document.body.append(dlg);
    const paint = () => {
      dlg.querySelectorAll('[data-div]').forEach(b => b.setAttribute('aria-checked', b.dataset.div === sel));
      dlg.querySelector('[data-join]').textContent = `Join ${P().byId(sel).name} with ${bot(sel).name}`;
    };
    dlg.addEventListener('click', ev => {
      const c = ev.target.closest('[data-div]');
      if (c) { sel = c.dataset.div; paint(); if (window.TT && TT.click) TT.click(true); return; }
      if (!ev.target.closest('[data-join]')) return;
      const r = Ops.pick(sel);
      if (!r.ok) return;
      if (window.TT && TT.store) { const st = TT.store.get('wpm-bot', null) || { bots: {} }; st.active = Ops.starter(); TT.store.set('wpm-bot', st); }
      dlg.classList.add('out');
      setTimeout(() => { dlg.close(); dlg.remove(); cur = null; finish(sel); }, 320);
    });
    // arrow keys move along the cards, like any radio group
    dlg.addEventListener('keydown', ev => {
      const ids = P().DIVISIONS.map(d => d.id), k = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[ev.key];
      if (!k || !ev.target.closest('[data-div]')) return;
      ev.preventDefault();
      sel = ids[(ids.indexOf(sel) + k + ids.length) % ids.length]; paint();
      dlg.querySelector(`[data-div="${sel}"]`).focus();
    });
    dlg.addEventListener('cancel', ev => ev.preventDefault());
    paint();
    dlg.showModal();
    dlg.querySelector('[data-join]').focus({ preventScroll: true });
    requestAnimationFrame(() => dlg.classList.add('on'));
    if (window.WPM && WPM.track) WPM.track('division_prompt', {});
    return done;
  }

  // the bots' names and roles, as in js/app/botkit.js, which this page doesn't load
  const BOT_INFO = {
    orbit: { name: 'Orbit', role: 'Shield' }, pixel: { name: 'Pixel', role: 'Hack' }, nova: { name: 'Nova', role: 'Attack' },
    kite: { name: 'Kite', role: 'Control' }, beep: { name: 'Beep', role: 'Heal' }, raze: { name: 'Raze', role: 'Finisher' },
  };

  // anyone who reaches home or play with no division, once a session, when the way in isn't on screen
  addEventListener('wpm-route', ev => {
    const n = ev.detail && ev.detail.name;
    if (!['home', 'play'].includes(n) || !needed() || document.documentElement.classList.contains('intro')) return;
    try { if (sessionStorage.getItem('wpm-fc-s')) return; sessionStorage.setItem('wpm-fc-s', '1'); } catch (x) {}
    setTimeout(() => { if (needed() && !document.documentElement.classList.contains('intro')) open(); }, 600);
  });

  return { needed, open };
})();
