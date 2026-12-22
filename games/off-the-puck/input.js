// Off the Puck: keyboard, mouse and touch -> G.me.cmd, G.me.look, G.callT
(function (root) {
  const C = root.Core, keys = new Set();
  const MOVE = { KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
  const R = 52, now = () => performance.now() / 1000;
  // Touch: the first finger dragged anywhere skates. A tap, or a second finger, is a point on the ice: look there, or play the puck there.
  const GLANCE = 0.9, GLIDE = 0.5;
  let cv, on = {}, stick = null, eyes = null, spot = null, spotEnd = -9, glide = null, mouse = null, tap = null, wantCall = false, callBtn, active = false;
  const I = { touch: false, side: false };
  function lookAt(p) { spot = root.Render.toWorld(p.x, p.y); spotEnd = now() + GLANCE; }
  function ring(e) { const el = document.createElement('div'); el.className = 'spot'; const q = pt(e); el.style.left = q.x + 'px'; el.style.top = q.y + 'px'; document.body.append(el); setTimeout(() => el.remove(), 450); }

  // Page coordinates of a touch, turned with the page when the game is played sideways.
  const pt = e => I.side ? { x: e.clientY, y: innerWidth - e.clientX } : { x: e.clientX, y: e.clientY };
  const at = e => { const p = pt(e); return { x: p.x - cv.offsetLeft, y: p.y - cv.offsetTop }; };
  function pad(cls, e) { const el = document.createElement('div'); el.className = 'pad ' + cls; el.innerHTML = '<i></i>'; const q = pt(e); el.style.left = q.x + 'px'; el.style.top = q.y + 'px'; document.body.append(el); return { id: e.pointerId, x0: q.x, y0: q.y, dx: 0, dy: 0, t0: now(), far: 0, el }; }
  function drag(p, e) {
    const q = pt(e); p.dx = q.x - p.x0; p.dy = q.y - p.y0; const d = Math.hypot(p.dx, p.dy), k = d > R ? R / d : 1; p.far = Math.max(p.far, d);
    p.el.firstChild.style.transform = `translate(${p.dx * k}px,${p.dy * k}px)`;
  }
  const setTouch = v => { if (I.touch !== v) { I.touch = v; on.onDevice && on.onDevice(v); } };

  I.init = (canvas, opts = {}) => {
    cv = canvas; on = opts; callBtn = document.getElementById('call'); I.touch = matchMedia('(pointer:coarse)').matches;
    addEventListener('keydown', e => {
      if (e.code === 'Escape') { on.onPause && on.onPause(); return; }
      if (!active) return;
      if (MOVE[e.code] || e.code === 'Space') { if (e.target.closest && e.target.closest('button') && e.code === 'Space' && !e.target.closest('#call')) return; e.preventDefault(); setTouch(false); if (e.code === 'Space') { if (!e.repeat) wantCall = true; } else keys.add(e.code); }
    });
    addEventListener('keyup', e => keys.delete(e.code));
    addEventListener('blur', () => keys.clear());
    cv.addEventListener('contextmenu', e => e.preventDefault());
    cv.addEventListener('pointerdown', e => {
      if (!active) return; e.preventDefault();
      if (e.pointerType === 'mouse') { setTouch(false); mouse = { ...at(e), t: now() }; if (e.button === 0) tap = { ...at(e), t: now() }; return; }
      setTouch(true); try { cv.setPointerCapture(e.pointerId); } catch (_) {}
      if (!stick) { stick = pad('', e); stick.el.style.opacity = 0; } else if (!eyes) { eyes = { id: e.pointerId, ...at(e) }; tap = { ...at(e), t: now() }; ring(e); }
    });
    cv.addEventListener('pointermove', e => {
      if (e.pointerType === 'mouse') { if (active) mouse = { ...at(e), t: now() }; return; }
      if (stick && stick.id === e.pointerId) { drag(stick, e); if (stick.far > 8) stick.el.style.opacity = 1; }
      if (eyes && eyes.id === e.pointerId) Object.assign(eyes, at(e));
    });
    const up = e => {
      if (eyes && eyes.id === e.pointerId) eyes = null;
      if (!stick || stick.id !== e.pointerId) return;
      stick.el.remove();
      if (stick.far < 12) { if (e.type === 'pointerup' && now() - stick.t0 < 0.35) { tap = { ...at(e), t: now() }; ring(e); } }
      else glide = { dx: stick.dx, dy: stick.dy, t: now() }; // keep skating while the thumb lifts to tap
      stick = null;
    };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    callBtn.addEventListener('pointerdown', e => { e.preventDefault(); wantCall = true; callBtn.classList.add('on'); setTimeout(() => callBtn.classList.remove('on'), 250); });
    callBtn.addEventListener('click', e => { if (!e.detail) wantCall = true; }); // assistive tech
  };
  I.reset = () => { keys.clear(); if (stick) stick.el.remove(); stick = eyes = mouse = tap = spot = glide = null; spotEnd = -9; wantCall = false; };
  I.enable = v => { active = v; if (!v) I.reset(); };

  // Turn a click on the ice into a pass or a shot. Snaps only to teammates the player has seen lately.
  function aim(G, w) {
    const me = G.me;
    if (Math.abs(w.x - C.NET_X) < 7 && Math.abs(w.y) < 7) return { type: 'shoot', y: C.clamp(w.y, -2.5, 2.5) };
    let best = null, bs = 1; const a = C.ang(me, w), dw = C.dist(me, w);
    for (const o of C.mates(G, me)) {
      const m = G.memory[o.id]; if (!m || G.t - m.t > 2.5) continue;
      const age = G.t - m.t, p = { x: m.x + m.vx * age, y: m.y + m.vy * age }, d = C.dist(me, p);
      const near = C.dist(w, p) / 11, line = dw > 8 && d > 6 ? Math.abs(C.wrap(C.ang(me, p) - a)) / 0.2 + Math.abs(d - dw) / 80 : 9, sc = Math.min(near, line);
      if (sc < bs) { const t = d / C.PASS_SPEED * 1.05; bs = sc; best = { type: 'pass', ...C.inside({ x: p.x + m.vx * t, y: p.y + m.vy * t }), to: o.id }; }
    }
    return best || { type: 'pass', ...C.inside(w) };
  }

  I.apply = (G, dt = 1 / 60) => {
    const me = G.me, mine = G.puck.owner === me.id, V = root.Render, T = now();
    let dx = 0, dy = 0;
    const s = stick && stick.far > 8 ? stick : glide && T - glide.t < GLIDE ? glide : null;
    if (s) { const d = Math.hypot(s.dx, s.dy); if (d > 8) { const k = Math.min(1, (d - 8) / (R - 8)) / d; dx = s.dx * k; dy = s.dy * k; } }
    else { for (const k of keys) { dx += MOVE[k][0]; dy += MOVE[k][1]; } const d = Math.hypot(dx, dy); if (d) { dx /= d; dy /= d; } }
    const m = Math.hypot(dx, dy);
    if (m > 0.01) { const w = V.dirToWorld(dx, dy); me.cmd.mx = w.x * m; me.cmd.my = w.y * m; } else me.cmd.mx = me.cmd.my = 0;

    // Eyes: an active look wins; otherwise the last place the puck was seen.
    let want = null;
    if (I.touch && tap && !mine) { lookAt(tap); tap = null; } // without the puck a tap is a look, never a buffered pass
    if (eyes && !mine) lookAt(eyes);
    if (I.touch && spot && T < spotEnd) { if (C.dist(me, spot) > 2) want = C.ang(me, spot); }
    else if (!I.touch && mouse && T - mouse.t < 2) { const w = V.toWorld(mouse.x, mouse.y); if (C.dist(me, w) > 2) want = C.ang(me, w); }
    if (want == null) { const p = mine ? { x: me.x + Math.cos(me.face) * 20, y: me.y + Math.sin(me.face) * 20 } : G.memory.puck || G.puck; want = C.dist(me, p) > 1 ? C.ang(me, p) : me.look; }
    const turn = C.wrap(want - me.look), max = 11 * dt; me.look = C.wrap(me.look + C.clamp(turn, -max, max));
    if (m < 0.05) me.cmd.face = me.look; else delete me.cmd.face;

    if (wantCall) { if (mine) me.cmd.act = { type: 'shoot' }; else G.callT = G.t; wantCall = false; }
    // A tap just before the puck arrives is kept for a one-touch play.
    if (tap && T - tap.t > 0.4) tap = null;
    if (tap && mine) { me.cmd.act = aim(G, V.toWorld(tap.x, tap.y)); tap = null; }
    if (callBtn && callBtn.classList.contains('shoot') !== mine) { callBtn.classList.toggle('shoot', mine); callBtn.textContent = mine ? 'Shoot' : 'Call'; }
  };
  root.Input = I;
})(typeof window === 'undefined' ? globalThis : window);
