// #/home: the world map of where players are (js/app/worldmap.js), the race against Art,
// his numbers, a line pointing to the rest of the site, the 3D keyboards, his videos and
// the section for brands.
// The layout follows the calm rules in css/site.css under .page-home.
Router.register('home', (() => {
  const VIDEOS = [
    ['https://www.instagram.com/10000wpm/reel/DQOgF1njxv7/', 'Follower count', '1 follower = 1 word', 'The Typemaster types one word for each follower he has.'],
    ['https://www.instagram.com/10000wpm/reel/DfML79wAKiM/', 'Tip', 'Easiest way to type faster', 'His tip for getting past 150 wpm.'],
    ['https://www.instagram.com/10000wpm/reel/DfwWq1ERVOS/', 'Collab', 'Womier SK61 HE', 'His first collab with Womier.'],
    ['https://www.instagram.com/10000wpm/reel/Dfm2oO9Aemm/', 'Sound test', 'AULA F99 Pro', 'Speed typing sound test on the F99 Pro.'],
    ['https://www.instagram.com/10000wpm/reel/DfwhXtSxWHB/', 'Sound test', 'LOGA Yaksa 75 Clear', 'Typing on the Maiyarap edition.'],
    ['https://www.instagram.com/10000wpm/reel/Dftm1bdAdMg/', 'Sound test', 'Corsair Vanguard 96', 'Typing on the wireless version.'],
  ];
  const BOARDS = ['AULA F99 Pro', 'Womier SK61 HE', 'LOGA Yaksa Pro 75', 'Attack Shark X68 HE', 'Corsair Vanguard 96', 'Chilkey SF60', 'Neolution Singular Core', 'Solakaka A99 Pro', 'Kemove K98SE'];

  let stops = [];

  function mount(el) {
    const e = UI.esc;
    // the network layer only adds names and profile links, so it waits until the page is up
    if (window.Lazy && !window.MultiUI) (window.requestIdleCallback || (f => setTimeout(f, 1200)))(() => Lazy.need('net').catch(() => {}), { timeout: 4000 });
    el.innerHTML = `
      <div class="home">
        <section class="hero-map" aria-labelledby="map-h">
          <div class="hm-frame">
            <div class="hm-hud">
              <p class="hm-brand"><svg class="hm-word" viewBox="0 0 2074 456" role="img" aria-label="CTRL"><use href="#i-ctrl-word"/></svg> // Keyspace ops map</p>
              <div class="hm-live">
                <p class="hm-stat"><small><span class="l">Online now</span><span class="s">Online</span></small><b data-k="online">-</b></p>
                <p class="hm-stat hm-bossbar"><small><span class="l">Fighting Syntax Error</span><span class="s">Syntax Error</span></small><b data-k="inBoss">-</b><span class="bar" aria-hidden="true"><i data-hud-bar></i></span><b class="pct" data-k="hp">-</b></p>
                <p class="hm-stat"><small><span class="l">Duels running</span><span class="s">Duels</span></small><b data-k="duels">-</b></p>
                <p class="hm-stat"><small><span class="l">Words typed today</span><span class="s">Words today</span></small><b data-k="words">-</b></p>
                <p class="hm-stat hm-chat"><small>In Open Port</small><b data-k="chat">-</b></p>
              </div>
              <div class="hm-live hm-day" hidden>
                <p class="hm-stat"><small data-k="d-date"></small><b data-k="d-day"></b></p>
                <p class="hm-stat"><small>Operators</small><b data-k="d-players"></b></p>
                <p class="hm-stat"><small>Countries</small><b data-k="d-countries"></b></p>
                <p class="hm-stat"><small>Peak online</small><b data-k="d-peak"></b></p>
                <p class="hm-stat"><small>Words typed</small><b data-k="d-words"></b></p>
                <p class="hm-stat"><small>Bosses beaten</small><b data-k="d-defeats"></b></p>
              </div>
              <span class="hm-demo" hidden>Demo data</span>
            </div>
            <div class="hm-mapwrap">
              <div class="hm-intro">
                <p class="hm-kicker">Incoming transmission</p>
                <h1 id="map-h">CTRL needs operators.</h1>
                <p class="hm-lede">You don't need to be the fastest. You need to keep typing. Founded by the Typemaster, 10000wpm.</p>
                <div class="hm-go"><a class="btn" href="#/type">Start typing</a></div>
              </div>
              <div class="hm-stage" data-map-stage>
                <div class="hm-map" data-map>
                  <canvas aria-hidden="true"></canvas>
                  <div class="hm-calls" aria-hidden="true"></div>
                  <nav class="hm-missions" aria-label="Game modes on the map"></nav>
                  <div class="hm-obs" role="group" aria-label="Outbreaks"></div>
                  <div class="hm-dots" role="group" aria-label="Countries with operators"></div>
                </div>
              </div>
              <p class="hm-drag" hidden>Drag to see more</p>
              <p class="hm-banner" role="status" hidden></p>
              <div class="hm-card" hidden></div>
            </div>
            <div class="hm-strip">
              <div class="hm-filter" role="group" aria-label="Map layers">
                <button type="button" data-view="missions" aria-pressed="true">Missions</button><button type="button" data-view="players" aria-pressed="false">Operators</button><button type="button" data-view="both" aria-pressed="false">Both</button>
              </div>
              <p class="hm-count" data-map-count></p>
              <div class="hm-time">
                <button type="button" data-play aria-pressed="false">Play</button>
                <input type="range" min="1" max="1" value="1" step="1" data-day aria-label="Day since launch">
                <output data-day-out>Today</output>
                <button type="button" data-now>Now</button>
                <button type="button" data-compare aria-pressed="false">Compare</button>
              </div>
            </div>
            <div class="hm-compare" hidden></div>
            <div class="hm-feedbox"><span class="hm-demo" hidden>Demo data</span><ol class="hm-feed" aria-label="What operators are doing"></ol></div>
            <p class="sr-only" aria-live="polite" data-feed-live></p>
            <ul class="hm-modes" aria-label="Game modes"></ul>
          </div>
        </section>

        <section class="home-welcome" id="welcome" aria-labelledby="welcome-h">
          <p class="hw-kicker">[ WELCOME TO THE CTRL NETWORK ]</p>
          <h2 id="welcome-h">Welcome, Operator.</h2>
          <p>Our mission is to defend the network against digital threats. We fight not as individuals, but as one collective force.</p>
          <p>Every operator matters. Every keystroke makes a difference. No matter your speed or experience, your contribution brings us closer to victory.</p>
          <p class="hw-need">The network needs you.</p>
          <a class="btn hw-join" href="#/boss">[ JOIN THE RAID ]</a>
        </section>

        <section class="home-art" aria-label="The Typemaster">
          <p class="ha-stats">
            <span><b>${TT.ART_WPM}</b> best wpm in his reels</span>
            <span><b>25.5K</b> followers on <a href="https://www.instagram.com/10000wpm/" target="_blank" rel="noopener">Instagram</a></span>
            <span><b>983</b> posts</span>
          </p>
          <p class="ha-bio">The Typemaster types random words from Monkeytype's common 1,000 English words in his reels and runs sound tests on the keyboards brands send him.</p>
        </section>

        <section class="sec" id="keyboards">
          <div class="sec-head">
            <h2>Keyboards the Typemaster types on</h2>
            <p>Press or tap a key to type on the board and hear how it sounds.</p>
          </div>
          <div class="kb-layout">
            <div class="kb-stage" data-stage>
              <div class="kb-loading">Loading</div>
              <div class="kb-typed" aria-live="off"></div>
              <div class="kb-picker" role="tablist" aria-label="Keyboards"></div>
            </div>
            <aside class="spec" data-spec aria-live="polite"></aside>
          </div>
        </section>

        <section class="sec" id="videos">
          <div class="sec-head"><h2>Videos</h2><p>Reels from his Instagram.</p></div>
          <ul class="vids">
            ${VIDEOS.map(([u, k, t, p]) => `<li><a class="vid" href="${e(u)}" target="_blank" rel="noopener">
              <span class="kind">${e(k)}</span><b>${e(t)}</b><span class="what">${e(p)}</span></a></li>`).join('')}
          </ul>
        </section>

        <section class="sec" id="brands">
          <div class="sec-head"><h2>Send The Typemaster a keyboard</h2></div>
          <div class="brands">
            <div class="br-how">
              <p>The Typemaster types on new keyboards on camera for his 25.5K followers on Instagram. Each board gets its own reel of him typing on Monkeytype with the sound up.</p>
              <ol>
                <li>Send the board and your launch date to his Instagram.</li>
                <li>The Typemaster types on it and posts the reel.</li>
                <li>Your board is added to the 3D keyboards on this site with its specs and a link to your store.</li>
              </ol>
              <a class="btn" href="https://ig.me/m/10000wpm" target="_blank" rel="noopener">Try to contact the Typemaster</a>
            </div>
            <div class="br-list">
              <h3>Boards the Typemaster has typed on</h3>
              <ul class="board-list">${BOARDS.map(b => `<li>${e(b)}</li>`).join('')}</ul>
            </div>
          </div>
        </section>

        <p class="since">The Typemaster could have typed <b data-since>0</b> words since you opened this page.</p>
      </div>`;

    stops.push(WorldMap.mount(el.querySelector('.hero-map')));
    // the keyboards sit far below the map, so three.js loads when they come near the screen
    const stage = el.querySelector('[data-stage]');
    let stopKb = null;
    const near = new IntersectionObserver(([en]) => {
      if (!en.isIntersecting) return;
      near.disconnect();
      stopKb = KB3D.mount(stage, el.querySelector('[data-spec]'));
    }, { rootMargin: '600px 0px' });
    near.observe(stage);
    stops.push(() => { near.disconnect(); if (stopKb) stopKb(); });

    const since = el.querySelector('[data-since]');
    const opened = performance.now();
    const iv = setInterval(() => {
      since.textContent = UI.fmt(((performance.now() - opened) / 60000) * TT.ART_WPM);
    }, 250);
    stops.push(() => clearInterval(iv));
    nudge(el);
    raidCall(el);
  }
  // Sybil's raid call, from Art's mock-up (Gid, 5 Dec 2026): once a day on the map, for a player who has had her
  // first-visit intro (js/app/entry.js). It waits out the way in and any other transmission that is up.
  function raidCall(el) {
    let tries = 0;
    const t = setInterval(() => {
      if (!el.isConnected || ++tries > 12) return clearInterval(t);
      if (document.documentElement.classList.contains('intro') || (window.Typemaster && Typemaster.active())) return;
      clearInterval(t);
      try { if (!localStorage.getItem('wpm-tm-home') || localStorage.getItem('wpm-tm-raid') === UI.day()) return; } catch (e) { return; }
      if (!window.Lazy) return;
      Lazy.need('typemaster').then(() => {
        if (!el.isConnected || Typemaster.active()) return;
        try { localStorage.setItem('wpm-tm-raid', UI.day()); } catch (e) {}
        Typemaster.show('raid', [
          { text: "New intel just came in. Multiple nodes are under attack and we're rallying operators for the next raid.", anim: 'idle' },
          { text: "Your typing is more than speed\u2014 it's our weapon. Every word you type helps us push back and secure the network.", anim: 'proud' },
        ], { force: true, big: true, title: 'Welcome back, operator.', ask: 'Ready to join the operation?',
          actions: [{ label: 'View news', href: '#/commons/news', icon: 'doc' }, { label: 'Join raid', href: '#/boss', icon: 'go' }],
          at: el.querySelector('.hm-mapwrap'), atMin: 960 });
      }).catch(() => {});
    }, 2000);
    stops.push(() => clearInterval(t));
  }

  // the line under the welcome for players with no runs, no placement test and no lessons yet.
  // Hide keeps it hidden on this device.
  function nudge(el) {
    const l = WPM.learn();
    if (WPM.sessions().length || l.placement || Object.keys(l.lessons || {}).length || TT.store.get('wpm-learn-nudge', '') === 'off') return;
    const p = UI.el(`<p class="home-nudge"><span>New to typing? The <a href="#/type/learn">academy</a> teaches it from the home row.</span>
      <button type="button" aria-label="Hide this line"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3l6 6M9 3l-6 6"/></svg></button></p>`);
    p.querySelector('button').addEventListener('click', () => { TT.store.set('wpm-learn-nudge', 'off'); p.remove(); });
    const hi = el.querySelector('.home-welcome');
    if (hi) hi.after(p); else el.prepend(p);
  }

  function unmount() {
    stops.forEach(f => { try { f(); } catch (err) { console.error(err); } });
    stops = [];
  }

  return { title: 'Home', mount, unmount };
})());
