/* Amour 离线壳 v2（v104）：
   - 静态资源（css/js/图标）预缓存 + 缓存优先 → 打开秒出，不闪、不卡
   - 页面本身（index.html）网络优先，拿不到就用缓存 → 断网也能开
   - 每次发版只要改 CACHE 号，旧缓存会自动清掉，不会拿旧代码
*/
const CACHE = 'loveq-v132';

const PRECACHE = [
  './',
  'index.html',
  'manifest.json',
  'css/styles.css',
  'css/skin-paper.css',
  'css/theme-wechat.css',
  'css/theme-douyin.css',
  'js/app.js',
  'js/backup-engine.js',
  'js/config.js',
  'js/core.js',
  'js/data.js',
  'js/features.js',
  'js/games.js',
  'js/listen.js',
  'js/listeners.js',
  'js/onboarding.js',
  'js/state.js',
  'js/utils.js',
  'js/features/call.js',
  'js/features/envelope.js',
  'js/features/group-chat.js',
  'js/features/mood.js',
  'js/features/reply-library.js',
  'js/features/message-sheet.js',
  'js/features/stolen-lines.js',
  'js/features/spot-check.js',
  'js/features/scroll-latest.js',
  'js/features/theme-editor.js',
  'img/amour-icon-180.png',
  'img/amour-icon-192.png',
  'img/amour-icon-512.png',
  'img/amour-icon-maskable-512.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      return Promise.all(PRECACHE.map(function (u) {
        return c.add(new Request(u, { cache: 'reload' })).catch(function () {});
      }));
    }).then(function () { return self.skipWaiting(); })
  );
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

function isDoc(req, url) {
  return req.mode === 'navigate' ||
    url.pathname === '/' || url.pathname === '/index.html' || /\/$/.test(url.pathname);
}

/* 页面：网络优先，最多等 2.5 秒；超时/失败就用缓存，保证断网可开 */
function networkFirstDoc(req) {
  return new Promise(function (resolve) {
    var done = false;
    var timer = setTimeout(function () {
      if (done) return;
      done = true;
      caches.match('index.html').then(function (hit) {
        resolve(hit || fetch(req));
      });
    }, 2500);
    fetch(req, { cache: 'no-store' }).then(function (res) {
      if (done) { try { caches.open(CACHE).then(function (c) { c.put('index.html', res.clone()); }); } catch (e) {} return; }
      done = true; clearTimeout(timer);
      try { if (res && res.ok) { var cp = res.clone(); caches.open(CACHE).then(function (c) { c.put('index.html', cp); }); } } catch (e) {}
      resolve(res);
    }).catch(function () {
      if (done) return;
      done = true; clearTimeout(timer);
      caches.match('index.html').then(function (hit) { resolve(hit || fetch(req)); });
    });
  });
}

self.addEventListener('fetch', function (e) {
  const req = e.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/audio')) return;

  if (isDoc(req, url)) {
    e.respondWith(networkFirstDoc(req));
    return;
  }

  /* 静态资源：缓存优先（秒开、不闪），后台顺手更新 */
  e.respondWith(
    caches.match(req).then(function (hit) {
      if (hit) {
        fetch(req).then(function (res) {
          try { if (res && res.ok) { var cp = res.clone(); caches.open(CACHE).then(function (c) { c.put(req, cp); }); } } catch (err) {}
        }).catch(function () {});
        return hit;
      }
      return fetch(req).then(function (res) {
        try { if (res && res.ok) { var cp = res.clone(); caches.open(CACHE).then(function (c) { c.put(req, cp); }); } } catch (err) {}
        return res;
      }).catch(function () {
        return caches.match('index.html');
      });
    })
  );
});
