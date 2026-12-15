/* === نافذة تفاصيل الشهيد، روابط العائلة، استشهدوا معه، والبوابة الموجّهة للنواقص، والذكريات === */

import {
  SHARE_ICON_SVG,
  EDIT_ICON_SVG,
  escapeHtml,
  isFemale,
  martyrTitle,
  getHumanitarianRoleLabel,
  isDetentionVictim,
  isNativeMartyredOutside,
  getFamilyRelatives,
  getMissingFields,
  canonicalBattleKey,
  getBattleDisplayMap,
  extractYear,
  calculateAgeAtMartyrdom,
  calculateDetentionDuration,
  findMartyredWith,
  formatTributeDate,
  buildDirectUrl,
  activateFocusTrap
} from "/archive-utils.js";

export function initArchiveDetail({
  db,
  ref,
  get,
  photoCache,
  fetchFullPhoto,
  getAllMartyrs,
  getFormsApi,
  getStudioApi,
  getDetailLayout,
  yearFilter,
  battleFilter,
  filtersAnchor,
  resetVisibleLimit,
  renderTimeline,
  renderMartyrs,
  updateBodyScrollLock
}) {
  const detailModal = document.getElementById("detailModal");
  const closeDetailModalBtn = document.getElementById("closeDetailModalBtn");
  const detailName = document.getElementById("detailName");
  const detailContent = document.getElementById("detailContent");

  const tributesCache = new Map();
  let currentDetailItem = null;
  let releaseDetailTrap = null;

  async function fetchMartyrTributes(martyrId) {
    try {
      const snap = await get(ref(db, `martyr_tributes/${martyrId}`));
      const val = snap.val() || {};
      const list = Object.entries(val)
        .map(([id, data]) => ({ id, ...data }))
        .sort((a, b) => (b.approvedAt || b.createdAt || 0) - (a.approvedAt || a.createdAt || 0));
      tributesCache.set(martyrId, list);
      return list;
    } catch {
      return tributesCache.get(martyrId) || [];
    }
  }

  function renderTributesInDetail(martyrId, list) {
    const listEl = document.getElementById("detailTributesList");
    const countEl = document.getElementById("detailTributesCount");
    if (!listEl || !countEl) return;

    countEl.textContent = list.length;
    if (!list.length) {
      listEl.innerHTML =
        '<div class="tributes-empty">لا توجد كلمات أو ذكريات منشورة بعد — كن أول من يوثق موقفاً أو كلمة وفاء عن الشهيد.</div>';
      return;
    }

    listEl.innerHTML = list
      .map((t) => {
        const dateStr = formatTributeDate(t.approvedAt || t.createdAt);
        return `
          <article class="tribute-card">
            <div class="tribute-message">«${escapeHtml(t.message || "")}»</div>
            <div class="tribute-meta">
              <div>
                <span class="tribute-author">${escapeHtml(t.authorName || "محب للشهيد")}</span>
                ${t.authorRelation ? `<span class="tribute-relation">${escapeHtml(t.authorRelation)}</span>` : ""}
              </div>
              ${dateStr ? `<span>${escapeHtml(dateStr)}</span>` : ""}
            </div>
          </article>
        `;
      })
      .join("");
  }

  function buildGuidedMissingGatewayHtml(item) {
    const missing = getMissingFields(item);
    if (!missing.length) return "";

    const actionTextMap = {
      photo: "إضافة صورة",
      story: "إضافة سيرة",
      martyrdomDate: "استكمال تاريخ الاستشهاد",
      birthDate: "استكمال الميلاد",
      place: "استكمال المكان / المعتقل",
      battle: "استكمال المعركة",
      originTown: "استكمال البلدة الأصلية"
    };

    const chips = missing
      .map((m) => {
        const btnLabel = actionTextMap[m.key] || m.label;
        return `<button type="button" class="guided-missing-btn" data-guided-missing="${escapeHtml(m.key)}">+ ${escapeHtml(btnLabel)}</button>`;
      })
      .join("");

    return `
      <section class="guided-missing-box" aria-label="بوابة استكمال النواقص الموجهة">
        <div class="guided-missing-head">
          <strong>بوابة استكمال النواقص الموجهة</strong>
          <span>ساهم بإكمال العنصر الناقص بدقة</span>
        </div>
        <div class="guided-missing-chips">${chips}</div>
      </section>
    `;
  }

  function buildFamilyRelativesHtml(item) {
    const allMartyrs = getAllMartyrs() || [];
    const relatives = getFamilyRelatives(item, allMartyrs);
    if (!relatives.length) return "";

    const cards = relatives
      .map(({ martyr, relationLabel }) => {
        const thumbSrc = martyr.thumbUrl || martyr.photoUrl || martyr.thumb || martyr.photo || "";
        const avatarHtml = thumbSrc
          ? `<img class="family-avatar" src="${escapeHtml(thumbSrc)}" alt="${escapeHtml(martyr.fullName)}" loading="lazy" decoding="async" />`
          : `<span class="family-avatar-fallback" aria-hidden="true">🕊️</span>`;
        const yr = extractYear(martyr.martyrdomDate);
        return `
          <button type="button" class="family-member-btn" data-family-id="${escapeHtml(martyr.id)}">
            ${avatarHtml}
            <span class="family-member-info">
              <span class="family-member-rel">${escapeHtml(relationLabel)}</span>
              <span class="family-member-name">${escapeHtml(martyr.fullName)}</span>
              ${yr ? `<span class="family-member-year">الاستشهاد: ${escapeHtml(yr)}</span>` : ""}
            </span>
          </button>
        `;
      })
      .join("");

    return `
      <section class="family-section" aria-label="من شهداء العائلة أيضاً">
        <div class="family-head">من شهداء العائلة أيضاً (${relatives.length})</div>
        <div class="family-grid">${cards}</div>
      </section>
    `;
  }

  function buildMartyredWithHtml(item) {
    const allMartyrs = getAllMartyrs() || [];
    const { sameDay, sameBattle } = findMartyredWith(item, allMartyrs);
    if (sameDay.length === 0 && sameBattle.length === 0) return "";

    const renderGroup = (title, list) => {
      if (!list.length) return "";
      const shown = list.slice(0, 12);
      const chips = shown
        .map((m) => {
          const yr = extractYear(m.martyrdomDate);
          return `<button type="button" class="comrade-chip" data-comrade-id="${escapeHtml(m.id)}">${escapeHtml(m.fullName)}${yr ? ` <span>(${escapeHtml(yr)})</span>` : ""}</button>`;
        })
        .join("");
      const extra = list.length > shown.length ? `<span class="comrade-more">+${list.length - shown.length} آخرون</span>` : "";
      return `
        <div class="comrades-group">
          <div class="comrades-group-title">${escapeHtml(title)} (${list.length})</div>
          <div class="comrades-chips">${chips}${extra}</div>
        </div>
      `;
    };

    return `
      <section class="comrades-section" aria-label="استشهدوا معه">
        <div class="comrades-head">استشهدوا معه</div>
        ${renderGroup(`في نفس اليوم (${item.martyrdomDate || ""})`, sameDay)}
        ${item.battle ? renderGroup(`في ${item.battle}`, sameBattle) : ""}
      </section>
    `;
  }

  function openDetailModal(item, updateUrl = true) {
    const allMartyrs = getAllMartyrs() || [];
    const formsApi = getFormsApi();
    const studioApi = getStudioApi();
    const detailLayout = typeof getDetailLayout === "function" ? getDetailLayout() : "meta_first";

    currentDetailItem = item;
    detailName.textContent = item.fullName || `تفاصيل ${martyrTitle(item)}`;

    const initialPhoto = item.photoUrl || photoCache.get(item.id) || item.photo || item.thumbUrl || item.thumb || "";
    const photoBlock = initialPhoto
      ? `<img id="detailPhotoImg" class="detail-photo" src="${escapeHtml(initialPhoto)}" alt="${escapeHtml(item.fullName)}" decoding="async" />`
      : "";

    const isGuest = item.category === "guest";
    const martyredOutside = isNativeMartyredOutside(item);
    const originRow = isGuest
      ? `<div class="detail-row"><span>البلدة الأصلية:</span> ${escapeHtml(item.originTown || "-")}</div>`
      : `<div class="detail-row"><span>التصنيف:</span> من أبناء مدينة الرحيبة${martyredOutside ? ` <span class="outside-badge">${isFemale(item) ? "ارتقت خارج الرحيبة" : "ارتقى خارج الرحيبة"}</span>` : ""}</div>`;

    const roleLabel = getHumanitarianRoleLabel(item.humanitarianRole, item.gender);
    const roleRow = roleLabel
      ? `<div class="detail-row"><span>الفئة الإنسانية:</span> <span class="role-badge">${escapeHtml(roleLabel)}</span></div>`
      : "";

    const detained = isDetentionVictim(item);
    const detentionDuration = detained ? calculateDetentionDuration(item.detentionDate, item.martyrdomDate) : "";
    const detentionRow = detained && item.detentionDate
      ? `<div class="detail-row"><span>تاريخ الاعتقال:</span> ${escapeHtml(item.detentionDate)}${detentionDuration ? ` (${escapeHtml(detentionDuration)})` : ""}</div>`
      : "";

    const yr = extractYear(item.martyrdomDate);
    const dateHtml = yr
      ? `${escapeHtml(item.martyrdomDate || "-")} <button type="button" class="filter-link-chip" data-filter-year="${escapeHtml(yr)}">شهداء ${escapeHtml(yr)}</button>`
      : escapeHtml(item.martyrdomDate || "-");

    const battleHtml = item.battle && item.battle.trim()
      ? `<button type="button" class="filter-link-chip" data-filter-battle="${escapeHtml(item.battle.trim())}">${escapeHtml(item.battle.trim())}</button>`
      : "-";

    const ageText = calculateAgeAtMartyrdom(item.birthDate, item.martyrdomDate);
    const directUrl = buildDirectUrl(item.id);
    const waMessage = `${martyrTitle(item)} ${item.fullName}${item.nickname ? ` (${item.nickname})` : ""}\nتاريخ الاستشهاد: ${item.martyrdomDate || "-"}\nالمكان: ${item.martyrdomPlace || "-"}\nأرشيف شهداء مدينة الرحيبة:\n${directUrl}`;
    const waHref = `https://wa.me/?text=${encodeURIComponent(waMessage)}`;
    const fbHref = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(directUrl)}`;

    const guidedMissingHtml = buildGuidedMissingGatewayHtml(item);
    const familyHtml = buildFamilyRelativesHtml(item);
    const comradesHtml = buildMartyredWithHtml(item);

    const metaBlockHtml = `
      <div class="detail-rows">
        ${originRow}
        ${roleRow}
        <div class="detail-row"><span>الكنية / اللقب:</span> ${escapeHtml(item.nickname || "-")}</div>
        <div class="detail-row"><span>تاريخ الميلاد:</span> ${escapeHtml(item.birthDate || "-")}</div>
        <div class="detail-row"><span>العمر عند الاستشهاد:</span> ${escapeHtml(ageText || "-")}</div>
        ${detentionRow}
        <div class="detail-row"><span>تاريخ الاستشهاد:</span> ${dateHtml}</div>
        <div class="detail-row"><span>${detained ? "السجن أو الفرع الأمني:" : "مكان الاستشهاد:"}</span> ${escapeHtml(item.martyrdomPlace || "-")}</div>
        ${!detained || item.battle ? `<div class="detail-row"><span>المعركة / الجبهة:</span> ${battleHtml}</div>` : ""}
        <div class="detail-row"><span>سبب الاستشهاد:</span> ${escapeHtml(item.cause || "-")}</div>
        <div class="detail-row" style="grid-column:1 / -1;"><span>مصدر التوثيق:</span> ${escapeHtml(item.verificationSource || "توثيق مجتمعي")}</div>
      </div>
    `;

    const storyBlockHtml = item.story
      ? `<div class="detail-story">${escapeHtml(item.story)}</div>`
      : "";

    const orderedBodyHtml =
      detailLayout === "story_first" && storyBlockHtml
        ? `${storyBlockHtml}${metaBlockHtml}`
        : `${metaBlockHtml}${storyBlockHtml}`;

    detailContent.innerHTML = `
      ${photoBlock}
      ${orderedBodyHtml}
      ${guidedMissingHtml}

      ${familyHtml}
      ${comradesHtml}

      <div class="detail-action-groups">
        <div class="action-group-wrap icon-only-group">
          <button
            id="shareMenuTriggerBtn"
            class="btn btn-sm action-group-trigger icon-only-btn"
            type="button"
            aria-label="مشاركة وتصدير"
            title="مشاركة وتصدير"
            aria-expanded="false"
            aria-controls="shareOptionsPopover"
          >
            ${SHARE_ICON_SVG}
          </button>
          <div id="shareOptionsPopover" class="action-popover" role="menu">
            <button id="downloadCardBtn" class="action-popover-item primary-item" type="button" role="menuitem">
              <span>بطاقة مشاركة (واتساب / فيسبوك)</span>
              <span>PNG</span>
            </button>
            <button id="printA4Btn" class="action-popover-item" type="button" role="menuitem">
              <span>ورقة توثيق A4 (طباعة / PDF)</span>
              <span>A4</span>
            </button>
            <a class="action-popover-item wa-item" href="${waHref}" target="_blank" rel="noopener noreferrer" role="menuitem">
              <span>مشاركة عبر واتساب</span>
              <span>↗</span>
            </a>
            <a class="action-popover-item fb-item" href="${fbHref}" target="_blank" rel="noopener noreferrer" role="menuitem">
              <span>مشاركة عبر فيسبوك</span>
              <span>↗</span>
            </a>
            <button id="copyLinkBtn" class="action-popover-item" type="button" role="menuitem">
              <span>نسخ رابط ${martyrTitle(item)}</span>
              <span>⧉</span>
            </button>
          </div>
        </div>

        <div class="action-group-wrap icon-only-group">
          <button
            id="editMenuTriggerBtn"
            class="btn btn-secondary btn-sm action-group-trigger icon-only-btn"
            type="button"
            aria-label="تصحيح معلومة أو إضافة صورة"
            title="تصحيح معلومة أو إضافة صورة"
            aria-expanded="false"
            aria-controls="editOptionsPopover"
          >
            ${EDIT_ICON_SVG}
          </button>
          <div id="editOptionsPopover" class="action-popover" role="menu">
            <button id="openCorrectionBtn" class="action-popover-item primary-item" type="button" role="menuitem">
              <span>تصحيح معلومة أو إضافة صورة</span>
              <span>✎</span>
            </button>
          </div>
        </div>

        <button id="openTributeBtn" class="btn btn-tribute btn-sm detail-tribute-inline-btn" type="button">
          + أضف كلمة أو ذكرى
        </button>

        <div id="shareStatus" class="share-status" role="status" aria-live="polite" style="width:100%;"></div>
      </div>

      <section class="tributes-section" aria-label="كلمات وذكريات الرفاق والأهل">
        <div class="tributes-head">
          <div class="tributes-title">
            <span>كلمات وذكريات الرفاق والأهل</span>
            <span id="detailTributesCount" class="tributes-count-pill">0</span>
          </div>
        </div>
        <div id="detailTributesList" class="tributes-list">
          <div class="tributes-empty">جاري تحميل الذكريات...</div>
        </div>
      </section>
    `;

    detailContent.querySelectorAll("[data-guided-missing]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const focusKind = btn.dataset.guidedMissing || "";
        formsApi.openCorrectionModal(item, focusKind);
      });
    });

    detailContent.querySelectorAll("[data-family-id], [data-comrade-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const targetId = btn.dataset.familyId || btn.dataset.comradeId;
        const target = allMartyrs.find((m) => m.id === targetId);
        if (target) {
          openDetailModal(target, true);
          detailModal.querySelector(".modal-box")?.scrollTo({ top: 0, behavior: "smooth" });
        }
      });
    });

    detailContent.querySelectorAll("[data-filter-year]").forEach((btn) => {
      btn.addEventListener("click", () => {
        yearFilter.value = btn.dataset.filterYear;
        resetVisibleLimit();
        closeDetailModal();
        renderTimeline(allMartyrs);
        renderMartyrs();
        filtersAnchor.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });

    detailContent.querySelectorAll("[data-filter-battle]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const rawBattle = btn.dataset.filterBattle;
        const displayMap = getBattleDisplayMap(allMartyrs);
        battleFilter.value = displayMap.get(canonicalBattleKey(rawBattle)) || rawBattle;
        resetVisibleLimit();
        closeDetailModal();
        renderMartyrs();
        filtersAnchor.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });

    if (!item.photoUrl && item.hasPhoto && !photoCache.has(item.id)) {
      fetchFullPhoto(item).then((fullSrc) => {
        if (fullSrc && currentDetailItem && currentDetailItem.id === item.id) {
          const imgEl = document.getElementById("detailPhotoImg");
          if (imgEl) {
            imgEl.src = fullSrc;
          } else {
            const newImg = document.createElement("img");
            newImg.id = "detailPhotoImg";
            newImg.className = "detail-photo";
            newImg.src = fullSrc;
            newImg.alt = item.fullName || "";
            detailContent.prepend(newImg);
          }
        }
      });
    }

    const shareMenuTriggerBtn = document.getElementById("shareMenuTriggerBtn");
    const shareOptionsPopover = document.getElementById("shareOptionsPopover");
    const editMenuTriggerBtn = document.getElementById("editMenuTriggerBtn");
    const editOptionsPopover = document.getElementById("editOptionsPopover");

    function setPopoverState(which) {
      const openShare = which === "share";
      const openEdit = which === "edit";
      shareOptionsPopover.classList.toggle("open", openShare);
      shareMenuTriggerBtn.setAttribute("aria-expanded", openShare ? "true" : "false");
      editOptionsPopover.classList.toggle("open", openEdit);
      editMenuTriggerBtn.setAttribute("aria-expanded", openEdit ? "true" : "false");
    }

    shareMenuTriggerBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const isOpen = shareOptionsPopover.classList.contains("open");
      setPopoverState(isOpen ? "" : "share");
    });

    editMenuTriggerBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const isOpen = editOptionsPopover.classList.contains("open");
      setPopoverState(isOpen ? "" : "edit");
    });

    const shareStatus = document.getElementById("shareStatus");
    const copyLinkBtn = document.getElementById("copyLinkBtn");
    const downloadCardBtn = document.getElementById("downloadCardBtn");
    const printA4Btn = document.getElementById("printA4Btn");
    const openCorrectionBtn = document.getElementById("openCorrectionBtn");
    const openTributeBtn = document.getElementById("openTributeBtn");

    copyLinkBtn.addEventListener("click", async () => {
      setPopoverState("");
      try {
        await navigator.clipboard.writeText(directUrl);
        shareStatus.textContent = "تم نسخ الرابط المباشر بنجاح.";
      } catch {
        shareStatus.textContent = "الرابط: " + directUrl;
      }
    });

    downloadCardBtn.addEventListener("click", () => {
      setPopoverState("");
      studioApi.openCardStudio({
        mode: "single",
        item,
        ageText
      });
    });

    printA4Btn.addEventListener("click", async () => {
      setPopoverState("");
      printA4Btn.disabled = true;
      const origText = printA4Btn.firstElementChild.textContent;
      printA4Btn.firstElementChild.textContent = "جاري تجهيز ورقة A4...";
      shareStatus.textContent = "";
      try {
        await studioApi.printSingleMartyrA4(item, ageText);
        shareStatus.textContent = "تم تجهيز ورقة التوثيق A4 للطباعة أو الحفظ كـ PDF.";
      } catch {
        shareStatus.textContent = "تعذر فتح نافذة الطباعة على هذا المتصفح.";
      } finally {
        printA4Btn.disabled = false;
        printA4Btn.firstElementChild.textContent = origText;
      }
    });

    openCorrectionBtn.addEventListener("click", () => {
      setPopoverState("");
      formsApi.openCorrectionModal(item);
    });

    if (openTributeBtn) {
      openTributeBtn.addEventListener("click", () => {
        setPopoverState("");
        formsApi.openTributeModal(item);
      });
    }

    if (tributesCache.has(item.id)) {
      renderTributesInDetail(item.id, tributesCache.get(item.id));
    }
    fetchMartyrTributes(item.id).then((list) => {
      if (currentDetailItem && currentDetailItem.id === item.id) {
        renderTributesInDetail(item.id, list);
      }
    });

    if (updateUrl) {
      const cleanUrl = new URL(window.location.href);
      cleanUrl.searchParams.set("id", item.id);
      window.history.replaceState({}, "", cleanUrl.toString());
    }

    detailModal.classList.add("active");
    updateBodyScrollLock();
    if (releaseDetailTrap) releaseDetailTrap();
    releaseDetailTrap = activateFocusTrap(detailModal);
  }

  function closeDetailModal() {
    currentDetailItem = null;
    detailModal.classList.remove("active");
    if (releaseDetailTrap) { releaseDetailTrap(); releaseDetailTrap = null; }
    const cleanUrl = new URL(window.location.href);
    if (cleanUrl.searchParams.has("id")) {
      cleanUrl.searchParams.delete("id");
      window.history.replaceState({}, "", cleanUrl.pathname + cleanUrl.search);
    }
    updateBodyScrollLock();
  }

  closeDetailModalBtn.addEventListener("click", closeDetailModal);
  detailModal.addEventListener("click", (e) => {
    if (e.target === detailModal) closeDetailModal();
  });

  return {
    openDetailModal,
    closeDetailModal,
    fetchMartyrTributes,
    isDetailOpen: () => detailModal.classList.contains("active"),
    getCurrentDetailItem: () => currentDetailItem
  };
}
