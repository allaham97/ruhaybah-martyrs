/* === محرّك توليد رمز QR ذاتي ودوال الرسم المشتركة على Canvas === */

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

export function buildQrMatrix(text) {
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

export function drawRoundedRectPath(ctx, x, y, w, h, r) {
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

export function drawStar(ctx, cx, cy, spikes, outerR, innerR, color) {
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

export function drawSyrianFlag(ctx, x, y, w, h) {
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

export function drawQrOnCanvas(ctx, text, x, y, boxSize, fgColor = "#0c120f", bgColor = "#ffffff") {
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

export function buildQrDataUrl(text, size = 240) {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const cx = c.getContext("2d");
  drawQrOnCanvas(cx, text, 0, 0, size, "#142019", "#ffffff");
  return c.toDataURL("image/png");
}

export const PRINT_FLAG_SVG = `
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
