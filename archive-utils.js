/* === الدوال المساعدة المشتركة لأرشيف شهداء مدينة الرحيبة === */

export const CORE_BATTLES = [
  "معركة الخضوع لله",
  "معركة السبت الأبيض",
  "معركة مهين",
  "معركة المحسا",
  "معركة القصاص العادل"
];

export const ARABIC_MONTHS = [
  "كانون الثاني", "شباط", "آذار", "نيسان", "أيار", "حزيران",
  "تموز", "آب", "أيلول", "تشرين الأول", "تشرين الثاني", "كانون الأول"
];

export const FAMILY_RELATIONSHIPS = [
  { value: "brother", label: "شقيق / شقيقة", inverse: "brother" },
  { value: "father", label: "الوالد", inverse: "child" },
  { value: "child", label: "الابن / الابنة", inverse: "father" },
  { value: "uncle", label: "العم أو الخال", inverse: "nephew" },
  { value: "nephew", label: "ابن الأخ أو الأخت / ابن العم أو الخال", inverse: "uncle" },
  { value: "cousin", label: "ابن عم / ابن خال / قريب", inverse: "cousin" },
  { value: "spouse", label: "الزوج / الزوجة", inverse: "spouse" },
  { value: "relative", label: "من العائلة / قريب", inverse: "relative" }
];

export const MISSING_FIELD_OPTIONS = [
  { value: "any", label: "أي نقص (صورة أو سيرة)" },
  { value: "photo", label: "نقص صورة" },
  { value: "story", label: "نقص سيرة أو قصة" },
  { value: "martyrdomDate", label: "نقص تاريخ أو سنة الاستشهاد" },
  { value: "birthDate", label: "نقص تاريخ أو سنة الميلاد" },
  { value: "place", label: "نقص مكان أو معتقل" },
  { value: "battle", label: "نقص المعركة أو الجبهة" },
  { value: "originTown", label: "نقص البلدة الأصلية (للضيوف)" }
];

const NON_NAME_WORDS = new Set([
  "الشهيد", "الشهيدة", "ابو", "ابا", "ابي", "ام", "ابن", "بنت", "بن",
  "المرحوم", "المرحومه", "الحاج", "الشيخ", "الدكتور", "الاستاذ"
]);

export const placeholderFlagSvg = `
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

export const SHARE_ICON_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92s2.92-1.31 2.92-2.92-1.31-2.92-2.92-2.92z"/></svg>`;

export const EDIT_ICON_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1.003 1.003 0 0 0 0-1.42l-2.34-2.34a1.003 1.003 0 0 0-1.42 0l-1.83 1.83 3.75 3.75 1.84-1.82z"/></svg>`;

export function escapeHtml(text) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function isFemale(item) {
  return Boolean(item && item.gender === "female");
}

export function martyrTitle(item) {
  return isFemale(item) ? "الشهيدة" : "الشهيد";
}

export function getHumanitarianRoleLabel(role, gender = "male") {
  const female = gender === "female";
  switch (String(role || "").trim()) {
    case "civilian":
      return female ? "مدنية" : "مدني";
    case "child":
      return female ? "طفلة" : "طفل";
    case "medical":
      return "كادر طبي وإسعافي";
    case "media":
      return female ? "إعلامية وموثّقة" : "إعلامي وموثّق";
    case "fighter":
      return "ثائر ومقاتل";
    default:
      return "";
  }
}

export function isDetentionVictim(item) {
  return Boolean(item && item.cause === "تحت التعذيب في المعتقل");
}

export function isNativeMartyredOutside(item) {
  if (!item || typeof item !== "object") return false;
  if ((item.category || "native") !== "native") return false;
  const place = normalizeArabic(item.martyrdomPlace || "");
  if (!place) return false;
  return !place.includes("رحيبه");
}

export function getInverseRelationCode(relCode) {
  const found = FAMILY_RELATIONSHIPS.find((r) => r.value === relCode);
  return found ? found.inverse : "relative";
}

export function getRelationLabel(relCode, relativeGender = "male") {
  const female = relativeGender === "female";
  switch (String(relCode || "relative").trim()) {
    case "brother":
      return female ? "شقيقته" : "شقيقه";
    case "father":
      return "والده";
    case "child":
      return female ? "ابنته" : "ابنه";
    case "uncle":
      return "عمه أو خاله";
    case "nephew":
      return female ? "ابنة أخيه/أخته أو عمه/خاله" : "ابن أخيه/أخته أو عمه/خاله";
    case "cousin":
      return female ? "ابنة عمه/خاله أو قريبته" : "ابن عمه/خاله أو قريبه";
    case "spouse":
      return female ? "زوجته" : "زوجها";
    default:
      return female ? "من العائلة" : "من العائلة";
  }
}

export function normalizeFamilyLinks(rawLinks) {
  if (!Array.isArray(rawLinks)) return [];
  const seen = new Set();
  const clean = [];
  rawLinks.forEach((entry) => {
    if (!entry || typeof entry !== "object") return;
    const targetId = String(entry.martyrId || "").trim();
    if (!targetId || seen.has(targetId)) return;
    seen.add(targetId);
    const validRel = FAMILY_RELATIONSHIPS.some((r) => r.value === entry.relation)
      ? entry.relation
      : "relative";
    clean.push({ martyrId: targetId, relation: validRel });
  });
  return clean;
}

export function getFamilyRelatives(item, allMartyrs) {
  if (!item || !Array.isArray(allMartyrs)) return [];
  const byId = new Map();
  allMartyrs.forEach((m) => {
    if (m && m.id) byId.set(m.id, m);
  });

  const results = [];
  const addedIds = new Set();

  const directLinks = normalizeFamilyLinks(item.familyLinks);
  directLinks.forEach((lnk) => {
    if (lnk.martyrId === item.id || addedIds.has(lnk.martyrId)) return;
    const relPerson = byId.get(lnk.martyrId);
    if (!relPerson) return;
    addedIds.add(lnk.martyrId);
    results.push({
      martyr: relPerson,
      relationLabel: getRelationLabel(lnk.relation, relPerson.gender)
    });
  });

  allMartyrs.forEach((other) => {
    if (!other || other.id === item.id || addedIds.has(other.id)) return;
    const otherLinks = normalizeFamilyLinks(other.familyLinks);
    const match = otherLinks.find((lnk) => lnk.martyrId === item.id);
    if (!match) return;
    addedIds.add(other.id);
    const invCode = getInverseRelationCode(match.relation);
    results.push({
      martyr: other,
      relationLabel: getRelationLabel(invCode, other.gender)
    });
  });

  return results;
}

export function buildMartyrFamilies(allMartyrs) {
  const list = Array.isArray(allMartyrs) ? allMartyrs.filter((m) => m && m.id) : [];
  if (!list.length) return [];

  const byId = new Map(list.map((m) => [m.id, m]));
  const adj = new Map(list.map((m) => [m.id, new Set()]));

  const linkUndirected = (a, b) => {
    if (!a || !b || a === b || !byId.has(a) || !byId.has(b)) return;
    adj.get(a).add(b);
    adj.get(b).add(a);
  };

  list.forEach((m) => {
    normalizeFamilyLinks(m.familyLinks).forEach((lnk) => {
      linkUndirected(m.id, lnk.martyrId);
    });
  });

  list.forEach((m) => {
    findLikelySiblings(m, list).forEach((s) => {
      if (s.confidence === "high" && s.martyr?.id) {
        linkUndirected(m.id, s.martyr.id);
      }
    });
  });

  const visited = new Set();
  const families = [];

  list.forEach((m) => {
    if (visited.has(m.id)) return;
    const queue = [m.id];
    visited.add(m.id);
    const groupIds = [];

    while (queue.length > 0) {
      const cur = queue.shift();
      groupIds.push(cur);
      for (const nxt of adj.get(cur) || []) {
        if (!visited.has(nxt)) {
          visited.add(nxt);
          queue.push(nxt);
        }
      }
    }

    if (groupIds.length >= 2) {
      const members = groupIds
        .map((id) => byId.get(id))
        .filter(Boolean)
        .sort((a, b) => parseSortableTimestamp(a.martyrdomDate) - parseSortableTimestamp(b.martyrdomDate));

      const chainInfo = extractPatronymicChain(members[0].fullName);
      const lineageLabel = chainInfo.chainKey
        ? `آل ${members[0].fullName.trim().split(/\s+/).slice(1).join(" ")}`
        : `أسرة ${members[0].fullName}`;

      const years = members
        .map((x) => extractYear(x.martyrdomDate))
        .filter(Boolean)
        .map(Number);
      const span = years.length
        ? (Math.min(...years) === Math.max(...years) ? `${Math.min(...years)}` : `${Math.min(...years)} – ${Math.max(...years)}`)
        : "-";

      families.push({
        id: groupIds.sort().join("_"),
        title: lineageLabel,
        members,
        span
      });
    }
  });

  return families.sort((a, b) => b.members.length - a.members.length || a.title.localeCompare(b.title, "ar"));
}

export function normalizeDigits(str) {
  return String(str || "").replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
}

export function normalizeArabic(text) {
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

function extractPatronymicChain(fullName) {
  const norm = normalizeArabic(fullName || "");
  if (!norm) return { first: "", chain: [], chainKey: "" };

  const tokens = norm
    .split(" ")
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !NON_NAME_WORDS.has(t));

  if (tokens.length < 2) {
    return { first: tokens[0] || "", chain: [], chainKey: "" };
  }

  return {
    first: tokens[0],
    chain: tokens.slice(1),
    chainKey: tokens.slice(1).join(" ")
  };
}

export function findLikelySiblings(item, allMartyrs) {
  if (!item || !item.id || !Array.isArray(allMartyrs) || allMartyrs.length < 2) {
    return [];
  }

  const base = extractPatronymicChain(item.fullName);
  if (base.chain.length < 2 || !base.chainKey) return [];

  const existingRelIds = new Set(
    getFamilyRelatives(item, allMartyrs).map((r) => r.martyr && r.martyr.id).filter(Boolean)
  );

  const baseTown = normalizeArabic(item.originTown || "الرحيبة");
  const baseYear = extractYear(item.martyrdomDate);
  const suggestions = [];

  allMartyrs.forEach((other) => {
    if (!other || !other.id || other.id === item.id || existingRelIds.has(other.id)) return;

    const cand = extractPatronymicChain(other.fullName);
    if (cand.chain.length < 2 || !cand.chainKey) return;

    if (base.first && cand.first && base.first === cand.first && base.chainKey === cand.chainKey) {
      return;
    }

    let score = 0;
    const reasons = [];

    if (base.chainKey === cand.chainKey) {
      score += base.chain.length >= 3 ? 75 : 55;
      const chainDisplay = String(other.fullName || "")
        .trim()
        .split(/\s+/)
        .slice(1)
        .join(" ");
      reasons.push(chainDisplay ? `تطابق سلسلة النسب (${chainDisplay})` : "تطابق سلسلة النسب");
    } else if (base.chain[0] === cand.chain[0] && base.chain.length >= 2 && cand.chain.length >= 2) {
      score += 32;
      reasons.push("اشتراك في اسم الأب");
    }

    if (score === 0) return;

    const otherTown = normalizeArabic(other.originTown || "الرحيبة");
    if (baseTown && otherTown && baseTown === otherTown) {
      score += 12;
    }

    const otherYear = extractYear(other.martyrdomDate);
    if (baseYear && otherYear && baseYear === otherYear) {
      score += 10;
      reasons.push(`نفس العام (${baseYear})`);
    }

    if (score >= 55) {
      suggestions.push({
        martyr: other,
        score,
        confidence: score >= 75 ? "high" : "medium",
        reason: reasons.join(" • ")
      });
    }
  });

  return suggestions
    .sort((a, b) => b.score - a.score || String(a.martyr.fullName || "").localeCompare(String(b.martyr.fullName || ""), "ar"))
    .slice(0, 6);
}

export function canonicalBattleKey(raw) {
  let norm = normalizeArabic(raw || "");
  if (!norm) return "";
  norm = norm
    .replace(/^(معركه|معارك|جبهه|غزوه|تحرير|اقتحام)\s+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return norm;
}

export function getBattleDisplayMap(approvedMartyrs) {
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

export function extractYear(dateStr) {
  const clean = normalizeDigits(dateStr).trim();
  const match = clean.match(/\b(19|20)\d{2}\b/);
  return match ? match[0] : "";
}

export function parseDateParts(dateStr) {
  const clean = normalizeDigits(dateStr).trim();

  const ymdMatch = clean.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (ymdMatch) {
    const year = Number(ymdMatch[1]);
    const month = Number(ymdMatch[2]);
    const day = Number(ymdMatch[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return { year, month, day, hasFull: true };
    }
  }

  const dmyMatch = clean.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return { year, month, day, hasFull: true };
    }
  }

  const yr = extractYear(clean);
  if (yr) {
    return { year: Number(yr), month: null, day: null, hasFull: false };
  }
  return null;
}

export function parseSortableTimestamp(dateStr) {
  const p = parseDateParts(dateStr);
  if (!p) return 0;
  const m = p.month ? p.month - 1 : 0;
  const d = p.day || 1;
  return new Date(p.year, m, d).getTime();
}

export function calculateAgeAtMartyrdom(birthStr, martyrdomStr) {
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

export function calculateDetentionDuration(detentionStr, martyrdomStr) {
  const d = parseDateParts(detentionStr);
  const m = parseDateParts(martyrdomStr);
  if (!d || !m) return "";

  if (d.hasFull && m.hasFull) {
    const totalMonths = (m.year - d.year) * 12 + (m.month - d.month);
    if (totalMonths < 0) return "";
    if (totalMonths === 0) return "أقل من شهر";
    const yrs = Math.floor(totalMonths / 12);
    const mos = totalMonths % 12;
    const yPart = yrs === 0 ? "" : yrs === 1 ? "سنة" : yrs === 2 ? "سنتان" : yrs <= 10 ? `${yrs} سنوات` : `${yrs} سنة`;
    const mPart = mos === 0 ? "" : mos === 1 ? "شهر" : mos === 2 ? "شهران" : mos <= 10 ? `${mos} أشهر` : `${mos} شهراً`;
    if (yPart && mPart) return `${yPart} و${mPart}`;
    return yPart || mPart;
  }

  const diffYears = m.year - d.year;
  if (diffYears < 0) return "";
  if (diffYears === 0) return "في نفس العام";
  if (diffYears === 1) return "نحو سنة";
  if (diffYears === 2) return "نحو سنتين";
  return `نحو ${diffYears} سنوات`;
}

export function findMartyredWith(item, allMartyrs) {
  if (!item || !Array.isArray(allMartyrs) || allMartyrs.length < 2) {
    return { sameDay: [], sameBattle: [] };
  }

  const targetDate = parseDateParts(item.martyrdomDate);
  const targetBattleKey = canonicalBattleKey(item.battle);

  const sameDay = [];
  const sameDayIds = new Set();

  if (targetDate && targetDate.hasFull) {
    allMartyrs.forEach((other) => {
      if (!other || other.id === item.id) return;
      const p = parseDateParts(other.martyrdomDate);
      if (p && p.hasFull && p.year === targetDate.year && p.month === targetDate.month && p.day === targetDate.day) {
        sameDay.push(other);
        sameDayIds.add(other.id);
      }
    });
  }

  const sameBattle = [];
  if (targetBattleKey) {
    allMartyrs.forEach((other) => {
      if (!other || other.id === item.id || sameDayIds.has(other.id)) return;
      if (canonicalBattleKey(other.battle) === targetBattleKey) {
        sameBattle.push(other);
      }
    });
  }

  sameDay.sort((a, b) => String(a.fullName || "").localeCompare(String(b.fullName || ""), "ar"));
  sameBattle.sort((a, b) => parseSortableTimestamp(a.martyrdomDate) - parseSortableTimestamp(b.martyrdomDate));

  return { sameDay, sameBattle };
}

export function isMissingPhoto(item) {
  return !(item.photoUrl || item.thumbUrl || item.thumb || item.photo || item.hasPhoto);
}

export function isMissingStory(item) {
  return !(item.story && String(item.story).trim().length >= 15);
}

export function needsCompletion(item) {
  return isMissingPhoto(item) || isMissingStory(item);
}

export function getMissingFields(item) {
  if (!item || typeof item !== "object") return [];
  const missing = [];
  if (isMissingPhoto(item)) missing.push({ key: "photo", label: "بحاجة لصورة" });
  if (isMissingStory(item)) missing.push({ key: "story", label: "بحاجة لسيرة" });
  if (!String(item.martyrdomDate || "").trim()) {
    missing.push({ key: "martyrdomDate", label: "نقص تاريخ الاستشهاد" });
  }
  if (!String(item.birthDate || "").trim()) {
    missing.push({ key: "birthDate", label: "نقص تاريخ الميلاد" });
  }
  if (!String(item.martyrdomPlace || "").trim()) {
    missing.push({ key: "place", label: "نقص المكان / المعتقل" });
  }
  if (!isDetentionVictim(item) && !String(item.battle || "").trim()) {
    missing.push({ key: "battle", label: "نقص المعركة" });
  }
  if (item.category === "guest" && !String(item.originTown || "").trim()) {
    missing.push({ key: "originTown", label: "نقص البلدة الأصلية" });
  }
  return missing;
}

export function hasMissingField(item, fieldKey = "any") {
  if (!item || typeof item !== "object") return false;
  switch (String(fieldKey || "any")) {
    case "photo":
      return isMissingPhoto(item);
    case "story":
      return isMissingStory(item);
    case "martyrdomDate":
      return !String(item.martyrdomDate || "").trim();
    case "birthDate":
      return !String(item.birthDate || "").trim();
    case "place":
      return !String(item.martyrdomPlace || "").trim();
    case "battle":
      return !isDetentionVictim(item) && !String(item.battle || "").trim();
    case "originTown":
      return item.category === "guest" && !String(item.originTown || "").trim();
    case "any":
    default:
      return needsCompletion(item);
  }
}

export function calculateArchiveCompletionStats(approvedMartyrs) {
  const list = Array.isArray(approvedMartyrs) ? approvedMartyrs : [];
  const total = list.length;
  if (!total) {
    return {
      total: 0,
      completeCount: 0,
      completionRate: 0,
      missingPhotoCount: 0,
      missingStoryCount: 0,
      missingDateCount: 0,
      missingBirthCount: 0,
      missingPlaceCount: 0,
      missingBattleCount: 0,
      missingOriginCount: 0
    };
  }

  let completeCount = 0;
  let missingPhotoCount = 0;
  let missingStoryCount = 0;
  let missingDateCount = 0;
  let missingBirthCount = 0;
  let missingPlaceCount = 0;
  let missingBattleCount = 0;
  let missingOriginCount = 0;

  list.forEach((item) => {
    const noPhoto = isMissingPhoto(item);
    const noStory = isMissingStory(item);
    const noDate = !String(item.martyrdomDate || "").trim();
    const noBirth = !String(item.birthDate || "").trim();
    const noPlace = !String(item.martyrdomPlace || "").trim();
    const noBattle = !isDetentionVictim(item) && !String(item.battle || "").trim();
    const noOrigin = item.category === "guest" && !String(item.originTown || "").trim();

    if (noPhoto) missingPhotoCount += 1;
    if (noStory) missingStoryCount += 1;
    if (noDate) missingDateCount += 1;
    if (noBirth) missingBirthCount += 1;
    if (noPlace) missingPlaceCount += 1;
    if (noBattle) missingBattleCount += 1;
    if (noOrigin) missingOriginCount += 1;

    if (!noPhoto && !noStory && !noDate && !noPlace) {
      completeCount += 1;
    }
  });

  const completionRate = Math.round((completeCount / total) * 100);
  return {
    total,
    completeCount,
    completionRate,
    missingPhotoCount,
    missingStoryCount,
    missingDateCount,
    missingBirthCount,
    missingPlaceCount,
    missingBattleCount,
    missingOriginCount
  };
}

export function auditMartyrRecordQuality(draft) {
  const warnings = [];
  const fullName = String(draft?.fullName || "").trim();
  const nickname = String(draft?.nickname || "").trim();
  const birthDate = normalizeDigits(draft?.birthDate || "").trim();
  const martyrdomDate = normalizeDigits(draft?.martyrdomDate || "").trim();
  const martyrdomPlace = String(draft?.martyrdomPlace || "").trim();
  const originTown = String(draft?.originTown || "").trim();
  const category = draft?.category || "native";

  if (fullName && /\s{2,}/.test(fullName)) {
    warnings.push("الاسم يحتوي على مسافات مزدوجة زائدة.");
  }
  if (fullName && /^(الشهيد|الشهيدة|المرحوم|المرحومة|أبو|ابو|أم|ام)\s+/i.test(fullName)) {
    warnings.push("يُفضّل إبقاء الألقاب أو الكنى في حقل «الكنية أو اللقب» بدلاً من الاسم الثلاثي.");
  }
  if (fullName && fullName.trim().split(/\s+/).length < 3) {
    warnings.push("الاسم يبدو ثنائياً أو أقل — يُفضّل إدخال الاسم الثلاثي الكامل للتمييز.");
  }
  if (nickname && /^(أبو|ابو|أم|ام)\s*$/i.test(nickname)) {
    warnings.push("الكنية غير مكتملة بعد كلمة «أبو» أو «أم».");
  }

  const isValidDateFormat = (val) =>
    !val || /^(\d{4}|\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{4})$/.test(val);

  if (!isValidDateFormat(birthDate)) {
    warnings.push("صيغة تاريخ الميلاد غير معتادة — يُفضّل سنة مثل 1990 أو تاريخ 1990-05-12.");
  }
  if (!isValidDateFormat(martyrdomDate)) {
    warnings.push("صيغة تاريخ الاستشهاد غير معتادة — يُفضّل سنة مثل 2013 أو تاريخ 2013-06-08.");
  }

  const bParts = parseDateParts(birthDate);
  const mParts = parseDateParts(martyrdomDate);
  if (bParts && mParts && mParts.year < bParts.year) {
    warnings.push("سنة الاستشهاد أقدم من سنة الميلاد — يرجى مراجعة التاريخين.");
  }

  if (category === "guest" && !originTown) {
    warnings.push("تصنيف «ارتقى على ثرى الرحيبة» يفضّل تحديد البلدة أو المدينة الأصلية.");
  }

  if (draft?.cause === "تحت التعذيب في المعتقل" && !martyrdomPlace) {
    warnings.push("لم يُذكر اسم السجن أو الفرع الأمني لشهيد المعتقل.");
  }

  return warnings;
}

export function buildMissingReportText(approvedMartyrs) {
  const list = Array.isArray(approvedMartyrs) ? approvedMartyrs : [];
  const stats = calculateArchiveCompletionStats(list);
  const lines = [
    "تقرير اكتمال ونواقص أرشيف شهداء مدينة الرحيبة",
    "==========================================",
    `إجمالي السجلات المعتمدة: ${stats.total}`,
    `السجلات المكتملة (صورة + سيرة + تاريخ + مكان): ${stats.completeCount} (${stats.completionRate}%)`,
    `نقص صورة: ${stats.missingPhotoCount}`,
    `نقص سيرة أو قصة: ${stats.missingStoryCount}`,
    `نقص تاريخ أو سنة الاستشهاد: ${stats.missingDateCount}`,
    `نقص تاريخ أو سنة الميلاد: ${stats.missingBirthCount}`,
    `نقص مكان أو معتقل: ${stats.missingPlaceCount}`,
    `نقص معركة: ${stats.missingBattleCount}`,
    `نقص بلدة أصلية (للضيوف): ${stats.missingOriginCount}`,
    ""
  ];

  list.forEach((item) => {
    const missing = getMissingFields(item);
    if (missing.length > 0) {
      lines.push(
        `- ${item.fullName || item.id} [${item.martyrdomDate || "بدون تاريخ"}] -> ${missing.map((m) => m.label).join("، ")}`
      );
    }
  });

  return lines.join("\n");
}

export function formatMartyrsCountAr(n) {
  if (n === 1) return "شهيد واحد";
  if (n === 2) return "شهيدان";
  if (n >= 3 && n <= 10) return `${n} شهداء`;
  return `${n} شهيداً`;
}

export function truncateText(text, maxLen = 185) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return clean;
  const cut = clean.slice(0, maxLen);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > maxLen * 0.6 ? cut.slice(0, lastSpace) : cut) + "…";
}

export function getTodayArabicLabel() {
  const now = new Date();
  return `${now.getDate()} ${ARABIC_MONTHS[now.getMonth()]}`;
}

export function formatTributeDate(ts) {
  if (!ts) return "";
  const d = new Date(Number(ts));
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function buildDirectUrl(martyrId) {
  const url = new URL(window.location.href);
  url.searchParams.set("id", martyrId);
  return url.toString();
}

export function debounce(fn, wait = 150) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

export function activateFocusTrap(modalEl) {
  if (!modalEl) return () => {};
  const previousFocused = document.activeElement;
  const selector = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

  const getFocusable = () =>
    Array.from(modalEl.querySelectorAll(selector)).filter(
      (el) => el.offsetParent !== null && getComputedStyle(el).visibility !== "hidden"
    );

  const onKeyDown = (e) => {
    if (e.key !== "Tab") return;
    const focusables = getFocusable();
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey) {
      if (document.activeElement === first || !modalEl.contains(document.activeElement)) {
        e.preventDefault();
        last.focus();
      }
    } else if (document.activeElement === last || !modalEl.contains(document.activeElement)) {
      e.preventDefault();
      first.focus();
    }
  };

  modalEl.addEventListener("keydown", onKeyDown);
  requestAnimationFrame(() => {
    const focusables = getFocusable();
    if (focusables.length) focusables[0].focus();
  });

  return () => {
    modalEl.removeEventListener("keydown", onKeyDown);
    if (previousFocused && typeof previousFocused.focus === "function" && document.contains(previousFocused)) {
      previousFocused.focus();
    }
  };
}

export function compressFileToVariants(file) {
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
