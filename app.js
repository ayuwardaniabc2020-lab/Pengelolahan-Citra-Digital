// ============================================================
// STATE & UTILITAS
// ============================================================
const S = { A: null, B: null, Bimg: null, w: 0, h: 0 };   // A, B = ImageData
const MAXW = 480;                                          // lebar maksimum citra kerja
const $ = id => document.getElementById(id);
const clip = v => Math.max(0, Math.min(255, v));           // CLIPPING ke [0,255]

// Ubah gambar/canvas menjadi ImageData ukuran w x h (resize otomatis)
function toData(img, w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'); x.drawImage(img, 0, 0, w, h);
  return x.getImageData(0, 0, w, h);
}
function setA(img) {
  const s = Math.min(1, MAXW / img.width);
  S.w = Math.round(img.width * s); S.h = Math.round(img.height * s);
  S.A = toData(img, S.w, S.h);
  if (S.Bimg) S.B = toData(S.Bimg, S.w, S.h);              // B disamakan ukurannya dengan A
  refresh();
}
function setB(img) { S.Bimg = img; if (S.A) S.B = toData(img, S.w, S.h); refresh(); }
function draw(canvas, data) { canvas.width = data.width; canvas.height = data.height; canvas.getContext('2d').putImageData(data, 0, 0); }
function refresh() { if (S.A) draw($('pA'), S.A); if (S.B) draw($('pB'), S.B); run(); }

function loadFile(id, setter) {
  $(id).addEventListener('change', e => {
    const f = e.target.files[0]; if (!f) return;
    const img = new Image(); img.onload = () => setter(img); img.src = URL.createObjectURL(f);
  });
}
loadFile('fA', setA); loadFile('fB', setB);


// ============================================================
// FUNGSI PEMBANTU PEMROSESAN
// ============================================================
const mk = () => new ImageData(S.w, S.h);
// Operasi per piksel per kanal (aras titik). f(a, b) mengembalikan nilai baru
function per(A, B, f) {
  const o = mk();
  for (let i = 0; i < A.data.length; i += 4) {
    for (let c = 0; c < 3; c++) o.data[i + c] = clip(f(A.data[i + c], B ? B.data[i + c] : 0));
    o.data[i + 3] = 255;
  }
  return o;
}
const lum = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;       // rumus luminance
function gray(A) {
  const o = mk();
  for (let i = 0; i < A.data.length; i += 4) {
    const y = clip(lum(A.data[i], A.data[i + 1], A.data[i + 2]));
    o.data[i] = o.data[i + 1] = o.data[i + 2] = y; o.data[i + 3] = 255;
  }
  return o;
}
// Bentuk citra grayscale dari fungsi f(r,g,b) -> nilai 0..255 (untuk menampilkan satu kanal)
function chan(A, f) {
  const o = mk();
  for (let i = 0; i < A.data.length; i += 4) {
    const v = clip(f(A.data[i], A.data[i + 1], A.data[i + 2]));
    o.data[i] = o.data[i + 1] = o.data[i + 2] = v; o.data[i + 3] = 255;
  }
  return o;
}
function hsvOf(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d) h = mx === r ? 60 * (((g - b) / d) % 6) : mx === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4);
  if (h < 0) h += 360;
  return [h, mx ? d / mx : 0, mx];                         // H (0-360), S (0-1), V (0-1)
}
// Thresholding global pada citra grayscale
function thresh(A, T) {
  const G = gray(A), o = mk();
  for (let i = 0; i < G.data.length; i += 4) { const v = G.data[i] >= T ? 255 : 0; o.data[i] = o.data[i + 1] = o.data[i + 2] = v; o.data[i + 3] = 255; }
  return o;
}
// Adaptive threshold: ambang = rata-rata lokal (jendela size x size) - C, memakai integral image
function adaptive(A, size, C) {
  const G = gray(A), W = S.w, H = S.h, I = new Float64Array((W + 1) * (H + 1)), o = mk();
  for (let y = 0; y < H; y++) { let row = 0;
    for (let x = 0; x < W; x++) { row += G.data[(y * W + x) * 4]; I[(y + 1) * (W + 1) + x + 1] = I[y * (W + 1) + x + 1] + row; } }
  const r = (size - 1) / 2;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const x0 = Math.max(0, x - r), y0 = Math.max(0, y - r), x1 = Math.min(W - 1, x + r), y1 = Math.min(H - 1, y + r);
    const n = (x1 - x0 + 1) * (y1 - y0 + 1);
    const sum = I[(y1 + 1) * (W + 1) + x1 + 1] - I[y0 * (W + 1) + x1 + 1] - I[(y1 + 1) * (W + 1) + x0] + I[y0 * (W + 1) + x0];
    const i = (y * W + x) * 4, v = G.data[i] > sum / n - C ? 255 : 0;
    o.data[i] = o.data[i + 1] = o.data[i + 2] = v; o.data[i + 3] = 255;
  }
  return o;
}

// ============================================================
// HISTOGRAM
// ============================================================
// Histogram 256 level dari fungsi f(r,g,b) -> nilai 0..255
function hist(A, f) {
  const h = new Array(256).fill(0);
  for (let i = 0; i < A.data.length; i += 4) h[Math.round(clip(f(A.data[i], A.data[i + 1], A.data[i + 2])))]++;
  return h;
}
const chR = (r, g, b) => r, chG = (r, g, b) => g, chB = (r, g, b) => b;
const cdf = h => { let s = 0; const N = h.reduce((a, b) => a + b, 0); return h.map(v => (s += v) / N); };

// Gambar histogram ke ImageData. series = [{h, col}], norm = true -> p(k) = n_k / N
function histImg(series, norm) {
  const W = 320, H = 190, L = 44, Bt = 24, T = 10;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
  const N = S.w * S.h;
  const vals = series.map(s => norm ? s.h.map(v => v / N) : s.h);
  const mx = Math.max(...vals.map(v => Math.max(...v))) || 1;
  const pw = W - L - 8, ph = H - Bt - T;
  x.strokeStyle = '#999'; x.beginPath(); x.moveTo(L, T); x.lineTo(L, T + ph); x.lineTo(L + pw, T + ph); x.stroke();
  x.globalAlpha = series.length > 1 ? 0.55 : 0.9;
  series.forEach((s, k) => {
    x.fillStyle = s.col;
    vals[k].forEach((v, i) => { const bh = v / mx * ph; x.fillRect(L + i * pw / 256, T + ph - bh, Math.max(1, pw / 256), bh); });
  });
  x.globalAlpha = 1; x.fillStyle = '#666'; x.font = '10px sans-serif';
  x.fillText('0', L, H - 9); x.fillText('255', L + pw - 16, H - 9); x.fillText('intensitas', L + pw / 2 - 22, H - 9);
  x.fillText(norm ? mx.toFixed(4) : String(mx), 2, T + 8); x.fillText('0', L - 10, T + ph);
  return x.getImageData(0, 0, W, H);
}
const GRAY1 = A => [{ h: hist(A, lum), col: '#555555' }];
const RGB3 = A => [{ h: hist(A, chR), col: '#e53935' }, { h: hist(A, chG), col: '#43a047' }, { h: hist(A, chB), col: '#1e88e5' }];

// Pelurusan histogram (stretching) per kanal, pct = persen piksel yang dibuang di ujung
function stretch(A, pct) {
  const o = mk(), N = S.w * S.h, lim = N * pct / 100, lo = [], hi = [];
  [chR, chG, chB].forEach((f, c) => {
    const h = hist(A, f); let s = 0, l = 0, u = 255;
    while (l < 255 && s + h[l] <= lim) { s += h[l]; l++; }
    s = 0; while (u > 0 && s + h[u] <= lim) { s += h[u]; u--; }
    lo[c] = l; hi[c] = Math.max(u, l + 1);
  });
  for (let i = 0; i < A.data.length; i += 4) {
    for (let c = 0; c < 3; c++) o.data[i + c] = clip((A.data[i + c] - lo[c]) / (hi[c] - lo[c]) * 255);
    o.data[i + 3] = 255;
  }
  o.lo = lo; o.hi = hi;
  return o;
}
// Histogram matching (specification): samakan CDF tiap kanal A dengan CDF kanal B
function matchHist(A, B) {
  const o = mk(), lut = [];
  [chR, chG, chB].forEach((f, c) => {
    const ca = cdf(hist(A, f)), cb = cdf(hist(B, f)), t = new Uint8Array(256); let j = 0;
    for (let v = 0; v < 256; v++) { while (j < 255 && cb[j] < ca[v]) j++; t[v] = j; }
    lut[c] = t;
  });
  for (let i = 0; i < A.data.length; i += 4) {
    for (let c = 0; c < 3; c++) o.data[i + c] = lut[c][A.data[i + c]];
    o.data[i + 3] = 255;
  }
  return o;
}

// ============================================================
// TRANSFORMASI GEOMETRI (backward mapping + interpolasi bilinear)
// inv(xo, yo) -> [xs, ys] : koordinat di citra sumber untuk piksel keluaran
// ============================================================
function warp(A, ow, oh, inv) {
  const o = new ImageData(ow, oh), W = A.width, H = A.height, d = A.data;
  for (let y = 0; y < oh; y++) for (let x = 0; x < ow; x++) {
    const k = (y * ow + x) * 4, [sx, sy] = inv(x, y); o.data[k + 3] = 255;
    if (sx < 0 || sy < 0 || sx > W - 1 || sy > H - 1) continue;           // di luar citra -> hitam
    const x0 = Math.floor(sx), y0 = Math.floor(sy), x1 = Math.min(x0 + 1, W - 1), y1 = Math.min(y0 + 1, H - 1);
    const fx = sx - x0, fy = sy - y0;
    for (let c = 0; c < 3; c++)
      o.data[k + c] = (1 - fx) * (1 - fy) * d[(y0 * W + x0) * 4 + c] + fx * (1 - fy) * d[(y0 * W + x1) * 4 + c]
                    + (1 - fx) * fy * d[(y1 * W + x0) * 4 + c] + fx * fy * d[(y1 * W + x1) * 4 + c];
  }
  return o;
}

// ============================================================
// PELACAKAN TEPI (aras lokal: jendela 3x3 / 2x2)
// ============================================================
function grayArr(A) {
  const g = new Float32Array(S.w * S.h);
  for (let i = 0; i < g.length; i++) g[i] = lum(A.data[i * 4], A.data[i * 4 + 1], A.data[i * 4 + 2]);
  return g;
}
// Magnitudo gradien: sqrt(Gx^2 + Gy^2). Sobel dibagi 4 agar tepi 0->255 bernilai 255 (sebanding dengan Roberts)
function sobelMag(g) {
  const W = S.w, H = S.h, m = new Float32Array(W * H);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const p = (dx, dy) => g[(y + dy) * W + x + dx];
    const gx = -p(-1, -1) + p(1, -1) - 2 * p(-1, 0) + 2 * p(1, 0) - p(-1, 1) + p(1, 1);
    const gy = -p(-1, -1) - 2 * p(0, -1) - p(1, -1) + p(-1, 1) + 2 * p(0, 1) + p(1, 1);
    m[y * W + x] = Math.hypot(gx, gy) / 4;
  }
  return m;
}
function prewittMag(g) {
  const W = S.w, H = S.h, m = new Float32Array(W * H);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const p = (dx, dy) => g[(y + dy) * W + x + dx];
    const gx = -p(-1, -1) + p(1, -1) - p(-1, 0) + p(1, 0) - p(-1, 1) + p(1, 1);
    const gy = -p(-1, -1) - p(0, -1) - p(1, -1) + p(-1, 1) + p(0, 1) + p(1, 1);
    m[y * W + x] = Math.hypot(gx, gy) / 3;
  }
  return m;
}
function robertsMag(g) {
  const W = S.w, H = S.h, m = new Float32Array(W * H);
  for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) {
    const gx = g[y * W + x] - g[(y + 1) * W + x + 1], gy = g[y * W + x + 1] - g[(y + 1) * W + x];
    m[y * W + x] = Math.hypot(gx, gy);
  }
  return m;
}
function magImg(m, gain) {
  const o = mk();
  for (let i = 0; i < m.length; i++) { const v = clip(m[i] * gain); o.data[i * 4] = o.data[i * 4 + 1] = o.data[i * 4 + 2] = v; o.data[i * 4 + 3] = 255; }
  return o;
}
function binImg(m, gain, T) {
  const o = mk(); let n = 0;
  for (let i = 0; i < m.length; i++) { const e = m[i] * gain >= T; if (e) n++; o.data[i * 4] = o.data[i * 4 + 1] = o.data[i * 4 + 2] = e ? 255 : 0; o.data[i * 4 + 3] = 255; }
  o.n = n; return o;
}
const EDGE_P = [{ id: 'gain', l: 'Penguat (gain)', min: 0.5, max: 4, v: 1, s: 0.1 }, { id: 'T', l: 'Ambang tepi T', min: 10, max: 200, v: 60, s: 1 }];

// ============================================================
// DAFTAR OPERASI  (tahap 2 & 3 tinggal menambah item di sini)
// g = kelompok, p = parameter, fn(A,B,p) -> [[judul, ImageData], ...]
// ============================================================
const OPS = [
  // ---------- KONVERSI WARNA ----------
  { g: 'Konversi Warna', id: 'gray', name: 'RGB ke Grayscale', p: [],
    rumus: 'Y = 0,299·R + 0,587·G + 0,114·B',
    teori: 'Mata paling peka terhadap hijau, lalu merah, lalu biru, sehingga bobot luminance berbeda tiap kanal.',
    fn: A => [['Grayscale', gray(A)]] },
  { g: 'Konversi Warna', id: 'bin', name: 'RGB ke Biner (Thresholding)', p: [{ id: 'T', l: 'Ambang T', min: 0, max: 255, v: 128, s: 1 }],
    rumus: 'g = Y(R,G,B);  b(x,y) = 255 jika g ≥ T, selain itu 0',
    teori: 'Citra diubah ke grayscale lebih dulu, lalu tiap piksel dibandingkan dengan satu nilai ambang T.',
    fn: (A, B, p) => [['Biner (T=' + p.T + ')', thresh(A, p.T)]] },
  { g: 'Konversi Warna', id: 'hsv', name: 'RGB ke HSV', p: [],
    rumus: 'V = max(R,G,B);  S = (max−min)/max;  H berdasarkan kanal yang paling besar (0–360°)',
    teori: 'HSV memisahkan warna (Hue), kemurnian (Saturation), dan kecerahan (Value). Tiap kanal ditampilkan sebagai citra keabuan.',
    fn: A => [['H (Hue)', chan(A, (r, g, b) => hsvOf(r, g, b)[0] / 360 * 255)],
              ['S (Saturation)', chan(A, (r, g, b) => hsvOf(r, g, b)[1] * 255)],
              ['V (Value)', chan(A, (r, g, b) => hsvOf(r, g, b)[2] * 255)]] },
  { g: 'Konversi Warna', id: 'ycc', name: 'RGB ke YCbCr', p: [],
    rumus: 'Y = 0,299R+0,587G+0,114B;  Cb = 128 − 0,1687R − 0,3313G + 0,5B;  Cr = 128 + 0,5R − 0,4187G − 0,0813B',
    teori: 'Y membawa kecerahan, Cb dan Cr membawa selisih warna biru dan merah. Dipakai pada JPEG dan video.',
    fn: A => [['Y', chan(A, (r, g, b) => lum(r, g, b))],
              ['Cb', chan(A, (r, g, b) => 128 - 0.168736 * r - 0.331264 * g + 0.5 * b)],
              ['Cr', chan(A, (r, g, b) => 128 + 0.5 * r - 0.418688 * g - 0.081312 * b)]] },

  // ---------- OPERASI ARITMETIKA ----------
  { g: 'Operasi Aritmetika (A dan B)', id: 'add', name: 'Penjumlahan A + B', p: [], b: true,
    rumus: 'O = clip(A + B, 0, 255)',
    teori: 'Penjumlahan bisa melebihi 255 sehingga dipotong (clipping) dan area terang menjadi putih.',
    fn: (A, B) => [['A + B', per(A, B, (a, b) => a + b)]] },
  { g: 'Operasi Aritmetika (A dan B)', id: 'sub', name: 'Pengurangan |A − B|', p: [], b: true,
    rumus: 'O = |A − B|  (selisih mutlak, hasil selalu ≥ 0)',
    teori: 'Dipakai untuk mendeteksi perbedaan dua citra. Selisih mutlak mencegah nilai negatif.',
    fn: (A, B) => [['|A − B|', per(A, B, (a, b) => Math.abs(a - b))]] },
  { g: 'Operasi Aritmetika (A dan B)', id: 'mul', name: 'Perkalian A × B', p: [], b: true,
    rumus: 'O = A·B / 255  (dinormalisasi agar tetap ≤ 255)',
    teori: 'Perkalian per piksel (bukan perkalian matriks). Nilai dinormalisasi dengan 255; area gelap pada salah satu citra membuat hasil gelap.',
    fn: (A, B) => [['A × B', per(A, B, (a, b) => a * b / 255)]] },
  { g: 'Operasi Aritmetika (A dan B)', id: 'div', name: 'Pembagian A ÷ B', p: [{ id: 'k', l: 'Skala k', min: 16, max: 255, v: 128, s: 1 }], b: true,
    rumus: 'O = clip(k · A / (B + 1))  (+1 menghindari pembagian nol)',
    teori: 'Pembagian mengoreksi pencahayaan tidak merata (flat-field). Skala k diperlukan agar hasil terlihat.',
    fn: (A, B, p) => [['A ÷ B', per(A, B, (a, b) => p.k * a / (b + 1))]] },

  // ---------- OPERASI LOGIKA ----------
  { g: 'Operasi Logika', id: 'and', name: 'AND (A & B)', p: [], b: true,
    rumus: 'O = A AND B  (bitwise pada tiap kanal 8-bit)',
    teori: 'Bit hasil 1 hanya jika kedua bit 1. Dipakai untuk masking: area yang 0 pada salah satu citra menjadi 0.',
    fn: (A, B) => [['A AND B', per(A, B, (a, b) => a & b)]] },
  { g: 'Operasi Logika', id: 'or', name: 'OR (A | B)', p: [], b: true,
    rumus: 'O = A OR B',
    teori: 'Bit hasil 1 jika salah satu bit 1. Dipakai untuk menggabungkan dua area.',
    fn: (A, B) => [['A OR B', per(A, B, (a, b) => a | b)]] },
  { g: 'Operasi Logika', id: 'not', name: 'NOT (~A)', p: [],
    rumus: 'O = NOT A = 255 − A  (semua bit dibalik)',
    teori: 'Membalik setiap bit; pada citra 8-bit hasilnya sama dengan negatif citra.',
    fn: A => [['NOT A', per(A, null, a => ~a & 255)]] },
  { g: 'Operasi Logika', id: 'xor', name: 'XOR (A ^ B)', p: [], b: true,
    rumus: 'O = A XOR B',
    teori: 'Bit hasil 1 jika kedua bit berbeda. Piksel yang sama pada kedua citra menjadi 0, sehingga menonjolkan perbedaan.',
    fn: (A, B) => [['A XOR B', per(A, B, (a, b) => a ^ b)]] },

  // ---------- OPERASI INTENSITAS ----------
  { g: 'Operasi Intensitas', id: 'bri', name: 'Brightness', p: [{ id: 'b', l: 'Nilai b', min: -150, max: 150, v: 50, s: 1 }],
    rumus: "f'(x,y) = clip(f(x,y) + b)",
    teori: 'Penambahan konstanta menggeser seluruh histogram; nilai yang melewati 255 atau di bawah 0 dipotong.',
    fn: (A, B, p) => [['Brightness b=' + p.b, per(A, null, a => a + p.b)]] },
  { g: 'Operasi Intensitas', id: 'con', name: 'Contrast', p: [{ id: 'c', l: 'Faktor c', min: 0.2, max: 3, v: 1.5, s: 0.1 }],
    rumus: "f'(x,y) = clip(c·(f(x,y) − 128) + 128)",
    teori: 'Perkalian skalar meregangkan (c>1) atau menyempitkan (c<1) sebaran intensitas di sekitar nilai tengah 128.',
    fn: (A, B, p) => [['Contrast c=' + p.c, per(A, null, a => p.c * (a - 128) + 128)]] },
  { g: 'Operasi Intensitas', id: 'neg', name: 'Image Negative', p: [],
    rumus: "f'(x,y) = 255 − f(x,y)",
    teori: 'Membalik intensitas: gelap menjadi terang. Berguna untuk menonjolkan detail terang pada latar gelap.',
    fn: A => [['Negatif', per(A, null, a => 255 - a)]] },

  // ---------- OPERASI AMBANG ----------
  { g: 'Operasi Ambang', id: 'gth', name: 'Global Thresholding', p: [{ id: 'T', l: 'Ambang T', min: 0, max: 255, v: 128, s: 1 }],
    rumus: "f'(x,y) = 255 jika f(x,y) ≥ T, selain itu 0  (satu T untuk seluruh citra)",
    teori: 'Aras titik dengan satu ambang untuk semua piksel. Gagal bila pencahayaan tidak merata.',
    fn: (A, B, p) => [['Global T=' + p.T, thresh(A, p.T)]] },
  { g: 'Operasi Ambang', id: 'ath', name: 'Adaptive Thresholding', p: [{ id: 'n', l: 'Ukuran jendela (ganjil)', min: 3, max: 61, v: 15, s: 2 }, { id: 'C', l: 'Konstanta C', min: -20, max: 40, v: 8, s: 1 }],
    rumus: 'T(x,y) = rata-rata jendela n×n di sekitar (x,y) − C;  f\' = 255 jika f > T(x,y)',
    teori: 'Aras lokal: ambang dihitung per piksel dari tetangganya, sehingga tahan terhadap variasi cahaya.',
    fn: (A, B, p) => [['Adaptive n=' + p.n + ', C=' + p.C, adaptive(A, p.n, p.C)]] },

  // ---------- HISTOGRAM ----------
  { g: 'Histogram Citra', id: 'hgray', name: 'Histogram Grayscale', p: [],
    rumus: 'h(k) = jumlah piksel dengan intensitas Y = k,  k = 0..255',
    teori: 'Histogram menunjukkan sebaran intensitas. Puncak di kiri berarti citra gelap, di kanan terang, dan sebaran sempit berarti kontras rendah.',
    fn: A => [['Grayscale', gray(A)], ['Histogram grayscale', histImg(GRAY1(A), false)]] },
  { g: 'Histogram Citra', id: 'hrgb', name: 'Histogram RGB', p: [],
    rumus: 'h_R(k), h_G(k), h_B(k): histogram tiap kanal warna',
    teori: 'Tiap kanal dihitung terpisah. Kanal yang bergeser ke kanan menunjukkan dominasi warna itu pada citra.',
    fn: A => [['Citra A', A], ['Histogram RGB', histImg(RGB3(A), false)]] },
  { g: 'Histogram Citra', id: 'hnorm', name: 'Histogram Normalisasi', p: [],
    rumus: 'p(k) = h(k) / (M·N),  dan  Σ p(k) = 1',
    teori: 'Jumlah piksel dibagi total piksel sehingga nilainya menjadi peluang. Histogram dua citra beda ukuran jadi bisa dibandingkan.',
    fn: A => [['Normalisasi grayscale', histImg(GRAY1(A), true)], ['Normalisasi RGB', histImg(RGB3(A), true)]] },
  { g: 'Histogram Citra', id: 'hstr', name: 'Histogram Stretching', p: [{ id: 'pct', l: 'Piksel dibuang tiap ujung (%)', min: 0, max: 10, v: 1, s: 0.5 }],
    rumus: "f'(x,y) = (f − f_min) / (f_max − f_min) × 255   (per kanal)",
    teori: 'Intensitas yang menumpuk di rentang sempit direntangkan ke 0–255 sehingga kontras naik. Persen yang dibuang membuat metode tahan terhadap piksel pencilan.',
    fn: (A, B, p) => { const R = stretch(A, p.pct); return [['Hasil stretching', R], ['Histogram sebelum', histImg(GRAY1(A), false)], ['Histogram sesudah', histImg(GRAY1(R), false)]]; } },
  { g: 'Histogram Citra', id: 'hmat', name: 'Histogram Matching (Specification)', p: [], b: true,
    rumus: 'untuk tiap nilai v: cari j terkecil dengan CDF_B(j) ≥ CDF_A(v), lalu v → j',
    teori: 'Histogram A dibentuk menyerupai histogram B (citra acuan) dengan mencocokkan fungsi distribusi kumulatif (CDF) tiap kanal.',
    fn: (A, B) => { const R = matchHist(A, B); return [['Hasil matching (A mengikuti B)', R], ['Histogram A', histImg(GRAY1(A), false)], ['Histogram B (acuan)', histImg(GRAY1(B), false)], ['Histogram hasil', histImg(GRAY1(R), false)]]; } },

  // ---------- TRANSFORMASI GEOMETRI ----------
  { g: 'Transformasi Geometri', id: 'trans', name: 'Translasi',
    p: [{ id: 'tx', l: 'Geser horizontal tx (piksel)', min: -250, max: 250, v: 60, s: 1 }, { id: 'ty', l: 'Geser vertikal ty (piksel)', min: -250, max: 250, v: 40, s: 1 }],
    rumus: "x' = x + tx,  y' = y + ty   (backward: x = x' − tx,  y = y' − ty)",
    teori: 'Semua piksel digeser sejauh vektor (tx, ty). Area yang tidak punya sumber diisi hitam.',
    fn: (A, B, p) => [['Translasi (' + p.tx + ', ' + p.ty + ')', warp(A, S.w, S.h, (x, y) => [x - p.tx, y - p.ty])]] },
  { g: 'Transformasi Geometri', id: 'rot', name: 'Rotasi', p: [{ id: 'a', l: 'Sudut θ (derajat)', min: -180, max: 180, v: 30, s: 1 }],
    rumus: "x' = cx + (x−cx)cosθ − (y−cy)sinθ;  y' = cy + (x−cx)sinθ + (y−cy)cosθ",
    teori: 'Rotasi terhadap titik pusat citra (cx, cy). Dihitung dengan backward mapping (rotasi balik) dan interpolasi bilinear agar tidak ada lubang.',
    fn: (A, B, p) => {
      const t = p.a * Math.PI / 180, cs = Math.cos(t), sn = Math.sin(t), cx = (S.w - 1) / 2, cy = (S.h - 1) / 2;
      return [['Rotasi ' + p.a + '°', warp(A, S.w, S.h, (x, y) => { const dx = x - cx, dy = y - cy; return [cx + dx * cs + dy * sn, cy - dx * sn + dy * cs]; })]];
    } },
  { g: 'Transformasi Geometri', id: 'scl', name: 'Scaling',
    p: [{ id: 'sx', l: 'Skala horizontal sx', min: 0.2, max: 3, v: 1.5, s: 0.1 }, { id: 'sy', l: 'Skala vertikal sy', min: 0.2, max: 3, v: 1.5, s: 0.1 }],
    rumus: "x' = sx · x,  y' = sy · y   (backward: x = x'/sx,  y = y'/sy)",
    teori: 'Ukuran citra diperbesar (s>1) atau diperkecil (s<1). Piksel baru dihitung dengan interpolasi bilinear dari 4 piksel tetangga.',
    fn: (A, B, p) => [['Scaling ' + p.sx + '× , ' + p.sy + '×  (' + Math.round(S.w * p.sx) + '×' + Math.round(S.h * p.sy) + ')', warp(A, Math.max(1, Math.round(S.w * p.sx)), Math.max(1, Math.round(S.h * p.sy)), (x, y) => [x / p.sx, y / p.sy])]] },
  { g: 'Transformasi Geometri', id: 'flip', name: 'Flipping', p: [],
    rumus: "Horizontal: x' = W−1−x;  Vertikal: y' = H−1−y;  Keduanya = rotasi 180°",
    teori: 'Pencerminan terhadap sumbu vertikal atau horizontal. Tidak butuh interpolasi karena posisi piksel jatuh tepat pada grid.',
    fn: A => [['Flip horizontal', warp(A, S.w, S.h, (x, y) => [S.w - 1 - x, y])],
              ['Flip vertikal', warp(A, S.w, S.h, (x, y) => [x, S.h - 1 - y])],
              ['Flip horizontal + vertikal', warp(A, S.w, S.h, (x, y) => [S.w - 1 - x, S.h - 1 - y])]] },

  // ---------- FITUR PILIHAN: PELACAKAN TEPI (NPM berakhiran 4) ----------
  { g: 'Pelacakan Tepi', id: 'edge', name: 'Perbandingan Sobel vs Roberts', p: EDGE_P,
    rumus: 'G = √(Gx² + Gy²).  Sobel: kernel 3×3 (bobot 1,2,1).  Roberts: kernel 2×2 diagonal: Gx = f(x,y)−f(x+1,y+1), Gy = f(x+1,y)−f(x,y+1)',
    teori: 'Tepi adalah perubahan intensitas mendadak, dicari dengan turunan pertama (gradien). Sobel menghaluskan sambil menurunkan sehingga lebih tahan noise tetapi tepinya agak tebal. Roberts hanya memakai 2×2 sehingga tepinya tipis dan tajam tetapi peka noise. Sobel dibagi 4 agar skalanya setara dengan Roberts.',
    fn: (A, B, p) => {
      const g = grayArr(A), ms = sobelMag(g), mr = robertsMag(g), bs = binImg(ms, p.gain, p.T), br = binImg(mr, p.gain, p.T);
      return [['Grayscale', gray(A)], ['Sobel (magnitudo)', magImg(ms, p.gain)], ['Roberts (magnitudo)', magImg(mr, p.gain)],
              ['Sobel biner, ' + bs.n + ' piksel tepi', bs], ['Roberts biner, ' + br.n + ' piksel tepi', br]];
    } },
  { g: 'Pelacakan Tepi', id: 'prew', name: 'Prewitt (pembanding tambahan)', p: EDGE_P,
    rumus: 'Gx, Gy memakai kernel 3×3 dengan bobot 1,1,1 (tanpa penekanan pada baris tengah)',
    teori: 'Mirip Sobel tetapi tanpa bobot 2 di tengah, sehingga penghalusannya lebih lemah.',
    fn: (A, B, p) => { const m = prewittMag(grayArr(A)), b = binImg(m, p.gain, p.T); return [['Prewitt (magnitudo)', magImg(m, p.gain)], ['Prewitt biner, ' + b.n + ' piksel tepi', b]]; } },
];

// ============================================================
// ANTARMUKA: pilih operasi -> buat slider -> jalankan -> tampilkan
// ============================================================
function buildSelect() {
  const sel = $('op'); let grp = null, og;
  OPS.forEach((o, i) => {
    if (o.g !== grp) { og = document.createElement('optgroup'); og.label = o.g; sel.appendChild(og); grp = o.g; }
    const op = document.createElement('option'); op.value = i; op.textContent = o.name; og.appendChild(op);
  });
  sel.onchange = () => { buildParams(); run(); };
}
function buildParams() {
  const o = OPS[$('op').value], box = $('params'); box.innerHTML = '';
  o.p.forEach(q => {
    const d = document.createElement('div'); d.className = 'p';
    d.innerHTML = `${q.l}: <b id="v_${q.id}">${q.v}</b><br><input type="range" id="r_${q.id}" min="${q.min}" max="${q.max}" step="${q.s}" value="${q.v}">`;
    box.appendChild(d);
    d.querySelector('input').oninput = e => { $('v_' + q.id).textContent = e.target.value; run(); };
  });
  $('info').innerHTML = `<b>Rumus:</b> ${o.rumus}<br><b>Teori:</b> ${o.teori}` + (o.b ? '<br><i>Operasi ini memakai Citra A dan Citra B.</i>' : '');
}
function run() {
  const out = $('out'); out.innerHTML = '';
  if (!S.A) { out.textContent = 'Pilih Citra A terlebih dahulu.'; return; }
  const o = OPS[$('op').value], p = {};
  o.p.forEach(q => p[q.id] = parseFloat($('r_' + q.id).value));
  if (o.b && !S.B) { out.textContent = 'Operasi ini membutuhkan Citra B.'; return; }
  const t0 = performance.now();
  const res = o.fn(S.A, S.B, p);
  res.forEach(([title, data]) => {
    const d = document.createElement('div'), c = document.createElement('canvas');
    draw(c, data); d.appendChild(c); d.appendChild(document.createTextNode(title)); out.appendChild(d);
  });
  const t = document.createElement('div'); t.style.width = '100%';
  t.textContent = `Ukuran ${S.w}×${S.h} piksel, waktu proses ${(performance.now() - t0).toFixed(1)} ms`; out.appendChild(t);
}

buildSelect(); buildParams();
run();