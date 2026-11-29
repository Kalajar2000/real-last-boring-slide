// plant: where everything stands. A long campus of hall slots running north (-z) to the horizon, an expansion zone at its
// south end, a substation on the west side and transmission lines leaving it for the horizon.
import { rng } from '../../engine/kit.js';

export const G = {
  NX: 12, NZ: 57,            // slot grid: columns (east-west) and rows (north-south)
  PX: 15, PZ: 7.5,           // slot pitch
  BX: 4, BZ: 3,              // slots per block
  AX: 5, AZ: 4,              // avenue widths between blocks
  X0: -95, Z0: -230,         // north-west corner of the grid
  HL: 12, HW: 4.2, HH: 1.3,  // hall length, width, height (1 unit is about 10 m)
  NEW: 48,                   // first row of the expansion zone
  SUB: [-132, 150],          // substation centre
  WC: [0, -10], NR: 7,       // where the light wave starts, and how many rings it has
  PV: 62, PP: 150,           // pulse speed along the wires (units/s) and spacing
};
G.BXW = G.BX * G.PX + G.AX; G.BZW = G.BZ * G.PZ + G.AZ;
export const colX = (i) => G.X0 + i * G.PX + Math.floor(i / G.BX) * G.AX + G.PX / 2;
export const rowZ = (j) => G.Z0 + j * G.PZ + Math.floor(j / G.BZ) * G.AZ + G.PZ / 2;
G.ZN = G.Z0; G.ZS = rowZ(G.NEW - 1) + G.PZ / 2;            // existing campus, north and south edge
G.ZE = rowZ(G.NZ - 1) + G.PZ / 2;                          // south edge of the expansion zone

export function buildLayout() {
  const R = rng(20261129), { NX, NZ } = G, N = NX * NZ;
  const kind = new Uint8Array(N), g = new Float32Array(N), build = new Uint8Array(N), hot = new Uint8Array(N), hsh = new Float32Array(N);
  const id = (i, j) => j * NX + i;
  const north = [7, 5, 3, 4, 1, 0, 0, 1, 3, 2, 6, 9];
  // the 13 halls of the last beat: one centre hall and its 12 nearest neighbours
  const HC = [6, 27], cluster = [];
  for (let j = 25; j <= 29; j++) for (let i = 5; i <= 7; i++) cluster.push({ i, j, d: Math.hypot(colX(i) - colX(HC[0]), rowZ(j) - rowZ(HC[1])) });
  cluster.sort((a, b) => a.d - b.d); cluster.length = 13;
  const inCluster = (i, j) => cluster.some(c => c.i === i && c.j === j);
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const k = id(i, j); hsh[k] = R(); let v = 1;
    if (j < north[i]) v = 0;
    if (i >= 10 && j >= 17 && j <= 20) v = 0;               // a gap on the east side
    if (i <= 1 && j >= 39 && j <= 41) v = 0;                // the feeder yard beside the substation
    if (j >= G.NEW) v = 0;
    kind[k] = v;
  }
  // cooling yards: a bank of cooling towers in place of a hall
  const yards = [];
  for (let j = 2; j < G.NEW; j++) for (let i = 0; i < NX; i++) {
    const want = (i % 4 === 1 && j % 9 === 4) || (i % 4 === 2 && j % 9 === 8) || (i === 4 && j === 27) || (i === 8 && j === 26);
    if (!want || !kind[id(i, j)] || inCluster(i, j)) continue;
    if (Math.abs(i - HC[0]) <= 1 && Math.abs(j - HC[1]) <= 2) continue;
    kind[id(i, j)] = 2; yards.push({ i, j });
  }
  // the light wave: rings around WC. 0 means lit from the start.
  let WD = 0; const dn = (i, j) => Math.hypot(colX(i) - G.WC[0], (rowZ(j) - G.WC[1]) * 0.5);
  for (let j = 0; j < G.NEW; j++) for (let i = 0; i < NX; i++) if (kind[id(i, j)]) WD = Math.max(WD, dn(i, j));
  G.WD = WD;
  for (let j = 0; j < G.NEW; j++) for (let i = 0; i < NX; i++) {
    const k = id(i, j); if (!kind[k]) continue; const d = dn(i, j) / WD;
    if (d < 0.17 || R() < 0.04) { g[k] = 0; continue; }
    const ring = Math.min(G.NR, Math.ceil(d * G.NR));
    g[k] = Math.max(0.03, (ring - 0.5 + (R() - 0.5) * 0.55) / G.NR);
  }
  // expansion zone: halls that rise in the first beat, and empty pads
  const fresh = [];
  for (let j = G.NEW; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const k = id(i, j), r = R(), jr = j - G.NEW;
    if (i >= 3 && jr <= 5 && r < (jr <= 2 ? 0.72 : 0.5) - (i < 5 ? 0.25 : 0)) { kind[k] = 1; fresh.push({ i, j, x: colX(i), z: rowZ(j), o: jr + (11 - i) * 0.12 + R() * 1.6 }); }
    else if (r > 0.45 && jr <= 7) kind[k] = 3;
  }
  fresh.sort((a, b) => a.o - b.o); fresh.forEach((f, n) => { build[id(f.i, f.j)] = n + 1; });
  G.NB = fresh.length;
  cluster.forEach((c, n) => { hot[id(c.i, c.j)] = n + 1; kind[id(c.i, c.j)] = 1; if (g[id(c.i, c.j)] === 0) g[id(c.i, c.j)] = 0; });
  // texture the ground shader reads: kind, wave order, build order, hot order
  const data = new Uint8Array(N * 4);
  for (let k = 0; k < N; k++) { data[k * 4] = kind[k]; data[k * 4 + 1] = Math.round(g[k] * 255); data[k * 4 + 2] = build[k]; data[k * 4 + 3] = hot[k]; }
  const halls = [], pads = [], free = [];
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const k = id(i, j), o = { i, j, x: colX(i), z: rowZ(j), g: Math.round(g[k] * 255) / 255, bo: build[k] ? build[k] / G.NB : 0, ho: hot[k], h: hsh[k] };
    if (kind[k] === 1) halls.push(o); else if (kind[k] === 3) pads.push(o); else if (kind[k] === 0 && j >= G.NEW && j <= G.NEW + 5 && i >= 3) free.push(o);
  }
  yards.forEach(y => { const k = id(y.i, y.j); y.x = colX(y.i); y.z = rowZ(y.j); y.g = Math.round(g[k] * 255) / 255; y.h = hsh[k]; });
  const hc = { x: colX(HC[0]), z: rowZ(HC[1]) };
  return { data, halls, yards, pads, free, fresh, cluster, hc };
}

/* ---------- transmission lines ---------- */
// One tower, as line segments. Local x runs across the line, z along it.
const TS = 1.3, ARMS = [[4.55, 1.7], [5.45, 2.1], [6.25, 1.55]], PEAK = 7.05;
export const ATTACH = [...ARMS.flatMap(([y, l]) => [[-l, y - 0.36, 0], [l, y - 0.36, 0]]), [0, PEAK, 0]].map(v => v.map(c => c * TS));
export function towerLines() {
  const L = [], seg = (a, b) => L.push(a, b);
  const hw = (y) => y < 4.3 ? 0.72 - (0.72 - 0.27) * y / 4.3 : 0.27 - (0.27 - 0.15) * (y - 4.3) / (6.6 - 4.3);
  const ys = [0, 0.95, 1.9, 2.8, 3.6, 4.3, 5.0, 5.8, 6.6], C = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (let n = 0; n < ys.length - 1; n++) {
    const y0 = ys[n], y1 = ys[n + 1], w0 = hw(y0), w1 = hw(y1);
    for (let c = 0; c < 4; c++) { const a = C[c], b = C[(c + 1) % 4];
      seg([a[0] * w0, y0, a[1] * w0], [a[0] * w1, y1, a[1] * w1]);                     // leg
      seg([a[0] * w1, y1, a[1] * w1], [b[0] * w1, y1, b[1] * w1]);                     // ring
      seg([a[0] * w0, y0, a[1] * w0], [b[0] * w1, y1, b[1] * w1]);                     // bracing
      if (n < 5) seg([b[0] * w0, y0, b[1] * w0], [a[0] * w1, y1, a[1] * w1]); }
  }
  for (const c of C) seg([c[0] * 0.15, 6.6, c[1] * 0.15], [0, PEAK, 0]);
  for (const [y, l] of ARMS) for (const sx of [-1, 1]) { const w = hw(y), wb = hw(y - 0.5), tip = [sx * l, y, 0];
    for (const sz of [-1, 1]) { seg([sx * w, y, sz * w], tip); seg([sx * wb, y - 0.5, sz * wb], tip); }
    seg([sx * l * 0.5, y, 0], [sx * (wb + (l - wb) * 0.5), y - 0.25, 0]);
    seg(tip, [sx * l, y - 0.36, 0]); }
  return L.map(v => v.map(c => c * TS));
}
// Tower positions for a line that leaves `from` and passes through the bend points.
export function lineRoute(from, pts, span) {
  const T = []; let p = from.slice(), u = 0;
  for (const q of pts) { const dx = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dx, dz), n = Math.max(1, Math.round(len / span));
    for (let k = 1; k <= n; k++) { u += len / n; T.push({ x: p[0] + dx * k / n, z: p[1] + dz * k / n, yaw: Math.atan2(dx, dz), u }); }
    p = q; }
  for (let k = 1; k < T.length - 1; k++) { const a = T[k - 1], b = T[k + 1]; T[k].yaw = Math.atan2(b.x - a.x, b.z - a.z); }
  return T;
}
