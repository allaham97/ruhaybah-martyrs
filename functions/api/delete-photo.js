const DEFAULT_FIREBASE_API_KEY = "AIzaSyDnf-OPCHGTqYCRmx_9TT73Giomm446f-A";
const DEFAULT_ADMIN_UID = "TFZLR3LO2bVizjmIrr65F9w8LtL2";
const SAFE_KEY_REGEX = /^(martyrs|pending|corrections)\/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$/;

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

async function verifyFirebaseAdmin(request, env) {
  const authHeader = request.headers.get("Authorization") || "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return { ok: false, error: "رمز المصادقة مفقود." };
  }
  const idToken = match[1].trim();
  const apiKey = env.FIREBASE_API_KEY || DEFAULT_FIREBASE_API_KEY;
  const expectedUid = String(env.ADMIN_UID || DEFAULT_ADMIN_UID).trim();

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
      return { ok: false, error: "تعذّر التحقق من حساب الإدارة." };
    }
    if (expectedUid && user.localId !== expectedUid) {
      return { ok: false, error: "هذا الحساب غير مخوّل بصلاحيات الإدارة." };
    }
    return { ok: true, uid: user.localId, email: user.email || "" };
  } catch {
    return { ok: false, error: "تعذّر التحقق من صلاحية الإدارة." };
  }
}

export async function onRequest(context) {
  const { request, env } = context;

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
