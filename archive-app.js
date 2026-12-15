/* === النواة الرئيسية لأرشيف شهداء مدينة الرحيبة === */

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getDatabase, ref, onValue, get } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import { initStudioAndExport } from "/studio-export.js";
import {
  CORE_BATTLES,
  placeholderFlagSvg,
  SHARE_ICON_SVG,
  EDIT_ICON_SVG,
  escapeHtml,
  isFemale,
  martyrTitle,
  getHumanitarianRoleLabel,
  isDetentionVictim,
  getFamilyRelatives,
  normalizeArabic,
  canonicalBattleKey,
  getBattleDisplayMap,
  extractYear,
  parseDateParts,
  parseSortableTimestamp,
  calculateAgeAtMartyrdom,
  calculateDetentionDuration,
  findMartyredWith,
  isMissingPhoto,
  isMissingStory,
  needsCompletion,
  formatMartyrsCountAr,
  truncateText,
  getTodayArabicLabel,
  formatTributeDate,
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
let viewMode = "cards";
try {
  const savedView = localStorage.getItem("ruhaybah_view_mode");
  if (savedView === "wall" || savedView === "cards") viewMode = savedView;
} catch {}

let currentSpotlightId = "";
let visibleLimit = viewMode === "wall" ? WALL_PAGE_SIZE : PAGE_SIZE;
let deepLinkHandled = false;
let currentDetailItem = null;
let currentOtdMatches = [];
let currentFilteredMartyrs = [];

let releaseDetailTrap = null;
let releaseBattlesTrap = null;
let releaseMethodTrap = null;
let releaseIosTrap = null;

const photoCache = new Map();
const tributesCache = new Map();

/* === 4. مراجع عناصر الواجهة === */
const searchInput = document.getElementById("searchInput");
const roleFilter = document.getElementById("roleFilter");
const yearFilter = document.getElementById("yearFilter");
const battleFilter = document.getElementById("battleFilter");
const sortFilter = document.getElementById("sortFilter");
const resultsCountText = document.getElementById("resultsCountText");
const resetFiltersBtn = document.getElementById("resetFiltersBtn");
const guestBanner = document.getElementById("guestBanner");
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
const openBattlesIndexBtn = document.getElementById("openBattlesIndexBtn");
const battlesIndexCount = document.getElementById("battlesIndexCount");
const statBattlesCard = document.getElementById("statBattlesCard");
const viewCardsBtn = document.getElementById("viewCardsBtn");
const viewWallBtn = document.getElementById("viewWallBtn");
const battlesModal = document.getElementById("battlesModal");
const closeBattlesModalBtn = document.getElementById("closeBattlesModalBtn");
const battlesSearchInput = document.getElementById("battlesSearchInput");
const battlesIndexList = document.getElementById("battlesIndexList");
const exportBookletBtn = document.getElementById("exportBookletBtn");

const detailModal = document.getElementById("detailModal");
const closeDetailModalBtn = document.getElementById("closeDetailModalBtn");
const detailName = document.getElementById("detailName");
const detailContent = document.getElementById("detailContent");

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
    detailModal.classList.contains("active") ||
    methodologyModal.classList.contains("active") ||
    iosInstallModal.classList.contains("active") ||
    battlesModal.classList.contains("active") ||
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

/* === 6. التصنيفات وملف المعتقلات وطريقة العرض === */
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

viewCardsBtn.addEventListener("click", () => {
  applyViewMode("cards", true);
  setToolbarPopover("");
});
viewWallBtn.addEventListener("click", () => {
  applyViewMode("wall", true);
  setToolbarPopover("");
});
applyViewMode(viewMode, false);

/* === 7. شهيد من الذاكرة وفهرس المعارك === */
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

  if (detainedTabCount) {
    detainedTabCount.textContent = approvedMartyrs.filter(isDetentionVictim).length;
  }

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
      renderDetainedBanner(allMartyrs);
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
  needsHelpBtn.classList.toggle("active", needsCompletionOnly);
  needsHelpBtn.setAttribute("aria-pressed", needsCompletionOnly ? "true" : "false");
  incompleteBanner.classList.toggle("visible", needsCompletionOnly);
  visibleLimit = getDefaultPageSize();
  setToolbarPopover("");
  renderMartyrs();
});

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
      (selectedCategory === "detained" ? isDetentionVictim(item) : cat === selectedCategory);
    const matchesRole =
      !selectedRole ||
      (selectedRole === "female" ? isFemale(item) : item.humanitarianRole === selectedRole);
    const matchesYear = !selectedYear || extractYear(item.martyrdomDate) === selectedYear;
    const matchesBattle = !selectedBattleKey || canonicalBattleKey(item.battle) === selectedBattleKey;
    const matchesIncomplete = !needsCompletionOnly || needsCompletion(item);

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
          ? [
              isMissingPhoto(item) ? `<span class="missing-tag">بحاجة لصورة</span>` : "",
              isMissingStory(item) ? `<span class="missing-tag">بحاجة لسيرة</span>` : ""
            ].join("")
          : "";

        const placeLabel = isDetentionVictim(item) ? "المعتقل / الفرع" : "المكان";

        return `
          <article class="martyr-card" data-id="${escapeHtml(item.id)}" role="button" tabindex="0" aria-label="عرض سيرة ${martyrTitle(item)} ${escapeHtml(item.fullName)}">
            <div class="martyr-photo">${photoHtml}</div>
            <div class="martyr-body">
              ${(guestBadge || roleBadge || detainedBadge || verifyBadge || missingBadges) ? `<div class="martyr-badges-row">${guestBadge}${roleBadge}${detainedBadge}${verifyBadge}${missingBadges}</div>` : ""}
              <div class="martyr-name">${escapeHtml(item.fullName)}</div>
              ${item.nickname ? `<div class="martyr-nickname">${escapeHtml(item.nickname)}</div>` : ""}
              <div class="martyr-meta">الاستشهاد: ${escapeHtml(item.martyrdomDate || "-")}</div>
              <div class="martyr-meta">${placeLabel}: ${escapeHtml(item.martyrdomPlace || "-")}</div>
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
    const openRecord = () => {
      const record = allMartyrs.find((m) => m.id === card.dataset.id);
      if (record) openDetailModal(record, true);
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

/* === 10. نافذة تفاصيل الشهيد والعائلة و«استشهدوا معه» والذكريات === */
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

function buildFamilyRelativesHtml(item) {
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
  currentDetailItem = item;
  detailName.textContent = item.fullName || `تفاصيل ${martyrTitle(item)}`;

  const initialPhoto = item.photoUrl || photoCache.get(item.id) || item.photo || item.thumbUrl || item.thumb || "";
  const photoBlock = initialPhoto
    ? `<img id="detailPhotoImg" class="detail-photo" src="${escapeHtml(initialPhoto)}" alt="${escapeHtml(item.fullName)}" decoding="async" />`
    : "";

  const isGuest = item.category === "guest";
  const originRow = isGuest
    ? `<div class="detail-row"><span>البلدة الأصلية:</span> ${escapeHtml(item.originTown || "-")}</div>`
    : `<div class="detail-row"><span>التصنيف:</span> من أبناء مدينة الرحيبة</div>`;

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

  const familyHtml = buildFamilyRelativesHtml(item);
  const comradesHtml = buildMartyredWithHtml(item);

  detailContent.innerHTML = `
    ${photoBlock}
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
    ${item.story ? `<div class="detail-story">${escapeHtml(item.story)}</div>` : ""}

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

/* === 11. تهيئة وحدات النماذج والاستوديو === */
formsApi = initArchiveForms({
  getAllMartyrs: () => allMartyrs,
  getSelectedCategory: () => selectedCategory,
  openDetailModal,
  updateBodyScrollLock
});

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

/* === 12. نافذة المنهجية وأحداث الإغلاق والفلاتر === */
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
closeDetailModalBtn.addEventListener("click", closeDetailModal);

detailModal.addEventListener("click", (e) => {
  if (e.target === detailModal) closeDetailModal();
});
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
    else if (battlesModal.classList.contains("active")) closeBattlesModal();
    else if (formsApi.isCorrectionOpen()) formsApi.closeCorrectionModal();
    else if (methodologyModal.classList.contains("active")) closeMethodologyModal();
    else if (detailModal.classList.contains("active")) closeDetailModal();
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
  visibleLimit = getDefaultPageSize();
  categoryButtons.forEach((b) => b.classList.toggle("active", b.dataset.category === "all"));
  guestBanner.classList.remove("visible");
  renderDetainedBanner(allMartyrs);
  needsHelpBtn.classList.remove("active");
  needsHelpBtn.setAttribute("aria-pressed", "false");
  incompleteBanner.classList.remove("visible");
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

/* === 13. الاستماع اللحظي لبيانات الشهداء === */
onValue(
  martyrsRef,
  (snapshot) => {
    const data = snapshot.val() || {};
    allMartyrs = Object.entries(data).map(([id, val]) => ({ id, ...val }));
    updateStats(allMartyrs);
    updateToolbarCounts(allMartyrs);
    renderDetainedBanner(allMartyrs);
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
    martyrsContainer.innerHTML = `<div class="empty-box">تعذر تحميل السجلات: ${escapeHtml(error.message)}</div>`;
  }
);
