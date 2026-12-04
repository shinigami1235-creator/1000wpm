// Card3D: the collectible card as a 3D object (js/app/collection.js, tools/cards).
// The AI-painted art is two layers, the backdrop and the boss cut out of it, set at two depths behind a
// face drawn in code, so tilting the card shows the boss standing in front of its backdrop. The frame is
// banded chrome that reflects a red-lit room. The face, foil and back are drawn from the card's data, so a
// new card needs only its two art layers and a line in the card list.
//   Card3D.mount(host, card, { base, pose }) -> Promise<{ flip, setTop, dispose }>
//   Card3D.thumb(card, { base, width, locked }) -> Promise<canvas>   (a flat picture of the front, for grids)
// card: { no, kind, name, sub, text: [2 lines], stats: [[label, value, icon]], top, where, art: { bg, boss } }
window.Card3D = (() => {
  let THREE = null, ANISO = 1;
  const W = 2.5, H = 3.5, T = 0.07, BT = 0.022, BORDER = 0.15;
  const IW = W - 2 * BORDER, IH = H - 2 * BORDER;
  const DW = 1024, DH = Math.round(DW * IH / IW), S = 1.5; // design px, canvas scale
  const WIN = { x0: 26, y0: 26, x1: 998, y1: 820 };           // art window in design px
  const RED = '#ff2a40';

  // ---------- shapes ----------
  function chamfer(w, h, c) { // c: [tl, tr, br, bl] corner cut sizes
    const x0 = -w / 2, x1 = w / 2, y0 = -h / 2, y1 = h / 2, s = new THREE.Shape();
    s.moveTo(x0 + c[0], y1); s.lineTo(x1 - c[1], y1); s.lineTo(x1, y1 - c[1]); s.lineTo(x1, y0 + c[2]);
    s.lineTo(x1 - c[2], y0); s.lineTo(x0 + c[3], y0); s.lineTo(x0, y0 + c[3]); s.lineTo(x0, y1 - c[0]); s.closePath();
    return s;
  }
  const OUT_C = [0.24, 0.14, 0.24, 0.14], IN_C = [0.17, 0.09, 0.17, 0.09];
  // same panel outline in design px, for the canvases
  const PXU = DW / IW;
  const BACK_C = [IN_C[1], IN_C[0], IN_C[3], IN_C[2]]; // the same hole seen from behind
  function panelPath(g, corners = IN_C, inset = 0) {
    const c = corners.map(v => v * PXU), w = DW, h = DH, i = inset;
    g.beginPath();
    g.moveTo(i + c[0], i); g.lineTo(w - i - c[1], i); g.lineTo(w - i, i + c[1]); g.lineTo(w - i, h - i - c[2]);
    g.lineTo(w - i - c[2], h - i); g.lineTo(i + c[3], h - i); g.lineTo(i, h - i - c[3]); g.lineTo(i, i + c[0]); g.closePath();
  }
  function winPath(g, pad = 0) {
    const { x0, y0, x1, y1 } = WIN, a = 52 - pad * 0.4, b = 24;
    g.beginPath();
    g.moveTo(x0 - pad + a, y0 - pad); g.lineTo(x1 + pad - b, y0 - pad); g.lineTo(x1 + pad, y0 - pad + b);
    g.lineTo(x1 + pad, y1 + pad); g.lineTo(x0 - pad, y1 + pad); g.lineTo(x0 - pad, y0 - pad + a); g.closePath();
  }
  const toWorld = (px, py) => [(px / DW - 0.5) * IW, (0.5 - py / DH) * IH];

  function panelGeometry(corners = IN_C) {
    const g = new THREE.ShapeGeometry(chamfer(IW, IH, corners));
    const p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / IW + 0.5, p.getY(i) / IH + 0.5);
    return g;
  }

  function canvas() {
    const c = document.createElement('canvas'); c.width = Math.round(DW * S); c.height = Math.round(DH * S);
    const g = c.getContext('2d'); g.scale(S, S);
    return [c, g];
  }
  function tex(c) {
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = ANISO; return t;
  }
  function load(src) {
    return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
  }
  async function markImage(base, color) {
    const svg = (await (await fetch(base + 'assets/brand/ctrl-mark.svg')).text()).replace(/currentColor/g, color);
    return load('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
  }

  // ---------- drawing helpers ----------
  function noise(g, w, h, amt, n) {
    for (let i = 0; i < n; i++) {
      g.fillStyle = `rgba(255,255,255,${Math.random() * amt})`;
      g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 1.5, 1);
    }
  }
  function slashes(g, x, y, n, w, h, gap, col) {
    g.fillStyle = col;
    for (let i = 0; i < n; i++) {
      const sx = x + i * gap;
      g.beginPath(); g.moveTo(sx + h * 0.45, y); g.lineTo(sx + h * 0.45 + w, y); g.lineTo(sx + w, y + h); g.lineTo(sx, y + h); g.fill();
    }
  }
  function barcode(g, x, y, w, h, seed) {
    let s = seed, cx = x;
    const r = () => (s = (s * 9301 + 49297) % 233280) / 233280;
    g.fillStyle = '#e8e6ea';
    while (cx < x + w) { const bw = 1.5 + Math.floor(r() * 4) * 1.5; if (r() > 0.35) g.fillRect(cx, y, bw, h); cx += bw + 1.5; }
  }
  function emblem(g, cx, cy, r, glow) { // the inverted-triangle boss sigil
    const tri = (rr) => { g.beginPath(); g.moveTo(cx - rr, cy - rr * 0.62); g.lineTo(cx + rr, cy - rr * 0.62); g.lineTo(cx, cy + rr * 0.95); g.closePath(); };
    g.save();
    if (glow) { g.shadowColor = RED; g.shadowBlur = glow; }
    const gr = g.createLinearGradient(cx, cy - r, cx, cy + r);
    gr.addColorStop(0, '#ff4a5c'); gr.addColorStop(1, '#a50f22');
    tri(r); g.fillStyle = gr; g.fill();
    g.shadowBlur = 0;
    tri(r * 0.66); g.fillStyle = '#16070a'; g.fill();
    tri(r * 0.4); g.fillStyle = gr; g.fill();
    g.restore();
  }
  function icon(g, kind, cx, cy) {
    g.save(); g.strokeStyle = RED; g.fillStyle = RED; g.lineWidth = 3.2; g.lineJoin = 'round'; g.lineCap = 'round';
    g.shadowColor = RED; g.shadowBlur = 10;
    if (kind === 'shield') {
      g.beginPath(); g.moveTo(cx, cy - 24); g.lineTo(cx + 20, cy - 16); g.lineTo(cx + 18, cy + 6); g.quadraticCurveTo(cx + 12, cy + 20, cx, cy + 26);
      g.quadraticCurveTo(cx - 12, cy + 20, cx - 18, cy + 6); g.lineTo(cx - 20, cy - 16); g.closePath(); g.stroke();
      g.beginPath(); g.moveTo(cx + 4, cy - 10); g.lineTo(cx - 4, cy + 12); g.stroke();
    } else if (kind === 'gauge') {
      g.beginPath(); g.arc(cx, cy + 14, 28, Math.PI * 1.08, Math.PI * 1.92); g.stroke();
      for (let i = 0; i <= 6; i++) { const a = Math.PI * (1.12 + i * 0.127); g.beginPath(); g.moveTo(cx + Math.cos(a) * 20, cy + 14 + Math.sin(a) * 20); g.lineTo(cx + Math.cos(a) * 25, cy + 14 + Math.sin(a) * 25); g.stroke(); }
      g.beginPath(); g.moveTo(cx, cy + 14); g.lineTo(cx + 15, cy - 4); g.stroke();
    } else if (kind === 'chip') {
      g.strokeRect(cx - 17, cy - 17, 34, 34); g.strokeRect(cx - 8, cy - 8, 16, 16);
      for (let i = -1; i <= 1; i++) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ox = dy ? i * 10 : dx * 17, oy = dx ? i * 10 : dy * 17;
        g.beginPath(); g.moveTo(cx + ox, cy + oy); g.lineTo(cx + ox + dx * 8, cy + oy + dy * 8); g.stroke();
      }
    } else if (kind === 'threat') {
      for (const [dx, dy] of [[0, -11], [-12, 9], [12, 9]]) {
        g.beginPath();
        for (let k = 0; k < 6; k++) { const a = Math.PI / 3 * k + Math.PI / 6; g.lineTo(cx + dx + Math.cos(a) * 11, cy + dy + Math.sin(a) * 11); }
        g.closePath(); g.stroke();
      }
    }
    g.restore();
  }
  function laurel(g, cx, cy, dir) { // one branch; dir -1 left, 1 right
    g.save(); g.translate(cx, cy); g.scale(dir, 1);
    const gr = g.createLinearGradient(-40, -60, 40, 60); gr.addColorStop(0, '#f4f4f6'); gr.addColorStop(1, '#8a8b92');
    g.strokeStyle = gr; g.fillStyle = gr; g.lineWidth = 3;
    g.beginPath(); g.arc(46, 0, 64, Math.PI * 0.64, Math.PI * 1.36); g.stroke();
    for (let i = 0; i < 7; i++) {
      const a = Math.PI * (0.68 + i * 0.105), x = 46 + Math.cos(a) * 64, y = Math.sin(a) * 64;
      for (const side of [-1, 1]) {
        g.save(); g.translate(x, y); g.rotate(a + Math.PI / 2 + side * 0.55);
        g.beginPath(); g.ellipse(0, -13, 5.5, 14, 0, 0, Math.PI * 2); g.fill(); g.restore();
      }
    }
    g.restore();
  }
  function fitFont(g, text, weight, size, maxW, family = 'Chakra Petch') {
    let s = size;
    do { g.font = `${weight} ${s}px '${family}'`; if (g.measureText(text).width <= maxW) break; s -= 2; } while (s > 10);
    return s;
  }

  // ---------- front face ----------
  function drawFront(g, mark, C) {
    const { x0, y0, x1, y1 } = WIN;
    // panel
    panelPath(g); g.save(); g.clip();
    const pg = g.createLinearGradient(0, 0, 0, DH); pg.addColorStop(0, '#0d080a'); pg.addColorStop(1, '#0a0608');
    g.fillStyle = pg; g.fillRect(0, 0, DW, DH);
    g.strokeStyle = 'rgba(255,40,60,.05)'; g.lineWidth = 1;
    for (let x = 0; x < DW; x += 32) { g.beginPath(); g.moveTo(x, y1); g.lineTo(x, DH); g.stroke(); }
    for (let y = y1; y < DH; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(DW, y); g.stroke(); }
    noise(g, DW, DH, 0.05, 2500);
    g.restore();
    // cut the art window
    g.save(); g.globalCompositeOperation = 'destination-out'; winPath(g); g.fill(); g.restore();
    // shade over the window: dark at the top for the header, fade at the bottom into the name panel
    g.save(); winPath(g); g.clip();
    let gr = g.createLinearGradient(0, y0, 0, y0 + 170); gr.addColorStop(0, 'rgba(8,4,6,.85)'); gr.addColorStop(1, 'rgba(8,4,6,0)');
    g.fillStyle = gr; g.fillRect(x0, y0, x1 - x0, 170);
    gr = g.createLinearGradient(0, y1 - 150, 0, y1); gr.addColorStop(0, 'rgba(10,6,8,0)'); gr.addColorStop(1, 'rgba(10,6,8,.92)');
    g.fillStyle = gr; g.fillRect(x0, y1 - 150, x1 - x0, 150);
    g.restore();
    // window rim and corner brackets
    g.save(); g.strokeStyle = 'rgba(255,42,64,.55)'; g.lineWidth = 2; g.shadowColor = RED; g.shadowBlur = 8; winPath(g, 3); g.stroke();
    g.lineWidth = 4; g.strokeStyle = RED;
    for (const [x, y, dx, dy] of [[x1 + 3, y1 + 3, -1, -1], [x0 - 3, y1 + 3, 1, -1]]) {
      g.beginPath(); g.moveTo(x + dx * 46, y); g.lineTo(x, y); g.lineTo(x, y + dy * 46); g.stroke();
    }
    g.restore();

    // header over the art
    g.save(); g.shadowColor = 'rgba(0,0,0,.8)'; g.shadowBlur = 8;
    const mh = 64, mw = mh * 2001 / 2428; g.drawImage(mark, 58, 44, mw, mh);
    g.fillStyle = '#f4f2f5'; g.font = "italic 700 40px 'Chakra Petch'"; g.fillText('STORMTYPER', 124, 82);
    g.fillStyle = '#c9c6cc'; g.font = "600 17px 'Chakra Petch'"; g.letterSpacing = '6px'; g.fillText('BOSS COLLECTION', 127, 108); g.letterSpacing = '0px';
    g.textAlign = 'right'; g.fillStyle = '#f4f2f5';
    g.font = "italic 700 46px 'Chakra Petch'"; const nw = g.measureText(C.no).width; g.fillText(C.no, 966, 84);
    g.font = "italic 600 30px 'Chakra Petch'"; g.fillText(C.kind + '.', 958 - nw, 84);
    g.textAlign = 'left'; g.restore();
    slashes(g, 760, 100, 4, 10, 10, 15, RED);
    g.fillStyle = RED; g.fillRect(830, 103, 136, 4);

    // name block
    const tagX = 118, tagY = 796;
    g.save(); g.shadowColor = RED; g.shadowBlur = 16; g.fillStyle = RED;
    g.beginPath(); g.moveTo(tagX + 14, tagY); g.lineTo(tagX + 214, tagY); g.lineTo(tagX + 200, tagY + 46); g.lineTo(tagX, tagY + 46); g.closePath(); g.fill(); g.restore();
    g.fillStyle = '#fff4f5'; g.font = "italic 700 34px 'Chakra Petch'"; g.letterSpacing = '4px'; g.fillText(C.kind, tagX + 50, tagY + 35); g.letterSpacing = '0px';

    emblem(g, 118, 905, 54, 18);
    const ns = fitFont(g, C.name, 'italic 700', 118, 640);
    g.save();
    const ng = g.createLinearGradient(0, 860, 0, 960);
    ng.addColorStop(0, '#ffffff'); ng.addColorStop(0.45, '#c8cad2'); ng.addColorStop(0.55, '#8d909a'); ng.addColorStop(1, '#f2f2f6');
    g.font = `italic 700 ${ns}px 'Chakra Petch'`; g.letterSpacing = '2px';
    g.shadowColor = 'rgba(255,40,60,.45)'; g.shadowBlur = 18; g.fillStyle = ng; g.fillText(C.name, 196, 950);
    g.shadowBlur = 0; g.lineWidth = 1.5; g.strokeStyle = 'rgba(40,0,8,.6)'; g.strokeText(C.name, 196, 950);
    const endX = 196 + g.measureText(C.name).width;
    g.restore(); g.letterSpacing = '0px';
    slashes(g, Math.min(endX + 26, 880), 905, 3, 12, 40, 22, RED);
    g.fillStyle = '#d6d3d9'; g.font = "600 24px 'Chakra Petch'"; g.letterSpacing = '15px'; g.textAlign = 'center';
    g.fillText(C.sub, 540, 1000); g.textAlign = 'left'; g.letterSpacing = '0px';
    gr = g.createLinearGradient(60, 0, 960, 0); gr.addColorStop(0, 'rgba(255,42,64,.9)'); gr.addColorStop(1, 'rgba(255,42,64,0)');
    g.fillStyle = gr; g.fillRect(60, 1024, 900, 2);

    // flavour text
    g.save(); g.strokeStyle = RED; g.lineWidth = 4; g.beginPath(); g.moveTo(86, 1048); g.lineTo(72, 1114); g.stroke(); g.restore();
    g.fillStyle = '#e8e5ea';
    C.text.forEach((l, i) => { fitFont(g, l, 'italic 400', 29, 860); g.fillText(l, 100, 1072 + i * 38); });
    g.fillStyle = 'rgba(255,42,64,.35)'; g.fillRect(60, 1132, 904, 1);

    // stats
    const sy = 1144, sh = 172, sx0 = 54, sx1 = 970, cw = (sx1 - sx0) / 4;
    g.save(); g.strokeStyle = 'rgba(255,42,64,.35)'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(sx0 + 18, sy); g.lineTo(sx1, sy); g.lineTo(sx1, sy + sh - 18); g.lineTo(sx1 - 18, sy + sh); g.lineTo(sx0, sy + sh); g.lineTo(sx0, sy + 18); g.closePath(); g.stroke(); g.restore();
    g.fillStyle = 'rgba(255,255,255,.03)'; g.fillRect(sx0 + 2, sy + 2, sx1 - sx0 - 4, sh - 4);
    C.stats.forEach(([label, val, ic], i) => {
      const cx = sx0 + cw * (i + 0.5);
      if (i) { g.fillStyle = 'rgba(255,255,255,.22)'; g.fillRect(sx0 + cw * i, sy + 34, 1.5, sh - 68); }
      icon(g, ic, cx, sy + 46);
      g.textAlign = 'center'; g.fillStyle = '#cfccd3'; g.font = "600 21px 'Chakra Petch'"; g.letterSpacing = '1px';
      g.fillText(label, cx, sy + 112); g.letterSpacing = '0px';
      if (val) { g.fillStyle = '#ffffff'; g.font = "600 29px 'Chakra Petch'"; g.fillText(val, cx, sy + 148); }
      else slashes(g, cx - 42, sy + 128, 5, 9, 20, 17, RED);
      g.textAlign = 'left';
    });

    // footer
    barcode(g, 74, 1352, 300, 44, 7 + Number(C.no));
    g.fillStyle = '#d8d5db'; g.font = "600 21px 'Chakra Petch'"; g.letterSpacing = '9px'; g.fillText('STORMTYPER', 432, 1386); g.letterSpacing = '0px';
    slashes(g, 700, 1366, 8, 16, 18, 26, 'rgba(255,42,64,.85)');
  }

  // mask for the foil: the parts that catch the light
  function drawFoil(g, mark, C) {
    g.fillStyle = '#000'; g.fillRect(0, 0, DW, DH);
    g.fillStyle = '#fff'; g.strokeStyle = '#fff';
    const ns = fitFont(g, C.name, 'italic 700', 118, 640);
    g.font = `italic 700 ${ns}px 'Chakra Petch'`; g.letterSpacing = '2px'; g.fillText(C.name, 196, 950); g.letterSpacing = '0px';
    g.save(); g.filter = 'brightness(0) invert(1)'; emblem(g, 118, 905, 54, 0); g.restore();
    g.lineWidth = 3; winPath(g, 3); g.stroke();
    g.font = "italic 700 40px 'Chakra Petch'"; g.fillText('STORMTYPER', 124, 82);
    g.save(); g.filter = 'brightness(0) invert(1)'; g.drawImage(mark, 58, 44, 64 * 2001 / 2428, 64); g.restore();
    g.textAlign = 'right'; g.font = "italic 700 46px 'Chakra Petch'"; g.fillText(C.no, 966, 84); g.textAlign = 'left';
    slashes(g, 700, 1366, 8, 16, 18, 26, '#fff');
    // a fine diagonal line texture across the whole panel so the sheen reads as foil, not paint
    g.globalAlpha = 0.14; g.lineWidth = 1;
    for (let i = -DH; i < DW; i += 7) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + DH, DH); g.stroke(); }
    g.globalAlpha = 1;
  }

  // ---------- back face ----------
  function drawBack(g, mark, C) {
    panelPath(g, BACK_C); g.save(); g.clip();
    const base = g.createLinearGradient(0, 0, DW, DH); base.addColorStop(0, '#3c3a40'); base.addColorStop(0.5, '#29282d'); base.addColorStop(1, '#353339');
    g.fillStyle = base; g.fillRect(0, 0, DW, DH);
    // brushed streaks and scratches
    for (let i = 0; i < 900; i++) {
      const y = Math.random() * DH, l = 40 + Math.random() * 260, x = Math.random() * DW;
      g.strokeStyle = `rgba(255,255,255,${Math.random() * 0.035})`; g.lineWidth = 1;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + l, y + (Math.random() - 0.5) * 3); g.stroke();
    }
    for (let i = 0; i < 70; i++) {
      const x = Math.random() * DW, y = Math.random() * DH, a = Math.random() * Math.PI, l = 8 + Math.random() * 40;
      g.strokeStyle = `rgba(255,255,255,${0.04 + Math.random() * 0.08})`;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
    noise(g, DW, DH, 0.06, 4000);
    // raised plates
    const plate = (pts, light) => {
      g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath();
      g.fillStyle = 'rgba(0,0,0,.28)'; g.fill();
      g.strokeStyle = light; g.lineWidth = 2; g.stroke();
    };
    // engraved grooves: a dark cut with a light edge under it
    const groove = (pts) => {
      for (const [col, off] of [['rgba(0,0,0,.55)', 0], ['rgba(255,255,255,.16)', 2]]) {
        g.strokeStyle = col; g.lineWidth = 2; g.beginPath();
        pts.forEach(([x, y], i) => i ? g.lineTo(x, y + off) : g.moveTo(x, y + off)); g.stroke();
      }
    };
    for (const sx of [1, -1]) {
      const X = (x) => sx > 0 ? x : DW - x;
      groove([[X(60), 330], [X(170), 330], [X(230), 390], [X(230), 560], [X(190), 600], [X(60), 600]]);
      groove([[X(60), 380], [X(140), 380], [X(180), 420], [X(180), 540]]);
      groove([[X(60), 1060], [X(300), 1060], [X(380), 1140], [X(380), 1230], [X(60), 1230]]);
      groove([[X(100), 1100], [X(280), 1100], [X(330), 1150]]);
    }
    void plate;
    g.restore();
    // red light slits
    g.save(); g.shadowColor = RED; g.shadowBlur = 14; g.fillStyle = '#ff3a50';
    for (const [x, y, w, h] of [[30, 330, 8, 120], [986, 330, 8, 120], [30, 900, 8, 90], [986, 900, 8, 90], [300, 24, 140, 6], [584, 24, 140, 6]]) g.fillRect(x, y, w, h);
    g.restore();
    // rivets
    for (const [x, y] of [[70, 70], [954, 70], [70, DH - 70], [954, DH - 70]]) {
      const rg = g.createRadialGradient(x - 3, y - 3, 1, x, y, 11); rg.addColorStop(0, '#e9e9ee'); rg.addColorStop(1, '#3a393f');
      g.fillStyle = rg; g.beginPath(); g.arc(x, y, 10, 0, Math.PI * 2); g.fill();
    }
    // brand
    const silver = (y0, y1) => { const s = g.createLinearGradient(0, y0, 0, y1); s.addColorStop(0, '#f6f6f8'); s.addColorStop(0.5, '#a3a5ad'); s.addColorStop(1, '#e6e6ea'); return s; };
    const mh = 92, mw = mh * 2001 / 2428; g.drawImage(mark, DW / 2 - mw / 2, 70, mw, mh);
    g.textAlign = 'center'; g.fillStyle = silver(200, 250); g.font = "italic 700 56px 'Chakra Petch'"; g.fillText('STORMTYPER', DW / 2, 240);
    g.fillStyle = '#b9b7be'; g.font = "600 20px 'Chakra Petch'"; g.letterSpacing = '10px'; g.fillText('BOSS COLLECTION', DW / 2 + 5, 276); g.letterSpacing = '0px';
    // sigil with rings
    const cx = DW / 2, cy = 470;
    g.save();
    for (const [r, a] of [[200, 0.16], [172, 0.1], [140, 0.22]]) { g.strokeStyle = `rgba(255,255,255,${a})`; g.lineWidth = 1.5; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke(); }
    g.strokeStyle = RED; g.lineWidth = 4; g.shadowColor = RED; g.shadowBlur = 12;
    for (const a of [-0.35, 0.65, 1.65]) { g.beginPath(); g.arc(cx, cy, 186, Math.PI * a, Math.PI * (a + 0.16)); g.stroke(); }
    g.restore();
    const tri = (rr) => { g.beginPath(); g.moveTo(cx - rr, cy - rr * 0.62); g.lineTo(cx + rr, cy - rr * 0.62); g.lineTo(cx, cy + rr * 0.95); g.closePath(); };
    g.save(); g.lineJoin = 'miter';
    tri(130); g.fillStyle = silver(cy - 90, cy + 120); g.fill();
    tri(100); g.fillStyle = '#1b1a1e'; g.fill();
    g.shadowColor = RED; g.shadowBlur = 16; g.strokeStyle = RED; g.lineWidth = 3; tri(92); g.stroke(); g.shadowBlur = 0;
    tri(62); g.fillStyle = silver(cy - 40, cy + 60); g.fill();
    tri(38); g.fillStyle = '#1b1a1e'; g.fill();
    g.restore();
    // dedication plaque
    const py = 700, ph = 250;
    g.save();
    g.beginPath(); g.moveTo(150, py); g.lineTo(874, py); g.lineTo(904, py + ph / 2); g.lineTo(874, py + ph); g.lineTo(150, py + ph); g.lineTo(120, py + ph / 2); g.closePath();
    g.fillStyle = 'rgba(8,7,9,.72)'; g.fill(); g.strokeStyle = 'rgba(255,255,255,.28)'; g.lineWidth = 2; g.stroke();
    g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(DW / 2 - 60, py - 1, 120, 2); g.fillRect(DW / 2 - 60, py + ph - 1, 120, 2);
    g.restore();
    laurel(g, 168, py + ph / 2, -1); laurel(g, DW - 168, py + ph / 2, 1);
    const lines = C.honour || ['DEDICATED TO THE OPERATOR', 'WHO DEALT THE MOST DAMAGE'];
    g.fillStyle = '#e4e2e6'; g.font = "italic 600 33px 'Chakra Petch'"; g.letterSpacing = '4px';
    lines.forEach((l, i) => g.fillText(l, DW / 2, py + 82 + i * 48));
    const pre = C.where + ', ', who = (C.top || '?????').toUpperCase() + '.';
    let fs = 33;
    do { g.font = `italic 600 ${fs}px 'Chakra Petch'`; if (g.measureText(pre + who).width < 600) break; fs -= 1; } while (fs > 16);
    const wPre = g.measureText(pre).width, wAll = g.measureText(pre + who).width, lx = DW / 2 - wAll / 2;
    g.textAlign = 'left'; g.fillText(pre, lx, py + 178);
    g.save(); g.fillStyle = '#ff3048'; g.shadowColor = RED; g.shadowBlur = 10; g.font = `italic 700 ${fs}px 'Chakra Petch'`; g.fillText(who, lx + wPre, py + 178); g.restore();
    g.letterSpacing = '0px';
    // lower geometry
    g.save(); g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 2;
    for (const s of [-1, 1]) {
      g.beginPath(); g.moveTo(DW / 2 + s * 40, 1060); g.lineTo(DW / 2 + s * 150, 1060); g.lineTo(DW / 2 + s * 210, 1120); g.stroke();
      g.beginPath(); g.moveTo(DW / 2 + s * 20, 1110); g.lineTo(DW / 2 + s * 120, 1110); g.lineTo(DW / 2 + s * 190, 1180); g.lineTo(DW / 2 + s * 330, 1180); g.stroke();
    }
    g.restore();
    slashes(g, 700, 1200, 3, 14, 34, 22, 'rgba(255,42,64,.8)');
    barcode(g, DW / 2 - 110, 1270, 220, 46, 31 + Number(C.no));
    g.textAlign = 'center'; g.fillStyle = '#d2d0d6'; g.font = "600 30px 'Chakra Petch'"; g.letterSpacing = '6px';
    g.fillText('NO. ' + C.no, DW / 2 + 3, 1362); g.letterSpacing = '0px'; g.textAlign = 'left';
  }

  // ---------- shared loading ----------
  const cache = new Map();
  const once = (key, fn) => { if (!cache.has(key)) cache.set(key, fn().catch(e => { cache.delete(key); throw e; })); return cache.get(key); };
  const fonts = () => once('fonts', () => Promise.all(["700 40px 'Chakra Petch'", "600 20px 'Chakra Petch'", "400 20px 'Chakra Petch'"].map(f => document.fonts.load(f))));
  const marks = base => once('marks' + base, () => Promise.all([markImage(base, '#f4f2f5'), markImage(base, '#d9d9de')]));
  const art = (base, c) => once('art' + base + c.art.bg, () => Promise.all([load(base + c.art.bg), load(base + c.art.boss)]));

  // where the art sits in the window: covering it, nudged down a little so the head clears the header
  function artRect(img, scale) {
    const winW = WIN.x1 - WIN.x0, winH = WIN.y1 - WIN.y0, a = img.width / img.height;
    const w = Math.max(winW, winH * a) * scale, h = w / a;
    return { x: (WIN.x0 + WIN.x1) / 2 - w / 2, y: (WIN.y0 + WIN.y1) / 2 - h / 2 + 0.045 * PXU, w, h };
  }

  // ---------- flat picture for grids ----------
  async function thumb(card, opts = {}) {
    const base = opts.base || '', width = opts.width || 260;
    await fonts();
    const [markW, markS] = await marks(base);
    const OW = DW * W / IW, OH = DH * H / IH, bx = (OW - DW) / 2, by = (OH - DH) / 2, k = width / OW;
    const c = document.createElement('canvas'); c.width = Math.round(OW * k); c.height = Math.round(OH * k);
    const g = c.getContext('2d'); g.scale(k, k);
    // chrome border, flat
    const oc = OUT_C.map(v => v * PXU);
    g.beginPath(); g.moveTo(oc[0], 0); g.lineTo(OW - oc[1], 0); g.lineTo(OW, oc[1]); g.lineTo(OW, OH - oc[2]); g.lineTo(OW - oc[2], OH); g.lineTo(oc[3], OH); g.lineTo(0, OH - oc[3]); g.lineTo(0, oc[0]); g.closePath();
    const cg = g.createLinearGradient(0, 0, OW, OH);
    [[0, '#7d7f86'], [0.14, '#eceef2'], [0.3, '#8b8d94'], [0.5, '#dfe1e6'], [0.66, '#75777e'], [0.84, '#e6e8ec'], [1, '#808289']].forEach(([o, col]) => cg.addColorStop(o, col));
    g.fillStyle = cg; g.fill();
    g.save(); g.translate(bx, by);
    const face = document.createElement('canvas'); face.width = DW; face.height = DH;
    const fg = face.getContext('2d');
    if (opts.locked === 'soon') {
      drawBack(fg, markS, card);
      g.drawImage(face, 0, 0);
      g.fillStyle = 'rgba(6,4,6,.72)'; panelPath(g); g.fill();
      g.fillStyle = '#e4e2e6'; g.textAlign = 'center'; g.font = "700 64px 'Chakra Petch'"; g.letterSpacing = '6px';
      g.fillText('NOT OUT YET', DW / 2, DH / 2 + 22); g.letterSpacing = '0px'; g.textAlign = 'left';
    } else {
      const [bg, boss] = await art(base, card);
      panelPath(g); g.save(); g.clip();
      g.fillStyle = '#0a0608'; g.fillRect(0, 0, DW, DH);
      for (const im of [bg, boss]) { const r = artRect(im, 1); g.drawImage(im, r.x, r.y, r.w, r.h); }
      g.restore();
      drawFront(fg, markW, card);
      g.drawImage(face, 0, 0);
      if (opts.locked) {   // released, not earned yet: the picture in grey under a dark veil
        g.save(); panelPath(g); g.clip(); g.globalCompositeOperation = 'saturation'; g.fillStyle = '#000'; g.fillRect(0, 0, DW, DH); g.restore();
        g.fillStyle = 'rgba(6,4,6,.45)'; panelPath(g); g.fill();
      }
    }
    g.restore();
    return c;
  }

  // ---------- the 3D card ----------
  async function mount(host, card, opts = {}) {
    const base = opts.base || '';
    const C = { ...card };
    const [T3, { EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }] = await Promise.all([
      import('three'), import('three/addons/postprocessing/EffectComposer.js'), import('three/addons/postprocessing/RenderPass.js'),
      import('three/addons/postprocessing/UnrealBloomPass.js'), import('three/addons/postprocessing/OutputPass.js')]);
    THREE = T3;
    await fonts();
    const [[markW, markS], [bgImg, bossImg]] = await Promise.all([marks(base), art(base, C)]);
    if (opts.cancelled && opts.cancelled()) return { flip() {}, setTop() {}, dispose() {} };

    const view = document.createElement('canvas'); view.className = 'card3d-view';
    view.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;cursor:grab';
    host.appendChild(view);
    const renderer = new THREE.WebGLRenderer({ canvas: view, antialias: true, alpha: false, preserveDrawingBuffer: !!opts.keep });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
    ANISO = renderer.capabilities.getMaxAnisotropy();
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
    const trash = [];   // textures, geometries, materials to free on dispose
    const keep = o => { trash.push(o); return o; };

    // reflections: a dark room, a front wall of slanted light bars, red panels at the sides
    {
      const s = new THREE.Scene();
      const mat = c => keep(new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }));
      s.add(new THREE.Mesh(keep(new THREE.BoxGeometry(20, 20, 20)), keep(new THREE.MeshBasicMaterial({ color: 0x141012, side: THREE.BackSide }))));
      const lit = (c, w, h, x, y, z, ry = 0, rx = 0) => { const m = new THREE.Mesh(keep(new THREE.PlaneGeometry(w, h)), mat(c)); m.position.set(x, y, z); m.rotation.set(rx, ry, 0); s.add(m); };
      lit(new THREE.Color(3, 3, 3.2), 8, 0.6, 0, 9.5, 0, 0, Math.PI / 2);
      lit(new THREE.Color(2.2, 2.2, 2.4), 0.5, 7, -6, 3, 6, Math.PI / 4);
      lit(new THREE.Color(1.6, 1.6, 1.7), 3, 1.2, 4, 2, 9.5);
      for (const [x, y, w, b] of [[-3.2, 2.6, 0.9, 2.2], [-1.4, 1.4, 0.35, 1.4], [0.2, 2.0, 1.2, 2.6], [1.9, 0.6, 0.4, 1.1], [3.1, 1.8, 0.8, 1.8],
        [-2.4, -1.4, 0.6, 0.8], [0.9, -1.6, 0.5, 0.7], [2.6, -2.4, 0.9, 0.5], [-0.6, -0.2, 0.25, 0.9]]) {
        const m = new THREE.Mesh(keep(new THREE.PlaneGeometry(w, 9)), mat(new THREE.Color(b * 0.55, b * 0.55, b * 0.57))); m.position.set(x, y, 9.4); m.rotation.z = 0.5; s.add(m);
      }
      lit(new THREE.Color(0.32, 0.3, 0.33), 18, 18, 0, 0, 9.8);
      lit(new THREE.Color(3.5, 0.25, 0.35), 0.8, 10, -9.5, 0, -2, Math.PI / 2);
      lit(new THREE.Color(3.5, 0.25, 0.35), 0.8, 10, 9.5, 0, -2, Math.PI / 2);
      lit(new THREE.Color(1.2, 0.08, 0.12), 14, 2, 0, -6, -9.5);
      const pm = new THREE.PMREMGenerator(renderer);
      scene.environment = keep(pm.fromScene(s, 0.03)).texture; pm.dispose();
    }
    // backdrop: dark gradient and soft red lights far behind
    const spots = [];
    {
      const c = document.createElement('canvas'); c.width = 64; c.height = 256;
      const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 256);
      gr.addColorStop(0, '#0b0609'); gr.addColorStop(0.55, '#120709'); gr.addColorStop(1, '#040304');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 256);
      scene.background = keep(new THREE.CanvasTexture(c)); scene.background.colorSpace = THREE.SRGBColorSpace;
      const dot = document.createElement('canvas'); dot.width = dot.height = 128;
      const d = dot.getContext('2d'), rg = d.createRadialGradient(64, 64, 0, 64, 64, 64);
      rg.addColorStop(0, 'rgba(255,40,60,.6)'); rg.addColorStop(0.45, 'rgba(255,30,50,.16)'); rg.addColorStop(1, 'rgba(255,30,50,0)');
      d.fillStyle = rg; d.fillRect(0, 0, 128, 128);
      const dt = keep(new THREE.CanvasTexture(dot));
      for (const [x, y, z, sc, o] of [[-5.2, 1.8, -8, 1.6, 0.35], [-4.4, -0.6, -7, 0.9, 0.5], [5.0, 2.4, -9, 2.2, 0.3], [4.6, -0.2, -7.5, 1.1, 0.45],
        [6.5, 0.9, -10, 1.4, 0.25], [-7, 0.5, -11, 2.4, 0.22], [2.2, 3.4, -12, 1.8, 0.18], [-2.6, 3.2, -12, 1.4, 0.18]]) {
        const sp = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: dt, transparent: true, opacity: o * 0.7, depthWrite: false, blending: THREE.AdditiveBlending })));
        sp.position.set(x, y, z); sp.scale.setScalar(sc * 1.3); sp.userData.o = o * 0.7; sp.userData.p = (x * 7.3 + y) % 6; scene.add(sp); spots.push(sp);
      }
    }
    const key = new THREE.DirectionalLight(0xffffff, 1.4); key.position.set(-3, 5, 6); scene.add(key);
    scene.add(new THREE.AmbientLight(0x30202a, 0.6));
    for (const x of [-3, 3]) { const p = new THREE.PointLight(0xff2040, 18, 9); p.position.set(x, -1.2, 1.5); scene.add(p); }

    // ----- the card -----
    const pivot = new THREE.Group(), cardG = new THREE.Group(); pivot.add(cardG); scene.add(pivot);
    {
      const ring = chamfer(W, H, OUT_C); ring.holes.push(chamfer(IW, IH, IN_C));
      const fgeo = keep(new THREE.ExtrudeGeometry(ring, { depth: T, bevelEnabled: true, bevelThickness: BT, bevelSize: 0.03, bevelSegments: 4, curveSegments: 1 }));
      fgeo.translate(0, 0, -T / 2);
      // polished bands baked into the metal colour, so the chrome has light and dark runs even where the reflection is flat
      const bandC = document.createElement('canvas'); bandC.width = bandC.height = 512;
      const bg2 = bandC.getContext('2d'), lg = bg2.createLinearGradient(0, 0, 512, 512);
      [[0, .5], [.12, 1], [.2, .62], [.33, .95], [.41, .45], [.55, .88], [.63, 1], [.72, .55], [.86, .92], [1, .5]].forEach(([o, v]) => {
        const c = Math.round(v * 255); lg.addColorStop(o, `rgb(${c},${c},${Math.min(255, c + 6)})`);
      });
      bg2.fillStyle = lg; bg2.fillRect(0, 0, 512, 512);
      let seed = 3; const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
      for (let i = 0; i < 1400; i++) { bg2.strokeStyle = `rgba(${rnd() > .5 ? '255,255,255' : '0,0,0'},${rnd() * 0.06})`; const y = rnd() * 512; bg2.beginPath(); bg2.moveTo(0, y); bg2.lineTo(512, y + (rnd() - .5) * 4); bg2.stroke(); }
      const bandT = keep(new THREE.CanvasTexture(bandC)); bandT.colorSpace = THREE.SRGBColorSpace; bandT.wrapS = bandT.wrapT = THREE.RepeatWrapping; bandT.repeat.set(0.38, 0.3);
      cardG.add(new THREE.Mesh(fgeo, keep(new THREE.MeshStandardMaterial({ color: 0xffffff, map: bandT, metalness: 1, roughness: 0.16, envMapIntensity: 1.15 }))));
      const lip = chamfer(IW + 0.02, IH + 0.02, IN_C.map(v => v + 0.01)); lip.holes.push(chamfer(IW - 0.02, IH - 0.02, IN_C.map(v => v - 0.01)));
      const lipM = new THREE.Mesh(keep(new THREE.ShapeGeometry(lip)), keep(new THREE.MeshStandardMaterial({ color: 0x2a2a30, metalness: 1, roughness: 0.35 })));
      lipM.position.z = T / 2 - 0.004; cardG.add(lipM);
      // glowing strips on the frame, front and back
      const e = BORDER / 2 + 0.01, sw = 0.02;
      const glow = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 0.18, 0.26), toneMapped: false }));
      for (const side of [1, -1]) for (const [x, y, w, h] of [[-W / 2 + e, 0.25, sw, 0.6], [-W / 2 + e, -0.95, sw, 0.45], [W / 2 - e, 1.0, sw, 0.42], [W / 2 - e, -0.25, sw, 0.7], [0.5, H / 2 - e, 0.5, sw], [-0.35, -H / 2 + e, 0.6, sw]]) {
        const m = new THREE.Mesh(keep(new THREE.PlaneGeometry(w, h)), glow);
        m.position.set(x * side, y, side * (T / 2 + BT + 0.0015)); if (side < 0) m.rotation.y = Math.PI; cardG.add(m);
      }
      for (const [sx, sy] of [[-1, 1], [1, -1]]) {
        const m = new THREE.Mesh(keep(new THREE.PlaneGeometry(OUT_C[0] * Math.SQRT2 * 0.62, sw)), glow);
        m.position.set(sx * (W / 2 - OUT_C[0] / 2 - 0.045), sy * (H / 2 - OUT_C[0] / 2 - 0.045), T / 2 + BT + 0.0015);
        m.rotation.z = sx * sy < 0 ? Math.PI / 4 : -Math.PI / 4; cardG.add(m);
      }
    }
    // art layers set into the card behind the face
    const faceZ = T / 2 - 0.006;
    {
      const [wx0, wy0] = toWorld(WIN.x0, WIN.y0), [wx1, wy1] = toWorld(WIN.x1, WIN.y1);
      const winW = wx1 - wx0, winH = wy0 - wy1, wcx = (wx0 + wx1) / 2, wcy = (wy0 + wy1) / 2, artA = bgImg.width / bgImg.height;
      const layer = (img, scale, z, dy, order, transparent) => {
        const w = Math.max(winW, winH * artA) * scale, t = keep(new THREE.Texture(img));
        t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = ANISO; t.needsUpdate = true;
        const m = new THREE.Mesh(keep(new THREE.PlaneGeometry(w, w / artA)), keep(new THREE.MeshBasicMaterial({ map: t, transparent, toneMapped: false, depthWrite: !transparent })));
        m.position.set(wcx, wcy + dy, z); m.renderOrder = order; cardG.add(m);
      };
      layer(bgImg, 1.16, -T / 2 + 0.008, -0.02, 1, false);
      layer(bossImg, 1.0, faceZ - 0.022, -0.045, 2, true);
    }
    // face, foil, back
    const [fc, fgx] = canvas(); drawFront(fgx, markW, C);
    const face = new THREE.Mesh(keep(panelGeometry()), keep(new THREE.MeshBasicMaterial({ map: keep(tex(fc)), transparent: true, toneMapped: false, depthWrite: false })));
    face.position.z = faceZ; face.renderOrder = 3; cardG.add(face);
    const foilU = { mask: { value: null }, tx: { value: 0 }, ty: { value: 0 } };
    {
      const [mc, mgx] = canvas(); drawFoil(mgx, markW, C);
      foilU.mask.value = keep(new THREE.CanvasTexture(mc)); foilU.mask.value.anisotropy = ANISO;
      const foil = new THREE.Mesh(keep(panelGeometry()), keep(new THREE.ShaderMaterial({
        uniforms: foilU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: `
          uniform sampler2D mask; uniform float tx, ty; varying vec2 vUv;
          vec3 hue(float h){ return clamp(abs(fract(h + vec3(0.0, 2.0/3.0, 1.0/3.0)) * 6.0 - 3.0) - 1.0, 0.0, 1.0); }
          void main(){
            float m = texture2D(mask, vUv).r;
            float k = vUv.x * 1.2 + vUv.y * 1.9 + tx * 1.6 - ty * 1.1;
            float band = smoothstep(0.35, 1.0, sin(k * 7.0)) * (0.35 + 0.65 * clamp(abs(tx) * 2.5 + abs(ty) * 2.0, 0.0, 1.0));
            vec3 tint = mix(vec3(1.0, 0.32, 0.42), hue(k * 0.35 + 0.92), 0.4);
            float sheen = exp(-pow((vUv.x * 0.8 + vUv.y * 0.55 - 0.7 - tx * 1.4 + ty * 0.8) * 3.0, 2.0));
            gl_FragColor = vec4(tint * m * band * 0.85 + vec3(1.0, 0.9, 0.93) * sheen * 0.06, 1.0);
          }`,
      })));
      foil.position.z = faceZ + 0.0008; foil.renderOrder = 4; cardG.add(foil);
    }
    const [bc, backG] = canvas(); drawBack(backG, markS, C);
    const backTex = keep(tex(bc));
    const back = new THREE.Mesh(keep(panelGeometry(BACK_C)), keep(new THREE.MeshStandardMaterial({
      map: backTex, emissiveMap: backTex, emissive: 0xffffff, emissiveIntensity: 0.8, metalness: 0.55, roughness: 0.42, envMapIntensity: 0.6,
    })));
    back.rotation.y = Math.PI; back.position.z = -T / 2 + 0.006; cardG.add(back);

    // pedestal
    {
      const ped = new THREE.Group(); ped.position.y = -H / 2 - 0.34; scene.add(ped);
      const metal = keep(new THREE.MeshStandardMaterial({ color: 0x4a4b52, metalness: 1, roughness: 0.38, envMapIntensity: 0.55 }));
      const top = new THREE.Mesh(keep(new THREE.CylinderGeometry(1.55, 1.62, 0.12, 96)), metal); top.position.y = -0.06; ped.add(top);
      const bas = new THREE.Mesh(keep(new THREE.CylinderGeometry(1.8, 1.88, 0.14, 96)), metal); bas.position.y = -0.19; ped.add(bas);
      const ringM = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.14, 0.22), toneMapped: false }));
      for (const [r, y, t] of [[1.63, -0.12, 0.01], [1.15, 0.001, 0.007], [1.89, -0.26, 0.008]]) {
        const m = new THREE.Mesh(keep(new THREE.TorusGeometry(r, t, 8, 160)), ringM); m.rotation.x = Math.PI / 2; m.position.y = y; ped.add(m);
      }
      const floor = new THREE.Mesh(keep(new THREE.CircleGeometry(14, 64)), keep(new THREE.MeshStandardMaterial({ color: 0x0a0709, metalness: 0.6, roughness: 0.38 })));
      floor.rotation.x = -Math.PI / 2; floor.position.y = -0.26; ped.add(floor);
      const pool = document.createElement('canvas'); pool.width = pool.height = 256;
      const pg = pool.getContext('2d'), rg = pg.createRadialGradient(128, 128, 40, 128, 128, 128);
      rg.addColorStop(0, 'rgba(255,40,60,.0)'); rg.addColorStop(0.6, 'rgba(255,40,60,.2)'); rg.addColorStop(0.75, 'rgba(255,40,60,.06)'); rg.addColorStop(1, 'rgba(255,40,60,0)');
      pg.fillStyle = rg; pg.fillRect(0, 0, 256, 256);
      const gf = new THREE.Mesh(keep(new THREE.PlaneGeometry(7, 7)), keep(new THREE.MeshBasicMaterial({ map: keep(new THREE.CanvasTexture(pool)), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
      gf.rotation.x = -Math.PI / 2; gf.position.y = -0.255; ped.add(gf);
    }

    // post
    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.4, 0.4, 0.92);
    composer.addPass(bloom); composer.addPass(new OutputPass());
    let dist = 9.4, lookY = -0.3;
    const resize = () => {
      const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight), a = w / h;
      renderer.setSize(w, h, false); composer.setSize(w, h); bloom.setSize(w, h);
      camera.aspect = a; camera.updateProjectionMatrix();
      // the card and pedestal fill the height; on a narrow box the camera backs off so the card's width fits
      const tan = Math.tan(THREE.MathUtils.degToRad(15));
      dist = Math.max(opts.near ? 8.2 : 9.4, 4.0 / (2 * tan * a));
    };
    const ro = new ResizeObserver(resize); ro.observe(host); resize();

    // interaction: drag to turn (it settles on the nearest face), double-click to flip, the card leans toward the pointer
    const st = { ry: 0, rx: 0, vy: 0, target: 0, drag: false, px: 0, py: 0, hx: 0, hy: 0, last: -10 };
    const t0 = performance.now(), now = () => (performance.now() - t0) / 1000;
    const down = e => { st.drag = true; st.px = e.clientX; st.py = e.clientY; st.vy = 0; view.setPointerCapture(e.pointerId); view.style.cursor = 'grabbing'; };
    const move = e => {
      const r = view.getBoundingClientRect();
      st.hx = ((e.clientX - r.left) / r.width) * 2 - 1; st.hy = ((e.clientY - r.top) / r.height) * 2 - 1; st.last = now();
      if (!st.drag) return;
      const dx = e.clientX - st.px, dy = e.clientY - st.py; st.px = e.clientX; st.py = e.clientY;
      st.ry += dx * 0.009; st.rx = THREE.MathUtils.clamp(st.rx + dy * 0.006, -0.7, 0.7); st.vy = dx * 0.009;
    };
    const up = () => { if (!st.drag) return; st.drag = false; view.style.cursor = 'grab'; st.last = now(); st.target = Math.round((st.ry + st.vy * 10) / Math.PI) * Math.PI; };
    const leave = () => { st.hx = st.hy = 0; };
    const flip = () => { st.target = Math.round(st.ry / Math.PI) * Math.PI + Math.PI; st.last = now(); };
    view.addEventListener('pointerdown', down); view.addEventListener('pointermove', move);
    view.addEventListener('pointerup', up); view.addEventListener('pointercancel', up); view.addEventListener('pointerleave', leave);
    view.addEventListener('dblclick', flip);

    let raf = 0, prev = performance.now(), dead = false;
    function frame() {
      if (dead) return;
      const tn = performance.now(), dt = Math.min(0.05, (tn - prev) / 1000); prev = tn;
      const t = now(), k = 1 - Math.exp(-dt * 7);
      let ry, rx;
      const forced = opts.pose && opts.pose();
      if (forced) { ry = THREE.MathUtils.degToRad(forced[0]); rx = THREE.MathUtils.degToRad(forced[1]); }
      else {
        if (!st.drag) {
          if (Math.abs(st.vy) > 0.0015) { st.ry += st.vy; st.vy *= Math.exp(-dt * 5); }
          else st.ry += (st.target - st.ry) * (1 - Math.exp(-dt * 4.5));
          st.rx += ((t - st.last > 2.5 ? Math.sin(t * 0.6) * 0.06 : st.hy * 0.14) - st.rx) * k;
        }
        const idle = !st.drag && t - st.last > 2.5;
        ry = st.ry + (st.drag ? 0 : idle ? Math.sin(t * 0.45) * 0.22 : st.hx * 0.22);
        rx = st.rx;
      }
      pivot.rotation.set(rx, ry, 0);
      pivot.position.y = 0.06 + (forced ? 0 : Math.sin(t * 1.1) * 0.03);
      cardG.rotation.z = forced ? 0 : Math.sin(t * 0.7) * 0.008;
      foilU.tx.value = Math.sin(ry); foilU.ty.value = Math.sin(rx);
      for (const s of spots) s.material.opacity = s.userData.o * (0.75 + 0.25 * Math.sin(t * 0.4 + s.userData.p));
      camera.position.set(0, 0.35, dist); camera.lookAt(0, lookY, 0);
      composer.render();
      if (opts.onFrame) opts.onFrame();
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);

    return {
      flip,
      // a new name on the back's dedication
      setTop(name) {
        C.top = name;
        backG.save(); backG.setTransform(1, 0, 0, 1, 0, 0); backG.clearRect(0, 0, bc.width, bc.height); backG.restore();
        drawBack(backG, markS, C); backTex.needsUpdate = true;
      },
      showBack() { if (Math.cos(st.ry) > 0) flip(); },
      dispose() {
        dead = true; cancelAnimationFrame(raf); ro.disconnect();
        trash.forEach(o => o.dispose && o.dispose());
        composer.dispose && composer.dispose(); renderer.dispose(); renderer.forceContextLoss();
        view.remove();
      },
    };
  }

  return { mount, thumb };
})();
