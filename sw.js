/* =====================================================================
 * sw.js —— 极简 Service Worker
 * ---------------------------------------------------------------------
 * 作用：让页面满足 PWA「可安装」的条件，并在断网时用缓存兜底。
 * 策略：网络优先（network-first）——每次先请求网络，拿不到再用缓存。
 *       这样你改了 data.json 之后刷新，看到的一定是最新内容。
 * ===================================================================== */

const CACHE = 'fday-cache-v2';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(clients.claim());
});

self.addEventListener('fetch', (event) => {
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(event.request, copy));
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});
