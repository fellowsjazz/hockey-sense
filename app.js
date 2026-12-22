{
const $ = id => document.getElementById(id), touch = matchMedia('(pointer:coarse)').matches;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

/* ---------- the three games: how the app talks to each one ---------- */
// daily = plays in the daily session. list = where the game keeps its finished sessions. rec = one of those in the app's terms.
// into/from = shared settings written into and read out of the game's own save.
const POS = { All: 'All', C: 'Center', W: 'Wing', D: 'Defense' }, back = v => Object.keys(POS).find(k => POS[k] === v) || 'All';
const GAMES = {
  'shoulder-check': { name: 'Shoulder Check', unit: ['puck', 'pucks'], daily: 6, x: 69, list: 'sessions', score: 'good plays', suffix: '%',
    what: 'A pass is coming. Look over your shoulders, find the pressure and the open man, then make the play.',
    how: touch ? 'Swipe to look around and let go to look back at the puck. Tap a play whenever you’ve decided. It goes when the puck arrives.' : 'Move the mouse left or right to look around, or hold A and D. Press 1 to 4 or click a play whenever you’ve decided. It goes when the puck arrives.',
    rec: s => ({ at: s.d, score: s.good, n: s.n, level: s.level }),
    into: s => ({ full: false, posn: POS[s.pos], sound: s.sound, sideways: s.side, invert: s.invert }), from: v => ({ pos: back(v.posn), sound: !!v.sound, side: !!v.sideways, invert: !!v.invert }) },
  blackout: { name: 'Blackout', unit: ['look', 'looks'], daily: 5, x: 200, list: 'sessions', score: 'average score', suffix: '',
    what: 'Watch a play for about a second. The lights cut, and you answer from memory.',
    how: `${touch ? 'Tap' : 'Click'} the ice to mark where players were, or to pick the open man. The question comes after the lights go out.`,
    rec: s => ({ at: s.d, score: s.score, n: s.n, level: s.level }), mix: { mode: 'mix' },
    into: s => ({ full: false, sound: s.sound, side: s.side }), from: v => ({ sound: !!v.sound, side: !!v.side }) },
  'off-the-puck': { name: 'Off the Puck', unit: ['shift', 'shifts'], daily: 4, x: 331, list: 'past', score: 'average score', suffix: '',
    what: 'Play one skater in a live five-on-five shift. You score for what you do without the puck.',
    how: touch ? 'Drag anywhere to skate, tap where you want to look, and tap Call when you’re open. With the puck, tap a teammate or the net.' : 'Skate with WASD, look with the mouse, and press Space when you’re open. With the puck, click a teammate or the net.',
    rec: s => ({ at: s.at, score: s.avg, n: (s.scores || []).length, level: s.level }),
    into: s => ({ full: false, role: s.pos, mute: !s.sound, side: s.side }), from: v => ({ pos: v.role || 'All', sound: !v.mute, side: !!v.side }) }
};
const IDS = Object.keys(GAMES);

/* ---------- saved state: a copy in this browser, and one that follows the player between devices ---------- */
// Every item is one document: { at, up } where at is when it changed and up is whether the account copy has it.
const KEY = 'hockey-sense', items = {};
try { Object.assign(items, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch {}
const local = () => { try { localStorage.setItem(KEY, JSON.stringify(items)); } catch {} };
const put = (id, body) => { items[id] = { body, at: Date.now(), up: false }; local(); flush(); };
const settings = () => ({ pos: 'All', sound: true, side: false, invert: false, ...items.settings?.body });
const save = g => items['save-' + g]?.body || {};
const level = g => save(g).level || 1;
const log = () => Object.entries(items).filter(([k]) => k.startsWith('s-')).map(([, v]) => v.body).sort((a, b) => a.at - b.at);
let col = null, busy = false, state = 'wait';
async function flush() {
  if (!col || busy) return; busy = true;
  try { for (let k; (k = Object.keys(items).find(k => !items[k].up));) { const it = items[k]; await col.doc(k).set({ body: it.body, at: it.at }); if (items[k] === it) it.up = true; local(); } if (state !== 'lost') state = 'on'; }
  catch (e) { console.warn('sync', e.code || e); state = 'late'; if (e.code === 'revoked' || e.code === 'invalid_argument') { col = null; state = 'lost'; } else setTimeout(flush, 15000); }
  busy = false; syncLine();
}
async function connect() {
  const c = window.claude; if (!c?.use) { state = 'off'; return syncLine(); }
  const [db, user] = await Promise.all([c.use('db'), c.use('user')]), id = user && await user.id(); if (!db || !id) { state = 'off'; return syncLine(); }
  const slow = setTimeout(() => { if (state === 'wait') { state = 'late'; syncLine(); } }, 10000), ref = db.collection('data/users/' + id);
  ref.orderBy('at', 'desc').limit(1000).onSnapshot(snap => {
    let changed = false;
    for (const d of snap.docs) { const v = d.data(), mine = items[d.id]; if (v?.body && !(mine && mine.at >= v.at)) { items[d.id] = { body: v.body, at: v.at, up: true }; changed = true; } }
    if (changed) { local(); draw(); }
    if (!snap.metadata.fromCache) { clearTimeout(slow); if (!col) { col = ref; state = 'on'; } else if (state === 'late') state = 'on'; syncLine(); flush(); }
  }, e => { clearTimeout(slow); console.warn('sync', e.code); col = null; state = 'lost'; syncLine(); });
}
const syncLine = () => $('sync').textContent = { wait: 'Connecting to your saved progress…', on: 'Progress is saved to your Claude account and shows up on your phone and computer.', late: 'Can’t reach your saved progress right now. New results are kept in this browser and sent when the connection is back.', lost: 'Syncing stopped. Reload the page to connect again. New results are kept in this browser.', off: document.documentElement.dataset.site ? 'Progress is saved on this device only.' : 'Progress is saved in this browser only. Open the app while signed in to Claude to sync it.' }[state];

/* ---------- days ---------- */
const dayOf = t => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
const key = d => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`, ago = n => { const d = dayOf(Date.now()); d.setDate(d.getDate() - n); return d; };
// A game counts for a day once one session that day was at least the daily length.
function days() { const m = {}; for (const s of log()) if (GAMES[s.game] && s.n >= GAMES[s.game].daily) { const o = m[key(dayOf(s.at))] ||= {}; o[s.game] = s; } return m; }
const full = o => !!o && IDS.every(g => o[g]);

/* ---------- home ---------- */
const plural = (n, u) => `${n} ${u[n === 1 ? 0 : 1]}`;
function draw() {
  const all = days(), now = all[key(ago(0))] || {}, left = IDS.filter(g => !now[g]), done = !left.length;
  let run = full(now) ? 1 : 0; for (let i = 1; full(all[key(ago(i))]); i++) run++;
  $('head').textContent = done ? 'Done for today' : 'Today’s session';
  $('sub').textContent = (done ? 'Come back tomorrow, or play any game below.' : left.length < 3 ? `Still to play: ${left.map(g => GAMES[g].name).join(' and ')}.` : `${IDS.map(g => plural(GAMES[g].daily, GAMES[g].unit)).join(', ')}. About 10 minutes.`) + (run > 1 ? ` ${run} days in a row.` : '');
  $('start').textContent = done ? 'Play another round' : left.length < 3 ? 'Continue' : 'Start';
  $('week').innerHTML = [6, 5, 4, 3, 2, 1, 0].map(n => { const o = all[key(ago(n))] || {}; return `<div class="${n ? '' : 'now'}">${IDS.map(g => `<i class="${o[g] ? 'on' : ''}"></i>`).join('')}${n ? ago(n).toLocaleDateString([], { weekday: 'short' }) : 'Today'}</div>`; }).join('');
  $('week').setAttribute('aria-label', `Last seven days: ${[6, 5, 4, 3, 2, 1, 0].filter(n => full(all[key(ago(n))])).length} full sessions`);
  rink(now, left[0]); list(); trends(); form();
}
function rink(now, next) {
  const dot = (x, y) => `<circle cx="${x}" cy="${y}" r="2.4" fill="#d3182f"/>`;
  $('rink').innerHTML = `<defs><clipPath id="edge"><rect x="3" y="3" width="394" height="170" rx="54"/></clipPath></defs><g clip-path="url(#edge)"><rect width="400" height="176" fill="#f7fbfd"/>
    <path d="M22 0V176M378 0V176" stroke="#d3182f" stroke-width="1.5"/><path d="M137 0V176M263 0V176" stroke="#1450b4" stroke-width="5"/><path d="M200 0V176" stroke="#d3182f" stroke-width="5" stroke-dasharray="9 5"/>
    <path d="M22 76a12 12 0 0 1 0 24zM378 76a12 12 0 0 0 0 24z" fill="#9fd0ee" stroke="#d3182f" stroke-width="1.5"/>${[[150, 38], [150, 138], [250, 38], [250, 138]].map(p => dot(...p)).join('')}</g>
    <rect x="3" y="3" width="394" height="170" rx="54" fill="none" stroke="#fff" stroke-width="5"/>
    <path d="M69 82C115 20 150 140 200 82S290 20 331 82" fill="none" stroke="#10151c" stroke-width="2" stroke-dasharray="2 6" stroke-linecap="round"/>` +
    IDS.map((g, i) => { const G = GAMES[g], s = now[g], on = g === next; return `<g class="hit" data-g="${g}" tabindex="0" role="button" aria-label="${G.name}${s ? `, done, ${s.score}${G.suffix}` : on ? ', next' : ''}"><circle cx="${G.x}" cy="82" r="38" fill="${s ? '#1450b4' : on ? '#d3182f' : '#fff'}" stroke="${s ? '#1450b4' : '#d3182f'}" stroke-width="3"/>
      <text x="${G.x}" y="96" text-anchor="middle" font-size="40" font-weight="800" fill="${s || on ? '#fff' : '#10151c'}">${s ? esc(s.score) : i + 1}</text>
      <rect x="${G.x - 48}" y="128" width="96" height="22" rx="3" fill="#10151c"/><text x="${G.x}" y="144" text-anchor="middle" font-size="16.5" font-weight="600" fill="#fff">${G.name}</text></g>`; }).join('');
}
const lvHTML = g => `<button data-lv="-1" data-g="${g}" id="dn-${g}" aria-label="Make ${GAMES[g].name} easier" ${level(g) <= 1 ? 'disabled' : ''}>−</button><span class="num">Level ${level(g)}</span><button data-lv="1" data-g="${g}" id="up-${g}" aria-label="Make ${GAMES[g].name} harder" ${level(g) >= 10 ? 'disabled' : ''}>+</button>`;
function list() {
  const had = document.activeElement?.id;
  $('list').innerHTML = IDS.map(g => `<div class="game"><h3>${GAMES[g].name}</h3><button data-open="${g}" id="open-${g}">Play</button><p>${GAMES[g].what}</p><div class="lv">${lvHTML(g)}</div></div>`).join('');
  if (had && $(had) && $('list').contains($(had))) $(had).focus({ preventScroll: true });
}
function setLevel(g, d) { put('save-' + g, { ...save(g), level: Math.max(1, Math.min(10, level(g) + d)) }); }
document.addEventListener('click', e => {
  const b = e.target.closest('[data-lv]'); if (!b) return; const id = b.id, inBrief = $('blv').contains(b); setLevel(b.dataset.g, +b.dataset.lv);
  if (inBrief) { briefLevel(); mount(); ($('blv').querySelector('#' + id + ':not(:disabled)') || $('bgo')).focus(); } else list();
});

/* ---------- progress ---------- */
const obs = new ResizeObserver(() => trends());
function trends() {
  const all = log(), el = $('trends');
  if (el.children.length !== 3) { el.innerHTML = IDS.map(g => `<div class="trend"><h3>${GAMES[g].name}</h3><div class="top"></div><div class="plot" id="plot-${g}"></div></div>`).join(''); obs.observe(el); }
  IDS.forEach((g, i) => chart(el.children[i], GAMES[g], all.filter(s => s.game === g).slice(-20)));
  $('rows').innerHTML = all.slice().reverse().map(s => GAMES[s.game] ? `<tr><td>${esc(new Date(s.at).toLocaleDateString([], { month: 'short', day: 'numeric' }))}</td><td>${GAMES[s.game].name}</td><td class="num">${esc(plural(s.n, GAMES[s.game].unit))}</td><td class="num">${esc(s.score)}${GAMES[s.game].suffix}</td><td class="num">${esc(s.level)}</td></tr>` : '').join('') || '<tr><td colspan="5">Nothing yet.</td></tr>';
}
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
function chart(box, G, d) {
  const top = box.children[1], plot = box.children[2];
  if (!d.length) { top.textContent = ''; plot.innerHTML = '<div class="empty">Play a session to start this chart.</div>'; return; }
  const last = d.at(-1), prev = d.slice(-6, -1), diff = prev.length >= 3 ? Math.round(last.score - mean(prev.map(s => s.score))) : null;
  top.innerHTML = `<b class="num">${esc(last.score)}${G.suffix}</b><span class="mute">${G.score}, level ${esc(last.level)}${diff == null ? '' : diff ? `, ${Math.abs(diff)} ${diff > 0 ? 'above' : 'below'} your recent average` : ', same as your recent average'}</span>`;
  const w = plot.clientWidth || 320, h = 132, x = i => d.length < 2 ? w / 2 + 14 : 34 + i * (w - 46) / (d.length - 1), y = v => 10 + (100 - v) * (h - 22) / 100;
  plot.innerHTML = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${G.name}: ${G.score} over the last ${d.length} sessions, latest ${esc(last.score)}">${[0, 50, 100].map(v => `<path d="M30 ${y(v)}H${w}" stroke="#dbe5ec"/><text x="24" y="${y(v) + 5}" text-anchor="end" font-size="14" fill="#4d5966">${v}</text>`).join('')}
    <path d="M${d.map((s, i) => x(i) + ' ' + y(+s.score || 0)).join('L')}" fill="none" stroke="#1450b4" stroke-width="2" stroke-linejoin="round"/><circle class="pt" cx="${x(d.length - 1)}" cy="${y(+last.score || 0)}" r="5" fill="#1450b4" stroke="#fff" stroke-width="2"/></svg><div class="tip" hidden></div>`;
  const svg = plot.firstChild, tip = plot.lastChild, pt = svg.querySelector('.pt');
  const at = i => { const s = d[i]; pt.setAttribute('cx', x(i)); pt.setAttribute('cy', y(+s.score || 0)); tip.hidden = false; tip.textContent = `${new Date(s.at).toLocaleDateString([], { month: 'short', day: 'numeric' })}: ${s.score}${G.suffix}, level ${s.level}`; const half = tip.offsetWidth / 2; tip.style.left = Math.max(half, Math.min(w - half, x(i))) + 'px'; tip.style.top = y(+s.score || 0) > 50 ? '0' : '96px'; };
  svg.onpointermove = svg.onpointerdown = e => at(Math.max(0, Math.min(d.length - 1, Math.round((e.offsetX - 34) / ((w - 46) / Math.max(1, d.length - 1))))));
  svg.onpointerleave = () => { tip.hidden = true; pt.setAttribute('cx', x(d.length - 1)); pt.setAttribute('cy', y(+last.score || 0)); };
}

/* ---------- settings ---------- */
function form() { const s = settings(); document.querySelectorAll('[name=p]').forEach(r => r.checked = r.value === s.pos); $('s-sound').checked = s.sound; $('s-side').checked = s.side; $('s-invert').checked = s.invert; shape(); }
$('settings').onchange = () => { put('settings', { pos: document.querySelector('[name=p]:checked')?.value || 'All', sound: $('s-sound').checked, side: $('s-side').checked, invert: $('s-invert').checked }); shape(); };
function shape() {
  const turned = settings().side && innerHeight > innerWidth && innerWidth < 600, W = turned ? innerHeight : innerWidth, H = turned ? innerWidth : innerHeight, c = document.documentElement.classList;
  c.toggle('turned', turned); c.toggle('wide', W >= 640); c.toggle('low', H < 520); c.toggle('big', W >= 900 && H >= 640); c.toggle('phone', touch); document.documentElement.style.setProperty('--h', H + 'px'); $('sidebox').hidden = !touch;
}
addEventListener('resize', shape);

/* ---------- full screen: browsers need a tap each visit, so Start asks again if it was on last time ---------- */
const root = document.documentElement, isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement), installed = matchMedia('(display-mode: fullscreen),(display-mode: standalone)').matches;
let wantFull = false; try { wantFull = localStorage.getItem('hockey-sense-full') === '1'; } catch {}
const keepFull = v => { wantFull = v; try { localStorage.setItem('hockey-sense-full', v ? '1' : '0'); } catch {} };
async function goFull() { try { await (root.requestFullscreen || root.webkitRequestFullscreen).call(root, { navigationUI: 'hide' }); return true; } catch { return false; } }
$('full').hidden = installed || !(document.fullscreenEnabled || document.webkitFullscreenEnabled);
$('full').onclick = async () => {
  if (isFull()) { keepFull(false); try { await (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch {} return; }
  if (await goFull()) keepFull(true); else { $('full').hidden = true; $('sub').textContent = 'This browser didn’t allow full screen here.'; }
};
for (const e of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(e, () => { const t = isFull() ? 'Leave full screen' : 'Full screen'; $('full').title = t; $('full').setAttribute('aria-label', t); $('full').querySelector('path').setAttribute('d', isFull() ? 'M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5' : 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5'); shape(); });

/* ---------- playing ---------- */
let play = null, frame = null; // play: { queue, i, daily }
const cur = () => play.queue[play.i];
function mount() { // a fresh frame each time, so a game always starts from the latest save and settings
  const g = cur(), G = GAMES[g], next = play.queue[play.i + 1], S = save(g);
  const past = log().filter(s => s.game === g).slice(-60).map(s => s.raw).filter(Boolean);
  const cfg = { hs: 1, game: g, key: g, daily: play.daily, reps: play.daily ? G.daily : 0, next: next ? `Next: ${GAMES[next].name}` : 'Finish', save: { ...S, ...G.into(settings()), ...(play.daily ? G.mix : null), level: level(g), [G.list]: past } };
  play.last = past.length ? G.rec(past.at(-1)).at : 0; play.ready = false; $('bgo').disabled = true; $('bgo').textContent = 'Loading…';
  frame = document.createElement('iframe'); frame.name = JSON.stringify(cfg); frame.allow = 'autoplay; fullscreen'; frame.title = G.name; frame.src = `games/${g}/index.html`; $('frame').replaceChildren(frame);
}
const briefLevel = () => $('blv').innerHTML = lvHTML(cur());
function open(queue, daily) {
  if (wantFull && !isFull() && !$('full').hidden) goFull();
  play = { queue, i: 0, daily }; $('app').inert = true; $('frame').hidden = false; if (location.hash !== '#play') location.hash = 'play'; enter();
}
function enter() {
  const g = cur(), G = GAMES[g]; $('brief').hidden = !play.daily;
  if (play.daily) { $('bstep').textContent = `${play.i + 1} of ${play.queue.length}: ${plural(G.daily, G.unit)}`; $('bname').textContent = G.name; $('bwhat').textContent = G.what; $('bhow').textContent = G.how; briefLevel(); $('brief').scrollTop = 0; }
  mount();
}
function close() {
  if (!play) return; play = null; frame = null; $('frame').replaceChildren(); $('frame').hidden = $('brief').hidden = true; $('app').inert = false; if (location.hash === '#play') location.hash = 'home'; draw(); $('app').scrollTop = 0; $('start').focus({ preventScroll: true });
}
addEventListener('message', e => {
  if (!play || !frame || e.source !== frame.contentWindow || e.data?.hs !== 1) return; const m = e.data, g = cur(), G = GAMES[g];
  if (m.type === 'ready') { play.ready = true; $('bgo').disabled = false; $('bgo').textContent = 'Start'; if (play.daily) $('bgo').focus({ preventScroll: true }); else frame.focus(); }
  else if (m.type === 'broken') $('brief').hidden = true; // the game shows its own error and a way back
  else if (m.type === 'exit') close();
  else if (m.type === 'next') { if (++play.i < play.queue.length) enter(); else close(); }
  else if (m.type === 'save' && m.save && typeof m.save === 'object') {
    const v = { ...m.save }, done = (v[G.list] || []).at(-1), r = done && G.rec(done); delete v[G.list];
    if (play.daily && G.mix) for (const k in G.mix) { const old = save(g)[k]; if (old === undefined) delete v[k]; else v[k] = old; }
    if (JSON.stringify(v) !== JSON.stringify(save(g))) put('save-' + g, v);
    const was = settings(), now = { ...was, ...G.from(m.save) }; if (JSON.stringify(now) !== JSON.stringify(was)) { put('settings', now); shape(); }
    if (r && r.at > play.last) { play.last = r.at; put(`s-${r.at}-${g}`, { ...r, game: g, raw: done }); }
  }
});
$('bgo').onclick = () => { if (!play?.ready) return; $('brief').hidden = true; frame.contentWindow.postMessage({ hs: 1, type: 'start' }, '*'); frame.focus(); };
$('bback').onclick = close;
$('start').onclick = () => { const now = days()[key(ago(0))] || {}, left = IDS.filter(g => !now[g]); open(left.length ? left : IDS, true); };
$('list').addEventListener('click', e => { const b = e.target.closest('[data-open]'); if (b) open([b.dataset.open], false); });
const spot = e => { const g = e.target.closest('[data-g]'); if (g) open([g.dataset.g], true); }; $('rink').onclick = spot; $('rink').onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); spot(e); } };
document.querySelectorAll('[data-go]').forEach(b => b.onclick = () => $(b.dataset.go).scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }));
addEventListener('hashchange', () => { if (location.hash !== '#play') close(); }); // the phone's back button leaves a game
if (location.hash === '#play') history.replaceState(null, '', '#home');
document.addEventListener('visibilitychange', () => { if (!document.hidden && !play) draw(); });
draw(); syncLine(); connect().catch(e => { console.warn('sync', e); state = 'off'; syncLine(); });
window.__app = { items, log, days };
}
