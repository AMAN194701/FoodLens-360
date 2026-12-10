/* Build replaces these placeholders with the exact public files and their version. */
const cacheName = '__CACHE__';
const assets = '__ASSETS__';
const files = new Set(assets);
const pages = new Set(['/', '/scanner', '/comparison', '/nutrition', '/basket', '/coach', '/profile', '/history', '/account',
  '/about', '/mission', '/team', '/careers', '/partnerships', '/food-brands', '/research',
  '/contact', '/help', '/faq', '/feedback', '/privacy', '/terms', '/health-disclaimer',
  '/security', '/instagram', '/facebook', '/linkedin', '/x', '/youtube', '/android',
]);

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    try {
      for (const path of assets) {
        const response = await fetch(path, { cache: 'reload', credentials: 'omit', redirect: 'error' });
        const contentType = response.headers.get('content-type') ?? '';
        if (!response.ok || (path !== '/index.html' && contentType.includes('text/html'))) {
          throw new Error('Public application asset unavailable');
        }
        await cache.put(path, response);
      }
    } catch (error) {
      await caches.delete(cacheName);
      throw error;
    }
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'FOODLENS_ACTIVATE' && event.source?.type === 'window') event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    // Keep one previous build for any other open window with old lazy chunk imports.
    const old = names.filter((name) => name.startsWith('foodlens-shell-') && name !== cacheName);
    await Promise.all(old.slice(0,-1).map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('Authorization') || request.headers.has('Range')) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.search) return;
  if (request.mode === 'navigate' && pages.has(url.pathname)) {
    event.respondWith((async () => {
      try {
        const response = await fetch(request, { signal: AbortSignal.timeout(2500) });
        if (response.ok || response.status < 500) return response;
      } catch { /* Use the public offline shell. */ }
      const cache = await caches.open(cacheName);
      return (await cache.match('/index.html')) ?? new Response('FoodLens offline files are unavailable. Reconnect and reload.', { status: 503, headers: {'Content-Type':'text/plain'} });
    })());
  } else if (files.has(url.pathname) || /^\/assets\/[\w.-]+\.(?:js|css|woff2|webp|svg)$/.test(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(cacheName);
      const current = await cache.match(url.pathname);
      if (current) return current;
      if (url.pathname.startsWith('/assets/')) {
        const old = (await caches.keys()).filter((name)=>name.startsWith('foodlens-shell-') && name!==cacheName);
        for (const version of old.reverse()) {
          const hit=await (await caches.open(version)).match(url.pathname);
          if (hit) return hit;
        }
      }
      return fetch(request);
    })());
  }
});
