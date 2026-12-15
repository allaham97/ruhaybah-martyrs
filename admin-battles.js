import { normalizeArabic } from "/archive-utils.js";

export function canonicalBattleKey(raw) {
  let norm = normalizeArabic(raw || "");
  if (!norm) return "";
  norm = norm
    .replace(/^(معركه|معارك|جبهه|غزوه|تحرير|اقتحام)\s+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return norm;
}

function canonicalDetentionKey(raw) {
  let norm = normalizeArabic(raw || "");
  if (!norm) return "";
  norm = norm
    .replace(/^(سجن|معتقل|فرع|مفرزه|مشفى|مستشفى|مطار)\s+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return norm;
}

function isDetentionPlaceEntry(item) {
  if (!item || typeof item !== "object") return false;
  if (item.cause === "تحت التعذيب في المعتقل") return true;
  const place = String(item.martyrdomPlace || "").trim();
  if (!place) return false;
  const norm = normalizeArabic(place);
  return /(سجن|معتقل|فرع|مفرزه|مشفى|مستشفى|مطار|صيدنايا|تدمر|عدرا|البالونه|215|227|235|248|251|285|220|601)/.test(norm);
}

export function initBattlesManager({
  getApprovedList,
  db,
  ref,
  update,
  escapeHtml,
  showToast
}) {
  const battlesManagerModal = document.getElementById("battlesManagerModal");
  const openBattlesManagerBtn = document.getElementById("openBattlesManagerBtn");
  const closeBattlesManagerBtn = document.getElementById("closeBattlesManagerBtn");
  const bmSearchInput = document.getElementById("bmSearchInput");
  const bmStatsPill = document.getElementById("bmStatsPill");
  const bmListContainer = document.getElementById("bmListContainer");

  let activeMode = "battles"; // "battles" | "detention"
  let modeTabsWrap = null;
  let battleModeBtn = null;
  let detentionModeBtn = null;

  function ensureModeTabs() {
    if (!bmSearchInput || !bmSearchInput.parentElement) return;
    if (modeTabsWrap && document.body.contains(modeTabsWrap)) return;

    modeTabsWrap = document.createElement("div");
    modeTabsWrap.style.display = "flex";
    modeTabsWrap.style.flexWrap = "wrap";
    modeTabsWrap.style.gap = "8px";
    modeTabsWrap.style.marginBottom = "10px";

    battleModeBtn = document.createElement("button");
    battleModeBtn.type = "button";
    battleModeBtn.className = "btn btn-sm";
    battleModeBtn.textContent = "توحيد المعارك";

    detentionModeBtn = document.createElement("button");
    detentionModeBtn.type = "button";
    detentionModeBtn.className = "btn btn-secondary btn-sm";
    detentionModeBtn.textContent = "توحيد السجون والأفرع الأمنية";

    battleModeBtn.addEventListener("click", () => {
      activeMode = "battles";
      syncModeButtons();
      renderBattlesManager();
    });

    detentionModeBtn.addEventListener("click", () => {
      activeMode = "detention";
      syncModeButtons();
      renderBattlesManager();
    });

    modeTabsWrap.appendChild(battleModeBtn);
    modeTabsWrap.appendChild(detentionModeBtn);
    bmSearchInput.parentElement.insertBefore(modeTabsWrap, bmSearchInput);
    syncModeButtons();
  }

  function syncModeButtons() {
    if (!battleModeBtn || !detentionModeBtn) return;
    if (activeMode === "battles") {
      battleModeBtn.className = "btn btn-sm";
      detentionModeBtn.className = "btn btn-secondary btn-sm";
      if (bmSearchInput) bmSearchInput.placeholder = "ابحث عن اسم معركة أو وصف لتنظيفه...";
    } else {
      battleModeBtn.className = "btn btn-secondary btn-sm";
      detentionModeBtn.className = "btn btn-sm";
      if (bmSearchInput) bmSearchInput.placeholder = "ابحث عن اسم سجن، معتقل، أو فرع أمني لتوحيده...";
    }
  }

  function buildBattleGroups(list) {
    const groups = new Map();

    list.forEach((item) => {
      const raw = String(item.battle || "").trim();
      if (!raw) return;
      const key = canonicalBattleKey(raw) || normalizeArabic(raw);
      if (!groups.has(key)) {
        groups.set(key, {
          key,
          variants: new Map(),
          records: []
        });
      }
      const g = groups.get(key);
      g.variants.set(raw, (g.variants.get(raw) || 0) + 1);
      g.records.push(item);
    });

    return Array.from(groups.values())
      .map((g) => {
        const sortedVariants = Array.from(g.variants.entries()).sort((a, b) => {
          const aPref = a[0].startsWith("معركة ") ? 1 : 0;
          const bPref = b[0].startsWith("معركة ") ? 1 : 0;
          if (aPref !== bPref) return bPref - aPref;
          return b[1] - a[1] || a[0].localeCompare(b[0], "ar");
        });
        const suggestedName = sortedVariants[0][0];
        return {
          key: g.key,
          suggestedName,
          variants: sortedVariants.map(([name, count]) => ({ name, count })),
          records: g.records
        };
      })
      .sort((a, b) => b.records.length - a.records.length || a.suggestedName.localeCompare(b.suggestedName, "ar"));
  }

  function buildDetentionGroups(list) {
    const groups = new Map();

    list.forEach((item) => {
      if (!isDetentionPlaceEntry(item)) return;
      const raw = String(item.martyrdomPlace || "").trim();
      if (!raw) return;
      const key = canonicalDetentionKey(raw) || normalizeArabic(raw);
      if (!groups.has(key)) {
        groups.set(key, {
          key,
          variants: new Map(),
          records: []
        });
      }
      const g = groups.get(key);
      g.variants.set(raw, (g.variants.get(raw) || 0) + 1);
      g.records.push(item);
    });

    return Array.from(groups.values())
      .map((g) => {
        const sortedVariants = Array.from(g.variants.entries()).sort((a, b) => {
          const aPref = /^(سجن|معتقل|فرع)\s+/.test(a[0]) ? 1 : 0;
          const bPref = /^(سجن|معتقل|فرع)\s+/.test(b[0]) ? 1 : 0;
          if (aPref !== bPref) return bPref - aPref;
          return b[1] - a[1] || a[0].localeCompare(b[0], "ar");
        });
        const suggestedName = sortedVariants[0][0];
        return {
          key: g.key,
          suggestedName,
          variants: sortedVariants.map(([name, count]) => ({ name, count })),
          records: g.records
        };
      })
      .sort((a, b) => b.records.length - a.records.length || a.suggestedName.localeCompare(b.suggestedName, "ar"));
  }

  function updateAdminDatalists() {
    const approvedList = getApprovedList() || [];
    const dlBattles = document.getElementById("adminKnownBattlesList");
    if (dlBattles) {
      const battleGroups = buildBattleGroups(approvedList);
      dlBattles.innerHTML = battleGroups
        .map((g) => `<option value="${escapeHtml(g.suggestedName)}"></option>`)
        .join("");
    }

    const dlPlaces = document.getElementById("adminDetentionPlacesList");
    if (dlPlaces) {
      const existingOpts = Array.from(dlPlaces.options).map((o) => o.value);
      const detGroups = buildDetentionGroups(approvedList).map((g) => g.suggestedName);
      const merged = Array.from(new Set([...existingOpts, ...detGroups]));
      dlPlaces.innerHTML = merged
        .map((p) => `<option value="${escapeHtml(p)}"></option>`)
        .join("");
    }
  }

  async function applyBattleActionOnRecords(records, newBattleValue, { markAsDetained = false, successMsg = "" }) {
    if (!Array.isArray(records) || records.length === 0) return;
    const now = Date.now();
    const updates = {};
    records.forEach((rec) => {
      if (!rec || !rec.id) return;
      updates[`martyrs/${rec.id}/battle`] = newBattleValue;
      updates[`martyrs/${rec.id}/updatedAt`] = now;
      if (markAsDetained) {
        updates[`martyrs/${rec.id}/cause`] = "تحت التعذيب في المعتقل";
      }
    });
    await update(ref(db), updates);
    showToast(successMsg || `تم تحديث ${records.length} سجل بنجاح.`);
  }

  async function applyDetentionActionOnRecords(records, newPlaceValue, { clearPlace = false, successMsg = "" }) {
    if (!Array.isArray(records) || records.length === 0) return;
    const now = Date.now();
    const updates = {};
    records.forEach((rec) => {
      if (!rec || !rec.id) return;
      updates[`martyrs/${rec.id}/martyrdomPlace`] = clearPlace ? "" : newPlaceValue;
      updates[`martyrs/${rec.id}/updatedAt`] = now;
    });
    await update(ref(db), updates);
    showToast(successMsg || `تم تحديث ${records.length} سجل بنجاح.`);
  }

  function renderBattlesManager() {
    ensureModeTabs();
    const approvedList = getApprovedList() || [];
    const allBattleGroups = buildBattleGroups(approvedList);
    const allDetentionGroups = buildDetentionGroups(approvedList);

    if (battleModeBtn) {
      battleModeBtn.textContent = `توحيد المعارك (${allBattleGroups.length})`;
    }
    if (detentionModeBtn) {
      detentionModeBtn.textContent = `توحيد السجون والأفرع (${allDetentionGroups.length})`;
    }

    const qNorm = normalizeArabic(bmSearchInput ? bmSearchInput.value : "");
    const sourceGroups = activeMode === "detention" ? allDetentionGroups : allBattleGroups;

    const filtered = sourceGroups.filter((g) => {
      if (!qNorm) return true;
      const hay = normalizeArabic([
        g.suggestedName,
        ...g.variants.map((v) => v.name),
        ...g.records.map((r) => r.fullName || "")
      ].join(" "));
      return hay.includes(qNorm);
    });

    if (bmStatsPill) {
      if (activeMode === "detention") {
        bmStatsPill.textContent = `${allDetentionGroups.length} سجن / فرع (${filtered.length} معروض)`;
      } else {
        const totalVariants = allBattleGroups.reduce((acc, g) => acc + g.variants.length, 0);
        bmStatsPill.textContent = `${totalVariants} تسمية حالية (${allBattleGroups.length} بعد التوحيد)`;
      }
    }

    if (filtered.length === 0) {
      bmListContainer.innerHTML =
        activeMode === "detention"
          ? '<div class="empty-card">لا توجد سجلات سجون أو أفرع أمنية مطابقة حالياً.</div>'
          : '<div class="empty-card">لا توجد تسميات معارك مطابقة للبحث حالياً.</div>';
      return;
    }

    if (activeMode === "detention") {
      bmListContainer.innerHTML = filtered
        .map((g, idx) => {
          const namesPreview = g.records
            .slice(0, 4)
            .map((r) => r.fullName)
            .filter(Boolean)
            .join("، ");
          const moreCount = g.records.length > 4 ? ` و${g.records.length - 4} آخرين` : "";

          const variantsHtml = g.variants
            .map(
              (v) =>
                `<span class="bm-variant-chip">${escapeHtml(v.name)} <strong>(${v.count})</strong></span>`
            )
            .join("");

          return `
            <div class="bm-row" data-det-index="${idx}">
              <div class="bm-row-top">
                <div>
                  <div class="bm-title">${escapeHtml(g.suggestedName)}</div>
                  <div class="bm-variants">${variantsHtml}</div>
                </div>
                <span class="badge-tag badge-warn">${g.records.length} سجل</span>
              </div>
              <div class="bm-records-preview">الشهداء: ${escapeHtml(namesPreview + moreCount || "-")}</div>
              <div class="bm-actions">
                <button type="button" class="btn btn-edit btn-sm" data-bm-det-action="rename" data-det-index="${idx}">دمج / توحيد الاسم</button>
                <button type="button" class="btn btn-delete btn-sm" data-bm-det-action="clear" data-det-index="${idx}">تفريغ خانة السجن / الفرع</button>
              </div>
            </div>
          `;
        })
        .join("");

      bmListContainer.querySelectorAll("button[data-bm-det-action]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const idx = Number(btn.dataset.detIndex);
          const action = btn.dataset.bmDetAction;
          const group = filtered[idx];
          if (!group) return;

          if (action === "rename") {
            const inputVal = window.prompt(
              `أدخل الاسم الموحّد للسجن أو الفرع الأمني ليُطبّق على (${group.records.length}) سجل:`,
              group.suggestedName
            );
            if (inputVal === null) return;
            const cleanName = inputVal.trim();
            if (!cleanName) {
              showToast("يرجى إدخال اسم سجن أو فرع صالح.", true);
              return;
            }
            btn.disabled = true;
            try {
              await applyDetentionActionOnRecords(group.records, cleanName, {
                successMsg: `تم توحيد تسمية «${cleanName}» في ${group.records.length} سجل.`
              });
              renderBattlesManager();
            } catch (err) {
              showToast("تعذر توحيد التسمية: " + (err.message || ""), true);
              btn.disabled = false;
            }
            return;
          }

          if (action === "clear") {
            const ok = window.confirm(
              `هل تريد تفريغ خانة السجن أو الفرع من (${group.records.length}) سجل؟`
            );
            if (!ok) return;
            btn.disabled = true;
            try {
              await applyDetentionActionOnRecords(group.records, "", {
                clearPlace: true,
                successMsg: `تم تفريغ خانة السجن/الفرع من ${group.records.length} سجل.`
              });
              renderBattlesManager();
            } catch (err) {
              showToast("تعذر تفريغ الخانة: " + (err.message || ""), true);
              btn.disabled = false;
            }
          }
        });
      });
      return;
    }

    bmListContainer.innerHTML = filtered
      .map((g, idx) => {
        const namesPreview = g.records
          .slice(0, 4)
          .map((r) => r.fullName)
          .filter(Boolean)
          .join("، ");
        const moreCount = g.records.length > 4 ? ` و${g.records.length - 4} آخرين` : "";

        const variantsHtml = g.variants
          .map(
            (v) =>
              `<span class="bm-variant-chip">${escapeHtml(v.name)} <strong>(${v.count})</strong></span>`
          )
          .join("");

        return `
          <div class="bm-row" data-bm-index="${idx}">
            <div class="bm-row-top">
              <div>
                <div class="bm-title">${escapeHtml(g.suggestedName)}</div>
                <div class="bm-variants">${variantsHtml}</div>
              </div>
              <span class="badge-tag badge-native">${g.records.length} سجلات</span>
            </div>
            <div class="bm-records-preview">الشهداء: ${escapeHtml(namesPreview + moreCount || "-")}</div>
            <div class="bm-actions">
              <button type="button" class="btn btn-edit btn-sm" data-bm-action="rename" data-bm-index="${idx}">دمج / تعديل الاسم</button>
              <button type="button" class="btn btn-merge btn-sm" data-bm-action="to_detention" data-bm-index="${idx}">تحويل إلى معتقل</button>
              <button type="button" class="btn btn-delete btn-sm" data-bm-action="clear" data-bm-index="${idx}">تفريغ خانة المعركة</button>
            </div>
          </div>
        `;
      })
      .join("");

    bmListContainer.querySelectorAll("button[data-bm-action]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const idx = Number(btn.dataset.bmIndex);
        const action = btn.dataset.bmAction;
        const group = filtered[idx];
        if (!group) return;

        if (action === "rename") {
          const inputVal = window.prompt(
            `أدخل الاسم الموحّد للمعركة ليُطبّق على (${group.records.length}) سجل:`,
            group.suggestedName
          );
          if (inputVal === null) return;
          const cleanName = inputVal.trim();
          if (!cleanName) {
            showToast("يرجى إدخال اسم معركة صالح أو استخدام زر التفريغ.", true);
            return;
          }
          btn.disabled = true;
          try {
            await applyBattleActionOnRecords(group.records, cleanName, {
              successMsg: `تم توحيد التسمية إلى «${cleanName}» في ${group.records.length} سجل.`
            });
            updateAdminDatalists();
            renderBattlesManager();
          } catch (err) {
            showToast("تعذر تحديث التسمية: " + (err.message || ""), true);
            btn.disabled = false;
          }
          return;
        }

        if (action === "to_detention") {
          const ok = window.confirm(
            `سيتم اعتبار (${group.records.length}) سجل من شهداء المعتقلات (تحت التعذيب في المعتقل) وتفريغ خانة المعركة لهم.\nهل تريد المتابعة؟`
          );
          if (!ok) return;
          btn.disabled = true;
          try {
            await applyBattleActionOnRecords(group.records, "", {
              markAsDetained: true,
              successMsg: `تم تحويل ${group.records.length} سجل إلى ملف شهداء المعتقلات.`
            });
            updateAdminDatalists();
            renderBattlesManager();
          } catch (err) {
            showToast("تعذر التحويل: " + (err.message || ""), true);
            btn.disabled = false;
          }
          return;
        }

        if (action === "clear") {
          const ok = window.confirm(
            `هل تريد تفريغ خانة المعركة من (${group.records.length}) سجل دون حذف السجلات نفسها؟`
          );
          if (!ok) return;
          btn.disabled = true;
          try {
            await applyBattleActionOnRecords(group.records, "", {
              successMsg: `تم تفريغ خانة المعركة من ${group.records.length} سجل.`
            });
            updateAdminDatalists();
            renderBattlesManager();
          } catch (err) {
            showToast("تعذر تفريغ الخانة: " + (err.message || ""), true);
            btn.disabled = false;
          }
        }
      });
    });
  }

  function openBattlesManager() {
    activeMode = "battles";
    if (bmSearchInput) bmSearchInput.value = "";
    renderBattlesManager();
    battlesManagerModal.classList.add("active");
    document.body.style.overflow = "hidden";
  }

  function closeBattlesManager() {
    battlesManagerModal.classList.remove("active");
    document.body.style.overflow = "";
  }

  if (openBattlesManagerBtn) openBattlesManagerBtn.addEventListener("click", openBattlesManager);
  if (closeBattlesManagerBtn) closeBattlesManagerBtn.addEventListener("click", closeBattlesManager);
  if (battlesManagerModal) {
    battlesManagerModal.addEventListener("click", (e) => {
      if (e.target === battlesManagerModal) closeBattlesManager();
    });
  }
  if (bmSearchInput) bmSearchInput.addEventListener("input", renderBattlesManager);

  return {
    updateAdminDatalists,
    renderBattlesManager,
    openBattlesManager,
    closeBattlesManager,
    isBattlesModalOpen: () => Boolean(battlesManagerModal && battlesManagerModal.classList.contains("active"))
  };
}
