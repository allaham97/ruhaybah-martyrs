/* === أداة إدارة وتوحيد المعارك والسجون === */

export const CORE_BATTLES = [
  "معركة الخضوع لله",
  "معركة السبت الأبيض",
  "معركة مهين",
  "معركة المحسا",
  "معركة القصاص العادل"
];

const DETENTION_HINTS = [
  "صيدنايا", "سجن", "معتقل", "اعتقل", "اعتقال", "تعذيب", "فرع",
  "215", "227", "235", "248", "251", "285", "291", "220", "601",
  "فلسطين", "الخطيب", "تدمر", "عدرا", "البالون", "مشفى تشرين",
  "مشفى حرستا", "المزه", "المخابرات", "الامن العسكري", "الامن السياسي", "امن الدوله"
];

function normalizeDigitsLocal(str) {
  return String(str || "").replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
}

function normalizeArabicLocal(text) {
  return normalizeDigitsLocal(text)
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

export function canonicalBattleKey(raw) {
  let norm = normalizeArabicLocal(raw || "");
  if (!norm) return "";
  norm = norm
    .replace(/^(معركه|معارك|جبهه|غزوه|تحرير|اقتحام)\s+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return norm;
}

export function looksLikeDetention(raw) {
  const norm = normalizeArabicLocal(raw || "");
  if (!norm) return false;
  return DETENTION_HINTS.some((kw) => norm.includes(normalizeArabicLocal(kw)));
}

export function looksLikeLongDescription(raw) {
  const clean = String(raw || "").trim();
  if (!clean) return false;
  const norm = normalizeArabicLocal(clean);
  return (
    clean.length > 34 ||
    /^(استهداف|قصف|قنص|انفجار|طائره|غاره|برميل|كمين|رصاص)/.test(norm)
  );
}

export function suggestDetentionName(raw) {
  const clean = String(raw || "")
    .replace(/^(اعتقل|استشهد|توفي|مات)\s*(في|ب|تحت التعذيب في)?\s*/i, "")
    .trim();
  const norm = normalizeArabicLocal(clean);
  if (norm === "صيدنايا" || norm === "سجن صيدنايا") return "سجن صيدنايا العسكري";
  if (norm.includes("215")) return "فرع 215 (سرية المداهمة)";
  if (norm.includes("227")) return "فرع المنطقة 227";
  if (norm.includes("235") || norm.includes("فلسطين")) return "فرع فلسطين 235";
  if (norm.includes("251") || norm.includes("الخطيب")) return "فرع الخطيب 251 (أمن الدولة)";
  if (norm.includes("عدرا")) return "سجن عدرا المركزي";
  if (norm.includes("تدمر")) return "سجن تدمر العسكري";
  return clean || String(raw || "").trim();
}

export function initBattlesManager({
  getApprovedList,
  db,
  ref,
  update,
  escapeHtml,
  showToast
}) {
  const openBattlesManagerBtn = document.getElementById("openBattlesManagerBtn");
  const battlesManagerModal = document.getElementById("battlesManagerModal");
  const closeBattlesManagerBtn = document.getElementById("closeBattlesManagerBtn");
  const bmSearchInput = document.getElementById("bmSearchInput");
  const bmStatsPill = document.getElementById("bmStatsPill");
  const bmListContainer = document.getElementById("bmListContainer");
  const adminKnownBattlesList = document.getElementById("adminKnownBattlesList");

  function updateAdminDatalists() {
    const approvedList = getApprovedList() || [];
    const uniqueBattles = new Set(CORE_BATTLES);
    approvedList.forEach((m) => {
      const b = String(m.battle || "").trim();
      if (b && !looksLikeDetention(b) && !looksLikeLongDescription(b)) {
        uniqueBattles.add(b);
      }
    });
    const sorted = Array.from(uniqueBattles).sort((a, b) => a.localeCompare(b, "ar"));
    adminKnownBattlesList.innerHTML = sorted
      .map((b) => `<option value="${escapeHtml(b)}"></option>`)
      .join("");
  }

  function buildRawBattleGroups() {
    const approvedList = getApprovedList() || [];
    const rawMap = new Map();
    const canonicalGroups = new Map();

    approvedList.forEach((m) => {
      const raw = String(m.battle || "").trim();
      if (!raw) return;
      if (!rawMap.has(raw)) {
        rawMap.set(raw, { raw, records: [], key: canonicalBattleKey(raw) });
      }
      rawMap.get(raw).records.push(m);
    });

    rawMap.forEach((entry) => {
      if (!entry.key) return;
      if (!canonicalGroups.has(entry.key)) canonicalGroups.set(entry.key, []);
      canonicalGroups.get(entry.key).push(entry.raw);
    });

    const list = Array.from(rawMap.values()).map((entry) => {
      const siblings = (canonicalGroups.get(entry.key) || []).filter((x) => x !== entry.raw);
      let suggestedMerge = entry.raw;
      if (siblings.length > 0) {
        const allVariants = [entry.raw, ...siblings].sort((a, b) => {
          const aPref = a.startsWith("معركة ") ? 1 : 0;
          const bPref = b.startsWith("معركة ") ? 1 : 0;
          if (aPref !== bPref) return bPref - aPref;
          return (rawMap.get(b)?.records.length || 0) - (rawMap.get(a)?.records.length || 0);
        });
        suggestedMerge = allVariants[0];
      } else if (!entry.raw.startsWith("معركة ") && !looksLikeDetention(entry.raw) && !looksLikeLongDescription(entry.raw)) {
        const coreMatch = CORE_BATTLES.find((cb) => canonicalBattleKey(cb) === entry.key);
        if (coreMatch) suggestedMerge = coreMatch;
      }

      return {
        ...entry,
        hasDuplicate: siblings.length > 0,
        siblings,
        suggestedMerge,
        isDetention: looksLikeDetention(entry.raw),
        isLongDesc: looksLikeLongDescription(entry.raw)
      };
    });

    list.sort((a, b) => {
      const aIssue = (a.isDetention || a.hasDuplicate || a.isLongDesc) ? 1 : 0;
      const bIssue = (b.isDetention || b.hasDuplicate || b.isLongDesc) ? 1 : 0;
      if (aIssue !== bIssue) return bIssue - aIssue;
      return b.records.length - a.records.length || a.raw.localeCompare(b.raw, "ar");
    });

    return { list, canonicalCount: canonicalGroups.size };
  }

  function renderBattlesManager() {
    const { list, canonicalCount } = buildRawBattleGroups();
    const qNorm = normalizeArabicLocal(bmSearchInput.value);
    const filtered = list.filter((g) => !qNorm || normalizeArabicLocal(g.raw).includes(qNorm));

    bmStatsPill.textContent = `${list.length} تسمية حالية (${canonicalCount} بعد التوحيد)`;

    if (filtered.length === 0) {
      bmListContainer.innerHTML = '<div class="empty-card">لا توجد معارك مسجلة مطابقة للبحث حالياً.</div>';
      return;
    }

    bmListContainer.innerHTML = filtered
      .map((g, idx) => {
        const sampleNames = g.records
          .slice(0, 3)
          .map((r) => r.fullName)
          .filter(Boolean)
          .join("، ");
        const moreNote = g.records.length > 3 ? ` و${g.records.length - 3} آخرين` : "";

        const tags = [];
        tags.push(`<span class="badge-tag">${g.records.length} ${g.records.length === 1 ? "سجل" : "سجلات"}</span>`);
        if (g.hasDuplicate) {
          tags.push(`<span class="badge-tag badge-native">تكرار قابل للدمج مع: ${escapeHtml(g.siblings.join(" / "))}</span>`);
        }
        if (g.isDetention) {
          tags.push(`<span class="badge-tag badge-warn">يبدو كمعتقل / فرع أمني</span>`);
        }
        if (g.isLongDesc && !g.isDetention) {
          tags.push(`<span class="badge-tag badge-r2">وصف طويل</span>`);
        }

        return `
          <div class="bm-card" data-bm-index="${idx}">
            <div class="bm-card-head">
              <div>
                <div class="badge-row">${tags.join("")}</div>
                <div class="bm-title">${escapeHtml(g.raw)}</div>
                <div class="bm-samples">الشهداء: ${escapeHtml(sampleNames + moreNote)}</div>
              </div>
              <div class="bm-actions-row">
                <button type="button" class="btn btn-edit btn-sm" data-bm-toggle="merge">دمج / تعديل الاسم</button>
                <button type="button" class="btn btn-merge btn-sm" data-bm-toggle="detention">تحويل إلى معتقل</button>
                <button type="button" class="btn btn-secondary btn-sm" data-bm-toggle="clear">تفريغ خانة المعركة</button>
              </div>
            </div>

            <div class="bm-drawer" data-bm-drawer="merge">
              <label style="font-size:0.83rem;">الاسم الرسمي الموحد الجديد (سيطبق على ${g.records.length} سجل):</label>
              <div class="bm-drawer-row">
                <input type="text" data-bm-input="merge" list="adminKnownBattlesList" value="${escapeHtml(g.suggestedMerge)}" />
                <button type="button" class="btn btn-approve btn-sm" data-bm-exec="merge">تأكيد الدمج</button>
              </div>
            </div>

            <div class="bm-drawer" data-bm-drawer="detention">
              <label style="font-size:0.83rem;">اسم السجن أو الفرع الأمني (سيضبط السبب على «تحت التعذيب في المعتقل» وتفرغ المعركة):</label>
              <div class="bm-drawer-row">
                <input type="text" data-bm-input="detention" list="adminDetentionPlacesList" value="${escapeHtml(suggestDetentionName(g.raw))}" />
                <button type="button" class="btn btn-approve btn-sm" data-bm-exec="detention">تأكيد التحويل</button>
              </div>
            </div>

            <div class="bm-drawer" data-bm-drawer="clear">
              <label class="studio-check-row" style="font-size:0.84rem;">
                <input type="checkbox" data-bm-check="keep_in_story" ${g.isLongDesc ? "checked" : ""} />
                <span>حفظ النص «${escapeHtml(g.raw)}» داخل سيرة الشهيد قبل مسحه من خانة المعركة</span>
              </label>
              <div class="bm-drawer-row">
                <button type="button" class="btn btn-delete btn-sm" data-bm-exec="clear">تأكيد تفريغ خانة المعركة</button>
              </div>
            </div>
          </div>
        `;
      })
      .join("");

    bmListContainer.querySelectorAll(".bm-card").forEach((cardEl) => {
      const g = filtered[Number(cardEl.dataset.bmIndex)];
      if (!g) return;

      cardEl.querySelectorAll("[data-bm-toggle]").forEach((toggleBtn) => {
        toggleBtn.addEventListener("click", () => {
          const targetName = toggleBtn.dataset.bmToggle;
          cardEl.querySelectorAll(".bm-drawer").forEach((dr) => {
            const isTarget = dr.dataset.bmDrawer === targetName;
            dr.classList.toggle("open", isTarget ? !dr.classList.contains("open") : false);
          });
        });
      });

      cardEl.querySelectorAll("[data-bm-exec]").forEach((execBtn) => {
        execBtn.addEventListener("click", async () => {
          const action = execBtn.dataset.bmExec;
          const now = Date.now();
          const updates = {};

          if (action === "merge") {
            const newName = cardEl.querySelector('[data-bm-input="merge"]').value.trim();
            if (!newName) {
              showToast("يرجى كتابة الاسم الموحد أولاً.", true);
              return;
            }
            if (newName === g.raw) {
              showToast("الاسم الجديد مطابق للاسم الحالي.", true);
              return;
            }
            if (!window.confirm(`سيتم تغيير اسم المعركة من «${g.raw}» إلى «${newName}» في ${g.records.length} سجل. هل تريد المتابعة؟`)) {
              return;
            }
            g.records.forEach((m) => {
              updates[`martyrs/${m.id}/battle`] = newName;
              updates[`martyrs/${m.id}/updatedAt`] = now;
            });
          } else if (action === "detention") {
            const placeName = cardEl.querySelector('[data-bm-input="detention"]').value.trim().slice(0, 150);
            if (!placeName) {
              showToast("يرجى كتابة اسم السجن أو الفرع الأمني.", true);
              return;
            }
            if (!window.confirm(`سيتم تحويل ${g.records.length} سجل إلى «تحت التعذيب في المعتقل» بمكان «${placeName}» وتفريغ خانة المعركة. هل تريد المتابعة؟`)) {
              return;
            }
            g.records.forEach((m) => {
              updates[`martyrs/${m.id}/martyrdomPlace`] = placeName;
              updates[`martyrs/${m.id}/cause`] = "تحت التعذيب في المعتقل";
              updates[`martyrs/${m.id}/battle`] = "";
              updates[`martyrs/${m.id}/updatedAt`] = now;
            });
          } else if (action === "clear") {
            const keepInStory = cardEl.querySelector('[data-bm-check="keep_in_story"]').checked;
            if (!window.confirm(`سيتم تفريغ خانة المعركة لـ ${g.records.length} سجل${keepInStory ? " مع حفظ النص داخل السيرة" : ""}. هل تريد المتابعة؟`)) {
              return;
            }
            g.records.forEach((m) => {
              updates[`martyrs/${m.id}/battle`] = "";
              updates[`martyrs/${m.id}/updatedAt`] = now;
              if (keepInStory) {
                const prevStory = String(m.story || "").trim();
                if (!prevStory.includes(g.raw)) {
                  const nextStory = prevStory ? `${prevStory}\n${g.raw}` : g.raw;
                  updates[`martyrs/${m.id}/story`] = nextStory.slice(0, 8000);
                }
              }
            });
          }

          execBtn.disabled = true;
          try {
            await update(ref(db), updates);
            showToast(`تم تحديث ${g.records.length} سجل بنجاح.`);
          } catch (err) {
            showToast("تعذر تنفيذ التحديث الجماعي: " + (err.message || ""), true);
            execBtn.disabled = false;
          }
        });
      });
    });
  }

  function openBattlesManager() {
    bmSearchInput.value = "";
    renderBattlesManager();
    battlesManagerModal.classList.add("active");
    document.body.style.overflow = "hidden";
  }

  function closeBattlesManager() {
    battlesManagerModal.classList.remove("active");
    document.body.style.overflow = "";
  }

  function isBattlesModalOpen() {
    return battlesManagerModal.classList.contains("active");
  }

  openBattlesManagerBtn.addEventListener("click", openBattlesManager);
  closeBattlesManagerBtn.addEventListener("click", closeBattlesManager);
  battlesManagerModal.addEventListener("click", (e) => {
    if (e.target === battlesManagerModal) closeBattlesManager();
  });
  bmSearchInput.addEventListener("input", renderBattlesManager);

  return {
    openBattlesManager,
    closeBattlesManager,
    isBattlesModalOpen,
    renderBattlesManager,
    updateAdminDatalists
  };
}
