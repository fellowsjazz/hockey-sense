(() => {
const $ = id => document.getElementById(id), B = window.Blackout, V = $('rink');
const ROUNDS = window.HS?.reps || 10, still = matchMedia('(prefers-reduced-motion:reduce)').matches;
const MODES = { place: 'Place players', open: 'Open man', ahead: 'One second ahead' };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), avg = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;

/* ---------- saved progress (this browser only) ---------- */
let save = { level: 1, mode: 'mix', sound: true, side: false, auto: true, sessions: [], used: [] };
try { save = { ...save, ...JSON.parse(localStorage.getItem('blackout') || '{}') }; } catch {}
const keep = () => { try { localStorage.setItem('blackout', JSON.stringify(save)); } catch {} };
const has = (level, mode) => mode === 'mix' || B.levelSpec(level).modes.includes(mode);
const fit = level => { level = clamp(level, 1, 10); while (level < 10 && !has(level, save.mode)) level++; return level; };

/* ---------- sound ---------- */
let ac; const wake = () => { try { ac ||= new (window.AudioContext || webkitAudioContext)(); ac.resume(); } catch {} };
function knock(freq, len = 0.07, vol = 0.4, type = 'triangle') {
  if (!ac || !save.sound) return;
  const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
  o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(freq / 3, t + len);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + len);
}
const thunk = () => { knock(120, 0.4, 0.9, 'sine'); knock(340, 0.06, 0.35, 'square'); };

/* ---------- state ---------- */
const view = window.Rink.create(V);
const s = { phase: 'home', clock: 0, light: 1, round: null, n: 0, active: 'us', guesses: [], carry: null, tally: [], recent: [], result: null, retry: false, paused: 0, startLevel: 1 };
let drag = null, demo = null;
const show = id => { for (const k of ['watch', 'ask', 'reveal']) $(k).hidden = k !== id; };
function phase(p) { s.phase = p; s.clock = 0; document.body.classList.toggle('answer', p === 'answer'); }
function page(p) { document.body.classList.toggle('home', p === 'home'); $('home').hidden = p !== 'home'; $('done').hidden = p !== 'done'; $('app').inert = p !== 'play'; size(); }
// Page shape: wide puts the controls beside the rink. A phone held upright can be told to turn the whole page sideways.
function size() {
  const w = innerWidth, h = innerHeight, upright = h > w && w < 600, turned = upright && !!save.side, W = turned ? h : w, H = turned ? w : h, c = document.body.classList;
  c.toggle('turned', turned); c.toggle('wide', W / H >= 1.05); c.toggle('tall', H >= 560); c.toggle('low', H < 560);
  document.body.style.setProperty('--w', W + 'px'); document.body.style.setProperty('--h', H + 'px'); view.turned = turned; view.upright = W / H < 1.05;
  document.querySelectorAll('.turn').forEach(b => { b.hidden = !upright; b.textContent = turned ? 'Turn upright' : 'Turn sideways'; b.setAttribute('aria-label', turned ? 'Use the upright layout' : 'Use the sideways layout'); });
  view.resize();
}
addEventListener('resize', size);
new ResizeObserver(size).observe(V);
document.fonts && document.fonts.ready.then(() => document.fonts.load('800 20px "Barlow Condensed"')).catch(() => {});

/* ---------- full screen ---------- */
const root = document.documentElement, fulls = document.querySelectorAll('.full');
const isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
function fullButtons() {
  const on = isFull(), can = (document.fullscreenEnabled || document.webkitFullscreenEnabled) && !!(root.requestFullscreen || root.webkitRequestFullscreen);
  fulls.forEach(b => { b.hidden = !can; b.setAttribute('aria-label', on ? 'Leave full screen' : 'Full screen'); b.title = on ? 'Leave full screen' : 'Full screen'; b.querySelector('path').setAttribute('d', on ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'); });
  size();
}
async function toggleFull() {
  try {
    if (isFull()) await (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    else await (root.requestFullscreen || root.webkitRequestFullscreen).call(root, { navigationUI: 'hide' });
  } catch { fulls.forEach(b => b.hidden = true); $('past').textContent = 'This browser doesn’t allow full screen here.'; }
}
fulls.forEach(b => b.onclick = toggleFull);
for (const e of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(e, fullButtons);

/* ---------- home ---------- */
function home() {
  phase('home'); page('home'); demo = null; save.level = fit(save.level);
  const spec = B.levelSpec(save.level);
  $('lvl').textContent = 'Level ' + save.level; const w = document.createElement('span'); w.textContent = spec.words; $('lvl').append(w);
  $('down').disabled = save.level <= 1 || !has(save.level - 1, save.mode); $('up').disabled = save.level >= 10;
  $('auto').checked = save.auto;
  document.querySelectorAll('[name=m]').forEach(r => r.checked = r.value === save.mode);
  const l = save.sessions.at(-1);
  $('past').textContent = l ? `Last session: average score ${l.score}, ${l.good} of ${l.n} good${l.ft != null ? `, off by ${l.ft} ft on average` : ''}.` : 'A session is 10 looks and takes about 3 minutes.';
}
function newDemo() { demo = { r: B.make(Math.min(save.level, 4), { mode: 'place' }), t: 0 }; view.setWindow(demo.r.win); }

/* ---------- a round ---------- */
function start() {
  wake(); save.level = fit(save.level); keep();
  Object.assign(s, { n: 0, tally: [], recent: [], startLevel: save.level });
  page('play'); deal();
}
function deal() {
  s.n++; s.retry = false; s.round = B.make(save.level, { mode: save.mode === 'mix' ? undefined : save.mode, avoid: save.used });
  save.used = [...save.used, s.round.play.id].slice(-28); keep(); view.setWindow(s.round.win); ready();
}
function ready() {
  Object.assign(s, { guesses: [], carry: null, result: null, light: 1, replaying: false }); drag = null;
  phase('ready'); show('watch'); bar();
  // Nothing moves until the player has read this and says go.
  const mine = s.round.play.side === 'attack';
  $('cue').textContent = mine ? 'Your team has the puck' : 'They have the puck';
  $('cue2').textContent = (s.round.play.situation ? s.round.play.situation + ' ' : '') + (s.n === 1 ? 'You are blue. ' : '') + `Your team attacks ${view.portrait ? 'up the screen' : 'to the right'}. ` + (s.n === 1 ? `You get about ${s.round.spec.glimpse.toFixed(1).replace('.0', '')} seconds to look. The question comes after the lights go out.` : '');
  if (s.retry) $('cue2').textContent = 'Same play again. This try doesn’t count toward your score.';
  $('lvl2').textContent = 'Level ' + s.round.level; $('down2').disabled = save.level <= 1 || !has(save.level - 1, save.mode); $('up2').disabled = save.level >= 10; $('lv2').hidden = s.retry;
  $('go').hidden = false; $('go').focus({ preventScroll: true });
}
function look() { if (s.phase !== 'ready') return; wake(); $('go').hidden = $('lv2').hidden = true; phase('look'); $('cue').textContent = 'Look'; $('cue2').textContent = ''; }
function bar() {
  $('where').textContent = `Round ${s.n} of ${ROUNDS}`; const l = document.createElement('span'); l.textContent = 'Level ' + s.round.level; $('where').append(l);
  $('pips').innerHTML = Array.from({ length: ROUNDS }, (_, i) => `<i class="${s.tally[i] ? s.tally[i].good ? 'y' : 'n' : i === s.n - 1 ? 'now' : ''}"></i>`).join('');
}
const left = team => (s.round.count[team] || 0) - s.guesses.filter(g => g.team === team).length;
const total = () => (s.round.count.us || 0) + (s.round.count.them || 0);
function ask() {
  const r = s.round, open = r.mode === 'open'; phase('answer'); show('ask'); s.asked = performance.now();
  s.active = r.count && r.count.us ? 'us' : 'them';
  $('prompt').textContent = r.prompt; $('tray').hidden = $('lock').hidden = $('remove').hidden = open; $('rest').textContent = open ? 'Don’t know' : 'Skip the rest';
  $('hint').textContent = open ? 'Tap the spot from memory. One tap answers.' : r.mode === 'ahead' ? 'The puck is where the lights cut.' : 'Tap the ice to place. Drag to adjust.';
  if (!open) tray();
}
function tray() {
  for (const t of ['us', 'them']) {
    const b = $('t-' + t), c = s.round.count[t] || 0; b.hidden = !c; b.setAttribute('aria-pressed', s.active === t);
    b.querySelector('.num').textContent = left(t); b.setAttribute('aria-label', `${t === 'us' ? 'Your team' : 'Opponents'}, ${left(t)} left to place`);
  }
  const full = s.guesses.length >= total();
  $('remove').disabled = !s.guesses.length; $('remove').textContent = s.carry ? 'Remove' : 'Remove last'; $('lock').disabled = !full; $('rest').disabled = full;
}
function team(t) { if (s.phase !== 'answer' || s.round.mode === 'open' || !(s.round.count[t] || 0)) return; s.active = t; tray(); }
function removeMark() {
  if (s.phase !== 'answer' || !s.guesses.length) return;
  const g = s.carry || s.guesses.at(-1); s.guesses = s.guesses.filter(x => x !== g); s.active = g.team; s.carry = null; tray();
}

/* ---------- marks on the ice ---------- */
const onIce = e => { const p = view.toFeet(e.clientX, e.clientY), w = s.round.win; return { x: clamp(p.x, Math.max(w[0], -98), Math.min(w[1], 98)), y: clamp(p.y, -41, 41) }; };
V.addEventListener('pointerdown', e => {
  if (s.phase === 'ready' && s.clock > 0.4) return look();
  if (s.phase !== 'answer' || drag || e.button > 0) return; e.preventDefault();
  const p = onIce(e);
  if (s.round.mode === 'open') { knock(700, 0.05, 0.3); return submit(p); }
  // While marks remain, only a close tap grabs one, so two players can go side by side.
  const reach = (e.pointerType === 'mouse' ? 15 : 24) / view.scale, more = left(s.active) > 0 && !s.carry;
  let hit = null, best = 9; for (const g of s.guesses) { const d = Math.hypot(g.x - p.x, g.y - p.y) / (reach * (more ? g.team === s.active ? 0.8 : 0.5 : 1)); if (d < 1 && d < best) { best = d; hit = g; } }
  if (hit) { drag = { g: hit, dx: hit.x - p.x, dy: hit.y - p.y, x: e.clientX, y: e.clientY, was: s.carry === hit, moved: false }; s.carry = hit; }
  else if (s.carry) { Object.assign(s.carry, p); drag = { g: s.carry, dx: 0, dy: 0, moved: true }; }
  else {
    if (left(s.active) <= 0) return;
    const g = { team: s.active, ...p }; s.guesses.push(g); drag = { g, dx: 0, dy: 0, moved: true }; knock(s.active === 'us' ? 620 : 480, 0.05, 0.3);
    const other = s.active === 'us' ? 'them' : 'us'; if (left(s.active) <= 0 && left(other) > 0) s.active = other;
  }
  drag.id = e.pointerId; try { V.setPointerCapture(e.pointerId); } catch {} tray();
});
V.addEventListener('pointermove', e => {
  if (!drag || drag.id !== e.pointerId) return;
  if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
  drag.moved = true; const p = onIce(e); drag.g.x = clamp(p.x + drag.dx, -98, 98); drag.g.y = clamp(p.y + drag.dy, -41, 41);
});
const drop = e => { if (!drag || drag.id !== e.pointerId) return; if (drag.moved || drag.was) s.carry = null; drag = null; if (s.phase === 'answer') tray(); };
V.addEventListener('pointerup', drop); V.addEventListener('pointercancel', drop);

/* ---------- reveal ---------- */
function submit(answer) {
  if (s.phase !== 'answer') return;
  const r = s.round, g = B.grade(r, answer); drag = null; s.carry = null; s.result = g; s.answer = answer;
  const secs = (performance.now() - s.asked) / 1000, puck = B.snapshot(r, r.askAt).puck;
  if (!s.retry) s.tally.push({ mode: r.mode, score: g.score, good: g.good, ft: g.ft, secs, level: r.level, answered: !!answer && (!Array.isArray(answer) || answer.length > 0),
    marks: (g.marks || []).map(m => ({ team: m.team, ft: m.ft, blank: !m.guess, far: Math.hypot(m.truth.x - puck.x, m.truth.y - puck.y) > 35 })) });
  if (!s.retry) s.recent.push(g);
  const was = save.level, to = save.auto && !s.retry ? fit(B.nextLevel(save.level, s.recent)) : was; if (to !== was) { save.level = to; s.recent = []; } keep();
  phase('reveal'); show('reveal'); bar();
  $('score').textContent = Math.round(g.score); const sm = document.createElement('small'); sm.textContent = s.retry ? `first try ${Math.round(s.tally.at(-1).score)}` : g.ft != null && r.mode !== 'open' ? `off by ${Math.round(g.ft)} ft` : 'out of 100'; $('score').append(sm);
  $('line').textContent = g.line; $('notice').innerHTML = '<b>What to notice:</b> '; $('notice').append(r.play.key + (to !== was ? ` Next round is level ${to}.` : ''));
  $('pname').textContent = r.play.name + '. '; $('src').textContent = r.play.source.title; $('src').href = r.play.source.url; $('words').scrollTop = 0; $('next').textContent = s.n >= ROUNDS ? 'See results' : 'Next'; $('next').focus({ preventScroll: true });
  setTimeout(() => s.phase === 'reveal' && knock(g.good ? 880 : 300, 0.12, 0.35), 200);
}
function next() { if (s.phase !== 'reveal' && s.phase !== 'replay') return; s.n >= ROUNDS ? done() : deal(); }
function replay() { if (s.phase !== 'reveal' && s.phase !== 'replay') return; wake(); phase('replay'); }

// The same play, question and cut again. The answer has been seen, so it changes no score, round count or level.
function retry() { if (s.phase !== 'reveal' && s.phase !== 'replay') return; s.retry = true; ready(); }

/* ---------- pause ---------- */
function pause() {
  if (s.paused || !['ready', 'look', 'dark', 'answer', 'reveal', 'replay'].includes(s.phase)) return;
  if (s.phase === 'look' || s.phase === 'dark') ready(); // no free look at a frozen play: it starts over from the card
  s.paused = performance.now(); drag = null; pauseLevel(); $('app').inert = true; $('pause').hidden = false; $('resume').focus({ preventScroll: true });
}
function unpause() {
  if (!s.paused) return; s.asked += performance.now() - s.paused; s.paused = 0; $('pause').hidden = true; $('app').inert = false;
  if (s.phase === 'ready') $('go').focus({ preventScroll: true });
}
function pauseLevel() {
  $('lvl3').textContent = 'Level ' + save.level; const w = document.createElement('span');
  w.textContent = s.phase === 'ready' && !s.retry ? B.levelSpec(save.level).words : 'From the next play'; $('lvl3').append(w);
  $('down3').disabled = save.level <= 1 || !has(save.level - 1, save.mode); $('up3').disabled = save.level >= 10;
}

/* ---------- summary ---------- */
function tipFor(t) {
  const m = t.flatMap(x => x.marks), miss = f => avg(m.filter(f).map(x => x.blank ? 40 : Math.min(40, x.ft))), n = f => m.filter(f).length;
  const by = k => avg(t.filter(x => x.mode === k).map(x => x.score));
  if (n(x => x.blank) > m.length * 0.25 && m.length) return 'You left several marks blank. Place a best guess every time, because seeing how far off it was is what trains the memory.';
  if (n(x => x.far) > 3 && n(x => !x.far) > 3 && miss(x => x.far) - miss(x => !x.far) > 4) return `You were ${Math.round(miss(x => x.far) - miss(x => !x.far))} feet worse on players away from the puck. Next time, look at the far side first and pick up the puck last.`;
  if (by('open') != null && by('open') < 60 && by('open') <= Math.min(by('place') ?? 100, by('ahead') ?? 100)) return 'The open man cost you the most. Look for the space between opponents instead of following the puck, then see who is skating into it.';
  if (by('ahead') != null && by('place') != null && by('place') - by('ahead') > 12) return 'You see where players are, but lose where they are going. Notice which way each one is skating before the lights cut.';
  if (n(x => x.team === 'them') > 3 && n(x => x.team === 'us') > 3) {
    const d = miss(x => x.team === 'them') - miss(x => x.team === 'us');
    if (d > 3) return 'You were further off on opponents than on your own team. Try reading their two defensemen first, then the rest.';
    if (d < -3) return 'You were further off on your own team. Find your two nearest options before you check the opponents.';
  }
  return avg(t.map(x => x.score)) >= 75 ? 'Your picture held up well. Move up a level, or try the same thing on the bench: look for a second, look down, and name where everyone is.' : 'Try to remember shapes instead of single players: a line, a triangle or a box. It is easier to hold one shape than five dots.';
}
function done() {
  const t = s.tally, score = Math.round(avg(t.map(x => x.score))), good = t.filter(x => x.good).length, fts = t.filter(x => x.mode !== 'open' && x.ft != null).map(x => x.ft), ft = fts.length ? Math.round(avg(fts)) : null;
  save.sessions.push({ d: Date.now(), n: t.length, score, good, ft, secs: +avg(t.map(x => x.secs)).toFixed(1), level: save.level, mode: save.mode }); save.sessions = save.sessions.slice(-60); keep();
  phase('done'); page('done'); $('done').scrollTop = 0;
  $('dhead').textContent = t.length >= ROUNDS ? 'Session done' : `Stopped after ${t.length} ${t.length === 1 ? 'round' : 'rounds'}`;
  $('nums').innerHTML = [[score, 'average score'], [ft ?? '–', 'feet off on average'], [good, `good out of ${t.length}`]].map(([v, l]) => `<div><b class="num">${v}</b>${l}</div>`).join('');
  $('bars').innerHTML = Object.keys(MODES).map(k => { const x = t.filter(q => q.mode === k); if (!x.length) return ''; const v = Math.round(avg(x.map(q => q.score))); return `<div class="bar"><span>${MODES[k]}</span><i><i style="width:${v}%"></i></i><span class="num">${v}</span></div>`; }).join('');
  const a = s.startLevel, b = save.level; $('lchange').textContent = b > a ? `You moved up from level ${a} to level ${b}.` : b < a ? `You went from level ${a} to level ${b}, so the next looks will be easier.` : `You stay at level ${b}.`;
  $('tip').innerHTML = '<b>For next time:</b> '; $('tip').append(tipFor(t)); $('again').focus({ preventScroll: true });
}

/* ---------- drawing ---------- */
function resultScene() { // everything that explains the answer
  const r = s.round, g = s.result, sc = { ...B.snapshot(r, r.askAt), light: 1, names: true };
  if (r.mode === 'open') {
    const o = g.open.find(q => q.id === r.target) || g.open[0], all = [...sc.us, ...sc.them], to = all.find(q => q.id === r.target) || o;
    sc.lane = { from: { x: sc.puck.x, y: sc.puck.y }, to: { x: to.x, y: to.y }, ok: true }; sc.rings = [{ x: to.x, y: to.y, r: 5, kind: 'good' }];
    if (s.answer && g.pick !== to.id) { const q = all.find(q => q.id === g.pick) || s.answer; sc.rings.push({ x: q.x, y: q.y, r: 5, kind: g.good ? 'focus' : 'bad' }); }
  } else {
    sc.guesses = g.marks.filter(m => m.guess).map(m => ({ team: m.team, ...m.guess }));
    sc.links = g.marks.filter(m => m.guess).map(m => ({ team: m.team, guess: m.guess, truth: m.truth, ft: m.ft, ok: m.ok }));
    sc.rings = g.marks.filter(m => !m.guess).map(m => ({ ...m.truth, r: 4, kind: 'focus' }));
    if (r.mode === 'ahead') sc.trails = trails(r.askAt);
  }
  return sc;
}
function trails(to) {
  const r = s.round, steps = Array.from({ length: 9 }, (_, i) => B.snapshot(r, r.cut + (to - r.cut) * i / 8));
  return ['us', 'them'].flatMap(t => steps[0][t].filter(p => r.ask.includes(p.id)).map(p => ({ team: t, pts: steps.map(z => { const q = z[t].find(q => q.id === p.id); return { x: q.x, y: q.y }; }) })));
}
function scene(dt) {
  const r = s.round, c = s.clock;
  if (s.phase === 'home') {
    if (!demo) newDemo();
    if (still) return { ...B.snapshot(demo.r, demo.r.cut), light: 1 };
    demo.t += dt; const end = Math.min(demo.r.play.T, demo.r.end ?? 9), over = demo.t - end;
    if (over > 0.9) { newDemo(); return { ...B.snapshot(demo.r, 0), light: 1 }; }
    const dark = over > 0 || (demo.t > demo.r.cut && demo.t < demo.r.cut + 0.9), q = B.snapshot(demo.r, Math.min(demo.t, end));
    return dark ? { light: 0, puck: q.puck } : { ...q, light: 1 };
  }
  if (s.phase === 'ready') return { light: 1 };
  if (s.phase === 'look') {
    if (r.start + c >= r.cut) { phase('dark'); thunk(); $('cue').textContent = 'Lights out'; $('cue2').textContent = 'Hold the picture.'; }
    else return { ...B.snapshot(r, r.start + c), light: 1 };
  }
  if (s.phase === 'dark') { if (c >= r.hold && s.clock) ask(); return { light: 0, puck: B.snapshot(r, r.cut).puck }; }
  if (s.phase === 'answer') return { light: 0, puck: B.snapshot(r, r.cut).puck, guesses: s.guesses.map(g => ({ ...g, held: g === s.carry || !!drag && drag.g === g })) };
  if (s.phase === 'reveal') {
    const up = still ? 1 : clamp(c / 0.35, 0, 1), roll = r.mode === 'ahead' && !still ? 1 : 0, a = c - 0.55;
    if (roll && a < r.askAt - r.cut) { const t = r.cut + Math.max(0, a); return { ...B.snapshot(r, t), light: up, alpha: up, names: true, guesses: s.guesses, trails: a > 0.05 ? trails(t) : [] }; }
    const sc = resultScene(); sc.light = roll ? 1 : up; sc.alpha = roll ? 1 : up; if (!roll && up < 1) sc.links = sc.rings = sc.lane = undefined; return sc;
  }
  if (s.phase === 'replay') {
    const t = r.start + c, end = Math.min(r.play.T, r.end ?? 9);
    if (t > end + 0.7) { phase('reveal'); s.clock = 9; return resultScene(); }
    // The ice dims for a moment at the point where the lights went out the first time.
    const near = Math.abs(t - r.cut - 0.12); return { ...B.snapshot(r, Math.min(t, end)), light: near < 0.12 ? 0.55 : 1, names: true };
  }
  return null;
}
let last = 0;
function frame(now) {
  requestAnimationFrame(frame); const dt = s.paused ? 0 : Math.min(0.05, (now - last) / 1000 || 0); last = now; s.clock += dt;
  const sc = scene(dt); if (sc) view.draw({ ...sc, pulse: still ? 0 : now / 1000 });
}

/* ---------- controls ---------- */
$('start').onclick = $('again').onclick = start; $('tohome').onclick = home;
$('pausebtn').onclick = pause; $('resume').onclick = unpause; $('retry').onclick = retry;
$('quit').onclick = () => { unpause(); s.tally.length ? done() : home(); };
$('lock').onclick = () => submit(s.guesses.map(({ team, x, y }) => ({ team, x, y })));
$('rest').onclick = () => submit(s.round.mode === 'open' ? null : s.guesses.map(({ team, x, y }) => ({ team, x, y })));
$('remove').onclick = removeMark; $('t-us').onclick = () => team('us'); $('t-them').onclick = () => team('them');
$('go').onclick = look; $('next').onclick = next; $('replay').onclick = replay;
document.querySelectorAll('.turn').forEach(b => b.onclick = () => { save.side = !save.side; keep(); size(); if (s.phase === 'ready') ready(); });
// Difficulty: on the home screen, and between plays. Changing it between plays deals the same round again at the new level.
const step = d => { save.level = clamp(save.level + d, 1, 10); keep(); };
$('up').onclick = () => { step(1); home(); }; $('down').onclick = () => { step(-1); home(); };
const relevel = d => { step(d); s.recent = []; if (s.phase === 'ready' && !s.retry) { s.n--; deal(); } if (s.paused) pauseLevel(); };
$('up3').onclick = () => relevel(1); $('down3').onclick = () => relevel(-1);
$('up2').onclick = () => relevel(1); $('down2').onclick = () => relevel(-1);
$('auto').onchange = e => { save.auto = e.target.checked; keep(); };
$('modes').onchange = e => { save.mode = e.target.value; save.level = fit(save.level); keep(); home(); };
const sound = () => $('mute').textContent = save.sound ? 'Sound on' : 'Sound off'; $('mute').onclick = () => { save.sound = !save.sound; wake(); keep(); sound(); }; sound();
addEventListener('keydown', e => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return; const k = e.key.toLowerCase(), onButton = e.target.closest && e.target.closest('button');
  if (k === 'p' || k === 'escape') return s.paused ? unpause() : pause();
  if (s.paused) return;
  if (s.phase === 'answer') {
    if (k === 'q' || k === '1') team('us'); else if (k === 'w' || k === '2') team('them'); else if (k === 'backspace' || k === 'delete') { e.preventDefault(); removeMark(); }
    else if (k === 'enter' && !onButton && !$('lock').disabled && !$('lock').hidden) { e.preventDefault(); $('lock').click(); }
  } else if (s.phase === 'ready' && (k === 'enter' || k === ' ') && !onButton) { e.preventDefault(); look(); }
  else if ((s.phase === 'reveal' || s.phase === 'replay') && (k === 'enter' || k === ' ') && !onButton) { e.preventDefault(); next(); }
  else if (k === 'r' && (s.phase === 'reveal' || s.phase === 'replay')) replay();
});
document.addEventListener('visibilitychange', () => { if (['ready', 'look', 'dark'].includes(s.phase)) ready(); });

window.__game = { get s() { return s; }, view };
home(); fullButtons(); requestAnimationFrame(frame);
})();
