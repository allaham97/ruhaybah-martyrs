/* === محرر الإضافة والتعديل وروابط العائلة وحالة التدقيق وفحص الجودة في لوحة الإدارة === */

import {
  escapeHtml,
  getRelationLabel,
  normalizeFamilyLinks,
  findLikelySiblings,
  auditMartyrRecordQuality,
  normalizeDigits,
  normalizeArabic,
  activateFocusTrap,
  compressFileToVariants
} from "/archive-utils.js";

export function initAdminEditor({
  db,
  ref,
  get,
  set,
  push,
  remove,
  martyrsRef,
  getApprovedList,
  buildContactActions,
  notifySubmitterTelegram,
  uploadPhotoPairToR2,
  deleteR2Keys,
  extractPrivateSubmitterFields,
  showToast
}) {
  const directAddBtn = document.getElementById("directAddBtn");
  const editorModal = document.getElementById("editorModal");
  const editorModalTitle = document.getElementById("editorModalTitle");
  const editorRefBanner = document.getElementById("editorRefBanner");
  const editorQualityBox = document.getElementById("editorQualityBox");
  const closeEditorBtn = document.getElementById("closeEditorBtn");
  const cancelEditorBtn = document.getElementById("cancelEditorBtn");
  const editorForm = document.getElementById("editorForm");
  const editorError = document.getElementById("editorError");
  const saveEditorBtn = document.getElementById("saveEditorBtn");
  const saveAndApproveBtn = document.getElementById("saveAndApproveBtn");
  const saveAndResolveCorrBtn = document.getElementById("saveAndResolveCorrBtn");

  const edCategory = document.getElementById("edCategory");
  const edGender = document.getElementById("edGender");
  const edHumanitarianRole = document.getElementById("edHumanitarianRole");
  const edAuditStatus = document.getElementById("edAuditStatus");
  const edOriginGroup = document.getElementById("edOriginGroup");
  const edOriginTown = document.getElementById("edOriginTown");
  const edFullName = document.getElementById("edFullName");
  const edNickname = document.getElementById("edNickname");
  const edBirthDate = document.getElementById("edBirthDate");
  const edMartyrdomDate = document.getElementById("edMartyrdomDate");
  const edDetentionDateGroup = document.getElementById("edDetentionDateGroup");
  const edDetentionDate = document.getElementById("edDetentionDate");
  const edMartyrdomPlaceLabel = document.getElementById("edMartyrdomPlaceLabel");
  const edMartyrdomPlace = document.getElementById("edMartyrdomPlace");
  const edBattleGroup = document.getElementById("edBattleGroup");
  const edBattle = document.getElementById("edBattle");
  const edCause = document.getElementById("edCause");
  const edVerificationSource = document.getElementById("edVerificationSource");
  const edStory = document.getElementById("edStory");
  const edFamilySearchInput = document.getElementById("edFamilySearchInput");
  const edFamilyRelationSelect = document.getElementById("edFamilyRelationSelect");
  const edFamilySearchResults = document.getElementById("edFamilySearchResults");
  const edFamilyLinksList = document.getElementById("edFamilyLinksList");
  const edPhotoInput = document.getElementById("edPhotoInput");
  const edPhotoPreviewWrap = document.getElementById("edPhotoPreviewWrap");
  const edPhotoPreviewImg = document.getElementById("edPhotoPreviewImg");
  const edPhotoStatusText = document.getElementById("edPhotoStatusText");
  const edRemovePhotoBtn = document.getElementById("edRemovePhotoBtn");

  let editorMode = "create";
  let editingRecord = null;
  let editingCorrection = null;
  let editorFamilyLinks = [];
  let editorNewThumbDataUrl = "";
  let editorNewFullDataUrl = "";
  let editorAdoptedR2Photo = null;
  let editorAdoptedInlinePhoto = null;
  let editorPhotoState = "unchanged";
  let releaseEditorTrap = null;

  function renderQualityWarnings() {
    if (!editorQualityBox) return;
    const draft = {
      category: edCategory.value,
      originTown: edOriginTown.value,
      fullName: edFullName.value,
      nickname: edNickname.value,
      birthDate: edBirthDate.value,
      martyrdomDate: edMartyrdomDate.value,
      martyrdomPlace: edMartyrdomPlace.value,
      cause: edCause.value
    };
    const warnings = auditMartyrRecordQuality(draft);
    if (!warnings.length) {
      editorQualityBox.classList.remove("visible");
      editorQualityBox.innerHTML = "";
      return;
    }
    editorQualityBox.innerHTML = `
      <strong>تنبيهات فحص الجودة والتنسيق (${warnings.length}):</strong>
      <ul>${warnings.map((w) => `<li>${escapeHtml(w)}</li>`).join("")}</ul>
    `;
    editorQualityBox.classList.add("visible");
  }

  [edCategory, edOriginTown, edFullName, edNickname, edBirthDate, edMartyrdomDate, edMartyrdomPlace, edCause].forEach(
    (el) => {
      if (!el) return;
      el.addEventListener("input", renderQualityWarnings);
      el.addEventListener("change", renderQualityWarnings);
    }
  );

  function ensureSuggestedSiblingsContainer() {
    if (!edFamilyLinksList) return null;
    let box = document.getElementById("edSuggestedSiblingsBox");
    if (!box) {
      box = document.createElement("div");
      box.id = "edSuggestedSiblingsBox";
      edFamilyLinksList.insertAdjacentElement("afterend", box);
    }
    return box;
  }

  function renderSuggestedSiblingsInEditor() {
    const box = ensureSuggestedSiblingsContainer();
    if (!box) return;

    if (!editingRecord || !editingRecord.id) {
      box.innerHTML = "";
      box.style.display = "none";
      return;
    }

    const approvedList = getApprovedList() || [];
    const alreadyIds = new Set(editorFamilyLinks.map((l) => l.martyrId));
    const candidates = findLikelySiblings(editingRecord, approvedList).filter(
      (s) => !alreadyIds.has(s.martyr.id)
    );

    if (!candidates.length) {
      box.innerHTML = "";
      box.style.display = "none";
      return;
    }

    box.style.display = "flex";
    box.style.flexDirection = "column";
    box.style.gap = "6px";
    box.style.marginTop = "10px";

    box.innerHTML = `
      <div style="font-size:0.82rem; font-weight:700; color:#e4c173;">اقتراحات ذكية لأخوة محتملين (بناءً على النسب):</div>
      ${candidates
        .map(
          (c) => `
            <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; background:var(--bg-card); border:1px solid rgba(200,157,66,0.35); border-radius:8px; padding:6px 10px;">
              <div style="font-size:0.84rem;">
                <strong>${escapeHtml(c.martyr.fullName)}</strong>
                <span style="display:block; font-size:0.75rem; color:var(--text-muted);">${escapeHtml(c.reason)}</span>
              </div>
              <button type="button" class="btn btn-sm" data-quick-sibling="${escapeHtml(c.martyr.id)}">+ اعتماد كشقيق</button>
            </div>
          `
        )
        .join("")}
    `;

    box.querySelectorAll("[data-quick-sibling]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const sibId = btn.dataset.quickSibling;
        if (!editorFamilyLinks.some((l) => l.martyrId === sibId)) {
          editorFamilyLinks.push({ martyrId: sibId, relation: "brother" });
        }
        renderEditorFamilyLinks();
        renderSuggestedSiblingsInEditor();
      });
    });
  }

  function renderEditorFamilyLinks() {
    if (!edFamilyLinksList) return;
    if (!editorFamilyLinks.length) {
      edFamilyLinksList.innerHTML = '<span style="font-size:0.8rem; color:var(--text-muted);">لا توجد روابط عائلية مضافة لهذا السجل بعد.</span>';
      renderSuggestedSiblingsInEditor();
      return;
    }

    const approvedList = getApprovedList() || [];
    const byId = new Map(approvedList.map((m) => [m.id, m]));
    edFamilyLinksList.innerHTML = editorFamilyLinks
      .map((lnk) => {
        const target = byId.get(lnk.martyrId);
        const name = target ? target.fullName : lnk.martyrId;
        const rel = getRelationLabel(lnk.relation, target?.gender);
        return `
          <span class="badge-tag badge-native" style="display:inline-flex; align-items:center; gap:6px; padding:4px 10px;">
            <span>${escapeHtml(rel)}: <strong>${escapeHtml(name)}</strong></span>
            <button type="button" data-rm-family="${escapeHtml(lnk.martyrId)}" style="background:none; border:none; color:inherit; font-weight:700; cursor:pointer; padding:0 2px;" title="إزالة الرابط">&times;</button>
          </span>
        `;
      })
      .join("");

    edFamilyLinksList.querySelectorAll("[data-rm-family]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const targetId = btn.dataset.rmFamily;
        editorFamilyLinks = editorFamilyLinks.filter((l) => l.martyrId !== targetId);
        renderEditorFamilyLinks();
        renderFamilySearchDropdown();
      });
    });

    renderSuggestedSiblingsInEditor();
  }

  function renderFamilySearchDropdown() {
    if (!edFamilySearchInput || !edFamilySearchResults) return;
    const qNorm = normalizeArabic(edFamilySearchInput.value);
    if (!qNorm || qNorm.length < 2) {
      edFamilySearchResults.innerHTML = "";
      return;
    }

    const approvedList = getApprovedList() || [];
    const currentId = editingRecord ? editingRecord.id : "";
    const alreadyIds = new Set(editorFamilyLinks.map((l) => l.martyrId));

    const matches = approvedList
      .filter((m) => {
        if (!m || !m.id || m.id === currentId || alreadyIds.has(m.id)) return false;
        const hay = normalizeArabic(`${m.fullName || ""} ${m.nickname || ""} ${m.martyrdomDate || ""}`);
        return hay.includes(qNorm);
      })
      .slice(0, 5);

    if (!matches.length) {
      edFamilySearchResults.innerHTML = '<div style="font-size:0.8rem; color:var(--text-muted);">لا توجد نتائج مطابقة في الشهداء المعتمدين.</div>';
      return;
    }

    edFamilySearchResults.innerHTML = matches
      .map(
        (m) => `
          <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; background:var(--bg-card); border:1px solid var(--border); border-radius:8px; padding:6px 10px;">
            <span style="font-size:0.85rem; font-weight:600;">${escapeHtml(m.fullName)} ${m.martyrdomDate ? `(${escapeHtml(m.martyrdomDate)})` : ""}</span>
            <button type="button" class="btn btn-sm" data-add-family="${escapeHtml(m.id)}">+ ربط</button>
          </div>
        `
      )
      .join("");

    edFamilySearchResults.querySelectorAll("[data-add-family]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const pickedId = btn.dataset.addFamily;
        const relation = edFamilyRelationSelect ? edFamilyRelationSelect.value : "relative";
        if (!editorFamilyLinks.some((l) => l.martyrId === pickedId)) {
          editorFamilyLinks.push({ martyrId: pickedId, relation });
        }
        edFamilySearchInput.value = "";
        edFamilySearchResults.innerHTML = "";
        renderEditorFamilyLinks();
      });
    });
  }

  if (edFamilySearchInput) {
    edFamilySearchInput.addEventListener("input", renderFamilySearchDropdown);
  }

  function syncEditorOriginVisibility() {
    const isGuest = edCategory.value === "guest";
    edOriginGroup.style.display = isGuest ? "flex" : "none";
    edOriginTown.required = false;
  }

  function syncAdminCauseBehavior() {
    const isDetained = edCause.value === "تحت التعذيب في المعتقل";
    if (edDetentionDateGroup) {
      edDetentionDateGroup.style.display = isDetained ? "flex" : "none";
    }
    if (isDetained) {
      edMartyrdomPlaceLabel.textContent = "السجن أو الفرع الأمني";
      edMartyrdomPlace.placeholder = "اختر أو اكتب اسم السجن أو الفرع (مثل: صيدنايا، فرع 215...)";
      edMartyrdomPlace.setAttribute("list", "adminDetentionPlacesList");
      edBattleGroup.style.display = edBattle.value.trim() ? "flex" : "none";
    } else {
      edMartyrdomPlaceLabel.textContent = "مكان الاستشهاد";
      edMartyrdomPlace.placeholder = "مثال: الرحيبة، القلمون الشرقي...";
      edMartyrdomPlace.removeAttribute("list");
      edBattleGroup.style.display = "flex";
    }
  }

  edCategory.addEventListener("change", syncEditorOriginVisibility);
  edCause.addEventListener("change", () => {
    if (edCause.value === "تحت التعذيب في المعتقل" && !editingRecord) {
      edBattle.value = "";
    }
    syncAdminCauseBehavior();
  });

  function renderEditorPhotoPreview(src, label = "الصورة المعتمدة لهذا السجل") {
    if (src) {
      edPhotoPreviewImg.src = src;
      edPhotoStatusText.textContent = label;
      edPhotoPreviewWrap.classList.add("visible");
    } else {
      edPhotoPreviewImg.src = "";
      edPhotoPreviewWrap.classList.remove("visible");
    }
  }

  edRemovePhotoBtn.addEventListener("click", () => {
    editorNewThumbDataUrl = "";
    editorNewFullDataUrl = "";
    editorAdoptedR2Photo = null;
    editorAdoptedInlinePhoto = null;
    editorPhotoState = "removed";
    edPhotoInput.value = "";
    renderEditorPhotoPreview("");
  });

  edPhotoInput.addEventListener("change", async () => {
    const file = edPhotoInput.files && edPhotoInput.files[0];
    if (!file) return;
    editorError.textContent = "";
    try {
      const variants = await compressFileToVariants(file);
      editorNewThumbDataUrl = variants.thumb;
      editorNewFullDataUrl = variants.full;
      editorAdoptedR2Photo = null;
      editorAdoptedInlinePhoto = null;
      editorPhotoState = "new_upload";
      renderEditorPhotoPreview(editorNewThumbDataUrl, "صورة جديدة جاهزة للحفظ");
    } catch {
      editorError.textContent = "تعذرت معالجة الصورة، يرجى تجربة صورة أخرى.";
    }
  });

  function ensureSelectOption(selectEl, value, fallback) {
    if (!value) {
      selectEl.value = fallback;
      return;
    }
    const exists = Array.from(selectEl.options).some((opt) => opt.value === value);
    if (!exists) {
      const opt = document.createElement("option");
      opt.value = value;
      opt.textContent = value;
      selectEl.appendChild(opt);
    }
    selectEl.value = value;
  }

  function openEditor(mode, record = null, correctionNote = null) {
    editorMode = mode;
    editingRecord = record;
    editingCorrection = correctionNote || null;
    editorError.textContent = "";
    editorForm.reset();
    edPhotoInput.value = "";
    editorNewThumbDataUrl = "";
    editorNewFullDataUrl = "";
    editorAdoptedR2Photo = null;
    editorAdoptedInlinePhoto = null;
    editorPhotoState = "unchanged";
    editorFamilyLinks = record ? normalizeFamilyLinks(record.familyLinks) : [];
    if (edFamilySearchInput) edFamilySearchInput.value = "";
    if (edFamilySearchResults) edFamilySearchResults.innerHTML = "";
    renderEditorFamilyLinks();

    if (correctionNote) {
      const contactParts = [
        correctionNote.submitterName ? `المرسل: ${correctionNote.submitterName}` : "",
        correctionNote.submitterRelation ? `الصفة: ${correctionNote.submitterRelation}` : "",
        correctionNote.submitterContact ? `التواصل: ${correctionNote.submitterContact}` : "",
        correctionNote.notifyMethod === "telegram" ? "الإشعار: بوت تيليجرام تلقائي" : ""
      ].filter(Boolean);

      const bannerLines = [
        `ملاحظة طلب التصحيح (${correctionNote.correctionType || "تصحيح"}):`,
        correctionNote.details || "",
        contactParts.length ? `\n${contactParts.join(" | ")}` : ""
      ].filter(Boolean).join("\n");

      const contactActions = buildContactActions(correctionNote.submitterContact, {
        type: "correction",
        name: (record && record.fullName) || correctionNote.martyrName || "",
        targetId: (record && record.id) || correctionNote.martyrId || ""
      });
      const actionsHtml = contactActions.length
        ? `<div class="editor-ref-actions">${contactActions
            .map((a) => `<a class="btn ${escapeHtml(a.cls)} btn-sm" href="${escapeHtml(a.href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(a.label)}</a>`)
            .join("")}</div>`
        : "";

      editorRefBanner.innerHTML = `<div class="editor-ref-text">${escapeHtml(bannerLines)}</div>${actionsHtml}`;
      editorRefBanner.classList.add("visible");
    } else {
      editorRefBanner.classList.remove("visible");
      editorRefBanner.innerHTML = "";
    }

    if (mode === "create") {
      editorModalTitle.textContent = "إضافة شهيد جديد مباشرة للأرشيف";
      saveEditorBtn.textContent = "نشر في الأرشيف";
      saveAndApproveBtn.style.display = "none";
      saveAndResolveCorrBtn.style.display = "none";
      edCategory.value = "native";
      edGender.value = "male";
      if (edHumanitarianRole) edHumanitarianRole.value = "";
      if (edAuditStatus) edAuditStatus.value = "";
      if (edDetentionDate) edDetentionDate.value = "";
      edVerificationSource.value = "موثق إدارياً";
      renderEditorPhotoPreview("");
    } else {
      editorModalTitle.textContent =
        mode === "edit_pending" ? "مراجعة وتعديل طلب معلق" : "تعديل بيانات شهيد معتمد";
      saveEditorBtn.textContent = "حفظ التعديلات";
      saveAndApproveBtn.style.display = mode === "edit_pending" ? "inline-flex" : "none";
      saveAndResolveCorrBtn.style.display = (mode === "edit_approved" && correctionNote) ? "inline-flex" : "none";

      edCategory.value = record.category === "guest" ? "guest" : "native";
      edGender.value = record.gender === "female" ? "female" : "male";
      if (edHumanitarianRole) edHumanitarianRole.value = record.humanitarianRole || "";
      if (edAuditStatus) edAuditStatus.value = record.auditStatus || "";
      edOriginTown.value = record.category === "guest" ? record.originTown || "" : "";
      edFullName.value = record.fullName || "";
      edNickname.value = record.nickname || "";
      edBirthDate.value = record.birthDate || "";
      edMartyrdomDate.value = record.martyrdomDate || "";
      if (edDetentionDate) edDetentionDate.value = record.detentionDate || "";
      edMartyrdomPlace.value = record.martyrdomPlace || "";
      edBattle.value = record.battle || "";
      ensureSelectOption(edCause, record.cause, "اشتباك في معركة");
      ensureSelectOption(edVerificationSource, record.verificationSource, "توثيق مجتمعي");
      edStory.value = record.story || "";

      if (correctionNote && correctionNote.photoUrl) {
        editorAdoptedR2Photo = {
          photoUrl: correctionNote.photoUrl,
          thumbUrl: correctionNote.thumbUrl || correctionNote.photoUrl,
          photoKey: correctionNote.photoKey || "",
          thumbKey: correctionNote.thumbKey || ""
        };
        editorPhotoState = "adopted_r2";
        renderEditorPhotoPreview(
          editorAdoptedR2Photo.thumbUrl,
          "تم إرفاق الصورة المقترحة من طلب التصحيح (اضغط حفظ لاعتمادها)"
        );
      } else if (correctionNote && (correctionNote.thumb || correctionNote.hasPhoto)) {
        editorAdoptedInlinePhoto = {
          corrId: correctionNote.id,
          thumb: correctionNote.thumb || "",
          full: ""
        };
        editorPhotoState = "adopted_inline";
        renderEditorPhotoPreview(
          correctionNote.thumb || "",
          "تم إرفاق الصورة المقترحة من طلب التصحيح (اضغط حفظ لاعتمادها)"
        );
        get(ref(db, `pending_photos/corr_${correctionNote.id}`))
          .then((snap) => {
            const fullVal = snap.val();
            if (
              typeof fullVal === "string" &&
              fullVal &&
              editorAdoptedInlinePhoto &&
              editorAdoptedInlinePhoto.corrId === correctionNote.id
            ) {
              editorAdoptedInlinePhoto.full = fullVal;
              if (!editorAdoptedInlinePhoto.thumb) {
                editorAdoptedInlinePhoto.thumb = fullVal;
                renderEditorPhotoPreview(
                  fullVal,
                  "تم إرفاق الصورة المقترحة من طلب التصحيح (اضغط حفظ لاعتمادها)"
                );
              }
            }
          })
          .catch(() => {});
      } else {
        const existingPreview = record.thumbUrl || record.photoUrl || record.thumb || record.photo || "";
        const label = record.photoUrl
          ? "صورة محفوظة في Cloudflare R2"
          : existingPreview
            ? "صورة محفوظة سابقاً في قاعدة البيانات"
            : "";
        renderEditorPhotoPreview(existingPreview, label);
      }
    }

    syncEditorOriginVisibility();
    syncAdminCauseBehavior();
    renderQualityWarnings();
    editorModal.classList.add("active");
    document.body.style.overflow = "hidden";
    if (releaseEditorTrap) releaseEditorTrap();
    releaseEditorTrap = activateFocusTrap(editorModal);
  }

  function closeEditor() {
    editorModal.classList.remove("active");
    if (releaseEditorTrap) { releaseEditorTrap(); releaseEditorTrap = null; }
    document.body.style.overflow = "";
    editingRecord = null;
    editingCorrection = null;
    editorFamilyLinks = [];
    editorAdoptedR2Photo = null;
    editorAdoptedInlinePhoto = null;
    editorError.textContent = "";
    if (editorQualityBox) {
      editorQualityBox.classList.remove("visible");
      editorQualityBox.innerHTML = "";
    }
  }

  function collectEditorPayload() {
    const fullName = edFullName.value.trim();
    if (!fullName) {
      editorError.textContent = "يرجى كتابة الاسم الثلاثي للشهيد قبل الحفظ.";
      edFullName.focus();
      return null;
    }

    const category = edCategory.value === "guest" ? "guest" : "native";
    const gender = edGender.value === "female" ? "female" : "male";
    const humanitarianRole = edHumanitarianRole ? edHumanitarianRole.value : "";
    const auditStatus = edAuditStatus ? edAuditStatus.value : "";
    const originTown = edOriginTown.value.trim();
    const nickname = edNickname.value.trim();
    const birthDate = normalizeDigits(edBirthDate.value).trim();
    const martyrdomDate = normalizeDigits(edMartyrdomDate.value).trim();
    const martyrdomPlace = edMartyrdomPlace.value.trim();
    const cause = edCause.value.trim();
    const isDetained = cause === "تحت التعذيب في المعتقل";
    const detentionDate = isDetained && edDetentionDate ? normalizeDigits(edDetentionDate.value).trim() : "";
    const battle = (isDetained && edBattleGroup.style.display === "none")
      ? ""
      : edBattle.value.trim();
    const verificationSource = edVerificationSource.value.trim();
    const story = edStory.value.trim();
    const cleanFamilyLinks = normalizeFamilyLinks(editorFamilyLinks);

    return {
      category,
      gender,
      humanitarianRole,
      auditStatus,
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
      familyLinks: cleanFamilyLinks.length ? cleanFamilyLinks : null
    };
  }

  async function persistEditorData(forceApprove = false, resolveCorrectionAfterSave = false) {
    editorError.textContent = "";
    const basePayload = collectEditorPayload();
    if (!basePayload) return;

    saveEditorBtn.disabled = true;
    saveAndApproveBtn.disabled = true;
    saveAndResolveCorrBtn.disabled = true;

    try {
      const now = Date.now();
      let photoFields = {
        photoUrl: "",
        thumbUrl: "",
        photoKey: "",
        thumbKey: "",
        thumb: "",
        hasPhoto: false
      };
      let keysToDeleteAfterSave = [];

      if (editorPhotoState === "new_upload" && editorNewFullDataUrl) {
        const scope = editorMode === "edit_pending" && !forceApprove ? "pending" : "martyrs";
        const uploaded = await uploadPhotoPairToR2(scope, editorNewFullDataUrl, editorNewThumbDataUrl);
        if (uploaded.photoUrl) {
          photoFields = {
            photoUrl: uploaded.photoUrl,
            thumbUrl: uploaded.thumbUrl,
            photoKey: uploaded.photoKey,
            thumbKey: uploaded.thumbKey,
            thumb: "",
            hasPhoto: true
          };
          if (editingRecord) {
            keysToDeleteAfterSave = [editingRecord.photoKey, editingRecord.thumbKey].filter(Boolean);
          }
        } else {
          photoFields = {
            photoUrl: "",
            thumbUrl: "",
            photoKey: "",
            thumbKey: "",
            thumb: uploaded.inlineThumb || editorNewThumbDataUrl || "",
            hasPhoto: true
          };
        }
      } else if (editorPhotoState === "adopted_r2" && editorAdoptedR2Photo) {
        photoFields = {
          photoUrl: editorAdoptedR2Photo.photoUrl,
          thumbUrl: editorAdoptedR2Photo.thumbUrl,
          photoKey: editorAdoptedR2Photo.photoKey,
          thumbKey: editorAdoptedR2Photo.thumbKey,
          thumb: "",
          hasPhoto: true
        };
        if (editingRecord) {
          keysToDeleteAfterSave = [editingRecord.photoKey, editingRecord.thumbKey].filter(
            (k) => k && k !== editorAdoptedR2Photo.photoKey && k !== editorAdoptedR2Photo.thumbKey
          );
        }
      } else if (editorPhotoState === "adopted_inline" && editorAdoptedInlinePhoto) {
        let fullInline = editorAdoptedInlinePhoto.full || "";
        if (!fullInline && editorAdoptedInlinePhoto.corrId) {
          try {
            const snap = await get(ref(db, `pending_photos/corr_${editorAdoptedInlinePhoto.corrId}`));
            if (typeof snap.val() === "string") fullInline = snap.val();
          } catch {}
        }
        const thumbInline = editorAdoptedInlinePhoto.thumb || fullInline || "";
        photoFields = {
          photoUrl: "",
          thumbUrl: "",
          photoKey: "",
          thumbKey: "",
          thumb: thumbInline,
          hasPhoto: Boolean(thumbInline || fullInline)
        };
        editorAdoptedInlinePhoto.full = fullInline;
        if (editingRecord) {
          keysToDeleteAfterSave = [editingRecord.photoKey, editingRecord.thumbKey].filter(Boolean);
        }
      } else if (editorPhotoState === "removed") {
        if (editingRecord) {
          keysToDeleteAfterSave = [editingRecord.photoKey, editingRecord.thumbKey].filter(Boolean);
        }
      } else if (editingRecord) {
        photoFields = {
          photoUrl: editingRecord.photoUrl || "",
          thumbUrl: editingRecord.thumbUrl || "",
          photoKey: editingRecord.photoKey || "",
          thumbKey: editingRecord.thumbKey || "",
          thumb: editingRecord.photoUrl ? "" : (editingRecord.thumb || ""),
          hasPhoto: Boolean(editingRecord.photoUrl || editingRecord.hasPhoto || editingRecord.photo)
        };
      }

      if (editorMode === "create") {
        const newRef = push(martyrsRef);
        const createdId = newRef.key;
        await set(newRef, {
          ...basePayload,
          ...photoFields,
          status: "approved",
          createdAt: now,
          approvedAt: now
        });
        if (!photoFields.photoUrl && editorPhotoState === "new_upload" && editorNewFullDataUrl) {
          await set(ref(db, `martyr_photos/${createdId}`), editorNewFullDataUrl);
        }
        showToast("تمت إضافة الشهيد ونشره في الأرشيف بنجاح.");
      } else if (editorMode === "edit_pending" && editingRecord) {
        const id = editingRecord.id;
        const privateInfo = extractPrivateSubmitterFields(editingRecord);

        if (forceApprove) {
          await set(ref(db, `martyrs/${id}`), {
            ...basePayload,
            ...photoFields,
            status: "approved",
            createdAt: editingRecord.createdAt || now,
            approvedAt: now,
            updatedAt: now
          });

          if (privateInfo) {
            await set(ref(db, `martyr_private/${id}`), { ...privateInfo, savedAt: now });
          }

          if (!photoFields.photoUrl && photoFields.hasPhoto) {
            const legacySnap = await get(ref(db, `pending_photos/${id}`));
            if (legacySnap.val()) {
              await set(ref(db, `martyr_photos/${id}`), legacySnap.val());
            }
          } else {
            await remove(ref(db, `martyr_photos/${id}`));
          }

          await remove(ref(db, `pending_martyrs/${id}`));
          await remove(ref(db, `pending_photos/${id}`));

          const tgRes = await notifySubmitterTelegram({
            type: "new_martyr",
            recordId: id,
            martyrId: id,
            martyrName: basePayload.fullName,
            actionType: "approved"
          });
          const contactActions = buildContactActions(editingRecord.submitterContact, {
            type: "new_martyr",
            name: basePayload.fullName,
            targetId: id
          });
          const tgNote = tgRes.sent ? " • تم إرسال إشعار تيليجرام تلقائياً" : "";
          showToast(
            `تم حفظ التعديلات واعتماد السجل ونشره بنجاح${tgNote}.`,
            false,
            contactActions
          );
        } else {
          await set(ref(db, `pending_martyrs/${id}`), {
            ...basePayload,
            ...(privateInfo || {}),
            ...photoFields,
            status: "pending",
            createdAt: editingRecord.createdAt || now,
            updatedAt: now
          });
          if (photoFields.photoUrl || editorPhotoState === "removed") {
            await remove(ref(db, `pending_photos/${id}`));
          }
          showToast("تم تحديث بيانات الطلب المعلق بنجاح.");
        }
      } else if (editorMode === "edit_approved" && editingRecord) {
        const id = editingRecord.id;
        const corr = editingCorrection;

        await set(ref(db, `martyrs/${id}`), {
          ...basePayload,
          ...photoFields,
          status: "approved",
          createdAt: editingRecord.createdAt || now,
          approvedAt: editingRecord.approvedAt || now,
          updatedAt: now
        });

        if (photoFields.photoUrl || editorPhotoState === "removed") {
          await remove(ref(db, `martyr_photos/${id}`));
        } else if (editorPhotoState === "new_upload" && editorNewFullDataUrl) {
          await set(ref(db, `martyr_photos/${id}`), editorNewFullDataUrl);
        } else if (editorPhotoState === "adopted_inline" && editorAdoptedInlinePhoto && editorAdoptedInlinePhoto.full) {
          await set(ref(db, `martyr_photos/${id}`), editorAdoptedInlinePhoto.full);
        }

        if (resolveCorrectionAfterSave && corr) {
          await remove(ref(db, `correction_requests/${corr.id}`));
          await remove(ref(db, `pending_photos/corr_${corr.id}`));
          const tgRes = await notifySubmitterTelegram({
            type: "correction",
            recordId: corr.id,
            martyrId: id,
            martyrName: basePayload.fullName || corr.martyrName || "",
            actionType: "resolved"
          });
          const contactActions = buildContactActions(corr.submitterContact, {
            type: "correction",
            name: basePayload.fullName || corr.martyrName || "",
            targetId: id
          });
          const tgNote = tgRes.sent ? " • تم إرسال إشعار تيليجرام تلقائياً" : "";
          showToast(
            `تم حفظ التعديلات وإغلاق طلب التصحيح بنجاح${tgNote}.`,
            false,
            contactActions
          );
        } else if (corr) {
          const contactActions = buildContactActions(corr.submitterContact, {
            type: "correction",
            name: basePayload.fullName || corr.martyrName || "",
            targetId: id
          });
          showToast("تم تحديث بيانات الشهيد بنجاح.", false, contactActions);
        } else {
          showToast("تم تحديث بيانات الشهيد بنجاح.");
        }
      }

      if (keysToDeleteAfterSave.length > 0) {
        await deleteR2Keys(keysToDeleteAfterSave);
      }

      closeEditor();
    } catch (err) {
      editorError.textContent = "حدث خطأ أثناء الحفظ: " + (err.message || "");
    } finally {
      saveEditorBtn.disabled = false;
      saveAndApproveBtn.disabled = false;
      saveAndResolveCorrBtn.disabled = false;
    }
  }

  editorForm.addEventListener("submit", (e) => {
    e.preventDefault();
    persistEditorData(false, false);
  });

  saveAndApproveBtn.addEventListener("click", () => {
    persistEditorData(true, false);
  });

  saveAndResolveCorrBtn.addEventListener("click", () => {
    persistEditorData(false, true);
  });

  directAddBtn.addEventListener("click", () => openEditor("create"));
  closeEditorBtn.addEventListener("click", closeEditor);
  cancelEditorBtn.addEventListener("click", closeEditor);
  editorModal.addEventListener("click", (e) => {
    if (e.target === editorModal) closeEditor();
  });

  return {
    openEditor,
    closeEditor,
    isEditorOpen: () => editorModal.classList.contains("active"),
    renderEditorFamilyLinks
  };
}
