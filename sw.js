// Offline-first cache. Bump VERSION when you deploy changes.
const VERSION = 'cookie-v6';
const CORE = [
  './', 'index.html', 'manifest.webmanifest', 'styles/main.css',
  'src/main.js', 'src/config.js',
  'src/core/save.js', 'src/core/audio.js',
  'src/dog/model.js', 'src/dog/rig.js', 'src/dog/eyes.js', 'src/dog/undercoat.js', 'src/dog/longcoat.js',
  'src/behaviour/brain.js', 'src/behaviour/defaults.js', 'src/behaviour/locomotion.js', 'src/behaviour/expressions.js', 'src/behaviour/treasures.js',
  'src/world/world.js', 'src/world/foliage.js', 'src/world/dirt.js', 'src/game/ball.js', 'src/game/pointer.js', 'src/ui/hud.js',
  'src/pwa/pwa.js', 'src/pwa/photo.js', 'assets/models/cookie.glb', 'CREDITS.txt',
  'vendor/three.module.js', 'vendor/jsm/OrbitControls.js', 'vendor/jsm/loaders/GLTFLoader.js', 'vendor/jsm/utils/BufferGeometryUtils.js',
  'assets/icons/icon-192.png', 'assets/icons/icon-512.png', 'assets/icons/favicon.png',
];
self.addEventListener('install', (e) => e.waitUntil((async () => {
  const cache = await caches.open(VERSION);
  await cache.addAll(CORE.map((url) => new Request(url, { cache: 'reload' })));
  if (!self.registration.active || (await caches.has('cookie-v1'))) await self.skipWaiting(); // v1 had no update button
})()));

self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const key of await caches.keys()) if (key !== VERSION) await caches.delete(key);
  await self.clients.claim();
})()));

self.addEventListener('message', (e) => { if (e.data === 'activate') self.skipWaiting(); });

// All files of one version are cached together, so the running app never mixes old and new modules.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const hit = await cache.match(e.request, { ignoreSearch: true });
    if (hit) return hit;
    try { return await fetch(e.request); } catch (err) {
      if (e.request.mode === 'navigate') return (await cache.match('index.html')) || Response.error();
      throw err;
    }
  })());
});
