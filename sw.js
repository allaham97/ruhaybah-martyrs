const CACHE_NAME = "ruhaybah-martyrs-v11.3";
const PRECACHE_URLS = [
  "/",
  "/index.html",
  "/styles.css",
  "/print.css",
  "/font-init.js",
  "/firebase-config.js",
  "/archive-utils.js",
  "/archive-forms.js",
  "/archive-detail.js",
  "/archive-app.js",
  "/canvas-qr-utils.js",
  "/print-booklet.js",
  "/studio-export.js",
  "/manifest.webmanifest",
  "/assets/icon-192.png",
  "/assets/icon-512.png",
  "/assets/apple-touch-icon.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(PRECACHE_URLS.map((url) => cache.add(url)))
    )
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);

  // لا نعترض الطلبات الخارجية أو مسارات API والإدارة والوسائط الديناميكية
  if (
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/admin") ||
    url.pathname.startsWith("/media/")
  ) {
    return;
  }

  // سياسة Network-First لضمان وصول أحدث نسخة دائماً مع دعم العمل دون اتصال
  event.respondWith(
    fetch(req)
      .then((networkRes) => {
        if (networkRes && networkRes.status === 200 && networkRes.type === "basic") {
          const clone = networkRes.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => {});
        }
        return networkRes;
      })
      .catch(async () => {
        const cached = await caches.match(req);
        if (cached) return cached;
        if (req.mode === "navigate") {
          return caches.match("/index.html");
        }
        return new Response("غير متصل بالإنترنت حالياً.", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8" }
        });
      })
  );
});
