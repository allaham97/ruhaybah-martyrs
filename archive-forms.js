/* === نماذج الزوار: إضافة شهيد، التصحيح الموجّه، الذكريات، كشف التكرار، والحماية === */

import {
  escapeHtml,
  martyrTitle,
  normalizeDigits,
  normalizeArabic,
  compressFileToVariants,
  activateFocusTrap
} from "/archive-utils.js";

const STOP_NAME_TOKENS = new Set(["الشهيد", "ابو", "ام", "ابن", "بن", "عبد"]);

function tokenizeNameForMatch(normStr) {
  return normStr
    .split(" ")
    .filter((t) => t.length >= 2 && !STOP_NAME_TOKENS.has(t));
}

export function initArchiveForms({
  getAllMartyrs,
  getSelectedCategory,
  openDetailModal,
  updateBodyScrollLock
}) {
  const TURNSTILE_SITE_KEY = String(window.TURNSTILE_SITE_KEY || "").trim();
  const TELEGRAM_BOT_USERNAME = String(window.TELEGRAM_BOT_USERNAME || "ruhaybah_martyrs_bot")
    .trim()
    .replace(/^@+/, "");

  /* عناصر نموذج إضافة شهيد */
  const addModal = document.getElementById("addModal");
  const openAddModalBtn = document.getElementById("openAddModalBtn");
  const closeAddModalBtn = document.getElementById("closeAddModalBtn");
  const cancelAddBtn = document.getElementById("cancelAddBtn");
  const submitMartyrForm = document.getElementById("submitMartyrForm");
  const submitMartyrBtn = document.getElementById("submitMartyrBtn");
  const submitFeedback = document.getElementById("submitFeedback");
  const addTelegramPrompt = document.getElementById("addTelegramPrompt");
  const addTelegramLinkBtn = document.getElementById("addTelegramLinkBtn");
  const addNotifyMethodSelect = document.getElementById("addNotifyMethod");
  const addContactGroup = document.getElementById("addContactGroup");
  const addContactLabel = document.getElementById("addContactLabel");
  const addTelegramOptBox = document.getElementById("addTelegramOptBox");
  const submitterContactInput = document.getElementById("submitterContact");

  const photoInput = document.getElementById("photoInput");
  const photoPreviewWrap = document.getElementById("photoPreviewWrap");
  const photoPreviewImg = document.getElementById("photoPreviewImg");
  const removePhotoBtn = document.getElementById("removePhotoBtn");
  const addTurnstileSlot = document.getElementById("addTurnstileSlot");
  const addTurnstileContainer = document.getElementById("addTurnstileContainer");

  const martyrCategorySelect = document.getElementById("martyrCategory");
  const originTownGroup = document.getElementById("originTownGroup");
  const originTownInput = document.getElementById("originTown");
  const martyrdomPlaceInput = document.getElementById("martyrdomPlace");
  const martyrdomPlaceLabel = document.getElementById("martyrdomPlaceLabel");
  const battleFormGroup = document.getElementById("battleFormGroup");
  const battleInputEl = document.getElementById("battle");
  const detentionDateGroup = document.getElementById("detentionDateGroup");
  const detentionDateInput = document.getElementById("detentionDate");
  const humanitarianRoleSelect = document.getElementById("humanitarianRole");
  const causeSelect = document.getElementById("cause");
  const fullNameInput = document.getElementById("fullName");
  const duplicateWarningBox = document.getElementById("duplicateWarningBox");

  /* عناصر نموذج التصحيح */
  const correctionModal = document.getElementById("correctionModal");
  const closeCorrectionModalBtn = document.getElementById("closeCorrectionModalBtn");
  const cancelCorrectionBtn = document.getElementById("cancelCorrectionBtn");
  const correctionTargetBanner = document.getElementById("correctionTargetBanner");
  const correctionTypeSelect = document.getElementById("correctionType");
  const correctionDetailsTextarea = document.getElementById("correctionDetails");
  const correctionForm = document.getElementById("correctionForm");
  const submitCorrectionBtn = document.getElementById("submitCorrectionBtn");
  const correctionFeedback = document.getElementById("correctionFeedback");
  const corrTelegramPrompt = document.getElementById("corrTelegramPrompt");
  const corrTelegramLinkBtn = document.getElementById("corrTelegramLinkBtn");
  const corrNotifyMethodSelect = document.getElementById("corrNotifyMethod");
  const corrContactGroup = document.getElementById("corrContactGroup");
  const corrContactLabel = document.getElementById("corrContactLabel");
  const corrSubmitterContactInput = document.getElementById("corrSubmitterContact");

  const corrPhotoInput = document.getElementById("corrPhotoInput");
  const corrPhotoPreviewWrap = document.getElementById("corrPhotoPreviewWrap");
  const corrPhotoPreviewImg = document.getElementById("corrPhotoPreviewImg");
  const corrRemovePhotoBtn = document.getElementById("corrRemovePhotoBtn");
  const corrTurnstileSlot = document.getElementById("corrTurnstileSlot");
  const corrTurnstileContainer = document.getElementById("corrTurnstileContainer");

  /* عناصر نموذج الذكريات */
  const tributeModal = document.getElementById("tributeModal");
  const closeTributeModalBtn = document.getElementById("closeTributeModalBtn");
  const cancelTributeBtn = document.getElementById("cancelTributeBtn");
  const tributeTargetBanner = document.getElementById("tributeTargetBanner");
  const tributeForm = document.getElementById("tributeForm");
  const submitTributeBtn = document.getElementById("submitTributeBtn");
  const tributeFeedback = document.getElementById("tributeFeedback");
  const tributeTelegramPrompt = document.getElementById("tributeTelegramPrompt");
  const tributeTelegramLinkBtn = document.getElementById("tributeTelegramLinkBtn");
  const tributeNotifyMethodSelect = document.getElementById("tributeNotifyMethod");
  const tributeContactGroup = document.getElementById("tributeContactGroup");
  const tributeContactLabel = document.getElementById("tributeContactLabel");
  const tributeSubmitterContactInput = document.getElementById("tributeSubmitterContact");
  const tributeTurnstileSlot = document.getElementById("tributeTurnstileSlot");
  const tributeTurnstileContainer = document.getElementById("tributeTurnstileContainer");

  let isSubmitting = false;
  let isSubmittingCorrection = false;
  let isSubmittingTribute = false;
  let correctionTargetItem = null;
  let tributeTargetItem = null;

  let compressedThumbDataUrl = "";
  let compressedFullDataUrl = "";
  let corrThumbDataUrl = "";
  let corrFullDataUrl = "";

  let turnstileLoadedPromise = null;
  let addTurnstileWidgetId = null;
  let corrTurnstileWidgetId = null;
  let tributeTurnstileWidgetId = null;
  let addTurnstileToken = "";
  let corrTurnstileToken = "";
  let tributeTurnstileToken = "";

  let releaseAddTrap = null;
  let releaseCorrTrap = null;
  let releaseTributeTrap = null;

  function buildTelegramStartUrl(kind, recordId) {
    const prefixMap = { new_martyr: "n", correction: "c", tribute: "t" };
    const prefix = prefixMap[kind] || "n";
    const cleanId = String(recordId || "").trim().replace(/[^A-Za-z0-9_-]/g, "");
    if (!TELEGRAM_BOT_USERNAME || !cleanId) return "";
    return `https://t.me/${encodeURIComponent(TELEGRAM_BOT_USERNAME)}?start=${encodeURIComponent(`${prefix}_${cleanId}`)}`;
  }

  function syncNotifyFields({ method, contactGroup, contactLabel, contactInput, tgOptBox }) {
    const val = method || "none";
    if (val === "whatsapp") {
      if (contactGroup) contactGroup.style.display = "flex";
      if (contactLabel) contactLabel.textContent = "رقم الواتساب للإشعار *";
      if (contactInput) {
        contactInput.required = true;
        contactInput.placeholder = "مثال: 0933116322 أو 963933116322";
      }
      if (tgOptBox) tgOptBox.style.display = "none";
    } else if (val === "telegram") {
      if (contactGroup) contactGroup.style.display = "none";
      if (contactInput) contactInput.required = false;
      if (tgOptBox) tgOptBox.style.display = "flex";
    } else {
      if (contactGroup) contactGroup.style.display = "flex";
      if (contactLabel) contactLabel.textContent = "وسيلة تواصل (اختياري)";
      if (contactInput) {
        contactInput.required = false;
        contactInput.placeholder = "اختياري — للتأكد من التفاصيل عند المراجعة";
      }
      if (tgOptBox) tgOptBox.style.display = "none";
    }
  }

  function hideTelegramPrompt(promptEl, linkEl) {
    if (promptEl) promptEl.style.display = "none";
    if (linkEl) linkEl.href = "#";
  }

  function showTelegramPrompt(promptEl, linkEl, kind, recordId) {
    const url = buildTelegramStartUrl(kind, recordId);
    if (!promptEl || !linkEl || !url) return;
    linkEl.href = url;
    promptEl.style.display = "block";
  }

  if (addNotifyMethodSelect) {
    addNotifyMethodSelect.addEventListener("change", () => {
      syncNotifyFields({
        method: addNotifyMethodSelect.value,
        contactGroup: addContactGroup,
        contactLabel: addContactLabel,
        contactInput: submitterContactInput,
        tgOptBox: addTelegramOptBox
      });
    });
  }

  if (corrNotifyMethodSelect) {
    corrNotifyMethodSelect.addEventListener("change", () => {
      syncNotifyFields({
        method: corrNotifyMethodSelect.value,
        contactGroup: corrContactGroup,
        contactLabel: corrContactLabel,
        contactInput: corrSubmitterContactInput
      });
    });
  }

  if (tributeNotifyMethodSelect) {
    tributeNotifyMethodSelect.addEventListener("change", () => {
      syncNotifyFields({
        method: tributeNotifyMethodSelect.value,
        contactGroup: tributeContactGroup,
        contactLabel: tributeContactLabel,
        contactInput: tributeSubmitterContactInput
      });
    });
  }

  function loadTurnstileApi() {
    if (!TURNSTILE_SITE_KEY) return Promise.resolve(false);
    if (window.turnstile) return Promise.resolve(true);
    if (!turnstileLoadedPromise) {
      turnstileLoadedPromise = new Promise((resolve) => {
        const script = document.createElement("script");
        script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        script.async = true;
        script.defer = true;
        script.onload = () => resolve(Boolean(window.turnstile));
        script.onerror = () => resolve(false);
        document.head.appendChild(script);
      });
    }
    return turnstileLoadedPromise;
  }

  async function ensureTurnstileWidget(kind) {
    if (!TURNSTILE_SITE_KEY) return;
    const slot =
      kind === "corr"
        ? corrTurnstileSlot
        : kind === "tribute"
          ? tributeTurnstileSlot
          : addTurnstileSlot;
    const container =
      kind === "corr"
        ? corrTurnstileContainer
        : kind === "tribute"
          ? tributeTurnstileContainer
          : addTurnstileContainer;
    slot.classList.add("visible");

    const ok = await loadTurnstileApi();
    if (!ok || !window.turnstile) return;

    if (kind === "add") {
      if (addTurnstileWidgetId !== null) {
        addTurnstileToken = "";
        window.turnstile.reset(addTurnstileWidgetId);
        return;
      }
      addTurnstileWidgetId = window.turnstile.render(container, {
        sitekey: TURNSTILE_SITE_KEY,
        theme: "dark",
        language: "ar",
        callback: (token) => { addTurnstileToken = token; },
        "expired-callback": () => { addTurnstileToken = ""; },
        "error-callback": () => { addTurnstileToken = ""; }
      });
    } else if (kind === "tribute") {
      if (tributeTurnstileWidgetId !== null) {
        tributeTurnstileToken = "";
        window.turnstile.reset(tributeTurnstileWidgetId);
        return;
      }
      tributeTurnstileWidgetId = window.turnstile.render(container, {
        sitekey: TURNSTILE_SITE_KEY,
        theme: "dark",
        language: "ar",
        callback: (token) => { tributeTurnstileToken = token; },
        "expired-callback": () => { tributeTurnstileToken = ""; },
        "error-callback": () => { tributeTurnstileToken = ""; }
      });
    } else {
      if (corrTurnstileWidgetId !== null) {
        corrTurnstileToken = "";
        window.turnstile.reset(corrTurnstileWidgetId);
        return;
      }
      corrTurnstileWidgetId = window.turnstile.render(container, {
        sitekey: TURNSTILE_SITE_KEY,
        theme: "dark",
        language: "ar",
        callback: (token) => { corrTurnstileToken = token; },
        "expired-callback": () => { corrTurnstileToken = ""; },
        "error-callback": () => { corrTurnstileToken = ""; }
      });
    }
  }

  function resetTurnstileWidget(kind) {
    if (!window.turnstile) return;
    if (kind === "add" && addTurnstileWidgetId !== null) {
      addTurnstileToken = "";
      window.turnstile.reset(addTurnstileWidgetId);
    } else if (kind === "tribute" && tributeTurnstileWidgetId !== null) {
      tributeTurnstileToken = "";
      window.turnstile.reset(tributeTurnstileWidgetId);
    } else if (kind === "corr" && corrTurnstileWidgetId !== null) {
      corrTurnstileToken = "";
      window.turnstile.reset(corrTurnstileWidgetId);
    }
  }

  function syncCategoryFieldVisibility() {
    const isGuest = martyrCategorySelect.value === "guest";
    originTownGroup.style.display = isGuest ? "flex" : "none";
    originTownInput.required = isGuest;
    if (isGuest && !martyrdomPlaceInput.value.trim()) {
      martyrdomPlaceInput.value = "الرحيبة";
    }
  }

  function syncCauseFieldBehavior() {
    if (!causeSelect || !battleFormGroup || !martyrdomPlaceLabel) return;
    const isDetained = causeSelect.value === "تحت التعذيب في المعتقل";
    battleFormGroup.style.display = isDetained ? "none" : "flex";
    if (detentionDateGroup) {
      detentionDateGroup.style.display = isDetained ? "flex" : "none";
    }
    if (isDetained) {
      if (battleInputEl) battleInputEl.value = "";
      martyrdomPlaceLabel.textContent = "السجن أو الفرع الأمني *";
      martyrdomPlaceInput.placeholder = "اختر أو اكتب اسم السجن أو الفرع (مثل: صيدنايا، فرع 215...)";
      martyrdomPlaceInput.setAttribute("list", "detentionPlacesList");
    } else {
      if (detentionDateInput) detentionDateInput.value = "";
      martyrdomPlaceLabel.textContent = "مكان الاستشهاد *";
      martyrdomPlaceInput.placeholder = "مثال: الرحيبة، القلمون الشرقي، الغوطة...";
      martyrdomPlaceInput.removeAttribute("list");
    }
  }

  martyrCategorySelect.addEventListener("change", syncCategoryFieldVisibility);

  if (causeSelect) {
    causeSelect.addEventListener("change", syncCauseFieldBehavior);
    syncCauseFieldBehavior();
  }

  function findSimilarMartyrs(rawInput) {
    const allMartyrs = getAllMartyrs() || [];
    const qNorm = normalizeArabic(rawInput);
    if (qNorm.length < 4 || allMartyrs.length === 0) return [];

    const qTokens = tokenizeNameForMatch(qNorm);
    const scored = [];

    allMartyrs.forEach((item) => {
      const nameNorm = normalizeArabic(item.fullName || "");
      const nickNorm = normalizeArabic(item.nickname || "");
      if (!nameNorm) return;

      let score = 0;
      if (nameNorm === qNorm) {
        score = 100;
      } else if (qNorm.length >= 5 && (nameNorm.includes(qNorm) || qNorm.includes(nameNorm))) {
        score = 78;
      } else if (qTokens.length >= 2) {
        const itemTokens = tokenizeNameForMatch(`${nameNorm} ${nickNorm}`);
        let shared = 0;
        qTokens.forEach((qt) => {
          if (itemTokens.some((it) => it === qt || (qt.length >= 4 && it.startsWith(qt)))) {
            shared += 1;
          }
        });
        if (shared >= 2) score = 45 + shared * 14;
      } else if (qTokens.length === 1 && qTokens[0].length >= 4 && nameNorm.startsWith(qTokens[0])) {
        score = 30;
      }

      if (score >= 45) scored.push({ item, score });
    });

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, 4).map((s) => s.item);
  }

  function clearDuplicateWarning() {
    duplicateWarningBox.classList.remove("visible");
    duplicateWarningBox.innerHTML = "";
  }

  function renderDuplicateWarning(rawInput) {
    const matches = findSimilarMartyrs(rawInput);
    if (matches.length === 0) {
      clearDuplicateWarning();
      return;
    }

    duplicateWarningBox.classList.add("visible");
    duplicateWarningBox.innerHTML = `
      <div class="dup-head">⚠️ تنبيه: يوجد سجل منشور باسم مشابه في الأرشيف</div>
      <div class="dup-sub">إذا كان هو نفس الشهيد، يمكنك فتح سجله وإرسال تصحيح أو صورة بدلاً من تكرار الإضافة:</div>
      <div class="dup-list">
        ${matches
          .map(
            (m) => `
              <div class="dup-row">
                <div class="dup-info">
                  ${escapeHtml(m.fullName)}${m.nickname ? ` (${escapeHtml(m.nickname)})` : ""}
                  <span>الاستشهاد: ${escapeHtml(m.martyrdomDate || "-")} • ${escapeHtml(m.martyrdomPlace || "-")}</span>
                </div>
                <div class="dup-actions">
                  <button type="button" class="btn btn-secondary btn-sm" data-dup-open="${escapeHtml(m.id)}">فتح السجل</button>
                  <button type="button" class="btn btn-correction btn-sm" data-dup-corr="${escapeHtml(m.id)}">تصحيح / إضافة صورة</button>
                </div>
              </div>
            `
          )
          .join("")}
      </div>
    `;

    duplicateWarningBox.querySelectorAll("[data-dup-open]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = (getAllMartyrs() || []).find((m) => m.id === btn.dataset.dupOpen);
        if (target) {
          closeAddModal();
          openDetailModal(target, true);
        }
      });
    });

    duplicateWarningBox.querySelectorAll("[data-dup-corr]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = (getAllMartyrs() || []).find((m) => m.id === btn.dataset.dupCorr);
        if (target) {
          closeAddModal();
          openCorrectionModal(target);
        }
      });
    });
  }

  let dupTimer = null;
  fullNameInput.addEventListener("input", () => {
    clearTimeout(dupTimer);
    dupTimer = setTimeout(() => {
      renderDuplicateWarning(fullNameInput.value);
    }, 180);
  });

  function clearSelectedPhoto() {
    compressedThumbDataUrl = "";
    compressedFullDataUrl = "";
    photoInput.value = "";
    photoPreviewImg.src = "";
    photoPreviewWrap.classList.remove("visible");
  }

  function clearCorrPhoto() {
    corrThumbDataUrl = "";
    corrFullDataUrl = "";
    corrPhotoInput.value = "";
    corrPhotoPreviewImg.src = "";
    corrPhotoPreviewWrap.classList.remove("visible");
  }

  removePhotoBtn.addEventListener("click", clearSelectedPhoto);
  corrRemovePhotoBtn.addEventListener("click", clearCorrPhoto);

  photoInput.addEventListener("change", async () => {
    compressedThumbDataUrl = "";
    compressedFullDataUrl = "";
    photoPreviewWrap.classList.remove("visible");
    const file = photoInput.files && photoInput.files[0];
    if (!file) return;
    try {
      const variants = await compressFileToVariants(file);
      compressedThumbDataUrl = variants.thumb;
      compressedFullDataUrl = variants.full;
      photoPreviewImg.src = compressedThumbDataUrl;
      photoPreviewWrap.classList.add("visible");
    } catch {
      submitFeedback.textContent = "تعذرت معالجة الصورة، يمكنك المحاولة بصورة أخرى.";
      submitFeedback.className = "feedback error";
    }
  });

  corrPhotoInput.addEventListener("change", async () => {
    corrThumbDataUrl = "";
    corrFullDataUrl = "";
    corrPhotoPreviewWrap.classList.remove("visible");
    const file = corrPhotoInput.files && corrPhotoInput.files[0];
    if (!file) return;
    try {
      const variants = await compressFileToVariants(file);
      corrThumbDataUrl = variants.thumb;
      corrFullDataUrl = variants.full;
      corrPhotoPreviewImg.src = corrThumbDataUrl;
      corrPhotoPreviewWrap.classList.add("visible");
    } catch {
      correctionFeedback.textContent = "تعذرت معالجة الصورة المقترحة، يرجى تجربة صورة أخرى.";
      correctionFeedback.className = "feedback error";
    }
  });

  function openAddModal() {
    submitFeedback.textContent = "";
    submitFeedback.className = "feedback";
    hideTelegramPrompt(addTelegramPrompt, addTelegramLinkBtn);
    martyrCategorySelect.value = getSelectedCategory() === "guest" ? "guest" : "native";
    syncCategoryFieldVisibility();
    syncCauseFieldBehavior();
    syncNotifyFields({
      method: addNotifyMethodSelect ? addNotifyMethodSelect.value : "none",
      contactGroup: addContactGroup,
      contactLabel: addContactLabel,
      contactInput: submitterContactInput,
      tgOptBox: addTelegramOptBox
    });
    addModal.classList.add("active");
    updateBodyScrollLock();
    releaseAddTrap = activateFocusTrap(addModal);
    ensureTurnstileWidget("add");
  }

  function closeAddModal() {
    addModal.classList.remove("active");
    if (releaseAddTrap) { releaseAddTrap(); releaseAddTrap = null; }
    submitMartyrForm.reset();
    clearSelectedPhoto();
    clearDuplicateWarning();
    hideTelegramPrompt(addTelegramPrompt, addTelegramLinkBtn);
    syncCategoryFieldVisibility();
    syncCauseFieldBehavior();
    syncNotifyFields({
      method: "none",
      contactGroup: addContactGroup,
      contactLabel: addContactLabel,
      contactInput: submitterContactInput,
      tgOptBox: addTelegramOptBox
    });
    resetTurnstileWidget("add");
    updateBodyScrollLock();
  }

  function openCorrectionModal(item, focusKind = "") {
    correctionTargetItem = item;
    const focusMap = {
      photo: {
        type: "إضافة أو تحسين صورة",
        hint: "إضافة أو تحسين صورة الشهيد",
        placeholder: "أرفق الصورة الموثقة واكتب أي ملاحظة حول مصدرها أو دقتها..."
      },
      story: {
        type: "إضافة قصة أو تفصيل",
        hint: "إضافة سيرة أو قصة عن الشهيد",
        placeholder: "اكتب السيرة أو الموقف أو التفاصيل الموثقة عن حياة الشهيد..."
      },
      martyrdomDate: {
        type: "تصحيح معلومة",
        hint: "استكمال أو تصحيح تاريخ أو سنة الاستشهاد",
        placeholder: "اكتب تاريخ أو سنة الاستشهاد الموثقة (مثال: 2013-06-08 أو 2013)..."
      },
      birthDate: {
        type: "تصحيح معلومة",
        hint: "استكمال أو تصحيح تاريخ أو سنة الميلاد",
        placeholder: "اكتب تاريخ أو سنة الميلاد الموثقة (مثال: 1990 أو 1990-05-14)..."
      },
      place: {
        type: "تصحيح معلومة",
        hint: "استكمال أو تصحيح مكان الاستشهاد أو المعتقل",
        placeholder: "اكتب اسم المكان أو البلدة أو السجن/الفرع الأمني بدقة..."
      },
      battle: {
        type: "تصحيح معلومة",
        hint: "استكمال أو تصحيح المعركة أو الجبهة",
        placeholder: "اكتب اسم المعركة أو الجبهة التي ارتقى فيها..."
      },
      originTown: {
        type: "تصحيح معلومة",
        hint: "استكمال البلدة أو المدينة الأصلية للشهيد",
        placeholder: "اكتب المدينة أو البلدة الأصلية للشهيد..."
      }
    };

    const preset = focusMap[focusKind] || null;
    correctionTargetBanner.innerHTML =
      `${martyrTitle(item)}: <strong>${escapeHtml(item.fullName)}</strong> ${item.martyrdomDate ? `(${escapeHtml(item.martyrdomDate)})` : ""}` +
      (preset ? `<div style="margin-top:6px; font-size:0.84rem; color:#f3d58a;">إضافة موجّهة: <strong>${escapeHtml(preset.hint)}</strong></div>` : "");

    correctionFeedback.textContent = "";
    correctionFeedback.className = "feedback";
    hideTelegramPrompt(corrTelegramPrompt, corrTelegramLinkBtn);
    correctionForm.reset();
    clearCorrPhoto();

    if (preset && correctionTypeSelect) {
      correctionTypeSelect.value = preset.type;
    }
    if (correctionDetailsTextarea) {
      correctionDetailsTextarea.placeholder = preset
        ? preset.placeholder
        : "اكتب التصحيح بدقة أو المعلومات الإضافية الموثقة...";
    }

    syncNotifyFields({
      method: corrNotifyMethodSelect ? corrNotifyMethodSelect.value : "none",
      contactGroup: corrContactGroup,
      contactLabel: corrContactLabel,
      contactInput: corrSubmitterContactInput
    });
    correctionModal.classList.add("active");
    updateBodyScrollLock();
    releaseCorrTrap = activateFocusTrap(correctionModal);
    ensureTurnstileWidget("corr");
  }

  function closeCorrectionModal() {
    correctionModal.classList.remove("active");
    if (releaseCorrTrap) { releaseCorrTrap(); releaseCorrTrap = null; }
    correctionTargetItem = null;
    correctionForm.reset();
    clearCorrPhoto();
    hideTelegramPrompt(corrTelegramPrompt, corrTelegramLinkBtn);
    resetTurnstileWidget("corr");
    updateBodyScrollLock();
  }

  function openTributeModal(item) {
    tributeTargetItem = item;
    tributeTargetBanner.innerHTML = `${martyrTitle(item)}: <strong>${escapeHtml(item.fullName)}</strong> ${item.martyrdomDate ? `(${escapeHtml(item.martyrdomDate)})` : ""}`;
    tributeFeedback.textContent = "";
    tributeFeedback.className = "feedback";
    hideTelegramPrompt(tributeTelegramPrompt, tributeTelegramLinkBtn);
    tributeForm.reset();
    syncNotifyFields({
      method: tributeNotifyMethodSelect ? tributeNotifyMethodSelect.value : "none",
      contactGroup: tributeContactGroup,
      contactLabel: tributeContactLabel,
      contactInput: tributeSubmitterContactInput
    });
    tributeModal.classList.add("active");
    updateBodyScrollLock();
    releaseTributeTrap = activateFocusTrap(tributeModal);
    ensureTurnstileWidget("tribute");
  }

  function closeTributeModal() {
    tributeModal.classList.remove("active");
    if (releaseTributeTrap) { releaseTributeTrap(); releaseTributeTrap = null; }
    tributeTargetItem = null;
    tributeForm.reset();
    hideTelegramPrompt(tributeTelegramPrompt, tributeTelegramLinkBtn);
    resetTurnstileWidget("tribute");
    updateBodyScrollLock();
  }

  openAddModalBtn.addEventListener("click", openAddModal);
  closeAddModalBtn.addEventListener("click", closeAddModal);
  cancelAddBtn.addEventListener("click", closeAddModal);
  addModal.addEventListener("click", (e) => {
    if (e.target === addModal) closeAddModal();
  });

  closeCorrectionModalBtn.addEventListener("click", closeCorrectionModal);
  cancelCorrectionBtn.addEventListener("click", closeCorrectionModal);
  correctionModal.addEventListener("click", (e) => {
    if (e.target === correctionModal) closeCorrectionModal();
  });

  closeTributeModalBtn.addEventListener("click", closeTributeModal);
  cancelTributeBtn.addEventListener("click", closeTributeModal);
  tributeModal.addEventListener("click", (e) => {
    if (e.target === tributeModal) closeTributeModal();
  });

  async function sendSubmitPackage(payload) {
    const res = await fetch("/api/submit-package", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      throw new Error(data.error || "تعذرت معالجة الطلب على الخادم.");
    }
    return data;
  }

  submitMartyrForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    submitFeedback.textContent = "";
    submitFeedback.className = "feedback";
    hideTelegramPrompt(addTelegramPrompt, addTelegramLinkBtn);

    const category = martyrCategorySelect.value;
    const gender = document.getElementById("martyrGender")?.value === "female" ? "female" : "male";
    const humanitarianRole = humanitarianRoleSelect ? humanitarianRoleSelect.value : "";
    const originTown = originTownInput.value.trim();
    const fullName = fullNameInput.value.trim();
    const nickname = document.getElementById("nickname").value.trim();
    const birthDate = normalizeDigits(document.getElementById("birthDate").value).trim();
    const martyrdomDate = normalizeDigits(document.getElementById("martyrdomDate").value).trim();
    const martyrdomPlace = martyrdomPlaceInput.value.trim();
    const cause = causeSelect.value.trim();
    const isDetained = cause === "تحت التعذيب في المعتقل";
    const detentionDate = isDetained && detentionDateInput ? normalizeDigits(detentionDateInput.value).trim() : "";
    const battle = isDetained ? "" : (battleInputEl ? battleInputEl.value.trim() : "");
    const verificationSource = document.getElementById("verificationSource").value.trim();
    const story = document.getElementById("story").value.trim();

    const submitterName = document.getElementById("submitterName").value.trim();
    const submitterRelation = document.getElementById("submitterRelation").value.trim();
    const notifyMethod = addNotifyMethodSelect ? addNotifyMethodSelect.value : "none";
    const submitterContact = notifyMethod === "telegram" ? "" : submitterContactInput.value.trim();

    if (!fullName || !martyrdomDate || !martyrdomPlace) {
      submitFeedback.textContent = "يرجى تعبئة الحقول المطلوبة: الاسم الثلاثي، تاريخ الاستشهاد، ومكان الاستشهاد.";
      submitFeedback.className = "feedback error";
      return;
    }

    if (category === "guest" && !originTown) {
      submitFeedback.textContent = "يرجى كتابة المدينة أو البلدة الأصلية للشهيد.";
      submitFeedback.className = "feedback error";
      return;
    }

    if (notifyMethod === "whatsapp" && !submitterContact) {
      submitFeedback.textContent = "يرجى كتابة رقم الواتساب لاستلام إشعار اعتماد الطلب.";
      submitFeedback.className = "feedback error";
      return;
    }

    if (TURNSTILE_SITE_KEY && !addTurnstileToken) {
      submitFeedback.textContent = "يرجى إتمام التحقق الأمني قبل الإرسال.";
      submitFeedback.className = "feedback error";
      return;
    }

    isSubmitting = true;
    submitMartyrBtn.disabled = true;
    submitMartyrBtn.textContent = "جاري الإرسال وحفظ البيانات...";

    try {
      const meta = {
        category,
        gender,
        humanitarianRole,
        originTown: category === "guest" ? originTown : "الرحيبة",
        fullName,
        nickname,
        birthDate,
        detentionDate,
        martyrdomDate,
        martyrdomPlace,
        battle,
        cause,
        verificationSource,
        story,
        submitterName,
        submitterRelation,
        notifyMethod,
        submitterContact
      };

      const pkgResult = await sendSubmitPackage({
        type: "new_martyr",
        turnstileToken: addTurnstileToken,
        meta,
        fullDataUrl: compressedFullDataUrl || "",
        thumbDataUrl: compressedThumbDataUrl || ""
      });

      submitFeedback.textContent = "تم استلام الطلب بنجاح وسيظهر في الأرشيف بعد مراجعة الإدارة واعتماده.";
      submitFeedback.className = "feedback success";
      if (notifyMethod === "telegram" && pkgResult.recordId) {
        showTelegramPrompt(addTelegramPrompt, addTelegramLinkBtn, "new_martyr", pkgResult.recordId);
      }
      submitMartyrForm.reset();
      clearSelectedPhoto();
      clearDuplicateWarning();
      syncCategoryFieldVisibility();
      syncCauseFieldBehavior();
      syncNotifyFields({
        method: "none",
        contactGroup: addContactGroup,
        contactLabel: addContactLabel,
        contactInput: submitterContactInput,
        tgOptBox: addTelegramOptBox
      });
      resetTurnstileWidget("add");
    } catch (err) {
      submitFeedback.textContent = "حدث خطأ أثناء إرسال الطلب: " + (err.message || "");
      submitFeedback.className = "feedback error";
      resetTurnstileWidget("add");
    } finally {
      isSubmitting = false;
      submitMartyrBtn.disabled = false;
      submitMartyrBtn.textContent = "إرسال للمراجعة";
    }
  });

  correctionForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (isSubmittingCorrection || !correctionTargetItem) return;

    correctionFeedback.textContent = "";
    correctionFeedback.className = "feedback";
    hideTelegramPrompt(corrTelegramPrompt, corrTelegramLinkBtn);

    const correctionType = correctionTypeSelect.value.trim();
    const details = correctionDetailsTextarea.value.trim();
    const submitterName = document.getElementById("corrSubmitterName").value.trim();
    const submitterRelation = document.getElementById("corrSubmitterRelation").value.trim();
    const notifyMethod = corrNotifyMethodSelect ? corrNotifyMethodSelect.value : "none";
    const submitterContact = notifyMethod === "telegram" ? "" : corrSubmitterContactInput.value.trim();

    if (!details) {
      correctionFeedback.textContent = "يرجى كتابة تفاصيل التصحيح أو الإضافة المطلوبة.";
      correctionFeedback.className = "feedback error";
      return;
    }

    if (notifyMethod === "whatsapp" && !submitterContact) {
      correctionFeedback.textContent = "يرجى كتابة رقم الواتساب لاستلام إشعار معالجة الطلب.";
      correctionFeedback.className = "feedback error";
      return;
    }

    if (TURNSTILE_SITE_KEY && !corrTurnstileToken) {
      correctionFeedback.textContent = "يرجى إتمام التحقق الأمني قبل الإرسال.";
      correctionFeedback.className = "feedback error";
      return;
    }

    isSubmittingCorrection = true;
    submitCorrectionBtn.disabled = true;
    submitCorrectionBtn.textContent = "جاري الإرسال...";

    try {
      const meta = {
        martyrId: correctionTargetItem.id,
        martyrName: correctionTargetItem.fullName || "",
        correctionType,
        details,
        submitterName,
        submitterRelation,
        notifyMethod,
        submitterContact
      };

      const pkgResult = await sendSubmitPackage({
        type: "correction",
        turnstileToken: corrTurnstileToken,
        meta,
        fullDataUrl: corrFullDataUrl || "",
        thumbDataUrl: corrThumbDataUrl || ""
      });

      correctionFeedback.textContent = "تم استلام طلب التصحيح بنجاح، وستقوم الإدارة بمراجعته قريباً.";
      correctionFeedback.className = "feedback success";
      if (notifyMethod === "telegram" && pkgResult.recordId) {
        showTelegramPrompt(corrTelegramPrompt, corrTelegramLinkBtn, "correction", pkgResult.recordId);
      }
      correctionForm.reset();
      clearCorrPhoto();
      syncNotifyFields({
        method: "none",
        contactGroup: corrContactGroup,
        contactLabel: corrContactLabel,
        contactInput: corrSubmitterContactInput
      });
      resetTurnstileWidget("corr");
    } catch (err) {
      correctionFeedback.textContent = "تعذر إرسال الطلب: " + (err.message || "");
      correctionFeedback.className = "feedback error";
      resetTurnstileWidget("corr");
    } finally {
      isSubmittingCorrection = false;
      submitCorrectionBtn.disabled = false;
      submitCorrectionBtn.textContent = "إرسال التصحيح للمراجعة";
    }
  });

  tributeForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (isSubmittingTribute || !tributeTargetItem) return;

    tributeFeedback.textContent = "";
    tributeFeedback.className = "feedback";
    hideTelegramPrompt(tributeTelegramPrompt, tributeTelegramLinkBtn);

    const authorName = document.getElementById("tributeAuthorName").value.trim();
    const authorRelation = document.getElementById("tributeAuthorRelation").value.trim();
    const message = document.getElementById("tributeMessage").value.trim();
    const notifyMethod = tributeNotifyMethodSelect ? tributeNotifyMethodSelect.value : "none";
    const submitterContact = notifyMethod === "telegram" ? "" : tributeSubmitterContactInput.value.trim();

    if (!authorName || message.length < 5) {
      tributeFeedback.textContent = "يرجى كتابة الاسم ونص الكلمة أو الذكرى (5 أحرف على الأقل).";
      tributeFeedback.className = "feedback error";
      return;
    }

    if (notifyMethod === "whatsapp" && !submitterContact) {
      tributeFeedback.textContent = "يرجى كتابة رقم الواتساب لاستلام إشعار اعتماد الكلمة.";
      tributeFeedback.className = "feedback error";
      return;
    }

    if (TURNSTILE_SITE_KEY && !tributeTurnstileToken) {
      tributeFeedback.textContent = "يرجى إتمام التحقق الأمني قبل الإرسال.";
      tributeFeedback.className = "feedback error";
      return;
    }

    isSubmittingTribute = true;
    submitTributeBtn.disabled = true;
    submitTributeBtn.textContent = "جاري الإرسال...";

    try {
      const meta = {
        martyrId: tributeTargetItem.id,
        martyrName: tributeTargetItem.fullName || "",
        authorName,
        authorRelation,
        message,
        notifyMethod,
        submitterContact
      };

      const pkgResult = await sendSubmitPackage({
        type: "tribute",
        turnstileToken: tributeTurnstileToken,
        meta
      });

      tributeFeedback.textContent = "تم استلام كلمتك بنجاح، وستظهر في صفحة الشهيد بعد مراجعة الإدارة واعتمادها.";
      tributeFeedback.className = "feedback success";
      if (notifyMethod === "telegram" && pkgResult.recordId) {
        showTelegramPrompt(tributeTelegramPrompt, tributeTelegramLinkBtn, "tribute", pkgResult.recordId);
      }
      tributeForm.reset();
      syncNotifyFields({
        method: "none",
        contactGroup: tributeContactGroup,
        contactLabel: tributeContactLabel,
        contactInput: tributeSubmitterContactInput
      });
      resetTurnstileWidget("tribute");
    } catch (err) {
      tributeFeedback.textContent = "تعذر إرسال الذكرى: " + (err.message || "");
      tributeFeedback.className = "feedback error";
      resetTurnstileWidget("tribute");
    } finally {
      isSubmittingTribute = false;
      submitTributeBtn.disabled = false;
      submitTributeBtn.textContent = "إرسال الذكرى للمراجعة";
    }
  });

  return {
    openAddModal,
    closeAddModal,
    openCorrectionModal,
    closeCorrectionModal,
    openTributeModal,
    closeTributeModal,
    isAddOpen: () => addModal.classList.contains("active"),
    isCorrectionOpen: () => correctionModal.classList.contains("active"),
    isTributeOpen: () => tributeModal.classList.contains("active")
  };
}
