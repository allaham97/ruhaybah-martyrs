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

  let bookletMode = "detailed";
  let bookletSourceList = [];

  function resolveSourceList() {
    const selected = typeof getSelectedMartyrs === "function" ? getSelectedMartyrs() : [];
    if (Array.isArray(selected) && selected.length > 0) {
      return { list: selected.slice(), isCustomSelection: true };
    }
    return { list: getCurrentFilteredMartyrs().slice(), isCustomSelection: false };
  }

  function buildDefaultBookletMeta(isCustomSelection, count) {
    if (isCustomSelection) {
      return {
        title: `كتيّب مجموعة مختارة (${formatMartyrsCountAr(count)})`,
        filterNote: `نطاق الكتيّب: مجموعة مختارة يدوياً تضم ${formatMartyrsCountAr(count)}.`
      };
    }

    const { selectedYear, selectedBattle, searchQuery, selectedCategory, needsCompletionOnly } = getFilterState();
    const qRaw = String(searchQuery || "").trim();

    const parts = [];
    let title = "سجل شهداء مدينة الرحيبة ومن ارتقى على ثراها";

    if (selectedBattle && selectedYear) {
      title = `كتيّب شهداء ${selectedBattle} — سنة ${selectedYear}`;
      parts.push(`المعركة: ${selectedBattle}`, `السنة: ${selectedYear}`);
    } else if (selectedBattle) {
      title = `كتيّب شهداء ${selectedBattle}`;
      parts.push(`المعركة / الجبهة: ${selectedBattle}`);
    } else if (selectedYear) {
      title = `كتيّب شهداء سنة ${selectedYear}`;
      parts.push(`سنة الاستشهاد: ${selectedYear}`);
    } else if (selectedCategory === "native") {
      title = "كتيّب شهداء أبناء مدينة الرحيبة";
    } else if (selectedCategory === "outside_native") {
      title = "كتيّب شهداء ارتقوا خارج الرحيبة";
    } else if (selectedCategory === "guest") {
      title = "كتيّب الشهداء الذين ارتقوا على ثرى الرحيبة";
    }

    if (selectedCategory === "native") parts.push("التصنيف: أبناء مدينة الرحيبة");
    else if (selectedCategory === "outside_native") parts.push("التصنيف: شهداء ارتقوا خارج الرحيبة");
    else if (selectedCategory === "guest") parts.push("التصنيف: شهداء ارتقوا على ثرى الرحيبة");
    if (needsCompletionOnly) parts.push("تصفية: سجلات بحاجة لاستكمال بيانات");
    if (qRaw) parts.push(`البحث: «${qRaw}»`);

    return {
      title,
      filterNote: parts.length
        ? `نطاق الكتيّب: ${parts.join(" • ")}`
        : "إصدار توثيقي شامل لجميع السجلات المعتمدة في أرشيف شهداء مدينة الرحيبة."
    };
  }

  function openBookletModal() {
    const { list, isCustomSelection } = resolveSourceList();
    if (!list.length) return;
    bookletSourceList = list;
    const meta = buildDefaultBookletMeta(isCustomSelection, list.length);
    bookletTitleInput.value = meta.title;
    bookletSummaryPill.textContent = isCustomSelection
      ? `سيتم تجهيز كتيّب PDF للمجموعة المختارة (${formatMartyrsCountAr(list.length)}).`
      : `سيتم تجهيز كتيّب PDF يضم ${formatMartyrsCountAr(list.length)} وفق التصفية الحالية.`;
    bookletStatus.textContent = "";
    bookletStatus.className = "feedback";
    bookletModal.classList.add("active");
    updateBodyScrollLock();
  }

  function closeBookletModal() {
    bookletModal.classList.remove("active");
    bookletSourceList = [];
    updateBodyScrollLock();
  }

  exportBookletBtn.addEventListener("click", openBookletModal);
  closeBookletModalBtn.addEventListener("click", closeBookletModal);
  cancelBookletBtn.addEventListener("click", closeBookletModal);
  bookletModal.addEventListener("click", (e) => {
    if (e.target === bookletModal) closeBookletModal();
  });

  bookletModeBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      bookletModeBtns.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      bookletMode = btn.dataset.bookletMode;
    });
  });

  async function printFilteredBookletPdf() {
    const list = bookletSourceList.length ? bookletSourceList.slice() : getCurrentFilteredMartyrs().slice();
    if (!list.length) return;

    const isCustomSelection =
      bookletSourceList.length > 0 &&
      Array.isArray(getSelectedMartyrs?.()) &&
      getSelectedMartyrs().length > 0;
    const meta = buildDefaultBookletMeta(isCustomSelection, list.length);
    const customTitle = bookletTitleInput.value.trim() || meta.title;
    const includePhotos = bookletIncludePhotos.checked;
    const includeCover = bookletIncludeCover.checked;
    const exportDate = formatExportDateAr();

    const years = [];
    const battlesSet = new Set();
    list.forEach((m) => {
      const y = extractYear(m.martyrdomDate);
      if (y) years.push(Number(y));
      if (m.battle && m.battle.trim()) battlesSet.add(m.battle.trim());
    });
    const rangeText = years.length
      ? (Math.min(...years) === Math.max(...years)
          ? `${Math.min(...years)}`
          : `${Math.min(...years)} – ${Math.max(...years)}`)
      : "-";

    const qrDataUrl = includeCover ? buildQrDataUrl(window.location.origin, 240) : "";

    const coverHtml = includeCover
      ? `
        <section class="print-cover-page" dir="rtl">
          <div style="width:100%;">
            <div class="print-flag-strip">
              <span class="pg"></span>
              <span class="pw"></span>
              <span class="pb"></span>
            </div>
            <div class="print-cover-flag">${PRINT_FLAG_SVG}</div>
            <div class="print-cover-kicker">وثيقة أرشيفية — نسخة للطباعة والحفظ</div>
            <div class="print-cover-main">أرشيف شهداء مدينة الرحيبة</div>
            <div class="print-cover-sub">${escapeHtml(customTitle)}</div>
            <div class="print-cover-filter-note">${escapeHtml(meta.filterNote)}</div>
          </div>

          <div class="print-cover-stats">
            <div class="print-cover-stat">
              <strong>${list.length}</strong>
              <span>إجمالي السجلات في الكتيّب</span>
            </div>
            <div class="print-cover-stat">
              <strong>${escapeHtml(rangeText)}</strong>
              <span>المدى الزمني للاستشهاد</span>
            </div>
            <div class="print-cover-stat">
              <strong>${battlesSet.size}</strong>
              <span>معارك وجبهات موثّقة</span>
            </div>
          </div>

          <div class="print-cover-bottom">
            <div class="print-cover-qr">
              <img src="${qrDataUrl}" alt="رمز QR لأرشيف شهداء مدينة الرحيبة" />
            </div>
            <div class="print-prayer">المجد والخلود لشهداء مدينة الرحيبة ومن ارتقى على ثراها</div>
            <div style="font-size:9pt; color:#53635a;">تاريخ إصدار الكتيّب: ${escapeHtml(exportDate)} • ruhaybah-martyrs.pages.dev</div>
          </div>
        </section>
      `
      : "";

    let bodyHtml = "";
    if (bookletMode === "compact") {
      const rowsHtml = list
        .map((item, idx) => {
          const thumbSrc = item.thumbUrl || item.photoUrl || item.thumb || item.photo || "";
          const photoCell = includePhotos
            ? `<td style="width:44px; text-align:center;">${
                thumbSrc
                  ? `<img class="print-table-thumb" src="${escapeHtml(thumbSrc)}" alt="" />`
                  : `<span style="color:#8b9990; font-size:8pt;">—</span>`
              }</td>`
            : "";
          const isGuest = item.category === "guest";
          const catText = isGuest
            ? `على ثرى الرحيبة${item.originTown ? ` (${item.originTown})` : ""}`
            : "أبناء الرحيبة";
          const placeBattle = [item.martyrdomPlace || "", item.battle ? `معركة: ${item.battle}` : ""]
            .filter(Boolean)
            .join(" — ");

          return `
            <tr>
              <td style="width:32px; text-align:center; font-weight:700; color:#8c651c;">${idx + 1}</td>
              ${photoCell}
              <td>
                <strong>${escapeHtml(item.fullName || "")}</strong>
                ${item.nickname ? `<div style="font-size:8.2pt; color:#8c651c;">${escapeHtml(item.nickname)}</div>` : ""}
              </td>
              <td style="white-space:nowrap;">${escapeHtml(item.martyrdomDate || "-")}</td>
              <td>${escapeHtml(placeBattle || "-")}</td>
              <td>
                <div>${escapeHtml(catText)}</div>
                <div style="font-size:7.8pt; color:#5f6f65;">${escapeHtml(item.verificationSource || "توثيق مجتمعي")}</div>
              </td>
            </tr>
          `;
        })
        .join("");

      bodyHtml = `
        <table class="print-index-table">
          <thead>
            <tr>
              <th style="text-align:center;">#</th>
              ${includePhotos ? '<th style="text-align:center;">صورة</th>' : ""}
              <th>اسم الشهيد / الشهيدة واللقب</th>
              <th>تاريخ الاستشهاد</th>
              <th>المكان والمعركة</th>
              <th>التصنيف / المصدر</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      `;
    } else {
      bodyHtml = list
        .map((item, idx) => {
          const thumbSrc = item.thumbUrl || item.photoUrl || item.thumb || item.photo || "";
          const isGuest = item.category === "guest";
          const female = isFemale(item);
          const ageText = calculateAgeAtMartyrdom(item.birthDate, item.martyrdomDate);
          const catText = isGuest
            ? `${female ? "ارتقت" : "ارتقى"} على ثرى الرحيبة${item.originTown ? ` — من أبناء ${item.originTown}` : ""}`
            : "من أبناء مدينة الرحيبة";

          const photoHtml = includePhotos
            ? `<div class="print-booklet-photo">${
                thumbSrc
                  ? `<img src="${escapeHtml(thumbSrc)}" alt="${escapeHtml(item.fullName || "")}" />`
                  : `<div class="print-photo-fallback">${PRINT_FLAG_SVG}</div>`
              }</div>`
            : "";

          const storyHtml = item.story && item.story.trim()
            ? `<div class="print-booklet-story">${escapeHtml(item.story.trim())}</div>`
            : "";

          return `
            <article class="print-booklet-entry" dir="rtl">
              <div class="print-booklet-entry-head">
                <div>
                  <div class="print-booklet-name">${idx + 1}. ${martyrTitle(item)} ${escapeHtml(item.fullName || "")}</div>
                  ${item.nickname ? `<div class="print-booklet-nick">«${escapeHtml(item.nickname)}»</div>` : ""}
                </div>
                <span class="print-pill${isGuest ? " guest" : ""}">${escapeHtml(catText)}</span>
              </div>

              <div class="print-booklet-entry-body">
                ${photoHtml}
                <div class="print-booklet-meta-grid">
                  <div><span>تاريخ الاستشهاد:</span> <strong>${escapeHtml(item.martyrdomDate || "-")}</strong></div>
                  <div><span>تاريخ الميلاد:</span> <strong>${escapeHtml(item.birthDate || "-")}</strong></div>
                  <div><span>العمر عند الاستشهاد:</span> <strong>${escapeHtml(ageText || "-")}</strong></div>
                  <div><span>مكان الاستشهاد:</span> <strong>${escapeHtml(item.martyrdomPlace || "-")}</strong></div>
                  <div><span>المعركة / الجبهة:</span> <strong>${escapeHtml(item.battle || "-")}</strong></div>
                  <div><span>سبب الاستشهاد:</span> <strong>${escapeHtml(item.cause || "-")}</strong></div>
                  <div style="grid-column:1 / -1;"><span>مصدر التوثيق:</span> <strong>${escapeHtml(item.verificationSource || "توثيق مجتمعي")}</strong></div>
                </div>
              </div>

              ${storyHtml}
            </article>
          `;
        })
        .join("");
    }

    const fullMarkup = `
      <div class="print-booklet-wrap" dir="rtl">
        ${coverHtml}
        <div class="print-booklet-body">
          <div class="print-booklet-running-head">
            <strong>${escapeHtml(customTitle)}</strong>
            <span>${escapeHtml(formatMartyrsCountAr(list.length))} • ${escapeHtml(exportDate)}</span>
          </div>
          ${bodyHtml}
        </div>
      </div>
    `;

    await triggerPrintDocument(fullMarkup, customTitle);
  }

  confirmBookletPrintBtn.addEventListener("click", async () => {
    confirmBookletPrintBtn.disabled = true;
    const origText = confirmBookletPrintBtn.textContent;
    confirmBookletPrintBtn.textContent = "جاري تجهيز الكتيّب...";
    bookletStatus.textContent = "";
    bookletStatus.className = "feedback";
    try {
      await printFilteredBookletPdf();
      bookletStatus.textContent = "تم تجهيز الكتيّب؛ اختر «حفظ بتنسيق PDF» من نافذة الطباعة.";
      bookletStatus.className = "feedback success";
    } catch {
      bookletStatus.textContent = "تعذر فتح نافذة الطباعة على هذا المتصفح.";
      bookletStatus.className = "feedback error";
    } finally {
      confirmBookletPrintBtn.disabled = false;
      confirmBookletPrintBtn.textContent = origText;
    }
  });

  return {
    printSingleMartyrA4,
    printFilteredBookletPdf,
    openBookletModal,
    closeBookletModal
  };
}
