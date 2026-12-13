// comollo.kr 홈 화면 앱용 — 화면 파일만 저장해 두고, 글·사진·녹음은 늘 새로 받는다.
const CACHE = 'comollo-v33';
const SHELL = ['./', 'index.html', 'style.css?v=20261214n', 'app.js?v=20261214n', 'config.js?v=20261214n', 'manifest.webmanifest',
  'img/comollo-sketch.png', 'img/comollo-color.png', 'img/face-sketch.png', 'img/face-color.png', 'img/icon-192.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // Firebase·글꼴은 그대로 통과
  // 먼저 새로 받아 보고, 인터넷이 안 되면 저장해 둔 것
  e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request)));
});
