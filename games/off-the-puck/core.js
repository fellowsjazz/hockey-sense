// Off the Puck: shared geometry, state shape and the hockey reads that both the AI and the scoring use.
// Units: feet, seconds, radians. Rink x -100..100, y -42.5..42.5. Team 0 (us, red) ALWAYS attacks +x. Team 1 (black) attacks -x.
(function (root) {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, k) => a + (b - a) * k;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), ang = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), pol = (p, a, r) => ({ x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r });
  const NET_X = 89, BLUE = 25, NET_HALF = 3, PASS_SPEED = 62, SHOT_SPEED = 105, REACH = 4;
  const dir = team => team === 0 ? 1 : -1;              // attacking direction in x
  const netFor = team => ({ x: NET_X * dir(team), y: 0 }); // the net this team shoots at
  const ownNet = team => netFor(1 - team);

  // Keep a point on the ice, rounded corners included.
  function inside(p, m = 1.5) {
    let x = clamp(p.x, -100 + m, 100 - m), y = clamp(p.y, -42.5 + m, 42.5 - m);
    const r = 28 - m, ax = Math.abs(x) - 72, ay = Math.abs(y) - 14.5, d = Math.hypot(ax, ay);
    if (ax > 0 && ay > 0 && d > r) { x = Math.sign(x) * (72 + ax / d * r); y = Math.sign(y) * (14.5 + ay / d * r); }
    return { x, y };
  }
  function rng(seed) { let s = seed >>> 0; return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  function skater(id, team, role, x, y) {
    return { id, team, role, x, y, vx: 0, vy: 0, face: team ? Math.PI : 0, look: team ? Math.PI : 0, isMe: false,
      cmd: { mx: 0, my: 0, act: null }, cool: 0 };
  }
  // ids: us0..us4 + usG, them0..them4 + themG. roles in order: C, LW, RW, LD, RD, G
  const ROLES = ['C', 'LW', 'RW', 'LD', 'RD'];
  // spots: { us:{C:[x,y],LW:..,RW:..,LD:..,RD:..,G?}, them:{...}, puck:{owner:'us:LD'} or {x,y,vx,vy} }
  function newGame({ spots, meRole = 'C', level = 1, seed = 1, situation = '', limit = 30 }) {
    const G = { t: 0, level, situation, limit, rnd: rng(seed), skaters: [], me: null, puck: { x: 0, y: 0, vx: 0, vy: 0, owner: null, last: null, target: null, kind: 'loose' },
      possession: null, events: [], callT: -9, memory: {}, over: null };
    ['us', 'them'].forEach((side, team) => {
      ROLES.forEach((r, i) => G.skaters.push(skater(side + i, team, r, ...spots[side][r])));
      G.skaters.push(skater(side + 'G', team, 'G', ...(spots[side].G || [-dir(team) * 85, 0])));
    });
    G.me = G.skaters.find(s => s.team === 0 && s.role === meRole); G.me.isMe = true;
    if (spots.puck.owner) { const [sd, r] = spots.puck.owner.split(':'), o = G.skaters.find(s => s.team === (sd === 'us' ? 0 : 1) && s.role === r); G.puck.owner = G.puck.last = o.id; G.possession = o.team; Object.assign(G.puck, pol(o, o.face, 3)); }
    else Object.assign(G.puck, spots.puck);
    for (const s of G.skaters) s.look = s.face = ang(s, G.puck);
    updateVision(G);
    return G;
  }
  const byId = (G, id) => id == null ? null : G.skaters.find(s => s.id === id) || null;
  const carrier = G => byId(G, G.puck.owner);
  const mates = (G, s) => G.skaters.filter(o => o.team === s.team && o !== s && o.role !== 'G');
  const foes = (G, s) => G.skaters.filter(o => o.team !== s.team && o.role !== 'G');
  const emit = (G, type, data = {}) => { const e = { t: G.t, type, ...data }; G.events.push(e); return e; };

  // What my player can see: a cone around the eyes plus a short "feel" radius.
  const FEEL = 9, halfFov = level => lerp(1.15, 0.8, (clamp(level, 1, 10) - 1) / 9);
  const sees = (G, p) => dist(G.me, p) < FEEL || Math.abs(wrap(ang(G.me, p) - G.me.look)) < halfFov(G.level);
  function updateVision(G) { for (const s of [...G.skaters, G.puck]) { const id = s.id || 'puck'; if (s === G.me || sees(G, s)) G.memory[id] = { x: s.x, y: s.y, vx: s.vx, vy: s.vy, t: G.t }; } }

  /* ---- hockey reads: each returns 0..1 ---- */
  // Is a pass from a to b (points) clear of the defenders? Defenders close at ~10 ft/s while the puck travels.
  function lane(G, a, b, defenders) {
    const d = dist(a, b) || 1, ux = (b.x - a.x) / d, uy = (b.y - a.y) / d; let gap = 99, who = null;
    for (const f of defenders) {
      const s = clamp((f.x - a.x) * ux + (f.y - a.y) * uy, 0, d), t = s / PASS_SPEED;
      if (s < 1.5) continue;
      const g = Math.hypot(a.x + ux * s - f.x - f.vx * t * 0.7, a.y + uy * s - f.y - f.vy * t * 0.7) - REACH - 5 * t;
      if (g < gap) { gap = g; who = f; }
    }
    return { p: 1 / (1 + Math.exp(-(gap - 1) / 1.6)), gap, who };
  }
  // Time and space at a spot: 0 with a defender on top, 1 with 18+ ft.
  const space = (p, defenders) => clamp((Math.min(60, ...defenders.map(f => dist({ x: f.x + f.vx * 0.3, y: f.y + f.vy * 0.3 }, p))) - 4) / 14, 0, 1);
  // How dangerous is having the puck here for `team`? Slot ~1, point ~0.45, own end ~0.1.
  function danger(p, team) {
    const n = netFor(team), d = dist(p, n), x = p.x * dir(team);
    if (x > NET_X) return 0.3;
    if (x < BLUE) return lerp(0.05, 0.4, clamp((x + 100) / 125, 0, 1));
    const a = Math.abs(Math.atan2(p.y, NET_X - x));
    return clamp(1.12 - d / 75, 0.35, 1) * lerp(1, 0.6, clamp((a - 0.6) / 0.8, 0, 1));
  }
  // How good an option is a player at p (default: where s is) for the puck at `from`?
  function openness(G, s, p = s, from = G.puck) {
    const F = foes(G, s), l = lane(G, from, p, F), sp = space(p, F), d = dist(from, p);
    const range = d < 10 ? d / 10 : d > 85 ? 0.3 : lerp(1, 0.3, clamp((d - 55) / 30, 0, 1));
    const open = l.p * lerp(0.35, 1, sp) * range;
    return { open, lane: l.p, space: sp, range, danger: danger(p, s.team), value: open * lerp(0.45, 1, danger(p, s.team)), who: l.who };
  }
  const zone = (x, team) => { const k = x * dir(team); return k > BLUE ? 'off' : k < -BLUE ? 'def' : 'neutral'; };

  root.Core = { clamp, lerp, dist, ang, wrap, pol, NET_X, BLUE, NET_HALF, PASS_SPEED, SHOT_SPEED, REACH, FEEL, ROLES, dir, netFor, ownNet, inside, rng, newGame, byId, carrier, mates, foes, emit, halfFov, sees, updateVision, lane, space, danger, openness, zone };
})(typeof window === 'undefined' ? globalThis : window);
