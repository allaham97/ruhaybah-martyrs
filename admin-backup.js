/* === النسخ الاحتياطي والاستعادة (JSON) وتصدير جدول (CSV) === */

const SAFE_KEY_ID_REGEX = /^[A-Za-z0-9_-]{1,120}$/;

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

function csvEscape(val) {
  let str = String(val ?? "");
  if (/^[=+\-@\t\r]/.test(str)) {
    str = "'" + str;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

export function initAdminBackup({
  db,
  ref,
  get,
  update,
  getLists,
  getHumanitarianRoleLabel,
  downloadBlob,
  getDateStamp,
  showToast
}) {
  const exportJsonBtn = document.getElementById("exportJsonBtn");
  const importJsonBtn = document.getElementById("importJsonBtn");
  const importJsonInput = document.getElementById("importJsonInput");
  const exportCsvBtn = document.getElementById("exportCsvBtn");

  if (exportJsonBtn) {
    exportJsonBtn.addEventListener("click", async () => {
      exportJsonBtn.disabled = true;
      exportJsonBtn.textContent = "جاري تجهيز النسخة...";
      try {
        const {
          approvedList,
          pendingList,
          correctionsList,
          pendingTributesList,
          approvedTributesList
        } = getLists();

        const [
          approvedPhotosSnap,
          pendingPhotosSnap,
          privateSnap,
          martyrTributesSnap,
          tributePrivateSnap
        ] = await Promise.all([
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
        const blob = new Blob([JSON.stringify(backupObj, null, 2)], {
          type: "application/json;charset=utf-8"
        });
        downloadBlob(blob, `ruhaybah-martyrs-backup-${getDateStamp()}.json`);
        showToast("تم تحميل النسخة الاحتياطية الكاملة (JSON).");
      } catch (err) {
        showToast("تعذر تجهيز النسخة الاحتياطية: " + (err.message || ""), true);
      } finally {
        exportJsonBtn.disabled = false;
        exportJsonBtn.textContent = "نسخة احتياطية JSON";
      }
    });
  }

  if (importJsonBtn && importJsonInput) {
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
  }

  if (exportCsvBtn) {
    exportCsvBtn.addEventListener("click", () => {
      const { approvedList } = getLists();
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
        item.photoUrl
          ? `${window.location.origin}${item.photoUrl}`
          : (item.hasPhoto || item.photo ? "صورة قديمة" : "")
      ]);

      const csvContent =
        "\uFEFF" +
        [headers, ...rows].map((row) => row.map(csvEscape).join(",")).join("\r\n");

      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
      downloadBlob(blob, `ruhaybah-martyrs-${getDateStamp()}.csv`);
      showToast("تم تصدير جدول الشهداء المعتمدين (CSV).");
    });
  }
}
