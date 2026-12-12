const SAFE_KEY_REGEX = /^(martyrs|pending|corrections)\/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$/;

export async function onRequest(context) {
  const { request, env, params } = context;

  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method Not Allowed", { status: 405 });
  }
  if (!env.PHOTOS_BUCKET) {
    return new Response("Storage not configured", { status: 503 });
  }

  const rawParam = Array.isArray(params.key) ? params.key.join("/") : String(params.key || "");
  const key = decodeURIComponent(rawParam);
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
