const DEFAULT_DB_URL = "https://ruhaybah-martyrs-default-rtdb.europe-west1.firebasedatabase.app";
const SUBSCRIBER_TTL_SECONDS = 60 * 60 * 24 * 90; // 90 يوماً

let cachedAccessToken = "";
let cachedTokenExpiry = 0;

function escapeHtml(text) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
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

function base64UrlEncode(input) {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : new Uint8Array(input);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function pemToArrayBuffer(pem) {
  const normalized = String(pem || "").replace(/\\n/g, "\n");
  const base64 = normalized
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "");
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function parseServiceAccount(env) {
  if (env.FIREBASE_SERVICE_ACCOUNT) {
    try {
      const parsed = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT);
      if (parsed.client_email && parsed.private_key) {
        return {
          clientEmail: parsed.client_email,
          privateKey: parsed.private_key
        };
      }
    } catch {
      throw new Error("صيغة متغير FIREBASE_SERVICE_ACCOUNT ليست JSON صالحاً.");
    }
  }

  if (env.FIREBASE_CLIENT_EMAIL && env.FIREBASE_PRIVATE_KEY) {
    return {
      clientEmail: env.FIREBASE_CLIENT_EMAIL,
      privateKey: env.FIREBASE_PRIVATE_KEY
    };
  }

  throw new Error("متغير FIREBASE_SERVICE_ACCOUNT غير مضاف في إعدادات Cloudflare Pages.");
}

async function getFirebaseAccessToken(env) {
  const now = Math.floor(Date.now() / 1000);
  if (cachedAccessToken && cachedTokenExpiry - 60 > now) {
    return cachedAccessToken;
  }

  const { clientEmail, privateKey } = parseServiceAccount(env);

  const header = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: clientEmail,
      scope: "https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600
    })
  );

  const signingInput = `${header}.${payload}`;
  const cryptoKey = await crypto.subtle.importKey(
    "pkcs8",
    pemToArrayBuffer(privateKey),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    cryptoKey,
    new TextEncoder().encode(signingInput)
  );

  const assertion = `${signingInput}.${base64UrlEncode(signature)}`;

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `grant_type=${encodeURIComponent("urn:ietf:params:oauth:grant-type:jwt-bearer")}&assertion=${encodeURIComponent(assertion)}`
  });

  const tokenData = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !tokenData.access_token) {
    throw new Error("فشل الحصول على رمز المصادقة من Google/Firebase.");
  }

  cachedAccessToken = tokenData.access_token;
  cachedTokenExpiry = now + Number(tokenData.expires_in || 3600);
  return cachedAccessToken;
}

function getDbBaseUrl(env) {
  return String(env.FIREBASE_DATABASE_URL || DEFAULT_DB_URL).replace(/\/+$/, "");
}

async function fbRequest(env, path, method = "GET", body = undefined) {
  const token = await getFirebaseAccessToken(env);
  const cleanPath = String(path || "").replace(/^\/+|\/+$/g, "");
  const url = `${getDbBaseUrl(env)}/${cleanPath ? cleanPath + ".json" : ".json"}?access_token=${encodeURIComponent(token)}`;

  const opts = { method };
  if (body !== undefined) {
    opts.headers = { "Content-Type": "application/json" };
    opts.body = JSON.stringify(body);
  }

  const res = await fetch(url, opts);
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const errMsg = data && data.error ? data.error : `HTTP ${res.status}`;
    throw new Error(`خطأ Firebase: ${errMsg}`);
  }
  return data;
}

async function tgApi(env, method, payload) {
  const token = env.TELEGRAM_BOT_TOKEN;
  if (!token) return null;
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  return res.json().catch(() => null);
}

async function answerCallback(env, callbackQueryId, text, showAlert = false) {
  return tgApi(env, "answerCallbackQuery", {
    callback_query_id: callbackQueryId,
    text,
    show_alert: showAlert
  });
}

function parseSubscriberStartPayload(rawPayload) {
  const clean = String(rawPayload || "").trim();
  if (!clean) return null;
  const match = clean.match(/^([nct])_([A-Za-z0-9_-]{4,120})$/);
  if (!match) return null;

  const prefixMap = {
    n: "new_martyr",
    c: "correction",
    t: "tribute"
  };

  return {
    key: clean,
    type: prefixMap[match[1]],
    recordId: match[2]
  };
}

async function handleSubscriberStart(env, msg, startParam, originUrl) {
  const chatId = String(msg.chat?.id || "");
  if (!chatId) return;

  if (!env.NOTIFY_KV) {
    await tgApi(env, "sendMessage", {
      chat_id: chatId,
      text: "⚠️ خدمة الإشعارات التلقائية غير مهيأة حالياً في الخادم، يمكنك متابعة الطلب عبر واتساب أو التواصل مع الإدارة."
    });
    return;
  }

  const parsed = parseSubscriberStartPayload(startParam);
  if (!parsed) {
    await tgApi(env, "sendMessage", {
      chat_id: chatId,
      text: "أهلاً بك في بوت <b>أرشيف شهداء مدينة الرحيبة</b>.\nلتلقي إشعار عند قبول طلبك أو تعديلك، استخدم زر التفعيل في صفحة الأرشيف بعد إرسال الطلب.",
      parse_mode: "HTML",
      reply_markup: {
        inline_keyboard: [[{ text: "🌐 زيارة أرشيف شهداء الرحيبة", url: originUrl }]]
      }
    });
    return;
  }

  await env.NOTIFY_KV.put(
    `sub:${parsed.key}`,
    JSON.stringify({
      chatId,
      type: parsed.type,
      recordId: parsed.recordId,
      linkedAt: Date.now()
    }),
    { expirationTtl: SUBSCRIBER_TTL_SECONDS }
  );

  const labelMap = {
    new_martyr: "طلب توثيق شهيد",
    correction: "طلب تصحيح أو إضافة صورة",
    tribute: "كلمة أو ذكرى عن شهيد"
  };

  await tgApi(env, "sendMessage", {
    chat_id: chatId,
    text: [
      "✅ <b>تم تفعيل الإشعار التلقائي بنجاح</b>",
      "",
      `تم ربط هذه المحادثة بـ (${escapeHtml(labelMap[parsed.type] || "طلبك")}) في <b>أرشيف شهداء مدينة الرحيبة</b>.`,
      "سنرسل لك رسالة هنا تلقائياً فور مراجعة الطلب واعتماده أو معالجته."
    ].join("\n"),
    parse_mode: "HTML"
  });
}

async function deleteR2Photos(env, record) {
  if (!env.PHOTOS_BUCKET || !record) return;
  const keys = [record.photoKey, record.thumbKey].filter(Boolean);
  for (const key of keys) {
    try {
      await env.PHOTOS_BUCKET.delete(key);
    } catch {
      // تجاهل فشل الحذف الثانوي
    }
  }
}

async function approvePendingMartyr(env, id) {
  const pending = await fbRequest(env, `pending_martyrs/${id}`, "GET");
  if (!pending) {
    return { ok: false, notFound: true };
  }

  let pendingPhoto = null;
  if (pending.hasPhoto && !pending.photoUrl) {
    pendingPhoto = await fbRequest(env, `pending_photos/${id}`, "GET");
  }

  const publicRecord = {
    category: pending.category === "guest" ? "guest" : "native",
    gender: pending.gender === "female" ? "female" : "male",
    originTown: pending.originTown || "الرحيبة",
    fullName: pending.fullName || "",
    nickname: pending.nickname || "",
    birthDate: pending.birthDate || "",
    martyrdomDate: pending.martyrdomDate || "",
    martyrdomPlace: pending.martyrdomPlace || "",
    battle: pending.battle || "",
    cause: pending.cause || "",
    verificationSource: pending.verificationSource || "توثيق مجتمعي",
    story: pending.story || "",
    photoUrl: pending.photoUrl || "",
    thumbUrl: pending.thumbUrl || "",
    thumb: pending.thumb || "",
    photoKey: pending.photoKey || "",
    thumbKey: pending.thumbKey || "",
    hasPhoto: Boolean(pending.hasPhoto || pending.photoUrl || pendingPhoto),
    createdAt: pending.createdAt || Date.now(),
    approvedAt: Date.now()
  };

  const updates = {
    [`martyrs/${id}`]: publicRecord,
    [`pending_martyrs/${id}`]: null
  };

  if (pending.submitterName || pending.submitterRelation || pending.submitterContact) {
    updates[`martyr_private/${id}`] = {
      submitterName: pending.submitterName || "",
      submitterRelation: pending.submitterRelation || "",
      submitterContact: pending.submitterContact || "",
      submittedAt: pending.createdAt || Date.now()
    };
  }

  if (pendingPhoto) {
    updates[`martyr_photos/${id}`] = pendingPhoto;
    updates[`pending_photos/${id}`] = null;
  }

  await fbRequest(env, "", "PATCH", updates);
  return { ok: true, fullName: publicRecord.fullName };
}

async function rejectPendingMartyr(env, id) {
  const pending = await fbRequest(env, `pending_martyrs/${id}`, "GET");
  if (!pending) {
    return { ok: false, notFound: true };
  }

  await deleteR2Photos(env, pending);

  await fbRequest(env, "", "PATCH", {
    [`pending_martyrs/${id}`]: null,
    [`pending_photos/${id}`]: null
  });

  return { ok: true, fullName: pending.fullName || "" };
}

async function resolveCorrection(env, id) {
  const corr = await fbRequest(env, `correction_requests/${id}`, "GET");
  if (!corr) {
    return { ok: false, notFound: true };
  }

  await fbRequest(env, `correction_requests/${id}`, "PATCH", {
    status: "resolved",
    resolvedAt: Date.now()
  });

  return { ok: true, martyrName: corr.martyrName || "" };
}

async function rejectCorrection(env, id) {
  const corr = await fbRequest(env, `correction_requests/${id}`, "GET");
  if (!corr) {
    return { ok: false, notFound: true };
  }

  await deleteR2Photos(env, corr);

  await fbRequest(env, "", "PATCH", {
    [`correction_requests/${id}`]: null,
    [`pending_photos/corr_${id}`]: null
  });

  return { ok: true, martyrName: corr.martyrName || "" };
}

async function approvePendingTribute(env, id) {
  const pending = await fbRequest(env, `pending_tributes/${id}`, "GET");
  if (!pending) {
    return { ok: false, notFound: true };
  }

  const martyrId = String(pending.martyrId || "").trim();
  if (!martyrId) {
    return { ok: false, notFound: true };
  }

  const now = Date.now();
  const publicTribute = {
    martyrId,
    martyrName: pending.martyrName || "",
    authorName: pending.authorName || "",
    authorRelation: pending.authorRelation || "",
    message: pending.message || "",
    createdAt: pending.createdAt || now,
    approvedAt: now
  };

  const updates = {
    [`martyr_tributes/${martyrId}/${id}`]: publicTribute,
    [`pending_tributes/${id}`]: null
  };

  if (pending.submitterContact) {
    updates[`tribute_private/${id}`] = {
      martyrId,
      authorName: pending.authorName || "",
      submitterContact: pending.submitterContact || "",
      submittedAt: pending.createdAt || now
    };
  }

  await fbRequest(env, "", "PATCH", updates);
  return { ok: true, martyrId, martyrName: pending.martyrName || "" };
}

async function rejectPendingTribute(env, id) {
  const pending = await fbRequest(env, `pending_tributes/${id}`, "GET");
  if (!pending) {
    return { ok: false, notFound: true };
  }

  await fbRequest(env, "", "PATCH", {
    [`pending_tributes/${id}`]: null
  });

  return { ok: true, martyrName: pending.martyrName || "" };
}

function buildMainMenuKeyboard(originUrl) {
  return {
    inline_keyboard: [
      [
        { text: "⏳ الطلبات المعلقة", callback_data: "cmd:pending" },
        { text: "✏️ طلبات التصحيح", callback_data: "cmd:corrections" }
      ],
      [
        { text: "💬 ذكريات معلّقة", callback_data: "cmd:tributes" },
        { text: "📊 إحصائيات الأرشيف", callback_data: "cmd:stats" }
      ],
      [
        { text: "🛡️ لوحة الإدارة", url: `${originUrl}/admin` },
        { text: "🌐 موقع الأرشيف", url: originUrl }
      ]
    ]
  };
}

async function sendStats(env, chatId, originUrl) {
  const [martyrs, pending, corrections, pendingTributes, approvedTributes] = await Promise.all([
    fbRequest(env, "martyrs", "GET"),
    fbRequest(env, "pending_martyrs", "GET"),
    fbRequest(env, "correction_requests", "GET"),
    fbRequest(env, "pending_tributes", "GET"),
    fbRequest(env, "martyr_tributes", "GET")
  ]);

  const martyrsList = Object.values(martyrs || {});
  const total = martyrsList.length;
  const guests = martyrsList.filter((m) => m && m.category === "guest").length;
  const natives = total - guests;
  const pendingCount = Object.keys(pending || {}).length;
  const openCorrections = Object.values(corrections || {}).filter((c) => c && c.status !== "resolved").length;
  const pendingTributesCount = Object.keys(pendingTributes || {}).length;

  let publishedTributesCount = 0;
  Object.values(approvedTributes || {}).forEach((group) => {
    if (group && typeof group === "object") {
      publishedTributesCount += Object.keys(group).length;
    }
  });

  const text = [
    "<b>📊 إحصائيات أرشيف شهداء مدينة الرحيبة</b>",
    "",
    `• إجمالي الشهداء الموثّقين: <b>${total}</b>`,
    `• أبناء مدينة الرحيبة: <b>${natives}</b>`,
    `• ارتقوا على ثرى الرحيبة: <b>${guests}</b>`,
    `• ذكريات وشهادات منشورة: <b>${publishedTributesCount}</b>`,
    "",
    `• طلبات توثيق معلّقة: <b>${pendingCount}</b>`,
    `• طلبات تصحيح مفتوحة: <b>${openCorrections}</b>`,
    `• ذكريات بانتظار المراجعة: <b>${pendingTributesCount}</b>`
  ].join("\n");

  await tgApi(env, "sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    reply_markup: buildMainMenuKeyboard(originUrl)
  });
}

async function sendPendingList(env, chatId, originUrl) {
  const pending = (await fbRequest(env, "pending_martyrs", "GET")) || {};
  const entries = Object.entries(pending).sort((a, b) => (b[1]?.createdAt || 0) - (a[1]?.createdAt || 0));

  if (entries.length === 0) {
    await tgApi(env, "sendMessage", {
      chat_id: chatId,
      text: "✅ لا توجد طلبات توثيق معلّقة حالياً.",
      reply_markup: buildMainMenuKeyboard(originUrl)
    });
    return;
  }

  const toShow = entries.slice(0, 5);
  for (const [id, item] of toShow) {
    const lines = [
      "<b>⏳ طلب توثيق معلّق</b>",
      `<b>الاسم:</b> ${escapeHtml(item.fullName || "-")}`,
      item.nickname ? `<b>اللقب:</b> ${escapeHtml(item.nickname)}` : "",
      `<b>تاريخ الاستشهاد:</b> ${escapeHtml(item.martyrdomDate || "-")}`,
      `<b>المكان:</b> ${escapeHtml(item.martyrdomPlace || "-")}`,
      item.battle ? `<b>المعركة:</b> ${escapeHtml(item.battle)}` : "",
      item.story ? `\n<b>نبذة:</b> ${escapeHtml(String(item.story).slice(0, 220))}` : ""
    ].filter(Boolean);

    await tgApi(env, "sendMessage", {
      chat_id: chatId,
      text: lines.join("\n"),
      parse_mode: "HTML",
      reply_markup: {
        inline_keyboard: [
          [
            { text: "✅ اعتماد ونشر", callback_data: `ap_m:${id}` },
            { text: "❌ رفض وحذف", callback_data: `rj_m:${id}` }
          ],
          [{ text: "🛡️ فتح لوحة الإدارة", url: `${originUrl}/admin` }]
        ]
      }
    });
  }

  if (entries.length > 5) {
    await tgApi(env, "sendMessage", {
      chat_id: chatId,
      text: `يوجد <b>${entries.length - 5}</b> طلبات معلّقة أخرى يمكنك مراجعتها من لوحة الإدارة.`,
      parse_mode: "HTML",
      reply_markup: {
        inline_keyboard: [[{ text: "🛡️ فتح لوحة الإدارة", url: `${originUrl}/admin` }]]
      }
    });
  }
}

async function sendCorrectionsList(env, chatId, originUrl) {
  const corrections = (await fbRequest(env, "correction_requests", "GET")) || {};
  const entries = Object.entries(corrections)
    .filter(([, item]) => item && item.status !== "resolved")
    .sort((a, b) => (b[1]?.createdAt || 0) - (a[1]?.createdAt || 0));

  if (entries.length === 0) {
    await tgApi(env, "sendMessage", {
      chat_id: chatId,
      text: "✅ لا توجد طلبات تصحيح مفتوحة حالياً.",
      reply_markup: buildMainMenuKeyboard(originUrl)
    });
    return;
  }

  for (const [id, item] of entries.slice(0, 5)) {
    const lines = [
      "<b>✏️ طلب تصحيح مفتوح</b>",
      `<b>الشهيد:</b> ${escapeHtml(item.martyrName || "-")}`,
      `<b>النوع:</b> ${escapeHtml(item.correctionType || "تصحيح معلومة")}`,
      `<b>التفاصيل:</b>\n${escapeHtml(String(item.details || "").slice(0, 350))}`
    ];

    await tgApi(env, "sendMessage", {
      chat_id: chatId,
      text: lines.join("\n"),
      parse_mode: "HTML",
      reply_markup: {
        inline_keyboard: [
          [
            { text: "✅ تم التنفيذ", callback_data: `ok_c:${id}` },
            { text: "❌ رفض وحذف", callback_data: `rj_c:${id}` }
          ],
          [{ text: "🛡️ فتح لوحة الإدارة", url: `${originUrl}/admin` }]
        ]
      }
    });
  }
}

async function sendPendingTributesList(env, chatId, originUrl) {
  const tributes = (await fbRequest(env, "pending_tributes", "GET")) || {};
  const entries = Object.entries(tributes).sort((a, b) => (b[1]?.createdAt || 0) - (a[1]?.createdAt || 0));

  if (entries.length === 0) {
    await tgApi(env, "sendMessage", {
      chat_id: chatId,
      text: "✅ لا توجد كلمات أو ذكريات معلّقة حالياً.",
      reply_markup: buildMainMenuKeyboard(originUrl)
    });
    return;
  }

  for (const [id, item] of entries.slice(0, 5)) {
    const martyrPageUrl = item.martyrId
      ? `${originUrl}/?id=${encodeURIComponent(String(item.martyrId))}`
      : originUrl;

    const lines = [
      "<b>💬 ذكرى بانتظار المراجعة</b>",
      `<b>الشهيد:</b> ${escapeHtml(item.martyrName || "-")}`,
      `<b>الكاتب:</b> ${escapeHtml(item.authorName || "-")}`,
      item.authorRelation ? `<b>الصفة:</b> ${escapeHtml(item.authorRelation)}` : "",
      `\n<b>النص:</b>\n${escapeHtml(String(item.message || "").slice(0, 500))}`
    ].filter(Boolean);

    await tgApi(env, "sendMessage", {
      chat_id: chatId,
      text: lines.join("\n"),
      parse_mode: "HTML",
      reply_markup: {
        inline_keyboard: [
          [
            { text: "✅ اعتماد ونشر الذكرى", callback_data: `ap_t:${id}` },
            { text: "❌ رفض وحذف", callback_data: `rj_t:${id}` }
          ],
          [
            { text: "🌐 صفحة الشهيد", url: martyrPageUrl },
            { text: "🛡️ لوحة الإدارة", url: `${originUrl}/admin` }
          ]
        ]
      }
    });
  }

  if (entries.length > 5) {
    await tgApi(env, "sendMessage", {
      chat_id: chatId,
      text: `يوجد <b>${entries.length - 5}</b> ذكريات معلّقة أخرى في لوحة الإدارة.`,
      parse_mode: "HTML",
      reply_markup: {
        inline_keyboard: [[{ text: "🛡️ فتح لوحة الإدارة", url: `${originUrl}/admin` }]]
      }
    });
  }
}

async function handleCallbackQuery(env, cb, originUrl) {
  const allowedChatId = String(env.TELEGRAM_CHAT_ID || "");
  const senderId = String(cb.from?.id || "");
  const chatId = String(cb.message?.chat?.id || "");
  const messageId = cb.message?.message_id;

  if (!allowedChatId || (senderId !== allowedChatId && chatId !== allowedChatId)) {
    await answerCallback(env, cb.id, "غير مصرّح لك بتنفيذ هذا الإجراء.", true);
    return;
  }

  const data = String(cb.data || "");
  const colonIdx = data.indexOf(":");
  if (colonIdx === -1) {
    await answerCallback(env, cb.id, "أمر غير معروف.");
    return;
  }

  const action = data.slice(0, colonIdx);
  const targetId = data.slice(colonIdx + 1);
  const safeOriginalText = escapeHtml(cb.message?.text || "");

  try {
    if (action === "cmd") {
      await answerCallback(env, cb.id, "جاري التحميل...");
      if (targetId === "stats") await sendStats(env, chatId, originUrl);
      else if (targetId === "pending") await sendPendingList(env, chatId, originUrl);
      else if (targetId === "corrections") await sendCorrectionsList(env, chatId, originUrl);
      else if (targetId === "tributes") await sendPendingTributesList(env, chatId, originUrl);
      return;
    }

    if (action === "ap_m") {
      const res = await approvePendingMartyr(env, targetId);
      if (res.notFound) {
        await answerCallback(env, cb.id, "هذا الطلب تمت مراجعته أو حذفه مسبقاً.", true);
        await tgApi(env, "editMessageReplyMarkup", {
          chat_id: chatId,
          message_id: messageId,
          reply_markup: { inline_keyboard: [[{ text: "🛡️ فتح لوحة الإدارة", url: `${originUrl}/admin` }]] }
        });
        return;
      }

      await answerCallback(env, cb.id, "✅ تم اعتماد ونشر الشهيد بنجاح!");
      await tgApi(env, "editMessageText", {
        chat_id: chatId,
        message_id: messageId,
        text: `${safeOriginalText}\n\n━━━━━━━━━━\n<b>✅ تم الاعتماد والنشر في الأرشيف</b>`,
        parse_mode: "HTML",
        disable_web_page_preview: true,
        reply_markup: {
          inline_keyboard: [
            [{ text: "🌐 عرض صفحة الشهيد في الموقع", url: `${originUrl}/?id=${encodeURIComponent(targetId)}` }],
            [{ text: "🛡️ لوحة الإدارة", url: `${originUrl}/admin` }]
          ]
        }
      });
      return;
    }

    if (action === "rj_m") {
      await answerCallback(env, cb.id, "اضغط تأكيد لإتمام الرفض والحذف.");
      await tgApi(env, "editMessageReplyMarkup", {
        chat_id: chatId,
        message_id: messageId,
        reply_markup: {
          inline_keyboard: [
            [
              { text: "⚠️ تأكيد الرفض والحذف", callback_data: `crj_m:${targetId}` },
              { text: "↩️ تراجع", callback_data: `can_m:${targetId}` }
            ]
          ]
        }
      });
      return;
    }

    if (action === "can_m") {
      await answerCallback(env, cb.id, "تم التراجع.");
      await tgApi(env, "editMessageReplyMarkup", {
        chat_id: chatId,
        message_id: messageId,
        reply_markup: {
          inline_keyboard: [
            [
              { text: "✅ اعتماد ونشر", callback_data: `ap_m:${targetId}` },
              { text: "❌ رفض وحذف", callback_data: `rj_m:${targetId}` }
            ],
            [
              { text: "🛡️ لوحة الإدارة", url: `${originUrl}/admin` },
              { text: "🌐 الأرشيف", url: originUrl }
            ]
          ]
        }
      });
      return;
    }

    if (action === "crj_m") {
      const res = await rejectPendingMartyr(env, targetId);
      if (res.notFound) {
        await answerCallback(env, cb.id, "الطلب محذوف أو مُراجع مسبقاً.", true);
      } else {
        await answerCallback(env, cb.id, "❌ تم رفض الطلب وحذفه.");
      }

      await tgApi(env, "editMessageText", {
        chat_id: chatId,
        message_id: messageId,
        text: `${safeOriginalText}\n\n━━━━━━━━━━\n<b>❌ تم رفض الطلب وحذفه</b>`,
        parse_mode: "HTML",
        disable_web_page_preview: true,
        reply_markup: {
          inline_keyboard: [[{ text: "🛡️ لوحة الإدارة", url: `${originUrl}/admin` }]]
        }
      });
      return;
    }

    if (action === "ok_c") {
      const res = await resolveCorrection(env, targetId);
      if (res.notFound) {
        await answerCallback(env, cb.id, "طلب التصحيح غير موجود أو محذوف مسبقاً.", true);
      } else {
        await answerCallback(env, cb.id, "✅ تم تعليم التصحيح كمُنجز.");
      }

      await tgApi(env, "editMessageText", {
        chat_id: chatId,
        message_id: messageId,
        text: `${safeOriginalText}\n\n━━━━━━━━━━\n<b>✅ تم إغلاق طلب التصحيح كمُنجز</b>`,
        parse_mode: "HTML",
        disable_web_page_preview: true,
        reply_markup: {
          inline_keyboard: [[{ text: "🛡️ لوحة الإدارة", url: `${originUrl}/admin` }]]
        }
      });
      return;
    }

    if (action === "rj_c") {
      await answerCallback(env, cb.id, "اضغط تأكيد لحذف طلب التصحيح.");
      await tgApi(env, "editMessageReplyMarkup", {
        chat_id: chatId,
        message_id: messageId,
        reply_markup: {
          inline_keyboard: [
            [
              { text: "⚠️ تأكيد الحذف", callback_data: `crj_c:${targetId}` },
              { text: "↩️ تراجع", callback_data: `can_c:${targetId}` }
            ]
          ]
        }
      });
      return;
    }

    if (action === "can_c") {
      await answerCallback(env, cb.id, "تم التراجع.");
      await tgApi(env, "editMessageReplyMarkup", {
        chat_id: chatId,
        message_id: messageId,
        reply_markup: {
          inline_keyboard: [
            [
              { text: "✅ تم التنفيذ", callback_data: `ok_c:${targetId}` },
              { text: "❌ رفض وحذف", callback_data: `rj_c:${targetId}` }
            ],
            [{ text: "🛡️ لوحة الإدارة", url: `${originUrl}/admin` }]
          ]
        }
      });
      return;
    }

    if (action === "crj_c") {
      const res = await rejectCorrection(env, targetId);
      if (res.notFound) {
        await answerCallback(env, cb.id, "طلب التصحيح محذوف مسبقاً.", true);
      } else {
        await answerCallback(env, cb.id, "❌ تم حذف طلب التصحيح.");
      }

      await tgApi(env, "editMessageText", {
        chat_id: chatId,
        message_id: messageId,
        text: `${safeOriginalText}\n\n━━━━━━━━━━\n<b>❌ تم رفض وحذف طلب التصحيح</b>`,
        parse_mode: "HTML",
        disable_web_page_preview: true,
        reply_markup: {
          inline_keyboard: [[{ text: "🛡️ لوحة الإدارة", url: `${originUrl}/admin` }]]
        }
      });
      return;
    }

    if (action === "ap_t") {
      const res = await approvePendingTribute(env, targetId);
      if (res.notFound) {
        await answerCallback(env, cb.id, "هذه الذكرى تمت مراجعتها أو حذفها مسبقاً.", true);
        await tgApi(env, "editMessageReplyMarkup", {
          chat_id: chatId,
          message_id: messageId,
          reply_markup: { inline_keyboard: [[{ text: "🛡️ فتح لوحة الإدارة", url: `${originUrl}/admin` }]] }
        });
        return;
      }

      await answerCallback(env, cb.id, "✅ تم اعتماد ونشر الذكرى في صفحة الشهيد!");
      await tgApi(env, "editMessageText", {
        chat_id: chatId,
        message_id: messageId,
        text: `${safeOriginalText}\n\n━━━━━━━━━━\n<b>✅ تم اعتماد ونشر الذكرى في صفحة الشهيد</b>`,
        parse_mode: "HTML",
        disable_web_page_preview: true,
        reply_markup: {
          inline_keyboard: [
            [{ text: "🌐 عرض صفحة الشهيد في الموقع", url: `${originUrl}/?id=${encodeURIComponent(res.martyrId)}` }],
            [{ text: "🛡️ لوحة الإدارة", url: `${originUrl}/admin` }]
          ]
        }
      });
      return;
    }

    if (action === "rj_t") {
      await answerCallback(env, cb.id, "اضغط تأكيد لرفض وحذف الذكرى.");
      await tgApi(env, "editMessageReplyMarkup", {
        chat_id: chatId,
        message_id: messageId,
        reply_markup: {
          inline_keyboard: [
            [
              { text: "⚠️ تأكيد الرفض والحذف", callback_data: `crj_t:${targetId}` },
              { text: "↩️ تراجع", callback_data: `can_t:${targetId}` }
            ]
          ]
        }
      });
      return;
    }

    if (action === "can_t") {
      await answerCallback(env, cb.id, "تم التراجع.");
      await tgApi(env, "editMessageReplyMarkup", {
        chat_id: chatId,
        message_id: messageId,
        reply_markup: {
          inline_keyboard: [
            [
              { text: "✅ اعتماد ونشر الذكرى", callback_data: `ap_t:${targetId}` },
              { text: "❌ رفض وحذف", callback_data: `rj_t:${targetId}` }
            ],
            [{ text: "🛡️ لوحة الإدارة", url: `${originUrl}/admin` }]
          ]
        }
      });
      return;
    }

    if (action === "crj_t") {
      const res = await rejectPendingTribute(env, targetId);
      if (res.notFound) {
        await answerCallback(env, cb.id, "الذكرى محذوفة أو مُراجعة مسبقاً.", true);
      } else {
        await answerCallback(env, cb.id, "❌ تم رفض الذكرى وحذفها.");
      }

      await tgApi(env, "editMessageText", {
        chat_id: chatId,
        message_id: messageId,
        text: `${safeOriginalText}\n\n━━━━━━━━━━\n<b>❌ تم رفض الذكرى وحذفها</b>`,
        parse_mode: "HTML",
        disable_web_page_preview: true,
        reply_markup: {
          inline_keyboard: [[{ text: "🛡️ لوحة الإدارة", url: `${originUrl}/admin` }]]
        }
      });
      return;
    }

    await answerCallback(env, cb.id, "أمر غير مدعوم.");
  } catch (err) {
    await answerCallback(env, cb.id, `تعذّر التنفيذ: ${err.message || "خطأ غير متوقع"}`, true);
  }
}

async function handleMessage(env, msg, originUrl) {
  const allowedChatId = String(env.TELEGRAM_CHAT_ID || "");
  const chatId = String(msg.chat?.id || "");
  if (!chatId) return;

  const text = String(msg.text || "").trim();
  if (!text) return;

  // استقبال روابط تفعيل إشعارات المساهمين (/start n_... أو c_... أو t_...)
  if (text.startsWith("/start")) {
    const parts = text.split(/\s+/);
    const param = parts[1] || "";
    if (param || !allowedChatId || chatId !== allowedChatId) {
      await handleSubscriberStart(env, msg, param, originUrl);
      return;
    }
  }

  // أوامر الإدارة محصورة بحساب المشرف فقط
  if (!allowedChatId || chatId !== allowedChatId) return;

  try {
    if (text === "/start" || text === "/help" || text === "القائمة" || text === "تحكم") {
      await tgApi(env, "sendMessage", {
        chat_id: chatId,
        text: "<b>لوحة تحكم أرشيف شهداء مدينة الرحيبة</b>\nاختر الإجراء المطلوب من الأزرار بالأسفل:",
        parse_mode: "HTML",
        reply_markup: buildMainMenuKeyboard(originUrl)
      });
    } else if (text === "/stats" || text === "احصائيات" || text === "إحصائيات") {
      await sendStats(env, chatId, originUrl);
    } else if (text === "/pending" || text === "المعلقة" || text === "الطلبات") {
      await sendPendingList(env, chatId, originUrl);
    } else if (text === "/corrections" || text === "التصحيحات") {
      await sendCorrectionsList(env, chatId, originUrl);
    } else if (text === "/tributes" || text === "الذكريات" || text === "ذكريات") {
      await sendPendingTributesList(env, chatId, originUrl);
    }
  } catch (err) {
    await tgApi(env, "sendMessage", {
      chat_id: chatId,
      text: `حدث خطأ أثناء الاتصال بقاعدة البيانات: ${err.message || ""}`
    });
  }
}

export async function onRequest(context) {
  const { request, env } = context;

  if (request.method === "GET") {
    return jsonResponse({ ok: true, service: "ruhaybah-martyrs-telegram-webhook" });
  }

  if (request.method !== "POST") {
    return jsonResponse({ ok: false, error: "Method not allowed" }, 405);
  }

  if (env.TELEGRAM_WEBHOOK_SECRET) {
    const incomingSecret = request.headers.get("X-Telegram-Bot-Api-Secret-Token") || "";
    if (incomingSecret !== env.TELEGRAM_WEBHOOK_SECRET) {
      return jsonResponse({ ok: false, error: "Forbidden" }, 403);
    }
  }

  let update;
  try {
    update = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: "Invalid JSON" }, 400);
  }

  const originUrl = new URL(request.url).origin;

  if (update && update.callback_query) {
    await handleCallbackQuery(env, update.callback_query, originUrl);
  } else if (update && update.message) {
    await handleMessage(env, update.message, originUrl);
  }

  return jsonResponse({ ok: true });
}
