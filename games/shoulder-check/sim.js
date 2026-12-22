// Shoulder Check: turns real game clips into reps. No drawing here, so it can be tested on its own.
// Units are feet and seconds. The rink runs x -100..100, y -42.5..42.5. We always attack toward +x.
// Each clip holds real skater and puck positions, five a second, and up to four rated options (see analysis/).
(function (root) {
  const lerp = (a, b, k) => a + (b - a) * k, dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const ang = (a, b) => Math.atan2(b.y - a.y, b.x - a.x), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  const pol = (p, a, r) => ({ x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r });
  const STEP = 0.2, LEAD = 4.2, READY = 0.45; // sample gap, seconds of clip before the puck arrives, time to make a play

  function inside(p) { // keep a point inside the boards, rounded corners included
    let x = Math.max(-98.5, Math.min(98.5, p.x)), y = Math.max(-41, Math.min(41, p.y));
    const cx = 72, cy = 14.5, r = 26.5, ax = Math.abs(x) - cx, ay = Math.abs(y) - cy, d = Math.hypot(ax, ay);
    if (ax > 0 && ay > 0 && d > r) { x = Math.sign(x) * (cx + ax / d * r); y = Math.sign(y) * (cy + ay / d * r); }
    return { x, y };
  }
  // Smooth curve through the samples; after the clip ends, glide to a stop.
  function sample(tr, s) {
    const n = tr.length, u = s / STEP, last = n - 1;
    if (u >= last) { const a = tr[last], b = tr[last - 1], g = 0.5 * (1 - Math.exp(-(u - last) * STEP / 0.5)) / STEP; return inside({ x: a.x + (a.x - b.x) * g, y: a.y + (a.y - b.y) * g }); }
    const i = Math.max(0, Math.floor(u)), k = Math.max(0, u - i), q = j => tr[Math.max(0, Math.min(last, j))];
    const f = c => { const a = q(i - 1)[c], b = q(i)[c], d = q(i + 1)[c], e = q(i + 2)[c]; return b + k * (d - a + k * (2 * a - 5 * b + 4 * d - e + k * (3 * (b - d) + e - a))) / 2; };
    return inside({ x: f('x'), y: f('y') });
  }
  const pos = (rep, a, t) => sample(a.track, t + LEAD - rep.T);
  function motion(rep, a, t) { const p = pos(rep, a, t - 0.1), q = pos(rep, a, t + 0.1); return { speed: dist(p, q) / 0.2, dir: ang(p, q) }; }
  function puck(rep, t) {
    const m = pos(rep, rep.me, t), stick = pol(m, rep.body, 3.4);
    if (t >= rep.T) return stick;
    const p = sample(rep.track, t + LEAD - rep.T), k = Math.max(0, 1 - (rep.T - t) / 0.4); // settle onto the stick
    return { x: lerp(p.x, stick.x, k), y: lerp(p.y, stick.y, k) };
  }

  const SITUATIONS = {
    retrieval: { name: 'Puck retrieval', role: 'Defense', line: 'You’re first to a loose puck deep in your own end.' },
    wall: { name: 'On the wall', role: 'Wing', line: 'A pass is coming to you along the boards in your own end.' },
    middle: { name: 'In the middle', role: 'Center', line: 'A pass is coming to you in the middle of your own end.' },
    regroup: { name: 'Neutral zone', role: 'Center', line: 'A pass is coming to you between the blue lines.' }
  };
  function timing(level) { const k = (level - 1) / 9; return { T: lerp(LEAD, 2.4, k), window: lerp(2.6, 1.1, k) }; }

  let clips = [];
  const margin = c => { const v = c.opts.map(o => o.v).sort((a, b) => b - a); return v[0] - v[1]; };
  function load(list) {
    clips = list.map((c, i) => ({ ...c, id: i }));
    clips = clips.filter(c => { // drop plays you could read without ever turning your head
      const r = build(c, 1, 1), g = []; for (let t = 0; t < r.T; t += 0.05) g.push({ t, a: ang(pos(r, r.me, t), puck(r, t)) });
      return !review(r, g, 1.25).rightArea;
    });
  }

  function build(c, level, flip) {
    const tm = timing(level), un = a => { const r = []; for (let i = 0; i < a.length; i += 2) r.push({ x: a[i] / 10, y: a[i + 1] / 10 * flip }); return r; };
    const rep = { key: c.s, clip: c.id, level, flip, T: tm.T, window: tm.window, loose: c.passer == null, me: { id: 'me', track: un(c.me) }, track: un(c.puck) };
    rep.me.at = pos(rep, rep.me, rep.T);
    let k = 0; const tags = 'ABCD';
    rep.mates = c.mates.map((m, i) => ({ id: i === c.passer ? 'P' : tags[k++], role: c.roles[i], track: un(m) }));
    const foes = c.foes.map((f, i) => ({ i, track: un(f) })), near = f => dist(pos(rep, f, rep.T + 0.4), pos(rep, rep.me, rep.T + 0.4));
    foes.sort((a, b) => near(a) - near(b)).forEach((f, i) => { f.id = 'F' + (i + 1); }); rep.foes = foes; // 1 is the nearest pressure
    const swap = s => flip > 0 ? s : s.replace(/left|right/i, w => ({ left: 'right', Left: 'Right', right: 'left', Right: 'Left' })[w]);
    rep.options = c.opts.map(o => ({ id: o.k === 'pass' ? rep.mates[o.m].id : o.k, kind: o.k, mate: o.k === 'pass' ? rep.mates[o.m].id : null, label: swap(o.label), to: { x: o.to[0], y: o.to[1] * flip }, p: o.p, value: o.v, who: foes.find(f => f.i === o.w).id }));
    const top = Math.max(...rep.options.map(o => o.value));
    for (const o of rep.options) { const cost = top - o.value; o.grade = cost < 0.001 ? 'best' : (o.kind !== 'chip' && o.p < 0.5) || cost > 1.3 ? 'bad' : cost <= 0.45 ? 'good' : 'ok'; }
    rep.best = rep.options.find(o => o.grade === 'best').id;
    if (c.real !== -1) { const o = rep.options.find(o => typeof c.real === 'number' ? o.id === rep.mates[c.real].id : o.id === c.real); if (o) rep.real = { label: o.label, kind: o.kind, id: o.id, worked: c.worked }; }
    // Which way the player is facing: toward the incoming puck, then toward the play.
    const seg = sample(rep.track, LEAD - 0.5); rep.body = dist(seg, rep.me.at) > 2 ? ang(rep.me.at, seg) : 0;
    let sx = 0.6, sy = 0; for (const o of rep.options) { const a = ang(rep.me.at, o.to); sx += Math.cos(a); sy += Math.sin(a); } rep.out = Math.atan2(sy, sx);
    rep.release = 0; if (!rep.loose) { const P = rep.mates[c.passer]; for (let t = 0; t < rep.T; t += 0.05) if (dist(pos(rep, P, t), sample(rep.track, t + LEAD - rep.T)) < 6) rep.release = t; }
    rep.options.sort((a, b) => wrap(ang(rep.me.at, a.to) - rep.out) - wrap(ang(rep.me.at, b.to) - rep.out));
    return rep;
  }
  // Name the best play and the cue to look for. Cues come from the shared playbook (play-knowledge/playbook.js), which lists its sources.
  function concept(rep) {
    const o = rep.options.find(o => o.id === rep.best), me = rep.me.at, own = me.x < -25, up = o.to.x - me.x, mid = /iddle/.test(o.label), wide = !mid && Math.abs(o.to.y) > 20, inside = mid && Math.abs(o.to.y) <= 20, same = Math.sign(o.to.y) === Math.sign(me.y), m = rep.mates.find(m => m.id === o.mate);
    if (o.kind === 'chip') return own ? ['Clear it', 'When every lane is taken, getting it out beats losing it in front of your net.'] : ['Dump it in', 'If they are standing up at the line and no one is open, put it behind them.'];
    if (o.kind === 'skate') return !own ? ['Carry it', 'Check how far off their nearest defender is. Room in front of you means keep it.'] : me.x < -80 ? ['Wheel it', 'Only skate it from here with a step on the first forechecker. Beating him makes the next one choose.'] : ['Skate it out', 'With a step on the first checker, use your feet and make the next one choose.'];
    if (m.role === 'D' && up < 15) return own ? ['D-to-D', 'Draw the first forechecker to your side, then move it across. The puck gets there faster than they can.'] : ['Regroup', 'Going back makes their whole group slide over. Look for who gets left behind.'];
    if (up < -10) return ['Back it up', 'If everything ahead is covered, a safe pass back resets the play.'];
    if (own && up > 60) return ['Stretch pass', 'When their forwards are deep and their defense has stepped up, look long.'];
    if (!wide && !inside) return ['Quick up', 'Look for the teammate ahead of you with space, and move it before the pressure arrives.'];
    if (own && inside) return Math.abs(me.y) >= 27 ? ['Bump it inside', 'Pressure on the wall pulls them out of the middle. Look inside for the closest teammate.'] : ['Up the middle', 'Check the space between their deep forecheckers and the blue line. If no one sits there, the middle is open.'];
    if (own && same) return ['Up the wall', 'When they take the middle or chase behind the net, the near wall opens.'];
    if (own) return ['Change sides', 'When they load up on your side, the far side has the room.'];
    return wide ? ['Quick up, wide', 'If their middle forward sits in, the winger along the boards is the play.'] : ['Quick up the middle', 'Watch the second layer, not the first checker. When it slides to the wall, the middle opens.'];
  }
  // Pick a clip not seen lately. Early levels lean to clear-cut plays, later ones to closer calls.
  function make(key, level, rnd = Math.random, seen = []) {
    const all = clips.filter(c => c.s === key).sort((a, b) => margin(b) - margin(a)), n = Math.ceil(all.length * 0.6), from = Math.round((all.length - n) * (level - 1) / 9);
    const band = all.slice(from, from + n), fresh = band.filter(c => !seen.includes(c.id)), pool = fresh.length ? fresh : band;
    return build(pool[Math.floor(rnd() * pool.length)], level, rnd() < 0.5 ? -1 : 1);
  }

  // gaze: [{t, a}] head direction over time. What did they actually see before the puck came?
  function review(rep, gaze, hfov) {
    const seen = {}, half = hfov / 2 * 0.9; let run = 0, looks = 0, prev = 0;
    const best = rep.options.find(o => o.id === rep.best);
    for (const g of gaze) {
      if (g.t > rep.T) break;
      const dt = Math.min(0.1, Math.max(0, g.t - prev)); prev = g.t;
      const me = pos(rep, rep.me, g.t), sees = p => Math.abs(wrap(ang(me, p) - g.a)) < half;
      for (const a of [...rep.mates, ...rep.foes]) if (sees(pos(rep, a, g.t))) seen[a.id] = (seen[a.id] || 0) + dt;
      if (!best.mate && sees(best.to)) seen.space = (seen.space || 0) + dt;
      if (Math.abs(wrap(ang(me, puck(rep, g.t)) - g.a)) > 0.7) { const b = run; run += dt; if (b < 0.12 && run >= 0.12) looks++; } else run = 0;
    }
    const saw = id => (seen[id] || 0) >= 0.12, target = best.mate || 'space';
    return { looks, looked: looks > 0, sawPressure: saw('F1'), sawBest: saw(target), rightArea: saw('F1') && saw(target) };
  }

  root.Sim = { SITUATIONS, concept, load, make, build, pos, motion, puck, review, timing, inside, dist, ang, wrap, pol, lerp, READY, get clips() { return clips; } };
})(typeof window === 'undefined' ? globalThis : window);
