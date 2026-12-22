// Off the Puck: the hockey brain. Positions by phase and role -> decisions for the carrier -> steering.
// All positions are worked out in a "team frame" where the team attacks +x, then turned back to rink coordinates.
(function (root) {
  const C = root.Core, { clamp, lerp, dist, ang, wrap, pol } = C;
  const LEFT = -1;                                        // y side of LW/LD when attacking +x (screen y is down)
  const TOP = 27, HOLD_ONSIDE = 22;
  const isF = s => s.role === 'C' || s.role === 'LW' || s.role === 'RW', isD = s => s.role === 'LD' || s.role === 'RD';
  const homeSide = s => s.role[0] === 'L' ? LEFT : s.role[0] === 'R' ? -LEFT : 0;
  const sgn = v => v < 0 ? -1 : 1;
  const fr = (p, d) => ({ x: p.x * d, y: p.y * d, vx: (p.vx || 0) * d, vy: (p.vy || 0) * d });
  const toward = (a, b, r) => { const l = dist(a, b) || 1; return { x: a.x + (b.x - a.x) / l * r, y: a.y + (b.y - a.y) / l * r }; };
  const skill = G => (clamp(G.level || 1, 1, 10) - 1) / 9;

  /* ---------- shared, slowly changing reads: phase, strong side, who has which job ---------- */
  const brains = new WeakMap();
  function brain(G) {
    let b = brains.get(G);
    if (!b) brains.set(G, b = { t: -1, side: 0, zone: null, zoneT: -9, att: null, attT: -9, jobs: {}, slot: {}, nudge: {}, sk: {}, held: null, heldT: 0 });
    if (b.t < 0 || G.t < b.t || G.t - b.t >= 0.1) refresh(G, b);
    return b;
  }
  // Seconds for a skater to get to the (moving) puck.
  function eta(G, s) {
    const at = { x: s.x + s.vx * 0.35, y: s.y + s.vy * 0.35 };
    for (let t = 0; t <= 2.5; t += 0.1) if (dist(at, puckAt(G, t)) < 3 + 23 * t) return t + dist(at, G.puck) * 0.002;
    return 2.5 + dist(at, puckAt(G, 2.5)) / 23;
  }
  // Where a free puck will be: rolls the engine's friction and board bounces ahead, cached per moment.
  let roll = { G: null, t: -1, path: [] };
  function puckAt(G, t) {
    const p = G.puck; if (p.owner) return { x: p.x + p.vx * t, y: p.y + p.vy * t };
    if (roll.G !== G || roll.t !== G.t) {
      const h = 0.05, path = []; let x = p.x, y = p.y, vx = p.vx, vy = p.vy;
      for (let i = 0; i <= 50; i++) {
        path.push({ x, y }); x += vx * h; y += vy * h;
        const q = C.inside({ x, y }, 0.5), nx = q.x - x, ny = q.y - y, l = Math.hypot(nx, ny);
        if (l > 1e-6) { const v = (vx * nx + vy * ny) / l; x = q.x; y = q.y; if (v < 0) { vx = (vx - v * nx / l) * 0.9 - v * 0.5 * nx / l; vy = (vy - v * ny / l) * 0.9 - v * 0.5 * ny / l; } }
        const f = Math.exp(-(p.kind === 'loose' ? 0.45 : 0.1) * h); vx *= f; vy *= f;
      }
      roll = { G, t: G.t, path };
    }
    return roll.path[clamp(Math.round(t / 0.05), 0, 50)];
  }
  function refresh(G, b) {
    b.t = G.t;
    const p = G.puck, own = C.carrier(G);
    if (!b.side || Math.abs(p.y) > 5 && sgn(p.y) !== b.side) b.side = sgn(p.y);
    const z = C.zone(p.x, 0);
    if (b.zone === null) b.zone = z; else if (z !== b.zone) { b.zone = z; b.zoneT = G.t; }
    const order = [0, 1].map(t => G.skaters.filter(s => s.team === t && s.role !== 'G').map(s => ({ s, e: eta(G, s) + (isD(s) && fr(p, C.dir(s.team)).x > 45 ? 0.5 : 0) - (b.first && b.first[t] === s.id ? 0.18 : 0) })).sort((m, n) => m.e - n.e));
    b.first = order.map(o => o[0].s.id); b.second = order.map(o => o[1].s.id);
    if (own && p.owner !== b.held || p.kind === 'loose') b.dump = false;
    b.loose = !own && p.kind !== 'pass' && p.kind !== 'shot';
    // Which team is on the attack? With a loose puck: whoever clearly gets there first.
    let att = own ? own.team : p.kind === 'pass' || p.kind === 'shot' ? G.possession : null;
    if (att === null) { const m = order[0][0].e - order[1][0].e; att = Math.abs(m) > 0.25 ? (m < 0 ? 0 : 1) : b.att !== null ? b.att : G.possession; }
    if (att === null) att = 0;
    if (b.att === null || own || G.t - b.attT > 0.4) { if (att !== b.att) b.attT = G.t; b.att = att; }
    const rec = p.kind === 'pass' && !b.dump && C.byId(G, p.target);
    b.man = own || (rec && rec.team === b.att ? rec : null) || C.byId(G, b.first[b.att]); // has it, or is about to
    b.jobs = {};
    for (const t of [0, 1]) {
      const pl = plan(G, b, t), men = G.skaters.filter(s => s.team === t && s.role !== 'G' && !(t === b.att && s === b.man));
      assign(b, men.filter(isF), pl.f, C.dir(t), b.side * C.dir(t), pl.ph); assign(b, men.filter(isD), pl.d, C.dir(t), b.side * C.dir(t), pl.ph);
    }
  }
  // Best fit of skaters to jobs: near, right role, and don't swap without a reason.
  const fits = (s, q, ss) => !q.pref || (q.pref === 'C' ? s.role === 'C' : s.role !== 'C' && homeSide(s) === (q.pref === 'S' ? ss : -ss));
  const ROTATE = { forecheck: 1, trap: 1, ozone: 1 };       // forwards fill these jobs by who gets there first
  function assign(b, men, slots, d, ss, ph) {
    const every = slots, all = men, mine = men.find(s => s.isMe);
    const lead = slots.find(q => q.k === 'F1' || q.k === 'D1' && q.chase); // the closest man goes first, the rest read off him
    if (lead && b.man && men.length > 1) {
      const go = men.reduce((a, s) => { const e = Math.hypot(s.x + s.vx * 0.3 - b.man.x, s.y + s.vy * 0.3 - b.man.y) - (b.slot[s.id] === lead.k ? 9 : 0); return !a || e < a.e ? { s, e } : a; }, null).s;
      b.jobs[go.id] = lead; b.slot[go.id] = lead.k; men = men.filter(s => s !== go); slots = slots.filter(q => q !== lead);
    }
    let best = null, bc = 1e9;
    const cost = (s, q) => {
      const h = homeSide(s), pr = q.pref;
      const wrong = pr === 'C' ? s.role !== 'C' : pr === 'S' ? h !== ss : pr === 'X' ? h !== -ss : false;
      return Math.hypot(s.x * d - q.x, s.y * d - q.y) + (wrong ? s.isMe ? ROTATE[ph] && isF(s) ? 26 : 70 : q.w || 14 : 0) - (b.slot[s.id] === q.k ? 9 : 0);
    };
    (function go(i, used, sum, pick) {
      if (sum - 9 * (men.length - i) >= bc) return;
      if (i === men.length) { bc = sum; best = pick; return; }
      slots.forEach((q, j) => { if (!(used & 1 << j)) go(i + 1, used | 1 << j, sum + cost(men[i], q), [...pick, q]); });
    })(0, 0, 0, []);
    men.forEach((s, i) => { const q = best ? best[i] : slots[slots.length - 1]; b.jobs[s.id] = q; b.slot[s.id] = q.k; });
    if (!mine) return;
    // Coaching: is this my own area, a switch somebody covers, or a job anyone fills?
    const j = b.jobs[mine.id], home = every.find(q => q.pref && fits(mine, q, ss)), at = q => q && { x: q.x * d, y: q.y * d };
    const by = home && home !== j ? all.find(s => b.jobs[s.id] === home) : null;
    b.post = { kind: j === home ? 'home' : j.k === 'F1' || j.k === 'D1' && j.chase ? 'first' : !j.pref ? 'home' : !home || ROTATE[ph] && isF(mine) ? 'rotate' : by ? 'switch' : 'home', home: at(home), job: at(j), by: by ? by.role : null, byD: by ? Math.hypot(by.x * d - home.x, by.y * d - home.y) : null };
  }
  function phase(G, b, team) {
    const px = G.puck.x * C.dir(team), fresh = G.t - b.zoneT < 2.6;
    if (team === b.att) return px < -C.BLUE ? 'breakout' : px <= C.BLUE ? 'neutral' : fresh && px < 64 ? 'rush' : 'ozone';
    return px > C.BLUE ? px < 46 && (b.man && !b.loose) ? 'trap' : 'forecheck' : px >= -C.BLUE ? 'gap' : fresh && px > -60 ? 'gap' : 'dzone';
  }

  /* ---------- the coaching: jobs in the team frame ---------- */
  // Coaching for each job: [short live tip, why it matters]. From the shared play library (principles.json, which lists the sources).
  const COACH = {
    "breakout.swing": ["Stay low, level with him", "A low center gives a short pass at a good angle and can skate onto it with speed."],
    "breakout.under": ["Get under your winger", "He is facing the wall with a defender on him. A short pass underneath is his safest one."],
    "breakout.wall": ["Hash marks, check your shoulder", "You are the first pass out, and you need to know if their D is pinching."],
    "breakout.hold": ["Hold the middle, not yet", "You can help in a scramble and still go once the puck is safe."],
    "breakout.stretch": ["He has it. Go", "Leaving now gives you speed that their D has to respect."],
    "breakout.partner": ["Get low, open far side", "A pass behind the net goes away from the first forechecker."],
    "breakout.behind": ["Follow up, stay behind it", "You are an option, but you can slide back if it turns over."],
    "breakout.weakD": ["Follow up, stay behind it", "You are an option, but you can slide back if it turns over."],
    "neutral.under.d": ["Come back low, then go", "Starting low lets you skate onto the pass instead of waiting for it."],
    "neutral.under": ["Go middle, be his option", "He is on the wall. The middle gives him a second choice."],
    "neutral.wide": ["Get open on the wall", "The D needs a wide option when the middle is blocked."],
    "neutral.partner": ["Stay deeper than your partner", "You are his way out and the last man if he loses it."],
    "rush.drive": ["Drive the middle", "Their D has to back up, and that opens ice behind you."],
    "rush.far": ["Go hard to far post", "You are the back-door pass and first to the rebound."],
    "rush.trail": ["Follow it, about 15 ft", "You are the late option and close enough to hold the line."],
    "rush.weakD": ["Partner is up. Stay back", "Somebody has to be back when it turns over."],
    "ozone.support": ["Closer. Give him an out", "He has a second or less. A short pass is the only one he can make."],
    "ozone.f3": ["Stay high, inside the dots", "You are a shot option, and the first man back."],
    "ozone.net": ["Net front, stick down", "You block his view and reach the rebound."],
    "ozone.point": ["Slide until he sees you", "A clear lane up high gives your winger a way out of trouble."],
    "ozone.weakPt": ["Slide to the middle", "You see everything, you are ready for the change of side, and you protect against the break."],
    "forecheck.F1": ["Angle him to the wall", "He loses the middle and has one way to go."],
    "forecheck.F2": ["Take the wall pass", "The easy pass is the wall. Take it and they throw it away."],
    "forecheck.F3": ["Third man: high and middle", "You stop the pass up the middle and you are the first man back."],
    "forecheck.gapS": ["Hold the line, lean wall", "Their wall pass becomes yours."],
    "forecheck.gapW": ["Slide middle, stay behind partner", "You cover the pass through the middle and any pinch."],
    "gap.gapS": ["Match his speed", "If he has no room, he dumps it in or goes wide."],
    "gap.gapW": ["Middle, take the net driver", "You are the last man. The pass across is yours."],
    "gap.back": ["Back through the middle", "Your D can stand up when they know the middle is safe."],
    "gap.backW": ["Numbers back? Find late man", "The third and fourth attackers get the free shots."],
    "dzone.D1.low": ["Net side, stick on puck", "He can go away from the net but not to it."],
    "dzone.D2.low": ["Net front, feel your man", "You see the puck and your man at the same time."],
    "dzone.low3.low": ["Close support, slot side", "You can win the loose puck without leaving the slot open."],
    "dzone.low3": ["Point shot: find a man", "Tips and rebounds are the danger on a point shot."],
    "dzone.ptS.low": ["Near your point, inside him", "You block the pass up and still help the slot."],
    "dzone.ptS": ["Out to the lane", "The shot hits you or goes wide."],
    "trap.F1": ["Inside out, steer him wide", "If he can only go one way, the rest of your team knows where the puck is headed."],
    "trap.F2": ["Inside the man with speed", "The man building speed under the puck is the one who beats this setup."],
    "trap.F3": ["Middle, take the cross-ice pass", "With the cross-ice pass gone, they have to go up the wall into your help."],
    "trap.gapS": ["Hold your line, then close", "You have help inside, so you can be firm on the wall."],
    "trap.gapW": ["Middle, deeper than your partner", "Someone has to be first back if they dump it in."],
    "dzone.ptX": ["Sag to the slot", "Most danger is in front of the net. The far point takes a long pass."],
  };
  function plan(G, b, team) {
    const d = C.dir(team), ph = phase(G, b, team), P = fr(G.puck, d), ss = b.side * d, m = b.man, M = fr(m || G.puck, d);
    const px = P.x, byD = m && isD(m), f = [], D = [];
    const add = (a, k, x, y, why, o = {}) => a.push({ k, x, y, why, n: 7, ...o });
    if (ph === 'breakout') {
      const deep = px < -66;
      if (byD) {
        add(f, 'swing', deep ? -72 : clamp(px + 2, -72, -20), ss * (deep ? 9 : 4), 'Swing low and give your D a middle option.', { pref: 'C' });
        add(f, 'wall', clamp(px + 20, -67, 8), ss * 36, 'Get to the hash-mark wall, back to the boards, and show your stick.', { pref: 'S', n: 5 });
        const across = P.x < -90; // behind the net it can come out either side, so the far wing gives his D a wall option
        add(f, 'hold', deep ? clamp(px + 22, -68, -50) : clamp(px + 22, -60, 8), -ss * (across ? 34 : deep ? 7 : 12), across ? 'Get to your wall in case the puck comes out on your side.' : 'Hold the middle until your winger has it.', { pref: 'X', n: 6 });
        if (deep) add(D, 'partner', P.x < -84 ? -86 : -80, -ss * 19, 'Give your partner an outlet on the far side of the net.', { n: 4 });
        else add(D, 'partner', px - 9, -ss * 15, 'Stay a stride behind your partner as the safe outlet.', { n: 5 });
      } else {
        if (m && m.role === 'C') add(f, 'wide', clamp(px + 10, -60, 15), ss * 32, 'Your center has it. Go up your wall and give him width.', { pref: 'S', n: 6 });
        else add(f, 'under', clamp(px - 5, -74, 15), Math.abs(P.y) > 18 ? P.y - ss * 19 : -ss * 14, 'Come under the puck and give a short middle option.', { pref: 'C' });
        add(f, 'stretch', clamp(px + 18, -50, 20), -ss * 13, 'Move up ice ahead of the puck and find the seam.', { pref: 'X', n: 9 });
        add(D, 'behind', clamp(px - 15, -84, -10), P.y * 0.5 + ss * 3, 'Stay behind the puck so there is always a way back.', { pref: 'S', n: 5 });
        add(D, 'weakD', clamp(px - 13, -82, -10), -ss * 17, 'Hold the far side so the puck can come back to you.', { pref: 'X', n: 6 });
      }
    } else if (ph === 'neutral') {
      const cap = x => Math.min(x, HOLD_ONSIDE);
      if (byD) {
        add(f, 'under', cap(px + 2), ss * 3, 'Curl under the play and be the middle option.', { pref: 'C', n: 8 });
        add(f, 'wide', cap(px + 27), ss * 32, 'Give width on the strong side and stay onside.', { pref: 'S', n: 6 });
        add(f, 'far', cap(px + 32), -ss * 26, 'Stretch the weak side and time the blue line.', { pref: 'X', n: 9 });
        add(D, 'partner', px - 9, -ss * 16, 'Stay level or behind as the D-to-D outlet.', { n: 5 });
      } else {
        const mid = Math.abs(P.y) < 13 || m && m.role === 'C', odd = m && C.foes(G, m).filter(o => fr(o, d).x > px - 2).length <= 2;
        if (mid) add(f, 'wide', cap(px + 9), ss * 30, 'Go wide with speed and stay onside.', { pref: 'S', n: 6 });
        else add(f, 'under', cap(px - (odd ? 2 : 5)), odd ? -ss * 9 : P.y - ss * 20, odd ? 'Keep your width so one defender cannot cover you both.' : 'Support underneath in the middle lane.', { pref: 'C', n: 6 });
        add(f, 'far', cap(px + 9), -ss * 29, 'Drive the far lane with speed and stay onside.', { pref: 'X', n: 6 });
        add(D, 'behind', px - 22, ss * 11, 'Follow the play up and keep the gap tight behind it.', { pref: 'S', n: 5 });
        add(D, 'weakD', px - 26, -ss * 13, 'Stay back in the middle as the safety.', { pref: 'X', n: 5 });
      }
    } else if (ph === 'rush') {
      if (byD) add(f, 'wide', clamp(px + 14, 30, 74), ss * 26, 'Take the wide lane and back their D off.', { pref: 'S' });
      add(f, 'drive', px < 45 ? px + 4 : clamp(px + 15, 49, 81), -ss * 4, 'Drive the middle to the net and push their D back.', { pref: 'C', w: 6, n: 3 });
      if (px < 45) add(f, 'far', clamp(px + 5, 29, 72), Math.abs(P.y) > 12 ? -ss * 19 : -ss * 26, 'Be the far-side option, stick ready to shoot.', { pref: 'X', n: 8 });
      else add(f, 'far', 82, -ss * 6, 'Go hard to the far post with your stick down.', { pref: 'X', n: 4 });
      add(D, 'trail', clamp(px - 17, 28, 48), P.y * 0.3 - ss * 4, 'Trail the rush as the high man in the soft ice.', { pref: 'S', n: 7 });
      add(D, 'weakD', clamp(px - 30, 10, 29), -ss * 13, 'Stay above the puck as the safety.', { pref: 'X', n: 4 });
    } else if (ph === 'ozone') {
      const low = px > 58;
      if (byD || !low) {                                  // puck up high: down low, net, and high slot
        if (byD) add(f, 'f3', 59, -ss * 10, 'Stay high in the slot as the third forward.', { pref: 'X', w: 5, n: 8 });
        add(f, 'low', 75, ss * 27, 'Hold the low wall so the point can move it down.', { pref: 'S', w: 6, n: 7 });
        add(f, 'net', 82, -ss * 3, 'Get to the net front, take the eyes away, stick down.', { pref: 'C', w: 4, n: 3 });
      } else if (px <= 88 && (b.tight = Math.min(99, ...C.foes(G, m).map(o => dist(o, m))) < (b.tight ? 15 : 12))) { // he is checked: get close, one man stays high
        add(f, 'support', Math.min(px - 8, 82), P.y - ss * 8, 'Get close, on the inside, and give him a short pass.', { pref: 'C', w: 16, n: 4 });
        add(f, 'f3', 61, -ss * 4, 'Stay high in the slot: shot option, first man back.', { pref: 'X', w: 5, n: 8 });
      } else {
        add(f, 'net', px > 88 ? 77 : 81, px > 88 ? ss * 3 : -ss * 5, 'Get to the net front and be a target for a quick pass.', { pref: 'X', w: 5, n: 5 });
        add(f, 'f3', 62, Math.abs(P.y) > 14 ? ss * 6 : -ss * 14, 'Stay high in the slot: shot option, first man back.', { pref: 'C', w: 5, n: 9 });
      }
      const up = low && G.skaters.some(s => s.team === team && isF(s) && s !== m && s.x * d > 50 && s.x * d < 67 && Math.abs(s.y) < 22); // third man high, so the points can move in
      add(D, 'point', up ? 40 : 32, ss * (byD && px < 58 ? 12 : up ? 26 : 21), 'Slide along the blue line until you have a clear lane.', { pref: 'S', n: 8, flat: 1 });
      if (!(byD && px < 58)) add(D, 'weakPt', up ? 40 : 33, up ? 0 : -ss * 13, 'Hold the weak-side point, ready for the change of side.', { pref: 'X', n: 7, flat: 1 });
      else { D.length = 0; add(D, 'weakPt', 32, clamp(P.y - ss * 27, -26, 26), 'Slide off your partner so he can move it across.', { n: 6, flat: 1 }); }
    } else if (ph === 'trap') {                           // they have it under control near their blue line: 1-2-2 across the middle
      add(f, 'F1', ...press(M, 1), 'First forward: come from the inside and steer him to one wall.', { chase: 1 });
      add(f, 'F2', clamp(px - 40, -10, 10), ss * 20, 'Hold the puck side of the middle and stay inside the man building speed.', { pref: 'S', mark: 0.4 });
      add(f, 'F3', clamp(px - 41, -10, 8), -ss * 3, 'Slide to the middle and take away the pass across the ice.', { pref: 'X', mark: 0.4 });
      add(D, 'gapS', clamp(px - 62, -34, -16), ss * 15, 'Hold near your blue line and close on the wall when the puck gets there.', { pref: 'S', mark: 0.3 });
      add(D, 'gapW', clamp(px - 66, -38, -20), -ss * 5, 'Shift to the middle and stay deeper. You are first back on a dump-in.', { pref: 'X', mark: 0.3 });
    } else if (ph === 'forecheck') {
      add(f, 'F1', ...press(M, 1), 'First man in: angle him to the wall from the inside.', { chase: 1 });
      add(f, 'F2', clamp(px - 15, 34, 74), ss * 31, 'Take the wall so the easy pass is not there.', { mark: 0.55 });
      add(f, 'F3', clamp(px - 30, 22, 50), -ss * 3, 'Stay high in the middle and take away their center.', { mark: 0.55, pref: 'C', w: 5 });
      add(D, 'gapS', clamp(px - 52, 4, 32), ss * 19, 'Hold the line on your side and keep a tight gap.', { pref: 'S', mark: 0.45 });
      add(D, 'gapW', clamp(px - 55, -6, 29), -ss * 10, 'Stay in the middle, behind everyone, as the safety.', { pref: 'X', mark: 0.45 });
    } else if (ph === 'gap') {
      const g = lerp(14, 9, team ? skill(G) : 0.8), close = clamp((-px - 28) / 28, 0, 1), gap = lerp(g, 4, close);
      add(D, 'gapS', Math.max(px - gap, -80), P.y * lerp(0.72, 0.85, close), 'Stay close and inside him, and steer him wide.', { pref: 'S', w: 8 });
      add(D, 'gapW', Math.max(px - gap - 7, -82), -ss * 10, 'Protect the middle and take the next man.', { pref: 'X', w: 8, mark: 0.5 });
      add(f, 'F1', ...press(M, 1), 'Pressure the puck from the inside as you come back.', { chase: 1 });
      add(f, 'back', Math.max(px - 8, -66), ss * 1, 'Backcheck through the middle, not after the puck.', { pref: 'C', w: 6, mark: 0.55 });
      add(f, 'backW', Math.max(px - 3, -58), -ss * 18, 'Come back on the weak side and find the late man.', { pref: 'X', w: 6, mark: 0.6 });
    } else {                                              // dzone
      const low = px < -56, behind = px < -87;
      if (low) {
        add(D, 'D1', ...press(M, 0, 2.4), 'Pressure the corner: body first, stay on the net side.', { chase: 1, pref: 'S', w: 7 });
        add(D, 'D2', -82, behind ? ss * 1 : -ss * 3, 'Own the net front and tie up the nearest stick.', { pref: 'X', w: 7, mark: 0.45 });
        add(f, 'low3', behind ? -75 : clamp(px + 6, -78, -62), behind ? ss * 7 : clamp(P.y - ss * 13, -18, 18), 'Support low, between the puck and the slot.', { pref: 'C', w: 18, mark: 0.45 });
        add(f, 'ptS', -52, ss * 19, 'Cover your point from the inside, stick in the lane.', { pref: 'S', mark: 0.4, r: 26 });
        add(f, 'ptX', -61, -ss * 7, 'Collapse to the slot and keep an eye on the far point.', { pref: 'X', mark: 0.55 });
      } else {
        add(f, 'ptS', ...press(M, 0, 6), 'Get in the shooting lane and close the point.', { chase: 1, pref: 'S' });
        add(f, 'low3', -67, ss * 5, 'Protect the slot between the puck and the net.', { pref: 'C', w: 18, mark: 0.5 });
        add(f, 'ptX', clamp(px - 13, -60, -42), clamp(P.y - ss * 24, -18, 18), 'Sag to the middle, one stride from your point.', { pref: 'X', mark: 0.55 });
        add(D, 'D1', -76, ss * 13, 'Take the low man on your side, goal side.', { pref: 'S', mark: 0.6 });
        add(D, 'D2', -82, -ss * 3, 'Own the net front and clear the goalie\'s view.', { pref: 'X', mark: 0.5 });
      }
    }
    for (const j of [...f, ...D]) { const k = ph + '.' + j.k, c = (byD && COACH[k + '.d']) || (px < -56 && COACH[k + '.low']) || COACH[k]; if (c) { j.tip = c[0]; j.reason = c[1]; } }
    return { f, d: D, ph };
  }
  // Where to go to pressure the carrier M: ahead of him, on the net side, from the inside.
  function press(M, wide, off = 3, t = 0.35) {
    const lead = { x: M.x + M.vx * t, y: M.y + M.vy * t }, q = toward(lead, { x: -C.NET_X, y: 0 }, off);
    return [q.x, q.y - (wide ? sgn(M.y) * Math.min(3, Math.abs(M.y) / 4) : 0)];
  }

  /* ---------- AI.target: one sound spot for one skater ---------- */
  function target(G, s) {
    const b = brain(G), d = C.dir(s.team), p = G.puck;
    if (s.role === 'G') return goalie(G, s);
    if (p.owner === s.id) return { ...carry(G, s, b), why: 'Skate to open ice with your head up and look for the next play.' };
    if (p.kind === 'pass' && p.target === s.id && p.owner == null && !b.dump) return { ...meet(G, s), why: 'Go meet the pass, stick on the ice.', hard: 1 };
    const wild = b.loose || p.kind === 'pass' && !p.owner && (p.target == null || b.dump);
    if (wild && b.first[s.team] === s.id) return { ...meet(G, s), why: 'You are closest: win the race to the puck.', hard: 1 };
    if (s.team !== b.att && p.kind === 'pass' && !p.owner && G.t - (p.t0 || 0) > (s.team ? lerp(0.3, 0.12, skill(G)) : 0.15)) {
      for (let t = 0.05; t < 0.8; t += 0.07) { const q = puckAt(G, t), g = dist({ x: s.x + s.vx * t, y: s.y + s.vy * t }, q); if (g < 3 + 9 * t * t + (s.team ? 2 * skill(G) : 1)) return { ...q, why: 'Read the pass and step into the lane.', hard: 1 }; }
    }
    const j = b.jobs[s.id]; if (!j) return { ...toRink(meetFr(G, s, d), d), why: 'Go and get the puck.', hard: 1 };
    if (wild && b.second[s.team] === s.id) {              // support the race from the goal side
      const q = toward(fr(p, d), { x: -78, y: 0 }, 13); return { ...toRink(q, d), why: 'Second man: support a few strides away, goal side.' };
    }
    let q = { x: j.x, y: j.y };
    if (s.team === b.att) q = nudge(G, s, b, j, d);
    else if (j.chase && b.man) { const M = fr(b.man, d), c = press(M, j.k === 'F1', Math.hypot(b.man.vx, b.man.vy) < 7 ? 1 : j.k === 'ptS' ? 5 : 2.6, clamp(dist(s, b.man) / 32, 0.15, 0.85)); q = { x: c[0], y: c[1] }; }
    else if (j.mark) q = mark(G, s, j, d);
    return { ...toRink(q, d), why: j.why, tip: j.tip, reason: j.reason, job: 1, chase: s.team !== b.att && j.chase };
  }
  const toRink = (q, d) => C.inside({ x: q.x * d, y: q.y * d }, 3);
  // With the puck: shift from the coached spot to nearby ice where a pass can get through.
  function nudge(G, s, b, j, d) {
    const m = b.man, from = G.puck.owner ? G.puck : m || G.puck, mates = C.mates(G, s), prev = b.nudge[s.id];
    const P = fr(G.puck, d), off = P.x < C.BLUE, F = C.foes(G, s); let best = { x: j.x, y: j.y }, bv = -9, bo = [0, 0];
    const test = (ox, oy) => {
      let x = j.x + ox, y = j.y + oy; if (off) x = Math.min(x, HOLD_ONSIDE + 1); else x = Math.max(x, 29);
      const w = toRink({ x, y }, d), v0 = C.openness(G, s, w, from); let v = v0.open * 0.75 + v0.value * 0.5 - Math.hypot(ox, oy) * 0.012;
      for (const o of mates) { const g = dist(o, w); if (g < 16) v -= (16 - g) * (o.isMe || o === m ? 0.035 : 0.022); }
      for (const o of F) { const g = dist(o, w); if (g < 6) v -= (6 - g) * 0.03; }
      if (prev && b.slot[s.id] === prev.k) v -= Math.hypot(ox - prev.o[0], oy - prev.o[1]) * 0.014;
      if (v > bv) { bv = v; best = { x, y }; bo = [ox, oy]; }
    };
    test(0, 0);
    for (const r of [0.55, 1]) for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; test(j.flat ? 0 : Math.cos(a) * r * j.n, Math.sin(a) * r * j.n * (j.flat ? 1.2 : 1)); }
    b.nudge[s.id] = { k: j.k, o: bo };
    const w = G.t * 1.1 + s.id.charCodeAt(s.id.length - 1) * 1.7 + s.team; best.x += Math.cos(w) * 2.4; best.y += Math.sin(w) * 2.4; // feet never stop
    if (off) best.x = Math.min(best.x, HOLD_ONSIDE + 1);
    return best;
  }
  // Without it: lean from the zone spot onto the nearest man, goal side, stick toward the puck.
  function mark(G, s, j, d) {
    const P = fr(G.puck, d), k = j.mark * (s.team ? lerp(0.7, 1.2, skill(G)) : 1); let man = null, bd = j.r || 17;
    for (const o of C.foes(G, s)) { if (o.id === G.puck.owner) continue; const q = fr(o, d), g = Math.hypot(q.x + q.vx * 0.3 - j.x, q.y + q.vy * 0.3 - j.y); if (g < bd) { bd = g; man = q; } }
    if (!man) return { x: j.x, y: j.y };
    let q = toward({ x: man.x + man.vx * 0.3, y: man.y + man.vy * 0.3 }, { x: -C.NET_X, y: 0 }, 4.5); q = toward(q, P, 2.5);
    return { x: lerp(j.x, q.x, clamp(k, 0, 1)), y: lerp(j.y, q.y, clamp(k, 0, 1)) };
  }
  // First point on the puck's path this skater can be at in time.
  function meet(G, s) {
    const p = G.puck, sp = Math.hypot(p.vx, p.vy);
    if (sp < 6) return puckAt(G, 0.1);
    for (let t = 0.05; t < 2.5; t += 0.05) { const q = puckAt(G, t); if (dist({ x: s.x + s.vx * Math.min(t, 0.4), y: s.y + s.vy * Math.min(t, 0.4) }, q) < 2 + 19 * t * Math.min(1, 0.4 + t)) return q; }
    return puckAt(G, 2.5);
  }
  const meetFr = (G, s, d) => fr(meet(G, s), d);
  function goalie(G, s) {
    const d = C.dir(s.team), P = fr(G.puck, d), n = { x: -C.NET_X, y: 0 }, r = dist(P, n);
    let q = P.x < -88 ? { x: -87.2, y: sgn(P.y) * 2.6 } : toward(n, P, clamp(r * 0.35, 2.2, 5.2)); q.x = Math.max(q.x, -87.6);
    return { x: q.x * d, y: q.y * d, why: 'Stay square between the puck and the net.' };
  }

  /* ---------- the carrier ---------- */
  // Best heading: open ice, forward, away from the boards, without wild turns.
  function carry(G, s, b) {
    const d = C.dir(s.team), S = fr(s, d), F = C.foes(G, s).map(o => fr(o, d)), sp = Math.hypot(S.vx, S.vy), va = Math.atan2(S.vy, S.vx), k = b.sk[s.id];
    const z = S.x < -25 ? 'def' : S.x < 25 ? 'neu' : 'off'; let best = null, bv = -99;
    const wait = lateMate(G, s, b), here = C.danger({ x: S.x, y: S.y }, 0);
    for (let i = 0; i < 20; i++) {
      const a = i * Math.PI / 10, raw = { x: S.x + Math.cos(a) * 17, y: S.y + Math.sin(a) * 17 }, q = C.inside(raw, 4), cut = dist(raw, q), h = { x: (S.x + q.x) / 2, y: (S.y + q.y) / 2 };
      let v = 0.9 * C.space(q, F) + 0.9 * clamp((Math.min(40, ...F.map(o => Math.hypot(o.x + o.vx * 0.35 - h.x, o.y + o.vy * 0.35 - h.y))) - 3) / 9, 0, 1) - cut * 0.05;
      if (z === 'off') { v += (C.danger(q, 0) - here) * (isD(s) ? 0.5 : 2.2); if (q.x < 29) v -= 1.2; if (q.x > 91) v -= 0.4; if (isD(s) && q.x > 56) v -= 0.5; }
      else v += (q.x - S.x) * (z === 'def' ? 0.028 : 0.04);
      if (z === 'def' && q.x < -58 && Math.abs(q.y) < 11 && q.x > -90) v -= 0.6;        // not through our own slot
      if (hitsNet(S, q)) v -= 1.5;
      if (wait && q.x > 20) v -= (q.x - 20) * 0.15;
      if (sp > 4) v -= Math.abs(wrap(a - va)) * 0.16 * sp / 20;
      if (k && k.head != null) v -= Math.abs(wrap(a - k.head)) * 0.1;
      if (v > bv) { bv = v; best = { q, a }; }
    }
    if (k) k.head = best.a;
    return { x: best.q.x * d, y: best.q.y * d, room: bv };
  }
  // Hold up at the line while the player is still getting back onside (for a few seconds, not for ever).
  const lateMate = (G, s, b) => s.team === 0 && s !== G.me && s.x < C.BLUE && G.me.x > C.BLUE - 1 && (G.me.vx < -3 || G.t - b.zoneT < 3);
  function hitsNet(a, b) { for (const n of [-1, 1]) for (let i = 1; i < 10; i++) { const x = lerp(a.x, b.x, i / 10) * n, y = lerp(a.y, b.y, i / 10); if (x > 87.5 && x < 93.5 && Math.abs(y) < 4.2) return true; } return false; }
  // Where the pass should go: in front of a moving receiver.
  function leadSpot(G, m) {
    let q = m; for (let i = 0; i < 3; i++) { const t = dist(G.puck, q) / C.PASS_SPEED + 0.08; q = C.inside({ x: m.x + m.vx * t * 0.88, y: m.y + m.vy * t * 0.88 }, 2.5); } return q;
  }
  function badPass(G, s, q) {
    const d = C.dir(s.team), a = fr(G.puck, d), b = fr(q, d);
    if (a.x < 25 && b.x > 24) return true;                // offside, or leading him over the line
    if (a.x > 25 && b.x < 27) return true;                // out of the zone
    if (hitsNet(a, b)) return true;
    if (a.y * b.y < 0) {                                  // across the front of our own net
      const x = lerp(a.x, b.x, a.y / (a.y - b.y)); if (x > -89 && x < -64 && (Math.abs(a.y) > 6 || b.x < a.x + 18)) return true;
    }
    return false;
  }
  function decide(G, s, b, k) {
    const d = C.dir(s.team), S = fr(s, d), F = C.foes(G, s), held = G.t - b.heldT, near = Math.min(...F.map(o => dist({ x: o.x + o.vx * 0.25, y: o.y + o.vy * 0.25 }, { x: s.x + s.vx * 0.25, y: s.y + s.vy * 0.25 })));
    const heat = clamp((10.5 - near) / 7.5, 0, 1), called = s.team === 0 && G.t - G.callT < 1.6 && G.callT > -1;
    if (held < (called ? 0.2 : heat > 0.5 ? 0.35 : 0.75)) return null;
    let best = null, bv = 0;
    for (const m of C.mates(G, s)) {
      const q = leadSpot(G, m); if (badPass(G, s, q)) continue;
      const o = C.openness(G, m, q, G.puck), call = m.isMe && called;
      if (o.lane < (call ? 0.45 : lerp(0.62, 0.5, heat) - (S.x > 25 && o.danger > 0.65 ? 0.14 : 0)) || o.space < 0.12) continue;
      const gain = clamp((q.x * d - S.x) / 60, -0.5, 0.6), back = S.x > 25 ? (C.danger(q, s.team) - C.danger(s, s.team)) * 0.4 : gain * 0.25;
      let v = o.open * 0.45 + o.value * 0.6 + back + (S.x > 25 ? clamp(o.danger - 0.6, 0, 0.4) * 0.35 : 0);
      if (m.isMe) v += (o.open > 0.6 ? 0.07 : 0) + (call ? 0.28 : 0);
      if (k.from === m.id && held < 1.2) v -= 0.15;        // no ping-pong
      if (v > bv) { bv = v; best = { m, q, o }; }
    }
    const pass = () => ({ type: 'pass', x: best.q.x, y: best.q.y, to: best.m.id });
    // shot
    const net = { x: C.NET_X, y: 0 }, dn = dist(S, net), an = Math.abs(Math.atan2(S.y, C.NET_X - S.x)), ln = C.lane(G, G.puck, C.netFor(s.team), F).p;
    let shot = S.x > 88 ? 0 : clamp(1.25 - dn / 48, 0, 1) * lerp(1, 0.35, clamp((an - 0.7) / 0.7, 0, 1)) * lerp(0.35, 1, ln);
    if (S.x > 28 && dn > 38 && dn < 64 && an < 0.75 && ln > 0.5 && held > 1 && C.mates(G, s).some(m => dist(m, C.netFor(s.team)) < 15)) shot = Math.max(shot, 0.34 + 0.1 * ln);  // point shot needs a lane and traffic
    if (shot > 0.3 && shot + heat * 0.1 + clamp(held - 0.8, 0, 2) * 0.08 > 0.4 && shot > bv - 0.36) return { type: 'shoot' };
    if (best && called && best.m.isMe) return pass();
    // pass or keep skating
    const carryV = 0.45 * lerp(0.45, 1, C.danger(S, 0)) + 0.24 * clamp(k.room == null ? 1 : k.room / 1.6, 0, 1.2) + (isD(s) ? 0 : 0.1);
    const need = carryV + 0.31 - heat * 0.36 - clamp(held - 1, 0, 2.5) * 0.12;
    if (best && bv > need) return pass();
    if (shot > 0.24 && (heat > 0.6 || held > 2)) return { type: 'shoot' };
    // nothing there: use the wall
    if (heat > 0.75 && held > 0.5) {
      const side = sgn(S.y), out = S.x < -25 ? { x: Math.min(S.x + 55, -8), y: side * 40.5 } : S.x < 0 ? { x: S.x + 45, y: side * 40.5 } : S.x < 25 ? { x: 88, y: -side * 33 } : Math.abs(S.y) > 24 && S.x < 80 ? { x: 93, y: side * 31 } : null;
      if (out && !(out.x > 25 && lateMate(G, s, b)) && !badWall(S, out, F.map(o => fr(o, d)))) return { type: 'pass', x: out.x * d, y: out.y * d, dump: 1 };
    }
    return null;
  }
  const badWall = (S, o, F) => F.some(f => { const t = clamp(((f.x - S.x) * (o.x - S.x) + (f.y - S.y) * (o.y - S.y)) / (dist(S, o) ** 2), 0, 1); return t > 0.03 && t < 0.4 && Math.hypot(lerp(S.x, o.x, t) - f.x, lerp(S.y, o.y, t) - f.y) < 3; });

  /* ---------- steering ---------- */
  function around(s, q) {                                 // go round a net rather than into it
    if (!hitsNet(s, q)) return q;
    const n = sgn(Math.abs(s.x) > 60 ? s.x : q.x), side = Math.abs(s.y) > 1.5 ? sgn(s.y) : sgn(q.y || 1), behind = Math.abs(s.x) > 90.5;
    return Math.abs(s.y) < 5.5 ? { x: (behind ? 95 : 85.5) * n, y: side * 7.5 } : { x: (behind ? 86 : 95) * n, y: side * 6.8 };
  }
  function steer(G, s, k, tg, pace) {
    const top = s.role === 'G' ? 12 : G.puck.owner === s.id ? 24 : TOP;
    const w = s.role === 'G' ? tg : around(s, tg), dx = w.x - s.x, dy = w.y - s.y, g = Math.hypot(dx, dy);
    const kk = s.role === 'G' ? 5 : tg.hard || tg.chase || w !== tg ? 3.2 : 1.8, flow = tg.hard || s.role === 'G' ? 0 : 0.8;
    let vx = dx * kk + k.tvx * flow, vy = dy * kk + k.tvy * flow;
    if (s.role !== 'G' && !tg.hard && G.puck.owner !== s.id) for (const o of G.skaters) {  // personal space, teammates mainly
      if (o === s || o.role === 'G') continue; const r = dist(o, s), lim = o.team === s.team ? 9 : 5; if (r < lim && r > 0.1) { vx += (s.x - o.x) / r * (lim - r) * 1.6; vy += (s.y - o.y) / r * (lim - r) * 1.6; }
    }
    const v = Math.hypot(vx, vy), m = Math.min(1, v / top) * pace;
    s.cmd.mx = v > 0.01 ? vx / v * m : 0; s.cmd.my = v > 0.01 ? vy / v * m : 0;
    const slow = Math.hypot(s.vx, s.vy) < 9, away = Math.abs(wrap(Math.atan2(vy, vx) - ang(s, G.puck))) > 1.7;
    if (s.role === 'G' || G.puck.owner !== s.id && !tg.hard && (slow || away && isD(s) && s.team !== brain(G).att)) s.cmd.face = ang(s, G.puck); else delete s.cmd.face;
    return g;
  }

  function think(G, dt) {
    if (G.over) return;
    const b = brain(G), lv = skill(G), own = G.puck.owner;
    if (own !== b.held) { b.from = b.held; b.held = own; if (own) { b.heldT = G.t; const o = C.byId(G, own); const k = b.sk[own]; if (k) { k.from = b.lastOwner; k.head = null; k.next = 0; } b.lastOwner = own; o.cmd.act = o.isMe ? o.cmd.act : null; } }
    for (const s of G.skaters) {
      let k = b.sk[s.id]; if (!k) k = b.sk[s.id] = { next: G.rnd() * 0.15, tg: null, tvx: 0, tvy: 0, from: null, head: null, off: G.rnd() * 6 };
      if (s.isMe) continue;
      const them = s.team === 1, carrying = own === s.id;
      if (G.t >= k.next || !k.tg) {
        const step = s.role === 'G' ? 0.05 : them && !carrying ? lerp(0.26, 0.12, lv) : 0.13, old = k.tg, gap = Math.max(0.02, G.t - (k.last == null ? G.t - step : k.last));
        const tg = target(G, s); k.last = G.t; k.next = G.t + step * (0.85 + G.rnd() * 0.3); k.room = tg.room;
        if (old && s.role !== 'G') {                       // how the job itself is moving; ignore jumps
          const jx = (tg.x - old.x) / gap, jy = (tg.y - old.y) / gap, jump = Math.hypot(jx, jy) > 45;
          k.tvx = lerp(k.tvx, jump ? 0 : jx, 0.35); k.tvy = lerp(k.tvy, jump ? 0 : jy, 0.35);
        }
        k.tg = tg;
        if (carrying) { const act = decide(G, s, b, k); if (act) { s.cmd.act = act; b.dump = !!act.dump; } }
      }
      const pace = them ? lerp(0.84, 1, lv) : 1;
      steer(G, s, k, k.tg, carrying && s.x * C.dir(s.team) > 60 ? Math.min(pace, 0.85) : pace);
      // eyes: on the puck, with regular shoulder checks; the carrier looks where he is going
      const scan = Math.sin(G.t * 1.1 + k.off) > 0.8 && dist(s, G.puck) > 15 && s.role !== 'G', want = carrying ? ang(s, k.tg) : scan ? ang(s, C.netFor(C.dir(s.team) > 0 ? 1 : 0)) : ang(s, G.puck);
      s.look = wrap(s.look + clamp(wrap(want - s.look), -7 * dt, 7 * dt));
    }
  }
  root.AI = { think, target, post: G => brain(G).post || null, slot: (G, s) => brain(G).jobs[s.id] || null, phase: (G, team) => phase(G, brain(G), team), job: (G, s) => { const j = brain(G).jobs[s.id]; return j ? j.k : null; } };
})(typeof window === 'undefined' ? globalThis : window);
