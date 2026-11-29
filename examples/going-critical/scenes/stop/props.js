// stop: the three exhibits, modelled in code. Units are metres; each builder returns a group standing on y = 0.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { ss, lerp, clamp } from '../../engine/kit.js';

const PI = Math.PI;

/* ---------- a small kit: add primitives by material, get one merged mesh per material ---------- */
export function builder() {
  const bins = new Map(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(), bb = new THREE.Box3(), size = new THREE.Vector3();
  let n = 0;
  const B = {
    add(mat, geom, pos = [0, 0, 0], rot = [0, 0, 0], scale = 1) {
      const g = geom.index ? geom.toNonIndexed() : geom.clone();
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
      // local coordinates for wood grain: longest axis first, with an offset so no two pieces match
      bb.setFromBufferAttribute(g.attributes.position); bb.getSize(size);
      const ax = size.x >= size.y && size.x >= size.z ? [0, 1, 2] : size.y >= size.z ? [1, 2, 0] : [2, 0, 1];
      const P = g.attributes.position, L = new Float32Array(P.count * 3), off = (n++) * 1.618;
      for (let i = 0; i < P.count; i++) { const a = [P.getX(i), P.getY(i), P.getZ(i)]; L[i * 3] = a[ax[0]] + off; L[i * 3 + 1] = a[ax[1]] + off * 0.37; L[i * 3 + 2] = a[ax[2]]; }
      g.setAttribute('aL', new THREE.BufferAttribute(L, 3));
      e.set(rot[0], rot[1], rot[2]); q.setFromEuler(e); const s3 = typeof scale === 'number' ? [scale, scale, scale] : scale;
      m4.compose(v.set(pos[0], pos[1], pos[2]), q, sc.set(s3[0], s3[1], s3[2])); g.applyMatrix4(m4);
      if (!bins.has(mat)) bins.set(mat, []); bins.get(mat).push(g); return B;
    },
    build(group = new THREE.Group()) {
      for (const [mat, gs] of bins) { const mesh = new THREE.Mesh(mergeGeometries(gs, false), mat); mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh); }
      return group;
    },
  };
  return B;
}
const box = (w, h, d, r = 0.004) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, Math.min(w, h, d) * 0.45));
const cyl = (r, h, seg = 28, rTop = r) => new THREE.CylinderGeometry(rTop, r, h, seg);
const X = [0, 0, PI / 2], Z = [PI / 2, 0, 0];     // rotations that lay a y-axis cylinder along x or z
const shadowed = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };

function fromGrid(pos, uv, idx, col) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (col) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}

/* ---------- three-strand rope along any curve: a twisted trefoil section, so the lay shows in silhouette ---------- */
export function ropeGeometry(curve, R, o = {}) {
  const len = curve.getLength(), pitch = o.pitch || R * 5.6, radial = o.radial || 18, segs = o.segs || Math.max(8, Math.ceil(len / (pitch / 10)));
  const fr = curve.computeFrenetFrames(segs, false), b = R / 1.866, a = 0.866 * b * 1.08, third = 2 * PI / 3;
  const pos = [], uv = [], idx = [], P = new THREE.Vector3();
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, s = t * len, tw = 2 * PI * s / pitch + (o.phase || 0); curve.getPointAt(t, P); const N = fr.normals[i], Bn = fr.binormals[i];
    for (let j = 0; j <= radial; j++) {
      const th = 2 * PI * j / radial, al = ((((th - tw) % third) + third) % third) - third / 2;
      const rho = b * Math.cos(al) + Math.sqrt(Math.max(0, a * a - b * b * Math.sin(al) * Math.sin(al)));
      const c = Math.cos(th) * rho, sn = Math.sin(th) * rho;
      pos.push(P.x + N.x * c + Bn.x * sn, P.y + N.y * c + Bn.y * sn, P.z + N.z * c + Bn.z * sn);
      uv.push((th - tw) / (2 * PI), s + (o.s0 || 0));
    }
  }
  const W = radial + 1;
  for (let i = 0; i < segs; i++) for (let j = 0; j < radial; j++) { const p = i * W + j; idx.push(p, p + 1, p + W, p + 1, p + W + 1, p + W); }
  return fromGrid(pos, uv, idx);
}
class Helix extends THREE.Curve {
  constructor(r, y0, y1, turns, a0 = 0) { super(); Object.assign(this, { r, y0, y1, turns, a0 }); }
  getPoint(t, target = new THREE.Vector3()) { const an = this.a0 + t * this.turns * 2 * PI; return target.set(Math.cos(an) * this.r, lerp(this.y0, this.y1, t), Math.sin(an) * this.r); }
}

/* ---------- a flat belt round two pulleys, in the xy plane ---------- */
function beltGeometry(c1, r1, c2, r2, width, thick = 0.005) {
  const dx = c2[0] - c1[0], dy = c2[1] - c1[1], d = Math.hypot(dx, dy), th = Math.atan2(dy, dx), be = Math.asin((r2 - r1) / d), k = PI / 2 + be;
  const pts = [];
  const arc = (c, r, a0, a1, n) => { for (let i = 0; i <= n; i++) { const an = lerp(a0, a1, i / n); pts.push([c[0] + Math.cos(an) * r, c[1] + Math.sin(an) * r, Math.cos(an), Math.sin(an)]); } };
  arc(c2, r2, th - k, th + k, 28); arc(c1, r1, th + k, th + 2 * PI - k, 14);
  const pos = [], uv = [], idx = [], n = pts.length, hw = width / 2;
  for (let i = 0; i <= n; i++) { const p = pts[i % n];
    pos.push(p[0], p[1], -hw, p[0], p[1], hw, p[0] + p[2] * thick, p[1] + p[3] * thick, hw, p[0] + p[2] * thick, p[1] + p[3] * thick, -hw);
    for (let k2 = 0; k2 < 4; k2++) uv.push(k2 / 4, i / n); }
  for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) { const a = i * 4 + j, b = i * 4 + (j + 1) % 4, c = a + 4, e = b + 4; idx.push(a, b, c, b, e, c); }
  const g = fromGrid(pos, uv, idx).toNonIndexed(); g.computeVertexNormals(); return g;     // flat faces
}

/* ---------- 01: a control rod on a simple motor drive ---------- */
export function rodDrive(M) {
  const g = new THREE.Group(), B = builder();
  const timber = M.timber(), frame = M.dark(0x1d2023, 0.46), steel = M.steel(), enamel = M.enamel(0x24363a), belt = M.rubber(), rodMat = M.rod(2.5, 0.1);
  const RY = 0.66;                                                   // height of the rod's centre line
  // skid: two runners and four ties
  for (const z of [-0.2, 0.2]) B.add(timber, box(2.5, 0.07, 0.09, 0.008), [0, 0.035, z]);
  for (const x of [-1.05, -0.15, 0.55, 1.02]) B.add(timber, box(0.12, 0.036, 0.6, 0.006), [x, 0.088, 0]);
  // two guide stands with a roller under the rod and cheeks either side
  for (const x of [-1.05, -0.15]) {
    B.add(frame, box(0.2, 0.012, 0.26, 0.003), [x, 0.112, 0]);
    B.add(frame, box(0.048, 0.47, 0.048, 0.006), [x, 0.352, 0]);
    B.add(frame, box(0.02, 0.3, 0.02, 0.004), [x, 0.25, 0.075], [-0.52, 0, 0]); B.add(frame, box(0.02, 0.3, 0.02, 0.004), [x, 0.25, -0.075], [0.52, 0, 0]);
    B.add(frame, box(0.1, 0.014, 0.085, 0.003), [x, 0.59, 0]);
    for (const z of [-0.03, 0.03]) B.add(frame, box(0.085, 0.17, 0.008, 0.003), [x, 0.668, z]);
    B.add(steel, cyl(0.02, 0.05, 20), [x, RY - 0.05 - 0.02, 0], Z); B.add(steel, cyl(0.011, 0.075, 16), [x, RY + 0.05 + 0.013, 0], Z);
    for (const sx of [-0.07, 0.07]) for (const sz of [-0.1, 0.1]) B.add(steel, cyl(0.009, 0.012, 6), [x + sx, 0.121, sz]);
  }
  // drive: deck plate, pedestals with the axle, motor, control box
  B.add(frame, box(0.82, 0.012, 0.52, 0.003), [0.79, 0.112, 0]);
  const AX = 0.56, AY = RY - 0.05 - 0.07;                            // axle: its drum touches the underside of the rod
  for (const z of [-0.085, 0.1]) { B.add(frame, box(0.11, AY - 0.118 + 0.045, 0.022, 0.004), [AX, (AY + 0.045 + 0.118) / 2, z]); B.add(steel, cyl(0.036, 0.034, 20), [AX, AY, z], Z); }
  B.add(steel, cyl(0.014, 0.42, 16), [AX, AY, 0.045], Z);
  // motor, axis along z
  const MX = 0.96, MY = 0.118 + 0.035 + 0.118, MZ = -0.03;
  B.add(frame, box(0.24, 0.035, 0.24, 0.006), [MX, 0.1355, MZ]);
  B.add(enamel, cyl(0.112, 0.25, 40), [MX, MY, MZ], Z);
  for (let i = 0; i < 9; i++) B.add(enamel, cyl(0.121, 0.009, 40), [MX, MY, MZ - 0.1 + i * 0.025], Z);
  for (const s of [-1, 1]) { B.add(enamel, cyl(0.104, 0.05, 36, 0.07), [MX, MY, MZ + s * 0.15], [s * PI / 2, 0, 0]); B.add(frame, cyl(0.045, 0.022, 20), [MX, MY, MZ + s * 0.183], Z); }
  B.add(frame, box(0.085, 0.05, 0.1, 0.006), [MX, MY + 0.125, MZ]);     // terminal box
  B.add(steel, cyl(0.011, 0.11, 12), [MX, MY, MZ + 0.24], Z);
  // control box on a post at the end, with a lever
  const CX = 1.2;
  B.add(frame, box(0.04, 0.52, 0.04, 0.005), [CX, 0.378, 0.02]); B.add(enamel, box(0.17, 0.22, 0.1, 0.012), [CX, 0.74, 0.02]);
  B.add(steel, box(0.1, 0.06, 0.006, 0.002), [CX, 0.7, 0.073]); B.add(steel, cyl(0.006, 0.07, 10), [CX - 0.02, 0.715, 0.1], [1.1, 0, 0.3]); B.add(frame, cyl(0.011, 0.02, 12), [CX - 0.02, 0.731, 0.133], [1.1, 0, 0.3]);
  B.add(frame, cyl(0.02, 0.012, 16), [CX, 0.8, 0.074], Z);                                            // lamp bezel
  // conduit from the box down to the motor
  const cond = new THREE.CatmullRomCurve3([new THREE.Vector3(CX, 0.63, 0.0), new THREE.Vector3(CX - 0.03, 0.5, -0.05), new THREE.Vector3(1.08, 0.44, -0.04), new THREE.Vector3(MX, MY + 0.15, MZ)]);
  B.add(frame, new THREE.TubeGeometry(cond, 24, 0.009, 8));
  B.build(g);
  // the belt, static
  const WZ = 0.2, R2 = 0.165, R1 = 0.036;
  const bm = shadowed(new THREE.Mesh(beltGeometry([MX, MY], R1, [AX, AY], R2, 0.024), belt)); bm.position.z = WZ; g.add(bm);
  // parts that turn: the big pulley with its drum, the motor pulley
  const WB = builder();
  WB.add(frame, new THREE.TorusGeometry(R2 - 0.012, 0.014, 10, 56)); WB.add(frame, cyl(0.04, 0.05, 20), [0, 0, 0], Z);
  for (let i = 0; i < 5; i++) { const an = i / 5 * 2 * PI; WB.add(frame, box(0.02, R2 - 0.04, 0.012, 0.004), [Math.cos(an) * (R2 * 0.5), Math.sin(an) * (R2 * 0.5), 0], [0, 0, an - PI / 2]); }
  WB.add(belt, cyl(0.07, 0.07, 28), [0, 0, -WZ], Z);                  // rubber drum under the rod
  const wheel = WB.build(); wheel.position.set(AX, AY, WZ); g.add(wheel);
  const PB = builder(); PB.add(steel, cyl(R1, 0.03, 20), [0, 0, 0], Z); for (const s of [-1, 1]) PB.add(steel, cyl(R1 + 0.008, 0.004, 20), [0, 0, s * 0.016], Z); PB.add(frame, box(0.016, 0.05, 0.004, 0.001), [0, 0, 0.019]);
  const pulley = PB.build(); pulley.position.set(MX, MY, WZ); g.add(pulley);
  // the rod itself: a long flat strip, face to the viewer, with a clamp at the driven end
  const rod = new THREE.Group();
  rod.add(shadowed(new THREE.Mesh(box(2.5, 0.1, 0.02, 0.003), rodMat)));
  const cl = shadowed(new THREE.Mesh(box(0.05, 0.13, 0.036, 0.004), frame)); cl.position.x = 1.2; rod.add(cl);
  rod.position.set(-0.28, RY, 0); g.add(rod);
  // pilot lamp: the one hot thing in the room
  const lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 0.5, 0.09) });
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.013, 12, 8), lampMat); lamp.position.set(CX, 0.8, 0.084); g.add(lamp);
  return { group: g, rod, wheel, pulley, lampMat, rodX: -0.28, drumR: 0.07, ratio: R2 / R1 };
}

/* ---------- 02: an axe ---------- */
function axeHead() {
  const NU = 34, NW = 26, pos = [], col = [], uv = [], idx = [];
  const xp = -0.06;                                                   // the poll (flat back)
  const yt = (u) => 0.038 + 0.032 * Math.pow(ss(0.3, 1, u), 1.4) - 0.007 * Math.sin(PI * clamp(u / 0.55));
  const yb = (u) => -0.038 - 0.088 * Math.pow(ss(0.2, 1, u), 1.25) + 0.009 * Math.sin(PI * clamp(u / 0.5));
  const th = (u) => { const eye = 0.0195 + 0.004 * Math.exp(-Math.pow((u - 0.2) / 0.13, 2)); return u < 0.82 ? lerp(eye, 0.0048, ss(0.3, 0.82, u)) : 0.0048 * (1 - (u - 0.82) / 0.18); };
  for (let i = 0; i <= NU; i++) { const u = i / NU, T = yt(u), Bm = yb(u), hc = (T + Bm) / 2, hh = (T - Bm) / 2, t = th(u);
    for (let j = 0; j < NW; j++) { const w = j / NW * 2 * PI, cs = Math.cos(w), sn = Math.sin(w), n = 5;
      const cy = Math.sign(cs) * Math.pow(Math.abs(cs), 2 / n), cz = Math.sign(sn) * Math.pow(Math.abs(sn), 2 / n);
      const y = hc + hh * cy, z = t * cz, v = (y - Bm) / (T - Bm), xe = 0.162 - 0.034 * Math.pow(2 * v - 1, 2);
      pos.push(lerp(xp, xe, u), y, z); uv.push(u, v);
      const bev = ss(0.77, 0.82, u), c = lerp(0.055, 0.95, bev); col.push(c, c * 1.01, c * 1.04); } }
  for (let i = 0; i < NU; i++) for (let j = 0; j < NW; j++) { const a = i * NW + j, b = i * NW + (j + 1) % NW, c = a + NW, d = b + NW; idx.push(a, b, c, b, d, c); }
  const cap = pos.length / 3; pos.push(xp, 0, 0); uv.push(0, 0.5); col.push(0.055, 0.055, 0.057);
  for (let j = 0; j < NW; j++) idx.push(cap, (j + 1) % NW, j);
  return fromGrid(pos, uv, idx, col);
}
function axeHandle() {
  const LEN = 0.846, NY = 46, NR = 16, pos = [], uv = [], idx = [];
  const tab = (T, y) => { for (let i = 1; i < T.length; i++) if (y <= T[i][0]) return lerp(T[i - 1][1], T[i][1], ss(T[i - 1][0], T[i][0], y)); return T[T.length - 1][1]; };
  const A = [[0, 0.019], [0.012, 0.0285], [0.06, 0.0245], [0.16, 0.0185], [0.4, 0.0195], [0.62, 0.0205], [0.72, 0.0235], [0.76, 0.0195], [LEN, 0.0185]];   // half-width in the plane of the blade
  const Bz = [[0, 0.011], [0.012, 0.0165], [0.07, 0.015], [0.18, 0.0125], [0.5, 0.0135], [0.72, 0.0145], [0.76, 0.0125], [LEN, 0.012]];                  // half-thickness
  const x0 = (y) => 0.04 * Math.pow(1 - Math.min(y / 0.15, 1), 2) - 0.013 * Math.sin(PI * clamp((y - 0.1) / 0.66)) ;     // fawn's foot at the end, a slight belly in the middle
  for (let i = 0; i <= NY; i++) { const y = LEN * Math.pow(i / NY, 1.0), a = tab(A, y), b = tab(Bz, y), xc = x0(y);
    for (let j = 0; j <= NR; j++) { const w = j / NR * 2 * PI; pos.push(xc + Math.cos(w) * a, y, Math.sin(w) * b); uv.push(j / NR, y); } }
  const W = NR + 1;
  for (let i = 0; i < NY; i++) for (let j = 0; j < NR; j++) { const p = i * W + j; idx.push(p, p + W, p + 1, p + 1, p + W, p + W + 1); }
  const c0 = pos.length / 3; pos.push(x0(0), -0.003, 0); uv.push(0.5, 0); for (let j = 0; j < NR; j++) idx.push(c0, j, j + 1);
  const c1 = pos.length / 3; pos.push(x0(LEN), LEN + 0.002, 0); uv.push(0.5, 1); for (let j = 0; j < NR; j++) idx.push(c1, NY * W + j + 1, NY * W + j);
  return fromGrid(pos, uv, idx);
}
export function axe(M) {
  const g = new THREE.Group();
  const head = shadowed(new THREE.Mesh(axeHead(), M.forged())); head.scale.set(1.16, 1.16, 1.05); head.position.set(-0.002, 0.796, 0); g.add(head);
  g.add(shadowed(new THREE.Mesh(axeHandle(), M.hickory())));
  return g;
}

/* ---------- 02: the post, the rope made fast to it, and the long taut run up into the dark ---------- */
export function ropePost(M, o) {
  const g = new THREE.Group(), B = builder(), R = 0.021;
  const timber = M.timber([0.045, 0.03, 0.018], [0.17, 0.12, 0.075]), frame = M.dark(0x17191b, 0.5), rope = M.rope(), ropeUp = M.rope(true);
  B.add(timber, cyl(0.074, 0.6, 28, 0.066), [0, 0.3, 0]); B.add(timber, cyl(0.066, 0.02, 28, 0.05), [0, 0.61, 0]);
  B.add(frame, cyl(0.125, 0.014, 28), [0, 0.007, 0]); B.add(frame, cyl(0.084, 0.05, 28, 0.078), [0, 0.04, 0]); B.add(frame, cyl(0.0695, 0.026, 28, 0.0685), [0, 0.555, 0]);
  for (let i = 0; i < 4; i++) { const an = i / 4 * 2 * PI + 0.6; B.add(frame, cyl(0.011, 0.012, 6), [Math.cos(an) * 0.103, 0.02, Math.sin(an) * 0.103]); }
  // turns round the post, then two crossing hitches where the standing part leaves
  const y0 = 0.3, turns = 3.6, y1 = y0 + turns * R * 2.02, aEnd = -PI / 2 + 1.0, a0 = aEnd - turns * 2 * PI;
  B.add(rope, ropeGeometry(new Helix(0.07 + R * 0.92, y0, y1, turns, a0), R, { radial: 14 }));
  B.add(rope, ropeGeometry(new Helix(0.07 + R * 2.2, y0 + 0.02, y1 + 0.012, 1.15, aEnd - 1.2), R, { radial: 14, phase: 1 }));
  // the tail: slack, dropping to the floor and lying there, which is what makes the standing part look tight
  const tail = new THREE.CatmullRomCurve3([[0.1, y0 + 0.03, -0.06], [0.15, 0.24, -0.1], [0.18, 0.11, -0.17], [0.21, 0.035, -0.27], [0.29, R, -0.37], [0.43, R, -0.39], [0.52, R, -0.3], [0.5, R, -0.19]].map(p => new THREE.Vector3(...p)), false, 'catmullrom', 0.5);
  B.add(rope, ropeGeometry(tail, R, { radial: 14, phase: 2 }));
  B.add(timber, cyl(R * 1.04, 0.028, 12), [0.5, R, -0.196], [PI / 2, 0, 0.1]);                               // whipping on the cut end
  B.build(g);
  // the standing part: dead straight from the post to a sheave far overhead
  const rr = 0.07 + R * 0.92, S = new THREE.Vector3(Math.cos(aEnd) * rr, y1 - 0.01, Math.sin(aEnd) * rr), top = o.top.clone(), dir = top.clone().sub(S), full = dir.length(); dir.normalize();
  const near = Math.min(4.6, full * 0.5), mid = S.clone().addScaledVector(dir, near);
  g.add(shadowed(new THREE.Mesh(ropeGeometry(new THREE.LineCurve3(S, mid), R, { radial: 18 }), ropeUp)));
  const far = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.9, R * 0.9, full - near, 6, 1, true), ropeUp);
  far.geometry.translate(0, (full - near) / 2, 0); far.position.copy(mid); far.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir); g.add(far);
  return { group: g, start: S, dir, length: full };
}

/* ---------- 03: buckets of cadmium solution ---------- */
export function bucket(M, o = {}) {
  const g = new THREE.Group(), B = builder(), galv = M.galv(), steel = M.steel(0x8d9093, 0.4), timber = M.timber([0.07, 0.045, 0.025], [0.26, 0.19, 0.12]);
  const H = 0.3, rw = (y) => lerp(0.121, 0.153, y / H), P = [];
  const bead = (y) => 0.0038 * (Math.exp(-Math.pow((y - 0.098) / 0.007, 2)) + Math.exp(-Math.pow((y - 0.208) / 0.007, 2)));
  P.push([0, 0.008], [0.106, 0.008], [0.112, 0.003], [0.117, 0], [0.1205, 0.003]);
  for (let i = 0; i <= 44; i++) { const y = 0.006 + (H - 0.01) * i / 44; P.push([rw(y) + bead(y), y]); }
  P.push([0.157, 0.297], [0.1605, 0.3015], [0.161, 0.306], [0.1585, 0.31], [0.154, 0.3115], [0.15, 0.3095], [0.1485, 0.305]);
  for (let i = 0; i <= 10; i++) { const y = lerp(0.3, 0.02, i / 10); P.push([rw(y) - 0.0032, y]); }
  P.push([0.1, 0.017], [0, 0.017]);
  B.add(galv, new THREE.LatheGeometry(P.map(p => new THREE.Vector2(p[0], p[1])), 64));
  // ears and the wire bail, dropped onto the rim
  for (const s of [-1, 1]) { B.add(galv, box(0.012, 0.05, 0.04, 0.003), [s * 0.158, 0.276, 0]); B.add(steel, cyl(0.007, 0.008, 10), [s * 0.166, 0.284, 0], X); }
  const fold = o.fold ?? 1.37, bail = builder(), BR = 0.166;
  bail.add(steel, new THREE.TorusGeometry(BR, 0.005, 8, 48, PI)); bail.add(timber, cyl(0.0125, 0.1, 14), [0, BR, 0], X);
  const bg = bail.build(); bg.position.y = 0.284; bg.rotation.x = fold; g.add(bg);
  B.build(g);
  // the liquid: a disc just under the rim
  const fill = o.fill ?? 0.262, lm = M.liquid();
  const liq = new THREE.Mesh(new THREE.CircleGeometry(rw(fill) - 0.004, 56), lm); liq.rotation.x = -PI / 2; liq.position.y = fill; liq.receiveShadow = true; g.add(liq);
  return g;
}

/* ---------- a small wedge with a number on its face ---------- */
export function plate(text, M) {
  const g = new THREE.Group(), W = 0.3, Hh = 0.13, D = 0.11, sh = new THREE.Shape();
  sh.moveTo(0, 0); sh.lineTo(D, 0); sh.lineTo(D * 0.42, Hh); sh.lineTo(D * 0.3, Hh); sh.lineTo(0, 0);
  const wedge = new THREE.ExtrudeGeometry(sh, { depth: W, bevelEnabled: false }); wedge.translate(0, 0, -W / 2); wedge.rotateY(-PI / 2);   // sloped face looks along +z
  g.add(shadowed(new THREE.Mesh(wedge, M.dark(0x0c0d0e, 0.55))));
  const slope = Math.atan2(D * 0.58, Hh), face = Math.hypot(D * 0.58, Hh), h = face * 0.78, w = h * text.aspect;
  const mat = new THREE.MeshBasicMaterial({ map: text.texture, transparent: true, depthWrite: false, color: 0x000000 });
  const label = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); label.rotation.x = -slope; label.position.set(0, Hh / 2 + 0.0015, D * 0.71 + 0.0025); g.add(label);
  return { group: g, mat };
}
