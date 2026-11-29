// threshold: a dry lakebed just before dawn. One marker post per month runs out to a thin bright line on the ground: k = 1.
import * as THREE from 'three';
import { CONTENT } from '../content.js';
import { frame, ss, lerp, clamp, ease, rng } from '../engine/kit.js';
import { SKY_V, SKY_F, GROUND_V, GROUND_F, LINE_V, LINE_F, POST_V, POST_F, FLAG_V, FLAG_F, COL_V, COL_F, REF_F, DUST_V, DUST_F, MIST_F } from './threshold/shaders.js';

const D = 6;                 // metres between posts: one post per month
const POST_H = 2.2;
const N_POST = 56;           // the row stops at the crossing
const LINE_Z = -N_POST * D;
const SUN_AZ = 24 * Math.PI / 180;   // the sun will come up a little to the right of the row
const SH_LEN = 44;           // how far a post's shadow reaches
const REF_H = 18;            // the faint full-height column, metres
const PCT = [0.36, 0.12];    // the two lit columns, as a share of REF_H
const CW = 1.25, CX = 0.95;  // their width, and how far each stands from the post

// months from the month we are in to a given month. In November 2026: May 2027 = 6, Aug 2027 = 9, Dec 2027 = 13.
function monthsTo(y, m) { const n = new Date(Date.now()); return (y - n.getUTCFullYear()) * 12 + (m - n.getUTCMonth()); }

export default {
  id: 'threshold', title: '2027', enterWith: 'flash',
  grade: { bloom: 0.72, threshold: 0.95, halation: 0.3, vignette: 0.5, contrast: 1.08, grain: 0.045, ca: 0.001, lift: [0, 0.003, 0.01] },
  beats: CONTENT.threshold.map((c, i) => ({ ...c, ...[{ delay: 0.2, dur: 8, hold: 3 }, { dur: 5, hold: 5 }][i] })),
  create(ctx) {
    const M_MAY = clamp(monthsTo(2027, 4), 3, 12), M_AUG = M_MAY + 3, M_END = M_MAY + 7;
    const zMay = -M_MAY * D, zAug = -M_AUG * D, zEnd = -M_END * D;
    const days = Math.max(0, Math.ceil((Date.UTC(2027, 4, 1) - Date.now()) / 864e5));

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(46, 1, 0.2, 9000);
    const sun = new THREE.Vector2(Math.sin(SUN_AZ), -Math.cos(SUN_AZ));

    // uniforms shared by every material in the world
    const A = { uSunXZ: { value: sun }, uDawn: { value: 0.5 }, uTime: { value: 0 }, uFogK: { value: 0.0075 } };
    const W = { uLineZ: { value: LINE_Z }, uLineI: { value: 10 }, uPostH: { value: POST_H },
      uColA: { value: new THREE.Vector4(-CX, zEnd, 0, 0) }, uColB: { value: new THREE.Vector4(CX, zEnd, 0, 0) },
      uColAC: { value: new THREE.Vector3(1, 0.15, 0.03) }, uColBC: { value: new THREE.Vector3(0.7, 0.66, 0.6) },
      uFlag: { value: new THREE.Vector3(zMay, zAug, 0) } };

    /* sky */
    const planet = new THREE.Vector3(Math.sin(-0.21) * Math.cos(0.2), Math.sin(0.2), -Math.cos(-0.21) * Math.cos(0.2)).normalize();
    const skyU = { ...A, uPx: { value: 0.003 }, uPlanet: { value: planet } };
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.ShaderMaterial({ uniforms: skyU, vertexShader: SKY_V, fragmentShader: SKY_F, side: THREE.BackSide, depthTest: false, depthWrite: false }));
    sky.scale.setScalar(900); sky.frustumCulled = false; sky.renderOrder = -3; scene.add(sky);

    /* lakebed */
    const gGeo = new THREE.PlaneGeometry(9000, 9000); gGeo.rotateX(-Math.PI / 2);
    const ground = new THREE.Mesh(gGeo, new THREE.ShaderMaterial({ uniforms: { ...A, ...W, uD: { value: D }, uNPost: { value: N_POST }, uShLen: { value: SH_LEN }, uShDir: { value: new THREE.Vector2(-sun.x, -sun.y) } }, vertexShader: GROUND_V, fragmentShader: GROUND_F, defines: ctx.mobile ? { LITE: 1 } : {} }));
    ground.position.set(0, 0, -3000); ground.frustumCulled = false; ground.renderOrder = -2; scene.add(ground);

    /* the crossing */
    const lGeo = new THREE.PlaneGeometry(2, 2, 96, 1);
    const lineMat = (glow) => new THREE.ShaderMaterial({ uniforms: { uLineZ: W.uLineZ, uLineI: W.uLineI, uTime: A.uTime, uHalf: { value: 760 }, uThick: { value: 0.01 }, uGlow: { value: glow } }, vertexShader: LINE_V, fragmentShader: LINE_F, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false });
    const halo = new THREE.Mesh(lGeo, lineMat(1)), line = new THREE.Mesh(lGeo, lineMat(0));
    for (const m of [halo, line]) { m.frustumCulled = false; m.renderOrder = -1; scene.add(m); }

    /* posts */
    const pGeo = new THREE.CylinderGeometry(0.06, 0.078, POST_H, 10, 1); pGeo.translate(0, POST_H / 2, 0);
    const postMat = new THREE.ShaderMaterial({ uniforms: { ...A, ...W }, vertexShader: POST_V, fragmentShader: POST_F });
    const posts = new THREE.InstancedMesh(pGeo, postMat, N_POST); posts.frustumCulled = false;
    { const r = rng(2027), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
      for (let i = 0; i < N_POST; i++) { e.set((r() - 0.5) * 0.03, r() * 6.28, (r() - 0.5) * 0.03); q.setFromEuler(e); v.set(0, 0, -i * D); sc.set(1, 1, 1); m.compose(v, q, sc); posts.setMatrixAt(i, m); }
      posts.instanceMatrix.needsUpdate = true; }
    scene.add(posts);

    /* flags */
    const fGeo = new THREE.PlaneGeometry(1, 0.6, 22, 6);
    { const p = fGeo.attributes.position; for (let i = 0; i < p.count; i++) p.setX(i, -(p.getX(i) + 0.5) * 1.15); p.needsUpdate = true; }
    const flagLit = { value: 0 };
    [zMay, zAug].forEach((z, i) => {
      const m = new THREE.Mesh(fGeo, new THREE.ShaderMaterial({ uniforms: { ...A, uPhase: { value: i * 2.1 }, uLit: flagLit }, vertexShader: FLAG_V, fragmentShader: FLAG_F, side: THREE.DoubleSide, transparent: true, depthWrite: false }));
      m.position.set(-0.05, POST_H - 0.36, z); m.renderOrder = 1; m.frustumCulled = false; scene.add(m); });

    /* columns of light at the post for the end of 2027 */
    const bGeo = new THREE.BoxGeometry(1, 1, 1); bGeo.translate(0, 0.5, 0);
    const colMat = (frag, color, extra = {}) => new THREE.ShaderMaterial({ uniforms: { uColor: { value: new THREE.Vector3(...color) }, uSize: { value: new THREE.Vector3(1, 1, 1) }, uI: { value: 0 }, uTime: A.uTime }, vertexShader: COL_V, fragmentShader: frag, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, ...extra });
    const ref = new THREE.Mesh(bGeo, colMat(REF_F, [0.9, 0.86, 0.78], { side: THREE.DoubleSide }));
    ref.position.set(0, 0, zEnd); ref.scale.set(3.7, REF_H, 1.9); ref.material.uniforms.uSize.value.set(3.7, REF_H, 1.9); ref.renderOrder = 2; scene.add(ref);
    const colA = new THREE.Mesh(bGeo, colMat(COL_F, [1, 0.075, 0.012])), colB = new THREE.Mesh(bGeo, colMat(COL_F, [0.62, 0.6, 0.56]));
    colA.position.set(-CX, 0, zEnd); colB.position.set(CX, 0, zEnd);
    for (const m of [colA, colB]) { m.renderOrder = 3; scene.add(m); }

    /* mist in thin sheets just above the ground */
    const mGeo = new THREE.PlaneGeometry(1400, 1400); mGeo.rotateX(-Math.PI / 2);
    (ctx.mobile ? [0.5] : [0.45, 0.95]).forEach((h, i) => { const m = new THREE.Mesh(mGeo, new THREE.ShaderMaterial({ uniforms: { ...A, uSeed: { value: i + 1 }, uAmt: { value: i ? 0.8 : 0.95 } }, vertexShader: GROUND_V, fragmentShader: MIST_F, transparent: true, depthWrite: false }));
      m.position.set(0, h, -420); m.frustumCulled = false; m.renderOrder = 0.5 + i * 0.1; scene.add(m); });

    /* dust drifting low over the ground */
    const ND = ctx.mobile ? 1100 : 2400, BOX = new THREE.Vector3(44, 3.2, 70);
    const dGeo = new THREE.BufferGeometry();
    { const r = rng(77), pos = new Float32Array(ND * 3), seed = new Float32Array(ND * 4);
      for (let i = 0; i < ND; i++) { pos[i * 3] = (r() - 0.5) * BOX.x; pos[i * 3 + 1] = 0.05 + Math.pow(r(), 1.8) * BOX.y; pos[i * 3 + 2] = (r() - 0.5) * BOX.z; for (let k = 0; k < 4; k++) seed[i * 4 + k] = r(); }
      dGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); dGeo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4)); }
    const dustU = { uSunXZ: A.uSunXZ, uDawn: A.uDawn, uTime: A.uTime, uScale: { value: 400 }, uBox: { value: BOX } };
    const dust = new THREE.Points(dGeo, new THREE.ShaderMaterial({ uniforms: dustU, vertexShader: DUST_V, fragmentShader: DUST_F, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
    dust.frustumCulled = false; dust.renderOrder = 4; scene.add(dust);

    /* labels: only the values the brief lists */
    const lMay = ctx.label('May 2027', { align: 'cap' }), lAug = ctx.label('Aug 2027', { align: 'cap' });
    const lK = ctx.label('k = 1', { align: 'cap' }), l36 = ctx.label('36%', { align: 'cap' }), l12 = ctx.label('12%'), lEnd = ctx.label('end of 2027', { align: 'center' });
    const v = new THREE.Vector3(), tgt = new THREE.Vector3();
    const cv = ctx.renderer.domElement;
    // move a world point by a number of CSS pixels on screen, so labels keep clear of what they name
    const nudge = (p, dx, dy) => { const w = cv.clientWidth || 1, h = cv.clientHeight || 1; p.project(camera); p.x += 2 * dx / w; p.y -= 2 * dy / h; return p.unproject(camera); };

    let last0 = 0, last1 = 0;
    return {
      scene, camera,
      enter(s) { last0 = s.p[0]; last1 = s.p[1]; },
      update(s) {
        const p0 = s.p[0], p1 = s.p[1], t = s.t, L = !s.portrait;
        const e0 = ease.inOut(p0), e1 = ease.inOut(p1);

        /* camera: low along the row toward the flags, then up to look along all of it */
        const zStop = -(M_MAY - 2.2) * D;                     // we set off beside this month's post and stop short of the first flag
        let x = L ? -2.6 : -1.75, y = 1.12 + 0.3 * e0, z = lerp(0.6, zStop, e0) - 1.5 * (1 - Math.exp(-t / 45));
        x = lerp(x, L ? -9 : -4.2, e1); y = lerp(y, 11, e1); z += (L ? 12 : 2) * e1;   // back and up, so both flags and the columns sit in one frame
        x += 0.05 * Math.sin(t * 0.43); y += 0.025 * Math.sin(t * 0.61 + 1);
        camera.position.set(x, y, z);
        tgt.set(lerp(x + 0.7, 0, e1), y, lerp(z - 100, zEnd, e1));
        camera.up.set(0, 1, 0); camera.lookAt(tgt);
        frame(camera, s, { fov: lerp(46, 40, e1), x: lerp(0.13, 0.18, e1), y: lerp(0.1, 0.15, e1), py: lerp(0.19, 0.215, e1) });
        camera.updateMatrixWorld(true);
        sky.position.copy(camera.position);
        const focal = s.h / (2 * Math.tan(camera.fov * Math.PI / 360));
        skyU.uPx.value = 1 / focal; dustU.uScale.value = focal;
        line.material.uniforms.uThick.value = 2 * Math.max(1.1, 0.0032 * s.h) / s.h;   // the core is never thinner than about two pixels
        halo.material.uniforms.uThick.value = 0.11;                                     // the glow reaches 5.5% of the frame height either side

        /* the dawn comes on slowly the whole time */
        A.uTime.value = t;
        A.uDawn.value = clamp(0.42 + 0.2 * e0 + 0.22 * e1 + 0.12 * (1 - Math.exp(-t / 50)), 0, 1);
        W.uLineI.value = (8.5 + 2.5 * e0 + 6 * (1 - s.enter)) * (1 + 0.05 * Math.sin(t * 1.3));
        flagLit.value = (0.35 + 0.65 * ss(0.1, 0.55, p0)) * (L ? 1 : 1 - 0.85 * e1);   // on a phone the flags end up under the copy in beat 1, so they go dim
        W.uFlag.value.z = 0.5 * flagLit.value;

        /* beat 1: the faint reference comes up first, then the two columns grow to 36% and 12% of it */
        const g = ease.outCubic(ss(0.2, 0.9, p1)), refOn = ss(0.02, 0.3, p1);
        const hA = PCT[0] * REF_H * g, hB = PCT[1] * REF_H * g;
        ref.visible = refOn > 0.001; ref.material.uniforms.uI.value = 0.12 * refOn;
        colA.visible = colB.visible = g > 0.001;
        colA.scale.set(CW, Math.max(hA, 0.001), CW); colB.scale.set(CW, Math.max(hB, 0.001), CW);
        colA.material.uniforms.uSize.value.set(CW, hA, CW); colB.material.uniforms.uSize.value.set(CW, hB, CW);
        const breathe = 1 + 0.04 * Math.sin(t * 1.7);
        colA.material.uniforms.uI.value = 2.1 * breathe * ss(0, 0.08, g); colB.material.uniforms.uI.value = 0.34 * ss(0, 0.08, g);
        W.uColA.value.set(-CX, zEnd, hA, 3.2 * breathe); W.uColB.value.set(CX, zEnd, hB, 1.3);

        /* labels */
        const fl = 1 - ss(0, 0.35, p1);
        lMay.at(nudge(v.set(0, POST_H, zMay), 4, 6), camera, fl * ss(0.42, 0.6, p0));
        lAug.at(nudge(v.set(0, POST_H, zAug), 4, 6), camera, fl * ss(0.6, 0.78, p0));   // the far flag is named once it has drawn clear of the near one
        lK.at(nudge(v.set(-20, 0, LINE_Z), 0, 6), camera, ss(0.28, 0.5, p0));
        const la = ss(0.75, 1, p1);
        l36.at(nudge(v.set(-CX - CW / 2, hA, zEnd), -10, 14), camera, la);
        l12.at(nudge(v.set(CX + CW / 2, hB, zEnd), 6, 14), camera, la);
        lEnd.at(nudge(v.set(0, 0, zEnd + 1), 0, L ? 24 : 20), camera, ss(0.3, 0.6, p1));

        /* readout and sound */
        if (s.beat === 0) s.hud = `days until May 2027, the earliest median\n<i>${days}</i>`;
        ctx.audio.set({ wind: 0.34 + 0.1 * Math.sin(t * 0.23) + 0.12 * e0 * (1 - p0) * 4 * (1 - e1), hum: 0.05 + 0.1 * e0 + 0.08 * g });
        if (last0 < 0.16 && p0 >= 0.16) ctx.audio.sfx('shimmer', { gain: 0.5, pan: 0.3 });
        if (last1 < 0.04 && p1 >= 0.04) ctx.audio.sfx('riser', { gain: 0.45, pan: 0.2 });
        if (last1 < 0.2 && p1 >= 0.2) ctx.audio.sfx('sub', { gain: 0.4 });
        if (last1 < 0.86 && p1 >= 0.86) { ctx.audio.sfx('ping', { gain: 0.5, pan: 0.15 }); ctx.audio.sfx('ping', { gain: 0.3, rate: 0.75, pan: 0.35, delay: 0.18 }); }
        last0 = p0; last1 = p1;
      },
    };
  },
};
