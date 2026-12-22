// Off the Puck: screens, loop, replay review, sound
(function () {
  const C = Core, $ = id => document.getElementById(id), DT = 1 / 60, SHIFTS = window.HS?.reps || 10, calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const view = $('view'), board = $('board');
  const ROLE = { C: 'center', LW: 'left wing', RW: 'right wing', LD: 'left defense', RD: 'right defense' };
  const MODE = { open: 'Get open', cover: 'Cover', puck: 'Your puck', loose: 'Loose puck' };
  const END = { goal: 'Your team scored.', goalAgainst: 'They scored.', freeze: 'Whistle: the goalie froze it.', offside: 'Offside: you beat the puck over the blue line.', time: 'Shift over.' };
  const HOW = {
    touch: [['Skate', 'Drag anywhere with one thumb'], ['Look', 'Tap where you want to look; your eyes go back to the puck by themselves'], ['Pass, shoot', 'When you have the puck, tap a teammate or the net'], ['Call', 'Tap Call when you are open']],
    desk: [['Move', 'WASD or arrow keys'], ['Look', 'Move the mouse; leave it still to watch the puck'], ['Call', 'Space when you are open'], ['Pass, shoot', 'With the puck, click a teammate or the net']]
  };
  const save = Object.assign({ level: 1, role: 'All', mute: false, auto: true, side: false, full: false, taps: false, past: [] }, (() => { try { return JSON.parse(localStorage.getItem('off-the-puck')) || {}; } catch (_) { return {}; } })());
  const store = () => { try { localStorage.setItem('off-the-puck', JSON.stringify(save)); } catch (_) {} };
  const S = { screen: 'home', G: null, tr: null, live: null, result: null, items: [], n: 0, done: [], recent: [], count: 0, after: 0, ev: 0, save };
  window.OTP = { get state() { return S; } };

  /* ---- sound ---- */
  let ac = null, noise = null;
  function wake() { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); } catch (_) {} }
  function hit(f, len, vol, hiss = 0.5, type = 'triangle', delay = 0) {
    if (!ac || save.mute || ac.state !== 'running') return; const t = ac.currentTime + delay;
    const g = ac.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + len); g.connect(ac.destination);
    const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 0.6, t + len); o.connect(g); o.start(t); o.stop(t + len);
    if (hiss) {
      if (!noise) { noise = ac.createBuffer(1, ac.sampleRate / 4, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
      const n = ac.createBufferSource(), h = ac.createGain(), b = ac.createBiquadFilter(); n.buffer = noise; b.type = 'bandpass'; b.frequency.value = f * 5; h.gain.setValueAtTime(vol * hiss, t); h.gain.exponentialRampToValueAtTime(0.0008, t + Math.min(len, 0.06)); n.connect(b); b.connect(h); h.connect(ac.destination); n.start(t); n.stop(t + 0.1);
    }
  }
  const SND = { pass: () => hit(320, .07, .22), catch: () => hit(190, .08, .24), intercept: () => hit(150, .1, .24), pickup: () => hit(230, .05, .14), steal: () => hit(140, .1, .22), shot: () => hit(420, .12, .4, 1),
    save: () => hit(95, .16, .4), block: () => hit(110, .12, .35), bounce: () => hit(80, .1, .18), rebound: () => hit(120, .08, .2),
    goal: e => e.team === 0 ? [220, 277, 330].forEach(f => hit(f, 1, .1, 0, 'sawtooth')) : hit(110, .7, .14, 0, 'sawtooth'), offside: whistle, over: e => (e.kind || S.G.over && S.G.over.type) === 'goal' || whistle() };
  let lastWhistle = 0;
  function whistle() { if (performance.now() - lastWhistle < 800) return; lastWhistle = performance.now(); hit(2300, .3, .07, 0, 'square'); hit(2380, .3, .06, 0, 'square', .02); }
  let callT = -9;
  function sounds(G) { for (; S.ev < G.events.length; S.ev++) { const e = G.events[S.ev]; SND[e.type] && SND[e.type](e); } if (G.callT !== callT) { callT = G.callT; if (callT >= 0) { hit(520, .05, .16); hit(520, .05, .16, .5, 'triangle', .11); } } }

  /* ---- screens ---- */
  function show(name) {
    S.screen = name; const live = ['intro', 'count', 'play'].includes(name);
    $('home').hidden = name !== 'home'; $('review').hidden = name !== 'review'; $('done').hidden = name !== 'done'; $('pause').hidden = name !== 'pause';
    $('hud').hidden = !live; $('intro').hidden = name !== 'intro'; $('ready').hidden = name !== 'count'; $('cue').hidden = true;
    view.hidden = !(live || name === 'home'); Input.enable(name === 'count' || name === 'play'); device(); layout();
    const f = { review: 'next', done: 'more', pause: 'resume', intro: 'gotit', count: S.wait ? 'drop' : null }[name]; if (f) $(f).focus({ preventScroll: true }); else if (document.activeElement) document.activeElement.blur();
  }
  function device() {
    const t = Input.touch, html = HOW[t ? 'touch' : 'desk'].map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('');
    document.querySelectorAll('.how').forEach(e => e.innerHTML = html); $('call').hidden = !(t && S.screen === 'play');
  }
  // The live canvas takes the space the controls leave free, so nothing important sits under them.
  function shape() { // which layout: upright, or horizontal by the phone's own rotation or the button
    const up = innerHeight > innerWidth, small = Math.min(innerWidth, innerHeight) <= 760, side = Input.side = !!(save.side && up && small && Input.touch);
    const w = side ? innerHeight : innerWidth, h = side ? innerWidth : innerHeight, c = document.documentElement.classList;
    c.toggle('side', side); c.toggle('tall', w <= 760 && h > w); c.toggle('wide', w >= h); c.toggle('short', h <= 480);
    document.querySelectorAll('.turn').forEach(b => { b.hidden = !(Input.touch && up && small); b.textContent = side ? 'Go upright' : 'Go horizontal'; });
    return { w, h };
  }
  function layout() {
    let { w, h } = shape(); if (view.hidden) return; let l = 0, t = 0;
    if (S.screen === 'home') { const p = $('panel'); if (p.offsetWidth > w * 0.9) h = Math.max(120, p.offsetTop); else { l = p.offsetWidth; w -= l; } }
    else { t = $('hud').offsetHeight; h -= t; $('cue').style.top = t + 12 + 'px'; }
    Object.assign(view.style, { left: l + 'px', top: t + 'px', width: w + 'px', height: h + 'px' }); Render.resize();
  }
  function home() {
    S.items = []; S.G = null; $('p-' + save.role.toLowerCase()).checked = true; labels(); const last = save.past[save.past.length - 1];
    $('past').textContent = last ? `Last session: ${last.avg} average over ${last.scores.length} ${last.scores.length === 1 ? 'shift' : 'shifts'}.` : 'Ten short shifts, with a replay after each one.';
    attract(); show('home');
  }
  function labels() { const word = save.level < 4 ? 'Easy' : save.level < 7 ? 'Medium' : save.level < 9 ? 'Hard' : 'Expert';
    document.querySelectorAll('.lvl').forEach(e => { e.innerHTML = `${word}<small>Level ${save.level} of 10</small>`; });
    document.querySelectorAll('.down').forEach(b => b.disabled = save.level <= 1); document.querySelectorAll('.up').forEach(b => b.disabled = save.level >= 10);
    document.querySelectorAll('.auto input').forEach(e => e.checked = save.auto); document.querySelectorAll('.snd').forEach(b => b.textContent = save.mute ? 'Sound off' : 'Sound on'); }
  const seed = () => Math.random() * 1e9 | 0;
  function attract() { const it = Plays.session({ role: save.role, level: 3, n: 2, seed: seed() })[0]; S.G = Plays.make({ ...it, level: 3 }); S.held = 0; }
  // On the home screen the AI skates my player too.
  function demo(G) {
    const me = G.me, q = AI.target(G, me), d = C.dist(me, q), k = Math.min(1, d / 8) / (d || 1), p = G.memory.puck || G.puck;
    me.cmd.mx = (q.x - me.x) * k; me.cmd.my = (q.y - me.y) * k; me.look += C.clamp(C.wrap(C.ang(me, p) - me.look), -.15, .15);
    if (G.puck.owner !== me.id) S.held = 0; else if ((S.held += DT) > 0.7) {
      const o = C.mates(G, me).map(o => [C.openness(G, o).value, o]).sort((a, b) => b[0] - a[0])[0][1], n = C.netFor(0);
      me.cmd.act = C.dist(me, n) < 38 ? { type: 'shoot' } : { type: 'pass', x: o.x + o.vx * .4, y: o.y + o.vy * .4, to: o.id }; S.held = 0;
    }
  }

  /* ---- full screen: needs a tap each visit, so Start asks again if it was on last time ---- */
  const doc = document, page = doc.documentElement, isFull = () => !!(doc.fullscreenElement || doc.webkitFullscreenElement);
  const canFull = !!((doc.fullscreenEnabled || doc.webkitFullscreenEnabled) && (page.requestFullscreen || page.webkitRequestFullscreen));
  const refused = v => doc.querySelectorAll('.fullno').forEach(e => e.hidden = !v);
  function setFull(on, quiet) {
    if (on === isFull()) return; refused(false);
    try {
      const p = on ? page.requestFullscreen ? page.requestFullscreen({ navigationUI: 'hide' }) : page.webkitRequestFullscreen() : doc.exitFullscreen ? doc.exitFullscreen() : doc.webkitExitFullscreen();
      if (p && p.catch) p.catch(() => { if (!quiet) refused(true); });
    } catch (_) { if (!quiet) refused(true); }
  }
  function fullChanged() { const f = isFull(); if (f !== save.full) { save.full = f; store(); } doc.querySelectorAll('.full').forEach(b => { b.hidden = !canFull; b.textContent = f ? 'Exit full screen' : 'Full screen'; }); layout(); }

  /* ---- a session ---- */
  function begin() { wake(); if (save.full && canFull) setFull(true, true); S.items = Plays.session({ role: save.role, level: save.level, n: SHIFTS, seed: seed() }); S.n = 0; S.done = []; S.recent = []; shift(); }
  // again: the same shift from the same start. It gets a review, but only the first try counts.
  function shift(again = false) {
    S.again = again; if (!again) S.level = save.level;
    const it = S.items[S.n], G = S.G = Plays.make({ ...it, level: S.level }); S.tr = Read.start(G); S.result = null; S.live = null; S.ev = 0; callT = G.callT; S.count = 3; S.wait = true; $('drop').hidden = false; $('tick').hidden = true; S.after = 0; acc = 0;
    $('who').textContent = 'You are the ' + ROLE[G.me.role]; $('line').textContent = G.line; $('goal').textContent = G.goal; $('tick').textContent = 3; $('count').textContent = again ? 'Another try' : `Shift ${S.n + 1}/${S.items.length}`;
    hud(); show(save.taps || !Input.touch && save.seen ? 'count' : 'intro');
  }
  let hudT = 0;
  function hud() {
    const G = S.G, L = S.live, left = Math.max(0, Math.ceil(G.limit - G.t)); $('clock').textContent = '0:' + String(left).padStart(2, '0');
    const v = L ? L.value : 0, i = $('meter').firstChild; i.style.transform = `scaleX(${v})`; i.className = v >= .6 ? 'hi' : v < .3 ? 'lo' : '';
    $('mode').textContent = L ? MODE[L.mode] || '' : 'Get set'; $('tip').textContent = L ? L.tip || '' : 'Take a look around';
  }
  let from = 'count';
  function pause() { if (S.screen === 'pause') return resume(); if (S.screen !== 'count' && S.screen !== 'play' && S.screen !== 'intro') return; from = S.screen; show('pause'); }
  function resume() { acc = 0; show(from); if (S.after) cue(); }
  function cue() { $('cue').textContent = { goal: 'Goal', goalAgainst: 'Goal against', freeze: 'Whistle', offside: 'Offside', time: 'Time' }[S.G.over.type]; $('cue').hidden = false; }

  /* ---- review ---- */
  const rp = { t: 0, end: 0, play: true, hold: 0, m: null };
  function review() {
    const G = S.G, R = S.result = Read.finish(S.tr, G); if (!S.again) { S.done.push(R); if (G.t >= 5) S.recent.push(R.score); } // a play that ends at once says little about level
    if (!S.again && save.auto && S.recent.length >= 3) { const l = Plays.nextLevel(save.level, S.recent); if (l !== save.level) { S.levelNote = l > save.level ? `Moving up to level ${l}.` : `Dropping to level ${l}.`; save.level = l; S.recent = []; store(); labels(); } else S.levelNote = ''; } else S.levelNote = '';
    $('score').textContent = Math.round(R.score); $('headline').textContent = R.headline; $('ended').textContent = S.again ? `First try: ${Math.round(S.done[S.done.length - 1].score)}. Only that one counts.` : `${END[G.over.type] || ''} ${S.levelNote}`;
    const ms = R.moments; $('tabs').replaceChildren(...ms.map((m, i) => { const b = document.createElement('button'); b.id = 'm' + i; b.className = m.good ? 'good' : 'bad'; b.textContent = '0:' + String(Math.floor(m.t)).padStart(2, '0'); b.setAttribute('aria-label', `${m.good ? 'Good play' : 'Work on this'} at ${Math.round(m.t)} seconds: ${m.title}`); b.onclick = () => pick(m); return b; }));
    $('parts').innerHTML = R.parts.map(bar).join(''); $('looks').hidden = R.parts.some(p => p.key === 'scan'); $('looks').textContent = `You looked away from the puck ${R.looks.count} ${R.looks.count === 1 ? 'time' : 'times'}.`;
    $('next').textContent = S.n + 1 < S.items.length ? 'Next shift' : 'See your session';
    rp.end = R.frames.length ? R.frames[R.frames.length - 1].t : 0; show('review'); $('words').scrollTop = 0;
    pick(ms.find(m => !m.good && m.spot) || ms.find(m => !m.good) || ms[0] || null);
  }
  const esc = s => String(s == null ? '' : s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const bar = p => `<div class="bar"><span>${esc(p.name)}</span><i><i style="width:${Math.round(p.value)}%"></i></i><b class="num">${Math.round(p.value)}</b>${p.note ? `<small>${esc(p.note)}</small>` : ''}</div>`;
  function pick(m) {
    rp.m = m; rp.hold = 0; rp.held = rp.free = false; rp.t = m ? Math.max(0, calm ? m.t : m.t - 2) : 0; playing(!calm);
    S.result.moments.forEach((x, i) => $('m' + i).setAttribute('aria-pressed', x === m)); $('mtitle').textContent = m ? m.title : ''; $('mtext').textContent = m ? m.text : ''; $('mwhy').innerHTML = (m && m.why || []).map(r => `<dt>${esc(r.label)}</dt><dd>${esc(r.text)}</dd>`).join(''); drawReplay();
  }
  function playing(v) { rp.play = v; $('play').textContent = v ? 'Pause' : 'Play'; }
  function tickReplay(dt) {
    if (rp.play) {
      if (rp.hold > 0) rp.hold -= dt;
      else {
        rp.t += dt; const m = rp.m;
        if (m && !rp.held && rp.t >= m.t) { rp.t = Math.min(m.t, rp.end); rp.held = true; rp.hold = 1.6; } // stop on the moment, then carry on and loop
        else if (rp.t >= Math.min(rp.end, m && !rp.free ? m.t + 2 : rp.end)) { if (rp.free) { rp.t = rp.end; playing(false); } else { rp.t = m ? Math.max(0, m.t - 2) : 0; rp.held = false; } }
      }
    }
    drawReplay();
  }
  function drawReplay() { if (document.activeElement !== $('scrub') || rp.play) $('scrub').value = rp.end ? rp.t / rp.end * 1000 : 0; Render.replay(board, S.result, rp.t, { moment: rp.m }); }
  function next() { wake(); if (++S.n < S.items.length) shift(); else summary(); }

  function summary() {
    if (!S.done.length) return home();
    const sc = S.done.map(r => Math.round(r.score)), avg = Math.round(sc.reduce((a, b) => a + b, 0) / sc.length), last = save.past[save.past.length - 1], parts = {};
    for (const r of S.done) for (const p of r.parts) { const q = parts[p.key] = parts[p.key] || { name: p.name, sum: 0, n: 0 }; q.sum += p.value; q.n++; }
    const list = Object.values(parts).map(p => ({ name: p.name, value: p.sum / p.n })).sort((a, b) => a.value - b.value), looks = S.done.reduce((a, r) => a + r.looks.perMin, 0) / S.done.length;
    $('nums').innerHTML = `<div><b class="num">${avg}</b>average score</div><div><b class="num">${Math.round(looks)}</b>looks a minute</div><div><b class="num">${save.level}</b>level now</div>`;
    $('trend').innerHTML = sc.map(v => `<div>${v}<i style="height:${v * .8}%"></i></div>`).join(''); $('avgs').innerHTML = list.map(bar).join('');
    const d = last ? avg - last.avg : 0; $('advice').textContent = `${last ? d > 0 ? `Up ${d} from last session. ` : d < 0 ? `Down ${-d} from last session. ` : 'Same as last session. ' : ''}${list[0] ? `Work on this next: ${list[0].name.toLowerCase()}.` : ''}`;
    save.past.push({ at: Date.now(), avg, level: save.level, scores: sc }); save.past = save.past.slice(-30); store(); show('done');
  }

  /* ---- loop ---- */
  let acc = 0, prev = 0;
  function step(G, mine) { if (mine) Input.apply(G, DT); else demo(G); AI.think(G, DT); Engine.step(G, DT); C.updateVision(G); }
  function frame(now) {
    requestAnimationFrame(frame); const dt = Math.min(0.1, (now - prev) / 1000 || 0); prev = now; const G = S.G;
    if (S.screen === 'home') {
      if (!calm) { acc += dt; while (acc >= DT) { acc -= DT; step(G, false); if (G.over) { if ((S.over = (S.over || 0) + DT) > 1.2) { S.over = 0; attract(); break; } } } }
      Render.draw(S.G, { live: null, alpha: 1, fx: true });
    } else if (S.screen === 'intro') Render.draw(G, { live: null, alpha: 1, fx: true });
    else if (S.screen === 'count') {
      const a = Math.ceil(S.count); if (!S.wait) S.count -= dt / 0.7; const b = Math.ceil(S.count); if (a !== b && b > 0) { $('tick').textContent = b; hit(300, .05, .12, 0); }
      Input.apply(G, dt); G.me.cmd.act = null; G.callT = -9; C.updateVision(G); Render.draw(G, { live: null, alpha: 1, fx: true }); // look around before the drop
      if (S.count <= 0) { acc = 0; S.screen = 'play'; $('ready').hidden = true; device(); hit(500, .12, .16, 0); }
    } else if (S.screen === 'play') {
      acc += dt;
      while (acc >= DT) { acc -= DT; if (G.over) { S.after += DT; continue; } step(G, true); Read.tick(S.tr, G, DT); S.live = S.tr.live; if (G.over) { S.after = DT; cue(); } }
      sounds(G); if (now - hudT > 80) { hudT = now; hud(); }
      Render.draw(G, { live: S.live, alpha: acc / DT, hint: null, fx: true }); if (S.after > 1.1) review();
    } else if (S.screen === 'review') tickReplay(dt);
  }

  /* ---- wiring ---- */
  Render.init(view); Input.init(view, { onPause: pause, onDevice: device });
  $('start').onclick = begin; $('next').onclick = next; $('retry').onclick = () => { wake(); shift(true); }; $('more').onclick = home; $('stop').onclick = pause; $('resume').onclick = resume;
  $('quit').onclick = () => S.done.length ? summary() : home();
  $('gotit').onclick = () => { wake(); save.seen = true; if (Input.touch) save.taps = true; store(); show('count'); };
  $('drop').onclick = () => { wake(); S.wait = false; $('drop').hidden = true; $('tick').hidden = false; $('drop').blur(); hit(300, .05, .12, 0); };
  // A change counts at once, even mid-shift, and restarts the run of scores that moves the level.
  const lv = d => () => { save.level = C.clamp(save.level + d, 1, 10); S.recent = []; S.level = save.level; if (S.G && S.screen === 'pause') S.G.level = save.level; store(); labels(); };
  document.querySelectorAll('.down').forEach(b => b.onclick = lv(-1)); document.querySelectorAll('.up').forEach(b => b.onclick = lv(1));
  document.querySelectorAll('.auto input').forEach(e => e.onchange = () => { save.auto = e.checked; S.recent = []; store(); labels(); });
  $('posn').onchange = e => { save.role = e.target.value; store(); attract(); };
  document.querySelectorAll('.snd').forEach(b => b.onclick = () => { save.mute = !save.mute; store(); labels(); wake(); hit(300, .06, .2); });
  doc.querySelectorAll('.full').forEach(b => { b.hidden = !canFull; b.onclick = () => setFull(!isFull()); });
  for (const e of ['fullscreenchange', 'webkitfullscreenchange']) doc.addEventListener(e, fullChanged);
  document.querySelectorAll('.turn').forEach(b => b.onclick = () => { save.side = !save.side; store(); Input.reset(); layout(); });
  $('play').onclick = () => { if (!rp.play && rp.t >= rp.end) { rp.t = 0; rp.held = false; } playing(!rp.play); };
  $('scrub').oninput = e => { playing(false); rp.free = true; rp.held = true; rp.hold = 0; rp.t = e.target.value / 1000 * rp.end; };
  document.addEventListener('visibilitychange', () => { if (document.hidden && S.screen !== 'pause') pause(); });
  addEventListener('resize', layout); new ResizeObserver(() => S.screen === 'home' && layout()).observe($('panel'));
  if (document.fonts) document.fonts.ready.then(layout);
  home(); requestAnimationFrame(frame);
})();
