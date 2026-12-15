import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getDatabase,
  ref,
  onValue,
  get,
  set,
  push,
  remove,
  update
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import { initStatsInfographic } from "/admin-infographic.js";
import { canonicalBattleKey, initBattlesManager } from "/admin-battles.js";
import {
  escapeHtml,
  getHumanitarianRoleLabel,
  isDetentionVictim,
  getRelationLabel,
  normalizeFamilyLinks,
  findLikelySiblings,
  normalizeDigits,
  normalizeArabic,
  extractYear,
  debounce,
  activateFocusTrap,
  compressFileToVariants
} from "/archive-utils.js";

const loginError = document.getElementById("loginError");

if (!window.FIREBASE_CONFIG || !window.FIREBASE_CONFIG.databaseURL) {
  loginError.textContent = "تعذر قراءة إعدادات Firebase من ملف firebase-config.js، يرجى التحقق من الملف.";
  throw new Error("Missing window.FIREBASE_CONFIG");
}

const app = initializeApp(window.FIREBASE_CONFIG);
const auth = getAuth(app);
const db = getDatabase(app);

const pendingRef = ref(db, "pending_martyrs");
const martyrsRef = ref(db, "martyrs");
const correctionsRef = ref(db, "correction_requests");
const pendingTributesRef = ref(db, "pending_tributes");
const martyrTributesRef = ref(db, "martyr_tributes");

const loginSection = document.getElementById("loginSection");
const dashboardSection = document.getElementById("dashboardSection");
const loginForm = document.getElementById("loginForm");
const loginSubmitBtn = document.getElementById("loginSubmitBtn");
const logoutBtn = document.getElementById("logoutBtn");

const pendingTabBtn = document.getElementById("pendingTabBtn");
const correctionsTabBtn = document.getElementById("correctionsTabBtn");
const tributesTabBtn = document.getElementById("tributesTabBtn");
const approvedTabBtn = document.getElementById("approvedTabBtn");

const pendingCount = document.getElementById("pendingCount");
const correctionsCount = document.getElementById("correctionsCount");
const tributesCount = document.getElementById("tributesCount");
const approvedCount = document.getElementById("approvedCount");

const statPending = document.getElementById("statPending");
const statCorrections = document.getElementById("statCorrections");
const statPendingTributes = document.getElementById("statPendingTributes");
const statApproved = document.getElementById("statApproved");
const statNative = document.getElementById("statNative");
const statGuest = document.getElementById("statGuest");

const tributesSubtabsBar = document.getElementById("tributesSubtabsBar");
const subPendingTributesBtn = document.getElementById("subPendingTributesBtn");
const subApprovedTributesBtn = document.getElementById("subApprovedTributesBtn");
const subPendingTributesCount = document.getElementById("subPendingTributesCount");
const subApprovedTributesCount = document.getElementById("subApprovedTributesCount");

const adminSearchInput = document.getElementById("adminSearchInput");
const adminCategoryFilter = document.getElementById("adminCategoryFilter");
const recordsContainer = document.getElementById("recordsContainer");
const statusToast = document.getElementById("statusToast");

const directAddBtn = document.getElementById("directAddBtn");
const exportJsonBtn = document.getElementById("exportJsonBtn");
const importJsonBtn = document.getElementById("importJsonBtn");
const importJsonInput = document.getElementById("importJsonInput");
const exportCsvBtn = document.getElementById("exportCsvBtn");

const editorModal = document.getElementById("editorModal");
const editorModalTitle = document.getElementById("editorModalTitle");
const editorRefBanner = document.getElementById("editorRefBanner");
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

let activeTab = "pending";
let tributesSubTab = "pending";
let pendingList = [];
let correctionsList = [];
let pendingTributesList = [];
let approvedTributesList = [];
let approvedList = [];

let unsubPending = null;
let unsubCorrections = null;
let unsubPendingTributes = null;
let unsubApprovedTributes = null;
let unsubApproved = null;

let editorMode = "create";
let editingRecord = null;
let editingCorrection = null;
let editorFamilyLinks = [];
let editorNewThumbDataUrl = "";
let editorNewFullDataUrl = "";
let editorAdoptedR2Photo = null;
let editorAdoptedInlinePhoto = null;
let editorPhotoState = "unchanged";
let toastTimer = null;
let releaseEditorTrap = null;

const SAFE_KEY_ID_REGEX = /^[A-Za-z0-9_-]{1,120}$/;

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function getDateStamp() {
  return new Date().toISOString().slice(0, 10);
}

function showToast(msg, isError = false, actionLinks = null) {
  if (toastTimer) clearTimeout(toastTimer);
  statusToast.className = "status-toast visible" + (isError ? " error" : "");

  const actions = Array.isArray(actionLinks)
    ? actionLinks.filter((a) => a && a.href)
    : (actionLinks && actionLinks.href ? [actionLinks] : []);

  if (actions.length > 0) {
    const btnsHtml = actions
      .map((a) => `<a class="btn ${escapeHtml(a.cls || "btn-wa-notify")} btn-sm" href="${escapeHtml(a.href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(a.label || "تواصل")}</a>`)
      .join("");
    statusToast.innerHTML = `
      <span>${escapeHtml(msg)}</span>
      <div class="toast-actions">${btnsHtml}</div>
    `;
  } else {
    statusToast.textContent = msg;
  }

  toastTimer = setTimeout(() => {
    statusToast.classList.remove("visible");
  }, actions.length > 0 ? 12000 : 5000);
}

const battlesManager = initBattlesManager({
  getApprovedList: () => approvedList,
  db,
  ref,
  update,
  escapeHtml,
  showToast
});

const statsInfographic = initStatsInfographic({
  getApprovedList: () => approvedList,
  canonicalBattleKey,
  extractYear,
  getDateStamp,
  downloadBlob
});

function normalizeWhatsappPhone(rawContact) {
  const raw = normalizeDigits(String(rawContact || ""));
  if (!raw) return "";
  const withoutHandles = raw
    .replace(/(?:https?:\/\/)?(?:t\.me|telegram\.me)\/[A-Za-z0-9_]+/gi, " ")
    .replace(/@[A-Za-z0-9_]+/g, " ");
  const digits = withoutHandles.replace(/[^\d]/g, "");
  if (!digits) return "";
  if (digits.startsWith("00") && digits.length >= 10) return digits.slice(2);
  if (digits.startsWith("963") && digits.length >= 11) return digits;
  if (digits.startsWith("09") && digits.length === 10) return "963" + digits.slice(1);
  if (digits.startsWith("9") && digits.length === 9) return "963" + digits;
  return digits.length >= 8 ? digits : "";
}

function buildTelegramDirectHref(rawContact) {
  const raw = String(rawContact || "").trim();
  if (!raw) return "";
  const urlMatch = raw.match(/(?:https?:\/\/)?(?:t\.me|telegram\.me)\/([A-Za-z0-9_]{4,32})/i);
  if (urlMatch) return `https://t.me/${urlMatch[1]}`;
  const atMatch = raw.match(/@([A-Za-z0-9_]{4,32})/);
  if (atMatch) return `https://t.me/${atMatch[1]}`;
  return "";
}

function buildWhatsappNotifyHref(contact, { type, name, targetId }) {
  const phone = normalizeWhatsappPhone(contact);
  if (!phone) return "";
  const pageUrl = targetId
    ? `${window.location.origin}/?id=${encodeURIComponent(targetId)}`
    : window.location.origin;

  let intro = "تم اعتماد طلب التوثيق ونشره في أرشيف شهداء مدينة الرحيبة";
  if (type === "correction") {
    intro = "تمت معالجة طلب التصحيح / الإضافة في أرشيف شهداء مدينة الرحيبة";
  } else if (type === "tribute") {
    intro = "تم اعتماد كلمتك ونشرها في صفحة الشهيد في أرشيف شهداء مدينة الرحيبة";
  }

  const lines = [
    `السلام عليكم، ${intro}.`,
    name ? `الاسم: ${name}` : "",
    "شكراً لمساهمتك وتعاونك:",
    pageUrl
  ].filter(Boolean);

  return `https://wa.me/${phone}?text=${encodeURIComponent(lines.join("\n"))}`;
}

function buildContactActions(contact, { type, name, targetId }) {
  const actions = [];
  const waHref = buildWhatsappNotifyHref(contact, { type, name, targetId });
  if (waHref) {
    actions.push({ href: waHref, label: "إبلاغ عبر واتساب", cls: "btn-wa-notify" });
  }
  const tgHref = buildTelegramDirectHref(contact);
  if (tgHref) {
    actions.push({ href: tgHref, label: "مراسلة عبر تيليجرام", cls: "btn-tg-notify" });
  }
  return actions;
}

async function getAdminBearerToken() {
  const user = auth.currentUser;
  if (!user) throw new Error("يرجى تسجيل الدخول أولاً.");
  return user.getIdToken();
}

async function notifySubmitterTelegram({ type, recordId, martyrId, martyrName, actionType = "approved" }) {
  if (!recordId) return { ok: false, sent: false };
  try {
    const token = await getAdminBearerToken();
    const res = await fetch("/api/notify-submitter", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${token}`
      },
      body: JSON.stringify({
        type,
        recordId,
        martyrId: martyrId || "",
        martyrName: martyrName || "",
        actionType
      })
    });
    const data = await res.json().catch(() => ({}));
    return {
      ok: Boolean(res.ok && data.ok),
      sent: Boolean(res.ok && data.ok && data.sent),
      reason: data.reason || data.error || ""
    };
  } catch (err) {
    return { ok: false, sent: false, reason: err.message || "network_error" };
  }
}

async function uploadPhotoPairToR2(scope, fullDataUrl, thumbDataUrl) {
  const token = await getAdminBearerToken();
  const res = await fetch("/api/upload-photo", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${token}`
    },
    body: JSON.stringify({ scope, fullDataUrl, thumbDataUrl })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) {
    throw new Error(data.error || "تعذر رفع الصورة إلى Cloudflare R2.");
  }
  return data;
}

async function deleteR2Keys(keys) {
  const clean = (keys || []).filter(Boolean);
  if (clean.length === 0) return;
  try {
    const token = await getAdminBearerToken();
    await fetch("/api/delete-photo", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${token}`
      },
      body: JSON.stringify({ keys: clean })
    });
  } catch {}
}

function findPossibleDuplicate(pendingItem) {
  const pName = normalizeArabic(pendingItem.fullName);
  if (!pName) return null;
  const pParts = pName.split(" ").filter(Boolean);
  const pYear = extractYear(pendingItem.martyrdomDate);

  for (const ap of approvedList) {
    const aName = normalizeArabic(ap.fullName);
    if (!aName) continue;
    if (aName === pName) return ap;

    const aParts = aName.split(" ").filter(Boolean);
    const aYear = extractYear(ap.martyrdomDate);
    if (
      pParts.length >= 2 &&
      aParts.length >= 2 &&
      pParts[0] === aParts[0] &&
      pParts[pParts.length - 1] === aParts[aParts.length - 1] &&
      pYear &&
      aYear &&
      pYear === aYear
    ) {
      return ap;
    }
  }
  return null;
}

/* === إدارة روابط العائلة والاقتراح الذكي للأخوة داخل المحرر === */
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

/* === محرر الإضافة والتعديل === */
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

function extractPrivateSubmitterFields(record) {
  if (!record) return null;
  const submitterName = String(record.submitterName || "").trim();
  const submitterRelation = String(record.submitterRelation || "").trim();
  const submitterContact = String(record.submitterContact || "").trim();
  const notifyMethod = String(record.notifyMethod || "none").trim();
  if (!submitterName && !submitterRelation && !submitterContact && notifyMethod === "none") return null;
  return { submitterName, submitterRelation, submitterContact, notifyMethod };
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

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (battlesManager.isBattlesModalOpen()) battlesManager.closeBattlesManager();
    else if (statsInfographic.isStatsModalOpen()) statsInfographic.closeStatsCardModal();
    else if (editorModal.classList.contains("active")) closeEditor();
  }
});

/* === الإحصائيات والعرض === */
function updateSummaryStats() {
  pendingCount.textContent = pendingList.length;
  correctionsCount.textContent = correctionsList.length;
  tributesCount.textContent = pendingTributesList.length;
  approvedCount.textContent = approvedList.length;

  subPendingTributesCount.textContent = pendingTributesList.length;
  subApprovedTributesCount.textContent = approvedTributesList.length;

  statPending.textContent = pendingList.length;
  statCorrections.textContent = correctionsList.length;
  statPendingTributes.textContent = pendingTributesList.length;
  statApproved.textContent = approvedList.length;

  const guests = approvedList.filter((item) => item.category === "guest").length;
  statGuest.textContent = guests;
  statNative.textContent = approvedList.length - guests;
}

function renderPrivateStrip(item) {
  const methodLabel =
    item.notifyMethod === "telegram"
      ? "إشعار تيليجرام تلقائي"
      : item.notifyMethod === "whatsapp"
        ? "إشعار واتساب"
        : "";
  const parts = [
    methodLabel ? `طريقة الإشعار: <strong>${escapeHtml(methodLabel)}</strong>` : "",
    item.submitterName ? `المرسل: ${escapeHtml(item.submitterName)}` : "",
    item.submitterRelation ? `الصفة: ${escapeHtml(item.submitterRelation)}` : "",
    item.submitterContact ? `التواصل: ${escapeHtml(item.submitterContact)}` : ""
  ].filter(Boolean);
  if (parts.length === 0) return "";
  return `<div class="private-info-strip"><strong>بيانات المرسل (سرية):</strong> ${parts.join(" &nbsp;|&nbsp; ")}</div>`;
}

function renderCorrectionsTab() {
  const qNorm = normalizeArabic(adminSearchInput.value);
  const filtered = correctionsList.filter((item) => {
    if (!qNorm) return true;
    const searchable = normalizeArabic([
      item.martyrName,
      item.correctionType,
      item.details,
      item.submitterName
    ].join(" "));
    return searchable.includes(qNorm);
  });

  if (filtered.length === 0) {
    recordsContainer.innerHTML = '<div class="empty-card">لا توجد طلبات تصحيح أو إضافة صور حالياً.</div>';
    return;
  }

  recordsContainer.innerHTML = filtered
    .map((item) => {
      const thumbSrc = item.thumbUrl || item.photoUrl || item.thumb || "";
      const thumbHtml = thumbSrc
        ? `<img src="${escapeHtml(thumbSrc)}" alt="صورة مقترحة" loading="lazy" />`
        : "بدون صورة";

      const targetExists = approvedList.some((m) => m.id === item.martyrId);
      const hasProposedPhoto = Boolean(item.photoUrl || item.thumb || item.hasPhoto);

      const contactActions = buildContactActions(item.submitterContact, {
        type: "correction",
        name: item.martyrName || "",
        targetId: item.martyrId || ""
      });
      const contactBtnsHtml = contactActions
        .map((a) => `<a class="btn ${escapeHtml(a.cls)} btn-sm" href="${escapeHtml(a.href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(a.label)}</a>`)
        .join("");

      const tgBotBtnHtml = item.notifyMethod === "telegram"
        ? `<button class="btn btn-tg-notify btn-sm" data-corr-action="notify_tg" data-id="${escapeHtml(item.id)}">إرسال إشعار بوت تيليجرام</button>`
        : "";

      const quickPhotoBtnHtml = targetExists && hasProposedPhoto
        ? `<button class="btn btn-quick-photo btn-sm" data-corr-action="quick_apply_photo" data-id="${escapeHtml(item.id)}">اعتماد الصورة وإغلاق الطلب</button>`
        : "";

      return `
        <article class="record-card">
          <div class="record-thumb">${thumbHtml}</div>

          <div class="record-info">
            <div class="badge-row">
              <span class="badge-tag badge-native">${escapeHtml(item.correctionType || "تصحيح معلومة")}</span>
              ${hasProposedPhoto ? '<span class="badge-tag badge-r2">صورة مقترحة</span>' : ""}
              ${item.notifyMethod === "telegram" ? '<span class="badge-tag badge-tg">إشعار تيليجرام</span>' : ""}
            </div>
            <h3>الشهيد: ${escapeHtml(item.martyrName || "غير محدد")}</h3>
            <div class="record-story">${escapeHtml(item.details || "")}</div>
            ${renderPrivateStrip(item)}
          </div>

          <div class="record-actions">
            ${quickPhotoBtnHtml}
            ${targetExists ? `<button class="btn btn-edit btn-sm" data-corr-action="open_martyr" data-id="${escapeHtml(item.id)}">فتح سجل الشهيد للتعديل</button>` : ""}
            <button class="btn btn-approve btn-sm" data-corr-action="resolve" data-id="${escapeHtml(item.id)}">تمت المعالجة / إغلاق</button>
            ${contactBtnsHtml}
            ${tgBotBtnHtml}
            <button class="btn btn-delete btn-sm" data-corr-action="delete_with_photo" data-id="${escapeHtml(item.id)}">حذف الطلب وصورته</button>
          </div>
        </article>
      `;
    })
    .join("");

  recordsContainer.querySelectorAll("button[data-corr-action]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.id;
      const action = btn.dataset.corrAction;
      const req = correctionsList.find((c) => c.id === id);
      if (!req) return;

      if (action === "open_martyr") {
        const martyr = approvedList.find((m) => m.id === req.martyrId);
        if (!martyr) {
          showToast("لم يعثر على سجل الشهيد المعتمد.", true);
          return;
        }
        openEditor("edit_approved", martyr, req);
        return;
      }

      if (action === "quick_apply_photo") {
        const martyr = approvedList.find((m) => m.id === req.martyrId);
        if (!martyr) {
          showToast("لم يعثر على سجل الشهيد المعتمد.", true);
          return;
        }

        const ok = window.confirm(
          `سيتم اعتماد الصورة المقترحة مباشرة في سجل الشهيد «${martyr.fullName || req.martyrName || ""}» وإغلاق طلب التصحيح.\nهل تريد المتابعة؟`
        );
        if (!ok) return;

        btn.disabled = true;
        btn.textContent = "جاري الاعتماد...";
        try {
          const now = Date.now();
          let photoUpdate = null;
          let inlineFullToSave = "";
          let oldR2KeysToDelete = [];

          if (req.photoUrl) {
            photoUpdate = {
              photoUrl: req.photoUrl,
              thumbUrl: req.thumbUrl || req.photoUrl,
              photoKey: req.photoKey || "",
              thumbKey: req.thumbKey || "",
              thumb: "",
              hasPhoto: true,
              updatedAt: now
            };
            oldR2KeysToDelete = [martyr.photoKey, martyr.thumbKey].filter(
              (k) => k && k !== req.photoKey && k !== req.thumbKey
            );
          } else {
            let fullInline = "";
            try {
              const snap = await get(ref(db, `pending_photos/corr_${id}`));
              if (typeof snap.val() === "string") fullInline = snap.val();
            } catch {}
            const thumbInline = req.thumb || fullInline || "";
            if (!thumbInline && !fullInline) {
              showToast("لم يعثر على بيانات الصورة المقترحة.", true);
              btn.disabled = false;
              btn.textContent = "اعتماد الصورة وإغلاق الطلب";
              return;
            }
            inlineFullToSave = fullInline;
            photoUpdate = {
              photoUrl: "",
              thumbUrl: "",
              photoKey: "",
              thumbKey: "",
              thumb: thumbInline,
              hasPhoto: true,
              updatedAt: now
            };
            oldR2KeysToDelete = [martyr.photoKey, martyr.thumbKey].filter(Boolean);
          }

          await update(ref(db, `martyrs/${martyr.id}`), photoUpdate);

          if (photoUpdate.photoUrl) {
            await remove(ref(db, `martyr_photos/${martyr.id}`));
          } else if (inlineFullToSave) {
            await set(ref(db, `martyr_photos/${martyr.id}`), inlineFullToSave);
          }

          await remove(ref(db, `correction_requests/${id}`));
          await remove(ref(db, `pending_photos/corr_${id}`));

          if (oldR2KeysToDelete.length > 0) {
            await deleteR2Keys(oldR2KeysToDelete);
          }

          const tgRes = await notifySubmitterTelegram({
            type: "correction",
            recordId: id,
            martyrId: martyr.id,
            martyrName: martyr.fullName || req.martyrName || "",
            actionType: "resolved"
          });
          const contactActions = buildContactActions(req.submitterContact, {
            type: "correction",
            name: martyr.fullName || req.martyrName || "",
            targetId: martyr.id
          });
          const tgNote = tgRes.sent ? " • تم إرسال إشعار تيليجرام تلقائياً" : "";
          showToast(
            `تم اعتماد الصورة في سجل الشهيد «${martyr.fullName || ""}» وإغلاق الطلب بنجاح${tgNote}.`,
            false,
            contactActions
          );
        } catch (err) {
          showToast("تعذر اعتماد الصورة: " + (err.message || ""), true);
          btn.disabled = false;
          btn.textContent = "اعتماد الصورة وإغلاق الطلب";
        }
        return;
      }

      if (action === "notify_tg") {
        btn.disabled = true;
        const origLabel = btn.textContent;
        btn.textContent = "جاري الإرسال...";
        try {
          const tgRes = await notifySubmitterTelegram({
            type: "correction",
            recordId: id,
            martyrId: req.martyrId || "",
            martyrName: req.martyrName || "",
            actionType: "resolved"
          });
          if (tgRes.sent) {
            showToast("تم إرسال إشعار بوت تيليجرام لصاحب التعديل بنجاح.");
            btn.textContent = "تم إرسال الإشعار ✓";
          } else {
            showToast("لم يصل الإشعار: صاحب التعديل لم يفعل البوت (لم يضغط ابدأ / Start) أو تم إرسال الإشعار مسبقاً.", true);
            btn.disabled = false;
            btn.textContent = origLabel;
          }
        } catch {
          showToast("تعذر الاتصال بخدمة إشعار تيليجرام.", true);
          btn.disabled = false;
          btn.textContent = origLabel;
        }
        return;
      }

      if (action === "resolve" || action === "delete_with_photo") {
        const confirmMsg =
          action === "delete_with_photo"
            ? "هل تريد حذف طلب التصحيح وحذف الصورة المقترحة؟ (تأكد من أنك لم تعتمدها للشهيد أولاً)"
            : "هل تريد إغلاق وإزالة طلب التصحيح هذا بعد معالجته؟";
        if (!window.confirm(confirmMsg)) return;

        btn.disabled = true;
        try {
          await remove(ref(db, `correction_requests/${id}`));
          await remove(ref(db, `pending_photos/corr_${id}`));
          if (action === "delete_with_photo") {
            await deleteR2Keys([req.photoKey, req.thumbKey]);
          }
          const tgRes = action === "resolve"
            ? await notifySubmitterTelegram({
                type: "correction",
                recordId: id,
                martyrId: req.martyrId || "",
                martyrName: req.martyrName || "",
                actionType: "resolved"
              })
            : { sent: false };
          const contactActions = action === "resolve"
            ? buildContactActions(req.submitterContact, {
                type: "correction",
                name: req.martyrName || "",
                targetId: req.martyrId || ""
              })
            : [];
          const tgNote = tgRes.sent ? " • تم إرسال إشعار تيليجرام تلقائياً" : "";
          showToast(
            `تمت معالجة طلب التصحيح بنجاح${tgNote}.`,
            false,
            contactActions
          );
        } catch (err) {
          showToast("تعذر حذف الطلب: " + (err.message || ""), true);
          btn.disabled = false;
        }
      }
    });
  });
}

function renderTributesTab() {
  const qNorm = normalizeArabic(adminSearchInput.value);
  const source = tributesSubTab === "pending" ? pendingTributesList : approvedTributesList;

  const filtered = source.filter((item) => {
    if (!qNorm) return true;
    const searchable = normalizeArabic([
      item.martyrName,
      item.authorName,
      item.authorRelation,
      item.message
    ].join(" "));
    return searchable.includes(qNorm);
  });

  if (filtered.length === 0) {
    recordsContainer.innerHTML =
      tributesSubTab === "pending"
        ? '<div class="empty-card">لا توجد كلمات أو ذكريات بانتظار المراجعة حالياً.</div>'
        : '<div class="empty-card">لا توجد ذكريات منشورة مطابقة للبحث حالياً.</div>';
    return;
  }

  recordsContainer.innerHTML = filtered
    .map((item) => {
      const dateVal = item.approvedAt || item.createdAt;
      const dateStr = dateVal ? new Date(dateVal).toISOString().slice(0, 10) : "-";
      const martyrUrl = item.martyrId ? `/?id=${encodeURIComponent(item.martyrId)}` : "/";
      const contactActions = tributesSubTab === "pending"
        ? buildContactActions(item.submitterContact, {
            type: "tribute",
            name: item.martyrName || "",
            targetId: item.martyrId || ""
          })
        : [];
      const contactBtnsHtml = contactActions
        .map((a) => `<a class="btn ${escapeHtml(a.cls)} btn-sm" href="${escapeHtml(a.href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(a.label)}</a>`)
        .join("");

      const actionsHtml =
        tributesSubTab === "pending"
          ? `
            <button class="btn btn-approve btn-sm" data-trib-action="approve" data-id="${escapeHtml(item.id)}">اعتماد ونشر</button>
            ${contactBtnsHtml}
            <a class="btn btn-secondary btn-sm" href="${martyrUrl}" target="_blank" rel="noopener noreferrer">صفحة الشهيد</a>
            <button class="btn btn-delete btn-sm" data-trib-action="delete_pending" data-id="${escapeHtml(item.id)}">رفض وحذف</button>
          `
          : `
            <a class="btn btn-secondary btn-sm" href="${martyrUrl}" target="_blank" rel="noopener noreferrer">صفحة الشهيد</a>
            <button class="btn btn-delete btn-sm" data-trib-action="delete_approved" data-id="${escapeHtml(item.id)}" data-martyr-id="${escapeHtml(item.martyrId || "")}">حذف من الموقع</button>
          `;

      return `
        <article class="record-card tribute-card-row">
          <div class="record-info">
            <div class="badge-row">
              <span class="badge-tag ${tributesSubTab === "pending" ? "badge-native" : ""}">
                ${tributesSubTab === "pending" ? "ذكرى قيد المراجعة" : "ذكرى منشورة"}
              </span>
              ${item.authorRelation ? `<span class="badge-tag badge-r2">${escapeHtml(item.authorRelation)}</span>` : ""}
              ${item.notifyMethod === "telegram" ? '<span class="badge-tag badge-tg">إشعار تيليجرام</span>' : ""}
            </div>
            <h3>الشهيد: ${escapeHtml(item.martyrName || "غير محدد")}</h3>
            <div class="record-meta-grid">
              <span>الكاتب: <strong>${escapeHtml(item.authorName || "-")}</strong></span>
              <span>التاريخ: <strong>${escapeHtml(dateStr)}</strong></span>
            </div>
            <div class="tribute-quote-box">«${escapeHtml(item.message || "")}»</div>
            ${item.submitterContact ? `<div class="private-info-strip"><strong>تواصل الكاتب (سري):</strong> ${escapeHtml(item.submitterContact)}</div>` : ""}
          </div>

          <div class="record-actions">
            ${actionsHtml}
          </div>
        </article>
      `;
    })
    .join("");

  recordsContainer.querySelectorAll("button[data-trib-action]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.id;
      const action = btn.dataset.tribAction;

      if (action === "approve") {
        const item = pendingTributesList.find((t) => t.id === id);
        if (!item || !item.martyrId) return;
        btn.disabled = true;
        try {
          const now = Date.now();
          const updates = {
            [`martyr_tributes/${item.martyrId}/${id}`]: {
              martyrId: item.martyrId,
              martyrName: item.martyrName || "",
              authorName: item.authorName || "",
              authorRelation: item.authorRelation || "",
              message: item.message || "",
              createdAt: item.createdAt || now,
              approvedAt: now
            },
            [`pending_tributes/${id}`]: null
          };
          if (item.submitterContact || item.notifyMethod) {
            updates[`tribute_private/${id}`] = {
              martyrId: item.martyrId,
              authorName: item.authorName || "",
              notifyMethod: item.notifyMethod || "none",
              submitterContact: item.submitterContact || "",
              submittedAt: item.createdAt || now
            };
          }
          await update(ref(db), updates);

          const tgRes = await notifySubmitterTelegram({
            type: "tribute",
            recordId: id,
            martyrId: item.martyrId,
            martyrName: item.martyrName || "",
            actionType: "approved"
          });
          const contactActions = buildContactActions(item.submitterContact, {
            type: "tribute",
            name: item.martyrName || "",
            targetId: item.martyrId
          });
          const tgNote = tgRes.sent ? " • تم إرسال إشعار تيليجرام تلقائياً" : "";
          showToast(
            `تم اعتماد ونشر الذكرى في صفحة الشهيد: ${item.martyrName || ""}${tgNote}`,
            false,
            contactActions
          );
        } catch (err) {
          showToast("تعذر اعتماد الذكرى: " + (err.message || ""), true);
          btn.disabled = false;
        }
        return;
      }

      if (action === "delete_pending") {
        if (!window.confirm("هل تريد رفض وحذف هذه الذكرى المعلقة؟")) return;
        btn.disabled = true;
        try {
          await remove(ref(db, `pending_tributes/${id}`));
          showToast("تم رفض الذكرى وحذفها.");
        } catch (err) {
          showToast("تعذر الحذف: " + (err.message || ""), true);
          btn.disabled = false;
        }
        return;
      }

      if (action === "delete_approved") {
        const martyrId = btn.dataset.martyrId;
        if (!martyrId) return;
        if (!window.confirm("هل تريد حذف هذه الذكرى المنشورة من صفحة الشهيد؟")) return;
        btn.disabled = true;
        try {
          await remove(ref(db, `martyr_tributes/${martyrId}/${id}`));
          await remove(ref(db, `tribute_private/${id}`));
          showToast("تم حذف الذكرى من صفحة الشهيد.");
        } catch (err) {
          showToast("تعذر الحذف: " + (err.message || ""), true);
          btn.disabled = false;
        }
      }
    });
  });
}

function renderRecords() {
  if (activeTab === "corrections") {
    renderCorrectionsTab();
    return;
  }
  if (activeTab === "tributes") {
    renderTributesTab();
    return;
  }

  const sourceList = activeTab === "pending" ? pendingList : approvedList;
  const qNorm = normalizeArabic(adminSearchInput.value);
  const catFilter = adminCategoryFilter.value;

  const filtered = sourceList.filter((item) => {
    const cat = item.category || "native";
    const matchesCat =
      catFilter === "all" ||
      (catFilter === "detained" ? isDetentionVictim(item) : cat === catFilter);
    if (!matchesCat) return false;
    if (!qNorm) return true;

    const searchable = normalizeArabic([
      item.fullName,
      item.nickname,
      item.originTown,
      item.martyrdomPlace,
      item.battle,
      item.cause,
      item.verificationSource,
      item.story,
      item.submitterName,
      getHumanitarianRoleLabel(item.humanitarianRole, item.gender)
    ].join(" "));
    return searchable.includes(qNorm);
  });

  if (filtered.length === 0) {
    recordsContainer.innerHTML = '<div class="empty-card">لا توجد سجلات مطابقة في هذا القسم حالياً.</div>';
    return;
  }

  recordsContainer.innerHTML = filtered
    .map((item) => {
      const isGuest = item.category === "guest";
      const catTag = isGuest
        ? `<span class="badge-tag">ارتقى على ثرى الرحيبة — ${escapeHtml(item.originTown || "من خارج المدينة")}</span>`
        : `<span class="badge-tag badge-native">من أبناء مدينة الرحيبة</span>`;

      const roleLabel = getHumanitarianRoleLabel(item.humanitarianRole, item.gender);
      const roleTag = roleLabel ? `<span class="badge-tag badge-r2">${escapeHtml(roleLabel)}</span>` : "";
      const detainedTag = isDetentionVictim(item) ? `<span class="badge-tag badge-warn">شهيد معتقل</span>` : "";

      const r2Tag = item.photoUrl ? `<span class="badge-tag badge-r2">صورة R2</span>` : "";
      const tgTag = activeTab === "pending" && item.notifyMethod === "telegram"
        ? `<span class="badge-tag badge-tg">إشعار تيليجرام</span>`
        : "";

      const thumbSrc = item.thumbUrl || item.photoUrl || item.thumb || item.photo || "";
      const thumbHtml = thumbSrc
        ? `<img src="${escapeHtml(thumbSrc)}" alt="${escapeHtml(item.fullName)}" loading="lazy" />`
        : "بدون صورة";

      const dupMatch = activeTab === "pending" ? findPossibleDuplicate(item) : null;
      const dupHtml = dupMatch
        ? `<div class="duplicate-warning">تنبيه تكرار محتمل: يوجد سجل معتمد مشابه باسم «${escapeHtml(dupMatch.fullName)}» (${escapeHtml(dupMatch.martyrdomDate || "-")}).</div>`
        : "";

      const contactActions = activeTab === "pending"
        ? buildContactActions(item.submitterContact, {
            type: "new_martyr",
            name: item.fullName || "",
            targetId: dupMatch ? dupMatch.id : item.id
          })
        : [];
      const contactBtnsHtml = contactActions
        .map((a) => `<a class="btn ${escapeHtml(a.cls)} btn-sm" href="${escapeHtml(a.href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(a.label)}</a>`)
        .join("");

      const approveBtn =
        activeTab === "pending"
          ? `<button class="btn btn-approve btn-sm" data-action="approve" data-id="${escapeHtml(item.id)}">قبول ونشر</button>`
          : "";

      const mergeBtn =
        activeTab === "pending" && dupMatch
          ? `<button class="btn btn-merge btn-sm" data-action="merge" data-id="${escapeHtml(item.id)}" data-dup-id="${escapeHtml(dupMatch.id)}">دمج التكرار</button>`
          : "";

      return `
        <article class="record-card">
          <div class="record-thumb">${thumbHtml}</div>

          <div class="record-info">
            ${dupHtml}
            <div class="badge-row">${catTag}${roleTag}${detainedTag}${r2Tag}${tgTag}</div>
            <h3>${escapeHtml(item.fullName || "بدون اسم")} ${item.nickname ? `(${escapeHtml(item.nickname)})` : ""}</h3>
            <div class="record-meta-grid">
              <span>الجنس: <strong>${item.gender === "female" ? "أنثى" : "ذكر"}</strong></span>
              <span>الميلاد: <strong>${escapeHtml(item.birthDate || "-")}</strong></span>
              ${item.detentionDate ? `<span>الاعتقال: <strong>${escapeHtml(item.detentionDate)}</strong></span>` : ""}
              <span>الاستشهاد: <strong>${escapeHtml(item.martyrdomDate || "-")}</strong></span>
              <span>المكان: <strong>${escapeHtml(item.martyrdomPlace || "-")}</strong></span>
              ${item.battle ? `<span>المعركة: <strong>${escapeHtml(item.battle)}</strong></span>` : ""}
              <span>السبب: <strong>${escapeHtml(item.cause || "-")}</strong></span>
              <span>المصدر: <strong>${escapeHtml(item.verificationSource || "توثيق مجتمعي")}</strong></span>
            </div>
            ${item.story ? `<div class="record-story">${escapeHtml(item.story)}</div>` : ""}
            ${renderPrivateStrip(item)}
          </div>

          <div class="record-actions">
            ${approveBtn}
            ${mergeBtn}
            ${contactBtnsHtml}
            <button class="btn btn-edit btn-sm" data-action="edit" data-id="${escapeHtml(item.id)}">تعديل</button>
            <button class="btn btn-delete btn-sm" data-action="delete" data-id="${escapeHtml(item.id)}">حذف</button>
          </div>
        </article>
      `;
    })
    .join("");

  recordsContainer.querySelectorAll("button[data-action]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.id;
      const action = btn.dataset.action;
      const currentList = activeTab === "pending" ? pendingList : approvedList;
      const record = currentList.find((r) => r.id === id);
      if (!record) return;

      if (action === "edit") {
        openEditor(activeTab === "pending" ? "edit_pending" : "edit_approved", record);
        return;
      }

      if (action === "merge") {
        const dupId = btn.dataset.dupId;
        const existing = approvedList.find((r) => r.id === dupId);
        if (!existing) {
          showToast("لم يعثر على السجل المعتمد المراد الدمج معه.", true);
          return;
        }

        const confirmed = window.confirm(
          `سيتم دمج بيانات الطلب الجديد «${record.fullName}» داخل السجل المعتمد «${existing.fullName}» وتحديثه، ثم حذف الطلب المعلق.\nهل تريد المتابعة؟`
        );
        if (!confirmed) return;

        btn.disabled = true;
        try {
          const now = Date.now();
          const privateInfo = extractPrivateSubmitterFields(record);
          const pick = (newVal, oldVal) => {
            const n = String(newVal || "").trim();
            return n ? n : String(oldVal || "").trim();
          };

          const newHasPhoto = Boolean(record.photoUrl || record.hasPhoto || record.photo || record.thumb);
          const photoFields = newHasPhoto
            ? {
                photoUrl: record.photoUrl || "",
                thumbUrl: record.thumbUrl || "",
                photoKey: record.photoKey || "",
                thumbKey: record.thumbKey || "",
                thumb: record.photoUrl ? "" : (record.thumb || ""),
                hasPhoto: true
              }
            : {
                photoUrl: existing.photoUrl || "",
                thumbUrl: existing.thumbUrl || "",
                photoKey: existing.photoKey || "",
                thumbKey: existing.thumbKey || "",
                thumb: existing.photoUrl ? "" : (existing.thumb || ""),
                hasPhoto: Boolean(existing.photoUrl || existing.hasPhoto || existing.photo)
              };

          const mergedLinks = normalizeFamilyLinks([
            ...(Array.isArray(existing.familyLinks) ? existing.familyLinks : []),
            ...(Array.isArray(record.familyLinks) ? record.familyLinks : [])
          ]);

          const mergedRecord = {
            category: record.category || existing.category || "native",
            gender: record.gender || existing.gender || "male",
            humanitarianRole: pick(record.humanitarianRole, existing.humanitarianRole),
            originTown: (record.category || existing.category) === "guest"
              ? pick(record.originTown, existing.originTown)
              : "الرحيبة",
            fullName: pick(record.fullName, existing.fullName),
            nickname: pick(record.nickname, existing.nickname),
            birthDate: pick(record.birthDate, existing.birthDate),
            detentionDate: pick(record.detentionDate, existing.detentionDate),
            martyrdomDate: pick(record.martyrdomDate, existing.martyrdomDate),
            martyrdomPlace: pick(record.martyrdomPlace, existing.martyrdomPlace),
            battle: pick(record.battle, existing.battle),
            cause: pick(record.cause, existing.cause),
            verificationSource: pick(record.verificationSource, existing.verificationSource),
            story: pick(record.story, existing.story),
            familyLinks: mergedLinks.length ? mergedLinks : null,
            ...photoFields,
            status: "approved",
            createdAt: existing.createdAt || record.createdAt || now,
            approvedAt: existing.approvedAt || now,
            updatedAt: now
          };

          await set(ref(db, `martyrs/${dupId}`), mergedRecord);

          if (privateInfo) {
            await set(ref(db, `martyr_private/${dupId}`), { ...privateInfo, savedAt: now });
          }

          if (newHasPhoto && !record.photoUrl) {
            const legacySnap = await get(ref(db, `pending_photos/${id}`));
            if (legacySnap.val()) {
              await set(ref(db, `martyr_photos/${dupId}`), legacySnap.val());
            }
          } else if (newHasPhoto && record.photoUrl) {
            await remove(ref(db, `martyr_photos/${dupId}`));
            if (existing.photoKey || existing.thumbKey) {
              await deleteR2Keys([existing.photoKey, existing.thumbKey]);
            }
          }

          await remove(ref(db, `pending_martyrs/${id}`));
          await remove(ref(db, `pending_photos/${id}`));

          const tgRes = await notifySubmitterTelegram({
            type: "new_martyr",
            recordId: id,
            martyrId: dupId,
            martyrName: mergedRecord.fullName,
            actionType: "merged"
          });
          const contactActions = buildContactActions(record.submitterContact, {
            type: "new_martyr",
            name: mergedRecord.fullName,
            targetId: dupId
          });
          const tgNote = tgRes.sent ? " • تم إرسال إشعار تيليجرام تلقائياً" : "";
          showToast(
            `تم دمج وتحديث سجل الشهيد: ${mergedRecord.fullName}${tgNote}`,
            false,
            contactActions
          );
        } catch (err) {
          showToast("تعذر دمج السجل: " + (err.message || ""), true);
          btn.disabled = false;
        }
        return;
      }

      if (action === "approve") {
        btn.disabled = true;
        try {
          const now = Date.now();
          const privateInfo = extractPrivateSubmitterFields(record);
          const {
            id: _ignore,
            status: _st,
            notifyMethod: _nm,
            submitterName: _sn,
            submitterRelation: _sr,
            submitterContact: _sc,
            ...cleanPublicData
          } = record;

          await set(ref(db, `martyrs/${id}`), {
            ...cleanPublicData,
            gender: cleanPublicData.gender === "female" ? "female" : "male",
            humanitarianRole: cleanPublicData.humanitarianRole || "",
            detentionDate: cleanPublicData.detentionDate || "",
            status: "approved",
            approvedAt: now
          });

          if (privateInfo) {
            await set(ref(db, `martyr_private/${id}`), { ...privateInfo, savedAt: now });
          }

          if (!record.photoUrl && record.hasPhoto) {
            const legacySnap = await get(ref(db, `pending_photos/${id}`));
            if (legacySnap.val()) {
              await set(ref(db, `martyr_photos/${id}`), legacySnap.val());
            }
          }

          await remove(ref(db, `pending_martyrs/${id}`));
          await remove(ref(db, `pending_photos/${id}`));

          const tgRes = await notifySubmitterTelegram({
            type: "new_martyr",
            recordId: id,
            martyrId: id,
            martyrName: record.fullName || "",
            actionType: "approved"
          });
          const contactActions = buildContactActions(record.submitterContact, {
            type: "new_martyr",
            name: record.fullName || "",
            targetId: id
          });
          const tgNote = tgRes.sent ? " • تم إرسال إشعار تيليجرام تلقائياً" : "";
          showToast(
            `تم اعتماد ونشر سجل الشهيد: ${record.fullName}${tgNote}`,
            false,
            contactActions
          );
        } catch (err) {
          showToast("تعذر اعتماد السجل: " + (err.message || ""), true);
          btn.disabled = false;
        }
        return;
      }

      if (action === "delete") {
        const confirmed = window.confirm(
          `هل أنت متأكد من حذف سجل الشهيد «${record.fullName}»؟ لا يمكن التراجع عن هذا الإجراء.`
        );
        if (!confirmed) return;

        btn.disabled = true;
        try {
          if (activeTab === "pending") {
            await remove(ref(db, `pending_martyrs/${id}`));
            await remove(ref(db, `pending_photos/${id}`));
          } else {
            await remove(ref(db, `martyrs/${id}`));
            await remove(ref(db, `martyr_photos/${id}`));
            await remove(ref(db, `martyr_private/${id}`));
            await remove(ref(db, `martyr_tributes/${id}`));
          }
          await deleteR2Keys([record.photoKey, record.thumbKey]);
          showToast(`تم حذف سجل: ${record.fullName}`);
        } catch (err) {
          showToast("تعذر حذف السجل: " + (err.message || ""), true);
          btn.disabled = false;
        }
      }
    });
  });
}

/* === النسخ الاحتياطي والاستعادة والتصدير === */
exportJsonBtn.addEventListener("click", async () => {
  exportJsonBtn.disabled = true;
  exportJsonBtn.textContent = "جاري تجهيز النسخة...";
  try {
    const [approvedPhotosSnap, pendingPhotosSnap, privateSnap, martyrTributesSnap, tributePrivateSnap] = await Promise.all([
      get(ref(db, "martyr_photos")),
      get(ref(db, "pending_photos")),
      get(ref(db, "martyr_private")),
      get(ref(db, "martyr_tributes")),
      get(ref(db, "tribute_private"))
    ]);

    const backupObj = {
      version: "v7",
      exportedAt: new Date().toISOString(),
      totalApproved: approvedList.length,
      totalPending: pendingList.length,
      totalCorrections: correctionsList.length,
      totalPendingTributes: pendingTributesList.length,
      totalApprovedTributes: approvedTributesList.length,
      martyrs: approvedList,
      martyr_private: privateSnap.val() || {},
      martyr_photos: approvedPhotosSnap.val() || {},
      pending_martyrs: pendingList,
      pending_photos: pendingPhotosSnap.val() || {},
      correction_requests: correctionsList,
      pending_tributes: pendingTributesList,
      martyr_tributes: martyrTributesSnap.val() || {},
      tribute_private: tributePrivateSnap.val() || {}
    };
    const blob = new Blob([JSON.stringify(backupObj, null, 2)], { type: "application/json;charset=utf-8" });
    downloadBlob(blob, `ruhaybah-martyrs-backup-${getDateStamp()}.json`);
    showToast("تم تحميل النسخة الاحتياطية الكاملة (JSON).");
  } catch (err) {
    showToast("تعذر تجهيز النسخة الاحتياطية: " + (err.message || ""), true);
  } finally {
    exportJsonBtn.disabled = false;
    exportJsonBtn.textContent = "نسخة احتياطية JSON";
  }
});

function listOrMapToMap(input) {
  const map = {};
  if (Array.isArray(input)) {
    input.forEach((item) => {
      if (item && typeof item.id === "string" && SAFE_KEY_ID_REGEX.test(item.id)) {
        const { id, ...rest } = item;
        map[id] = rest;
      }
    });
  } else if (input && typeof input === "object") {
    Object.entries(input).forEach(([k, v]) => {
      if (SAFE_KEY_ID_REGEX.test(k) && v && typeof v === "object") {
        const { id: _id, ...rest } = v;
        map[k] = rest;
      }
    });
  }
  return map;
}

function filterSafeKeyMap(obj) {
  const clean = {};
  if (!obj || typeof obj !== "object") return clean;
  Object.entries(obj).forEach(([k, v]) => {
    if (SAFE_KEY_ID_REGEX.test(k)) clean[k] = v;
  });
  return clean;
}

importJsonBtn.addEventListener("click", () => {
  importJsonInput.value = "";
  importJsonInput.click();
});

importJsonInput.addEventListener("change", async () => {
  const file = importJsonInput.files && importJsonInput.files[0];
  if (!file) return;

  try {
    const text = await file.text();
    const parsed = JSON.parse(text);

    const martyrsMap = listOrMapToMap(parsed.martyrs);
    const pendingMap = listOrMapToMap(parsed.pending_martyrs);
    const correctionsMap = listOrMapToMap(parsed.correction_requests);
    const privateMap = filterSafeKeyMap(parsed.martyr_private);
    const martyrPhotosMap = filterSafeKeyMap(parsed.martyr_photos);
    const pendingPhotosMap = filterSafeKeyMap(parsed.pending_photos);
    const pendingTributesMap = listOrMapToMap(parsed.pending_tributes);
    const martyrTributesMap = filterSafeKeyMap(parsed.martyr_tributes);
    const tributePrivateMap = filterSafeKeyMap(parsed.tribute_private);

    const mCount = Object.keys(martyrsMap).length;
    const pCount = Object.keys(pendingMap).length;
    const cCount = Object.keys(correctionsMap).length;

    if (mCount === 0 && pCount === 0 && cCount === 0) {
      showToast("الملف لا يحتوي على سجلات صالحة للاستعادة.", true);
      return;
    }

    const ok = window.confirm(
      `سيتم استعادة ودمج السجلات التالية في قاعدة البيانات:\n` +
      `• شهداء معتمدون: ${mCount}\n` +
      `• طلبات معلقة: ${pCount}\n` +
      `• طلبات تصحيح: ${cCount}\n\n` +
      `هل تريد المتابعة؟`
    );
    if (!ok) return;

    importJsonBtn.disabled = true;
    importJsonBtn.textContent = "جاري الاستعادة...";

    const updates = {};
    Object.entries(martyrsMap).forEach(([k, v]) => { updates[`martyrs/${k}`] = v; });
    Object.entries(pendingMap).forEach(([k, v]) => { updates[`pending_martyrs/${k}`] = v; });
    Object.entries(correctionsMap).forEach(([k, v]) => { updates[`correction_requests/${k}`] = v; });
    Object.entries(privateMap).forEach(([k, v]) => { updates[`martyr_private/${k}`] = v; });
    Object.entries(martyrPhotosMap).forEach(([k, v]) => { updates[`martyr_photos/${k}`] = v; });
    Object.entries(pendingPhotosMap).forEach(([k, v]) => { updates[`pending_photos/${k}`] = v; });
    Object.entries(pendingTributesMap).forEach(([k, v]) => { updates[`pending_tributes/${k}`] = v; });
    Object.entries(martyrTributesMap).forEach(([k, v]) => { updates[`martyr_tributes/${k}`] = v; });
    Object.entries(tributePrivateMap).forEach(([k, v]) => { updates[`tribute_private/${k}`] = v; });

    await update(ref(db), updates);
    showToast(`تمت استعادة النسخة الاحتياطية بنجاح (${mCount} معتمد، ${pCount} معلق).`);
  } catch (err) {
    showToast("تعذرت استعادة الملف: " + (err.message || "تأكد من صلاحية ملف JSON"), true);
  } finally {
    importJsonBtn.disabled = false;
    importJsonBtn.textContent = "استعادة JSON";
  }
});

function csvEscape(val) {
  let str = String(val ?? "");
  if (/^[=+\-@\t\r]/.test(str)) {
    str = "'" + str;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

exportCsvBtn.addEventListener("click", () => {
  const headers = [
    "المعرف",
    "التصنيف",
    "الجنس",
    "الفئة الإنسانية",
    "البلدة الأصلية",
    "الاسم الثلاثي",
    "الكنية أو اللقب",
    "تاريخ الميلاد",
    "تاريخ الاعتقال",
    "تاريخ الاستشهاد",
    "مكان الاستشهاد",
    "المعركة أو الجبهة",
    "سبب الاستشهاد",
    "مصدر التوثيق",
    "القصة والسيرة",
    "رابط الصورة"
  ];

  const rows = approvedList.map((item) => [
    item.id || "",
    item.category === "guest" ? "ارتقى على ثرى الرحيبة" : "أبناء مدينة الرحيبة",
    item.gender === "female" ? "أنثى" : "ذكر",
    getHumanitarianRoleLabel(item.humanitarianRole, item.gender),
    item.originTown || "الرحيبة",
    item.fullName || "",
    item.nickname || "",
    item.birthDate || "",
    item.detentionDate || "",
    item.martyrdomDate || "",
    item.martyrdomPlace || "",
    item.battle || "",
    item.cause || "",
    item.verificationSource || "توثيق مجتمعي",
    item.story || "",
    item.photoUrl ? `${window.location.origin}${item.photoUrl}` : (item.hasPhoto || item.photo ? "صورة قديمة" : "")
  ]);

  const csvContent =
    "\uFEFF" +
    [headers, ...rows].map((row) => row.map(csvEscape).join(",")).join("\r\n");

  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  downloadBlob(blob, `ruhaybah-martyrs-${getDateStamp()}.csv`);
  showToast("تم تصدير جدول الشهداء المعتمدين (CSV).");
});

/* === تسجيل الدخول والتنقل بين التبويبات === */
loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  loginError.textContent = "";
  loginSubmitBtn.disabled = true;
  loginSubmitBtn.textContent = "جاري الدخول...";

  const email = document.getElementById("adminEmail").value.trim();
  const password = document.getElementById("adminPassword").value;
  try {
    await signInWithEmailAndPassword(auth, email, password);
  } catch (err) {
    loginError.textContent = "فشل تسجيل الدخول: " + (err.message || "");
  } finally {
    loginSubmitBtn.disabled = false;
    loginSubmitBtn.textContent = "دخول";
  }
});

logoutBtn.addEventListener("click", () => signOut(auth));

function setActiveTab(tab) {
  activeTab = tab;
  pendingTabBtn.classList.toggle("active", tab === "pending");
  correctionsTabBtn.classList.toggle("active", tab === "corrections");
  tributesTabBtn.classList.toggle("active", tab === "tributes");
  approvedTabBtn.classList.toggle("active", tab === "approved");
  tributesSubtabsBar.classList.toggle("visible", tab === "tributes");
  adminCategoryFilter.style.display = (tab === "corrections" || tab === "tributes") ? "none" : "block";
  renderRecords();
}

pendingTabBtn.addEventListener("click", () => setActiveTab("pending"));
correctionsTabBtn.addEventListener("click", () => setActiveTab("corrections"));
tributesTabBtn.addEventListener("click", () => setActiveTab("tributes"));
approvedTabBtn.addEventListener("click", () => setActiveTab("approved"));

subPendingTributesBtn.addEventListener("click", () => {
  tributesSubTab = "pending";
  subPendingTributesBtn.classList.add("active");
  subApprovedTributesBtn.classList.remove("active");
  renderRecords();
});

subApprovedTributesBtn.addEventListener("click", () => {
  tributesSubTab = "approved";
  subApprovedTributesBtn.classList.add("active");
  subPendingTributesBtn.classList.remove("active");
  renderRecords();
});

const debouncedAdminSearch = debounce(renderRecords, 150);
adminSearchInput.addEventListener("input", debouncedAdminSearch);
adminCategoryFilter.addEventListener("change", renderRecords);

/* === الاشتراك اللحظي مع Firebase === */
onAuthStateChanged(auth, (user) => {
  if (unsubPending) { unsubPending(); unsubPending = null; }
  if (unsubCorrections) { unsubCorrections(); unsubCorrections = null; }
  if (unsubPendingTributes) { unsubPendingTributes(); unsubPendingTributes = null; }
  if (unsubApprovedTributes) { unsubApprovedTributes(); unsubApprovedTributes = null; }
  if (unsubApproved) { unsubApproved(); unsubApproved = null; }

  if (user) {
    loginSection.style.display = "none";
    dashboardSection.style.display = "block";

    unsubPending = onValue(pendingRef, (snap) => {
      const val = snap.val() || {};
      pendingList = Object.entries(val)
        .map(([id, data]) => ({ id, ...data }))
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      updateSummaryStats();
      if (activeTab === "pending") renderRecords();
    });

    unsubCorrections = onValue(correctionsRef, (snap) => {
      const val = snap.val() || {};
      correctionsList = Object.entries(val)
        .map(([id, data]) => ({ id, ...data }))
        .filter((item) => item && item.status !== "resolved")
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      updateSummaryStats();
      if (activeTab === "corrections") renderRecords();
    });

    unsubPendingTributes = onValue(pendingTributesRef, (snap) => {
      const val = snap.val() || {};
      pendingTributesList = Object.entries(val)
        .map(([id, data]) => ({ id, ...data }))
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      updateSummaryStats();
      if (activeTab === "tributes" && tributesSubTab === "pending") renderRecords();
    });

    unsubApprovedTributes = onValue(martyrTributesRef, (snap) => {
      const val = snap.val() || {};
      const flat = [];
      Object.entries(val).forEach(([martyrId, group]) => {
        if (group && typeof group === "object") {
          Object.entries(group).forEach(([id, data]) => {
            if (data && typeof data === "object") {
              flat.push({ id, martyrId, ...data });
            }
          });
        }
      });
      approvedTributesList = flat.sort((a, b) => (b.approvedAt || b.createdAt || 0) - (a.approvedAt || a.createdAt || 0));
      updateSummaryStats();
      if (activeTab === "tributes" && tributesSubTab === "approved") renderRecords();
    });

    unsubApproved = onValue(martyrsRef, (snap) => {
      const val = snap.val() || {};
      approvedList = Object.entries(val)
        .map(([id, data]) => ({ id, ...data }))
        .sort((a, b) => (b.approvedAt || b.createdAt || 0) - (a.approvedAt || a.createdAt || 0));
      updateSummaryStats();
      battlesManager.updateAdminDatalists();
      if (editorModal.classList.contains("active")) {
        renderEditorFamilyLinks();
      }
      if (activeTab === "approved" || activeTab === "pending" || activeTab === "corrections") {
        renderRecords();
      }
      if (battlesManager.isBattlesModalOpen()) battlesManager.renderBattlesManager();
    });
  } else {
    loginSection.style.display = "block";
    dashboardSection.style.display = "none";
    pendingList = [];
    correctionsList = [];
    pendingTributesList = [];
    approvedTributesList = [];
    approvedList = [];
  }
});
