// Off the Puck: physics, possession, shots, whistles. Engine.step(G, dt) moves everything from s.cmd. Tunables live in Engine.T.
(function (root) {
  const C = root.Core, { clamp, lerp, dist, ang, wrap, pol, dir, emit, NET_X, BLUE, NET_HALF, PASS_SPEED, SHOT_SPEED, REACH } = C;
  const T = {
    top: 27, topCarry: 24, topGoalie: 12, accel: 18, brake: 28, goalieAccel: 45, meSnap: 1.2, scrub: 0.3, turn: 8,
    body: 1.5, stick: 3,
    passDrag: 0.1, looseDrag: 0.45, passNoise: 0.012, passCool: 0.3, catchP: 0.97,
    laneSquare: 0.95, laneEdge: 0.3, cleanPick: 0.75,       // interception chance: puck straight at the body / at full stick reach
    pokeR: 5.5, pokeFront: 1.8, pokeSide: 1.1, pokeBehind: 0.35, pokeBuild: 0.35, pokeClean: 0.45, // chances per second
    goalNear: 0.33, goalFar: 0.085, nearD: 20, farD: 52, crossMul: 1.4, screenMul: 1.35, crossY: 18, crossT: 1.2,
    blockR: 1.9, blockP: 0.65, freezeP: 0.4, playOn: 6
  };
  const NET_BACK = NET_X + 3.7;
  const lvl = (G, s, a, b) => s.team === 1 ? lerp(a, b, (clamp(G.level, 1, 10) - 1) / 9) : 1;
  const stickPos = s => C.inside(pol(s, s.face, s.role === 'G' ? 2 : T.stick), 0.5);
  const nearFoe = (G, s) => Math.min(99, ...C.foes(G, s).map(f => dist(f, s)));

  function end(G, type, data = {}) { if (G.over) return; G.over = { type, ...data }; emit(G, 'over', { reason: type }); }

  /* ---- skating ---- */
  function skate(G, s, dt) {
    const p = G.puck, gk = s.role === 'G', has = p.owner === s.id, d = dir(s.team), px = s.x;
    let mx = +s.cmd.mx || 0, my = +s.cmd.my || 0; const m = Math.hypot(mx, my); if (m > 1) { mx /= m; my /= m; }
    const hold = !gk && !s.isMe && !has && p.x * d <= BLUE;   // AI may not enter the zone ahead of the puck
    if (hold && G.possession === s.team && s.x * d > BLUE) { mx = -d; my *= 0.3; } // tag up
    const top = gk ? T.topGoalie : has ? T.topCarry : T.top, k = s.isMe ? T.meSnap : 1;
    const dx = mx * top - s.vx, dy = my * top - s.vy, need = Math.hypot(dx, dy), sp = Math.hypot(s.vx, s.vy);
    if (need > 1e-6) {
      // blend from push-off to edge braking depending on how much the change opposes current motion
      const opp = sp > 1 ? clamp(-(dx * s.vx + dy * s.vy) / (need * sp), 0, 1) : 0, side = sp > 1 ? Math.abs(dx * s.vy - dy * s.vx) / (need * sp) : 0;
      const a = (gk ? T.goalieAccel : lerp(T.accel, T.brake, Math.max(opp, side * 0.8))) * k * dt, q = Math.min(1, a / need);
      s.vx += dx * q; s.vy += dy * q;
      if (!gk && sp > 6 && m > 0.1) { const c = 1 - T.scrub * side * clamp(need / 20, 0, 1) * dt; s.vx *= c; s.vy *= c; }
    }
    s.x += s.vx * dt; s.y += s.vy * dt;
    let want = s.face; const v = Math.hypot(s.vx, s.vy);
    if (typeof s.cmd.face === 'number') want = s.cmd.face; else if (gk) want = ang(s, p); else if (m > 0.15 && v < 8) want = Math.atan2(my, mx); else if (v > 2) want = Math.atan2(s.vy, s.vx);
    s.face = wrap(s.face + clamp(wrap(want - s.face), -T.turn * dt, T.turn * dt));
    if (hold && px * d <= BLUE && s.x * d > BLUE - 0.3) { s.x = (BLUE - 0.3) * d; s.vx = 0; }
    s.cool = Math.max(0, s.cool - dt);
  }
  function outOfNet(o, r) {               // push a circle out of either net; returns the surface normal if it touched
    const sx = Math.sign(o.x) || 1, x = Math.abs(o.x), a = NET_X - r, b = NET_BACK + r, h = NET_HALF + r;
    if (x <= a || x >= b || Math.abs(o.y) >= h) return null;
    const f = x - a, k = b - x, w = h - Math.abs(o.y), sy = Math.sign(o.y) || 1;
    if (w <= f && w <= k) { o.y = sy * h; return { x: 0, y: sy }; }
    if (f < k) { o.x = sx * a; return { x: -sx, y: 0 }; }
    o.x = sx * b; return { x: sx, y: 0 };
  }
  const stopInto = (s, n) => { const v = s.vx * n.x + s.vy * n.y; if (v < 0) { s.vx -= v * n.x; s.vy -= v * n.y; } };
  function collide(G) {
    const S = G.skaters;
    for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) {
      const a = S[i], b = S[j], d = dist(a, b), min = T.body * 2; if (d >= min) continue;
      const nx = d > 0.01 ? (b.x - a.x) / d : 1, ny = d > 0.01 ? (b.y - a.y) / d : 0;
      const wa = a.role === 'G' ? 0.1 : b.role === 'G' ? 0.9 : 0.5, ov = min - d;
      a.x -= nx * ov * wa; a.y -= ny * ov * wa; b.x += nx * ov * (1 - wa); b.y += ny * ov * (1 - wa);
      const c = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      if (c > 0) { a.vx -= nx * c * wa; a.vy -= ny * c * wa; b.vx += nx * c * (1 - wa); b.vy += ny * c * (1 - wa); }
    }
    for (const s of S) {
      const n = outOfNet(s, 1.2); if (n) stopInto(s, n);
      const q = C.inside(s, 1.5), dx = q.x - s.x, dy = q.y - s.y, d = Math.hypot(dx, dy);
      if (d > 1e-6) { s.x = q.x; s.y = q.y; stopInto(s, { x: dx / d, y: dy / d }); }
    }
  }

  /* ---- possession ---- */
  function take(G, s, type, data) {
    const p = G.puck;
    p.owner = p.last = s.id; p.kind = 'carried'; p.target = null; p.vx = p.vy = 0; p.shot = p.seen = null;
    G.possession = s.team; s.gotT = G.t; s.heat = 0; s.cross = false;
    emit(G, type, { by: s.id, ...data });
  }
  function loose(G, vx, vy) { Object.assign(G.puck, { owner: null, kind: 'loose', target: null, vx, vy, shot: null, seen: null }); }
  function release(G, s, a) {
    const p = G.puck, to = { x: +a.x || 0, y: +a.y || 0 };
    s.cool = T.passCool; p.owner = null; p.last = s.id; p.seen = {}; p.t0 = G.t; p.from = { x: p.x, y: p.y };
    if (a.type === 'pass') {
      const d = dist(p, to), v = clamp(40 + d, 40, PASS_SPEED), h = ang(p, to) + (G.rnd() - 0.5) * 2 * T.passNoise;
      const tgt = C.byId(G, a.to) || C.mates(G, s).sort((m, n) => dist(m, to) - dist(n, to))[0];
      Object.assign(p, { kind: 'pass', target: tgt ? tgt.id : null, vx: Math.cos(h) * v, vy: Math.sin(h) * v, eta: G.t + d / v });
      emit(G, 'pass', { from: s.id, to: p.target, x: to.x, y: to.y });
    } else {
      const n = C.netFor(s.team), x = goalChance(G, s), on = G.rnd() > x.miss, sg = G.rnd() < 0.5 ? -1 : 1;
      const y = on ? (typeof a.y === 'number' ? clamp(a.y, -2.5, 2.5) : sg * (0.8 + G.rnd() * 1.7)) : sg * (NET_HALF + 0.8 + G.rnd() * 3), h = ang(p, { x: n.x, y });
      Object.assign(p, { kind: 'shot', target: null, vx: Math.cos(h) * SHOT_SPEED, vy: Math.sin(h) * SHOT_SPEED, shot: { by: s.id, team: s.team, p: x.p, done: false } });
      emit(G, 'shot', { by: s.id });
    }
  }
  // Chance that a shot from here beats a goalie who is set, given it is on net and not blocked.
  function goalChance(G, s) {
    const n = C.netFor(s.team), d = dist(G.puck, n), a = Math.abs(Math.atan2(G.puck.y, (n.x - G.puck.x) * dir(s.team)));
    let total = d > 75 ? 0.01 : lerp(T.goalNear, T.goalFar, clamp((d - T.nearD) / (T.farD - T.nearD), 0, 1));
    if (d < 14) total += 0.05;
    total *= lerp(1, 0.25, clamp((a - 0.6) / 0.8, 0, 1));
    if (s.cross && G.t - s.gotT < T.crossT) total *= T.crossMul;
    const scr = G.skaters.some(o => o !== s && o.role !== 'G' && dist(o, n) < 16 && dist(o, n) < d - 6 && Math.abs(wrap(ang(G.puck, o) - ang(G.puck, n))) * dist(o, G.puck) < 3.5);
    if (scr && d > 22) total *= T.screenMul;
    const miss = lerp(0.12, 0.28, clamp(d / 60, 0, 1));
    return { p: clamp(total / (1 - miss), 0, 0.75), miss, total };
  }

  /* ---- free puck ---- */
  function moveFree(G, dt) {
    const p = G.puck, sp0 = Math.hypot(p.vx, p.vy), n = Math.max(1, Math.ceil(sp0 * dt / 0.8)), h = dt / n;
    for (let i = 0; i < n && !p.owner && !G.over; i++) {
      const ox = p.x, sx = Math.sign(p.x) || 1;
      p.x += p.vx * h; p.y += p.vy * h;
      if (p.kind === 'shot' && goalieTry(G)) return;
      if (Math.abs(ox) <= NET_X && Math.abs(p.x) > NET_X && Math.abs(p.y) < NET_HALF) {
        const by = C.byId(G, p.last), team = sx > 0 ? 0 : 1;
        if (by && by.team === team) {
          p.vx = p.vy = 0; p.x = sx * (NET_X + 1.5); emit(G, 'goal', { team, by: by.id });
          return end(G, team === 0 ? 'goal' : 'goalAgainst', { by: by.id });
        }
      }
      let nrm = Math.abs(p.x) > NET_X || Math.abs(p.y) >= NET_HALF ? outOfNet(p, 0.3) : null;  // the open front lets pucks in
      const q = C.inside(p, 0.5), dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy);
      if (d > 1e-6) { p.x = q.x; p.y = q.y; nrm = { x: dx / d, y: dy / d }; }
      if (nrm) {
        const v = p.vx * nrm.x + p.vy * nrm.y;
        if (v < 0) {
          const tx = p.vx - v * nrm.x, ty = p.vy - v * nrm.y; p.vx = tx * 0.9 - v * 0.5 * nrm.x; p.vy = ty * 0.9 - v * 0.5 * nrm.y;
          if (v < -8) emit(G, 'bounce', { x: p.x, y: p.y });
          if (p.kind === 'shot' || v < -20) loose(G, p.vx, p.vy);
        }
      }
      if (p.kind === 'pass') alongPass(G); else if (p.kind === 'shot') blocks(G);
    }
    if (p.owner || G.over) return;
    const f = Math.exp(-(p.kind === 'loose' ? T.looseDrag : p.kind === 'pass' ? T.passDrag : 0.05) * dt); p.vx *= f; p.vy *= f;
    if (p.kind === 'pass' && (G.t > p.eta + 0.45 || Math.hypot(p.vx, p.vy) < 18)) loose(G, p.vx, p.vy);
    if (p.kind === 'loose') pickup(G, dt);
  }
  // True once, when the puck stops getting closer to s: that is the moment s can play it.
  function closest(G, s) {
    const p = G.puck, w = (p.x - s.x) * (p.vx - s.vx) + (p.y - s.y) * (p.vy - s.vy);
    if (w < 0) { if (p.seen[s.id] == null) p.seen[s.id] = 1; return false; }
    if (p.seen[s.id] === 1) { p.seen[s.id] = 2; return true; }
    return false;
  }
  function alongPass(G) {
    const p = G.puck, passer = C.byId(G, p.last);
    for (const s of G.skaters) {
      if (s === passer && s.cool > 0) continue;
      const d = dist(s, p), reach = s.role === 'G' ? 3 : REACH, near = closest(G, s);
      if (d > reach || s.cool > 0) continue;
      const mate = s.team === passer.team;
      if (s.id === p.target || (mate && s === passer)) {
        if (d > 2.6 && !near) continue;
        if (G.rnd() < T.catchP) { const y0 = p.from.y; take(G, s, 'catch', { from: passer.id }); s.cross = Math.abs(p.y - y0) > T.crossY && y0 * p.y < 0; }
        else { s.cool = 0.25; loose(G, p.vx * 0.3 + s.vx * 0.5, p.vy * 0.3 + s.vy * 0.5); }
        return;
      }
      if (!near) continue;
      if (mate) { if (d < 2.5 && s.role !== 'G' && G.rnd() < 0.5) return take(G, s, 'catch', { from: passer.id }); continue; }
      let c = lerp(T.laneSquare, T.laneEdge, clamp((d - 0.8) / (reach - 0.8), 0, 1)) * lvl(G, s, 0.8, 1.05);
      c *= clamp((G.t - p.t0) / 0.22, 0.35, 1);                              // no time to react right off the stick
      if (Math.abs(wrap(ang(s, p.from) - s.face)) > 1.9) c *= 0.45;          // back turned to the passer
      if (s.role === 'G') c *= 0.6;
      if (G.rnd() > c) continue;
      if (G.rnd() < T.cleanPick) { take(G, s, 'intercept', { from: passer.id }); if (s.role === 'G') cover(G, s); }
      else { const a = Math.atan2(p.vy, p.vx) + (G.rnd() - 0.5) * 2.4, v = 14 + G.rnd() * 14; p.last = s.id; emit(G, 'bounce', { x: p.x, y: p.y }); loose(G, Math.cos(a) * v, Math.sin(a) * v); }
      return;
    }
  }
  function blocks(G) {
    const p = G.puck, sh = p.shot; if (sh.done) return;
    for (const s of G.skaters) {
      if (s.id === sh.by || s.role === 'G' || !closest(G, s)) continue;
      const d = dist(s, p); if (d > T.blockR) continue;
      if (G.rnd() > (s.team === sh.team ? 0.15 : T.blockP * lerp(1, 0.6, d / T.blockR))) continue;
      const a = Math.atan2(-p.vy, -p.vx) + (G.rnd() - 0.5) * 2.6, v = 12 + G.rnd() * 18;
      emit(G, 'block', { by: s.id }); s.cool = 0.2; return loose(G, Math.cos(a) * v, Math.sin(a) * v);
    }
  }
  function goalieTry(G) {
    const p = G.puck, sh = p.shot; if (!sh || sh.done) return false;
    const sx = sh.team === 0 ? 1 : -1, g = G.skaters.find(s => s.role === 'G' && s.team !== sh.team);
    const gx = g.x * sx, home = gx > 70 && gx < NET_X, plane = home ? gx - 1.5 : NET_X - 0.5;
    if (p.vx * sx <= 0 || p.x * sx < plane) return false;
    sh.done = true;
    const yNet = p.y + p.vy * Math.max(0, (NET_X - p.x * sx) / Math.abs(p.vx));
    if (Math.abs(yNet) >= NET_HALF || Math.abs(p.x) > NET_X) return false;   // wide
    const off = home ? Math.abs((g.x - p.x) * p.vy - (g.y - p.y) * p.vx) / (Math.hypot(p.vx, p.vy) || 1) : 9;                              // how far the goalie is off the shot line
    if (G.rnd() < Math.max(sh.p, lerp(sh.p, 0.92, clamp((off - 2.2) / 3.5, 0, 1)))) return false;
    emit(G, 'save', { by: g.id });
    const crowd = nearFoe(G, g) < 25;
    if (crowd && G.rnd() > T.freezeP) {
      const a = (sx > 0 ? Math.PI : 0) + (G.rnd() - 0.5) * 2.6, v = 12 + G.rnd() * 20;
      p.last = g.id; g.cool = 0.5; loose(G, Math.cos(a) * v, Math.sin(a) * v); emit(G, 'rebound', { by: g.id }); return true;
    }
    take(G, g, 'pickup'); if (crowd && G.t > T.playOn) end(G, 'freeze', { by: g.id });
    return true;
  }
  const cover = (G, g) => { if (nearFoe(G, g) < 12 && G.t > T.playOn) end(G, 'freeze', { by: g.id }); };
  function pickup(G, dt) {
    const p = G.puck, sp = Math.hypot(p.vx, p.vy); let best = null, bd = 99;
    for (const s of G.skaters) {
      if (s.cool > 0) continue;
      const d = dist(s, p) + G.rnd() * 0.8; if (d < bd && dist(s, p) < (s.role === 'G' ? 3 : REACH)) { bd = d; best = s; }
    }
    if (!best) return;
    const rel = Math.hypot(p.vx - best.vx, p.vy - best.vy);
    if (G.rnd() > 1 - Math.exp(-lerp(11, 3, clamp(rel / 60, 0, 1)) * dt)) return;
    take(G, best, 'pickup'); if (best.role === 'G') cover(G, best);
  }
  function poke(G, o, dt) {
    if (o.role === 'G' || G.t - (o.gotT == null ? -9 : o.gotT) < 0.25) return;
    let any = false;
    for (const f of C.foes(G, o)) {
      const d = dist(f, o); if (d > T.pokeR) continue;
      any = true;
      const a = Math.abs(wrap(ang(o, f) - o.face)), base = a < 0.9 ? T.pokeFront : a < 1.9 ? T.pokeSide : T.pokeBehind;
      const facing = Math.abs(wrap(ang(f, G.puck) - f.face)) < 1.3 ? 1 : 0.4;
      const rate = base * facing * lerp(1.3, 0.6, clamp((d - 3) / 1.5, 0, 1)) * clamp((o.heat || 0) / T.pokeBuild, 0, 1) * (1 + (o.heat || 0) * 0.7) * lvl(G, f, 0.6, 1.15);
      if (f.cool > 0 || G.rnd() > 1 - Math.exp(-rate * dt)) continue;
      o.cool = 0.5; o.heat = 0;
      if (G.rnd() < T.pokeClean) return take(G, f, 'steal', { from: o.id });
      const h = ang(f, G.puck) + (G.rnd() - 0.5) * 1.6, v = 10 + G.rnd() * 12;
      G.puck.last = f.id; emit(G, 'steal', { by: f.id, from: o.id, loose: true }); return loose(G, Math.cos(h) * v, Math.sin(h) * v);
    }
    o.heat = clamp((o.heat || 0) + (any ? dt : -dt * 2), 0, 3);
  }
  function carry(G, o, dt) {
    const p = G.puck, q = stickPos(o), k = 1 - Math.exp(-22 * dt);
    p.x = lerp(p.x + o.vx * dt, q.x, k); p.y = lerp(p.y + o.vy * dt, q.y, k); Object.assign(p, C.inside(p, 0.5)); outOfNet(p, 0.3); p.vx = o.vx; p.vy = o.vy;
  }

  function acts(G) {
    for (const s of G.skaters) {
      let a = s.cmd.act; s.cmd.act = null;
      if (s.isMe) {                                  // a tap just before the puck arrives still counts (one-touch)
        if (a && G.puck.owner !== s.id && G.puck.target === s.id) s.buf = { a, t: G.t };
        if (!a && s.buf && G.t - s.buf.t < 0.4 && G.puck.owner === s.id) a = s.buf.a;
        if (G.puck.owner === s.id) s.buf = null;
      }
      if (G.puck.owner !== s.id) continue;
      if (!a && s.role === 'G' && G.t - (s.gotT || 0) > 0.8) {   // goalies move it on by themselves
        const m = C.mates(G, s).map(m => ({ m, v: C.openness(G, m).open })).sort((x, y) => y.v - x.v)[0].m;
        a = { type: 'pass', x: m.x + m.vx * 0.4, y: m.y + m.vy * 0.4, to: m.id };
      }
      if (a && (a.type === 'pass' || a.type === 'shoot')) release(G, s, a);
    }
  }

  function step(G, dt) {
    if (G.over) return;
    G.t += dt;
    const p = G.puck, px = p.x;
    acts(G);
    for (const s of G.skaters) skate(G, s, dt);
    collide(G);
    const o = C.carrier(G);
    if (o) { carry(G, o, dt); poke(G, o, dt); } else moveFree(G, dt);
    if (G.over) return;
    if (px <= BLUE && p.x > BLUE && G.possession === 0 && p.owner !== G.me.id && G.me.x > BLUE + 1) { emit(G, 'offside', { by: G.me.id }); return end(G, 'offside', { by: G.me.id }); }
    const flying = p.kind === 'pass' || p.kind === 'shot';
    if (G.t >= G.limit && (!flying || G.t > G.limit + 3)) end(G, 'time');
  }
  root.Engine = { step, T, goalChance };
})(typeof window === 'undefined' ? globalThis : window);
