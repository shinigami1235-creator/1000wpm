// OpStage: a small 3D stage for operators outside the Operator page (result screens, the podium, profiles,
// rooms, line-ups). One renderer per stage, a transparent background so it sits over the page or a room
// picture, lite bodies unless asked, and it only draws while it's on screen.
//
//   const st = await OpStage.mount(hostEl, { ops: [{ preset, anim: 'idle', x: 0, rot: 0 }], frame: 'full' })
//   st.play(0, 'cheer'); st.set(ops); st.dispose()
//
// ops[i]: preset (Operator.clean() takes care of gaps; Operator.locked() is the caller's job), anim (any of
// Operator.ANIMS, or 'celebrate' for the preset's own win pose), x and z on the floor in metres, y (stands that
// high, on a podium step), rot (radians, 0 faces the camera), scale, t (start time, so a row of operators doesn't
// breathe in step).
// frame: 'full' whole bodies, 'bust' head and shoulders, 'waist' from the hips up, 'kneel' a whole body down on its
// knees (the defeat pose), framed to its lower height. lite: true (default) or false.
// light: 'studio' (neutral key, theme rim) or 'room' (warmer, softer, for room pictures).
// still: true renders one frame and stops (also when the reader prefers reduced motion).
// shadow: true puts a floor disc with a thin theme-colour ring under each operator, so a body on a bare page stands on
// something.
// live: true plays the animations through op.play/op.update, so play() blends from one to the next and a
// one-shot (Operator.ONCE, such as 'cast') plays over the current animation, instead of jumping.
// span: half the width the camera keeps round each operator, in metres (0.45); smaller frames one person closer.
// headroom: metres kept above the head in 'full' and 'waist' (0.32, for arms raised in a win pose).
// fps: draw at most this often (a small panel next to a typing box doesn't need 60).
// exposure: the renderer's tone-mapping exposure (1 by default; under 1 for a dim room picture).
// where(i): where operator i's feet and the top of its head land, as fractions of the host ({ feet: [x, y], head: [x, y] }),
// so a caller can stand it on a spot in a picture. dpr(v): render at v pixels per CSS pixel (a host inside a scaled layer).
// onFit: called after the camera is fitted (on set() and on resize), for labels placed with toScreen().
// The stage also gives scene, camera and three (the THREE namespace) for props such as a podium, and
// toScreen(x, y, z): a point in metres to { x, y } pixels in hostEl.
// wait: true draws nothing until st.go(), so a caller can add its own things and st.compile() (textures uploaded,
// shaders compiled off the main thread where the browser can, and one unseen frame; a Promise) before the first frame.
// onFrame(dt, st): called before every draw with the seconds since the last one (0 on a resize or a set), so a caller
// can move st.camera or add its own things to st.scene (st.three is the three.js module with RoundedBoxGeometry).
window.OpStage = (() => {
  let T = null;
  async function three() {
    if (T) return T;
    const [M, G] = await Promise.all([import('three'), import('three/addons/geometries/RoundedBoxGeometry.js')]);
    return (T = { ...M, RoundedBoxGeometry: G.RoundedBoxGeometry });
  }
  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const accent = () => (window.Theme ? Theme.hex('accent') : '#39ff88');

  async function mount(host, o = {}) {
    const THREE = await three();
    const lite = o.lite !== false, frame = o.frame || 'full';
    let still = !!o.still || reduce();
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    renderer.setPixelRatio(Math.min(o.maxDpr || 1.5, devicePixelRatio));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    if (o.exposure) renderer.toneMappingExposure = o.exposure;
    renderer.setClearColor(0x000000, 0);
    const cv = renderer.domElement; cv.className = 'op-stage-cv'; cv.setAttribute('aria-hidden', 'true');
    host.append(cv);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(o.fov || 26, 1, 0.05, 60);
    const warm = o.light === 'room';
    scene.add(new THREE.HemisphereLight(warm ? '#f2e2cf' : '#c9d3da', '#08090a', warm ? 1.1 : 0.95));
    const key = new THREE.DirectionalLight(warm ? '#ffe7c9' : '#ffffff', warm ? 1.9 : 2.3); key.position.set(-2, 4, 3); scene.add(key);
    const rim = new THREE.DirectionalLight(accent(), warm ? 0.7 : 1.4); rim.position.set(2, 2.5, -3); scene.add(rim);
    const fill = new THREE.DirectionalLight('#9fb6c8', 0.5); fill.position.set(3, 1, 2); scene.add(fill);

    let list = [], dead = false, raf = 0, last = 0, visible = true, blob = null, api = null, step = 0, waiting = !!o.wait;
    // the floor patch: a faint disc with a thin ring in the theme colour (the Operator page's floor), drawn once per stage
    if (o.shadow) {
      const c = document.createElement('canvas'); c.width = c.height = 128;
      const g = c.getContext('2d');
      g.fillStyle = 'rgba(255,255,255,.07)'; g.beginPath(); g.arc(64, 64, 60, 0, 7); g.fill();
      g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 2.5; g.beginPath(); g.arc(64, 64, 60, 0, 7); g.stroke();
      const tex = new THREE.CanvasTexture(c);
      blob = { geo: new THREE.PlaneGeometry(1, 1), mat: new THREE.MeshBasicMaterial({ map: tex, color: accent(), transparent: true, depthWrite: false, toneMapped: false }), tex };
    }
    // fit the camera round everyone: the width of the row and the height the frame asks for
    function fit() {
      const w = host.clientWidth || 1, h = host.clientHeight || 1;
      renderer.setSize(w, h, false); camera.aspect = w / h;
      if (!list.length) { camera.updateProjectionMatrix(); return; }
      let x0 = Infinity, x1 = -Infinity, top = 0;
      const span = o.span || 0.45;
      for (const c of list) { const s = c.scale; x0 = Math.min(x0, c.x - span * s); x1 = Math.max(x1, c.x + span * s); top = Math.max(top, c.y + c.op.height() * s); }
      const lo = frame === 'bust' ? top * 0.76 : frame === 'waist' ? top * 0.5 : frame === 'thigh' ? top * 0.34 : -0.04;   // thigh: cut at mid-thigh (Sybil's welcome)
      const hi = frame === 'bust' ? top + 0.06 : frame === 'kneel' ? top * 0.8 : top + (o.headroom ?? 0.32);   // room for arms raised in a win pose
      const cx = (x0 + x1) / 2, cy = (lo + hi) / 2, half = Math.max((hi - lo) / 2, (x1 - x0) / 2 / camera.aspect) * 1.06;
      const d = half / Math.tan(camera.fov * Math.PI / 360);
      const yaw = o.yaw ?? 0.22;
      camera.position.set(cx + Math.sin(yaw) * d, cy + (frame === 'full' || frame === 'kneel' ? 0.15 : 0.02), Math.cos(yaw) * d);
      camera.lookAt(cx, cy, 0);
      camera.updateProjectionMatrix();
      if (o.onFit) o.onFit();
    }
    const animOf = c => c.a || (c.a = c.anim === 'celebrate' ? (c.op.preset.celebrate || 'victory') : (c.anim || 'idle'));
    async function set(ops) {
      for (const c of list) { scene.remove(c.op.group); if (c.blob) scene.remove(c.blob); c.op.dispose(); }
      list = [];
      const L = ops || [];
      // load the bodies and hairstyles first, so the stage never shows the stand-in
      await Promise.all(L.map(x => Operator.loadModels(THREE, lite ? 'lite' : 'full', [Operator.clean(x.preset).base], Operator.clean(x.preset).hair.style)));
      if (dead) return;
      for (const x of L) {
        const op = Operator.create(THREE, Operator.clean(x.preset), { lite });
        const c = { op, x: x.x || 0, y: x.y || 0, z: x.z || 0, scale: x.scale || 1, anim: x.anim, t: x.t ?? Math.random() * 3 };
        op.group.position.set(c.x, c.y, c.z); op.group.rotation.y = x.rot || 0; op.group.scale.setScalar(c.scale);
        scene.add(op.group);
        if (blob) { c.blob = new THREE.Mesh(blob.geo, blob.mat); c.blob.rotation.x = -Math.PI / 2; c.blob.position.set(c.x, c.y + 0.003, c.z); c.blob.scale.setScalar(0.9 * c.scale); scene.add(c.blob); }
        op.at(animOf(c), c.t);
        list.push(c);
      }
      fit(); draw();
    }
    function draw() {
      if (dead || waiting) return;
      if (o.onFrame && api) { o.onFrame(step, api); step = 0; }
      renderer.render(scene, camera);
    }
    function loop(now) {
      if (dead) return;
      raf = requestAnimationFrame(loop);
      if (!visible || document.hidden) { last = now; return; }
      if (o.fps && last && now - last < 1000 / o.fps - 4) return;
      const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
      for (const c of list) { c.t += dt; if (o.live) c.op.update(dt); else c.op.at(animOf(c), c.t); }
      step = dt; draw();
    }
    const ro = new ResizeObserver(() => { fit(); draw(); }); ro.observe(host);
    const io = new IntersectionObserver(es => { visible = es.some(e => e.isIntersecting); }); io.observe(host);
    const onTheme = () => { rim.color.set(accent()); if (blob) blob.mat.color.set(accent()); for (const c of list) c.op.repaint(); draw(); };
    addEventListener('wpm-theme', onTheme);
    await set(o.ops);
    if (!still) raf = requestAnimationFrame(loop);
    return (api = {
      get ops() { return list.map(c => c.op); },
      canvas: cv,
      scene, camera, renderer, three: THREE,
      toScreen(x, y, z) { const v = new THREE.Vector3(x, y, z).project(camera); return { x: (v.x + 1) / 2 * host.clientWidth, y: (1 - v.y) / 2 * host.clientHeight }; },
      // where each operator stands: { x, z, scale, op }
      get placed() { return list.map(c => ({ x: c.x, z: c.z, scale: c.scale, op: c.op })); },
      set,
      // change one operator's animation; 'celebrate' plays its own win pose
      play(i, anim) {
        const c = list[i]; if (!c) return;
        if (o.live && !still) { if (Operator.ONCE.some(([id]) => id === anim)) c.op.once(anim); else { c.anim = anim; c.a = null; c.op.play(animOf(c)); } return; }
        c.anim = anim; c.a = null; c.t = 0; c.op.at(animOf(c), 0); draw();
      },
      // stop or start the motion (a still frame stays on screen)
      pause(on) { still = on; cancelAnimationFrame(raf); if (!on && !dead) { last = 0; raf = requestAnimationFrame(loop); } else draw(); },
      render: draw,
      where(i = 0) {
        const c = list[i]; if (!c) return null;
        const pr = v => { v.project(camera); return [(v.x + 1) / 2, (1 - v.y) / 2]; };
        return { feet: pr(new THREE.Vector3(c.x, c.y, c.z)), head: pr(new THREE.Vector3(c.x, c.y + c.op.height() * c.scale, c.z)) };
      },
      dpr(v) { renderer.setPixelRatio(v); fit(); draw(); },
      go() { if (waiting) { waiting = false; draw(); } },
      compile() {
        const seen = new Set();
        scene.traverse(x => { for (const m of x.material ? [].concat(x.material) : []) for (const k in m) { const t = m[k]; if (t && t.isTexture && !seen.has(t)) { seen.add(t); try { renderer.initTexture(t); } catch (e) {} } } });
        let p;
        try { p = renderer.compileAsync ? renderer.compileAsync(scene, camera).catch(() => {}) : Promise.resolve(renderer.compile(scene, camera)); } catch (e) { p = Promise.resolve(); }
        // then one frame nobody sees: the face shapes and the skeletons set up their data on a model's first draw
        return p.then(() => { if (!dead) { if (o.onFrame) o.onFrame(0, api); renderer.render(scene, camera); } });
      },
      dispose() {
        dead = true; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); removeEventListener('wpm-theme', onTheme);
        for (const c of list) c.op.dispose(); list = [];
        if (blob) { blob.geo.dispose(); blob.mat.dispose(); blob.tex.dispose(); }
        renderer.dispose(); renderer.forceContextLoss(); cv.remove();
      },
    });
  }
  return { mount };
})();
