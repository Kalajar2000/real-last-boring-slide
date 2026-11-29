// court: the pile. About 2,500 graphite bricks, each its own instance, plus the timber cradle that carries the bulge.
import * as THREE from 'three';
import { rng } from '../../engine/kit.js';
import { K, CORE, patch, boxes, HOT_PARS, HOT_LIGHT } from './shared.js';

const BL = 1, BW = 0.25, BH = 0.25;
// the spare bricks stand where the daylight lands: a spot in the room, turned into the pile's own frame
const SW = [2.5, 6.1], SPARE = [SW[0] * Math.cos(K.ROT) - SW[1] * Math.sin(K.ROT), SW[0] * Math.sin(K.ROT) + SW[1] * Math.cos(K.ROT)];

export function buildPile(U) {
  const R = rng(1942), group = new THREE.Group();
  /* ---------- bricks ---------- */
  const list = [];
  K.LAYERS.forEach((S, li) => {
    const alongX = li % 2 === 0, nL = S, nW = S * 4, y = K.BASE + li * BH + BH / 2;
    const fuelLayer = li % 3 !== 2;
    for (let a = 0; a < nL; a++) for (let b = 0; b < nW; b++) {
      const u = (a - (nL - 1) / 2) * BL, w = (b - (nW - 1) / 2) * BW;
      if (li === K.LAYERS.length - 1 && w > 0.3 && u > 0.4) continue;                       // the top course is not finished
      if (li === 6 && Math.abs(w - K.ROD.z) < 0.01) continue;                               // the slot the control rod runs in
      list.push({ x: alongX ? u : w, y, z: alongX ? w : u, rot: alongX ? 0 : Math.PI / 2, fuel: fuelLayer && R() < 0.6 ? 1 : 0, j: 1 });
    }
  });
  // spare bricks stacked on a pallet where the daylight lands
  for (let l = 0; l < 3; l++) for (let b = 0; b < (l === 2 ? 3 : 4); b++) {
    const cross = l % 2 === 1, c = (b - 1.5) * 0.252;
    list.push({ x: SPARE[0] + (cross ? c : 0), y: 0.06 + l * BH + BH / 2, z: SPARE[1] + (cross ? 0 : c), rot: cross ? Math.PI / 2 : 0, fuel: 0, j: 0 });
  }
  const n = list.length;
  const geo = new THREE.BoxGeometry(BL - 0.008, BH - 0.007, BW - 0.007);
  const seed = new Float32Array(n), fuel = new Float32Array(n);
  const mat = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0 }), {
    key: 'brick', uniforms: U,
    vpars: /* glsl */`attribute float aSeed; attribute float aFuel; varying float vSeed; varying float vFuel; varying vec3 vAx; varying vec3 vAy; varying vec3 vAz;`,
    vmain: /* glsl */`vSeed = aSeed; vFuel = aFuel;
      #ifdef USE_INSTANCING
        mat3 bim = mat3(instanceMatrix); vAx = normalize(normalMatrix * bim[0]); vAy = normalize(normalMatrix * bim[1]); vAz = normalize(normalMatrix * bim[2]);
      #else
        vAx = normalMatrix[0]; vAy = normalMatrix[1]; vAz = normalMatrix[2];
      #endif`,
    fpars: /* glsl */`uniform float uHeat, uT; uniform vec3 uCore; varying float vSeed; varying float vFuel; varying vec3 vAx; varying vec3 vAy; varying vec3 vAz;`,
    color: /* glsl */`
      vec3 bn = abs(vLN); vec2 fc, fh; vec3 ax1, ax2;
      if (bn.x > .5) { fc = vLP.zy; fh = vec2(.1215); ax1 = vAz; ax2 = vAy; }
      else if (bn.y > .5) { fc = vLP.xz; fh = vec2(.496, .1215); ax1 = vAx; ax2 = vAz; }
      else { fc = vLP.xy; fh = vec2(.496, .1215); ax1 = vAx; ax2 = vAy; }
      fc = clamp(fc, -fh, fh); vec2 de = fh - abs(fc); float edge = max(min(de.x, de.y), 0.);
      float saw = vnoise(vec2(fc.x * 4. + vSeed * 91., fc.y * 520. + vSeed * 17.)); float speck = hash12(floor(fc * 900.) + vSeed * 13.);
      float blot = vnoise(fc * 14. + vSeed * 53.);
      float scr = vnoise(vec2(fc.x * 3. + fc.y * 40. + vSeed * 7., fc.y * 300. - fc.x * 20.));
      vec3 gcol = vec3(.10, .104, .114) * (.6 + .7 * vSeed) * (.86 + .05 * saw + .2 * blot + .08 * smoothstep(.78, .92, scr) + .1 * speck);
      gcol *= mix(.3, 1., smoothstep(0., .012, edge));
      float chip = smoothstep(.62, .9, vnoise(fc * 60. + vSeed * 31.)) * smoothstep(.03, .0, edge); gcol *= 1. - .5 * chip;
      float sl = 0., ring = 0.; vec2 sv = vec2(0.);
      if (vFuel > .5) { sv = bn.x > .5 ? fc : vec2(abs(fc.x) - .25, fc.y) * vec2(sign(fc.x), 1.); float sr = length(sv); sl = smoothstep(.044, .039, sr); ring = smoothstep(.054, .045, sr) - sl; }
      float pit = vnoise(sv * 260. + vSeed * 77.);
      gcol = mix(gcol, vec3(.17, .165, .155) * (.6 + .7 * pit) * (.85 + .3 * blot), sl); gcol *= 1. - .82 * ring;
      diffuseColor.rgb = gcol;`,
    rough: /* glsl */`roughnessFactor = mix(mix(.3, .6, fract(vSeed * 7.31)) + .06 * saw + .12 * blot + .1 * chip, .34 + .2 * pit, sl); metalnessFactor = mix(.45, .8, sl);`,
    normal: /* glsl */`{ vec2 sg = sign(fc); float bx = smoothstep(.018, 0., de.x), by = smoothstep(.018, 0., de.y);
      normal = normalize(normal + ax1 * sg.x * bx * .85 + ax2 * sg.y * by * .85 + (ax1 * (fract(vSeed * 13.7) - .5) + ax2 * (fract(vSeed * 29.3) - .5)) * .09
        + (ax1 * sv.x + ax2 * sv.y) * (sl * 9. - ring * 16.)); }`,
    emissive: /* glsl */`{
      float rr = length((vWP - uCore) * vec3(1., 1.15, 1.));
      float RR = 3.2 + 2.9 * pow(uHeat, .36);
      float on = step(.0004, uHeat);
      float gs = smoothstep(RR, RR - 1.3, rr) * on;                 // the slugs light as a front moving out from the core
      float gm = smoothstep(RR - .5, RR - 3.3, rr) * on;            // the joints follow behind it
      float fl = .7 + .3 * sin(uT * (1.3 + vSeed * 3.) + vSeed * 60.);
      vec3 hc = mix(HOT, vec3(1., .17, .03), gm * uHeat);
      float leak = vnoise(vWP.xy * 2.3 + vWP.z * 1.7 + vSeed * 3.); leak = leak * leak * leak * 2.4;
      float seam = (exp(-de.y / .013) + .22 * exp(-de.x / .013)) * leak * (.4 + 1.2 * fract(vSeed * 3.77));
      totalEmissiveRadiance += hc * (gs * sl * fl * (.9 + 2.7 * uHeat) * pow(uHeat, .3) + gm * (seam * 1.9 * uHeat * uHeat + .02 * uHeat * uHeat));
    }`,
  });
  const bricks = new THREE.InstancedMesh(geo, mat, n);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  list.forEach((b, i) => {
    let rot = b.rot, x = b.x, z = b.z;
    let y = b.y;
    if (b.j) { const along = (R() - 0.5) * 0.036, across = (R() - 0.5) * 0.018; rot += (R() - 0.5) * 0.012; y += (R() - 0.5) * 0.003;
      if (b.rot === 0) { x += along; z += across; } else { z += along; x += across; } }
    else { x += (R() - 0.5) * 0.02; z += (R() - 0.5) * 0.02; rot += (R() - 0.5) * 0.05; }
    e.set(0, rot, 0); q.setFromEuler(e); p.set(x, y, z); m.compose(p, q, one); bricks.setMatrixAt(i, m); seed[i] = R(); fuel[i] = b.fuel;
  });
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 1)); geo.setAttribute('aFuel', new THREE.InstancedBufferAttribute(fuel, 1));
  bricks.instanceMatrix.needsUpdate = true; bricks.castShadow = true; bricks.receiveShadow = true; bricks.frustumCulled = false;
  group.add(bricks);

  /* ---------- timber: platform, cradle under the bulge, corner posts ---------- */
  const T = [];
  for (let i = 0; i < 24; i++) T.push({ p: [(R() - 0.5) * 0.12, K.BASE / 2, -3.5 + 7 / 48 + i * 7 / 24], s: [7.3 + R() * 0.25, K.BASE - 0.01, 7 / 24 - 0.012] });   // platform beams
  const yl = K.BASE + 1 - 0.125;                                                                                                // ledger under the wide courses
  T.push({ p: [0, yl, 3.26], s: [7.06, 0.24, 0.46] }, { p: [0, yl, -3.26], s: [7.06, 0.24, 0.46] }, { p: [3.26, yl, 0], s: [0.46, 0.24, 6.1] }, { p: [-3.26, yl, 0], s: [0.46, 0.24, 6.1] });
  for (let i = 0; i < 7; i++) { const x = -3.38 + i * 6.76 / 6; for (const z of [3.38, -3.38]) T.push({ p: [x, K.BASE + 0.375, z], s: [0.19, 0.75, 0.19], r: [0, (R() - 0.5) * 0.1, 0] }); }
  for (let i = 1; i < 6; i++) { const z = -3.38 + i * 6.76 / 6; for (const x of [3.38, -3.38]) T.push({ p: [x, K.BASE + 0.375, z], s: [0.19, 0.75, 0.19], r: [0, (R() - 0.5) * 0.1, 0] }); }
  // diagonal braces in the end bays
  const bay = 6.76 / 6, bl = Math.hypot(bay, 0.62), ba = Math.atan2(0.62, bay);
  for (const sgn of [-1, 1]) for (const z of [3.44, -3.44]) T.push({ p: [sgn * (3.38 - bay / 2), K.BASE + 0.37, z], s: [bl, 0.11, 0.045], r: [0, 0, sgn * ba] });
  for (const sgn of [-1, 1]) for (const x of [3.44, -3.44]) T.push({ p: [x, K.BASE + 0.37, sgn * (3.38 - bay / 2)], s: [0.045, 0.11, bl], r: [-sgn * ba, 0, 0] });
  // a ladder left leaning on the far end of the dark side
  { const lx = 3.52, lz = -2.35, top = K.BASE + 3.0, lean = 0.27, len = top / Math.cos(lean) + 0.5;
    for (const dz of [-0.2, 0.2]) T.push({ p: [lx + Math.sin(lean) * len / 2 + 0.02, Math.cos(lean) * len / 2, lz + dz], s: [0.045, len, 0.07], r: [0, 0, -lean] });
    for (let i = 1; i < 12; i++) { const h = i * 0.3; T.push({ p: [lx + Math.sin(lean) * (len - h / Math.cos(lean)) + 0.02, h, lz], s: [0.03, 0.03, 0.4] }); } }
  // pallet under the spare bricks
  T.push({ p: [SPARE[0], 0.03, SPARE[1]], s: [1.25, 0.055, 1.25] });
  const timber = boxes(T, woodMaterial(U, 'timber', [0.8, 0.8, 0.82]));
  group.add(timber);
  return { group, bricks, count: n };
}

// Rough-sawn timber for instanced unit boxes: the grain follows the longest side of each piece.
export function woodMaterial(U, key, tint, rough = 0.82) {
  return patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: rough, metalness: 0 }), {
    key: 'wood-' + key, uniforms: { ...U, uTint: { value: new THREE.Vector3(tint[0], tint[1], tint[2]) } },
    vpars: /* glsl */`varying vec3 vSc; varying float vId;`,
    vmain: /* glsl */`
      #ifdef USE_INSTANCING
        vSc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); vId = fract(sin(dot(instanceMatrix[3].xyz, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
      #else
        vSc = vec3(1.); vId = .5;
      #endif`,
    fpars: /* glsl */`uniform vec3 uTint; varying vec3 vSc; varying float vId; ${HOT_PARS}`,
    emissive: HOT_LIGHT,
    color: /* glsl */`
      vec3 lp = vLP * vSc; float al, a1, a2;
      if (vSc.x >= vSc.y && vSc.x >= vSc.z) { al = lp.x; a1 = lp.y; a2 = lp.z; } else if (vSc.y >= vSc.z) { al = lp.y; a1 = lp.x; a2 = lp.z; } else { al = lp.z; a1 = lp.x; a2 = lp.y; }
      float grain = vnoise(vec2(al * 2.4 + vId * 31., (a1 + a2 * 1.7) * 60. + vId * 11.));
      float figure = vnoise(vec2(al * .7 + vId * 7., (a1 - a2) * 9.));
      diffuseColor.rgb = mix(vec3(.105, .090, .072), vec3(.19, .162, .128), vId) * (.62 + .5 * grain) * (.8 + .4 * figure) * uTint;`,
    rough: /* glsl */`roughnessFactor = clamp(roughnessFactor - .12 + .22 * grain, .2, 1.);`,
  });
}
