import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getDatabase, ref, onValue, get, push, set } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import { initStudioAndExport } from "/studio-export.js";

const martyrsContainer = document.getElementById("martyrsContainer");

/* === 1. أداة التحكم بحجم الخط (أ- / أ / أ+) === */
const FONT_SCALES = ["sm", "md", "lg"];
const fontDecBtn = document.getElementById("fontDecBtn");
const fontResetBtn = document.getElementById("fontResetBtn");
const fontIncBtn = document.getElementById("fontIncBtn");

function getCurrentFontScale() {
  const attr = document.documentElement.getAttribute("data-font-scale");
  return FONT_SCALES.includes(attr) ? attr : "sm";
}

function applyFontScale(scale) {
  const valid = FONT_SCALES.includes(scale) ? scale : "sm";
  if (valid === "sm") {
    document.documentElement.removeAttribute("data-font-scale");
  } else {
    document.documentElement.setAttribute("data-font-scale", valid);
  }
  try {
    localStorage.setItem("ruhaybah_font_scale", valid);
  } catch {}

  const idx = FONT_SCALES.indexOf(valid);
  fontDecBtn.disabled = idx === 0;
  fontIncBtn.disabled = idx === FONT_SCALES.length - 1;
  fontResetBtn.classList.toggle("active", valid === "sm");
  fontIncBtn.classList.toggle("active", valid === "md" || valid === "lg");
}

fontDecBtn.addEventListener("click", () => {
  const idx = FONT_SCALES.indexOf(getCurrentFontScale());
  if (idx > 0) applyFontScale(FONT_SCALES[idx - 1]);
});

fontResetBtn.addEventListener("click", () => applyFontScale("sm"));

fontIncBtn.addEventListener("click", () => {
  const idx = FONT_SCALES.indexOf(getCurrentFontScale());
  if (idx < FONT_SCALES.length - 1) applyFontScale(FONT_SCALES[idx + 1]);
});

applyFontScale(getCurrentFontScale());

/* === 2. تثبيت التطبيق (PWA) وتسجيل Service Worker === */
const installAppBtn = document.getElementById("installAppBtn");
const iosInstallModal = document.getElementById("iosInstallModal");
const closeIosInstallBtn = document.getElementById("closeIosInstallBtn");
const okIosInstallBtn = document.getElementById("okIosInstallBtn");

let deferredInstallPrompt = null;
const isStandalone =
  window.matchMedia("(display-mode: standalone)").matches ||
  window.navigator.standalone === true;

const isIosDevice =
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

if (!isStandalone && isIosDevice) {
  installAppBtn.classList.add("visible");
}

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  if (!isStandalone) {
    installAppBtn.classList.add("visible");
  }
});

window.addEventListener("appinstalled", () => {
  deferredInstallPrompt = null;
  installAppBtn.classList.remove("visible");
});

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}

if (!window.FIREBASE_CONFIG || !window.FIREBASE_CONFIG.databaseURL) {
  martyrsContainer.setAttribute("aria-busy", "false");
  martyrsContainer.innerHTML =
    '<div class="empty-box">تعذّر قراءة إعدادات Firebase من ملف firebase-config.js، يرجى التحقق من الملف.</div>';
  throw new Error("Missing window.FIREBASE_CONFIG");
}

const app = initializeApp(window.FIREBASE_CONFIG);
const db = getDatabase(app);
const martyrsRef = ref(db, "martyrs");
const pendingRef = ref(db, "pending_martyrs");
const correctionsRef = ref(db, "correction_requests");
const pendingTributesRef = ref(db, "pending_tributes");

const TURNSTILE_SITE_KEY = String(window.TURNSTILE_SITE_KEY || "").trim();
const TELEGRAM_BOT_USERNAME = String(window.TELEGRAM_BOT_USERNAME || "ruhaybah_martyrs_bot")
  .trim()
  .replace(/^@+/, "");

const PAGE_SIZE = 24;
const WALL_PAGE_SIZE = 48;

let allMartyrs = [];
let selectedCategory = "all";
let needsCompletionOnly = false;
let viewMode = "cards";
try {
  const savedView = localStorage.getItem("ruhaybah_view_mode");
  if (savedView === "wall" || savedView === "cards") viewMode = savedView;
} catch {}
let currentSpotlightId = "";
let visibleLimit = viewMode === "wall" ? WALL_PAGE_SIZE : PAGE_SIZE;
let deepLinkHandled = false;
let isSubmitting = false;
let isSubmittingCorrection = false;
let isSubmittingTribute = false;
let currentDetailItem = null;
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

const photoCache = new Map();
const tributesCache = new Map();

const searchInput = document.getElementById("searchInput");
const yearFilter = document.getElementById("yearFilter");
const battleFilter = document.getElementById("battleFilter");
const sortFilter = document.getElementById("sortFilter");
const resultsCountText = document.getElementById("resultsCountText");
const resetFiltersBtn = document.getElementById("resetFiltersBtn");
const guestBanner = document.getElementById("guestBanner");
const onThisDayBanner = document.getElementById("onThisDayBanner");
const onThisDayList = document.getElementById("onThisDayList");
const timelineSection = document.getElementById("timelineSection");
const timelineBars = document.getElementById("timelineBars");
const loadMoreWrap = document.getElementById("loadMoreWrap");
const loadMoreBtn = document.getElementById("loadMoreBtn");
const filtersAnchor = document.getElementById("filtersAnchor");
const categoryButtons = document.querySelectorAll(".cat-btn");

const filtersPopoverBtn = document.getElementById("filtersPopoverBtn");
const filtersPopover = document.getElementById("filtersPopover");
const activeFiltersBadge = document.getElementById("activeFiltersBadge");
const archiveToolsPopoverBtn = document.getElementById("archiveToolsPopoverBtn");
const archiveToolsPopover = document.getElementById("archiveToolsPopover");

const memorySpotlight = document.getElementById("memorySpotlight");
const needsHelpBtn = document.getElementById("needsHelpBtn");
const needsHelpCount = document.getElementById("needsHelpCount");
const incompleteBanner = document.getElementById("incompleteBanner");
const openBattlesIndexBtn = document.getElementById("openBattlesIndexBtn");
const battlesIndexCount = document.getElementById("battlesIndexCount");
const statBattlesCard = document.getElementById("statBattlesCard");
const viewCardsBtn = document.getElementById("viewCardsBtn");
const viewWallBtn = document.getElementById("viewWallBtn");
const battlesModal = document.getElementById("battlesModal");
const closeBattlesModalBtn = document.getElementById("closeBattlesModalBtn");
const battlesSearchInput = document.getElementById("battlesSearchInput");
const battlesIndexList = document.getElementById("battlesIndexList");
const fullNameInput = document.getElementById("fullName");
const duplicateWarningBox = document.getElementById("duplicateWarningBox");

const onThisDayTitle = document.getElementById("onThisDayTitle");
const exportBookletBtn = document.getElementById("exportBookletBtn");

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
const causeSelect = document.getElementById("cause");

const detailModal = document.getElementById("detailModal");
const closeDetailModalBtn = document.getElementById("closeDetailModalBtn");
const detailName = document.getElementById("detailName");
const detailContent = document.getElementById("detailContent");

const correctionModal = document.getElementById("correctionModal");
const closeCorrectionModalBtn = document.getElementById("closeCorrectionModalBtn");
const cancelCorrectionBtn = document.getElementById("cancelCorrectionBtn");
const correctionTargetBanner = document.getElementById("correctionTargetBanner");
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

const methodologyModal = document.getElementById("methodologyModal");
const openMethodologyBtn = document.getElementById("openMethodologyBtn");
const footerMethodologyBtn = document.getElementById("footerMethodologyBtn");
const closeMethodologyBtn = document.getElementById("closeMethodologyBtn");

let studioApi = {
  openCardStudio: () => {},
  closeCardStudio: () => {},
  openBookletModal: () => {},
  closeBookletModal: () => {},
  printSingleMartyrA4: async () => {}
};

function setToolbarPopover(targetName) {
  const openFilters = targetName === "filters";
  const openTools = targetName === "tools";
  if (filtersPopover && filtersPopoverBtn) {
    filtersPopover.classList.toggle("open", openFilters);
    filtersPopoverBtn.setAttribute("aria-expanded", openFilters ? "true" : "false");
  }
  if (archiveToolsPopover && archiveToolsPopoverBtn) {
    archiveToolsPopover.classList.toggle("open", openTools);
    archiveToolsPopoverBtn.setAttribute("aria-expanded", openTools ? "true" : "false");
  }
}

if (filtersPopoverBtn && filtersPopover) {
  filtersPopoverBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const isOpen = filtersPopover.classList.contains("open");
    setToolbarPopover(isOpen ? "" : "filters");
  });
}

if (archiveToolsPopoverBtn && archiveToolsPopover) {
  archiveToolsPopoverBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const isOpen = archiveToolsPopover.classList.contains("open");
    setToolbarPopover(isOpen ? "" : "tools");
  });
}

document.addEventListener("click", (e) => {
  const inFilters = e.target.closest("#filtersPopover") || e.target.closest("#filtersPopoverBtn");
  const inTools = e.target.closest("#archiveToolsPopover") || e.target.closest("#archiveToolsPopoverBtn");
  if (!inFilters && !inTools) {
    setToolbarPopover("");
  }
  const inDetailShare = e.target.closest("#shareOptionsPopover") || e.target.closest("#shareMenuTriggerBtn");
  const inDetailEdit = e.target.closest("#editOptionsPopover") || e.target.closest("#editMenuTriggerBtn");
  if (!inDetailShare && !inDetailEdit) {
    document.getElementById("shareOptionsPopover")?.classList.remove("open");
    document.getElementById("shareMenuTriggerBtn")?.setAttribute("aria-expanded", "false");
    document.getElementById("editOptionsPopover")?.classList.remove("open");
    document.getElementById("editMenuTriggerBtn")?.setAttribute("aria-expanded", "false");
  }
});

function syncActiveFiltersBadge() {
  if (!activeFiltersBadge) return;
  let count = 0;
  if (yearFilter && yearFilter.value) count += 1;
  if (battleFilter && battleFilter.value) count += 1;
  if (sortFilter && sortFilter.value !== "created_desc") count += 1;
  if (needsCompletionOnly) count += 1;
  activeFiltersBadge.textContent = count;
  activeFiltersBadge.classList.toggle("visible", count > 0);
}

function updateBodyScrollLock() {
  const anyOpen =
    addModal.classList.contains("active") ||
    detailModal.classList.contains("active") ||
    correctionModal.classList.contains("active") ||
    methodologyModal.classList.contains("active") ||
    iosInstallModal.classList.contains("active") ||
    battlesModal.classList.contains("active") ||
    Boolean(document.getElementById("cardStudioModal")?.classList.contains("active")) ||
    Boolean(document.getElementById("bookletModal")?.classList.contains("active")) ||
    tributeModal.classList.contains("active");
  document.body.style.overflow = anyOpen ? "hidden" : "";
}

function openIosInstallModal() {
  iosInstallModal.classList.add("active");
  updateBodyScrollLock();
}

function closeIosInstallModal() {
  iosInstallModal.classList.remove("active");
  updateBodyScrollLock();
}

installAppBtn.addEventListener("click", async () => {
  if (deferredInstallPrompt) {
    deferredInstallPrompt.prompt();
    const choice = await deferredInstallPrompt.userChoice.catch(() => null);
    deferredInstallPrompt = null;
    if (choice && choice.outcome === "accepted") {
      installAppBtn.classList.remove("visible");
    }
    return;
  }
  if (isIosDevice) {
    openIosInstallModal();
  }
});

closeIosInstallBtn.addEventListener("click", closeIosInstallModal);
okIosInstallBtn.addEventListener("click", closeIosInstallModal);
iosInstallModal.addEventListener("click", (e) => {
  if (e.target === iosInstallModal) closeIosInstallModal();
});

const placeholderFlagSvg = `
  <div class="photo-placeholder-flag" aria-hidden="true">
    <svg viewBox="0 0 90 60" xmlns="http://www.w3.org/2000/svg">
      <rect width="90" height="20" y="0" fill="#007a3d" />
      <rect width="90" height="20" y="20" fill="#f5f7f5" />
      <rect width="90" height="20" y="40" fill="#141414" />
      <g fill="#c9302c">
        <polygon points="22,23.5 23.53,27.9 28.18,27.99 24.47,30.8 25.82,35.26 22,32.6 18.18,35.26 19.53,30.8 15.82,27.99 20.47,27.9" />
        <polygon points="45,23.5 46.53,27.9 51.18,27.99 47.47,30.8 48.82,35.26 45,32.6 41.18,35.26 42.53,30.8 38.82,27.99 43.47,27.9" />
        <polygon points="68,23.5 69.53,27.9 74.18,27.99 70.47,30.8 71.82,35.26 68,32.6 64.18,35.26 65.53,30.8 61.82,27.99 66.47,27.9" />
      </g>
    </svg>
  </div>
  <span>لا توجد صورة مرفقة</span>
`;

function escapeHtml(text) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isFemale(item) {
  return Boolean(item && item.gender === "female");
}

function martyrTitle(item) {
  return isFemale(item) ? "الشهيدة" : "الشهيد";
}

function normalizeDigits(str) {
  return String(str || "").replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
}

function normalizeArabic(text) {
  return normalizeDigits(text)
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

const CORE_BATTLES = [
  "معركة الخضوع لله",
  "معركة السبت الأبيض",
  "معركة مهين",
  "معركة المحسا",
  "معركة القصاص العادل"
];

function canonicalBattleKey(raw) {
  let norm = normalizeArabic(raw || "");
  if (!norm) return "";
  norm = norm
    .replace(/^(معركه|معارك|جبهه|غزوه|تحرير|اقتحام)\s+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return norm;
}

function getBattleDisplayMap(approvedMartyrs) {
  const groups = new Map();
  approvedMartyrs.forEach((m) => {
    const clean = String(m.battle || "").trim();
    const key = canonicalBattleKey(clean);
    if (!key) return;
    if (!groups.has(key)) groups.set(key, new Map());
    const variants = groups.get(key);
    variants.set(clean, (variants.get(clean) || 0) + 1);
  });

  const displayMap = new Map();
  groups.forEach((variants, key) => {
    const sorted = Array.from(variants.entries()).sort((a, b) => {
      const aPref = a[0].startsWith("معركة ") ? 1 : 0;
      const bPref = b[0].startsWith("معركة ") ? 1 : 0;
      if (aPref !== bPref) return bPref - aPref;
      return b[1] - a[1];
    });
    displayMap.set(key, sorted[0][0]);
  });
  return displayMap;
}

function extractYear(dateStr) {
  const clean = normalizeDigits(dateStr).trim();
  const match = clean.match(/\b(19|20)\d{2}\b/);
  return match ? match[0] : "";
}

function parseDateParts(dateStr) {
  const clean = normalizeDigits(dateStr).trim();
  const fullMatch = clean.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (fullMatch) {
    return {
      year: Number(fullMatch[1]),
      month: Number(fullMatch[2]),
      day: Number(fullMatch[3]),
      hasFull: true
    };
  }
  const yr = extractYear(clean);
  if (yr) {
    return { year: Number(yr), month: null, day: null, hasFull: false };
  }
  return null;
}

function parseSortableTimestamp(dateStr) {
  const p = parseDateParts(dateStr);
  if (!p) return 0;
  const m = p.month ? p.month - 1 : 0;
  const d = p.day || 1;
  return new Date(p.year, m, d).getTime();
}

function calculateAgeAtMartyrdom(birthStr, martyrdomStr) {
  const b = parseDateParts(birthStr);
  const m = parseDateParts(martyrdomStr);
  if (!b || !m) return "";
  let age = m.year - b.year;
  if (b.hasFull && m.hasFull) {
    if (m.month < b.month || (m.month === b.month && m.day < b.day)) {
      age -= 1;
    }
    if (age < 0 || age > 115) return "";
    return `${age} سنة`;
  }
  if (age < 0 || age > 115) return "";
  return `نحو ${age} سنة`;
}

/* === دوال اختيار طريقة الإشعار ورابط تفعيل تيليجرام === */
function buildTelegramStartUrl(kind, recordId) {
  const prefixMap = {
    new_martyr: "n",
    correction: "c",
    tribute: "t"
  };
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
  if (isDetained) {
    if (battleInputEl) battleInputEl.value = "";
    martyrdomPlaceLabel.textContent = "السجن أو الفرع الأمني *";
    martyrdomPlaceInput.placeholder = "اختر أو اكتب اسم السجن أو الفرع (مثل: صيدنايا، فرع 215...)";
    martyrdomPlaceInput.setAttribute("list", "detentionPlacesList");
  } else {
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

categoryButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    categoryButtons.forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    selectedCategory = btn.dataset.category;
    visibleLimit = getDefaultPageSize();
    guestBanner.classList.toggle("visible", selectedCategory === "guest");
    renderMartyrs();
  });
});

async function fetchFullPhoto(item) {
  if (item.photoUrl) return item.photoUrl;
  if (photoCache.has(item.id)) return photoCache.get(item.id);
  if (item.hasPhoto) {
    try {
      const snap = await get(ref(db, `martyr_photos/${item.id}`));
      const val = snap.val();
      if (typeof val === "string" && val) {
        photoCache.set(item.id, val);
        return val;
      }
    } catch {
      // تجاهل والعودة للصورة الاحتياطية
    }
  }
  const fallback = item.photo || item.thumbUrl || item.thumb || "";
  if (fallback) photoCache.set(item.id, fallback);
  return fallback;
}

/* === وظائف التصفية والعرض والذاكرة === */
function isMissingPhoto(item) {
  return !(item.photoUrl || item.thumbUrl || item.thumb || item.photo || item.hasPhoto);
}

function isMissingStory(item) {
  return !(item.story && String(item.story).trim().length >= 15);
}

function needsCompletion(item) {
  return isMissingPhoto(item) || isMissingStory(item);
}

function formatMartyrsCountAr(n) {
  if (n === 1) return "شهيد واحد";
  if (n === 2) return "شهيدان";
  if (n >= 3 && n <= 10) return `${n} شهداء`;
  return `${n} شهيداً`;
}

function getDefaultPageSize() {
  return viewMode === "wall" ? WALL_PAGE_SIZE : PAGE_SIZE;
}

function applyViewMode(mode, shouldRender = true) {
  viewMode = mode === "wall" ? "wall" : "cards";
  try {
    localStorage.setItem("ruhaybah_view_mode", viewMode);
  } catch {}
  viewCardsBtn.classList.toggle("active", viewMode === "cards");
  viewCardsBtn.setAttribute("aria-pressed", viewMode === "cards" ? "true" : "false");
  viewWallBtn.classList.toggle("active", viewMode === "wall");
  viewWallBtn.setAttribute("aria-pressed", viewMode === "wall" ? "true" : "false");
  martyrsContainer.classList.toggle("wall-view", viewMode === "wall");
  if (shouldRender && allMartyrs.length > 0) {
    visibleLimit = Math.max(visibleLimit, getDefaultPageSize());
    renderMartyrs();
  }
}

viewCardsBtn.addEventListener("click", () => {
  applyViewMode("cards", true);
  setToolbarPopover("");
});
viewWallBtn.addEventListener("click", () => {
  applyViewMode("wall", true);
  setToolbarPopover("");
});
applyViewMode(viewMode, false);

function truncateText(text, maxLen = 185) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return clean;
  const cut = clean.slice(0, maxLen);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > maxLen * 0.6 ? cut.slice(0, lastSpace) : cut) + "…";
}

function pickSpotlightMartyr(approvedMartyrs, forceChange = false) {
  if (!approvedMartyrs.length) return null;
  if (!forceChange && currentSpotlightId) {
    const existing = approvedMartyrs.find((m) => m.id === currentSpotlightId);
    if (existing) return existing;
  }

  const pool = approvedMartyrs.filter((m) => m.id !== currentSpotlightId);
  const candidates = pool.length ? pool : approvedMartyrs;
  if (!forceChange) {
    const rich = candidates.filter((m) => !isMissingStory(m) || !isMissingPhoto(m));
    if (rich.length) {
      return rich[Math.floor(Math.random() * rich.length)];
    }
  }
  return candidates[Math.floor(Math.random() * candidates.length)];
}

function renderMemorySpotlight(approvedMartyrs, forceChange = false) {
  const item = pickSpotlightMartyr(approvedMartyrs, forceChange);
  if (!item) {
    memorySpotlight.classList.remove("visible");
    memorySpotlight.innerHTML = "";
    return;
  }

  currentSpotlightId = item.id;
  const thumbSrc = item.thumbUrl || item.photoUrl || item.thumb || item.photo || "";
  const thumbInner = thumbSrc
    ? `<img src="${escapeHtml(thumbSrc)}" alt="${escapeHtml(item.fullName)}" loading="lazy" />`
    : `<div class="photo-placeholder-flag" aria-hidden="true"><svg viewBox="0 0 90 60" xmlns="http://www.w3.org/2000/svg"><rect width="90" height="20" y="0" fill="#007a3d" /><rect width="90" height="20" y="20" fill="#f5f7f5" /><rect width="90" height="20" y="40" fill="#141414" /><g fill="#c9302c"><polygon points="22,23.5 23.53,27.9 28.18,27.99 24.47,30.8 25.82,35.26 22,32.6 18.18,35.26 19.53,30.8 15.82,27.99 20.47,27.9" /><polygon points="45,23.5 46.53,27.9 51.18,27.99 47.47,30.8 48.82,35.26 45,32.6 41.18,35.26 42.53,30.8 38.82,27.99 43.47,27.9" /><polygon points="68,23.5 69.53,27.9 74.18,27.99 70.47,30.8 71.82,35.26 68,32.6 64.18,35.26 65.53,30.8 61.82,27.99 66.47,27.9" /></g></svg></div>`;

  const metaParts = [
    item.martyrdomDate ? `${isFemale(item) ? "استُشهدت" : "استُشهد"} في ${item.martyrdomDate}` : "",
    item.martyrdomPlace || "",
    item.battle ? `معركة ${item.battle}` : ""
  ].filter(Boolean);

  const fallbackSummary = item.category === "guest"
    ? `${isFemale(item) ? "ارتقت" : "ارتقى"} على ثرى مدينة الرحيبة${item.originTown ? ` من أبناء ${item.originTown}` : ""}، سجلّ توثيقي يحفظ ${isFemale(item) ? "ذكراها" : "ذكراه"} العطرة.`
    : `من أبناء مدينة الرحيبة الذين بذلوا أرواحهم دفاعاً عن أرضهم وأهلهم، نسأل الله أن ${isFemale(item) ? "يتقبلها" : "يتقبله"} في عليين.`;

  const excerptText = item.story && item.story.trim()
    ? `«${truncateText(item.story, 185)}»`
    : fallbackSummary;

  const shuffleHtml = approvedMartyrs.length > 1
    ? `<button id="shuffleMemoryBtn" class="memory-shuffle-btn" type="button" title="عرض سجل آخر من الذاكرة">سجل آخر ↻</button>`
    : "";

  memorySpotlight.classList.add("visible");
  memorySpotlight.innerHTML = `
    <div id="memoryThumbBtn" class="memory-thumb" role="button" tabindex="0" aria-label="عرض سيرة ${martyrTitle(item)} ${escapeHtml(item.fullName)}">
      ${thumbInner}
    </div>
    <div class="memory-body">
      <div class="memory-top-row">
        <span class="memory-kicker">${isFemale(item) ? "شهيدة من الذاكرة" : "شهيد من الذاكرة"}</span>
        ${shuffleHtml}
      </div>
      <div class="memory-name-line">
        <span class="memory-name">${martyrTitle(item)} ${escapeHtml(item.fullName)}${item.nickname ? ` (${escapeHtml(item.nickname)})` : ""}</span>
        ${metaParts.length ? `<span class="memory-meta">${escapeHtml(metaParts.join(" • "))}</span>` : ""}
      </div>
      <div class="memory-excerpt">${escapeHtml(excerptText)}</div>
    </div>
    <div class="memory-cta-col">
      <button id="openMemoryDetailBtn" class="btn btn-sm" type="button">اقرأ السيرة</button>
    </div>
  `;

  const openSpotlight = () => openDetailModal(item, true);
  document.getElementById("openMemoryDetailBtn").addEventListener("click", openSpotlight);
  const thumbBtn = document.getElementById("memoryThumbBtn");
  thumbBtn.addEventListener("click", openSpotlight);
  thumbBtn.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      openSpotlight();
    }
  });

  const shuffleBtn = document.getElementById("shuffleMemoryBtn");
  if (shuffleBtn) {
    shuffleBtn.addEventListener("click", () => renderMemorySpotlight(allMartyrs, true));
  }
}

function updateToolbarCounts(approvedMartyrs) {
  const incompleteTotal = approvedMartyrs.filter(needsCompletion).length;
  needsHelpCount.textContent = incompleteTotal;

  const battlesSet = new Set();
  approvedMartyrs.forEach((item) => {
    const key = canonicalBattleKey(item.battle);
    if (key) battlesSet.add(key);
  });
  battlesIndexCount.textContent = battlesSet.size;
}

function buildBattlesSummary(approvedMartyrs) {
  const displayMap = getBattleDisplayMap(approvedMartyrs);
  const map = new Map();

  approvedMartyrs.forEach((item) => {
    const key = canonicalBattleKey(item.battle);
    if (!key) return;
    const displayName = displayMap.get(key) || item.battle.trim();
    if (!map.has(key)) {
      map.set(key, { key, name: displayName, count: 0, years: [] });
    }
    const entry = map.get(key);
    entry.count += 1;
    const yr = extractYear(item.martyrdomDate);
    if (yr) entry.years.push(Number(yr));
  });

  return Array.from(map.values())
    .map((b) => {
      let span = "تاريخ غير محدد";
      if (b.years.length > 0) {
        const minY = Math.min(...b.years);
        const maxY = Math.max(...b.years);
        span = minY === maxY ? `سنة ${minY}` : `${minY} – ${maxY}`;
      }
      return { name: b.name, count: b.count, span };
    })
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "ar"));
}

function renderBattlesIndex() {
  const qNorm = normalizeArabic(battlesSearchInput.value);
  const summary = buildBattlesSummary(allMartyrs).filter((b) =>
    !qNorm || normalizeArabic(b.name).includes(qNorm)
  );

  if (summary.length === 0) {
    battlesIndexList.innerHTML =
      '<div class="empty-box" style="grid-column:1 / -1;">لا توجد معارك أو جبهات مطابقة حالياً.</div>';
    return;
  }

  battlesIndexList.innerHTML = summary
    .map((b) => `
      <button type="button" class="battle-item-btn" data-battle-pick="${escapeHtml(b.name)}">
        <div class="battle-item-top">
          <span class="battle-item-name">${escapeHtml(b.name)}</span>
          <span class="battle-item-count">${escapeHtml(formatMartyrsCountAr(b.count))}</span>
        </div>
        <div class="battle-item-meta">المدى الزمني: ${escapeHtml(b.span)}</div>
      </button>
    `)
    .join("");

  battlesIndexList.querySelectorAll("[data-battle-pick]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const picked = btn.dataset.battlePick;
      selectedCategory = "all";
      needsCompletionOnly = false;
      categoryButtons.forEach((b) => b.classList.toggle("active", b.dataset.category === "all"));
      guestBanner.classList.remove("visible");
      needsHelpBtn.classList.remove("active");
      needsHelpBtn.setAttribute("aria-pressed", "false");
      incompleteBanner.classList.remove("visible");

      yearFilter.value = "";
      battleFilter.value = picked;
      sortFilter.value = "date_asc";
      visibleLimit = getDefaultPageSize();

      closeBattlesModal();
      setToolbarPopover("");
      renderTimeline(allMartyrs);
      renderMartyrs();
      filtersAnchor.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });
}

function openBattlesModal() {
  setToolbarPopover("");
  battlesSearchInput.value = "";
  renderBattlesIndex();
  battlesModal.classList.add("active");
  updateBodyScrollLock();
}

function closeBattlesModal() {
  battlesModal.classList.remove("active");
  updateBodyScrollLock();
}

openBattlesIndexBtn.addEventListener("click", openBattlesModal);
statBattlesCard.addEventListener("click", openBattlesModal);
statBattlesCard.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    openBattlesModal();
  }
});
closeBattlesModalBtn.addEventListener("click", closeBattlesModal);
battlesModal.addEventListener("click", (e) => {
  if (e.target === battlesModal) closeBattlesModal();
});
battlesSearchInput.addEventListener("input", renderBattlesIndex);

needsHelpBtn.addEventListener("click", () => {
  needsCompletionOnly = !needsCompletionOnly;
  needsHelpBtn.classList.toggle("active", needsCompletionOnly);
  needsHelpBtn.setAttribute("aria-pressed", needsCompletionOnly ? "true" : "false");
  incompleteBanner.classList.toggle("visible", needsCompletionOnly);
  visibleLimit = getDefaultPageSize();
  setToolbarPopover("");
  renderMartyrs();
});

/* كشف التكرار التلقائي أثناء كتابة اسم الشهيد */
const STOP_NAME_TOKENS = new Set(["الشهيد", "ابو", "ام", "ابن", "بن", "عبد"]);

function tokenizeNameForMatch(normStr) {
  return normStr
    .split(" ")
    .filter((t) => t.length >= 2 && !STOP_NAME_TOKENS.has(t));
}

function findSimilarMartyrs(rawInput) {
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
      if (shared >= 2) {
        score = 45 + shared * 14;
      }
    } else if (qTokens.length === 1 && qTokens[0].length >= 4 && nameNorm.startsWith(qTokens[0])) {
      score = 30;
    }

    if (score >= 45) {
      scored.push({ item, score });
    }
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
      const target = allMartyrs.find((m) => m.id === btn.dataset.dupOpen);
      if (target) {
        closeAddModal();
        openDetailModal(target, true);
      }
    });
  });

  duplicateWarningBox.querySelectorAll("[data-dup-corr]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = allMartyrs.find((m) => m.id === btn.dataset.dupCorr);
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

function updateStats(approvedMartyrs) {
  const totalEl = document.getElementById("statTotalMartyrs");
  const guestEl = document.getElementById("statGuestMartyrs");
  const battlesEl = document.getElementById("statBattles");
  const rangeEl = document.getElementById("statYearRange");

  if (totalEl) totalEl.textContent = approvedMartyrs.length;

  const guestCount = approvedMartyrs.filter((item) => item.category === "guest").length;
  if (guestEl) guestEl.textContent = guestCount;

  const battlesSet = new Set();
  const years = [];

  approvedMartyrs.forEach((item) => {
    const key = canonicalBattleKey(item.battle);
    if (key) {
      battlesSet.add(key);
    }
    const yr = extractYear(item.martyrdomDate);
    if (yr) years.push(Number(yr));
  });

  if (battlesEl) battlesEl.textContent = battlesSet.size;

  if (rangeEl) {
    if (years.length === 0) {
      rangeEl.textContent = "-";
    } else {
      const minYear = Math.min(...years);
      const maxYear = Math.max(...years);
      rangeEl.textContent = minYear === maxYear ? `${minYear}` : `${minYear} - ${maxYear}`;
    }
  }
}

function renderTimeline(approvedMartyrs) {
  const counts = new Map();
  approvedMartyrs.forEach((item) => {
    const yr = extractYear(item.martyrdomDate);
    if (yr) counts.set(yr, (counts.get(yr) || 0) + 1);
  });

  if (counts.size === 0) {
    timelineSection.classList.remove("visible");
    timelineBars.innerHTML = "";
    return;
  }

  const sortedEntries = Array.from(counts.entries()).sort((a, b) => Number(a[0]) - Number(b[0]));
  const maxCount = Math.max(...sortedEntries.map(([, c]) => c), 1);
  const activeYear = yearFilter.value;

  timelineSection.classList.add("visible");
  timelineBars.innerHTML = sortedEntries
    .map(([yr, count]) => {
      const pct = Math.max(10, Math.round((count / maxCount) * 100));
      const isActive = activeYear === yr ? " active" : "";
      return `
        <button type="button" class="t-bar-btn${isActive}" data-timeline-year="${escapeHtml(yr)}" title="سنة ${escapeHtml(yr)}: ${count} شهيد">
          <span class="t-bar-count">${count}</span>
          <span class="t-bar-track"><span class="t-bar-fill" style="height:${pct}%"></span></span>
          <span class="t-bar-year">${escapeHtml(yr)}</span>
        </button>
      `;
    })
    .join("");

  timelineBars.querySelectorAll("[data-timeline-year]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const yr = btn.dataset.timelineYear;
      yearFilter.value = yearFilter.value === yr ? "" : yr;
      visibleLimit = getDefaultPageSize();
      renderTimeline(allMartyrs);
      renderMartyrs();
      filtersAnchor.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });
}

const ARABIC_MONTHS = [
  "كانون الثاني", "شباط", "آذار", "نيسان", "أيار", "حزيران",
  "تموز", "آب", "أيلول", "تشرين الأول", "تشرين الثاني", "كانون الأول"
];

let currentOtdMatches = [];
let currentFilteredMartyrs = [];

function getTodayArabicLabel() {
  const now = new Date();
  return `${now.getDate()} ${ARABIC_MONTHS[now.getMonth()]}`;
}

function renderOnThisDay(approvedMartyrs) {
  const now = new Date();
  const todayMonth = now.getMonth() + 1;
  const todayDay = now.getDate();

  const matches = approvedMartyrs
    .filter((item) => {
      const p = parseDateParts(item.martyrdomDate);
      return p && p.hasFull && p.month === todayMonth && p.day === todayDay;
    })
    .sort((a, b) => parseSortableTimestamp(a.martyrdomDate) - parseSortableTimestamp(b.martyrdomDate));

  currentOtdMatches = matches;

  if (matches.length === 0) {
    onThisDayBanner.classList.remove("visible");
    onThisDayList.innerHTML = "";
    return;
  }

  onThisDayTitle.textContent = `في مثل هذا اليوم (${getTodayArabicLabel()}) — ذكرى استشهاد`;
  onThisDayBanner.classList.add("visible");
  onThisDayList.innerHTML = matches
    .map((item) => {
      const yr = extractYear(item.martyrdomDate);
      return `<button type="button" class="otd-chip" data-otd-id="${escapeHtml(item.id)}">${escapeHtml(item.fullName)} <span>(${escapeHtml(yr)})</span></button>`;
    })
    .join("");

  onThisDayList.querySelectorAll("[data-otd-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const record = allMartyrs.find((m) => m.id === btn.dataset.otdId);
      if (record) openDetailModal(record, true);
    });
  });
}

function populateFilters(approvedMartyrs) {
  const currentYear = yearFilter.value;
  const currentBattle = battleFilter.value;
  const yearsSet = new Set();

  approvedMartyrs.forEach((item) => {
    const yr = extractYear(item.martyrdomDate);
    if (yr) yearsSet.add(yr);
  });

  const sortedYears = Array.from(yearsSet).sort((a, b) => Number(b) - Number(a));
  yearFilter.innerHTML = '<option value="">كل السنوات</option>';
  sortedYears.forEach((yr) => {
    const opt = document.createElement("option");
    opt.value = yr;
    opt.textContent = yr;
    yearFilter.appendChild(opt);
  });
  if (sortedYears.includes(currentYear)) yearFilter.value = currentYear;

  const displayMap = getBattleDisplayMap(approvedMartyrs);
  const sortedBattles = Array.from(displayMap.values()).sort((a, b) => a.localeCompare(b, "ar"));
  battleFilter.innerHTML = '<option value="">كل المعارك والجبهات</option>';
  sortedBattles.forEach((b) => {
    const opt = document.createElement("option");
    opt.value = b;
    opt.textContent = b;
    battleFilter.appendChild(opt);
  });

  if (currentBattle) {
    const matchedDisplay = displayMap.get(canonicalBattleKey(currentBattle));
    if (matchedDisplay) {
      battleFilter.value = matchedDisplay;
    } else if (sortedBattles.includes(currentBattle)) {
      battleFilter.value = currentBattle;
    }
  }

  const knownBattlesList = document.getElementById("knownBattlesList");
  if (knownBattlesList) {
    const suggestions = Array.from(new Set([...CORE_BATTLES, ...sortedBattles]));
    knownBattlesList.innerHTML = suggestions
      .map((b) => `<option value="${escapeHtml(b)}"></option>`)
      .join("");
  }
}

function renderMartyrs() {
  martyrsContainer.setAttribute("aria-busy", "false");
  martyrsContainer.classList.toggle("wall-view", viewMode === "wall");
  const qNorm = normalizeArabic(searchInput.value);
  const selectedYear = yearFilter.value;
  const selectedBattle = battleFilter.value;
  const selectedBattleKey = canonicalBattleKey(selectedBattle);
  const sortBy = sortFilter.value;

  const hasActiveFilters = Boolean(
    qNorm || selectedYear || selectedBattle || selectedCategory !== "all" || needsCompletionOnly
  );
  resetFiltersBtn.classList.toggle("visible", hasActiveFilters);
  syncActiveFiltersBadge();

  const filtered = allMartyrs.filter((item) => {
    const cat = item.category || "native";
    const matchesCat = selectedCategory === "all" || cat === selectedCategory;
    const matchesYear = !selectedYear || extractYear(item.martyrdomDate) === selectedYear;
    const matchesBattle = !selectedBattleKey || canonicalBattleKey(item.battle) === selectedBattleKey;
    const matchesIncomplete = !needsCompletionOnly || needsCompletion(item);

    if (!matchesCat || !matchesYear || !matchesBattle || !matchesIncomplete) return false;
    if (!qNorm) return true;

    const searchable = normalizeArabic([
      item.fullName,
      item.nickname,
      item.originTown,
      item.battle,
      item.martyrdomPlace,
      item.cause,
      item.verificationSource
    ].join(" "));
    return searchable.includes(qNorm);
  });

  filtered.sort((a, b) => {
    if (sortBy === "date_desc") {
      return parseSortableTimestamp(b.martyrdomDate) - parseSortableTimestamp(a.martyrdomDate);
    }
    if (sortBy === "date_asc") {
      return parseSortableTimestamp(a.martyrdomDate) - parseSortableTimestamp(b.martyrdomDate);
    }
    if (sortBy === "name_asc") {
      return String(a.fullName || "").localeCompare(String(b.fullName || ""), "ar");
    }
    return (b.createdAt || 0) - (a.createdAt || 0);
  });

  currentFilteredMartyrs = filtered;

  const groupCardBtn = document.getElementById("groupCardBtn");
  const canMakeGroupCard = Boolean((selectedYear || selectedBattle) && filtered.length > 0);
  if (groupCardBtn) {
    if (canMakeGroupCard) {
      let label = "توليد بطاقة ";
      if (selectedBattle && selectedYear) {
        label += `معركة ${selectedBattle} (${selectedYear})`;
      } else if (selectedBattle) {
        label += `شهداء ${selectedBattle}`;
      } else {
        label += `شهداء سنة ${selectedYear}`;
      }
      groupCardBtn.firstElementChild.textContent = label;
      groupCardBtn.classList.add("visible");
    } else {
      groupCardBtn.classList.remove("visible");
    }
  }

  exportBookletBtn.classList.toggle("visible", filtered.length > 0);

  const sliced = filtered.slice(0, visibleLimit);
  const remaining = filtered.length - sliced.length;

  resultsCountText.textContent = allMartyrs.length
    ? `عرض ${sliced.length} من أصل ${filtered.length} سجل مطابق (إجمالي الأرشيف: ${allMartyrs.length})`
    : "";

  if (filtered.length === 0) {
    martyrsContainer.innerHTML = '<div class="empty-box">لا توجد سجلات مطابقة حالياً.</div>';
    loadMoreWrap.classList.remove("visible");
    return;
  }

  if (viewMode === "wall") {
    martyrsContainer.innerHTML = sliced
      .map((item) => {
        const tilePhotoSrc = item.thumbUrl || item.photoUrl || item.thumb || item.photo || "";
        const yr = extractYear(item.martyrdomDate);
        const mediaHtml = tilePhotoSrc
          ? `<img src="${escapeHtml(tilePhotoSrc)}" alt="${escapeHtml(item.fullName)}" loading="lazy" />`
          : `<div class="wall-tile-placeholder">${placeholderFlagSvg}</div>`;
        const guestPill = item.category === "guest"
          ? `<span class="wall-tile-guest-dot">على ثرى الرحيبة</span>`
          : "";
        return `
          <article class="wall-tile" data-id="${escapeHtml(item.id)}" title="${escapeHtml(item.fullName)}">
            ${guestPill}
            ${mediaHtml}
            <div class="wall-tile-overlay">
              <div class="wall-tile-name">${escapeHtml(item.fullName)}</div>
              ${yr ? `<div class="wall-tile-year">${escapeHtml(yr)}</div>` : ""}
            </div>
          </article>
        `;
      })
      .join("");
  } else {
    martyrsContainer.innerHTML = sliced
      .map((item) => {
        const cardPhotoSrc = item.thumbUrl || item.photoUrl || item.thumb || item.photo || "";
        const photoHtml = cardPhotoSrc
          ? `<img src="${escapeHtml(cardPhotoSrc)}" alt="${escapeHtml(item.fullName)}" loading="lazy" />`
          : placeholderFlagSvg;

        const isGuest = item.category === "guest";
        const guestBadge = isGuest
          ? `<span class="martyr-badge">${isFemale(item) ? "ارتقت" : "ارتقى"} على ثرى الرحيبة${item.originTown ? ` — من أبناء ${escapeHtml(item.originTown)}` : ""}</span>`
          : "";

        const verifyBadge = item.verificationSource
          ? `<span class="verify-badge">${escapeHtml(item.verificationSource)}</span>`
          : "";

        const missingBadges = needsCompletionOnly
          ? [
              isMissingPhoto(item) ? `<span class="missing-tag">بحاجة لصورة</span>` : "",
              isMissingStory(item) ? `<span class="missing-tag">بحاجة لسيرة</span>` : ""
            ].join("")
          : "";

        return `
          <article class="martyr-card" data-id="${escapeHtml(item.id)}">
            <div class="martyr-photo">${photoHtml}</div>
            <div class="martyr-body">
              ${(guestBadge || verifyBadge || missingBadges) ? `<div class="martyr-badges-row">${guestBadge}${verifyBadge}${missingBadges}</div>` : ""}
              <div class="martyr-name">${escapeHtml(item.fullName)}</div>
              ${item.nickname ? `<div class="martyr-nickname">${escapeHtml(item.nickname)}</div>` : ""}
              <div class="martyr-meta">الاستشهاد: ${escapeHtml(item.martyrdomDate || "-")}</div>
              <div class="martyr-meta">المكان: ${escapeHtml(item.martyrdomPlace || "-")}</div>
              ${item.battle ? `<div class="martyr-meta">المعركة: ${escapeHtml(item.battle)}</div>` : ""}
            </div>
          </article>
        `;
      })
      .join("");
  }

  if (remaining > 0) {
    loadMoreBtn.textContent = `عرض المزيد (متبقي ${remaining} سجل)`;
    loadMoreWrap.classList.add("visible");
  } else {
    loadMoreWrap.classList.remove("visible");
  }

  martyrsContainer.querySelectorAll("[data-id]").forEach((card) => {
    card.addEventListener("click", () => {
      const record = allMartyrs.find((m) => m.id === card.dataset.id);
      if (record) openDetailModal(record, true);
    });
  });
}

loadMoreBtn.addEventListener("click", () => {
  visibleLimit += getDefaultPageSize();
  renderMartyrs();
});

function buildDirectUrl(martyrId) {
  const url = new URL(window.location.href);
  url.searchParams.set("id", martyrId);
  return url.toString();
}

const SHARE_ICON_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92s2.92-1.31 2.92-2.92-1.31-2.92-2.92-2.92z"/></svg>`;
const EDIT_ICON_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1.003 1.003 0 0 0 0-1.42l-2.34-2.34a1.003 1.003 0 0 0-1.42 0l-1.83 1.83 3.75 3.75 1.84-1.82z"/></svg>`;

function openDetailModal(item, updateUrl = true) {
  currentDetailItem = item;
  detailName.textContent = item.fullName || `تفاصيل ${martyrTitle(item)}`;

  const initialPhoto = item.photoUrl || photoCache.get(item.id) || item.photo || item.thumbUrl || item.thumb || "";
  const photoBlock = initialPhoto
    ? `<img id="detailPhotoImg" class="detail-photo" src="${escapeHtml(initialPhoto)}" alt="${escapeHtml(item.fullName)}" />`
    : "";

  const isGuest = item.category === "guest";
  const originRow = isGuest
    ? `<div class="detail-row"><span>البلدة الأصلية:</span> ${escapeHtml(item.originTown || "-")}</div>`
    : `<div class="detail-row"><span>التصنيف:</span> من أبناء مدينة الرحيبة</div>`;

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

  detailContent.innerHTML = `
    ${photoBlock}
    <div class="detail-rows">
      ${originRow}
      <div class="detail-row"><span>الكنية / اللقب:</span> ${escapeHtml(item.nickname || "-")}</div>
      <div class="detail-row"><span>تاريخ الميلاد:</span> ${escapeHtml(item.birthDate || "-")}</div>
      <div class="detail-row"><span>العمر عند الاستشهاد:</span> ${escapeHtml(ageText || "-")}</div>
      <div class="detail-row"><span>تاريخ الاستشهاد:</span> ${dateHtml}</div>
      <div class="detail-row"><span>مكان الاستشهاد:</span> ${escapeHtml(item.martyrdomPlace || "-")}</div>
      <div class="detail-row"><span>المعركة / الجبهة:</span> ${battleHtml}</div>
      <div class="detail-row"><span>سبب الاستشهاد:</span> ${escapeHtml(item.cause || "-")}</div>
      <div class="detail-row" style="grid-column:1 / -1;"><span>مصدر التوثيق:</span> ${escapeHtml(item.verificationSource || "توثيق مجتمعي")}</div>
    </div>
    ${item.story ? `<div class="detail-story">${escapeHtml(item.story)}</div>` : ""}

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

      <div id="shareStatus" class="share-status" style="width:100%;"></div>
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

  detailContent.querySelectorAll("[data-filter-year]").forEach((btn) => {
    btn.addEventListener("click", () => {
      yearFilter.value = btn.dataset.filterYear;
      visibleLimit = getDefaultPageSize();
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
      visibleLimit = getDefaultPageSize();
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
      shareStatus.textContent = "تعذّر فتح نافذة الطباعة على هذا المتصفح.";
    } finally {
      printA4Btn.disabled = false;
      printA4Btn.firstElementChild.textContent = origText;
    }
  });

  openCorrectionBtn.addEventListener("click", () => {
    setPopoverState("");
    openCorrectionModal(item);
  });

  if (openTributeBtn) {
    openTributeBtn.addEventListener("click", () => {
      setPopoverState("");
      openTributeModal(item);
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
}

function closeDetailModal() {
  currentDetailItem = null;
  detailModal.classList.remove("active");
  const cleanUrl = new URL(window.location.href);
  if (cleanUrl.searchParams.has("id")) {
    cleanUrl.searchParams.delete("id");
    window.history.replaceState({}, "", cleanUrl.pathname + cleanUrl.search);
  }
  updateBodyScrollLock();
}

function openCorrectionModal(item) {
  correctionTargetItem = item;
  correctionTargetBanner.innerHTML = `${martyrTitle(item)}: <strong>${escapeHtml(item.fullName)}</strong> ${item.martyrdomDate ? `(${escapeHtml(item.martyrdomDate)})` : ""}`;
  correctionFeedback.textContent = "";
  correctionFeedback.className = "feedback";
  hideTelegramPrompt(corrTelegramPrompt, corrTelegramLinkBtn);
  correctionForm.reset();
  clearCorrPhoto();
  syncNotifyFields({
    method: corrNotifyMethodSelect ? corrNotifyMethodSelect.value : "none",
    contactGroup: corrContactGroup,
    contactLabel: corrContactLabel,
    contactInput: corrSubmitterContactInput
  });
  correctionModal.classList.add("active");
  updateBodyScrollLock();
  ensureTurnstileWidget("corr");
}

function closeCorrectionModal() {
  correctionModal.classList.remove("active");
  correctionTargetItem = null;
  correctionForm.reset();
  clearCorrPhoto();
  hideTelegramPrompt(corrTelegramPrompt, corrTelegramLinkBtn);
  resetTurnstileWidget("corr");
  updateBodyScrollLock();
}

/* === ركن كلمات وذكريات الرفاق والأهل === */
function formatTributeDate(ts) {
  if (!ts) return "";
  const d = new Date(Number(ts));
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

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
      '<div class="tributes-empty">لا توجد كلمات أو ذكريات منشورة بعد — كن أول من يوثّق موقفاً أو كلمة وفاء عن الشهيد.</div>';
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
              <span class="tribute-author">${escapeHtml(t.authorName || "محبّ للشهيد")}</span>
              ${t.authorRelation ? `<span class="tribute-relation">${escapeHtml(t.authorRelation)}</span>` : ""}
            </div>
            ${dateStr ? `<span>${escapeHtml(dateStr)}</span>` : ""}
          </div>
        </article>
      `;
    })
    .join("");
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
  ensureTurnstileWidget("tribute");
}

function closeTributeModal() {
  tributeModal.classList.remove("active");
  tributeTargetItem = null;
  tributeForm.reset();
  hideTelegramPrompt(tributeTelegramPrompt, tributeTelegramLinkBtn);
  resetTurnstileWidget("tribute");
  updateBodyScrollLock();
}

closeTributeModalBtn.addEventListener("click", closeTributeModal);
cancelTributeBtn.addEventListener("click", closeTributeModal);
tributeModal.addEventListener("click", (e) => {
  if (e.target === tributeModal) closeTributeModal();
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
  const submitterContact = notifyMethod === "telegram"
    ? ""
    : document.getElementById("tributeSubmitterContact").value.trim();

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

    const newRef = push(pendingTributesRef);
    const tributeId = newRef.key;

    await sendSubmitPackage({
      type: "tribute",
      recordId: tributeId,
      turnstileToken: tributeTurnstileToken,
      meta
    });

    await set(newRef, {
      ...meta,
      status: "pending",
      createdAt: Date.now()
    });

    tributeFeedback.textContent = "تم استلام كلمتك بنجاح، وستظهر في صفحة الشهيد بعد مراجعة الإدارة واعتمادها.";
    tributeFeedback.className = "feedback success";
    if (notifyMethod === "telegram") {
      showTelegramPrompt(tributeTelegramPrompt, tributeTelegramLinkBtn, "tribute", tributeId);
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
    tributeFeedback.textContent = "تعذّر إرسال الذكرى: " + (err.message || "");
    tributeFeedback.className = "feedback error";
    resetTurnstileWidget("tribute");
  } finally {
    isSubmittingTribute = false;
    submitTributeBtn.disabled = false;
    submitTributeBtn.textContent = "إرسال الذكرى للمراجعة";
  }
});

/* تهيئة استوديو البطاقات وطباعة A4/PDF */
studioApi = initStudioAndExport({
  escapeHtml,
  extractYear,
  calculateAgeAtMartyrdom,
  formatMartyrsCountAr,
  buildDirectUrl,
  fetchFullPhoto,
  fetchMartyrTributes,
  getTodayArabicLabel,
  getCurrentOtdMatches: () => currentOtdMatches,
  getCurrentFilteredMartyrs: () => currentFilteredMartyrs,
  getFilterState: () => ({
    selectedYear: yearFilter.value,
    selectedBattle: battleFilter.value,
    searchQuery: searchInput.value,
    selectedCategory,
    needsCompletionOnly
  }),
  updateBodyScrollLock
});

function compressFileToVariants(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const makeVersion = (maxW, quality) => {
          const scale = Math.min(1, maxW / img.width);
          const canvas = document.createElement("canvas");
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          return canvas.toDataURL("image/jpeg", quality);
        };
        resolve({
          thumb: makeVersion(240, 0.58),
          full: makeVersion(760, 0.7)
        });
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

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
    submitFeedback.textContent = "تعذّرت معالجة الصورة، يمكنك المحاولة بصورة أخرى.";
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
    correctionFeedback.textContent = "تعذّرت معالجة الصورة المقترحة، يرجى تجربة صورة أخرى.";
    correctionFeedback.className = "feedback error";
  }
});

openAddModalBtn.addEventListener("click", () => {
  submitFeedback.textContent = "";
  submitFeedback.className = "feedback";
  hideTelegramPrompt(addTelegramPrompt, addTelegramLinkBtn);
  martyrCategorySelect.value = selectedCategory === "guest" ? "guest" : "native";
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
  ensureTurnstileWidget("add");
});

function closeAddModal() {
  addModal.classList.remove("active");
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

function openMethodologyModal() {
  methodologyModal.classList.add("active");
  updateBodyScrollLock();
}

function closeMethodologyModal() {
  methodologyModal.classList.remove("active");
  updateBodyScrollLock();
}

if (openMethodologyBtn) {
  openMethodologyBtn.addEventListener("click", openMethodologyModal);
}
if (footerMethodologyBtn) {
  footerMethodologyBtn.addEventListener("click", openMethodologyModal);
}
closeMethodologyBtn.addEventListener("click", closeMethodologyModal);

closeAddModalBtn.addEventListener("click", closeAddModal);
cancelAddBtn.addEventListener("click", closeAddModal);
closeDetailModalBtn.addEventListener("click", closeDetailModal);
closeCorrectionModalBtn.addEventListener("click", closeCorrectionModal);
cancelCorrectionBtn.addEventListener("click", closeCorrectionModal);

addModal.addEventListener("click", (e) => {
  if (e.target === addModal) closeAddModal();
});
detailModal.addEventListener("click", (e) => {
  if (e.target === detailModal) closeDetailModal();
});
correctionModal.addEventListener("click", (e) => {
  if (e.target === correctionModal) closeCorrectionModal();
});
methodologyModal.addEventListener("click", (e) => {
  if (e.target === methodologyModal) closeMethodologyModal();
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    setToolbarPopover("");
    if (tributeModal.classList.contains("active")) closeTributeModal();
    else if (document.getElementById("bookletModal")?.classList.contains("active")) studioApi.closeBookletModal();
    else if (document.getElementById("cardStudioModal")?.classList.contains("active")) studioApi.closeCardStudio();
    else if (iosInstallModal.classList.contains("active")) closeIosInstallModal();
    else if (battlesModal.classList.contains("active")) closeBattlesModal();
    else if (correctionModal.classList.contains("active")) closeCorrectionModal();
    else if (methodologyModal.classList.contains("active")) closeMethodologyModal();
    else if (detailModal.classList.contains("active")) closeDetailModal();
    else if (addModal.classList.contains("active")) closeAddModal();
  }
});

resetFiltersBtn.addEventListener("click", () => {
  searchInput.value = "";
  yearFilter.value = "";
  battleFilter.value = "";
  sortFilter.value = "created_desc";
  selectedCategory = "all";
  needsCompletionOnly = false;
  visibleLimit = getDefaultPageSize();
  categoryButtons.forEach((b) => b.classList.toggle("active", b.dataset.category === "all"));
  guestBanner.classList.remove("visible");
  needsHelpBtn.classList.remove("active");
  needsHelpBtn.setAttribute("aria-pressed", "false");
  incompleteBanner.classList.remove("visible");
  setToolbarPopover("");
  renderTimeline(allMartyrs);
  renderMartyrs();
});

async function sendSubmitPackage(payload) {
  const res = await fetch("/api/submit-package", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) {
    throw new Error(data.error || "تعذّر معالجة الطلب على الخادم.");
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
  const originTown = originTownInput.value.trim();
  const fullName = document.getElementById("fullName").value.trim();
  const nickname = document.getElementById("nickname").value.trim();
  const birthDate = normalizeDigits(document.getElementById("birthDate").value).trim();
  const martyrdomDate = normalizeDigits(document.getElementById("martyrdomDate").value).trim();
  const martyrdomPlace = document.getElementById("martyrdomPlace").value.trim();
  const cause = document.getElementById("cause").value.trim();
  const battle = cause === "تحت التعذيب في المعتقل" ? "" : document.getElementById("battle").value.trim();
  const verificationSource = document.getElementById("verificationSource").value.trim();
  const story = document.getElementById("story").value.trim();

  const submitterName = document.getElementById("submitterName").value.trim();
  const submitterRelation = document.getElementById("submitterRelation").value.trim();
  const notifyMethod = addNotifyMethodSelect ? addNotifyMethodSelect.value : "none";
  const submitterContact = notifyMethod === "telegram"
    ? ""
    : document.getElementById("submitterContact").value.trim();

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
      originTown: category === "guest" ? originTown : "الرحيبة",
      fullName,
      nickname,
      birthDate,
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

    const newRef = push(pendingRef);
    const newId = newRef.key;

    const pkgResult = await sendSubmitPackage({
      type: "new_martyr",
      recordId: newId,
      turnstileToken: addTurnstileToken,
      meta,
      fullDataUrl: compressedFullDataUrl || "",
      thumbDataUrl: compressedThumbDataUrl || ""
    });

    const resolvedPhotoUrl = pkgResult.photoUrl || "";
    const resolvedThumbUrl = pkgResult.thumbUrl || "";
    const resolvedInlineFull = pkgResult.inlineFull || "";
    const resolvedInlineThumb = pkgResult.inlineThumb || "";
    const hasPhoto = Boolean(resolvedPhotoUrl || resolvedInlineFull);

    await set(newRef, {
      ...meta,
      photoUrl: resolvedPhotoUrl,
      thumbUrl: resolvedThumbUrl,
      thumb: resolvedThumbUrl ? "" : resolvedInlineThumb,
      photoKey: pkgResult.photoKey || "",
      thumbKey: pkgResult.thumbKey || "",
      hasPhoto,
      status: "pending",
      createdAt: Date.now()
    });

    if (!resolvedPhotoUrl && resolvedInlineFull) {
      await set(ref(db, `pending_photos/${newId}`), resolvedInlineFull);
    }

    submitFeedback.textContent = "تم استلام الطلب بنجاح وسيظهر في الأرشيف بعد مراجعة الإدارة واعتماده.";
    submitFeedback.className = "feedback success";
    if (notifyMethod === "telegram") {
      showTelegramPrompt(addTelegramPrompt, addTelegramLinkBtn, "new_martyr", newId);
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

  const correctionType = document.getElementById("correctionType").value.trim();
  const details = document.getElementById("correctionDetails").value.trim();
  const submitterName = document.getElementById("corrSubmitterName").value.trim();
  const submitterRelation = document.getElementById("corrSubmitterRelation").value.trim();
  const notifyMethod = corrNotifyMethodSelect ? corrNotifyMethodSelect.value : "none";
  const submitterContact = notifyMethod === "telegram"
    ? ""
    : document.getElementById("corrSubmitterContact").value.trim();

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

    const newRef = push(correctionsRef);
    const corrId = newRef.key;

    const pkgResult = await sendSubmitPackage({
      type: "correction",
      recordId: corrId,
      turnstileToken: corrTurnstileToken,
      meta,
      fullDataUrl: corrFullDataUrl || "",
      thumbDataUrl: corrThumbDataUrl || ""
    });

    const cPhotoUrl = pkgResult.photoUrl || "";
    const cInlineFull = pkgResult.inlineFull || "";

    await set(newRef, {
      ...meta,
      photoUrl: cPhotoUrl,
      thumbUrl: pkgResult.thumbUrl || "",
      thumb: cPhotoUrl ? "" : (pkgResult.inlineThumb || ""),
      photoKey: pkgResult.photoKey || "",
      thumbKey: pkgResult.thumbKey || "",
      hasPhoto: Boolean(cPhotoUrl || cInlineFull),
      status: "open",
      createdAt: Date.now()
    });

    if (!cPhotoUrl && cInlineFull) {
      await set(ref(db, `pending_photos/corr_${corrId}`), cInlineFull);
    }

    correctionFeedback.textContent = "تم استلام طلب التصحيح بنجاح، وستقوم الإدارة بمراجعته قريباً.";
    correctionFeedback.className = "feedback success";
    if (notifyMethod === "telegram") {
      showTelegramPrompt(corrTelegramPrompt, corrTelegramLinkBtn, "correction", corrId);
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
    correctionFeedback.textContent = "تعذّر إرسال الطلب: " + (err.message || "");
    correctionFeedback.className = "feedback error";
    resetTurnstileWidget("corr");
  } finally {
    isSubmittingCorrection = false;
    submitCorrectionBtn.disabled = false;
    submitCorrectionBtn.textContent = "إرسال التصحيح للمراجعة";
  }
});

searchInput.addEventListener("input", () => {
  visibleLimit = getDefaultPageSize();
  renderMartyrs();
});
yearFilter.addEventListener("change", () => {
  visibleLimit = getDefaultPageSize();
  renderTimeline(allMartyrs);
  renderMartyrs();
});
battleFilter.addEventListener("change", () => {
  visibleLimit = getDefaultPageSize();
  renderMartyrs();
});
sortFilter.addEventListener("change", () => {
  visibleLimit = getDefaultPageSize();
  renderMartyrs();
});

onValue(
  martyrsRef,
  (snapshot) => {
    const data = snapshot.val() || {};
    allMartyrs = Object.entries(data).map(([id, val]) => ({ id, ...val }));
    updateStats(allMartyrs);
    updateToolbarCounts(allMartyrs);
    renderMemorySpotlight(allMartyrs, false);
    renderOnThisDay(allMartyrs);
    populateFilters(allMartyrs);
    renderTimeline(allMartyrs);
    renderMartyrs();
    if (battlesModal.classList.contains("active")) {
      renderBattlesIndex();
    }

    if (!deepLinkHandled) {
      deepLinkHandled = true;
      const targetId = new URLSearchParams(window.location.search).get("id");
      if (targetId) {
        const match = allMartyrs.find((m) => m.id === targetId);
        if (match) openDetailModal(match, false);
      }
    }
  },
  (error) => {
    martyrsContainer.setAttribute("aria-busy", "false");
    martyrsContainer.innerHTML = `<div class="empty-box">تعذّر تحميل السجلات: ${escapeHtml(error.message)}</div>`;
  }
);
