// #/collection: the cards you've earned. The selected card turns in 3D on the left (js/app/card3d.js);
// the set is on the right, with cards you don't have yet in grey and cards not released as their back.
Router.register('collection', (() => {
  let el = null, view = null, pick = null, token = 0, visit = 0;   // token: the card being loaded; visit: this mount, for the thumbnails
  const e = s => UI.esc(s);

  function mount(root, params) {
    el = root;
    const SET = Cards.SET;
    const first = (params && params[0] && SET.find(c => c.no === params[0] && !c.soon)) || SET.find(c => !c.soon && Cards.owned(c.no)) || SET.find(c => !c.soon);
    el.innerHTML = `
      <div class="coll">
        <div class="coll-stage" data-stage aria-label="The selected card. Drag to turn it, double-click to flip it." role="img"></div>
        <aside class="coll-side">
          <div class="title-block"><h1><span class="pre">&gt;</span>Collection_</h1><p>// CARDS YOU EARN IN FIGHTS</p></div>
          <h2 class="coll-set-h">Boss cards <small>${Cards.count()} of ${SET.length}</small></h2>
          <ul class="coll-grid">${SET.map(c => `<li><button type="button" class="coll-slot${c.soon ? ' soon' : Cards.owned(c.no) ? ' got' : ' miss'}" data-no="${c.no}" ${c.soon ? 'disabled' : ''}
            aria-label="${e(c.name)}${c.soon ? ', not out yet' : Cards.owned(c.no) ? '' : ', not earned yet'}"><span data-thumb></span><small>No. ${c.no}</small></button></li>`).join('')}</ul>
          <div class="coll-info" data-info></div>
        </aside>
      </div>`;
    SET.forEach(c => {
      const slot = el.querySelector(`[data-no="${c.no}"] [data-thumb]`), v = visit;
      Card3D.thumb(c, { width: 220, locked: c.soon ? 'soon' : !Cards.owned(c.no) }).then(cv => { if (el && v === visit) slot.appendChild(cv); }).catch(err => console.warn(err));
    });
    el.querySelectorAll('.coll-slot:not(.soon)').forEach(b => b.addEventListener('click', () => show(SET.find(c => c.no === b.dataset.no))));
    if (first) show(first);
  }

  function show(c) {
    if (!el || (pick && pick.no === c.no)) return;
    pick = c;
    el.querySelectorAll('.coll-slot').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.no === c.no)));
    const got = Cards.owned(c.no);
    el.querySelector('[data-info]').innerHTML = `
      <h3>${e(c.name)} <small>No. ${c.no}</small></h3>
      <p>${got ? `Earned ${e(UI.date(got.first + 'T12:00:00', false))}${got.n > 1 ? `, ${got.n} times` : ''}. The back is dedicated to ${got.top ? `<b>${e(got.top)}</b>, who` : 'the operator who'} dealt the most damage in that raid.` : `Not yours yet. ${e(c.earn)}`}</p>
      <button type="button" class="btn out sm" data-flip>Flip</button>`;
    el.querySelector('[data-flip]').addEventListener('click', () => view && view.flip());
    const stage = el.querySelector('[data-stage]'), t = ++token;
    if (view) { view.dispose(); view = null; }
    stage.classList.add('loading');
    Card3D.mount(stage, { ...c, top: got ? got.top : '' }, { cancelled: () => t !== token || !el }).then(v => {
      if (t !== token || !el) { v.dispose(); return; }
      view = v; stage.classList.remove('loading');
    }).catch(err => console.warn(err));
  }

  function unmount() { token++; visit++; if (view) view.dispose(); view = null; pick = null; el = null; }
  return { title: 'Collection', mount, unmount };
})());
