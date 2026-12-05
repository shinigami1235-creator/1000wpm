// The // ACCOUNT panel on #/profile, its sign-in dialog, the delete-account dialog and the question a new account
// asks about guest progress already in the browser. All the work is in js/net/account.js.
//   AccountUI.mount(el)   fills el and keeps it current; the dialogs live on <body> so a repaint never closes them
window.AccountUI = (() => {
  const e = s => UI.esc(String(s == null ? '' : s));
  let host = null, unsub = null, dlg = null, mode = 'create';

  function mount(el) {
    host = el;
    if (unsub) unsub();
    unsub = Account.on(paint);
    paint();
  }

  function paint() {
    if (!host || !host.isConnected) { if (unsub) { unsub(); unsub = null; } return; }
    const s = Account.state(), p = s.profile;
    let body;
    if (s.status === 'loading') body = '<p class="dim">Signing in…</p>';
    else if (s.status === 'in' && s.needsProfile) body = `
      <p class="dim">Enter your date of birth to finish making your account.</p>
      <form class="acct-row" data-acct-birth>
        <label class="sr-only" for="acct-birth-in">Date of birth</label>
        <input class="field" id="acct-birth-in" type="date" required max="${today()}" min="1900-01-02">
        <button class="btn" type="submit">Continue</button>
      </form>
      <p class="msg" data-acct-msg></p>
      <button class="btn out" type="button" data-acct-out>Sign out</button>`;
    else if (s.status === 'in' && p) body = `
      <p class="dim">Signed in as <b>${e(s.email || p.name)}</b>. Your progress saves to this account.</p>
      ${p.owner ? '<p class="dim">Owner account: unlimited credits, every room and item, all six bots and no World Boss battery.</p>' : ''}
      <p class="dim">On a shared computer, sign out when you're done.</p>
      <div class="acct-row"><button class="btn out" type="button" data-acct-out>Sign out</button><button class="btn danger" type="button" data-acct-del>Delete account</button></div>`;
    else if (Account.blocked()) body = '<p class="dim">Accounts are for players 13 and over. Your progress is saved in this browser.</p>';
    else body = `
      <p class="dim">Your progress is saved in this browser only. An account keeps it on every device you sign in on.</p>
      <div class="acct-row"><button class="btn" type="button" data-acct-new>Create account</button><button class="btn out" type="button" data-acct-in>Sign in</button></div>`;
    host.innerHTML = `<div class="ph" id="acct-h">// ACCOUNT</div>${s.error ? `<p class="msg err">${e(s.error)}</p>` : ''}${body}`;

    const q = sel => host.querySelector(sel);
    if (q('[data-acct-new]')) q('[data-acct-new]').addEventListener('click', () => open('create'));
    if (q('[data-acct-in]')) q('[data-acct-in]').addEventListener('click', () => open('signin'));
    if (q('[data-acct-out]')) q('[data-acct-out]').addEventListener('click', ev => { ev.currentTarget.disabled = true; Account.signOut(); });
    if (q('[data-acct-del]')) q('[data-acct-del]').addEventListener('click', deleteStep);
    const bf = q('[data-acct-birth]');
    if (bf) bf.addEventListener('submit', async ev => {
      ev.preventDefault();
      const btn = bf.querySelector('button'); btn.disabled = true;
      const r = await Account.createProfile(bf.querySelector('input').value);
      if (!r.ok && r.why !== 'young') { btn.disabled = false; q('[data-acct-msg]').textContent = r.why; }
    });
  }

  const today = () => new Date().toISOString().slice(0, 10);

  // ---- the dialog: date of birth (new accounts only), then the sign-in way ----
  function dialog() {
    if (dlg) return dlg;
    dlg = document.createElement('dialog');
    dlg.className = 'confirm acct-dlg';
    dlg.setAttribute('aria-labelledby', 'acct-dlg-h');
    document.body.appendChild(dlg);
    dlg.addEventListener('click', ev => { if (ev.target === dlg) dlg.close(); });
    return dlg;
  }

  function open(m) {
    mode = m;
    dialog();
    if (mode === 'create' && !Account.birth()) birthStep(); else howStep();
    if (!dlg.open) dlg.showModal();
  }

  function birthStep() {
    dlg.innerHTML = `
      <form data-step="birth">
        <h2 id="acct-dlg-h">Create account</h2>
        <label class="label" for="acct-dob">Date of birth</label>
        <input class="field" id="acct-dob" type="date" required max="${today()}" min="1900-01-02">
        <div class="row"><button class="btn out" type="button" data-x>Cancel</button><button class="btn" type="submit">Next</button></div>
      </form>`;
    dlg.querySelector('[data-x]').addEventListener('click', () => dlg.close());
    dlg.querySelector('form').addEventListener('submit', ev => {
      ev.preventDefault();
      if (Account.setBirth(dlg.querySelector('input').value)) { howStep(); return; }
      dlg.innerHTML = `
        <h2 id="acct-dlg-h">Create account</h2>
        <p>Accounts are for players 13 and over. You can keep playing and your progress stays in this browser.</p>
        <div class="row"><button class="btn" type="button" data-x>OK</button></div>`;
      dlg.querySelector('[data-x]').addEventListener('click', () => { dlg.close(); paint(); });
    });
    setTimeout(() => dlg.querySelector('input').focus(), 0);
  }

  const PNAME = { google: 'Google', discord: 'Discord' };
  function howStep() {
    const title = mode === 'create' ? 'Create account' : 'Sign in';
    dlg.innerHTML = `
      <h2 id="acct-dlg-h">${title}</h2>
      ${Account.PROVIDERS.length ? `<div class="acct-providers">${Account.PROVIDERS.map(p => `<button class="btn out" type="button" data-prov="${p}">Continue with ${PNAME[p] || p}</button>`).join('')}</div>
      <p class="acct-or">or</p>` : ''}
      <form data-step="email">
        <label class="label" for="acct-email">Email</label>
        <input class="field" id="acct-email" type="email" required autocomplete="email" spellcheck="false" placeholder="you@example.com">
        <p class="msg" data-msg></p>
        <div class="row"><button class="btn out" type="button" data-x>Cancel</button><button class="btn" type="submit">Send code</button></div>
      </form>`;
    dlg.querySelector('[data-x]').addEventListener('click', () => dlg.close());
    dlg.querySelectorAll('[data-prov]').forEach(b => b.addEventListener('click', () => { b.disabled = true; Account.signInWith(b.dataset.prov); }));
    const f = dlg.querySelector('form');
    f.addEventListener('submit', async ev => {
      ev.preventDefault();
      const btn = f.querySelector('[type=submit]'), msg = f.querySelector('[data-msg]'), email = f.querySelector('input').value;
      btn.disabled = true; msg.textContent = 'Sending…';
      const r = await Account.sendLink(email, mode === 'create');
      if (!r.ok) { btn.disabled = false; msg.textContent = r.why; return; }
      codeStep(email);
    });
    setTimeout(() => { const i = dlg.querySelector('#acct-email'); if (i) i.focus(); }, 0);
  }

  function codeStep(email) {
    dlg.innerHTML = `
      <form data-step="code">
        <h2 id="acct-dlg-h">Check your email</h2>
        <p>Type the code we sent to <b>${e(email)}</b>.</p>
        <label class="sr-only" for="acct-code">Code</label>
        <input class="field acct-code" id="acct-code" inputmode="numeric" autocomplete="one-time-code" maxlength="8" required placeholder="123456">
        <p class="msg" data-msg></p>
        <div class="row"><button class="btn out" type="button" data-x>Cancel</button><button class="btn" type="submit">Sign in</button></div>
      </form>`;
    dlg.querySelector('[data-x]').addEventListener('click', () => dlg.close());
    const f = dlg.querySelector('form'), inp = f.querySelector('input');
    inp.addEventListener('input', () => { inp.value = inp.value.replace(/\D/g, ''); });
    f.addEventListener('submit', async ev => {
      ev.preventDefault();
      const btn = f.querySelector('[type=submit]'), msg = f.querySelector('[data-msg]');
      btn.disabled = true; msg.textContent = 'Signing in…';
      const r = await Account.verifyCode(email, inp.value);
      if (r.ok) { dlg.close(); return; }
      btn.disabled = false; msg.textContent = r.why;
    });
    setTimeout(() => inp.focus(), 0);
  }

  // ---- delete account: typing DELETE unlocks the button ----
  function deleteStep() {
    dialog();
    const n = Account.number();
    dlg.innerHTML = `
      <form data-step="delete">
        <h2 id="acct-dlg-h">Delete account?</h2>
        <p>This deletes your account, its progress${n ? ` and Operator ${e(n)}` : ''} for good. Type DELETE to confirm.</p>
        <label class="sr-only" for="acct-del-in">Type DELETE</label>
        <input class="field" id="acct-del-in" autocomplete="off" spellcheck="false" placeholder="DELETE">
        <p class="msg" data-msg></p>
        <div class="row"><button class="btn out" type="button" data-x>Cancel</button><button class="btn danger" type="submit" disabled>Delete account</button></div>
      </form>`;
    const f = dlg.querySelector('form'), inp = f.querySelector('input'), btn = f.querySelector('[type=submit]');
    dlg.querySelector('[data-x]').addEventListener('click', () => dlg.close());
    inp.addEventListener('input', () => { btn.disabled = inp.value.trim() !== 'DELETE'; });
    f.addEventListener('submit', async ev => {
      ev.preventDefault();
      if (inp.value.trim() !== 'DELETE') return;
      btn.disabled = true; f.querySelector('[data-msg]').textContent = 'Deleting…';
      const r = await Account.deleteAccount();
      if (!r.ok) { btn.disabled = false; f.querySelector('[data-msg]').textContent = r.why; }
    });
    if (!dlg.open) dlg.showModal();
    setTimeout(() => inp.focus(), 0);
  }

  return { mount, open };
})();
