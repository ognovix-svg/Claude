// Service Worker: офлайн-кеш застосунку. Після змін у файлах збільшуй CACHE_VERSION.
const CACHE_VERSION = 'miy-den-v1';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/db.js', 'js/ui.js', 'js/calc.js', 'js/auth.js', 'js/sync.js',
  'js/data/foods.js', 'js/data/program.js',
  'js/views/today.js', 'js/views/finance.js', 'js/views/shopping.js', 'js/views/food.js', 'js/views/workouts.js', 'js/views/settings.js',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE_VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE_VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Свої файли: спершу кеш, у фоні оновлення. Запити до Google (синхронізація) не чіпаємо.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(caches.open(CACHE_VERSION).then(async cache => {
    const hit = await cache.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request).then(r => { if (r.ok) cache.put(e.request, r.clone()); return r; }).catch(() => null);
    if (hit) { e.waitUntil(net); return hit; }
    return (await net) || (e.request.mode === 'navigate' ? cache.match('index.html') : Response.error());
  }));
});
