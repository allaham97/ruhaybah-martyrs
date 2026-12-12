function escapeHtml(text) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function truncateText(text, maxLen = 320) {
  const clean = String(text || "").trim();
  if (clean.length <= maxLen) return clean;
  return clean.slice(0, maxLen) + "...";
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

async function handleTelegramNotify(request, env) {
  if (request.method !== "POST") {
    return jsonResponse({ ok: false, error: "Method not allowed" }, 405);
  }

  const token = env.TELEGRAM_BOT_TOKEN;
  const chatId = env.TELEGRAM_CHAT_ID;

  if (!token || !chatId) {
    return jsonResponse({ ok: false, error: "Telegram secrets are not configured" }, 503);
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: "Invalid JSON body" }, 400);
  }

  const fullName = String(payload.fullName || "").trim();
  const martyrdomDate = String(payload.martyrdomDate || "").trim();
  const martyrdomPlace = String(payload.martyrdomPlace || "").trim();

  if (!fullName || !martyrdomDate || !martyrdomPlace) {
    return jsonResponse({ ok: false, error: "Missing required fields" }, 400);
  }

  const category = payload.category === "guest" ? "guest" : "native";
  const originTown = String(payload.originTown || "الرحيبة").trim();
  const nickname = String(payload.nickname || "").trim();
  const birthDate = String(payload.birthDate || "").trim();
  const battle = String(payload.battle || "").trim();
  const cause = String(payload.cause || "").trim();
  const story = truncateText(payload.story || "", 320);
  const hasPhoto = Boolean(payload.hasPhoto);

  const originUrl = new URL(request.url).origin;
  const adminUrl = `${originUrl}/admin.html`;

  const categoryLabel =
    category === "guest"
      ? `ارتقى على ثرى الرحيبة (من ابناء ${escapeHtml(originTown)})`
      : "من ابناء مدينة الرحيبة";

  const lines = [
    "<b>طلب توثيق شهيد جديد</b>",
    "ارشيف شهداء مدينة الرحيبة",
    "",
    `<b>الاسم:</b> ${escapeHtml(fullName)}`,
    nickname ? `<b>الكنية / اللقب:</b> ${escapeHtml(nickname)}` : "",
    `<b>التصنيف:</b> ${categoryLabel}`,
    birthDate ? `<b>الميلاد:</b> ${escapeHtml(birthDate)}` : "",
    `<b>تاريخ الاستشهاد:</b> ${escapeHtml(martyrdomDate)}`,
    `<b>مكان الاستشهاد:</b> ${escapeHtml(martyrdomPlace)}`,
    battle ? `<b>المعركة / الجبهة:</b> ${escapeHtml(battle)}` : "",
    cause ? `<b>السبب:</b> ${escapeHtml(cause)}` : "",
    `<b>صورة مرفقة:</b> ${hasPhoto ? "نعم" : "لا"}`,
    story ? `\n<b>نبذة:</b>\n${escapeHtml(story)}` : "",
    `\n<a href="${escapeHtml(adminUrl)}">فتح لوحة الادارة للمراجعة والاعتماد</a>`
  ].filter(Boolean);

  try {
    const tgRes = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: lines.join("\n"),
        parse_mode: "HTML",
        disable_web_page_preview: true
      })
    });

    if (!tgRes.ok) {
      const errText = await tgRes.text();
      return jsonResponse({ ok: false, error: "Telegram API error", details: errText }, 502);
    }

    return jsonResponse({ ok: true }, 200);
  } catch (err) {
    return jsonResponse({ ok: false, error: err.message || "Network error" }, 502);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/notify-telegram") {
      return handleTelegramNotify(request, env);
    }

    return env.ASSETS.fetch(request);
  }
};
