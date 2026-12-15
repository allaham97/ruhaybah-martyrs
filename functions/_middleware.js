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
  "/copy-link.js",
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
  <title>استبيان توثيق شهداء مدينة الرحيبة الرسمي</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&display=swap" rel="stylesheet" />
  <style>
    :root {
      --bg-main: #0c100c;
      --card-bg: #151b15;
      --gold: #c9a654;
      --gold-light: #e0c376;
      --gold-dim: rgba(201, 166, 84, 0.28);
      --gold-bg: rgba(201, 166, 84, 0.08);
      --text-main: #eceee9;
      --text-muted: #a6afa5;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: 'Cairo', Tahoma, Arial, sans-serif;
      background-color: var(--bg-main);
      background-image: radial-gradient(circle at top center, #1b241b 0%, var(--bg-main) 65%);
      color: var(--text-main);
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px 14px;
      line-height: 1.8;
    }
    .card {
      width: 100%;
      max-width: 520px;
      background-color: var(--card-bg);
      border: 1px solid var(--gold-dim);
      border-radius: 22px;
      padding: 36px 26px 28px;
      text-align: center;
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.55);
    }
    .flag {
      width: 82px;
      height: 52px;
      margin: 0 auto 22px;
      border-radius: 8px;
      overflow: hidden;
      border: 1px solid rgba(255, 255, 255, 0.15);
      box-shadow: 0 6px 18px rgba(0, 0, 0, 0.4);
      display: flex;
      flex-direction: column;
    }
    .flag-green { flex: 1; background: #007a3d; }
    .flag-white {
      flex: 1;
      background: #ffffff;
      display: flex;
      align-items: center;
      justify-content: space-evenly;
      padding: 0 8px;
    }
    .flag-black { flex: 1; background: #000000; }
    .star { color: #ce1126; font-size: 11px; line-height: 1; }
    .badge {
      display: inline-block;
      padding: 6px 18px;
      border-radius: 50px;
      border: 1px solid var(--gold-dim);
      background: var(--gold-bg);
      color: var(--gold-light);
      font-size: 0.88rem;
      font-weight: 700;
      margin-bottom: 18px;
    }
    h1 {
      color: var(--gold);
      font-size: 1.65rem;
      font-weight: 800;
      line-height: 1.45;
      margin-bottom: 18px;
    }
    .lead {
      font-size: 1rem;
      color: var(--text-main);
      margin-bottom: 22px;
    }
    .details {
      background: rgba(255, 255, 255, 0.03);
      border: 1px solid rgba(201, 166, 84, 0.18);
      border-radius: 14px;
      padding: 16px;
      margin-bottom: 24px;
      text-align: right;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .detail-item {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      font-size: 0.94rem;
      color: var(--text-main);
    }
    .detail-icon { font-size: 1.1rem; flex-shrink: 0; margin-top: 2px; }
    .highlight { color: var(--gold-light); font-weight: 700; }
    .actions {
      display: flex;
      flex-direction: column;
      gap: 10px;
      margin-bottom: 22px;
    }
    .btn-primary {
      display: block;
      width: 100%;
      padding: 14px 20px;
      border-radius: 12px;
      background: linear-gradient(135deg, var(--gold) 0%, #b08d3c 100%);
      color: #0e120e;
      font-size: 1.02rem;
      font-weight: 800;
      text-decoration: none;
    }
    .btn-secondary {
      width: 100%;
      padding: 11px 18px;
      border-radius: 12px;
      background: transparent;
      border: 1px solid var(--gold-dim);
      color: var(--gold-light);
      font-family: 'Cairo', sans-serif;
      font-size: 0.92rem;
      font-weight: 600;
      cursor: pointer;
    }
    .prayer {
      font-size: 0.94rem;
      color: var(--text-muted);
      margin-bottom: 22px;
    }
    .footer {
      border-top: 1px solid rgba(255, 255, 255, 0.08);
      padding-top: 16px;
      font-size: 0.85rem;
      color: var(--text-muted);
    }
    @media (max-width: 480px) {
      .card { padding: 28px 18px 22px; }
      h1 { font-size: 1.42rem; }
      .lead { font-size: 0.95rem; }
    }
  </style>
</head>
<body>
  <main class="card">
    <div class="flag" aria-label="العلم السوري">
      <div class="flag-green"></div>
      <div class="flag-white">
        <span class="star">★</span>
        <span class="star">★</span>
        <span class="star">★</span>
      </div>
      <div class="flag-black"></div>
    </div>
    <div class="badge">نقلاً عن مجلس مدينة الرحيبة</div>
    <h1>استبيان توثيق شهداء مدينة الرحيبة الرسمي</h1>
    <p class="lead">
      يُعلن مجلس مدينة الرحيبة عن إطلاق الاستبيان الرسمي لتوثيق أسماء شهداء المدينة وظروف استشهادهم، حفظاً لذاكرة مدينتهم وتاريخها. نرجو من كلّ أسرةٍ تعبئة بيانات شهيدها بدقّة، ومشاركة الإعلان مع كلّ أسرةٍ لم يصلها الخبر.
    </p>
    <div class="details">
      <div class="detail-item">
        <span class="detail-icon">🗓️</span>
        <div>التسجيل متاحٌ حتى تاريخ <span class="highlight">31 ديسمبر</span>.</div>
      </div>
      <div class="detail-item">
        <span class="detail-icon">🤝</span>
        <div>في حال واجهتم أيّ صعوبةٍ في التعبئة، يمكنكم الاستعانة <span class="highlight">بمختار الحي</span>.</div>
      </div>
    </div>
    <div class="actions">
      <a class="btn-primary" href="https://survey.arruhaybah.com/martyr" target="_blank" rel="noopener noreferrer">
        الانتقال إلى استبيان التوثيق الرسمي
      </a>
      <button class="btn-secondary" id="copyBtn" type="button">
        نسخ رابط الاستبيان
      </button>
    </div>
    <p class="prayer">
      رحم الله شهداءَنا وتقبّلهم عنده، وجزاكم الله خيراً على تعاونكم.
    </p>
    <footer class="footer">
      نُشر للفائدة والتعميم — أرشيف شهداء مدينة الرحيبة
    </footer>
  </main>
  <script src="/copy-link.js" defer></script>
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
