const DEFAULT_FIREBASE_DB_URL = "https://ruhaybah-martyrs-default-rtdb.europe-west1.firebasedatabase.app";

const BLOCKED_PATHS = new Set([
  "/database.rules.json",
  "/wrangler.jsonc",
  "/wrangler.toml",
  "/worker.js",
  "/.assetsignore",
  "/readme.md"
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

  const response = await next();
  const securedResponse = applySecurityHeaders(response, lowerPath);

  if ((lowerPath === "/" || lowerPath === "/index.html") && url.searchParams.has("id")) {
    return injectDynamicOg(securedResponse, env, url);
  }

  return securedResponse;
}
