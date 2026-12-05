// The Compiler (sb-scene.js mounts it): a mainframe of a monitor that writes code at Art, in a hall of
// build pillars. The page lays the code lines over its screen (screenRect in sb-scene.js), so nothing
// of the model ever sits on the screen, and no attack flies across it: they all come round the sides.
//   the head     a CPU housing on top with a heatsink, heat pipes into the racks and a tracking eye;
//                for a segfault (phase 2 on) the eye charges and its beam jumps over two pointer
//                screens that leave the orbit, down the side of the tower to Art
//   the arms     two industrial arms on hydraulic pistons that type on floating keyboards; for a stack
//                overflow each hand holds up a column of memory blocks the screen pushes onto it, the
//                columns sway as they overflow, and the arms hurl them round both sides at Art; for a
//                compile one slams the enter key and the screen's chin fires a red bolt
//   the racks    server towers at its shoulders with drive bays, fans and code screens; in phase 3
//                their hatches open and fork bomb drones fly out and round at Art
// Idle life: the eye tracks Art with small glances away, the arms type in bursts, the fans spin, data
// runs down the cables, code scrolls on every small screen and the satellites orbit.
// Each phase changes the look: phase 2 opens the vents on the head and spins everything faster,
// phase 3 runs the heatsink and pipes hot, steam leaks from the vents and the rack hatches stay open.
// A phase break is a kernel panic and a reboot. The kill, in the 2 seconds before the result card: it
// glitches, the glass cracks, the eye bursts, the arms and satellites drop, panels blow off, the screen
// shatters, the core under the heatsink blows and the tower sinks.
// It brings its own broadcast shots (boot, crash, teardown) in place of the stock intro, phase and kill.
// Arms are solved with two-bone IK and a pole behind the elbow, so the elbows always bend forward.
window.SuperModels = window.SuperModels || {};
SuperModels.compiler = function (THREE, K, ctx) {
  const V = THREE.Vector3;
  const { C, clamp, rnd } = K;
  const ease = x => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
  const easeIn = x => Math.pow(clamp(x, 0, 1), 2.2);
  const smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  const pulse = (x, a, b) => smooth((x - a) / Math.max(1e-3, b - a));   // 0 before a, 1 after b
  const hump = x => Math.sin(clamp(x, 0, 1) * Math.PI);
  const art = ctx.artPos;
  const G = K.geo;
  const sfx = (n, a) => ctx.sfx(n, a);
  const group = new THREE.Group(), props = new THREE.Group();
  const T = { x: 0, y: 10, z: -7, w: 23, h: 12.5 };   // the screen, as sb-scene.js knows it
  const RED = C('#ff4d5e'), WHITE = C('#ffffff');
  const v1 = new V(), v2 = new V(), v3 = new V(), v4 = new V(), v5 = new V(), v6 = new V();
  const tmpO = new THREE.Object3D(), qInv = new THREE.Quaternion(), col = new THREE.Color();

  // ---------- materials (shared by every part) ----------
  // (5 Dec 2026, Gid: "compiler needs better look designs") the same pale steel as the Leviathan and the Hydra over dark
  // inner parts, with light lines along its edges, a helm round the eye, crown spires and shoulder guards, so it reads
  // as a machine with a face and shoulders instead of a dark wall
  const frameMat = K.armor({ env: 0.6, color: '#8494a2', seam: '#3ee6ff', seamK: 0.7, rim: '#ffffff', rimK: 0.45, metal: 0.45, rough: 0.3, scale: 0.6, density: 0.3 });
  const trimMat = K.own(new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, fog: false }));
  const darkMat = K.armor({ color: '#14181c', seam: '#3ee6ff', seamK: 0.5, rimK: 0.2, metal: 0.6, rough: 0.5, scale: 0.9, density: 0.25 });
  const armMat = K.armor({ env: 0.6, color: '#8f9dab', seam: '#3ee6ff', seamK: 0.7, rim: '#ffffff', rimK: 0.45, metal: 0.45, rough: 0.28, scale: 1.0, density: 0.3 });
  let pipesMesh = null, sinkFins = null;
  const pipeMat = K.armor({ color: '#6b4428', seam: '#ff9a4d', seamK: 0.25, rim: '#ffb070', rimK: 0.25, metal: 0.95, rough: 0.28, scale: 2.2, density: 0.15 });
  const ledMat = K.glow('#3ee6ff', 1.8);
  const redMat = K.glow('#ff4d5e', 2.6);
  const keyMat = K.glow('#3ee6ff', 1.1);
  const ventMat = K.glow('#3ee6ff', 1.2);
  const fanMat = K.glow('#3ee6ff', 0.9);

  // code text for every small screen and memory block: one canvas, scrolled per instance in the shader
  const codeCv = document.createElement('canvas'); codeCv.width = 256; codeCv.height = 512;
  {
    const c = codeCv.getContext('2d'); c.fillStyle = '#000'; c.fillRect(0, 0, 256, 512); c.font = '15px monospace';
    const tok = ['let', 'const', 'if', 'for', 'ret', 'push(', 'pop()', '{', '}', '=>', '0x7f', 'null', 'sock', 'buf[i]', '&&', '++', 'io.', 'jmp', 'mov', 'emit', '//', 'heap', 'ptr', 'ok'];
    for (let y = 14; y < 512; y += 17) {
      let x = 4 + (Math.floor(K.srnd(0, 4)) * 12);
      while (x < 240 && K.srnd() < 0.86) { const w = tok[Math.floor(K.srnd(0, tok.length))]; c.fillStyle = `rgba(255,255,255,${K.srnd(0.45, 1).toFixed(2)})`; c.fillText(w, x, y); x += c.measureText(w).width + 8; }
    }
  }
  const codeTex = K.own(new THREE.CanvasTexture(codeCv)); codeTex.wrapS = codeTex.wrapT = THREE.RepeatWrapping;
  // a code screen: scrolling text in the instance's colour, a bright edge, scanlines
  const codeMat = K.own(new THREE.ShaderMaterial({
    uniforms: { uTex: { value: codeTex }, uT: { value: 0 }, uA: { value: 1 } },
    vertexShader: `varying vec2 vUv; varying vec3 vC; varying float vI;
      void main(){ vUv = uv; vC = vec3(1.0); vI = 0.0;
      #ifdef USE_INSTANCING_COLOR
        vC = instanceColor;
      #endif
      #ifdef USE_INSTANCING
        vI = float(gl_InstanceID);
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      #else
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      #endif
      }`,
    fragmentShader: `uniform sampler2D uTex; uniform float uT; uniform float uA; varying vec2 vUv; varying vec3 vC; varying float vI;
      void main(){ vec2 u = vec2(vUv.x * 0.8 + fract(vI * 0.23) * 0.2, vUv.y * 0.3 + fract(vI * 0.37) + uT * (0.05 + fract(vI * 0.61) * 0.06));
        float g = texture2D(uTex, u).r;
        float scan = 0.82 + 0.18 * sin(vUv.y * 140.0);
        float e = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
        float edge = 1.0 - smoothstep(0.0, 0.07, e);
        gl_FragColor = vec4(vC * (0.08 + g * 0.95 * scan + edge * 0.55) * uA, 1.0); }`,
  }));

  // ---------- the monitor ----------
  const tower = new THREE.Group(); group.add(tower);
  // every static part goes into one list per material, merged into one mesh each at the end (fewer draw calls)
  const SP = { frame: [], dark: [], led: [], trim: [] };
  // the armour that blows off in phase 3 (shoulder guards, cheek guards, brow), one set per side, built apart from the rest
  // so it can fly; what's under it glows (Gid, 5 Dec: "i need really big differences to know the game is getting more intense")
  const ARM = { [-1]: { frame: [], dark: [], trim: [], core: [] }, [1]: { frame: [], dark: [], trim: [], core: [] } };
  // plain boxes for the small parts (LEDs, keys, vents, fins): 12 triangles instead of a rounded box's 108
  const bx = (w, h, d) => G.own(new THREE.BoxGeometry(w, h, d));
  const bolt = G.own(new THREE.CylinderGeometry(0.22, 0.22, 0.25, 6).rotateX(Math.PI / 2));
  {
    const { x, y, z, w, h } = T, bz = z - 0.2, d = 2.2, b = 1.3;
    const parts = [];
    parts.push([G.cbox(w + b * 2, b, d, 0.25), [x, y + h / 2 + b / 2, bz]]);
    parts.push([G.cbox(w + b * 2 + 0.6, b * 1.4, d + 0.4, 0.3), [x, y - h / 2 - b * 0.7, bz]]);
    for (const sd of [-1, 1]) parts.push([G.cbox(b, h + b * 2, d, 0.25), [x + sd * (w / 2 + b / 2), y, bz]]);
    parts.push([G.cbox(w + 1, h + 1, 1.2, 0.2), [x, y, bz - d / 2 - 0.4]]);                       // the back
    for (let i = 0; i < 5; i++) parts.push([G.cbox(0.7, h + 1.6, 1.2, 0.15), [x - w / 2 + 2 + i * (w - 4) / 4, y, bz - d / 2 - 1.2]]);   // ribs on the back
    for (const [cx, cy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      parts.push([G.cbox(2.2, 2.2, d + 0.6, 0.3), [x + cx * (w / 2 + b * 0.6), y + cy * (h / 2 + b * 0.6), bz]]);   // corner blocks
      for (const [bx, by] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) parts.push([bolt, [x + cx * (w / 2 + b * 0.6) + bx, y + cy * (h / 2 + b * 0.6) + by, bz + d / 2 + 0.38]]);
    }
    for (let i = 0; i < 9; i++) parts.push([bx(1.4, 0.35, 0.3), [x - 8 + i * 2, y - h / 2 - b * 0.7 - 0.2, bz + d / 2 + 0.25]]);   // vents on the chin
    // bolts down the side bezels
    for (const sd of [-1, 1]) for (let i = 0; i < 6; i++) parts.push([bolt, [x + sd * (w / 2 + b / 2), y - h / 2 + 1.6 + i * 1.9, bz + d / 2 + 0.1]]);
    // the pedestal, its steps and the clamps that hold it to the floor
    parts.push([G.cbox(w * 0.7, 3.4, 5, 0.3, 0.85, 1), [x, 1.7, z + 0.6]]);
    parts.push([G.cbox(w * 0.95, 1, 7.5, 0.25), [x, 0.5, z + 1.2]]);
    for (const sd of [-1, 1]) for (const k of [0, 1]) parts.push([G.cbox(1.6, 1.4, 2.2, 0.2, 0.7, 1), [x + sd * (5 + k * 4), 1.2, z + 4.4]]);
    parts.push([G.cbox(4, y - h / 2 - 3, 2.6, 0.3), [x, 3.4 + (y - h / 2 - 3.4) / 2, z - 1]]);   // the neck down to the pedestal
    // the head unit that holds the eye: a CPU housing with shoulders and a heatsink on top
    const hy = y + h / 2;
    SP.dark.push([G.taperZ(G.cbox(9, 4.6, 4.4, 0.5, 0.85, 1), 4.4, 0.82, 0.9, 0), [x, hy + 3.4, z - 0.6]]);   // the helm, dark so the eye and the head stand off the pale frame
    parts.push([G.cbox(7.4, 0.5, 3.6, 0.15), [x, hy + 5.75, z - 0.6]]);   // heatsink base plate
    for (const sd of [-1, 1]) {
      parts.push([G.cbox(2.6, 1.2, 3.6, 0.3), [x + sd * 5.2, hy + 2.6, z - 0.6], [0, 0, sd * -0.35]]);
      SP.dark.push([G.horn(5.6, 0.26, 0.75, 4, 6), [x + sd * 3.9, hy + 5.4, z - 1.9], [-1.0, sd * 0.32, sd * 0.38]]);   // crown spires
      ARM[sd].frame.push([G.taperZ(G.cbox(1.1, 3.4, 3.0, 0.2), 3.0, 0.5, 0.75, 0), [x + sd * 4.15, hy + 2.9, z + 0.9], [0, sd * -0.32, 0]]);   // cheek guards
      ARM[sd].core.push([bx(0.6, 2.8, 2.2), [x + sd * 4.0, hy + 2.9, z + 0.6], [0, sd * -0.32, 0]]);
      SP.trim.push([bx(2.4, 0.14, 0.1), [x + sd * 3.45, hy + 3.55, z + 1.62], [0, 0, sd * -0.12]]);   // the visor line out from the eye
      ARM[sd].trim.push([bx(0.1, 2.6, 0.1), [x + sd * 4.6, hy + 2.9, z + 2.35], [0, sd * -0.32, 0]]);   // down the front of each cheek guard
    }
    for (const sd of [-1, 1]) { ARM[sd].frame.push([G.cbox(3.3, 0.55, 2.0, 0.15), [x + sd * 1.65, hy + 5.25, z + 1.3], [0.32, 0, 0]]); ARM[sd].trim.push([bx(2.8, 0.1, 0.1), [x + sd * 1.45, hy + 5.0, z + 2.3], [0.32, 0, 0]]); }   // the brow over the eye, in two halves
    SP.trim.push([bx(4.6, 0.12, 0.1), [x, hy + 1.35, z + 1.4]]);   // the chin line under the eye
    // the lens hood around the eye
    parts.push([K.own(new THREE.CylinderGeometry(2.35, 2.6, 1.1, 10, 1, true).rotateX(Math.PI / 2)), [x, y + h / 2 + 3.4, z + 1.65]]);
    SP.frame.push(...parts);
    // status LEDs along the bottom bezel, a trim of light round the screen, vent slots on the top bezel
    const leds = [];
    for (let i = 0; i < 26; i++) leds.push([bx(0.5, 0.18, 0.1), [x - 12 + i * 0.96, y - h / 2 - 0.55, bz + d / 2 + 0.05]]);
    for (const sd of [-1, 1]) { leds.push([bx(w + 0.5, 0.1, 0.1), [x, y + sd * (h / 2 + 0.12), bz + d / 2 + 0.03]]); leds.push([bx(0.1, h + 0.3, 0.1), [x + sd * (w / 2 + 0.12), y, bz + d / 2 + 0.03]]); }
    SP.led.push(...leds);
    for (const sd of [-1, 1]) { SP.trim.push([bx(w + b * 2 + 0.4, 0.12, 0.12), [x, y + sd * (h / 2 + b + 0.02) + (sd < 0 ? -b * 0.4 : 0), bz + d / 2 + 0.05]]); SP.trim.push([bx(0.12, h + b * 2, 0.12), [x + sd * (w / 2 + b + 0.02), y, bz + d / 2 + 0.05]]); }
    SP.trim.push([bx(w * 0.95, 0.12, 0.12), [x, 1.02, z + 4.97]]);
    const vents = [];
    for (let i = 0; i < 14; i++) vents.push([bx(0.9, 0.16, 0.1), [x - 9.1 + i * 1.4, y + h / 2 + b / 2, bz + d / 2 + 0.03]]);
    for (const sd of [-1, 1]) for (let i = 0; i < 4; i++) vents.push([bx(0.12, 0.7, 2.6), [x + sd * (4.52), y + h / 2 + 2.6 + i * 0.0, z - 0.6 + (i - 1.5) * 0.75]]);   // slots in the head's sides
    tower.add(new THREE.Mesh(G.merge(vents), ventMat));
  }
  // the heatsink: thin fins over the head, they run hot in phase 3
  const sinkMat = K.armor({ color: '#3a4048', seam: '#3ee6ff', seamK: 0.3, rim: '#3ee6ff', rimK: 0.3, metal: 0.95, rough: 0.25, scale: 1.4, density: 0.1 });
  {
    const fins = [];
    for (let i = 0; i < 11; i++) fins.push([bx(0.16, 1.7, 3.3), [T.x - 3.4 + i * 0.68, T.y + T.h / 2 + 6.85, T.z - 0.6]]);
    sinkFins = new THREE.Mesh(G.merge(fins), sinkMat); tower.add(sinkFins);
  }
  // the vents on the head that open from phase 2: two flaps on each side
  const flaps = [];
  for (const sd of [-1, 1]) {
    const pv = new THREE.Group(); pv.position.set(T.x + sd * 4.55, T.y + T.h / 2 + 3.1, T.z + 0.4); tower.add(pv);
    const m = new THREE.Mesh(G.cbox(0.25, 1.6, 3.2, 0.08), frameMat); m.position.z = -1.6; pv.add(m);
    flaps.push({ pv, sd });
  }
  // heat pipes from the head down into the racks
  {
    const parts = [];
    for (const sd of [-1, 1]) for (let k = 0; k < 2; k++) {
      const c = new THREE.CatmullRomCurve3([new V(T.x + sd * 3.2, T.y + T.h / 2 + 4.6, T.z - 1.6 - k * 0.9), new V(T.x + sd * (7 + k), T.y + T.h / 2 + 6.2 - k * 0.4, T.z - 1.8 - k * 0.9), new V(T.x + sd * (12.5 + k * 0.8), T.y + T.h / 2 + 4.6, T.z - 2.6 - k * 0.9), new V(T.x + sd * (15.2 + k * 0.6), T.y + T.h / 2 + 2.8, T.z - 2.9 - k * 0.6)]);
      parts.push([K.own(new THREE.TubeGeometry(c, 14, 0.28, 6, false))]);
    }
    pipesMesh = new THREE.Mesh(G.merge(parts), pipeMat); tower.add(pipesMesh);
  }
  // fans: two on the chin, one on top of each rack
  const fanGeo = (() => { const p = []; for (let i = 0; i < 5; i++) p.push([bx(0.28, 0.9, 0.06), [Math.cos(i / 5 * Math.PI * 2) * 0.5, Math.sin(i / 5 * Math.PI * 2) * 0.5, 0], [0.4, 0, i / 5 * Math.PI * 2 - Math.PI / 2]]); return G.merge(p); })();
  const FANS = [[T.x - 9.6, T.y - T.h / 2 - 0.9, T.z + 1.05, 0], [T.x + 9.6, T.y - T.h / 2 - 0.9, T.z + 1.05, 0], [T.x - 15.7, 19.85, T.z - 1.4, 1], [T.x + 15.7, 19.85, T.z - 1.4, 1]];
  const fans = new THREE.InstancedMesh(fanGeo, fanMat, FANS.length); fans.frustumCulled = false; tower.add(fans);
  {
    const rings = [];
    for (const [x, y, z, top] of FANS) rings.push([K.own(new THREE.TorusGeometry(1.15, 0.16, 6, 18)), [x, y, z], top ? [Math.PI / 2, 0, 0] : [0, 0, 0]]);
    SP.dark.push(...rings);
  }

  // the crash log the screen shows as it breaks down (30 Nov 2026): kernel panics, hex dumps and stack traces, drawn once
  const errCv = document.createElement('canvas'); errCv.width = 512; errCv.height = 512;
  {
    const c = errCv.getContext('2d'); c.fillStyle = '#000'; c.fillRect(0, 0, 512, 512);
    const L = ['Segmentation fault (core dumped)', 'panic: runtime error: index out of range', 'FATAL: heap corrupted at 0x7ffd3c', '  at compile (build.js:404)', '  at main (kernel.c:0)',
      'exit code 139', 'SIGSEGV 0xDEADBEEF', 'stack overflow in eval()', 'ERR_BUFFER_OVERRUN', 'free(): invalid pointer', 'double free or corruption', '*** stack smashing detected ***', 'killed: out of memory'];
    for (let y = 18, i = 0; y < 512; y += 19, i++) {
      if (K.srnd() < 0.42) {
        // a hex dump line
        let s = '0x' + Math.floor(K.srnd(0, 0xffffff)).toString(16).padStart(6, '0') + '  ';
        for (let k = 0; k < 8; k++) s += Math.floor(K.srnd(0, 256)).toString(16).padStart(2, '0') + ' ';
        c.font = '14px monospace'; c.fillStyle = `rgba(255,255,255,${K.srnd(0.35, 0.7).toFixed(2)})`; c.fillText(s, 6, y);
      } else {
        const s = L[Math.floor(K.srnd(0, L.length))];
        c.font = (K.srnd() < 0.3 ? 'bold 17px' : '15px') + ' monospace'; c.fillStyle = `rgba(255,255,255,${K.srnd(0.7, 1).toFixed(2)})`; c.fillText(s, 6 + Math.floor(K.srnd(0, 3)) * 16, y);
      }
    }
  }
  const errTex = K.own(new THREE.CanvasTexture(errCv)); errTex.wrapS = errTex.wrapT = THREE.RepeatWrapping;
  // Reduce flashing (the site's setting, on by default): the screen's flicker and dropouts stay slow and shallow
  let calmFlash = true;
  try { const s = JSON.parse(localStorage.getItem('wpm-breach-settings') || '{}'); calmFlash = s.reduceFlash !== false; } catch (e) {}
  // the screen: dark glass with faint scrolling code at the top, a slow scan, flashes, a panic and a reboot.
  // uWreck (30 Nov 2026, Gid: the screen at the finish phrase was "a flat dark orange panel"): as the machine breaks down
  // its picture glitches: the code corrupts into a crash log, the colour channels split, bands tear sideways, scanlines
  // roll, blocks of the picture freeze and smear (datamosh) and the picture flickers and drops out. It grows as its HP
  // runs out, runs strong through the stagger and the finish phrase and wrecks the screen in the finisher. uCalm (Reduce
  // flashing) keeps the flicker slow and shallow.
  const screenMat = K.own(new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uC: { value: C('#3ee6ff') }, uPulse: { value: 0 }, uRed: { value: 0 }, uBreak: { value: 0 }, uTex: { value: codeTex }, uErr: { value: errTex },
      uPanic: { value: 0 }, uOn: { value: 1 }, uHit: { value: 0 }, uHitP: { value: new THREE.Vector2(0.5, 0.2) }, uGlitch: { value: 0 }, uWreck: { value: 0 }, uCalm: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float uT; uniform vec3 uC; uniform float uPulse; uniform float uRed; uniform float uBreak; uniform sampler2D uTex; uniform sampler2D uErr;
      uniform float uPanic; uniform float uOn; uniform float uHit; uniform vec2 uHitP; uniform float uGlitch; uniform float uWreck; uniform float uCalm; varying vec2 vUv;
      float h21(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
      void main(){ vec2 uv = vUv; float W = uWreck;
        float row = floor(uv.y * 40.0);
        // (1 Dec 2026, Gid saw flicker: every random change below steps at 3 a second or slower)
        uv.x += (h21(vec2(row, floor(uT * 3.0))) - 0.5) * 0.06 * uGlitch * step(0.6, h21(vec2(row * 1.7, floor(uT * 3.0))));
        // tearing: a few wide bands slide sideways, held for a moment, and thin lines snap across
        float tk = floor(uT * mix(1.5, 3.0, W));
        float bnd = floor(uv.y * 9.0 + h21(vec2(tk, 3.0)) * 3.0);
        float tear = step(1.0 - 0.42 * W, h21(vec2(bnd, tk))) * (h21(vec2(bnd * 3.1, tk)) - 0.5) * 0.3 * W * step(0.45, h21(vec2(tk, 9.0)));   // bursts, not every step
        float fine = floor(uv.y * 110.0);
        tear += step(1.0 - 0.12 * W, h21(vec2(fine, floor(uT * 2.5)))) * (h21(vec2(fine, 7.0)) - 0.5) * 0.12 * W;
        uv.x += tear;
        // datamosh: blocks of the picture freeze on a stale copy of somewhere else, pixelated
        vec2 bq = floor(uv * vec2(14.0, 8.0)); float bk = h21(bq + floor(uT * mix(1.0, 2.5, W)) * 1.37);
        float mosh = step(1.0 - 0.32 * W, bk) * step(0.25, W);
        vec2 muv = uv;
        if (mosh > 0.5) { vec2 px = vec2(70.0, 40.0) * (0.4 + h21(bq + 9.0)); muv = floor((uv + vec2(h21(bq + 3.0) - 0.5, h21(bq + 5.0) - 0.5) * 0.3) * px) / px; }
        float scan = 0.5 + 0.5 * sin(uv.y * 420.0); float band = smoothstep(0.0, 0.08, abs(fract(uv.y - uT * 0.12) - 0.5));
        vec3 c = vec3(0.004, 0.018, 0.02) + uC * 0.03 * scan + uC * 0.05 * (1.0 - band);
        // faint code scrolling in the top half, out of the way of the lines the page lays over the bottom
        float code = texture2D(uTex, vec2(uv.x * 1.6, uv.y * 0.8 + uT * 0.03)).r;
        c += uC * code * 0.07 * smoothstep(0.4, 0.95, uv.y) * (1.0 - W);
        if (W > 0.001) {
          // corrupted code: the crash log, its glyph cells scrambled, the red and blue channels split apart
          vec2 cuv = vec2(muv.x * 1.25, muv.y * 0.9 + uT * 0.02 + floor(uT * 2.0) * 0.013 * W);
          vec2 cell = floor(cuv * vec2(30.0, 27.0)); float cs = h21(cell + floor(uT * mix(1.5, 3.0, W)));
          cuv += step(1.0 - 0.22 * W * W, cs) * vec2(floor(cs * 9.0) / 30.0, floor(h21(cell + 1.7) * 7.0) / 27.0);
          float sp = (0.004 + 0.022 * W) * (0.7 + 0.3 * sin(uT * 2.3)) + abs(tear) * 0.4;
          float er = texture2D(uErr, cuv + vec2(sp, 0.0)).r, eg = texture2D(uErr, cuv).r, eb = texture2D(uErr, cuv - vec2(sp, sp * 0.3)).r;
          vec3 ink = mix(mix(uC, vec3(1.0, 0.3, 0.32), clamp(uRed * 1.4, 0.0, 1.0)), vec3(1.0), 0.3);
          vec3 glyph = ink * eg * 0.8 + vec3(1.0, 0.1, 0.22) * er * 0.55 + vec3(0.05, 0.8, 1.0) * eb * 0.5;
          // brighter rows near the top, where the word line never sits
          glyph *= 0.55 + 0.45 * smoothstep(0.15, 0.6, uv.y);
          c = mix(c, c * 0.2, W) + vec3(0.01, 0.003, 0.008) * W + glyph * W * 1.15;
          // stuck blocks glow in a flat colour, the way a broken frame smears
          float hue = h21(bq + 11.0);
          vec3 smear = hue < 0.4 ? vec3(0.9, 0.1, 0.35) : hue < 0.7 ? vec3(0.1, 0.75, 0.9) : vec3(0.95, 0.5, 0.1);
          c += smear * mosh * 0.07 * W * (0.6 + 0.4 * h21(bq + floor(uT * 2.0)));
          // scanlines that roll, and a dark bar sweeping down
          c *= 1.0 - W * (0.28 * (0.5 + 0.5 * sin(uv.y * 900.0 + uT * 3.0)) + 0.35 * smoothstep(0.06, 0.0, abs(fract(uv.y + uT * 0.35) - 0.5)));
          // dropouts: rows go black, and the whole picture dips (slow and shallow with Reduce flashing)
          float dg = uT * 2.0, drop = step(1.0 - 0.18 * W, h21(vec2(floor(uv.y * 26.0), floor(dg)))) * sin(fract(dg) * 3.14159);   // eased in and out
          c *= 1.0 - drop * 0.7;
          float pg = uT * 1.2, dip = step(0.75, h21(vec2(floor(pg), 1.0))) * sin(fract(pg) * 3.14159) * mix(0.35, 0.22, uCalm) * W;
          c *= 1.0 - dip;
        }
        float edge = 1.0 - smoothstep(0.0, 0.05, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)));
        c += uC * edge * 0.25 + uC * uPulse * 0.25 + vec3(1.0, 0.1, 0.15) * uRed * 0.35 * clamp(1.0 - W * 1.6, 0.0, 1.0);
        // a fix lands: a soft flash on its line
        vec2 dq = (uv - uHitP) * vec2(2.2, 6.0); c += mix(uC, vec3(1.0), 0.5) * uHit * 0.35 * exp(-dot(dq, dq) * 3.0);
        // kernel panic: blocks of noise and a red cast, held dim so the lines stay readable
        float rowN = h21(vec2(floor(uv.y * 48.0), floor(uT * 10.0)));
        float dash = step(0.45, h21(vec2(floor(uv.x * 70.0 + rowN * 9.0), floor(uv.y * 48.0)))) * step(0.3, rowN) * step(0.25, fract(uv.y * 48.0));
        c = mix(c, vec3(0.45, 0.03, 0.07) * (0.35 + 0.65 * dash) + vec3(0.25) * dash * step(0.9, rowN), uPanic * 0.55);
        // power: off is black, the picture comes on from the top down behind a bright line
        float on = step(1.0 - uv.y, uOn * 1.08); float line = smoothstep(0.03, 0.0, abs(1.0 - uv.y - uOn * 1.08));
        c = c * on + uC * line * 0.8 * step(uOn, 0.999);
        // it breaks: glass shards (cell edges) crack out from a point under the eye, then shards fall out
        if (uBreak > 0.0) {
          vec2 p = vUv * vec2(9.0, 5.0), ip = floor(p), fp = fract(p); float d1 = 8.0, d2 = 8.0, id = 0.0;
          for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 o = vec2(float(i), float(j)); vec2 r = o + vec2(h21(ip + o), h21(ip + o + 17.0)) - fp; float d = dot(r, r);
            if (d < d1) { d2 = d1; d1 = d; id = h21(ip + o + 5.0); } else if (d < d2) d2 = d; }
          float edge = 1.0 - smoothstep(0.0, 0.045, sqrt(d2) - sqrt(d1));
          float dist = length((vUv - vec2(0.5, 0.7)) * vec2(1.8, 1.0));
          float reach = smoothstep(uBreak * 1.5, uBreak * 1.5 - 0.15, dist);
          float gone = step(id, (uBreak - 0.5) * 1.6);
          c = mix(c, vec3(0.0), gone) * (1.0 - edge * reach * 0.6);
          c += vec3(0.85, 0.95, 1.0) * edge * reach * (1.0 - gone) * 0.6;
        }
        gl_FragColor = vec4(c, 1.0); }`,
  }));
  const screen = new THREE.Mesh(K.own(new THREE.PlaneGeometry(T.w, T.h)), screenMat);
  screen.position.set(T.x, T.y, T.z + 0.85); tower.add(screen);

  // ---------- the eye ----------
  const EYE0 = new V(T.x, T.y + T.h / 2 + 3.4, T.z + 1.6);
  const eye = new THREE.Group(); eye.position.copy(EYE0); tower.add(eye);
  const lensRing = new THREE.Mesh(K.own(new THREE.TorusGeometry(1.75, 0.38, 8, 28)), darkMat); eye.add(lensRing);
  const lensGlow = new THREE.Mesh(K.own(new THREE.TorusGeometry(2.05, 0.07, 4, 40)), ledMat); eye.add(lensGlow);
  const irisMat = K.glow('#3ee6ff', 1.6);
  const iris = new THREE.Mesh(K.own(new THREE.CircleGeometry(1.45, 32)), irisMat); iris.position.z = 0.05; eye.add(iris);
  const pupilMat = K.glow('#ffffff', 3);
  const pupil = new THREE.Mesh(K.own(new THREE.CircleGeometry(0.55, 24)), pupilMat); pupil.position.z = 0.1; eye.add(pupil);
  // a crosshair in the iris from phase 3
  const cross = new THREE.Mesh(G.merge([[G.cbox(2.4, 0.09, 0.02, 0.01)], [G.cbox(0.09, 2.4, 0.02, 0.01)]]), redMat); cross.position.z = 0.12; eye.add(cross);
  // the lens blades that close to a slit when it charges
  const shutter = new THREE.InstancedMesh(G.cbox(1.5, 0.5, 0.12, 0.05), darkMat, 6); shutter.frustumCulled = false; eye.add(shutter);

  // ---------- server racks at the shoulders ----------
  const RACK = [-1, 1].map(sd => new V(T.x + sd * (T.w / 2 + 4.2), 9.5, T.z - 1.4));
  {
    const parts = [], leds = [], dark = [];
    for (const sd of [-1, 1]) {
      const x = T.x + sd * (T.w / 2 + 4.2), fz = T.z + 0.8;
      parts.push([G.cbox(4.4, 19, 4.4, 0.3), [x, 9.5, T.z - 1.4]]);
      parts.push([G.cbox(5.2, 1, 5.2, 0.2), [x, 19.3, T.z - 1.4]]);
      parts.push([G.cbox(5.2, 0.8, 5.2, 0.2), [x, 0.4, T.z - 1.4]]);
      // drive bays with handles, in two columns
      for (let i = 0; i < 7; i++) for (let k = 0; k < 2; k++) { dark.push([bx(1.7, 0.95, 0.3), [x - 0.95 + k * 1.9, 3 + i * 1.25, fz + 0.12]]); parts.push([bx(0.9, 0.12, 0.22), [x - 0.95 + k * 1.9, 3.3 + i * 1.25, fz + 0.32]]); }
      for (let i = 0; i < 9; i++) for (let k = 0; k < 3; k++) leds.push([bx(0.34, 0.14, 0.08), [x - 1.4 + k * 0.38, 2.6 + i * 1.05 + (k % 2) * 0.3, fz + 0.32]]);
      // the shoulder housing the arm hangs from
      parts.push([G.cbox(3.2, 3, 2.2, 0.4, 0.85, 1), [x, 17.6, T.z + 0.4]]);
      for (const [bx, by] of [[-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]]) parts.push([bolt, [x + bx, 17.6 + by, T.z + 1.55]]);
      // a guard over the shoulder, tilted out, with a lit edge; lit lines down the rack's front corners
      ARM[sd].frame.push([G.cbox(5.4, 1.0, 3.6, 0.3, 0.8, 1), [x + sd * 0.7, 19.2, T.z + 1.0], [0.3, 0, sd * -0.3]]);
      ARM[sd].dark.push([G.cbox(4.6, 0.8, 3.0, 0.25, 0.8, 1), [x + sd * 1.2, 18.3, T.z + 1.3], [0.3, 0, sd * -0.42]]);
      ARM[sd].trim.push([bx(5.2, 0.12, 0.12), [x + sd * 0.7, 19.0, T.z + 2.85], [0.3, 0, sd * -0.3]]);
      ARM[sd].core.push([bx(4.2, 0.5, 2.6), [x + sd * 0.7, 18.6, T.z + 0.9], [0.3, 0, sd * -0.3]]);
      for (const k of [-1, 1]) SP.trim.push([bx(0.12, 15.5, 0.12), [x + k * 2.23, 9.6, fz + 0.04]]);
      // the hatch frame on top
      parts.push([G.cbox(3.4, 0.3, 0.4, 0.08), [x, 20, T.z - 1.4 + 1.7]]); parts.push([G.cbox(3.4, 0.3, 0.4, 0.08), [x, 20, T.z - 1.4 - 1.7]]);
    }
    SP.frame.push(...parts); SP.dark.push(...dark); SP.led.push(...leds);
  }
  // hatches on top of each rack: two flaps that open for the fork bomb
  const hatches = [];
  for (const sd of [-1, 1]) for (const hz of [-1, 1]) {
    const pv = new THREE.Group(); pv.position.set(T.x + sd * (T.w / 2 + 4.2), 20.05, T.z - 1.4 + hz * 1.55); tower.add(pv);
    const m = new THREE.Mesh(G.cbox(3.2, 0.22, 1.55, 0.06), armMat); m.position.z = -hz * 0.78; pv.add(m);
    hatches.push({ pv, sd, hz });
  }
  // cables from the racks down to the floor and into the pedestal, with data running along them
  const cables = [];
  {
    const parts = [];
    for (const sd of [-1, 1]) for (let i = 0; i < 3; i++) {
      const x0 = T.x + sd * (T.w / 2 + 2.6 + i * 0.7), y0 = 5.5 - i * 1.4;
      const c = new THREE.CatmullRomCurve3([new V(x0, y0, T.z + 0.9), new V(x0 + sd * 0.4, y0 * 0.4, T.z + 2.5 + i * 0.6), new V(x0 - sd * (2 + i * 1.5), 0.25, T.z + 5 + i * 0.8), new V(T.x + sd * (6.5 + i * 1.2), 0.25, T.z + 4.2 + i * 0.6)]);
      parts.push([K.own(new THREE.TubeGeometry(c, 12, 0.3 - i * 0.04, 5, false))]);
      cables.push(c);
    }
    // two thick trunks from the back of the monitor into the racks
    for (const sd of [-1, 1]) { const c = new THREE.CatmullRomCurve3([new V(T.x + sd * 6, T.y + 4, T.z - 2.6), new V(T.x + sd * 10, T.y + 1, T.z - 3.4), new V(T.x + sd * 13.5, T.y + 3, T.z - 3.4)]); parts.push([K.own(new THREE.TubeGeometry(c, 10, 0.55, 6, false))]); }
    SP.dark.push(...parts);
  }
  tower.add(new THREE.Mesh(G.merge(SP.frame), frameMat), new THREE.Mesh(G.merge(SP.dark), darkMat), new THREE.Mesh(G.merge(SP.led), ledMat), new THREE.Mesh(G.merge(SP.trim), trimMat));
  // each side's armour as its own group, its centre as the pivot it tumbles round when it blows off
  const coreMat = K.glow('#ff7a3d', 2.2);
  const armour = [-1, 1].map(sd => {
    const A = ARM[sd], g = new THREE.Group(), all = [...A.frame, ...A.dark, ...A.trim];
    const c = all.reduce((acc, e) => acc.add(new V(...e[1])), new V()).multiplyScalar(1 / all.length);
    const off = e => [e[0], [e[1][0] - c.x, e[1][1] - c.y, e[1][2] - c.z], e[2]];
    g.position.copy(c); tower.add(g);
    g.add(new THREE.Mesh(G.merge(A.frame.map(off)), frameMat));
    if (A.dark.length) g.add(new THREE.Mesh(G.merge(A.dark.map(off)), darkMat));
    g.add(new THREE.Mesh(G.merge(A.trim.map(off)), trimMat));
    const core = new THREE.Mesh(G.merge(A.core), coreMat); core.visible = false; tower.add(core);
    return { sd, g, c, core, v: new V(), w: new V(), t: -1 };
  });
  // phase 2: red alarm beacons turning on the rack tops and two searchlights sweeping the floor from the shoulders
  const sweepMat = K.own(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    uniforms: { uC: { value: new THREE.Color('#ff4d5e') }, uA: { value: 0 } },
    vertexShader: 'varying float vY; void main() { vY = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 uC; uniform float uA; varying float vY; void main() { gl_FragColor = vec4(uC, pow(vY, 1.6) * 0.32 * uA); }' }));
  const sweepGeo = K.own(new THREE.CylinderGeometry(0.25, 3.6, 34, 18, 1, true).translate(0, -17, 0));
  const lights2 = [-1, 1].map(sd => {
    const base = new V(T.x + sd * (T.w / 2 + 4.2), 21.6, T.z - 0.4);
    const beacon = new THREE.Mesh(K.own(new THREE.CylinderGeometry(0.45, 0.55, 0.8, 10)), K.glow('#ff4d5e', 2.4)); beacon.position.copy(base); beacon.visible = false; tower.add(beacon);
    const sweep = new THREE.Mesh(sweepGeo, sweepMat); sweep.position.copy(base).add(new V(0, 0.3, 0.8)); sweep.visible = false; tower.add(sweep);
    return { sd, base, beacon, sweep };
  });
  // phase 3: cracks of fire across the floor from the tower's foot
  const cracks = [];
  for (let i = 0; i < 12; i++) {
    const a = -Math.PI * 0.9 + (i / 11) * Math.PI * 0.8 + rnd(-0.08, 0.08), r0 = rnd(4, 8), len = rnd(6, 16);
    let px = T.x + Math.cos(a) * r0, pz = T.z + 5 + Math.sin(a) * -r0 * 0.4 + 2, ang = Math.atan2(Math.cos(a), Math.sin(a) * -1);
    for (let k = 0; k < 3; k++) { const l = len / 3, ax = ang + rnd(-0.5, 0.5); cracks.push([bx(0.18, 0.04, l), [px + Math.sin(ax) * l / 2, 0.04, pz + Math.cos(ax) * l / 2], [0, ax, 0]]); px += Math.sin(ax) * l; pz += Math.cos(ax) * l; }
  }
  const crackMat = K.glow('#ff7a3d', 2);
  const floorCracks = new THREE.Mesh(G.merge(cracks), crackMat); floorCracks.visible = false; group.add(floorCracks);
  let armourT = -1, ph3Seen = false;
  const BEADS = 30;
  const beads = new THREE.InstancedMesh(bx(0.3, 0.3, 0.6), K.glow('#ffffff', 2.2), BEADS); beads.frustumCulled = false; tower.add(beads);
  const beadMat = beads.material;

  // ---------- arms ----------
  const UPPER = 7, FORE = 6.6;
  const pistonGeo = G.own(new THREE.CylinderGeometry(0.32, 0.32, 1, 8).rotateX(Math.PI / 2).translate(0, 0, 0.5));
  const rodGeo = G.own(new THREE.CylinderGeometry(0.16, 0.16, 1, 6).rotateX(Math.PI / 2).translate(0, 0, 0.5));
  const fingerIM = new THREE.InstancedMesh(G.merge([[G.cbox(0.34, 0.34, 0.75, 0.1), [0, 0, 0.38]], [G.cbox(0.3, 0.3, 0.7, 0.1), [0, -0.12, 1.0], [0.35, 0, 0]]]), armMat, 10);
  fingerIM.frustumCulled = false; group.add(fingerIM);
  const fm4 = new THREE.Matrix4();
  const arms = [-1, 1].map(sd => {
    const sh = new V(T.x + sd * (T.w / 2 + 4.2), 17.6, T.z + 1.2);
    const up = new THREE.Mesh(G.merge([[G.cbox(1.5, 1.5, UPPER, 0.35, 1, 1), [0, 0, UPPER / 2]], [G.cbox(1.9, 0.5, UPPER * 0.7, 0.15), [0, 0.85, UPPER / 2]], [G.cbox(1.7, 1.7, 0.5, 0.1), [0, 0, UPPER * 0.75]], [G.cbox(1.7, 1.7, 0.5, 0.1), [0, 0, UPPER * 0.3]]]), armMat);
    const fo = new THREE.Mesh(G.merge([[G.cbox(1.2, 1.2, FORE, 0.3, 1, 1), [0, 0, FORE / 2]], [G.cbox(0.4, 1.6, FORE * 0.6, 0.12), [0, 0, FORE * 0.45]], [G.cbox(1.45, 1.45, 0.9, 0.15), [0, 0, FORE - 0.45]]]), armMat);
    const jS = new THREE.Mesh(K.own(new THREE.SphereGeometry(1.25, 12, 8)), darkMat), jE = new THREE.Mesh(K.own(new THREE.SphereGeometry(1, 12, 8)), darkMat);
    const ring = new THREE.Mesh(K.own(new THREE.TorusGeometry(1.05, 0.09, 4, 20)), ledMat);   // a light ring round the elbow
    // a hydraulic piston from the shoulder housing to the forearm
    const pist = new THREE.Mesh(pistonGeo, darkMat), rod = new THREE.Mesh(rodGeo, armMat);
    // the hand: a claw of four fingers and a thumb over a palm
    const hand = new THREE.Group();
    hand.add(new THREE.Mesh(G.merge([[G.cbox(2.2, 0.6, 1.8, 0.2)], [G.cbox(1.3, 0.9, 0.9, 0.2), [0, 0, -0.9]]]), armMat));
    const fingers = [];
    for (let i = 0; i < 5; i++) {
      const th = i === 4, f = new THREE.Group();
      f.position.set(th ? sd * -1.2 : -0.8 + i * 0.53, th ? 0 : 0, th ? 0.1 : 0.8); if (th) f.rotation.y = sd * -0.9;
      fingers.push(f);   // drawn by the one instanced mesh of all ten fingers (fingerIM), placed from the hand
    }
    const glowBand = new THREE.Mesh(G.cbox(1.3, 0.25, 0.25, 0.05), ledMat); glowBand.position.set(0, 0.35, -0.3); hand.add(glowBand);
    // the floating keyboard it types on, with a little holo screen above it
    const kb = new THREE.Group();
    const kbBase = new THREE.Mesh(G.cbox(5, 0.35, 2.4, 0.12), darkMat); kb.add(kbBase);
    const keys = [];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 7; c++) keys.push([bx(0.55, 0.18, 0.55), [-1.95 + c * 0.65, 0.25, -0.7 + r * 0.7]]);
    keys.push([bx(1.2, 0.18, 1.2), [sd * -2.95, 0.25, 0.05]]);   // the enter key, the one it slams
    kb.add(new THREE.Mesh(G.merge(keys), keyMat));
    kb.position.set(T.x + sd * (T.w / 2 + 1.5), 4.2, T.z + 4.8); kb.rotation.set(0.25, -sd * 0.35, 0);
    // the grab's cable: the claw leaves the wrist and flies out on it (the bot is out of the arm's reach)
    const cable = new THREE.Mesh(K.own(new THREE.CylinderGeometry(0.09, 0.09, 1, 6)), ledMat); cable.visible = false;
    for (const m of [up, fo, jS, jE, ring, pist, rod, hand, kb, cable]) group.add(m);
    return { cable, clawOut: 0, clawTo: new V(), sd, sh, up, fo, jS, jE, ring, pist, rod, hand, fingers, kb, elbow: new V(), wrist: new V(), target: new V(), cur: new V(), limp: 0, fallV: new V(), fallen: false, shW: new V(), pole: new V(), throwT: -9, flinch: 0 };
  });
  // two-bone IK: the elbow sits on the side of the pole (behind and out), so the arm bends forward
  function solveArm(a, target, pole) {
    const d = v1.copy(target).sub(a.sh), L = Math.min(d.length(), UPPER + FORE - 0.05), dir = d.normalize();
    const cosA = clamp((UPPER * UPPER + L * L - FORE * FORE) / (2 * UPPER * L), -1, 1), ang = Math.acos(cosA);
    const side = v2.copy(pole).sub(a.sh); side.sub(v3.copy(dir).multiplyScalar(side.dot(dir))).normalize();
    a.elbow.copy(a.sh).addScaledVector(dir, Math.cos(ang) * UPPER).addScaledVector(side, Math.sin(ang) * UPPER);
    a.wrist.copy(a.sh).addScaledVector(dir, L);
  }
  function placeSeg(m, from, to) { m.position.copy(from); m.lookAt(to); }

  // ---------- satellites: small code screens orbiting the tower, plus the screens on the racks ----------
  const SAT = 14, RS = 6;
  const sats = new THREE.InstancedMesh(G.merge([[G.cbox(1.9, 1.3, 0.22, 0.08)], [G.cbox(0.25, 0.25, 0.6, 0.05), [0, 0, -0.35]]]), frameMat, SAT); sats.frustumCulled = false; group.add(sats);
  const faces = new THREE.InstancedMesh(K.own(new THREE.PlaneGeometry(1.6, 1.0)), codeMat, SAT + RS); faces.frustumCulled = false; group.add(faces);
  faces.setColorAt(0, col.set(0xffffff));
  const satS = Array.from({ length: SAT }, (_, i) => ({ p: new V(), kick: 0, relay: 0, fall: null, red: 0, i }));
  const RSP = [];   // rack screens: three on each rack, above the drive bays
  for (const sd of [-1, 1]) for (let i = 0; i < 3; i++) RSP.push(new V(T.x + sd * (T.w / 2 + 4.2), 12.6 + i * 1.6, T.z + 1.0));

  // ---------- memory blocks: the overflow's columns, and the debris of the death ----------
  const NB = 40;
  const blkFrame = new THREE.InstancedMesh((() => { const p = [], s = 1, e = 0.13; for (const a of [-1, 1]) for (const b of [-1, 1]) { p.push([bx(s + e, e, e), [0, a * s / 2, b * s / 2]]); p.push([bx(e, s + e, e), [a * s / 2, 0, b * s / 2]]); p.push([bx(e, e, s + e), [a * s / 2, b * s / 2, 0]]); } return G.merge(p); })(), armMat, NB);
  const blkFace = new THREE.InstancedMesh(K.own(new THREE.BoxGeometry(0.9, 0.9, 0.9)), codeMat, NB);
  for (const m of [blkFrame, blkFace]) { m.frustumCulled = false; m.count = 0; group.add(m); }
  blkFace.setColorAt(0, col.set(0xffffff));
  const blocks = [];   // { p, v, r, w, s, c, mode: 'col'|'arc'|'fall', side, i, t, dur, from, ctl, to, hit, life }
  function addBlock(o) { if (blocks.length >= NB) return null; const b = Object.assign({ p: new V(), v: new V(), r: new V(rnd(0, 6), rnd(0, 6), 0), w: new V(), s: 1.05, c: new THREE.Color(), t: 0, life: 1.4, k: 1 }, o); blocks.push(b); return b; }

  // ---------- drones for the fork bomb ----------
  const droneBody = G.merge([[G.cbox(1.3, 0.6, 1.3, 0.2)], [new THREE.OctahedronGeometry(0.5, 0), [0, -0.5, 0]], [G.cbox(2.6, 0.16, 0.22, 0.05), [0, 0.1, 0], [0, Math.PI / 4, 0]], [G.cbox(2.6, 0.16, 0.22, 0.05), [0, 0.1, 0], [0, -Math.PI / 4, 0]], [G.horn(0.9, 0.06, 0.2, 4, 3), [0.3, 0.3, -0.3], [-1.2, 0, 0]]]);
  const rotorGeo = (() => { const p = []; for (const [x, z] of [[0.92, 0.92], [-0.92, 0.92], [0.92, -0.92], [-0.92, -0.92]]) p.push([K.own(new THREE.CylinderGeometry(0.62, 0.62, 0.04, 10)), [x, 0.26, z]]); return G.merge(p); })();
  const rotorMat = K.glow('#ff8a8a', 0.5, { add: true });
  const drones = new Map();
  const dronePool = Array.from({ length: 3 }, () => {
    const m = new THREE.Mesh(droneBody, armMat);
    const g = new THREE.Mesh(K.own(new THREE.SphereGeometry(0.3, 10, 8)), redMat); g.position.set(0, -0.15, 0.62); m.add(g);
    const r = new THREE.Mesh(rotorGeo, rotorMat); m.add(r);
    m.visible = false; group.add(m); return m;
  });
  const fate = new Map();   // packet id -> 'back' (typed) or 'hit' (landed), from the events

  // ---------- aim lines for the laser: thin red lines eye -> pointer -> pointer -> floor ----------
  const aimMat = K.own(new THREE.MeshBasicMaterial({ color: C('#ff6b78', 1.3), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }));
  const aims = Array.from({ length: 3 }, () => { const m = new THREE.Mesh(rodGeo, aimMat); m.visible = false; m.renderOrder = 5; group.add(m); return m; });
  // a spinning red ring round each pointer screen while it is locked on
  const lockMat = K.own(new THREE.MeshBasicMaterial({ color: C('#ff4d5e', 1.8), transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }));
  const locks = Array.from({ length: 2 }, () => { const m = new THREE.Mesh(G.merge([[K.own(new THREE.TorusGeometry(1.55, 0.07, 4, 36))], [bx(0.5, 0.1, 0.05), [1.95, 0, 0]], [bx(0.5, 0.1, 0.05), [-1.95, 0, 0]], [bx(0.1, 0.5, 0.05), [0, 1.95, 0]], [bx(0.1, 0.5, 0.05), [0, -1.95, 0]]]), lockMat); m.visible = false; m.renderOrder = 5; group.add(m); return m; });
  function aimLine(i, a, b, w) { const m = aims[i]; m.visible = w > 0; if (!m.visible) return; m.position.copy(a); m.lookAt(b); m.scale.set(w, w, a.distanceTo(b)); }

  // ---------- pressure attacks (29 Nov 2026): coolant tubes that slam down round the arena, and the firewall trap ----------
  // Gid: "tubes are dropping down and slamming on the screen ... Or it creates walls that trap the bot and the bot needs
  // to keep attacking to break through before being crushed". Tubes telescope down out of hatches that hover below the
  // HUD's top band, so nothing ever passes over the HP bars; the near ones land just in front of the camera in the gaps
  // beside the word line. The cage closes round Art's bot: four firewall panels with a hex face, a ring on the floor that
  // runs out with the time, and a pip for every word still needed.
  const tubeMat = K.armor({ color: '#262b33', seam: '#ff4d5e', seamK: 0.55, rim: '#ff8a8a', rimK: 0.35, metal: 0.9, rough: 0.3, scale: 1.4, density: 0.4 });
  const pGlow = K.glow('#ffffff', 1);   // its instances carry their own (HDR) colour
  const TUBE_L = 14, NT = 12;
  const cyl = (r0, r1, h, s = 14, open = false) => K.own(new THREE.CylinderGeometry(r0, r1, h, s, 1, open));
  // a tube hangs from its top (y 0) down to -TUBE_L: a ribbed body, five collars, a heavy clawed foot
  const tubeGeo = (() => {
    // trimmed (29 Nov 2026): 12-sided body, four collars with two bolts each, plain boxes for the claws
    const p = [[cyl(0.95, 0.95, TUBE_L - 1.3, 12), [0, -(TUBE_L - 1.3) / 2, 0]]];
    for (let i = 0; i < 4; i++) p.push([cyl(1.22, 1.22, 0.5, 12), [0, -1.3 - i * 3, 0]]);
    for (let i = 0; i < 4; i++) for (let k = 0; k < 2; k++) { const a = k * Math.PI + 0.4 + i; p.push([bolt, [Math.cos(a) * 1.25, -1.3 - i * 3, Math.sin(a) * 1.25], [0, Math.PI / 2 - a, 0]]); }
    p.push([cyl(1.2, 1.8, 1.5, 10), [0, -TUBE_L + 0.75, 0]]);
    for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; p.push([bx(0.55, 1.7, 0.8), [Math.cos(a) * 1.75, -TUBE_L + 0.7, Math.sin(a) * 1.75], [0, -a, Math.cos(a) * 0.25]]); }
    return G.merge(p);
  })();
  const tubeGlowGeo = (() => {
    const p = [];
    for (let k = 0; k < 3; k++) { const a = k / 3 * Math.PI * 2 + 1; p.push([bx(0.16, TUBE_L - 3.5, 0.16), [Math.cos(a) * 0.98, -TUBE_L / 2 - 0.4, Math.sin(a) * 0.98]]); }
    for (let i = 0; i < 4; i++) p.push([K.own(new THREE.TorusGeometry(1.24, 0.07, 4, 16)), [0, -1.3 - i * 3 - 0.27, 0], [Math.PI / 2, 0, 0]]);
    p.push([K.own(new THREE.TorusGeometry(1.5, 0.09, 4, 20)), [0, -TUBE_L + 1.55, 0], [Math.PI / 2, 0, 0]]);
    return G.merge(p);
  })();
  // the hatch it drops from: a shrouded ring with four clamps and thruster pods, a red iris inside, and a faint beam
  // down to where the tube will land (the telegraph)
  const hatchGeo = G.merge([[K.own(new THREE.TorusGeometry(1.7, 0.3, 6, 18)), [0, 0, 0], [Math.PI / 2, 0, 0]], [cyl(2.0, 1.75, 0.55, 12, true), [0, 0.35, 0]],
    ...[0, 1, 2, 3].map(k => [bx(0.6, 0.75, 0.75), [Math.cos(k * Math.PI / 2 + 0.785) * 2.05, 0.1, Math.sin(k * Math.PI / 2 + 0.785) * 2.05], [0, -(k * Math.PI / 2 + 0.785), 0]]),
    ...[0, 1, 2, 3].map(k => [cyl(0.32, 0.22, 0.6, 8), [Math.cos(k * Math.PI / 2) * 2.0, -0.3, Math.sin(k * Math.PI / 2) * 2.0]])]);
  const hatchGlowGeo = G.merge([[K.own(new THREE.TorusGeometry(1.32, 0.1, 4, 22)), [0, -0.05, 0], [Math.PI / 2, 0, 0]], ...[0, 1, 2, 3].map(k => [K.own(new THREE.CircleGeometry(0.2, 8)), [Math.cos(k * Math.PI / 2) * 2.0, -0.61, Math.sin(k * Math.PI / 2) * 2.0], [Math.PI / 2, 0, 0]])]);
  const beamGeo = K.own(new THREE.CylinderGeometry(1.05, 1.5, 1, 14, 1, true).translate(0, -0.5, 0));
  // the landing beam (30 Nov 2026, "make the red landing beams obvious"): bright edges, a white-hot line down the middle
  // and bands of light running down it to the floor, so it reads as "this comes down here", not a red pillar
  const beamMat2 = K.own(new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false, fog: false,
    vertexShader: `varying vec2 vUv; varying vec3 vC; varying float vF;
      void main(){ vUv = uv; vC = vec3(1.0);
      #ifdef USE_INSTANCING_COLOR
        vC = instanceColor;
      #endif
        vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vec3 n = normalize(mat3(modelMatrix * instanceMatrix) * vec3(position.x, 0.0, position.z));
        vF = abs(dot(n, normalize(cameraPosition - wp.xyz)));
        gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `uniform float uT; varying vec2 vUv; varying vec3 vC; varying float vF;
      void main(){ float edge = pow(1.0 - vF, 2.5), core = pow(vF, 14.0);
        float bands = smoothstep(0.35, 1.0, sin((vUv.y * 7.0 + uT * 6.0) * 3.14159));
        float floorGlow = smoothstep(0.25, 0.0, vUv.y);
        float a = (0.05 + edge * 0.7 + core * 1.3 + bands * (0.18 + edge * 0.5)) * (0.6 + floorGlow * 1.2) * smoothstep(1.0, 0.85, vUv.y);
        gl_FragColor = vec4(vC * a, 1.0); }`,
  }));
  const beamIM = new THREE.InstancedMesh(beamGeo, beamMat2, NT); beamIM.frustumCulled = false; beamIM.count = 0; beamIM.renderOrder = 5; group.add(beamIM);
  beamIM.setColorAt(0, col.set(0xffffff));
  // where each tube lands: a red ring with ticks on the floor, brighter as the drop comes
  const landGeo = G.merge([[K.own(new THREE.RingGeometry(1.7, 1.95, 40))], [K.own(new THREE.RingGeometry(1.0, 1.08, 32))], ...[0, 1, 2, 3].map(k => [bx(0.9, 0.12, 0.01), [Math.cos(k * Math.PI / 2) * 2.35, Math.sin(k * Math.PI / 2) * 2.35, 0], [0, 0, k * Math.PI / 2]])]);
  landGeo.rotateX(-Math.PI / 2);
  const landIM = new THREE.InstancedMesh(landGeo, K.own(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false })), NT);
  landIM.frustumCulled = false; landIM.count = 0; landIM.renderOrder = 3; group.add(landIM); landIM.setColorAt(0, col.set(0xffffff));
  // the DODGE clock on the floor: a ring that closes on the landing mark as the word's time runs out, and a disc that
  // fills red under it (30 Nov 2026: "make the DODGE timing obvious")
  const closeIM = new THREE.InstancedMesh(K.own(new THREE.RingGeometry(0.9, 1, 48).rotateX(-Math.PI / 2)), landIM.material, NT);
  const dangerIM = new THREE.InstancedMesh(K.own(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2)), landIM.material, NT);
  for (const m of [closeIM, dangerIM]) { m.frustumCulled = false; m.count = 0; m.renderOrder = 3; group.add(m); m.setColorAt(0, col.set(0xffffff)); }

  // ---------- slam impacts (30 Nov 2026, Gid: "the slams barely register") ----------
  // camera-facing sprites drawn as instances: a white-hot flash where the foot hits (added light), and dust that rolls
  // out along the floor (blended, so it reads as dust and hides what is behind it a little). Plus chunks of floor
  // plating thrown up and bouncing. All pooled; nothing is made per slam.
  const bbVert = `attribute float aA; varying float vA; varying vec2 vUv; varying vec3 vC; varying float vI;
    void main(){ vUv = uv; vA = aA; vC = vec3(1.0); vI = float(gl_InstanceID);
    #ifdef USE_INSTANCING_COLOR
      vC = instanceColor;
    #endif
      vec4 c = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
      float s = length(instanceMatrix[0].xyz), r = instanceMatrix[1].x;
      vec2 p = position.xy; p = vec2(p.x * cos(r) - p.y * sin(r), p.x * sin(r) + p.y * cos(r));
      c.xy += p * s;
      gl_Position = projectionMatrix * c; }`;
  function bbPool(n, frag, additive) {
    const geo = K.own(new THREE.PlaneGeometry(1, 1));
    const aA = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); aA.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aA', aA);
    const mat = K.own(new THREE.ShaderMaterial({ vertexShader: bbVert, fragmentShader: frag, transparent: true, depthWrite: false, toneMapped: false, fog: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending }));
    const im = new THREE.InstancedMesh(geo, mat, n); im.frustumCulled = false; im.count = 0; im.renderOrder = additive ? 8 : 7; im.setColorAt(0, col.set(0xffffff)); group.add(im);
    return { im, aA, list: [], n };
  }
  const flashPool = bbPool(8, `varying float vA; varying vec2 vUv; varying vec3 vC;
    void main(){ vec2 q = vUv - 0.5; float d = length(q) * 2.0;
      float star = pow(max(0.0, 1.0 - abs(q.x) * 14.0), 2.0) * smoothstep(1.0, 0.0, abs(q.y) * 2.0) + pow(max(0.0, 1.0 - abs(q.y) * 14.0), 2.0) * smoothstep(1.0, 0.0, abs(q.x) * 2.0);
      float g = smoothstep(1.0, 0.0, d); g = g * g * 0.8 + smoothstep(0.28, 0.0, d) * 1.6 + star * 0.7;
      gl_FragColor = vec4(mix(vC, vec3(1.0), smoothstep(0.35, 0.0, d)) * g * vA, 1.0); }`, true);
  const dustPool = bbPool(56, `varying float vA; varying vec2 vUv; varying vec3 vC; varying float vI;
    float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(h(i), h(i + vec2(1.0, 0.0)), f.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0, 1.0)), f.x), f.y); }
    void main(){ vec2 q = vUv - 0.5; float d = length(q) * 2.0;
      vec2 o = vec2(vI * 1.7, vI * 3.1);
      float n = n2(vUv * 4.0 + o) * 0.6 + n2(vUv * 9.0 - o) * 0.4;
      float a = smoothstep(1.0, 0.35, d + (n - 0.5) * 0.55) * vA;
      gl_FragColor = vec4(vC * (0.75 + n * 0.5), a); }`, false);
  const chunkIM = new THREE.InstancedMesh(G.merge([[bx(1, 0.35, 0.8)], [bx(0.5, 0.2, 0.5), [0.2, 0.25, 0.1]]]), darkMat, 40);
  chunkIM.frustumCulled = false; chunkIM.count = 0; group.add(chunkIM);
  const chunks = [];
  function flashAt(p, size, c, life = 0.16) {
    const L = flashPool.list; if (L.length >= flashPool.n) L.shift();
    L.push({ p: p.clone(), s: size, c: C(c), t: 0, life, r: rnd(0, 3) });
  }
  function dustAt(p, n, s) {
    const L = dustPool.list;
    for (let i = 0; i < n; i++) {
      if (L.length >= dustPool.n) L.shift();
      const a = rnd(0, Math.PI * 2), sp = rnd(4, 9) * s;
      L.push({ p: new V(p.x + Math.cos(a) * 1.2 * s, rnd(0.3, 1.2), p.z + Math.sin(a) * 1.2 * s), v: new V(Math.cos(a) * sp, rnd(1.2, 3.4), Math.sin(a) * sp),
        s0: rnd(1.2, 2.0) * s, s1: rnd(4.2, 6.5) * s, t: 0, life: rnd(1.0, 1.8), r: rnd(0, 6), vr: rnd(-1, 1), c: col.setHSL(0.05, 0.12, rnd(0.36, 0.5)).clone(), a0: rnd(0.6, 0.85) });
    }
  }
  function chunksAt(p, n, s) {
    for (let i = 0; i < n; i++) {
      if (chunks.length >= 40) chunks.shift();
      const a = rnd(0, Math.PI * 2), sp = rnd(3, 9) * s;
      chunks.push({ p: new V(p.x, 0.4, p.z), v: new V(Math.cos(a) * sp, rnd(5, 11) * s, Math.sin(a) * sp), rot: new THREE.Euler(rnd(0, 6), rnd(0, 6), 0), w: new V(rnd(-9, 9), rnd(-9, 9), rnd(-9, 9)), s: rnd(0.25, 0.6) * s, t: 0, life: rnd(1.1, 1.7) });
    }
  }
  function drawImpacts(t, dt) {
    for (const [P, step] of [[flashPool, f => { f.t += dt; return f.t < f.life; }], [dustPool, d => {
      d.t += dt; const k = Math.exp(-dt * 3.2); d.v.x *= k; d.v.z *= k; d.v.y = d.v.y * k + dt * 0.3; d.p.addScaledVector(d.v, dt); d.r += d.vr * dt; return d.t < d.life; }]]) {
      P.list = P.list.filter(step);
      let n = 0;
      for (const f of P.list) {
        const u = f.t / f.life;
        if (P === flashPool) {
          const sz = f.s * (0.6 + 0.6 * ease(Math.min(1, u * 3)));
          tmpO.position.copy(f.p); tmpO.rotation.set(0, 0, 0); tmpO.scale.set(sz, 1, 1); tmpO.updateMatrix();
          tmpO.matrix.elements[4] = f.r;
          P.aA.array[n] = Math.pow(1 - u, 1.6);
          flashPool.im.setColorAt(n, f.c);
        } else {
          const sz = f.s0 + (f.s1 - f.s0) * ease(u);
          tmpO.position.copy(f.p); tmpO.rotation.set(0, 0, 0); tmpO.scale.set(sz, 1, 1); tmpO.updateMatrix();
          tmpO.matrix.elements[4] = f.r;
          P.aA.array[n] = f.a0 * Math.min(1, u * 8) * (1 - smooth(u));
          dustPool.im.setColorAt(n, f.c);
        }
        P.im.setMatrixAt(n, tmpO.matrix); n++;
      }
      P.im.count = n; P.im.instanceMatrix.needsUpdate = true; P.aA.needsUpdate = true; if (P.im.instanceColor) P.im.instanceColor.needsUpdate = true;
    }
    let n = 0;
    for (let i = chunks.length - 1; i >= 0; i--) {
      const c = chunks[i]; c.t += dt;
      if (c.t > c.life) { chunks.splice(i, 1); continue; }
      c.v.y -= 26 * dt; c.p.addScaledVector(c.v, dt);
      if (c.p.y < c.s * 0.2) { c.p.y = c.s * 0.2; c.v.y = Math.abs(c.v.y) * 0.3; c.v.x *= 0.6; c.v.z *= 0.6; c.w.multiplyScalar(0.6); }
      c.rot.x += c.w.x * dt; c.rot.y += c.w.y * dt; c.rot.z += c.w.z * dt;
      tmpO.position.copy(c.p); tmpO.rotation.copy(c.rot); tmpO.scale.setScalar(c.s * (1 - smooth((c.t - c.life + 0.3) / 0.3))); tmpO.updateMatrix();
      chunkIM.setMatrixAt(n++, tmpO.matrix);
    }
    chunkIM.count = n; chunkIM.instanceMatrix.needsUpdate = true;
  }
  const tubeIM = new THREE.InstancedMesh(tubeGeo, tubeMat, NT), tubeGlowIM = new THREE.InstancedMesh(tubeGlowGeo, pGlow, NT);
  const hatchIM = new THREE.InstancedMesh(hatchGeo, armMat, NT), hatchGlowIM = new THREE.InstancedMesh(hatchGlowGeo, pGlow, NT);
  for (const m of [tubeIM, tubeGlowIM, hatchIM, hatchGlowIM]) { m.frustumCulled = false; m.count = 0; group.add(m); }
  for (const m of [tubeGlowIM, hatchGlowIM]) m.setColorAt(0, col.set(0xffffff));

  // the cage: rails top and bottom (stretched to the side's length), posts at the corners, a hex face per side
  const wallMat = K.armor({ color: '#23181c', seam: '#ff4d5e', seamK: 1.1, rim: '#ff4d5e', rimK: 0.5, metal: 0.85, rough: 0.32, scale: 0.9, density: 0.5 });
  const railIM = new THREE.InstancedMesh(G.merge([[bx(1, 0.5, 0.55)], [bx(1, 0.12, 0.12), [0, 0, 0.32]]]), wallMat, 8);
  const postIM = new THREE.InstancedMesh(G.merge([[G.cbox(0.75, 1, 0.75, 0.12)], [G.cbox(1.05, 0.08, 1.05, 0.03), [0, 0.5, 0]], [G.horn(1.1, 0.28, 0.3, 4, 3), [0, 0.5, 0], [-Math.PI / 2, 0, 0]]]), wallMat, 4);
  const pipIM = new THREE.InstancedMesh(bx(0.34, 0.34, 0.34), pGlow, 6);
  // the bulkhead: a heavy plate along the bottom of each side, with vents and a warning stripe
  const plateIM = new THREE.InstancedMesh(G.merge([[G.cbox(1, 1, 0.42, 0.06)], ...[-0.3, -0.1, 0.1, 0.3].map(x => [bx(0.07, 0.35, 0.05), [x, 0.05, 0.23]])]), wallMat, 4);
  const stripeIM = new THREE.InstancedMesh(bx(1, 0.08, 0.05), pGlow, 4); stripeIM.setColorAt(0, col.set(0xffffff));
  const faceMat = K.own(new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uA: { value: 0 }, uDmg: { value: 0 }, uHit: { value: 0 }, uC: { value: C('#ff4d5e') } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false, fog: false,
    vertexShader: `varying vec2 vUv; varying vec2 vS; void main(){ vUv = uv; vS = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz)); gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uT, uA, uDmg, uHit; uniform vec3 uC; varying vec2 vUv; varying vec2 vS;
      float hex(vec2 p){ p.x *= 1.1547; p.y += mod(floor(p.x), 2.0) * 0.5; p = abs(fract(p) - 0.5); return abs(max(p.x * 1.5 + p.y, p.y * 2.0) - 1.0); }
      float h1(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){ vec2 p = vUv * vS * 0.9; float e = hex(p);
        float line = smoothstep(0.14, 0.0, e);
        vec2 cell = floor(vec2(p.x * 1.1547, p.y + mod(floor(p.x * 1.1547), 2.0) * 0.5));
        float flick = step(0.82, h1(cell + floor(uT * 7.0)));
        float scan = smoothstep(0.0, 0.08, abs(fract(vUv.y * 2.0 - uT * 0.9) - 0.5) - 0.42);
        // cracks: cells go dark and their edges white-hot as the words land
        float broke = step(1.0 - uDmg * 0.85, h1(cell * 1.7));
        float edge = 1.0 - smoothstep(0.0, 0.05, min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y)));
        float fadeTop = smoothstep(1.0, 0.75, vUv.y) * 0.6 + 0.4;
        float base = smoothstep(0.2, 0.17, vUv.y);   // the bulkhead plate covers the bottom
        vec3 c = uC * (line * (0.32 + flick * 0.3) * (1.0 - broke * 0.85) + 0.012 + scan * 0.06 + edge * 0.5) * fadeTop * (1.0 - base);
        c += vec3(1.0, 0.75, 0.7) * (broke * line * 0.5 + uHit * line * 0.3) * (1.0 - base);
        gl_FragColor = vec4(c * uA, 1.0); }`,
  }));
  const faceIM = new THREE.InstancedMesh(K.own(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0)), faceMat, 4);
  // the clock on the floor: a ring of segments that go out as the time runs down
  const clockMat = K.own(new THREE.ShaderMaterial({
    uniforms: { uF: { value: 1 }, uA: { value: 0 }, uN: { value: 24 }, uC: { value: C('#ff4d5e') }, uT: { value: 0 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uF, uA, uN, uT; uniform vec3 uC; varying vec2 vUv;
      void main(){ vec2 d = vUv - 0.5; float r = length(d) * 2.0; float a = fract(atan(d.x, -d.y) / 6.28318 + 1.0);
        float band = smoothstep(0.78, 0.8, r) * smoothstep(1.0, 0.97, r);
        float seg = step(0.12, fract(a * uN)) ;
        float on = step(a, uF);
        float low = uF < 0.3 ? 0.6 + 0.4 * sin(uT * 22.0) : 1.0;
        vec3 c = mix(vec3(1.0, 0.95, 0.9), uC, 0.35 + 0.65 * (1.0 - uF)) * band * seg * (on * 1.6 * low + 0.12);
        gl_FragColor = vec4(c * uA, 1.0); }`,
  }));
  const clockM = new THREE.Mesh(K.own(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)), clockMat);
  for (const m of [railIM, postIM, pipIM, faceIM, plateIM, stripeIM]) { m.frustumCulled = false; m.count = 0; group.add(m); }
  pipIM.setColorAt(0, col.set(0xffffff));
  clockM.visible = false; clockM.renderOrder = 4; group.add(clockM);
  faceIM.renderOrder = 6;

  // a tube landing: dust and sparks thrown along the floor, a ring, a red flash on the armour round it
  function slamFx(x, z, s = 1, hit = false) {
    v1.set(x, 0.12, z);
    // the foot hits: a white-hot flash at the contact and a wide orange bloom round it, a bright ring racing out along
    // the floor and a slower one of dust, dust rolling out lit by the flash, plating thrown up, sparks skidding away
    flashAt(v2.set(x, 0.9, z), 9 * s, hit ? '#ff6b78' : '#ffd2b8', 0.16);
    flashAt(v2.set(x, 0.4, z), Math.min(22, 20 * s), '#ff5a3c', 0.32);
    K.fx.shock(v1, hit ? RED : C('#ffe6d8'), 0.8 * s, 11 * s, 0.42, { w: 0.35, k: 1.5 });
    K.fx.shock(v1, C('#b7aca8'), 1.5 * s, 12 * s, 0.8, { w: 0.22, k: 0.7 });
    dustAt(v1, Math.round(12 * s), s);
    chunksAt(v1, Math.round(9 * s), Math.min(1.3, s));
    K.fx.burst(v2.set(x, 0.5, z), Math.round(80 * s), '#ffe2d6', { speed: 20 * s, up: 1.6, g: 18, life: 0.6, size: 0.36, floor: 0.05 });
    K.fx.burst(v2.set(x, 0.6, z), Math.round(30 * s), '#ff7a50', { speed: 11 * s, up: 5, g: 12, life: 0.9, size: 0.42, floor: 0.05 });
    K.fx.light(v2.set(x, 2.5, z), '#ff8a5e', 90 * s, 5, 34 * s);
    // the camera feels it by how near it lands: a kick near the lens, a tremor far off (Reduce shake scales both down)
    const d = Math.hypot(x - ctx.camPos.x, z - ctx.camPos.z);
    const k = clamp(1.3 - d / 26, 0.15, 0.85) * Math.min(1.4, s);
    ctx.juice.shake(k);
    if (d < 26) ctx.juice.stop(d < 15 ? 55 : 30);
    if (d < 15) ctx.juice.flash(0.1);
  }
  // what the pressure attacks show this frame (the animation fills it; pose() sets it for stills)
  //   tubes: [{ x, z, top, u (0 in the hatch .. 1 on the floor), s, red (0..1 the hatch's warning), hit }]
  //   wall:  { x, z, y0, h, r (half size), a (fade), f (time left 0..1), need, left, dmg (0..1), hit }
  const PR = { tubes: [], wall: null };
  function drawPressure(t) {
    let n = 0;
    for (const tb of PR.tubes) {
      if (n >= NT) break;
      const s = tb.s || 1, ky = (tb.top / TUBE_L) * clamp(tb.u, 0.001, 1);
      tmpO.position.set(tb.x, tb.top + 0.2, tb.z); tmpO.rotation.set(0, tb.spin || 0, 0); tmpO.scale.set(s, 1, s); tmpO.updateMatrix(); hatchIM.setMatrixAt(n, tmpO.matrix);
      hatchGlowIM.setMatrixAt(n, tmpO.matrix);
      hatchGlowIM.setColorAt(n, col.copy(RED).multiplyScalar(0.6 + (tb.red || 0) * (2.2 + Math.sin(t * 24 + n) * 0.8)));
      // the telegraph beam down to the floor, while the tube is still in its hatch; it pulses faster and goes white-hot
      // as the DODGE word's time runs out (tb.f: the share of the time left, null when not known), and flares as it drops
      const f = tb.f == null ? 1 - (tb.red || 0) * 0.5 : tb.f, late = 1 - f;
      const beamK = (tb.red || 0) * (1 - clamp((tb.u - 0.6) * 2.5, 0, 1)) * (0.32 + late * 0.55 + Math.sin(t * (14 + late * 30) + n) * (0.08 + late * 0.14)) + (tb.drop ? 0.9 : 0);
      tmpO.position.y = tb.top; tmpO.scale.set(s * (0.55 + late * 0.2), tb.top, s * (0.55 + late * 0.2)); tmpO.updateMatrix(); beamIM.setMatrixAt(n, tmpO.matrix);
      beamIM.setColorAt(n, col.copy(RED).lerp(WHITE, late * late * 0.45 + (tb.drop ? 0.4 : 0)).multiplyScalar(beamK));
      const land = tb.u >= 1 ? 0.35 : (tb.red || 0) * (1 - clamp(tb.u * 2, 0, 1));
      tmpO.position.set(tb.x, 0.07, tb.z); tmpO.rotation.set(0, t * (0.8 + late * 3) + n, 0); tmpO.scale.set(s, 1, s); tmpO.updateMatrix(); landIM.setMatrixAt(n, tmpO.matrix);
      landIM.setColorAt(n, col.copy(RED).lerp(WHITE, late * 0.3).multiplyScalar(land * (0.9 + late * 1.2 + Math.sin(t * (10 + late * 26)) * 0.3)));
      // the clock: a ring from 2.6 times the mark's size closing onto it, and the disc under it filling red
      const hang = tb.u <= 0 && (tb.red || 0) > 0;
      tmpO.position.y = 0.09; tmpO.rotation.set(0, 0, 0); tmpO.scale.setScalar(s * 1.95 * (1 + f * 1.8)); tmpO.updateMatrix(); closeIM.setMatrixAt(n, tmpO.matrix);
      closeIM.setColorAt(n, col.copy(WHITE).lerp(RED, 0.35 + late * 0.5).multiplyScalar(hang ? (tb.red || 0) * (0.9 + late * 1.1) : 0));
      tmpO.position.y = 0.06; tmpO.scale.setScalar(s * 1.9); tmpO.updateMatrix(); dangerIM.setMatrixAt(n, tmpO.matrix);
      dangerIM.setColorAt(n, col.copy(RED).multiplyScalar(hang ? (tb.red || 0) * (0.05 + late * late * 0.35) * (0.85 + Math.sin(t * (12 + late * 30)) * 0.15) : tb.u >= 1 ? 0.12 * (tb.flash || 0) : 0));
      tmpO.position.y = tb.top; tmpO.scale.set(s, ky, s); tmpO.updateMatrix();
      tubeIM.setMatrixAt(n, tmpO.matrix); tubeGlowIM.setMatrixAt(n, tmpO.matrix);
      tubeGlowIM.setColorAt(n, col.copy(tb.hit ? WHITE : RED).lerp(ctx.pal.a, tb.cool || 0).multiplyScalar(1.4 + (tb.flash || 0) * 3));
      n++;
    }
    for (const m of [tubeIM, tubeGlowIM, hatchIM, hatchGlowIM, beamIM, landIM, closeIM, dangerIM]) { m.count = n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    beamMat2.uniforms.uT.value = t;
    const w = PR.wall;
    const on = !!w && w.a > 0.01;
    for (const m of [railIM, postIM, faceIM, pipIM, plateIM, stripeIM]) m.count = 0;
    clockM.visible = on;
    if (!on) return;
    const r = w.r, len = r * 2 + 0.7, top = w.y0 + w.h;
    // sides: 0 front (toward the boss), 1 back (toward the camera), 2 left, 3 right
    const sides = [[0, -r, 0], [0, r, Math.PI], [-r, 0, Math.PI / 2], [r, 0, -Math.PI / 2]];
    sides.forEach(([dx, dz, ry], i) => {
      const lift = (1 - w.rise) * -w.h;
      for (let k = 0; k < 2; k++) {
        tmpO.position.set(w.x + dx, (k ? top : w.y0) + lift, w.z + dz); tmpO.rotation.set(0, ry, 0); tmpO.scale.set(len, 1, 1); tmpO.updateMatrix(); railIM.setMatrixAt(i * 2 + k, tmpO.matrix);
      }
      tmpO.position.set(w.x + dx, w.y0 + lift, w.z + dz); tmpO.scale.set(len - 0.2, w.h, 1); tmpO.updateMatrix(); faceIM.setMatrixAt(i, tmpO.matrix);
      tmpO.position.set(w.x + dx, w.y0 + lift + w.h * 0.1, w.z + dz); tmpO.scale.set(len - 0.3, w.h * 0.2, 1); tmpO.updateMatrix(); plateIM.setMatrixAt(i, tmpO.matrix);
      tmpO.position.set(w.x + dx * 1.07, w.y0 + lift + w.h * 0.17, w.z + dz * 1.07); tmpO.scale.set(len - 0.6, 1, 1); tmpO.updateMatrix(); stripeIM.setMatrixAt(i, tmpO.matrix);
      stripeIM.setColorAt(i, col.copy(RED).multiplyScalar(1.6 + (w.hit || 0) * 2 + (w.f < 0.3 ? Math.sin(t * 20) + 1 : 0)));
    });
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz], i) => {
      tmpO.position.set(w.x + sx * r, w.y0 + (1 - w.rise) * -w.h, w.z + sz * r); tmpO.rotation.set(0, 0, 0); tmpO.scale.set(1, w.h + 0.6, 1); tmpO.updateMatrix(); postIM.setMatrixAt(i, tmpO.matrix);
    });
    // a pip over the front wall for every word still needed, lit white, the broken ones dark red
    const np = Math.min(6, w.need);
    for (let i = 0; i < np; i++) {
      tmpO.position.set(w.x + (i - (np - 1) / 2) * 0.62, top + 1.0 + (1 - w.rise) * -w.h, w.z - r); tmpO.rotation.set(t * 1.5 + i, 0.6, 0); tmpO.scale.setScalar(i < w.left ? 1 : 0.7); tmpO.updateMatrix(); pipIM.setMatrixAt(i, tmpO.matrix);
      pipIM.setColorAt(i, i < w.left ? col.set('#ffd9d9').multiplyScalar(2.2 + Math.sin(t * 8 + i) * 0.4) : col.copy(RED).multiplyScalar(0.25));
    }
    railIM.count = 8; postIM.count = 4; faceIM.count = 4; pipIM.count = np; plateIM.count = 4; stripeIM.count = 4;
    for (const m of [railIM, postIM, faceIM, pipIM, plateIM, stripeIM]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    faceMat.uniforms.uT.value = t; faceMat.uniforms.uA.value = w.a * (0.75 + (w.f < 0.3 ? 0.25 * Math.sin(t * 20) : 0)); faceMat.uniforms.uDmg.value = w.dmg || 0; faceMat.uniforms.uHit.value = w.hit || 0;
    wallMat.userData.u.uSeam.value.copy(RED).multiplyScalar(1 + (w.hit || 0) * 2 + (w.f < 0.3 ? Math.sin(t * 20) * 0.6 + 0.6 : 0));
    clockM.position.set(w.x, 0.08, w.z); clockM.scale.setScalar(r * 2 + 3.4);
    clockMat.uniforms.uF.value = clamp(w.f, 0, 1); clockMat.uniforms.uA.value = w.a; clockMat.uniforms.uT.value = t;
  }

  // ---------- tube slam and wall trap: the animation (from the fight's events, so viewers see the same) ----------
  //   windup tubes { ms, n, every }   the charge: the eye and the hatches go red, the bot sweeps across the front, and
  //                                   hatch i opens at 0.9 + i * every s, where the rules light tube i's DODGE word
  //   attack tube { i, hit }          tube i drops: where it was aimed (the bot already gone) or onto the bot (hit)
  //   windup crash / block, blockFail the charge lands: four hatches round the bot drop together
  //   windup wall { ms, need }        the cage rises round the bot and closes over ms
  //   attack wall { brick | broke | crushed, left }
  const TB = { on: false, t0: 0, n: 0, every: 1, list: [], ring: [], endAt: 0 };
  const WL = { on: false, t0: 0, len: 1, need: 4, left: 4, x: 0, z: 0, r: 4.8, hit: 0, end: '', endT: 0, f: 1, snapF: null };
  let posed = false, laneC = null, laneTo = null, ringSide = 1, chaseSide = 1;
  const LANE_HOME = 11.25;
  const SPOT_KIND = ['chase', 'ring', 'chase', 'lens', 'chase', 'ring', 'lens'];
  // the camera's ground frame (where it is, which way it looks on the floor, its right), from the camera to Art's bot
  const camFrame = (fw, rt) => { ctx.bot.at(v5); fw.set(v5.x - ctx.camPos.x, 0, v5.z - ctx.camPos.z).normalize(); rt.set(-fw.z, 0, fw.x); };
  const lensSpot = (h, fw, rt) => { camFrame(fw, rt); h.x = ctx.camPos.x + fw.x * 12.5 + rt.x * h.side * 4.4; h.z = ctx.camPos.z + fw.z * 12.5 + rt.z * h.side * 4.4; };
  function tubeSpot(i) {
    const k = SPOT_KIND[i % SPOT_KIND.length];
    // where Art's bot is now: by the time the word is typed it has flown on, so the tube slams down just behind it
    // (a step behind it on its path and to one side of the camera's line to it, so the tube never hides the bot)
    if (k === 'chase') {
      camFrame(v3, v4); chaseSide = -chaseSide;
      const x = art.x - botVel.x * 0.3 + v4.x * chaseSide * rnd(3.2, 4.2), z = art.z - botVel.z * 0.3 + v4.z * chaseSide * rnd(3.2, 4.2);
      return { x, z, top: 10, s: 0.9 };
    }
    // beside the tower (the right side stays nearer it: the chat and camera slot float over the right of the stream)
    if (k === 'ring') { ringSide = -ringSide; return ringSide < 0 ? { x: -rnd(12.5, 16), z: rnd(3, 11), top: 13, s: 1 } : { x: rnd(9.5, 12), z: rnd(0, 7), top: 13, s: 1 }; }
    // just in front of the camera, on the left of the frame (clear of the bot and of the chat on the right): its hatch
    // rides along with the camera until it drops
    const h = { top: 11, s: 1.05, lens: true, side: -1, x: 0, z: 0 };
    lensSpot(h, v3, v4);
    return h;
  }
  function hatchAt(i, sp, t) { const h = { i, ...sp, born: t, state: 'hang', u: 0, aimT: 0, hitT: 0, hit: false, a: 0 }; TB.list.push(h); sfx('hatch'); return h; }
  function dropTube(h, hit, t) {
    if (h.state !== 'hang') return;
    h.hit = hit;
    if (hit) { h.from = { x: h.x, z: h.z }; h.state = 'aim'; h.aimT = t; h.top = Math.min(h.top, 8); }
    else { h.state = 'drop'; h.hitT = t; sfx('tubeDrop'); }
  }
  function tubeLand(h, t) {
    h.state = 'stand'; h.hitT = t; h.u = 1;
    const k = h.lens ? 1.5 : h.s * (h.crash ? 1.1 : 1);
    slamFx(h.x, h.z, k, h.hit);
    // near the lens: dust thrown at the camera
    if (h.lens) K.fx.burst(v1.set(h.x, 1, h.z), 50, '#b8bec8', { speed: 9, up: 3, g: 4, life: 0.9, size: 0.7, drag: 1.5, dir: v2.copy(ctx.camPos).sub(v1).normalize(), dirK: 0.7 });
    sfx(h.lens ? 'tubeLens' : 'tubeSlam', h.hit ? 1 : 0);
  }
  function endTubes() {
    TB.on = false; TB.list.forEach(h => { if (h.state === 'hang') { h.state = 'up'; h.hitT = nowT; } });
    if (!TB.orbit && laneC != null) laneTo = LANE_HOME;
    if (TB.pinned) { ctx.bot.goTo(null); TB.pinned = false; }
    TB.orbit = false;
  }
  function endWall() { WL.on = false; WL.end = ''; if (WL.held) { ctx.bot.goTo(null); WL.held = false; } else if (laneC != null) laneTo = LANE_HOME; }
  function pressureEvent(n, d, t) {
    if (n === 'windup' && d.kind === 'tubes') {
      TB.on = true; TB.t0 = t; TB.n = d.n || 6; TB.every = (d.every || 1000) / 1000; TB.list = TB.list.filter(h => h.state !== 'hang'); TB.endAt = 0;
      TB.ids = new Map(); TB.nextI = 0; TB.left = new Map(); TB.crash = false;
      laneC = laneC == null ? clamp(art.x, -10, 13) : laneC;
      // the bot circles the boss while the tubes come down (sb-bots.js orbit): across the front of the tower and round to
      // the far side, higher than it flies in the lane so the camera sees the floor round it; without it, it sweeps across the front
      TB.orbit = !!(ctx.bot && ctx.bot.orbit) && !!ctx.bot.orbit({ dir: art.x > 0 ? -1 : 1, secs: d.ms / 1000 + 0.4, arc: 1.85, lift: 3.4, fire: true });
      if (TB.orbit) laneTo = null;
      // the camera: a wide of the hatches opening, then it chases the bot round the tower until the charge lands
      if (shots.slam) { shots.slam.parts[1].len = d.ms / 1000 + 1.5; ctx.want('slam'); camAskT = t; }
      sfx('servo', 0.6); screenRed = Math.max(screenRed, 0.6);
    }
    if (n === 'attack' && d.kind === 'tube') {
      let h = TB.list.find(x => x.i === d.i && x.state === 'hang' && !x.crash);
      if (!h) h = hatchAt(d.i, tubeSpot(d.i), t);
      dropTube(h, !!d.hit, t);
    }
    if (n === 'windup' && d.kind === 'crash') {
      // the charge comes down as four tubes round the bot at once; the bot holds still under them until it lands
      ctx.bot.at(v5);
      const cx = v5.x, cz = v5.z;
      if (ctx.bot.goTo) { ctx.bot.goTo({ x: cx, z: cz, lift: 3 }); TB.pinned = true; }
      // (two each side of the camera's line to the bot, so none of them hides it)
      camFrame(v3, v4);
      [1.05, 2.1, -1.05, -2.1].forEach((a, k) => { const fx = Math.cos(a), sx = Math.sin(a); const h = hatchAt(100 + k, { x: cx + (v3.x * fx + v4.x * sx) * 4.4, z: cz + (v3.z * fx + v4.z * sx) * 4.4, top: 9.5, s: 0.95 }, t); h.crash = true; });
      eyeCharge = { t0: t, len: d.ms / 1000 }; TB.crash = true;
    }
    if ((n === 'block' || n === 'blockFail' || n === 'cancel') && d.attack === 'crash') {
      for (const h of TB.list.filter(x => x.crash && x.state === 'hang')) { if (n === 'cancel') { h.state = 'up'; h.hitT = t; } else { h.state = 'drop'; h.hitT = t; h.hit = n === 'blockFail'; } }
      if (n !== 'cancel') { ctx.bot.at(v5); K.fx.shock(v1.set(v5.x, 0.15, v5.z), n === 'blockFail' ? RED : C('#3ee6ff'), 1, 11, 0.6); headKbV += 3; sfx('tubeDrop'); }
      eyeCharge = null; TB.endAt = t + 0.9;
    }
    if (n === 'windup' && d.kind === 'wall') {
      Object.assign(WL, { on: true, t0: t, len: d.ms / 1000, need: d.need || 4, left: d.need || 4, x: art.x, z: art.z, r: 4.8, hit: 0, end: '', endT: 0, f: 1, snapF: null });
      // the bot holds still in the cage (sb-bots.js goTo); without it, its lane closes on it
      WL.held = !!(ctx.bot && ctx.bot.goTo);
      if (WL.held) ctx.bot.goTo({ x: art.x, z: art.z, lift: 1.6 }); else { laneC = laneC == null ? art.x : laneC; laneTo = clamp(art.x, -8, 12); }
      if (shots.trap) { shots.trap.len = d.ms / 1000 + 1.2; ctx.want('trap'); }
      sfx('wallRise'); K.fx.shock(v1.copy(art).setY(0.12), RED, 1, 7, 0.5);
    }
    if (n === 'attack' && d.kind === 'wall' && WL.on) {
      if (d.left != null) WL.left = d.left;
      v1.set(WL.x, 3.4, WL.z - WL.r);
      if (d.brick) { WL.hit = 1; K.fx.burst(v1, 26, '#ffc0c0', { speed: 8, g: 6, life: 0.5, size: 0.26 }); K.fx.light(v1, '#ff6b5e', 25, 8, 12); sfx('wallHit', WL.need - WL.left); }
      if (d.broke) { WL.end = 'broke'; WL.endT = t; if (WL.held) { ctx.bot.goTo(null); WL.held = false; } K.fx.burst(v1, 110, '#ffd0d0', { speed: 17, g: 9, life: 0.8, size: 0.32, dir: v2.set(0, 0.2, -1), dirK: 0.6 }); K.fx.burst(v1, 60, '#ffffff', { speed: 22, g: 6, life: 0.4, size: 0.24 }); K.fx.shock(v1, WHITE, 0.6, 8, 0.5, { flat: false, face: ctx.camPos }); K.fx.light(v1, '#ffffff', 50, 6, 20); ctx.juice.shake(0.35); bigFlash = 0.5; sfx('wallBreak'); }
      if (d.crushed) { WL.end = 'crushed'; WL.endT = t; v1.set(WL.x, 3, WL.z); K.fx.burst(v1, 80, '#ff6b78', { speed: 14, g: 8, life: 0.7, size: 0.32 }); K.fx.shock(v2.set(WL.x, 0.12, WL.z), RED, 1, 8, 0.6); K.fx.light(v1, '#ff4d5e', 60, 5, 18); ctx.juice.shake(0.6); sfx('wallCrush'); }
    }
    if (n === 'phase' || n === 'stagger' || n === 'finish' || n === 'win' || n === 'lose' || n === 'finishFail') {
      if (TB.on || TB.list.length) endTubes();
      if (WL.on) { WL.end = WL.end || 'fade'; WL.endT = WL.endT || t; }
      eyeCharge = null;
    }
  }
  let eyeCharge = null;
  let camAskT = -9;
  // Art's bot's speed over the floor, smoothed (the chase camera leads it by this)
  const botVel = new V(), botLast = new V();
  let botSeen = false;
  function pressureUpdate(t, dt) {
    if (dt > 0) {
      ctx.bot.at(v5);
      if (botSeen) { v4.copy(v5).sub(botLast).divideScalar(dt); v4.y = 0; if (v4.length() > 60) v4.set(0, 0, 0); botVel.lerp(v4, Math.min(1, dt * 8)); }
      botLast.copy(v5); botSeen = true;
    }
    // keep the boss's shot up while a tube slam or a wall runs longer than asked (Slow mo, a slow typist): asking again
    // while it plays changes nothing, and once it has ended the director takes it back
    if (t - camAskT > 1.2 && (TB.on || (WL.on && !WL.end))) {
      camAskT = t;
      if (WL.on && shots.trap) { shots.trap.len = Math.max(1.5, (1 - WL.f) * 0 + WL.f * WL.len + 1.2); ctx.want('trap'); }
      // (the chase alone, never the opening wide again: while the slam shot plays the director turns this down)
      else if (TB.on && !TB.crash && shots.slamChase) ctx.want('slamChase');
    }
    // the bot's lane: it sweeps across the front of the tower while the tubes come down, holds still in the cage,
    // and eases home after (never a jump: the lane moves at most 16 units a second)
    if (TB.on && !TB.orbit) laneTo = 10 * Math.cos((t - TB.t0) * 2 * Math.PI / 6.8);
    else if (WL.on && !WL.end && !WL.held) laneTo = clamp(WL.x, -8, 12);
    if (laneTo != null) {
      if (laneC == null) laneC = art.x;
      laneC += clamp(laneTo - laneC, -16 * dt, 16 * dt);
      laneOver = posed && laneOver ? laneOver : [laneC - 0.3, laneC + 0.3];
      if (!TB.on && !WL.on && Math.abs(laneC - LANE_HOME) < 0.05) { laneTo = null; laneC = null; if (!posed) laneOver = null; }
    }
    // tubes: the hatches open in turn as the charge builds; the rules drop them
    if (TB.on) {
      const due = Math.floor((t - TB.t0 - 0.9) / TB.every);
      for (let i = 0; i <= Math.min(due, TB.n - 1); i++) if (!TB.list.some(h => h.i === i)) hatchAt(i, tubeSpot(i), t);
      if (TB.endAt && t > TB.endAt) endTubes();
      if (t - TB.t0 > 30) endTubes();
    }
    for (const h of TB.list) {
      h.a = Math.min(1, h.a + dt * 5);
      if (h.state === 'hang') {
        h.red = clamp((t - h.born) / 0.5, 0, 1);
        // the share of the DODGE word's time left (from the fight's snapshot, run on between snapshots)
        const L = TB.left && TB.left.get(h.i);
        h.f = L ? clamp((L.left - (t - L.at) * 1000) / L.total, 0, 1) : null;
        if (h.lens) { const x = h.x, z = h.z; lensSpot(h, v3, v4); h.x = x + (h.x - x) * Math.min(1, dt * 6); h.z = z + (h.z - z) * Math.min(1, dt * 6); }
      }
      if (h.state === 'aim') { const e = smooth((t - h.aimT) / 0.12); h.x = h.from.x + (art.x - h.from.x) * e; h.z = h.from.z + (art.z - h.from.z) * e; if (e >= 1) { h.state = 'drop'; h.hitT = t; sfx('tubeDrop'); } }
      // the drop: 0.14 s, fast enough to hit hard and long enough to be seen coming down
      if (h.state === 'drop') { h.u = easeIn((t - h.hitT) / 0.14); if (h.u >= 1) tubeLand(h, t); }
      if (h.state === 'stand' && t - h.hitT > 0.55) { h.state = 'up'; h.hitT = t; }
      if (h.state === 'up') { const e = clamp((t - h.hitT) / 0.35, 0, 1); h.u = Math.min(h.u, 1 - ease(e)); h.a = 1 - e; h.red = 0; if (e >= 1) h.gone = true; }
    }
    TB.list = TB.list.filter(h => !h.gone);
    if (!posed) {
      PR.tubes = TB.list.map(h => ({ x: h.x, z: h.z, top: h.top + (1 - ease(h.a)) * 2, u: h.u, s: h.s * (0.4 + 0.6 * ease(h.a)), red: h.red * (h.state === 'hang' || h.state === 'aim' || h.state === 'drop' ? 1 : 0), f: h.state === 'hang' ? h.f : 0, drop: h.state === 'drop', hit: h.hit && h.state !== 'hang', flash: h.state === 'stand' ? Math.max(0, 1 - (t - h.hitT) * 3) : 0, cool: h.state === 'up' ? 1 : 0, spin: (h.born * 3 + t * 0.6) % 6.28 }));
    }
    drawImpacts(t, dt);
    // the cage
    if (WL.on) {
      WL.x += (art.x - WL.x) * Math.min(1, dt * 3); WL.z += (art.z - WL.z) * Math.min(1, dt * 3);
      const f = WL.snapF != null ? WL.snapF : clamp(1 - (t - WL.t0) / WL.len, 0, 1);
      WL.f += (f - WL.f) * Math.min(1, dt * 8);
      WL.hit = Math.max(0, WL.hit - dt * 4);
      let r = 4.8 - 3.0 * Math.pow(1 - WL.f, 1.4), a = 1, rise = ease((t - WL.t0) / 0.45);
      if (WL.end) {
        const e = clamp((t - WL.endT) / (WL.end === 'crushed' ? 0.7 : 0.5), 0, 1);
        if (WL.end === 'broke') { r += ease(e) * 7; a = 1 - e; }
        if (WL.end === 'crushed') { r = 1.75 - smooth(Math.min(1, (t - WL.endT) / 0.1)) * 0.6; a = 1 - pulse(e, 0.5, 1); }
        if (WL.end === 'fade') a = 1 - e;
        if (e >= 1) endWall();
      }
      if (!posed) PR.wall = WL.on ? { x: WL.x, z: WL.z, y0: 0, h: 8, r, a, f: WL.f, need: WL.need, left: WL.left, dmg: 1 - WL.left / WL.need, rise, hit: WL.hit + (WL.end === 'broke' ? 1 : 0) } : null;
    } else if (!posed) PR.wall = null;
    // the eye charges while the tubes come down
    if (TB.on || eyeCharge) { screenRed = Math.max(screenRed, 0.25 + 0.15 * Math.sin(t * 9)); if (Math.random() < dt * 30) { eye.getWorldPosition(v1); K.fx.suck(v1, 3.5, 1, '#ff6b78', 0.4, 0.25); } }
  }
  // ---------- the finisher, "exit 0" (30 Nov 2026, reworked on Gid's notes) ----------
  // Art's bot types "> exit 0" and its cursor becomes a sword in its right hand: its own beat, before any cut. It cuts the
  // left forearm off at the elbow and the right arm off at the shoulder, each cut a clear pass of the blade with the part
  // falling away, hot cut faces and sparks. It lands, and the Compiler gathers what it has left into its eye (the lens in
  // the CPU housing on top, its control unit): power runs up the cables and the heat pipes, rings close on the lens and
  // its blades shut to a slit. It fires a beam straight at the bot; the bot leaps into it with the sword held out in front,
  // the beam splits in two round the blade, and the bot drives the sword into the eye (slow motion, a hit-stop, a cut-in,
  // light bursting from the wound). It drops back and lands facing the camera in a pose while the first cracks and light
  // leak out of the machine behind it; then a wide as the Compiler breaks apart piece by piece and explodes.
  // sb-scene.js runs the script (finisher below); each beat reaches event() as 'finisherBeat', the kill beat as 'win'.
  // text planes: one canvas each, made the first time the finisher runs
  function textPlane(str, color, h = 2) {
    const cv = document.createElement('canvas'), x = cv.getContext('2d'); cv.width = 1024; cv.height = 192;
    x.font = '600 120px monospace'; const w = Math.min(1000, x.measureText(str).width + 40);
    x.clearRect(0, 0, 1024, 192); x.fillStyle = color; x.shadowColor = color; x.shadowBlur = 24; x.textBaseline = 'middle'; x.fillText(str, (1024 - w) / 2 + 20, 100);
    const tex = K.own(new THREE.CanvasTexture(cv));
    const m = new THREE.Mesh(K.own(new THREE.PlaneGeometry(h * 1024 / 192, h)), K.own(new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false, side: THREE.DoubleSide })));
    m.visible = false; m.renderOrder = 7; group.add(m);
    return m;
  }
  let FT = null;   // the finisher's props, made on first use
  const SW_BL = 4.4, SW_TIP = 0.62 + SW_BL + 1.0;   // the blade's length and the tip's distance from the hand
  function finProps() {
    if (FT) return FT;
    FT = { exit: textPlane('> exit 0\u2588', '#9feaff', 0.7), code0: textPlane('exit code 0', '#e8fbff', 2.4) };
    // the cursor sword (Gid: held like a sword, hilt in the hand, from the bot's right side): the text cursor turned into
    // a blade. The group's origin is the hand; +y runs up the blade. Hilt: a pommel, a grip and the cursor's serif as the
    // crossguard; then a long white-hot blade with a point, in two cyan glows (bloom makes them a halo)
    const g = new THREE.Group(); g.visible = false; group.add(g);
    const core = K.glow('#e8fdff', 1.5), halo = K.glow('#7ff0ff', 1.0, { add: true, opacity: 0.2 }), edge = K.glow('#3ee6ff', 1.8);
    const hilt = new THREE.Group();
    hilt.add(new THREE.Mesh(G.merge([[bx(0.46, 0.46, 0.46), [0, -0.85, 0]], [bx(0.3, 1.05, 0.3), [0, -0.2, 0]], [bx(0.42, 0.55, 0.48), [0, 0.45, 0]]]), armMat), new THREE.Mesh(bx(2.3, 0.26, 0.34).translate(0, 0.45, 0), K.glow('#7ff0ff', 1.3)));
    const bladeGeo = (w, d) => G.merge([[bx(w, SW_BL, d), [0, SW_BL / 2, 0]], [K.own(new THREE.ConeGeometry(w * 0.72, 1.0, 4).rotateY(Math.PI / 4)), [0, SW_BL + 0.5, 0]]]);
    const blade = new THREE.Group(); blade.position.y = 0.62;
    blade.add(new THREE.Mesh(bladeGeo(0.46, 0.12), edge), new THREE.Mesh(bladeGeo(0.17, 0.15), core), new THREE.Mesh(bladeGeo(0.6, 0.26), halo));
    // the cursor block it starts as: a white block that blinks in the hand before the blade runs out of it
    const blink = new THREE.Mesh(bx(0.5, 0.95, 0.22).translate(0, 0.62 + 0.48, 0), K.glow('#ffffff', 2.4)); g.add(blink);
    g.add(hilt, blade);
    blade.children.forEach(m => { m.renderOrder = 9; });
    g.userData = { blade, hilt, blink, mats: blade.children.map(m => m.material) };
    FT.cursor = g;
    // the sword's trail: a ribbon from the blade's middle to its tip over the last few frames, so a cut reads as an arc
    const NTR = 16, trG = new THREE.BufferGeometry();
    trG.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NTR * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage));
    trG.setAttribute('aA', new THREE.BufferAttribute(new Float32Array(NTR * 2), 1).setUsage(THREE.DynamicDrawUsage));
    const idx = []; for (let i = 0; i < NTR - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } trG.setIndex(idx);
    const trM = K.own(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false, fog: false,
      vertexShader: 'attribute float aA; varying float vA; void main(){ vA = aA; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying float vA; void main(){ float a = vA * vA; gl_FragColor = vec4(mix(vec3(0.05, 0.6, 1.0), vec3(0.75, 1.0, 1.0), a * a) * a * 0.9, 1.0); }' }));
    const trail = new THREE.Mesh(trG, trM); trail.frustumCulled = false; trail.renderOrder = 7; trail.visible = false; group.add(trail);
    FT.trail = { m: trail, g: trG, n: NTR, s: [] };   // s: [{ a: V (blade middle), b: V (tip), t }]
    // the hot faces of a cut: a disc at the stump and one on the falling part, white-hot, cooling to orange then dark
    FT.hot = new THREE.InstancedMesh(K.own(new THREE.CircleGeometry(1, 24)), K.own(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false, fog: false,
      vertexShader: `varying vec2 vUv; varying vec3 vC; void main(){ vUv = uv; vC = vec3(1.0);
        #ifdef USE_INSTANCING_COLOR
          vC = instanceColor;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
      fragmentShader: 'varying vec2 vUv; varying vec3 vC; void main(){ float d = length(vUv - 0.5) * 2.0; float a = smoothstep(1.0, 0.8, d); gl_FragColor = vec4(vC * a * (0.7 + 0.6 * smoothstep(0.9, 0.0, d)), 1.0); }' })), 4);
    FT.hot.frustumCulled = false; FT.hot.count = 0; FT.hot.renderOrder = 6; FT.hot.setColorAt(0, col.set(0xffffff)); group.add(FT.hot);
    // light from the wound and from the cracks: thin cones that open away from where the light leaks, attached to the tower
    FT.rays = new THREE.InstancedMesh(K.own(new THREE.CylinderGeometry(1, 0.06, 1, 6, 1, true).translate(0, -0.5, 0).rotateX(Math.PI)), K.own(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false, fog: false,
      vertexShader: `varying vec2 vUv; varying vec3 vC; varying float vF; void main(){ vUv = uv; vC = vec3(1.0);
        #ifdef USE_INSTANCING_COLOR
          vC = instanceColor;
        #endif
        vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vec3 n = normalize(mat3(modelMatrix * instanceMatrix) * vec3(position.x, 0.0, position.z));
        vF = abs(dot(n, normalize(cameraPosition - wp.xyz)));
        gl_Position = projectionMatrix * viewMatrix * wp; }`,
      fragmentShader: 'varying vec2 vUv; varying vec3 vC; varying float vF; void main(){ float a = pow(vUv.y, 1.6) * pow(vF, 1.5); gl_FragColor = vec4(vC * a, 1.0); }' })), 30);
    FT.rays.frustumCulled = false; FT.rays.count = 0; FT.rays.renderOrder = 6; FT.rays.setColorAt(0, col.set(0xffffff)); tower.add(FT.rays);
    FT.rayL = [];   // { o: V (tower space), d: V, len, w, born, grow, k, c }
    // cracks over the machine's face: a network of jagged lines that runs out from the wound in the eye and from the cut
    // shoulders, revealed by uCrack (each segment has the distance along the crack from its start), glowing white-hot
    FT.crack = crackMesh(); tower.add(FT.crack);
    // armour plates and parts thrown off as it breaks apart (instanced, with their own bounce)
    FT.shards = new THREE.InstancedMesh(G.cbox(1, 1, 1, 0.12), frameMat, 40); FT.shards.frustumCulled = false; FT.shards.count = 0; group.add(FT.shards);
    FT.shardL = [];
    return FT;
  }
  function crackMesh() {
    const P = [], R = [], S = [], I = [];
    // the faces the cracks run over (tower space): the head, the screen and its bezel, the racks' fronts
    const zAt = (x, y) => {
      const ax = Math.abs(x);
      if (ax < 4.6 && y > 16.9 && y < 21.6) return T.z + 1.62;
      if (ax < 11.4 && Math.abs(y - T.y) < 6.1) return T.z + 0.9;
      if (ax < 12.9 && y > 2.9 && y < 17.3) return T.z + 1.04;
      if (ax > 13.4 && ax < 18 && y > 0.8 && y < 19.4) return T.z + 0.86;
      return null;
    };
    let n = 0;
    function walk(x, y, a, budget, r0, w0, depth) {
      let r = r0, w = w0;
      while (budget > 0) {
        const st = 0.45 + K.srnd() * 0.55;
        a += (K.srnd() - 0.5) * 1.1;
        const x1 = x + Math.cos(a) * st, y1 = y + Math.sin(a) * st;
        const z0 = zAt(x, y), z1 = zAt(x1, y1);
        if (z0 == null || z1 == null) return;
        const w1 = Math.max(0.045, w * 0.93), nx = -Math.sin(a), ny = Math.cos(a), z = Math.max(z0, z1) + 0.02;
        P.push(x - nx * w / 2, y - ny * w / 2, z, x + nx * w / 2, y + ny * w / 2, z, x1 - nx * w1 / 2, y1 - ny * w1 / 2, z, x1 + nx * w1 / 2, y1 + ny * w1 / 2, z);
        R.push(r, r, r + st, r + st); S.push(-1, 1, -1, 1);
        I.push(n, n + 1, n + 2, n + 1, n + 3, n + 2); n += 4;
        if (depth < 3 && K.srnd() < 0.1) walk(x1, y1, a + (K.srnd() < 0.5 ? -1 : 1) * (0.6 + K.srnd() * 0.6), budget * 0.55, r + st, w1 * 0.8, depth + 1);
        x = x1; y = y1; r += st; w = w1; budget -= st;
      }
    }
    // from the eye (outside the lens hood), the shoulders where the arms came off, and two hits on the glass
    const E0 = { x: T.x, y: T.y + T.h / 2 + 3.4 };
    for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2 + 0.3; walk(E0.x + Math.cos(a) * 2.75, E0.y + Math.sin(a) * 2.75, a, 12 + K.srnd() * 8, 0, 0.11, 0); }
    for (const sd of [-1, 1]) for (let k = 0; k < 2; k++) walk(T.x + sd * 15.7, 15.8, -Math.PI / 2 + (k - 0.5) * 0.7 + (sd < 0 ? 0.2 : -0.2), 9 + K.srnd() * 6, 4, 0.09, 0);
    for (const [x, y] of [[-5, 13.5], [6, 7.5]]) for (let k = 0; k < 3; k++) walk(x, y, k / 3 * Math.PI * 2 + 0.4, 5 + K.srnd() * 4, 6, 0.08, 1);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aR', new THREE.Float32BufferAttribute(R, 1)); g.setAttribute('aS', new THREE.Float32BufferAttribute(S, 1)); g.setIndex(I);
    K.own(g);
    const m = new THREE.Mesh(g, K.own(new THREE.ShaderMaterial({ uniforms: { uR: { value: 0 }, uT: { value: 0 }, uK: { value: 1 }, uC: { value: C('#3ee6ff') } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2,
      vertexShader: 'attribute float aR; attribute float aS; varying float vR; varying float vS; void main(){ vR = aR; vS = aS; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float uR, uT, uK; uniform vec3 uC; varying float vR; varying float vS;
        void main(){ float on = smoothstep(vR, vR - 0.6, uR - 0.0) ; on = 1.0 - on; if (uR < vR) discard;
          float core = 1.0 - abs(vS); core *= core;
          float front = smoothstep(2.5, 0.0, uR - vR);
          vec3 c = mix(uC, vec3(1.0), 0.2 + core * 0.45) * (0.3 + core * 0.55 + front * 0.6) * (0.85 + 0.15 * sin(uT * 23.0 + vR * 3.0));
          gl_FragColor = vec4(c * uK, 1.0); }` })));
    m.renderOrder = 5; m.visible = false; m.frustumCulled = false;
    return m;
  }
  // state of the finisher (scene clock times; -9 is "not yet")
  const FN = { on: false, beat: '', bt: 0, wreck: 0, exitT: -9, code0T: -9, cursorT: -9, chargeT: -9, fireT: -9, leapT: -9, stabT: -9, poseT: -9, breakT: -9, killT: -9,
    face: 'boss', sw: 'guard', swingT: -9, eyeDead: false, orb: null, beams: null, tip: new V(), hand: new V(), dir: new V(0, 1, 0), core: new V(), crackR: 0, crackTo: 0, rayT: 0, ringT: 0, arcT: 0, bk: null };
  const finEye = out => eye.getWorldPosition(out);
  const efV = new V(), finEyeFront = out => eye.getWorldPosition(out).add(efV.set(0, 0, 0.8).applyQuaternion(tower.quaternion));
  function finReset() {
    Object.assign(FN, { on: false, beat: '', wreck: 0, split: false, locked: false, cut: null, sinkCut: false, camAt: null, formed: false, cutAt: null, glassT: -9, exitT: -9, code0T: -9, cursorT: -9, chargeT: -9, fireT: -9, leapT: -9, stabT: -9, poseT: -9, breakT: -9, killT: -9, face: 'boss', sw: 'guard', swingT: -9, eyeDead: false, crackR: 0, crackTo: 0, bk: null });
    if (FN.orb) { FN.orb.pop(); FN.orb = null; }
    endBeams();
    if (FT) {
      for (const k of ['exit', 'code0']) FT[k].visible = false;
      FT.cursor.visible = false; FT.trail.m.visible = false; FT.trail.s.length = 0; FT.hot.count = 0; FT.rays.count = 0; FT.rayL.length = 0;
      FT.crack.visible = false; FT.shards.count = 0; FT.shardL.length = 0;
    }
    for (const a of arms) { a.cut = null; a.swingT = -9; a.grabT = -9; a.limp = 0; a.rod.visible = a.pist.visible = true; }
    if (pipesMesh) pipesMesh.visible = true;
    if (sinkFins) sinkFins.visible = true;
    tower.scale.setScalar(1);
  }
  const BEAM_RUN = 0.2;   // the beam's run from the eye to the blade, at full speed (Gid on v7: too much slow motion)
  // the push: the beam is sliced in two along the blade, the halves running on past the bot
  function splitBeam() {
    if (!FN.beams || FN.split) return;
    FN.split = true;
    const side = k => (from, to) => { from.copy(FN.tip); splitEnd(k, to); };
    FN.beams.push(K.fx.beam(FN.tip, FN.tip, '#ff2a3c', 0.2, 60, { grow: 0.25, follow: side(1) }), K.fx.beam(FN.tip, FN.tip, '#ff2a3c', 0.2, 60, { grow: 0.25, follow: side(-1) }));
  }
  function endBeams() { if (FN.beams) { for (const b of FN.beams) { b.life = 0.4; b.t = Math.max(b.t, 0.3); b.follow = null; } FN.beams = null; } }
  // a ray of light out of the machine (tower space): o the point, d the way it points
  function ray(o, d, len, w, k, c, grow = 0.25) { if (!FT || FT.rayL.length >= 30) return; FT.rayL.push({ o: o.clone(), d: d.clone().normalize(), len, w, k, c: C(c), born: nowT, grow }); }
  // a piece thrown off (world space): a plate of armour with its own spin and bounce
  function shard(p, v, s, life = 2.6) { if (!FT) return; if (FT.shardL.length >= 40) FT.shardL.shift(); FT.shardL.push({ p: p.clone(), v: v.clone(), s: s.clone(), r: new THREE.Euler(rnd(0, 6), rnd(0, 6), rnd(0, 6)), w: new V(rnd(-7, 7), rnd(-7, 7), rnd(-7, 7)), t: 0, life }); }
  // a cut: the forearm off at the elbow, or the whole arm off at the shoulder. The part falls on its own (update), and
  // both faces of the cut glow white-hot and cool
  // the top cut: the heatsink's fins come off the head in one slice, the cut line along the blade
  function cutSink(t) {
    FN.sinkCut = true; if (sinkFins) sinkFins.visible = false;
    ctx.juice.stop(95); ctx.juice.shake(0.6);
    const W2 = (x, y, z) => v1.set(x, y, z).applyMatrix4(tower.matrixWorld);
    for (let i = 0; i < 11; i++) shard(W2(T.x - 3.4 + i * 0.68, T.y + T.h / 2 + 6.85, T.z - 0.6), v2.set(rnd(-3, 3) + (i - 5) * 0.6, rnd(6, 11), rnd(1, 5)), v3.set(0.16, 1.7, 3.3));
    sinkPart(v4);
    K.fx.beam(v6.copy(v4).addScaledVector(FN.dir, -2.4), v5.copy(v4).addScaledVector(FN.dir, 2.4), '#fff0c0', 0.12, 0.3, { grow: 0.03 });
    K.fx.burst(v4, 90, '#ffe0c0', { speed: 15, g: 10, life: 0.8, size: 0.3 }); K.fx.burst(v4, 30, '#3ee6ff', { speed: 10, g: 6, life: 0.6, size: 0.26 });
    K.fx.light(v4, '#ffd0a0', 50, 5, 20); flashAt(v4, 3, '#ffb070', 0.12);
  }
  function cutArm(a, at, t) {
    const sh = a.shW.clone(), E = a.elbow.clone(), W = a.wrist.clone(), sd = a.sd;
    if (at === 'elbow') a.cut = { mode: 'elbow', t0: t, E, W, vE: new V(sd * 3, 2, 5), vW: new V(sd * 6, 6, 7), at: E.clone() };
    else a.cut = { mode: 'shoulder', t0: t, S: sh.clone(), E, W, vS: new V(sd * 7, 3, 4), vE: new V(sd * 5, 1, 5), vW: new V(sd * 3, -2, 6), at: sh.clone(), n0: E.clone().sub(sh).normalize() };
    a.rod.visible = a.pist.visible = false; a.limp = 1;
    const p = a.cut.at;
    ctx.juice.stop(85); ctx.juice.shake(0.55);   // the hit-stop on contact
    // the cut line: a white-hot slit along the blade where it crosses the part
    K.fx.beam(v6.copy(p).addScaledVector(FN.dir, -1.8), v5.copy(p).addScaledVector(FN.dir, 1.8), '#fff0c0', 0.12, 0.3, { grow: 0.03 });
    K.fx.burst(p, 110, '#ffe0c0', { speed: 17, g: 10, life: 0.9, size: 0.34 }); K.fx.burst(p, 40, '#3ee6ff', { speed: 11, g: 6, life: 0.6, size: 0.3 });
    K.fx.burst(p, 26, '#ff9a4d', { speed: 4, g: 14, life: 1.4, size: 0.36, end: 0.1 });   // molten drops
    K.fx.light(p, '#ffd0a0', 60, 5, 22);
    flashAt(p, 3.5, '#bff6ff', 0.12);
  }
  // the finale music follows the beats (sb-audio.js, the Compiler's cue): tension, suspense through the charge, the
  // release on the stab and the explosion
  const MUS = { charge: 'charge', leap: 'leap', stab: 'stab', pose: 'pose', breakup: 'break', detonate: 'boom' };
  function finBeat(name, t, quiet) {
    FN.on = true; FN.beat = name; FN.bt = t;
    const sfx = quiet ? () => {} : (n, a) => ctx.sfx(n, a);
    if (MUS[name]) sfx('cxMus', MUS[name]);
    const L = arms[0], R = arms[1];
    finProps();
    if (name === 'summon') { FN.exitT = t; FN.cursorT = t + 0.45; FN.face = 'boss'; FN.sw = 'guard'; FN.wreck = 0.6; weakT = Math.min(weakT, t - 1); }
    // the cuts (Gid's notes on v5): a, b and d each pass through their part; the bot squares up in front of the head between b and d
    if (name === 'dashA' || name === 'dashB' || name === 'dashD') { FN.face = name === 'dashD' ? 'cam' : 'boss'; FN.sw = 'raise'; sfx('servo', 0.5); }
    if (name === 'square') { FN.face = 'boss'; FN.sw = 'guard'; }
    for (const [bn, i] of [['cutA', 0], ['cutB', 1], ['cutD', 2]]) if (name === bn) { FN.cut = cutOf(i); FN.sw = 'swing'; FN.swingT = t - 0.02; FN.cutAt = { i, t: t + 0.075 }; }
    if (name === 'land') { FN.face = 'boss'; FN.sw = 'guard'; }
    if (name === 'charge') {
      FN.chargeT = t; FN.wreck = 0.85; screenRed = 1;
      FN.orb = K.fx.orb('#ff4d5e', out => finEyeFront(out));
    }
    if (name === 'fire') {
      FN.fireT = t; FN.sw = 'thrust';
      // Gid, 1 Dec 2026: no glow wider than the eye from the beam on: the charge orb goes, the iris drops to a small core
      if (FN.orb) { FN.orb.pop(); FN.orb.o.g.visible = false; FN.orb.o.dying = false; FN.orb = null; }
      // the beam: eye to the blade's tip, where it splits in two and runs on past the bot to the floor
      // Gid, 1 Dec 2026: the beam is seen travelling from the eye to the bot (BEAM_RUN on the scene clock, in slow motion),
      // the sword meets it dead centre, and only then does it split (finUpdate)
      const main = K.fx.beam(finEyeFront(v1), FN.tip, '#ff2a3c', 0.36, 60, { grow: BEAM_RUN, follow: (from, to) => { finEyeFront(from); to.copy(FN.tip); } });
      FN.beams = [main]; FN.split = false;
      headKbV += 4; towerKbV -= 1.5;
    }
    if (name === 'leap') { FN.leapT = t; splitBeam(); }
    if (name === 'crouch' || name === 'jump') { FN.face = 'boss'; FN.sw = 'guard'; }
    if (name === 'stab') {
      FN.stabT = t; FN.eyeDead = true; deathFx.eye = true; FN.wreck = 1; endBeams();
      if (FN.orb) { FN.orb.pop(); FN.orb.o.g.visible = false; FN.orb.o.dying = false; FN.orb = null; }
      finEyeFront(v1);
      // coloured light, not a white frame (Gid, 30 Nov 2026: the stab washed out): the blade's cyan and the eye's red,
      // so the eye and the blade going in stay readable through it
      K.fx.burst(v1, 18, '#bff6ff', { speed: 22, g: 4, life: 0.6, size: 0.24 }); K.fx.burst(v1, 40, '#3ee6ff', { speed: 14, g: 5, life: 1.1, size: 0.32 });
      K.fx.burst(v1, 50, '#ff4d5e', { speed: 10, g: 8, life: 1.1, size: 0.34 });
      K.fx.burst(v1, 24, '#ff4d5e', { speed: 26, g: 2, life: 0.35, size: 0.2 });   // a hard spray of sparks off the lens, no disc over the eye
      K.fx.light(v1, '#5fd8ff', 18, 3, 26);
      flashAt(v1, 1.1, '#5fd8ff', 0.08);
      // light bursts out of the wound, and the first cracks run out round the lens
      for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2 + rnd(-0.2, 0.2); ray(EYE0, v2.set(Math.cos(a) * rnd(0.5, 1.1), Math.sin(a) * rnd(0.5, 1.1), rnd(0.7, 1.4)), rnd(5, 9), rnd(0.1, 0.22), rnd(0.25, 0.4), k % 2 ? '#5fd8ff' : k % 4 ? '#ff6b78' : '#bff6ff', 0.18); }
      FN.crackTo = 7;
      headKbV += 10; towerKbV += 4;
    }
    if (name === 'drop') { FN.face = 'cam'; FN.sw = 'guard'; FN.camAt = null; }
    // the pose (Gid, 1 Dec 2026): the blade points straight at the camera, holds a beat, then flicks out to the side
    if (name === 'pose') { FN.poseT = t; FN.crackTo = 10; FN.face = 'cam'; FN.sw = 'aim'; FN.aimT = t; sfx('cxCrack'); }
    if (name === 'breakup') { FN.breakT = t; FN.crackTo = 60; FN.code0T = t + 0.2; FN.bk = { i: 0 }; }
    if (name === 'detonate') {
      FN.killT = t;
      FN.core.set(T.x, T.y + T.h / 2 + 3.4, T.z + 1.6).applyMatrix4(tower.matrixWorld);
    }
  }
  // where a split half of the beam ends: on past the bot, angled out round it, down to the floor or 40 units on
  function splitEnd(k, out) {
    finEyeFront(v4); v5.copy(FN.tip).sub(v4).normalize();
    // split across the camera's view, so both halves read: the axis is square to the beam and to the line of sight
    v3.copy(FN.tip).sub(ctx.camPos).normalize(); v2.crossVectors(v5, v3).normalize();
    const lp = FN.leapT > 0 ? smooth((nowT - FN.leapT) / 0.9) : 0, ang = 0.13 + lp * 0.13;
    v5.multiplyScalar(Math.cos(ang)).addScaledVector(v2, k * Math.sin(ang)).normalize();
    let len = 40; if (v5.y < -0.05) len = Math.min(len, (FN.tip.y - 0.1) / -v5.y);
    return out.copy(FN.tip).addScaledVector(v5, len);
  }
  // the sword: where the hand is and which way the blade points, from the bot's body and which way it faces
  const swF2 = new V(), swR2 = new V();
  const SWq = new THREE.Quaternion(), swUp = new V(0, 1, 0), swB = new V(), swF = new V(), swR = new V(), swD = new V(), swH = new V(), swRaise = new V(), swLow = new V();
  function swordFrame(t, dt) {
    const S = FT.cursor;
    ctx.artAim(swB);
    finEye(v1);
    if (FN.face === 'cam' && !FN.camAt && t - FN.bt > 0.1) FN.camAt = ctx.camPos.clone();
    if (FN.face === 'cam') { const cp = FN.camAt || ctx.camPos; swF.set(cp.x - swB.x, 0, cp.z - swB.z).applyAxisAngle(swUp, -0.4); }
    else if (FN.face === 'away') swF.set(swB.x - v1.x, 0, swB.z - v1.z);
    else if (FN.face === 'travel' && botVel.lengthSq() > 9) swF.set(botVel.x, 0, botVel.z);
    else swF.set(v1.x - swB.x, 0, v1.z - swB.z);
    swF.normalize(); swR.set(-swF.z, 0, swF.x);
    const mode = FN.sw;
    swRaise.copy(swUp).multiplyScalar(0.85).addScaledVector(swF, -0.35).addScaledVector(swR, 0.4).normalize();
    swLow.copy(swUp).multiplyScalar(-0.55).addScaledVector(swF, 0.55).addScaledVector(swR, -0.6).normalize();
    let snap = false;
    if (mode === 'swing') {
      // a cut (Gid, 1 Dec 2026): the blade sweeps round the bot as seen on screen, from one hour of a clock face to another
      // (SLASH below), the hand close to the body. The bot is placed so the part lies along the blade at the moment of the
      // cut (u = SL_C), and the blade leans into the picture just enough to reach the part's depth
      const u = smooth((t - FN.swingT) / SWING), cut = FN.cut;
      swF2.set(swB.x - ctx.camPos.x, 0, swB.z - ctx.camPos.z).normalize(); swR2.set(-swF2.z, 0, swF2.x);
      const a = cut ? cut.a0 + (cut.a1 - cut.a0) * u : 2 - u * 2;
      v6.copy(swR2).multiplyScalar(Math.cos(a)).addScaledVector(swUp, Math.sin(a));
      swH.copy(swB).addScaledVector(v6, 0.55).addScaledVector(swUp, 0.1);
      let kz = 0;
      if (cut) { cut.part(v5).sub(swH); kz = clamp(v5.dot(swF2) / (v5.length() || 1), -0.7, 0.7); }
      swD.copy(v6).multiplyScalar(Math.sqrt(1 - kz * kz)).addScaledVector(swF2, kz).normalize(); snap = true;
      if (t - FN.swingT > 0.5) FN.sw = 'guard';
    } else if (mode === 'raise') {
      swH.copy(swB).addScaledVector(swR, 1.1).addScaledVector(swUp, 0.6); swD.copy(swRaise);
    } else if (mode === 'thrust') {
      swH.copy(swB).addScaledVector(swF, 1.0).addScaledVector(swR, 0.5).addScaledVector(swUp, 0.15);
      swD.copy(finEyeFront(v2)).sub(swH).normalize();
    } else if (mode === 'aim' || mode === 'flourish' || mode === 'rest') {
      // the pose: the hand out in front, the blade pointing at the lens; then a flick of the blade out to the bot's right,
      // low, the tip past it toward the floor (the flick snaps; the rest just breathes)
      if (mode === 'aim' && t - FN.aimT > 0.6) { FN.sw = 'flourish'; FN.swingT = t; ctx.sfx('whoosh', 1.2); }
      const u = FN.sw === 'flourish' ? smooth((t - FN.swingT) / 0.22) : FN.sw === 'rest' ? 1 : 0;
      const cp = FN.camAt || ctx.camPos;
      swH.copy(swB).addScaledVector(swR, 0.8 + 0.75 * u).addScaledVector(swUp, 0.25 - 0.6 * u).addScaledVector(swF, 0.9 - 0.6 * u);
      v3.copy(cp).sub(swH).normalize();
      // Gid, 1 Dec 2026: held out to the bot's side, angled down about 45 degrees, a little toward the camera so it reads
      swD.copy(v3).lerp(v2.copy(swUp).multiplyScalar(-0.68).addScaledVector(swR, 0.7).addScaledVector(swF, 0.2), u).normalize();
      swD.y += Math.sin(t * 1.7) * 0.012; snap = mode === 'flourish';
      if (FN.sw === 'flourish' && t - FN.swingT > 0.4) FN.sw = 'rest';
    } else {
      // the guard: the hand out to the right of the body and a little forward, the blade forward and up at the eye
      swH.copy(swB).addScaledVector(swR, 1.25).addScaledVector(swF, 0.35).addScaledVector(swUp, -0.35);
      const lift = 0.62 + Math.sin(t * 2.2) * 0.03;
      swD.copy(swF).multiplyScalar(Math.cos(lift)).addScaledVector(swR, 0.12); swD.y = Math.sin(lift); swD.normalize();
    }
    // the stab: the blade stays in the eye while the bot hangs on it
    if (FN.stabT > 0 && FN.beat === 'stab') { swD.copy(finEye(v2)).sub(swH).normalize(); }
    // through the swing the blade draws over the part it cuts, so it reads as passing through it, not hidden inside it
    const over = mode === 'swing'; if (S.userData.over !== over) { S.userData.over = over; S.userData.mats.forEach(m => { m.depthTest = !over; }); }
    const k = snap ? 1 : 1 - Math.exp(-dt * 16);
    S.position.lerp(swH, k);
    SWq.setFromUnitVectors(swUp, swD);
    S.quaternion.slerp(SWq, k);
    FN.hand.copy(S.position); FN.dir.set(0, 1, 0).applyQuaternion(S.quaternion);
    FN.tip.copy(FN.hand).addScaledVector(FN.dir, 0.62 + (SW_BL + 1.0) * S.userData.blade.scale.y);
    // the blade never goes through the floor (Gid on v9, the ending pose): if the tip would dip under it, the blade tilts up
    // just enough, keeping its heading, so the pose reads the same
    const bl = 0.62 + (SW_BL + 1.0) * S.userData.blade.scale.y, minY = 0.8;
    if (FN.tip.y < minY && bl > 1) {
      const dy = clamp((minY - FN.hand.y) / bl, -1, 0.98), hz = Math.sqrt(1 - dy * dy), hl = Math.hypot(FN.dir.x, FN.dir.z) || 1;
      FN.dir.set(FN.dir.x / hl * hz, dy, FN.dir.z / hl * hz);
      S.quaternion.setFromUnitVectors(swUp, FN.dir);
      FN.tip.copy(FN.hand).addScaledVector(FN.dir, bl);
    }
  }
  function trailFrame(t) {
    const tr = FT.trail, s = tr.s;
    const fast = FN.sw === 'swing' || (FN.sw === 'flourish' && nowT - FN.swingT < 0.25) || (FN.leapT > 0 && FN.stabT < 0);
    if (FT.cursor.visible && fast) s.unshift({ a: FN.hand.clone().addScaledVector(FN.dir, 4.2), b: FN.tip.clone(), t });
    while (s.length && (s.length > tr.n || t - s[s.length - 1].t > 0.18)) s.pop();
    tr.m.visible = s.length > 1;
    if (!tr.m.visible) return;
    const P = tr.g.attributes.position.array, A = tr.g.attributes.aA.array;
    for (let i = 0; i < tr.n; i++) {
      const q = s[Math.min(i, s.length - 1)], f = i < s.length ? Math.max(0, 1 - (t - q.t) / 0.18) * (1 - i / tr.n) : 0;
      P.set([q.a.x, q.a.y, q.a.z, q.b.x, q.b.y, q.b.z], i * 6); A[i * 2] = f * 0.35; A[i * 2 + 1] = f;
    }
    tr.g.attributes.position.needsUpdate = tr.g.attributes.aA.needsUpdate = true;
  }
  function finUpdate(t, dt) {
    if (!FN.on || !FT) return;
    // "> exit 0" typed out beside the bot's right hand; the cursor at its end becomes the sword
    const ex = t - FN.exitT;
    FT.exit.visible = FN.exitT > 0 && ex >= 0 && ex < 0.75;
    if (FT.exit.visible) {
      ctx.artAim(v1); FT.exit.position.copy(v1).add(v2.set(0, 2.2, 0)); FT.exit.lookAt(ctx.camPos);
      FT.exit.scale.setScalar(1); FT.exit.material.opacity = 0.7 * Math.min(1, ex * 8) * (1 - pulse(ex, 0.45, 0.75));
    }
    const c0 = t - FN.code0T;
    FT.code0.visible = FN.code0T > 0 && c0 >= 0 && FN.killT < 0;
    if (FT.code0.visible) { FT.code0.position.set(T.x, T.y + 1.5, T.z + 1.7).applyMatrix4(tower.matrixWorld); FT.code0.quaternion.copy(tower.quaternion); FT.code0.material.opacity = Math.min(1, c0 * 3) * (0.8 + 0.2 * Math.sin(t * 5)); }
    // the sword forms: the cursor blinks twice in the hand, the guard snaps out, the blade runs out of it
    const cu = t - FN.cursorT, S = FT.cursor;
    S.visible = FN.exitT > 0 && t - FN.exitT > 0.25;
    if (S.visible) {
      const grow = FN.cursorT > 0 ? ease((cu - 0.2) / 0.4) : 0;
      S.userData.blink.visible = cu < 0.3 && (cu < 0 ? Math.sin(t * 15) > -0.2 : true);
      S.userData.hilt.scale.setScalar(Math.max(0.001, ease(cu / 0.15)));
      S.userData.blade.scale.set(1, Math.max(0.001, grow), 1);
      swordFrame(t, dt);
      if (cu > 0 && cu < 0.65 && Math.random() < dt * 80) K.fx.suck(v2.copy(FN.hand).addScaledVector(FN.dir, 2.6), 3.4, 1, '#bff6ff', 0.35, 0.28);
      if (cu > 0.2 && cu < 0.3 && !FN.formed) { FN.formed = true; K.fx.burst(FN.tip, 30, '#e8fbff', { speed: 6, g: 0, life: 0.4, size: 0.24 }); flashAt(FN.hand, 4, '#bff6ff', 0.12); }
      if (Math.random() < dt * 12) K.fx.burst(v2.copy(FN.hand).addScaledVector(FN.dir, rnd(1.4, 5.5)), 2, '#bff6ff', { speed: 2, g: -1, life: 0.5, size: 0.2 });
      K.fx.light(v2.copy(FN.hand).addScaledVector(FN.dir, 3), '#bff6ff', 10, 2, 10);
    }
    trailFrame(t);
    // the cut itself lands a moment into the swing, as the blade passes through
    if (FN.cutAt && t >= FN.cutAt.t) { const c = FN.cutAt; FN.cutAt = null; if (c.i === 0) cutArm(arms[0], 'elbow', t); else if (c.i === 1) cutArm(arms[1], 'shoulder', t); else cutSink(t); }
    // the hot faces of the cuts
    let nh = 0;
    for (const a of arms) {
      if (!a.cut) continue;
      const age = t - a.cut.t0, heat = Math.exp(-age * 0.9);
      const hc = col.set('#ffe0a0').lerp(C('#ff8a3d'), smooth(age / 0.5)).lerp(C('#a02a10'), smooth((age - 0.8) / 2)).multiplyScalar(0.5 + heat * 1.3);
      // [the point, the way the face looks out, its size, how far out from the point]
      const faces = a.cut.mode === 'elbow' ? [[a.elbow, v1.copy(a.elbow).sub(a.shW), 0.42, 0.9], [a.cut.E, v2.copy(a.cut.E).sub(a.cut.W), 0.38, 0.05]] : [[a.shW, v1.copy(a.cut.n0), 0.55, 1.15], [a.cut.S, v2.copy(a.cut.S).sub(a.cut.E), 0.5, 0.05]];
      for (const [p, nrm, r, off] of faces) {
        nrm.normalize(); tmpO.position.copy(p).addScaledVector(nrm, off); tmpO.lookAt(v3.copy(tmpO.position).add(nrm)); tmpO.scale.setScalar(r); tmpO.updateMatrix();
        FT.hot.setMatrixAt(nh, tmpO.matrix); FT.hot.setColorAt(nh, hc); nh++;
        if (heat > 0.25 && Math.random() < dt * 18 * heat) K.fx.burst(tmpO.position, 2, '#ffb060', { speed: 3, g: 14, life: 0.9, size: 0.24 });
      }
    }
    FT.hot.count = nh; FT.hot.instanceMatrix.needsUpdate = true; if (FT.hot.instanceColor) FT.hot.instanceColor.needsUpdate = true;
    // the charge: power gathers into the eye from the racks and the cables; rings close on the lens
    if (FN.chargeT > 0 && FN.stabT < 0) {
      const u = clamp((t - FN.chargeT) / 1.5, 0, 1);
      finEyeFront(v1);
      if (FN.orb && FN.fireT < 0) FN.orb.grow(0.25 + easeIn(u) * 1.6);
      if (FN.fireT < 0) {
        if (Math.random() < dt * (40 + u * 80)) K.fx.suck(v1, 7 + u * 4, 1, Math.random() < 0.5 ? '#ff6b78' : '#ffe0e0', 0.45, 0.3);
        if (t - FN.ringT > 0.32 - u * 0.15) { FN.ringT = t; K.fx.shock(v1, RED, 6.5 - u * 2, 0.9, 0.38, { flat: false, face: ctx.camPos, w: 0.7, k: 0.3 + u * 0.3 }); }
        if (t - FN.arcT > 0.1) {
          // arcs of power from the tops of the racks into the head
          FN.arcT = t; const sd = Math.random() < 0.5 ? -1 : 1;
          v2.set(T.x + sd * 15.7, 20.2, T.z - 1.4).applyMatrix4(tower.matrixWorld); v3.set(T.x + sd * rnd(3, 4.6), T.y + T.h / 2 + rnd(2.5, 5), T.z - 0.6).applyMatrix4(tower.matrixWorld);
          K.fx.beam(v2, v3, '#ff8a8a', 0.12 + u * 0.1, 0.09, { grow: 0.02 }); K.fx.burst(v3, 6, '#ffd0d0', { speed: 5, g: 4, life: 0.3, size: 0.22 });
        }
        K.fx.light(v1, '#ff4d5e', 20 + u * 50, 3, 26);
      }
    }
    // the beam: sparks off the blade where it splits, the halves raking the floor behind the bot
    if (FN.beams && !FN.split && t - FN.fireT >= BEAM_RUN) {
      // contact and the standstill: the beam and the blade locked, sparks spraying off the point where they meet
      if (!FN.locked) { FN.locked = true; K.fx.burst(FN.tip, 26, '#ff4d5e', { speed: 18, g: 4, life: 0.4, size: 0.22 }); flashAt(FN.tip, 1.6, '#ff4d5e', 0.1); ctx.juice.shake(0.35); }
      if (Math.random() < dt * 50) { finEyeFront(v1); v2.copy(FN.tip).sub(v1).normalize(); K.fx.burst(FN.tip, 4, Math.random() < 0.3 ? '#ffd0d0' : '#ff4d5e', { speed: 14, g: 6, life: 0.3, size: 0.2, dir: v2.negate(), dirK: 0.6 }); }
      if (Math.random() < dt * 10) ctx.juice.shake(0.12);
      K.fx.light(FN.tip, '#ff2a3c', 6, 10, 8);
    }
    if (FN.beams && FN.split) {
      const ph = t - FN.fireT;
      if (Math.random() < dt * 60) { finEyeFront(v1); v2.copy(FN.tip).sub(v1).normalize(); K.fx.burst(FN.tip, 3, Math.random() < 0.3 ? '#ffd0d0' : '#ff4d5e', { speed: 16, g: 6, life: 0.3, size: 0.2, dir: v2, dirK: 1.1 }); }
      if (Math.random() < dt * 8) flashAt(FN.tip, 1.0 + Math.random() * 0.5, '#ff4d5e', 0.06);
      for (const k of [-1, 1]) { splitEnd(k, v3); if (v3.y < 0.6 && Math.random() < dt * 20) { K.fx.burst(v3.setY(0.3), 6, '#ff9a8a', { speed: 9, up: 1.5, g: 10, life: 0.5, size: 0.3, floor: 0.05 }); } }
      K.fx.light(FN.tip, '#ff2a3c', 8, 10, 10);
      if (Math.random() < dt * 8) ctx.juice.shake(ph < 0.2 ? 0.25 : 0.1);
    }
    // the cracks run out, and light leaks out of them
    if (FN.crackTo > 0) {
      FN.crackR += (FN.crackTo - FN.crackR) * Math.min(1, dt * (FN.breakT > 0 ? 1.6 : 1.2));
      FT.crack.visible = true; const U = FT.crack.material.uniforms;
      U.uR.value = FN.crackR; U.uT.value = t; U.uC.value.copy(ctx.pal.a).lerp(C('#7ff0ff'), 0.5); U.uK.value = (0.8 + (FN.breakT > 0 ? 0.25 : 0)) * (FN.killT > 0 ? Math.max(0, 1 - (t - FN.killT) * 0.7) : 1);
      if (FN.poseT > 0 && t - FN.rayT > (FN.breakT > 0 ? 0.3 : 0.5) && FT.rayL.length < 28) {
        FN.rayT = t;
        // a leak at a random point a crack has reached
        const x = rnd(-12, 12), y = rnd(3, 20);
        ray(v1.set(x, y, T.z + 1.1), v2.set(rnd(-0.6, 0.6), rnd(-0.3, 0.7), 1), rnd(5, 11), rnd(0.2, 0.45), rnd(0.4, 0.75), Math.random() < 0.5 ? '#7ff0ff' : Math.random() < 0.6 ? '#ffb070' : '#e8fbff', 0.3);
      }
    }
    // the break-up: pieces come off the machine one after another (FN.bk counts the steps done)
    if (FN.breakT > 0 && FN.bk && FN.killT < 0) breakSteps(t - FN.breakT);
    drawRays(t); drawShards(t, dt);
  }
  const BREAK = [
    // [time after the beat, what comes off]
    [0.1, 'sink'], [0.35, 'sats'], [0.55, 'rackR'], [0.85, 'glass'], [1.1, 'rackL'], [1.35, 'corners'], [1.6, 'head'],
  ];
  function breakSteps(e) {
    const W2 = (x, y, z) => v1.set(x, y, z).applyMatrix4(tower.matrixWorld);
    while (FN.bk.i < BREAK.length && e >= BREAK[FN.bk.i][0]) {
      const what = BREAK[FN.bk.i++][1];
      sfx('cxBreak', FN.bk.i);
      if (what === 'sink') {
        // the heatsink's fins and an antenna blow off the top
        if (!FN.sinkCut) for (let i = 0; i < 9; i++) shard(W2(T.x - 3.4 + i * 0.8, T.y + T.h / 2 + 6.8, T.z - 0.6), v2.set(rnd(-6, 6), rnd(9, 16), rnd(2, 7)), v3.set(0.18, 1.7, 3.2));
        K.fx.burst(W2(T.x, T.y + T.h / 2 + 6.5, T.z), 70, '#e8fbff', { speed: 14, g: 8, life: 0.9, size: 0.32 });
      }
      if (what === 'sats') for (let i = 0; i < SAT; i++) if (!satS[i].fall) satS[i].fall = { p: satS[i].p.clone(), vy: rnd(-2, 4), done: false };
      if (what === 'rackR' || what === 'rackL') {
        const sd = what === 'rackR' ? 1 : -1;
        for (let i = 0; i < 8; i++) shard(W2(T.x + sd * 15.7 + rnd(-1.5, 1.5), rnd(4, 17), T.z + 0.9), v2.set(sd * rnd(5, 12), rnd(4, 11), rnd(4, 10)), v3.set(rnd(1.2, 2.4), rnd(0.6, 1.4), 0.35));
        W2(T.x + sd * 15.7, 11, T.z + 1.2);
        K.fx.burst(v1, 120, '#ffd9a0', { speed: 15, g: 9, life: 1.0, size: 0.34 }); K.fx.burst(v1, 40, '#ff7a50', { speed: 7, g: -1, life: 1.2, size: 0.6, drag: 1.4 });
        K.fx.shock(v1, C('#ffd0a0'), 0.5, 9, 0.5, { flat: false, face: ctx.camPos, k: 0.6 }); K.fx.light(v1, '#ffb070', 70, 4, 30);
        flashAt(v1, 4, '#ffb070', 0.15); ctx.juice.shake(0.35);
      }
      if (what === 'glass') {
        deathFx.glass = true; FN.glassT = nowT;
        for (let i = 0; i < 18; i++) addBlock({ mode: 'fall', p: W2(T.x + rnd(-10, 10), T.y + rnd(-5, 5), T.z + 1.4).clone(), v: new V(rnd(-4, 4), rnd(0, 5), rnd(5, 11)), w: new V(rnd(-10, 10), rnd(-10, 10), rnd(-10, 10)), s: rnd(0.5, 1.1), c: WHITE.clone(), life: 2.2, k: 0.8 });
        K.fx.burst(W2(T.x, T.y, T.z + 1.5), 160, '#e8fbff', { speed: 13, g: 12, life: 1.1, size: 0.3, dir: v2.set(0, 0.1, 1), dirK: 0.8 });
        ctx.juice.shake(0.4);
      }
      if (what === 'corners') {
        for (const [cx, cy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          const p = W2(T.x + cx * (T.w / 2 + 0.8), T.y + cy * (T.h / 2 + 0.8), T.z).clone();
          shard(p, v2.set(cx * rnd(6, 10), rnd(5, 10), rnd(3, 8)), v3.set(2.2, 2.2, 2.6));
          K.fx.burst(p, 40, '#ffe0c0', { speed: 12, g: 10, life: 0.8, size: 0.3 });
        }
      }
      if (what === 'head') {
        for (let i = 0; i < 6; i++) shard(W2(T.x + rnd(-4, 4), T.y + T.h / 2 + rnd(2, 5), T.z + 1), v2.set(rnd(-8, 8), rnd(6, 12), rnd(3, 9)), v3.set(rnd(1.2, 2.4), rnd(0.8, 1.6), 0.5));
        FN.orb = K.fx.orb('#5fd8ff', out => finEyeFront(out)); FN.orb.grow(0.6);
        for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; ray(EYE0, v2.set(Math.cos(a), Math.sin(a), rnd(0.6, 1.2)), rnd(12, 19), rnd(0.3, 0.6), 0.5, k % 2 ? '#5fd8ff' : '#ffb070', 0.4); }
      }
    }
  }
  function drawRays(t) {
    let n = 0;
    for (const r of FT.rayL) {
      const age = t - r.born, g = ease(age / r.grow), k = r.k * g * (FN.killT > 0 ? Math.max(0, 1 - (t - FN.killT) * 1.5) * 1.2 : 1) * (0.85 + 0.15 * Math.sin(t * 17 + n));
      tmpO.position.copy(r.o); tmpO.quaternion.setFromUnitVectors(swUp, r.d); tmpO.scale.set(r.w * (0.4 + 0.6 * g), r.len * g, r.w * (0.4 + 0.6 * g)); tmpO.updateMatrix();
      FT.rays.setMatrixAt(n, tmpO.matrix); FT.rays.setColorAt(n, col.copy(r.c).multiplyScalar(Math.max(0, k))); n++;
    }
    FT.rays.count = n; FT.rays.instanceMatrix.needsUpdate = true; if (FT.rays.instanceColor) FT.rays.instanceColor.needsUpdate = true;
  }
  function drawShards(t, dt) {
    let n = 0;
    for (let i = FT.shardL.length - 1; i >= 0; i--) {
      const s = FT.shardL[i]; s.t += dt;
      if (s.t > s.life) { FT.shardL.splice(i, 1); continue; }
      s.v.y -= 24 * dt; s.p.addScaledVector(s.v, dt);
      const lo = Math.min(s.s.x, s.s.y, s.s.z) * 0.5;
      if (s.p.y < lo) { s.p.y = lo; if (s.v.y < -6) dustAt(v1.set(s.p.x, 0.1, s.p.z), 2, 0.5); s.v.y = Math.abs(s.v.y) * 0.3; s.v.x *= 0.6; s.v.z *= 0.6; s.w.multiplyScalar(0.6); }
      s.r.x += s.w.x * dt; s.r.y += s.w.y * dt; s.r.z += s.w.z * dt;
      tmpO.position.copy(s.p); tmpO.rotation.copy(s.r); tmpO.scale.copy(s.s).multiplyScalar(1 - smooth((s.t - s.life + 0.3) / 0.3) + 0.001); tmpO.updateMatrix();
      FT.shards.setMatrixAt(n++, tmpO.matrix);
    }
    FT.shards.count = n; FT.shards.instanceMatrix.needsUpdate = true;
  }
  function finKill(t) {
    if (FN.orb) { FN.orb.pop(); FN.orb = null; }
    endBeams();
    const p = FN.core;
    // thin coloured rings and a fireball, not a white disc over the frame (Gid, 30 Nov 2026: the explosion washed out),
    // so the machine breaking apart stays readable through it
    K.fx.shock(v1.set(T.x, 0.15, T.z + 3), C('#ff9a4d'), 2, 50, 1.4, { w: 0.25, k: 0.4 });
    K.fx.shock(v1.set(T.x, 0.2, T.z + 3), C('#5fd8ff'), 1, 34, 1.2, { w: 0.5, k: 0.3 });
    K.fx.burst(p, 60, '#ffd9a0', { speed: 30, g: 6, life: 1.0, size: 0.32 }); K.fx.burst(p, 70, '#5fd8ff', { speed: 18, g: 5, life: 1.8, size: 0.45 });
    // the fireball: slow, heavy embers rolling out of the head and the racks, and burning plating
    for (const q of [p, v2.set(T.x - 15.7, 12, T.z + 1), v3.set(T.x + 15.7, 12, T.z + 1)]) { K.fx.burst(q, 60, '#ff6a1e', { speed: 11, g: -1.5, life: 1.8, size: 0.95, drag: 1.5 }); K.fx.burst(q, 40, '#5a3a2a', { speed: 6, g: -2, life: 2.4, size: 2.2, drag: 1.2, k: 0.6 }); K.fx.burst(q, 25, '#ffb050', { speed: 6, g: -1, life: 1.2, size: 0.9, drag: 2 }); }
    flashAt(p, 3.5, '#ffb070', 0.2); flashAt(v1.set(T.x, 8, T.z + 2), 5, '#ff7a2e', 0.28);
    for (let i = 0; i < 16; i++) shard(v1.set(T.x + rnd(-10, 10), rnd(3, 20), T.z + rnd(-1, 2)), v2.set(rnd(-16, 16), rnd(6, 18), rnd(4, 16)), v3.set(rnd(0.8, 2.6), rnd(0.6, 1.8), rnd(0.3, 0.8)), 3);
    deathFx.eye = deathFx.panels = deathFx.glass = true;
  }
  // camera helpers for the finisher's shots: frame two points (a and b) from a direction, far enough to hold both
  const fr1 = new V(), fr2 = new V(), fr3 = new V();
  // (side on: square to the line between them on the floor, on the side 'dir' leans to, tipped by dir.y)
  function frame2(out, a, b, dir, fov, pad = 1.5, lookK = 0.5, minD = 8, sq = 0.75) {
    fr1.copy(a).lerp(b, lookK);
    fr2.set(b.x - a.x, 0, b.z - a.z); if (fr2.lengthSq() < 1e-4) fr2.set(1, 0, 0); fr2.normalize();
    fr3.set(-fr2.z, 0, fr2.x); if (fr3.x * dir.x + fr3.z * dir.z < 0) fr3.negate();
    fr3.multiplyScalar(sq).add(fr2.set(dir.x, 0, dir.z).normalize().multiplyScalar(1 - sq)).normalize(); fr3.y = dir.y;
    const span = a.distanceTo(b) * 0.5 * pad + 2.4;
    const d = Math.max(minD, span / Math.tan(fov * Math.PI / 360) * 0.9);
    out.pos.copy(fr1).addScaledVector(fr3.normalize(), d); out.look.copy(fr1);
  }
  // the script sb-scene.js plays (the interface is at the top of sb-scene.js)
  const POSE = new V(T.x + 2, 4.5, T.z + 27.5);   // hovering high enough for the blade to angle down without touching the floor     // where the bot lands for its pose, in front of the machine
  const LAND = new V(T.x + 6.5, 3, T.z + 17);     // where it lands after the cuts, below the eye
  // the cuts (Gid, 1 Dec 2026): where each one starts and ends on a clock face round the bot as seen on screen, the short way
  // round through 12. a: 1 to 9 (the left forearm), b: its mirror, 11 to 3 (the right arm), d: 10 to 2 across the top (the
  // heatsink). Change an hour here if Gid meant another arc
  const SLASH = { a: [1, 9], b: [11, 3], d: [10, 2] };
  const SWING = 0.16;   // a cut's stroke (Gid on v7: faster, no slow motion on the swing)
  const SL_C = 0.59, SL_REACH = 3.4;   // the cut lands this far through the swing, this far along the blade
  const clockA = h => { let d = 90 - 30 * h; if (d < -90) d += 360; return d * Math.PI / 180; };
  const sinkPart = out => out.set(T.x, T.y + T.h / 2 + 6.85, T.z - 0.6).applyMatrix4(tower.matrixWorld);
  // each cut: its arc, its part (live), where its camera sits from the part, how far in front of the part the bot stands
  const CUTS = [
    { arc: SLASH.a, part: out => out.copy(arms[0].elbow), cam: new V(7, -1, 20), fwd: 2.4 },
    { arc: SLASH.b, part: out => out.copy(arms[1].shW), cam: new V(-7, -1.5, 20), fwd: 2.4 },
    { arc: SLASH.d, part: sinkPart, cam: new V(9, -1, 21), fwd: 3 },
  ];
  const cutOf = i => { const c = CUTS[i]; return { a0: clockA(c.arc[0]), a1: clockA(c.arc[1]), part: c.part }; };
  const slF = new V(), slR = new V(), slP = new V();
  // where the bot stands for cut i: the part along the blade at the moment of the cut, the bot a step nearer the camera
  function slashSpot(i, out) {
    const c = CUTS[i], cu = cutOf(i); c.part(slP);
    slF.set(-c.cam.x, 0, -c.cam.z).normalize(); slR.set(-slF.z, 0, slF.x);
    const ac = cu.a0 + (cu.a1 - cu.a0) * SL_C;
    v6.copy(slR).multiplyScalar(Math.cos(ac)).addScaledVector(swUp, Math.sin(ac));
    out.copy(slP).addScaledVector(v6, -(0.55 + SL_REACH)).addScaledVector(swUp, -0.1).addScaledVector(slF, -c.fwd);
    out.z = Math.max(out.z, T.z + 3.2);
    return out;
  }
  // its camera: from the cut's side, the part and the bot both in frame and big
  const cutShot = i => ({ fov: 42, omega: 6, pose: (c, out) => { CUTS[i].part(v4); out.look.copy(v4).lerp(c.bot, 0.6); out.pos.copy(out.look).add(CUTS[i].cam).addScaledVector(CUTS[i].cam, -c.e * 0.06); } });
  function finisher(F) {
    FN.core.set(T.x, T.y + T.h / 2 + 3.4, T.z + 1);
    const pt = fn => out => fn(out);
    return {
      len: 14.55,
      // the frame flashes at most this much, tinted, and not at all with Reduce flashing (sb-scene.js)
      flash: { cap: 0.3, calm: 0, color: '#ffb070' },
      // the victory shot follows the bot as it flies to its spot (the stock one waits at the spot and lost it, 1 Dec 2026)
      party: 'cxParty', victory: { still: true, yawNow: true },   // the bot lands facing the camera and holds, no flip
      crowd: false,   // the hype crowd stays out of the finisher (Gid, 30 Nov 2026), back for the victory
      beats: [
        { at: 0.0, name: 'summon', music: 'cue', slow: [0.7, 1.0], cam: 'cxSummon', sfx: 'cxSummon', bot: { move: 'rise', len: 0.9 } },
        { at: 1.05, name: 'dashA', cam: 'cxCutA', bot: { move: 'dash', face: 'boss', yawNow: true,  to: pt(out => slashSpot(0, out)), len: 0.35, stand: 0 } },
        { at: 1.4, name: 'cutA', sfx: 'cxSlice', bot: { move: 'slash', face: 'boss', to: pt(out => slashSpot(0, out).add(v5.set(0, 0.2, 0))), end: pt(out => slashSpot(0, out).add(v5.set(0, 0.45, 0))), len: 0.22 } },
        { at: 2.0, name: 'dashB', cam: 'cxCutB', bot: { move: 'dash', face: 'boss', yawNow: true,  to: pt(out => slashSpot(1, out)), len: 0.35, stand: 0 } },
        { at: 2.35, name: 'cutB', sfx: 'cxSlice2', bot: { move: 'slash', face: 'boss', to: pt(out => slashSpot(1, out).add(v5.set(0, 0.2, 0))), end: pt(out => slashSpot(1, out).add(v5.set(0, 0.45, 0))), len: 0.22 } },
        // the pause: it flies up in front of the head and squares up, a beat of stillness before the top cut
        { at: 2.95, name: 'dashD', cam: 'cxCutD', bot: { move: 'dash', face: 'cam', yawOff: 0.75, yawNow: true, to: pt(out => slashSpot(2, out)), len: 0.4, stand: 0 } },
        // the pause (Gid, 1 Dec 2026): the bot turns three-quarters to the camera as it squares up, so its face reads
        { at: 3.35, name: 'square', bot: { move: 'turn', len: 0.6, face: 'cam', yawOff: 0.75 } },
        { at: 3.95, name: 'cutD', sfx: 'cxSlice', bot: { move: 'slash', face: 'cam', yawOff: 0.75, to: pt(out => slashSpot(2, out).add(v5.set(0, 0.2, 0))), end: pt(out => slashSpot(2, out).add(v5.set(0, 0.45, 0))), len: 0.22 } },
        { at: 4.6, name: 'land', cam: 'cxCharge', bot: { move: 'land', face: 'boss', yawNow: true,  to: pt(out => out.copy(LAND)), len: 0.45 } },
        { at: 4.85, name: 'charge', sfx: 'cxCharge', bot: { move: 'turn', len: 0.4, face: 'boss' } },
        // Gid's notes on v7: a quick compress and an explosive launch, the beam at full speed, so they meet at the top of the
        // jump (the beam takes BEAM_RUN); the lock holds (about 0.55 s, sparks), then the bot drives straight up the beam,
        // splitting it, faster and faster into the stab, with no flick or hop on the way
        { at: 6.15, name: 'crouch', cam: 'cxJump', bot: { move: 'crouch', len: 0.16, face: 'boss' } },
        { at: 6.31, name: 'jump', bot: { move: 'dash', snap: true, face: 'boss', to: pt(out => ctx.artAim(out).lerp(finEyeFront(v4), 0.15).add(v5.set(0, 2.2, 0))), len: 0.24, stand: 0 } },
        { at: 6.35, name: 'fire', sfx: 'cxBeam', shake: 0.3, flash: 0.2, flashC: '#ff4d5e', bloom: 0.4 },
        { at: 7.1, name: 'leap', cam: 'cxLeap', sfx: 'cxSplit', bot: { move: 'push', accel: true, to: pt(out => { finEyeFront(out); ctx.artAim(v4).sub(out).normalize(); return out.addScaledVector(v4, 6.4); }), len: 1.1 } },
        { at: 8.2, name: 'stab', cam: 'cxStab', sfx: 'cxStab', stop: 100, flash: 0.35, flashC: '#3ee6ff', shake: 0.9, cutin: { ms: 100, color: '#5fd8ff', soft: true }, slow: [0.55, 0.5] },
        { at: 8.95, name: 'drop', cam: 'cxPose', bot: { move: 'land', yawNow: true, to: pt(out => out.copy(POSE)), len: 0.75, face: 'cam', yawOff: -0.4 } },
        { at: 9.7, name: 'pose' },
        { at: 11.2, name: 'breakup', cam: 'cxBreak', bloom: 0.35 },
        { at: 13.2, name: 'detonate', kill: true, sfx: 'cxBoom', cam: 'cxBoom', stop: 150, flash: 0.4, flashC: '#ff8a3d', shake: 1 },
      ],
      shots: {
        // over the bot's right shoulder, close and a little low: the cursor turning into a sword in its right hand, the
        // glitching machine above it
        cxSummon: { fov: 44, pose: (c, out) => { finEye(v4); FB2.copy(v4).sub(c.bot).setY(0).normalize(); const rt = fr3.set(-FB2.z, 0, FB2.x);
          out.pos.copy(c.bot).addScaledVector(FB2, -10.5 + c.e * 0.9).addScaledVector(rt, 6).add(v5.set(0, 2.4, 0)); out.look.copy(c.bot).addScaledVector(FB2, 6).addScaledVector(rt, -1.5).add(v5.set(0, 2.6, 0)); } },
        // the cuts: each from its own side, the part and the bot both big in frame as the blade passes through
        cxCutA: cutShot(0), cxCutB: cutShot(1), cxCutD: cutShot(2),
        // the charge: low behind the bot, looking up past it at the eye as it gathers power
        cxCharge: { fov: 46, pose: (c, out) => { finEye(v4); FB2.copy(v4).sub(LAND).setY(0).normalize(); const rt = fr3.set(-FB2.z, 0, FB2.x);
          out.pos.copy(LAND).addScaledVector(FB2, -9 + c.e * 0.9).addScaledVector(rt, 2.6).setY(1.6 + c.e * 0.2); out.look.copy(v4).lerp(c.bot, 0.42); } },
        // the crouch and the jump: side on and close, so the squash and the spring read, the eye charging above
        cxCrouch: { fov: 44, pose: (c, out) => { finEye(v4); FB2.copy(v4).sub(LAND).setY(0).normalize(); fr3.set(-FB2.z, 0, FB2.x); if (fr3.z < 0) fr3.negate();
          out.pos.copy(LAND).addScaledVector(fr3, 14 - c.e * 0.3).addScaledVector(FB2, -3).setY(2.6); out.look.copy(LAND).lerp(v4, 0.1); out.look.y = Math.max(4.4, c.bot.y + 1.2); } },
        // the crouch, the launch, the jump and the meet (Gid on v8: one continuous shot, no cuts): side on to the line from
        // the bot's landing spot to the eye, holding the bot and the first stretch of the beam; it only tilts up with the jump
        cxJump: { fov: 48, omega: 5, pose: (c, out) => { finEye(v4); FB2.copy(v4).sub(LAND).setY(0).normalize(); fr3.set(-FB2.z, 0, FB2.x); if (fr3.z < 0) fr3.negate();
          v6.copy(LAND).lerp(v4, 0.3); v6.y = LAND.y + 2.5;
          out.pos.copy(v6).addScaledVector(fr3, 21).add(v5.set(0, 0.5, 0)); out.look.copy(v6); out.look.y = Math.max(LAND.y + 2.5, c.bot.y * 0.6 + v6.y * 0.4); } },
        // the beam fires: side on to it, the eye and the bot at the two ends of the frame
        cxFire: { fov: 44, pose: (c, out) => { finEye(v4); FB2.copy(c.bot).sub(v4).normalize(); fr3.crossVectors(FB2, swUp).normalize(); if (fr3.z < 0) fr3.negate(); fr3.y += 0.1; frame2(out, v4, c.bot, fr3, 44, 1.25, 0.55); } },
        // the leap: riding beside the bot as it pushes up the beam, the eye ahead and the split halves behind it
        cxLeap: { fov: 46, omega: 8, pose: (c, out) => { finEye(v4); FB2.copy(v4).sub(c.bot).normalize(); fr3.crossVectors(FB2, swUp).normalize(); if (fr3.z < 0) fr3.negate();
          out.pos.copy(c.bot).addScaledVector(fr3, 15).addScaledVector(FB2, -4).add(v5.set(0, 1.5, 0)); out.look.copy(c.bot).lerp(v4, 0.4); } },
        // the stab: close on the eye from below and to the side, the bot on the hilt in frame
        cxStab: { fov: 40, pose: (c, out) => { finEye(v4); FB2.copy(v4).sub(c.bot).normalize(); fr3.crossVectors(FB2, swUp).normalize(); if (fr3.z < 0) fr3.negate();
          out.look.copy(v4).lerp(c.bot, 0.5); out.pos.copy(out.look).addScaledVector(fr3, 13 - c.e * 0.8).addScaledVector(FB2, -2).add(v5.set(0, -1.2, 0)); } },
        // the pose (Gid, 30 Nov 2026: the bot sat low in the corner, cut off): a low hero shot, the whole bot in the left
        // third facing the camera, the cracking machine behind it from the floor to the eye, clear of the chat on the right
        // Gid, 1 Dec 2026: in front of the bot as it lands, then round to a side-oblique view as the blade flicks, so the arc reads
        cxPose: { fov: 46, pose: (c, out) => { out.pos.set(POSE.x + 4.5 - c.e * 0.15, 3.0 + c.e * 0.04, POSE.z + 14 - c.e * 0.3); out.look.set(POSE.x + 1.0, 6.4, POSE.z - 6); } },
        // the break-up: a wide, clear view of the whole machine coming apart, the bot small in the foreground
        cxBreak: { fov: 48, pose: (c, out) => { out.pos.set(T.x + 9 - c.e * 0.8, 6.5 + c.e * 0.3, T.z + 58 - c.e * 1.2); out.look.set(T.x + 1, 11.5, T.z); } },
        // the explosion: wide and low, the bot in silhouette in front of it
        // the ending (Gid, 1 Dec 2026, every finisher): Art's bot in the left of the frame, the result card on the right
        cxParty: { fov: 46, pose: (c, out) => { const p = c.x || c.bot; out.look.copy(c.bot).lerp(p, 0.5); out.look.y -= 0.8; out.look.x += 5.2; out.pos.copy(out.look).add(v5.set(2.4, 0.8, 19 - Math.min(1.2, c.e * 0.5))); } },
        cxBoom: { fov: 54, pose: (c, out) => { out.pos.set(T.x + 10 - c.e * 0.6, 4.2 + c.e * 0.3, T.z + 60 + c.e * 1.2); out.look.set(T.x + 1, 11, T.z); } },
      },
    };
  }
  const FB2 = new V();
  // ---------- state ----------
  let grab = null;   // the grab (phase 2 on): one arm draws back, the eye locks a red line on the bot, the claw lunges
  let stack = null, laser = null, compileT = -9, compileArm = 0, compileX = 0, roarT = -9, bootT = -9, bombT = -9, dead = false, deadT = 0, finishing = false, lost = false;
  let bigFlash = 0, screenPulse = 0, screenRed = 0, screenHit = 0, glitch = 0, towerKb = 0, towerKbV = 0, headKb = 0, headKbV = 0, eyeBlink = 0, lookAway = null, nextGlance = 3, phaseNow = 1;
  let scorch = 0, stackHitDone = true, weakT = -99, weakForce = null, laneOver = null;
  const scorchAt = new V();
  const lineOrder = [];   // live line ids in the order the page shows them (the newest at the bottom)
  const deathFx = { eye: false, arms: false, panels: false, glass: false, core: false };

  // the columns sit on the hands: where the hand of side sd holds the base of its column
  const colBase = (a, out) => out.copy(a.wrist).add(v5.set(0, 0.9, 0.3));
  function event(n, d, t) {
    pressureEvent(n, d, t);
    if (n === 'countdown') { bootT = t; sfx('boot'); weakT = -99; }
    if (n === 'stagger') { weakT = t; sfx('panic'); endLaser(); endStack(true); endGrab(); }
    if (n === 'finisherBeat') finBeat(d.beat, t, d.skip);
    if (n === 'finishFail' || n === 'go') weakT = -99;
    if (n === 'windup' && d.kind === 'overflow') { endStack(true); stack = { t0: t, len: d.ms / 1000, n: [0, 0], thrown: false, mark: K.fx.mark(v1.copy(art).setY(0.06), 3.4, '#ff4d5e', 1) }; stack.mark.track(out => out.copy(art)); sfx('servo', 0.5); }
    if (n === 'windup' && d.kind === 'laser') {
      endLaser();
      const s = Math.random() < 0.5 ? -1 : 1;
      laser = { t0: t, len: d.ms / 1000, s, fired: false, R1: new V(T.x + s * 15, 21.8, T.z + 2.5), R2: new V(T.x + s * 16, 6.8, T.z + 8), sat: [s < 0 ? 0 : 7, s < 0 ? 1 : 8], sweep: new V(), pinged: 0 };
      laser.orb = K.fx.orb('#ff4d5e', out => eye.getWorldPosition(out).add(v4.set(0, 0, 0.8)));
      laser.mark = K.fx.mark(v1.copy(art).setY(0.06), 3, '#ff4d5e', 1); laser.mark.track(out => out.copy(art));
    }
    if (n === 'windup' && d.kind === 'grab') {
      endGrab();
      const a = arms[(d.side || (Math.random() < 0.5 ? -1 : 1)) < 0 ? 0 : 1];
      grab = { t0: t, len: d.ms / 1000, a, fired: false, fT: -9, hit: false, off: false, done: false, mark: K.fx.mark(v1.copy(art).setY(0.06), 3, '#ff4d5e', 1) };
      grab.mark.track(out => out.copy(art));
      // the lock: a thin red sight line from the open claw to the bot for the whole wind-up (from the claw beside the
      // screen, not the eye, so it never crosses the code lines)
      grab.aim = K.fx.beam(v1.copy(a.hand.position), ctx.artAim(v2), '#ff4d5e', 0.08, grab.len, { grow: 0.3, follow: (p0, p1) => { p0.copy(a.hand.position); ctx.artAim(p1); } });
      sfx('servo', 0.5);
    }
    if (n === 'windup' && d.kind === 'bomb') { bombT = t; for (const a of arms) a.launch = t; sfx('launch'); }
    if (n === 'block' || n === 'blockFail' || n === 'cancel') {
      const hit = n === 'blockFail', off = n === 'cancel';
      if (d.attack === 'overflow') throwStack(hit, off, t);
      if (d.attack === 'laser') fireLaser(hit, off, t);
      if (d.attack === 'grab' && grab && !grab.fired) {
        grab.fired = true; grab.fT = t; grab.hit = hit; grab.off = off;
        if (grab.mark) { grab.mark.off(); grab.mark = null; }
        if (grab.aim) { grab.aim.t = grab.aim.life; grab.aim = null; }
        if (!off) sfx('servo', 1);
      }
    }
    if (n === 'packet') { fate.set(d.id, d.returned ? 'back' : 'hit'); lastFate = { f: d.returned ? 'back' : 'hit', at: performance.now() }; }
    if (n === 'compile') {
      compileT = t; compileArm = Math.random() < 0.5 ? 0 : 1; screenRed = 1; screenPulse = 1; glitch = Math.max(glitch, 0.5);
      // the bolt leaves the chin under the screen, never the screen itself, and lands on Art's bot
      compileX = rnd(-7, 7);
      const from = v1.set(T.x + compileX, T.y - T.h / 2 - 1.4, T.z + 1.6);
      K.fx.beam(from, ctx.artAim(v2), '#ff4d5e', 0.6, 0.35, { grow: 0.06 });
      K.fx.burst(from, 18, '#ff8a8a', { speed: 6, g: 4, life: 0.4, size: 0.28 });
      K.fx.burst(v2, 40, '#ff8a8a', { speed: 10, g: 8, life: 0.5, size: 0.3 });
      K.fx.shock(v3.copy(art).setY(0.12), RED, 0.6, 6, 0.45);
      K.fx.light(v2, '#ff4d5e', 40, 5);
    }
    if (n === 'fix') { screenPulse = Math.max(screenPulse, 0.6); screenHit = 1; }
    if (n === 'phase') { endGrab(); roarT = t; phaseNow = d.n || phaseNow + 1; sfx('panic'); sfx('roar'); endStack(true); endLaser(); for (const s of satS) s.kick = 6; }
    if (n === 'hit') {
      const imp = Math.min(2.4, 0.35 + (d.amount || 0) * 0.012) * (d.crit ? 1.5 : 1);
      if (d.at && d.at.startsWith('line:')) {
        // a fix lands on its line: a flash there, the screen shakes in its frame
        const i = lineOrder.indexOf(d.at.slice(5)), n2 = lineOrder.length;
        screenMat.uniforms.uHitP.value.set(rnd(0.25, 0.75), i < 0 ? 0.15 : clamp(0.1 + (n2 - 1 - i) * 0.12, 0.05, 0.6));
        screenHit = Math.max(screenHit, d.crit ? 1 : 0.6); towerKbV += imp * 0.6; glitch = Math.max(glitch, d.crit ? 0.35 : 0.12);
      } else {
        // a hit on the eye: it blinks and the head is knocked back
        headKbV += imp * 3.2; eyeBlink = Math.max(eyeBlink, d.crit ? 1 : 0.5); towerKbV += imp * 0.4;
      }
      for (const a of arms) a.flinch = Math.max(a.flinch, d.crit ? 1 : 0.4);
      for (const s of satS) s.kick = Math.max(s.kick, imp * (d.crit ? 1.6 : 0.6));
      if (d.crit || d.src === 'counter') bigFlash = 0.8;
    }
    if (n === 'win') { dead = true; deadT = FN.on ? 1.2 : 0; endStack(true); endLaser(); Object.keys(deathFx).forEach(k => { deathFx[k] = false; }); if (FN.on) finKill(t); else sfx('panic'); }
  }

  function endGrab() {
    if (!grab) return;
    if (grab.mark) grab.mark.off();
    if (grab.aim) grab.aim.t = grab.aim.life;
    grab = null;
  }

  // ---------- the stack overflow ----------
  function endStack(drop) {
    if (!stack) return;
    if (stack.mark) { stack.mark.off(); stack.mark = null; }
    if (drop) for (const b of blocks) if (b.mode === 'col' || b.mode === 'rise') { b.mode = 'fall'; b.v.set(rnd(-2, 2), rnd(0, 3), rnd(0, 3)); b.w.set(rnd(-4, 4), rnd(-4, 4), 0); b.t = 0; b.life = 1.6; }
    stack = null;
  }
  function throwStack(hit, off, t) {
    if (!stack) return;
    if (stack.mark) { stack.mark.off(); stack.mark = null; }
    if (off) { endStack(true); return; }
    // the columns break from the top and pour round both sides of the tower at Art (or onto his barrier)
    const to = hit ? ctx.artAim(new V()) : ctx.shieldAt(new V());
    const col2 = blocks.filter(b => b.mode === 'col' || b.mode === 'rise').sort((a, b) => b.i - a.i);
    col2.forEach((b, k) => {
      b.mode = 'arc'; b.t = -k * 0.012; b.dur = 0.17 + k * 0.003; b.k = 2.2; b.from = b.p.clone(); b.hit = hit;
      b.ctl = new V(T.x + b.side * rnd(23, 27), rnd(12, 17), T.z + rnd(6, 10));
      b.to = to.clone().add(v1.set(rnd(-0.8, 0.8), rnd(-0.6, 0.8), rnd(-0.5, 0.5)));
      b.w.set(rnd(-9, 9), rnd(-9, 9), rnd(-6, 6));
    });
    stack.thrown = true; stack.thrownT = t; stackHitDone = false;
    for (const a of arms) a.throwT = t;
    sfx('stackThrow');
    towerKbV -= 3;   // it lunges forward with the throw
    endStack(false);
  }

  // ---------- the segfault: a beam that jumps over two pointer screens down the side ----------
  function fireLaser(hit, off, t) {
    if (!laser) return;
    eye.getWorldPosition(v1);
    const L = laser;
    if (off) {
      K.fx.burst(v1, 60, '#ffd0d0', { speed: 12, g: 2, life: 0.6, size: 0.35 }); K.fx.shock(v1, RED, 0.5, 7, 0.5, { flat: false, face: ctx.camPos });
      endLaser(); return;
    }
    const to = hit ? ctx.artAim(v2) : ctx.shieldAt(v2);
    K.fx.beam(v1, L.R1, '#ff4d5e', 0.42, 0.5, { grow: 0.04 });
    K.fx.beam(L.R1, L.R2, '#ff4d5e', 0.42, 0.5, { grow: 0.04 });
    K.fx.beam(L.R2, to, '#ff4d5e', 0.55, 0.55, { grow: 0.05 });
    for (const p of [L.R1, L.R2]) { K.fx.burst(p, 24, '#ffb3b3', { speed: 8, g: 2, life: 0.4, size: 0.3 }); }
    K.fx.burst(to, hit ? 70 : 40, hit ? '#ffb3b3' : '#cfefff', { speed: 13, g: 6, life: 0.6, size: 0.32 });
    K.fx.light(to, hit ? '#ff4d5e' : '#3ee6ff', hit ? 55 : 40, 4);
    sfx('zap');
    headKbV += 3;   // the head kicks back with the shot
    if (hit) { scorch = 1; scorchAt.copy(art).setY(0); K.fx.shock(v3.copy(art).setY(0.12), RED, 0.8, 8, 0.6); }
    else {
      // the barrier throws it back up the line and the low pointer screen bursts
      K.fx.beam(to, L.R2, '#3ee6ff', 0.3, 0.3, { grow: 0.08 });
      K.fx.shock(to, C('#3ee6ff'), 0.5, 5, 0.4, { flat: false, face: ctx.camPos }); bigFlash = 0.7;
      K.fx.burst(L.R2, 50, '#bfefff', { speed: 12, g: 6, life: 0.6, size: 0.32 });
      const s = satS[L.sat[1]]; s.kick = 8;
    }
    L.fired = true; L.firedT = t;
    if (L.orb) { L.orb.pop(); L.orb = null; } if (L.mark) { L.mark.off(); L.mark = null; }
  }
  function endLaser() { if (laser) { if (laser.orb) laser.orb.pop(); if (laser.mark) laser.mark.off(); } laser = null; aims.forEach(m => { m.visible = false; }); locks.forEach(m => { m.visible = false; }); }

  // ---------- packets: the fork bomb's drones ----------
  function packets(list, t, own) {
    if (lineMode && !own) return;   // on the one line the drones come from line.tags (apply below), not from the stage's targets
    if (!own) list = list.filter(p => forkIds.has(p.id));   // DODGE and BREAK words are packets too; only the fork bomb flies drones
    if (t == null) t = nowT;
    const live = new Set();
    for (const p of list) {
      live.add(p.id);
      let d = drones.get(p.id);
      if (!d) {
        const m = dronePool.find(x => !x.visible); if (!m) continue;
        m.visible = true; m.scale.setScalar(1.15);
        const sd = p.i % 2 ? 1 : -1;
        d = { m, sd, from: new V(T.x + sd * (T.w / 2 + 4.2), 20.2, T.z - 1.4), pos: m.position, left: p.left, total: p.total, vel: new V(), born: t };
        m.position.copy(d.from); drones.set(p.id, d);
        K.fx.burst(d.from, 24, '#ff4d5e', { speed: 7, up: 2, g: 2, life: 0.5, size: 0.3 });
        sfx('servo', 0.2);
      }
      d.left = p.left; d.total = p.total;
    }
    for (const [id, d] of drones) if (!live.has(id)) {
      const f = fate.get(id) || (lastFate && performance.now() - lastFate.at < 700 ? lastFate.f : 'back'); fate.delete(id); lastFate = null;
      if (f === 'hit') {
        // it reached Art: it dives into his bot and blows
        ctx.artAim(v1);
        K.fx.burst(v1, 60, '#ff8a8a', { speed: 12, g: 8, life: 0.6, size: 0.32 }); K.fx.shock(v2.copy(art).setY(0.12), RED, 0.6, 7, 0.5); K.fx.light(v1, '#ff4d5e', 40, 5);
      } else {
        // typed: it bursts where it is and its pieces fall
        K.fx.burst(d.pos, 50, '#ffd0d0', { speed: 11, g: 8, life: 0.6, size: 0.3 }); K.fx.shock(d.pos, C('#ffffff'), 0.3, 3.5, 0.3, { flat: false, face: ctx.camPos });
        for (let i = 0; i < 3; i++) addBlock({ mode: 'fall', p: d.pos.clone(), v: new V(rnd(-5, 5), rnd(2, 7), rnd(-3, 4)), w: new V(rnd(-9, 9), rnd(-9, 9), 0), s: 0.45, c: C('#ff4d5e'), life: 1.3, k: 0.8 });
        sfx('pop');
      }
      d.m.visible = false; drones.delete(id);
    }
  }

  // snapshot: where each live line sits on the screen, for the flash when a fix lands
  // The streamer's page fights on one line of words (InlineLine): its snapshot has no targets and the
  // fork bomb's processes are lit words in s.line.tags (kind, ms, el). Read them there, with an id made
  // from the kind and the total, which stays the same for as long as the word is lit.
  let lineMode = false, lastFate = null, nowT = 0, forkIds = new Set(), hpFrac = 1;
  function apply(s) {
    if (s && s.maxHp) hpFrac = clamp(s.hp / s.maxHp, 0, 1);
    // the tube slam's DODGE words in the order they came: word n belongs to tube n
    if (TB.on && TB.ids && s && s.targets) {
      for (const x of s.targets.filter(x => x.kind === 'packet' && x.attack === 'tube').sort((a, b) => parseInt(a.id.slice(1)) - parseInt(b.id.slice(1)))) {
        if (!TB.ids.has(x.id)) TB.ids.set(x.id, TB.nextI++);
        if (x.left != null && x.total) TB.left.set(TB.ids.get(x.id), { left: x.left, total: x.total, at: nowT });
      }
    }
    WL.snapF = s && s.b && s.b.wall && s.b.wall.total ? s.b.wall.ms / s.b.wall.total : null;
    lineOrder.length = 0;
    forkIds = new Set(s && s.targets ? s.targets.filter(x => x.kind === 'packet' && x.attack === 'fork').map(x => x.id) : []);
    if (s && s.b && s.b.lines) for (const l of s.b.lines) if (l.state === 'live') lineOrder.push(l.id);
    lineMode = !!(s && s.line && !(s.targets && s.targets.length));
    if (lineMode) {
      const tg = [];
      for (const g of s.line.tags || []) if (g && g.first && g.ms && g.kind === 'packet' && g.label === 'KILL') tg.push({ id: 'L' + g.kind + g.ms, left: Math.max(0, g.ms - g.el), total: g.ms, i: tg.length });
      packets(tg, nowT, true);
    }
  }

  // ---------- frame ----------
  function update(t, dt, S) {
    nowT = t;
    finishing = !!S.finishing; lost = !!S.lost;
    if (S.dead && !dead) { dead = true; deadT = 0; }
    if (!S.dead && dead && !S.lost) { dead = false; reset(); }
    if (dead) deadT += dt;
    const ph = S.phase || 1;
    bigFlash = Math.max(0, bigFlash - dt * 5); screenPulse = Math.max(0, screenPulse - dt * 2); screenRed = Math.max(0, screenRed - dt * 1.5);
    screenHit = Math.max(0, screenHit - dt * 3); glitch = Math.max(0, glitch - dt * 1.6); eyeBlink = Math.max(0, eyeBlink - dt * 4); scorch = Math.max(0, scorch - dt * 0.7);
    towerKbV += (-towerKb * 70 - towerKbV * 10) * dt; towerKb = clamp(towerKb + towerKbV * dt, -1.2, 1.5);
    headKbV += (-headKb * 60 - headKbV * 8) * dt; headKb = clamp(headKb + headKbV * dt, -0.6, 2);
    const rec = S.recoil * 0.4 + S.kb * 0.9 + towerKb * 0.6;
    // the phase break: a kernel panic, then a reboot from the top of the screen down
    const pr = t - roarT, roar = pr < 2.2 ? hump(pr / 2.2) : 0;
    const panic = pr < 1.0 ? 1 - pulse(pr, 0.75, 1.0) : 0;
    const boot = t - bootT;
    // the stagger (sb-fight.js 'stagger', about 1.5 s before the finishing word): it slumps forward and to one side,
    // sparks, and its screen flickers, and it holds that through the finisher
    const weak = weakForce != null ? weakForce : weakT > -9 && !dead ? pulse(t - weakT, 0, 0.35) : 0;
    const sag = Math.max(finishing ? 1 : 0, weak * 1.8);
    // the tower: a slow hum, recoil, a sag on the finish, a collapse when it dies
    const fall = dead ? easeIn(clamp((deadT - 1.25) / 2.4, 0, 1)) : 0;
    const hum = Math.sin(t * 1.1) * 0.06;
    const shiver = (bigFlash * 0.12 + roar * 0.12 + panic * 0.1 + (dead && deadT < 1.25 ? 0.14 : 0));
    tower.position.set(Math.sin(t * 37) * shiver, hum - sag * 0.8 - fall * 14, -rec);
    // the face-off: it leans in toward the bot while the grab locks on
    if (grab && !grab.fired) tower.position.z += ease(clamp((t - grab.t0) / grab.len, 0, 1)) * 1.1;
    tower.rotation.set(-sag * 0.06 + weak * 0.11 + fall * 0.32 - towerKb * 0.012, weak * 0.05, (finishing ? Math.sin(t * 1.6) * 0.02 : 0) - weak * 0.075 + fall * 0.12 + Math.sin(t * 31) * shiver * 0.01 + weak * Math.sin(t * 43) * 0.004);
    // colours: the phase palette, hotter with each phase
    const hot = ph >= 3 ? 1 : ph === 2 ? 0.35 : 0;
    for (const m of [frameMat, darkMat, armMat, sinkMat]) {
      const pale = m === frameMat || m === armMat;
      m.userData.u.uSeam.value.copy(S.phase >= 3 ? col.set('#ff7a3d') : ctx.pal.a).multiplyScalar((m === darkMat ? 0.6 : pale ? 0.6 : 0.9) * (S.phase >= 3 ? 1.8 : 1));
      if (pale) m.userData.u.uRim.value.setRGB(1, 1, 1).lerp(ctx.pal.a, 0.35).multiplyScalar(0.4); else m.userData.u.uRim.value.copy(ctx.pal.a).multiplyScalar(0.4);
      m.userData.u.uFlash.value = bigFlash * 0.5 + (S.hit || 0) * 0.22;
      m.userData.u.uHeat.value = dead ? smooth((deadT - 0.1) / 1.1) : finishing ? 0.2 + Math.sin(t * 7) * 0.08 : 0;
    }
    sinkMat.userData.u.uSeam.value.copy(ctx.pal.a).multiplyScalar(0.6 + hot * 1.4 + Math.sin(t * 3) * 0.2 * hot);
    sinkMat.userData.u.uHeat.value = Math.max(sinkMat.userData.u.uHeat.value, hot * (0.35 + Math.sin(t * 2.3) * 0.08));
    // the finisher's grab: the pipes run white-hot in the bot's hands before they tear out
    const grabHeat = FN.chargeT > 0 && FN.stabT < 0 ? smooth((t - FN.chargeT) / 0.8) : 0;
    pipeMat.userData.u.uSeam.value.set('#ff9a4d').multiplyScalar(0.7 + hot * 0.8 + Math.sin(t * 1.7) * 0.15 + grabHeat * 3);
    pipeMat.userData.u.uHeat.value = dead ? smooth((deadT - 0.1) / 1.1) : Math.max(hot * 0.25, grabHeat * 0.9);
    if (grabHeat > 0 && Math.random() < 0.5) { v1.set(T.x + (Math.random() < 0.5 ? -12 : 12), T.y + T.h / 2 + 4.4, T.z - 1.6).add(tower.position); K.fx.light(v1, '#ffb070', 45, 1.5, 26); if (Math.random() < dt * 40) K.fx.burst(v1, 3, '#ffc080', { speed: 6, g: 8, life: 0.5, size: 0.24 }); }
    const flick = finishing ? Math.sin(t * 9) * 0.35 : 0;
    // while an attack winds up at Art the trim and the screen's edge pulse red, faster as it closes in
    const warnU = stack ? clamp((t - stack.t0) / stack.len, 0, 1) : laser && !laser.fired ? clamp((t - laser.t0) / laser.len, 0, 1) : grab && !grab.fired ? clamp((t - grab.t0) / grab.len, 0, 1) : 0;
    const warn = warnU > 0 ? (0.45 + 0.55 * warnU) * (0.5 + 0.5 * Math.sin(t * (7 + warnU * 16))) : 0;
    ledMat.color.copy(ctx.pal.a).lerp(RED, Math.min(1, warnU * 1.5)).multiplyScalar(1.4 + Math.sin(t * 5) * 0.3 + flick + warn * 0.8);
    keyMat.color.copy(ctx.pal.a).multiplyScalar(0.9);
    // the trim: steady in phase 1, glitching in phase 2, running hot and red in phase 3; red while an attack winds up
    const tg = ph === 2 && Math.sin(t * 3.1) * Math.sin(t * 7.7) > 0.6 ? 0.35 : 1;
    trimMat.color.copy(ph >= 3 ? col.set('#ff5a3d') : ctx.pal.a).lerp(RED, Math.min(1, warnU * 1.5)).multiplyScalar((1.5 + warn + bigFlash * 2 + roar * 2 + (ph >= 3 ? Math.max(0, Math.sin(t * 6)) * 0.8 : 0)) * tg * (dead ? Math.max(0, 1 - deadT) : 1));
    ventMat.color.copy(ctx.pal.a).lerp(RED, hot * 0.4).multiplyScalar(1 + hot * 1.2 + Math.sin(t * 4) * 0.3 * hot + roar * 2);
    fanMat.color.copy(ctx.pal.a).multiplyScalar(0.8);
    beadMat.color.copy(ctx.pal.a).lerp(WHITE, 0.4).multiplyScalar(1.8);
    if (FN.chargeT > 0 && FN.stabT < 0) beadMat.color.copy(RED).lerp(WHITE, 0.3).multiplyScalar(3);
    // the screen
    const U = screenMat.uniforms;
    U.uT.value = t; U.uC.value.copy(ctx.pal.a); U.uPulse.value = (screenPulse + roar) * 0.4;
    U.uRed.value = (screenRed + warn * 0.35 + (finishing ? 0.4 + Math.sin(t * 9) * 0.2 : 0) + (lost ? 0.5 + Math.sin(t * 4) * 0.2 : 0)) * 0.6;
    U.uBreak.value = dead ? clamp(deadT / 0.7, 0, 0.5) + (deathFx.glass ? clamp((deadT - 1.05) * 3, 0, 0.5) : 0) : 0;
    U.uPanic.value = Math.max(panic, dead ? 0.5 * (1 - pulse(deadT, 0.3, 0.7)) : 0);
    U.uOn.value = boot < 3 ? pulse(boot, 0.35, 1.2) : pr >= 1.0 && pr < 1.9 ? pulse(pr, 1.0, 1.75) : 1;
    U.uHit.value = screenHit; U.uGlitch.value = glitch + panic * 0.6 + (dead ? 0.6 : 0) + weak * (0.35 + 0.35 * Math.pow(Math.max(0, Math.sin(t * 9)), 6));
    if (FN.chargeT > 0 && FN.stabT < 0) U.uRed.value = Math.max(U.uRed.value, 0.75 + 0.1 * Math.sin(t * 8));
    if (FN.code0T > 0) { U.uPanic.value = 0; U.uRed.value = 0.2; U.uPulse.value = 0.3 + Math.sin(t * 5) * 0.1; }
    if (FN.glassT > 0) U.uBreak.value = Math.max(U.uBreak.value, 0.5 + clamp((t - FN.glassT) * 2.5, 0, 0.5));
    if (FN.eyeDead) U.uBreak.value = Math.max(U.uBreak.value, 0.22 + clamp((t - FN.stabT) * 0.1, 0, 0.12));
    if (weak > 0) { U.uRed.value = Math.max(U.uRed.value, weak * (0.45 + Math.sin(t * 11) * 0.15)); U.uOn.value *= 1 - weak * (calmFlash ? 0.05 : 0.08 + 0.3 * Math.pow(Math.max(0, Math.sin(t * 9)), 6)); }
    // the glitch (uWreck): it creeps in under half HP, spikes on hits and phase breaks, runs strong through the stagger and
    // the phrase, and wrecks the screen in the finisher
    {
      const low = clamp((0.45 - hpFrac) / 0.45, 0, 1);
      let w = low * 0.2 + Math.min(0.3, glitch * 0.25) + panic * 0.3;
      if (weak > 0 || finishing) w = Math.max(w, (0.5 + 0.1 * Math.sin(t * 1.7)) * Math.max(weak, finishing ? 1 : 0) + low * 0.1);
      if (FN.on) w = Math.max(w, FN.wreck);
      if (dead) w = 1;
      U.uWreck.value = clamp(w, 0, 1); U.uCalm.value = calmFlash ? 1 : 0;
    }
    tower.updateMatrixWorld();

    // ----- phase 2: alarm beacons and searchlights; phase 3: the armour blows off, the cores under it burn, the floor cracks -----
    for (const L2 of lights2) {
      const on = ph >= 2 && !dead;
      L2.beacon.visible = on; L2.sweep.visible = on;
      if (on) {
        L2.beacon.rotation.y = t * 3;
        const sw = Math.sin(t * 0.7 + L2.sd * 1.3);
        L2.sweep.rotation.set(-0.55 + Math.sin(t * 0.45 + L2.sd) * 0.18, 0, L2.sd * (0.35 + sw * 0.45));
        L2.sweep.rotation.order = 'YXZ'; L2.sweep.rotation.y = L2.sd * 0.25;
      }
    }
    sweepMat.uniforms.uA.value = ph >= 3 ? 1.4 : 1;
    sweepMat.uniforms.uC.value.copy(ph >= 3 ? col.set('#ff7a3d') : col.set('#ff4d5e'));
    if (ph >= 3 && !ph3Seen && !dead) { ph3Seen = true; armourT = t; }
    for (const A of armour) {
      if (armourT < 0) { A.g.visible = true; A.core.visible = false; continue; }
      const s2 = t - armourT - (A.sd > 0 ? 0.25 : 0.05);
      if (s2 < 0) continue;
      if (A.t < 0) {
        A.t = t; A.v.set(A.sd * rnd(9, 13), rnd(10, 14), rnd(5, 9)); A.w.set(rnd(-4, 4), rnd(-3, 3), A.sd * rnd(3, 6));
        v1.copy(A.c).add(tower.position);
        K.fx.burst(v1, 90, '#ffb38a', { speed: 16, g: 10, life: 0.8, size: 0.35 }); K.fx.light(v1, '#ff7a3d', 60, 5); K.fx.shock(v1, C('#ff7a3d'), 0.6, 9, 0.5, { flat: false, face: ctx.camPos });
        ctx.juice.shake(0.6); sfx('shatter');
      }
      const age = t - A.t;
      A.v.y -= 22 * dt; A.g.position.addScaledVector(A.v, dt); A.g.rotation.x += A.w.x * dt; A.g.rotation.y += A.w.y * dt; A.g.rotation.z += A.w.z * dt;
      A.g.visible = age < 1.6; A.g.scale.setScalar(Math.max(0.01, 1 - smooth((age - 1.1) / 0.5)));
      A.core.visible = !dead;
    }
    coreMat.color.set('#ff7a3d').multiplyScalar(2 + Math.max(0, Math.sin(t * 5)) * 1.2);
    floorCracks.visible = armourT > 0 && !dead;
    if (floorCracks.visible) {
      const cu = clamp((t - armourT) / 1.2, 0, 1); crackMat.color.set('#ff7a3d').multiplyScalar((1.2 + Math.max(0, Math.sin(t * 2.3)) * 1.2) * cu);
      if (Math.random() < dt * 30) K.fx.spark(v1.set(T.x + rnd(-18, 18), 0.2, T.z + rnd(2, 16)), v2.set(rnd(-0.5, 0.5), rnd(3, 7), rnd(-0.5, 0.5)), C(Math.random() < 0.6 ? '#ff6a3d' : '#ffd28a', 1.6), { size: 0.22, life: 1.2, g: 2 });
    }
    // vents on the head open from phase 2 (and blast on a phase break); phase 3 leaks steam
    const open = Math.max(ph >= 2 ? 1 : 0, roar);
    for (const f of flaps) f.pv.rotation.y = f.sd * (0.1 + open * 0.9) * (dead ? 1.4 : 1);
    if ((ph >= 3 || roar > 0.2) && !dead && Math.random() < dt * (roar > 0.2 ? 40 : 6)) {
      const sd = Math.random() < 0.5 ? -1 : 1;
      v1.set(T.x + sd * 4.9, T.y + T.h / 2 + 3.1 + rnd(-0.6, 0.6), T.z - 0.6 + rnd(-1.4, 1.4)).add(tower.position);
      K.fx.spark(v1, v2.set(sd * rnd(2, 4), rnd(1.5, 3.5), rnd(-0.5, 0.5)), col.copy(ctx.pal.a).lerp(WHITE, 0.6).multiplyScalar(0.55), { size: rnd(0.5, 0.9), end: 1.4, life: 0.9, drag: 1.2, g: -1 });
    }
    // fans
    for (let i = 0; i < FANS.length; i++) {
      const [x, y, z, top] = FANS[i];
      tmpO.position.set(x, y, z); tmpO.rotation.set(top ? -Math.PI / 2 : 0, 0, t * (6 + ph * 3) * (i % 2 ? -1 : 1) * (dead ? Math.max(0, 1 - deadT * 0.5) : 1)); tmpO.scale.setScalar(1); tmpO.updateMatrix();
      fans.setMatrixAt(i, tmpO.matrix);
    }
    fans.instanceMatrix.needsUpdate = true;
    // data running down the cables: faster each phase, red while an attack winds up
    // (in the finisher's charge the power runs the other way, up the cables into the machine, fast and red)
    const upFlow = FN.chargeT > 0 && FN.stabT < 0;
    const flow = upFlow ? t * 1.7 : t * (0.22 + ph * 0.08);
    for (let i = 0; i < BEADS; i++) {
      const c = cables[i % cables.length], u = (flow + i * 0.137 + (i % 3) * 0.31) % 1, uu = upFlow ? u : 1 - u;
      c.getPointAt(uu, v1); c.getTangentAt(uu, v2);
      tmpO.position.copy(v1); tmpO.lookAt(v3.copy(v1).add(v2)); tmpO.scale.setScalar(dead ? 0.001 : 1); tmpO.updateMatrix();
      beads.setMatrixAt(i, tmpO.matrix);
    }
    beads.instanceMatrix.needsUpdate = true;

    // the eye: tracks Art, glances away now and then, a shutter that closes to a slit as the laser charges
    eye.position.copy(EYE0).add(v1.set(0, 0, -headKb * 0.9));
    eye.getWorldPosition(v1);
    const lookAt = v2.copy(art).setY(2.2);
    if (t > nextGlance && !laser && !stack) { lookAway = { t0: t, at: new V(rnd(-18, 18), rnd(2, 14), rnd(-2, 10)) }; nextGlance = t + rnd(2.5, 5.5); }
    if (lookAway && t - lookAway.t0 < (lookAway.len || 0.7)) lookAt.lerp(lookAway.at, hump((t - lookAway.t0) / (lookAway.len || 0.7)) * 0.9);
    if (stack) lookAt.set(T.x + Math.sin(t * 2) * 12, 16, T.z + 6);   // it watches its columns grow
    let charge = 0;
    if (laser) {
      const L = laser, u = clamp((t - L.t0) / L.len, 0, 1); charge = L.fired ? 0 : u;
      if (L.orb) L.orb.grow(0.3 + u * 0.9);
      if (L.mark) L.mark.set(u);
      if (!L.fired) {
        // the two pointer screens leave the orbit and take their places down the side
        const a1 = pulse(u, 0.15, 0.4), a2 = pulse(u, 0.3, 0.55), a3 = pulse(u, 0.45, 0.6);
        if (u > 0.35 && L.pinged < 1) { L.pinged = 1; sfx('relay'); K.fx.shock(L.R1, RED, 0.4, 3.2, 0.4, { flat: false, face: ctx.camPos }); }
        if (u > 0.5 && L.pinged < 2) { L.pinged = 2; sfx('relay'); K.fx.shock(L.R2, RED, 0.4, 3.2, 0.4, { flat: false, face: ctx.camPos }); }
        const fl = 0.75 + 0.25 * Math.sin(t * 40);
        aimLine(0, v1, L.R1, a1 > 0.99 ? 0.2 * fl : 0); aimLine(1, L.R1, L.R2, a2 > 0.99 ? 0.2 * fl : 0);
        // the last line sweeps over the floor toward Art over the second half
        const s = pulse(u, 0.5, 0.95);
        L.sweep.set(art.x + (1 - s) * 13 * L.s, 0.1, art.z - 1 - (1 - s) * 7);
        aimLine(2, L.R2, L.sweep, a3 > 0.99 ? 0.24 * fl : 0);
        aimMat.opacity = 0.9;
        if (a3 > 0.99 && Math.random() < dt * 30) K.fx.spark(L.sweep, v4.set(rnd(-2, 2), rnd(2, 5), rnd(-1, 1)), C('#ff6b78'), { size: 0.3, life: 0.4, g: 10 });
        if (Math.random() < dt * 40) K.fx.suck(v1, 3, 1, '#ff6b78', 0.4, 0.25);
        if (t - L.t0 > L.len + 0.8) endLaser();
      } else {
        aims.forEach(m => { m.visible = false; }); locks.forEach(m => { m.visible = false; });
        if (t - L.firedT > 1.2) laser = null;
      }
      // the head rears back as it charges
      if (laser && !laser.fired) lookAt.lerp(L.R1, 0.15);
    }
    // the finisher's charge: the eye locks on the bot, its lens blades shut to a slit, then open wide as it fires
    if (FN.chargeT > 0 && !FN.eyeDead) { charge = Math.max(charge, FN.fireT > 0 ? 1 : clamp((t - FN.chargeT) / 1.5, 0, 1)); ctx.artAim(lookAt); }
    if (dead) lookAt.set(T.x + Math.sin(t * 9) * 6, 30, T.z + 10);
    tmpO.position.copy(v1); tmpO.lookAt(lookAt);
    eye.quaternion.slerp(tmpO.quaternion.premultiply(qInv.copy(tower.quaternion).invert()), Math.min(1, dt * (lookAway && t - lookAway.t0 < 0.15 ? 14 : 6)));
    const bootOpen = boot < 3 ? pulse(boot, 0.7, 1.4) : 1, panicOpen = pr < 1.6 ? 1 - hump(clamp(pr / 1.6, 0, 1)) * 0.85 : 1;
    let shut = dead ? Math.max(0, 1 - deadT * 1.5) : (1 - charge * 0.75) * bootOpen * panicOpen * (1 - eyeBlink * 0.8);
    if (FN.fireT > 0 && !dead) shut = FN.eyeDead ? 1.7 : 1.25;
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + t * (0.2 + charge * 3); tmpO.position.set(Math.cos(a) * (0.6 + shut * 1.1), Math.sin(a) * (0.6 + shut * 1.1), 0.16); tmpO.rotation.set(0, 0, a + Math.PI / 2); tmpO.scale.setScalar(1); tmpO.updateMatrix(); shutter.setMatrixAt(i, tmpO.matrix); }
    shutter.instanceMatrix.needsUpdate = true;
    const eyeK = FN.eyeDead ? 1 : dead ? Math.max(0.1, 1 - deadT * 0.6) * (0.65 + 0.35 * Math.sin(t * 14)) : (finishing || panic > 0.1) ? 0.8 + 0.2 * Math.sin(t * 12) : 1;   // eased, no per-frame random
    irisMat.color.copy(charge > 0 ? col.set('#ff4d5e').multiplyScalar(FN.fireT > 0 ? 1.1 : 1.6 + charge * 2) : col.copy(ctx.pal.a).multiplyScalar(1.4 + bigFlash * 2 + roar * 2)).multiplyScalar(eyeK * bootOpen);
    pupilMat.color.setScalar(3 * eyeK * bootOpen);
    // the wound: the eye pours white light from the stab on
    if (FN.eyeDead && !dead) { irisMat.color.set('#3ee6ff').multiplyScalar(1.15 + Math.sin(t * 13) * 0.25); pupilMat.color.set('#ff6b78').multiplyScalar(1.3); }
    pupil.scale.setScalar(0.6 + charge * 0.8 + roar * 0.5 - (ph >= 3 ? 0.15 : 0));
    cross.visible = ph >= 3 && !dead; cross.rotation.z = t * 0.6;
    ctx.lightPool(1, v1, charge > 0 ? '#ff4d5e' : ctx.pal.a, (0.6 + charge * 1.5 + roar) * bootOpen);

    // ---------- the arms ----------
    const st = stack, stU = st ? clamp((t - st.t0) / st.len, 0, 1) : 0;
    for (const a of arms) {
      const sd = a.sd;
      a.flinch = Math.max(0, a.flinch - dt * 3);
      // typing: the hand hovers over its keyboard and hammers keys, in bursts with pauses
      a.kb.getWorldPosition(v1);
      const burst = smooth(0.5 + 0.7 * Math.sin(t * 0.7 + sd * 2.1) + 0.3 * Math.sin(t * 1.9 + sd));
      const tap = Math.max(0, Math.sin(t * (9 + ph * 1.5) + sd * 1.7)) * 0.6 * burst;
      a.target.set(v1.x - sd * 0.2, v1.y + 1.5 + tap + (1 - burst) * 0.5, v1.z - 0.4);
      // boot: the arms unfold from folded at the shoulders
      if (boot < 3) { const e = pulse(boot, 0.8, 2.0); v2.copy(a.sh).add(v3.set(-sd * 1.5, -6.5, 2.5)); a.target.lerpVectors(v2, a.target, e); }
      // compile: one hand rises and slams the enter key
      const cu = t - compileT;
      if (cu < 0.8 && a === arms[compileArm]) { const s = cu < 0.25 ? ease(cu / 0.25) : 1 - smooth((cu - 0.25) / 0.55); a.target.y += 3 * (cu < 0.12 ? cu / 0.12 : 1) * (1 - s) + (cu > 0.12 && cu < 0.25 ? -1 : 0); }
      // overflow: the hand comes up beside the tower to hold its column; the column grows, it strains
      if (st) {
        const e = ease(Math.min(1, stU * 3));
        v2.set(T.x + sd * 17, 10.5 + Math.sin(t * 7 + sd) * 0.25 * stU, T.z + 6.5);
        // anticipation: at the end it leans back, ready to throw
        v2.z -= pulse(stU, 0.75, 1) * 2; v2.y += pulse(stU, 0.75, 1) * 1.2;
        v2.x += Math.sin(t * 11 + sd) * 0.15 * stU;   // straining
        a.target.lerp(v2, e);
      }
      // the throw: a hard swing forward and in, then back to typing
      const tu = t - a.throwT;
      if (tu < 1.1) {
        const sw = tu < 0.18 ? ease(tu / 0.18) : 1 - smooth((tu - 0.35) / 0.75);
        v2.set(T.x + sd * 14, 9, T.z + 10.5);
        a.target.lerp(v2, clamp(sw, 0, 1));
      }
      // the grab: the arm draws back over its shoulder, claw open and trembling, then lunges at the bot. Blocked, the
      // claw hits the shield and is thrown back; missed, it closes on the bot and squeezes before letting go
      let gS = -1;
      if (grab && a === grab.a) {
        if (!grab.fired) {
          const u = clamp((t - grab.t0) / grab.len, 0, 1), e = ease(Math.min(1, u * 2.2));
          // (Gid: "the hand suddenly jerks ... fuses with the column") drawn up and forward, out past the rack, never back
          // behind the shoulder where the arm flipped and went through the column
          v2.copy(a.sh).add(v3.set(sd * 5.5, 2.5 + u, 4 + u)); v2.x += Math.sin(t * 31) * 0.12 * u; v2.y += Math.sin(t * 27) * 0.1 * u;
          a.target.lerp(v2, e);
        } else if (!grab.off) {
          gS = t - grab.fT;
          const at2 = grab.hit ? ctx.artAim(v2) : ctx.shieldAt(v2);
          // the arm swings out toward the bot as far as it reaches, and the claw flies the rest of the way on its cable
          const hold = grab.hit ? 0.9 : 0.45;
          // (the arm keeps beside the screen and low, so neither it nor the cable crosses the code lines)
          v4.set(T.x + sd * 15, 3.5, T.z + 12);
          a.target.lerp(v4, gS < hold ? 1 : 1 - smooth((gS - hold) / 0.6));
          a.clawTo.copy(at2); if (!grab.hit && gS > 0.18) a.clawTo.add(v3.set(0, 1.2, -2).multiplyScalar(smooth((gS - 0.18) / 0.27)));
          a.clawOut = gS < 0.18 ? ease(gS / 0.18) : gS < hold ? 1 : 1 - smooth((gS - hold) / 0.45);
          if (gS >= 0.18 && !grab.done) {
            grab.done = true;
            if (grab.hit) { K.fx.burst(at2, 60, '#ff8a8a', { speed: 11, g: 8, life: 0.6, size: 0.3 }); K.fx.light(at2, '#ff4d5e', 50, 4); ctx.juice.shake(0.6); sfx('cxClang', 0); }
            else { K.fx.burst(at2, 70, '#e8f4ff', { speed: 14, g: 6, life: 0.5, size: 0.3 }); K.fx.shock(at2, WHITE, 0.6, 6, 0.4, { flat: false, face: ctx.camPos }); K.fx.light(at2, '#cfe8ff', 45, 4); a.flinch = 1; ctx.juice.shake(0.35); sfx('cxClang', 1); }
          }
          if (grab.hit && gS > 0.18 && gS < 0.9 && Math.random() < dt * 30) K.fx.spark(at2, v3.set(rnd(-3, 3), rnd(1, 4), rnd(-3, 3)), C('#ffb38a', 1.4), { size: 0.25, life: 0.4, g: 10 });
          if (gS > 1.6) endGrab();
        } else endGrab();
        a.grabGrip = !grab ? 0 : !grab.fired ? -0.7 : 1.0;
        if (!grab || !grab.fired) a.clawOut = 0;
      } else { a.grabGrip = 0; a.clawOut = 0; }
      // the phase change: arms flung wide
      if (roar > 0) { v2.set(T.x + sd * 25, T.y + 11, T.z + 6); a.target.lerp(v2, roar); }
      // fork bomb: a hand points at Art as the drones launch
      if (a.launch && t - a.launch < 1.2) { const e = hump((t - a.launch) / 1.2); v2.copy(art).lerp(a.sh, 0.55).setY(10); a.target.lerp(v2, e); }
      // hits: a flinch up and back
      a.target.y += a.flinch * 0.8; a.target.z -= a.flinch * 0.8;
      // the finish: hands hang; a win for the boss: arms raised
      if (finishing || FN.on) a.target.set(a.sh.x + sd * 1.5, 3, a.sh.z + 3);
      // the finisher: the left arm swings down at the bot; the right reaches for it, then hangs limp
      const sw = t - (a.swingT ?? -9), gr = t - (a.grabT ?? -9);
      if (sw >= 0 && sw < 1.4) { ctx.artAim(v2); a.target.lerp(v2, ease(sw / 0.3)); }
      if (gr >= 0 && gr < 1.2) { ctx.artAim(v2); a.target.lerp(v2, ease(gr / 0.4) * 0.85); }
      if (a.limp) a.target.set(a.sh.x + sd * 2.5, 1.6 + Math.sin(t * 7 + sd) * 0.25, a.sh.z + 2.5);
      if (lost && !dead) a.target.set(a.sh.x + sd * 4, a.sh.y + 4 + Math.sin(t * 3 + sd) * 0.6, a.sh.z + 4);
      a.cur.lerp(a.target, Math.min(1, dt * (gS >= 0 && gS < 0.3 ? 26 : sw >= 0 && sw < 0.5 ? 16 : tu < 0.4 ? 22 : st ? 6 : 10)));
      // the shoulder moves with the tower
      const shW = a.shW;
      shW.copy(a.sh).add(tower.position);
      a.pole.copy(shW).add(v4.set(sd * 6, 2, -8));
      solveArm({ sh: shW, elbow: a.elbow, wrist: a.wrist }, a.cur, a.pole);
      if (a.cut) {
        // the part cut off falls free and tumbles (the forearm, or the whole arm from the shoulder); the stump sparks
        const c = a.cut, pts = c.mode === 'elbow' ? [[c.E, c.vE], [c.W, c.vW]] : [[c.S, c.vS], [c.E, c.vE], [c.W, c.vW]];
        for (const [p, vv] of pts) { vv.y -= 26 * dt; p.addScaledVector(vv, dt); }
        if (c.mode === 'shoulder') { v2.copy(c.E).sub(c.S); const L0 = v2.length() || 1; c.E.copy(c.S).addScaledVector(v2, UPPER / L0); }
        v2.copy(c.W).sub(c.E); const L = v2.length() || 1; c.W.copy(c.E).addScaledVector(v2, FORE / L);
        for (const [p, vv] of pts) if (p.y < 0.7) {
          p.y = 0.7;
          if (vv.y < -7 && !c.landed) { c.landed = true; sfx('cxClang', c.mode === 'elbow' ? 0 : 1); dustAt(v3.copy(p).setY(0.1), 8, 0.8); chunksAt(v3, 5, 0.8); flashAt(v3.setY(0.6), 6, '#ffd2b8', 0.12); ctx.juice.shake(0.25); }
          if (vv.y < -5) K.fx.burst(v3.copy(p).setY(0.3), 12, '#cfefff', { speed: 6, up: 2, g: 12, life: 0.5, size: 0.3, floor: 0.05 });
          vv.y *= -0.3; vv.x *= 0.6; vv.z *= 0.6;
        }
        if (Math.random() < dt * 25) K.fx.burst(c.mode === 'elbow' ? a.elbow : shW, 4, Math.random() < 0.5 ? '#ffd0a0' : '#3ee6ff', { speed: 6, g: 10, life: 0.5, size: 0.22 });
      }
      if (dead && deadT > 0.6 && !a.cut) {
        // the arms come off at the shoulder and drop, bouncing once
        if (!a.fallen) {
          a.fallen = true; a.fallV.set(sd * 4, 4, 3); a.fallP = a.wrist.clone(); a.fallE = a.elbow.clone(); a.fallS = shW.clone(); a.fallVy = [0, 0, 0];
          K.fx.burst(shW, 50, '#ffd9a0', { speed: 10, g: 10, life: 0.8, size: 0.3 }); K.fx.light(shW, '#ffb070', 30, 4);
          sfx('shatter');
        }
        [a.fallP, a.fallE, a.fallS].forEach((p, k) => {
          a.fallVy[k] -= 26 * dt; p.x += a.fallV.x * dt * (1 - k * 0.3); p.z += a.fallV.z * dt; p.y += a.fallVy[k] * dt;
          if (p.y < 0.7) { p.y = 0.7; if (a.fallVy[k] < -6) { K.fx.burst(v3.copy(p).setY(0.3), 14, '#cfefff', { speed: 6, up: 2, g: 12, life: 0.6, size: 0.35, floor: 0.05 }); } a.fallVy[k] *= -0.25; a.fallV.multiplyScalar(0.7); }
        });
        a.wrist.copy(a.fallP); a.elbow.copy(a.fallE); shW.copy(a.fallS);
      }
      let uS = shW, uE = a.elbow, fE = a.elbow, fW = a.wrist;
      if (a.cut && a.cut.mode === 'elbow') { fE = a.cut.E; fW = a.cut.W; }
      if (a.cut && a.cut.mode === 'shoulder') { uS = a.cut.S; uE = fE = a.cut.E; fW = a.cut.W; }
      placeSeg(a.up, uS, uE); placeSeg(a.fo, fE, fW);
      a.jS.position.copy(shW); a.jE.position.copy(uE);
      a.ring.position.copy(uE); a.ring.lookAt(v3.copy(uE).add(v4.copy(fW).sub(uS)));
      // the piston: from the shoulder housing, out along the upper arm, to the middle of the forearm
      v3.copy(shW).add(v4.set(0, 1.1, 0.6)); v4.copy(a.elbow).lerp(a.wrist, 0.35);
      a.pist.position.copy(v3); a.pist.lookAt(v4); const pl = v3.distanceTo(v4); a.pist.scale.set(1, 1, pl * 0.55);
      a.rod.position.copy(v4); a.rod.lookAt(v3); a.rod.scale.set(1, 1, pl * 0.55);
      a.hand.position.copy(fW); tmpO.position.copy(fE); tmpO.lookAt(fW); a.hand.quaternion.copy(tmpO.quaternion); a.hand.rotateX(st ? -0.3 : 0.5);
      a.cable.visible = a.clawOut > 0.01;
      if (a.cable.visible) {
        a.hand.position.lerpVectors(fW, a.clawTo, a.clawOut);
        tmpO.position.copy(fW); tmpO.lookAt(a.clawTo); a.hand.quaternion.copy(tmpO.quaternion);
        v3.copy(a.hand.position).sub(fW); const cl = v3.length();
        a.cable.position.copy(fW).addScaledVector(v3, 0.5); a.cable.quaternion.setFromUnitVectors(v4.set(0, 1, 0), v3.normalize()); a.cable.scale.set(1, Math.max(0.01, cl), 1);
      }
      const grip = a.grabGrip ? a.grabGrip : st ? 0.9 : tu < 0.5 ? -0.3 : 0;
      a.hand.updateMatrixWorld();
      a.fingers.forEach((f, i) => { f.rotation.x = 0.4 + grip + (st || tu < 0.5 ? 0 : Math.max(0, Math.sin(t * 9 + i * 1.3 + sd)) * 0.5 * burst) + (finishing ? 0.7 : 0); f.updateMatrix(); fingerIM.setMatrixAt((sd < 0 ? 0 : 5) + i, fm4.multiplyMatrices(a.hand.matrixWorld, f.matrix)); });
      a.kb.visible = !dead || deadT < 0.6;
      a.kb.position.y = 4.2 + Math.sin(t * 1.3 + sd) * 0.15 - sag * 1.5 - (boot < 3 ? (1 - pulse(boot, 0.5, 1.5)) * 3 : 0);
    }

    fingerIM.instanceMatrix.needsUpdate = true;

    // ---------- the overflow's columns ----------
    if (st) {
      st.mark && st.mark.set(stU);
      // the screen pushes blocks out of its top corners onto the columns, bottom first
      const want = Math.min(9, Math.floor(stU * 11));
      for (const [si, a] of arms.entries()) {
        while (st.n[si] < want) {
          const i = st.n[si]++;
          const b = addBlock({ mode: 'rise', side: a.sd, i, s: 1.3, from: new V(T.x + a.sd * 11.2, T.y + T.h / 2 + 0.6, T.z + 0.8), t: 0, dur: 0.28, c: new THREE.Color() });
          if (!b) break;
          b.p.copy(b.from);
          if (si === 0) sfx('stackPush', i);
        }
      }
      if (t - st.t0 > st.len + 1.2) endStack(true);
    }
    // every block: rising to its slot, held in a column, flying at Art, or falling as debris
    let nb = 0;
    for (let i = blocks.length - 1; i >= 0; i--) {
      const b = blocks[i];
      b.t += dt;
      if (b.mode === 'rise' || b.mode === 'col') {
        const a = arms[b.side < 0 ? 0 : 1];
        colBase(a, v1);
        const lean = (st ? pulse(stU, 0.4, 1) : 0) * 0.035 * b.i;
        // the column sways more the taller it gets, and leans back before the throw
        v1.add(v2.set(Math.sin(t * 3.1 + b.side) * 0.06 * b.i * b.i * (st ? stU : 0) + b.side * lean * b.i * 0.5, b.i * 1.4, -lean * b.i * 1.4));
        if (b.mode === 'rise') { const e = ease(b.t / b.dur); b.p.lerpVectors(b.from, v1, e); b.p.y += hump(b.t / b.dur) * 2; if (b.t >= b.dur) { b.mode = 'col'; K.fx.burst(v1, 6, ctx.pal.a, { speed: 3, g: 0, life: 0.3, size: 0.25 }); } }
        else b.p.copy(v1);
        b.r.set(Math.sin(t * 2 + b.i) * 0.05, b.side * 0.2, Math.sin(t * 3 + b.i) * 0.06 * (st ? stU : 0));
        // from palette to red as it overflows
        b.c.copy(ctx.pal.a).lerp(RED, st ? pulse(stU, 0.35, 0.9) : 1); b.k = 1.6 + (st ? stU : 0) * 1.0 + Math.sin(t * 12 + b.i) * 0.25 * (st ? stU : 0);
      } else if (b.mode === 'arc') {
        if (b.t < 0) { colBase(arms[b.side < 0 ? 0 : 1], v1); b.p.copy(v1).add(v2.set(0, b.i * 1.4, 0)); }
        else {
          const u = clamp(b.t / b.dur, 0, 1), k = 1 - u;
          b.p.set(0, 0, 0).addScaledVector(b.from, k * k).addScaledVector(b.ctl, 2 * k * u).addScaledVector(b.to, u * u);
          b.r.addScaledVector(b.w, dt);
          if (Math.random() < dt * 40) K.fx.spark(b.p, v2.set(0, 0, 0), b.hit ? C('#ff6b78') : C('#ff9aa5'), { size: 0.4, end: 0, life: 0.25, drag: 0 });
          if (u >= 1) {
            // it lands: on Art a red crunch, on the barrier a cyan shatter that throws it off
            K.fx.burst(b.p, 10, b.hit ? '#ff8a8a' : '#bfefff', { speed: 9, g: 10, life: 0.45, size: 0.3 });
            if (b.i % 4 === 0) { K.fx.shock(v2.copy(b.p), b.hit ? RED : C('#3ee6ff'), 0.4, 3.6, 0.3, { flat: false, face: ctx.camPos }); sfx('stackCrash', b.hit ? 1 : 0); }
            if (!stackHitDone) { stackHitDone = true; K.fx.light(b.p, b.hit ? '#ff4d5e' : '#3ee6ff', 60, 3.5); K.fx.burst(b.p, 50, b.hit ? '#ffb3b3' : '#e0fbff', { speed: 14, g: 8, life: 0.6, size: 0.36 }); K.fx.shock(v2.copy(art).setY(0.12), b.hit ? RED : C('#3ee6ff'), 1, 9, 0.6); }
            b.mode = 'fall'; b.t = 0; b.life = 1.2;
            b.v.set(rnd(-6, 6), rnd(3, 8), b.hit ? rnd(-2, 4) : rnd(-7, -2));
            if (!b.hit) b.c.set('#3ee6ff');
          }
        }
      } else if (b.mode === 'drift' || b.mode === 'suck') {
        // the decompiled armour drifts off the frame, then the implosion pulls it into the core
        if (b.mode === 'drift') { b.p.addScaledVector(b.v, dt); b.v.multiplyScalar(1 - dt * 0.6); }
        else { b.p.lerp(FN.core, 1 - Math.exp(-dt * (1.5 + b.t * 7))); b.c.lerp(WHITE, Math.min(1, dt * 2)); }
        b.r.addScaledVector(b.w, dt * (b.mode === 'suck' ? 3 : 1));
        if (b.t > b.life || (b.mode === 'suck' && b.p.distanceTo(FN.core) < 0.5)) { blocks.splice(i, 1); continue; }
      } else {
        b.v.y -= 22 * dt; b.p.addScaledVector(b.v, dt); b.r.addScaledVector(b.w, dt);
        if (b.p.y < b.s * 0.45) { b.p.y = b.s * 0.45; b.v.y *= -0.35; b.v.x *= 0.6; b.v.z *= 0.6; b.w.multiplyScalar(0.6); }
        if (b.t > b.life) { blocks.splice(i, 1); continue; }
      }
      const sc = b.s * (b.mode === 'suck' ? clamp(b.p.distanceTo(FN.core) / 5, 0.1, 1) : b.mode === 'fall' ? Math.min(1, (b.life - b.t) * 2.5) : b.mode === 'rise' ? 0.4 + 0.6 * ease(b.t / b.dur) : 1);
      tmpO.position.copy(b.p); tmpO.rotation.set(b.r.x, b.r.y, b.r.z); tmpO.scale.setScalar(Math.max(0.01, sc)); tmpO.updateMatrix();
      blkFrame.setMatrixAt(nb, tmpO.matrix); blkFace.setMatrixAt(nb, tmpO.matrix);
      blkFace.setColorAt(nb, col.copy(b.c).multiplyScalar(b.k * (b.mode === 'fall' ? 0.7 : 1)));
      nb++;
    }
    blkFrame.count = blkFace.count = nb;
    if (nb) { blkFrame.instanceMatrix.needsUpdate = blkFace.instanceMatrix.needsUpdate = true; blkFace.instanceColor.needsUpdate = true; }

    // ---------- satellites orbit the tower; faster each phase, out of the way of the columns ----------
    const room = st ? ease(Math.min(1, stU * 3)) * 5 : 0;
    for (let i = 0; i < SAT; i++) {
      const s = satS[i];
      s.kick = Math.max(0, s.kick - dt * 6);
      const ring = i % 2, a = t * (ring ? -0.22 : 0.3) * (1 + (ph - 1) * 0.35) * (S.enraged ? 1.5 : 1) + i / SAT * Math.PI * 2;
      const r = 17 + ring * 3 + s.kick * 0.4 + room;
      v1.set(T.x + Math.cos(a) * r, T.y + 2 + Math.sin(a) * r * 0.55, T.z + 2 + Math.sin(a * 2) * 1.2);
      if (boot < 3) v1.lerp(v3.set(T.x + Math.cos(a) * 3, T.y + 2, T.z - 2), 1 - pulse(boot, 0.6, 2.2));
      // the laser's two pointer screens leave the orbit for their places down the side
      let relay = 0;
      if (laser && (i === laser.sat[0] || i === laser.sat[1])) {
        const L = laser, u = clamp((t - L.t0) / L.len, 0, 1), k = i === L.sat[0] ? pulse(u, 0.1, 0.35) : pulse(u, 0.2, 0.48);
        relay = L.fired ? 1 - pulse(t - L.firedT, 0.3, 1.1) : k;
        v1.lerp(i === L.sat[0] ? L.R1 : L.R2, relay);
      }
      s.relay = relay;
      if (laser && (i === laser.sat[0] || i === laser.sat[1])) { const lk = locks[i === laser.sat[0] ? 0 : 1]; lk.visible = relay > 0.6 && !laser.fired; if (lk.visible) { lk.position.copy(v1); lk.lookAt(ctx.camPos); lk.rotateZ(t * 2.5 * (i % 2 ? 1 : -1)); lk.scale.setScalar(0.8 + (1 - relay) * 2 + Math.sin(t * 14) * 0.05); } }
      if (dead || s.fall) {
        // they drop out of the sky one after another and shatter on the floor (the finisher's break-up drops them early)
        if (dead && !s.fall && deadT > 0.2 + i * 0.04) s.fall = { p: s.p.clone(), vy: 0, done: false };
        if (s.fall) {
          s.fall.vy -= 24 * dt; s.fall.p.y += s.fall.vy * dt;
          if (s.fall.p.y < 0.4 && !s.fall.done) { s.fall.done = true; K.fx.burst(v3.copy(s.fall.p).setY(0.4), 16, ctx.pal.a, { speed: 7, up: 2, g: 12, life: 0.6, size: 0.3, floor: 0.05 }); if (i % 4 === 0) sfx('shatter'); }
          v1.copy(s.fall.p);
        }
      }
      s.p.copy(v1);
      tmpO.position.copy(v1);
      if (relay > 0.01) { eye.getWorldPosition(v3); tmpO.lookAt(i === laser.sat[0] ? v3 : v4.copy(art)); }
      else { tmpO.lookAt(v2.copy(v1).add(v3.set(0, 0, 10))); tmpO.rotation.z = Math.sin(a) * 0.3; }
      const gone = s.fall && s.fall.done;
      tmpO.scale.setScalar(gone ? 0.001 : 1 + relay * 0.7); tmpO.updateMatrix();
      sats.setMatrixAt(i, tmpO.matrix);
      tmpO.translateZ(0.13); tmpO.updateMatrix(); faces.setMatrixAt(i, tmpO.matrix);
      faces.setColorAt(i, col.copy(ctx.pal.a).lerp(RED, relay).multiplyScalar((1 + bigFlash + relay * 1.2) * (boot < 3 ? pulse(boot, 0.6, 1.6) : 1)));
    }
    for (let i = 0; i < RS; i++) {
      tmpO.position.copy(RSP[i]).add(tower.position); tmpO.rotation.set(0, 0, 0); tmpO.scale.set(1.9, 1.05, 1); tmpO.updateMatrix();
      faces.setMatrixAt(SAT + i, tmpO.matrix);
      faces.setColorAt(SAT + i, col.copy(ctx.pal.a).lerp(RED, Math.max(screenRed, hot * 0.25)).multiplyScalar((dead ? 0.15 : 0.9) * (boot < 3 ? pulse(boot, 0.4, 1.0) : 1)));
    }
    sats.instanceMatrix.needsUpdate = faces.instanceMatrix.needsUpdate = true; faces.instanceColor.needsUpdate = true;
    codeMat.uniforms.uT.value = t;

    // ---------- the rack hatches: open for the fork bomb and in phase 3 ----------
    const bu = t - bombT, hatchOpen = Math.max(bu < 2.5 ? pulse(bu, 0, 0.3) * (1 - pulse(bu, 1.8, 2.5)) : 0, ph >= 3 && !dead ? 0.35 : 0);
    for (const h of hatches) h.pv.rotation.x = h.hz * hatchOpen * 1.6;
    if (hatchOpen > 0.5 && Math.random() < dt * 30) { const r = RACK[Math.random() < 0.5 ? 0 : 1]; K.fx.spark(v1.set(r.x + rnd(-1.2, 1.2), 20.2, r.z + rnd(-1, 1)), v2.set(rnd(-1, 1), rnd(3, 6), rnd(-1, 1)), RED, { size: 0.3, life: 0.5, g: 2 }); }

    // ---------- drones fly a wide arc from the racks round the side to Art ----------
    for (const [, d] of drones) {
      const u = clamp(1 - d.left / Math.max(1, d.total), 0, 1);
      // a short hover over the rack (the launch), then the arc
      const h = pulse(u, 0, 0.12), fl = pulse(u, 0.12, 1);
      v1.copy(d.from).add(v2.set(d.sd * 2.5 * h, 4 * h, 2.5 * h));
      if (fl > 0) {
        ctx.artAim(v3); v3.y += 0.6;
        const k = 1 - fl, ctl = v4.set(T.x + d.sd * 23, 17, T.z + 9);
        v5.set(0, 0, 0).addScaledVector(v1, k * k).addScaledVector(ctl, 2 * k * fl).addScaledVector(v3, fl * fl * 0.92 + 0.08 * fl);
        v1.copy(v5);
      }
      d.vel.copy(v1).sub(d.pos);
      d.pos.lerp(v1, Math.min(1, dt * 10));
      // tilt into the flight, rotors spinning, the eye blinking faster as it closes in
      d.m.rotation.set(clamp(d.vel.z * 3, -0.6, 0.6) + Math.sin(t * 6) * 0.1, t * 2.2, clamp(-d.vel.x * 3, -0.6, 0.6));
      d.m.children[1].rotation.y = t * 40;
      d.m.children[0].visible = Math.sin(t * (8 + u * 30)) > -0.3;
      if (Math.random() < dt * 30) K.fx.spark(d.pos, v3.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)), RED, { size: 0.28, life: 0.35, drag: 3 });
      d.left = Math.max(0, d.left - dt * 1000);
    }
    rotorMat.color.copy(RED).multiplyScalar(0.35);

    if (weak > 0.2 && Math.random() < dt * 22 * weak) {
      const sd = Math.random() < 0.5 ? -1 : 1;
      v1.set(T.x + sd * (T.w / 2 + rnd(0, 2)), T.y + rnd(-T.h / 2, T.h / 2 + 4), T.z + 1.4).applyMatrix4(tower.matrixWorld);
      K.fx.burst(v1, 10, Math.random() < 0.6 ? '#ffd9a0' : '#ffffff', { speed: 7, g: 12, life: 0.6, size: 0.22 });
      if (Math.random() < 0.3) K.fx.light(v1, '#ffb070', 12, 8, 14);
    }
    pressureUpdate(t, dt);
    finUpdate(t, dt);
    drawPressure(t);
    // ---------- light on the floor ----------
    ctx.lightPool(2, v1.set(T.x, 3, T.z + 4), ctx.pal.a, (0.5 + screenPulse * 0.8) * (boot < 3 ? pulse(boot, 0.35, 1.2) : 1) * (dead ? Math.max(0, 1 - deadT * 0.3) : 1));
    // the side pools turn into the alarm in phase 2 (red, turning with the beacons) and the fire in phase 3
    const alarmC = S.phase >= 3 ? '#ff7a3d' : S.phase === 2 ? '#ff4d5e' : ctx.pal.a, alarmK = S.phase >= 2 ? 0.9 + 0.8 * Math.max(0, Math.sin(t * 3)) : 0.35;
    ctx.lightPool(3, v1.set(T.x - 14, 4, T.z + 2), alarmC, alarmK + hot * 0.15);
    ctx.lightPool(4, v1.set(T.x + 14, 4, T.z + 2), alarmC, (S.phase >= 2 ? 0.9 + 0.8 * Math.max(0, Math.sin(t * 3 + Math.PI)) : 0.35) + hot * 0.15);
    if (screenRed > 0.5) ctx.lightPool(5, v1.set(T.x, T.y, T.z + 2), '#ff4d5e', screenRed);
    else if (laser && !laser.fired) ctx.lightPool(5, laser.R2, '#ff4d5e', 0.6);
    if (scorch > 0.01) ctx.lightPool(0, scorchAt, '#ff4d5e', scorch * 1.4);
    else if (st) ctx.lightPool(0, v1.set(T.x + Math.sin(t * 2) * 18, 6, T.z + 6), '#ff4d5e', stU * 0.8);

    // ---------- death ----------
    if (dead) {
      if (deadT < 1.25 && Math.random() < dt * 30) K.fx.burst(v1.set(T.x + rnd(-11, 11), T.y + rnd(-6, 6) - fall * 14, T.z + 1.2), 4, Math.random() < 0.5 ? '#ffffff' : ctx.pal.a, { speed: 6, g: 12, life: 0.8, size: 0.28 });
      if (deadT > 0.45 && !deathFx.eye) {
        deathFx.eye = true; eye.getWorldPosition(v1);
        // held down: the teardown shot is a close-up on the eye when it goes
        K.fx.burst(v1, 80, '#ffffff', { speed: 18, g: 6, life: 0.9, size: 0.34 });
        K.fx.burst(v1, 50, ctx.pal.a, { speed: 12, g: 6, life: 1.2, size: 0.4 });
        K.fx.shock(v1, WHITE, 0.6, 9, 0.6, { flat: false, face: ctx.camPos, k: 0.55 });
        K.fx.light(v1, '#ffffff', 35, 3, 40);
        ctx.juice.shake(0.5); ctx.juice.stop(80); ctx.juice.flash(0.15); sfx('zap');
      }
      if (deadT > 0.85 && !deathFx.panels) {
        // the corner blocks and side panels blow off the frame
        deathFx.panels = true; sfx('shatter');
        for (let i = 0; i < 14; i++) {
          const sd = i % 2 ? 1 : -1, y = T.y - T.h / 2 + (i / 14) * (T.h + 4);
          addBlock({ mode: 'fall', p: new V(T.x + sd * (T.w / 2 + 0.8), y, T.z + 0.2).add(tower.position), v: new V(sd * rnd(6, 12), rnd(4, 10), rnd(2, 8)), w: new V(rnd(-8, 8), rnd(-8, 8), rnd(-8, 8)), s: rnd(0.9, 1.6), c: ctx.pal.a.clone(), life: 2.4, k: 0.9 });
        }
        K.fx.burst(v1.set(T.x, T.y, T.z + 1).add(tower.position), 80, '#ffd9a0', { speed: 14, g: 10, life: 0.9, size: 0.35 });
      }
      if (deadT > 1.05 && !deathFx.glass) {
        // the screen shatters out toward the floor
        deathFx.glass = true; sfx('shatter');
        for (let i = 0; i < 16; i++) addBlock({ mode: 'fall', p: new V(T.x + rnd(-10, 10), T.y + rnd(-5, 5), T.z + 1.4).add(tower.position), v: new V(rnd(-4, 4), rnd(0, 5), rnd(4, 10)), w: new V(rnd(-10, 10), rnd(-10, 10), rnd(-10, 10)), s: rnd(0.5, 1.1), c: WHITE.clone(), life: 2, k: 0.7 });
        K.fx.burst(v1.set(T.x, T.y, T.z + 1.5).add(tower.position), 120, '#e8fbff', { speed: 12, g: 12, life: 1, size: 0.3, dir: v2.set(0, 0, 1), dirK: 0.8 });
      }
      if (deadT > 1.25 && !deathFx.core) {
        // the core under the heatsink blows and the tower goes down
        deathFx.core = true;
        v1.set(T.x, T.y + T.h / 2 + 4.5, T.z - 0.6).add(tower.position);
        // in the finisher it blows in colour (the explosion is already on screen and must not wash out)
        const hot = FN.on ? '#ffb070' : '#ffffff';
        K.fx.burst(v1, FN.on ? 90 : 170, hot, { speed: 26, g: 8, life: 1.3, size: 0.45 });
        K.fx.burst(v1, 100, ctx.pal.a, { speed: 16, g: 6, life: 1.7, size: 0.55 });
        if (!FN.on) K.fx.shock(v1, C(hot), 1, 24, 1.1, { flat: false, face: ctx.camPos, k: 0.6 });   // no haze disc over the finisher's wide
        K.fx.shock(v2.set(T.x, 0.1, T.z + 2), ctx.pal.a, 2, 40, 1.4);
        K.fx.light(v1, FN.on ? '#ff9a4d' : '#ffffff', FN.on ? 40 : 80, 1.8, 60);
        ctx.juice.shake(1); ctx.juice.stop(120); ctx.juice.flash(FN.on ? 0.2 : 0.4); if (!FN.on) { sfx('boom'); sfx('collapse'); }
        ctx.shed(v1, 30, C(hot), 2, 1);
      }
      if (deadT > 1.25 && deadT < 4.2 && Math.random() < dt * 16) K.fx.burst(v1.set(T.x + rnd(-14, 14), 0.4, T.z + rnd(-2, 5)), 6, '#cfefff', { speed: 6, up: 2, g: 12, life: 0.8, size: 0.4, floor: 0.05 });
    }
  }

  function reset() {
    finReset();
    dead = false; deadT = 0; endStack(false); blocks.length = 0; endLaser(); Object.keys(deathFx).forEach(k => { deathFx[k] = false; });
    for (const a of arms) { a.fallen = false; a.throwT = -9; }
    for (const s of satS) s.fall = null;
    for (const [, d] of drones) d.m.visible = false; drones.clear(); fate.clear();
  }
  function anchor(key, out) {
    if (key === 'core' || key === 'body') return eye.getWorldPosition(out).add(v4.set(0, 0.5, 0));
    if (key.startsWith('packet:')) { const d = drones.get(key.slice(7)); return d ? out.copy(d.pos).setY(d.pos.y + 1.6) : null; }
    if (key === 'head') return eye.getWorldPosition(out);
    return null;
  }
  function worldOf(at, out) {
    if (at === 'wall') return WL.on ? out.set(WL.x, 3.4, WL.z - (PR.wall ? PR.wall.r : 3)) : out.copy(art).setY(3);
    if (at && at.startsWith('line:')) return out.set(T.x + rnd(-8, 8), T.y + rnd(-3.5, 3.5), T.z + 1.2);
    return eye.getWorldPosition(out);
  }
  // where Art's counter shot goes on a block: a column's top, or the low pointer screen (both beside the screen)
  // raid-help.js: the eye looks at a helper (or along the squad's line) for secs
  function glance(at, secs, t) { if (laser) return; lookAway = { t0: t, at: at.clone(), len: Math.max(0.5, secs) }; nextGlance = t + secs + 1.5; }
  function attacker(attack, owner, out) {
    if (attack === 'overflow') return out.set(T.x + (Math.random() < 0.5 ? -17 : 17), 16, T.z + 6);
    if (attack === 'laser' && laser) return out.copy(laser.R2);
    if (attack === 'grab' && grab) return out.copy(grab.a.wrist);
    return eye.getWorldPosition(out);
  }
  const subjects = { core: new V(), top: new V(T.x, 24, T.z), body: new V(T.x, T.y, T.z) };
  function subj() { eye.getWorldPosition(subjects.core); return subjects; }

  // ---------- its own broadcast shots (sb-cam.js plays them in place of the stock intro, phase and kill) ----------
  const E = () => eye.getWorldPosition(v5);
  // the chase: the camera rides outside the bot's circle, swung a little toward the front of the tower so the screen
  // stays in view, 19 units from the bot and 13.5 up, looking down past it at the tower's foot: the bot sits in the
  // middle of the frame with the floor round it (the landing marks) above the word line. The bot flies fast on its
  // circle (up to 15 units a second), so the camera aims where it will be when the spring has caught up: no lag, and
  // it never leaves the frame (Gid, 30 Nov 2026: "camera lost track of the bot as it was travelling to the left")
  const chB = new V(), chF = new V(), chOut = new V();
  const CH_W = 7;
  function chasePose(c, out) {
    ctx.bot.at(chB);
    chB.addScaledVector(botVel, 2 / CH_W); chB.y = 5.5;
    const f = subjects.body, ab = Math.atan2(chB.x - f.x, chB.z - (f.z + 1));
    const ac = clamp(ab * 0.6, -0.8, 0.8);
    chOut.set(Math.sin(ac), 0, Math.cos(ac));
    out.pos.set(chB.x + chOut.x * 19, 13.5, chB.z + chOut.z * 19);
    chF.set(f.x, 3, f.z);
    out.look.copy(chB).lerp(chF, 0.25); out.look.y = 3;
  }
  const SB1 = new V(), SB2 = new V(), SB3 = new V();
  const shots = {
    // the tube slam (30 Nov 2026, Gid: "the tubes and the bot are small and dark at that distance, the slams barely
    // register"): low on the floor looking up at the tower as its eye charges and the first hatches open, then a hard cut to a chase that rides with Art's
    // bot round the tower, high enough to see the landing marks round it, the tower behind. Both play while the DODGE
    // words are lit: they are on the word line, which no shot covers, and the chase keeps the bot and its marks in frame.
    slam: { pri: 3, duringThreat: true, anySide: true, parts: [
      { len: 1.2, cut: 1, fov: 56, pose: (c, out) => { out.pos.set(4 - c.u * 0.8, 2.4 + c.u * 0.5, 36 - c.u * 2.2); out.look.set(4, 11.5, -3); } },
      { len: 8, cut: 1, fov: 50, omega: CH_W, pose: (c, out) => chasePose(c, out) },
    ] },
    slamChase: { pri: 3, duringThreat: true, anySide: true, len: 2.5, fov: 50, omega: CH_W, pose: (c, out) => chasePose(c, out) },
    // the wall trap: low behind and left of the cage, so the cage sits right of the screen (the code panel never covers
    // it) and the tower's top stays under the HP bars
    trap: { pri: 3, duringThreat: true, anySide: true, len: 5, fov: 52, pose: (c, out) => { const x = WL.x || art.x, z = WL.z || art.z; out.pos.set(x - 9 + c.u * 1.2, 7, z + 18 - c.u * 2); out.look.set(x - 1.5, 6, z - 8); } },
    // the stagger (1 Dec 2026: the stock close-up on the boss lost Art's bot for about a second): low behind and right of
    // the bot, looking up past it at the tower as it buckles, in slow motion; then the wide with both in it
    stagger: { pri: 4, free: true, parts: [
      { len: 0.9, cut: 1, slow: 0.45, fov: 48, pose: (c, out) => { ctx.bot.at(SB1); SB2.set(SB1.x - T.x, 0, SB1.z - T.z).normalize();
        out.pos.copy(SB1).addScaledVector(SB2, 9 - c.u * 1.2).add(SB3.set(-SB2.z * 3, 0, SB2.x * 3)); out.pos.y = Math.max(1.4, SB1.y - 0.6); out.look.copy(SB1).lerp(SB3.set(T.x, 12, T.z), 0.6); } },
      { len: 0.9, cut: 1, fov: 50, pose: (c, out) => { out.look.set(T.x + 2, 10, T.z + 4); out.pos.set(T.x + 9 - c.u * 2, 11, T.z + 44 - c.u * 1.5); } },
    ] },
    // boot: a low close-up as the screen and the eye come on, then a crane down the tower to the game shot
    intro: { pri: 4, free: true, parts: [
      { len: 1.5, cut: 1, fov: 30, pose: (c, out) => { const e = E(); out.look.set(e.x, e.y - 2.5 - c.u * 1.5, e.z); out.pos.set(e.x - 6 + c.u * 3, e.y - 6.5, e.z + 15 - c.u * 2); } },
      { len: 1.5, cut: 1, fov: 44, pose: (c, out) => { const u = ease(c.u); out.look.set(T.x, 18 - u * 6, T.z + 1); out.pos.set(T.x + 10 - u * 8, 27 - u * 15, T.z + 20 + u * 24); } },
    ] },
    // crash: the panic from under the eye in slow motion, then a high wide as it reboots with its arms flung out
    phase: { pri: 3, parts: [
      { len: 1.2, cut: 1, slow: 0.5, fov: 36, hand: 0.05, pose: (c, out) => { const e = E(); out.look.copy(e).y -= 5; out.pos.set(e.x + 9 - c.u * 2, e.y - 9.5, e.z + 31 - c.u * 3); } },
      { len: 1.3, cut: 1, fov: 50, pose: (c, out) => { out.look.set(T.x, 12, T.z); out.pos.set(T.x + 12 - c.u * 5, 18 - c.u * 2, T.z + 38); } },
    ] },
    // teardown: the eye glitching, the arms dropping from the side, then a crane back as the tower goes down
    kill: { pri: 5, free: true, parts: [
      { len: 1.1, cut: 1, slow: 0.5, fov: 34, hand: 0.04, pose: (c, out) => { const e = E(); out.look.copy(e).y -= 3; out.pos.set(e.x + 7 - c.u * 1.5, e.y - 4.5, e.z + 21 - c.u * 2); } },
      { len: 1.1, cut: 1, slow: 0.7, fov: 44, pose: (c, out) => { out.look.set(T.x - 3, 11, T.z); out.pos.set(T.x - 24 + c.u * 2, 7, T.z + 24); } },
      { len: 3.2, cut: 1, slow: 0.9, fov: 52, omega: 3, pose: (c, out) => { const a = 0.45 - c.u * 0.8, r = 46; out.look.set(T.x, 10 - c.u * 4, T.z); out.pos.set(T.x + Math.sin(a) * r, 9 + c.u * 7, T.z + Math.cos(a) * r); } },
    ] },
  };

  // ---------- the hall: build pillars with progress bars and cable trays ----------
  {
    const pm = K.armor({ color: '#171c21', seam: '#3ee6ff', seamK: 0.5, rimK: 0.15, metal: 0.65, rough: 0.5, scale: 1.2, density: 0.35 });
    const parts = [], bars = [];
    for (let i = 0; i < 10; i++) {
      const sd = i % 2 ? 1 : -1, zz = -34 + Math.floor(i / 2) * 9, hh = 12 + (i % 3) * 3;
      parts.push([G.cbox(3, hh, 3, 0.2), [sd * 22, hh / 2, zz]]);
      parts.push([G.cbox(3.8, 0.8, 3.8, 0.15), [sd * 22, hh, zz]]);
      bars.push([G.cbox(0.3, hh * 0.7, 0.1, 0.03), [sd * 22 - sd * 1.52, hh * 0.45, zz], [0, sd * Math.PI / 2, 0]]);
    }
    parts.push([G.cbox(70, 1.2, 2, 0.2), [0, 26, -24]]);
    props.add(new THREE.Mesh(G.merge(parts), pm));
    const barMat = K.glow('#3ee6ff', 1.3);
    props.add(new THREE.Mesh(G.merge(bars), barMat));
    props.userData.tick = (t, pal) => { barMat.color.copy(pal.a).multiplyScalar(1 + Math.sin(t * 2) * 0.3); pm.userData.u.uSeam.value.copy(pal.a).multiplyScalar(0.5); };
  }

  // Art's bot keeps to a lane right of the tower (botLane, world x), so from the game shot the code laid over the
  // screen never hides it (sb-bots.js, sb-cam.js)
  const LANE = [9.5, 13];
  return { group, props, update, event, apply, anchor, worldOf, attacker, glance, subj, packets, reset, shots, dispose() {}, height: 27, width: 50, camY: 9, focus: new V(0, 12, -6), face: 'core',
    finisher, finDebug: () => ({ FN, FT }),
    get botLane() { return laneOver || LANE; },
    // stills for review (the storyboard): pose({ tubes, wall, weak, lane }); pose(null) hands everything back
    pose(o) {
      if (!o) { posed = false; PR.tubes = []; PR.wall = null; weakForce = null; laneOver = null; return; }
      posed = true;
      if (o.tubes) PR.tubes = o.tubes;
      if ('wall' in o) PR.wall = o.wall;
      if ('weak' in o) weakForce = o.weak;
      if ('lane' in o) laneOver = o.lane;
      if (o.slam) for (const q of o.slam) slamFx(q.x, q.z, q.s, q.hit);
      if (o.burst) for (const [x, y, z, n, c, sp] of o.burst) K.fx.burst(v1.set(x, y, z), n, c, { speed: sp || 10, g: 8, life: 0.7, size: 0.3 });
    },
    info: () => ({ stack: blocks.filter(b => b.mode === 'col').length, blocks: blocks.length, laser: laser ? (laser.fired ? 'fired' : 'charging') : null, drones: drones.size }),
    // joint check: the elbow's bend (0 = straight) and which way it points; it must stay behind the arm
    // (toward the pole), so the forearm always folds forward like an elbow, never backward
    joints: () => arms.map(a => {
      const s0 = a.shW, u = v1.copy(a.elbow).sub(s0).normalize(), f = v2.copy(a.wrist).sub(a.elbow).normalize();
      const bend = Math.round(Math.acos(clamp(u.dot(f), -1, 1)) * 180 / Math.PI);
      const line = v3.copy(a.wrist).sub(s0).normalize(), off = v4.copy(a.elbow).sub(s0); off.sub(line.multiplyScalar(off.dot(line)));
      const back = off.z < 0.05 || Math.abs(off.x) > Math.abs(off.z);   // the elbow sits behind or out, never in front
      return { side: a.sd, bend, back, upper: +a.elbow.distanceTo(s0).toFixed(2), fore: +a.wrist.distanceTo(a.elbow).toFixed(2) };
    }) };
};
