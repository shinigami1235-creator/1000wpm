// The Jackpot (29 Nov 2026): Boss Rush's first boss, a clickbait slot machine on mech legs. It replaced
// The Spam; Gid picked it from three concepts (tools/rush/boss1-concepts.html) since the lever pulled back
// is the clearest wind-up there is for a first fight, and reels that stop on words teach that typing is how
// you fight. The rules are The Spam's (data.js), so the first fight's numbers didn't move.
//
// The body: a lacquered cabinet with gold trim on two piston legs, a marquee of chase bulbs that shouts
// YOU WON!!, three reels behind glass for a face with a gold brow over them, a payout tray for a mouth
// and a lever on its right side. It breaks down as you hit it: the marquee bulbs go out with its HP,
// coins spill from the tray, the glass cracks, and each phase costs it more (phase 2: a side panel blows
// off and the hole sparks; phase 3, jackpot fever: the marquee strobes, the reels never stop, gold sparks).
//
// Its attacks (RushData.ATTACKS.jackpot), each a wind-up you block by typing:
//   lever   Jackpot pull: the lever ratchets right down toward you, the reels whirl; it lets go, the reels lock
//           on 777 and the tray sprays a cone of coins at you
//   banner  Winner slam: the marquee rises on its neck and leans back; it swings down like a hammer and a
//           crack of coins runs along the floor to you
//   tilt    Tilt charge: rocks back and crouches on its legs; lunges forward tilted over, skidding into you
// Its own move (the gifts rule): the reels spin up and stop one by one on a word; each one typed is crossed
// out, all three jam it (stunned); if time runs out the line pays out, a blast of coins at you.
// Its signature (the pop-up rule): a gesture as each prize pop-up prints.
//
//   const J = RushJackpot.create({ THREE, RoundedBoxGeometry, tfx, juice, sfx, you, env, col, col2, onYou, reduce })
//   J.root (the figure, 7.8 tall)  J.core (where shots land)  J.lights  J.T (the controller scene.js drives:
//   anim, windup, strike, cancel, sig, stage, enter, die, mode, attack, preview, reels, reelClear, reelsEnd,
//   payout, hit, frac, dispose, id)
window.RushJackpot = (() => {
  const TAU = Math.PI * 2;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  const smoother = x => { x = clamp(x, 0, 1); return x * x * x * (x * (x * 6 - 15) + 10); };
  const ease = x => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
  const easeIn = x => Math.pow(clamp(x, 0, 1), 2);
  const env = (u, a, b, c) => (u < a || u > c ? 0 : u < b ? smooth((u - a) / (b - a)) : 1 - smooth((u - b) / (c - b)));
  const rnd = (a, b) => a + Math.random() * (b - a);
  const SYMBOLS = ['7', '$', 'BAR', '7', '♥', '$'];

  function create(c) {
    const { THREE, tfx, you } = c;
    const V = THREE.Vector3, RB = c.RoundedBoxGeometry;
    const J = c.juice || {}, sfx = (n, a) => c.sfx && c.sfx(n, a);
    const GOLD = c.col || '#ffc23d', PINK = c.col2 || '#ff3f7a', RED = '#ff4d5e', WHITE = '#ffffff', CYAN = '#3ee6ff';
    const keep = [], own = x => (keep.push(x), x);
    const v1 = new V(), v2 = new V(), v3 = new V(), v4 = new V();

    // ---------- materials ----------
    const envMap = c.env || null;
    const lacquer = own(new THREE.MeshStandardMaterial({ color: '#7d1028', metalness: 0.2, roughness: 0.36, envMap, envMapIntensity: 0.3 }));   // soft: leaning back, its big flat front caught the bright top of the environment and bloomed
    const lacquerDk = own(new THREE.MeshStandardMaterial({ color: '#5a0c1e', metalness: 0.25, roughness: 0.4 }));   // legs and panels: no reflections, it's cheaper on phones
    const gold = own(new THREE.MeshStandardMaterial({ color: '#c9973a', metalness: 0.85, roughness: 0.52, envMap, envMapIntensity: 0.45 }));   // leaning back, the flat gold frame faces the environment's white key: kept soft so it doesn't bloom out
    const chrome = own(new THREE.MeshStandardMaterial({ color: '#b9bec6', metalness: 1, roughness: 0.22, envMap, envMapIntensity: 0.85 }));
    const dark = own(new THREE.MeshStandardMaterial({ color: '#1d181f', metalness: 0.3, roughness: 0.5 }));
    const rubber = own(new THREE.MeshStandardMaterial({ color: '#0d0c0f', metalness: 0.1, roughness: 0.8 }));
    const ballMat = own(new THREE.MeshStandardMaterial({ color: '#e01b38', metalness: 0.2, roughness: 0.16, emissive: new THREE.Color('#ff2040'), emissiveIntensity: 0.25, envMap, envMapIntensity: 1.2 }));
    const glowList = [];
    const glow = (col, k) => { const m = own(new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k), toneMapped: false })); glowList.push(m); return m; };
    const glowGold = glow(GOLD, 2.2), glowPink = glow(PINK, 2.2), glowWarm = glow('#ffb347', 2.6), slotGlow = glow('#ffcf5a', 1.6);
    const edgeMat = own(new THREE.LineBasicMaterial({ color: new THREE.Color(GOLD).multiplyScalar(1.6), transparent: true, opacity: 0.85, toneMapped: false }));
    const mats = [lacquer, lacquerDk, gold, chrome, dark, rubber, ballMat, edgeMat];   // every material the death's dissolve clips (glows are added below)

    const root = new THREE.Group();          // the figure; scene.js places and scales it
    const mover = new THREE.Group(); root.add(mover);   // lunges and the tilt charge
    const geo = g => own(g);
    const mesh = (g, m, p, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); p.add(o); return o; };
    const rbox = (w, h, d, r, m, p, x, y, z, seg = 3) => mesh(geo(new RB(w, h, d, seg, r)), m, p, x, y, z);
    const edges = (o, m = edgeMat) => { const l = new THREE.LineSegments(own(new THREE.EdgesGeometry(o.geometry, 30)), m); o.add(l); return l; };

    // ---------- legs: piston legs on a hip block, knees forward, flat feet ----------
    const HIP = 2.3, ANKLE = 0.25;   // hips over the ankles; the legs (thigh 1.15, shin 1.0) are a little bent at rest
    const legs = {};
    for (const [k, sx] of [['L', -1], ['R', 1]]) {
      const hip = new THREE.Group(); hip.position.set(sx * 1.2, HIP, 0.1); mover.add(hip);
      mesh(geo(new THREE.SphereGeometry(0.5, 18, 14)), chrome, hip);
      rbox(0.9, 1.15, 0.98, 0.18, lacquerDk, hip, 0, -0.58, 0, 2);
      rbox(0.94, 0.14, 1.02, 0.05, gold, hip, 0, -0.2, 0);
      mesh(geo(new THREE.CylinderGeometry(0.12, 0.12, 1.0, 10)), chrome, hip, sx * 0.5, -0.6, -0.2);
      const knee = new THREE.Group(); knee.position.set(0, -1.15, 0); hip.add(knee);
      mesh(geo(new THREE.SphereGeometry(0.42, 16, 12)), gold, knee);
      rbox(0.5, 0.36, 0.3, 0.1, gold, knee, 0, 0, 0.34);   // knee cap
      mesh(geo(new THREE.CylinderGeometry(0.26, 0.3, 1.0, 14)), chrome, knee, 0, -0.52, 0);
      rbox(0.8, 0.55, 0.82, 0.14, lacquerDk, knee, 0, -0.62, 0.04, 2);
      const ankle = new THREE.Group(); ankle.position.set(0, -1.0, 0); knee.add(ankle);
      mesh(geo(new THREE.SphereGeometry(0.26, 12, 10)), chrome, ankle);
      rbox(1.2, 0.36, 1.65, 0.14, dark, ankle, 0, -0.06, 0.28, 2);
      rbox(1.22, 0.12, 0.6, 0.05, gold, ankle, 0, 0.14, 0.78);
      rbox(1.0, 0.1, 0.12, 0.04, glowGold, ankle, 0, -0.06, 1.12);
      legs[k] = { hip, knee, ankle, sx };
    }

    // ---------- the cabinet (body pivots at the hips, so it rocks and tilts on its legs) ----------
    const body = new THREE.Group(); body.position.y = HIP; mover.add(body);
    const base = rbox(3.6, 0.5, 2.5, 0.16, chrome, body, 0, 0.2, 0);
    const cab = rbox(4.0, 4.7, 2.5, 0.28, lacquer, body, 0, 2.8, 0, 4); edges(cab);
    // gold columns down the front corners, with lit strips that chase
    for (const sx of [-1, 1]) { rbox(0.32, 4.9, 0.32, 0.1, gold, body, sx * 2.0, 2.8, 1.12); }
    const STRIPS = 9, stripGeo = geo(new THREE.BoxGeometry(0.12, 0.34, 0.06));
    const strips = new THREE.InstancedMesh(stripGeo, own(new THREE.MeshBasicMaterial({ toneMapped: false })), STRIPS * 2); body.add(strips);
    { const o3 = new THREE.Object3D(); for (let i = 0; i < STRIPS * 2; i++) { const sx = i < STRIPS ? -1 : 1, k = i % STRIPS; o3.position.set(sx * 2.0, 1.0 + k * 0.46, 1.3); o3.updateMatrix(); strips.setMatrixAt(i, o3.matrix); strips.setColorAt(i, new THREE.Color(GOLD)); } }
    // the side panels: they come off in phase 2 and 3
    const panels = [];
    for (const sx of [-1, 1]) {
      const p = rbox(0.18, 3.9, 2.1, 0.06, lacquerDk, body, sx * 2.08, 2.8, 0);
      const badge = mesh(geo(new THREE.CircleGeometry(0.42, 28)), gold, p, sx * 0.1, 0.8, 0); badge.rotation.y = sx * Math.PI / 2;
      panels.push({ m: p, sx, off: false });
    }
    // the guts behind a panel, seen once it's off: a glowing board and coils
    const guts = new THREE.Group(); body.add(guts); guts.visible = false;
    for (const sx of [-1, 1]) { const g = mesh(geo(new THREE.PlaneGeometry(2.0, 3.6)), glow('#ff7a2a', 0.8), guts, sx * 1.99, 2.8, 0); g.rotation.y = sx * Math.PI / 2; g.userData.sx = sx; }
    // the face: a gold frame round a window of three reels, glass over them, a brow above
    const face = new THREE.Group(); face.position.set(0, 3.55, 1.27); body.add(face);
    const frame = rbox(3.62, 1.8, 0.3, 0.12, gold, face, 0, 0, 0); frame.scale.z = 0.6;
    mesh(geo(new THREE.PlaneGeometry(3.36, 1.5)), dark, face, 0, 0, 0.02);
    const reels = [];
    const reelGeo = geo(new THREE.CylinderGeometry(0.55, 0.55, 1.04, 32, 1, true));
    function reelTex(word) {
      // the strip round a reel: six cells; a word, when there is one, sits in cell 0 (the one that faces you)
      const W = 2048, H = 512, x = (() => { const cv = document.createElement('canvas'); cv.width = W; cv.height = H; return cv.getContext('2d'); })(), cv = x.canvas;
      const g = x.createLinearGradient(0, 0, W, 0);
      for (let i = 0; i <= 6; i++) { g.addColorStop(Math.min(1, i / 6), '#e9e1cf'); if (i < 6) g.addColorStop((i + 0.5) / 6, '#fbf6ea'); }
      x.fillStyle = g; x.fillRect(0, 0, W, H);
      for (let i = 0; i < 6; i++) {
        const cx = (i + 0.5) * W / 6;
        x.save(); x.translate(cx, H / 2); x.rotate(Math.PI / 2);
        const sym = i === 0 && word ? word : SYMBOLS[i];
        const isWord = i === 0 && word;
        x.fillStyle = isWord ? '#0b080d' : sym === '7' ? '#d0122e' : sym === '$' ? '#1c8a3a' : sym === '♥' ? '#d61e6a' : '#262028';
        let fs = isWord ? 210 : sym.length > 1 ? 140 : 250;
        x.font = `${isWord ? 800 : 900} ${fs}px ${isWord ? '"JetBrains Mono", monospace' : 'system-ui, sans-serif'}`;
        while (x.measureText(sym).width > H * 0.9 && fs > 40) { fs -= 6; x.font = `${isWord ? 800 : 900} ${fs}px ${isWord ? '"JetBrains Mono", monospace' : 'system-ui, sans-serif'}`; }
        if (isWord) { x.fillStyle = '#fff4c8'; x.fillRect(-H / 2, -W / 12, H, W / 6); x.fillStyle = '#c4123c'; x.fillRect(-H / 2, -W / 12, H, 10); x.fillRect(-H / 2, W / 12 - 10, H, 10); x.fillStyle = '#0b080d'; }
        x.textAlign = 'center'; x.textBaseline = 'middle';
        x.fillText(sym, 0, 10);
        x.restore();
        x.fillStyle = 'rgba(0,0,0,0.18)'; x.fillRect(i * W / 6, 0, 5, H);
      }
      const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
    }
    for (let i = 0; i < 3; i++) {
      const pivot = new THREE.Group(); pivot.position.set(-1.1 + i * 1.1, 0, -0.32); face.add(pivot);
      // the reels sit dim behind the glass (the scene has no tone mapping, so a bright cream face would bloom out)
      const m = own(new THREE.MeshStandardMaterial({ map: reelTex(''), color: new THREE.Color(0.56, 0.53, 0.5), roughness: 0.62, metalness: 0.0, emissive: new THREE.Color('#fff3d8'), emissiveMap: null, emissiveIntensity: 0.06, side: THREE.DoubleSide }));
      mats.push(m);
      const r = mesh(reelGeo, m, pivot); r.rotation.z = Math.PI / 2;   // axis across, so it rolls toward you
      // a symbol cell is 1/6 of a turn; cell 0 faces you at this offset
      reels.push({ pivot, r, m, ang: 0, vel: 0, target: null, word: '', id: '', crossed: false, idleNext: rnd(1, 3), cross: null });
    }
    const CELL0 = TAU / 12;
    // the payline: a red arrow either side of the window, blinking while the reels carry words
    const payMat = own(new THREE.MeshBasicMaterial({ color: new THREE.Color(RED).multiplyScalar(2.2), transparent: true, opacity: 0.25, toneMapped: false })); mats.push(payMat);
    const pipGeo = geo(new THREE.ConeGeometry(0.12, 0.2, 3)); pipGeo.rotateZ(-Math.PI / 2);
    for (const sx of [-1, 1]) { const pip = mesh(pipGeo, payMat, face, sx * 1.74, 0, 0.12); pip.rotation.z = sx > 0 ? Math.PI : 0; }   // cell 0's middle turned to face you
    // the glass: a soft streak of reflection drawn in, not lit (a lit smooth plane flared white under the key light)
    const glassTex = (() => { const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128; const x = cv.getContext('2d'); const g = x.createLinearGradient(0, 0, 256, 128); g.addColorStop(0, 'rgba(255,255,255,0.0)'); g.addColorStop(0.42, 'rgba(255,255,255,0.0)'); g.addColorStop(0.5, 'rgba(255,255,255,0.22)'); g.addColorStop(0.58, 'rgba(255,255,255,0.0)'); g.addColorStop(0.7, 'rgba(255,255,255,0.08)'); g.addColorStop(0.74, 'rgba(255,255,255,0.0)'); x.fillStyle = g; x.fillRect(0, 0, 256, 128); return own(new THREE.CanvasTexture(cv)); })();
    const glassMat = own(new THREE.MeshBasicMaterial({ map: glassTex, color: '#cfe8ff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    mats.push(glassMat);
    const glass = mesh(geo(new THREE.PlaneGeometry(3.36, 1.5)), glassMat, face, 0, 0, 0.26);
    // cracks: drawn once, shown in steps (hits, phases)
    const crackTex = (() => {
      const cv = document.createElement('canvas'); cv.width = 512; cv.height = 232; const x = cv.getContext('2d');
      x.strokeStyle = '#ffffff'; x.lineCap = 'round';
      const star = (cx, cy, n, len) => { for (let i = 0; i < n; i++) { let a = i / n * TAU + rnd(-0.2, 0.2), px = cx, py = cy; x.lineWidth = 2.2; x.beginPath(); x.moveTo(px, py); for (let k = 0; k < 5; k++) { a += rnd(-0.4, 0.4); px += Math.cos(a) * len * rnd(0.15, 0.3); py += Math.sin(a) * len * rnd(0.15, 0.3); x.lineTo(px, py); } x.stroke(); } x.lineWidth = 1.2; x.beginPath(); x.arc(cx, cy, len * 0.18, 0, TAU); x.stroke(); };
      star(300, 100, 9, 170); star(120, 150, 7, 120);
      const t = own(new THREE.CanvasTexture(cv)); return t;
    })();
    const crackMat = own(new THREE.MeshBasicMaterial({ map: crackTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    mats.push(crackMat);
    mesh(geo(new THREE.PlaneGeometry(3.36, 1.5)), crackMat, face, 0, 0, 0.27);
    const flashMat = own(new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    mats.push(flashMat);
    // a glint on the glass: warm and partial, so the bloom never whites the reels out
    const glint = (k, col = '#fff1c8') => { flashMat.color.set(col); flashMat.opacity = Math.max(flashMat.opacity, k); };
    mesh(geo(new THREE.PlaneGeometry(3.36, 1.5)), flashMat, face, 0, 0, 0.28);
    // the brow: a gold bar that tilts down into a scowl on a wind-up, lifts when it's stunned
    const brow = new THREE.Group(); brow.position.set(0, 1.08, 0.12); face.add(brow);
    const browL = rbox(1.75, 0.34, 0.42, 0.12, gold, brow, -0.88, 0, 0), browR = rbox(1.75, 0.34, 0.42, 0.12, gold, brow, 0.88, 0, 0);
    for (const b2 of [browL, browR]) rbox(1.5, 0.06, 0.06, 0.02, glowWarm, b2, 0, -0.19, 0.18);   // a lit edge under each half
    // the mouth: a payout tray with a glowing slot, the lower lip drops when it pays out
    const mouth = new THREE.Group(); mouth.position.set(0, 1.62, 1.28); body.add(mouth);
    rbox(2.9, 0.42, 0.5, 0.12, gold, mouth, 0, 0.32, 0);
    const slot = mesh(geo(new THREE.PlaneGeometry(2.3, 0.22)), slotGlow, mouth, 0, 0.32, 0.26);
    const lip = new THREE.Group(); lip.position.set(0, 0.08, 0.1); mouth.add(lip);
    const lipM = rbox(2.9, 0.22, 0.9, 0.08, chrome, lip, 0, -0.12, 0.35);
    const coinPile = rbox(2.3, 0.1, 0.6, 0.04, gold, lip, 0, 0.02, 0.38);
    // the coin slot and a speaker grille on the lower front
    rbox(0.6, 0.16, 0.1, 0.05, dark, body, 1.15, 2.35, 1.27); mesh(geo(new THREE.PlaneGeometry(0.42, 0.05)), glowWarm, body, 1.15, 2.35, 1.33);
    for (let i = 0; i < 4; i++) rbox(1.2, 0.07, 0.06, 0.02, dark, body, -1.0, 2.2 + i * 0.16, 1.27);

    // ---------- the marquee, on a neck it can raise ----------
    const neck = new THREE.Group(); neck.position.set(0, 5.15, 0); body.add(neck);
    const neckRod = mesh(geo(new THREE.CylinderGeometry(0.3, 0.38, 1.0, 14)), chrome, neck, 0, 0.1, -0.2);
    const marquee = new THREE.Group(); marquee.position.set(0, 0.95, 0.15); neck.add(marquee);
    const mq = rbox(4.5, 1.35, 1.0, 0.24, dark, marquee, 0, 0, 0); edges(mq);
    rbox(4.7, 0.16, 1.1, 0.06, gold, marquee, 0, 0.72, 0); rbox(4.7, 0.16, 1.1, 0.06, gold, marquee, 0, -0.72, 0);
    function marqueeTex(text, col = '#fff2b0', bg = null) {
      const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 256; const x = cv.getContext('2d');
      if (bg) { x.fillStyle = bg; x.fillRect(0, 0, 1024, 256); }
      x.font = `900 ${text.length > 10 ? 120 : 160}px Impact, "Arial Black", sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.lineWidth = 14; x.strokeStyle = 'rgba(255,90,40,0.55)'; x.strokeText(text, 512, 136);
      x.fillStyle = col; x.fillText(text, 512, 136);
      const t = own(new THREE.CanvasTexture(cv)); t.colorSpace = THREE.SRGBColorSpace; return t;
    }
    const TEX = { won: marqueeTex('YOU WON!!'), winner: marqueeTex('WINNER!'), tilt: marqueeTex('TILT', '#ff4d5e'), fever: marqueeTex('JACKPOT FEVER'), jackpot: marqueeTex('JACKPOT') };
    const signMat = own(new THREE.MeshBasicMaterial({ map: TEX.won, transparent: true, toneMapped: false, color: new THREE.Color(1.6, 1.6, 1.6) }));
    mats.push(signMat);
    const sign = mesh(geo(new THREE.PlaneGeometry(4.0, 1.0)), signMat, marquee, 0, 0, 0.51);
    // chase bulbs round its edge: one instanced mesh, a colour each; they go out as its HP drops
    const NB = 28, bulbs = new THREE.InstancedMesh(geo(new THREE.SphereGeometry(0.085, 10, 8)), own(new THREE.MeshBasicMaterial({ toneMapped: false })), NB);
    marquee.add(bulbs);
    const bulbAt = [];
    { const o3 = new THREE.Object3D(); for (let i = 0; i < NB; i++) { let x, y; const per = 2 * (4.3 + 1.15), d = i / NB * per; if (d < 4.3) { x = -2.15 + d; y = 0.58; } else if (d < 5.45) { x = 2.15; y = 0.58 - (d - 4.3); } else if (d < 9.75) { x = 2.15 - (d - 5.45); y = -0.58; } else { x = -2.15; y = -0.58 + (d - 9.75); } o3.position.set(x, y, 0.52); o3.updateMatrix(); bulbs.setMatrixAt(i, o3.matrix); bulbs.setColorAt(i, new THREE.Color('#fff2b0')); bulbAt.push({ x, y, dead: false, pop: rnd(0, 1) }); } }
    // the banner for the winner slam, rolled up under the marquee
    const banner = mesh(geo(new THREE.PlaneGeometry(3.6, 1.6)), own(new THREE.MeshBasicMaterial({ map: marqueeTex('YOU WON!!', '#ffffff', '#c41848'), toneMapped: false, side: THREE.DoubleSide, transparent: true })), marquee, 0, -0.72, 0.4);
    banner.geometry.translate(0, -0.8, 0); banner.scale.y = 0.001; mats.push(banner.material);

    // ---------- the lever, on its right side ----------
    // big enough to read from across the arena: the hub on a lacquered housing, a chrome arm with a gold
    // collar and a red ball as big as its fist
    const lever = new THREE.Group(); lever.position.set(2.3, 3.3, 0.35); body.add(lever);
    rbox(0.55, 1.2, 1.2, 0.16, lacquerDk, lever, 0.05, 0, 0);
    mesh(geo(new THREE.CylinderGeometry(0.55, 0.55, 0.42, 24)), gold, lever, 0.42, 0, 0).rotation.z = Math.PI / 2;
    mesh(geo(new THREE.CylinderGeometry(0.3, 0.3, 0.5, 16)), chrome, lever, 0.6, 0, 0).rotation.z = Math.PI / 2;
    const arm = new THREE.Group(); arm.position.set(0.72, 0, 0); lever.add(arm);
    mesh(geo(new THREE.CylinderGeometry(0.14, 0.17, 2.8, 14)), chrome, arm, 0, 1.4, 0);
    rbox(0.42, 0.6, 0.42, 0.1, gold, arm, 0, 0.35, 0);
    rbox(0.36, 0.18, 0.36, 0.06, gold, arm, 0, 2.5, 0);
    const ball = mesh(geo(new THREE.SphereGeometry(0.62, 28, 20)), ballMat, arm, 0, 3.05, 0);
    const LEVER_REST = 0.12, LEVER_PULL = 1.5;   // upright, and how far it's pulled down toward you (rad)

    mats.push(...glowList, bulbs.material, strips.material);
    // fewer draw calls: the parts that only ever move with their group are merged per group and material
    // (a leg segment, the cabinet, the lever arm), the way the titans are. Parts that animate on their own,
    // carry edge lines, fly off or fade (panels, brow, glass, sign, neck rod) stay separate.
    {
      const skip = new Set([neckRod, ...guts.children, ...panels.map(q => q.m)]);
      const groups = new Map();
      root.traverse(o => {
        if (!o.isMesh || o.isInstancedMesh || o.children.length || skip.has(o) || o.material.transparent || !o.parent || o.parent.isMesh) return;
        const key = o.parent.uuid + '|' + o.material.uuid;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(o);
      });
      const M = new THREE.Matrix4();
      for (const list of groups.values()) {
        if (list.length < 2) continue;
        const parts = list.map(o => { o.updateMatrix(); const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(M.copy(o.matrix)); return g; });
        const n = parts.reduce((a, g) => a + g.attributes.position.count, 0);
        const merged = new THREE.BufferGeometry();
        for (const name of ['position', 'normal', 'uv']) {
          const size = name === 'uv' ? 2 : 3, arr = new Float32Array(n * size); let off = 0;
          for (const g of parts) { const at = g.attributes[name]; if (at) arr.set(at.array, off); off += g.attributes.position.count * size; }
          merged.setAttribute(name, new THREE.BufferAttribute(arr, size));
        }
        parts.forEach(g => g.dispose());
        const m = new THREE.Mesh(own(merged), list[0].material); list[0].parent.add(m);
        list.forEach(o => o.parent.remove(o));
      }
    }
    // the core: where shots land and spells hit (the middle reel)
    const core = new THREE.Object3D(); core.position.set(0, 0, 0.3); face.add(core);
    // its own lights, like a titan's: a hemisphere fill, a white key and a rim in its gold
    const hemi = new THREE.HemisphereLight('#e0cfd4', '#0a0604', 0.85), key = new THREE.DirectionalLight('#ffffff', 2.4), rim = new THREE.DirectionalLight(GOLD, 2.6);
    key.position.set(-6, 10, 9); rim.position.set(5, 7, -8);
    root.add(hemi, key, rim);
    const lights = { hemi, hemi0: hemi.intensity, hc: hemi.color.clone() };

    // ---------- coins: one instanced mesh, pooled, with a bounce ----------
    const NC = c.reduce ? 90 : 160;
    const coinGeo = geo(new THREE.CylinderGeometry(0.26, 0.26, 0.055, 14));
    const coinMat = own(new THREE.MeshStandardMaterial({ color: '#f2c14e', metalness: 1, roughness: 0.22, envMap, envMapIntensity: 1.6, emissive: new THREE.Color('#4a3208'), emissiveIntensity: 0.6 }));
    mats.push(coinMat);
    const coins = new THREE.InstancedMesh(coinGeo, coinMat, NC); coins.frustumCulled = false; coins.count = 0;   // only the live coins are drawn, packed at the front
    const coinS = Array.from({ length: NC }, () => ({ on: false, p: new V(), v: new V(), r: new V(), w: new V(), life: 0, max: 3, rest: false, homing: null }));
    let coinI = 0;
    // the coins and the JACKPOT that pops on its defeat live in the world, not on the figure (it gets clipped away)
    const world = new THREE.Group(); world.add(coins);
    const popTex = (() => {
      const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 256; const x = cv.getContext('2d');
      x.font = '900 176px Impact, "Arial Black", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.lineJoin = 'round'; x.lineWidth = 30; x.strokeStyle = '#5a0716'; x.strokeText('JACKPOT', 512, 134);
      x.lineWidth = 12; x.strokeStyle = '#ff3f7a'; x.strokeText('JACKPOT', 512, 134);
      const g = x.createLinearGradient(0, 50, 0, 210); g.addColorStop(0, '#fffbe0'); g.addColorStop(0.5, '#ffd24a'); g.addColorStop(1, '#e08a12');
      x.fillStyle = g; x.fillText('JACKPOT', 512, 134);
      const t = own(new THREE.CanvasTexture(cv)); t.colorSpace = THREE.SRGBColorSpace; return t;
    })();
    const pop = new THREE.Sprite(own(new THREE.SpriteMaterial({ map: popTex, transparent: true, depthWrite: false, depthTest: false, toneMapped: false, opacity: 0 })));
    pop.renderOrder = 10; pop.visible = false; world.add(pop);
    let popT = -1, popAt = 0;
    const o3 = new THREE.Object3D();
    function coin(p, vel, life = 3, homing = null) {
      const k = coinS[coinI = (coinI + 1) % NC];
      k.on = true; k.p.copy(p); k.v.copy(vel); k.r.set(rnd(0, 3), rnd(0, 3), rnd(0, 3)); k.w.set(rnd(-12, 12), rnd(-6, 6), rnd(-12, 12)); k.life = 0; k.max = life; k.rest = false; k.homing = homing;
      return k;
    }
    function spill(p, n, sp = 3, up = 4, life = 3) { for (let i = 0; i < n; i++) coin(p, v1.set(rnd(-1, 1) * sp, rnd(0.4, 1) * up, rnd(0.2, 1) * sp), life * rnd(0.8, 1.2)); }
    function runCoins(dt) {
      let n = 0;
      for (let i = 0; i < NC; i++) {
        const k = coinS[i]; if (!k.on) continue;
        k.life += dt;
        if (k.homing) {   // a sprayed coin flying at you
          const h = k.homing; h.t += dt / h.secs;
          k.p.lerpVectors(h.a, h.b, Math.min(1, h.t)); k.p.y += Math.sin(Math.min(1, h.t) * Math.PI) * h.arc;
          if (h.t >= 1) { k.homing = null; k.v.set(rnd(-2, 2), rnd(2, 4), rnd(-1, 2)); if (h.onHit) h.onHit(k.p); }
        } else if (!k.rest) {
          k.v.y -= 18 * dt; k.p.addScaledVector(k.v, dt);
          if (k.p.y < 0.03) { k.p.y = 0.03; if (Math.abs(k.v.y) < 1.2) { k.rest = true; k.r.set(0, k.r.y, 0); } else { k.v.y = -k.v.y * 0.35; k.v.x *= 0.6; k.v.z *= 0.6; k.w.multiplyScalar(0.5); } }
          k.r.x += k.w.x * dt; k.r.y += k.w.y * dt; k.r.z += k.w.z * dt;
        }
        const fade = k.life > k.max - 0.4 ? Math.max(0, (k.max - k.life) / 0.4) : 1;
        if (k.life >= k.max) { k.on = false; continue; }
        o3.position.copy(k.p); o3.rotation.set(k.r.x, k.r.y, k.r.z); o3.scale.setScalar(fade); o3.updateMatrix(); coins.setMatrixAt(n++, o3.matrix);
      }
      if (n || coins.count) { coins.count = n; coins.instanceMatrix.needsUpdate = true; }
    }

    // ---------- state ----------
    let clock = 0, mode = 'idle', atkId = '', windMs = 1, windK = 0, strikeT = -1, landed = false, hitDone = false;
    let flick = 0, enterT = -1, dieT = -1, sigT = -1, stageN = 1, frac = 1, flinch = 0, jolt = 0, preview = null, jamT = -1, payT = -1, feverT = 0;
    const loose = [];   // pieces knocked off: { m, v, w }
    const flags = {};
    const later = [];
    const after = (s, fn) => later.push({ at: clock + s, fn });
    const P = { bodyRx: 0, bodyRz: 0, bodyY: 0, lever: LEVER_REST, neckY: 0, neckRx: 0, banner: 0, brow: 0, lip: 0, crouch: 0, lunge: 0, tilt: 0, step: 0 };
    const S = { ...P }, SV = {};
    for (const k in P) SV[k] = 0;
    // each pose key follows its target on a spring (its speed, damping): overshoot and settle, never a snap
    const SPR = { bodyRx: [9, 0.5], bodyRz: [8, 0.5], bodyY: [10, 0.6], lever: [14, 0.45], neckY: [9, 0.55], neckRx: [10, 0.45], banner: [10, 0.7], brow: [12, 0.5], lip: [14, 0.5], crouch: [10, 0.6], lunge: [12, 0.6], tilt: [10, 0.5], step: [12, 0.7] };
    let fast = 1;

    // the floor point just in front of it, and the way to you
    // a floor point d in front of it (it turns to face your bot: js/app/rush/brawl.js)
    const front = (d, out) => { root.getWorldPosition(out); out.y = 0.05; out.x += Math.sin(root.rotation.y) * d; out.z += Math.cos(root.rotation.y) * d; return out; };
    const youFloor = out => out.set(you.x, 0.05, you.z);
    const trayWorld = out => { lip.updateWorldMatrix(true, false); return lip.localToWorld(out.set(0, 0.1, 0.5)); };
    const leverBall = out => { ball.updateWorldMatrix(true, false); return ball.getWorldPosition(out); };

    // ---------- the attacks ----------
    function windup(a, ms) {
      if (mode === 'enter') endEnter();
      atkId = ['lever', 'banner', 'tilt'].includes(a) ? a : 'lever';
      windMs = ms; mode = 'wind'; strikeT = -1; hitDone = false; windK = 0;
      sfx(atkId + 'Charge', Math.min(4, ms / 1000));
    }
    function strike(isLanded) {
      if (mode === 'enter') endEnter();
      if (mode !== 'wind' && mode !== 'move') { if (!isLanded) { blockFx(); sfx('clang'); } return; }
      landed = isLanded; mode = 'strike'; strikeT = 0; hitDone = false;
      tfx.teleOff(0);
      if (!landed) { blockFx(); sfx('clang'); }
    }
    function cancel() { if (mode === 'wind') { mode = 'idle'; tfx.teleOff(0); } }
    function blockFx() {
      v2.copy(root.position).sub(you).setY(0).normalize(); v1.copy(you).addScaledVector(v2, 1.2);
      tfx.ring(v1, 0.3, 2.8, 0.5, CYAN, { tilt: Math.PI / 2, y: v1.y, k: 2.6 });
      tfx.burst(v1, 30, { col: CYAN, speed: 9, dir: v2.clone().negate().setY(0.3), spread: 0.9, life: 0.5, size: 0.2 });
      tfx.flash(v1, CYAN, 0.8);
      for (let i = 0; i < 8; i++) coin(v1, v3.set(rnd(-3, 3), rnd(2, 5), rnd(-3, 3)), 1.6);
    }
    function hitYou(k = 1) { if (c.onYou) c.onYou('hit', k); }
    function contact() {
      if (atkId === 'lever') {
        // the reels lock on 777 with a flash, the tray sprays a cone of coins at you
        reels.forEach(r => { r.target = Math.round(r.ang / (TAU / 6)) * (TAU / 6) + TAU * 2; r.word = ''; });
        glint(0.6);
        trayWorld(v1);
        for (let i = 0; i < 26; i++) {
          v2.copy(you).add(v3.set(rnd(-1.2, 1.2), rnd(-0.6, 0.8), rnd(-0.6, 0.6)));
          const h = { a: v1.clone().add(v3.set(rnd(-0.6, 0.6), rnd(-0.1, 0.2), 0)), b: landed ? v2.clone() : v2.clone().lerp(v1, 0.12), t: -i * 0.012, secs: 0.32 + rnd(0, 0.08), arc: rnd(0.3, 1.0), onHit: i === 0 ? (p => { if (landed) { hitYou(1); } }) : null };
          coin(h.a, v3.set(0, 0, 0), 2.2, h);
        }
        tfx.burst(v1, 30, { col: GOLD, speed: 9, dir: v2.copy(you).sub(v1).normalize(), spread: 0.5, life: 0.5 });
        tfx.flash(v1, GOLD, 1.2); J.shake && J.shake(0.55); J.stop && J.stop(70);
        sfx('leverSlam');
      } else if (atkId === 'banner') {
        // the marquee hits the floor in front: a shockwave and a crack of coins running to you
        front(3.6, v1); tfx.ring(v1, 0.4, 7, 0.6, GOLD, { k: 2.4 }); tfx.ring(v1, 0.2, 3, 0.35, WHITE, { k: 1.4 });
        tfx.burst(v1, 30, { kind: 'dust', col: '#a39d94', speed: 5, size: 2, life: 1.3, up: 1.5, radius: 1.2, alpha: 0.6 });
        tfx.scorch && tfx.scorch(v1, 2.6, GOLD); tfx.flash(v1.clone().setY(1.2), GOLD, 1.2);
        spill(v1, 14, 4, 6, 2.2);
        const a = v1.clone();
        for (let i = 1; i <= 6; i++) after(i * 0.045, () => { v2.lerpVectors(a, youFloor(v3), i / 6.5); spill(v2, 3, 2, 5, 1.6); tfx.burst(v2, 6, { col: GOLD, speed: 6, up: 4, life: 0.4 }); tfx.burst(v2, 3, { kind: 'dust', col: '#8a8f96', speed: 2.5, size: 1.3, life: 1 }); });
        if (landed) after(0.3, () => hitYou(1));
        J.shake && J.shake(0.8); J.stop && J.stop(80);
        sfx('bannerSlam');
      } else {
        // the tilt: it skids in tilted over, sparks off its base and a ring at your feet
        front(4.5, v1); tfx.ring(v1, 0.3, 5, 0.5, PINK, { k: 2.4 });
        tfx.burst(v1, 26, { col: '#ffd38a', speed: 8, up: 2, life: 0.4 }); tfx.burst(v1, 14, { kind: 'dust', col: '#8a8f96', speed: 4, size: 1.6, life: 1.1 });
        spill(trayWorld(v2), 10, 3, 4, 2);
        if (landed) after(0.12, () => hitYou(1.1));
        J.shake && J.shake(0.7); J.stop && J.stop(90);
        sfx('tiltSlam');
      }
    }

    // ---------- its own move: the reels stop on words ----------
    let reelMove = null, pullAt = -9;
    function reelsStart(ids, words, due) {
      if (mode === 'enter') endEnter();
      mode = 'move';
      reelMove = { ids, words, t0: clock };
      reels.forEach((r, i) => {
        r.id = ids[i] || ''; r.word = words[i] || ''; r.crossed = false;
        r.m.map.dispose(); r.m.map = reelTex(r.word); r.m.needsUpdate = true;
        r.vel = 0; r.target = null; r.landed = false; r.stopAt = clock + 0.45 + i * 0.35;   // they spin up together and stop one by one
        if (r.word) r.m.color.setScalar(0.95);   // a reel with a word on it is lit up so the word reads
      });
      pullAt = clock; sfx('ratchet', 1); after(0.2, () => sfx('reelSpin'));   // it pulls its own lever to spin
    }
    function reelClear(id) {
      const r = reels.find(x => x.id === id && !x.crossed); if (!r) return;
      r.crossed = true;
      r.cross = clock;
      r.m.emissive.set('#3ee6ff'); r.m.emissiveIntensity = 0.9;
      r.pivot.getWorldPosition(v1); v1.z += 0.5;
      tfx.burst(v1, 22, { col: CYAN, speed: 6, life: 0.45, size: 0.18 }); tfx.flash(v1, CYAN, 0.5);
      sfx('reelStop', 2);
      if (reels.every(x => !x.id || x.crossed)) jam();
    }
    function jam() { jamT = 0; sfx('jam'); }
    function reelsEnd() {
      if (!reelMove) return;
      reelMove = null;
      if (mode === 'move') mode = 'idle';
      reels.forEach(r => { if (r.word) { r.word = ''; r.m.map.dispose(); r.m.map = reelTex(''); r.m.needsUpdate = true; } r.id = ''; r.m.emissive.set('#fff3d8'); r.m.emissiveIntensity = 0.06; r.m.color.setRGB(0.56, 0.53, 0.5); r.cross = null; });
    }
    function payout() {
      // time ran out: the line pays out, the tray opens and blasts coins at you
      payT = 0; glint(0.6); signMat.map = TEX.jackpot;
      trayWorld(v1);
      for (let i = 0; i < 34; i++) {
        v2.copy(you).add(v3.set(rnd(-1.4, 1.4), rnd(-0.7, 0.9), rnd(-0.6, 0.6)));
        coin(v1.clone(), v3.set(0, 0, 0), 2.4, { a: v1.clone().add(v3.set(rnd(-0.8, 0.8), 0, 0)), b: v2.clone(), t: -i * 0.01, secs: 0.38 + rnd(0, 0.1), arc: rnd(0.4, 1.4), onHit: i === 0 ? () => hitYou(1) : null });
      }
      tfx.flash(v1, GOLD, 1.4); J.shake && J.shake(0.5); sfx('payout');
      after(1.4, () => { if (!feverOn()) signMat.map = TEX.won; reelsEnd(); });
    }
    const feverOn = () => stageN >= 3;

    // ---------- the signature: each prize pop-up prints with a flourish ----------
    function sig(kind) { if (mode === 'die') return; sigT = 0; signMat.map = TEX.winner; after(0.9, () => { if (mode !== 'die') signMat.map = feverOn() ? TEX.fever : TEX.won; }); trayWorld(v1); tfx.burst(v1, 10, { col: GOLD, speed: 3, up: 2, life: 0.5 }); sfx('coins', 0.6); }

    // ---------- hits ----------
    let crackLevel = 0;
    function hit(power = 0.3) {
      if (mode === 'die') return;
      flinch = Math.min(1, flinch + 0.25 + power * 0.6);
      flashMat.color.set('#ffd9a0'); flashMat.opacity = Math.max(flashMat.opacity, 0.12 + power * 0.22);
      reels.forEach(r => { if (!r.word) r.vel += rnd(4, 9) * (0.5 + power) * (Math.random() < 0.5 ? -1 : 1); r.kick = 0.18 * (0.4 + power); });
      flick = Math.max(flick, 0.22 + power * 0.25);
      if (power > 0.35) sfx('flicker', power);
      if (Math.random() < 0.35 + power * 0.5) { spill(trayWorld(v1), 1 + Math.round(power * 3), 2, 3, 2.5); sfx('coins', 0.3 + power * 0.4); }
      if (power > 0.6 && crackLevel < 1) crackLevel = Math.max(crackLevel, 0.35);
    }
    function setFrac(f) {
      frac = f;
      // bulbs go dark as its HP drops; each one pops with a spark as it goes
      const want = Math.ceil(NB * clamp(f, 0, 1));
      let lit = bulbAt.filter(b => !b.dead).length;
      while (lit > want) {
        const live = bulbAt.map((b, i) => [b, i]).filter(([b]) => !b.dead);
        const [b, i] = live[Math.floor(Math.random() * live.length)];
        b.dead = true; lit--;
        bulbs.getMatrixAt(i, o3.matrix); v1.setFromMatrixPosition(o3.matrix); marquee.localToWorld(v1);
        if (mode !== 'enter') tfx.burst(v1, 4, { col: '#ffe9b0', speed: 3, life: 0.3, size: 0.12 });
      }
    }

    // ---------- phases ----------
    function blowPanel(i) {
      const p = panels[i]; if (!p || p.off) return;
      p.off = true; guts.visible = true;
      guts.children.forEach(g => { if (g.userData.sx === p.sx) g.visible = true; else if (!panels.find(q => q.sx === g.userData.sx).off) g.visible = false; });
      root.attach(p.m);
      loose.push({ m: p.m, v: new V(p.sx * rnd(5, 7), rnd(5, 7), rnd(1, 3)), w: new V(rnd(-5, 5), rnd(-5, 5), rnd(-5, 5)) });
      p.m.getWorldPosition(v1); tfx.burst(v1, 40, { col: '#ffb347', speed: 9, life: 0.6 }); tfx.flash(v1, '#ff8a3a', 1.2);
      tfx.burst(v1, 14, { kind: 'dust', col: '#7a706a', speed: 3, size: 1.6, life: 1.2 });
      spill(v1, 10, 3, 5, 2.5);
      sfx('panelOff');
    }
    function stage(n) {
      stageN = n;
      if (n === 2) { crackLevel = Math.max(crackLevel, 0.65); blowPanel(0); }
      if (n >= 3) { crackLevel = 1; blowPanel(1); signMat.map = TEX.fever; feverT = 0; }
      flinch = 1; sfx('jackpotOn');
      sigT = 0;
    }

    // ---------- entrance: it powers on during the count ----------
    function enter() { mode = 'enter'; enterT = 0; Object.keys(flags).forEach(k => delete flags[k]); return 2.5; }
    function endEnter() { if (mode === 'enter') { mode = 'idle'; enterT = -1; } }

    // ---------- death ----------
    const plane = new THREE.Plane(new V(0, -1, 0), 1e4);
    let clipOn = false;
    function clipAt(y) { if (!clipOn) { mats.forEach(m => { m.clippingPlanes = [plane]; m.needsUpdate = true; }); clipOn = true; } plane.normal.set(0, -1, 0); plane.constant = y; }
    function die() { mode = 'die'; dieT = 0; tfx.teleOff(0); signMat.map = TEX.tilt; sfx('jackpotTilt'); flags.die = {}; return 2.9; }

    // ---------- every frame ----------
    const tgt = {};
    function anim(t, dt, s, rdt = dt) {
      clock += dt;
      for (let i = later.length - 1; i >= 0; i--) if (clock >= later[i].at) { const f = later[i].fn; later.splice(i, 1); f(); }
      for (const k in P) tgt[k] = 0;
      tgt.lever = LEVER_REST;
      let reelSpin = 0;                       // extra spin of all reels (rad/s)
      let chase = 6, bulbRed = 0, bulbBright = 1, strobe = 0;
      const lifeK = mode === 'idle' && sigT < 0 ? 1 : 0.4;
      // idle: it breathes on its legs, shifts its weight, the brow lifts and settles, the lever sways
      const sway = Math.sin(t * 0.9), shift = Math.sin(t * 0.55);
      tgt.bodyY = 0.05 * Math.sin(t * 1.7) * lifeK;
      tgt.bodyRz = 0.035 * shift * lifeK; tgt.bodyRx = 0.02 * sway * lifeK;
      tgt.crouch = 0.08 * (0.5 + 0.5 * Math.sin(t * 1.7)) * lifeK;
      tgt.step = shift * 0.12 * lifeK;
      tgt.brow = 0.08 * Math.sin(t * 0.7) * lifeK;
      tgt.lever = LEVER_REST + 0.06 * Math.sin(t * 1.3 + 1) * lifeK;
      fast = 1;

      if (preview) { applyPreview(preview); }
      else if (mode === 'enter') stepEnter(rdt);
      else if (mode === 'die') stepDie(dt);
      else {
        if (mode === 'wind') {
          windK = s.wind;
          const k = windK, wk = 1 - Math.pow(1 - clamp(k, 0, 1), 2.2), dip = Math.sin(Math.PI * clamp(k / 0.12, 0, 1)) * (1 - smooth(k / 0.18));
          tgt.brow = -0.32 * wk;          // a scowl
          if (atkId === 'lever') {
            // the lever ratchets down toward you in steps, the reels whirl faster, it leans into the pull
            const steps = Math.floor(wk * 7) / 7 + smooth((wk * 7) % 1 * 3) / 7 * 0;
            tgt.lever = LEVER_REST - 0.2 * dip + LEVER_PULL * (Math.floor(wk * 8) / 8 + 0.125 * smooth(((wk * 8) % 1) * 2.5));
            tgt.bodyRx = 0.06 * wk; tgt.bodyRz = -0.1 * wk; tgt.crouch = 0.25 * wk;
            reelSpin = 4 + 22 * wk; chase = 6 + 30 * wk; bulbRed = wk;
            if (Math.floor(wk * 8) !== flags.ratchet) { flags.ratchet = Math.floor(wk * 8); if (k > 0.05) sfx('ratchet', 0.4 + 0.6 * wk); }
            tele('fan', k, { angle: 0.75 });
          } else if (atkId === 'banner') {
            // the marquee climbs on its neck and leans back, the banner shakes loose under it
            tgt.neckY = 2.2 * wk - 0.3 * dip; tgt.neckRx = -0.55 * wk; tgt.banner = 0.35 * wk; tgt.bodyRx = -0.1 * wk; tgt.crouch = 0.15 * wk;
            chase = 10 + 20 * wk; bulbRed = wk; strobe = k > 0.75 ? (k - 0.75) * 4 : 0;
            tele('lane', k, { width: 2.2 });
          } else {
            // it rocks back on its legs and crouches, coiled to charge
            tgt.bodyRx = -0.32 * wk + 0.1 * dip; tgt.crouch = 0.9 * wk; tgt.lunge = -0.9 * wk;
            chase = 4 + 26 * wk; bulbRed = wk;
            if (k > 0.5 && !flags.tiltSign) { flags.tiltSign = true; signMat.map = TEX.tilt; }
            tele('lane', k, { width: 3.2 });
          }
          if (k > 0.8) { const tr = (k - 0.8) * 5; tgt.bodyRz += Math.sin(t * 53) * 0.02 * tr; tgt.lever += Math.sin(t * 61) * 0.04 * tr; }
          charge(windK);
        }
        if (mode === 'strike') {
          strikeT += dt;
          const tS = strikeT, into = landed ? ease(tS / 0.13) : ease(tS / 0.13) * 0.55;
          const back = 1 - smoother((tS - (landed ? 0.45 : 0.2)) / 0.9);
          fast = tS < 0.2 ? 2.4 : 1.2;
          tgt.brow = -0.32 * back;
          if (atkId === 'lever') { tgt.lever = LEVER_REST + (LEVER_PULL * (1 - into) - 0.75 * into) * back; tgt.bodyRx = 0.22 * into * back; tgt.lip = 0.9 * into * back; tgt.lunge = 0.6 * into * back; reelSpin = 30 * (1 - into); }
          else if (atkId === 'banner') { tgt.neckY = (2.2 - 2.0 * into) * back; tgt.neckRx = (-0.55 + 2.25 * into) * back; tgt.banner = (0.35 + 0.65 * into) * back; tgt.bodyRx = 0.32 * into * back; tgt.crouch = 0.35 * into * back; }
          else { tgt.bodyRx = (-0.32 + 0.82 * into) * back; tgt.crouch = 0.4 * back; tgt.lunge = (-0.9 + 3.4 * into) * back; tgt.tilt = 0.28 * into * back; }
          bulbRed = back;
          if (tS >= 0.13 && !hitDone) { hitDone = true; contact(); }
          if (tS > 1.5) { mode = 'idle'; flags.tiltSign = false; signMat.map = feverOn() ? TEX.fever : TEX.won; }
        }
        if (mode === 'move' || reelMove) {
          // the reels spin up together and stop one by one; the brow lifts, delighted with itself
          tgt.brow = 0.18; chase = 22;
          const pu = clock - pullAt; if (pu < 0.7) tgt.lever = LEVER_REST + LEVER_PULL * env(pu, 0, 0.12, 0.6);
          reels.forEach(r => { if (r.target == null && !r.landed && clock >= r.stopAt && r.word) { r.landed = true; r.target = Math.ceil(r.ang / TAU + 1) * TAU; sfx('reelStop', 1); } });
        }
        if (jamT >= 0) {
          // all three typed: the reels jam and judder, it staggers, smoke from the window
          jamT += dt; const k = env(jamT, 0, 0.12, 1.4);
          tgt.bodyRx = -0.22 * k; tgt.bodyRz = 0.12 * k * Math.sin(jamT * 20); tgt.crouch = 0.35 * k; tgt.brow = 0.35 * k;
          reels.forEach((r, i) => { r.ang += Math.sin(clock * 40 + i) * 0.04 * k; });
          if (Math.random() < 0.5 * k) { core.getWorldPosition(v1); v1.y += 0.6; tfx.burst(v1, 1, { kind: 'steam', col: '#8d8780', speed: 1.2, size: 1.2, life: 1.1, up: 1, alpha: 0.35 }); }
          if (Math.random() < 0.25 * k) { core.getWorldPosition(v1); tfx.burst(v1, 4, { col: '#ffd38a', speed: 5, life: 0.3, size: 0.12 }); }
          if (jamT > 1.6) jamT = -1;
        }
        if (payT >= 0) { payT += dt; tgt.lip = env(payT, 0, 0.1, 1.0) * 1.1; tgt.brow = 0.4; chase = 40; strobe = 0.6; if (payT > 1.2) payT = -1; }
        if (sigT >= 0) { sigT += dt; const k = env(sigT, 0, 0.12, 0.7); tgt.neckY += 0.35 * k; tgt.lip += 0.4 * k; tgt.brow += 0.25 * k; chase = Math.max(chase, 30 * k); if (sigT > 0.8) sigT = -1; }
        // stunned: the brow up, the reels idling slow, dazed
        if (s.stun) { tgt.brow = 0.38; tgt.bodyRz += 0.06 * Math.sin(t * 2.2); tgt.crouch += 0.2; }
        // jackpot fever: the marquee strobes, the reels never stop, gold sparks off it
        if (feverOn()) { feverT += dt; reelSpin = Math.max(reelSpin, 9); strobe = Math.max(strobe, 0.5); chase = Math.max(chase, 26); if (Math.random() < 0.3) { core.getWorldPosition(v1); v1.add(v2.set(rnd(-2.3, 2.3), rnd(-1.5, 3), rnd(-0.5, 1))); tfx.burst(v1, 1, { col: GOLD, speed: 2, life: 0.5, size: 0.14, grav: -2 }); } }
        if (stageN >= 2 && Math.random() < (stageN >= 3 ? 0.18 : 0.08)) {   // the hole where a panel came off sparks
          const p = panels.find(q => q.off); if (p) { body.localToWorld(v1.set(p.sx * 2.05, rnd(1.4, 4.2), rnd(-0.8, 0.8))); tfx.burst(v1, 3, { col: '#ffd38a', speed: 4, life: 0.35, size: 0.12, dir: v2.set(p.sx, 0.4, 0), spread: 0.7 }); }
        }
      }
      // a hit jolts it back on its legs; the scene's reel and jolt add to it
      flinch = Math.max(0, flinch - dt * 3);
      const reel = Math.max(s.reel || 0, s.stun ? 0.3 : 0);
      tgt.bodyRx -= 0.12 * flinch + 0.18 * reel; tgt.crouch += 0.25 * flinch;
      // locomotion: the arena sways it about; it shuffles its feet in time with how fast it goes
      // RushBrawl walks it round the arena: the speed sets the stride, the sideways part rolls the body
      const vxw = (root.position.x - (flags.lx ?? root.position.x)) / Math.max(1e-3, dt), vzw = (root.position.z - (flags.lz ?? root.position.z)) / Math.max(1e-3, dt);
      flags.lx = root.position.x; flags.lz = root.position.z;
      const air = root.position.y > 0.05, spd = air ? 0 : Math.min(6, Math.hypot(vxw, vzw));
      const vx = air ? 0 : clamp(vxw * Math.cos(root.rotation.y) - vzw * Math.sin(root.rotation.y), -6, 6);
      flags.walk = (flags.walk || 0) + spd * dt * 2.2;
      const stepK = clamp(spd / 0.8, 0, 1);
      tgt.bodyRz -= clamp(vx * 0.05, -0.08, 0.08);
      // springs
      for (const k in P) {
        const [w0, z] = SPR[k], w = w0 * (k === 'lever' || k === 'neckRx' || k === 'lunge' || k === 'tilt' || k === 'lip' ? fast : 1);
        const n = Math.max(1, Math.ceil(dt * w / 0.2)), h = dt / n;
        for (let i = 0; i < n; i++) { SV[k] += (w * w * (tgt[k] - S[k]) - 2 * z * w * SV[k]) * h; S[k] += SV[k] * h; }
      }
      if (dt === 0) for (const k in P) S[k] = tgt[k];
      // pose
      const crouch = clamp(S.crouch, 0, 1.2);
      // it sits back into a crouch (hips behind the feet), so the shins stay steep and the ankles in range
      const sit = 0.15 + 0.6 * crouch;
      body.position.y = HIP - 0.55 * crouch + S.bodyY; body.position.z = -sit;
      body.rotation.set(S.bodyRx, 0, S.bodyRz);
      // the tilt charge pivots on its toes, so it rocks up onto them instead of driving them into the floor
      mover.position.z = S.lunge; mover.rotation.x = S.tilt; mover.position.y = 1.25 * Math.sin(Math.max(0, S.tilt));
      for (const k of ['L', 'R']) {
        const L = legs[k], ph = flags.walk * Math.PI + (k === 'L' ? 0 : Math.PI);
        const lift = Math.max(0, Math.sin(ph)) * 0.35 * stepK;
        // the hip drops with the body: fold the knee so the foot stays on the floor (or lifts for a step)
        const hipY = HIP - 0.55 * crouch + S.bodyY, a1 = 1.15, a2 = 1.0, drop = Math.max(0.3, hipY - ANKLE - lift);
        const Lr = clamp(Math.hypot(drop, sit), 0.9, a1 + a2 - 1e-3), phi = Math.atan2(sit, drop);
        const knee = Math.PI - Math.acos(clamp((a1 * a1 + a2 * a2 - Lr * Lr) / (2 * a1 * a2), -1, 1));
        const al = Math.acos(clamp((a1 * a1 + Lr * Lr - a2 * a2) / (2 * a1 * Lr), -1, 1));
        L.hip.position.y = hipY; L.hip.position.z = 0.1 - sit;
        L.hip.rotation.set(-(phi + al) + (k === 'L' ? 1 : -1) * S.step * 0.3 - S.tilt, 0, -L.sx * (0.06 + S.bodyRz * 0.5));
        L.knee.rotation.x = knee;
        L.ankle.rotation.x = -(L.hip.rotation.x + knee);
        L.ankle.rotation.z = -L.hip.rotation.z;
      }
      arm.rotation.x = S.lever;
      neck.position.y = 5.15 + S.neckY; neck.rotation.x = S.neckRx; neckRod.scale.y = 1 + S.neckY * 0.9; neckRod.position.y = 0.1 - S.neckY * 0.45;
      banner.scale.y = Math.max(0.001, S.banner);
      browL.rotation.z = -S.brow; browR.rotation.z = S.brow; browL.position.y = browR.position.y = 0.06 * S.brow;
      lip.rotation.x = 0.55 * clamp(S.lip, 0, 1.4);
      // reels: idle rolls now and then (one reel at a time, like eyes looking about), spins and stops
      reels.forEach((r, i) => {
        if (r.target != null) {
          const d = r.target - r.ang; r.vel = d * 14; if (Math.abs(d) < 0.01) { r.ang = r.target % TAU; r.target = null; r.vel = 0; if (r.word) r.kick = 0.1; }   // a word lands with a clunk
        } else if ((reelSpin > 0 && !r.word) || (r.word && clock < r.stopAt)) { r.vel += ((r.word && clock < r.stopAt ? 26 : reelSpin) - r.vel) * Math.min(1, dt * 6); }
        else {
          r.vel *= Math.max(0, 1 - dt * 3);
          if (mode === 'idle' && clock > r.idleNext && !r.word) { r.target = Math.ceil(r.ang / (TAU / 6) + 1 + Math.floor(rnd(0, 3))) * (TAU / 6); r.idleNext = clock + rnd(1.6, 4); }
        }
        r.ang += r.vel * dt;
        r.r.rotation.set(0, 0, Math.PI / 2); r.r.rotateY(-(r.ang + CELL0));
        if (r.kick) { r.kick = Math.max(0, r.kick - dt * 0.9); r.pivot.position.y = Math.sin(clock * 75 + i * 2) * r.kick * 0.5; r.pivot.rotation.z = Math.sin(clock * 61 + i) * r.kick * 0.25; }
        if (r.cross != null) { const k = 1 - clamp((clock - r.cross) / 0.6, 0, 1); r.m.emissiveIntensity = 0.12 + 0.5 * k; }
      });
      // light: chase bulbs, strips, the sign's strobe, the glass flash, the cracks
      const tt = clock * chase;
      const cb = new THREE.Color();
      for (let i = 0; i < NB; i++) {
        const b = bulbAt[i];
        let k = b.dead || (mode === 'enter' && b.entering) ? 0.06 : ((Math.floor(tt) + i) % 3 === 0 ? 1 : 0.32) * bulbBright;
        if (flick > 0 && !b.dead && ((i * 7 + Math.floor(clock * 30)) % 3 === 0)) k = 0.05;
        if (strobe && !b.dead) k *= Math.sin(clock * 30 + i) > 0 ? 1.4 : 0.4;
        if (feverOn() && !b.dead) cb.setHSL((clock * 0.6 + i / NB) % 1, 1, 0.6).multiplyScalar(k * 2.2);
        else cb.set(bulbRed > 0.3 ? '#ff4d5e' : '#fff2b0').lerp(new THREE.Color('#ff4d5e'), bulbRed).multiplyScalar(k * 2.4);
        bulbs.setColorAt(i, cb);
      }
      bulbs.instanceColor.needsUpdate = true;
      for (let i = 0; i < STRIPS * 2; i++) { const k = i % STRIPS, on = ((Math.floor(tt * 0.7) - k) % STRIPS + STRIPS) % STRIPS < 3; cb.set(bulbRed > 0.3 ? '#ff4d5e' : feverOn() ? '#ffffff' : GOLD).multiplyScalar(on ? 2.4 : 0.5); strips.setColorAt(i, cb); }
      strips.instanceColor.needsUpdate = true;
      let sk = (mode === 'die' ? (Math.sin(clock * 22) > 0 ? 2.2 : 0.4) : 1.5 + (strobe ? Math.sin(clock * 26) * 0.6 * strobe : 0)) * (mode === 'enter' && !flags.signOn ? 0.05 : 1);
      // a hit makes the marquee stutter: the sign drops out and comes back a few times
      if (flick > 0) { flick = Math.max(0, flick - dt); if (Math.sin(clock * 47) + Math.sin(clock * 83) > 0.2) sk *= 0.06; }
      signMat.color.setScalar(Math.max(0.05, sk));
      flashMat.opacity = Math.max(0, flashMat.opacity - dt * 4);
      crackMat.opacity += (crackLevel * 0.85 - crackMat.opacity) * Math.min(1, dt * 8);
      slotGlow.color.set('#ffcf5a').multiplyScalar(1.2 + 0.6 * Math.sin(clock * 3) + (payT >= 0 ? 2 : 0));
      payMat.opacity = reelMove ? (Math.sin(clock * 12) > 0 ? 1 : 0.45) : 0.22;
      ballMat.emissiveIntensity = 0.25 + (mode === 'wind' && atkId === 'lever' ? 1.6 * windK : 0);
      runCoins(dt);
      if (popT >= 0) {
        // JACKPOT pops: overshoots to size, hangs and drifts up, then fades
        // on the wall clock: the page pauses the scene for the breather, and the pop must be gone by then
        popT = (performance.now() - popAt) / 1000; const u = popT, s0 = u < 0.28 ? 1.25 * ease(u / 0.28) : 1.25 - 0.25 * smooth((u - 0.28) / 0.25);
        pop.scale.set(6.4 * s0, 1.6 * s0, 1); pop.position.y += rdt * 0.35;
        pop.material.opacity = u < 0.9 ? 1 : Math.max(0, 1 - (u - 0.9) / 0.3);   // gone before the breather comes up
        pop.material.rotation = Math.sin(u * 9) * 0.06 * (1 - smooth(u / 0.8));
        if (u > 1.25) { popT = -1; pop.visible = false; }
      }
      // knocked-off pieces bounce, settle, then sink through the floor so they never litter the camera's way
      for (const l of loose) {
        if (!l.m.visible) continue;
        l.t = (l.t || 0) + dt;
        if (l.t > 2.2) { l.m.position.y -= dt * 1.6; if (l.t > 3.4) l.m.visible = false; continue; }
        l.v.y -= 20 * dt; l.m.position.addScaledVector(l.v, dt); if (l.m.position.y < 0.3) { l.m.position.y = 0.3; l.v.y = Math.abs(l.v.y) * 0.3; l.v.x *= 0.6; l.v.z *= 0.6; l.w.multiplyScalar(0.5); } l.m.rotation.x += l.w.x * dt; l.m.rotation.y += l.w.y * dt; l.m.rotation.z += l.w.z * dt;
      }
    }
    function tele(shape, k, o) {
      front(1.4, v1); youFloor(v2);
      if (shape === 'fan') tfx.tele(0, 'fan', v1, v2.set(v2.x, v2.y, v2.z + 1.2), k, RED, o);
      else tfx.tele(0, 'lane', v1, v2, k, RED, o);
    }
    function charge(k) {
      // sparks drawn in to the lever ball (the pull), the marquee (the slam) or the feet (the charge)
      if (atkId === 'lever') leverBall(v1); else if (atkId === 'banner') { marquee.updateWorldMatrix(true, false); marquee.getWorldPosition(v1); } else front(0.6, v1).setY(0.6);
      if (Math.random() < 0.3 + k * 0.7) { v3.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize().multiplyScalar(1.6 + k); v4.copy(v1).add(v3); v3.negate().multiplyScalar(2.2); tfx.burst(v4, 1, { col: k > 0.75 ? WHITE : GOLD, speed: 3, dir: v3, spread: 0.05, life: 0.4, grav: 0, drag: 0, size: 0.16 + k * 0.1 }); }
    }

    function stepEnter(rdt) {
      enterT += Math.min(0.1, rdt);
      const e = enterT;
      // it stands up out of a crouch as it powers on, the bulbs come on from the bottom, the lever yanks and the reels stop on 777
      tgt.crouch = 1.0 * (1 - smooth((e - 0.6) / 0.9)); tgt.brow = e > 1.9 ? 0.3 * env(e, 1.9, 2.1, 2.5) : -0.1;
      flags.signOn = e > 0.9 && (e > 1.25 || Math.sin(e * 40) > 0);
      if (e > 1.35 && !flags.yank) { flags.yank = true; sfx('ratchet', 1); sfx('reelSpin'); }
      if (e > 1.35 && e < 1.6) tgt.lever = LEVER_REST + LEVER_PULL;
      if (e > 1.55 && !flags.yank2) { flags.yank2 = true; reels.forEach(r => { r.vel = 30; r.target = null; }); }
      if (e > 1.55 && e < 2.0) reels.forEach(r => { r.vel = 30; });
      if (e > 2.0 && !flags.stop) { flags.stop = true; reels.forEach((r, i) => { r.target = (Math.ceil(r.ang / TAU) + 1) * TAU; }); glint(0.6); spill(trayWorld(v1), 12, 2.5, 4, 2.5); tfx.flash(v1, GOLD, 1); sfx('jackpotOn'); }
      if (e >= 2.5) { mode = 'idle'; enterT = -1; flags.signOn = true; }
      // bulbs come on bottom to top
      const on = clamp((e - 0.5) / 0.7, 0, 1);
      bulbAt.forEach((b, i) => { b.entering = (b.y + 0.6) / 1.2 > on; });
    }
    function stepDie(dt) {
      // the whole fall in about 1.9 s of fight time (the kill runs in slow motion and the breather comes up at 3.4 s)
      dieT += dt; const e = dieT / 0.62, D = flags.die;
      // 0 to 0.7: TILT, the reels spin wild, it shudders; 0.6 to 1.6: the legs give, it tips forward and to its left
      tgt.brow = -0.4; tgt.lever = LEVER_REST + Math.sin(e * 30) * 0.3 * (1 - smooth(e / 0.8));
      tgt.bodyRz = 0.05 * Math.sin(e * 41) * (1 - smooth(e / 0.7)) - 0.42 * smooth((e - 0.6) / 0.9);
      tgt.bodyRx = 0.38 * smooth((e - 0.6) / 0.9); tgt.crouch = 1.15 * smooth((e - 0.5) / 0.9); tgt.lip = 1.2 * smooth((e - 1.2) / 0.3);
      reels.forEach((r, i) => { r.vel = 40 * (1 - smooth((e - 1.6) / 0.4)) + i; r.target = null; });
      if (Math.random() < 0.6 && e < 2) { core.getWorldPosition(v1); v1.add(v2.set(rnd(-2, 2), rnd(-1.5, 2.5), rnd(0, 1))); tfx.burst(v1, 3, { col: Math.random() < 0.5 ? GOLD : WHITE, speed: 6, life: 0.45, size: 0.15 }); }
      if (e > 0.85 && !D.lever) { D.lever = true; lever.getWorldPosition(v1); root.attach(lever); loose.push({ m: lever, v: new V(rnd(3, 5), rnd(4, 6), rnd(1, 3)), w: new V(rnd(-6, 6), rnd(-6, 6), rnd(-6, 6)) }); tfx.burst(v1, 24, { col: '#ffd38a', speed: 7, life: 0.5 }); sfx('panelOff'); }
      if (e > 1.2 && !D.glass) { D.glass = true; crackLevel = 1; core.getWorldPosition(v1); tfx.debris(v1, 14, { col: '#cfe8ff', speed: 6, up: 3, size: 0.22, life: 1.2 }); glass.visible = false; sfx('glassBreak'); }
      if (e > 1.3 && e < 2.3 && Math.random() < 0.9) { trayWorld(v1); for (let i = 0; i < 3; i++) coin(v1, v2.set(rnd(-3, 3), rnd(4, 8), rnd(1, 4)), 3.2); }
      if (e > 1.35 && !D.knees) { D.knees = true; front(1.5, v1); tfx.burst(v1, 16, { kind: 'dust', col: '#8a8f96', speed: 4, size: 1.8, life: 1.3 }); J.shake && J.shake(0.7); sfx('quake'); }
      if (e > 2.0 && !D.boom) {
        D.boom = true; core.getWorldPosition(v1);
        tfx.flash(v1, GOLD, 2); tfx.ring(v3.copy(v1).setY(0.06), 0.5, 16, 1.0, GOLD, { k: 2.4 }); tfx.ring(v1, 0.3, 9, 0.6, WHITE, { tilt: Math.PI / 2, y: v1.y, k: 1.6 });
        tfx.burst(v1, 80, { col: GOLD, speed: 14, life: 0.9, size: 0.22, up: 2 }); tfx.burst(v1, 40, { col: WHITE, speed: 10, life: 0.5, size: 0.2 });
        for (let i = 0; i < 70; i++) coin(v1, v2.set(rnd(-1, 1), rnd(0.2, 1.2), rnd(-1, 1)).normalize().multiplyScalar(rnd(5, 13)), rnd(2.5, 4));
        tfx.burst(v1, 18, { kind: 'dust', col: '#80858c', speed: 5, size: 2.2, life: 1.6 });
        neck.getWorldPosition(v2); root.attach(neck); loose.push({ m: neck, v: new V(rnd(-2, 2), 6, rnd(2, 4)), w: new V(rnd(-3, 3), rnd(-2, 2), rnd(-3, 3)) });
        J.shake && J.shake(1.1); J.glitch && J.glitch(0.6, 0.4); J.stop && J.stop(110); sfx('titanBoom'); sfx('payout');
      }
      if (e > 2.05) { const k = smooth((e - 2.05) / 0.8); clipAt(8.5 * (1 - k) - 0.4); }
      if (e > 2.0 && !D.pop) { D.pop = true; popT = 0; popAt = performance.now(); core.getWorldPosition(pop.position); pop.position.y = Math.max(3.2, pop.position.y + 0.6); pop.visible = true; }
    }

    // review poses for stills: [name, u] pairs (tests and the pose sheet)
    function applyPreview(list) {
      for (const [name, u] of list) {
        const w = clamp(u, 0, 1);
        if (name === 'leverWind') { tgt.lever = LEVER_REST + LEVER_PULL * w; tgt.bodyRx = 0.06 * w; tgt.bodyRz = -0.1 * w; tgt.crouch = 0.25 * w; tgt.brow = -0.32 * w; }
        if (name === 'leverStrike') { tgt.lever = LEVER_REST - 0.75 * w; tgt.bodyRx = 0.22 * w; tgt.lip = 0.9 * w; tgt.lunge = 0.6 * w; tgt.brow = -0.32; }
        if (name === 'bannerWind') { tgt.neckY = 2.2 * w; tgt.neckRx = -0.55 * w; tgt.banner = 0.35 * w; tgt.bodyRx = -0.1 * w; tgt.crouch = 0.15 * w; tgt.brow = -0.32 * w; }
        if (name === 'bannerStrike') { tgt.neckY = 2.2 - 2.0 * w; tgt.neckRx = -0.55 + 2.25 * w; tgt.banner = 0.35 + 0.65 * w; tgt.bodyRx = 0.32 * w; tgt.crouch = 0.35 * w; tgt.brow = -0.32; }
        if (name === 'tiltWind') { tgt.bodyRx = -0.32 * w; tgt.crouch = 0.9 * w; tgt.lunge = -0.9 * w; tgt.brow = -0.32 * w; }
        if (name === 'tiltStrike') { tgt.bodyRx = -0.32 + 0.82 * w; tgt.crouch = 0.4; tgt.lunge = -0.9 + 3.4 * w; tgt.tilt = 0.28 * w; tgt.brow = -0.32; }
        if (name === 'hit') { tgt.bodyRx = -0.3 * w; tgt.crouch = 0.35 * w; tgt.brow = 0.3 * w; }
        if (name === 'jam') { tgt.bodyRx = -0.22 * w; tgt.crouch = 0.35 * w; tgt.brow = 0.35 * w; }
        if (name === 'sig') { tgt.neckY = 0.35 * w; tgt.lip = 0.4 * w; tgt.brow = 0.25 * w; }
        if (name === 'payout') { tgt.lip = 1.1 * w; tgt.brow = 0.4 * w; }
        if (name === 'fall') { tgt.bodyRz = -0.42 * w; tgt.bodyRx = 0.38 * w; tgt.crouch = 1.15 * w; tgt.lip = 1.2 * w; tgt.brow = -0.4; }
      }
    }

    const occA = { c: new V(), r: 2.8 }, occB = { c: new V(), r: 2.2 }, occL = [occA, occB];
    const T = {
      id: 'jackpot', anim, windup, strike, cancel, sig, stage, enter, die, hit,
      // a quick jab between attacks (RushBrawl): the pop-up gesture without the pop-up
      swipe() { if (mode === 'idle') sigT = 0; },
      mode: () => mode, attack: () => atkId,
      // the cabinet and the marquee as two spheres the camera keeps out of
      occ() { body.updateWorldMatrix(true, false); body.localToWorld(occA.c.set(0, 2.7, 0)); neck.updateWorldMatrix(true, false); neck.localToWorld(occB.c.set(0, 1.0, 0.1)); const k = root.scale.y; occA.r = 3.3 * k; occB.r = 2.6 * k; return occL; },
      reelInfo: () => reels.map(r => ({ ang: +r.ang.toFixed(2), target: r.target, vel: +r.vel.toFixed(1), word: r.word, stopAt: r.stopAt, clock })),
      preview(list) { preview = list || null; },
      reels: reelsStart, reelClear, reelsEnd, payout, frac: setFrac,
      // tests: break it down to a phase look at once (crack, panels, fever)
      look(n) { stage(n); flinch = 0; sigT = -1; },
      words(ws) { reels.forEach((r, i) => { r.word = ws[i] || ''; r.m.map.dispose(); r.m.map = reelTex(r.word); r.m.needsUpdate = true; r.ang = 0; r.target = null; r.vel = 0; r.stopAt = 0; r.landed = true; }); },
      dispose() {
        if (clipOn) mats.forEach(m => { m.clippingPlanes = null; });
        for (const l of loose) if (l.m.parent) l.m.parent.remove(l.m);
        if (world.parent) world.parent.remove(world);
        reels.forEach(r => r.m.map && r.m.map.dispose());
        keep.forEach(x => x.dispose && x.dispose());
      },
    };
    // the coins live in world space, so add them next to the figure once it's placed
    T.coins = world;
    return { root, core, lights, T, height: 7.8 };
  }
  return { create };
})();
