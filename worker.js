const DEFAULT_FIREBASE_DB_URL = "https://ruhaybah-martyrs-default-rtdb.europe-west1.firebasedatabase.app";
const DEFAULT_FIREBASE_API_KEY = "AIzaSyDnf-OPCHGTqYCRmx_9TT73Giomm446f-A";

const SAFE_KEY_REGEX = /^(martyrs|pending|corrections)\/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$/;
const RATE_WINDOW_MS = 60 * 1000;
const RATE_MAX_REQUESTS = 10;
const ipHits = new Map();

function escapeHtml(text) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeAttr(text) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function truncateText(text, maxLen = 320) {
  const clean = String(text || "").trim();
  if (clean.length <= maxLen) return clean;
  return clean.slice(0, maxLen) + "...";
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

function checkRateLimit(request) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const now = Date.now();
  const entry = ipHits.get(ip);
  if (!entry || now - entry.start > RATE_WINDOW_MS) {
    ipHits.set(ip, { start: now, count: 1 });
    if (ipHits.size > 500) {
      for (const [k, v] of ipHits.entries()) {
        if (now - v.start > RATE_WINDOW_MS) ipHits.delete(k);
      }
    }
    return true;
  }
  entry.count += 1;
  return entry.count <= RATE_MAX_REQUESTS;
}

async function verifyTurnstile(token, request, env) {
  const secret = env.TURNSTILE_SECRET_KEY;
  if (!secret) {
    return { ok: true, skipped: true };
  }
  if (!token || typeof token !== "string") {
    return { ok: false, error: "يرجى إتمام التحقق الأمني (Turnstile) أولاً." };
  }

  const ip = request.headers.get("CF-Connecting-IP") || "";
  const formData = new FormData();
  formData.append("secret", secret);
  formData.append("response", token);
  if (ip) formData.append("remoteip", ip);

  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: formData
    });
    const data = await res.json();
    if (!data || !data.success) {
      return { ok: false, error: "فشل التحقق الأمني (Turnstile)، يرجى المحاولة مجدداً." };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: "تعذر الاتصال بخدمة التحقق الأمني." };
  }
}

async function verifyFirebaseAdmin(request, env) {
  const authHeader = request.headers.get("Authorization") || "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return { ok: false, error: "رمز المصادقة مفقود." };
  }
  const idToken = match[1].trim();
  const apiKey = env.FIREBASE_API_KEY || DEFAULT_FIREBASE_API_KEY;

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken })
      }
    );
    if (!res.ok) {
      return { ok: false, error: "جلسة الإدارة غير صالحة أو منتهية." };
    }
    const data = await res.json();
    const user = data && Array.isArray(data.users) ? data.users[0] : null;
    if (!user || !user.localId) {
      return { ok: false, error: "تعذر التحقق من حساب الإدارة." };
    }
    return { ok: true, uid: user.localId, email: user.email || "" };
  } catch {
    return { ok: false, error: "تعذر التحقق من صلاحية الإدارة." };
  }
}

function parseImageDataUrl(dataUrl, maxBytes) {
  if (typeof dataUrl !== "string" || !dataUrl) return null;
  const match = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return null;
  const mimeType = match[1] === "image/jpg" ? "image/jpeg" : match[1];
  const base64 = match[2];
  let binaryStr;
  try {
    binaryStr = atob(base64);
  } catch {
    return null;
  }
  const len = binaryStr.length;
  if (len === 0 || len > maxBytes) return null;

  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryStr.charCodeAt(i);
  }
  const ext = mimeType === "image/png" ? "png" : mimeType === "image/webp" ? "webp" : "jpg";
  return { mimeType, bytes, ext };
}

async function storePhotoPairInR2(env, scope, fullDataUrl, thumbDataUrl) {
  const parsedFull = parseImageDataUrl(fullDataUrl, 1600 * 1024);
  if (!parsedFull) {
    throw new Error("صيغة الصورة غير صالحة أو حجمها يتجاوز الحد المسموح.");
  }
  const parsedThumb = thumbDataUrl ? parseImageDataUrl(thumbDataUrl, 350 * 1024) : null;

  if (!env.PHOTOS_BUCKET) {
    return {
      photoKey: "",
      photoUrl: "",
      thumbKey: "",
      thumbUrl: "",
      inlineFull: fullDataUrl,
      inlineThumb: thumbDataUrl || fullDataUrl
    };
  }

  const uuid = crypto.randomUUID();
  const photoKey = `${scope}/${uuid}_full.${parsedFull.ext}`;

  await env.PHOTOS_BUCKET.put(photoKey, parsedFull.bytes, {
    httpMetadata: {
      contentType: parsedFull.mimeType,
      cacheControl: "public, max-age=31536000, immutable"
    }
  });

  let thumbKey = "";
  let thumbUrl = "";
  if (parsedThumb) {
    thumbKey = `${scope}/${uuid}_thumb.${parsedThumb.ext}`;
    await env.PHOTOS_BUCKET.put(thumbKey, parsedThumb.bytes, {
      httpMetadata: {
        contentType: parsedThumb.mimeType,
        cacheControl: "public, max-age=31536000, immutable"
      }
    });
    thumbUrl = `/media/${thumbKey}`;
  }

  return {
    photoKey,
    photoUrl: `/media/${photoKey}`,
    thumbKey,
    thumbUrl: thumbUrl || `/media/${photoKey}`,
    inlineFull: "",
    inlineThumb: ""
  };
}

async function sendTelegramMessage(env, lines) {
  const token = env.TELEGRAM_BOT_TOKEN;
  const chatId = env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) {
    return { ok: false, skipped: true };
  }

  try {
    const tgRes = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: lines.filter(Boolean).join("\n"),
        parse_mode: "HTML",
        disable_web_page_preview: true
      })
    });
    return { ok: tgRes.ok };
  } catch {
    return { ok: false };
  }
}

function buildNewMartyrTelegramLines(meta, originUrl, hasPhoto) {
  const category = meta.category === "guest" ? "guest" : "native";
  const originTown = String(meta.originTown || "الرحيبة").trim();
  const categoryLabel =
    category === "guest"
      ? `ارتقى على ثرى الرحيبة (من أبناء ${escapeHtml(originTown)})`
      : "من أبناء مدينة الرحيبة";

  const submitterParts = [
    meta.submitterName ? `الاسم: ${escapeHtml(meta.submitterName)}` : "",
    meta.submitterRelation ? `الصفة: ${escapeHtml(meta.submitterRelation)}` : "",
    meta.submitterContact ? `التواصل: ${escapeHtml(meta.submitterContact)}` : ""
  ].filter(Boolean);

  return [
    "<b>طلب توثيق شهيد جديد</b>",
    "أرشيف شهداء مدينة الرحيبة",
    "",
    `<b>الاسم:</b> ${escapeHtml(meta.fullName)}`,
    meta.nickname ? `<b>الكنية / اللقب:</b> ${escapeHtml(meta.nickname)}` : "",
    `<b>التصنيف:</b> ${categoryLabel}`,
    meta.birthDate ? `<b>الميلاد:</b> ${escapeHtml(meta.birthDate)}` : "",
    `<b>تاريخ الاستشهاد:</b> ${escapeHtml(meta.martyrdomDate)}`,
    `<b>مكان الاستشهاد:</b> ${escapeHtml(meta.martyrdomPlace)}`,
    meta.battle ? `<b>المعركة / الجبهة:</b> ${escapeHtml(meta.battle)}` : "",
    meta.cause ? `<b>السبب:</b> ${escapeHtml(meta.cause)}` : "",
    meta.verificationSource ? `<b>مصدر التوثيق:</b> ${escapeHtml(meta.verificationSource)}` : "",
    `<b>صورة مرفقة (R2):</b> ${hasPhoto ? "نعم" : "لا"}`,
    submitterParts.length ? `\n<b>بيانات المُرسِل (سرية):</b>\n${submitterParts.join(" | ")}` : "",
    meta.story ? `\n<b>نبذة:</b>\n${escapeHtml(truncateText(meta.story, 300))}` : "",
    `\n<a href="${escapeHtml(originUrl)}/admin.html">فتح لوحة الإدارة للمراجعة والاعتماد</a>`
  ];
}

function buildCorrectionTelegramLines(meta, originUrl, hasPhoto) {
  const submitterParts = [
    meta.submitterName ? `الاسم: ${escapeHtml(meta.submitterName)}` : "",
    meta.submitterRelation ? `الصفة: ${escapeHtml(meta.submitterRelation)}` : "",
    meta.submitterContact ? `التواصل: ${escapeHtml(meta.submitterContact)}` : ""
  ].filter(Boolean);

  return [
    "<b>طلب تصحيح أو إضافة بيانات لشهيد</b>",
    "أرشيف شهداء مدينة الرحيبة",
    "",
    `<b>الشهيد:</b> ${escapeHtml(meta.martyrName || "-")}`,
    `<b>نوع الطلب:</b> ${escapeHtml(meta.correctionType || "تصحيح معلومة")}`,
    `<b>صورة مقترحة (R2):</b> ${hasPhoto ? "نعم" : "لا"}`,
    `\n<b>التفاصيل:</b>\n${escapeHtml(truncateText(meta.details || "", 450))}`,
    submitterParts.length ? `\n<b>بيانات المُرسِل (سرية):</b>\n${submitterParts.join(" | ")}` : "",
    `\n<a href="${escapeHtml(originUrl)}/admin.html">فتح لوحة الإدارة لمراجعة التصحيح</a>`
  ];
}

async function handlePublicSubmitPackage(request, env, url) {
  if (request.method !== "POST") {
    return jsonResponse({ ok: false, error: "Method not allowed" }, 405);
  }
  if (!checkRateLimit(request)) {
    return jsonResponse({ ok: false, error: "تم تجاوز عدد الطلبات المسموح مؤقتاً، يرجى الانتظار دقيقة." }, 429);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: "صيغة الطلب غير صالحة." }, 400);
  }

  const tsCheck = await verifyTurnstile(body.turnstileToken, request, env);
  if (!tsCheck.ok) {
    return jsonResponse({ ok: false, error: tsCheck.error }, 403);
  }

  const type = body.type === "correction" ? "correction" : "new_martyr";
  const meta = body.meta || {};

  if (type === "new_martyr") {
    if (!String(meta.fullName || "").trim() || !String(meta.martyrdomDate || "").trim() || !String(meta.martyrdomPlace || "").trim()) {
      return jsonResponse({ ok: false, error: "الحقول الأساسية للشهيد ناقصة." }, 400);
    }
  } else {
    if (!String(meta.martyrId || "").trim() || !String(meta.details || "").trim()) {
      return jsonResponse({ ok: false, error: "يرجى كتابة تفاصيل التصحيح المطلوب." }, 400);
    }
  }

  let photoResult = { photoUrl: "", thumbUrl: "", photoKey: "", thumbKey: "" };
  const hasIncomingPhoto = Boolean(body.fullDataUrl);

  if (hasIncomingPhoto) {
    try {
      const scope = type === "correction" ? "corrections" : "pending";
      photoResult = await storePhotoPairInR2(env, scope, body.fullDataUrl, body.thumbDataUrl);
    } catch (err) {
      return jsonResponse({ ok: false, error: err.message || "تعذر رفع الصورة إلى Cloudflare R2." }, 502);
    }
  }

  const tgLines =
    type === "correction"
      ? buildCorrectionTelegramLines(meta, url.origin, hasIncomingPhoto)
      : buildNewMartyrTelegramLines(meta, url.origin, hasIncomingPhoto);

  const tgRes = await sendTelegramMessage(env, tgLines);

  return jsonResponse({
    ok: true,
    ...photoResult,
    telegramSent: Boolean(tgRes.ok)
  });
}

async function handleAdminPhotoUpload(request, env) {
  if (request.method !== "POST") {
    return jsonResponse({ ok: false, error: "Method not allowed" }, 405);
  }

  const authCheck = await verifyFirebaseAdmin(request, env);
  if (!authCheck.ok) {
    return jsonResponse({ ok: false, error: authCheck.error }, 401);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: "صيغة الطلب غير صالحة." }, 400);
  }

  const scope = body.scope === "pending" ? "pending" : "martyrs";
  try {
    const result = await storePhotoPairInR2(env, scope, body.fullDataUrl, body.thumbDataUrl);
    return jsonResponse({ ok: true, ...result });
  } catch (err) {
    return jsonResponse({ ok: false, error: err.message || "تعذر رفع الصورة إلى R2." }, 502);
  }
}

async function handleAdminPhotoDelete(request, env) {
  if (request.method !== "POST") {
    return jsonResponse({ ok: false, error: "Method not allowed" }, 405);
  }

  const authCheck = await verifyFirebaseAdmin(request, env);
  if (!authCheck.ok) {
    return jsonResponse({ ok: false, error: authCheck.error }, 401);
  }

  if (!env.PHOTOS_BUCKET) {
    return jsonResponse({ ok: true, deleted: 0 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: "Invalid JSON" }, 400);
  }

  const rawKeys = Array.isArray(body.keys) ? body.keys : [];
  const validKeys = rawKeys
    .map((k) => String(k || "").replace(/^\/?media\//, "").trim())
    .filter((k) => SAFE_KEY_REGEX.test(k));

  if (validKeys.length > 0) {
    await env.PHOTOS_BUCKET.delete(validKeys);
  }

  return jsonResponse({ ok: true, deleted: validKeys.length });
}

async function handleMediaGet(request, env, url) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method Not Allowed", { status: 405 });
  }
  if (!env.PHOTOS_BUCKET) {
    return new Response("Storage not configured", { status: 503 });
  }

  const key = decodeURIComponent(url.pathname.slice("/media/".length));
  if (!SAFE_KEY_REGEX.test(key)) {
    return new Response("Not Found", { status: 404 });
  }

  const object = await env.PHOTOS_BUCKET.get(key);
  if (!object) {
    return new Response("Not Found", { status: 404 });
  }

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("ETag", object.httpEtag);
  if (!headers.has("Cache-Control")) {
    headers.set("Cache-Control", "public, max-age=31536000, immutable");
  }

  if (request.headers.get("If-None-Match") === object.httpEtag) {
    return new Response(null, { status: 304, headers });
  }

  return new Response(request.method === "HEAD" ? null : object.body, {
    status: 200,
    headers
  });
}

async function handleIndexWithDynamicOg(request, env, url) {
  const assetRes = await env.ASSETS.fetch(request);
  const martyrId = (url.searchParams.get("id") || "").trim();
  if (!martyrId || !/^[A-Za-z0-9_-]{3,80}$/.test(martyrId)) {
    return assetRes;
  }

  const contentType = assetRes.headers.get("Content-Type") || "";
  if (!contentType.includes("text/html")) {
    return assetRes;
  }

  const dbUrl = (env.FIREBASE_DB_URL || DEFAULT_FIREBASE_DB_URL).replace(/\/+$/, "");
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
    return assetRes;
  }

  if (!martyr || !martyr.fullName) {
    return assetRes;
  }

  const fullName = String(martyr.fullName).trim();
  const nickname = martyr.nickname ? ` (${String(martyr.nickname).trim()})` : "";
  const pageTitle = `الشهيد ${fullName}${nickname} | أرشيف شهداء مدينة الرحيبة`;

  const descParts = [
    martyr.martyrdomDate ? `تاريخ الاستشهاد: ${martyr.martyrdomDate}` : "",
    martyr.martyrdomPlace ? `المكان: ${martyr.martyrdomPlace}` : "",
    martyr.battle ? `المعركة: ${martyr.battle}` : "",
    martyr.category === "guest" && martyr.originTown
      ? `من أبناء ${martyr.originTown} — ارتقى على ثرى الرحيبة`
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

  return new HTMLRewriter()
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
    .on("head", {
      element(el) {
        el.append(`<meta property="og:url" content="${escapeAttr(pageUrl)}" />`, { html: true });
        if (ogImageUrl) {
          el.append(`<meta property="og:image" content="${escapeAttr(ogImageUrl)}" />`, { html: true });
          el.append(`<meta name="twitter:card" content="summary_large_image" />`, { html: true });
          el.append(`<meta name="twitter:image" content="${escapeAttr(ogImageUrl)}" />`, { html: true });
        }
      }
    })
    .transform(assetRes);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname.startsWith("/media/")) {
      return handleMediaGet(request, env, url);
    }

    if (url.pathname === "/api/submit-package") {
      return handlePublicSubmitPackage(request, env, url);
    }

    if (url.pathname === "/api/upload-photo") {
      return handleAdminPhotoUpload(request, env);
    }

    if (url.pathname === "/api/delete-photo") {
      return handleAdminPhotoDelete(request, env);
    }

    if ((url.pathname === "/" || url.pathname === "/index.html") && url.searchParams.has("id")) {
      return handleIndexWithDynamicOg(request, env, url);
    }

    return env.ASSETS.fetch(request);
  }
};
