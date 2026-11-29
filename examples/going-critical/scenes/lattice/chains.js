// lattice/chains.js: the lattice and every chain in it, worked out once from a fixed seed.
// Nothing here runs per frame. The scene only moves clocks; each hop knows its own start time.
import { rng } from '../../engine/kit.js';

export const L = 2.4;                               // lattice pitch
// The camera travels down an open gallery inside the pile: lattice to the right, below and above, as far as the fog lets you see.
const XW = 4 * L, YF = -2 * L, YC = 3 * L;          // where the wall, the floor and the roof of the gallery begin
export const CAM0 = [-1.6, 3.1, 2.3];               // camera start: above the middle rows, looking a little down
export const MID = [-1.6, 3.1, 0];                  // where it is about half way through the scene
export const TARGET = [XW + 1.0, -0.5, -7.6];       // the middle of the stage: just inside the face of the wall
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], len = (a) => Math.hypot(a[0], a[1], a[2]), nrm = (a) => { const l = len(a); return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const FWD = nrm(sub(TARGET, MID)), RGT = nrm(cross(FWD, [0, 1, 0])), UPV = cross(RGT, FWD);
export const FOCUS = len(sub(TARGET, MID));

// hops go along face and body diagonals: the straight lines between neighbours are full of graphite
const DIAG = [];
for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) if ((x !== 0) + (y !== 0) + (z !== 0) >= 2) DIAG.push([x, y, z]);

// the part of the wall where chains are staged, as the camera sees it: tan of the angle off the view axis
const ZONE = { x0: -0.19, x1: 0.33, y0: -0.25, y1: 0.25 };

export function buildWorld({ mobile = false, dur = [6.5, 8, 12] } = {}) {
  const D = mobile ? 34 : 42;
  /* ---------- lattice points: everything solid inside the view pyramid ---------- */
  const I0 = -14, I1 = 34, J0 = -26, J1 = 22, K0 = -36, K1 = 10, NI = I1 - I0 + 1, NJ = J1 - J0 + 1, NK = K1 - K0 + 1;
  const grid = new Int32Array(NI * NJ * NK).fill(-1);
  const P = [], IJK = [], VW = [];
  for (let k = K0; k <= K1; k++) for (let j = J0; j <= J1; j++) for (let i = I0; i <= I1; i++) {
    const X = i * L, Y = j * L, Z = k * L; if (!(X > XW - 0.01 || Y < YF + 0.01 || Y > YC - 0.01)) continue;
    const x = X - MID[0], y = Y - MID[1], z = Z - MID[2];
    const zc = x * FWD[0] + y * FWD[1] + z * FWD[2]; if (zc < -3 || zc > D) continue;
    const xc = x * RGT[0] + y * RGT[1] + z * RGT[2], yc = x * UPV[0] + y * UPV[1] + z * UPV[2], zz = zc + 3;
    if (xc < -1.02 * zz - 3 || xc > 0.7 * zz + 3 || yc < -1.15 * zz - 3 || yc > 0.7 * zz + 3) continue;
    grid[(i - I0) + NI * ((j - J0) + NJ * (k - K0))] = P.length / 3;
    P.push(X, Y, Z); IJK.push(i, j, k); VW.push(xc / Math.max(zc, 0.5), yc / Math.max(zc, 0.5), zc);
  }
  const n = P.length / 3, pos = new Float32Array(P);
  const at = (i, j, k) => (i < I0 || i > I1 || j < J0 || j > J1 || k < K0 || k > K1) ? -1 : grid[(i - I0) + NI * ((j - J0) + NJ * (k - K0))];
  const nb = (a, d) => at(IJK[a * 3] + d[0], IJK[a * 3 + 1] + d[1], IJK[a * 3 + 2] + d[2]);
  const vx = (a) => VW[a * 3], vy = (a) => VW[a * 3 + 1], vz = (a) => VW[a * 3 + 2];
  const layer = (a) => Math.round((pos[a * 3] - XW) / L);                       // 0 is the face of the wall
  const inWall = (a) => pos[a * 3 + 1] > YF + 0.01 && pos[a * 3 + 1] < YC - 0.01;
  const inZone = (a, pad = 0) => inWall(a) && layer(a) <= (pad > 0.05 ? 3 : 2) && vx(a) > ZONE.x0 - pad && vx(a) < ZONE.x1 + pad && vy(a) > ZONE.y0 - pad && vy(a) < ZONE.y1 + pad;
  const dist = (a, b) => Math.hypot(pos[a * 3] - pos[b * 3], pos[a * 3 + 1] - pos[b * 3 + 1], pos[a * 3 + 2] - pos[b * 3 + 2]);
  const zone = []; for (let a = 0; a < n; a++) if (inZone(a)) zone.push(a);
  const face = zone.filter(a => layer(a) === 0);

  /* ---------- hops and the flashes where they land ---------- */
  const hA = [], hB = [], hT = [], hK = [], events = [[], [], []];
  // tl: 0 first sparks, 1 the k = 0.5 volleys, 2 the thread and the runaway, 3 the steady traffic once everything is lit
  const hop = (tl, ax, ay, az, b, tArr, d, tau, kind, seed, gate = -1e3) => {
    hA.push(ax, ay, az); hB.push(pos[b * 3], pos[b * 3 + 1], pos[b * 3 + 2]); hT.push(tArr - d, d, tl, tau); hK.push(kind, seed, gate); };
  const lumpHop = (tl, a, b, tArr, d, tau, R, gate) => hop(tl, pos[a * 3], pos[a * 3 + 1], pos[a * 3 + 2], b, tArr, d, tau, 0, R(), gate);
  // a spark from outside: a pale streak that comes down out of the open gallery, from above the camera
  const spark = (tl, b, tArr, R, d = 0.4) => {
    const ln = 9 + R() * 3, dx = -0.16 + (R() - 0.5) * 0.16, dy = 0.66 + (R() - 0.5) * 0.1, dz = -0.72;
    const wx = RGT[0] * dx + UPV[0] * dy + FWD[0] * dz, wy = RGT[1] * dx + UPV[1] * dy + FWD[1] * dz, wz = RGT[2] * dx + UPV[2] * dy + FWD[2] * dz;
    hop(tl, pos[b * 3] + wx * ln, pos[b * 3 + 1] + wy * ln, pos[b * 3 + 2] + wz * ln, b, tArr, d, 0.16, 1, R()); };
  const flash = (tl, a, t, amp = 1, kind = 0) => events[tl].push({ t, n: a, amp, kind });
  // choose where a hop from `a` lands: an unused diagonal neighbour, favouring hops that read well on screen and stay near the face
  const pick = (a, used, R, o = {}) => {
    let best = -1, bs = -1e9;
    for (const d of DIAG) { const m = nb(a, d); if (m < 0 || used.has(m)) continue; if (o.pad !== undefined && !inZone(m, o.pad)) continue;
      const sx = vx(m) - vx(a), sy = vy(m) - vy(a), scr = Math.hypot(sx, sy), ly = layer(m);
      let sc = Math.min(scr, 0.3) * 7 + R() * (o.rand ?? 1.3) + (inZone(m) ? 0.7 : 0) + (inWall(m) ? (ly === 0 ? 1.1 : ly === 1 ? 0.7 : ly === 2 ? 0.2 : -0.4 * (o.deep ?? 1)) : -0.5 * (o.deep ?? 1));
      if (o.from !== undefined) { const fx = vx(a) - vx(o.from), fy = vy(a) - vy(o.from), fl = Math.hypot(fx, fy) || 1; sc += (sx * fx + sy * fy) / (fl * (scr || 1)) * (o.push ?? 0.7); }
      if (o.to) { sc -= Math.hypot(vx(m) - o.to[0], vy(m) - o.to[1]) * (o.pull ?? 0); }
      if (sc > bs) { bs = sc; best = m; } }
    return best; };
  // the lump on the face of the wall nearest a point on screen
  const faceNear = (x, y, R, avoid = []) => { let a = face[0], bs = -1e9; for (const z of face) { let sc = -Math.hypot(vx(z) - x, vy(z) - y) * 10 + R() * 0.5; for (const s0 of avoid) sc -= Math.max(0, 5 - dist(z, s0)) * 0.6; if (sc > bs) { bs = sc; a = z; } } return a; };

  /* ---- timeline 0: one spark, a short run of hops, and it dies. A few more for viewers who linger. ---- */
  const LOOP0 = 40;
  { const R = rng(1942);
    const shapes = [[1, 1, 2, 1], [1], [1, 1], [2, 1]], where = [[-0.04, -0.06], [0.2, 0.1], [0.05, 0.12], [0.18, -0.1]];
    const starts = [];
    shapes.forEach((shape, c) => {
      const tb = 1.05 + c * 10, used = new Set();
      const a = faceNear(where[c][0], where[c][1], R, starts);
      starts.push(a); used.add(a); spark(0, a, tb, R, 0.5); flash(0, a, tb, 1, 1);
      let cur = [[a, tb, a]];
      shape.forEach((cnt) => { const next = [];
        for (let h = 0; h < cnt; h++) { const [p, tp, gp] = cur[Math.min(h, cur.length - 1)]; const m = pick(p, used, R, { pad: 0.04, from: gp === p ? undefined : gp, to: [0.1, 0.04], pull: 2.5 }); if (m < 0) continue;
          used.add(m); const ta = tp + 0.46 + 0.5 + h * 0.05; lumpHop(0, p, m, ta, 0.5, 2.3, R); flash(0, m, ta); next.push([m, ta, p]); }
        if (next.length) cur = next; });
    });
  }

  /* ---- timeline 1: k = 0.5. Sparks arrive in small volleys; each generation of hops is half the one before. ---- */
  const STEP1 = 1.5, NV = 30, LOOP1 = STEP1 * NV;
  { const R = rng(505);
    const PAT = [[4, 2, 1], [2, 1], [4, 2, 1], [8, 4, 2, 1], [4, 2, 1], [2, 1], [4, 2, 1], [4, 2, 1]];
    const centres = [];
    for (let v = 0; v < NV; v++) {
      const pat = PAT[v % PAT.length], tb = 0.15 + v * STEP1, used = new Set();
      // each volley lands away from the last few
      let c = -1, bs = -1e9; for (const z of zone) { if (layer(z) > 1) continue; let sc = R() * 2.2 + (layer(z) === 0 ? 0.8 : 0); for (let q = 0; q < centres.length && q < 4; q++) { const o = centres[centres.length - 1 - q]; sc += Math.min(Math.hypot(vx(z) - vx(o), vy(z) - vy(o)) * 16, 4.5) / (q + 1); }
        if (v === 0) sc = -Math.hypot(vx(z) - 0.06, vy(z) - 0.02) * 10 - layer(z) * 3; if (sc > bs) { bs = sc; c = z; } }
      centres.push(c);
      // the lumps the sparks land on: the centre and the nearest others
      const near = []; for (const a of zone) { if (a === c) continue; const d = dist(a, c); if (d < L * 2.3) near.push([d + R() * 2.2 + layer(a) * 0.8, a]); }
      near.sort((p, q) => p[0] - q[0]);
      let cur = [[c, tb + 0.42]]; used.add(c);
      for (let q = 0; q < pat[0] - 1 && q < near.length; q++) { cur.push([near[q][1], tb + 0.42 + (q + 1) * 0.075 + R() * 0.03]); used.add(near[q][1]); }
      for (const [a, t] of cur) { spark(1, a, t, R, 0.36); flash(1, a, t, 0.85, 1); }
      const branchy = v % 3 === 1;
      for (let g = 1; g < pat.length; g++) {
        const cnt = pat[g], next = [], order = cur.map((x, q) => [R(), q]).sort((p, q) => p[0] - q[0]).map(x => cur[x[1]]);
        for (let h = 0; h < cnt; h++) { const par = order[branchy && g === 1 ? Math.floor(h / 2) : h % order.length]; const m = pick(par[0], used, R, { pad: 0.08 }); if (m < 0) continue;
          used.add(m); const ta = par[1] + 0.24 + 0.3 + R() * 0.06; lumpHop(1, par[0], m, ta, 0.3, 1.15, R); flash(1, m, ta); next.push([m, ta]); }
        cur = next; if (!cur.length) break;
      }
    }
  }

  /* ---- timeline 2, first part: k = 1. One hop sets off exactly one more: a single thread that wanders. ---- */
  const TC = 0.45 * dur[2], NTH = 12, GAP = 0.4;
  let origin = face[0];
  { let best = null, bs = -1e9;
    for (let tr = 0; tr < 240; tr++) { const R = rng(7000 + tr * 13); const a0 = zone[Math.floor(R() * zone.length)]; if (vx(a0) > 0.04 || layer(a0) > 1) continue;
      const used = new Set([a0]), path = [a0]; let ok = true, minX = 9, maxX = -9, minY = 9, maxY = -9;
      for (let h = 0; h < NTH; h++) { const a = path[path.length - 1]; const m = pick(a, used, R, { pad: 0.03, from: path.length > 1 ? path[path.length - 2] : undefined, push: 0.5, to: h > NTH - 5 ? [0.08, 0.02] : null, pull: 9 }); if (m < 0) { ok = false; break; } used.add(m); path.push(m); }
      if (!ok) continue; for (const a of path) { minX = Math.min(minX, vx(a)); maxX = Math.max(maxX, vx(a)); minY = Math.min(minY, vy(a)); maxY = Math.max(maxY, vy(a)); }
      const e = path[path.length - 1], sc = (maxX - minX) * 6 + (maxY - minY) * 6 - Math.hypot(vx(e) - 0.08, vy(e) - 0.02) * 14 - layer(e) * 1.5;
      if (sc > bs) { bs = sc; best = path; } }
    const path = best || [face[0]], R = rng(77);
    const t0 = TC - (path.length - 1) * GAP;
    spark(2, path[0], t0, R, 0.5); flash(2, path[0], t0, 1, 1);
    for (let h = 1; h < path.length; h++) { const ta = t0 + h * GAP; lumpHop(2, path[h - 1], path[h], ta, 0.3, 2.6, R); flash(2, path[h], ta, 1, 2); }
    origin = path[path.length - 1];
  }

  /* ---- timeline 2, second part: k = 1.5. First a tree you can count, then a front that takes the whole lattice. ---- */
  const run = new Float32Array(n).fill(1e6);
  const O = [pos[origin * 3], pos[origin * 3 + 1], pos[origin * 3 + 2]];
  let tF0; const dMax = 46, FILL = 2.3;      // dMax: how far the front has to run to cover everything the camera can see
  { const R = rng(1500);
    const sizes = [2, 3, 5, 7, 11, 16, 24, 36], gaps = [0.46, 0.44, 0.41, 0.38, 0.34, 0.3, 0.27, 0.24];
    const used = new Set([origin]); run[origin] = TC; let cur = [[origin, TC, undefined]], t = TC;
    sizes.forEach((cnt, g) => { t += gaps[g]; const next = [], order = cur.map((x, q) => [R(), q]).sort((p, q) => p[0] - q[0]).map(x => cur[x[1]]);
      for (let h = 0; h < cnt; h++) { const par = order[h % order.length]; const m = pick(par[0], used, R, { pad: g < 3 ? 0.05 : g < 5 ? 0.16 : undefined, from: par[2], push: 0.45, rand: 1.6, deep: g < 5 ? 1 : 0.3 }); if (m < 0) continue;
        used.add(m); const ta = t + (R() - 0.5) * 0.09, d = Math.min(0.3, gaps[g] * 0.8); run[m] = ta; lumpHop(2, par[0], m, ta, d, g < 5 ? 1.5 : 0.9, R); flash(2, m, ta, 1, 3); next.push([m, ta, par[0]]); }
      cur = next; });
    tF0 = t + 0.12;
    // the fill: every lump still dark is reached by a hop from a neighbour that was lit before it, nearest first
    const dO = new Float32Array(n); for (let a = 0; a < n; a++) dO[a] = Math.hypot(pos[a * 3] - O[0], pos[a * 3 + 1] - O[1], pos[a * 3 + 2] - O[2]);
    const todo = []; for (let a = 0; a < n; a++) if (run[a] > 1e5) { run[a] = tF0 + FILL * Math.pow(Math.min(dO[a] / dMax, 1.2), 0.7) + R() * 0.1; todo.push(a); }
    todo.sort((a, b) => run[a] - run[b]);
    const done = new Uint8Array(n); used.forEach(a => { done[a] = 1; });
    for (const a of todo) {
      let par = -1, bt = -1e9;
      for (const d of DIAG) { const m = nb(a, d); if (m < 0 || !done[m] || run[m] > run[a] - 0.03) continue; const sc = run[m] + R() * 0.25; if (sc > bt) { bt = sc; par = m; } }
      if (par < 0) { let bd = 1e9; for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) for (let dz = -2; dz <= 2; dz++) { const m = at(IJK[a * 3] + dx, IJK[a * 3 + 1] + dy, IJK[a * 3 + 2] + dz); if (m < 0 || !done[m]) continue; const q = dist(a, m); if (q < bd) { bd = q; par = m; } }
        if (par < 0) par = origin; run[a] = Math.max(run[a], run[par] + 0.08); }
      done[a] = 1; const d = Math.min(0.22, Math.max(0.07, (run[a] - run[par]) * 0.85));
      // far from the stage a hop is a speck: draw every one near the middle, fewer further out
      const keep = vz(a) < 28 || R() < (mobile ? 0.4 : 0.7);
      if (keep && dist(a, par) < L * 4) lumpHop(2, par, a, run[a], d, 0.5, R);
    }
  }
  const tFull = tF0 + FILL + 0.25;

  /* ---- timeline 3: once it is all lit, hops keep flying. A loop of them, each gated on its own lump being lit. ---- */
  const LOOP3 = 5;
  { const R = rng(303), NS = mobile ? 900 : 2400;
    for (let q = 0; q < NS; q++) { const a = Math.floor(R() * n); if (vz(a) > (q % 3 ? 22 : 34)) continue; const m = nb(a, DIAG[Math.floor(R() * DIAG.length)]); if (m < 0) continue;
      lumpHop(3, a, m, R() * LOOP3, 0.2 + R() * 0.1, 0.32, R, Math.max(run[a], run[m]) + 0.4); }
  }

  /* ---------- graphite: one bar of two bricks on every lattice edge ---------- */
  const bars = [0, 1, 2].map(() => ({ pos: [], run: [], seed: [] })), R = rng(11);
  for (let a = 0; a < n; a++) for (let ax = 0; ax < 3; ax++) {
    const d = [0, 0, 0]; d[ax] = 1; const m = nb(a, d); if (m < 0) continue;
    const b = bars[ax]; b.pos.push(pos[a * 3] + d[0] * L / 2, pos[a * 3 + 1] + d[1] * L / 2, pos[a * 3 + 2] + d[2] * L / 2); b.run.push(run[a], run[m]); b.seed.push(R());
  }
  const lumpSeed = new Float32Array(n); for (let a = 0; a < n; a++) lumpSeed[a] = R();
  const lod = new Uint8Array(n); for (let a = 0; a < n; a++) { const d = Math.hypot(pos[a * 3] - MID[0], pos[a * 3 + 1] - MID[1], pos[a * 3 + 2] - MID[2]); lod[a] = d < 17 ? 0 : d < 29 ? 1 : 2; }

  return {
    n, pos, run, lumpSeed, lod, D,
    bars: bars.map(b => ({ pos: new Float32Array(b.pos), run: new Float32Array(b.run), seed: new Float32Array(b.seed), n: b.seed.length })),
    hops: { n: hK.length / 3, a: new Float32Array(hA), b: new Float32Array(hB), t: new Float32Array(hT), k: new Float32Array(hK) },
    events, origin: O, zoneCount: zone.length, faceCount: face.length,
    time: { loop0: LOOP0, loop1: LOOP1, loop3: LOOP3, tc: TC, tF0, fill: FILL, dMax, tFull },
  };
}
