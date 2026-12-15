/* === التطبيق الرئيسي لأرشيف شهداء مدينة الرحيبة === */

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getDatabase, ref, get, onValue } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import {
  placeholderFlagSvg,
  escapeHtml,
  martyrTitle,
  isDetentionVictim,
  isNativeMartyredOutside,
  buildMartyrFamilies,
  getMissingFields,
  hasMissingField,
  canonicalBattleKey,
  getBattleDisplayMap,
  extractYear,
  calculateAgeAtMartyrdom,
  formatMartyrsCountAr,
  buildDirectUrl,
  activateFocusTrap
} from "/archive-utils.js";
import { initArchiveForms } from "/archive-forms.js";
import { initArchiveDetail } from "/archive-detail.js";
import { initStudioAndExport } from "/studio-export.js";
import { initPrintAndBooklet } from "/print-booklet.js";

const firebaseConfig = window.FIREBASE_CONFIG || {};
const app = initializeApp(firebaseConfig);
const db = getDatabase(app);

const INITIAL_BATCH_SIZE = 24;
const LOAD_MORE_STEP = 24;
const FONT_SCALE_KEY = "ruhaybah_font_scale";
const VIEW_MODE_KEY = "ruhaybah_view_mode";
const CARD_DENSITY_KEY = "ruhaybah_card_density";
const DETAIL_LAYOUT_KEY = "ruhaybah_detail_layout";
const OFFLINE_CACHE_KEY = "ruhaybah_martyrs_offline_v5";

const ARABIC_MONTHS = [
  "كانون الثاني", "شباط", "آذار", "نيسان", "أيار", "حزيران",
  "تموز", "آب", "أيلول", "تشرين الأول", "تشرين الثاني", "كانون الأول"
];

function getTodayArabicLabel() {
  const now = new Date();
  return `${now.getDate()} ${ARABIC_MONTHS[now.getMonth()]}`;
}

function extractMonthDay(dateStr) {
  const match = String(dateStr || "").match(/(\d{1,2})[-/](\d{1,2})$/);
  if (!match) return "";
  return `${String(Number(match[1])).padStart(2, "0")}-${String(Number(match[2])).padStart(2, "0")}`;
}

function getTodayMonthDay() {
  const now = new Date();
  return `${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function formatMonthDayAr(md) {
  const parts = String(md || "").split("-");
  if (parts.length !== 2) return md || "";
  const mIdx = Number(parts[0]) - 1;
  const day = Number(parts[1]);
  if (mIdx < 0 || mIdx > 11 || !day) return md;
  return `${day} ${ARABIC_MONTHS[mIdx]}`;
}

const martyrsContainer = document.getElementById("martyrsContainer");
const searchInput = document.getElementById("searchInput");
const roleFilter = document.getElementById("roleFilter");
const yearFilter = document.getElementById("yearFilter");
const battleFilter = document.getElementById("battleFilter");
const missingOnlyToggle = document.getElementById("missingOnlyToggle");
const missingFieldFilter = document.getElementById("missingFieldFilter");
const sortFilter = document.getElementById("sortFilter");
const resetFiltersBtn = document.getElementById("resetFiltersBtn");
const activeFiltersBadge = document.getElementById("activeFiltersBadge");
const filtersPopoverBtn = document.getElementById("filtersPopoverBtn");
const filtersPopover = document.getElementById("filtersPopover");
const archiveToolsPopoverBtn = document.getElementById("archiveToolsPopoverBtn");
const archiveToolsPopover = document.getElementById("archiveToolsPopover");
const resultsCountText = document.getElementById("resultsCountText");
const guestBanner = document.getElementById("guestBanner");
const outsideBanner = document.getElementById("outsideBanner");
const detainedBanner = document.getElementById("detainedBanner");
const incompleteBanner = document.getElementById("incompleteBanner");
const incompleteBannerText = document.getElementById("incompleteBannerText");
const outsideTabCount = document.getElementById("outsideTabCount");
const detainedTabCount = document.getElementById("detainedTabCount");
const categoryBtns = document.querySelectorAll(".cat-btn");

const statTotalMartyrs = document.getElementById("statTotalMartyrs");
const statGuestMartyrs = document.getElementById("statGuestMartyrs");
const statBattles = document.getElementById("statBattles");
const statBattlesCard = document.getElementById("statBattlesCard");
const statYearRange = document.getElementById("statYearRange");

const timelineSection = document.getElementById("timelineSection");
const timelineBars = document.getElementById("timelineBars");
const onThisDayBanner = document.getElementById("onThisDayBanner");
const onThisDayTitle = document.getElementById("onThisDayTitle");
const onThisDayList = document.getElementById("onThisDayList");
const otdGenerateCardBtn = document.getElementById("otdGenerateCardBtn");
const memorySpotlight = document.getElementById("memorySpotlight");
const filtersAnchor = document.getElementById("filtersAnchor");

const loadMoreWrap = document.getElementById("loadMoreWrap");
const loadMoreBtn = document.getElementById("loadMoreBtn");

const needsHelpBtn = document.getElementById("needsHelpBtn");
const needsHelpCount = document.getElementById("needsHelpCount");
const groupCardBtn = document.getElementById("groupCardBtn");
const viewCardsBtn = document.getElementById("viewCardsBtn");
const viewWallBtn = document.getElementById("viewWallBtn");
const densityCompactBtn = document.getElementById("densityCompactBtn");
const densityDetailedBtn = document.getElementById("densityDetailedBtn");
const layoutMetaFirstBtn = document.getElementById("layoutMetaFirstBtn");
const layoutStoryFirstBtn = document.getElementById("layoutStoryFirstBtn");

const fontDecBtn = document.getElementById("fontDecBtn");
const fontResetBtn = document.getElementById("fontResetBtn");
const fontIncBtn = document.getElementById("fontIncBtn");

const installAppBtn = document.getElementById("installAppBtn");
const iosInstallModal = document.getElementById("iosInstallModal");
const closeIosInstallBtn = document.getElementById("closeIosInstallBtn");
const okIosInstallBtn = document.getElementById("okIosInstallBtn");

const battlesModal = document.getElementById("battlesModal");
const closeBattlesModalBtn = document.getElementById("closeBattlesModalBtn");
const battlesSearchInput = document.getElementById("battlesSearchInput");
const battlesIndexList = document.getElementById("battlesIndexList");
const battlesIndexCount = document.getElementById("battlesIndexCount");

const familiesModal = document.getElementById("familiesModal");
const closeFamiliesModalBtn = document.getElementById("closeFamiliesModalBtn");
const familiesSearchInput = document.getElementById("familiesSearchInput");
const familiesIndexList = document.getElementById("familiesIndexList");
const familiesIndexCount = document.getElementById("familiesIndexCount");

const methodologyModal = document.getElementById("methodologyModal");
const footerMethodologyBtn = document.getElementById("footerMethodologyBtn");
const closeMethodologyBtn = document.getElementById("closeMethodologyBtn");

let allMartyrs = [];
let selectedCategory = "all";
let needsCompletionOnly = false;
let currentFilteredList = [];
let visibleLimit = INITIAL_BATCH_SIZE;
let spotlightMartyrId = null;
let lastSpotlightPickTime = 0;

const selectedMartyrIds = new Set();

const photoCache = new Map();
const pendingPhotoFetches = new Map();

let deferredInstallPrompt = null;
let releaseBattlesTrap = null;
let releaseFamiliesTrap = null;
let releaseMethodologyTrap = null;
let releaseIosTrap = null;

function readSavedFontScale() {
  try {
    const saved = localStorage.getItem(FONT_SCALE_KEY);
    if (saved === "md" || saved === "lg") return saved;
  } catch {}
  return "sm";
}

function applyFontScale(scale) {
  const valid = scale === "md" || scale === "lg" ? scale : "sm";
  if (valid === "sm") {
    document.documentElement.removeAttribute("data-font-scale");
  } else {
    document.documentElement.setAttribute("data-font-scale", valid);
  }
  fontDecBtn.classList.toggle("active", valid === "sm");
  fontResetBtn.classList.toggle("active", valid === "md");
  fontIncBtn.classList.toggle("active", valid === "lg");
  fontDecBtn.disabled = valid === "sm";
  fontIncBtn.disabled = valid === "lg";
  try {
    localStorage.setItem(FONT_SCALE_KEY, valid);
  } catch {}
}

function stepFontScale(direction) {
  const order = ["sm", "md", "lg"];
  const current = readSavedFontScale();
  const idx = order.indexOf(current);
  const next = order[Math.max(0, Math.min(order.length - 1, idx + direction))];
  applyFontScale(next);
}

fontDecBtn.addEventListener("click", () => stepFontScale(-1));
fontResetBtn.addEventListener("click", () => applyFontScale("md"));
fontIncBtn.addEventListener("click", () => stepFontScale(1));
applyFontScale(readSavedFontScale());

function readSavedViewMode() {
  try {
    return localStorage.getItem(VIEW_MODE_KEY) === "wall" ? "wall" : "cards";
  } catch {
    return "cards";
  }
}

function applyViewMode(mode) {
  const isWall = mode === "wall";
  martyrsContainer.classList.toggle("wall-view", isWall);
  viewCardsBtn.classList.toggle("active", !isWall);
  viewWallBtn.classList.toggle("active", isWall);
  viewCardsBtn.setAttribute("aria-pressed", !isWall ? "true" : "false");
  viewWallBtn.setAttribute("aria-pressed", isWall ? "true" : "false");
  try {
    localStorage.setItem(VIEW_MODE_KEY, isWall ? "wall" : "cards");
  } catch {}
}

function readSavedCardDensity() {
  try {
    return localStorage.getItem(CARD_DENSITY_KEY) === "detailed" ? "detailed" : "compact";
  } catch {
    return "compact";
  }
}

function applyCardDensity(density) {
  const isDetailed = density === "detailed";
  densityCompactBtn.classList.toggle("active", !isDetailed);
  densityDetailedBtn.classList.toggle("active", isDetailed);
  densityCompactBtn.setAttribute("aria-pressed", !isDetailed ? "true" : "false");
  densityDetailedBtn.setAttribute("aria-pressed", isDetailed ? "true" : "false");
  try {
    localStorage.setItem(CARD_DENSITY_KEY, isDetailed ? "detailed" : "compact");
  } catch {}
}

function readSavedDetailLayout() {
  try {
    return localStorage.getItem(DETAIL_LAYOUT_KEY) === "story_first" ? "story_first" : "meta_first";
  } catch {
    return "meta_first";
  }
}

function applyDetailLayout(layout) {
  const isStoryFirst = layout === "story_first";
  layoutMetaFirstBtn.classList.toggle("active", !isStoryFirst);
  layoutStoryFirstBtn.classList.toggle("active", isStoryFirst);
  layoutMetaFirstBtn.setAttribute("aria-pressed", !isStoryFirst ? "true" : "false");
  layoutStoryFirstBtn.setAttribute("aria-pressed", isStoryFirst ? "true" : "false");
  try {
    localStorage.setItem(DETAIL_LAYOUT_KEY, isStoryFirst ? "story_first" : "meta_first");
  } catch {}
}

viewCardsBtn.addEventListener("click", () => {
  if (readSavedViewMode() !== "cards") {
    applyViewMode("cards");
    renderMartyrs();
  }
});
viewWallBtn.addEventListener("click", () => {
  if (readSavedViewMode() !== "wall") {
    applyViewMode("wall");
    renderMartyrs();
  }
});
densityCompactBtn.addEventListener("click", () => {
  if (readSavedCardDensity() !== "compact") {
    applyCardDensity("compact");
    renderMartyrs();
  }
});
densityDetailedBtn.addEventListener("click", () => {
  if (readSavedCardDensity() !== "detailed") {
    applyCardDensity("detailed");
    renderMartyrs();
  }
});
layoutMetaFirstBtn.addEventListener("click", () => {
  if (readSavedDetailLayout() !== "meta_first") {
    applyDetailLayout("meta_first");
    if (detailApi.isDetailOpen() && detailApi.getCurrentDetailItem()) {
      detailApi.openDetailModal(detailApi.getCurrentDetailItem(), false);
    }
  }
});
layoutStoryFirstBtn.addEventListener("click", () => {
  if (readSavedDetailLayout() !== "story_first") {
    applyDetailLayout("story_first");
    if (detailApi.isDetailOpen() && detailApi.getCurrentDetailItem()) {
      detailApi.openDetailModal(detailApi.getCurrentDetailItem(), false);
    }
  }
});

applyViewMode(readSavedViewMode());
applyCardDensity(readSavedCardDensity());
applyDetailLayout(readSavedDetailLayout());

function saveOfflineSnapshot(list) {
  try {
    const compactList = list.map((m) => ({
      ...m,
      photo: m.photoUrl || m.thumbUrl || m.photo || "",
      thumb: m.thumbUrl || m.photoUrl || m.thumb || ""
    }));
    localStorage.setItem(OFFLINE_CACHE_KEY, JSON.stringify(compactList));
  } catch {}
}

function loadOfflineSnapshot() {
  try {
    const raw = localStorage.getItem(OFFLINE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length ? parsed : null;
  } catch {
    return null;
  }
}

function isStandaloneMode() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: fullscreen)").matches ||
    window.navigator.standalone === true
  );
}

function isIosSafariBrowser() {
  const ua = window.navigator.userAgent || "";
  const isIos = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isWebkit = /WebKit/i.test(ua);
  const isExcludedIosBrowser = /CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua);
  return isIos && isWebkit && !isExcludedIosBrowser;
}

function refreshInstallButtonVisibility() {
  if (isStandaloneMode()) {
    installAppBtn.classList.remove("visible");
    return;
  }
  if (deferredInstallPrompt || isIosSafariBrowser()) {
    installAppBtn.classList.add("visible");
  } else {
    installAppBtn.classList.remove("visible");
  }
}

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  refreshInstallButtonVisibility();
});

window.addEventListener("appinstalled", () => {
  deferredInstallPrompt = null;
  installAppBtn.classList.remove("visible");
});

function closeIosInstallModal() {
  iosInstallModal.classList.remove("active");
  if (releaseIosTrap) { releaseIosTrap(); releaseIosTrap = null; }
  updateBodyScrollLock();
}

installAppBtn.addEventListener("click", async () => {
  if (deferredInstallPrompt) {
    deferredInstallPrompt.prompt();
    try {
      await deferredInstallPrompt.userChoice;
    } catch {}
    deferredInstallPrompt = null;
    refreshInstallButtonVisibility();
    return;
  }
  if (isIosSafariBrowser()) {
    iosInstallModal.classList.add("active");
    updateBodyScrollLock();
    if (releaseIosTrap) releaseIosTrap();
    releaseIosTrap = activateFocusTrap(iosInstallModal);
  }
});

closeIosInstallBtn.addEventListener("click", closeIosInstallModal);
okIosInstallBtn.addEventListener("click", closeIosInstallModal);
iosInstallModal.addEventListener("click", (e) => {
  if (e.target === iosInstallModal) closeIosInstallModal();
});

refreshInstallButtonVisibility();

function updateBodyScrollLock() {
  const anyOpen = document.querySelector(".modal-backdrop.active") !== null;
  document.body.style.overflow = anyOpen ? "hidden" : "";
}

function setPopoverOpen(which) {
  const openFilters = which === "filters";
  const openTools = which === "tools";
  filtersPopover.classList.toggle("open", openFilters);
  filtersPopoverBtn.setAttribute("aria-expanded", openFilters ? "true" : "false");
  archiveToolsPopover.classList.toggle("open", openTools);
  archiveToolsPopoverBtn.setAttribute("aria-expanded", openTools ? "true" : "false");
}

filtersPopoverBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  setPopoverOpen(filtersPopover.classList.contains("open") ? "" : "filters");
});

archiveToolsPopoverBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  setPopoverOpen(archiveToolsPopover.classList.contains("open") ? "" : "tools");
});

document.addEventListener("click", (e) => {
  if (!e.target.closest(".toolbar-popover-wrap")) {
    setPopoverOpen("");
  }
  if (!e.target.closest(".action-group-wrap")) {
    document.querySelectorAll(".action-popover.open").forEach((pop) => {
      pop.classList.remove("open");
    });
    document.querySelectorAll(".action-group-trigger[aria-expanded='true']").forEach((btn) => {
      btn.setAttribute("aria-expanded", "false");
    });
  }
});

function closeMethodologyModal() {
  methodologyModal.classList.remove("active");
  if (releaseMethodologyTrap) { releaseMethodologyTrap(); releaseMethodologyTrap = null; }
  updateBodyScrollLock();
}

footerMethodologyBtn.addEventListener("click", () => {
  methodologyModal.classList.add("active");
  updateBodyScrollLock();
  if (releaseMethodologyTrap) releaseMethodologyTrap();
  releaseMethodologyTrap = activateFocusTrap(methodologyModal);
});
closeMethodologyBtn.addEventListener("click", closeMethodologyModal);
methodologyModal.addEventListener("click", (e) => {
  if (e.target === methodologyModal) closeMethodologyModal();
});

function resetVisibleLimit() {
  visibleLimit = INITIAL_BATCH_SIZE;
}

function getSelectedMartyrs() {
  if (!selectedMartyrIds.size) return [];
  return allMartyrs.filter((m) => selectedMartyrIds.has(m.id));
}

function updateGroupCardButton() {
  if (!groupCardBtn) return;
  const count = selectedMartyrIds.size;
  if (count >= 2) {
    groupCardBtn.hidden = false;
    groupCardBtn.innerHTML = `<span>توليد بطاقة جماعية (${count})</span><span>PNG</span>`;
  } else {
    groupCardBtn.hidden = true;
  }
}

async function fetchFullPhoto(item) {
  if (!item) return "";
  if (item.photoUrl) return item.photoUrl;
  if (photoCache.has(item.id)) return photoCache.get(item.id);
  if (item.photo && String(item.photo).startsWith("data:image")) {
    photoCache.set(item.id, item.photo);
    return item.photo;
  }
  if (!item.hasPhoto) return item.thumbUrl || item.thumb || "";
  if (pendingPhotoFetches.has(item.id)) return pendingPhotoFetches.get(item.id);

  const promise = get(ref(db, `martyr_photos/${item.id}`))
    .then((snap) => {
      const val = snap.val();
      const fullSrc = typeof val === "string" ? val : (val && val.photo) || item.thumbUrl || item.thumb || "";
      if (fullSrc) photoCache.set(item.id, fullSrc);
      return fullSrc;
    })
    .catch(() => item.thumbUrl || item.thumb || "")
    .finally(() => {
      pendingPhotoFetches.delete(item.id);
    });

  pendingPhotoFetches.set(item.id, promise);
  return promise;
}

function renderStats(list) {
  const total = list.length;
  const guestCount = list.filter((m) => m.category === "guest").length;
  const displayMap = getBattleDisplayMap(list);
  const years = [];

  list.forEach((m) => {
    const yr = extractYear(m.martyrdomDate);
    if (yr) years.push(Number(yr));
  });

  statTotalMartyrs.textContent = total;
  statGuestMartyrs.textContent = guestCount;
  statBattles.textContent = displayMap.size;
  battlesIndexCount.textContent = displayMap.size;

  const families = buildMartyrFamilies(list);
  if (familiesIndexCount) familiesIndexCount.textContent = families.length;

  const outsideCount = list.filter((m) => isNativeMartyredOutside(m)).length;
  const detainedCount = list.filter((m) => isDetentionVictim(m)).length;
  if (outsideTabCount) outsideTabCount.textContent = outsideCount;
  if (detainedTabCount) detainedTabCount.textContent = detainedCount;

  if (years.length > 0) {
    const minY = Math.min(...years);
    const maxY = Math.max(...years);
    statYearRange.textContent = minY === maxY ? `${minY}` : `${minY} – ${maxY}`;
  } else {
    statYearRange.textContent = "-";
  }
}

function populateYearFilter(list) {
  const prev = yearFilter.value;
  const yearSet = new Set();
  list.forEach((m) => {
    const yr = extractYear(m.martyrdomDate);
    if (yr) yearSet.add(yr);
  });
  const years = Array.from(yearSet).sort((a, b) => Number(b) - Number(a));
  yearFilter.innerHTML = '<option value="">كل السنوات</option>';
  years.forEach((yr) => {
    const opt = document.createElement("option");
    opt.value = yr;
    opt.textContent = yr;
    yearFilter.appendChild(opt);
  });
  if (prev && years.includes(prev)) {
    yearFilter.value = prev;
  }
}

function populateBattleFilter(list) {
  const prev = battleFilter.value;
  const displayMap = getBattleDisplayMap(list);
  const battles = Array.from(displayMap.values()).sort((a, b) => a.localeCompare(b, "ar"));
  battleFilter.innerHTML = '<option value="">كل المعارك والجبهات</option>';
  battles.forEach((b) => {
    const opt = document.createElement("option");
    opt.value = b;
    opt.textContent = b;
    battleFilter.appendChild(opt);
  });
  if (prev && battles.includes(prev)) {
    battleFilter.value = prev;
  }
}

function populateKnownBattlesDatalist(list) {
  const dl = document.getElementById("knownBattlesList");
  if (!dl) return;
  const displayMap = getBattleDisplayMap(list);
  const battles = Array.from(displayMap.values()).sort((a, b) => a.localeCompare(b, "ar"));
  dl.innerHTML = "";
  battles.forEach((b) => {
    const opt = document.createElement("option");
    opt.value = b;
    dl.appendChild(opt);
  });
}

function renderTimeline(list) {
  const countsMap = new Map();
  list.forEach((m) => {
    const yr = extractYear(m.martyrdomDate);
    if (yr) {
      countsMap.set(yr, (countsMap.get(yr) || 0) + 1);
    }
  });

  const years = Array.from(countsMap.keys()).sort((a, b) => Number(a) - Number(b));
  if (years.length < 2) {
    timelineSection.classList.remove("visible");
    timelineBars.innerHTML = "";
    return;
  }

  const maxCount = Math.max(...countsMap.values(), 1);
  const activeYear = yearFilter.value;

  timelineSection.classList.add("visible");
  timelineBars.innerHTML = years
    .map((yr) => {
      const cnt = countsMap.get(yr);
      const pct = Math.max(12, Math.round((cnt / maxCount) * 100));
      const isActive = activeYear === yr;
      return `
        <button
          type="button"
          class="t-bar-btn${isActive ? " active" : ""}"
          data-year="${escapeHtml(yr)}"
          title="تصفية حسب سنة ${escapeHtml(yr)} (${cnt})"
          aria-pressed="${isActive ? "true" : "false"}"
        >
          <span class="t-bar-count">${cnt}</span>
          <span class="t-bar-track">
            <span class="t-bar-fill" style="height:${pct}%;"></span>
          </span>
          <span class="t-bar-year">${escapeHtml(yr)}</span>
        </button>
      `;
    })
    .join("");

  timelineBars.querySelectorAll(".t-bar-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const clickedYear = btn.dataset.year;
      yearFilter.value = yearFilter.value === clickedYear ? "" : clickedYear;
      resetVisibleLimit();
      renderTimeline(allMartyrs);
      renderMartyrs();
    });
  });
}

function getCurrentOtdMatches() {
  const todayMd = getTodayMonthDay();
  return allMartyrs.filter((m) => extractMonthDay(m.martyrdomDate) === todayMd);
}

function renderOnThisDay(list) {
  const todayMd = getTodayMonthDay();
  const matches = list.filter((m) => extractMonthDay(m.martyrdomDate) === todayMd);

  if (!matches.length) {
    onThisDayBanner.classList.remove("visible");
    onThisDayList.innerHTML = "";
    return;
  }

  onThisDayTitle.textContent = `في مثل هذا اليوم (${formatMonthDayAr(todayMd)}) — ذكرى استشهاد`;
  onThisDayList.innerHTML = matches
    .map((m) => {
      const yr = extractYear(m.martyrdomDate);
      return `
        <button type="button" class="otd-chip" data-id="${escapeHtml(m.id)}">
          ${escapeHtml(m.fullName)}${yr ? ` <span>(${escapeHtml(yr)})</span>` : ""}
        </button>
      `;
    })
    .join("");

  onThisDayList.querySelectorAll(".otd-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      const found = allMartyrs.find((x) => x.id === chip.dataset.id);
      if (found) detailApi.openDetailModal(found);
    });
  });

  onThisDayBanner.classList.add("visible");
}

function pickSpotlightMartyr(list, forceNew = false) {
  const withStory = list.filter((m) => m.story && m.story.trim().length >= 35);
  const pool = withStory.length ? withStory : list;
  if (!pool.length) {
    spotlightMartyrId = null;
    return null;
  }

  const now = Date.now();
  const current = spotlightMartyrId ? pool.find((m) => m.id === spotlightMartyrId) : null;
  if (!forceNew && current && now - lastSpotlightPickTime < 30000) {
    return current;
  }

  const candidates = current && pool.length > 1 ? pool.filter((m) => m.id !== current.id) : pool;
  const picked = candidates[Math.floor(Math.random() * candidates.length)];
  spotlightMartyrId = picked.id;
  lastSpotlightPickTime = now;
  return picked;
}

function buildStoryExcerpt(story, maxLen = 155) {
  const clean = String(story || "").replace(/\s+/g, " ").trim();
  if (!clean) return "من أبناء مدينة الرحيبة الذين بذلوا أرواحهم دفاعاً عن أرضهم وأهلهم، نسأل الله أن يتقبله في عليين.";
  if (clean.length <= maxLen) return clean;
  return clean.slice(0, maxLen).trim() + "...";
}

function renderMemorySpotlight(list) {
  const picked = pickSpotlightMartyr(list, false);
  if (!picked) {
    memorySpotlight.classList.remove("visible");
    memorySpotlight.innerHTML = "";
    return;
  }

  const thumbSrc = picked.thumbUrl || picked.photoUrl || picked.thumb || picked.photo || "";
  const thumbHtml = thumbSrc
    ? `<img src="${escapeHtml(thumbSrc)}" alt="${escapeHtml(picked.fullName)}" loading="lazy" decoding="async" />`
    : `<div class="photo-placeholder-flag">${placeholderFlagSvg}</div>`;

  const yr = extractYear(picked.martyrdomDate);
  const metaParts = [];
  if (picked.martyrdomDate) metaParts.push(`استشهد في ${picked.martyrdomDate}`);
  else if (yr) metaParts.push(`سنة ${yr}`);
  if (picked.martyrdomPlace) metaParts.push(picked.martyrdomPlace);
  else if (picked.category === "guest" && picked.originTown) metaParts.push(`من ${picked.originTown}`);

  memorySpotlight.innerHTML = `
    <div id="memoryThumbBtn" class="memory-thumb" title="افتح سجل ${escapeHtml(picked.fullName)}">${thumbHtml}</div>
    <div class="memory-body">
      <div class="memory-top-row">
        <span class="memory-kicker">شهيد من الذاكرة</span>
        <button id="memoryShuffleBtn" class="memory-shuffle-btn" type="button">سجل آخر</button>
      </div>
      <div class="memory-name-line">
        <span class="memory-name">${escapeHtml(martyrTitle(picked))} ${escapeHtml(picked.fullName)}${picked.nickname ? ` (${escapeHtml(picked.nickname)})` : ""}</span>
        ${metaParts.length ? `<span class="memory-meta">• ${escapeHtml(metaParts.join(" • "))}</span>` : ""}
      </div>
      <div class="memory-excerpt">${escapeHtml(buildStoryExcerpt(picked.story))}</div>
    </div>
    <div class="memory-cta-col">
      <button id="memoryReadBtn" class="btn btn-sm" type="button">اقرأ السيرة</button>
    </div>
  `;

  memorySpotlight.classList.add("visible");

  const openPicked = () => detailApi.openDetailModal(picked);
  document.getElementById("memoryThumbBtn").addEventListener("click", openPicked);
  document.getElementById("memoryReadBtn").addEventListener("click", openPicked);
  document.getElementById("memoryShuffleBtn").addEventListener("click", () => {
    pickSpotlightMartyr(allMartyrs, true);
    renderMemorySpotlight(allMartyrs);
  });
}

function updateNeedsHelpCounter(list) {
  const count = list.filter((m) => hasMissingField(m, "any")).length;
  needsHelpCount.textContent = count;
  needsHelpBtn.classList.toggle("active", needsCompletionOnly);
  needsHelpBtn.setAttribute("aria-pressed", needsCompletionOnly ? "true" : "false");
}

function renderBanners() {
  guestBanner.classList.toggle("visible", selectedCategory === "guest");

  const outsideItems = allMartyrs.filter((m) => isNativeMartyredOutside(m));
  if (selectedCategory === "outside_native") {
    const placeCounts = new Map();
    outsideItems.forEach((m) => {
      const p = (m.martyrdomPlace || "").trim();
      if (p) placeCounts.set(p, (placeCounts.get(p) || 0) + 1);
    });
    const topPlaces = Array.from(placeCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);

    outsideBanner.innerHTML = `
      <div class="outside-banner-head">
        <strong>شهداء من أبناء مدينة الرحيبة ارتقوا خارجها (${outsideItems.length})</strong>
      </div>
      <p>يوثق هذا القسم أبناء وبنات مدينة الرحيبة الذين استشهدوا خارج المدينة في مختلف الجبهات والمناطق أو في المعتقلات.</p>
      ${
        topPlaces.length
          ? `<div class="detained-places-row">
              <span class="detained-places-label">أبرز مواقع الاستشهاد خارج الرحيبة:</span>
              ${topPlaces
                .map(
                  ([place, cnt]) =>
                    `<button type="button" class="filter-link-chip" data-outside-place="${escapeHtml(place)}">${escapeHtml(place)} (${cnt})</button>`
                )
                .join("")}
            </div>`
          : ""
      }
    `;
    outsideBanner.querySelectorAll("[data-outside-place]").forEach((btn) => {
      btn.addEventListener("click", () => {
        searchInput.value = btn.dataset.outsidePlace;
        resetVisibleLimit();
        renderMartyrs();
      });
    });
    outsideBanner.classList.add("visible");
  } else {
    outsideBanner.classList.remove("visible");
  }

  const detainedItems = allMartyrs.filter((m) => isDetentionVictim(m));
  if (selectedCategory === "detained") {
    const placeCounts = new Map();
    detainedItems.forEach((m) => {
      const p = (m.martyrdomPlace || "").trim();
      if (p) placeCounts.set(p, (placeCounts.get(p) || 0) + 1);
    });
    const topPrisons = Array.from(placeCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);

    detainedBanner.innerHTML = `
      <div class="detained-banner-head">
        <strong>ملف شهداء المعتقلات والفروع الأمنية (${detainedItems.length})</strong>
      </div>
      <p>سجل خاص يجمع من قضوا تحت التعذيب أو أُعدموا في السجون والفروع الأمنية والمشافي العسكرية من أبناء الرحيبة ومن ارتقى على ثراها.</p>
      ${
        topPrisons.length
          ? `<div class="detained-places-row">
              <span class="detained-places-label">أبرز المواقع والمعتقلات الموثقة:</span>
              ${topPrisons
                .map(
                  ([place, cnt]) =>
                    `<button type="button" class="filter-link-chip" data-prison-place="${escapeHtml(place)}">${escapeHtml(place)} (${cnt})</button>`
                )
                .join("")}
            </div>`
          : ""
      }
    `;
    detainedBanner.querySelectorAll("[data-prison-place]").forEach((btn) => {
      btn.addEventListener("click", () => {
        searchInput.value = btn.dataset.prisonPlace;
        resetVisibleLimit();
        renderMartyrs();
      });
    });
    detainedBanner.classList.add("visible");
  } else {
    detainedBanner.classList.remove("visible");
  }

  if (needsCompletionOnly) {
    const selectedMissingKey = missingFieldFilter ? missingFieldFilter.value : "any";
    const labelMap = {
      any: "تنقصها صورة أو سيرة أو معلومة أساسية",
      photo: "تنقصها صورة شخصية",
      story: "تنقصها سيرة أو قصة",
      martyrdomDate: "ينقصها تاريخ أو سنة الاستشهاد",
      birthDate: "ينقصها تاريخ أو سنة الميلاد",
      place: "ينقصها مكان الاستشهاد أو المعتقل",
      battle: "ينقصها اسم المعركة أو الجبهة",
      originTown: "تنقصها البلدة الأصلية"
    };
    incompleteBannerText.innerHTML = `عرض السجلات التي <strong>${escapeHtml(labelMap[selectedMissingKey] || labelMap.any)}</strong>. اضغط على أي سجل ثم استخدم <strong>«بوابة استكمال النواقص الموجهة»</strong> لإرسال الإضافة بسهولة.`;
    incompleteBanner.classList.add("visible");
  } else {
    incompleteBanner.classList.remove("visible");
  }
}

function getFilteredMartyrs() {
  const q = searchInput.value.trim().toLowerCase();
  const selectedRole = roleFilter.value;
  const selectedYear = yearFilter.value;
  const selectedBattle = battleFilter.value;
  const selectedBattleKey = canonicalBattleKey(selectedBattle);
  const missingKey = missingFieldFilter ? missingFieldFilter.value : "any";

  const hasAnyFilter = Boolean(
    q ||
      selectedRole ||
      selectedYear ||
      selectedBattle ||
      selectedCategory !== "all" ||
      needsCompletionOnly
  );
  resetFiltersBtn.classList.toggle("visible", hasAnyFilter);

  let activeCount = 0;
  if (selectedRole) activeCount++;
  if (selectedYear) activeCount++;
  if (selectedBattle) activeCount++;
  if (needsCompletionOnly) activeCount++;
  if (sortFilter.value !== "created_desc") activeCount++;
  activeFiltersBadge.textContent = activeCount;
  activeFiltersBadge.classList.toggle("visible", activeCount > 0);

  const filtered = allMartyrs.filter((m) => {
    if (selectedCategory === "native" && m.category === "guest") return false;
    if (selectedCategory === "outside_native" && !isNativeMartyredOutside(m)) return false;
    if (selectedCategory === "guest" && m.category !== "guest") return false;
    if (selectedCategory === "detained" && !isDetentionVictim(m)) return false;

    if (selectedRole && (m.humanitarianRole || "") !== selectedRole) return false;

    if (needsCompletionOnly) {
      const missingList = getMissingFields(m);
      if (missingKey === "any") {
        if (!missingList.length) return false;
      } else if (!missingList.some((x) => x.key === missingKey)) {
        return false;
      }
    }

    if (selectedYear) {
      const yr = extractYear(m.martyrdomDate);
      if (yr !== selectedYear) return false;
    }

    if (selectedBattle) {
      if (canonicalBattleKey(m.battle) !== selectedBattleKey) return false;
    }

    if (!q) return true;
    const haystack = [
      m.fullName,
      m.nickname,
      m.originTown,
      m.martyrdomPlace,
      m.battle,
      m.cause,
      m.martyrdomDate,
      m.story,
      m.verificationSource
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  });

  const sortMode = sortFilter.value;
  filtered.sort((a, b) => {
    if (sortMode === "name_asc") {
      return String(a.fullName || "").localeCompare(String(b.fullName || ""), "ar");
    }
    if (sortMode === "date_desc") {
      return String(b.martyrdomDate || "").localeCompare(String(a.martyrdomDate || ""));
    }
    if (sortMode === "date_asc") {
      return String(a.martyrdomDate || "").localeCompare(String(b.martyrdomDate || ""));
    }
    return (b.createdAt || 0) - (a.createdAt || 0);
  });

  return filtered;
}

function renderMartyrs() {
  renderBanners();
  const filtered = getFilteredMartyrs();
  currentFilteredList = filtered;

  const totalDb = allMartyrs.length;
  if (!totalDb) {
    resultsCountText.textContent = "لا توجد سجلات منشورة حالياً";
    loadMoreWrap.classList.remove("visible");
    martyrsContainer.innerHTML =
      '<div class="empty-box">لا توجد سجلات منشورة في الأرشيف حتى الآن. يمكنك المساهمة بإضافة أول شهيد عبر زر «+ إضافة شهيد».</div>';
    return;
  }

  resultsCountText.textContent = `عرض ${Math.min(filtered.length, visibleLimit)} من أصل ${filtered.length} سجل مطابق (إجمالي الأرشيف: ${totalDb})`;

  if (!filtered.length) {
    loadMoreWrap.classList.remove("visible");
    martyrsContainer.innerHTML =
      '<div class="empty-box">لا توجد نتائج مطابقة لخيارات البحث أو التصفية الحالية.</div>';
    return;
  }

  const slice = filtered.slice(0, visibleLimit);
  const viewMode = readSavedViewMode();
  const density = readSavedCardDensity();

  if (viewMode === "wall") {
    martyrsContainer.innerHTML = slice
      .map((item) => {
        const thumbSrc = item.thumbUrl || item.photoUrl || item.thumb || item.photo || "";
        const yr = extractYear(item.martyrdomDate);
        const isGuest = item.category === "guest";
        const mediaHtml = thumbSrc
          ? `<img src="${escapeHtml(thumbSrc)}" alt="${escapeHtml(item.fullName)}" loading="lazy" decoding="async" />`
          : `<div class="wall-tile-placeholder"><div class="photo-placeholder-flag">${placeholderFlagSvg}</div></div>`;

        return `
          <article class="wall-tile" data-id="${escapeHtml(item.id)}" tabindex="0" role="button" aria-label="${escapeHtml(item.fullName)}">
            ${isGuest ? '<span class="wall-tile-guest-dot">على ثرى الرحيبة</span>' : ""}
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
    martyrsContainer.innerHTML = slice
      .map((item) => {
        const isGuest = item.category === "guest";
        const badgeText = isGuest
          ? (item.originTown ? `ارتقى على ثرى الرحيبة • ${item.originTown}` : "ارتقى على ثرى الرحيبة")
          : "من أبناء مدينة الرحيبة";

        const thumbSrc = item.thumbUrl || item.photoUrl || item.thumb || item.photo || "";
        const photoHtml = thumbSrc
          ? `<img src="${escapeHtml(thumbSrc)}" alt="${escapeHtml(item.fullName)}" loading="lazy" decoding="async" />`
          : `<div class="photo-placeholder-flag">${placeholderFlagSvg}</div><span>لا توجد صورة مرفقة</span>`;

        const missingTagsHtml = needsCompletionOnly
          ? getMissingFields(item)
              .map((m) => `<span class="missing-tag">ينقصه: ${escapeHtml(m.label)}</span>`)
              .join("")
          : "";

        const storyExcerptHtml =
          density === "detailed" && item.story && item.story.trim()
            ? `<div class="martyr-story-excerpt">${escapeHtml(buildStoryExcerpt(item.story, 125))}</div>`
            : "";

        return `
          <article class="martyr-card" data-id="${escapeHtml(item.id)}" tabindex="0" role="button" aria-label="عرض تفاصيل ${escapeHtml(item.fullName)}">
            <div class="martyr-photo">${photoHtml}</div>
            <div class="martyr-body">
              <div class="martyr-badges-row">
                <span class="martyr-badge">${escapeHtml(badgeText)}</span>
                ${missingTagsHtml}
              </div>
              <div class="martyr-name">${escapeHtml(item.fullName)}</div>
              ${item.nickname ? `<div class="martyr-nickname">اللقب / الكنية: ${escapeHtml(item.nickname)}</div>` : ""}
              <div class="martyr-meta">تاريخ الاستشهاد: ${escapeHtml(item.martyrdomDate || "-")}</div>
              <div class="martyr-meta">المكان: ${escapeHtml(item.martyrdomPlace || "-")}</div>
              ${item.battle ? `<div class="martyr-meta">المعركة: ${escapeHtml(item.battle)}</div>` : ""}
              ${storyExcerptHtml}
            </div>
          </article>
        `;
      })
      .join("");
  }

  martyrsContainer.querySelectorAll("[data-id]").forEach((card) => {
    const openItem = () => {
      const found = allMartyrs.find((m) => m.id === card.dataset.id);
      if (found) detailApi.openDetailModal(found);
    };
    card.addEventListener("click", openItem);
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openItem();
      }
    });
  });

  if (filtered.length > visibleLimit) {
    loadMoreWrap.classList.add("visible");
    const remaining = filtered.length - visibleLimit;
    loadMoreBtn.textContent = `عرض المزيد (${remaining} متبقٍ)`;
  } else {
    loadMoreWrap.classList.remove("visible");
  }
}

loadMoreBtn.addEventListener("click", () => {
  visibleLimit += LOAD_MORE_STEP;
  renderMartyrs();
});

categoryBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    categoryBtns.forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    selectedCategory = btn.dataset.category;
    resetVisibleLimit();
    renderMartyrs();
  });
});

needsHelpBtn.addEventListener("click", () => {
  needsCompletionOnly = !needsCompletionOnly;
  if (missingOnlyToggle) missingOnlyToggle.checked = needsCompletionOnly;
  updateNeedsHelpCounter(allMartyrs);
  resetVisibleLimit();
  renderMartyrs();
  setPopoverOpen("");
});

if (missingOnlyToggle) {
  missingOnlyToggle.addEventListener("change", () => {
    needsCompletionOnly = missingOnlyToggle.checked;
    updateNeedsHelpCounter(allMartyrs);
    resetVisibleLimit();
    renderMartyrs();
  });
}

if (missingFieldFilter) {
  missingFieldFilter.addEventListener("change", () => {
    if (!needsCompletionOnly) {
      needsCompletionOnly = true;
      if (missingOnlyToggle) missingOnlyToggle.checked = true;
      updateNeedsHelpCounter(allMartyrs);
    }
    resetVisibleLimit();
    renderMartyrs();
  });
}

searchInput.addEventListener("input", () => {
  resetVisibleLimit();
  renderMartyrs();
});
roleFilter.addEventListener("change", () => {
  resetVisibleLimit();
  renderMartyrs();
});
yearFilter.addEventListener("change", () => {
  resetVisibleLimit();
  renderTimeline(allMartyrs);
  renderMartyrs();
});
battleFilter.addEventListener("change", () => {
  resetVisibleLimit();
  renderMartyrs();
});
sortFilter.addEventListener("change", () => {
  resetVisibleLimit();
  renderMartyrs();
});

resetFiltersBtn.addEventListener("click", () => {
  searchInput.value = "";
  roleFilter.value = "";
  yearFilter.value = "";
  battleFilter.value = "";
  if (missingFieldFilter) missingFieldFilter.value = "any";
  if (missingOnlyToggle) missingOnlyToggle.checked = false;
  sortFilter.value = "created_desc";
  selectedCategory = "all";
  needsCompletionOnly = false;
  categoryBtns.forEach((b) => b.classList.toggle("active", b.dataset.category === "all"));
  updateNeedsHelpCounter(allMartyrs);
  resetVisibleLimit();
  renderTimeline(allMartyrs);
  renderMartyrs();
  setPopoverOpen("");
});

function buildBattlesSummary(list) {
  const map = new Map();
  list.forEach((m) => {
    const raw = (m.battle || "").trim();
    if (!raw) return;
    const key = canonicalBattleKey(raw);
    if (!map.has(key)) {
      map.set(key, {
        name: raw,
        count: 0,
        years: new Set(),
        places: new Set()
      });
    }
    const entry = map.get(key);
    entry.count += 1;
    const yr = extractYear(m.martyrdomDate);
    if (yr) entry.years.add(yr);
    if (m.martyrdomPlace && m.martyrdomPlace.trim()) entry.places.add(m.martyrdomPlace.trim());
  });

  return Array.from(map.values()).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "ar"));
}

function renderBattlesIndexModal(filterText = "") {
  const q = filterText.trim().toLowerCase();
  const summaries = buildBattlesSummary(allMartyrs).filter(
    (b) => !q || b.name.toLowerCase().includes(q)
  );

  if (!summaries.length) {
    battlesIndexList.innerHTML = '<div class="empty-box">لا توجد معارك أو جبهات مطابقة للبحث.</div>';
    return;
  }

  battlesIndexList.innerHTML = summaries
    .map((b) => {
      const yrs = Array.from(b.years).sort((x, y) => Number(x) - Number(y));
      const metaParts = [];
      if (yrs.length) {
        metaParts.push(yrs.length === 1 ? `سنة ${yrs[0]}` : `السنوات: ${yrs[0]} – ${yrs[yrs.length - 1]}`);
      }
      if (b.places.size) {
        metaParts.push(Array.from(b.places).slice(0, 2).join("، "));
      }
      return `
        <button type="button" class="battle-item-btn" data-battle-name="${escapeHtml(b.name)}">
          <div class="battle-item-top">
            <span class="battle-item-name">${escapeHtml(b.name)}</span>
            <span class="battle-item-count">${b.count}</span>
          </div>
          ${metaParts.length ? `<div class="battle-item-meta">${escapeHtml(metaParts.join(" • "))}</div>` : ""}
        </button>
      `;
    })
    .join("");

  battlesIndexList.querySelectorAll(".battle-item-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      battleFilter.value = btn.dataset.battleName;
      resetVisibleLimit();
      closeBattlesModal();
      renderMartyrs();
      filtersAnchor.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });
}

function openBattlesModal() {
  battlesSearchInput.value = "";
  renderBattlesIndexModal("");
  battlesModal.classList.add("active");
  updateBodyScrollLock();
  if (releaseBattlesTrap) releaseBattlesTrap();
  releaseBattlesTrap = activateFocusTrap(battlesModal);
  setTimeout(() => battlesSearchInput.focus(), 40);
}

function closeBattlesModal() {
  battlesModal.classList.remove("active");
  if (releaseBattlesTrap) { releaseBattlesTrap(); releaseBattlesTrap = null; }
  updateBodyScrollLock();
}

statBattlesCard.addEventListener("click", openBattlesModal);
statBattlesCard.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    openBattlesModal();
  }
});
document.getElementById("openBattlesIndexBtn").addEventListener("click", () => {
  setPopoverOpen("");
  openBattlesModal();
});
closeBattlesModalBtn.addEventListener("click", closeBattlesModal);
battlesModal.addEventListener("click", (e) => {
  if (e.target === battlesModal) closeBattlesModal();
});
battlesSearchInput.addEventListener("input", () => {
  renderBattlesIndexModal(battlesSearchInput.value);
});

function renderFamiliesIndexModal(filterText = "") {
  const q = filterText.trim().toLowerCase();
  const allFamilies = buildMartyrFamilies(allMartyrs);
  const filtered = allFamilies.filter((fam) => {
    if (!q) return true;
    if (String(fam.title || "").toLowerCase().includes(q)) return true;
    return fam.members.some((member) => String(member.fullName || "").toLowerCase().includes(q));
  });

  if (!filtered.length) {
    familiesIndexList.innerHTML = '<div class="empty-box">لا توجد أسر مطابقة للبحث الحالي.</div>';
    return;
  }

  familiesIndexList.innerHTML = filtered
    .map((fam) => {
      const yrs = fam.members
        .map((member) => Number(extractYear(member.martyrdomDate)))
        .filter((n) => !Number.isNaN(n) && n > 0);
      const yrText = yrs.length
        ? (Math.min(...yrs) === Math.max(...yrs)
            ? `سنة ${Math.min(...yrs)}`
            : `السنوات: ${Math.min(...yrs)} – ${Math.max(...yrs)}`)
        : "";

      const chipsHtml = fam.members
        .map((member) => {
          const yr = extractYear(member.martyrdomDate);
          return `<button type="button" class="comrade-chip" data-fam-martyr-id="${escapeHtml(member.id)}">${escapeHtml(member.fullName)}${yr ? ` <span>(${escapeHtml(yr)})</span>` : ""}</button>`;
        })
        .join("");

      return `
        <article class="family-group-card">
          <div class="family-group-head">
            <div>
              <div class="family-group-title">${escapeHtml(fam.title)}</div>
              <div class="family-group-meta">${fam.members.length} شهداء من الأسرة${yrText ? ` • ${escapeHtml(yrText)}` : ""}</div>
            </div>
            <span class="pill-count">${fam.members.length}</span>
          </div>
          <div class="family-group-members">${chipsHtml}</div>
        </article>
      `;
    })
    .join("");

  familiesIndexList.querySelectorAll("[data-fam-martyr-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = allMartyrs.find((m) => m.id === btn.dataset.famMartyrId);
      if (target) {
        closeFamiliesModal();
        detailApi.openDetailModal(target, true);
      }
    });
  });
}

function openFamiliesModal() {
  familiesSearchInput.value = "";
  renderFamiliesIndexModal("");
  familiesModal.classList.add("active");
  updateBodyScrollLock();
  if (releaseFamiliesTrap) releaseFamiliesTrap();
  releaseFamiliesTrap = activateFocusTrap(familiesModal);
  setTimeout(() => familiesSearchInput.focus(), 40);
}

function closeFamiliesModal() {
  familiesModal.classList.remove("active");
  if (releaseFamiliesTrap) { releaseFamiliesTrap(); releaseFamiliesTrap = null; }
  updateBodyScrollLock();
}

const openFamiliesIndexBtn = document.getElementById("openFamiliesIndexBtn");
if (openFamiliesIndexBtn) {
  openFamiliesIndexBtn.addEventListener("click", () => {
    setPopoverOpen("");
    openFamiliesModal();
  });
}
closeFamiliesModalBtn.addEventListener("click", closeFamiliesModal);
familiesModal.addEventListener("click", (e) => {
  if (e.target === familiesModal) closeFamiliesModal();
});
familiesSearchInput.addEventListener("input", () => {
  renderFamiliesIndexModal(familiesSearchInput.value);
});

let formsApi = null;
let detailApi = null;
let studioApi = null;
let printBookletApi = null;

formsApi = initArchiveForms({
  getAllMartyrs: () => allMartyrs,
  getSelectedCategory: () => selectedCategory,
  openDetailModal: (item, updateUrl = true) => detailApi.openDetailModal(item, updateUrl),
  updateBodyScrollLock
});

studioApi = initStudioAndExport({
  extractYear,
  formatMartyrsCountAr,
  buildDirectUrl,
  fetchFullPhoto,
  getTodayArabicLabel,
  getCurrentOtdMatches,
  getCurrentFilteredMartyrs: () => currentFilteredList,
  getFilterState: () => ({
    selectedYear: yearFilter.value,
    selectedBattle: battleFilter.value,
    searchQuery: searchInput.value,
    selectedCategory,
    needsCompletionOnly
  }),
  updateBodyScrollLock
});

printBookletApi = initPrintAndBooklet({
  escapeHtml,
  extractYear,
  calculateAgeAtMartyrdom,
  formatMartyrsCountAr,
  buildDirectUrl,
  fetchFullPhoto,
  fetchMartyrTributes: (id) => detailApi.fetchMartyrTributes(id),
  getCurrentFilteredMartyrs: () => currentFilteredList,
  getSelectedMartyrs,
  getFilterState: () => ({
    selectedYear: yearFilter.value,
    selectedBattle: battleFilter.value,
    searchQuery: searchInput.value,
    selectedCategory,
    needsCompletionOnly
  }),
  updateBodyScrollLock
});

detailApi = initArchiveDetail({
  db,
  ref,
  get,
  photoCache,
  fetchFullPhoto,
  getAllMartyrs: () => allMartyrs,
  getFormsApi: () => formsApi,
  getStudioApi: () => ({
    openCardStudio: studioApi.openCardStudio,
    printSingleMartyrA4: printBookletApi.printSingleMartyrA4
  }),
  getDetailLayout: readSavedDetailLayout,
  yearFilter,
  battleFilter,
  filtersAnchor,
  resetVisibleLimit,
  renderTimeline,
  renderMartyrs,
  updateBodyScrollLock
});

function getFilterStateForGroupCard() {
  return {
    selectedYear: yearFilter.value,
    selectedBattle: battleFilter.value
  };
}

if (groupCardBtn) {
  groupCardBtn.addEventListener("click", () => {
    setPopoverOpen("");
    const { selectedYear, selectedBattle } = getFilterStateForGroupCard();
    const filtered = currentFilteredList;
    if ((!selectedYear && !selectedBattle) || !filtered.length) return;

    let title = "";
    let kicker = "توثيق جماعي — أرشيف شهداء مدينة الرحيبة";
    let slug = "شهداء-الرحيبة";

    if (selectedBattle && selectedYear) {
      title = `شهداء ${selectedBattle} (${selectedYear})`;
      kicker = `معركة ${selectedBattle} • سنة ${selectedYear}`;
      slug = `شهداء-${selectedBattle}-${selectedYear}`.replace(/\s+/g, "-");
    } else if (selectedBattle) {
      title = `شهداء ${selectedBattle}`;
      kicker = "سجل شهداء المعارك والجبهات";
      slug = `معركة-${selectedBattle}`.replace(/\s+/g, "-");
    } else {
      title = `شهداء سنة ${selectedYear}`;
      kicker = `السجل السنوي — عام ${selectedYear}`;
      slug = `شهداء-سنة-${selectedYear}`;
    }

    studioApi.openCardStudio({
      mode: "group",
      modalTitle: `بطاقة ${title}`,
      kicker,
      title,
      subtitle: `إجمالي الموثّقين في هذه القائمة: ${formatMartyrsCountAr(filtered.length)}`,
      items: filtered,
      fileSlug: slug,
      qrUrl: window.location.origin,
      prayer: "المجد والخلود لشهداء مدينة الرحيبة ومن ارتقى على ثراها"
    });
  });
}

otdGenerateCardBtn.addEventListener("click", () => {
  const matches = getCurrentOtdMatches();
  if (!matches.length) return;
  const todayLabel = getTodayArabicLabel();
  studioApi.openCardStudio({
    mode: "otd",
    modalTitle: `بطاقة ذكرى يوم ${todayLabel}`,
    kicker: `في مثل هذا اليوم — ${todayLabel}`,
    title: "ذكرى استشهاد كوكبة من شهداء الرحيبة",
    subtitle: `إجمالي الذكرى اليوم: ${formatMartyrsCountAr(matches.length)}`,
    items: matches,
    fileSlug: `ذكرى-${todayLabel.replace(/\s+/g, "-")}`,
    qrUrl: window.location.origin,
    prayer: "رحم الله شهداءنا الأبرار وأسكنهم فسيح جناته"
  });
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (filtersPopover.classList.contains("open") || archiveToolsPopover.classList.contains("open")) {
      setPopoverOpen("");
      return;
    }
    const openPop = document.querySelector(".action-popover.open");
    if (openPop) {
      openPop.classList.remove("open");
      return;
    }
    const cardStudioModal = document.getElementById("cardStudioModal");
    if (cardStudioModal && cardStudioModal.classList.contains("active")) studioApi.closeCardStudio();
    else if (formsApi.isTributeOpen()) formsApi.closeTributeModal();
    else if (formsApi.isCorrectionOpen()) formsApi.closeCorrectionModal();
    else if (detailApi.isDetailOpen()) detailApi.closeDetailModal();
    else if (battlesModal.classList.contains("active")) closeBattlesModal();
    else if (familiesModal.classList.contains("active")) closeFamiliesModal();
    else if (formsApi.isAddOpen()) formsApi.closeAddModal();
    else if (methodologyModal.classList.contains("active")) closeMethodologyModal();
    else if (iosInstallModal.classList.contains("active")) closeIosInstallModal();
  }
});

let handledDirectId = false;

function handleDirectMartyrLink(list) {
  if (handledDirectId) return;
  const params = new URLSearchParams(window.location.search);
  const targetId = params.get("id");
  if (!targetId) return;
  const found = list.find((m) => m.id === targetId);
  if (found) {
    handledDirectId = true;
    detailApi.openDetailModal(found, false);
  }
}

function applyMartyrsSnapshot(list) {
  allMartyrs = list;
  const validIds = new Set(allMartyrs.map((m) => m.id));
  Array.from(selectedMartyrIds).forEach((id) => {
    if (!validIds.has(id)) selectedMartyrIds.delete(id);
  });
  updateGroupCardButton();

  martyrsContainer.setAttribute("aria-busy", "false");
  renderStats(allMartyrs);
  populateYearFilter(allMartyrs);
  populateBattleFilter(allMartyrs);
  populateKnownBattlesDatalist(allMartyrs);
  updateNeedsHelpCounter(allMartyrs);
  renderTimeline(allMartyrs);
  renderOnThisDay(allMartyrs);
  renderMemorySpotlight(allMartyrs);
  renderMartyrs();
  handleDirectMartyrLink(allMartyrs);
}

const cachedSnapshot = loadOfflineSnapshot();
if (cachedSnapshot) {
  applyMartyrsSnapshot(cachedSnapshot);
}

const martyrsRef = ref(db, "martyrs");
onValue(
  martyrsRef,
  (snapshot) => {
    const val = snapshot.val() || {};
    const list = Object.entries(val)
      .map(([id, data]) => ({ id, ...data }))
      .filter((item) => item.status === "approved");

    saveOfflineSnapshot(list);
    applyMartyrsSnapshot(list);
  },
  () => {
    if (!allMartyrs.length) {
      martyrsContainer.setAttribute("aria-busy", "false");
      statTotalMartyrs.textContent = "0";
      statGuestMartyrs.textContent = "0";
      statBattles.textContent = "0";
      statYearRange.textContent = "-";
      martyrsContainer.innerHTML =
        '<div class="empty-box">تعذر تحميل بيانات الأرشيف حالياً. يرجى التحقق من الاتصال بالإنترنت والمحاولة مرة أخرى.</div>';
    }
  }
);

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}
