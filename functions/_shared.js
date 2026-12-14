export const DEFAULT_DB_URL = "https://ruhaybah-martyrs-default-rtdb.europe-west1.firebasedatabase.app";

let cachedAccessToken = "";
let cachedTokenExpiry = 0;

export function escapeHtml(text) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function jsonResponse(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders
    }
  });
}

export async function verifyFirebaseAdmin(request, env) {
  const apiKey = String(env.FIREBASE_API_KEY || "").trim();
  const expectedUid = String(env.ADMIN_UID || "").trim();

  // Fail-Closed: رفض الطلب إذا لم تُضبط متغيرات الإدارة في Cloudflare Pages
  if (!apiKey || !expectedUid) {
    return {
      ok: false,
      status: 500,
      error: "إعدادات مصادقة الإدارة (FIREBASE_API_KEY / ADMIN_UID) غير مضبوطة في الخادم."
    };
  }

  const authHeader = String(request.headers.get("Authorization") || "");
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return { ok: false, status: 401, error: "رمز المصادقة مفقود." };
  }
  const idToken = match[1].trim();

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
      return { ok: false, status: 401, error: "جلسة الإدارة غير صالحة أو منتهية." };
    }
    const data = await res.json().catch(() => null);
    const user = data && Array.isArray(data.users) ? data.users[0] : null;
    if (!user || !user.localId) {
      return { ok: false, status: 401, error: "تعذّر التحقق من حساب الإدارة." };
    }
    if (user.localId !== expectedUid) {
      return { ok: false, status: 403, error: "هذا الحساب غير مخوّل بصلاحيات الإدارة." };
    }
    return { ok: true, status: 200, uid: user.localId, email: user.email || "" };
  } catch {
    return { ok: false, status: 502, error: "تعذّر الاتصال بخدمة التحقق من صلاحية الإدارة." };
  }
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

export async function getFirebaseAccessToken(env) {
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

export function getDbBaseUrl(env) {
  return String(env.FIREBASE_DATABASE_URL || env.FIREBASE_DB_URL || DEFAULT_DB_URL).replace(/\/+$/, "");
}

export async function fbRequest(env, path, method = "GET", body = undefined) {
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

export function buildSubKey(type, recordId) {
  const cleanId = String(recordId || "").trim().replace(/[^A-Za-z0-9_-]/g, "");
  if (!cleanId) return "";
  const prefixMap = { new_martyr: "n", correction: "c", tribute: "t" };
  const prefix = prefixMap[type];
  return prefix ? `${prefix}_${cleanId}` : "";
}

export async function sendSubscriberNotification(env, { type, recordId, martyrId, martyrName, actionType = "approved", origin }) {
  const botToken = String(env.TELEGRAM_BOT_TOKEN || "").trim();
  if (!botToken || !env.NOTIFY_KV) {
    return { ok: false, sent: false, reason: "not_configured" };
  }

  const subKey = buildSubKey(type, recordId);
  if (!subKey) {
    return { ok: false, sent: false, reason: "invalid_key" };
  }

  const rawSub = await env.NOTIFY_KV.get(`sub:${subKey}`);
  if (!rawSub) {
    return { ok: true, sent: false, reason: "no_subscriber" };
  }

  let subData = null;
  try {
    subData = JSON.parse(rawSub);
  } catch {
    subData = null;
  }

  const chatId = subData?.chatId;
  if (!chatId) {
    return { ok: false, sent: false, reason: "corrupt_subscriber" };
  }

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

  try {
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
      return { ok: false, sent: false, reason: tgData.description || "telegram_error" };
    }
    await env.NOTIFY_KV.delete(`sub:${subKey}`).catch(() => {});
    return { ok: true, sent: true };
  } catch {
    return { ok: false, sent: false, reason: "network_error" };
  }
}
