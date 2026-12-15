/* === Service Worker: العمل دون اتصال وتخزين الأرشيف والملفات المقسّمة === */

const CACHE_NAME = "ruhaybah-martyrs-v5";

const CORE_ASSETS = [
  "/",
  "/index.html",
  "/tokens-base.css",
  "/layout-chrome.css",
  "/components-modals.css",
  "/responsive.css",
  "/print.css",
  "/font-init.js",
  "/firebase-config.js",
  "/archive-app.js",
  "/archive-utils.js",
  "/archive-detail.js",
  "/archive-forms.js",
  "/canvas-qr-utils.js",
  "/print-booklet.js",
  "/manifest.webmanifest",
  "/assets/apple-touch-icon.png",
  "/assets/og-default.jpg"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // صفحات التنقل (HTML): شبكة أولاً ثم الكاش كبديل عند انقطاع الاتصال
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put("/index.html", copy));
          return response;
        })
        .catch(() =>
          caches.match(request).then((cached) => cached || caches.match("/index.html"))
        )
    );
    return;
  }

  // الملفات الثابتة والأصول: كاش أولاً مع التحديث في الخلفية
  event.respondWith(
    caches.match(request).then((cachedResponse) => {
      const networkFetch = fetch(request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.ok) {
            const responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, responseClone));
          }
          return networkResponse;
        })
        .catch(() => cachedResponse);

      return cachedResponse || networkFetch;
    })
  );
});
