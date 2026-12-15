/* === النواة الرئيسية لأرشيف شهداء مدينة الرحيبة === */

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getDatabase, ref, onValue, get } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import { initStudioAndExport } from "/studio-export.js";
import { initArchiveDetail } from "/archive-detail.js";
import {
  CORE_BATTLES,
  MISSING_FIELD_OPTIONS,
  placeholderFlagSvg,
  escapeHtml,
  isFemale,
  martyrTitle,
  getHumanitarianRoleLabel,
  isDetentionVictim,
  isNativeMartyredOutside,
  buildMartyrFamilies,
  normalizeArabic,
  canonicalBattleKey,
  getBattleDisplayMap,
  extractYear,
  parseDateParts,
  parseSortableTimestamp,
  calculateAgeAtMartyrdom,
  isMissingPhoto,
  isMissingStory,
  needsCompletion,
  getMissingFields,
  hasMissingField,
  formatMartyrsCountAr,
  truncateText,
  getTodayArabicLabel,
  buildDirectUrl,
  debounce,
  activateFocusTrap
} from "/archive-utils.js";
import { initArchiveForms } from "/archive-forms.js";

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

/* === 3. تهيئة Firebase === */
if (!window.FIREBASE_CONFIG || !window.FIREBASE_CONFIG.databaseURL) {
  martyrsContainer.setAttribute("aria-busy", "false");
  martyrsContainer.innerHTML =
    '<div class="empty-box">تعذر قراءة إعدادات Firebase من ملف firebase-config.js، يرجى التحقق من الملف.</div>';
  throw new Error("Missing window.FIREBASE_CONFIG");
}

const app = initializeApp(window.FIREBASE_CONFIG);
const db = getDatabase(app);
const martyrsRef = ref(db, "martyrs");

const PAGE_SIZE = 24;
const WALL_PAGE_SIZE = 48;

let allMartyrs = [];
let selectedCategory = "all";
let needsCompletionOnly = false;
let missingFieldKey = "any";

let viewMode = "cards";
let cardDensity = "compact";
let detailLayout = "meta_first";

try {
  const savedView = localStorage.getItem("ruhaybah_view_mode");
  if (savedView === "wall" || savedView === "cards") viewMode = savedView;
  const savedDensity = localStorage.getItem("ruhaybah_card_density");
  if (savedDensity === "compact" || savedDensity === "detailed") cardDensity = savedDensity;
  const savedLayout = localStorage.getItem("ruhaybah_detail_layout");
  if (savedLayout === "meta_first" || savedLayout === "story_first") detailLayout = savedLayout;
} catch {}

let currentSpotlightId = "";
let visibleLimit = viewMode === "wall" ? WALL_PAGE_SIZE : PAGE_SIZE;
let deepLinkHandled = false;
let currentOtdMatches = [];
let currentFilteredMartyrs = [];

let releaseBattlesTrap = null;
let releaseFamiliesTrap = null;
let releaseMethodTrap = null;
let releaseIosTrap = null;

const photoCache = new Map();

/* === 4. مراجع عناصر الواجهة === */
const searchInput = document.getElementById("searchInput");
const roleFilter = document.getElementById("roleFilter");
const yearFilter = document.getElementById("yearFilter");
const battleFilter = document.getElementById("battleFilter");
const missingOnlyToggle = document.getElementById("missingOnlyToggle");
const missingFieldFilter = document.getElementById("missingFieldFilter");
const sortFilter = document.getElementById("sortFilter");
const resultsCountText = document.getElementById("resultsCountText");
const resetFiltersBtn = document.getElementById("resetFiltersBtn");
const guestBanner = document.getElementById("guestBanner");
const outsideBanner = document.getElementById("outsideBanner");
const outsideTabCount = document.getElementById("outsideTabCount");
const detainedBanner = document.getElementById("detainedBanner");
const detainedTabCount = document.getElementById("detainedTabCount");
const onThisDayBanner = document.getElementById("onThisDayBanner");
const onThisDayTitle = document.getElementById("onThisDayTitle");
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
const incompleteBannerText = document.getElementById("incompleteBannerText");
const openBattlesIndexBtn = document.getElementById("openBattlesIndexBtn");
const battlesIndexCount = document.getElementById("battlesIndexCount");
const openFamiliesIndexBtn = document.getElementById("openFamiliesIndexBtn");
const familiesIndexCount = document.getElementById("familiesIndexCount");
const statBattlesCard = document.getElementById("statBattlesCard");
const viewCardsBtn = document.getElementById("viewCardsBtn");
const viewWallBtn = document.getElementById("viewWallBtn");
const densityCompactBtn = document.getElementById("densityCompactBtn");
const densityDetailedBtn = document.getElementById("densityDetailedBtn");
const layoutMetaFirstBtn = document.getElementById("layoutMetaFirstBtn");
const layoutStoryFirstBtn = document.getElementById("layoutStoryFirstBtn");

const battlesModal = document.getElementById("battlesModal");
const closeBattlesModalBtn = document.getElementById("closeBattlesModalBtn");
const battlesSearchInput = document.getElementById("battlesSearchInput");
const battlesIndexList = document.getElementById("battlesIndexList");

const familiesModal = document.getElementById("familiesModal");
const closeFamiliesModalBtn = document.getElementById("closeFamiliesModalBtn");
const familiesSearchInput = document.getElementById("familiesSearchInput");
const familiesIndexList = document.getElementById("familiesIndexList");

const exportBookletBtn = document.getElementById("exportBookletBtn");

const methodologyModal = document.getElementById("methodologyModal");
const footerMethodologyBtn = document.getElementById("footerMethodologyBtn");
const closeMethodologyBtn = document.getElementById("closeMethodologyBtn");

let formsApi = {
  openAddModal: () => {},
  closeAddModal: () => {},
  openCorrectionModal: () => {},
  closeCorrectionModal: () => {},
  openTributeModal: () => {},
  closeTributeModal: () => {},
  isAddOpen: () => false,
  isCorrectionOpen: () => false,
  isTributeOpen: () => false
};

let studioApi = {
  openCardStudio: () => {},
  closeCardStudio: () => {},
  openBookletModal: () => {},
  closeBookletModal: () => {},
  printSingleMartyrA4: async () => {}
};

let detailApi = {
  openDetailModal: () => {},
  closeDetailModal: () => {},
  fetchMartyrTributes: async () => [],
  isDetailOpen: () => false,
  getCurrentDetailItem: () => null
};

/* === 5. القوائم المنبثقة وقفل التمرير === */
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

function syncMissingUi() {
  if (missingOnlyToggle) missingOnlyToggle.checked = needsCompletionOnly;
  if (missingFieldFilter) missingFieldFilter.value = missingFieldKey;
  needsHelpBtn.classList.toggle("active", needsCompletionOnly);
  needsHelpBtn.setAttribute("aria-pressed", needsCompletionOnly ? "true" : "false");
  incompleteBanner.classList.toggle("visible", needsCompletionOnly);

  if (incompleteBannerText && needsCompletionOnly) {
    const opt = MISSING_FIELD_OPTIONS.find((o) => o.value === missingFieldKey);
    const label = opt ? opt.label : "أي نقص";
    incompleteBannerText.innerHTML =
      `تعرض هذه القائمة السجلات المطابقة لـ <strong>«${escapeHtml(label)}»</strong>. إذا كنت تملك صورة أو معلومة موثقة، اضغط على بطاقة الشهيد ثم اختر <strong>«تصحيح معلومة / إضافة صورة»</strong>.`;
  }
}

function syncActiveFiltersBadge() {
  if (!activeFiltersBadge) return;
  let count = 0;
  if (roleFilter && roleFilter.value) count += 1;
  if (yearFilter && yearFilter.value) count += 1;
  if (battleFilter && battleFilter.value) count += 1;
  if (sortFilter && sortFilter.value !== "created_desc") count += 1;
  if (needsCompletionOnly) count += 1;
  activeFiltersBadge.textContent = count;
  activeFiltersBadge.classList.toggle("visible", count > 0);
}

function updateBodyScrollLock() {
  const anyOpen =
    formsApi.isAddOpen() ||
    formsApi.isCorrectionOpen() ||
    formsApi.isTributeOpen() ||
    detailApi.isDetailOpen() ||
    methodologyModal.classList.contains("active") ||
    iosInstallModal.classList.contains("active") ||
    battlesModal.classList.contains("active") ||
    Boolean(familiesModal && familiesModal.classList.contains("active")) ||
    Boolean(document.getElementById("cardStudioModal")?.classList.contains("active")) ||
    Boolean(document.getElementById("bookletModal")?.classList.contains("active"));
  document.body.style.overflow = anyOpen ? "hidden" : "";
}

function openIosInstallModal() {
  iosInstallModal.classList.add("active");
  updateBodyScrollLock();
  releaseIosTrap = activateFocusTrap(iosInstallModal);
}

function closeIosInstallModal() {
  iosInstallModal.classList.remove("active");
  if (releaseIosTrap) { releaseIosTrap(); releaseIosTrap = null; }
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

/* === 6. التصنيفات وملف المعتقلات وخارج المدينة وتخصيص العرض === */
function renderOutsideBanner(approvedMartyrs) {
  if (!outsideBanner) return;
  if (selectedCategory !== "outside_native") {
    outsideBanner.classList.remove("visible");
    outsideBanner.innerHTML = "";
    return;
  }

  const outsideList = approvedMartyrs.filter(isNativeMartyredOutside);
  const placeCounts = new Map();
  outsideList.forEach((m) => {
    const p = String(m.martyrdomPlace || "").trim();
    if (p) placeCounts.set(p, (placeCounts.get(p) || 0) + 1);
  });

  const topPlaces = Array.from(placeCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);

  const placesChipsHtml = topPlaces.length
    ? `
      <div class="detained-places-row">
        <span class="detained-places-label">أبرز المدن والجبهات خارج الرحيبة:</span>
        ${topPlaces
          .map(
            ([place, cnt]) =>
              `<button type="button" class="filter-link-chip" data-outside-place="${escapeHtml(place)}">${escapeHtml(place)} (${cnt})</button>`
          )
          .join("")}
      </div>
    `
    : "";

  outsideBanner.classList.add("visible");
  outsideBanner.innerHTML = `
    <div class="outside-banner-head">
      <strong>شهداء ارتقوا خارج الرحيبة</strong>
      <span class="pill-count">${escapeHtml(formatMartyrsCountAr(outsideList.length))}</span>
    </div>
    <p>توثيق خاص لأبناء مدينة الرحيبة الذين ارتقوا على امتداد الجبهات والمدن السورية خارج حدود المدينة، مع إبقائهم ضمن سجل أبناء الرحيبة وتوضيح موقع الاستشهاد بدقة.</p>
    ${placesChipsHtml}
  `;

  outsideBanner.querySelectorAll("[data-outside-place]").forEach((btn) => {
    btn.addEventListener("click", () => {
      searchInput.value = btn.dataset.outsidePlace;
      visibleLimit = getDefaultPageSize();
      renderMartyrs();
    });
  });
}

function renderDetainedBanner(approvedMartyrs) {
  if (!detainedBanner) return;
  if (selectedCategory !== "detained") {
    detainedBanner.classList.remove("visible");
    detainedBanner.innerHTML = "";
    return;
  }

  const victims = approvedMartyrs.filter(isDetentionVictim);
  const placeCounts = new Map();
  victims.forEach((v) => {
    const p = String(v.martyrdomPlace || "").trim();
    if (p) placeCounts.set(p, (placeCounts.get(p) || 0) + 1);
  });

  const topPlaces = Array.from(placeCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);

  const placesChipsHtml = topPlaces.length
    ? `
      <div class="detained-places-row">
        <span class="detained-places-label">أبرز السجون والفروع الموثّقة:</span>
        ${topPlaces
          .map(
            ([place, cnt]) =>
              `<button type="button" class="filter-link-chip" data-detained-place="${escapeHtml(place)}">${escapeHtml(place)} (${cnt})</button>`
          )
          .join("")}
      </div>
    `
    : "";

  detainedBanner.classList.add("visible");
  detainedBanner.innerHTML = `
    <div class="detained-banner-head">
      <strong>ملف ضحايا المعتقلات والتعذيب</strong>
      <span class="pill-count">${escapeHtml(formatMartyrsCountAr(victims.length))}</span>
    </div>
    <p>توثيق حقوقي وإنساني لأبناء المدينة الذين ارتقوا تحت التعذيب في السجون والفروع الأمنية، مع حفظ تاريخ الاعتقال والفرع الأمني ومدة التغييب.</p>
    ${placesChipsHtml}
  `;

  detainedBanner.querySelectorAll("[data-detained-place]").forEach((btn) => {
    btn.addEventListener("click", () => {
      searchInput.value = btn.dataset.detainedPlace;
      visibleLimit = getDefaultPageSize();
      renderMartyrs();
    });
  });
}

categoryButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    categoryButtons.forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    selectedCategory = btn.dataset.category;
    visibleLimit = getDefaultPageSize();
    guestBanner.classList.toggle("visible", selectedCategory === "guest");
    renderOutsideBanner(allMartyrs);
    renderDetainedBanner(allMartyrs);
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
    } catch {}
  }
  const fallback = item.photo || item.thumbUrl || item.thumb || "";
  if (fallback) photoCache.set(item.id, fallback);
  return fallback;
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

function applyCardDensity(density, shouldRender = true) {
  cardDensity = density === "detailed" ? "detailed" : "compact";
  try {
    localStorage.setItem("ruhaybah_card_density", cardDensity);
  } catch {}
  if (densityCompactBtn) {
    densityCompactBtn.classList.toggle("active", cardDensity === "compact");
    densityCompactBtn.setAttribute("aria-pressed", cardDensity === "compact" ? "true" : "false");
  }
  if (densityDetailedBtn) {
    densityDetailedBtn.classList.toggle("active", cardDensity === "detailed");
    densityDetailedBtn.setAttribute("aria-pressed", cardDensity === "detailed" ? "true" : "false");
  }
  if (shouldRender && allMartyrs.length > 0) {
    renderMartyrs();
  }
}

function applyDetailLayout(layout) {
  detailLayout = layout === "story_first" ? "story_first" : "meta_first";
  try {
    localStorage.setItem("ruhaybah_detail_layout", detailLayout);
  } catch {}
  if (layoutMetaFirstBtn) {
    layoutMetaFirstBtn.classList.toggle("active", detailLayout === "meta_first");
    layoutMetaFirstBtn.setAttribute("aria-pressed", detailLayout === "meta_first" ? "true" : "false");
  }
  if (layoutStoryFirstBtn) {
    layoutStoryFirstBtn.classList.toggle("active", detailLayout === "story_first");
    layoutStoryFirstBtn.setAttribute("aria-pressed", detailLayout === "story_first" ? "true" : "false");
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

if (densityCompactBtn) {
  densityCompactBtn.addEventListener("click", () => {
    applyCardDensity("compact", true);
  });
}
if (densityDetailedBtn) {
  densityDetailedBtn.addEventListener("click", () => {
    applyCardDensity("detailed", true);
  });
}
if (layoutMetaFirstBtn) {
  layoutMetaFirstBtn.addEventListener("click", () => {
    applyDetailLayout("meta_first");
  });
}
if (layoutStoryFirstBtn) {
  layoutStoryFirstBtn.addEventListener("click", () => {
    applyDetailLayout("story_first");
  });
}

applyViewMode(viewMode, false);
applyCardDensity(cardDensity, false);
applyDetailLayout(detailLayout);

/* === 7. شهيد من الذاكرة وفهرس المعارك وأسر الشهداء === */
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
    ? `<img src="${escapeHtml(thumbSrc)}" alt="${escapeHtml(item.fullName)}" loading="lazy" decoding="async" />`
    : `<div class="photo-placeholder-flag" aria-hidden="true"><svg viewBox="0 0 90 60" xmlns="http://www.w3.org/2000/svg"><rect width="90" height="20" y="0" fill="#007a3d" /><rect width="90" height="20" y="20" fill="#f5f7f5" /><rect width="90" height="20" y="40" fill="#141414" /><g fill="#c9302c"><polygon points="22,23.5 23.53,27.9 28.18,27.99 24.47,30.8 25.82,35.26 22,32.6 18.18,35.26 19.53,30.8 15.82,27.99 20.47,27.9" /><polygon points="45,23.5 46.53,27.9 51.18,27.99 47.47,30.8 48.82,35.26 45,32.6 41.18,35.26 42.53,30.8 38.82,27.99 43.47,27.9" /><polygon points="68,23.5 69.53,27.9 74.18,27.99 70.47,30.8 71.82,35.26 68,32.6 64.18,35.26 65.53,30.8 61.82,27.99 66.47,27.9" /></g></svg></div>`;

  const metaParts = [
    item.martyrdomDate ? `${isFemale(item) ? "استشهدت" : "استشهد"} في ${item.martyrdomDate}` : "",
    item.martyrdomPlace || "",
    item.battle ? `معركة ${item.battle}` : ""
  ].filter(Boolean);

  const fallbackSummary = item.category === "guest"
    ? `${isFemale(item) ? "ارتقت" : "ارتقى"} على ثرى مدينة الرحيبة${item.originTown ? ` من أبناء ${item.originTown}` : ""}، سجل توثيقي يحفظ ${isFemale(item) ? "ذكراها" : "ذكراه"} العطرة.`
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

  const openSpotlight = () => detailApi.openDetailModal(item, true);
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

  if (outsideTabCount) {
    outsideTabCount.textContent = approvedMartyrs.filter(isNativeMartyredOutside).length;
  }

  if (detainedTabCount) {
    detainedTabCount.textContent = approvedMartyrs.filter(isDetentionVictim).length;
  }

  const battlesSet = new Set();
  approvedMartyrs.forEach((item) => {
    const key = canonicalBattleKey(item.battle);
    if (key) battlesSet.add(key);
  });
  battlesIndexCount.textContent = battlesSet.size;

  if (familiesIndexCount) {
    familiesIndexCount.textContent = buildMartyrFamilies(approvedMartyrs).length;
  }
}

function renderFamiliesIndex() {
  if (!familiesIndexList) return;
  const qNorm = normalizeArabic(familiesSearchInput ? familiesSearchInput.value : "");
  const families = buildMartyrFamilies(allMartyrs).filter((fam) => {
    if (!qNorm) return true;
    const hay = normalizeArabic([
      fam.title,
      ...fam.members.map((m) => `${m.fullName || ""} ${m.nickname || ""} ${m.martyrdomDate || ""}`)
    ].join(" "));
    return hay.includes(qNorm);
  });

  if (!families.length) {
    familiesIndexList.innerHTML =
      '<div class="empty-box" style="grid-column:1 / -1;">لا توجد مجموعات عائلية مطابقة حالياً.</div>';
    return;
  }

  familiesIndexList.innerHTML = families
    .map(
      (fam) => `
        <article class="family-group-card">
          <div class="family-group-head">
            <div>
              <div class="family-group-title">${escapeHtml(fam.title)}</div>
              <div class="family-group-meta">المدى الزمني: ${escapeHtml(fam.span)}</div>
            </div>
            <span class="battle-item-count">${escapeHtml(formatMartyrsCountAr(fam.members.length))}</span>
          </div>
          <div class="family-group-members">
            ${fam.members
              .map((m) => {
                const yr = extractYear(m.martyrdomDate);
                return `<button type="button" class="comrade-chip" data-family-pick-id="${escapeHtml(m.id)}">${escapeHtml(m.fullName)}${yr ? ` <span>(${escapeHtml(yr)})</span>` : ""}</button>`;
              })
              .join("")}
          </div>
        </article>
      `
    )
    .join("");

  familiesIndexList.querySelectorAll("[data-family-pick-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = allMartyrs.find((m) => m.id === btn.dataset.familyPickId);
      if (target) {
        closeFamiliesModal();
        detailApi.openDetailModal(target, true);
      }
    });
  });
}

function openFamiliesModal() {
  if (!familiesModal) return;
  setToolbarPopover("");
  if (familiesSearchInput) familiesSearchInput.value = "";
  renderFamiliesIndex();
  familiesModal.classList.add("active");
  updateBodyScrollLock();
  releaseFamiliesTrap = activateFocusTrap(familiesModal);
}

function closeFamiliesModal() {
  if (!familiesModal) return;
  familiesModal.classList.remove("active");
  if (releaseFamiliesTrap) { releaseFamiliesTrap(); releaseFamiliesTrap = null; }
  updateBodyScrollLock();
}

if (openFamiliesIndexBtn) openFamiliesIndexBtn.addEventListener("click", openFamiliesModal);
if (closeFamiliesModalBtn) closeFamiliesModalBtn.addEventListener("click", closeFamiliesModal);
if (familiesModal) {
  familiesModal.addEventListener("click", (e) => {
    if (e.target === familiesModal) closeFamiliesModal();
  });
}
if (familiesSearchInput) familiesSearchInput.addEventListener("input", renderFamiliesIndex);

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
      missingFieldKey = "any";
      categoryButtons.forEach((b) => b.classList.toggle("active", b.dataset.category === "all"));
      guestBanner.classList.remove("visible");
      renderOutsideBanner(allMartyrs);
      renderDetainedBanner(allMartyrs);
      syncMissingUi();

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
  releaseBattlesTrap = activateFocusTrap(battlesModal);
}

function closeBattlesModal() {
  battlesModal.classList.remove("active");
  if (releaseBattlesTrap) { releaseBattlesTrap(); releaseBattlesTrap = null; }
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
  if (needsCompletionOnly) missingFieldKey = "any";
  syncMissingUi();
  visibleLimit = getDefaultPageSize();
  setToolbarPopover("");
  renderMartyrs();
});

if (missingOnlyToggle) {
  missingOnlyToggle.addEventListener("change", () => {
    needsCompletionOnly = missingOnlyToggle.checked;
    syncMissingUi();
    visibleLimit = getDefaultPageSize();
    renderMartyrs();
  });
}

if (missingFieldFilter) {
  missingFieldFilter.addEventListener("change", () => {
    missingFieldKey = missingFieldFilter.value || "any";
    needsCompletionOnly = true;
    syncMissingUi();
    visibleLimit = getDefaultPageSize();
    renderMartyrs();
  });
}

/* === 8. الإحصائيات والشريط الزمني وفي مثل هذا اليوم === */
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
    if (key) battlesSet.add(key);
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
      if (record) detailApi.openDetailModal(record, true);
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

/* === 9. عرض البطاقات وجدار الشهداء === */
function renderMartyrs() {
  martyrsContainer.setAttribute("aria-busy", "false");
  martyrsContainer.classList.toggle("wall-view", viewMode === "wall");
  const qNorm = normalizeArabic(searchInput.value);
  const selectedRole = roleFilter ? roleFilter.value : "";
  const selectedYear = yearFilter.value;
  const selectedBattle = battleFilter.value;
  const selectedBattleKey = canonicalBattleKey(selectedBattle);
  const sortBy = sortFilter.value;

  const hasActiveFilters = Boolean(
    qNorm || selectedRole || selectedYear || selectedBattle || selectedCategory !== "all" || needsCompletionOnly
  );
  resetFiltersBtn.classList.toggle("visible", hasActiveFilters);
  syncActiveFiltersBadge();

  const filtered = allMartyrs.filter((item) => {
    const cat = item.category || "native";
    const matchesCat =
      selectedCategory === "all" ||
      (selectedCategory === "detained"
        ? isDetentionVictim(item)
        : selectedCategory === "outside_native"
          ? isNativeMartyredOutside(item)
          : cat === selectedCategory);
    const matchesRole =
      !selectedRole ||
      (selectedRole === "female" ? isFemale(item) : item.humanitarianRole === selectedRole);
    const matchesYear = !selectedYear || extractYear(item.martyrdomDate) === selectedYear;
    const matchesBattle = !selectedBattleKey || canonicalBattleKey(item.battle) === selectedBattleKey;
    const matchesIncomplete = !needsCompletionOnly || hasMissingField(item, missingFieldKey);

    if (!matchesCat || !matchesRole || !matchesYear || !matchesBattle || !matchesIncomplete) return false;
    if (!qNorm) return true;

    const searchable = normalizeArabic([
      item.fullName,
      item.nickname,
      item.originTown,
      item.battle,
      item.martyrdomPlace,
      item.cause,
      item.verificationSource,
      getHumanitarianRoleLabel(item.humanitarianRole, item.gender)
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
    groupCardBtn.hidden = !canMakeGroupCard;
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
    }
  }

  exportBookletBtn.hidden = filtered.length === 0;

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
          ? `<img src="${escapeHtml(tilePhotoSrc)}" alt="${escapeHtml(item.fullName)}" loading="lazy" decoding="async" />`
          : `<div class="wall-tile-placeholder">${placeholderFlagSvg}</div>`;
        const guestPill = item.category === "guest"
          ? `<span class="wall-tile-guest-dot">على ثرى الرحيبة</span>`
          : "";
        return `
          <article class="wall-tile" data-id="${escapeHtml(item.id)}" role="button" tabindex="0" aria-label="عرض سيرة ${martyrTitle(item)} ${escapeHtml(item.fullName)}" title="${escapeHtml(item.fullName)}">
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
    const isDetailed = cardDensity === "detailed";
    martyrsContainer.innerHTML = sliced
      .map((item) => {
        const cardPhotoSrc = item.thumbUrl || item.photoUrl || item.thumb || item.photo || "";
        const photoHtml = cardPhotoSrc
          ? `<img src="${escapeHtml(cardPhotoSrc)}" alt="${escapeHtml(item.fullName)}" loading="lazy" decoding="async" />`
          : placeholderFlagSvg;

        const isGuest = item.category === "guest";
        const guestBadge = isGuest
          ? `<span class="martyr-badge">${isFemale(item) ? "ارتقت" : "ارتقى"} على ثرى الرحيبة${item.originTown ? ` — من أبناء ${escapeHtml(item.originTown)}` : ""}</span>`
          : "";

        const outsideBadge = isNativeMartyredOutside(item)
          ? `<span class="outside-badge">${isFemale(item) ? "ارتقت خارج الرحيبة" : "ارتقى خارج الرحيبة"}</span>`
          : "";

        const roleLabel = getHumanitarianRoleLabel(item.humanitarianRole, item.gender);
        const roleBadge = roleLabel
          ? `<span class="role-badge">${escapeHtml(roleLabel)}</span>`
          : "";

        const detainedBadge = isDetentionVictim(item)
          ? `<span class="detained-badge">شهيد معتقل</span>`
          : "";

        const verifyBadge = item.verificationSource
          ? `<span class="verify-badge">${escapeHtml(item.verificationSource)}</span>`
          : "";

        const missingBadges = needsCompletionOnly
          ? getMissingFields(item)
              .map((m) => `<span class="missing-tag">${escapeHtml(m.label)}</span>`)
              .join("")
          : "";

        const placeLabel = isDetentionVictim(item) ? "المعتقل / الفرع" : "المكان";

        const storyExcerptHtml =
          isDetailed && item.story && item.story.trim()
            ? `<div class="martyr-story-excerpt">«${escapeHtml(truncateText(item.story, 125))}»</div>`
            : "";

        return `
          <article class="martyr-card${isDetailed ? " detailed-card" : ""}" data-id="${escapeHtml(item.id)}" role="button" tabindex="0" aria-label="عرض سيرة ${martyrTitle(item)} ${escapeHtml(item.fullName)}">
            <div class="martyr-photo">${photoHtml}</div>
            <div class="martyr-body">
              ${(guestBadge || outsideBadge || roleBadge || detainedBadge || verifyBadge || missingBadges) ? `<div class="martyr-badges-row">${guestBadge}${outsideBadge}${roleBadge}${detainedBadge}${verifyBadge}${missingBadges}</div>` : ""}
              <div class="martyr-name">${escapeHtml(item.fullName)}</div>
              ${item.nickname ? `<div class="martyr-nickname">${escapeHtml(item.nickname)}</div>` : ""}
              <div class="martyr-meta">الاستشهاد: ${escapeHtml(item.martyrdomDate || "-")}</div>
              <div class="martyr-meta">${placeLabel}: ${escapeHtml(item.martyrdomPlace || "-")}</div>
              ${item.battle ? `<div class="martyr-meta">المعركة: ${escapeHtml(item.battle)}</div>` : ""}
              ${storyExcerptHtml}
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
    const openRecord = () => {
      const record = allMartyrs.find((m) => m.id === card.dataset.id);
      if (record) detailApi.openDetailModal(record, true);
    };
    card.addEventListener("click", openRecord);
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openRecord();
      }
    });
  });
}

loadMoreBtn.addEventListener("click", () => {
  visibleLimit += getDefaultPageSize();
  renderMartyrs();
});

/* === 10. تهيئة وحدات التفاصيل والنماذج والاستوديو === */
detailApi = initArchiveDetail({
  db,
  ref,
  get,
  photoCache,
  fetchFullPhoto,
  getAllMartyrs: () => allMartyrs,
  getFormsApi: () => formsApi,
  getStudioApi: () => studioApi,
  getDetailLayout: () => detailLayout,
  yearFilter,
  battleFilter,
  filtersAnchor,
  resetVisibleLimit: () => { visibleLimit = getDefaultPageSize(); },
  renderTimeline,
  renderMartyrs,
  updateBodyScrollLock
});

formsApi = initArchiveForms({
  getAllMartyrs: () => allMartyrs,
  getSelectedCategory: () => selectedCategory,
  openDetailModal: detailApi.openDetailModal,
  updateBodyScrollLock
});

studioApi = initStudioAndExport({
  escapeHtml,
  extractYear,
  calculateAgeAtMartyrdom,
  formatMartyrsCountAr,
  buildDirectUrl,
  fetchFullPhoto,
  fetchMartyrTributes: detailApi.fetchMartyrTributes,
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

/* === 11. نافذة المنهجية وأحداث الإغلاق والفلاتر === */
function openMethodologyModal() {
  methodologyModal.classList.add("active");
  updateBodyScrollLock();
  releaseMethodTrap = activateFocusTrap(methodologyModal);
}

function closeMethodologyModal() {
  methodologyModal.classList.remove("active");
  if (releaseMethodTrap) { releaseMethodTrap(); releaseMethodTrap = null; }
  updateBodyScrollLock();
}

if (footerMethodologyBtn) footerMethodologyBtn.addEventListener("click", openMethodologyModal);
closeMethodologyBtn.addEventListener("click", closeMethodologyModal);

methodologyModal.addEventListener("click", (e) => {
  if (e.target === methodologyModal) closeMethodologyModal();
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    setToolbarPopover("");
    if (formsApi.isTributeOpen()) formsApi.closeTributeModal();
    else if (document.getElementById("bookletModal")?.classList.contains("active")) studioApi.closeBookletModal();
    else if (document.getElementById("cardStudioModal")?.classList.contains("active")) studioApi.closeCardStudio();
    else if (iosInstallModal.classList.contains("active")) closeIosInstallModal();
    else if (familiesModal && familiesModal.classList.contains("active")) closeFamiliesModal();
    else if (battlesModal.classList.contains("active")) closeBattlesModal();
    else if (formsApi.isCorrectionOpen()) formsApi.closeCorrectionModal();
    else if (methodologyModal.classList.contains("active")) closeMethodologyModal();
    else if (detailApi.isDetailOpen()) detailApi.closeDetailModal();
    else if (formsApi.isAddOpen()) formsApi.closeAddModal();
  }
});

resetFiltersBtn.addEventListener("click", () => {
  searchInput.value = "";
  if (roleFilter) roleFilter.value = "";
  yearFilter.value = "";
  battleFilter.value = "";
  sortFilter.value = "created_desc";
  selectedCategory = "all";
  needsCompletionOnly = false;
  missingFieldKey = "any";
  visibleLimit = getDefaultPageSize();
  categoryButtons.forEach((b) => b.classList.toggle("active", b.dataset.category === "all"));
  guestBanner.classList.remove("visible");
  renderOutsideBanner(allMartyrs);
  renderDetainedBanner(allMartyrs);
  syncMissingUi();
  setToolbarPopover("");
  renderTimeline(allMartyrs);
  renderMartyrs();
});

const debouncedSearchRender = debounce(() => {
  visibleLimit = getDefaultPageSize();
  renderMartyrs();
}, 150);

searchInput.addEventListener("input", debouncedSearchRender);
if (roleFilter) {
  roleFilter.addEventListener("change", () => {
    visibleLimit = getDefaultPageSize();
    renderMartyrs();
  });
}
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

/* === 12. الاستماع اللحظي لبيانات الشهداء === */
onValue(
  martyrsRef,
  (snapshot) => {
    const data = snapshot.val() || {};
    allMartyrs = Object.entries(data).map(([id, val]) => ({ id, ...val }));
    updateStats(allMartyrs);
    updateToolbarCounts(allMartyrs);
    renderOutsideBanner(allMartyrs);
    renderDetainedBanner(allMartyrs);
    renderMemorySpotlight(allMartyrs, false);
    renderOnThisDay(allMartyrs);
    populateFilters(allMartyrs);
    renderTimeline(allMartyrs);
    renderMartyrs();
    if (battlesModal.classList.contains("active")) {
      renderBattlesIndex();
    }
    if (familiesModal && familiesModal.classList.contains("active")) {
      renderFamiliesIndex();
    }

    if (!deepLinkHandled) {
      deepLinkHandled = true;
      const targetId = new URLSearchParams(window.location.search).get("id");
      if (targetId) {
        const match = allMartyrs.find((m) => m.id === targetId);
        if (match) detailApi.openDetailModal(match, false);
      }
    }
  },
  (error) => {
    martyrsContainer.setAttribute("aria-busy", "false");
    martyrsContainer.innerHTML = `<div class="empty-box">تعذر تحميل السجلات: ${escapeHtml(error.message)}</div>`;
  }
);
