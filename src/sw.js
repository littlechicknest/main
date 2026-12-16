// Little Chick Nest app: pages are always fresh (network first, cached copy only when offline); images and fonts are cached.
const V = 'lcn-v2', BASE = '%BASE%';
const CORE = [BASE, BASE + 'css/site.css', BASE + 'js/site.css', BASE + 'js/site.js']; // what the offline page needs
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(V).then(c => c.addAll(CORE).catch(() => {}))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const r = e.request; const u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || !u.pathname.startsWith(BASE) || /^\/(shop|panel-admin|wp-[^/]*|wc-auth|wc-api|index\.php)(\/|$)/.test(u.pathname)) return; // Supabase, YouTube, Stripe, WordPress: never touched
  if (r.mode === 'navigate') {
    e.respondWith(fetch(r).then(res => { const c = res.clone(); caches.open(V).then(x => x.put(r, c)); return res; }).catch(() => caches.match(r).then(m => m || caches.match(BASE))));
    return;
  }
  // site code + styles: fresh when online, cached copy when offline
  if (/\/(js|css)\/site\.(js|css)$/.test(u.pathname)) { e.respondWith(fetch(r).then(res => { if (res.ok) { const c = res.clone(); caches.open(V).then(x => x.put(r, c)); } return res; }).catch(() => caches.match(r, { ignoreSearch: true }))); return; }
  if (/\/(a|icons)\/|\.woff2$/.test(u.pathname)) e.respondWith(caches.match(r).then(m => m || fetch(r).then(res => { if (res.ok) { const c = res.clone(); caches.open(V).then(x => x.put(r, c)); } return res; })));
});
