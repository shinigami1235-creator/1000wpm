// Loads each page's scripts and styles the first time the page opens, so a visit to
// #/type doesn't download the world boss, Breach or the room. index.html keeps only
// the shell, the typing engine, progress and Tilde.
//
// A group is a list of files plus the groups it needs first. Router.lazy(name, group)
// registers a stand-in page that loads the group, then mounts the real page, which
// registers itself under the same name when its script runs.
// Lazy.need(name) loads a group by hand; Lazy.provide('Room') loads whatever group
// defines that global (UI.waitFor calls it).
window.Lazy = (() => {
  const G = {
    words: { js: ['js/wordbank-common.js', 'js/wordbank.js'] },
    combat: { css: ['css/combat.css', 'css/cutin.css'], js: ['js/app/kb-shots.js', ...['bus', 'spells', 'combo', 'damage', 'engine', 'specials', 'bank', 'sfx', 'fx3d', 'inline', 'gauge', 'wordfx', 'selector', 'teamup'].map(f => `js/app/combat/${f}.js`), ...['cine', 'kit', 'score', 'doom', 'meteor', 'iceage', 'zeroday', 'forkbomb', 'team/duo', 'team/score-team', 'team/generic', 'team/generic2', 'team/syntax-wb', 'team/cutin'].map(f => `js/app/combat/cine/${f}.js`)] },
    // the Outbreak world (OUTBREAKS.md): the numbers, the simulation and the network seam; the home map and the
    // Outbreak pages both read it
    obCore: { js: ['js/app/sb-data.js', 'js/app/outbreak-data.js', 'js/net/outbreak-sim.js', 'js/net/outbreak-net.js'] },
    map: { need: ['obCore'], css: ['css/map.css'], js: ['js/app/community.js', 'js/app/missions.js', 'js/app/worldmap.js', 'js/app/activity.js'] },
    kb: { js: ['js/keyboards.js', 'js/kb3d.js'] },
    race: { need: ['words'], css: ['css/modes.css'], js: ['js/race-audio.js', 'js/race.js', 'js/games.js'] },
    passages: { js: ['js/learn/passages.js'] },
    learn: { need: ['words'], css: ['css/learn.css'],
      js: ['js/learn/coins.js', 'js/learn/passages.js', 'js/learn/wordsource.js', 'js/learn/keyboard.js', 'js/learn/lessons.js', 'js/learn/typer.js', 'js/app/learn.js', 'js/app/free.js', 'js/app/reel.js'] },
    net: { need: ['words', 'combat'], css: ['css/multi.css'],
      js: ['core', 'filter', 'chat-rules', 'chat-rooms', 'chat-lines', 'chat-sim', 'friends-sim', 'rating', 'typist', 'bot', 'duel-rules', 'party-rules', 'sim', 'ws', 'net']
        .map(f => `js/net/${f}.js`).concat('js/app/multi-ui.js') },
    // the World Boss is the fight (bossCore) plus a view: the 3D arena (boss) or Terminal mode (term), which
    // never loads three.js (Display mode in the typing options)
    bossCore: { need: ['words', 'combat'], css: ['css/battery.css'], js: ['js/app/battery.js', 'js/net/filter.js', 'js/net/chat-rules.js', 'js/app/boss-rules.js', 'js/app/boss-net.js', 'js/app/boss-squad.js', 'js/app/boss-audio.js', 'js/app/botkit.js', 'js/app/wordflow.js', 'js/app/faceoff-hud.js', 'js/app/ops-ui.js'] },
    boss: { need: ['bossCore'], js: ['js/app/bosskit.js', 'js/app/operator3d.js', 'js/app/raid-flight.js', 'js/app/camdir.js', 'js/room/aq.js', 'js/app/warm3d.js', 'js/app/syntax-dress.js', 'js/app/syntax-meshy.js', 'js/app/cannonfx.js', 'js/app/tell-beams.js', 'js/app/faceoff3d.js', 'js/app/root-hall.js', 'js/app/boss3d.js'] },
    term: { css: ['css/terminal.css'], js: ['js/app/term-art.js', 'js/app/term-kit.js', 'js/app/term-boss.js'] },
    // the Superboss the same way: the fight (sbCore) plus the 3D arena (sb3d) or Terminal mode (termSB)
    sbCore: { need: ['words', 'combat'], css: ['css/superboss.css'], js: ['js/app/wordflow.js', 'js/app/sb-data.js', 'js/app/sb-fight.js', 'js/app/sb-bot.js', 'js/app/sb-stream.js', 'js/app/sb-audio.js'] },
    sb3d: { need: ['sbCore'], js: ['js/room/aq.js', 'js/app/warm3d.js', 'js/app/camdir.js', 'js/app/botkit.js', 'js/app/bot-fighter.js', 'js/app/sb-kit.js', 'js/app/sb-hydra.js', 'js/app/sb-compiler.js', 'js/app/sb-leviathan.js', 'js/app/sb-sovereign.js', 'js/app/sb-sovereign-crown.js', 'js/app/sb-support.js', 'js/app/raid-help.js', 'js/app/sb-bots.js', 'js/app/sb-cam.js', 'js/app/sb-set.js', 'js/app/sb-scene.js'] },
    termSB: { need: ['sbCore'], css: ['css/terminal.css', 'css/terminal-sb.css'], js: ['js/app/term-art.js', 'js/app/term-kit.js', 'js/app/term-sb.js'] },
    rushBoard: { css: ['css/rush.css'], js: ['js/app/rush/board.js'] },
    rush: { need: ['words', 'combat', 'boss', 'rushBoard'], css: ['css/rush.css'],
      js: ['js/room/aq.js', 'js/app/warm3d.js', 'js/app/bot-fighter.js', 'js/app/orb-audio.js', ...['data', 'director', 'fight', 'audio', 'titanfx', 'titans', 'jackpot', 'bot', 'scene', 'page'].map(f => `js/app/rush/${f}.js`), 'js/app/raid-help.js'] },
    // these loaders add their own files after themselves, so the group is ready when the globals are
    breach: { js: ['js/breach/load.js'], ready: () => window.Breach && window.Breach.endlessScores },
    room: { js: ['js/room/load.js'], ready: () => window.Room && window.RoomItems },
    operator: { js: ['js/app/kb-shots.js', 'js/app/operator3d.js', 'js/app/op-stage.js'] },
    // the operator line-up and duel face-off before a fight (js/app/lineup.js); the fight pages have BotKit
    lineup: { need: ['operator'], js: ['js/app/lineup.js'] },
    // Art, the Typemaster, in his transmission panel; it loads 'operator' itself when it draws him in 3D
    typemaster: { css: ['css/typemaster.css'], js: ['js/app/typemaster.js'] },

    // pages
    // home draws without the network layer (and the combat code it needs); js/app/home.js loads it
    // once the browser is idle, for the player names and links on the map
    'page:home': { need: ['map', 'kb'], js: ['js/hero.js', 'js/app/home.js'] },
    'page:type': { need: ['words'], css: ['css/modes.css', 'css/play-style.css', 'css/focus-hud.css'], js: ['js/app/play-style.js', 'js/app/type.js', 'js/app/type-tabs.js'] },
    'page:play': { need: ['race'], js: ['js/app/missions.js', 'js/app/play-picker.js', 'js/app/play.js'] },
    'page:boss': { need: () => (term() ? ['bossCore', 'term'] : ['boss']), js: ['js/app/boss.js'], pre: () => (term() ? [] : ['three', 'gltf']) },   // the raid is bots now, so the operator models (about 520 KB) aren't preloaded
    'page:superboss': { need: () => (term() ? ['sbCore', 'termSB'] : ['sb3d']), js: ['js/app/superboss.js'] },
    'page:duel': { need: ['net'], js: ['js/app/botkit.js', 'js/app/bot-fighter.js', 'js/app/orb-audio.js', 'js/app/wordflow.js', 'js/app/camdir.js', 'js/app/arena-audio.js', 'js/app/duel-sfx.js', 'js/app/duel-arena.js', 'js/app/duel-spellfx.js', 'js/app/duel3d.js', 'js/app/showdown-rules.js', 'js/app/showdown.js', 'js/app/duel.js'], pre: ['three'] },
    // #/outbreaks and #/outbreak/<id>; a fight loads the Boss Rush (small) or the Superboss (medium) group when it opens
    'page:outbreaks': { need: ['obCore'], css: ['css/outbreaks.css', 'css/battery.css'], js: ['js/app/battery.js', 'js/app/outbreak-fight.js', 'js/app/outbreaks.js'] },
    // Party was folded into Outbreaks (3 Dec 2026): #/party goes to #/outbreaks; its files stay, unlinked
    'page:party': { need: ['net'], js: ['js/room/aq.js', 'js/app/warm3d.js', 'js/app/wordflow.js', 'js/app/boss-audio.js', 'js/app/rush/audio.js', 'js/app/botkit.js', 'js/app/bot-fighter.js', 'js/app/orb-audio.js', 'js/app/camdir.js', 'js/app/arena-audio.js', 'js/app/party-arena.js', 'js/app/party3d.js', 'js/app/party.js'], pre: ['three'] },
    'page:u': { need: ['net'], js: ['js/app/players.js'] },
    'page:commons': { need: ['net'], css: ['css/commons.css'], js: ['js/app/player-card.js', 'js/app/commons.js'] },
    'page:leaderboard': { need: ['net'], js: ['js/app/leaderboard.js'] },
    'page:shop': { css: ['css/kbtry.css', 'css/lootbox.css'], js: ['js/app/botkit.js', 'js/app/kb-shots.js', 'js/app/kb-try.js', 'js/app/lootbox.js', 'js/app/shop.js'] },
    'page:room': { js: ['js/app/room.js'] },
    'page:collection': { css: ['css/collection.css'], js: ['js/app/cards.js', 'js/app/card3d.js', 'js/app/collection.js'], pre: ['three'] },
    'page:privacy': { css: ['css/legal.css'], js: ['js/app/legal.js'] },
    'page:terms': { css: ['css/legal.css'], js: ['js/app/legal.js'] },
    'page:settings': { need: ['words'], css: ['css/settings.css', 'css/combat.css'], js: ['js/app/wordflow.js', 'js/app/settings.js'] },
    'page:hangar': { css: ['css/hangar.css', 'css/battery.css'], js: ['js/app/idle-audio.js', 'js/app/botkit.js', 'js/app/bot-fighter.js', 'js/app/orb-audio.js', 'js/app/battery.js', 'js/app/hangar.js'], pre: ['three'] },
    'page:lab': { css: ['css/lab.css'], js: ['js/app/idle-audio.js', 'js/app/combat/sfx.js', 'js/app/kb-shots.js', 'js/app/operator3d.js', 'js/app/lab.js'], pre: ['three', 'gltf', 'model-full'] },
    firstClass: { css: ['css/ops.css', 'css/first-class.css'], js: ['js/app/ops-ui.js'] },
    account: { css: ['css/account.css'], js: ['js/app/account-ui.js'] },
    'page:profile': { need: ['net'], css: ['css/ops.css', 'css/outbreaks.css', 'css/play-style.css', 'css/account.css'], js: ['js/app/outbreak-data.js', 'js/app/stats-view.js', 'js/app/ops-ui.js', 'js/app/play-style.js', 'js/app/account-ui.js', 'js/app/profile.js'] },
  };
  // need and pre can be functions, read when the group loads: the World Boss's depend on the Display mode
  const term = () => !!(window.TypeOpts && TypeOpts.get('display') === 'terminal');
  const val = x => (typeof x === 'function' ? x() : x) || [];
  // Files a 3D page fetches only once its scripts run (three.js through the import map, the model
  // loader, the operator model): fetched from the start instead, alongside the page's scripts
  const PRE = {
    three: [['modulepreload', 'lib/three/build/three.module.min.js']],
    gltf: [['modulepreload', 'lib/three/examples/jsm/loaders/GLTFLoader.js'], ['modulepreload', 'lib/three/examples/jsm/libs/meshopt_decoder.module.js'],
      ['modulepreload', 'lib/three/examples/jsm/utils/BufferGeometryUtils.js']],
    // the saved operator's own body (male, female or Catbyte), not always the male
    'model-full': () => { const b = opBase(); return [['preload', `assets/operators/${b}.glb`, 'fetch'], ['preload', `assets/operators/${b}-mask.png`, 'image']]; },
    'model-lite': () => [['preload', `assets/operators/${opBase()}-lite.glb`, 'fetch']],
  };
  function opBase() {
    let b = 'male';
    try { const p = window.TT && TT.store ? TT.store.get('wpm-operator', null) : null; if (p && ['male', 'female', 'catbyte'].includes(p.base)) b = p.base; } catch (e) {}
    return b;
  }
  function preload(keys) {
    for (const k of val(keys)) for (const [rel, f, as] of val(PRE[k])) {
      if (document.querySelector(`link[href="${f}"]`)) continue;
      const l = Object.assign(document.createElement('link'), { rel, href: f });
      if (as) l.as = as;
      if (as) l.crossOrigin = 'anonymous';   // the same request three.js makes (fetch and img both anonymous), so the browser reuses it
      document.head.append(l);
    }
  }
  // the group that defines each global other pages wait on
  const PROVIDES = { Breach: 'breach', Room: 'room', RoomItems: 'room', RushPage: 'rush', RushBoard: 'rushBoard',
    MultiUI: 'net', Net: 'net', Operator: 'operator', OpStage: 'operator', WordBank: 'words', LEARN: 'learn', Combat: 'combat', OutbreakNet: 'obCore' };

  const files = new Map(), groups = new Map();
  const url = f => new URL(f, document.baseURI).href;
  const have = f => !!document.querySelector(`script[src="${f}"],link[rel="stylesheet"][href="${f}"]`);

  function css(f) {
    if (!files.has(f)) files.set(f, have(f) ? Promise.resolve() : new Promise(ok => {
      const l = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: f });
      l.onload = l.onerror = () => ok();   // a missing style shouldn't stop the page
      document.head.append(l);
    }));
    return files.get(f);
  }
  // scripts go in with async off, so they download together and run in list order
  function js(f) {
    if (!files.has(f)) files.set(f, have(f) ? Promise.resolve() : new Promise((ok, fail) => {
      const s = Object.assign(document.createElement('script'), { src: url(f), async: false });
      s.onload = () => ok();
      s.onerror = () => { files.delete(f); fail(new Error(f + ' did not load')); };
      document.head.append(s);
    }));
    return files.get(f);
  }

  function need(name) {
    if (groups.has(name)) return groups.get(name);
    const g = G[name];
    if (!g) return Promise.reject(new Error('no group ' + name));
    preload(g.pre);
    const p = Promise.all(val(g.need).map(need))
      .then(() => Promise.all([...(g.css || []).map(css), ...g.js.map(js)]))
      .then(() => g.ready && until(g.ready))
      .catch(e => { groups.delete(name); throw e; });
    groups.set(name, p);
    return p;
  }
  const until = (test, ms = 30000) => new Promise((ok, fail) => {
    const t0 = Date.now();
    (function poll() { if (test()) ok(); else if (Date.now() - t0 > ms) fail(new Error('timed out')); else setTimeout(poll, 100); })();
  });
  const provide = global => window[global] || !PROVIDES[global] ? Promise.resolve() : need(PROVIDES[global]);

  // warm the next likely page once the current one is idle, without running anything
  function prefetch(name) {
    const g = G[name];
    if (!g) return;
    for (const f of [...(g.css || []), ...g.js]) {
      if (files.has(f) || document.querySelector(`link[href="${f}"]`)) continue;
      document.head.append(Object.assign(document.createElement('link'), { rel: 'prefetch', href: f }));
    }
    val(g.need).forEach(prefetch);
  }

  // a pointer over a link, or focus on it, warms that page's files before the click
  const warm = ev => {
    const a = ev.target.closest && ev.target.closest('a[href^="#/"]');
    if (a) prefetch('page:' + a.getAttribute('href').slice(2).split('/')[0]);
  };
  document.addEventListener('pointerover', warm, { passive: true });
  document.addEventListener('focusin', warm);

  return { need, provide, prefetch, groups: G };
})();

// the Outbreak pages, and #/party, which became Outbreaks (3 Dec 2026): registered here so the page list in
// index.html (under its CSP hash) stays as it is. Router.lazy('party') there finds this page and leaves it.
if (window.Router) {
  Router.lazy('outbreaks', 'page:outbreaks');
  Router.lazy('outbreak', 'page:outbreaks');
  Router.lazy('collection', 'page:collection');
  Router.register('party', { title: 'Outbreaks', mount() { location.replace('#/outbreaks'); }, unmount() {} });
}
