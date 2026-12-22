// Website only: offer a new version on the home screen as soon as it has been downloaded.
(() => {
  const sw = navigator.serviceWorker, b = document.getElementById('update'); if (!sw) return; let asked = false;
  sw.addEventListener('controllerchange', () => { if (asked) location.reload(); });
  sw.register('sw.js').then(reg => {
    const offer = () => { if (reg.waiting && sw.controller) b.hidden = false; }; offer();
    reg.addEventListener('updatefound', () => reg.installing?.addEventListener('statechange', offer));
    b.onclick = () => { if (!reg.waiting) return location.reload(); asked = true; b.disabled = true; reg.waiting.postMessage('update'); };
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(e => console.warn(e));
})();
