const DEFAULT_FIREBASE_API_KEY = "AIzaSyDnf-OPCHGTqYCRmx_9TT73Giomm446f-A";
const DEFAULT_ADMIN_UID = "TFZLR3LO2bVizjmIrr65F9w8LtL2";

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

export async function onRequest(context) {
  const { request, env } = context;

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

  const parsedFull = parseImageDataUrl(body.fullDataUrl, 1600 * 1024);
  if (!parsedFull) {
    return jsonResponse({ ok: false, error: "صيغة الصورة غير صالحة أو حجمها يتجاوز الحد المسموح." }, 400);
  }
  const parsedThumb = body.thumbDataUrl ? parseImageDataUrl(body.thumbDataUrl, 350 * 1024) : null;

  if (!env.PHOTOS_BUCKET) {
    return jsonResponse({
      ok: true,
      photoKey: "",
      photoUrl: "",
      thumbKey: "",
      thumbUrl: "",
      inlineFull: body.fullDataUrl,
      inlineThumb: body.thumbDataUrl || body.fullDataUrl
    });
  }

  try {
    const scope = body.scope === "pending" ? "pending" : "martyrs";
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

    return jsonResponse({
      ok: true,
      photoKey,
      photoUrl: `/media/${photoKey}`,
      thumbKey,
      thumbUrl: thumbUrl || `/media/${photoKey}`,
      inlineFull: "",
      inlineThumb: ""
    });
  } catch (err) {
    return jsonResponse({ ok: false, error: err.message || "تعذّر حفظ الصورة." }, 502);
  }
}
