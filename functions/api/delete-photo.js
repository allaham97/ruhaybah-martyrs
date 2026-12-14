import { jsonResponse, verifyFirebaseAdmin } from "../_shared.js";

const SAFE_KEY_REGEX = /^(martyrs|pending|corrections)\/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$/;

export async function onRequest(context) {
  const { request, env } = context;

  if (request.method !== "POST") {
    return jsonResponse({ ok: false, error: "Method not allowed" }, 405);
  }

  const authCheck = await verifyFirebaseAdmin(request, env);
  if (!authCheck.ok) {
    return jsonResponse({ ok: false, error: authCheck.error }, authCheck.status || 401);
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
