/* === ورقة التوثيق الرسمية A4 وتصدير كتيّبات PDF والطباعة الجماعية لمجموعة مختارة === */

import { buildQrDataUrl, PRINT_FLAG_SVG } from "/canvas-qr-utils.js";

export function initPrintAndBooklet({
  escapeHtml,
  extractYear,
  calculateAgeAtMartyrdom,
  formatMartyrsCountAr,
  buildDirectUrl,
  fetchFullPhoto,
  fetchMartyrTributes,
  getCurrentFilteredMartyrs,
  getSelectedMartyrs,
  getFilterState,
  updateBodyScrollLock
}) {
  const exportBookletBtn = document.getElementById("exportBookletBtn");
  const bookletModal = document.getElementById("bookletModal");
  const closeBookletModalBtn = document.getElementById("closeBookletModalBtn");
  const cancelBookletBtn = document.getElementById("cancelBookletBtn");
  const bookletSummaryPill = document.getElementById("bookletSummaryPill");
  const bookletTitleInput = document.getElementById("bookletTitleInput");
  const bookletModeBtns = document.querySelectorAll("[data-booklet-mode]");
  const bookletIncludePhotos = document.getElementById("bookletIncludePhotos");
  const bookletIncludeCover = document.getElementById("bookletIncludeCover");
  const bookletStatus = document.getElementById("bookletStatus");
  const confirmBookletPrintBtn = document.getElementById("confirmBookletPrintBtn");
  const printSheetRoot = document.getElementById("printSheetRoot");

  function isFemale(item) {
    return Boolean(item && item.gender === "female");
  }

  function martyrTitle(item) {
    return isFemale(item) ? "الشهيدة" : "الشهيد";
  }

  function formatExportDateAr() {
    const now = new Date();
    const dd = String(now.getDate()).padStart(2, "0");
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const yyyy = now.getFullYear();
    return `${yyyy}-${mm}-${dd}`;
  }

  function waitForPrintImages(rootEl, timeoutMs = 3500) {
    const imgs = Array.from(rootEl.querySelectorAll("img"));
    if (imgs.length === 0) return Promise.resolve();
    const loaders = imgs.map((img) => {
      if (img.complete) return Promise.resolve();
      return new Promise((resolve) => {
        img.addEventListener("load", resolve, { once: true });
        img.addEventListener("error", resolve, { once: true });
      });
    });
    return Promise.race([
      Promise.all(loaders),
      new Promise((resolve) => setTimeout(resolve, timeoutMs))
    ]);
  }

  async function triggerPrintDocument(markupHtml, suggestedPdfTitle) {
    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready;
    }

    printSheetRoot.innerHTML = markupHtml;
    printSheetRoot.setAttribute("aria-hidden", "false");
    await waitForPrintImages(printSheetRoot, 3500);

    const originalTitle = document.title;
    const safeTitle = String(suggestedPdfTitle || originalTitle)
      .replace(/[\\/:*?"<>|]/g, "-")
      .trim();
    if (safeTitle) document.title = safeTitle;

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      document.title = originalTitle;
      printSheetRoot.innerHTML = "";
      printSheetRoot.setAttribute("aria-hidden", "true");
      window.removeEventListener("afterprint", cleanup);
    };

    window.addEventListener("afterprint", cleanup, { once: true });
    await new Promise((r) => setTimeout(r, 120));
    window.print();
    setTimeout(cleanup, 60000);
  }

  async function printSingleMartyrA4(item, ageText) {
    const [highRes, tributes] = await Promise.all([
      fetchFullPhoto(item),
      fetchMartyrTributes(item.id)
    ]);
    const directUrl = buildDirectUrl(item.id);
    const qrDataUrl = buildQrDataUrl(directUrl, 240);
    const isGuest = item.category === "guest";
    const female = isFemale(item);
    const titleLabel = martyrTitle(item);
    const exportDate = formatExportDateAr();

    const photoInner = highRes
      ? `<img src="${escapeHtml(highRes)}" alt="${escapeHtml(item.fullName)}" />`
      : `<div class="print-photo-fallback">${PRINT_FLAG_SVG}</div>`;

    const categoryLabel = isGuest
      ? `${female ? "ارتقت" : "ارتقى"} على ثرى الرحيبة${item.originTown ? ` — من أبناء ${item.originTown}` : ""}`
      : "من أبناء مدينة الرحيبة";

    const storyHtml = item.story && item.story.trim()
      ? `
        <div class="print-story-section">
          <div class="print-section-heading">السيرة والمواقف البطولية</div>
          <div class="print-story-text">${escapeHtml(item.story.trim())}</div>
        </div>
      `
      : "";

    const prayerText = female
      ? "نسأل الله أن يتقبلها في عليين وأن يرحمها رحمة واسعة"
      : "نسأل الله أن يتقبله في عليين وأن يرحمه رحمة واسعة";

    const markup = `
      <section class="print-a4-doc" dir="rtl">
        <div class="print-flag-strip">
          <span class="pg"></span>
          <span class="pw"></span>
          <span class="pb"></span>
        </div>

        <div class="print-doc-header">
          <div class="print-doc-brand">
            <div class="print-flag-box">${PRINT_FLAG_SVG}</div>
            <div>
              <div class="print-doc-title">أرشيف شهداء مدينة الرحيبة</div>
              <div class="print-doc-subtitle">ورقة توثيق رسمية لحفظ سيرة ${female ? "شهيدة" : "شهيد"} — توثيق مجتمعي</div>
            </div>
          </div>
          <div class="print-header-qr">
            <img src="${qrDataUrl}" alt="رمز QR لصفحة ${titleLabel}" />
            <span>امسح للسجل الرقمي</span>
          </div>
        </div>

        <div class="print-hero-row">
          <div class="print-photo-frame">${photoInner}</div>
          <div class="print-hero-info">
            <div class="print-martyr-name">${titleLabel} ${escapeHtml(item.fullName || "")}</div>
            ${item.nickname ? `<div class="print-martyr-nick">«${escapeHtml(item.nickname)}»</div>` : ""}
            <div class="print-badges-line">
              <span class="print-pill${isGuest ? " guest" : ""}">${escapeHtml(categoryLabel)}</span>
              <span class="print-pill">${escapeHtml(item.verificationSource || "توثيق مجتمعي")}</span>
            </div>
            <table class="print-meta-table">
              <tbody>
                <tr>
                  <td class="lbl">تاريخ الميلاد</td>
                  <td class="val">${escapeHtml(item.birthDate || "-")}</td>
                  <td class="lbl">العمر عند الاستشهاد</td>
                  <td class="val">${escapeHtml(ageText || "-")}</td>
                </tr>
                <tr>
                  <td class="lbl">تاريخ الاستشهاد</td>
                  <td class="val">${escapeHtml(item.martyrdomDate || "-")}</td>
                  <td class="lbl">مكان الاستشهاد</td>
                  <td class="val">${escapeHtml(item.martyrdomPlace || "-")}</td>
                </tr>
                <tr>
                  <td class="lbl">المعركة / الجبهة</td>
                  <td class="val">${escapeHtml(item.battle || "-")}</td>
                  <td class="lbl">سبب الاستشهاد</td>
                  <td class="val">${escapeHtml(item.cause || "-")}</td>
                </tr>
                <tr>
                  <td class="lbl">البلدة الأصلية</td>
                  <td class="val">${escapeHtml(isGuest ? (item.originTown || "-") : "مدينة الرحيبة")}</td>
                  <td class="lbl">مصدر التوثيق</td>
                  <td class="val">${escapeHtml(item.verificationSource || "توثيق مجتمعي")}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        ${storyHtml}

        ${tributes && tributes.length ? `
          <div class="print-tributes-section">
            <div class="print-section-heading">من كلمات وذكريات الرفاق والأهل (${tributes.length})</div>
            ${tributes.slice(0, 6).map((t) => `
              <div class="print-tribute-item">
                <div class="print-tribute-msg">«${escapeHtml(t.message || "")}»</div>
                <div class="print-tribute-author">— ${escapeHtml(t.authorName || "")}${t.authorRelation ? ` (${escapeHtml(t.authorRelation)})` : ""}</div>
              </div>
            `).join("")}
          </div>
        ` : ""}

        <div class="print-doc-footer">
          <div class="print-prayer">${prayerText}</div>
          <div>تاريخ التصدير: ${escapeHtml(exportDate)} • ruhaybah-martyrs.pages.dev</div>
        </div>
      </section>
    `;

    await triggerPrintDocument(markup, `وثيقة-${titleLabel}-${item.fullName || "الرحيبة"}`);
  }
