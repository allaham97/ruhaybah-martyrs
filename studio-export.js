/* === استوديو بطاقات التوثيق والمشاركة، مولّد QR، ورقة التوثيق A4، وتصدير كتيّب PDF === */

export function initStudioAndExport({
  escapeHtml,
  extractYear,
  calculateAgeAtMartyrdom,
  formatMartyrsCountAr,
  buildDirectUrl,
  fetchFullPhoto,
  fetchMartyrTributes,
  getTodayArabicLabel,
  getCurrentOtdMatches,
  getCurrentFilteredMartyrs,
  getFilterState,
  updateBodyScrollLock
}) {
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

  const exportBookletBtn = document.getElementById("exportBookletBtn");
  const bookletModal = document.getElementById("bookletModal");
  const closeBookletModalBtn = document.getElementById("closeBookletModalBtn");
  const cancelBookletBtn = document.getElementById("cancelBookletBtn");
  const bookletSummaryPill = document.getElementById("bookletSummaryPill");
  const bookletTitleInput = document.getElementById("bookletTitleInput");
  const bookletModeBtns = document.querySelectorAll("[data-booklet-mode]");
  const bookletIncludePhotos = document.getElementById("bookletIncludePhotos");
  const bookletIncludeCover = document.getElementById("bookletIncludeCover");
  const bookletStatus = document.getElementById("bookletStatus");
  const confirmBookletPrintBtn = document.getElementById("confirmBookletPrintBtn");
  const printSheetRoot = document.getElementById("printSheetRoot");

  function isFemale(item) {
    return Boolean(item && item.gender === "female");
  }

  function martyrTitle(item) {
    return isFemale(item) ? "الشهيدة" : "الشهيد";
  }

  function drawStar(ctx, cx, cy, spikes, outerR, innerR, color) {
    let rot = (Math.PI / 2) * 3;
    const step = Math.PI / spikes;
    ctx.beginPath();
    ctx.moveTo(cx, cy - outerR);
    for (let i = 0; i < spikes; i++) {
      ctx.lineTo(cx + Math.cos(rot) * outerR, cy + Math.sin(rot) * outerR);
      rot += step;
      ctx.lineTo(cx + Math.cos(rot) * innerR, cy + Math.sin(rot) * innerR);
      rot += step;
    }
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }

  function drawSyrianFlag(ctx, x, y, w, h) {
    ctx.save();
    ctx.fillStyle = "#007a3d";
    ctx.fillRect(x, y, w, h / 3);
    ctx.fillStyle = "#f5f7f5";
    ctx.fillRect(x, y + h / 3, w, h / 3);
    ctx.fillStyle = "#141414";
    ctx.fillRect(x, y + (2 * h) / 3, w, h / 3);

    const cy = y + h / 2;
    const outerR = h * 0.115;
    const innerR = h * 0.048;
    drawStar(ctx, x + w * 0.25, cy, 5, outerR, innerR, "#c9302c");
    drawStar(ctx, x + w * 0.5, cy, 5, outerR, innerR, "#c9302c");
    drawStar(ctx, x + w * 0.75, cy, 5, outerR, innerR, "#c9302c");
    ctx.restore();
  }

  function drawRoundedRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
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

  /* === محرّك توليد رمز QR ذاتي (ISO/IEC 18004 - مستوى تصحيح M - بدون أي مكتبات خارجية) === */
  const QR_GF_EXP = new Uint8Array(512);
  const QR_GF_LOG = new Uint8Array(256);
  (() => {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      QR_GF_EXP[i] = x;
      QR_GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) QR_GF_EXP[i] = QR_GF_EXP[i - 255];
  })();

  function qrGfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return QR_GF_EXP[QR_GF_LOG[a] + QR_GF_LOG[b]];
  }

  function qrRsEncode(data, ecLen) {
    let poly = [1];
    for (let i = 0; i < ecLen; i++) {
      const nxt = new Array(poly.length + 1).fill(0);
      const root = QR_GF_EXP[i];
      for (let j = 0; j < poly.length; j++) {
        nxt[j] ^= poly[j];
        nxt[j + 1] ^= qrGfMul(poly[j], root);
      }
      poly = nxt;
    }
    const rem = new Array(ecLen).fill(0);
    for (let i = 0; i < data.length; i++) {
      const factor = data[i] ^ rem[0];
      rem.shift();
      rem.push(0);
      if (factor !== 0) {
        for (let j = 0; j < ecLen; j++) {
          rem[j] ^= qrGfMul(poly[j + 1], factor);
        }
      }
    }
    return rem;
  }

  const QR_M_SPECS = [
    [1, 16, 10, [[1, 16]], []],
    [2, 28, 16, [[1, 28]], [6, 18]],
    [3, 44, 26, [[1, 44]], [6, 22]],
    [4, 64, 18, [[2, 32]], [6, 26]],
    [5, 86, 24, [[2, 43]], [6, 30]],
    [6, 108, 16, [[4, 27]], [6, 34]],
    [7, 124, 18, [[4, 31]], [6, 22, 38]],
    [8, 154, 22, [[2, 38], [2, 39]], [6, 24, 42]],
    [9, 182, 22, [[3, 36], [2, 37]], [6, 26, 46]],
    [10, 216, 26, [[4, 43], [1, 44]], [6, 28, 50]]
  ];

  function qrFormatBits(ecBits, mask) {
    const data = (ecBits << 3) | mask;
    let rem = data;
    for (let i = 0; i < 10; i++) {
      rem = (rem << 1) ^ (((rem >> 9) & 1) * 0x537);
    }
    return (((data << 10) | rem) ^ 0x5412);
  }

  function qrVersionBits(ver) {
    let rem = ver;
    for (let i = 0; i < 12; i++) {
      rem = (rem << 1) ^ (((rem >> 11) & 1) * 0x1f25);
    }
    return (ver << 12) | rem;
  }

  function buildQrMatrix(text) {
    let raw = Array.from(new TextEncoder().encode(String(text || "")));
    let spec = null;
    for (const s of QR_M_SPECS) {
      const [ver, totalDataCw] = s;
      const lenBits = ver <= 9 ? 8 : 16;
      const maxBytes = Math.floor((totalDataCw * 8 - 4 - lenBits) / 8);
      if (raw.length <= maxBytes) {
        spec = s;
        break;
      }
    }
    if (!spec) {
      raw = raw.slice(0, 210);
      spec = QR_M_SPECS[QR_M_SPECS.length - 1];
    }

    const [ver, totalDataCw, ecLen, blocks, aligns] = spec;
    const size = ver * 4 + 17;
    const lenBits = ver <= 9 ? 8 : 16;

    const bits = [];
    const pushBits = (val, n) => {
      for (let i = n - 1; i >= 0; i--) bits.push((val >> i) & 1);
    };

    pushBits(0b0100, 4);
    pushBits(raw.length, lenBits);
    for (const b of raw) pushBits(b, 8);

    const capBits = totalDataCw * 8;
    pushBits(0, Math.min(4, capBits - bits.length));
    while (bits.length % 8 !== 0) bits.push(0);

    const dataCw = [];
    for (let i = 0; i < bits.length; i += 8) {
      let v = 0;
      for (let j = 0; j < 8; j++) v = (v << 1) | bits[i + j];
      dataCw.push(v);
    }

    const pad = [0xec, 0x11];
    let pi = 0;
    while (dataCw.length < totalDataCw) dataCw.push(pad[(pi++) & 1]);

    const dataBlocks = [];
    const ecBlocks = [];
    let idx = 0;
    for (const [count, dcw] of blocks) {
      for (let k = 0; k < count; k++) {
        const blk = dataCw.slice(idx, idx + dcw);
        idx += dcw;
        dataBlocks.push(blk);
        ecBlocks.push(qrRsEncode(blk, ecLen));
      }
    }

    const finalCw = [];
    const maxDcw = Math.max(...dataBlocks.map((b) => b.length));
    for (let i = 0; i < maxDcw; i++) {
      for (const b of dataBlocks) if (i < b.length) finalCw.push(b[i]);
    }
    for (let i = 0; i < ecLen; i++) {
      for (const b of ecBlocks) finalCw.push(b[i]);
    }

    const mat = Array.from({ length: size }, () => new Uint8Array(size));
    const isFunc = Array.from({ length: size }, () => new Uint8Array(size));

    const setFunc = (r, c, val) => {
      mat[r][c] = val ? 1 : 0;
      isFunc[r][c] = 1;
    };

    for (const [fr, fc] of [[0, 0], [0, size - 7], [size - 7, 0]]) {
      for (let dr = -1; dr <= 7; dr++) {
        for (let dc = -1; dc <= 7; dc++) {
          const r = fr + dr;
          const c = fc + dc;
          if (r >= 0 && r < size && c >= 0 && c < size) {
            let val = false;
            if (dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6) {
              if (dr === 0 || dr === 6 || dc === 0 || dc === 6) val = true;
              else if (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4) val = true;
            }
            setFunc(r, c, val);
          }
        }
      }
    }

    for (const ar of aligns) {
      for (const ac of aligns) {
        if (isFunc[ar][ac]) continue;
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            setFunc(ar + dr, ac + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
          }
        }
      }
    }

    for (let i = 8; i < size - 8; i++) {
      if (!isFunc[6][i]) setFunc(6, i, i % 2 === 0);
      if (!isFunc[i][6]) setFunc(i, 6, i % 2 === 0);
    }

    setFunc(4 * ver + 9, 8, true);

    for (let i = 0; i < 9; i++) {
      if (i !== 6) {
        isFunc[8][i] = 1;
        isFunc[i][8] = 1;
      }
    }
    for (let i = 0; i < 8; i++) isFunc[8][size - 1 - i] = 1;
    for (let i = 0; i < 7; i++) isFunc[size - 1 - i][8] = 1;

    if (ver >= 7) {
      const vbits = qrVersionBits(ver);
      for (let i = 0; i < 18; i++) {
        const bit = (vbits >> i) & 1;
        const a = size - 11 + (i % 3);
        const b = Math.floor(i / 3);
        setFunc(a, b, bit);
        setFunc(b, a, bit);
      }
    }

    const allBits = [];
    for (const cw of finalCw) {
      for (let i = 7; i >= 0; i--) allBits.push((cw >> i) & 1);
    }

    let bi = 0;
    let up = true;
    let col = size - 1;
    while (col > 0) {
      if (col === 6) col -= 1;
      for (let k = 0; k < size; k++) {
        const row = up ? size - 1 - k : k;
        for (let dc = 0; dc >= -1; dc--) {
          const c = col + dc;
          if (!isFunc[row][c]) {
            mat[row][c] = bi < allBits.length ? allBits[bi++] : 0;
          }
        }
      }
      up = !up;
      col -= 2;
    }

    const maskCond = (m, r, c) => {
      if (m === 0) return (r + c) % 2 === 0;
      if (m === 1) return r % 2 === 0;
      if (m === 2) return c % 3 === 0;
      if (m === 3) return (r + c) % 3 === 0;
      if (m === 4) return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      if (m === 5) return ((r * c) % 2) + ((r * c) % 3) === 0;
      if (m === 6) return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    };

    const drawFormat = (grid, mask) => {
      const fbits = qrFormatBits(0, mask);
      for (let i = 0; i < 6; i++) grid[i][8] = (fbits >> i) & 1;
      grid[7][8] = (fbits >> 6) & 1;
      grid[8][8] = (fbits >> 7) & 1;
      grid[8][7] = (fbits >> 8) & 1;
      for (let i = 9; i < 15; i++) grid[8][14 - i] = (fbits >> i) & 1;
      for (let i = 0; i < 8; i++) grid[8][size - 1 - i] = (fbits >> i) & 1;
      for (let i = 8; i < 15; i++) grid[size - 15 + i][8] = (fbits >> i) & 1;
    };

    const calcPenalty = (grid) => {
      let score = 0;
      for (let r = 0; r < size; r++) {
        let run = 1;
        for (let c = 1; c < size; c++) {
          if (grid[r][c] === grid[r][c - 1]) {
            run++;
            if (run === 5) score += 3;
            else if (run > 5) score += 1;
          } else run = 1;
        }
      }
      for (let c = 0; c < size; c++) {
        let run = 1;
        for (let r = 1; r < size; r++) {
          if (grid[r][c] === grid[r - 1][c]) {
            run++;
            if (run === 5) score += 3;
            else if (run > 5) score += 1;
          } else run = 1;
        }
      }
      for (let r = 0; r < size - 1; r++) {
        for (let c = 0; c < size - 1; c++) {
          const v = grid[r][c];
          if (v === grid[r][c + 1] && v === grid[r + 1][c] && v === grid[r + 1][c + 1]) {
            score += 3;
          }
        }
      }
      return score;
    };

    let bestGrid = null;
    let bestPen = Infinity;
    for (let m = 0; m < 8; m++) {
      const cand = mat.map((row) => Uint8Array.from(row));
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          if (!isFunc[r][c] && maskCond(m, r, c)) cand[r][c] ^= 1;
        }
      }
      drawFormat(cand, m);
      const pen = calcPenalty(cand);
      if (pen < bestPen) {
        bestPen = pen;
        bestGrid = cand;
      }
    }
    return bestGrid;
  }

  function drawQrOnCanvas(ctx, text, x, y, boxSize, fgColor = "#0c120f", bgColor = "#ffffff") {
    const grid = buildQrMatrix(text);
    const n = grid.length;
    const quiet = 2;
    const totalModules = n + quiet * 2;
    const cell = boxSize / totalModules;

    ctx.save();
    drawRoundedRectPath(ctx, x, y, boxSize, boxSize, 14);
    ctx.fillStyle = bgColor;
    ctx.fill();
    ctx.strokeStyle = "rgba(200, 157, 66, 0.7)";
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = fgColor;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (grid[r][c]) {
          const rx = Math.floor(x + (c + quiet) * cell);
          const ry = Math.floor(y + (r + quiet) * cell);
          const rw = Math.ceil(x + (c + quiet + 1) * cell) - rx;
          const rh = Math.ceil(y + (r + quiet + 1) * cell) - ry;
          ctx.fillRect(rx, ry, rw, rh);
        }
      }
    }
    ctx.restore();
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

  /* === ورقة التوثيق A4 وتصدير كتيّبات PDF === */
  const PRINT_FLAG_SVG = `
    <svg viewBox="0 0 90 60" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect width="90" height="20" y="0" fill="#007a3d" />
      <rect width="90" height="20" y="20" fill="#f5f7f5" />
      <rect width="90" height="20" y="40" fill="#141414" />
      <g fill="#c9302c">
        <polygon points="22,23.5 23.53,27.9 28.18,27.99 24.47,30.8 25.82,35.26 22,32.6 18.18,35.26 19.53,30.8 15.82,27.99 20.47,27.9" />
        <polygon points="45,23.5 46.53,27.9 51.18,27.99 47.47,30.8 48.82,35.26 45,32.6 41.18,35.26 42.53,30.8 38.82,27.99 43.47,27.9" />
        <polygon points="68,23.5 69.53,27.9 74.18,27.99 70.47,30.8 71.82,35.26 68,32.6 64.18,35.26 65.53,30.8 61.82,27.99 66.47,27.9" />
      </g>
    </svg>
  `;

  function buildQrDataUrl(text, size = 240) {
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const cx = c.getContext("2d");
    drawQrOnCanvas(cx, text, 0, 0, size, "#142019", "#ffffff");
    return c.toDataURL("image/png");
  }

  function formatExportDateAr() {
    const now = new Date();
    const dd = String(now.getDate()).padStart(2, "0");
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const yyyy = now.getFullYear();
    return `${yyyy}-${mm}-${dd}`;
  }

  function waitForPrintImages(rootEl, timeoutMs = 3500) {
    const imgs = Array.from(rootEl.querySelectorAll("img"));
    if (imgs.length === 0) return Promise.resolve();
    const loaders = imgs.map((img) => {
      if (img.complete) return Promise.resolve();
      return new Promise((resolve) => {
        img.addEventListener("load", resolve, { once: true });
        img.addEventListener("error", resolve, { once: true });
      });
    });
    return Promise.race([
      Promise.all(loaders),
      new Promise((resolve) => setTimeout(resolve, timeoutMs))
    ]);
  }

  async function triggerPrintDocument(markupHtml, suggestedPdfTitle) {
    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready;
    }

    printSheetRoot.innerHTML = markupHtml;
    printSheetRoot.setAttribute("aria-hidden", "false");
    await waitForPrintImages(printSheetRoot, 3500);

    const originalTitle = document.title;
    const safeTitle = String(suggestedPdfTitle || originalTitle)
      .replace(/[\\/:*?"<>|]/g, "-")
      .trim();
    if (safeTitle) document.title = safeTitle;

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      document.title = originalTitle;
      printSheetRoot.innerHTML = "";
      printSheetRoot.setAttribute("aria-hidden", "true");
      window.removeEventListener("afterprint", cleanup);
    };

    window.addEventListener("afterprint", cleanup, { once: true });
    await new Promise((r) => setTimeout(r, 120));
    window.print();
    setTimeout(cleanup, 60000);
  }

  async function printSingleMartyrA4(item, ageText) {
    const [highRes, tributes] = await Promise.all([
      fetchFullPhoto(item),
      fetchMartyrTributes(item.id)
    ]);
    const directUrl = buildDirectUrl(item.id);
    const qrDataUrl = buildQrDataUrl(directUrl, 240);
    const isGuest = item.category === "guest";
    const female = isFemale(item);
    const titleLabel = martyrTitle(item);
    const exportDate = formatExportDateAr();

    const photoInner = highRes
      ? `<img src="${escapeHtml(highRes)}" alt="${escapeHtml(item.fullName)}" />`
      : `<div class="print-photo-fallback">${PRINT_FLAG_SVG}</div>`;

    const categoryLabel = isGuest
      ? `${female ? "ارتقت" : "ارتقى"} على ثرى الرحيبة${item.originTown ? ` — من أبناء ${item.originTown}` : ""}`
      : "من أبناء مدينة الرحيبة";

    const storyHtml = item.story && item.story.trim()
      ? `
        <div class="print-story-section">
          <div class="print-section-heading">السيرة والمواقف البطولية</div>
          <div class="print-story-text">${escapeHtml(item.story.trim())}</div>
        </div>
      `
      : "";

    const prayerText = female
      ? "نسأل الله أن يتقبلها في عليين وأن يرحمها رحمة واسعة"
      : "نسأل الله أن يتقبله في عليين وأن يرحمه رحمة واسعة";

    const markup = `
      <section class="print-a4-doc" dir="rtl">
        <div class="print-flag-strip">
          <span class="pg"></span>
          <span class="pw"></span>
          <span class="pb"></span>
        </div>

        <div class="print-doc-header">
          <div class="print-doc-brand">
            <div class="print-flag-box">${PRINT_FLAG_SVG}</div>
            <div>
              <div class="print-doc-title">أرشيف شهداء مدينة الرحيبة</div>
              <div class="print-doc-subtitle">ورقة توثيق رسمية لحفظ سيرة ${female ? "شهيدة" : "شهيد"} — توثيق مجتمعي</div>
            </div>
          </div>
          <div class="print-header-qr">
            <img src="${qrDataUrl}" alt="رمز QR لصفحة ${titleLabel}" />
            <span>امسح للسجل الرقمي</span>
          </div>
        </div>

        <div class="print-hero-row">
          <div class="print-photo-frame">${photoInner}</div>
          <div class="print-hero-info">
            <div class="print-martyr-name">${titleLabel} ${escapeHtml(item.fullName || "")}</div>
            ${item.nickname ? `<div class="print-martyr-nick">«${escapeHtml(item.nickname)}»</div>` : ""}
            <div class="print-badges-line">
              <span class="print-pill${isGuest ? " guest" : ""}">${escapeHtml(categoryLabel)}</span>
              <span class="print-pill">${escapeHtml(item.verificationSource || "توثيق مجتمعي")}</span>
            </div>
            <table class="print-meta-table">
              <tbody>
                <tr>
                  <td class="lbl">تاريخ الميلاد</td>
                  <td class="val">${escapeHtml(item.birthDate || "-")}</td>
                  <td class="lbl">العمر عند الاستشهاد</td>
                  <td class="val">${escapeHtml(ageText || "-")}</td>
                </tr>
                <tr>
                  <td class="lbl">تاريخ الاستشهاد</td>
                  <td class="val">${escapeHtml(item.martyrdomDate || "-")}</td>
                  <td class="lbl">مكان الاستشهاد</td>
                  <td class="val">${escapeHtml(item.martyrdomPlace || "-")}</td>
                </tr>
                <tr>
                  <td class="lbl">المعركة / الجبهة</td>
                  <td class="val">${escapeHtml(item.battle || "-")}</td>
                  <td class="lbl">سبب الاستشهاد</td>
                  <td class="val">${escapeHtml(item.cause || "-")}</td>
                </tr>
                <tr>
                  <td class="lbl">البلدة الأصلية</td>
                  <td class="val">${escapeHtml(isGuest ? (item.originTown || "-") : "مدينة الرحيبة")}</td>
                  <td class="lbl">مصدر التوثيق</td>
                  <td class="val">${escapeHtml(item.verificationSource || "توثيق مجتمعي")}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        ${storyHtml}

        ${tributes && tributes.length ? `
          <div class="print-tributes-section">
            <div class="print-section-heading">من كلمات وذكريات الرفاق والأهل (${tributes.length})</div>
            ${tributes.slice(0, 6).map((t) => `
              <div class="print-tribute-item">
                <div class="print-tribute-msg">«${escapeHtml(t.message || "")}»</div>
                <div class="print-tribute-author">— ${escapeHtml(t.authorName || "")}${t.authorRelation ? ` (${escapeHtml(t.authorRelation)})` : ""}</div>
              </div>
            `).join("")}
          </div>
        ` : ""}

        <div class="print-doc-footer">
          <div class="print-prayer">${prayerText}</div>
          <div>تاريخ التصدير: ${escapeHtml(exportDate)} • ruhaybah-martyrs.pages.dev</div>
        </div>
      </section>
    `;

    await triggerPrintDocument(markup, `وثيقة-${titleLabel}-${item.fullName || "الرحيبة"}`);
  }

  let bookletMode = "detailed";

  function buildDefaultBookletMeta() {
    const { selectedYear, selectedBattle, searchQuery, selectedCategory, needsCompletionOnly } = getFilterState();
    const qRaw = String(searchQuery || "").trim();

    const parts = [];
    let title = "سجل شهداء مدينة الرحيبة ومن ارتقى على ثراها";

    if (selectedBattle && selectedYear) {
      title = `كتيّب شهداء ${selectedBattle} — سنة ${selectedYear}`;
      parts.push(`المعركة: ${selectedBattle}`, `السنة: ${selectedYear}`);
    } else if (selectedBattle) {
      title = `كتيّب شهداء ${selectedBattle}`;
      parts.push(`المعركة / الجبهة: ${selectedBattle}`);
    } else if (selectedYear) {
      title = `كتيّب شهداء سنة ${selectedYear}`;
      parts.push(`سنة الاستشهاد: ${selectedYear}`);
    } else if (selectedCategory === "native") {
      title = "كتيّب شهداء أبناء مدينة الرحيبة";
    } else if (selectedCategory === "guest") {
      title = "كتيّب الشهداء الذين ارتقوا على ثرى الرحيبة";
    }

    if (selectedCategory === "native") parts.push("التصنيف: أبناء مدينة الرحيبة");
    else if (selectedCategory === "guest") parts.push("التصنيف: شهداء ارتقوا على ثرى الرحيبة");
    if (needsCompletionOnly) parts.push("تصفية: سجلات بحاجة لاستكمال صورة أو سيرة");
    if (qRaw) parts.push(`البحث: «${qRaw}»`);

    return {
      title,
      filterNote: parts.length
        ? `نطاق الكتيّب: ${parts.join(" • ")}`
        : "إصدار توثيقي شامل لجميع السجلات المعتمدة في أرشيف شهداء مدينة الرحيبة."
    };
  }

  function openBookletModal() {
    const filtered = getCurrentFilteredMartyrs();
    if (!filtered.length) return;
    const meta = buildDefaultBookletMeta();
    bookletTitleInput.value = meta.title;
    bookletSummaryPill.textContent = `سيتم تجهيز كتيّب PDF يضم ${formatMartyrsCountAr(filtered.length)} وفق التصفية الحالية.`;
    bookletStatus.textContent = "";
    bookletStatus.className = "feedback";
    bookletModal.classList.add("active");
    updateBodyScrollLock();
  }

  function closeBookletModal() {
    bookletModal.classList.remove("active");
    updateBodyScrollLock();
  }

  exportBookletBtn.addEventListener("click", openBookletModal);
  closeBookletModalBtn.addEventListener("click", closeBookletModal);
  cancelBookletBtn.addEventListener("click", closeBookletModal);
  bookletModal.addEventListener("click", (e) => {
    if (e.target === bookletModal) closeBookletModal();
  });

  bookletModeBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      bookletModeBtns.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      bookletMode = btn.dataset.bookletMode;
    });
  });

  async function printFilteredBookletPdf() {
    const list = getCurrentFilteredMartyrs().slice();
    if (!list.length) return;

    const meta = buildDefaultBookletMeta();
    const customTitle = bookletTitleInput.value.trim() || meta.title;
    const includePhotos = bookletIncludePhotos.checked;
    const includeCover = bookletIncludeCover.checked;
    const exportDate = formatExportDateAr();

    const years = [];
    const battlesSet = new Set();
    list.forEach((m) => {
      const y = extractYear(m.martyrdomDate);
      if (y) years.push(Number(y));
      if (m.battle && m.battle.trim()) battlesSet.add(m.battle.trim());
    });
    const rangeText = years.length
      ? (Math.min(...years) === Math.max(...years)
          ? `${Math.min(...years)}`
          : `${Math.min(...years)} – ${Math.max(...years)}`)
      : "-";

    const qrDataUrl = includeCover ? buildQrDataUrl(window.location.origin, 240) : "";

    const coverHtml = includeCover
      ? `
        <section class="print-cover-page" dir="rtl">
          <div style="width:100%;">
            <div class="print-flag-strip">
              <span class="pg"></span>
              <span class="pw"></span>
              <span class="pb"></span>
            </div>
            <div class="print-cover-flag">${PRINT_FLAG_SVG}</div>
            <div class="print-cover-kicker">وثيقة أرشيفية — نسخة للطباعة والحفظ</div>
            <div class="print-cover-main">أرشيف شهداء مدينة الرحيبة</div>
            <div class="print-cover-sub">${escapeHtml(customTitle)}</div>
            <div class="print-cover-filter-note">${escapeHtml(meta.filterNote)}</div>
          </div>

          <div class="print-cover-stats">
            <div class="print-cover-stat">
              <strong>${list.length}</strong>
              <span>إجمالي السجلات في الكتيّب</span>
            </div>
            <div class="print-cover-stat">
              <strong>${escapeHtml(rangeText)}</strong>
              <span>المدى الزمني للاستشهاد</span>
            </div>
            <div class="print-cover-stat">
              <strong>${battlesSet.size}</strong>
              <span>معارك وجبهات موثّقة</span>
            </div>
          </div>

          <div class="print-cover-bottom">
            <div class="print-cover-qr">
              <img src="${qrDataUrl}" alt="رمز QR لأرشيف شهداء مدينة الرحيبة" />
            </div>
            <div class="print-prayer">المجد والخلود لشهداء مدينة الرحيبة ومن ارتقى على ثراها</div>
            <div style="font-size:9pt; color:#53635a;">تاريخ إصدار الكتيّب: ${escapeHtml(exportDate)} • ruhaybah-martyrs.pages.dev</div>
          </div>
        </section>
      `
      : "";

    let bodyHtml = "";
    if (bookletMode === "compact") {
      const rowsHtml = list
        .map((item, idx) => {
          const thumbSrc = item.thumbUrl || item.photoUrl || item.thumb || item.photo || "";
          const photoCell = includePhotos
            ? `<td style="width:44px; text-align:center;">${
                thumbSrc
                  ? `<img class="print-table-thumb" src="${escapeHtml(thumbSrc)}" alt="" />`
                  : `<span style="color:#8b9990; font-size:8pt;">—</span>`
              }</td>`
            : "";
          const isGuest = item.category === "guest";
          const catText = isGuest
            ? `على ثرى الرحيبة${item.originTown ? ` (${item.originTown})` : ""}`
            : "أبناء الرحيبة";
          const placeBattle = [item.martyrdomPlace || "", item.battle ? `معركة: ${item.battle}` : ""]
            .filter(Boolean)
            .join(" — ");

          return `
            <tr>
              <td style="width:32px; text-align:center; font-weight:700; color:#8c651c;">${idx + 1}</td>
              ${photoCell}
              <td>
                <strong>${escapeHtml(item.fullName || "")}</strong>
                ${item.nickname ? `<div style="font-size:8.2pt; color:#8c651c;">${escapeHtml(item.nickname)}</div>` : ""}
              </td>
              <td style="white-space:nowrap;">${escapeHtml(item.martyrdomDate || "-")}</td>
              <td>${escapeHtml(placeBattle || "-")}</td>
              <td>
                <div>${escapeHtml(catText)}</div>
                <div style="font-size:7.8pt; color:#5f6f65;">${escapeHtml(item.verificationSource || "توثيق مجتمعي")}</div>
              </td>
            </tr>
          `;
        })
        .join("");

      bodyHtml = `
        <table class="print-index-table">
          <thead>
            <tr>
              <th style="text-align:center;">#</th>
              ${includePhotos ? '<th style="text-align:center;">صورة</th>' : ""}
              <th>اسم الشهيد / الشهيدة واللقب</th>
              <th>تاريخ الاستشهاد</th>
              <th>المكان والمعركة</th>
              <th>التصنيف / المصدر</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      `;
    } else {
      bodyHtml = list
        .map((item, idx) => {
          const thumbSrc = item.thumbUrl || item.photoUrl || item.thumb || item.photo || "";
          const isGuest = item.category === "guest";
          const female = isFemale(item);
          const ageText = calculateAgeAtMartyrdom(item.birthDate, item.martyrdomDate);
          const catText = isGuest
            ? `${female ? "ارتقت" : "ارتقى"} على ثرى الرحيبة${item.originTown ? ` — من أبناء ${item.originTown}` : ""}`
            : "من أبناء مدينة الرحيبة";

          const thumbHtml = includePhotos
            ? `
              <div class="print-entry-thumb">
                ${thumbSrc ? `<img src="${escapeHtml(thumbSrc)}" alt="${escapeHtml(item.fullName)}" />` : PRINT_FLAG_SVG}
              </div>
            `
            : "";

          return `
            <article class="print-booklet-entry">
              <div class="print-entry-top">
                ${thumbHtml}
                <div class="print-entry-body">
                  <div class="print-entry-head">
                    <div class="print-entry-name">${martyrTitle(item)} ${escapeHtml(item.fullName || "")}${item.nickname ? ` <span style="color:#8c651c; font-size:11pt;">(${escapeHtml(item.nickname)})</span>` : ""}</div>
                    <span class="print-entry-num">#${idx + 1}</span>
                  </div>
                  <div class="print-entry-meta">
                    <div><span>التصنيف:</span> ${escapeHtml(catText)}</div>
                    <div><span>تاريخ الاستشهاد:</span> ${escapeHtml(item.martyrdomDate || "-")}${ageText ? ` (${escapeHtml(ageText)})` : ""}</div>
                    <div><span>مكان الاستشهاد:</span> ${escapeHtml(item.martyrdomPlace || "-")}</div>
                    <div><span>المعركة / الجبهة:</span> ${escapeHtml(item.battle || "-")}</div>
                    <div><span>سبب الاستشهاد:</span> ${escapeHtml(item.cause || "-")}</div>
                    <div><span>مصدر التوثيق:</span> ${escapeHtml(item.verificationSource || "توثيق مجتمعي")}</div>
                  </div>
                </div>
              </div>
              ${item.story && item.story.trim() ? `<div class="print-entry-story">${escapeHtml(item.story.trim())}</div>` : ""}
            </article>
          `;
        })
        .join("");
    }

    const bookletMarkup = `
      <div class="print-booklet" dir="rtl">
        ${coverHtml}
        <section>
          <div class="print-booklet-header-bar">
            <h2>${escapeHtml(customTitle)}</h2>
            <span>${escapeHtml(formatMartyrsCountAr(list.length))} • ${escapeHtml(exportDate)}</span>
          </div>
          ${bodyHtml}
          <div class="print-booklet-colophon">
            أرشيف شهداء مدينة الرحيبة — مشروع توثيقي مجتمعي غير ربحي • ruhaybah-martyrs.pages.dev • للتصحيح أو الإضافة عبر واتساب: <span dir="ltr">+963 933 116 322</span>
          </div>
        </section>
      </div>
    `;

    await triggerPrintDocument(bookletMarkup, customTitle);
  }

  confirmBookletPrintBtn.addEventListener("click", async () => {
    confirmBookletPrintBtn.disabled = true;
    confirmBookletPrintBtn.textContent = "جاري تجهيز الكتيّب...";
    bookletStatus.textContent = "";
    bookletStatus.className = "feedback";
    try {
      closeBookletModal();
      await printFilteredBookletPdf();
    } catch {
      bookletStatus.textContent = "تعذّر فتح نافذة الطباعة على هذا المتصفح.";
      bookletStatus.className = "feedback error";
    } finally {
      confirmBookletPrintBtn.disabled = false;
      confirmBookletPrintBtn.textContent = "طباعة / حفظ كتيّب PDF";
    }
  });

  return {
    openCardStudio,
    closeCardStudio,
    openBookletModal,
    closeBookletModal,
    printSingleMartyrA4
  };
}
