// Blackout engine: pure round building, playback and grading. See CONTRACT.md.
(function (root) {
  'use strict';

  const TEAM = { us: 'us', them: 'them' };
  const NAMES = { LW: 'left winger', C: 'center', RW: 'right winger', LD: 'left defenseman', RD: 'right defenseman' };
  const SWAP = { LW: 'RW', RW: 'LW', LD: 'RD', RD: 'LD', C: 'C' };

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const sat = v => clamp(v, 0, 1);
  const smooth = v => { v = sat(v); return v * v * (3 - 2 * v); };
  const dist = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
  const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
  const cap = s => s[0].toUpperCase() + s.slice(1);
  const labelOf = id => id.replace(/^x/, '');
  const teamOf = id => (id[0] === 'x' ? 'them' : 'us');
  const flipId = (id, flip) => (!id || flip > 0 ? id : (id[0] === 'x' ? 'x' : '') + SWAP[labelOf(id)]);
  const nameOf = id => (teamOf(id) === 'us' ? 'your ' : 'their ') + NAMES[labelOf(id)];

  // Keep a point inside the rounded boards, m feet off the wall.
  function inRink(p, m) {
    let x = clamp(p.x, -100 + m, 100 - m), y = clamp(p.y, -42.5 + m, 42.5 - m);
    const cx = Math.abs(x) - 72, cy = Math.abs(y) - 14.5;
    if (cx > 0 && cy > 0) {
      const d = Math.hypot(cx, cy), r = 28 - m;
      if (d > r) {
        x = Math.sign(x) * (72 + cx * r / d);
        y = Math.sign(y) * (14.5 + cy * r / d);
      }
    }
    return { x, y };
  }

  // ---- Tracks: cubic Hermite with limited tangents, so it never overshoots a waypoint ----
  function slopes(pts, k) {
    const n = pts.length, d = [], m = [];
    for (let i = 0; i < n - 1; i++) d.push((pts[i + 1][k] - pts[i][k]) / ((pts[i + 1][0] - pts[i][0]) || 1e-6));
    for (let i = 0; i < n; i++) {
      if (n === 1) { m.push(0); continue; }
      if (i === 0) { m.push(d[0]); continue; }
      if (i === n - 1) { m.push(d[n - 2]); continue; }
      const a = d[i - 1], b = d[i];
      if (a * b <= 0) { m.push(0); continue; }
      const h0 = pts[i][0] - pts[i - 1][0], h1 = pts[i + 1][0] - pts[i][0];
      const s = (a * h1 + b * h0) / (h0 + h1);
      m.push(Math.sign(s) * Math.min(Math.abs(s), 3 * Math.min(Math.abs(a), Math.abs(b))));
    }
    return m;
  }

  function evalTrack(tr, t) {
    const p = tr.pts, n = p.length;
    if (t <= p[0][0]) return { x: p[0][1], y: p[0][2] };
    if (t >= p[n - 1][0]) return { x: p[n - 1][1], y: p[n - 1][2] };
    let i = 0;
    while (t > p[i + 1][0]) i++;
    const h = p[i + 1][0] - p[i][0], u = (t - p[i][0]) / h, u2 = u * u, u3 = u2 * u;
    const f = (k, m) => (2 * u3 - 3 * u2 + 1) * p[i][k] + (u3 - 2 * u2 + u) * h * m[i] +
      (3 * u2 - 2 * u3) * p[i + 1][k] + (u3 - u2) * h * m[i + 1];
    return { x: f(1, tr.mx), y: f(2, tr.my) };
  }

  const cache = new WeakMap();
  function tracksOf(play) {
    let tr = cache.get(play);
    if (!tr) {
      tr = {};
      for (const p of play.us.concat(play.them)) tr[p.id] = { pts: p.pts, mx: slopes(p.pts, 1), my: slopes(p.pts, 2) };
      cache.set(play, tr);
    }
    return tr;
  }

  // ---- Playback. `id` is always the id shown on screen (after any mirroring) ----
  function posAt(round, id, t) {
    const p = evalTrack(tracksOf(round.play)[flipId(id, round.flip)], t), o = round.offs[id];
    return inRink({
      x: p.x + o.x + o.amp * Math.cos(o.ph + o.w * t),
      y: p.y * round.flip + o.y + o.amp * Math.sin(o.ph + o.w * t)
    }, 2);
  }

  // Heading from velocity, easing to `rest` as the player slows to a stop.
  function headingAt(round, id, t, rest) {
    const T = round.play.T, a = clamp(t - 0.08, 0, T - 0.01), b = clamp(t + 0.08, 0.01, T);
    const p = posAt(round, id, a), q = posAt(round, id, b);
    const vx = (q.x - p.x) / (b - a), vy = (q.y - p.y) / (b - a);
    const k = smooth((Math.hypot(vx, vy) - 1.5) / 3);
    const va = Math.atan2(vy, vx), d = Math.atan2(Math.sin(va - rest), Math.cos(va - rest));
    return rest + d * k;
  }

  const attackDir = id => (teamOf(id) === 'us' ? 0 : Math.PI);

  function heldPuck(round, id, t) {
    const p = posAt(round, id, t), a = headingAt(round, id, t, attackDir(id));
    return inRink({ x: p.x + 3 * Math.cos(a), y: p.y + 3 * Math.sin(a) }, 0.7);
  }

  function puckAt(round, t) {
    const ev = round.play.puck;
    let i = 0;
    while (i + 1 < ev.length && ev[i + 1].t <= t) i++;
    const by = flipId(ev[i].by, round.flip);
    if (by) return Object.assign(heldPuck(round, by, t), { by });
    const from = i > 0 && ev[i - 1].by ? heldPuck(round, flipId(ev[i - 1].by, round.flip), ev[i].t) : { x: 0, y: 0 };
    const nx = ev[i + 1];
    if (ev[i].x != null) { // chipped or loose: slides to its resting spot and waits there
      const to = { x: ev[i].x, y: ev[i].y * round.flip }, a = i > 0 ? from : to;
      const u = sat((t - ev[i].t) / Math.min(Math.max(dist(a, to) / 60, 0.1), nx ? nx.t - ev[i].t : 9));
      return { x: a.x + (to.x - a.x) * u, y: a.y + (to.y - a.y) * u, by: null };
    }
    if (!nx || !nx.by) return Object.assign(from, { by: null });
    const to = heldPuck(round, flipId(nx.by, round.flip), nx.t), u = sat((t - ev[i].t) / (nx.t - ev[i].t || 1e-6));
    return { x: from.x + (to.x - from.x) * u, y: from.y + (to.y - from.y) * u, by: null };
  }

  // Whoever has the puck, or had it last if it is in flight.
  function carrierAt(round, t) {
    let by = null;
    for (const e of round.play.puck) if (e.by && (e.t <= t || !by)) by = e.by;
    return flipId(by, round.flip);
  }

  function snapshot(round, t) {
    t = clamp(t, 0, round.play.T);
    const puck = puckAt(round, t);
    const side = list => list.map(p => {
      const id = flipId(p.id, round.flip), { x, y } = posAt(round, id, t);
      const rest = id === puck.by ? attackDir(id) : Math.atan2(puck.y - y, puck.x - x);
      return { id, label: labelOf(id), x, y, a: headingAt(round, id, t, rest) };
    });
    const goalies = [];
    for (const s of [-1, 1]) {
      const nx = 89 * s;
      if (round.play.goalies === false || nx < round.win[0] || nx > round.win[1]) continue;
      const a = Math.atan2(puck.y, puck.x - nx);
      const out = Math.max(1.5, 4 * Math.cos(a) * -s);
      const g = { x: nx - s * out, y: clamp(4 * Math.sin(a), -3, 3), team: s > 0 ? 'them' : 'us' };
      g.a = Math.atan2(puck.y - g.y, puck.x - g.x);
      goalies.push(g);
    }
    return { us: side(round.play.us), them: side(round.play.them), goalies, puck };
  }

  // ---- Openness ----
  function segDist(p, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const u = sat(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1e-6));
    return Math.hypot(p.x - a.x - u * dx, p.y - a.y - u * dy);
  }

  // Everyone the puck carrier could pass to, most open first.
  function openness(round, t) {
    const s = snapshot(round, t), carrier = carrierAt(round, t), att = round.play.side === 'attack';
    const mates = att ? s.us : s.them, foes = att ? s.them : s.us, net = { x: att ? 89 : -89, y: 0 };
    return mates.filter(p => p.id !== carrier).map(p => {
      const space = Math.min(...foes.map(f => dist(f, p)));
      const lane = Math.max(0, Math.min(...foes.map(f => segDist(f, s.puck, p))) - 2);
      const danger = sat(1 - (dist(p, net) - 15) / 65);
      const clear = sat(lane / 8);
      return { id: p.id, x: p.x, y: p.y, space, clear, v: sat(space / 24) * (0.45 + 0.55 * clear) * (0.82 + 0.18 * danger) };
    }).sort((a, b) => b.v - a.v);
  }

  // ---- Levels ----
  const COUNT = [2, 3, 4, 5, 6, 7, 8, 9, 9, 10];
  const WORDS = [
    'A long look. Remember 2 players.',
    'A long look. Remember 3 players.',
    'Track most of one team.',
    'A whole team, and where they will be next.',
    'Both teams: 6 players.',
    'Both teams: 7 players, shorter look.',
    'Both teams: 8 players.',
    'Everyone but the puck carrier.',
    'Everyone but the puck carrier, off a glance.',
    'All 10 skaters from a shoulder check.'
  ];
  const cleanLevel = l => clamp(Math.round(Number(l) || 1), 1, 10);

  function levelSpec(level) {
    const l = cleanLevel(level), k = (l - 1) / 9;
    return {
      glimpse: Math.round((2 - 1.4 * k) * 100) / 100,
      hold: Math.round((0.3 + 2.2 * k) * 100) / 100,
      count: COUNT[l - 1],
      modes: l < 4 ? ['place', 'open'] : ['place', 'open', 'ahead'],
      words: WORDS[l - 1]
    };
  }

  function nextLevel(level, recent) {
    level = cleanLevel(level);
    // Results that carry a level only count toward that level.
    const s = (recent || []).filter(r => r != null && (typeof r === 'number' || r.level == null || r.level === level))
      .map(r => (typeof r === 'number' ? r : r.score)).slice(-3);
    if (s.length < 3) return level;
    const m = mean(s);
    return cleanLevel(level + (m >= 75 ? 1 : m < 45 ? -1 : 0));
  }

  // ---- Building rounds ----
  function sample(play, level, mode, spec, rnd) {
    const offs = {}, flip = rnd() < 0.5 ? -1 : 1;
    for (const p of play.us.concat(play.them)) {
      const r = 2.1 * Math.sqrt(rnd()), a = rnd() * 2 * Math.PI;
      offs[flipId(p.id, flip)] = { x: r * Math.cos(a), y: r * Math.sin(a), amp: 0.9 * rnd(), ph: rnd() * 2 * Math.PI, w: 0.6 + 0.6 * rnd() };
    }
    const hi = play.cut[1], lo = Math.min(hi, Math.max(play.cut[0], spec.glimpse));
    const cut = lo + (hi - lo) * rnd();
    return {
      play, level, mode, flip, win: play.win.slice(),
      start: Math.max(0, cut - spec.glimpse), cut, askAt: mode === 'ahead' ? Math.min(play.T, cut + 1) : cut, end: play.T,
      hold: spec.hold, ask: [], count: { us: 0, them: 0 }, target: null, prompt: '', spec, offs
    };
  }

  // How many to place from the puck team and from the other team.
  function split(n, rnd) {
    if (n >= 10) return [5, 5];
    if (n === 9) return [4, 5];
    if (n === 5) return [0, 5];
    if (n < 5) return rnd() < 0.5 ? [n, 0] : [0, n];
    return [Math.floor(n / 2), Math.ceil(n / 2)];
  }

  // Fills round.ask; returns how clear the "closest to the puck" cutoff is, in feet.
  function chooseAsk(round, counts) {
    const s = snapshot(round, round.cut), carrier = carrierAt(round, round.cut), pt = teamOf(carrier);
    let gap = Infinity;
    round.ask = [];
    for (const team of ['us', 'them']) {
      const size = s[team].length, n = Math.min(size, team === pt ? counts[0] : counts[1]);
      const pool = s[team].filter(p => n === size || p.id !== carrier)
        .map(p => ({ id: p.id, d: dist(p, s.puck) })).sort((a, b) => a.d - b.d);
      if (n && n < pool.length) gap = Math.min(gap, pool[n].d - pool[n - 1].d);
      round.ask.push(...pool.slice(0, n).map(p => p.id));
      round.count[team] = n;
    }
    round.prompt = placePrompt(round, pt);
    return gap;
  }

  function placePrompt(round, puckTeam) {
    const { us, them } = round.count, near = ' closest to the puck';
    const size = { us: round.play.us.length, them: round.play.them.length }, total = size.us + size.them;
    const part = (team, n) => {
      const noun = team === 'us' ? 'teammates' : 'opponents', the = team === 'us' ? 'your ' : 'the ';
      if (n === size[team]) return 'all ' + n + ' ' + noun;
      if (n === size[team] - 1 && team === puckTeam) return the + n + ' ' + noun + ' without the puck';
      return the + n + ' ' + noun + near;
    };
    let who;
    if (us + them === total) who = 'all ' + total + ' skaters';
    else if (us + them === total - 1) who = 'everyone but the puck carrier';
    else {
      const parts = [];
      if (us) parts.push(part('us', us));
      if (them) parts.push(part('them', them));
      if (parts.length === 2 && parts.every(p => p.endsWith(near))) parts[0] = parts[0].slice(0, -near.length);
      who = parts.join(' and ');
    }
    return round.mode === 'ahead' ? 'Skate it forward 1 second. Place ' + who + '.' : 'Place ' + who + '.';
  }

  function make(level, opts) {
    opts = opts || {};
    level = cleanLevel(level);
    const rnd = opts.rnd || Math.random, spec = levelSpec(level), all = root.PLAYS || [];
    if (!all.length) throw new Error('Blackout: no plays loaded');
    const mode = opts.mode || spec.modes[Math.floor(rnd() * spec.modes.length)];
    const avoid = opts.avoid || [];
    let pool = opts.playId ? all.filter(p => p.id === opts.playId) : all.filter(p => !avoid.includes(p.id));
    if (!pool.length) pool = all.slice();
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }

    let best = null, bestGap = -1;
    if (mode === 'open') {
      // The library names the answer. Keep the variation that shows it most clearly.
      const play = pool.find(p => p.askOpen) || all.find(p => p.askOpen);
      bestGap = -Infinity;
      for (let i = 0; i < 12; i++) {
        const r = sample(play, level, mode, spec, rnd), o = openness(r, r.askAt);
        r.target = flipId(play.open.id, r.flip);
        r.prompt = play.side === 'attack' ? 'Tap your best passing option.' : 'Tap the most dangerous open opponent.';
        const gap = o.find(p => p.id === r.target).v - Math.max(...o.filter(p => p.id !== r.target).map(p => p.v));
        if (gap > bestGap) { best = r; bestGap = gap; }
        if (gap >= 0.15) break;
      }
      return best;
    }
    const counts = split(spec.count, rnd);
    for (let i = 0; i < 20; i++) {
      const r = sample(pool[0], level, mode, spec, rnd), gap = chooseAsk(r, counts);
      if (gap > bestGap) { best = r; bestGap = gap; }
      if (gap >= 3) break;
    }
    return best;
  }

  // ---- Grading ----
  const isPt = p => p && Number.isFinite(p.x) && Number.isFinite(p.y);
  const feet = d => Math.max(1, Math.round(d)) + ' ft';

  // Best pairing of guesses to truths; result[i] is a guess index or -1.
  function assign(truths, guesses) {
    const used = [], cur = [];
    let best = [], bestCost = Infinity;
    (function go(i, cost) {
      if (cost >= bestCost) return;
      if (i === truths.length) { bestCost = cost; best = cur.slice(); return; }
      for (let j = 0; j < guesses.length; j++) {
        if (used[j]) continue;
        used[j] = true; cur[i] = j;
        go(i + 1, cost + dist(truths[i], guesses[j]));
        used[j] = false;
      }
      cur[i] = -1;
      go(i + 1, cost + 1e4);
    })(0, 0);
    return best;
  }

  // Which way the real spot was from the guess, in rink words.
  function wayOff(round, m) {
    const net = round.play.side === 'attack' ? 89 : -89, whose = net > 0 ? 'their' : 'your';
    const dx = Math.abs(m.guess.x - net) - Math.abs(m.truth.x - net), dy = m.truth.y - m.guess.y;
    if (Math.abs(dx) > Math.abs(dy)) return (dx > 0 ? 'closer to ' : 'farther from ') + whose + ' net';
    if (m.truth.y * m.guess.y < 0 && Math.min(Math.abs(m.truth.y), Math.abs(m.guess.y)) > 4) return 'on the other side of the ice';
    return Math.abs(m.truth.y) > Math.abs(m.guess.y) ? 'wider' : 'closer to the middle';
  }

  function placeLine(round, marks) {
    const placed = marks.filter(m => m.guess), missed = marks.filter(m => !m.guess);
    if (!placed.length) return 'No answer that time. Start with the players nearest the puck and build out from there.';
    const worst = placed.reduce((a, b) => (b.ft > a.ft ? b : a)), bad = placed.filter(m => !m.ok);
    const tail = missed.length ? ' You left ' + (missed.length === 1 ? nameOf(missed[0].id) : missed.length + ' players') + ' off the ice.' : '';
    if (!bad.length) {
      if (tail) return 'What you placed was right.' + tail;
      return (round.mode === 'ahead' ? 'You read the next second well. ' : 'Clean picture. ') +
        (marks.length > 1 ? 'All ' + marks.length + ' were within ' + feet(worst.ft) + '.' : 'You were ' + feet(worst.ft) + ' off.');
    }
    const puck = snapshot(round, round.askAt).puck;
    const far = m => Math.abs(puck.y) > 6 && Math.abs(m.truth.y) > 6 && puck.y * m.truth.y < 0;
    if (tail) return 'You lost ' + nameOf(worst.id) + ': ' + feet(worst.ft) + ' off.' + tail;
    if (bad.length > 1 && bad.every(far)) {
      return 'The side away from the puck got lost. ' + cap(nameOf(worst.id)) + ' was ' + feet(worst.ft) + ' off, the biggest miss.';
    }
    const head = 'You lost ' + nameOf(worst.id) + (far(worst) ? ' on the far side' : '') + ': ' + feet(worst.ft) + ' off.';
    if (round.mode === 'ahead') {
      const was = posAt(round, worst.id, round.cut);
      if (dist(was, worst.truth) > 10 && dist(was, worst.guess) < dist(worst.guess, worst.truth)) {
        return head + ' You had them near where they were when the lights cut, but they kept moving.';
      }
    }
    return head + ' The real spot was ' + wayOff(round, worst) + '.';
  }

  function gradePlace(round, answer) {
    const s = snapshot(round, round.askAt), okAt = round.mode === 'ahead' ? 15 : 12, marks = [];
    const guesses = Array.isArray(answer) ? answer.filter(isPt) : [];
    for (const team of ['us', 'them']) {
      const truths = s[team].filter(p => round.ask.includes(p.id)), g = guesses.filter(q => q.team === team);
      const pair = assign(truths, g);
      truths.forEach((p, i) => {
        const q = pair[i] >= 0 ? g[pair[i]] : null, ft = q ? dist(p, q) : null;
        marks.push({ id: p.id, team, label: p.label, truth: { x: p.x, y: p.y }, guess: q ? { x: q.x, y: q.y } : null, ft, ok: !!q && ft <= okAt });
      });
    }
    const hit = marks.filter(m => m.guess);
    const score = Math.round(mean(marks.map(m => (m.guess ? 100 * sat((25 - m.ft) / 20) : 0))));
    return { score, good: score >= 65, ft: hit.length ? mean(hit.map(m => m.ft)) : null, marks, open: [], line: placeLine(round, marks) };
  }

  // Credit for each option comes from the play library. Someone it doesn't mention is judged on space and lane.
  const CREDIT = { best: 1, good: 0.8, risky: 0.45, bad: 0.2 };

  function gradeOpen(round, answer) {
    const o = openness(round, round.askAt), best = o.find(p => p.id === round.target), play = round.play;
    const open = [best].concat(o.filter(p => p !== best)).map(p => ({ id: p.id, x: p.x, y: p.y, v: p.v }));
    const out = (score, ft, pick, line) => ({ score, good: score >= 65, ft, marks: [], open, pick, line });
    const answerLine = cap(nameOf(best.id)) + ' was the one. ' + play.open.why;
    if (!isPt(answer)) return out(0, null, null, 'No answer that time. ' + answerLine);
    const pick = o.reduce((a, b) => (dist(b, answer) < dist(a, answer) ? b : a)), ft = dist(pick, answer);
    if (ft > 18) return out(0, ft, null, 'Nobody to find there. ' + answerLine);
    const near = 1 - 0.3 * sat((ft - 5) / 13);
    if (pick === best) return out(Math.round(100 * near), ft, pick.id, 'Right read, ' + nameOf(best.id) + '. ' + play.open.why);
    const opt = play.options.find(p => p.do === 'pass' && p.to === flipId(pick.id, round.flip));
    const credit = opt ? CREDIT[opt.grade] : 0.7 * Math.min(1, pick.v / (best.v || 1e-6));
    const head = opt ? { best: 'Good', good: 'Good option', risky: 'Risky', bad: 'Not the one' }[opt.grade] + ', ' + nameOf(pick.id) + '. ' + opt.why
      : cap(nameOf(pick.id)) + (credit >= 0.6 ? ' had room too, but was less dangerous.' : pick.clear < 0.25 ? ' had a defender in the passing lane.' : pick.space < best.space ? ' had only ' + feet(pick.space) + ' of space.' : ' was a less dangerous pass.');
    return out(Math.round(100 * credit * near), ft, pick.id, head + ' ' + answerLine);
  }

  const grade = (round, answer) => (round.mode === 'open' ? gradeOpen(round, answer) : gradePlace(round, answer));

  root.Blackout = { make, snapshot, grade, levelSpec, nextLevel, TEAM };
})(typeof window !== 'undefined' ? window : globalThis);
