/* Swadhyay Progressive Web App (PWA) Service Worker */
const CACHE_NAME = 'swadhyay-cache-v10';
const STATIC_CACHE = 'swadhyay-static-v10';

const PRECACHE_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/favicon.svg',
  '/favicon.png',
  '/logo.png',
  '/icon-192.png',
  '/icon-512.png'
];

// URLs/hosts that should never be intercepted by this service worker
const BYPASS_HOSTS = [
  'firestore.googleapis.com',
  'identitytoolkit.googleapis.com',
  'firebaseio.com',
  'securetoken.googleapis.com',
  'accounts.google.com',
  'apis.google.com',
  'firebaseapp.com',
  'google.com',
  'googleapis.com',
  'swadhyay-api.iamhappytoshare.workers.dev'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(PRECACHE_ASSETS).catch((err) => {
        console.warn('[SW] Precache asset fetch issue:', err);
      });
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME && key !== STATIC_CACHE) {
            console.log('[SW] Deleting old cache:', key);
            return caches.delete(key);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;

  // Only handle GET requests
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Bypass Firebase Auth, Google OAuth, Cloudflare internal APIs, and sw.js itself
  if (
    BYPASS_HOSTS.some((host) => url.hostname.includes(host)) ||
    url.pathname.startsWith('/cdn-cgi/') ||
    url.pathname.startsWith('/__/') ||
    url.pathname === '/sw.js' ||
    url.pathname === '/sitemap.xml' ||
    url.pathname === '/robots.txt'
  ) {
    return;
  }

  // 1. Navigation requests (HTML document loads & SPA page refreshes) - Always Network-First
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req, { cache: 'no-store' })
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', clone));
          }
          return networkResponse;
        })
        .catch(async () => {
          // Offline fallback to cached SPA shell
          const cached = await caches.match('/index.html') || await caches.match('/');
          if (cached) return cached;
          return new Response(
            '<!DOCTYPE html><html lang="hi"><head><meta charset="utf-8"><title>Swadhyay - Offline</title><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="font-family:system-ui,-apple-system,sans-serif;display:flex;align-items:center;justify-content:center;min-height:80vh;text-align:center;padding:24px;color:#1e293b;"><div><h2 style="margin-bottom:8px;">आप अभी ऑफ़लाइन हैं</h2><p style="color:#64748b;margin-bottom:20px;">कृपया अपना इंटरनेट कनेक्शन जांचें और पुनः प्रयास करें।</p><button onclick="window.location.reload()" style="background:#16a34a;color:#fff;border:none;padding:10px 24px;border-radius:8px;font-weight:600;cursor:pointer;">पुनः प्रयास करें</button></div></body></html>',
            { headers: { 'Content-Type': 'text/html; charset=utf-8' } }
          );
        })
    );
    return;
  }

  // 2. Hashed Vite build assets (/assets/*) - immutable by content hash
  const isHashedAsset =
    url.origin === self.location.origin && url.pathname.startsWith('/assets/');

  if (isHashedAsset) {
    event.respondWith(
      caches.match(req).then((cachedResponse) => {
        if (cachedResponse) return cachedResponse;
        return fetch(req).then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const responseToCache = networkResponse.clone();
            caches.open(STATIC_CACHE).then((cache) => cache.put(req, responseToCache));
          }
          return networkResponse;
        });
      })
    );
    return;
  }

  // 3. Other Static Assets (non-hashed JS, CSS, Fonts, Images, SVGs, Manifest) - Network-First
  const isStaticAsset =
    url.origin === self.location.origin &&
    /\.(?:js|css|woff2|woff|ttf|png|svg|jpg|jpeg|webp|ico|json)$/i.test(url.pathname);

  const isGoogleFont =
    url.hostname === 'fonts.googleapis.com' ||
    url.hostname === 'fonts.gstatic.com';

  if (isStaticAsset || isGoogleFont) {
    event.respondWith(
      fetch(req, { cache: 'no-cache' })
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const responseToCache = networkResponse.clone();
            caches.open(STATIC_CACHE).then((cache) => {
              cache.put(req, responseToCache);
            });
          }
          return networkResponse;
        })
        .catch(() => caches.match(req))
    );
  }
});
