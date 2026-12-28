/* loveq 离线壳：导航请求一律走网络，保证每次打开都是最新版 */
const CACHE = 'loveq-v102';

self.addEventListener('install', function (e) {
  self.skipWaiting();
});

self.addEventListener('message', function (e) {
  if (e.data && e.data.type === 'SKIP_WAITING') { self.skipWaiting(); }
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        if (k !== CACHE) return caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  const req = e.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/audio')) return;

  /* 页面本身（index.html）绝不读缓存，每次都拿最新的 */
  const isDoc = req.mode === 'navigate' ||
    (url.pathname === '/' || url.pathname === '/index.html' || /\/$/.test(url.pathname));

  e.respondWith(
    fetch(req, isDoc ? { cache: 'no-store' } : undefined).then(function (res) {
      try {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); });
        }
      } catch (err) {}
      return res;
    }).catch(function () {
      return caches.match(req).then(function (hit) {
        if (hit) return hit;
        if (req.mode === 'navigate') return caches.match('index.html');
      });
    })
  );
});
