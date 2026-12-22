// Off the Puck: canvas renderer. Everything is drawn in world feet through a view transform; portrait turns +x up.
(function (root) {
  const C = root.Core, { clamp, lerp, dist, wrap, pol } = C, TAU = Math.PI * 2, GHOST = 2.5, SIZE = 1.55;
  const COL = { us: '#d3182f', usD: '#8d0c1d', them: '#1b232e', themD: '#070a0e', blue: '#1450b4', ice: '#f4f9fc', out: '#0c131c', ink: '#10151c' };
  const mq = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)'), calm = () => !!(mq && mq.matches);
  const FONT = '"Saira Condensed","Saira",system-ui,sans-serif';
  let V = null, cam = null, last = 0, curG = null, evN = 0, anim = {}, marks = [], bits = [], rings = [];

  /* ---------- views ---------- */
  function fit(canvas, v) { // match backing store to CSS size
    const w = canvas.clientWidth || canvas.width, h = canvas.clientHeight || canvas.height, dpr = Math.min(2, root.devicePixelRatio || 1);
    const W = Math.round(w * dpr), H = Math.round(h * dpr);
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W; canvas.height = H;
      if (canvas.clientWidth && Math.abs(canvas.clientWidth - w) > 1) { canvas.style.width = w + 'px'; canvas.style.height = h + 'px'; }
    }
    return Object.assign(v, { canvas, ctx: v.ctx || canvas.getContext('2d'), w, h, dpr, rot: h > w });
  }
  const project = (v, p) => { const x = (p.x - v.cx) * v.z, y = (p.y - v.cy) * v.z; return v.rot ? { x: v.w / 2 + y, y: v.h / 2 - x } : { x: v.w / 2 + x, y: v.h / 2 + y }; };
  const unproject = (v, px, py) => { const a = (px - v.w / 2) / v.z, b = (py - v.h / 2) / v.z; return v.rot ? { x: v.cx - b, y: v.cy + a } : { x: v.cx + a, y: v.cy + b }; };
  const turn = (v, dx, dy) => v.rot ? { x: -dy, y: dx } : { x: dx, y: dy }; // screen direction -> world
  function world(v) { const k = v.z * v.dpr, o = project(v, { x: 0, y: 0 }); v.rot ? v.ctx.setTransform(0, -k, k, 0, o.x * v.dpr, o.y * v.dpr) : v.ctx.setTransform(k, 0, 0, k, o.x * v.dpr, o.y * v.dpr); }
  const screen = v => v.ctx.setTransform(v.dpr, 0, 0, v.dpr, 0, 0);

  /* ---------- rink, drawn once per scale ---------- */
  const PADX = 116, PADY = 58;
  function rinkPath(c, g = 0) { c.beginPath(); c.roundRect(-100 - g, -42.5 - g, 200 + 2 * g, 85 + 2 * g, 28 + g); }
  function makeRink(k) {
    const cv = document.createElement('canvas'); cv.width = PADX * 2 * k; cv.height = PADY * 2 * k;
    const c = cv.getContext('2d'), R = C.rng(7), line = (x1, y1, x2, y2) => { c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); };
    const circ = (x, y, r, fill) => { c.beginPath(); c.arc(x, y, r, 0, TAU); fill ? c.fill() : c.stroke(); };
    const lw = w => { c.lineWidth = Math.max(w, 1.1 / k); };
    c.setTransform(k, 0, 0, k, PADX * k, PADY * k);
    c.fillStyle = COL.out; c.fillRect(-PADX, -PADY, PADX * 2, PADY * 2);
    // Seats
    for (let row = 0; row < 5; row++) {
      const g = 4.6 + row * 2.5; rinkPath(c, g); c.lineWidth = 1.5; c.setLineDash([1.45, 0.75]);
      c.strokeStyle = ['#1b2836', '#182431', '#15202c', '#121b26', '#101822'][row]; c.stroke();
    }
    c.setLineDash([]);
    // Boards: shadow, white dasher, red cap, yellow kickplate
    rinkPath(c, 2.4); c.fillStyle = '#05080c'; c.fill();
    rinkPath(c, 1.9); c.fillStyle = '#c3ced8'; c.fill();
    rinkPath(c, 1.6); c.fillStyle = '#ffffff'; c.fill();
    rinkPath(c, 0.45); c.fillStyle = '#e8b81f'; c.fill();
    c.save(); rinkPath(c); c.clip();
    c.fillStyle = COL.ice; c.fillRect(-100, -43, 200, 86);
    // Overhead light pools, then faint skate wear
    for (const x of [-75, -25, 25, 75]) for (const y of [-20, 20]) {
      const g = c.createRadialGradient(x, y, 0, x, y, 24); g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(x - 24, y - 24, 48, 48);
    }
    c.lineWidth = Math.max(0.05, 0.6 / k); c.strokeStyle = 'rgba(120,155,185,.13)';
    for (let i = 0; i < 420; i++) { const x = R() * 200 - 100, y = R() * 85 - 42.5, r = 8 + R() * 30, a = R() * TAU; c.beginPath(); c.arc(x, y, r, a, a + 0.15 + R() * 0.5); c.stroke(); }
    // Creases
    for (const s of [-1, 1]) {
      c.beginPath(); c.moveTo(s * 89, -4); c.lineTo(s * 84.5, -4); c.quadraticCurveTo(s * 81.2, 0, s * 84.5, 4); c.lineTo(s * 89, 4); c.closePath();
      c.fillStyle = '#a9d5f0'; c.fill(); c.strokeStyle = '#c8203a'; lw(0.18); c.stroke();
    }
    // Goal lines and trapezoid
    c.strokeStyle = '#d02840'; lw(0.22);
    for (const s of [-1, 1]) { line(s * 89, -42.5, s * 89, 42.5); line(s * 89, -11, s * 100, -14); line(s * 89, 11, s * 100, 14); }
    // Circles, dots, hash marks
    for (const x of [-69, 69]) for (const y of [-22, 22]) {
      lw(0.2); circ(x, y, 15); c.fillStyle = '#d02840'; circ(x, y, 1.15, true);
      for (const i of [-1, 1]) for (const j of [-1, 1]) {
        c.beginPath(); c.moveTo(x + i * 6, y + j * 1); c.lineTo(x + i * 2, y + j * 1); c.lineTo(x + i * 2, y + j * 4); c.stroke();
        line(x + i * 2, y + j * 14.9, x + i * 2, y + j * 17);
      }
    }
    for (const x of [-20, 20]) for (const y of [-22, 22]) { c.fillStyle = '#d02840'; circ(x, y, 1.05, true); }
    // Centre: officials' crease, circle, mark
    c.beginPath(); c.arc(0, 42.5, 10, Math.PI, 0); c.stroke();
    c.strokeStyle = '#1c5cc4'; lw(0.24); circ(0, 0, 15);
    c.strokeStyle = 'rgba(28,92,196,.13)'; c.lineWidth = 1.3; c.beginPath(); c.moveTo(-11, 0); c.quadraticCurveTo(0, -11, 11, 0); c.quadraticCurveTo(0, 11, -11, 0); c.closePath(); c.stroke();
    c.fillStyle = 'rgba(28,92,196,.13)'; circ(0, 0, 3.6, true);
    // Lines
    c.fillStyle = '#1c5cc4'; c.fillRect(-25.5, -42.5, 1, 85); c.fillRect(24.5, -42.5, 1, 85);
    c.fillStyle = '#d02840'; c.fillRect(-0.5, -42.5, 1, 85); c.fillStyle = '#fff'; for (let y = -41.6; y < 42; y += 2.2) c.fillRect(-0.22, y, 0.44, 0.9);
    c.fillStyle = '#1c5cc4'; circ(0, 0, 0.6, true);
    // Soft shade where ice meets boards
    rinkPath(c, 0.5); c.strokeStyle = 'rgba(60,95,130,.028)'; for (let w = 1; w < 9; w += 0.8) { c.lineWidth = w; c.stroke(); }
    c.restore();
    // Nets
    for (const s of [-1, 1]) {
      const net = () => { c.beginPath(); c.moveTo(s * 89, -3); c.bezierCurveTo(s * 91.4, -3.9, s * 92.9, -3.2, s * 92.9, -1.6); c.lineTo(s * 92.9, 1.6); c.bezierCurveTo(s * 92.9, 3.2, s * 91.4, 3.9, s * 89, 3); };
      c.save(); c.translate(0.35, 0.5); net(); c.fillStyle = 'rgba(20,45,70,.2)'; c.fill(); c.restore();
      net(); c.fillStyle = 'rgba(255,255,255,.85)'; c.fill();
      c.save(); net(); c.clip(); c.strokeStyle = 'rgba(70,90,110,.5)'; c.lineWidth = Math.max(0.06, 0.6 / k);
      for (let i = -9; i < 9; i++) { line(s * 88, i * 0.7, s * 94, i * 0.7 + 3); line(s * 88, i * 0.7, s * 94, i * 0.7 - 3); } c.restore();
      net(); c.strokeStyle = '#d3182f'; c.lineCap = 'round'; lw(0.32); c.stroke(); lw(0.46); line(s * 89, -3, s * 89, 3);
    }
    cv.k = k; return cv;
  }
  function drawRink(v) {
    const k = clamp(v.z * v.dpr, 1, 16); if (!v.rink || Math.abs(v.rink.k / k - 1) > 0.02) v.rink = makeRink(k);
    screen(v); v.ctx.fillStyle = COL.out; v.ctx.fillRect(0, 0, v.w, v.h); world(v);
    v.ctx.imageSmoothingQuality = 'high'; v.ctx.drawImage(v.rink, -PADX, -PADY, v.rink.width / v.rink.k, v.rink.height / v.rink.k);
  }

  /* ---------- people. Local frame: facing +x, feet at real size, scaled by k ---------- */
  function at(c, s, k, fn) { c.save(); c.translate(s.x, s.y); c.rotate(s.face); c.scale(k, k); c.lineCap = c.lineJoin = 'round'; fn(); c.restore(); }
  const oval = (c, x, y, rx, ry, a = 0) => { c.beginPath(); c.ellipse(x, y, rx, ry, a, 0, TAU); };
  function limb(c, x1, y1, x2, y2, w, col) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); }
  function torso(c, f) { c.beginPath(); c.moveTo(-0.62 + f, -0.75); c.quadraticCurveTo(-0.55 + f, -1.3, 0.05 + f, -1.32); c.quadraticCurveTo(0.62 + f, -1.25, 0.6 + f, -0.6); c.quadraticCurveTo(0.78 + f, 0, 0.6 + f, 0.6); c.quadraticCurveTo(0.62 + f, 1.25, 0.05 + f, 1.32); c.quadraticCurveTo(-0.55 + f, 1.3, -0.62 + f, 0.75); c.quadraticCurveTo(-0.95 + f, 0, -0.62 + f, -0.75); c.closePath(); }

  function shadow(v, s, k) {
    const c = v.ctx, o = turn(v, 0.45, 0.75);
    for (const [r, a] of [[1.75, 0.07], [1.45, 0.09], [1.15, 0.1]]) { c.fillStyle = `rgba(16,42,72,${a})`; oval(c, s.x + o.x * k * 0.7, s.y + o.y * k * 0.7, r * 0.85 * k, r * k, s.face); c.fill(); }
  }
  // st: {phase, lean, stick:{x,y}|null}
  function drawSkater(v, s, k, st) {
    const c = v.ctx, us = s.team === 0, main = us ? COL.us : COL.them, dark = us ? COL.usD : COL.themD, trim = us ? '#ffffff' : '#c9d3dd';
    const px = 1 / (v.z * k), sp = clamp(Math.hypot(s.vx || 0, s.vy || 0) / 25, 0, 1);
    if (s.role === 'G') return drawGoalie(v, s, k, main, dark, trim, px);
    at(c, s, k, () => {
      const f = 0.1 + sp * 0.35, sw = Math.sin(st.phase) * (0.15 + 0.6 * sp), hand = +s.id.slice(-1) % 2 ? 1 : -1;
      // Skates and legs, striding
      for (const j of [-1, 1]) {
        const x = -0.25 - sp * 0.25 + sw * j, y = j * (0.58 + Math.max(0, -sw * j) * 0.55);
        limb(c, x - 0.62, y + j * 0.04, x + 0.72, y, 0.15, '#9fb0bf'); limb(c, x - 0.3, y, x + 0.38, y, 0.42, '#0c1016'); limb(c, -0.3 + f * 0.4, j * 0.5, x - 0.05, y, 0.62, dark);
      }
      // Stick: one straight shaft from top hand to heel, blade turned in to the puck
      const b = st.stick || { x: 2.6, y: hand * 0.8 }, top = { x: 0.55 + f, y: -hand * 0.35 }, bx = clamp(b.x, 1.7, 2.7), by = clamp(b.y, -1.7, 1.7);
      const heel = { x: bx - 0.15, y: by + hand * 0.42 }, low = { x: lerp(top.x, heel.x, 0.45), y: lerp(top.y, heel.y, 0.45) + hand * 0.08 };
      limb(c, top.x - 0.25, top.y - (heel.y - top.y) * 0.14, heel.x, heel.y, Math.max(0.17, 1.6 * px), '#2a2018'); limb(c, top.x, top.y, heel.x, heel.y, Math.max(0.08, 0.8 * px), '#d9a45a');
      limb(c, heel.x, heel.y, bx + 0.12, by - hand * 0.42, Math.max(0.27, 2 * px), '#11161d');
      // Arms
      const sh = { x: 0.1 + f, y: 1.02 };
      limb(c, sh.x, -hand * sh.y, top.x, top.y, 0.66, dark); limb(c, sh.x, hand * sh.y, low.x, low.y, 0.66, dark);
      limb(c, sh.x, -hand * sh.y, top.x, top.y, 0.5, main); limb(c, sh.x, hand * sh.y, low.x, low.y, 0.5, main);
      for (const [h, y] of [[top, -hand * sh.y], [low, hand * sh.y]]) { const q = { x: lerp(sh.x, h.x, 0.62), y: lerp(y, h.y, 0.62) }; limb(c, q.x, q.y, lerp(q.x, h.x, 0.2), lerp(q.y, h.y, 0.2), 0.5, trim); }
      c.lineWidth = Math.max(0.07, px * 0.8); c.strokeStyle = trim;
      for (const h of [top, low]) { oval(c, h.x, h.y, 0.34, 0.3); c.fillStyle = us ? '#5d0713' : '#05070a'; c.fill(); }
      // Jersey: body, hem and shoulder yoke
      const roll = st.lean * 0.3; c.translate(0, roll);
      torso(c, f - 0.1); c.fillStyle = dark; c.fill(); torso(c, f); c.fillStyle = main; c.fill();
      c.save(); torso(c, f); c.clip();
      limb(c, f - 0.62, -1.4, f - 0.62, 1.4, 0.2, trim); c.fillStyle = 'rgba(255,255,255,.17)'; oval(c, f + 0.22, -0.72, 0.42, 0.62); c.fill(); oval(c, f + 0.22, 0.72, 0.42, 0.62); c.fill(); c.restore();
      torso(c, f); c.strokeStyle = us ? '#6d0815' : '#5d6c7c'; c.lineWidth = Math.max(0.07, px * 0.9); c.stroke();
      // Helmet turns with the eyes
      c.translate(f + 0.28, 0); c.rotate(clamp(wrap(s.look - s.face), -1.5, 1.5));
      const hel = s.isMe ? '#1d63d8' : us ? '#ffffff' : '#0a0e13', he = s.isMe ? '#0b2f70' : us ? '#7d8a97' : '#8796a5';
      oval(c, 0.3, 0, 0.38, 0.42); c.fillStyle = '#e2b594'; c.fill();
      oval(c, 0, 0, 0.66, 0.56); c.fillStyle = hel; c.fill(); c.strokeStyle = he; c.lineWidth = Math.max(0.07, px * 0.9); c.stroke();
      c.strokeStyle = s.isMe ? '#ffffff' : us ? '#c3ccd5' : '#46535f'; c.lineWidth = 0.09; for (const j of [-0.22, 0.22]) { c.beginPath(); c.moveTo(-0.36, j); c.lineTo(0.2, j * 0.9); c.stroke(); }
      c.beginPath(); c.arc(0.02, 0, 0.62, -0.72, 0.72); c.strokeStyle = s.isMe || !us ? '#a8d8f5' : '#35597a'; c.lineWidth = 0.2; c.stroke();
    });
  }
  function drawGoalie(v, s, k, main, dark, trim, px) {
    const c = v.ctx, us = s.team === 0, pad = us ? '#ffffff' : '#dfe6ec', edge = us ? '#8d0c1d' : '#2b3643';
    at(c, s, k * 0.88, () => {
      c.lineWidth = Math.max(0.08, px); c.strokeStyle = edge;
      limb(c, 1.0, 1.6, 1.95, 0.4, Math.max(0.2, 1.6 * px), '#2a2018'); limb(c, 1.95, 0.6, 2.0, -0.7, Math.max(0.34, 2 * px), '#e9d3a6');
      for (const j of [-1, 1]) { c.save(); c.translate(0.72, j * 0.78); c.rotate(j * 0.5); c.beginPath(); c.roundRect(-0.75, -0.5, 1.7, 1, 0.35); c.fillStyle = pad; c.fill(); c.strokeStyle = edge; c.lineWidth = Math.max(0.1, px); c.stroke(); limb(c, 0.35, -0.36, 0.35, 0.36, 0.2, main); c.restore(); }
      limb(c, 0, 1.1, 0.8, 1.5, 0.75, main); limb(c, 0, -1.1, 0.8, -1.55, 0.75, main);
      c.beginPath(); c.roundRect(0.62, 1.15, 0.5, 0.95, 0.12); c.fillStyle = pad; c.fill(); c.strokeStyle = edge; c.lineWidth = Math.max(0.09, px); c.stroke();
      oval(c, 0.95, -1.68, 0.5, 0.56); c.fillStyle = us ? '#8d0c1d' : '#10161d'; c.fill(); c.strokeStyle = trim; c.stroke();
      torso(c, -0.05); c.fillStyle = main; c.fill(); c.strokeStyle = us ? '#6d0815' : '#5d6c7c'; c.stroke();
      c.translate(0.25, 0); c.rotate(clamp(wrap(s.look - s.face), -1, 1));
      oval(c, 0, 0, 0.68, 0.58); c.fillStyle = us ? '#fff' : '#0a0e13'; c.fill(); c.strokeStyle = us ? '#7d8a97' : '#8796a5'; c.stroke();
      c.strokeStyle = us ? '#59656f' : '#b9c5cf'; c.lineWidth = 0.09; for (const y of [-0.24, 0, 0.24]) { c.beginPath(); c.moveTo(0.3, y); c.lineTo(0.6, y * 0.8); c.stroke(); }
    });
  }
  function drawGhost(v, s, m, k, a) { // where I last saw someone
    const c = v.ctx; c.globalAlpha = a;
    at(c, { x: m.x, y: m.y, face: m.vx || m.vy ? Math.atan2(m.vy, m.vx) : s.team ? Math.PI : 0 }, k, () => {
      torso(c, 0); c.fillStyle = s.team ? '#1b232e' : '#d3182f'; c.globalAlpha = a * 0.5; c.fill(); c.globalAlpha = a;
      c.strokeStyle = '#fff'; c.lineWidth = 1.3 / (v.z * k); c.setLineDash([0.4, 0.32]); c.stroke(); c.setLineDash([]);
      oval(c, 0.15, 0, 0.55, 0.48); c.fillStyle = s.team ? '#0a0e13' : '#fff'; c.globalAlpha = a * 0.7; c.fill();
    });
    c.globalAlpha = 1;
  }
  function drawPuck(v, p, vel, a = 1) {
    const c = v.ctx, r = Math.max(0.5, 3.4 / v.z), sp = vel ? Math.hypot(vel.x, vel.y) : 0; c.globalAlpha = a;
    if (sp > 34) { const e = { x: p.x - vel.x * 0.09, y: p.y - vel.y * 0.09 }, g = c.createLinearGradient(p.x, p.y, e.x, e.y); g.addColorStop(0, 'rgba(16,21,28,.5)'); g.addColorStop(1, 'rgba(16,21,28,0)'); limb(c, p.x, p.y, e.x, e.y, r * 1.5, g); }
    const o = turn(v, 0.2, 0.32); c.fillStyle = 'rgba(16,42,72,.3)'; oval(c, p.x + o.x, p.y + o.y, r * 1.15, r * 1.15); c.fill();
    c.fillStyle = '#fff'; oval(c, p.x, p.y, r * 1.32, r * 1.32); c.fill(); c.fillStyle = '#080b0f'; oval(c, p.x, p.y, r, r); c.fill();
    const h = turn(v, -0.25 * r, -0.3 * r); c.fillStyle = '#4a5560'; oval(c, p.x + h.x, p.y + h.y, r * 0.42, r * 0.42); c.fill(); c.globalAlpha = 1;
  }
  function tag(v, p, text, bg, below, a = 1, size = 11) { // upright pill under a skater
    const c = v.ctx, q = project(v, p); screen(v); c.globalAlpha = a; c.font = `700 ${size}px ${FONT}`;
    const w = Math.max(size + 4, c.measureText(text).width + 8), h = size + 3.5, x = q.x, y = q.y + below + h / 2;
    c.beginPath(); c.roundRect(x - w / 2, y - h / 2, w, h, 3); c.fillStyle = bg; c.fill(); c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 1.2; c.stroke();
    c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, x, y + size * 0.06); c.globalAlpha = 1; world(v);
  }
  const letter = r => r === 'G' ? 'G' : r.slice(-1);
  function meRing(v, s, k, pulse = 0) {
    const c = v.ctx, r = 2.25 * k; oval(c, s.x, s.y, r, r); c.fillStyle = 'rgba(20,80,180,.13)'; c.fill();
    c.strokeStyle = '#fff'; c.lineWidth = 5.2 / v.z; c.stroke(); c.strokeStyle = COL.blue; c.lineWidth = (2.8 + pulse) / v.z; c.stroke();
    // Eye-direction chevron
    c.save(); c.translate(s.x, s.y); c.rotate(s.look); c.translate(r, 0); const u = Math.max(0.75 * k, 5 / v.z);
    c.beginPath(); c.moveTo(u, 0); c.lineTo(-u * 0.25, -u * 0.8); c.lineTo(-u * 0.25, u * 0.8); c.closePath(); c.fillStyle = COL.blue; c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 1.3 / v.z; c.stroke(); c.restore();
  }
  // Outline of what Core.sees: feel circle joined to an endless wedge
  function conePath(c, me, fov, far = 320) { const a = me.look - fov, b = me.look + fov; c.moveTo(me.x + Math.cos(b) * C.FEEL, me.y + Math.sin(b) * C.FEEL); c.arc(me.x, me.y, C.FEEL, b, a + TAU); c.lineTo(me.x + Math.cos(a) * far, me.y + Math.sin(a) * far); c.arc(me.x, me.y, far, a, b); c.closePath(); }
  function spotMark(v, p, from, t, label) {
    const c = v.ctx, r = Math.max(3, 11 / v.z), pulse = calm() ? 0 : Math.sin(t * 5) * 0.08; c.lineCap = 'round';
    if (from && dist(from, p) > r * 1.6) {
      const a = C.ang(from, p), s = pol(from, a, r), e = pol(p, a + Math.PI, r * 1.25), h = 8 / v.z;
      for (const [w, col] of [[6.5, 'rgba(255,255,255,.95)'], [3, COL.blue]]) { limb(c, s.x, s.y, e.x, e.y, w / v.z, col); for (const j of [-2.55, 2.55]) { const q = pol(e, a + j, h); limb(c, e.x, e.y, q.x, q.y, w / v.z, col); } }
    }
    oval(c, p.x, p.y, r * (1 + pulse), r * (1 + pulse)); c.fillStyle = 'rgba(20,80,180,.18)'; c.fill(); c.setLineDash([6 / v.z, 4 / v.z]);
    c.strokeStyle = COL.blue; c.lineWidth = 2.5 / v.z; c.stroke(); c.setLineDash([]); oval(c, p.x, p.y, r * 0.24, r * 0.24); c.fillStyle = COL.blue; c.fill();
    if (label) tag(v, p, label, COL.blue, project(v, p).y > v.h - 40 ? -r * v.z - 20 : r * v.z + 3, 1, 12);
  }

  /* ---------- live ---------- */
  function init(canvas) { V = {}; fit(canvas, V); V.z = 8; V.cx = V.cy = 0; cam = null; root.addEventListener && root.addEventListener('resize', resize); }
  function resize() {
    if (!V || !V.canvas) return; fit(V.canvas, V);
    V.z = Math.max(2, Math.min(Math.max(V.w, V.h) / 90, Math.min(V.w, V.h) / 50));
  }
  function camera(G, me, dt) {
    const m = G.memory.puck, p = m && G.t - m.t < GHOST ? m : me, d = dist(me, p) || 1, k = Math.min(d * 0.34, 13) / d; // remembered puck only: the camera must not give it away
    const hx = (V.rot ? V.h : V.w) / 2 / V.z, hy = (V.rot ? V.w : V.h) / 2 / V.z, lim = (x, h, e) => h >= e ? 0 : clamp(x, h - e, e - h);
    const want = { x: me.x + (p.x - me.x) * k + me.vx * 0.15, y: me.y + (p.y - me.y) * k + me.vy * 0.1 };
    if (!cam) cam = { ...want }; const q = 1 - Math.exp(-dt * 4.5); cam.x = lerp(cam.x, want.x, q); cam.y = lerp(cam.y, want.y, q);
    // Never let my skater near the screen edge
    cam.x = clamp(cam.x, me.x - hx * 0.6, me.x + hx * 0.6); cam.y = clamp(cam.y, me.y - hy * 0.6, me.y + hy * 0.6);
    V.cx = lim(cam.x, hx, V.rot ? 113 : 106); V.cy = lim(cam.y, hy, V.rot ? 47 : 50);
  }
  function track(G, s, seen, dt, fx) { // stride, lean, ice marks and spray; only for skaters I can see
    const a = anim[s.id] || (anim[s.id] = { phase: s.id.charCodeAt(s.id.length - 1), lean: 0, vx: s.vx, vy: s.vy, mark: null, t: G.t, brake: 0 });
    const gt = G.t - a.t; if (gt <= 0) return a; a.t = G.t;
    const v = Math.hypot(s.vx, s.vy), v0 = Math.hypot(a.vx, a.vy);
    if (!calm()) a.phase += (v * 0.42 + 0.6) * gt;
    a.lean = lerp(a.lean, clamp((a.vx * s.vy - a.vy * s.vx) / (v * v0 + 20) / gt * 0.35, -1, 1), 0.15);
    a.brake = lerp(a.brake, (v0 - v) / gt, 0.3); a.vx = s.vx; a.vy = s.vy;
    if (!seen) { a.mark = null; return a; }
    if (!a.mark || dist(a.mark, s) > 1.8) {
      if (a.mark && dist(a.mark, s) < 6 && v > 3) { marks.push({ a: a.mark, b: { x: s.x, y: s.y }, t: G.t, w: a.brake > 14 ? 2 : 1 }); if (marks.length > 700) marks.splice(0, 100); }
      a.mark = { x: s.x, y: s.y };
    }
    if (fx && !calm() && v0 > 7 && (a.brake > 15 || Math.abs(a.lean) > 0.75) && bits.length < 130) for (let i = 0; i < 2; i++) { const d = Math.atan2(s.vy, s.vx) + (Math.random() - 0.5) * 1.3, q = v * (0.5 + Math.random() * 0.7); bits.push({ x: s.x, y: s.y, vx: Math.cos(d) * q, vy: Math.sin(d) * q, t: G.t, r: 0.12 + Math.random() * 0.22 }); }
    return a;
  }
  function takeEvents(G) {
    if (evN > G.events.length) evN = 0;
    for (; evN < G.events.length; evN++) {
      const e = G.events[evN], id = e.by || e.from, s = C.byId(G, id), p = e.type === 'bounce' ? e : s; if (!p) continue;
      if (e.type === 'goal') { rings.push({ x: C.NET_X * C.dir(e.team), y: 0, t: G.t, col: '211,24,47', r: 16, life: 1.2 }); continue; }
      if (p.x == null || !C.sees(G, p) && p !== G.me) continue;
      const col = { catch: '20,80,180', intercept: '211,24,47', steal: '211,24,47', shot: '16,21,28', save: '16,21,28', block: '16,21,28', bounce: '90,130,165' }[e.type];
      if (col && (e.type !== 'catch' || s === G.me)) rings.push({ x: p.x, y: p.y, t: G.t, col, r: e.type === 'bounce' ? 2.5 : 5.5, life: 0.45 });
    }
  }
  function draw(G, opt = {}) {
    if (!V) return; const now = performance.now(), dt = clamp((now - last) / 1000, 0, 0.1), fx = opt.fx !== false; last = now;
    if (V.canvas.clientWidth !== V.w || V.canvas.clientHeight !== V.h || !V.sized) { V.sized = true; resize(); }
    if (G !== curG) { curG = G; evN = 0; anim = {}; marks = []; bits = []; rings = []; cam = null; }
    const ex = clamp(opt.alpha || 0, 0, 1) / 60, pos = s => ex ? Object.assign(Object.create(s), { x: s.x + s.vx * ex, y: s.y + s.vy * ex }) : s;
    const me = pos(G.me), c = V.ctx, k = SIZE, fov = C.halfFov(G.level), seen = [], hidden = [];
    camera(G, me, dt); if (fx) takeEvents(G);
    for (const s of G.skaters) { const vis = s === G.me || C.sees(G, s); (vis ? seen : hidden).push(s); track(G, s, vis, dt, fx); }
    drawRink(V);
    // Skate marks, batched by age
    c.save(); rinkPath(c); c.clip(); c.lineCap = 'round'; marks = marks.filter(m => G.t - m.t < 6);
    for (let q = 0; q < 4; q++) for (const w of [1, 2]) {
      c.beginPath(); for (const m of marks) if (m.w === w && Math.min(3, (G.t - m.t) / 1.5 | 0) === q) { const d = dist(m.a, m.b) || 1, ox = -(m.b.y - m.a.y) / d * 0.6, oy = (m.b.x - m.a.x) / d * 0.6; for (const j of [-1, 1]) { c.moveTo(m.a.x + ox * j, m.a.y + oy * j); c.lineTo(m.b.x + ox * j, m.b.y + oy * j); } }
      c.strokeStyle = `rgba(92,132,168,${[0.42, 0.3, 0.19, 0.09][q]})`; c.lineWidth = 0.13 * w; c.stroke();
    }
    c.restore();
    if (opt.hint && opt.hint.x != null) spotMark(V, opt.hint, null, G.t);
    // Everything I am not looking at goes dim
    c.beginPath(); c.rect(-400, -400, 800, 800); conePath(c, me, fov); c.fillStyle = 'rgba(17,36,60,.46)'; c.fill('evenodd');
    c.save(); c.beginPath(); conePath(c, me, fov); c.clip(); const g = c.createRadialGradient(me.x, me.y, C.FEEL, me.x, me.y, 62); g.addColorStop(0, 'rgba(20,80,180,.5)'); g.addColorStop(1, 'rgba(20,80,180,0)');
    c.strokeStyle = g; c.lineWidth = 3 / V.z; for (const j of [-1, 1]) { const a = pol(me, me.look + j * fov, C.FEEL), b = pol(me, me.look + j * fov, 62); c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke(); } c.restore();
    // Remembered players: gone once the spot is checked and empty
    for (const s of hidden) { const m = G.memory[s.id], a = m ? 1 - (G.t - m.t) / GHOST : 0; if (a <= 0 || C.sees(G, m)) continue; drawGhost(V, s, m, k, Math.min(1, a * 1.3) * 0.85); if (!s.team && s.role !== 'G') tag(V, m, letter(s.role), COL.usD, 2.1 * k * V.z, a * 0.75); }
    if (fx && G.t - G.callT < 0.7 && G.callT >= 0) for (const j of [0, 0.18]) { const q = (G.t - G.callT - j) / 0.52; if (q > 0 && q < 1) { oval(c, me.x, me.y, 3 + q * 9, 3 + q * 9); c.strokeStyle = `rgba(20,80,180,${0.8 * (1 - q)})`; c.lineWidth = 3 / V.z; c.stroke(); } }
    for (const s of seen) shadow(V, pos(s), k);
    meRing(V, me, k, opt.live && opt.live.mode === 'open' ? clamp(opt.live.value, 0, 1) * 1.4 : 0);
    const puck = pos(G.puck), pSeen = C.sees(G, G.puck) || G.puck.owner === G.me.id;
    seen.sort((a, b) => (a === G.me) - (b === G.me));
    for (const s of seen) { const p = pos(s), a = anim[s.id]; let stick = null; if (pSeen && G.puck.owner === s.id) { const d = dist(p, puck) / k, r = C.ang(p, puck) - p.face; stick = { x: Math.cos(r) * d, y: Math.sin(r) * d }; } drawSkater(V, p, k, { phase: a.phase, lean: a.lean, stick }); }
    const pm = G.memory.puck, pa = pm ? 1 - (G.t - pm.t) / GHOST : 0;
    if (pSeen) drawPuck(V, puck, { x: G.puck.vx, y: G.puck.vy });
    else if (pa > 0 && !C.sees(G, pm)) { drawPuck(V, pm, null, pa * 0.75); oval(c, pm.x, pm.y, 1.7, 1.7); c.setLineDash([0.7, 0.5]); c.strokeStyle = `rgba(255,255,255,${pa * 0.9})`; c.lineWidth = 1.5 / V.z; c.stroke(); c.setLineDash([]); }
    // Spray and event rings
    if (fx) {
      bits = bits.filter(b => G.t - b.t < 0.5); for (const b of bits) { const q = G.t - b.t; c.fillStyle = `rgba(150,190,222,${0.85 * (1 - q * 2)})`; oval(c, b.x + b.vx * q * (1 - q * 0.8), b.y + b.vy * q * (1 - q * 0.8), b.r * (1 + q * 2), b.r * (1 + q * 2)); c.fill(); }
      rings = rings.filter(r => G.t - r.t < r.life || G.over && now - (r.w || (r.w = now)) < r.life * 1000);
      for (const r of rings) { const q = clamp(Math.max(G.t - r.t, r.w ? (now - r.w) / 1000 : 0) / r.life, 0, 1), e = calm() ? r.r : 1 + (r.r - 1) * Math.sqrt(q); oval(c, r.x, r.y, e, e); c.strokeStyle = `rgba(${r.col},${0.75 * (1 - q)})`; c.lineWidth = 3.5 / V.z; c.stroke(); }
    }
    for (const s of seen) if (s.team === 0 && s !== G.me && s.role !== 'G') tag(V, pos(s), letter(s.role), COL.us, 2.1 * k * V.z);
    if (G.t < 3) tag(V, me, 'YOU', COL.blue, 2.6 * k * V.z, clamp((3 - G.t) * 2, 0, 1), 13);
    // Edge arrow to a seen or remembered puck
    const pt = pSeen ? puck : pa > 0 ? pm : null;
    if (pt) {
      const q = project(V, pt), out = q.x < 6 || q.y < 6 || q.x > V.w - 6 || q.y > V.h - 6;
      if (out) {
        const a = Math.atan2(q.y - V.h / 2, q.x - V.w / 2), x = clamp(q.x, 28, V.w - 28), y = clamp(q.y, 76, V.h - 28);
        screen(V); c.globalAlpha = pSeen ? 1 : 0.35 + pa * 0.5; c.translate(x, y); c.rotate(a);
        c.beginPath(); c.moveTo(23, 0); c.lineTo(10, -10); c.lineTo(10, 10); c.closePath(); c.fillStyle = COL.ink; c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 2; c.stroke();
        oval(c, 0, 0, 13, 13); c.fill(); c.stroke(); oval(c, 0, 0, 5, 5); c.fillStyle = '#fff'; c.fill(); c.globalAlpha = 1; world(V);
      }
    }
    screen(V);
  }

  /* ---------- replay: whole rink, nothing hidden ---------- */
  const views = new WeakMap();
  function replay(canvas, res, t, { moment } = {}) {
    let v = views.get(canvas); if (!v) views.set(canvas, v = {}); fit(canvas, v); if (v.w < 2 || v.h < 2) return;
    const F = res.frames, L = v.rot ? v.h : v.w, S = v.rot ? v.w : v.h; v.z = Math.min(L / 208, S / 93); v.cx = v.cy = 0;
    drawRink(v); if (!F || !F.length) return screen(v);
    const c = v.ctx, k = clamp(17 / (3 * v.z), SIZE, 2.7), idx = res.roster.findIndex(r => r.isMe);
    let i = 0, hi = F.length - 1; while (i < hi) { const m = i + hi + 1 >> 1; F[m].t <= t ? i = m : hi = m - 1; }
    const A = F[i], B = F[Math.min(i + 1, F.length - 1)], span = B.t - A.t, q = span > 0 ? clamp((t - A.t) / span, 0, 1) : 0;
    const at2 = j => { const a = A.s[j], b = B.s[j], r = res.roster[j]; return { ...r, x: lerp(a[0], b[0], q), y: lerp(a[1], b[1], q), face: a[2] + wrap(b[2] - a[2]) * q, look: a[3] + wrap(b[3] - a[3]) * q, vx: span ? (b[0] - a[0]) / span : 0, vy: span ? (b[1] - a[1]) / span : 0 }; };
    const all = res.roster.map((_, j) => at2(j)), me = all[idx], p = { x: lerp(A.p[0], B.p[0], q), y: lerp(A.p[1], B.p[1], q) };
    c.lineCap = c.lineJoin = 'round';
    if (me) {
      // My cone and trail
      c.save(); rinkPath(c); c.clip(); c.beginPath(); conePath(c, me, C.halfFov(res.level || 1)); const g = c.createRadialGradient(me.x, me.y, 2, me.x, me.y, 80); g.addColorStop(0, 'rgba(20,80,180,.3)'); g.addColorStop(1, 'rgba(20,80,180,.05)'); c.fillStyle = g; c.fill(); c.restore();
      const from = Math.max(0, i - 75); c.lineCap = 'butt';
      for (let j = from; j <= i; j += 3) { const a = F[j].s[idx], e = j + 3 > i ? [me.x, me.y] : F[j + 3].s[idx]; limb(c, a[0], a[1], e[0], e[1], 3 / v.z, `rgba(20,80,180,${0.08 + 0.6 * (j - from) / (i - from + 1)})`); }
      c.lineCap = 'round';
    }
    // Good ice around the better spot, and the area this position normally covers.
    { const m = typeof moment === 'number' ? (res.moments || [])[moment] : moment;
      if (m && Math.abs(t - m.t) < 2.2) { c.save(); rinkPath(c); c.clip();
        const disc = (q, fill, line, dash) => { c.beginPath(); c.arc(q.x, q.y, 12, 0, 7); c.fillStyle = fill; c.fill(); c.strokeStyle = line; c.lineWidth = 2 / v.z; c.setLineDash(dash.map(n => n / v.z)); c.stroke(); c.setLineDash([]); };
        if (m.home) disc(m.home, 'rgba(77,89,102,.14)', 'rgba(77,89,102,.8)', [5, 4]);
        if (m.spot) disc(m.spot, 'rgba(20,80,180,.18)', 'rgba(20,80,180,.75)', []);
        c.restore(); } }
    for (const s of all) shadow(v, s, k);
    if (me) meRing(v, me, k * 0.92);
    all.sort((a, b) => (a.role === 'G' ? -1 : 0) - (b.role === 'G' ? -1 : 0) || (a.isMe ? 1 : 0) - (b.isMe ? 1 : 0));
    const own = A.owner;
    for (const s of all) { let stick = null; if (own === s.id && B.owner === own) { const d = dist(s, p) / k, r = C.ang(s, p) - s.face; stick = { x: Math.cos(r) * d, y: Math.sin(r) * d }; } drawSkater(v, s, k, { phase: calm() ? 0 : (s.x + s.y) * 0.35, lean: 0, stick }); }
    drawPuck(v, p, span ? { x: (B.p[0] - A.p[0]) / span, y: (B.p[1] - A.p[1]) / span } : null);
    if (v.z * k > 6) for (const s of all) if (s.team === 0 && !s.isMe && s.role !== 'G') tag(v, s, letter(s.role), COL.us, 2.1 * k * v.z, 1, 10);
    const m = typeof moment === 'number' ? (res.moments || [])[moment] : moment;
    if (m && m.spot && me) spotMark(v, m.spot, me, t, m.spot.mine ? 'Your area' : 'Better ice');
    if (m && m.home) tag(v, { x: m.home.x, y: m.home.y }, 'Your usual area', COL.mute || '#4d5966', 11, 1, 6);
    screen(v);
  }

  root.Render = { init, resize, draw, replay,
    toWorld: (x, y) => unproject(V, x, y), toScreen: p => project(V, p),
    dirToWorld: (dx, dy) => { const d = Math.hypot(dx, dy); return d ? turn(V, dx / d, dy / d) : { x: 0, y: 0 }; } };
})(typeof window === 'undefined' ? globalThis : window);
