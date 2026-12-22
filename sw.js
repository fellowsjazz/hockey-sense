// Keeps a full copy of the app so it opens without a connection. build.js fills in the version and file list.
// A new version is fetched in the background. It takes over when the player taps "Update ready", or the next time the app is opened from closed.
const CACHE = 'hockey-sense-4f4561141710', FILES = ['./', "app.js", "bridge.js", "games/blackout/game.js", "games/blackout/index.html", "games/blackout/playbook.js", "games/blackout/plays.js", "games/blackout/rink.js", "games/blackout/sim.js", "games/off-the-puck/ai.js", "games/off-the-puck/core.js", "games/off-the-puck/engine.js", "games/off-the-puck/index.html", "games/off-the-puck/input.js", "games/off-the-puck/main.js", "games/off-the-puck/plays.js", "games/off-the-puck/read.js", "games/off-the-puck/render.js", "games/shoulder-check/clips.json", "games/shoulder-check/game.js", "games/shoulder-check/index.html", "games/shoulder-check/sim.js", "icon-192.png", "icon-512.png", "index.html", "manifest.webmanifest", "three.min.js", "update.js"];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('hockey-sense-') && k !== CACHE).map(k => caches.delete(k))))));
self.addEventListener('message', e => { if (e.data === 'update') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return; const own = new URL(e.request.url).origin === location.origin;
  e.respondWith(caches.match(e.request, { ignoreSearch: own }).then(hit => hit || fetch(e.request).then(r => {
    if (!own && (r.ok || r.type === 'opaque')) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); } return r; // fonts
  })));
});
