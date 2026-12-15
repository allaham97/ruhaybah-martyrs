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
import { initAdminBackup } from "/admin-backup.js";
import { initAdminEditor } from "/admin-editor.js";
import {
  escapeHtml,
  getHumanitarianRoleLabel,
  isDetentionVictim,
  normalizeFamilyLinks,
  normalizeDigits,
  normalizeArabic,
  extractYear,
  getMissingFields,
  hasMissingField,
  calculateArchiveCompletionStats,
  buildMissingReportText,
  debounce,
  activateFocusTrap
} from "/archive-utils.js";

const AUDIT_STATUS_MAP = {
  verified_final: { label: "مدقّق نهائياً", cls: "badge-audit-ok" },
  verified_family: { label: "مؤكد من الأهل", cls: "badge-audit-family" },
  needs_date: { label: "بحاجة لمراجعة تاريخ", cls: "badge-audit-pending" },
  needs_photo: { label: "بانتظار صورة أوضح", cls: "badge-audit-pending" },
  needs_info: { label: "بحاجة لاستكمال بيانات", cls: "badge-audit-pending" }
};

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

const completionRatePill = document.getElementById("completionRatePill");
const completionBarFill = document.getElementById("completionBarFill");
const completionChips = document.getElementById("completionChips");
const copyMissingReportBtn = document.getElementById("copyMissingReportBtn");
const exportMissingReportBtn = document.getElementById("exportMissingReportBtn");

const tributesSubtabsBar = document.getElementById("tributesSubtabsBar");
const subPendingTributesBtn = document.getElementById("subPendingTributesBtn");
const subApprovedTributesBtn = document.getElementById("subApprovedTributesBtn");
const subPendingTributesCount = document.getElementById("subPendingTributesCount");
const subApprovedTributesCount = document.getElementById("subApprovedTributesCount");

const adminSearchInput = document.getElementById("adminSearchInput");
const adminCategoryFilter = document.getElementById("adminCategoryFilter");
const adminMissingFilter = document.getElementById("adminMissingFilter");
const adminAuditFilter = document.getElementById("adminAuditFilter");
const recordsContainer = document.getElementById("recordsContainer");
const statusToast = document.getElementById("statusToast");

const compareModal = document.getElementById("compareModal");
const closeCompareModalBtn = document.getElementById("closeCompareModalBtn");
const cancelCompareBtn = document.getElementById("cancelCompareBtn");
const compareModalBody = document.getElementById("compareModalBody");
const confirmMergeFromCompareBtn = document.getElementById("confirmMergeFromCompareBtn");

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
let toastTimer = null;

let comparePendingRecord = null;
let compareApprovedRecord = null;
let releaseCompareTrap = null;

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

function extractPrivateSubmitterFields(record) {
  if (!record) return null;
  const submitterName = String(record.submitterName || "").trim();
  const submitterRelation = String(record.submitterRelation || "").trim();
  const submitterContact = String(record.submitterContact || "").trim();
  const notifyMethod = String(record.notifyMethod || "none").trim();
  if (!submitterName && !submitterRelation && !submitterContact && notifyMethod === "none") return null;
  return { submitterName, submitterRelation, submitterContact, notifyMethod };
}

/* === تهيئة الوحدات الإدارية === */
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

initAdminBackup({
  db,
  ref,
  get,
  update,
  getLists: () => ({
    approvedList,
    pendingList,
    correctionsList,
    pendingTributesList,
    approvedTributesList
  }),
  getHumanitarianRoleLabel,
  downloadBlob,
  getDateStamp,
  showToast
});

const editorApi = initAdminEditor({
  db,
  ref,
  get,
  set,
  push,
  remove,
  martyrsRef,
  getApprovedList: () => approvedList,
  buildContactActions,
  notifySubmitterTelegram,
  uploadPhotoPairToR2,
  deleteR2Keys,
  extractPrivateSubmitterFields,
  showToast
});

/* === نافذة المقارنة السريعة للتكرار المحتمل === */
function openCompareModal(pendingRec, approvedRec) {
  if (!compareModal || !compareModalBody || !pendingRec || !approvedRec) return;
  comparePendingRecord = pendingRec;
  compareApprovedRecord = approvedRec;

  const pPhoto = pendingRec.thumbUrl || pendingRec.photoUrl || pendingRec.thumb || pendingRec.photo || "";
  const aPhoto = approvedRec.thumbUrl || approvedRec.photoUrl || approvedRec.thumb || approvedRec.photo || "";

  const rows = [
    ["الاسم الثلاثي", pendingRec.fullName || "-", approvedRec.fullName || "-"],
    ["الكنية / اللقب", pendingRec.nickname || "-", approvedRec.nickname || "-"],
    ["التصنيف / البلدة", `${pendingRec.category === "guest" ? `ضيف (${pendingRec.originTown || "-"})` : "أبناء الرحيبة"}`, `${approvedRec.category === "guest" ? `ضيف (${approvedRec.originTown || "-"})` : "أبناء الرحيبة"}`],
    ["تاريخ الميلاد", pendingRec.birthDate || "-", approvedRec.birthDate || "-"],
    ["تاريخ الاستشهاد", pendingRec.martyrdomDate || "-", approvedRec.martyrdomDate || "-"],
    ["المكان / المعتقل", pendingRec.martyrdomPlace || "-", approvedRec.martyrdomPlace || "-"],
    ["المعركة", pendingRec.battle || "-", approvedRec.battle || "-"],
    ["السبب", pendingRec.cause || "-", approvedRec.cause || "-"],
    ["السيرة / القصة", pendingRec.story || "لا توجد قصة", approvedRec.story || "لا توجد قصة"]
  ];

  compareModalBody.innerHTML = `
    <div class="compare-photos-row">
      <div class="compare-photo-card">
        <strong>الطلب المعلق الجديد</strong>
        ${pPhoto ? `<img src="${escapeHtml(pPhoto)}" alt="صورة الطلب المعلق" />` : '<div class="field-hint">بدون صورة</div>'}
      </div>
      <div class="compare-photo-card">
        <strong>السجل المعتمد الحالي</strong>
        ${aPhoto ? `<img src="${escapeHtml(aPhoto)}" alt="صورة السجل المعتمد" />` : '<div class="field-hint">بدون صورة</div>'}
      </div>
    </div>
    <table class="compare-table">
      <thead>
        <tr>
          <th>الحقل</th>
          <th>الطلب المعلق</th>
          <th>السجل المعتمد</th>
        </tr>
      </thead>
      <tbody>
        ${rows
          .map(([label, pVal, aVal]) => {
            const isDiff = String(pVal).trim() !== String(aVal).trim();
            return `
              <tr class="${isDiff ? "compare-diff" : ""}">
                <td class="field-col">${escapeHtml(label)}</td>
                <td>${escapeHtml(pVal)}</td>
                <td>${escapeHtml(aVal)}</td>
              </tr>
            `;
          })
          .join("")}
      </tbody>
    </table>
  `;

  compareModal.classList.add("active");
  document.body.style.overflow = "hidden";
  if (releaseCompareTrap) releaseCompareTrap();
  releaseCompareTrap = activateFocusTrap(compareModal);
}

function closeCompareModal() {
  if (!compareModal) return;
  compareModal.classList.remove("active");
  if (releaseCompareTrap) { releaseCompareTrap(); releaseCompareTrap = null; }
  document.body.style.overflow = "";
  comparePendingRecord = null;
  compareApprovedRecord = null;
}

if (closeCompareModalBtn) closeCompareModalBtn.addEventListener("click", closeCompareModal);
if (cancelCompareBtn) cancelCompareBtn.addEventListener("click", closeCompareModal);
if (compareModal) {
  compareModal.addEventListener("click", (e) => {
    if (e.target === compareModal) closeCompareModal();
  });
}
if (confirmMergeFromCompareBtn) {
  confirmMergeFromCompareBtn.addEventListener("click", async () => {
    if (!comparePendingRecord || !compareApprovedRecord) return;
    const pId = comparePendingRecord.id;
    const aId = compareApprovedRecord.id;
    closeCompareModal();
    const mergeBtn = recordsContainer.querySelector(`button[data-action="merge"][data-id="${pId}"][data-dup-id="${aId}"]`);
    if (mergeBtn) mergeBtn.click();
  });
}

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (compareModal && compareModal.classList.contains("active")) closeCompareModal();
    else if (battlesManager.isBattlesModalOpen()) battlesManager.closeBattlesManager();
    else if (statsInfographic.isStatsModalOpen()) statsInfographic.closeStatsCardModal();
    else if (editorApi.isEditorOpen()) editorApi.closeEditor();
  }
});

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

/* === مؤشر اكتمال الأرشيف وتقارير النواقص === */
function renderCompletionPanel() {
  if (!completionRatePill || !completionBarFill || !completionChips) return;
  const stats = calculateArchiveCompletionStats(approvedList);
  completionRatePill.textContent = `${stats.completionRate}% (${stats.completeCount} من ${stats.total} مكتمل)`;
  completionBarFill.style.width = `${stats.completionRate}%`;

  const currentMissing = adminMissingFilter ? adminMissingFilter.value : "";
  const items = [
    { key: "photo", label: `نقص صورة: ${stats.missingPhotoCount}` },
    { key: "story", label: `نقص سيرة: ${stats.missingStoryCount}` },
    { key: "martyrdomDate", label: `نقص تاريخ الاستشهاد: ${stats.missingDateCount}` },
    { key: "birthDate", label: `نقص الميلاد: ${stats.missingBirthCount}` },
    { key: "place", label: `نقص المكان/المعتقل: ${stats.missingPlaceCount}` },
    { key: "battle", label: `نقص المعركة: ${stats.missingBattleCount}` },
    { key: "originTown", label: `نقص البلدة (للضيوف): ${stats.missingOriginCount}` }
  ];

  completionChips.innerHTML = items
    .map(
      (it) =>
        `<button type="button" class="completion-chip-btn${activeTab === "approved" && currentMissing === it.key ? " active" : ""}" data-missing-chip="${escapeHtml(it.key)}">${escapeHtml(it.label)}</button>`
    )
    .join("");

  completionChips.querySelectorAll("[data-missing-chip]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const picked = btn.dataset.missingChip;
      if (activeTab !== "approved") {
        setActiveTab("approved");
      }
      if (adminMissingFilter) {
        adminMissingFilter.value = adminMissingFilter.value === picked ? "" : picked;
      }
      renderCompletionPanel();
      renderRecords();
    });
  });
}

if (copyMissingReportBtn) {
  copyMissingReportBtn.addEventListener("click", async () => {
    const report = buildMissingReportText(approvedList);
    try {
      await navigator.clipboard.writeText(report);
      showToast("تم نسخ ملخص وتقرير النواقص إلى الحافظة.");
    } catch {
      showToast("تعذر النسخ التلقائي، استخدم زر تصدير التقرير (TXT).", true);
    }
  });
}

if (exportMissingReportBtn) {
  exportMissingReportBtn.addEventListener("click", () => {
    const report = buildMissingReportText(approvedList);
    const blob = new Blob(["\uFEFF" + report], { type: "text/plain;charset=utf-8;" });
    downloadBlob(blob, `ruhaybah-missing-report-${getDateStamp()}.txt`);
    showToast("تم تصدير تقرير النواقص بنجاح.");
  });
}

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
  renderCompletionPanel();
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
        editorApi.openEditor("edit_approved", martyr, req);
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
  const missingFilter = adminMissingFilter ? adminMissingFilter.value : "";
  const auditFilter = adminAuditFilter ? adminAuditFilter.value : "";

  const filtered = sourceList.filter((item) => {
    const cat = item.category || "native";
    const matchesCat =
      catFilter === "all" ||
      (catFilter === "detained" ? isDetentionVictim(item) : cat === catFilter);
    if (!matchesCat) return false;

    if (missingFilter && !hasMissingField(item, missingFilter)) {
      return false;
    }

    const st = String(item.auditStatus || "").trim();
    if (auditFilter === "none" && st) return false;
    if (auditFilter && auditFilter !== "none" && st !== auditFilter) return false;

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

      const auditInfo = AUDIT_STATUS_MAP[item.auditStatus] || null;
      const auditTag = auditInfo
        ? `<span class="badge-tag ${auditInfo.cls}">تدقيق: ${escapeHtml(auditInfo.label)}</span>`
        : "";

      const r2Tag = item.photoUrl ? `<span class="badge-tag badge-r2">صورة R2</span>` : "";
      const tgTag = activeTab === "pending" && item.notifyMethod === "telegram"
        ? `<span class="badge-tag badge-tg">إشعار تيليجرام</span>`
        : "";

      const missingTags = missingFilter
        ? getMissingFields(item)
            .map((m) => `<span class="badge-tag badge-missing">${escapeHtml(m.label)}</span>`)
            .join("")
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

      const compareBtn =
        activeTab === "pending" && dupMatch
          ? `<button class="btn btn-secondary btn-sm" data-action="compare" data-id="${escapeHtml(item.id)}" data-dup-id="${escapeHtml(dupMatch.id)}">مقارنة سريعة</button>`
          : "";

      const mergeBtn =
        activeTab === "pending" && dupMatch
          ? `<button class="btn btn-merge btn-sm" data-action="merge" data-id="${escapeHtml(item.id)}" data-dup-id="${escapeHtml(dupMatch.id)}">دمج التكرار</button>`
          : "";

      const curAudit = item.auditStatus || "";
      const quickAuditSelectHtml = activeTab === "approved"
        ? `
          <select class="quick-audit-select" data-quick-audit-id="${escapeHtml(item.id)}" aria-label="تحديث حالة التدقيق">
            <option value="" ${curAudit === "" ? "selected" : ""}>حالة التدقيق: بدون</option>
            <option value="verified_final" ${curAudit === "verified_final" ? "selected" : ""}>مدقّق نهائياً</option>
            <option value="verified_family" ${curAudit === "verified_family" ? "selected" : ""}>مؤكد من الأهل</option>
            <option value="needs_date" ${curAudit === "needs_date" ? "selected" : ""}>بحاجة لمراجعة تاريخ</option>
            <option value="needs_photo" ${curAudit === "needs_photo" ? "selected" : ""}>بانتظار صورة أوضح</option>
            <option value="needs_info" ${curAudit === "needs_info" ? "selected" : ""}>بحاجة لاستكمال بيانات</option>
          </select>
        `
        : "";

      return `
        <article class="record-card">
          <div class="record-thumb">${thumbHtml}</div>

          <div class="record-info">
            ${dupHtml}
            <div class="badge-row">${catTag}${roleTag}${detainedTag}${auditTag}${r2Tag}${tgTag}${missingTags}</div>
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
            ${compareBtn}
            ${mergeBtn}
            ${contactBtnsHtml}
            ${quickAuditSelectHtml}
            <button class="btn btn-edit btn-sm" data-action="edit" data-id="${escapeHtml(item.id)}">تعديل</button>
            <button class="btn btn-delete btn-sm" data-action="delete" data-id="${escapeHtml(item.id)}">حذف</button>
          </div>
        </article>
      `;
    })
    .join("");

  recordsContainer.querySelectorAll("select[data-quick-audit-id]").forEach((sel) => {
    sel.addEventListener("change", async () => {
      const mId = sel.dataset.quickAuditId;
      const newStatus = sel.value;
      sel.disabled = true;
      try {
        await update(ref(db, `martyrs/${mId}`), {
          auditStatus: newStatus,
          updatedAt: Date.now()
        });
        showToast("تم تحديث حالة التدقيق للسجل.");
      } catch (err) {
        showToast("تعذر تحديث حالة التدقيق: " + (err.message || ""), true);
        sel.disabled = false;
      }
    });
  });

  recordsContainer.querySelectorAll("button[data-action]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.id;
      const action = btn.dataset.action;
      const currentList = activeTab === "pending" ? pendingList : approvedList;
      const record = currentList.find((r) => r.id === id);
      if (!record) return;

      if (action === "compare") {
        const dupId = btn.dataset.dupId;
        const existing = approvedList.find((r) => r.id === dupId);
        if (!existing) {
          showToast("لم يعثر على السجل المعتمد للمقارنة.", true);
          return;
        }
        openCompareModal(record, existing);
        return;
      }

      if (action === "edit") {
        editorApi.openEditor(activeTab === "pending" ? "edit_pending" : "edit_approved", record);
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
            auditStatus: pick(record.auditStatus, existing.auditStatus),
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
            auditStatus: cleanPublicData.auditStatus || "",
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
  const hideFilters = tab === "corrections" || tab === "tributes";
  adminCategoryFilter.style.display = hideFilters ? "none" : "block";
  if (adminMissingFilter) adminMissingFilter.style.display = hideFilters ? "none" : "block";
  if (adminAuditFilter) adminAuditFilter.style.display = hideFilters ? "none" : "block";
  renderCompletionPanel();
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
if (adminMissingFilter) {
  adminMissingFilter.addEventListener("change", () => {
    renderCompletionPanel();
    renderRecords();
  });
}
if (adminAuditFilter) {
  adminAuditFilter.addEventListener("change", renderRecords);
}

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
      if (editorApi.isEditorOpen()) {
        editorApi.renderEditorFamilyLinks();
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
