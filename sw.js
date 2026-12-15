// comollo.kr 홈 화면 앱용 — 화면 파일만 저장해 두고, 글·사진·녹음은 늘 새로 받는다.
const CACHE = 'comollo-v51';
const SHELL = ['./', 'index.html', 'style.css?v=20261216a', 'app.js?v=20261216a', 'config.js?v=20261216a', 'manifest.webmanifest',
  'img/comollo-sketch.png', 'img/comollo-color.png', 'img/face-sketch.png', 'img/face-color.png', 'img/icon-192.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // Firebase·글꼴은 그대로 통과
  // 먼저 새로 받아 보고, 인터넷이 안 되면 저장해 둔 것
  e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request)));
});

// 새 글 알림: 서버가 보낸 알림을 화면에 띄우고, 누르면 그 글로 간다
self.addEventListener('push', e => {
  let d = {};
  try { const j = e.data ? e.data.json() : {}; d = j.data || j.notification || j; } catch (_) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'comollo', {
    body: d.body || '', icon: 'img/icon-192.png', badge: 'img/icon-192.png', tag: d.tag || 'comollo-new', data: { url: d.url || './' }
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || './', self.registration.scope).href;
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(ws => {
    for (const w of ws) if (w.url.startsWith(self.registration.scope) && 'focus' in w) { w.navigate?.(url); return w.focus(); }
    return clients.openWindow(url);
  }));
});
