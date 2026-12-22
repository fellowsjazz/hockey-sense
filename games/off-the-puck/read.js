// Off the Puck: the coach. Rates where I am without the puck against what I could have reached, then explains it.
(function (root) {
  const C = root.Core, { clamp, lerp, dist, ang, wrap } = C;
  const HZ = 1 / 6, FHZ = 1 / 15;
  const NAME = { C: 'your center', LW: 'your left wing', RW: 'your right wing', LD: 'your left D', RD: 'your right D', G: 'your goalie' };
  const isD = s => s.role === 'LD' || s.role === 'RD';
  const avg = (a, f) => a.length ? a.reduce((n, x) => n + f(x), 0) / a.length : 0;
  const ft = n => Math.max(5, Math.round(n / 5) * 5);
  const segD = (p, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, k = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1); return Math.hypot(p.x - a.x - dx * k, p.y - a.y - dy * k); };
  const fall = (d, full, none) => clamp((none - d) / (none - full), 0, 1);     // 1 up to `full` ft, 0 from `none` ft
  const reach = (s, p) => { const d = dist(s, p) || 1; return d / 24 - ((s.vx * (p.x - s.x) + s.vy * (p.y - s.y)) / d) / 70; }; // rough time to get there

  function modeOf(G) {
    const pk = G.puck;
    if (pk.owner === G.me.id) return 'puck';
    if (pk.owner) return C.byId(G, pk.owner).team === 0 ? 'open' : 'cover';
    if (pk.kind === 'pass' && G.possession != null) return pk.target === G.me.id ? 'puck' : G.possession === 0 ? 'open' : 'cover';
    if (pk.kind === 'shot' && G.possession != null) return G.possession === 0 ? 'open' : 'cover';
    return 'loose';
  }

  /* ---- what the situation asks for (worked out once per reading) ---- */
  function context(G, mode) {
    const me = G.me, mates = C.mates(G, me), foes = C.foes(G, me), pk = { x: G.puck.x, y: G.puck.y }, from = C.carrier(G) || G.puck;
    const c = { mode, mates, foes, pk, from, net: C.ownNet(0) };
    if (mode === 'open') {
      c.press = Math.min(99, ...foes.map(f => dist(f, from)));
      const fw = mates.filter(m => !isD(m));
      c.rank = mates.filter(m => m !== from && dist(m, from) < dist(me, from)).length; // 0 or 1: one of the two closest helpers
      c.highFree = !isD(me) && pk.x > 45 && fw.every(m => m.x > 66 || dist(m, from) < 4);
    }
    const order = [me, ...mates].sort((a, b) => reach(a, from) - reach(b, from));
    c.first = order[0] === me; c.firstMate = order.find(s => s !== me);
    if (mode === 'cover') {
      // Teammates each pick up the nearest dangerous man; whoever is left matters most for me.
      const free = mates.filter(m => c.first || m !== c.firstMate);
      c.checks = foes.filter(f => f.id !== G.puck.owner).map(f => ({ f, w: C.danger(f, 1) * lerp(1, 0.45, clamp((dist(f, pk) - 50) / 50, 0, 1)) }))
        .sort((a, b) => b.w - a.w);
      for (const k of c.checks) {
        const i = free.reduce((b, m, i) => { const d = dist(m, k.f); return d < 13 && dist(m, c.net) < dist(k.f, c.net) + 4 && (b < 0 || d < dist(free[b], k.f)) ? i : b; }, -1);
        k.taken = i >= 0; if (k.taken) free.splice(i, 1);
      }
    }
    return c;
  }

  /* ---- how good is it for me to stand at p? {q 0..1, ...facts} ---- */
  function rate(G, c, p) {
    const me = G.me, d = dist(p, c.from);
    if (c.mode === 'open') {
      const o = C.openness(G, me, p, c.from), crowd = Math.min(99, ...c.mates.filter(m => m !== c.from).map(m => dist(m, p)));
      const near = c.press < 12, support = c.rank > 1 && c.tgt ? fall(dist(p, c.tgt), 8, 32) : near && d < 9 ? clamp((d - 3) / 6, 0, 1) : !near && d < 15 ? clamp((d - 5) / 10, 0, 1) : fall(d, near ? 38 : 48, near ? 75 : 90);
      const offside = p.x > C.BLUE && c.pk.x < C.BLUE, netFront = c.pk.x > C.BLUE && p.x > 74 && p.x < 88.5 && Math.abs(p.y) < 9;
      const high = c.highFree && p.x > 32 && p.x < 66 && Math.abs(p.y) < 22;
      let q = 0.6 * o.lane * lerp(0.4, 1, o.space) + 0.25 * support + 0.15 * o.danger;
      if (netFront && !isD(me)) q = Math.max(q, 0.72);         // a screen and a rebound stick are useful even when covered
      if (high) q = Math.max(q, 0.68);                         // third man high: safe if it turns over
      if (isD(me)) q *= lerp(1, 0.45, clamp((p.x - c.pk.x + 5) / 30, 0, 1)); // D stay behind the play
      if (crowd < 12) q *= lerp(0.55, 1, clamp((crowd - 4) / 8, 0, 1));
      if (offside) q *= 0.25;
      return { q, d, danger: o.danger, open: o.lane * lerp(0.4, 1, o.space), lane: o.lane, space: o.space, support, crowd, netFront, high, offside, near, helper: c.rank < 2 };
    }
    const goal = dist(c.from, c.net) - dist(p, c.net);         // ft I am closer to our net than the puck is
    const home = clamp((goal + 6) / 12, 0, 1);
    if (c.mode === 'loose') {
      if (c.first) return { q: fall(d, 5, 40), d, home, first: true };
      const s = d < 14 ? clamp((d - 3) / 11, 0, 1) : fall(d, 35, 75);
      return { q: s * lerp(0.6, 1, home), d, home, first: false };
    }
    if (c.first) { // first man: arrive from the net side
      const side = fall(segD(p, c.from, c.net), 5, 18);
      return { q: fall(d, 7, 45) * lerp(0.5, 1, side) , d, home: side, first: true, chase: false };
    }
    let best = null;
    for (const k of c.checks) {
      const inLane = fall(segD(p, c.from, k.f), 4, 13), tight = fall(dist(p, k.f), 8, 26);
      const side = clamp((dist(k.f, c.net) - dist(p, c.net) + 5) / 7, 0, 1);
      const q = (0.45 * inLane + 0.55 * tight) * lerp(0.35, 1, side) * lerp(0.55, 1, clamp(k.w / 0.75, 0, 1)) * (k.taken ? 0.6 : 1);
      if (!best || q > best.q) best = { q, inLane, tight, side, taken: k.taken, f: k.f, gap: dist(p, k.f), w: k.w };
    }
    // Filling the middle between puck and net is sound for anyone who isn't first.
    const slot = fall(segD(p, c.from, c.net), 6, 20) * fall(dist(p, { x: -72, y: 0 }), 20, 60) * 0.65;
    const chase = d < 11 && dist(c.firstMate, c.from) < 11;
    let q = Math.max(best ? best.q : 0, slot) * lerp(0.35, 1, home); if (chase) q *= 0.4;
    return { q, d, home, chase, first: false, slot, check: best };
  }

  function sample(G, tr, mode) {
    const me = G.me, c = context(G, mode), sp = Math.hypot(me.vx, me.vy);
    let tgt = null;
    if (root.AI && root.AI.target) { const g = root.AI.target(G, me); if (g && isFinite(g.x) && isFinite(g.y)) tgt = c.tgt = { x: g.x, y: g.y, why: g.why || '', tip: g.tip || '', reason: g.reason || '', hard: g.hard, job: !!g.job }; }
    const post = root.AI && root.AI.post ? root.AI.post(G) : null;
    const here = rate(G, c, me), soon = rate(G, c, C.inside({ x: me.x + me.vx * 0.5, y: me.y + me.vy * 0.5 }));
    let best = { x: me.x, y: me.y, q: here.q };
    for (const r of [9, 18, 28]) for (let a = 0; a < 8; a++) {
      const p = C.inside(C.pol(me, a * Math.PI / 4 + r, r)), q = rate(G, c, p).q - r * 0.002;
      if (q > best.q) best = { ...p, q };
    }
    const rel = clamp(Math.max(here.q, soon.q) / Math.max(best.q, 0.4), 0, 1);
    const aim = tgt || best, far = dist(me, aim);
    // Anywhere within about 12 ft of the spot is as good as the spot. When the job is a switch, staying home is nearly as good.
    const own = post && post.home && tgt && tgt.job && (post.kind === 'switch' || post.kind === 'rotate') ? 0.95 * fall(dist(me, post.home), 12, 38) : 0;
    const prox = Math.max(fall(far, 12, 38), own), head = far > 1 ? (me.vx * (aim.x - me.x) + me.vy * (aim.y - me.y)) / far : 0;
    const going = far > 5 ? clamp(head / 15, 0, 1) : 1;        // on the way there counts
    const v = value(rel, prox, going, here, tgt), there = v < 0.65 && tgt ? rate(G, c, tgt) : null;
    return { post, there, role: me.role, t: G.t, mode, v, rel, prox, going, far, sp, here, best, tgt, x: me.x, y: me.y, px: c.pk.x, py: c.pk.y,
      who: mode === 'open' && G.puck.owner ? C.byId(G, G.puck.owner).role : null, mate: c.firstMate && c.firstMate.role };
  }
  function value(rel, prox, going, here, tgt) {
    const place = tgt ? 0.4 * rel + 0.6 * prox : rel;
    let v = Math.max(place, 0.88 * prox, 0.8 * going * lerp(0.6, 1, Math.max(rel, prox)));
    if (here.offside) v = Math.min(v, 0.2);
    if (here.chase && prox < 0.6) v = Math.min(v, 0.35);
    return clamp(v, 0, 1);
  }

  /* ---- what is the one thing to say about this instant? ---- */
  function reason(s) {
    const h = s.here, ok = s.v >= 0.6;
    const go = !s.tgt || Math.hypot(s.tgt.x - s.px, s.tgt.y - s.py) < h.d; // is the sound job really to go at the puck?
    // Well away from the area this job covers: that is the point, more than the distance to the puck.
    const away = !ok && s.tgt && s.tgt.job && s.far > 35 && Math.hypot(s.tgt.x - s.px, s.tgt.y - s.py) > 35;
    if (s.mode === 'open') {
      if (h.offside) return 'offside';
      if (away) return 'away';
      if (ok) return h.netFront ? 'netfront' : h.high ? 'high' : h.open > 0.55 && h.d > 13 && h.d < 60 ? 'option' : s.going > 0.6 && s.far > 8 ? 'moving' : 'place';
      if (h.crowd < 11) return 'crowd';
      if (h.d < (h.near ? 7 : 12)) return 'ontop';
      if (h.d > 52 && h.helper) return 'far';
      if (h.lane < 0.4) return 'hidden';
      if (h.space < 0.3) return 'tight';
      return s.sp < 5 ? 'still' : 'spot';
    }
    if (s.mode === 'cover') {
      if (ok) return h.first ? (h.d < 14 ? 'press' : 'closing') : h.check && h.check.tight > 0.5 && h.check.side > 0.6 ? 'check' : h.check && h.check.inLane > 0.6 ? 'lane' : s.going > 0.6 && s.far > 8 ? 'back' : 'home';
      if (h.chase) return 'chase';
      if (h.first) return !go ? 'spot' : h.home < 0.4 && h.d < 20 ? 'angle' : 'gap';
      if (h.home < 0.4) return 'behind';
      if (h.check && h.check.gap < 26 && h.check.side < 0.5) return 'wrongside';
      return s.sp < 5 ? 'watch' : 'loosecheck';
    }
    if (ok) return h.first ? 'race' : 'backup';
    return h.first ? (go ? 'late' : 'spot') : h.d < 12 ? 'pile' : away || s.tgt && s.tgt.job ? 'away' : 'faraway';
  }
  const TIP = { away: 'Get back to your area', offside: 'Wait for the puck', netfront: 'Good. Stick down at the net', high: 'Good. Stay high', option: 'Good. You are open', moving: 'Good. Keep skating', place: 'Good spot',
    crowd: 'Give your teammate room', ontop: 'Give the puck some room', far: 'Get closer to the puck', hidden: 'Step out from behind him', tight: 'Lose your man', still: 'Move your feet', spot: 'Find better ice',
    press: 'Good. Stay on him', closing: 'Good. Keep closing', check: 'Good. Stay with your man', lane: 'Good. Pass is closed', back: 'Good. Keep coming back', home: 'Good. Stay on the net side',
    chase: 'He has help. Find someone', angle: 'Get between him and net', gap: 'You are closest. Go', behind: 'Get back toward your net', wrongside: 'Get on the net side', watch: 'Pick up a man', loosecheck: 'Get closer to a man',
    race: 'Good. Win the race', backup: 'Good. Back him up', late: 'You are closest. Go', pile: 'Back off and support', faraway: 'Close in and support', puck: 'Head up' };

  const place = p => { // plain name for a spot, seen from our net
    const y = Math.abs(p.y);
    if (p.x < -72 && y < 12) return 'in front of your net'; if (p.x < -45 && y < 20) return 'in the middle, close to your net';
    if (p.x < -25) return y > 24 ? 'along the boards in your end' : 'up high in your end'; return y > 24 ? 'along the boards' : 'in the middle of the ice';
  };
  function words(s, r) {
    const h = s.here, k = h.check, who = s.who ? NAME[s.who] : 'the puck', D = ft(h.d), way = s.tgt && s.tgt.why && s.far > 8 ? s.tgt.why : '';
    const say = (title, fact, fix) => ({ title, text: fact, go: way || fix || '' });
    const yes = (title, text) => ({ title, text });
    switch (r) {
      case 'offside': return say('Early at the blue line', 'You were over the blue line before the puck.', 'Curl along the line and go in with the puck.');
      case 'away': return say('Away from your area', `You were about ${ft(s.far)} ft from where your job was` + (s.mode === 'loose' ? ' while a teammate went for the puck.' : ' while your team had the puck.'), 'Get back to your area.');
      case 'crowd': return say('Two players, one spot', `A teammate was only about ${ft(h.crowd)} ft from you, so one defender could cover you both.`, 'Slide to open ice.');
      case 'ontop': return say('Too close to the puck', `You were about ${D} ft from ${who}, which brings your defender to the puck too.`, 'Leave enough room for a pass.');
      case 'far': return say('Too far to help', `You were about ${D} ft from ${who}` + (h.near ? `, with a defender close to ${s.who ? 'them' : 'it'}.` : '.'), 'Come close enough for a firm, easy pass.');
      case 'hidden': return say('Hidden behind a defender', `A defender could reach the pass from ${who} to you.`, 'A few strides to the side opens it up.');
      case 'tight': return say('Covered tight', 'The pass could get to you, but a defender was right there.', 'Change speed and slip into open ice.');
      case 'still': return say('Standing and waiting', 'You were nearly standing still while your team had the puck.', 'Better ice was a few strides away.');
      case 'spot': return say('Better ice nearby', 'There was a more useful spot than the one you were in.', 'Look for the open side.');
      case 'netfront': return yes('In front of the net', 'You were right by their net with the puck in their end. That is where you can block the goalie\'s view and reach rebounds.');
      case 'high': return yes('Third man high', 'No other forward without the puck was high, and you were. ' + (h.lane > 0.5 ? 'A pass could reach you, and you had' : 'That gives you') + ' a head start if the puck went the other way.');
      case 'option': return yes(h.near ? 'There when it got tight' : 'Open for a pass', `You were about ${D} ft from ${who} with a clear path for the pass` + (h.space > 0.6 ? ' and room to use it.' : '.') + (h.near ? ` A defender was close to ${who === 'the puck' ? 'the puck' : 'them'}, so that mattered.` : ''));
      case 'moving': return yes('Skating to good ice', 'You were already moving toward a more useful spot instead of waiting.');
      case 'place': return yes('In a sound spot', `You were about ${D} ft from ${who}, ` + (s.prox > 0.5 ? 'close to where your position should be.' : 'and few spots within reach were better.'));
      case 'chase': return say('Two on the puck', `${cap(NAME[s.mate])} was already on the puck carrier and you were there too.`, 'Leave him to it and take the next man.');
      case 'angle': return say('Wrong side of the puck', 'You were the closest one to the puck carrier, but not between him and your net.', 'Take the net side first, then close in.');
      case 'gap': return say('You were the closest', `You were the best placed to pressure the puck and he was about ${D} ft away.`, 'Close in from the net side.');
      case 'behind': return say('Caught up ice', 'The puck was closer to your net than you were.', 'Skate back through the middle first, then find a man.');
      case 'wrongside': return say('Wrong side of your man', 'The nearest man was closer to your net than you were.', 'Get between him and the net.');
      case 'watch': return say('Watching the puck', 'You were nearly standing still while they had the puck' + (k && k.gap > 12 && k.gap < 50 ? `, about ${ft(k.gap)} ft from the man you could best cover.` : '.'), 'Step between him and your net.');
      case 'loosecheck': return say('Too much room', k && k.gap < 60 ? `The man you could best cover was ${place(k.f0)}, about ${ft(k.gap)} ft from you.` : 'You were not close to anyone.', 'Move in so your stick can reach the pass.');
      case 'press': return yes('First man on the puck', `You were the closest one, and you got to about ${D} ft from him` + (h.home > 0.6 ? ' on the net side.' : '.'));
      case 'closing': return yes('Closing him down', s.going > 0.5 && s.sp > 5 ? 'You were the closest one to the puck carrier and you were skating toward good pressure.' : `You were the closest one to the puck carrier, about ${D} ft away` + (h.home > 0.6 ? ' and between him and your net.' : '.'));
      case 'check': return yes('Between your man and the net', `You were about ${ft(k.gap)} ft from the man ${place(k.f0)}, on the net side of him` + (k.inLane > 0.6 ? ', and close to the path of a pass to him.' : '.'));
      case 'lane': return yes('Closed the pass', `You stood in the path of a pass to the man ${place(k.f0)}.`);
      case 'back': return yes('Skating back hard', 'They had the puck and you were on your way to a sound spot, not coasting.');
      case 'home': return yes('Good side of the puck', h.home > 0.6 ? 'You left the puck to a teammate and stayed closer to your net than it was.' : s.prox > 0.5 ? 'You were close to where your position should be while they had the puck.' : 'They had the puck, and few spots within reach were better than yours.');
      case 'race': return yes('On the loose puck', s.going > 0.5 && s.sp > 5 && h.d >= 15 ? 'You were the closest one and you went for it.' : `You were the closest one, about ${D} ft away.`);
      case 'backup': return yes('Backing up the battle', `${cap(NAME[s.mate])} was closer to the loose puck, ` + (h.d < 42 ? `so you stayed about ${D} ft away, close enough to help.` : 'so you left it to him and held your spot.'));
      case 'late': return say('Your puck to win', `Nobody on your team was better placed for the loose puck, and you were about ${D} ft away.`, 'Go get it.');
      case 'pile': return say('Too close to the battle', 'A teammate was already closer to the loose puck and you were right there with him.', 'Back off 15 ft or so and be the outlet.');
      default: return say('Far from the loose puck', `A teammate was going for the puck and you were about ${D} ft away.`, 'Come within a pass of him.');
    }
  }
  // What the better spot gives you over where you were, what it costs, and how it fits your position.
  const list = a => a.length > 1 ? a.slice(0, 2).join(', and ') : a[0];
  function explain(s, w) {
    const h = s.here, t = s.there, out = [], P = s.post, T = s.tgt; if (!T) return out;
    if (w.go) out.push({ label: 'Better', text: w.go });
    if (t) {
      const g = [], l = [], a = h.check, b = t.check;
      if (s.mode === 'open') {
        if (h.offside && !t.offside) g.push('you stay onside');
        if (h.lane < 0.5 && t.lane > 0.6) g.push('a clear path for the pass');
        if (t.space - h.space > 0.25) g.push('more room before a defender gets to you');
        if (h.d > 45 && t.d < h.d - 12) g.push(`a shorter pass, about ${ft(t.d)} ft instead of ${ft(h.d)}`);
        if (t.high && !h.high) g.push('a forward stays high if the puck turns over');
        if (t.danger - h.danger > 0.15) g.push('a better place to score from');
        if (h.crowd < 12 && t.crowd > 16) g.push('one defender can no longer cover two of you');
        if (h.lane > 0.6 && t.lane < 0.45) l.push('the pass to you is harder there at first');
        else if (h.space - t.space > 0.3) l.push('you have less room there');
      } else if (s.mode === 'cover') {
        if (h.home < 0.5 && t.home > 0.6) g.push('you are between the puck and your net');
        if (t.first) { if (t.d < h.d - 8) g.push('you are close enough to take away his time'); }
        else {
          if (b && b.tight - (a ? a.tight : 0) > 0.25) g.push(`you are about ${ft(b.gap)} ft from a man you can cover`);
          if (b && b.inLane - (a ? a.inLane : 0) > 0.3) g.push('your stick can reach the pass to him');
          if (b && a && b.side - a.side > 0.3) g.push('you are on the net side of your man');
          if (a && a.tight > 0.6 && b && b.f !== a.f && b.tight < 0.9) l.push('you leave the man nearest you' + (a.taken ? ', but a teammate has him' : ''));
        }
      } else if (t.d < h.d - 8) { if (t.first) g.push('you get there first'); else if (t.d < 45) g.push('you are close enough to help'); }
      if (g.length) out.push({ label: 'You gain', text: cap(list(g)) + '.' + (T.reason && g.length < 2 ? ' ' + T.reason : '') });
      else if (T.reason) out.push({ label: 'Why', text: T.reason });
      if (l.length) out.push({ label: 'You give up', text: cap(l[0]) + '.' });
    }
    const k = kindOf(s), me = s.role === 'C' ? 'center' : NAME[s.role].slice(5), who = P && P.by && P.byD < 30 ? cap(NAME[P.by]) : '';
    out.push({ label: 'Your position', text: k === 'puck' ? `This takes you out of position, because the puck was yours to get. Go back to your area right after.`
      : k === 'help' ? 'Second man in helps from the net side, then goes back to position.'
      : k === 'first' ? `You were the closest, so pressuring the puck was your job.${who ? ` ${who} fills your usual area.` : ''}`
      : k === 'switch' ? (who ? `This is a switch. ${who} is covering your usual area, so you take the open job. Staying home also scores well.` : 'This is a switch. Staying in your usual area also scores well.')
      : k === 'rotate' ? `Forwards share these jobs by who gets there first, so this one can fall to any of you.${P.home ? ' Staying in your usual area also scores well.' : ''}`
      : `This is your area as the ${me}${s.far > 14 ? `, and you were about ${ft(s.far)} ft from it` : ''}. Anywhere inside the circle scores well.` });
    return out;
  }
  const kindOf = s => !s.tgt || !s.post ? 'home' : s.tgt.hard ? 'puck' : !s.tgt.job ? 'help' : s.post.kind;
  const cap = s => s[0].toUpperCase() + s.slice(1);

  /* ---- live tracking ---- */
  function start(G) {
    const tr = { live: { mode: modeOf(G), value: 0.5, tip: '' }, S: [], frames: [], nextS: 0, nextF: 0, tipT: -9, lastR: '', looks: 0, away: 0, ev: 0, catches: 0, scanned: 0, dt: 0, roster: G.skaters.map(s => ({ id: s.id, team: s.team, role: s.role, isMe: !!s.isMe })) };
    frame(tr, G); return tr;
  }
  const r2 = n => Math.round(n * 100) / 100;
  function frame(tr, G) {
    tr.frames.push({ t: r2(G.t), s: G.skaters.map(s => [r2(s.x), r2(s.y), r2(s.face), r2(s.look)]), p: [r2(G.puck.x), r2(G.puck.y)], owner: G.puck.owner, live: r2(tr.live.value) });
    tr.nextF = G.t + FHZ - 0.002;
  }
  function tick(tr, G, dt) {
    const mode = modeOf(G), live = tr.live;
    if (mode !== 'puck') { // a look = eyes well off the puck for a beat
      tr.off = (tr.off || 0) + dt;
      if (Math.abs(wrap(G.me.look - ang(G.me, G.puck))) > 0.7) { tr.away += dt; if (tr.away >= 0.2) { tr.lastLook = G.t; if (!tr.counted) { tr.looks++; tr.counted = true; } } }
      else { tr.away = 0; tr.counted = false; }
    }
    for (; tr.ev < G.events.length; tr.ev++) { const e = G.events[tr.ev]; if (e.type === 'catch' && e.by === G.me.id && e.t > 1) { tr.catches++; if (tr.lastLook != null && e.t - tr.lastLook < 2) tr.scanned++; } }
    live.mode = mode;
    if (G.t >= tr.nextS && !G.over) {
      tr.nextS = G.t + HZ - 0.002;
      let r = 'puck';
      if (mode !== 'puck') {
        const s = sample(G, tr, mode); r = s.r = reason(s);
        if (s.here.check) s.here.check.f0 = { x: s.here.check.f.x, y: s.here.check.f.y }; // where he was then
        tr.S.push(s); tr.goalV = s.v;
      }
      // For a general nudge, say what this job calls for instead.
      const s = tr.S[tr.S.length - 1], tip = mode !== 'puck' && ['spot', 'still', 'far', 'away', 'watch', 'loosecheck', 'behind', 'gap'].includes(r) && s.tgt && s.tgt.tip || TIP[r];
      if (tip !== live.tip && G.t - tr.tipT >= 2.5 && (r === tr.lastR || !live.tip)) { live.tip = tip; tr.tipT = G.t; }
      tr.lastR = r;
    }
    if (tr.goalV != null) live.value += (tr.goalV - live.value) * (1 - Math.exp(-dt * 3));
    if (G.t >= tr.nextF || (G.over && !tr.ended)) { frame(tr, G); tr.ended = !!G.over; }
  }

  /* ---- after the shift ---- */
  function moments(tr, G) {
    // Stretches: same thing to say, broken only by blips under 0.5 s.
    const runs = [];
    for (const s of tr.S) {
      const l = runs[runs.length - 1];
      if (l && l.r === s.r && s.t - l.b < 0.5 && s.t - l.a < 4) { l.b = s.t; l.S.push(s); } else runs.push({ r: s.r, a: s.t, b: s.t, S: [s] });
    }
    for (const e of runs) { e.v = avg(e.S, s => s.v); e.len = e.b - e.a + HZ; e.good = e.v >= 0.6; e.w = (e.good ? e.v - 0.4 : 0.75 - e.v) * Math.min(1.5, e.len) * (!e.good && avg(e.S, s => s.far) > 45 ? 0.5 : 1); }
    runs.sort((a, b) => b.w - a.w);
    const out = [], want = Math.min(4, Math.max(2, Math.round(G.t / 5)));
    const take = (e, gap) => { if (e && !out.includes(e) && !out.some(o => o.r === e.r || Math.abs(mid(o).t - mid(e).t) < gap)) out.push(e); };
    const mid = e => e.pick || (e.pick = e.S[Math.floor(e.S.length / 2)]);
    const late = runs.filter(e => mid(e).t >= 1.5); if (late.length > 1) runs.splice(0, runs.length, ...late); // nothing to judge in the first strides
    const long = runs.filter(e => e.len >= 0.6);
    take(long.find(e => !e.good), 0); take(long.find(e => e.good), 1.2);
    for (const e of long) if (out.length < want) take(e, 2);
    for (const e of runs) if (out.length < 2) take(e, 0.5);
    for (const e of runs) if (out.length < 2 && !out.includes(e) && Math.abs(mid(out[0]).t - mid(e).t) > 1) out.push(e); // very short or very steady shift
    return out.sort((a, b) => mid(a).t - mid(b).t).map(e => {
      const s = mid(e), w = words(s, e.r), spot = s.tgt || s.best, k = kindOf(s), D = dist(spot, s);
      if (e.good || D < 5) return { t: r2(s.t), good: e.good, title: w.title, text: w.text.trim(), why: e.good ? [] : explain(s, w), spot: null };
      // Also show the usual area if the job is somewhere else.
      const H = k !== 'home' && s.post && s.post.home;
      return { t: r2(s.t), good: false, title: w.title, text: w.text.trim(), why: explain(s, w), spot: { x: r2(spot.x), y: r2(spot.y), mine: k === 'home' }, home: H && dist(H, spot) > 14 ? { x: r2(H.x), y: r2(H.y) } : null };
    });
  }
  function finish(tr, G) {
    const S = tr.S, of = m => S.filter(s => s.mode === m), O = of('open'), D = of('cover'), L = of('loose'), Dn = D.filter(s => !s.here.first), D1 = D.filter(s => s.here.first);
    const mins = (tr.off || 0) / 60, looks = { count: tr.looks, perMin: mins ? Math.round(tr.looks / mins) : 0 };
    const parts = [], add = (key, name, list, f, note) => { if (list.length >= 9) { const value = Math.round(100 * clamp(avg(list, f), 0, 1)); parts.push({ key, name, value, note: note(value) }); } };
    const pct = (a, f) => Math.round(100 * avg(a, s => f(s) ? 1 : 0));
    add('open', 'Getting open', O, s => Math.max(s.v * 0.9, s.here.netFront || s.here.high ? 0.7 : 0) * 0.6 + 0.4 * s.here.open, () => `A pass could reach you ${pct(O, s => s.here.lane > 0.5)}% of the time your team had the puck.`);
    add('support', 'Support distance', O, s => s.here.netFront || s.here.high ? Math.max(0.8, s.here.support) : s.here.support, () => `You averaged about ${ft(avg(O, s => s.here.d))} ft from the puck.`);
    add('cover', 'Covering a man or a lane', Dn, s => s.v, () => `You were tight to a man or in a pass path ${pct(Dn, s => s.here.check && (s.here.check.tight > 0.5 || s.here.check.inLane > 0.6))}% of the time while a teammate took the puck carrier.`);
    add('side', 'Net side of the puck', D, s => s.here.home, () => `When they had it, you were on the right side ${pct(D, s => s.here.home > 0.5)}% of the time.`);
    add('press', 'Pressure when first', D1, s => s.v, () => `You were the closest one for about ${Math.max(1, Math.round(D1.length * HZ))} s and averaged ${ft(avg(D1, s => s.here.d))} ft from the puck.`);
    add('loose', 'Loose pucks', L, s => s.v, v => v >= 60 ? 'You mostly picked the right job: go for it or back it up.' : 'If you are closest, go. If not, stay close enough to help.');
    const scan = tr.catches ? tr.scanned / tr.catches : 0; // a look counts when it comes before the pass does
    if (tr.catches) parts.push({ key: 'scan', name: 'Looking before the pass', value: Math.round(scan * 100), note: `You looked around before ${tr.scanned} of ${tr.catches} ${tr.catches > 1 ? 'passes' : 'pass'} you received.` });
    // Mostly position; little evidence pulls the score to the middle.
    const base = tr.catches ? 0.92 * avg(S, s => s.v) + 0.08 * scan : avg(S, s => s.v), sure = clamp(S.length * HZ / 2.5, 0, 1);
    let score = Math.round(100 * lerp(0.5, clamp((base - LO) / (HI - LO), 0, 1), sure));
    if (G.over && G.over.type === 'offside' && (!G.over.by || G.over.by === G.me.id)) score = Math.min(score, 45);
    const M = moments(tr, G), pos = parts.filter(p => p.key !== 'scan').sort((a, b) => a.value - b.value), low = pos[0], top = pos[pos.length - 1];
    const FIX = { open: 'work on getting open for the pass', support: 'work on your distance from the puck', cover: 'get closer to a man or a pass path', side: 'get back to the net side sooner', press: 'close in faster when you are first', loose: 'read the loose pucks sooner' };
    const headline = G.t < 5 ? 'Quick shift. Not much to judge.' : !low ? (G.t > 10 ? 'You had the puck most of this shift.' : 'Short shift. Not much to judge.') : score >= 75 ? `Strong shift. Best part: ${top.name.toLowerCase()}.` : score >= 50 ? `Solid in places. Next, ${FIX[low.key]}.` : `Room to grow. Start here: ${FIX[low.key]}.`;
    return { score, headline, parts, moments: M, looks, frames: tr.frames, roster: tr.roster };
  }
  const LO = 0.10, HI = 0.88; // calibration: raw value mapped to 0 and 100
  root.Read = { start, tick, finish };
})(typeof window === 'undefined' ? globalThis : window);
