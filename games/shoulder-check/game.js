{
const $ = id => document.getElementById(id), { pos, wrap, ang, pol, lerp } = Sim;
const REPS = window.HS?.reps || 20, touch = matchMedia('(pointer:coarse)').matches, still = matchMedia('(prefers-reduced-motion:reduce)').matches;

/* ---------- screen shape: upright, sideways, or turned by us when the phone won't rotate ---------- */
let W = innerWidth, H = innerHeight, turned = false, upright = false; // turned: a sideways game on an upright screen; upright: the reverse
function shape() {
  turned = !!save.sideways && innerHeight > innerWidth && innerWidth < 600;
  if (innerHeight >= innerWidth && save.upright) save.upright = false; // the phone itself is upright again
  upright = !!save.upright && innerHeight < 600;
  [W, H] = turned || upright ? [innerHeight, innerWidth] : [innerWidth, innerHeight];
  const c = document.documentElement.classList, land = W > H && H < 520; c.toggle('turned', turned); c.toggle('upright', upright); c.toggle('land', land); c.toggle('tall', !land && W <= 760);
}
const at = e => turned ? { x: e.clientY, y: innerWidth - e.clientX } : upright ? { x: innerHeight - e.clientY, y: e.clientX } : { x: e.clientX, y: e.clientY };
addEventListener('resize', () => { shape(); orient(); });
function setSideways(on) { save.sideways = on; save.upright = !on && innerWidth > innerHeight; keep(); shape(); orient(); }
function orient() { $('side').checked = save.sideways; $('orient').hidden = !touch || Math.min(innerWidth, innerHeight) >= 600; document.querySelectorAll('[name=o]').forEach(r => r.checked = (r.value === 'side') === W > H); }

/* ---------- saved progress (this browser only) ---------- */
let save = { level: 1, posn: 'All', sound: true, invert: false, sideways: false, upright: false, auto: true, full: false, sessions: [] };
try { save = { ...save, ...JSON.parse(localStorage.getItem('shoulder-check') || '{}') }; } catch {}
shape();
const keep = () => { try { localStorage.setItem('shoulder-check', JSON.stringify(save)); } catch {} };

/* ---------- sound ---------- */
let ac; const wake = () => { try { ac ||= new (window.AudioContext || webkitAudioContext)(); ac.resume(); } catch {} };
function knock(freq, len = 0.07, vol = 0.5) {
  if (!ac || !save.sound) return;
  const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
  o.type = 'triangle'; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(freq / 3, t + len);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + len);
}

/* ---------- rink drawing, shared by the ice texture and the overhead replay ---------- */
function rinkPath(c) { c.beginPath(); c.roundRect(-100, -42.5, 200, 85, 28); }
function drawIce(c) { // context already scaled to feet, origin at center ice
  rinkPath(c); c.fillStyle = '#f7fbfd'; c.fill(); c.save(); c.clip();
  const line = (x, w, col) => { c.fillStyle = col; c.fillRect(x - w / 2, -43, w, 86); };
  line(-89, 0.35, '#d3182f'); line(89, 0.35, '#d3182f'); line(-25, 1, '#1450b4'); line(25, 1, '#1450b4'); line(0, 1, '#d3182f');
  c.lineWidth = 0.35; c.strokeStyle = '#1450b4'; c.beginPath(); c.arc(0, 0, 15, 0, 7); c.stroke();
  c.strokeStyle = '#d3182f'; c.fillStyle = '#d3182f';
  for (const x of [-69, 69]) for (const y of [-22, 22]) { c.beginPath(); c.arc(x, y, 15, 0, 7); c.stroke(); c.beginPath(); c.arc(x, y, 1, 0, 7); c.fill(); }
  for (const x of [-20, 20]) for (const y of [-22, 22]) { c.beginPath(); c.arc(x, y, 1, 0, 7); c.fill(); }
  for (const s of [-1, 1]) { c.fillStyle = '#9fd0ee'; c.beginPath(); c.arc(89 * s, 0, 6, s < 0 ? -1.57 : 1.57, s < 0 ? 1.57 : 4.71); c.fill(); c.stroke(); }
  c.restore();
}

/* ---------- 3D scene ---------- */
let gl, scene, cam, bodies = {}, puckMesh, stick, rings = [];
const mat = (c, o) => new THREE.MeshLambertMaterial({ color: c, ...o });
function scene3d() {
  THREE.ColorManagement.legacyMode = false; THREE.ColorManagement.enabled = true;
  gl = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true });
  gl.setPixelRatio(Math.min(devicePixelRatio, 2)); gl.outputEncoding = THREE.sRGBEncoding;
  scene = new THREE.Scene(); scene.background = new THREE.Color('#1b2430'); cam = new THREE.PerspectiveCamera(60, 1, 0.3, 400);
  scene.add(new THREE.HemisphereLight('#ffffff', '#b9cfdd', 0.95)); const sun = new THREE.DirectionalLight('#fff', 0.35); sun.position.set(20, 60, 30); scene.add(sun);
  const tx = document.createElement('canvas'); tx.width = 2048; tx.height = 871; const c = tx.getContext('2d');
  c.fillStyle = '#2a3542'; c.fillRect(0, 0, 2048, 871); c.scale(10.24, 10.24); c.translate(100, 42.5); drawIce(c);
  const t = new THREE.CanvasTexture(tx); t.encoding = THREE.sRGBEncoding; t.anisotropy = 8;
  const ice = new THREE.Mesh(new THREE.PlaneGeometry(200, 85), new THREE.MeshBasicMaterial({ map: t })); ice.rotation.x = -Math.PI / 2; scene.add(ice);
  // Boards, kickplate and glass follow the rink's outline.
  const pts = []; for (const [cx, cy, a] of [[72, 14.5, 0], [-72, 14.5, 90], [-72, -14.5, 180], [72, -14.5, 270]]) for (let i = 0; i <= 10; i++) { const r = (a + i * 9) * Math.PI / 180; pts.push([cx + 28 * Math.cos(r), cy + 28 * Math.sin(r)]); } pts.push(pts[0]);
  const wall = (y0, y1, m) => { const v = [], ix = []; pts.forEach(([x, z], i) => { v.push(x, y0, z, x, y1, z); if (i) { const k = i * 2; ix.push(k - 2, k - 1, k, k, k - 1, k + 1); } }); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(ix); scene.add(new THREE.Mesh(g, m)); };
  const flat = (col, o) => new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide, ...o });
  wall(0, 0.7, flat('#f2c230')); wall(0.7, 3.4, flat('#e9eff3')); wall(3.4, 3.65, flat('#1450b4')); wall(3.65, 9, flat('#cfe4f0', { transparent: true, opacity: 0.12, depthWrite: false }));
  // Crowd: rows of soft dots behind the glass.
  const n = 2600, cp = new Float32Array(n * 3), cc = new Float32Array(n * 3), col = new THREE.Color(), pal = ['#d3182f', '#8996a3', '#5a6878', '#e6edf2', '#3b4756'];
  for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, row = Math.floor(Math.random() * 14), k = 1 + row * 0.045; cp.set([Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.5 * 112 * k, 6 + row * 3, Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.5 * 53 * k], i * 3); col.set(pal[i % 5]).toArray(cc, i * 3); }
  const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.BufferAttribute(cp, 3)); cg.setAttribute('color', new THREE.BufferAttribute(cc, 3)); scene.add(new THREE.Points(cg, new THREE.PointsMaterial({ size: 1.9, vertexColors: true })));
  for (const s of [-1, 1]) { const g = new THREE.Group(), red = mat('#d3182f'); for (const z of [-3, 3]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 4), red); p.position.set(0, 2, z); g.add(p); } const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 6), red); bar.rotation.x = Math.PI / 2; bar.position.y = 4; g.add(bar); const net = new THREE.Mesh(new THREE.BoxGeometry(3, 3.9, 5.9, 5, 6, 9), new THREE.MeshBasicMaterial({ color: '#8fa0ae', wireframe: true, transparent: true, opacity: 0.5 })); net.position.set(1.5 * s, 1.95, 0); g.add(net); g.position.x = 89 * s; scene.add(g); }
  puckMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.22, 20), mat('#0b0d10')); scene.add(puckMesh);
  stick = new THREE.Group(); const sh = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.12, 0.16), mat('#23303d')); sh.position.set(2.6, 1.5, 0); sh.rotation.z = -0.5; const bl = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.32, 0.1), mat('#10151c')); bl.position.set(5.1, 0.2, -0.2); bl.rotation.y = 0.5; stick.add(sh, bl); scene.add(stick);
  for (let i = 0; i < 4; i++) { const r = new THREE.Mesh(new THREE.RingGeometry(2.1, 2.6, 36), new THREE.MeshBasicMaterial({ color: '#1450b4', side: THREE.DoubleSide })); r.rotation.x = -Math.PI / 2; r.position.y = 0.06; r.visible = false; scene.add(r); rings.push(r); }
}
function letter(txt) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#d3182f'; x.beginPath(); x.roundRect(4, 4, 56, 56, 10); x.fill(); x.fillStyle = '#fff'; x.font = '800 44px "Saira Condensed",sans-serif'; x.textAlign = 'center'; x.fillText(txt, 32, 48);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c) })); s.scale.set(1.7, 1.7, 1); s.position.y = 8.2; return s;
}
function skater(ours, tag) { // faces +x; 6 ft tall on skates
  const g = new THREE.Group(), jersey = mat(ours ? '#d3182f' : '#161b22'), trim = mat(ours ? '#ffffff' : '#8b97a3'), dark = mat('#20262e'), skin = mat('#d9a887');
  const add = (geo, m, x, y, z, par = g) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); par.add(o); return o; };
  const legs = [-1, 1].map(s => { const l = new THREE.Group(); l.position.set(0, 2.9, 0.45 * s); add(new THREE.CylinderGeometry(0.42, 0.32, 2.5, 8), trim, 0, -1.3, 0, l); add(new THREE.CylinderGeometry(0.44, 0.4, 0.5, 8), jersey, 0, -1.5, 0, l); add(new THREE.BoxGeometry(1.05, 0.45, 0.35), dark, 0.18, -2.6, 0, l); g.add(l); return l; });
  add(new THREE.CylinderGeometry(0.85, 0.78, 1.1, 10), dark, 0, 3.1, 0);
  const top = new THREE.Group(); top.position.y = 3.5; top.rotation.z = -0.28; g.add(top);
  add(new THREE.CylinderGeometry(0.95, 0.85, 1.9, 10), jersey, 0, 0.9, 0, top).scale.x = 0.75; add(new THREE.CylinderGeometry(0.89, 0.88, 0.28, 10), trim, 0, 0.2, 0, top).scale.x = 0.78;
  for (const s of [-1, 1]) { add(new THREE.SphereGeometry(0.48, 10, 8), jersey, 0, 1.6, 0.95 * s, top); const a = add(new THREE.CylinderGeometry(0.33, 0.28, 1.7, 8), jersey, 0.6, 0.95, 0.95 * s, top); a.rotation.z = 0.95; add(new THREE.BoxGeometry(0.5, 0.45, 0.45), dark, 1.35, 0.4, 0.85 * s, top); }
  add(new THREE.SphereGeometry(0.42, 12, 10), skin, 0.12, 2.25, 0, top); add(new THREE.SphereGeometry(0.5, 12, 8, 0, 6.3, 0, 1.75), ours ? trim : dark, 0.02, 2.36, 0, top);
  const st = add(new THREE.BoxGeometry(4.6, 0.12, 0.12), mat('#6d5a3c'), 2.6, 2, 0.5); st.rotation.z = -0.85; add(new THREE.BoxGeometry(1, 0.3, 0.1), dark, 4.3, 0.2, 0.3);
  const sh = new THREE.Mesh(new THREE.CircleGeometry(1.7, 20), new THREE.MeshBasicMaterial({ color: '#7f99aa', transparent: true, opacity: 0.45, depthWrite: false })); sh.rotation.x = -Math.PI / 2; sh.position.y = 0.04; g.add(sh);
  if (tag) g.add(letter(tag)); g.userData = { legs }; return g;
}
function cast(rep) {
  for (const k in bodies) scene.remove(bodies[k]); bodies = {};
  for (const m of rep.mates) bodies[m.id] = skater(true, m.id); for (const f of rep.foes) bodies[f.id] = skater(false);
  for (const k in bodies) scene.add(bodies[k]);
}

/* ---------- the rep ---------- */
let mode = 'home', rep, t = 0, last = 0, yaw = 0, want = 0, base = 0, gaze = [], pick = null, fired = 0, closeAt = 0, bobble = false, rel = false, n = 0, tally = [], recent = [], deck = [], seen = [], waiting = false, aim = null, hfov = 1.25;
const all = () => [...rep.mates, ...rep.foes];

function place(time) {
  const pk = Sim.puck(rep, time);
  for (const a of all()) {
    const p = pos(rep, a, time), b = bodies[a.id], m = Sim.motion(rep, a, time), toPuck = ang(p, pk);
    // Slow players face the puck. Players drifting away from it at a moderate speed are skating backward.
    let face = m.speed < 4 || (m.speed < 19 && Math.abs(wrap(m.dir - toPuck)) > 1.9) ? toPuck : m.dir;
    b.userData.face = b.userData.face == null ? face : b.userData.face + wrap(face - b.userData.face) * 0.14; face = b.userData.face;
    b.position.set(p.x, 0, p.y); b.rotation.y = -face;
    b.userData.step = (b.userData.step || p.x) + (still ? 0 : 0.03 + m.speed * 0.006); const s = Math.sin(b.userData.step) * Math.min(0.55, m.speed / 26);
    b.userData.legs[0].rotation.z = s; b.userData.legs[1].rotation.z = -s;
  }
}
function look(p, a, pitch) {
  const w = W, h = H, asp = w / h; hfov = asp > 1.9 ? 1.4 : asp > 1.1 ? 1.25 : 0.98;
  if (gl.userSize !== w + 'x' + h) { gl.setSize(w, h, false); gl.userSize = w + 'x' + h; }
  cam.aspect = asp; cam.fov = 2 * Math.atan(Math.tan(hfov / 2) / asp) * 180 / Math.PI; cam.updateProjectionMatrix();
  cam.position.set(p.x, 5.7, p.y); cam.lookAt(p.x + Math.cos(a) * 10, 5.7 + Math.tan(pitch) * 10, p.y + Math.sin(a) * 10);
}
let retry = false, paused = false;
function nextRep() {
  retry = false;
  const S = Sim.SITUATIONS, keys = Object.keys(S).filter(k => save.posn === 'All' || S[k].role === save.posn);
  if (!deck.length) deck = [...keys, ...keys].sort(() => Math.random() - 0.5);
  rep = Sim.make(deck.pop(), save.level, Math.random, seen); seen.push(rep.clip); if (seen.length > 60) seen.shift(); deal();
}
// Set up the current puck and wait for Ready.
function deal() {
  const S = Sim.SITUATIONS; cast(rep); levels();
  t = 0; yaw = want = 0; gaze = []; pick = null; paused = false; $('menu').hidden = true; fired = 0; closeAt = 0; bobble = rel = false; aim = null; waiting = true; mode = 'live';
  $('review').hidden = $('home').hidden = $('done').hidden = true; $('hud').hidden = $('plays').hidden = false; $('clock').hidden = true;
  $('hname').textContent = S[rep.key].name; $('hline').textContent = S[rep.key].line;
  $('plays').innerHTML = rep.options.map((o, i) => `<button data-i="${i}">${o.label}<small>${touch ? (o.mate ? o.mate : 'space') : (o.mate ? o.mate + ', ' : '') + 'key ' + (i + 1)}</small></button>`).join('');
  // Nothing moves until the player has read the situation and says go.
  $('rname').textContent = S[rep.key].name; $('rline').textContent = S[rep.key].line; $('rhow').textContent = 'Read your four options below. The play starts when you tap Ready.';
  $('cue').hidden = true; $('ready').hidden = false; $('go').focus({ preventScroll: true });
}
let cueT; function cue(s, ms) { $('cue').textContent = s; $('cue').hidden = false; clearTimeout(cueT); cueT = setTimeout(() => $('cue').hidden = true, ms); }
function choose(i) {
  if (mode !== 'live' || waiting || paused || fired || !rep.options[i]) return; pick = rep.options[i];
  document.querySelectorAll('#plays button').forEach((b, k) => b.classList.toggle('pick', k === i));
}
let tilt = 0;
function live(dt) {
  if (waiting) want = 0; else t += dt;
  const me = pos(rep, rep.me, t), pk = Sim.puck(rep, t), arrived = t >= rep.T;
  base = arrived ? base + wrap(rep.out - base) * Math.min(1, dt * 7) : ang(me, pk);
  if (fired) { const to = ang(me, aim); base += wrap(to - base) * Math.min(1, dt * 9); want *= 0.8; }
  const step = 9 * dt; yaw += Math.max(-step, Math.min(step, want - yaw)); // a head can only turn so fast
  const a = base + yaw; if (!waiting && !arrived) gaze.push({ t, a });
  if (!rel && t > rep.release && !rep.loose) { rel = true; knock(900); }
  if (arrived && !closeAt) {
    bobble = Math.abs(wrap(ang(me, pk) - (gaze.length ? gaze.at(-1).a : a))) > hfov / 2; closeAt = rep.T + rep.window * (bobble ? 0.7 : 1);
    knock(bobble ? 260 : 620, 0.09, 0.6); if (bobble) cue('Bobbled it. Eyes on the puck!', 900); $('clock').hidden = false;
  }
  if (arrived && !fired) { $('clock').firstChild.style.transform = `scaleX(${Math.max(0, (closeAt - t) / rep.window)})`; if (pick || t > closeAt) { fired = t; aim = pick ? pick.to : pol(me, base, 8); if (pick) knock(1100, 0.06, 0.6); $('clock').hidden = true; } }
  let q = pk; if (fired) { const k = Math.min(1, (t - fired) / 0.7), end = pick && (pick.kind === 'chip' ? 1 : pick.p) >= 0.5 ? aim : stolen(); q = { x: lerp(pk.x, end.x, k), y: lerp(pk.y, end.y, k) }; }
  puckMesh.position.set(q.x, 0.12, q.y); place(t); tilt = arrived ? -0.12 : -0.2 + Math.min(0.1, Math.abs(yaw) * 0.12); look(me, a, tilt);
  stick.position.set(me.x, 0, me.y); stick.rotation.y = -(arrived ? base : ang(me, pk)); stick.visible = !fired;
  rep.options.forEach((o, i) => { const p = o.mate ? pos(rep, rep.mates.find(m => m.id === o.mate), t) : o.to; rings[i].visible = !o.mate; rings[i].position.set(p.x, 0.06, p.y); });
  if (fired && t > fired + 0.95) finish();
}
function stolen() { const id = pick ? pick.who : 'F1'; return pos(rep, rep.foes.find(f => f.id === id), t); }

/* ---------- after the rep ---------- */
// 'Far left' reads as 'the far left side', 'Right D' as 'the right D'.
const say = o => sayAs({ kind: o.kind, label: o.label.replace('Short', 'Near') });
const sayAs = o => o.kind === 'skate' ? 'skating it' : o.kind === 'chip' ? 'getting rid of it' : o.label === 'Partner' ? 'your partner' : /D$/.test(o.label) ? 'the ' + o.label.toLowerCase().replace(/d$/, 'D') : 'the ' + o.label.toLowerCase() + (/middle/i.test(o.label) ? '' : ' side');
function finish() {
  mode = 'review'; if (!retry) n++; const r = Sim.review(rep, gaze, hfov), best = rep.options.find(o => o.id === rep.best), g = pick ? pick.grade : 'late', good = g === 'best' || g === 'good';
  rep.r = r; if (!retry) { tally.push({ key: rep.key, looked: r.looked, area: r.rightArea, good }); recent.push(good && r.looked); } if (recent.length > 5) recent.shift();
  let moved = ''; const hits = recent.filter(Boolean).length;
  if (retry) ; else if (!save.auto) recent = []; else if (recent.length === 5 && hits >= 4 && save.level < 10) { save.level++; recent = []; moved = `Moving up to level ${save.level}: less time from here.`; } else if (recent.length === 5 && hits <= 1 && save.level > 1) { save.level--; recent = []; moved = `Dropping to level ${save.level} for a bit more time.`; }
  keep();
  $('verdict').textContent = { best: 'Best play', good: 'Good play', ok: 'There was a better play', bad: pick && pick.kind === 'chip' ? 'Gave the puck away' : 'Risky play', late: 'Too slow, you lost it' }[g];
  const up = o => Math.round((o.to.x - rep.me.at.x) / 5) * 5, pct = o => Math.round(o.p * 20) * 5;
  const odds = o => o.kind === 'chip' ? `${o.label === 'Clear it' ? 'Clearing it' : 'Dumping it in'} relieves pressure, but you usually give the puck away.` : o.kind === 'skate' ? `Skating it works out about ${pct(o)}% of the time here.` : `A pass to ${say(o)} connects about ${pct(o)}% of the time here.`;
  const gain = up(best) >= 15 ? ` It also moves the puck about ${up(best)} feet up ice.` : up(best) <= -10 ? ' Going back buys time and keeps it away from the pressure.' : '';
  $('why').textContent = g === 'best' ? odds(best) + gain : `${pick ? odds(pick) + ' ' : ''}The best play was ${best.mate ? 'a pass to ' : ''}${say(best)}. ${odds(best)}${gain}`;
  const [play, cue1] = Sim.concept(rep); $('play').innerHTML = `<b>${play}</b> ${cue1}`;
  const R = rep.real; $('real').hidden = !R; if (R) $('real').textContent = R.kind === 'chip' ? 'In the real game, the player got rid of it.' : R.kind === 'skate' ? `In the real game, the player skated it and ${R.worked ? 'kept it' : 'lost it'}.` : `In the real game, the player passed to ${say(R)} and it ${R.worked ? 'connected' : 'missed'}.`;
  const row = (y, h, s) => `<li><span class="mk ${y ? 'y' : ''}">${y ? '✓' : '✕'}</span><div><b>${h}</b>${s}</div></li>`;
  $('marks').innerHTML = row(r.looked, r.looked ? `You looked ${r.looks === 1 ? 'once' : r.looks + ' times'}` : 'You never looked away', r.looked ? 'before the puck reached you.' : 'Take at least one look before the puck arrives.')
    + row(r.sawPressure, r.sawPressure ? 'You saw the pressure' : 'You missed the pressure', 'The first opponent is marked 1 on the replay.')
    + row(r.sawBest, r.sawBest ? 'You saw the best option' : 'You missed the best option', 'It’s outlined in blue on the replay.') + (bobble ? row(false, 'Eyes were off the puck', 'when it arrived, which cost you time.') : '');
  $('prog').textContent = retry ? 'You had already seen the answer, so this try doesn’t count toward your score.' : moved || `Puck ${n} of ${REPS}, level ${save.level}`; $('next').textContent = n >= REPS ? 'See results' : 'Next puck';
  for (const i of ['hud', 'plays', 'clock', 'cue']) $(i).hidden = true; $('review').hidden = false; $('review').scrollTop = 0; $('next').focus({ preventScroll: true }); rt = 0; playing = true;
}
let rt = 0, playing = false;
function board() {
  const cv = $('board'), w = cv.clientWidth, h = cv.clientHeight, d = Math.min(devicePixelRatio, 2), c = cv.getContext('2d');
  if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = w * d; cv.height = h * d; }
  const end = rep.T + Sim.READY + 0.4, tm = Math.min(rt, end), pts = [...all().map(a => pos(rep, a, rep.T)), rep.me.at, ...rep.options.map(o => o.to)];
  const xs = pts.map(p => p.x), x0 = Math.max(-103, Math.min(...xs) - 10), x1 = Math.max(...xs) + 10, k = Math.min(w / (x1 - x0), h / 90);
  c.setTransform(d, 0, 0, d, 0, 0); c.fillStyle = '#c9d9e3'; c.fillRect(0, 0, w, h); c.translate(w / 2, h / 2); c.scale(k, k); c.translate(-(x0 + x1) / 2, 0); drawIce(c); rinkPath(c); c.lineWidth = 0.7; c.strokeStyle = '#10151c'; c.stroke();
  c.fillStyle = '#4d5966'; c.font = '600 3.6px "Saira Condensed",sans-serif'; c.textAlign = 'right'; c.fillText('Attacking \u2192', (x0 + x1) / 2 + w / k / 2 - 2, -46 < -h / k / 2 ? -37 : -44.5);
  const me = pos(rep, rep.me, tm), g = gaze.findLast(g => g.t <= tm) || gaze[0];
  if (g && tm <= rep.T) { c.fillStyle = '#1450b433'; c.beginPath(); c.moveTo(me.x, me.y); c.arc(me.x, me.y, 60, g.a - hfov / 2, g.a + hfov / 2); c.fill(); }
  const best = rep.options.find(o => o.id === rep.best);
  if (tm > rep.T) for (const o of rep.options) if (o === best || o === pick) { c.lineWidth = 0.9; c.setLineDash(o === best ? [] : [2, 1.5]); c.strokeStyle = o === best ? '#1450b4' : '#d3182f'; c.beginPath(); c.moveTo(me.x, me.y); c.lineTo(o.to.x, o.to.y); c.stroke(); c.setLineDash([]); }
  const dot = (p, r, f, s, txt) => { c.beginPath(); c.arc(p.x, p.y, r, 0, 7); c.fillStyle = f; c.fill(); if (s) { c.lineWidth = 0.9; c.strokeStyle = s; c.stroke(); } if (txt) { c.fillStyle = '#fff'; c.font = '800 3.8px "Saira Condensed",sans-serif'; c.textAlign = 'center'; c.fillText(txt, p.x, p.y + 1.35); } };
  if (!best.mate) dot(best.to, 3, '#ffffff', '#1450b4');
  for (const a of all()) dot(pos(rep, a, tm), 2.7, a.id[0] === 'F' ? '#161b22' : '#d3182f', best.mate === a.id ? '#1450b4' : '', a.id.replace('F', ''));
  dot(me, 3.1, '#1450b4', '#fff', 'YOU'.slice(0, 1) && 'Me'); dot(Sim.puck(rep, tm), 0.9, '#000', '#fff');
  $('scrub').value = tm / end * 1000;
}
function done() {
  mode = 'done'; const pct = f => tally.length ? Math.round(tally.filter(f).length / tally.length * 100) : 0, a = pct(x => x.looked), b = pct(x => x.area), c = pct(x => x.good);
  if (tally.length >= 5) { save.sessions.push({ d: Date.now(), n: tally.length, looked: a, area: b, good: c, level: save.level }); save.sessions = save.sessions.slice(-60); keep(); }
  $('nums').innerHTML = [[a, 'looked before the puck arrived'], [b, 'saw both the pressure and the best option'], [c, 'made a good play']].map(([v, s]) => `<div><b class="big">${v}%</b>${s}</div>`).join('');
  $('bars').innerHTML = Object.keys(Sim.SITUATIONS).map(k => { const x = tally.filter(q => q.key === k); if (!x.length) return ''; const v = x.filter(q => q.good).length; return `<div class="bar"><span>${Sim.SITUATIONS[k].name}</span><i><i style="width:${v / x.length * 100}%"></i></i><span>${v} of ${x.length}</span></div>`; }).join('');
  $('tip').textContent = a < 70 ? 'Next time, work on one thing: a quick look over a shoulder on every puck.' : b < 60 ? 'You’re looking. Now aim it: find the nearest opponent first, then your outlets.' : c < 60 ? 'You’re seeing the ice. Pick your play before the puck arrives.' : 'Strong session. Take the same habit to your next skate.';
  for (const i of ['review', 'hud', 'plays', 'clock', 'home', 'cue', 'ready', 'menu']) $(i).hidden = true; $('done').hidden = false;
}
function home() {
  mode = 'home'; for (const i of ['review', 'hud', 'plays', 'clock', 'done', 'cue', 'ready', 'menu']) $(i).hidden = true; $('home').hidden = false; levels(); $('auto').checked = save.auto;
  document.querySelectorAll('.inv').forEach(o => o.checked = save.invert);
  document.querySelectorAll('[name=p]').forEach(r => r.checked = r.value === save.posn);
  $('how').textContent = touch ? (save.invert ? 'Swipe left to look left;' : 'Swipe left to look right, like dragging the rink;') + ' let go to look back at the puck. Tap a play at any time. It goes when the puck arrives.' : 'Move the mouse left or right to turn your head, or hold A and D. Press 1 to 4 or click a play at any time. It goes when the puck arrives.';
  const s = save.sessions.at(-1); $('past').textContent = s ? `Last session: looked on ${s.looked}% of pucks, good play on ${s.good}%.` : `A session is ${REPS} pucks, about 10 minutes.`;
  if (!rep || !demo) { rep = Sim.make('middle', 1); cast(rep); demo = true; }
}
let demo = false;
const levels = () => { const l = save.level; document.querySelectorAll('.lvl').forEach(b => b.textContent = `Level ${l}, ${l < 4 ? 'easy' : l < 7 ? 'medium' : l < 9 ? 'hard' : 'expert'}`); document.querySelectorAll('.lv').forEach(b => b.disabled = l + +b.dataset.d < 1 || l + +b.dataset.d > 10); };
// Changing the level on the Ready card re-times the puck that is waiting.
function setLevel(l) {
  save.level = Math.max(1, Math.min(10, l)); recent = []; keep(); levels();
  if (mode === 'live' && waiting) { rep = Sim.build(Sim.clips.find(c => c.id === rep.clip), save.level, rep.flip); deal(); }
}

/* ---------- controls ---------- */
const MAX = 2.6, V = $('view'); let drag = null;
V.addEventListener('pointerdown', e => { if (mode === 'live' && !waiting && !paused) { drag = { x: at(e).x, m: 0, w: want }; V.setPointerCapture(e.pointerId); } });
V.addEventListener('pointermove', e => { if (mode !== 'live' || paused) return; if (e.pointerType === 'mouse') { const k = at(e).x / W * 2 - 1; want = (save.invert ? -1 : 1) * Math.sign(k) * Math.max(0, Math.abs(k) - 0.08) / 0.92 * MAX; } else if (drag) { const dx = at(e).x - drag.x; drag.m = Math.max(drag.m, Math.abs(dx)); want = Math.max(-MAX, Math.min(MAX, drag.w + (save.invert ? 1 : -1) * dx / Math.min(W, 700) * 5.2)); } });
const drop = e => { if (!drag) return; if (e.pointerType !== 'mouse') want = 0; if (e.type === 'pointerup' && (e.pointerType === 'mouse' || drag.m < 8)) tapWorld(at(e).x, at(e).y); drag = null; };
V.addEventListener('pointerup', drop); V.addEventListener('pointercancel', drop);
$('plays').addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') want = 0; });
function tapWorld(x, y) { // tap a teammate or a blue ring to play it there
  let b = 80, k = -1; rep.options.forEach((o, i) => { const p = o.mate ? pos(rep, rep.mates.find(m => m.id === o.mate), t) : o.to, v = new THREE.Vector3(p.x, o.mate ? 3.5 : 0, p.y).project(cam); if (v.z > 1) return; const d = Math.hypot((v.x + 1) / 2 * W - x, (1 - v.y) / 2 * H - y); if (d < b) { b = d; k = i; } }); if (k >= 0) choose(k);
}
const held = {};
addEventListener('keydown', e => { if (mode !== 'live') return; const k = e.key.toLowerCase(); if (k === 'p' || k === 'escape') return paused ? resume() : pause(); if (paused) return; if (k >= '1' && k <= '4') choose(k - 1); if (k === 'a' || k === 'arrowleft') { held.l = 1; want = -2.1; } if (k === 'd' || k === 'arrowright') { held.r = 1; want = 2.1; } });
addEventListener('keyup', e => { const k = e.key.toLowerCase(); if (['a', 'd', 'arrowleft', 'arrowright'].includes(k)) want = 0; });
$('plays').onclick = e => { const b = e.target.closest('button'); if (b) choose(+b.dataset.i); };
const go = () => { waiting = false; $('ready').hidden = true; cue(touch ? 'Swipe to look' : 'Look around', 900); };
$('go').onclick = go;
document.querySelectorAll('.inv').forEach(b => b.onchange = () => { save.invert = b.checked; keep(); if (mode === 'home') home(); document.querySelectorAll('.inv').forEach(o => o.checked = save.invert); });
// Full screen has to start from a tap. Once chosen, Start brings it back on the next visit.
const isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
async function goFull() {
  const el = document.documentElement, f = el.requestFullscreen || el.webkitRequestFullscreen;
  try { if (!f) throw 0; await f.call(el, { navigationUI: 'hide' }); return true; } catch { return false; }
}
$('full').onclick = async () => {
  $('nofull').hidden = true;
  if (isFull()) { save.full = false; keep(); try { await (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch {} return; }
  const ok = await goFull(); save.full = ok; keep(); $('nofull').hidden = ok;
};
for (const e of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(e, () => { $('full').textContent = isFull() ? 'Exit full screen' : 'Full screen'; shape(); });
$('start').onclick = () => { if (save.full && !isFull()) goFull(); wake(); demo = false; n = 0; tally = []; recent = []; deck = []; nextRep(); };
// The play freezes where it is; the clock only moves in live(), so nothing jumps on Resume.
function pause() {
  if (mode !== 'live' || paused) return; paused = true; drag = null; want = 0; $('later').hidden = waiting; $('snd').checked = save.sound; levels(); orient();
  $('menu').hidden = false; $('menu').scrollTop = 0; $('resume').focus({ preventScroll: true });
}
function resume() { paused = false; $('menu').hidden = true; wake(); }
$('pause').onclick = pause; $('resume').onclick = resume;
document.addEventListener('visibilitychange', () => { if (document.hidden && !waiting) pause(); });
$('orient').onchange = e => setSideways(e.target.value === 'side'); $('snd').onchange = e => { save.sound = e.target.checked; keep(); };
// Same clip, same side, back to the Ready card. The answer has been seen, so finish() leaves the score alone.
$('retry').onclick = () => { retry = true; rep = Sim.build(Sim.clips.find(c => c.id === rep.clip), save.level, rep.flip); deal(); };
$('next').onclick = () => n >= REPS ? done() : nextRep(); $('quit').onclick = () => tally.length ? done() : home(); $('more').onclick = home;
$('again').onclick = () => { rt = 0; playing = true; }; $('scrub').oninput = e => { playing = false; rt = e.target.value / 1000 * (rep.T + Sim.READY + 0.4); board(); };
document.querySelectorAll('.lv').forEach(b => b.onclick = () => setLevel(save.level + +b.dataset.d)); $('auto').onchange = e => { save.auto = e.target.checked; recent = []; keep(); };
orient(); $('sidebox').hidden = !touch; $('side').onchange = e => setSideways(e.target.checked);
$('posn').onchange = e => { save.posn = e.target.value; keep(); };

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000 || 0); last = now;
  if (mode === 'live') { if (!paused) live(dt); else look(pos(rep, rep.me, t), base + yaw, tilt); gl.render(scene, cam); }
  else if (mode === 'home') { place(1.5); const p = pos(rep, rep.me, 1.5), q = Sim.puck(rep, 1.5); puckMesh.position.set(q.x, 0.12, q.y); stick.visible = false; rings.forEach(r => r.visible = false); look(p, ang(p, q) + (still ? 0 : Math.sin(now / 3500) * 0.3), -0.36 * cam.fov * Math.PI / 180); gl.render(scene, cam); }
  else if (mode === 'review') { if (playing) { rt += dt; if (rt > rep.T + Sim.READY + 0.4) playing = false; } board(); }
  requestAnimationFrame(frame);
}
async function boot() {
  scene3d(); const r = await fetch('clips.json'); if (!r.ok) throw new Error('clips ' + r.status); Sim.load(await r.json()); $('start').disabled = false; $('start').textContent = 'Start session';
  home(); requestAnimationFrame(frame); document.fonts?.ready.then(() => { if (mode === 'home') cast(rep); });
}
boot().catch(e => { console.error(e); $('how').textContent = gl ? 'The plays didn’t load. Check your connection and reload the page.' : 'This browser couldn’t start 3D graphics, which the game needs. Try the latest Chrome, Safari or Firefox.'; $('start').hidden = true; });
window.__game = { get s() { return { mode, t, rep, yaw, n, save, tally }; }, set want(v) { want = v; }, choose, set rt(v) { rt = v; playing = false; } };
}
