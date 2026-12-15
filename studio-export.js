/* === استوديو بطاقات التوثيق والمشاركة (Canvas) === */

import { drawSyrianFlag, drawRoundedRectPath, drawQrOnCanvas } from "/canvas-qr-utils.js";
import { initPrintAndBooklet } from "/print-booklet.js";

export function initStudioAndExport(deps) {
  const {
    extractYear,
    formatMartyrsCountAr,
    buildDirectUrl,
    fetchFullPhoto,
    getTodayArabicLabel,
    getCurrentOtdMatches,
    getCurrentFilteredMartyrs,
    getFilterState,
    updateBodyScrollLock
  } = deps;

  const printApi = initPrintAndBooklet(deps);

  const otdGenerateCardBtn = document.getElementById("otdGenerateCardBtn");
  const groupCardBtn = document.getElementById("groupCardBtn");

  const cardStudioModal = document.getElementById("cardStudioModal");
  const cardStudioTitle = document.getElementById("cardStudioTitle");
  const closeCardStudioBtn = document.getElementById("closeCardStudioBtn");
  const studioSizeBtns = document.querySelectorAll("[data-card-size]");
  const studioThemeBtns = document.querySelectorAll("[data-card-theme]");
  const studioExcerptLabel = document.getElementById("studioExcerptLabel");
  const studioIncludeExcerpt = document.getElementById("studioIncludeExcerpt");
  const studioIncludeQr = document.getElementById("studioIncludeQr");
  const studioPreviewImg = document.getElementById("studioPreviewImg");
  const studioLoadingBadge = document.getElementById("studioLoadingBadge");
  const studioShareBtn = document.getElementById("studioShareBtn");
  const studioDownloadBtn = document.getElementById("studioDownloadBtn");
  const studioStatus = document.getElementById("studioStatus");

  function isFemale(item) {
    return Boolean(item && item.gender === "female");
  }

  function martyrTitle(item) {
    return isFemale(item) ? "الشهيدة" : "الشهيد";
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });
  }

  const CARD_DIMENSIONS = {
    post: { w: 1080, h: 1350, label: "بوست" },
    story: { w: 1080, h: 1920, label: "ستوري" },
    square: { w: 1080, h: 1080, label: "مربع" }
  };

  const CARD_THEMES = {
    dark: {
      bgTop: "#0c120f",
      bgMid: "#132019",
      bgBot: "#080d0a",
      border: "rgba(200, 157, 66, 0.5)",
      innerBorder: "rgba(200, 157, 66, 0.22)",
      panelBg: "rgba(24, 36, 29, 0.92)",
      panelBorder: "#293d31",
      excerptBg: "rgba(20, 31, 25, 0.72)",
      title: "#d8af56",
      textMain: "#f2f7f3",
      textSub: "#dbe6de",
      textMuted: "#9eb3a8",
      accent: "#c89d42",
      guestText: "#80e5ac",
      guestBg: "rgba(0, 122, 61, 0.22)",
      guestBorder: "rgba(60, 163, 107, 0.55)",
      photoBg: "#16231c",
      qrFg: "#0c120f",
      qrBg: "#ffffff"
    },
    light: {
      bgTop: "#f9f6ee",
      bgMid: "#f3ede0",
      bgBot: "#ece4d2",
      border: "rgba(166, 124, 46, 0.65)",
      innerBorder: "rgba(166, 124, 46, 0.28)",
      panelBg: "rgba(255, 253, 248, 0.94)",
      panelBorder: "rgba(166, 124, 46, 0.32)",
      excerptBg: "rgba(255, 253, 248, 0.85)",
      title: "#8c651c",
      textMain: "#18241d",
      textSub: "#27382e",
      textMuted: "#5a6b61",
      accent: "#9a7122",
      guestText: "#006934",
      guestBg: "rgba(0, 122, 61, 0.1)",
      guestBorder: "rgba(0, 122, 61, 0.35)",
      photoBg: "#e5decb",
      qrFg: "#142019",
      qrBg: "#ffffff"
    }
  };

  let studioContext = null;
  let studioSize = "post";
  let studioTheme = "dark";
  let studioRenderSeq = 0;
  let studioLastCanvas = null;
  let studioLastFilename = "ruhaybah-card.png";
  let studioLastShareCaption = "";

  function wrapCanvasLines(ctx, text, maxWidth, maxLines) {
    const words = String(text || "").replace(/\s+/g, " ").trim().split(" ");
    const lines = [];
    let current = "";
    for (const word of words) {
      const test = current ? `${current} ${word}` : word;
      if (ctx.measureText(test).width <= maxWidth) {
        current = test;
      } else {
        if (current) lines.push(current);
        current = word;
        if (lines.length === maxLines - 1) break;
      }
    }
    if (current && lines.length < maxLines) lines.push(current);
    if (lines.length === maxLines && words.join(" ").length > lines.join(" ").length + 3) {
      lines[maxLines - 1] = lines[maxLines - 1].replace(/[،.؛:\s]*$/, "") + "…";
    }
    return lines;
  }

  function drawCardChrome(ctx, w, h, pal) {
    const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, pal.bgTop);
    bgGrad.addColorStop(0.55, pal.bgMid);
    bgGrad.addColorStop(1, pal.bgBot);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = "#007a3d";
    ctx.fillRect(0, 0, w, 10);
    ctx.fillStyle = "#f5f7f5";
    ctx.fillRect(0, 10, w, 10);
    ctx.fillStyle = "#141414";
    ctx.fillRect(0, 20, w, 10);

    ctx.strokeStyle = pal.border;
    ctx.lineWidth = 3;
    drawRoundedRectPath(ctx, 36, 54, w - 72, h - 90, 24);
    ctx.stroke();

    ctx.strokeStyle = pal.innerBorder;
    ctx.lineWidth = 1.5;
    drawRoundedRectPath(ctx, 48, 66, w - 96, h - 114, 18);
    ctx.stroke();
  }

  function drawPhotoCover(ctx, img, x, y, w, h) {
    const imgRatio = img.width / img.height;
    const boxRatio = w / h;
    let sx = 0, sy = 0, sw = img.width, sh = img.height;
    if (imgRatio > boxRatio) {
      sw = img.height * boxRatio;
      sx = (img.width - sw) / 2;
    } else {
      sh = img.width / boxRatio;
      sy = Math.min((img.height - sh) * 0.14, img.height - sh);
    }
    ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  }

  function drawCardFooterWithQr(ctx, w, h, pal, qrUrl, includeQr, qrLabel, prayerText) {
    const footerTop = h - 224;
    ctx.strokeStyle = pal.innerBorder;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(84, footerTop);
    ctx.lineTo(w - 84, footerTop);
    ctx.stroke();

    if (includeQr && qrUrl) {
      const qrSize = 136;
      const qrX = 82;
      const qrY = footerTop + 20;
      drawQrOnCanvas(ctx, qrUrl, qrX, qrY, qrSize, pal.qrFg, pal.qrBg);

      ctx.textAlign = "center";
      ctx.fillStyle = pal.textMuted;
      ctx.font = '600 18px "IBM Plex Sans Arabic", sans-serif';
      ctx.fillText(qrLabel || "امسح للانتقال للسجل", qrX + qrSize / 2, qrY + qrSize + 24, 170);

      const textRight = w - 84;
      const maxTextW = w - 340;
      ctx.textAlign = "right";
      ctx.fillStyle = pal.accent;
      ctx.font = '700 28px "Amiri", "IBM Plex Sans Arabic", serif';
      ctx.fillText(prayerText, textRight, footerTop + 66, maxTextW);

      ctx.fillStyle = pal.textSub;
      ctx.font = '600 23px "IBM Plex Sans Arabic", sans-serif';
      ctx.fillText("أرشيف شهداء مدينة الرحيبة — توثيق مجتمعي", textRight, footerTop + 112, maxTextW);

      ctx.fillStyle = pal.textMuted;
      ctx.font = '500 20px "IBM Plex Sans Arabic", sans-serif';
      ctx.fillText("ruhaybah-martyrs.pages.dev", textRight, footerTop + 148, maxTextW);
    } else {
      ctx.textAlign = "center";
      ctx.fillStyle = pal.accent;
      ctx.font = '700 30px "Amiri", "IBM Plex Sans Arabic", serif';
      ctx.fillText(prayerText, w / 2, footerTop + 64, w - 160);

      ctx.fillStyle = pal.textSub;
      ctx.font = '600 24px "IBM Plex Sans Arabic", sans-serif';
      ctx.fillText("أرشيف شهداء مدينة الرحيبة — توثيق مجتمعي", w / 2, footerTop + 114, w - 160);

      ctx.fillStyle = pal.textMuted;
      ctx.font = '500 21px "IBM Plex Sans Arabic", sans-serif';
      ctx.fillText("ruhaybah-martyrs.pages.dev", w / 2, footerTop + 150, w - 160);
    }
  }

  async function renderSingleMartyrCanvas(canvas, ctx, sizeKey, pal, item, ageText, photoSrc, includeExcerpt, includeQr) {
    const { w, h } = CARD_DIMENSIONS[sizeKey];
    const isStory = sizeKey === "story";
    const isSquare = sizeKey === "square";
    const hasStory = Boolean(includeExcerpt && item.story && item.story.trim());
    const female = isFemale(item);
    const titleLabel = martyrTitle(item);

    drawCardChrome(ctx, w, h, pal);

    const flagW = isSquare ? 82 : 96;
    const flagH = Math.round(flagW * 0.66);
    const flagY = isSquare ? 80 : (isStory ? 112 : 90);
    ctx.save();
    drawRoundedRectPath(ctx, (w - flagW) / 2, flagY, flagW, flagH, 8);
    ctx.clip();
    drawSyrianFlag(ctx, (w - flagW) / 2, flagY, flagW, flagH);
    ctx.restore();
    ctx.strokeStyle = pal.border;
    ctx.lineWidth = 2;
    drawRoundedRectPath(ctx, (w - flagW) / 2, flagY, flagW, flagH, 8);
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = pal.title;
    ctx.font = `700 ${isSquare ? 38 : (isStory ? 48 : 42)}px "Amiri", "IBM Plex Sans Arabic", serif`;
    const headerY = flagY + flagH + (isSquare ? 44 : (isStory ? 62 : 52));
    ctx.fillText("أرشيف شهداء مدينة الرحيبة", w / 2, headerY);

    const imgSide = isStory
      ? (hasStory ? 450 : 500)
      : (isSquare ? (hasStory ? 235 : 280) : (hasStory ? 315 : 370));
    const imgX = (w - imgSide) / 2;
    const imgY = headerY + (isSquare ? 22 : (isStory ? 42 : 28));

    ctx.save();
    drawRoundedRectPath(ctx, imgX, imgY, imgSide, imgSide, 22);
    ctx.fillStyle = pal.photoBg;
    ctx.fill();
    ctx.clip();

    let photoDrawn = false;
    if (photoSrc) {
      try {
        const img = await loadImage(photoSrc);
        drawPhotoCover(ctx, img, imgX, imgY, imgSide, imgSide);
        photoDrawn = true;
      } catch {
        photoDrawn = false;
      }
    }
    if (!photoDrawn) {
      const pfW = Math.round(imgSide * 0.45);
      const pfH = Math.round(pfW * 0.66);
      drawSyrianFlag(ctx, imgX + (imgSide - pfW) / 2, imgY + (imgSide - pfH) / 2, pfW, pfH);
    }
    ctx.restore();

    ctx.strokeStyle = pal.accent;
    ctx.lineWidth = 4;
    drawRoundedRectPath(ctx, imgX, imgY, imgSide, imgSide, 22);
    ctx.stroke();

    let curY = imgY + imgSide + (isSquare ? 38 : (isStory ? 56 : 44));

    if (item.category === "guest") {
      const badgeText = item.originTown
        ? `${female ? "ارتقت" : "ارتقى"} على ثرى الرحيبة — من أبناء ${item.originTown}`
        : `${female ? "ارتقت" : "ارتقى"} على ثرى الرحيبة`;
      ctx.font = `700 ${isSquare ? 22 : 26}px "IBM Plex Sans Arabic", sans-serif`;
      const bw = Math.min(ctx.measureText(badgeText).width + 44, w - 160);
      const bh = isSquare ? 38 : 44;
      ctx.fillStyle = pal.guestBg;
      drawRoundedRectPath(ctx, (w - bw) / 2, curY - bh + 10, bw, bh, 999);
      ctx.fill();
      ctx.strokeStyle = pal.guestBorder;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = pal.guestText;
      ctx.fillText(badgeText, w / 2, curY - 4, bw - 24);
      curY += isSquare ? 46 : 54;
    }

    ctx.fillStyle = pal.textMain;
    ctx.font = `700 ${isSquare ? 42 : (isStory ? 54 : 46)}px "IBM Plex Sans Arabic", sans-serif`;
    ctx.fillText(`${titleLabel} ${item.fullName || ""}`, w / 2, curY, w - 150);
    curY += isSquare ? 36 : (isStory ? 50 : 42);

    if (item.nickname) {
      ctx.fillStyle = pal.accent;
      ctx.font = `700 ${isSquare ? 26 : (isStory ? 34 : 30)}px "IBM Plex Sans Arabic", sans-serif`;
      ctx.fillText(`«${item.nickname}»`, w / 2, curY, w - 180);
      curY += isSquare ? 34 : (isStory ? 48 : 38);
    }

    const infoLines = [
      `تاريخ الاستشهاد: ${item.martyrdomDate || "-"}${ageText ? `   |   العمر: ${ageText}` : ""}`,
      `مكان الاستشهاد: ${item.martyrdomPlace || "-"}`,
      item.battle ? `المعركة أو الجبهة: ${item.battle}` : `سبب الاستشهاد: ${item.cause || "-"}`
    ];

    const infoFontSize = isSquare ? 23 : (isStory ? 30 : 27);
    const infoStep = isSquare ? 40 : (isStory ? 58 : 48);
    const infoBoxH = infoStep * infoLines.length + (isSquare ? 28 : 42);
    const infoBoxY = curY + (isSquare ? 4 : 12);

    ctx.fillStyle = pal.panelBg;
    drawRoundedRectPath(ctx, 84, infoBoxY, w - 168, infoBoxH, 16);
    ctx.fill();
    ctx.strokeStyle = pal.panelBorder;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = pal.textSub;
    ctx.font = `600 ${infoFontSize}px "IBM Plex Sans Arabic", sans-serif`;
    ctx.textAlign = "center";
    infoLines.forEach((line, idx) => {
      ctx.fillText(line, w / 2, infoBoxY + (isSquare ? 40 : 54) + idx * infoStep, w - 210);
    });

    curY = infoBoxY + infoBoxH + (isSquare ? 16 : 24);

    const footerTop = h - 224;
    const availForExcerpt = footerTop - curY - 18;
    if (hasStory && availForExcerpt >= 76) {
      const excerptFontSize = isSquare ? 24 : (isStory ? 32 : 27);
      const lineH = isSquare ? 34 : (isStory ? 48 : 39);
      const maxLines = Math.max(1, Math.min(isStory ? 4 : 2, Math.floor((availForExcerpt - 28) / lineH)));
      ctx.font = `400 ${excerptFontSize}px "Amiri", "IBM Plex Sans Arabic", serif`;
      const wrapped = wrapCanvasLines(ctx, item.story, w - 230, maxLines);
      const exBoxH = wrapped.length * lineH + 28;

      ctx.fillStyle = pal.excerptBg;
      drawRoundedRectPath(ctx, 84, curY, w - 168, exBoxH, 14);
      ctx.fill();
      ctx.strokeStyle = pal.innerBorder;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = pal.accent;
      drawRoundedRectPath(ctx, w - 92, curY + 10, 6, exBoxH - 20, 3);
      ctx.fill();

      ctx.fillStyle = pal.textMain;
      ctx.textAlign = "right";
      wrapped.forEach((ln, i) => {
        const textLine = i === 0 ? `«${ln}` : ln;
        const finalLine = i === wrapped.length - 1 ? `${textLine}»` : textLine;
        ctx.fillText(finalLine, w - 110, curY + 38 + i * lineH, w - 220);
      });
    }

    const prayerText = female
      ? "نسأل الله أن يتقبلها في عليين وأن يرحمها رحمة واسعة"
      : "نسأل الله أن يتقبله في عليين وأن يرحمه رحمة واسعة";

    drawCardFooterWithQr(
      ctx,
      w,
      h,
      pal,
      buildDirectUrl(item.id),
      includeQr,
      "امسح للسيرة الكاملة",
      prayerText
    );
  }

  async function renderCollectionCanvas(canvas, ctx, sizeKey, pal, opts, includeQr) {
    const { w, h } = CARD_DIMENSIONS[sizeKey];
    const isStory = sizeKey === "story";
    const isSquare = sizeKey === "square";
    const { kicker, title, subtitle, items, prayer, qrUrl } = opts;

    drawCardChrome(ctx, w, h, pal);

    const flagW = isSquare ? 78 : 92;
    const flagH = Math.round(flagW * 0.66);
    const flagY = isSquare ? 78 : (isStory ? 108 : 88);
    ctx.save();
    drawRoundedRectPath(ctx, (w - flagW) / 2, flagY, flagW, flagH, 8);
    ctx.clip();
    drawSyrianFlag(ctx, (w - flagW) / 2, flagY, flagW, flagH);
    ctx.restore();
    ctx.strokeStyle = pal.border;
    ctx.lineWidth = 2;
    drawRoundedRectPath(ctx, (w - flagW) / 2, flagY, flagW, flagH, 8);
    ctx.stroke();

    let curY = flagY + flagH + (isSquare ? 42 : 52);

    ctx.textAlign = "center";
    ctx.font = `700 ${isSquare ? 24 : 28}px "IBM Plex Sans Arabic", sans-serif`;
    const kw = Math.min(ctx.measureText(kicker).width + 52, w - 160);
    const kh = isSquare ? 42 : 48;
    ctx.fillStyle = pal.guestBg;
    drawRoundedRectPath(ctx, (w - kw) / 2, curY - kh + 12, kw, kh, 999);
    ctx.fill();
    ctx.strokeStyle = pal.guestBorder;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = pal.guestText;
    ctx.fillText(kicker, w / 2, curY - 4, kw - 24);

    curY += isSquare ? 52 : 62;

    ctx.fillStyle = pal.title;
    ctx.font = `700 ${isSquare ? 42 : (isStory ? 54 : 46)}px "Amiri", "IBM Plex Sans Arabic", serif`;
    ctx.fillText(title, w / 2, curY, w - 150);

    curY += isSquare ? 38 : 46;
    ctx.fillStyle = pal.textMuted;
    ctx.font = `600 ${isSquare ? 24 : 28}px "IBM Plex Sans Arabic", sans-serif`;
    ctx.fillText(subtitle, w / 2, curY, w - 160);

    const listTop = curY + (isSquare ? 26 : 36);
    const footerTop = h - 224;
    const listAreaH = footerTop - listTop - 22;

    const useTwoCols = items.length > (isStory ? 6 : 4);
    const cols = useTwoCols ? 2 : 1;
    const maxRows = isStory ? (useTwoCols ? 9 : 6) : (isSquare ? (useTwoCols ? 5 : 4) : (useTwoCols ? 6 : 5));
    const maxVisible = cols * maxRows;
    const shown = items.slice(0, maxVisible);
    const hiddenCount = items.length - shown.length;

    const reserveBottomNote = hiddenCount > 0 ? 44 : 0;
    const usableH = listAreaH - reserveBottomNote;
    const rowsCount = Math.ceil(shown.length / cols);
    const gapY = 14;
    const gapX = 18;
    const rowH = Math.min(useTwoCols ? 112 : 126, Math.floor((usableH - gapY * (rowsCount - 1)) / Math.max(rowsCount, 1)));
    const colW = useTwoCols ? Math.floor((w - 168 - gapX) / 2) : (w - 168);

    const loadedImgs = await Promise.all(
      shown.map(async (m) => {
        const src = m.thumbUrl || m.photoUrl || m.thumb || m.photo || "";
        if (!src) return null;
        try {
          return await loadImage(src);
        } catch {
          return null;
        }
      })
    );

    shown.forEach((m, i) => {
      const row = Math.floor(i / cols);
      const col = i % cols;
      const cardX = useTwoCols
        ? (col === 0 ? w - 84 - colW : 84)
        : 84;
      const cardY = listTop + row * (rowH + gapY);

      ctx.fillStyle = pal.panelBg;
      drawRoundedRectPath(ctx, cardX, cardY, colW, rowH, 14);
      ctx.fill();
      ctx.strokeStyle = pal.panelBorder;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      const thumbSide = Math.min(rowH - 22, 82);
      const thumbX = cardX + colW - thumbSide - 14;
      const thumbY = cardY + (rowH - thumbSide) / 2;

      ctx.save();
      drawRoundedRectPath(ctx, thumbX, thumbY, thumbSide, thumbSide, 10);
      ctx.fillStyle = pal.photoBg;
      ctx.fill();
      ctx.clip();
      if (loadedImgs[i]) {
        drawPhotoCover(ctx, loadedImgs[i], thumbX, thumbY, thumbSide, thumbSide);
      } else {
        const fw = Math.round(thumbSide * 0.65);
        const fh = Math.round(fw * 0.66);
        drawSyrianFlag(ctx, thumbX + (thumbSide - fw) / 2, thumbY + (thumbSide - fh) / 2, fw, fh);
      }
      ctx.restore();
      ctx.strokeStyle = pal.border;
      ctx.lineWidth = 1.5;
      drawRoundedRectPath(ctx, thumbX, thumbY, thumbSide, thumbSide, 10);
      ctx.stroke();

      const textRight = thumbX - 16;
      const textMaxW = colW - thumbSide - 46;
      ctx.textAlign = "right";
      ctx.fillStyle = pal.textMain;
      ctx.font = `700 ${useTwoCols ? 24 : 29}px "IBM Plex Sans Arabic", sans-serif`;
      ctx.fillText(`${martyrTitle(m)} ${m.fullName || ""}`, textRight, cardY + rowH * 0.44, textMaxW);

      const subParts = [
        m.martyrdomDate || extractYear(m.martyrdomDate) || "",
        m.martyrdomPlace || ""
      ].filter(Boolean);
      ctx.fillStyle = pal.accent;
      ctx.font = `600 ${useTwoCols ? 19 : 22}px "IBM Plex Sans Arabic", sans-serif`;
      ctx.fillText(subParts.join("  •  "), textRight, cardY + rowH * 0.78, textMaxW);
    });

    if (hiddenCount > 0) {
      ctx.textAlign = "center";
      ctx.fillStyle = pal.accent;
      ctx.font = '700 24px "IBM Plex Sans Arabic", sans-serif';
      ctx.fillText(
        `و ${formatMartyrsCountAr(hiddenCount)} آخرين موثّقين في الأرشيف الكامل`,
        w / 2,
        footerTop - 22,
        w - 160
      );
    }

    drawCardFooterWithQr(
      ctx,
      w,
      h,
      pal,
      qrUrl || window.location.origin,
      includeQr,
      "امسح لزيارة الأرشيف",
      prayer || "المجد والخلود لشهداء مدينة الرحيبة ومن ارتقى على ثراها"
    );
  }

  async function renderStudioCard() {
    if (!studioContext) return;
    const mySeq = ++studioRenderSeq;
    studioLoadingBadge.classList.add("visible");
    studioStatus.textContent = "";
    studioStatus.className = "studio-status";

    try {
      if (document.fonts && document.fonts.ready) {
        await document.fonts.ready;
      }

      const { w, h } = CARD_DIMENSIONS[studioSize];
      const pal = CARD_THEMES[studioTheme];
      const includeQr = studioIncludeQr.checked;
      const includeExcerpt = studioIncludeExcerpt.checked;

      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      ctx.direction = "rtl";

      if (studioContext.mode === "single") {
        const item = studioContext.item;
        const titleLabel = martyrTitle(item);
        const filePrefix = isFemale(item) ? "شهيدة" : "شهيد";
        const highRes = await fetchFullPhoto(item);
        if (mySeq !== studioRenderSeq) return;
        await renderSingleMartyrCanvas(
          canvas,
          ctx,
          studioSize,
          pal,
          item,
          studioContext.ageText || "",
          highRes,
          includeExcerpt,
          includeQr
        );
        const safeName = String(item.fullName || "martyr").replace(/\s+/g, "-");
        studioLastFilename = `${filePrefix}-${safeName}-${studioSize}.png`;
        studioLastShareCaption = `${titleLabel} ${item.fullName}${item.nickname ? ` (${item.nickname})` : ""}\nتاريخ الاستشهاد: ${item.martyrdomDate || "-"}\nأرشيف شهداء مدينة الرحيبة:\n${buildDirectUrl(item.id)}`;
      } else {
        await renderCollectionCanvas(canvas, ctx, studioSize, pal, studioContext, includeQr);
        if (mySeq !== studioRenderSeq) return;
        studioLastFilename = `${studioContext.fileSlug || "ruhaybah-archive"}-${studioSize}.png`;
        studioLastShareCaption = `${studioContext.title}\n${studioContext.subtitle}\nأرشيف شهداء مدينة الرحيبة:\n${window.location.origin}`;
      }

      if (mySeq !== studioRenderSeq) return;
      studioLastCanvas = canvas;
      studioPreviewImg.src = canvas.toDataURL("image/png");
    } catch {
      if (mySeq === studioRenderSeq) {
        studioStatus.textContent = "تعذّر إنشاء البطاقة، يرجى المحاولة مجدداً.";
        studioStatus.className = "studio-status error";
      }
    } finally {
      if (mySeq === studioRenderSeq) {
        studioLoadingBadge.classList.remove("visible");
      }
    }
  }

  function openCardStudio(contextObj) {
    studioContext = contextObj;
    studioStatus.textContent = "";
    studioStatus.className = "studio-status";

    if (contextObj.mode === "single") {
      cardStudioTitle.textContent = `بطاقة ${martyrTitle(contextObj.item)} ${contextObj.item.fullName || ""}`;
      const hasStoryText = Boolean(contextObj.item.story && contextObj.item.story.trim());
      studioExcerptLabel.style.display = hasStoryText ? "flex" : "none";
    } else {
      cardStudioTitle.textContent = contextObj.modalTitle || "بطاقة توثيق جماعية";
      studioExcerptLabel.style.display = "none";
    }

    cardStudioModal.classList.add("active");
    updateBodyScrollLock();
    renderStudioCard();
  }

  function closeCardStudio() {
    cardStudioModal.classList.remove("active");
    studioContext = null;
    updateBodyScrollLock();
  }

  closeCardStudioBtn.addEventListener("click", closeCardStudio);
  cardStudioModal.addEventListener("click", (e) => {
    if (e.target === cardStudioModal) closeCardStudio();
  });

  studioSizeBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      studioSizeBtns.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      studioSize = btn.dataset.cardSize;
      renderStudioCard();
    });
  });

  studioThemeBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      studioThemeBtns.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      studioTheme = btn.dataset.cardTheme;
      renderStudioCard();
    });
  });

  studioIncludeExcerpt.addEventListener("change", renderStudioCard);
  studioIncludeQr.addEventListener("change", renderStudioCard);

  studioDownloadBtn.addEventListener("click", () => {
    if (!studioLastCanvas) return;
    const link = document.createElement("a");
    link.download = studioLastFilename;
    link.href = studioLastCanvas.toDataURL("image/png");
    link.click();
    studioStatus.textContent = "تم تحميل البطاقة بدقة عالية بنجاح.";
    studioStatus.className = "studio-status";
  });

  studioShareBtn.addEventListener("click", async () => {
    if (!studioLastCanvas) return;
    studioStatus.textContent = "";
    studioStatus.className = "studio-status";

    try {
      const blob = await new Promise((resolve) => studioLastCanvas.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("blob_failed");
      const file = new File([blob], studioLastFilename, { type: "image/png" });

      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: "أرشيف شهداء مدينة الرحيبة",
          text: studioLastShareCaption
        });
        studioStatus.textContent = "تمت مشاركة البطاقة بنجاح.";
        return;
      }

      const link = document.createElement("a");
      link.download = studioLastFilename;
      link.href = URL.createObjectURL(blob);
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 5000);
      studioStatus.textContent = "تم حفظ الصورة تلقائياً — متصفح هذا الجهاز لا يدعم المشاركة المباشرة للملفات، يمكنك إرفاقها الآن في واتساب أو فيسبوك.";
    } catch (err) {
      if (err && err.name === "AbortError") return;
      studioStatus.textContent = "تعذّرت المشاركة المباشرة، يمكنك استخدام زر «تحميل الصورة (PNG)».";
      studioStatus.className = "studio-status error";
    }
  });

  otdGenerateCardBtn.addEventListener("click", () => {
    const matches = getCurrentOtdMatches();
    if (!matches.length) return;
    const todayLabel = getTodayArabicLabel();
    openCardStudio({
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

  groupCardBtn.addEventListener("click", () => {
    const { selectedYear, selectedBattle } = getFilterState();
    const filtered = getCurrentFilteredMartyrs();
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

    openCardStudio({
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

  return {
    openCardStudio,
    closeCardStudio,
    openBookletModal: printApi.openBookletModal,
    closeBookletModal: printApi.closeBookletModal,
    printSingleMartyrA4: printApi.printSingleMartyrA4
  };
}
