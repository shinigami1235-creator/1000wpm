// Warm3D: a 3D arena gets its shaders and textures ready before its first frame (Gid, 3 Dec 2026: "i did experience
// some lag with going in to the raid boss"). Entering the World Boss compiled about 110 shader programs in one go on the
// first frames and froze for 1.4 to 2.2 s in the test browser; the Superbosses and Boss Rush froze for 0.6 to 1.2 s the
// same way. compileAsync hands the compiles to the browser's background threads where it can (KHR_parallel_shader_compile),
// so the page keeps running, and the arena fades in once everything is ready.
//   Warm3D.ready(renderer, scene, camera, { composer, canvas, cap }) -> Promise
//     uploads every texture the scene's materials use, compiles every material in the scene (hidden pooled effects too),
//     then draws one frame with the composer (its own passes compile there) while the canvas is still hidden, and fades
//     the canvas in. cap: the longest it waits (ms) before showing the arena anyway.
window.Warm3D = (() => {
  function textures(renderer, scene) {
    const seen = new Set();
    const up = t => { if (t && t.isTexture && !seen.has(t)) { seen.add(t); try { renderer.initTexture(t); } catch (e) { /* a texture still loading is uploaded on use */ } } };
    scene.traverse(o => {
      for (const m of o.material ? [].concat(o.material) : []) {
        for (const k in m) up(m[k]);
        if (m.uniforms) for (const k in m.uniforms) up(m.uniforms[k] && m.uniforms[k].value);
      }
    });
  }
  function ready(renderer, scene, camera, o = {}) {
    const cv = o.canvas || renderer.domElement;
    if (cv) { cv.style.opacity = '0'; cv.style.transition = 'opacity .35s ease'; }
    const show = () => { if (cv) cv.style.opacity = '1'; };
    const work = (async () => {
      textures(renderer, scene);
      try { await renderer.compileAsync(scene, camera); } catch (e) { try { renderer.compile(scene, camera); } catch (e2) { /* drawn as it comes */ } }
      // the post passes (bloom, grade) compile on their first draw: done here, behind the hidden canvas
      try { if (o.composer) o.composer.render(); else renderer.render(scene, camera); } catch (e) { /* the loop draws it */ }
    })();
    const cap = new Promise(r => setTimeout(r, o.cap || 6000));
    return Promise.race([work, cap]).then(show, show);
  }
  // tools: what a scene draws, grouped by parent name and material, most draw calls first
  function stats(scene) {
    const g = new Map(); let calls = 0, tris = 0;
    scene.traverseVisible(o => {
      if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite) || !o.geometry) return;
      const geo = o.geometry, n = geo.index ? geo.index.count / 3 : (geo.attributes.position ? geo.attributes.position.count / 3 : 0);
      const inst = o.isInstancedMesh ? o.count : 1, k = (o.parent && o.parent.name || o.parent && o.parent.type || '') + ' / ' + (o.name || o.type) + ' / ' + (o.material && (o.material.name || o.material.type));
      const e = g.get(k) || { k, calls: 0, tris: 0 }; e.calls++; e.tris += Math.round(n * inst); g.set(k, e); calls++; tris += n * inst;
    });
    return { calls, tris: Math.round(tris), top: [...g.values()].sort((a, b) => b.calls - a.calls).slice(0, 25) };
  }
  return { ready, textures, stats };
})();
