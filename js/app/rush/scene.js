// Boss Rush in three.js: one arena whose colours follow the boss's Breach chapter,
// lean copies of the five Breach bosses and Syntax Error built in the same holo and
// edge style and the combat layer's effects (js/app/combat/fx3d.js) aimed at them.
// The World Boss scene (boss3d.js) is left alone; this is a separate, smaller scene.
//
//   const s = RushScene.mount(host, { onImpact(h, x, y) })   returns at once and draws once three.js loads
//   s.setBoss(slot)          build the boss for a RushData.slot() and shift the arena to its colours
//   s.setFrac(f)  s.windup(ms)  s.windupEnd()  s.slam()  s.stun(ms)  s.setShield(f|null)  s.enrage(on)
//   s.setSign(text)          The Signboard's sign
//   s.gifts(ids, due)  s.giftGone(id)  s.packet(id, due)  s.returnShot(id)  s.packetHit(id)
//   s.speakers(on)  s.speakerOff(order)
//   s.sig(id, kind, due)  s.sigDone(id)  s.sigHit(id)  s.sigGone(id)   the signature move's objects
//                            (sign, page, byte, decoy, mute, popup); screen('sig:<id>') places their word
//   s.stage(n)               a new phase: the boss grows, glitches and moves faster
//   s.lunge()                a short lunge at you, for each signature attack
//   s.hit(h)                 a word's shot from your marker; onImpact(h, x, y) when it lands
//   s.cast(id, { hits, effect })  s.fizzle(id, how)  s.aura(name, on)  s.fxEvent(kind)  s.react(kind, power, extra)
//   s.hurt()  s.defeat()  s.screen(key, out)  s.pause(on)  s.info()  s.dispose()
window.RushScene = (() => {
  let libs = null;
  function load() {
    libs ||= Promise.all([
      import('three'),
      import('three/addons/postprocessing/EffectComposer.js'),
      import('three/addons/postprocessing/RenderPass.js'),
      import('three/addons/postprocessing/UnrealBloomPass.js'),
      import('three/addons/postprocessing/OutputPass.js'),
      import('three/addons/postprocessing/ShaderPass.js'),
      import('three/addons/geometries/RoundedBoxGeometry.js'),
    ]).catch(e => { libs = null; throw e; });
    return libs;
  }

  function mount(host, opts = {}) {
    let impl = null, gone = false;
    const pend = { slot: null, frac: 1, shield: null, sign: null };
    const call = (name, ...a) => (impl && impl[name] ? impl[name](...a) : undefined);
    const ctl = {
      ready: load().then(([THREE, EC, RP, UB, OP, SP, RB]) => {
        if (gone) return false;
        impl = build(host, { ...opts, RoundedBoxGeometry: RB.RoundedBoxGeometry }, THREE, EC.EffectComposer, RP.RenderPass, UB.UnrealBloomPass, OP.OutputPass, SP.ShaderPass);
        if (pend.slot) impl.setBoss(pend.slot, true);
        impl.setFrac(pend.frac);
        impl.setShield(pend.shield);
        if (pend.sign) impl.setSign(pend.sign);
        if (pend.mates) impl.mates(pend.mates);
        return true;
      }),
      setBoss: (s, instant) => { pend.slot = s; pend.frac = 1; pend.shield = null; pend.sign = null; call('setBoss', s, instant); },
      setFrac: f => { pend.frac = f; call('setFrac', f); },
      setShield: f => { pend.shield = f; call('setShield', f); },
      setSign: t => { pend.sign = t; call('setSign', t); },
      mates: list => { pend.mates = list; call('mates', list); },
      hit: h => { if (impl && impl.live()) impl.hit(h); else if (opts.onImpact) opts.onImpact(h, null, null); },
      screen: (k, out) => (impl ? impl.screen(k, out) : null),
      info: () => (impl ? impl.info() : null),
      dispose: () => { gone = true; if (impl) impl.dispose(); impl = null; },
    };
    for (const n of ['windup', 'windupEnd', 'slam', 'stun', 'enrage', 'gifts', 'giftGone', 'packet', 'returnShot', 'packetHit',
      'speakers', 'speakerOff', 'moveEnd', 'heat', 'cast', 'fizzle', 'aura', 'fxEvent', 'react', 'hurt', 'defeat', 'pause',
      'sig', 'sigDone', 'sigHit', 'sigGone', 'stage', 'lunge', 'review', 'threat', 'moveDone', 'preview', 'titan', 'internals', 'bench', 'entrance', 'cutaway', 'key', 'typo', 'guard', 'lose', 'botInfo', 'gameCam', 'moment', 'cineCtx', 'teamCtx', 'mateShot', 'mateInfo', 'setInfo']) ctl[n] = (...a) => call(n, ...a);
    return ctl;
  }

  function build(host, opts, THREE, EffectComposer, RenderPass, UnrealBloomPass, OutputPass, ShaderPass) {
    const V = THREE.Vector3;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let calmSet = true;
    try { const s = JSON.parse(localStorage.getItem('wpm-breach-settings') || '{}'); calmSet = s.reduceFlash !== false; } catch (e) {}
    const calm = reduce || calmSet;
    const rnd = (a, b) => a + Math.random() * (b - a);
    const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
    const ease = x => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
    const smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
    const C = (hex, k = 1) => new THREE.Color(hex).multiplyScalar(k);
    // the scene's clock: real time, or for review shots a fixed step a frame (window.__rushStep, tests only)
    let vclock = 0;
    const pnow = () => (window.__rushStep ? vclock * 1000 : performance.now());
    const nowS = () => pnow() / 1000;
    // GPU resources: the arena's stay until dispose, each boss's go when the next boss arrives
    const keep = [];
    let bucket = null;
    const own = x => ((bucket || keep).push(x), x);

    const flashes = [];
    function canFlash() {
      const t = pnow();
      while (flashes.length && t - flashes[0] > 1000) flashes.shift();
      if (flashes.length >= (calm ? 2 : 3)) return false;
      flashes.push(t); return true;
    }

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(1.5, devicePixelRatio || 1));
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.localClippingEnabled = true;   // the titans' reveal and dissolve
    renderer.info.autoReset = false;      // info() reports the whole frame, every pass
    host.prepend(renderer.domElement);
    renderer.domElement.setAttribute('aria-hidden', 'true');
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(Theme.hex('bg-0'));
    scene.fog = new THREE.Fog(Theme.hex('bg-0'), 22, 70);
    const camera = new THREE.PerspectiveCamera(44, 1, 0.1, 200);

    // ---------- textures ----------
    function canvasTex(w, h, draw, srgb = true) {
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      draw(cv.getContext('2d'), w, h);
      const t = own(new THREE.CanvasTexture(cv));
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    }
    function textTex(text, { w = 512, h = 128, size = 64, col = '#ffffff', font = 'JetBrains Mono, monospace', frame = false } = {}) {
      return canvasTex(w, h, (c) => {
        c.clearRect(0, 0, w, h);
        if (frame) { c.strokeStyle = col; c.lineWidth = 4; c.strokeRect(6, 6, w - 12, h - 12); }
        c.fillStyle = col; c.font = `700 ${size}px ${font}`; c.textAlign = 'center'; c.textBaseline = 'middle';
        let s = size;
        while (c.measureText(text).width > w - 24 && s > 12) { s -= 4; c.font = `700 ${s}px ${font}`; }
        c.fillText(text, w / 2, h / 2 + 2);
      });
    }
    const glowTex = canvasTex(128, 128, c => {
      const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g; c.fillRect(0, 0, 128, 128);
    }, false);
    const codeTex = canvasTex(512, 512, c => {
      c.font = '20px monospace';
      const CH = '01{}[]<>/=+*#$abcdef';
      for (let x = 0; x < 512; x += 16) for (let y = 0; y < 512; y += 22) {
        if (Math.random() < 0.5) { c.fillStyle = `rgba(255,255,255,${rnd(0.15, 0.9).toFixed(2)})`; c.fillText(CH[Math.floor(Math.random() * CH.length)], x, y); }
      }
    });
    codeTex.wrapS = codeTex.wrapT = THREE.RepeatWrapping; codeTex.repeat.set(6, 3);
    const glyphTex = {};
    function glyph(ch) {
      if (!glyphTex[ch]) { const b = bucket; bucket = null; glyphTex[ch] = textTex(ch, { w: 64, h: 64, size: 52 }); bucket = b; }
      return glyphTex[ch];
    }

    // ---------- arena ----------
    const pal = { a: C(Theme.hex('accent')), b: C(Theme.hex('accent-dim')), bg: C(Theme.hex('bg-0')), fog: C(Theme.hex('bg-0')) };
    const palTo = { a: pal.a.clone(), b: pal.b.clone(), bg: pal.bg.clone(), fog: pal.fog.clone() };
    let palT = 1;
    const wallMat = own(new THREE.MeshBasicMaterial({ map: codeTex, color: pal.b.clone(), transparent: true, opacity: 0.22, depthWrite: false, fog: false }));
    const wall = new THREE.Mesh(own(new THREE.PlaneGeometry(130, 52)), wallMat);
    wall.position.set(0, 18, -34); scene.add(wall);
    const grid = new THREE.GridHelper(120, 60, '#ffffff', '#ffffff');
    grid.material.transparent = true; grid.material.opacity = 0.3; grid.material.color = pal.b.clone();
    own(grid.geometry); own(grid.material); scene.add(grid);
    const ringMat = own(new THREE.MeshBasicMaterial({ color: pal.a.clone(), side: THREE.DoubleSide, transparent: true, opacity: 0.8 }));
    for (const [a, b] of [[3.4, 3.52], [4.8, 4.86]]) {
      const m = new THREE.Mesh(own(new THREE.RingGeometry(a, b, 96)), ringMat); m.rotation.x = -Math.PI / 2; m.position.y = 0.02; scene.add(m);
    }
    // pillars of data around the back of the arena
    const pilLine = own(new THREE.LineBasicMaterial({ color: pal.b.clone(), transparent: true, opacity: 0.8 }));
    const pilFill = own(new THREE.MeshBasicMaterial({ color: '#010402' }));
    const pilGeo = own(new THREE.BoxGeometry(1, 1, 1)), pilEdge = own(new THREE.EdgesGeometry(pilGeo));
    for (let i = 0; i < 16; i++) {
      const a = Math.PI * (0.06 + 0.88 * i / 15), r = rnd(26, 34), hgt = rnd(4, 15), w = rnd(1.4, 2.6);
      const g = new THREE.Group(); g.position.set(-Math.cos(a) * r, hgt / 2, -Math.sin(a) * r * 0.6 - 8); g.scale.set(w, hgt, w);
      g.add(new THREE.Mesh(pilGeo, pilFill)); g.add(new THREE.LineSegments(pilEdge, pilLine));
      scene.add(g);
    }
    // your side of the arena: HOME is the spot the game shot is built round, YOU is your bot's body
    // (js/app/rush/bot.js) as it flies round the boss, where shots and spells leave and the boss aims
    const HOME = new V(0, 0.9, 8.6), YOU = HOME.clone();
    const youMat = own(new THREE.MeshBasicMaterial({ color: C(Theme.hex('accent'), 1.6), transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
    const youRing = new THREE.Mesh(own(new THREE.RingGeometry(0.55, 0.62, 48)), youMat); youRing.rotation.x = -Math.PI / 2; youRing.position.set(YOU.x, 0.03, YOU.z); scene.add(youRing);
    const youGem = new THREE.Mesh(own(new THREE.OctahedronGeometry(0.22, 0)), youMat); youGem.position.copy(YOU); scene.add(youGem);
    // your bot: when it's there the ring sits under it on the floor and the gem goes
    const bot = window.RushBot && !window.__rushNoBot ? (() => { try { return RushBot.create(THREE, scene, { RoundedBoxGeometry: opts.RoundedBoxGeometry, sound: opts.botSound, reduce }); } catch (e) { console.warn('rush bot', e); return null; } })() : null;
    if (bot) { youGem.visible = false; youMat.opacity = 0.45; }
    // a key, a fill and a rim in the boss's colour for the bot; the titans bring their own lights, so these
    // are on only for the Breach bosses, whose arenas are lines and glow with nothing lit
    const botLights = new THREE.Group();
    if (bot) {
      const bh = new THREE.HemisphereLight('#c8d4e0', '#0a0c10', 0.9), bk = new THREE.DirectionalLight('#ffffff', 2.0), br = new THREE.DirectionalLight('#ffffff', 1.6);
      bk.position.set(6, 9, 10); br.position.set(-4, 5, -8); botLights.add(bh, bk, br); botLights.userData.rim = br; scene.add(botLights);
    }
    const shots = [];   // words waiting for the bot's strike to release them: { at, h }

    // ---------- materials for the boss figures ----------
    const lineMats = [];   // every boss edge material, tinted red on a wind-up
    const L = (col, k = 1.6) => { const m = own(new THREE.LineBasicMaterial({ color: C(col, k), transparent: true, opacity: 1 })); m.userData.base = m.color.clone(); lineMats.push(m); return m; };
    const F = (col, k = 0.18) => own(new THREE.MeshBasicMaterial({ color: C(col, k), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    const DARK = own(new THREE.MeshBasicMaterial({ color: '#020a06' }));
    const glowM = (col, k = 2.5) => own(new THREE.MeshBasicMaterial({ color: C(col, k) }));
    const addM = (col, k, map) => own(new THREE.MeshBasicMaterial({ color: C(col, k), map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    function part(geo, col, parent, x = 0, y = 0, z = 0, k = 1.6) {
      own(geo);
      const g = new THREE.Group(); g.position.set(x, y, z);
      const inner = new THREE.Mesh(geo, DARK); inner.scale.setScalar(0.97); g.add(inner);
      g.add(new THREE.Mesh(geo, F(col)));
      g.add(new THREE.LineSegments(own(new THREE.EdgesGeometry(geo, 25)), L(col, k)));
      parent.add(g); return g;
    }

    // ---------- reflections for the titans' metal ----------
    // A small studio for each titan, baked once into an environment map: a soft white key overhead and in
    // front, strips of the titan's colour behind and below, dark everywhere else, so polished trim catches a
    // highlight and the plates pick up the arena's colour at their edges. 128 px, rebuilt per boss.
    let pmrem = null, reviewCam = null;
    // the camera director (js/app/camdir.js), made once the camera is placed; want() asks it for a shot
    let director = null, threatMs = Infinity;
    const want = (n, x) => (director ? director.want(n, x === undefined ? {} : { x }) : false);   // reviewCam: a fixed camera for review shots (tests only)
    function envFor(b) {
      try {
        pmrem ||= new THREE.PMREMGenerator(renderer);
        const es = new THREE.Scene(), tmp = [];
        const T = x => (tmp.push(x), x);
        es.background = new THREE.Color(b.base || '#050608').multiplyScalar(0.6);
        const panel = (w, h, col, k, x, y, z, rx, ry) => {
          const m = new THREE.Mesh(T(new THREE.PlaneGeometry(w, h)), T(new THREE.MeshBasicMaterial({ color: C(col, k), side: THREE.DoubleSide })));
          m.position.set(x, y, z); m.rotation.set(rx, ry, 0); es.add(m);
        };
        panel(14, 6, '#ffffff', 1.6, -3, 9, 6, Math.PI / 2.6, 0);         // the key, high and in front
        panel(30, 2.5, b.color, 1.8, 0, 2, -12, 0, 0);                      // a band of the titan's colour behind
        panel(2, 14, b.color, 1.3, 12, 4, -4, 0, -Math.PI / 2.5);           // a rim strip on each side
        panel(2, 14, b.color2 || b.color, 1.1, -12, 4, -4, 0, Math.PI / 2.5);
        panel(40, 40, b.color, 0.12, 0, -4, 0, -Math.PI / 2, 0);             // the floor's glow
        const rt = pmrem.fromScene(es, 0.04, 0.1, 100, { size: 128 });
        tmp.forEach(x => x.dispose());
        own({ dispose: () => rt.dispose() });
        return rt.texture;
      } catch (e) { return null; }
    }

    // ---------- each titan's arena ----------
    // A floor that reflects the titan's colour, a soft contact shadow under it, dust in the light, and
    // props that say whose ground this is, kept to the sides and the back so nothing stands between the
    // titan and you: rubble and broken walls for the Siege Titan, firewall gates for the Warden, drifting
    // data blocks for the Colossus, a hall of gold-capped columns and a carpet for the King, half-built
    // scaffolds for Half-Compiled, and pipes, stacks and furnace grates for the Brute. Static props are
    // merged into one mesh per material.
    function mergeGeos(list) {
      const geos = list.map(([g, m]) => { const x = g.index ? g.toNonIndexed() : g.clone(); x.applyMatrix4(m); return x; });
      const n = geos.reduce((a, x) => a + x.attributes.position.count, 0);
      const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
      let o = 0;
      for (const x of geos) { pos.set(x.attributes.position.array, o * 3); nor.set(x.attributes.normal.array, o * 3); o += x.attributes.position.count; x.dispose(); }
      const g = own(new THREE.BufferGeometry());
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      return g;
    }
    const shadowTex = canvasTex(128, 128, c => {
      const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, 'rgba(0,0,0,0.85)'); g.addColorStop(0.5, 'rgba(0,0,0,0.45)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g; c.fillRect(0, 0, 128, 128);
    }, false);
    function arenaFor(b, env, BP) {
      const group = new THREE.Group(), id = b.kit || b.id;
      const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), Sc = new V(), P0 = new V();
      const at = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => M.compose(P0.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), Sc.set(sx, sy, sz)).clone();
      const box = own(new THREE.BoxGeometry(1, 1, 1)), cyl = own(new THREE.CylinderGeometry(0.5, 0.5, 1, 10)), oct = own(new THREE.CylinderGeometry(0.5, 0.5, 1, 8));
      const solid = [], lit = [];
      const mat = own(new THREE.MeshLambertMaterial({ color: new THREE.Color(b.base).lerp(new THREE.Color('#2b2f34'), 0.75), flatShading: true }));   // darker than the titan, so its outline stands off them
      const glowMat = own(new THREE.MeshBasicMaterial({ color: C(b.color, 2.2) }));
      // the floor: dark, polished, picking up the titan's colour from the environment
      // the floor: dark with a pool of the titan's light round where it stands, painted once into a texture
      // (a full-screen lit floor cost too much on slow machines for what it showed)
      const pool = new THREE.Color(b.color), base = new THREE.Color(b.base);
      const floorTex = canvasTex(256, 256, (c, w, h) => {
        c.fillStyle = '#' + base.clone().multiplyScalar(1.15).getHexString(); c.fillRect(0, 0, w, h);
        const g = c.createRadialGradient(w / 2, h * 0.47, 0, w / 2, h * 0.47, w * 0.5);
        const rgba = (k, a) => `rgba(${Math.round(pool.r * 255 * k)},${Math.round(pool.g * 255 * k)},${Math.round(pool.b * 255 * k)},${a})`;
        g.addColorStop(0, rgba(0.55, 0.5)); g.addColorStop(0.18, rgba(0.4, 0.28)); g.addColorStop(0.5, rgba(0.25, 0.08)); g.addColorStop(1, rgba(0, 0));
        c.fillStyle = g; c.fillRect(0, 0, w, h);
      });
      const floor = new THREE.Mesh(own(new THREE.PlaneGeometry(90, 90)), own(new THREE.MeshBasicMaterial({ map: floorTex })));
      floor.rotation.x = -Math.PI / 2; floor.position.set(0, -0.02, -8); group.add(floor);
      const shadow = new THREE.Mesh(own(new THREE.PlaneGeometry(1, 1)), own(new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, color: '#000000' })));
      shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.012; shadow.scale.set(11, 9, 1); shadow.renderOrder = 1; group.add(shadow);
      let anim = () => {};
      if (id === 'siege') {
        // rubble piles and the stumps of broken walls with hazard lamps
        for (const [px, pz] of [[-9, -4], [10, -5], [-13, -9], [14, -10], [-6, -12], [7, -13]]) for (let i = 0; i < 10; i++) {
          const s = rnd(0.4, 1.5); solid.push([box, at(px + rnd(-1.6, 1.6), s * 0.35, pz + rnd(-1.2, 1.2), rnd(0, 3), rnd(0, 3), rnd(0, 3), s, s * rnd(0.5, 1), s)]);
        }
        for (const [px, pz, h] of [[-11, -15, 6], [-4, -17, 4], [5, -16, 7], [12, -14, 5]]) {
          solid.push([box, at(px, h / 2, pz, 0, rnd(-0.2, 0.2), rnd(-0.06, 0.06), 3.4, h, 0.9)]);
          for (let k = 0; k < 3; k++) solid.push([box, at(px + rnd(-1.2, 1.2), h + 0.3, pz, 0, 0, rnd(-0.5, 0.5), rnd(0.5, 1.1), rnd(0.4, 1), 0.85)]);
          lit.push([box, at(px + 1.2, h * 0.7, pz + 0.5, 0, 0, 0, 0.5, 0.25, 0.1)]);
        }
      } else if (id === 'warden') {
        // gates of firewall: pylons with a wall of moving light between each pair
        const fwMat = own(new THREE.ShaderMaterial({ uniforms: { uT: { value: 0 }, uCol: { value: C(b.color, 0.9) } },
          vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
          fragmentShader: `uniform float uT; uniform vec3 uCol; varying vec2 vUv;
            void main(){ float s = step(0.55, fract(vUv.y * 14.0 - uT * 0.8)) * 0.35 + step(0.92, fract(vUv.x * 9.0)) * 0.3;
              float a = (s + 0.12) * smoothstep(0.0, 0.15, vUv.y) * (1.0 - smoothstep(0.75, 1.0, vUv.y)); gl_FragColor = vec4(uCol * a, a); }`,
          transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
        for (const [x0, x1, z] of [[-15, -9, -9], [9, 15, -9], [-5, 5, -18]]) {
          for (const x of [x0, x1]) { solid.push([box, at(x, 5, z, 0, 0, 0, 1.0, 10, 1.0)]); solid.push([box, at(x, 10.2, z, 0, 0, 0, 1.5, 0.5, 1.5)]); lit.push([box, at(x, 5, z + 0.52, 0, 0, 0, 0.14, 8.6, 0.05)]); }
          const w = new THREE.Mesh(own(new THREE.PlaneGeometry(x1 - x0 - 1, 9)), fwMat); w.position.set((x0 + x1) / 2, 4.8, z); group.add(w);
        }
        anim = t => { fwMat.uniforms.uT.value = t; };
      } else if (id === 'colossus') {
        // data blocks drifting in the dark round it
        const N = 6, im = new THREE.InstancedMesh(box, own(new THREE.ShaderMaterial({ uniforms: { uCol: { value: C(b.color, 0.9) } },
          vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
          fragmentShader: `uniform vec3 uCol; varying vec2 vUv; void main(){ vec2 e = min(vUv, 1.0 - vUv); float d = min(e.x, e.y); gl_FragColor = vec4(vec3(0.03, 0.025, 0.05) + uCol * smoothstep(0.1, 0.02, d), 1.0); }` })), N);
        const seeds = Array.from({ length: N }, (_, i) => ({ x: (i % 2 ? 1 : -1) * rnd(14, 21), y: rnd(3, 11), z: rnd(-22, -12), s: rnd(0.6, 1.3), p: rnd(0, 6) }));
        const o3 = new THREE.Object3D();
        anim = t => { seeds.forEach((q, i) => { o3.position.set(q.x, q.y + Math.sin(t * 0.6 + q.p) * 0.5, q.z); o3.rotation.set(t * 0.2 + q.p, t * 0.3, 0); o3.scale.setScalar(q.s); o3.updateMatrix(); im.setMatrixAt(i, o3.matrix); }); im.instanceMatrix.needsUpdate = true; };
        anim(0); group.add(im);
      } else if (id === 'king') {
        // a hall of columns with gold capitals, and a carpet to the throne
        const gold = own(new THREE.MeshStandardMaterial({ color: '#c9982f', metalness: 0.9, roughness: 0.32, flatShading: true, envMap: env, envMapIntensity: 0.7 }));
        const goldList = [];
        for (const z of [-3, -9, -15]) for (const sx of [-1, 1]) {
          const x = sx * (10.5 + (z === -15 ? 2 : 0));
          solid.push([oct, at(x, 6, z, 0, 0, 0, 1.7, 12, 1.7)]);
          goldList.push([box, at(x, 0.3, z, 0, 0, 0, 2.4, 0.6, 2.4)], [box, at(x, 12.1, z, 0, 0, 0, 2.5, 0.5, 2.5)], [oct, at(x, 11.6, z, 0, 0, 0, 2.1, 0.5, 2.1)]);
          lit.push([box, at(x, 6, z + 0.9 * 1, 0, 0, 0, 0.12, 9, 0.05)]);
        }
        const carpet = new THREE.Mesh(own(new THREE.PlaneGeometry(4.2, 16)), own(new THREE.MeshStandardMaterial({ color: new THREE.Color(b.color2).multiplyScalar(0.22), roughness: 0.95, metalness: 0 })));
        carpet.rotation.x = -Math.PI / 2; carpet.position.set(0, 0.004, -1); group.add(carpet);
        for (const sx of [-1, 1]) goldList.push([box, at(sx * 2.2, 0.02, -1, 0, 0, 0, 0.18, 0.04, 16)]);
        const gm = new THREE.Mesh(mergeGeos(goldList), gold); group.add(gm);
      } else if (id === 'half') {
        // half-built scaffolds: frames of lit lines, some of them filled in
        const lines = [];
        for (const [px, pz] of [[-12, -8], [13, -9], [-15, -15], [16, -15], [0, -19]]) for (let k = 0; k < 3; k++) {
          const w = rnd(1.5, 3), h = rnd(1.5, 3.5), y = k * 2.6 + h / 2;
          const m = at(px + rnd(-1, 1), y, pz + rnd(-1, 1), 0, rnd(0, 1), 0, w, h, w);
          if (Math.random() < 0.45) solid.push([box, m]); else lines.push(m);
        }
        const eg = own(new THREE.EdgesGeometry(box)), arr = [];
        for (const m of lines) { const a = eg.attributes.position.array; for (let i = 0; i < a.length; i += 3) { P0.set(a[i], a[i + 1], a[i + 2]).applyMatrix4(m); arr.push(P0.x, P0.y, P0.z); } }
        const lg = own(new THREE.BufferGeometry()); lg.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
        group.add(new THREE.LineSegments(lg, own(new THREE.LineBasicMaterial({ color: C(b.color, 0.8) }))));
      } else if (id === 'jackpot') {
        // a casino floor gone dark: rows of slot machines at the back with lit screens and marquees, two
        // pillars with gold caps and neon strips either side, and coins in drifts at their feet
        const pink = own(new THREE.MeshBasicMaterial({ color: C(b.color2, 1.9) }));
        const pinkL = [];
        // each machine's screen shows a line of reels: one texture of four lines, each screen takes one
        const scr = [];
        const scrTex = own(new THREE.CanvasTexture((() => {
          const cv = document.createElement('canvas'); cv.width = 256; cv.height = 256; const x = cv.getContext('2d');
          const LINES = [['7', '7', '7'], ['$', 'BAR', '7'], ['♥', '♥', '$'], ['BAR', '7', 'BAR']];
          LINES.forEach((ln, r) => {
            x.fillStyle = '#3a0a14'; x.fillRect(0, r * 64, 256, 64);
            ln.forEach((sym, i) => {
              x.fillStyle = '#f4ead2'; x.fillRect(8 + i * 82, r * 64 + 6, 76, 52);
              x.fillStyle = sym === '7' ? '#d0122e' : sym === '$' ? '#1c8a3a' : sym === '♥' ? '#d61e6a' : '#262028';
              x.font = `900 ${sym.length > 1 ? 26 : 44}px system-ui, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
              x.fillText(sym, 46 + i * 82, r * 64 + 33);
            });
          });
          return cv;
        })()));
        scrTex.colorSpace = THREE.SRGBColorSpace;
        for (const [z, n, x0, gap] of [[-15, 9, -16, 4], [-21, 11, -20, 4]]) for (let i = 0; i < n; i++) {
          const x = x0 + i * gap; if (Math.abs(x) < 3.5 && z > -18) continue;
          const h = rnd(3.6, 4.4);
          solid.push([box, at(x, h / 2, z, 0, rnd(-0.08, 0.08), 0, 2.2, h, 1.6)]);
          scr.push([at(x, h * 0.58, z + 0.82, 0, 0, 0, 1.5, 0.75, 1), Math.floor(rnd(0, 4))]);
          pinkL.push([box, at(x, h + 0.25, z, 0, 0, 0, 2.3, 0.5, 1.7)]);
        }
        for (const sx of [-1, 1]) {
          solid.push([oct, at(sx * 14, 5, -10, 0, 0, 0, 1.6, 10, 1.6)]);
          for (const y of [0.3, 10.1]) lit.push([box, at(sx * 14, y, -10, 0, 0, 0, 2.2, 0.4, 2.2)]);
          pinkL.push([box, at(sx * 14, 5, -9.15, 0, 0, 0, 0.08, 8.6, 0.06)]);
          for (let k = 0; k < 14; k++) { const r = rnd(0, 1.8), a2 = rnd(0, 6.28); solid.push([cyl, at(sx * 14 + Math.cos(a2) * r, 0.04 + k * 0.012, -8.6 + Math.sin(a2) * r * 0.6, 0, 0, 0, 0.42, 0.05, 0.42)]); }
        }
        group.add(new THREE.Mesh(mergeGeos(pinkL), pink));
        {
          const pl = new THREE.PlaneGeometry(1, 1), pa = pl.attributes.position, ua = pl.attributes.uv, idx = pl.index.array;
          const pos = new Float32Array(scr.length * idx.length * 3), uv = new Float32Array(scr.length * idx.length * 2);
          scr.forEach(([m, row], k) => idx.forEach((vi, j) => {
            P0.fromBufferAttribute(pa, vi).applyMatrix4(m); pos.set([P0.x, P0.y, P0.z], (k * idx.length + j) * 3);
            uv.set([ua.getX(vi), (3 - row + ua.getY(vi)) / 4], (k * idx.length + j) * 2);
          }));
          pl.dispose();
          const g = own(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
          group.add(new THREE.Mesh(g, own(new THREE.MeshBasicMaterial({ map: scrTex, color: new THREE.Color(1.5, 1.4, 1.3) }))));
        }
      } else if (id === 'brute') {
        // pipes along the back wall, two stacks breathing steam and a row of furnace grates
        for (const y of [1.6, 3.4, 5.2]) { solid.push([cyl, at(0, y, -14, 0, 0, Math.PI / 2, 1.1, 36, 1.1)]); for (let x = -15; x <= 15; x += 6) solid.push([cyl, at(x + rnd(-1, 1), y, -14, 0, 0, Math.PI / 2, 1.5, 0.4, 1.5)]); }
        for (const sx of [-1, 1]) { solid.push([cyl, at(sx * 11, 6, -10, 0, 0, 0, 2.2, 12, 2.2)]); solid.push([cyl, at(sx * 11, 12.1, -10, 0, 0, 0, 2.8, 0.6, 2.8)]); }
        for (let x = -9; x <= 9; x += 4.5) { solid.push([box, at(x, 1.4, -12.6, 0, 0, 0, 3.2, 2.8, 0.6)]); for (let k = 0; k < 4; k++) lit.push([box, at(x, 0.6 + k * 0.6, -12.25, 0, 0, 0, 2.6, 0.16, 0.05)]); }
        let acc = 0;
        anim = (t, dt) => { acc += dt; if (tfx && acc > 0.22) { acc = 0; for (const sx of [-1, 1]) tfx.burst(v1.set(sx * 11, 12.6, -10), 1, { kind: 'steam', col: '#bdb6ad', speed: 1.6, dir: v2.set(0, 1, 0.1), spread: 0.3, size: 2.0, life: 2.2, grow: 2.6, alpha: 0.4 }); } };   // fewer, smaller puffs: big soft sprites cost the most to fill
      }
      // ---------- pieces of the set the fight knocks over (Gid, 3 Dec 2026: "Let environment be interactive") ----------
      // Each one stands on its own and falls away from the boss when a blow lands, a phase turns or the boss dies.
      const loose = [];
      function addLoose(x, z, yaw, depth, build) {
        const sl = [], ll = []; build(sl, ll);
        const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = yaw;
        // it falls away from the boss: the edge it pivots on, in its own frame
        const d = new V(x, 0, z + 2).normalize().applyAxisAngle(new V(0, 1, 0), -yaw);
        const piv = new THREE.Group(); piv.position.copy(d).multiplyScalar(depth / 2); g.add(piv);
        const inner = new THREE.Group(); inner.position.copy(d).multiplyScalar(-depth / 2); piv.add(inner);
        if (sl.length) inner.add(new THREE.Mesh(mergeGeos(sl), mat));
        if (ll.length) inner.add(new THREE.Mesh(mergeGeos(ll), glowMat));
        group.add(g);
        loose.push({ g, piv, axis: new V(0, 1, 0).cross(d).normalize(), t0: -1, to: 1.35, jolt: -9, down: false, x, z });
      }
      // where the falling pieces stand: inside the game shot (the camera sits right of your bot, looking past the boss)
      const SPOTS = [[7.5, -3.5], [12, -9.5], [-6.5, -8.5], [4, -12], [-1.5, -15]];   // most in view first
      if (id === 'sign') {
        // a street at night the Signboard has taken over: shopfronts either side with lit windows, billboards
        // on the roofs showing whatever it's showing, a road with lane lines and street lamps it knocks down
        for (const sx of [-1, 1]) for (let k = 0; k < 4; k++) {
          const z = -2 - k * 5.2, h = 7 + ((k * 3 + (sx > 0 ? 1 : 0)) % 4) * 2.4, x = sx * (13 + (k % 2) * 1.5);
          solid.push([box, at(x, h / 2, z, 0, 0, 0, 4.4, h, 4.6)]);
          for (let r = 1; r < h - 1; r += 1.6) for (let c = -1; c <= 1; c++) if ((r * 7 + c * 3 + k) % 5 < 2) lit.push([box, at(x - sx * 2.22, r, z + c * 1.3, 0, 0, 0, 0.05, 0.6, 0.7)]);
          if (k % 2 === 0 && BP && BP.faceMat) {
            const bb = new THREE.Mesh(own(new THREE.PlaneGeometry(5.6, 1.8)), BP.faceMat);
            bb.position.set(x - sx * 1.2, h + 1.4, z); bb.rotation.y = -sx * 0.9; group.add(bb);
            solid.push([box, at(x - sx * 1.2, h + 1.4, z - 0.12 * 0, 0, -sx * 0.9, 0, 6, 2.2, 0.2)]);
          }
        }
        for (let z = 6; z > -26; z -= 3.2) lit.push([box, at(0, 0.01, z, 0, 0, 0, 0.18, 0.02, 1.4)]);
        for (const sx of [-1, 1]) lit.push([box, at(sx * 8.5, 0.01, -8, 0, 0, 0, 0.1, 0.02, 34)]);
        for (const [x, z] of SPOTS.slice(0, 4)) addLoose(x, z, 0, 0.4, (sl, ll) => {
          sl.push([cyl, at(0, 3, 0, 0, 0, 0, 0.22, 6, 0.22)], [box, at(-Math.sign(x) * 0.8, 6, 0, 0, 0, 0, 1.8, 0.18, 0.3)]);
          ll.push([box, at(-Math.sign(x) * 1.5, 5.85, 0, 0, 0, 0, 0.6, 0.08, 0.3)]);
        });
      } else if (id === 'announcer') {
        // a stadium after hours: stands curving round the back with the crowd's phone lights, two floodlight
        // towers, and speaker stacks either side that it knocks flat
        const crowd = [];
        for (let r = 0; r < 6; r++) {
          const rad = 22 + r * 2.2, y = 0.8 + r * 1.3;
          for (let a = -1.15; a <= 1.15; a += 0.09) {
            solid.push([box, at(Math.sin(a) * rad, y / 2, -6 - Math.cos(a) * rad, 0, a, 0, 2.1, y, 2.1)]);
            for (let q = 0; q < 3; q++) if (Math.random() < 0.55) crowd.push(Math.sin(a + q * 0.03) * (rad - 0.5), y + 0.6, -6 - Math.cos(a + q * 0.03) * (rad - 0.5), Math.random() * 6.28);
          }
        }
        const cg = own(new THREE.BufferGeometry()), cn = crowd.length / 4, cp = new Float32Array(cn * 3), cs = new Float32Array(cn);
        for (let i = 0; i < cn; i++) { cp.set(crowd.slice(i * 4, i * 4 + 3), i * 3); cs[i] = crowd[i * 4 + 3]; }
        cg.setAttribute('position', new THREE.BufferAttribute(cp, 3)); cg.setAttribute('seed', new THREE.BufferAttribute(cs, 1));
        const crowdMat = own(new THREE.ShaderMaterial({ uniforms: { uT: { value: 0 }, uCol: { value: C(b.color, 1.4) }, uK: { value: 0.5 } },
          vertexShader: `attribute float seed; uniform float uT; uniform float uK; varying float vA;
            void main(){ vec3 p = position; p.y += sin(uT * 2.0 + seed + p.x * 0.15) * 0.25 * uK; vA = 0.45 + 0.55 * (0.5 + 0.5 * sin(uT * 0.9 + p.x * 0.2 + seed)) * uK;
              vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_PointSize = clamp(90.0 / -mv.z, 1.5, 5.0); gl_Position = projectionMatrix * mv; }`,
          fragmentShader: 'uniform vec3 uCol; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(uCol * smoothstep(0.5, 0.1, d) * vA, 1.0); }',
          transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
        const crowdPts = new THREE.Points(cg, crowdMat); crowdPts.frustumCulled = false; group.add(crowdPts);
        for (const sx of [-1, 1]) {
          solid.push([box, at(sx * 19, 9, -20, 0, 0, 0, 0.8, 18, 0.8)]);
          solid.push([box, at(sx * 19, 18.4, -19.6, -0.35, -sx * 0.5, 0, 3.2, 1.4, 0.4)]);
          for (let k = -1; k <= 1; k++) lit.push([box, at(sx * 19 + k * 0.9 * Math.cos(sx * 0.5), 18.4, -19.35 + k * 0.9 * Math.sin(sx * 0.5) * 0, -0.35, -sx * 0.5, 0, 0.6, 0.6, 0.05)]);
        }
        for (const [x, z] of SPOTS.slice(0, 4)) addLoose(x, z, -Math.sign(x) * 0.35, 1.6, (sl, ll) => {
          for (let k = 0; k < 3; k++) { sl.push([box, at(0, 0.8 + k * 1.6, 0, 0, 0, 0, 1.6, 1.55, 1.4)]); ll.push([cyl, at(0, 0.8 + k * 1.6, 0.71, Math.PI / 2, 0, 0, 0.9, 0.04, 0.9)]); }
        });
        anim = (t, dt) => { crowdMat.uniforms.uT.value = t; crowdMat.uniforms.uK.value += ((roar > 0 ? 1.4 : 0.5) - crowdMat.uniforms.uK.value) * Math.min(1, dt * 3); roar = Math.max(0, roar - dt); };
      } else if (id === 'press') {
        // a printing hall: giant rollers turning along the back with paper running over them, bales of
        // paper stacked round the floor (the slams knock them over), and lit feed lanes in the floor
        const rollers = [];
        for (const [y, z, r] of [[2.4, -15, 1.4], [5.6, -16.5, 1.1], [2.2, -18.5, 1.6]]) {
          const g = new THREE.Mesh(own(new THREE.CylinderGeometry(r, r, 30, 18, 1, true)), mat); g.rotation.z = Math.PI / 2; g.position.set(0, y, z); group.add(g); rollers.push([g, r]);
          for (let x = -14; x <= 14; x += 3.5) lit.push([cyl, at(x, y, z, 0, 0, Math.PI / 2, r * 2 + 0.06, 0.12, r * 2 + 0.06)]);
        }
        const paperMat = own(new THREE.MeshBasicMaterial({ color: new THREE.Color('#d8d2c4').multiplyScalar(0.55), side: THREE.DoubleSide }));
        const paper = new THREE.Mesh(own(new THREE.PlaneGeometry(26, 9, 1, 1)), paperMat); paper.position.set(0, 4, -16.2); paper.rotation.x = -0.12; group.add(paper);
        for (const sx of [-1, 1]) for (let x = 3; x < 16; x += 4.5) lit.push([box, at(sx * x, 0.01, -5, 0, 0, 0, 0.12, 0.02, 18)]);
        for (const sx of [-1, 1]) { solid.push([box, at(sx * 16, 4, -14, 0, 0, 0, 1.6, 8, 8)]); lit.push([box, at(sx * 15.15, 6.5, -14, 0, 0, 0, 0.05, 0.3, 7)]); }
        for (const [[x, z], h] of SPOTS.map((q, i) => [q, [2.6, 3.2, 3.6, 2.4, 2][i]])) addLoose(x, z, rnd(-0.4, 0.4), 1.8, (sl, ll) => {
          for (let k = 0; k < h / 0.4; k++) sl.push([box, at(rnd(-0.06, 0.06), 0.2 + k * 0.4, rnd(-0.06, 0.06), 0, rnd(-0.08, 0.08), 0, 1.9, 0.36, 1.4)]);
          ll.push([box, at(0, h * 0.55, 0.71, 0, 0, 0, 1.92, 0.06, 0.02)]);
        });
        anim = (t, dt) => { rollers.forEach(([g, r], i) => { g.rotation.x += dt * (i % 2 ? -1 : 1) * (0.9 + roar * 3) / r; }); roar = Math.max(0, roar - dt); };
      } else if (id === 'correction') {
        // an archive under red ink: rows of tall filing stacks with red drawer lines, ink pooled on the floor
        // and loose pages drifting down; its blows tip the stacks over
        for (const sx of [-1, 1]) for (let k = 0; k < 5; k++) {
          const x = sx * (15 + (k % 2) * 1.2), z = -1 - k * 4.4, h = 9 + (k % 3) * 2;
          solid.push([box, at(x, h / 2, z, 0, 0, 0, 2.2, h, 3.6)]);
          for (let y = 1; y < h - 0.6; y += 1.1) lit.push([box, at(x - sx * 1.12, y, z, 0, 0, 0, 0.04, 0.05, 2.8)]);
        }
        for (let k = -2; k <= 2; k++) { const h = 12 + Math.abs(k) * 1.5; solid.push([box, at(k * 5.2, h / 2, -22, 0, 0, 0, 4.6, h, 2.2)]); for (let y = 1; y < h; y += 1.1) lit.push([box, at(k * 5.2, y, -20.88, 0, 0, 0, 3.8, 0.05, 0.04)]); }
        const ink = own(new THREE.MeshBasicMaterial({ color: C(b.color, 0.35), transparent: true, opacity: 0.85, depthWrite: false }));
        for (const [x, z, r] of [[-6, -6, 2.6], [7, -9, 3.2], [-2, -14, 2], [10, -2, 1.6]]) { const m = new THREE.Mesh(own(new THREE.CircleGeometry(r, 28)), ink); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.01, z); m.scale.set(1, rnd(0.6, 1), 1); group.add(m); }
        for (const [[x, z], h] of SPOTS.slice(0, 4).map((q, i) => [q, [6, 7, 8, 6.5][i]])) addLoose(x, z, rnd(-0.3, 0.3), 1.4, (sl, ll) => {
          sl.push([box, at(0, h / 2, 0, 0, 0, 0, 1.6, h, 1.4)]);
          for (let y = 0.8; y < h - 0.4; y += 1) ll.push([box, at(0, y, 0.71, 0, 0, 0, 1.2, 0.05, 0.03)]);
        });
        const PN = 40, pp = new Float32Array(PN * 3), ps = [];
        for (let i = 0; i < PN; i++) ps.push([rnd(-16, 16), rnd(0, 14), rnd(-20, 2), rnd(0, 6)]);
        const pg = own(new THREE.BufferGeometry()); pg.setAttribute('position', new THREE.BufferAttribute(pp, 3).setUsage(THREE.DynamicDrawUsage));
        const pages = new THREE.Points(pg, own(new THREE.PointsMaterial({ color: '#d9d2c8', size: 0.22, transparent: true, opacity: 0.6, depthWrite: false })));
        pages.frustumCulled = false; group.add(pages);
        anim = (t) => { for (let i = 0; i < PN; i++) { const q = ps[i]; pp[i * 3] = q[0] + Math.sin(t * 0.5 + q[3]) * 1.2; pp[i * 3 + 1] = 14 - ((t * 0.6 + q[1]) % 14); pp[i * 3 + 2] = q[2] + Math.cos(t * 0.4 + q[3]) * 0.8; } pg.attributes.position.needsUpdate = true; };
      } else if (id === 'syntax') {
        // the Root Server Hall again, smaller: rows of racks either side and at the back, cable runs in the floor
        for (const sx of [-1, 1]) for (let r = 0; r < 2; r++) for (let k = 0; k < 6; k++) {
          const x = sx * (13 + r * 3), z = -2 - k * 2.2;
          solid.push([box, at(x, 1.3, z, 0, 0, 0, 1.2, 2.6, 2.0)]);
          for (let y = 0.4; y < 2.4; y += 0.32) if ((k + r + Math.round(y * 3)) % 3) lit.push([box, at(x - sx * 0.61, y, z + rnd(-0.5, 0.5), 0, 0, 0, 0.03, 0.04, 0.4)]);
        }
        for (let k = -3; k <= 3; k++) { solid.push([box, at(k * 2.3, 1.6, -20, 0, 0, 0, 2.1, 3.2, 1.2)]); lit.push([box, at(k * 2.3, 1.6, -19.38, 0, 0, 0, 0.06, 2.8, 0.03)]); }
        for (let a = -1; a <= 1; a += 0.5) lit.push([box, at(Math.sin(a) * 9, 0.01, -4 - Math.cos(a) * 9, 0, a, 0, 0.1, 0.02, 14)]);
        for (const [x, z] of SPOTS.slice(0, 4)) addLoose(x, z, 0, 2, (sl, ll) => {
          sl.push([box, at(0, 1.3, 0, 0, 0, 0, 1.2, 2.6, 2)]);
          for (let y = 0.4; y < 2.4; y += 0.32) ll.push([box, at(0, y, 1.01, 0, 0, 0, 0.5, 0.04, 0.02)]);
        });
      }
      // the older sets get a few pieces that fall too
      if (id === 'siege') for (const [x, z] of SPOTS.slice(0, 2)) addLoose(x, z, rnd(-0.3, 0.3), 1, (sl, ll) => { sl.push([box, at(0, 2.2, 0, 0, 0, 0, 2.6, 4.4, 0.9)]); ll.push([box, at(0.8, 3, 0.46, 0, 0, 0, 0.5, 0.25, 0.04)]); });
      if (id === 'king') for (const [x, z] of SPOTS.slice(1, 3)) addLoose(x, z, 0, 1.4, (sl, ll) => { sl.push([oct, at(0, 4, 0, 0, 0, 0, 1.2, 8, 1.2)], [box, at(0, 8.2, 0, 0, 0, 0, 1.6, 0.4, 1.6)]); ll.push([box, at(0, 4, 0.62, 0, 0, 0, 0.1, 6, 0.04)]); });
      if (id === 'brute' || id === 'warden' || id === 'colossus' || id === 'half' || id === 'jackpot') for (const [x, z] of SPOTS.slice(0, 2)) addLoose(x, z, rnd(-0.4, 0.4), 1.2, (sl, ll) => {
        sl.push([box, at(0, 0.7, 0, 0, 0, 0, 1.2, 1.4, 1.2)], [box, at(0.1, 2.05, 0, 0, 0.3, 0, 1.1, 1.3, 1.1)]); ll.push([box, at(0, 0.7, 0.61, 0, 0, 0, 0.8, 0.06, 0.03)]);
      });
      // the chapter bosses have no lights of their own: a dim sky light so the set isn't a cut-out
      if (b.art !== 'kit' && b.art !== 'jackpot') { const h = new THREE.HemisphereLight('#c8d2da', '#06080a', 0.9); const k = new THREE.DirectionalLight(b.color, 1.2); k.position.set(-6, 10, 9); group.add(h, k); }
      // cover (Gid, 3 Dec 2026: bots use the set): a low barricade of the set's own dark metal rises out of the floor
      // between your bot and the boss when you block, takes the blow with sparks and shakes, then sinks away
      const coverG = new THREE.Group(); coverG.visible = false; group.add(coverG);
      {
        const cs = [[box, at(0, 0.6, 0, 0, 0, 0, 3.4, 1.2, 0.5)], [box, at(-1.45, 0.75, 0, 0, 0, 0, 0.5, 1.5, 0.7)], [box, at(1.45, 0.75, 0, 0, 0, 0, 0.5, 1.5, 0.7)]];
        const cl = [[box, at(0, 1.05, 0.26, 0, 0, 0, 2.9, 0.06, 0.03)], [box, at(0, 0.45, 0.26, 0, 0, 0, 2.9, 0.06, 0.03)]];
        coverG.add(new THREE.Mesh(mergeGeos(cs), mat), new THREE.Mesh(mergeGeos(cl), glowMat));
      }
      let coverAt = -9;
      function cover() { coverAt = clock; }
      let roar = 0;
      if (solid.length) group.add(new THREE.Mesh(mergeGeos(solid), mat));
      if (lit.length) group.add(new THREE.Mesh(mergeGeos(lit), glowMat));
      // dust in the light
      const DN = reduce ? 70 : 150, dpos = new Float32Array(DN * 3), dseed = [];
      for (let i = 0; i < DN; i++) { dseed.push([rnd(-18, 18), rnd(0, 11), rnd(-16, 7), rnd(0, 6)]); }
      const dg = own(new THREE.BufferGeometry()); dg.setAttribute('position', new THREE.BufferAttribute(dpos, 3).setUsage(THREE.DynamicDrawUsage));
      const dust = new THREE.Points(dg, own(new THREE.PointsMaterial({ map: glowTex, color: C(b.color, 0.9), size: 0.16, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending })));
      dust.frustumCulled = false; group.add(dust);
      let clock = 0;
      function update(t, dt, bossPos) {
        clock += dt;
        shadow.position.x = bossPos.x; shadow.position.z = bossPos.z + 0.3;
        if (dust.visible) for (let i = 0; i < DN; i++) { const q = dseed[i]; dpos[i * 3] = q[0] + Math.sin(clock * 0.2 + q[3]) * 0.8; dpos[i * 3 + 1] = (q[1] + clock * 0.25) % 11; dpos[i * 3 + 2] = q[2] + Math.cos(clock * 0.17 + q[3]) * 0.8; }
        if (dust.visible) dg.attributes.position.needsUpdate = true;
        anim(clock, dt);
        {
          const cu = clock - coverAt;
          coverG.visible = cu >= 0 && cu < 1.9;
          if (coverG.visible) {
            // between the bot and the boss, a little in front of the bot, facing the boss
            v1.copy(YOU).sub(bossPos).setY(0); const d = v1.length(); v1.normalize();
            coverG.position.copy(YOU).addScaledVector(v1, -Math.min(2.2, d * 0.3)).setY(0);
            coverG.rotation.y = Math.atan2(v1.x, v1.z);
            const up = cu < 0.14 ? cu / 0.14 : cu > 1.4 ? 1 - (cu - 1.4) / 0.5 : 1;
            coverG.position.y = -(1 - up) * 1.6;
            coverG.rotation.z = cu > 0.1 && cu < 0.6 ? Math.sin((cu - 0.1) * 30) * 0.05 * (1 - (cu - 0.1) / 0.5) : 0;
            if (cu > 0.1 && cu - dt <= 0.1 && tfx) { coverG.localToWorld(v2.set(0, 1.2, -0.3)); tfx.burst(v2, 24, { col: '#3ee6ff', speed: 7, up: 2, life: 0.45, size: 0.16 }); tfx.burst(v2, 12, { col: b.color, speed: 5, life: 0.4, size: 0.14 }); }
          }
        }
        for (const p of loose) {
          let a = 0;
          if (p.t0 >= 0) {
            const u = clamp((clock - p.t0) / 0.6, 0, 1);
            a = p.to * u * u;
            if (u >= 1) {
              const bt = clock - p.t0 - 0.6; a -= Math.sin(clamp(bt / 0.3, 0, 1) * Math.PI) * 0.06 * Math.exp(-bt * 3);
              if (!p.down) {
                p.down = true;
                if (tfx) { p.g.localToWorld(v1.copy(p.piv.position).multiplyScalar(2).add(v2.set(0, 0.3, 0))); tfx.burst(v1, 18, { col: b.color, speed: 6, up: 2, life: 0.5, size: 0.16 }); tfx.burst(v1, 10, { kind: 'steam', col: '#8a8f94', speed: 1.5, size: 1.2, life: 1.2, grow: 2, alpha: 0.25 }); }
                shake = Math.max(shake, 0.25);
              }
            }
          }
          const ju = clock - p.jolt;
          if (ju >= 0 && ju < 0.6) a += Math.sin(ju * 22) * 0.07 * (1 - ju / 0.6);
          p.piv.quaternion.setFromAxisAngle(p.axis, a);
        }
      }
      // the fight shakes the set: a blow that lands knocks a piece over, a phase or the death knocks more
      function react(kind, power = 1) {
        const up = loose.filter(p => p.t0 < 0);
        // the ones most in view go first (loose keeps the order of SPOTS), so a blow is seen to do it
        const fall = n => { up.slice(0, n).forEach((p, i) => { p.t0 = clock + i * 0.25; }); };
        loose.forEach(p => { p.jolt = clock + Math.random() * 0.1; });
        roar = Math.max(roar, kind === 'die' ? 3 : 1.4);
        if (kind === 'slam' && power >= 0.7) fall(1);
        if (kind === 'stage') fall(2);
        if (kind === 'die') fall(up.length);
      }
      const info = () => ({ cover: coverG.visible ? coverG.getWorldPosition(new V()).toArray().map(x => +x.toFixed(2)) : null, loose: loose.length, down: loose.filter(p => p.t0 >= 0).length, at: loose.map(p => p.g.getWorldPosition(new V()).toArray().map(x => +x.toFixed(1))) });
      return { group, update, dust, react, cover, info, dispose: () => {} };
    }

    // ---------- the bosses ----------
    // Each builder returns { root, P, core, scale, dome, anim(t, dt, s) }. Shapes follow
    // js/breach/render.js with fewer parts.
    const BUILD = {
      // The Jackpot (js/app/rush/jackpot.js), the first boss: a slot machine on mech legs, driven like a titan
      jackpot(b) {
        const env = lowLevel || window.__rushPlain ? null : envFor(b);
        const J = RushJackpot.create({ THREE, RoundedBoxGeometry: opts.RoundedBoxGeometry, tfx, juice, you: YOU, env, col: b.color, col2: b.color2, reduce,
          sfx: (n, a) => opts.sfx && opts.sfx(n, a), onYou: (k, p) => { if (k === 'hit') botHit(p); } });
        scene.add(J.T.coins);
        if (bucket) bucket.push({ dispose: () => J.T.dispose() });
        const P = { T: J.T, lights: J.lights, set: arenaFor(b, env) };
        return {
          root: J.root, P, scale: 0.85, dome: [0, 5.2, 5.4], coreObj: J.core, coreOff: new V(0, 0, 0), height: 7.8,
          enter: () => J.T.enter(),
          anim(t, dt, s2, rdt) { J.T.anim(t, dt, s2, rdt); },
        };
      },
      sign(b) {
        const root = new THREE.Group(), P = {};
        P.board = new THREE.Group(); P.board.position.y = 4.4; root.add(P.board);
        part(new THREE.BoxGeometry(7.4, 2.8, 0.4), b.color2, P.board, 0, 0, 0, 2);
        P.faceMat = addM('#ffffff', 1.2, null);
        P.face = new THREE.Mesh(own(new THREE.PlaneGeometry(6.8, 2.2)), P.faceMat); P.face.position.z = 0.22; P.board.add(P.face);
        P.setText = text => {
          if (P.text === text) return;
          P.text = text;
          if (P.faceMat.map) P.faceMat.map.dispose();
          P.faceMat.map = textTex(text, { w: 1024, h: 330, size: text.length > 9 ? 120 : 190, col: b.color2, font: 'Chakra Petch, sans-serif' });
          P.faceMat.needsUpdate = true;
        };
        P.setText('NODLES');
        for (let k = 0; k < 14; k++) { const bulb = new THREE.Mesh(own(new THREE.SphereGeometry(0.07, 8, 6)), glowM(k % 2 ? b.color2 : '#ffffff', 2.5)); bulb.position.set(-3.6 + k / 13 * 7.2, 1.48, 0.15); P.board.add(bulb); }
        P.legs = [];
        for (let k = 0; k < 4; k++) {
          const sx = k < 2 ? -1 : 1, sz = k % 2 ? -1 : 1;
          const hip = new THREE.Group(); hip.position.set(sx * 2.8, 3.2, sz * 0.4); root.add(hip);
          const up = part(new THREE.CylinderGeometry(0.14, 0.1, 2.2, 6), b.color, hip, sx * 0.6, 0.5); up.rotation.z = sx * -1.0;
          const knee = new THREE.Group(); knee.position.set(sx * 1.6, 1.1, 0); hip.add(knee);
          const lo = part(new THREE.CylinderGeometry(0.1, 0.03, 4.4, 6), b.color, knee, sx * 0.3, -2.2); lo.rotation.z = sx * 0.15;
          P.legs.push(hip);
        }
        P.eye = new THREE.Mesh(own(new THREE.SphereGeometry(0.3, 16, 10)), glowM('#ff4d5e', 3)); P.eye.position.set(0, 2.7, 0.3); root.add(P.eye);
        P.set = arenaFor(b, null, P);
        return {
          root, P, scale: 1.18, dome: [0, 4.2, 4.2], coreObj: P.board, coreOff: new V(0, 0, 0.5),
          anim(t, dt, s) {
            P.legs.forEach((l, i) => { l.rotation.x = Math.sin(t * 2.6 + i * 1.6) * 0.25; l.rotation.z = Math.sin(t * 2.6 + i * 1.6 + 1) * 0.08; });
            P.board.position.y = 4.4 + Math.sin(t * 5.2) * 0.12 + s.wind * 0.6 - s.atk * 2.2;
            P.board.rotation.x = -s.wind * 0.35 + s.atk * 0.6;
            P.eye.scale.setScalar(1 + s.wind * 1.5);
          },
        };
      },
      // the titans and Syntax Error: a BossKit body (js/app/bosskit.js) scaled to the arena,
      // with its own lights since the rest of the arena is lines and glow
      kit(b) {
        const root = new THREE.Group(), P = {};
        const plain = !!window.__rushPlain;   // tests only: the titans as they were, for frame-time comparisons
        const env = b.kit === 'syntax' || plain || lowLevel ? null : envFor(b);
        const k = BossKit.create({ ...THREE, RoundedBoxGeometry: opts.RoundedBoxGeometry }, b.kit, { glow: b.kit === 'syntax' ? null : b.color, detail: !plain, env });
        // mover: the titan's own offsets for its entrance, lunges and glitches, under the scene's sway and recoil
        const mover = new THREE.Group(); root.add(mover); mover.add(k.group);
        const hemi = new THREE.HemisphereLight('#c8d2da', '#06080a', b.kit === 'syntax' ? 0.55 : 0.7);
        const key = new THREE.DirectionalLight('#ffffff', b.kit === 'syntax' ? 1.5 : 2.4); key.position.set(-6, 10, 9);
        const rim = new THREE.DirectionalLight(b.color, 2.2); rim.position.set(5, 7, -8);
        root.add(hemi, key, rim);
        P.lights = { hemi, hemi0: hemi.intensity, hc: hemi.color.clone() };
        if (bucket) bucket.push({ dispose: () => k.dispose && k.dispose() });
        const H = BossKit.BOSSES[b.kit].height;
        P.kit = k;
        let reel = 0;
        if (k.rich && window.RushTitans && tfx) {
          P.T = RushTitans.create({ THREE, id: b.kit, kit: k, root, mover, tfx, you: YOU, col: b.color, col2: b.color2, juice, sfx: (n, a) => opts.sfx && opts.sfx(n, a), cam: (n, x) => want(n, x), onYou: (k, p) => { if (k === 'hit') botHit(p); } });
          if (bucket) bucket.push({ dispose: () => P.T.dispose() });
          P.set = arenaFor(b, env);
        }
        return {
          root, P, scale: 7.8 / H, dome: [0, H * 0.55, H * 0.42], coreObj: k.core, coreOff: new V(0, 0, 0), height: 7.8,
          enter: P.T ? () => P.T.enter() : null,
          anim(t, dt, s, rdt) {
            if (P.T) { P.T.anim(t, dt, s, rdt); return; }
            reel += ((s.stun ? 0.55 : 0) - reel) * Math.min(1, dt * 6);
            const rl = Math.max(reel, s.reel || 0);
            const L = [];
            if (s.wind > 0.01) L.push(['windup', s.wind]);
            if (s.atk > 0.01) L.push([k.POSES.reach ? 'reach' : 'slam', s.atk]);
            if (s.move) L.push(['roar', 0.55 + 0.25 * Math.sin(t * 5)]);
            if (rl > 0.01) L.push(['reel', rl]);
            k.mix(L);
            k.update(t, dt);
          },
        };
      },
      announcer(b) {
        const root = new THREE.Group(), P = {};
        P.core = part(new THREE.IcosahedronGeometry(1.1, 1), b.color2, root, 0, 4.2);
        P.heart = new THREE.Mesh(own(new THREE.SphereGeometry(0.42, 16, 10)), glowM('#ff4d5e', 3)); P.heart.position.y = 4.2; root.add(P.heart);
        P.ring = new THREE.Group(); P.ring.position.y = 4.2; root.add(P.ring);
        P.ring.add(new THREE.Mesh(own(new THREE.TorusGeometry(2.4, 0.06, 8, 64)), glowM(b.color, 2)));
        P.cones = [];
        for (let k = 0; k < 6; k++) {
          const a = k / 6 * Math.PI * 2;
          const cone = part(new THREE.CylinderGeometry(0.75, 0.25, 0.7, 16, 1, true), b.color, P.ring, Math.cos(a) * 2.4, Math.sin(a) * 2.4, 0.2);
          cone.rotation.x = Math.PI / 2; cone.userData.on = true; P.cones.push(cone);
        }
        const tick = textTex('NXET STOP: NOWERE   DELAYD   MIND TEH GAP   ', { w: 2048, h: 128, size: 90, col: '#ff7a4d' });
        tick.wrapS = THREE.RepeatWrapping;
        P.ticker = new THREE.Mesh(own(new THREE.CylinderGeometry(1.7, 1.7, 0.45, 48, 1, true)), addM('#ffffff', 1.2, tick)); P.ticker.position.y = 5.8; root.add(P.ticker);
        P.waves = [];
        for (let k = 0; k < 3; k++) { const w = new THREE.Mesh(own(new THREE.TorusGeometry(1, 0.03, 6, 64)), addM(b.color2, 2)); w.position.y = 4.2; w.visible = false; root.add(w); P.waves.push(w); }
        P.set = arenaFor(b, null, P);
        return {
          root, P, scale: 1.0, dome: [0, 4.2, 3.4], coreObj: P.heart, coreOff: new V(0, 0, 0.4),
          anim(t, dt, s) {
            P.ring.rotation.z = t * (0.6 + s.wind * 6);
            const pulse = 1 + Math.sin(t * 14) * 0.06 + s.wind * 0.25;
            P.cones.forEach(c => c.scale.setScalar(c.userData.on ? pulse : 0.55));
            P.core.rotation.set(t * 0.4, t * 0.7, 0);
            P.heart.scale.setScalar(1 + s.wind * 0.8 + Math.sin(t * 8) * 0.08);
            P.ticker.material.map.offset.x = -t * 0.08;
            root.position.y = Math.sin(t * 1.3) * 0.35 + 0.4;
            P.waves.forEach((w, i) => { const k = (t * 1.2 + i / 3) % 1; w.visible = s.wind > 0 || s.move; w.scale.setScalar(1 + k * 5); w.material.opacity = 1 - k; });
          },
        };
      },
      press(b) {
        const root = new THREE.Group(), P = {};
        for (const sx of [-1, 1]) part(new THREE.BoxGeometry(0.8, 8, 0.9), b.color, root, sx * 4, 4);
        part(new THREE.BoxGeometry(9, 0.9, 1.1), b.color, root, 0, 8.2);
        P.head = new THREE.Group(); P.head.position.y = 4.6; root.add(P.head);
        part(new THREE.BoxGeometry(6.6, 1.5, 1.6), b.color2, P.head, 0, 0, 0, 2.2);
        const caps = 'TYPOERROR';
        for (let k = 0; k < 9; k++) {
          const cap = part(new THREE.BoxGeometry(0.55, 0.45, 0.55), '#d9ffe9', P.head, -2.8 + k * 0.7, -1.05, 0.2, 1.4);
          const lt = new THREE.Mesh(own(new THREE.PlaneGeometry(0.4, 0.4)), addM('#ffffff', 1.5, glyph(caps[k]))); lt.position.z = 0.29; cap.add(lt);
        }
        for (const sx of [-1, 1]) { const p = new THREE.Mesh(own(new THREE.CylinderGeometry(0.16, 0.16, 3, 8)), glowM(b.color, 1.2)); p.position.set(sx * 2, 2.3, 0); P.head.add(p); }
        P.eyes = [];
        for (const sx of [-1, 1]) { const e = new THREE.Mesh(own(new THREE.BoxGeometry(0.9, 0.16, 0.05)), glowM('#ff4d5e', 3)); e.position.set(sx * 1.4, -0.1, 0.82); P.head.add(e); P.eyes.push(e); }
        part(new THREE.BoxGeometry(10, 0.5, 2.2), b.color, root, 0, 0.25);
        P.set = arenaFor(b, null, P);
        return {
          root, P, scale: 0.92, dome: [0, 4.4, 5.6], coreObj: P.head, coreOff: new V(0, 0, 0.9),
          anim(t, dt, s) {
            P.head.position.y = 4.6 + s.wind * 1.8 - s.atk * 3.4 + (s.stun ? -2 : 0) + Math.sin(t * 2) * 0.1;
            const hot = s.heat >= 2;
            P.eyes.forEach(e => { e.material.color.copy(C(hot ? '#f2c230' : '#ff4d5e', 2 + s.heat * 0.5)); e.scale.x = 1 + s.wind; });
          },
        };
      },
      correction(b) {
        const root = new THREE.Group(), P = {};
        P.slab = new THREE.Group(); P.slab.position.y = 4.4; root.add(P.slab);
        part(new THREE.BoxGeometry(5.6, 7.6, 0.7), b.color2, P.slab, 0, 0, 0, 1.8);
        const lines = ['stuck on canal road', 'water rising', 'canal -> coral', 'send help', 'fixword 9.0', 'autocorrect off', 'rollback', 'check your words'];
        for (let k = 0; k < 12; k++) {
          const cx = -1.9 + (k % 3) * 1.9, cy = 2.7 - Math.floor(k / 3) * 1.8;
          const tex = canvasTex(256, 200, (c, w, h) => {
            c.strokeStyle = k % 4 ? b.color : b.color2; c.lineWidth = 3; c.strokeRect(4, 4, w - 8, h - 8);
            c.font = '18px JetBrains Mono, monospace';
            for (let i = 0; i < 4; i++) { c.fillStyle = i ? Theme.hex('ink') : (k % 4 ? b.color : b.color2); c.fillText(lines[(k + i * 3) % lines.length], 14, 40 + i * 40); }
          });
          const s = new THREE.Mesh(own(new THREE.PlaneGeometry(1.7, 1.5)), addM('#ffffff', 1, tex)); s.position.set(cx, cy, 0.37); P.slab.add(s);
        }
        P.eye = new THREE.Mesh(own(new THREE.BoxGeometry(3.6, 0.22, 0.1)), glowM('#ff4d5e', 3)); P.eye.position.set(0, 0.9, 0.45); P.slab.add(P.eye);
        P.rings = [];
        for (let k = 0; k < 3; k++) { const r = new THREE.Mesh(own(new THREE.TorusGeometry(4.4 + k * 0.7, 0.04, 6, 96)), glowM(k === 1 ? b.color : b.color2, 2)); r.position.y = 4.4; r.rotation.order = 'YXZ'; root.add(r); P.rings.push(r); }
        P.cables = [];
        const redM = glowM('#ff4d5e', 3), cabM = glowM(b.color2, 1.4), sph = own(new THREE.SphereGeometry(0.16, 8, 6));
        for (let c = 0; c < 4; c++) {
          const chain = [];
          for (let k = 0; k < 9; k++) { const s = new THREE.Mesh(sph, k % 3 === 0 ? redM : cabM); s.scale.setScalar(1.2 - k * 0.07); root.add(s); chain.push(s); }
          P.cables.push(chain);
        }
        P.set = arenaFor(b, null, P);
        return {
          root, P, scale: 0.95, dome: [0, 4.6, 5.2], coreObj: P.eye, coreOff: new V(0, 0, 0.3),
          anim(t, dt, s) {
            P.slab.position.y = 4.4 + Math.sin(t * 0.9) * 0.25;
            P.eye.scale.x = 1 + s.wind * 0.6;
            P.rings.forEach((r, i) => r.rotation.set(1.15 + i * 0.12 + Math.sin(t * 0.35 + i * 2) * 0.22, t * (0.3 + i * 0.2) + i * 2, 0));
            P.cables.forEach((chain, c) => {
              const sx = c < 2 ? -1 : 1, hi = c % 2;
              chain.forEach((s2, k) => {
                const u = k / 8, reach = s.wind * 1.5 + s.atk * 3;
                s2.position.set(sx * (2.9 + u * (2.5 + Math.sin(t * 1.4 + c + u * 3) * 0.8)), 6 - hi * 2.8 - u * 3 + Math.sin(t * 2 + c * 2 + u * 5) * 0.5, u * (1.5 + reach));
              });
            });
          },
        };
      },
      // a lean Syntax Error: a giant of glowing blocks around a core, as on the World Boss page
      syntax(b) {
        const root = new THREE.Group(), P = {};
        const blocks = [];
        const add = (x, y, z, s, alt) => blocks.push({ x, y, z, s, alt });
        for (let i = 0; i < 26; i++) { const a = i / 26 * Math.PI * 2; add(Math.cos(a) * 1.9, 4.6 + Math.sin(a) * 1.6, rnd(-0.6, 0.4), rnd(0.5, 0.8), i % 4 === 0); }
        for (let i = 0; i < 9; i++) add(rnd(-0.7, 0.7), 7.3 + rnd(-0.6, 0.6), rnd(-0.3, 0.3), rnd(0.45, 0.7), i === 4);
        for (const sx of [-1, 1]) {
          add(sx * 2.9, 5.9, 0, 0.9, false);
          for (let k = 0; k < 6; k++) add(sx * (3.3 + k * 0.38), 5.2 - k * 0.62, rnd(-0.2, 0.2), 0.6 - k * 0.04, k === 5);
        }
        for (let i = 0; i < 10; i++) add(rnd(-1.3, 1.3), 2.6 - i * 0.18, rnd(-0.4, 0.4), rnd(0.4, 0.7), false);
        const geo = own(new THREE.BoxGeometry(1, 1, 1)), edge = own(new THREE.EdgesGeometry(geo));
        const lA = L(b.color, 1.8), lC = L(b.color2, 2);
        P.blocks = blocks.map(o => {
          const g = new THREE.Group(); g.position.set(o.x, o.y, o.z); g.scale.setScalar(o.s);
          g.add(new THREE.Mesh(geo, DARK)); g.add(new THREE.LineSegments(edge, o.alt ? lC : lA));
          g.userData = { ...o, ph: rnd(0, 6) }; root.add(g); return g;
        });
        P.core = new THREE.Mesh(own(new THREE.IcosahedronGeometry(0.9, 1)), glowM(Theme.hex('accent'), 1.4)); P.core.position.set(0, 4.6, 0.2); root.add(P.core);
        P.eyes = [];
        for (const sx of [-1, 1]) { const e = new THREE.Mesh(own(new THREE.BoxGeometry(0.34, 0.12, 0.05)), glowM('#ff4d5e', 3)); e.position.set(sx * 0.32, 7.35, 0.42); root.add(e); P.eyes.push(e); }
        return {
          root, P, scale: 1.05, dome: [0, 4.8, 4.6], coreObj: P.core, coreOff: new V(0, 0, 0.6),
          anim(t, dt, s) {
            P.blocks.forEach(g => { const u = g.userData; g.position.set(u.x + Math.sin(t * 1.3 + u.ph) * 0.06, u.y + Math.sin(t * 1.7 + u.ph) * 0.08 + s.wind * (u.y > 5 ? 0.4 : 0), u.z - s.atk * 1.2 * (u.y > 4 ? 1 : 0)); g.rotation.set(t * 0.2 + u.ph, t * 0.3, 0); });
            P.core.rotation.set(t * 0.6, t * 0.9, 0);
            P.core.material.color.copy(C(s.wind > 0 ? '#ff4d5e' : s.stun ? '#3ee6ff' : Theme.hex('accent'), 1.3 + s.wind));
            P.eyes.forEach(e => e.scale.x = 1 + s.wind * 1.5);
          },
        };
      },
    };

    // the parts every boss shares: shield dome, charge orb, stun halo
    const domeGeo = own(new THREE.IcosahedronGeometry(1, 2));
    const domeFill = own(new THREE.MeshBasicMaterial({ color: C('#3ee6ff', 0.18), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
    const domeLine = own(new THREE.LineBasicMaterial({ color: C('#3ee6ff', 1.2), transparent: true, opacity: 0.8 }));
    const dome = new THREE.Group(); dome.add(new THREE.Mesh(domeGeo, domeFill)); dome.add(new THREE.LineSegments(own(new THREE.EdgesGeometry(domeGeo, 1)), domeLine)); dome.visible = false; scene.add(dome);
    const charge = new THREE.Sprite(own(new THREE.SpriteMaterial({ map: glowTex, color: C('#ff4d5e', 2.4), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })));
    charge.visible = false; scene.add(charge);
    const halo = new THREE.Group(); scene.add(halo); halo.visible = false;
    for (let k = 0; k < 8; k++) {
      const s = new THREE.Sprite(own(new THREE.SpriteMaterial({ map: glyph('?!#*?!%&'[k]), color: C(Theme.hex('accent'), 2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })));
      s.scale.setScalar(0.55); halo.add(s);
    }

    // gifts and packets flying at you
    const boxGeo = own(new THREE.BoxGeometry(0.8, 0.8, 0.8)), boxEdge = own(new THREE.EdgesGeometry(boxGeo));
    const giftLine = own(new THREE.LineBasicMaterial({ color: C('#a35bff', 2) })), pktLine = own(new THREE.LineBasicMaterial({ color: C('#3ee6ff', 2.2) }));
    const badLine = own(new THREE.LineBasicMaterial({ color: C('#ff4d5e', 2.4) }));
    const pool = Array.from({ length: 8 }, () => {
      const g = new THREE.Group(); g.add(new THREE.Mesh(boxGeo, DARK)); const e = new THREE.LineSegments(boxEdge, giftLine); g.add(e);
      g.visible = false; scene.add(g);
      return { g, e, id: '', kind: '', from: new V(), to: new V(), t0: 0, t1: 0, back: -1, pos: new V() };
    });
    const flyer = id => pool.find(p => p.id === id);
    function launch(id, kind, due, slotI) {
      const p = pool.find(x => !x.id) || pool[0];
      p.id = id; p.kind = kind; p.back = -1;
      p.e.material = kind === 'packet' ? pktLine : kind === 'decoy' ? badLine : giftLine;
      coreWorld(p.from);
      // the Colossus throws its blocks from the ring round it, wide of its body
      if (titanSig() === 'colossus' && kind !== 'gift') { sideNext = -sideNext; p.from.set((fig ? fig.root.position.x : 0) + sideNext * rnd(4.4, 5.4), rnd(5.5, 7), 0.6); }
      if (kind === 'gift') p.to.set((slotI - 1) * 3.2, 2.2 + (slotI === 1 ? 0.8 : 0), 5.4);
      else if (kind === 'decoy') p.to.copy(YOU).add(v1.set(rnd(-2.2, 2.2), rnd(0.2, 1.6), -0.8));
      else p.to.copy(YOU).add(v1.set(rnd(-1.4, 1.4), rnd(0.4, 1.4), -0.6));
      p.t0 = nowS(); p.t1 = p.t0 + Math.max(0.6, (due - pnow()) / 1000);
      p.g.visible = true; p.g.scale.setScalar(kind === 'packet' || kind === 'decoy' ? 0.55 : 0.8);
    }
    function drop(id) { const p = flyer(id); if (p) { p.id = ''; p.g.visible = false; } }

    // tier-0 bolts: a few pooled glow sprites
    const bolts = Array.from({ length: 10 }, () => {
      const s = new THREE.Sprite(own(new THREE.SpriteMaterial({ map: glowTex, color: C(Theme.hex('accent'), 2.2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })));
      s.visible = false; s.scale.setScalar(0.7); scene.add(s);
      return { s, on: false, t: 0, from: new V(), h: null };
    });
    let boltI = 0;

    // ---------- the signature moves ----------
    // Falling signs, pages sliding along the floor, packets and lit speakers. The word on each
    // is a tag the page places with screen('sig:<id>'). Materials and shapes are shared, so a
    // new one builds no shader.
    const sigObj = new Map();
    const signGeo = own(new THREE.BoxGeometry(2.6, 1.15, 0.2)), signEdge = own(new THREE.EdgesGeometry(signGeo));
    const signLine = own(new THREE.LineBasicMaterial({ color: C('#ffb347', 2.4) }));
    const signFace = own(new THREE.MeshBasicMaterial({ color: C('#ff5f9e', 0.35), transparent: true, opacity: 0.8 }));
    const shadowGeo = own(new THREE.CircleGeometry(1.5, 32)), faceGeo = own(new THREE.PlaneGeometry(2.3, 0.85));
    const shadowMat = own(new THREE.MeshBasicMaterial({ color: '#ff4d5e', transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending }));
    const pageGeo = own(new THREE.PlaneGeometry(1.6, 1.1));
    const pageMat = own(new THREE.MeshBasicMaterial({ color: C('#e9ffe0', 1.1), side: THREE.DoubleSide, transparent: true, opacity: 0.95,
      map: canvasTex(256, 176, (c, w, h) => { c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h); c.fillStyle = '#1b2a22'; for (let i = 0; i < 6; i++) c.fillRect(20, 22 + i * 24, i % 3 === 2 ? 120 : 214, 9); }) }));
    const pageEdge = own(new THREE.LineBasicMaterial({ color: C('#c8ff3d', 2.2) })), pageEdgeGeo = own(new THREE.EdgesGeometry(pageGeo));
    let stageN = 1, coneNext = 0, sideNext = 1;
    // the titans' own throws: the Siege Titan's falling rubble and the Brute's pistons, in place of the
    // Signboard's signs and the Press's pages (same paths and timing, so the words sit where they did)
    const rockGeo = own(new THREE.IcosahedronGeometry(0.95, 0)), rockEdge = own(new THREE.EdgesGeometry(rockGeo));
    const slugGeo = own(new THREE.CylinderGeometry(0.34, 0.34, 1.8, 10)), slugEdge = own(new THREE.EdgesGeometry(slugGeo, 30));
    const titanLine = own(new THREE.LineBasicMaterial({ color: C('#ffb020', 2.2) }));
    const titanSig = () => (fig && fig.P.T ? fig.P.T.id : '');
    // hidden copies of each new shape, so the shader warm-up before the first frame covers them
    { const w = new THREE.Group(); w.visible = false;
      w.add(new THREE.Mesh(signGeo, DARK), new THREE.LineSegments(signEdge, signLine), new THREE.Mesh(faceGeo, signFace), new THREE.Mesh(shadowGeo, shadowMat),
        new THREE.Mesh(pageGeo, pageMat), new THREE.LineSegments(pageEdgeGeo, pageEdge), new THREE.LineSegments(boxEdge, badLine));
      scene.add(w); }
    function sigAdd(id, kind, due) {
      const t0 = nowS(), t1 = t0 + Math.max(0.6, ((due || pnow()) - pnow()) / 1000);
      if (kind === 'byte' || kind === 'decoy') { launch(id, kind === 'byte' ? 'packet' : 'decoy', due, 0); sigObj.set(id, { kind, t0, t1 }); return; }
      if (kind === 'mute') {
        const cones = fig && fig.P.cones;
        let k = -1;
        if (cones) for (let n = 0; n < cones.length; n++) { const i = (coneNext + n) % cones.length; if (!cones[i].userData.on) { k = i; break; } }
        if (k >= 0) { cones[k].userData.on = true; coneNext = k + 1; }
        sigObj.set(id, { kind, cone: k, t0, t1 });
        return;
      }
      if (kind === 'popup') { sigObj.set(id, { kind, t0, t1 }); return; }
      const g = new THREE.Group(), o = { kind, g, t0, t1, from: new V(), to: new V(), pop: -1 };
      if (kind === 'sign') {
        if (titanSig() === 'siege') { o.rock = true; g.add(new THREE.Mesh(rockGeo, DARK), new THREE.LineSegments(rockEdge, titanLine)); g.scale.set(1.25, 0.95, 1.05); }
        else {
          g.add(new THREE.Mesh(signGeo, DARK)); g.add(new THREE.LineSegments(signEdge, signLine));
          const face = new THREE.Mesh(faceGeo, signFace); face.position.z = 0.11; g.add(face);
        }
        if (o.rock) {
          // rubble hangs wide of the titan, left and right in turn, so its body and wind-up stay in view
          const side = (sideNext = -sideNext);
          o.to.set(side * rnd(4.2, 5.4), 1.2, YOU.z - rnd(1.6, 2.6));
          o.from.set(o.to.x * 1.15, 13, o.to.z - 3);
          g.scale.multiplyScalar(0.72);
        } else {
          o.to.set(rnd(-2.6, 2.6), 1.2, YOU.z - rnd(1.2, 2.4));
          o.from.set(o.to.x * 1.4 + rnd(-1, 1), 13, o.to.z - 4);
        }
        o.shadow = new THREE.Mesh(shadowGeo, shadowMat); o.shadow.rotation.x = -Math.PI / 2; o.shadow.position.set(o.to.x, 0.04, o.to.z); scene.add(o.shadow);
      } else {
        if (titanSig() === 'brute') { o.slug = true; const sg = new THREE.Group(); sg.rotation.z = Math.PI / 2; sg.add(new THREE.Mesh(slugGeo, DARK), new THREE.LineSegments(slugEdge, titanLine)); g.add(sg); }
        else { g.add(new THREE.Mesh(pageGeo, pageMat)); g.add(new THREE.LineSegments(pageEdgeGeo, pageEdge)); }
        if (o.slug) {
          // pistons come out from beside its feet, not across its body
          const side = (sideNext = -sideNext);
          o.from.set((fig ? fig.root.position.x : 0) + side * rnd(3.6, 4.6), 1, 2.2);
          o.to.set(side * rnd(2.2, 3.4), 0.6, YOU.z - 0.6);
        } else {
          coreWorld(o.from); o.from.x += rnd(-2.6, 2.6); o.from.y = 1; o.from.z += 1;
          o.to.set(rnd(-2.4, 2.4), 0.6, YOU.z - 0.6);
        }
      }
      g.position.copy(o.from); scene.add(g);
      sigObj.set(id, o);
    }
    function sigRemove(id, how) {
      const o = sigObj.get(id); if (!o) return;
      if (o.kind === 'byte' || o.kind === 'decoy') {
        if (how === 'done' && o.kind === 'byte') { const p = flyer(id); if (p) { p.pos.copy(p.g.position); p.back = 0; } }
        else drop(id);
        sigObj.delete(id); return;
      }
      if (o.kind === 'mute') { const c = fig && fig.P.cones && fig.P.cones[o.cone]; if (c) c.userData.on = false; sigObj.delete(id); return; }
      if (!o.g) { sigObj.delete(id); return; }
      if (tfx && (o.rock || o.slug)) {
        const col = slotNow ? slotNow.boss.color : '#ffb020';
        if (how === 'done') { tfx.debris(o.g.position, 5, { col, speed: 6, up: 3, size: 0.3, life: 0.8 }); tfx.burst(o.g.position, 22, { col, speed: 7, life: 0.5 }); if (o.slug) tfx.burst(o.g.position, 6, { kind: 'steam', col: '#cfc9c1', speed: 3, size: 1.4, life: 1 }); sigFree(id, o); return; }
        if (how === 'hit') { v1.copy(o.g.position).setY(0.05); tfx.ring(v1, 0.3, 3, 0.4, col, { k: 2 }); tfx.debris(v1, 6, { col, speed: 5, up: 3 }); tfx.burst(v1, 8, { kind: 'dust', col: '#8a8f96', speed: 3, size: 1.3, life: 1 }); }
      }
      if (how === 'done') { o.pop = 0; return; }   // bursts, then goes in the loop
      sigFree(id, o);
    }
    function sigFree(id, o) { scene.remove(o.g); if (o.shadow) scene.remove(o.shadow); sigObj.delete(id); }
    function sigClear() { for (const [id, o] of [...sigObj]) { if (o.g) sigFree(id, o); else if (o.kind === 'mute') sigRemove(id); else sigObj.delete(id); } }
    function drawSigs(t, dt) {
      for (const [id, o] of sigObj) {
        if (!o.g) continue;
        if (o.pop >= 0) {
          o.pop += dt / 0.22;
          o.g.scale.setScalar(1 + o.pop * 0.8);
          o.g.children.forEach(c => { if (c.material && c.material.opacity !== undefined) c.visible = Math.random() > o.pop; });
          if (o.shadow) o.shadow.visible = false;
          if (o.pop >= 1) sigFree(id, o);
          continue;
        }
        const k = clamp((t - o.t0) / (o.t1 - o.t0), 0, 1);
        if (o.kind === 'sign') {
          // drops into view, hangs swaying while it creeps lower, then falls the last stretch
          const y = k < 0.12 ? 12 - (k / 0.12) * 5.6 : k < 0.72 ? 6.4 - (k - 0.12) / 0.6 * 1.8 : 4.6 - Math.pow((k - 0.72) / 0.28, 2) * 3.4;
          o.g.position.set(o.from.x + (o.to.x - o.from.x) * k, y, o.from.z + (o.to.z - o.from.z) * k);
          if (o.rock) o.g.rotation.set(t * 1.4 + o.to.x, t * 0.9, t * 0.6);
          else o.g.rotation.set(Math.sin(t * 3 + o.to.x) * 0.15 * (1 - k), Math.sin(t * 2) * 0.2, Math.sin(t * 2.5 + o.to.z) * 0.12);
          o.shadow.scale.setScalar(0.3 + 0.9 * k);
          shadowMat.opacity = 0.18 + 0.4 * k;
        } else {
          o.g.position.lerpVectors(o.from, o.to, k);
          o.g.position.y = 0.35 + Math.abs(Math.sin(t * 7 + o.to.x)) * 0.25;
          if (o.slug) { o.g.rotation.set(0, Math.sin(t * 3 + o.to.x) * 0.2, 0); o.g.position.y = 0.42; if (tfx && Math.random() < 0.3) tfx.burst(o.g.position, 1, { kind: 'steam', col: '#c9c3bb', speed: 1, size: 0.9, life: 0.7, up: 1 }); }
          else o.g.rotation.set(-0.9 + Math.sin(t * 6 + o.to.x) * 0.25, Math.sin(t * 2) * 0.3, Math.sin(t * 5) * 0.1);
        }
      }
    }

    // ---------- post: bloom in WebGL; tint, dim, vignette and glitch in a CSS layer over the canvas ----------
    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), calm ? 0.5 : 0.6, 0.35, 0.3);
    { const hp = bloom.materialHighPassFilter; hp.fragmentShader = hp.fragmentShader.replace('vec4 texel = texture2D( tDiffuse, vUv );', 'vec4 texel = texture2D( tDiffuse, vUv ); if (any(isnan(texel)) || any(isinf(texel))) texel = vec4(0.0);'); hp.needsUpdate = true; }   // one NaN pixel would blur into a black screen (Satellite v5/v6 frames)
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
    const vfx = document.createElement('div');
    vfx.className = 'rush-vfx'; vfx.setAttribute('aria-hidden', 'true');
    renderer.domElement.after(vfx);
    let tintHex = '#ff4d5e', vfxKey = '';
    function paintVfx(tint, dim, glitch) {
      const key = tint.toFixed(2) + dim.toFixed(2) + (glitch > 0.05 ? 1 : 0) + tintHex;
      if (key === vfxKey) return;
      vfxKey = key;
      vfx.style.setProperty('--tint', tintHex);
      vfx.style.setProperty('--ta', tint.toFixed(2));
      vfx.style.setProperty('--dim', dim.toFixed(2));
      renderer.domElement.classList.toggle('glitch', glitch > 0.05);
    }

    // ---------- an Outbreak's other operators (OUTBREAKS.md) ----------
    // Up to 3 of their bots, the lite build, hold posts wide on the boss's flanks: past your bot on the left and out
    // to the right of the boss, never between the game shot's camera and the boss. Each fires a plain shot when its
    // damage lands (mateShot) and its handle floats over it.
    // The raid (3 Dec 2026, js/app/raid-help.js): once in, RaidHelp flies them at half the Superboss's scale. The titan
    // turns on them now and then (a red sight, a bolt from its core; they roll out of it or are knocked back and fly
    // home), they line up beside your bot before a wind-up, volley with your shots, and two of them pour beams into your
    // bot when the titan is stunned. Your bot keeps its own shots, blocks and the kill.
    const MATE_POSTS = [[-1.3, 0.8, 2.5], [1.05, 0.72, 2.8], [1.45, 0.92, 3.4]];
    let lost = false;
    const RH = window.RaidHelp && bot && !window.__noRaid ? RaidHelp.create(THREE, scene, {   // window.__noRaid: the helpers as before (benches)
      boss: 'titan', scale: 0.8, up: 0.3,
      focus: out => coreWorld(out),
      // each helper aims a little off the core, so a volley spreads over the titan's chest
      target: (out, i) => { coreWorld(out); out.x += [-0.7, 0.7, -0.35, 0.45][i % 4]; out.y += [0.3, -0.2, 0.7, 0][i % 4]; return out; },
      from: (k, ow, out) => coreWorld(out),
      artBase: out => out.copy(bot.group.position),
      art: out => out.copy(bot.at),
      artMuzzle: out => bot.muzzle(out),
      shot: (tier, from, to, land, opt) => { if (fx && fig && dying < 0) fx.shot(tier, from, to, land, { flash: 0.5, ...opt }); else land(to(new V())); },
      burst: (at, n, c, x = {}) => { if (tfx) tfx.burst(at, Math.round(n * 0.7), { col: c, speed: (x.speed || 8) * 0.55, up: 1, life: x.life || 0.5, size: (x.size || 0.25) * 0.6 }); },
      phase: () => stageN,
      flare: () => { if (tfx) tfx.flash(bot.at, '#7ff0ff', 0.6); },
    }) : null;
    let RK = null;   // the helpers' instanced bots, made when the first one flies in (none in a Boss Rush run)
    const mateList = [];
    const mateLayer = document.createElement('div'); mateLayer.className = 'ob-mates3d'; mateLayer.setAttribute('aria-hidden', 'true'); host.append(mateLayer);
    function mates(list) {
      const want = (list || []).slice(0, 3);
      for (const m of mateList.slice()) if (!want.some(w => w.name === m.name) && !m.out) { m.out = nowS(); if (RH) { RH.drop(m.name); m.p.copy(m.f.group.position); m.v.set(0, 0, 0); } }
      want.forEach(w => {
        if (mateList.some(m => m.name === w.name && !m.out) || !window.BotFighter || !window.BotKit) return;
        const used = new Set(mateList.filter(m => !m.out).map(m => m.slot));
        let slot = 0; while (used.has(slot) && slot < MATE_POSTS.length - 1) slot++;
        try {
          const b = BotKit.random(w.name);
          // each helper flies its own bot (Gid, 4 Dec 2026), a lite BotFighter with its fixed parts merged
          const f = BotFighter.create({ ...THREE, RoundedBoxGeometry: opts.RoundedBoxGeometry }, b.id, b.look, { gap: 7, scale: 1, lite: true, roam: true });
          f.colour = b.look.color || '#9fd8ff';
          if (!f) return;
          f.group.scale.setScalar(0.66); f.group.position.set(MATE_POSTS[slot][0] * 14, 9, HOME.z - 2); scene.add(f.group);
          const el = document.createElement('span'); el.className = 'ob-mate3d'; el.textContent = w.name; mateLayer.append(el);
          mateList.push({ name: w.name, f, slot, el, born: nowS(), out: 0, p: f.group.position.clone(), v: new V() });
        } catch (e) { console.warn('outbreak mate', e); }
      });
    }
    function mateDrop(m) { if (RH) RH.drop(m.name); scene.remove(m.f.group); m.f.dispose(); m.el.remove(); if (m.say) m.say.remove(); mateList.splice(mateList.indexOf(m), 1); }
    function mateShot(name, tier = 1) {
      const m = mateList.find(x => x.name === name && !x.out);
      if (!m || !fig || dying >= 0 || (RH && !RH.free(name))) return false;
      m.f.attack(0);
      const from = m.f.muzzle(new V()), off = new V(rnd(-0.9, 0.9), rnd(-0.6, 0.9), 0);
      if (fx) setTimeout(() => { if (fig && dying < 0) fx.shot(Math.max(1, Math.min(2, tier)), from, out => coreWorld(out).add(off), () => react('flinch', 0.4), { color: '#9fd8ff' }); }, 75);
      return true;
    }
    const mv = new V(), mw = new V();
    let rhRects = [], rhAt = -9;
    function mateFrame(t, dt) {
      if (!mateList.length) return;
      // the raid moves the helpers that have flown in (their first 1.4 s are the swoop to the flank)
      if (RH) {
        for (const m of mateList) if (!m.out && t - m.born > 1.4 && !RH.has(m.name)) RH.add(m.name, m.f, m.f.colour || '#9fd8ff');
        // (no helper moves while a cutscene plays)
        RH.update(t, dt, { fight: !cine && !!fig && dying < 0 && !lost, threatIn: windOn ? 0 : threatMs / 1000, n: mateList.filter(m => !m.out).length + 1, camPos: camera.position });
        if (t - rhAt > 0.5) {
          rhAt = t; const r0 = host.getBoundingClientRect();
          rhRects = [...host.querySelectorAll('.wb-combo:not([hidden]), .wb-tip, .wb-banner:not([hidden]), .wb-status > *, .rush-over:not([hidden])')]
            .map(e => e.getBoundingClientRect()).filter(r => r.width > 0 && r.height > 0).map(r => ({ x0: r.left - r0.left - 6, y0: r.top - r0.top - 6, x1: r.right - r0.left + 6, y1: r.bottom - r0.top + 6 }));
        }
        RH.keepClear(camera, rhRects, host.clientWidth, host.clientHeight, dt);
      }
      if (RK) RK.frame(dt);
      bossAt(mv);
      const R = Math.hypot(HOME.x - mv.x, HOME.z - mv.z), d0 = Math.atan2(HOME.x - mv.x, HOME.z - mv.z);
      let litRects = null;   // read once a frame, only while a helper has a line up
      for (const m of mateList.slice()) {
        const P = MATE_POSTS[m.slot];
        if (m.out) { m.p.y += dt * 9; m.p.x += Math.sign(P[0]) * dt * 8; if (t - m.out > 1.2) { mateDrop(m); continue; } }
        else if (RH && RH.has(m.name) && t - m.born > 1.4) { m.p.copy(m.f.group.position); }
        else {
          const a = d0 + P[0], r = R * P[1];
          mw.set(mv.x + Math.sin(a) * r, P[2] + Math.sin(t * 1.1 + m.slot * 2) * 0.3, mv.z + Math.cos(a) * r);
          mw.x += Math.sin(t * 0.7 + m.slot) * 0.5;
          const k = t - m.born < 1.4 ? 3 : 6;
          m.v.addScaledVector(mw.sub(m.p), k * k * dt).multiplyScalar(Math.max(0, 1 - 2 * k * 0.8 * dt));
          m.p.addScaledVector(m.v, dt);
        }
        const raid = RH && RH.has(m.name) && !m.out && t - m.born > 1.4;
        if (!raid) { m.f.group.position.copy(m.p); coreWorld(mw); m.f.group.rotation.set(0, Math.atan2(mw.x - m.p.x, mw.z - m.p.z), 0); }
        m.f.update(dt);
        // the handle over it, kept off the edges
        mw.copy(m.p); mw.y += 1.6; mw.project(camera);
        const x = (mw.x * 0.5 + 0.5) * host.clientWidth, y = (-mw.y * 0.5 + 0.5) * host.clientHeight;
        const off = mw.z > 1 || x < 30 || x > host.clientWidth - 30 || y < 40 || y > host.clientHeight - 20 || (director && director.shot() !== 'game');
        m.el.style.opacity = off ? 0 : ''; if (!off) m.el.style.transform = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px) translate(-50%, -100%)`;
        // its quick-chat line (RaidHelp.line, Gid 4 Dec 2026) over the handle, in the same tag, never over the HUD
        const txt = RH && !m.out ? RH.line(m.name) : '';
        if (!txt) { if (m.say) m.say.hidden = true; }
        else {
          if (!m.say) { m.say = document.createElement('span'); m.say.className = 'ob-mate3d ob-say'; m.say.style.setProperty('--c', m.f.colour || '#9fd8ff'); mateLayer.append(m.say); }
          if (m.say.textContent !== txt) { m.say.textContent = txt; m.say.classList.remove('ob-say-in'); void m.say.offsetWidth; m.say.classList.add('ob-say-in'); }
          m.say.hidden = false;
          const sy = y - (m.el.offsetHeight || 15) - 3, sw = (m.say.offsetWidth || 60) / 2, sh = m.say.offsetHeight || 16;
          // clear of the HUD and of the lit words in the arena (the titan's rubble and blocks, pop-ups)
          if (!litRects) { const r0 = host.getBoundingClientRect(), pg = host.closest('.rush') || host; litRects = rhRects.concat([...pg.querySelectorAll('.rt, .rp')].map(e => e.getBoundingClientRect()).filter(r => r.width > 0).map(r => ({ x0: r.left - r0.left - 4, y0: r.top - r0.top - 4, x1: r.right - r0.left + 4, y1: r.bottom - r0.top + 4 }))); }
          const hud = litRects.some(r => x + sw > r.x0 && x - sw < r.x1 && sy > r.y0 && sy - sh < r.y1);
          const soff = off || hud || sy - sh < 4 || x - sw < 0 || x + sw > host.clientWidth;
          m.say.style.opacity = soff ? 0 : ''; if (!soff) m.say.style.transform = `translate(${x.toFixed(0)}px, ${sy.toFixed(0)}px) translate(-50%, -100%)`;
        }
      }
    }

    // ---------- combat effects ----------
    let shake = 0, stopUntil = 0, glitchK = 0, glitchUntil = 0, dimK = 0, dimUntil = 0, tintAmt = 0;
    const fx = window.Combat && Combat.FX ? Combat.FX.create(THREE, scene, camera, {
      glowTex, calm, reduce,
      pixelHeight: () => renderer.domElement.height,
      juice: {
        shake: k => { shake = Math.max(shake, k); },
        stop: ms => { stopUntil = Math.max(stopUntil, pnow() + ms); },
        glitch: (k, secs) => { glitchK = Math.max(glitchK, k); glitchUntil = Math.max(glitchUntil, nowS() + secs); },
        dim: (k, secs) => { dimK = k; dimUntil = nowS() + secs; },
        tint: (hex, k) => { tintHex = hex; tintAmt = Math.max(tintAmt, (calm ? 0.6 : 1) * k); },
        canFlash,
      },
    }) : null;
    const v1 = new V(), v2 = new V(), v3 = new V(), c1 = new THREE.Color();
    // the titans' own effects (js/app/rush/titanfx.js) and the hooks they shake, slow and tint the view with
    const tfx = window.RushTitanFX ? RushTitanFX.create(THREE, scene, { calm, reduce, glowTex,
      // a blow's flash lifts the titan's fill light toward the flash's colour for a moment
      onFlash: (col, k) => { const L = fig && fig.P.lights; if (!L) return; L.hemi.intensity = L.hemi0 + k * 1.6; L.hemi.color.copy(L.hc).lerp(col, Math.min(1, k)); } }) : null;
    let slowUntil = 0;
    const juice = {
      shake: k => { shake = Math.max(shake, k); },
      stop: ms => { stopUntil = Math.max(stopUntil, pnow() + ms); },
      tint: (hex, k) => { tintHex = hex; tintAmt = Math.max(tintAmt, (calm ? 0.6 : 1) * k); },
      glitch: (k, secs) => { glitchK = Math.max(glitchK, k); glitchUntil = Math.max(glitchUntil, nowS() + secs); },
      slow: secs => { if (!reduce) slowUntil = Math.max(slowUntil, pnow() + secs * 1000); },
    };
    const caster = { pos: out => (bot ? bot.muzzle(out) : out.copy(YOU)) };
    function coreWorld(out) {
      if (!fig) return out.set(0, 4.5, 0);
      fig.coreObj.getWorldPosition(out);
      return out.add(v3.copy(fig.coreOff).multiplyScalar(fig.scale));
    }
    const target = {
      size: 5,
      pos: out => coreWorld(out),
      top: out => { coreWorld(out); out.y += 2.6; return out; },
      base: out => out.set(fig ? fig.root.position.x : 0, 0, (fig ? fig.root.position.z : 0) + 1),
      react: (k, p, x) => react(k, p, x),
    };

    // ---------- camera ----------
    const camLook = new V(0, 4.3, 0);
    const camBase = new V(0, 4.4, 14);
    function fit() {
      const w = host.clientWidth || 600, h = host.clientHeight || 400;
      renderer.setSize(w, h, false);
      composer.setSize(w, h);
      bloom.resolution.set(w / 2, h / 2);
      camera.aspect = w / h;
      const half = THREE.MathUtils.degToRad(44 / 2);
      // keep the boss's height on wide screens and the gifts' spread on narrow ones
      const dist = Math.max(13.5, 6.2 / (Math.tan(half) * camera.aspect) + 5);
      camBase.set(0, 4.4, dist);
      camera.position.copy(camBase);
      camera.lookAt(camLook);
      camera.updateProjectionMatrix();
      HOME.set(0, 1.1, Math.min(9, dist - 5.5));
      if (!bot) { YOU.copy(HOME); youRing.position.set(0, 0.03, YOU.z); youGem.position.copy(YOU); }
      else bot.home(HOME);
    }
    const ro = new ResizeObserver(fit); ro.observe(host);

    // ---------- the camera director ----------
    // The game shot is the home view above, on the line from the titan to you; every cutaway but the
    // kill's orbit keeps to its right-hand side (the 180-degree rule), so the titan never swaps sides.
    // Every other shot is a cutaway the fight asks for, and CamDir plays it only when no attack, wind-up or thrown word is coming at you (the page passes the time to
    // the next one with threat()), so a cutaway never hides something to answer. The fights' cutaways:
    //   enter    the titan's entrance, during the 3-2-1 count: a low wide that pushes in, then up at its face
    //   block    you blocked: low behind your barrier as the blow bounces off, slowed, then side on as it reels
    //   hit      its blow landed: side on, low, as it follows through
    //   phase    a new phase: a crane round it as it roars (no attacks for 1.6 s)
    //   stunned  its own move beaten: close on the stunned titan
    //   kill     the last word: a slow orbit as it comes apart, in slow motion for the first beat
    const bossAt = out => out.set(fig ? fig.root.position.x : 0, 0, fig ? fig.root.position.z : 0);
    const bossH = () => (fig && fig.height ? fig.height : 7.8) * (1 + 0.07 * (stageN - 1));
    const fitD = (h, share, fov) => h / share / (2 * Math.tan(THREE.MathUtils.degToRad(fov / 2)));
    const dA = new V(), dB = new V();
    const SP = (pose, more) => Object.assign({ pose: (c, o) => pose(c.u, o.pos, o.look, c) }, more);
    const dirCtx = { threatAt: Infinity, subjects: null };
    // The titans' signature shots, all on the game shot's right-hand side. o: the camera, l: where it looks,
    // b: the titan's feet, H: its height, u: 0 to 1 through the shot
    const SIG_LEN = 1.6;
    const SIG_SHOT = {
      // low and close on its reels and the tray, the marquee bulbs chasing over the top of the frame
      jackpot: (u, o, l, b, H) => { o.set(b.x + 2.6 + 0.4 * u, H * 0.36, b.z + 5.6 - 0.6 * u); l.set(b.x - 0.3, H * 0.52, b.z + 0.8); },
      // from the rubble at its feet, looking up the whole height of it to the fists
      siege: (u, o, l, b, H) => { o.set(b.x + 2.4 + 0.3 * u, 0.45, b.z + 6.2 - 0.7 * u); l.set(b.x - 0.2, H * 0.74, b.z); },
      // side on along the blade, the firewall gates behind it
      warden: (u, o, l, b, H) => { o.set(b.x + 6.4 - 0.5 * u, H * 0.58, b.z + 3.4 + 0.5 * u); l.set(b.x - 0.6, H * 0.6, b.z + 0.6); },
      // a low arc under the blocks circling it
      colossus: (u, o, l, b, H) => { const a = 0.85 - 0.35 * u, d = 8.5; o.set(b.x + Math.sin(a) * d, 1.4 + 0.6 * u, b.z + Math.cos(a) * d); l.set(b.x, H * 0.78, b.z); },
      // straight down the carpet at the throne, low and level
      king: (u, o, l, b, H) => { o.set(b.x + 0.8, 1.5, b.z + 9.6 - 1.2 * u); l.set(b.x, H * 0.52, b.z); },
      // close on the seam where the armour stops and the wire begins
      half: (u, o, l, b, H) => { o.set(b.x + 3.0 + 0.4 * u, H * 0.62, b.z + 4.6 - 0.4 * u); l.set(b.x + 0.3, H * 0.6, b.z + 0.4); },
      // low and close under the vents, the steam rolling off its back
      brute: (u, o, l, b, H) => { o.set(b.x + 4.4 - 0.6 * u, H * 0.3, b.z + 5.0); l.set(b.x, H * 0.82, b.z - 0.4); },
    };
    let sigShotAt = 0, dirShots = null, spellCamAt = -9;
    // The game shot with your bot in it (28 Nov 2026): a two-shot from behind and to the right of the bot,
    // low enough to look up at the boss, the bot on the left third and the boss filling the right. It is
    // built from where the bot has been over the last second or so (botS), so a dart doesn't swing the
    // camera, and it stays back far enough to fit the boss's height (fitD) at every width.
    const botS = new V(), gA = new V(), gB = new V();
    let botSOn = false;
    const gCam = camera.clone(), gF = new V(), gR = new V(), gU = new V(), gT = new V();
    function gameShot(o) {
      if (!bot) { o.pos.copy(camBase); o.look.copy(camLook); o.fov = 44; return; }
      bossAt(gA); const H = bossTop();
      gB.copy(botS).sub(gA).setY(0);
      if (gB.lengthSq() < 1) gB.set(0, 0, 1);
      gB.normalize();   // from the boss toward the bot; the camera's right is (z, -x)
      // further back for a taller boss, so its head always fits
      const k = Math.max(1, H / 7.8);
      o.pos.copy(botS).addScaledVector(gB, GAME.back * k);
      o.pos.x += gB.z * GAME.side * k; o.pos.z -= gB.x * GAME.side * k;
      o.pos.y = GAME.y + 0.04 * H;
      // never let the bot (knocked about, or darting) come closer than 4.5 to the lens
      // (pushed straight out from the boss, so a bot thrown past the camera can't drag the camera in)
      const near = o.pos.distanceTo(YOU);
      if (near < 4.5) { gT.copy(o.pos).sub(gA).setY(0).normalize(); o.pos.addScaledVector(gT, 4.5 - near); }
      o.fov = GAME.fov;
      // aim: the bot on the left third (fx) and the top of the boss a little under the top edge (fy is the
      // lowest the bot may sit), found by nudging the look point the way camdir's frame target does
      o.look.set(gA.x, H * GAME.lookH, gA.z);
      gCam.position.copy(o.pos); gCam.fov = o.fov; gCam.aspect = camera.aspect; gCam.updateProjectionMatrix();
      const th = Math.tan(THREE.MathUtils.degToRad(o.fov / 2));
      for (let i = 0; i < 3; i++) {
        gCam.lookAt(o.look); gCam.updateMatrixWorld();
        gCam.getWorldDirection(gF); gR.crossVectors(gF, gCam.up).normalize(); gU.crossVectors(gR, gF);
        const d = o.pos.distanceTo(o.look);
        v1.copy(botS).project(gCam);
        o.look.addScaledVector(gR, (v1.x - GAME.fx) * d * th * camera.aspect);
        gT.set(gA.x, H, gA.z).project(gCam);
        const by = v1.y + (GAME.top - gT.y);   // where the bot lands if the top goes to GAME.top
        o.look.addScaledVector(gU, (by < GAME.fy ? v1.y - GAME.fy : gT.y - GAME.top) * d * th);
      }
    }
    // the top of the boss now: a titan's height (it grows each phase), else measured from the figure once it's in
    let topOf = null;
    function bossTop() {
      if (!fig) return 7.8;
      if (fig.height) return bossH();
      if (!topOf || topOf.fig !== fig) { if (introT < 1) return 7.8; fig.root.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(fig.root); topOf = { fig, y: Math.max(4, bb.max.y) }; }
      return topOf.y * (1 + 0.07 * (stageN - 1));
    }
    const GAME = { back: 2, side: 6, y: 2.3, lookH: 0.45, fov: 44, fx: -0.3, fy: -0.5, top: 0.8 };
    // the frame round your bot for the cutaways: g from the boss toward the bot, R the game shot's side of
    // the line between them (every cutaway stays on it, the 180-degree rule), both on the floor
    const fG = new V(), fR = new V();
    function botFrame() { bossAt(dA); fG.copy(YOU).sub(dA).setY(0); if (fG.lengthSq() < 1) fG.set(0, 0, 1); fG.normalize(); fR.set(fG.z, 0, -fG.x); }
    // your bot's shots: o the camera, l where it looks, u 0 to 1 through the part
    const BOT_SHOT = {
      // the block: low behind the bot's shield, the blow bouncing off it in slow motion
      blockIn: (u, o, l) => { botFrame(); coreWorld(dB); o.copy(YOU).addScaledVector(fG, 4.2 - 0.4 * u).addScaledVector(fR, 2.6); o.y = YOU.y + 0.6; l.copy(dB).lerp(YOU, 0.35); },
      // then side on and wide: the boss reeling, the bot holding its ground
      blockOut: (u, o, l) => { botFrame(); const H = bossTop(); dB.copy(dA).lerp(YOU, 0.5); const d = fitD(H, 0.85, 42); o.copy(dB).addScaledVector(fR, d * 0.95).addScaledVector(fG, d * 0.25); o.y = H * 0.32; l.copy(dB); l.y = H * 0.42; },
      // a blow lands on the bot: side on, close, as it's thrown back across the frame
      hurt: (u, o, l) => { botFrame(); o.copy(YOU).addScaledVector(fR, 3.4 + 0.4 * u).addScaledVector(fG, -1.2); o.y = YOU.y + 0.5; coreWorld(dB); l.copy(YOU).lerp(dB, 0.22); },
      // the bot goes down: over it as it falls, the boss behind
      down: (u, o, l) => { botFrame(); o.copy(YOU).addScaledVector(fR, 4.2).addScaledVector(fG, 3.0); o.y = YOU.y + 2.0 - 0.5 * u; l.copy(YOU); l.y -= 0.4; },
      // a shot at the weak point: behind the bot's shoulder as it fires
      fire: (u, o, l) => { botFrame(); coreWorld(dB); o.copy(YOU).addScaledVector(fG, 3.0 - 0.4 * u).addScaledVector(fR, 1.5); o.y = YOU.y + 0.7; l.copy(dB).lerp(YOU, 0.15); },
      // then close on the boss's core as it lands
      core: (u, o, l) => { botFrame(); coreWorld(dB); const H = bossTop(), d = H * (0.62 - 0.06 * u); o.copy(dB).addScaledVector(fG, d * 0.8).addScaledVector(fR, d * 0.6); o.y = dB.y - H * 0.04; l.copy(dB); },
    };
    // your spell (Gid, 28 Nov 2026: the shot follows the cast to the landing): low behind you as it leaves,
    // then a hard cut to three-quarters on the titan from the right as it lands. Sized from the spell's hits;
    // a fizzle gets the same two beats for the block or the dodge, a self buff a short look at you.
    const CAST_OUT = SP((u, o, l) => { coreWorld(dB); if (bot) { botFrame(); o.copy(YOU).addScaledVector(fG, 6.4 - 0.6 * u).addScaledVector(fR, 3.6); o.y = YOU.y + 1.9 + 0.2 * u; } else o.set(YOU.x + 1.5, YOU.y + 1.3 + 0.2 * u, YOU.z + 3.4 - 0.5 * u); l.copy(dB).lerp(YOU, 0.3); }, { cut: 1, fov: 46, omega: 12, frame: bot ? ['bot', -0.48, -0.32] : null });
    const LANDS = SP((u, o, l) => { bossAt(dA); coreWorld(dB); const H = bossH(), d = fitD(H, 0.74, 42) * (1 - 0.05 * u); o.set(dA.x + d * 0.58, H * 0.36 + 0.4 * u, dA.z + d * 0.82); l.copy(dB); l.y -= H * 0.05; }, { cut: 1, fov: 42, omega: 10 });
    // (4 Dec 2026) back far enough for the buff's whole effect round the bot, not just its face
    const BUFF = SP((u, o, l) => { if (bot) { botFrame(); o.copy(YOU).addScaledVector(fG, -1.6).addScaledVector(fR, 5.2 - 0.4 * u); o.y = YOU.y + 1.5; } else o.set(YOU.x + 4.6 - 0.4 * u, YOU.y + 1.5, YOU.z - 1.8); l.copy(YOU); l.y += 0.6; }, { cut: 1, fov: 44, omega: 10 });
    function spellCam(id, hits, fizz) {
      if (!director || !dirShots || reduce) return;
      const sp = window.Combat && Combat.spell(id);
      if (!fizz && sp && !sp.strike) { dirShots.buffCam ||= { pri: 1, parts: [{ ...BUFF, len: 0.9 }] }; want('buffCam'); return; }
      const f = hits && hits.length ? hits[0].at / 1000 : 0.5, last = hits && hits.length ? hits[hits.length - 1].at / 1000 : f;
      const a = Math.round(clamp(f - 0.4, 0.2, 0.6) * 20) / 20;
      const b = Math.round(clamp(f - 0.25 - a + Math.min(1.6, last - f) + 0.85, 0.8, 2.6) * 20) / 20;
      const name = `spell_${a}_${b}`, t = nowS();
      if (t - spellCamAt < 4) return;
      dirShots[name] ||= { pri: 2, parts: [{ ...CAST_OUT, len: a }, { ...LANDS, len: b }] };
      if (director.want(name, { pri: 3 }) ) spellCamAt = t;
    }
    function makeDirector() {
      if (!window.CamDirector || director) return;
      director = CamDirector.create(THREE, camera, {
        reduce, lockBefore: 1.2, gap: 3.5, budget: 3,
        onPart: (name, i, p) => { if (p.slow) juice.slow(p.slow); if (name === 'signature' && i === 0) sigShotAt = nowS() + 12; },
        shots: dirShots = {
          game: { pose: (c, o) => gameShot(o), omega: 4 },
          enter: { pri: 4, free: true, parts: [
            SP((u, o, l) => { bossAt(dA); const H = bossH(), d = fitD(H, 0.62, 40); o.set(dA.x + d * 0.42, 1.0 + 0.6 * u, dA.z + d * (0.95 - 0.15 * u)); l.set(dA.x, H * 0.52, dA.z); }, { len: 1.5, cut: 1, fov: 40, omega: 5 }),
            SP((u, o, l) => { bossAt(dA); const H = bossH(); o.set(dA.x + 3.6 - 0.8 * u, 0.9, dA.z + 7.6 - 0.8 * u); l.set(dA.x, H * 0.8, dA.z); }, { len: 1.1, cut: 1, fov: 38, omega: 5 }),
          ] },
          block: bot ? { pri: 3, parts: [
            SP(BOT_SHOT.blockIn, { len: 0.6, slow: 0.45, cut: 1, fov: 40, omega: 12, frame: ['bot', -0.38, -0.2] }),
            SP(BOT_SHOT.blockOut, { len: 0.9, cut: 1, fov: 42, omega: 8, frame: ['bot', -0.55, -0.1] }),
          ] } : { pri: 3, parts: [
            SP((u, o, l) => { coreWorld(dB); o.set(YOU.x + 2.1, 1.3 + 0.3 * u, YOU.z + 2.2 - 0.4 * u); l.copy(dB); l.y -= 0.6; }, { len: 0.6, slow: 0.45, cut: 1, fov: 40, omega: 12 }),
            SP((u, o, l) => { bossAt(dA); const H = bossH(), d = fitD(H, 0.7, 42); o.set(dA.x + d * 0.85, H * 0.38, dA.z + d * 0.5); l.set(dA.x, H * 0.48, dA.z + 1.2); }, { len: 0.9, cut: 1, fov: 42, omega: 8 }),
          ] },
          // its blow landed: with your bot, side on as the bot is thrown back (asked for at contact, by botHit)
          hit: bot ? { pri: 2, parts: [SP(BOT_SHOT.hurt, { len: 0.85, slow: 0.35, cut: 1, fov: 42, omega: 10, frame: ['bot', -0.2, 0] })] } : { pri: 2, parts: [
            SP((u, o, l) => { bossAt(dA); const H = bossH(), d = fitD(H, 0.68, 42) * (1 - 0.06 * u); o.set(dA.x + d * 0.5, 2.2 + 0.5 * u, dA.z + d * 0.86); l.set(dA.x - 0.4, H * 0.5, dA.z + 1.4); }, { len: 0.9, slow: 0.3, cut: 1, fov: 42, omega: 9 }),
          ] },
          down: { pri: 4, free: true, parts: [SP(BOT_SHOT.down, { len: 2.2, slow: 0.5, cut: 1, fov: 42, omega: 5, frame: ['bot', -0.1, -0.15] })] },
          // a shot into the weak point: behind the bot as it fires, then close on the core as it lands
          weak: { pri: 2, parts: [SP(BOT_SHOT.fire, { len: 0.32, slow: 0.3, cut: 1, fov: 44, omega: 12, frame: ['bot', -0.42, -0.25] }), SP(BOT_SHOT.core, { len: 0.75, cut: 1, fov: 40, omega: 9 })] },
          phase: { pri: 3, parts: [
            SP((u, o, l) => { bossAt(dA); const H = bossH(), d = fitD(H, 0.7, 42), a = 0.75 - 0.5 * u; o.set(dA.x + Math.sin(a) * d, 0.8 + H * 0.45 * u, dA.z + Math.cos(a) * d); l.set(dA.x, H * 0.62, dA.z); }, { len: 1.5, cut: 1, fov: 42, omega: 4 }),
          ] },
          stunned: { pri: 2, parts: [
            SP((u, o, l) => { coreWorld(dB); bossAt(dA); const H = bossH(); o.set(dA.x + 3.2 - 0.6 * u, H * 0.55, dA.z + 7.2 - 0.8 * u); l.copy(dB); }, { len: 1.2, cut: 1, fov: 40, omega: 6 }),
          ] },
          // each titan's own shot, for the quiet moments when nothing is coming at you (asked for in the loop)
          // priority 3 lets it past the cutaway budget (it keeps its own: one every 12 s at most) but never past an attack
          signature: { pri: 3, parts: [
            SP((u, o, l, c) => { bossAt(dA); const H = bossH(); SIG_SHOT[fig && fig.P.T ? fig.P.T.id : 'siege'](u, o, l, dA, H); }, { len: SIG_LEN, cut: 1, fov: 40, omega: 5, hand: 0.05 }),
          ] },
          kill: { pri: 4, free: true, parts: [
            SP((u, o, l) => { bossAt(dA); coreWorld(dB); const H = bossH(), r = fitD(H, 0.7, 42), a = 0.55 + 1.0 * u; o.set(dA.x + Math.sin(a) * r, 2.2 + 2.2 * u, dA.z + Math.cos(a) * r); l.copy(dB).lerp(dA.set(dA.x, H * 0.3, dA.z), 0.4 * u); }, { len: 3.0, slow: 0.6, cut: 1, fov: 42, omega: 5 }),
          ] },
        },
      });
    }
    makeDirector();
    let visible = true;
    const io = new IntersectionObserver(es => { visible = es[0].isIntersecting; }); io.observe(host);
    fit();


    // ---------- the boss on stage ----------
    let fig = null, old = null, slotNow = null, frac = 1, shieldF = null;
    let windAt = 0, windMs = 0, windOn = false, atkT = 0, stunUntil = 0, freezeUntil = 0, flash = 0, recoil = 0, recoilV = 0;
    // jolt: a short reel from your hits; reelAt: the big reel when you block or stagger it
    let jolt = 0, reelAt = -9;
    let enterMs = 0;   // the entrance now playing, for the page to hold the count until it's done
    let introT = 1, dying = -1, enraged = false, moveOn = false, paused = false, heat = 0;
    function setBoss(s, instant) {
      slotNow = s; lost = false; if (RH) RH.event('go');
      const b = s.boss;
      palTo.a.set(b.color); palTo.b.set(b.color).multiplyScalar(0.5); palTo.bg.set(b.base); palTo.fog.set(b.fog);
      palTo.b.lerp(new THREE.Color(b.color2), 0.35);
      palT = instant ? 1 : 0;
      if (instant) applyPal(1);
      if (fig) { old = fig; old.goneAt = nowS(); }
      // drop the line materials of the old boss from the tint list once it is gone
      lineMats.length = 0;
      bucket = [];
      fig = BUILD[b.art](b);
      fig.res = bucket; bucket = null;
      fig.root.scale.setScalar(0.01);
      scene.add(fig.root);
      if (fig.P.set) { scene.add(fig.P.set.group); if (fig.P.set.dust) fig.P.set.dust.visible = detail > 0.85; }
      scene.fog.near = fig.P.T ? 18 : 22; scene.fog.far = fig.P.T ? 62 : 70;
      if (s.mark > 1) fig.root.position.z = -0.5;
      threatMs = Infinity; slowUntil = 0;
      titanLine.color.copy(C(b.color, 2.2));
      introT = 0; dying = -1; enraged = false; windOn = false; frac = 1; shieldF = null; heat = 0; moveOn = false;
      stageN = 1; sigClear(); coneNext = 0;
      if (fig.P.cones) fig.P.cones.forEach(c => { c.userData.on = false; });
      charge.visible = false; halo.visible = false; dome.visible = false;
      pool.forEach(p => { p.id = ''; p.g.visible = false; });
      if (fx) fx.clear();
      if (tfx) tfx.clear();
      enterMs = 0; sigShotAt = nowS() + 7;
      if (bot) { bot.reset(); botLights.visible = !fig.P.lights; botLights.userData.rim.color.set(b.color); }
      shots.length = 0;
      if (fig.enter) { introT = 1; fig.root.scale.setScalar(fig.scale); enterMs = Math.round((fig.enter() || 0) * 1000); want('enter'); }
      glitchK = Math.max(glitchK, 0.8); glitchUntil = nowS() + 0.6;
    }
    function disposeFig(f) {
      scene.remove(f.root);
      if (f.P.set) { scene.remove(f.P.set.group); f.P.set.dispose(); }
      f.res.forEach(d => d.dispose && d.dispose());
      if (f.P.faceMat && f.P.faceMat.map) f.P.faceMat.map.dispose();
    }
    function applyPal(k) {
      pal.a.lerp(palTo.a, k); pal.b.lerp(palTo.b, k); pal.bg.lerp(palTo.bg, k); pal.fog.lerp(palTo.fog, k);
      scene.background.copy(pal.bg); scene.fog.color.copy(pal.fog);
      grid.material.color.copy(pal.b); ringMat.color.copy(pal.a); wallMat.color.copy(pal.b); pilLine.color.copy(pal.b);
    }

    // ---------- adaptive quality (js/room/aq.js, as the Superboss does) ----------
    // A slow machine steps the resolution down first, then the extras: the arena's dust, half the particles
    // and debris, then the bloom. Low (a crashed load or a device far too slow last time) starts without the
    // bloom and the titans' reflections. window.__rushFull keeps everything for tests and frame-time checks.
    const basePR = Math.min(1.5, devicePixelRatio || 1);
    let detail = 1;
    function setDetail(d) {
      detail = d;
      if (fig && fig.P.set && fig.P.set.dust) fig.P.set.dust.visible = d > 0.85;
      if (tfx) tfx.setDetail(d > 0.7 ? 1 : 0.5);
      bloom.enabled = d > 0.55 && !lowLevel;
    }
    const aq = window.AdaptiveQuality && !window.__rushFull ? AdaptiveQuality.create({ key: 'wpm-rush', fps: 60, minScale: 0.6, minDetail: 0.4,
      onScale: k => { renderer.setPixelRatio(basePR * k); composer.setPixelRatio(basePR * k); fit(); }, onDetail: setDetail }) : null;
    const lowLevel = !!aq && aq.level === 'low';
    if (aq) { aq.loading(); aq.watch(renderer.domElement); aq.apply(); }
    if (lowLevel) bloom.enabled = false;
    let aqLoaded = false;

    // ---------- reactions ----------
    function react(kind, power = 0, extra) {
      if (!fig || dying >= 0) return;
      if (kind === 'flinch') {
        recoilV -= Math.min(2.4, 0.5 + power * 0.016); flash = Math.max(flash, calm ? 0.25 : 0.4);
        if (fig.P.T && fig.P.T.hit) fig.P.T.hit(clamp(power / 8, 0.1, 1));
        jolt = Math.min(0.85, jolt + Math.min(0.45, 0.12 + power * 0.008));
      } else if (kind === 'stagger') {
        // a block breaks the attack off: the wind-up drops, it's thrown back and reels
        windOn = false; atkT = 0; reelAt = nowS(); jolt = 0;
        // your block (extra.block, from the page): the bot's shield takes the blow; a spell's stagger is only the reel
        const mine = !!(extra && extra.block);
        if (mine && RH) RH.event('block', { attack: 'slam' });
        if (bot && mine) { bot.brace(false); bot.block(); if (!fig.P.T) shieldFx(); if (fig.P.set && fig.P.set.cover) fig.P.set.cover(); }
        if (fig.P.T) fig.P.T.strike(false);
        if (mine) want('block');
        recoilV -= 3.2; shake = Math.max(shake, 0.6); stopUntil = Math.max(stopUntil, pnow() + 110);
        if (canFlash()) flash = calm ? 0.5 : 1;
      } else if (kind === 'flash') { recoilV -= 0.35; if (canFlash()) flash = calm ? 0.5 : 1; }
      else if (kind === 'break') { recoilV -= 3.6; shake = Math.max(shake, 0.9); if (canFlash()) flash = 1; }
      else if (kind === 'stun') stunUntil = Math.max(stunUntil, nowS() + power / 1000);
      else if (kind === 'freeze') freezeUntil = nowS() + power / 1000;
      else if (kind === 'pull') recoilV += 0.4;
      // a fizzled spell (28 Nov 2026): it braces and takes it on a shield or swats it off, or steps out of its way
      else if (kind === 'block') { guardAt = nowS(); recoilV -= 0.5; jolt = Math.min(0.85, jolt + 0.25); flash = Math.max(flash, calm ? 0.2 : 0.3); if (opts.onGuard) opts.onGuard('block', extra && extra.how); }
      else if (kind === 'dodge') { dodgeAt = nowS(); dodgeSide = (extra && extra.side) || 1; if (opts.onGuard) opts.onGuard('dodge'); }
    }
    let guardAt = -9, dodgeAt = -9, dodgeSide = 1;
    // the bot takes a blow: thrown back from the boss with red sparks and a ring on the floor under it
    function botHit(power) {
      if (fig && fig.P.set && fig.P.set.react) fig.P.set.react('slam', power);
      if (!bot) return;
      bossAt(v3);
      bot.hit(power, v3);
      if (tfx) {
        tfx.burst(YOU, Math.round(14 + 14 * power), { col: '#ff4d5e', speed: 7, up: 2, life: 0.5, size: 0.18 });
        tfx.burst(YOU, 10, { col: '#ffd0a0', speed: 10, life: 0.25, size: 0.12 });
        tfx.ring(v1.set(YOU.x, 0.05, YOU.z), 0.2, 1.8 + power, 0.4, '#ff4d5e', { k: 2.4 });
        tfx.flash(YOU, '#ff4d5e', 0.5 + 0.4 * power);
      }
    }
    // a block against a boss without the titans' own clash: the shield flares cyan in front of the bot
    function shieldFx() {
      if (!tfx) return;
      coreWorld(v3); v1.copy(v3).sub(YOU).normalize(); v2.copy(YOU).addScaledVector(v1, 0.9);
      tfx.ring(v2, 0.25, 2.2, 0.4, '#3ee6ff', { tilt: Math.PI / 2, y: v2.y, k: 2.4 });
      tfx.burst(v2, 26, { col: '#3ee6ff', speed: 8, dir: v1, spread: 0.9, life: 0.45, size: 0.18 });
      tfx.flash(v2, '#3ee6ff', 0.7);
    }
    // a word's shot: the bot strikes and the shot leaves its muzzle when the strike releases it (75 ms in),
    // so the damage number and the boss's flinch come as the shot lands
    function hit(h) {
      if (!fig || dying >= 0) { if (opts.onImpact) opts.onImpact(h, null, null); return; }
      if (bot) {
        // a weak-point shot is held a beat for its cutaway (behind the bot as it fires, then close on the core)
        const weak = h.kind === 'weak' && want('weak');
        const ms = bot.shoot(Math.max(weak ? 2 : 0, (h.tier || 0) - 1));
        shots.push({ at: pnow() + ms + (weak ? 260 : 0), h }); return;
      }
      fire(h);
    }
    function fire(h) {
      if (!fig || dying >= 0) { if (opts.onImpact) opts.onImpact(h, null, null); return; }
      if (RH) RH.event('hit', { src: h.kind, tier: h.tier || 1, crit: !!h.crit && h.kind !== 'weak' });
      const from = bot ? bot.muzzle(v2) : v2.copy(YOU).add(v1.set(rnd(-0.3, 0.3), 0.2, 0));
      const land = at => {
        react('flinch', h.amount / 10);
        if (h.crit || h.tier >= 3) shake = Math.max(shake, 0.25 + h.tier * 0.05);
        if (opts.onImpact) { v3.copy(at).project(camera); opts.onImpact(h, (v3.x * 0.5 + 0.5) * host.clientWidth, (-v3.y * 0.5 + 0.5) * host.clientHeight); }
      };
      if (fx && h.tier >= 1) {
        const off = new V(rnd(-0.8, 0.8), rnd(-0.6, 0.8), 0);
        fx.shot(Math.min(4, h.tier), from.clone(), out => coreWorld(out).add(off), land, { color: h.color });
        return;
      }
      const b = bolts[boltI = (boltI + 1) % bolts.length];
      b.on = true; b.t = 0; b.h = h; b.land = land; b.from.copy(from); b.s.visible = true;
      b.s.material.color.copy(C(h.kind === 'weak' ? '#ffc46b' : Theme.hex('accent'), 2.2));
    }

    // ---------- loop ----------
    let at = 0, last = nowS();
    const pose = { wind: 0, atk: 0, stun: false, move: false, heat: 0 };
    let frames = 0;
    // compile every shader now, hidden pooled effects included, so the first hit, spell or status
    // effect in a fight doesn't stall a frame while its shader compiles
    try { if (renderer.initTexture) renderer.initTexture(pageMat.map); } catch (e) {}
    let warm = !window.Warm3D;   // js/app/warm3d.js: shaders and textures ready before the first frame, so entering doesn't freeze
    if (window.Warm3D) Warm3D.ready(renderer, scene, camera, { composer }).then(() => { warm = true; });
    else try { renderer.compile(scene, camera); } catch (e) {}
    renderer.setAnimationLoop(() => {
      if (!warm) return;
      if (window.__rushStep) vclock += window.__rushStep;
      const t = nowS();
      let dt = clamp(t - last, 0, 0.05); last = t;   // never negative (the review clock can start behind real time)
      const cdt = dt;   // a 100-combo cutscene runs on real time while the fight holds still
      if (paused) dt = 0;
      if (cine) dt = cine.dt ? cine.dt(dt) : dt * cine.world;
      if (!visible || document.hidden) return;
      frames++;
      renderer.info.reset();
      const adt = (pnow() < stopUntil ? dt * 0.1 : dt) * (pnow() < slowUntil ? 0.3 : 1);
      const iced = t < freezeUntil, stunned = t < stunUntil;
      at += adt * (stunned ? 0.15 : iced ? 0.3 : 1);
      if (palT < 1) { palT = Math.min(1, palT + dt / 1.2); applyPal(Math.min(1, dt * 3)); }
      codeTex.offset.y -= adt * (enraged ? 0.12 : 0.05) * (reduce ? 0.3 : 1);
      youGem.rotation.y += adt * 1.5;
      if (bot) {
        for (let i = shots.length - 1; i >= 0; i--) if (pnow() >= shots[i].at) { const h = shots[i].h; shots.splice(i, 1); fire(h); }
        bossAt(v1); coreWorld(v2);
        bot.update(t, adt, { boss: v1, core: v2, threat: windOn ? 0 : threatMs / 1000 });
        YOU.copy(bot.at);
        if (!botSOn) { botS.copy(YOU); botSOn = true; dirCtx.subjects = { you: botS, bot: YOU }; } else botS.lerp(YOU, Math.min(1, dt * 0.9));
        youRing.position.set(bot.group.position.x, 0.03, bot.group.position.z);
      }
      mateFrame(t, adt);

      if (old) {
        const k = (t - old.goneAt) / 1.1;
        if (k >= 1) { disposeFig(old); old = null; }
        else { old.root.scale.set(old.scale * (1 + k * 0.3), old.scale * Math.max(0.02, 1 - k), old.scale * (1 + k * 0.3)); old.root.visible = Math.random() > k * 0.6; }
      }
      if (fig) {
        if (introT < 1) introT = Math.min(1, introT + dt / 0.9);
        let s = fig.scale * ease(introT);
        if (dying >= 0 && fig.P.T) { dying += dt; fig.root.scale.setScalar(fig.scale * (1 + 0.07 * (stageN - 1))); }
        else if (dying >= 0) {
          dying += dt;
          const k = Math.min(1, dying / 1.3);
          fig.root.visible = Math.random() > k * 0.5;
          fig.root.scale.set(fig.scale * (1 + k * 0.25), fig.scale * Math.max(0.02, 1 - k * k), fig.scale * (1 + k * 0.25));
        } else fig.root.scale.setScalar(Math.max(0.01, s * (1 + 0.07 * (stageN - 1))));
        // wind-up builds over its length, the slam lunges forward
        const wk = windOn ? clamp((pnow() - windAt) / Math.max(1, windMs), 0, 1) : 0;
        pose.wind += (wk - pose.wind) * Math.min(1, dt * 8);
        atkT = Math.max(0, atkT - adt * 1.8);
        pose.atk = Math.sin(Math.min(1, atkT) * Math.PI) * (atkT > 0 ? 1 : 0);
        pose.stun = stunned; pose.move = moveOn; pose.heat = heat;
        const rk = t - reelAt;
        jolt = Math.max(0, jolt - adt * 2.6);
        pose.reel = Math.max(rk < 1.1 ? Math.sin(Math.min(1, rk / 1.1) * Math.PI) * 0.9 : 0, jolt) * (reduce ? 0.4 : 1);
        recoilV += (-recoil * 40 - recoilV * 9) * adt; recoil += recoilV * adt; recoil = clamp(recoil, -1.1, 0.4);
        fig.root.position.z = (slotNow && slotNow.mark > 1 ? -0.5 : 0) + recoil;
        // pushed back, it leans back with it (every boss, kit-built or not)
        fig.root.rotation.x = dying < 0 ? recoil * 0.3 - pose.reel * 0.12 : 0;
        // the boss never stands still: it sways across the arena, faster each phase
        const drift = reduce ? 0 : Math.sin(at * (0.45 + 0.22 * (stageN - 1))) * (1.1 + 0.4 * (stageN - 1)) * (stunned ? 0.2 : 1);
        // a dodged fizzle: a quick step to the side (the camera looks down -z, so +x is the bolt's +side)
        const du = t - dodgeAt, dodge = du < 1.2 ? (du < 0.22 ? ease(du / 0.22) : 1 - smooth((du - 0.45) / 0.75)) * 2.6 * dodgeSide * (reduce ? 0.4 : 1) : 0;
        fig.root.position.x = drift + dodge + (enraged && !calm ? Math.sin(t * 31) * 0.04 : 0);
        if (dying < 0) fig.root.rotation.z = -dodge * 0.06;
        // the figure moves after its place for this frame is set, so a titan's feet can hold their spots on the floor
        if (dying < 0 || fig.P.T) fig.anim(at, adt, pose, dt);
        if (fig.P.set) fig.P.set.update(at, adt, fig.root.position);
        // edges: red through a wind-up, blue while frozen, brighter on a hit
        flash = Math.max(0, flash - dt * 3.5);
        for (const m of lineMats) {
          m.color.copy(m.userData.base);
          if (pose.wind > 0.01) m.color.lerp(c1.setRGB(3, 0.45, 0.55), pose.wind * (calm ? 0.7 : 0.6 + 0.4 * Math.abs(Math.sin(t * 6))));
          if (iced) m.color.lerp(c1.setRGB(1.6, 2.4, 3), 0.5);
          if (stunned) m.color.multiplyScalar(0.6);
          if (flash) m.color.multiplyScalar(1 + flash * 0.8);
          if (enraged) m.color.lerp(c1.setRGB(2.6, 0.5, 0.5), 0.25);
          else if (stageN === 3) m.color.lerp(c1.setRGB(2.4, 0.7, 0.5), 0.15 + 0.1 * Math.sin(t * 5));
        }
        // shared parts
        coreWorld(v2);
        charge.visible = pose.wind > 0.02 && dying < 0 && !fig.P.T;   // a titan draws its own charge
        if (charge.visible) { charge.position.copy(v2).add(v1.set(0, 0, 1)); charge.scale.setScalar(0.6 + pose.wind * 3.2 + (calm ? 0 : Math.sin(t * 40) * 0.2)); }
        halo.visible = stunned && dying < 0;
        if (halo.visible) halo.children.forEach((sp, i) => { const a = t * 2.5 + i / 8 * Math.PI * 2; sp.position.set(v2.x + Math.cos(a) * 2.4, v2.y + 2.4 + Math.sin(a * 2) * 0.2, v2.z + Math.sin(a) * 2.4); });
        dome.visible = shieldF !== null && dying < 0;
        if (dome.visible) {
          const [dx, dy, dr] = fig.dome;
          dome.position.set(dx, dy * fig.scale, fig.root.position.z);
          dome.scale.setScalar(dr * fig.scale * (1 + Math.sin(t * 6) * 0.015)); dome.rotation.y = t * 0.3;
          domeFill.opacity = 0.25 + 0.35 * shieldF;
        }
      }
      // gifts drift toward you, packets fly at you or back at the boss
      for (const p of pool) {
        if (!p.id) continue;
        if (p.back >= 0) {
          p.back += dt / 0.4;
          coreWorld(v1);
          p.g.position.lerpVectors(p.pos, v1, Math.min(1, p.back));
          if (p.back >= 1) { p.id = ''; p.g.visible = false; react('flinch', 30); }
          continue;
        }
        const k = clamp((t - p.t0) / (p.t1 - p.t0), 0, 1);
        if (p.kind === 'gift') p.pos.lerpVectors(p.from, p.to, ease(Math.min(1, k * 3))).add(v1.set(0, Math.sin(t * 3 + p.to.x) * 0.15, k * 1.6));
        else { p.pos.lerpVectors(p.from, p.to, k); p.pos.y += Math.sin(k * Math.PI) * 1.2; }
        p.g.position.copy(p.pos);
        p.g.rotation.set(t * 1.3, t * 1.7, 0);
      }
      for (const b of bolts) {
        if (!b.on) continue;
        b.t += adt / 0.16;
        coreWorld(v1);
        b.s.position.lerpVectors(b.from, v1, Math.min(1, b.t));
        if (b.t >= 1) { b.on = false; b.s.visible = false; b.land(v1.clone()); }
      }
      drawSigs(t, dt);
      if (fx) fx.update(adt);
      if (tfx) { tfx.setScale(renderer.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)))); tfx.update(adt); }
      // camera shake and post
      shake = Math.max(0, shake - dt * 2.2);
      const sk = shake * (reduce ? 0.12 : calm ? 0.55 : 1) * 0.5;
      if (director) {
        dirCtx.threatAt = t + threatMs / 1000;
        // a boss that keeps its own keep-out spheres (the Jackpot's cabinet lunges at your bot): no cutaway puts the camera inside it
        dirCtx.occluders = fig && fig.P.T && fig.P.T.occ && dying < 0 ? fig.P.T.occ() : null;
        // and the helpers' bots (raid-help.js): a cutaway near your bot swings clear of them
        if (RH) { const hs = RH.spheres(); if (hs.length) dirCtx.occluders = (dirCtx.occluders || []).concat(hs); }
        // the titan's signature shot when the coast is clear: idle, nothing at you for the shot and the way back
        if (fig && fig.P.T && dying < 0 && !windOn && !reviewCam && /idle|strike/.test(fig.P.T.mode()) && director.shot() === 'game'
          && t > sigShotAt && threatMs > (SIG_LEN + 1.6) * 1000) { sigShotAt = t + 2; want('signature'); }
        // its springs are stepped at 60 Hz or finer, so a slow frame can't make the camera overshoot
        const n = Math.min(8, Math.max(1, Math.ceil(dt / (1 / 60))));
        for (let i = n - 1; i >= 0; i--) director.update(t - i * dt / n, dt / n, dirCtx);
        camera.position.x += (Math.random() - 0.5) * sk; camera.position.y += (Math.random() - 0.5) * sk;
      } else {
        camera.position.set(camBase.x + (Math.random() - 0.5) * sk, camBase.y + (Math.random() - 0.5) * sk, camBase.z);
        camera.lookAt(camLook);
      }
      if (reviewCam) { camera.position.set(...reviewCam.pos); camera.lookAt(...reviewCam.look); if (camera.fov !== (reviewCam.fov || 44)) { camera.fov = reviewCam.fov || 44; camera.updateProjectionMatrix(); } }
      tintAmt = Math.max(0, tintAmt - dt * 1.6);
      if (t >= glitchUntil) glitchK = 0;
      const dimNow = t < dimUntil ? dimK : 0;
      paintVfx(tintAmt, dimNow, glitchK * (calm ? 0.5 : 1));
      if (window.__camProbe && fig) {   // camera test probe: logs where the camera and the fighters are each frame
        const P2 = (v, n) => { v1.copy(v).project(camera); return [n, +v1.x.toFixed(3), +v1.y.toFixed(3), +v1.z.toFixed(3)]; };
        coreWorld(v2); const H = bossH();
        const head = v3.set(fig.root.position.x, H * 0.92, fig.root.position.z);
        window.__camLog.push({ t: +t.toFixed(3), fov: +camera.fov.toFixed(2), cam: camera.position.toArray().map(x => +x.toFixed(2)),
          q: camera.quaternion.toArray().map(x => +x.toFixed(4)), cut: director && director.shot() !== 'game' ? director.shot() : '',
          wind: windOn || threatMs <= 0, threat: threatMs, dead: dying >= 0,
          pts: [P2(head.clone(), 'head'), P2(v2, 'core'), P2(new V(fig.root.position.x, 0, fig.root.position.z), 'feet'), P2(YOU, 'you')] });
      }
      if (cine) cine.frame(cdt);
      composer.render();
      if (aq) { if (!aqLoaded) { aqLoaded = true; aq.loaded(); } if (!paused) aq.frame(performance.now()); }
    });

    // ---------- controls ----------
    function screen(key, out) {
      if (key === 'core') coreWorld(v1);
      else if (key === 'top') { coreWorld(v1); v1.y += 3.2; }
      else if (key === 'you') v1.copy(YOU);
      else if (key.startsWith('sig:')) {
        const id = key.slice(4), o = sigObj.get(id);
        if (!o) return null;
        if (o.kind === 'byte' || o.kind === 'decoy') { const p = flyer(id); if (!p) return null; v1.copy(p.g.position); v1.y += 0.9; }
        else if (o.kind === 'mute') { const c = fig && fig.P.cones && fig.P.cones[o.cone]; if (!c) { coreWorld(v1); v1.y -= 2; } else { c.getWorldPosition(v1); v1.y -= 1.1; } }
        else if (o.g) { v1.copy(o.g.position); v1.y += o.kind === 'sign' ? 1.1 : 0.7; }
        else return null;
      } else { const p = flyer(key); if (!p) return null; v1.copy(p.g.position); }
      v1.project(camera);
      if (v1.z > 1) return null;
      out.x = (v1.x * 0.5 + 0.5) * host.clientWidth; out.y = (-v1.y * 0.5 + 0.5) * host.clientHeight;
      return out;
    }
    function dispose() {
      for (const m of mateList.slice()) mateDrop(m);
      if (RH) RH.dispose();
      if (RK) RK.dispose();
      mateLayer.remove();
      if (aq) aq.dispose();
      renderer.setAnimationLoop(null);
      if (fx) fx.dispose();
      if (tfx) tfx.dispose();
      ro.disconnect(); io.disconnect();
      if (old) disposeFig(old);
      if (fig) disposeFig(fig);
      scene.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) [].concat(o.material).forEach(m => m.dispose()); });
      keep.forEach(d => d.dispose && d.dispose());
      bloom.dispose();
      if (pmrem) pmrem.dispose();
      if (composer.dispose) composer.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
      vfx.remove();
    }

    // the 100-combo cutscenes (js/app/combat/cine/cine.js): the fight holds still, the cutscene moves the camera,
    // your bot and the boss, and draws its effects just before each frame
    let cine = null;
    const api = {
      cineCtx: () => ({
        THREE, scene, camera, renderer, composer, ShaderPass, host, canvas: renderer.domElement, fx, calm, reduce, expand: true, mode: 'rush',
        quality: () => (aq ? aq.state().scale : 1),
        begin: h => { cine = h; }, end: () => { cine = null; },
        boss: { group: fig ? fig.root : null, height: bossH(), pos: out => coreWorld(out), top: out => target.top(out), base: out => target.base(out), react },
        caster: { group: bot ? bot.group : null, bot: bot ? bot.f : null, pos: out => out.copy(bot ? bot.at : YOU), place: () => {} },
        allies: [],
        audio: window.BossAudio ? { ac: () => BossAudio.out().ac, out: () => BossAudio.out().bus, on: () => BossAudio.on, duck: (k, s2) => (window.RushAudio ? RushAudio.duck(k, s2) : BossAudio.duck(k, s2)) } : null,
      }),
      live: () => visible && !document.hidden,
      setBoss,
      entrance: () => enterMs,
      cutaway: () => !!(director && director.shot() !== 'game'),
      setFrac: f => { frac = f; if (fig && fig.P.T && fig.P.T.frac) fig.P.T.frac(f); if (RH && f > 0 && f < 0.15) RH.event('low'); },
      setInfo: () => (fig && fig.P.set && fig.P.set.info ? fig.P.set.info() : null),   // tests: the set's falling pieces
      // a team-up (js/app/combat/teamup.js): the 100 cutscene's hold, plus the helper who called it; the others sit it out
      teamCtx: name => {
        const c = api.cineCtx(), live = mateList.filter(m => !m.out && m.f && m.f.group && !m.f.inst), m = live.find(x => x.name === name) || live[0];
        if (m) c.partner = { name: m.name, color: m.f.colour, group: m.f.group, bot: m.f, pos: out => out.copy(m.f.group.position), place: () => {} };
        c.others = live.filter(x => x !== m).map(x => x.f.group);
        c.quiet = () => { try { if (RH) RH.clear(); if (fx && fx.clear) fx.clear(); } catch (e) {} };
        return c;
      },
      mates, mateShot, mateInfo: () => mateList.map(m => ({ name: m.name, slot: m.slot, out: !!m.out, p: m.p.toArray().map(x => +x.toFixed(2)) })),
      windup: (ms, atk) => { windOn = true; windAt = pnow(); windMs = ms; if (bot) bot.brace(true); if (fig && fig.P.T) fig.P.T.windup(atk, ms); if (RH) RH.event('windup', { kind: atk || 'slam', ms }); },
      windupEnd: () => { windOn = false; if (bot) bot.brace(false); if (fig && fig.P.T) fig.P.T.cancel(); },
      // a titan's blow reaches the bot at contact (onYou below); the others' lunge lands at once
      slam: () => { if (RH) RH.event('blockFail', { attack: 'slam' }); windOn = false; if (bot) bot.brace(false); if (fig && fig.P.T) { fig.P.T.strike(true); want('hit'); } else { atkT = 1; botHit(1); want('hit'); } shake = Math.max(shake, 0.8); tintAmt = Math.max(tintAmt, calm ? 0.5 : 0.8); tintHex = '#ff4d5e'; },
      stun: ms => { stunUntil = nowS() + ms / 1000; windOn = false; if (bot) bot.brace(false); if (RH) RH.event('opening'); },
      // typing: each correct key charges the bot's orb (frac: share of the word typed), a wrong one glitches it
      key: (frac, wpm) => { if (bot) bot.key(frac, wpm); },
      typo: () => { if (bot) bot.typo(); },
      guard: () => { if (bot) bot.guard(); },
      lose: () => { lost = true; if (RH) RH.event('lose'); if (bot) { bot.ko(); want('down'); } },
      enrage: on => { enraged = !!on; if (on) { glitchK = 0.6; glitchUntil = nowS() + 0.5; } },
      setShield: f => { shieldF = f; },
      setSign: text => { if (fig && fig.P.setText) fig.P.setText(text || 'NODLES'); },
      // the Jackpot shows its gifts as reels that stop on the words
      gifts: (ids, due, words) => {
        moveOn = true;
        if (fig && fig.P.T && fig.P.T.reels) { fig.P.T.reels(ids, words || [], due); return; }
        ids.forEach((id, i) => launch(id, 'gift', due, i));
      },
      giftGone: id => { if (fig && fig.P.T && fig.P.T.reelClear) { fig.P.T.reelClear(id); return; } const p = flyer(id); if (p) { p.pos.copy(p.g.position); p.back = 0; } },
      packet: (id, due) => launch(id, 'packet', due, 0),
      returnShot: id => { const p = flyer(id); if (p) { p.pos.copy(p.g.position); p.back = 0; } },
      packetHit: id => { drop(id); shake = Math.max(shake, 0.3); },
      speakers: on => { moveOn = !!on; if (fig && fig.P.cones) fig.P.cones.forEach(c => { c.userData.on = true; }); },
      speakerOff: order => { if (fig && fig.P.cones && fig.P.cones[order - 1]) fig.P.cones[order - 1].userData.on = false; },
      moveEnd: () => { moveOn = false; if (fig && fig.P.T && fig.P.T.reelsEnd) fig.P.T.reelsEnd(); pool.forEach(p => { if (p.kind === 'gift') drop(p.id); }); },
      hit,
      cast: (id, c = {}) => { if (fx && fig && dying < 0) { if (bot) bot.spell(); fx.cast(id, { caster, target, hits: c.hits, effect: c.effect }); spellCam(id, c.hits, false); if (RH) RH.event('cast'); } },
      fizzle: (id, how) => { if (fx && fig && dying < 0) { if (bot) bot.spell(); fx.fizzle(id, { caster, target, how }); spellCam(id, null, true); } },
      aura: (name, on) => { if (fx) fx.aura(name, on, { caster, target }); },
      fxEvent: k => { if (fx) fx.event(k, { caster }); },
      react,
      heat: n => { heat = n; },
      // something got through to you: the bot takes it (a titan's slam already hit it at contact)
      hurt: (kind, light) => {
        shake = Math.max(shake, 0.6); tintAmt = Math.max(tintAmt, calm ? 0.45 : 0.75); tintHex = '#ff4d5e';
        if (kind === 'gift' && fig && fig.P.T && fig.P.T.payout) { fig.P.T.payout(); moveOn = false; return; }   // the payout's coins hit the bot as they land
        if (kind !== 'slam' && kind !== 'typo') botHit(light ? 0.45 : 0.8);
      },
      defeat: () => {
        if (!fig) return;
        if (RH) RH.event('win');
        if (bot) { bot.brace(false); setTimeout(() => bot && bot.victory(), fig.P.T ? 2300 : 900); }
        setTimeout(() => mateList.forEach(m => m.f.victory()), fig.P.T ? 2300 : 900);
        if (fig.P.set && fig.P.set.react) setTimeout(() => { if (fig && fig.P.set) fig.P.set.react('die'); }, fig.P.T ? 1600 : 500);
        if (fig.P.T) { threatMs = Infinity; fig.P.T.die(); want('kill'); juice.slow(0.7); }
        else if (fx) fx.cast('neon-nova', { caster, target, hits: [], effect: {} });
        dying = 0; windOn = false; shake = Math.max(shake, 1); glitchK = 1; glitchUntil = nowS() + 0.8;
        pool.forEach(p => { p.id = ''; p.g.visible = false; });
        sigClear();
      },
      pause: on => { paused = !!on; },
      // a titan's throw is its signature: the shot is asked for as it throws (camdir plays it only if nothing lands soon)
      sig: (id, kind, due) => { sigAdd(id, kind, due); if (fig && fig.P.T) { fig.P.T.sig(kind); if (nowS() > sigShotAt && dying < 0) { sigShotAt = nowS() + 2; want('signature'); } } else atkT = Math.max(atkT, 0.5); },
      sigDone: id => sigRemove(id, 'done'),
      sigHit: id => { sigRemove(id, 'hit'); shake = Math.max(shake, 0.35); },
      sigGone: id => sigRemove(id, 'gone'),
      stage: n => { stageN = n; if (fig && fig.P.set && fig.P.set.react) fig.P.set.react('stage'); if (fig && fig.P.T) { fig.P.T.stage(n); want('phase'); } shake = Math.max(shake, 0.9); glitchK = 1; glitchUntil = nowS() + 0.7; recoilV += 1.2; if (canFlash()) flash = 1; },
      lunge: () => { if (fig && fig.P.T) fig.P.T.sig('pen'); else atkT = Math.max(atkT, 0.5); },
      threat: ms => { threatMs = ms; },
      moveDone: () => { if (fig && fig.P.T) want('stunned'); },
      preview: list => { if (fig && fig.P.T) { fig.P.T.preview(list); sigClear(); windOn = false; } },
      titan: () => (fig && fig.P.T ? { mode: fig.P.T.mode(), attack: fig.P.T.attack(), shot: director ? director.shot() : 'game', cam: camera.position.toArray().map(x => +x.toFixed(2)), threat: threatMs, base: camBase.toArray().map(x => +x.toFixed(2)), fov: +camera.fov.toFixed(1), log: director ? director.log() : [] } : null),
      screen,
      // tests: play a moment for review shots with the fight frozen (threat cleared so the director takes it)
      moment: (kind) => {
        threatMs = Infinity;
        const ctl = api;
        if (kind === 'block') { if (fig && fig.P.T) { fig.P.T.windup(null, 2000); } ctl.react('stagger', 0, { block: true }); }
        else if (kind === 'hit') { if (fig && fig.P.T) fig.P.T.windup(null, 1000); ctl.slam(); }
        else if (kind === 'weak') hit({ kind: 'weak', tier: 3, amount: 60, crit: true });
        else if (kind === 'shot') hit({ kind: 'word', tier: 2, amount: 20 });
        else if (kind === 'cast') ctl.cast('glitch-blade', { hits: [{ at: 300, power: 70 }], effect: {} });
        else if (kind === 'down') ctl.lose();
        else if (kind === 'typo') ctl.typo();
        return director ? director.shot() : 'game';
      },
      gameCam: (o, pin) => { Object.assign(GAME, o || {}); if (bot && pin !== undefined) bot.pin(pin); return { ...GAME }; },
      botInfo: () => (bot ? { id: bot.id, at: bot.at.toArray().map(x => +x.toFixed(2)), shot: director ? director.shot() : 'game', threat: threatMs, log: director ? director.log().slice(-14) : [] } : null),
      internals: () => ({ scene, fig, renderer, tfx, THREE, camera }),   // tests only
      // tests only: the cost of drawing one frame, timed with the GPU finished, best of five batches
      bench: (n = 4) => { const gl = renderer.getContext(), px = new Uint8Array(4), sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); let best = Infinity; for (let b = 0; b < 5; b++) { sync(); const t0 = performance.now(); for (let i = 0; i < n; i++) { composer.render(); sync(); } best = Math.min(best, (performance.now() - t0) / n); } return +best.toFixed(1); },
      review: o => { reviewCam = o || null; if (!o) { camera.fov = 44; camera.updateProjectionMatrix(); } },
      info: () => ({ aq: aq ? aq.state() : null, detail, frames, calls: renderer.info.render.calls, tris: renderer.info.render.triangles, lines: renderer.info.render.lines, geos: renderer.info.memory.geometries, tex: renderer.info.memory.textures, size: [renderer.domElement.width, renderer.domElement.height], boss: slotNow && slotNow.boss.id, mark: slotNow && slotNow.mark, wind: +pose.wind.toFixed(2), dying, shield: shieldF, fx: fx ? fx.info() : null, flyers: pool.filter(p => p.id).length }),
      dispose,
    };
    return api;
  }

  return { mount };
})();
