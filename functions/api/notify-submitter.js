import { jsonResponse, verifyFirebaseAdmin, sendSubscriberNotification } from "../_shared.js";

export async function onRequestPost(context) {
  const { request, env } = context;

  const authCheck = await verifyFirebaseAdmin(request, env);
  if (!authCheck.ok) {
    return jsonResponse({ ok: false, error: authCheck.error }, authCheck.status || 401);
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

  if (!type || !recordId) {
    return jsonResponse({ ok: false, error: "معرّف الطلب أو نوعه غير صالح." }, 400);
  }

  const origin = new URL(request.url).origin;
  const result = await sendSubscriberNotification(env, {
    type,
    recordId,
    martyrId,
    martyrName,
    actionType,
    origin
  });

  if (!result.ok && result.reason === "not_configured") {
    return jsonResponse({ ok: false, error: "إعدادات تيليجرام أو NOTIFY_KV غير مفعلة في الخادم." }, 500);
  }
  if (!result.ok && result.reason === "invalid_key") {
    return jsonResponse({ ok: false, error: "معرّف الطلب أو نوعه غير صالح." }, 400);
  }
  if (!result.ok) {
    return jsonResponse({ ok: false, error: result.reason || "تعذّر إرسال الرسالة عبر تيليجرام." }, 502);
  }

  return jsonResponse({
    ok: true,
    sent: Boolean(result.sent),
    reason: result.reason || ""
  });
}
