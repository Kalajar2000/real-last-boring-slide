// wall: a wall of tiny light cells in a vast dark hall. One cell is one 2-second task; the lit count doubles about 15 times.
import * as THREE from 'three';
import { CONTENT } from '../content.js';
import { frame, ss, lerp, clamp, ease, damp, rng } from '../engine/kit.js';
import { FRAG, DUST_VERT, DUST_FRAG } from './wall/shaders.js';

// METR time horizons: year, seconds, model. Lit cells = seconds / 2.
const M = [[2019.12, 2, 'GPT-2'], [2020.37, 9, 'GPT-3'], [2022.2, 36, 'GPT-3.5'], [2023.2, 240, 'GPT-4'], [2024.45, 660, 'Claude 3.5 Sonnet'], [2024.95, 2280, 'o1'], [2025.15, 3600, 'Claude 3.7 Sonnet'], [2025.29, 7260, 'o3'], [2025.6, 12840, 'GPT-5'], [2025.9, 19200, 'Claude Opus 4.5'], [2025.95, 23640, 'GPT-5.2'], [2026.1, 43140, 'Claude Opus 4.6'], [2026.29, 57600, 'Claude Mythos Preview']];
const NFULL = 28800;                                   // 57,600 s / 2
// the next doublings as exact areas in cells: 32 h, 64 h, 128 h, and the 174 h trend mark
const OUT = [[256, 225, '32 h'], [512, 225, '64 h'], [512, 450, '128 h'], [696, 450, '174 h · May 2027 on trend']];
const SK = 0.5;                                        // kick plate under the first row of cells
const RUN = 9.5, DUR1 = 10.5;                          // the run through the table, inside beat 1
const fmtT = (s) => s < 60 ? `${Math.round(s)} s` : s < 3600 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(s < 36000 ? 1 : 0)} h`;

// where the table stands at run progress q: years pass evenly, the count is interpolated in log space between rows
function table(q) {
  const yr = lerp(M[0][0], M[M.length - 1][0], q);
  let i = 0; while (i < M.length - 2 && yr > M[i + 1][0]) i++;
  const f = clamp((yr - M[i][0]) / (M[i + 1][0] - M[i][0]));
  const n = lerp(Math.log2(M[i][1] / 2), Math.log2(M[i + 1][1] / 2), f);
  return { yr, n, model: f >= 1 ? M[i + 1][2] : M[i][2] };
}
// the first N cells in Z order are at most 15 rectangles: one per set bit of N
function demorton(i) { let x = 0, y = 0; for (let b = 0; b < 8; b++) { x |= ((i >> (2 * b)) & 1) << b; y |= ((i >> (2 * b + 1)) & 1) << b; } return [x, y]; }
function rectsFor(N, arr) {
  let pre = 0, k = 0, bw = 1, bh = 1;
  for (let b = 14; b >= 0; b--) if (N & (1 << b)) { const [x, y] = demorton(pre), w = 1 << ((b + 1) >> 1), h = 1 << (b >> 1); if (arr) arr[k++].set(x, y, x + w, y + h); bw = Math.max(bw, x + w); bh = Math.max(bh, y + h); pre += 1 << b; }
  if (arr) for (; k < 15; k++) arr[k].set(0, 0, 0, 0);
  return [bw, bh];
}

export default {
  id: 'wall', title: 'The doubling wall', enterWith: 'dots',
  grade: { bloom: 0.3, threshold: 1.1, halation: 0.12, vignette: 0.46, grain: 0.045, contrast: 1.07 },
  beats: CONTENT.wall.map((c, i) => ({ ...c, ...[{ delay: 0.3, dur: 3.2, hold: 4.5 }, { dur: DUR1, hold: 3.5 }, { dur: 6.5, hold: 5.5 }][i] })),
  create(ctx) {
    const camera = new THREE.PerspectiveCamera(38, 1, 0.05, 20000);
    const rects = Array.from({ length: 15 }, () => new THREE.Vector4());
    const P = ctx.pass(FRAG, {
      uIP: new THREE.Matrix4(), uCW: new THREE.Matrix4(), uCam: new THREE.Vector3(), uPx: 0.002, uT: 0,
      uCount: 1, uN: 0, uHeatK: 4, uHeatOn: 0, uEmber: 0, uIgnite: 1, uHazeK: 0, uHotFill: 0, uLevel: 1.5, uSmall: 0, uSlots: 1, uLine: 1,
      uR: rects, uBox: new THREE.Vector4(1, 1, 1, 0.05), uGlow: new THREE.Vector3(1, 1, 1), uLp: new THREE.Vector4(0, 0, 0, 1), uOutP: [0, 0, 0, 0],
    });
    const U = P.u;

    // dust in the haze
    const ND = ctx.mobile ? 2600 : 5200, seed = new Float32Array(ND * 4), R = rng(4127);
    for (let i = 0; i < ND * 4; i++) seed[i] = R();
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ND * 3), 3)); dg.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
    const dustU = { uT: { value: 0 }, uPxS: { value: 500 }, uLp: U.uLp, uGlow: U.uGlow, uPow: { value: 0 } };
    const dust = new THREE.Points(dg, new THREE.ShaderMaterial({ uniforms: dustU, vertexShader: DUST_VERT, fragmentShader: DUST_FRAG, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, transparent: true }));
    dust.frustumCulled = false; const dustScene = new THREE.Scene(); dustScene.add(dust);

    const labels = OUT.map((o, i) => ctx.label(o[2], { hot: i === 3, align: i === 3 ? 'cap' : 'in' }));
    const corners = OUT.map(o => new THREE.Vector3(o[0], o[1] + SK, 0));
    const look = new THREE.Vector3();

    let lastModel = '', BWl = 0, BHl = 0, rate = 0, prevN = 0, heatOn = 0, lit0 = false, small = false; const outDone = [false, false, false, false];
    const runQ = (s) => clamp((s.p[1] * DUR1 - 0.6) / RUN);
    const outP = (p2, i) => clamp((p2 - (0.1 + 0.17 * i)) / 0.3);

    return {
      camera,
      enter(s) {
        const q = runQ(s), T = table(q), N = q >= 1 ? NFULL : Math.round(Math.pow(2, T.n));
        const [bw, bh] = rectsFor(N, rects);
        BWl = Math.log2(bw); BHl = Math.log2(bh); rate = 0; heatOn = 0; prevN = T.n; lastModel = T.model; lit0 = s.p[0] > 0.12;
        for (let i = 0; i < 4; i++) outDone[i] = outP(s.p[2], i) >= 1;
      },
      update(s, dt) {
        const p0 = s.p[0], p2 = s.p[2], q = runQ(s), T = table(q);
        const c = q >= 1 ? NFULL : Math.pow(2, T.n), N = Math.round(c), n = Math.log2(c);
        const [bw0, bh0] = rectsFor(N, rects);

        // growth rate in doublings per second drives the hot front: a cell cools a fraction of a second after it lights
        const r = dt > 0 ? (n - prevN) / dt : 0; prevN = n;
        rate += (Math.max(r, 0) - rate) * damp(9, dt); heatOn += (clamp(rate / 0.3) - heatOn) * damp(5, dt);
        const heatK = clamp(1 / (Math.max(rate, 0.05) * 0.14), 3.2, 30);
        const ember = 0.62 * (1 - ss(0, 0.12, s.p[1]));
        const hotFrac = clamp(heatOn * 0.7 / (heatK + 0.4) + ember * (N === 1 ? 1 : 0), 0, 0.75);

        // The camera frames the box the block will fill a third of a second from now, smoothed, so the pull-back leads each surge.
        const qa = clamp(q + 0.34 / RUN), [bwT, bhT] = rectsFor(qa >= 1 ? NFULL : Math.round(Math.pow(2, table(qa).n)), null);
        BWl += (Math.log2(bwT) - BWl) * damp(4.5, dt); BHl += (Math.log2(bhT) - BHl) * damp(4.5, dt);
        const BW = Math.pow(2, BWl), BH = Math.pow(2, BHl), e2 = ease.inOut(clamp(p2 / 0.62)), Pt = s.portrait;
        // Landscape: the block lives in the right third, above a floor line just below the middle. Portrait: in the top 42%.
        // On a small landscape screen the copy covers more of the frame, so the block moves up into the top band and gets smaller.
        const Cp = !Pt && small;
        const sx = Cp ? 0.3 : 0.285, yf = Pt ? 0.42 : Cp ? 0.375 : 0.56, sy = Pt ? 0.19 : 0;
        frame(camera, s, { fov: 38, x: sx, y: sy, px: 0, py: sy });
        const tanV = Math.tan(camera.fov * Math.PI / 360), tanH = tanV * s.aspect;
        const m = lerp(15, 7.5, ease.outCubic(p0)) * (1 - 0.04 * Math.sin(s.t * 0.21));
        const fw = Math.hypot(BW, m), fh = Math.hypot(BH, m * 0.3);
        const D1 = Math.max((Pt ? 1.5 : 3.3) * fw / (2 * tanH), (Pt ? 4.2 : Cp ? 3.8 : 2.6) * fh / (2 * tanV));
        const D2 = Math.max((Pt ? 1.22 : 2.75) * 696 / (2 * tanH), (Pt ? 3.8 : Cp ? 4.3 : 2.5) * 450 / (2 * tanV));
        const D = Math.exp(lerp(Math.log(D1), Math.log(D2), e2)), Hv = 2 * D * tanV;
        const tx = lerp(BW / 2, 348, e2), ty = (yf - 0.5 + sy) * Hv;
        const ox = 0.15 + 0.025 * Math.sin(s.t * 0.17), hc = (Pt ? 0.07 : 0.11) * Hv * (1 + 0.06 * Math.sin(s.t * 0.13 + 1));
        camera.position.set(tx + ox * D, hc, D); look.set(tx, ty, 0); camera.lookAt(look); camera.updateMatrixWorld();

        // uniforms
        const ign = (0.3 + 0.7 * ss(0.04, 0.3, p0)) * (0.92 + 0.08 * Math.sin(s.t * 1.7));   // the first cell glows faintly, then comes up
        U.uIP.value.copy(camera.projectionMatrixInverse); U.uCW.value.copy(camera.matrixWorld); U.uCam.value.copy(camera.position);
        U.uPx.value = 2 * tanV / s.h; U.uT.value = s.t; U.uCount.value = c; U.uN.value = n;
        U.uHeatK.value = heatK; U.uHeatOn.value = heatOn; U.uEmber.value = ember; U.uIgnite.value = ign; U.uSmall.value = 1 / (1 + c / 4); U.uSlots.value = Pt ? 0 : 1;   // on a phone the ceiling slots would run through the readout
        const A = N, sA = Math.sqrt(A), B = 1.5 * ign;
        // mean colour of the block's light: bone white, pulled toward orange while the front is hot
        U.uGlow.value.set(lerp(1.0, 1.25, hotFrac) * B, lerp(0.93, 0.3, hotFrac) * B, lerp(0.82, 0.1, hotFrac) * B);
        U.uBox.value.set(bw0, bh0, 0.34 * sA + 0.8, 0.11);
        const lr = 0.42 * sA + 0.35; U.uLp.value.set(bw0 / 2, bh0 / 2 + SK, 0.12 * sA, lr);
        U.uHazeK.value = 0.045 * sA / (sA + 10) * lr / Math.PI;
        for (let i = 0; i < 4; i++) U.uOutP.value[i] = outP(p2, i);
        U.uHotFill.value = 0.012 * ss(0.9, 1, outP(p2, 3));
        dustU.uT.value = s.t; dustU.uPxS.value = s.h / (2 * tanV); dustU.uPow.value = 0.25 * A * lr / (sA + 10);

        // labels at the outlines' far corners, once each outline has closed
        for (let i = 0; i < 4; i++) { const g = outP(p2, i), a = ss(0.9, 1, g); if (a > 0.02) labels[i].at(corners[i], camera, a);
          if (g >= 1 && !outDone[i]) { if (s.beat === 2) ctx.audio.sfx(i === 3 ? 'shimmer' : 'switch', { gain: i === 3 ? 0.9 : 0.5, pan: 0.3 }); }
          outDone[i] = g >= 1; }

        // readout and sound
        if (p0 > 0.12 && !lit0 && s.beat === 0) ctx.audio.sfx('ping', { gain: 0.5, pan: 0.3 }); lit0 = p0 > 0.12;
        if (T.model !== lastModel) { if (s.beat === 1 && r > 0) ctx.audio.sfx('tick', { gain: 0.9, pan: 0.2 }); lastModel = T.model; }
        ctx.audio.set({ room: 0.3, hum: 0.05 + 0.22 * n / 15 + 0.2 * heatOn });
        s.hud = s.beat === 0 ? '<b>1 dot</b>  =  2 seconds of work'
          : s.beat === 1 ? `${Math.floor(T.yr)} · <b>${T.model}</b>\n<i>${q >= 1 ? '16 h or more' : fmtT(2 * c)}</i>  ·  ${N.toLocaleString('en-US')} ${N === 1 ? 'dot' : 'dots'}`
          : 'the bright block is today, 16 h\n<b>each outline is one more doubling</b>';
      },
      resize(w, h) { const el = ctx.renderer.domElement, ch = el.clientHeight || h;
        small = ch < 560 || (el.clientWidth || w) < 1100; U.uLine.value = clamp(h / ch, 1, 3); },   // line widths follow the screen's pixel ratio
      render(target) {
        P.render(target);
        const r = ctx.renderer, ac = r.autoClear; r.autoClear = false; r.setRenderTarget(target); r.render(dustScene, camera); r.autoClear = ac;
      },
    };
  },
};
