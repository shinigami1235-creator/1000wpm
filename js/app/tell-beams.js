// TellBeams: thin glowing aim beams for the World Boss's telegraphs (29 Nov 2026). Gid saw the memory
// grab's guide lines as "red threads" across the arm: they were 1-pixel lines that started in mid-air
// beside the claw (the fist's centre plus a sideways offset in world space) and ran parallel to the
// squad, so they matched no part of the model. These start on a real point of the model (a talon, the
// visor), taper toward the target, glow soft at the edges and carry pulses from the source to the
// target, so they read as the boss aiming at you.
//
//   const tb = TellBeams.create(THREE, { max: 4, color: '#ff4d5e' })
//   scene.add(tb.mesh)
//   tb.begin()                                    once a frame, before the set calls
//   tb.set(from, to, { k, w, taper, t })          one beam: k 0..1 brightness, w radius at the source,
//                                                 taper the radius at the target as a share of w, t seconds
//   tb.end()                                      hides the beams that weren't set this frame
//   tb.dispose()
// { calm: true } (Reduce flashing, the default) runs the pulses at half speed and under half strength, so no
// point on a beam swings bright and dark faster than about once a second.
// Colours are pushed past 1 so the game's bloom (threshold 0.78) picks up the core.
window.TellBeams = (() => {
  function create(THREE, opts = {}) {
    const MAX = opts.max || 4;
    const geo = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true); geo.translate(0, 0.5, 0);
    const aK = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aK', aK);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uCol: { value: new THREE.Color(opts.color || '#ff4d5e').multiplyScalar(2.2) }, uHot: { value: new THREE.Color('#ffd8dc').multiplyScalar(1.8) }, uT: { value: 0 }, uPulse: { value: opts.calm ? 0.45 : 1.1 }, uSpd: { value: opts.calm ? 1.1 : 2.4 } },
      // aK: brightness, length in metres, taper, phase
      vertexShader: `attribute vec4 aK; varying float vU; varying float vF; varying float vK; varying float vL; varying float vPh;
        void main(){
          vec3 p = position; p.xz *= mix(1.0, aK.z, p.y);
          vec4 w = modelMatrix * instanceMatrix * vec4(p, 1.0);
          vec3 n = normalize(mat3(modelMatrix * instanceMatrix) * vec3(position.x, 0.0, position.z));
          vF = abs(dot(n, normalize(cameraPosition - w.xyz)));
          vU = position.y; vK = aK.x; vL = aK.y; vPh = aK.w;
          gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform vec3 uCol; uniform vec3 uHot; uniform float uT; uniform float uPulse; uniform float uSpd; varying float vU; varying float vF; varying float vK; varying float vL; varying float vPh;
        void main(){
          // soft round section: bright down the middle, gone at the silhouette
          float core = pow(vF, 1.6);
          // strong at the source, a dimmer stretch through the middle, and a lift where it lands
          float along = mix(1.25, 0.6, smoothstep(0.0, 0.45, vU)) + 0.5 * smoothstep(0.7, 1.0, vU);
          along *= smoothstep(0.0, 0.025, vU) * (1.0 - smoothstep(0.97, 1.0, vU));
          // pulses every 2.2 m running from the source to the target
          float pulse = smoothstep(0.78, 1.0, fract(vU * vL / 2.2 - uT * uSpd + vPh));
          float a = vK * along * (0.85 * core + uPulse * pulse * core);
          vec3 c = mix(uCol, uHot, min(1.0, pulse * core * 0.8 + pow(core, 6.0) * 0.35 + 0.6 * smoothstep(0.7, 1.0, vU)));
          gl_FragColor = vec4(c * a, a); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    });
    const mesh = new THREE.InstancedMesh(geo, mat, MAX);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false; mesh.count = 0; mesh.visible = false; mesh.renderOrder = 6; mesh.name = 'tell-beams';
    const d = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), s = new THREE.Vector3(), m4 = new THREE.Matrix4();
    let n = 0;
    return {
      mesh,
      begin() { n = 0; },
      set(from, to, o = {}) {
        if (n >= MAX) return;
        d.subVectors(to, from); const len = d.length();
        if (len < 1e-3) return;
        const w = o.w || 0.08;
        q.setFromUnitVectors(up, d.multiplyScalar(1 / len));
        m4.compose(from, q, s.set(w, len, w));
        mesh.setMatrixAt(n, m4);
        aK.setXYZW(n, o.k == null ? 1 : o.k, len, o.taper == null ? 0.35 : o.taper, n * 0.37);
        if (o.t != null) mat.uniforms.uT.value = o.t;
        n++;
      },
      end() {
        mesh.count = n; mesh.visible = n > 0;
        if (n) { mesh.instanceMatrix.needsUpdate = true; aK.needsUpdate = true; }
      },
      dispose() { if (mesh.parent) mesh.parent.remove(mesh); geo.dispose(); mat.dispose(); },
    };
  }
  return { create };
})();
