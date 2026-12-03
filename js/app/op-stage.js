// OpStage: a small 3D stage for operators outside the Operator page (result screens, the podium, profiles,
// rooms, line-ups). One renderer per stage, a transparent background so it sits over the page or a room
// picture, lite bodies unless asked, and it only draws while it's on screen.
//
//   const st = await OpStage.mount(hostEl, { ops: [{ preset, anim: 'idle', x: 0, rot: 0 }], frame: 'full' })
//   st.play(0, 'cheer'); st.set(ops); st.dispose()
//
// ops[i]: preset (Operator.clean() takes care of gaps; Operator.locked() is the caller's job), anim (any of
// Operator.ANIMS, or 'celebrate' for the preset's own win pose), x and z on the floor in metres, rot (radians,
// 0 faces the camera), scale, t (start time, so a row of operators doesn't breathe in step).
// frame: 'full' whole bodies, 'bust' head and shoulders, 'waist' from the hips up, 'kneel' a whole body down on its
// knees (the defeat pose), framed to its lower height. lite: true (default) or false.
// light: 'studio' (neutral key, theme rim) or 'room' (warmer, softer, for room pictures).
// still: true renders one frame and stops (also when the reader prefers reduced motion). fps: a cap on the frame rate.
// shadow: true puts a floor disc with a thin theme-colour ring under each operator, so a body on a bare page stands on
// something.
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

    let list = [], dead = false, raf = 0, last = 0, visible = true, blob = null;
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
      for (const c of list) { const s = c.scale; x0 = Math.min(x0, c.x - 0.45 * s); x1 = Math.max(x1, c.x + 0.45 * s); top = Math.max(top, c.op.height() * s); }
      const lo = frame === 'bust' ? top * 0.76 : frame === 'waist' ? top * 0.5 : -0.04;
      const hi = frame === 'bust' ? top + 0.06 : frame === 'kneel' ? top * 0.8 : top + 0.32;   // room for arms raised in a win pose
      const cx = (x0 + x1) / 2, cy = (lo + hi) / 2, half = Math.max((hi - lo) / 2, (x1 - x0) / 2 / camera.aspect) * 1.06;
      const d = half / Math.tan(camera.fov * Math.PI / 360);
      const yaw = o.yaw ?? 0.22;
      camera.position.set(cx + Math.sin(yaw) * d, cy + (frame === 'full' || frame === 'kneel' ? 0.15 : 0.02), Math.cos(yaw) * d);
      camera.lookAt(cx, cy, 0);
      camera.updateProjectionMatrix();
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
        const c = { op, x: x.x || 0, z: x.z || 0, scale: x.scale || 1, anim: x.anim, t: x.t ?? Math.random() * 3 };
        op.group.position.set(c.x, 0, c.z); op.group.rotation.y = x.rot || 0; op.group.scale.setScalar(c.scale);
        scene.add(op.group);
        if (blob) { c.blob = new THREE.Mesh(blob.geo, blob.mat); c.blob.rotation.x = -Math.PI / 2; c.blob.position.set(c.x, 0.003, c.z); c.blob.scale.setScalar(0.9 * c.scale); scene.add(c.blob); }
        op.at(animOf(c), c.t);
        list.push(c);
      }
      fit(); draw();
    }
    function draw() { if (!dead) renderer.render(scene, camera); }
    function loop(now) {
      if (dead) return;
      raf = requestAnimationFrame(loop);
      if (!visible || document.hidden) { last = now; return; }
      if (o.fps && last && now - last < 1000 / o.fps - 4) return;   // a frame-rate cap, for a stage beside a busy scene
      const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
      for (const c of list) { c.t += dt; c.op.at(animOf(c), c.t); }
      draw();
    }
    const ro = new ResizeObserver(() => { fit(); draw(); }); ro.observe(host);
    const io = new IntersectionObserver(es => { visible = es.some(e => e.isIntersecting); }); io.observe(host);
    const onTheme = () => { rim.color.set(accent()); if (blob) blob.mat.color.set(accent()); for (const c of list) c.op.repaint(); draw(); };
    addEventListener('wpm-theme', onTheme);
    await set(o.ops);
    if (!still) raf = requestAnimationFrame(loop);
    return {
      get ops() { return list.map(c => c.op); },
      canvas: cv,
      set,
      // change one operator's animation; 'celebrate' plays its own win pose
      play(i, anim) { const c = list[i]; if (!c) return; c.anim = anim; c.a = null; c.t = 0; c.op.at(animOf(c), 0); draw(); },
      // stop or start the motion (a still frame stays on screen)
      pause(on) { still = on; cancelAnimationFrame(raf); if (!on && !dead) { last = 0; raf = requestAnimationFrame(loop); } else draw(); },
      render: draw,
      dispose() {
        dead = true; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); removeEventListener('wpm-theme', onTheme);
        for (const c of list) c.op.dispose(); list = [];
        if (blob) { blob.geo.dispose(); blob.mat.dispose(); blob.tex.dispose(); }
        renderer.dispose(); renderer.forceContextLoss(); cv.remove();
      },
    };
  }
  return { mount };
})();
