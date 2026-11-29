// plant: the fuel chapter. A data-centre campus at night from the air: halls in long rows to the horizon, a substation,
// transmission lines, cooling plumes, cranes. Four beats, four shots of one place: money, revenue, power, price.
import * as THREE from 'three';
import { CONTENT } from '../content.js';
import { frame, ss, lerp, clamp, ease, rng } from '../engine/kit.js';
import { G, buildLayout, towerLines, lineRoute, ATTACH, colX, rowZ } from './plant/layout.js';
import { makeGLSL, NF } from './plant/glsl.js';

const TIMING = [{ delay: 0.3, dur: 7.5, hold: 3 }, { dur: 7, hold: 3.5 }, { dur: 7.5, hold: 3.5 }, { dur: 7.5, hold: 4 }];
const ARRIVE = 0.5;        // the point in beat 3 when the first pulse reaches the substation
const hotStart = (k) => k < 2 ? 0.05 : 0.36 + (k - 2) / 11 * 0.5;   // must match sLight() in glsl.js

/* ---------- small geometry builders ---------- */
function Kit() {
  const P = [], N = [], A = [], I = [];
  const quad = (a, b, c, d, n, part) => { const k = P.length / 3; P.push(...a, ...b, ...c, ...d); for (let q = 0; q < 4; q++) { N.push(...n); A.push(part); } I.push(k, k + 1, k + 2, k, k + 2, k + 3); };
  const K = {
    box(cx, y0, cz, sx, sy, sz, part) { const x0 = cx - sx / 2, x1 = cx + sx / 2, y1 = y0 + sy, z0 = cz - sz / 2, z1 = cz + sz / 2;
      quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], part);
      quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], part);
      quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], part);
      quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], part);
      quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], part); return K; },
    tube(cx, y0, cz, r0, r1, h, n, part) { for (let k = 0; k < n; k++) { const a0 = k / n * Math.PI * 2, a1 = (k + 1) / n * Math.PI * 2, am = (a0 + a1) / 2;
      quad([cx + Math.cos(a0) * r0, y0, cz + Math.sin(a0) * r0], [cx + Math.cos(a1) * r0, y0, cz + Math.sin(a1) * r0], [cx + Math.cos(a1) * r1, y0 + h, cz + Math.sin(a1) * r1], [cx + Math.cos(a0) * r1, y0 + h, cz + Math.sin(a0) * r1], [Math.cos(am), 0, Math.sin(am)], part); } return K; },
    geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aPart', new THREE.Float32BufferAttribute(A, 1)); g.setIndex(I); return g; },
  };
  return K;
}
function Lines() {
  const P = [], C = [];
  const L = { seg(a, b, c, c2) { P.push(a[0], a[1], a[2], b[0], b[1], b[2]); C.push(...c, ...(c2 || c)); return L; },
    geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aC', new THREE.Float32BufferAttribute(C, 4)); return g; } };
  return L;
}
const rotY = (v, a) => { const c = Math.cos(a), s = Math.sin(a); return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c]; };

export default {
  id: 'plant', title: 'Fuel', enterWith: 'whip',
  grade: { bloom: 0.62, threshold: 0.95, halation: 0.1, ca: 0.0002, contrast: 1.07, sat: 1.06, vignette: 0.5, grain: 0.045, lift: [0.004, 0.007, 0.014] },
  beats: CONTENT.plant.map((c, i) => ({ ...c, ...TIMING[i] })),
  create(ctx) {
    const lay = buildLayout(), S = makeGLSL(), R = rng(77);
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(38, 1, 1, 9000);
    const slots = new THREE.DataTexture(lay.data, G.NX, G.NZ, THREE.RGBAFormat, THREE.UnsignedByteType);
    slots.minFilter = slots.magFilter = THREE.NearestFilter; slots.generateMipmaps = false; slots.needsUpdate = true;
    const U = { uT: { value: 0 }, uP: { value: new THREE.Vector4() }, uPow: { value: new THREE.Vector4() }, uFront: { value: new THREE.Vector2(900, 0) },
      uFlood: { value: [] }, uSlots: { value: slots }, uPx: { value: 500 }, uRes: { value: new THREE.Vector2(1, 1) } };
    const mat = (v, f, o = {}, extra = {}) => { const m = new THREE.ShaderMaterial({ uniforms: { ...U, ...extra }, vertexShader: v, fragmentShader: f, ...o }); return m; };
    const add = (o, order) => { o.frustumCulled = false; if (order != null) o.renderOrder = order; scene.add(o); return o; };
    const ADD = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false };

    /* ---------- floodlights: five over the building site, three in the substation ---------- */
    const [SX, SZ] = G.SUB;
    const FLOOD = [[-38, 9, 222], [58, 9.5, 190], [98, 9, 213], [50, 9, 243.5], [22, 9, 246], [SX - 14, 5.5, SZ - 9.5], [SX + 14, 5.5, SZ - 9.5], [SX, 5.5, SZ + 10.5]];
    U.uFlood.value = FLOOD.map(f => new THREE.Vector4(f[0], f[1], f[2], 0));

    /* ---------- sky and ground ---------- */
    add(new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), mat(S.skyV, S.skyF, { side: THREE.BackSide, depthTest: false, depthWrite: false })), -10);
    add(new THREE.Mesh(new THREE.PlaneGeometry(18000, 18000).rotateX(-Math.PI / 2), mat(S.groundV, S.groundF)));

    /* ---------- halls, cooling yards, substation plant: boxes that share one material ---------- */
    const hallMat = mat(S.hallV, S.hallF, { side: THREE.DoubleSide });
    const kitMesh = (geo, items) => { const m = new THREE.InstancedMesh(geo, hallMat, items.length), sl = new Float32Array(items.length * 4), M = new THREE.Matrix4();
      items.forEach((it, n) => { M.makeRotationY(it.rot || 0); M.setPosition(it.x, 0, it.z); m.setMatrixAt(n, M); sl.set([it.g || 0, it.bo || 0, it.ho || 0, it.h ?? 0.5], n * 4); });
      geo.setAttribute('aSlot', new THREE.InstancedBufferAttribute(sl, 4)); return add(m); };
    const { HL, HW, HH } = G;
    const hk = Kit().box(0, 0, 0, HL, HH, HW, 0).box(0, HH, 0, 10.4, 0.1, 0.22, 1);
    for (let i = 0; i < 10; i++) { for (const z of [-0.95, 0.95]) hk.box(-4.95 + i * 1.1, HH, z, 0.66, 0.26, 0.66, 1);
      hk.box(-4.5 + i, 0, HW / 2 + 0.62, 0.78, 0.5, 0.44, 2).box(-4.5 + i, 0.5, HW / 2 + 0.62, 0.09, 0.42, 0.09, 2); }
    hk.box(-HL / 2 - 0.85, 0, 0.2, 1.7, 0.95, 3.0, 3);
    for (let i = 0; i < 6; i++) hk.box(-4.2 + i * 1.7, 0, -HW / 2 - 0.55, 1.25, 0.42, 0.5, 4);
    kitMesh(hk.geo(), lay.halls.map(h => ({ ...h, rot: h.j % 2 ? Math.PI : 0 })));
    const yk = Kit().box(0, 0, 0, 11.6, 0.1, 3.9, 2).box(-5.1, 0.1, 1.4, 0.9, 0.5, 0.8, 2).box(5.1, 0.1, -1.4, 0.9, 0.5, 0.8, 2);
    for (let k = 0; k < 5; k++) yk.tube(-4.4 + k * 2.2, 0.1, 0, 0.98, 0.84, 1.3, 14, 5).box(-4.4 + k * 2.2, 0.1, 0, 1.15, 1.16, 1.15, 5);
    kitMesh(yk.geo(), lay.yards);
    const sk = Kit();
    for (let k = 0; k < 4; k++) { const x = SX - 9 + k * 6; sk.box(x, 0, SZ + 6, 2.4, 1.5, 1.8, 2).box(x - 1.45, 0.2, SZ + 6, 0.4, 1.1, 1.5, 4).box(x + 1.45, 0.2, SZ + 6, 0.4, 1.1, 1.5, 4); }
    sk.box(SX + 10.5, 0, SZ - 7, 4.2, 1.0, 2.4, 3);
    for (const z of [SZ - 6, SZ - 2.5, SZ + 1]) for (let k = 0; k < 9; k++) sk.box(SX - 12 + k * 3, 0, z, 0.22, 1.2, 0.22, 4);
    // the building site: stacked steel beside each new hall, and site cabins on the empty plots
    for (const f of lay.fresh) for (let n = 0; n < 4; n++) sk.box(f.x - 5 + R() * 10, 0, f.z + (R() < 0.5 ? -1 : 1) * (HW / 2 + 0.8 + R() * 0.5), 0.6 + R() * 1.3, 0.1 + R() * 0.3, 0.28 + R() * 0.25, 6);
    const camps = lay.free.filter((f, n) => n % 3 === 0).slice(0, 6);
    for (const f of camps) { for (let r = 0; r < 2; r++) for (let k = 0; k < 5; k++) { if (R() < 0.15) continue; sk.box(f.x - 3.8 + k * 1.9, 0, f.z - 0.9 + r * 1.8, 1.6, 0.34, 0.6, 3); if (R() < 0.3) sk.box(f.x - 3.8 + k * 1.9, 0.34, f.z - 0.9 + r * 1.8, 1.6, 0.34, 0.6, 3); }
      for (let n = 0; n < 5; n++) sk.box(f.x - 5 + R() * 10, 0, f.z + (R() - 0.5) * 5.5, 0.5 + R() * 1.2, 0.12 + R() * 0.35, 0.3 + R() * 0.4, 6); }
    kitMesh(sk.geo(), [{ x: 0, z: 0, h: 0.5 }]);

    /* ---------- lattice steel and wires ---------- */
    const lampList = [];
    const lamp = (p, col, sz, k = [0, 0, 0, 0], b = [0, 0, 0]) => lampList.push({ p, col, sz, k, b });
    const cool = (m) => [0.56 * m, 0.78 * m, m], pale = (m) => [0.9 * m, 0.95 * m, m];
    const LS = Lines(), TW = towerLines();
    const tower = (t, c) => { for (let n = 0; n < TW.length; n += 2) { const a = rotY(TW[n], t.yaw), b = rotY(TW[n + 1], t.yaw); LS.seg([a[0] + t.x, a[1], a[2] + t.z], [b[0] + t.x, b[1], b[2] + t.z], c); } };
    const at = (t, a) => { const v = rotY(a, t.yaw); return [v[0] + t.x, v[1], v[2] + t.z]; };
    const GANTRY = [[-0.8, 2.75, 0], [0.8, 2.75, 0], [-2.2, 2.75, 0], [2.2, 2.75, 0], [-3.6, 2.75, 0], [3.6, 2.75, 0], [0, 3.5, 0]];
    const routes = [
      { from: [SX + 5.5, SZ - 10.5], pts: [[SX + 5.5, -232], [SX - 46, -860], [SX - 14, -1500]], span: 30, phase: 0 },
      { from: [SX - 7.5, SZ - 10.5], pts: [[SX - 7.5, -232], [SX - 59, -860], [SX - 27, -1500]], span: 30, phase: 0.43 },
      { from: [-1700, -700], pts: [[-600, -640], [500, -610], [1700, -520]], span: 48, phase: 0, far: true },
    ];
    routes.forEach((r) => {
      const T = lineRoute(r.from, r.pts, r.span), g0 = { x: r.from[0], z: r.from[1], yaw: T[0].yaw, u: 0, gantry: true };
      // the dead-end gantry inside the substation fence
      if (!r.far) for (const sx of [-4.3, 4.3]) LS.seg(at(g0, [sx, 0, 0]), at(g0, [sx, 3.0, 0]), [0.9, -1, 0, 1]);
      if (!r.far) LS.seg(at(g0, [-4.3, 3.0, 0]), at(g0, [4.3, 3.0, 0]), [0.9, -1, 0, 1]).seg(at(g0, [-4.3, 3.0, 0]), at(g0, [0, 3.5, 0]), [0.9, -1, 0, 1]).seg(at(g0, [4.3, 3.0, 0]), at(g0, [0, 3.5, 0]), [0.9, -1, 0, 1]);
      T.forEach((t) => { tower(t, [0.75, -1, 0, 1]); if (!r.far) for (let a = 0; a < 6; a++) lamp(at(t, ATTACH[a]), [0.5, 0.78, 1].map(v => v * 9), 0.2, [6, t.u, r.phase + a * 0.011, 0]); });
      const all = r.far ? T : [g0, ...T];
      for (let k = 0; k < all.length - 1; k++) { const A = all[k], B = all[k + 1], len = Math.hypot(B.x - A.x, B.z - A.z), sag = Math.min(1.25, len * len * 0.0011), n = k < 14 ? 10 : 6;
        for (let a = 0; a < 7; a++) { const pa = at(A, (A.gantry ? GANTRY : ATTACH)[a]), pb = at(B, ATTACH[a]); let prev = pa, pu = A.u;
          for (let q = 1; q <= n; q++) { const f = q / n, cur = [lerp(pa[0], pb[0], f), lerp(pa[1], pb[1], f) - sag * 4 * f * (1 - f), lerp(pa[2], pb[2], f)], cu = lerp(A.u, B.u, f), ph = r.phase + a * 0.011, w = a === 6 ? 0.14 : 0.2;
            LS.seg(prev, cur, [w, a === 6 || r.far ? -1 : pu, ph, 0.6], [w, a === 6 || r.far ? -1 : cu, ph, 0.6]); prev = cur; pu = cu; } } }
    });
    // substation: busbars, posts and the fence
    for (const z of [SZ - 6, SZ - 2.5, SZ + 1]) { LS.seg([SX - 12.5, 1.25, z], [SX + 12.5, 1.25, z], [1, -1, 0, 1]); LS.seg([SX - 12.5, 1.6, z], [SX + 12.5, 1.6, z], [0.6, -1, 0, 1]); }
    for (let k = 0; k < 4; k++) { const x = SX - 9 + k * 6; LS.seg([x, 1.5, SZ + 6], [x, 2.3, SZ + 5.2], [0.9, -1, 0, 1]).seg([x, 2.3, SZ + 5.2], [x, 1.6, SZ + 1], [0.7, -1, 0, 1]); }
    for (const [a, b] of [[[-15, -11], [15, -11]], [[15, -11], [15, 11]], [[15, 11], [-15, 11]], [[-15, 11], [-15, -11]]]) LS.seg([SX + a[0], 0.3, SZ + a[1]], [SX + b[0], 0.3, SZ + b[1]], [0.5, -1, 0, 1]);
    // floodlight masts and their lamps
    FLOOD.forEach((f, n) => { LS.seg([f[0], 0, f[2]], f, [0.8, -1, 0, 1]); LS.seg([f[0] - 0.5, f[1], f[2]], [f[0] + 0.5, f[1], f[2]], [1, -1, 0, 1]);
      for (const dx of [-0.42, 0, 0.42]) lamp([f[0] + dx, f[1] - 0.05, f[2]], pale(n < 5 ? 15 : 8), n < 5 ? 0.42 : 0.3, [4, n, 0, 0]); });
    add(new THREE.LineSegments(LS.geo(), mat(S.lineV, S.lineF)));

    /* ---------- cranes: a mast and a jib that slews ---------- */
    const lineMat = mat(S.lineV, S.lineF), solid = mat(S.hallV.replaceAll('instanceMatrix*', '').replace('mat3(instanceMatrix)*', 'mat3(modelMatrix)*'), S.hallF, { side: THREE.DoubleSide });
    const cranes = [[5, 48, 8.6, 7.6], [8, 49, 9.6, 8.4], [10, 50, 8.2, 7], [7, 51, 9.2, 8], [9, 52, 8.4, 7.2], [3, 50, 7.6, 6.6]].map(([ci, cj, h, jl], n) => {
      const x = colX(ci) + G.PX / 2, z = rowZ(cj) + G.PZ / 2, c = [0.75, -1, 0, 1], M = Lines(), J = Lines(), w = 0.17;
      const C4 = [[-w, -w], [w, -w], [w, w], [-w, w]];
      for (let y = 0; y < h - 0.01; y += 0.42) { const y1 = Math.min(h, y + 0.42); for (let q = 0; q < 4; q++) { const a = C4[q], b = C4[(q + 1) % 4];
        M.seg([a[0], y, a[1]], [a[0], y1, a[1]], c).seg([a[0], y1, a[1]], [b[0], y1, b[1]], c).seg([a[0], y, a[1]], [b[0], y1, b[1]], c); } }
      for (let q = 0; q < 4; q++) M.seg([C4[q][0], 0, C4[q][1]], [C4[q][0] * 4, 0, C4[q][1] * 4], c);
      const mast = add(new THREE.LineSegments(M.geo(), lineMat)); mast.position.set(x, 0, z);
      // jib: a triangular truss out front, a short counter-jib with its weight behind, tie bars from the cat head
      for (let xx = 0.3; xx < jl - 0.01; xx += 0.5) { const x1 = Math.min(jl, xx + 0.5);
        J.seg([xx, 0, -w], [x1, 0, -w], c).seg([xx, 0, w], [x1, 0, w], c).seg([xx, 0.42, 0], [x1, 0.42, 0], c).seg([xx, 0, -w], [x1, 0.42, 0], c).seg([xx, 0, w], [x1, 0.42, 0], c).seg([x1, 0, -w], [x1, 0, w], c); }
      J.seg([-0.3, 0, -w], [-2.5, 0, -w], c).seg([-0.3, 0, w], [-2.5, 0, w], c).seg([-2.5, 0, -w], [-2.5, 0, w], c);
      J.seg([0, 0, -w], [0, 1.35, 0], c).seg([0, 0, w], [0, 1.35, 0], c).seg([0, 1.35, 0], [jl * 0.5, 0.42, 0], c).seg([0, 1.35, 0], [jl * 0.92, 0.42, 0], c).seg([0, 1.35, 0], [-2.4, 0.05, 0], c);
      const hookR = jl * (0.45 + 0.4 * R()), drop = h * (0.45 + 0.3 * R());
      J.seg([hookR, 0, 0], [hookR, -drop, 0], [0.6, -1, 0, 1]).seg([hookR - 0.12, -drop, 0], [hookR + 0.12, -drop, 0], c);
      const jib = new THREE.Group(); jib.position.set(x, h, z);
      const jl1 = new THREE.LineSegments(J.geo(), lineMat); jl1.frustumCulled = false; jib.add(jl1);
      const bk = Kit().box(-2.1, -0.5, 0, 0.6, 0.55, 0.4, 2).box(0.55, -0.5, 0.3, 0.42, 0.45, 0.36, 2).box(hookR, -drop - 0.3, 0, 0.9, 0.12, 0.16, 2).geo();
      bk.setAttribute('aSlot', new THREE.Float32BufferAttribute(new Float32Array(bk.attributes.position.count * 4).fill(0).map((v, q) => q % 4 === 3 ? 0.5 : 0), 4));
      const blk = new THREE.Mesh(bk, solid); blk.frustumCulled = false; jib.add(blk); add(jib);
      return { x, z, h, jl, jib, base: -2.4 + n * 1.9 + R() * 0.8, w: 0.11 + R() * 0.1, ph: R() * 6, dir: n % 2 ? -1 : 1,
        lamps: [[jl, 0.5, 0, 3], [0, 1.45, 0, 3], [-2.5, 0.12, 0, 3], [0.55, -0.62, 0.3, 0]] };
    });
    // crane lamps move with the jibs: a small buffer rewritten every frame
    const CL = cranes.length * 4, cp = new Float32Array(CL * 3), cc = new Float32Array(CL * 3), cs = new Float32Array(CL), ck = new Float32Array(CL * 4);
    cranes.forEach((c, n) => c.lamps.forEach((l, q) => { const k = n * 4 + q, red = l[3] === 3; cc.set(red ? [9, 0.32, 0.12] : pale(5), k * 3); cs[k] = red ? 0.2 : 0.24; ck.set([l[3], n * 0.37 + q * 0.21, 2.4, 0], k * 4); }));
    const lampMat = mat(S.lampV, S.lampF, { ...ADD });
    const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.BufferAttribute(cp, 3)); cg.setAttribute('aCol', new THREE.BufferAttribute(cc, 3)); cg.setAttribute('aSz', new THREE.BufferAttribute(cs, 1));
    cg.setAttribute('aK', new THREE.BufferAttribute(ck, 4)); cg.setAttribute('aB', new THREE.BufferAttribute(new Float32Array(CL * 3), 3));
    add(new THREE.Points(cg, lampMat), 6);

    /* ---------- lamps: street lights, vehicles, far towns ---------- */
    for (let b = 0; b < 4; b++) { const x = G.X0 - G.AX / 2 + b * G.BXW; for (let z = Math.ceil(G.Z0 / 9) * 9 + 4.5; z < G.ZS; z += 9) lamp([x, 0.85, z], cool(2.6), 0.2, [1, 0, 0, 1]); }
    for (let a = 0; G.Z0 - G.AZ / 2 + a * G.BZW < G.ZS + 1; a++) { const z = G.Z0 - G.AZ / 2 + a * G.BZW; for (let x = -85; x < 95; x += 10) lamp([x, 0.85, z], cool(2.4), 0.19, [1, 0, 0, 0]); }
    const car = (a, b, speed) => { const len = Math.hypot(b[0] - a[0], b[2] - a[2]); lamp(a, pale(7), 0.17, [2, R(), speed / len, 0], b); };
    for (let b = 0; b < 4; b++) { const x = G.X0 - G.AX / 2 + b * G.BXW; for (let n = 0; n < 11; n++) { const up = n % 2, o = up ? 0.55 : -0.55, z0 = G.Z0 - 4, z1 = G.ZE + 2; car([x + o, 0.18, up ? z1 : z0], [x + o, 0.18, up ? z0 : z1], 4 + R() * 4); } }
    for (let a = 0; G.Z0 - G.AZ / 2 + a * G.BZW < G.ZE; a++) { const z = G.Z0 - G.AZ / 2 + a * G.BZW; for (let n = 0; n < 3; n++) { const up = (n + a) % 2, o = up ? 0.4 : -0.4; if (R() < 0.3) continue; car([up ? -98 : 98, 0.18, z + o], [up ? 98 : -98, 0.18, z + o], 3 + R() * 3.5); } }
    for (let n = 0; n < 12; n++) { const up = n % 2, o = up ? 0.5 : -0.5, A = [-32.5 + o, 0.18, G.ZE], B = [-32.5 - 620 * 0.42 + o, 0.18, G.ZE + 620]; car(up ? B : A, up ? A : B, 6 + R() * 5); }
    for (let n = 0; n < 420; n++) {               // far towns and a road, out near the horizon
      const cl = n % 9, ca = [-1.9, -1.3, -0.85, -0.5, -0.12, 0.3, 0.62, 1.1, 1.7][cl] + (R() - 0.5) * 0.16, cd = [2600, 1500, 3400, 1900, 2900, 1300, 2300, 3100, 1700][cl] * (0.86 + R() * 0.3);
      lamp([Math.sin(ca) * cd + (R() - 0.5) * 220, 1.5 + R() * 6, -Math.cos(ca) * cd + (R() - 0.5) * 220], R() < 0.8 ? cool(3 + R() * 5) : pale(4 + R() * 6), 1.1 + R() * 1.6, [5, R(), R(), 0]);
    }
    for (let n = 0; n < 70; n++) { const a = R() * 6.283, d = 330 + R() * 900; lamp([Math.sin(a) * d - 60, 0.6, Math.cos(a) * d * 1.2 - 150], R() < 0.5 ? cool(2.5) : [3, 2.75, 2.4], 0.3, [5, R(), R() * 0.3, 0]); }
    for (const f of camps) for (const dx of [-4.6, 4.6]) lamp([f.x + dx, 0.75, f.z], pale(3), 0.17, [0, 0, 0, 0]);
    for (const f of lay.fresh) if (R() < 0.6) lamp([f.x + (R() - 0.5) * 9, 0.5, colX(0) * 0 + rowZ(f.j) + (R() < 0.5 ? -3.2 : 3.2)], pale(2.4), 0.16, [0, 0, 0, 0]);
    { const n = lampList.length, P = new Float32Array(n * 3), C = new Float32Array(n * 3), Z = new Float32Array(n), K = new Float32Array(n * 4), B = new Float32Array(n * 3);
      lampList.forEach((l, i) => { P.set(l.p, i * 3); C.set(l.col, i * 3); Z[i] = l.sz; K.set(l.k, i * 4); B.set(l.b, i * 3); });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aCol', new THREE.BufferAttribute(C, 3)); g.setAttribute('aSz', new THREE.BufferAttribute(Z, 1));
      g.setAttribute('aK', new THREE.BufferAttribute(K, 4)); g.setAttribute('aB', new THREE.BufferAttribute(B, 3)); add(new THREE.Points(g, lampMat), 5); }

    /* ---------- floodlight beams, cooling plumes, mist ---------- */
    const coneAmt = { value: 1 }, coneMat = mat(S.coneV, S.coneF, { ...ADD, side: THREE.DoubleSide }, { uAmt: coneAmt });
    const cx = lay.fresh.reduce((a, f) => a + f.x, 0) / lay.fresh.length, cz = lay.fresh.reduce((a, f) => a + f.z, 0) / lay.fresh.length;
    { const P = [], A = [], B = [], I = [];
      FLOOD.slice(0, 5).forEach((f) => { for (const sp of [-0.5, 0.45]) { const dx = cx - f[0], dz = cz - f[2], dl = Math.hypot(dx, dz) || 1, k = P.length / 3;
        const aim = [f[0] + dx / dl * 9 - dz / dl * 12 * sp, 0, f[2] + dz / dl * 9 + dx / dl * 12 * sp];
        for (const q of [[0, -1], [0, 1], [1, 1], [1, -1]]) { P.push(q[0], q[1], 0); A.push(f[0], f[1], f[2]); B.push(...aim); } I.push(k, k + 1, k + 2, k, k + 2, k + 3); } });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aTop', new THREE.Float32BufferAttribute(A, 3)); g.setAttribute('aAim', new THREE.Float32BufferAttribute(B, 3)); g.setIndex(I);
      add(new THREE.Mesh(g, coneMat), 3); }
    { const per = ctx.mobile ? 6 : 10, src = []; lay.yards.forEach(y => { for (const k of [0, 2, 4]) src.push({ x: y.x + (-4.4 + k * 2.2) * 1, z: y.z, y }); });
      const n = src.length * per, A = new Float32Array(n * 3), B = new Float32Array(n * 4), C = new Float32Array(n * 4);
      src.forEach((sr, a) => { const rate = 0.045 + R() * 0.02, near = clamp(1 - Math.hypot(sr.x - lay.hc.x, sr.z - lay.hc.z) / 46, 0, 1);
        for (let q = 0; q < per; q++) { const k = a * per + q; A.set([sr.x, 1.3, sr.z], k * 3); B.set([q / per + R() * 0.05, rate, 0.8 + R() * 0.5, R()], k * 4); C.set([sr.y.g, sr.y.h, near, 0], k * 4); } });
      const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.setAttribute('position', q.attributes.position);
      g.setAttribute('aSrc', new THREE.InstancedBufferAttribute(A, 3)); g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(B, 4)); g.setAttribute('aSlot', new THREE.InstancedBufferAttribute(C, 4)); g.instanceCount = n;
      add(new THREE.Mesh(g, mat(S.plumeV, S.plumeF, { transparent: true, depthWrite: false })), 4); }
    if (!ctx.mobile) { const m = add(new THREE.Mesh(new THREE.PlaneGeometry(-2 * G.X0 + 80, G.ZE - G.Z0 + 80).rotateX(-Math.PI / 2), mat(S.groundV, S.mistF, { ...ADD })), 2); m.position.set(0, 2.6, (G.Z0 + G.ZE) / 2); }

    /* ---------- camera: four shots, flown between ---------- */
    const pos = new THREE.Vector3(), look = new THREE.Vector3(), tp = new THREE.Vector3(), tl = new THREE.Vector3();
    const L3 = (o, a, b, t) => o.set(lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t));
    function shot(i, s, P, T) {
      const p = s.p[i], m = 1 - (1 - p) * (1 - p), pt = s.portrait;
      if (i === 0) {            // crane up and push in on the building site
        L3(P, pt ? [-10, 7, 300] : [-12, 4.2, 262], pt ? [0, 16, 284] : [2, 11, 252], m); L3(T, pt ? [36, 8, 220] : [38, 7.5, 214], pt ? [40, 4.5, 216] : [44, 5, 212], m);
      } else if (i === 1) {     // high and wide, tracking sideways
        L3(P, pt ? [-250, 150, 470] : [-228, 56, 314], pt ? [-205, 138, 452] : [-184, 47, 300], m); L3(T, pt ? [-20, 0, 40] : [-44, 0, -60], pt ? [-20, 0, 20] : [-40, 0, -60], m);
      } else if (i === 2) {     // low under the wires, pulling back until the substation comes into view
        const e = ease.inOut(p);
        L3(P, pt ? [-150, 5.4, 104] : [-151, 5.6, 92], pt ? [-152, 17, 214] : [-172, 17, 212], e); L3(T, pt ? [-134, 8.5, -200] : [-128, 9, -200], pt ? [-132, 3, 60] : [-108, 2, 70], e);
      } else {                  // orbit above the 13 halls
        const a = lerp(-0.72, -0.36, m), r = lerp(pt ? 128 : 124, pt ? 104 : 98, m), h = lerp(pt ? 96 : 82, pt ? 80 : 66, m);
        P.set(lay.hc.x + Math.sin(a) * r, h, lay.hc.z + 1 + Math.cos(a) * r); T.set(lay.hc.x + (pt ? 0 : 1), 0, lay.hc.z + (pt ? 2 : -3));
      }
    }

    let prev = { built: 0, ring: 0, hot: 0, arrived: false, first: true };
    const count = (s) => {
      const p = s.p; let built = 0, hot = 0; const ring = Math.floor(clamp((p[1] - 0.1) * 1.36, 0, 1) * G.NR);
      for (let n = 1; n <= G.NB; n++) if (p[0] * 0.95 + 0.1 - n / G.NB >= 0) built++;
      for (let k = 1; k <= 13; k++) if (p[3] >= hotStart(k) + 0.03) hot++;
      return { built, ring, hot, arrived: p[2] >= ARRIVE };
    };
    return {
      scene, camera,
      enter(s) { prev = { ...count(s), first: false }; },
      update(s, dt) {
        const p = s.p, t = s.t;
        U.uT.value = t; U.uP.value.set(p[0], p[1], p[2], p[3]);
        // power: pulses come in from the horizon, then a brightening spreads from the substation
        const on = ss(ARRIVE, ARRIVE + 0.1, p[2]), ph = (t * G.PV / G.PP) % 1;
        U.uFront.value.set(720 * (1 - ss(0, ARRIVE, p[2])) - 70, ss(0, 0.06, p[2]));
        U.uPow.value.set(-80 + 760 * ss(ARRIVE, 1, p[2]), ph * 300, 0.35 * (1 - ph) * on, 0.4 * on);
        const lit = ss(0, 0.5, s.enter);
        U.uFlood.value.forEach((f, n) => { f.w = n < 5 ? 13 * lit * (1 - 0.35 * ss(0, 0.3, p[3])) : 3.2 * lit * (1 + 0.9 * on); });
        coneAmt.value = lit * (1 - 0.3 * ss(0, 0.3, p[3]));
        // cranes
        cranes.forEach((c, n) => { const a = c.base + 0.42 * Math.sin(t * c.w + c.ph) + c.dir * 0.75 * ease.inOut(p[0]); c.jib.rotation.y = a;
          const ca = Math.cos(a), sa = Math.sin(a); c.lamps.forEach((l, q) => { const k = (n * 4 + q) * 3; cp[k] = c.x + l[0] * ca + l[2] * sa; cp[k + 1] = c.h + l[1]; cp[k + 2] = c.z - l[0] * sa + l[2] * ca; }); });
        cg.attributes.position.needsUpdate = true;
        // camera
        shot(0, s, pos, look); let lift = 0;
        for (let i = 1; i < 4; i++) { const w = ease.inOut(clamp(p[i] / 0.32)); if (w <= 0) continue; shot(i, s, tp, tl); pos.lerp(tp, w); look.lerp(tl, w); lift += Math.sin(Math.PI * w) * [0, 14, 6, 10][i]; }
        const sw = t * 0.21;
        pos.x += Math.sin(sw) * 1.1 + Math.sin(sw * 2.3 + 1) * 0.35; pos.y += lift + Math.sin(sw * 1.4 + 2) * 0.5; pos.z += Math.cos(sw * 0.8) * 1.2;
        camera.position.copy(pos); camera.up.set(Math.sin(sw * 1.7) * 0.006, 1, 0); camera.lookAt(look);
        frame(camera, s, { fov: 38, x: 0.14, y: 0.04, py: 0.2 });
        U.uPx.value = s.h / (2 * Math.tan(camera.fov * Math.PI / 360)); U.uRes.value.set(s.w, s.h);
        // readout and sound
        const c = count(s), b = s.beat;
        s.hud = b === 0 ? 'edge of the campus\n<b>new halls going up</b>' : b === 1 ? 'lights on\n<b>from the centre out</b>' : b === 2 ? 'power in from the grid\n<b>along the lines</b>'
          : `same cost, one year later\n<i>${Math.max(1, c.hot)} ${c.hot > 1 ? 'halls' : 'hall'}</i>`;
        if (c.built > prev.built) ctx.audio.sfx('thunk', { gain: 0.35, rate: 0.8 + (c.built % 5) * 0.06, pan: 0.3 });
        if (c.ring > prev.ring) ctx.audio.sfx('switch', { gain: 0.5, rate: 0.9 + c.ring * 0.03 });
        if (c.arrived && !prev.arrived) { ctx.audio.sfx('sub', { gain: 0.6 }); ctx.audio.sfx('shimmer', { gain: 0.4 }); }
        if (c.hot > prev.hot) ctx.audio.sfx(c.hot === 1 ? 'ping' : 'tick', { gain: c.hot === 1 ? 0.6 : 0.45, rate: 1 + c.hot * 0.03, pan: 0.25 });
        if (b === 2 && p[2] > 0.02 && prev.p2 <= 0.02) ctx.audio.sfx('riser', { gain: 0.4 });
        prev = { ...c, p2: p[2] };
        ctx.audio.set({ machine: 0.22 + 0.2 * p[0] * (1 - p[1]), hum: 0.2 + 0.25 * p[1] + 0.4 * on, wind: 0.34 });
      },
    };
  },
};
