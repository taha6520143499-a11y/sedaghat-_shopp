// Service Worker for Sedaghat Dried Fruits & Saffron (خشکبار صداقت)
// v38: Instant 0ms install + self-healing cache purge + stuck client auto-reload for Iranian internet (نت ایران و نت ملی)

const CACHE_NAME = 'sedaghat-saffron-native-app-v65';

self.addEventListener('install', () => {
  // Activate immediately without blocking on slow network downloads
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const keys = await caches.keys();
        await Promise.all(
          keys.map((key) => {
            if (key !== CACHE_NAME) {
              return caches.delete(key);
            }
          })
        );
      } catch (e) {}

      await self.clients.claim();

      // Background warm-up of offline fallback without blocking activation
      caches
        .open(CACHE_NAME)
        .then((cache) => {
          ['/compact.html', '/manifest.webmanifest', '/icon.svg'].forEach((url) => {
            fetch(url, { cache: 'reload' })
              .then((res) => {
                if (res && res.ok) cache.put(url, res);
              })
              .catch(() => {});
          });
        })
        .catch(() => {});
    })()
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  if (
    url.pathname.endsWith('.apk') ||
    url.pathname.endsWith('.zip') ||
    url.pathname.startsWith('/download-') ||
    url.pathname === '/cloud-catalog.json'
  ) {
    return;
  }

  // API requests: Network first, fallback to cache
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          const ct = (response.headers.get('content-type') || '').toLowerCase();
          if (response && response.status === 200 && ct.includes('json')) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return response;
        })
        .catch(() => caches.match(event.request))
    );
    return;
  }

  // HTML Navigation: Always Network-First so updates appear immediately; fallback to cache or compact.html when offline/نت ملی
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return response;
        })
        .catch(async () => {
          const cached =
            (await caches.match(event.request)) ||
            (await caches.match('/index.html')) ||
            (await caches.match('/')) ||
            (await caches.match('/compact.html'));
          return cached || Response.error();
        })
    );
    return;
  }

  // JS & CSS bundles: Network-First with MIME validation (never cache 200.html as a JS/CSS file!)
  if (url.pathname.endsWith('.js') || url.pathname.endsWith('.css')) {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          const contentType = (response.headers.get('content-type') || '').toLowerCase();
          const isHtmlTrap = contentType.includes('text/html');
          if (response && response.status === 200 && !isHtmlTrap) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
            return response;
          }
          // If server returned text/html for an old hashed JS/CSS file, fallback to deterministic /assets/index.js or /assets/index.css
          if (url.pathname.endsWith('.js')) {
            return fetch('/assets/index.js');
          }
          if (url.pathname.endsWith('.css')) {
            return fetch('/assets/index.css');
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(event.request);
          if (cached) return cached;
          if (url.pathname.endsWith('.js')) return caches.match('/assets/index.js');
          if (url.pathname.endsWith('.css')) return caches.match('/assets/index.css');
          return Response.error();
        })
    );
    return;
  }

  // Fonts & Images: Cache-First ONLY if content-type is NOT text/html (prevents 404/SPA HTML trap!)
  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      const fetchPromise = fetch(event.request)
        .then((networkResponse) => {
          const ct = (networkResponse.headers.get('content-type') || '').toLowerCase();
          if (networkResponse && networkResponse.status === 200 && !ct.includes('text/html')) {
            const responseToCache = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(event.request, responseToCache);
            });
          }
          return networkResponse;
        })
        .catch(() => cachedResponse);

      return cachedResponse || fetchPromise;
    })
  );
});
