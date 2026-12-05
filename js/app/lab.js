// #/lab: the Operator page. Pick a base, colours, keyboard and gear for your operator, play its
// animations and save it as the operator you fight as (js/app/operator3d.js). Gear sold in the
// shop (REWARDS.shop.gear) can be tried on here and shows in fights once it's bought.
Router.register('lab', (() => {
  const KEY = 'wpm-operator';
  let el = null, stop = null, op = null, P = null, offTheme = null, zoom = null;

  const esc = s => UI.esc(String(s));
  const saved = () => Operator.clean(TT.store.get(KEY, null) || Operator.defaults('male'));

  function mount(root) {
    el = root;
    if (window.IdleAudio) IdleAudio.music('operator');   // the operator page's own idle loop (tools/music/idle.py)
    P = saved();
    el.classList.add('page-full');
    el.innerHTML = `
      <div class="lab">
        <section class="lab-view" aria-label="Operator preview">
          <div class="lab-stage" data-stage></div>
          <div class="lab-views" role="group" aria-label="View">
            <button type="button" class="btn out sm" data-view="0">Front</button>
            <button type="button" class="btn out sm" data-view="1.5708">Side</button>
            <button type="button" class="btn out sm" data-view="3.1416">Back</button>
            <button type="button" class="btn out sm" data-view="face">Face</button>
          </div>
        </section>
        <section class="panel lab-panel" aria-labelledby="lab-h">
          <div class="ph" id="lab-h">// YOUR OPERATOR</div>
          <div class="lab-group">
            <span class="label">Base</span>
            <div class="seg" role="group" aria-label="Base" data-base>
              ${Object.entries(Operator.BASES).map(([id, b]) => `<button type="button" data-v="${id}">${esc(b.name)}<span data-baselock="${id}"></span></button>`).join('')}
            </div>
          </div>
          <div class="lab-group" data-modelonly>
            <span class="label">Skin</span>
            <div class="lab-skins" role="group" aria-label="Skin tone" data-skin></div>
          </div>
          <div class="lab-group" data-hairgroup>
            <span class="label">Hair</span>
            <div class="seg" role="group" aria-label="Hairstyle" data-hair></div>
          </div>
          <details class="lab-group lab-face" data-modelonly data-facebox>
            <summary class="label">Face shape</summary>
            <div class="lab-sliders" data-face></div>
            <button type="button" class="btn out sm" data-facereset>Reset face</button>
          </details>
          <div class="lab-group">
            <span class="label">Colours</span>
            <div class="lab-colors" data-colors></div>
          </div>
          <div class="lab-group">
            <span class="label">Body</span>
            <div class="lab-sliders" data-body></div>
          </div>
          <div class="lab-group">
            <span class="label">Weapon: keyboard</span>
            <div class="lab-kbs" role="group" aria-label="Your keyboards" data-kb></div>
            <p class="lab-sig" data-kbsig></p>
            <div class="lab-colors" data-kbc></div>
            <div data-kblock></div>
          </div>
          <div class="lab-group">
            <span class="label">Gear</span>
            <div class="lab-acc" data-acc></div>
          </div>
          <div class="lab-group">
            <span class="label">Win pose</span>
            <div class="seg lab-poses" role="group" aria-label="Win pose" data-pose></div>
          </div>
          <div class="lab-group">
            <span class="label">Animation</span>
            <div class="seg lab-anims" role="group" aria-label="Animation" data-anim>
              ${Operator.ANIMS.map(([id, n]) => `<button type="button" data-v="${id}">${esc(n)}</button>`).join('')}
            </div>
            <div class="lab-once">${Operator.ONCE.map(([id, n]) => `<button type="button" class="btn out sm" data-once="${id}">${esc(n)}</button>`).join('')}</div>
          </div>
          <div class="lab-group lab-actions">
            <button type="button" class="btn" data-save>Save as mine</button>
            <button type="button" class="btn out" data-copy>Copy preset</button>
            <button type="button" class="btn out" data-reset>Reset</button>
          </div>
          <p class="lab-note" data-note aria-live="polite"></p>
        </section>
      </div>`;
    paintForm();
    el.querySelector('[data-base]').addEventListener('click', e => {
      const b = e.target.closest('[data-v]'); if (!b || b.dataset.v === P.base) return;
      // a new base starts from that base's outfit colours
      P = Operator.clean({ ...Operator.defaults(b.dataset.v) }); apply(); paintForm();
    });
    el.querySelector('[data-skin]').addEventListener('click', e => {
      const b = e.target.closest('[data-v]'); if (!b) return;
      P.skinTone = b.dataset.v; apply(); paintForm();
    });
    el.querySelector('[data-skin]').addEventListener('input', e => { if (e.target.type === 'color') { P.skinTone = e.target.value; apply(); paintSkin(); } });
    el.querySelector('[data-hair]').addEventListener('click', e => {
      const b = e.target.closest('[data-v]'); if (!b) return;
      P.hair.style = b.dataset.v; apply(); paintForm();
    });
    el.querySelector('[data-face]').addEventListener('input', e => {
      const k = e.target.dataset.face; if (!k) return;
      const v = +e.target.value / 100; if (v) P.face[k] = v; else delete P.face[k];
      apply(); if (zoom) zoom(true);
    });
    el.querySelector('[data-facereset]').addEventListener('click', () => { P.face = {}; apply(); paintForm(); });
    el.querySelector('[data-facebox]').addEventListener('toggle', e => { if (zoom) zoom(e.target.open); });
    el.querySelector('[data-body]').addEventListener('input', e => {
      const k = e.target.dataset.body; if (!k) return;
      P.body[k] = +e.target.value / 100; apply();
    });
    el.querySelector('[data-colors]').addEventListener('input', e => {
      if (e.target.dataset.streak) { P.hair.streak = e.target.value; const code = e.target.parentElement.querySelector('code'); if (code) code.textContent = e.target.value; apply(); return; }
      if (e.target.dataset.tint) {
        if (e.target.dataset.tint === 'k') P.tint.k = +e.target.value / 100; else P.tint.color = e.target.value;
        const code = e.target.parentElement.querySelector('code'); if (code && e.target.type === 'color') code.textContent = e.target.value;
        apply(); return;
      }
      const z = e.target.dataset.zone; if (!z) return;
      if (e.target.type === 'checkbox') { P.colors[z] = e.target.checked ? 'theme' : Theme.hex('accent'); apply(); paintForm(); return; }
      P.colors[z] = e.target.value;
      const code = e.target.parentElement.querySelector('code'); if (code) code.textContent = e.target.value;
      apply();
    });
    // the keyboard only shows while typing, so changing it starts the typing animation
    const showKb = () => { if (op) { op.play('type'); markAnim('type'); } };
    el.querySelector('[data-kb]').addEventListener('click', e => {
      const b = e.target.closest('[data-v]'); if (!b) return;
      // a board you own is in use at once, as the shop's Use button does; Save keeps the rest of the operator
      P.kb.style = b.dataset.v; if (window.KbShots && KbShots.owned(P.kb.style)) KbShots.use(P.kb.style);
      apply(); paintForm(); showKb();
      // a short run of keys so the board's sound can be heard
      TT.useWeaponSound(P.kb.style);
      [0, 90, 170, 260, 330].forEach((ms, i) => setTimeout(() => TT.click(i === 4), ms));
    });
    el.querySelector('[data-kbc]').addEventListener('input', e => {
      if (e.target.type === 'checkbox') P.kb.color = e.target.checked ? 'theme' : Theme.hex('accent');
      else P.kb.color = e.target.value;
      apply(); paintForm(); showKb();
    });
    el.querySelector('[data-acc]').addEventListener('change', e => {
      const a = e.target.dataset.acc; if (!a) return;
      P.acc[a] = e.target.checked; apply();
    });
    el.querySelector('[data-anim]').addEventListener('click', e => {
      const b = e.target.closest('[data-v]'); if (!b || !op) return;
      op.play(b.dataset.v); markAnim(b.dataset.v);
      if (op.onPlay) op.onPlay(b.dataset.v);
    });
    // the win pose plays on the preview; one from the shop can be tried on here before it's bought
    el.querySelector('[data-pose]').addEventListener('click', e => {
      const b = e.target.closest('[data-v]'); if (!b) return;
      P.celebrate = b.dataset.v; paintPoses();
      if (op) { op.play(P.celebrate); markAnim(P.celebrate); if (op.onPlay) op.onPlay(P.celebrate); }
    });
    el.querySelectorAll('[data-once]').forEach(b => b.addEventListener('click', () => op && op.once(b.dataset.once)));
    el.querySelector('[data-save]').addEventListener('click', () => {
      TT.store.set(KEY, P);
      if (window.Avatar && Avatar.refresh) Avatar.refresh();   // the nav picture follows the saved operator
      const t = trying();
      note(t.length ? `Saved. ${t.join(' and ')[0].toUpperCase() + t.join(' and ').slice(1)} ${t.length > 1 ? 'show' : 'shows'} in fights once you buy ${t.length > 1 ? 'them' : 'it'} in the shop.` : 'Saved as your operator.');
    });
    el.querySelector('[data-copy]').addEventListener('click', async () => {
      const text = JSON.stringify(P);
      try { await navigator.clipboard.writeText(text); note('Preset copied.'); } catch (e) { note(text); }
    });
    el.querySelector('[data-reset]').addEventListener('click', () => { P = Operator.defaults(P.base); apply(); paintForm(); note(''); });
    markAnim('idle');
    const offInv = WPM.on('inventory', () => el && paintForm());
    const onKb = () => el && paintKbs(); addEventListener('wpm-keyboard', onKb);
    offTheme = () => { removeEventListener('wpm-theme', onTheme); removeEventListener('wpm-keyboard', onKb); offInv(); };
    addEventListener('wpm-theme', onTheme);
    start();
  }
  // shop gear: the item that unlocks an accessory or keyboard, and whether you own it
  const GEAR = () => (window.REWARDS && REWARDS.shop && REWARDS.shop.gear) || [];
  const gearFor = (k, v) => GEAR().find(g => g[k] === v);
  const lockedItem = (k, v) => { const g = gearFor(k, v); return g && !WPM.owns(g.id) ? g : null; };
  const tag = g => `<a class="lab-lock" href="#/shop" title="Buy it in the shop">${UI.coin()}${UI.fmt(g.price)}</a>`;
  function trying() {
    const out = [];
    for (const [a, name] of Operator.ACCESSORIES) if (P.acc[a] && lockedItem('acc', a)) out.push(name.toLowerCase());
    if (lockedItem('kb', P.kb.style)) out.push(`the ${P.kb.style} keyboard`);
    const lp = lockedItem('pose', P.celebrate); if (lp) out.push(`the ${lp.name.toLowerCase()}`);
    const lb = lockedItem('base', P.base); if (lb) out.unshift(lb.name);
    return out;
  }
  function onTheme() { if (op) op.repaint(); }
  function note(t) { const n = el && el.querySelector('[data-note]'); if (n) n.textContent = t; }
  function markAnim(id) { el.querySelectorAll('[data-anim] [data-v]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === id))); }
  function apply() { if (op) op.set(P); }

  // every keyboard you own (the shape boards and Art's boards from the shop, js/app/kb-shots.js), the one
  // you fight with marked; one you're trying on from an old preset stays listed with its price
  function paintKbs() {
    const box = el.querySelector('[data-kb]');
    const K = window.KbShots, inUse = K ? K.mine() : 'slab';
    const ids = K ? K.ids().filter(id => K.owned(id) || id === P.kb.style) : Operator.KB_STYLES.map(([id]) => id);
    const name = id => (K ? K.nameOf(id) : ((Operator.KB_STYLES.find(x => x[0] === id) || [])[1] || id));
    const more = K ? K.ids().filter(id => !K.owned(id)).length : 0;
    box.innerHTML = ids.map(id => {
      const g = lockedItem('kb', id), ic = K && K.icon(id);
      return `<button type="button" class="lab-kb${g ? ' locked' : ''}" data-v="${id}" aria-pressed="${id === P.kb.style}" title="${esc(g ? `${g.name}: ${UI.fmt(g.price)} credits in the shop` : (K ? K.sig(id) : ''))}">
        ${ic ? `<img src="${ic}" alt="" width="44" height="44">` : '<span class="lab-kb-ic"></span>'}
        <span class="lab-kb-n">${esc(name(id))}</span>${id === inUse ? '<span class="lab-kb-use">In use</span>' : ''}${g ? `<span class="lab-lock">${UI.coin()}${UI.fmt(g.price)}</span>` : ''}</button>`;
    }).join('') + (more ? `<a class="lab-kb lab-kb-more" href="#/shop">${more} more in the shop</a>` : '');
  }

  // the win poses (Operator.CELEBRATIONS): Victory is free, the others show their shop price until bought
  function paintPoses() {
    el.querySelector('[data-pose]').innerHTML = Operator.CELEBRATIONS.map(([id, n]) => {
      const g = lockedItem('pose', id);
      return `<button type="button" data-v="${id}" aria-pressed="${id === P.celebrate}"${g ? ` title="${esc(g.name)}: ${UI.fmt(g.price)} credits in the shop"` : ''}>${esc(n)}${g ? ` <span class="lab-lock">${UI.coin()}${UI.fmt(g.price)}</span>` : ''}</button>`;
    }).join('');
  }
  function paintSkin() {
    const custom = P.skinTone && !Operator.SKIN_TONES.includes(P.skinTone);
    el.querySelector('[data-skin]').innerHTML = `<button type="button" class="lab-skin lab-skin-own" data-v="" aria-pressed="${!P.skinTone}">As made</button>` +
      Operator.SKIN_TONES.map(c => `<button type="button" class="lab-skin" data-v="${c}" aria-pressed="${P.skinTone === c}" style="--c:${c}" aria-label="Skin ${c}"></button>`).join('') +
      `<label class="lab-skin lab-skin-pick${custom ? ' on' : ''}" title="Any colour"><input type="color" value="${P.skinTone || '#c48a63'}" aria-label="Any skin colour"></label>`;
  }
  function paintForm() {
    el.querySelectorAll('[data-base] [data-v]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === P.base)));
    // a body sold in the shop shows its price until it's bought; you can still try it on here
    el.querySelectorAll('[data-baselock]').forEach(t => { const g = lockedItem('base', t.dataset.baselock); t.innerHTML = g ? ` ${tag(g)}` : ''; });
    // the generated body takes an outfit tint and the glow colour; the code-built body takes every zone
    const isModel = !!(op && op.model);
    // skin, hair and face shapes are for the generated bodies; the stand-in shows while one loads
    el.querySelectorAll('[data-modelonly]').forEach(g => { g.hidden = !isModel; });
    const styles = Operator.HAIRS[P.base] || [];
    el.querySelector('[data-hairgroup]').hidden = !isModel || styles.length < 2;
    el.querySelector('[data-hair]').innerHTML = styles.map(([id, n]) => `<button type="button" data-v="${id}" aria-pressed="${id === P.hair.style}">${esc(n)}</button>`).join('');
    paintSkin();
    paintPoses();
    let grp = '';
    el.querySelector('[data-face]').innerHTML = Operator.FACE.map(([k, n, g]) => {
      const head = g !== grp ? `<span class="lab-sub">${esc((grp = g))}</span>` : '';
      return head + `<label class="lab-slider"><span>${esc(n)}</span><input type="range" min="-100" max="100" step="5" value="${Math.round((P.face[k] || 0) * 100)}" data-face="${k}" aria-label="${esc(n)}"></label>`;
    }).join('');
    const zones = isModel ? Operator.ZONES.filter(([z]) => z === 'glow' || (z === 'hair' && op.hasHair)) : Operator.ZONES;
    const tintRow = isModel ? `<label class="lab-color"><span>Outfit tint</span><input type="color" value="${P.tint.color}" data-tint="color" aria-label="Outfit tint colour"><code>${P.tint.color}</code></label>
      <label class="lab-slider"><span>Tint strength</span><input type="range" min="0" max="60" step="1" value="${Math.round(P.tint.k * 100)}" data-tint="k" aria-label="Tint strength"></label>` : '';
    el.querySelector('[data-body]').innerHTML = [['height', 'Height'], ['build', 'Build']].map(([k, n]) =>
      `<label class="lab-slider"><span>${n}</span><input type="range" min="-100" max="100" step="5" value="${Math.round(P.body[k] * 100)}" data-body="${k}" aria-label="${n}"></label>`).join('');
    const streakRow = isModel && op.hasStreak ? `<label class="lab-color"><span>Hair streaks</span><input type="color" value="${P.hair.streak}" data-streak="1" aria-label="Hair streak colour"><code>${P.hair.streak}</code></label>` : '';
    el.querySelector('[data-colors]').innerHTML = tintRow + streakRow + zones.map(([z, name]) => {
      const v = P.colors[z], theme = v === 'theme';
      const hex = theme ? Theme.hex('accent') : v;
      return `<label class="lab-color"><span>${esc(name)}</span>
        <input type="color" value="${hex}" data-zone="${z}" ${theme ? 'disabled' : ''} aria-label="${esc(name)} colour">
        ${z === 'glow' ? `<span class="lab-theme"><input type="checkbox" data-zone="glow" ${theme ? 'checked' : ''}> Theme</span>` : `<code>${hex}</code>`}</label>`;
    }).join('');
    paintKbs();
    el.querySelector('[data-kbsig]').textContent = (window.KbShots && KbShots.sig(P.kb.style)) || (Operator.KB_SIGS || {})[P.kb.style] || '';
    const kl = lockedItem('kb', P.kb.style);
    el.querySelector('[data-kblock]').innerHTML = kl ? `<p class="lab-try">Trying on the ${esc(kl.name.toLowerCase())}. ${tag(kl)}</p>` : '';
    const kt = P.kb.color === 'theme', kh = kt ? Theme.hex('accent') : P.kb.color;
    el.querySelector('[data-kbc]').innerHTML = `<label class="lab-color"><span>Glow</span>
      <input type="color" value="${kh}" ${kt ? 'disabled' : ''} aria-label="Keyboard colour">
      <span class="lab-theme"><input type="checkbox" ${kt ? 'checked' : ''}> Theme</span></label>`;
    // the generated body wears its outfit; only shop gear goes on over it
    const accList = isModel ? Operator.ACCESSORIES.filter(([a]) => gearFor('acc', a)) : Operator.ACCESSORIES;
    el.querySelector('[data-acc]').innerHTML = accList.map(([a, name]) => {
      const g = lockedItem('acc', a);
      return `<label class="lab-switch${g ? ' locked' : ''}"><input type="checkbox" data-acc="${a}" ${P.acc[a] ? 'checked' : ''}><span>${esc(name)}</span>${g ? tag(g) : ''}</label>`;
    }).join('');
  }

  // ---------- the 3D view ----------
  async function start() {
    const host = el.querySelector('[data-stage]');
    let THREE, Orbit, RB;
    try {
      const [T, O, G] = await Promise.all([import('three'), import('three/addons/controls/OrbitControls.js'), import('three/addons/geometries/RoundedBoxGeometry.js')]);
      THREE = { ...T, RoundedBoxGeometry: G.RoundedBoxGeometry }; Orbit = O.OrbitControls;
    } catch (e) { host.innerHTML = '<p class="loading-state">3D did not load. Check the connection.</p>'; return; }
    if (!el) return;
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    host.append(renderer.domElement);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(Theme.hex('bg-0'));
    const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 50);
    camera.position.set(0.9, 1.25, 4.2);
    const ctl = new Orbit(camera, renderer.domElement);
    ctl.target.set(0, 0.95, 0); ctl.enablePan = false; ctl.minDistance = 0.45; ctl.maxDistance = 6.5;
    ctl.minPolarAngle = 0.35; ctl.maxPolarAngle = 1.62; ctl.enableDamping = true;
    scene.add(new THREE.HemisphereLight('#c9d3da', '#08090a', 0.9));
    const key = new THREE.DirectionalLight('#ffffff', 2.4); key.position.set(-2, 4, 3); scene.add(key);
    const rim = new THREE.DirectionalLight(Theme.hex('accent'), 1.4); rim.position.set(2, 2.5, -3); scene.add(rim);
    const fill = new THREE.DirectionalLight('#9fb6c8', 0.6); fill.position.set(3, 1, 2); scene.add(fill);
    // a floor disc with a ring, in the theme colour
    const floor = new THREE.Mesh(new THREE.CircleGeometry(1.3, 64), new THREE.MeshStandardMaterial({ color: Theme.hex('bg-2'), roughness: 0.9 }));
    floor.rotation.x = -Math.PI / 2; scene.add(floor);
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.26, 1.3, 96), new THREE.MeshBasicMaterial({ color: Theme.hex('accent'), transparent: true, opacity: 0.6 }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.002; scene.add(ring);

    // each one-shot has its sound (js/app/combat/sfx.js), made when you press it
    let ac = null, snd = null;
    const act = kind => {
      if (!window.Combat || !Combat.Audio || !TT.soundOn()) return;
      if (!ac) { try { ac = new AudioContext(); const g = ac.createGain(); g.gain.value = 0.7; const c = ac.createDynamicsCompressor(); g.connect(c).connect(ac.destination); snd = Combat.Audio.create({ ctx: () => ac, out: () => g }); } catch (e) { return; } }
      if (ac.state === 'suspended') ac.resume();
      snd.play(kind === 'cast' ? 'hyper-thread' : 'op-' + kind);
    };
    op = Operator.create(THREE, P, { onModel: () => el && paintForm(), onAct: act });
    scene.add(op.group);
    op.onPlay = a => { if (a === 'victory' || a === 'defeat') act(a === 'victory' ? 'victory' : 'down'); };
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) op.at('idle', 0);

    // Face: close on the head, a little to the side, so the face shapes can be seen as they change
    zoom = on => {
      if (!op) return;
      if (on) {
        const y = op.headY() + 0.07;
        if (Math.abs(ctl.target.y - y) < 0.01 && camera.position.distanceTo(ctl.target) < 1) return;
        ctl.target.set(0, y, 0); camera.position.set(0.28, y + 0.04, 0.85);
      } else { ctl.target.set(0, 0.95, 0); camera.position.set(0.9, 1.25, 4.2); }
    };
    el.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => {
      if (b.dataset.view === 'face') { zoom(true); return; }
      if (ctl.target.y > 1.2) zoom(false);
      const a = +b.dataset.view, d = camera.position.distanceTo(ctl.target);
      camera.position.set(ctl.target.x + Math.sin(a) * d, 1.25, ctl.target.z + Math.cos(a) * d);
    }));
    const size = () => {
      const w = host.clientWidth, h = host.clientHeight;
      renderer.setSize(w, h, false); camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(size); ro.observe(host); size();
    let last = performance.now(), live = true, hold = false;
    renderer.setAnimationLoop(() => {
      if (!live || document.hidden) return;
      const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
      if (!reduce && !hold) op.update(dt);
      ctl.update();
      renderer.render(scene, camera);
    });
    window._lab = { op: () => op, at: (n, t) => { hold = true; op.at(n, t); }, play: () => { hold = false; }, bg: hex => { scene.background.set(hex); }, view: (a, dist, h) => { const d = dist || camera.position.distanceTo(ctl.target); camera.position.set(Math.sin(a) * d, h || 1.25, Math.cos(a) * d); ctl.update(); renderer.render(scene, camera); } };
    stop = () => {
      live = false; renderer.setAnimationLoop(null); ro.disconnect(); ctl.dispose();
      op.dispose(); op = null; if (ac) ac.close(); ac = null;
      scene.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
      renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove();
      delete window._lab; zoom = null;
    };
  }

  function unmount() {
    if (window.IdleAudio) IdleAudio.stop();
    if (stop) stop(); stop = null;
    if (offTheme) offTheme(); offTheme = null;
    el = null;
  }

  return { title: 'Character Lab', mount, unmount };
})());
