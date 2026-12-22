// Turns the shared play library (playbook.js, window.PLAYBOOK) into Blackout's PLAYS. See CONTRACT.md.
// To update the hockey, edit the library, copy its new playbook.js here and leave this file alone.
(function (root) {
  'use strict';
  const STEP = 0.5, AHEAD = 1, PAD = 6, MIN = 110, MAX = 128;
  const SITUATION = { '5v4': 'Your power play, five on four.', '4v5': 'Their power play. You are a skater short.' };

  const skaters = team => Object.keys(team).map(id => ({ id, pts: team[id].map((p, i) => [i * STEP, p[0], p[1]]) }));

  // The stretch of ice to show: everyone from the lights going out to one second on, then the end of
  // the pass if it fits. Early in the look, a skater can still be on the way into the picture.
  function frame(p, all) {
    let lo = 100, hi = -100;
    for (const s of all) for (const [t, x] of s.pts) {
      if (t < p.cut[0] - STEP || t > p.cut[1] + AHEAD + STEP) continue;
      lo = Math.min(lo, x); hi = Math.max(hi, x);
    }
    lo -= PAD; hi += PAD;
    for (const e of p.puck) {
      if (!e.by || e.t < p.cut[1]) continue;
      const s = all.find(q => q.id === e.by), x = s.pts[Math.min(s.pts.length - 1, Math.round(e.t / STEP))][1];
      const a = Math.min(lo, x - PAD), b = Math.max(hi, x + PAD);
      if (b - a <= MAX) { lo = a; hi = b; }
    }
    lo = Math.max(-100, lo); hi = Math.min(100, hi);
    const len = Math.max(MIN, hi - lo), x0 = Math.max(-100, Math.min(100 - len, (lo + hi - len) / 2));
    return [x0, x0 + len];
  }

  root.PLAYS = root.PLAYBOOK.map(p => {
    const us = skaters(p.us), them = skaters(p.them);
    const pass = p.options.find(o => o.do === 'pass' && o.to === p.open.id);
    return {
      id: p.id, name: p.name, phase: p.phase, side: p.side, situation: SITUATION[p.strength] || '',
      win: frame(p, us.concat(them)), T: p.T, cut: p.cut, us, them, goalies: true, puck: p.puck, key: p.key,
      open: p.open, options: p.options, askOpen: !!pass && pass.grade === 'best', source: p.sources[0]
    };
  });
})(typeof window !== 'undefined' ? window : globalThis);
