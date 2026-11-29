// lattice: inside the pile. An endless lattice of graphite bars with a metal lump at every joint, and neutrons hopping between the lumps.
// b0 one spark, a short run of hops, dark again. b1 k = 0.5: volleys of sparks, each generation of hops half the last.
// b2 k = 1: one thread that keeps itself going. Then k = 1.5: the tree doubles and the whole lattice lights.
// All chains are precomputed (lattice/chains.js) and every hop is drawn from clocks that are plain functions of s.p, so stepping back rewinds them.
import * as THREE from 'three';
import { CONTENT } from '../content.js';
import { frame, ss, clamp, ease, rng } from '../engine/kit.js';
import { buildWorld, L, CAM0, MID, TARGET, FWD, RGT, UPV } from './lattice/chains.js';
import { NEV, BAR_V, BAR_F, LUMP_V, LUMP_F, HOP_V, HOP_F, FLARE_V, FLARE_F, DUST_V, DUST_F, SKY_V, SKY_F, dof } from './lattice/shaders.js';

const DUR = [6.5, 8, 12];
const TIMING = [{ delay: 0.3, dur: DUR[0], hold: 3.5 }, { dur: DUR[1], hold: 3 }, { dur: DUR[2], hold: 3.5 }];

export default {
  id: 'lattice', title: 'One number', enterWith: 'push',
  grade: { bloom: 0.72, threshold: 0.95, halation: 0.3, ca: 0.0014, contrast: 1.08, vignette: 0.5, grain: 0.05 },
  beats: CONTENT.lattice.map((c, i) => ({ ...c, ...TIMING[i] })),
  create(ctx) {
    const mobile = !!ctx.mobile, live = !ctx.headless;
    const W = buildWorld({ mobile, dur: DUR }), T = W.time;
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, 1, 0.08, 240);

    /* ---------- uniforms every material shares ---------- */
    const fwd = new THREE.Vector3(...FWD), rgt = new THREE.Vector3(...RGT), upv = new THREE.Vector3(...UPV);
    // additive, and it leaves the depth in alpha alone
    const GLOW = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };
    const U = {
      uG: { value: new THREE.Vector3(-0.22, 0.4, -0.9).normalize() },      // the far end of the gallery, high up
      uEv: { value: Array.from({ length: NEV }, () => new THREE.Vector4()) },
      uO: { value: new THREE.Vector3(...W.origin) },
      uC2: { value: 0 }, uTF0: { value: T.tF0 }, uFill: { value: T.fill }, uDMax: { value: T.dMax },
      uFogHot: { value: 0 }, uBlast: { value: 0 }, uTime: { value: 0 }, uFogK: { value: mobile ? 0.052 : 0.042 }, uFar: { value: W.D },
      uPortrait: { value: 0 }, uDim: { value: 0.5 }, uRes: { value: new THREE.Vector2(640, 360) },
    };

    /* ---------- graphite: one instanced box per lattice edge, three orientations ---------- */
    const HW = 0.2, LEN = L - 0.66;
    W.bars.forEach((b, ax) => {
      const size = [HW * 2, HW * 2, HW * 2]; size[ax] = LEN;
      const box = new THREE.BoxGeometry(size[0], size[1], size[2]), g = new THREE.InstancedBufferGeometry();
      g.index = box.index; g.setAttribute('position', box.attributes.position); g.setAttribute('normal', box.attributes.normal);
      g.setAttribute('aPos', new THREE.InstancedBufferAttribute(b.pos, 3)); g.setAttribute('aRun', new THREE.InstancedBufferAttribute(b.run, 2)); g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(b.seed, 1));
      g.instanceCount = b.n;
      const axis = new THREE.Vector3(); axis.setComponent(ax, 1);
      const m = new THREE.ShaderMaterial({ uniforms: { ...U, uHalf: { value: new THREE.Vector3(size[0] / 2, size[1] / 2, size[2] / 2) }, uAxis: { value: axis }, uLen: { value: L } }, vertexShader: BAR_V, fragmentShader: BAR_F });
      const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; scene.add(mesh);
    });

    /* ---------- lumps: three levels of detail by distance ---------- */
    const lumpMat = new THREE.ShaderMaterial({ uniforms: { ...U, uR: { value: 0.4 } }, vertexShader: LUMP_V, fragmentShader: LUMP_F });
    [mobile ? 4 : 5, 2, 1].forEach((detail, lod) => {
      const ico = new THREE.IcosahedronGeometry(1, detail), ids = []; for (let a = 0; a < W.n; a++) if (W.lod[a] === lod) ids.push(a);
      const p = new Float32Array(ids.length * 3), r = new Float32Array(ids.length), sd = new Float32Array(ids.length);
      ids.forEach((a, q) => { p[q * 3] = W.pos[a * 3]; p[q * 3 + 1] = W.pos[a * 3 + 1]; p[q * 3 + 2] = W.pos[a * 3 + 2]; r[q] = W.run[a]; sd[q] = W.lumpSeed[a]; });
      const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', ico.attributes.position);
      g.setAttribute('aPos', new THREE.InstancedBufferAttribute(p, 3)); g.setAttribute('aRun', new THREE.InstancedBufferAttribute(r, 1)); g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(sd, 1));
      g.instanceCount = ids.length;
      const mesh = new THREE.Mesh(g, lumpMat); mesh.frustumCulled = false; scene.add(mesh);
    });

    /* ---------- hops: drawn twice, once in front of the graphite and once, faintly, through it ---------- */
    const hopU = { ...U, uClk: { value: new THREE.Vector4() }, uWrap: { value: new THREE.Vector4(0, 0, 0, 1) }, uLoop: { value: new THREE.Vector4(T.loop0, T.loop1, 1e6, T.loop3) }, uW: { value: new THREE.Vector4(1, 1, 1, 1) }, uPx: { value: 500 } };
    { const g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 0, 1, 0, 1, 1, 0]), 3)); g.setIndex([0, 1, 2, 2, 1, 3]);
      g.setAttribute('aA', new THREE.InstancedBufferAttribute(W.hops.a, 3)); g.setAttribute('aB', new THREE.InstancedBufferAttribute(W.hops.b, 3));
      g.setAttribute('aT', new THREE.InstancedBufferAttribute(W.hops.t, 4)); g.setAttribute('aK', new THREE.InstancedBufferAttribute(W.hops.k, 3));
      g.instanceCount = W.hops.n;
      const base = { ...GLOW, vertexShader: HOP_V, fragmentShader: HOP_F, side: THREE.DoubleSide };
      // in front of the graphite a hop also claims the depth, so the lens keeps it as sharp as the lumps it joins
      const front = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...base, uniforms: { ...hopU, uXray: { value: 1 } }, blendEquationAlpha: THREE.MaxEquation, blendSrcAlpha: THREE.OneFactor }));
      const through = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...base, uniforms: { ...hopU, uXray: { value: 0.17 } }, depthFunc: THREE.GreaterDepth }));
      front.frustumCulled = through.frustumCulled = false; front.renderOrder = 3; through.renderOrder = 4; scene.add(front, through);
    }

    /* ---------- a glow in the air round each flashing lump ---------- */
    { const g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3)); g.setIndex([0, 1, 2, 2, 1, 3]);
      g.setAttribute('aI', new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: NEV }, (_, i) => i)), 1)); g.instanceCount = NEV;
      const fl = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...GLOW, uniforms: { ...U }, vertexShader: FLARE_V, fragmentShader: FLARE_F, side: THREE.DoubleSide }));
      fl.frustumCulled = false; fl.renderOrder = 2; scene.add(fl);
    }

    /* ---------- dust ---------- */
    { const R = rng(8), N = mobile ? 1200 : 2600, p = new Float32Array(N * 3), sd = new Float32Array(N);
      const up = upv;
      for (let i = 0; i < N; i++) { const z = 0.5 + 21 * Math.pow(R(), 0.8), x = (R() * 2 - 1) * (z * 0.9 + 1.5), y = (R() * 2 - 1) * (z * 0.9 + 1.5);
        p[i * 3] = MID[0] + FWD[0] * z + rgt.x * x + up.x * y; p[i * 3 + 1] = MID[1] + FWD[1] * z + rgt.y * x + up.y * y; p[i * 3 + 2] = MID[2] + FWD[2] * z + rgt.z * x + up.z * y; sd[i] = R(); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(sd, 1));
      const pts = new THREE.Points(g, new THREE.ShaderMaterial({ ...GLOW, uniforms: { ...U, uPx: hopU.uPx }, vertexShader: DUST_V, fragmentShader: DUST_F }));
      pts.frustumCulled = false; pts.renderOrder = 1; scene.add(pts);
    }

    /* ---------- the fog behind everything ---------- */
    { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
      const sky = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { ...U, uProjInv: { value: camera.projectionMatrixInverse }, uCamW: { value: camera.matrixWorld } }, vertexShader: SKY_V, fragmentShader: SKY_F, depthWrite: false }));
      sky.frustumCulled = false; sky.renderOrder = 10; scene.add(sky);
    }

    /* ---------- the lens. The scene goes to its own buffer, then two gathers put the stage in focus and let the rest go soft. ---------- */
    const rtScene = ctx.target({ samples: mobile ? 0 : 4 }), rtMid = ctx.target({ depth: false });
    const lensU = { tA: null, uPxl: new THREE.Vector2(), uFocus: 0.07, uK: 60, uMaxR: 6, uSpread: 1, uJit: 1, uT: 0 };
    const lensA = ctx.pass(dof(mobile ? 10 : 20), { ...lensU }), lensB = ctx.pass(dof(mobile ? 8 : 12), { ...lensU, uSpread: 0.32, uJit: 0 });
    const vTarget = new THREE.Vector3(...TARGET);

    /* ---------- state that runs on: reset in enter ---------- */
    let ex0 = 0, ex1 = 0, pr0 = 0, pr1 = 0, pr2 = 0;
    const clocks = (s) => ({ r0: s.p[0] * DUR[0] + ex0, r1: s.p[1] * DUR[1] + ex1, c2: s.p[2] * DUR[2] });
    const candI = new Float32Array(400), candN = new Int32Array(400);
    const HUD = ['', 'k = 0.5\n<b>each step sets off half a step</b>', 'k = 1.0\n<b>each step sets off one more</b>', 'k = 1.5\n<i>each step sets off more than one</i>'];
    const laps = (t, raw, loop) => Math.floor((raw - t) / loop);

    return {
      scene, camera,
      enter(s) { ex0 = 0; ex1 = 0; const c = clocks(s); pr0 = c.r0; pr1 = c.r1; pr2 = c.c2; },
      resize(w, h) { U.uRes.value.set(w, h); rtScene.setSize(w, h); rtMid.setSize(w, h); },
      render(target, s) {
        const r = ctx.renderer; r.setRenderTarget(rtScene); r.clear(); r.render(scene, camera);
        const focus = 1 / camera.position.distanceTo(vTarget), k = 95 * s.h / 720, maxR = 0.014 * s.h;
        for (const P of [lensA, lensB]) { P.u.uPxl.value.set(1 / rtScene.width, 1 / rtScene.height); P.u.uFocus.value = focus; P.u.uK.value = k; P.u.uMaxR.value = maxR; P.u.uT.value = s.t; }
        lensA.u.tA.value = rtScene.texture; lensA.render(rtMid); lensB.u.tA.value = rtMid.texture; lensB.render(target);
      },
      update(s, dt) {
        const p1 = s.p[1], p2 = s.p[2], t = s.t;
        // the clocks: beat progress, plus time spent waiting on a finished beat so the sparks never stop
        if (s.beat === 0 && s.p[0] >= 1) ex0 += dt;
        if (s.beat >= 1 && p1 >= 1) ex1 += dt; else if (p1 <= 0) ex1 = 0;
        const { r0, r1, c2 } = clocks(s);
        const c0 = r0 % T.loop0, c1 = r1 % T.loop1, wrap0 = r0 >= T.loop0, wrap1 = r1 >= T.loop1;
        const w0 = 1 - ss(0, 0.08, p1), w1 = (s.beat >= 1 ? ss(0, 0.02, p1) : ss(0.7, 1, p1)) * (1 - ss(0, 0.05, p2));
        hopU.uClk.value.set(c0, c1, c2, t % T.loop3); hopU.uWrap.value.set(wrap0 ? 1 : 0, wrap1 ? 1 : 0, 0, 1); hopU.uW.value.set(w0, w1, 1, 1);
        U.uC2.value = c2; U.uTime.value = t; U.uRes.value.set(s.w, s.h); U.uPortrait.value = s.portrait ? 1 : 0;

        // which lumps are flashing now: they glow, and they light the graphite and the dust near them
        let nc = 0;
        const gather = (list, clk, wrapped, loop, w) => { if (w < 0.004) return;
          for (let i = 0; i < list.length && nc < 400; i++) { const e = list[i]; let age = clk - e.t; if (age < 0 && wrapped) age += loop; if (age < 0 || age > 8) continue;
            const I = e.kind === 3 ? -1.7 * Math.exp(-age / 0.2) : (2.4 * Math.exp(-age / 0.11) + Math.exp(-age / (e.kind === 2 ? 1.5 : list === W.events[1] ? 0.8 : 1.0))) * e.amp;
            if (Math.abs(I) * w < 0.012) continue; candI[nc] = I * w; candN[nc++] = e.n; } };
        gather(W.events[0], c0, wrap0, T.loop0, w0); gather(W.events[1], c1, wrap1, T.loop1, w1); gather(W.events[2], c2, false, 1, 1);
        for (let k = 0; k < NEV; k++) { let b = -1, bv = 0; for (let i = 0; i < nc; i++) { const v = Math.abs(candI[i]); if (v > bv) { bv = v; b = i; } }
          const ev = U.uEv.value[k]; if (b < 0) { ev.set(0, 0, 0, 0); continue; }
          const a = candN[b]; ev.set(W.pos[a * 3], W.pos[a * 3 + 1], W.pos[a * 3 + 2], candI[b]); candI[b] = 0; }

        // the runaway as the air sees it
        const rise = ss(T.tF0 - 0.5, T.tFull - 0.2, c2);
        U.uFogHot.value = 0.1 * ss(T.tc, T.tF0, c2) + 0.9 * rise;
        U.uBlast.value = (c2 >= T.tF0 ? 0.11 * Math.exp(-(c2 - T.tF0) / 0.45) : 0) + (c2 >= T.tc ? 0.02 * Math.exp(-(c2 - T.tc) / 0.3) : 0);
        U.uDim.value = 0.55 + 0.3 * rise;

        // camera: a slow track down the gallery, eyes on the stage in the wall. It backs off as the lattice lights.
        const creep = 4.4 * (1 - Math.exp(-t / 50)), pull = 2.8 * ease.inOut(ss(T.tc + 0.4, T.tFull + 0.6, c2));
        const shake = 0.5 * ss(T.tc + 0.8, T.tF0, c2) * (1 - 0.75 * ss(T.tFull - 0.5, T.tFull + 1.5, c2)) + (c2 >= T.tF0 ? 0.9 * Math.exp(-(c2 - T.tF0) / 0.5) : 0);
        camera.position.set(CAM0[0] - FWD[0] * pull + 0.3 * Math.sin(t * 0.13 + 0.6), CAM0[1] - FWD[1] * pull + 0.26 * Math.sin(t * 0.097 + 2.0), CAM0[2] - creep - FWD[2] * pull);
        const roll = 0.02 * Math.sin(t * 0.11) + shake * 0.006 * Math.sin(t * 23.0);
        camera.up.set(Math.sin(roll), Math.cos(roll), 0);
        camera.lookAt(TARGET[0] + 0.35 * Math.sin(t * 0.07) + shake * 0.07 * Math.sin(t * 31.7), TARGET[1] + 0.3 * Math.sin(t * 0.09 + 1) + shake * 0.07 * Math.sin(t * 27.1 + 1.3), TARGET[2]);
        frame(camera, s, { fov: 40, x: 0.15, y: 0.03, py: 0.17 }); camera.updateMatrixWorld();
        hopU.uPx.value = camera.projectionMatrix.elements[5] * s.h * 0.5;

        // readout
        s.hud = s.beat === 0 ? null : s.beat === 1 ? HUD[1] : p2 < 0.45 ? HUD[2] : HUD[3];

        // sound: a click where a hop lands, then the clicks blur
        const lit = ss(T.tc, T.tFull, c2);
        ctx.audio.set({ room: 0.2, hum: 0.05 + 0.3 * lit, roar: 0.75 * ss(T.tF0 - 1.2, T.tFull, c2), geiger: c2 > T.tc ? 6 + 70 * lit * lit : 0 });
        if (live) {
          let shots = 0;
          if (r0 > pr0 && w0 > 0.5) for (const e of W.events[0]) if (shots < 3 && laps(e.t, pr0, T.loop0) < laps(e.t, r0, T.loop0)) { ctx.audio.sfx(e.kind === 1 ? 'pop' : 'click', { gain: 0.5, pan: clamp((e.n % 7 - 3) * 0.2, -0.8, 0.8) }); shots++; }
          if (r1 > pr1 && w1 > 0.5) for (const e of W.events[1]) if (shots < 3 && laps(e.t, pr1, T.loop1) < laps(e.t, r1, T.loop1)) { ctx.audio.sfx('click', { gain: e.kind === 1 ? 0.22 : 0.4, rate: 0.85 + (e.n % 5) * 0.08, pan: clamp((e.n % 7 - 3) * 0.2, -0.8, 0.8) }); shots++; }
          if (c2 > pr2) { for (const e of W.events[2]) if (shots < 3 && e.t > pr2 && e.t <= c2) { ctx.audio.sfx(e.kind === 3 ? 'click' : 'tick', { gain: 0.5, rate: e.kind === 3 ? 1.1 : 1 }); shots++; }
            const hit = (x) => pr2 < x && c2 >= x;
            if (hit(T.tc - 1.75)) ctx.audio.sfx('riser', { gain: 0.8 });
            if (hit(T.tc)) { ctx.audio.sfx('boom', { gain: 0.8 }); ctx.flash(0.4); }
            if (hit(T.tF0)) { ctx.audio.sfx('sub', { gain: 0.9 }); ctx.audio.sfx('boom', { gain: 0.6, rate: 0.8 }); ctx.flash(0.75); } }
        }
        pr0 = r0; pr1 = r1; pr2 = c2;
      },
    };
  },
};
