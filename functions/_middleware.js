// يبقى مفعّلاً افتراضياً (true)، ويمكن التحكم به أيضاً من متغير البيئة MAINTENANCE_MODE في Cloudflare
const MAINTENANCE_MODE = true;

// كلمة السر للمعاينة الخاصة بك (يمكنك تغييرها هنا أو من متغير البيئة PREVIEW_SECRET)
const DEFAULT_PREVIEW_SECRET = "ruhaybah-2026-preview";
const PREVIEW_COOKIE_NAME = "rm_preview_access";

const DEFAULT_FIREBASE_DB_URL = "https://ruhaybah-martyrs-default-rtdb.europe-west1.firebasedatabase.app";

const BLOCKED_PATHS = new Set([
  "/database.rules.json",
  "/wrangler.jsonc",
  "/wrangler.toml",
  "/worker.js",
  "/.assetsignore",
  "/readme.md"
]);

// المسارات المسموح بها أثناء الإغلاق المؤقت حتى تبقى لوحة الإدارة والصور تعمل بشكل طبيعي
const MAINTENANCE_ALLOWED_PREFIXES = [
  "/admin",
  "/api/",
  "/media/",
  "/assets/"
];

const MAINTENANCE_ALLOWED_EXACT = new Set([
  "/firebase-config.js",
  "/archive-utils.js",
  "/canvas-qr-utils.js",
  "/sw.js",
  "/manifest.webmanifest",
  "/robots.txt"
]);

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "SAMEORIGIN",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "Content-Security-Policy": [
    "default-src 'self'",
    "script-src 'self' https://www.gstatic.com https://challenges.cloudflare.com https://*.firebasedatabase.app https://*.europe-west1.firebasedatabase.app https://*.firebaseio.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob: https:",
    "connect-src 'self' https://*.firebaseio.com wss://*.firebaseio.com https://*.firebasedatabase.app wss://*.firebasedatabase.app https://*.europe-west1.firebasedatabase.app wss://*.europe-west1.firebasedatabase.app https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://www.gstatic.com https://challenges.cloudflare.com",
    "frame-src 'self' https://challenges.cloudflare.com https://*.firebaseapp.com https://*.firebasedatabase.app https://*.europe-west1.firebasedatabase.app https://*.firebaseio.com",
    "manifest-src 'self'",
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'"
  ].join("; ")
};

function isMaintenanceEnabled(env) {
  const raw = String(env?.MAINTENANCE_MODE ?? "").trim().toLowerCase();
  if (raw === "false" || raw === "0" || raw === "off") return false;
  if (raw === "true" || raw === "1" || raw === "on") return true;
  return MAINTENANCE_MODE;
}

function hasValidPreviewCookie(request, expectedSecret) {
  const cookieHeader = request.headers.get("Cookie") || "";
  const cookies = cookieHeader.split(";").map((c) => c.trim());
  const target = `${PREVIEW_COOKIE_NAME}=${encodeURIComponent(expectedSecret)}`;
  return cookies.includes(target);
}

function buildMaintenanceHtml() {
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="robots" content="noindex, nofollow" />
  <title>أرشيف شهداء مدينة الرحيبة — إغلاق مؤقت للتدقيق</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Amiri:wght@700&family=IBM+Plex+Sans+Arabic:wght@500;600;700&display=swap" rel="stylesheet" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: "IBM Plex Sans Arabic", Tahoma, Arial, sans-serif;
      background: #0c120f;
      color: #f2f7f3;
      min-height: 100vh;
      display: flex;
      flex-direction: column;
    }
    .flag-bar { width: 100%; height: 6px; display: flex; flex-direction: column; }
    .flag-bar span { flex: 1; display: block; }
    .g { background: #007a3d; }
    .w { background: #f5f7f5; }
    .b { background: #141414; }
    main {
      flex: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px 16px;
    }
    .card {
      width: 100%;
      max-width: 560px;
      background: #131c17;
      border: 1px solid rgba(200, 157, 66, 0.45);
      border-radius: 16px;
      padding: 36px 26px;
      text-align: center;
      box-shadow: 0 16px 40px rgba(0, 0, 0, 0.45);
    }
    .flag-icon {
      width: 74px;
      height: 50px;
      margin: 0 auto 18px;
      border-radius: 7px;
      overflow: hidden;
      border: 1px solid rgba(200, 157, 66, 0.5);
    }
    .flag-icon svg { width: 100%; height: 100%; display: block; }
    .badge {
      display: inline-block;
      background: rgba(200, 157, 66, 0.14);
      border: 1px solid rgba(200, 157, 66, 0.45);
      color: #e4c173;
      font-size: 0.86rem;
      font-weight: 700;
      padding: 4px 14px;
      border-radius: 999px;
      margin-bottom: 14px;
    }
    h1 {
      font-family: "Amiri", serif;
      font-size: 1.95rem;
      color: #c89d42;
      margin-bottom: 14px;
      line-height: 1.35;
    }
    p {
      color: #dce6df;
      font-size: 1.04rem;
      line-height: 1.85;
      margin-bottom: 22px;
    }
    .note {
      font-size: 0.88rem;
      color: #9eb0a5;
      padding-top: 14px;
      border-top: 1px solid #25362c;
    }
  </style>
</head>
<body>
  <div class="flag-bar" aria-hidden="true">
    <span class="g"></span>
    <span class="w"></span>
    <span class="b"></span>
  </div>
  <main>
    <section class="card">
      <div class="flag-icon" aria-hidden="true">
        <svg viewBox="0 0 90 60" xmlns="http://www.w3.org/2000/svg">
          <rect width="90" height="20" y="0" fill="#007a3d" />
          <rect width="90" height="20" y="20" fill="#f5f7f5" />
          <rect width="90" height="20" y="40" fill="#141414" />
          <g fill="#c9302c">
            <polygon points="22,23.5 23.53,27.9 28.18,27.99 24.47,30.8 25.82,35.26 22,32.6 18.18,35.26 19.53,30.8 15.82,27.99 20.47,27.9" />
            <polygon points="45,23.5 46.53,27.9 51.18,27.99 47.47,30.8 48.82,35.26 45,32.6 41.18,35.26 42.53,30.8 38.82,27.99 43.47,27.9" />
            <polygon points="68,23.5 69.53,27.9 74.18,27.99 70.47,30.8 71.82,35.26 68,32.6 64.18,35.26 65.53,30.8 61.82,27.99 66.47,27.9" />
          </g>
        </svg>
      </div>
      <div class="badge">إغلاق مؤقت للتدقيق</div>
      <h1>أرشيف شهداء مدينة الرحيبة</h1>
      <p>
        حرصاً منا على تقديم معلومات دقيقة وموثوقة تليق بتضحيات الشهداء وتحفظ أمانة التوثيق، تم إغلاق الموقع بشكل مؤقت لإجراء مراجعة شاملة وتدقيق للبيانات، وسوف يُعاد فتحه مرة أخرى فور الانتهاء إن شاء الله.
      </p>
      <div class="note">نشكركم على تفهمكم وتعاونكم — أرشيف شهداء مدينة الرحيبة</div>
    </section>
  </main>
</body>
</html>`;
}

function isAllowedDuringMaintenance(lowerPath) {
  if (MAINTENANCE_ALLOWED_EXACT.has(lowerPath)) return true;
  return MAINTENANCE_ALLOWED_PREFIXES.some((prefix) => lowerPath.startsWith(prefix));
}

function escapeAttr(text) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function applySecurityHeaders(response, lowerPath = "") {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
    headers.set(key, value);
  }
  if (lowerPath === "/admin" || lowerPath === "/admin.html" || lowerPath.startsWith("/api/")) {
    headers.set("X-Robots-Tag", "noindex, nofollow");
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

async function injectDynamicOg(response, env, url) {
  const martyrId = (url.searchParams.get("id") || "").trim();
  if (!martyrId || !/^[A-Za-z0-9_-]{3,80}$/.test(martyrId)) {
    return response;
  }

  const contentType = response.headers.get("Content-Type") || "";
  if (!contentType.includes("text/html")) {
    return response;
  }

  const dbUrl = String(
    env.FIREBASE_DATABASE_URL || env.FIREBASE_DB_URL || DEFAULT_FIREBASE_DB_URL
  ).replace(/\/+$/, "");

  let martyr = null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const fbRes = await fetch(`${dbUrl}/martyrs/${encodeURIComponent(martyrId)}.json`, {
      signal: controller.signal
    });
    clearTimeout(timer);
    if (fbRes.ok) {
      martyr = await fbRes.json();
    }
  } catch {
    return response;
  }

  if (!martyr || !martyr.fullName) {
    return response;
  }

  const isFemale = martyr.gender === "female";
  const titlePrefix = isFemale ? "الشهيدة" : "الشهيد";
  const fullName = String(martyr.fullName).trim();
  const nickname = martyr.nickname ? ` (${String(martyr.nickname).trim()})` : "";
  const pageTitle = `${titlePrefix} ${fullName}${nickname} | أرشيف شهداء مدينة الرحيبة`;

  const descParts = [
    martyr.martyrdomDate ? `تاريخ الاستشهاد: ${martyr.martyrdomDate}` : "",
    martyr.martyrdomPlace ? `المكان: ${martyr.martyrdomPlace}` : "",
    martyr.battle ? `المعركة: ${martyr.battle}` : "",
    martyr.category === "guest" && martyr.originTown
      ? `من أبناء ${martyr.originTown} — ${isFemale ? "ارتقت" : "ارتقى"} على ثرى الرحيبة`
      : ""
  ].filter(Boolean);
  const pageDesc =
    descParts.join(" • ") ||
    "سجل توثيقي مجتمعي لحفظ أسماء وسير شهداء مدينة الرحيبة ومن ارتقى على ثراها.";

  const candidateImg = martyr.photoUrl || martyr.thumbUrl || "";
  let ogImageUrl = "";
  if (candidateImg.startsWith("/media/")) {
    ogImageUrl = `${url.origin}${candidateImg}`;
  } else if (/^https?:\/\//i.test(candidateImg)) {
    ogImageUrl = candidateImg;
  }

  const pageUrl = `${url.origin}/?id=${encodeURIComponent(martyrId)}`;

  let rewriter = new HTMLRewriter()
    .on("title", {
      element(el) {
        el.setInnerContent(pageTitle);
      }
    })
    .on('meta[name="description"]', {
      element(el) {
        el.setAttribute("content", pageDesc);
      }
    })
    .on('meta[property="og:title"]', {
      element(el) {
        el.setAttribute("content", pageTitle);
      }
    })
    .on('meta[property="og:description"]', {
      element(el) {
        el.setAttribute("content", pageDesc);
      }
    })
    .on('meta[name="twitter:title"]', {
      element(el) {
        el.setAttribute("content", pageTitle);
      }
    })
    .on('meta[name="twitter:description"]', {
      element(el) {
        el.setAttribute("content", pageDesc);
      }
    });

  if (ogImageUrl) {
    rewriter = rewriter
      .on('meta[property="og:image"]', {
        element(el) {
          el.setAttribute("content", ogImageUrl);
        }
      })
      .on('meta[name="twitter:image"]', {
        element(el) {
          el.setAttribute("content", ogImageUrl);
        }
      });
  }

  return rewriter
    .on("head", {
      element(el) {
        el.append(`<link rel="canonical" href="${escapeAttr(pageUrl)}" />`, { html: true });
        el.append(`<meta property="og:url" content="${escapeAttr(pageUrl)}" />`, { html: true });
      }
    })
    .transform(response);
}

export async function onRequest(context) {
  const { request, env, next } = context;
  const url = new URL(request.url);
  const lowerPath = url.pathname.toLowerCase();

  if (BLOCKED_PATHS.has(lowerPath) || lowerPath.startsWith("/.git")) {
    return applySecurityHeaders(new Response("Not Found", { status: 404 }), lowerPath);
  }

  const previewSecret = String(env.PREVIEW_SECRET || DEFAULT_PREVIEW_SECRET).trim();

  if (url.searchParams.get("preview") === previewSecret) {
    const cleanUrl = new URL(url.toString());
    cleanUrl.searchParams.delete("preview");
    return new Response(null, {
      status: 302,
      headers: {
        Location: cleanUrl.pathname + cleanUrl.search,
        "Set-Cookie": `${PREVIEW_COOKIE_NAME}=${encodeURIComponent(previewSecret)}; Path=/; Max-Age=604800; HttpOnly; Secure; SameSite=Lax`,
        "Cache-Control": "no-store"
      }
    });
  }

  if (url.searchParams.get("exit_preview") === "1") {
    const cleanUrl = new URL(url.toString());
    cleanUrl.searchParams.delete("exit_preview");
    return new Response(null, {
      status: 302,
      headers: {
        Location: cleanUrl.pathname + cleanUrl.search,
        "Set-Cookie": `${PREVIEW_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`,
        "Cache-Control": "no-store"
      }
    });
  }

  const maintenanceActive = isMaintenanceEnabled(env);
  const isPreviewUser = hasValidPreviewCookie(request, previewSecret);

  if (maintenanceActive && !isPreviewUser && !isAllowedDuringMaintenance(lowerPath)) {
    const maintenanceRes = new Response(buildMaintenanceHtml(), {
      status: 503,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Retry-After": "86400"
      }
    });
    return applySecurityHeaders(maintenanceRes, lowerPath);
  }

  const response = await next();
  const securedResponse = applySecurityHeaders(response, lowerPath);

  if ((lowerPath === "/" || lowerPath === "/index.html") && url.searchParams.has("id")) {
    return injectDynamicOg(securedResponse, env, url);
  }

  return securedResponse;
}
