// Runs inside each game's frame, before the game's own scripts. The game thinks it is alone:
// localStorage hands it the save the app chose, and writes go back to the app.
(() => {
  let cfg; try { cfg = JSON.parse(window.name); } catch { return; } if (!cfg || !cfg.hs) return;
  window.HS = cfg; const post = m => parent.postMessage({ hs: 1, game: cfg.game, ...m }, '*');
  const mem = { [cfg.key]: JSON.stringify(cfg.save) };
  Object.defineProperty(window, 'localStorage', { configurable: true, value: {
    getItem: k => mem[k] ?? null, removeItem: k => { delete mem[k]; },
    setItem: (k, v) => { mem[k] = String(v); if (k === cfg.key) post({ type: 'save', save: JSON.parse(v) }); }
  } });
  // Sound can only start after a touch inside this frame, so wake it on each one.
  const AC = window.AudioContext, all = []; if (AC) window.AudioContext = class extends AC { constructor(...a) { super(...a); all.push(this); } };
  addEventListener('pointerdown', () => all.forEach(a => a.state === 'suspended' && a.resume()), true);

  const $ = id => document.getElementById(id), button = (text, type, go) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.onclick = () => post({ type }); if (go) b.className = 'go'; return b; };
  addEventListener('DOMContentLoaded', () => {
    const h = $('home').querySelector('h1'), b = button('All games', 'exit'); b.id = 'hs-home'; h.before(b);
    const css = document.createElement('style'); css.textContent = '#hs-home{justify-self:start;align-self:flex-start;flex:none;width:max-content;min-height:44px;font-size:17px;padding:4px 14px}#full,.full{display:none!important}'; document.head.append(css);
    const row = $('done').querySelector('.row:last-child') || $('done').firstElementChild;
    if (cfg.daily) { row.querySelectorAll('button').forEach(x => x.style.display = 'none'); row.append(button(cfg.next, 'next', true)); }
    else row.append(button('All games', 'exit'));
  });
  // Tell the app when the game can start; then start it, and notice if the player backs out before finishing anything.
  let ready = false;
  const poll = setInterval(() => { const s = $('start'); if (document.readyState !== 'complete' || !s) return; if (s.hidden) { clearInterval(poll); post({ type: 'broken' }); } else if (!s.disabled) { ready = true; clearInterval(poll); post({ type: 'ready' }); } }, 80);
  addEventListener('message', e => {
    if (e.source !== parent || !e.data || e.data.hs !== 1 || e.data.type !== 'start' || !ready) return;
    $('start').click(); new MutationObserver(() => { if (!$('home').hidden) post({ type: 'exit' }); }).observe($('home'), { attributes: true, attributeFilter: ['hidden'] });
  });
})();
