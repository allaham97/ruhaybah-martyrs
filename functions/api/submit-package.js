import { escapeHtml, jsonResponse, fbRequest } from "../_shared.js";

const RATE_WINDOW_MS = 60 * 1000;
const RATE_MAX_REQUESTS = 10;
const ipHits = new Map();

const ALLOWED_HUMANITARIAN_ROLES = new Set(["", "civilian", "child", "medical", "media", "fighter"]);
const ROLE_LABELS_TG = {
  civilian: "مدني",
  child: "طفل",
  medical: "كادر طبي وإسعافي",
  media: "إعلامي وموثق",
  fighter: "ثائر ومقاتل"
};

function truncateText(text, maxLen = 320) {
  const clean = String(text || "").trim();
  if (clean.length <= maxLen) return clean;
  return clean.slice(0, maxLen) + "...";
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
  const secret = String(env.TURNSTILE_SECRET_KEY || "").trim();
  if (!secret) {
    return { ok: false, status: 503, error: "خدمة التحقق الأمني (Turnstile) غير مهيأة في الخادم حالياً." };
  }
  if (!token || typeof token !== "string") {
    return { ok: false, status: 403, error: "يرجى إتمام التحقق الأمني (Turnstile) أولاً." };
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
      return { ok: false, status: 403, error: "فشل التحقق الأمني (Turnstile)، يرجى المحاولة مجدداً." };
    }
    return { ok: true, status: 200 };
  } catch {
    return { ok: false, status: 502, error: "تعذّر الاتصال بخدمة التحقق الأمني." };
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

async function storePhotoPair(env, scope, fullDataUrl, thumbDataUrl) {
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

async function cleanupR2OnFailure(env, photoResult) {
  if (!env.PHOTOS_BUCKET || !photoResult) return;
  const keys = [photoResult.photoKey, photoResult.thumbKey].filter(Boolean);
  if (keys.length > 0) {
    await env.PHOTOS_BUCKET.delete(keys).catch(() => {});
  }
}

function normalizeArabicDigits(str) {
  return String(str || "")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776));
}

function isValidTelegramUrl(url) {
  return /^https:\/\/[^/\s]+\.[^/\s]+/.test(String(url || ""));
}

function isSafeRecordId(id) {
  return /^[A-Za-z0-9_-]{2,80}$/.test(String(id || "").trim());
}

function buildContactButton(contactRaw) {
  const clean = normalizeArabicDigits(contactRaw).trim();
  if (!clean) return null;

  const tgAtMatch = clean.match(/^@([A-Za-z0-9_]{4,32})$/);
  if (tgAtMatch) {
    return { text: "💬 مراسلة المُرسِل تيليجرام", url: `https://t.me/${tgAtMatch[1]}` };
  }

  const tgLinkMatch = clean.match(/^https?:\/\/t\.me\/([A-Za-z0-9_]{4,32})\/?$/i);
  if (tgLinkMatch) {
    return { text: "💬 مراسلة المُرسِل تيليجرام", url: `https://t.me/${tgLinkMatch[1]}` };
  }

  let digits = clean.replace(/[^\d]/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (/^09\d{8}$/.test(digits)) digits = "963" + digits.slice(1);
  else if (/^9\d{8}$/.test(digits)) digits = "963" + digits;

  if (digits.length >= 8 && digits.length <= 15) {
    return { text: "📱 مراسلة المُرسِل واتساب", url: `https://wa.me/${digits}` };
  }
  return null;
}

function buildTelegramKeyboard(type, meta, originUrl, photoResult, recordId) {
  const rows = [];
  const cleanId = String(recordId || "").trim();

  if (isSafeRecordId(cleanId)) {
    if (type === "correction") {
      rows.push([
        { text: "✅ تم التنفيذ", callback_data: `ok_c:${cleanId}` },
        { text: "❌ رفض وحذف", callback_data: `rj_c:${cleanId}` }
      ]);
    } else if (type === "tribute") {
      rows.push([
        { text: "✅ اعتماد ونشر الذكرى", callback_data: `ap_t:${cleanId}` },
        { text: "❌ رفض وحذف", callback_data: `rj_t:${cleanId}` }
      ]);
    } else {
      rows.push([
        { text: "✅ اعتماد ونشر", callback_data: `ap_m:${cleanId}` },
        { text: "❌ رفض وحذف", callback_data: `rj_m:${cleanId}` }
      ]);
    }
  }

  if (isValidTelegramUrl(originUrl)) {
    const martyrPageUrl =
      type === "tribute" && isSafeRecordId(meta.martyrId)
        ? `${originUrl}/?id=${encodeURIComponent(String(meta.martyrId).trim())}`
        : originUrl;
    rows.push([
      { text: "🛡️ لوحة الإدارة", url: `${originUrl}/admin` },
      { text: type === "tribute" ? "🌐 صفحة الشهيد" : "🌐 الأرشيف", url: martyrPageUrl }
    ]);

    if (photoResult && photoResult.photoUrl) {
      const fullPhotoUrl = `${originUrl}${photoResult.photoUrl}`;
      if (isValidTelegramUrl(fullPhotoUrl)) {
        rows.push([{ text: "🖼️ عرض الصورة المرفقة", url: fullPhotoUrl }]);
      }
    }
  }

  const contactBtn = buildContactButton(meta.submitterContact);
  if (contactBtn) rows.push([contactBtn]);

  return rows.length ? { inline_keyboard: rows } : null;
}

async function sendTelegramMessage(env, lines, replyMarkup = null) {
  const token = env.TELEGRAM_BOT_TOKEN;
  const chatId = env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return { ok: false, skipped: true };

  const payload = {
    chat_id: chatId,
    text: lines.filter(Boolean).join("\n"),
    parse_mode: "HTML",
    disable_web_page_preview: true
  };
  if (replyMarkup && Array.isArray(replyMarkup.inline_keyboard) && replyMarkup.inline_keyboard.length > 0) {
    payload.reply_markup = replyMarkup;
  }

  try {
    const tgRes = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    return { ok: tgRes.ok };
  } catch {
    return { ok: false };
  }
}

function buildNewMartyrTelegramLines(meta, hasPhoto) {
  const category = meta.category === "guest" ? "guest" : "native";
  const originTown = String(meta.originTown || "الرحيبة").trim();
  const categoryLabel =
    category === "guest"
      ? `ارتقى على ثرى الرحيبة (من أبناء ${escapeHtml(originTown)})`
      : "من أبناء مدينة الرحيبة";

  const roleLabel = meta.humanitarianRole ? (ROLE_LABELS_TG[meta.humanitarianRole] || "") : "";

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
    roleLabel ? `<b>الفئة الإنسانية:</b> ${escapeHtml(roleLabel)}` : "",
    meta.birthDate ? `<b>الميلاد:</b> ${escapeHtml(meta.birthDate)}` : "",
    meta.detentionDate ? `<b>تاريخ الاعتقال:</b> ${escapeHtml(meta.detentionDate)}` : "",
    `<b>تاريخ الاستشهاد:</b> ${escapeHtml(meta.martyrdomDate)}`,
    `<b>مكان الاستشهاد:</b> ${escapeHtml(meta.martyrdomPlace)}`,
    meta.battle ? `<b>المعركة / الجبهة:</b> ${escapeHtml(meta.battle)}` : "",
    meta.cause ? `<b>السبب:</b> ${escapeHtml(meta.cause)}` : "",
    meta.verificationSource ? `<b>مصدر التوثيق:</b> ${escapeHtml(meta.verificationSource)}` : "",
    `<b>صورة مرفقة:</b> ${hasPhoto ? "نعم" : "لا"}`,
    submitterParts.length ? `\n<b>بيانات المُرسِل (سرية):</b>\n${submitterParts.join(" | ")}` : "",
    meta.story ? `\n<b>نبذة:</b>\n${escapeHtml(truncateText(meta.story, 300))}` : ""
  ];
}

function buildCorrectionTelegramLines(meta, hasPhoto) {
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
    `<b>صورة مقترحة:</b> ${hasPhoto ? "نعم" : "لا"}`,
    `\n<b>التفاصيل:</b>\n${escapeHtml(truncateText(meta.details || "", 450))}`,
    submitterParts.length ? `\n<b>بيانات المُرسِل (سرية):</b>\n${submitterParts.join(" | ")}` : ""
  ];
}

function buildTributeTelegramLines(meta) {
  const authorParts = [
    `<b>الكاتب:</b> ${escapeHtml(meta.authorName || "-")}`,
    meta.authorRelation ? `<b>الصفة / القرابة:</b> ${escapeHtml(meta.authorRelation)}` : ""
  ].filter(Boolean);

  return [
    "<b>💬 كلمة أو ذكرى جديدة عن شهيد</b>",
    "أرشيف شهداء مدينة الرحيبة",
    "",
    `<b>الشهيد:</b> ${escapeHtml(meta.martyrName || "-")}`,
    ...authorParts,
    `\n<b>نص الذكرى:</b>\n${escapeHtml(truncateText(meta.message || "", 650))}`,
    meta.submitterContact ? `\n<b>تواصل الكاتب (سري):</b> ${escapeHtml(meta.submitterContact)}` : ""
  ];
}

export async function onRequest(context) {
  const { request, env } = context;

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
    return jsonResponse({ ok: false, error: tsCheck.error }, tsCheck.status || 403);
  }

  const type =
    body.type === "correction"
      ? "correction"
      : body.type === "tribute"
        ? "tribute"
        : "new_martyr";
  const rawMeta = body.meta || {};
  const now = Date.now();

  let cleanMeta = {};
  if (type === "new_martyr") {
    const fullName = String(rawMeta.fullName || "").trim().slice(0, 150);
    const martyrdomDate = String(rawMeta.martyrdomDate || "").trim().slice(0, 40);
    const martyrdomPlace = String(rawMeta.martyrdomPlace || "").trim().slice(0, 150);
    if (!fullName || !martyrdomDate || !martyrdomPlace) {
      return jsonResponse({ ok: false, error: "الحقول الأساسية للشهيد ناقصة." }, 400);
    }
    const category = rawMeta.category === "guest" ? "guest" : "native";
    const cause = String(rawMeta.cause || "").trim().slice(0, 100);
    const rawRole = String(rawMeta.humanitarianRole || "").trim();
    const humanitarianRole = ALLOWED_HUMANITARIAN_ROLES.has(rawRole) ? rawRole : "";
    const detentionDate =
      cause === "تحت التعذيب في المعتقل"
        ? String(rawMeta.detentionDate || "").trim().slice(0, 40)
        : "";

    cleanMeta = {
      category,
      gender: rawMeta.gender === "female" ? "female" : "male",
      humanitarianRole,
      originTown: category === "guest" ? String(rawMeta.originTown || "").trim().slice(0, 100) : "الرحيبة",
      fullName,
      nickname: String(rawMeta.nickname || "").trim().slice(0, 100),
      birthDate: String(rawMeta.birthDate || "").trim().slice(0, 40),
      detentionDate,
      martyrdomDate,
      martyrdomPlace,
      battle: String(rawMeta.battle || "").trim().slice(0, 150),
      cause,
      verificationSource: String(rawMeta.verificationSource || "توثيق مجتمعي").trim().slice(0, 100),
      story: String(rawMeta.story || "").trim().slice(0, 8000),
      submitterName: String(rawMeta.submitterName || "").trim().slice(0, 100),
      submitterRelation: String(rawMeta.submitterRelation || "").trim().slice(0, 100),
      notifyMethod: ["none", "whatsapp", "telegram"].includes(rawMeta.notifyMethod) ? rawMeta.notifyMethod : "none",
      submitterContact: String(rawMeta.submitterContact || "").trim().slice(0, 120)
    };
  } else if (type === "correction") {
    const martyrId = String(rawMeta.martyrId || "").trim().slice(0, 120);
    const details = String(rawMeta.details || "").trim().slice(0, 2000);
    if (!martyrId || !details) {
      return jsonResponse({ ok: false, error: "يرجى كتابة تفاصيل التصحيح المطلوب." }, 400);
    }
    cleanMeta = {
      martyrId,
      martyrName: String(rawMeta.martyrName || "").trim().slice(0, 150),
      correctionType: String(rawMeta.correctionType || "تصحيح معلومة").trim().slice(0, 100),
      details,
      submitterName: String(rawMeta.submitterName || "").trim().slice(0, 100),
      submitterRelation: String(rawMeta.submitterRelation || "").trim().slice(0, 100),
      notifyMethod: ["none", "whatsapp", "telegram"].includes(rawMeta.notifyMethod) ? rawMeta.notifyMethod : "none",
      submitterContact: String(rawMeta.submitterContact || "").trim().slice(0, 120)
    };
  } else {
    const martyrId = String(rawMeta.martyrId || "").trim().slice(0, 120);
    const authorName = String(rawMeta.authorName || "").trim().slice(0, 100);
    const message = String(rawMeta.message || "").trim();
    if (!martyrId || !authorName || message.length < 5) {
      return jsonResponse({ ok: false, error: "يرجى كتابة الاسم ونص الكلمة أو الذكرى بشكل واضح." }, 400);
    }
    if (message.length > 1200) {
      return jsonResponse({ ok: false, error: "نص الذكرى طويل جداً (الحد الأقصى 1200 حرف)." }, 400);
    }
    cleanMeta = {
      martyrId,
      martyrName: String(rawMeta.martyrName || "").trim().slice(0, 150),
      authorName,
      authorRelation: String(rawMeta.authorRelation || "").trim().slice(0, 100),
      message,
      notifyMethod: ["none", "whatsapp", "telegram"].includes(rawMeta.notifyMethod) ? rawMeta.notifyMethod : "none",
      submitterContact: String(rawMeta.submitterContact || "").trim().slice(0, 120)
    };
  }

  let photoResult = { photoUrl: "", thumbUrl: "", photoKey: "", thumbKey: "", inlineFull: "", inlineThumb: "" };
  const hasIncomingPhoto = type !== "tribute" && Boolean(body.fullDataUrl);

  if (hasIncomingPhoto) {
    try {
      const scope = type === "correction" ? "corrections" : "pending";
      photoResult = await storePhotoPair(env, scope, body.fullDataUrl, body.thumbDataUrl);
    } catch (err) {
      return jsonResponse({ ok: false, error: err.message || "تعذّر معالجة الصورة المرفقة." }, 502);
    }
  }

  let savedRecordId = "";
  try {
    if (type === "new_martyr") {
      const hasPhoto = Boolean(photoResult.photoUrl || photoResult.inlineFull);
      const fbRes = await fbRequest(env, "pending_martyrs", "POST", {
        ...cleanMeta,
        photoUrl: photoResult.photoUrl || "",
        thumbUrl: photoResult.thumbUrl || "",
        thumb: photoResult.thumbUrl ? "" : (photoResult.inlineThumb || ""),
        photoKey: photoResult.photoKey || "",
        thumbKey: photoResult.thumbKey || "",
        hasPhoto,
        status: "pending",
        createdAt: now
      });
      savedRecordId = fbRes?.name || "";
      if (savedRecordId && !photoResult.photoUrl && photoResult.inlineFull) {
        await fbRequest(env, `pending_photos/${savedRecordId}`, "PUT", photoResult.inlineFull);
      }
    } else if (type === "correction") {
      const hasPhoto = Boolean(photoResult.photoUrl || photoResult.inlineFull);
      const fbRes = await fbRequest(env, "correction_requests", "POST", {
        ...cleanMeta,
        photoUrl: photoResult.photoUrl || "",
        thumbUrl: photoResult.thumbUrl || "",
        thumb: photoResult.photoUrl ? "" : (photoResult.inlineThumb || ""),
        photoKey: photoResult.photoKey || "",
        thumbKey: photoResult.thumbKey || "",
        hasPhoto,
        status: "open",
        createdAt: now
      });
      savedRecordId = fbRes?.name || "";
      if (savedRecordId && !photoResult.photoUrl && photoResult.inlineFull) {
        await fbRequest(env, `pending_photos/corr_${savedRecordId}`, "PUT", photoResult.inlineFull);
      }
    } else {
      const fbRes = await fbRequest(env, "pending_tributes", "POST", {
        ...cleanMeta,
        status: "pending",
        createdAt: now
      });
      savedRecordId = fbRes?.name || "";
    }
  } catch (err) {
    await cleanupR2OnFailure(env, photoResult);
    return jsonResponse({ ok: false, error: "تعذّر حفظ الطلب في قاعدة البيانات: " + (err.message || "") }, 502);
  }

  const originUrl = new URL(request.url).origin;
  const tgLines =
    type === "correction"
      ? buildCorrectionTelegramLines(cleanMeta, hasIncomingPhoto)
      : type === "tribute"
        ? buildTributeTelegramLines(cleanMeta)
        : buildNewMartyrTelegramLines(cleanMeta, hasIncomingPhoto);

  const replyMarkup = buildTelegramKeyboard(type, cleanMeta, originUrl, photoResult, savedRecordId);
  const tgRes = await sendTelegramMessage(env, tgLines, replyMarkup);

  return jsonResponse({
    ok: true,
    recordId: savedRecordId,
    photoUrl: photoResult.photoUrl,
    thumbUrl: photoResult.thumbUrl,
    telegramSent: Boolean(tgRes.ok)
  });
}
