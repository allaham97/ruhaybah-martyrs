/* === محرك QR ذاتي + استوديو بطاقة إحصائيات الأرشيف (إنفوغرافيك) === */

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
      for (let j = 0; j < ecLen; j++) rem[j] ^= qrGfMul(poly[j + 1], factor);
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
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ (((rem >> 9) & 1) * 0x537);
  return ((data << 10) | rem) ^ 0x5412;
}

function qrVersionBits(ver) {
  let rem = ver;
  for (let i = 0; i < 12; i++) rem = (rem << 1) ^ (((rem >> 11) & 1) * 0x1f25);
  return (ver << 12) | rem;
}

function buildQrMatrix(text) {
  let raw = Array.from(new TextEncoder().encode(String(text || "")));
  let spec = null;
  for (const s of QR_M_SPECS) {
    const [ver, totalDataCw] = s;
    const lenBits = ver <= 9 ? 8 : 16;
    if (raw.length <= Math.floor((totalDataCw * 8 - 4 - lenBits) / 8)) {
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
  pushBits(0, Math.min(4, totalDataCw * 8 - bits.length));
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
        if (!isFunc[row][c]) mat[row][c] = bi < allBits.length ? allBits[bi++] : 0;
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

  const cand = mat.map((row) => Uint8Array.from(row));
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (!isFunc[r][c] && maskCond(0, r, c)) cand[r][c] ^= 1;
    }
  }
  drawFormat(cand, 0);
  return cand;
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

function drawQrOnCanvas(ctx, text, x, y, boxSize, fgColor = "#0c120f", bgColor = "#ffffff") {
  const grid = buildQrMatrix(text);
  const n = grid.length;
  const quiet = 2;
  const cell = boxSize / (n + quiet * 2);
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

export function initStatsInfographic({
  getApprovedList,
  canonicalBattleKey,
  extractYear,
  getDateStamp,
  downloadBlob
}) {
  const openStatsCardBtn = document.getElementById("openStatsCardBtn");
  const statsCardModal = document.getElementById("statsCardModal");
  const closeStatsCardBtn = document.getElementById("closeStatsCardBtn");
  const statsSizeBtns = document.querySelectorAll("[data-stats-size]");
  const statsThemeBtns = document.querySelectorAll("[data-stats-theme]");
  const statsCtaInput = document.getElementById("statsCtaInput");
  const statsIncludeChart = document.getElementById("statsIncludeChart");
  const statsIncludeQr = document.getElementById("statsIncludeQr");
  const statsPreviewImg = document.getElementById("statsPreviewImg");
  const statsShareBtn = document.getElementById("statsShareBtn");
  const statsDownloadBtn = document.getElementById("statsDownloadBtn");
  const statsCardStatus = document.getElementById("statsCardStatus");

  let statsCardSize = "post";
  let statsCardTheme = "dark";
  let statsLastCanvas = null;

  async function renderStatsInfographic() {
    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready;
    }

    const approvedList = getApprovedList() || [];

    const dims = {
      post: { w: 1080, h: 1350 },
      story: { w: 1080, h: 1920 },
      square: { w: 1080, h: 1080 }
    }[statsCardSize];

    const pal = statsCardTheme === "light"
      ? {
          bgTop: "#f9f6ee", bgMid: "#f2ebdc", bgBot: "#ebe2cf",
          border: "rgba(166, 124, 46, 0.65)", innerBorder: "rgba(166, 124, 46, 0.28)",
          panelBg: "rgba(255, 253, 248, 0.95)", panelBorder: "rgba(166, 124, 46, 0.34)",
          title: "#8c651c", textMain: "#18241d", textSub: "#2a3b31", textMuted: "#5a6b61",
          accent: "#9a7122", greenBg: "rgba(0, 122, 61, 0.1)", greenBorder: "rgba(0, 122, 61, 0.35)",
          greenText: "#006934", qrFg: "#142019", qrBg: "#ffffff"
        }
      : {
          bgTop: "#0c120f", bgMid: "#132019", bgBot: "#080d0a",
          border: "rgba(200, 157, 66, 0.52)", innerBorder: "rgba(200, 157, 66, 0.24)",
          panelBg: "rgba(24, 36, 29, 0.92)", panelBorder: "#293d31",
          title: "#d8af56", textMain: "#f2f7f3", textSub: "#dbe6de", textMuted: "#9eb3a8",
          accent: "#c89d42", greenBg: "rgba(0, 122, 61, 0.22)", greenBorder: "rgba(60, 163, 107, 0.55)",
          greenText: "#80e5ac", qrFg: "#0c120f", qrBg: "#ffffff"
        };

    const { w, h } = dims;
    const isStory = statsCardSize === "story";
    const isSquare = statsCardSize === "square";

    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.direction = "rtl";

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

    const flagW = isSquare ? 84 : 100;
    const flagH = Math.round(flagW * 0.66);
    const flagY = isSquare ? 80 : (isStory ? 118 : 92);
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
    let curY = flagY + flagH + (isSquare ? 42 : 56);
    ctx.fillStyle = pal.title;
    ctx.font = `700 ${isSquare ? 42 : (isStory ? 54 : 46)}px "Amiri", "IBM Plex Sans Arabic", serif`;
    ctx.fillText("أرشيف شهداء مدينة الرحيبة", w / 2, curY);

    curY += isSquare ? 36 : 44;
    const badgeStr = `تحديث إحصائي رسمي • ${getDateStamp()}`;
    ctx.font = `700 ${isSquare ? 22 : 26}px "IBM Plex Sans Arabic", sans-serif`;
    const bw = Math.min(ctx.measureText(badgeStr).width + 48, w - 160);
    const bh = isSquare ? 38 : 44;
    ctx.fillStyle = pal.greenBg;
    drawRoundedRectPath(ctx, (w - bw) / 2, curY - bh + 10, bw, bh, 999);
    ctx.fill();
    ctx.strokeStyle = pal.greenBorder;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = pal.greenText;
    ctx.fillText(badgeStr, w / 2, curY - 4);

    const total = approvedList.length;
    const guests = approvedList.filter((m) => m.category === "guest").length;
    const natives = total - guests;
    const battlesSet = new Set();
    const yearCounts = new Map();
    const years = [];
    let needsHelp = 0;

    approvedList.forEach((m) => {
      const key = canonicalBattleKey(m.battle);
      if (key) battlesSet.add(key);
      const yr = extractYear(m.martyrdomDate);
      if (yr) {
        years.push(Number(yr));
        yearCounts.set(yr, (yearCounts.get(yr) || 0) + 1);
      }
      const missingPhoto = !(m.photoUrl || m.thumbUrl || m.thumb || m.photo || m.hasPhoto);
      const missingStory = !(m.story && String(m.story).trim().length >= 15);
      if (missingPhoto || missingStory) needsHelp += 1;
    });

    const rangeText = years.length
      ? (Math.min(...years) === Math.max(...years) ? `${Math.min(...years)}` : `${Math.min(...years)} – ${Math.max(...years)}`)
      : "-";

    const statCards = [
      { val: String(total), lbl: "إجمالي الشهداء الموثقين" },
      { val: String(natives), lbl: "أبناء مدينة الرحيبة" },
      { val: String(guests), lbl: "ارتقوا على ثرى الرحيبة" },
      { val: String(battlesSet.size), lbl: "معارك وجبهات موثقة" },
      { val: rangeText, lbl: "المدى الزمني للتوثيق" },
      { val: String(needsHelp), lbl: "سجلات بحاجة لصورة أو سيرة" }
    ];

    const showChart = statsIncludeChart.checked && yearCounts.size > 0;
    const gridTop = curY + (isSquare ? 28 : (isStory ? 54 : 38));
    const cols = isStory ? 2 : 3;
    const rows = Math.ceil(statCards.length / cols);
    const gap = isSquare ? 14 : 18;
    const padX = 82;
    const cardW = Math.floor((w - padX * 2 - gap * (cols - 1)) / cols);
    const cardH = isStory ? (showChart ? 196 : 240) : (isSquare ? (showChart ? 132 : 176) : (showChart ? 168 : 210));

    statCards.forEach((sc, i) => {
      const r = Math.floor(i / cols);
      const c = i % cols;
      const cx = w - padX - (c + 1) * cardW - c * gap;
      const cy = gridTop + r * (cardH + gap);

      ctx.fillStyle = pal.panelBg;
      drawRoundedRectPath(ctx, cx, cy, cardW, cardH, 16);
      ctx.fill();
      ctx.strokeStyle = i === 0 ? pal.accent : pal.panelBorder;
      ctx.lineWidth = i === 0 ? 2.5 : 1.5;
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.fillStyle = pal.accent;
      ctx.font = `700 ${isSquare ? 42 : (isStory ? 56 : 48)}px "IBM Plex Sans Arabic", sans-serif`;
      ctx.fillText(sc.val, cx + cardW / 2, cy + cardH * 0.5, cardW - 24);

      ctx.fillStyle = pal.textSub;
      ctx.font = `600 ${isSquare ? 19 : (isStory ? 24 : 21)}px "IBM Plex Sans Arabic", sans-serif`;
      ctx.fillText(sc.lbl, cx + cardW / 2, cy + cardH * 0.8, cardW - 20);
    });

    curY = gridTop + rows * cardH + (rows - 1) * gap + (isSquare ? 20 : 30);

    const footerTop = h - 224;
    const chartAvailH = footerTop - curY - 22;
    if (showChart && chartAvailH >= 150) {
      const chartH = Math.min(isStory ? 340 : (isSquare ? 175 : 240), chartAvailH);
      ctx.fillStyle = pal.panelBg;
      drawRoundedRectPath(ctx, padX, curY, w - padX * 2, chartH, 16);
      ctx.fill();
      ctx.strokeStyle = pal.panelBorder;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.fillStyle = pal.title;
      ctx.font = `700 ${isSquare ? 22 : 26}px "IBM Plex Sans Arabic", sans-serif`;
      ctx.fillText("التوزيع الزمني للشهداء الموثقين حسب السنوات", w / 2, curY + 38);

      const sortedYears = Array.from(yearCounts.entries())
        .sort((a, b) => Number(a[0]) - Number(b[0]))
        .slice(-8);
      const maxVal = Math.max(...sortedYears.map(([, v]) => v), 1);
      const barAreaTop = curY + 72;
      const barAreaBot = curY + chartH - 42;
      const barMaxH = Math.max(40, barAreaBot - barAreaTop);
      const slotW = (w - padX * 2 - 60) / sortedYears.length;
      const barW = Math.min(54, Math.max(24, slotW * 0.52));

      sortedYears.forEach(([yr, cnt], idx) => {
        const centerX = padX + 30 + idx * slotW + slotW / 2;
        const bhPx = Math.max(12, Math.round((cnt / maxVal) * barMaxH));
        const by = barAreaBot - bhPx;

        const grad = ctx.createLinearGradient(0, by, 0, barAreaBot);
        grad.addColorStop(0, pal.accent);
        grad.addColorStop(1, "#007a3d");
        ctx.fillStyle = grad;
        drawRoundedRectPath(ctx, centerX - barW / 2, by, barW, bhPx, 6);
        ctx.fill();

        ctx.fillStyle = pal.accent;
        ctx.font = '700 20px "IBM Plex Sans Arabic", sans-serif';
        ctx.fillText(String(cnt), centerX, by - 8);

        ctx.fillStyle = pal.textMuted;
        ctx.font = '700 20px "IBM Plex Sans Arabic", sans-serif';
        ctx.fillText(yr, centerX, barAreaBot + 26);
      });
    }

    ctx.strokeStyle = pal.innerBorder;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(84, footerTop);
    ctx.lineTo(w - 84, footerTop);
    ctx.stroke();

    const ctaText = statsCtaInput.value.trim() || "ساهم معنا باستكمال الأسماء والصور والسير الموثقة";
    if (statsIncludeQr.checked) {
      const qrSize = 136;
      const qrX = 82;
      const qrY = footerTop + 20;
      drawQrOnCanvas(ctx, window.location.origin, qrX, qrY, qrSize, pal.qrFg, pal.qrBg);

      ctx.textAlign = "center";
      ctx.fillStyle = pal.textMuted;
      ctx.font = '600 18px "IBM Plex Sans Arabic", sans-serif';
      ctx.fillText("امسح لزيارة الأرشيف", qrX + qrSize / 2, qrY + qrSize + 24, 170);

      const textRight = w - 84;
      const maxTextW = w - 340;
      ctx.textAlign = "right";
      ctx.fillStyle = pal.accent;
      ctx.font = '700 28px "Amiri", "IBM Plex Sans Arabic", serif';
      ctx.fillText(ctaText, textRight, footerTop + 66, maxTextW);

      ctx.fillStyle = pal.textSub;
      ctx.font = '600 23px "IBM Plex Sans Arabic", sans-serif';
      ctx.fillText("أرشيف شهداء مدينة الرحيبة — مشروع توثيقي مجتمعي", textRight, footerTop + 112, maxTextW);

      ctx.fillStyle = pal.textMuted;
      ctx.font = '500 20px "IBM Plex Sans Arabic", sans-serif';
      ctx.fillText("ruhaybah-martyrs.pages.dev", textRight, footerTop + 148, maxTextW);
    } else {
      ctx.textAlign = "center";
      ctx.fillStyle = pal.accent;
      ctx.font = '700 30px "Amiri", "IBM Plex Sans Arabic", serif';
      ctx.fillText(ctaText, w / 2, footerTop + 64, w - 160);

      ctx.fillStyle = pal.textSub;
      ctx.font = '600 24px "IBM Plex Sans Arabic", sans-serif';
      ctx.fillText("أرشيف شهداء مدينة الرحيبة — مشروع توثيقي مجتمعي", w / 2, footerTop + 114, w - 160);

      ctx.fillStyle = pal.textMuted;
      ctx.font = '500 21px "IBM Plex Sans Arabic", sans-serif';
      ctx.fillText("ruhaybah-martyrs.pages.dev", w / 2, footerTop + 150, w - 160);
    }

    statsLastCanvas = canvas;
    statsPreviewImg.src = canvas.toDataURL("image/png");
  }

  function openStatsCardModal() {
    statsCardStatus.textContent = "";
    statsCardStatus.className = "studio-status";
    statsCardModal.classList.add("active");
    document.body.style.overflow = "hidden";
    renderStatsInfographic();
  }

  function closeStatsCardModal() {
    statsCardModal.classList.remove("active");
    document.body.style.overflow = "";
  }

  function isStatsModalOpen() {
    return statsCardModal.classList.contains("active");
  }

  openStatsCardBtn.addEventListener("click", openStatsCardModal);
  closeStatsCardBtn.addEventListener("click", closeStatsCardModal);
  statsCardModal.addEventListener("click", (e) => {
    if (e.target === statsCardModal) closeStatsCardModal();
  });

  statsSizeBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      statsSizeBtns.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      statsCardSize = btn.dataset.statsSize;
      renderStatsInfographic();
    });
  });

  statsThemeBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      statsThemeBtns.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      statsCardTheme = btn.dataset.statsTheme;
      renderStatsInfographic();
    });
  });

  statsCtaInput.addEventListener("input", renderStatsInfographic);
  statsIncludeChart.addEventListener("change", renderStatsInfographic);
  statsIncludeQr.addEventListener("change", renderStatsInfographic);

  statsDownloadBtn.addEventListener("click", () => {
    if (!statsLastCanvas) return;
    const link = document.createElement("a");
    link.download = `احصائيات-ارشيف-الرحيبة-${getDateStamp()}-${statsCardSize}.png`;
    link.href = statsLastCanvas.toDataURL("image/png");
    link.click();
    statsCardStatus.textContent = "تم تحميل بطاقة الإحصائيات بنجاح.";
    statsCardStatus.className = "studio-status";
  });

  statsShareBtn.addEventListener("click", async () => {
    if (!statsLastCanvas) return;
    statsCardStatus.textContent = "";
    statsCardStatus.className = "studio-status";
    try {
      const blob = await new Promise((resolve) => statsLastCanvas.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("blob_failed");
      const filename = `احصائيات-ارشيف-الرحيبة-${getDateStamp()}.png`;
      const file = new File([blob], filename, { type: "image/png" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        const count = (getApprovedList() || []).length;
        await navigator.share({
          files: [file],
          title: "إحصائيات أرشيف شهداء مدينة الرحيبة",
          text: `تحديث أرشيف شهداء مدينة الرحيبة (${count} شهيداً موثقاً)\n${window.location.origin}`
        });
        statsCardStatus.textContent = "تمت مشاركة بطاقة الإحصائيات بنجاح.";
        return;
      }
      downloadBlob(blob, filename);
      statsCardStatus.textContent = "تم حفظ الصورة تلقائياً لتتمكن من مشاركتها في فيسبوك أو واتساب.";
    } catch (err) {
      if (err && err.name === "AbortError") return;
      statsCardStatus.textContent = "تعذرت المشاركة المباشرة، استخدم زر التحميل.";
      statsCardStatus.className = "studio-status error";
    }
  });

  return {
    openStatsCardModal,
    closeStatsCardModal,
    isStatsModalOpen,
    renderStatsInfographic
  };
}
