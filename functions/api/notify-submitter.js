const CORS_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization"
};

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: CORS_HEADERS
  });
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function verifyFirebaseIdToken(idToken, apiKey, allowedUid = "") {
  if (!idToken || !apiKey) {
    return { ok: false, error: "معلومات التحقق غير مكتملة." };
  }

  const url = `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken })
  });

  if (!res.ok) {
    return { ok: false, error: "فشل التحقق من صلاحية جلسة المشرف." };
  }

  const data = await res.json().catch(() => null);
  const user = data?.users?.[0];
  if (!user?.localId) {
    return { ok: false, error: "المستخدم غير مصادق عليه." };
  }

  if (allowedUid && user.localId !== allowedUid) {
    return { ok: false, error: "هذا الحساب غير مخوّل لإرسال الإشعارات." };
  }

  return { ok: true, uid: user.localId };
}

function buildSubKey(type, recordId) {
  const cleanId = String(recordId || "").trim().replace(/[^A-Za-z0-9_-]/g, "");
  if (!cleanId) return "";

  const prefixMap = {
    new_martyr: "n",
    correction: "c",
    tribute: "t"
  };
  const prefix = prefixMap[type];
  if (!prefix) return "";
  return `${prefix}_${cleanId}`;
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function onRequestPost(context) {
  const { request, env } = context;

  const authHeader = String(request.headers.get("Authorization") || "");
  const idToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const firebaseApiKey = String(env.FIREBASE_API_KEY || "").trim();
  const allowedUid = String(env.ADMIN_UID || "").trim();

  const authCheck = await verifyFirebaseIdToken(idToken, firebaseApiKey, allowedUid);
  if (!authCheck.ok) {
    return jsonResponse({ ok: false, error: authCheck.error }, 401);
  }

  const botToken = String(env.TELEGRAM_BOT_TOKEN || "").trim();
  if (!botToken) {
    return jsonResponse({ ok: false, error: "متغير TELEGRAM_BOT_TOKEN غير مضبوط في الخادم." }, 500);
  }

  if (!env.NOTIFY_KV) {
    return jsonResponse({ ok: false, error: "ربط NOTIFY_KV غير مفعّل في إعدادات Cloudflare." }, 500);
  }

  let body = null;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: "صيغة الطلب غير صالحة." }, 400);
  }

  const type = String(body?.type || "").trim();
  const recordId = String(body?.recordId || "").trim();
  const martyrId = String(body?.martyrId || "").trim();
  const martyrName = String(body?.martyrName || "").trim();
  const actionType = String(body?.actionType || "approved").trim();

  const subKey = buildSubKey(type, recordId);
  if (!subKey) {
    return jsonResponse({ ok: false, error: "معرّف الطلب أو نوعه غير صالح." }, 400);
  }

  const rawSub = await env.NOTIFY_KV.get(`sub:${subKey}`);
  if (!rawSub) {
    return jsonResponse({
      ok: true,
      sent: false,
      reason: "no_subscriber",
      message: "لم يقم المُرسِل بتفعيل محادثة البوت بعد."
    });
  }

  let subData = null;
  try {
    subData = JSON.parse(rawSub);
  } catch {
    subData = null;
  }

  const chatId = subData?.chatId;
  if (!chatId) {
    return jsonResponse({ ok: false, error: "بيانات الاشتراك في KV تالفة." }, 500);
  }

  const origin = new URL(request.url).origin;
  const targetId = martyrId || (type === "new_martyr" ? recordId : "");
  const directUrl = targetId ? `${origin}/?id=${encodeURIComponent(targetId)}` : origin;

  let headline = "تم اعتماد طلبك ونشره في الأرشيف";
  if (type === "correction") {
    headline = "تمت معالجة طلب التصحيح / الإضافة";
  } else if (type === "tribute") {
    headline = "تم اعتماد كلمتك ونشرها في صفحة الشهيد";
  } else if (actionType === "merged") {
    headline = "تم دمج بيانات طلبك وتحديث سجل الشهيد المعتمد";
  }

  const lines = [
    `🕊️ <b>${escapeHtml(headline)}</b>`,
    "",
    "شكراً لمساهمتك في توثيق <b>أرشيف شهداء مدينة الرحيبة</b>."
  ];

  if (martyrName) {
    lines.push(`الاسم: <b>${escapeHtml(martyrName)}</b>`);
  }

  lines.push("", `<a href="${escapeHtml(directUrl)}">فتح السجل في الأرشيف</a>`);

  const tgRes = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text: lines.join("\n"),
      parse_mode: "HTML",
      disable_web_page_preview: false
    })
  });

  const tgData = await tgRes.json().catch(() => ({}));
  if (!tgRes.ok || !tgData.ok) {
    return jsonResponse({
      ok: false,
      error: tgData.description || "تعذّر إرسال الرسالة عبر تيليجرام."
    }, 502);
  }

  await env.NOTIFY_KV.delete(`sub:${subKey}`).catch(() => {});
  return jsonResponse({ ok: true, sent: true });
}
