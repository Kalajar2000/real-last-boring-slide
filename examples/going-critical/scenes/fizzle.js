// fizzle: a close shot of a bed of embers going out. The case against the talk: the chain reaction may also fizzle.
// The picture only has to cool convincingly: orange to dull red to grey ash, the last glow holding out in the gaps.
import * as THREE from 'three';
import { CONTENT } from '../content.js';
import { frame, ss, lerp, ease } from '../engine/kit.js';
import { buildBed, SKY } from './fizzle/bed.js';
import { buildLens, buildSparks, buildSmoke } from './fizzle/fx.js';

const DUR = 9;

export default {
  id: 'fizzle', title: 'It may also fizzle', enterWith: 'burn',
  grade: { bloom: 0.6, threshold: 1.0, halation: 0.3, ca: 0.0016, contrast: 1.07, vignette: 0.5, grain: 0.055 },
  beats: CONTENT.fizzle.map((c, i) => ({ ...c, ...[{ dur: DUR, hold: 5 }][i] })),
  create(ctx) {
    const scene = new THREE.Scene(), fx = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, 0.08, 80);
    const bed = buildBed(ctx); scene.add(bed.group);
    const lens = buildLens(ctx), sparks = buildSparks(ctx, bed, lens.COC), smoke = buildSmoke(ctx, bed);
    fx.add(smoke.points, sparks.points);

    // light: one cold source high on the left (all that is left when the fire is gone), and the bed's own glow
    const key = new THREE.DirectionalLight(0xbcc8de, 0.4); key.position.set(-4.2, 4.3, -1.0); key.target.position.set(0.3, 0, 0.2);
    key.castShadow = true; key.shadow.mapSize.set(ctx.mobile ? 1024 : 2048, ctx.mobile ? 1024 : 2048); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.012; key.shadow.radius = 2.5;
    const sc = key.shadow.camera; sc.left = -3.6; sc.right = 3.6; sc.top = 3.6; sc.bottom = -3.6; sc.near = 0.5; sc.far = 14; sc.updateProjectionMatrix();
    key.shadow.autoUpdate = false; key.shadow.needsUpdate = true;
    const sky = new THREE.HemisphereLight(0x8793a8, 0x070605, 0.05);
    const g0 = bed.gaps[0], glow = [[g0.x + 0.1, g0.y + 0.05, g0.z + 0.05, 1.2], [0.6, bed.envAt(0.6, -0.15) * 0.6, -0.15, 1.7]]
      .map(([x, y, z, k]) => { const l = new THREE.PointLight(0xff5a22, 0, 4.5, 2); l.position.set(x, y, z); l.userData.k = k; return l; });
    scene.add(key, key.target, sky, ...glow);

    // what is behind the bed: dark, with warm air low down while it burns and a little cold light as it dies
    const back = new THREE.Mesh(new THREE.SphereGeometry(34, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, uniforms: { uHeat: { value: 1 }, uKey: { value: 0 } },
      vertexShader: 'varying vec3 vDir; void main(){ vDir=(modelMatrix*vec4(position,1.)).xyz-cameraPosition; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'uniform float uHeat,uKey; varying vec3 vDir;' + SKY + 'void main(){ gl_FragColor=vec4(fzSky(normalize(vDir),uHeat,uKey),1.); }',
    }));
    back.renderOrder = 2; scene.add(back);          // drawn last: only the pixels the bed leaves open are shaded

    // twice in the beat a lump on top drops a little as the heap under it burns away
    const pick = (x, z) => { let best = null, bd = 1e9; for (const l of bed.lumps) { if (l.cls !== 0 || l.back || bed.envAt(l.x, l.z) - (l.y + 0.45 * l.r) > 0.12) continue; const d = (l.x - x) ** 2 + (l.z - z) ** 2; if (d < bd) { bd = d; best = l; } } return best; };
    const slumps = [[0.9, 0.3, 0.34, 0.055, 0.2], [0.25, 0.8, 0.6, 0.04, -0.16]].map(([x, z, at, drop, turn]) => ({ l: pick(x, z), at, drop, turn, k: -1 }));
    // where the words sit, measured from the page now and then (they take more of a small window), so the picture can stay calm under them
    const copyEl = typeof document !== 'undefined' ? document.querySelector('#copy') : null, box = { n: 0, set: false };
    const measure = (s) => { let r = s.portrait ? 1 : 0.605, t = s.portrait ? 0.61 : 0.58;
      try { if (copyEl && window.innerWidth > 0) { const W = window.innerWidth, H = window.innerHeight, rg = document.createRange(), tw = document.createTreeWalker(copyEl, NodeFilter.SHOW_TEXT); let R = 0, T = H, n;
        while ((n = tw.nextNode())) { rg.selectNodeContents(n); for (const b of rg.getClientRects()) if (b.width > 2) { R = Math.max(R, b.right); T = Math.min(T, b.top); } }
        if (R > 40 && T > 0 && T < H) { r = Math.min(1, R / W); t = Math.min(1, 1 - T / H); } } } catch (e) { /* keep the defaults */ }
      const u = lens.fin.u.uCopy.value, k = box.set ? 0.35 : 1; box.set = true; u.x += (r - u.x) * k; u.y += (t - u.y) * k; u.z = 0.72 * (s.portrait ? 1 : ss(0.9, 0.7, u.x)); };
    let rtS = null, rtD = null, lastPop = 0, prevP = 0;
    const samples = (ctx.mobile || /nomsaa/.test(location.search)) ? 0 : 4;
    const P = new THREE.Vector3(), Tg = new THREE.Vector3(), F = new THREE.Vector3(), dir = new THREE.Vector3(), v = new THREE.Vector3();
    const LE = bed.last || { x: g0.x, y: g0.y, z: g0.z, r: 0.2 };
    const F0 = new THREE.Vector3(0.9, bed.envAt(0.9, 0.6), 0.6), F1 = new THREE.Vector3(LE.x, LE.y + LE.r * 0.3, LE.z + LE.r * 0.5);

    return {
      scene, camera,
      enter(s) {
        sparks.reset(); lastPop = 0; prevP = s.p[0]; box.n = 0; box.set = false;
        // a few sparks are already in the air when the shot opens; if the viewer steps back into the finished beat, only ash is
        if (s.p[0] < 0.5) for (let i = 0; i < 170; i++) sparks.step(1 / 60, 0, 1);
        else for (let i = 0; i < 240; i++) sparks.step(1 / 60, 1, 0.04);
      },
      update(s, dt) {
        const p = s.p[0], after = 1 - Math.exp(-Math.max(0, s.bt - DUR - 0.3) / 13);
        const heat = (1 - 0.95 * ss(0, 1, p)) * (1 - 0.25 * after);           // how much of the fire is left, for lights, sparks and air
        const breath = 0.5 + 0.5 * Math.sin(s.t * 0.9) * Math.sin(s.t * 0.37 + 1.3);
        const U = bed.U; U.uCool.value = p; U.uAfter.value = after; U.uT.value = s.t; U.uFlare.value = 0.2 * (1 - s.enter);

        // lights: the glow sinks, and as it sinks the cold light is what the eye is left with
        const keyK = lerp(0.16, 1.0, ss(0.1, 1, p)) + 0.1 * after;
        key.intensity = 2.3 * keyK; sky.intensity = 0.18 * keyK;
        for (const l of glow) l.intensity = 1.0 * l.userData.k * Math.pow(heat, 1.4) * (0.82 + 0.3 * breath);
        U.uHeatG.value = back.material.uniforms.uHeat.value = Math.pow(heat, 1.3) * (0.8 + 0.3 * breath); U.uKeyG.value = back.material.uniforms.uKey.value = keyK;

        // camera: close and low, creeping in towards the gap where the last glow will be
        const k = s.portrait ? 1.12 : 1, D = (2.95 - 0.33 * ss(0, 1, p) - 0.08 * after) * k;
        Tg.set(lerp(0.52, LE.x - 0.14, ss(0, 1, p)), lerp(0.8, 0.76, p), 0.3);
        dir.set(-0.95 + 0.07 * Math.sin(s.t * 0.09), 0.84 + 0.03 * Math.sin(s.t * 0.13 + 1), 2.9).normalize();
        P.copy(Tg).addScaledVector(dir, D); dir.negate();
        camera.position.copy(P); camera.lookAt(Tg);
        frame(camera, s, { fov: 27, x: 0.27, y: -0.03, py: 0.27 });
        camera.updateMatrixWorld();

        // lens
        F.copy(F0).lerp(F1, ss(0.2, 0.85, p));                              // the focus settles on the last ember
        const focus = v.copy(F).sub(P).dot(dir), maxR = 0.03 * Math.min(s.h, s.w * 0.9);       // blur measured against the narrow side on a phone
        const aperture = lerp(0.8, 1.15, ss(0, 1, p));                       // the lens opens up as the light goes
        lens.dof.u.uFocus.value = focus; lens.dof.u.uK.value = aperture; lens.dof.u.uMaxR.value = maxR; lens.dof.u.uPx.value.set(1 / s.w, 1 / s.h);
        const su = sparks.mat.uniforms; su.uFocus.value = focus; su.uK.value = aperture; su.uMaxR.value = maxR; su.uRes.value.set(s.w, s.h); su.uKey.value = keyK;
        v.set(0.55, 0.75, 0.1).project(camera);
        const fu = lens.fin.u; fu.uPx.value.set(1 / s.w, 1 / s.h); fu.uMaxR.value = maxR; fu.uT.value = s.t; fu.uAsp.value = s.aspect; fu.uPortrait.value = s.portrait ? 1 : 0;
        fu.uShim.value = Math.pow(heat, 0.8); fu.uBed.value.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5, s.portrait ? 0.5 : 0.3);

        // the slumps
        for (const sl of slumps) { const k = ease.outBack(ss(sl.at, sl.at + 0.04, p));
          if (k !== sl.k) { sl.k = k; bed.settle(sl.l, k, sl.drop, sl.turn); key.shadow.needsUpdate = true; }
          if (prevP < sl.at && p >= sl.at) { sparks.burst(sl.l, 7, p); ctx.audio.sfx('thunk', { gain: 0.16, rate: 1.5, pan: 0.3 }); ctx.audio.sfx('sizzle', { gain: 0.3, delay: 0.05, pan: 0.3 }); } }
        prevP = p;

        if (box.n++ % 15 === 0) measure(s);

        // smoke and sparks
        const mu = smoke.mat.uniforms; mu.uT.value = s.t; mu.uCool.value = p; mu.uHeat.value = heat; mu.uKey.value = keyK; mu.uRes.value.set(s.w, s.h);
        mu.uAmt.value = (0.55 + 0.6 * ss(0.1, 0.6, p)) * (1 - 0.35 * after);
        if (sparks.step(dt, p, heat) && s.t - lastPop > 0.35) { lastPop = s.t; ctx.audio.sfx('pop', { gain: 0.1 + 0.14 * breath, rate: 1.3 + 0.9 * breath, pan: 0.3 }); }

        ctx.audio.set({ crackle: lerp(0.9, 0.07, ss(0, 0.95, p)) * (1 - 0.4 * after), room: 0.12 });
      },
      resize(w, h) {
        if (rtS) { rtS.dispose(); rtD.dispose(); }
        rtS = ctx.target({ w, h, samples }); rtD = ctx.target({ w: Math.ceil(w / 2), h: Math.ceil(h / 2), depth: false });
      },
      render(target) {
        const r = ctx.renderer, ac = r.autoClear;
        r.autoClear = true; r.setRenderTarget(rtS); r.render(scene, camera);                 // the bed, with view depth in alpha
        lens.dof.u.tS.value = rtS.texture; lens.dof.render(rtD);                             // depth of field
        lens.fin.u.tS.value = rtS.texture; lens.fin.u.tD.value = rtD.texture; lens.fin.render(target);                          // shimmer, into the stage
        sparks.mat.uniforms.tS.value = rtS.texture; smoke.mat.uniforms.tS.value = rtS.texture;
        r.autoClear = false; r.setRenderTarget(target); r.render(fx, camera); r.autoClear = ac;   // smoke and sparks on top, tested against that depth
      },
    };
  },
};
