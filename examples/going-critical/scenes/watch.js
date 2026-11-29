// watch: the far wall of the control room. Six round instruments, one for each number to keep watching.
// Beat 0 lights them one by one and swings each needle to its true place on its own scale. Beat 1 puts the room lights out.
//
// How it is drawn: one full-screen shader lights the wall, the bezels, the cards, the needles and their shadows.
// The printed parts (scale marks on the cards, the three lines of type under each dial) are drawn with canvas 2D at
// exactly one texel per screen pixel, so the type is as crisp as DOM text. The camera does not drift here for that reason.
// When the closing copy needs more room than the first beat leaves, beat 1 pulls back: a second sheet is drawn at the
// smaller size and the shader fades from one to the other while it moves.
import * as THREE from 'three';
import { CONTENT, GAUGES } from '../content.js';
import { ss, lerp, clamp, ease, FONT } from '../engine/kit.js';

const TXT = GAUGES.map(g => g.map(t => t.replace(/&amp;/g, '&')));

/* ---------- the dial face, shared by the canvas art and the shader ---------- */
const RC = 0.84;                       // card radius as a share of the bezel radius
const PIVY = 0.40, RA = 1.10;          // needle pivot below the card centre, and scale radius, both in card radii
const TH = 50 * Math.PI / 180;         // the scale sweeps 50 degrees each side of straight up
const F_REST = -0.03, F_PEG = 1.03;    // where a needle leans on the left and right stop pins, as a share of the sweep
const kOf = (x) => 1 - 1 / x;          // the panel's mapping: a speed-up of x sits at k = 1 - 1/x along the arc
const range = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));
// f: true needle position along its scale. ticks: [position, 2 major | 1 mid | 0 minor]. marks: the printed end marks.
const DIALS = [
  { f: kOf(2), ticks: [[1, 2], [1.25, 0], [1.5, 1], [1.75, 0], [2, 2], [2.5, 1], [3, 2], [3.5, 0], [4, 2]].map(([x, k]) => [kOf(x), k]), marks: [[0, '1×', 'L'], [kOf(4), '4×', 'M']] },
  { f: 0.26, ticks: range(11, i => [i / 10, i % 5 === 0 ? 2 : 0]), marks: [[0, '0', 'L'], [1, '100', 'R']] },
  { f: 1, peg: true, ticks: range(9, i => [i / 8, i % 4 === 0 ? 2 : i % 2 === 0 ? 1 : 0]), marks: [[0, '0', 'L'], [1, '16 h', 'R']] },
  { f: 828 / 1000, ticks: range(11, i => [i / 10, i % 5 === 0 ? 2 : 0]), marks: [[0, '0', 'L'], [1, '1,000', 'R']] },
  { f: 105 / 150, ticks: range(16, i => [i / 15, i % 5 === 0 ? 2 : 0]), marks: [[0, '0', 'L'], [1, '150', 'R']] },
  { f: (2027 - 2026) / 4, ticks: range(9, i => [i / 8, i % 2 === 0 ? 2 : 0]), marks: [[0, '2026', 'L'], [1, '2030', 'R']] },
];

/* ---------- timing of beat 0 ---------- */
const DUR0 = 6.6, DUR1 = 3.6, T_FIRST = 0.25, T_STEP = 0.92, T_NEEDLE = 0.14;
const W0 = 8, ZETA = 0.5, WD = W0 * Math.sqrt(1 - ZETA * ZETA);
// a needle let go at u = 0: it swings past its mark once and settles
const spring = (u) => u <= 0 ? 0 : 1 - Math.exp(-ZETA * W0 * u) * (Math.cos(WD * u) + ZETA * W0 / WD * Math.sin(WD * u));
const U_ARRIVE = (Math.PI - Math.acos(ZETA)) / WD;                  // first time it reaches its mark
const PEG_PUSH = 1.14;                                              // the pegged needle is driven past its stop
const U_PEG = (() => { const want = (F_PEG - F_REST) / (PEG_PUSH - F_REST); let a = 0, b = U_ARRIVE; for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (spring(m) < want) a = m; else b = m; } return (a + b) / 2; })();
function needleAt(d, u) {
  if (u <= 0) return F_REST;
  if (!d.peg) return F_REST + (d.f - F_REST) * spring(u);
  if (u < U_PEG) return F_REST + (PEG_PUSH - F_REST) * spring(u);
  const v = u - U_PEG; return F_PEG - 0.055 * Math.abs(Math.sin(15 * v)) * Math.exp(-6.5 * v);   // a short bounce off the pin
}

const font = (w, size, fam) => `${w} ${size.toFixed(2)}px ${FONT[fam]}`;
function wrap(g, text, f, maxW) {
  g.font = f; if (g.measureText(text).width <= maxW) return [text];
  const words = text.split(' '); let best = null;
  for (let i = 1; i < words.length; i++) { const a = words.slice(0, i).join(' '), b = words.slice(i).join(' '), m = Math.max(g.measureText(a).width, g.measureText(b).width); if (m <= maxW && (!best || m < best.m)) best = { m, v: [a, b] }; }
  if (best) return best.v;
  const out = []; let cur = '';
  for (const wd of words) { const t = cur ? cur + ' ' + wd : wd; if (!cur || g.measureText(t).width <= maxW) cur = t; else { out.push(cur); cur = wd; } }
  out.push(cur); return out;
}

/* ---------- where the copy will sit, so the grid can stay clear of it ---------- */
// Lays out each beat's copy in a hidden box that uses the page's own type styles, then reads back where its top edge
// and its lines of text will be. Returns null if the page is not what this expects; the layout then uses safe guesses.
const TAGS = { c: 'Confirmed', s: 'Supported', m: 'My read' };
function copyInfo(ch, portrait) {
  try {
    const bar = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--bar')) || (portrait ? 84 : 46);
    const host = document.createElement('div'); host.setAttribute('aria-hidden', 'true');
    host.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:0;overflow:hidden;visibility:hidden;pointer-events:none';
    document.body.appendChild(host);
    const out = CONTENT.watch.map(b => {
      const copy = document.createElement('div'), chip = document.createElement('div');
      copy.style.cssText = 'position:absolute;left:var(--gut);right:var(--gut);top:0;max-width:min(760px,100%)';
      copy.innerHTML = (b.kicker ? `<p class="kicker">${b.kicker}</p>` : '') + `<h1>${b.head}</h1>` + (b.body ? `<div class="body">${b.body}</div>` : '');
      chip.style.cssText = 'position:absolute;left:var(--gut);right:var(--gut);top:0;display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;font-family:var(--mono);font-size:clamp(10.5px,.88vw,12.5px);line-height:1.35;max-width:min(980px,100%)';
      chip.innerHTML = b.chip ? `<span class="tag ${b.chip.tag}">${TAGS[b.chip.tag] || ''}</span><span>${b.chip.why}</span>` : '';
      host.append(copy, chip);
      const top = ch - (bar + 14 + chip.offsetHeight + (portrait ? 16 : 22)) - copy.offsetHeight, base = copy.getBoundingClientRect(), rects = [];
      for (const el of copy.children) { const r = document.createRange(); r.selectNodeContents(el); for (const q of r.getClientRects()) rects.push({ x0: q.left, x1: q.right, y0: q.top - base.top + top, y1: q.bottom - base.top + top }); }
      copy.remove(); chip.remove(); return { top, rects };
    });
    host.remove();
    return out.every(o => o.top > 0 && o.top < ch) ? out : null;
  } catch (e) { return null; }
}

/* ---------- the page's dark gradient ---------- */
// The page lays a dark gradient over the picture so the copy reads. Where it reaches the grid, the lit parts of that
// instrument are lifted to match, so the six stay evenly bright. The gradient is read from the page, not assumed.
function readShade() {
  try {
    const bg = getComputedStyle(document.querySelector('#shade')).backgroundImage, parts = [], out = [];
    let depth = 0, start = 0;
    for (let i = 0; i < bg.length; i++) { if (bg[i] === '(') depth++; else if (bg[i] === ')' && --depth === 0) { parts.push(bg.slice(start, i + 1).replace(/^[\s,]+/, '')); start = i + 1; } }
    for (const part of parts) {
      const m = /^(radial|linear)-gradient\(([\s\S]*)\)$/.exec(part); if (!m) continue;
      const args = []; let cur = ''; depth = 0;
      for (const c of m[2]) { if (c === '(') depth++; if (c === ')') depth--; if (c === ',' && depth === 0) { args.push(cur.trim()); cur = ''; } else cur += c; }
      args.push(cur.trim());
      const stops = []; let head = '';
      for (const a of args) { const c = /rgba?\(([^)]*)\)\s*([\d.]+)%/.exec(a); if (c) { const v = c[1].split(/[,\s/]+/).filter(Boolean).map(Number); stops.push([+c[2] / 100, v.length > 3 ? v[3] : 1]); } else if (!stops.length) head = a; }
      if (stops.length < 2) continue;
      if (m[1] === 'radial') { const h = /([\d.]+)%\s+([\d.]+)%\s+at\s+([\d.]+)%\s+([\d.]+)%/.exec(head); if (h) out.push({ rx: +h[1] / 100, ry: +h[2] / 100, cx: +h[3] / 100, cy: +h[4] / 100, stops }); }
      else if (!head || /^(180deg|to bottom)$/.test(head)) out.push({ stops });
    }
    return out;
  } catch (e) { return []; }
}
// how much of the picture shows through at a point (x, y as shares of the frame, y down)
function through(shade, x, y) {
  let T = 1;
  for (const g of shade) {
    const t = g.rx ? Math.hypot((x - g.cx) / g.rx, (y - g.cy) / g.ry) : y, st = g.stops; let a = st[0][1];
    for (let i = 1; i < st.length; i++) if (t >= st[i - 1][0]) a = t >= st[i][0] ? st[i][1] : lerp(st[i - 1][1], st[i][1], (t - st[i - 1][0]) / Math.max(1e-6, st[i][0] - st[i - 1][0]));
    T *= 1 - a;
  }
  return T;
}
const liftFor = (T, cap) => Math.min(Math.pow(1 / Math.max(T, 0.3), 2.3), cap);   // type is capped low: lifted further it would bloom and go soft

/* ---------- layout, in CSS pixels with y down ---------- */
// The type sits under each dial. Only when the frame is too short for that to stay readable (a phone on its side)
// does the type move beside the dial instead.
const RESERVE = 0.96;                  // room under the grid for the seam, the conduit and the counter box, in dial diameters
function plan(cw, ch, portrait, copy, g) {
  const cols = portrait ? 2 : 3, rows = portrait ? 3 : 2;
  const gut = clamp(cw * 0.052, 18, 88), mx = portrait ? Math.max(10, cw * 0.028) : Math.max(14, gut * 0.5);
  const top = Math.max(10, ch * (portrait ? 0.016 : 0.032)), avail = cw - 2 * mx;
  const wOf = (t, f) => { g.font = f; return g.measureText(t).width; };
  // yGrid: the lowest the type may reach. yAll: the lowest the counter box under it may reach.
  const fit = (side, yGrid, yAll, k = 1) => {
    for (let D = Math.min(avail / cols * (side ? 0.5 : 0.72), (yGrid - top) / rows); D > 14; D -= 0.5) {
      const fv = (side ? 0.33 : 0.30) * D, fl = Math.max(11 * k, (side ? 0.128 : 0.15) * D), fs = Math.max(9.5 * k, (side ? 0.104 : 0.122) * D);
      const fV = font(800, fv, 'display'), fL = font(500, fl, 'display'), fS = font(500, fs, 'mono');
      const wide = Math.max(...TXT.map(t => Math.max(wOf(t[0], fV), wOf(t[1], fL), wOf(t[2], fS))));
      const pitch = portrait || side ? avail / cols : Math.min(avail / cols, Math.max(2.4 * D, wide + 0.55 * D));
      const tw = side ? pitch - D * 1.30 : pitch - Math.max(8, 0.16 * D);
      if (tw < 24 || TXT.some(t => wOf(t[0], fV) > tw || wOf(t[2], fS) > tw)) continue;
      const lines = TXT.map(t => wrap(g, t[1], fL, tw));
      if (lines.some(l => l.length > 3)) continue;
      const lhL = 1.2 * fl, gap = Math.max(7, (side ? 0.2 : 0.14) * D), x0 = (cw - cols * pitch) / 2;
      let y = top; const cells = [];
      for (let r = 0; r < rows; r++) {
        let rowBottom = 0;
        for (let c = 0; c < cols; c++) {
          const i = r * cols + c, n = lines[i].length;
          const below = 0.27 * fv + 0.76 * fl + (n - 1) * lhL + 0.32 * fl + 1.05 * fs;       // value baseline to source baseline
          if (side) {
            const block = 0.72 * fv + below + 0.3 * fs, rowH = Math.max(D, ...lines.slice(r * cols, r * cols + cols).map(l => block + (l.length - n) * lhL));
            const yV = y + rowH / 2 - block / 2 + 0.72 * fv;
            cells.push({ cx: x0 + c * pitch + D * 0.56, cy: y + rowH / 2, tx: x0 + c * pitch + D * 1.2, top: y, yV, yL: yV + 0.27 * fv + 0.76 * fl, yS: yV + below, bottom: y + rowH, lines: lines[i], row: r, mid: x0 + (c + 0.5) * pitch });
          } else {
            const yV = y + D * 1.10 + 0.72 * fv;
            cells.push({ cx: x0 + (c + 0.5) * pitch, cy: y + D / 2, tx: x0 + (c + 0.5) * pitch, top: y, yV, yL: yV + 0.27 * fv + 0.76 * fl, yS: yV + below, bottom: yV + below + 0.32 * fs, lines: lines[i], row: r, mid: x0 + (c + 0.5) * pitch });
          }
          rowBottom = Math.max(rowBottom, cells[i].bottom);
        }
        y = rowBottom + gap;
      }
      const bottom = y - gap;
      if (bottom <= yGrid && bottom + RESERVE * D <= yAll) return { D, fv, fl, fs, lhL, pitch, x0, cells, bottom, cols, rows, side };
    }
    return null;
  };
  const best = (yGrid, yAll) => {
    for (const k of [1, 0.85, 0.7, 0.5, 0.3]) {                 // k relaxes the smallest type size on very small frames
      const a = fit(false, yGrid, yAll, k); if (a && (portrait || a.D >= 70)) return a;
      const b = portrait ? null : fit(true, yGrid, yAll, k); if (a || b) return b && (!a || b.D > a.D * 1.25) ? b : a;
    }
    return null;
  };
  // under the grid: a seam, the conduit, and the counter box on it
  const under = (L) => { L.seamY = L.bottom + 0.24 * L.D; L.condY = L.seamY + 0.42 * L.D; L.lampX = portrait ? cw * 0.8 : Math.min(L.x0 + (L.cols + 0.42) * L.pitch, cw - mx - 0.75 * L.D); return L; };
  const boxHits = (L, z, rects) => { const x = cw / 2 + (L.lampX - cw / 2) * z, y = top + (L.condY - top) * z, hw = 0.30 * L.D * z + 12, hh = 0.22 * L.D * z + 8; return rects.some(r => r.x1 > x - hw && r.x0 < x + hw && r.y1 > y - hh && r.y0 < y + hh); };
  const frac = ch * (portrait ? 0.5 : 0.55), t0 = copy ? copy[0].top - 8 : Infinity, t1 = copy ? copy[1].top - 8 : ch * (portrait ? 0.5 : 0.46), r1 = copy ? copy[1].rects : null;
  const air = Math.max(10, ch * 0.022);
  let L = under(best(frac, t0) || best(ch * 0.9, Infinity) || best(ch * 9, Infinity)), z = 1;
  // Beat 1: the copy is taller. The type must end above it, and the counter box must not sit on a line of it.
  const zFor = (L, withBox) => Math.min(1, (t1 - top) / ((withBox ? L.condY + 0.24 * L.D : L.bottom + air) - top));
  const hits = (L, z) => r1 ? boxHits(L, z, r1) : portrait;
  z = zFor(L, false); if (hits(L, z)) z = zFor(L, true);
  if (z < 1 && z > 0.94) {                                   // nearly fits: make the first layout a touch smaller instead of moving the camera
    let L2 = best(Math.min(frac, t1 - air), t0); if (L2 && hits(under(L2), 1)) L2 = best(Math.min(frac, t1 - air), Math.min(t0, t1));
    if (L2) { L = under(L2); z = 1; }
  }
  z = Math.max(z, 0.5);
  return { ...L, z, top, ax: cw / 2, portrait, cw, ch };
}

/* ---------- the printed sheet: R = ink on the cards, G = the value, B = the two small lines ---------- */
function drawDial(g, d, cx, cy, R, pxr) {
  const Rc = R * RC, px0 = cx, py0 = cy + PIVY * Rc, ra = RA * Rc;
  const A = (f) => -TH + 2 * TH * f, P = (f, r) => [px0 + Math.sin(A(f)) * r, py0 - Math.cos(A(f)) * r];
  g.strokeStyle = g.fillStyle = '#f00'; g.lineCap = 'butt';
  g.lineWidth = Math.max(1, 0.024 * Rc); g.beginPath(); g.arc(px0, py0, ra, -Math.PI / 2 - TH, -Math.PI / 2 + TH); g.stroke();
  for (const [f, k] of d.ticks) {
    const len = (k === 2 ? 0.125 : k === 1 ? 0.09 : 0.058) * Rc; g.lineWidth = Math.max(1, (k === 2 ? 0.036 : 0.022) * Rc);
    const a = P(f, ra + 0.012 * Rc), b = P(f, ra - len); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
  }
  for (const f of [-0.055, 1.055]) { const p = P(f, 0.97 * Rc); g.beginPath(); g.arc(p[0], p[1], Math.max(1.1, 0.032 * Rc), 0, 7); g.fill(); }   // stop pins
  // end marks: beside the hub, clear of the needle's sweep, so a needle never lies across a number
  g.textBaseline = 'alphabetic';
  for (const [f, text, how] of d.marks) {
    let nf = Math.max(0.26 * Rc, 8.5 * pxr); g.font = font(600, nf, 'display');
    const fitW = how === 'M' ? 0.5 * Rc : 0.58 * Rc, tw0 = g.measureText(text).width;
    if (tw0 > fitW) { nf = Math.max(nf * fitW / tw0, 6.5 * pxr); g.font = font(600, nf, 'display'); }
    const cap = 0.72 * nf;
    if (how === 'M') {
      const a = A(f), tw = g.measureText(text).width, p = P(f, ra - 0.195 * Rc - 0.5 * (tw * Math.abs(Math.sin(a)) + cap * Math.cos(a)));
      g.textAlign = 'center'; g.fillText(text, p[0], p[1] + cap / 2);
    } else { g.textAlign = how === 'L' ? 'left' : 'right'; g.fillText(text, cx + (how === 'L' ? -0.83 : 0.83) * Rc, cy + 0.31 * Rc + cap / 2); }
  }
}
function paint(cv, tex, L, z, W, H, pxr) {
  if (cv.width !== W || cv.height !== H) { tex.dispose(); cv.width = W; cv.height = H; }
  const g = cv.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  const X = (x) => (L.ax + (x - L.ax) * z) * pxr, Y = (y) => (L.top + (y - L.top) * z) * pxr, S = z * pxr;
  const track = (v) => { try { g.letterSpacing = v.toFixed(2) + 'px'; } catch (e) { /* older browsers */ } };
  g.globalCompositeOperation = 'lighter';
  L.cells.forEach((c, i) => {
    track(0); drawDial(g, DIALS[i], X(c.cx), Y(c.cy), L.D / 2 * S, pxr);
    g.textAlign = L.side ? 'left' : 'center'; g.textBaseline = 'alphabetic'; const tx = Math.round(X(c.tx));
    g.fillStyle = '#0f0'; g.font = font(800, L.fv * S, 'display'); track(-0.02 * L.fv * S); g.fillText(TXT[i][0], tx - (L.side ? 0.03 * L.fv * S : 0), Math.round(Y(c.yV)));
    g.fillStyle = '#00f'; g.font = font(500, L.fl * S, 'display'); track(0.01 * L.fl * S); c.lines.forEach((t, k) => g.fillText(t, tx, Math.round(Y(c.yL + k * L.lhL))));
    g.fillStyle = 'rgb(0,0,196)'; g.font = font(500, L.fs * S, 'mono'); track(0.02 * L.fs * S); g.fillText(TXT[i][2], tx, Math.round(Y(c.yS)));
  });
  track(0); tex.needsUpdate = true;
}

/* ---------- the wall ---------- */
const FRAG = /* glsl */`
uniform sampler2D tA,tB;
uniform vec2 uRes,uAnchor;
uniform float uZoom,uZ1,uMixB,uT,uRoom,uGlow,uTextK,uU,uRef;
uniform vec4 uG[6];      // dial: centre x, y, bezel radius, how far its own lamp is on
uniform vec4 uNd[6];     // needle angle from straight up, how far its type is lit
uniform vec4 uCell[6];   // the rectangle that holds a dial and its type: centre, half size
uniform vec4 uLamp[3];   // the practical lamps above the frame: x, y, distance from the wall, brightness
uniform vec4 uCL;        // counter lamp: x, 1 if a conduit drops from it, lens radius, brightness
uniform vec4 uWall;      // seam x0, seam pitch, horizontal seam y, conduit y
uniform vec3 uRowY;      // dial centre heights: the screws sit level with them
uniform vec2 uDark;      // below .x the wall is left dark, above .y it takes the full light
const float RC=.84;
const vec2 PIV=vec2(0.,-.336);
const vec3 TUNG=vec3(1.,.70,.40), GLO=vec3(1.,.79,.55);
float sat(float x){ return clamp(x,0.,1.); }
float cov(float d,float px){ return sat(.5-d/px); }                       // coverage of a shape from its signed distance
float box(vec2 p,vec2 b,float r){ vec2 d=abs(p)-b+r; return length(max(d,0.))+min(max(d.x,d.y),0.)-r; }
float roomE(vec2 w,out vec3 L){
  float e=0.; vec3 acc=vec3(0.,.6,.8)*1e-3;
  for(int i=0;i<3;i++){ vec4 l=uLamp[i]; vec3 v=vec3(l.xy-w,l.z)/uRef; float d2=dot(v,v); vec3 n=v*inversesqrt(d2);
    float c=dot(-n,vec3(0.,-.9285,-.3714));                               // shaded lamps aimed down the wall
    float ei=l.w*smoothstep(.62,.94,c)*n.z/(d2+.05); e+=ei; acc+=n*ei; }
  L=normalize(acc); return e; }
float needleSD(vec2 p,float a,float pq){
  vec2 d=vec2(sin(a),cos(a)), n=vec2(d.y,-d.x); vec2 r=p-PIV; float t=dot(r,d), s=abs(dot(r,n));
  float hw=max(mix(.020,.0055,sat(t/.90)),.55*pq);
  float body=max(s-hw,max(t-.90,-t-.05));
  float tail=max(s-max(.032,.8*pq),max(t+.035,-t-.175));
  return min(body,tail); }
void main(){
  vec2 f=gl_FragCoord.xy; vec2 w=uAnchor+(f-uAnchor)/uZoom; float px=1./uZoom;
  vec3 lay=mix(texture2D(tA,w/uRes).rgb,texture2D(tB,(uAnchor+(w-uAnchor)*uZ1)/uRes).rgb,uMixB);
  vec3 L; float E0=roomE(w,L);
  float E=E0*mix(.14,1.,smoothstep(uDark.x,uDark.y,w.y))*uRoom;
  vec3 warm=mix(vec3(1.,.46,.18),TUNG,smoothstep(0.,.5,uRoom));           // a dimmed filament runs redder
  float shade=smoothstep(uDark.x,uDark.y,w.y);
  vec3 amb=vec3(.50,.72,1.)*mix(.06,.27,1.-uRoom)*(.18+.82*shade)*(.75+.25*sin(w.x/uRes.x*2.6+.4));   // cool night fill: the eye opens up as the lamps go down
  vec3 Hh=normalize(L+vec3(0.,0.,1.));

  // ---- the wall: dark enamel over steel panels
  vec2 tp=w/uU;
  float m=fbm(tp*.5+3.1), fine=vnoise(tp*24.), fine2=vnoise(tp*57.+7.3);
  float m2=fbm(tp*vec2(.9,.22)+11.7);
  vec3 alb=vec3(.027,.034,.034)*(.55+.55*m+.45*m2)*(.9+.2*fine);
  vec3 col=alb*(E*warm+amb)+warm*E*pow(Hh.z,9.)*(.35+1.3*fine*fine2)*.010;
  float yy=w.y-uWall.z;
  float sxn=(w.x-uWall.x)/uWall.y+(yy<0.?.5:0.);
  float ds=(fract(sxn+.5)-.5)*uWall.y;
  float lw=max(.022*uU,.6*px);
  col*=1.-.78*max(cov(abs(ds)-lw,px),cov(abs(yy)-lw,px));
  col+=warm*E*.030*cov(abs(yy+lw*2.4)-lw*.8,px);                          // the lower lip of the seam catches the lamp
  // screws beside the seams
  { float sr=.068*uU; float best=uWall.z+(yy<0.?-1.:1.)*.34*uU;
    if(yy>0.){ for(int k=0;k<3;k++){ if(abs(w.y-uRowY[k])<abs(w.y-best)) best=uRowY[k]; } }
    vec2 sp=vec2(abs(ds)-.34*uU,w.y-best); float sd=length(sp);
    if(sd<sr*2.2){
      col*=1.-.55*(1.-smoothstep(sr*.8,sr*1.7,length(sp-vec2(0.,-sr*.45))));
      vec3 n=normalize(vec3(sp/sr*.8,1.));
      float a=hash12(vec2(floor(sxn+.5)*2.+step(0.,ds),floor(best)))*3.1416;
      float slot=cov(abs(dot(sp,vec2(cos(a),sin(a))))-sr*.16,px);
      vec3 hc=vec3(.17,.165,.15)*(warm*E*(.22+1.0*max(dot(n,L),0.))+amb*(.5+.5*n.y))+warm*E*pow(max(dot(n,Hh),0.),26.)*.30;
      hc*=1.-.75*slot;
      col=mix(col,hc,cov(sd-sr,px)); } }
  // conduit under the instruments, and the drop that feeds the counter
  { float chw=.105*uU; float cyc=w.y-uWall.w, cxc=w.x-uCL.x;
    col*=1.-.55*(1.-smoothstep(chw*.5,chw*2.6,abs(cyc+chw*1.3)))*step(uCL.x,w.x);
    float s=clamp(cyc/chw,-1.,1.); vec3 n=vec3(0.,s,sqrt(1.-s*s));
    vec3 steel=vec3(.21,.21,.20);
    vec3 pc=steel*(warm*E*(.10+.95*max(dot(n,L),0.))+amb*(.35+.5*n.z))+warm*E*pow(max(dot(n,Hh),0.),22.)*.32;
    float below=step(w.y,uWall.w)*uCL.y, right=step(uCL.x,w.x);
    s=clamp(cxc/chw,-1.,1.); n=vec3(s,0.,sqrt(1.-s*s));
    vec3 pd=steel*(warm*E*(.10+.95*max(dot(n,L),0.))+amb*(.35+.5*n.z));
    col=mix(col,pd,cov(abs(cxc)-chw,px)*below);
    col=mix(col,pc,cov(abs(cyc)-chw,px)*right); }
  // the counter: a small black box with one lamp
  { vec2 bp=w-vec2(uCL.x,uWall.w); vec2 bh=vec2(.60,.44)*uU; float bd=box(bp,bh,.07*uU);
    col*=1.-.6*(1.-smoothstep(-.03*uU,.24*uU,box(bp-vec2(0.,-.13*uU),bh,.07*uU)));
    float jr=uCL.z, jd=length(bp);
    vec3 bc=vec3(.034,.034,.033)*(.75+.6*fine)*(warm*(E*1.5+.05*uRoom)+amb*1.3);
    bc+=warm*(E+.04*uRoom)*.07*smoothstep(-.12*uU,-.02*uU,bd)*smoothstep(.2,1.,bp.y/bh.y);   // the top edge catches the lamps
    bc*=1.-.5*smoothstep(-.10*uU,-.01*uU,bd)*smoothstep(-.2,-1.,bp.y/bh.y);
    col=mix(col,bc,cov(bd,px));
    col+=HOT*uCL.w*(alb*20.+.010)/(1.+pow(jd/(jr*2.2),2.));              // its light on the box and the wall
    float rt=sat((jd-jr)/(jr*.55));
    vec3 ring=vec3(.80,.55,.25)*(warm*(E+.05*uRoom)*(.10+.7*smoothstep(-.3,.9,bp.y/jr)*sin(rt*3.1416))+amb*.1)+HOT*uCL.w*.7*(1.-rt)*(1.-rt);
    col=mix(col,ring,cov(jd-jr*1.55,px));
    float dome=sqrt(max(1.-jd*jd/(jr*jr),0.));
    vec3 lens=HOT*(.03+uCL.w*(1.1+4.6*dome*dome*dome))+vec3(1.,.9,.8)*(E*.08+.02*uRoom+.06*uCL.w)*pow(sat(1.-length(bp-vec2(-.30,.36)*jr)/(jr*.45)),2.);
    col=mix(col,lens,cov(jd-jr,px)); }

  // ---- the six instruments
  for(int i=0;i<6;i++){
    vec4 g=uG[i]; vec2 q=(w-g.xy)/g.z; float r=length(q);
    if(r<1.7){
      float pq=px/g.z, lit=g.w*uGlow, ang=uNd[i].x;
      col+=alb*GLO*vec3(1.2,.95,.78)*lit*5.5*exp(-max(r-1.,0.)*5.5)*smoothstep(1.7,1.25,r);       // spill from the lit dial
      col*=1.-.78*(1.-smoothstep(.93,1.30,length(q-vec2(-L.x*.12,-.16))));    // its shadow on the wall: the lamps are above
      if(r<1.+pq){
        vec3 gc; vec2 dir=q/max(r,1e-4);
        if(r>RC){
          float t=(r-RC)/(1.-RC);
          float sb=clamp(t/.58,0.,1.)*2.-1.;                                  // a rounded bead next to the glass
          float sl=t<.58?sb*1.45:.22+1.5*smoothstep(.84,1.,t);                // then a flatter flange with a rolled edge
          vec3 n=normalize(vec3(dir*sl,sqrt(max(1.-sb*sb*step(t,.58),.04))));
          vec3 Rf=reflect(vec3(0.,0.,-1.),n);
          float env=smoothstep(.05,.80,Rf.y); env*=env;                       // the lit ceiling, mirrored in the metal
          vec3 brass=vec3(.74,.48,.19);
          gc=brass*(warm*E*(.045+.10*max(dot(n,L),0.)+.34*env+1.6*pow(max(dot(n,Hh),0.),60.))+amb*(.03+.16*env));
          gc+=brass*GLO*lit*.55*smoothstep(.5,0.,t)*(.75-.25*dir.y);          // its own lamp on the inner slope
          gc*=.25+.75*smoothstep(0.,.10,t)*smoothstep(1.,.93,t);
          gc*=1.-.55*smoothstep(.07,0.,abs(t-.60));                           // the groove between bead and flange
        }else{
          float fib=vnoise(q*70.+float(i)*19.);
          vec3 paper=vec3(.88,.79,.60)*(.95+.07*fib)*(1.-.16*smoothstep(.40,RC,r));
          if(i==0){ vec2 rr=q-PIV; float rad=length(rr), an=atan(rr.x,rr.y);   // the end of the first scale is painted hot
            paper=mix(paper,vec3(1.,.13,.03),cov(abs(rad-.877)-.036,pq)*cov((.6981-an)*rad,pq)*cov((an-.8727)*rad,pq)); }
          paper=mix(paper,vec3(.035,.031,.028),pow(lay.r,.7));
          vec2 B=vec2(0.,.80); float db=length(q-B);                           // a small lamp hidden under the top of the bezel
          float own=lit*(.34+.66/(1.+2.2*db*db));
          float rim=1.-smoothstep(RC-.05,RC+.01,length(q+vec2(L.x*.08,.10)));
          const float kk=.085; vec2 qs=(q+B*kk)/(1.+kk);
          float nsh=1.-smoothstep(-.002,.030,min(needleSD(qs,ang,pq),length(qs-PIV)-.080)*(1.+kk));
          gc=paper*(warm*E*.10*rim*(1.-.5*nsh)+GLO*own*.92*(1.-.62*nsh)+amb*.12);
          vec3 nk=vec3(.020,.018,.016)*(.3+own+E*.2);
          gc=mix(gc,nk,cov(needleSD(q,ang,pq),pq));
          vec2 hp=q-PIV;
          vec3 hub=vec3(.05,.045,.04)*(.4+own*1.2+E*.3)+GLO*own*.22*pow(sat(1.-length(hp-vec2(-.02,.03))/.07),2.);
          gc=mix(gc,hub,cov(length(hp)-.078,pq));
          gc+=warm*E*.055*smoothstep(RC-.05,RC-.17,r)*smoothstep(-.02,.22,length(q-vec2(.10,-.15))-(RC-.21));   // glass: a soft crescent of the lit room
          gc+=warm*E*.045*cov(abs(r-(RC-.085))-.012,pq)*smoothstep(.35,.95,dir.y);
          gc*=1.-.8*smoothstep(RC-.04,RC-.005,r);
        }
        col=mix(col,gc,cov(r-1.,pq));
      }
    }
  }

  // ---- the type under each dial
  float tl=0.; for(int i=0;i<6;i++){ vec4 c=uCell[i]; vec2 d=abs(w-c.xy)-c.zw; tl=max(tl,uNd[i].y*step(max(d.x,d.y),0.)); }
  vec3 bone=vec3(.90,.85,.76);
  col=mix(col,bone*(.78*tl*uTextK+warm*E*.035),pow(lay.g,1.35));
  col=mix(col,bone*(.58*tl*uTextK+warm*E*.028),pow(lay.b,1.2));

  // ---- air: a little haze under the lamps, and dust drifting through it
  float mo=0.;
  for(int k=0;k<2;k++){ float fk=float(k), cs=uU*(2.6+1.7*fk); vec2 p=w/cs+vec2(uT*.010*(1.+fk*.7),-uT*.016)+fk*17.3; vec2 id=floor(p), fr=fract(p);
    vec2 h=hash22(id+fk*31.); vec2 c=.2+.6*h+.07*vec2(sin(uT*.31+h.x*6.3),cos(uT*.23+h.y*6.3));
    float rad=max(px*2.2,uU*(.045+.045*h.x));
    mo+=step(.58,hash12(id*1.7+3.1))*smoothstep(rad,0.,length((fr-c)*cs))*(.55+.45*sin(uT*.6+h.y*20.)); }
  float hz=0.; for(int i=0;i<3;i++){ vec4 l=uLamp[i]; vec2 d=(w-l.xy)/uRef; float dy=max(-d.y,0.), sg=.10+.40*dy; hz+=l.w*exp(-d.x*d.x/(sg*sg))*exp(-dy*1.5)/(.3+dy*2.4); }
  col+=warm*uRoom*(hz*.010+E0*(.003+.035*mo));
  gl_FragColor=vec4(col,1.);
}`;

export default {
  id: 'watch', title: 'Six needles', enterWith: 'fade',
  grade: { bloom: 0.55, threshold: 1.0, halation: 0.24, ca: 0.0002, vignette: 0.12, grain: 0.035, contrast: 1.05 },
  beats: CONTENT.watch.map((c, i) => ({ ...c, ...[{ delay: 0.5, dur: DUR0, hold: 3.5 }, { delay: 0.1, dur: DUR1, hold: 9 }][i] })),
  async create(ctx) {
    const faces = ['800 40px "Bricolage Grotesque"', '700 40px "Bricolage Grotesque"', '600 20px "Bricolage Grotesque"', '500 20px "Bricolage Grotesque"', '400 20px "Bricolage Grotesque"', '500 12px "JetBrains Mono"', '400 12px "JetBrains Mono"', '700 12px "JetBrains Mono"'];
    try { await Promise.race([Promise.all(faces.map(f => document.fonts.load(f, '0123×$%·&'))), new Promise(r => setTimeout(r, 1500))]); } catch (e) { /* fallback fonts */ }
    const cvA = document.createElement('canvas'), cvB = document.createElement('canvas'), scratch = document.createElement('canvas').getContext('2d');
    const mk = (cv) => { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter; return t; };
    const tA = mk(cvA), tB = mk(cvB);
    const v4 = (n) => Array.from({ length: n }, () => new THREE.Vector4());
    const P = ctx.pass(FRAG, { tA, tB, uRes: new THREE.Vector2(2, 2), uAnchor: new THREE.Vector2(), uZoom: 1, uZ1: 1, uMixB: 0, uT: 0, uRoom: 1, uGlow: 1, uTextK: 1, uU: 50, uRef: 300,
      uG: v4(6), uNd: v4(6), uCell: v4(6), uLamp: v4(3), uCL: new THREE.Vector4(), uWall: new THREE.Vector4(), uRowY: new THREE.Vector3(), uDark: new THREE.Vector2() });
    const u = P.u; let L = null, bw = 0, bh = 0, lastTau = 0, lifts = [];

    function build(w, h) {
      const el = ctx.renderer.domElement, cw = el.clientWidth || w, ch = el.clientHeight || h, pxr = w / cw, portrait = w / h < 0.8;
      L = plan(cw, ch, portrait, copyInfo(ch, portrait), scratch); bw = w; bh = h;
      paint(cvA, tA, L, 1, w, h, pxr); if (L.z < 1) paint(cvB, tB, L, L.z, w, h, pxr);
      u.tB.value = L.z < 1 ? tB : tA; u.uZ1.value = L.z;
      const Y = (y) => h - y * pxr, R = L.D / 2 * pxr, gridH = (L.bottom - L.top) * pxr;
      u.uRes.value.set(w, h); u.uAnchor.value.set(L.ax * pxr, Y(L.top)); u.uU.value = R; u.uRef.value = gridH;
      L.cells.forEach((c, i) => {
        u.uG.value[i].set(c.cx * pxr, Y(c.cy), R, 0);
        u.uCell.value[i].set(c.mid * pxr, Y((c.top + c.bottom) / 2), L.pitch / 2 * pxr, (c.bottom - c.top) / 2 * pxr + 3 * pxr);
      });
      for (let k = 0; k < 3; k++) { const on = k < L.cols; u.uLamp.value[k].set((L.x0 + (k + 0.5) * L.pitch) * pxr, Y(L.top) + 0.32 * gridH, 0.42 * gridH, on ? 1.4 : 0); }
      const condY = L.condY;
      u.uWall.value.set(L.x0 * pxr, L.pitch * pxr, Y(L.seamY), Y(condY));
      const rowY = [0, 1, 2].map(r => { const c = L.cells.find(k => k.row === r); return c ? Y(c.cy) : -1e5; }); u.uRowY.value.set(rowY[0], rowY[1], rowY[2]);
      u.uDark.value.set(Y(condY + 1.3 * L.D), Y(L.bottom - 0.4 * L.D));
      u.uCL.value.set(L.lampX * pxr, portrait ? 0 : 1, 0.15 * R, 0);
      // lift for each dial and each block of type, before and after the pull-back: [dial0, dial1, type0, type1]
      const shade = readShade(), at = (x, y, z, cap) => liftFor(through(shade, (L.ax + (x - L.ax) * z) / cw, (L.top + (y - L.top) * z) / ch), cap);
      lifts = L.cells.map(c => { const ty = (c.yV + c.yS) / 2, tx = L.side ? c.tx + L.pitch * 0.25 : c.tx; return [at(c.cx, c.cy, 1, 1.6), at(c.cx, c.cy, L.z, 1.6), at(tx, ty, 1, 1.3), at(tx, ty, L.z, 1.3)]; });
    }
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (bw) build(bw, bh); }).catch(() => {});

    return {
      resize(w, h) { build(w, h); },
      enter(s) { if (!L || bw !== s.w || bh !== s.h) build(s.w, s.h); lastTau = s.p[0] * DUR0; },
      update(s) {
        if (!L || bw !== s.w || bh !== s.h) build(s.w, s.h);
        const tau = s.p[0] * DUR0, e1 = ease.inOut(s.p[1]), t = s.t, pullE = ease.inOut(clamp(s.p[1] * DUR1 / 1.1));
        for (let i = 0; i < 6; i++) {
          const d = DIALS[i], x = tau - (T_FIRST + i * T_STEP), un = x - T_NEEDLE;
          const on = x <= 0 ? 0 : ss(0, 0.22, x) * (1 - 0.3 * Math.exp(-x * 6) * (0.5 + 0.5 * Math.sin(x * 45)));     // the bulb catches, dips, holds
          const breathe = 1 + 0.012 * Math.sin(t * (1.7 + i * 0.37) + i * 2.1);
          u.uG.value[i].w = on * breathe * lerp(lifts[i][0], lifts[i][1], pullE);
          const tremor = d.peg ? 0 : 0.0022 * on * (Math.sin(t * (2.3 + i * 0.41) + i) + 0.6 * Math.sin(t * (5.1 + i * 0.7) + i * 3));
          u.uNd.value[i].set(-TH + 2 * TH * needleAt(d, un) + tremor, ss(0.05, 0.6, x) * lerp(lifts[i][2], lifts[i][3], pullE), 0, 0);
          // one cue as the bulb comes on, one as the needle reaches its mark (or its stop)
          const pan = clamp((L.cells[i].cx / L.cw - 0.5) * 1.4, -1, 1), tOn = T_FIRST + i * T_STEP, tHit = tOn + T_NEEDLE + (d.peg ? U_PEG : U_ARRIVE);
          if (lastTau < tOn && tau >= tOn) ctx.audio.sfx('switch', { gain: 0.22, pan });
          if (lastTau < tHit && tau >= tHit) ctx.audio.sfx('clack', { gain: d.peg ? 0.75 : 0.5, rate: 0.92 + i * 0.03, pan });
        }
        lastTau = tau;
        u.uRoom.value = lerp(1, 0.03, e1) * (1 + 0.012 * Math.sin(t * 0.9) + 0.006 * Math.sin(t * 7.3));
        u.uGlow.value = lerp(1, 0.7, e1); u.uTextK.value = lerp(1, 0.8, e1);
        u.uZoom.value = lerp(1, L.z, pullE); u.uMixB.value = L.z < 1 ? ss(0.2, 0.95, clamp(s.p[1] * DUR1 / 1.1)) : 0; u.uT.value = t;
        // the counter lamp: it comes up and dies away about every two and a half seconds, and never goes fully out
        const ph = (t % 2.6) / 2.6; u.uCL.value.w = 0.24 + 0.76 * Math.exp(-ph * 3.4) * ss(0, 0.035, ph);
        ctx.audio.set({ geiger: 1.3, room: 0.3, hum: lerp(0.16, 0.07, e1) });
      },
      render(target) { P.render(target); },
    };
  },
};
