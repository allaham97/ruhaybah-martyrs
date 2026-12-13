const DEFAULT_FIREBASE_DB_URL = "https://ruhaybah-martyrs-default-rtdb.europe-west1.firebasedatabase.app";

function escapeXml(text) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function toIsoDate(ts) {
  const num = Number(ts);
  if (!num || Number.isNaN(num)) {
    return new Date().toISOString().slice(0, 10);
  }
  const d = new Date(num);
  if (Number.isNaN(d.getTime())) {
    return new Date().toISOString().slice(0, 10);
  }
  return d.toISOString().slice(0, 10);
}

export async function onRequest(context) {
  const { request, env } = context;

  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  const origin = new URL(request.url).origin;
  const dbUrl = String(
    env.FIREBASE_DATABASE_URL || env.FIREBASE_DB_URL || DEFAULT_FIREBASE_DB_URL
  ).replace(/\/+$/, "");

  const today = new Date().toISOString().slice(0, 10);
  const urlEntries = [
    {
      loc: `${origin}/`,
      lastmod: today,
      changefreq: "daily",
      priority: "1.0"
    }
  ];

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const res = await fetch(`${dbUrl}/martyrs.json`, {
      signal: controller.signal
    });
    clearTimeout(timer);

    if (res.ok) {
      const data = await res.json();
      if (data && typeof data === "object") {
        const entries = Object.entries(data)
          .filter(([id, val]) => /^[A-Za-z0-9_-]{3,80}$/.test(id) && val && val.fullName)
          .sort((a, b) => (b[1].approvedAt || b[1].createdAt || 0) - (a[1].approvedAt || a[1].createdAt || 0));

        for (const [id, val] of entries) {
          const ts = val.updatedAt || val.approvedAt || val.createdAt;
          urlEntries.push({
            loc: `${origin}/?id=${encodeURIComponent(id)}`,
            lastmod: toIsoDate(ts),
            changefreq: "monthly",
            priority: "0.8"
          });
        }
      }
    }
  } catch {
    // في حال بطء قاعدة البيانات يُعاد رابط الصفحة الرئيسية لضمان صلاحية الملف دائماً
  }

  const xmlBody = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urlEntries.map((u) => [
      "  <url>",
      `    <loc>${escapeXml(u.loc)}</loc>`,
      `    <lastmod>${escapeXml(u.lastmod)}</lastmod>`,
      `    <changefreq>${u.changefreq}</changefreq>`,
      `    <priority>${u.priority}</priority>`,
      "  </url>"
    ].join("\n")),
    "</urlset>"
  ].join("\n");

  return new Response(xmlBody, {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=1800, s-maxage=3600"
    }
  });
}
