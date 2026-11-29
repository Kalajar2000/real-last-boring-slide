// panel/tex.js: every surface of the instrument panel, drawn in code. Scale geometry lives here so the print and the needle agree.
import * as THREE from 'three';
import { FONT, PAL, rng } from '../../engine/kit.js';

export const DEG = Math.PI / 180;
// Meter face, in panel units (1 unit = 1 cm). The pivot sits a little under the middle of the round card.
export const M = {
  RC: 4.6, PY: -0.55, HALF: 75 * DEG,                          // card radius, pivot height, half sweep of both scales
  RARC: 3.2, RMAJ: 3.5, RMED: 3.41, RMIN: 3.35, RBAND: 2.92, RTIP: 3.45,   // top scale: arc line, tick ends, band floor, needle tip
  SIN: 1.42, SOUT: 2.72, SEND: 96 * DEG, SARC: 2.56, SMAJ: 1.62, SMED: 2.36, SMIN: 2.43, SLAB: 1.99,   // k strip
  HOT0: 0.93,                                                   // the end zone starts here and runs to k = 1
};
// Rod position slide, local to its plate.
export const SL = { W: 4.6, H: 13.2, XS: -1.3, SW: 0.46, Y0: -5.3, Y1: 3.7, XT: -0.62, XN: 0.16, YC: 5.02 };

export const kOf = (x) => 1 - 1 / x;                            // speed-up x sits at k = 1 - 1/x
export const phiOf = (k) => (2 * k - 1) * M.HALF;               // k runs evenly along the arc; angle from straight up, clockwise
const pol = (phi, r) => [r * Math.sin(phi), M.PY + r * Math.cos(phi)];

function canvas(w, h) { const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h); return [c, c.getContext('2d')]; }
function asTex(cv, aniso, srgb = true) {
  const t = new THREE.CanvasTexture(cv); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = aniso;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
const DISPLAY = (px, w = 700) => `${w} ${px}px ${FONT.display}`;
// font size in px that gives capitals/numerals of the wanted height
function sizeFor(g, cap) { g.font = DISPLAY(200); const m = g.measureText('0'); return cap * 200 / (m.actualBoundingBoxAscent || 140); }
// numerals drawn a little condensed, the way instrument makers cut them. Returns the half size of the box.
function measure(g, text, px, sx) { g.font = DISPLAY(px); const m = g.measureText(text), d = g.measureText('0'); return [m.width * sx / 2, d.actualBoundingBoxAscent / 2]; }
function numeral(g, text, x, y, px, sx, align = 'center') {
  g.font = DISPLAY(px); g.textAlign = align; g.textBaseline = 'alphabetic'; const d = g.measureText('0');
  g.save(); g.translate(x, y + d.actualBoundingBoxAscent / 2); g.scale(sx, 1); g.fillText(text, 0, 0); g.restore();
}
function infinity(g, x, y, a, lw) {
  g.beginPath();
  for (let i = 0; i <= 120; i++) { const t = i / 120 * Math.PI * 2, d = 1 + Math.sin(t) ** 2, px = x + a * Math.cos(t) / d, py = y + a * 1.42 * Math.sin(t) * Math.cos(t) / d; if (i) g.lineTo(px, py); else g.moveTo(px, py); }
  g.closePath(); g.lineWidth = lw; g.lineJoin = 'round'; g.stroke();
}

/* ---------- the cream card: paper only ---------- */
export function makeCardPaper(px, aniso) {
  const [cv, g] = canvas(px, px), r = rng(11), c = px / 2;
  const gr = g.createRadialGradient(c, c * 0.92, px * 0.05, c, c, px * 0.52);
  gr.addColorStop(0, '#ecdfbe'); gr.addColorStop(0.6, '#e6d7b1'); gr.addColorStop(0.86, '#d7c69c'); gr.addColorStop(0.95, '#c2b083'); gr.addColorStop(1, '#a48f62');
  g.fillStyle = gr; g.fillRect(0, 0, px, px);
  // foxing and fibre: faint, only there to stop the card reading as a flat fill
  for (let i = 0; i < 900; i++) { const x = r() * px, y = r() * px, s = (0.6 + r() * 2.2) * px / 1024; g.fillStyle = `rgba(${r() < 0.5 ? '120,96,60' : '255,250,235'},${0.03 + r() * 0.05})`; g.beginPath(); g.arc(x, y, s, 0, 7); g.fill(); }
  g.lineWidth = px / 1400; for (let i = 0; i < 500; i++) { const x = r() * px, y = r() * px, a = r() * 6.28, l = (4 + r() * 14) * px / 1024; g.strokeStyle = `rgba(110,90,60,${0.03 + r() * 0.04})`; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
  for (let i = 0; i < 7; i++) { const x = r() * px, y = r() * px, s = (30 + r() * 90) * px / 1024, q = g.createRadialGradient(x, y, 0, x, y, s); q.addColorStop(0, 'rgba(150,118,70,0.05)'); q.addColorStop(1, 'rgba(150,118,70,0)'); g.fillStyle = q; g.fillRect(x - s, y - s, 2 * s, 2 * s); }
  return asTex(cv, aniso);
}

/* ---------- the printed top scale: 1x to infinity, k = 1 - 1/x along the arc ---------- */
export const PRINT = { W: 8.8, H: 4.4, X0: -4.4, YT: 4.3 };
export function makeCardPrint(px, aniso) {
  const { W, H, X0, YT } = PRINT, S = px / W, [cv, g] = canvas(px, px * H / W);
  const X = (x) => (x - X0) * S, Y = (y) => (YT - y) * S, cx = X(0), cy = Y(M.PY);
  const A = (k) => phiOf(k) - Math.PI / 2;
  const sector = (k0, k1, r0, r1) => { g.beginPath(); g.arc(cx, cy, r1 * S, A(k0), A(k1)); g.arc(cx, cy, r0 * S, A(k1), A(k0), true); g.closePath(); };
  const INK = '#16120d';
  const k13 = kOf(1.3), k3 = kOf(3);
  // the auditor's own range, 1.3x to 3x: a cool grey band, cross hatched
  sector(k13, k3, M.RBAND, M.RARC); g.fillStyle = 'rgba(54,70,90,0.62)'; g.fill();
  g.save(); sector(k13, k3, M.RBAND, M.RARC); g.clip(); g.strokeStyle = 'rgba(22,18,13,0.42)'; g.lineWidth = 0.013 * S;
  for (let k = k13 - 0.04; k < k3 + 0.02; k += 0.0125) { const a = pol(phiOf(k), M.RBAND - 0.03), b = pol(phiOf(k + 0.03), M.RARC + 0.03); g.beginPath(); g.moveTo(X(a[0]), Y(a[1])); g.lineTo(X(b[0]), Y(b[1])); g.stroke(); }
  g.restore();
  g.strokeStyle = INK; g.lineCap = 'butt';
  g.lineWidth = 0.036 * S; g.beginPath(); g.arc(cx, cy, M.RARC * S, A(0), A(1)); g.stroke();
  g.lineWidth = 0.022 * S; g.beginPath(); g.arc(cx, cy, M.RBAND * S, A(k13), A(k3)); g.stroke();
  const tick = (k, r0, r1, w) => { const a = pol(phiOf(k), r0), b = pol(phiOf(k), r1); g.lineWidth = w * S; g.beginPath(); g.moveTo(X(a[0]), Y(a[1])); g.lineTo(X(b[0]), Y(b[1])); g.stroke(); };
  [1.1, 1.2, 1.4, 1.6, 1.7, 1.8, 1.9, 3.5, 6, 8].forEach(x => tick(kOf(x), M.RARC, M.RMIN, 0.024));
  [1.5, 2.5, 5, 10].forEach(x => tick(kOf(x), M.RARC, M.RMED, 0.03));
  [[0, 0], [k13, 1], [0.5, 0], [k3, 1], [kOf(4), 0], [1, 1]].forEach(([k, deep]) => tick(k, deep ? M.RBAND : M.RARC - 0.018, M.RMAJ, 0.052));
  // numerals, upright, set just outside their tick
  const px0 = sizeFor(g, 0.5 * S), SX = 0.86; g.fillStyle = INK;
  const place = (k, hw, hh) => { const p = phiOf(k), r = M.RMAJ + 0.11 + (hw * Math.abs(Math.sin(p)) + hh * Math.abs(Math.cos(p))) / S; return pol(p, r); };
  [['1×', 0], ['1.3×', k13], ['2×', 0.5], ['3×', k3], ['4×', kOf(4)]].forEach(([t, k]) => { const [hw, hh] = measure(g, t, px0, SX), [x, y] = place(k, hw, hh); numeral(g, t, X(x), Y(y), px0, SX); });
  { const a = 0.41 * S, [x, y] = place(1, a, 0.2 * S); g.strokeStyle = INK; infinity(g, X(x), Y(y), a, 0.088 * S); }
  return asTex(cv, aniso);
}

/* ---------- the k strip: a backlit window under the top scale ---------- */
export const STRIP = { YB: -0.32 };
export function makeStrip(px, aniso) {
  const W = 2 * M.SOUT, H = M.SOUT - STRIP.YB, S = px / W;
  const draw = (lit) => {
    const [cv, g] = canvas(px, px * H / W), X = (x) => (x + M.SOUT) * S, Y = (y) => (M.SOUT - y) * S, cx = X(0), cy = Y(0);
    const P = (phi, r) => [X(r * Math.sin(phi)), Y(r * Math.cos(phi))], A = (k) => phiOf(k) - Math.PI / 2;
    if (lit) {
      g.fillStyle = '#c9944f'; g.fillRect(0, 0, cv.width, cv.height);
      // two lamps behind the celluloid: uneven, the way a real dial lights
      for (const ph of [-40 * DEG, 40 * DEG, 0]) { const [x, y] = P(ph, 2.12), q = g.createRadialGradient(x, y, 0, x, y, (ph ? 1.75 : 1.2) * S); q.addColorStop(0, ph ? 'rgba(255,236,196,0.95)' : 'rgba(255,226,180,0.5)'); q.addColorStop(0.55, 'rgba(250,208,150,0.4)'); q.addColorStop(1, 'rgba(240,190,130,0)'); g.fillStyle = q; g.fillRect(0, 0, cv.width, cv.height); }
    } else { g.fillStyle = '#8a8170'; g.fillRect(0, 0, cv.width, cv.height); }
    const ink = lit ? '#0a0806' : '#5f5749';
    // the end zone
    g.beginPath(); g.arc(cx, cy, M.SOUT * S, A(M.HOT0), A(1)); g.arc(cx, cy, 2.3 * S, A(1), A(M.HOT0), true); g.closePath(); g.fillStyle = lit ? PAL.hot : '#8b5a40'; g.fill();
    g.strokeStyle = ink; g.fillStyle = ink; g.lineCap = 'butt';
    g.lineWidth = 0.042 * S; g.beginPath(); g.arc(cx, cy, M.SARC * S, A(0), A(1)); g.stroke();
    const tick = (k, r1, w) => { const a = P(phiOf(k), M.SARC + 0.02), b = P(phiOf(k), r1); g.lineWidth = w * S; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); };
    for (let i = 0; i <= 20; i++) { const k = i / 20; if (i % 5 === 0) tick(k, M.SMAJ, 0.052); else if (i % 2 === 0) tick(k, M.SMED, 0.036); else tick(k, M.SMIN, 0.03); }
    // numerals sit beside their long tick, on the clockwise side; the legend k sits before the zero
    const px0 = sizeFor(g, 0.46 * S), SX = 0.88;
    const beside = (t, k, side, px) => { const p = phiOf(k), [hw, hh] = measure(g, t, px, SX), off = side * (0.1 * S + hw * Math.abs(Math.cos(p)) + hh * Math.abs(Math.sin(p))), [x, y] = P(p, M.SLAB); numeral(g, t, x + Math.cos(p) * off, y + Math.sin(p) * off, px, SX); };
    [['0', 0], ['.25', 0.25], ['.5', 0.5], ['.75', 0.75], ['1', 1]].forEach(([t, k]) => beside(t, k, 1, px0));
    beside('k', 0, -1, sizeFor(g, 0.5 * S));
    // the cut edge of the window in the card: a soft dark rim
    g.lineWidth = 0.05 * S; g.strokeStyle = lit ? 'rgba(40,22,8,0.55)' : 'rgba(20,16,10,0.5)';
    g.beginPath(); g.arc(cx, cy, (M.SOUT - 0.012) * S, -M.SEND - Math.PI / 2, M.SEND - Math.PI / 2); g.stroke();
    g.beginPath(); g.arc(cx, cy, (M.SIN + 0.012) * S, -M.SEND - Math.PI / 2, M.SEND - Math.PI / 2); g.stroke();
    const t = asTex(cv, aniso); t.repeat.set(1, W / H); t.offset.set(0, -(M.SOUT + STRIP.YB) / H); return t;
  };
  return { map: draw(false), glow: draw(true) };
}

/* ---------- the rod position plate: engraved, paint filled ---------- */
export function makeSlideFace(pxH, aniso) {
  const S = pxH / SL.H, w = SL.W * S, [cv, g] = canvas(w, pxH), [sc, q] = canvas(w, pxH);
  const X = (x) => (x + SL.W / 2) * S, Y = (y) => (SL.H / 2 - y) * S, yOf = (v) => SL.Y0 + (SL.Y1 - SL.Y0) * v / 100;
  const marks = (c, ox, oy) => {
    c.save(); c.translate(ox, oy);
    for (let v = 0; v <= 100; v += 5) { const major = v % 25 === 0, h = (major ? 0.062 : 0.036) * S, len = (major ? 0.56 : 0.3) * S; c.fillRect(X(SL.XT), Y(yOf(v)) - h / 2, len, h); }
    const px0 = sizeFor(c, 0.6 * S);
    [0, 25, 50, 75, 100].forEach(v => numeral(c, String(v), X(SL.XN), Y(yOf(v)), px0, 0.9, 'left'));
    // caption, fitted to the plate
    let cp = 0.5 * S; c.font = DISPLAY(cp, 700); const cw = c.measureText('rod withdrawn, %').width; cp *= Math.min(1, 3.75 * S / cw);
    c.font = DISPLAY(cp, 700); c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.fillText('rod withdrawn, %', X(0), Y(SL.YC) + cp * 0.3);
    c.restore();
  };
  const d = 0.017 * S, lx = 0.4, ly = 0.92;                     // light comes from above and a little left
  // scratch layer: the paint in the groove, with the wall nearest the light in shadow
  q.fillStyle = '#6a6558'; marks(q, 0, 0);
  q.globalCompositeOperation = 'source-atop'; q.fillStyle = '#ece6d6'; marks(q, lx * d, ly * d);
  q.globalCompositeOperation = 'source-over';
  // main: the far lip of each groove catches a thin line of light, then the paint goes on top
  g.fillStyle = 'rgba(150,148,140,0.42)'; marks(g, lx * d * 0.62, ly * d * 0.62);
  g.drawImage(sc, 0, 0);
  return asTex(cv, aniso);
}

/* ---------- tileable noise from a sum of random plane waves with whole-number wave vectors ---------- */
function waveField(N, r, count, k0, spread, out) {
  const TAU = Math.PI * 2, h = out || new Float32Array(N * N), cx = new Float32Array(N), sx = new Float32Array(N), cy = new Float32Array(N), sy = new Float32Array(N); let pow = 0;
  for (let n = 0; n < count; n++) {
    const a = r() * Math.PI, kk = k0 * (1 - spread / 2 + spread * r()), m = Math.round(kk * Math.cos(a)), l = Math.round(kk * Math.sin(a)), ph = r() * TAU, amp = 0.6 + 0.8 * r();
    if (!m && !l) continue; pow += amp * amp / 2;
    for (let i = 0; i < N; i++) { const u = TAU * i / N; cx[i] = Math.cos(m * u + ph); sx[i] = Math.sin(m * u + ph); cy[i] = Math.cos(l * u); sy[i] = Math.sin(l * u); }
    for (let y = 0, o = 0; y < N; y++) { const c = cy[y] * amp, q = sy[y] * amp; for (let x = 0; x < N; x++, o++) h[o] += cx[x] * c - sx[x] * q; }
  }
  const il = 1 / Math.sqrt(pow || 1); for (let i = 0; i < N * N; i++) h[i] *= il;      // unit variance
  return h;
}
const dataTex = (data, N, aniso = 1) => { const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.UnsignedByteType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = aniso; t.needsUpdate = true; return t; };

/* ---------- crackle (wrinkle) paint: a labyrinth of ridges with one wavelength, so it reads as paint and not as noise ---------- */
export function makeCrackle(N, aniso, seed = 7) {
  const r = rng(seed), h = waveField(N, r, 46, 30, 0.34), H = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) { const t = Math.min(1, Math.max(0, (h[i] + 0.85) / 1.5)); H[i] = t * t * (3 - 2 * t); }   // wide rounded ridges, narrow creases
  const fine = waveField(N, r, 26, 84, 0.5); for (let i = 0; i < N * N; i++) H[i] += 0.07 * fine[i];                        // orange peel on top
  const nrm = new Uint8Array(N * N * 4), orm = new Uint8Array(N * N * 4), K = 2.6;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const o = y * N + x, dx = (H[y * N + (x + 1) % N] - H[y * N + (x + N - 1) % N]) * 0.5 * K, dy = (H[((y + 1) % N) * N + x] - H[((y + N - 1) % N) * N + x]) * 0.5 * K, il = 1 / Math.hypot(dx, dy, 1);
    nrm[o * 4] = (-dx * il * 0.5 + 0.5) * 255; nrm[o * 4 + 1] = (-dy * il * 0.5 + 0.5) * 255; nrm[o * 4 + 2] = (il * 0.5 + 0.5) * 255; nrm[o * 4 + 3] = 255;
    const t = Math.min(1, Math.max(0, H[o]));
    orm[o * 4] = (0.38 + 0.62 * t) * 255; orm[o * 4 + 1] = (0.78 - 0.3 * t) * 255; orm[o * 4 + 2] = 0; orm[o * 4 + 3] = 255;   // occlusion in the creases, ridges worn smoother
  }
  return { normal: dataTex(nrm, N, aniso), orm: dataTex(orm, N, aniso) };
}

/* ---------- soft blotches: handling marks on metal, dust and wear on paint. lo..hi in every channel ---------- */
export function makeSmudge(N, seed, lo, hi, k0 = 3.4) {
  const r = rng(seed), f = waveField(N, r, 16, k0, 0.9), g = waveField(N, r, 14, k0 * 3.1, 0.7), d = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) { const v = 0.5 + 0.5 * Math.tanh(0.9 * f[i] + 0.35 * g[i]), c = (lo + (hi - lo) * v) * 255; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = c; d[i * 4 + 3] = 255; }
  return dataTex(d, N, 4);
}

/* ---------- fine concentric turning marks for lathe-cut brass (a 1 x N bump strip along the profile) ---------- */
export function makeTurning(N = 256, seed = 3) {
  const r = rng(seed), d = new Uint8Array(4 * N * 4);
  for (let i = 0; i < N; i++) { const v = 128 + (r() - 0.5) * 150 + Math.sin(i * 1.9) * 30; for (let x = 0; x < 4; x++) { const o = (i * 4 + x) * 4; d[o] = d[o + 1] = d[o + 2] = Math.max(0, Math.min(255, v)); d[o + 3] = 255; } }
  const t = new THREE.DataTexture(d, 4, N, THREE.RGBAFormat, THREE.UnsignedByteType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
